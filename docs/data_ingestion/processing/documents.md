# documents.py

## Table of Contents <a name="table-of-contents"></a>

- [Script Overview](#script-overview)
  - [Import Libraries](#import-libraries)
  - [AWS Configuration and Setup](#aws-configuration-and-setup)
  - [Helper Functions](#helper-functions)
  - [Main Functions](#main-functions)
  - [Execution Flow](#execution-flow)
- [Detailed Function Descriptions](#detailed-function-descriptions)
  - [Function: `format_diarized_transcript`](#format_diarized_transcript)
  - [Function: `process_pdf`](#process_pdf)
  - [Function: `process_docx`](#process_docx)
  - [Function: `process_csv`](#process_csv)
  - [Function: `process_mp3`](#process_mp3)
  - [Function: `parse_responses`](#parse_responses)
  - [Function: `store_doc_texts`](#store_doc_texts)
  - [Function: `store_doc_chunks`](#store_doc_chunks)
  - [Function: `add_document`](#add_document)
  - [Function: `process_agenda_documents`](#process_agenda_documents)

## Script Overview <a name="script-overview"></a>

This script automates the process of extracting text from research agenda documents stored in an AWS S3 bucket, chunking the text semantically, and storing the processed chunks in a vector store with rich metadata. It supports multiple file formats including PDF, DOCX, CSV, and MP3 (with transcription), and integrates with AWS S3, PGVector for vectorized document storage, and semantic chunking using LangChain's text splitting methods.

**Source Code**: [documents.py](../../../cdk/lambda/data_ingestion/src/processing/documents.py)

### Import Libraries <a name="import-libraries"></a>

- **os, tempfile**: For creating and handling temporary files.
- **logging**: For logging script activities and errors.
- **uuid**: For generating unique identifiers for documents and chunks.
- **time, json**: For handling timestamps and JSON data processing.
- **BytesIO**: To handle in-memory byte buffers.
- **boto3**: AWS SDK for Python, for interacting with S3, Transcribe, and Bedrock services.
- **PyPDF2**: For reading PDF files.
- **docx**: For processing DOCX files.
- **pandas**: For handling CSV data processing.
- **urllib.request**: For downloading transcription results.
- **psycopg2.\_psycopg.connection.PgConnection**: For PostgreSQL database connection type safety.
- **langchain_postgres.PGVector**: Vector store for document storage.
- **langchain_core.documents.Document**: Data structure for document objects.
- **langchain_aws.BedrockEmbeddings**: Handles the embedding process for text data. This project uses the Amazon Titan Text Embeddings V2 model to generate embeddings.
- **langchain_experimental.text_splitter.SemanticChunker**: Splits text semantically.
- **langchain.indexes**: For managing document indexing and record management.

### AWS Configuration and Setup <a name="aws-configuration-and-setup"></a>

- **boto3.client('s3')**: Initializes the AWS S3 client for interacting with the S3 buckets, such as downloading documents and uploading processed files.
- **boto3.client('transcribe')**: Initializes the AWS Transcribe client for converting MP3 audio files to text with speaker diarization.

### Helper Functions <a name="helper-functions"></a>

- **format_diarized_transcript**: Formats transcribed audio with speaker labels for readability.
- **process_pdf**: Extracts text from PDF files page by page with improved formatting.
- **process_docx**: Intelligently groups DOCX paragraphs into meaningful chunks based on content structure, size, and natural breaks.
- **process_csv**: Processes CSV files in chunks with column formatting.
- **process_mp3**: Transcribes MP3 audio files using AWS Transcribe with speaker diarization and PII redaction.
- **parse_responses**: NEW - Uses AI to parse individual responses from observation documents.
- **store_doc_texts**: Orchestrates text extraction based on file type and stores results in S3.

### Main Functions <a name="main-functions"></a>

- **store_doc_chunks**: Handles the creation and storage of document chunks in the vector store with metadata.
- **add_document**: Handles the complete workflow for processing and adding a document to the vector store.
- **process_agenda_documents**: Processes documents for a specific research agenda and document type.

### Execution Flow <a name="execution-flow"></a>

The script first sets up AWS credentials using `boto3` and initializes various helper functions to download, extract, and process text from research agenda documents in the S3 bucket. It supports multiple file formats and automatically handles text extraction, transcription for audio files, AI-powered response parsing for observation documents, and semantic chunking. The processed chunks are stored in a vector store with rich metadata including document names, descriptions, types, and source information for efficient retrieval and embedding-based search capabilities.

## Detailed Function Descriptions <a name="detailed-function-descriptions"></a>

### Function: `format_diarized_transcript` <a name="format_diarized_transcript"></a>

**Source**: [documents.py lines 26-58](../../../cdk/lambda/data_ingestion/src/processing/documents.py)

#### Purpose

Formats AWS Transcribe output with speaker diarization into a readable transcript format with labeled speakers.

#### Function Signature

```python
def format_diarized_transcript(data: Dict[str, Any]) -> str
```

#### Process Flow

1. **Speaker Mapping**: Creates a mapping from AWS speaker labels (spk_0, spk_1) to human-readable labels (Speaker 1, Speaker 2).
2. **Timeline Processing**: Iterates through transcribed items and matches them with speaker segments based on timestamps.
3. **Text Formatting**: Combines words and punctuation while maintaining speaker attribution and proper formatting.

#### Parameters

- **`data` (Dict[str, Any])**: JSON data from AWS Transcribe containing speaker labels and transcribed items with the following structure:
  - `results.speaker_labels.segments`: Array of speaker segments with timing information
  - `results.items`: Array of transcribed words and punctuation with timestamps

#### Return Value

- **str**: Returns a formatted string with speaker-labeled transcript text, with each speaker's dialogue clearly separated and labeled.

#### Example Input/Output

```python
# Input: AWS Transcribe JSON with speaker diarization
# Output:
# "Speaker 1: Hello, how are you today?
#
# Speaker 2: I'm doing well, thank you for asking.
#
# Speaker 1: That's great to hear."
```

### Function: `process_pdf` <a name="process_pdf"></a>

**Source**: [documents.py lines 60-75](../../../cdk/lambda/data_ingestion/src/processing/documents.py)

#### Purpose

Extracts text from PDF files page by page and stores each page as a separate text file in S3.

#### Function Signature

```python
def process_pdf(tmp_file_path: str, filename: str, output_bucket: str) -> List[str]
```

#### Process Flow

1. **PDF Reading**: Opens the PDF file using PyPDF2's PdfReader.
2. **Page Processing**: Iterates through each page and extracts text content with enhanced formatting.
3. **Text Cleaning**: Removes null bytes and normalizes paragraph breaks for better readability.
4. **S3 Storage**: Uploads each page's text as a separate file to the specified S3 bucket.

#### Parameters

- **`tmp_file_path` (str)**: Absolute path to the temporary PDF file downloaded from S3.
- **`filename` (str)**: Base filename (without extension) used as prefix for naming output text files.
- **`output_bucket` (str)**: Name of the S3 bucket where extracted text files will be stored.

#### Return Value

- **List[str]**: Returns a list of S3 keys for the stored text files, formatted as `{filename}_page_{page_num}.txt`.

#### Text Processing Features

- Removes null bytes and handles encoding issues
- Converts multiple newlines to paragraph markers
- Normalizes spacing while preserving document structure
- UTF-8 encoding for all output files

#### Example Usage

```python
output_keys = process_pdf(
    tmp_file_path='/tmp/document.pdf',
    filename='agendas/education-study-2024/context_documents/research_paper',  # Base name without extension
    output_bucket='text-extraction-bucket'
)
# Returns: ['agendas/education-study-2024/context_documents/research_paper_page_1.txt',
#          'agendas/education-study-2024/context_documents/research_paper_page_2.txt', ...]
```

### Function: `process_docx` <a name="process_docx"></a>

**Source**: [documents.py lines 124-235](../../../cdk/lambda/data_ingestion/src/processing/documents.py)

#### Purpose

Extracts text from DOCX files by intelligently grouping paragraphs into meaningful chunks and stores each chunk as a separate text file in S3. This approach creates more coherent content blocks suitable for embedding and retrieval, rather than fragmenting text at individual paragraph boundaries.

#### Function Signature

```python
def process_docx(tmp_file_path: str, filename: str, output_bucket: str) -> List[str]
```

#### Process Flow

1. **DOCX Reading**: Opens the DOCX file using the python-docx library.
2. **Paragraph Analysis**: Extracts all non-empty paragraphs and analyzes their formatting to identify potential headings.
3. **Intelligent Chunking**: Groups paragraphs into meaningful chunks based on:
   - Content size (target 1000-3000 characters per chunk)
   - Natural breaks (headings, formatting changes)
   - Semantic boundaries (sentence endings, section breaks)
4. **Heading Detection**: Identifies headings using multiple heuristics:
   - Bold formatting
   - Larger font sizes
   - Heading styles
   - All caps text
   - Numbered sections
   - Title case patterns
5. **Fallback Strategy**: If intelligent chunking produces inadequate results, falls back to size-based grouping.
6. **S3 Storage**: Uploads each chunk as a separate file to the specified S3 bucket.

#### Parameters

- **`tmp_file_path` (str)**: Absolute path to the temporary DOCX file downloaded from S3.
- **`filename` (str)**: Original filename (without extension) used for naming output text files.
- **`output_bucket` (str)**: Name of the S3 bucket where extracted text files will be stored.

#### Return Value

- **List[str]**: Returns a list of S3 keys for the stored text files, formatted as `{filename}_page_{chunk_num}.txt` where chunk_num corresponds to logical content chunks.

#### Chunking Configuration

- **MIN_CHUNK_SIZE**: 500 characters (minimum chunk size)
- **TARGET_CHUNK_SIZE**: 2000 characters (optimal chunk size)
- **MAX_CHUNK_SIZE**: 4000 characters (maximum chunk size)

#### Key Improvements

- **Meaningful Chunks**: Creates coherent content blocks instead of individual paragraphs
- **Context Preservation**: Maintains paragraph boundaries within chunks while grouping related content
- **Smart Breaks**: Respects natural document structure (headings, sections)
- **Size Optimization**: Balances chunk size for optimal embedding and retrieval performance
- **Robust Fallbacks**: Handles edge cases with alternative chunking strategies

#### Processing Features

- Automatically skips empty paragraphs to avoid creating unnecessary files
- Maintains UTF-8 encoding for all text output
- Preserves paragraph structure and formatting context
- Sequential numbering only for paragraphs with content

#### Example Usage

```python
output_keys = process_docx(
    tmp_file_path='/tmp/report.docx',
    filename='annual_report',
    output_bucket='text-extraction-bucket'
)
# Returns: ['annual_report_page_1.txt', 'annual_report_page_3.txt', ...]
# (skips empty paragraphs, hence non-sequential numbering)
```

### Function: `process_csv` <a name="process_csv"></a>

**Source**: [documents.py lines 91-122](../../../cdk/lambda/data_ingestion/src/processing/documents.py)

#### Purpose

Processes CSV files row by row and stores each row as formatted text in S3. Each row is converted to a readable key-value format for better text processing and embedding generation.

#### Function Signature

```python
def process_csv(tmp_file_path: str, filename: str, output_bucket: str) -> List[str]
```

#### Process Flow

1. **CSV Reading**: Loads the CSV file using the csv.DictReader for automatic header handling.
2. **Row Processing**: Iterates through each data row, converting it to formatted text.
3. **Content Filtering**: Only creates files for rows with actual content (non-empty values).
4. **Text Formatting**: Formats each row as key-value pairs separated by semicolons.
5. **S3 Storage**: Uploads each formatted row as a separate text file.

#### Parameters

- **`tmp_file_path` (str)**: Absolute path to the temporary CSV file downloaded from S3.
- **`filename` (str)**: Base filename (without extension) used as prefix for naming output text files.
- **`output_bucket` (str)**: Name of the S3 bucket where extracted text files will be stored.

#### Return Value

- **List[str]**: Returns a list of S3 keys for the stored text files, formatted as `{filename}_row_{row_index}.txt`.

#### Processing Features

- **Intelligent Content Filtering**: Only includes columns with non-empty values in the formatted output
- **UTF-8 Encoding**: All text files are saved with UTF-8 encoding
- **Structured Format**: Each row is formatted as "column: value; column: value; ..." for better readability
- **Empty Row Handling**: Skips rows with no meaningful content to avoid creating empty files

#### Example Input/Output

```python
# Input CSV:
# name,age,email,comment
# John,25,john@email.com,Great course
# Jane,,jane@email.com,

# Output files:
# agendas/study-789/observation_documents/student_survey_row_0.txt: "name: John; age: 25; email: john@email.com; comment: Great course"
# agendas/study-789/observation_documents/student_survey_row_1.txt: "name: Jane; email: jane@email.com"

output_keys = process_csv(
    tmp_file_path='/tmp/survey_data.csv',
    filename='agendas/study-789/observation_documents/student_survey',  # Base name without extension
    output_bucket='text-extraction-bucket'
)
# Returns: ['agendas/study-789/observation_documents/student_survey_row_0.txt',
#          'agendas/study-789/observation_documents/student_survey_row_1.txt']
```

### Function: `process_mp3` <a name="process_mp3"></a>

**Source**: [documents.py lines 124-170](../../../cdk/lambda/data_ingestion/src/processing/documents.py)

#### Purpose

Transcribes MP3 audio files to text using AWS Transcribe with speaker diarization and PII redaction, then stores the formatted transcript in S3.

#### Function Signature

```python
def process_mp3(tmp_file_path: str, filename: str, output_bucket: str) -> List[str]
```

#### Process Flow

1. **Transcription Job Setup**: Creates an AWS Transcribe job with speaker labeling and PII redaction enabled.
2. **Job Monitoring**: Polls the transcription job status until completion with proper error handling.
3. **Result Processing**: Downloads and processes the transcription results from the provided URI.
4. **Speaker Formatting**: Uses `format_diarized_transcript` to create readable speaker-labeled text.
5. **S3 Storage**: Uploads the formatted transcript to the specified S3 bucket.

#### Parameters

- **`tmp_file_path` (str)**: Absolute path to the temporary MP3 file downloaded from S3 (note: parameter exists for consistency but file is accessed via S3 URI).
- **`filename` (str)**: Full S3 key path to the MP3 file for the transcription job (e.g., "agendas/study-123/observation_documents/audio.mp3").
- **`output_bucket` (str)**: Name of the S3 bucket where the transcribed text file will be stored.

#### Return Value

- **List[str]**: Returns a list containing the S3 key for the transcript file, formatted as `{filename}_transcript_1.txt`.

#### Processing Features

- **Speaker Diarization**: Identifies and labels up to 10 different speakers in the audio
- **PII Redaction**: Automatically removes sensitive information including names, emails, phone numbers, SSNs, addresses, and financial information
- **Real-time Monitoring**: Continuously polls job status with 5-second intervals until completion
- **Error Handling**: Raises exceptions for failed transcription jobs
- **Unique Job Naming**: Generates unique transcription job names to avoid conflicts

#### Transcription Configuration

- **Language**: English (US) - "en-US"
- **Speaker Labels**: Up to 10 speakers with automatic labeling
- **Content Redaction**: Comprehensive PII redaction with both redacted and unredacted versions
- **Audio Format**: MP3 files processed directly from S3

#### Example Usage

```python
output_keys = process_mp3(
    tmp_file_path='/tmp/meeting.mp3',  # For interface consistency
    filename='agendas/study-123/observation_documents/focus_group.mp3',  # Full S3 key path
    output_bucket='text-extraction-bucket'
)
# Returns: ['agendas/study-123/observation_documents/focus_group_transcript_1.txt']
```

#### Error Conditions

- Raises Exception if transcription job fails
- Job timeout handling through continuous status polling
- S3 access errors for media file URI
- Invalid audio format or corrupted file handling

### Function: `parse_responses` <a name="parse_responses"></a>

**Source**: [documents.py lines 172-230](../../../cdk/lambda/data_ingestion/src/processing/documents.py)

#### Purpose

Parses individual responses from observation documents using AI-powered text analysis and stores them in the database. Handles both AI-parsed content and direct CSV row processing.

#### Function Signature

```python
def parse_responses(
    doc_text: str,
    chunk_type: str,
    doc_id: str,
    agenda_id: str,
    file_path: str,
    db_connection: PgConnection
) -> List[str]
```

#### Process Flow

1. **Processing Type Detection**: Determines if the content is a CSV row (direct processing) or requires AI parsing.
2. **CSV Row Handling**: For CSV rows, stores content directly without LLM processing via `store_csv_row_response`.
3. **AI Analysis**: For other content, uses AWS Bedrock with Meta Llama 3 70B Instruct model to analyze document text.
4. **Response Extraction**: Extracts individual student responses from survey or observation text.
5. **JSON Parsing**: Safely parses the AI-generated JSON response list with comprehensive error handling.
6. **Database Storage**: Stores each individual response in the individual_responses table with metadata.
7. **S3 Storage**: Uploads each response as a separate text file to the scoring bucket.

#### Parameters

- **`doc_text` (str)**: The text content of the document to parse.
- **`chunk_type` (str)**: The type of chunk being processed ("row" for CSV rows, "page" for other content).
- **`doc_id` (str)**: The UUID of the research observation document.
- **`agenda_id` (str)**: The UUID of the research agenda.
- **`file_path` (str)**: The S3 file path for naming response files.
- **`db_connection` (PgConnection)**: The PostgreSQL database connection object.

#### Return Value

- **List[str]**: Returns a list of parsed individual responses. For CSV rows, returns a single-item list containing the row content.

#### Processing Features

- **Dual Processing Modes**: Handles both CSV rows (direct) and text content (AI-parsed)
- **AI Model Integration**: Uses Meta Llama 3 70B Instruct for intelligent text parsing
- **JSON Safety**: Robust JSON parsing with bracket matching and error recovery
- **Database Integration**: Stores responses with proper relationships and metadata
- **File Management**: Creates individual response files in S3 for downstream processing
- **Transaction Safety**: Includes rollback handling for database errors

#### AI Prompt Configuration

- **Temperature**: 0.0 for consistent, deterministic parsing
- **Max Generation Length**: 4096 tokens
- **Output Format**: JSON array of string responses
- **Error Recovery**: Returns empty list for unparseable content

#### Database Schema

Stores responses in `individual_responses` table with:

- `observation_id`: Links to research observation
- `research_agenda_id`: Links to research agenda
- `response_text`: The actual response content
- `response_order`: Sequential ordering within the document
- `metadata`: JSON with processing information
- `file_path`: S3 path to the response file

#### Example Usage

```python
# For regular text content
responses = parse_responses(
    doc_text="Student 1: Great course. Student 2: Very helpful material.",
    chunk_type="page",
    doc_id="obs-123",
    agenda_id="agenda-456",
    file_path="survey_page_1.txt",
    db_connection=pg_conn
)
# Returns: ["Great course.", "Very helpful material."]

# For CSV row
responses = parse_responses(
    doc_text="name: John; rating: 5; comment: Excellent",
    chunk_type="row",
    doc_id="obs-123",
    agenda_id="agenda-456",
    file_path="survey_row_0.csv",
    db_connection=pg_conn
)
# Returns: ["name: John; rating: 5; comment: Excellent"]
```

### Function: `store_doc_texts` <a name="store_doc_texts"></a>

**Source**: [documents.py lines 233-263](../../../cdk/lambda/data_ingestion/src/processing/documents.py)

#### Purpose

Orchestrates text extraction from various file formats and stores the results in S3. Acts as a dispatcher that determines the appropriate processing method based on file type.

#### Function Signature

```python
def store_doc_texts(
    bucket: str,
    agenda: str,
    document_type: str,
    filename: str,
    output_bucket: str
) -> List[str]
```

#### Process Flow

1. **File Download**: Downloads the document from the source S3 bucket to a temporary local file.
2. **Format Detection**: Determines the file type based on the file extension (case-insensitive).
3. **Processing Dispatch**: Calls the appropriate processing function based on detected format:
   - PDF files → `process_pdf()`
   - DOCX files → `process_docx()`
   - CSV files → `process_csv()`
   - MP3 files → `process_mp3()`
4. **Cleanup**: Removes the temporary file after processing to free disk space.

#### Parameters

- **`bucket` (str)**: The name of the S3 bucket containing the source document.
- **`agenda` (str)**: The research agenda ID (currently used for context, not in file path construction).
- **`document_type` (str)**: The document type ("context_documents" or "observation_documents").
- **`filename` (str)**: The full S3 key path to the document file to be processed (e.g., "agendas/study-123/context_documents/report.pdf").
- **`output_bucket` (str)**: The name of the S3 bucket for storing the extracted text files.

#### Return Value

- **List[str]**: Returns a list of S3 keys for the stored text files. The format depends on the file type:
  - PDF: `{basename}_page_{num}.txt`
  - DOCX: `{basename}_page_{num}.txt` (non-empty paragraphs only)
  - CSV: `{basename}_row_{index}.txt`
  - MP3: `{basename}_transcript_1.txt`

#### Supported File Formats

- **PDF (.pdf)**: Page-by-page text extraction with formatting improvements
- **DOCX (.docx)**: Paragraph-by-paragraph extraction, skipping empty content
- **CSV (.csv)**: Row-by-row processing with structured text formatting
- **MP3 (.mp3)**: Audio transcription with speaker diarization and PII redaction

#### Error Handling

- File download failures are propagated to calling functions
- Temporary file cleanup occurs even if processing fails
- Unsupported file types return empty lists
- Individual processor errors are handled by respective functions

#### Example Usage

```python
text_keys = store_doc_texts(
    bucket='rdi-documents',
    agenda='education-study-2024',  # For context
    document_type='observation_documents',
    filename='agendas/education-study-2024/observation_documents/survey.pdf',
    output_bucket='text-processing-bucket'
)
# Returns: ['agendas/education-study-2024/observation_documents/survey_page_1.txt',
#          'agendas/education-study-2024/observation_documents/survey_page_2.txt', ...]
```

#### Performance Considerations

- Uses temporary files to minimize memory usage for large documents
- Automatic cleanup prevents disk space accumulation
- Processing is sequential (not parallel) to manage resource usage
- File format detection is case-insensitive for flexibility

### Function: `store_doc_chunks` <a name="store_doc_chunks"></a>

**Source**: [documents.py lines 265-321](../../../cdk/lambda/data_ingestion/src/processing/documents.py)

#### Purpose

Creates semantic chunks from extracted text and stores them in the vector store with comprehensive metadata. Handles both semantic chunking for regular content and direct processing for CSV rows.

#### Function Signature

```python
def store_doc_chunks(
    bucket: str,
    filenames: List[str],
    document_type: str,
    doc_name: str,
    doc_description: str,
    agenda: str,
    doc_id: str,
    db_connection: PgConnection,
    vectorstore: PGVector,
    embeddings: BedrockEmbeddings
) -> List[Document]
```

#### Process Flow

1. **Text Retrieval**: Downloads and decodes each text file from the S3 bucket.
2. **Filename Parsing**: Extracts document name, chunk type (page/row), and section number from filenames.
3. **Processing Type Detection**: Determines if content is a CSV row or requires semantic chunking.
4. **Response Parsing**: For observation documents, triggers AI-powered response parsing.
5. **Chunk Creation**:
   - For CSV rows: Creates single document chunks without semantic splitting
   - For other content: Uses SemanticChunker to create meaningful text segments
6. **Metadata Assignment**: Adds comprehensive metadata including document type, name, description, and source information.
7. **Cleanup**: Deletes temporary text files from S3 after processing.

#### Parameters

- **`bucket` (str)**: The name of the S3 bucket containing the text files to process.
- **`filenames` (List[str])**: A list of S3 keys for the text files to be chunked (extracted text files from previous processing step).
- **`document_type` (str)**: The type of document ("context_documents" or "observation_documents").
- **`doc_name` (str)**: The display name of the document used in metadata.
- **`doc_description` (str)**: The description of the document's content for context.
- **`agenda` (str)**: The agenda ID for organizing and tracking.
- **`doc_id` (str)**: The unique identifier for the document.
- **`db_connection` (PgConnection)**: The PostgreSQL database connection for storing responses.
- **`vectorstore` (PGVector)**: The vector store instance for storing document chunks.
- **`embeddings` (BedrockEmbeddings)**: The embeddings instance for semantic chunking.

#### Return Value

- **List[Document]**: Returns a list of all document chunks created from the processed files, ready for vector store indexing.

#### Processing Features

- **Dual Processing Modes**:
  - Semantic chunking for regular text content (pages, paragraphs)
  - Direct processing for structured CSV rows
- **Response Integration**: Automatically triggers response parsing for observation documents
- **UUID Management**: Generates unique identifiers for each source file's chunks
- **Metadata Enhancement**: Rich metadata including source paths, document sections, and processing flags
- **Content Filtering**: Skips empty chunks to maintain data quality

#### Document Metadata Structure

Each chunk includes comprehensive metadata:

- `source`: Full S3 path to the original text file
- `document_section`: Type and number (e.g., "page 1", "row 5")
- `document_id`: Unique UUID for the source file
- `document_type`: Context or observation document type
- `document_name`: Human-readable document name
- `document_description`: Document content description
- `is_csv_row`: Boolean flag indicating CSV row processing

#### Example Usage

```python
chunks = store_doc_chunks(
    bucket='text-processing-bucket',
    filenames=[
        'survey_page_1.txt',
        'survey_page_2.txt',
        'responses_row_0.txt'
    ],
    document_type='observation_documents',
    doc_name='Student Survey 2024',
    doc_description='End-of-semester student feedback survey',
    agenda='education-study-2024',
    doc_id='obs-doc-789',
    db_connection=postgres_connection,
    vectorstore=pg_vector_store,
    embeddings=bedrock_embeddings
)
# Returns: List of Document objects with embedded chunks
```

#### Performance and Cleanup

- **Memory Efficient**: Processes files sequentially to manage memory usage
- **Automatic Cleanup**: Deletes processed text files from S3 to prevent accumulation
- **Error Recovery**: Continues processing remaining files if individual files fail
- **Transaction Safety**: Database operations include proper error handling and rollback

### Function: `add_document` <a name="add_document"></a>

**Source**: [documents.py lines 323-362](../../../cdk/lambda/data_ingestion/src/processing/documents.py)

#### Purpose

Handles the complete workflow for processing and adding a document to the vector store. This function orchestrates the entire document processing pipeline from text extraction to vector storage.

#### Function Signature

```python
def add_document(
    bucket: str,
    agenda: str,
    document_type: str,
    filename: str,
    doc_name: str,
    doc_description: str,
    doc_id: str,
    db_connection: PgConnection,
    vectorstore: PGVector,
    embeddings: BedrockEmbeddings,
    output_bucket: str = EMBEDDING_BUCKET_NAME
) -> List[Document]
```

#### Process Flow

1. **Text Extraction**: Calls `store_doc_texts` to extract and store text content from the source document.
2. **Chunk Processing**: Calls `store_doc_chunks` to create semantic chunks and store them in the vector store.
3. **Result Aggregation**: Returns the complete list of document chunks created for the processed document.

#### Parameters

- **`bucket` (str)**: The name of the S3 bucket containing the source document.
- **`agenda` (str)**: The agenda ID folder within the bucket for organization.
- **`document_type` (str)**: The document type folder ("context_documents" or "observation_documents").
- **`filename` (str)**: The full S3 key path to the document file to be processed (e.g., "agendas/study-123/context_documents/report.pdf").
- **`doc_name` (str)**: The display name of the document for metadata and user interfaces.
- **`doc_description` (str)**: The description of the document's content.
- **`doc_id` (str)**: The unique identifier for the document from the database.
- **`db_connection` (PgConnection)**: The PostgreSQL database connection for storing individual responses.
- **`vectorstore` (PGVector)**: The vector store instance for storing document chunks.
- **`embeddings` (BedrockEmbeddings)**: The embeddings instance for semantic processing.
- **`output_bucket` (str, optional)**: The S3 bucket for temporary text storage. Defaults to `EMBEDDING_BUCKET_NAME`.

#### Return Value

- **List[Document]**: Returns a list of all document chunks created for the processed document, ready for vector store indexing.

#### Workflow Integration

This function serves as the primary orchestrator that:

- Bridges file-level processing (`store_doc_texts`) with chunk-level processing (`store_doc_chunks`)
- Ensures consistent parameter passing between processing stages
- Provides a clean interface for document addition to the vector store
- Handles the complete document lifecycle from raw file to searchable chunks

#### Example Usage

```python
document_chunks = add_document(
    bucket='rdi-documents-bucket',
    agenda='education-research-2024',
    document_type='context_documents',
    filename='agendas/education-research-2024/context_documents/literature_review.pdf',  # Full S3 key
    doc_name='Educational Technology Literature Review',
    doc_description='Comprehensive review of recent educational technology research',
    doc_id='ctx-doc-456',
    db_connection=postgres_connection,
    vectorstore=pgvector_instance,
    embeddings=bedrock_embeddings,
    output_bucket='text-processing-temp'
)
# Returns: List of Document chunks with embeddings ready for search
```

#### Error Propagation

- Text extraction errors from `store_doc_texts` are propagated upward
- Chunking and storage errors from `store_doc_chunks` are propagated upward
- Database connection issues affect response parsing for observation documents
- S3 access errors affect both text extraction and temporary file storage

### Function: `process_agenda_documents` <a name="process_agenda_documents"></a>

**Source**: [documents.py lines 364-410](../../../cdk/lambda/data_ingestion/src/processing/documents.py)

#### Purpose

Processes documents for a specific research agenda and document type, managing the complete indexing workflow. This function serves as the top-level orchestrator for batch document processing and vector store management.

#### Function Signature

```python
def process_agenda_documents(
    bucket: str,
    agenda: str,
    document_type: str,
    file_name: str,
    doc_name: str,
    doc_description: str,
    doc_id: str,
    db_connection: PgConnection,
    vectorstore: PGVector,
    embeddings: BedrockEmbeddings,
    record_manager: SQLRecordManager
) -> None
```

#### Process Flow

1. **File Discovery**: Uses S3 paginator to efficiently find files matching the specific agenda, document type, and filename pattern.
2. **Format Filtering**: Processes only supported file formats (PDF, DOCX, TXT, MP3, CSV) and ignores unsupported files.
3. **Document Processing**: For each qualifying file, calls `add_document` to perform complete processing workflow.
4. **Chunk Aggregation**: Collects all document chunks from processed files for batch indexing.
5. **Index Management**: Uses SQLRecordManager to maintain an incremental index of processed documents with cleanup.
6. **Status Logging**: Provides detailed logging of the indexing process, results, and any issues encountered.

#### Parameters

- **`bucket` (str)**: The name of the S3 bucket containing agenda documents.
- **`agenda` (str)**: The research agenda ID used to filter and organize documents.
- **`document_type` (str)**: The type of documents to process ("context_documents" or "observation_documents").
- **`file_name` (str)**: The basename of the file (without extension) used as a prefix filter for S3 object discovery.
- **`doc_name` (str)**: The display name for the document used in metadata.
- **`doc_description` (str)**: The description of the document's content.
- **`doc_id` (str)**: The unique identifier for the document from the database.
- **`db_connection` (PgConnection)**: The PostgreSQL database connection for storing individual responses.
- **`vectorstore` (PGVector)**: The vector store instance for storing processed chunks.
- **`embeddings` (BedrockEmbeddings)**: The embeddings instance for semantic processing.
- **`record_manager` (SQLRecordManager)**: Manages the list of documents in the vector store for incremental indexing.

#### Return Value

- **None**: This function does not return a value but processes and indexes documents in the vector store as a side effect.

#### Supported File Formats

- **PDF (.pdf)**: Page-by-page text extraction with formatting
- **DOCX (.docx)**: Paragraph-level processing
- **TXT (.txt)**: Direct text processing
- **MP3 (.mp3)**: Audio transcription with speaker diarization
- **CSV (.csv)**: Row-by-row structured data processing

#### Index Management Features

- **Incremental Indexing**: Uses SQLRecordManager to track processed documents and avoid reprocessing
- **Cleanup Strategy**: "incremental" cleanup removes outdated or deleted source documents from the vector store
- **Source ID Tracking**: Uses "source" metadata field as the key for tracking document versions
- **Batch Processing**: Efficiently handles multiple documents in a single indexing operation

#### S3 Integration

- **Paginated Discovery**: Uses S3 paginator for efficient file discovery without loading all objects into memory
- **Prefix Filtering**: Automatically filters files based on agenda path structure
- **Empty Bucket Handling**: Gracefully handles empty buckets or missing prefixes
- **Large Dataset Support**: Pagination prevents memory issues with large document collections

#### Example Usage

```python
# Set up record manager
record_manager = SQLRecordManager(
    namespace="pgvector/agenda_edu2024_observations",
    db_url=connection_string
)
record_manager.create_schema()

# Process all observation documents for an agenda
process_agenda_documents(
    bucket='research-data-bucket',
    agenda='education-study-2024',
    document_type='observation_documents',
    file_name='student_feedback.csv',
    doc_name='Student Course Feedback',
    doc_description='End-of-semester student evaluations and comments',
    doc_id='obs-doc-789',
    db_connection=postgres_connection,
    vectorstore=pgvector_instance,
    embeddings=bedrock_embeddings,
    record_manager=record_manager
)
```

#### Logging and Monitoring

- **Processing Status**: Logs the start and completion of document processing
- **Index Results**: Detailed logging of indexing updates including added, updated, and removed documents
- **Error Handling**: Comprehensive error logging for failed file processing
- **Empty Dataset Handling**: Clear logging when no documents are found for processing

#### Performance Considerations

- **Memory Efficient**: Processes files individually and aggregates chunks for batch indexing
- **Scalable Discovery**: Uses S3 pagination to handle large numbers of files
- **Incremental Updates**: Only processes changed or new documents through SQLRecordManager
- **Resource Management**: Cleans up temporary resources after processing

[🔼 Back to top](#table-of-contents)
