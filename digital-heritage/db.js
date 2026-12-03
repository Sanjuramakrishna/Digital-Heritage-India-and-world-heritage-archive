'use strict';
const path = require('path');
const fs = require('fs');
const { DatabaseSync } = require('node:sqlite'); // built into Node 22.5+, nothing to compile
const bcrypt = require('bcryptjs');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });
const DB_PATH = process.env.DB_PATH || path.join(DATA_DIR, 'heritage.db');

const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL');
db.exec('PRAGMA foreign_keys = ON');

/* --------------------------------- Schema --------------------------------- */
db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  name          TEXT NOT NULL,
  email         TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role          TEXT NOT NULL DEFAULT 'contributor' CHECK (role IN ('visitor','contributor','admin')),
  avatar        TEXT,
  bio           TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS categories (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  slug        TEXT NOT NULL UNIQUE,
  name        TEXT NOT NULL,
  icon        TEXT,
  description TEXT
);
CREATE TABLE IF NOT EXISTS sites (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  slug         TEXT NOT NULL UNIQUE,
  title        TEXT NOT NULL,
  summary      TEXT NOT NULL,
  description  TEXT NOT NULL,
  category_id  INTEGER NOT NULL REFERENCES categories(id),
  region       TEXT NOT NULL,
  country      TEXT,
  era          TEXT,
  year_built   TEXT,
  latitude     REAL,
  longitude    REAL,
  cover_image  TEXT,
  gallery      TEXT NOT NULL DEFAULT '[]',
  tags         TEXT NOT NULL DEFAULT '[]',
  status       TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  featured     INTEGER NOT NULL DEFAULT 0,
  views        INTEGER NOT NULL DEFAULT 0,
  submitted_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at   TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at   TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_sites_status ON sites(status);
CREATE INDEX IF NOT EXISTS idx_sites_cat    ON sites(category_id);
CREATE INDEX IF NOT EXISTS idx_sites_region ON sites(region);
CREATE TABLE IF NOT EXISTS events (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  title        TEXT NOT NULL,
  description  TEXT NOT NULL,
  site_id      INTEGER REFERENCES sites(id) ON DELETE SET NULL,
  location     TEXT,
  start_date   TEXT NOT NULL,
  end_date     TEXT,
  cover_image  TEXT,
  status       TEXT NOT NULL DEFAULT 'approved',
  submitted_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS comments (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  site_id    INTEGER NOT NULL REFERENCES sites(id) ON DELETE CASCADE,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body       TEXT NOT NULL,
  rating     INTEGER CHECK (rating BETWEEN 1 AND 5),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_comments_site ON comments(site_id);
CREATE TABLE IF NOT EXISTS bookmarks (
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  site_id    INTEGER NOT NULL REFERENCES sites(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, site_id)
);
`);

/* ------------------------------- Migrations ------------------------------- */
// Older databases were created before the `country` column existed.
if (!db.prepare("SELECT 1 FROM pragma_table_info('sites') WHERE name = 'country'").get()) {
  db.exec('ALTER TABLE sites ADD COLUMN country TEXT');
}
db.exec('CREATE INDEX IF NOT EXISTS idx_sites_country ON sites(country)');
db.exec('CREATE TABLE IF NOT EXISTS seed_flags (key TEXT PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT (datetime(\'now\')))');

/* ---------------------------------- Seed ---------------------------------- */
const dayOffset = (n) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
};

function seed() {
  if (db.prepare('SELECT COUNT(*) c FROM users').get().c > 0) return;

  const insertUser = db.prepare('INSERT INTO users (name,email,password_hash,role,bio) VALUES (?,?,?,?,?)');
  const users = [
    ['Asha Verma', 'admin@heritage.dev', 'Admin@123', 'admin', 'Lead curator at the Digital Heritage Foundation.'],
    ['Rahul Mehta', 'curator@heritage.dev', 'Curator@123', 'contributor', 'Field researcher focused on Deccan architecture and oral history.'],
    ['Priya Nair', 'visitor@heritage.dev', 'Visitor@123', 'visitor', 'Travel writer exploring living craft traditions.']
  ];
  for (const [name, email, pw, role, bio] of users) insertUser.run(name, email, bcrypt.hashSync(pw, 10), role, bio);
  const ADMIN = 1, CURATOR = 2, VISITOR = 3;

  const insertCat = db.prepare('INSERT INTO categories (slug,name,icon,description) VALUES (?,?,?,?)');
  [
    ['monuments', 'Monuments & Architecture', '🏛️', 'Structures of historic, architectural or archaeological significance.'],
    ['temples', 'Temples & Sacred Sites', '🛕', 'Places of worship and pilgrimage.'],
    ['forts', 'Forts & Palaces', '🏰', 'Royal residences, citadels and defensive architecture.'],
    ['museums', 'Museums & Archives', '🗃️', 'Collections, manuscripts and repositories of memory.'],
    ['festivals', 'Festivals & Fairs', '🎊', 'Seasonal celebrations, fairs and community gatherings.'],
    ['arts', 'Art Forms & Crafts', '🎭', 'Performance traditions, textiles, painting and handicrafts.'],
    ['traditions', 'Traditions & Rituals', '🪔', 'Living customs, oral histories and everyday heritage.'],
    ['cuisine', 'Cuisine & Culinary Heritage', '🍲', 'Regional foodways, recipes and culinary knowledge.']
  ].forEach((c) => insertCat.run(...c));

  const U = (id) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=1200&q=70`;
  // [title, summary, description, category, region, era, year, lat, lng, imageId, tags, featured, submittedBy]
  const sites = [
    ['Taj Mahal', 'A marble mausoleum on the Yamuna, built by Shah Jahan in memory of Mumtaz Mahal — the crowning jewel of Mughal architecture.',
      'Commissioned in 1632 by the fifth Mughal emperor Shah Jahan, the Taj Mahal is a mausoleum of white Makrana marble that took some twenty thousand artisans about twenty-two years to complete. Its central dome rises forty-nine metres, framed by four minarets and mirrored in a long reflecting pool.\n\nThe complex is an exercise in perfect symmetry, combining Persian, Timurid and Indian architectural vocabularies. Pietra dura inlay of semi-precious stones traces verses from the Qur’an across the gateway and the tomb chamber.\n\nA UNESCO World Heritage Site since 1983, the Taj remains an enduring symbol of love and the height of Mughal craftsmanship.',
      'monuments', 'Agra, Uttar Pradesh', 'Mughal', '1632 CE', 27.1751, 78.0421, '1564507592333-c60657eea523', ['UNESCO', 'Mughal', 'Marble', 'Mausoleum'], 1, ADMIN],
    ['Hampi — Vijayanagara', 'The ruined capital of the Vijayanagara Empire, scattered across a boulder-strewn landscape of temples, bazaars and aqueducts.',
      'Hampi was the capital of the Vijayanagara Empire between the 14th and 16th centuries, and at its height was among the richest cities in the world. Travellers described markets trading diamonds by the basketful and temples plated in gold.\n\nThe site spreads over twenty-six square kilometres: the Virupaksha temple still in worship, the stone chariot of Vittala, the stepped tank, and a network of canals and aqueducts that fed the city.\n\nAfter the sack of 1565 the city was abandoned, leaving a surreal landscape of granite boulders and mandapas that is now a UNESCO World Heritage Site.',
      'monuments', 'Hampi, Karnataka', 'Vijayanagara', '14th–16th century', 15.3350, 76.4600, '1524230507876-f6b5b0e0b1a5', ['UNESCO', 'Empire', 'Ruins', 'Granite'], 1, CURATOR],
    ['Sun Temple, Konark', 'A monumental stone chariot dedicated to Surya, carved with wheels, horses and thousands of figures.',
      'Built around 1250 CE by King Narasimhadeva I of the Eastern Ganga dynasty, the Konark Sun Temple is conceived as a colossal chariot for the sun god, with twenty-four carved stone wheels and seven horses.\n\nThe main sanctum once rose over sixty metres before collapsing; what survives is the audience hall whose roof is still intact. Its surfaces carry some of the finest narrative sculpture in India.\n\nDesignated a UNESCO World Heritage Site in 1984, it is the setting for the annual Konark Dance Festival.',
      'temples', 'Konark, Odisha', 'Eastern Ganga', '1250 CE', 19.8876, 86.0945, '1600100397608-f010d0a1f0f0', ['UNESCO', 'Surya', 'Stone Chariot', 'Kalinga'], 1, CURATOR],
    ['Hawa Mahal', 'The “Palace of Winds” — a pink sandstone screen of 953 latticed windows built for royal women to watch the street below.',
      'Designed by Lal Chand Ustad in 1799 for Maharaja Sawai Pratap Singh, the Hawa Mahal forms the ornate rear façade of the Jaipur City Palace. Its honeycomb of 953 small jharokhas allowed royal women to observe processions in the bazaar without being seen.\n\nThe five-storey structure is only as thick as a corridor at its narrowest, and the lattice creates a natural cooling effect that keeps the interior pleasant even in summer.\n\nIts pink sandstone facade has become the signature image of the “Pink City”.',
      'forts', 'Jaipur, Rajasthan', 'Rajput', '1799 CE', 26.9239, 75.8267, '1599661046289-e31897846e41', ['Rajput', 'Pink City', 'Lattice', 'Palace'], 1, ADMIN],
    ['Meenakshi Amman Temple', 'A vast Dravidian temple complex in Madurai with fourteen gopurams covered in thousands of painted sculptures.',
      'The Meenakshi Sundareswarar Temple is the heart of Madurai, dedicated to the goddess Meenakshi and her consort Sundareswarar. Its present form largely dates from the Nayak period (16th–17th centuries), built over an earlier Pandya foundation.\n\nFourteen gopurams tower over the complex, the tallest rising nearly fifty-two metres. The thousand-pillar hall, the golden lotus tank and the Hall of Musical Pillars are among its celebrated features.\n\nDaily ritual and the annual Chithirai festival draw hundreds of thousands of pilgrims, making it a living institution rather than a monument.',
      'temples', 'Madurai, Tamil Nadu', 'Pandya & Nayak', '6th–17th century', 9.9195, 78.1193, '1582510003544-4d00b7f74220', ['Dravidian', 'Gopuram', 'Living Temple', 'Pilgrimage'], 0, CURATOR],
    ['Ajanta Caves', 'Thirty rock-cut Buddhist caves containing the oldest surviving murals of Indian classical painting.',
      'Carved into a horseshoe-shaped basalt scarp above the Waghora river, the Ajanta caves were excavated in two phases — around the 2nd century BCE under the Satavahanas, and a richer phase in the 5th century CE under the Vakatakas.\n\nFive are prayer halls and twenty-five are monasteries. Their walls carry frescoes of extraordinary sophistication, including the Bodhisattva Padmapani and the Jataka tales.\n\nRediscovered in 1819, the caves are a UNESCO World Heritage Site and the wellspring of Indian mural tradition.',
      'monuments', 'Aurangabad, Maharashtra', 'Satavahana & Vakataka', '2nd century BCE – 5th century CE', 20.5534, 75.7005, '1602334059139-3b1e5f0a0f5a', ['UNESCO', 'Buddhist', 'Murals', 'Rock-cut'], 0, ADMIN],
    ['Brihadeeswarar Temple, Thanjavur', 'A Chola masterpiece of 1010 CE whose granite tower was the tallest structure in the world for centuries.',
      'Completed in 1010 CE by Rajaraja Chola I, the Brihadeeswarar Temple at Thanjavur is the first of the three Great Living Chola Temples. Its vimana rises sixty-six metres and is crowned by a single granite capstone estimated to weigh eighty tonnes.\n\nThe temple is built entirely of granite brought from quarries far away — an engineering feat unmatched in its time. Its walls carry Chola frescoes and inscriptions recording endowments.\n\nStill an active place of worship after a thousand years, it is a UNESCO World Heritage Site.',
      'temples', 'Thanjavur, Tamil Nadu', 'Chola', '1010 CE', 10.7828, 79.1318, '1524492412937-b28074a5d7da', ['UNESCO', 'Chola', 'Granite', 'Living Temple'], 0, CURATOR],
    ['Great Stupa at Sanchi', 'The oldest surviving Buddhist sanctuary in India, founded by Ashoka in the 3rd century BCE.',
      'The Great Stupa at Sanchi was raised by Emperor Ashoka in the 3rd century BCE and later enlarged to its present hemispherical form, forty-six metres in diameter. It is surrounded by a stone railing and four elaborately carved gateways.\n\nThose gateways, carved in the 1st century BCE, are among the earliest narrative sculptures in India, depicting the life of the Buddha through footprints, wheels, trees and stupas.\n\nInscribed as a UNESCO World Heritage Site in 1989.',
      'monuments', 'Sanchi, Madhya Pradesh', 'Maurya & Shunga', '3rd century BCE', 23.4795, 77.7398, '1587474260584-136574528ed5', ['UNESCO', 'Buddhist', 'Ashoka', 'Stupa'], 0, ADMIN],
    ['Kathakali', 'Kerala’s temple dance-drama of towering headdresses, painted faces and thunderous percussion.',
      'Kathakali emerged in Kerala around the 17th century from ritual and martial performance traditions, and crystallised into a highly codified dance-drama performed in temple compounds through the night.\n\nPerformers wear enormous crowns and elaborately painted faces colour-coded by character — green for noble heroes, red-streaked for the fierce, white for the divine — and communicate through hand gestures (mudras) and eye movements.\n\nStories are drawn from the Mahabharata, Ramayana and Puranas, accompanied by chenda drums and cymbals.',
      'arts', 'Kerala', 'Early modern Kerala', '17th century', 10.5276, 76.2144, '1609137144813-7d9921338f24', ['Performance', 'Dance-Drama', 'Makeup', 'Temple Art'], 1, VISITOR],
    ['Pattachitra', 'Odisha’s cloth-based scroll painting tradition, practised for centuries in and around Puri.',
      'Pattachitra is one of the oldest surviving pictorial traditions of eastern India. The name derives from patta (cloth) and chitra (picture).\n\nArtists prepare a cloth canvas with tamarind seed paste and chalk, then paint with natural pigments — hingula for red, haritala for yellow, lamp black for outlines — using fine brushes.\n\nOriginally created as devotional offerings, Pattachitra now encompasses scroll narratives of Jagannath, folk tales and modern subjects.',
      'arts', 'Puri, Odisha', 'Classical Odia', '12th century onward', 20.2644, 85.8373, '1599824674758-7aeb1b1a04d1', ['Painting', 'Scroll', 'Natural Pigments', 'Craft'], 0, VISITOR],
    ['Onam', 'Kerala’s harvest festival welcoming the mythical king Mahabali, marked by flower carpets, feasts and boat races.',
      'Onam is Kerala’s largest festival, celebrated over ten days in the Malayalam month of Chingam. It commemorates the homecoming of King Mahabali, whose reign is remembered as a golden age of equality and prosperity.\n\nHouseholds lay pookalam — intricate carpets of fresh flowers — each morning. The celebration culminates in Thiruvonam with an elaborate sadya of twenty-six or more dishes served on a banana leaf.\n\nVallam kali (snake boat races) and Pulikali tiger dances make Onam a shared cultural inheritance.',
      'festivals', 'Kerala', 'Keralan tradition', 'Ancient', 9.9312, 76.2673, '1602216056096-3b40cc0c9944', ['Harvest', 'Sadya', 'Pookalam', 'Boat Race'], 1, VISITOR],
    ['Hornbill Festival', 'Nagaland’s “Festival of Festivals”, where all major Naga tribes gather at Kisama each December.',
      'Launched in 2000 to revive and showcase Naga cultural heritage, the Hornbill Festival is held each year from 1–10 December at the Kisama Heritage Village near Kohima.\n\nAll the major Naga tribes build traditional morungs (communal houses) and present dance, music, log-drum performances, wrestling and crafts.\n\nNamed after the Indian hornbill, a bird central to Naga folklore, it has become a model for cultural tourism that reinforces indigenous identity.',
      'festivals', 'Kisama, Nagaland', 'Naga tradition', '2000 (revival)', 25.6000, 94.1000, '1609766857041-ed402ea8069a', ['Tribal', 'Music', 'Crafts', 'December'], 0, CURATOR],
    ['Chettinad Cuisine', 'The fiery, pepper-forward culinary tradition of the Chettiar merchant mansions of Tamil Nadu.',
      'Chettinad cuisine originates in the arid Sivaganga–Pudukkottai region, home to the Nattukottai Chettiar banking community whose wealth built the region’s famous mansions.\n\nThe cuisine is built on a freshly roasted, hand-pounded masala of star anise, black pepper, fennel, cinnamon, cloves and stone flower. Signature dishes include Chettinad chicken and kavuni arisi.\n\nIts elaborate serving customs and brass vessels are as much heritage as the recipes themselves.',
      'cuisine', 'Karaikudi, Tamil Nadu', 'Chettiar', '19th century', 10.0700, 78.7800, '1585937421612-70a008356fbe', ['Food', 'Masala', 'Mansions', 'Hospitality'], 0, VISITOR],
    ['The Ghats of Varanasi', 'Eighty-eight stone steps along the Ganges where life, ritual and death have met for three thousand years.',
      'Varanasi (Kashi) is among the oldest continuously inhabited cities on earth, and its ghats — the stepped embankments along the Ganges — form the stage of its public life.\n\nDashashwamedh, Assi and Manikarnika are the best known. At dawn, bathers and priests perform rituals; at dusk, the Ganga Aarti is performed and lamps are floated on the river.\n\nThe ghats embody a civilisation’s relationship with a river: sacred, practical, and inseparable from daily existence.',
      'traditions', 'Varanasi, Uttar Pradesh', 'Kashi tradition', 'Ancient', 25.3176, 82.9739, '1561361513-2d000a50f0dc', ['Ganges', 'Aarti', 'Pilgrimage', 'Living Heritage'], 1, ADMIN],
    ['Ajrakh Block Printing of Kutch', 'A resist-dye and block-printing tradition carried from the Indus Valley to the workshops of Kutch.',
      'Ajrakh is a complex resist-printing and dyeing tradition practised for centuries in Sindh and Kutch, with motifs that echo the seals of the Indus Valley Civilisation.\n\nCloth is repeatedly printed with carved wooden blocks, dyed in indigo and madder, washed in the river and sun-dried — a cycle repeated many times. Natural dyes give Ajrakh its deep crimson and indigo.\n\nAfter the 2001 Bhuj earthquake, artisan clusters at Ajrakhpur rebuilt and the craft has gained recognition as a model of sustainable natural-dye textiles.',
      'arts', 'Kutch, Gujarat', 'Sindhi–Kutchi', 'Medieval', 23.7337, 69.8597, '1600166898405-da9535204843', ['Textile', 'Block Print', 'Natural Dye', 'Craft'], 0, CURATOR],
    ['Dholavira', 'A Harappan city on an island in the Rann of Kutch, with the world’s earliest known signboard and sophisticated water reservoirs.',
      'Dholavira is one of the five largest known Harappan cities, occupied from roughly 3000 BCE to 1500 BCE on Khadir island. It is remarkable for its division into citadel, middle town and lower town, and for its system of sixteen rock-cut reservoirs that harvested rare desert rains.\n\nThe site yielded the “Dholavira Signboard”, ten large Indus characters inlaid in gypsum — among the earliest known examples of monumental signage anywhere.\n\nInscribed as a UNESCO World Heritage Site in 2021.',
      'monuments', 'Khadir Bet, Gujarat', 'Indus Valley', '3000 BCE', 23.8867, 70.2125, '1596728325488-58c87691e9af', ['UNESCO', 'Harappan', 'Archaeology', 'Water Systems'], 0, ADMIN]
  ];

  const insertSite = db.prepare(`
    INSERT INTO sites (slug,title,summary,description,category_id,region,era,year_built,latitude,longitude,
      cover_image,gallery,tags,status,featured,submitted_by,views)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  const slugify = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
  const catId = (slug) => db.prepare('SELECT id FROM categories WHERE slug=?').get(slug).id;

  sites.forEach((s, i) => {
    const cover = U(s[9]);
    insertSite.run(slugify(s[0]), s[0], s[1], s[2], catId(s[3]), s[4], s[5], s[6], s[7], s[8],
      cover, JSON.stringify([cover]), JSON.stringify(s[10]), 'approved', s[11], s[12], 120 + ((i * 137) % 900));
  });

  const insertEvent = db.prepare(
    'INSERT INTO events (title,description,site_id,location,start_date,end_date,cover_image,submitted_by) VALUES (?,?,?,?,?,?,?,?)');
  [
    ['Konark Dance Festival', 'Classical Odissi, Bharatanatyam and Kathak performances staged against the illuminated Sun Temple.', 3, 'Konark, Odisha', dayOffset(21), dayOffset(24), U('1600100397608-f010d0a1f0f0')],
    ['Hornbill Festival', 'Ten days of Naga tribal dance, music, crafts and cuisine at Kisama Heritage Village.', 12, 'Kisama, Nagaland', dayOffset(45), dayOffset(54), U('1609766857041-ed402ea8069a')],
    ['Chithirai Festival', 'The celestial wedding of Meenakshi and Sundareswarar, with processions through Madurai.', 5, 'Madurai, Tamil Nadu', dayOffset(70), dayOffset(85), U('1582510003544-4d00b7f74220')],
    ['Onam Celebrations', 'Pookalam competitions, the grand sadya, and snake-boat races across Kerala.', 11, 'Kerala', dayOffset(30), dayOffset(40), U('1602216056096-3b40cc0c9944')],
    ['Dev Deepawali, Varanasi', 'A million earthen lamps light the ghats on Kartik Purnima, honouring the Ganges.', 14, 'Varanasi, Uttar Pradesh', dayOffset(60), dayOffset(62), U('1561361513-2d000a50f0dc')],
    ['Kutch Ajrakh Craft Residency', 'A five-day workshop with master Ajrakh printers in Ajrakhpur village.', 15, 'Ajrakhpur, Kutch', dayOffset(14), dayOffset(19), U('1600166898405-da9535204843')]
  ].forEach((e) => insertEvent.run(...e, ADMIN));

  const insertComment = db.prepare('INSERT INTO comments (site_id,user_id,body,rating) VALUES (?,?,?,?)');
  [
    [1, 3, 'Visited at sunrise — the marble genuinely changes colour. The inlay work up close is unbelievable.', 5],
    [1, 2, 'A conservation masterpiece. Note the slight asymmetry of the minarets — a deliberate design choice.', 5],
    [2, 3, 'Hampi needs at least three days. Matanga Hill at sunset is unforgettable.', 5],
    [9, 3, 'Saw an all-night Kathakali performance. The eye exercises alone take years to master.', 5],
    [11, 2, 'The sadya is an experience in itself — 26 dishes, served in a precise order on a banana leaf.', 4],
    [5, 3, 'The Hall of Musical Pillars actually produces tones when struck. Extraordinary.', 5]
  ].forEach((c) => insertComment.run(...c));

  const insertBookmark = db.prepare('INSERT OR IGNORE INTO bookmarks (user_id,site_id) VALUES (?,?)');
  [[3, 1], [3, 2], [3, 12], [2, 3], [2, 15]].forEach((b) => insertBookmark.run(...b));

  console.log('✓ Database seeded: %d sites, 6 events, %d users', sites.length, users.length);
}

seed();

/* ------------------- Country backfill + world heritage seed ------------------- */
const slugifyAny = (t) => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
const INDIA_SLUGS = ['taj-mahal', 'hampi-vijayanagara', 'sun-temple-konark', 'hawa-mahal', 'meenakshi-amman-temple',
  'ajanta-caves', 'brihadeeswarar-temple-thanjavur', 'great-stupa-at-sanchi', 'kathakali', 'pattachitra', 'onam',
  'hornbill-festival', 'chettinad-cuisine', 'the-ghats-of-varanasi', 'ajrakh-block-printing-of-kutch', 'dholavira'];
{
  const setIndia = db.prepare("UPDATE sites SET country = 'India' WHERE country IS NULL AND slug = ?");
  INDIA_SLUGS.forEach((slug) => setIndia.run(slug));
  // Anything else without a country (e.g. earlier user submissions): use the last part of "City, Country".
  const pending = db.prepare("SELECT id, region FROM sites WHERE country IS NULL OR country = ''").all();
  const setCountry = db.prepare('UPDATE sites SET country = ? WHERE id = ?');
  pending.forEach((r) => setCountry.run(r.region.split(',').pop().trim(), r.id));
}

function seedWorld() {
  const FLAG = 'world-sites-v1';
  if (db.prepare('SELECT 1 FROM seed_flags WHERE key = ?').get(FLAG)) return;
  const world = require('./world-sites');
  const admin = db.prepare("SELECT id FROM users WHERE role = 'admin' ORDER BY id LIMIT 1").get();
  const catIds = Object.fromEntries(db.prepare('SELECT slug, id FROM categories').all().map((c) => [c.slug, c.id]));
  const exists = db.prepare('SELECT 1 FROM sites WHERE slug = ?');
  const insert = db.prepare(`
    INSERT INTO sites (slug,title,summary,description,category_id,region,country,era,year_built,latitude,longitude,
      cover_image,gallery,tags,status,featured,submitted_by,views)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,NULL,'[]',?,'approved',?,?,?)`);
  let added = 0;
  db.exec('BEGIN');
  try {
    world.forEach((w, i) => {
      const [title, summary, description, cat, region, country, era, year, lat, lng, tags, featured] = w;
      const slug = slugifyAny(title);
      if (exists.get(slug) || !catIds[cat]) return;
      insert.run(slug, title, summary, description, catIds[cat], region, country, era, year, lat, lng,
        JSON.stringify(tags), featured ? 1 : 0, admin ? admin.id : null, 80 + ((i * 97) % 700));
      added++;
    });
    db.prepare('INSERT INTO seed_flags (key) VALUES (?)').run(FLAG);
    db.exec('COMMIT');
  } catch (err) { db.exec('ROLLBACK'); throw err; }
  console.log('✓ World heritage added: %d new records', added);
}
seedWorld();

module.exports = db;
