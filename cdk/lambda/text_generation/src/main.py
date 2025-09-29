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
from helpers.appsync_publisher import AppSyncPublisher

# Set up enhanced logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - [%(funcName)s:%(lineno)d] - %(message)s'
)
logger = logging.getLogger(__name__)

# Add request ID to all log messages for better tracing
def setup_request_logging(context):
    """Setup request-specific logging"""
    global logger
    request_id = getattr(context, 'aws_request_id', 'unknown')
    logger = logging.LoggerAdapter(logger, {'request_id': request_id})
    return logger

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

# Initialize AppSync publisher
appsync_publisher = AppSyncPublisher(APPSYNC_ENDPOINT, REGION)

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
    # Setup request-specific logging
    request_logger = setup_request_logging(context)
    
    request_logger.info("🚀 Research RAG Lambda function started!")
    request_logger.info(f"📨 Event received: {json.dumps(event, default=str)}")
    
    # Extract session_id early for AppSync publishing
    query_params = event.get("queryStringParameters", {})
    path_params = event.get("pathParameters", {})
    
    agenda_id = path_params.get("agenda_id", "")
    session_id = query_params.get("session_id", "")
    
    try:
        initialize_constants()
    except Exception as e:
        request_logger.error(f"❌ Failed to initialize constants: {e}")
        # Publish error event if we have session_id
        if session_id:
            try:
                appsync_publisher.publish_error_event(session_id, f'Configuration error: {str(e)}')
            except:
                pass  # Don't fail on AppSync errors during initialization
        return {
            'statusCode': 500,
            'body': json.dumps(f'Configuration error: {str(e)}')
        }
    
    if not agenda_id:
        if session_id:
            try:
                appsync_publisher.publish_error_event(session_id, 'Missing required parameter: agenda_id')
            except:
                pass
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
    
    # Publish start event now that we have session_id
    try:
        request_logger.info(f"📡 Publishing start event for session {session_id}")
        appsync_publisher.publish_start_event(session_id)
    except Exception as e:
        request_logger.warning(f"⚠️ Failed to publish start event: {e}")
    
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
            error_message = "The AI service is temporarily unavailable. Please try again in a few moments. If this problem persists, contact your administrator."
            try:
                appsync_publisher.publish_error_event(session_id, error_message)
            except:
                pass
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
                    "response": error_message,
                    "agenda_id": agenda_id
                })
            }
    
    if not question:
        response_message = "Please enter a question or message to get started. I'm here to help you analyze your research documents!"
        try:
            appsync_publisher.publish_chunk_event(session_id, response_message)
            appsync_publisher.publish_end_event(session_id, response_message)
        except:
            pass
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
                "response": response_message,
                "agenda_id": agenda_id
            })
        }
    
    # Check if question is too short to be meaningful
    if len(question.strip()) < 3:
        response_message = "Please provide a more detailed question so I can give you a helpful response about your research documents."
        try:
            appsync_publisher.publish_chunk_event(session_id, response_message)
            appsync_publisher.publish_end_event(session_id, response_message)
        except:
            pass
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
                "response": response_message,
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
        error_message = 'Error retrieving vectorstore config'
        try:
            appsync_publisher.publish_error_event(session_id, error_message)
        except:
            pass
        return {
            'statusCode': 500,
            'body': json.dumps(error_message)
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
                response_message = "No documents are currently selected for this chat session. Please go to Chat Settings and select some documents to search through, then try your question again."
                try:
                    appsync_publisher.publish_chunk_event(session_id, response_message)
                    appsync_publisher.publish_end_event(session_id, response_message)
                except:
                    pass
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
                        "response": response_message,
                        "agenda_id": agenda_id
                    })
                }
            else:
                response_message = f"The selected documents ({len(selected_documents)} documents) don't appear to have any searchable content or embeddings. This might happen if the documents haven't finished processing yet, or if they contain no text content. Please try again in a few moments or select different documents."
                try:
                    appsync_publisher.publish_chunk_event(session_id, response_message)
                    appsync_publisher.publish_end_event(session_id, response_message)
                except:
                    pass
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
                        "response": response_message,
                        "agenda_id": agenda_id
                    })
                }
    
        # Test retrieval
        probe = history_aware_retriever.get_relevant_documents("test query")
        print(f"RAG probe docs: {len(probe)} documents retrieved from selected collections")
        
        # Check if no relevant documents found
        if len(probe) == 0:
            response_message = f"I found the selected documents but couldn't retrieve relevant content from them. This might mean the documents are still being processed, or they don't contain searchable text. Please try again in a few moments or check if your documents contain text content."
            try:
                appsync_publisher.publish_chunk_event(session_id, response_message)
                appsync_publisher.publish_end_event(session_id, response_message)
            except:
                pass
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
                    "response": response_message,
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
        
        try:
            appsync_publisher.publish_error_event(session_id, error_message)
        except:
            pass
        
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

    # Create streaming callback for real-time response
    def stream_callback(chunk):
        """Callback function to stream response chunks via AppSync"""
        try:
            logger.info(f"📤 Streaming chunk to session {session_id}: {len(chunk)} chars")
            logger.debug(f"Chunk content: {chunk[:100]}{'...' if len(chunk) > 100 else ''}")
            
            success = appsync_publisher.publish_chunk_event(session_id, chunk)
            if not success:
                logger.warning(f"⚠️ Failed to publish chunk to AppSync for session {session_id}")
        except Exception as e:
            logger.error(f"❌ Stream callback error for session {session_id}: {e}")
    
    try:
        logger.info(f"🚀 Starting response generation for session {session_id}, agenda {agenda_id}")
        logger.info(f"📝 Query: {question[:100]}{'...' if len(question) > 100 else ''}")
        logger.info(f"🤖 Using model: {model_id}")
        logger.info(f"📄 Selected documents: {len(selected_documents)} documents")
        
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
                    response_message = f"You've reached your daily limit of {usage_info['daily_limit']} messages. Your limit will reset in {usage_info['hours_until_reset']:.1f} hours. Contact your administrator if you need a higher limit."
                    try:
                        appsync_publisher.publish_chunk_event(session_id, response_message)
                        appsync_publisher.publish_end_event(session_id, response_message)
                    except:
                        pass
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
                            "response": response_message,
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
        
        # Generate response with streaming
        logger.info(f"🔄 Generating response with streaming enabled...")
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
            stream_callback=stream_callback
        )
        
        logger.info(f"✅ Response generation completed for session {session_id}")
        logger.debug(f"Generated response length: {len(response.get('response', ''))} chars")
        
        # Send final event with complete response
        if response and response.get("response"):
            logger.info(f"📡 Publishing end event for session {session_id}")
            appsync_publisher.publish_end_event(session_id, response["response"])
        else:
            logger.warning(f"⚠️ No response generated for session {session_id}, sending error event")
            appsync_publisher.publish_error_event(session_id, "No response generated.")
        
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
        logger.error(f"❌ Response generation error for session {session_id}: {e}")
        logger.error(f"🔍 Error details: {str(e)}")
        
        # Send error event via AppSync
        if 'session_id' in locals():
            logger.info(f"📡 Publishing error event for session {session_id}")
            appsync_publisher.publish_error_event(session_id, str(e))
        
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
        
        logger.error(f"🚨 Returning error response: {error_message}")
        
        # The AppSync error event was already published above in the try-catch block
        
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
