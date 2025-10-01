"""
AppSync Publisher Module

This module handles all GraphQL mutations and real-time notifications
via AWS AppSync for the data ingestion pipeline.
"""

import os
import json
import requests
import logging
from typing import Optional

logger = logging.getLogger(__name__)

class AppSyncPublisher:
    """
    A modular publisher for sending real-time notifications via AppSync GraphQL.
    Handles lightweight notification pings to improve performance.
    """
    
    def __init__(self, appsync_endpoint: Optional[str] = None):
        """
        Initialize the AppSync publisher.
        
        Args:
            appsync_endpoint: The AppSync GraphQL endpoint URL. 
                            If not provided, will use APPSYNC_ENDPOINT env var.
        """
        self.appsync_endpoint = appsync_endpoint or os.environ.get("APPSYNC_ENDPOINT", "")
        self.headers = {
            'Content-Type': 'application/json'
        }
    
    def is_configured(self) -> bool:
        """
        Check if AppSync is properly configured.
        
        Returns:
            bool: True if AppSync endpoint is available, False otherwise.
        """
        return bool(self.appsync_endpoint)
    
    def send_notification_ping(self, user_id: str) -> bool:
        """
        Send a lightweight notification ping to a specific user.
        
        This triggers real-time updates in the frontend without sending
        the full notification data, improving performance.
        
        Args:
            user_id: The ID of the user to notify
            
        Returns:
            bool: True if ping sent successfully, False otherwise
        """
        if not self.is_configured():
            logger.warning("AppSync endpoint not configured, skipping notification ping")
            return False
            
        try:
            mutation = """
            mutation NotifyUser($userId: String!) {
                notifyUser(userId: $userId) {
                    userId
                    timestamp
                    hasNewNotifications
                }
            }
            """
            
            variables = {
                "userId": str(user_id)
            }
            
            payload = {
                "query": mutation,
                "variables": variables
            }
            
            response = requests.post(
                self.appsync_endpoint,
                json=payload,
                headers=self.headers,
                timeout=10
            )
            
            if response.status_code == 200:
                logger.info(f"Successfully sent notification ping to user {user_id}")
                return True
            else:
                logger.error(f"Failed to send ping to AppSync: {response.status_code} - {response.text}")
                return False
                
        except requests.exceptions.Timeout:
            logger.error(f"Timeout sending notification ping to user {user_id}")
            return False
        except requests.exceptions.RequestException as e:
            logger.error(f"Request error sending notification ping to user {user_id}: {e}")
            return False
        except Exception as e:
            logger.error(f"Unexpected error sending notification ping to user {user_id}: {e}")
            return False
    
    def send_notification_pings_batch(self, user_ids: list) -> dict:
        """
        Send notification pings to multiple users.
        
        Args:
            user_ids: List of user IDs to notify
            
        Returns:
            dict: Summary of results with success/failure counts
        """
        if not user_ids:
            logger.warning("No user IDs provided for batch notification")
            return {"success": 0, "failed": 0, "total": 0}
        
        if not self.is_configured():
            logger.warning("AppSync endpoint not configured, skipping batch notification")
            return {"success": 0, "failed": len(user_ids), "total": len(user_ids)}
        
        results = {
            "success": 0,
            "failed": 0,
            "total": len(user_ids),
            "failed_users": []
        }
        
        for user_id in user_ids:
            if self.send_notification_ping(user_id):
                results["success"] += 1
            else:
                results["failed"] += 1
                results["failed_users"].append(str(user_id))
        
        logger.info(f"Batch notification complete: {results['success']}/{results['total']} successful")
        
        if results["failed"] > 0:
            logger.warning(f"Failed to notify users: {results['failed_users']}")
        
        return results


# Factory function for easy instantiation
def create_appsync_publisher() -> AppSyncPublisher:
    """
    Factory function to create an AppSync publisher instance.
    
    Returns:
        AppSyncPublisher: Configured publisher instance
    """
    return AppSyncPublisher()


# Convenience function for single notifications
def notify_user(user_id: str) -> bool:
    """
    Convenience function to send a notification ping to a single user.
    
    Args:
        user_id: The ID of the user to notify
        
    Returns:
        bool: True if notification sent successfully, False otherwise
    """
    publisher = create_appsync_publisher()
    return publisher.send_notification_ping(user_id)


# Convenience function for batch notifications  
def notify_users(user_ids: list) -> dict:
    """
    Convenience function to send notification pings to multiple users.
    
    Args:
        user_ids: List of user IDs to notify
        
    Returns:
        dict: Summary of results with success/failure counts
    """
    publisher = create_appsync_publisher()
    return publisher.send_notification_pings_batch(user_ids)