"""
New upload function that sends files to FastAPI and returns ZIP directly to browser.
This replaces the existing upload() function in views.py
"""
import os
import json
import logging
import requests
from datetime import datetime
from django.http import JsonResponse, HttpResponse
from django.shortcuts import render
from django.conf import settings
from django.contrib.auth.decorators import login_required
from django.views.decorators.http import require_http_methods
from io import BytesIO
import pydicom
from .models import AnnotationHistory
from .thumbnail_generator import generate_dicom_thumbnail, generate_colored_thumbnail

logger = logging.getLogger(__name__)


@require_http_methods(["GET", "POST"])
def upload(request):
    """
    Handle file upload and processing via FastAPI service.
    Returns ZIP file with processed results.
    """
    if request.method == 'POST':
        try:
            files = request.FILES.getlist('files')

            if not files:
                return JsonResponse({'error': 'No file was uploaded.'}, status=400)

            if not request.user.is_authenticated:
                return JsonResponse({'error': 'Authentication required.'}, status=401)

            logger.info(f"Processing {len(files)} files for user: {request.user.username}")

            # Determine file category
            category = (request.POST.get('type') or '').lower() or 'image'

            # Validate batch upload (only 1 ZIP file allowed)
            if category == 'batch' and len(files) > 1:
                return JsonResponse({'error': 'Batch processing accepts only one ZIP file at a time.'}, status=400)

            # Determine FastAPI endpoint based on category
            fastapi_url = os.environ.get('FASTAPI_URL', 'http://localhost:8000')
            endpoint_map = {
                'image': '/images/preprocess_dicom_files/',
                'signal': '/signaux/download_metadata/',
                'text': '/text/telecharger_annotations_zip/',
                'batch': '/batch/process_zip'
            }
            endpoint = endpoint_map.get(category, '/images/preprocess_dicom_files/')

            # Prepare files for FastAPI
            files_for_api = []
            files_metadata = []

            # For batch processing, use 'file' (singular), for others use 'files' (plural)
            file_param_name = 'file' if category == 'batch' else 'files'

            for file in files:
                file.seek(0)
                files_for_api.append((file_param_name, (file.name, file.read(), file.content_type or 'application/octet-stream')))

                # Extract metadata for database
                metadata = {'name': file.name, 'size': file.size}

                # For DICOM files, extract metadata
                if category == 'image' and file.name.lower().endswith(('.dcm', '.dicom')):
                    try:
                        file.seek(0)
                        dicom_data = file.read()
                        ds = pydicom.dcmread(BytesIO(dicom_data), stop_before_pixels=True)

                        metadata['modality'] = str(getattr(ds, 'Modality', '')).strip()
                        metadata['bodyPart'] = str(getattr(ds, 'BodyPartExamined', '')).strip()
                        metadata['studyDescription'] = str(getattr(ds, 'StudyDescription', '')).strip()
                        metadata['seriesDescription'] = str(getattr(ds, 'SeriesDescription', '')).strip()

                        logger.info(f"DICOM metadata for {file.name}: Modality={metadata['modality']}, BodyPart={metadata['bodyPart']}")
                    except Exception as e:
                        logger.warning(f"Could not extract DICOM metadata from {file.name}: {e}")

                files_metadata.append(metadata)

            # Send files to FastAPI for processing
            logger.info(f"Sending {len(files)} files to FastAPI: {fastapi_url}{endpoint}")

            try:
                # Batch processing may take MUCH longer (48 DICOM files can take 30+ minutes)
                timeout = 3600 if category == 'batch' else 120  # 60 min for batch, 2 min for others

                api_response = requests.post(
                    f"{fastapi_url}{endpoint}",
                    files=files_for_api,
                    timeout=timeout
                )

                if api_response.status_code != 200:
                    raise Exception(f"FastAPI returned status {api_response.status_code}")

                # Generate ZIP filename with timestamp
                ts = datetime.utcnow().strftime('%Y%m%d_%H%M%S')
                zip_filename = f"processed_{ts}.zip"

                logger.info(f"Returning ZIP result ({len(api_response.content)} bytes) directly to browser")

                # Generate thumbnails and prepare database entries
                files_list = []
                for meta in files_metadata:
                    # Determine analysis type
                    analysis = 'unknown'
                    filename_lower = meta['name'].lower()

                    # Check for signal files (ECG/EEG)
                    if category == 'signal' or any(ext in filename_lower for ext in ['.hea', '.dat', '.qrs', '.edf', '.eeg']):
                        if any(ext in filename_lower for ext in ['.hea', '.dat', '.qrs']):
                            analysis = 'ecg'
                        elif any(ext in filename_lower for ext in ['.edf', '.eeg']):
                            analysis = 'eeg'
                        else:
                            analysis = 'signal'
                    # Check for DICOM modality
                    elif meta.get('modality'):
                        modality_map = {
                            'MR': 'irm', 'CT': 'scanner', 'US': 'echographie',
                            'CR': 'radiographie', 'DX': 'radiographie'
                        }
                        analysis = modality_map.get(meta.get('modality'), meta.get('modality').lower())

                    # Generate thumbnail
                    thumbnail_url = generate_colored_thumbnail(
                        analysis.upper(), '50E3C2' if analysis in ['ecg', 'eeg'] else '4A90E2', 'ffffff'
                    )

                    files_list.append({
                        'name': meta['name'],
                        'original_name': meta['name'],
                        'download_url': None,  # No server-side storage
                        'size': meta['size'],
                        'category': category,
                        'analysis': analysis,
                        'modality': meta.get('modality'),
                        'bodyPart': meta.get('bodyPart'),
                        'thumbnail': thumbnail_url
                    })

                # Save to database
                AnnotationHistory.objects.create(
                    user=request.user,
                    action=f"Processed {len(files)} file(s) via FastAPI",
                    files_list=json.dumps(files_list),
                    confidence=None,
                    image_file=files[0].name if files else None,
                    result_type='normal'
                )

                logger.info(f"Saved annotation history for {len(files)} files")

                # Return ZIP file directly to browser for download
                response = HttpResponse(api_response.content, content_type='application/zip')
                response['Content-Disposition'] = f'attachment; filename="{zip_filename}"'
                response['Content-Length'] = len(api_response.content)
                return response

            except requests.exceptions.Timeout:
                logger.error("FastAPI request timed out")
                return JsonResponse({'error': 'Processing timeout. Please try with fewer or smaller files.'}, status=504)

            except requests.exceptions.ConnectionError:
                logger.error(f"Could not connect to FastAPI at {fastapi_url}")
                return JsonResponse({'error': 'Processing service unavailable. Please try again later.'}, status=503)

            except Exception as api_error:
                logger.error(f"FastAPI processing error: {api_error}")
                return JsonResponse({'error': f'Processing failed: {str(api_error)}'}, status=500)

        except Exception as e:
            logger.error(f"Error during file upload: {str(e)}", exc_info=True)
            return JsonResponse({'error': 'An error occurred during file processing.'}, status=500)

    # GET request - show upload form
    return render(request, "upload.html")
