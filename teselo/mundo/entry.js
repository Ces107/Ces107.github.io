// Teselo 1.9.0 «"Ciudad" opens on the block you built»: the picture on Inicio's button grows into this page (game/street-city.js) and the
// camera stands where that picture was; then it pulls back over the city. On the first visit it says whose block that is, and an arrow
// points at the block next door, the one the green button plays. HQ: city.entry.mine.
// L10 I6: the city opens on that block and stays there, whole and in the middle (rest()); the block next door has a ring and no words.
//   M.entry = { block(), rest(k), near(), start(), again(), settle(), turn(), next(), drop() }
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
  // where the camera stays over the block: whole, with its neighbours round it. The picture of the way in goes to the same place (game/street-city.js rest)
  function rest(k0) {
    const e = shown(), k = k0 || block() || here(e);
    if (!k) return null;
    const h = M.home(), m = M.mid(k);
    if (here(e) && e.rest && e.rest.b === k.i && Math.hypot(e.rest.x - m[0], e.rest.y - m[1]) < 300) return { ...h, x: e.rest.x, y: e.rest.y, z: e.rest.z };   // else the map's own numbers
    const least = Math.max(M.W / 900, M.H / 800), wide = (k.x1 - k.x0) * Math.cos(0.62) + (k.y1 - k.y0) * Math.sin(0.62);
    return { ...h, x: m[0], y: m[1], z: Math.max(least, Math.min(2.2, M.W * 0.34 / (wide || 1))) };
  }
  // «3 manzanas tuyas» touched: the last one, and with another touch the next of theirs
  let turned = null;
  function turn() {
    const own = M.play.filter((k) => M.own(k)), last = block() || own[0];
    if (!own.length || M.scene !== 'map') return false;
    const l = [last, ...own.filter((k) => k !== last)].filter((k) => M.own(k)), c = rest(turned || last), there = !!c && Math.hypot(M.cam.x - c.x, M.cam.y - c.y) * M.cam.z < 60;
    if (there) turned = l[(l.indexOf(turned || last) + 1) % l.length];
    else if (!l.includes(turned)) turned = l[0];
    const to = rest(turned);
    if (to) M.fly(to, null, calm() ? 1 : 500);
    return true;
  }
  // the camera over the block, in the map's own slant -> whether there is one
  function near() {
    const k = here(shown()) || block();
    if (!k) return false;
    Object.assign(M.cam, M.home(), close(k));
    return true;
  }

  // ---------- a plate over a block that goes with the map ----------
  let tag = null, at = null, door = null;   // door: the block next door, which has the ring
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
  function drop() {
    if (tag || door) M.kick();
    if (tag) tag.remove();
    tag = null; at = null; door = null;
  }
  const tall = (k) => Math.max(0, ...(k.b || []).map((i) => (M.C.B[i] ? M.C.B[i].h : 0)));
  function follow() {
    if (door && M.scene === 'map') ring(M.g, door);
    if (!tag || !at) return false;
    const m = M.mid(at), s = M.styleOf(at), up = tall(at) * (s && typeof s.h === 'number' ? s.h : 0.22), half = tag.firstChild.offsetWidth / 2 + 19;
    const foot = M.P(m[0], m[1], 0), deep = M.P(m[0], m[1], up)[1];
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

  // 1.8.F: the camera stays over the block until the whole city is painted (4 s at most): going away before it showed a piece of map on green
  function wide(f) {
    const t0 = performance.now(), look = () => { if (M.scene !== 'map') return; if (M.painted() || performance.now() - t0 > 4000) f(); else { M.kick(); setTimeout(look, 60); } };
    look();
  }

  // ---------- the first visit ----------
  const next = () => (M.first && M.first.first ? M.first.first() : null);   // the block the tour offers: it touches mine (first.js beside())
  function point() {
    const k = block() ? next() : null;
    if (!k || M.scene !== 'map' || M.ftue.step !== 'duel') { drop(); return; }
    drop();
    door = k;       // the ring says which; «Batalla» at the foot plays it, and a touch on the block itself
    M.kick();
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
      setTimeout(() => wide(() => M.fly(both(k), () => {
        if (M.ftue.step === 'fly') M.ftue.done(next() ? 'fly' : 'all');
        point();
        if (M.first && M.first.paint) M.first.paint();
      }, calm() ? 1 : OUT)), READ);
    });
    return true;
  }
  // the picture of the way in ended a little aside (it had no more city on that side): the rest of the way, once all of it is painted
  function settle() {
    const to = M.ftue.step === 'done' && here(shown()) ? rest() : null, { x, y, z } = M.cam;
    if (!to || Math.hypot(to.x - x, to.y - y) * z < 24) return;
    wide(() => { if (M.cam.x === x && M.cam.y === y && M.cam.z === z) M.fly(to, null, calm() ? 1 : 700); });
  }
  // every visit after it. In the middle of the tour: from the same picture back until the block stands whole among its neighbours; a finger takes the map at any moment
  function again() {
    const e = shown();
    const r = M.ftue.step === 'done' && !(e && e.go) ? rest() : null;
    if (r) { Object.assign(M.cam, r); M.kick(); point(); return; }   // no picture of the city to come out of: it opens where it stays, a fade and nothing else
    if (!here(e) || !near()) { point(); return; }
    M.whenSeen(() => {
      if (M.scene !== 'map' || e.go) return;            // «Ver en la ciudad»: it stays by the block
      const { x, y, z } = M.cam;
      wide(() => { if (M.cam.x === x && M.cam.y === y && M.cam.z === z) M.fly(rest() || M.home(), M.ftue.step === 'duel' ? point : null, calm() ? 1 : OUT); else point(); });   // a finger has taken the map: it stays where it is
    });
  }

  M.entry = { block, rest, near, start, again, settle, turn, next, drop, ring, points: () => !!door };
  M.on('boot', () => { M.layers.over.unshift(follow); });
  M.on('scene', () => { if (M.scene === 'duel') drop(); });
  M.on('city:leave', drop);
  M.on('duel:done', (e) => { if (!(e && e.won)) point(); });   // lost or left: the same block again
})();
