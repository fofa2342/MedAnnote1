// Data Viewer - Version corrigée et fonctionnelle
class DataViewer {
    constructor() {
        this.currentFile = null;
        this.currentZoom = 1;
        this.currentRotation = 0;
        this.currentBrightness = 100;
        this.currentContrast = 100;
        this.imageElement = null;
        
        this.init();
    }
    
    init() {
        this.setupEventListeners();
        this.loadFromSessionStorage();
        this.loadCommonJS();
    }
    
    loadCommonJS() {
        // Charger les fonctions communes (showNotification)
        if (typeof showNotification === 'undefined') {
            window.showNotification = (message, type = 'info') => {
                alert(message);
            };
        }
    }
    
    loadFromSessionStorage() {
        const storedData = sessionStorage.getItem('viewerData');
        if (storedData) {
            try {
                const analysisData = JSON.parse(storedData);
                sessionStorage.removeItem('viewerData');
                this.loadAnalysisData(analysisData);
            } catch (e) {
                console.error('Error loading from session storage:', e);
            }
        }
    }
    
    loadAnalysisData(analysisData) {
        // Mettre à jour les informations du fichier
        this.currentFile = {
            name: analysisData.fileName || 'Unknown',
            type: this.getFileExtension(analysisData.fileName),
            size: analysisData.fileSize || '0 KB',
            date: analysisData.date || new Date().toLocaleString(),
            modality: analysisData.modality || 'N/A',
            bodyPart: analysisData.bodyPart || 'N/A',
            thumbnail: analysisData.thumbnail,
            download_url: analysisData.download_url
        };
        
        // Afficher les infos
        this.updateFileInfo();
        
        // Cacher la zone d'upload et afficher le viewer
        document.getElementById('uploadSection').style.display = 'none';
        document.getElementById('viewerArea').style.display = 'flex';
        
        // Charger l'image
        this.loadImage();
    }
    
    updateFileInfo() {
        const setTextContent = (id, value) => {
            const el = document.getElementById(id);
            if (el) el.textContent = value || 'N/A';
        };
        
        setTextContent('fileName', this.currentFile.name);
        setTextContent('fileType', this.currentFile.type);
        setTextContent('fileSize', this.currentFile.size);
        setTextContent('fileDate', this.currentFile.date);
        setTextContent('modality', this.currentFile.modality);
        setTextContent('bodyPart', this.currentFile.bodyPart);
    }
    
    loadImage() {
        const dicomViewer = document.getElementById('dicomViewer');
        const dicomContainer = document.getElementById('dicomContainer');
        
        if (!dicomViewer || !dicomContainer) {
            console.error('Viewer elements not found');
            return;
        }
        
        // Afficher le viewer DICOM
        dicomViewer.style.display = 'flex';
        
        // Afficher un état de chargement
        dicomContainer.innerHTML = '<div class="loading">Chargement de l\'image...</div>';
        
        // Utiliser le thumbnail si disponible
        if (this.currentFile.thumbnail) {
            this.displayImage(this.currentFile.thumbnail);
        } else if (this.currentFile.download_url) {
            // Sinon essayer de charger depuis l'URL
            this.displayImage(this.currentFile.download_url);
        } else {
            dicomContainer.innerHTML = `
                <div style="color: white; text-align: center; padding: 2rem;">
                    <div style="font-size: 4rem; margin-bottom: 1rem;">🩻</div>
                    <h3>Image DICOM</h3>
                    <p>Fichier: ${this.currentFile.name}</p>
                    <p style="margin-top: 1rem; color: #aaa;">Aucune prévisualisation disponible</p>
                </div>
            `;
        }
    }
    
    displayImage(imageSrc) {
        const dicomContainer = document.getElementById('dicomContainer');
        
        // Créer un élément image
        const img = document.createElement('img');
        img.src = imageSrc;
        img.style.transform = `scale(${this.currentZoom}) rotate(${this.currentRotation}deg)`;
        img.style.filter = `brightness(${this.currentBrightness}%) contrast(${this.currentContrast}%)`;
        img.style.transition = 'transform 0.3s ease, filter 0.3s ease';
        img.style.maxWidth = '100%';
        img.style.maxHeight = '100%';
        img.style.objectFit = 'contain';
        
        img.onload = () => {
            dicomContainer.innerHTML = '';
            dicomContainer.appendChild(img);
            this.imageElement = img;
        };
        
        img.onerror = () => {
            dicomContainer.innerHTML = `
                <div style="color: white; text-align: center; padding: 2rem;">
                    <div style="font-size: 4rem; margin-bottom: 1rem;">⚠️</div>
                    <h3>Erreur de chargement</h3>
                    <p>Impossible de charger l'image</p>
                    <p style="margin-top: 1rem; color: #aaa;">${this.currentFile.name}</p>
                </div>
            `;
            console.error('Failed to load image:', imageSrc);
        };
    }
    
    updateImageTransform() {
        if (this.imageElement) {
            this.imageElement.style.transform = `scale(${this.currentZoom}) rotate(${this.currentRotation}deg)`;
            this.imageElement.style.filter = `brightness(${this.currentBrightness}%) contrast(${this.currentContrast}%)`;
        }
    }
    
    zoomIn() {
        this.currentZoom = Math.min(this.currentZoom + 0.1, 5);
        this.updateImageTransform();
        showNotification(`Zoom: ${Math.round(this.currentZoom * 100)}%`, 'info');
    }
    
    zoomOut() {
        this.currentZoom = Math.max(this.currentZoom - 0.1, 0.1);
        this.updateImageTransform();
        showNotification(`Zoom: ${Math.round(this.currentZoom * 100)}%`, 'info');
    }
    
    resetZoom() {
        this.currentZoom = 1;
        this.currentRotation = 0;
        this.currentBrightness = 100;
        this.currentContrast = 100;
        this.updateImageTransform();
        showNotification('Vue réinitialisée', 'success');
    }
    
    rotateLeft() {
        this.currentRotation = (this.currentRotation - 90) % 360;
        this.updateImageTransform();
    }
    
    rotateRight() {
        this.currentRotation = (this.currentRotation + 90) % 360;
        this.updateImageTransform();
    }
    
    adjustBrightness(delta) {
        this.currentBrightness = Math.max(0, Math.min(200, this.currentBrightness + delta));
        this.updateImageTransform();
        showNotification(`Luminosité: ${this.currentBrightness}%`, 'info');
    }
    
    adjustContrast(delta) {
        this.currentContrast = Math.max(0, Math.min(200, this.currentContrast + delta));
        this.updateImageTransform();
        showNotification(`Contraste: ${this.currentContrast}%`, 'info');
    }
    
    resetView() {
        this.resetZoom();
    }
    
    toggleFullscreen() {
        const container = document.querySelector('.viewer-container');
        if (!document.fullscreenElement) {
            container.requestFullscreen().catch(err => {
                console.error('Fullscreen error:', err);
            });
        } else {
            document.exitFullscreen();
        }
    }
    
    downloadData() {
        if (this.currentFile && this.currentFile.download_url) {
            window.open(this.currentFile.download_url, '_blank');
            showNotification('Téléchargement démarré', 'success');
        } else {
            showNotification('Aucun fichier à télécharger', 'error');
        }
    }
    
    exportImage() {
        if (!this.imageElement) {
            showNotification('Aucune image à exporter', 'error');
            return;
        }
        
        // Créer un canvas pour l'export
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        
        canvas.width = this.imageElement.naturalWidth;
        canvas.height = this.imageElement.naturalHeight;
        
        // Appliquer les transformations
        ctx.filter = `brightness(${this.currentBrightness}%) contrast(${this.currentContrast}%)`;
        ctx.translate(canvas.width / 2, canvas.height / 2);
        ctx.rotate(this.currentRotation * Math.PI / 180);
        ctx.drawImage(this.imageElement, -canvas.width / 2, -canvas.height / 2);
        
        // Télécharger
        canvas.toBlob((blob) => {
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `export_${this.currentFile.name}.png`;
            a.click();
            URL.revokeObjectURL(url);
            showNotification('Image exportée', 'success');
        });
    }
    
    toggleAnnotations() {
        showNotification('Fonction annotations en cours de développement', 'info');
    }
    
    toggleMultiView() {
        showNotification('Vue multi en cours de développement', 'info');
    }
    
    addToComparison() {
        showNotification('Comparaison en cours de développement', 'info');
    }
    
    setupEventListeners() {
        // Gestion du fichier uploadé
        const fileInput = document.getElementById('fileInput');
        if (fileInput) {
            fileInput.addEventListener('change', (e) => {
                this.handleFileUpload(e.target.files);
            });
        }
        
        // Drag and drop
        const uploadZone = document.getElementById('uploadZone');
        if (uploadZone) {
            uploadZone.addEventListener('dragover', (e) => {
                e.preventDefault();
                uploadZone.classList.add('dragover');
            });
            
            uploadZone.addEventListener('dragleave', () => {
                uploadZone.classList.remove('dragover');
            });
            
            uploadZone.addEventListener('drop', (e) => {
                e.preventDefault();
                uploadZone.classList.remove('dragover');
                this.handleFileUpload(e.dataTransfer.files);
            });
        }
    }
    
    handleFileUpload(files) {
        if (!files || files.length === 0) return;
        
        showNotification('Upload de fichiers en cours de développement', 'info');
    }
    
    getFileExtension(filename) {
        if (!filename) return 'unknown';
        return filename.split('.').pop().toLowerCase();
    }
}

// Fonctions globales pour les boutons HTML
function zoomIn() {
    if (window.dataViewer) window.dataViewer.zoomIn();
}

function zoomOut() {
    if (window.dataViewer) window.dataViewer.zoomOut();
}

function resetZoom() {
    if (window.dataViewer) window.dataViewer.resetZoom();
}

function rotateLeft() {
    if (window.dataViewer) window.dataViewer.rotateLeft();
}

function rotateRight() {
    if (window.dataViewer) window.dataViewer.rotateRight();
}

function adjustBrightness(value) {
    if (window.dataViewer) window.dataViewer.adjustBrightness(value);
}

function adjustContrast(value) {
    if (window.dataViewer) window.dataViewer.adjustContrast(value);
}

function resetView() {
    if (window.dataViewer) window.dataViewer.resetView();
}

function toggleAnnotations() {
    if (window.dataViewer) window.dataViewer.toggleAnnotations();
}

function exportImage() {
    if (window.dataViewer) window.dataViewer.exportImage();
}

function downloadData() {
    if (window.dataViewer) window.dataViewer.downloadData();
}

function toggleFullscreen() {
    if (window.dataViewer) window.dataViewer.toggleFullscreen();
}

function toggleMultiView() {
    if (window.dataViewer) window.dataViewer.toggleMultiView();
}

function addToComparison() {
    if (window.dataViewer) window.dataViewer.addToComparison();
}

function showFileType(type) {
    console.log('Show file type:', type);
}

// Initialiser le viewer quand le DOM est prêt
document.addEventListener('DOMContentLoaded', () => {
    window.dataViewer = new DataViewer();
});
