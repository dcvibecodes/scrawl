const express = require('express');
const path = require('path');
const cookieParser = require('cookie-parser');
const { getSessionSecret } = require('./src/config');
const { initDatabase } = require('./src/db');
const { attachAuthStatus } = require('./src/middleware/auth');
const { pendingCounts } = require('./src/middleware/pendingCounts');

const authRoutes = require('./src/routes/auth');
const postsRoutes = require('./src/routes/posts');
const articlesRoutes = require('./src/routes/articles');
const commentsRoutes = require('./src/routes/comments');
const contactRoutes = require('./src/routes/contact');
const feedsRoutes = require('./src/routes/feeds');
const settingsRoutes = require('./src/routes/settings');
const imagesRoutes = require('./src/routes/images');
const customPagesRoutes = require('./src/routes/customPages');
const apiV1Routes = require('./src/routes/apiV1');
const apiKeyRoutes = require('./src/routes/apiKeys');
const imageStore = require('./src/services/images');

const app = express();
const PORT = process.env.PORT || 3000;
const VERSION = require('./package.json').version;

// --- Middleware ---
// Trust the local nginx proxy so rate limiting sees each visitor's real IP
app.set('trust proxy', '127.0.0.1');
app.use(express.static(path.join(__dirname, 'public'), {
  setHeaders(res) {
    const req = res.req;
    if (req && req.path === '/sw.js') {
      res.setHeader('Cache-Control', 'no-cache');
    } else if (req && req.query && req.query.v) {
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    }
  }
}));

app.get('/api/version', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ version: VERSION });
});

// Bearer-token API: mounted before the global JSON parser because it has its
// own 1 MB parser and JSON errors. It never reads the owner session cookie.
app.use('/api/v1', apiV1Routes);

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser(getSessionSecret()));

// Make auth status available to all route handlers
app.use(attachAuthStatus);

// Pending counts for owner (comments + messages)
app.use(pendingCounts);

// --- Routes ---
app.use(authRoutes);
app.use(postsRoutes);
app.use(articlesRoutes);
app.use(commentsRoutes);
app.use(contactRoutes);
app.use(feedsRoutes);
app.use(settingsRoutes);
app.use(imagesRoutes);
app.use(customPagesRoutes);
app.use('/api/settings/api-keys', apiKeyRoutes);

// --- Start Server ---
// Only listen when run directly (not when imported by tests)
if (require.main === module) {
    initDatabase().then(() => {
        imageStore.ensureUploadsDir();
        // Safety net: purge image files orphaned by deleted/edited content
        imageStore.reconcileOrphans().catch((e) => console.log('Image reconcile skipped:', e.message));
        app.listen(PORT, '127.0.0.1', () => {
            console.log('Scrawl running at http://localhost:' + PORT);
            const { isOwnerSetup } = require('./src/config');
            if (!isOwnerSetup()) {
                console.log('No owner password set. Visit http://localhost:' + PORT + '/setup to configure.');
            }
        });
    });
}

module.exports = { app, initDatabase };