# Release checklist

Use this for every Scrawl deployment. Do not deploy from a dirty tree.

## 1. Before deploying

- [ ] Run `npm test` on the exact commit being shipped.
- [ ] Check the new/changed content for private identity or secrets.
- [ ] Bump public asset versions whenever a public asset changes:
  - `src/templates/layout.js` → `styles.css?v=N`
  - every `/article-editor.js?v=N` reference (`src/routes/articles.js`, `src/routes/customPages.js`, `src/routes/posts.js`)
  - `public/sw.js` → `CACHE_NAME` (the activate handler deletes old caches)
  - Any other cache-busted script/page.
- [ ] Confirm `SCRAWL_PUBLIC_ORIGIN` is set in the production process environment (for example `https://dancanvell.com`). Without it, canonical API URLs fall back to the request `Host` header.
- [ ] Confirm nginx passes the real client IP (`proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;` and `proxy_set_header X-Real-IP $remote_addr;`) so API and form rate limits are per visitor, not per proxy.
- [ ] Back up production data:
  `ssh expense-vps 'cd /var/www/scrawl && mkdir -p ~/scrawl-backups && tar czf ~/scrawl-backups/scrawl-data-$(date +%Y%m%d-%H%M%S).tgz data'`
- [ ] Note the local commit: `git rev-parse HEAD`.

## 2. Deploy

```sh
git push origin main
ssh expense-vps 'cd /var/www/scrawl && git checkout -- package-lock.json 2>/dev/null; git pull origin main && npm install && pm2 restart scrawl'
```

## 3. Verify

- [ ] `ssh expense-vps 'cd /var/www/scrawl && git rev-parse HEAD'` matches the local commit exactly.
- [ ] `curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:3002/` → `200`
- [ ] `/styles.css`, `/app.js`, `/article-editor.js` → `200`
- [ ] `curl -s http://127.0.0.1:3002/api/v1/capabilities` → JSON `401` with `missing_key`
- [ ] `pm2 list` shows `scrawl` online; check `pm2 logs scrawl --lines 30 --nostream` for migration/FTS errors.
- [ ] Public site returns `200`.
- [ ] For a live API check, the owner creates a **read-only** key in Settings and hands it over through a secure vault link. Never paste a key into chat or commit it.

## 4. Rollback

This follow-up has **no schema change**. To roll back:

1. Stop or restart with the previous commit:
   `ssh expense-vps 'cd /var/www/scrawl && git checkout <previous-sha> && npm install && pm2 restart scrawl'`
2. If data itself must be restored, stop the app first and restore the backup taken before deploy.
3. The v4.9.0 data model (`revision`, `updated_at`, `api_keys`, `api_audit`, `api_idempotency`, `meta`) is additive and remains compatible with the previous code; no down-migration is required.
