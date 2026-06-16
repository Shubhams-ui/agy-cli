// BigQuery Release Pulse Client Code

document.addEventListener('DOMContentLoaded', () => {
    // Application State
    let notes = [];
    let selectedNoteIds = new Set();
    let activeFilter = 'all';
    let searchQuery = '';
    
    // DOM Elements
    const refreshBtn = document.getElementById('refresh-btn');
    const btnSpinner = refreshBtn.querySelector('.btn-spinner');
    const themeToggleBtn = document.getElementById('theme-toggle');
    const searchInput = document.getElementById('search-input');
    const clearSearchBtn = document.getElementById('clear-search');
    const categoryFilters = document.getElementById('category-filters');
    const feedTimeline = document.getElementById('feed-timeline');
    const skeletonLoader = document.getElementById('skeleton-loader');
    const emptyState = document.getElementById('empty-state');
    const lastUpdatedText = document.getElementById('last-updated-text');
    const totalCountBadge = document.getElementById('total-count-badge');
    const alertBanner = document.getElementById('alert-banner');
    const alertMessage = document.getElementById('alert-message');
    const closeAlert = document.getElementById('close-alert');
    
    // Drawer Composer Elements
    const tweetDrawer = document.getElementById('tweet-drawer');
    const selectedCount = document.getElementById('selected-count');
    const tweetTextarea = document.getElementById('tweet-textarea');
    const charCount = document.getElementById('char-count');
    const clearSelectionBtn = document.getElementById('clear-selection-btn');
    const tweetSubmitBtn = document.getElementById('tweet-submit-btn');
    const closeDrawerBtn = document.getElementById('close-drawer');
    const toastContainer = document.getElementById('toast-container');

    // ==========================================================================
    // INITIALIZATION
    // ==========================================================================
    
    // 1. Initialize Theme from LocalStorage or System Preference
    initTheme();
    
    // 2. Fetch Initial Notes
    fetchNotes(false);
    
    // 3. Set Up Event Listeners
    refreshBtn.addEventListener('click', () => fetchNotes(true));
    themeToggleBtn.addEventListener('click', toggleTheme);
    closeDrawerBtn.addEventListener('click', clearSelection);
    clearSelectionBtn.addEventListener('click', clearSelection);
    tweetSubmitBtn.addEventListener('click', launchTweetComposer);
    closeAlert.addEventListener('click', () => alertBanner.style.display = 'none');
    
    // Search Listener with debounce helper
    let searchTimeout = null;
    searchInput.addEventListener('input', (e) => {
        searchQuery = e.target.value.trim().toLowerCase();
        
        // Show/hide clear button
        if (searchQuery.length > 0) {
            clearSearchBtn.style.display = 'block';
        } else {
            clearSearchBtn.style.display = 'none';
        }
        
        clearTimeout(searchTimeout);
        searchTimeout = setTimeout(() => {
            renderNotes();
        }, 150);
    });
    
    clearSearchBtn.addEventListener('click', () => {
        searchInput.value = '';
        searchQuery = '';
        clearSearchBtn.style.display = 'none';
        searchInput.focus();
        renderNotes();
    });
    
    // Category filter tagging click
    categoryFilters.addEventListener('click', (e) => {
        const targetBtn = e.target.closest('.filter-tag');
        if (!targetBtn) return;
        
        // Toggle active status
        categoryFilters.querySelectorAll('.filter-tag').forEach(btn => btn.classList.remove('active'));
        targetBtn.classList.add('active');
        
        activeFilter = targetBtn.getAttribute('data-filter');
        renderNotes();
    });
    
    // Textarea input character count tracking
    tweetTextarea.addEventListener('input', updateCharCount);

    // ==========================================================================
    // DATA FETCHING
    // ==========================================================================
    
    function fetchNotes(forceRefresh = false) {
        // UI states: set spinner spinning, show skeletons
        btnSpinner.classList.add('spinning');
        refreshBtn.disabled = true;
        
        if (forceRefresh) {
            showToast('Fetching latest BigQuery release notes...', 'info');
        }
        
        // If force refresh, we hide current timeline and show skeletons
        if (forceRefresh || notes.length === 0) {
            feedTimeline.style.display = 'none';
            emptyState.style.display = 'none';
            skeletonLoader.style.display = 'block';
        }
        
        const url = forceRefresh ? '/api/notes?refresh=true' : '/api/notes';
        
        fetch(url)
            .then(res => {
                if (!res.ok) throw new Error(`Server returned status ${res.status}`);
                return res.json();
            })
            .then(data => {
                notes = data.notes || [];
                
                // Set metadata details
                const updatedTime = new Date(data.last_updated * 1000);
                lastUpdatedText.innerHTML = `<i class="fa-regular fa-clock"></i> Updated: ${updatedTime.toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}`;
                
                // Show warning alerts if warning status returned
                if (data.status === 'warning') {
                    alertMessage.textContent = data.message;
                    alertBanner.className = 'alert-banner'; // Reset class
                    alertBanner.style.display = 'flex';
                } else {
                    alertBanner.style.display = 'none';
                }
                
                // Clear selection on refresh
                clearSelection();
                
                // Success Toast
                if (forceRefresh) {
                    showToast('Release notes successfully updated!', 'success');
                }
                
                // Render
                renderNotes();
            })
            .catch(err => {
                console.error('Error fetching notes:', err);
                showToast(`Failed to load release notes: ${err.message}`, 'error');
                
                alertMessage.textContent = `Error connecting to feed: ${err.message}. Please click Refresh to try again.`;
                alertBanner.className = 'alert-banner error';
                alertBanner.style.display = 'flex';
                
                if (notes.length === 0) {
                    skeletonLoader.style.display = 'none';
                    emptyState.style.display = 'block';
                }
            })
            .finally(() => {
                btnSpinner.classList.remove('spinning');
                refreshBtn.disabled = false;
            });
    }

    // ==========================================================================
    // RENDERING
    // ==========================================================================
    
    function renderNotes() {
        // 1. Apply Search and Category Filters
        const filtered = notes.filter(note => {
            // Category match
            const matchesCategory = activeFilter === 'all' || note.type === activeFilter;
            
            // Search text match
            const matchesSearch = searchQuery === '' || 
                                  note.text.toLowerCase().includes(searchQuery) ||
                                  note.type.toLowerCase().includes(searchQuery) ||
                                  note.date.toLowerCase().includes(searchQuery);
                                  
            return matchesCategory && matchesSearch;
        });
        
        // Update total counter badge
        totalCountBadge.textContent = `${filtered.length} update${filtered.length === 1 ? '' : 's'}`;
        
        // Hide loader
        skeletonLoader.style.display = 'none';
        
        // 2. Check Empty State
        if (filtered.length === 0) {
            feedTimeline.innerHTML = '';
            feedTimeline.style.display = 'none';
            emptyState.style.display = 'block';
            return;
        }
        
        emptyState.style.display = 'none';
        feedTimeline.style.display = 'block';
        
        // 3. Group by Date
        const grouped = {};
        filtered.forEach(note => {
            if (!grouped[note.date]) {
                grouped[note.date] = [];
            }
            grouped[note.date].push(note);
        });
        
        // 4. Build HTML
        let timelineHtml = '';
        
        // Sort dates: the feed already comes pre-sorted chronologically,
        // but we preserve grouping order.
        Object.keys(grouped).forEach(date => {
            timelineHtml += `
                <div class="timeline-day" data-date="${date}">
                    <div class="timeline-date">${date}</div>
            `;
            
            grouped[date].forEach(note => {
                const isSelected = selectedNoteIds.has(note.id);
                const cardClass = isSelected ? 'timeline-card selected' : 'timeline-card';
                const typeClass = `type-${note.type.toLowerCase()}`;
                
                timelineHtml += `
                    <article class="${cardClass} ${typeClass}" id="card-${note.id}" data-id="${note.id}">
                        <div class="card-header">
                            <div class="card-meta-left">
                                <div class="card-select-wrapper" data-id="${note.id}">
                                    <div class="custom-checkbox">
                                        <i class="fa-solid fa-check"></i>
                                    </div>
                                </div>
                                <span class="category-badge">${note.type}</span>
                            </div>
                            <div class="card-actions">
                                <button class="btn-card-action btn-tweet-card" data-id="${note.id}" title="Tweet about this update">
                                    <i class="fa-brands fa-x-twitter"></i>
                                </button>
                                <a href="${note.link}" class="btn-card-action btn-link-card" target="_blank" rel="noopener noreferrer" title="View official release documentation">
                                    <i class="fa-solid fa-arrow-up-right-from-square"></i>
                                </a>
                            </div>
                        </div>
                        <div class="card-body">
                            ${note.html}
                        </div>
                    </article>
                `;
            });
            
            timelineHtml += `</div>`;
        });
        
        feedTimeline.innerHTML = timelineHtml;
        
        // 5. Attach Card Interaction Event Listeners
        attachCardListeners();
    }
    
    function attachCardListeners() {
        // Toggle selection via checking checkbox wrapper
        const selectors = feedTimeline.querySelectorAll('.card-select-wrapper');
        selectors.forEach(selector => {
            selector.addEventListener('click', (e) => {
                e.stopPropagation();
                const noteId = selector.getAttribute('data-id');
                toggleNoteSelection(noteId);
            });
        });
        
        // Double-clicking or clicking card body toggles selection as well
        const cards = feedTimeline.querySelectorAll('.timeline-card');
        cards.forEach(card => {
            card.addEventListener('click', (e) => {
                // Ignore clicks on anchors or action buttons
                if (e.target.closest('a') || e.target.closest('.card-actions')) return;
                
                const noteId = card.getAttribute('data-id');
                toggleNoteSelection(noteId);
            });
        });
        
        // Direct single-tweet buttons
        const tweetCardBtns = feedTimeline.querySelectorAll('.btn-tweet-card');
        tweetCardBtns.forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const noteId = btn.getAttribute('data-id');
                const note = notes.find(n => n.id === noteId);
                if (note) {
                    handleSingleCardTweet(note);
                }
            });
        });
    }

    // ==========================================================================
    // SELECTION & COMPOSER
    // ==========================================================================
    
    function toggleNoteSelection(noteId) {
        if (selectedNoteIds.has(noteId)) {
            selectedNoteIds.delete(noteId);
            document.getElementById(`card-${noteId}`)?.classList.remove('selected');
        } else {
            selectedNoteIds.add(noteId);
            document.getElementById(`card-${noteId}`)?.classList.add('selected');
        }
        
        // Update Composer Drawer
        const count = selectedNoteIds.size;
        selectedCount.textContent = count;
        
        if (count > 0) {
            tweetDrawer.classList.add('open');
            // Auto draft the tweet
            tweetTextarea.value = generateTweetDraft();
            updateCharCount();
        } else {
            tweetDrawer.classList.remove('open');
        }
    }
    
    function clearSelection() {
        selectedNoteIds.clear();
        feedTimeline.querySelectorAll('.timeline-card').forEach(card => {
            card.classList.remove('selected');
        });
        tweetDrawer.classList.remove('open');
        selectedCount.textContent = '0';
    }
    
    function generateTweetDraft() {
        if (selectedNoteIds.size === 0) return '';
        
        const selectedNotes = notes.filter(n => selectedNoteIds.has(n.id));
        
        if (selectedNotes.length === 1) {
            const note = selectedNotes[0];
            const dateStr = note.date;
            const cleanDate = dateStr.replace(/,\s*\d{4}/, ''); // Remove year e.g., "June 15"
            const type = note.type;
            const body = note.text;
            const link = note.link || 'https://docs.cloud.google.com/bigquery/docs/release-notes';
            
            const prefix = `BigQuery Update [${cleanDate}] (${type}): `;
            const suffix = `\n\nDetails: ${link}`;
            const availableLen = 280 - prefix.length - suffix.length;
            
            let content = body;
            if (content.length > availableLen) {
                content = content.substring(0, availableLen - 3) + '...';
            }
            
            return prefix + content + suffix;
        } else {
            // Multiple updates selected
            let prefix = `Latest BigQuery Updates:\n`;
            const suffix = `\n\nFeed: https://docs.cloud.google.com/bigquery/docs/release-notes`;
            
            let bullets = '';
            
            // Build bullet points
            for (let i = 0; i < selectedNotes.length; i++) {
                const note = selectedNotes[i];
                const cleanDate = note.date.replace(/,\s*\d{4}/, '');
                bullets += `• [${cleanDate} - ${note.type}] ${note.text}\n`;
            }
            
            // Limit bullets to fit within Twitter constraints
            const totalLen = prefix.length + bullets.length + suffix.length;
            if (totalLen > 280) {
                bullets = '';
                const availableBulletLen = 280 - prefix.length - suffix.length;
                let currentLen = 0;
                
                for (let i = 0; i < selectedNotes.length; i++) {
                    const note = selectedNotes[i];
                    const cleanDate = note.date.replace(/,\s*\d{4}/, '');
                    // Short snippet
                    const shortText = note.text.substring(0, 45) + '...';
                    const bulletItem = `• [${note.type}] ${shortText}\n`;
                    
                    if (currentLen + bulletItem.length < availableBulletLen) {
                        bullets += bulletItem;
                        currentLen += bulletItem.length;
                    } else {
                        bullets += `• & more updates...\n`;
                        break;
                    }
                }
            }
            
            return prefix + bullets + suffix;
        }
    }
    
    function updateCharCount() {
        const textLen = tweetTextarea.value.length;
        charCount.textContent = textLen;
        
        // Visual indicator if we cross limits
        if (textLen > 280) {
            charCount.className = 'character-counter danger';
            tweetSubmitBtn.disabled = true;
        } else if (textLen > 250) {
            charCount.className = 'character-counter warning';
            tweetSubmitBtn.disabled = false;
        } else {
            charCount.className = 'character-counter';
            tweetSubmitBtn.disabled = false;
        }
    }
    
    function handleSingleCardTweet(note) {
        const dateStr = note.date.replace(/,\s*\d{4}/, '');
        const prefix = `BigQuery Update [${dateStr}] (${note.type}): `;
        const suffix = `\n\nDetails: ${note.link}`;
        const availableLen = 280 - prefix.length - suffix.length;
        
        let content = note.text;
        if (content.length > availableLen) {
            content = content.substring(0, availableLen - 3) + '...';
        }
        
        const tweetText = prefix + content + suffix;
        launchTweetIntent(tweetText);
    }
    
    function launchTweetComposer() {
        const tweetText = tweetTextarea.value;
        if (tweetText.length > 280) {
            showToast("Tweet exceeds the 280-character limit!", "error");
            return;
        }
        launchTweetIntent(tweetText);
    }
    
    function launchTweetIntent(text) {
        const url = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`;
        window.open(url, '_blank', 'noopener,noreferrer,width=550,height=420');
        showToast("Opened Twitter sharing tab!", "success");
    }

    // ==========================================================================
    // THEMES & TOAST SYSTEM
    // ==========================================================================
    
    function initTheme() {
        const storedTheme = localStorage.getItem('theme');
        const systemPrefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
        
        if (storedTheme === 'light') {
            document.body.classList.remove('dark-theme');
            document.body.classList.add('light-theme');
        } else if (storedTheme === 'dark' || systemPrefersDark) {
            document.body.classList.remove('light-theme');
            document.body.classList.add('dark-theme');
        }
    }
    
    function toggleTheme() {
        if (document.body.classList.contains('dark-theme')) {
            document.body.classList.remove('dark-theme');
            document.body.classList.add('light-theme');
            localStorage.setItem('theme', 'light');
            showToast('Switched to Light Theme', 'info');
        } else {
            document.body.classList.remove('light-theme');
            document.body.classList.add('dark-theme');
            localStorage.setItem('theme', 'dark');
            showToast('Switched to Dark Theme', 'info');
        }
    }
    
    function showToast(message, type = 'info') {
        const toast = document.createElement('div');
        toast.className = `toast ${type}`;
        
        let icon = 'fa-info-circle';
        if (type === 'success') icon = 'fa-circle-check';
        if (type === 'error') icon = 'fa-circle-exclamation';
        
        toast.innerHTML = `
            <i class="fa-solid ${icon}"></i>
            <span>${message}</span>
        `;
        
        toastContainer.appendChild(toast);
        
        // Remove toast after 4s
        setTimeout(() => {
            toast.style.animation = 'slideIn 0.3s reverse forwards';
            setTimeout(() => {
                toast.remove();
            }, 300);
        }, 3700);
    }
});
