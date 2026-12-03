/* Shared UI helpers */
const UI = (() => {
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));

  const hash = (s) => {
    let h = 0;
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
    return Math.abs(h);
  };

  /* Deterministic on-brand SVG cover, used when an image is missing or fails to load */
  function placeholder(title) {
    const t = String(title || 'Heritage');
    const h = hash(t);
    const h1 = h % 360, h2 = (h1 + 42) % 360;
    const initials = t.split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase();
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500" width="800" height="500">
      <defs>
        <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="hsl(${h1},34%,28%)"/><stop offset="1" stop-color="hsl(${h2},42%,14%)"/>
        </linearGradient>
        <pattern id="p" width="60" height="60" patternUnits="userSpaceOnUse">
          <path d="M30 6a24 24 0 0 0-24 24v24h48V30A24 24 0 0 0 30 6z" fill="none" stroke="rgba(232,197,106,.14)" stroke-width="1.2"/>
        </pattern>
      </defs>
      <rect width="800" height="500" fill="url(#g)"/><rect width="800" height="500" fill="url(#p)"/>
      <circle cx="400" cy="250" r="96" fill="none" stroke="rgba(232,197,106,.28)" stroke-width="2"/>
      <text x="400" y="285" text-anchor="middle" font-family="Georgia,serif" font-size="86" fill="rgba(232,197,106,.85)" font-weight="700">${esc(initials)}</text>
      <text x="400" y="430" text-anchor="middle" font-family="Helvetica,Arial,sans-serif" font-size="20" letter-spacing="6" fill="rgba(255,255,255,.5)">DIGITAL HERITAGE</text>
    </svg>`;
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }

  window.dhImgFallback = function (img) {
    img.onerror = null;
    img.src = placeholder(img.dataset.title || 'Heritage');
  };

  const img = (src, alt, cls = '', title = '') =>
    `<img src="${esc(src || placeholder(title || alt))}" alt="${esc(alt)}" class="${cls}"
      loading="lazy" data-title="${esc(title || alt)}" onerror="dhImgFallback(this)">`;

  function toast(message, type = 'info') {
    const wrap = document.getElementById('toasts');
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = message;
    wrap.appendChild(el);
    setTimeout(() => {
      el.style.transition = 'opacity .3s, transform .3s';
      el.style.opacity = '0';
      el.style.transform = 'translateX(40px)';
      setTimeout(() => el.remove(), 320);
    }, 3600);
  }

  function confirm({ title, message, confirmLabel = 'Confirm', danger = false }) {
    return new Promise((resolve) => {
      const back = document.createElement('div');
      back.className = 'modal-backdrop';
      back.innerHTML = `
        <div class="modal" role="dialog" aria-modal="true">
          <h3>${esc(title)}</h3>
          <p>${esc(message)}</p>
          <div class="modal-actions">
            <button class="btn btn-ghost" data-no>Cancel</button>
            <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-yes>${esc(confirmLabel)}</button>
          </div>
        </div>`;
      const onKey = (e) => { if (e.key === 'Escape') close(false); };
      const close = (v) => { document.removeEventListener('keydown', onKey); back.remove(); resolve(v); };
      back.addEventListener('click', (e) => {
        if (e.target === back || e.target.hasAttribute('data-no')) close(false);
        if (e.target.hasAttribute('data-yes')) close(true);
      });
      document.addEventListener('keydown', onKey);
      document.body.appendChild(back);
    });
  }

  const fmtDate = (iso) => {
    if (!iso) return '';
    const d = new Date(iso.includes('T') ? iso : iso.length > 10 ? iso.replace(' ', 'T') + 'Z' : iso + 'T00:00:00');
    return isNaN(d) ? iso : d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
  };

  const timeAgo = (iso) => {
    const d = new Date(iso.includes('T') ? iso : iso.replace(' ', 'T') + 'Z');
    const s = Math.floor((Date.now() - d.getTime()) / 1000);
    if (!(s >= 60)) return 'just now';
    const units = [[31536000, 'year'], [2592000, 'month'], [604800, 'week'], [86400, 'day'], [3600, 'hour'], [60, 'minute']];
    for (const [secs, label] of units) {
      const n = Math.floor(s / secs);
      if (n >= 1) return `${n} ${label}${n > 1 ? 's' : ''} ago`;
    }
    return 'just now';
  };

  const badge = (status) => `<span class="badge badge-${esc(status)}">${esc(status)}</span>`;
  const stars = (n) => {
    const v = Math.round(n || 0);
    return `<span class="stars" aria-label="${v} out of 5">${'★'.repeat(v)}${'☆'.repeat(5 - v)}</span>`;
  };
  const spinner = '<div class="spinner" role="status" aria-label="Loading"></div>';

  return { esc, img, placeholder, toast, confirm, fmtDate, timeAgo, badge, stars, spinner };
})();
