document.addEventListener('DOMContentLoaded', function () {

    // Vérification de toutes les dépendances
    if (typeof cornerstone === 'undefined' ||
        typeof cornerstoneTools === 'undefined' ||
        typeof cornerstoneMath === 'undefined' ||
        typeof dicomParser === 'undefined' ||
        typeof cornerstoneWADOImageLoader === 'undefined' ||
        typeof Hammer === 'undefined') {
        alert('Erreur : Certaines bibliothèques nécessaires ne sont pas chargées.');
        return;
    }

    // Initialize Cornerstone and DICOM parser
    cornerstoneWADOImageLoader.external.cornerstone = cornerstone;
    cornerstoneWADOImageLoader.external.dicomParser = dicomParser;

    // Initialize cornerstoneTools
    cornerstoneTools.external.cornerstone = cornerstone;
    cornerstoneTools.external.Hammer = Hammer;
    cornerstoneTools.external.cornerstoneMath = cornerstoneMath;
    cornerstoneTools.init();

    const FILE_TYPES = {
        image: {
            label: 'Images Médicales',
            description: 'DICOM',
            accept: ['.dcm'],
            mimeTypes: ['application/dicom'],
            maxSize: 20 * 1024 * 1024,
            multiple: true,
            apiDescription: 'Prétraiter une image médicale (DICOM)'
        },
        signal: {
            label: 'Signaux',
            description: 'ECG/EEG CSV/TSV/TXT',
            accept: ['.hea', '.qrs', '.dat'],
            mimeTypes: ['text/plain', 'application/octet-stream', 'application/octet-stream'],
            maxSize: 20 * 1024 * 1024,
            multiple: true,
            apiDescription: 'Prétraiter un signal (ECG/EEG) CSV/TSV/TXT'
        },
        text: {
            label: 'fichiers Text',
            description: 'CSV/XLSX, DOCX, JSON, TXT',
            accept: ['.csv', '.xlsx', '.docx', '.txt', '.json'],
            mimeTypes: ['text/csv', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'text/plain', 'application/json'],
            maxSize: 20 * 1024 * 1024,
            multiple: true,
            apiDescription: 'Nettoyer/anonymiser un tableau (CSV/XLSX, DOCX, JSON, TXT)'
        },
        batch: {
            label: 'Lot de Données',
            description: 'ZIP',
            accept: ['.zip'],
            mimeTypes: ['application/zip', 'application/x-zip-compressed'],
            maxSize: 200 * 1024 * 1024,
            multiple: false,
            apiDescription: 'Traiter un ZIP de données mixtes et rendre un ZIP standardisé'
        }
    };

    // DOM Elements
    const uploadZone = document.getElementById('uploadZone');
    const fileInput = document.getElementById('fileInput');
    const filesPreview = document.getElementById('filesPreview');
    const progressContainer = document.getElementById('progressContainer');
    const progressFill = document.getElementById('progressFill');
    const progressPercentage = document.getElementById('progressPercentage');
    const progressStatus = document.getElementById('progressStatus');
    const uploadBtn = document.getElementById('uploadBtn');
    const cancelBtn = document.getElementById('cancelBtn');
    const clearFilesBtn = document.getElementById('clearFiles');
    const uploadTitle = document.getElementById('uploadTitle');
    const uploadFormats = document.getElementById('uploadFormats');
    const fileCount = document.getElementById('fileCount');
    const filesList = document.getElementById('filesList');
    const instructionFormats = document.getElementById('instructionFormats');
    const typeDescriptionElement = document.getElementById('typeDescription');
    const uploadBtnText = document.getElementById('uploadBtnText');
    
    // Nouveaux éléments pour l'anonymisation
    const anonymizationOptions = document.getElementById('anonymizationOptions');
    const configureMetadataBtn = document.getElementById('configureMetadataBtn');
    const metadataModal = document.getElementById('metadataModal');
    const cancelMetadataBtn = document.getElementById('cancelMetadataBtn');
    const saveMetadataBtn = document.getElementById('saveMetadataBtn');
    const selectAllRemovable = document.getElementById('selectAllRemovable');
    const selectedCount = document.getElementById('selectedCount');
    const metadataContent = document.getElementById('metadataContent');

    // Global Variables
    let currentType = 'image';
    let selectedFiles = [];
    let uploadInProgress = false;
    let abortController = new AbortController();
    let activeTools = [];
    let selectedMetadataTags = []; // Tags DICOM sélectionnés pour suppression
    let extractedMetadata = {}; // Métadonnées extraites des fichiers DICOM

    // Métadonnées protégées (ne peuvent pas être supprimées)
    const PROTECTED_TAGS = [
        [0x0010, 0x0010], // Patient Name
        [0x0010, 0x0020], // Patient ID
        [0x0010, 0x0030], // Patient Birth Date
        [0x0010, 0x0040], // Patient Sex
        [0x0010, 0x1000], // Other Patient IDs
        [0x0010, 0x1001], // Other Patient Names
        [0x0010, 0x2160], // Ethnic Group
        [0x0008, 0x0020], // Study Date
        [0x0008, 0x0030], // Study Time
        [0x0008, 0x0090], // Referring Physician's Name
        [0x0008, 0x1050], // Performing Physician's Name
        [0x0008, 0x1080]  // Admitting Diagnoses Description
    ];

    // --- Core Functions ---

    cornerstoneWADOImageLoader.configure({
        beforeSend: function(xhr) {
            // Add custom headers here if needed
        },
        useWebWorkers: true,
    });

    function initializeUpload() {
        initializeTypeSelector();
        initializeUploadZone();
        initializeMetadataModal();
        updateUploadInterface();
    }

    function initializeTypeSelector() {
        document.querySelectorAll('.btn-type').forEach(button => {
            button.addEventListener('click', () => {
                const newType = button.dataset.type;
                if (newType !== currentType && selectedFiles.length > 0) {
                    if (!confirm('Changer de type de traitement supprimera tous les fichiers actuellement sélectionnés.\nVoulez-vous continuer ?')) {
                        return;
                    }
                }
                document.querySelectorAll('.btn-type').forEach(btn => btn.classList.remove('active'));
                button.classList.add('active');
                currentType = newType;
                updateUploadInterface();
                clearSelectedFiles();
            });
        });
    }

    function initializeUploadZone() {
        ['dragover', 'dragleave'].forEach(eventName => {
            uploadZone.addEventListener(eventName, e => {
                e.preventDefault();
                e.stopPropagation();
                if (!uploadInProgress) {
                    uploadZone.classList.toggle('dragover', event.type === 'dragover');
                }
            });
        });

        uploadZone.addEventListener('drop', e => {
            e.preventDefault();
            e.stopPropagation();
            uploadZone.classList.remove('dragover');
            if (!uploadInProgress) {
                processFiles(Array.from(e.dataTransfer.files));
            }
        });

        uploadZone.addEventListener('click', () => {
            if (!uploadInProgress) {
                fileInput.click();
            }
        });

        fileInput.addEventListener('change', e => {
            processFiles(Array.from(e.target.files));
        });

        uploadBtn.addEventListener('click', startUpload);
        cancelBtn.addEventListener('click', cancelUpload);
        clearFilesBtn.addEventListener('click', clearSelectedFiles);
    }

    function initializeMetadataModal() {
        // Gérer les événements
        configureMetadataBtn.addEventListener('click', openMetadataModal);
        cancelMetadataBtn.addEventListener('click', closeMetadataModal);
        saveMetadataBtn.addEventListener('click', saveMetadataSelection);
        selectAllRemovable.addEventListener('change', toggleSelectAllRemovable);
        
        // Fermer la modale en cliquant à l'extérieur
        metadataModal.addEventListener('click', (e) => {
            if (e.target === metadataModal) {
                closeMetadataModal();
            }
        });
    }

    function isTagProtected(tag) {
        return PROTECTED_TAGS.some(protectedTag => 
            protectedTag[0] === tag[0] && protectedTag[1] === tag[1]
        );
    }

    function formatTag(tag) {
        return `(${tag[0].toString(16).toUpperCase().padStart(4, '0')},${tag[1].toString(16).toUpperCase().padStart(4, '0')})`;
    }

    async function openMetadataModal() {
        // Extraire les métadonnées des fichiers DICOM
        await extractDicomMetadata();
        
        // Afficher les métadonnées dans la modale
        displayMetadataInModal();
        
        // Mettre à jour l'affichage de la sélection
        updateMetadataSelectionDisplay();
        
        metadataModal.style.display = 'flex';
    }

    async function extractDicomMetadata() {
        extractedMetadata = {};
        
        for (let i = 0; i < selectedFiles.length; i++) {
            const file = selectedFiles[i];
            if (file.name.toLowerCase().endsWith('.dcm')) {
                try {
                    const metadata = await extractMetadataFromDicomFile(file);
                    extractedMetadata[file.name] = metadata;
                } catch (error) {
                    console.error(`Erreur lors de l'extraction des métadonnées pour ${file.name}:`, error);
                    extractedMetadata[file.name] = { error: error.message };
                }
            }
        }
    }

    function extractMetadataFromDicomFile(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            
            reader.onload = function(e) {
                try {
                    const arrayBuffer = e.target.result;
                    const byteArray = new Uint8Array(arrayBuffer);
                    const dataSet = dicomParser.parseDicom(byteArray);
                    
                    const metadata = {};
                    
                    // Extraire toutes les métadonnées DICOM disponibles
                    Object.keys(dataSet.elements).forEach(tagKey => {
                        const element = dataSet.elements[tagKey];
                        if (element && element.length > 0) {
                            try {
                                // Convertir la clé de tag en format standard
                                const tagStr = tagKey.substring(1); // Supprimer le 'x' du début
                                const group = parseInt(tagStr.substring(0, 4), 16);
                                const elementCode = parseInt(tagStr.substring(4, 8), 16);
                                const formattedTag = formatTag([group, elementCode]);
                                
                                // Obtenir la valeur
                                let value = '';
                                try {
                                    value = dataSet.string(element.tag);
                                } catch (err) {
                                    value = 'Non lisible';
                                }
                                
                                metadata[formattedTag] = {
                                    name: getTagName(formattedTag),
                                    value: value,
                                    tag: [group, elementCode]
                                };
                            } catch (err) {
                                // Ignorer les éléments problématiques
                                console.warn(`Impossible d'extraire le tag ${tagKey}:`, err);
                            }
                        }
                    });
                    
                    resolve(metadata);
                } catch (error) {
                    reject(error);
                }
            };
            
            reader.onerror = function() {
                reject(new Error('Erreur de lecture du fichier'));
            };
            
            reader.readAsArrayBuffer(file);
        });
    }

    function getTagName(tagStr) {
        // Mapping des tags DICOM courants vers leurs noms
        const tagNames = {
            '(0010,0010)': 'Nom du patient',
            '(0010,0020)': 'ID du patient',
            '(0010,0030)': 'Date de naissance du patient',
            '(0010,0040)': 'Sexe du patient',
            '(0008,0020)': 'Date de l\'étude',
            '(0008,0030)': 'Heure de l\'étude',
            '(0008,0060)': 'Modalité',
            '(0008,0070)': 'Fabricant',
            '(0008,0080)': 'Nom de l\'institution',
            '(0008,0090)': 'Nom du médecin référent',
            '(0008,1010)': 'Nom de la station',
            '(0008,1030)': 'Description de l\'étude',
            '(0008,103E)': 'Description de la série',
            '(0018,1000)': 'Numéro de série du dispositif',
            '(0018,1020)': 'Version du logiciel',
            '(0020,000D)': 'UID de l\'étude',
            '(0020,000E)': 'UID de la série',
            '(0020,0010)': 'ID de l\'étude',
            '(0020,0011)': 'Numéro de série',
            '(0020,0013)': 'Numéro d\'instance'
        };
        
        return tagNames[tagStr] || tagStr;
    }

    function displayMetadataInModal() {
        metadataContent.innerHTML = '';
        
        if (Object.keys(extractedMetadata).length === 0) {
            metadataContent.innerHTML = '<p style="text-align: center; color: #666;">Aucune métadonnée DICOM trouvée dans les fichiers sélectionnés.</p>';
            return;
        }
        
        // Regrouper les métadonnées par fichier
        Object.keys(extractedMetadata).forEach(filename => {
            const fileMetadata = extractedMetadata[filename];
            
            if (fileMetadata.error) {
                const errorSection = document.createElement('div');
                errorSection.className = 'metadata-section';
                errorSection.innerHTML = `
                    <h3>${filename}</h3>
                    <p style="color: #ff6b6b;">Erreur: ${fileMetadata.error}</p>
                `;
                metadataContent.appendChild(errorSection);
                return;
            }
            
            const fileSection = document.createElement('div');
            fileSection.className = 'metadata-section';
            
            const header = document.createElement('h3');
            header.textContent = `${filename} (${Object.keys(fileMetadata).length} métadonnées)`;
            fileSection.appendChild(header);
            
            const grid = document.createElement('div');
            grid.className = 'metadata-grid';
            
            // Trier les métadonnées par tag
            const sortedTags = Object.keys(fileMetadata).sort();
            
            sortedTags.forEach(tagStr => {
                const metadata = fileMetadata[tagStr];
                const isProtected = isTagProtected(metadata.tag);
                const checkboxId = `tag_${metadata.tag[0].toString(16)}_${metadata.tag[1].toString(16)}_${filename.replace(/[^a-zA-Z0-9]/g, '_')}`;
                
                const metadataItem = document.createElement('div');
                metadataItem.className = `metadata-item ${isProtected ? 'protected' : ''}`;
                
                metadataItem.innerHTML = `
                    ${!isProtected ? `<input type="checkbox" id="${checkboxId}" value="${metadata.tag[0]},${metadata.tag[1]}">` : ''}
                    <label for="${checkboxId}" ${isProtected ? 'style="cursor: not-allowed;"' : ''}>
                        <strong>${metadata.name}</strong>
                        <div class="metadata-value">${metadata.value || 'Vide'}</div>
                    </label>
                    <span class="tag-identifier">${tagStr}</span>
                    ${isProtected ? '<span class="protected-badge">Protégé</span>' : ''}
                `;
                
                grid.appendChild(metadataItem);
            });
            
            fileSection.appendChild(grid);
            metadataContent.appendChild(fileSection);
        });
        
        // Écouter les changements de cases à cocher
        metadataModal.addEventListener('change', updateMetadataSelectionDisplay);
    }

    function closeMetadataModal() {
        metadataModal.style.display = 'none';
    }

    function saveMetadataSelection() {
        // Récupérer toutes les cases à cocher sélectionnées
        const checkboxes = metadataModal.querySelectorAll('input[type="checkbox"]:checked');
        selectedMetadataTags = Array.from(checkboxes).map(checkbox => {
            const [group, element] = checkbox.value.split(',').map(Number);
            return [group, element];
        });
        
        showNotification(`Sélection sauvegardée: ${selectedMetadataTags.length} métadonnées seront supprimées`, 'success');
        closeMetadataModal();
    }

    function toggleSelectAllRemovable() {
        const checkboxes = metadataModal.querySelectorAll('input[type="checkbox"]:not(:disabled)');
        checkboxes.forEach(checkbox => {
            checkbox.checked = selectAllRemovable.checked;
        });
        updateMetadataSelectionDisplay();
    }

    function updateMetadataSelectionDisplay() {
        const selected = metadataModal.querySelectorAll('input[type="checkbox"]:checked').length;
        selectedCount.textContent = `${selected} métadonnées sélectionnées`;
        
        // Mettre à jour la case "Tout sélectionner"
        const totalRemovable = metadataModal.querySelectorAll('input[type="checkbox"]:not(:disabled)').length;
        const allChecked = selected === totalRemovable;
        selectAllRemovable.checked = allChecked;
        selectAllRemovable.indeterminate = selected > 0 && selected < totalRemovable;
    }

    function updateUploadInterface() {
        const config = FILE_TYPES[currentType];
        fileInput.accept = config.accept.join(',');
        fileInput.multiple = config.multiple;
        updateFormatsDisplay(config);
        updateTextContent(config);
        updateUploadButtonState();
        
        // Afficher/masquer le bouton d'anonymisation uniquement pour les DICOM avec des fichiers sélectionnés
        const hasDicomFiles = selectedFiles.some(file => file.name.toLowerCase().endsWith('.dcm'));
        if (currentType === 'image' && hasDicomFiles) {
            anonymizationOptions.style.display = 'block';
        } else {
            anonymizationOptions.style.display = 'none';
            selectedMetadataTags = []; // Réinitialiser la sélection
        }
    }

    function updateFormatsDisplay(config) {
        uploadFormats.innerHTML = config.accept.map((format, index) =>
            `<span class="format-tag" style="animation-delay: ${index * 0.1}s;">${format.replace('.', '').toUpperCase()}</span>`
        ).join('');
    }

    function updateTextContent(config) {
        const isMultiple = config.multiple;
        uploadTitle.textContent = `Glissez-déposez vos ${isMultiple ? 'fichiers' : 'fichier'} ${config.label.toLowerCase()} ici`;
        uploadBtnText.textContent = `Analyser le${isMultiple ? 's' : ''} fichier${isMultiple ? 's' : ''}`;
        instructionFormats.textContent = config.apiDescription;
        if (typeDescriptionElement) {
            typeDescriptionElement.textContent = config.apiDescription;
        }
    }

    function processFiles(files) {
        if (uploadInProgress) return;

        const config = FILE_TYPES[currentType];
        const newValidFiles = [];
        const newInvalidFiles = [];

        for (const file of files) {
            const validation = validateFile(file, config);
            if (validation.isValid) {
                newValidFiles.push(file);
            } else {
                newInvalidFiles.push({ file, reason: validation.reason });
            }
        }

        if (newInvalidFiles.length > 0) {
            showFileValidationErrors(newInvalidFiles);
        }

        if (newValidFiles.length === 0) return;

        if (!config.multiple) {
            selectedFiles = newValidFiles.slice(0, 1);
        } else {
            selectedFiles = [...selectedFiles, ...newValidFiles];
        }

        showFilesPreview();
        updateUploadInterface();
        uploadZone.classList.add('has-files');
    }

    function validateFile(file, config) {
        const fileExtension = '.' + file.name.split('.').pop().toLowerCase();
        if (!config.accept.includes(fileExtension)) {
            return { isValid: false, reason: `Extension non supportée.` };
        }
        if (file.size > config.maxSize) {
            return { isValid: false, reason: `Fichier trop volumineux. Taille max: ${formatFileSize(config.maxSize)}` };
        }
        if (selectedFiles.some(f => f.name === file.name && f.size === file.size)) {
            return { isValid: false, reason: `Le fichier "${file.name}" est déjà sélectionné.` };
        }
        return { isValid: true };
    }

    function showFileValidationErrors(invalidFiles) {
        const errorMessages = invalidFiles.map(item => `• ${item.file.name}: ${item.reason}`).join('\n');
        showNotification(`Certains fichiers n'ont pas pu être ajoutés:\n\n${errorMessages}`, 'error');
    }
    
    function showFilesPreview() {
        fileCount.textContent = selectedFiles.length;
        filesList.innerHTML = selectedFiles.map((file, index) => {
            const fileExtension = file.name.split('.').pop().toLowerCase();
            const iconSVG = getFileIcon(fileExtension);
            // Ajouter le bouton de prévisualisation uniquement pour les DICOM
            const previewBtn = fileExtension === 'dcm'
                ? `<button class="file-preview-btn" onclick="previewDicomFile(${index})" title="Prévisualiser ce DICOM">👁️</button>`
                : '';
            return `
                <div class="file-item">
                    ${iconSVG}
                    <div class="file-details">
                        <div class="file-name" title="${file.name}">${file.name}</div>
                        <div class="file-meta">${formatFileSize(file.size)}</div>
                    </div>
                    ${previewBtn}
                    <button class="file-remove" onclick="removeFile(${index})" title="Supprimer ce fichier">×</button>
                </div>
            `;
        }).join('');
        filesPreview.style.display = 'block';
        filesPreview.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }

    function updateProgressBar(loaded, total) {
        const percentage = Math.round((loaded / total) * 100);
        
        if (progressFill) {
            progressFill.style.width = `${percentage}%`;
            // Remove any processing animation class
            progressFill.classList.remove('processing-animation');
        }
        
        if (progressPercentage) {
            progressPercentage.textContent = `${percentage}%`;
        }
        
        // Update status based on progress
        if (progressStatus) {
            if (percentage < 25) {
                progressStatus.textContent = 'Préparation des fichiers...';
            } else if (percentage < 50) {
                progressStatus.textContent = 'Téléversement en cours...';
            } else if (percentage < 75) {
                progressStatus.textContent = 'Traitement des données...';
            } else if (percentage < 100) {
                progressStatus.textContent = 'Finalisation...';
            } else {
                progressStatus.textContent = 'Traitement terminé!';
            }
        }
    }

    function startServerProcessingAnimation() {
        // Add pulsing animation to progress bar
        if (progressFill) {
            progressFill.classList.add('processing-animation');
        }
        
        // Add pulse animation to the progress container
        if (progressContainer) {
            progressContainer.classList.add('server-processing');
        }
        
        // Animate the status text with dots
        let dotCount = 0;
        const baseText = 'Fichiers téléversés, traitement en cours sur le serveur';
        
        const animateStatus = () => {
            if (!uploadInProgress || !progressStatus) return;
            
            dotCount = (dotCount + 1) % 4;
            const dots = '.'.repeat(dotCount);
            progressStatus.textContent = baseText + dots;
            
            setTimeout(animateStatus, 500);
        };
        
        animateStatus();
    }

    function startUpload() {
        if (selectedFiles.length === 0 || uploadInProgress) return;

        uploadInProgress = true;
        abortController = new AbortController();
        const signal = abortController.signal;

        uploadBtn.style.display = 'none';
        cancelBtn.style.display = 'inline-block';
        progressContainer.style.display = 'block';
        uploadZone.classList.add('processing');

        // Reset progress
        updateProgressBar(0, 100);

        const formData = new FormData();
        formData.append('type', currentType);
        
        // Ajouter les métadonnées sélectionnées pour suppression
        if (currentType === 'image' && selectedMetadataTags.length > 0) {
            selectedMetadataTags.forEach(tag => {
                formData.append('metadata_to_remove', `${tag[0]},${tag[1]}`);
            });
        }
        
        selectedFiles.forEach(file => formData.append('files', file));

        // Create XMLHttpRequest for progress tracking
        const xhr = new XMLHttpRequest();
        
        // Track upload progress - this is the real upload progress
        xhr.upload.addEventListener('progress', (e) => {
            if (e.lengthComputable) {
                const percentage = Math.round((e.loaded / e.total) * 100);
                updateProgressBar(e.loaded, e.total);
                console.log(`Upload progress: ${percentage}% (${e.loaded}/${e.total} bytes)`);
            }
        });

        // Track download progress (server response)
        xhr.addEventListener('progress', (e) => {
            if (e.lengthComputable) {
                // This fires when receiving the response from server
                console.log(`Download progress: ${e.loaded}/${e.total} bytes`);
            }
        });

        // Handle load start
        xhr.upload.addEventListener('loadstart', () => {
            console.log('Upload started');
            updateProgressBar(0, 100);
        });

        // Handle upload complete (not the same as request complete)
        xhr.upload.addEventListener('load', () => {
            console.log('Upload completed, waiting for server response...');
            startServerProcessingAnimation();
        });

        // Handle abort
        signal.addEventListener('abort', () => {
            xhr.abort();
        });

        // ==> Add this line before xhr.send()
        xhr.responseType = 'blob'; // Crucial for handling file downloads

        xhr.onreadystatechange = function() {
            if (xhr.readyState === XMLHttpRequest.DONE) {
                if (xhr.status >= 200 && xhr.status < 300) {
                    const contentType = xhr.getResponseHeader('Content-Type');

                    // Check if the response is a zip file
                    if (contentType && contentType.includes('application/zip')) {
                        // xhr.response is now already a Blob because we set xhr.responseType = 'blob'
                        const blob = xhr.response;
                        let filename = 'processed_medical_images.zip'; // Default filename

                        // Try to get filename from Content-Disposition header
                        const disposition = xhr.getResponseHeader('Content-Disposition');
                        if (disposition && disposition.includes('filename=')) {
                            filename = disposition.split('filename=')[1].replace(/"/g, '');
                        }

                        // Create a temporary link to trigger the download
                        const url = window.URL.createObjectURL(blob);
                        const a = document.createElement('a');
                        a.style.display = 'none';
                        a.href = url;
                        a.download = filename;
                        document.body.appendChild(a);
                        a.click();

                        // Clean up the temporary URL and link
                        window.URL.revokeObjectURL(url);
                        a.remove();

                        completeUpload();

                    } else {
                        // The response is not a zip file, handle as JSON or text
                        // Since responseType is 'blob', we need to read it as text
                        const reader = new FileReader();
                        reader.onload = function() {
                            try {
                                const response = JSON.parse(reader.result);
                                if (response.error) {
                                    throw new Error(response.error);
                                }
                                completeUpload();
                            } catch (e) {
                                // Not a valid JSON, but the request was successful
                                completeUpload();
                            }
                        };
                        reader.onerror = function() {
                            showNotification('Failed to read the server response.', 'error');
                            resetUpload();
                        };
                        reader.readAsText(xhr.response); // Read the blob as text
                    }
                } else {
                    // Handle error response
                    // The error response is also a blob, so we must read it as text
                    const reader = new FileReader();
                    reader.onload = function() {
                        try {
                            const errorResponse = JSON.parse(reader.result);
                            throw new Error(errorResponse.detail || 'Server Error');
                        } catch (e) {
                            showNotification(`HTTP Error ${xhr.status}: ${xhr.statusText}`, 'error');
                            resetUpload();
                        }
                    };
                    reader.onerror = function() {
                        showNotification(`HTTP Error ${xhr.status}: ${xhr.statusText}`, 'error');
                        resetUpload();
                    };
                    reader.readAsText(xhr.response);
                }
            }
        };

        xhr.onerror = function() {
            if (!signal.aborted) {
                showNotification('Erreur de connexion au serveur', 'error');
                resetUpload();
            }
        };

        xhr.onabort = function() {
            showNotification('Téléversement annulé.', 'info');
            resetUpload();
        };

        // Don't set responseType to 'blob' initially - this prevents progress events
        // We'll handle the response type dynamically based on content
        xhr.open('POST', '/upload/');
        xhr.setRequestHeader('X-CSRFToken', getCookie('csrftoken'));
        
        // Start upload
        console.log('Starting upload...');
        xhr.send(formData);
    }

    function cancelUpload() {
        if (uploadInProgress) {
            abortController.abort();
        }
    }

    function completeUpload() {
        const config = FILE_TYPES[currentType];
        uploadZone.classList.remove('processing');
        uploadZone.classList.add('upload-success');
        const fileText = selectedFiles.length > 1 ? 'fichiers' : 'fichier';
        showNotification(`${selectedFiles.length} ${fileText} ${config.label.toLowerCase()} traité${selectedFiles.length > 1 ? 's' : ''} avec succès!`, 'success');
        
        // Set progress to 100% if not already
        updateProgressBar(100, 100);
        
        // Réinitialiser après un court délai pour que l'utilisateur voie le succès
        setTimeout(() => {
            clearSelectedFiles();
            resetUpload();
        }, 3000);
    }

    function resetUpload() {
        uploadInProgress = false;
        uploadBtn.style.display = 'inline-block';
        cancelBtn.style.display = 'none';
        progressContainer.style.display = 'none';
        uploadZone.classList.remove('processing', 'upload-success');
        
        // Reset progress bar and remove animations
        if (progressFill) {
            progressFill.style.width = '0%';
            progressFill.classList.remove('processing-animation');
        }
        if (progressPercentage) progressPercentage.textContent = '0%';
        if (progressStatus) progressStatus.textContent = 'Préparation des fichiers...';
        if (progressContainer) progressContainer.classList.remove('server-processing');
        
        updateUploadInterface();
    }
    
    // --- Utility Functions ---

    window.removeFile = function (index) {
        selectedFiles.splice(index, 1);
        if (selectedFiles.length === 0) {
            clearSelectedFiles();
        } else {
            showFilesPreview();
            updateUploadInterface();
        }
    };
    
    function clearSelectedFiles() {
        selectedFiles = [];
        fileInput.value = '';
        filesPreview.style.display = 'none';
        uploadBtn.disabled = true;
        uploadZone.classList.remove('has-files', 'upload-success');
        extractedMetadata = {};
        selectedMetadataTags = [];
        updateUploadInterface();
    }

    function updateUploadButtonState() {
        uploadBtn.disabled = selectedFiles.length === 0;
    }

    function formatFileSize(bytes) {
        if (bytes === 0) return '0 Bytes';
        const k = 1024;
        const sizes = ['Bytes', 'KB', 'MB', 'GB'];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
    }

    function getFileIcon(extension) {
        const icons = {
            dcm: '<svg class="file-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"></path><polyline points="14 2 14 8 20 8"></polyline><rect x="8" y="12" width="8" height="6" rx="1"></rect><path d="M12 12v6"></path></svg>',
            csv: '<svg class="file-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line></svg>',
            xlsx: '<svg class="file-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line></svg>',
            zip: '<svg class="file-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 22h2a2 2 0 0 0 2-2V7.5L14.5 2H6a2 2 0 0 0-2 2v3"></path><polyline points="14 2 14 8 20 8"></polyline><path d="M10 20v-1a2 2 0 0 1 2-2h2"></path></svg>',
            txt: '<svg class="file-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line></svg>',
            ecg: '<svg class="file-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12h4l3-9 4 18 3-9h4"></path></svg>',
            eeg: '<svg class="file-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12h4l3-9 4 18 3-9h4"></path></svg>'
        };
        return icons[extension] || '<svg class="file-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"></path><polyline points="14 2 14 8 20 8"></polyline></svg>';
    }

    function getCookie(name) {
        let cookieValue = null;
        if (document.cookie && document.cookie !== '') {
            const cookies = document.cookie.split(';');
            for (let i = 0; i < cookies.length; i++) {
                const cookie = cookies[i].trim();
                if (cookie.substring(0, name.length + 1) === (name + '=')) {
                    cookieValue = decodeURIComponent(cookie.substring(name.length + 1));
                    break;
                }
            }
        }
        return cookieValue;
    }

    function showNotification(message, type = 'info') {
        const notification = document.createElement('div');
        notification.className = `notification ${type}`;
        notification.textContent = message;
        document.body.appendChild(notification);
        setTimeout(() => {
            notification.classList.add('show');
            setTimeout(() => {
                notification.classList.remove('show');
                setTimeout(() => notification.remove(), 300);
            }, 5000);
        }, 10);
    }

    // --- DICOM Preview Specific --- 

    window.previewDicomFile = function (index) {
        const file = selectedFiles[index];
        const modal = document.getElementById('dicomPreviewModal');
        const container = document.getElementById('dicomImageContainer');
        const info = document.getElementById('dicomInfo');

        modal.style.display = 'flex';
        container.innerHTML = '<div style="color:#fff; text-align:center; padding-top: 220px;">Chargement de l\'aperçu...</div>';
        info.textContent = '';

        // Enable the element for Cornerstone
        const element = document.getElementById('dicomImageContainer');
        cornerstone.enable(element);

        // Add Cornerstone Tools
        cornerstoneTools.addTool(cornerstoneTools.ZoomTool);
        cornerstoneTools.addTool(cornerstoneTools.WwwcTool);
        
        // Set tools active
        cornerstoneTools.setToolActive('Zoom', { mouseButtonMask: 1 }); // Left click zoom
        cornerstoneTools.setToolActive('Wwwc', { mouseButtonMask: 2 }); // Right click contrast
        
        // Store active tools for cleanup
        activeTools = ['Zoom', 'Wwwc'];

        // Create imageId from the file
        const imageId = cornerstoneWADOImageLoader.wadouri.fileManager.add(file);

        // Load and display the image
        cornerstone.loadImage(imageId).then(function(image) {
            // Display the image
            const viewport = cornerstone.getDefaultViewportForImage(element, image);
            cornerstone.displayImage(element, image, viewport);
            
            // *** CORRECTION POUR LE CENTRAGE ***
            // Ajuste l'image pour qu'elle soit centrée et remplisse le conteneur
            cornerstone.fitToWindow(element);
            
            // Extract metadata for display
            const reader = new FileReader();
            reader.onload = function(e) {
                try {
                    const arrayBuffer = e.target.result;
                    const byteArray = new Uint8Array(arrayBuffer);
                    const dataSet = dicomParser.parseDicom(byteArray);
                    
                    const patientName = dataSet.string('x00100010') || 'N/A';
                    const studyDate = dataSet.string('x00080020') || 'N/A';
                    const modality = dataSet.string('x00080060') || 'N/A';
                    const studyDescription = dataSet.string('x00081030') || 'N/A';
                    
                    let formattedDate = studyDate;
                    if (studyDate && studyDate !== 'N/A' && studyDate.length === 8) {
                        formattedDate = `${studyDate.substr(0,4)}-${studyDate.substr(4,2)}-${studyDate.substr(6,2)}`;
                    }
                    
                    info.innerHTML = `
                        <strong>Patient:</strong> ${patientName}<br>
                        <strong>Date:</strong> ${formattedDate}<br>
                        <strong>Modalité:</strong> ${modality}<br>
                        <strong>Description:</strong> ${studyDescription}
                    `;
                } catch (err) {
                    console.error('Error parsing DICOM metadata:', err);
                    info.textContent = 'Métadonnées DICOM non disponibles';
                }
            };
            reader.readAsArrayBuffer(file);
            
        }).catch(function(err) {
            console.error('Error loading DICOM image:', err);
            container.innerHTML = `
                <div style="color:#ff6b6b; text-align:center; padding: 20px;">
                    <p>Erreur lors du chargement de l'image DICOM</p>
                    <p style="font-size: 0.9em; margin-top: 10px;">${err.message || 'Fichier DICOM invalide ou corrompu'}</p>
                </div>
            `;
        });
    };

    // Update the close modal function
    document.getElementById('closeDicomPreview').onclick = function() {
        const element = document.getElementById('dicomImageContainer');
        
        if (element) {
            // Disable all active tools
            activeTools.forEach(toolName => {
                try {
                    cornerstoneTools.setToolDisabled(toolName);
                } catch(e) {
                    // Ignore errors if tool wasn't active
                }
            });
            
            activeTools = [];
            
            try {
                cornerstone.disable(element);
            } catch(e) {
                console.warn('Cornerstone element could not be disabled, might be already inactive.');
            }
        }
        
        document.getElementById('dicomPreviewModal').style.display = 'none';
    };
    
    // Initialize
    initializeUpload();
});