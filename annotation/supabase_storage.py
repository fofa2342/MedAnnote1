"""
Utility helpers for storing processed artifacts in Supabase Storage.
"""
from supabase import create_client, Client
import os
from typing import Optional, Tuple
import logging
import time
from functools import wraps

logger = logging.getLogger(__name__)


def retry_on_failure(max_retries: int = 3, delay: float = 1.0):
    """Decorator to retry functions on failure with exponential backoff."""
    def decorator(func):
        @wraps(func)
        def wrapper(*args, **kwargs):
            last_exception = None
            for attempt in range(max_retries):
                try:
                    return func(*args, **kwargs)
                except Exception as e:
                    last_exception = e
                    if attempt < max_retries - 1:
                        wait_time = delay * (2 ** attempt)
                        logger.warning(f"Attempt {attempt + 1} failed: {e}. Retrying in {wait_time}s...")
                        time.sleep(wait_time)
                    else:
                        logger.error(f"All {max_retries} attempts failed for {func.__name__}")
            raise last_exception
        return wrapper
    return decorator


def _get_client() -> Client:
    """Get Supabase client with proper error handling."""
    url = os.environ.get("SUPABASE_URL")
    key = os.environ.get("SUPABASE_KEY")

    if not url or not key:
        raise RuntimeError("Supabase credentials not configured (SUPABASE_URL/SUPABASE_KEY)")

    if url == "REGENERATE_THIS_KEY" or key == "REGENERATE_THIS_KEY":
        raise RuntimeError("Supabase credentials not properly configured. Please update .env file.")

    try:
        return create_client(url, key)
    except Exception as e:
        logger.error(f"Failed to create Supabase client: {e}")
        raise RuntimeError(f"Could not initialize Supabase client: {e}")


def ensure_bucket(bucket: str, public: bool = True) -> None:
    """Ensure bucket exists with proper error handling."""
    try:
        sb = _get_client()

        # Check if bucket exists
        try:
            sb.storage.get_bucket(bucket)
            logger.info(f"Bucket '{bucket}' already exists")
        except Exception:
            # Bucket doesn't exist, create it
            logger.info(f"Creating bucket '{bucket}'")
            sb.storage.create_bucket(bucket, options={
                "public": public,
                "file_size_limit": 1024 * 1024 * 100,  # 100MB
            })
            logger.info(f"Bucket '{bucket}' created successfully")
    except Exception as e:
        logger.error(f"Error ensuring bucket '{bucket}': {e}")
        raise


@retry_on_failure(max_retries=3, delay=1.0)
def upload_bytes(bucket: str, path: str, data: bytes, content_type: str = "application/zip") -> Optional[str]:
    """
    Uploads bytes to Supabase Storage and returns the public URL (if bucket is public).

    Args:
        bucket: Bucket name
        path: File path in bucket
        data: File content as bytes
        content_type: MIME type of the file

    Returns:
        Public URL string or None if upload failed

    Raises:
        RuntimeError: If upload fails after all retries
    """
    try:
        sb = _get_client()
        ensure_bucket(bucket, public=True)

        # Remove leading slash for supabase
        if path.startswith("/"):
            path = path[1:]

        # Upload using the correct method signature
        logger.info(f"Uploading to Supabase: {bucket}/{path}")
        result = sb.storage.from_(bucket).upload(path, data, file_options={
            "contentType": content_type,
            "upsert": "true",
        })

        # Build public URL
        public_url = sb.storage.from_(bucket).get_public_url(path)

        # The python client returns a dict sometimes; normalize to string
        if isinstance(public_url, dict):
            public_url = public_url.get("publicUrl") or public_url.get("public_url") or ""

        public_url = str(public_url)

        # Validate URL
        if not public_url or not public_url.startswith('http'):
            raise RuntimeError(f"Invalid public URL generated: {public_url}")

        logger.info(f"Successfully uploaded to: {public_url}")
        return public_url

    except Exception as e:
        logger.error(f"Error uploading to Supabase storage: {e}")
        raise RuntimeError(f"Failed to upload file to Supabase: {e}")


def validate_url(url: str) -> Tuple[bool, str]:
    """
    Validate that a Supabase URL is properly formed.

    Args:
        url: URL to validate

    Returns:
        Tuple of (is_valid, error_message)
    """
    if not url:
        return False, "URL is empty"

    if not url.startswith('http'):
        return False, f"URL does not start with http: {url}"

    supabase_url = os.environ.get("SUPABASE_URL", "").replace("REGENERATE_THIS_KEY", "")
    if supabase_url and supabase_url not in url:
        return False, f"URL does not contain Supabase domain: {url}"

    return True, ""


def test_connection() -> Tuple[bool, str]:
    """
    Test Supabase storage connection.

    Returns:
        Tuple of (is_connected, error_message)
    """
    try:
        sb = _get_client()
        # Try to list buckets as a connection test
        buckets = sb.storage.list_buckets()
        return True, f"Successfully connected to Supabase. Found {len(buckets)} buckets."
    except Exception as e:
        return False, f"Failed to connect to Supabase: {e}"


