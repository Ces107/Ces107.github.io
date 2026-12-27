// Which real house goes in which place of the body, and how it lies there.
const LayoutLib = (() => {
  'use strict';
  // name, part, centre, room (units of a body 1.56 high), how it may lie: 1 upright, 0 any way
  const SLOTS = [
    ['footL', [0, -.05, -.02], [.18, .1, .16], 0], ['footL', [0, -.05, .115], [.19, .1, .16], 0], ['footR', [0, -.05, -.02], [.18, .1, .16], 0], ['footR', [0, -.05, .115], [.19, .1, .16], 0],
    ['legLL', [0, -.21, 0], [.16, .16, .17], 0], ['legLL', [0, -.07, 0], [.17, .16, .17], 0], ['legLR', [0, -.21, 0], [.16, .16, .17], 0], ['legLR', [0, -.07, 0], [.17, .16, .17], 0],
    ['legUL', [0, -.215, 0], [.17, .16, .18], 0], ['legUL', [0, -.07, 0], [.18, .17, .2], 0], ['legUR', [0, -.215, 0], [.17, .16, .18], 0], ['legUR', [0, -.07, 0], [.18, .17, .2], 0],
    ['torso', [.085, .045, 0], [.18, .15, .22], 1], ['torso', [-.085, .045, 0], [.18, .15, .22], 1], ['torso', [0, .165, .085], [.24, .14, .16], 1], ['torso', [0, .165, -.08], [.24, .14, .16], 1], ['torso', [.15, .245, 0], [.15, .15, .2], 1], ['torso', [-.15, .245, 0], [.15, .15, .2], 1], ['torso', [0, .315, .085], [.2, .16, .15], 1], ['torso', [0, .325, -.075], [.24, .16, .15], 1],
    ['armUL', [0, -.1, 0], [.13, .19, .13], 0], ['armLL', [0, -.13, 0], [.13, .2, .13], 0], ['armUR', [0, -.1, 0], [.13, .19, .13], 0], ['armLR', [0, -.13, 0], [.13, .2, .13], 0],
    ['head', [.085, .085, .02], [.18, .17, .24], 1], ['head', [-.085, .085, .02], [.18, .17, .24], 1], ['head', [.085, .235, .01], [.18, .16, .24], 1], ['head', [-.085, .235, .01], [.18, .16, .24], 1], ['head', [0, .18, -.13], [.28, .22, .14], 1]];
  const HEART = 18;   // the chest: the player's own house
  const PERM = [[0, 1, 2], [2, 1, 0], [0, 2, 1], [1, 2, 0], [2, 0, 1], [1, 0, 2]];   // house axis that goes along x, y, z of the part
  // the outline seen along each of its walls: the narrowest box that holds it
  function boxAt(p, i) {
    const b = p[(i + 1) % p.length], a = p[i], t = Math.atan2(b[1] - a[1], b[0] - a[0]), c = Math.cos(-t), n = Math.sin(-t); let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (const q of p) { const x = q[0] * c - q[1] * n, y = q[0] * n + q[1] * c; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    return { A: (x1 - x0) * (y1 - y0), t, w: x1 - x0, d: y1 - y0, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
  }
  function house(raw) {   // raw: [height, x, y, x, y ...] metres on the map
    const p = []; for (let i = 1; i < raw.length; i += 2) { p.push([raw[i], raw[i + 1]]); }
    let s = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { s += p[j][0] * p[i][1] - p[i][0] * p[j][1]; }
    if (s < 0) { p.reverse(); }
    const area = Math.abs(s / 2);
    let best = null; for (let i = 0; i < p.length; i++) { const b = boxAt(p, i); if (!best || b.A < best.A - .5) { best = b; } }
    const c = Math.cos(best.t), n = Math.sin(best.t); return { p, area, h: raw[0], vol: area * raw[0], t: best.t, w: best.w, d: best.d, c: [best.cx * c - best.cy * n, best.cx * n + best.cy * c] };
  }
  const scaleOf = H => Math.cbrt(H.reduce((a, h) => a + h.vol, 0) / .145);
  function lie(sl, dim) {   // the way a house lies that fills its room best
    let b = null;
    for (const P of PERM) {
      if (sl[3] && P[1] !== 1) { continue; }
      let bad = P[1] === 1 ? 0 : .05; for (let k = 0; k < 3; k++) { bad += Math.max(0, dim[P[k]] - sl[2][k]) ** 2 * 60 + Math.max(0, sl[2][k] - dim[P[k]]) ** 2 * 12; }
      if (!b || bad < b.bad) { b = { bad, P }; }
    }
    return b.P;
  }
  const still = (a, e) => e === 1 && a.part.startsWith('foot');   // the feet stay on the ground
  function apart(a, b) {   // two neighbours that overlap slide away from each other along the easiest way
    if (a.part !== b.part) { return; }
    let k = 0, o = 9; for (let e = 0; e < 3; e++) { const g = (a.s[e] + b.s[e]) * .43 - Math.abs(a.c[e] - b.c[e]); if (g < o) { o = g; k = e; } }
    if (o > 0 && !still(a, k)) { const d = Math.sign(a.c[k] - b.c[k] || 1) * o * .12; a.c[k] += d; b.c[k] -= d; }
  }
  function back(a) {   // and each one keeps near its own place
    const h = SLOTS[a.slot][1]; if (a.slot === HEART) { a.c = [...h]; return; }
    for (let e = 0; e < 3; e++) { if (!still(a, e)) { a.c[e] += (h[e] - a.c[e]) * .05; } }
  }
  // assign[slot] = house index. Returns the lumps for the physics and the place of every house
  function build(H, assign) {
    const S = scaleOf(H), lumps = [], place = [];
    SLOTS.forEach((sl, i) => {
      const h = H[assign[i]], dim = [h.w / S, h.h / S, h.d / S], P = lie(sl, dim), s = P.map(k => dim[k]), c = [...sl[1]]; if (sl[0].startsWith('foot')) { c[1] = -.1 + s[1] / 2; }
      place.push({ slot: i, house: assign[i], part: sl[0], P, c, s, S, fill: h.vol / (h.w * h.d * h.h), vol: h.vol });
    });
    for (let it = 0; it < 60; it++) { for (let i = 0; i < place.length; i++) { for (let j = i + 1; j < place.length; j++) { apart(place[i], place[j]); } back(place[i]); } }
    for (const a of place) { lumps.push({ part: a.part, m: a.vol, c: a.c, s: a.s }); }
    return { S, lumps, place };
  }
  return () => ({ SLOTS, HEART, house, build, scaleOf });
})();
if (typeof module !== 'undefined') { module.exports = LayoutLib; }
