import os
import json
import boto3
import logging
import psycopg2
from langchain_aws import BedrockEmbeddings
from langchain.retrievers import MergerRetriever

from helpers.vectorstore import get_agenda_retriever
from helpers.chat import get_bedrock_llm, format_research_query, create_dynamodb_history_table, get_response, update_session_name
from helpers.message_limit_helper import check_and_update_message_limit

# Set up basic logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger()

# Environment variables
DB_SECRET_NAME = os.environ["SM_DB_CREDENTIALS"]
REGION = os.environ["REGION"]
RDS_PROXY_ENDPOINT = os.environ["RDS_PROXY_ENDPOINT"]
BEDROCK_LLM_PARAM = os.environ["BEDROCK_LLM_PARAM"]
EMBEDDING_MODEL_PARAM = os.environ["EMBEDDING_MODEL_PARAM"]
TABLE_NAME_PARAM = os.environ["TABLE_NAME_PARAM"]
GUARDRAIL_ID_PARAM = os.environ["GUARDRAIL_ID_PARAM"]
MESSAGE_LIMIT_PARAM = os.environ.get("MESSAGE_LIMIT_PARAM", "")

# AWS Clients
secrets_manager_client = boto3.client("secretsmanager")
ssm_client = boto3.client("ssm", region_name=REGION)
bedrock_runtime = boto3.client("bedrock-runtime", region_name=REGION)

# Cached resources
connection = None
db_secret = None
BEDROCK_LLM_ID = None
EMBEDDING_MODEL_ID = None
TABLE_NAME = None
GUARDRAIL_ID = None
embeddings = None

def get_secret(secret_name, expect_json=True):
    global db_secret
    if db_secret is None:
        try:
            response = secrets_manager_client.get_secret_value(SecretId=secret_name)["SecretString"]
            db_secret = json.loads(response) if expect_json else response
        except Exception as e:
            logger.error(f"Error fetching secret: {e}")
            raise
    return db_secret

def get_parameter(param_name, cached_var):
    if cached_var is None:
        try:
            response = ssm_client.get_parameter(Name=param_name, WithDecryption=True)
            cached_var = response["Parameter"]["Value"]
        except Exception as e:
            logger.error(f"Error fetching parameter {param_name}: {e}")
            raise
    return cached_var

def initialize_constants():
    global BEDROCK_LLM_ID, EMBEDDING_MODEL_ID, TABLE_NAME, GUARDRAIL_ID, embeddings
    BEDROCK_LLM_ID = get_parameter(BEDROCK_LLM_PARAM, BEDROCK_LLM_ID)
    EMBEDDING_MODEL_ID = get_parameter(EMBEDDING_MODEL_PARAM, EMBEDDING_MODEL_ID)
    TABLE_NAME = get_parameter(TABLE_NAME_PARAM, TABLE_NAME)
    GUARDRAIL_ID = get_parameter(GUARDRAIL_ID_PARAM, GUARDRAIL_ID)

    if embeddings is None:
        embeddings = BedrockEmbeddings(
            model_id=EMBEDDING_MODEL_ID,
            client=bedrock_runtime,
            region_name=REGION,
        )
    
    create_dynamodb_history_table(TABLE_NAME)

def get_session_model_id(connection, session_id, fallback_model_id):
    """Get the model_id for a specific chat session"""
    try:
        with connection.cursor() as cur:
            cur.execute(
                'SELECT model_id FROM chat_sessions WHERE id_chat_session = %s LIMIT 1',
                (session_id,)
            )
            row = cur.fetchone()
            if row and row[0]:
                return row[0]
    except Exception as e:
        logger.error(f"Error getting session model_id: {e}")
    
    # Return fallback parameter value if not found
    return fallback_model_id

def parse_postgres_array(array_str):
    """Parse PostgreSQL array string to Python list"""
    if not array_str:
        return []
    
    if isinstance(array_str, list):
        return array_str
    
    if isinstance(array_str, str):
        # Remove curly braces and split by comma
        if array_str.startswith('{') and array_str.endswith('}'):
            array_str = array_str[1:-1]  # Remove { and }
            if not array_str:  # Empty array case
                return []
            return [item.strip() for item in array_str.split(',')]
    
    return []

def get_session_selected_documents(connection, session_id, document_type):
    """Get the selected document IDs for a specific chat session and document type"""
    try:
        with connection.cursor() as cur:
            cur.execute(
                'SELECT selected_context_docs, selected_research_obs FROM chat_sessions WHERE id_chat_session = %s LIMIT 1',
                (session_id,)
            )
            row = cur.fetchone()
            if row:
                raw_context_docs = row[0] or []
                raw_research_obs = row[1] or []
                
                print(f"Raw context docs from DB: {raw_context_docs} (type: {type(raw_context_docs)})")
                print(f"Raw research obs from DB: {raw_research_obs} (type: {type(raw_research_obs)})")
                
                # Parse PostgreSQL arrays if they're strings
                selected_context_docs = parse_postgres_array(raw_context_docs)
                selected_research_obs = parse_postgres_array(raw_research_obs)
                
                print(f"Parsed context docs: {selected_context_docs}")
                print(f"Parsed research obs: {selected_research_obs}")
                
                # Return the appropriate document IDs based on document_type
                if document_type == "context":
                    return selected_context_docs
                elif document_type == "observations":
                    return selected_research_obs
                elif document_type == "both":
                    return selected_context_docs + selected_research_obs
                else:
                    # Default to both if document_type is empty or unknown
                    return selected_context_docs + selected_research_obs
            
    except Exception as e:
        logger.error(f"Error getting session selected documents: {e}")
    
    # Return empty list if not found or error occurred
    return []

def connect_to_db():
    global connection
    if connection is None or connection.closed:
        try:
            secret = get_secret(DB_SECRET_NAME)
            connection_params = {
                'dbname': secret["dbname"],
                'user': secret["username"],
                'password': secret["password"],
                'host': RDS_PROXY_ENDPOINT,
                'port': secret["port"]
            }
            connection_string = " ".join([f"{key}={value}" for key, value in connection_params.items()])
            connection = psycopg2.connect(connection_string)
            logger.info("Connected to the database!")
        except Exception as e:
            logger.error(f"Failed to connect to database: {e}")
            raise
    return connection
    
def handler(event, context):
    logger.info("Research RAG Lambda function is called!")
    logger.info(event)
    initialize_constants()


    query_params = event.get("queryStringParameters", {})
    path_params = event.get("pathParameters", {})
    
    agenda_id = path_params.get("agenda_id", "")
    session_id = query_params.get("session_id", "")
    document_type = query_params.get("document_type", "both")  
    
    if not agenda_id:
        return {
            'statusCode': 400,
            "headers": {
                "Content-Type": "application/json",
                "Access-Control-Allow-Headers": "*",
                "Access-Control-Allow-Origin": "*",
                "Access-Control-Allow-Methods": "*",
            },
            'body': json.dumps('Missing required parameter: agenda_id')
        }

    if not session_id:
        return {
            'statusCode': 400,
            "headers": {
                "Content-Type": "application/json",
                "Access-Control-Allow-Headers": "*",
                "Access-Control-Allow-Origin": "*",
                "Access-Control-Allow-Methods": "*",
            },
            'body': json.dumps('Missing required parameter: session_id')
        }
    
    # Connect to database early to get session model and selected documents
    try:
        connection = connect_to_db()
        model_id = get_session_model_id(connection, session_id, BEDROCK_LLM_ID)
        # Get the selected documents from the session for the specific document type
        session_selected_documents = get_session_selected_documents(connection, session_id, document_type)
        print(f"Using model {model_id} for session {session_id}")
        print(f"Session selected documents for type '{document_type}': {session_selected_documents}")
    except Exception as e:
        print(f"Error getting session data, using defaults: {e}")
        model_id = BEDROCK_LLM_ID  # Default fallback
        session_selected_documents = []
    
    body = {} if event.get("body") is None else json.loads(event.get("body"))
    question = body.get("message_content", "")
    # Use session selected documents instead of frontend selected documents
    # Keep the frontend selected_documents as fallback for backward compatibility
    frontend_selected_documents = body.get("selected_documents", [])
    selected_documents = session_selected_documents if session_selected_documents else frontend_selected_documents
    
    print(f"Final selected_documents being passed to retriever: {selected_documents} (type: {type(selected_documents)})")  
    
    try:
        llm = get_bedrock_llm(model_id)
        logger.info(f"Successfully initialized LLM with model: {model_id}")
    except Exception as e:
        logger.error(f"Error getting LLM from Bedrock: {e}")
        # Fallback to default model
        llm = get_bedrock_llm(BEDROCK_LLM_ID)
        logger.info(f"Fallback to default model: {BEDROCK_LLM_ID}")
    except Exception as e:
        logger.error(f"Error getting LLM from Bedrock: {e}")
        return {
            'statusCode': 500,
            "headers": {
                "Content-Type": "application/json",
                "Access-Control-Allow-Headers": "*",
                "Access-Control-Allow-Origin": "*",
                "Access-Control-Allow-Methods": "*",
            },
            'body': json.dumps('Error getting LLM from Bedrock')
        }
    
    if not question:
        return {
            'statusCode': 400,
            'body': json.dumps('Missing message_content in request body')
        }
    
    research_query = format_research_query(question)
    
    try:
        db_secret = get_secret(DB_SECRET_NAME)
        vectorstore_config_dict = {
            'dbname': db_secret["dbname"],
            'user': db_secret["username"],
            'password': db_secret["password"],
            'host': RDS_PROXY_ENDPOINT,
            'port': db_secret["port"]
        }
        
    except Exception as e:
        logger.error(f"Error retrieving vectorstore config: {e}")
        return {
            'statusCode': 500,
            'body': json.dumps('Error retrieving vectorstore config')
        }
    
    try:
        history_aware_retriever = get_agenda_retriever(
            llm=llm,
            agenda_id=agenda_id,
            document_type=document_type,
            vectorstore_config_dict=vectorstore_config_dict,
            embeddings=embeddings,
            selected_documents=selected_documents 
        )
        
        print(f"Filtering embeddings by document type '{document_type}' with selected documents: {selected_documents}")
        
        # Check if retriever was created successfully
        if history_aware_retriever is None:
            logger.warning(f"No documents found for agenda {agenda_id}, type {document_type}")
            return {
                'statusCode': 200,
                'headers': {
                    "Content-Type": "application/json",
                    "Access-Control-Allow-Headers": "*",
                    "Access-Control-Allow-Origin": "*",
                    "Access-Control-Allow-Methods": "*",
                },
                'body': json.dumps({
                    "session_name": "Research Chat",
                    "response": "No documents have been uploaded for this research agenda yet. Please upload some documents first.",
                    "agenda_id": agenda_id
                })
            }
    
        # Test retrieval
        probe = history_aware_retriever.get_relevant_documents("test query")
        print(f"RAG probe docs: {len(probe)} documents retrieved from selected collections")

    except Exception as e:
        logger.error(f"Error creating retriever: {e}")
        return {
            'statusCode': 500,
            'body': json.dumps('Error creating retriever')
        }

    
    try:
        # Database connection already established above
        
        # Get user ID for message limit checking
        user_cognito_id = (
            event.get("requestContext", {})
                .get("authorizer", {})
                .get("userId")
        )
        
        user_id = None
        if user_cognito_id:
            with connection.cursor() as cur:
                cur.execute(
                    'SELECT user_id FROM users WHERE cognito_id = %s LIMIT 1',
                    (user_cognito_id,)
                )
                row = cur.fetchone()
                if row:
                    user_id = row[0]
        
        # Check and update message limits
        if user_id and MESSAGE_LIMIT_PARAM:
            try:
                can_send, usage_info = check_and_update_message_limit(
                    connection=connection,
                    user_id=user_id,
                    global_limit_param_name=MESSAGE_LIMIT_PARAM,
                    ssm_client=ssm_client
                )
                
                if not can_send:
                    logger.warning(f"User {user_id} exceeded daily message limit")
                    return {
                        'statusCode': 429,  # Too Many Requests
                        'headers': {
                            "Content-Type": "application/json",
                            "Access-Control-Allow-Headers": "*",
                            "Access-Control-Allow-Origin": "*",
                            "Access-Control-Allow-Methods": "*",
                        },
                        'body': json.dumps({
                            "error": "Daily message limit exceeded",
                            "message": f"You have reached your daily limit of {usage_info['daily_limit']} messages. Your limit will reset in {usage_info['hours_until_reset']:.1f} hours.",
                            "usage_info": {
                                "current_count": usage_info['current_count'],
                                "daily_limit": usage_info['daily_limit'],
                                "remaining_messages": usage_info['remaining_messages'],
                                "hours_until_reset": usage_info['hours_until_reset'],
                                "reset_time": usage_info['reset_time']
                            }
                        })
                    }
                
                logger.info(f"User {user_id} message allowed: {usage_info['current_count']}/{usage_info['daily_limit']} ({usage_info['remaining_messages']} remaining)")
                
            except Exception as limit_error:
                logger.error(f"Error checking message limits: {limit_error}")
                # Continue processing on limit check failure, but log the error
        
        response = get_response(
            query=research_query,
            agenda_id=agenda_id,
            llm=llm,
            history_aware_retriever=history_aware_retriever,
            table_name=TABLE_NAME,
            session_id=session_id,
            connection=connection,
            guardrail_id=GUARDRAIL_ID,
            user_id=user_id
        )
        
        try:
            with connection.cursor() as cur:
                # Insert the interaction (query + response)
                cur.execute(
                    """
                    INSERT INTO user_interactions
                    (user_id, research_agenda_id, chat_session_id,
                    query_text, response_text, model_used, temperature)
                    VALUES (%s, %s, %s, %s, %s, %s, %s)
                    """,
                    (
                        user_id,               # can be None if not found
                        agenda_id,
                        session_id,
                        question,              # original user message
                        response.get("response", ""),  # LLM answer text
                        model_id,
                        0                      # your temperature
                    )
                )

                # Keep sessions ordered by last activity
                cur.execute(
                    "UPDATE chat_sessions SET updated_at = now() WHERE id_chat_session = %s",
                    (session_id,)
                )

            connection.commit()
            logger.info("Saved user_interactions row and updated chat_sessions.updated_at")
        except Exception as e:
            connection.rollback()
            logger.error(f"Failed to save interaction: {e}")
        # --- END SAVE TURN ---

    except Exception as e:
        logger.error(f"Error getting response: {e}")
        return {
            'statusCode': 500,
            'body': json.dumps('Error getting response')
        }
    
    try:
        potential_session_name = update_session_name(TABLE_NAME, session_id, BEDROCK_LLM_ID)
        session_name = potential_session_name if potential_session_name else "Research Chat"
    except Exception as e:
        logger.error(f"Error updating session name: {e}")
        session_name = "Research Chat"
    
    return {
        "statusCode": 200,
        "headers": {
            "Content-Type": "application/json",
            "Access-Control-Allow-Headers": "*",
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Methods": "*",
        },
        "body": json.dumps({
            "session_name": session_name,
            "response": response.get("response", "Failed to generate response"),
            "agenda_id": response.get("agenda_id", agenda_id)
        })
    }
