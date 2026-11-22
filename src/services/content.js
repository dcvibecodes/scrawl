const { getDb, AUDIT_MAX_ROWS } = require('../db');
const { sanitizeArticleHtml, stripHtml } = require('../utils/html');

const LIMITS = {
    articleHtmlBytes: 200 * 1024,
    postTextBytes: 20 * 1024,
    titleChars: 300,
    labelChars: 60
};

class ApiError extends Error {
    constructor(status, code, message, details) {
        super(message);
        this.status = status;
        this.code = code;
        this.details = details;
    }
}

// --- Serialized write transactions -----------------------------------------
// The app uses one shared SQLite connection. Interleaving BEGIN/COMMIT across
// concurrent requests would corrupt transaction state, so every write path
// (browser and API) queues here.
let writeQueue = Promise.resolve();

function withWriteLock(fn) {
    const run = writeQueue.then(() => fn());
    writeQueue = run.catch(() => {});
    return run;
}

// Single-statement writes must come through here so they cannot interleave
// with an open BEGIN IMMEDIATE transaction on the shared connection.
function runWrite(sql, params) {
    return withWriteLock(() => getDb().run(sql, params));
}

async function withTransaction(fn) {
    return withWriteLock(async () => {
        const conn = getDb();
        await conn.run('BEGIN IMMEDIATE');
        try {
            // Test-only hook: lets concurrency tests hold a transaction open
            // while other writes are attempted.
            const delay = parseInt(process.env.SCRAWL_TEST_WRITE_DELAY_MS || '0', 10);
            if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay));
            const result = await fn(conn);
            await conn.run('COMMIT');
            return result;
        } catch (err) {
            try { await conn.run('ROLLBACK'); } catch (e) {}
            throw err;
        }
    });
}

// --- Dates -----------------------------------------------------------------
const RFC3339 = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/;

// Strict RFC3339 with an explicit offset. Returns epoch ms.
function parseRfc3339(value, field) {
    if (typeof value !== 'string' || !RFC3339.test(value.trim())) {
        throw new ApiError(400, 'invalid_date',
            `${field} must be an RFC3339 timestamp with an offset, e.g. 2026-11-22T14:30:00Z.`,
            { field });
    }
    const ms = Date.parse(value.trim());
    if (!Number.isFinite(ms)) {
        throw new ApiError(400, 'invalid_date', `${field} is not a valid date.`, { field });
    }
    return ms;
}

function toIso(ms) {
    return new Date(ms).toISOString();
}

// --- Validation helpers ----------------------------------------------------
function rejectUnknownFields(body, allowed) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
        throw new ApiError(400, 'validation_error', 'Request body must be a JSON object.');
    }
    const unknown = Object.keys(body).filter((k) => !allowed.includes(k));
    if (unknown.length) {
        throw new ApiError(400, 'unknown_field',
            `Unknown field${unknown.length > 1 ? 's' : ''}: ${unknown.join(', ')}.`,
            { fields: unknown });
    }
}

function requireText(value, field, maxBytes, maxChars) {
    if (typeof value !== 'string') {
        throw new ApiError(400, 'validation_error', `${field} must be a string.`, { field });
    }
    if (!value.trim()) {
        throw new ApiError(400, 'validation_error', `${field} cannot be empty.`, { field });
    }
    if (Buffer.byteLength(value, 'utf8') > maxBytes) {
        throw new ApiError(413, 'payload_too_large',
            `${field} exceeds the ${maxBytes} byte limit.`, { field, max_bytes: maxBytes });
    }
    if (maxChars && value.length > maxChars) {
        throw new ApiError(400, 'validation_error',
            `${field} exceeds the ${maxChars} character limit.`, { field, max_chars: maxChars });
    }
    return value;
}

// Decode the encodings commonly used to smuggle dangerous link schemes.
function decodeForSchemeCheck(value) {
    let s = String(value);
    for (let i = 0; i < 3; i++) {
        s = s
            .replace(/&#x([0-9a-f]+);?/gi, (m, hex) => String.fromCharCode(parseInt(hex, 16)))
            .replace(/&#([0-9]+);?/g, (m, dec) => String.fromCharCode(parseInt(dec, 10)))
            .replace(/&colon;/gi, ':')
            .replace(/%([0-9a-f]{2})/gi, (m, hex) => String.fromCharCode(parseInt(hex, 16)));
    }
    return s.replace(/[\u0000-\u0020]/g, '').toLowerCase();
}

function assertSafeLinks(html) {
    const decoded = decodeForSchemeCheck(html);
    const bad = /(?:href|src)\s*=\s*["']?(?:javascript|data|vbscript):/.test(decoded);
    if (bad) {
        throw new ApiError(400, 'unsafe_content',
            'Links and images may not use javascript:, data:, or vbscript: URLs.');
    }
}

function sanitizeArticleInput(contentHtml) {
    if (typeof contentHtml !== 'string') {
        throw new ApiError(400, 'validation_error', 'content_html must be a string.', { field: 'content_html' });
    }
    if (!stripHtml(contentHtml).trim()) {
        throw new ApiError(400, 'validation_error', 'content_html cannot be empty.', { field: 'content_html' });
    }
    if (Buffer.byteLength(contentHtml, 'utf8') > LIMITS.articleHtmlBytes) {
        throw new ApiError(413, 'payload_too_large',
            `content_html exceeds the ${LIMITS.articleHtmlBytes} byte limit.`,
            { field: 'content_html', max_bytes: LIMITS.articleHtmlBytes });
    }
    assertSafeLinks(contentHtml);
    const sanitized = sanitizeArticleHtml(contentHtml);
    if (!stripHtml(sanitized).trim()) {
        throw new ApiError(400, 'validation_error',
            'content_html contains no readable content after sanitization.', { field: 'content_html' });
    }
    return sanitized;
}

// --- Revisions / ETags -----------------------------------------------------
let anchorCache = null;

async function getAnchor() {
    if (anchorCache) return anchorCache;
    const row = await getDb().get("SELECT value FROM meta WHERE key = 'db_anchor'");
    if (!row || !row.value) throw new Error('Database anchor missing.');
    anchorCache = row.value;
    return anchorCache;
}

async function etagFor(revision) {
    return `"${await getAnchor()}.${revision}"`;
}

function parseEtag(value) {
    if (typeof value !== 'string') return null;
    const trimmed = value.trim();
    const unquoted = trimmed.startsWith('W/') ? trimmed.slice(2) : trimmed;
    const m = unquoted.match(/^"([a-f0-9]{32})\.(\d+)"$/);
    if (!m) return null;
    return { anchor: m[1], revision: parseInt(m[2], 10) };
}

async function assertIfMatch(req, row) {
    const header = req.get('if-match');
    if (!header) {
        throw new ApiError(428, 'precondition_required',
            'If-Match with the current ETag is required for this operation.');
    }
    const parsed = parseEtag(header);
    if (!parsed) {
        throw new ApiError(400, 'invalid_if_match',
            'If-Match must contain the ETag returned by a read.');
    }
    const anchor = await getAnchor();
    if (parsed.anchor !== anchor || parsed.revision !== row.revision) {
        throw new ApiError(412, 'revision_conflict',
            'The record changed since it was read. Re-read it and retry.',
            { current_etag: await etagFor(row.revision) });
    }
}

// --- Canonical URLs --------------------------------------------------------
function configuredOrigin() {
    const raw = (process.env.SCRAWL_PUBLIC_ORIGIN || '').trim();
    if (!raw) return null;
    try {
        const u = new URL(raw);
        if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
        return u.origin;
    } catch (e) {
        return null;
    }
}

function requestOrigin(req) {
    const configured = configuredOrigin();
    if (configured) return configured;
    // Fallback for local installs/tests. Set SCRAWL_PUBLIC_ORIGIN in production
    // so URLs never depend on a client-supplied Host header.
    const host = String(req.get('host') || '').replace(/[^a-z0-9.\-:\[\]]/gi, '');
    return `${req.protocol}://${host}`;
}

function canonicalUrl(origin, type, id) {
    return type === 'article' ? `${origin}/articles/${id}` : `${origin}/post/${id}`;
}

// --- Serializers -----------------------------------------------------------
async function articleView(row, origin, opts) {
    const options = opts || {};
    const published = row.status === 'published';
    const view = {
        id: row.id,
        type: 'article',
        title: row.title,
        status: row.status,
        timestamp: toIso(row.timestamp),
        updated_at: toIso(row.updated_at || row.timestamp),
        revision: row.revision,
        etag: await etagFor(row.revision),
        url: published ? canonicalUrl(origin, 'article', row.id) : null,
        owner_preview_url: `${origin}/articles/${row.id}`,
        owner_edit_url: `${origin}/articles/${row.id}/edit`
    };
    if (options.content) {
        view.content_html = row.content;
        view.content_text = stripHtml(row.content);
    }
    return view;
}

async function postView(row, origin, opts) {
    const options = opts || {};
    const view = {
        id: row.id,
        type: 'post',
        timestamp: toIso(row.timestamp),
        updated_at: toIso(row.updated_at || row.timestamp),
        revision: row.revision,
        etag: await etagFor(row.revision),
        url: canonicalUrl(origin, 'post', row.id),
        owner_preview_url: `${origin}/post/${row.id}`,
        owner_edit_url: `${origin}/edit/${row.id}`
    };
    if (options.content) view.content_text = row.content;
    return view;
}

// --- Audit -----------------------------------------------------------------
// Call inside an existing transaction (pass its connection).
async function recordAudit(conn, entry) {
    await conn.run(
        `INSERT INTO api_audit (key_id, key_label, action, record_type, record_id, result, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [entry.keyId, entry.keyLabel, entry.action, entry.recordType || null,
            entry.recordId || null, entry.result, Date.now()]
    );
    await conn.run(
        `DELETE FROM api_audit WHERE id NOT IN (
            SELECT id FROM api_audit ORDER BY id DESC LIMIT ?
        )`,
        [AUDIT_MAX_ROWS]
    );
}

// Call outside a transaction (for denied/failed authenticated attempts).
function recordAuditStandalone(entry) {
    return withWriteLock(async () => {
        await recordAudit(getDb(), entry);
    });
}

module.exports = {
    LIMITS,
    ApiError,
    withWriteLock,
    runWrite,
    withTransaction,
    parseRfc3339,
    toIso,
    rejectUnknownFields,
    requireText,
    sanitizeArticleInput,
    assertSafeLinks,
    etagFor,
    parseEtag,
    assertIfMatch,
    configuredOrigin,
    requestOrigin,
    canonicalUrl,
    articleView,
    postView,
    recordAudit,
    recordAuditStandalone
};
