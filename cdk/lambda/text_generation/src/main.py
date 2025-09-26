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
APPSYNC_ENDPOINT = os.environ["APPSYNC_ENDPOINT"]
APPSYNC_API_ID = os.environ["APPSYNC_API_ID"]

# AWS Clients
secrets_manager_client = boto3.client("secretsmanager")
ssm_client = boto3.client("ssm", region_name=REGION)
bedrock_runtime = boto3.client("bedrock-runtime", region_name=REGION)
appsync_client = boto3.client("appsync", region_name=REGION)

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

def get_session_selected_documents(connection, session_id):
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
                
                # Always return all selected document IDs regardless of document type
                # The actual filtering by document type happens in get_agenda_retriever
                # This ensures that when the same file is uploaded as both context and research observation,
                # the document selection works regardless of which type the user selects
                all_selected_docs = selected_context_docs + selected_research_obs
                
                # Remove duplicates while preserving order
                seen = set()
                unique_docs = []
                for doc_id in all_selected_docs:
                    if doc_id not in seen:
                        seen.add(doc_id)
                        unique_docs.append(doc_id)
                
                print(f"Returning all unique selected docs: {unique_docs}")
                return unique_docs
            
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
        session_selected_documents = get_session_selected_documents(connection, session_id)
        print(f"Using model {model_id} for session {session_id}")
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
        try:
            # Fallback to default model
            llm = get_bedrock_llm(BEDROCK_LLM_ID)
            logger.info(f"Fallback to default model: {BEDROCK_LLM_ID}")
        except Exception as fallback_error:
            logger.error(f"Error getting fallback LLM from Bedrock: {fallback_error}")
            return {
                'statusCode': 500,
                "headers": {
                    "Content-Type": "application/json",
                    "Access-Control-Allow-Headers": "*",
                    "Access-Control-Allow-Origin": "*",
                    "Access-Control-Allow-Methods": "*",
                },
                'body': json.dumps({
                    "session_name": "Research Chat",
                    "response": "The AI service is temporarily unavailable. Please try again in a few moments. If this problem persists, contact your administrator.",
                    "agenda_id": agenda_id
                })
            }
    
    if not question:
        return {
            'statusCode': 400,
            'headers': {
                "Content-Type": "application/json",
                "Access-Control-Allow-Headers": "*",
                "Access-Control-Allow-Origin": "*",
                "Access-Control-Allow-Methods": "*",
            },
            'body': json.dumps({
                "session_name": "Research Chat",
                "response": "Please enter a question or message to get started. I'm here to help you analyze your research documents!",
                "agenda_id": agenda_id
            })
        }
    
    # Check if question is too short to be meaningful
    if len(question.strip()) < 3:
        return {
            'statusCode': 400,
            'headers': {
                "Content-Type": "application/json",
                "Access-Control-Allow-Headers": "*",
                "Access-Control-Allow-Origin": "*",
                "Access-Control-Allow-Methods": "*",
            },
            'body': json.dumps({
                "session_name": "Research Chat",
                "response": "Please provide a  more detailed question so I can give you a helpful response about your research documents.",
                "agenda_id": agenda_id
            })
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
            vectorstore_config_dict=vectorstore_config_dict,
            embeddings=embeddings,
            selected_documents=selected_documents 
        )
        
        print(f"Filtering embeddings with selected documents: {selected_documents}")
        
        # Check if retriever was created successfully
        if history_aware_retriever is None:
            print("No retriever created - checking why...")
            # Check if no documents were selected vs no documents exist
            if not selected_documents:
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
                        "response": "No documents are currently selected for this chat session. Please go to Chat Settings and select some documents to search through, then try your question again.",
                        "agenda_id": agenda_id
                    })
                }
            else:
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
                        "response": f"The selected documents ({len(selected_documents)} documents) don't appear to have any searchable content or embeddings. This might happen if the documents haven't finished processing yet, or if they contain no text content. Please try again in a few moments or select different documents.",
                        "agenda_id": agenda_id
                    })
                }
    
        # Test retrieval
        probe = history_aware_retriever.get_relevant_documents("test query")
        print(f"RAG probe docs: {len(probe)} documents retrieved from selected collections")
        
        # Check if no relevant documents found
        if len(probe) == 0:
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
                    "response": f"I found the selected documents but couldn't retrieve relevant content from them. This might mean the documents are still being processed, or they don't contain searchable text. Please try again in a few moments or check if your documents contain text content.",
                    "agenda_id": agenda_id
                })
            }

    except Exception as e:
        logger.error(f"Error creating retriever: {e}")
        print(f"Detailed retriever error: {e}")
        
        # Provide specific error messages based on the error type
        if "permission" in str(e).lower() or "access" in str(e).lower():
            error_message = "There was a database access issue. Please try again in a moment or contact support if the problem persists."
        elif "connection" in str(e).lower() or "timeout" in str(e).lower():
            error_message = "There was a connection issue with the document search system. Please try again in a moment."
        elif "uuid" in str(e).lower() or "invalid" in str(e).lower():
            error_message = "There was an issue with the document selection. Please go to Chat Settings, re-select your documents, and save your settings."
        else:
            error_message = "There was an unexpected issue setting up the document search. Please try again or contact support if the problem persists."
        
        return {
            'statusCode': 500,
            'headers': {
                "Content-Type": "application/json",
                "Access-Control-Allow-Headers": "*",
                "Access-Control-Allow-Origin": "*",
                "Access-Control-Allow-Methods": "*",
            },
            'body': json.dumps({
                "session_name": "Research Chat",
                "response": error_message,
                "agenda_id": agenda_id
            })
        }

    
    def stream_response_chunk(session_id, chunk, is_final=False):
        """Send response chunk via AppSync mutation"""
        try:
            import json
            import urllib3
            
            # Use direct HTTP request to AppSync GraphQL endpoint
            http = urllib3.PoolManager()
            
            mutation = """
            mutation StreamResponse($sessionId: String!, $chunk: String!, $isFinal: Boolean!) {
                streamResponse(sessionId: $sessionId, chunk: $chunk, isFinal: $isFinal) {
                    success
                }
            }
            """
            
            # Send chunk with final marker if needed
            chunk_data = f"{chunk}[FINAL]" if is_final else chunk
            
            payload = {
                "query": mutation,
                "variables": {
                    "sessionId": session_id,
                    "chunk": chunk_data,
                    "isFinal": is_final
                }
            }
            
            # Get IAM credentials for AppSync
            session = boto3.Session()
            credentials = session.get_credentials()
            
            # Use AWS4Auth for signing
            from botocore.auth import SigV4Auth
            from botocore.awsrequest import AWSRequest
            
            request = AWSRequest(
                method='POST',
                url=APPSYNC_ENDPOINT,
                data=json.dumps(payload),
                headers={'Content-Type': 'application/json'}
            )
            
            SigV4Auth(credentials, 'appsync', REGION).add_auth(request)
            
            response = http.request(
                'POST',
                APPSYNC_ENDPOINT,
                body=request.body,
                headers=request.headers
            )
            
        except Exception as e:
            logger.error(f"Failed to stream chunk: {e}")
            
        logger.info(f"Streamed chunk: {chunk[:50]}{'...' if len(chunk) > 50 else ''} (final: {is_final})")
    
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
                            "session_name": "Research Chat",
                            "response": f"You've reached your daily limit of {usage_info['daily_limit']} messages. Your limit will reset in {usage_info['hours_until_reset']:.1f} hours. Contact your administrator if you need a higher limit.",
                            "agenda_id": agenda_id,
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
        
        # Start async response generation
        import threading
        
        def generate_and_stream():
            try:
                response = get_response(
                    query=research_query,
                    agenda_id=agenda_id,
                    llm=llm,
                    history_aware_retriever=history_aware_retriever,
                    table_name=TABLE_NAME,
                    session_id=session_id,
                    connection=connection,
                    guardrail_id=GUARDRAIL_ID,
                    user_id=user_id,
                    stream_callback=lambda chunk: (logger.info(f"Sending chunk: {chunk[:30]}..."), stream_response_chunk(session_id, chunk))[1]
                )
                stream_response_chunk(session_id, response.get("response", ""), is_final=True)
            except Exception as e:
                stream_response_chunk(session_id, f"Error: {str(e)}", is_final=True)
        
        # Start streaming in background
        thread = threading.Thread(target=generate_and_stream)
        thread.start()
        
        # Return immediate response
        response = {"response": "Generating response...", "agenda_id": agenda_id}
        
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
        print(f"Response generation error: {e}")
        
        # Provide specific error messages based on the error type
        if "guardrail" in str(e).lower():
            error_message = "Your message was blocked by content safety guardrails. Please rephrase your question to avoid potentially harmful content and try again."
        elif "token" in str(e).lower() or "length" in str(e).lower():
            error_message = "Your message is too long or the response would exceed length limits. Please try a shorter, more specific question."
        elif "rate" in str(e).lower() or "throttl" in str(e).lower():
            error_message = "The AI service is currently busy. Please wait a moment and try again."
        elif "model" in str(e).lower() or "bedrock" in str(e).lower():
            error_message = "There was an issue with the AI model. Please try again or contact support if the problem persists."
        else:
            error_message = "I encountered an unexpected error while processing your request. Please try again, and if the problem continues, contact support."
        
        return {
            'statusCode': 500,
            'headers': {
                "Content-Type": "application/json",
                "Access-Control-Allow-Headers": "*",
                "Access-Control-Allow-Origin": "*",
                "Access-Control-Allow-Methods": "*",
            },
            'body': json.dumps({
                "session_name": "Research Chat",
                "response": error_message,
                "agenda_id": agenda_id
            })
        }
    
    try:
        potential_session_name = update_session_name(TABLE_NAME, session_id, BEDROCK_LLM_ID, connection)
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
