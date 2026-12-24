const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const shortcuts = require('../public/shortcuts.js');

test('Scrawl shortcuts.js is the single source for search, sheet, new post, escape and editor save', () => {
    const items = shortcuts.groups.flatMap((group) => group.items);
    const byId = Object.fromEntries(items.map((item) => [item.id, item]));

    assert.deepStrictEqual(Object.keys(byId).sort(), ['escape', 'new-post', 'save', 'search', 'shortcuts']);
    assert.strictEqual(byId.search.match.key, 'k');
    assert.strictEqual(byId.search.match.mod, true);
    assert.strictEqual(byId.search.match.allowInField, true);
    assert.ok(byId.search.also.some((alias) => alias.key === '/'));
    assert.strictEqual(byId.shortcuts.match.key, '?');
    assert.strictEqual(byId['new-post'].match.key, 'n');
    assert.strictEqual(byId['new-post'].ownerOnly, true);
    assert.strictEqual(byId.escape.match.key, 'Escape');
    assert.strictEqual(byId.escape.match.allowInField, true);
    assert.strictEqual(byId.save.match.context, 'editor');
});

test('layout loads shortcuts.js and renders the hidden sheet without changing visible chrome', () => {
    const layout = fs.readFileSync(path.join(ROOT, 'src/templates/layout.js'), 'utf8');
    assert.ok(layout.includes('/shortcuts.js?v=48'));
    assert.ok(layout.includes('/app.js?v=48'));
    assert.ok(layout.includes('/styles.css?v=48'));
    assert.ok(layout.includes('id="shortcutsOverlay" hidden'));
    assert.ok(layout.includes('data-owner="true"'));
    assert.ok(layout.includes('data-new-post-href="/posts"'));
});

test('app.js drives matching and the sheet from ScrawlShortcuts', () => {
    const js = fs.readFileSync(path.join(ROOT, 'public/app.js'), 'utf8');
    assert.ok(js.includes('window.ScrawlShortcuts'));
    assert.ok(js.includes('function shortcutMatches'));
    assert.ok(js.includes('function renderShortcutsSheet'));
    assert.ok(js.includes('function startNewPost'));
    assert.ok(js.includes('function saveOpenEditor'));
    assert.ok(js.includes('function closeTopScrawlLayer'));
    assert.ok(!js.includes("e.key === '/'"));
    const posts = fs.readFileSync(path.join(ROOT, 'src/routes/posts.js'), 'utf8');
    assert.ok(!posts.includes("e.key === 'n' || e.key === 'N'"));
});

test('shortcut sheet CSS uses Scrawl tokens and stays phone-safe', () => {
    const css = fs.readFileSync(path.join(ROOT, 'public/styles.css'), 'utf8');
    assert.ok(css.includes('.shortcuts-card'));
    assert.ok(css.includes('var(--separator-color)'));
    assert.ok(css.includes('var(--bg-body)'));
    assert.ok(css.includes('var(--text-main)'));
    assert.ok(css.includes('var(--text-muted)'));
});
