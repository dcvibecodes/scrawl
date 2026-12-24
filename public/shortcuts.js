// Single source of truth for Scrawl's keyboard shortcuts.
// Loaded by the browser for both key handling and the shortcuts sheet.
// Keep platform wording in `mac`/`other`.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ScrawlShortcuts = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var groups = [
    {
      title: 'Navigation',
      items: [
        {
          id: 'search',
          mac: '⌘ K or /',
          other: 'Ctrl K or /',
          action: 'Search posts and articles',
          match: { key: 'k', mod: true, allowInField: true },
          also: [{ key: '/', mod: false }],
        },
        {
          id: 'shortcuts',
          mac: '?',
          other: '?',
          action: 'Open keyboard shortcuts',
          match: { key: '?', mod: false },
        },
        {
          id: 'escape',
          mac: 'Esc',
          other: 'Esc',
          action: 'Close menu, search, dialog or discard bar',
          match: { key: 'Escape', mod: false, allowInField: true },
        },
      ],
    },
    {
      title: 'Writing',
      items: [
        {
          id: 'new-post',
          mac: 'N',
          other: 'N',
          action: 'New post',
          match: { key: 'n', mod: false },
          ownerOnly: true,
        },
      ],
    },
    {
      title: 'Editor',
      items: [
        {
          id: 'save',
          mac: '⌘ Enter',
          other: 'Ctrl Enter',
          action: 'Publish or save the open editor',
          match: { context: 'editor' },
          ownerOnly: true,
        },
      ],
    },
  ];

  return { groups: groups };
});
