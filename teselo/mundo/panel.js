// Teselo 1.9.0 «Ciudad», SHEETS: what every panel of the city shares. The title on its ribbon with the sticker beside it, the
// purse that stays lit over the panel (coins fly to it and its number counts), the picture before a notice, and the player's
// own street drawn as a small lit model (the block's panel, the shop, the album). Looks: skin190.css.
// API: M.panel = { head, street, card, grow, count, say, burst }. meta.js and the others work without it (node tests).
'use strict';
(function () {
  const M = window.M;
  if (!M) return;
  if (M.loaded) M.loaded.push('panel');
  const T = (es, en, pt) => M.T(es, en, pt);
  const $ = (id) => document.getElementById(id);
  const still = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const el = (tag, cls) => Object.assign(document.createElement(tag), { className: cls || '' });

  // ---------------- the head: the ribbon with the title, the sticker on its left, room for the close on its right ----------------
  const OWN = '.ro-head h2, .ro-gym-top h2, .du-won';   // these pages lay their title out themselves
  const NAMED = { 'v151-moresheet': () => T('Más', 'More', 'Mais') };
  function sizeOf(text) {
    const n = text.length;
    if (n > 30) return ' sk-s3';
    if (n > 21) return ' sk-s2';
    return n > 14 ? ' sk-s1' : '';
  }
  // the h2 of the panel; «Más» has none of its own: null = this panel has no title
  function titleOf(d) {
    const h = d.querySelector('h2'), name = h ? '' : Object.keys(NAMED).find((c) => d.classList.contains(c));
    if (h || !name) return h;
    const made = el('h2');
    made.textContent = NAMED[name]();
    return made;
  }
  // the small words inside the title go under the ribbon, on the paper
  function subUnder(d, h) {
    const sub = h.querySelector('small');
    if (!sub) return;
    sub.remove();
    const p = el('p', 'sk-sub'), at = h.parentElement && h.parentElement !== d ? h : d.firstChild;
    p.textContent = sub.textContent;
    at.before(p);
  }
  function head(d, cls) {
    if (!d || d.querySelector(':scope > .sk-h')) return;
    const h = titleOf(d);
    if (!h) d.classList.add('sk-noh');
    if (!h || h.matches(OWN)) return;
    const box = el('div', 'sk-h' + (cls ? ' ' + cls : '')), up = h.parentElement, from = up && up.matches('.wo-head, .tm-head') ? up : null;
    const pic = (from || h).querySelector('img'), dot = from && !pic ? from.querySelector('i') : null;
    if (pic) { pic.className = 'sk-st'; box.append(pic); }
    if (dot) h.prepend(dot);
    if (from) { from.before(h); from.remove(); }
    h.classList.add('sk-rb');
    subUnder(d, h);
    h.className += sizeOf(h.textContent.trim());
    box.append(h);
    d.prepend(box);
    closeAt();
  }

  // the round close stays 14 px under the panel's edge when the panel grows after it opened (a list that arrives)
  function closeAt() {
    const s = $('sheet'), x = s && s.querySelector('.lk-x'), h = s && s.firstElementChild ? s.firstElementChild.offsetHeight : 0;
    if (x && h) x.style.bottom = h + 'px';
  }
  // a title in two lines: the ribbon ends where its words end
  function snug(d) {
    const h = d.querySelector(':scope > .sk-h > .sk-rb');
    if (!h || !h.offsetWidth || !document.createRange) return;
    const r = document.createRange();
    r.selectNodeContents(h);
    // a street name of up to 24 letters stays on one line if a slightly smaller letter is enough
    const big = Math.round(Number.parseFloat(getComputedStyle(h).fontSize)) || 21, two = h.offsetHeight > big * 2;
    if (two && h.textContent.trim().length <= 24) {
      let px = big;
      while (px > 18 && h.offsetHeight > px * 2) { px--; h.style.fontSize = px + 'px'; }
      if (h.offsetHeight > px * 2) h.style.fontSize = '';
    }
    const k = h.getBoundingClientRect().width / h.offsetWidth || 1, w = Math.ceil(r.getBoundingClientRect().width / k) + 38;
    if (w > 150 && w < h.offsetWidth - 6) { h.style.boxSizing = 'border-box'; h.style.width = w + 'px'; }
  }
  // «Cobrar el doble ▶ +200» on one line: the words get smaller until they fit, down to 17 px
  function oneLine(d) {
    for (const b of d.querySelectorAll(':scope > button.mu-g')) {
      if (b.children.length < 2 || !b.clientWidth) continue;
      b.classList.add('sk-1');
      const over = () => [...b.children].reduce((w, c) => w + c.offsetWidth + 9, 15) > b.clientWidth;   // its gaps and its sides
      let px = Math.round(Number.parseFloat(getComputedStyle(b).fontSize) || 24);
      while (over() && px > 17) { px--; b.style.fontSize = px + 'px'; }
      if (over()) b.classList.remove('sk-1');
    }
  }
  // the second buttons: two in a row when their words need the room (look.js puts up to three), an odd one alone; and a panel
  // with no green button and many cream ones shows them the same way, not as a tall pile
  function twoByTwo(d) {
    const all = [...d.children].filter((b) => b.tagName === 'BUTTON' && !b.classList.contains('lk-off')), main = all.some((b) => b.classList.contains('mu-g'));
    const l = main ? all.filter((b) => b.classList.contains('v151-2nd')) : all;
    if (l.length < 3 || !l.some((b) => b.textContent.trim().length > 16)) return;
    l.forEach((b, j) => {
      const alone = j === l.length - 1 && j % 2 === 0;
      b.classList.add('v151-2nd');
      b.style.setProperty('--v151-n', alone ? '1' : '2');
      b.style.marginRight = alone || j % 2 ? '0' : '8px';
    });
  }
  // the stickers of the panels, read once the map is quiet: the first panel opens with its pictures in place
  const FIRST = ['city/chest', 'city/coin', 'city/pile', 'city/rent', 'city/shield', 'city/crane', 'city/star', 'city/album', 'city/shop', 'city/crown', 'city/bell', 'city/team', 'city/gift', 'robots/calm', 'robots/fierce', 'hero/trophy', 'duel/lock'];
  const kept = [];
  function warm() {
    if (kept.length) return;
    FIRST.forEach((n, j) => setTimeout(() => { const im = new Image(); im.decoding = 'async'; im.src = 'art/' + n + '.webp'; kept.push(im); }, 2500 + j * 80));
  }

  // ---------------- numbers that count ----------------
  const num = (n) => Math.round(n).toLocaleString(M.EN ? 'en' : 'es', { useGrouping: 'always' });
  const runs = new WeakMap();
  function count(e, from, to, ms, pre) {
    if (!e) return;
    const p = pre || '', id = (runs.get(e) || 0) + 1, t0 = performance.now(), len = ms || 520;
    runs.set(e, id);
    if (from === to || still()) { e.textContent = p + num(to); return; }
    const step = (now) => {
      if (runs.get(e) !== id) return;
      const u = Math.max(0, Math.min(1, (now - t0) / len)), v = 1 - (1 - u) ** 3;
      e.textContent = p + num(from + (to - from) * v);
      if (u < 1) requestAnimationFrame(step);
    };
    e.textContent = p + num(from);
    requestAnimationFrame(step);
  }

  // ---------------- the purse over the panel, in the very place of the map's own pill ----------------
  let purse = null, shown = 0, mapPill = null;
  function purseMake() {
    if (purse || !$('sheet')) return purse;
    purse = el('button', 'sk-purse');
    purse.type = 'button';
    purse.hidden = true;
    purse.setAttribute('aria-label', T('Comprar monedas', 'Buy coins', 'Comprar moedas'));
    purse.append(el('i', 'me-c'), el('b'));
    purse.addEventListener('click', (ev) => {
      ev.stopPropagation();
      if (!M.B || !M.B.shop || document.body.classList.contains('fi-no-shop')) return;
      if (M.sfx) M.sfx('tap');
      M.closeSheet();
      if (!M.money || !M.money.buy(M.coins() + 1, 'purse')) M.B.shop();
    });
    $('sheet').append(purse);
    return purse;
  }
  function purseUp(d) {
    const pill = document.querySelector('.mu-coins'), r = pill && M.under === 'map' ? pill.getBoundingClientRect() : null;
    if (!purseMake()) return;
    purse.hidden = !r || !r.width || innerHeight - d.offsetHeight < r.bottom;   // a panel as tall as the screen has no room for it
    if (purse.hidden) return;
    purse.style.top = r.top + 'px';
    purse.style.right = Math.max(0, innerWidth - r.right) + 'px';
    purse.style.minWidth = r.width + 'px';
    purse.classList.toggle('sk-plus', !!(M.B && M.B.shop) && !document.body.classList.contains('fi-no-shop'));
    shown = M.coins();
    count(purse.lastChild, shown, shown);
    if (!M.look) return;
    if (M.look.coinTarget !== purse) mapPill = M.look.coinTarget;
    M.look.coinTarget = purse;
  }
  function purseDown() { if (M.look && M.look.coinTarget === purse) M.look.coinTarget = mapPill; }
  let landT = 0;
  function purseCoins() {
    if (!purse || purse.hidden || !M.sheetOpen()) return;
    clearTimeout(landT);
    const to = M.coins();
    // won coins fly first, and the number counts as they land; a price goes at once
    landT = setTimeout(() => { count(purse.lastChild, shown, to); shown = to; }, to > shown ? 620 : 0);
  }

  // ---------------- a notice with its picture: say('+155 monedas', 'city/chest') ----------------
  const pics = new Map();
  function say(text, art, ms) {
    if (art) { pics.set(text, art); if (pics.size > 30) pics.delete(pics.keys().next().value); }
    M.toast(text, ms || 2000);
  }
  function sayWatch() {
    const t = $('toast'), MO = window['MutationObserver'];
    if (!t || !MO) return;
    new MO(() => {
      const art = pics.get(t.textContent);
      t.classList.toggle('sk-tp', !!art);
      if (!art || (t.firstChild && t.firstChild.nodeName === 'IMG')) return;
      const im = el('img', 'sk-ti');
      im.alt = '';
      im.src = 'art/' + art + '.webp';
      t.prepend(im);
    }).observe(t, { childList: true });
  }

  // ---------------- a burst of stars and sparks from the middle of e ----------------
  function burst(e, art, n) {
    if (!e || !e.animate || still()) return;
    const r = e.getBoundingClientRect(), root = $('sheet');
    if (!r.width || !root) return;
    for (let j = 0; j < (n || 10); j++) {
      const p = el('img', 'sk-bit'), a = (j + 0.5) / (n || 10) * 6.2832 + 0.4 * Math.random(), far = 70 + 60 * Math.random(), z = 0.6 + 0.6 * Math.random();
      p.alt = '';
      p.src = 'art/' + (art || 'city/star') + '.webp';
      p.style.left = r.left + r.width / 2 + 'px'; p.style.top = r.top + r.height / 2 + 'px';
      root.append(p);
      const x = Math.cos(a) * far, y = Math.sin(a) * far * 0.8;
      window.TzEnds.after(p.animate([{ transform: 'translate(-50%,-50%) scale(.2)', opacity: 1 }, { transform: 'translate(calc(-50% + ' + x + 'px), calc(-50% + ' + y + 'px)) scale(' + z + ') rotate(' + (a * 40) + 'deg)', opacity: 1, offset: 0.55, easing: 'ease-in' },
        { transform: 'translate(calc(-50% + ' + x * 1.15 + 'px), calc(-50% + ' + (y + 70) + 'px)) scale(' + z * 0.5 + ') rotate(' + (a * 70) + 'deg)', opacity: 0 }], { duration: 820 + 200 * Math.random(), easing: 'cubic-bezier(.15,.8,.4,1)' }), () => p.remove(), 'stars');
    }
  }

  // ---------------- the street as a small lit model: pavements, houses with windows, one light from above left ----------------
  const RGB = new Map();
  function rgb(c) {
    let v = RGB.get(c);
    if (!v) { const n = /^#[0-9a-f]{6}$/i.test(c) ? Number.parseInt(c.slice(1), 16) : 0xefe4cb; v = [n >> 16, (n >> 8) & 255, n & 255]; RGB.set(c, v); }
    return v;
  }
  const mix = (c, to, u) => { const a = rgb(c), b = rgb(to); return 'rgb(' + a.map((v, i) => Math.round(v + (b[i] - v) * u)).join(',') + ')'; };
  const px = (p) => (p[0] - p[1]) * 0.866, py = (p) => (p[0] + p[1]) * 0.5;   // the map's own slant
  const PLAIN = '#efe4cb', ROAD = '#a9c4c4', ROAD_L = '#c4d9d3', PAVE = '#f6f0dd', PAVE_D = '#cfc7ac', LOCKED = '#dccba6', SHADE = '#3b2f4a', SUN = '#fff3d0';
  const housesOf = (k) => (k.b || []).map((i) => M.C.B[i]).filter((b) => b && b.p && b.p.length > 2);
  function boxOf(l) {
    const r = { x0: 1e9, x1: -1e9, y0: 1e9, y1: -1e9, h: 8 };
    for (const b of l) {
      r.h = Math.max(r.h, b.h || 8);
      for (const p of b.p) { const x = px(p), y = py(p); r.x0 = Math.min(r.x0, x); r.x1 = Math.max(r.x1, x); r.y0 = Math.min(r.y0, y); r.y1 = Math.max(r.y1, y); }
    }
    return r;
  }
  function pathOf(g, q, dy) { g.beginPath(); q.forEach((p, j) => { if (j) g.lineTo(p[0], p[1] + dy); else g.moveTo(p[0], p[1] + dy); }); g.closePath(); }
  // the block's outline in screen points: what its pavement runs around
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  function half(l) {
    const o = [];
    for (const q of l) {
      while (o.length > 1 && cross(o[o.length - 2], o[o.length - 1], q) <= 0) o.pop();
      o.push(q);
    }
    o.pop();
    return o;
  }
  function hull(ps) {
    const p = ps.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    return p.length < 3 ? p : [...half(p), ...half([...p].reverse())];
  }
  function area(q) { let s = 0; for (let j = 0; j < q.length; j++) { const a = q[j], b = q[(j + 1) % q.length]; s += a[0] * b[1] - b[0] * a[1]; } return s; }
  function windows(g, a, z, up, lit) {
    const len = Math.hypot(z[0] - a[0], z[1] - a[1]);
    if (len < 9 || up < 13) return;
    g.strokeStyle = lit ? 'rgba(255,252,236,.62)' : 'rgba(255,238,196,.34)';
    g.lineWidth = 3;
    g.setLineDash([2.6, 3.4]);
    for (let y = 7; y < up - 3; y += 8) {
      const u = 3 / len, v = 1 - u;
      g.beginPath(); g.moveTo(a[0] + (z[0] - a[0]) * u, a[1] + (z[1] - a[1]) * u - y); g.lineTo(a[0] + (z[0] - a[0]) * v, a[1] + (z[1] - a[1]) * v - y); g.stroke();
    }
    g.setLineDash([]);
  }
  function house(g, q, up, col, rich) {
    const ccw = area(q) > 0;
    for (let j = 0; j < q.length; j++) {
      const a = q[j], z = q[(j + 1) % q.length];
      if ((z[0] > a[0]) === ccw || a[0] === z[0]) continue;
      const lit = (z[1] - a[1]) * (z[0] - a[0]) > 0;
      g.fillStyle = lit ? mix(col, SHADE, 0.12) : mix(col, SHADE, 0.36);
      g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(z[0], z[1]); g.lineTo(z[0], z[1] - up); g.lineTo(a[0], a[1] - up); g.closePath(); g.fill();
      if (rich) windows(g, a, z, up, lit);
    }
    pathOf(g, q, -up);
    g.fillStyle = mix(col, SUN, 0.26); g.fill();
    g.strokeStyle = mix(col, '#ffffff', 0.62); g.lineWidth = rich ? 1.3 : 0.7; g.stroke();
  }
  function shadow(g, q, up) {
    g.fillStyle = 'rgba(38,58,66,.17)';
    const dx = up * 0.55, dy = up * 0.2;
    pathOf(g, hull([...q, ...q.map((p) => [p[0] + dx, p[1] + dy])]), 0);
    g.fill();
  }
  function sheetOf(cv, w, h) {
    const r = Math.min(2, window.devicePixelRatio || 1), g = cv.getContext('2d');
    if (cv.width !== Math.round(w * r) || cv.height !== Math.round(h * r)) { cv.width = Math.round(w * r); cv.height = Math.round(h * r); cv.style.width = w + 'px'; cv.style.height = h + 'px'; }
    if (g) { g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, w, h); g.lineJoin = 'round'; }
    return g;
  }
  let near = { k: null, C: null, l: [], z: [] };   // the houses and pavements around a block: kept, the shop paints them at each tap
  function around(k, reach) {
    if (near.k === k && near.C === M.C && near.reach === reach) return near;
    const m = [(k.x0 + k.x1) / 2, (k.y0 + k.y1) / 2], ks = M.C.K.filter((q) => Math.hypot((q.x0 + q.x1) / 2 - m[0], (q.y0 + q.y1) / 2 - m[1]) < reach);
    const l = [];
    for (const q of ks) for (const b of housesOf(q)) l.push({ b, k: q, y: b.p.reduce((s, p) => s + py(p), 0) / b.p.length });
    near = { k, C: M.C, reach, z: ks, l: l.sort((a, b) => a.y - b.y) };
    return near;
  }
  /* street(cv, k, o): the block k in the middle of its street. o: w, h; wide = the share of the width the block takes; as = a
     block shown as mine; col(q) = its one colour (null: its tiles); hf(q) = height factor; tall = the factor that must fit;
     next = the factor of the floor to come, drawn faint; mine(q) */
  function street(cv, k, o) {
    const g = sheetOf(cv, o.w, o.h), own = housesOf(k);
    if (!g || !own.length) return cv;
    const w = o.w, h = o.h, bx = boxOf(own), tall = Math.max(o.tall || 0, o.next || 0, o.hf(k));
    const s = Math.min(w * (o.wide || 0.6) / Math.max(1, bx.x1 - bx.x0), h * 0.6 / Math.max(1, bx.y1 - bx.y0));
    const mid = [(bx.x0 + bx.x1) / 2, (bx.y0 + bx.y1) / 2], unit = Math.min(s * 1.05, h * (o.up || 0.36) / (bx.h * tall)), cy = h * 0.62 + bx.h * tall * unit * 0.24;
    const at = (p) => [(px(p) - mid[0]) * s + w / 2, (py(p) - mid[1]) * s + cy];
    const sky = g.createLinearGradient(0, 0, w * 0.5, h);
    sky.addColorStop(0, ROAD_L); sky.addColorStop(1, ROAD);
    g.fillStyle = sky; g.fillRect(0, 0, w, h);
    const N = around(k, (w + h) / s * 0.75), walk = Math.max(4, 5 * s);
    for (const [dy, col] of [[2.5, PAVE_D], [0, PAVE]]) {
      g.fillStyle = g.strokeStyle = col; g.lineWidth = walk;
      for (const q of N.z) {
        const ps = housesOf(q).flatMap((b) => b.p.map(at));
        if (ps.length < 3) continue;
        pathOf(g, hull(ps), dy);
        g.fill(); g.stroke();
      }
    }
    const mine = (q) => q === k || q === o.as || (o.mine ? o.mine(q) : false), up = (x) => (x.b.h || 8) * unit * (mine(x.k) ? o.hf(x.k) : 0.42);
    const seen = N.l.map((x) => ({ x, q: x.b.p.map(at) })).filter((v) => v.q.some((p) => p[0] > -20 && p[0] < w + 20 && p[1] > -10 && p[1] < h + 60));
    for (const v of seen) shadow(g, v.q, up(v.x));
    for (const v of seen) {
      const own1 = mine(v.x.k);
      house(g, v.q, up(v.x), own1 ? (o.col && o.col(v.x.k)) || v.x.b.c0 || v.x.b.c || PLAIN : PLAIN, own1 && (v.x.k === k || s > 0.9));
    }
    if (o.next > o.hf(k)) ghost(g, own.map((b) => ({ q: b.p.map(at), h: (b.h || 8) * unit, y: py(b.p[0]) })), o.hf(k), o.next);
    return cv;
  }
  // the floor to come: glass over the roofs, with a lit edge
  function ghost(g, l, hf, next) {
    for (const v of l.sort((a, b) => a.y - b.y)) {
      const lo = v.h * hf, hi = v.h * next, ccw = area(v.q) > 0;
      g.fillStyle = 'rgba(255,255,255,.26)';
      for (let j = 0; j < v.q.length; j++) {
        const a = v.q[j], z = v.q[(j + 1) % v.q.length];
        if ((z[0] > a[0]) === ccw) continue;
        g.beginPath(); g.moveTo(a[0], a[1] - lo); g.lineTo(z[0], z[1] - lo); g.lineTo(z[0], z[1] - hi); g.lineTo(a[0], a[1] - hi); g.closePath(); g.fill();
      }
      pathOf(g, v.q, -hi);
      g.fillStyle = 'rgba(255,255,255,.34)'; g.fill();
      g.strokeStyle = 'rgba(255,255,255,.95)'; g.lineWidth = 1.4; g.setLineDash([4, 3]); g.stroke(); g.setLineDash([]);
    }
  }
  // the floor rises: the same picture from height a to height b
  function grow(cv, k, o, a, b, done) {
    const at = (f) => street(cv, k, { ...o, next: 0, hf: (q) => (q === k ? f : o.hf(q)) });
    if (still()) {
      street(cv, k, o);
      if (done) done();
      return;
    }
    const t0 = performance.now(), D = 520;
    const step = (now) => {
      if (!cv.isConnected) return;
      const u = Math.max(0, Math.min(1, (now - t0) / D)), v = 1 + 2.4 * (u - 1) ** 3 + 1.4 * (u - 1) ** 2;   // a small overshoot, like the game's buttons
      if (u < 1) { at(a + (b - a) * v); requestAnimationFrame(step); return; }
      street(cv, k, o);
      if (done) done();
    };
    requestAnimationFrame(step);
  }
  // one block alone on its pavement, for a card. on = in its colours, else as a model still without paint
  function card(k, o) {
    const cv = el('canvas', 'sk-cv'), g = sheetOf(cv, o.w, o.h), own = housesOf(k);
    if (!g || !own.length) return cv;
    const bx = boxOf(own), hf = o.hf || 1, tall = o.h * (o.up || 0.26);
    const s = Math.min((o.w - 14) / Math.max(1, bx.x1 - bx.x0), (o.h - 12 - tall) / Math.max(1, bx.y1 - bx.y0)), mx = (bx.x0 + bx.x1) / 2, my = (bx.y0 + bx.y1) / 2;
    const at = (p) => [(px(p) - mx) * s + o.w / 2, (py(p) - my) * s + o.h / 2 + tall / 2 - 2], up = (b) => Math.max(4, (b.h || 8) / bx.h * tall * hf);
    const l = own.map((b) => ({ b, q: b.p.map(at), y: py(b.p[0]) + py(b.p[Math.floor(b.p.length / 2)]) })).sort((a, b) => a.y - b.y), base = hull(l.flatMap((v) => v.q.map((p) => [...p])));
    for (const [dy, c] of [[3, 'rgba(120,88,40,.28)'], [0, o.on ? '#e9dfc2' : '#efe4c8']]) { g.fillStyle = g.strokeStyle = c; g.lineWidth = 6; pathOf(g, base, dy); g.fill(); g.stroke(); }
    for (const v of l) house(g, v.q, up(v.b), o.on ? o.col || v.b.c0 || v.b.c || PLAIN : LOCKED, false);
    return cv;
  }

  // ---------------- when ----------------
  function opened(e) {
    const s = $('sheet'), d = s && s.firstElementChild, fresh = !document.body.classList.contains('lk-sheet');   // look.js marks the page after this
    if (!d) return;
    head(d, e && e.opt && e.opt.gold ? 'sk-gold' : '');
    d.classList.toggle('sk-in', fresh);
    if (fresh) setTimeout(() => d.classList.remove('sk-in'), 900);
    purseUp(d);
    snug(d);
    setTimeout(closeAt, 60);
    setTimeout(closeAt, 400);
    Promise.resolve().then(() => { oneLine(d); twoByTwo(d); });   // after look.js has said which button is the main one
  }
  M.panel = { head, street, card, grow, count, say, burst, mix };
  if (M.on) {
    M.on('boot', sayWatch);
    M.on('city:loaded', warm);
    M.on('sheet:open', opened);
    M.on('sheet:close', purseDown);
    M.on('coins', purseCoins);
  }
})();
