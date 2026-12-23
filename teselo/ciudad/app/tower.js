// Teselo 1.9.0 «Infinito raises a tower» (game/tower.js): the towers of the best games of Infinito, standing in the city. Where each one stands, how tall it is
// drawn, the painted map's tower, the metres written on its roof. The city in real light has its own (light/tower.js) from the same list.
//   mine: M.B.tower() -> { c: city, b: block, m: metres, f: façade } | null       the others': M.world.tw (world.js, from the city's map) [{ nick, n, b, f }]
//   M.tower = { list: [{ x, y, a: angle, s: half its side, m: metres, h: drawn metres, f, mine, nick, tiers: [[from, to (share of its height), share of its side] ...] }], ver }
// A place: open ground (no house, no road, no water, no block to win) nearest to that player's block; mine first, at the edge of my square when it is large.
// It is worked out on this phone, so two phones agree only on the block beside which a tower stands.
(function () {
  'use strict';
  const M = window.M;
  if (!M || !M.layers) return;
  M.loaded.push('tower');
  const FA = window.TzFacades, FLOOR = 15, TIERS = 8, PX = 3, FAR = [170, 260, 420], BIG_SQUARE = 1200, GOLD = '#f6c443';
  const W = M.tower = { list: [], ver: 0, gold: GOLD };
  const conf = () => { try { return M.B && M.B.cfg ? M.B.cfg('live.tower', { on: true, m: 3 }) : { on: true, m: 3 }; } catch (e) { return { on: true, m: 3 }; } };
  // true up to 200 m; above, a third: a tower of 800 m would hide the city
  const drawn = (m) => (m <= 200 ? m : 200 + (m - 200) * 0.3);
  // it steps back every 15 floors, eight times at most
  function tiersOf(floors) {
    const n = Math.max(1, floors), each = Math.max(FLOOR, Math.ceil(n / TIERS / FLOOR) * FLOOR), c = Math.ceil(n / each), o = [];
    for (let i = 0; i < c; i++) o.push([i * each / n, Math.min(1, (i + 1) * each / n), 1 - 0.56 * i / Math.max(3, c - 1)]);
    if (o.length > 1 && o[c - 1][1] - o[c - 1][0] < 0.08) { o.pop(); o[c - 2][1] = 1; }   // two floors alone on the top are no storey
    return o;
  }

  // ---------------- open ground ----------------
  /* the whole city on a small picture, three metres a point: what cannot be built on is painted, `half` metres wider than it is. 1 free, 2 free and good:
     a yard, a park or a square, never a block that can be won */
  let ground = { C: null, by: new Map() };
  function mask(half) {
    const C = M.C;
    if (ground.C !== C) ground = { C, by: new Map() };
    if (ground.by.has(half)) return ground.by.get(half);
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const k of C.K) { x0 = Math.min(x0, k.x0); y0 = Math.min(y0, k.y0); x1 = Math.max(x1, k.x1); y1 = Math.max(y1, k.y1); }
    const w = Math.min(1400, Math.ceil((x1 - x0) / PX)), h = Math.min(1400, Math.ceil((y1 - y0) / PX)), c = document.createElement('canvas'), wide = 2 * half + 3, G = C.G;
    c.width = w; c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.setTransform(1 / PX, 0, 0, 1 / PX, -x0 / PX, -y0 / PX); g.lineJoin = g.lineCap = 'round';
    const line = (l, from, per) => { for (let i = from; i + 1 < l.length; i += 2) { if (i === from) g.moveTo(l[i] / per, l[i + 1] / per); else g.lineTo(l[i] / per, l[i + 1] / per); } };
    const hull = (k) => (M.look && M.look.hullOf ? M.look.hullOf(k.i) : []), shapes = (list, from, per) => { g.beginPath(); for (const l of list) { line(l, from, per); g.closePath(); } };
    g.fillStyle = '#0f0'; shapes(C.K.filter((k) => !k.pc).map(hull), 0, 1); g.fill('nonzero');
    if (G) { shapes([...G.g, ...G.s], 0, 10); g.fill('nonzero'); }
    g.fillStyle = g.strokeStyle = '#f00'; g.lineWidth = wide;
    const shut = (list, from, per) => { shapes(list, from, per); g.fill('nonzero'); g.stroke(); };
    shut(C.K.filter((k) => k.pc).map(hull), 0, 1);
    if (G) {
      shut(G.w, 0, 10);
      const by = new Map();
      for (const r of G.r) { if (!by.has(r[0])) by.set(r[0], []); by.get(r[0]).push(r); }
      for (const [m, l] of by) { g.beginPath(); for (const r of l) line(r, 2, 10); g.lineWidth = m + wide; g.stroke(); }
    } else { shapes(C.K.map(hull), 0, 1); g.lineWidth = 22; g.stroke(); }   // no streets in the data: the ground round each block is road
    g.lineWidth = wide; g.beginPath();
    for (const b of C.B) if (b && b.p) { b.p.forEach((q, i) => { if (i) g.lineTo(q[0], q[1]); else g.moveTo(q[0], q[1]); }); g.closePath(); }
    g.fill('nonzero'); g.stroke();
    const d = g.getImageData(0, 0, w, h).data, o = new Uint8Array(w * h);
    for (let i = 0; i < o.length; i++) o[i] = d[i * 4] ? 0 : d[i * 4 + 1] > 200 ? 2 : 1;
    c.width = 0;
    const m = { o, w, h, x0, y0 };
    ground.by.set(half, m);
    return m;
  }
  function nearest(x, y, half, far, good, taken, not) {
    const m = mask(half), i0 = Math.round((x - m.x0) / PX), j0 = Math.round((y - m.y0) / PX), r = Math.ceil(far / PX);
    let bd = r * r, at = null;
    for (let j = Math.max(1, j0 - r); j <= Math.min(m.h - 2, j0 + r); j++) for (let i = Math.max(1, i0 - r); i <= Math.min(m.w - 2, i0 + r); i++) {
      const d = (i - i0) * (i - i0) + (j - j0) * (j - j0);
      if (d >= bd || m.o[j * m.w + i] < (good ? 2 : 1)) continue;
      const X = m.x0 + (i + 0.5) * PX, Y = m.y0 + (j + 0.5) * PX;
      if (taken.some((t) => Math.hypot(t.x - X, t.y - Y) < t.s * 1.5 + half * 1.5 + 6) || (not && (M.scape.inside(not, X, Y) || M.scape.edgeDist(not, X, Y) < half * 1.42 + 1))) continue;
      bd = d; at = { x: X, y: Y };
    }
    return at;
  }
  // a wide place not far, else a narrower one further away
  function spot(x, y, want, taken, not) {
    for (const [n, half] of [want, Math.min(want, 9), Math.min(want, 7)].entries()) { const at = nearest(x, y, half, FAR[n], true, taken, not); if (at) return { ...at, s: half }; }
    const at = nearest(x, y, 6, FAR[2], false, taken, not);
    return at ? { ...at, s: 6 } : null;
  }
  // the way its block looks: along its longest side
  function angleOf(k) {
    const h = M.look && M.look.hullOf ? M.look.hullOf(k.i) : [];
    let best = 0, a = 0;
    for (let i = 0; i + 1 < h.length; i += 2) { const j = (i + 2) % h.length, dx = h[j] - h[i], dy = h[j + 1] - h[i + 1], l = Math.hypot(dx, dy); if (l > best) { best = l; a = Math.atan2(dy, dx); } }
    return a;
  }
  // the square that the player looks after in this city, when it is large (game/square.js keeps a point of it, in metres or in the data's decimetres)
  // -> { x, y, p: its outline }. The tower goes beside it, never on it: a fountain and a carousel stand there
  function squareOf() {
    const q = M.B && M.B.square ? M.B.square(M.sv.city) : null, G = M.C.G;
    if (!q || !G) return null;
    let best = null;
    for (const l of [...G.s, ...G.g]) {
      const p = []; let a = 0, x = 0, y = 0;
      for (let i = 0; i + 1 < l.length; i += 2) p.push([l[i] / 10, l[i + 1] / 10]);
      p.forEach((c, i) => { const d = p[(i + 1) % p.length]; a += c[0] * d[1] - d[0] * c[1]; x += c[0] / p.length; y += c[1] / p.length; });
      if (Math.abs(a) / 2 < BIG_SQUARE) continue;
      const d = Math.min(Math.hypot(x - q.x, y - q.y), Math.hypot(x - q.x / 10, y - q.y / 10));
      if (d < 25 && (!best || d < best.d)) best = { d, x, y, p: [...p, p[0]] };
    }
    return best;
  }

  // ---------------- which ones ----------------
  let key = '', keyC = null, soonT = 0;
  function gather() {
    const o = [], C = M.C, r = conf();
    if (!C || !C.K || r.on === false) return o;
    const mine = M.B && M.B.tower ? M.B.tower() : null;
    if (mine && mine.c === M.sv.city && mine.m > 0) o.push({ mine: true, nick: '', b: C.K[mine.b] ? mine.b : -1, floors: mine.n, m: mine.m, f: mine.f });
    for (const t of (M.world && M.world.tw) || []) if (t && t.n > 0 && C.K[t.b]) o.push({ mine: false, nick: String(t.nick || ''), b: t.b, floors: Math.trunc(t.n), m: Math.round(t.n * r.m), f: t.f });
    return o;
  }
  function read() {
    soonT = 0;
    if (!M.C) return;
    const all = gather(), sq = all.length && all[0].mine ? squareOf() : null, k = JSON.stringify([all, sq && [sq.x, sq.y]]);
    if (k === key && keyC === M.C) return;
    key = k; keyC = M.C;
    const list = [];
    for (const t of all) {
      const K = M.C.K[t.b], at = t.mine && sq ? [sq.x, sq.y] : K ? M.mid(K) : M.ctr, h = drawn(t.m), p = spot(at[0], at[1], Math.round(Math.min(13, 7 + h / 22)), list, t.mine && sq ? sq.p : null);
      if (p) list.push({ ...t, ...p, a: K ? angleOf(K) : 0, h, f: FA && FA.info(t.f) ? t.f : '', tiers: tiersOf(t.floors) });
    }
    if (!list.length && !W.list.length) return;
    W.list = list; W.ver++;
    if (M.look && M.look.retheme) M.look.retheme();         // the painted map again, with them
    if (M.light && M.light.redress) M.light.redress();      // and their façades on the walls of the other
    M.kick();
  }
  const soon = (ms) => { clearTimeout(soonT); soonT = setTimeout(() => { if (M.calm && !M.calm()) { soon(400); return; } try { read(); } catch (e) { M.report('tower', e); } }, ms); };
  M.on('city:leave', () => { clearTimeout(soonT); W.list = []; W.ver++; key = ''; ground = { C: null, by: new Map() }; });
  M.on('city:loaded', () => soon(500));
  M.on('world:sync', () => soon(700));
  M.on('resume', () => soon(300));

  // the four corners of a storey on the ground, w = its share of the side
  W.corners = (t, w, more) => { const s = t.s * w + (more || 0), c = Math.cos(t.a) * s, d = Math.sin(t.a) * s; return [[t.x - c + d, t.y - d - c], [t.x + c + d, t.y + d - c], [t.x + c - d, t.y + d + c], [t.x - c - d, t.y - d + c]]; };

  // ---------------- the painted map: after all the houses, then those in front of it again ----------------
  const depth = (x, y) => x * Math.sin(M.cam.r) + y * Math.cos(M.cam.r);
  function box(g, t, w, z0, z1, more, face, hue) {
    const p = W.corners(t, w, more), a = p.map((q) => M.P(q[0], q[1], z0)), b = p.map((q) => M.P(q[0], q[1], z1)), up = a[0][1] - b[0][1], night = M.look ? M.look.th.winA : 0;
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4, l = a[i][0] < a[j][0] ? i : j, r = l === i ? j : i;
      if ((a[i][0] - a[j][0]) <= 0.02) continue;             // it looks away
      const sun = (a[r][1] - a[l][1]) / (a[r][0] - a[l][0]) > 0;
      if (face && up > 5) FA.wall(g, a[l], a[r], up, { id: face, hue, m: 2 * t.s * w, hm: z1 - z0, sun, lit: night > 0.6 ? 'bright' : night > 0.15 ? 'dim' : 'none' });
      else { g.fillStyle = face ? FA.tint(face, hue) : hue; quad(g, a[l], a[r], b[r], b[l]); if (!sun) { g.fillStyle = 'rgba(58,32,48,.26)'; quad(g, a[l], a[r], b[r], b[l]); } }
      if (night > 0.05 && hue !== GOLD) { g.fillStyle = 'rgba(18,22,74,' + (night * 0.2).toFixed(2) + ')'; quad(g, a[l], a[r], b[r], b[l]); }
    }
    return b;
  }
  function quad(g, a, b, c, d) { g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.lineTo(c[0], c[1]); g.lineTo(d[0], d[1]); g.closePath(); g.fill(); }
  function paint(g, t) {
    const face = t.f && FA.on() ? t.f : '', last = t.tiers.length - 1;
    t.tiers.forEach(([f, z, w], i) => {
      const b = box(g, t, w, f * t.h, z * t.h, 0, face, face ? 0 : '#f3dcae');
      g.fillStyle = i === last ? '#fff3d6' : '#e6d5bd'; quad(g, ...b);
      if (i === last) { const c = box(g, t, w, z * t.h - 4, z * t.h + 1, 0.4, '', GOLD); g.fillStyle = '#fff3d6'; quad(g, ...c); g.strokeStyle = GOLD; g.lineWidth = Math.max(1, M.cam.z * 0.5); g.beginPath(); c.forEach((q, n) => { if (n) g.lineTo(q[0], q[1]); else g.moveTo(q[0], q[1]); }); g.closePath(); g.stroke(); }
    });
  }
  function mapLayer(g) {
    if (!W.list.length || !M.scape || !M.C) return;
    for (const t of [...W.list].sort((a, b) => depth(a.x, a.y) - depth(b.x, b.y))) {
      const q = M.P(t.x, t.y, 0), up = t.h * Math.sin(M.cam.t) * M.cam.z, r = t.s * 1.5 * M.cam.z;
      if (q[0] < -r || q[0] > M.W + r || q[1] < -r || q[1] - up > M.H + r) continue;
      paint(g, t);
      const d = depth(t.x, t.y);
      for (const b of M.order) {
        const far = Math.hypot(b.m[0] - t.x, b.m[1] - t.y), st = far < 60 && depth(b.m[0], b.m[1]) > d ? M.styleOf(b.k) : null;
        if (!st) continue;
        const a = g.globalAlpha; g.globalAlpha = st.alpha; M.scape.bld(g, b, st.h, st, false); g.globalAlpha = a;
      }
    }
  }
  mapLayer.still = true;
  M.layers.map.push(mapLayer);

  // ---------------- its metres: on the roof when it is wide enough, else on a small label over it ----------------
  const FONT = M.look && M.look.font ? M.look.font : '"GK Fredoka", system-ui, sans-serif', LEAST = 34;
  const say = (m) => m.toLocaleString(M.lang === 'en' ? 'en' : 'es') + ' m';
  function roof(g, t, text) {
    const w = t.tiers[t.tiers.length - 1][2], p = W.corners(t, w).map((q) => M.P(q[0], q[1], t.h + 0.9));
    if (Math.hypot(p[1][0] - p[0][0], p[1][1] - p[0][1]) < LEAST) return false;
    // read from left to right whatever way the map is turned
    let at = 0, best = -1e9;
    for (let i = 0; i < 4; i++) { const v = p[(i + 1) % 4][0] - p[i][0]; if (v > best) { best = v; at = i; } }
    const a = p[at], b = p[(at + 1) % 4], d = p[(at + 3) % 4];
    g.save();
    g.transform((b[0] - a[0]) / 100, (b[1] - a[1]) / 100, (d[0] - a[0]) / 100, (d[1] - a[1]) / 100, a[0], a[1]);
    g.font = '30px ' + FONT;
    const k = Math.min(1.5, 86 / g.measureText(text).width);
    g.translate(50, 52); g.scale(k, k); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#5a2f12'; g.fillText(text, 0, 0);
    g.restore();
    return true;
  }
  function pill(g, t, text) {
    const p = M.P(t.x, t.y, t.h + 1), size = t.mine ? 15 : 12;
    g.save();
    g.font = size + 'px ' + FONT; g.textAlign = 'center'; g.textBaseline = 'middle';
    const w = g.measureText(text).width + size, h = size * 1.6, x = p[0] - w / 2, y = p[1] - h - 6;
    g.fillStyle = 'rgba(40,22,48,.28)'; g.beginPath(); g.roundRect(x, y + 2, w, h, h / 2); g.fill();
    g.fillStyle = t.mine ? '#fff3d6' : 'rgba(255,250,240,.92)'; g.beginPath(); g.roundRect(x, y, w, h, h / 2); g.moveTo(p[0] - 5, y + h - 1); g.lineTo(p[0], y + h + 5); g.lineTo(p[0] + 5, y + h - 1); g.fill();
    if (t.mine) { g.strokeStyle = GOLD; g.lineWidth = 2; g.beginPath(); g.roundRect(x + 1, y + 1, w - 2, h - 2, h / 2 - 1); g.stroke(); }
    g.fillStyle = '#5a2f12'; g.fillText(text, p[0], y + h / 2 + 0.5);
    g.restore();
  }
  function over(g) {
    if (!W.list.length || M.cur || (M.light && M.light.walk && M.light.walk.on)) return;
    for (const t of W.list) {
      const q = M.P(t.x, t.y, t.h), z = M.cam.z;
      if (q[0] < -60 || q[0] > M.W + 60 || q[1] < -40 || q[1] > M.H + 60) continue;
      if (!t.mine && z < 1.1) continue;                      // from the whole city, only mine has a label
      if (!roof(g, t, say(t.m))) pill(g, t, !t.mine && t.nick && z > 2.4 ? t.nick + ' · ' + say(t.m) : say(t.m));
    }
  }
  M.layers.over.push(over);
  W.read = () => soon(0);
})();
