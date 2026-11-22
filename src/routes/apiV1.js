const express = require('express');
const router = express.Router();
const { getDb } = require('../db');
const { authenticateApiKey, requireScope, hasScope } = require('../middleware/apiAuth');
const { runIdempotentMutation } = require('../services/idempotency');
const {
    LIMITS,
    ApiError,
    parseRfc3339,
    rejectUnknownFields,
    requireText,
    sanitizeArticleInput,
    assertIfMatch,
    requestOrigin,
    configuredOrigin,
    articleView,
    postView,
    recordAudit,
    recordAuditStandalone
} = require('../services/content');
const { generateId, stripHtml, extractImageRefs } = require('../utils/html');
const imageStore = require('../services/images');

const API_VERSION = '2026-11-22';
const SCHEMA_VERSION = 1;
const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;

router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
});

router.use(express.json({ limit: '1mb' }));

router.use((err, req, res, next) => {
    if (err && (err.type === 'entity.too.large' || err.status === 413)) {
        return res.status(413).json({
            error: { code: 'payload_too_large', message: 'Request body is too large (max 1 MB).' }
        });
    }
    if (err && err.type === 'entity.parse.failed') {
        return res.status(400).json({
            error: { code: 'invalid_json', message: 'Request body must be valid JSON.' }
        });
    }
    next(err);
});

router.use(authenticateApiKey);

// Give every authenticated request a stable audit action, including requests
// that fail before a route handler runs its own success audit.
function auditActionFor(req) {
    const p = req.path;
    if (req.method === 'POST' && p === '/articles') return ['article.create_draft', 'article'];
    if (req.method === 'POST' && /^\/articles\/[^/]+\/publish$/.test(p)) return ['article.publish', 'article'];
    if (req.method === 'PATCH' && /^\/articles\/[^/]+$/.test(p)) return ['article.patch', 'article'];
    if (req.method === 'GET' && p === '/articles') return ['articles.list', 'article'];
    if (req.method === 'GET' && /^\/articles\/[^/]+$/.test(p)) return ['article.read', 'article'];
    if (req.method === 'POST' && p === '/posts') return ['post.create', 'post'];
    if (req.method === 'PATCH' && /^\/posts\/[^/]+$/.test(p)) return ['post.patch', 'post'];
    if (req.method === 'GET' && p === '/posts') return ['posts.list', 'post'];
    if (req.method === 'GET' && /^\/posts\/[^/]+$/.test(p)) return ['post.read', 'post'];
    if (req.method === 'GET' && p === '/capabilities') return ['capabilities.read', null];
    return [req.method.toLowerCase() + ' ' + p, null];
}

router.use((req, res, next) => {
    const [action, recordType] = auditActionFor(req);
    req.apiAuditAction = action;
    req.apiAuditRecordType = recordType;
    next();
});

// --- Helpers ---------------------------------------------------------------
function parseLimit(raw) {
    if (raw === undefined || raw === '') return DEFAULT_LIMIT;
    if (typeof raw !== 'string' || !/^\d+$/.test(raw)) {
        throw new ApiError(400, 'invalid_limit', `limit must be an integer from 1 to ${MAX_LIMIT}.`);
    }
    const n = parseInt(raw, 10);
    if (n < 1 || n > MAX_LIMIT) {
        throw new ApiError(400, 'invalid_limit', `limit must be an integer from 1 to ${MAX_LIMIT}.`);
    }
    return n;
}

function encodeCursor(row) {
    return Buffer.from(JSON.stringify({ t: row.timestamp, i: row.id }), 'utf8').toString('base64url');
}

function decodeCursor(raw) {
    if (raw === undefined || raw === '') return null;
    if (typeof raw !== 'string' || raw.length > 400) {
        throw new ApiError(400, 'invalid_cursor', 'The cursor is invalid.');
    }
    try {
        const parsed = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
        if (!parsed || !Number.isFinite(parsed.t) || typeof parsed.i !== 'string'
            || !/^[A-Za-z0-9_-]{1,80}$/.test(parsed.i)) {
            throw new Error('bad cursor');
        }
        return parsed;
    } catch (e) {
        throw new ApiError(400, 'invalid_cursor', 'The cursor is invalid.');
    }
}

function ftsQuery(q) {
    const words = String(q || '').trim()
        .replace(/["""*\-+(){}[\]^~:]/g, '')
        .split(/\s+/)
        .filter(Boolean);
    if (!words.length) return null;
    return words.map((w) => '"' + w.replace(/"/g, '') + '"*').join(' AND ');
}

function articleListQuery(req) {
    const status = req.query.status === undefined ? 'published' : String(req.query.status);
    if (!['published', 'draft', 'all'].includes(status)) {
        throw new ApiError(400, 'invalid_status', 'status must be published, draft, or all.');
    }
    if (status !== 'published' && !hasScope(req, 'articles:drafts:read')) {
        throw new ApiError(403, 'insufficient_scope',
            'Reading drafts requires the articles:drafts:read permission.',
            { required_scope: 'articles:drafts:read' });
    }
    if (!hasScope(req, 'articles:read')) {
        throw new ApiError(403, 'insufficient_scope',
            'This API key does not include the articles:read permission.',
            { required_scope: 'articles:read' });
    }
    return status;
}

function assertArticleRead(req, article) {
    if (!hasScope(req, 'articles:read')) {
        throw new ApiError(403, 'insufficient_scope',
            'This API key does not include the articles:read permission.',
            { required_scope: 'articles:read' });
    }
    if (article.status === 'draft' && !hasScope(req, 'articles:drafts:read')) {
        // Hide draft existence entirely.
        throw new ApiError(404, 'not_found', 'Article not found.');
    }
}

async function loadArticle(conn, id) {
    const row = await conn.get('SELECT * FROM articles WHERE id = ?', [id]);
    if (!row) throw new ApiError(404, 'not_found', 'Article not found.');
    return row;
}

async function loadPost(conn, id) {
    const row = await conn.get('SELECT * FROM entries WHERE id = ?', [id]);
    if (!row) throw new ApiError(404, 'not_found', 'Post not found.');
    return row;
}

function setEtag(res, view) {
    if (view && view.etag) res.set('ETag', view.etag);
}

function audit(req, conn, action, recordType, recordId, result) {
    return recordAudit(conn, {
        keyId: req.apiKey.id,
        keyLabel: req.apiKey.label,
        action,
        recordType,
        recordId,
        result
    });
}

// Re-index a single article row inside the transaction.
async function reindexArticle(tx, row) {
    await tx.run('DELETE FROM articles_fts WHERE id = ?', [row.id]);
    await tx.run(
        'INSERT INTO articles_fts (id, title, content) VALUES (?, ?, ?)',
        [row.id, row.title, stripHtml(row.content)]
    );
}

async function reindexPost(tx, row) {
    await tx.run('DELETE FROM entries_fts WHERE id = ?', [row.id]);
    await tx.run('INSERT INTO entries_fts (id, content) VALUES (?, ?)', [row.id, row.content]);
}

// --- Capabilities ----------------------------------------------------------
router.get('/capabilities', async (req, res) => {
    const origin = requestOrigin(req);
    res.json({
        api_version: API_VERSION,
        schema_version: SCHEMA_VERSION,
        effective_scopes: req.apiKey.scopes,
        content_types: {
            posts: {
                fields: ['content_text', 'timestamp'],
                behavior: 'Short plain-text posts are public immediately.'
            },
            articles: {
                fields: ['title', 'content_html', 'timestamp', 'status'],
                statuses: ['draft', 'published'],
                behavior: 'Exact saved HTML is returned as content_html; content_text is derived.'
            }
        },
        dates: {
            format: 'RFC3339 with an explicit offset',
            stored_timezone: 'UTC',
            note: 'Omit timestamp to use the server current time. Invalid or ambiguous dates are rejected.'
        },
        pagination: {
            style: 'cursor',
            order: 'timestamp descending, then id descending',
            default_limit: DEFAULT_LIMIT,
            max_limit: MAX_LIMIT,
            fields: ['items', 'next_cursor', 'has_more']
        },
        concurrency: {
            revision_field: 'revision',
            etag_header: 'ETag',
            precondition_header: 'If-Match',
            note: 'PATCH and publish require If-Match from the latest read.'
        },
        idempotency: {
            header: 'Idempotency-Key',
            required_for: 'all POST/PATCH requests',
            retention_days: 7
        },
        limits: {
            article_html_bytes: LIMITS.articleHtmlBytes,
            post_text_bytes: LIMITS.postTextBytes,
            title_chars: LIMITS.titleChars,
            request_body_bytes: 1024 * 1024
        },
        origin: {
            configured: !!configuredOrigin(),
            canonical: origin
        }
    });
});

// --- Posts -----------------------------------------------------------------
router.get('/posts', requireScope('posts:read'), async (req, res) => {
    const db = getDb();
    const limit = parseLimit(req.query.limit);
    const cursor = decodeCursor(req.query.cursor);
    const q = ftsQuery(req.query.q);
    const origin = requestOrigin(req);

    const params = [];
    let sql;
    if (q) {
        sql = `SELECT e.* FROM entries e
               JOIN entries_fts f ON e.id = f.id
               WHERE entries_fts MATCH ?`;
        params.push(q);
    } else {
        sql = 'SELECT e.* FROM entries e WHERE 1=1';
    }
    if (cursor) {
        sql += ' AND (e.timestamp < ? OR (e.timestamp = ? AND e.id < ?))';
        params.push(cursor.t, cursor.t, cursor.i);
    }
    sql += ' ORDER BY e.timestamp DESC, e.id DESC LIMIT ?';
    params.push(limit + 1);

    const rows = await db.all(sql, params);
    const hasMore = rows.length > limit;
    const page = rows.slice(0, limit);
    const items = await Promise.all(page.map((row) => postView(row, origin, { content: false })));
    res.json({
        items,
        next_cursor: hasMore ? encodeCursor(page[page.length - 1]) : null,
        has_more: hasMore
    });
});

router.get('/posts/:id', requireScope('posts:read'), async (req, res) => {
    const db = getDb();
    const row = await loadPost(db, req.params.id);
    const view = await postView(row, requestOrigin(req), { content: true });
    setEtag(res, view);
    res.json(view);
});

router.post('/posts', requireScope('posts:publish'), async (req, res) => {
    rejectUnknownFields(req.body, ['content_text', 'timestamp']);
    const content = requireText(req.body.content_text, 'content_text', LIMITS.postTextBytes);
    const timestamp = req.body.timestamp === undefined ? Date.now() : parseRfc3339(req.body.timestamp, 'timestamp');
    const origin = requestOrigin(req);

    await runIdempotentMutation(req, res, async (tx) => {
        const row = {
            id: generateId(),
            content,
            timestamp,
            revision: 1,
            updated_at: Date.now()
        };
        await tx.run(
            'INSERT INTO entries (id, content, timestamp, revision, updated_at) VALUES (?, ?, ?, ?, ?)',
            [row.id, row.content, row.timestamp, row.revision, row.updated_at]
        );
        await reindexPost(tx, row);
        await audit(req, tx, 'post.create', 'post', row.id, 201);
        return {
            status: 201,
            body: await postView(row, origin, { content: true }),
            resourceId: row.id
        };
    });
});

router.patch('/posts/:id', requireScope('posts:publish'), async (req, res) => {
    rejectUnknownFields(req.body, ['content_text', 'timestamp']);
    if (req.body.content_text === undefined && req.body.timestamp === undefined) {
        throw new ApiError(400, 'validation_error', 'Supply at least one of content_text or timestamp.');
    }
    const nextContent = req.body.content_text === undefined
        ? undefined
        : requireText(req.body.content_text, 'content_text', LIMITS.postTextBytes);
    const nextTimestamp = req.body.timestamp === undefined
        ? undefined
        : parseRfc3339(req.body.timestamp, 'timestamp');
    const origin = requestOrigin(req);

    await runIdempotentMutation(req, res, async (tx) => {
        const current = await loadPost(tx, req.params.id);
        await assertIfMatch(req, current);

        const content = nextContent === undefined ? current.content : nextContent;
        const timestamp = nextTimestamp === undefined ? current.timestamp : nextTimestamp;
        const updatedAt = Date.now();
        await tx.run(
            'UPDATE entries SET content = ?, timestamp = ?, updated_at = ?, revision = revision + 1 WHERE id = ?',
            [content, timestamp, updatedAt, current.id]
        );
        const row = await loadPost(tx, current.id);
        if (nextContent !== undefined) await reindexPost(tx, row);
        await audit(req, tx, 'post.patch', 'post', row.id, 200);
        return { status: 200, body: await postView(row, origin, { content: true }) };
    });
});

// --- Articles --------------------------------------------------------------
router.get('/articles', async (req, res) => {
    const db = getDb();
    const status = articleListQuery(req);
    const limit = parseLimit(req.query.limit);
    const cursor = decodeCursor(req.query.cursor);
    const q = ftsQuery(req.query.q);
    const origin = requestOrigin(req);

    const params = [];
    let sql;
    if (q) {
        sql = `SELECT a.* FROM articles a
               JOIN articles_fts f ON a.id = f.id
               WHERE articles_fts MATCH ?`;
        params.push(q);
    } else {
        sql = 'SELECT a.* FROM articles a WHERE 1=1';
    }
    if (status !== 'all') {
        sql += ' AND a.status = ?';
        params.push(status);
    }
    if (cursor) {
        sql += ' AND (a.timestamp < ? OR (a.timestamp = ? AND a.id < ?))';
        params.push(cursor.t, cursor.t, cursor.i);
    }
    sql += ' ORDER BY a.timestamp DESC, a.id DESC LIMIT ?';
    params.push(limit + 1);

    const rows = await db.all(sql, params);
    const hasMore = rows.length > limit;
    const page = rows.slice(0, limit);
    const items = await Promise.all(page.map((row) => articleView(row, origin, { content: false })));
    res.json({
        items,
        next_cursor: hasMore ? encodeCursor(page[page.length - 1]) : null,
        has_more: hasMore
    });
});

router.get('/articles/:id', async (req, res) => {
    const db = getDb();
    const row = await loadArticle(db, req.params.id);
    assertArticleRead(req, row);
    const view = await articleView(row, requestOrigin(req), { content: true });
    setEtag(res, view);
    res.json(view);
});

router.post('/articles', requireScope('articles:drafts:write'), async (req, res) => {
    rejectUnknownFields(req.body, ['title', 'content_html', 'timestamp', 'status']);
    if (req.body.status !== undefined && req.body.status !== 'draft') {
        throw new ApiError(400, 'status_not_allowed',
            'This endpoint only creates drafts. Use POST /articles/:id/publish to publish.');
    }
    const title = requireText(req.body.title, 'title', 4 * 1024, LIMITS.titleChars).trim();
    const content = sanitizeArticleInput(req.body.content_html);
    const timestamp = req.body.timestamp === undefined ? Date.now() : parseRfc3339(req.body.timestamp, 'timestamp');
    const origin = requestOrigin(req);

    await runIdempotentMutation(req, res, async (tx) => {
        const row = {
            id: generateId(),
            title,
            content,
            timestamp,
            status: 'draft',
            revision: 1,
            updated_at: Date.now()
        };
        await tx.run(
            `INSERT INTO articles (id, title, content, timestamp, status, revision, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [row.id, row.title, row.content, row.timestamp, row.status, row.revision, row.updated_at]
        );
        await reindexArticle(tx, row);
        await audit(req, tx, 'article.create_draft', 'article', row.id, 201);
        return {
            status: 201,
            body: await articleView(row, origin, { content: true }),
            resourceId: row.id
        };
    });
});

router.patch('/articles/:id', async (req, res) => {
    rejectUnknownFields(req.body, ['title', 'content_html', 'timestamp']);
    if (req.body.title === undefined && req.body.content_html === undefined && req.body.timestamp === undefined) {
        throw new ApiError(400, 'validation_error', 'Supply at least one of title, content_html, or timestamp.');
    }
    const nextTitle = req.body.title === undefined
        ? undefined
        : requireText(req.body.title, 'title', 4 * 1024, LIMITS.titleChars).trim();
    const nextContent = req.body.content_html === undefined
        ? undefined
        : sanitizeArticleInput(req.body.content_html);
    const nextTimestamp = req.body.timestamp === undefined
        ? undefined
        : parseRfc3339(req.body.timestamp, 'timestamp');
    const origin = requestOrigin(req);

    await runIdempotentMutation(req, res, async (tx) => {
        const current = await loadArticle(tx, req.params.id);
        req.apiAuditRecordId = current.id;

        // Hide draft existence exactly like GET: a key that cannot see drafts
        // must get 404, not 403. Only keys that can already see drafts get the
        // more specific insufficient_scope error.
        if (current.status === 'draft' && !hasScope(req, 'articles:drafts:read')) {
            throw new ApiError(404, 'not_found', 'Article not found.');
        }
        if (current.status === 'draft' && !hasScope(req, 'articles:drafts:write')) {
            throw new ApiError(403, 'insufficient_scope',
                'Editing drafts requires the articles:drafts:write permission.',
                { required_scope: 'articles:drafts:write' });
        }
        if (current.status === 'published' && !hasScope(req, 'articles:published:write')) {
            throw new ApiError(403, 'insufficient_scope',
                'Editing live articles requires the articles:published:write permission.',
                { required_scope: 'articles:published:write' });
        }

        await assertIfMatch(req, current);

        const title = nextTitle === undefined ? current.title : nextTitle;
        const content = nextContent === undefined ? current.content : nextContent;
        const timestamp = nextTimestamp === undefined ? current.timestamp : nextTimestamp;
        const updatedAt = Date.now();

        await tx.run(
            `UPDATE articles
             SET title = ?, content = ?, timestamp = ?, updated_at = ?, revision = revision + 1
             WHERE id = ?`,
            [title, content, timestamp, updatedAt, current.id]
        );
        const row = await loadArticle(tx, current.id);
        if (nextTitle !== undefined || nextContent !== undefined) {
            await reindexArticle(tx, row);
        }

        const removedImages = nextContent === undefined
            ? []
            : extractImageRefs(current.content).filter((id) => !extractImageRefs(content).includes(id));

        await audit(req, tx, 'article.patch', 'article', row.id, 200);
        return {
            status: 200,
            body: await articleView(row, origin, { content: true }),
            // API clients have no undo history. Do not hard-delete a freshly
            // removed image: run the same 24h orphan grace sweep used at boot.
            afterCommit: removedImages.length
                ? () => imageStore.reconcileOrphans()
                : undefined
        };
    });
});

router.post('/articles/:id/publish', async (req, res) => {
    rejectUnknownFields(req.body, ['published_at', 'preserve_date']);
    if (req.body.preserve_date !== undefined && typeof req.body.preserve_date !== 'boolean') {
        throw new ApiError(400, 'validation_error', 'preserve_date must be a boolean.');
    }
    const hasDate = req.body.published_at !== undefined;
    const preserve = req.body.preserve_date === true;
    if (hasDate && preserve) {
        throw new ApiError(400, 'validation_error', 'Choose either published_at or preserve_date, not both.');
    }
    if (!hasDate && !preserve) {
        throw new ApiError(400, 'publication_date_required',
            'Publishing needs published_at (RFC3339) or preserve_date: true.');
    }
    const publishedAt = hasDate ? parseRfc3339(req.body.published_at, 'published_at') : null;
    const origin = requestOrigin(req);

    await runIdempotentMutation(req, res, async (tx) => {
        const current = await loadArticle(tx, req.params.id);
        req.apiAuditRecordId = current.id;

        // Draft existence is hidden (404) unless the key can read drafts.
        if (current.status === 'draft' && !hasScope(req, 'articles:drafts:read')) {
            throw new ApiError(404, 'not_found', 'Article not found.');
        }
        if (!hasScope(req, 'articles:publish')) {
            throw new ApiError(403, 'insufficient_scope',
                'This API key does not include the articles:publish permission.',
                { required_scope: 'articles:publish' });
        }
        if (current.status === 'published') {
            throw new ApiError(409, 'already_published', 'This article is already published.');
        }

        await assertIfMatch(req, current);

        const timestamp = preserve ? current.timestamp : publishedAt;
        await tx.run(
            `UPDATE articles
             SET status = 'published', timestamp = ?, updated_at = ?, revision = revision + 1
             WHERE id = ?`,
            [timestamp, Date.now(), current.id]
        );
        const row = await loadArticle(tx, current.id);
        await audit(req, tx, 'article.publish', 'article', row.id, 200);
        return { status: 200, body: await articleView(row, origin, { content: true }) };
    });
});

// --- Errors ----------------------------------------------------------------
router.use((req, res) => {
    res.status(404).json({ error: { code: 'not_found', message: 'API endpoint not found.' } });
});

const AUDITED_FAILURE_STATUSES = new Set([400, 403, 404, 409, 412, 413, 428]);

router.use(async (err, req, res, next) => {
    if (res.headersSent) return next(err);
    const status = err instanceof ApiError
        ? err.status
        : (err && (err.status === 413 || err.type === 'entity.too.large') ? 413 : 500);

    // Record authenticated denials and failures. No bodies, titles or secrets.
    if (req.apiKey && AUDITED_FAILURE_STATUSES.has(status)) {
        try {
            await recordAuditStandalone({
                keyId: req.apiKey.id,
                keyLabel: req.apiKey.label,
                action: req.apiAuditAction || 'api.request',
                recordType: req.apiAuditRecordType || null,
                recordId: req.apiAuditRecordId || null,
                result: status
            });
        } catch (e) {}
    }

    if (err instanceof ApiError) {
        return res.status(err.status).json({
            error: {
                code: err.code,
                message: err.message,
                ...(err.details ? { details: err.details } : {})
            }
        });
    }
    // Never log Authorization headers or request bodies.
    console.error('API error:', err && err.message ? err.message : err);
    res.status(500).json({ error: { code: 'internal_error', message: 'Unexpected server error.' } });
});

module.exports = router;
