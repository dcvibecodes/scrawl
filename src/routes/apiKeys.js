const express = require('express');
const router = express.Router();
const { requireOwner } = require('../middleware/auth');
const { requireSameOriginCsrf } = require('../middleware/csrf');
const apiKeys = require('../services/apiKeys');

router.use(requireOwner);
router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
});

router.get('/', async (req, res) => {
    res.json({
        success: true,
        scopes: apiKeys.SCOPES,
        default_scopes: apiKeys.READ_ONLY_SCOPES,
        keys: await apiKeys.listKeys()
    });
});

router.post('/', requireSameOriginCsrf, async (req, res) => {
    try {
        const body = req.body || {};
        let expiresAt = null;
        if (body.expires_days !== undefined && body.expires_days !== null && body.expires_days !== 0) {
            const days = Number(body.expires_days);
            if (!Number.isInteger(days) || days < 1 || days > 365) {
                return res.status(400).json({
                    success: false,
                    error: 'Expiry must be 0 (never) or 1–365 days.'
                });
            }
            expiresAt = Date.now() + days * 24 * 60 * 60 * 1000;
        }
        const created = await apiKeys.createKey({
            label: body.label,
            scopes: body.scopes,
            expiresAt
        });
        res.status(201).json({
            success: true,
            key: created.key,
            id: created.id,
            label: created.label,
            prefix: created.prefix,
            scopes: created.scopes,
            created_at: created.createdAt,
            expires_at: created.expiresAt
        });
    } catch (err) {
        res.status(err.status || 500).json({
            success: false,
            code: err.code || 'error',
            error: err.status ? err.message : 'Could not create API key.'
        });
    }
});

router.post('/:id/revoke', requireSameOriginCsrf, async (req, res) => {
    try {
        const found = await apiKeys.revokeKey(req.params.id);
        if (!found) {
            return res.status(404).json({ success: false, error: 'API key not found.' });
        }
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ success: false, error: 'Could not revoke API key.' });
    }
});

router.get('/audit/recent', async (req, res) => {
    try {
        const rows = await apiKeys.recentAudit(req.query.limit);
        res.json({ success: true, events: rows });
    } catch (err) {
        res.status(500).json({ success: false, error: 'Could not load API activity.' });
    }
});

module.exports = router;
