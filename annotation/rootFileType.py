"""
File type router - Routes uploaded files to appropriate processing endpoints based on file extension.
"""
from .Utils import _post_files
from django.http import JsonResponse
from django.conf import settings
import logging

logger = logging.getLogger(__name__)


class rootFileType:
    """Handles routing of files to appropriate processing services based on file type."""

    # Supported file extensions by category
    IMAGE_EXT = {'dcm'}
    SIGNAL_EXT = {'hea', 'dat', 'qrs'}
    TEXT_EXT = {'csv', 'xlsx', 'docx', 'txt', 'json'}
    ZIP_EXT = {'zip'}

    def imageType(self, files):
        """Process medical image files (DICOM)."""
        api_url = f"{settings.FASTAPI_URL}/images/preprocess_dicom_files/"
        return _post_files(api_url, files, "processed_medical_images.zip")

    def textType(self, files):
        """Process text and document files."""
        api_url = f"{settings.FASTAPI_URL}/text/telecharger_annotations_zip/"
        return _post_files(api_url, files, "processed_text_files.zip")

    def signalType(self, files):
        """Process signal/waveform files."""
        api_url = f"{settings.FASTAPI_URL}/signaux/download_metadata/"
        return _post_files(api_url, files, "processed_signal_files.zip")

    def zipType(self, files):
        """Process ZIP archive files (batch processing)."""
        api_url = f"{settings.FASTAPI_URL}/batch/process_zip"
        return _post_files(api_url, files, "processed_batch.zip")

    def filterByType(self, files):
        """
        Filter uploaded files by type and route to appropriate processors.

        Args:
            files: List of uploaded file objects

        Returns:
            JsonResponse or HttpResponse with processed results
        """
        if not files:
            return JsonResponse({'error': 'No file was uploaded.'}, status=400)

        # Categorize files by type
        image_files = []
        signal_files = []
        text_files = []
        zip_files = []
        unsupported_files = []

        for f in files:
            ext = f.name.split('.')[-1].lower() if '.' in f.name else ''

            if ext in self.IMAGE_EXT:
                image_files.append(f)
            elif ext in self.TEXT_EXT:
                text_files.append(f)
            elif ext in self.SIGNAL_EXT:
                signal_files.append(f)
            elif ext in self.ZIP_EXT:
                zip_files.append(f)
            else:
                unsupported_files.append(f.name)

        # Process categorized files
        responses = []

        if image_files:
            logger.info(f"Processing {len(image_files)} image files")
            responses.append(self.imageType(image_files))

        if text_files:
            logger.info(f"Processing {len(text_files)} text files")
            responses.append(self.textType(text_files))

        if signal_files:
            logger.info(f"Processing {len(signal_files)} signal files")
            responses.append(self.signalType(signal_files))

        if zip_files:
            logger.info(f"Processing {len(zip_files)} ZIP files")
            responses.append(self.zipType(zip_files))

        if unsupported_files:
            logger.warning(f"Unsupported file types: {unsupported_files}")
            responses.append(JsonResponse({
                'error': f'Unsupported file types: {", ".join(unsupported_files)}'
            }, status=400))

        # Return single response or combined responses
        if len(responses) == 1:
            return responses[0]

        return JsonResponse({
            'responses': [
                r.content.decode() if hasattr(r, 'content') else str(r)
                for r in responses
            ]
        })