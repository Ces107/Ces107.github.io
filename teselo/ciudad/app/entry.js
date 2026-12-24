// Teselo 1.9.0 «"Ciudad" opens on the block you built»: the picture on Inicio's button grows into this page (game/street-city.js) and the
// camera stands where that picture was; then it pulls back over the city. On the first visit it says whose block that is, and an arrow
// points at the block next door, the one the green button plays. HQ: city.entry.mine.
//   M.entry = { block(), near(), start(), again(), next(), drop() }
(function () {
  'use strict';
  const M = window.M;
  if (!M) return;
  M.loaded.push('entry');
  const OUT = 1600, READ = 700;   // ms: the way back, and the time to read the label before it
  const T = (es, en, pt) => M.T(es, en, pt);
  const calm = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const on = () => !(M.B && M.B.cfg && M.B.cfg('city.entry.mine', true) === false);
  // the last block my levels built in this city, while it is mine
  function block() {
    if (!M.C || !on()) return null;
    const mine = M.mine();
    let best = null, at = -1;
    for (const i of Object.keys(mine)) {
      const o = mine[i], k = M.C.K[i];
      if (o && o.on && o.st && k && k.pc && (o.t0 || 0) > at) { best = k; at = o.t0 || 0; }
    }
    return best;
  }
  // what Inicio's picture shows: { c: city, b: block, x, y (metres, the middle of the picture), z (px a metre), go } or null
  const shown = () => (M.B && M.B.entry && on() ? M.B.entry() : null);
  const here = (e) => (e && e.c === M.sv.city ? M.C.K[e.b] || null : null);
  function close(k) {
    const e = shown(), m = M.mid(k);
    if (here(e) === k) return { x: e.x, y: e.y, z: e.z };
    return { x: m[0], y: m[1], z: Math.min(6, M.W * 0.85 / Math.hypot(k.x1 - k.x0, k.y1 - k.y0), M.H * 0.5 / (k.y1 - k.y0)) };
  }
  // the camera over the block, in the map's own slant -> whether there is one
  function near() {
    const k = here(shown()) || block();
    if (!k) return false;
    Object.assign(M.cam, M.home(), close(k));
    return true;
  }

  // ---------- a plate over a block that goes with the map ----------
  let tag = null, at = null;
  function plate(cls, k, text, tap) {
    drop();
    const e = document.createElement(tap ? 'button' : 'div'), b = document.createElement('b');
    e.className = 'en-tag mu-onmap ' + cls;
    if (tap) { e.type = 'button'; e.addEventListener('click', (ev) => { ev.stopPropagation(); tap(); }); }
    b.textContent = text;
    e.append(b);
    M.$('ui').appendChild(e);
    tag = e; at = k;
    M.kick();
  }
  function drop() { if (tag) { tag.remove(); M.kick(); } tag = at = null; }
  const tall = (k) => Math.max(0, ...(k.b || []).map((i) => (M.C.B[i] ? M.C.B[i].h : 0)));
  function follow() {
    if (!tag || !at) return false;
    const next = tag.classList.contains('en-next'), m = M.mid(at), s = M.styleOf(at), up = tall(at) * (s && typeof s.h === 'number' ? s.h : 0.22), half = tag.firstChild.offsetWidth / 2 + 19;
    if (next) ring(M.g, at);
    // over its block; under it when mine, with its name over it, stands behind
    const own = next ? block() : null, o = own ? M.mid(own) : m, foot = M.P(m[0], m[1], 0), low = !!own && M.P(o[0], o[1], 0)[1] < foot[1] + 12;
    const deep = low ? Math.max(...corners(at).map((c) => c[1])) + 8 : M.P(m[0], m[1], up)[1];
    tag.classList.toggle('en-low', low);
    tag.style.transform = 'translate(' + Math.round(Math.max(half, Math.min(M.W - half, foot[0]))) + 'px,' + Math.round(Math.max(120, deep)) + 'px)';
    return false;
  }
  // the block the arrow means, with a bright edge on the ground around its houses
  const corners = (k) => (k.b || []).flatMap((i) => (M.C.B[i] ? M.C.B[i].p.map((c) => M.P(c[0], c[1], 0)) : []));
  function hull(pts) {
    const p = pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]), side = (l) => {
      const h = [];
      for (const q of l) {
        while (h.length > 1 && (h[h.length - 1][0] - h[h.length - 2][0]) * (q[1] - h[h.length - 2][1]) - (h[h.length - 1][1] - h[h.length - 2][1]) * (q[0] - h[h.length - 2][0]) <= 0) h.pop();
        h.push(q);
      }
      h.pop();
      return h;
    };
    return side(p).concat(side([...p].reverse()));
  }
  function ring(g, k) {
    const l = hull(corners(k));
    if (!g || l.length < 3) return;
    g.save();
    g.lineJoin = 'round';
    g.beginPath(); l.forEach((q, i) => { if (i) g.lineTo(q[0], q[1]); else g.moveTo(q[0], q[1]); }); g.closePath();
    g.fillStyle = 'rgba(79,192,74,.28)'; g.fill();
    for (const [w, c] of [[9, '#1f7428'], [6, '#ffffff'], [3, '#4fc04a']]) { g.lineWidth = w; g.strokeStyle = c; g.stroke(); }
    g.restore();
  }

  // ---------- the first visit ----------
  const next = () => (M.first && M.first.first ? M.first.first() : null);   // the block the tour offers: it touches mine (first.js beside())
  function point() {
    const k = block() ? next() : null;
    if (!k || M.scene !== 'map' || M.ftue.step !== 'duel') { drop(); return; }
    plate('en-next', k, T('Gana la de al lado', 'Win the one next door', 'Ganhe o do lado'), () => { M.sfx('tap'); M.duelAt(k); });
  }
  // the way back ends where my block and the one next door fill the middle, with the city around them
  function both(k) {
    const h = M.home(), n = next();
    if (!n) return h;
    const x0 = Math.min(k.x0, n.x0), x1 = Math.max(k.x1, n.x1), y0 = Math.min(k.y0, n.y0), y1 = Math.max(k.y1, n.y1);
    return { ...h, x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: Math.max(h.z, Math.min(h.z * 1.8, M.W * 0.8 / Math.hypot(x1 - x0, y1 - y0))) };
  }
  // -> false: no block of my own here, the entrance of always. stay: the whole city is on the screen already (core.js ftueStart)
  function start(stay) {
    const k = block();
    if (!k || (!stay && !near())) return false;
    M.whenSeen(() => {
      plate('en-mine', k, T('La has levantado tú', 'You built this', 'Você construiu'));
      setTimeout(() => M.fly(both(k), () => {
        if (M.ftue.step === 'fly') M.ftue.done(next() ? 'fly' : 'all');
        point();
        if (M.first && M.first.paint) M.first.paint();
      }, calm() ? 1 : OUT), READ);
    });
    return true;
  }
  // every visit after it: from the same picture back to the whole city. A finger takes the map at any moment
  function again() {
    const e = shown();
    if (!here(e) || !near()) { point(); return; }
    M.whenSeen(() => {
      if (M.scene !== 'map' || e.go) return;            // «Ver en la ciudad»: it stays by the block
      M.fly(M.home(), M.ftue.step === 'duel' ? point : null, calm() ? 1 : OUT);
    });
  }

  M.entry = { block, near, start, again, next, drop, ring, points: () => !!tag && tag.classList.contains('en-next') };
  M.on('boot', () => { M.layers.over.unshift(follow); });
  M.on('scene', () => { if (M.scene === 'duel') drop(); });
  M.on('city:leave', drop);
  M.on('duel:done', (e) => { if (!(e && e.won)) point(); });   // lost or left: the same block again
})();
