const express = require('express');
const router = express.Router();
const { layoutTemplate } = require('../templates/layout');
const { getDb } = require('../db');
const { getBlogTitle, getOwnerName, getCopyright, getSettings, saveSettings, getOwnerUser } = require('../config');
const { requireOwner } = require('../middleware/auth');
const { escapeHtml } = require('../utils/html');
const apiKeys = require('../services/apiKeys');

// Settings page (owner only)
router.get('/settings', requireOwner, (req, res) => {
    const settings = getSettings();
    const ownerName = getOwnerName();
    const ownerUser = getOwnerUser();
    const blogTitle = getBlogTitle();
    const copyright = getCopyright();

    const bodyContent = `
        <div class="settings-container">
            <h2 style="font-size:1rem;font-weight:normal;color:var(--text-muted);margin-bottom:20px;">Settings</h2>

            <!-- Landing Page -->
            <div class="settings-section">
                <h3>Landing Page</h3>
                <p class="settings-hint">Choose what visitors see when they visit your site's home page.</p>
                <div class="settings-option">
                    <label class="${settings.postsEnabled ? '' : 'settings-disabled'}">
                        <input type="radio" name="landingPage" value="posts" ${settings.landingPage === 'posts' ? 'checked' : ''} ${settings.postsEnabled ? '' : 'disabled'}>
                        Posts
                        <span class="settings-desc">Short, quick thoughts with no title. Published instantly to your feed.</span>
                    </label>
                    <label class="${settings.articlesEnabled ? '' : 'settings-disabled'}">
                        <input type="radio" name="landingPage" value="articles" ${settings.landingPage === 'articles' ? 'checked' : ''} ${settings.articlesEnabled ? '' : 'disabled'}>
                        Articles
                        <span class="settings-desc">Long-form writing with titles, rich formatting, and draft support.</span>
                    </label>
                    <label>
                        <input type="radio" name="landingPage" value="custom" ${settings.landingPage === 'custom' ? 'checked' : ''}>
                        Custom
                        <span class="settings-desc">A single landing page of your own content, shown as your home page.</span>
                    </label>
                </div>
            </div>

            <!-- Owner Home -->
            <div class="settings-section">
                <h3>Owner Home Page</h3>
                <p class="settings-hint">Where you land when you open the app, instead of the public landing page.</p>
                <div class="settings-option">
                    <label>
                        <input type="radio" name="ownerHome" value="default" ${settings.ownerHome === 'default' || !settings.ownerHome ? 'checked' : ''}>
                        Same as visitors
                        <span class="settings-desc">Land on whatever home page visitors see.</span>
                    </label>
                    <label class="${settings.postsEnabled ? '' : 'settings-disabled'}">
                        <input type="radio" name="ownerHome" value="posts" ${settings.ownerHome === 'posts' ? 'checked' : ''} ${settings.postsEnabled ? '' : 'disabled'}>
                        Posts
                        <span class="settings-desc">Land directly on your posts feed, ready to write.</span>
                    </label>
                    <label class="${settings.articlesEnabled ? '' : 'settings-disabled'}">
                        <input type="radio" name="ownerHome" value="articles" ${settings.ownerHome === 'articles' ? 'checked' : ''} ${settings.articlesEnabled ? '' : 'disabled'}>
                        Articles
                        <span class="settings-desc">Land directly on your articles list, ready to write.</span>
                    </label>
                </div>
            </div>

            <!-- Content -->
            <div class="settings-section">
                <h3>Content</h3>
                <p class="settings-hint">Control which sections are visible on your site.</p>
                <div class="settings-option">
                    <label>
                        <input type="checkbox" id="postsEnabled" ${settings.postsEnabled ? 'checked' : ''}>
                        Enable posts
                        <span class="settings-desc">Show your quick posts feed. Disabling hides posts from the menu and home page.</span>
                    </label>
                    <label>
                        <input type="checkbox" id="articlesEnabled" ${settings.articlesEnabled ? 'checked' : ''}>
                        Enable articles
                        <span class="settings-desc">Show your long-form articles. Disabling hides articles from the menu and home page.</span>
                    </label>
                </div>
            </div>

            <!-- Features -->
            <div class="settings-section">
                <h3>Features</h3>
                <p class="settings-hint">Toggle interactive features on your site.</p>
                <div class="settings-option">
                    <label>
                        <input type="checkbox" id="commentsOnPostsEnabled" ${settings.commentsOnPostsEnabled ? 'checked' : ''}>
                        Enable comments on posts
                        <span class="settings-desc">Allow readers to comment on your posts. Disabling hides the comment link and discussion section.</span>
                    </label>
                    <label>
                        <input type="checkbox" id="commentsOnArticlesEnabled" ${settings.commentsOnArticlesEnabled ? 'checked' : ''}>
                        Enable comments on articles
                        <span class="settings-desc">Allow readers to comment on your articles. Disabling hides the discussion section.</span>
                    </label>
                    <label>
                        <input type="checkbox" id="contactEnabled" ${settings.contactEnabled ? 'checked' : ''}>
                        Enable contact page
                        <span class="settings-desc">Show your contact page so visitors can send you messages. Disabling hides it from the menu (messages are never deleted).</span>
                    </label>
                </div>
                <div style="display:flex;align-items:center;flex-wrap:wrap;gap:4px;margin-top:15px;">
                    <button type="button" class="comment-submit-btn" onclick="savePreferences(event)">Save preferences</button>
                    <span class="settings-status" id="preferencesStatus" role="status" aria-live="polite"></span>
                </div>
                <p class="settings-hint" style="margin:8px 0 0;">These four sections save together.</p>
            </div>

            <!-- Custom Pages -->
            <div class="settings-section">
                <h3>Custom Pages <span id="customPagesCount" style="font-weight:normal;color:var(--text-muted);font-size:0.85rem;"></span></h3>
                <p class="settings-hint">Add up to 5 pages with your own content. Each appears in the menu after Home and before Articles.</p>
                <div id="customPagesList" style="margin-top:12px;"></div>
                <div id="customPagesAdd" style="margin-top:14px;">
                    <div>
                        <input type="text" id="newCustomPageName" placeholder="e.g. About" maxlength="50" class="comment-author-input" style="max-width:100%;margin-bottom:4px;">
                        <p class="settings-hint" style="margin:0;font-size:0.78rem;">This name will appear in the menu (shown lowercased).</p>
                    </div>
                    <div style="display:flex;column-gap:8px;align-items:center;margin-top:15px;">
                        <button type="button" class="comment-submit-btn" id="addCustomPageBtn" onclick="addCustomPage()">Add page</button>
                        <span style="position:relative;display:inline-flex;">
                            <button type="button" class="comment-submit-btn" id="saveCustomPagesBtn" onclick="saveCustomPages(event)">Save</button>
                            <span class="settings-status" role="status" aria-live="polite" id="customPagesStatus" style="position:absolute;left:100%;top:50%;transform:translateY(-50%);white-space:nowrap;pointer-events:none;"></span>
                        </span>
                    </div>
                </div>
            </div>

            <!-- Theme -->
            <div class="settings-section">
                <h3>Theme</h3>
                <p class="settings-hint">Pick the light look for your site — every visitor sees it. Dark mode stays available to each visitor through the menu toggle.</p>
                <div class="settings-option">
                    <label>
                        <input type="radio" name="lightTheme" value="sepia" ${(settings.lightTheme || 'sepia') === 'sepia' ? 'checked' : ''}>
                        <span class="theme-swatch theme-swatch-sepia"></span>
                        Sepia
                        <span class="settings-desc">Warm paper tones — the classic Scrawl default.</span>
                    </label>
                    <label>
                        <input type="radio" name="lightTheme" value="white" ${settings.lightTheme === 'white' ? 'checked' : ''}>
                        <span class="theme-swatch theme-swatch-white"></span>
                        White
                        <span class="settings-desc">Clean, pure white.</span>
                    </label>
                    <label>
                        <input type="radio" name="lightTheme" value="pink" ${settings.lightTheme === 'pink' ? 'checked' : ''}>
                        <span class="theme-swatch theme-swatch-pink"></span>
                        Baby Pink
                        <span class="settings-desc">Soft pastel pink-lavender with plum text.</span>
                    </label>
                    <label>
                        <input type="radio" name="lightTheme" value="alice" ${settings.lightTheme === 'alice' ? 'checked' : ''}>
                        <span class="theme-swatch theme-swatch-alice"></span>
                        Alice Blue
                        <span class="settings-desc">Very light sky blue — airy and calm.</span>
                    </label>
                </div>
                <button type="button" class="comment-submit-btn" onclick="saveTheme()">Save</button>
                <span class="settings-status" id="themeStatus" role="status" aria-live="polite"></span>
            </div>

            <!-- Edit Title -->
            <div class="settings-section">
                <h3>Edit Title</h3>
                <p class="settings-hint">The title shown at the top of your site and in the browser tab.</p>
                <input type="text" id="settingsTitle" value="${escapeHtml(blogTitle)}" class="comment-author-input" style="max-width:100%;">
                <button type="button" class="comment-submit-btn" onclick="saveTitle()">Save</button>
                <span class="settings-status" id="titleStatus" role="status" aria-live="polite"></span>
            </div>

            <!-- Account -->
            <div class="settings-section">
                <h3>Account</h3>
                <p class="settings-hint">${ownerUser ? `Your login username is <b>${escapeHtml(ownerUser)}</b>. ` : 'No username yet — '}logging in requires this username and your password${ownerUser ? '' : ' once it\'s saved'}.</p>
                <input type="text" id="settingsUsername" value="${escapeHtml(ownerUser)}" placeholder="your-username" required minlength="3" maxlength="30" autocomplete="username" class="comment-author-input" style="max-width:100%;">
                <button type="button" class="comment-submit-btn" onclick="saveUsername()">Save</button>
                <span class="settings-status" id="usernameStatus" role="status" aria-live="polite"></span>
            </div>

            <!-- Edit Name -->
            <div class="settings-section">
                <h3>Edit Name</h3>
                <p class="settings-hint">Your display name, shown on your comments.</p>
                <input type="text" id="settingsName" value="${escapeHtml(ownerName)}" class="comment-author-input" style="max-width:100%;">
                <button type="button" class="comment-submit-btn" onclick="saveName()">Save</button>
                <span class="settings-status" id="nameStatus" role="status" aria-live="polite"></span>
            </div>

            <!-- Edit Footer -->
            <div class="settings-section">
                <h3>Edit Footer</h3>
                <p class="settings-hint">The copyright/footer text shown at the bottom of your site. You can use <b>bold</b>, <i>italic</i>, and links.</p>
                <div class="article-editor-toolbar" style="position:static;">
                    <button type="button" onclick="execFooterCmd('bold')" title="Bold"><b>B</b></button>
                    <button type="button" onclick="execFooterCmd('italic')" title="Italic"><i>I</i></button>
                    <button type="button" onclick="execFooterLink()" title="Insert link"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.72-1.71"></path></svg></button>
                </div>
                <div class="link-editor" id="footerLinkEditor">
                    <input type="text" id="footerLinkUrl" placeholder="https://example.com" aria-label="Footer link URL" autocomplete="off">
                    <button type="button" onclick="applyFooterLink()">apply</button>
                    <button type="button" onclick="closeFooterLink()">cancel</button>
                    <span class="link-editor-status" role="status" aria-live="polite"></span>
                </div>
                <div id="settingsFooter" class="article-content-editor footer-editor" contenteditable="true" aria-label="Footer text" data-placeholder="Footer text...">${copyright}</div>
                <div class="char-counter" id="footer-char-counter">0 / 2000 characters</div>
                <button type="button" class="comment-submit-btn" onclick="saveFooter()">Save</button>
                <span class="settings-status" id="footerStatus" role="status" aria-live="polite"></span>
            </div>

            <!-- Export -->
            <div class="settings-section">
                <h3>Export</h3>
                <p class="settings-hint">Download all your content as Markdown.</p>
                <a href="/api/export" class="btn btn-outline">Export Content</a>
            </div>

            <!-- API Keys -->
            <div class="settings-section" id="apiKeysSection">
                <h3>API Keys</h3>
                <p class="settings-hint">Let an external assistant read content, prepare drafts and make approved changes. Keys grant technical access only — review changes yourself.</p>

                <div class="api-key-block api-key-existing-block">
                    <h4 class="api-key-list-heading">Existing keys</h4>
                    <div id="apiKeysList"><p class="settings-hint" style="font-size:0.85rem;">Loading keys…</p></div>
                    <span class="settings-status" id="apiKeysStatus" role="status" aria-live="polite"></span>
                </div>

                <div class="api-key-block api-key-create-block">
                    <h4 class="api-key-list-heading">Create a key</h4>
                    <div id="apiKeyReveal" class="api-key-reveal" hidden>
                        <p class="api-key-reveal-title">Copy this key now — it is shown once and cannot be recovered.</p>
                        <code id="apiKeyRevealValue" class="api-key-secret"></code>
                        <div class="api-key-reveal-actions">
                            <button type="button" class="comment-submit-btn" onclick="copyApiKey(this)">Copy key</button>
                            <button type="button" class="back-link api-key-dismiss" onclick="dismissApiKeyReveal()">I saved it</button>
                        </div>
                        <p class="api-key-warning">Store it in your password manager or local secret store. Never put it in a URL, browser storage, screenshots or public code.</p>
                    </div>
                    <div class="api-key-create">
                        <label class="api-key-field-label" for="apiKeyLabel">Label</label>
                        <input type="text" id="apiKeyLabel" maxlength="60" placeholder="e.g. Writing assistant" class="comment-author-input api-key-label-input" autocomplete="off">
                        <label class="api-key-field-label" for="apiKeyExpiry">Expiry</label>
                        <select id="apiKeyExpiry" class="comment-author-input api-key-expiry">
                            <option value="0">Never</option>
                            <option value="7">7 days</option>
                            <option value="30">30 days</option>
                            <option value="90">90 days</option>
                            <option value="180">180 days</option>
                            <option value="365">365 days</option>
                        </select>
                        <div class="api-key-field-label" style="margin-top:14px;">Permissions</div>
                        <div class="api-key-scope-list" id="apiKeyScopes">
                            ${apiKeys.SCOPES.map(function(scope) {
                                const checked = apiKeys.READ_ONLY_SCOPES.includes(scope.name) ? 'checked' : '';
                                return `<label class="api-key-scope">
                                    <input type="checkbox" value="${escapeHtml(scope.name)}" ${checked}>
                                    <span class="api-key-scope-text">
                                        <span class="api-key-scope-name">${escapeHtml(scope.label)}</span>
                                        <span class="settings-desc">${escapeHtml(scope.description)}</span>
                                    </span>
                                </label>`;
                            }).join('')}
                        </div>
                        <div class="api-key-create-actions">
                            <button type="button" class="comment-submit-btn" id="createApiKeyBtn" onclick="createApiKey()">Create key</button>
                            <span class="settings-status" id="apiKeyStatus" aria-live="polite"></span>
                        </div>
                    </div>
                </div>

                <div class="api-key-block api-key-activity-block">
                    <h4 class="api-key-list-heading">Recent API activity</h4>
                    <div id="apiKeyAudit"><p class="settings-hint" style="font-size:0.85rem;">Loading activity…</p></div>
                </div>
            </div>


            <p style="margin-top:30px;"><a href="/" class="back-link">&larr; back to home</a></p>
        </div>

        <script>
        // Landing page settings
        var landingRadios = document.querySelectorAll('input[name="landingPage"]');
        var postsEnabled = document.getElementById('postsEnabled');
        var articlesEnabled = document.getElementById('articlesEnabled');
        var commentsOnPostsEnabled = document.getElementById('commentsOnPostsEnabled');
        var commentsOnArticlesEnabled = document.getElementById('commentsOnArticlesEnabled');
        var contactEnabled = document.getElementById('contactEnabled');

        // Theme (light variant) — live preview on the page while choosing
        var themeRadios = document.querySelectorAll('input[name="lightTheme"]');
        themeRadios.forEach(function(radio) {
            radio.addEventListener('change', function() {
                if (this.value === 'sepia') {
                    document.documentElement.removeAttribute('data-light');
                } else {
                    document.documentElement.setAttribute('data-light', this.value);
                }
                document.documentElement.style.backgroundColor = getComputedStyle(document.documentElement).getPropertyValue('--bg-body').trim();
            });
        });

        function updateLandingOptions() {
            var postsRadio = document.querySelector('input[name="landingPage"][value="posts"]');
            var articlesRadio = document.querySelector('input[name="landingPage"][value="articles"]');
            var customRadio = document.querySelector('input[name="landingPage"][value="custom"]');
            var postsLabel = postsRadio.closest('label');
            var articlesLabel = articlesRadio.closest('label');

            postsRadio.disabled = !postsEnabled.checked;
            articlesRadio.disabled = !articlesEnabled.checked;
            postsLabel.classList.toggle('settings-disabled', !postsEnabled.checked);
            articlesLabel.classList.toggle('settings-disabled', !articlesEnabled.checked);

            // If the currently selected option is now disabled, force custom
            var selected = document.querySelector('input[name="landingPage"]:checked');
            if (selected && selected.disabled) {
                customRadio.checked = true;
            }

            // Owner home page options mirror the same enabled/disabled state
            var ownerPostsRadio = document.querySelector('input[name="ownerHome"][value="posts"]');
            var ownerArticlesRadio = document.querySelector('input[name="ownerHome"][value="articles"]');
            var ownerDefaultRadio = document.querySelector('input[name="ownerHome"][value="default"]');
            var ownerPostsLabel = ownerPostsRadio.closest('label');
            var ownerArticlesLabel = ownerArticlesRadio.closest('label');

            ownerPostsRadio.disabled = !postsEnabled.checked;
            ownerArticlesRadio.disabled = !articlesEnabled.checked;
            ownerPostsLabel.classList.toggle('settings-disabled', !postsEnabled.checked);
            ownerArticlesLabel.classList.toggle('settings-disabled', !articlesEnabled.checked);

            // If the owner's selected home is now disabled, fall back to "Same as visitors"
            var ownerSelected = document.querySelector('input[name="ownerHome"]:checked');
            if (ownerSelected && ownerSelected.disabled) {
                ownerDefaultRadio.checked = true;
            }
        }
        postsEnabled.addEventListener('change', updateLandingOptions);
        articlesEnabled.addEventListener('change', updateLandingOptions);
        updateLandingOptions();

        function updateMenuVisibility() {
            var showPosts = postsEnabled.checked;
            var showArticles = articlesEnabled.checked;
            var showContact = contactEnabled.checked;
            // Desktop dropdown + mobile drawer menu items
            document.querySelectorAll('[data-menu="posts"], [data-menu="archive"], [data-menu="rss-posts"]').forEach(function(el) {
                el.style.display = showPosts ? '' : 'none';
            });
            document.querySelectorAll('[data-menu="articles"], [data-menu="rss-articles"]').forEach(function(el) {
                el.style.display = showArticles ? '' : 'none';
            });
            document.querySelectorAll('[data-menu="contact"]').forEach(function(el) {
                el.style.display = showContact ? '' : 'none';
            });
        }

        // Feedback on the save button itself (matching posts/articles), leaving
        // the status span for validation errors only.
        function setStatus(id, text, isError) {
            var el = document.getElementById(id);
            if (!el) return;
            el.textContent = text;
            el.classList.toggle('is-error', !!isError);
            el.style.color = '';
            if (!isError) {
                setTimeout(function() { el.textContent = ''; }, 2000);
            }
        }

        function setBtn(btn, label, disabled) {
            if (btn) { btn.textContent = label; btn.disabled = !!disabled; }
        }

        function savePreferences(e) {
            var landingPage = document.querySelector('input[name="landingPage"]:checked').value;
            var ownerHome = document.querySelector('input[name="ownerHome"]:checked').value;
            var btn = (e && e.target) ? e.target : (typeof event !== 'undefined' ? event.target : null);
            var original = btn ? btn.textContent : '';
            setBtn(btn, 'Saving...', true);
            fetch('/api/settings', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    landingPage: landingPage,
                    ownerHome: ownerHome,
                    postsEnabled: postsEnabled.checked,
                    articlesEnabled: articlesEnabled.checked,
                    commentsOnPostsEnabled: commentsOnPostsEnabled.checked,
                    commentsOnArticlesEnabled: commentsOnArticlesEnabled.checked,
                    contactEnabled: contactEnabled.checked
                })
            })
            .then(function(r) { return r.json(); })
            .then(function(data) {
                if (data.success) {
                    updateMenuVisibility();
                    setBtn(btn, 'Saved', false);
                }
                else { setBtn(btn, 'Failed', false); }
                setTimeout(function() { setBtn(btn, original, false); }, 2000);
            })
            .catch(function() {
                setBtn(btn, 'Failed', false);
                setTimeout(function() { setBtn(btn, original, false); }, 2000);
            });
        }
        updateMenuVisibility();

        // Theme — saves only when its own button is clicked; radio changes are preview-only
        function saveTheme() {
            var lightTheme = document.querySelector('input[name="lightTheme"]:checked').value;
            var btn = event.target;
            var original = btn ? btn.textContent : '';
            setBtn(btn, 'Saving...', true);
            fetch('/api/settings', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ lightTheme: lightTheme })
            })
            .then(function(r) { return r.json(); })
            .then(function(data) {
                if (data.success) { setBtn(btn, 'Saved', false); }
                else { setBtn(btn, 'Failed', false); }
                setTimeout(function() { setBtn(btn, original, false); }, 2000);
            })
            .catch(function() {
                setBtn(btn, 'Failed', false);
                setTimeout(function() { setBtn(btn, original, false); }, 2000);
            });
        }

        // Username
        function saveUsername() {
            var username = document.getElementById('settingsUsername').value.trim();
            if (!username) { setStatus('usernameStatus', 'Username cannot be empty.', true); return; }
            var btn = event.target;
            var original = btn ? btn.textContent : '';
            setBtn(btn, 'Saving...', true);
            fetch('/api/owner-user', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ username: username })
            })
            .then(function(r) { return r.json(); })
            .then(function(data) {
                if (data.success) { setBtn(btn, 'Saved', false); }
                else {
                    setBtn(btn, 'Failed', false);
                    if (data.error) setStatus('usernameStatus', data.error, true);
                }
                setTimeout(function() { setBtn(btn, original, false); }, 2000);
            })
            .catch(function() {
                setBtn(btn, 'Failed', false);
                setTimeout(function() { setBtn(btn, original, false); }, 2000);
            });
        }

        // Title
        function saveTitle() {
            var title = document.getElementById('settingsTitle').value.trim();
            if (!title) { setStatus('titleStatus', 'Title cannot be empty.', true); return; }
            var btn = event.target;
            var original = btn ? btn.textContent : '';
            setBtn(btn, 'Saving...', true);
            fetch('/api/blog-title', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ title: title })
            })
            .then(function(r) { return r.json(); })
            .then(function(data) {
                if (data.success) {
                    // Update the header title and browser tab in real time
                    var blogTitleEl = document.getElementById('blogTitle');
                    if (blogTitleEl) blogTitleEl.textContent = data.title;
                    document.title = data.title;
                    setBtn(btn, 'Saved', false);
                }
                else { setBtn(btn, 'Failed', false); }
                setTimeout(function() { setBtn(btn, original, false); }, 2000);
            })
            .catch(function() {
                setBtn(btn, 'Failed', false);
                setTimeout(function() { setBtn(btn, original, false); }, 2000);
            });
        }

        // Name
        function saveName() {
            var name = document.getElementById('settingsName').value.trim();
            if (!name) { setStatus('nameStatus', 'Name cannot be empty.', true); return; }
            var btn = event.target;
            var original = btn ? btn.textContent : '';
            setBtn(btn, 'Saving...', true);
            fetch('/api/owner-name', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name: name })
            })
            .then(function(r) { return r.json(); })
            .then(function(data) {
                if (data.success) {
                    // Update any owner comment author names in real time
                    document.querySelectorAll('.comment-author').forEach(function(el) {
                        if (el.dataset.isOwner === 'true') el.textContent = data.name;
                    });
                    setBtn(btn, 'Saved', false);
                }
                else { setBtn(btn, 'Failed', false); }
                setTimeout(function() { setBtn(btn, original, false); }, 2000);
            })
            .catch(function() {
                setBtn(btn, 'Failed', false);
                setTimeout(function() { setBtn(btn, original, false); }, 2000);
            });
        }

        // Footer
        var footerEditor = document.getElementById('settingsFooter');
        var footerCounter = document.getElementById('footer-char-counter');
        var FOOTER_MAX = 2000;

        function resizeFooter() {
            var s = window.scrollY;
            footerEditor.style.height = 'auto';
            footerEditor.style.height = footerEditor.scrollHeight + 'px';
            window.scrollTo(0, s);
        }

        function updateFooterCount() {
            var text = footerEditor.innerText || '';
            var chars = text.length;
            footerCounter.textContent = chars + ' / ' + FOOTER_MAX + ' characters';
            footerCounter.classList.toggle('is-error', chars > FOOTER_MAX);
        }
        footerEditor.addEventListener('input', function() {
            var text = footerEditor.innerText || '';
            if (text.length > FOOTER_MAX) {
                // Trim to the limit
                var sel = window.getSelection();
                var range = sel.getRangeAt(0);
                var node = range.startContainer;
                var offset = range.startOffset;
                // Remove extra characters
                var trimmed = text.slice(0, FOOTER_MAX);
                footerEditor.innerText = trimmed;
                // Restore cursor to end
                var newRange = document.createRange();
                newRange.selectNodeContents(footerEditor);
                newRange.collapse(false);
                sel.removeAllRanges();
                sel.addRange(newRange);
            }
            resizeFooter();
            updateFooterCount();
        });
        resizeFooter();
        updateFooterCount();

        function execFooterCmd(cmd) {
            document.execCommand(cmd, false, null);
            updateFooterCount();
        }
        var footerLinkRange = null;
        function execFooterLink() {
            var panel = document.getElementById('footerLinkEditor');
            var input = document.getElementById('footerLinkUrl');
            var sel = window.getSelection();
            footerLinkRange = (sel && sel.rangeCount) ? sel.getRangeAt(0).cloneRange() : null;
            panel.classList.add('open');
            input.value = '';
            input.focus();
        }
        function closeFooterLink() {
            var panel = document.getElementById('footerLinkEditor');
            var status = panel.querySelector('.link-editor-status');
            panel.classList.remove('open');
            status.textContent = '';
            status.classList.remove('is-error');
            footerLinkRange = null;
        }
        function applyFooterLink() {
            var panel = document.getElementById('footerLinkEditor');
            var input = document.getElementById('footerLinkUrl');
            var status = panel.querySelector('.link-editor-status');
            var url = input.value.trim();
            if (!url) { status.textContent = 'Enter a URL.'; status.classList.add('is-error'); input.focus(); return; }
            if (/^\s*javascript:/i.test(url)) { status.textContent = 'That link type is not allowed.'; status.classList.add('is-error'); input.focus(); return; }
            if (footerLinkRange) {
                var sel = window.getSelection();
                sel.removeAllRanges();
                sel.addRange(footerLinkRange);
                footerEditor.focus();
            }
            document.execCommand('createLink', false, url);
            updateFooterCount();
            closeFooterLink();
            footerEditor.focus();
        }
        document.getElementById('footerLinkUrl').addEventListener('keydown', function(e) {
            if (e.key === 'Enter') { e.preventDefault(); applyFooterLink(); }
            if (e.key === 'Escape') { e.preventDefault(); closeFooterLink(); footerEditor.focus(); }
        });
        function saveFooter() {
            var el = document.getElementById('settingsFooter');
            var text = el.innerHTML;
            var btn = event.target;
            var original = btn ? btn.textContent : '';
            setBtn(btn, 'Saving...', true);
            fetch('/api/copyright', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ text: text })
            })
            .then(function(r) { return r.json(); })
            .then(function(data) {
                if (data.success) {
                    // Update the rendered footer in real time
                    var footerEl = document.querySelector('.site-footer');
                    if (footerEl) footerEl.innerHTML = data.text;
                    setBtn(btn, 'Saved', false);
                }
                else { setBtn(btn, 'Failed', false); }
                setTimeout(function() { setBtn(btn, original, false); }, 2000);
            })
            .catch(function() {
                setBtn(btn, 'Failed', false);
                setTimeout(function() { setBtn(btn, original, false); }, 2000);
            });
        }

        // Custom Pages
        var customPagesData = ${JSON.stringify(settings.customPages || []).replace(/</g, '\\u003c')};
        var MAX_CUSTOM_PAGES = 5;
        function escapeCustomHtml(s){ return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
        function renderCustomPages(){
            var list = document.getElementById('customPagesList');
            var countEl = document.getElementById('customPagesCount');
            var addBtn = document.getElementById('addCustomPageBtn');
            var addWrap = document.getElementById('customPagesAdd');
            if(!list) return;
            countEl.textContent = '(' + customPagesData.length + '/' + MAX_CUSTOM_PAGES + ')';
            if(customPagesData.length >= MAX_CUSTOM_PAGES){
                if(addWrap) addWrap.style.display = 'none';
            } else {
                if(addWrap) addWrap.style.display = '';
                if(addBtn) addBtn.disabled = false;
            }
            if(customPagesData.length === 0){
                list.innerHTML = '<p class="settings-hint" style="font-size:0.85rem;">No custom pages yet. Add one below.</p>';
                return;
            }
            var html = '';
            for(var i=0;i<customPagesData.length;i++){
                var p = customPagesData[i];
                var upDisabled = i===0 ? ' disabled' : '';
                var downDisabled = i===customPagesData.length-1 ? ' disabled' : '';
                html += '<div class="custom-pages-row">'
                    + '<div class="custom-pages-input-wrap">'
                    + '<input type="text" value="' + escapeCustomHtml(p.name) + '" data-id="' + escapeCustomHtml(p.id) + '" maxlength="50" class="comment-author-input custom-page-name-input" style="max-width:100%;">'
                    + '</div>'
                    + '<div class="custom-pages-actions">'
                    + '<a href="/p/' + escapeCustomHtml(p.id) + '" target="_blank" class="back-link">view</a>'
                    + '<a href="/p/' + escapeCustomHtml(p.id) + '/edit" class="edit-link">edit</a>'
                    + '<button type="button" class="delete-btn" onclick="deleteCustomPage(\\'' + escapeCustomHtml(p.id).replace(/\'/g, "\\'") + '\\', this)">delete</button>'
                    + '<span class="custom-pages-sort">'
                    + '<button type="button" onclick="moveCustomPage(' + i + ',-1)"' + upDisabled + ' title="Move up">&uarr;</button>'
                    + '<button type="button" onclick="moveCustomPage(' + i + ',1)"' + downDisabled + ' title="Move down">&darr;</button>'
                    + '</span>'
                    + '</div>'
                    + '</div>';
            }
            list.innerHTML = html;
        }
        function addCustomPage(){
            var input = document.getElementById('newCustomPageName');
            var name = input ? input.value.trim() : '';
            var btn = document.getElementById('addCustomPageBtn');
            if(!name){ setStatus('customPagesStatus','Name is required.',true); if(input) input.focus(); return; }
            if(customPagesData.length >= MAX_CUSTOM_PAGES){ setStatus('customPagesStatus','Maximum '+MAX_CUSTOM_PAGES+' pages.',true); return; }
            var original = btn ? btn.textContent : '';
            setBtn(btn,'Adding...',true);
            fetch('/api/custom-pages',{
                method:'POST',
                headers:{'Content-Type':'application/json'},
                body: JSON.stringify({ name: name, content: '' })
            }).then(function(r){ return r.json(); }).then(function(data){
                if(data.success){
                    customPagesData.push({ id: data.id, name: name, content: '' });
                    if(input) input.value='';
                    renderCustomPages();
                    rebuildCustomPageMenus();
                    setBtn(btn, original, false);
                    setStatus('customPagesStatus','',false);
                } else {
                    setBtn(btn,'Failed',false);
                    setStatus('customPagesStatus', data.error||'Failed', false);
                    setTimeout(function(){ setBtn(btn, original, false); },2000);
                }
            }).catch(function(){
                setBtn(btn,'Failed',false);
                setTimeout(function(){ setBtn(btn, original, false); },2000);
            });
        }
        function rebuildCustomPageMenus(){
            var containers = document.querySelectorAll('#menuDropdown, #mobileMenu');
            containers.forEach(function(container){
                var existing = container.querySelectorAll('a[data-menu="custom-page"]');
                existing.forEach(function(el){ el.remove(); });
                var homeLink = container.querySelector('a[href="/"]');
                var insertAfter = homeLink;
                customPagesData.forEach(function(p){
                    var a = document.createElement('a');
                    a.href = '/p/' + p.id;
                    a.setAttribute('data-menu','custom-page');
                    a.textContent = String(p.name).toLowerCase();
                    if(insertAfter && insertAfter.nextSibling){
                        insertAfter.parentNode.insertBefore(a, insertAfter.nextSibling);
                    } else if(insertAfter){
                        insertAfter.parentNode.appendChild(a);
                    } else {
                        container.prepend(a);
                    }
                    insertAfter = a;
                });
            });
        }
        function saveCustomPages(e){
            var btn = (e && e.target) ? e.target : (typeof event !== 'undefined' ? event.target : null);
            var inputs = document.querySelectorAll('.custom-page-name-input');
            var changed = [];
            var hasEmpty = false;
            var emptyInput = null;
            inputs.forEach(function(input){
                var id = input.getAttribute('data-id');
                var newName = input.value.trim();
                var page = customPagesData.find(function(p){ return p.id===id; });
                if(!page) return;
                if(!newName){ hasEmpty = true; emptyInput = input; }
                else if(page.name !== newName){ changed.push({ id:id, newName:newName, input:input, page:page }); }
            });
            if(hasEmpty){
                setStatus('customPagesStatus','Name cannot be empty.',true);
                if(emptyInput){
                    var foundEmpty = customPagesData.find(function(p){ return p.id===emptyInput.getAttribute('data-id'); });
                    if(foundEmpty) emptyInput.value = foundEmpty.name;
                    emptyInput.focus();
                }
                return;
            }
            if(changed.length===0){ setStatus('customPagesStatus','No changes to save.',false); return; }
            var original = btn ? btn.textContent : '';
            setBtn(btn,'Saving...',true);
            var promises = changed.map(function(item){
                return fetch('/api/custom-pages/' + encodeURIComponent(item.id),{
                    method:'PUT',
                    headers:{'Content-Type':'application/json'},
                    body: JSON.stringify({ name: item.newName })
                }).then(function(r){ return r.json().then(function(data){ return { item:item, data:data }; }); });
            });
            Promise.all(promises).then(function(results){
                var failed = results.filter(function(r){ return !r.data.success; });
                if(failed.length===0){
                    changed.forEach(function(c){ c.page.name = c.newName; });
                    rebuildCustomPageMenus();
                    setBtn(btn,'Saved',false);
                    setTimeout(function(){ renderCustomPages(); setStatus('customPagesStatus','',false); setBtn(btn, original, false); }, 800);
                } else {
                    var firstFail = failed[0];
                    setBtn(btn,'Failed',false);
                    setStatus('customPagesStatus', firstFail.data.error||'Failed', false);
                    // revert failed inputs
                    failed.forEach(function(r){ r.item.input.value = r.item.page.name; });
                    // also commit successful ones
                    results.filter(function(r){ return r.data.success; }).forEach(function(r){ r.item.page.name = r.item.newName; });
                    rebuildCustomPageMenus();
                    renderCustomPages();
                    setTimeout(function(){ setBtn(btn, original, false); },2000);
                }
            }).catch(function(){
                setBtn(btn,'Failed',false);
                setStatus('customPagesStatus','Failed',false);
                setTimeout(function(){ setBtn(btn, original, false); },2000);
            });
        }
        function deleteCustomPage(id, el){
            if(el.dataset.confirming==='true'){
                el.textContent='deleting...';
                el.disabled = true;
                var pageRow = el.closest('.custom-pages-row');
                var pageCollapse = collapseRowUp(pageRow);
                fetch('/api/custom-pages/' + encodeURIComponent(id),{ method:'DELETE' })
                .then(function(r){ return r.json(); }).then(function(data){
                    if(data.success){
                        pageCollapse.done.then(function(){
                            customPagesData = customPagesData.filter(function(p){ return p.id!==id; });
                            renderCustomPages();
                            rebuildCustomPageMenus();
                        });
                    } else {
                        pageCollapse.cancel();
                        renderCustomPages();
                        rebuildCustomPageMenus();
                        setStatus('customPagesStatus', data.error||'Failed', false);
                    }
                }).catch(function(){
                    pageCollapse.cancel();
                    renderCustomPages();
                    rebuildCustomPageMenus();
                });
                return;
            }
            el.textContent='Confirm';
            el.dataset.confirming='true';
            setTimeout(function(){ if(el.dataset.confirming==='true'){ el.textContent='delete'; el.dataset.confirming=''; } },3000);
        }
        function moveCustomPage(index, dir){
            var newIndex = index + dir;
            if(newIndex<0 || newIndex>=customPagesData.length) return;
            var order = customPagesData.map(function(p){ return p.id; });
            var tmp = order[index]; order[index]=order[newIndex]; order[newIndex]=tmp;
            fetch('/api/custom-pages/reorder',{
                method:'PUT',
                headers:{'Content-Type':'application/json'},
                body: JSON.stringify({ order: order })
            }).then(function(r){ return r.json(); }).then(function(data){
                if(data.success){
                    var moved = customPagesData.splice(index,1)[0];
                    customPagesData.splice(newIndex,0,moved);
                    renderCustomPages();
                    rebuildCustomPageMenus();
                } else { setStatus('customPagesStatus', data.error||'Failed', false); }
            }).catch(function(){ setStatus('customPagesStatus','Failed',false); });
        }
        renderCustomPages();

        // Collapse a row out of the list before removing it, matching the
        // post/article/comment delete motion. Safe to cancel on request failure.
        var ROW_COLLAPSE_MS = 250;
        function collapseRowUp(row) {
            var settled = false;
            var timers = [];
            var resolveDone;
            var done = new Promise(function(resolve) { resolveDone = resolve; });
            function clearTimers() {
                timers.forEach(function(t) { clearTimeout(t); });
                timers = [];
            }
            function finish() {
                if (settled) return;
                settled = true;
                clearTimers();
                if (row && row.isConnected) row.remove();
                resolveDone(true);
            }
            function cancel() {
                if (settled) return false;
                settled = true;
                clearTimers();
                if (row) {
                    row.style.transition = '';
                    row.style.opacity = '';
                    row.style.maxHeight = '';
                    row.style.marginTop = '';
                    row.style.marginBottom = '';
                    row.style.paddingTop = '';
                    row.style.paddingBottom = '';
                    row.style.borderBottomWidth = '';
                    row.style.overflow = '';
                }
                resolveDone(false);
                return true;
            }
            if (!row || !row.isConnected) {
                finish();
                return { done: done, cancel: function() { return false; } };
            }
            if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
                finish();
                return { done: done, cancel: cancel };
            }
            row.style.overflow = 'hidden';
            row.style.maxHeight = row.offsetHeight + 'px';
            row.style.transition = 'opacity 0.2s ease, max-height 0.2s ease, margin 0.2s ease, padding 0.2s ease, border-bottom-width 0.2s ease';
            row.style.opacity = '0';
            timers.push(setTimeout(function() {
                if (settled) return;
                row.style.maxHeight = '0';
                row.style.marginTop = '0';
                row.style.marginBottom = '0';
                row.style.paddingTop = '0';
                row.style.paddingBottom = '0';
                row.style.borderBottomWidth = '0';
            }, 50));
            timers.push(setTimeout(finish, ROW_COLLAPSE_MS));
            return { done: done, cancel: cancel };
        }
        function apiKeyDomRow(id) {
            var list = document.getElementById('apiKeysList');
            if (!list) return null;
            var rows = list.querySelectorAll('.api-key-row[data-key-id]');
            for (var i = 0; i < rows.length; i++) {
                if (rows[i].getAttribute('data-key-id') === id) return rows[i];
            }
            return null;
        }
        function markApiKeyRowBusy(row, label) {
            if (!row) return;
            var btn = row.querySelector('[data-key-action]');
            if (btn) {
                btn.disabled = true;
                btn.setAttribute('aria-busy', 'true');
                btn.textContent = label;
            }
        }

        // API Keys
        var apiKeyScopesEl = document.getElementById('apiKeyScopes');
        var apiKeyDepends = {
            'articles:drafts:read': ['articles:read'],
            'articles:drafts:write': ['articles:drafts:read'],
            'articles:published:write': ['articles:read'],
            'articles:publish': ['articles:read'],
            'posts:publish': ['posts:read']
        };
        var API_KEY_CONFIRM_MS = 4000;
        var apiKeysState = {
            keys: [],
            loaded: false,
            loading: false,
            loadError: '',
            loadSeq: 0,
            mutationSeq: 0,
            pending: {}
        };
        var apiKeyAuditState = {
            events: [],
            loaded: false,
            loading: false,
            error: '',
            seq: 0
        };
        function apiKeyScopeInputs() {
            return apiKeyScopesEl ? Array.prototype.slice.call(apiKeyScopesEl.querySelectorAll('input[type="checkbox"]')) : [];
        }
        function syncApiKeyScopes(changed) {
            if (!changed || !apiKeyScopesEl) return;
            var scope = changed.value;
            if (changed.checked) {
                (apiKeyDepends[scope] || []).forEach(function(dep) {
                    var el = apiKeyScopesEl.querySelector('input[value="' + dep + '"]');
                    if (el && !el.checked) { el.checked = true; syncApiKeyScopes(el); }
                });
            } else {
                apiKeyScopeInputs().forEach(function(el) {
                    if ((apiKeyDepends[el.value] || []).indexOf(scope) !== -1 && el.checked) {
                        el.checked = false;
                        syncApiKeyScopes(el);
                    }
                });
            }
        }
        if (apiKeyScopesEl) {
            apiKeyScopesEl.addEventListener('change', function(e) {
                if (e.target && e.target.type === 'checkbox') syncApiKeyScopes(e.target);
            });
        }
        function apiKeyDate(ms) {
            if (!ms) return '—';
            try { return new Date(ms).toLocaleString(); } catch (e) { return '—'; }
        }
        function apiKeyStatus(text, isError) {
            var el = document.getElementById('apiKeyStatus');
            if (!el) return;
            el.textContent = text || '';
            el.classList.toggle('is-error', !!isError);
            el.style.color = '';
        }
        function setApiKeysStatus(text, isError) {
            var el = document.getElementById('apiKeysStatus');
            if (!el) return;
            el.textContent = text || '';
            el.classList.toggle('is-error', !!isError);
            if (!isError && text) {
                var expected = text;
                setTimeout(function() {
                    if (el.textContent === expected) {
                        el.textContent = '';
                        el.classList.remove('is-error');
                    }
                }, 4000);
            }
        }
        function apiKeyStatusOf(k) {
            if (k.revokedAt) return 'revoked';
            if (k.expiresAt && k.expiresAt <= Date.now()) return 'expired';
            return 'active';
        }
        function apiKeyFind(id) {
            for (var i = 0; i < apiKeysState.keys.length; i++) {
                if (apiKeysState.keys[i].id === id) return apiKeysState.keys[i];
            }
            return null;
        }
        function apiKeyErrorHtml(message, retryHandler) {
            return '<div class="api-key-load-error">'
                + '<span class="settings-hint is-error">' + escapeCustomHtml(message) + '</span>'
                + '<button type="button" class="back-link api-key-retry" onclick="' + retryHandler + '()">Retry</button>'
                + '</div>';
        }
        function apiKeyRowHtml(k) {
            var status = apiKeyStatusOf(k);
            var scopes = (k.scopes || []).length ? (k.scopes || []).join(' · ') : 'no permissions';
            var metaHtml = (status === 'revoked'
                ? 'revoked ' + escapeCustomHtml(apiKeyDate(k.revokedAt)) + ' &middot; '
                : '')
                + 'created ' + escapeCustomHtml(apiKeyDate(k.createdAt))
                + ' &middot; last used ' + escapeCustomHtml(k.lastUsedAt ? apiKeyDate(k.lastUsedAt) : 'never')
                + ' &middot; expires ' + escapeCustomHtml(k.expiresAt ? apiKeyDate(k.expiresAt) : 'never');
            var actionHtml;
            if (apiKeysState.pending[k.id] === 'revoking') {
                actionHtml = '<button type="button" class="delete-btn" disabled aria-busy="true">Revoking…</button>';
            } else if (status === 'revoked') {
                actionHtml = '<button type="button" class="delete-btn" data-key-id="' + escapeCustomHtml(k.id) + '" data-key-action="delete" onclick="deleteApiKey(this)">Delete permanently</button>';
            } else {
                actionHtml = '<button type="button" class="delete-btn" data-key-id="' + escapeCustomHtml(k.id) + '" data-key-action="revoke" onclick="revokeApiKey(this)">revoke</button>';
            }
            return '<div class="api-key-row' + (status === 'active' ? ' api-key-row-active' : ' api-key-row-inactive api-key-row-' + status) + '" data-key-id="' + escapeCustomHtml(k.id) + '" data-key-status="' + status + '">'
                + '<div class="api-key-row-main">'
                + '<div class="api-key-row-title">' + escapeCustomHtml(k.label)
                + ' <span class="api-key-badge api-key-badge-' + status + '">' + status + '</span></div>'
                + '<div class="api-key-meta">' + escapeCustomHtml(k.masked || '') + '</div>'
                + '<div class="api-key-meta">' + escapeCustomHtml(scopes) + '</div>'
                + '<div class="api-key-meta">' + metaHtml + '</div>'
                + '</div>'
                + '<div class="api-key-row-actions">' + actionHtml + '</div>'
                + '</div>';
        }
        function renderApiKeys(keys) {
            var list = document.getElementById('apiKeysList');
            if (!list) return;
            if (Array.isArray(keys)) {
                apiKeysState.keys = keys;
                apiKeysState.loaded = true;
            }
            var errorHtml = apiKeysState.loadError
                ? apiKeyErrorHtml(apiKeysState.loadError, 'loadApiKeys')
                : '';
            if (!apiKeysState.loaded) {
                if (apiKeysState.loading) {
                    list.innerHTML = '<p class="settings-hint" style="font-size:0.85rem;">Loading keys…</p>';
                } else if (apiKeysState.loadError) {
                    list.innerHTML = errorHtml;
                } else {
                    list.innerHTML = '<p class="settings-hint" style="font-size:0.85rem;">Loading keys…</p>';
                }
                return;
            }
            if (!apiKeysState.keys.length) {
                list.innerHTML = errorHtml + '<p class="settings-hint" style="font-size:0.85rem;">No API keys yet.</p>';
                return;
            }
            var activeKeys = [];
            var inactiveKeys = [];
            apiKeysState.keys.forEach(function(k) {
                if (apiKeyStatusOf(k) === 'active') activeKeys.push(k);
                else inactiveKeys.push(k);
            });
            var html = errorHtml;
            if (activeKeys.length) {
                html += '<div class="api-key-group api-key-group-active" data-key-group="active">'
                    + activeKeys.map(apiKeyRowHtml).join('') + '</div>';
            }
            if (inactiveKeys.length) {
                html += '<div class="api-key-group api-key-group-inactive" data-key-group="inactive">'
                    + inactiveKeys.map(apiKeyRowHtml).join('') + '</div>';
            }
            list.innerHTML = html;
        }
        function renderApiKeyAudit(events) {
            var el = document.getElementById('apiKeyAudit');
            if (!el) return;
            if (Array.isArray(events)) {
                apiKeyAuditState.events = events;
                apiKeyAuditState.loaded = true;
            }
            var errorHtml = apiKeyAuditState.error
                ? apiKeyErrorHtml(apiKeyAuditState.error, 'loadApiKeyAudit')
                : '';
            if (!apiKeyAuditState.loaded) {
                el.innerHTML = errorHtml || '<p class="settings-hint" style="font-size:0.85rem;">Loading activity…</p>';
                return;
            }
            if (!apiKeyAuditState.events.length) {
                el.innerHTML = errorHtml + '<p class="settings-hint" style="font-size:0.85rem;">No API activity yet.</p>';
                return;
            }
            el.innerHTML = errorHtml + apiKeyAuditState.events.map(function(e) {
                return '<div class="api-key-audit-row">'
                    + '<span class="api-key-audit-action">' + escapeCustomHtml(e.action) + '</span>'
                    + '<span class="api-key-meta">' + escapeCustomHtml(e.key_label)
                    + (e.record_id ? ' &middot; ' + escapeCustomHtml(e.record_id) : '')
                    + ' &middot; HTTP ' + escapeCustomHtml(String(e.result))
                    + ' &middot; ' + escapeCustomHtml(apiKeyDate(e.created_at)) + '</span>'
                    + '</div>';
            }).join('');
        }
        function parseApiJson(r) {
            return r.json().then(function(data) {
                return { ok: r.ok, status: r.status, data: data };
            }, function() {
                return { ok: false, status: r.status, data: null };
            });
        }
        function loadApiKeys() {
            if (apiKeysState.loading) return;
            var seq = ++apiKeysState.loadSeq;
            var revisionAtStart = apiKeysState.mutationSeq;
            apiKeysState.loading = true;
            apiKeysState.loadError = '';
            renderApiKeys();
            fetch('/api/settings/api-keys?t=' + Date.now(), { cache: 'no-store', credentials: 'same-origin', headers: { 'Accept': 'application/json' } })
            .then(parseApiJson)
            .then(function(result) {
                if (seq !== apiKeysState.loadSeq) return;
                apiKeysState.loading = false;
                if (result.ok && result.data && result.data.success) {
                    if (revisionAtStart === apiKeysState.mutationSeq || !apiKeysState.keys.length) {
                        apiKeysState.keys = result.data.keys || [];
                    }
                    apiKeysState.loaded = true;
                    apiKeysState.loadError = '';
                } else {
                    apiKeysState.loadError = (result.data && result.data.error) || 'Could not load keys.';
                }
                renderApiKeys();
            })
            .catch(function() {
                if (seq !== apiKeysState.loadSeq) return;
                apiKeysState.loading = false;
                apiKeysState.loadError = 'Could not load keys.';
                renderApiKeys();
            });
        }
        function loadApiKeyAudit() {
            if (apiKeyAuditState.loading) return;
            var seq = ++apiKeyAuditState.seq;
            apiKeyAuditState.loading = true;
            apiKeyAuditState.error = '';
            renderApiKeyAudit();
            fetch('/api/settings/api-keys/audit/recent?limit=8&t=' + Date.now(), { cache: 'no-store', credentials: 'same-origin', headers: { 'Accept': 'application/json' } })
            .then(parseApiJson)
            .then(function(result) {
                if (seq !== apiKeyAuditState.seq) return;
                apiKeyAuditState.loading = false;
                if (result.ok && result.data && result.data.success) {
                    apiKeyAuditState.events = result.data.events || [];
                    apiKeyAuditState.loaded = true;
                    apiKeyAuditState.error = '';
                } else {
                    apiKeyAuditState.error = (result.data && result.data.error) || 'Could not load activity.';
                }
                renderApiKeyAudit();
            })
            .catch(function() {
                if (seq !== apiKeyAuditState.seq) return;
                apiKeyAuditState.loading = false;
                apiKeyAuditState.error = 'Could not load activity.';
                renderApiKeyAudit();
            });
        }
        function createApiKey() {
            var label = document.getElementById('apiKeyLabel').value.trim();
            var btn = document.getElementById('createApiKeyBtn');
            var scopes = apiKeyScopeInputs().filter(function(el) { return el.checked; }).map(function(el) { return el.value; });
            if (!label) { apiKeyStatus('Label is required.', true); document.getElementById('apiKeyLabel').focus(); return; }
            if (!scopes.length) { apiKeyStatus('Choose at least one permission.', true); return; }
            if (btn.disabled) return;
            var original = btn.textContent;
            btn.textContent = 'Creating…';
            btn.disabled = true;
            apiKeyStatus('', false);
            fetch('/api/settings/api-keys', {
                method: 'POST',
                credentials: 'same-origin',
                headers: {
                    'Content-Type': 'application/json',
                    'X-Scrawl-CSRF': '1'
                },
                body: JSON.stringify({
                    label: label,
                    scopes: scopes,
                    expires_days: parseInt(document.getElementById('apiKeyExpiry').value, 10) || 0
                })
            })
            .then(parseApiJson)
            .then(function(result) {
                btn.textContent = original;
                btn.disabled = false;
                if (result.ok && result.data && result.data.success && result.data.key) {
                    var created = result.data;
                    var localKey = {
                        id: created.id,
                        label: created.label,
                        masked: created.masked || ((created.prefix || '') + '••••••••'),
                        scopes: created.scopes || [],
                        createdAt: created.created_at,
                        lastUsedAt: null,
                        expiresAt: created.expires_at || null,
                        revokedAt: null
                    };
                    if (!apiKeyFind(localKey.id)) apiKeysState.keys.unshift(localKey);
                    apiKeysState.loaded = true;
                    apiKeysState.loadError = '';
                    apiKeysState.mutationSeq++;
                    document.getElementById('apiKeyRevealValue').textContent = result.data.key;
                    document.getElementById('apiKeyReveal').hidden = false;
                    document.getElementById('apiKeyLabel').value = '';
                    apiKeyStatus('Key created. Copy it now.', false);
                    renderApiKeys();
                } else {
                    apiKeyStatus((result.data && result.data.error) || 'Could not create key.', true);
                }
            })
            .catch(function() {
                btn.textContent = original;
                btn.disabled = false;
                apiKeyStatus('Could not create key.', true);
            });
        }
        function copyApiKey(btn) {
            var value = document.getElementById('apiKeyRevealValue').textContent;
            var done = function() {
                var old = btn.textContent;
                btn.textContent = 'Copied';
                setTimeout(function() { btn.textContent = old; }, 2000);
            };
            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(value).then(done).catch(function() {});
            }
        }
        function dismissApiKeyReveal() {
            var reveal = document.getElementById('apiKeyReveal');
            document.getElementById('apiKeyRevealValue').textContent = '';
            reveal.hidden = true;
        }
        function armApiKeyConfirm(btn, idleLabel, onConfirm) {
            if (btn.dataset.confirming === 'true') {
                btn.dataset.confirming = '';
                onConfirm();
                return;
            }
            btn.dataset.confirming = 'true';
            btn.textContent = 'Confirm';
            setTimeout(function() {
                if (btn.dataset.confirming === 'true') {
                    btn.dataset.confirming = '';
                    btn.textContent = idleLabel;
                }
            }, API_KEY_CONFIRM_MS);
        }
        function revokeApiKey(btn) {
            var id = btn.getAttribute('data-key-id');
            if (!id || apiKeysState.pending[id]) return;
            armApiKeyConfirm(btn, 'revoke', function() {
                performRevokeApiKey(id);
            });
        }
        function performRevokeApiKey(id) {
            if (apiKeysState.pending[id]) return;
            var key = apiKeyFind(id);
            if (!key) return;
            var previousRevokedAt = key.revokedAt || null;
            var row = apiKeyDomRow(id);
            apiKeysState.pending[id] = 'revoking';
            key.revokedAt = Date.now();
            apiKeysState.loaded = true;
            apiKeysState.mutationSeq++;
            markApiKeyRowBusy(row, 'Revoking…');
            var collapse = collapseRowUp(row);
            if (!row) renderApiKeys();
            fetch('/api/settings/api-keys/' + encodeURIComponent(id) + '/revoke', {
                method: 'POST',
                credentials: 'same-origin',
                headers: { 'X-Scrawl-CSRF': '1', 'Accept': 'application/json' }
            })
            .then(parseApiJson)
            .then(function(result) {
                if (apiKeysState.pending[id] !== 'revoking') return;
                var current = apiKeyFind(id);
                if (result.ok && result.data && result.data.success) {
                    if (current) {
                        current.revokedAt = result.data.revoked_at || result.data.revokedAt || current.revokedAt || Date.now();
                    }
                    delete apiKeysState.pending[id];
                    apiKeysState.mutationSeq++;
                    collapse.done.then(function() {
                        renderApiKeys();
                        setApiKeysStatus('Key revoked.', false);
                    });
                } else {
                    collapse.cancel();
                    restoreRevokedApiKey(id, previousRevokedAt, (result.data && result.data.error) || 'Could not revoke key.');
                }
            })
            .catch(function() {
                collapse.cancel();
                restoreRevokedApiKey(id, previousRevokedAt, 'Could not revoke key.');
            });
        }
        function restoreRevokedApiKey(id, previousRevokedAt, message) {
            var current = apiKeyFind(id);
            if (current) current.revokedAt = previousRevokedAt;
            delete apiKeysState.pending[id];
            apiKeysState.mutationSeq++;
            renderApiKeys();
            setApiKeysStatus(message || 'Could not revoke key.', true);
        }
        function deleteApiKey(btn) {
            var id = btn.getAttribute('data-key-id');
            if (!id || apiKeysState.pending[id]) return;
            armApiKeyConfirm(btn, 'Delete permanently', function() {
                performDeleteApiKey(id);
            });
        }
        function performDeleteApiKey(id) {
            if (apiKeysState.pending[id]) return;
            var index = -1;
            for (var i = 0; i < apiKeysState.keys.length; i++) {
                if (apiKeysState.keys[i].id === id) { index = i; break; }
            }
            if (index === -1) return;
            var removed = apiKeysState.keys[index];
            var row = apiKeyDomRow(id);
            apiKeysState.pending[id] = 'deleting';
            apiKeysState.keys.splice(index, 1);
            apiKeysState.loaded = true;
            apiKeysState.mutationSeq++;
            markApiKeyRowBusy(row, 'Deleting…');
            var collapse = collapseRowUp(row);
            if (!row) renderApiKeys();
            fetch('/api/settings/api-keys/' + encodeURIComponent(id), {
                method: 'DELETE',
                credentials: 'same-origin',
                headers: { 'X-Scrawl-CSRF': '1', 'Accept': 'application/json' }
            })
            .then(parseApiJson)
            .then(function(result) {
                if (apiKeysState.pending[id] !== 'deleting') return;
                if (result.ok && result.data && result.data.success) {
                    delete apiKeysState.pending[id];
                    apiKeysState.mutationSeq++;
                    collapse.done.then(function() {
                        renderApiKeys();
                        setApiKeysStatus('Key deleted permanently.', false);
                    });
                } else {
                    collapse.cancel();
                    restoreDeletedApiKey(id, removed, index, (result.data && result.data.error) || 'Could not delete key.');
                }
            })
            .catch(function() {
                collapse.cancel();
                restoreDeletedApiKey(id, removed, index, 'Could not delete key.');
            });
        }
        function restoreDeletedApiKey(id, key, index, message) {
            delete apiKeysState.pending[id];
            var exists = apiKeysState.keys.some(function(k) { return k.id === id; });
            if (!exists) {
                var pos = Math.max(0, Math.min(index, apiKeysState.keys.length));
                apiKeysState.keys.splice(pos, 0, key);
            }
            apiKeysState.mutationSeq++;
            renderApiKeys();
            setApiKeysStatus(message || 'Could not delete key.', true);
        }
        function startApiKeyLoads() {
            loadApiKeys();
            loadApiKeyAudit();
        }
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', startApiKeyLoads);
        } else {
            startApiKeyLoads();
        }
        </script>
    `;

    res.send(layoutTemplate({
        title: 'Settings',
        bodyContent,
        isOwner: true,
        pendingComments: req.pendingComments || 0,
        pendingMessages: req.pendingMessages || 0,
        blogTitle: getBlogTitle()
    }));
});

// Save settings API (owner only)
router.post('/api/settings', requireOwner, (req, res) => {
    const { landingPage, ownerHome, postsEnabled, articlesEnabled, commentsOnPostsEnabled, commentsOnArticlesEnabled, contactEnabled, lightTheme } = req.body;
    const settings = getSettings();
    if (landingPage === 'posts' || landingPage === 'articles' || landingPage === 'custom') {
        settings.landingPage = landingPage;
    }
    if (ownerHome === 'default' || ownerHome === 'posts' || ownerHome === 'articles') {
        settings.ownerHome = ownerHome;
    }
    if (typeof postsEnabled === 'boolean') settings.postsEnabled = postsEnabled;
    if (typeof articlesEnabled === 'boolean') settings.articlesEnabled = articlesEnabled;
    if (typeof commentsOnPostsEnabled === 'boolean') settings.commentsOnPostsEnabled = commentsOnPostsEnabled;
    if (typeof commentsOnArticlesEnabled === 'boolean') settings.commentsOnArticlesEnabled = commentsOnArticlesEnabled;
    if (typeof contactEnabled === 'boolean') settings.contactEnabled = contactEnabled;
    if (lightTheme === 'sepia' || lightTheme === 'white' || lightTheme === 'pink' || lightTheme === 'alice') {
        settings.lightTheme = lightTheme;
    }
    saveSettings(settings);
    res.json({ success: true });
});

module.exports = router;