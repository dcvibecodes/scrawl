'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

test('search overlay uses inner transform track without clip-path', () => {
    const root = path.join(__dirname, '..');
    const layout = fs.readFileSync(path.join(root, 'src/templates/layout.js'), 'utf8');
    const css = fs.readFileSync(path.join(root, 'public/styles.css'), 'utf8');
    const overlay = /<div class="search-bar-overlay" id="searchBarOverlay">([\s\S]*?)<\/div>\s*<\/header>/.exec(layout);
    assert.ok(overlay, 'search overlay template found');
    assert.match(overlay[1], /<div class="search-bar-inner">[\s\S]*?<input[\s\S]*?<button[\s\S]*?<\/button>[\s\S]*?<\/div>/);
    assert.match(css, /\.search-bar-overlay \{[^}]*overflow: hidden;[^}]*visibility: hidden;[^}]*pointer-events: none;[^}]*\}/);
    assert.match(css, /\.search-bar-inner \{[^}]*transform: translateX\(100%\);[^}]*opacity: 0;[^}]*transition: transform 0\.22s cubic-bezier\(0\.22, 1, 0\.36, 1\), opacity 0\.16s ease;/);
    assert.match(css, /\.search-bar-overlay\.open \.search-bar-inner \{[^}]*transform: translateX\(0\); opacity: 1; pointer-events: auto;/);
    assert.match(css, /\.search-bar-overlay, \.search-bar-overlay\.open, \.search-bar-inner \{ transition: none; \}/);
    assert.doesNotMatch(css, /\.search-bar-overlay \{[^}]*clip-path/s);
});
