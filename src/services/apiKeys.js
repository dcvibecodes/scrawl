const crypto = require('crypto');
const { getDb } = require('../db');
const { getSessionSecret } = require('../config');
const { runWrite } = require('./content');

const KEY_PREFIX = 'scr';
const SECRET_BYTES = 32;

const SCOPES = [
    {
        name: 'posts:read',
        label: 'Read posts',
        description: 'List and read published short posts.'
    },
    {
        name: 'articles:read',
        label: 'Read published articles',
        description: 'List and read published articles, including exact saved HTML.'
    },
    {
        name: 'articles:drafts:read',
        label: 'Read drafts (private)',
        description: 'See draft titles, content, counts and search results. Requires read access to articles.'
    },
    {
        name: 'articles:drafts:write',
        label: 'Create and edit drafts',
        description: 'Create drafts and edit draft articles. Requires draft read access. Never publishes.'
    },
    {
        name: 'articles:published:write',
        label: 'Edit live articles',
        description: 'Edit already-published articles, including title-only changes. This changes public content.'
    },
    {
        name: 'articles:publish',
        label: 'Publish articles',
        description: 'Move a draft to published. This is a live public change and requires article read access.'
    },
    {
        name: 'posts:publish',
        label: 'Publish short posts',
        description: 'Create and edit short posts. Posts are immediately public. Requires read access to posts.'
    }
];

const SCOPE_NAMES = SCOPES.map((s) => s.name);
const READ_ONLY_SCOPES = ['posts:read', 'articles:read'];

const SCOPE_DEPENDENCIES = {
    'articles:drafts:read': ['articles:read'],
    'articles:drafts:write': ['articles:drafts:read'],
    'articles:published:write': ['articles:read'],
    'articles:publish': ['articles:read'],
    'posts:publish': ['posts:read']
};

function normalizeScopes(input) {
    if (!Array.isArray(input)) {
        const err = new Error('scopes must be an array.');
        err.status = 400;
        err.code = 'validation_error';
        throw err;
    }
    const unique = [...new Set(input.map((s) => String(s)))];
    const unknown = unique.filter((s) => !SCOPE_NAMES.includes(s));
    if (unknown.length) {
        const err = new Error(`Unknown scope${unknown.length > 1 ? 's' : ''}: ${unknown.join(', ')}.`);
        err.status = 400;
        err.code = 'validation_error';
        throw err;
    }
    if (!unique.length) {
        const err = new Error('Choose at least one permission.');
        err.status = 400;
        err.code = 'validation_error';
        throw err;
    }
    const missing = [];
    for (const scope of unique) {
        for (const dep of SCOPE_DEPENDENCIES[scope] || []) {
            if (!unique.includes(dep)) missing.push(dep);
        }
    }
    if (missing.length) {
        const err = new Error(`The selected permissions also require: ${[...new Set(missing)].join(', ')}.`);
        err.status = 400;
        err.code = 'validation_error';
        throw err;
    }
    return unique;
}

function hashSecret(secret) {
    return crypto.createHmac('sha256', getSessionSecret()).update(secret).digest('hex');
}

function safeEqualHex(a, b) {
    if (typeof a !== 'string' || typeof b !== 'string') return false;
    const ab = Buffer.from(a, 'hex');
    const bb = Buffer.from(b, 'hex');
    if (ab.length !== bb.length || ab.length === 0) return false;
    return crypto.timingSafeEqual(ab, bb);
}

function newLookupId() {
    return crypto.randomBytes(8).toString('hex');
}

function generateKey() {
    const lookupId = newLookupId();
    const secret = crypto.randomBytes(SECRET_BYTES).toString('base64url');
    const prefix = `${KEY_PREFIX}_${lookupId}_`;
    return { lookupId, secret, prefix, fullKey: prefix + secret, secretHash: hashSecret(secret) };
}

function parseKey(fullKey) {
    const m = String(fullKey || '').match(/^scr_([a-f0-9]{16})_([A-Za-z0-9_-]{20,})$/);
    if (!m) return null;
    return { lookupId: m[1], secret: m[2] };
}

function maskedKey(row) {
    return `${row.prefix}••••••••`;
}

async function createKey(opts) {
    const label = String(opts.label || '').trim();
    if (!label) {
        const err = new Error('Label is required.');
        err.status = 400;
        err.code = 'validation_error';
        throw err;
    }
    if (label.length > 60) {
        const err = new Error('Label must be 60 characters or fewer.');
        err.status = 400;
        err.code = 'validation_error';
        throw err;
    }
    const scopes = normalizeScopes(opts.scopes);
    const expiresAt = opts.expiresAt == null ? null : opts.expiresAt;
    if (expiresAt != null && (!Number.isFinite(expiresAt) || expiresAt <= Date.now())) {
        const err = new Error('Expiry must be in the future.');
        err.status = 400;
        err.code = 'validation_error';
        throw err;
    }

    const key = generateKey();
    await runWrite(
        `INSERT INTO api_keys (id, label, prefix, secret_hash, scopes, created_at, expires_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [key.lookupId, label, key.prefix, key.secretHash, JSON.stringify(scopes), Date.now(), expiresAt]
    );
    return {
        id: key.lookupId,
        label,
        key: key.fullKey,
        prefix: key.prefix,
        scopes,
        createdAt: Date.now(),
        expiresAt
    };
}

async function listKeys() {
    const db = getDb();
    const rows = await db.all('SELECT * FROM api_keys ORDER BY created_at DESC');
    return rows.map((row) => ({
        id: row.id,
        label: row.label,
        masked: maskedKey(row),
        scopes: JSON.parse(row.scopes || '[]'),
        createdAt: row.created_at,
        lastUsedAt: row.last_used_at || null,
        expiresAt: row.expires_at || null,
        revokedAt: row.revoked_at || null
    }));
}

async function revokeKey(id) {
    const db = getDb();
    const row = await db.get('SELECT id, revoked_at FROM api_keys WHERE id = ?', [id]);
    if (!row) return null;
    let revokedAt = row.revoked_at;
    if (!revokedAt) {
        revokedAt = Date.now();
        await runWrite(
            'UPDATE api_keys SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL',
            [revokedAt, id]
        );
        // Reconcile with the stored value in case a concurrent revoke won.
        const current = await db.get('SELECT revoked_at FROM api_keys WHERE id = ?', [id]);
        if (current && current.revoked_at) revokedAt = current.revoked_at;
    }
    return { id: row.id, revokedAt };
}

// Permanently remove a revoked key row. The key's audit rows store a snapshot
// of key_id and key_label (there is no foreign key), so they remain intact and
// useful after deletion. Delete only revoked rows; active keys must be revoked
// first. Authentication still loads the key row, so a deleted key can never
// authenticate or reappear in the list.
async function deleteRevokedKey(id) {
    const result = await runWrite(
        'DELETE FROM api_keys WHERE id = ? AND revoked_at IS NOT NULL',
        [id]
    );
    if (result && result.changes > 0) return { status: 'deleted', id };
    const row = await getDb().get('SELECT id, revoked_at FROM api_keys WHERE id = ?', [id]);
    if (!row) return { status: 'not_found' };
    return { status: 'not_revoked' };
}

// Returns { key } on success or { reason } on failure. Reasons:
// invalid | expired | revoked
async function verifyKey(fullKey) {
    const parsed = parseKey(fullKey);
    if (!parsed) return { reason: 'invalid' };
    const db = getDb();
    const row = await db.get('SELECT * FROM api_keys WHERE id = ?', [parsed.lookupId]);
    if (!row) return { reason: 'invalid' };
    if (!safeEqualHex(hashSecret(parsed.secret), row.secret_hash)) return { reason: 'invalid' };
    if (row.revoked_at) return { reason: 'revoked' };
    if (row.expires_at != null && row.expires_at <= Date.now()) return { reason: 'expired' };
    return {
        key: {
            id: row.id,
            label: row.label,
            scopes: JSON.parse(row.scopes || '[]'),
            createdAt: row.created_at,
            expiresAt: row.expires_at || null
        }
    };
}

async function touchKey(id) {
    await runWrite('UPDATE api_keys SET last_used_at = ? WHERE id = ?', [Date.now(), id]);
}

async function recentAudit(limit) {
    const db = getDb();
    const max = Math.min(Math.max(parseInt(limit || '10', 10) || 10, 1), 50);
    return db.all(
        `SELECT id, key_id, key_label, action, record_type, record_id, result, created_at
         FROM api_audit ORDER BY id DESC LIMIT ?`,
        [max]
    );
}

module.exports = {
    SCOPES,
    SCOPE_NAMES,
    READ_ONLY_SCOPES,
    normalizeScopes,
    createKey,
    listKeys,
    revokeKey,
    deleteRevokedKey,
    verifyKey,
    touchKey,
    parseKey,
    maskedKey,
    recentAudit
};
