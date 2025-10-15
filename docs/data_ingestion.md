# Data Ingestion System Documentation

## Table of Contents

- [Overview](#overview)
- [System Architecture](#system-architecture)
- [Key Components](#key-components)
- [Recent Updates](#recent-updates)
- [Core Modules](#core-modules)
  - [Main Handler](#main-handler)
  - [Vector Store Management](#vector-store-management)
  - [Document Processing](#document-processing)
  - [Helper Functions](#helper-functions)
- [Database Integration](#database-integration)
- [Supported File Formats](#supported-file-formats)
- [Processing Workflow](#processing-workflow)
- [Configuration](#configuration)
- [Error Handling](#error-handling)

> 💡 **Quick Access to Detailed Documentation**:
>
> - [Helper Functions Deep Dive →](data_ingestion/helpers/helper.md)
> - [Vector Store Deep Dive →](data_ingestion/helpers/vectorstore.md)
> - [Document Processing Deep Dive →](data_ingestion/processing/documents.md)

## Overview

The Research Data Insights data ingestion system is a comprehensive AWS Lambda-based solution that processes research agenda documents from S3 buckets, extracts text content, creates semantic embeddings, and stores the processed data in a PostgreSQL vector database. The system supports multiple file formats and provides intelligent document chunking with rich metadata for efficient retrieval and analysis.

### 📚 Deep Dive Documentation

For detailed technical implementation and function-level documentation, see:

- **[Helper Functions](data_ingestion/helpers/helper.md)**: Core infrastructure functions including vector store initialization and agenda data processing
- **[Vector Store Management](data_ingestion/helpers/vectorstore.md)**: Vector store update operations and configuration management
- **[Document Processing](data_ingestion/processing/documents.md)**: Comprehensive documentation of text extraction, chunking, and storage functions for all supported file formats

## System Architecture

The data ingestion system follows a modular architecture with the following key layers:

- **Event Handler Layer**: AWS Lambda function that processes S3 events
- **Document Processing Layer**: Handles text extraction from various file formats
- **Vector Store Layer**: Manages embeddings and database storage
- **Database Layer**: PostgreSQL with pgvector extension for vector operations

## Key Components

### AWS Services Integration

- **S3**: Document storage and temporary file management
- **Lambda**: Serverless compute for processing workflows
- **Bedrock**: AI embeddings using Amazon Titan Text Embeddings V2
- **Transcribe**: Audio-to-text conversion with speaker diarization
- **RDS Proxy**: Database connection management
- **Secrets Manager**: Secure credential storage
- **Systems Manager**: Parameter management

### Core Technologies

- **LangChain**: Document processing and semantic chunking
- **PGVector**: PostgreSQL vector database extension
- **psycopg2**: PostgreSQL database connectivity
- **Pandas**: CSV data processing
- **PyPDF2**: PDF text extraction
- **python-docx**: DOCX document processing

## Recent Updates

The system has undergone significant enhancements to improve functionality and reliability:

### Enhanced Database Integration

- **Improved Connection Handling**: Updated to use `PgConnection` type for better type safety and connection management
- **Individual Response Parsing**: New functionality to parse and store individual responses from observation documents using AI-powered text analysis
- **Enhanced Metadata Storage**: Expanded document metadata with `doc_id` parameter for better tracking

### Document Type Evolution

- **Updated Document Types**: Support for new document type formats ("context_documents"/"observation_documents") replacing legacy formats
- **Better Type Safety**: Enhanced parameter validation and type checking throughout the system
- **Improved File Path Parsing**: Enhanced S3 file path parsing to extract document metadata from database

### Function Signature Updates

- **Consistent Parameter Handling**: Standardized function signatures across all modules
- **Database Connection Parameter**: Added explicit `db_connection` parameter to core functions
- **Document ID Tracking**: Integrated `doc_id` parameter for comprehensive document lifecycle management

## Core Modules

### Main Handler

The main entry point for the data ingestion system is located in [main.py](../cdk/lambda/data_ingestion/src/main.py). Key functions include:

- **`handler(event, context)`**: Primary Lambda function handler that processes S3 events
- **`get_secret()`**: Retrieves database credentials from AWS Secrets Manager
- **`get_parameter()`**: Fetches embedding model configuration from Systems Manager
- **`connect_to_db()`**: Establishes PostgreSQL database connections with proper error handling
- **`parse_s3_file_path()`**: Parses S3 file paths and retrieves document metadata from database
- **`update_vectorstore_from_s3()`**: Orchestrates the complete document processing workflow

### Vector Store Management

The vector store functionality is managed through [vectorstore.py](../cdk/lambda/data_ingestion/src/helpers/vectorstore.py):

- **`update_vectorstore()`**: Main function that coordinates document processing and vector storage
- Supports updated document type formats ("context_documents"/"observation_documents")
- Handles database connection management and error recovery
- Integrates with the helper module for comprehensive document processing

📖 **For detailed implementation documentation**: [Vector Store Deep Dive](data_ingestion/helpers/vectorstore.md)

### Document Processing

The document processing engine is implemented in [documents.py](../cdk/lambda/data_ingestion/src/processing/documents.py):

#### Text Extraction Functions

- **`process_pdf()`**: Extracts text from PDF files page by page with improved formatting
- **`process_docx()`**: Intelligently groups DOCX paragraphs into meaningful chunks (1000-3000 chars) based on content structure and natural breaks
- **`process_csv()`**: Handles CSV files with intelligent column cleaning and chunking
- **`process_mp3()`**: Transcribes audio files using AWS Transcribe with speaker diarization and PII redaction

#### Document Management Functions

- **`store_doc_texts()`**: Orchestrates text extraction based on file type
- **`store_doc_chunks()`**: Creates semantic chunks and stores them with metadata
- **`add_document()`**: Complete workflow for adding documents to the vector store
- **`process_agenda_documents()`**: Processes all documents for a research agenda

#### Enhanced Response Processing

- **`parse_responses()`**: New functionality to extract and store individual responses from observation documents
- Uses AWS Bedrock with Meta Llama 3 70B Instruct model for intelligent text parsing
- Supports structured data extraction from research documents
- Integrates with the database to store parsed responses with proper relationships

📖 **For detailed implementation documentation**: [Document Processing Deep Dive](data_ingestion/processing/documents.md)

### Helper Functions

The helper module [helper.py](../cdk/lambda/data_ingestion/src/helpers/helper.py) provides core infrastructure:

- **`get_vectorstore()`**: Initializes PGVector instances with proper configuration
- **`store_agenda_data()`**: Main orchestration function for document processing workflows
- Enhanced error handling and logging throughout all operations

📖 **For detailed implementation documentation**: [Helper Functions Deep Dive](data_ingestion/helpers/helper.md)

## Database Integration

### Schema Updates

The system includes several database migrations to support enhanced functionality:

#### Individual Responses Table

New table structure defined in [004_individual_responses.js](../cdk/lambda/db_setup/migrations/004_individual_responses.js):

- Stores parsed individual responses from observation documents
- Links responses to research observations and agendas
- Includes metadata and ordering information

#### AI Settings Enhancement

Updates to research agenda table in [002_agenda_ai_settings.js](../cdk/lambda/db_setup/migrations/002_agenda_ai_settings.js):

- Hyperparameter settings for AI model configuration
- JSONB storage for flexible configuration management

#### Scoring Models Integration

Enhanced scoring capabilities in [003_agenda_scoring.js](../cdk/lambda/db_setup/migrations/003_agenda_scoring.js):

- Support for multiple scoring models
- Configurable scoring methods and parameters

### Connection Management

The system uses PostgreSQL connection pooling through RDS Proxy for:

- Improved connection reliability
- Better resource utilization
- Enhanced security through IAM authentication
- Automatic failover capabilities

## Supported File Formats

### PDF Documents

- Page-by-page text extraction with improved formatting
- Handles complex layouts and formatting
- Preserves document structure in metadata
- Enhanced paragraph detection and formatting

### DOCX Documents

- Paragraph-level processing
- Skips empty content automatically
- Maintains formatting context

### CSV Files

- Intelligent column name cleaning
- Chunked processing for large datasets (100 rows per chunk)
- Structured data formatting for better searchability

### MP3 Audio Files

- AWS Transcribe integration with speaker diarization
- PII redaction for sensitive content
- Speaker-labeled transcript generation
- Support for multiple audio formats

### Plain Text Files

- Direct processing without conversion
- Maintains original formatting and structure

## Processing Workflow

### Document Ingestion Flow

1. **Event Trigger**: S3 object creation triggers Lambda function
2. **File Path Parsing**: System parses S3 path and retrieves document metadata from database
3. **File Analysis**: System determines file type and processing requirements
4. **Text Extraction**: Appropriate processor extracts text content
5. **Response Parsing**: For observation documents, AI-powered parsing extracts individual responses
6. **Semantic Chunking**: LangChain SemanticChunker creates meaningful text segments
7. **Embedding Generation**: Amazon Bedrock creates vector embeddings
8. **Metadata Enhancement**: Rich metadata added including document type, description, and source information
9. **Vector Storage**: Chunks stored in PostgreSQL with pgvector extension
10. **Index Management**: SQLRecordManager maintains processing history
11. **Status Update**: Document upload status updated in database
12. **Cleanup**: Temporary files removed from S3

### Error Recovery

The system includes comprehensive error handling:

- Database connection retry logic
- S3 operation error recovery
- Transcription job monitoring and timeout handling
- Partial processing recovery for large documents

## Configuration

### Environment Variables

The system relies on several environment variables:

- `SM_DB_CREDENTIALS`: AWS Secrets Manager secret for database credentials
- `EMBEDDING_MODEL_PARAM`: Systems Manager parameter for embedding model ID
- `RDS_PROXY_ENDPOINT`: Database proxy endpoint
- `EMBEDDING_BUCKET_NAME`: S3 bucket for temporary text storage
- `BUCKET`: Main S3 bucket for document storage
- `REGION`: AWS region for service operations

### Vector Store Configuration

Vector store settings are managed through configuration dictionaries:

- Collection naming based on document ID
- Database connection parameters from Secrets Manager
- JSONB metadata storage enabled
- Semantic chunking parameters optimized for research documents

## Error Handling

### Database Errors

- Connection pooling through RDS Proxy
- Automatic retry logic for transient failures
- Transaction rollback on processing errors
- Comprehensive error logging

### S3 Operations

- Retry logic for upload/download operations
- Temporary file cleanup on failures
- Bucket access validation

### Processing Errors

- File format validation before processing
- Graceful handling of corrupted documents
- Partial processing recovery
- Detailed error reporting with context

### Transcription Errors

- Job status monitoring with timeouts
- Retry logic for failed transcription jobs
- Fallback processing for audio files
- PII redaction error handling

## Data Ingestion Workflow Diagram

The following diagram illustrates the complete data ingestion workflow from S3 event trigger to vector store indexing:

```mermaid
graph TB
    subgraph "S3 Event Trigger"
        A[Document Uploaded to S3] --> B{S3 Event}
        B --> C[Lambda Handler Triggered]
    end

    subgraph "Event Processing"
        C --> D[Parse S3 File Path]
        D --> E[Extract: agenda_id, document_type, filename, file_type]
        E --> F[Query Database for Document Metadata]
        F --> G[Get: doc_id, doc_name, doc_description]
    end

    subgraph "Document Processing Pipeline"
        G --> H[Initialize Bedrock Embeddings]
        H --> I[Create Vector Store Configuration]
        I --> J[Call update_vectorstore_from_s3]

        J --> K[store_agenda_data]
        K --> L[get_vectorstore - Initialize PGVector]
        L --> M[Create SQLRecordManager]
        M --> N[process_agenda_documents]
    end

    subgraph "File Processing"
        N --> O[S3 File Discovery]
        O --> P{Check File Format}

        P -->|PDF| Q[process_pdf]
        P -->|DOCX| R[process_docx]
        P -->|CSV| S[process_csv]
        P -->|MP3| T[process_mp3]

        Q --> U[Extract Pages → S3]
        R --> V[Extract Paragraphs → S3]
        S --> W[Extract Rows → S3]
        T --> X[AWS Transcribe → Formatted Transcript → S3]
    end

    subgraph "Text Processing & Chunking"
        U --> Y[store_doc_chunks]
        V --> Y
        W --> Y
        X --> Y

        Y --> Z[Download Text Files from S3]
        Z --> AA{Document Type?}

        AA -->|Observation Documents| BB[parse_responses]
        BB --> CC[AI Analysis with Llama 3]
        CC --> DD[Extract Individual Responses]
        DD --> EE[Store in individual_responses Table]
        EE --> FF[Upload Response Files to Scoring Bucket]

        AA -->|All Documents| GG{Content Type?}
        GG -->|CSV Row| HH[Create Single Document Chunk]
        GG -->|Other Content| II[Semantic Chunking with BedrockEmbeddings]

        HH --> JJ[Add Rich Metadata]
        II --> JJ
        FF --> JJ
    end

    subgraph "Vector Store Operations"
        JJ --> KK[Generate Embeddings]
        KK --> LL[Store Chunks in PGVector]
        LL --> MM[Update SQLRecordManager Index]
        MM --> NN[Incremental Index Cleanup]
    end

    subgraph "Database Updates"
        NN --> OO[Update Document Status]
        OO --> PP{Document Type?}
        PP -->|Context Documents| QQ[UPDATE context_documents SET upload_status='uploaded']
        PP -->|Observation Documents| RR[UPDATE research_observations SET upload_status='uploaded']
    end

    subgraph "Cleanup & Response"
        QQ --> SS[Delete Temporary S3 Files]
        RR --> SS
        SS --> TT[Log Processing Results]
        TT --> UU[Return Success Response]
    end

    style A fill:#e1f5fe
    style UU fill:#c8e6c9
    style BB fill:#fff3e0
    style CC fill:#fff3e0
    style KK fill:#f3e5f5
    style LL fill:#f3e5f5
```

### Workflow Phases Explained

#### 1. **Event Trigger & Parsing**

- S3 object creation triggers Lambda function
- File path parsing extracts organizational metadata
- Database lookup retrieves document information

#### 2. **Resource Initialization**

- Bedrock embeddings client setup
- Vector store configuration preparation
- Database connection establishment

#### 3. **File Format Processing**

- **PDF**: Page-by-page text extraction with formatting cleanup
- **DOCX**: Paragraph-level extraction, skipping empty content
- **CSV**: Row-by-row structured data formatting
- **MP3**: AWS Transcribe with speaker diarization and PII redaction

#### 4. **Content Analysis & Response Parsing**

- Observation documents trigger AI-powered response parsing
- Llama 3 70B model extracts individual responses
- Structured storage in database and S3 scoring bucket

#### 5. **Semantic Processing**

- CSV rows processed as single chunks
- Other content undergoes semantic chunking
- Rich metadata attachment for search optimization

#### 6. **Vector Store Operations**

- Embedding generation using Amazon Titan V2
- PostgreSQL vector storage with pgvector extension
- Incremental indexing with SQLRecordManager

#### 7. **Status Updates & Cleanup**

- Document status updates in database
- Temporary file cleanup from S3
- Comprehensive logging and error reporting

### Key Integration Points

- **AWS Services**: S3, Lambda, Bedrock, Transcribe, RDS Proxy, Secrets Manager
- **Database**: PostgreSQL with pgvector extension for vector operations
- **AI Models**: Amazon Titan Text Embeddings V2, Meta Llama 3 70B Instruct
- **Processing Framework**: LangChain for document processing and semantic chunking

### Error Recovery Mechanisms

- Database connection retry logic with RDS Proxy
- S3 operation error recovery and cleanup
- Transcription job monitoring with timeout handling
- Vector store initialization error recovery
- Transaction rollback for data consistency

## Performance Considerations

### Optimization Strategies

- Chunked processing for large CSV files
- Parallel processing where possible
- Efficient memory management for large documents
- Connection pooling for database operations

### Scalability Features

- Lambda concurrency management
- S3 event batching capabilities
- Database connection optimization
- Vector index optimization for search performance

The data ingestion system provides a robust, scalable foundation for processing research documents with comprehensive error handling, multiple file format support, and intelligent semantic processing capabilities.
