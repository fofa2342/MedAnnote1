import requests
from django.http import HttpResponse
from django.http import JsonResponse
import logging

logger = logging.getLogger(__name__)

def _prepare_files(files):
    return [('files', (f.name, f.read(), f.content_type)) for f in files]

def _handle_response(response, default_filename):
    response_django = HttpResponse(
        response.content,
        content_type='application/zip'
    )
    response_django['Content-Disposition'] = response.headers.get(
        'Content-Disposition',
        f'attachment; filename="{default_filename}"'
    )
    return response_django

def _handle_http_error(response, http_err):
    logger.error(f"HTTP error occurred: {http_err}")
    try:
        if 'application/json' in response.headers.get('Content-Type', ''):
            error_details = response.json()
            return JsonResponse(error_details, status=response.status_code)
        else:
            logger.error(f"API responded with non-JSON content: {response.text}")
            return JsonResponse({'error': 'The processing service returned an unexpected error.'}, status=response.status_code)
    except requests.exceptions.JSONDecodeError:
        logger.error(f"JSON decoding failed for response: {response.text}")
        return JsonResponse({'error': 'An unknown error occurred on the server.'}, status=500)

def _post_files(api_url, files, default_filename):
    files_data = _prepare_files(files)
    try:
        response = requests.post(
            api_url,
            files=files_data,
            timeout=600
        )
        response.raise_for_status()
        return _handle_response(response, default_filename)
    except requests.exceptions.HTTPError as http_err:
        return _handle_http_error(response, http_err)
    except requests.exceptions.RequestException as req_err:
        logger.error(f"Request error occurred: {req_err}")
        return JsonResponse({'error': f"A request error occurred: {req_err}"}, status=500)
