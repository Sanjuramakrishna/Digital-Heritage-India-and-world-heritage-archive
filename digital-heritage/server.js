'use strict';
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const multer = require('multer');
const db = require('./db');

const app = express();
const PORT = process.env.PORT || 3000;

/* ------------------------------ JWT secret -------------------------------- */
const SECRET_FILE = path.join(__dirname, 'data', '.jwt-secret');
let SECRET = process.env.JWT_SECRET;
if (!SECRET) {
  try { SECRET = fs.readFileSync(SECRET_FILE, 'utf8'); }
  catch {
    SECRET = crypto.randomBytes(48).toString('hex');
    fs.writeFileSync(SECRET_FILE, SECRET, { mode: 0o600 });
  }
}

/* -------------------------------- Uploads --------------------------------- */
const UPLOAD_DIR = path.join(__dirname, 'public', 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });
const upload = multer({
  storage: multer.diskStorage({
    destination: (_r, _f, cb) => cb(null, UPLOAD_DIR),
    filename: (_r, file, cb) =>
      cb(null, `${Date.now()}-${crypto.randomBytes(4).toString('hex')}${path.extname(file.originalname).toLowerCase()}`)
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_r, file, cb) => cb(null, /^image\//.test(file.mimetype))
});

/* ------------------------------- Middleware ------------------------------- */
app.use(express.json({ limit: '2mb' }));
app.use(express.static(path.join(__dirname, 'public'), { maxAge: 0, etag: true })); // always revalidate so updates show immediately

const buckets = new Map();
function rateLimit(max, windowMs) {
  return (req, res, next) => {
    const key = `${req.ip}:${req.path}`;
    const now = Date.now();
    const b = buckets.get(key) || { count: 0, reset: now + windowMs };
    if (now > b.reset) { b.count = 0; b.reset = now + windowMs; }
    b.count++;
    buckets.set(key, b);
    if (b.count > max) return res.status(429).json({ error: 'Too many attempts. Please wait a moment.' });
    next();
  };
}

function auth(required = false) {
  return (req, res, next) => {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (token) {
      try {
        const payload = jwt.verify(token, SECRET);
        req.user = db.prepare('SELECT id,name,email,role,avatar,bio,created_at FROM users WHERE id = ?').get(payload.sub) || null;
      } catch { req.user = null; }
    }
    if (required && !req.user) return res.status(401).json({ error: 'Authentication required.' });
    next();
  };
}
const adminOnly = (req, res, next) => {
  if (req.user?.role !== 'admin') return res.status(403).json({ error: 'Administrator access required.' });
  next();
};

/* -------------------------------- Helpers --------------------------------- */
const str = (v, max = 8000) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const safeUrl = (v) => {
  const s = str(v, 600);
  return /^(https?:\/\/|\/uploads\/)/i.test(s) ? s : '';
};
const slugify = (s) =>
  s.toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim()
    .replace(/[\s_]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '') || 'entry';

function uniqueSlug(title, excludeId = null) {
  const base = slugify(title);
  let slug = base, n = 2;
  const q = excludeId ? 'SELECT id FROM sites WHERE slug = ? AND id != ?' : 'SELECT id FROM sites WHERE slug = ?';
  while (excludeId ? db.prepare(q).get(slug, excludeId) : db.prepare(q).get(slug)) slug = `${base}-${n++}`;
  return slug;
}
const parseJSON = (raw, fallback) => {
  try { const v = JSON.parse(raw); return Array.isArray(v) ? v : fallback; } catch { return fallback; }
};
const mapSite = (row) => row && ({ ...row, gallery: parseJSON(row.gallery, []), tags: parseJSON(row.tags, []), featured: !!row.featured });
const deriveCountry = (region) => String(region || '').split(',').pop().trim();
const num = (v) => (v === '' || v == null || !Number.isFinite(Number(v)) ? null : Number(v));

const SITE_LIST_SQL = `
  SELECT s.id, s.slug, s.title, s.summary, s.region, s.country, s.era, s.year_built, s.cover_image,
         s.tags, s.status, s.featured, s.views, s.created_at, s.latitude, s.longitude,
         c.name AS category, c.slug AS category_slug, c.icon AS category_icon,
         u.name AS author,
         (SELECT COUNT(*) FROM comments cm WHERE cm.site_id = s.id) AS comment_count
  FROM sites s
  JOIN categories c ON c.id = s.category_id
  LEFT JOIN users u ON u.id = s.submitted_by
`;

/* ================================= AUTH ==================================== */
app.post('/api/auth/register', rateLimit(10, 15 * 60 * 1000), (req, res) => {
  const name = str(req.body?.name, 80);
  const email = str(req.body?.email, 160).toLowerCase();
  const password = str(req.body?.password, 200);
  if (name.length < 2) return res.status(400).json({ error: 'Name must be at least 2 characters.' });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return res.status(400).json({ error: 'Enter a valid email address.' });
  if (password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters.' });
  if (db.prepare('SELECT id FROM users WHERE email = ?').get(email))
    return res.status(409).json({ error: 'An account with this email already exists.' });

  const info = db.prepare('INSERT INTO users (name,email,password_hash,role) VALUES (?,?,?,?)')
    .run(name, email, bcrypt.hashSync(password, 10), 'contributor');
  const user = db.prepare('SELECT id,name,email,role,avatar,bio,created_at FROM users WHERE id = ?').get(info.lastInsertRowid);
  res.status(201).json({ token: jwt.sign({ sub: user.id, role: user.role }, SECRET, { expiresIn: '7d' }), user });
});

app.post('/api/auth/login', rateLimit(15, 15 * 60 * 1000), (req, res) => {
  const email = str(req.body?.email, 160).toLowerCase();
  const password = str(req.body?.password, 200);
  const row = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!row || !bcrypt.compareSync(password, row.password_hash))
    return res.status(401).json({ error: 'Invalid email or password.' });
  const user = { id: row.id, name: row.name, email: row.email, role: row.role, avatar: row.avatar, bio: row.bio, created_at: row.created_at };
  res.json({ token: jwt.sign({ sub: user.id, role: user.role }, SECRET, { expiresIn: '7d' }), user });
});

app.get('/api/auth/me', auth(true), (req, res) => res.json({ user: req.user }));

app.patch('/api/auth/me', auth(true), (req, res) => {
  db.prepare('UPDATE users SET name = ?, bio = ?, avatar = ? WHERE id = ?')
    .run(str(req.body?.name, 80) || req.user.name, str(req.body?.bio, 500), safeUrl(req.body?.avatar) || null, req.user.id);
  res.json({ user: db.prepare('SELECT id,name,email,role,avatar,bio,created_at FROM users WHERE id = ?').get(req.user.id) });
});

/* =============================== META / CATS =============================== */
const catSql = `SELECT c.*, (SELECT COUNT(*) FROM sites s WHERE s.category_id = c.id AND s.status='approved') AS site_count FROM categories c ORDER BY c.name`;
app.get('/api/categories', (_req, res) => res.json(db.prepare(catSql).all()));

app.get('/api/meta', (_req, res) => {
  res.json({
    categories: db.prepare(catSql).all(),
    regions: db.prepare(`SELECT DISTINCT region FROM sites WHERE status='approved' ORDER BY region`).all().map(r => r.region),
    countries: db.prepare(`SELECT DISTINCT country FROM sites WHERE status='approved' AND country IS NOT NULL AND country != '' ORDER BY country`).all().map(r => r.country),
    eras: db.prepare(`SELECT DISTINCT era FROM sites WHERE status='approved' AND era IS NOT NULL ORDER BY era`).all().map(r => r.era),
    stats: {
      sites: db.prepare(`SELECT COUNT(*) c FROM sites WHERE status='approved'`).get().c,
      events: db.prepare(`SELECT COUNT(*) c FROM events`).get().c,
      contributors: db.prepare(`SELECT COUNT(*) c FROM users WHERE role != 'visitor'`).get().c,
      categories: db.prepare(`SELECT COUNT(*) c FROM categories`).get().c
    }
  });
});

/* ================================== SITES ================================== */
app.get('/api/sites', auth(), (req, res) => {
  const { q, category, region, country, era, sort = 'curated', featured } = req.query;
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(500, Math.max(1, parseInt(req.query.limit, 10) || 9));
  const where = ["s.status = 'approved'"];
  const params = [];

  if (q) {
    where.push('(LOWER(s.title) LIKE ? OR LOWER(s.summary) LIKE ? OR LOWER(s.description) LIKE ? OR LOWER(s.tags) LIKE ? OR LOWER(s.region) LIKE ? OR LOWER(s.country) LIKE ?)');
    const like = `%${String(q).toLowerCase()}%`;
    params.push(like, like, like, like, like, like);
  }
  if (category) { where.push('c.slug = ?'); params.push(String(category)); }
  if (region) { where.push('s.region = ?'); params.push(String(region)); }
  if (country) { where.push('s.country = ?'); params.push(String(country)); }
  if (era) { where.push('s.era = ?'); params.push(String(era)); }
  if (featured === '1') where.push('s.featured = 1');

  const order = { curated: "CASE WHEN s.country = 'India' THEN 0 ELSE 1 END, s.id ASC", recent: 's.created_at DESC, s.id DESC', oldest: 's.created_at ASC, s.id ASC', popular: 's.views DESC', az: 's.title COLLATE NOCASE ASC' }[sort] || "CASE WHEN s.country = 'India' THEN 0 ELSE 1 END, s.id ASC";
  const whereSql = 'WHERE ' + where.join(' AND ');
  const total = db.prepare(`SELECT COUNT(*) c FROM sites s JOIN categories c ON c.id=s.category_id ${whereSql}`).get(...params).c;
  const rows = db.prepare(`${SITE_LIST_SQL} ${whereSql} ORDER BY ${order} LIMIT ? OFFSET ?`).all(...params, limit, (page - 1) * limit);
  res.json({ items: rows.map(mapSite), total, page, pages: Math.max(1, Math.ceil(total / limit)), limit });
});

app.get('/api/sites/:slug', auth(), (req, res) => {
  const { slug } = req.params;
  const row = /^\d+$/.test(slug)
    ? db.prepare(`${SITE_LIST_SQL} WHERE s.id = ?`).get(Number(slug))
    : db.prepare(`${SITE_LIST_SQL} WHERE s.slug = ?`).get(slug);
  if (!row) return res.status(404).json({ error: 'Heritage site not found.' });

  const full = db.prepare('SELECT description, gallery, submitted_by, updated_at FROM sites WHERE id = ?').get(row.id);
  const isAdmin = req.user?.role === 'admin';
  const isOwner = !!req.user && full.submitted_by === req.user.id;
  if (row.status !== 'approved' && !isAdmin && !isOwner) return res.status(404).json({ error: 'Heritage site not found.' });

  if (row.status === 'approved') {
    db.prepare('UPDATE sites SET views = views + 1 WHERE id = ?').run(row.id);
    row.views += 1;
  }

  const comments = db.prepare(`
    SELECT cm.id, cm.body, cm.rating, cm.created_at, cm.user_id, u.name AS author
    FROM comments cm JOIN users u ON u.id = cm.user_id
    WHERE cm.site_id = ? ORDER BY cm.created_at DESC, cm.id DESC LIMIT 50`).all(row.id);
  const related = db.prepare(`${SITE_LIST_SQL} WHERE s.status='approved' AND c.slug = ? AND s.id != ? ORDER BY s.views DESC LIMIT 3`)
    .all(row.category_slug, row.id).map(mapSite);
  const bookmarked = req.user ? !!db.prepare('SELECT 1 FROM bookmarks WHERE user_id=? AND site_id=?').get(req.user.id, row.id) : false;
  const rated = comments.filter(c => c.rating);
  const avg = rated.length ? rated.reduce((s, c) => s + c.rating, 0) / rated.length : 0;

  res.json({
    ...mapSite(row),
    description: full.description,
    gallery: parseJSON(full.gallery, []),
    submitted_by: full.submitted_by,
    updated_at: full.updated_at,
    can_edit: isAdmin || isOwner,
    bookmarked,
    rating: Number(avg.toFixed(1)),
    comments,
    related
  });
});

app.post('/api/sites', auth(true), (req, res) => {
  const b = req.body || {};
  const title = str(b.title, 140), summary = str(b.summary, 400), description = str(b.description, 12000), region = str(b.region, 140);
  if (title.length < 3) return res.status(400).json({ error: 'Title must be at least 3 characters.' });
  if (summary.length < 15) return res.status(400).json({ error: 'Summary must be at least 15 characters.' });
  if (description.length < 40) return res.status(400).json({ error: 'Description must be at least 40 characters.' });
  if (!region) return res.status(400).json({ error: 'Region is required.' });
  const cat = db.prepare('SELECT id FROM categories WHERE slug = ?').get(str(b.category, 60));
  if (!cat) return res.status(400).json({ error: 'Please select a valid category.' });

  const isAdmin = req.user.role === 'admin';
  const cover = safeUrl(b.cover_image) || null;
  const gallery = (Array.isArray(b.gallery) ? b.gallery : []).map(safeUrl).filter(Boolean).slice(0, 8);
  const info = db.prepare(`
    INSERT INTO sites (slug,title,summary,description,category_id,region,country,era,year_built,latitude,longitude,cover_image,gallery,tags,status,submitted_by)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    uniqueSlug(title), title, summary, description, cat.id, region, str(b.country, 80) || deriveCountry(region),
    str(b.era, 80) || null, str(b.year_built, 80) || null, num(b.latitude), num(b.longitude), cover,
    JSON.stringify(gallery.length ? gallery : cover ? [cover] : []),
    JSON.stringify((Array.isArray(b.tags) ? b.tags : []).filter(x => typeof x === 'string').map(x => x.slice(0, 40)).slice(0, 12)),
    isAdmin ? 'approved' : 'pending', req.user.id);

  res.status(201).json({
    site: db.prepare('SELECT slug, status FROM sites WHERE id = ?').get(info.lastInsertRowid),
    message: isAdmin ? 'Heritage site published.' : 'Submitted for review — a curator will verify it shortly.'
  });
});

app.put('/api/sites/:id', auth(true), (req, res) => {
  const site = db.prepare('SELECT * FROM sites WHERE id = ?').get(Number(req.params.id));
  if (!site) return res.status(404).json({ error: 'Heritage site not found.' });
  if (req.user.role !== 'admin' && site.submitted_by !== req.user.id)
    return res.status(403).json({ error: 'You may only edit your own submissions.' });

  const b = req.body || {};
  const title = str(b.title, 140) || site.title;
  const cat = db.prepare('SELECT id FROM categories WHERE slug = ?').get(str(b.category, 60)) || { id: site.category_id };
  const cover = safeUrl(b.cover_image) || site.cover_image;
  db.prepare(`
    UPDATE sites SET title=?, slug=?, summary=?, description=?, category_id=?, region=?, country=?, era=?, year_built=?,
      latitude=?, longitude=?, cover_image=?, tags=?, updated_at=datetime('now') WHERE id=?`).run(
    title, title !== site.title ? uniqueSlug(title, site.id) : site.slug,
    str(b.summary, 400) || site.summary, str(b.description, 12000) || site.description, cat.id,
    str(b.region, 140) || site.region, str(b.country, 80) || site.country || deriveCountry(str(b.region, 140) || site.region), str(b.era, 80) || null, str(b.year_built, 80) || null,
    num(b.latitude), num(b.longitude), cover,
    JSON.stringify(Array.isArray(b.tags) ? b.tags.filter(x => typeof x === 'string').slice(0, 12) : parseJSON(site.tags, [])),
    site.id);
  res.json({ message: 'Changes saved.' });
});

app.delete('/api/sites/:id', auth(true), (req, res) => {
  const site = db.prepare('SELECT * FROM sites WHERE id = ?').get(Number(req.params.id));
  if (!site) return res.status(404).json({ error: 'Heritage site not found.' });
  if (req.user.role !== 'admin' && site.submitted_by !== req.user.id)
    return res.status(403).json({ error: 'You may only delete your own submissions.' });
  db.prepare('DELETE FROM sites WHERE id = ?').run(site.id);
  res.json({ message: 'Heritage site deleted.' });
});

/* ================================ COMMENTS ================================= */
app.post('/api/sites/:id/comments', auth(true), (req, res) => {
  const siteId = Number(req.params.id);
  if (!db.prepare("SELECT id FROM sites WHERE id = ? AND status='approved'").get(siteId))
    return res.status(404).json({ error: 'Heritage site not found.' });
  const body = str(req.body?.body, 1500);
  const rating = Number(req.body?.rating);
  if (body.length < 3) return res.status(400).json({ error: 'Comment is too short.' });
  db.prepare('INSERT INTO comments (site_id,user_id,body,rating) VALUES (?,?,?,?)')
    .run(siteId, req.user.id, body, rating >= 1 && rating <= 5 ? Math.round(rating) : null);
  res.status(201).json({ message: 'Comment posted.' });
});

app.delete('/api/comments/:id', auth(true), (req, res) => {
  const c = db.prepare('SELECT * FROM comments WHERE id = ?').get(Number(req.params.id));
  if (!c) return res.status(404).json({ error: 'Comment not found.' });
  if (req.user.role !== 'admin' && c.user_id !== req.user.id) return res.status(403).json({ error: 'Not permitted.' });
  db.prepare('DELETE FROM comments WHERE id = ?').run(c.id);
  res.json({ message: 'Comment removed.' });
});

/* =============================== BOOKMARKS ================================= */
app.post('/api/sites/:id/bookmark', auth(true), (req, res) => {
  const siteId = Number(req.params.id);
  if (!db.prepare('SELECT id FROM sites WHERE id = ?').get(siteId)) return res.status(404).json({ error: 'Heritage site not found.' });
  if (db.prepare('SELECT 1 FROM bookmarks WHERE user_id=? AND site_id=?').get(req.user.id, siteId)) {
    db.prepare('DELETE FROM bookmarks WHERE user_id=? AND site_id=?').run(req.user.id, siteId);
    return res.json({ bookmarked: false });
  }
  db.prepare('INSERT INTO bookmarks (user_id,site_id) VALUES (?,?)').run(req.user.id, siteId);
  res.json({ bookmarked: true });
});

/* ================================= EVENTS ================================== */
app.get('/api/events', (_req, res) => {
  const rows = db.prepare(`
    SELECT e.*, s.title AS site_title, s.slug AS site_slug
    FROM events e LEFT JOIN sites s ON s.id = e.site_id ORDER BY e.start_date ASC`).all();
  const today = new Date().toISOString().slice(0, 10);
  res.json(rows.map(e => ({ ...e, upcoming: (e.end_date || e.start_date) >= today })));
});

app.post('/api/events', auth(true), (req, res) => {
  const b = req.body || {};
  const title = str(b.title, 160), start_date = str(b.start_date, 20);
  if (title.length < 3) return res.status(400).json({ error: 'Title is required.' });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start_date)) return res.status(400).json({ error: 'A valid start date is required.' });
  db.prepare(`INSERT INTO events (title,description,site_id,location,start_date,end_date,cover_image,submitted_by) VALUES (?,?,?,?,?,?,?,?)`)
    .run(title, str(b.description, 4000) || title, b.site_id ? Number(b.site_id) : null, str(b.location, 160),
      start_date, str(b.end_date, 20) || null, safeUrl(b.cover_image) || null, req.user.id);
  res.status(201).json({ message: 'Event added.' });
});

/* ==================================== ME =================================== */
app.get('/api/me/sites', auth(true), (req, res) =>
  res.json(db.prepare(`${SITE_LIST_SQL} WHERE s.submitted_by = ? ORDER BY s.created_at DESC`).all(req.user.id).map(mapSite)));

app.get('/api/me/bookmarks', auth(true), (req, res) =>
  res.json(db.prepare(`${SITE_LIST_SQL} JOIN bookmarks b ON b.site_id = s.id AND b.user_id = ?
    WHERE s.status = 'approved' ORDER BY b.created_at DESC`).all(req.user.id).map(mapSite)));

/* ================================== ADMIN ================================== */
app.get('/api/admin/stats', auth(true), adminOnly, (_req, res) => {
  const c = (sql) => db.prepare(sql).get().c;
  res.json({
    sites: {
      total: c('SELECT COUNT(*) c FROM sites'),
      approved: c("SELECT COUNT(*) c FROM sites WHERE status='approved'"),
      pending: c("SELECT COUNT(*) c FROM sites WHERE status='pending'"),
      rejected: c("SELECT COUNT(*) c FROM sites WHERE status='rejected'")
    },
    users: c('SELECT COUNT(*) c FROM users'),
    comments: c('SELECT COUNT(*) c FROM comments'),
    events: c('SELECT COUNT(*) c FROM events'),
    totalViews: db.prepare('SELECT COALESCE(SUM(views),0) v FROM sites').get().v,
    topSites: db.prepare(`${SITE_LIST_SQL} WHERE s.status='approved' ORDER BY s.views DESC LIMIT 5`).all().map(mapSite)
  });
});

app.get('/api/admin/sites', auth(true), adminOnly, (req, res) => {
  const { status } = req.query;
  const rows = ['pending', 'approved', 'rejected'].includes(status)
    ? db.prepare(`${SITE_LIST_SQL} WHERE s.status = ? ORDER BY s.created_at DESC`).all(status)
    : db.prepare(`${SITE_LIST_SQL} ORDER BY s.created_at DESC`).all();
  res.json(rows.map(mapSite));
});

app.patch('/api/admin/sites/:id', auth(true), adminOnly, (req, res) => {
  const id = Number(req.params.id);
  const { status, featured } = req.body || {};
  if (!db.prepare('SELECT id FROM sites WHERE id = ?').get(id)) return res.status(404).json({ error: 'Heritage site not found.' });
  if (status) {
    if (!['pending', 'approved', 'rejected'].includes(status)) return res.status(400).json({ error: 'Invalid status.' });
    db.prepare("UPDATE sites SET status = ?, updated_at = datetime('now') WHERE id = ?").run(status, id);
  }
  if (featured !== undefined) db.prepare('UPDATE sites SET featured = ? WHERE id = ?').run(featured ? 1 : 0, id);
  res.json({ message: 'Updated.' });
});

app.get('/api/admin/users', auth(true), adminOnly, (_req, res) =>
  res.json(db.prepare(`
    SELECT u.id,u.name,u.email,u.role,u.created_at,
      (SELECT COUNT(*) FROM sites s WHERE s.submitted_by = u.id) AS submissions
    FROM users u ORDER BY u.created_at DESC`).all()));

app.patch('/api/admin/users/:id', auth(true), adminOnly, (req, res) => {
  const id = Number(req.params.id);
  const role = str(req.body?.role, 20);
  if (!['visitor', 'contributor', 'admin'].includes(role)) return res.status(400).json({ error: 'Invalid role.' });
  if (id === req.user.id) return res.status(400).json({ error: 'You cannot change your own role.' });
  db.prepare('UPDATE users SET role = ? WHERE id = ?').run(role, id);
  res.json({ message: 'Role updated.' });
});

/* ================================= UPLOADS ================================= */
app.post('/api/uploads', auth(true), upload.single('image'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No image received (max 5 MB, images only).' });
  res.status(201).json({ url: `/uploads/${req.file.filename}` });
});

/* ================================= ERRORS ================================== */
app.use('/api', (_req, res) => res.status(404).json({ error: 'Endpoint not found.' }));
app.use((err, _req, res, _next) => {
  console.error(err);
  if (err instanceof multer.MulterError) return res.status(400).json({ error: err.message });
  res.status(500).json({ error: 'Something went wrong on the server.' });
});

(async () => {
  try { // photos: wait up to 25 s on first run so the first page load already shows them
    const { fillImages } = require('./images');
    console.log('  … checking photos');
    await Promise.race([fillImages(db, { deadlineMs: 25000 }), new Promise((r) => setTimeout(r, 27000))]);
  } catch (err) { console.warn('  ! Photo fetch skipped:', err.message); }
  app.listen(PORT, () => console.log(`\n  ◈ Digital Heritage running → http://localhost:${PORT}\n`));
})();
