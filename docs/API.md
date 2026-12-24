# Scrawl API v1

A small, owner-created API for external assistants. It can find content, read
the exact saved HTML, prepare drafts, publish specifically approved articles and
make precise edits.

> **API keys are technical capabilities, not publication consent.** Keep human
> approval per change. A publish-capable key does not mean an assistant may
> publish on its own.

Create keys in **Settings → API Keys**. A key is shown once. Store it in a
password manager or local secret store — never in a URL, browser `localStorage`,
analytics, screenshots, fixtures or public code. Revoke it immediately if it
leaks.

Configure `SCRAWL_PUBLIC_ORIGIN` (for example `https://blog.example.com`) in
production so canonical URLs never depend on a client-supplied `Host` header.

Base URL: `/api/v1`. All requests use:

```
Authorization: Bearer scr_<key-id>_<secret>
```

Bearer keys work only on `/api/v1`. They never grant access to the browser
owner routes, settings, exports, image uploads or key management. An invalid
bearer key returns 401; it never falls back to an owner cookie.

## Scopes

| Scope | Allows | Dependencies |
|---|---|---|
| `posts:read` | List/read short posts | — |
| `articles:read` | List/read published articles | — |
| `articles:drafts:read` | See draft titles, content, counts and search hits | `articles:read` |
| `articles:drafts:write` | Create drafts and edit drafts | `articles:drafts:read` |
| `articles:published:write` | Edit already-published articles (live public change) | `articles:read` |
| `articles:publish` | Draft → published transition (live public change) | `articles:read`; also `articles:drafts:read` when publishing a draft |
| `posts:publish` | Create/edit posts (immediately public) | `posts:read` |

There is no delete, unpublish, comment, contact, image-upload, custom-page,
landing-page, settings or account scope. Draft images do **not** make their
image URL private — uploaded images stay publicly fetchable.

Draft existence is hidden consistently: without `articles:drafts:read`, a draft
ID returns 404 on reads **and** on PATCH/publish, exactly like a nonexistent ID.
If the key can read drafts but lacks the required write/publish scope, the
response is 403 `insufficient_scope`.

## Endpoints

| Method | Path | Scope | Notes |
|---|---|---|---|
| GET | `/capabilities` | any valid key | Version, effective scopes, limits, pagination |
| GET | `/posts` | `posts:read` | Cursor list, optional `q` |
| GET | `/posts/:id` | `posts:read` | Exact post text |
| POST | `/posts` | `posts:publish` | Immediately public. `content_text`, optional `timestamp` |
| PATCH | `/posts/:id` | `posts:publish` | Only supplied fields change |
| GET | `/articles` | `articles:read` | Published by default. `status=draft|all` needs draft read |
| GET | `/articles/:id` | `articles:read` (+ draft read) | Exact `content_html`; draft without permission is 404 |
| POST | `/articles` | `articles:drafts:write` | Creates a draft only; `status: "draft"` allowed, published is rejected |
| PATCH | `/articles/:id` | draft write or published write | Only `title`, `content_html`, `timestamp`; status is not patchable |
| POST | `/articles/:id/publish` | `articles:publish` (+ read) | Requires `published_at` or `preserve_date: true` |

Lists return:

```json
{
  "items": [],
  "next_cursor": "eyJ0IjoxNzYzODAwMDAwMDAwLCJpIjoiLi4uIn0",
  "has_more": false
}
```

Pagination is cursor-based, ordered by `timestamp DESC, id DESC`, default 50,
maximum 100. Tied timestamps are stable. Invalid cursors and limits are 400.
`has_more` is always honest — the API never silently caps results.

### Dates

All timestamps are RFC3339 with an explicit offset and are normalized to UTC in
responses. Omit `timestamp` to use the server's current time. Ambiguous values
such as `2026-11-22` are rejected with 400 instead of being guessed.

### Revisions and conflicts

Every record has `revision` and an `ETag`. Every PATCH and publish requires:

```
If-Match: "<etag from your last read>"
```

The write compares the revision atomically. A stale write returns 412 and
changes nothing. Re-read, merge, then retry. Browser editors carry the revision
they loaded and show a conflict notice instead of overwriting a newer API edit.
Browser edit saves now **require** that revision: missing, empty, non-numeric or
negative values return 409 and write nothing, with a reload message for an old
cached editor. Browser creates do not require a revision. The one-click
unpublish action intentionally does not take a loaded revision, but it bumps the
revision for API clients.

### Idempotency

Every POST/PATCH requires:

```
Idempotency-Key: <your unique request id>
```

The ledger is scoped to key ID + method + route + payload. Retrying the same
request with the same key replays the original response. Reusing the key with a
different payload returns 409. Ledger entries are kept for 7 days. Auth,
revocation and expiry are checked again before a replay is returned.

### Audit

Successful mutations and authenticated failures (400/403/404/409/412/413/428)
are recorded in the owner-visible Settings activity list: key label/ID, action,
record ID when known, HTTP result and time. Request bodies, draft titles and
secrets are never stored. The table is capped at 500 rows.

### Image cleanup

When an API body edit removes an image reference, Scrawl does **not** hard-delete
the file. It runs the same 24-hour orphan grace sweep used at boot, and only
deletes files that are no longer referenced by any post, article, landing page
or custom page. Shared images are never deleted.

### Errors

Errors are structured JSON:

```json
{ "error": { "code": "revision_conflict", "message": "…" } }
```

Stable codes include `missing_key`, `invalid_key`, `expired_key`,
`revoked_key` (401), `insufficient_scope` (403), `not_found` (404),
`validation_error`, `unknown_field`, `invalid_date`, `invalid_cursor`,
`invalid_limit` (400), `revision_conflict` (412), `already_published`,
`idempotency_conflict` (409), `payload_too_large` (413) and `rate_limited`
(429, with `Retry-After`).

Limits: article HTML 200 KB, post text 20 KB, title 300 chars, request body
1 MB. Unsafe link schemes (`javascript:`, `data:`, `vbscript:` and encoded
variants) are rejected. Supplied HTML is sanitized with the same allowlist as
the browser editor; plain text is never substituted for saved HTML.

Rate limits are per key and per IP, with a stricter invalid-key limit. Responses
carry `Cache-Control: no-store`.

## Examples (placeholders only)

Never embed a real key in a script. Read it from a local secret store and put it
in an environment variable such as `SCRAWL_API_KEY`.

### Read → draft → verify → approve → publish

```bash
# 1. Read published articles
curl -s "https://blog.example.com/api/v1/articles?limit=20" \
  -H "Authorization: Bearer $SCRAWL_API_KEY"

# 2. Create a draft (private)
curl -s -X POST "https://blog.example.com/api/v1/articles" \
  -H "Authorization: Bearer $SCRAWL_API_KEY" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: draft-2026-11-22-1" \
  -d '{"title":"Prepared draft","content_html":"<p>Text prepared for review.</p>"}'

# 3. Verify the saved draft (note revision + ETag)
curl -s "https://blog.example.com/api/v1/articles/$ARTICLE_ID" \
  -H "Authorization: Bearer $SCRAWL_API_KEY"

# 4. STOP: get explicit human approval for this exact content and date.

# 5. Publish only that approved draft
curl -s -X POST "https://blog.example.com/api/v1/articles/$ARTICLE_ID/publish" \
  -H "Authorization: Bearer $SCRAWL_API_KEY" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: publish-2026-11-22-1" \
  -H "If-Match: $ETAG" \
  -d '{"published_at":"2026-11-22T14:30:00Z"}'
```

### GET → title-only PATCH → GET verification

```bash
curl -s "https://blog.example.com/api/v1/articles/$ARTICLE_ID" \
  -H "Authorization: Bearer $SCRAWL_API_KEY"
# keep the returned ETag; note content_html, timestamp, status and id

curl -s -X PATCH "https://blog.example.com/api/v1/articles/$ARTICLE_ID" \
  -H "Authorization: Bearer $SCRAWL_API_KEY" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: title-fix-2026-11-22-1" \
  -H "If-Match: $ETAG" \
  -d '{"title":"Corrected title only"}'

curl -s "https://blog.example.com/api/v1/articles/$ARTICLE_ID" \
  -H "Authorization: Bearer $SCRAWL_API_KEY"
```

A title-only PATCH leaves the body, timestamp, status, ID, URL and images
byte-for-byte unchanged. It does not title-case or rewrite text.

## Owner API-key management (cookie session only)

These routes are for the Settings UI, are same-origin + CSRF protected, and are
never reachable with a bearer key:

- `GET /api/settings/api-keys`
- `POST /api/settings/api-keys` (`label`, `scopes`, `expires_days`)
- `POST /api/settings/api-keys/:id/revoke` (returns the server `revoked_at`)
- `DELETE /api/settings/api-keys/:id` (revoked keys only; active keys return 409 `key_not_revoked` / "Revoke the key first.")
- `GET /api/settings/api-keys/audit/recent`

Secrets are 32 random bytes, shown once, stored only as a keyed hash. Lists show
a masked identifier. Revocation is immediate. Deleting a revoked key removes
only the key row; audit rows keep the snapshotted key id and label and cannot
authenticate. Keys cannot create other keys, change scopes, revoke other keys or
read account secrets.

## Migration / rollback note

`src/db.js` adds nullable/defaulted columns (`revision`, `updated_at`) and new
tables (`api_keys`, `api_audit`, `api_idempotency`, `meta`). It does not rebuild
content tables. To roll back code, restore the previous release; the extra
columns/tables are harmless and can remain. Restore a data backup only after
stopping the app. A restored DB whose anchor differs from `data/db.anchor`
rotates the anchor and invalidates old ETags — clients must re-read.
