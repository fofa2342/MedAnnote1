"""
Main application views for file upload, processing, and history.
"""
from django.shortcuts import render
from django.http import JsonResponse
from django.contrib.auth.decorators import login_required
from django.views.decorators.http import require_http_methods
from .rootFileType import rootFileType
from .models import AnnotationHistory
import logging
from django.conf import settings
import os
import json
from datetime import datetime
from .supabase_storage import upload_bytes, validate_url
from .thumbnail_generator import ThumbnailGenerator
import pydicom
from io import BytesIO
import base64

logger = logging.getLogger(__name__)


# Use the new thumbnail generator (imported above)
# Keeping these for backward compatibility
def generate_dicom_thumbnail(dicom_data, size=(200, 200)):
    """Wrapper for ThumbnailGenerator.generate_dicom_thumbnail."""
    return ThumbnailGenerator.generate_dicom_thumbnail(dicom_data, size)


def generate_colored_thumbnail(text, bg_color='64748b', text_color='ffffff', size=(200, 200)):
    """Wrapper for ThumbnailGenerator.generate_colored_thumbnail."""
    return ThumbnailGenerator.generate_colored_thumbnail(text, bg_color, text_color, size)


def generate_thumbnail_for_file(filename, file_type, analysis_type, size=(200, 200), dicom_data=None):
    """Wrapper for ThumbnailGenerator.generate_thumbnail_for_file."""
    return ThumbnailGenerator.generate_thumbnail_for_file(filename, file_type, analysis_type, size, dicom_data)


@login_required
def historique(request):
    """Display user's annotation history with downloadable items."""
    try:
        history = AnnotationHistory.objects.filter(user=request.user).order_by('-timestamp')

        analyses = []
        auto_id = 1
        for h in history:
            # files_list may be JSON (preferred) or a comma-separated string (legacy)
            try:
                parsed = json.loads(h.files_list) if h.files_list else []
                items = parsed if isinstance(parsed, list) else [parsed]
            except Exception:
                names = [n.strip() for n in (h.files_list or '').split(',') if n.strip()]
                items = [{
                    'name': name,
                    'download_url': None,
                    'size': None,
                    'category': 'legacy',
                    'analysis': 'legacy'
                } for name in names]

            for it in items:
                # Determine file type from category or filename
                file_type = it.get('category') or 'unknown'
                if file_type == 'legacy':
                    # Try to determine type from filename for legacy entries
                    filename = it.get('name') or ''
                    if any(ext in filename.lower() for ext in ['.dcm', '.dicom']):
                        file_type = 'image'
                    elif any(ext in filename.lower() for ext in ['.hea', '.dat', '.qrs', '.edf', '.eeg']):
                        file_type = 'signal'
                    elif any(ext in filename.lower() for ext in ['.txt', '.csv', '.json']):
                        file_type = 'text'
                    elif any(ext in filename.lower() for ext in ['.zip', '.tar', '.gz']):
                        file_type = 'batch'
                
                # Determine analysis type
                analysis_type = it.get('analysis') or 'unknown'
                if analysis_type == 'legacy':
                    # Try to determine analysis type from filename for legacy entries
                    filename = it.get('name') or ''
                    if any(ext in filename.lower() for ext in ['.hea', '.dat', '.qrs']):
                        analysis_type = 'ecg'
                    elif any(ext in filename.lower() for ext in ['.edf', '.eeg']):
                        analysis_type = 'eeg'
                    elif any(ext in filename.lower() for ext in ['.dcm', '.dicom']):
                        analysis_type = 'dicom'
                
                # Format file size properly
                file_size = ''
                if it.get('size'):
                    size_bytes = it.get('size')
                    if size_bytes > 1024 * 1024:  # MB
                        file_size = f"{size_bytes / (1024 * 1024):.1f} MB"
                    elif size_bytes > 1024:  # KB
                        file_size = f"{size_bytes / 1024:.1f} KB"
                    else:
                        file_size = f"{size_bytes} bytes"
                
                # Generate appropriate thumbnail using universal function
                filename = it.get('name') or it.get('filename') or 'unknown'
                thumbnail_url = it.get('thumbnail')
                
                # Try to get DICOM data for real image thumbnails
                dicom_data = None
                if it.get('dicom_data'):
                    try:
                        dicom_data = base64.b64decode(it.get('dicom_data'))
                    except Exception as e:
                        logger.warning(f"Could not decode DICOM data for {filename}: {e}")
                
                # Always generate a new thumbnail to ensure consistency
                thumbnail_url = generate_thumbnail_for_file(filename, file_type, analysis_type, size=(200, 200), dicom_data=dicom_data)
                
                analyses.append({
                    'id': auto_id,
                    'fileName': it.get('name') or it.get('filename') or 'result.zip',
                    'fileSize': file_size,
                    'date': (h.timestamp.isoformat() if h.timestamp else datetime.utcnow().isoformat()),
                    'result': 'Traitement terminé',
                    'resultType': 'normal',
                    'confidence': None,
                    'thumbnail': thumbnail_url,
                    'download_url': it.get('download_url'),
                    'fileType': file_type,
                    'analysisType': analysis_type,
                    'modality': it.get('modality'),
                    'bodyPart': it.get('bodyPart')
                })
                auto_id += 1

        context = { 'analyses_json': json.dumps(analyses) }
        logger.info(f"History for user {request.user.username}: {len(analyses)} analyses found")
        logger.info(f"Sample analysis data: {analyses[:1] if analyses else 'No analyses'}")
        return render(request, "history.html", context)
    except Exception as e:
        logger.error(f"Error loading history for user {request.user.username}: {str(e)}")
        return JsonResponse({'error': 'Failed to load history'}, status=500)


@login_required
def view_image(request, analysis_id):
    """
    Display full-size image for a specific analysis.
    """
    try:
        # Get the analysis from history
        history = AnnotationHistory.objects.filter(user=request.user).order_by('-timestamp')
        
        for h in history:
            try:
                parsed = json.loads(h.files_list) if h.files_list else []
                items = parsed if isinstance(parsed, list) else [parsed]
                
                for item in items:
                    # Find the analysis by ID (this is a simple approach)
                    if str(analysis_id) in str(item.get('name', '')):
                        # Generate full-size image
                        full_size_image = None
                        
                        # Try to generate from DICOM data if available
                        if item.get('dicom_data'):
                            try:
                                dicom_bytes = base64.b64decode(item.get('dicom_data'))
                                full_size_image = generate_dicom_thumbnail(BytesIO(dicom_bytes), size=(800, 600))
                            except Exception as e:
                                logger.warning(f"Could not generate full-size DICOM image: {e}")
                        
                        # Fallback to colored thumbnail
                        if not full_size_image:
                            analysis_colors = {
                                'irm': '4A90E2', 'scanner': '7ED321', 'radiographie': 'F5A623',
                                'echographie': 'BD10E0', 'mammographie': 'FF6B6B', 'angiographie': '50E3C2',
                                'cardio': 'B8E986', 'thorax': 'D0021B', 'abdomen': '9013FE',
                                'cerebral': '417505', 'rachis': 'F8E71C', 'articulation': 'B8E986'
                            }
                            color = analysis_colors.get(item.get('analysis', 'unknown'), '64748b')
                            full_size_image = generate_colored_thumbnail(
                                item.get('analysis', 'IMAGE').upper(), 
                                color, 
                                'ffffff', 
                                size=(800, 600)
                            )
                        
                        context = {
                            'image_data': full_size_image,
                            'file_name': item.get('name', 'Unknown'),
                            'analysis_type': item.get('analysis', 'Unknown'),
                            'modality': item.get('modality', 'Unknown'),
                            'body_part': item.get('bodyPart', 'Unknown')
                        }
                        
                        return render(request, "image_viewer.html", context)
                        
            except Exception:
                continue
                
        return JsonResponse({'error': 'Analysis not found'}, status=404)
        
    except Exception as e:
        logger.error(f"Error viewing image for analysis {analysis_id}: {str(e)}")
        return JsonResponse({'error': 'Failed to load image'}, status=500)


@login_required
def data_viewer(request):
    """
    Display comprehensive data viewer for medical files.
    Independent page for uploading and visualizing files.
    """
    try:
        context = {
            'file_name': 'Aucun fichier sélectionné',
            'file_type': 'unknown',
            'file_size': '',
            'file_date': '',
            'modality': '',
            'body_part': '',
            'study_description': '',
            'series_description': '',
            'text_content': 'Uploadez un fichier pour commencer la visualisation'
        }
        
        return render(request, "data_viewer.html", context)
        
    except Exception as e:
        logger.error(f"Error loading data viewer: {str(e)}")
        return render(request, "data_viewer.html", context)


@login_required
def upload_file_for_viewer(request):
    """
    Handle file upload specifically for the data viewer.
    """
    if request.method == 'POST':
        try:
            files = request.FILES.getlist('files')
            
            if not files:
                return JsonResponse({'error': 'Aucun fichier uploadé.'}, status=400)
            
            # Security: Limit number of files
            if len(files) > 10:
                return JsonResponse({'error': 'Trop de fichiers uploadés (maximum 10).'}, status=400)
            
            # Security: Validate file types
            allowed_extensions = ['dcm', 'dicom', 'hea', 'dat', 'qrs', 'edf', 'eeg', 'txt', 'csv', 'json']
            for file in files:
                ext = file.name.split('.')[-1].lower() if '.' in file.name else ''
                if ext not in allowed_extensions:
                    return JsonResponse({'error': f'Type de fichier non autorisé: {ext}'}, status=400)
                
                # Security: Check file size (max 50MB)
                if file.size > 50 * 1024 * 1024:
                    return JsonResponse({'error': f'Fichier trop volumineux: {file.name}'}, status=400)
            
            logger.info(f"Processing {len(files)} files for data viewer: {request.user.username}")
            
            # Process files for visualization
            processed_files = []
            
            for file in files:
                try:
                    # Determine file type
                    ext = file.name.split('.')[-1].lower() if '.' in file.name else ''
                    
                    # Generate thumbnail
                    thumbnail_url = generate_thumbnail_for_file(file.name, 'unknown', 'unknown')
                    
                    # For DICOM files, try to extract metadata
                    modality = None
                    body_part = None
                    dicom_data = None
                    
                    if ext in ['dcm', 'dicom']:
                        try:
                            # Read file content for DICOM processing
                            file.seek(0)
                            file_content = file.read()
                            file.seek(0)  # Reset for potential future use
                            
                            # Parse DICOM metadata
                            dicom_file = BytesIO(file_content)
                            ds = pydicom.dcmread(dicom_file, stop_before_pixels=True)
                            
                            modality = getattr(ds, 'Modality', '').strip()
                            body_part = getattr(ds, 'BodyPartExamined', '').strip()
                            
                            # Try to generate real DICOM thumbnail
                            real_thumbnail = generate_dicom_thumbnail(BytesIO(file_content))
                            if real_thumbnail:
                                thumbnail_url = real_thumbnail
                            
                            # Store DICOM data for full viewing
                            dicom_data = base64.b64encode(file_content).decode()
                            
                        except Exception as dicom_err:
                            logger.warning(f"Could not parse DICOM metadata for {file.name}: {dicom_err}")
                    
                    # Create file info
                    file_info = {
                        'id': f"file_{len(processed_files) + 1}",
                        'name': file.name,
                        'size': file.size,
                        'type': ext,
                        'thumbnail': thumbnail_url,
                        'modality': modality,
                        'body_part': body_part,
                        'dicom_data': dicom_data,
                        'content': None  # Will be filled based on file type
                    }
                    
                    # For text files, read content
                    if ext in ['txt', 'csv', 'json']:
                        try:
                            file.seek(0)
                            content = file.read().decode('utf-8')
                            file_info['content'] = content
                        except Exception as e:
                            logger.warning(f"Could not read text content for {file.name}: {e}")
                    
                    processed_files.append(file_info)
                    
                except Exception as file_err:
                    logger.error(f"Error processing file {file.name}: {file_err}")
                    # Add error file info
                    processed_files.append({
                        'id': f"file_{len(processed_files) + 1}",
                        'name': file.name,
                        'size': file.size,
                        'type': 'error',
                        'thumbnail': generate_colored_thumbnail('ERROR', 'FF6B6B', 'ffffff'),
                        'modality': None,
                        'body_part': None,
                        'dicom_data': None,
                        'content': f"Erreur lors du traitement: {str(file_err)}"
                    })
            
            return JsonResponse({
                'success': True,
                'files': processed_files,
                'message': f'{len(processed_files)} fichier(s) traité(s) avec succès'
            })
            
        except Exception as e:
            logger.error(f"Error during file upload for viewer: {str(e)}")
            return JsonResponse({'error': 'Erreur lors du traitement des fichiers.'}, status=500)
    
    return JsonResponse({'error': 'Méthode non autorisée'}, status=405)


def resultats(request):
    """Display results page."""
    return render(request, "results.html")


def index(request):
    """Display home page."""
    return render(request, "index.html")


# Import new upload function from upload_new.py
from .upload_new import upload

