# Digital Heritage — Preserving Our Culture, Connecting Generations

Full-stack web app: Node.js + Express + SQLite (built-in node:sqlite) backend, vanilla-JS single-page frontend (no build step).

## Run it (Node 22.5 or newer required)

```bash
cd digital-heritage
npm install
npm start
# open http://localhost:3000
```

Dev mode with auto-restart: `npm run dev`

Optional env vars: `PORT=8080`, `JWT_SECRET=<random string>`, `DATA_DIR=/path/for/db`

The database (`data/heritage.db`) and JWT secret are created and seeded automatically on first run.

## Demo logins

| Role        | Email                  | Password     |
|-------------|------------------------|--------------|
| Admin       | admin@heritage.dev     | Admin@123    |
| Contributor | curator@heritage.dev   | Curator@123  |
| Visitor     | visitor@heritage.dev   | Visitor@123  |

## Features
- Register / login (JWT, bcrypt), 3 roles: visitor, contributor, admin
- Heritage records: create, edit, delete, search, filter by category/country/era, sort, paginate
- **135 records out of the box**: the original 16 Indian sites plus 119 world heritage sites across Africa, the Middle East, Europe, Asia, the Americas and Oceania (monuments, temples, forts, museums, festivals, arts, traditions and cuisine)
- Detail page with gallery, Leaflet map, related sites, star-rated comments, bookmarks
- Cultural events calendar (upcoming / past)
- Contribution flow: submissions go to a moderation queue, admin approves or rejects
- Admin dashboard: stats, moderation, featured toggle, user roles
- Image upload (5 MB, images only), dark mode, responsive layout

## Structure
```
digital-heritage/
├── package.json
├── server.js        REST API, auth, uploads
├── db.js            schema, migrations + seed data
├── world-sites.js   world heritage dataset (added on first start)
└── public/
    ├── index.html
    ├── css/styles.css
    └── js/{api.js, ui.js, app.js}
```

## Adding more world records
Append rows to `world-sites.js` and bump the flag name (`world-sites-v1` to `world-sites-v2`) in `seedWorld()` in `db.js`. On the next start only records whose slug does not exist yet are inserted, so existing data and user edits are untouched. Records can also be added from the app via *Contribute*.

## Upgrading an existing database
Nothing to do. On start the app adds the new `country` column, fills it for existing records and adds the world records once. Deleted world records are not re-added.

## Order of records
The default order is **India first, then the rest of the world** (Africa, Middle East, Europe, Asia, Americas, Oceania). Other sort options remain on the Explore page.

## Notes
- **Photos:** on start-up the app downloads the image links for every record from Wikipedia / Wikimedia Commons (internet needed, first run takes about 10-25 s). They are saved in the database, so later starts are instant. Offline? It skips quietly and retries next start; or run `npm run images` any time. Photos belong to their Wikimedia Commons authors under their own licences (see each article on Wikipedia); replace any photo via *Edit record*.
- Photos load from Unsplash and maps from OpenStreetMap, so an internet connection is needed for them. Missing images fall back to a generated placeholder.
- Hash routing: pages look like http://localhost:3000/#/explore
