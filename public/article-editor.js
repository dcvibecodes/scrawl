(function() {
    // ===== Shared article editor logic (used by both /articles/new and /articles/:id/edit) =====

    var articleSaved = false;
    var editorMode = 'new';
    var editorArticleId = null;
    var editorIsDraft = false;
    var editorRevision = null;
    var htmlMode = false;
    var htmlTextarea = null;
    var htmlBtn = null;
    var initialSnapshot = null;
    var pendingLinkRange = null;

    // Safari throws on this command — wrap in try/catch so the whole script doesn't crash
    try {
        document.execCommand('defaultParagraphSeparator', false, 'p');
    } catch (e) {}

    function getEditor() {
        return document.getElementById('article-content');
    }

    function normalizeCaptions() {
        var editor = getEditor();
        editor.querySelectorAll('figcaption').forEach(function(cap) {
            // Browser leaves a <br> when caption is cleared — normalize to truly empty so :empty placeholder shows
            if (!cap.textContent.trim() && cap.innerHTML.trim() !== '') {
                cap.innerHTML = '';
            }
        });
    }

    // Ensure text is always inside a <p> block for proper paragraph behavior
    function setupKeydown() {
        var editor = getEditor();
        editor.addEventListener('keydown', function(e) {
            // Figure undo/redo: single Cmd+Z restores last deleted figure
            if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
                if (!e.shiftKey && figureUndoStack.length) {
                    e.preventDefault();
                    var entry = figureUndoStack.pop();
                    var temp = document.createElement('div');
                    temp.innerHTML = entry.html;
                    var restored = temp.firstElementChild;
                    if (restored) {
                        try {
                            if (entry.next && entry.next.parentNode === entry.parent) entry.parent.insertBefore(restored, entry.next);
                            else entry.parent.appendChild(restored);
                        } catch (err) { entry.parent.appendChild(restored); }
                        enhanceFigures();
                        figureRedoStack.push(entry);
                        // iOS-safe: no Range/Selection on contenteditable=false figures
                        try { getEditor().focus(); } catch (e) {}
                    }
                    return;
                } else if (e.shiftKey && figureRedoStack.length) {
                    e.preventDefault();
                    var redoEntry = figureRedoStack.pop();
                    var m2 = redoEntry.html.match(/src="([^"]+)"/);
                    var src2 = m2 ? m2[1] : null;
                    var editor2 = getEditor();
                    var figs2 = editor2.querySelectorAll('figure');
                    for (var i2 = 0; i2 < figs2.length; i2++) {
                        var imp2 = figs2[i2].querySelector('img');
                        if (imp2 && imp2.getAttribute('src') === src2) {
                            figureUndoStack.push(redoEntry);
                            figs2[i2].parentNode.removeChild(figs2[i2]);
                            break;
                        }
                    }
                    return;
                }
            }
            // Caption is single-line: Enter or Shift+Enter inside figcaption exits to a new paragraph after the figure
            var capNode = e.target.closest ? e.target.closest('figcaption') : null;
            if (!capNode) {
                var selTmp = window.getSelection();
                if (selTmp.rangeCount) {
                    var n = selTmp.anchorNode;
                    while (n && n !== editor) {
                        if (n.nodeType === 1 && n.tagName === 'FIGCAPTION') { capNode = n; break; }
                        n = n.parentNode;
                    }
                }
            }
            if (capNode && e.key === 'Enter') {
                e.preventDefault();
                var fig = capNode.parentElement;
                var p = document.createElement('p');
                p.innerHTML = '<br>';
                fig.parentNode.insertBefore(p, fig.nextSibling);
                var range = document.createRange();
                var sel2 = window.getSelection();
                range.setStart(p, 0);
                range.collapse(true);
                sel2.removeAllRanges();
                sel2.addRange(range);
                normalizeCaptions();
                return;
            }
            if (e.key === 'Backspace' && !e.ctrlKey && !e.metaKey) {
                var sel = window.getSelection();
                if (sel.rangeCount && sel.isCollapsed && sel.anchorOffset === 0) {
                    var node = sel.anchorNode;
                    // If caret is inside an empty figcaption, keep placeholder — don't delete the figure
                    var figCaption = node.nodeType === 1 && node.tagName === 'FIGCAPTION' ? node : (node.parentNode && node.parentNode.tagName === 'FIGCAPTION' ? node.parentNode : null);
                    if (figCaption) {
                        if (!figCaption.textContent.trim()) {
                            e.preventDefault();
                            figCaption.innerHTML = '';
                            return;
                        }
                        // Backspace at start of non-empty caption should not delete the image
                        return;
                    }
                    // Otherwise, at start of a block (p, h2, etc.) right after a figure → delete the figure
                    var block = node.nodeType === 3 ? node.parentNode : node;
                    while (block && block.parentNode !== editor) block = block.parentNode;
                    if (block && block.previousElementSibling && block.previousElementSibling.tagName === 'FIGURE') {
                        e.preventDefault();
                        var fig = block.previousElementSibling;
                        pushFigureUndo(fig);
                        fig.parentNode.removeChild(fig);
                        try { getEditor().focus(); } catch (e) {}
                        return;
                    }
                }
            } else if (e.key === 'Enter' && e.shiftKey) {
                // Shift+Enter: insert line break
                e.preventDefault();
                if (!document.execCommand('insertLineBreak', false, null)) {
                    document.execCommand('insertHTML', false, '<br><br>');
                }
            } else if (e.key === 'Enter' && !e.shiftKey) {
                // If content is bare text (not inside a block element), wrap it first
                var sel = window.getSelection();
                if (sel.rangeCount) {
                    var node = sel.anchorNode;
                    var isInsideBlock = false;
                    while (node && node !== editor) {
                        if (node.nodeType === 1 && /^(P|H[1-6]|DIV|BLOCKQUOTE|LI|FIGCAPTION)$/.test(node.tagName)) {
                            isInsideBlock = true;
                            break;
                        }
                        node = node.parentNode;
                    }
                    if (!isInsideBlock && editor.textContent.trim()) {
                        e.preventDefault();
                        document.execCommand('formatBlock', false, '<p>');
                        // Now insert a new paragraph
                        document.execCommand('insertParagraph', false, null);
                    }
                }
            } else if (e.key === 'Tab') {
                // Tab inside a list: indent (create sub-list)
                var sel = window.getSelection();
                if (sel.rangeCount) {
                    var node = sel.anchorNode;
                    while (node && node !== editor) {
                        if (node.nodeType === 1 && node.tagName === 'LI') {
                            e.preventDefault();
                            if (e.shiftKey) {
                                document.execCommand('outdent', false, null);
                            } else {
                                document.execCommand('indent', false, null);
                            }
                            break;
                        }
                        node = node.parentNode;
                    }
                }
            }
        });
        editor.addEventListener('input', function() {
            var text = editor.textContent.trim();
            if (!text) {
                editor.classList.add('is-empty');
            } else {
                editor.classList.remove('is-empty');
            }
            normalizeCaptions();
        });
        editor.addEventListener('keyup', function() { normalizeCaptions(); });
    }

    // Edit mode: wrap old bare content in <p> tags (old articles stored with <br>)
    function wrapBareContent() {
        var editor = getEditor();
        var html = editor.innerHTML.trim();
        if (html && html !== '<br>' && !html.match(/^<(p|h[1-6]|div|blockquote|ol|ul|figure)/i)) {
            editor.innerHTML = '<p>' + html + '</p>';
        }
    }

    window.execCmd = function(cmd) {
        document.execCommand(cmd, false, null);
        getEditor().focus();
        updateToolbarState();
    };

    window.execHeading = function(tag) {
        var editor = getEditor();
        // Check if currently in this heading — if so, toggle off to normal paragraph
        var block = getCurrentBlock();
        if (block && block.tagName === tag.toUpperCase()) {
            document.execCommand('formatBlock', false, '<p>');
        } else {
            document.execCommand('formatBlock', false, '<' + tag + '>');
        }
        editor.focus();
        updateToolbarState();
    };

    window.execQuote = function() {
        var block = getCurrentBlock();
        if (block && block.tagName === 'BLOCKQUOTE') {
            document.execCommand('formatBlock', false, '<p>');
        } else {
            document.execCommand('formatBlock', false, '<blockquote>');
        }
        getEditor().focus();
        updateToolbarState();
    };

    window.execLineBreak = function() {
        var editor = getEditor();
        editor.focus();
        if (!document.execCommand('insertLineBreak', false, null)) {
            document.execCommand('insertHTML', false, '<br><br>');
        }
    };

    window.execSeparator = function() {
        var editor = getEditor();
        editor.focus();
        document.execCommand('insertHTML', false, '<hr><p><br></p>');
    };

    window.execInlineCode = function() {
        var editor = getEditor();
        var sel = window.getSelection();
        if (sel.rangeCount > 0) {
            var range = sel.getRangeAt(0);
            // Check if already inside a <code> element
            var node = sel.anchorNode;
            while (node && node !== editor) {
                if (node.nodeType === 1 && node.tagName === 'CODE') {
                    // Unwrap: replace <code> with its text content
                    var text = document.createTextNode(node.textContent);
                    node.parentNode.replaceChild(text, node);
                    // Re-select the text
                    var newRange = document.createRange();
                    newRange.selectNodeContents(text);
                    sel.removeAllRanges();
                    sel.addRange(newRange);
                    updateToolbarState();
                    return;
                }
                node = node.parentNode;
            }
            // Wrap selection in <code>
            if (!range.collapsed) {
                var code = document.createElement('code');
                range.surroundContents(code);
                sel.removeAllRanges();
                var newRange = document.createRange();
                newRange.selectNodeContents(code);
                sel.addRange(newRange);
            }
        }
        editor.focus();
        updateToolbarState();
    };

    function getCurrentBlock() {
        var sel = window.getSelection();
        if (!sel.rangeCount) return null;
        var node = sel.anchorNode;
        var editor = getEditor();
        while (node && node !== editor) {
            if (node.nodeType === 1 && /^(H2|H3|BLOCKQUOTE|DIV|P)$/.test(node.tagName)) return node;
            node = node.parentNode;
        }
        return null;
    }

    function updateToolbarState() {
        var toolbar = document.querySelector('.article-editor-toolbar');
        if (!toolbar) return;
        var buttons = toolbar.querySelectorAll('button[data-cmd]');
        buttons.forEach(function(btn) {
            var cmd = btn.getAttribute('data-cmd');
            var active = false;
            if (cmd === 'bold') active = document.queryCommandState('bold');
            else if (cmd === 'italic') active = document.queryCommandState('italic');
            else if (cmd === 'underline') active = document.queryCommandState('underline');
            else if (cmd === 'strikeThrough') active = document.queryCommandState('strikeThrough');
            else if (cmd === 'code') {
                var sel = window.getSelection();
                if (sel.rangeCount > 0) {
                    var node = sel.anchorNode;
                    var editor = getEditor();
                    while (node && node !== editor) {
                        if (node.nodeType === 1 && node.tagName === 'CODE') { active = true; break; }
                        node = node.parentNode;
                    }
                }
            }
            else if (cmd === 'insertOrderedList') active = document.queryCommandState('insertOrderedList');
            else if (cmd === 'insertUnorderedList') active = document.queryCommandState('insertUnorderedList');
            else if (cmd === 'h2' || cmd === 'h3') {
                var block = getCurrentBlock();
                active = block && block.tagName === cmd.toUpperCase();
            }
            else if (cmd === 'blockquote') {
                var block = getCurrentBlock();
                active = block && block.tagName === 'BLOCKQUOTE';
            }
            else if (cmd === 'link') {
                var sel = window.getSelection();
                if (sel.rangeCount > 0) {
                    var node = sel.anchorNode;
                    var editor = getEditor();
                    while (node && node !== editor) {
                        if (node.tagName === 'A') { active = true; break; }
                        node = node.parentNode;
                    }
                }
            }
            if (active) btn.classList.add('active');
            else btn.classList.remove('active');
            btn.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
    }

    // Update toolbar state on selection change
    document.addEventListener('selectionchange', function() {
        var editor = getEditor();
        if (editor && editor.contains(document.activeElement) || editor.contains(window.getSelection().anchorNode)) {
            updateToolbarState();
        }
    });

    // Keyboard shortcuts
    getEditor().addEventListener('keydown', function(e) {
        if (e.ctrlKey || e.metaKey) {
            if (e.key === 'b' || e.key === 'B') { e.preventDefault(); execCmd('bold'); }
            else if (e.key === 'i' || e.key === 'I') { e.preventDefault(); execCmd('italic'); }
            else if (e.key === 'u' || e.key === 'U') { e.preventDefault(); execCmd('underline'); }
        }
    });

    // Inline link editor — replaces the browser prompt().
    // Applies a URL to the selection (or edits/removes an existing link).
    var linkPanel = null;
    function getActiveAnchor() {
        var sel = window.getSelection();
        if (!sel || !sel.rangeCount) return null;
        var node = sel.anchorNode;
        var editor = getEditor();
        while (node && node !== editor) {
            if (node.nodeType === 1 && node.tagName === 'A') return node;
            node = node.parentNode;
        }
        return null;
    }

    function buildLinkPanel() {
        if (linkPanel) return linkPanel;
        linkPanel = document.createElement('div');
        linkPanel.className = 'link-editor';
        linkPanel.id = 'linkEditorPanel';
        linkPanel.innerHTML =
            '<input type="text" id="linkEditorUrl" placeholder="https://example.com" aria-label="Link URL" autocomplete="off">' +
            '<button type="button" class="link-editor-apply">apply</button>' +
            '<button type="button" class="link-editor-remove">remove link</button>' +
            '<button type="button" class="link-editor-cancel">cancel</button>' +
            '<span class="link-editor-status" role="status" aria-live="polite"></span>';
        var editor = getEditor();
        editor.parentNode.insertBefore(linkPanel, editor);
        var input = linkPanel.querySelector('#linkEditorUrl');
        linkPanel.querySelector('.link-editor-apply').addEventListener('click', function() { applyLink(); });
        linkPanel.querySelector('.link-editor-remove').addEventListener('click', function() { removeLink(); });
        linkPanel.querySelector('.link-editor-cancel').addEventListener('click', function() { closeLinkPanel(true); });
        input.addEventListener('keydown', function(e) {
            if (e.key === 'Enter') { e.preventDefault(); applyLink(); }
            if (e.key === 'Escape') { e.preventDefault(); closeLinkPanel(true); }
        });
        return linkPanel;
    }

    function linkStatus(message) {
        var el = linkPanel && linkPanel.querySelector('.link-editor-status');
        if (!el) return;
        el.textContent = message || '';
        el.classList.toggle('is-error', !!message);
    }

    function closeLinkPanel(focusEditor) {
        if (linkPanel) {
            linkPanel.classList.remove('open');
            linkStatus('');
        }
        pendingLinkRange = null;
        if (focusEditor) { try { getEditor().focus(); } catch (e) {} }
    }

    function applyLink() {
        if (!linkPanel) return;
        var input = linkPanel.querySelector('#linkEditorUrl');
        var url = input.value.trim();
        if (!url) { linkStatus('Enter a URL, or choose remove link.'); input.focus(); return; }
        if (/^\s*javascript:/i.test(url)) { linkStatus('That link type is not allowed.'); input.focus(); return; }
        var anchor = getActiveAnchor();
        if (anchor) {
            anchor.setAttribute('href', url);
        } else if (pendingLinkRange) {
            try {
                var sel = window.getSelection();
                sel.removeAllRanges();
                sel.addRange(pendingLinkRange);
                getEditor().focus();
                document.execCommand('createLink', false, url);
            } catch (e) {
                linkStatus('Could not add the link. Select some text and try again.');
                return;
            }
        } else {
            linkStatus('Select some text first, then add a link.');
            return;
        }
        closeLinkPanel(true);
        updateToolbarState();
    }

    function removeLink() {
        var anchor = getActiveAnchor();
        if (!anchor) { linkStatus('No link to remove.'); return; }
        while (anchor.firstChild) anchor.parentNode.insertBefore(anchor.firstChild, anchor);
        anchor.parentNode.removeChild(anchor);
        closeLinkPanel(true);
        updateToolbarState();
    }

    window.insertLink = function() {
        var editor = getEditor();
        var anchor = getActiveAnchor();
        var sel = window.getSelection();
        pendingLinkRange = (sel && sel.rangeCount && !sel.isCollapsed) ? sel.getRangeAt(0).cloneRange() : null;
        var panel = buildLinkPanel();
        var input = panel.querySelector('#linkEditorUrl');
        input.value = anchor ? anchor.getAttribute('href') : '';
        panel.querySelector('.link-editor-remove').style.display = anchor ? '' : 'none';
        linkStatus('');
        panel.classList.add('open');
        input.focus();
        input.select();
    };

    // Strip external styling on paste, preserving only allowed formatting and structure
    function setupPaste() {
        getEditor().addEventListener('paste', function(e) {
            // Caption is single-line: paste inside figcaption as plain text, no line breaks
            var selPaste = window.getSelection();
            var capPaste = null;
            if (selPaste.rangeCount) {
                var pn = selPaste.anchorNode;
                while (pn && pn !== getEditor()) {
                    if (pn.nodeType === 1 && pn.tagName === 'FIGCAPTION') { capPaste = pn; break; }
                    pn = pn.parentNode;
                }
            }
            if (capPaste) {
                e.preventDefault();
                var txtCap = (e.clipboardData.getData('text/plain') || '').replace(/\s+/g, ' ').trim();
                if (txtCap) document.execCommand('insertText', false, txtCap);
                return;
            }
            // Image from clipboard (screenshot, copied photo) → upload instead of HTML/text
            var clipFiles = e.clipboardData && e.clipboardData.files;
            if (clipFiles && clipFiles.length) {
                e.preventDefault();
                handleImageFiles(clipFiles);
                return;
            }
            e.preventDefault();
            var html = e.clipboardData.getData('text/html');
            var text = e.clipboardData.getData('text/plain');
            if (html) {
                // Parse the HTML and strip styling while preserving structure
                var temp = document.createElement('div');
                temp.innerHTML = html;
                // Remove all style attributes, class attributes, and font/span wrappers
                temp.querySelectorAll('[style]').forEach(function(el) { el.removeAttribute('style'); });
                temp.querySelectorAll('[class]').forEach(function(el) { el.removeAttribute('class'); });
                temp.querySelectorAll('[color]').forEach(function(el) { el.removeAttribute('color'); });
                temp.querySelectorAll('[face]').forEach(function(el) { el.removeAttribute('face'); });
                temp.querySelectorAll('[size]').forEach(function(el) { el.removeAttribute('size'); });
                // Unwrap font and span tags (keep their content)
                temp.querySelectorAll('font, span').forEach(function(el) {
                    while (el.firstChild) el.parentNode.insertBefore(el.firstChild, el);
                    el.parentNode.removeChild(el);
                });
                // Strip disallowed tags but keep content (everything except b, i, u, a, br, p, div, h1-h3, ol, ul, li, blockquote)
                var allowed = ['B','I','U','A','BR','P','DIV','H1','H2','H3','OL','UL','LI','BLOCKQUOTE'];
                temp.querySelectorAll('*').forEach(function(el) {
                    if (allowed.indexOf(el.tagName) === -1) {
                        while (el.firstChild) el.parentNode.insertBefore(el.firstChild, el);
                        el.parentNode.removeChild(el);
                    }
                });
                // Remove all remaining attributes except href on <a>
                temp.querySelectorAll('*').forEach(function(el) {
                    var attrs = Array.from(el.attributes);
                    attrs.forEach(function(attr) {
                        if (!(el.tagName === 'A' && attr.name === 'href')) {
                            el.removeAttribute(attr.name);
                        }
                    });
                });
                document.execCommand('insertHTML', false, temp.innerHTML);
            } else if (text) {
                // Plain text paste: double newlines become paragraphs, single become <br>
                var escaped = text.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
                var paragraphs = escaped.split(/\r\n\r\n|\n\n|\r\r/);
                var htmlText;
                if (paragraphs.length > 1) {
                    htmlText = paragraphs.map(function(p) {
                        return '<p>' + p.replace(/\r\n|\r|\n/g, '<br>') + '</p>';
                    }).join('');
                } else {
                    htmlText = escaped.replace(/\r\n|\r|\n/g, '<br>');
                }
                document.execCommand('insertHTML', false, htmlText);
            }
        });
    }

    // ===== Images =====
    // Upload via toolbar button, drag-drop, or clipboard paste. Inserted markup:
    //   <figure><img src="/images/<uuid>.<ext>" alt=""></figure>
    var savedRange = null;
    var imageInput = null;
    var uploadsInFlight = 0;
    var figureUndoStack = [];
    var figureRedoStack = [];

    function pushFigureUndo(fig) {
        try {
            figureUndoStack.push({ html: fig.outerHTML, parent: fig.parentNode, next: fig.nextSibling });
            figureRedoStack = [];
        } catch (e) {}
    }

    // iOS-safe caret capture: NO Selection/Range APIs (WebKit throws
    // "The string did not match the expected pattern" from addRange/cloneRange
    // on contenteditable=false figures). We only read the plain anchorNode
    // property and remember the top-level block the caret was in.
    var insertionAnchorEl = null;

    function captureInsertionAnchor() {
        insertionAnchorEl = null;
        try {
            var editor = getEditor();
            var sel = window.getSelection();
            if (sel && sel.anchorNode && editor) {
                var el = sel.anchorNode.nodeType === 3 ? sel.anchorNode.parentNode : sel.anchorNode;
                while (el && el.parentNode && el.parentNode !== editor) el = el.parentNode;
                if (el && el.parentNode === editor) insertionAnchorEl = el;
                else insertionAnchorEl = editor.lastChild || null;
            }
        } catch (e) { insertionAnchorEl = null; }
    }

    function figureHtml(result) {
        return '<figure><img src="' + result.url + '" alt=""><figcaption data-placeholder="Add a caption (optional)"></figcaption></figure>';
    }

    function insertFigureAtAnchor(result, anchorEl) {
        var editor = getEditor();
        var fig = document.createElement('figure');
        // iOS WebKit throws "The string did not match the expected pattern" if a
        // contenteditable="false" figure is inserted synchronously while selection
        // is active. Insert as plain figure first, enhance after.
        fig.innerHTML = '<img src="' + result.url + '" alt="" draggable="false"><figcaption data-placeholder="Add a caption (optional)"></figcaption>';
        try {
            if (anchorEl && anchorEl.parentNode === editor && anchorEl.nextSibling) {
                editor.insertBefore(fig, anchorEl.nextSibling);
            } else {
                editor.appendChild(fig);
            }
        } catch (e) {
            try { editor.appendChild(fig); } catch (e2) {}
        }
        try { editor.focus(); } catch (e) {}
        enhanceFigures();
    }

    function handleImageFiles(fileList) {
        var files = Array.prototype.slice.call(fileList || []);
        var images = files.filter(function(f) {
            var isImage = /^image\//.test(f.type) || /\.(png|jpe?g|webp|gif|heic|heif)$/i.test(f.name || '');
            return isImage && f.size <= 10 * 1024 * 1024;
        });
        if (!images.length) return;
        var baseAnchor = insertionAnchorEl;
        var lastAnchor = baseAnchor;
        var chain = Promise.resolve();
        images.forEach(function(file) {
            chain = chain.then(function() {
                return uploadImageFile(file, lastAnchor, null).then(function() {
                    // Next image should land after the one we just inserted
                    var editor = getEditor();
                    var figs = editor.querySelectorAll('figure, .figure-uploading');
                    if (figs.length) lastAnchor = figs[figs.length - 1];
                });
            });
        });
    }

    function setPublishBlocked(blocked) {
        var nodes = document.querySelectorAll('.publish-row button, #articleForm .publish-row button, form#articleForm button');
        for (var i = 0; i < nodes.length; i++) {
            // Don't permanently disable the HTML-toggle button
            if (nodes[i].id === 'htmlModeBtn') continue;
            nodes[i].disabled = blocked;
            nodes[i].style.opacity = blocked ? '0.5' : '';
            nodes[i].style.pointerEvents = blocked ? 'none' : '';
        }
    }

    function insertUploadPlaceholder(anchorEl) {
        var editor = getEditor();
        var ph = document.createElement('figure');
        ph.className = 'figure-uploading';
        ph.setAttribute('data-upload-placeholder', '1');
        ph.innerHTML = '<div class=\"spinner\" aria-hidden=\"true\"></div><span>Uploading image…</span>';
        try {
            if (anchorEl && anchorEl.parentNode === editor && anchorEl.nextSibling) {
                editor.insertBefore(ph, anchorEl.nextSibling);
            } else if (anchorEl && anchorEl.parentNode === editor && !anchorEl.nextSibling) {
                editor.appendChild(ph);
            } else if (anchorEl && anchorEl.parentNode !== editor) {
                editor.appendChild(ph);
            } else {
                // No anchor (e.g. drag at end) — append, but if ph was first child and editor had placeholder text, keep.
                editor.appendChild(ph);
            }
        } catch (e) {
            try { editor.appendChild(ph); } catch (e2) {}
        }
        return ph;
    }

    function uploadImageFile(file, anchorEl, btn) {
        var originalTitle = btn ? btn.title : '';
        if (btn) { btn.disabled = true; btn.style.opacity = '0.4'; }
        uploadsInFlight++;
        setPublishBlocked(true);
        var placeholder = insertUploadPlaceholder(anchorEl);
        return fetch('/api/images', { method: 'POST', body: (function() {
            var fd = new FormData();
            fd.append('image', file);
            return fd;
        })() })
        .then(function(r) {
            var ct = r.headers.get('content-type') || '';
            if (!r.ok) {
                if (r.status === 413) throw new Error('Image is too large (max 10 MB). Try a smaller or compressed image.');
                // nginx 413 returns HTML, not JSON — avoid r.json() SyntaxError
                if (!ct.includes('application/json')) {
                    return r.text().then(function(t) {
                        if (t.includes('413') || t.toLowerCase().includes('request entity too large')) throw new Error('Image is too large (max 10 MB).');
                        throw new Error('Upload failed (' + r.status + ').');
                    });
                }
            }
            if (!ct.includes('application/json')) {
                return r.text().then(function(t) { throw new Error(t.slice(0,120) || 'Upload failed.'); });
            }
            return r.json();
        })
        .then(function(data) {
            if (!data.success) throw new Error(data.error || 'Upload failed.');
            // Replace placeholder with real figure at the placeholder's position
            if (placeholder && placeholder.parentNode) {
                // Re-use anchor logic: insert real figure where placeholder was, then remove placeholder
                var editor = getEditor();
                var phAnchor = placeholder.previousElementSibling;
                // If placeholder had a valid previous sibling that is still in editor, keep that as anchor; else use placeholder's previous
                placeholder.parentNode.removeChild(placeholder);
                insertFigureAtAnchor(data, phAnchor && phAnchor.parentNode === editor ? phAnchor : null);
                // If we inserted at end but placeholder was not at end, we need to move figure to placeholder spot.
                // Simple fix: if phAnchor and its next sibling is not the new figure, relocate.
                try {
                    var figs = editor.querySelectorAll('figure');
                    var lastFig = figs[figs.length - 1];
                    if (phAnchor && phAnchor.nextSibling !== lastFig && lastFig.parentNode === editor) {
                        editor.insertBefore(lastFig, phAnchor.nextSibling);
                    }
                } catch (e) {}
            } else {
                insertFigureAtAnchor(data, anchorEl);
            }
        })
        .catch(function(err) {
            if (placeholder && placeholder.parentNode) {
                placeholder.className = 'figure-upload-error';
                placeholder.innerHTML = '<span>Upload failed</span><a href=\"#\" role=\"button\">retry</a>';
                var retryLink = placeholder.querySelector('a');
                if (retryLink) {
                    retryLink.addEventListener('click', function(ev) {
                        ev.preventDefault();
                        placeholder.parentNode.removeChild(placeholder);
                        uploadImageFile(file, anchorEl, btn);
                    });
                }
                // Also keep alert for diagnostics, but don't block UI
                setTimeout(function() {
                    var msg = (err && err.message) || 'Image upload failed.';
                    console.error('Image upload error:', err);
                }, 0);
                return;
            }
            var msg = (err && err.message) || 'Image upload failed.';
            console.error('Image upload error:', err);
            setEditorStatus(msg + ' Try again, or use a smaller image.', true);
        })
        .finally(function() {
            uploadsInFlight--;
            if (uploadsInFlight <= 0) {
                uploadsInFlight = 0;
                setPublishBlocked(false);
            }
            if (btn) { btn.disabled = false; btn.style.opacity = ''; btn.title = originalTitle; }
        });
    }

    window.editorInsertImage = function(btn) {
        captureInsertionAnchor();
        if (!imageInput) {
            imageInput = document.createElement('input');
            imageInput.type = 'file';
            // iOS Safari can't parse MIME types like image/heic in accept and shows
            // "The string did not match the expected pattern" when picking from the
            // photo library. Use image/* which iOS handles natively; type filtering
            // happens in handleImageFiles anyway.
            imageInput.accept = 'image/*';
            imageInput.style.display = 'none';
            document.body.appendChild(imageInput);
            imageInput.addEventListener('change', function() {
                if (imageInput.files && imageInput.files[0]) {
                    uploadImageFile(imageInput.files[0], insertionAnchorEl, null);
                }
                imageInput.value = '';
            });
        }
        imageInput.click();
    };

    // Add the ✕ remove overlay to every figure inside the editor (edit-time only;
    // the button itself is never stored in the saved HTML). Also ensure every
    // figure has a figcaption with placeholder so "Add a caption (optional)" always
    // shows when empty, even for figures saved without a caption.
    // Figures are made non-editable as a whole so the caption cannot be
    // de-linked by dragging — only the figcaption itself remains editable.
    function enhanceFigures() {
        var editor = getEditor();
        var figs = editor.querySelectorAll('figure:not([data-figure-enh])');
        figs.forEach(function(fig) {
            fig.setAttribute('data-figure-enh', '1');
            // iOS WebKit throws "The string did not match the expected pattern" when
            // contenteditable attributes are mutated synchronously after insertion
            // (selection recalculation on non-editable nodes). Defer and skip no-ops.
            setTimeout(function() {
                try {
                    var cap = fig.querySelector('figcaption');
                    if (!cap) {
                        cap = document.createElement('figcaption');
                        cap.setAttribute('data-placeholder', 'Add a caption (optional)');
                        fig.appendChild(cap);
                    }
                    if (cap.getAttribute('data-placeholder') !== 'Add a caption (optional)') {
                        cap.setAttribute('data-placeholder', 'Add a caption (optional)');
                    }
                    if (fig.getAttribute('contenteditable') !== 'false') {
                        fig.setAttribute('contenteditable', 'false');
                    }
                    if (cap.getAttribute('contenteditable') !== 'true') {
                        cap.setAttribute('contenteditable', 'true');
                    }
                    var img = fig.querySelector('img');
                    if (img && img.getAttribute('draggable') !== 'false') img.setAttribute('draggable', 'false');
                    if (!fig.querySelector('.figure-delete')) {
                        var del = document.createElement('button');
                        del.type = 'button';
                        del.className = 'figure-delete';
                        del.textContent = '\u00d7';
                        del.title = 'Remove image';
                        del.setAttribute('aria-label', 'Remove image');
                        del.addEventListener('click', function(ev) {
                            ev.preventDefault();
                            ev.stopPropagation();
                            pushFigureUndo(fig);
                            if (fig.parentNode) fig.parentNode.removeChild(fig);
                            try { getEditor().focus(); } catch (e) {}
                        });
                        fig.appendChild(del);
                    }
                } catch (e) {
                    console.warn('[figures] enhance deferred step failed:', e.message);
                }
            }, 0);
        });
        normalizeCaptions();
    }

    function setupImageDrop() {
        var editor = getEditor();
        editor.addEventListener('dragover', function(e) { e.preventDefault(); });
        editor.addEventListener('drop', function(e) {
            e.preventDefault();
            if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
                handleImageFiles(e.dataTransfer.files);
            }
        });
    }

    // Toggle between visual (contenteditable) and HTML source mode
    window.toggleHtmlMode = function() {
        var editor = getEditor();
        if (!htmlTextarea) {
            htmlTextarea = document.createElement('textarea');
            htmlTextarea.className = 'article-content-editor html-source-editor';
            htmlTextarea.placeholder = 'Paste or edit HTML here...';
            htmlTextarea.setAttribute('aria-label', 'HTML source');
            editor.parentNode.insertBefore(htmlTextarea, editor.nextSibling);
        }
        var toolbar = document.querySelector('.article-editor-toolbar');
        var counter = document.getElementById('article-char-counter');
        var hint = document.querySelector('.editor-hint');
        if (!htmlMode) {
            // Switch to HTML mode: copy current content into textarea
            htmlTextarea.value = editor.innerHTML;
            editor.style.display = 'none';
            htmlTextarea.style.display = 'block';
            htmlMode = true;
            if (htmlBtn) htmlBtn.classList.add('active');
            // Gray out formatting buttons, hide counter & hint (not applicable in HTML mode)
            if (toolbar) {
                toolbar.classList.add('html-mode');
                // pointer-events alone does not stop keyboard activation
                toolbar.querySelectorAll('button:not(#htmlModeBtn)').forEach(function(btn) { btn.disabled = true; });
            }
            if (counter) counter.style.display = 'none';
            if (hint) hint.style.display = 'none';
            htmlTextarea.focus();
        } else {
            // Switch back to visual mode: put textarea content back into editor
            editor.innerHTML = htmlTextarea.value;
            htmlTextarea.style.display = 'none';
            editor.style.display = '';
            htmlMode = false;
            if (htmlBtn) htmlBtn.classList.remove('active');
            // Restore toolbar, counter & hint
            if (toolbar) {
                toolbar.classList.remove('html-mode');
                toolbar.querySelectorAll('button').forEach(function(btn) { btn.disabled = false; });
            }
            if (counter) counter.style.display = '';
            if (hint) hint.style.display = '';
            editor.focus();
        }
    };

    function getContent() {
        if (htmlMode && htmlTextarea) {
            return htmlTextarea.value.trim();
        }
        var editor = getEditor();
        var clone = editor.cloneNode(true);
        clone.querySelectorAll('.figure-uploading, .figure-upload-error, [data-upload-placeholder]').forEach(function(el) { el.remove(); });
        clone.querySelectorAll('.figure-delete').forEach(function(el) { el.remove(); });
        clone.querySelectorAll('figure').forEach(function(fig) {
            fig.removeAttribute('data-figure-enh');
            fig.removeAttribute('contenteditable');
            var cap = fig.querySelector('figcaption');
            if (cap) {
                cap.removeAttribute('contenteditable');
                if (!cap.textContent.trim()) cap.remove();
                else cap.removeAttribute('data-placeholder');
            }
            var img = fig.querySelector('img');
            if (img) img.removeAttribute('draggable');
        });
        // Remove stray placeholder paragraphs left by the old drag bug (figure + <p>Add a caption...</p>)
        clone.querySelectorAll('figure + p').forEach(function(p) {
            if (p.textContent.trim() === 'Add a caption (optional)') p.remove();
        });
        return clone.innerHTML.trim();
    }

    function getTextContent() {
        if (htmlMode && htmlTextarea) {
            // Strip tags for the "content required" check
            var div = document.createElement('div');
            div.innerHTML = htmlTextarea.value;
            return div.textContent.trim();
        }
        return getEditor().textContent.trim();
    }

    // Expose these on window so inline scripts (e.g. landing page saveLanding) can call them
    window.getContent = getContent;
    window.getTextContent = getTextContent;

    // ===== Unsaved-change tracking =====
    // Baseline captured at init; compared on navigation so an untouched editor
    // never warns and landing/custom-page editors (no title field) work too.
    function currentTitle() {
        var el = document.getElementById('article-title');
        return el ? el.value.trim() : '';
    }
    function currentDate() {
        var el = document.getElementById('article-date');
        return el ? el.value : '';
    }
    function currentName() {
        var el = document.getElementById('customPageName');
        return el ? el.value.trim() : '';
    }
    function captureBaseline() {
        initialSnapshot = {
            title: currentTitle(),
            date: currentDate(),
            name: currentName(),
            content: getContent()
        };
    }
    function hasUnsavedChanges() {
        if (articleSaved || !initialSnapshot) return false;
        return currentTitle() !== initialSnapshot.title ||
            currentDate() !== initialSnapshot.date ||
            currentName() !== initialSnapshot.name ||
            getContent() !== initialSnapshot.content;
    }
    window.markEditorSaved = function() {
        articleSaved = true;
    };

    function setEditorStatus(message, isError) {
        var el = document.getElementById('articleSaveStatus');
        if (!el) return;
        el.textContent = message || '';
        el.classList.toggle('is-error', !!isError);
    }
    window.setEditorStatus = setEditorStatus;

    // In-app discard prompt for link navigation (no confirm()/beforeunload)
    function setupUnsavedChanges() {
        document.addEventListener('click', function(e) {
            var link = e.target.closest('a');
            if (!link || !link.href) return;
            // Links inside the composer are handled by setupLinkClick.
            var editor = getEditor();
            if (editor && editor.contains(link)) return;
            if (link.getAttribute('href') === '#') return;
            if (!hasUnsavedChanges()) return;
            e.preventDefault();
            e.stopPropagation();
            var href = link.href;
            if (typeof window.showDiscardPrompt === 'function') {
                window.showDiscardPrompt('You have unsaved changes. Discard them?', function() {
                    articleSaved = true;
                    window.location.href = href;
                });
            } else {
                articleSaved = true;
                window.location.href = href;
            }
        }, true);
    }

    // In edit mode, clicking a hyperlink inside the composer should edit the link,
    // not navigate to it. Place the caret in the link so the toolbar link button
    // can edit/remove it. This also prevents the browser from following the link.
    function setupLinkClick() {
        var editor = getEditor();
        editor.addEventListener('click', function(e) {
            var link = e.target.closest && e.target.closest('a');
            if (!link || !editor.contains(link)) return;
            e.preventDefault();
            e.stopPropagation();
            var sel = window.getSelection();
            var range = document.createRange();
            range.selectNodeContents(link);
            range.collapse(true);
            sel.removeAllRanges();
            sel.addRange(range);
            editor.focus();
            updateToolbarState();
        }, true);
    }

    function setupCounter() {
        var editor = getEditor();
        var counter = document.getElementById('article-char-counter');
        if (!counter) return;
        function updateArticleCount() {
            var text = editor.innerText || '';
            var chars = text.length;
            var words = text.trim() === '' ? 0 : text.trim().split(/\s+/).length;
            counter.textContent = words + ' words \u00b7 ' + chars + ' characters';
        }
        editor.addEventListener('input', updateArticleCount);
        updateArticleCount();
    }

    function setSaveBusy(btn, busyLabel) {
        if (!btn) return;
        btn.dataset.idleLabel = btn.dataset.idleLabel || btn.textContent.trim();
        btn.textContent = busyLabel;
        btn.disabled = true;
    }

    function clearSaveBusy(btn) {
        if (!btn) return;
        btn.textContent = btn.dataset.idleLabel || btn.textContent;
        btn.disabled = false;
    }

    // New article: POST to /articles
    window.submitArticle = function(status, btn) {
        btn = btn || document.querySelector('.publish-row button');
        if (uploadsInFlight > 0) { setEditorStatus('Please wait for the image upload to finish.', true); return; }
        var title = currentTitle();
        var content = getContent();
        var dateVal = currentDate();
        if (!title) { setEditorStatus('A title is required.', true); return; }
        if (!getTextContent()) { setEditorStatus('Some content is required.', true); return; }
        setEditorStatus('');
        articleSaved = true;
        setSaveBusy(btn, status === 'draft' ? 'Saving...' : 'Publishing...');
        var body = { title: title, content: content, status: status };
        if (dateVal) body.date = dateVal;
        fetch('/articles', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
        })
        .then(function(r) { return r.json(); })
        .then(function(data) {
            if (data.success) { window.location.href = '/articles/' + data.id; return; }
            articleSaved = false;
            clearSaveBusy(btn);
            setEditorStatus(data.error || 'Could not save the article. Please try again.', true);
        })
        .catch(function() {
            articleSaved = false;
            clearSaveBusy(btn);
            setEditorStatus('Could not save the article. Check your connection and try again.', true);
        });
    };

    // Edit article: PUT to /articles/:id
    window.updateArticle = function(status, btn) {
        btn = btn || document.querySelector('.publish-row button');
        if (uploadsInFlight > 0) { setEditorStatus('Please wait for the image upload to finish.', true); return; }
        var title = currentTitle();
        var content = getContent();
        var dateVal = currentDate();
        if (!title) { setEditorStatus('A title is required.', true); return; }
        if (!getTextContent()) { setEditorStatus('Some content is required.', true); return; }
        setEditorStatus('');
        articleSaved = true;
        var publishLabel = editorIsDraft ? 'Publishing...' : 'Updating...';
        setSaveBusy(btn, status === 'draft' ? 'Saving...' : publishLabel);
        var body = { title: title, content: content, status: status };
        if (dateVal) body.date = dateVal;
        if (editorRevision !== null) body._revision = editorRevision;
        fetch('/articles/' + editorArticleId, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
        })
        .then(function(r) {
            return r.json().then(function(data) { return { status: r.status, data: data }; });
        })
        .then(function(result) {
            var data = result.data;
            if (data.success) {
                window.location.href = '/articles/' + editorArticleId;
            } else if (result.status === 409) {
                articleSaved = true;
                window.location.href = '/articles/' + editorArticleId + '?conflict=1';
            } else {
                articleSaved = false;
                clearSaveBusy(btn);
                setEditorStatus(data.error || 'Could not save the article. Please try again.', true);
            }
        })
        .catch(function() {
            articleSaved = false;
            clearSaveBusy(btn);
            setEditorStatus('Could not save the article. Check your connection and try again.', true);
        });
    };

    // Init: called by the page with { mode: 'new' } or { mode: 'edit', articleId, isDraft }
    window.initArticleEditor = function(options) {
        editorMode = options.mode || 'new';
        editorArticleId = options.articleId || null;
        editorIsDraft = !!options.isDraft;
        editorRevision = (options.revision === undefined || options.revision === null) ? null : options.revision;
        htmlBtn = document.getElementById('htmlModeBtn');
        // Safety net: if the HTML button is missing from the DOM, create it
        if (!htmlBtn) {
            var toolbar = document.querySelector('.article-editor-toolbar');
            if (toolbar) {
                htmlBtn = document.createElement('button');
                htmlBtn.type = 'button';
                htmlBtn.id = 'htmlModeBtn';
                htmlBtn.title = 'HTML source mode';
                htmlBtn.innerHTML = '&#60;/&#62;';
                htmlBtn.onclick = function() { toggleHtmlMode(); };
                toolbar.appendChild(htmlBtn);
            }
        }
        // Accessible name + role for the visual composer
        var editorEl = getEditor();
        if (editorEl) {
            editorEl.setAttribute('role', 'textbox');
            editorEl.setAttribute('aria-multiline', 'true');
            if (!editorEl.getAttribute('aria-label')) {
                editorEl.setAttribute('aria-label', editorEl.getAttribute('data-placeholder') || 'Content editor');
            }
        }
        // Give symbol-only toolbar buttons a spoken name from their tooltip
        document.querySelectorAll('.article-editor-toolbar button[title]').forEach(function(btn) {
            if (!btn.getAttribute('aria-label')) btn.setAttribute('aria-label', btn.title);
        });
        if (editorMode === 'edit') {
            wrapBareContent();
        }
        setupKeydown();
        setupPaste();
        setupImageDrop();
        setupLinkClick();
        setupUnsavedChanges();
        setupCounter();
        enhanceFigures();
        captureBaseline();
    };
})();