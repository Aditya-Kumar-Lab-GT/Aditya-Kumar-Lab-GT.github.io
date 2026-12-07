(() => {
  'use strict';
  const TAU = Math.PI * 2;
  const THEMES = ['Fracture', 'Soft materials', 'Growth and remodeling', 'Ice and Earth', 'Computation', 'Polymers and manufacturing', 'Theory'];
  const state = { q: '', theme: null };
  let pubs = [];
  const arts = [];

  const $ = id => document.getElementById(id);
  const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const mine = s => esc(s).replace(/(Kumar,? A\.?)/g, '<b>$1</b>');

  /* ---------- generated artwork (stand-in for a key figure) ---------- */
  function rng(seed) {
    return function () {
      seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hash(s) { let h = 7; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return h; }
  const BLUE = 'rgba(110,150,215,0.55)', PALE = 'rgba(200,215,240,0.7)', GOLD = '#eaaa00', GOLD2 = 'rgba(234,170,0,0.5)';

  function art(canvas, kind, id) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = canvas.clientWidth || 128, h = canvas.clientHeight || 84;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    const c = canvas.getContext('2d');
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.fillStyle = '#061a2b'; c.fillRect(0, 0, w, h);
    const r = rng(hash(id)), s = Math.max(7, w / 18);
    c.lineWidth = 1;
    const lattice = (warp, skip) => {
      const rh = s * 0.866;
      c.strokeStyle = BLUE; c.beginPath();
      for (let j = -1; j * rh < h + rh; j++) {
        for (let i = -1; i * s < w + s; i++) {
          const x0 = i * s + (j & 1 ? s / 2 : 0), y0 = j * rh;
          const p0 = warp(x0, y0);
          for (const [dx, dy] of [[s, 0], [s / 2, rh], [-s / 2, rh]]) {
            const p1 = warp(x0 + dx, y0 + dy);
            if (skip && skip(p0, p1)) continue;
            c.moveTo(p0[0], p0[1]); c.lineTo(p1[0], p1[1]);
          }
        }
      }
      c.stroke();
    };
    if (kind === 'crack') {
      const cy = h * (0.4 + r() * 0.2), pts = [[w * 0.12, cy]];
      let x = w * 0.12, y = cy;
      while (x < w * (0.6 + r() * 0.3)) { x += s * (0.6 + r() * 0.8); y += (r() - 0.5) * s * 1.1; pts.push([x, y]); }
      const dist = (px, py) => { let m = 1e9; for (const p of pts) m = Math.min(m, Math.hypot(px - p[0], py - p[1])); return m; };
      lattice((x_, y_) => { const d = dist(x_, y_); const k = d < s * 3 ? (s * 3 - d) / (s * 3) : 0; return [x_, y_ + (y_ < cy ? -1 : 1) * k * s * 0.6]; },
        (a, b) => { const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2; return dist(mx, my) < s * 0.7; });
      c.strokeStyle = GOLD; c.lineWidth = 1.4; c.beginPath(); c.moveTo(pts[0][0], pts[0][1]); pts.forEach(p => c.lineTo(p[0], p[1])); c.stroke();
      const t = pts[pts.length - 1]; c.fillStyle = GOLD; c.beginPath(); c.arc(t[0], t[1], 2.4, 0, TAU); c.fill();
    } else if (kind === 'soft') {
      const cx = w * (0.4 + r() * 0.2), cy = h * 0.5, R0 = h * 0.12;
      lattice((x_, y_) => { const dx = x_ - cx, dy = y_ - cy, d = Math.hypot(dx, dy) || 1; const k = 1 + (R0 * R0 * 1.8) / (d * d + R0); return [cx + dx * k, cy + dy * k]; },
        (a, b) => Math.hypot((a[0] + b[0]) / 2 - cx, (a[1] + b[1]) / 2 - cy) < R0 * 1.6);
      c.strokeStyle = GOLD2; c.beginPath(); c.arc(cx, cy, R0 * 1.6, 0, TAU); c.stroke();
    } else if (kind === 'growth') {
      const cx = w * 0.5, cy = h * 0.5, n = 70, cells = [];
      for (let i = 0; i < n; i++) { const a = r() * TAU, d = Math.sqrt(r()) * h * 0.46; cells.push([cx + Math.cos(a) * d * 1.3, cy + Math.sin(a) * d, s * (0.5 + r() * 0.2)]); }
      for (let it = 0; it < 30; it++) for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
        const dx = cells[j][0] - cells[i][0], dy = cells[j][1] - cells[i][1], d = Math.hypot(dx, dy) || 1, o = cells[i][2] + cells[j][2] - d;
        if (o > 0) { const m = o * 0.3 / d; cells[i][0] -= dx * m; cells[i][1] -= dy * m; cells[j][0] += dx * m; cells[j][1] += dy * m; }
      }
      c.strokeStyle = BLUE; c.beginPath();
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
        const d = Math.hypot(cells[j][0] - cells[i][0], cells[j][1] - cells[i][1]);
        if (d < cells[i][2] + cells[j][2] + 1) { c.moveTo(cells[i][0], cells[i][1]); c.lineTo(cells[j][0], cells[j][1]); }
      }
      c.stroke(); c.strokeStyle = GOLD2;
      for (const k of cells) { const e = Math.hypot(k[0] - cx, k[1] - cy) / (h * 0.5); c.strokeStyle = e < 0.4 ? GOLD2 : 'rgba(150,180,230,0.35)'; c.beginPath(); c.arc(k[0], k[1], k[2] * 0.9, 0, TAU); c.stroke(); }
    } else if (kind === 'ice') {
      for (let i = 0; i < 9; i++) {
        const y = h * (0.15 + i * 0.09); c.strokeStyle = i < 3 ? PALE : BLUE; c.beginPath(); c.moveTo(0, y + r() * 4);
        for (let x = 0; x <= w; x += w / 12) c.lineTo(x, y + Math.sin(x * 0.05 + i) * 2 + r() * 2); c.stroke();
      }
      c.strokeStyle = GOLD; c.lineWidth = 1.3;
      for (let k = 0; k < 4; k++) {
        let x = w * (0.2 + k * 0.2) + r() * 8, y = h * 0.08; c.beginPath(); c.moveTo(x, y);
        const len = h * (0.35 + r() * 0.5); while (y < len) { x += (r() - 0.5) * 7; y += 5 + r() * 4; c.lineTo(x, y); } c.stroke();
      }
    } else if (kind === 'mesh') {
      c.strokeStyle = BLUE;
      const px = w * (0.5 + r() * 0.2), py = h * 0.5;
      const sub = (x, y, sz, depth) => {
        const d = Math.hypot(x + sz / 2 - px, y + sz / 2 - py);
        if (sz > s * 0.5 && d < sz * 1.4 + (px > 0 ? s * 1.2 : 0) && depth < 6) { const hsz = sz / 2; sub(x, y, hsz, depth + 1); sub(x + hsz, y, hsz, depth + 1); sub(x, y + hsz, hsz, depth + 1); sub(x + hsz, y + hsz, hsz, depth + 1); }
        else c.strokeRect(x + 0.5, y + 0.5, sz, sz);
      };
      const big = s * 4; for (let y = -big * 0.5; y < h; y += big) for (let x = -big * 0.5; x < w; x += big) sub(x, y, big, 0);
      c.strokeStyle = GOLD; c.lineWidth = 1.4; c.beginPath(); c.moveTo(w * 0.1, py); c.lineTo(px, py); c.stroke();
    } else {
      const ox = w * 0.1, oy = h * 0.5;
      for (let k = 1; k < 9; k++) {
        c.strokeStyle = k < 3 ? GOLD : BLUE; c.beginPath();
        for (let a = -1.15; a <= 1.15; a += 0.04) {
          const rr = k * s * 1.1 * (1 + 0.1 * Math.sin(a * 9 + k)) + r() * 0.8;
          const x = ox + Math.cos(a) * rr * 1.3, y = oy + Math.sin(a) * rr;
          if (a < -1.14) c.moveTo(x, y); else c.lineTo(x, y);
        }
        c.stroke();
      }
    }
  }
  function queueArt(canvas, p) { arts.push([canvas, p]); }
  function paintArts() {
    arts.splice(0).forEach(([cv, p]) => art(cv, p.art || 'mesh', p.id));
  }

  /* ---------- rendering ---------- */
  function cite(p) { return p.authors + ', ' + p.year + '. ' + p.title + '. ' + p.venue + '.'; }
  function matches(p) {
    if (state.theme && !p.tags.includes(state.theme)) return false;
    if (!state.q) return true;
    return (p.title + ' ' + p.authors + ' ' + p.venue + ' ' + p.tags.join(' ')).toLowerCase().includes(state.q);
  }

  function thumbEl(p, cls) {
    return p.images && p.images.length
      ? '<img class="' + cls + ' real" src="' + esc(p.images[0].src) + '" alt="" loading="lazy">'
      : '<canvas class="' + cls + '" data-art="' + p.id + '" aria-hidden="true"></canvas>';
  }
  function panelHTML(p) {
    const imgs = p.images && p.images.length;
    const fig = imgs
      ? '<figure class="fig"><img src="' + esc(p.images[0].src) + '" alt="' + esc(p.images[0].alt || '') + '" loading="lazy">' +
        (p.images[0].caption ? '<figcaption>' + esc(p.images[0].caption) + '</figcaption>' : '') +
        (p.images.length > 1 ? '<div class="fig-more">' + p.images.slice(1).map(i => '<img src="' + esc(i.src) + '" alt="' + esc(i.alt || '') + '" loading="lazy">').join('') + '</div>' : '') + '</figure>'
      : '<figure class="fig"><canvas data-art="' + p.id + '"></canvas><figcaption>Placeholder artwork. Key figure to come.</figcaption></figure>';
    const btns = [];
    if (p.project) btns.push('<a class="btn primary" href="' + esc(p.project) + '">Full page <span aria-hidden="true">↗</span></a>');
    if (p.pdf) btns.push('<a class="btn' + (p.project ? '' : ' primary') + '" href="' + esc(p.pdf) + '">Read the paper</a>');
    if (p.code) btns.push('<a class="btn" href="' + esc(p.code) + '">Code</a>');
    btns.push('<button class="btn" data-cite="' + p.id + '">Copy citation</button>');
    return '<div class="panel-grid">' + fig + '<div class="txt"><h4>Main contribution</h4><p>' + esc(p.summary) + '</p>' +
      (p.project ? '<p class="full">This paper has its own interactive page with figures and results.</p>' : '') +
      '<div class="btns">' + btns.join('') + '</div></div></div>';
  }

  function pubHTML(p) {
    const tags = (p.project ? '<span class="tag-s live">Interactive page</span>' : '') + p.tags.map(t => '<span class="tag-s">' + esc(t) + '</span>').join('');
    return '<article class="pub" id="' + p.id + '">' +
      '<button class="pub-head" aria-expanded="false" aria-controls="pn-' + p.id + '">' +
      thumbEl(p, 'thumb') +
      '<span><h3 class="pub-title">' + esc(p.title) + '</h3><p class="pub-authors">' + mine(p.authors) + '</p>' +
      '<p class="pub-venue">' + esc(p.venue) + '</p><span class="pub-tags">' + tags + '</span></span>' +
      '<span class="chev" aria-hidden="true"></span></button>' +
      '<div class="panel" id="pn-' + p.id + '"><div class="panel-in" data-lazy="1"></div></div></article>';
  }

  function render() {
    const list = $('list'), shown = pubs.filter(matches);
    const years = [...new Set(shown.map(p => p.year))].sort((a, b) => b - a);
    list.innerHTML = years.map(y => '<div class="year"><div class="year-label">' + (y <= 2020 ? '2020 and before' : y) + '</div><div class="pubs">' + shown.filter(p => (y <= 2020 ? p.year <= 2020 : p.year === y)).map(pubHTML).join('') + '</div></div>').join('');
    // 2020 and before: merge duplicate year groups
    const seen = new Set();
    list.querySelectorAll('.year').forEach(el => { const t = el.querySelector('.year-label').textContent; if (t.startsWith('2020 and') ) { if (seen.has(t)) el.remove(); else seen.add(t); } });
    $('empty').hidden = shown.length > 0;
    list.querySelectorAll('canvas[data-art]').forEach(cv => queueArt(cv, pubs.find(p => p.id === cv.dataset.art)));
    paintArts();
    $('featured').hidden = !!(state.q || state.theme);
  }

  function renderFeatured() {
    const f = pubs.filter(p => p.featured);
    $('f-grid').innerHTML = f.map(p => '<button class="f-card" data-open="' + p.id + '">' + thumbEl(p, 'f-img') + '<span class="f-body"><p class="meta">' + p.year + ' · ' + esc(p.venue.split(',')[0]) + '</p><h3>' + esc(p.title) + '</h3></span></button>').join('');
    $('f-grid').querySelectorAll('canvas[data-art]').forEach(cv => queueArt(cv, pubs.find(p => p.id === cv.dataset.art)));
    paintArts();
  }

  function openPub(id, scroll) {
    let el = document.getElementById(id);
    if (!el) { state.q = ''; state.theme = null; $('q').value = ''; syncChips(); render(); el = document.getElementById(id); }
    if (!el) return;
    toggle(el, true);
    if (scroll) { const y = el.getBoundingClientRect().top + window.scrollY - 110; window.scrollTo({ top: y, behavior: 'smooth' }); }
  }
  function toggle(el, force) {
    const head = el.querySelector('.pub-head'), panel = el.querySelector('.panel'), inner = el.querySelector('.panel-in');
    const open = force !== undefined ? force : head.getAttribute('aria-expanded') !== 'true';
    if (open && inner.dataset.lazy) {
      const p = pubs.find(x => x.id === el.id); inner.innerHTML = panelHTML(p); delete inner.dataset.lazy;
      inner.querySelectorAll('canvas[data-art]').forEach(cv => queueArt(cv, p)); paintArts();
    }
    head.setAttribute('aria-expanded', open ? 'true' : 'false');
    panel.classList.toggle('open', open);
    if (open) history.replaceState(null, '', '#' + el.id); else if (location.hash === '#' + el.id) history.replaceState(null, '', location.pathname);
  }

  function syncChips() {
    document.querySelectorAll('.chip').forEach(b => b.setAttribute('aria-pressed', String((b.dataset.t || null) === state.theme || (!b.dataset.t && !state.theme))));
  }

  /* ---------- init ---------- */
  fetch('data/publications.json').then(r => r.json()).then(data => {
    pubs = data.sort((a, b) => b.year - a.year);
    const counts = {}; pubs.forEach(p => p.tags.forEach(t => { counts[t] = (counts[t] || 0) + 1; }));
    $('chips').innerHTML = '<button class="chip" aria-pressed="true">All</button>' + THEMES.filter(t => counts[t]).map(t => '<button class="chip" data-t="' + t + '" aria-pressed="false">' + t + '</button>').join('');
    $('chips').addEventListener('click', e => { const b = e.target.closest('.chip'); if (!b) return; state.theme = b.dataset.t || null; syncChips(); render(); });
    $('q').addEventListener('input', e => { state.q = e.target.value.trim().toLowerCase(); render(); });
    $('list').addEventListener('click', e => {
      const cite_ = e.target.closest('[data-cite]');
      if (cite_) { const p = pubs.find(x => x.id === cite_.dataset.cite); navigator.clipboard && navigator.clipboard.writeText(cite(p)); cite_.textContent = 'Copied'; setTimeout(() => { cite_.textContent = 'Copy citation'; }, 1600); return; }
      const h = e.target.closest('.pub-head'); if (h) toggle(h.closest('.pub'));
    });
    $('f-grid').addEventListener('click', e => { const c = e.target.closest('[data-open]'); if (c) openPub(c.dataset.open, true); });
    renderFeatured(); render();
    if (location.hash.length > 1) openPub(location.hash.slice(1), true);
    let rt; window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { document.querySelectorAll('canvas[data-art]').forEach(cv => queueArt(cv, pubs.find(p => p.id === cv.dataset.art))); paintArts(); }, 200); });
    $('featured').hidden = false;
  });
})();
