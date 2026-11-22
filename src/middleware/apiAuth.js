const apiKeys = require('../services/apiKeys');
const { ApiError } = require('../services/content');

const WINDOW_MS = 60 * 1000;
const LIMITS = {
    invalidPerIp: 10,
    ipPerMinute: 300,
    keyPerMinute: 120,
    keyMutationsPerMinute: 30
};

const buckets = new Map();

function hit(key, max) {
    const now = Date.now();
    let entry = buckets.get(key);
    if (!entry || now - entry.start >= WINDOW_MS) {
        entry = { start: now, count: 0 };
    }
    entry.count++;
    buckets.set(key, entry);
    const remaining = Math.max(0, max - entry.count);
    return {
        ok: entry.count <= max,
        remaining,
        retryAfter: Math.max(1, Math.ceil((entry.start + WINDOW_MS - now) / 1000))
    };
}

function resetApiRateLimits() {
    buckets.clear();
}

setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of buckets) {
        if (now - entry.start >= WINDOW_MS) buckets.delete(key);
    }
}, 5 * 60 * 1000).unref();

function clientIp(req) {
    return req.ip || (req.socket && req.socket.remoteAddress) || 'unknown';
}

function rateLimited(res, result) {
    res.set('Retry-After', String(result.retryAfter));
    return res.status(429).json({
        error: {
            code: 'rate_limited',
            message: 'Too many requests. Retry later.'
        }
    });
}

function hasScope(req, scope) {
    return req.apiScopes && req.apiScopes.has(scope);
}

function requireScope(scope) {
    return function (req, res, next) {
        if (!hasScope(req, scope)) {
            return next(new ApiError(403, 'insufficient_scope',
                `This API key does not include the ${scope} permission.`,
                { required_scope: scope }));
        }
        next();
    };
}

function requireAnyScope(scopes) {
    return function (req, res, next) {
        if (!scopes.some((s) => hasScope(req, s))) {
            return next(new ApiError(403, 'insufficient_scope',
                `This API key needs one of: ${scopes.join(', ')}.`,
                { required_scopes: scopes }));
        }
        next();
    };
}

async function authenticateApiKey(req, res, next) {
    res.set('Cache-Control', 'no-store');
    res.set('Vary', 'Authorization');
    res.set('X-Content-Type-Options', 'nosniff');

    const ip = clientIp(req);
    const ipLimit = hit(`ip:${ip}`, LIMITS.ipPerMinute);
    if (!ipLimit.ok) return rateLimited(res, ipLimit);

    const header = req.get('authorization');
    if (!header) {
        return next(new ApiError(401, 'missing_key',
            'Provide an API key using Authorization: Bearer <key>.'));
    }
    const match = /^Bearer\s+(.+)$/i.exec(header);
    if (!match) {
        const badLimit = hit(`invalid:${ip}`, LIMITS.invalidPerIp);
        if (!badLimit.ok) return rateLimited(res, badLimit);
        return next(new ApiError(401, 'invalid_key', 'Authorization must use the Bearer scheme.'));
    }

    const result = await apiKeys.verifyKey(match[1].trim());
    if (!result.key) {
        const badLimit = hit(`invalid:${ip}`, LIMITS.invalidPerIp);
        if (!badLimit.ok) return rateLimited(res, badLimit);
        const code = result.reason === 'expired' ? 'expired_key'
            : result.reason === 'revoked' ? 'revoked_key' : 'invalid_key';
        const message = result.reason === 'expired' ? 'This API key has expired.'
            : result.reason === 'revoked' ? 'This API key has been revoked.'
                : 'This API key is not valid.';
        return next(new ApiError(401, code, message));
    }

    const keyLimit = hit(`key:${result.key.id}`, LIMITS.keyPerMinute);
    if (!keyLimit.ok) return rateLimited(res, keyLimit);

    if (req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'OPTIONS') {
        const mutationLimit = hit(`mut:${result.key.id}`, LIMITS.keyMutationsPerMinute);
        if (!mutationLimit.ok) return rateLimited(res, mutationLimit);
    }

    req.apiKey = result.key;
    req.apiScopes = new Set(result.key.scopes);
    // Deliberately never sets req.isOwner: bearer auth cannot reach owner routes.
    apiKeys.touchKey(result.key.id).catch(() => {});
    next();
}

module.exports = {
    authenticateApiKey,
    requireScope,
    requireAnyScope,
    hasScope,
    resetApiRateLimits,
    LIMITS
};
