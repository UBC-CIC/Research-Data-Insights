# vectorstore.py

## Table of Contents <a name="table-of-contents"></a>

- [Script Overview](#script-overview)
  - [Import Libraries](#import-libraries)
- [Detailed Function Descriptions](#detailed-function-descriptions)
  - [Function: `update_vectorstore`](#update_vectorstore)

## Script Overview <a name="script-overview"></a>

This script provides utility functions to update a vector store with new embeddings from research agenda documents stored in an S3 bucket.

**Source Code**: [vectorstore.py](../../../cdk/lambda/data_ingestion/src/helpers/vectorstore.py)

### Import Libraries <a name="import-libraries"></a>

- **typing.Dict**: Used for typing hints to define dictionaries.
- **langchain_aws.BedrockEmbeddings**: For handling document embeddings.
- **psycopg2.\_psycopg.connection.PgConnection**: For PostgreSQL database connection type safety.
- **store_agenda_data**: Helper functions for storing research agenda data in a vector store.

## Detailed Function Descriptions <a name="detailed-function-descriptions"></a>

### Function: `update_vectorstore` <a name="update_vectorstore"></a>

**Source**: [vectorstore.py lines 5-30](../../../cdk/lambda/data_ingestion/src/helpers/vectorstore.py)

#### Purpose

Updates the vector store with embeddings for research agenda documents in the specified S3 bucket. This function serves as the primary entry point for vector store operations and delegates the actual processing to the `store_agenda_data` function.

#### Function Signature

```python
def update_vectorstore(
    bucket: str,
    agenda_id: str,
    document_type: str,
    file_name: str,
    doc_name: str,
    doc_description: str,
    doc_id: str,
    db_connection: PgConnection,
    vectorstore_config_dict: Dict[str, str],
    embeddings: BedrockEmbeddings
) -> None
```

#### Process Flow

1. **Delegation to Core Function**: Calls the `store_agenda_data` function with all provided parameters to perform the actual document processing and vector store updates.
2. **Vector Store Configuration**: The function relies on the configuration dictionary `vectorstore_config_dict` to set up the vector store connection, which includes details like the collection name, database name, and connection credentials.
3. **Document Processing**: Through the delegated function call, extracts documents, creates embeddings using the `BedrockEmbeddings` instance, and stores the embeddings in the vector store with appropriate metadata.

#### Parameters

- **`bucket` (str)**: Name of the S3 bucket containing the agenda data and source documents.
- **`agenda_id` (str)**: The ID of the research agenda used for organizing and namespacing documents.
- **`document_type` (str)**: The type of documents to process - either "context_documents" or "observation_documents".
- **`file_name` (str)**: The basename of the file (without extension) extracted from the S3 key, used as a prefix filter in document discovery.
- **`doc_name` (str)**: The display name for the document, used in metadata and search results.
- **`doc_description` (str)**: A description of the document's content to provide context for retrieval.
- **`doc_id` (str)**: The unique identifier for the document, typically a UUID from the database.
- **`db_connection` (PgConnection)**: The PostgreSQL database connection object for storing individual response data.
- **`vectorstore_config_dict` (Dict[str, str])**: Configuration dictionary for the vector store containing:
  - `collection_name`: Name for the vector collection
  - `dbname`: PostgreSQL database name
  - `user`: Database username
  - `password`: Database password
  - `host`: Database host (typically RDS Proxy endpoint)
  - `port`: Database port number
- **`embeddings` (BedrockEmbeddings)**: Embeddings instance using Amazon Titan Text Embeddings V2 to process the documents.

#### Return Value

- **None**: This function does not return a value. The vector store is updated as a side effect of the function execution.

#### Side Effects

- Updates the vector store with new document chunks and embeddings
- Creates or updates the SQLRecordManager schema for document tracking
- Stores individual responses in the database for observation documents
- Logs processing activities and any errors encountered

#### Error Handling

- Errors are propagated from the underlying `store_agenda_data` function
- Database connection issues and vector store initialization problems are handled by the delegated function
- Comprehensive logging provides visibility into processing status and failures

#### Example Usage

```python
config_dict = {
    'collection_name': 'research_doc_789',
    'dbname': 'research_insights_db',
    'user': 'rdi_user',
    'password': 'secure_password',
    'host': 'rdi-proxy.cluster-xyz.us-west-2.rds.amazonaws.com',
    'port': '5432'
}

update_vectorstore(
    bucket='rdi-data-bucket',
    agenda_id='education-study-2024',
    document_type='observation_documents',
    file_name='student_survey.csv',
    doc_name='Student Satisfaction Survey',
    doc_description='Post-course evaluation responses from students',
    doc_id='obs-doc-789',
    db_connection=postgres_connection,
    vectorstore_config_dict=config_dict,
    embeddings=titan_embeddings
)
```

[🔼 Back to top](#table-of-contents)
