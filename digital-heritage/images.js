'use strict';
/*
 * Fetches a real photo for every record from Wikipedia / Wikimedia Commons and stores the
 * image URL in the database. Runs automatically on start-up (needs internet); records that
 * already have a Wikipedia photo are skipped, so it only does work the first time.
 * Manual run:  npm run images
 */
const WIKI = require('./wiki-titles');
const API = 'https://en.wikipedia.org/w/api.php';
const UA = 'DigitalHeritage/1.0 (local heritage archive; educational project)';

async function lookup(title, signal) {
  const url = `${API}?action=query&format=json&formatversion=2&redirects=1&prop=pageimages&piprop=thumbnail&pithumbsize=960&titles=${encodeURIComponent(title)}`;
  const res = await fetch(url, { headers: { 'User-Agent': UA, 'Api-User-Agent': UA }, signal });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  const page = data?.query?.pages?.[0];
  return page && !page.missing && page.thumbnail?.source ? page.thumbnail.source : null;
}

async function fillImages(db, { log = console.log, concurrency = 6, timeoutMs = 8000, deadlineMs = Infinity } = {}) {
  const rows = db.prepare(`
    SELECT id, title, cover_image FROM sites
    WHERE cover_image IS NULL OR cover_image = '' OR cover_image NOT LIKE 'https://upload.wikimedia.org/%'
      AND cover_image LIKE 'https://images.unsplash.com/%'`).all();
  const tried = db.prepare('SELECT 1 FROM seed_flags WHERE key = ?');
  const markTried = db.prepare('INSERT OR IGNORE INTO seed_flags (key) VALUES (?)');
  const save = db.prepare("UPDATE sites SET cover_image = ?, gallery = ?, updated_at = datetime('now') WHERE id = ?");
  // Records that already have a (non-empty) photo AND were already tried are left alone.
  const todo = rows.filter((r) => !(r.cover_image && tried.get(`img-tried:${r.id}`)));
  if (!todo.length) return { updated: 0, failed: 0, offline: false };

  const started = Date.now();
  let updated = 0, failed = 0, offline = false, next = 0, networkErrors = 0;

  async function worker() {
    while (!offline && next < todo.length && Date.now() - started < deadlineMs) {
      const r = todo[next++];
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), timeoutMs);
      try {
        const src = await lookup(WIKI[r.title] || r.title, ctrl.signal);
        networkErrors = 0;
        if (src) { save.run(src, JSON.stringify([src]), r.id); updated++; }
        else failed++;
        if (r.cover_image) markTried.run(`img-tried:${r.id}`); // original Unsplash photo: do not retry forever
      } catch (err) {
        failed++;
        if (++networkErrors >= 3) offline = true; // three network failures in a row: give up quietly
      } finally { clearTimeout(timer); }
    }
  }
  await Promise.all(Array.from({ length: concurrency }, worker));
  if (offline) log('  ! Could not reach Wikipedia (offline?). Photos will be retried next start.');
  else log(`  ✓ Photos: ${updated} added${failed ? `, ${failed} not found` : ''}`);
  return { updated, failed, offline };
}

module.exports = { fillImages };

if (require.main === module) {
  const db = require('./db');
  fillImages(db).then(() => process.exit(0));
}
