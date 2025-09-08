# Research Data Insights - Scoring System Documentation

This document provides comprehensive documentation on how the automated scoring system works in the Research Data Insights platform.

## Table of Contents

- [Overview](#overview)
- [System Architecture](#system-architecture)
- [Scoring Workflow](#scoring-workflow)
- [Database Schema](#database-schema)
- [Prompt System](#prompt-system)
- [Multi-Model Scoring](#multi-model-scoring)
- [Score Aggregation Methods](#score-aggregation-methods)
- [Text Processing](#text-processing)
- [Configuration](#configuration)
- [Troubleshooting](#troubleshooting)

## Overview

The Research Data Insights platform uses an automated LLM-based scoring system to evaluate research responses against custom metrics. The system is designed to provide consistent, scalable evaluation of qualitative research data by leveraging multiple Large Language Models and sophisticated aggregation techniques.

### Key Features

- **Event-Driven**: Automatically triggered when research observation files are uploaded to S3
- **Multi-Model**: Uses multiple LLM models for robust scoring
- **Customizable**: Supports custom metrics, prompts, and scoring methods
- **Scalable**: Processes files asynchronously through AWS Lambda
- **Flexible**: Supports various aggregation methods (Mean, Median, Majority)

## System Architecture

```
S3 Upload Event → Lambda Trigger → Scoring Function → Database Update
     ↓                ↓               ↓                ↓
Research File    Parse Config    Multi-Model      Store Results
Upload           From Database   LLM Scoring      in Database
```

### Components

1. **S3 Event Source**: Triggers scoring when files are uploaded to the scoring bucket
2. **Scoring Lambda**: `cdk/lambda/scoring/src/main.py` - Main scoring logic
3. **Database**: PostgreSQL with scoring configuration and results storage
4. **Bedrock Integration**: AWS Bedrock for LLM model access
5. **Multi-Model Pipeline**: Parallel scoring across multiple LLM models
6. **RDS Proxy**: Connection pooling and management for database access

### Database Connection Management

The system uses a global connection with RDS Proxy for optimal performance:

```python
_db_conn = None
db_secret = None

def _load_db_creds_from_secret():
    """Load database credentials from AWS Secrets Manager"""
    global db_secret
    if not DB_SECRET_NAME:
        return None
    if db_secret is None:
        try:
            sec = secrets.get_secret_value(SecretId=DB_SECRET_NAME)
            db_secret = json.loads(sec["SecretString"])
        except Exception as e:
            logger.error(f"Error fetching secret: {e}")
            raise
    return db_secret

def _get_db_conn():
    """Reuse a global psycopg v3 connection (best with RDS Proxy)"""
    global _db_conn
    if _db_conn is None or _db_conn.closed:
        try:
            secret = _load_db_creds_from_secret()
            connection_params = {
                'dbname': secret["dbname"],
                'user': secret["username"],
                'password': secret["password"],
                'host': RDS_PROXY_ENDPOINT,
                'port': secret["port"]
            }
            connection_string = " ".join([f"{key}={value}" for key, value in connection_params.items()])
            _db_conn = psycopg.connect(conninfo=connection_string)
            logger.info("Connected to the database!")
        except Exception as e:
            logger.error(f"Failed to connect to database: {e}")
            if _db_conn:
                _db_conn.rollback()
                _db_conn.close()
            raise
    return _db_conn
```

## Scoring Workflow

### 1. File Upload Trigger

When a research observation file is uploaded to S3, the system:

```python
# S3 event structure
{
    "Records": [{
        "eventName": "ObjectCreated:Put",
        "s3": {
            "bucket": {"name": "scoring-bucket"},
            "object": {"key": "agendas/{agenda_id}/observation/{filename}.txt"}
        }
    }]
}
```

### Complete Lambda Handler Workflow

The main handler processes S3 events and orchestrates the entire scoring pipeline:

```python
def handler(event, context):
    records = event.get('Records', [])
    if not records:
        logger.warning("No valid S3 event found.")
        return {"success": False, "error": "No valid S3 event found."}

    for record in records:
        event_name = record['eventName']
        bucket_name = record['s3']['bucket']['name']

        # Only process events from the scoring bucket
        if bucket_name != SCORING_BUCKET:
            print(f"Ignoring event from non-target bucket: {bucket_name}")
            continue

        file_key = record['s3']['object']['key']

        try:
            # Extract configuration from file path and database
            agenda_id, metric_name, metric_description, hyperparameter_settings, scoring_models, scoring_method = parse_s3_file_path(file_key)

            # Get and clean the response text
            response_text = get_response_text(file_key)
            text = clean_text(response_text)

            # Get scoring prompt template
            template = get_scoring_prompt(agenda_id)
            prompt = render_prompt(template, text=text, metric_name=metric_name, metric_description=metric_description)

            # Score using multiple models
            per_model_scores = []
            model_responses = []
            for mid in scoring_models:
                try:
                    raw = invoke_model(mid, prompt, hyperparameter_settings)
                    model_responses.append({"model": mid, "raw_response": raw})
                    score = extract_integer_score(raw, N=10)
                    if score is not None:
                        per_model_scores.append(score)
                except Exception as e:
                    logger.error(f"[ModelError] {mid} on {file_key}: {e}")
                    model_responses.append({"model": mid, "error": str(e)})

            # Apply scoring method aggregation
            if scoring_method == "Mean":
                predicted_score = mean(per_model_scores)
            elif scoring_method == "Median":
                predicted_score = median(per_model_scores)
            elif scoring_method == "Majority":
                predicted_score = majority(per_model_scores)
            else:
                predicted_score = majority(per_model_scores)  # Default

            # Update database and clean up file
            update_success = update_response_score(file_key, text, predicted_score)

            file_deleted = False
            if update_success:
                try:
                    s3.delete_object(Bucket=SCORING_BUCKET, Key=file_key)
                    file_deleted = True
                    logger.info(f"Deleted response file from S3: {file_key}")
                except Exception as e:
                    logger.error(f"Error deleting response file from S3: {e}")

            return {
                "success": True,
                "processed_file": file_key,
                "score": predicted_score,
                "file_deleted": file_deleted
            }

        except Exception as e:
            logger.error(f"[HandlerError] {e}")
            return {
                "success": False,
                "error": str(e),
                "file_key": file_key if 'file_key' in locals() else "unknown"
            }
```

### 2. Configuration Extraction

The system parses the S3 file path to extract agenda configuration:

```python
def parse_s3_file_path(file_key):
    # Path format: agendas/{agenda_id}/{document_type}/{filename}
    # Example: agendas/123e4567-e89b-12d3-a456-426614174000/observation/response_1.txt
    print(f"file_key: {file_key}")

    try:
        agenda_id, document_type, filename_with_ext = file_key.split('/')[1:]
        file_name, file_type = filename_with_ext.rsplit('.', 1)

        _db_conn = _get_db_conn()
        if _db_conn is None:
            logger.error("Database connection failed. Unable to update ingestion status.")
            return

        try:
            query = """
            SELECT metric_name, metric_description, hyperparameter_settings,
                   scoring_models, scoring_method
            FROM research_agenda
            WHERE id_research_agenda = %s;
            """
            cur = _db_conn.cursor()
            cur.execute(query, (agenda_id,))
            result = cur.fetchone()

            if result is None:
                logger.warning(f"No document found with file_path: {file_key}")
                return None

            metric_name, metric_description, hyperparameter_settings, scoring_models, scoring_method = result
            cur.close()

            # Handle JSON parsing for stored configuration
            if isinstance(scoring_models, str):
                scoring_models = json.loads(scoring_models)
            elif scoring_models is None:
                scoring_models = []

            if isinstance(hyperparameter_settings, str):
                hyperparameter_settings = json.loads(hyperparameter_settings)
            elif hyperparameter_settings is None:
                hyperparameter_settings = {}

            return agenda_id, metric_name, metric_description, hyperparameter_settings, scoring_models, scoring_method

        except Exception as e:
            if cur:
                cur.close()
            _db_conn.rollback()
            logger.error(f"Error pulling document ID from database: {e}")
            raise

    except Exception as e:
        logger.error(f"Error parsing S3 file path: {e}")
        return {
            "statusCode": 400,
            "body": json.dumps("Error parsing S3 file path.")
        }

def get_response_text(file_key):
    """Retrieve response text from S3 bucket"""
    try:
        output_buffer = BytesIO()
        s3.download_fileobj(SCORING_BUCKET, file_key, output_buffer)
        output_buffer.seek(0)
        return output_buffer.read().decode('utf-8')
    except Exception as e:
        logger.error(f"Error fetching response text from S3: {e}")
        raise
```

### 3. Prompt Generation

The system retrieves and renders the scoring prompt using a hierarchical approach:

```python
def get_scoring_prompt(research_agenda_id: str | None) -> str:
    """
    Priority order:
    1. Agenda-specific prompt (research_agenda_id = specific_id)
    2. Global default prompt (research_agenda_id IS NULL)
    3. Built-in fallback prompt
    """
    conn = _get_db_conn()
    user_prompt = ""

    with conn.cursor(row_factory=dict_row) as cur:
        if research_agenda_id:
            cur.execute("""
                SELECT prompt_text
                FROM research_agenda_prompts
                WHERE prompt_type = 'scoring' AND research_agenda_id = %s
                ORDER BY is_default DESC, updated_at DESC NULLS LAST, created_at DESC
                LIMIT 1;
            """, (research_agenda_id,))
            row = cur.fetchone()
            if row and row.get("prompt_text"):
                user_prompt = row["prompt_text"]

        if not user_prompt:
            cur.execute("""
                SELECT prompt_text
                FROM research_agenda_prompts
                WHERE prompt_type = 'scoring' AND research_agenda_id IS NULL
                ORDER BY is_default DESC, updated_at DESC NULLS LAST, created_at DESC
                LIMIT 1;
            """)
            row = cur.fetchone()
            if row and row.get("prompt_text"):
                user_prompt = row["prompt_text"]

    # Base prompt that always gets included
    base_prompt = """Do you think the response invokes {{metric_name}} (scoring metric)?
Metric Description: {{metric_description}}.
Limit your response to only a number. Do not explain anything further.
Please adhere to these guidelines strictly.

Text:
{{text}}
"""

    # If we have a user prompt, incorporate it into the final string
    if user_prompt:
        return f"{user_prompt}\n\n{base_prompt}"
    else:
        return base_prompt
```

The prompt rendering supports both Jinja-style (`{{variable}}`) and Python format (`{variable}`) placeholders:

```python
def render_prompt(template: str, *, text: str, metric_name: str = "",
                 metric_description: str = "", **kwargs) -> str:
    """Supports both {{text}} and {text} placeholders."""
    p = template
    # Jinja-ish replacements
    p = re.sub(r"\{\{\s*text\s*\}\}", text, p)
    p = re.sub(r"\{\{\s*metric_name\s*\}\}", metric_name, p)
    p = re.sub(r"\{\{\s*metric_description\s*\}\}", metric_description, p)

    # Handle any additional kwargs
    for k, v in kwargs.items():
        p = re.sub(rf"\{{\{{\s*{re.escape(k)}\s*\}}\}}", str(v), p)

    # Python format fallback
    try:
        p = p.format(text=text, metric_name=metric_name,
                    metric_description=metric_description, **kwargs)
    except Exception:
        pass
    return p
```

### 4. Multi-Model Scoring

The system scores the text using multiple LLM models with hyperparameter support:

```python
per_model_scores = []
model_responses = []  # Track raw responses for debugging

for mid in scoring_models:
    try:
        raw = invoke_model(mid, prompt, hyperparameter_settings)
        model_responses.append({"model": mid, "raw_response": raw})
        score = extract_integer_score(raw, N=10)
        if score is not None:
            per_model_scores.append(score)
            logger.info(f"Model {mid} scored: {score} (raw: {raw[:100]}...)")
        else:
            logger.warning(f"Model {mid} returned no valid score. Raw response: {raw}")
    except Exception as e:
        logger.error(f"[ModelError] {mid} on {file_key}: {e}")
        model_responses.append({"model": mid, "error": str(e)})
```

#### Hyperparameter Support

The system supports model-specific hyperparameters:

```python
def format_hyperparameters(model_id: str, hyperparams: dict) -> dict:
    """Format hyperparameters for specific model types."""
    if not hyperparams:
        return {}

    formatted = {}

    if model_id.startswith("meta.llama"):
        # Meta Llama format
        if "topP" in hyperparams:
            formatted["top_p"] = hyperparams["topP"]
        if "temperature" in hyperparams:
            formatted["temperature"] = hyperparams["temperature"]

    elif model_id.startswith("amazon.titan"):
        # Amazon Titan format
        if "topP" in hyperparams:
            formatted["topP"] = hyperparams["topP"]
        if "temperature" in hyperparams:
            formatted["temperature"] = hyperparams["temperature"]

    elif model_id.startswith("mistral."):
        # Mistral format
        if "topK" in hyperparams:
            formatted["top_k"] = hyperparams["topK"]
        if "topP" in hyperparams:
            formatted["top_p"] = hyperparams["topP"]
        if "temperature" in hyperparams:
            formatted["temperature"] = hyperparams["temperature"]

    return formatted
```

### 5. Score Aggregation

Multiple model scores are combined using the specified method:

```python
if scoring_method == "Mean":
    predicted_score = mean(per_model_scores)
elif scoring_method == "Median":
    predicted_score = median(per_model_scores)
elif scoring_method == "Majority":
    predicted_score = majority(per_model_scores)
```

### 6. Database Update and File Cleanup

Final scores are stored in the database and processed files are cleaned up:

```python
def update_response_score(file_path: str, cleaned_text: str, predicted_score: float | None):
    """Update the response record with scoring results and cleaned text."""
    conn = _get_db_conn()
    try:
        with conn.cursor() as cur:
            # Update the response with the score and cleaned text
            cur.execute("""
                UPDATE individual_responses
                SET score = %s,
                    response_text = %s,
                    updated_at = CURRENT_TIMESTAMP
                WHERE file_path = %s;
            """, (predicted_score, cleaned_text, file_path))

            if cur.rowcount == 0:
                logger.warning(f"No response found with file_path: {file_path}")
                return False

            conn.commit()
            logger.info(f"Updated response score for {file_path}: {predicted_score}")
            return True

    except Exception as e:
        conn.rollback()
        logger.error(f"Error updating response score: {e}")
        raise

# After successful scoring and DB update, delete the processed file
if update_success:
    try:
        s3.delete_object(Bucket=SCORING_BUCKET, Key=file_key)
        file_deleted = True
        logger.info(f"Deleted response file from S3: {file_key}")
    except Exception as e:
        logger.error(f"Error deleting response file from S3: {e}")
        # Don't fail the entire process if S3 deletion fails
```

## Database Schema

### Core Tables

#### research_agenda

Stores scoring configuration for each research agenda:

```sql
CREATE TABLE research_agenda (
    id_research_agenda uuid PRIMARY KEY,
    user_id uuid REFERENCES users(user_id),
    agenda_name varchar NOT NULL,
    metric_name varchar NOT NULL,
    metric_description text,
    scoring_models jsonb DEFAULT '["meta.llama3-8b-instruct-v1:0"]',
    scoring_method text DEFAULT 'Mean',
    created_at timestamp DEFAULT now(),
    updated_at timestamp
);
```

#### research_agenda_prompts

Stores custom scoring prompts:

```sql
CREATE TABLE research_agenda_prompts (
    id_research_agenda_prompt uuid PRIMARY KEY,
    research_agenda_id uuid REFERENCES research_agenda(id_research_agenda),
    prompt_type prompt_type NOT NULL, -- 'scoring', 'general_rag', 'self_aggregation'
    prompt_text text NOT NULL,
    is_default boolean DEFAULT false,
    created_at timestamp DEFAULT now(),
    updated_at timestamp
);
```

#### individual_responses

Stores scoring results:

```sql
CREATE TABLE individual_responses (
    id_individual_response uuid PRIMARY KEY,
    observation_id uuid REFERENCES research_observations(id_research_observations),
    research_agenda_id uuid REFERENCES research_agenda(id_research_agenda),
    response_text text NOT NULL,
    response_order int,
    score decimal(5,2), -- Supports scores like 7.33
    metadata jsonb,
    file_path varchar,
    created_at timestamp DEFAULT now(),
    updated_at timestamp
);
```

### Default Configuration

New research agendas are created with default scoring settings:

```sql
-- Default scoring models
scoring_models: ["meta.llama3-8b-instruct-v1:0"]

-- Default scoring method
scoring_method: "Mean"

-- Default prompt (if no custom prompt exists)
-- Uses built-in template with metric_name and metric_description placeholders
```

## Prompt System

### Prompt Hierarchy

The system uses a hierarchical prompt system:

1. **Agenda-Specific Prompts**: Custom prompts for specific research agendas
2. **Global Default Prompts**: Default prompts that apply to all agendas
3. **Built-in Fallback**: Hard-coded prompt if no database prompts exist

### Prompt Templates

Prompts support template variables using double curly braces:

- `{{metric_name}}`: Name of the scoring metric
- `{{metric_description}}`: Detailed description of the metric
- `{{text}}`: The research response text to be scored

### Example Custom Prompt

```sql
INSERT INTO research_agenda_prompts (
    research_agenda_id,
    prompt_type,
    prompt_text,
    is_default
) VALUES (
    'agenda-uuid-here',
    'scoring',
    'You are an expert research evaluator specializing in {{metric_name}}.

    Evaluation Criteria:
    {{metric_description}}

    Instructions:
    - Read the response carefully
    - Consider the depth of analysis, evidence quality, and relevance
    - Rate on a scale of 1-10 where:
      * 1-3: Poor demonstration of {{metric_name}}
      * 4-6: Moderate demonstration of {{metric_name}}
      * 7-8: Good demonstration of {{metric_name}}
      * 9-10: Excellent demonstration of {{metric_name}}

    Response to evaluate:
    {{text}}

    Provide only a single number from 1-10:',
    false
);
```

## Multi-Model Scoring

### Supported Models

The system supports various AWS Bedrock models:

#### Mistral Models

```python
# Mistral Large
"mistral.mistral-large-2402-v1:0"

# Response format
{
    "outputs": [
        {"text": "8"}
    ]
}
```

#### Meta Llama Models

```python
# Llama 3 70B
"meta.llama3-70b-instruct-v1:0"

# Llama 3 8B (default)
"meta.llama3-8b-instruct-v1:0"

# Response format
{
    "generation": "7"
}
```

#### Amazon Titan Models

```python
# Titan Text Premier
"amazon.titan-text-premier-v1:0"

# Titan Text Express
"amazon.titan-text-express-v1"

# Response format
{
    "results": [
        {"outputText": "6"}
    ]
}
```

### Model Invocation

```python
def invoke_model(model_id: str, prompt: str, hyperparams: dict = None) -> str:
    """Provider-normalized Bedrock call with hyperparameter support"""
    formatted_hyperparams = format_hyperparameters(model_id, hyperparams or {})

    if model_id.startswith("amazon.titan"):
        body = {"inputText": prompt}
        if formatted_hyperparams:
            body["textGenerationConfig"] = formatted_hyperparams
        body = json.dumps(body)
    else:
        body = {"prompt": prompt}
        if formatted_hyperparams:
            body.update(formatted_hyperparams)
        body = json.dumps(body)

    resp = brt.invoke_model(
        modelId=model_id,
        body=body,
        contentType="application/json",
        accept="application/json"
    )

    payload = json.loads(resp["body"].read().decode("utf-8"))

    # Extract response based on model provider
    if model_id.startswith("mistral."):
        outs = payload.get("outputs", [])
        return outs[0].get("text", "") if outs else ""
    elif model_id.startswith("amazon.titan"):
        res = payload.get("results", [])
        return res[0].get("outputText", "") if res else ""
    else:  # Llama models
        return payload.get("generation", "") or payload.get("output", "")
```

## Score Aggregation Methods

### Mean (Default)

Calculates the arithmetic mean of all model scores:

```python
def mean(scores):
    return sum(scores) / len(scores) if scores else None

# Example: [7, 8, 6] → 7.0
```

### Median

Finds the middle value when scores are sorted:

```python
def median(scores):
    if not scores:
        return None
    sorted_scores = sorted(scores)
    n = len(sorted_scores)
    if n % 2 == 1:
        return sorted_scores[n // 2]
    else:
        return (sorted_scores[n // 2 - 1] + sorted_scores[n // 2]) / 2

# Example: [7, 8, 6] → 7.0
# Example: [7, 8, 6, 9] → 7.5
```

### Majority

Returns the most frequently occurring score:

```python
def majority(scores):
    from collections import Counter
    return Counter(scores).most_common(1)[0][0] if scores else None

# Example: [7, 7, 8, 6] → 7
# Example: [7, 8, 6] → 7 (first occurrence if tied)
```

## Text Processing

### Text Cleaning Pipeline

Before scoring, response text goes through a cleaning pipeline:

```python
def clean_text(s: str) -> str:
    """Light-clean input text to reduce noise without destroying semantics"""
    if not s:
        return s

    # Unicode normalization
    s = unicodedata.normalize("NFKC", s)

    # HTML entity decoding
    s = html.unescape(s)

    # Remove URLs
    s = re.sub(r"https?://\S+|www\.\S+", " ", s)

    # Remove email addresses
    s = re.sub(r"\b\S+@\S+\.\S+\b", " ", s)

    # Collapse whitespace
    s = re.sub(r"\s+", " ", s).strip()

    return s
```

### Score Extraction

The system extracts numerical scores from LLM responses using multiple patterns:

```python
def extract_integer_score(raw: str, N: int):
    """Extract integer in [1..N] from model output"""
    if not raw:
        return None

    s = normalize_model_output(raw).lower()

    # Pattern 1: Direct digits
    m = re.search(r"\b(\d{1,3})\b", s)
    if m:
        val = int(m.group(1))
        if 1 <= val <= N:
            return val

    # Pattern 2: Number words (one, two, three, etc.)
    NUM_WORDS = make_num_words(N)  # Cached mapping
    for word, value in NUM_WORDS.items():
        if re.search(rf"\b{re.escape(word)}\b", s):
            if 1 <= value <= N:
                return value

    return None
```

### Number Word Mapping

The system supports both digits and written numbers using the `inflect` library:

```python
_inflect_engine = inflect.engine()

@lru_cache(maxsize=16)
def make_num_words(N: int):
    """Generate mapping of number words to integers, cached per N."""
    num_words = {}
    for i in range(1, N + 1):
        word = _inflect_engine.number_to_words(i)  # "forty-two"
        num_words[word] = i
        num_words[word.replace("-", " ")] = i      # "forty two"
        num_words[str(i)] = i                      # "42"
    return num_words

def extract_integer_score(raw: str, N: int):
    """Extract integer in [1..N] from model output: digits or words."""
    if not raw:
        return None
    s = normalize_model_output(raw).lower()

    # 1) digits
    m = re.search(r"\b(\d{1,3})\b", s)
    if m:
        val = int(m.group(1))
        if 1 <= val <= N:
            return val

    # 2) words
    NUM_WORDS = make_num_words(N)
    for w, v in NUM_WORDS.items():
        if re.search(rf"\b{re.escape(w)}\b", s):
            if 1 <= v <= N:
                return v

    return None
```

## Configuration

### Research Agenda Configuration

Each research agenda can be configured with:

```json
{
  "metric_name": "Critical Thinking",
  "metric_description": "The ability to analyze information objectively and make reasoned judgments",
  "scoring_models": [
    "meta.llama3-70b-instruct-v1:0",
    "mistral.mistral-large-2402-v1:0"
  ],
  "scoring_method": "Mean",
  "hyperparameter_settings": {
    "temperature": 0.1,
    "max_tokens": 50
  }
}
```

### Environment Variables

The scoring Lambda requires these environment variables:

```bash
SM_DB_CREDENTIALS=arn:aws:secretsmanager:region:account:secret:db-credentials
RDS_PROXY_ENDPOINT=rds-proxy-endpoint.region.rds.amazonaws.com
BUCKET=scoring-bucket-name
REGION=ca-central-1
```

### Dependencies

The scoring system uses the following Python dependencies:

```txt
boto3>=1.34,<2
psycopg[binary]>=3.1
inflect>=7.0.0
```

Key dependency notes:

- **psycopg v3**: Modern PostgreSQL adapter with better performance and RDS Proxy compatibility
- **inflect**: For converting numbers to words in score extraction
- **boto3**: AWS SDK for Bedrock, S3, and Secrets Manager integration

### IAM Permissions

The scoring Lambda needs permissions for:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": ["bedrock:InvokeModel"],
      "Resource": [
        "arn:aws:bedrock:*:*:foundation-model/meta.llama3-*",
        "arn:aws:bedrock:*:*:foundation-model/mistral.*",
        "arn:aws:bedrock:*:*:foundation-model/amazon.titan-*"
      ]
    },
    {
      "Effect": "Allow",
      "Action": ["s3:GetObject"],
      "Resource": "arn:aws:s3:::scoring-bucket/*"
    },
    {
      "Effect": "Allow",
      "Action": ["secretsmanager:GetSecretValue"],
      "Resource": "arn:aws:secretsmanager:*:*:secret:db-credentials*"
    }
  ]
}
```

## Troubleshooting

### Common Issues

#### 1. No Scores Generated

**Symptoms**: Files uploaded but no scores appear in database

**Debugging Steps**:

```bash
# Check CloudWatch logs
aws logs filter-log-events \
    --log-group-name /aws/lambda/scoring-function \
    --start-time $(date -d '1 hour ago' +%s)000

# Verify S3 event configuration
aws s3api get-bucket-notification-configuration \
    --bucket scoring-bucket-name

# Check database connection
SELECT COUNT(*) FROM individual_responses
WHERE created_at > NOW() - INTERVAL '1 hour';
```

**Common Causes**:

- S3 event not configured correctly
- Lambda function timeout (increase to 5+ minutes)
- Database connection issues
- Missing IAM permissions

#### 2. Model Invocation Failures

**Symptoms**: Partial scores or model-specific errors in logs

**Debugging Steps**:

```python
# Test individual model invocation
import boto3
bedrock = boto3.client('bedrock-runtime')

response = bedrock.invoke_model(
    modelId='meta.llama3-8b-instruct-v1:0',
    body=json.dumps({'prompt': 'Rate this text from 1-10: Hello world'}),
    contentType='application/json'
)
```

**Common Causes**:

- Model not available in region
- Insufficient Bedrock quotas
- Malformed request body
- Model-specific response format changes

#### 3. Score Extraction Issues

**Symptoms**: Models respond but scores are None

**Debugging Steps**:

```python
# Test score extraction
raw_response = "The score is 8 out of 10"
score = extract_integer_score(raw_response, 10)
print(f"Extracted score: {score}")

# Check model responses in logs - the system now logs detailed responses
logger.info(f"Model {mid} scored: {score} (raw: {raw[:100]}...)")
logger.warning(f"Model {mid} returned no valid score. Raw response: {raw}")

# Check all model responses for debugging
logger.warning(f"All model responses for {file_key}: {json.dumps(model_responses, indent=2)}")
```

**Common Causes**:

- Models not following prompt instructions
- Unexpected response format
- Score extraction regex patterns need updating
- Hyperparameter settings causing unexpected outputs

**Enhanced Debugging**:

The current implementation provides detailed logging of model responses:

```python
model_responses = []  # Track raw responses for debugging
for mid in scoring_models:
    try:
        raw = invoke_model(mid, prompt, hyperparameter_settings)
        model_responses.append({"model": mid, "raw_response": raw})
        # ... scoring logic
    except Exception as e:
        model_responses.append({"model": mid, "error": str(e)})

# Log warning if no score was determined
if predicted_score is None:
    logger.warning(f"No score determined for {file_key}. Valid scores from models: {per_model_scores}")
    logger.warning(f"All model responses for {file_key}: {json.dumps(model_responses, indent=2)}")
```

#### 4. Database Update Failures

**Symptoms**: Scores calculated but not saved

**Debugging Steps**:

```sql
-- Check for matching file paths
SELECT file_path, score, updated_at
FROM individual_responses
WHERE file_path LIKE '%your-file-name%';

-- Verify agenda configuration
SELECT scoring_models, scoring_method
FROM research_agenda
WHERE id_research_agenda = 'your-agenda-id';
```

**Common Causes**:

- File path mismatch between S3 and database
- Database transaction rollback
- Connection timeout during update

### Performance Optimization

#### 1. Reduce Latency

- Use smaller models for faster responses
- Implement connection pooling for database
- Cache prompt templates

#### 2. Improve Reliability

- Add retry logic for model invocations
- Implement dead letter queues for failed events
- Use multiple scoring methods for validation

#### 3. Scale for Volume

- Increase Lambda concurrency limits
- Use SQS for batch processing
- Implement async scoring for large files

### Monitoring and Alerts

Set up CloudWatch alarms for:

```json
{
    "MetricName": "Duration",
    "Threshold": 300000,
    "ComparisonOperator": "GreaterThanThreshold"
},
{
    "MetricName": "Errors",
    "Threshold": 5,
    "ComparisonOperator": "GreaterThanThreshold"
},
{
    "MetricName": "Invocations",
    "Statistic": "Sum",
    "Period": 300
}
```

## Response Structure

The scoring Lambda returns detailed information about the processing results:

### Success Response

```json
{
  "success": true,
  "processed_file": "agendas/123e4567-e89b-12d3-a456-426614174000/observation/response_1.txt",
  "score": 7.33,
  "file_deleted": true
}
```

### Detailed Processing Information

During processing, the system generates comprehensive response data:

```json
{
  "file_key": "agendas/123e4567-e89b-12d3-a456-426614174000/observation/response_1.txt",
  "text": "Cleaned response text...",
  "metric": "Critical Thinking",
  "metric_description": "The ability to analyze information objectively...",
  "hyperparameter_settings": {
    "temperature": 0.1,
    "topP": 0.9
  },
  "scoring_models": [
    "meta.llama3-8b-instruct-v1:0",
    "mistral.mistral-large-2402-v1:0"
  ],
  "scoring_method": "Mean",
  "prompt": "Full rendered prompt text...",
  "model_scores": [7, 8],
  "predicted_score": 7.5,
  "db_updated": true,
  "file_deleted": true,
  "model_responses": [
    {
      "model": "meta.llama3-8b-instruct-v1:0",
      "raw_response": "7"
    },
    {
      "model": "mistral.mistral-large-2402-v1:0",
      "raw_response": "8"
    }
  ]
}
```

### Error Response

```json
{
  "success": false,
  "error": "Error message describing what went wrong",
  "file_key": "agendas/123e4567-e89b-12d3-a456-426614174000/observation/response_1.txt"
}
```

## File Lifecycle Management

The scoring system implements automatic file cleanup:

1. **File Upload**: Research observation file uploaded to S3 scoring bucket
2. **Processing**: File content retrieved and processed through scoring pipeline
3. **Database Update**: Scores and cleaned text stored in `individual_responses` table
4. **File Cleanup**: Successfully processed files are automatically deleted from S3
5. **Error Handling**: Failed deletions are logged but don't fail the scoring process

This approach ensures efficient storage management while maintaining data integrity.

---

This comprehensive documentation provides everything needed to understand, configure, and troubleshoot the Research Data Insights scoring system.
