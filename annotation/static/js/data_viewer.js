// Data Viewer JavaScript - Version compatible avec le template HTML
class DataViewer {
    constructor() {
        this.currentImageData = null;
        this.currentTransform = {
            zoom: 1,
            rotation: 0,
            brightness: 100,
            contrast: 100,
            posX: 0,
            posY: 0
        };
        this.isDragging = false;
        this.dragStart = { x: 0, y: 0 };

        // Pour Vue Multi et Comparer (Images)
        this.multiViewImages = []; // Stockage des images pour comparaison
        this.isMultiViewMode = false;
        this.syncEnabled = false;

        // Pour Vue Multi (Signaux)
        this.multiSignals = []; // Stockage des signaux pour comparaison
        this.isMultiSignalMode = false;
        this.signalSyncEnabled = false;
        this.currentSignalData = null;

        this.initializeElements();
        this.initializeEventListeners();
        this.loadFromSessionStorage();
    }

    initializeElements() {
        // Conteneurs
        this.uploadSection = document.getElementById('uploadSection');
        this.viewerArea = document.getElementById('viewerArea');
        this.imageContainer = document.getElementById('dicomContainer');

        // Viewers
        this.dicomViewer = document.getElementById('dicomViewer');
        this.signalViewer = document.getElementById('signalViewer');
        this.textViewer = document.getElementById('textViewer');
        this.welcomeScreen = document.getElementById('welcomeScreen');

        // Inputs
        this.fileInput = document.getElementById('fileInput');
        this.uploadZone = document.getElementById('uploadZone');

        // Infos
        this.fileNameSpan = document.getElementById('fileName');
        this.fileSizeSpan = document.getElementById('fileSize');
        this.fileTypeSpan = document.getElementById('fileType');
        this.modalitySpan = document.getElementById('modality');
        this.bodyPartSpan = document.getElementById('bodyPart');
    }

    initializeEventListeners() {
        // Upload
        if (this.uploadZone) {
            this.uploadZone.addEventListener('dragover', (e) => this.handleDragOver(e));
            this.uploadZone.addEventListener('dragleave', (e) => this.handleDragLeave(e));
            this.uploadZone.addEventListener('drop', (e) => this.handleDrop(e));
        }

        if (this.fileInput) {
            this.fileInput.addEventListener('change', (e) => this.handleFileSelect(e));
        }

        // Drag pour pan sur l'image
        if (this.imageContainer) {
            this.imageContainer.addEventListener('mousedown', (e) => this.startDrag(e));
        }

        document.addEventListener('mousemove', (e) => this.drag(e));
        document.addEventListener('mouseup', () => this.endDrag());

        // Zoom avec molette sur le container d'image
        if (this.imageContainer) {
            this.imageContainer.addEventListener('wheel', (e) => this.handleWheel(e));
        }
    }

    handleDragOver(e) {
        e.preventDefault();
        e.stopPropagation();
        this.uploadZone.classList.add('dragover');
    }

    handleDragLeave(e) {
        e.preventDefault();
        e.stopPropagation();
        this.uploadZone.classList.remove('dragover');
    }

    handleDrop(e) {
        e.preventDefault();
        e.stopPropagation();
        this.uploadZone.classList.remove('dragover');

        const files = Array.from(e.dataTransfer.files);
        if (files.length > 0) {
            this.loadFiles(files);
        }
    }

    handleFileSelect(e) {
        const files = Array.from(e.target.files);
        if (files.length > 0) {
            this.loadFiles(files);
        }
    }

    loadFiles(files) {
        // Group files by base name (for WFDB sets like a30.hea + a30.dat)
        const fileGroups = {};
        files.forEach(file => {
            const baseName = file.name.replace(/\.[^/.]+$/, ''); // Remove extension
            if (!fileGroups[baseName]) {
                fileGroups[baseName] = [];
            }
            fileGroups[baseName].push(file);
        });

        // Process the first group
        const firstGroup = Object.values(fileGroups)[0];
        if (firstGroup && firstGroup.length > 0) {
            this.loadFile(firstGroup);
        }
    }

    loadFile(files) {
        // Accept single file or array of files
        if (!Array.isArray(files)) {
            files = [files];
        }

        const mainFile = files[0];
        const fileName = mainFile.name.toLowerCase();
        const signalExtensions = ['.csv', '.txt', '.edf', '.dat', '.hea', '.qrs', '.eeg'];
        const isSignal = signalExtensions.some(ext => fileName.endsWith(ext));

        this.currentImageData = {
            fileName: mainFile.name,
            fileSize: this.formatFileSize(mainFile.size),
            fileType: mainFile.type || this.getFileType(mainFile.name),
            file: mainFile,
            relatedFiles: files
        };

        this.displayFileInfo();

        // Charger selon le type de fichier
        if (mainFile.type.startsWith('image/') || fileName.endsWith('.dcm')) {
            // Images DICOM
            this.displayImage(mainFile);
            this.showViewer('dicom');
        } else if (isSignal) {
            // Signaux biomédicaux - passer tous les fichiers liés
            this.displaySignal(files);
            this.showViewer('signal');
        } else {
            // Type non supporté
            this.showMessage('Ce type de fichier ne peut pas être visualisé directement.', 'warning');
        }
    }

    loadFromSessionStorage() {
        const storedData = sessionStorage.getItem('viewerData');
        if (storedData) {
            try {
                const analysisData = JSON.parse(storedData);
                sessionStorage.removeItem('viewerData');
                this.loadAnalysisData(analysisData);
            } catch (error) {
                // Error loading from sessionStorage
            }
        }
    }

    async loadAnalysisData(data) {
        // Adapter les noms de propriétés depuis history.js
        this.currentImageData = {
            fileName: data.fileName || data.image_file || data.original_filename || 'Unknown',
            fileSize: data.fileSize || 'N/A',
            fileType: data.fileType || data.result_type || data.resultType || 'DICOM',
            downloadUrl: data.download_url,
            modality: data.modality,
            bodyPart: data.bodyPart || data.body_part,
            analysisType: data.analysisType
        };

        this.displayFileInfo();

        // Déterminer le type de viewer
        const fileType = data.fileType || 'unknown';
        if (fileType === 'signal' || data.analysisType === 'ecg' || data.analysisType === 'eeg') {
            this.showViewer('signal');
        } else if (fileType === 'text') {
            this.showViewer('text');
        } else {
            this.showViewer('dicom');
        }

        // Pour les fichiers DICOM, essayer de charger et convertir le vrai fichier
        if (data.download_url && (data.fileType === 'image' || data.analysisType === 'dicom' || this.currentImageData.fileName.toLowerCase().endsWith('.dcm'))) {
            await this.loadAndConvertDicomFromUrl(data.download_url);
        } else if (data.thumbnail && !data.thumbnail.includes('placeholder')) {
            // Sinon afficher la miniature
            this.displayImageFromUrl(data.thumbnail);
        } else {
            this.showMessage('⚠️ Aucune image disponible<br><small>Le fichier n\'a pas pu être visualisé</small>');
        }
    }

    async loadAndConvertDicomFromUrl(url) {
        this.showMessage('Téléchargement et conversion du fichier DICOM...');

        try {
            // Télécharger le fichier DICOM
            const response = await fetch(url);
            if (!response.ok) {
                throw new Error('Impossible de télécharger le fichier DICOM');
            }

            const blob = await response.blob();
            const file = new File([blob], this.currentImageData.fileName, { type: 'application/dicom' });

            // Convertir via le service FastAPI
            const formData = new FormData();
            formData.append('file', file);

            const convertResponse = await fetch(API_CONFIG.getUrl(API_CONFIG.ENDPOINTS.IMAGES.CONVERT_FOR_VIEWER), {
                method: 'POST',
                body: formData
            });

            if (!convertResponse.ok) {
                throw new Error('Erreur lors de la conversion DICOM');
            }

            const result = await convertResponse.json();

            // Mettre à jour les métadonnées
            if (result.metadata) {
                this.currentImageData.modality = result.metadata.modality;
                this.currentImageData.bodyPart = result.metadata.body_part;
                this.displayFileInfo();

                if (this.metadataContainer) {
                    this.displayMetadata({
                        'Modalité': result.metadata.modality,
                        'Partie du corps': result.metadata.body_part,
                        'ID Patient': result.metadata.patient_id,
                        'Date étude': result.metadata.study_date,
                        'Description étude': result.metadata.study_description,
                        'Description série': result.metadata.series_description
                    });
                }
            }

            // Afficher l'image convertie (base64 data URL)
            if (result.success && result.image_data) {
                this.createImageElement(result.image_data);
            } else {
                this.showMessage('⚠️ Conversion DICOM échouée<br><small>Affichage de la miniature uniquement</small>');
            }
        } catch (error) {
            this.showMessage('❌ Erreur de chargement<br><small>' + error.message + '</small>');
        }
    }

    displayImage(file) {
        const fileName = file.name.toLowerCase();

        // Si c'est un fichier DICOM, l'envoyer au serveur pour conversion
        if (fileName.endsWith('.dcm') || fileName.endsWith('.dicom')) {
            this.uploadAndConvertDicom(file);
        } else {
            // Pour les images normales, lire directement
            const reader = new FileReader();
            reader.onload = (e) => {
                this.createImageElement(e.target.result);
            };
            reader.readAsDataURL(file);
        }
    }

    async displaySignal(files) {
        this.showMessage('Chargement du signal en cours...');

        // Accept single file or array
        if (!Array.isArray(files)) {
            files = [files];
        }

        try {
            const formData = new FormData();
            files.forEach(file => {
                formData.append('files', file);
            });

            // Utiliser le service FastAPI pour traiter le signal
            const response = await fetch(API_CONFIG.getUrl(API_CONFIG.ENDPOINTS.SIGNAUX.CONVERT_FOR_VIEWER), {
                method: 'POST',
                body: formData
            });

            if (!response.ok) {
                throw new Error('Erreur lors du traitement du signal');
            }

            const result = await response.json();

            if (result.success && result.signal_data && result.signal_data.length > 0) {
                // Stocker les données du signal
                this.currentSignalData = {
                    fileName: files[0].name,
                    fileType: 'signal',
                    signalData: result.signal_data,
                    metadata: result.metadata
                };

                // Extraire les valeurs Y des paires [x, y]
                const yValues = result.signal_data.map(point => point[1]);

                // Créer les métadonnées pour le dessin
                const drawMetadata = {
                    samples: yValues.length,
                    min_value: Math.min(...yValues),
                    max_value: Math.max(...yValues),
                    sampling_frequency: result.metadata.sampling_frequency || 0,
                    duration: result.metadata.duration || 0,
                    note: `${result.metadata.n_signals || 1} signal(s) - ${result.metadata.signal_names ? result.metadata.signal_names.join(', ') : ''}`
                };

                // Dessiner le signal sur le canvas
                this.drawSignalOnCanvas(yValues, drawMetadata);
                this.showMessage('Signal chargé avec succès', 'success');
            } else {
                this.showMessage('⚠️ Aucune données de signal trouvées', 'warning');
            }
        } catch (error) {
            this.showMessage('❌ Erreur de traitement<br><small>' + error.message + '</small>', 'error');
        }
    }

    drawSignalOnCanvas(signalData, metadata) {
        const canvas = document.getElementById('signalCanvas');
        if (!canvas) {
            return;
        }

        const ctx = canvas.getContext('2d');
        const width = canvas.width;
        const height = canvas.height;

        // Effacer le canvas
        ctx.clearRect(0, 0, width, height);

        // Fond noir
        ctx.fillStyle = '#1a202c';
        ctx.fillRect(0, 0, width, height);

        // Trouver min et max pour normaliser
        const min = metadata.min_value;
        const max = metadata.max_value;
        const range = max - min;

        // Dessiner la grille
        ctx.strokeStyle = '#2d3748';
        ctx.lineWidth = 1;

        // Lignes horizontales
        for (let i = 0; i <= 10; i++) {
            const y = (height / 10) * i;
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(width, y);
            ctx.stroke();
        }

        // Lignes verticales
        for (let i = 0; i <= 10; i++) {
            const x = (width / 10) * i;
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, height);
            ctx.stroke();
        }

        // Dessiner le signal
        ctx.strokeStyle = '#3498db';
        ctx.lineWidth = 2;
        ctx.beginPath();

        const step = width / (signalData.length - 1);

        for (let i = 0; i < signalData.length; i++) {
            const x = i * step;
            // Normaliser la valeur entre 0 et height
            const normalizedValue = (signalData[i] - min) / range;
            const y = height - (normalizedValue * height);

            if (i === 0) {
                ctx.moveTo(x, y);
            } else {
                ctx.lineTo(x, y);
            }
        }

        ctx.stroke();

        // Ajouter des labels
        ctx.fillStyle = '#ffffff';
        ctx.font = '12px Arial';
        ctx.fillText(`Samples: ${metadata.samples}`, 10, 20);
        ctx.fillText(`Min: ${min.toFixed(2)}`, 10, 35);
        ctx.fillText(`Max: ${max.toFixed(2)}`, 10, 50);

        if (metadata.note) {
            ctx.fillStyle = '#f39c12';
            ctx.fillText(metadata.note, 10, height - 10);
        }
    }

    async uploadAndConvertDicom(file) {
        this.showMessage('Conversion du fichier DICOM en cours...');

        try {
            const formData = new FormData();
            formData.append('file', file);

            // Utiliser le service FastAPI pour convertir le DICOM
            const response = await fetch(API_CONFIG.getUrl(API_CONFIG.ENDPOINTS.IMAGES.CONVERT_FOR_VIEWER), {
                method: 'POST',
                body: formData
            });

            if (!response.ok) {
                throw new Error('Erreur lors de la conversion DICOM');
            }

            const result = await response.json();

            // Mettre à jour les métadonnées avec les données du DICOM
            if (result.metadata) {
                this.currentImageData.modality = result.metadata.modality;
                this.currentImageData.bodyPart = result.metadata.body_part;
                this.displayFileInfo();

                // Afficher les métadonnées supplémentaires si disponibles
                if (this.metadataContainer) {
                    this.displayMetadata({
                        'Modalité': result.metadata.modality,
                        'Partie du corps': result.metadata.body_part,
                        'ID Patient': result.metadata.patient_id,
                        'Date étude': result.metadata.study_date,
                        'Description étude': result.metadata.study_description,
                        'Description série': result.metadata.series_description
                    });
                }
            }

            // Si on a une image convertie, l'afficher (base64 data URL)
            if (result.success && result.image_data) {
                this.createImageElement(result.image_data);
            } else {
                this.showMessage('⚠️ Conversion DICOM échouée<br><small>Le fichier DICOM ne peut pas être affiché</small>');
            }
        } catch (error) {
            this.showMessage('❌ Erreur de conversion<br><small>' + error.message + '</small>');
        }
    }

    displayImageFromUrl(url) {
        this.createImageElement(url);
    }

    createImageElement(src) {
        if (!this.imageContainer) return;

        this.imageContainer.innerHTML = '';

        // Afficher un message de chargement
        this.showMessage('Chargement de l\'image...');

        const img = document.createElement('img');
        img.id = 'viewer-image';
        img.style.cssText = 'max-width: 100%; max-height: 100%; object-fit: contain; transition: transform 0.2s ease; cursor: move;';

        img.onload = () => {
            // Enlever le message de chargement
            this.imageContainer.innerHTML = '';
            this.imageContainer.appendChild(img);

            // Stocker l'image source dans currentImageData pour Vue Multi
            if (this.currentImageData) {
                this.currentImageData.imageSrc = src;
            }

            this.resetAll();
        };

        img.onerror = (error) => {
            this.showMessage('Erreur: Image non disponible ou URL invalide<br><small>' + src + '</small>');
        };

        img.src = src;
    }

    displayFileInfo() {
        if (this.fileNameSpan) this.fileNameSpan.textContent = this.currentImageData.fileName;
        if (this.fileSizeSpan) this.fileSizeSpan.textContent = this.currentImageData.fileSize;
        if (this.fileTypeSpan) this.fileTypeSpan.textContent = this.currentImageData.fileType;
        if (this.modalitySpan && this.currentImageData.modality) {
            this.modalitySpan.textContent = this.currentImageData.modality;
        }
        if (this.bodyPartSpan && this.currentImageData.bodyPart) {
            this.bodyPartSpan.textContent = this.currentImageData.bodyPart;
        }
    }

    showViewer(type) {
        // Cacher l'upload section
        if (this.uploadSection) this.uploadSection.style.display = 'none';

        // Afficher le viewer area
        if (this.viewerArea) this.viewerArea.style.display = 'flex';

        // Cacher tous les viewers
        if (this.dicomViewer) this.dicomViewer.style.display = 'none';
        if (this.signalViewer) this.signalViewer.style.display = 'none';
        if (this.textViewer) this.textViewer.style.display = 'none';
        if (this.welcomeScreen) this.welcomeScreen.style.display = 'none';

        // Afficher le bon viewer
        switch(type) {
            case 'dicom':
                if (this.dicomViewer) this.dicomViewer.style.display = 'flex';
                break;
            case 'signal':
                if (this.signalViewer) this.signalViewer.style.display = 'flex';
                break;
            case 'text':
                if (this.textViewer) this.textViewer.style.display = 'flex';
                break;
            default:
                if (this.welcomeScreen) this.welcomeScreen.style.display = 'flex';
        }
    }

    zoom(factor) {
        this.currentTransform.zoom *= factor;
        const minZoom = 0.1;
        const maxZoom = 10;
        if (this.currentTransform.zoom < minZoom) this.currentTransform.zoom = minZoom;
        if (this.currentTransform.zoom > maxZoom) this.currentTransform.zoom = maxZoom;
        this.applyTransform();
    }

    zoomIn() {
        this.zoom(1.2);
    }

    zoomOut() {
        this.zoom(0.8);
    }

    resetZoom() {
        this.currentTransform.zoom = 1;
        this.currentTransform.posX = 0;
        this.currentTransform.posY = 0;
        this.applyTransform();
    }

    rotate(degrees) {
        this.currentTransform.rotation += degrees;
        this.currentTransform.rotation = this.currentTransform.rotation % 360;
        this.applyTransform();
    }

    rotateLeft() {
        this.rotate(-90);
    }

    rotateRight() {
        this.rotate(90);
    }

    adjustBrightness(delta) {
        this.currentTransform.brightness += delta;
        if (this.currentTransform.brightness < 0) this.currentTransform.brightness = 0;
        if (this.currentTransform.brightness > 200) this.currentTransform.brightness = 200;
        this.applyFilters();
    }

    adjustContrast(delta) {
        this.currentTransform.contrast += delta;
        if (this.currentTransform.contrast < 0) this.currentTransform.contrast = 0;
        if (this.currentTransform.contrast > 200) this.currentTransform.contrast = 200;
        this.applyFilters();
    }

    applyTransform() {
        const img = document.getElementById('viewer-image');
        if (!img) return;

        const transform = 'translate(' + this.currentTransform.posX + 'px, ' + this.currentTransform.posY + 'px) ' +
                         'scale(' + this.currentTransform.zoom + ') ' +
                         'rotate(' + this.currentTransform.rotation + 'deg)';

        img.style.transform = transform;
    }

    applyFilters() {
        const img = document.getElementById('viewer-image');
        if (!img) return;

        const filter = 'brightness(' + this.currentTransform.brightness + '%) ' +
                      'contrast(' + this.currentTransform.contrast + '%)';
        img.style.filter = filter;
    }

    resetAll() {
        this.currentTransform = {
            zoom: 1,
            rotation: 0,
            brightness: 100,
            contrast: 100,
            posX: 0,
            posY: 0
        };

        this.applyTransform();
        this.applyFilters();
    }

    resetView() {
        this.resetAll();
    }

    startDrag(e) {
        const img = document.getElementById('viewer-image');
        if (e.target === img || e.target.id === 'dicomContainer') {
            this.isDragging = true;
            this.dragStart = {
                x: e.clientX - this.currentTransform.posX,
                y: e.clientY - this.currentTransform.posY
            };
            e.preventDefault();
        }
    }

    drag(e) {
        if (this.isDragging) {
            this.currentTransform.posX = e.clientX - this.dragStart.x;
            this.currentTransform.posY = e.clientY - this.dragStart.y;
            this.applyTransform();
        }
    }

    endDrag() {
        this.isDragging = false;
    }

    handleWheel(e) {
        e.preventDefault();
        const delta = e.deltaY > 0 ? 0.9 : 1.1;
        this.zoom(delta);
    }

    toggleFullscreen() {
        const container = document.querySelector('.viewer-container');
        if (!document.fullscreenElement) {
            container.requestFullscreen().catch(err => {
                // Fullscreen error
            });
        } else {
            document.exitFullscreen();
        }
    }

    downloadData() {
        if (this.currentImageData?.downloadUrl) {
            window.open(this.currentImageData.downloadUrl, '_blank');
        } else if (this.currentImageData?.file) {
            const url = URL.createObjectURL(this.currentImageData.file);
            const a = document.createElement('a');
            a.href = url;
            a.download = this.currentImageData.fileName;
            a.click();
            URL.revokeObjectURL(url);
        } else {
            alert('Aucun fichier à télécharger');
        }
    }

    showMessage(message, type = 'info') {
        // Si on est en Vue Multi, afficher un toast au lieu d'écraser le contenu
        if (this.isMultiViewMode || document.getElementById('viewer-image')) {
            this.showToast(message, type);
            return;
        }

        // Sinon, afficher dans le container (pour les messages de chargement)
        if (this.imageContainer) {
            this.imageContainer.innerHTML = '<div style="display: flex; flex-direction: column; align-items: center; justify-content: center; height: 100%; color: white; font-size: 1.2rem; text-align: center; padding: 2rem;">' + message + '</div>';
        }
    }

    showToast(message, type = 'info') {
        // Créer un toast notification temporaire
        const colors = {
            'success': '#27ae60',
            'error': '#e74c3c',
            'warning': '#f39c12',
            'info': '#3498db'
        };

        const toast = document.createElement('div');
        toast.style.cssText = `
            position: fixed;
            top: 80px;
            right: 20px;
            background: ${colors[type] || colors.info};
            color: white;
            padding: 1rem 1.5rem;
            border-radius: 8px;
            box-shadow: 0 4px 12px rgba(0,0,0,0.3);
            z-index: 10000;
            font-size: 0.95rem;
            max-width: 400px;
            animation: slideIn 0.3s ease-out;
        `;
        toast.textContent = message;

        document.body.appendChild(toast);

        // Supprimer après 3 secondes
        setTimeout(() => {
            toast.style.animation = 'slideOut 0.3s ease-out';
            setTimeout(() => toast.remove(), 300);
        }, 3000);
    }

    formatFileSize(bytes) {
        if (bytes === 0) return '0 Bytes';
        const k = 1024;
        const sizes = ['Bytes', 'KB', 'MB', 'GB'];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        const size = bytes / Math.pow(k, i);
        const roundedSize = Math.round(size * 100) / 100;
        return roundedSize + ' ' + sizes[i];
    }

    getFileType(fileName) {
        const ext = fileName.split('.').pop().toLowerCase();
        const typeMap = {
            'dcm': 'DICOM',
            'png': 'PNG Image',
            'jpg': 'JPEG Image',
            'jpeg': 'JPEG Image',
            'gif': 'GIF Image',
            'bmp': 'BMP Image',
            'txt': 'Text',
            'pdf': 'PDF'
        };
        return typeMap[ext] || 'Unknown';
    }

    // Méthodes vides pour les fonctionnalités non encore implémentées
    toggleAnnotations() {
        alert('Fonctionnalité d\'annotations à venir dans une prochaine version');
    }

    exportImage() {
        this.downloadData();
    }

    toggleMultiView() {
        const singleView = document.getElementById('singleImageView');
        const multiView = document.getElementById('multiImageView');

        if (multiView && singleView) {
            this.isMultiViewMode = !this.isMultiViewMode;

            if (this.isMultiViewMode) {
                // Activer vue multi
                singleView.style.display = 'none';
                multiView.style.display = 'flex';

                // Si la grille est vide, ajouter l'image actuelle
                if (this.multiViewImages.length === 0) {
                    this.addCurrentImageToMultiView();
                } else {
                    // Rafraîchir la grille avec toutes les images stockées
                    this.refreshMultiViewGrid();
                }
            } else {
                // Revenir à vue simple
                singleView.style.display = 'flex';
                multiView.style.display = 'none';
            }
        }
    }

    addCurrentImageToMultiView() {
        const img = document.getElementById('viewer-image');

        // Si pas d'image visible ET pas de données, on ne peut rien faire
        if (!this.currentImageData) {
            this.showMessage('Veuillez d\'abord charger une image', 'warning');
            return;
        }

        // Récupérer la source de l'image
        let imageSrc = null;
        if (img && img.src) {
            imageSrc = img.src;
        } else if (this.currentImageData.imageSrc) {
            // Utiliser la source stockée si l'élément img n'existe pas
            imageSrc = this.currentImageData.imageSrc;
        }

        if (!imageSrc) {
            this.showMessage('Impossible d\'ajouter cette image à la comparaison', 'error');
            return;
        }

        // Vérifier si l'image n'est pas déjà dans la liste
        const exists = this.multiViewImages.some(item =>
            item.fileName === this.currentImageData.fileName
        );

        if (exists) {
            this.showMessage('Cette image est déjà dans la vue multi', 'info');
            return;
        }

        // Stocker l'image et sa transformation actuelle
        this.multiViewImages.push({
            fileName: this.currentImageData.fileName,
            fileType: this.currentImageData.fileType || 'DICOM',
            imageSrc: imageSrc,
            transform: { ...this.currentTransform },
            metadata: { ...this.currentImageData }
        });

        this.refreshMultiViewGrid();
        this.showMessage(`Image "${this.currentImageData.fileName}" ajoutée`, 'success');
    }

    refreshMultiViewGrid() {
        const grid = document.getElementById('multiImageGrid');

        if (!grid) {
            return;
        }

        grid.innerHTML = '';

        this.multiViewImages.forEach((imageData, index) => {
            const card = document.createElement('div');
            card.className = 'multi-image-item';
            card.style.cssText = `
                border: 2px solid #16a085;
                border-radius: 8px;
                padding: 1rem;
                background: #2d3748;
                position: relative;
                min-width: 300px;
            `;

            // Créer le container de l'image avec contrôles intégrés
            const imageContainer = document.createElement('div');
            imageContainer.style.cssText = `
                background: #1a202c;
                border-radius: 4px;
                padding: 0.5rem;
                min-height: 250px;
                display: flex;
                align-items: center;
                justify-content: center;
                position: relative;
                overflow: hidden;
            `;

            const img = document.createElement('img');
            img.src = imageData.imageSrc;
            img.style.cssText = `
                max-width: 100%;
                max-height: 300px;
                object-fit: contain;
                transform: rotate(${imageData.transform.rotation}deg) scale(${imageData.transform.zoom});
                filter: brightness(${imageData.transform.brightness}%) contrast(${imageData.transform.contrast}%);
                transition: transform 0.2s ease;
            `;
            img.dataset.index = index;

            // Ajouter zoom avec molette sur chaque image
            imageContainer.addEventListener('wheel', (e) => {
                e.preventDefault();
                const zoomDelta = e.deltaY > 0 ? -0.1 : 0.1;
                imageData.transform.zoom = Math.max(0.1, Math.min(5, imageData.transform.zoom + zoomDelta));
                img.style.transform = `rotate(${imageData.transform.rotation}deg) scale(${imageData.transform.zoom})`;

                if (this.syncEnabled) {
                    this.applySyncedZoom(imageData.transform.zoom);
                }
            });

            imageContainer.appendChild(img);

            // En-tête avec titre et bouton supprimer
            const header = document.createElement('div');
            header.style.cssText = `
                display: flex;
                justify-content: space-between;
                align-items: center;
                margin-bottom: 0.5rem;
            `;

            const title = document.createElement('div');
            title.textContent = imageData.fileName;
            title.style.cssText = 'color: white; font-weight: bold; font-size: 0.9rem; flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;';

            const removeBtn = document.createElement('button');
            removeBtn.innerHTML = '✕';
            removeBtn.style.cssText = `
                background: #e74c3c;
                color: white;
                border: none;
                border-radius: 50%;
                width: 24px;
                height: 24px;
                cursor: pointer;
                font-size: 14px;
                line-height: 1;
            `;
            removeBtn.onclick = () => this.removeFromMultiView(index);

            header.appendChild(title);
            header.appendChild(removeBtn);

            // Mini contrôles pour cette image
            const controls = document.createElement('div');
            controls.style.cssText = `
                margin-top: 0.5rem;
                display: flex;
                gap: 0.25rem;
                flex-wrap: wrap;
            `;

            const btnStyle = `
                padding: 0.25rem 0.5rem;
                font-size: 0.75rem;
                background: #16a085;
                color: white;
                border: none;
                border-radius: 4px;
                cursor: pointer;
            `;

            const zoomInBtn = document.createElement('button');
            zoomInBtn.textContent = '+';
            zoomInBtn.style.cssText = btnStyle;
            zoomInBtn.onclick = () => {
                imageData.transform.zoom = Math.min(5, imageData.transform.zoom + 0.2);
                img.style.transform = `rotate(${imageData.transform.rotation}deg) scale(${imageData.transform.zoom})`;
                if (this.syncEnabled) this.applySyncedZoom(imageData.transform.zoom);
            };

            const zoomOutBtn = document.createElement('button');
            zoomOutBtn.textContent = '-';
            zoomOutBtn.style.cssText = btnStyle;
            zoomOutBtn.onclick = () => {
                imageData.transform.zoom = Math.max(0.1, imageData.transform.zoom - 0.2);
                img.style.transform = `rotate(${imageData.transform.rotation}deg) scale(${imageData.transform.zoom})`;
                if (this.syncEnabled) this.applySyncedZoom(imageData.transform.zoom);
            };

            const rotateBtn = document.createElement('button');
            rotateBtn.textContent = '↻';
            rotateBtn.style.cssText = btnStyle;
            rotateBtn.onclick = () => {
                imageData.transform.rotation = (imageData.transform.rotation + 90) % 360;
                img.style.transform = `rotate(${imageData.transform.rotation}deg) scale(${imageData.transform.zoom})`;
            };

            const resetBtn = document.createElement('button');
            resetBtn.textContent = '⟲';
            resetBtn.style.cssText = btnStyle;
            resetBtn.onclick = () => {
                imageData.transform = { zoom: 1, rotation: 0, brightness: 100, contrast: 100, posX: 0, posY: 0 };
                img.style.transform = 'rotate(0deg) scale(1)';
                img.style.filter = 'brightness(100%) contrast(100%)';
            };

            controls.appendChild(zoomInBtn);
            controls.appendChild(zoomOutBtn);
            controls.appendChild(rotateBtn);
            controls.appendChild(resetBtn);

            // Métadonnées
            const metadata = document.createElement('div');
            metadata.style.cssText = 'margin-top: 0.5rem; color: #a0aec0; font-size: 0.75rem;';
            metadata.innerHTML = `
                Type: ${imageData.fileType || 'N/A'}<br>
                ${imageData.metadata.modality ? `Modalité: ${imageData.metadata.modality}<br>` : ''}
                ${imageData.metadata.bodyPart ? `Partie: ${imageData.metadata.bodyPart}` : ''}
            `;

            card.appendChild(header);
            card.appendChild(imageContainer);
            card.appendChild(controls);
            card.appendChild(metadata);
            grid.appendChild(card);
        });
    }

    removeFromMultiView(index) {
        this.multiViewImages.splice(index, 1);
        this.refreshMultiViewGrid();
    }

    addToComparison() {
        // Ajouter l'image actuelle à la comparaison et activer vue multi
        if (!this.isMultiViewMode) {
            this.toggleMultiView();
        } else {
            this.addCurrentImageToMultiView();
        }
    }

    addImageToView() {
        // Déclencher l'upload de fichier pour ajouter une nouvelle image
        const fileInput = document.getElementById('fileInput');
        if (fileInput) {
            fileInput.click();
        }
    }

    clearMultiView() {
        if (confirm('Êtes-vous sûr de vouloir effacer toutes les images de la vue multi ?')) {
            this.multiViewImages = [];
            this.refreshMultiViewGrid();
        }
    }

    syncViews(event) {
        this.syncEnabled = !this.syncEnabled;

        const btn = event.target;
        if (this.syncEnabled) {
            btn.style.background = '#e74c3c';
            btn.textContent = '🔄 Sync ON';
            this.showMessage('Synchronisation activée - Le zoom sera appliqué à toutes les images', 'success');
        } else {
            btn.style.background = '#16a085';
            btn.textContent = '🔄 Synchroniser';
            this.showMessage('Synchronisation désactivée', 'info');
        }
    }

    applySyncedZoom(zoom) {
        // Appliquer le même zoom à toutes les images
        this.multiViewImages.forEach(imageData => {
            imageData.transform.zoom = zoom;
        });
        this.refreshMultiViewGrid();
    }

    // ========== FONCTIONS POUR VUE MULTI SIGNAUX ==========

    toggleMultiSignal() {
        const singleView = document.getElementById('singleSignalView');
        const multiView = document.getElementById('multiSignalView');

        if (multiView && singleView) {
            this.isMultiSignalMode = !this.isMultiSignalMode;

            if (this.isMultiSignalMode) {
                // Activer vue multi
                singleView.style.display = 'none';
                multiView.style.display = 'flex';

                // Si la grille est vide, ajouter le signal actuel
                if (this.multiSignals.length === 0 && this.currentSignalData) {
                    this.addCurrentSignalToMultiView();
                } else {
                    this.refreshMultiSignalGrid();
                }
            } else {
                // Revenir à vue simple
                singleView.style.display = 'flex';
                multiView.style.display = 'none';
            }
        }
    }

    addCurrentSignalToMultiView() {
        if (!this.currentSignalData) {
            this.showMessage('Veuillez d\'abord charger un signal', 'warning');
            return;
        }

        // Vérifier si le signal n'est pas déjà dans la liste
        const exists = this.multiSignals.some(item =>
            item.fileName === this.currentSignalData.fileName
        );

        if (exists) {
            this.showMessage('Ce signal est déjà dans la vue multi', 'info');
            return;
        }

        // Stocker le signal
        this.multiSignals.push({
            fileName: this.currentSignalData.fileName,
            fileType: this.currentSignalData.fileType || 'Signal',
            canvasData: this.captureCanvasData(),
            metadata: { ...this.currentSignalData }
        });

        this.refreshMultiSignalGrid();
        this.showMessage(`Signal "${this.currentSignalData.fileName}" ajouté`, 'success');
    }

    captureCanvasData() {
        const canvas = document.getElementById('signalCanvas');
        if (canvas) {
            return canvas.toDataURL('image/png');
        }
        return null;
    }

    refreshMultiSignalGrid() {
        const grid = document.getElementById('multiSignalGrid');

        if (!grid) {
            return;
        }

        grid.innerHTML = '';

        this.multiSignals.forEach((signalData, index) => {
            const card = document.createElement('div');
            card.className = 'multi-signal-item';
            card.style.cssText = `
                border: 2px solid #3498db;
                border-radius: 8px;
                padding: 1rem;
                background: #2d3748;
                position: relative;
                min-width: 300px;
            `;

            // Créer le container du signal
            const signalContainer = document.createElement('div');
            signalContainer.style.cssText = `
                background: #1a202c;
                border-radius: 4px;
                padding: 0.5rem;
                min-height: 250px;
                display: flex;
                align-items: center;
                justify-content: center;
                position: relative;
                overflow: hidden;
            `;

            const img = document.createElement('img');
            img.src = signalData.canvasData;
            img.style.cssText = `
                max-width: 100%;
                max-height: 300px;
                object-fit: contain;
            `;

            signalContainer.appendChild(img);

            // En-tête avec titre et bouton supprimer
            const header = document.createElement('div');
            header.style.cssText = `
                display: flex;
                justify-content: space-between;
                align-items: center;
                margin-bottom: 0.5rem;
            `;

            const title = document.createElement('div');
            title.textContent = signalData.fileName;
            title.style.cssText = 'color: white; font-weight: bold; font-size: 0.9rem; flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;';

            const removeBtn = document.createElement('button');
            removeBtn.innerHTML = '✕';
            removeBtn.style.cssText = `
                background: #e74c3c;
                color: white;
                border: none;
                border-radius: 50%;
                width: 28px;
                height: 28px;
                cursor: pointer;
                font-size: 16px;
                display: flex;
                align-items: center;
                justify-content: center;
            `;
            removeBtn.onclick = () => this.removeSignalFromMultiView(index);

            header.appendChild(title);
            header.appendChild(removeBtn);

            // Métadonnées
            const metadata = document.createElement('div');
            metadata.style.cssText = 'color: #a0aec0; font-size: 0.8rem; margin-top: 0.5rem;';
            metadata.innerHTML = `
                <div>Type: ${signalData.fileType}</div>
            `;

            card.appendChild(header);
            card.appendChild(signalContainer);
            card.appendChild(metadata);

            grid.appendChild(card);
        });
    }

    removeSignalFromMultiView(index) {
        this.multiSignals.splice(index, 1);
        this.refreshMultiSignalGrid();
        this.showMessage('Signal supprimé', 'info');
    }

    clearMultiSignal() {
        this.multiSignals = [];
        this.refreshMultiSignalGrid();
        this.showMessage('Tous les signaux ont été effacés', 'info');
    }

    syncSignals(event) {
        this.signalSyncEnabled = !this.signalSyncEnabled;

        const btn = event.target;
        if (this.signalSyncEnabled) {
            btn.style.background = '#e74c3c';
            btn.textContent = '🔄 Sync ON';
            this.showMessage('Synchronisation des signaux activée', 'success');
        } else {
            btn.style.background = '#16a085';
            btn.textContent = '🔄 Synchroniser';
            this.showMessage('Synchronisation des signaux désactivée', 'info');
        }
    }

    // ========== FONCTIONS POUR SIGNAUX SIMPLES ==========

    updateScrollSpeed() {
        // Update scroll speed
    }

    updateAmplitude() {
        // Update amplitude
    }

    playPause() {
        // Play/Pause
    }

    resetSignal() {
        // Reset signal
    }

    searchText() {
        const searchInput = document.getElementById('searchInput');
        const textContent = document.getElementById('textContent');
        if (searchInput && textContent) {
            const searchTerm = searchInput.value;
            if (searchTerm) {
                const text = textContent.textContent;
                const regex = new RegExp('(' + searchTerm + ')', 'gi');
                const highlightedText = text.replace(regex, '<mark>$1</mark>');
                textContent.innerHTML = highlightedText;
            }
        }
    }

    exportText() {
        const textContent = document.getElementById('textContent');
        if (textContent) {
            const text = textContent.textContent;
            const blob = new Blob([text], { type: 'text/plain' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = 'document.txt';
            a.click();
            URL.revokeObjectURL(url);
        }
    }

    printText() {
        window.print();
    }

    showFileType(type) {
        this.showViewer(type);
    }
}

// Instance globale
let dataViewer;

// Fonctions globales appelées par les onclick du HTML
function zoomIn() {
    if (dataViewer) dataViewer.zoomIn();
}

function zoomOut() {
    if (dataViewer) dataViewer.zoomOut();
}

function resetZoom() {
    if (dataViewer) dataViewer.resetZoom();
}

function rotateLeft() {
    if (dataViewer) dataViewer.rotateLeft();
}

function rotateRight() {
    if (dataViewer) dataViewer.rotateRight();
}

function adjustBrightness(delta) {
    if (dataViewer) dataViewer.adjustBrightness(delta);
}

function adjustContrast(delta) {
    if (dataViewer) dataViewer.adjustContrast(delta);
}

function resetView() {
    if (dataViewer) dataViewer.resetView();
}

function toggleAnnotations() {
    if (dataViewer) dataViewer.toggleAnnotations();
}

function exportImage() {
    if (dataViewer) dataViewer.exportImage();
}

function toggleFullscreen() {
    if (dataViewer) dataViewer.toggleFullscreen();
}

function downloadData() {
    if (dataViewer) dataViewer.downloadData();
}

function toggleMultiView() {
    if (dataViewer) dataViewer.toggleMultiView();
}

function addToComparison() {
    if (dataViewer) dataViewer.addToComparison();
}

function addImageToView() {
    if (dataViewer) dataViewer.addCurrentImageToMultiView();
}

function clearMultiView() {
    if (dataViewer) dataViewer.clearMultiView();
}

function syncViews(event) {
    if (dataViewer) dataViewer.syncViews(event);
}

// Fonctions pour Vue Multi Signaux
function toggleMultiSignal() {
    if (dataViewer) dataViewer.toggleMultiSignal();
}

function addSignalToView() {
    if (dataViewer) dataViewer.addCurrentSignalToMultiView();
}

function clearMultiSignal() {
    if (dataViewer) dataViewer.clearMultiSignal();
}

function syncSignals(event) {
    if (dataViewer) dataViewer.syncSignals(event);
}

function updateScrollSpeed() {
    if (dataViewer) dataViewer.updateScrollSpeed();
}

function updateAmplitude() {
    if (dataViewer) dataViewer.updateAmplitude();
}

function playPause() {
    if (dataViewer) dataViewer.playPause();
}

function resetSignal() {
    if (dataViewer) dataViewer.resetSignal();
}

function searchText() {
    if (dataViewer) dataViewer.searchText();
}

function exportText() {
    if (dataViewer) dataViewer.exportText();
}

function printText() {
    if (dataViewer) dataViewer.printText();
}

function showFileType(type) {
    if (dataViewer) dataViewer.showFileType(type);
}

// Initialiser au chargement
document.addEventListener('DOMContentLoaded', () => {
    dataViewer = new DataViewer();
});
