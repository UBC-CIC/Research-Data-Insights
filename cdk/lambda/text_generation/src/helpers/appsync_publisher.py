import json
import boto3
import logging
from botocore.exceptions import ClientError

logger = logging.getLogger(__name__)

class AppSyncPublisher:
    def __init__(self, endpoint, region):
        self.endpoint = endpoint
        self.region = region
        # Use boto3 client for GraphQL requests
        self.appsync_client = boto3.client('appsync', region_name=region)
        
    def publish_to_appsync(self, session_id, event_data):
        """
        Publish structured event data to AppSync via GraphQL mutation
        
        Args:
            session_id: The session ID for the chat
            event_data: Dict with 'type' and 'content' fields
                       type: 'start', 'chunk', 'end', 'error'
                       content: The actual content/message
        """
        try:
            # Structure the data according to the expected format
            structured_data = json.dumps(event_data)
            
            # Create the GraphQL mutation
            mutation = """
            mutation StreamResponse($sessionId: String!, $chunk: String!, $isFinal: Boolean!) {
                streamResponse(sessionId: $sessionId, chunk: $chunk, isFinal: $isFinal) {
                    sessionId
                    chunk
                    isFinal
                }
            }
            """
            
            # Determine if this is a final event
            is_final = event_data.get('type') in ['end', 'error']
            
            # Prepare variables
            variables = {
                "sessionId": str(session_id),
                "chunk": structured_data,
                "isFinal": is_final
            }
            
            # Create the GraphQL request body
            graphql_request = {
                "query": mutation,
                "variables": variables
            }
            
            logger.info(f"📤 Publishing {event_data.get('type', 'unknown')} event to session {session_id}")
            logger.debug(f"Event data: {structured_data[:100]}{'...' if len(structured_data) > 100 else ''}")
            
            # Use requests to make the GraphQL call directly
            import requests
            from botocore.auth import SigV4Auth
            from botocore.awsrequest import AWSRequest
            
            # Get AWS credentials
            session = boto3.Session()
            credentials = session.get_credentials()
            
            # Prepare the request
            headers = {
                'Content-Type': 'application/json',
                'Accept': 'application/json'
            }
            
            # Create and sign the request
            request = AWSRequest(
                method='POST',
                url=self.endpoint,
                data=json.dumps(graphql_request),
                headers=headers
            )
            
            SigV4Auth(credentials, 'appsync', self.region).add_auth(request)
            
            # Make the request
            response = requests.post(
                self.endpoint,
                data=request.body,
                headers=dict(request.headers),
                timeout=10
            )
            
            if response.status_code == 200:
                result = response.json()
                if 'errors' in result:
                    logger.error(f"❌ GraphQL errors: {result['errors']}")
                    return False
                logger.debug(f"✅ Successfully published {event_data.get('type')} event for session {session_id}")
                return True
            else:
                logger.error(f"❌ AppSync request failed: {response.status_code} - {response.text}")
                return False
                
        except Exception as e:
            logger.error(f"❌ Failed to publish stream event: {str(e)}")
            return False
    
    def publish_start_event(self, session_id):
        """Publish start event"""
        return self.publish_to_appsync(session_id, {"type": "start", "content": ""})
    
    def publish_chunk_event(self, session_id, chunk):
        """Publish chunk event"""
        return self.publish_to_appsync(session_id, {"type": "chunk", "content": chunk})
    
    def publish_end_event(self, session_id, full_response):
        """Publish end event with full response"""
        return self.publish_to_appsync(session_id, {"type": "end", "content": full_response})
    
    def publish_error_event(self, session_id, error_message):
        """Publish error event"""
        return self.publish_to_appsync(session_id, {"type": "error", "content": str(error_message)})