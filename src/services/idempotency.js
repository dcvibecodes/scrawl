const crypto = require('crypto');
const { ApiError, withTransaction } = require('./content');

function stableStringify(value) {
    if (value === null || typeof value !== 'object') return JSON.stringify(value);
    if (Array.isArray(value)) return '[' + value.map(stableStringify).join(',') + ']';
    const keys = Object.keys(value).sort();
    return '{' + keys.map((k) => JSON.stringify(k) + ':' + stableStringify(value[k])).join(',') + '}';
}

function fingerprint(req, body) {
    const parts = [
        req.method.toUpperCase(),
        req.baseUrl + req.path,
        req.get('if-match') || '',
        stableStringify(body === undefined ? null : body)
    ];
    return crypto.createHash('sha256').update(parts.join('\n')).digest('hex');
}

// Every API mutation runs through here. Same key + same request replays the
// original committed response; same key + different payload returns 409.
async function runIdempotentMutation(req, res, handler) {
    const idemKey = String(req.get('idempotency-key') || '').trim();
    if (!idemKey) {
        throw new ApiError(400, 'idempotency_key_required',
            'Send an Idempotency-Key header so retries cannot create duplicates.');
    }
    if (idemKey.length > 200) {
        throw new ApiError(400, 'validation_error', 'Idempotency-Key is too long (max 200 characters).');
    }

    const route = req.baseUrl + req.path;
    const hash = fingerprint(req, req.body);
    const keyId = req.apiKey.id;

    const result = await withTransaction(async (db) => {
        const existing = await db.get(
            `SELECT payload_hash, status, response_json
             FROM api_idempotency
             WHERE key_id = ? AND method = ? AND route = ? AND idem_key = ?`,
            [keyId, req.method.toUpperCase(), route, idemKey]
        );
        if (existing) {
            if (existing.payload_hash !== hash) {
                throw new ApiError(409, 'idempotency_conflict',
                    'This Idempotency-Key was already used with a different request.');
            }
            return { replay: existing };
        }

        const outcome = await handler(db);
        const status = outcome.status || 200;
        const body = outcome.body;
        await db.run(
            `INSERT INTO api_idempotency
                (key_id, method, route, idem_key, payload_hash, status, response_json, resource_id, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [keyId, req.method.toUpperCase(), route, idemKey, hash, status,
                JSON.stringify(body), outcome.resourceId || null, Date.now()]
        );
        return { outcome };
    });

    if (result.replay) {
        const body = JSON.parse(result.replay.response_json);
        if (body && body.etag) res.set('ETag', body.etag);
        res.status(result.replay.status).json(body);
        return;
    }

    const outcome = result.outcome;
    if (typeof outcome.afterCommit === 'function') {
        try { await outcome.afterCommit(); } catch (e) {}
    }
    if (outcome.body && outcome.body.etag) res.set('ETag', outcome.body.etag);
    res.status(outcome.status || 200).json(outcome.body);
}

module.exports = {
    runIdempotentMutation,
    stableStringify,
    fingerprint
};
