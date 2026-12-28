const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const request = require('supertest');
const sharp = require('sharp');

process.env.SCRAWL_PUBLIC_ORIGIN = 'https://blog.example.com';

const { app, setupTestDb, cleanupTestData, makeOldSpamToken } = require('./helpers');
const { getDb } = require('../src/db');
const { resetApiRateLimits } = require('../src/middleware/apiAuth');
const { recordAuditStandalone } = require('../src/services/content');
const imageStore = require('../src/services/images');

const OWNER_HOST = 'scrawl.test';
const DRAFT_WRITE = ['articles:read', 'articles:drafts:read', 'articles:drafts:write'];
let agent;
let db;
let pngBuf;

function idem() {
    return { 'Idempotency-Key': 'fu-' + Math.random().toString(36).slice(2) };
}
function api(key, method, p) {
    return request(app)[method](p).set('Authorization', 'Bearer ' + key);
}
async function createKey(label, scopes) {
    const res = await agent
        .post('/api/settings/api-keys')
        .set('Host', OWNER_HOST)
        .set('Origin', 'http://' + OWNER_HOST)
        .set('X-Scrawl-CSRF', '1')
        .send({ label, scopes });
    assert.strictEqual(res.status, 201, JSON.stringify(res.body));
    return res.body;
}
async function newDraft(key, title) {
    const res = await api(key, 'post', '/api/v1/articles')
        .set(idem())
        .send({ title, content_html: '<p>Original body</p>' });
    assert.strictEqual(res.status, 201, JSON.stringify(res.body));
    return res.body;
}
async function articleRow(id) {
    return db.get('SELECT * FROM articles WHERE id = ?', [id]);
}
async function ftsRow(id) {
    return db.get('SELECT * FROM articles_fts WHERE id = ?', [id]);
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
    pngBuf = await sharp({ create: { width: 20, height: 20, channels: 3, background: { r: 200, g: 100, b: 50 } } }).png().toBuffer();
    resetApiRateLimits();
});

after(() => {
    delete process.env.SCRAWL_TEST_WRITE_DELAY_MS;
    cleanupTestData();
});

// --- C1 / C2: browser revision is mandatory --------------------------------
test('browser article PUT rejects missing/empty/non-numeric/negative revisions without writing', async () => {
    const created = await agent
        .post('/articles')
        .send({ title: 'Revision required article', content: '<p>Original body</p>', status: 'draft' });
    assert.strictEqual(created.status, 200);
    const id = created.body.id;
    const beforeRow = await articleRow(id);
    const beforeFts = await ftsRow(id);

    const invalidValues = [undefined, '', 'abc', '-1'];
    for (const value of invalidValues) {
        const payload = { title: 'Should not save', content: '<p>Changed body</p>', status: 'draft' };
        if (value !== undefined) payload._revision = value;
        const res = await agent.put('/articles/' + id).send(payload);
        assert.strictEqual(res.status, 409, 'revision value: ' + String(value));
        assert.strictEqual(res.body.code, 'revision_required');
        const row = await articleRow(id);
        const fts = await ftsRow(id);
        assert.strictEqual(row.title, beforeRow.title);
        assert.strictEqual(row.content, beforeRow.content);
        assert.strictEqual(row.revision, beforeRow.revision);
        assert.strictEqual(fts.content, beforeFts.content);
    }
});

test('browser post edit rejects missing/invalid revisions with the conflict page', async () => {
    await agent.post('/add').type('form').send({ content: 'Post original body' });
    const row = await db.get("SELECT * FROM entries WHERE content = 'Post original body'");
    assert.ok(row);
    for (const value of [undefined, '', 'nope', -1]) {
        const payload = { content: 'Post changed body' };
        if (value !== undefined) payload._revision = value;
        const res = await agent.post('/edit/' + row.id).type('form').send(payload);
        assert.strictEqual(res.status, 409);
        assert.match(res.text, /out of date/i);
        const current = await db.get('SELECT content, revision FROM entries WHERE id = ?', [row.id]);
        assert.strictEqual(current.content, 'Post original body');
        assert.strictEqual(current.revision, row.revision);
    }
});

test('stale and revision-less browser saves cannot overwrite an API edit', async () => {
    const key = (await createKey('Follow-up stale edits', DRAFT_WRITE)).key;
    const draft = await newDraft(key, 'API edit survives');
    const loadedRevision = draft.revision;
    const apiEdit = await api(key, 'patch', '/api/v1/articles/' + draft.id)
        .set(idem()).set('If-Match', draft.etag)
        .send({ title: 'API newer title', content_html: '<p>API newer body</p>' });
    assert.strictEqual(apiEdit.status, 200);

    const stale = await agent.put('/articles/' + draft.id).send({
        title: 'Stale browser title',
        content: '<p>Stale browser body</p>',
        status: 'draft',
        _revision: loadedRevision
    });
    assert.strictEqual(stale.status, 409);
    assert.strictEqual(stale.body.code, 'revision_conflict');

    const missing = await agent.put('/articles/' + draft.id).send({
        title: 'No revision title',
        content: '<p>No revision body</p>',
        status: 'draft'
    });
    assert.strictEqual(missing.status, 409);
    assert.strictEqual(missing.body.code, 'revision_required');

    const row = await articleRow(draft.id);
    assert.strictEqual(row.title, 'API newer title');
    assert.strictEqual(row.content, '<p>API newer body</p>');
});

test('browser article PUT requires an explicit status', async () => {
    const created = await agent
        .post('/articles')
        .send({ title: 'Status required', content: '<p>x</p>', status: 'draft' });
    const row = await articleRow(created.body.id);
    const res = await agent.put('/articles/' + created.body.id).send({
        title: 'No status',
        content: '<p>x</p>',
        _revision: row.revision
    });
    assert.strictEqual(res.status, 400);
    const after = await articleRow(created.body.id);
    assert.strictEqual(after.title, 'Status required');
});

// --- C4: cache-busting ------------------------------------------------------
test('editor pages use the new asset version and the service worker cache is bumped', async () => {
    const list = await agent.get('/articles');
    const match = list.text.match(/\/articles\/([a-f0-9-]+)\/edit/);
    assert.ok(match, 'edit link missing');
    const edit = await agent.get('/articles/' + match[1] + '/edit');
    assert.strictEqual(edit.status, 200);
    assert.ok(edit.text.includes('/article-editor.js?v=46'));
    const fresh = await agent.get('/articles/new');
    assert.ok(fresh.text.includes('/article-editor.js?v=46'));
    const sw = fs.readFileSync(path.join(__dirname, '..', 'public', 'sw.js'), 'utf8');
    assert.match(sw, /CACHE_NAME\s*=\s*'scrawl-v51'/);
    assert.match(sw, /url\.pathname\.startsWith\('\/api\/'\)/);
    assert.match(sw, /skipWaiting/);
    assert.match(sw, /clients\.claim/);

    const settings = await agent.get('/settings');
    assert.ok(settings.text.includes("cache: 'no-store'"));
    assert.ok(settings.text.includes('/api/settings/api-keys?t='));
});

// --- Update prompt reload hardening ----------------------------------------
test('update prompt uses a 5s watchdog, cache-busted hard reload, SKIP_WAITING and Reloading feedback', async () => {
    const home = await agent.get('/');
    assert.strictEqual(home.status, 200);
    assert.ok(home.text.includes('/styles.css?v=51'));
    assert.ok(home.text.includes('/app.js?v=49'));
    assert.ok(home.text.includes('<meta name="app-version"'));

    const js = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
    assert.match(js, /var UPDATE_RELOAD_WATCHDOG_MS = 5000;/);
    const clearReload = /function clearReloadParamFromUrl\(\) \{([\s\S]*?)\n        \}/.exec(js);
    assert.ok(clearReload, 'clearReloadParamFromUrl found');
    assert.match(clearReload[1], /url\.searchParams\.delete\('_scrawl_reload'\)/);
    assert.match(clearReload[1], /window\.history\.replaceState/);
    assert.match(js, /clearReloadParamFromUrl\(\);\s*checkVersion\(\);/);

    const hardReload = /function hardReload\(\) \{([\s\S]*?)\n        \}/.exec(js);
    assert.ok(hardReload, 'hardReload found');
    assert.match(hardReload[1], /navigator\.serviceWorker\.register\(swUrl, \{ scope: '\/' \}\)/);
    assert.match(hardReload[1], /registration\.update\(\)/);
    assert.match(hardReload[1], /next\.searchParams\.set\('_scrawl_reload', String\(Date\.now\(\)\)\)/);
    assert.match(hardReload[1], /window\.location\.replace\(target\)/);
    assert.match(hardReload[1], /ready\.disabled = true;\s*markButtonBusy\(ready\);/);
    assert.match(hardReload[1], /UPDATE_RELOAD_WATCHDOG_MS/);
    assert.doesNotMatch(hardReload[1], /controllerchange|window\.location\.reload\(/, 'update reload does not wait on controllerchange or call reload()');

    const resetReload = /function resetUpdateReloadState\(\) \{([\s\S]*?)\n        \}/.exec(js);
    assert.ok(resetReload, 'resetUpdateReloadState found');
    assert.match(resetReload[1], /cancelUpdateReloadAttempt\(\);/);
    assert.match(resetReload[1], /updateState\.dismissed \|\| \(updateState\.version && updateState\.dismissedVersion === updateState\.version\)/);
    assert.doesNotMatch(resetReload[1], /showPrompt\(/, 'watchdog never reopens a dismissed prompt');
    assert.match(js, /var UPDATE_DISMISS_KEY = 'scrawl-update-dismissed-version';/);
    assert.match(js, /if \(updateState\.dismissedVersion === updateState\.version\) updateState\.dismissed = true;/);
    assert.match(js, /function cancelUpdateReloadAttempt\(\)/);
    assert.match(js, /function dismissPrompt\(\) \{[\s\S]*?cancelUpdateReloadAttempt\(\);[\s\S]*?writeDismissedVersion\(updateState\.dismissedVersion\);\s*updateState\.overlay\.hidden = true;\s*[\s\S]*?updateState\.ready\.hidden = false;/s);
    assert.match(js, /if \(navigator\.onLine === false\)/);
    assert.match(js, /var UPDATE_OFFLINE_HINT_HTML =/);
    assert.match(js, /Offline — try again when online/);
    assert.match(js, /window\.addEventListener\('offline', function\(\) \{[\s\S]*?UPDATE_OFFLINE_HINT_HTML/s);

    assert.match(js, /function markButtonBusy\(button\)/);
    assert.match(js, /function clearButtonBusy\(button\)/);
    assert.match(js, /data-update-reload-hint hidden/);
    assert.match(js, /class="app-update-reload" data-busy-label="Reloading…">Reload now<\/button>/);
    assert.match(js, /ready\.setAttribute\('data-busy-label', 'Reloading…'\)/);
    assert.match(js, /function activateRegistration\(registration\)/);
    assert.match(js, /postMessage\(\{ type: 'SKIP_WAITING' \}\)/);
    assert.match(js, /class="app-update-later">Later<\/button>/);
    assert.match(js, /Scrawl updated/);
    assert.match(js, /event\.key === 'Escape'/);

    const sw = fs.readFileSync(path.join(__dirname, '..', 'public', 'sw.js'), 'utf8');
    assert.match(sw, /CACHE_NAME\s*=\s*'scrawl-v51'/);
    assert.match(sw, /addEventListener\('message', function \(event\) \{\s*if \(event\.data && event\.data\.type === 'SKIP_WAITING'\) \{\s*self\.skipWaiting\(\);\s*\}\s*\}\);/s, 'service worker handles SKIP_WAITING messages');

    const css = fs.readFileSync(path.join(__dirname, '..', 'public', 'styles.css'), 'utf8');
    assert.match(css, /\.app-update-card \.app-update-reload-hint \{[^}]*border:\s*1px solid color-mix\(in srgb, var\(--danger\) 28%, var\(--separator-color\)\);/s);
    assert.match(css, /\.app-update-ready \{[^}]*position:\s*fixed;[^}]*top:\s*calc\(8px \+ env\(safe-area-inset-top\)\);[^}]*z-index:\s*6001;/s);
    assert.match(css, /\.app-update-ready\[hidden\] \{ display: none; \}/);
});

// --- C5: concurrency --------------------------------------------------------
test('API transaction holds the lock and concurrent comment/contact/image writes land exactly once', async () => {
    const key = (await createKey('Concurrency key', DRAFT_WRITE)).key;
    const draft = await newDraft(key, 'Concurrency article');
    await agent.post('/add').type('form').send({ content: 'Concurrency comment target' });
    const target = await db.get("SELECT id FROM entries WHERE content = 'Concurrency comment target'");
    process.env.SCRAWL_TEST_WRITE_DELAY_MS = '150';

    const patch = api(key, 'patch', '/api/v1/articles/' + draft.id)
        .set(idem()).set('If-Match', draft.etag)
        .send({ title: 'Concurrency updated' });
    await new Promise((r) => setTimeout(r, 30));

    const [comment, message, image] = await Promise.all([
        request(app).post('/api/comments').send({
            post_id: target.id,
            author: 'Reader',
            content: 'Concurrent comment',
            website_url: '',
            _token: makeOldSpamToken()
        }),
        request(app).post('/contact').type('form').send({
            name: 'Concurrent Visitor',
            email: 'visitor@example.com',
            subject: 'Concurrent',
            content: 'Concurrent message',
            website_url: '',
            _token: makeOldSpamToken()
        }),
        agent.post('/api/images').attach('image', pngBuf, { filename: 'c.png', contentType: 'image/png' })
    ]);
    const patched = await patch;
    delete process.env.SCRAWL_TEST_WRITE_DELAY_MS;

    assert.strictEqual(patched.status, 200);
    assert.strictEqual(comment.status, 200);
    assert.strictEqual(message.status, 302);
    assert.strictEqual(image.status, 200);
    const row = await articleRow(draft.id);
    assert.strictEqual(row.title, 'Concurrency updated');
    assert.strictEqual((await db.get("SELECT COUNT(*) c FROM comments WHERE content = 'Concurrent comment'")).c, 1);
    assert.strictEqual((await db.get("SELECT COUNT(*) c FROM messages WHERE content = 'Concurrent message'")).c, 1);
    assert.strictEqual((await db.get("SELECT COUNT(*) c FROM images WHERE id = ?", [image.body.id])).c, 1);
});

test('a forced rollback of an API transaction does not remove a concurrent comment', async () => {
    const key = (await createKey('Rollback key', DRAFT_WRITE)).key;
    const draft = await newDraft(key, 'Rollback article');
    await agent.post('/add').type('form').send({ content: 'Rollback comment target' });
    const target = await db.get("SELECT id FROM entries WHERE content = 'Rollback comment target'");
    process.env.SCRAWL_TEST_WRITE_DELAY_MS = '150';

    const failing = api(key, 'patch', '/api/v1/articles/' + draft.id)
        .set(idem())
        .set('If-Match', '"0123456789abcdef0123456789abcdef.' + draft.revision + '"')
        .send({ title: 'Must roll back' });
    await new Promise((r) => setTimeout(r, 30));
    const comment = request(app).post('/api/comments').send({
        post_id: target.id,
        author: 'Reader',
        content: 'Survives rollback',
        website_url: '',
        _token: makeOldSpamToken()
    });
    const failed = await failing;
    const commentRes = await comment;
    delete process.env.SCRAWL_TEST_WRITE_DELAY_MS;

    assert.strictEqual(failed.status, 412);
    assert.strictEqual(commentRes.status, 200);
    const row = await articleRow(draft.id);
    assert.strictEqual(row.title, 'Rollback article');
    assert.strictEqual((await db.get("SELECT COUNT(*) c FROM comments WHERE content = 'Survives rollback'")).c, 1);
});

// --- C6: static write-lock check -------------------------------------------
test('no db.run/db.exec/db.prepare exists outside the locked helper or startup', () => {
    const root = path.join(__dirname, '..', 'src');
    const offenders = [];
    function walk(dir) {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) walk(full);
            else if (entry.name.endsWith('.js')) {
                const rel = path.relative(path.join(__dirname, '..'), full);
                if (rel === path.join('src', 'db.js')) continue;
                const lines = fs.readFileSync(full, 'utf8').split('\n');
                lines.forEach((line, i) => {
                    const bad = /\bdb\.(run|exec|prepare)\s*\(|getDb\(\)\.(run|exec|prepare)\s*\(/.test(line);
                    const allowed = rel === path.join('src', 'services', 'content.js')
                        && line.includes('withWriteLock(() => getDb().run(sql, params))');
                    if (bad && !allowed) offenders.push(rel + ':' + (i + 1) + ': ' + line.trim());
                });
            }
        }
    }
    walk(root);
    assert.deepStrictEqual(offenders, []);
});

// --- C7: draft existence hidden on writes ----------------------------------
test('draft write paths return 404 without draft-read and 403 with it but without the needed write scope', async () => {
    const writer = (await createKey('Hidden draft writer', DRAFT_WRITE)).key;
    const draft = await newDraft(writer, 'Hidden draft title');
    const missingId = '00000000-0000-4000-8000-000000000000';

    const liveEditor = (await createKey('Published write only', ['articles:read', 'articles:published:write'])).key;
    const publisherOnly = (await createKey('Publish only no drafts', ['articles:read', 'articles:publish'])).key;
    const draftReaderOnly = (await createKey('Draft read only', ['articles:read', 'articles:drafts:read'])).key;

    for (const key of [liveEditor, publisherOnly]) {
        const patch = await api(key, 'patch', '/api/v1/articles/' + draft.id)
            .set(idem()).set('If-Match', draft.etag).send({ title: 'nope' });
        assert.strictEqual(patch.status, 404, 'patch should hide draft');
        assert.strictEqual(patch.body.error.code, 'not_found');

        const publish = await api(key, 'post', '/api/v1/articles/' + draft.id + '/publish')
            .set(idem()).set('If-Match', draft.etag).send({ preserve_date: true });
        assert.strictEqual(publish.status, 404, 'publish should hide draft');
        assert.strictEqual(publish.body.error.code, 'not_found');

        const missing = await api(key, 'patch', '/api/v1/articles/' + missingId)
            .set(idem()).set('If-Match', draft.etag).send({ title: 'nope' });
        assert.strictEqual(missing.status, 404);
        assert.deepStrictEqual(patch.body.error, missing.body.error);
    }

    const readOnly = await api(draftReaderOnly, 'patch', '/api/v1/articles/' + draft.id)
        .set(idem()).set('If-Match', draft.etag).send({ title: 'nope' });
    assert.strictEqual(readOnly.status, 403);
    assert.strictEqual(readOnly.body.error.code, 'insufficient_scope');

    const noPublish = await api(draftReaderOnly, 'post', '/api/v1/articles/' + draft.id + '/publish')
        .set(idem()).set('If-Match', draft.etag).send({ preserve_date: true });
    assert.strictEqual(noPublish.status, 403);
    assert.strictEqual(noPublish.body.error.code, 'insufficient_scope');
});

// --- C8: failure audit ------------------------------------------------------
test('denied and failed attempts are audited without bodies, titles or secrets', async () => {
    const made = await createKey('Audit failures', DRAFT_WRITE.concat(['posts:read', 'posts:publish']));
    const draft = await newDraft(made.key, 'Audit Draft Secret Title');

    // 400 validation, 412 conflict, 409 idempotency mismatch, 404 hidden draft.
    await api(made.key, 'post', '/api/v1/articles').set(idem()).send({ title: 'x', content_html: '<p>x</p>', nope: true });
    await api(made.key, 'patch', '/api/v1/articles/' + draft.id)
        .set(idem()).set('If-Match', '"0123456789abcdef0123456789abcdef.' + draft.revision + '"')
        .send({ title: 'stale' });
    const idemKey = 'audit-idem';
    await api(made.key, 'post', '/api/v1/posts').set({ 'Idempotency-Key': idemKey }).send({ content_text: 'audit post' });
    await api(made.key, 'post', '/api/v1/posts').set({ 'Idempotency-Key': idemKey }).send({ content_text: 'different' });

    const hiddenKey = (await createKey('Audit hidden draft', ['articles:read'])).key;
    await api(hiddenKey, 'get', '/api/v1/articles/' + draft.id);

    const auditRes = await agent.get('/api/settings/api-keys/audit/recent?limit=50').set('Host', OWNER_HOST);
    assert.strictEqual(auditRes.status, 200);
    const raw = JSON.stringify(auditRes.body);
    assert.ok(!raw.includes(made.key));
    assert.ok(!raw.includes('Audit Draft Secret Title'));
    assert.ok(!raw.includes('audit post'));
    assert.ok(!raw.includes('Idempotency-Key'));
    const results = auditRes.body.events.map((e) => e.result);
    assert.ok(results.includes(400));
    assert.ok(results.includes(412));
    assert.ok(results.includes(409));
    assert.ok(results.includes(404));

    for (let i = 0; i < 520; i++) {
        await recordAuditStandalone({
            keyId: made.id,
            keyLabel: 'Audit failures',
            action: 'test.cap',
            recordType: 'test',
            recordId: null,
            result: 400
        });
    }
    const count = await db.get('SELECT COUNT(*) c FROM api_audit');
    assert.strictEqual(count.c, 500);
});
