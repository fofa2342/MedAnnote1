document.addEventListener('DOMContentLoaded', function() {
    // Éléments DOM
    const searchInput = document.getElementById('searchInput');
    const dateFilter = document.getElementById('dateFilter');
    const typeFilter = document.getElementById('typeFilter');
    const analysisFilter = document.getElementById('analysisFilter');
    const sortBy = document.getElementById('sortBy');
    const viewBtns = document.querySelectorAll('.view-btn');
    const gridView = document.getElementById('gridView');
    const listView = document.getElementById('listView');
    const resultsCount = document.getElementById('resultsCount');
    const emptyState = document.getElementById('emptyState');
    const pagination = document.getElementById('pagination');
    const prevPageBtn = document.getElementById('prevPage');
    const nextPageBtn = document.getElementById('nextPage');
    const pageInfo = document.getElementById('pageInfo');
    const bulkModal = document.getElementById('bulkModal');
    const closeBulkModal = document.getElementById('closeBulkModal');

    // Variables globales
    let currentView = 'grid';
    let currentPage = 1;
    let itemsPerPage = 12;
    let allAnalyses = [];
    let filteredAnalyses = [];
    let selectedAnalyses = [];

    // Data from server (injected in template)
    function parseServerAnalyses() {
        try {
            console.log('Parsing server analyses, window.__ANALYSES__:', window.__ANALYSES__);
            const raw = (window.__ANALYSES__ || []);
            console.log('Raw analyses data:', raw);
            return (raw || []).map((a, idx) => ({
                id: a.id || (idx + 1),
                fileName: a.fileName || 'result.zip',
                fileSize: a.fileSize || '',
                date: a.date ? new Date(a.date) : new Date(),
                result: a.result || 'Traitement terminé',
                resultType: a.resultType || 'normal',
                thumbnail: a.thumbnail || 'https://via.placeholder.com/200x200/e2e8f0/64748b?text=ZIP',
                download_url: a.download_url || null,
                fileType: a.fileType || 'unknown',
                analysisType: a.analysisType || 'unknown'
            }));
        } catch (e) {
            console.error('Error parsing server analyses:', e);
            return [];
        }
    }

    // Helper functions for labels
    function getFileTypeLabel(fileType) {
        const labels = {
            'image': 'Image',
            'signal': 'Signal',
            'text': 'Texte',
            'batch': 'ZIP',
            'legacy': 'Ancien',
            'unknown': 'Inconnu'
        };
        return labels[fileType] || fileType || 'Inconnu';
    }

    function getAnalysisTypeLabel(analysisType) {
        const labels = {
            'irm': 'IRM',
            'scanner': 'Scanner CT',
            'radiographie': 'Radiographie',
            'echographie': 'Échographie',
            'mammographie': 'Mammographie',
            'angiographie': 'Angiographie',
            'fluoroscopie': 'Fluoroscopie',
            'medecine_nucleaire': 'Médecine Nucléaire',
            'pet_scan': 'PET Scan',
            'radiotherapie': 'Radiothérapie',
            'cardio': 'Cardiologie',
            'thorax': 'Thorax',
            'abdomen': 'Abdomen',
            'pelvis': 'Pelvis',
            'cerebral': 'Cérébral',
            'rachis': 'Rachis',
            'articulation': 'Articulation',
            'ecg': 'ECG',
            'eeg': 'EEG',
            'dicom': 'DICOM',
            'legacy': 'Ancien',
            'unknown': 'Inconnu'
        };
        return labels[analysisType] || analysisType || 'Inconnu';
    }

    // Initialisation
    initializeHistory();

    function initializeHistory() {
        console.log('Initializing history...');
        console.log('DOM elements check:');
        console.log('- gridView:', gridView);
        console.log('- listView:', listView);
        console.log('- emptyState:', emptyState);
        console.log('- resultsCount:', resultsCount);
        
        allAnalyses = parseServerAnalyses();
        filteredAnalyses = [...allAnalyses];
        
        console.log('All analyses loaded:', allAnalyses.length);
        console.log('First few analyses:', allAnalyses.slice(0, 3));

        // Événements
        setupEventListeners();

        // Charger les données initiales
        updateStats();
        renderAnalyses();
        updatePagination();

        // Animer les statistiques
        animateStats();
    }

    function setupEventListeners() {
        // Recherche et filtres
        searchInput.addEventListener('input', debounce(applyFilters, 300));
        dateFilter.addEventListener('change', applyFilters);
        typeFilter.addEventListener('change', applyFilters);
        analysisFilter.addEventListener('change', applyFilters);
        sortBy.addEventListener('change', applySorting);

        // Vues
        viewBtns.forEach(btn => {
            btn.addEventListener('click', () => switchView(btn.dataset.view));
        });

        // Pagination
        prevPageBtn.addEventListener('click', () => changePage(currentPage - 1));
        nextPageBtn.addEventListener('click', () => changePage(currentPage + 1));

        // Modal
        closeBulkModal.addEventListener('click', closeBulkModalHandler);
        document.getElementById('bulkDownload').addEventListener('click', bulkDownload);
        document.getElementById('bulkDelete').addEventListener('click', bulkDelete);

        // Fermer modal en cliquant à l'extérieur
        bulkModal.addEventListener('click', (e) => {
            if (e.target === bulkModal) {
                closeBulkModalHandler();
            }
        });
    }

    function applyFilters() {
        console.log('Applying filters...');
        const searchTerm = searchInput.value.toLowerCase();
        const dateFilterValue = dateFilter.value;
        const typeFilterValue = typeFilter.value;
        const analysisFilterValue = analysisFilter.value;

        // Use requestAnimationFrame to prevent UI freezing
        requestAnimationFrame(() => {
            filteredAnalyses = allAnalyses.filter(analysis => {
                // Enhanced search - search in multiple fields
                const matchesSearch = !searchTerm ||
                    analysis.fileName.toLowerCase().includes(searchTerm) ||
                    analysis.result.toLowerCase().includes(searchTerm) ||
                    (analysis.fileType && analysis.fileType.toLowerCase().includes(searchTerm)) ||
                    (analysis.analysisType && analysis.analysisType.toLowerCase().includes(searchTerm)) ||
                    (analysis.modality && analysis.modality.toLowerCase().includes(searchTerm)) ||
                    (analysis.bodyPart && analysis.bodyPart.toLowerCase().includes(searchTerm));

                // Filtre de date
                let matchesDate = true;
                if (dateFilterValue) {
                    const now = new Date();
                    const analysisDate = analysis.date;

                    switch (dateFilterValue) {
                        case 'today':
                            matchesDate = analysisDate.toDateString() === now.toDateString();
                            break;
                        case 'week':
                            const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
                            matchesDate = analysisDate >= weekAgo;
                            break;
                        case 'month':
                            const monthAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
                            matchesDate = analysisDate >= monthAgo;
                            break;
                        case 'year':
                            const yearAgo = new Date(now.getTime() - 365 * 24 * 60 * 60 * 1000);
                            matchesDate = analysisDate >= yearAgo;
                            break;
                    }
                }

                // Filtre de type/analysis - both must match if specified
                const matchesType = !typeFilterValue || (analysis.fileType || '') === typeFilterValue;
                const matchesAnalysis = !analysisFilterValue || (analysis.analysisType || '') === analysisFilterValue;

                return matchesSearch && matchesDate && matchesType && matchesAnalysis;
            });

            console.log('Filtered analyses count:', filteredAnalyses.length);
            currentPage = 1;
            applySorting();
            renderAnalyses();
            updatePagination();
        });
    }

    function applySorting() {
        const sortValue = sortBy.value;
        
        filteredAnalyses.sort((a, b) => {
            switch (sortValue) {
                case 'date-desc':
                    return b.date - a.date;
                case 'date-asc':
                    return a.date - b.date;
                case 'name-asc':
                    return a.fileName.localeCompare(b.fileName);
                case 'name-desc':
                    return b.fileName.localeCompare(a.fileName);
                default:
                    return 0;
            }
        });

        renderAnalyses();
    }

    function switchView(view) {
        currentView = view;
        
        // Mettre à jour les boutons
        viewBtns.forEach(btn => {
            btn.classList.toggle('active', btn.dataset.view === view);
        });

        // Mettre à jour les vues
        gridView.classList.toggle('active', view === 'grid');
        listView.classList.toggle('active', view === 'list');

        // Ajuster la pagination
        itemsPerPage = view === 'grid' ? 12 : 20;
        currentPage = 1;
        renderAnalyses();
        updatePagination();
    }

    function renderAnalyses() {
        console.log('renderAnalyses called');
        console.log('filteredAnalyses.length:', filteredAnalyses.length);
        console.log('currentView:', currentView);
        console.log('currentPage:', currentPage);
        
        const startIndex = (currentPage - 1) * itemsPerPage;
        const endIndex = startIndex + itemsPerPage;
        const paginatedAnalyses = filteredAnalyses.slice(startIndex, endIndex);
        
        console.log('paginatedAnalyses.length:', paginatedAnalyses.length);
        console.log('First paginated analysis:', paginatedAnalyses[0]);

        // Mettre à jour le compteur
        resultsCount.textContent = filteredAnalyses.length;

        // Afficher l'état vide si nécessaire
        if (filteredAnalyses.length === 0) {
            emptyState.style.display = 'block';
            gridView.style.display = 'none';
            listView.style.display = 'none';
            pagination.style.display = 'none';
            return;
        } else {
            emptyState.style.display = 'none';
            pagination.style.display = 'flex';
            
            // Show the appropriate view
            if (currentView === 'grid') {
                gridView.style.display = 'grid';
                listView.style.display = 'none';
            } else {
                gridView.style.display = 'none';
                listView.style.display = 'block';
            }
        }

        if (currentView === 'grid') {
            renderGridView(paginatedAnalyses);
        } else {
            renderListView(paginatedAnalyses);
        }
    }

    function renderGridView(analyses) {
        console.log('renderGridView called with', analyses.length, 'analyses');
        gridView.innerHTML = '';
        
        analyses.forEach((analysis, index) => {
            console.log('Creating card for analysis:', analysis.fileName);
            const card = createAnalysisCard(analysis);
            card.style.animationDelay = `${index * 0.1}s`;
            gridView.appendChild(card);
            console.log('Card added to gridView');
        });
        
        console.log('GridView children count:', gridView.children.length);
    }

    function renderListView(analyses) {
        const listContent = listView.querySelector('.list-content');
        listContent.innerHTML = '';
        
        analyses.forEach((analysis, index) => {
            const item = createAnalysisListItem(analysis);
            item.style.animationDelay = `${index * 0.05}s`;
            listContent.appendChild(item);
        });
    }

    function createAnalysisCard(analysis) {
        const card = document.createElement('div');
        card.className = 'analysis-card';
        card.innerHTML = `
            <div class="card-checkbox">
                <input type="checkbox" data-id="${analysis.id}">
            </div>
            <div class="card-image">
                <img src="${analysis.thumbnail}" alt="${analysis.fileName}" loading="lazy">
            </div>
            <div class="card-content">
                <div class="card-header">
                    <div>
                        <div class="card-title">${analysis.fileName}</div>
                        <div class="card-date">${formatDate(analysis.date)}</div>
                    </div>
                </div>
                <div class="card-result">
                    <span class="result-label">${analysis.result}</span>
                    <div class="card-tags">
                        <span class="file-type-tag">${getFileTypeLabel(analysis.fileType)}</span>
                        <span class="analysis-type-tag">${getAnalysisTypeLabel(analysis.analysisType)}</span>
                    </div>
                </div>
                <div class="card-actions">
                                <button class="action-btn primary" onclick="viewDetails(${analysis.id})">
                                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                                        <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" stroke="currentColor" stroke-width="2" fill="none"/>
                                        <circle cx="12" cy="12" r="3" stroke="currentColor" stroke-width="2" fill="none"/>
                                    </svg>
                                    Voir
                                </button>
                    <button class="action-btn secondary" onclick="downloadAnalysis(${analysis.id})">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
                            <polyline points="7,10 12,15 17,10" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
                            <line x1="12" y1="15" x2="12" y2="3" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
                        </svg>
                    </button>
                    <button class="action-btn danger" onclick="deleteAnalysis(${analysis.id})">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                            <polyline points="3,6 5,6 21,6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
                            <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
                        </svg>
                    </button>
                </div>
            </div>
        `;

        // Événement de sélection
        const checkbox = card.querySelector('input[type="checkbox"]');
        checkbox.addEventListener('change', handleSelection);

        return card;
    }

    function createAnalysisListItem(analysis) {
        const item = document.createElement('div');
        item.className = 'list-item';
        item.innerHTML = `
            <div class="item-file">
                <div class="item-checkbox">
                    <input type="checkbox" data-id="${analysis.id}">
                </div>
                <div class="file-info">
                    <div class="file-name">${analysis.fileName}</div>
                    <div class="file-size">${analysis.fileSize}</div>
                </div>
            </div>
            <div class="item-date">${formatDate(analysis.date)}</div>
            <div class="item-type">${getFileTypeLabel(analysis.fileType)}</div>
            <div class="item-analysis">${getAnalysisTypeLabel(analysis.analysisType)}</div>
            <div class="item-actions">
                <button class="action-btn primary" onclick="viewDetails(${analysis.id})">Voir</button>
                <button class="action-btn secondary" onclick="downloadAnalysis(${analysis.id})">DL</button>
                <button class="action-btn danger" onclick="deleteAnalysis(${analysis.id})">×</button>
            </div>
        `;

        // Événement de sélection
        const checkbox = item.querySelector('input[type="checkbox"]');
        checkbox.addEventListener('change', handleSelection);

        return item;
    }

    function handleSelection(e) {
        const analysisId = parseInt(e.target.dataset.id);
        const isChecked = e.target.checked;

        if (isChecked) {
            selectedAnalyses.push(analysisId);
        } else {
            selectedAnalyses = selectedAnalyses.filter(id => id !== analysisId);
        }

        // Mettre à jour l'affichage
        updateSelectionUI();

        // Afficher le modal d'actions groupées si nécessaire
        if (selectedAnalyses.length > 0 && selectedAnalyses.length <= 1) {
            // Pas de modal pour une seule sélection
        } else if (selectedAnalyses.length > 1) {
            showBulkModal();
        }
    }

    function updateSelectionUI() {
        // Mettre à jour les cartes/items sélectionnés
        document.querySelectorAll('.analysis-card, .list-item').forEach(element => {
            const checkbox = element.querySelector('input[type="checkbox"]');
            const analysisId = parseInt(checkbox.dataset.id);
            
            if (selectedAnalyses.includes(analysisId)) {
                element.classList.add('selected');
            } else {
                element.classList.remove('selected');
            }
        });
    }

    function showBulkModal() {
        document.getElementById('selectedCount').textContent = selectedAnalyses.length;
        bulkModal.style.display = 'flex';
    }

    function closeBulkModalHandler() {
        bulkModal.style.display = 'none';
    }

    function updatePagination() {
        const totalPages = Math.ceil(filteredAnalyses.length / itemsPerPage);
        
        prevPageBtn.disabled = currentPage <= 1;
        nextPageBtn.disabled = currentPage >= totalPages;
        
        pageInfo.textContent = `Page ${currentPage} sur ${totalPages}`;
    }

    function changePage(page) {
        const totalPages = Math.ceil(filteredAnalyses.length / itemsPerPage);
        
        if (page >= 1 && page <= totalPages) {
            currentPage = page;
            renderAnalyses();
            updatePagination();
            
            // Scroll vers le haut
            document.querySelector('.results-section').scrollIntoView({ 
                behavior: 'smooth', 
                block: 'start' 
            });
        }
    }

    function updateStats() {
        const totalAnalyses = allAnalyses.length;
        const thisMonth = allAnalyses.filter(analysis => {
            const now = new Date();
            const monthAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
            return analysis.date >= monthAgo;
        }).length;

        document.getElementById('totalAnalyses').textContent = totalAnalyses;
        document.getElementById('thisMonth').textContent = thisMonth;
        // Removed avgConfidence since we removed confidence from the UI
    }

    function animateStats() {
        const statNumbers = document.querySelectorAll('.stat-number');
        
        statNumbers.forEach(stat => {
            const finalValue = stat.textContent;
            let currentValue = 0;
            const increment = finalValue.includes('%') ? 
                parseFloat(finalValue) / 30 : 
                parseInt(finalValue) / 30;

            const timer = setInterval(() => {
                if (finalValue.includes('%')) {
                    currentValue += increment;
                    if (currentValue >= parseFloat(finalValue)) {
                        currentValue = parseFloat(finalValue);
                        clearInterval(timer);
                    }
                    stat.textContent = Math.floor(currentValue) + '%';
                } else {
                    currentValue += increment;
                    if (currentValue >= parseInt(finalValue)) {
                        currentValue = parseInt(finalValue);
                        clearInterval(timer);
                    }
                    stat.textContent = Math.floor(currentValue);
                }
            }, 50);
        });
    }

    function formatDate(date) {
        const now = new Date();
        const diffTime = Math.abs(now - date);
        const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

        if (diffDays === 1) {
            return 'Hier';
        } else if (diffDays < 7) {
            return `Il y a ${diffDays} jours`;
        } else {
            return date.toLocaleDateString('fr-FR', {
                year: 'numeric',
                month: 'short',
                day: 'numeric'
            });
        }
    }

    function debounce(func, wait) {
        let timeout;
        return function executedFunction(...args) {
            const later = () => {
                clearTimeout(timeout);
                func(...args);
            };
            clearTimeout(timeout);
            timeout = setTimeout(later, wait);
        };
    }

    // Fonctions globales pour les boutons
    window.viewDetails = function(id) {
        console.log('View details for analysis:', id);
        const analysis = allAnalyses.find(a => a.id === id);

        if (analysis) {
            // Store analysis data in sessionStorage for the viewer
            sessionStorage.setItem('viewerData', JSON.stringify(analysis));
            // Open data viewer in new tab
            window.open(`/data-viewer/`, '_blank');
        } else {
            showNotification('Analyse introuvable', 'error');
        }
    };

    window.downloadAnalysis = function(id) {
        const analysis = allAnalyses.find(a => a.id === id);
        if (analysis && analysis.download_url) {
            const a = document.createElement('a');
            a.href = analysis.download_url;
            a.download = analysis.fileName || 'result.zip';
            document.body.appendChild(a);
            a.click();
            a.remove();
        } else {
            showNotification('Lien de téléchargement non disponible', 'error');
        }
    };

    window.viewInDataViewer = function(id) {
        console.log('Opening in data viewer:', id);
        window.open(`/data-viewer/${id}/`, '_blank');
    };

    window.deleteAnalysis = function(id) {
        if (confirm('Êtes-vous sûr de vouloir supprimer cette analyse ?')) {
            allAnalyses = allAnalyses.filter(a => a.id !== id);
            filteredAnalyses = filteredAnalyses.filter(a => a.id !== id);
            selectedAnalyses = selectedAnalyses.filter(selectedId => selectedId !== id);
            
            updateStats();
            renderAnalyses();
            updatePagination();
            
            showNotification('Analyse supprimée avec succès!', 'success');
        }
    };

    function bulkDownload() {
        showNotification(`Téléchargement de ${selectedAnalyses.length} analyses en cours...`, 'info');
        setTimeout(() => {
            showNotification('Téléchargement terminé!', 'success');
            selectedAnalyses = [];
            updateSelectionUI();
            closeBulkModalHandler();
        }, 2000);
    }

    function bulkDelete() {
        if (confirm(`Êtes-vous sûr de vouloir supprimer ${selectedAnalyses.length} analyses ?`)) {
            allAnalyses = allAnalyses.filter(a => !selectedAnalyses.includes(a.id));
            filteredAnalyses = filteredAnalyses.filter(a => !selectedAnalyses.includes(a.id));
            
            const deletedCount = selectedAnalyses.length;
            selectedAnalyses = [];
            
            updateStats();
            renderAnalyses();
            updatePagination();
            updateSelectionUI();
            closeBulkModalHandler();
            
            showNotification(`${deletedCount} analyses supprimées avec succès!`, 'success');
        }
    }
});

