/* ================================================================
   Digital Heritage — single-page app (hash router, no build step)
   ================================================================ */
const state = { user: null, meta: null, theme: localStorage.getItem('dh.theme') || 'light' };
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = UI.esc;
const go = (hash) => { location.hash = hash; };

async function bootstrap() {
  document.documentElement.dataset.theme = state.theme;
  if (API.token) {
    try { state.user = (await API.get('/auth/me')).user; } catch { API.setToken(null); }
  }
  try { state.meta = await API.get('/meta'); }
  catch { state.meta = { categories: [], regions: [], eras: [], stats: {} }; }
  renderFooter();
  window.addEventListener('hashchange', render);
  await render();
}

/* --------------------------------- Router --------------------------------- */
const routes = [
  [/^\/$/, HomeView],
  [/^\/explore$/, ExploreView],
  [/^\/site\/([^/]+)$/, SiteView],
  [/^\/events$/, EventsView],
  [/^\/map$/, MapView],
  [/^\/login$/, LoginView],
  [/^\/register$/, RegisterView],
  [/^\/submit$/, SubmitView],
  [/^\/edit\/(\d+)$/, SubmitView],
  [/^\/dashboard$/, DashboardView],
  [/^\/admin$/, AdminView],
  [/^\/about$/, AboutView]
];

function parseHash() {
  const raw = location.hash.replace(/^#/, '') || '/';
  const [path, qs] = raw.split('?');
  return { path, query: new URLSearchParams(qs || '') };
}

let renderToken = 0;
async function render() {
  const token = ++renderToken;
  const { path, query } = parseHash();
  const main = $('#main');
  main.innerHTML = `<div class="container" style="padding-block:3rem">${UI.spinner}</div>`;
  renderHeader();
  try {
    for (const [re, view] of routes) {
      const m = path.match(re);
      if (m) {
        await view(main, query, ...m.slice(1).map(decodeURIComponent));
        if (token === renderToken) window.scrollTo(0, 0);
        return;
      }
    }
    main.innerHTML = `<div class="container section">${emptyState('🔍', 'Page not found', 'The page you are looking for does not exist.', '#/', 'Back to home')}</div>`;
  } catch (err) {
    if (token === renderToken)
      main.innerHTML = `<div class="container section">${emptyState('⚠️', 'Something went wrong', err.message, '#/', 'Return home')}</div>`;
  }
}

/* --------------------------------- Chrome --------------------------------- */
function renderHeader() {
  const { path } = parseHash();
  const isActive = (p) => (p === '/' ? path === '/' : path.startsWith(p));
  const links = [['/', 'Home'], ['/explore', 'Explore'], ['/map', 'Map'], ['/events', 'Events'], ['/about', 'About']];
  const userArea = state.user
    ? `<div class="header-actions">
         <a class="icon-btn" href="#/dashboard" title="Dashboard" aria-label="Dashboard">👤</a>
         ${state.user.role === 'admin' ? '<a class="icon-btn" href="#/admin" title="Admin" aria-label="Admin">⚙️</a>' : ''}
         <button class="icon-btn" id="logout-btn" title="Sign out" aria-label="Sign out">⏻</button>
       </div>`
    : `<div class="header-actions">
         <a class="btn btn-ghost btn-sm" href="#/login">Sign in</a>
         <a class="btn btn-primary btn-sm" href="#/register">Join</a>
       </div>`;

  $('#site-header').innerHTML = `
    <div class="header-inner">
      <a class="brand" href="#/"><span class="brand-mark">◈</span><span>Digital Heritage<small>Preserve · Connect</small></span></a>
      <nav class="nav" id="nav">
        ${links.map(([href, label]) => `<a href="#${href}" class="${isActive(href) ? 'active' : ''}">${label}</a>`).join('')}
      </nav>
      ${userArea}
      <button class="icon-btn menu-toggle" id="menu-toggle" aria-label="Toggle menu" aria-expanded="false">☰</button>
      <button class="icon-btn" id="theme-toggle" title="Toggle theme" aria-label="Toggle theme">${state.theme === 'dark' ? '☀️' : '🌙'}</button>
    </div>`;

  $('#menu-toggle')?.addEventListener('click', (e) => {
    const open = $('#nav').classList.toggle('open');
    e.currentTarget.setAttribute('aria-expanded', String(open));
  });
  $('#theme-toggle')?.addEventListener('click', () => {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    localStorage.setItem('dh.theme', state.theme);
    document.documentElement.dataset.theme = state.theme;
    renderHeader();
  });
  $('#logout-btn')?.addEventListener('click', async () => {
    const ok = await UI.confirm({ title: 'Sign out?', message: 'You can sign back in at any time.', confirmLabel: 'Sign out' });
    if (!ok) return;
    API.setToken(null); state.user = null;
    UI.toast('Signed out.', 'success');
    if (location.hash === '#/' || location.hash === '') render(); else go('/');
  });
}

function renderFooter() {
  $('#site-footer').innerHTML = `
    <div class="footer-inner">
      <div>
        <a class="brand" href="#/" style="margin-bottom:.9rem"><span class="brand-mark">◈</span><span>Digital Heritage</span></a>
        <p>An open, community-curated archive documenting the monuments, festivals, crafts and living traditions that shape our shared cultural memory.</p>
      </div>
      <div><h4>Explore</h4><ul>
        <li><a href="#/explore">All heritage sites</a></li>
        <li><a href="#/map">Interactive map</a></li>
        <li><a href="#/events">Cultural events</a></li>
        <li><a href="#/explore?sort=popular">Most viewed</a></li></ul></div>
      <div><h4>Contribute</h4><ul>
        <li><a href="#/submit">Submit a site</a></li>
        <li><a href="#/register">Create an account</a></li>
        <li><a href="#/about">About the project</a></li></ul></div>
    </div>
    <div class="footer-bottom">© ${new Date().getFullYear()} Digital Heritage · Preserving Our Culture, Connecting Generations</div>`;
}

/* --------------------------------- Helpers -------------------------------- */
const emptyState = (icon, title, msg, href, label) => `
  <div class="empty"><div class="ico">${icon}</div><h3>${esc(title)}</h3><p>${esc(msg)}</p>
  ${href ? `<a class="btn btn-primary" href="${href}">${esc(label)}</a>` : ''}</div>`;

const siteCard = (s) => `
  <article class="card">
    <a href="#/site/${esc(s.slug)}" class="card-media" aria-label="${esc(s.title)}">
      ${UI.img(s.cover_image, s.title, '', s.title)}
      ${s.featured ? '<span class="pill pill-gold">Featured</span>' : ''}
    </a>
    <div class="card-body">
      <span class="card-cat">${esc(s.category_icon || '')} ${esc(s.category)}</span>
      <h3><a href="#/site/${esc(s.slug)}">${esc(s.title)}</a></h3>
      <p>${esc(s.summary)}</p>
      <div class="card-foot"><span class="loc">📍 ${esc(s.region)}</span><span>👁 ${s.views}</span></div>
    </div>
  </article>`;

const bindTabs = (panels) => $$('.tab').forEach(tab => tab.addEventListener('click', () => {
  $$('.tab').forEach(t => t.classList.remove('active'));
  tab.classList.add('active');
  panels.forEach(p => { $(`#panel-${p}`).hidden = p !== tab.dataset.tab; });
}));

/* ================================== HOME ================================== */
async function HomeView(main) {
  const meta = state.meta;
  const [featured, recent, events] = await Promise.all([
    API.get('/sites?featured=1&limit=3'), API.get('/sites?sort=curated&limit=6'), API.get('/events')
  ]);
  const upcoming = events.filter(e => e.upcoming).slice(0, 3);
  const stats = meta.stats || {};

  main.innerHTML = `
    <section class="hero"><div class="hero-inner">
      <span class="eyebrow">◈ Digital Heritage Archive</span>
      <h1>Preserving our culture,<br><em>connecting generations.</em></h1>
      <p class="lede">Discover monuments, temples, festivals, crafts and living traditions — and help document the heritage around you before it fades from memory.</p>
      <form class="hero-search" id="hero-search" role="search">
        <input type="text" name="q" placeholder="Search monuments, festivals, crafts, regions…" aria-label="Search heritage sites" />
        <button class="btn btn-primary" type="submit">Explore</button>
      </form>
      <div class="hero-stats">
        <div class="stat"><strong>${stats.sites ?? 0}</strong><span>Heritage Sites</span></div>
        <div class="stat"><strong>${stats.categories ?? 0}</strong><span>Categories</span></div>
        <div class="stat"><strong>${stats.events ?? 0}</strong><span>Cultural Events</span></div>
        <div class="stat"><strong>${stats.contributors ?? 0}</strong><span>Contributors</span></div>
      </div>
    </div></section>

    <section class="section"><div class="container">
      <div class="section-head"><div><span class="eyebrow-sm">Curated</span><h2>Featured heritage</h2>
        <p>Landmarks and traditions selected by our curators for their outstanding cultural significance.</p></div>
        <a class="btn btn-ghost" href="#/explore">View all →</a></div>
      <div class="grid">${featured.items.map(siteCard).join('')}</div>
    </div></section>

    <section class="section" style="background:var(--bg-alt)"><div class="container">
      <div class="section-head"><div><span class="eyebrow-sm">Browse</span><h2>Explore by category</h2>
        <p>From rock-cut temples to regional cuisines — heritage takes many forms.</p></div></div>
      <div class="cat-grid">
        ${meta.categories.map(c => `<a class="cat-tile" href="#/explore?category=${esc(c.slug)}">
          <span class="ico">${esc(c.icon)}</span><strong>${esc(c.name)}</strong>
          <span>${c.site_count} ${c.site_count === 1 ? 'entry' : 'entries'}</span></a>`).join('')}
      </div>
    </div></section>

    <section class="section"><div class="container">
      <div class="section-head"><div><span class="eyebrow-sm">Recently added</span><h2>New in the archive</h2>
        <p>The latest heritage records contributed by our community.</p></div>
        <a class="btn btn-ghost" href="#/explore">Browse →</a></div>
      <div class="grid">${recent.items.map(siteCard).join('')}</div>
    </div></section>

    <section class="section" style="background:var(--bg-alt)"><div class="container">
      <div class="section-head"><div><span class="eyebrow-sm">Calendar</span><h2>Upcoming cultural events</h2>
        <p>Festivals, fairs and performances happening around the world.</p></div>
        <a class="btn btn-ghost" href="#/events">Full calendar →</a></div>
      <div class="event-list">${upcoming.length ? upcoming.map(eventCard).join('') : emptyState('📅', 'No upcoming events', 'Check back soon for new cultural events.', '#/events', 'View all events')}</div>
    </div></section>

    <section class="section"><div class="container">
      <div class="form-card" style="text-align:center;max-width:760px;margin-inline:auto">
        <span class="eyebrow-sm">Get involved</span>
        <h2 style="margin-bottom:.75rem">Heritage survives when it is shared</h2>
        <p style="color:var(--muted);margin-bottom:1.75rem;max-width:52ch;margin-inline:auto">Know a forgotten stepwell, a grandmother's recipe, or a local festival that deserves to be remembered? Contribute it to the archive — every submission is reviewed by our curators.</p>
        <div style="display:flex;gap:.75rem;justify-content:center;flex-wrap:wrap">
          <a class="btn btn-primary" href="#/submit">Contribute a record</a>
          <a class="btn btn-ghost" href="#/explore">Explore the archive</a>
        </div>
      </div>
    </div></section>`;

  $('#hero-search').addEventListener('submit', (e) => {
    e.preventDefault();
    const q = e.target.q.value.trim();
    go(`/explore${q ? `?q=${encodeURIComponent(q)}` : ''}`);
  });
}

/* ================================= EXPLORE ================================ */
async function ExploreView(main, query) {
  const meta = state.meta;
  const filters = {
    q: query.get('q') || '', category: query.get('category') || '', country: query.get('country') || '',
    era: query.get('era') || '', sort: query.get('sort') || 'curated', page: parseInt(query.get('page') || '1', 10) || 1
  };
  const qs = new URLSearchParams();
  Object.entries(filters).forEach(([k, v]) => { if (v) qs.set(k, v); });
  const data = await API.get(`/sites?${qs}`);

  const setParam = (k, v) => {
    const p = new URLSearchParams();
    const next = { ...filters, [k]: v, page: k === 'page' ? v : 1 };
    Object.entries(next).forEach(([key, val]) => { if (val && !(key === 'page' && val === 1)) p.set(key, val); });
    go(`/explore${p.toString() ? '?' + p : ''}`);
  };

  main.innerHTML = `
    <div class="container section">
      <div class="section-head"><div><span class="eyebrow-sm">Archive</span><h2>Explore heritage</h2>
        <p>${data.total} record${data.total === 1 ? '' : 's'} found${filters.q ? ` for “${esc(filters.q)}”` : ''}.</p></div></div>
      <div class="explore-layout">
        <aside class="filters" aria-label="Filters">
          <div class="filter-group"><label for="f-q">Search</label>
            <input type="text" id="f-q" value="${esc(filters.q)}" placeholder="Keyword…" /></div>
          <div class="filter-group"><span class="filter-label">Category</span>
            <div class="chips" id="f-cat">
              <button class="chip ${!filters.category ? 'active' : ''}" data-val="">All</button>
              ${meta.categories.map(c => `<button class="chip ${filters.category === c.slug ? 'active' : ''}" data-val="${esc(c.slug)}">${esc(c.icon)} ${esc(c.name.split(' ')[0])}</button>`).join('')}
            </div></div>
          <div class="filter-group"><label for="f-country">Country</label>
            <select id="f-country"><option value="">All countries</option>
              ${(meta.countries || []).map(r => `<option value="${esc(r)}" ${filters.country === r ? 'selected' : ''}>${esc(r)}</option>`).join('')}
            </select></div>
          <div class="filter-group"><label for="f-era">Era / Period</label>
            <select id="f-era"><option value="">All periods</option>
              ${meta.eras.map(r => `<option value="${esc(r)}" ${filters.era === r ? 'selected' : ''}>${esc(r)}</option>`).join('')}
            </select></div>
          <button class="btn btn-ghost btn-sm btn-block" id="f-reset">Reset filters</button>
        </aside>
        <div>
          <div class="results-bar"><span class="count">Showing ${data.items.length} of ${data.total}</span>
            <select id="f-sort" style="width:auto">
              <option value="curated" ${filters.sort === 'curated' ? 'selected' : ''}>India first, then world</option>
              <option value="recent" ${filters.sort === 'recent' ? 'selected' : ''}>Newest first</option>
              <option value="popular" ${filters.sort === 'popular' ? 'selected' : ''}>Most viewed</option>
              <option value="az" ${filters.sort === 'az' ? 'selected' : ''}>A → Z</option>
              <option value="oldest" ${filters.sort === 'oldest' ? 'selected' : ''}>Oldest first</option>
            </select></div>
          ${data.items.length ? `<div class="grid">${data.items.map(siteCard).join('')}</div>`
            : emptyState('🗂️', 'No results', 'Try widening your search or clearing some filters.', '#/explore', 'Clear filters')}
          ${data.pages > 1 ? `
            <nav class="pagination" aria-label="Pagination">
              <button ${data.page === 1 ? 'disabled' : ''} data-page="${data.page - 1}">‹</button>
              ${Array.from({ length: data.pages }, (_, i) => i + 1)
                .filter(p => p === 1 || p === data.pages || Math.abs(p - data.page) <= 1)
                .map((p, i, arr) => `${i > 0 && p - arr[i - 1] > 1 ? '<button disabled>…</button>' : ''}<button class="${p === data.page ? 'active' : ''}" data-page="${p}">${p}</button>`).join('')}
              <button ${data.page === data.pages ? 'disabled' : ''} data-page="${data.page + 1}">›</button>
            </nav>` : ''}
        </div>
      </div>
    </div>`;

  let debounce;
  $('#f-q').addEventListener('input', (e) => { clearTimeout(debounce); debounce = setTimeout(() => setParam('q', e.target.value.trim()), 450); });
  $('#f-q').addEventListener('keydown', (e) => { if (e.key === 'Enter') { clearTimeout(debounce); setParam('q', e.target.value.trim()); } });
  $('#f-cat').addEventListener('click', (e) => { const b = e.target.closest('.chip'); if (b) setParam('category', b.dataset.val); });
  $('#f-country').addEventListener('change', (e) => setParam('country', e.target.value));
  $('#f-era').addEventListener('change', (e) => setParam('era', e.target.value));
  $('#f-sort').addEventListener('change', (e) => setParam('sort', e.target.value));
  $('#f-reset').addEventListener('click', () => go('/explore'));
  $$('.pagination button[data-page]').forEach(b => b.addEventListener('click', () => setParam('page', Number(b.dataset.page))));
}

/* ============================== SITE DETAIL =============================== */
function commentHTML(c) {
  const mine = state.user && (state.user.role === 'admin' || state.user.id === c.user_id);
  return `
    <div class="comment">
      <div class="avatar">${esc((c.author || '?').charAt(0).toUpperCase())}</div>
      <div style="flex:1;min-width:0">
        <div class="comment-head">
          <strong>${esc(c.author)}</strong>
          <time datetime="${esc(c.created_at)}">${UI.timeAgo(c.created_at)}</time>
          ${c.rating ? UI.stars(c.rating) : ''}
          ${mine ? `<button class="btn-link" style="margin-left:auto;color:var(--red)" data-del-comment="${c.id}">Delete</button>` : ''}
        </div>
        <p>${esc(c.body)}</p>
      </div>
    </div>`;
}

async function SiteView(main, _q, slug) {
  const s = await API.get(`/sites/${encodeURIComponent(slug)}`);
  main.innerHTML = `
    <section class="detail-hero">
      ${UI.img(s.cover_image, s.title, '', s.title)}
      <div class="detail-hero-content">
        <span class="card-cat" style="color:var(--gold-soft)">${esc(s.category_icon)} ${esc(s.category)}</span>
        <h1>${esc(s.title)}</h1>
        <div class="detail-meta">
          <span class="tag">📍 ${esc(s.region)}</span>
          ${s.era ? `<span class="tag">🕰 ${esc(s.era)}</span>` : ''}
          ${s.year_built ? `<span class="tag">📅 ${esc(s.year_built)}</span>` : ''}
          <span class="tag">👁 ${s.views} views</span>
          ${s.status !== 'approved' ? UI.badge(s.status) : ''}
        </div>
      </div>
    </section>

    <div class="container"><div class="detail-layout">
      <div>
        <div class="prose">${s.description.split(/\n{2,}/).map(p => `<p>${esc(p.trim())}</p>`).join('')}</div>
        ${s.gallery.length > 1 ? `<div class="gallery">${s.gallery.map((g, i) => `<a href="${esc(g)}" target="_blank" rel="noopener">${UI.img(g, `${s.title} — image ${i + 1}`, '', s.title)}</a>`).join('')}</div>` : ''}
        ${s.tags.length ? `<div class="tag-list" style="margin:1.5rem 0">${s.tags.map(t => `<span class="tag">#${esc(t)}</span>`).join('')}</div>` : ''}
        <hr class="divider" />
        <section id="comments-section">
          <div class="section-head" style="margin-bottom:1rem"><div>
            <h3 style="font-size:1.35rem">Visitor reflections</h3>
            <p style="color:var(--muted);font-size:.86rem">${s.comments.length} comment${s.comments.length === 1 ? '' : 's'}${s.rating ? ` · ${UI.stars(s.rating)} ${s.rating}/5` : ''}</p>
          </div></div>
          ${s.status !== 'approved' ? '<p style="color:var(--muted);font-size:.9rem">Comments open once this record is published.</p>'
            : state.user ? `
            <form class="form-card" id="comment-form" style="margin-bottom:1.75rem;padding:1.25rem">
              <div class="field" style="margin-bottom:.75rem"><label for="c-body">Share your experience</label>
                <textarea id="c-body" name="body" placeholder="What struck you about this place?" required minlength="3"></textarea></div>
              <div style="display:flex;align-items:center;justify-content:space-between;gap:1rem;flex-wrap:wrap">
                <div class="rating-input" id="rating-input" role="radiogroup" aria-label="Rating">
                  ${[1, 2, 3, 4, 5].map(i => `<span data-v="${i}" role="radio" aria-checked="false" tabindex="0">★</span>`).join('')}
                </div>
                <button class="btn btn-primary btn-sm" type="submit">Post comment</button>
              </div>
            </form>` : `
            <div class="form-card" style="margin-bottom:1.75rem;padding:1.25rem;text-align:center">
              <p style="margin-bottom:1rem;color:var(--muted)">Sign in to leave a comment.</p>
              <a class="btn btn-primary btn-sm" href="#/login">Sign in</a>
            </div>`}
          <div id="comments-list">${s.comments.length ? s.comments.map(commentHTML).join('') : '<p style="color:var(--muted);font-size:.9rem">No comments yet — be the first to share your thoughts.</p>'}</div>
        </section>
      </div>

      <aside class="sidebar">
        <div class="side-card">
          <h4>Quick facts</h4>
          <dl>
            <div class="kv"><dt>Category</dt><dd>${esc(s.category)}</dd></div>
            <div class="kv"><dt>Region</dt><dd>${esc(s.region)}</dd></div>
            ${s.country ? `<div class="kv"><dt>Country</dt><dd>${esc(s.country)}</dd></div>` : ''}
            ${s.era ? `<div class="kv"><dt>Period</dt><dd>${esc(s.era)}</dd></div>` : ''}
            ${s.year_built ? `<div class="kv"><dt>Built</dt><dd>${esc(s.year_built)}</dd></div>` : ''}
            ${s.author ? `<div class="kv"><dt>Contributor</dt><dd>${esc(s.author)}</dd></div>` : ''}
            <div class="kv"><dt>Added</dt><dd>${UI.fmtDate(s.created_at)}</dd></div>
          </dl>
          <button class="btn ${s.bookmarked ? 'btn-gold' : 'btn-ghost'} btn-block" id="bookmark-btn" style="margin-top:1rem" ${!state.user ? 'disabled title="Sign in to save"' : ''}>${s.bookmarked ? '★ Saved' : '☆ Save to collection'}</button>
          ${s.can_edit ? `<div style="display:flex;gap:.5rem;margin-top:.6rem">
            <a class="btn btn-ghost btn-sm" style="flex:1" href="#/edit/${s.id}">Edit</a>
            <button class="btn btn-danger btn-sm" style="flex:1" id="delete-site">Delete</button></div>` : ''}
        </div>
        ${s.latitude && s.longitude ? `<div class="side-card" style="padding:.75rem"><h4 style="padding-inline:.5rem">Location</h4><div id="map-detail"></div></div>` : ''}
        ${s.related.length ? `<div class="side-card"><h4>Related heritage</h4>
          ${s.related.map(r => `<a href="#/site/${esc(r.slug)}" style="display:flex;gap:.7rem;padding:.55rem 0;border-bottom:1px dashed var(--line)">
            <div style="width:56px;height:56px;flex:0 0 auto;border-radius:8px;overflow:hidden">${UI.img(r.cover_image, r.title, '', r.title)}</div>
            <div style="min-width:0"><strong style="font-size:.84rem;display:block;line-height:1.3">${esc(r.title)}</strong>
              <span style="font-size:.74rem;color:var(--muted)">${esc(r.region)}</span></div></a>`).join('')}</div>` : ''}
      </aside>
    </div></div>`;

  let rating = 0;
  $$('#rating-input span').forEach(star => {
    const set = (v) => {
      rating = v;
      $$('#rating-input span').forEach(s2 => {
        s2.classList.toggle('on', Number(s2.dataset.v) <= v);
        s2.setAttribute('aria-checked', String(Number(s2.dataset.v) === v));
      });
    };
    star.addEventListener('click', () => set(Number(star.dataset.v)));
    star.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); set(Number(star.dataset.v)); } });
  });

  $('#comment-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const body = e.target.body.value.trim();
    if (body.length < 3) return UI.toast('Please write a longer comment.', 'error');
    try {
      await API.post(`/sites/${s.id}/comments`, { body, rating: rating || undefined });
      UI.toast('Comment posted. Thank you!', 'success');
      render();
    } catch (err) { UI.toast(err.message, 'error'); }
  });

  $('#comments-list')?.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-del-comment]');
    if (!btn) return;
    const ok = await UI.confirm({ title: 'Delete comment?', message: 'This cannot be undone.', confirmLabel: 'Delete', danger: true });
    if (!ok) return;
    try { await API.del(`/comments/${btn.dataset.delComment}`); UI.toast('Comment removed.', 'success'); render(); }
    catch (err) { UI.toast(err.message, 'error'); }
  });

  $('#bookmark-btn')?.addEventListener('click', async () => {
    if (!state.user) return go('/login');
    try {
      const { bookmarked } = await API.post(`/sites/${s.id}/bookmark`);
      UI.toast(bookmarked ? 'Saved to your collection.' : 'Removed from collection.', 'success');
      render();
    } catch (err) { UI.toast(err.message, 'error'); }
  });

  $('#delete-site')?.addEventListener('click', async () => {
    const ok = await UI.confirm({ title: 'Delete this record?', message: `“${s.title}” will be permanently removed from the archive.`, confirmLabel: 'Delete', danger: true });
    if (!ok) return;
    try { await API.del(`/sites/${s.id}`); UI.toast('Record deleted.', 'success'); go('/explore'); }
    catch (err) { UI.toast(err.message, 'error'); }
  });

  if (window.L && s.latitude && s.longitude) {
    const map = L.map('map-detail', { scrollWheelZoom: false }).setView([s.latitude, s.longitude], 11);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© OpenStreetMap contributors', maxZoom: 18 }).addTo(map);
    L.circleMarker([s.latitude, s.longitude], { radius: 10, color: '#8c2f39', weight: 3, fillColor: '#e8c56a', fillOpacity: .95 })
      .addTo(map).bindPopup(`<strong>${esc(s.title)}</strong><br>${esc(s.region)}`).openPopup();
  }
}

/* ================================= EVENTS ================================= */
function eventCard(e) {
  const d = new Date(e.start_date + 'T00:00:00');
  return `
    <article class="event-card">
      <div class="event-date"><span class="d">${d.getDate()}</span><span class="m">${d.toLocaleDateString(undefined, { month: 'short' })}</span></div>
      <div class="event-body">
        <h3>${esc(e.title)} ${e.upcoming ? '' : '<span class="badge badge-rejected">past</span>'}</h3>
        <p>${esc(e.description)}</p>
        <div class="event-meta">
          <span>📍 ${esc(e.location || 'Various')}</span>
          <span>🗓 ${UI.fmtDate(e.start_date)}${e.end_date ? ` – ${UI.fmtDate(e.end_date)}` : ''}</span>
          ${e.site_slug ? `<a href="#/site/${esc(e.site_slug)}" style="color:var(--maroon);font-weight:600">Related site →</a>` : ''}
        </div>
      </div>
    </article>`;
}

async function EventsView(main) {
  const events = await API.get('/events');
  const upcoming = events.filter(e => e.upcoming), past = events.filter(e => !e.upcoming);
  main.innerHTML = `
    <div class="container section">
      <div class="section-head"><div><span class="eyebrow-sm">Calendar</span><h2>Cultural events & festivals</h2>
        <p>Fairs, performances, festivals and workshops celebrating living heritage.</p></div></div>
      <div class="tabs" role="tablist">
        <button class="tab active" data-tab="upcoming">Upcoming (${upcoming.length})</button>
        <button class="tab" data-tab="past">Past (${past.length})</button>
      </div>
      <div id="panel-upcoming" class="event-list">${upcoming.length ? upcoming.map(eventCard).join('') : emptyState('📅', 'No upcoming events', 'New events will appear here as they are added.', '', '')}</div>
      <div id="panel-past" class="event-list" hidden>${past.length ? past.map(eventCard).join('') : emptyState('🗓️', 'No past events', 'Nothing here yet.', '', '')}</div>
    </div>`;
  bindTabs(['upcoming', 'past']);
}

/* ================================== MAP =================================== */
async function MapView(main) {
  const { items } = await API.get('/sites?limit=500');
  const located = items.filter(s => s.latitude && s.longitude);
  main.innerHTML = `
    <div class="container section">
      <div class="section-head"><div><span class="eyebrow-sm">Geography</span><h2>Heritage map</h2>
        <p>${located.length} documented sites plotted around the world.</p></div></div>
      ${window.L ? '<div id="map-full"></div>'
        : `<div class="empty"><div class="ico">🗺️</div><h3>Map unavailable</h3><p>The mapping library could not be loaded (are you offline?). Here are the sites as a list.</p></div>
           <div class="grid" style="margin-top:1.5rem">${located.map(siteCard).join('')}</div>`}
    </div>`;
  if (!window.L) return;
  const map = L.map('map-full', { worldCopyJump: true, minZoom: 2 }).setView([20, 10], 2);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© OpenStreetMap contributors', maxZoom: 18 }).addTo(map);
  const markers = located.map(s => L.circleMarker([s.latitude, s.longitude], { radius: 7, color: '#8c2f39', weight: 2, fillColor: '#e8c56a', fillOpacity: .9 })
    .addTo(map).bindPopup(`<div style="min-width:180px"><strong style="display:block;margin-bottom:.2rem">${esc(s.title)}</strong>
      <span style="font-size:.8rem;color:#666">${esc(s.region)}</span><br>
      <a href="#/site/${esc(s.slug)}" style="color:#8c2f39;font-weight:600;font-size:.82rem">View record →</a></div>`));
  if (markers.length > 1) map.fitBounds(L.featureGroup(markers).getBounds().pad(0.15));
}

/* ================================== AUTH ================================== */
function authFormTemplate({ title, sub, action, fields, footer }) {
  return `
    <div class="auth-wrap"><div class="form-card">
      <h1>${esc(title)}</h1><p class="sub">${esc(sub)}</p>
      ${action === 'login' ? `<div class="demo-creds"><strong>Demo accounts</strong><br>
        Admin — <code>admin@heritage.dev</code> / <code>Admin@123</code><br>
        Curator — <code>curator@heritage.dev</code> / <code>Curator@123</code><br>
        Visitor — <code>visitor@heritage.dev</code> / <code>Visitor@123</code></div>` : ''}
      <form id="auth-form">${fields}<button class="btn btn-primary btn-block" type="submit">${esc(title)}</button></form>
      <p class="auth-switch">${footer}</p>
    </div></div>`;
}

async function LoginView(main) {
  main.innerHTML = authFormTemplate({
    title: 'Sign in', sub: 'Continue exploring and contributing to the archive.', action: 'login',
    fields: `
      <div class="field"><label for="email">Email</label>
        <input type="email" id="email" name="email" required autocomplete="email" placeholder="you@example.com" /></div>
      <div class="field"><label for="password">Password</label>
        <input type="password" id="password" name="password" required autocomplete="current-password" placeholder="••••••••" /></div>`,
    footer: `New here? <a href="#/register" style="color:var(--maroon);font-weight:600">Create an account</a>`
  });
  $('#auth-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector('button');
    btn.disabled = true; btn.textContent = 'Signing in…';
    try {
      const { token, user } = await API.post('/auth/login', { email: e.target.email.value, password: e.target.password.value });
      API.setToken(token); state.user = user;
      UI.toast(`Welcome back, ${user.name.split(' ')[0]}!`, 'success');
      go('/dashboard');
    } catch (err) { UI.toast(err.message, 'error'); btn.disabled = false; btn.textContent = 'Sign in'; }
  });
}

async function RegisterView(main) {
  main.innerHTML = authFormTemplate({
    title: 'Create account', sub: 'Join a community documenting heritage for future generations.', action: 'register',
    fields: `
      <div class="field"><label for="name">Full name</label>
        <input type="text" id="name" name="name" required autocomplete="name" minlength="2" placeholder="Your name" /></div>
      <div class="field"><label for="email">Email</label>
        <input type="email" id="email" name="email" required autocomplete="email" placeholder="you@example.com" /></div>
      <div class="field"><label for="password">Password</label>
        <input type="password" id="password" name="password" required autocomplete="new-password" minlength="8" placeholder="At least 8 characters" />
        <span class="hint">Use at least 8 characters.</span></div>`,
    footer: `Already registered? <a href="#/login" style="color:var(--maroon);font-weight:600">Sign in</a>`
  });
  $('#auth-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector('button');
    btn.disabled = true; btn.textContent = 'Creating account…';
    try {
      const { token, user } = await API.post('/auth/register', { name: e.target.name.value, email: e.target.email.value, password: e.target.password.value });
      API.setToken(token); state.user = user;
      UI.toast('Account created. Welcome to the archive!', 'success');
      go('/submit');
    } catch (err) { UI.toast(err.message, 'error'); btn.disabled = false; btn.textContent = 'Create account'; }
  });
}

/* ============================= SUBMIT / EDIT ============================== */
async function SubmitView(main, _q, editId) {
  if (!state.user) { go('/login'); return; }
  let site = null;
  if (editId) {
    site = await API.get(`/sites/${editId}`);
    if (!site.can_edit) {
      main.innerHTML = `<div class="container section">${emptyState('🔒', 'Not permitted', 'You can only edit records you created.', '#/dashboard', 'Go to dashboard')}</div>`;
      return;
    }
  }
  const cats = state.meta.categories;
  main.innerHTML = `
    <div class="container section" style="max-width:820px">
      <div class="section-head"><div><span class="eyebrow-sm">${site ? 'Edit record' : 'Contribute'}</span>
        <h2>${site ? 'Edit heritage record' : 'Submit a heritage record'}</h2>
        <p>${site ? 'Update the details of this record.' : 'Add a monument, festival, craft, tradition or place of cultural significance. Submissions are reviewed by curators before publishing.'}</p></div></div>
      <form class="form-card" id="site-form">
        <div class="field"><label for="title">Title *</label>
          <input type="text" id="title" name="title" required minlength="3" value="${esc(site?.title || '')}" placeholder="e.g. Bhangarh Fort" /></div>
        <div class="form-row">
          <div class="field"><label for="category">Category *</label>
            <select id="category" name="category" required>${cats.map(c => `<option value="${esc(c.slug)}" ${site?.category_slug === c.slug ? 'selected' : ''}>${esc(c.icon)} ${esc(c.name)}</option>`).join('')}</select></div>
          <div class="field"><label for="region">Region / Location *</label>
            <input type="text" id="region" name="region" required value="${esc(site?.region || '')}" placeholder="City, Country" /></div>
        </div>
        <div class="field"><label for="summary">Short summary *</label>
          <input type="text" id="summary" name="summary" required minlength="15" value="${esc(site?.summary || '')}" placeholder="One or two sentences describing why this place matters." /></div>
        <div class="field"><label for="description">Full description *</label>
          <textarea id="description" name="description" required minlength="40" style="min-height:200px" placeholder="History, architecture, cultural significance, living traditions…">${esc(site?.description || '')}</textarea>
          <span class="hint">Separate paragraphs with a blank line.</span></div>
        <div class="form-row">
          <div class="field"><label for="era">Historical period / Era</label>
            <input type="text" id="era" name="era" value="${esc(site?.era || '')}" placeholder="e.g. Mughal, Chola, Colonial" /></div>
          <div class="field"><label for="year_built">Year / Date built</label>
            <input type="text" id="year_built" name="year_built" value="${esc(site?.year_built || '')}" placeholder="e.g. 1632 CE" /></div>
        </div>
        <div class="form-row">
          <div class="field"><label for="latitude">Latitude</label>
            <input type="number" step="any" id="latitude" name="latitude" value="${site?.latitude ?? ''}" placeholder="27.1751" /></div>
          <div class="field"><label for="longitude">Longitude</label>
            <input type="number" step="any" id="longitude" name="longitude" value="${site?.longitude ?? ''}" placeholder="78.0421" /></div>
        </div>
        <div class="field"><label for="cover_image">Cover image</label>
          <div style="display:flex;gap:.5rem">
            <input type="text" id="cover_image" name="cover_image" value="${esc(site?.cover_image || '')}" placeholder="https://… or upload →" />
            <label class="btn btn-ghost" style="cursor:pointer">Upload<input type="file" id="cover-upload" accept="image/*" hidden /></label>
          </div><span class="hint">Paste an image URL (http/https) or upload a file (max 5 MB).</span></div>
        <div class="field"><label for="tags">Tags</label>
          <input type="text" id="tags" name="tags" value="${esc((site?.tags || []).join(', '))}" placeholder="UNESCO, Fort, Rajasthan" />
          <span class="hint">Comma-separated.</span></div>
        <div style="display:flex;gap:.75rem;margin-top:1.5rem">
          <button class="btn btn-primary" type="submit">${site ? 'Save changes' : 'Submit for review'}</button>
          <a class="btn btn-ghost" href="${site ? `#/site/${esc(site.slug)}` : '#/explore'}">Cancel</a>
        </div>
      </form>
    </div>`;

  $('#cover-upload').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('image', file);
    try { const { url } = await API.upload(fd); $('#cover_image').value = url; UI.toast('Image uploaded.', 'success'); }
    catch (err) { UI.toast(err.message, 'error'); }
  });

  $('#site-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    const payload = {
      title: f.title.value.trim(), category: f.category.value, region: f.region.value.trim(), country: f.region.value.split(',').pop().trim(),
      summary: f.summary.value.trim(), description: f.description.value.trim(),
      era: f.era.value.trim(), year_built: f.year_built.value.trim(),
      latitude: f.latitude.value, longitude: f.longitude.value, cover_image: f.cover_image.value.trim(),
      tags: f.tags.value.split(',').map(t => t.trim()).filter(Boolean)
    };
    const btn = f.querySelector('button[type=submit]');
    btn.disabled = true;
    try {
      if (site) {
        await API.put(`/sites/${site.id}`, payload);
        UI.toast('Changes saved.', 'success');
        go('/dashboard');
      } else {
        const res = await API.post('/sites', payload);
        UI.toast(res.message, 'success');
        go(state.user.role === 'admin' ? `/site/${res.site.slug}` : '/dashboard');
      }
    } catch (err) { UI.toast(err.message, 'error'); btn.disabled = false; }
  });
}

/* ================================ DASHBOARD =============================== */
async function DashboardView(main) {
  if (!state.user) { go('/login'); return; }
  const [mine, bookmarks] = await Promise.all([API.get('/me/sites'), API.get('/me/bookmarks')]);
  main.innerHTML = `
    <div class="container section">
      <div class="section-head"><div><span class="eyebrow-sm">Your account</span>
        <h2>Welcome, ${esc(state.user.name.split(' ')[0])}</h2>
        <p>${state.user.role === 'admin' ? 'Administrator' : state.user.role === 'contributor' ? 'Contributor' : 'Visitor'} · joined ${UI.fmtDate(state.user.created_at)}</p></div>
        <a class="btn btn-primary" href="#/submit">+ New record</a></div>
      <div class="stat-grid">
        <div class="stat-card"><div class="n">${mine.length}</div><div class="l">Submissions</div></div>
        <div class="stat-card"><div class="n">${mine.filter(m => m.status === 'approved').length}</div><div class="l">Published</div></div>
        <div class="stat-card"><div class="n">${mine.filter(m => m.status === 'pending').length}</div><div class="l">In review</div></div>
        <div class="stat-card"><div class="n">${bookmarks.length}</div><div class="l">Saved</div></div>
      </div>
      <div class="tabs" role="tablist">
        <button class="tab active" data-tab="mine">My submissions</button>
        <button class="tab" data-tab="saved">Saved collection</button>
        <button class="tab" data-tab="profile">Profile</button>
      </div>
      <div id="panel-mine">
        ${mine.length ? `<div class="table-wrap"><table>
          <thead><tr><th>Title</th><th>Category</th><th>Status</th><th>Views</th><th>Added</th><th></th></tr></thead><tbody>
          ${mine.map(m => `<tr>
            <td><a href="#/site/${esc(m.slug)}" style="font-weight:600">${esc(m.title)}</a></td>
            <td>${esc(m.category)}</td><td>${UI.badge(m.status)}</td><td>${m.views}</td>
            <td>${UI.fmtDate(m.created_at)}</td><td><a class="btn btn-ghost btn-sm" href="#/edit/${m.id}">Edit</a></td></tr>`).join('')}
          </tbody></table></div>`
          : emptyState('📝', 'No submissions yet', 'Share a piece of heritage you care about — it only takes a few minutes.', '#/submit', 'Create your first record')}
      </div>
      <div id="panel-saved" hidden>
        ${bookmarks.length ? `<div class="grid">${bookmarks.map(siteCard).join('')}</div>`
          : emptyState('☆', 'Nothing saved yet', 'Tap “Save to collection” on any heritage record to keep it here.', '#/explore', 'Explore heritage')}
      </div>
      <div id="panel-profile" hidden>
        <form class="form-card" id="profile-form" style="max-width:560px">
          <div class="field"><label for="p-name">Display name</label>
            <input type="text" id="p-name" name="name" value="${esc(state.user.name)}" required minlength="2" /></div>
          <div class="field"><label for="p-email">Email</label>
            <input type="email" id="p-email" value="${esc(state.user.email)}" disabled /><span class="hint">Email cannot be changed.</span></div>
          <div class="field"><label for="p-bio">Short bio</label>
            <textarea id="p-bio" name="bio" placeholder="Tell the community about your interests…">${esc(state.user.bio || '')}</textarea></div>
          <button class="btn btn-primary" type="submit">Save profile</button>
        </form>
      </div>
    </div>`;
  bindTabs(['mine', 'saved', 'profile']);
  $('#profile-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const { user } = await API.patch('/auth/me', { name: e.target.name.value.trim(), bio: e.target.bio.value.trim() });
      state.user = user;
      UI.toast('Profile updated.', 'success');
      renderHeader();
    } catch (err) { UI.toast(err.message, 'error'); }
  });
}

/* ================================== ADMIN ================================= */
async function AdminView(main) {
  if (!state.user || state.user.role !== 'admin') {
    main.innerHTML = `<div class="container section">${emptyState('🔒', 'Access denied', 'This area is restricted to administrators.', '#/', 'Return home')}</div>`;
    return;
  }
  const [stats, pending, allSites, users] = await Promise.all([
    API.get('/admin/stats'), API.get('/admin/sites?status=pending'), API.get('/admin/sites'), API.get('/admin/users')
  ]);
  main.innerHTML = `
    <div class="container section" id="admin-root">
      <div class="section-head"><div><span class="eyebrow-sm">Administration</span><h2>Curator dashboard</h2>
        <p>Review submissions, manage records and oversee the archive.</p></div></div>
      <div class="stat-grid">
        <div class="stat-card"><div class="n">${stats.sites.total}</div><div class="l">Total records</div></div>
        <div class="stat-card"><div class="n">${stats.sites.approved}</div><div class="l">Published</div></div>
        <div class="stat-card"><div class="n">${stats.sites.pending}</div><div class="l">Awaiting review</div></div>
        <div class="stat-card"><div class="n">${stats.users}</div><div class="l">Users</div></div>
        <div class="stat-card"><div class="n">${stats.comments}</div><div class="l">Comments</div></div>
        <div class="stat-card"><div class="n">${Number(stats.totalViews).toLocaleString()}</div><div class="l">Total views</div></div>
      </div>
      <div class="tabs" role="tablist">
        <button class="tab active" data-tab="pending">Moderation queue (${pending.length})</button>
        <button class="tab" data-tab="all">All records</button>
        <button class="tab" data-tab="users">Users</button>
        <button class="tab" data-tab="top">Most viewed</button>
      </div>

      <div id="panel-pending">
        ${pending.length ? pending.map(p => `
          <div class="card" style="flex-direction:row;align-items:stretch;margin-bottom:1rem;flex-wrap:wrap">
            <div style="width:160px;flex:0 0 auto;overflow:hidden;min-height:120px">${UI.img(p.cover_image, p.title, '', p.title)}</div>
            <div class="card-body" style="flex:1;min-width:240px">
              <span class="card-cat">${esc(p.category_icon)} ${esc(p.category)}</span>
              <h3>${esc(p.title)}</h3>
              <p>${esc(p.summary)}</p>
              <div class="card-foot" style="border:none;padding-top:0;flex-wrap:wrap">
                <span>📍 ${esc(p.region)} · by ${esc(p.author || 'unknown')}</span>
                <div style="display:flex;gap:.5rem">
                  <a class="btn btn-ghost btn-sm" href="#/site/${esc(p.slug)}">Preview</a>
                  <button class="btn btn-primary btn-sm" data-approve="${p.id}">Approve</button>
                  <button class="btn btn-danger btn-sm" data-reject="${p.id}">Reject</button>
                </div>
              </div>
            </div>
          </div>`).join('')
          : `<div class="empty"><div class="ico">✅</div><h3>All clear</h3><p>No submissions are waiting for review.</p></div>`}
      </div>

      <div id="panel-all" hidden><div class="table-wrap"><table>
        <thead><tr><th>Title</th><th>Category</th><th>Status</th><th>Views</th><th>Featured</th><th>Set status</th></tr></thead><tbody>
        ${allSites.map(s => `<tr>
          <td><a href="#/site/${esc(s.slug)}" style="font-weight:600">${esc(s.title)}</a></td>
          <td>${esc(s.category)}</td><td>${UI.badge(s.status)}</td><td>${s.views}</td>
          <td><button class="btn-link" data-feature="${s.id}" data-on="${s.featured ? 1 : 0}">${s.featured ? '★ Yes' : '☆ No'}</button></td>
          <td><select data-status="${s.id}" style="width:auto;padding:.3rem .5rem;font-size:.78rem">
            ${['approved', 'pending', 'rejected'].map(st => `<option value="${st}" ${s.status === st ? 'selected' : ''}>${st}</option>`).join('')}
          </select></td></tr>`).join('')}
        </tbody></table></div></div>

      <div id="panel-users" hidden><div class="table-wrap"><table>
        <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Submissions</th><th>Joined</th></tr></thead><tbody>
        ${users.map(u => `<tr>
          <td><strong>${esc(u.name)}</strong></td><td>${esc(u.email)}</td>
          <td><select data-role="${u.id}" style="width:auto;padding:.3rem .5rem;font-size:.78rem" ${u.id === state.user.id ? 'disabled' : ''}>
            ${['visitor', 'contributor', 'admin'].map(r => `<option value="${r}" ${u.role === r ? 'selected' : ''}>${r}</option>`).join('')}
          </select></td><td>${u.submissions}</td><td>${UI.fmtDate(u.created_at)}</td></tr>`).join('')}
        </tbody></table></div></div>

      <div id="panel-top" hidden><div class="grid">${stats.topSites.map(siteCard).join('')}</div></div>
    </div>`;

  bindTabs(['pending', 'all', 'users', 'top']);
  const root = $('#admin-root');

  root.addEventListener('click', async (e) => {
    const ap = e.target.closest('[data-approve]');
    const rj = e.target.closest('[data-reject]');
    const ft = e.target.closest('[data-feature]');
    try {
      if (ap) { await API.patch(`/admin/sites/${ap.dataset.approve}`, { status: 'approved' }); UI.toast('Record approved.', 'success'); render(); }
      if (rj) { await API.patch(`/admin/sites/${rj.dataset.reject}`, { status: 'rejected' }); UI.toast('Record rejected.', 'success'); render(); }
      if (ft) { await API.patch(`/admin/sites/${ft.dataset.feature}`, { featured: ft.dataset.on !== '1' }); UI.toast('Featured status updated.', 'success'); render(); }
    } catch (err) { UI.toast(err.message, 'error'); }
  });

  $$('[data-status]', root).forEach(sel => sel.addEventListener('change', async (e) => {
    try { await API.patch(`/admin/sites/${e.target.dataset.status}`, { status: e.target.value }); UI.toast('Status updated.', 'success'); render(); }
    catch (err) { UI.toast(err.message, 'error'); }
  }));
  $$('[data-role]', root).forEach(sel => sel.addEventListener('change', async (e) => {
    try { await API.patch(`/admin/users/${e.target.dataset.role}`, { role: e.target.value }); UI.toast('Role updated.', 'success'); }
    catch (err) { UI.toast(err.message, 'error'); render(); }
  }));
}

/* ================================== ABOUT ================================= */
async function AboutView(main) {
  main.innerHTML = `
    <div class="container section" style="max-width:820px">
      <span class="eyebrow-sm">About</span>
      <h1 style="font-size:clamp(1.9rem,4vw,2.8rem);margin-bottom:1rem">Preserving our culture,<br>connecting generations</h1>
      <div class="prose">
        <p>Digital Heritage is an open, community-curated archive built to document the monuments, festivals, crafts, cuisines and living traditions that shape our shared cultural memory.</p>
        <p>Heritage is fragile. Oral histories fade with each generation; crafts lose their masters; stepwells disappear beneath new construction. This platform exists to make documentation easy, permanent and shareable — so that what we value today remains discoverable tomorrow.</p>
        <p>Every record is submitted by a member of the community and reviewed by curators before publication. Contributors can add photographs, coordinates, historical context, and the living detail that official records so often miss.</p>
      </div>
      <hr class="divider" />
      <h2 style="margin-bottom:1rem">How it works</h2>
      <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(220px,1fr))">
        <div class="side-card"><h3 style="margin-bottom:.4rem">1 · Discover</h3><p style="font-size:.88rem;color:var(--muted)">Browse by category, region or era, or search the full archive.</p></div>
        <div class="side-card"><h3 style="margin-bottom:.4rem">2 · Contribute</h3><p style="font-size:.88rem;color:var(--muted)">Submit a record with photos, coordinates and the story behind it.</p></div>
        <div class="side-card"><h3 style="margin-bottom:.4rem">3 · Curate</h3><p style="font-size:.88rem;color:var(--muted)">Curators verify submissions and publish them to the public archive.</p></div>
        <div class="side-card"><h3 style="margin-bottom:.4rem">4 · Preserve</h3><p style="font-size:.88rem;color:var(--muted)">Records remain permanently accessible for researchers and future generations.</p></div>
      </div>
      <hr class="divider" />
      <div class="form-card" style="text-align:center">
        <h2 style="margin-bottom:.6rem">Contribute to the archive</h2>
        <p style="color:var(--muted);margin-bottom:1.5rem">It takes five minutes to add a record that could last for generations.</p>
        <a class="btn btn-primary" href="#/submit">Submit a heritage record</a>
      </div>
    </div>`;
}

bootstrap();
