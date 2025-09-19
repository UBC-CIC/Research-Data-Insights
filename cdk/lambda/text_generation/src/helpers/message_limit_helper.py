"""
Simple Message Limit Service using 24-hour rolling window in users table

This service directly updates the users table to track daily message counts
with automatic reset after 24 hours.
"""

import logging
from datetime import datetime, timedelta
from typing import Optional, Tuple, Dict
import boto3

logger = logging.getLogger(__name__)

def check_and_update_message_limit(
    connection, 
    user_id: str, 
    global_limit_param_name: str,
    ssm_client=None
) -> Tuple[bool, Dict]:
    """
    Check if user can send a message and increment their count if allowed.
    Uses 24-hour rolling window stored in users table.
    
    Args:
        connection: Database connection
        user_id: User ID to check
        global_limit_param_name: SSM parameter name for global limit
        ssm_client: Optional SSM client
    
    Returns:
        Tuple of (can_send: bool, usage_info: Dict)
    """
    if ssm_client is None:
        ssm_client = boto3.client('ssm')
    
    try:
        with connection.cursor() as cursor:
            # Get user's current message data
            cursor.execute("""
                SELECT 
                    daily_message_count,
                    daily_count_reset_at,
                    custom_daily_message_limit,
                    user_email,
                    first_name,
                    last_name
                FROM users 
                WHERE user_id = %s
            """, (user_id,))
            
            user_data = cursor.fetchone()
            if not user_data:
                raise ValueError(f"User {user_id} not found")
            
            current_count, reset_at, custom_limit, email, first_name, last_name = user_data
            now = datetime.now()
            
            # Check if 24 hours have passed since last reset
            hours_since_reset = (now - reset_at).total_seconds() / 3600
            needs_reset = hours_since_reset >= 24
            
            if needs_reset:
                # Reset the counter to 1 (for this new message)
                new_count = 1
                cursor.execute("""
                    UPDATE users 
                    SET daily_message_count = 1,
                        daily_count_reset_at = %s
                    WHERE user_id = %s
                """, (now, user_id))
                connection.commit()
                
                logger.info(f"Reset daily count for user {user_id} (was {current_count}, now 1)")
                current_count = 1
            else:
                # Check if user is at their limit
                effective_limit = custom_limit
                if effective_limit is None:
                    # Fetch global limit from SSM
                    try:
                        response = ssm_client.get_parameter(
                            Name=global_limit_param_name,
                            WithDecryption=True
                        )
                        limit_value = response['Parameter']['Value']
                        if limit_value.lower() == 'infinity':
                            effective_limit = float('inf')
                        else:
                            effective_limit = int(limit_value)
                    except Exception as e:
                        logger.error(f"Error fetching global limit: {e}")
                        effective_limit = 100  # Fallback
                
                # Check if user can send another message
                if effective_limit != float('inf') and current_count >= effective_limit:
                    # User has reached their limit
                    usage_info = {
                        'can_send': False,
                        'current_count': current_count,
                        'daily_limit': effective_limit,
                        'remaining_messages': 0,
                        'hours_until_reset': 24 - hours_since_reset,
                        'reset_time': (reset_at + timedelta(hours=24)).isoformat(),
                        'has_custom_limit': custom_limit is not None,
                        'user_email': email,
                        'user_name': f"{first_name} {last_name}"
                    }
                    return False, usage_info
                
                # Increment the counter
                new_count = current_count + 1
                cursor.execute("""
                    UPDATE users 
                    SET daily_message_count = %s
                    WHERE user_id = %s
                """, (new_count, user_id))
                connection.commit()
                
                logger.info(f"Incremented message count for user {user_id}: {new_count}/{effective_limit}")
                current_count = new_count
            
            # Calculate remaining messages
            effective_limit = custom_limit
            if effective_limit is None:
                try:
                    response = ssm_client.get_parameter(
                        Name=global_limit_param_name,
                        WithDecryption=True
                    )
                    limit_value = response['Parameter']['Value']
                    if limit_value.lower() == 'infinity':
                        effective_limit = float('inf')
                    else:
                        effective_limit = int(limit_value)
                except Exception as e:
                    logger.error(f"Error fetching global limit: {e}")
                    effective_limit = 100
            
            if effective_limit == float('inf'):
                remaining = float('inf')
            else:
                remaining = max(0, effective_limit - current_count)
            
            usage_info = {
                'can_send': True,
                'current_count': current_count,
                'daily_limit': effective_limit,
                'remaining_messages': remaining,
                'hours_until_reset': 24 - hours_since_reset if not needs_reset else 24,
                'reset_time': (reset_at + timedelta(hours=24)).isoformat() if not needs_reset else (now + timedelta(hours=24)).isoformat(),
                'has_custom_limit': custom_limit is not None,
                'user_email': email,
                'user_name': f"{first_name} {last_name}",
                'was_reset': needs_reset
            }
            
            return True, usage_info
            
    except Exception as e:
        logger.error(f"Error checking/updating message limit for {user_id}: {e}")
        connection.rollback()
        raise

def get_user_message_status(
    connection,
    user_id: str,
    global_limit_param_name: str,
    ssm_client=None
) -> Dict:
    """
    Get user's current message status without incrementing count.
    
    Args:
        connection: Database connection
        user_id: User ID to check
        global_limit_param_name: SSM parameter name for global limit
        ssm_client: Optional SSM client
    
    Returns:
        Dict with usage information
    """
    if ssm_client is None:
        ssm_client = boto3.client('ssm')
    
    try:
        with connection.cursor() as cursor:
            cursor.execute("""
                SELECT 
                    daily_message_count,
                    daily_count_reset_at,
                    custom_daily_message_limit,
                    user_email,
                    first_name,
                    last_name
                FROM users 
                WHERE user_id = %s
            """, (user_id,))
            
            user_data = cursor.fetchone()
            if not user_data:
                raise ValueError(f"User {user_id} not found")
            
            current_count, reset_at, custom_limit, email, first_name, last_name = user_data
            now = datetime.now()
            hours_since_reset = (now - reset_at).total_seconds() / 3600
            
            # If 24 hours passed, the count would be reset on next message
            if hours_since_reset >= 24:
                current_count = 0
                next_reset = now + timedelta(hours=24)
            else:
                next_reset = reset_at + timedelta(hours=24)
            
            # Get effective limit
            effective_limit = custom_limit
            if effective_limit is None:
                try:
                    response = ssm_client.get_parameter(
                        Name=global_limit_param_name,
                        WithDecryption=True
                    )
                    limit_value = response['Parameter']['Value']
                    if limit_value.lower() == 'infinity':
                        effective_limit = float('inf')
                    else:
                        effective_limit = int(limit_value)
                except Exception as e:
                    logger.error(f"Error fetching global limit: {e}")
                    effective_limit = 100
            
            if effective_limit == float('inf'):
                remaining = float('inf')
            else:
                remaining = max(0, effective_limit - current_count)
            
            return {
                'current_count': current_count,
                'daily_limit': effective_limit,
                'remaining_messages': remaining,
                'hours_until_reset': max(0, 24 - hours_since_reset) if hours_since_reset < 24 else 0,
                'reset_time': next_reset.isoformat(),
                'has_custom_limit': custom_limit is not None,
                'user_email': email,
                'user_name': f"{first_name} {last_name}",
                'needs_reset': hours_since_reset >= 24
            }
            
    except Exception as e:
        logger.error(f"Error getting message status for {user_id}: {e}")
        raise

def set_user_custom_limit(
    connection,
    user_id: str,
    custom_limit: Optional[int]
) -> bool:
    """
    Set a custom daily message limit for a user.
    
    Args:
        connection: Database connection
        user_id: User ID to update
        custom_limit: New limit (None to use global)
    
    Returns:
        bool: True if successful
    """
    try:
        with connection.cursor() as cursor:
            cursor.execute("""
                UPDATE users 
                SET custom_daily_message_limit = %s
                WHERE user_id = %s
            """, (custom_limit, user_id))
            
            if cursor.rowcount == 0:
                raise ValueError(f"User {user_id} not found")
            
            connection.commit()
            logger.info(f"Set custom limit for user {user_id} to {custom_limit}")
            return True
            
    except Exception as e:
        logger.error(f"Error setting custom limit for {user_id}: {e}")
        connection.rollback()
        raise