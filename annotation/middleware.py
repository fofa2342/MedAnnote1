"""
Custom middleware for error handling and request processing.
"""
import logging
import json
from django.http import JsonResponse
from django.conf import settings

logger = logging.getLogger(__name__)


class ErrorHandlingMiddleware:
    """Middleware for global error handling."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        response = self.get_response(request)
        return response

    def process_exception(self, request, exception):
        """Handle exceptions globally."""
        logger.error(
            f"Unhandled exception for {request.method} {request.path}: {exception}",
            exc_info=True,
            extra={
                'request_path': request.path,
                'request_method': request.method,
                'user': request.user.username if request.user.is_authenticated else 'Anonymous'
            }
        )

        # Return JSON for AJAX requests
        if request.headers.get('X-Requested-With') == 'XMLHttpRequest':
            return JsonResponse({
                'error': 'An internal server error occurred.',
                'message': str(exception) if settings.DEBUG else 'Please try again later.'
            }, status=500)

        # For normal requests, let Django handle it
        return None


class RequestLoggingMiddleware:
    """Middleware for logging all requests."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        # Log request
        logger.info(
            f"Request: {request.method} {request.path}",
            extra={
                'request_path': request.path,
                'request_method': request.method,
                'user': request.user.username if request.user.is_authenticated else 'Anonymous',
                'remote_addr': request.META.get('REMOTE_ADDR')
            }
        )

        response = self.get_response(request)

        # Log response
        logger.info(
            f"Response: {request.method} {request.path} - Status {response.status_code}",
            extra={
                'request_path': request.path,
                'request_method': request.method,
                'status_code': response.status_code,
                'user': request.user.username if request.user.is_authenticated else 'Anonymous'
            }
        )

        return response


class SecurityHeadersMiddleware:
    """Middleware for adding security headers."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        response = self.get_response(request)

        # Add security headers
        if not settings.DEBUG:
            response['X-Content-Type-Options'] = 'nosniff'
            response['X-Frame-Options'] = 'DENY'
            response['X-XSS-Protection'] = '1; mode=block'
            response['Referrer-Policy'] = 'strict-origin-when-cross-origin'

        return response
