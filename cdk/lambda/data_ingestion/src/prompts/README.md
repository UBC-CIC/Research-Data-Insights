# Data Ingestion Prompts

This folder contains prompt templates used by the data ingestion Lambda function.

## Available Prompts

### `response_parsing.txt`
Prompt for parsing individual student responses from survey/observation documents using AI.

**Variables:**
- `{doc_text}` - The raw document text to be parsed

**Output:** JSON array of individual response strings

## Usage

```python
from prompts import load_prompt

# Load and use the prompt
prompt_template = load_prompt('response_parsing')
prompt = prompt_template.format(doc_text=document_content)
```