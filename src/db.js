const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { open } = require('sqlite');
const sqlite3 = require('sqlite3');
const { DATA_DIR } = require('./config');
const { stripHtml } = require('./utils/html');

const DB_ANCHOR_FILE = path.join(DATA_DIR, 'db.anchor');
const IDEMPOTENCY_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;
const AUDIT_MAX_ROWS = 500;

async function addColumnIfMissing(db, table, column, definition) {
    const info = await db.all(`PRAGMA table_info(${table})`);
    if (!info.some((c) => c.name === column)) {
        await db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    }
}

function readAnchorFile() {
    try {
        const value = fs.readFileSync(DB_ANCHOR_FILE, 'utf8').trim();
        return /^[a-f0-9]{32}$/.test(value) ? value : null;
    } catch (e) {
        return null;
    }
}

function writeAnchorFile(anchor) {
    fs.writeFileSync(DB_ANCHOR_FILE, anchor, 'utf8');
}

// Anchor stored in both the DB and a sibling file. If a DB snapshot is
// restored without the file, the mismatch rotates the anchor, which
// invalidates stale revisions/ETags from before the restore.
async function ensureDbAnchor(db) {
    let anchor = readAnchorFile();
    const row = await db.get("SELECT value FROM meta WHERE key = 'db_anchor'");
    if (!anchor && !row) {
        anchor = crypto.randomBytes(16).toString('hex');
        writeAnchorFile(anchor);
        await db.run("INSERT OR REPLACE INTO meta (key, value) VALUES ('db_anchor', ?)", [anchor]);
        return anchor;
    }
    if (!anchor) {
        anchor = row.value;
        writeAnchorFile(anchor);
        return anchor;
    }
    if (!row) {
        await db.run("INSERT OR REPLACE INTO meta (key, value) VALUES ('db_anchor', ?)", [anchor]);
        return anchor;
    }
    if (row.value !== anchor) {
        anchor = crypto.randomBytes(16).toString('hex');
        writeAnchorFile(anchor);
        await db.run("UPDATE meta SET value = ? WHERE key = 'db_anchor'", [anchor]);
        console.log('Database anchor changed — outstanding API revisions invalidated.');
    }
    return anchor;
}

let db;

async function initDatabase() {
    if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR);
    }

    // Migrate old database filename if needed
    const oldDbPath = path.join(DATA_DIR, 'microblog.db');
    const newDbPath = path.join(DATA_DIR, 'scrawl.db');
    if (fs.existsSync(oldDbPath) && !fs.existsSync(newDbPath)) {
        fs.renameSync(oldDbPath, newDbPath);
        console.log('Migrated database: microblog.db → scrawl.db');
    }

    db = await open({
        filename: newDbPath,
        driver: sqlite3.Database
    });

    await db.exec(`
        CREATE TABLE IF NOT EXISTS entries (
            id TEXT PRIMARY KEY,
            content TEXT NOT NULL,
            timestamp INTEGER NOT NULL
        )
    `);

    await db.exec(`
        CREATE TABLE IF NOT EXISTS articles (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            content TEXT NOT NULL,
            timestamp INTEGER NOT NULL,
            status TEXT NOT NULL DEFAULT 'published'
        )
    `);

    await db.exec(`
        CREATE TABLE IF NOT EXISTS messages (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            email TEXT,
            subject TEXT,
            content TEXT NOT NULL,
            timestamp INTEGER NOT NULL
        )
    `);

    await db.exec(`
        CREATE TABLE IF NOT EXISTS comments (
            id TEXT PRIMARY KEY,
            article_id TEXT,
            post_id TEXT,
            parent_id TEXT,
            author TEXT NOT NULL,
            content TEXT NOT NULL,
            timestamp INTEGER NOT NULL,
            approved INTEGER NOT NULL DEFAULT 0,
            is_owner INTEGER NOT NULL DEFAULT 0
        )
    `);

    // Migrate: add is_owner column if missing (for existing databases)
    try {
        await db.exec(`ALTER TABLE comments ADD COLUMN is_owner INTEGER NOT NULL DEFAULT 0`);
    } catch (e) {
        // Column already exists, ignore
    }

    // Migrate: add post_id column if missing (for existing databases)
    try {
        await db.exec(`ALTER TABLE comments ADD COLUMN post_id TEXT`);
    } catch (e) {
        // Column already exists, ignore
    }

    // Migrate: make article_id nullable (rebuild table if it was NOT NULL)
    const commentsInfo = await db.all(`PRAGMA table_info(comments)`);
    const articleIdCol = commentsInfo.find(c => c.name === 'article_id');
    if (articleIdCol && articleIdCol.notnull === 1) {
        await db.exec(`
            CREATE TABLE comments_new (
                id TEXT PRIMARY KEY,
                article_id TEXT,
                post_id TEXT,
                parent_id TEXT,
                author TEXT NOT NULL,
                content TEXT NOT NULL,
                timestamp INTEGER NOT NULL,
                approved INTEGER NOT NULL DEFAULT 0,
                is_owner INTEGER NOT NULL DEFAULT 0
            )
        `);
        await db.exec(`
            INSERT INTO comments_new (id, article_id, post_id, parent_id, author, content, timestamp, approved, is_owner)
            SELECT id, article_id, post_id, parent_id, author, content, timestamp, approved, is_owner
            FROM comments
        `);
        await db.exec(`DROP TABLE comments`);
        await db.exec(`ALTER TABLE comments_new RENAME TO comments`);
    }

    // Uploaded article/landing images: rows mirror files under data/uploads/
    await db.exec(`
        CREATE TABLE IF NOT EXISTS images (
            id TEXT PRIMARY KEY,
            filename TEXT UNIQUE NOT NULL,
            mime TEXT NOT NULL,
            bytes INTEGER NOT NULL,
            width INTEGER,
            height INTEGER,
            created_at INTEGER NOT NULL
        )
    `);

    // --- API support migrations (backward compatible) ---
    await db.exec(`
        CREATE TABLE IF NOT EXISTS meta (
            key TEXT PRIMARY KEY,
            value TEXT
        )
    `);

    await addColumnIfMissing(db, 'entries', 'revision', 'INTEGER NOT NULL DEFAULT 1');
    await addColumnIfMissing(db, 'entries', 'updated_at', 'INTEGER');
    await addColumnIfMissing(db, 'articles', 'revision', 'INTEGER NOT NULL DEFAULT 1');
    await addColumnIfMissing(db, 'articles', 'updated_at', 'INTEGER');
    await db.run('UPDATE entries SET updated_at = timestamp WHERE updated_at IS NULL');
    await db.run('UPDATE articles SET updated_at = timestamp WHERE updated_at IS NULL');

    await db.exec(`
        CREATE TABLE IF NOT EXISTS api_keys (
            id TEXT PRIMARY KEY,
            label TEXT NOT NULL,
            prefix TEXT NOT NULL,
            secret_hash TEXT NOT NULL,
            scopes TEXT NOT NULL,
            created_at INTEGER NOT NULL,
            last_used_at INTEGER,
            expires_at INTEGER,
            revoked_at INTEGER
        )
    `);

    await db.exec(`
        CREATE TABLE IF NOT EXISTS api_audit (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            key_id TEXT NOT NULL,
            key_label TEXT NOT NULL,
            action TEXT NOT NULL,
            record_type TEXT,
            record_id TEXT,
            result INTEGER NOT NULL,
            created_at INTEGER NOT NULL
        )
    `);
    await db.exec(`CREATE INDEX IF NOT EXISTS idx_api_audit_created ON api_audit (created_at DESC)`);

    await db.exec(`
        CREATE TABLE IF NOT EXISTS api_idempotency (
            key_id TEXT NOT NULL,
            method TEXT NOT NULL,
            route TEXT NOT NULL,
            idem_key TEXT NOT NULL,
            payload_hash TEXT NOT NULL,
            status INTEGER NOT NULL,
            response_json TEXT NOT NULL,
            resource_id TEXT,
            created_at INTEGER NOT NULL,
            PRIMARY KEY (key_id, method, route, idem_key)
        )
    `);

    await ensureDbAnchor(db);

    // Retention: idempotency results are replayable for 7 days.
    await db.run('DELETE FROM api_idempotency WHERE created_at < ?', [
        Date.now() - IDEMPOTENCY_RETENTION_MS
    ]);

    await db.exec(`
    CREATE VIRTUAL TABLE IF NOT EXISTS entries_fts USING fts5(
        id UNINDEXED,
        content
    )
`);

    await db.exec(`
    CREATE VIRTUAL TABLE IF NOT EXISTS articles_fts USING fts5(
        id UNINDEXED,
        title,
        content
    )
`);

// Rebuild the article search index on every boot. Cheap for a personal
// blog, and guarantees the index always matches the stripHtml() rules.
await db.run('DELETE FROM articles_fts');

// Backfill: index any entries missing from FTS
const missing = await db.all(`
    SELECT e.id, e.content
    FROM entries e
    LEFT JOIN entries_fts f ON e.id = f.id
    WHERE f.id IS NULL
`);

if (missing.length > 0) {
    const stmt = await db.prepare(`
        INSERT INTO entries_fts (id, content)
        VALUES (?, ?)
    `);

    for (const row of missing) {
        await stmt.run(row.id, row.content);
    }

    await stmt.finalize();
    console.log(`FTS5: Indexed ${missing.length} existing entries.`);
}

// Backfill: index any articles missing from FTS
const missingArticles = await db.all(`
    SELECT a.id, a.title, a.content
    FROM articles a
    LEFT JOIN articles_fts f ON a.id = f.id
    WHERE f.id IS NULL
`);

if (missingArticles.length > 0) {
    const stmtA = await db.prepare(`
        INSERT INTO articles_fts (id, title, content)
        VALUES (?, ?, ?)
    `);

    for (const row of missingArticles) {
        await stmtA.run(row.id, row.title, stripHtml(row.content));
    }

    await stmtA.finalize();
    console.log(`FTS5: Indexed ${missingArticles.length} existing articles.`);
}

const { c: totalEntries } = await db.get(
    'SELECT COUNT(*) as c FROM entries'
);

const { c: ftsEntries } = await db.get(
    'SELECT COUNT(*) as c FROM entries_fts'
);

const { c: totalArticles } = await db.get(
    'SELECT COUNT(*) as c FROM articles'
);

console.log(
`SQLite Database ready. Entries: ${totalEntries}, FTS indexed: ${ftsEntries}${
        totalEntries === ftsEntries ? ' ✓' : ' ✗ MISMATCH'
    }, Articles: ${totalArticles}`
);

} // End initDatabase()

function getDb() {
    return db;
}

module.exports = {
    initDatabase,
    getDb,
    DB_ANCHOR_FILE,
    IDEMPOTENCY_RETENTION_MS,
    AUDIT_MAX_ROWS
};