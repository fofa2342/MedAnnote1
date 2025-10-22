"""
Robust thumbnail generation for medical files.
Supports DICOM images with various formats and compression types.
"""
import logging
from io import BytesIO
from typing import Optional, Tuple
import base64
import numpy as np
from PIL import Image, ImageDraw, ImageFont
import pydicom

# Use new pydicom API (v4.0+ compatible)
try:
    from pydicom.pixels import apply_modality_lut, apply_voi_lut
except ImportError:
    # Fallback for older pydicom versions
    from pydicom.pixel_data_handlers.util import apply_modality_lut, apply_voi_lut

logger = logging.getLogger(__name__)


class ThumbnailGenerator:
    """Generate thumbnails for various medical file types."""

    # Color schemes for different analysis types
    ANALYSIS_COLORS = {
        'irm': '4A90E2', 
        'scanner': '7ED321', 
        'radiographie': 'F5A623',
        'echographie': 'BD10E0', 
        'mammographie': 'FF6B6B', 
        'angiographie': '50E3C2',
        'cardio': 'B8E986', 
        'thorax': 'D0021B', 
        'abdomen': '9013FE',
        'cerebral': '417505', 
        'rachis': 'F8E71C', 
        'articulation': 'B8E986',
        'dicom': '64748b', 
        'ecg': '50E3C2', 
        'eeg': '50E3C2',
        'text': 'F5A623', 
        'batch': 'BD10E0', 
        'legacy': '64748b'
    }

    @staticmethod
    def generate_dicom_thumbnail(dicom_data, size: Tuple[int, int] = (200, 200)) -> Optional[str]:
        """
        Generate a thumbnail from DICOM data with robust error handling.

        Args:
            dicom_data: DICOM data as BytesIO, bytes, or file path
            size: Thumbnail size as (width, height)

        Returns:
            Base64 encoded PNG image string or None if failed
        """
        try:
            # Read DICOM data
            if isinstance(dicom_data, BytesIO):
                dicom_data.seek(0)
                ds = pydicom.dcmread(dicom_data, force=True)
            elif isinstance(dicom_data, bytes):
                ds = pydicom.dcmread(BytesIO(dicom_data), force=True)
            else:
                ds = pydicom.dcmread(dicom_data, force=True)

            # Get pixel data
            if not hasattr(ds, 'pixel_array'):
                logger.warning("DICOM file has no pixel data")
                return None

            pixel_array = ds.pixel_array

            # Apply modality LUT if available
            try:
                pixel_array = apply_modality_lut(pixel_array, ds)
            except Exception as e:
                logger.debug(f"Could not apply modality LUT: {e}")

            # Apply VOI LUT if available
            try:
                pixel_array = apply_voi_lut(pixel_array, ds)
            except Exception as e:
                logger.debug(f"Could not apply VOI LUT: {e}")

            # Handle multi-frame DICOM (take first frame)
            if len(pixel_array.shape) > 2:
                if len(pixel_array.shape) == 3:
                    # Could be multi-frame or RGB
                    if pixel_array.shape[0] < pixel_array.shape[2]:
                        # Likely multi-frame (frames, height, width)
                        pixel_array = pixel_array[0]
                    else:
                        # Likely RGB (height, width, channels)
                        pass
                elif len(pixel_array.shape) == 4:
                    # Definitely multi-frame with color
                    pixel_array = pixel_array[0]

            # Normalize pixel values to 0-255
            if pixel_array.dtype != np.uint8:
                pixel_min = pixel_array.min()
                pixel_max = pixel_array.max()

                if pixel_max > pixel_min:
                    pixel_array = ((pixel_array - pixel_min) / (pixel_max - pixel_min) * 255).astype(np.uint8)
                else:
                    pixel_array = np.zeros_like(pixel_array, dtype=np.uint8)

            # Convert to PIL Image
            if len(pixel_array.shape) == 2:
                # Grayscale
                image = Image.fromarray(pixel_array, mode='L')
            elif len(pixel_array.shape) == 3 and pixel_array.shape[2] == 3:
                # RGB
                image = Image.fromarray(pixel_array, mode='RGB')
            elif len(pixel_array.shape) == 3 and pixel_array.shape[2] == 4:
                # RGBA
                image = Image.fromarray(pixel_array, mode='RGBA')
            else:
                logger.warning(f"Unexpected pixel array shape: {pixel_array.shape}")
                return None

            # Resize to thumbnail size while maintaining aspect ratio
            image.thumbnail(size, Image.Resampling.LANCZOS)

            # Convert to base64
            buffer = BytesIO()
            image.save(buffer, format='PNG')
            img_str = base64.b64encode(buffer.getvalue()).decode()

            return f"data:image/png;base64,{img_str}"

        except Exception as e:
            logger.warning(f"Could not generate DICOM thumbnail: {e}")
            return None

    @staticmethod
    def generate_colored_thumbnail(
        text: str,
        bg_color: str = '64748b',
        text_color: str = 'ffffff',
        size: Tuple[int, int] = (200, 200)
    ) -> Optional[str]:
        """
        Generate a colored thumbnail with text.

        Args:
            text: Text to display on thumbnail
            bg_color: Background color (hex without #)
            text_color: Text color (hex without #)
            size: Thumbnail size as (width, height)

        Returns:
            Base64 encoded PNG image string
        """
        try:
            # Create a colored image
            image = Image.new('RGB', size, f'#{bg_color}')
            draw = ImageDraw.Draw(image)

            # Try to use a default font, fallback to basic if not available
            try:
                font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 24)
            except Exception:
                try:
                    font = ImageFont.truetype("/System/Library/Fonts/Helvetica.ttc", 24)
                except Exception:
                    try:
                        font = ImageFont.load_default()
                    except Exception:
                        font = None

            # Calculate text position (center)
            if font:
                bbox = draw.textbbox((0, 0), text, font=font)
                text_width = bbox[2] - bbox[0]
                text_height = bbox[3] - bbox[1]
            else:
                text_width = len(text) * 12
                text_height = 20

            x = (size[0] - text_width) // 2
            y = (size[1] - text_height) // 2

            # Draw text
            draw.text((x, y), text, fill=f'#{text_color}', font=font)

            # Convert to base64
            buffer = BytesIO()
            image.save(buffer, format='PNG')
            img_str = base64.b64encode(buffer.getvalue()).decode()

            return f"data:image/png;base64,{img_str}"

        except Exception as e:
            logger.warning(f"Could not generate colored thumbnail: {e}")
            return None

    @classmethod
    def generate_thumbnail_for_file(
        cls,
        filename: str,
        file_type: str,
        analysis_type: str,
        size: Tuple[int, int] = (200, 200),
        dicom_data: Optional[bytes] = None
    ) -> str:
        """
        Generate appropriate thumbnail for any file type.

        Args:
            filename: Name of the file
            file_type: Type of file (image, signal, text, etc.)
            analysis_type: Analysis type (irm, ecg, etc.)
            size: Thumbnail size
            dicom_data: Optional DICOM data for real image thumbnail

        Returns:
            Base64 encoded thumbnail image string
        """
        ext = filename.split('.')[-1].lower() if '.' in filename else ''

        # DICOM files - try to generate real image thumbnail first
        if ext in ['dcm', 'dicom'] and dicom_data:
            try:
                real_thumbnail = cls.generate_dicom_thumbnail(BytesIO(dicom_data), size)
                if real_thumbnail:
                    return real_thumbnail
            except Exception as e:
                logger.warning(f"Could not generate real DICOM thumbnail for {filename}: {e}")

        # Fallback to colored thumbnails based on file type
        if ext in ['dcm', 'dicom']:
            color = cls.ANALYSIS_COLORS.get(analysis_type, '64748b')
            text = analysis_type.upper() if analysis_type != 'unknown' else 'DICOM'
            return cls.generate_colored_thumbnail(text, color, 'ffffff', size) or \
                   cls.generate_colored_thumbnail('DICOM', '64748b', 'ffffff', size)

        # Signal files
        elif ext in ['hea', 'dat', 'qrs']:
            return cls.generate_colored_thumbnail('ECG', '50E3C2', 'ffffff', size) or \
                   cls.generate_colored_thumbnail('SIG', '50E3C2', 'ffffff', size)

        elif ext in ['edf', 'eeg']:
            return cls.generate_colored_thumbnail('EEG', '50E3C2', 'ffffff', size) or \
                   cls.generate_colored_thumbnail('SIG', '50E3C2', 'ffffff', size)

        # Text files
        elif ext in ['txt', 'csv', 'json', 'docx', 'pdf']:
            return cls.generate_colored_thumbnail('TEXT', 'F5A623', 'ffffff', size) or \
                   cls.generate_colored_thumbnail('DOC', 'F5A623', 'ffffff', size)

        # Archive files
        elif ext in ['zip', 'tar', 'gz']:
            return cls.generate_colored_thumbnail('ZIP', 'BD10E0', 'ffffff', size) or \
                   cls.generate_colored_thumbnail('ARC', 'BD10E0', 'ffffff', size)

        # Default based on file type
        else:
            type_colors = {
                'image': '4A90E2', 'signal': '50E3C2', 'text': 'F5A623',
                'batch': 'BD10E0', 'legacy': '64748b'
            }
            color = type_colors.get(file_type, '64748b')
            text = file_type.upper() if file_type != 'unknown' else 'FILE'
            return cls.generate_colored_thumbnail(text, color, 'ffffff', size) or \
                   cls.generate_colored_thumbnail('FILE', '64748b', 'ffffff', size)


# Backward compatibility - keep old function signatures
def generate_dicom_thumbnail(dicom_data, size=(200, 200)):
    """Legacy function for backward compatibility."""
    return ThumbnailGenerator.generate_dicom_thumbnail(dicom_data, size)


def generate_colored_thumbnail(text, bg_color='64748b', text_color='ffffff', size=(200, 200)):
    """Legacy function for backward compatibility."""
    return ThumbnailGenerator.generate_colored_thumbnail(text, bg_color, text_color, size)


def generate_thumbnail_for_file(filename, file_type, analysis_type, size=(200, 200), dicom_data=None):
    """Legacy function for backward compatibility."""
    return ThumbnailGenerator.generate_thumbnail_for_file(filename, file_type, analysis_type, size, dicom_data)
