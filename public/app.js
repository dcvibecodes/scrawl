(function(){
    function isEditingTarget(el) {
        if (!el || el.nodeType !== 1) return false;
        var tag = el.tagName.toLowerCase();
        if (tag === 'input' || tag === 'textarea' || tag === 'select') return true;
        if (el.isContentEditable) return true;
        return !!(el.closest && el.closest('[contenteditable="true"]'));
    }

    // Mobile menu
    var hamburger = document.getElementById('hamburgerBtn');
    var mobileMenu = document.getElementById('mobileMenu');
    var mobileMenuClose = document.getElementById('mobileMenuClose');
    var mobileMenuBackdrop = document.getElementById('mobileMenuBackdrop');
    var mobileMenuTrigger = null;
    var pageRegions = null;
    function setPageInert(inert) {
        if (!pageRegions) pageRegions = document.querySelectorAll('.container, .header-controls');
        pageRegions.forEach(function(el) { el.inert = inert; });
    }
    function openMobileMenu() {
        mobileMenuTrigger = (hamburger && typeof hamburger.focus === 'function') ? hamburger : document.activeElement;
        mobileMenu.inert = false;
        mobileMenu.removeAttribute('aria-hidden');
        mobileMenu.classList.add('open');
        mobileMenuBackdrop.classList.add('open');
        document.body.style.overflow = 'hidden';
        document.documentElement.style.overflow = 'hidden';
        setPageInert(true);
        if (hamburger) hamburger.setAttribute('aria-expanded', 'true');
        if (mobileMenuClose) mobileMenuClose.focus();
    }
    function closeMobileMenu(restoreFocus) {
        mobileMenu.classList.remove('open');
        mobileMenuBackdrop.classList.remove('open');
        mobileMenu.inert = true;
        mobileMenu.setAttribute('aria-hidden', 'true');
        document.body.style.overflow = '';
        document.documentElement.style.overflow = '';
        setPageInert(false);
        if (hamburger) hamburger.setAttribute('aria-expanded', 'false');
        if (restoreFocus && mobileMenuTrigger && typeof mobileMenuTrigger.focus === 'function') {
            mobileMenuTrigger.focus();
        }
        mobileMenuTrigger = null;
    }
    if (mobileMenu) {
        // Closed by default: keep its links out of the tab order and accessibility tree.
        mobileMenu.inert = true;
        mobileMenu.setAttribute('aria-hidden', 'true');
    }
    if (hamburger) {
        hamburger.setAttribute('aria-expanded', 'false');
        hamburger.setAttribute('aria-controls', 'mobileMenu');
        hamburger.addEventListener('click', openMobileMenu);
    }
    if (mobileMenuClose) {
        mobileMenuClose.addEventListener('click', function() { closeMobileMenu(true); });
    }
    if (mobileMenuBackdrop) {
        mobileMenuBackdrop.addEventListener('click', function() { closeMobileMenu(true); });
        mobileMenuBackdrop.addEventListener('touchmove', function(e) { e.preventDefault(); }, { passive: false });
    }
    var mobileTheme = document.getElementById('mobileThemeToggle');
    if (mobileTheme) {
        if (document.documentElement.getAttribute('data-theme') === 'dark') mobileTheme.textContent = 'light';
        mobileTheme.addEventListener('click', function(e) {
            e.preventDefault();
            var isDark = document.documentElement.getAttribute('data-theme') === 'dark';
            if (isDark) {
                document.documentElement.removeAttribute('data-theme');
                document.documentElement.style.backgroundColor = getComputedStyle(document.documentElement).getPropertyValue('--bg-body').trim();
                mobileTheme.textContent = 'dark';
                localStorage.setItem('theme', 'light');
            } else {
                document.documentElement.setAttribute('data-theme', 'dark');
                document.documentElement.style.backgroundColor = '#000000';
                mobileTheme.textContent = 'light';
                localStorage.setItem('theme', 'dark');
            }
            closeMobileMenu();
        });
    }

    // Search bar
    var searchOpenBtn = document.getElementById('searchOpenBtn');
    var searchCloseBtn = document.getElementById('searchCloseBtn');
    var searchBarOverlay = document.getElementById('searchBarOverlay');
    var searchField = document.getElementById('search-field');
    var searchTrigger = null;

    function setHeaderInert(inert) {
        if (!searchBarOverlay || !searchBarOverlay.parentElement) return;
        searchBarOverlay.parentElement.querySelectorAll(':scope > :not(.search-bar-overlay)').forEach(function(node) {
            if (inert) {
                node.setAttribute('inert', '');
                node.setAttribute('aria-hidden', 'true');
            } else {
                node.removeAttribute('inert');
                node.removeAttribute('aria-hidden');
            }
        });
    }

    function hideSearch(restoreFocus) {
        if (!searchBarOverlay) return;
        searchBarOverlay.classList.remove('open');
        searchBarOverlay.inert = true;
        searchBarOverlay.setAttribute('aria-hidden', 'true');
        setHeaderInert(false);
        if (searchOpenBtn) searchOpenBtn.setAttribute('aria-expanded', 'false');
        if (restoreFocus && searchTrigger && typeof searchTrigger.focus === 'function') searchTrigger.focus();
        searchTrigger = null;
    }

    function openSearch() {
        if (!searchBarOverlay) return;
        searchTrigger = document.activeElement;
        searchBarOverlay.inert = false;
        searchBarOverlay.removeAttribute('aria-hidden');
        searchBarOverlay.classList.add('open');
        setHeaderInert(true);
        if (searchOpenBtn) searchOpenBtn.setAttribute('aria-expanded', 'true');
        setTimeout(function() { searchField.focus(); }, 100);
    }

    function closeSearch(restoreFocus) {
        if (!searchBarOverlay) return;
        if (searchField.value) {
            window.location.href = '/';
            return;
        }
        hideSearch(restoreFocus);
    }

    if (searchBarOverlay) {
        searchBarOverlay.inert = true;
        searchBarOverlay.setAttribute('aria-hidden', 'true');
    }
    if (searchOpenBtn) {
        searchOpenBtn.setAttribute('aria-expanded', 'false');
        searchOpenBtn.setAttribute('aria-controls', 'searchBarOverlay');
        searchOpenBtn.addEventListener('click', openSearch);
    }
    if (searchCloseBtn) searchCloseBtn.addEventListener('click', function() { closeSearch(true); });

    // Clicking outside the header search dismisses it without clearing an
    // active results page, so result links stay usable.
    document.addEventListener('click', function(e) {
        if (!searchBarOverlay || !searchBarOverlay.classList.contains('open')) return;
        if (searchBarOverlay.contains(e.target)) return;
        if (searchOpenBtn && (e.target === searchOpenBtn || searchOpenBtn.contains(e.target))) return;
        hideSearch(false);
    });

    // Submit search on Enter
    if (searchField) {
        searchField.addEventListener('keydown', function(e) {
            if (e.key === 'Enter') {
                e.preventDefault();
                var q = searchField.value.trim();
                if (q) window.location.href = '/?q=' + encodeURIComponent(q);
            }
            if (e.key === 'Escape') {
                e.preventDefault();
                closeSearch(true);
            }
        });
    }

    // Auto-open if there's an active search query
    if (searchField && searchField.value) {
        openSearch();
    }

    // Menu dropdown
    var menuBtn = document.getElementById('menuBtn');
    var menuDropdown = document.getElementById('menuDropdown');
    if (menuBtn) {
        menuBtn.setAttribute('aria-expanded', 'false');
        menuBtn.setAttribute('aria-controls', 'menuDropdown');
        menuBtn.addEventListener('click', function(e) {
            e.stopPropagation();
            var open = menuDropdown.classList.toggle('open');
            menuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
        });
        document.addEventListener('click', function(e) {
            if (menuDropdown && !menuDropdown.contains(e.target) && e.target !== menuBtn) {
                menuDropdown.classList.remove('open');
                menuBtn.setAttribute('aria-expanded', 'false');
            }
        });
    }

    function escapeMenuDropdown(restoreFocus) {
        if (!menuDropdown || !menuDropdown.classList.contains('open')) return false;
        menuDropdown.classList.remove('open');
        if (menuBtn) {
            menuBtn.setAttribute('aria-expanded', 'false');
            if (restoreFocus) menuBtn.focus();
        }
        return true;
    }

    // Keyboard shortcuts use public/shortcuts.js as their single source of truth
    // for matching and for the shortcuts sheet.
    var shortcutsOverlay = document.getElementById('shortcutsOverlay');
    var shortcutsList = document.getElementById('shortcutsList');
    var shortcutsClose = document.getElementById('shortcutsClose');
    var shortcutsReturnFocus = null;

    function shortcutsOwner() {
        return !!(document.body && document.body.getAttribute('data-owner') === 'true');
    }

    function shortcutsIsMac() {
        return /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent || '');
    }

    function shortcutItems() {
        var source = (window.ScrawlShortcuts && Array.isArray(window.ScrawlShortcuts.groups))
            ? window.ScrawlShortcuts.groups : [];
        var items = [];
        source.forEach(function(group) {
            (group.items || []).forEach(function(item) {
                if (!item || !item.match) return;
                if (item.ownerOnly && !shortcutsOwner()) return;
                items.push(item);
            });
        });
        return items;
    }

    function matchOne(match, event) {
        if (!match || match.context) return false;
        var mod = event.metaKey || event.ctrlKey;
        if (match.mod) {
            if (!mod || event.altKey || event.shiftKey) return false;
        } else {
            if (mod || event.altKey) return false;
            if (event.shiftKey && match.key !== '?') return false;
        }
        if (match.code && event.code) return event.code === match.code;
        if (match.key === 'Escape') return event.key === 'Escape';
        return String(event.key || '').toLowerCase() === String(match.key || '').toLowerCase();
    }

    function shortcutMatches(item, event) {
        if (matchOne(item.match, event)) return true;
        if (Array.isArray(item.also) && item.also.some(function(alias) { return matchOne(alias, event); })) return true;
        return false;
    }

    function shortcutsOpen() {
        return !!(shortcutsOverlay && !shortcutsOverlay.hidden);
    }

    function renderShortcutsSheet() {
        if (!shortcutsList) return;
        shortcutsList.textContent = '';
        var source = (window.ScrawlShortcuts && Array.isArray(window.ScrawlShortcuts.groups))
            ? window.ScrawlShortcuts.groups : [];
        source.forEach(function(group) {
            var items = (group.items || []).filter(function(item) {
                return item && !(item.ownerOnly && !shortcutsOwner());
            });
            if (!items.length) return;
            var section = document.createElement('section');
            section.className = 'shortcuts-group';
            var title = document.createElement('h3');
            title.className = 'shortcuts-group-title';
            title.textContent = group.title || '';
            section.appendChild(title);
            items.forEach(function(item) {
                var row = document.createElement('div');
                row.className = 'shortcuts-row';
                var keys = document.createElement('kbd');
                keys.className = 'shortcuts-keys';
                keys.textContent = shortcutsIsMac() ? item.mac : item.other;
                var action = document.createElement('span');
                action.className = 'shortcuts-action';
                action.textContent = item.action || '';
                row.appendChild(keys);
                row.appendChild(action);
                section.appendChild(row);
            });
            shortcutsList.appendChild(section);
        });
    }

    function closeShortcuts(restoreFocus) {
        if (!shortcutsOpen()) return false;
        shortcutsOverlay.hidden = true;
        var trigger = shortcutsReturnFocus;
        shortcutsReturnFocus = null;
        if (restoreFocus && trigger && typeof trigger.focus === 'function') trigger.focus();
        return true;
    }

    function openShortcuts() {
        if (!shortcutsOverlay) return;
        if (shortcutsOpen()) return;
        shortcutsReturnFocus = document.activeElement;
        escapeMenuDropdown(false);
        if (mobileMenu && mobileMenu.classList.contains('open')) closeMobileMenu(false);
        renderShortcutsSheet();
        shortcutsOverlay.hidden = false;
        if (shortcutsClose) shortcutsClose.focus();
    }

    if (shortcutsOverlay) {
        shortcutsOverlay.addEventListener('click', function(e) {
            if (e.target === shortcutsOverlay) closeShortcuts(true);
        });
    }
    if (shortcutsClose) {
        shortcutsClose.addEventListener('click', function() { closeShortcuts(true); });
    }

    // App Update prompt keeps its own Escape handler; layering below backs out
    // one Scrawl surface per press.
    function closeTopScrawlLayer() {
        if (closeShortcuts(true)) return true;
        if (discardBar && discardBar.classList.contains('open')) {
            hideDiscardBar();
            return true;
        }
        if (mobileMenu && mobileMenu.classList.contains('open')) {
            closeMobileMenu(true);
            return true;
        }
        if (escapeMenuDropdown(true)) return true;
        if (searchBarOverlay && searchBarOverlay.classList.contains('open')) {
            closeSearch(true);
            return true;
        }
        return false;
    }

    function startNewPost() {
        if (!shortcutsOwner()) return;
        var box = document.getElementById('main-publish-box');
        if (box) {
            box.focus();
            return;
        }
        var href = document.body && document.body.getAttribute('data-new-post-href');
        if (href) window.location.href = href + '?compose=1';
    }

    function saveOpenEditor() {
        var articleSave = document.querySelector('#articleForm .publish-row button');
        if (articleSave) { articleSave.click(); return true; }
        var publishBox = document.getElementById('main-publish-box');
        if (publishBox && publishBox.form) {
            if (publishBox.form.requestSubmit) publishBox.form.requestSubmit(); else publishBox.form.submit();
            return true;
        }
        var editBox = document.getElementById('edit-box');
        if (editBox && editBox.form) {
            if (editBox.form.requestSubmit) editBox.form.requestSubmit(); else editBox.form.submit();
            return true;
        }
        return false;
    }

    document.addEventListener('keydown', function(e) {
        if (e.defaultPrevented || e.isComposing || e.repeat) return;

        if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key === 'Enter') {
            if (shortcutsOpen()) return;
            if (saveOpenEditor()) e.preventDefault();
            return;
        }

        var items = shortcutItems();
        var active = document.activeElement;
        var inField = isEditingTarget(e.target) || isEditingTarget(active);
        for (var i = 0; i < items.length; i += 1) {
            var item = items[i];
            if (!shortcutMatches(item, e)) continue;
            if (inField && !item.match.allowInField) continue;
            if (shortcutsOpen() && item.id !== 'escape') continue;
            if (item.id === 'search') {
                e.preventDefault();
                escapeMenuDropdown(false);
                if (mobileMenu && mobileMenu.classList.contains('open')) closeMobileMenu(false);
                openSearch();
                return;
            }
            if (item.id === 'shortcuts') {
                e.preventDefault();
                openShortcuts();
                return;
            }
            if (item.id === 'new-post') {
                e.preventDefault();
                escapeMenuDropdown(false);
                if (mobileMenu && mobileMenu.classList.contains('open')) closeMobileMenu(false);
                startNewPost();
                return;
            }
            if (item.id === 'escape') {
                if (closeTopScrawlLayer()) e.preventDefault();
                return;
            }
        }
    });

    // Focus the composer when N navigated here from another page.
    (function focusComposerFromQuery() {
        if (!/[?&]compose=1(?:&|$)/.test(window.location.search)) return;
        var box = document.getElementById('main-publish-box');
        if (!box) return;
        try {
            var url = new URL(window.location.href);
            url.searchParams.delete('compose');
            window.history.replaceState(null, '', url.pathname + (url.search || '') + url.hash);
        } catch (err) {}
        box.focus();
    })();

    // Theme toggle (desktop dropdown + mobile menu)
    var toggleBtn = document.getElementById('themeToggle');
    if (toggleBtn) {
        toggleBtn.addEventListener('click', function(e) {
            e.preventDefault();
            var isDark = document.documentElement.getAttribute('data-theme') === 'dark';
            if (isDark) {
                document.documentElement.removeAttribute('data-theme');
                document.documentElement.style.backgroundColor = getComputedStyle(document.documentElement).getPropertyValue('--bg-body').trim();
                toggleBtn.textContent = 'dark';
                localStorage.setItem('theme', 'light');
            } else {
                document.documentElement.setAttribute('data-theme', 'dark');
                document.documentElement.style.backgroundColor = '#000000';
                toggleBtn.textContent = 'light';
                localStorage.setItem('theme', 'dark');
            }
            if (menuDropdown) menuDropdown.classList.remove('open');
        });
        // Set initial text
        if (document.documentElement.getAttribute('data-theme') === 'dark') toggleBtn.textContent = 'light';
    }

    function copyFeedback(el, value) {
        if (!el.dataset.idleLabel) el.dataset.idleLabel = el.textContent;
        navigator.clipboard.writeText(value).then(function() {
            el.textContent = 'copied';
            setTimeout(function() { el.textContent = el.dataset.idleLabel; }, 2000);
        }).catch(function() {
            el.textContent = 'failed';
            setTimeout(function() { el.textContent = el.dataset.idleLabel; }, 2000);
        });
    }

    // Copy post text
    window.copyPermalink = function(el, id) {
        var entry = el.closest('.entry');
        var content = entry ? entry.querySelector('.content') : null;
        copyFeedback(el, content ? (content.dataset.full || content.textContent) : '');
    };

    // Copy post link
    window.copyPostLink = function(el, id) {
        copyFeedback(el, window.location.origin + '/post/' + id);
    };

    // Textarea auto-resize
    window.attachAutoResize = function(id) {
        var el = document.getElementById(id);
        if (!el) return;
        function resize() { var s = window.scrollY; el.style.height = 'auto'; el.style.overflowY = 'hidden'; el.style.height = el.scrollHeight + 'px'; window.scrollTo(0, s); }
        el.addEventListener('input', resize);
        el.addEventListener('paste', function() { setTimeout(resize, 0); });
        requestAnimationFrame(resize);
        window.addEventListener('load', resize);
        resize();
    };

    // Random link feedback — cycle through random dice faces while rolling
    var DICE_FACES = {
        1: ['c'],
        2: ['tl', 'br'],
        3: ['tl', 'c', 'br'],
        4: ['tl', 'tr', 'bl', 'br'],
        5: ['tl', 'tr', 'c', 'bl', 'br'],
        6: ['tl', 'tr', 'l', 'r', 'bl', 'br']
    };
    function setDiceFace(link, face) {
        link.querySelectorAll('.die-dot').forEach(function(dot) {
            dot.style.display = DICE_FACES[face].indexOf(dot.getAttribute('data-pos')) !== -1 ? '' : 'none';
        });
    }
    function getStoredDiceFace() {
        var f = parseInt(localStorage.getItem('diceFace') || '5', 10);
        return (f >= 1 && f <= 6) ? f : 5;
    }
    var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    document.querySelectorAll('a[href="/random"]').forEach(function(link) {
        var rollInterval = null;
        // A real die stays where it lands — show the last rolled face
        setDiceFace(link, getStoredDiceFace());
        link.addEventListener('click', function(e) {
            e.preventDefault();
            if (reduceMotion) { window.location.href = link.href; return; }
            link.classList.add('loading');
            link.style.pointerEvents = 'none';
            var startFace = getStoredDiceFace();
            var lastFace = startFace;
            rollInterval = setInterval(function() {
                var face;
                do { face = Math.floor(Math.random() * 6) + 1; } while (face === lastFace);
                lastFace = face;
                setDiceFace(link, face);
            }, 100);
            setTimeout(function() {
                // Guarantee the roll ends on a different face than it started
                if (lastFace === startFace) {
                    do { lastFace = Math.floor(Math.random() * 6) + 1; } while (lastFace === startFace);
                    setDiceFace(link, lastFace);
                }
                localStorage.setItem('diceFace', lastFace);
                window.location.href = link.href;
            }, 550);
        });
        link.resetDice = function() {
            if (rollInterval) { clearInterval(rollInterval); rollInterval = null; }
            setDiceFace(link, getStoredDiceFace());
        };
    });

    // Reset random button state when returning via browser back (bfcache)
    window.addEventListener('pageshow', function(e) {
        if (e.persisted) {
            document.querySelectorAll('a[href="/random"]').forEach(function(link) {
                link.classList.remove('loading');
                link.style.pointerEvents = '';
                if (link.resetDice) link.resetDice();
            });
        }
    });

    // Publishing button feedback
    var addForms = document.querySelectorAll('form[action="/add"]');
    addForms.forEach(function(form) {
        form.addEventListener('submit', function() {
            var btn = form.querySelector('button[type="submit"]');
            if (btn) { btn.textContent = 'Posting...'; btn.disabled = true; }
        });
    });

    // Update Post feedback — runs only after native validation accepts the form
    var editForms = document.querySelectorAll('form[action^="/edit/"]');
    editForms.forEach(function(form) {
        form.addEventListener('submit', function() {
            var btn = form.querySelector('button[type="submit"]');
            if (btn) { btn.textContent = 'Updating...'; btn.disabled = true; }
        });
    });

    // Small inline status line near an action (replaces alert())
    function showInlineError(form, message) {
        var el = form ? form.querySelector('[data-inline-status]') : null;
        if (!el) return;
        el.textContent = message;
        el.classList.add('is-error');
    }

    // Delete handler
    window.handleDelete = function(form) {
        var btn = form.querySelector('.delete-btn');
        // If already confirming, proceed with delete
        if (btn && btn.dataset.confirming === 'true') {
            btn.textContent = 'deleting...';
            btn.disabled = true;
            var entry = form.closest('.entry');
            var isArticle = form.action.indexOf('/articles/') !== -1;
            fetch(form.action, { method: 'POST', headers: { 'X-Requested-With': 'XMLHttpRequest' } })
            .then(function(response) {
                if (!response.ok) throw new Error('Delete failed');
                if (isArticle) {
                    var listItem = form.closest('.article-list-item');
                    if (listItem) {
                        listItem.style.transition = 'opacity 0.2s ease, max-height 0.2s ease, margin 0.2s ease, padding 0.2s ease';
                        listItem.style.opacity = '0';
                        setTimeout(function() { listItem.style.maxHeight = '0'; listItem.style.marginBottom = '0'; listItem.style.paddingBottom = '0'; listItem.style.overflow = 'hidden'; }, 50);
                        setTimeout(function() { listItem.remove(); }, 250);
                    } else {
                        window.location.href = '/articles';
                    }
                } else if (entry) {
                    entry.style.transition = 'opacity 0.2s ease, max-height 0.2s ease, margin 0.2s ease, padding 0.2s ease';
                    entry.style.opacity = '0';
                    setTimeout(function() { entry.style.maxHeight = '0'; entry.style.marginBottom = '0'; entry.style.paddingBottom = '0'; entry.style.overflow = 'hidden'; }, 50);
                    setTimeout(function() { entry.remove(); }, 250);
                }
            })
            .catch(function() {
                if (btn) { btn.textContent = 'delete'; btn.disabled = false; btn.dataset.confirming = ''; }
                showInlineError(form, 'Could not delete. Please try again.');
            });
            return false;
        }
        // First click: show "Confirm" text
        if (btn) {
            btn.textContent = 'Confirm';
            btn.dataset.confirming = 'true';
            // Reset after 3 seconds if not confirmed
            setTimeout(function() {
                if (btn.dataset.confirming === 'true') {
                    btn.textContent = 'delete';
                    btn.dataset.confirming = '';
                }
            }, 3000);
        }
        return false;
    };

    // Unpublish handler
    window.handleUnpublish = function(form) {
        var btn = form.querySelector('.unpublish-btn');
        if (btn && btn.dataset.confirming === 'true') {
            btn.textContent = 'unpublishing...';
            btn.disabled = true;
            fetch(form.action, { method: 'POST', headers: { 'X-Requested-With': 'XMLHttpRequest' } })
            .then(function(response) {
                if (!response.ok) throw new Error('Unpublish failed');
                var listItem = form.closest('.article-list-item');
                if (listItem) {
                    // Add draft badge next to the article name
                    var titleDiv = listItem.querySelector('.article-list-title');
                    if (titleDiv && !titleDiv.querySelector('.draft-badge')) {
                        var badge = document.createElement('span');
                        badge.className = 'draft-badge';
                        badge.textContent = 'draft';
                        titleDiv.appendChild(badge);
                    }
                    // Remove the unpublish form
                    form.remove();
                }
            })
            .catch(function() {
                if (btn) { btn.textContent = 'unpublish'; btn.disabled = false; btn.dataset.confirming = ''; }
                showInlineError(form, 'Could not unpublish. Please try again.');
            });
            return false;
        }
        if (btn) {
            btn.textContent = 'Confirm';
            btn.dataset.confirming = 'true';
            setTimeout(function() {
                if (btn.dataset.confirming === 'true') {
                    btn.textContent = 'unpublish';
                    btn.dataset.confirming = '';
                }
            }, 3000);
        }
        return false;
    };

    // Back to top
    var backToTop = document.getElementById('backToTop');
    if (backToTop) {
        backToTop.setAttribute('tabindex', '-1');
        function syncBackToTop() {
            var visible = window.scrollY > 500;
            backToTop.classList.toggle('visible', visible);
            backToTop.setAttribute('tabindex', visible ? '0' : '-1');
        }
        window.addEventListener('scroll', syncBackToTop);
        syncBackToTop();
        backToTop.addEventListener('click', function(e) {
            e.preventDefault();
            window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
            if (document.activeElement === backToTop) backToTop.blur();
        });
    }

    // Expand truncated posts: the body itself is the control, so a reader can tap
    // (or press Enter/Space on) the snippet to read the rest. No visible link.
    function expandPost(el) {
        if (!el || el.dataset.expanded === 'true') return;
        el.textContent = el.dataset.full;
        el.dataset.expanded = 'true';
        el.classList.remove('expandable-content');
        el.style.cursor = '';
        el.removeAttribute('tabindex');
        el.removeAttribute('role');
        el.removeAttribute('aria-expanded');
        el.removeAttribute('aria-label');
    }

    document.querySelectorAll('.expandable-content').forEach(function(el) {
        el.setAttribute('tabindex', '0');
        el.setAttribute('role', 'button');
        el.setAttribute('aria-expanded', 'false');
        el.setAttribute('aria-label', 'Read the full post');
        el.addEventListener('click', function() { expandPost(el); });
        el.addEventListener('keydown', function(e) {
            if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
                e.preventDefault();
                expandPost(el);
            }
        });
    });

    // In-app confirmation bar — replaces confirm() and beforeunload warnings.
    // It stays visible until the reader chooses, and never blocks the page.
    var discardBar = null;
    var discardAction = null;
    function ensureDiscardBar() {
        if (discardBar) return discardBar;
        discardBar = document.createElement('div');
        discardBar.className = 'discard-bar';
        discardBar.setAttribute('role', 'group');
        discardBar.setAttribute('aria-live', 'assertive');
        discardBar.innerHTML = '<span class="discard-bar-text"></span>' +
            '<button type="button" class="discard-bar-leave">discard</button>' +
            '<button type="button" class="discard-bar-stay">stay</button>';
        document.body.appendChild(discardBar);
        discardBar.querySelector('.discard-bar-stay').addEventListener('click', hideDiscardBar);
        discardBar.querySelector('.discard-bar-leave').addEventListener('click', function() {
            var action = discardAction;
            hideDiscardBar();
            if (action) action();
        });
        document.addEventListener('keydown', function(e) {
            if (e.key === 'Escape' && discardBar && discardBar.classList.contains('open')) {
                e.preventDefault();
                hideDiscardBar();
            }
        });
        return discardBar;
    }
    function hideDiscardBar() {
        if (!discardBar) return;
        discardBar.classList.remove('open');
        discardAction = null;
    }
    window.showDiscardPrompt = function(message, onDiscard) {
        var bar = ensureDiscardBar();
        bar.querySelector('.discard-bar-text').textContent = message || 'You have unsaved changes. Discard them?';
        discardAction = onDiscard;
        bar.classList.add('open');
        bar.querySelector('.discard-bar-stay').focus();
    };

    if ('serviceWorker' in navigator) { navigator.serviceWorker.register('/sw.js'); }

    // App update prompt: check the server version and offer a real full reload.
    (function initAppUpdatePrompt() {
        var UPDATE_RELOAD_WATCHDOG_MS = 5000;
        var UPDATE_DISMISS_KEY = 'scrawl-update-dismissed-version';
        var UPDATE_TIMEOUT_HINT_HTML = 'Reload is taking too long. Tap <strong>Reload now</strong> again, or close and reopen Scrawl.';
        var UPDATE_OFFLINE_HINT_HTML = 'You’re offline. Keep using Scrawl and dismiss this if you want — Reload now will work when you’re back online.';
        function readDismissedVersion() {
            try { return window.sessionStorage ? String(window.sessionStorage.getItem(UPDATE_DISMISS_KEY) || '') : ''; } catch (error) { return ''; }
        }
        function writeDismissedVersion(version) {
            try {
                if (!window.sessionStorage) return;
                if (version) window.sessionStorage.setItem(UPDATE_DISMISS_KEY, String(version));
                else window.sessionStorage.removeItem(UPDATE_DISMISS_KEY);
            } catch (error) { /* private mode: in-memory dismissal still applies */ }
        }
        var meta = document.querySelector('meta[name="app-version"]');
        var loadedVersion = meta ? String(meta.getAttribute('content') || '').trim() : '';
        if (!loadedVersion) return;
        var updateState = { version: '', dismissedVersion: readDismissedVersion(), dismissed: false, checking: false, reloading: false, overlay: null, ready: null, reloadWatchdog: null };
        if (updateState.dismissedVersion === loadedVersion) { updateState.dismissedVersion = ''; writeDismissedVersion(''); }
        function markButtonBusy(button) {
            if (!button) return;
            if (!button.dataset.idleLabel) button.dataset.idleLabel = button.textContent;
            button.textContent = button.dataset.busyLabel || 'Reloading…';
            button.setAttribute('aria-busy', 'true');
        }
        function clearButtonBusy(button) {
            if (!button) return;
            if (button.dataset.idleLabel) button.textContent = button.dataset.idleLabel;
            button.removeAttribute('aria-busy');
        }
        function ensureUi() {
            if (updateState.overlay) return;
            var overlay = document.createElement('div');
            overlay.className = 'app-update-overlay';
            overlay.hidden = true;
            overlay.innerHTML = '<div class="app-update-card" role="alertdialog" aria-modal="true" aria-labelledby="app-update-title" aria-describedby="app-update-desc">' +
                '<h2 id="app-update-title">Scrawl updated</h2>' +
                '<p id="app-update-desc">A new version is ready. Reload to get the latest features and fixes. If you are typing unsaved text, finish it first — reloading clears it.</p>' +
                '<p class="app-update-reload-hint" data-update-reload-hint hidden>Reload is taking too long. Tap <strong>Reload now</strong> again, or close and reopen Scrawl.</p>' +
                '<div class="app-update-actions"><button type="button" class="app-update-later">Later</button><button type="button" class="app-update-reload" data-busy-label="Reloading…">Reload now</button></div></div>';
            document.body.appendChild(overlay);
            var ready = document.createElement('button');
            ready.type = 'button';
            ready.className = 'app-update-ready';
            ready.hidden = true;
            ready.textContent = 'Update ready — Reload';
            ready.setAttribute('data-busy-label', 'Reloading…');
            document.body.appendChild(ready);
            overlay.querySelector('.app-update-later').addEventListener('click', dismissPrompt);
            overlay.querySelector('.app-update-reload').addEventListener('click', hardReload);
            ready.addEventListener('click', hardReload);
            updateState.overlay = overlay;
            updateState.ready = ready;
        }
        function typingNow() {
            var active = document.activeElement;
            if (!active) return false;
            var tag = active.tagName ? active.tagName.toLowerCase() : '';
            return tag === 'input' || tag === 'textarea' || tag === 'select' || active.isContentEditable === true || isEditingTarget(active);
        }
        function showPrompt(version) {
            if (!version || String(version) === loadedVersion) return;
            if (updateState.version && updateState.version !== String(version)) {
                updateState.dismissed = false;
                updateState.dismissedVersion = '';
                writeDismissedVersion('');
                if (updateState.overlay) {
                    var oldHint = updateState.overlay.querySelector('[data-update-reload-hint]');
                    if (oldHint) oldHint.hidden = true;
                }
            }
            updateState.version = String(version);
            ensureUi();
            if (updateState.reloading) return;
            if (updateState.dismissedVersion === updateState.version) updateState.dismissed = true;
            if (updateState.dismissed) {
                updateState.overlay.hidden = true;
                updateState.ready.hidden = false;
                return;
            }
            updateState.overlay.hidden = false;
            updateState.ready.hidden = true;
            var hint = updateState.overlay.querySelector('[data-update-reload-hint]');
            if (hint) {
                hint.innerHTML = UPDATE_TIMEOUT_HINT_HTML;
                hint.hidden = true;
            }
            if (!typingNow()) {
                var button = updateState.overlay.querySelector('.app-update-reload');
                if (button) button.focus({ preventScroll: true });
            }
        }
        function restoreUpdateButtons() {
            ensureUi();
            var modal = updateState.overlay;
            var reloadButton = modal ? modal.querySelector('.app-update-reload') : null;
            if (reloadButton) {
                reloadButton.disabled = false;
                clearButtonBusy(reloadButton);
            }
            var ready = updateState.ready;
            if (ready) {
                ready.disabled = false;
                clearButtonBusy(ready);
            }
        }
        function cancelUpdateReloadAttempt() {
            updateState.reloading = false;
            if (updateState.reloadWatchdog) {
                window.clearTimeout(updateState.reloadWatchdog);
                updateState.reloadWatchdog = null;
            }
            if (typeof clearReloadParamFromUrl === 'function') clearReloadParamFromUrl();
            restoreUpdateButtons();
        }
        function dismissPrompt() {
            if (!updateState.overlay || updateState.overlay.hidden) return;
            cancelUpdateReloadAttempt();
            updateState.dismissed = true;
            updateState.dismissedVersion = updateState.version ? String(updateState.version) : '';
            writeDismissedVersion(updateState.dismissedVersion);
            updateState.overlay.hidden = true;
            var hint = updateState.overlay.querySelector('[data-update-reload-hint]');
            if (hint) hint.hidden = true;
            updateState.ready.hidden = false;
        }
        function activateRegistration(registration) {
            function skipWaiting(worker) {
                if (!worker || typeof worker.postMessage !== 'function') return;
                try { worker.postMessage({ type: 'SKIP_WAITING' }); } catch (error) {}
            }
            if (registration.waiting) skipWaiting(registration.waiting);
            var installing = registration.installing;
            if (installing) {
                if (installing.state === 'installed') skipWaiting(installing);
                else if (typeof installing.addEventListener === 'function') {
                    installing.addEventListener('statechange', function() {
                        if (installing.state === 'installed') skipWaiting(installing);
                    });
                }
            }
        }
        function clearReloadParamFromUrl() {
            try {
                var url = new URL(location.href);
                if (!url.searchParams.has('_scrawl_reload')) return;
                url.searchParams.delete('_scrawl_reload');
                var clean = url.pathname + (url.search || '') + url.hash;
                if (window.history && typeof window.history.replaceState === 'function') {
                    window.history.replaceState(window.history.state, '', clean);
                }
            } catch (error) {
                /* keep the URL if history is unavailable */
            }
        }
        function resetUpdateReloadState() {
            cancelUpdateReloadAttempt();
            var modal = updateState.overlay;
            var hint = modal ? modal.querySelector('[data-update-reload-hint]') : null;
            if (updateState.dismissed || (updateState.version && updateState.dismissedVersion === updateState.version)) {
                if (modal) modal.hidden = true;
                if (!updateState.dismissed && updateState.version && updateState.dismissedVersion === updateState.version) updateState.dismissed = true;
                if (updateState.ready) updateState.ready.hidden = false;
                if (hint) hint.hidden = true;
                return;
            }
            if (modal) {
                modal.hidden = false;
                if (hint) {
                    hint.innerHTML = UPDATE_TIMEOUT_HINT_HTML;
                    hint.hidden = false;
                }
                restoreUpdateButtons();
            }
        }
        function hardReload() {
            if (updateState.reloading) return;
            ensureUi();
            var modal = updateState.overlay;
            var hint = modal ? modal.querySelector('[data-update-reload-hint]') : null;
            var ready = updateState.ready;
            if (navigator.onLine === false) {
                if (modal && !modal.hidden) {
                    if (hint) {
                        hint.innerHTML = UPDATE_OFFLINE_HINT_HTML;
                        hint.hidden = false;
                    }
                } else if (ready) {
                    if (!ready._relayIdleLabel) ready._relayIdleLabel = ready.textContent;
                    ready.textContent = 'Offline — try again when online';
                    if (ready._relayOfflineTimer) window.clearTimeout(ready._relayOfflineTimer);
                    ready._relayOfflineTimer = window.setTimeout(function() {
                        ready._relayOfflineTimer = null;
                        if (ready.textContent === 'Offline — try again when online') ready.textContent = ready._relayIdleLabel || 'Update ready — Reload';
                    }, 2600);
                }
                return;
            }
            updateState.reloading = true;
            if (ready && ready._relayOfflineTimer) {
                window.clearTimeout(ready._relayOfflineTimer);
                ready._relayOfflineTimer = null;
                if (ready.textContent === 'Offline — try again when online') ready.textContent = ready._relayIdleLabel || 'Update ready — Reload';
            }
            var reloadButton = modal ? modal.querySelector('.app-update-reload') : null;
            if (hint) hint.hidden = true;
            if (reloadButton) {
                reloadButton.disabled = true;
                markButtonBusy(reloadButton);
            }
            if (ready) {
                ready.disabled = true;
                markButtonBusy(ready);
            }
            if ('serviceWorker' in navigator) {
                var targetVersion = updateState.version || loadedVersion;
                var swUrl = '/sw.js' + (targetVersion ? '?v=' + encodeURIComponent(targetVersion) : '');
                try {
                    navigator.serviceWorker.register(swUrl, { scope: '/' }).then(function(registration) {
                        activateRegistration(registration);
                        if (typeof registration.update === 'function') {
                            return registration.update().then(function() { activateRegistration(registration); }).catch(function() {});
                        }
                    }).catch(function() {});
                } catch (error) {
                    /* navigation still works if service workers are unavailable */
                }
            }
            if (updateState.reloadWatchdog) {
                window.clearTimeout(updateState.reloadWatchdog);
                updateState.reloadWatchdog = null;
            }
            updateState.reloadWatchdog = window.setTimeout(function() {
                updateState.reloadWatchdog = null;
                if (!updateState.reloading) return;
                resetUpdateReloadState();
            }, UPDATE_RELOAD_WATCHDOG_MS);
            var target = location.href;
            try {
                var next = new URL(location.href);
                next.searchParams.set('_scrawl_reload', String(Date.now()));
                target = next.href;
            } catch (error) {
                /* fall back to the current URL */
            }
            try {
                window.location.replace(target);
            } catch (error) {
                window.location.href = target;
            }
        }
        function checkVersion() {
            if (updateState.checking || updateState.reloading) return;
            updateState.checking = true;
            fetch('/api/version', { credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' } })
                .then(function(response) { return response.ok ? response.json() : null; })
                .then(function(data) { if (data && data.version) showPrompt(data.version); })
                .catch(function() {})
                .finally(function() { updateState.checking = false; });
        }
        document.addEventListener('keydown', function(event) {
            if (event.key === 'Escape' && updateState.overlay && !updateState.overlay.hidden) {
                event.preventDefault();
                dismissPrompt();
            }
        }, true);
        if ('serviceWorker' in navigator && navigator.serviceWorker && typeof navigator.serviceWorker.addEventListener === 'function') {
            navigator.serviceWorker.addEventListener('controllerchange', function() {
                if (updateState.reloading) return;
                checkVersion();
            });
        }
        document.addEventListener('visibilitychange', function() { if (!document.hidden) checkVersion(); });
        window.addEventListener('focus', checkVersion);
        window.addEventListener('pageshow', checkVersion);
        window.addEventListener('online', function() {
            var hint = updateState.overlay ? updateState.overlay.querySelector('[data-update-reload-hint]') : null;
            if (hint && hint.innerHTML === UPDATE_OFFLINE_HINT_HTML) hint.hidden = true;
            checkVersion();
        });
        window.addEventListener('offline', function() {
            var modal = updateState.overlay;
            var hint = modal ? modal.querySelector('[data-update-reload-hint]') : null;
            if (modal && !modal.hidden && hint) {
                hint.innerHTML = UPDATE_OFFLINE_HINT_HTML;
                hint.hidden = false;
            }
        });
        window.setInterval(function() { if (!document.hidden && !updateState.reloading) checkVersion(); }, 60000);
        clearReloadParamFromUrl();
        checkVersion();
    })();

})();
