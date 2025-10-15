import os
import time
import tempfile
import logging
import uuid
import json
import re
from io import BytesIO
from typing import List, Dict, Any
import boto3
from PyPDF2 import PdfReader
import docx
from urllib.request import urlopen
import csv
import itertools
from psycopg2._psycopg import connection as PgConnection
from langchain_postgres import PGVector
from langchain_core.documents import Document
from langchain_aws import BedrockEmbeddings
from langchain_experimental.text_splitter import SemanticChunker
from langchain.indexes import SQLRecordManager, index

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

RDI_DATA_INGESTION_BUCKET = os.environ["BUCKET"]
EMBEDDING_BUCKET_NAME = os.environ["EMBEDDING_BUCKET_NAME"]
REGION = os.environ["REGION"]
SCORING_BUCKET = os.environ["SCORING_BUCKET"]
RESPONSE_QUEUE_URL = os.environ["RESPONSE_QUEUE_URL"]

s3 = boto3.client("s3", region_name=REGION)
transcribe = boto3.client("transcribe", region_name=REGION)
sqs = boto3.client("sqs", region_name=REGION)

# ---------- CONVERSION HELPERS ----------|


def format_diarized_transcript(data: Dict[str, Any]) -> str:
    """
    Format AWS Transcribe output with speaker diarization into a readable transcript format with labeled speakers.
    
    Args:
        data (Dict[str, Any]): JSON data from AWS Transcribe containing speaker labels and transcribed items
                              with the following structure:
                              - results.speaker_labels.segments: Array of speaker segments with timing information
                              - results.items: Array of transcribed words and punctuation with timestamps
    
    Returns:
        str: Formatted string with speaker-labeled transcript text, with each speaker's dialogue 
             clearly separated and labeled (e.g., "Speaker 1: Hello, how are you?")
    """
    speaker_segments = data["results"]["speaker_labels"]["segments"]
    items = data["results"]["items"]

    # Map each speaker_label (e.g., spk_0) to Speaker 1, Speaker 2, etc.
    speaker_map = {}
    speaker_counter = 1
    for segment in speaker_segments:
        label = segment["speaker_label"]
        if label not in speaker_map:
            speaker_map[label] = f"Speaker {speaker_counter}"
            speaker_counter += 1

    output = []
    segment_index = 0
    segment = speaker_segments[segment_index]
    speaker = segment["speaker_label"]
    current_line = f"{speaker_map[speaker]}: "

    for item in items:
        if item["type"] == "punctuation":
            current_line = current_line.rstrip() + item["alternatives"][0]["content"] + " "
        else:
            while (segment_index + 1 < len(speaker_segments) and
                   float(item["start_time"]) >= float(speaker_segments[segment_index + 1]["start_time"])):
                output.append(current_line.strip())
                segment_index += 1
                segment = speaker_segments[segment_index]
                speaker = segment["speaker_label"]
                current_line = f"{speaker_map[speaker]}: "

            current_line += item["alternatives"][0]["content"] + " "

    output.append(current_line.strip())
    return "\n\n".join(output)

def process_pdf(tmp_file_path: str, filename: str, output_bucket: str) -> List[str]:
    """
    Extract text from PDF files page by page and store each page as a separate text file in S3.
    
    Args:
        tmp_file_path (str): Absolute path to the temporary PDF file downloaded from S3
        filename (str): Base filename (without extension) used as prefix for naming output text files
        output_bucket (str): Name of the S3 bucket where extracted text files will be stored
    
    Returns:
        List[str]: List of S3 keys for the stored text files, formatted as {filename}_page_{page_num}.txt
    
    Features:
        - Removes null bytes and handles encoding issues
        - Converts multiple newlines to paragraph markers
        - Normalizes spacing while preserving document structure
        - UTF-8 encoding for all output files
    """
    output_keys = []
    with open(tmp_file_path, 'rb') as file:
        reader = PdfReader(file)
        for page_num, page in enumerate(reader.pages, start=1):
            text = page.extract_text()
            if text is None:
                text = ""
            # Remove null bytes at the byte level
            text = text.encode('utf-8', errors='ignore').replace(b'\x00', b'').decode('utf-8', errors='ignore')
            text = re.sub(r"\n{2,}", "<PARA>", text)
            text = text.replace("\n", " ")
            text = text.replace("<PARA>", "\n\n")
            page_output_key = f'{filename}_page_{page_num}.txt'
            output_keys.append(page_output_key)
            with BytesIO(text.encode('utf8')) as page_output_buffer:
                s3.upload_fileobj(page_output_buffer, output_bucket, page_output_key)
    return output_keys

def process_docx(tmp_file_path: str, filename: str, output_bucket: str) -> List[str]:
    """
    Extract text from DOCX files by grouping paragraphs into meaningful chunks and store as separate text files in S3.
    
    Args:
        tmp_file_path (str): Absolute path to the temporary DOCX file downloaded from S3
        filename (str): Base filename (without extension) used as prefix for naming output text files
        output_bucket (str): Name of the S3 bucket where extracted text files will be stored
    
    Returns:
        List[str]: List of S3 keys for stored text files, formatted as {filename}_page_{chunk_num}.txt 
                   where chunk_num corresponds to logical content chunks
    
    Features:
        - Groups paragraphs into meaningful chunks based on content size and natural breaks
        - Target chunk size of 1000-3000 characters for better semantic coherence
        - Preserves paragraph boundaries within chunks
        - Identifies natural breaks (headings, significant formatting changes)
        - Maintains UTF-8 encoding for all text output
        - Creates more meaningful chunks suitable for embedding and retrieval
    """
    output_keys = []
    doc = docx.Document(tmp_file_path)
    
    # Extract all non-empty paragraphs with their formatting info
    paragraphs_data = []
    for para in doc.paragraphs:
        text = para.text.strip()
        if text:  # Only include non-empty paragraphs
            # Check if paragraph might be a heading (common heading indicators)
            is_heading = (
                len(text) < 100 and  # Short text
                (any(run.bold for run in para.runs) or  # Bold text
                 any(run.font.size and run.font.size.pt > 12 for run in para.runs if run.font.size) or  # Larger font
                 para.style.name.startswith('Heading') or  # Heading style
                 text.isupper() or  # All caps
                 re.match(r'^[\d\.\)]+\s', text) or  # Numbered (1. 2.3 1) etc.)
                 re.match(r'^[A-Z][A-Z\s]{2,}$', text))  # Title case patterns
            )
            
            paragraphs_data.append({
                'text': text,
                'is_heading': is_heading,
                'char_count': len(text)
            })
    
    if not paragraphs_data:
        return output_keys
    
    # Group paragraphs into meaningful chunks
    chunks = []
    current_chunk = []
    current_chunk_size = 0
    
    # Configuration for chunking
    MIN_CHUNK_SIZE = 500      # Minimum characters per chunk
    TARGET_CHUNK_SIZE = 2000  # Target characters per chunk
    MAX_CHUNK_SIZE = 4000     # Maximum characters per chunk
    
    for i, para_data in enumerate(paragraphs_data):
        para_text = para_data['text']
        para_size = para_data['char_count']
        is_heading = para_data['is_heading']
        
        # Check if we should start a new chunk
        should_start_new_chunk = False
        
        # Start new chunk if current chunk is getting too large
        if current_chunk_size + para_size > MAX_CHUNK_SIZE and current_chunk:
            should_start_new_chunk = True
        
        # Start new chunk at headings (but only if current chunk has reasonable size)
        elif is_heading and current_chunk and current_chunk_size >= MIN_CHUNK_SIZE:
            should_start_new_chunk = True
        
        # Start new chunk if we've hit target size and this is a natural break point
        elif (current_chunk_size >= TARGET_CHUNK_SIZE and 
              current_chunk and 
              (is_heading or 
               para_text.endswith(('.', '!', '?')) or  # Sentence endings
               i == len(paragraphs_data) - 1)):  # Last paragraph
            should_start_new_chunk = True
        
        if should_start_new_chunk and current_chunk:
            # Finalize current chunk
            chunk_text = '\n\n'.join(current_chunk)
            if chunk_text.strip():
                chunks.append(chunk_text)
            current_chunk = []
            current_chunk_size = 0
        
        # Add current paragraph to chunk
        current_chunk.append(para_text)
        current_chunk_size += para_size + 2  # +2 for the \n\n separator
    
    # Add any remaining content as final chunk
    if current_chunk:
        chunk_text = '\n\n'.join(current_chunk)
        if chunk_text.strip():
            chunks.append(chunk_text)
    
    # If no chunks were created or chunks are too small, fall back to simpler grouping
    if not chunks or (len(chunks) == 1 and len(chunks[0]) < MIN_CHUNK_SIZE):
        # Fallback: group paragraphs by TARGET_CHUNK_SIZE
        chunks = []
        current_chunk = []
        current_size = 0
        
        for para_data in paragraphs_data:
            para_text = para_data['text']
            if current_size + len(para_text) > TARGET_CHUNK_SIZE and current_chunk:
                chunks.append('\n\n'.join(current_chunk))
                current_chunk = []
                current_size = 0
            
            current_chunk.append(para_text)
            current_size += len(para_text) + 2
        
        if current_chunk:
            chunks.append('\n\n'.join(current_chunk))
    
    # Store chunks in S3
    for chunk_num, chunk_text in enumerate(chunks, start=1):
        if chunk_text.strip():
            page_output_key = f'{filename}_page_{chunk_num}.txt'
            output_keys.append(page_output_key)
            with BytesIO(chunk_text.encode('utf8')) as page_output_buffer:
                s3.upload_fileobj(page_output_buffer, output_bucket, page_output_key)
    
    return output_keys

def process_csv(tmp_file_path: str, filename: str, output_bucket: str) -> List[str]:
    """
    Process CSV files by converting each row to structured text format and storing in S3.
    
    Args:
        tmp_file_path (str): Absolute path to the temporary CSV file downloaded from S3
        filename (str): Base filename (without extension) used as prefix for naming output text files
        output_bucket (str): Name of the S3 bucket where processed text files will be stored
    
    Returns:
        List[str]: List of S3 keys for stored text files, formatted as {filename}_row_{row_num}.txt
                   where row_num starts from 1 for data rows (excluding header)
    
    Features:
        - Converts CSV rows to readable text format with column headers
        - Automatically detects and uses CSV delimiter
        - Handles UTF-8 encoding for international characters
        - Preserves data structure while making content searchable
        - Excludes header row from output files
    """
    output_keys = []
    with open(tmp_file_path, newline="", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        headers = reader.fieldnames
        for i, row in enumerate(reader):
            # Convert each row to text format, only including non-empty values
            text = "; ".join(f"{col}: {row[col]}" for col in headers if row[col] and str(row[col]).strip())
            if text.strip():  # Only create file if there's actual content
                page_output_key = f'{filename}_row_{i}.txt'
                output_keys.append(page_output_key)
                with BytesIO(text.encode("utf8")) as page_output_buffer:
                    s3.upload_fileobj(page_output_buffer, output_bucket, page_output_key)
    
    return output_keys

def process_mp3(tmp_file_path: str, filename: str, output_bucket: str) -> List[str]:
    """
    Process MP3 audio files by transcribing to text using AWS Transcribe and storing in S3.
    
    Args:
        tmp_file_path (str): Absolute path to the temporary MP3 file downloaded from S3
        filename (str): S3 key path to the MP3 file in the data ingestion bucket (used for Transcribe job)
        output_bucket (str): Name of the S3 bucket where transcribed text files will be stored
    
    Returns:
        List[str]: List of S3 keys for stored text files, formatted as {base_filename}_transcription.txt
                   where base_filename is extracted from the S3 key path
    
    Features:
        - Uses AWS Transcribe service for accurate speech-to-text conversion
        - Supports English language transcription (en-US)
        - Generates unique job names to prevent conflicts
        - Waits for transcription completion before processing
        - Extracts and stores plain text transcription results
        - Handles file naming sanitization for Transcribe compatibility
    """
    output_keys = []
    transcribe_language = "en-US"
    media_file_uri = f"s3://{RDI_DATA_INGESTION_BUCKET}/{filename}"
    logger.info(f"Starting transcription job for {media_file_uri}")

    base_filename = filename.split('/')[-1]
    clean_name = ''.join(c for c in base_filename if c.isalnum() or c in '._-')

    job_name = f"transcription-{clean_name}-{int(time.time())}"
    transcribe.start_transcription_job(
        TranscriptionJobName=job_name,
        Media={'MediaFileUri': media_file_uri},
        MediaFormat='mp3',
        LanguageCode=transcribe_language,
        Settings={
            'ShowSpeakerLabels': True,
            'MaxSpeakerLabels': 10,
            'ShowAlternatives': False,
        },
        ContentRedaction={
            'RedactionType': 'PII',
            'RedactionOutput': 'redacted_and_unredacted',
            'PiiEntityTypes': [
                'NAME', 'EMAIL', 'PHONE', 'SSN', 
                'CREDIT_DEBIT_NUMBER', 'BANK_ACCOUNT_NUMBER', 
                'ADDRESS'
            ]
        }
    )

    transcript_uri = None
    while True:
        resp = transcribe.get_transcription_job(TranscriptionJobName=job_name)
        status = resp["TranscriptionJob"]["TranscriptionJobStatus"]
        if status == "COMPLETED":
            transcript_uri = resp["TranscriptionJob"]["Transcript"]["TranscriptFileUri"]
            break
        if status == "FAILED":
            raise Exception("Transcription job failed")
        time.sleep(5)
    
    response = urlopen(transcript_uri)
    data = json.loads(response.read())
    transcript_text = format_diarized_transcript(data).encode("utf8")
    output_key = f'{filename}_transcript_1.txt'
    output_keys.append(output_key)

    with BytesIO(transcript_text) as page_output_buffer:
        s3.upload_fileobj(page_output_buffer, output_bucket, output_key)

    return output_keys

def store_csv_row_response(doc_text: str, doc_id: str, agenda_id: str, file_path: str, response_order: int, db_connection: PgConnection) -> None:
    """
    Send CSV row response to SQS queue for batch processing.
    
    Args:
        doc_text (str): The text content of the CSV row.
        doc_id (str): The UUID of the research observation document.
        agenda_id (str): The UUID of the research agenda.
        file_path (str): The file path for the response.
        response_order (int): The order/index of this response.
        db_connection (PgConnection): The PostgreSQL database connection object.
    """
    try:
        if doc_text.strip() and RESPONSE_QUEUE_URL:  # Only process non-empty responses
            file_name, file_ext = file_path.rsplit('.', 1)
            response_output_key = f'{file_name}_response_{response_order}.txt'
            
            # Send to SQS queue for batch processing
            message_body = {
                "doc_text": doc_text,
                "doc_id": doc_id,
                "agenda_id": agenda_id,
                "file_path": response_output_key,
                "response_order": response_order,
                "metadata": {"source": "csv_row", "processing_type": "queued"}
            }
            
            sqs.send_message(
                QueueUrl=RESPONSE_QUEUE_URL,
                MessageBody=json.dumps(message_body),
                MessageGroupId=agenda_id  # Group by agenda for FIFO processing
            )
            
            logger.info(f"Sent CSV row response to queue for observation {doc_id}, order {response_order}")
            
    except Exception as e:
        logger.error(f"Error sending CSV row response to queue: {e}")

def parse_responses(doc_text: str, chunk_type: str, doc_id: str, agenda_id: str, file_path: str, response_order: int, db_connection: PgConnection) -> List[str]:
    """
    Parse the responses from the document text and store them in the database.

    Args:
        doc_text (str): The text of the document.
        chunk_type (str): The type of chunk being processed.
        doc_id (str): The UUID of the research observation document.
        agenda_id (str): The UUID of the research agenda.
        file_path (str): The file path for the response.
        response_order (int): The starting order/index for responses from this chunk.
        db_connection (PgConnection): The PostgreSQL database connection object.

    Returns:
        List[str]: A list of parsed responses.
    """
    # For CSV rows, handle directly without LLM
    if chunk_type == "row":
        store_csv_row_response(doc_text, doc_id, agenda_id, file_path, response_order, db_connection)
        return [doc_text]  # Return the single response
    if not chunk_type == "row":
        bedrock = boto3.client("bedrock-runtime", region_name=REGION)

        prompt = f"""
            You are given raw survey text from multiple students.
            Each student's response may be separated by headers, numbering, or line breaks.
            Split this text into a JSON list of string responses (not objects) where each item is a separate student's full response.
            Return an empty list '[]' if you detect no responses
            Text:
            {doc_text}

            Return only the JSON list
            """
        body = {
            "prompt": prompt,
            "max_gen_len": 4096,
            "temperature": 0.0
        }

        res = bedrock.invoke_model(
            modelId="meta.llama3-70b-instruct-v1:0",
            contentType="application/json",
            accept="application/json",
            body=json.dumps(body)
        )
        model_output = json.loads(res["body"].read())
        json_text = model_output.get("generation", "")

        start = json_text.find('[')
        if start == -1:
            logger.warning("Error: Could not find JSON array in the model output.")
        
        bracket_count = 0
        end = start
        
        for i in range(start, len(json_text)):
            if json_text[i] == '[':
                bracket_count += 1
            elif json_text[i] == ']':
                bracket_count -= 1
                if bracket_count == 0:
                    end = i + 1
                    break
        text = json_text[start:end]
    file_name, file_type = file_path.rsplit('.', 1)

    try:
        responses = json.loads(text)
        # Send individual responses to SQS queue for batch processing
        for i, response_text in enumerate(responses):
            if response_text.strip() and RESPONSE_QUEUE_URL:  # Only process non-empty responses
                actual_response_order = response_order + i  # Use the passed response_order as base
                response_output_key = f'{file_name}_response_{actual_response_order}.txt'
                
                # Send to SQS queue for batch processing
                message_body = {
                    "doc_text": response_text,
                    "doc_id": doc_id,
                    "agenda_id": agenda_id,
                    "file_path": response_output_key,
                    "response_order": actual_response_order,
                    "metadata": {"source": "ai_parsed", "model": "meta.llama3-70b-instruct-v1:0", "processing_type": "queued"}
                }
                
                sqs.send_message(
                    QueueUrl=RESPONSE_QUEUE_URL,
                    MessageBody=json.dumps(message_body),
                    MessageGroupId=agenda_id  # Group by agenda for FIFO processing
                )
                
                logger.info(f"Sent parsed response to queue for observation {doc_id}, order {actual_response_order}")
        
        logger.info(f"Sent {len(responses)} individual responses to queue for observation {doc_id}")
        return responses
        
    except json.JSONDecodeError as e:
        logger.warning(f"JSON decoding failed: {e} \n JSON text: {json_text}")
        return []
    except Exception as e:
        logger.error(f"Error sending individual responses to queue: {e}")
        return []
    

def store_doc_texts(bucket: str, agenda: str, document_type: str, filename: str, output_bucket: str) -> List[str]:
    """
    Store the text of each page of a document in an S3 bucket.
    
    Args:
    bucket (str): The name of the S3 bucket containing the document.
    agenda (str): The agenda ID folder within the bucket.
    document_type (str): The document type folder within the agenda (e.g., "context" or "observation").
    filename (str): The name of the document file.
    output_bucket (str): The name of the S3 bucket for storing the extracted text.
    
    Returns:
    List[str]: A list of keys for the stored text files in the output bucket.
    """
    output_keys = []
    with tempfile.NamedTemporaryFile(delete=False) as tmp_file:
        s3.download_file(bucket, f"{filename}", tmp_file.name)
        file_name, file_type = filename.rsplit('.', 1)

        if file_type.lower() == 'pdf':
            output_keys = process_pdf(tmp_file.name, file_name, output_bucket)
        elif file_type.lower() == 'docx':
            output_keys = process_docx(tmp_file.name, file_name, output_bucket)
        elif file_type.lower() == 'csv':
            output_keys = process_csv(tmp_file.name, file_name, output_bucket)
        elif file_type.lower() == 'mp3':
            output_keys = process_mp3(tmp_file.name, filename, output_bucket)

        os.remove(tmp_file.name)

    return output_keys

def store_doc_chunks(bucket: str, filenames: List[str], document_type: str, doc_name: str, doc_description: str, agenda: str, doc_id: str, db_connection: PgConnection, vectorstore: PGVector, embeddings: BedrockEmbeddings) -> List[Document]:
    """
    Store chunks of documents in the vectorstore.
    
    Args:
        bucket (str): The name of the S3 bucket containing the text files.
        filenames (List[str]): A list of keys for the text files in the bucket.
        document_type (str): The type of document ("context_documents" or "observation_documents").
        doc_name (str): The display name of the document.
        doc_description (str): The description of the document.
        agenda (str): The agenda ID.
        doc_id (str): The unique identifier for the document.
        db_connection (PgConnection): The PostgreSQL database connection object.
        vectorstore (PGVector): The vectorstore instance.
        embeddings (BedrockEmbeddings): The embeddings instance.
    
    Returns:
        List[Document]: A list of all document chunks for this document that were added to the vectorstore.
    """
    text_splitter = SemanticChunker(embeddings)
    this_doc_chunks = []
    response_order_counter = 0  # Track cumulative response order across all chunks

    for filename in filenames:
        this_uuid = str(uuid.uuid4()) # Generating one UUID for all chunks of from a specific page in the document
        output_buffer = BytesIO()
        s3.download_fileobj(bucket, filename, output_buffer)
        output_buffer.seek(0)
        doc_text = output_buffer.read().decode('utf-8')

        document_name, chunk_type, chunk_with_ext = parts = filename.rsplit('_', 2)
        section_num = chunk_with_ext.split('.')[0]
        true_filename = document_name.split("/")[-1] 
        
        # Check if this is a CSV row
        is_csv_row = chunk_type == "row"
        
        if document_type == "observation_documents":
            # For CSV rows, use the row number as response order; for other types, use the counter
            if is_csv_row:
                current_response_order = int(section_num)
                parsed_responses = parse_responses(doc_text=doc_text, chunk_type=chunk_type, doc_id=doc_id, agenda_id=agenda, file_path=filename, response_order=current_response_order, db_connection=db_connection)
            else:
                parsed_responses = parse_responses(doc_text=doc_text, chunk_type=chunk_type, doc_id=doc_id, agenda_id=agenda, file_path=filename, response_order=response_order_counter, db_connection=db_connection)
                # Update the counter based on how many responses were processed (only for non-CSV)
                response_order_counter += len(parsed_responses)
        
        if is_csv_row:
            # For CSV rows, create a single document chunk without semantic splitting
            doc_chunk = Document(
                page_content=doc_text,
                metadata={
                    "source": f"s3://{RDI_DATA_INGESTION_BUCKET}/{filename}",
                    "document_section": f"{chunk_type} {section_num}",
                    "document_id": this_uuid,
                    "document_type": document_type,
                    "document_name": doc_name,
                    "document_description": doc_description,
                    "is_csv_row": True
                }
            )
            doc_chunks = [doc_chunk] if doc_chunk.page_content.strip() else []
        else:
            # For non-CSV files, use semantic chunking as before
            doc_chunks = text_splitter.create_documents([doc_text])
            doc_chunks = [x for x in doc_chunks if x.page_content]
            
            for doc_chunk in doc_chunks:
                if doc_chunk:
                    doc_chunk.metadata["source"] = f"s3://{RDI_DATA_INGESTION_BUCKET}/{filename}"
                    doc_chunk.metadata["document_section"] = f"{chunk_type} {section_num}"
                    doc_chunk.metadata["document_id"] = this_uuid
                    doc_chunk.metadata["document_type"] = document_type
                    doc_chunk.metadata["document_name"] = doc_name
                    doc_chunk.metadata["document_description"] = doc_description
                    doc_chunk.metadata["is_csv_row"] = False
                else:
                    logger.warning(f"Empty chunk for {filename}")
        
        s3.delete_object(Bucket=bucket, Key=filename)
        print(f"Deleting {filename} from {bucket}")
        
        this_doc_chunks.extend(doc_chunks)
       
    return this_doc_chunks

def add_document(bucket: str, agenda: str, document_type: str, filename: str, doc_name: str, doc_description: str, doc_id: str, db_connection: PgConnection, vectorstore: PGVector, embeddings: BedrockEmbeddings, output_bucket: str = EMBEDDING_BUCKET_NAME) -> List[Document]:
    """
    Add a document to the vectorstore.
    
    Args:
        bucket (str): The name of the S3 bucket containing the document.
        agenda (str): The agenda ID folder within the bucket.
        document_type (str): The document type folder within the agenda ("context_documents" or "observation_documents").
        filename (str): The name of the document file.
        doc_name (str): The display name of the document.
        doc_description (str): The description of the document.
        doc_id (str): The unique identifier for the document.
        db_connection (PgConnection): The PostgreSQL database connection object.
        vectorstore (PGVector): The vectorstore instance.
        embeddings (BedrockEmbeddings): The embeddings instance.
        output_bucket (str, optional): The name of the S3 bucket for storing extracted data. Defaults to EMBEDDING_BUCKET_NAME.
    
    Returns:
        List[Document]: A list of all document chunks for this document that were added to the vectorstore.
    """
    
    print("output_bucket", output_bucket)
    output_filenames = store_doc_texts(
        bucket=bucket,
        agenda=agenda,
        document_type=document_type,
        filename=filename,
        output_bucket=output_bucket
    )

    this_doc_chunks = store_doc_chunks(
        bucket=output_bucket,
        filenames=output_filenames,
        document_type=document_type,
        doc_name=doc_name,
        doc_description=doc_description,
        agenda=agenda,
        doc_id=doc_id,
        db_connection=db_connection,
        vectorstore=vectorstore,
        embeddings=embeddings
    )
    
    return this_doc_chunks

def process_agenda_documents(bucket: str, agenda: str, document_type: str, file_name: str, doc_name: str, doc_description: str, doc_id: str, db_connection: PgConnection, vectorstore: PGVector, embeddings: BedrockEmbeddings, record_manager: SQLRecordManager) -> None:
    """
    Process and add text documents from an S3 bucket to the vectorstore.
    
    Args:
        bucket (str): The name of the S3 bucket containing the text documents.
        agenda (str): The agenda ID folder in the S3 bucket.
        document_type (str): The document type folder in the S3 bucket ("context_documents" or "observation_documents").
        file_name (str): The name of the file to be processed.
        doc_name (str): The display name of the document.
        doc_description (str): The description of the document.
        doc_id (str): The unique identifier for the document.
        db_connection (PgConnection): The PostgreSQL database connection object.
        vectorstore (PGVector): The vectorstore instance.
        embeddings (BedrockEmbeddings): The embeddings instance.
        record_manager (SQLRecordManager): Manages list of documents in the vectorstore for indexing.
    """
    paginator = s3.get_paginator('list_objects_v2')
    page_iterator = paginator.paginate(Bucket=bucket, Prefix=f"agendas/{agenda}/{document_type}/{file_name}")
    all_doc_chunks = []
    
    for page in page_iterator:
        if "Contents" not in page:
            continue  # Skip pages without any content (e.g., if the bucket is empty)
        for file in page['Contents']:
            filename = file['Key']
            if filename.endswith((".pdf", ".docx", ".txt", ".mp3", ".csv")):
                this_doc_chunks = add_document(
                    bucket=bucket,
                    agenda=agenda,
                    document_type=document_type,
                    filename=filename,
                    doc_name=doc_name,
                    doc_description=doc_description,
                    doc_id=doc_id,
                    db_connection=db_connection,
                    vectorstore=vectorstore,
                    embeddings=embeddings
                )

                all_doc_chunks.extend(this_doc_chunks)
    
    if all_doc_chunks:
        idx = index(
            all_doc_chunks, 
            record_manager, 
            vectorstore, 
            cleanup="incremental",
            source_id_key="source"
        )
        print(f"Indexing updates: \n {idx}")
        logger.info(f"Indexing updates: \n {idx}")
    else:
        idx = index(
            [],
            record_manager, 
            vectorstore, 
            cleanup="incremental",
            source_id_key="source"
        )
        logger.info("No documents found for indexing.")
        print("No documents found for indexing.")