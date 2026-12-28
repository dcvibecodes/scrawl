# Scrawl

**Version 4.12.5**

A minimalist blogging platform for quick posts, long-form articles, and reader discussion.

Scrawl started as a simple microblog — a single-file scratchpad for quick thoughts. Over time it evolved into a full personal publishing platform with articles, rich text editing, threaded comments, and social sharing — while keeping the speed and simplicity that made it useful in the first place.

---

## Features

### Two Writing Modes

**Posts** — Quick thoughts, no title needed. Plain text, write and publish instantly.

**Articles** — Long-form writing with titles, rich formatting, headings, lists, blockquotes, and draft support.

### Posts

- Plain text with preserved line breaks
- No character limit
- Word and character counter
- Long posts (280+ chars) collapsed with click-to-expand
- Actions: permalink, copy text, copy link, comment, edit, delete

### Articles

- Dedicated `/articles` section, listed by year
- Rich text editor toolbar:
  - **Bold**, *Italic*, Underline
  - ~~Strikethrough~~
  - `Inline code`
  - Hyperlinks
  - H2 and H3 headings
  - Numbered and bullet lists
  - Blockquotes
  - Horizontal rule (separator line)
- Draft support — save privately, publish when ready
- Unpublish — convert a published article back to draft with one click
- Drafts filter — owner can filter the articles list to show only drafts
- Inline article management — edit, delete, and unpublish actions appear directly on the articles listing page
- Backdating — set a custom date for imported articles
- Web Share API for native device sharing
- Unsaved changes protection — a quiet in-app bar offers "discard" or "stay" (no browser dialogs)
- Actions: permalink, copy text, copy link, share, edit, delete

### Comments & Discussion

- Threaded comments on both posts and articles
- Readers identify themselves with a "Discuss as" name — cached in browser localStorage indefinitely (no login required)
- Nested replies with visual thread connectors (left border lines showing hierarchy)
- Reply depth capped at 4 levels of indentation to preserve readability on mobile
- The Discussion section (header, form, and thread) is always visible, even when there are zero comments
- "Comments cannot be edited after posting" hint for readers
- Moderation: all reader comments require owner approval before they become visible to other readers
- Owner comments are auto-approved and appear immediately
- Owner name is configurable and displays dynamically on all owner comments (past and future)
- Inline approve/delete actions with feedback animations (slide-up on removal)
- Delete uses the same 2-step confirm pattern as posts and articles ("delete" → "Confirm" → gone)
- Deleting a parent comment removes all nested replies

### Comments Management

- Dedicated `/comments` page for the owner (accessible from the menu)
- Shows only pending reader comments awaiting approval
- Post comments show a snippet of the post's first line (with ellipsis); article comments show the article title
- Each comment links to its post or article for context
- Approve and delete with inline feedback and animations
- When the last pending comment is approved/deleted, the empty state appears immediately (no refresh needed)

### Search

- Full-text search (SQLite FTS5) across both posts and articles
- Multi-word prefix matching with relevance ranking
- Results grouped by type (articles shown separately from posts)
- Accessible via header icon or `/` keyboard shortcut

### Navigation

- **random** (shuffle icon) — opens a random post; icon spins while loading
- **articles** — visible in header on both desktop and mobile
- **search** — full-text search icon
- **menu** — hamburger icon (mobile) or gear icon (desktop) with: post archive, settings (title, name, footer), comments, theme, RSS, contact, login/logout

### Contact Page

- Built-in contact form at `/contact` for visitors to send messages to the owner
- Can be enabled/disabled from Settings — disabling hides it from the menu and blocks the page, but messages are never deleted (they reappear when re-enabled)
- Fields: Name (required), Email (optional), Subject (optional), Message (required)
- "Message sent" notification on successful submission
- Owner sees accumulated messages listed latest-first below the form
- Owner can delete messages (same 2-step confirm pattern)
- Non-owner users only see the contact form
- Accessible from menu for all users

### RSS Feeds

- `/feed/posts` — latest 50 posts
- `/feed/articles` — latest 50 published articles
- Auto-discoverable via `<link>` tags in HTML head
- Links in the menu

### Social Sharing & SEO

- Open Graph meta tags on posts and articles (title, description, URL, type, published time, author)
- Twitter Card meta tags (summary card — text-focused, no image)
- `<meta name="description">` for search engines
- `<link rel="canonical">` for authoritative URLs
- `article:published_time` and `article:author` structured data
- Site fully indexable (`index, follow` robots directive)
- Description auto-generated from first 200 characters of content
- Works with: Twitter/X, Facebook, LinkedIn, WhatsApp, Telegram, Slack, Discord, Reddit, Mastodon, iMessage, WordPress, Substack, Blogger, Medium, and any platform supporting Open Graph

### Customization

- Editable site title (menu → edit title)
- Editable owner display name (menu → edit name) — propagates to all comments
- Editable footer/copyright text (menu → edit footer)
- Owner home page — choose where you (the owner) land when opening the app (Same as visitors / Posts / Articles), independent of the public landing page
- Custom Pages — up to 5 standalone pages (name + rich content + images) at `/p/:id`, managed in Settings → Custom Pages, shown in menu after Home
- Light and dark themes (preference saved in browser) — Sepia (default), White, Baby Pink (`#FDF2FF`), Alice Blue (`#F0F8FF`)
- Light theme by default

### Authentication

- Password-protected publishing, editing, and deleting
- One-time setup flow on first launch
- bcrypt-hashed password (12 rounds, salted)
- HMAC-signed session cookies (httpOnly, sameSite strict)
- 7-day session persistence
- Visitors can read all published content and comment on posts and articles

### Progressive Web App

- Installable on mobile and desktop
- Service worker with cache-first for static assets
- Network-first for HTML pages (always fresh content)

### Discoverability

- Dynamic sitemap at `/sitemap.xml` (posts and articles)
- JSON API at `/api/posts`
- RSS feeds for both content types
- `<link rel="alternate">` tags for machine-readable discovery
- Open Graph and Twitter Card meta for rich link previews

### Export

- Full Markdown export of all published articles and posts (`/api/export`)
- Human-readable dates, full article content (plain text), complete post text
- Downloads as a `.md` file named after the blog title
- Owner-only — accessible from the menu when logged in

### Scoped API for assistants

- Create scoped bearer keys in **Settings → API Keys** (label, explicit permissions, optional expiry, one-time secret, masked list, revoke, and permanent delete after revocation)
- Read posts/published articles, keep drafts private, create drafts, make precise edits (including title-only), and publish only through an explicit transition
- Exact saved article HTML round-trips; supplied HTML uses the same sanitizer plus unsafe-link rejection
- `If-Match` revisions, required `Idempotency-Key` retries, cursor pagination, structured errors, per-key/IP rate limits and an owner-visible mutation audit
- Keys grant technical capability only — human approval is still required for publication and edits
- Full reference: [`docs/API.md`](docs/API.md) · OpenAPI: [`docs/openapi.yaml`](docs/openapi.yaml) · Release checklist: [`docs/RELEASE.md`](docs/RELEASE.md)

---

## Keyboard Shortcuts

| Shortcut | Action |
|----------|--------|
| N | Focus new post editor (homepage) |
| / | Open search |
| Escape | Close search |

---

## Routes

| Route | Description |
|-------|-------------|
| `/` | Homepage with posts |
| `/articles` | Articles list grouped by year |
| `/articles/new` | Write new article (owner) |
| `/articles/:id` | View article with comments |
| `/articles/:id/edit` | Edit article (owner) |
| `/archive` | Post archive by year/month |
| `/random` | Random post |
| `/post/:id` | Single post permalink with comments |
| `/edit/:id` | Edit post (owner) |
| `/comments` | Comment moderation (owner) |
| `/contact` | Contact page (form + messages for owner) |
| `/feed/posts` | RSS feed for posts |
| `/feed/articles` | RSS feed for articles |
| `/sitemap.xml` | XML sitemap |
| `/api/posts` | JSON API for all posts |
| `/api/v1/*` | Scoped bearer API for reads, drafts, edits and approved publishing |
| `/api/settings/api-keys` | API key management (owner cookie + CSRF) |
| `/api/export` | Full Markdown export (owner) |
| `/p/:id` | Custom page (public view) |
| `/p/:id/edit` | Edit custom page (owner) |
| `/api/custom-pages` | Custom pages CRUD (owner) |
| `/api/comments` | Comment submission endpoint |
| `/login` | Owner login |
| `/setup` | First-time password setup |

---

## Technology

- Node.js + Express
- SQLite with FTS5 full-text search
- bcryptjs (password hashing)
- cookie-parser (signed session cookies)
- Vanilla JavaScript (no frontend framework)
- Progressive Web App (PWA)
- Single-file server architecture

---

## Security

| Concern | Solution |
|---------|----------|
| Password storage | bcrypt hash (12 rounds, salted) |
| Session token | HMAC-signed, httpOnly cookie |
| Cookie flags | httpOnly, sameSite strict |
| Write protection | Server-side middleware on all mutating routes |
| XSS (posts) | HTML escaping on all user content |
| XSS (articles) | HTML sanitization (only b, i, u, s, strike, code, a, br, hr, h2, h3, ol, ul, li, blockquote allowed) |
| XSS (comments) | HTML escaping on all comment content |
| Comment moderation | All reader comments require owner approval |
| Spam protection | Honeypot field + time-based token + per-IP rate limiting |

### Password Reset

Delete `data/owner.hash` and restart the server. You'll be redirected to `/setup`.

---

## Data Files

All user data is stored in the `data/` directory (git-ignored):

| File | Purpose |
|------|---------|
| `scrawl.db` | SQLite database (posts, articles, messages, comments) |
| `owner.hash` | bcrypt password hash |
| `session.secret` | HMAC signing key |
| `blog-title.txt` | Custom site title |
| `owner-name.txt` | Owner display name (for comments) |
| `copyright.txt` | Footer/copyright text |

---

## Installation

```bash
git clone <repository-url>
cd scrawl
npm install
npm start
```

Available at `http://localhost:3000`. On first visit, you'll be redirected to `/setup` to create your owner password.

---

## Evolution

Scrawl has gone through three major phases:

**v1.x — Microblog** (original)
A bare-bones microblog. Single text field, post button, chronological feed. No titles, no formatting, no articles. Just quick thoughts published instantly.

**v2.x — Writing Platform**
Added long-form articles with a rich text editor, full-text search, RSS feeds, draft support, backdating, a contact page, and PWA capabilities. Renamed from "Microblog" to "Scrawl."

**v3.0 — Blogging Platform**
Added threaded reader comments with moderation, owner identity (configurable display name), social sharing with Open Graph/Twitter Cards, full SEO indexability, and a unified hamburger menu. Transformed from a personal writing tool into a complete self-hosted blogging platform where readers can engage through discussion.

---

## Changelog

### Version 4.12.5

- **Fix broken Scrawl JavaScript from 4.12.4** — The update notice copy had an unescaped apostrophe inside a single-quoted JS string, causing `node --check public/app.js` to fail and the entire browser app to stop working (dice, search, menu and delete confirmation). Reworded to `Reloading discards unsaved text.`
- **Syntax guard** — `npm test` now runs `node --check` on all four public JS files before the Node test suite, so one bad string cannot ship again.
- **Cache busting** — `app.js?v=51`, service worker `scrawl-v53`; version 4.12.5.

### Version 4.12.4

- **Interface copy pass using the ui-copy skill** — Setup hints, Settings section hints/descriptions, API-key scope descriptions, custom-page labels, editor hints, conflict notices and app-update/offline notices are shorter. Removed repeated theme-swatch descriptions and section hints; kept key-once, destructive and moderation warnings. Copy only; no feature or layout changes.
- **Cache busting** — `app.js?v=50`, service worker `scrawl-v52`; version 4.12.4. Node suite 132 pass.

### Version 4.12.3

- **Smooth search slide** — the header search overlay now slides its content with a transform inside an overflow-hidden track (`.search-bar-inner`, `translateX(100%)` → `0` plus opacity `0.22s` / `0.16s`) instead of the old clip-path wipe. Closing still hands off visibility after the slide; reduced motion disables the transition. Demo mirrored.
- **Cache busting** — `styles.css?v=51`, service worker `scrawl-v51` in Scrawl and Scrawl demo; version 4.12.3.

### Version 4.12.1

- **Update prompt offline dismiss (4.12.2)** — Later/Dismiss now cancels any in-flight reload attempt and its 5s watchdog, stores the dismissed version in sessionStorage, hides the dialog, and keeps the floating Update ready — Reload pill without ever reopening the dialog for the same version. Clicking Reload now offline shows an inline offline note instead of spinning/navigating; the watchdog restores buttons/retry hint only while the dialog is still open. Demo mirrored.
- **Update-ready pill no longer appears with the update dialog** — `.app-update-ready[hidden] { display: none; }` added so the hidden pill stays hidden while the **Scrawl updated** modal is open; Scrawl's generic `button { display: inline-block; }` had been overriding the browser's `[hidden]` rule. Cache busting: `styles.css?v=49`, service worker `scrawl-v49`. Tests: main 131 + demo 131 pass.

### Version 4.12.0

- **Keyboard shortcuts sheet** — press `?` to open an in-app card listing Scrawl's shortcuts for the current viewer (owner-only writing keys stay hidden on public pages). Escape, backdrop click or Close dismisses it; the card reuses the existing app-update modal and pill button styling in every theme and at phone width.
- **One shortcut definition** — added `public/shortcuts.js` as the single source of truth for key matching and the sheet. `Cmd/Ctrl+K` now opens search from anywhere (including inside a field); `/` stays as a secondary shortcut. `N` focuses the new-post box on the feed, or opens `/posts?compose=1` from other owner pages. `Esc` backs out one layer (dialog, discard bar, mobile menu, menu dropdown, search).
- **Editor save** — `Cmd/Ctrl+Enter` publishes or saves the open editor: article new/edit, landing and custom-page editors, post edit, and the feed publish box. Plain Enter keeps its normal typing behavior.
- **Typing and touch unchanged** — single-key shortcuts ignore inputs, textareas, selects and contenteditable fields, respect IME composition, and add no visible phone UI.
- **Cache busting** — `styles.css?v=48`, `shortcuts.js?v=48`, `app.js?v=48`, service worker `scrawl-v48`; version 4.12.0.

### Unreleased — quiet interface polish

#### Changed

- **One Save for landing/content/feature preferences** — Landing Page, Owner Home Page, Content and Features now share a single "Save preferences" control instead of four buttons that each wrote the same payload.
- **Typing is never hijacked** — the `/` (search) and `N` (new post) shortcuts ignore contenteditable fields, inputs, textareas and modifier-key combinations.
- **In-app confirmations everywhere** — the remaining browser `alert()`, `prompt()`, `confirm()` and `beforeunload` dialogs are replaced by inline URL editing, inline save errors, and a "discard / stay" bar.
- **Honest save feedback** — article and custom-page failures show an inline message, buttons always restore their exact label, and Share falls back to copying without renaming itself to "copy link".
- **Settings order** — API Keys now sits after the everyday settings, below Export.

#### Accessibility & mobile

- Keyboard focus no longer enters closed search, drawer or back-to-top controls; Escape closes overlays and focus returns to the trigger.
- Semantic buttons replace click-only text actions (copy, read more, show options, image remove), with visible `:focus-visible` outlines and `aria-pressed` toolbar state.
- Mobile drawer scrolls on short screens; action rows wrap and long strings no longer clip.
- Contrast: muted/hint/danger text now meets 4.5:1 on every light theme; motion respects `prefers-reduced-motion`.
- Comment fields cap at 2000 characters and disable Post while sending.

#### Fixed

- Post edits no longer strand a disabled Update button when native validation rejects an empty post.
- Unsaved-change detection compares against the loaded content, so untouched existing articles do not prompt; landing and custom-page editors no longer throw.
- Cache busting: `styles.css?v=37`, `article-editor.js?v=46`, service worker `scrawl-v36`.

### Version 4.11.1

- **Deleting rows slide up** — API key delete/revoke and Custom Pages delete now use the same 200ms opacity/max-height/margin/padding collapse as post and comment deletion. API key revoke collapses out of the active group before rendering in the muted revoked group; permanent delete collapses before leaving the list. The animation cancels and restores the row if the request fails, and skips under `prefers-reduced-motion`.

### Version 4.11.0

- **API key lifecycle** — revoked keys are grouped in a muted section with a two-step **Delete permanently** action (`DELETE /api/settings/api-keys/:id`, revoked keys only; active keys return `409`). Revoke returns the server `revoked_at`, marks the row revoked immediately, and rolls back on failure; delete removes the row immediately and restores it on failure. Audit history stays intact after key deletion.
- **Clearer API Keys settings** — separate existing-keys, create-key and recent-activity blocks; one concise explanation; active vs revoked rows; async loading with Retry; no whole-list refetch for create/revoke/delete.
- **Update reload hardening** — 5-second watchdog, Reloading… feedback on the floating update-ready pill, `_scrawl_reload` cleanup, and service worker `SKIP_WAITING` handling. Cache busting: `styles.css?v=47`, `app.js?v=47`, service worker `scrawl-v47`.

### Version 4.10.1

#### Fixed

- **Removed a duplicate service worker registration call** in `public/app.js` (harmless no-op cleanup). Demo mirrors the change while keeping Love menu items and demo-only features.
- Cache busting: `styles.css?v=46`, `app.js?v=46`, service worker `scrawl-v46` in both Scrawl and Scrawl demo.

### Version 4.10.0

#### Changed

- **In-app update prompt with a real full reload.** Pages expose `<meta name="app-version">` and a public `GET /api/version` (`Cache-Control: no-store`) endpoint. When the server version differs, Scrawl shows an in-app **Scrawl updated** dialog with **Reload now** and **Later** (Escape dismisses) and warns that reloading clears unsent text; it never auto-reloads. Later keeps a persistent **Update ready — Reload** pill. Reload now registers `/sw.js?v=<new version>`, activates the new service worker, waits briefly for `controllerchange`, then performs a full `location.reload()`. Version checks run at load, on visibility/focus/pageshow/online, and every 60 seconds. Demo mirrors the change while keeping Love menu items and demo-only features.
- Cache busting: `styles.css?v=45`, `app.js?v=45`, service worker `scrawl-v45` in both Scrawl and Scrawl demo.

### Version 4.9.8

#### Changed

- **Standardized search overlay.** Clicking the search icon still covers the header, now with only the input and a right-side inline SVG **X** close button (no magnifier inside, no `&times;` text glyph). The X keeps the 41px desktop / 44px touch target; X clears/closes (returning home from a query results page), Esc closes, and clicking outside dismisses the overlay without clearing active results so result links stay clickable. Header siblings become inert while open and the reveal uses the shared clip-path/opacity `0.22s` animation. Demo mirrors the same CSS/template changes while retaining Love menu items and demo-only extras; `styles.css?v=43` and `scrawl-v43` in both Scrawl and Scrawl demo.
- Cache busting: `styles.css?v=43`, service worker `scrawl-v43`.

### Version 4.9.7

#### Changed

- **Larger touch targets, same quiet Scrawl look.** Header controls (random, search, menu, mobile hamburger, search overlay close, mobile drawer close, back-to-top) are now transparent 41px clickable boxes on desktop and 44px on phones/coarse pointers with their bare glyphs unchanged and a tighter 2px header gap. Secondary controls scaled ~20%: article editor toolbar buttons min 38×36px desktop / 44×44px touch, figure remove × 32px / 38px touch, menu rows 40px desktop / 44px drawer, text actions (copy/edit/delete/permalink/comment/share/backs/API/links/discard) min 36px desktop / 44px touch, permalink min-width, custom-pages sort buttons 32px / 44px, custom-pages actions 36/44px, and mobile menu links 44px. Demo sync retains the Love menu items and demo-only extras; `styles.css?v=42` and service worker `scrawl-v42` in both Scrawl and Scrawl demo.
- Cache busting: `styles.css?v=42`, service worker `scrawl-v42`.

### Version 4.9.6

#### Changed

- **Confirmation buttons now say "Confirm".** Every inline two-step control shows `Confirm` instead of `confirm?` with a question mark: post/article delete, article unpublish, comment delete and moderation, landing and custom-page content delete, contact message delete, Custom Pages settings delete, and API key revoke.
- Cache busting: service worker `scrawl-v41` (the service worker caches `app.js`, so this bump is what delivers the change to installed PWAs).

### Version 4.9.5

#### Changed

- **Long posts expand by clicking the post itself again** — the separate `read more` control has been removed. Tapping anywhere on a truncated post shows the rest immediately, as originally designed. The body stays keyboard-accessible (Enter/Space) without any visible link, and its expander attributes are cleared once expanded.

#### Fixed

- **Contact email field matches the other inputs** — the shared input rule now styles every text-like input (`email`, `date`, `text`, `password`) with the same width, underline, background and text colour, so the email box no longer falls back to the browser default.
- **"I saved it" reads as plain text in dark mode** — the dismiss button keeps its transparent background and muted colour under the dark-theme button rule, with the hover colour still brightening to `--text-main`.
- **Calendar icon and native controls in dark mode** — `color-scheme` is declared per theme so the date picker icon, scrollbars and select menus render appropriately.
- **Export Content is an outline button** — added `.btn-outline` so the export link is no longer filled like the primary buttons.
- **Inline styles moved into `styles.css`** — date field, Save draft button, theme swatches and disabled sort arrows now use classes, and the button margin leak inside the API-key rows is reset.
- **Disabled buttons look disabled everywhere** — `button:disabled` gets reduced opacity and a `not-allowed` cursor.
- **Removed dead CSS rules** — dropped unused `.sr-only`, `.nav-text-btn`, `.auth-link`, `.login-prompt`, `.comment-cancel-btn`, `.custom-page-save-btn` and `.linebreak-btn`.
- Cache busting: `styles.css?v=41`, service worker `scrawl-v40` (the service worker caches `app.js`, so this bump is what delivers the change to installed PWAs).

### Version 4.9.4

#### Fixed

- **Invisible copy actions in dark mode** — the quiet text buttons (`copy text`, `copy link`, `read more`, `show options`) were converted from links to real buttons, so the global dark-theme `button` color (black) overrode their muted tint and rendered them black-on-black. They still occupied space, which pushed `edit`/`delete` to the middle of the row. The button reset now restores `color: var(--text-muted)`.
- **No focus ring inside text fields** — the `:focus-visible` ring (2px outline + 2px offset) also fired whenever a text input, textarea, or rich-text editor was focused, showing a thick box while typing. The ring is now scoped to `button`, `a`, and `select`, where it exists for keyboard navigation, and text fields explicitly clear both that ring and the browser's own default one.
- Cache busting: `styles.css?v=39`, service worker `scrawl-v38`.

### Version 4.9.3

#### Changed

- **API-key status badge** — the `active` badge next to a key label now matches the existing `draft`/`pending` badge pattern (1px border, 3px radius, lowercase) instead of looking like a 10px pill. Cache-busted `styles.css?v=35`.

### Version 4.9.2

#### Fixed

- **API Keys list could stay empty after refresh** — the service worker cached authenticated `GET /api/settings/api-keys` responses with cache-first, so an empty list fetched before creating a key was replayed afterwards. The service worker now bypasses `/api/` entirely, calls `skipWaiting()`/`clients.claim()` on update, and its cache is `scrawl-v34`. Settings also requests the key list with `cache: 'no-store'` and a timestamp query so an old controlling worker cannot replay stale data.

### Version 4.9.1

#### Fixed / hardened

- **Stale browser edits cannot bypass revisions** — article PUT and post edit saves now require the integer `_revision` the editor loaded. Missing, empty, non-numeric or negative values return 409 and write nothing, with a clear "out of date, reload" message. Browser creates still do not need a revision.
- **Editor cache busting** — every `article-editor.js` reference is now `v=45`; the service worker cache is `scrawl-v33` so old cached editors are replaced.
- **All writes use the serialized SQLite lock** — comments, contact messages, image rows/uploads/deletes and orphan sweeps now go through `runWrite`/`withTransaction`; key `last_used_at` updates are serialized too.
- **Draft existence hidden on writes** — PATCH/publish of a draft without `articles:drafts:read` now returns 404 like GET; 403 is only used when the key can already see drafts.
- **Failure audit** — authenticated scope, validation, conflict and idempotency failures are recorded without bodies, titles or secrets; the 500-row cap is unchanged.
- **Image grace period** — API body edits run the 24-hour orphan sweep instead of hard-deleting freshly removed images. Shared images remain protected.
- **Explicit status on article updates** — the browser article PUT now rejects a missing status instead of silently publishing.
- **Release checklist** — added `docs/RELEASE.md` covering cache versions, `SCRAWL_PUBLIC_ORIGIN`, nginx real-IP headers, backups, exact-commit verification and rollback.

### Version 4.9.0

#### Added

- **Scoped API for assistants** — owner-created bearer keys in Settings → API Keys with explicit permissions (read posts/articles, private drafts, draft writes, live edits, publish), optional expiry, one-time secret display, masked listing, immediate revocation and a bounded mutation audit. New `/api/v1` endpoints support exact HTML reads, draft-only creation, title/body/date PATCH, explicit publish with a required date choice, posts, cursor pagination, `If-Match` revisions and required idempotency keys. Browser editors now carry revisions and surface conflicts. See `docs/API.md` and `docs/openapi.yaml`.

### Version 4.8.0

#### Fixed

- **Custom Pages — stable Save feedback UI** — the "No changes to save." message now appears as a muted-gray overlay right beside the Save button via absolute positioning, so no element on the page moves when it appears or disappears (previously the buttons and everything below hopped up/down as the message toggled).
- **Custom Pages — consistent, momentary messages** — all status messages ("Name is required.", "Name cannot be empty.", "Maximum 5 pages.", failures) now share the same muted gray color and auto-dismiss after 2 seconds, matching "No changes to save." (previously validation/server errors were red and stayed until the next action).
- **Custom Pages — deterministic button padding** — the Add page / Save row now always sits 15px below the "shown lowercased" hint via a dedicated button row, instead of depending on where the flex row happened to wrap (which could collapse the gap at some viewport widths).
- **Stylesheet cache-bust** — `styles.css?v=33`.

### Version 4.7.0

#### Added

- **Custom Pages** — add up to 5 standalone pages with their own rich-text content (same composer as articles, including images, drag-drop/paste). Each page has a name (50 chars, shown lowercased in menu) and URL `/p/:id`, appears in the menu after Home before Articles. Settings → Custom Pages lets you Add, batch-rename (edit any names + Save), delete (2-step confirm), and reorder with ↑↓ arrows. Menu updates live without refresh; order is the array order in `settings.json` (`customPages[]`, `MAX_CUSTOM_PAGES=5`, `src/routes/customPages.js`, `src/config.js:19`). Public view at `/p/:id` and owner edit at `/p/:id/edit` (save via `PUT /api/custom-pages/:id`).
- **Alice Blue theme** — fourth light theme `Alice Blue` (`#F0F8FF` aliceblue) alongside Sepia/White/Baby Pink. Very light sky blue with navy text (`#1a2e44`) for a calm airy look. Select in Settings → Theme, live preview via `data-light="alice"` (`public/styles.css:46-53`, `src/templates/layout.js:7-8`).

#### Changed

- **Settings polish** — Landing Page section split into 4: *Landing Page* (public home), *Owner Home Page* (your private landing), *Content* (Enable posts/articles), *Features* (Enable comments/contact) — each with its own `Save` (button feedback `Saving…`→`Saved`, muted status auto-dismiss 2s, `src/routes/settings.js:21-114`). Custom Pages `Save` sits next to `Add page`, batches all renames, validates non-empty, shows muted `No changes to save.` (auto-dismiss, vertically centered `public/styles.css:413-415`, `src/routes/settings.js:121,653`) — replaces per-row Save and per-row auto-save.
- **All Save buttons unified to “Save”** — Theme/Title/Account/Name/Footer now say `Save` instead of `Save Theme` etc. (`src/routes/settings.js:156,165,174,183,198`).
- **Custom Pages row alignment** — view/edit/delete and ↑↓ arrows share `display:inline-flex; align-items:center; line-height:1` (`public/styles.css:418-427`), so arrows are perfectly centered with text actions. Reorder and delete also rebuild the menu live (`rebuildCustomPageMenus()`).
- **Cache-bust** — stylesheet bumped to `v30` (`src/templates/layout.js:69`) so new theme loads immediately.

### Version 4.6.3

#### Added

- **Image uploading feedback** — uploading a 3 MB image in the article & custom-landing composers now shows an inline placeholder at the cursor (`Uploading image…` + spinner) that replaces itself with the real figure on success. `Publish` / `Save as draft` / `Update` / `Save` are disabled and dimmed while an upload is in flight (with an alert guard on click), so you can't save before the image lands. On failure the placeholder becomes `Upload failed — retry` inline. Placeholders are never persisted (stripped in `getContent()`).

### Version 4.6.2

#### Fixed

- **Large image uploads on iPhone** — nginx `client_max_body_size` was the default 1 MB, so any photo over that was rejected with an HTML 413 page that Safari shows as `SyntaxError: The string did not match the expected pattern` when the editor tried to parse it as JSON. Raised to 12 MB on both dancanvell.com and the demo, and made the editor show a friendly “Image is too large (max 10 MB)” message instead.

### Version 4.6.1

#### Fixed

- **iOS image upload + caption/undo fixes** — HEIC/HEIF from iPhone now accepted, `accept="image/*"` prevents the Safari pattern error on the photo picker, and the editor's figure insertion no longer uses `Range`/`Selection` APIs that WebKit rejects on `contenteditable="false"` figures. Caption placeholder (“Add a caption (optional)”) now reliably reappears after clearing, and deleting an image no longer leaves stray text or merges the following heading. Single `Cmd+Z` undo for image removal.

### Version 4.6.0

#### Added

- **Images in articles & landing page** — the article composer (and the identical custom-landing editor) gains an Image button (inline SVG icon): pick a file, or simply **drag & drop / paste** a screenshot straight into the editor. Uploads are processed server-side with sharp — GPS/EXIF metadata stripped, huge images downsized to 2000px, everything recompressed — then stored as `<figure><img><figcaption>` so each picture spans the full content width with no borders and an optional left-aligned caption. Deleting an image (✕ button in the editor), deleting the post/article, or overwriting the landing page **deletes the file and frees the space**; a boot-time sweep catches any orphans after a 24-hour grace period. Upload cap: 10 MB; PNG/JPEG/WebP/GIF/HEIC.

### Version 4.5.9

#### Added

- **Owner username** — Setup now asks for a username (3–30 characters: letters, numbers, dashes, stored lowercase) alongside the password, and login requires both once a username exists. Existing installs are unaffected until a username is set: they keep password-only login and can add one anytime in Settings → Account (with Saving/Saved feedback). The username comparison is case-insensitive, failed logins never reveal whether it was the username or password that was wrong, and new `POST /api/owner-user` endpoint stores it in `data/owner-user.txt`.

### Version 4.5.8

#### Added

- **Theme setting** — a new "Theme" section in Settings lets you pick your site's light look: Sepia (the classic default), White, or Baby Pink (a soft pastel pink-lavender with plum text). The choice applies site-wide, so every visitor sees it, while each visitor's dark mode toggle in the menu keeps working on top of it. Radio buttons preview the theme live as you click, but nothing persists until you press "Save Theme", which shows the same Saving/Saved/Failed feedback as the other settings.

### Version 4.5.7

#### Added

- **Owner home page** — a new "Your own home page" setting (owner only) in Settings lets you choose where you land when you open the app: Same as visitors (default), Posts, or Articles. This is independent of the public landing page, so the owner can land directly on their writing surface (e.g. when launching the PWA) while visitors still see the configured landing page. Options respect the posts/articles enable toggles — a disabled content type's option is hidden.

### Version 4.5.6

#### Added

- **Enable/disable contact page** — a new "Enable contact page" toggle in Settings. Disabling hides the contact link from the menu and blocks the `/contact` page (404), but existing messages are never deleted and reappear, count included, when re-enabled.

#### Changed

- **Clicking a hyperlink in the article/custom-page composer edits it instead of navigating** — while editing, clicking a link inside the composer now keeps the caret in the link (no navigation, no "unsaved changes" prompt), so you can use the toolbar's link button to edit, change, or remove the hyperlink.
- **Settings save buttons show feedback on the button** — the Save Title/Name/Footer and Save Settings buttons now show "Saving..." → "Saved"/"Failed" on the button itself, matching the posts/articles save buttons. Validation errors (empty title/name) still appear inline next to the field.

### Version 4.5.5

#### Fixed

- **Internal links open in the same window again** — links inside an article or the landing page that point to another page on the same site were incorrectly opening in a new tab. Older articles had `target="_blank"` stored directly in their HTML (from before the sanitizer stripped it), so those baked-in targets made same-site links open in a new window. The page now re-evaluates every link on load and strips `target` from internal links while keeping `target="_blank"` for external links — so internal navigation stays in the same tab and external links still open in a new window, automatically and consistently.

### Version 4.5.4

#### Fixed

- **White edges when toggling back to light theme** — switching from dark to light now repaints the entire page sepia immediately. Previously, the theme toggle in `app.js` still set the page background to the old white (`#ffffff`) instead of the new sepia (`#f5efe6`), leaving white bars on the sides until the next page load.

### Version 4.5.3

#### Changed

- **Single background color** — cards/posts now use the exact same sepia background (`#f5efe6`) as the page, instead of the lighter `#faf6ee`. Scrawl now has one consistent background tone across the whole app (matching how the expense tracker theme treats its background).

### Version 4.5.2

#### Changed

- **Sepia light theme** — the light theme's background, cards, text, and separator colors now use the warm sepia palette of the expense tracker (`#f5efe6` background, `#faf6ee` cards) instead of plain white. Dark theme is unchanged.

### Version 4.5.1

#### Changed

- **Discussion section always visible** — the "No comments yet. Be the first to comment." prompt has been removed. The Discussion header, comment form, and thread now always show on posts and articles, even when there are zero comments.

### Version 4.5.0

#### Added

- **Thought bubble avatar on posts** — the pixel-art thought bubble is back next to the date on every post. It's monochrome (black in light theme, white in dark theme) with two trailing dots leaning toward the post content. The date and first line of each post wrap around it.

### Version 4.3.0

#### Changed

- **Internal links navigate in-place** — links to your own articles/posts (same domain) no longer open in a new tab. This fixes the white flash when navigating between pages in the PWA (iOS standalone webview). External links (different domain) still open in a new tab.
- **Smart link detection is client-side** — the app compares each link's hostname against the current domain at runtime, so it automatically adapts if you change the domain the app is hosted on. No hardcoded domain names.
- **HTML sanitizer no longer adds `target="_blank"`** — the server stores clean links; the browser adds `target="_blank"` only to external links on page load.

#### Fixed

- **PWA white flash on navigation** — clicking an internal hyperlink in the PWA no longer flashes white. Previously, `target="_blank"` on all links caused iOS PWAs to open a brand-new webview (which starts with a white background) instead of navigating in-place.

### Version 4.2.0

#### Added

- **HTML source mode in the article and landing-page composers** — a new `</>` button in the editor toolbar toggles between the visual contenteditable editor and a raw HTML `<textarea>`. Users can paste or edit HTML directly as source.
- **Automatic sanitization** — any HTML pasted in source mode is passed through the existing sanitizer on save. Disallowed tags (images, scripts, iframes, etc.) are stripped, while allowed formatting (headings, lists, bold, italic, links, etc.) is preserved.

### Version 4.1.0

#### Changed

- **Footer editor uses normal font** — the footer text box now shows normal-size text while editing (matching the title and name editors). The rendered footer still displays in the small gray style.
- **Inline saving feedback** — replaced all browser `alert()` pop-ups on the settings page with subtle inline status text ("Saving..." → "Saved" in muted gray, "Failed" in muted red) next to each save button.
- **Real-time settings updates** — saving the title, name, or footer now updates the header, browser tab, owner comment names, and rendered footer immediately, without requiring a refresh.

### Version 4.0.0

#### Added

- **Dedicated Settings page** (`/settings`) — a single, owner-only page consolidating all site configuration: landing page, theme, title, name, footer, and export.
- **Configurable landing page** — choose what visitors see on the home page: Posts, Articles, or a Custom landing page.
- **Enable/disable content types** — independently enable or disable Posts and Articles. Disabling hides the content from the menu and home page (data is never deleted).
- **Enable/disable comments** — independently enable or disable comments on Posts and on Articles. Disabling hides the comment link and discussion section (comments are never deleted).
- **Custom landing page** — a rich-text editor (same as the article composer) for building a custom home page, with an "Add content" / "Edit content" button for the owner. No comments on the custom page.
- **New `/posts` route** — always shows the posts feed, regardless of the landing page setting.
- **Menu tree structure** — "post archive" now appears as an indented sub-item of "posts" with a connecting line.
- **Footer formatting** — the footer editor supports bold, italic, and links (rendered as gray underlined links, not blue). Includes a 2000-character limit with a live counter, and auto-expands as you type.
- **Contextual random (dice) icon** — the dice icon now only appears on posts-related pages (posts feed, single post, post archive). It's hidden on articles, custom landing, and settings pages.

#### Changed

- **Menu reorganized** — order is now: home · articles · posts · post archive · comments · RSS · contact · settings · logout. Items appear only if the corresponding content type is enabled.
- **"articles" removed from the header** — moved into the menu for a cleaner, more SaaS-like header (random · search · menu).
- **Settings moved into the menu** — the scattered edit-title/edit-name/edit-footer/theme/export options are now consolidated on the `/settings` page.

### Version 3.7.0

#### Added

- **Dedicated Open Graph image** — social shares (X/Twitter, Facebook, etc.) now use a proper 1200×630 banner (`og-image.png`) with the Scrawl notepad glyph on a dark background, instead of the square app icon. `og:image` and `twitter:image` meta tags point to it.
- **Cache-busting on stylesheet** — the stylesheet link now includes a version query string (`/styles.css?v=8`) so browsers reliably fetch updated CSS after deploys, avoiding stale-cache issues.

#### Changed

- **Removed "comment" link on the post page** — the single-post view (`/post/:id`) no longer shows a "comment" action since the user is already on that page. The homepage entries still show it to navigate to the post.
- **Article list separator** — when "show options" is toggled on, each article block (title + edit/unpublish/delete) is now separated by a subtle gray divider for easier scanning.

### Version 3.6.0

#### Added

- **Comments on posts** — posts now support threaded comments, exactly like articles. A "comment" link appears in the post actions row (after copy link, before edit/delete for the owner), and the single-post page (`/post/:id`) renders the full Discussion section.
- **"Be the first to comment" prompt** — when a post or article has no comments, a subtle gray line ("No comments yet. Be the first to comment") is shown instead of the full form. Clicking the link reveals the Discussion section and focuses the comment box.
- **Post comments in moderation** — the owner's `/comments` page now shows pending comments on posts alongside article comments in a single list. Post comments display a snippet of the post's first line (with ellipsis) as the link label.
- **Shared comment component** — the entire comment UI (form, threading, approve/delete, spam protection) was extracted into a single reusable module so posts and articles render identical discussion sections.

#### Changed

- **Unified comment moderation list** — removed the "Comments on Posts" / "Comments on Articles" grouping; all pending comments now appear in one flat list, each linking to its source.
- **Empty state on moderation** — approving/deleting the last pending comment now immediately shows "No comments pending approval" without a page refresh.
- **Post snippet ellipsis** — truncated post snippets in the moderation list now end with an ellipsis (…) instead of cutting off abruptly.

### Version 3.5.0

#### Added

- **Pixelated display picture (DP) on posts** — every post now shows a circular, monochrome, gender-neutral pixel-art figure to its left; the post date and first lines of text wrap around it
- **Pixelated DP on comments** — each article comment shows a smaller (15px) version of the same pixel figure next to the commenter's name
- The DP circle blends into the page background in both themes, with the figure rendered black in light theme and white in dark theme (via a single SVG using `currentColor`)

#### Fixed

- **Stale service worker cache** — the cache name was hard-coded and old caches were never deleted, so updated `styles.css` could still be served from cache after a deploy (causing the DP to render full-width). The cache version is now bumped and an `activate` handler deletes all previous caches.

### Version 3.3.1

#### Changed

- **Random icon replaced with dice** — the shuffle icon is now a 5-face dice SVG, displayed at a -15° tilt by default
- **Dice roll animation** — clicking random triggers a bounce + rotate animation (the dice tumbles and bounces) instead of a simple spin
- **Tooltips on header icons** — hover text added to dice ("Random post"), articles ("Articles"), search ("Search"), and menu ("Menu") buttons
- **Renamed gear to menu in codebase** — all `gear-btn`, `gear-wrapper`, `gear-dropdown`, `gearBtn`, `gearDropdown` references renamed to `menu-btn`, `menu-wrapper`, `menu-dropdown`, `menuBtn`, `menuDropdown` to match the actual hamburger icon

#### Fixed

- **Dice animation persisting on subsequent clicks** — added `pageshow` listener to reset the loading state when the browser restores the page from bfcache (back/forward navigation)

### Version 3.3.0

#### Added

- **Spam protection** — contact form and article comments (including replies) are now protected with a three-layer anti-spam system:
  - Honeypot field (invisible to users, catches bots that fill all fields)
  - Time-based token (rejects submissions made less than 3 seconds after page load)
  - Rate limiting (3 contact messages and 5 comments per hour per IP)
- All spam checks are silently bypassed for the owner — normal owner commenting is unaffected
- Honeypot-triggered submissions fake a success response so bots think they succeeded
- Rate limit store auto-cleans expired entries every 10 minutes

#### Changed

- **Unified header navigation** — desktop and mobile now show identical menu items (random icon, articles link, search icon) with consistent 14px spacing; no more text-only "random" link or dot separators on desktop
- **Random link feedback** — both desktop and mobile now spin the shuffle icon on click (removed "randomizing..." text feedback)
- **Dark theme is pitch black** — background changed from `#0f0f0f` to `#000000` (pure black) for true OLED dark mode

#### Removed

- Dot (·) separators between header menu items
- Separate desktop-only and mobile-only navigation elements (unified into one set)
- `express-rate-limit` dependency (rate limiting is now built-in with no external packages)

### Version 3.2.4

#### Added

- **Export includes URLs** — each article and post in the Markdown export now includes its full permalink URL
- **Export includes draft articles** — drafts are now exported alongside published articles, marked with `(draft)` in the title

#### Fixed

- **Theme respects device preference** — on first visit (no saved preference), the app now follows the device/OS dark mode setting via `prefers-color-scheme`; manual theme choice still overrides and persists

### Version 3.2.3

#### Added

- **Full Markdown export** — owner can download all published articles and posts as a single `.md` file from the menu (both desktop and mobile)
- Export includes human-readable dates, full article content (HTML stripped to plain text), and complete post text
- File is named after the blog title (e.g., `my-blog-export.md`)
- Endpoint is owner-only (`/api/export` requires authentication)

### Version 3.2.2

#### Added

- **Unsaved changes protection on edit post page** — navigating away while editing a post now shows "You have unsaved changes. Discard?" (tracks original content, only warns if changed)
- **Unsaved changes protection on homepage compose** — typing a post and clicking any link triggers confirmation; also adds `beforeunload` for browser close/refresh
- **Delegated link click interception** — all internal link clicks (header, hamburger menu, random, articles, etc.) are caught on compose/edit pages and checked for unsaved work before allowing navigation
- **Edit article cancel link now confirms** — previously navigated without warning; now shows the discard prompt if there are unsaved changes

#### Fixed

- **Double prompt on navigation** — confirming the custom "Discard?" dialog no longer triggers the browser's native "Changes may not be saved" beforeunload prompt (a navigation flag disables the beforeunload handler after user confirms)
- **Random link feedback after cancelled navigation** — "randomizing..." text and loading spinner no longer appear if the user cancels navigation due to unsaved changes (deferred via `setTimeout` with `defaultPrevented` check)

### Version 3.2.1

#### Added

- **Published filter** — articles page now has three filters for the owner: all, published, drafts
- **Show/Hide Options toggle** — action links (edit, unpublish, delete) are hidden by default; a "show options" link in the filter bar reveals them on demand
- **Draft badge** — red-bordered badge appears next to draft article names on the listing and on the article detail page title

#### Changed

- Article action links now render below the article name (not inline), only visible when "show options" is active
- Action link order changed to: edit, unpublish, delete (delete always last)
- Article listing spacing is tight by default, only expands when options are shown
- Article editor toolbar is now horizontally scrollable on mobile instead of clipping off-screen
- Draft badge uses `vertical-align: middle` for proper alignment with article titles
- Filter bar dots now have proper `margin: 0 6px` spacing matching the header navigation

#### Fixed

- **Draft badge vertical alignment** — badge no longer sits below the article title text on the detail page
- **PWA deprecation warning** — added standard `mobile-web-app-capable` meta tag alongside the Apple-prefixed version

### Version 3.2.0

#### Added

- **Inline article management** — edit, delete, and unpublish actions appear directly next to article names on the articles listing page (owner only), with a subtle dot separator between the title and actions
- **Unpublish action** — convert a published article back to draft status with a single click; uses the same 2-step confirm pattern ("unpublish" → "confirm?" → done)
- **Drafts filter** — owner sees "all · drafts" filter links at the top of the articles page to quickly view only draft articles
- **"Edit draft" link** — draft articles show an amber-colored "edit draft" action instead of the generic "edit" for instant visual identification
- **Strikethrough formatting** — new toolbar button (S̶) in the article editor for strikethrough text
- **Inline code formatting** — new toolbar button (<>) wraps selected text in `<code>` with monospace styling; toggleable
- **Horizontal rule** — new toolbar button (―) inserts a subtle separator line between article sections

#### Changed

- Draft badge removed entirely — draft status is now communicated through the amber "edit draft" action link rather than a badge
- Article editor toolbar reordered: B, I, U, S̶, <>, link, H2, H3, OL, UL, blockquote, ―, ↵
- HTML sanitizer now allows `<s>`, `<strike>`, `<code>`, and `<hr>` tags
- Delete on articles listing now fades out the item in-place instead of doing a full page redirect

#### Fixed

- **Critical: JavaScript IIFE crash** — a regex literal inside the layout template was being mangled by template literal backslash processing, producing invalid JS that killed all client-side functionality (hamburger menu, delete confirmations, copy actions, everything). Removed the offending unused variable.

### Version 3.1.0

#### Added

- **Articles link visible on mobile** — "articles" text link now shows directly in the mobile header (between random icon and search icon), no need to open the hamburger menu
- **Multi-level bullet points** — Tab key indents list items to create nested sub-lists; Shift+Tab outdents them back
- **Word and character counter on comments** — shows "X words · Y/2000 characters" as the user types, matching the post and article editor pattern
- **2000 character limit on comments** — server rejects comments exceeding this length with a clear error message
- **Edit footer in mobile drawer** — "edit footer" option now accessible from the mobile menu (was previously desktop-only)
- **og:image and twitter:image** — social sharing cards now include the site icon for visual recognition

#### Changed

- Desktop navigation simplified to: random · articles · search · menu (hamburger icon)
- "Post archive" moved into the hamburger menu (both desktop and mobile) — keeps header clean
- Mobile drawer slides in from the right with backdrop overlay and scroll lock (standard drawer UX)
- Tapping the backdrop or × closes the drawer; background page cannot scroll while drawer is open
- Menu items are now consistent between desktop dropdown and mobile drawer

#### Fixed

- **Shift+Enter on Mac** — explicitly handled in the article editor keydown listener with `insertLineBreak` fallback to `insertHTML('<br>')` for Safari compatibility
- **Line break button** — `execLineBreak()` now uses the same fallback mechanism for cross-browser reliability

#### Removed

- Help page (`/help`) — removed entirely as it was a maintenance liability during rapid iteration
- "Login to publish" prompt on homepage — removed; login is accessible from the menu
- "Articles" link from mobile drawer — redundant since it's now visible directly in the header

### Version 3.0.0

This is a major release that transforms Scrawl from a personal writing tool into a full blogging platform with reader engagement.

#### Added

- **Threaded comments** on articles — readers can discuss, reply to each other, and build conversation threads
- **Comment moderation** — all reader comments require owner approval before becoming public
- **Owner display name** — configurable via menu ("edit name"), shown on owner comments, propagates dynamically everywhere
- **Comments management page** (`/comments`) — owner sees pending comments, can approve or delete with inline feedback
- **Reply threading** with visual connectors (left border lines) capped at 4 levels of indentation
- **Comment identity** — readers enter a "Discuss as" name, cached in localStorage indefinitely (no login needed, no expiry)
- **"Cannot edit" warning** — readers see a hint that comments cannot be modified after posting
- **Social sharing meta tags** — Open Graph, Twitter Cards, and SEO description on all posts and articles
- **Full indexability** — removed `noindex/nofollow`, site is now fully crawlable by search engines and social platforms
- **Canonical URLs** — `<link rel="canonical">` on all content pages
- **Homepage OG tags** — sharing the homepage URL produces a proper card preview

#### Changed

- Desktop settings icon replaced with hamburger menu (three-line icon) — reflects that it's now a full menu, not just settings
- Mobile menu updated with "comments" and "edit name" options for the owner
- Comment form uses link-style actions ("post comment", "reply", "cancel") instead of buttons — buttons reserved for primary authoring actions
- Comment delete uses the same 2-step "delete → confirm?" inline pattern as posts and articles (no browser popup)
- Comment approve shows "approving..." feedback then slides the item away
- Comment text renders slightly smaller than article body text (visual hierarchy — comments are secondary to the main content)
- Input fields stay at 16px to prevent iOS Safari auto-zoom on focus
- Article deletion now also cleans up all associated comments

#### Database

- New `comments` table with fields: id, article_id, parent_id, author, content, timestamp, approved, is_owner
- Auto-migration adds `is_owner` column for existing databases

### Version 2.5.1

#### Added

- Word and character counter on article compose and article edit screens (same style as posts)

#### Fixed

- Post edit screen word/character counter now works correctly (counts on load and on input)

### Version 2.5.0

#### Added

- Contact page (`/contact`) — visitors can send messages to the owner via a simple form (name, email, subject, message)
- Owner sees accumulated messages on the contact page, listed latest-first, with delete capability
- "copy link" action on posts (copies the post URL to clipboard)
- "copy text" action on articles (copies the article body text to clipboard)
- Word and character counter on the post edit screen (same as the post writing screen)
- Help link now appears in the mobile menu (was only in desktop gear dropdown)
- Contact link in gear menu and mobile menu for all users

#### Changed

- Post edit page "update" action is now a button (matching the article edit page style) instead of a link
- Buttons are slightly smaller across the app (tighter padding and font size for a more proportional look)

### Version 2.4.0

#### Changed

- H2 and H3 headings in articles now have more breathing room (1.8em/1.4em top margin) for better visual separation between sections
- Footer text is now left-aligned within the content area

#### Fixed

- Article delete now redirects to `/articles` list after successful deletion instead of staying on the deleted article's page

### Version 2.3.0

#### Changed

- Article editor now uses `<p>` paragraphs instead of `<br>` for Enter key — proper paragraph spacing shows immediately while editing
- Enter = new paragraph, Shift+Enter = line break within paragraph
- Added ↵ (line break) button to toolbar for mobile and desktop users
- Editor hint below content area explains Enter vs line break behavior
- Article display uses proper paragraph rendering (removed `white-space: pre-wrap`)
- Plain text paste: double newlines become paragraphs, single newlines become line breaks

#### Fixed

- First Enter in a new article now shows paragraph spacing immediately (previously looked like a line break until saved)
- Cursor no longer appears on a wrong line when editor is empty
- Old articles with `<br>`-based content are auto-wrapped in `<p>` on edit

### Version 2.2.0

#### Added

- Keyboard shortcuts in article editor: Ctrl+B (bold), Ctrl+I (italic), Ctrl+U (underline)
- Toggle behavior for all formatting: clicking H2, H3, or Blockquote again reverts to normal text
- Active state indicators on toolbar buttons — buttons highlight when their formatting is active at the cursor position
- Link editing and removal via the link toolbar button (shows current URL, option to edit or remove)
- Sticky editor toolbar — formatting buttons stay pinned at the top when scrolling long articles

#### Fixed

- Sticky toolbar now works correctly (switched `overflow-x: hidden` to `overflow-x: clip` to avoid breaking `position: sticky`)

### Version 2.1.0

#### Added

- Paste sanitization in article editor — pasted content is stripped of all external fonts and styling, preserving only allowed formatting (bold, italic, underline, links, headings, lists, blockquotes)
- Sticky editor toolbar — formatting buttons stay pinned at the top of the screen when scrolling long articles
- Link editing and removal — clicking the link icon when cursor is on an existing link shows the current URL with options to edit or remove it

#### Fixed

- Paragraph and line break preservation — pasting or saving content with multiple paragraphs no longer collapses them into a single block
- Timezone-correct dates — article date picker now defaults to local date instead of UTC (previously showed yesterday's date in timezones ahead of UTC)

### Version 2.0.0

This is a major overhaul of the original microblog app.

#### Added

- Articles section with dedicated `/articles` route
- Article editor with contenteditable toolbar (B, I, U, link, H2, H3, numbered list, bullet list, blockquote)
- Draft support for articles
- Backdating support for articles (custom date picker)
- Articles grouped by year in listing
- Web Share API on articles (native OS sharing)
- Unified search across posts and articles
- Unsaved changes protection on article editor (beforeunload)
- RSS feeds for posts (`/feed/posts`) and articles (`/feed/articles`)
- RSS auto-discovery via link tags
- Editable footer/copyright text (stored in `data/copyright.txt`)
- Help page at `/help` with full feature documentation
- Database auto-migration from `microblog.db` to `scrawl.db`

#### Changed

- App renamed from "Microblog" to "Scrawl"
- Default blog title changed to "Scrawl"
- Directory renamed from `microblog` to `scrawl`
- "Archive" renamed to "Post Archive"
- Navigation reordered: random · post archive · articles · search · gear
- "copy" on posts renamed to "copy text"
- "Write new article" button simplified to "New Article"
- Search placeholder updated to "Search posts and articles..."
- Login prompt updated to mention articles
- Service worker cache name updated
- PWA manifest updated

#### Fixed

- Consistent line break rendering between article editor and article view
- Button vertical alignment in article forms
- Consistent button feedback across all actions

---

## License

Use it, modify it, and make it your own.
