/**
 * API Configuration
 * Centralized API endpoint configuration to avoid hardcoded URLs
 */

const API_CONFIG = {
    // Base URL - can be overridden by environment or settings
    BASE_URL: window.FASTAPI_URL || 'http://localhost:8000',

    // Endpoint paths matching the FastAPI router structure
    ENDPOINTS: {
        // Images endpoints (DICOM processing)
        IMAGES: {
            PREPROCESS: '/images/preprocess_dicom_files/',
            CONVERT_FOR_VIEWER: '/images/convert_dicom_for_viewer'
        },

        // Signals endpoints (ECG/EEG processing)
        SIGNAUX: {
            METADATA: '/signaux/metadata/',
            PLOT: '/signaux/plot/',
            PROCESS_FOLDER: '/signaux/process_folder',
            DOWNLOAD_METADATA: '/signaux/download_metadata',
            UPLOAD_SIGNALS: '/signaux/upload_signals',
            CONVERT_FOR_VIEWER: '/signaux/convert_signal_for_viewer'
        },

        // Text endpoints (Document processing)
        TEXT: {
            ANALYZE: '/text/analyser_documents',
            GENERATE_ANNOTATIONS: '/text/generer_annotations',
            DOWNLOAD_ZIP: '/text/telecharger_annotations_zip',
            DELETE_COLUMNS: '/text/supprimer_colonnes_zip',
            HEALTH: '/text/sante'
        },

        // Batch processing endpoint (ZIP with mixed files)
        BATCH: {
            PROCESS_ZIP: '/batch/process_zip'
        }
    },

    // Helper method to build full URL
    getUrl(endpoint) {
        return `${this.BASE_URL}${endpoint}`;
    },

    // Timeout settings
    TIMEOUTS: {
        DEFAULT: 120000,  // 2 minutes
        LONG: 600000      // 10 minutes for large file processing
    }
};

// Make it globally accessible
window.API_CONFIG = API_CONFIG;
