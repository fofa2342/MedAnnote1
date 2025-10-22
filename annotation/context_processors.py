"""
Context processors to inject variables into all templates
"""
from django.conf import settings


def api_settings(request):
    """
    Inject API configuration into template context
    """
    return {
        'FASTAPI_URL': settings.FASTAPI_URL,
    }
