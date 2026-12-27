/* Teselo 1.9.0 «The square of your street»: which real square it is, what stands where in it, and how it looks. No page and no save in here:
 * read by the game (game/square-page.js), by «Ciudad» (mundo/square.js, mundo/light/square.js) and by the economy simulator (node).
 *   window.TzSquare = {
 *     STEPS [{ id, p, es, en, pt }], price(i, conf)      the six things, in their order, and what each one costs
 *     near(C, G, blocks) -> { g, x, y } | null           the nearest real square or small park (G.s, G.g 300-9,000 m2) within 400 m of the blocks (their
 *                                                        numbers in C.K) where the six things fit. Nothing is invented: null = this city has none there
 *     find(C, G, q) -> { g, x, y, moved } | null         the same one in a data file made again: the outline round the point, else the nearest to it (30 m)
 *     plan(C, G, g) -> the layout | null                 pure arithmetic from the outline: spots, path, benches, lamps, trees, stalls (metres of the city)
 *     things(p, n, o) -> [[name, x, y, z, size, turn, colour]]   what stands still with n steps done; moving(p, n, o, t) what moves, at t seconds
 *     faces(name) -> [{ p: [[x, y, z]...], n, c, k }]    the shape of a thing, metres. k as in light/city.js: 0 own colour, 1 the thing's, 2 a light at night, 4 glass, 5 a bulb
 *     flat(g, p, n, o)                                   its ground, painted in metres from above: the caller has put the transform
 *     paint(g, view, p, n, o)                            all of it, in the slant of the street page; view = { P(x, y, up), z, r, t, w, h, q }
 *   }
 * o = { hour, day (0 Sunday), night 0-1, kids, still, market: 1 (1 December to 6 January), fiesta: { colours, strings } | null, snow, art(name) -> image | null,
 *       tree(g, X, Y, px a metre, kind, seed): the caller's painted tree, faces: [image] of the neighbours who sit there, grow: { from: n, t: 0-1 } the arrival of the last step }
 * Data: © OpenStreetMap contributors (ODbL). */
(function (root) {
  'use strict';
  const STEPS = [
    { id: 'ground', p: 600, es: 'Suelo y árboles', en: 'Paving and trees', pt: 'Piso e árvores' },
    { id: 'benches', p: 900, es: 'Bancos y farolas', en: 'Benches and lamps', pt: 'Bancos e postes' },
    { id: 'fountain', p: 1500, es: 'Fuente', en: 'Fountain', pt: 'Chafariz' },
    { id: 'swings', p: 2000, es: 'Columpios', en: 'Swings', pt: 'Balanços' },
    { id: 'bandstand', p: 3000, es: 'Templete de música', en: 'Bandstand', pt: 'Coreto' },
    { id: 'carousel', p: 4000, es: 'Tiovivo', en: 'Carousel', pt: 'Carrossel' }
  ];
  const price = (i, conf) => { const v = Number((conf || {})['p' + (i + 1)]); return Number.isFinite(v) && v >= 0 ? Math.round(v) : (STEPS[i] || {}).p || 0; };
  const FAR = 400, LEAST = 300, MOST = 9000, AGAIN = 30, TAU = Math.PI * 2;
  const rnd = (a, b) => { let h = Math.imul(Math.trunc(a) + 0x9e37, 0x85ebca6b) ^ Math.imul(b + 0x79b9, 0xc2b2ae35); h ^= h >>> 13; h = Math.imul(h, 0x27d4eb2f); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

  // ================ which one ================
  // flat decimetres -> [[x, y] ...] metres, without a last point that repeats the first
  function ringOf(l) {
    const o = [];
    for (let i = 0; i + 1 < l.length; i += 2) { const q = [l[i] / 10, l[i + 1] / 10], e = o[o.length - 1]; if (!e || Math.hypot(e[0] - q[0], e[1] - q[1]) > 0.05) o.push(q); }
    if (o.length > 2 && Math.hypot(o[0][0] - o[o.length - 1][0], o[0][1] - o[o.length - 1][1]) < 0.05) o.pop();
    return o;
  }
  const area2 = (p) => { let a = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) a += p[j][0] * p[i][1] - p[i][0] * p[j][1]; return a; };
  function inside(p, x, y) {
    let on = false;
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > y) !== (p[j][1] > y) && x < (p[j][0] - p[i][0]) * (y - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) on = !on;
    return on;
  }
  function toLine(a, b, x, y) { const ux = b[0] - a[0], uy = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * ux + (y - a[1]) * uy) / (ux * ux + uy * uy || 1))); return Math.hypot(a[0] + ux * t - x, a[1] + uy * t - y); }
  function toRing(p, x, y) { let d = 1e9; for (let i = 0, j = p.length - 1; i < p.length; j = i++) d = Math.min(d, toLine(p[j], p[i], x, y)); return d; }
  function boxOf(p) { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const [x, y] of p) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); } return [x0, y0, x1, y1]; }
  // 's12' = the 12th square, 'g7' = the 7th green of the data
  const ringAt = (G, g) => { const l = G && (g[0] === 's' ? G.s : G.g), r = l && l[Number(g.slice(1))]; return r ? ringOf(r) : null; };
  function all(G) {
    const out = [];
    for (const k of ['s', 'g']) (G[k] || []).forEach((l, i) => {
      const p = ringOf(l), a = Math.abs(area2(p)) / 2;
      if (p.length > 2 && a >= LEAST && (k === 's' || a <= MOST)) out.push({ g: k + i, p, a });
    });
    return out;
  }
  const toBlock = (p, K) => { let d = 1e9; for (const [x, y] of p) d = Math.min(d, Math.hypot(Math.max(K.x0 - x, 0, x - K.x1), Math.max(K.y0 - y, 0, y - K.y1))); return d; };
  function near(C, G, blocks) {
    if (!C || !G) return null;
    const mine = blocks.map((b) => C.K[b]).filter(Boolean);
    if (!mine.length) return null;
    const l = all(G).map((q) => ({ q, d: Math.min(...mine.map((K) => toBlock(q.p, K))) })).filter((x) => x.d <= FAR).sort((a, b) => a.d - b.d);
    for (const { q } of l) { const p = plan(C, G, q.g); if (p) return { g: q.g, x: Math.round(p.c[0] * 10) / 10, y: Math.round(p.c[1] * 10) / 10 }; }
    return null;
  }
  function find(C, G, s) {
    if (!C || !G || !s) return null;
    let best = null, bd = AGAIN;
    for (const q of all(G)) { const d = inside(q.p, s.x, s.y) ? (q.g === s.g ? -1 : 0) : toRing(q.p, s.x, s.y); if (d < bd) { bd = d; best = q; } }
    return best ? { g: best.g, x: s.x, y: s.y } : null;
  }

  // ================ what stands where ================
  /* clear(x, y) = metres to whatever is in the way: the edge, a house, a road, water (minus: on it). The largest circle holds the fountain; the carousel, the
     bandstand and the swings take the free places next to it, all smaller together where the square is small; in the smallest the carousel takes the fountain's */
  const NEEDS = [['carousel', 6.8], ['bandstand', 5.4], ['swings', 4.8]], FOUNT = 5.8, SIZES = [1, 0.88, 0.76, 0.66, 0.56, 0.48];
  function clearance(C, G, ring) {
    const b = boxOf(ring), by = (q) => q[2] > b[0] - 8 && q[0] < b[2] + 8 && q[3] > b[1] - 8 && q[1] < b[3] + 8, houses = [], roads = [];
    for (const h of C.B || []) if (h && h.p && h.p.length > 3) { const q = boxOf(h.p); if (by(q)) houses.push([q, h.p]); }
    for (const r of G.r || []) if (r[0] > 5) { const p = []; for (let i = 2; i + 1 < r.length; i += 2) p.push([r[i] / 10, r[i + 1] / 10]); if (p.length > 1 && by(boxOf(p))) roads.push([r[0] / 2, p]); }
    const wet = (G.w || []).map(ringOf).filter((p) => p.length > 2 && by(boxOf(p)));
    return (x, y) => {
      if (!inside(ring, x, y)) return -1;
      let d = toRing(ring, x, y);
      for (const [q, p] of houses) { if (x < q[0] - d || x > q[2] + d || y < q[1] - d || y > q[3] + d) continue; if (inside(p, x, y)) return -1; d = Math.min(d, toRing(p, x, y)); }
      for (const [w, p] of roads) for (let i = 1; i < p.length; i++) d = Math.min(d, toLine(p[i - 1], p[i], x, y) - w);
      for (const p of wet) { if (inside(p, x, y)) return -1; d = Math.min(d, toRing(p, x, y)); }
      return d;
    };
  }
  function longest2(ring) {   // the middles of its two longest sides, the second one facing another way or at least far from the first
    const s = ring.map((a, i) => { const b = ring[(i + 1) % ring.length]; return { m: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], l: Math.hypot(b[0] - a[0], b[1] - a[1]) }; }).sort((a, b) => b.l - a.l), a = s[0];
    const b = s.slice(1).sort((x, y) => y.l * Math.hypot(y.m[0] - a.m[0], y.m[1] - a.m[1]) - x.l * Math.hypot(x.m[0] - a.m[0], x.m[1] - a.m[1]))[0];
    return [a.m, b.m];
  }
  const cache = new WeakMap();
  function plan(C, G, g) {
    let m = cache.get(G);
    if (!m) { m = {}; cache.set(G, m); }
    if (m[g] === undefined) m[g] = planOf(C, G, g);
    return m[g];
  }
  function planOf(C, G, g) {
    const ring = ringAt(G, g);
    if (!ring || ring.length < 3) return null;
    const a = Math.abs(area2(ring)) / 2, box = boxOf(ring), clear = clearance(C, G, ring), step = Math.max(1, Math.sqrt((box[2] - box[0]) * (box[3] - box[1])) / 30), grid = [];
    for (let y = box[1] + step / 2; y < box[3]; y += step) for (let x = box[0] + step / 2; x < box[2]; x += step) { const d = clear(x, y); if (d > 2) grid.push([x, y, d]); }
    if (!grid.length) return null;
    const c = grid.reduce((u, v) => (v[2] > u[2] ? v : u)), [m1, m2] = longest2(ring), mid = [c[0], c[1]], toPath = (x, y) => Math.min(toLine(m1, mid, x, y), toLine(mid, m2, x, y));
    let spots = null;
    for (const loose of [0, 1]) for (const k of SIZES) { if (!spots && c[2] >= FOUNT * k * 0.92) spots = arrange(grid, c, k, toPath, loose, k <= 0.56); }
    if (!spots) return null;
    const p = { g, ring, a, box, c: mid, r: c[2], k: spots.k, spots: spots.at, m: [m1, m2], park: g[0] === 'g', seed: Math.trunc(Math.abs(c[0] * 7 + c[1] * 13)) };
    p.rim = c[2] > 11 ? 4.4 : c[2] > 7.5 ? 3 : 0;      // metres of paving along the edge; none = all of it is paved
    around(p, clear, toPath);
    return p;
  }
  function arrange(grid, c, k, toPath, loose, share) {
    const at = { fountain: [c[0], c[1], FOUNT * k] }, taken = [at.fountain];
    for (const [id, need] of NEEDS) {
      const r = need * k;
      let best = null, bc = 1e9;
      for (const [x, y, d] of grid) {
        if (d < r * (loose ? 0.8 : 1) || taken.some((t) => Math.hypot(t[0] - x, t[1] - y) < t[2] + r + (loose ? 0 : 0.8))) continue;
        const cost = Math.hypot(x - c[0], y - c[1]) + 9 * Math.max(0, r + 1.4 - toPath(x, y));   // near the fountain, off the path
        if (cost < bc) { bc = cost; best = [x, y, r]; }
      }
      if (!best) { if (id !== 'carousel' || !share) return null; at.carousel = null; continue; }
      at[id] = best; taken.push(best);
    }
    return { k, at };
  }
  // along the edge: a lamp, a bench, a lamp ... every nine metres; trees on the grass behind them; stalls of the market along the path
  function around(p, clear, toPath) {
    const { ring, seed } = p, sg = area2(ring) > 0 ? 1 : -1, len = [], spots = Object.values(p.spots).filter(Boolean);
    let whole = 0;
    ring.forEach((a, i) => { const b = ring[(i + 1) % ring.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); len.push(l); whole += l; });
    const free = (x, y, r) => spots.every((s) => Math.hypot(s[0] - x, s[1] - y) > s[2] + r), gap = Math.max(4.5, whole / 72), set = p.rim ? 1.7 : 1.3;
    p.lamps = []; p.benches = []; p.trees = []; p.stalls = [];
    const along = (s) => { let i = 0; while (i < len.length - 1 && s > len[i]) s -= len[i++]; const a = ring[i], b = ring[(i + 1) % ring.length], l = len[i] || 1, u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; return { x: a[0] + u[0] * s, y: a[1] + u[1] * s, n: [-u[1] * sg, u[0] * sg] }; };
    for (let j = 0, s = gap / 2; s < whole; s += gap, j++) {
      const q = along(s), x = q.x + q.n[0] * set, y = q.y + q.n[1] * set;
      if (clear(x, y) < 1 || toPath(x, y) < 2.4) continue;
      if (j % 2) { if (free(x, y, 0.8) && p.lamps.every((l) => Math.hypot(l[0] - x, l[1] - y) > 1.8) && p.benches.every((b) => Math.hypot(b[0] - x, b[1] - y) > 2.6)) p.benches.push([x, y, Math.atan2(q.n[1], q.n[0])]); } else if (free(x, y, 0.4) && p.lamps.every((l) => Math.hypot(l[0] - x, l[1] - y) > 6)) p.lamps.push([x, y]);
    }
    // two rows along the path, in front of the fountain and behind it
    for (const m of p.m) {
      const l = Math.hypot(m[0] - p.c[0], m[1] - p.c[1]), u = [(m[0] - p.c[0]) / (l || 1), (m[1] - p.c[1]) / (l || 1)];
      for (let s = p.spots.fountain[2] + 3; s < l - 3; s += 4.6) for (const o of [-1, 1]) {
        const x = p.c[0] + u[0] * s - u[1] * o * 3.6, y = p.c[1] + u[1] * s + u[0] * o * 3.6;
        if (p.stalls.length < 10 && clear(x, y) > 2.4 && free(x, y, 1.6) && p.stalls.every((q) => Math.hypot(q[0] - x, q[1] - y) > 4) && p.lamps.concat(p.benches).every((q) => Math.hypot(q[0] - x, q[1] - y) > 2.4)) p.stalls.push([x, y, Math.atan2(u[0] * -o, -u[1] * -o)]);
      }
    }
    const deep = p.rim ? p.rim + 1.6 : 2.6, tree = (x, y, i) => {
      if (clear(x, y) < 2.2 || toPath(x, y) < 3.1 || !free(x, y, 1.9) || p.trees.some((t) => Math.hypot(t[0] - x, t[1] - y) < 5) || p.lamps.concat(p.benches).some((q) => Math.hypot(q[0] - x, q[1] - y) < 1.7) || p.stalls.some((q) => Math.hypot(q[0] - x, q[1] - y) < 2.7)) return;
      p.trees.push([x, y, 0.62 + rnd(seed + i, 3) * 0.24, rnd(seed + i, 4)]);
    };
    for (let j = 0, s = gap; s < whole; s += gap * 1.5, j++) { const q = along(s), d = deep + rnd(seed + j, 1) * 1.8; tree(q.x + q.n[0] * d, q.y + q.n[1] * d, j); }
    if (p.r > 15) for (let i = 0; i < 26; i++) tree(p.box[0] + (p.box[2] - p.box[0]) * rnd(seed + i, 21), p.box[1] + (p.box[3] - p.box[1]) * rnd(seed + i, 22), 100 + i);   // a large one: some more on its lawns
    const u = [p.m[0][0] - p.c[0], p.m[0][1] - p.c[1]], l = Math.hypot(...u) || 1;
    p.plate = [p.c[0] + u[0] / l * Math.max(p.spots.fountain[2] + 2.2, l - 5) - u[1] / l * 2.4, p.c[1] + u[1] / l * Math.max(p.spots.fountain[2] + 2.2, l - 5) + u[0] / l * 2.4];
  }

  // ================ the things ================
  function Shape() {
    const f = [], unit = (v) => { const l = Math.hypot(...v) || 1; return v.map((q) => q / l); };
    const S = {
      f, unit,
      poly(p, n, c, k) { f.push({ p, n: unit(n), c, k: k || 0 }); },
      box(x0, y0, x1, y1, z0, z1, c, k, top) {
        const A = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], N = [[0, -1, 0], [1, 0, 0], [0, 1, 0], [-1, 0, 0]];
        A.forEach((a, i) => { const b = A[(i + 1) % 4]; S.poly([[...a, z0], [...b, z0], [...b, z1], [...a, z1]], N[i], c, k); });
        S.poly(A.map((a) => [...a, z1]), [0, 0, 1], top || c, k);
      },
      // a wall round x, y from r0 at z0 to r1 at z1; col may be a list, by turns; cap = the colour of its lid
      tube(x, y, z0, z1, r0, r1, n, c, k, cap, turn) {
        const at = (i, r, z) => { const a = i / n * TAU + (turn || 0); return [x + Math.cos(a) * r, y + Math.sin(a) * r, z]; }, up = (r0 - r1) / ((z1 - z0) || 1), one = (i) => (Array.isArray(c) ? c[i % c.length] : c);
        for (let i = 0; i < n; i++) { const a = (i + 0.5) / n * TAU + (turn || 0), p = r1 < 0.01 ? [at(i, r0, z0), at(i + 1, r0, z0), [x, y, z1]] : [at(i, r0, z0), at(i + 1, r0, z0), at(i + 1, r1, z1), at(i, r1, z1)]; S.poly(p, [Math.cos(a), Math.sin(a), up], one(i), k); }
        if (cap) { const o = []; for (let i = 0; i < n; i++) o.push(at(i, r1, z1)); S.poly(o, [0, 0, 1], cap, k === 2 ? 0 : k); }
      },
      // a flat ring
      ring(x, y, z, r0, r1, n, c, k) { for (let i = 0; i < n; i++) { const a = i / n * TAU, b = (i + 1) / n * TAU, q = (t, r) => [x + Math.cos(t) * r, y + Math.sin(t) * r, z]; S.poly([q(a, r0), q(b, r0), q(b, r1), q(a, r1)], [0, 0, 1], c, k); } },
      ball(x, y, z, rx, ry, rz, c, k, n, m) {
        const N = n || 8, H = m || 5, at = (i, j) => { const a = i / N * TAU, b = (j / H - 0.5) * Math.PI; return [Math.cos(a) * Math.cos(b), Math.sin(a) * Math.cos(b), Math.sin(b)]; }, put = (d) => [x + d[0] * rx, y + d[1] * ry, z + d[2] * rz];
        for (let j = 0; j < H; j++) for (let i = 0; i < N; i++) { const q = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)], w = j === 0 ? [q[0], q[2], q[3]] : j === H - 1 ? [q[0], q[1], q[2]] : q; S.poly(w.map(put), [q[0][0] + q[2][0], q[0][1] + q[2][1], q[0][2] + q[2][2]], c, k); }
      },
      // a bar from a to b, w thick
      bar(a, b, w, c, k) {
        const d = unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]), s = unit(Math.abs(d[2]) > 0.9 ? [1, 0, 0] : [-d[1], d[0], 0]), t = [d[1] * s[2] - d[2] * s[1], d[2] * s[0] - d[0] * s[2], d[0] * s[1] - d[1] * s[0]], at = (q, i, j) => q.map((v, h) => v + (s[h] * i + t[h] * j) * w / 2);
        for (const [i, j, ii, jj] of [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]]) S.poly([at(a, i, j), at(a, ii, jj), at(b, ii, jj), at(b, i, j)], [0, 1, 2].map((h) => s[h] * (i + ii) + t[h] * (j + jj)), c, k);
      }
    };
    return S;
  }
  const IRON = '#2f4a48', STONE = '#f1e2c8', STONE2 = '#dcc7a2', GOLD = '#f0b63c', CREAM = '#fff4df', CORAL = '#ef6f5e', TEAL = '#1f9d84', WOOD = '#b9793f', WOOD2 = '#9a5f2e', WATER = '#46bfe8';
  const SEAT = 0.5;   // radians: how far a swing goes
  const BUILD = {
    sqsign(s) { for (const x of [-1.5, 1.5]) s.box(x - 0.13, -0.13, x + 0.13, 0.13, 0, 2.1, WOOD2); s.box(-2.2, -0.12, 2.2, 0.12, 1.2, 3.1, WOOD, 0, '#d79a5c'); s.box(-2.02, 0.12, 2.02, 0.16, 1.36, 2.94, CREAM); },
    sqbench(s) {   // its back to -x, one sits looking to +x
      for (const y of [-0.8, 0.8]) { s.box(-0.32, y - 0.06, 0.3, y + 0.06, 0, 0.44, IRON); s.box(-0.38, y - 0.05, -0.3, y + 0.05, 0.4, 1.02, IRON); }
      for (const x of [-0.24, -0.04, 0.16]) s.box(x - 0.08, -1.05, x + 0.08, 1.05, 0.44, 0.5, '#c98a4c');
      for (const z of [0.62, 0.84]) s.box(-0.36, -1.05, -0.29, 1.05, z, z + 0.16, '#c98a4c');
    },
    sqlamp(s) {
      s.tube(0, 0, 0, 0.5, 0.3, 0.2, 8, IRON, 0, IRON); s.tube(0, 0, 0.5, 3.5, 0.09, 0.07, 6, IRON); s.ball(0, 0, 1.4, 0.15, 0.15, 0.1, GOLD, 0, 6, 3); s.ball(0, 0, 3.5, 0.13, 0.13, 0.1, GOLD, 0, 6, 3);
      s.bar([0, -0.62, 3.42], [0, 0.62, 3.42], 0.08, IRON);
      for (const y of [-0.62, 0.62]) { s.ball(0, y, 3.78, 0.29, 0.29, 0.3, '#fff0c4', 2, 8, 5); s.tube(0, y, 4.04, 4.18, 0.14, 0.02, 6, IRON); }
      s.ball(0, 0, 4.2, 0.33, 0.33, 0.35, '#fff0c4', 2, 8, 5); s.tube(0, 0, 3.5, 3.9, 0.07, 0.16, 6, IRON); s.tube(0, 0, 4.5, 4.75, 0.16, 0.01, 6, GOLD);
    },
    sqfount(s) {
      s.tube(0, 0, 0, 0.22, 4.7, 4.7, 24, STONE2, 0, STONE2); s.tube(0, 0, 0.2, 0.8, 4.4, 4.4, 24, STONE); s.ring(0, 0, 0.8, 3.85, 4.42, 24, '#fff6e2');
      s.ring(0, 0, 0.62, 0, 3.88, 24, WATER, 4);
      for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; s.ball(Math.cos(a) * 4.12, Math.sin(a) * 4.12, 0.95, 0.24, 0.24, 0.24, STONE2, 0, 6, 3); }
      s.tube(0, 0, 0.6, 1, 0.95, 0.7, 10, STONE); s.tube(0, 0, 1, 2.4, 0.42, 0.3, 10, STONE); s.tube(0, 0, 2.4, 2.85, 0.4, 1.66, 16, STONE); s.ring(0, 0, 2.88, 1.36, 1.68, 16, '#fff6e2'); s.ring(0, 0, 2.8, 0, 1.38, 16, '#7ed8f4', 4);
      s.tube(0, 0, 2.8, 3.3, 0.24, 0.12, 8, STONE2, 0, STONE2);
    },
    // the water in the air: up from the top and over in eight ropes, and from the upper bowl down into the basin
    sqjet(s) {
      const flow = (from, to, top, n, w, c) => { for (let i = 0; i < n; i++) { const a = i / n * TAU, d = [Math.cos(a), Math.sin(a)], o = [-d[1] * w, d[0] * w], M = 5; for (let j = 0; j < M; j++) { const q = (u) => { const r = from[0] + (to[0] - from[0]) * u, z = from[1] + (to[1] - from[1]) * u + top * 4 * u * (1 - u); return [d[0] * r, d[1] * r, z]; }, A = q(j / M), B = q((j + 1) / M); s.poly([[A[0] - o[0], A[1] - o[1], A[2]], [A[0] + o[0], A[1] + o[1], A[2]], [B[0] + o[0], B[1] + o[1], B[2]], [B[0] - o[0], B[1] - o[1], B[2]]], [d[0] * 0.5, d[1] * 0.5, 0.8], c, 1); } } };
      flow([0.05, 3.3], [1.1, 2.85], 0.95, 8, 0.07, '#f2fcff'); flow([1.6, 2.8], [3, 0.66], 0.32, 12, 0.13, '#d6f4fd');
      s.tube(0, 0, 3.2, 4.5, 0.16, 0.05, 6, '#ffffff', 1); for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; s.ball(Math.cos(a) * 3, Math.sin(a) * 3, 0.72, 0.24, 0.24, 0.12, '#ffffff', 1, 5, 2); }
    },
    sqswing(s) {   // the frame: along y; the seats fly along x
      for (const y of [-2.5, 2.5]) { for (const x of [-1.15, 1.15]) s.bar([x, y, 0], [0, y, 2.75], 0.17, CORAL); s.bar([-0.55, y, 1.3], [0.55, y, 1.3], 0.1, CREAM); }
      s.bar([0, -2.75, 2.75], [0, 2.75, 2.75], 0.2, TEAL); for (const y of [-2.75, 2.75]) s.ball(0, y, 2.75, 0.17, 0.17, 0.17, GOLD, 0, 6, 4);
    },
    sqband(s) {
      const n = 8, t = TAU / 16, at = (i, r) => { const a = i / n * TAU + t; return [Math.cos(a) * r, Math.sin(a) * r]; };
      s.tube(0, 0, 0, 0.18, 3.75, 3.75, n, STONE2, 0, STONE2, t); s.tube(0, 0, 0.18, 0.9, 3.5, 3.5, n, STONE, 0, 0, t); s.ring(0, 0, 0.9, 0, 3.62, 16, '#e3b27c');
      for (let i = 0; i < 3; i++) s.box(3.2, -1.1, 4.5 - i * 0.36, 1.1, 0, 0.3 * (i + 1), CREAM);   // the way up looks to +x
      for (let i = 0; i < n; i++) {
        const a = at(i, 3.25), b = at(i + 1, 3.25);
        s.tube(a[0], a[1], 0.9, 3.9, 0.11, 0.09, 6, CREAM); s.ball(a[0], a[1], 3.82, 0.17, 0.17, 0.12, GOLD, 0, 6, 3);
        if (i === n - 1) continue;                                  // open where the steps are
        for (const z of [1.2, 1.75]) s.bar([...a, z], [...b, z], 0.08, TEAL);
        for (let j = 1; j < 5; j++) { const x = a[0] + (b[0] - a[0]) * j / 5, y = a[1] + (b[1] - a[1]) * j / 5; s.bar([x, y, 1.2], [x, y, 1.75], 0.05, TEAL); }
      }
      s.tube(0, 0, 3.72, 3.98, 3.95, 4, n, GOLD, 0, 0, t); s.tube(0, 0, 3.98, 5.1, 4.05, 1.1, n, [TEAL, '#27ac91'], 0, 0, t); s.tube(0, 0, 5.1, 5.45, 0.9, 0.9, n, CREAM, 2, 0, t); s.tube(0, 0, 5.45, 6.05, 1.15, 0.05, n, TEAL, 0, 0, t); s.ball(0, 0, 6.2, 0.2, 0.2, 0.22, GOLD, 0, 7, 5);
      for (let i = 0; i < 16; i++) { const a = i / 16 * TAU + t; s.ball(Math.cos(a) * 3.86, Math.sin(a) * 3.86, 3.62, 0.11, 0.11, 0.12, '#ffe39a', 2, 5, 3); }
    },
    sqcar(s) {
      s.tube(0, 0, 0, 0.12, 5.35, 5.35, 24, STONE2, 0, STONE2); s.tube(0, 0, 0.12, 0.42, 5.2, 5.2, 24, [GOLD, CORAL]); s.ring(0, 0, 0.42, 0, 5.2, 24, '#d9a26a'); s.ring(0, 0, 0.43, 4.9, 5.2, 24, GOLD);
      s.tube(0, 0, 0.42, 1.2, 1.15, 1, 12, TEAL); s.tube(0, 0, 1.2, 3.4, 0.95, 0.95, 12, ['#dff3fb', CREAM], 4); s.tube(0, 0, 3.4, 4.3, 0.95, 1.5, 12, GOLD);
    },
    sqroof(s) {   // it turns with the horses
      const n = 16, top = [CREAM, CORAL], at = (i, r, z) => { const a = i / n * TAU; return [Math.cos(a) * r, Math.sin(a) * r, z]; };
      s.tube(0, 0, 4.15, 5.9, 5.45, 2.1, n, top); s.tube(0, 0, 5.9, 7, 2.1, 0.12, n, top);
      for (let i = 0; i < n; i++) { const a = (i + 0.5) / n * TAU, N = [Math.cos(a), Math.sin(a), 0]; s.poly([at(i, 5.47, 4.3), at(i + 1, 5.47, 4.3), at(i + 0.75, 5.47, 3.72), at(i + 0.5, 5.47, 3.6), at(i + 0.25, 5.47, 3.72)], N, i % 2 ? GOLD : TEAL); }
      for (let i = 0; i < n; i++) { const q = at(i, 5.52, 4.3); s.ball(q[0], q[1], q[2], 0.13, 0.13, 0.13, '#ffe39a', 2, 5, 3); }
      s.ball(0, 0, 7.1, 0.2, 0.2, 0.2, GOLD, 0, 6, 4); s.bar([0, 0, 7.1], [0, 0, 8.1], 0.06, GOLD); s.poly([[0, 0, 8.1], [0.95, 0, 7.85], [0, 0, 7.55]], [0, 1, 0], TEAL); s.poly([[0, 0, 8.1], [0.95, 0, 7.85], [0, 0, 7.55]], [0, -1, 0], TEAL);
    },
    sqhorse(s) {   // looks to +x, its pole through it; kind 1 = the saddle's colour
      const C = '#fff6e6', M = GOLD;
      s.bar([0, 0, -1.3], [0, 0, 3], 0.09, GOLD);
      s.ball(0, 0, 0.75, 0.72, 0.3, 0.33, C, 0, 8, 5); s.ball(0.45, 0, 0.8, 0.34, 0.27, 0.34, C, 0, 7, 4); s.bar([0.55, 0, 0.9], [0.92, 0, 1.45], 0.3, C); s.bar([0.86, 0, 1.46], [1.24, 0, 1.24], 0.24, C); s.ball(1.24, 0, 1.24, 0.14, 0.12, 0.13, '#f1c9a8', 0, 6, 3);
      s.bar([0.4, 0, 1.12], [0.78, 0, 1.68], 0.14, M); s.bar([-0.66, 0, 0.9], [-1.1, 0, 0.5], 0.16, M); for (const y of [-0.08, 0.08]) s.bar([0.86, y, 1.55], [0.82, y, 1.76], 0.08, C);
      for (const y of [-0.18, 0.18]) { s.bar([0.5, y, 0.6], [0.98, y, 0.42], 0.15, C); s.bar([0.98, y, 0.42], [0.86, y, 0.08], 0.12, C); s.bar([-0.5, y, 0.6], [-0.86, y, 0.32], 0.16, C); s.bar([-0.86, y, 0.32], [-1.12, y, 0.02], 0.12, C); }
      s.box(-0.3, -0.33, 0.24, 0.33, 0.62, 1.1, '#ffffff', 1); s.box(-0.34, -0.2, -0.22, 0.2, 1.08, 1.26, M);
    },
    // a person looks to +x; kind 1 = the coat
    sqman(s) { for (const y of [-0.11, 0.11]) s.box(-0.09, y - 0.08, 0.1, y + 0.08, 0, 0.72, '#4a4f6b'); s.tube(0, 0, 0.62, 1.32, 0.3, 0.2, 7, '#ffffff', 1, '#ffffff'); for (const y of [-0.3, 0.3]) s.bar([0, y * 0.75, 1.24], [0.04, y * 1.05, 0.74], 0.12, '#ffffff', 1); s.ball(0.02, 0, 1.52, 0.19, 0.19, 0.21, '#f1c19a', 0, 7, 5); s.ball(-0.04, 0, 1.6, 0.21, 0.21, 0.19, '#5a3a26', 0, 7, 4); },
    sqsit(s) { s.box(-0.1, -0.2, 0.42, 0.2, 0.46, 0.64, '#4a4f6b'); for (const y of [-0.11, 0.11]) s.box(0.34, y - 0.07, 0.48, y + 0.07, 0.04, 0.5, '#4a4f6b'); s.tube(-0.02, 0, 0.5, 1.08, 0.27, 0.19, 7, '#ffffff', 1, '#ffffff'); s.bar([0, 0.24, 1], [0.34, 0.12, 0.7], 0.11, '#ffffff', 1); s.bar([0, -0.24, 1], [0.34, -0.12, 0.7], 0.11, '#ffffff', 1); s.ball(0, 0, 1.28, 0.19, 0.19, 0.21, '#f1c19a', 0, 7, 5); s.ball(-0.05, 0, 1.36, 0.21, 0.21, 0.19, '#7a4a2a', 0, 7, 4); },
    sqbird(s) { s.ball(0, 0, 0.16, 0.2, 0.11, 0.12, '#8d97ad', 0, 6, 4); s.ball(0.17, 0, 0.32, 0.075, 0.07, 0.08, '#6b7692', 0, 5, 3); s.bar([-0.14, 0, 0.17], [-0.36, 0, 0.14], 0.09, '#6b7692'); s.bar([0.22, 0, 0.32], [0.3, 0, 0.3], 0.035, GOLD); },
    sqstall(s) {   // it sells to +x; kind 1 = the stripe of its cloth
      s.box(-0.9, -1.35, 0.7, 1.35, 0, 0.92, WOOD, 0, '#e0a868'); for (const x of [-0.86, 0.66]) for (const y of [-1.3, 1.3]) s.box(x - 0.05, y - 0.05, x + 0.05, y + 0.05, 0, 2.3, WOOD2);
      for (let i = 0; i < 8; i++) { const a = -1.5 + i * 0.375, b = a + 0.375, k = i % 2; s.poly([[1.15, a, 2.05], [1.15, b, 2.05], [-0.15, b, 2.95], [-0.15, a, 2.95]], [0.57, 0, 0.82], k ? '#ffffff' : CREAM, k); s.poly([[-0.15, a, 2.95], [-0.15, b, 2.95], [-1.1, b, 2.2], [-1.1, a, 2.2]], [-0.62, 0, 0.78], k ? '#ffffff' : CREAM, k); s.poly([[1.15, a, 2.05], [1.15, b, 2.05], [1.15, (a + b) / 2, 1.8]], [1, 0, 0.1], k ? '#ffffff' : CREAM, k); }
      [CORAL, GOLD, '#7ac25a', '#8a63b8', '#fff6e6', CORAL, TEAL].forEach((c, i) => s.ball(0.12 + (i % 2) * 0.34, -1.05 + i * 0.35, 1.03, 0.17, 0.17, 0.17, c, 0, 6, 4)); for (let i = 0; i < 5; i++) s.ball(1.02, -1.2 + i * 0.6, 1.98, 0.1, 0.1, 0.11, '#ffe39a', 2, 5, 3);
    },
    sqxmas(s) { s.tube(0, 0, 0, 0.9, 0.3, 0.26, 7, WOOD2); [[0.7, 2.7, 1.95], [2, 4, 1.55], [3.3, 5.2, 1.12], [4.5, 6.3, 0.7]].forEach(([a, b, r], i) => s.tube(0, 0, a, b, r, 0.05, 10, i % 2 ? '#2f8a57' : '#287a4c', 0, 0, i * 0.3)); const C = ['#ff5a4e', '#ffc93c', '#5cb4ff', '#fff0c4']; for (let i = 0; i < 30; i++) { const z = 0.95 + i * 0.17, a = i * 2.4, r = Math.max(0.1, 1.95 * (1 - (z - 0.7) / 5.9)); s.ball(Math.cos(a) * r, Math.sin(a) * r, z, 0.12, 0.12, 0.12, C[i % 4], 2, 5, 3); } s.ball(0, 0, 6.45, 0.3, 0.3, 0.32, '#ffd84a', 2, 5, 3); },
    sqplate(s) { s.box(-0.24, -0.62, 0.24, 0.62, 0, 0.72, STONE, 0, STONE2); s.poly([[0.3, -0.54, 0.62], [0.3, 0.54, 0.62], [-0.22, 0.54, 1.12], [-0.22, -0.54, 1.12]], [0.7, 0, 0.72], '#e8b23a'); s.poly([[0.24, -0.4, 0.7], [0.24, 0.4, 0.7], [0.2, 0.4, 0.75], [0.2, -0.4, 0.75]], [0.7, 0, 0.72], '#8a5f1a'); s.box(-0.22, -0.54, -0.14, 0.54, 0.7, 1.1, STONE2); },
    sqflag(s) { for (const y of [1, -1]) s.poly([[-0.26, 0, 0], [0.26, 0, 0], [0, 0, -0.58]], [0, y, 0.2], '#ffffff', 1); },
    sqbulb(s) { s.ball(0, 0, -0.12, 0.14, 0.14, 0.17, '#ffffff', 5, 6, 4); }
  };
  // a swing at one of nine positions of its flight; the child goes with it
  for (let i = -4; i <= 4; i++) BUILD['sqseat' + (i + 4)] = (s) => {
    const a = i / 4 * SEAT, L = 2.15, put = (l, d) => [Math.sin(a) * l + Math.cos(a) * d, 2.75 - Math.cos(a) * l + Math.sin(a) * d];
    for (const y of [-0.28, 0.28]) { const q = put(L, 0); s.bar([0, y, 2.75], [q[0], y, q[1]], 0.035, IRON); }
    const b = put(L, -0.22), c = put(L, 0.22); s.poly([[b[0], -0.32, b[1]], [b[0], 0.32, b[1]], [c[0], 0.32, c[1]], [c[0], -0.32, c[1]]], [-Math.sin(a), 0, Math.cos(a)], WOOD);
  };
  const shapes = {};
  function faces(name) { if (!shapes[name]) { const s = Shape(); BUILD[name](s); shapes[name] = s.f; } return shapes[name]; }
  const NAMES = Object.keys(BUILD);

  // ================ what is there now ================
  const COATS = ['#d9574a', '#3f7fbf', '#4a9c74', '#e8a93a', '#8a63b8', '#35556f', '#e07f9a', '#f0e2c8'];
  const CLOTH = ['#e2574c', '#1f9d84', '#f0b63c', '#8a63b8'];
  // people walking there at each hour: nobody at three in the morning
  const CROWD = [2, 1, 0, 0, 0, 0, 1, 2, 3, 3, 4, 6, 7, 6, 3, 3, 4, 8, 9, 9, 8, 6, 4, 3];
  const weekend = (o) => o.day === 0 || o.day === 6;
  const kidsNow = (o) => (o.hour >= 17 && o.hour < 20) || (o.hour === 16 && weekend(o)) || (weekend(o) && o.hour >= 11 && o.hour < 14);
  const rides = (o) => (o.hour >= 11 && o.hour < 14) || (o.hour >= 17 && o.hour < 22);
  const concert = (o) => o.day === 0 && o.hour === 12;
  function things(p, n, o) {
    const l = [], add = (...x) => l.push(x), s = p.spots, k = p.k;
    if (!n) { add('sqsign', p.c[0], p.c[1], 0, 1.15, Math.PI / 2 - 0.62, ''); return l; }
    for (const [x, y, size, v] of p.trees) add(v < 0.55 ? 'oak' : 'ash', x, y, 0, size, v * 6, '');
    if (n >= 2) { for (const [x, y] of p.lamps) add('sqlamp', x, y, 0, 1, 0, ''); for (const [x, y, a] of p.benches) add('sqbench', x, y, 0, 1, a, ''); }
    if (n >= 3 && !(n >= 6 && !s.carousel)) add('sqfount', s.fountain[0], s.fountain[1], 0, k, 0, '');
    if (n >= 4) add('sqswing', s.swings[0], s.swings[1], 0, k, 0.4, '');
    if (n >= 5) add('sqband', s.bandstand[0], s.bandstand[1], 0, k, Math.PI / 2 - 0.62, '');   // its steps to who looks at the page
    if (n >= 6) { const c = s.carousel || s.fountain; add('sqcar', c[0], c[1], 0, carK(p), 0, ''); add('sqplate', p.plate[0], p.plate[1], 0, 1, Math.PI / 2 - 0.62, ''); }
    if (o.market) {
      p.stalls.forEach(([x, y, a], i) => add('sqstall', x, y, 0, 1, a, CLOTH[i % CLOTH.length]));
      const t = tall(p, n); if (t) add('sqxmas', t[0], t[1], 0, t[2], 0, '');
    }
    if (o.fiesta && n >= 2) strings(p, o.fiesta, add); else if (o.market && n >= 2) strings(p, { colours: ['#ff6b5e', '#ffe08a', '#6fd08a'], strings: 'bulbs' }, add);
    return l;
  }
  const carK = (p) => (p.spots.carousel ? p.k : Math.min(1, p.k * 1.02));
  // the Christmas tree: where the fountain, the bandstand or the carousel will stand one day, or beside the path
  function tall(p, n) { const s = p.spots, k = 0.55 + p.k * 0.45; if (n < 3) return [s.fountain[0], s.fountain[1], k]; if (n < 5) return [s.bandstand[0], s.bandstand[1], k]; if (n < 6 && s.carousel) return [s.carousel[0], s.carousel[1], k]; const t = p.trees[0]; return t ? [t[0], t[1], 0.8] : null; }
  // from lamp to lamp round the square
  function strings(p, f, add) {
    p.lamps.forEach((a, i) => {
      const b = p.lamps[(i + 1) % p.lamps.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (p.lamps.length < 2 || l > 19 || (p.lamps.length === 2 && i)) return;
      const m = Math.max(2, Math.floor(l / (f.strings === 'bulbs' ? 1.1 : 0.8))), t = Math.atan2(b[1] - a[1], b[0] - a[0]);
      for (let j = 1; j < m; j++) { const u = j / m; add(f.strings === 'bulbs' ? 'sqbulb' : 'sqflag', a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, 3.4 - 4 * 0.75 * u * (1 - u), 1, t, f.colours[j % f.colours.length]); }
    });
  }
  const pathAt = (p, u) => { const [a, b] = p.m, la = Math.hypot(a[0] - p.c[0], a[1] - p.c[1]), lb = Math.hypot(b[0] - p.c[0], b[1] - p.c[1]), d = u * (la + lb), q = d < la ? [a, p.c, d / (la || 1)] : [p.c, b, (d - la) / (lb || 1)]; return { x: q[0][0] + (q[1][0] - q[0][0]) * q[2], y: q[0][1] + (q[1][1] - q[0][1]) * q[2], a: Math.atan2(q[1][1] - q[0][1], q[1][0] - q[0][0]), l: la + lb }; };
  function moving(p, n, o, t) {
    const l = [], add = (...x) => l.push(x), s = p.spots, k = p.k, kids = o.kids === undefined ? kidsNow(o) : o.kids;
    if (!n) return l;
    const crowd = Math.min(Math.round(CROWD[o.hour] * (n < 3 ? 0.5 : 1) * Math.min(1.5, p.a / 2400 + 0.4)) + (o.market && o.hour > 10 && o.hour < 22 ? 3 : 0), 14);
    let left = crowd, who = 0;
    if (n >= 2) p.benches.forEach(([x, y, a], i) => { if (left < 2 || rnd(p.seed + i, o.hour) > 0.5) return; left--; add('sqsit', x + Math.cos(a) * 0.02, y + Math.sin(a) * 0.02, 0, 1, a, COATS[(i * 3 + o.hour) % 8], who++); });
    if (n >= 3 && !(n >= 6 && !s.carousel)) add('sqjet', s.fountain[0], s.fountain[1], 0, k * (1 + 0.03 * Math.sin(t * 7)), Math.sin(t * 0.9) * 0.25, '#ffffff');
    if (n >= 4) for (const i of [0, 1]) {   // two swings: with children, or still
      const f = kids ? Math.sin(t * 2.3 + i * 1.9) : 0, q = Math.round(f * 4), a = 0.4, y = (i ? 1.15 : -1.15) * k, x0 = s.swings[0] - Math.sin(a) * y, y0 = s.swings[1] + Math.cos(a) * y;
      add('sqseat' + (q + 4), x0, y0, 0, k, a, '');
      if (kids) { const g = q / 4 * SEAT, out = Math.sin(g) * 2.05 * k; add('sqsit', x0 + Math.cos(a) * out, y0 + Math.sin(a) * out, (2.75 - Math.cos(g) * 2.15) * k - 0.3, 0.66 * Math.max(0.8, k), a, COATS[i * 4 + 3]); }
    }
    if (n >= 5 && concert(o)) for (let i = 0; i < 4; i++) { const a = 1.2 + i * 1.3; add('sqman', s.bandstand[0] + Math.cos(a) * 1.7 * k, s.bandstand[1] + Math.sin(a) * 1.7 * k, 0.9 * k, k * (0.98 + 0.03 * Math.sin(t * 5 + i * 2)), Math.PI / 2 - 0.62, ['#b03a34', '#b03a34', '#2b4470', '#b03a34'][i]); }
    if (n >= 6) {
      const c = s.carousel || s.fountain, ck = carK(p), a0 = rides(o) ? t * 0.42 : 0.3;
      for (let i = 0; i < 8; i++) { const a = a0 + i / 8 * TAU, r = (i % 2 ? 2.7 : 4.1) * ck, up = rides(o) ? Math.sin(t * 1.9 + i * 1.7) * 0.28 : (i % 2) * 0.2; add('sqhorse', c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r, (1.5 + up) * ck, ck, a + Math.PI / 2, CLOTH[i % 4]); if (rides(o) && i % 3 !== 2) add('sqsit', c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r, (1.5 + up + 0.5) * ck, ck * 0.62, a + Math.PI / 2, COATS[(i * 5) % 8]); }
      add('sqroof', c[0], c[1], 0, ck, a0, '');
    }
    for (let i = 0; i < left; i++) {   // to and fro on the path, each on its side
      const q0 = pathAt(p, 0), v = (0.7 + rnd(i, 5) * 0.5) / (q0.l || 1), u = (rnd(i, 6) * 2 + t * v) % 2, back = u > 1, q = pathAt(p, back ? 2 - u : u), side = (0.5 + rnd(i, 7) * 0.8) * (i % 2 ? 1 : -1), f = p.spots.fountain, d = Math.hypot(q.x - f[0], q.y - f[1]), round = d < f[2] ? Math.sqrt(Math.max(0, f[2] * f[2] - d * d)) * (i % 2 ? 1 : -1) : 0;   // round the fountain
      const w = side + round;
      add('sqman', q.x - Math.sin(q.a) * w, q.y + Math.cos(q.a) * w, o.still ? 0 : Math.abs(Math.sin(t * 6 + i)) * 0.05, i % 5 === 3 ? 0.66 : 1, back ? q.a + Math.PI : q.a, COATS[(i * 3 + 1) % 8]);
    }
    if (o.hour >= 7 && o.hour < 21) for (let i = 0; i < 7; i++) {   // pigeons: they peck, one hops now and then
      const a = rnd(p.seed + i, 31) * TAU, r = p.spots.fountain[2] + 0.6 + rnd(p.seed + i, 32) * 1.6, hop = Math.floor(t / 2.5 + rnd(i, 33) * 9), b = a + (rnd(hop, i) - 0.5) * 0.5, u = Math.min(1, ((t / 2.5 + rnd(i, 33) * 9) % 1) * 6);
      add('sqbird', p.c[0] + Math.cos(b) * r, p.c[1] + Math.sin(b) * r, o.still ? 0 : Math.sin(u * Math.PI) * 0.35, 1.25, b * 3 + hop, '');
    }
    return l;
  }

  // ================ its ground, from above ================
  const hex = (h) => { const v = Number.parseInt(h.slice(1), 16); return [v >> 16 & 255, v >> 8 & 255, v & 255]; };
  const mix = (a, b, u) => 'rgb(' + a.map((v, i) => Math.round(v + (b[i] - v) * u)).join(',') + ')';
  const DARK = [30, 42, 92], SNOW = [240, 246, 255];
  function flat(g, p, n, o) {
    const c = (h) => { let v = hex(h); if (o.snow) v = v.map((x, i) => x + (SNOW[i] - x) * 0.6); return mix(v, DARK, 0.6 * (o.night || 0)); };
    const path = (l) => { g.beginPath(); l.forEach((q, i) => { if (i) g.lineTo(q[0], q[1]); else g.moveTo(q[0], q[1]); }); g.closePath(); };
    const disc = (x, y, r, col) => { g.fillStyle = c(col); g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); }, line = (col, w, ...l) => { g.strokeStyle = c(col); g.lineWidth = w; g.beginPath(); l.forEach((q, i) => { if (i) g.lineTo(q[0], q[1]); else g.moveTo(q[0], q[1]); }); g.stroke(); };
    g.save();
    g.lineJoin = 'round'; g.lineCap = 'butt';
    path(p.ring); g.fillStyle = c('#dcc59b'); g.fill();
    g.save(); g.clip();
    bare(g, p, c);
    const grown = o.grow && o.grow.from === 0 ? o.grow.t : 1;
    if (n >= 1) {
      if (grown < 1) { g.beginPath(); g.arc(p.c[0], p.c[1], Math.hypot(p.box[2] - p.box[0], p.box[3] - p.box[1]) * grown, 0, TAU); g.clip(); }
      paved(g, p, n, c, path, disc, line, o);
    }
    g.restore();
    path(p.ring); g.strokeStyle = c(n ? '#c9b083' : '#c2aa7c'); g.lineWidth = 0.5; g.stroke();
    if (n) { path(p.ring); g.strokeStyle = c('#fff4dc'); g.lineWidth = 0.2; g.stroke(); }
    g.restore();
  }
  function bare(g, p, c) {   // beige ground, trodden, a few stones and weeds
    const w = p.box[2] - p.box[0], h = p.box[3] - p.box[1];
    for (let i = 0; i < 26; i++) { const x = p.box[0] + w * rnd(p.seed + i, 41), y = p.box[1] + h * rnd(p.seed + i, 42), r = 0.8 + rnd(i, 43) * 2.6; g.globalAlpha = 0.35; g.fillStyle = c(i % 3 ? '#cdb384' : '#e8d5af'); g.beginPath(); g.ellipse(x, y, r, r * 0.7, i, 0, TAU); g.fill(); }
    g.globalAlpha = 1;
    for (let i = 0; i < 30; i++) { g.fillStyle = c(i % 2 ? '#a9b46a' : '#b79c6c'); g.beginPath(); g.arc(p.box[0] + w * rnd(p.seed + i, 44), p.box[1] + h * rnd(p.seed + i, 45), 0.12 + rnd(i, 46) * 0.2, 0, TAU); g.fill(); }
  }
  function paved(g, p, n, c, path, disc, line, o) {
    const [m1, m2] = p.m, s = p.spots, b = p.box, F = s.fountain, D = Math.hypot(b[2] - b[0], b[3] - b[1]);
    const stone = (h, a) => { g.globalAlpha = a; g.strokeStyle = c(h); };
    path(p.ring); g.fillStyle = c('#f0e0c0'); g.fill();
    const a = Math.atan2(m2[1] - m1[1], m2[0] - m1[0]), u = [Math.cos(a), Math.sin(a)], v = [-u[1], u[0]], tile = Math.max(1.5, D / 60);
    stone('#d6c093', 0.75); g.lineWidth = 0.09; g.beginPath();
    for (let i = -D / 2; i < D / 2; i += tile) for (const [q, r] of [[u, v], [v, u]]) { g.moveTo(p.c[0] + q[0] * i - r[0] * D, p.c[1] + q[1] * i - r[1] * D); g.lineTo(p.c[0] + q[0] * i + r[0] * D, p.c[1] + q[1] * i + r[1] * D); }
    g.stroke(); g.globalAlpha = 1;
    if (p.rim) {   // the lawn and the kerb round it
      const grass = o.snow ? '#dfe9ee' : '#8fcb62';
      g.save();
      path(p.ring); g.fillStyle = c(grass); g.fill();
      g.globalAlpha = 0.5; g.strokeStyle = c(o.snow ? '#eef5f8' : '#a3d975'); g.lineWidth = 1.5; g.beginPath();
      for (let i = -D / 2; i < D / 2; i += 3) { g.moveTo(p.c[0] + u[0] * i - v[0] * D, p.c[1] + u[1] * i - v[1] * D); g.lineTo(p.c[0] + u[0] * i + v[0] * D, p.c[1] + u[1] * i + v[1] * D); }
      g.stroke(); g.globalAlpha = 1;
      flowers(g, p, c, o);
      path(p.ring); g.strokeStyle = c('#c9ae7c'); g.lineWidth = p.rim * 2 + 0.7; g.stroke(); g.strokeStyle = c('#fff1d3'); g.lineWidth = p.rim * 2 + 0.4; g.stroke(); g.strokeStyle = c('#f0e0c0'); g.lineWidth = p.rim * 2; g.stroke();
      path(p.ring); g.setLineDash([0.12, tile - 0.12]); g.strokeStyle = c('#d6c093'); g.lineWidth = p.rim * 2; g.stroke(); g.setLineDash([]);
      path(p.ring); g.strokeStyle = c('#dc9f78'); g.lineWidth = p.rim * 1.1; g.globalAlpha = 0.35; g.stroke(); g.globalAlpha = 1; path(p.ring); g.strokeStyle = c('#f0e0c0'); g.lineWidth = p.rim * 0.9; g.stroke();
      g.restore();
    }
    // the ways: from its two longest sides, and one to each thing
    const to = Object.entries(s).filter(([id, q]) => q && id !== 'fountain').map(([, q]) => q);
    for (const [w, h] of [[4.4, '#c9ae7c'], [4, '#fff1d3'], [3.6, '#f3e3c4']]) line(h, w, m1, p.c, m2);
    for (const q of to) { line('#c9ae7c', 2.8, p.c, q); line('#f3e3c4', 2.2, p.c, q); }
    line('#f3e3c4', 3.6, m1, p.c, m2);
    g.setLineDash([0.9, 0.7]); line('#dc9f78', 0.55, m1, p.c, m2); g.setLineDash([]);
    for (const [id, q] of Object.entries(s)) {
      if (!q) continue;
      const r = q[2] + 0.7;
      disc(q[0], q[1], r + 0.35, '#c9ae7c'); disc(q[0], q[1], r + 0.12, '#fff1d3');
      if (id === 'swings') { disc(q[0], q[1], r - 0.3, '#ecd092'); for (let i = 0; i < 26; i++) { g.globalAlpha = 0.5; disc(q[0] + (rnd(i, 51) - 0.5) * r * 1.3, q[1] + (rnd(i, 52) - 0.5) * r * 1.3, 0.13, i % 2 ? '#d9b877' : '#f8e4b4'); } g.globalAlpha = 1; continue; }
      disc(q[0], q[1], r - 0.15, id === 'fountain' ? '#e7ae86' : '#f0d6ad');
      rose(g, q, r - 0.15, c, id === 'fountain');
    }
    if (n >= 3 || !p.rim) return;
    disc(F[0], F[1], F[2] * 0.42, '#c9ae7c'); disc(F[0], F[1], F[2] * 0.4, o.snow ? '#dfe9ee' : '#8fcb62');   // a round bed until the fountain comes
    for (let i = 0; i < 34; i++) disc(F[0] + Math.cos(i * 2.4) * F[2] * 0.36 * Math.sqrt(i / 34), F[1] + Math.sin(i * 2.4) * F[2] * 0.36 * Math.sqrt(i / 34), 0.22, BLOOM[i % 5]);
  }
  const BLOOM = ['#ff7f6e', '#ffd15c', '#ffffff', '#f59ac0', '#b48be0'];
  function rose(g, q, r, c, star) {   // stones laid in rings, and a star under the fountain
    g.strokeStyle = c('#fff1d3'); g.lineWidth = 0.14;
    for (let i = 1; i < 4; i++) { g.beginPath(); g.arc(q[0], q[1], r * i / 4, 0, TAU); g.stroke(); }
    if (!star) return;
    g.fillStyle = c('#fff1d3'); g.beginPath();
    for (let i = 0; i < 32; i++) { const a = i / 32 * TAU, d = i % 2 ? r * 0.8 : r * 0.97; if (i) g.lineTo(q[0] + Math.cos(a) * d, q[1] + Math.sin(a) * d); else g.moveTo(q[0] + d, q[1]); }
    g.closePath(); g.fill();
    g.fillStyle = c('#e7ae86'); g.beginPath(); g.arc(q[0], q[1], r * 0.78, 0, TAU); g.fill();
  }
  function flowers(g, p, c, o) {   // a bed all along the inner side of the paving, and one round the middle
    if (o.snow) return;
    const F = p.spots.fountain, dot = (x, y, i) => { if (!inside(p.ring, x, y)) return; g.fillStyle = c('#5fa648'); g.beginPath(); g.arc(x, y, 0.42, 0, TAU); g.fill(); g.fillStyle = c(BLOOM[i % 5]); g.beginPath(); g.arc(x + 0.08, y - 0.06, 0.24, 0, TAU); g.fill(); };
    const n = Math.round((F[2] + 2) * 9); for (let i = 0; i < n; i++) { const a = i / n * TAU, r = F[2] + 1.8 + (i % 2) * 0.55; dot(F[0] + Math.cos(a) * r, F[1] + Math.sin(a) * r, Math.floor(i / 3)); }
    const sg = area2(p.ring) > 0 ? 1 : -1;
    p.ring.forEach((A, i) => { const B = p.ring[(i + 1) % p.ring.length], l = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1, d = p.rim + 0.95; for (let t = d; t < l - d; t += 0.62) { const j = Math.round(t / 0.62); if (j % 14 > 8) continue; const e = d + (j % 2) * 0.5; dot(A[0] + (B[0] - A[0]) / l * t - (B[1] - A[1]) / l * sg * e, A[1] + (B[1] - A[1]) / l * t + (B[0] - A[0]) / l * sg * e, Math.floor(j / 3) + i); } });
  }

  // ================ all of it, in the slant of the page ================
  // the faces of a thing that look at the eye, farthest first -> on g, its foot at 0, 0
  function draw(g, name, turn, z, col, view, o) {
    const c = Math.cos(turn), s = Math.sin(turn), R = Math.cos(view.r), S = Math.sin(view.r), T = Math.cos(view.t), U = Math.sin(view.t), V = [S * U, R * U, T], night = o.night || 0;
    const L = [-R * 0.5 + S * 0.36, S * 0.5 + R * 0.36, 0.78], out = [];
    for (const f of faces(name)) {
      const N = [f.n[0] * c - f.n[1] * s, f.n[0] * s + f.n[1] * c, f.n[2]], open = name === 'sqjet' || name === 'sqflag';
      if (!open && N[0] * V[0] + N[1] * V[1] + N[2] * V[2] <= 0.001) continue;
      let d = 0;
      const p = f.p.map((q) => { const x = q[0] * c - q[1] * s, y = q[0] * s + q[1] * c; d += x * V[0] + y * V[1] + q[2] * V[2]; return [(x * R - y * S) * z, ((x * S + y * R) * T - q[2] * U) * z]; });
      out.push([d / f.p.length, p, f, 0.66 + 0.36 * Math.max(0, N[0] * L[0] + N[1] * L[1] + N[2] * L[2])]);
    }
    out.sort((a, b) => a[0] - b[0]);
    g.lineJoin = 'round'; g.lineWidth = 0.7;
    for (const [, p, f, sh] of out) {
      let v = hex(f.k === 1 || f.k === 5 ? col || f.c : f.c);
      if (f.k === 2 || f.k === 5) { const u = 0.25 + 0.75 * night; g.fillStyle = mix(v, f.k === 2 ? [255, 236, 170] : v.map((x) => Math.min(255, x + 50)), u); } else {
        v = v.map((x, i) => Math.min(255, x * sh * (1.04 - (1 - sh) * [0.1, 0.22, 0][i])));
        if (f.k === 4) v = v.map((x, i) => x + ([255, 255, 255][i] - x) * 0.12);
        g.fillStyle = mix(v, DARK, name === 'sqjet' ? 0.3 * night : (f.k === 4 ? 0.62 : 0.55) * night);
      }
      g.strokeStyle = g.fillStyle;
      g.beginPath(); p.forEach((q, i) => { if (i) g.lineTo(q[0], q[1]); else g.moveTo(q[0], q[1]); }); g.closePath(); g.fill(); g.stroke();
    }
  }
  const REACH = { sqfount: [5, 5.2], sqjet: [4, 5.2], sqband: [4.8, 6.8], sqcar: [5.6, 4.6], sqroof: [5.8, 8.4], sqstall: [2, 3.2], sqxmas: [2.2, 7], sqswing: [3.2, 3], sqlamp: [0.9, 5], sqsign: [2.4, 3.3], sqhorse: [1.5, 3.2] };
  const pics = new Map();   // things already drawn: name, turn (48 of them), size, colour, hour's dark
  const canvas = (w, h) => { const c = root.document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; };
  function sprite(name, turn, z, col, view, o) {
    const T = name === 'sqroof' ? turn % (TAU / 8) : turn, a = Math.round(T / TAU * 48) % 48, zz = Math.round(z * 20) / 20, k = [name, a, zz, col, view.q, Math.round((o.night || 0) * 8), Math.round(view.r * 50), Math.round(view.t * 50)].join('|');
    let s = pics.get(k);
    if (s) return s;
    const [r, up] = REACH[name] || (/^sqseat/.test(name) ? [1.7, 3] : [1.3, 2.2]), W = r * 2 * zz + 4, H = (up + r * 1.3) * zz + 4, c = canvas(W * view.q, H * view.q), g = c.getContext('2d');
    s = { c, x: W / 2, y: H - r * 0.66 * zz - 2, w: c.width / view.q, h: c.height / view.q };
    if (g) { g.scale(view.q, view.q); g.translate(s.x, s.y); draw(g, name, name === 'sqroof' ? T : a / 48 * TAU, zz, col, view, { night: Math.round((o.night || 0) * 8) / 8 }); }
    if (pics.size > 420) pics.clear();
    pics.set(k, s);
    return s;
  }
  // PAINTED: the files that are there. The pictures painted by hand, where there is one (mundo/art/street): file, px a metre, where its foot is; `only` = with everything on it
  const PAINTED = ['sq-fountain', 'sq-water', 'sq-bandstand', 'sq-carousel', 'sq-carousel-roof', 'sq-horse'], ART = { sqfount: ['sq-fountain', 160, 224], sqjet: ['sq-water', 160, 224], sqband: ['sq-bandstand', 144, 264], sqcar: ['sq-carousel', 192, 322], sqroof: ['sq-carousel-roof', 192, 322], sqhorse: ['sq-horse', 64, 132] }, ARTPX = 32;
  function painted(g, name, X, Y, z, turn, view, o) {
    const a = ART[name], im = a && o.art ? o.art(a[0]) : null;
    if (!im) return false;
    const k = z / ARTPX, x = turn + view.r, flip = name === 'sqhorse' && Math.cos(x) < 0 ? -1 : 1, night = o.night || 0, thin = name === 'sqhorse' ? Math.max(0.5, Math.abs(Math.cos(x))) : 1;
    const src = night > 0.05 && name !== 'sqjet' ? dusk(a[0], im, night) : im;
    g.save(); g.translate(X, Y); g.scale(k * flip * thin, k);
    if (name === 'sqjet') g.globalAlpha *= 0.86;
    if (name === 'sqhorse') g.drawImage(src, 0, 0, 128, 127, -a[1], -a[2] + 1.3 * 25, 128, 127);   // its pole ends on the platform's floor: the whole one passes the edge
    else g.drawImage(src, -a[1], -a[2]);
    g.restore();
    return true;
  }
  const dusks = {};
  function dusk(id, im, night) {
    const n = Math.round(night * 6), k = id + n;
    if (dusks[k]) return dusks[k];
    const c = canvas(im.naturalWidth, im.naturalHeight), g = c.getContext('2d');
    if (!g) return im;
    g.drawImage(im, 0, 0); g.globalCompositeOperation = 'source-atop'; g.fillStyle = 'rgba(26,36,84,' + 0.09 * n + ')'; g.fillRect(0, 0, c.width, c.height);
    return (dusks[k] = c);
  }
  const back = (t) => (t >= 1 ? 1 : 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2);
  const KINDS = { oak: 1, ash: 1 };
  // the still things and the moving ones together, back to front. The caller may ask for the ground alone (o.only = 'flat') or the things alone ('things')
  function paint(g, view, p, n, o, t) {
    if (o.only !== 'things') {
      const O = view.P(0, 0, 0), A = view.P(1, 0, 0), B = view.P(0, 1, 0);
      g.save(); g.transform(A[0] - O[0], A[1] - O[1], B[0] - O[0], B[1] - O[1], O[0], O[1]); flat(g, p, n, o); g.restore();
      if (o.only === 'flat') return;
    }
    const S = Math.sin(view.r), R = Math.cos(view.r), from = o.grow ? o.grow.from : n, was = o.grow ? new Set(things(p, from, o).map(tag)) : null, l = things(p, n, o).concat(moving(p, n, o, t || 0));
    const row = l.map((x) => [x[1] * S + x[2] * R + (LATER[x[0]] || 0) + x[3] * 0.001, x]).sort((a, b) => a[0] - b[0]);
    let nth = 0;
    for (const [, x] of row) {
      const q = view.P(x[1], x[2], 0), Z = view.z * x[4];
      if (q[0] < -80 || q[1] < -60 || q[0] > view.w + 80 || q[1] > view.h + 160) continue;
      const grown = was && !was.has(tag(x)) ? back(Math.max(0, Math.min(1, (o.grow.t - 0.12 - 0.42 * ((nth++ * 7 % 12) / 12)) / 0.42))) : 1;
      if (grown <= 0.01) continue;
      one(g, view, x, q, Z, grown, o);
    }
    if (o.night > 0.05) glow(g, view, p, n, o);
  }
  // round things that others stand on or go round: drawn after what is on them would be wrong, so the platform goes first and the roof last
  const LATER = { sqcar: -5.4, sqroof: 5.6, sqband: -1.2, sqjet: 0.2, sqfount: 0 };
  const tag = (x) => x[0].replace(/^sqseat\d/, 'sqseat') + (x[0] === 'sqman' || x[0] === 'sqsit' || x[0] === 'sqbird' ? '' : x[0].startsWith('sqhorse') || x[0] === 'sqroof' ? '' : Math.round(x[1]) + ',' + Math.round(x[2]));
  function one(g, view, x, q, Z, grown, o) {
    const [name, , , up, size, turn, col] = x, lift = up * view.z * Math.sin(view.t);
    if (KINDS[name]) { shade(g, q, 2.4 * Z * grown, view); if (o.tree) o.tree(g, q[0], q[1], Z * grown, name, turn); return; }
    if (!SMALL.has(name) && name !== 'sqroof' && name !== 'sqjet') shade(g, q, (REACH[name] || [0.7])[0] * Z * 0.92 * grown, view);
    if (!lift && SMALL.has(name)) shade(g, q, 0.36 * Z, view);
    if (Z * (name === 'sqbird' ? 0.4 : 1.4) < 1.5) return;
    if (painted(g, name, q[0], q[1] - lift, Z * grown, turn, view, o)) return;
    const s = sprite(name, ((turn % TAU) + TAU) % TAU, view.z * size, col, view, o);
    if (name === 'sqjet') { g.save(); g.globalAlpha *= 0.86; }
    g.drawImage(s.c, q[0] - s.x * grown, q[1] - lift - s.y * grown, s.w * grown, s.h * grown);
    if (name === 'sqjet') g.restore();
    const f = x[7] !== undefined && o.faces ? o.faces[x[7]] : null, r = 0.62 * Z;   // one of the player's neighbours: the face they know
    if (!f || r < 4) return;
    const y = q[1] - 1.55 * Z;
    g.save(); g.fillStyle = '#fff9ea'; g.beginPath(); g.arc(q[0], y, r + 1, 0, TAU); g.fill(); g.beginPath(); g.arc(q[0], y, r, 0, TAU); g.clip(); g.drawImage(f, q[0] - r, y - r, r * 2, r * 2); g.restore();
  }
  const SMALL = new Set(['sqman', 'sqsit', 'sqbird', 'sqhorse', 'sqflag', 'sqbulb', 'sqseat0', 'sqseat1', 'sqseat2', 'sqseat3', 'sqseat4', 'sqseat5', 'sqseat6', 'sqseat7', 'sqseat8']);
  function shade(g, q, r, view) { g.fillStyle = 'rgba(40,28,58,.2)'; g.beginPath(); g.ellipse(q[0] + r * 0.16, q[1] + r * 0.05, Math.max(1, r), Math.max(0.6, r * Math.cos(view.t)), 0, 0, TAU); g.fill(); }
  // the lamps' light on the ground and round their globes, the warm light of the carousel, the bandstand and the fountain
  let halo = null;
  function glow(g, view, p, n, o) {
    if (n < 2) return;
    if (!halo) { halo = canvas(64, 64); const h = halo.getContext('2d'), q = h.createRadialGradient(32, 32, 0, 32, 32, 32); q.addColorStop(0, 'rgba(255,226,150,1)'); q.addColorStop(0.35, 'rgba(255,205,120,.4)'); q.addColorStop(1, 'rgba(255,190,100,0)'); h.fillStyle = q; h.fillRect(0, 0, 64, 64); }
    const at = (x, y, up, r, a, low) => { const q = view.P(x, y, up), R = r * view.z; g.globalAlpha = a * o.night; g.drawImage(halo, q[0] - R, q[1] - R * low, R * 2, R * 2 * low); }, k = p.k, s = p.spots;
    g.save(); g.globalCompositeOperation = 'lighter';
    for (const [x, y] of p.lamps) { at(x, y, 0, 6.5, 0.42, 0.6); at(x, y, 4, 1.6, 0.8, 1); }
    if (n >= 3 && !(n >= 6 && !s.carousel)) { at(s.fountain[0], s.fountain[1], 0.6, 6 * k, 0.4, 0.6); at(s.fountain[0], s.fountain[1], 2.6 * k, 3 * k, 0.35, 1); }
    if (n >= 5) { at(s.bandstand[0], s.bandstand[1], 1, 7 * k, 0.6, 0.6); at(s.bandstand[0], s.bandstand[1], 3 * k, 4.4 * k, 0.45, 0.8); }
    if (n >= 6) { const c = s.carousel || s.fountain; at(c[0], c[1], 0.5, 10 * k, 0.75, 0.6); at(c[0], c[1], 3 * k, 7 * k, 0.5, 0.8); }
    if (o.market) for (const [x, y] of p.stalls) at(x, y, 1.4, 3, 0.5, 0.8);
    g.restore();
  }
  // one thing alone in a picture of w x h px (the pages' small pictures): step i
  const FACE = ['', 'sqbench', 'sqfount', 'sqswing', 'sqband', 'sqcar'];
  function icon(i, w, h, q, o) {
    const c = canvas(w * q, h * q), g = c.getContext('2d'), v = { r: 0.62, t: 0.92, q, w, h }, O = { night: 0, ...o };
    if (!g) return c;
    c.style.width = w + 'px'; c.style.height = h + 'px';
    g.scale(q, q);
    const put = (name, x, y, m, turn, col, up) => { const z = Math.min(w, h) / m; if (painted(g, name, x, y - (up || 0) * z * Math.sin(v.t), z, turn, v, O)) return; const s = sprite(name, turn, z, col || '', v, O); g.drawImage(s.c, x - s.x, y - (up || 0) * z * Math.sin(v.t) - s.y, s.w, s.h); };
    if (i === 0) { g.save(); g.translate(w / 2, h * 0.72); g.scale(1, 0.6); g.rotate(0.62); const e = Math.min(w, h) * 0.32; for (let a = -1; a < 1; a++) for (let b = -1; b < 1; b++) { g.fillStyle = (a + b) % 2 ? '#e7ae86' : '#f3e3c4'; g.fillRect(a * e, b * e, e - 1, e - 1); } g.restore(); if (O.tree) O.tree(g, w / 2, h * 0.76, Math.min(w, h) / 9.5, 'oak', 1); } else if (i === 1) { put('sqlamp', w * 0.72, h * 0.9, 5.2, 0); put('sqbench', w * 0.42, h * 0.84, 3.3, 0.95); } else if (i === 3) { put('sqswing', w / 2, h * 0.86, 6.4, 0.4); for (const y of [-1.15, 1.15]) put('sqseat' + (y < 0 ? 6 : 2), w / 2 + (-Math.sin(0.4) * y * Math.cos(0.62) - Math.cos(0.4) * y * Math.sin(0.62)) * Math.min(w, h) / 6.4, h * 0.86 + (-Math.sin(0.4) * y * Math.sin(0.62) + Math.cos(0.4) * y * Math.cos(0.62)) * 0.606 * Math.min(w, h) / 6.4, 6.4, 0.4); } else {
      const m = i === 2 ? 10.2 : i === 4 ? 10.6 : 13, y = h * (i === 2 ? 0.7 : 0.78);
      put(FACE[i], w / 2, y, m, i === 4 ? Math.PI / 2 - 0.62 : 0);
      if (i === 2) put('sqjet', w / 2, y, m, 0, '#ffffff');
      if (i === 5) { const z = Math.min(w, h) / m; for (const a of [3.6, 4.6, 5.6, 0.4, 1.4, 2.4].sort((e, f) => Math.sin(e + 0.62) - Math.sin(f + 0.62))) put('sqhorse', w / 2 + Math.cos(a + 0.62) * 3.9 * z, y + Math.sin(a + 0.62) * 3.9 * z * 0.606, m, a + Math.PI / 2, CLOTH[Math.round(a) % 4], 1.5); put('sqroof', w / 2, y, m, 0.2); }
    }
    return c;
  }
  // the market of Christmas: 1 December to 6 January, on the phone's own days
  const marketOn = (d) => d.getMonth() === 11 || (d.getMonth() === 0 && d.getDate() <= 6);

  const X = { STEPS, price, near, find, plan, things, moving, faces, NAMES, flat, paint, icon, inside, marketOn, concert, kidsNow, CROWD, PAINTED, FAR, LEAST, MOST, SIZES, ringOf };
  if (typeof module !== 'undefined' && module.exports) module.exports = X;
  else root.TzSquare = X;
})(typeof window !== 'undefined' ? window : globalThis);
