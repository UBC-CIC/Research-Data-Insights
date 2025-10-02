import json
import boto3
import os
import time
import logging
from io import BytesIO
import psycopg2

logger = logging.getLogger(__name__)
logger.setLevel(logging.INFO)

SCORING_BUCKET = os.environ["SCORING_BUCKET"]
REGION = os.environ["REGION"]
SM_DB_CREDENTIALS = os.environ["SM_DB_CREDENTIALS"]
RDS_PROXY_ENDPOINT = os.environ["RDS_PROXY_ENDPOINT"]

s3 = boto3.client("s3", region_name=REGION)
secrets_client = boto3.client("secretsmanager", region_name=REGION)

def get_db_connection():
    """Get database connection using secrets manager."""
    secret_response = secrets_client.get_secret_value(SecretId=SM_DB_CREDENTIALS)
    secret = json.loads(secret_response["SecretString"])
    
    return psycopg2.connect(
        host=RDS_PROXY_ENDPOINT,
        database=secret["dbname"],
        user=secret["username"],
        password=secret["password"],
        port=secret["port"]
    )

def handler(event, context):
    """
    Process batch of response messages from SQS.
    Upload response as txt file to S3 and store in database.
    Up to 40 concurrent Lambda executions, each processing up to 10 messages.
    """
    try:
        db_connection = get_db_connection()
        cursor = db_connection.cursor()
        
        logger.info(f"Processing batch of {len(event['Records'])} messages")
        
        # Process all messages in the batch
        for record in event['Records']:
            message_body = json.loads(record['body'])
            
            doc_text = message_body['doc_text']
            doc_id = message_body['doc_id']
            agenda_id = message_body['agenda_id']
            file_path = message_body['file_path']
            response_order = message_body['response_order']
            metadata = message_body['metadata']
            
            # Upload response text to S3
            with BytesIO(doc_text.encode('utf8')) as response_buffer:
                s3.upload_fileobj(response_buffer, SCORING_BUCKET, file_path)
            
            # Store response in database
            cursor.execute("""
                INSERT INTO individual_responses 
                (observation_id, research_agenda_id, response_text, response_order, metadata, file_path)
                VALUES (%s, %s, %s, %s, %s, %s)
            """, (
                doc_id,
                agenda_id,
                doc_text,
                response_order,
                json.dumps(metadata),
                file_path
            ))
            
            logger.info(f"Processed response for observation {doc_id}")
        
        db_connection.commit()
        logger.info(f"Successfully processed batch of {len(event['Records'])} responses")
        
        time.sleep(15)
        
        return {"statusCode": 200, "body": f"Processed {len(event['Records'])} responses"}
        
    except Exception as e:
        logger.error(f"Error processing response: {e}")
        if 'db_connection' in locals():
            db_connection.rollback()
        raise e
    finally:
        if 'db_connection' in locals():
            db_connection.close()