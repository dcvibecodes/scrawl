// Same-origin + explicit CSRF header guard for cookie-authenticated writes
// that manage credentials (API keys). Browser routes keep their existing
// behavior; only key management requires this.
function requireSameOriginCsrf(req, res, next) {
    if (req.get('x-scrawl-csrf') !== '1') {
        return res.status(403).json({
            success: false,
            code: 'csrf_required',
            error: 'This action needs the in-app request header.'
        });
    }
    const source = req.get('origin') || req.get('referer');
    if (!source) {
        return res.status(403).json({
            success: false,
            code: 'same_origin_required',
            error: 'This action must come from the Scrawl settings page.'
        });
    }
    let host;
    try {
        host = new URL(source).host;
    } catch (e) {
        host = null;
    }
    if (!host || host !== req.get('host')) {
        return res.status(403).json({
            success: false,
            code: 'same_origin_required',
            error: 'This action must come from the same site.'
        });
    }
    next();
}

module.exports = { requireSameOriginCsrf };
