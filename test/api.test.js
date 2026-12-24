const { test, before, after } = require('node:test');
const assert = require('node:assert');
const request = require('supertest');

process.env.SCRAWL_PUBLIC_ORIGIN = 'https://blog.example.com';

const { app, setupTestDb, cleanupTestData } = require('./helpers');
const { getDb } = require('../src/db');
const { resetApiRateLimits } = require('../src/middleware/apiAuth');
const imageStore = require('../src/services/images');

const ORIGIN = 'https://blog.example.com';
const OWNER_HOST = 'scrawl.test';
const DRAFT_WRITE = ['articles:read', 'articles:drafts:read', 'articles:drafts:write'];
const PUBLISH = ['articles:read', 'articles:drafts:read', 'articles:publish'];
let agent;
let db;

async function createKey(label, scopes, expiresDays) {
    const res = await agent
        .post('/api/settings/api-keys')
        .set('Host', OWNER_HOST)
        .set('Origin', 'http://' + OWNER_HOST)
        .set('X-Scrawl-CSRF', '1')
        .send({ label, scopes, expires_days: expiresDays || 0 });
    assert.strictEqual(res.status, 201, JSON.stringify(res.body));
    return res.body;
}

function api(key, method, path) {
    return request(app)[method](path).set('Authorization', 'Bearer ' + key);
}

function idem(extra) {
    return Object.assign({ 'Idempotency-Key': 'idem-' + Math.random().toString(36).slice(2) }, extra || {});
}

async function newDraft(key, title, content) {
    const res = await api(key, 'post', '/api/v1/articles')
        .set(idem())
        .send({ title: title || 'Draft title', content_html: content || '<p>Draft body</p>' });
    assert.strictEqual(res.status, 201, JSON.stringify(res.body));
    return res.body;
}

before(async () => {
    await setupTestDb();
    db = getDb();
    agent = request.agent(app);
    const setup = await agent
        .post('/setup')
        .type('form')
        .send({ username: 'testowner', password: 'test-password-123', confirm: 'test-password-123' });
    assert.strictEqual(setup.status, 302);
    resetApiRateLimits();
});

after(() => cleanupTestData());

// --- Key management --------------------------------------------------------
test('key management is owner-session + CSRF protected', async () => {
    const anon = await request(app)
        .post('/api/settings/api-keys')
        .send({ label: 'nope', scopes: ['posts:read'] });
    assert.strictEqual(anon.status, 403);

    const noCsrf = await agent
        .post('/api/settings/api-keys')
        .set('Host', OWNER_HOST)
        .set('Origin', 'http://' + OWNER_HOST)
        .send({ label: 'nope', scopes: ['posts:read'] });
    assert.strictEqual(noCsrf.status, 403);

    const wrongOrigin = await agent
        .post('/api/settings/api-keys')
        .set('Host', OWNER_HOST)
        .set('Origin', 'https://evil.example')
        .set('X-Scrawl-CSRF', '1')
        .send({ label: 'nope', scopes: ['posts:read'] });
    assert.strictEqual(wrongOrigin.status, 403);
});

test('creating a key returns the secret once and stores only a hash', async () => {
    const created = await createKey('Read only', ['posts:read', 'articles:read']);
    assert.match(created.key, /^scr_[a-f0-9]{16}_[A-Za-z0-9_-]{20,}$/);
    assert.ok(created.key.startsWith(created.prefix));
    assert.ok(created.scopes.includes('posts:read'));

    const list = await agent
        .post('/api/settings/api-keys')
        .set('Host', OWNER_HOST)
        .set('Origin', 'http://' + OWNER_HOST)
        .set('X-Scrawl-CSRF', '1')
        .send({ label: 'Read only 2', scopes: ['posts:read'] });
    assert.strictEqual(list.status, 201);

    const get = await agent
        .get('/api/settings/api-keys')
        .set('Host', OWNER_HOST);
    assert.strictEqual(get.status, 200);
    assert.strictEqual(get.headers['cache-control'], 'no-store');
    assert.ok(Array.isArray(get.body.keys));
    const raw = JSON.stringify(get.body);
    assert.ok(!raw.includes(created.key), 'list must not include the full key');
    for (const row of await db.all('SELECT * FROM api_keys')) {
        assert.ok(!JSON.stringify(row).includes(created.key));
        assert.ok(!JSON.stringify(row).includes('secret_hash":"' + created.key));
    }
});

test('scope dependencies are enforced', async () => {
    const res = await agent
        .post('/api/settings/api-keys')
        .set('Host', OWNER_HOST)
        .set('Origin', 'http://' + OWNER_HOST)
        .set('X-Scrawl-CSRF', '1')
        .send({ label: 'Bad deps', scopes: ['articles:drafts:write'] });
    assert.strictEqual(res.status, 400);

    const res2 = await agent
        .post('/api/settings/api-keys')
        .set('Host', OWNER_HOST)
        .set('Origin', 'http://' + OWNER_HOST)
        .set('X-Scrawl-CSRF', '1')
        .send({ label: 'Bad post publish', scopes: ['posts:publish'] });
    assert.strictEqual(res2.status, 400);
});

test('missing, malformed and wrong keys return JSON 401 (cookie cannot rescue)', async () => {
    const missing = await request(app).get('/api/v1/capabilities');
    assert.strictEqual(missing.status, 401);
    assert.strictEqual(missing.body.error.code, 'missing_key');

    const malformed = await request(app)
        .get('/api/v1/capabilities')
        .set('Authorization', 'Token abc');
    assert.strictEqual(malformed.status, 401);

    const wrong = await request(app)
        .get('/api/v1/capabilities')
        .set('Authorization', 'Bearer scr_aaaaaaaaaaaaaaaa_nope-nope-nope-nope');
    assert.strictEqual(wrong.status, 401);

    // A valid owner cookie must not fall back for a bad bearer key.
    const withCookie = await agent
        .get('/api/v1/capabilities')
        .set('Host', OWNER_HOST)
        .set('Authorization', 'Bearer scr_aaaaaaaaaaaaaaaa_nope-nope-nope-nope');
    assert.strictEqual(withCookie.status, 401);
});

test('expired and revoked keys fail, and bearer cannot reach owner routes', async () => {
    const made = await createKey('Expiring', ['posts:read']);
    await db.run('UPDATE api_keys SET expires_at = ? WHERE id = ?', [Date.now() - 1000, made.id]);
    const expired = await api(made.key, 'get', '/api/v1/capabilities');
    assert.strictEqual(expired.status, 401);
    assert.strictEqual(expired.body.error.code, 'expired_key');

    const revocable = await createKey('Revocable', ['posts:read']);
    const revoke = await agent
        .post('/api/settings/api-keys/' + revocable.id + '/revoke')
        .set('Host', OWNER_HOST)
        .set('Origin', 'http://' + OWNER_HOST)
        .set('X-Scrawl-CSRF', '1');
    assert.strictEqual(revoke.status, 200);
    const after = await api(revocable.key, 'get', '/api/v1/capabilities');
    assert.strictEqual(after.status, 401);
    assert.strictEqual(after.body.error.code, 'revoked_key');

    const key = (await createKey('Owner route probe', ['posts:read'])).key;
    const ownerRoute = await api(key, 'get', '/api/export');
    assert.strictEqual(ownerRoute.status, 403);
    const keyRoute = await api(key, 'post', '/api/settings/api-keys').send({ label: 'x', scopes: ['posts:read'] });
    assert.strictEqual(keyRoute.status, 403);
});

test('revoke returns server revoked_at and a revoked key can be deleted permanently with audit intact', async () => {
    const made = await createKey('Lifecycle key', ['posts:read', 'posts:publish']);
    const post = await api(made.key, 'post', '/api/v1/posts')
        .set(idem())
        .send({ content_text: 'lifecycle audit post' });
    assert.strictEqual(post.status, 201, JSON.stringify(post.body));

    const csrfHeaders = {
        Host: OWNER_HOST,
        Origin: 'http://' + OWNER_HOST,
        'X-Scrawl-CSRF': '1'
    };

    const activeDelete = await agent
        .delete('/api/settings/api-keys/' + made.id)
        .set(csrfHeaders);
    assert.strictEqual(activeDelete.status, 409);
    assert.strictEqual(activeDelete.body.code, 'key_not_revoked');
    assert.match(activeDelete.body.error, /revoke the key first/i);

    const missingId = await agent
        .delete('/api/settings/api-keys/0000000000000000')
        .set(csrfHeaders);
    assert.strictEqual(missingId.status, 404);

    const noCsrf = await agent
        .delete('/api/settings/api-keys/' + made.id)
        .set('Host', OWNER_HOST)
        .set('Origin', 'http://' + OWNER_HOST);
    assert.strictEqual(noCsrf.status, 403);

    const wrongOrigin = await agent
        .delete('/api/settings/api-keys/' + made.id)
        .set('Host', OWNER_HOST)
        .set('Origin', 'https://evil.example')
        .set('X-Scrawl-CSRF', '1');
    assert.strictEqual(wrongOrigin.status, 403);

    const revoke = await agent
        .post('/api/settings/api-keys/' + made.id + '/revoke')
        .set(csrfHeaders);
    assert.strictEqual(revoke.status, 200);
    assert.strictEqual(revoke.body.success, true);
    assert.strictEqual(revoke.body.ok, true);
    assert.strictEqual(revoke.body.id, made.id);
    assert.ok(Number.isFinite(revoke.body.revoked_at), 'revoke returns server revoked_at');

    const revokeAgain = await agent
        .post('/api/settings/api-keys/' + made.id + '/revoke')
        .set(csrfHeaders);
    assert.strictEqual(revokeAgain.status, 200);
    assert.strictEqual(revokeAgain.body.revoked_at, revoke.body.revoked_at);

    const revokedApi = await api(made.key, 'get', '/api/v1/capabilities');
    assert.strictEqual(revokedApi.status, 401);
    assert.strictEqual(revokedApi.body.error.code, 'revoked_key');

    const noCsrfRevoked = await agent
        .delete('/api/settings/api-keys/' + made.id)
        .set('Host', OWNER_HOST)
        .set('Origin', 'http://' + OWNER_HOST);
    assert.strictEqual(noCsrfRevoked.status, 403);
    const wrongOriginRevoked = await agent
        .delete('/api/settings/api-keys/' + made.id)
        .set('Host', OWNER_HOST)
        .set('Origin', 'https://evil.example')
        .set('X-Scrawl-CSRF', '1');
    assert.strictEqual(wrongOriginRevoked.status, 403);

    const del = await agent
        .delete('/api/settings/api-keys/' + made.id)
        .set(csrfHeaders);
    assert.strictEqual(del.status, 200);
    assert.strictEqual(del.body.success, true);
    assert.strictEqual(del.body.ok, true);
    assert.strictEqual(del.body.id, made.id);

    const delAgain = await agent
        .delete('/api/settings/api-keys/' + made.id)
        .set(csrfHeaders);
    assert.strictEqual(delAgain.status, 404);

    const list = await agent.get('/api/settings/api-keys').set('Host', OWNER_HOST);
    assert.ok(!list.body.keys.some((k) => k.id === made.id), 'deleted key never reappears');

    const afterDelete = await api(made.key, 'get', '/api/v1/capabilities');
    assert.strictEqual(afterDelete.status, 401);
    assert.strictEqual(afterDelete.body.error.code, 'invalid_key');

    const audit = await agent
        .get('/api/settings/api-keys/audit/recent?limit=50')
        .set('Host', OWNER_HOST);
    assert.strictEqual(audit.status, 200);
    assert.ok(audit.body.events.some((e) =>
        e.key_id === made.id && e.key_label === 'Lifecycle key' && e.action === 'post.create'
    ), 'audit rows keep the snapshotted key id and label after deletion');

    const bearerKey = (await createKey('Bearer delete probe', ['posts:read'])).key;
    const bearerDelete = await api(bearerKey, 'delete', '/api/settings/api-keys/' + made.id)
        .set('Host', OWNER_HOST)
        .set('Origin', 'http://' + OWNER_HOST)
        .set('X-Scrawl-CSRF', '1');
    assert.strictEqual(bearerDelete.status, 403);
});

test('Settings API Keys UI uses separate blocks, two-step lifecycle actions, optimistic updates and async load retry', async () => {
    const res = await agent.get('/settings').set('Host', OWNER_HOST);
    assert.strictEqual(res.status, 200);
    const html = res.text;
    assert.ok(html.includes('api-key-existing-block'));
    assert.ok(html.includes('api-key-create-block'));
    assert.ok(html.includes('api-key-activity-block'));
    const existingStart = html.indexOf('api-key-existing-block');
    const createStart = html.indexOf('api-key-create-block');
    const activityStart = html.indexOf('api-key-activity-block');
    assert.ok(existingStart < createStart && createStart < activityStart);
    const createBlock = html.slice(createStart, activityStart);
    assert.ok(createBlock.includes('id="apiKeyReveal"'), 'one-time reveal lives only in the create block');
    assert.ok(!html.slice(existingStart, createStart).includes('apiKeyReveal'));
    assert.ok(html.includes('Delete permanently'));
    assert.ok(html.includes('API_KEY_CONFIRM_MS = 4000'));
    assert.ok(html.includes('loadSeq'));
    assert.ok(html.includes('Loading keys…'));
    assert.ok(html.includes('api-key-retry'));
    assert.ok(html.includes('Retry'));
    assert.ok(html.includes('loadApiKeys'));
    assert.ok(html.includes('loadApiKeyAudit'));
    assert.ok(html.includes("method: 'DELETE'"));
    assert.ok(html.includes("headers: { 'X-Scrawl-CSRF': '1', 'Accept': 'application/json' }"));

    const createFn = /function createApiKey\(\) \{([\s\S]*?)\n        \}/.exec(html);
    assert.ok(createFn, 'createApiKey found');
    assert.doesNotMatch(createFn[1], /loadApiKeys/, 'create adds the returned key locally');
    assert.match(createFn[1], /apiKeysState\.keys\.unshift\(localKey\)/);
    const revokeFn = /function performRevokeApiKey\(id\) \{([\s\S]*?)\n        \}/.exec(html);
    assert.ok(revokeFn, 'performRevokeApiKey found');
    assert.doesNotMatch(revokeFn[1], /loadApiKeys/, 'revoke does not refetch the list');
    assert.match(revokeFn[1], /apiKeysState\.pending\[id\] = 'revoking';[\s\S]*?key\.revokedAt = Date\.now\(\);[\s\S]*?renderApiKeys\(\);[\s\S]*?fetch\(/);
    const restoreRevokeFn = /function restoreRevokedApiKey\(id, previousRevokedAt, message\) \{([\s\S]*?)\n        \}/.exec(html);
    assert.ok(restoreRevokeFn, 'restoreRevokedApiKey found');
    assert.match(restoreRevokeFn[1], /current\.revokedAt = previousRevokedAt;/);
    const deleteFn = /function performDeleteApiKey\(id\) \{([\s\S]*?)\n        \}/.exec(html);
    assert.ok(deleteFn, 'performDeleteApiKey found');
    assert.doesNotMatch(deleteFn[1], /loadApiKeys/, 'delete does not refetch the list');
    assert.match(deleteFn[1], /apiKeysState\.keys\.splice\(index, 1\);[\s\S]*?renderApiKeys\(\);[\s\S]*?fetch\(/);
    assert.match(deleteFn[1], /method: 'DELETE'/);
    const restoreDeleteFn = /function restoreDeletedApiKey\(id, key, index, message\) \{([\s\S]*?)\n        \}/.exec(html);
    assert.ok(restoreDeleteFn, 'restoreDeletedApiKey found');
    assert.match(restoreDeleteFn[1], /apiKeysState\.keys\.splice\(pos, 0, key\)/);
    assert.ok(html.includes('function collapseRowUp(row)'), 'row collapse helper present');
    assert.ok(html.includes('ROW_COLLAPSE_MS = 250'));
    assert.ok(html.includes("prefers-reduced-motion: reduce"));
    assert.ok(html.includes('.api-key-row'));
    assert.match(revokeFn[1], /const collapse = collapseRowUp\(row\);|var collapse = collapseRowUp\(row\);/);
    assert.match(revokeFn[1], /collapse\.done\.then/);
    assert.match(revokeFn[1], /collapse\.cancel\(\)/);
    assert.match(deleteFn[1], /var collapse = collapseRowUp\(row\);/);
    assert.match(deleteFn[1], /collapse\.done\.then/);
    assert.match(deleteFn[1], /collapse\.cancel\(\)/);
    assert.ok(html.includes('var pageCollapse = collapseRowUp(pageRow);'));
    assert.ok(html.includes('pageCollapse.done.then'));
    assert.ok(html.includes('pageCollapse.cancel();'));
});

// --- Capabilities & scopes -------------------------------------------------
test('capabilities describes versions, scopes and limits', async () => {
    const key = (await createKey('Caps', ['posts:read', 'articles:read'])).key;
    const res = await api(key, 'get', '/api/v1/capabilities');
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.headers['cache-control'], 'no-store');
    assert.strictEqual(res.body.api_version, '2026-11-22');
    assert.deepStrictEqual(res.body.effective_scopes.sort(), ['articles:read', 'posts:read']);
    assert.strictEqual(res.body.pagination.max_limit, 100);
    assert.strictEqual(res.body.origin.canonical, ORIGIN);
});

test('read-only keys cannot write or publish', async () => {
    const key = (await createKey('Reads', ['posts:read', 'articles:read'])).key;
    const article = await api(key, 'post', '/api/v1/articles').set(idem()).send({ title: 'x', content_html: '<p>x</p>' });
    assert.strictEqual(article.status, 403);
    const post = await api(key, 'post', '/api/v1/posts').set(idem()).send({ content_text: 'x' });
    assert.strictEqual(post.status, 403);
});

// --- Draft privacy ---------------------------------------------------------
test('drafts stay private without the draft-read scope', async () => {
    const writer = (await createKey('Draft writer', DRAFT_WRITE)).key;
    const draft = await newDraft(writer, 'Private Creativity Article', '<p>Secret draft body</p>');

    const reader = (await createKey('Published reader', ['articles:read'])).key;
    const list = await api(reader, 'get', '/api/v1/articles');
    assert.strictEqual(list.status, 200);
    assert.ok(!list.body.items.some((a) => a.id === draft.id));

    const detail = await api(reader, 'get', '/api/v1/articles/' + draft.id);
    assert.strictEqual(detail.status, 404);
    assert.strictEqual(detail.body.error.code, 'not_found');

    const statusList = await api(reader, 'get', '/api/v1/articles?status=draft');
    assert.strictEqual(statusList.status, 403);

    const search = await api(reader, 'get', '/api/v1/articles?q=Creativity');
    assert.strictEqual(search.status, 200);
    assert.ok(!search.body.items.some((a) => a.id === draft.id));

    // Draft-read key sees it and gets exact HTML.
    const draftReader = (await createKey('Draft reader', ['posts:read', 'articles:read', 'articles:drafts:read'])).key;
    const visible = await api(draftReader, 'get', '/api/v1/articles/' + draft.id);
    assert.strictEqual(visible.status, 200);
    assert.strictEqual(visible.body.content_html, '<p>Secret draft body</p>');
    assert.strictEqual(visible.body.url, null);
});

// --- Draft create / edit / publish scopes ----------------------------------
test('draft-write creates drafts only and cannot publish or edit published', async () => {
    const writer = (await createKey('Writer only', DRAFT_WRITE)).key;
    const publishedAttempt = await api(writer, 'post', '/api/v1/articles')
        .set(idem())
        .send({ title: 'Should fail', content_html: '<p>x</p>', status: 'published' });
    assert.strictEqual(publishedAttempt.status, 400);
    assert.strictEqual(publishedAttempt.body.error.code, 'status_not_allowed');

    const draft = await newDraft(writer, 'Writer draft', '<p>Body</p>');
    const publish = await api(writer, 'post', '/api/v1/articles/' + draft.id + '/publish')
        .set(idem())
        .set('If-Match', draft.etag)
        .send({ preserve_date: true });
    assert.strictEqual(publish.status, 403);
});

test('published-edit cannot change status and draft-edit cannot publish', async () => {
    const editor = (await createKey('Live editor', ['articles:read', 'articles:published:write'])).key;
    const writer = (await createKey('Publish draft writer', DRAFT_WRITE)).key;
    const publisher = (await createKey('Publisher', PUBLISH)).key;

    const draft = await newDraft(writer, 'Publish me', '<p>Publish body</p>');
    const edit = await api(editor, 'patch', '/api/v1/articles/' + draft.id)
        .set(idem())
        .set('If-Match', draft.etag)
        .send({ title: 'No' });
    // The key cannot read drafts, so draft existence is hidden.
    assert.strictEqual(edit.status, 404);
    assert.strictEqual(edit.body.error.code, 'not_found');

    const publish = await api(publisher, 'post', '/api/v1/articles/' + draft.id + '/publish')
        .set(idem())
        .set('If-Match', draft.etag)
        .send({ published_at: '2026-11-20T10:00:00Z' });
    assert.strictEqual(publish.status, 200, JSON.stringify(publish.body));
    assert.strictEqual(publish.body.status, 'published');
    assert.strictEqual(publish.body.timestamp, '2026-11-20T10:00:00.000Z');

    const editPublished = await api(publisher, 'patch', '/api/v1/articles/' + draft.id)
        .set(idem())
        .set('If-Match', publish.body.etag)
        .send({ title: 'Publisher cannot edit' });
    assert.strictEqual(editPublished.status, 403);
});

test('live title-only edit works only with published-write and preserves the body', async () => {
    const writer = (await createKey('Live title writer', DRAFT_WRITE)).key;
    const publisher = (await createKey('Live title publisher', PUBLISH)).key;
    const editor = (await createKey('Live title editor', ['articles:read', 'articles:published:write'])).key;

    const body = '<p>Published body that must not move.</p>';
    const draft = await newDraft(writer, 'AI creativity article', body);
    const published = await api(publisher, 'post', '/api/v1/articles/' + draft.id + '/publish')
        .set(idem()).set('If-Match', draft.etag)
        .send({ published_at: '2026-11-21T08:00:00Z' });
    assert.strictEqual(published.status, 200);

    // Draft-write alone cannot touch a published article.
    const wrongScope = await api(writer, 'patch', '/api/v1/articles/' + draft.id)
        .set(idem()).set('If-Match', published.body.etag).send({ title: 'Nope' });
    assert.strictEqual(wrongScope.status, 403);

    const patched = await api(editor, 'patch', '/api/v1/articles/' + draft.id)
        .set(idem()).set('If-Match', published.body.etag).send({ title: 'AI creativity article' });
    assert.strictEqual(patched.status, 200);
    assert.strictEqual(patched.body.content_html, body);
    assert.strictEqual(patched.body.timestamp, published.body.timestamp);
    assert.strictEqual(patched.body.status, 'published');
    assert.strictEqual(patched.body.url, ORIGIN + '/articles/' + draft.id);
});

test('Settings shows the API Keys section and editor pages carry revisions', async () => {
    const settings = await agent.get('/settings').set('Host', OWNER_HOST);
    assert.strictEqual(settings.status, 200);
    assert.ok(settings.text.includes('API Keys'));
    assert.ok(settings.text.includes('createApiKey'));
    assert.ok(settings.text.includes('X-Scrawl-CSRF'));

    const key = (await createKey('UI probe', DRAFT_WRITE)).key;
    const draft = await newDraft(key, 'Editor revision probe', '<p>x</p>');
    const editPage = await agent.get('/articles/' + draft.id + '/edit').set('Host', OWNER_HOST);
    assert.strictEqual(editPage.status, 200);
    assert.match(editPage.text, /revision:\s*\d+/);
});

// --- Title-only PATCH ------------------------------------------------------
test('title-only patch preserves body, timestamp, status, id and images', async () => {
    const key = (await createKey('Draft full', DRAFT_WRITE)).key;
    const body = '<p>Original <b>formatting</b> &amp; an image</p><figure><img src="/images/11111111-1111-4111-8111-111111111111.png" alt="x"></figure>';
    const draft = await newDraft(key, 'AI creativity article', body);
    const before = await api(key, 'get', '/api/v1/articles/' + draft.id);
    assert.strictEqual(before.status, 200);

    const patched = await api(key, 'patch', '/api/v1/articles/' + draft.id)
        .set(idem())
        .set('If-Match', before.body.etag)
        .send({ title: 'AI creativity article (corrected)' });
    assert.strictEqual(patched.status, 200, JSON.stringify(patched.body));
    assert.strictEqual(patched.body.title, 'AI creativity article (corrected)');
    assert.strictEqual(patched.body.content_html, body);
    assert.strictEqual(patched.body.timestamp, before.body.timestamp);
    assert.strictEqual(patched.body.status, 'draft');
    assert.strictEqual(patched.body.id, draft.id);
    assert.strictEqual(patched.body.url, null);
    assert.ok(patched.body.revision > before.body.revision);

    const search = await api(key, 'get', '/api/v1/articles?status=draft&q=corrected');
    assert.strictEqual(search.status, 200);
    assert.ok(search.body.items.some((a) => a.id === draft.id));
});

// --- Validation ------------------------------------------------------------
test('validation rejects bad types, empty text, unknown fields, unsafe links and bad dates', async () => {
    const key = (await createKey('Validator', DRAFT_WRITE.concat(['posts:read', 'posts:publish']))).key;
    const cases = [
        [{ title: '', content_html: '<p>x</p>' }, 'validation_error'],
        [{ title: 'x', content_html: 5 }, 'validation_error'],
        [{ title: 'x', content_html: '<p>x</p>', extra: true }, 'unknown_field'],
        [{ title: 'x', content_html: '<p><a href="javascript:alert(1)">x</a></p>' }, 'unsafe_content'],
        [{ title: 'x', content_html: '<p>x</p>', timestamp: '2026-11-22' }, 'invalid_date'],
        [{ title: 'x', content_html: '<p>x</p>', timestamp: '2026-13-40T00:00:00Z' }, 'invalid_date']
    ];
    for (const [body, code] of cases) {
        const res = await api(key, 'post', '/api/v1/articles').set(idem()).send(body);
        assert.strictEqual(res.status, code === 'unknown_field' || code === 'unsafe_content' ? 400 : 400);
        assert.strictEqual(res.body.error.code, code);
    }

    const emptyPost = await api(key, 'post', '/api/v1/posts').set(idem()).send({ content_text: '   ' });
    assert.strictEqual(emptyPost.status, 400);

    const longTitle = await api(key, 'post', '/api/v1/articles').set(idem())
        .send({ title: 'x'.repeat(301), content_html: '<p>x</p>' });
    assert.strictEqual(longTitle.status, 400);

    const tooBig = await api(key, 'post', '/api/v1/articles').set(idem())
        .send({ title: 'Big', content_html: '<p>' + 'a'.repeat(210 * 1024) + '</p>' });
    assert.strictEqual(tooBig.status, 413);
    assert.strictEqual(tooBig.body.error.code, 'payload_too_large');
});

test('supplied malicious markup is sanitized on body changes while safe links survive', async () => {
    const key = (await createKey('Sanitizer', DRAFT_WRITE)).key;
    const draft = await newDraft(key, 'Sanitize me', '<p>ok</p>');
    const res = await api(key, 'patch', '/api/v1/articles/' + draft.id)
        .set(idem())
        .set('If-Match', draft.etag)
        .send({ content_html: '<p>hello<script>alert(1)</script><b>bold</b> <a href="https://example.com/x">safe</a></p>' });
    assert.strictEqual(res.status, 200);
    assert.ok(!res.body.content_html.includes('<script'));
    assert.ok(res.body.content_html.includes('<b>bold</b>'));
    assert.ok(res.body.content_html.includes('href="https://example.com/x"'));
});

test('missing records return JSON 404 and never report success', async () => {
    const key = (await createKey('Missing records', DRAFT_WRITE.concat(['posts:read', 'posts:publish', 'articles:publish']))).key;
    const article = await api(key, 'get', '/api/v1/articles/00000000-0000-4000-8000-000000000000');
    assert.strictEqual(article.status, 404);
    assert.strictEqual(article.body.error.code, 'not_found');
    const post = await api(key, 'patch', '/api/v1/posts/00000000-0000-4000-8000-000000000000')
        .set(idem()).set('If-Match', '"0123456789abcdef0123456789abcdef.1"')
        .send({ content_text: 'x' });
    assert.strictEqual(post.status, 404);
    const publish = await api(key, 'post', '/api/v1/articles/00000000-0000-4000-8000-000000000000/publish')
        .set(idem()).set('If-Match', '"0123456789abcdef0123456789abcdef.1"')
        .send({ preserve_date: true });
    assert.strictEqual(publish.status, 404);
});

// --- Idempotency -----------------------------------------------------------
test('idempotency requires a key and replays identical mutations', async () => {
    const key = (await createKey('Idem', ['posts:read', 'posts:publish'])).key;
    const missing = await api(key, 'post', '/api/v1/posts').send({ content_text: 'no idem' });
    assert.strictEqual(missing.status, 400);
    assert.strictEqual(missing.body.error.code, 'idempotency_key_required');

    const headers = { 'Idempotency-Key': 'stable-post-key' };
    const first = await api(key, 'post', '/api/v1/posts').set(headers).send({ content_text: 'idempotent post' });
    assert.strictEqual(first.status, 201);
    const replay = await api(key, 'post', '/api/v1/posts').set(headers).send({ content_text: 'idempotent post' });
    assert.strictEqual(replay.status, 201);
    assert.strictEqual(replay.body.id, first.body.id);

    const count = await db.get('SELECT COUNT(*) AS c FROM entries WHERE content = ?', ['idempotent post']);
    assert.strictEqual(count.c, 1);

    const mismatch = await api(key, 'post', '/api/v1/posts').set(headers).send({ content_text: 'different' });
    assert.strictEqual(mismatch.status, 409);
    assert.strictEqual(mismatch.body.error.code, 'idempotency_conflict');
});

test('concurrent identical retries create one record', async () => {
    const key = (await createKey('Concurrent', ['posts:read', 'posts:publish'])).key;
    const headers = { 'Idempotency-Key': 'concurrent-key' };
    const [a, b] = await Promise.all([
        api(key, 'post', '/api/v1/posts').set(headers).send({ content_text: 'concurrent post' }),
        api(key, 'post', '/api/v1/posts').set(headers).send({ content_text: 'concurrent post' })
    ]);
    assert.strictEqual(a.status, 201);
    assert.strictEqual(b.status, 201);
    assert.strictEqual(a.body.id, b.body.id);
    const rows = await db.all('SELECT id FROM entries WHERE content = ?', ['concurrent post']);
    assert.strictEqual(rows.length, 1);
});

test('replaying after revocation fails and failed writes leave no ledger', async () => {
    const made = await createKey('Replay revocation', ['posts:read', 'posts:publish']);
    const headers = { 'Idempotency-Key': 'revoke-replay-key' };
    const first = await api(made.key, 'post', '/api/v1/posts').set(headers).send({ content_text: 'revoke replay' });
    assert.strictEqual(first.status, 201);
    await agent.post('/api/settings/api-keys/' + made.id + '/revoke')
        .set('Host', OWNER_HOST).set('Origin', 'http://' + OWNER_HOST).set('X-Scrawl-CSRF', '1');
    const replay = await api(made.key, 'post', '/api/v1/posts').set(headers).send({ content_text: 'revoke replay' });
    assert.strictEqual(replay.status, 401);

    const key = (await createKey('Failed write', DRAFT_WRITE)).key;
    const bad = await api(key, 'post', '/api/v1/articles')
        .set({ 'Idempotency-Key': 'failed-write-key' })
        .send({ title: 'x', content_html: '<a href="data:text/html,x">x</a>' });
    assert.strictEqual(bad.status, 400);
    const ledger = await db.get('SELECT * FROM api_idempotency WHERE idem_key = ?', ['failed-write-key']);
    assert.strictEqual(ledger, undefined);
});

// --- Republish / publish semantics -----------------------------------------
test('publish needs a date choice and is idempotent by key', async () => {
    const key = (await createKey('Publish date', DRAFT_WRITE.concat(['articles:publish']))).key;
    const draft = await newDraft(key, 'Dated draft', '<p>Dated body</p>');

    const noDate = await api(key, 'post', '/api/v1/articles/' + draft.id + '/publish')
        .set(idem()).set('If-Match', draft.etag).send({});
    assert.strictEqual(noDate.status, 400);
    assert.strictEqual(noDate.body.error.code, 'publication_date_required');

    const headers = { 'Idempotency-Key': 'publish-once' };
    const first = await api(key, 'post', '/api/v1/articles/' + draft.id + '/publish')
        .set(headers).set('If-Match', draft.etag).send({ preserve_date: true });
    assert.strictEqual(first.status, 200);
    assert.strictEqual(first.body.timestamp, draft.timestamp);
    const replay = await api(key, 'post', '/api/v1/articles/' + draft.id + '/publish')
        .set(headers).set('If-Match', draft.etag).send({ preserve_date: true });
    assert.strictEqual(replay.status, 200);
    assert.strictEqual(replay.body.etag, first.body.etag);

    const again = await api(key, 'post', '/api/v1/articles/' + draft.id + '/publish')
        .set(idem()).set('If-Match', first.body.etag).send({ preserve_date: true });
    assert.strictEqual(again.status, 409);
    assert.strictEqual(again.body.error.code, 'already_published');
});

// --- Revisions and browser conflict ----------------------------------------
test('stale revisions fail with 412 and missing If-Match is rejected', async () => {
    const key = (await createKey('Revisions', DRAFT_WRITE)).key;
    const draft = await newDraft(key, 'Revision base', '<p>base</p>');
    const changed = await api(key, 'patch', '/api/v1/articles/' + draft.id)
        .set(idem()).set('If-Match', draft.etag).send({ title: 'Revision one' });
    assert.strictEqual(changed.status, 200);

    const stale = await api(key, 'patch', '/api/v1/articles/' + draft.id)
        .set(idem()).set('If-Match', draft.etag).send({ title: 'Revision stale' });
    assert.strictEqual(stale.status, 412);
    assert.strictEqual(stale.body.error.code, 'revision_conflict');

    const noHeader = await api(key, 'patch', '/api/v1/articles/' + draft.id)
        .set(idem()).send({ title: 'No header' });
    assert.strictEqual(noHeader.status, 428);

    const forged = await api(key, 'patch', '/api/v1/articles/' + draft.id)
        .set(idem())
        .set('If-Match', '"0123456789abcdef0123456789abcdef.' + changed.body.revision + '"')
        .send({ title: 'Restored db' });
    assert.strictEqual(forged.status, 412);
});

test('browser edits carry revisions and lose cleanly against API edits', async () => {
    const key = (await createKey('Browser conflict', DRAFT_WRITE)).key;
    const draft = await newDraft(key, 'Browser base', '<p>browser body</p>');

    const apiEdit = await api(key, 'patch', '/api/v1/articles/' + draft.id)
        .set(idem()).set('If-Match', draft.etag).send({ title: 'API wins' });
    assert.strictEqual(apiEdit.status, 200);

    const stale = await agent
        .put('/articles/' + draft.id)
        .set('Host', OWNER_HOST)
        .send({ title: 'Stale browser', content: '<p>browser body</p>', status: 'draft', _revision: draft.revision });
    assert.strictEqual(stale.status, 409);

    const fresh = await agent
        .put('/articles/' + draft.id)
        .set('Host', OWNER_HOST)
        .send({ title: 'Fresh browser', content: '<p>browser body</p>', status: 'draft', _revision: apiEdit.body.revision });
    assert.strictEqual(fresh.status, 200);

    const after = await db.get('SELECT title, revision FROM articles WHERE id = ?', [draft.id]);
    assert.strictEqual(after.title, 'Fresh browser');
});

test('browser post edit also checks its loaded revision', async () => {
    const key = (await createKey('Browser post', ['posts:read', 'posts:publish'])).key;
    const created = await api(key, 'post', '/api/v1/posts')
        .set(idem()).send({ content_text: 'Browser post base' });
    assert.strictEqual(created.status, 201);
    const apiEdit = await api(key, 'patch', '/api/v1/posts/' + created.body.id)
        .set(idem()).set('If-Match', created.body.etag)
        .send({ content_text: 'API updated post' });
    assert.strictEqual(apiEdit.status, 200);

    const stale = await agent
        .post('/edit/' + created.body.id)
        .set('Host', OWNER_HOST)
        .type('form')
        .send({ content: 'Stale browser post', _revision: created.body.revision });
    assert.strictEqual(stale.status, 409);

    const fresh = await agent
        .post('/edit/' + created.body.id)
        .set('Host', OWNER_HOST)
        .type('form')
        .send({ content: 'Fresh browser post', _revision: apiEdit.body.revision });
    assert.strictEqual(fresh.status, 302);
    const row = await db.get('SELECT content FROM entries WHERE id = ?', [created.body.id]);
    assert.strictEqual(row.content, 'Fresh browser post');
});

// --- Dates, posts and pagination ------------------------------------------
test('posts are explicitly live, support PATCH, and keep omitted timestamps', async () => {
    const key = (await createKey('Post publisher', ['posts:read', 'posts:publish'])).key;
    const created = await api(key, 'post', '/api/v1/posts')
        .set(idem())
        .send({ content_text: 'Live short post', timestamp: '2026-11-10T09:00:00+02:00' });
    assert.strictEqual(created.status, 201);
    assert.strictEqual(created.body.timestamp, '2026-11-10T07:00:00.000Z');

    const publicList = await request(app).get('/api/posts');
    assert.ok(publicList.body.posts.some((p) => p.id === created.body.id));

    const patched = await api(key, 'patch', '/api/v1/posts/' + created.body.id)
        .set(idem()).set('If-Match', created.body.etag)
        .send({ content_text: 'Updated live post' });
    assert.strictEqual(patched.status, 200);
    assert.strictEqual(patched.body.timestamp, created.body.timestamp);
    assert.strictEqual(patched.body.content_text, 'Updated live post');
});

test('cursor pagination is stable with tied timestamps and honest has_more', async () => {
    const key = (await createKey('Pager', ['posts:read', 'posts:publish'])).key;
    const tied = '2026-01-02T03:04:05Z';
    const ids = [];
    for (let i = 0; i < 5; i++) {
        const res = await api(key, 'post', '/api/v1/posts')
            .set(idem())
            .send({ content_text: 'paged ' + i, timestamp: tied });
        assert.strictEqual(res.status, 201);
        ids.push(res.body.id);
    }
    const first = await api(key, 'get', '/api/v1/posts?limit=2');
    assert.strictEqual(first.status, 200);
    assert.strictEqual(first.body.items.length, 2);
    assert.strictEqual(first.body.has_more, true);
    assert.ok(first.body.next_cursor);

    const second = await api(key, 'get', '/api/v1/posts?limit=2&cursor=' + encodeURIComponent(first.body.next_cursor));
    assert.strictEqual(second.status, 200);
    const combined = first.body.items.concat(second.body.items).map((p) => p.id);
    assert.strictEqual(new Set(combined).size, combined.length);

    const badCursor = await api(key, 'get', '/api/v1/posts?cursor=not-a-cursor');
    assert.strictEqual(badCursor.status, 400);
    const badLimit = await api(key, 'get', '/api/v1/posts?limit=101');
    assert.strictEqual(badLimit.status, 400);

    const all = await api(key, 'get', '/api/v1/posts?limit=100');
    const allTied = all.body.items.filter((p) => ids.includes(p.id));
    assert.strictEqual(allTied.length, 5);
    assert.strictEqual(all.body.has_more, false);
});

// --- Images and shared content --------------------------------------------
test('editing one article does not delete an image referenced by another', async () => {
    const key = (await createKey('Image editor', DRAFT_WRITE)).key;
    const imageId = '22222222-2222-4222-8222-222222222222';
    await db.run(
        'INSERT INTO images (id, filename, mime, bytes, width, height, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [imageId, imageId + '.png', 'image/png', 10, 1, 1, Date.now()]
    );
    const html = '<p>Shared</p><figure><img src="/images/' + imageId + '.png" alt="x"></figure>';
    const draft = await newDraft(key, 'Image A', html);
    const other = await newDraft(key, 'Image B', html);

    const changed = await api(key, 'patch', '/api/v1/articles/' + draft.id)
        .set(idem()).set('If-Match', draft.etag)
        .send({ content_html: '<p>No image now</p>' });
    assert.strictEqual(changed.status, 200);
    const stillThere = await db.get('SELECT id FROM images WHERE id = ?', [imageId]);
    assert.ok(stillThere, 'shared image must remain');

    // After the second article loses the image it is still inside the 24h
    // orphan grace window, so it must not be hard-deleted immediately.
    const changed2 = await api(key, 'patch', '/api/v1/articles/' + other.id)
        .set(idem()).set('If-Match', other.etag)
        .send({ content_html: '<p>No image now either</p>' });
    assert.strictEqual(changed2.status, 200);
    const stillThere2 = await db.get('SELECT id FROM images WHERE id = ?', [imageId]);
    assert.ok(stillThere2, 'freshly orphaned image must survive the grace period');

    // The boot/orphan sweep removes it once it is older than the grace period.
    await db.run('UPDATE images SET created_at = ? WHERE id = ?', [Date.now() - 25 * 60 * 60 * 1000, imageId]);
    await imageStore.reconcileOrphans();
    const gone = await db.get('SELECT id FROM images WHERE id = ?', [imageId]);
    assert.strictEqual(gone, undefined);
});

// --- Audit and rate limits -------------------------------------------------
test('mutation audit is owner-visible and never contains key secrets or bodies', async () => {
    const made = await createKey('Audited', ['posts:read', 'posts:publish']);
    await api(made.key, 'post', '/api/v1/posts').set(idem()).send({ content_text: 'audit secret body' });
    const res = await agent.get('/api/settings/api-keys/audit/recent?limit=10').set('Host', OWNER_HOST);
    assert.strictEqual(res.status, 200);
    assert.ok(res.body.events.length > 0);
    const raw = JSON.stringify(res.body);
    assert.ok(!raw.includes(made.key));
    assert.ok(!raw.includes('audit secret body'));
    assert.ok(res.body.events.some((e) => e.action === 'post.create'));
});

test('invalid key attempts are rate limited with Retry-After', async () => {
    resetApiRateLimits();
    let last;
    for (let i = 0; i < 12; i++) {
        last = await request(app)
            .get('/api/v1/capabilities')
            .set('Authorization', 'Bearer scr_ffffffffffffffff_nope-nope-nope-nope');
        if (last.status === 429) break;
    }
    assert.strictEqual(last.status, 429);
    assert.ok(last.headers['retry-after']);
    resetApiRateLimits();
});
