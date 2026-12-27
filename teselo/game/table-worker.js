/* Teselo 1.9.0 L7 F4 «Your street on your table»: the solid of one block, or of a few in a row, as Android's own 3D viewer wants it (a .glb) and as a
 * 3D printer wants it (a .stl). A worker of its own: arithmetic only, no canvas, no network, no store. It is told what each house wears (game/table.js)
 * and never which street it is, who plays or in which city; what it writes has none of that in it, apart from the letters on the plate.
 *   <- { k: 'build', p }           p = { blocks: [{ houses: [{ h, polys, face, hue, tone, sur, foot, roof: [kind, colour], colM, own, shop, words, cloth, up }],
 *                                  mail, flag }], name: { w, h, data } | null, osm: the same, real, night, lit }. Metres, x to the right, y to whoever looks.
 *                                  name and osm: a line of writing as a picture (0..255 a point); the letters are cut out of it here
 *   -> { k: 'built', m }           m = { pos, nor, uv, idx, from1, size, atlas: { w, h, at: [{ k, x, y, w, h, ... }], pal }, scale, view }
 *   <- { k: 'glb', jpg, glow }     the painted picture and the one of its lights (null: by day) -> { k: 'glb', b }
 *   <- { k: 'stl', p }             -> { k: 'stl', b, mm: [x, y, z] }
 *   <- { k: 'shapes', names }     -> { k: 'shapes', l: { name: { pos, nor, col } } }     what drives in each time (game/here.js), y up; col[3]: 0 paint, 1 light, 2 its own colour
 *   p.here = { age: 0 now, 1 1925, 2 1985, 3 2125 }: the street in real size for the camera (game/here.js): what stands in it is of that time, and m.here tells
 *                                  { pave, x, z: the middle of its front, walls: those that look to the front, [x, z, length, floor, columns, shop, how far it turns to the right] }
 *   -> { k: 'no', at, e }          it could not
 * The .glb: one mesh, one picture, two materials (the walls; what gives light), metres, y up, its foot at 0. The .stl: millimetres, every piece closed
 * and one inside the other, nothing hangs in the air: it prints in one go with no supports.
 * node: test/table.test.js */
(function (root) {
  'use strict';
  const FLOOR = 3.4, COVER = 3.2, WIDE = 35, PRINT = 120;   // metres of a floor and of a piece of roof; cm of the plate on the table; mm of the printed one
  const TURN = 0.62;                                        // from where the street is seen in the game
  const rnd = (a, b) => { let h = Math.imul(a + 0x9e37, 0x85ebca6b) ^ Math.imul(b + 0x79b9, 0xc2b2ae35); h ^= h >>> 13; h = Math.imul(h, 0x27d4eb2f); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const rgb = (h) => [1, 3, 5].map((i) => Number.parseInt(h.slice(i, i + 2), 16));
  const mix = (a, b, t) => { const p = rgb(a), q = rgb(b); return '#' + p.map((v, i) => Math.round(v + (q[i] - v) * t).toString(16).padStart(2, '0')).join(''); };

  // ---------------- the shapes the city in real light and the roofs already have: the same files ----------------
  let CITY = null, ROOFS = null, LT = null, past = false;
  const tiled = new Set();                                  // the houses with tiles, by the number that city.js gives them
  function tools(load) {
    if (CITY) return;
    root.window = root;
    root.M = { light: { face: { rnd: (a, b) => { if (b === 77) return tiled.has(Math.floor(a / 1000)) ? 0 : 1; return rnd(a, b); } }, sky: { linOf: (c) => { const v = rgb(c); return [v[0] * 65536 + v[1] * 256 + v[2], 0, 0]; } } } };
    ROOFS = load();
    LT = root.M.light; CITY = LT.city;
  }
  // the things of other times: the same file as the city's (mundo/light/era.js)
  function ages(load) {
    if (past) return;
    Object.assign(LT, { E: LT.E || {}, gpu: LT.gpu || { KIND: {} } }); root.M.on = () => {}; root.M.loaded = [];
    load(); LT.era.meshes(); past = true;
  }
  const whole = (g) => { for (;;) { const r = g.next(); if (r.done) return r.value; } };

  // ---------------- plane geometry ----------------
  const area = (p) => { let a = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += p[i][0] * q[1] - q[0] * p[i][1]; } return a / 2; };
  const near = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) < 1e-6;
  const key = (a, b) => a[0].toFixed(3) + ' ' + a[1].toFixed(3) + ' ' + b[0].toFixed(3) + ' ' + b[1].toFixed(3);
  function clean(p) { const o = []; for (const q of p) if (!o.length || !near(o[o.length - 1], q)) o.push(q); while (o.length > 1 && near(o[0], o[o.length - 1])) o.pop(); return o; }
  function inside(p, x, y) {
    let c = false;
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > y) !== (p[j][1] > y) && x < (p[j][0] - p[i][0]) * (y - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) c = !c;
    return c;
  }
  function toLine(l, x, y) {
    let d = 1e9;
    for (let i = 0; i < l.length; i++) { const a = l[i], b = l[(i + 1) % l.length], dx = b[0] - a[0], dy = b[1] - a[1], u = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1))); d = Math.min(d, Math.hypot(a[0] + dx * u - x, a[1] + dy * u - y)); }
    return d;
  }
  function hull(pts) {
    const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]), half = (l) => {
      const h = [];
      for (const q of l) { while (h.length > 1 && (h[h.length - 1][0] - h[h.length - 2][0]) * (q[1] - h[h.length - 2][1]) - (h[h.length - 1][1] - h[h.length - 2][1]) * (q[0] - h[h.length - 2][0]) <= 1e-9) h.pop(); h.push(q); }
      h.pop(); return h;
    };
    return half(p).concat(half(p.reverse()));
  }
  // a convex outline (as hull gives it) made wider by m, its corners round
  function wider(p, m) {
    const o = [], n = p.length, dir = (a, b) => Math.atan2(-(b[0] - a[0]), b[1] - a[1]);   // of the outside of a -> b
    for (let i = 0; i < n; i++) {
      const a = dir(p[(i + n - 1) % n], p[i]);
      let t = dir(p[i], p[(i + 1) % n]) - a;
      while (t < 0) t += Math.PI * 2;
      const k = Math.max(1, Math.ceil(t / 0.4));
      for (let j = 0; j <= k; j++) o.push([p[i][0] + Math.cos(a + t * j / k) * m, p[i][1] + Math.sin(a + t * j / k) * m]);
    }
    return clean(o);
  }
  function rounded(x0, y0, x1, y1, r) {
    const o = [];
    for (const [x, y, a] of [[x1 - r, y1 - r, 0], [x0 + r, y1 - r, 1], [x0 + r, y0 + r, 2], [x1 - r, y0 + r, 3]]) for (let j = 0; j <= 6; j++) { const t = (a + j / 6) * Math.PI / 2; o.push([x + Math.cos(t) * r, y + Math.sin(t) * r]); }
    return o;
  }

  // ---------------- letters: a picture of a line of writing -> its outlines, each with the holes in it ----------------
  function outlines(m) {
    const W = m.w, H = m.h, D = m.data, at = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? 0 : D[y * W + x]), T = 128, next = new Map(), where = new Map();
    // the side between two points of the grid, and where on it the edge of the letter is
    const side = (x, y, X, Y) => {
      const k = X !== x ? (Math.min(x, X) + 2) * 2 + (y + 2) * (W + 5) * 2 : (x + 2) * 2 + 1 + (Math.min(y, Y) + 2) * (W + 5) * 2;
      if (!where.has(k)) { const a = at(x, y), b = at(X, Y), t = a === b ? 0.5 : (T - a) / (b - a), u = Math.max(0.02, Math.min(0.98, t)); where.set(k, [x + (X - x) * u, y + (Y - y) * u]); }
      return k;
    };
    for (let y = -1; y < H; y++) for (let x = -1; x < W; x++) {
      const c = [at(x, y) >= T, at(x + 1, y) >= T, at(x + 1, y + 1) >= T, at(x, y + 1) >= T], P = [[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1]];
      if (c[0] === c[1] && c[1] === c[2] && c[2] === c[3]) continue;
      // each way in to the letter, with the way out that comes next round the square
      for (let i = 0; i < 4; i++) {
        if (c[i] || !c[(i + 1) % 4]) continue;
        let j = (i + 1) % 4;
        while (c[(j + 1) % 4]) j = (j + 1) % 4;
        next.set(side(...P[j], ...P[(j + 1) % 4]), side(...P[i], ...P[(i + 1) % 4]));
      }
    }
    const loops = [];
    while (next.size) {
      const first = next.keys().next().value, l = [];
      for (let k = first; next.has(k);) { l.push(where.get(k)); const n = next.get(k); next.delete(k); k = n; }
      const s = plain(l, H / 130);
      if (s.length > 2 && Math.abs(area(s)) > 3) loops.push(s);
    }
    const out = loops.filter((l) => area(l) > 0).map((l) => ({ l, h: [] }));
    for (const l of loops) if (area(l) < 0) { const o = out.filter((q) => inside(q.l, l[0][0], l[0][1])).sort((a, b) => Math.abs(area(a.l)) - Math.abs(area(b.l)))[0]; if (o) o.h.push(l); }
    return out;
  }
  // a closed line with fewer points, never more than e from where it was (Douglas-Peucker)
  function plain(l, e) {
    if (l.length < 5) return l;
    let far = 0, d = 0;
    l.forEach((q, i) => { const r = Math.hypot(q[0] - l[0][0], q[1] - l[0][1]); if (r > d) { d = r; far = i; } });
    const walk = (a, b, o) => {
      let m = 0, k = -1;
      const p = l[a], q = l[b % l.length], n = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
      for (let i = a + 1; i < b; i++) { const r = Math.abs((q[0] - p[0]) * (l[i][1] - p[1]) - (q[1] - p[1]) * (l[i][0] - p[0])) / n; if (r > m) { m = r; k = i; } }
      if (m > e) { walk(a, k, o); walk(k, b, o); } else o.push(p);
    };
    const o = [];
    walk(0, far, o); walk(far, l.length, o);
    return o;
  }
  // a letter with its holes as one ring that walks to each hole and back
  function joined(x) {
    let r = x.l.map((q) => q);
    const cross = (a, b, c, d) => { const o = (p, q, s) => (q[0] - p[0]) * (s[1] - p[1]) - (q[1] - p[1]) * (s[0] - p[0]); return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0; };
    for (const h of [...x.h].sort((a, b) => Math.max(...b.map((q) => q[0])) - Math.max(...a.map((q) => q[0])))) {
      const l = [], walls = [r, ...x.h];
      r.forEach((p, i) => h.forEach((q, j) => l.push([Math.hypot(p[0] - q[0], p[1] - q[1]), i, j])));
      l.sort((a, b) => a[0] - b[0]);
      const at = l.find(([, i, j]) => !walls.some((w) => w.some((p, k) => cross(r[i], h[j], p, w[(k + 1) % w.length])))) || l[0];
      r = [...r.slice(0, at[1] + 1), ...h.slice(at[2]), ...h.slice(0, at[2] + 1), ...r.slice(at[1])];
    }
    return r;
  }
  // the letters as closed solids: told to put([triangle ...]) one by one. to(u, v, w): a place in the picture and how far out of it
  function letters(m, to, deep, foot, put) {
    for (const x of outlines(m)) {
      const r = joined(x), t = CITY.tri(r, true), l = [];
      for (let i = 0; i < t.length; i += 3) { const p = [r[t[i]], r[t[i + 1]], r[t[i + 2]]]; l.push(p.map((q) => to(q[0], q[1], deep)), [p[2], p[1], p[0]].map((q) => to(q[0], q[1], foot))); }
      for (const w of [x.l, ...x.h]) w.forEach((a, i) => { const b = w[(i + 1) % w.length]; l.push([to(...a, foot), to(...b, foot), to(...b, deep)], [to(...a, foot), to(...b, deep), to(...a, deep)]); });
      put(l);
    }
  }

  // ---------------- the street laid on its plate: turned so that it looks to the front, about its own middle ----------------
  function lay(p) {
    const H = p.blocks.map((b) => hull(b.houses.flatMap((h) => h.polys.flat()))), all = hull(H.flat());
    let best = null;
    const box = (a) => { const c = Math.cos(a), s = Math.sin(a), l = all.map((q) => [q[0] * c + q[1] * s, q[1] * c - q[0] * s]), x = l.map((q) => q[0]), y = l.map((q) => q[1]); return { a, x0: Math.min(...x), x1: Math.max(...x), y0: Math.min(...y), y1: Math.max(...y) }; };
    all.forEach((q, i) => { const r = all[(i + 1) % all.length], b = box(Math.atan2(r[1] - q[1], r[0] - q[0])), m = (b.x1 - b.x0) * (b.y1 - b.y0); if (!best || m < best.m - 1e-6) best = { ...b, m }; });
    let on = null;
    for (let k = 0; k < 4; k++) {
      const b = box(best.a + k * Math.PI / 2), w = Math.log((b.x1 - b.x0) / (b.y1 - b.y0)), s = Math.cos(TURN) * Math.cos(b.a) - Math.sin(TURN) * Math.sin(b.a) + Math.max(-1, Math.min(1, w * 2)) * 0.8;
      if (!on || s > on.s) on = { ...b, s };
    }
    const c = Math.cos(on.a), s = Math.sin(on.a), mx = (on.x0 + on.x1) / 2, my = (on.y0 + on.y1) / 2, put = (q) => [q[0] * c + q[1] * s - mx, q[1] * c - q[0] * s - my];
    let gap = 1e9;
    H.forEach((h, i) => H.forEach((g, j) => { if (i < j) for (const [u, v] of [[h, g], [g, h]]) for (const q of u) gap = Math.min(gap, toLine(v, q[0], q[1])); }));
    const m = Math.max(1, Math.min(4.2, (gap - 1.6) / 2));
    const blocks = p.blocks.map((b, i) => ({ ...b, hull: hull(H[i].map(put)), houses: b.houses.map((h) => ({ ...h, polys: h.polys.map((l) => clean(l.map(put))).filter((l) => l.length > 2 && Math.abs(area(l)) > 1) })).filter((h) => h.polys.length) }));
    for (const b of blocks) b.pave = wider(b.hull, m);
    const w = on.x1 - on.x0 + m * 2, d = on.y1 - on.y0 + m * 2, side = Math.max(w, d) * 0.045, W = w + side * 2, D = d + side * 2;
    return { blocks, m, W, D, lip: 0, get cm() { return Math.max(W, D) / WIDE; } };
  }
  // the wall of its shop: long, with nothing before it, looking to the front if it can
  function shopWall(h, all) {
    let best = null;
    for (const p of h.polys) {
      const sg = area(p) > 0 ? 1 : -1;
      p.forEach((a, i) => {
        const b = p[(i + 1) % p.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (l < 2.6) return;
        const n = [(b[1] - a[1]) / l * sg, -(b[0] - a[0]) / l * sg], x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2, s = Math.min(l, 13) * (0.35 + Math.max(0, n[1]) + Math.abs(n[0]) * 0.15);
        if (best && s <= best.s) return;
        if (all.some((o) => o.polys.some((q) => [0.6, 2, 4.5].some((d) => inside(q, x + n[0] * d, y + n[1] * d))))) return;
        best = { s, x, y, n, l, u: [n[1], -n[0]] };          // u: to the right of whoever stands before it
      });
    }
    return best;
  }

  // ================ the solid for the table ================
  function build(p) {
    const L = lay(p), few = L.blocks.length > 1, AGE = p.here ? p.here.age : 0, fronts = [], WIDER = few ? 2 : 1, pos = [], nor = [], uv = [], ref = [], idx = [[], []], R = [], by = new Map(), pal = [], pals = new Map();
    const all = L.blocks.flatMap((b) => b.houses), cm = L.cm;
    const region = (k, w, h, o) => { const id = [k, ...Object.values(o).map((v) => (typeof v === 'object' ? JSON.stringify(v) : v))].join('|'); if (!by.has(id)) { by.set(id, R.length); R.push({ k, w, h, ...o }); } return by.get(id); };
    const paint = (c, g) => { const k = c + (g ? '*' : ''); if (!pals.has(k)) { pals.set(k, pal.length); pal.push([c, g ? 1 : 0]); } return pals.get(k); };
    // a corner: place (street metres), where it looks, its place in the picture (r = -1: the colour number u)
    let room = 1 << 16, table = new Int32Array(room);
    const sum = (i) => { let h = Math.imul(was[i * 8], 73856093); for (let k = 1; k < 8; k++) h = Math.imul(h ^ was[i * 8 + k], 19349663 + k * 83492); return (h ^ (h >>> 15)) >>> 0; }, was = [];
    function corner(q, n, r, u, v) {
      const i = ref.length, nn = Math.round(n[0] * 60) * 16384 + Math.round(n[1] * 60) * 128 + Math.round(n[2] * 60), a = [Math.round(q[0] * 500), Math.round(q[1] * 500), Math.round(q[2] * 500), nn, r, Math.round(u * 2000), Math.round(v * 2000), 0];
      for (let k = 0; k < 8; k++) was[i * 8 + k] = a[k];
      for (let h = sum(i) % room; ; h = (h + 1) % room) {
        const j = table[h] - 1;
        if (j < 0) { table[h] = i + 1; break; }
        const z = j * 8;
        if (was[z] === a[0] && was[z + 1] === a[1] && was[z + 2] === a[2] && was[z + 3] === nn && was[z + 4] === r && was[z + 5] === a[5] && was[z + 6] === a[6]) return j;
      }
      pos.push(q[0], q[2], q[1]); nor.push(n[0], n[2], n[1]); uv.push(u, v); ref.push(r);
      if (ref.length * 2 > room) {
        room *= 2; table = new Int32Array(room);
        for (let j = 0; j < ref.length; j++) { let h = sum(j) % room; while (table[h]) h = (h + 1) % room; table[h] = j + 1; }
      }
      return i;
    }
    const cross = (a, b, c) => { const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]; return [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; };
    // N: one normal for the three, or one each. The order of the corners follows it (in the file y and z change places, so the turn too)
    function tri(P, N, r, T, m) {
      const x = cross(...P), l = Math.hypot(...x);
      if (l < 1e-7) return;
      const n = N || x.map((v) => v / l), each = Array.isArray(n[0]), a = each ? [0, 1, 2].map((i) => n[0][i] + n[1][i] + n[2][i]) : n;
      const i = P.map((q, j) => corner(q, each ? n[j] : n, r, T[j][0], T[j][1]));
      if (i[0] === i[1] || i[1] === i[2] || i[0] === i[2]) return;
      if (x[0] * a[0] + x[1] * a[1] + x[2] * a[2] > 0) idx[m || 0].push(i[0], i[2], i[1]); else idx[m || 0].push(i[0], i[1], i[2]);
    }
    const flat = (P, N, c, g) => { const u = [paint(c, g), 0]; for (let i = 2; i < P.length; i++) tri([P[0], P[i - 1], P[i]], N, -1, [u, u, u], g ? 1 : 0); };
    const quad = (P, N, r, x0, y0, x1, y1, m) => { const T = [[x0, y1], [x1, y1], [x1, y0], [x0, y0]]; tri([P[0], P[1], P[2]], N, r, [T[0], T[1], T[2]], m); tri([P[0], P[2], P[3]], N, r, [T[0], T[2], T[3]], m); };
    // a flat piece whose picture repeats: cut where the picture ends. T: its place counted in pictures
    function repeat(P, N, r, T) {
      const lo = [0, 1].map((k) => Math.floor(Math.min(...T.map((t) => t[k])) + 1e-6)), hi = [0, 1].map((k) => Math.ceil(Math.max(...T.map((t) => t[k])) - 1e-6));
      for (let i = lo[0]; i < hi[0]; i++) for (let j = lo[1]; j < hi[1]; j++) {
        let l = P.map((q, k) => [...q, ...T[k]]);
        for (const [k, at, s] of [[3, i, 1], [3, i + 1, -1], [4, j, 1], [4, j + 1, -1]]) {
          const o = [];
          l.forEach((a, n) => { const b = l[(n + 1) % l.length], da = (a[k] - at) * s, db = (b[k] - at) * s; if (da >= -1e-9) o.push(a); if ((da > 1e-9 && db < -1e-9) || (da < -1e-9 && db > 1e-9)) { const t = da / (da - db); o.push(a.map((v, z) => v + (b[z] - v) * t)); } });
          l = o;
          if (l.length < 3) break;
        }
        for (let n = 2; n < l.length; n++) { const q = [l[0], l[n - 1], l[n]]; tri(q.map((a) => a.slice(0, 3)), N, r, q.map((a) => [Math.max(0, Math.min(1, a[3] - i)), Math.max(0, Math.min(1, a[4] - j))])); }
      }
    }
    // a wall a -> b (left to right for whoever looks at it) from z0 to z1 with fl floors; ground: its first one has the door
    function wall(h, a, b, n, z0, z1, fl, ground) {
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]), N = [n[0], n[1], 0], at = (x, z) => [a[0] + (b[0] - a[0]) * x / l, a[1] + (b[1] - a[1]) * x / l, z], cols = l < 1.7 ? 0 : Math.max(1, Math.round(l / h.colM));
      if (l < 0.02) return;
      if (!cols) { flat([at(0, z0), at(l, z0), at(l, z1), at(0, z1)], N, h.tone); return; }
      const fh = (z1 - z0) / fl, cw = l / cols, t = region('tile', 3, 2, { id: h.face, hue: h.hue }), seed = Math.trunc(Math.abs(a[0] * 31 + a[1] * 57)) + h.i * 13;
      const piece = (r, X, Y, w, k, x0, y0, m) => quad([at(X * cw, Y), at((X + w) * cw, Y), at((X + w) * cw, Y + k * fh), at(X * cw, Y + k * fh)], N, r, x0 / 3, y0, (x0 + w) / 3, y0 + (r === t ? k / 2 : 1), m);
      if (ground && p.here && n[1] > 0.6 && l > 3) fronts.push([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, l, fh, cols, h.i, n[0]]);
      if (ground) { const s = region('strip', 4, 1, { id: h.face, hue: h.hue }); for (let x = 0; x < cols; x += 3) piece(s, x, z0, Math.min(3, cols - x), 1, 0, 0); }
      const top = fl - (ground ? 1 : 0), z = ground ? z0 + fh : z0;
      if (!p.night) { for (let y = 0; y < top; y += 2) for (let x = 0; x < cols; x += 3) piece(t, x, z + y * fh, Math.min(3, cols - x), Math.min(2, top - y), 0, y + 2 > top ? 0.5 : 0); return; }
      // by night window by window: those with light are of the other material. Neighbours alike go in one piece, up to where the picture ends
      const on = (x, y) => (rnd(seed + x * 7, y * 29) < p.lit ? 1 : 0);
      for (let y = 0; y < top; y++) for (let x = 0; x < cols;) { let w = 1; while (x + w < cols && (x + w) % 3 && on(x + w, y) === on(x, y)) w++; piece(t, x, z + y * fh, w, 1, x % 3, y % 2 ? 0 : 0.5, on(x, y)); x += w; }
    }
    // a shape of the city or of the roofs (ten numbers a corner), at x, y, z, turned by a, k times its size
    function thing(v, x, y, z, a, k, leaf) {
      const c = Math.cos(a), s = Math.sin(a);
      for (let i = 0; i < v.length; i += 30) {
        const kind = v[i + 9], col = kind === 3 ? leaf : '#' + v[i + 6].toString(16).padStart(6, '0'), g = kind === 2 && p.night, u = [paint(col, g), 0], P = [], N = [];
        for (let j = i; j < i + 30; j += 10) { P.push([x + (v[j] * c - v[j + 1] * s) * k, y + (v[j] * s + v[j + 1] * c) * k, z + v[j + 2] * k]); N.push([v[j + 3] * c - v[j + 4] * s, v[j + 3] * s + v[j + 4] * c, v[j + 5]]); }
        tri(P, N, -1, [u, u, u], g ? 1 : 0);
      }
    }
    const shape = (f, ...at) => thing(CITY.shape(f), ...at);

    // ---- the houses: walls here, and what is over them from the city's own builder
    const rings = [];
    tiled.clear();
    all.forEach((h, i) => { h.i = i; for (const q of h.polys) { const n = rings.length; if (h.roof[0] !== 'terrace') tiled.add(n + 1); rings.push({ h, p: q, main: q === h.polys.reduce((m, o) => (Math.abs(area(o)) > Math.abs(area(m)) ? o : m)) }); } });
    const sh = whole(CITY.houses({ B: rings.map((r, i) => ({ k: { i: 0 }, p: [...r.p, r.p[0]], m: [((i + 1) * 1000 + 0.5) / 7.3, 0], h: r.h.h })) }, 'ES')), F = CITY.F, bytes = new Int8Array(sh.vert.buffer, sh.vert.byteOffset);
    const face = new Map();
    for (const r of rings) r.p.forEach((a, i) => face.set(key(a, r.p[(i + 1) % r.p.length]), r));
    sh.list.forEach((o) => { rings[o.i].o = o; });
    for (const r of rings) {
      const h = r.h, sg = area(r.p) > 0 ? 1 : -1, right = (a, b, n) => (b[0] - a[0]) * n[1] - (b[1] - a[1]) * n[0] >= 0, out = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[1] - a[1]) / l * sg, -(b[0] - a[0]) / l * sg]; };
      const fl = Math.max(1, Math.round(h.h / FLOOR));
      r.p.forEach((a, i) => {
        const b = r.p[(i + 1) % r.p.length], n = out(a, b), t = face.get(key(b, a));
        if (t === r) return;                                 // the way to a courtyard and back
        const [u, v] = right(a, b, n) ? [a, b] : [b, a];
        if (!t) { wall(h, u, v, n, 0, h.h, fl, true); return; }
        if (t.h.h < h.h - 0.05) flat([[...u, t.h.h], [...v, t.h.h], [...v, h.h], [...u, h.h]], [n[0], n[1], 0], mix(h.tone, '#c9b4a4', 0.25));   // over a lower neighbour: no windows
      });
      if (r.o && r.o.attic) r.o.attic.forEach((a, i) => { const q = r.o.attic, b = q[(i + 1) % q.length], n = out(a, b), [u, v] = right(a, b, n) ? [a, b] : [b, a]; wall(h, u, v, n, h.h, h.h + 2.9, 1, false); });
    }
    for (let i = 0; i < sh.full; i += 3) {
      const V = [0, 1, 2].map((j) => sh.idx[i + j]), at = V[0] * F, st = sh.vert[at + 7], r = rings[sh.vert[at + 6]], h = r && r.h;
      if (!h || st === 0 || st === 5) continue;
      const P = V.map((v) => [sh.vert[v * F], sh.vert[v * F + 1], sh.vert[v * F + 2] * h.h + sh.vert[v * F + 3]]), N = [0, 1, 2].map((k) => bytes[at * 4 + 32 + k] / 127), T = V.map((v) => [sh.vert[v * F + 4] / COVER / WIDER, sh.vert[v * F + 5] / COVER / WIDER]);
      if (st === 1) repeat(P, N, region('roof', 1, 1, { kind: h.roof[0], col: h.roof[1], n: WIDER }), T.map((t) => [t[0], -t[1]]));
      else if (st === 2) repeat(P, N, region('roof', 1, 1, { kind: 'terrace', col: h.roof[0] === 'terrace' ? h.roof[1] : '#e2b18c', n: WIDER }), P.map((q) => [q[0] / COVER / WIDER, q[1] / COVER / WIDER]));
      else if (st === 4) flat(P, N, mix(h.tone, '#c9b4a4', 0.25));
      else flat(P, N, N[2] > 0.5 ? mix(h.sur, '#e9dcc0', 0.3) : N[2] < -0.5 ? mix(h.sur, '#4a2c17', 0.35) : h.sur);
    }

    // ---- the shops
    for (const h of all) {
      const w = h.shop ? shopWall(h, all) : null;
      if (!w) continue;
      h.front = w;
      const wide = Math.min(w.l - 0.4, 12), W = wide / 2, H = Math.min(3.1, wide * 0.62, h.h * 0.8), N = [w.n[0], w.n[1], 0], S = [w.u[0], w.u[1], 0], cine = h.shop === 'cine', at = (a, d, z) => [w.x + w.u[0] * a + w.n[0] * d, w.y + w.u[1] * a + w.n[1] * d, z];
      const slab = (a0, a1, d0, d1, z0, z1, c, g) => {
        flat([at(a0, d1, z0), at(a1, d1, z0), at(a1, d1, z1), at(a0, d1, z1)], N, c, g); flat([at(a0, d0, z1), at(a0, d1, z1), at(a1, d1, z1), at(a1, d0, z1)], [0, 0, 1], mix(c, '#ffffff', 0.25)); flat([at(a0, d0, z0), at(a0, d1, z0), at(a1, d1, z0), at(a1, d0, z0)], [0, 0, -1], mix(c, '#2b1c12', 0.3));
        flat([at(a0, d0, z0), at(a0, d1, z0), at(a0, d1, z1), at(a0, d0, z1)], S.map((v) => -v), c); flat([at(a1, d0, z0), at(a1, d1, z0), at(a1, d1, z1), at(a1, d0, z1)], S, c);
      };
      slab(-W, W, 0, 0.16, 0, H + 0.12, '#4a2c17');
      const fr = region('front', 3, 1, { id: h.shop, k2: Math.round(wide / H * 4) / 4 });
      quad([at(-W + 0.1, 0.2, 0.05), at(W - 0.1, 0.2, 0.05), at(W - 0.1, 0.2, H), at(-W + 0.1, 0.2, H)], N, fr, 0, 0, 1, 1, p.night ? 1 : 0);
      if (cine) {
        slab(-W - 0.1, W + 0.1, 0, 1.1, H * 0.78, H * 1.34, h.cloth[0]); slab(-W - 0.14, W + 0.14, 0, 1.16, H * 0.78, H * 0.86, h.cloth[1]);
        const n = Math.max(5, Math.round(wide / 0.7));
        for (let i = 0; i < n; i++) shape((s) => s.ball(0, 0, 0, 0.14, 0.14, '#fff0b8', 2, 0, 0, 0), ...at((i + 0.5) / n * wide - W, 1.16, H * 1.1), 0, 1);
      } else {   // the cloth, stripe by stripe, each with its round end
        const n = Math.max(5, Math.round(wide / 0.62)) | 1, d = 1.3, lo = H * 0.74, up = H * 1.12, x = (i, k) => (i / n * 2 - 1) * (W + (k ? 0.12 : 0)), l = Math.hypot(d, up - lo), M = [w.n[0] * (up - lo) / l, w.n[1] * (up - lo) / l, d / l];
        for (let i = 0; i < n; i++) {
          const c = h.cloth[i % 2], a = x(i, 1), b = x(i + 1, 1), r = (b - a) / 2, e = [at(a, d, lo + 0.05)];
          flat([at(x(i), 0.05, up), at(a, d, lo + 0.05), at(b, d, lo + 0.05), at(x(i + 1), 0.05, up)], M, c);
          for (let j = 0; j <= 6; j++) { const t = Math.PI * j / 6; e.push(at(a + r - Math.cos(t) * r, d, lo - 0.14 - Math.sin(t) * r * 0.75)); }
          e.push(at(b, d, lo + 0.05));
          flat(e, N, mix(c, '#4a2c17', 0.1));
        }
        for (const k of [-1, 1]) flat([at(k * W, 0.05, up), at(k * (W + 0.12), d, lo + 0.05), at(k * W, 0.05, lo + 0.05)], S.map((v) => v * k), mix(h.cloth[0], '#4a2c17', 0.2));
      }
      if (h.words) {
        const bh = Math.min(0.62, H * 0.22), bw = Math.min(W * 0.94, bh * 4.6), z = H * 1.12 + bh + 0.14 + (cine ? H * 0.2 : 0), r = region('board', 4.6, 1, { words: h.words });
        slab(-bw, bw, 0, 0.24, z - bh, z + bh, '#c97f1e'); quad([at(-bw, 0.27, z - bh), at(bw, 0.27, z - bh), at(bw, 0.27, z + bh), at(-bw, 0.27, z + bh)], N, r, 0, 0, 1, 1);
      } else {
        const r = 0.92, z = H * 1.12 + r + 0.1 + (cine ? H * 0.2 : 0), pic = region('sign', 1, 1, { id: h.shop }), n = 20, P = (i, q, d) => at(Math.cos(i / n * 6.2832) * q, d, z + Math.sin(i / n * 6.2832) * q);
        for (let i = 0; i < n; i++) {
          const m = [0, 1, 2].map((k) => S[k] * Math.cos((i + 0.5) / n * 6.2832) + (k === 2 ? Math.sin((i + 0.5) / n * 6.2832) : 0));
          flat([P(i, r, 0), P(i + 1, r, 0), P(i + 1, r, 0.3), P(i, r, 0.3)], m, '#c97f1e'); flat([P(i, r, 0.3), P(i + 1, r, 0.3), P(i + 1, r * 0.88, 0.3), P(i, r * 0.88, 0.3)], N, '#f2a93b');
          const T = (j) => [0.5 + Math.cos(j / n * 6.2832) * 0.49, 0.5 - Math.sin(j / n * 6.2832) * 0.49];
          tri([at(0, 0.3, z), P(i, r * 0.88, 0.3), P(i + 1, r * 0.88, 0.3)], N, pic, [[0.5, 0.5], T(i), T(i + 1)]);
        }
      }
    }

    // ---- what is on the roofs
    const B = LT.meshes(), [OAK, ASH, BUSH] = few ? [B.oak1, B.ash1, B.bush1] : [B.oak, B.ash, B.bush], GREEN = ['#5fa84f', '#6fb85a', '#4f9a4a', '#82bf5c'];
    for (const r of rings) {
      const h = r.h, o = r.o;
      if (!r.main || !o) continue;
      const z = h.h + (o.deck || 0), at = h.up ? ROOFS.place([r.p], h.up) : null, seed = r.p.length * 7 + h.i * 31;
      if (at) { shape((s) => ROOFS.mesh(h.up, s, undefined, !!p.night), at.x, at.y, z, at.a, at.s); continue; }
      const q = o.inn || r.p, c = [q.reduce((n, v) => n + v[0], 0) / q.length, q.reduce((n, v) => n + v[1], 0) / q.length], l = q.map((v) => [v[0] + (c[0] - v[0]) * 0.32, v[1] + (c[1] - v[1]) * 0.32]).filter((v) => inside(q, v[0], v[1]) && toLine(q, v[0], v[1]) > 1.1 && !(o.attic && z > h.h + 1 && !inside(o.attic, v[0], v[1])));
      const long = r.p.reduce((m, v, i) => { const w = r.p[(i + 1) % r.p.length], d = Math.hypot(w[0] - v[0], w[1] - v[1]); return d > m[0] ? [d, Math.atan2(w[1] - v[1], w[0] - v[0])] : m; }, [0, 0])[1];
      if (l.length) { const v = l[seed % l.length]; thing(o.tiled || rnd(seed, 3) < 0.4 ? B.chimney : B.hatch, v[0], v[1], z, long, 0.85, h.sur); }
      if (l.length > 2 && rnd(seed, 5) < 0.6) { const v = l[(seed + 2) % l.length]; if (Math.hypot(v[0] - l[seed % l.length][0], v[1] - l[seed % l.length][1]) > 3 && AGE !== 1) thing(AGE ? [B.aerial, B.wood][AGE - 2] : rnd(seed, 6) < 0.5 ? B.ac : B.sky, v[0], v[1], z, long, 0.9, AGE === 3 ? '#4a8054' : '#ffffff'); }
    }

    // ---- the pavement, and what stands on it
    const kerb = p.real ? 0.16 : cm * 0.22, foot = -kerb;
    for (const b of L.blocks) {
      const xs = b.pave.map((q) => q[0]), ys = b.pave.map((q) => q[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), s = Math.max(x1 - x0, y1 - y0), N = [0, 0, 1];
      const to = (q) => [(q[0] - x0) / s, (q[1] - y0) / s], g = region('ground', 1, 1, { n: L.blocks.indexOf(b), s, pave: b.pave.map(to), hull: b.hull.map(to), houses: b.houses.flatMap((h) => h.polys.map((l) => l.map(to))) }), c = [(x0 + x1) / 2, (y0 + y1) / 2];
      b.pave.forEach((a, i) => {
        const z = b.pave[(i + 1) % b.pave.length], l = Math.hypot(z[0] - a[0], z[1] - a[1]) || 1;
        tri([[...c, 0], [...a, 0], [...z, 0]], N, g, [to(c), to(a), to(z)]);
        flat([[...a, foot], [...z, foot], [...z, 0], [...a, 0]], [(z[1] - a[1]) / l, -(z[0] - a[0]) / l, 0], '#cdbf9f');
      });
      // round it, a tree and a lamp by turns; not before a shop, not where the pavement is narrow
      const line = wider(b.hull, L.m - 1.15), free = (x, y, d) => all.every((h) => h.polys.every((q) => !inside(q, x, y) && toLine(q, x, y) > d)) && all.every((h) => !h.front || Math.hypot(h.front.x + h.front.n[0] * 2 - x, h.front.y + h.front.n[1] * 2 - y) > Math.min(6, h.front.l / 2) + 0.6);
      const seed = b.houses.length * 11 + Math.round(s);
      let run = 0, turn = 0;
      if (L.m > 2.5) line.forEach((a, i) => {
        const z = line[(i + 1) % line.length], l = Math.hypot(z[0] - a[0], z[1] - a[1]);
        for (let d = (6.4 - run % 6.4) % 6.4; d < l; d += 6.4) {
          const x = a[0] + (z[0] - a[0]) * d / l, y = a[1] + (z[1] - a[1]) * d / l, k = turn++;
          if (!free(x, y, 1.6)) continue;
          if (k % 2) { if (AGE < 3) thing([B.lamp, B.lamp25, B.lamp85][AGE], x, y, 0, AGE === 2 ? Math.atan2(y, x) : 0, p.here ? 1 : 0.62, '#ffffff'); } else thing(rnd(seed, k) < 0.5 ? OAK : ASH, x, y, 0, k * 1.7, (p.here ? 0.72 : 0.56) + rnd(seed, k + 9) * 0.14, GREEN[k % 4]);
        }
        run += l;
      });
      // the yards inside the block
      let n = 0;
      for (let y = y0 + 3; y < y1 && n < 14; y += 5.5) for (let x = x0 + 3; x < x1 && n < 14; x += 5.5) {
        const X = x + rnd(Math.round(x * 3), Math.round(y)) * 2, Y = y + rnd(Math.round(y * 3), Math.round(x)) * 2;
        if (!inside(b.hull, X, Y) || toLine(b.hull, X, Y) < 4 || !free(X, Y, 1.9)) continue;
        thing(rnd(n, seed) < 0.45 ? BUSH : OAK, X, Y, 0, n, 0.55 + rnd(n, 4) * 0.2, GREEN[(n++ + 1) % 4]);
      }
      if (b.mail) {   // the postbox, where the pavement is nearest to whoever looks
        const l = wider(b.hull, L.m - 1).filter((q) => free(q[0], q[1], 1.2)).sort((q, r) => (r[1] - Math.abs(r[0]) * 0.2) - (q[1] - Math.abs(q[0]) * 0.2))[0];
        if (l) shape((s) => { s.tube(0, 0, 0, 0.18, 0.5, 0.5, '#7a5a20', 0, 12); s.tube(0, 0, 0.18, 1.35, 0.44, 0.44, b.mail, 0, 12); s.ball(0, 0, 1.35, 0.5, 0.34, b.mail, 0, 1, 0, 0); s.box(-0.26, 0.4, 0.26, 0.47, 1.0, 1.1, '#3a2415', 0); s.box(-0.2, 0.4, 0.2, 0.47, 0.55, 0.82, '#fffaf0', 0); }, l[0], l[1], 0, 0, 1.5);
      }
      if (b.flag) {
        const r = rings.filter((q) => q.main && q.o && b.houses.includes(q.h) && !q.h.up).sort((q, w) => w.h.h - q.h.h)[0] || rings.filter((q) => q.main && q.o && b.houses.includes(q.h)).sort((q, w) => w.h.h - q.h.h)[0];
        const q = r && (r.o.inn || r.p), v = q && q.reduce((m, a) => (a[1] - a[0] * 0.2 < m[1] - m[0] * 0.2 ? a : m)), m = q && [q.reduce((k, a) => k + a[0], 0) / q.length, q.reduce((k, a) => k + a[1], 0) / q.length];
        if (q) shape((s) => { s.tube(0, 0, -1, 7, 0.13, 0.1, '#6b4526', 0, 6); s.ball(0, 0, 7.1, 0.22, 0.22, '#f2c14a', 0, 0, 0, 0); s.tri([0.1, 0, 6.8], [0.1, 0, 4.4], [3.7, 0.35, 5.7], '#f2a93b', 0); s.tri([3.7, 0.4, 5.7], [0.1, 0.05, 4.4], [0.1, 0.05, 6.8], '#f2a93b', 0); }, v[0] + (m[0] - v[0]) * 0.2, v[1] + (m[1] - v[1]) * 0.2, r.h.h + (r.o.deck || 0), 0, 1);
      }
    }

    // ---- the plate: wood, a lip to the front with the name on it
    let base = foot;
    if (!p.real) {
      const P = plate(L, foot), wood = region('wood', 2, 1, {}), to = (x, y) => [(x + L.W / 2) / L.W, (y + L.D / 2) / L.D];
      base = P.low;
      const o = P.ring, n = o.length;
      for (let i = 0; i < n; i++) {
        const a = o[i], b = o[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, N = [(b[1] - a[1]) / l, -(b[0] - a[0]) / l, 0], u = (q) => (Math.abs(N[0]) > 0.7 ? to(0, q[1])[1] : to(q[0], 0)[0]);
        tri([[0, 0, foot], [...a, foot], [...b, foot]], [0, 0, 1], wood, [to(0, 0), to(...a), to(...b)]);
        tri([[0, 0, base], [...a, base], [...b, base]], [0, 0, -1], wood, [to(0, 0), to(...a), to(...b)]);
        quad([[...a, base], [...b, base], [...b, foot], [...a, foot]], N, wood, u(a), 0.9, u(b), 1);
      }
      const [x0, x1, y0, y1, zt, zl] = P.lip, s = Math.hypot(y1 - y0, zt - zl), N = [0, (zt - zl) / s, (y1 - y0) / s];
      quad([[x0, y1, zl], [x1, y1, zl], [x1, y0, zt], [x0, y0, zt]], N, wood, 0.05, 0.3, 0.95, 0.5);
      quad([[x0, y1, base], [x1, y1, base], [x1, y1, zl], [x0, y1, zl]], [0, 1, 0], wood, 0.05, 0.55, 0.95, 0.6);
      flat([[x0, y0, base], [x1, y0, base], [x1, y1, base], [x0, y1, base]], [0, 0, -1], '#8a5a34');
      for (const [x, k] of [[x0, -1], [x1, 1]]) tri([[x, y0, base], [x, y1, base], [x, y1, zl]], [k, 0, 0], wood, [[0.1, 0.9], [0.3, 0.9], [0.3, 0.8]]);
      for (const [x, k] of [[x0, -1], [x1, 1]]) tri([[x, y0, base], [x, y1, zl], [x, y0, zt]], [k, 0, 0], wood, [[0.1, 0.9], [0.3, 0.8], [0.1, 0.7]]);
      const say = (m, to2, d, col) => letters(m, to2, d, -d * 0.2, (l) => { for (const t of l) flat(t, null, col); });
      if (p.name) say(p.name, P.name(p.name), cm * 0.075, '#ffe9b8');
      if (p.osm) say(p.osm, P.osm(p.osm), cm * 0.03, '#ffe9b8');
      for (let i = 0; i < pos.length; i += 3) pos[i + 2] -= P.mid;          // its middle is the plate's, the lip counted
    }
    for (let i = 1; i < pos.length; i += 3) pos[i] -= base;
    const m = finish({ L, pos, nor, uv, ref, idx, R, pal, real: !!p.real });
    if (p.here) {                                            // the front: the wall with a shop nearest to its middle, else the longest
      const l = fronts.map(([x, y, len, fh, cols, i, nx]) => [x, y, len, fh, cols, all[i].front && Math.hypot(all[i].front.x - x, all[i].front.y - y) < 1 ? 1 : 0, nx]), far = Math.max(...L.blocks.flatMap((b) => b.hull.map((q) => q[1]))), near2 = l.filter((q) => q[1] > far - 6);
      const best = near2.sort((a, b) => b[5] - a[5] || Math.abs(a[0]) - b[2] / 9 - (Math.abs(b[0]) - b[2] / 9))[0];
      m.here = { pave: L.blocks.flatMap((b) => b.pave), x: best ? best[0] : 0, z: far, kerb, m: L.m, walls: l };
    }
    return m;
  }
  // a shape of the city by itself: three corners a triangle, y up, turned right side out
  function alone(v) {
    const n = v.length / 10, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Uint8Array(n * 4);
    for (let i = 0; i < n; i += 3) {
      const P = [0, 1, 2].map((k) => { const j = (i + k) * 10; return [v[j], v[j + 1], v[j + 2]]; }), u = P[1].map((q, k) => q - P[0][k]), w = P[2].map((q, k) => q - P[0][k]), j0 = i * 10, x = (u[1] * w[2] - u[2] * w[1]) * v[j0 + 3] + (u[2] * w[0] - u[0] * w[2]) * v[j0 + 4] + (u[0] * w[1] - u[1] * w[0]) * v[j0 + 5];
      (x > 0 ? [0, 2, 1] : [0, 1, 2]).forEach((k, o) => {
        const j = (i + k) * 10, a = (i + o) * 3, c = v[j + 6], g = v[j + 9];
        pos.set([v[j], v[j + 2], v[j + 1]], a); nor.set([v[j + 3], v[j + 5], v[j + 4]], a);
        col.set([(c >> 16) & 255, (c >> 8) & 255, c & 255, g === 1 ? 0 : g === 2 ? 1 : 2], (i + o) * 4);
      });
    }
    return { pos, nor, col, n };
  }
  const shapes = (names) => Object.fromEntries(names.filter((k) => LT.meshes()[k]).map((k) => [k, alone(LT.meshes()[k])]));
  // the plate under the street, for the table and for the printer. low: its foot
  function plate(L, top) {
    const cm = L.cm, W = L.W / 2, D = L.D / 2, low = top - cm * 1.15, r = cm * 0.9, x = W - r, d = cm * 1.75, zl = low + cm * 0.32, s = Math.hypot(d, top - zl), sl = [d / s, (zl - top) / s], up = [(top - zl) / s, d / s];
    const at = (u, v, w) => [u, D + v * sl[0] + w * up[0], top + v * sl[1] + w * up[1]];        // on the lip: to the right, down it, out of it
    const fit = (m, wide, high) => Math.min(wide / m.w, high / m.h);
    return {
      low, ring: rounded(-W, -D, W, D, r), lip: [-x, x, D, D + d, top, zl], mid: d / 2,
      name(m) { const k = fit(m, x * 2 * 0.88, s * 0.72); return (u, v, w) => at((u - m.w / 2) * k, s / 2 + (v - m.h / 2) * k, w); },
      osm(m) { const k = fit(m, W * 0.9, (top - low) * 0.62), z = (top + low) / 2; return (u, v, w) => [-(u - m.w / 2) * k, -D - w, z - (v - m.h / 2) * k]; }
    };
  }

  // ---------------- the picture: a place in it for each piece ----------------
  const GAP = 8, SW = 16, ROW = 64;
  function pack(R, pal) {
    const most = 2048, colours = Math.ceil(pal.length / ROW) * SW;
    // px of each kind for a tile of t px
    const size = (x, t) => { if (x.k === 'tile') return [t, t]; if (x.k === 'strip') return [t, t / 4]; if (x.k === 'ground') return [t * 1.25, t * 1.25]; if (x.k === 'front') return [t, Math.round(t / x.k2)]; if (x.k === 'board') return [t * 0.75, Math.round(t * 0.75 / 4.6)]; if (x.k === 'wood') return [t, t / 2]; if (x.k === 'roof') return [t / 2 * x.n, t / 2 * x.n]; return [t / 2, t / 2]; };
    for (const t of [512, 448, 384, 320, 272, 224, 176, 128, 96, 64, 48, 32]) {
      const l = R.map((x, i) => ({ i, s: size(x, t).map((v) => Math.round(v)) })).sort((a, b) => b.s[1] - a.s[1] || b.s[0] - a.s[0]), rows = [];
      let y = colours, ok = true;
      for (const q of l) {
        const w = q.s[0] + GAP * 2, h = q.s[1] + GAP * 2;
        // a shelf with room at its end, or under a low neighbour on it
        let at = null;
        for (const r of rows) { const c = r.cells.find((k) => k.left >= h && k.w >= w); if (c) { at = [c.x, c.y]; r.cells.push({ x: c.x + w, y: c.y, w: c.w - w, left: h }); c.y += h; c.left -= h; break; } if (r.h >= h && r.x + w <= most) { at = [r.x, r.y]; if (r.h - h > 40) r.cells.push({ x: r.x, y: r.y + h, w, left: r.h - h }); r.x += w; break; } }
        if (!at) { if (y + h > most || w > most) { ok = false; break; } rows.push({ y, h, x: w, cells: [] }); at = [0, y]; y += h; }
        q.at = [at[0] + GAP, at[1] + GAP];
      }
      if (!ok) continue;
      const out = [];
      for (const q of l) out[q.i] = { ...R[q.i], x: q.at[0], y: q.at[1], w: q.s[0], h: q.s[1] };
      return { w: most, h: y <= most / 2 ? most / 2 : most, at: out, pal, sw: SW, row: ROW, gap: GAP };
    }
    throw new Error('no room');
  }
  function finish(o) {
    const A = pack(o.R, o.pal), n = o.ref.length, uv = new Uint16Array(n * 2), clamp = (v) => Math.max(0, Math.min(65535, Math.round(v * 65535)));
    for (let i = 0; i < n; i++) {
      const r = o.ref[i], u = o.uv[i * 2], v = o.uv[i * 2 + 1];
      if (r < 0) { uv[i * 2] = clamp(((u % ROW) + 0.5) * SW / A.w); uv[i * 2 + 1] = clamp((Math.floor(u / ROW) + 0.5) * SW / A.h); continue; }
      const q = A.at[r];
      uv[i * 2] = clamp((q.x + 0.5 + u * (q.w - 1)) / A.w); uv[i * 2 + 1] = clamp((q.y + 0.5 + v * (q.h - 1)) / A.h);
    }
    const pos = new Float32Array(o.pos), nor = new Float32Array(o.nor), idx = new Uint32Array(o.idx[0].length + o.idx[1].length), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    idx.set(o.idx[0]); idx.set(o.idx[1], o.idx[0].length);
    for (let i = 0; i < pos.length; i++) { lo[i % 3] = Math.min(lo[i % 3], pos[i]); hi[i % 3] = Math.max(hi[i % 3], pos[i]); }
    for (let i = 0; i < nor.length; i += 3) { const l = Math.hypot(nor[i], nor[i + 1], nor[i + 2]) || 1; nor[i] /= l; nor[i + 1] /= l; nor[i + 2] /= l; }
    return { pos, nor, uv, idx, from1: o.idx[0].length, lo, hi, atlas: A, scale: o.real ? 1 : WIDE / 100 / Math.max(hi[0] - lo[0], hi[2] - lo[2]), real: o.real };
  }

  // ================ the .glb, written by hand ================
  function glb(m, jpg, glow) {
    const parts = [], views = [], acc = [];
    let size = 0;
    const put = (a, more) => { const b = new Uint8Array(a.buffer || a, a.byteOffset || 0, a.byteLength), v = { buffer: 0, byteOffset: size, byteLength: b.length, ...more }; parts.push([size, b]); size += Math.ceil(b.length / 4) * 4; return views.push(v) - 1; };
    // two bytes for each corner of a triangle: the triangles go in groups whose corners are fewer than 65536 numbers apart
    const idx = new Uint16Array(m.idx.length), groups = [];
    for (const [a, b, mat] of [[0, m.from1, 0], [m.from1, m.idx.length, 1]]) {
      // the triangles in the order of their first corner
      const l = [];
      for (let i = a; i < b; i += 3) l.push([Math.min(m.idx[i], m.idx[i + 1], m.idx[i + 2]), Math.max(m.idx[i], m.idx[i + 1], m.idx[i + 2]), i]);
      l.sort((p, q) => p[0] - q[0] || p[2] - q[2]);
      let g = null, at = a;
      for (const [lo, hi, i] of l) {
        if (!g || hi - g.lo > 65534) { g = { lo, hi, from: at, n: 0, mat }; groups.push(g); }
        for (let k = 0; k < 3; k++) idx[at++] = m.idx[i + k] - g.lo;
        g.n += 3; g.hi = Math.max(g.hi, hi);
      }
    }
    const V = (n) => ({ target: 34962, byteStride: n }), bp = put(m.pos, V(12)), bn = put(m.nor, V(12)), bt = put(m.uv, V(4)), bi = put(idx, { target: 34963 }), lit = glow && m.idx.length > m.from1;
    const prims = groups.map((g) => {
      const count = g.hi - g.lo + 1, min = [1e9, 1e9, 1e9], max = [-1e9, -1e9, -1e9], a = acc.length;
      for (let i = g.lo * 3; i < (g.hi + 1) * 3; i++) { min[i % 3] = Math.min(min[i % 3], m.pos[i]); max[i % 3] = Math.max(max[i % 3], m.pos[i]); }
      acc.push({ bufferView: bp, byteOffset: g.lo * 12, componentType: 5126, count, type: 'VEC3', min, max }, { bufferView: bn, byteOffset: g.lo * 12, componentType: 5126, count, type: 'VEC3' }, { bufferView: bt, byteOffset: g.lo * 4, componentType: 5123, normalized: true, count, type: 'VEC2' }, { bufferView: bi, byteOffset: g.from * 2, componentType: 5123, count: g.n, type: 'SCALAR' });
      return { attributes: { POSITION: a, NORMAL: a + 1, TEXCOORD_0: a + 2 }, indices: a + 3, material: lit ? g.mat : 0 };
    });
    const images = [{ bufferView: put(jpg), mimeType: 'image/jpeg' }], mat = (more) => ({ pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0, roughnessFactor: 0.85 }, doubleSided: true, ...more });
    if (lit) images.push({ bufferView: put(glow), mimeType: 'image/jpeg' });
    const J = {
      asset: { version: '2.0', generator: 'Teselo', copyright: 'Map data (c) OpenStreetMap contributors' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [m.scale === 1 ? { mesh: 0 } : { mesh: 0, scale: [m.scale, m.scale, m.scale] }],
      meshes: [{ primitives: prims }], materials: lit ? [mat(), mat({ emissiveTexture: { index: 1 }, emissiveFactor: [1, 1, 1] })] : [mat()],
      textures: images.map((x, i) => ({ source: i, sampler: 0 })), images, samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071 }], accessors: acc, bufferViews: views, buffers: [{ byteLength: size }]
    };
    let text = JSON.stringify(J);
    while (text.length % 4) text += ' ';
    const out = new Uint8Array(28 + text.length + size), d = new DataView(out.buffer);
    d.setUint32(0, 0x46546c67, true); d.setUint32(4, 2, true); d.setUint32(8, out.length, true); d.setUint32(12, text.length, true); d.setUint32(16, 0x4e4f534a, true);
    for (let i = 0; i < text.length; i++) out[20 + i] = text.codePointAt(i);
    const at = 20 + text.length;
    d.setUint32(at, size, true); d.setUint32(at + 4, 0x004e4942, true);
    for (const [o, b] of parts) out.set(b, at + 8 + o);
    return out;
  }

  // ================ the printer's: closed solids ================
  function solids(p) {
    const L = lay(p), out = [], mm = PRINT / Math.max(L.W, L.D + L.cm * 1.75), all = L.blocks.flatMap((b) => b.houses), m = (v) => v / mm;   // m(1): a millimetre of the printed one, in metres
    // a closed solid: turned right side out by its own volume
    const put = (l) => { let v = 0; for (const [a, b, c] of l) v += a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0]); out.push(v < 0 ? l.map((t) => [t[0], t[2], t[1]]) : l); };
    const lid = (r, z, up) => { const t = CITY.tri(r, true), l = []; for (let i = 0; i < t.length; i += 3) { const q = [r[t[i]], r[t[i + 1]], r[t[i + 2]]].map((v) => [v[0], v[1], z]); l.push(up ? q : [q[0], q[2], q[1]]); } return l; };
    const rim = (a, za, b, zb, skip) => a.flatMap((q, i) => { if (skip && skip[i]) return []; const j = (i + 1) % a.length, A = [...q, za], B = [...a[j], za], C = [...b[j], zb], D = [...b[i], zb]; return [[A, B, C], [A, C, D]]; });
    const ccw = (r) => (area(r) > 0 ? r : [...r].reverse());
    const prism = (r0, z0, z1) => { const r = ccw(r0); put([...lid(r, z0, false), ...rim(r, z0, r, z1), ...lid(r, z1, true)]); };
    const cone = (x, y, r0, r1, z0, z1, n) => { const c = (r) => Array.from({ length: n }, (_, i) => [x + Math.cos(i / n * 6.2832) * r, y + Math.sin(i / n * 6.2832) * r]); put([...lid(c(r0), z0, false), ...rim(c(r0), z0, c(r1), z1), ...lid(c(r1), z1, true)]); };

    const low = m(-0.5);
    for (const h of all) for (const p0 of h.polys) {
      const r = ccw(p0), n = r.length, back = new Map(r.map((a, i) => [key(a, r[(i + 1) % n]), i])), cut = r.map((a, i) => back.has(key(r[(i + 1) % n], a))), l = [...lid(r, low, false)];
      // the floors, with windows that can be printed: none under 1.3 mm wide or high
      const fl = Math.max(1, Math.min(Math.round(h.h / FLOOR), Math.floor(h.h * mm / 2.9))), zs = Array.from({ length: fl + 1 }, (_, i) => h.h * (i + (i === 0 || i === fl ? 0 : 0)) / fl), cut0 = Math.max(0, m(0.3)), Z = [cut0, ...zs.slice(1, -1), h.h - m(0.5)], deep = m(0.4);
      r.forEach((a, i) => {
        if (cut[i]) return;
        const b = r[(i + 1) % n], len = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / len, (b[1] - a[1]) / len], N = [u[1], -u[0]], usable = len - m(2), cols = Math.floor(Math.min(usable / m(2.5), Math.max(1, Math.round(len / h.colM)))), at = (x, z, d) => [a[0] + u[0] * x - N[0] * d, a[1] + u[1] * x - N[1] * d, z];
        if (cols < 1 || Z[1] - Z[0] < m(2)) {               // a wall without windows still has every floor's corner, so that its neighbours meet it
          for (let k = -1; k < Z.length; k++) { const z0 = k < 0 ? low : Z[k], z1 = k + 1 < Z.length ? Z[k + 1] : h.h; l.push([at(0, z0, 0), at(len, z0, 0), at(len, z1, 0)].map((q, j) => (j ? (j === 1 ? [...b, z0] : [...b, z1]) : [...a, z0])), [[...a, z0], [...b, z1], [...a, z1]]); }
          return;
        }
        const X = [0, ...Array.from({ length: cols - 1 }, (_, k) => m(1) + usable * (k + 1) / cols), len], P = (x, z) => { if (x === 0) return [...a, z]; return x === len ? [...b, z] : at(x, z, 0); };
        const top = Z[Z.length - 1];
        for (let k = 0; k < cols; k++) { l.push([[...a, low], P(X[k + 1], Z[0]), P(X[k], Z[0])]); l.push([[...a, h.h], P(X[k], top), P(X[k + 1], top)]); }
        l.push([[...a, low], [...b, low], [...b, Z[0]]], [[...a, h.h], [...b, top], [...b, h.h]]);
        for (let f = 0; f + 1 < Z.length; f++) for (let k = 0; k < cols; k++) {
          const z0 = Z[f], z1 = Z[f + 1], c = (m(1) + usable * (k + 0.5) / cols), w = Math.min(usable / cols * 0.27, m(1.5)), hz = z1 - z0, wz0 = z0 + hz * (f ? 0.2 : 0.12), wz1 = z0 + hz * 0.78;
          const O = [P(X[k], z0), P(X[k + 1], z0), P(X[k + 1], z1), P(X[k], z1)], I = [at(c - w, wz0, 0), at(c + w, wz0, 0), at(c + w, wz1, 0), at(c - w, wz1, 0)], D = [at(c - w, wz0, deep), at(c + w, wz0, deep), at(c + w, wz1, deep), at(c - w, wz1, deep)];
          for (let q = 0; q < 4; q++) { const s = (q + 1) % 4; l.push([O[q], O[s], I[s]], [O[q], I[s], I[q]], [I[q], I[s], D[s]], [I[q], D[s], D[q]]); }
          l.push([D[0], D[1], D[2]], [D[0], D[2], D[3]]);
        }
      });
      // over them: tiles that rise from the wall itself (no eaves), or a terrace behind its low wall
      const wide = Math.sqrt(Math.abs(area(r)));
      let done = false;
      if (h.roof[0] !== 'terrace') for (const d of [Math.min(6, wide * 0.34), Math.min(4, wide * 0.24), 2.4, 1.5]) {
        const q = CITY.move(r, cut.map((c) => (c ? 0 : d)), 1);
        if (!q || q.length !== n || area(q) <= 0) continue;
        l.push(...rim(r, h.h, q, h.h + d * 0.6, cut), ...lid(q, h.h + d * 0.6, true));
        h.deck = Math.max(h.deck || 0, h.h + d * 0.6); h.inn = q; done = true;
        break;
      }
      if (!done) {
        const q = CITY.move(r, cut.map((c) => (c ? 0 : m(1.2))), 1), up = h.h + m(0.8);
        if (q && q.length === n && area(q) > m(3) * m(3)) l.push(...rim(r, h.h, r, up, cut), ...rim(r, up, q, up, cut), ...rim(q, up, q, h.h, cut), ...lid(q, h.h, true)); else l.push(...lid(r, h.h, true));
        h.deck = Math.max(h.deck || 0, h.h); h.inn = q || r;
      }
      put(l);
    }
    // on the roofs: what can be told at this size, nothing thinner than 2 mm
    for (const h of all) {
      const main = h.polys.reduce((a, b) => (Math.abs(area(b)) > Math.abs(area(a)) ? b : a)), at = h.up ? ROOFS.place([main], h.up) : null, z = h.deck - m(0.4);
      if (!at) {
        const q = h.inn, c = [q.reduce((s, v) => s + v[0], 0) / q.length, q.reduce((s, v) => s + v[1], 0) / q.length], r = m(1), v = q.map((a) => [a[0] + (c[0] - a[0]) * 0.4, a[1] + (c[1] - a[1]) * 0.4]).find((a) => inside(q, a[0], a[1]) && toLine(q, a[0], a[1]) > r * 1.5);
        if (v) prism([[v[0] - r, v[1] - r], [v[0] + r, v[1] - r], [v[0] + r, v[1] + r], [v[0] - r, v[1] + r]], z, h.deck + m(2.4));
        continue;
      }
      const co = Math.cos(at.a), si = Math.sin(at.a), s = at.s, P = (x, y) => [at.x + (x * co - y * si) * s, at.y + (x * si + y * co) * s], thick = (a, b) => { const c = (a + b) / 2, w = Math.max((b - a) / 2, m(1) / s); return [c - w, c + w]; };
      const box = (x0, y0, x1, y1, up) => { const [a, b] = thick(x0, x1), [c, d] = thick(y0, y1); prism([P(a, c), P(b, c), P(b, d), P(a, d)], z, h.deck + Math.max(up * s, m(0.6))); }, round = (x, y, r0, r1, z0, z1) => { const q = P(x, y); cone(q[0], q[1], Math.max(m(1), r0 * s), Math.max(m(0.35), r1 * s), z0 ? h.deck + z0 * s : z, h.deck + z1 * s, 14); };
      const tree = (x, y, k) => round(x, y, 1.25 * k, 0.25 * k, 0, 3.6 * k);
      box(-at.w / 2, -at.d / 2, at.w / 2, at.d / 2, 0.12);
      ({
        macetas: () => { for (const [x, y] of [[-2.2, -1.4], [0, -1.4], [2.2, -1.4], [0, 0.9]]) round(x, y, 0.6, 0.5, 0, 1.4); }, ropa: () => { box(-2.8, -1.05, 2.8, -0.75, 1.9); box(-2.8, 0.85, 2.8, 1.15, 1.9); },
        palomar: () => { box(-1.1, -1.1, 1.1, 1.1, 2.9); round(0, 0, 1.1, 0.1, 2.8, 4.1); }, huerto: () => { for (const y of [-1.6, 0, 1.6]) box(-3, y - 0.55, 2.1, y + 0.55, 0.9); }, solar: () => { box(-3, -2, 3, -1.1, 1.5); box(-3, 0.3, 3, 1.2, 1.5); },
        terraza: () => { for (const [x, y] of [[-1.85, -0.75], [1.5, -1.1], [0.1, 1.05]]) round(x, y, 0.75, 0.75, 0, 1); }, jardin: () => { tree(-2.6, -1.7, 1.25); tree(0.7, -2, 1.05); tree(3.1, -1.3, 1.35); tree(2.9, 1.9, 0.9); },
        piscina: () => { box(-4.7, -3, 1.9, -2.5, 0.7); box(-4.7, 2.5, 1.9, 3, 0.7); box(-4.7, -3, -4.2, 3, 0.7); box(1.4, -3, 1.9, 3, 0.7); round(3.6, -1.95, 1.2, 0.2, 0, 2.2); round(3.7, 1.15, 1.2, 0.2, 0, 2.2); }, baloncesto: () => { box(-7.3, -0.9, -6.9, 0.9, 3.4); box(6.9, -0.9, 7.3, 0.9, 3.4); },
        cine: () => { box(-3.1, -3.2, 3.1, -2.8, 4.6); for (const y of [-0.7, 0.5, 1.7]) box(-2.9, y - 0.2, 2.9, y + 0.2, 0.8); }, observatorio: () => { round(0, 0, 2.05, 2.05, 0, 2.5); round(0, 0, 2.05, 1.55, 2.45, 3.6); round(0, 0, 1.55, 0.5, 3.55, 4.5); },
        tren: () => { box(-1.7, -0.75, 0.3, 0.65, 1.7); tree(1.75, -0.6, 0.8); tree(-3, 0.1, 0.7); box(1.2, 2.5, 3, 3.1, 1); }
      }[h.up] || (() => 0))();
    }
    const kerb = L.cm * 0.22, P = plate(L, -kerb), dip = m(0.3);
    for (const b of L.blocks) prism(b.pave, -kerb - dip, 0);
    prism(P.ring, P.low, -kerb);
    const [x0, x1, y0, y1, zt, zl] = P.lip, y = y0 - m(0.5), W = [[y, P.low], [y1, P.low], [y1, zl], [y0, zt], [y, zt]], w = [];
    for (let i = 2; i < W.length; i++) w.push([[x0, ...W[0]], [x0, ...W[i - 1]], [x0, ...W[i]]], [[x1, ...W[0]], [x1, ...W[i]], [x1, ...W[i - 1]]]);
    W.forEach((q, i) => { const r = W[(i + 1) % W.length]; w.push([[x0, ...q], [x1, ...q], [x1, ...r]], [[x0, ...q], [x1, ...r], [x0, ...r]]); });
    put(w);
    if (p.name) letters(p.name, P.name(p.name), m(0.7), -m(0.3), put);
    if (p.osm) letters(p.osm, P.osm(p.osm), m(0.4), -m(0.3), put);
    // millimetres, its foot at 0; the same corner is the same number in every triangle that has it
    const R = (v) => Math.round(v * mm * 1000) / 1000, place = (q) => [R(q[0]), R(-q[1]), R(q[2] - P.low)];      // y to the back: seen from above it reads as the street does
    return out.map((l) => l.map((t) => [place(t[0]), place(t[2]), place(t[1])]).filter((t) => new Set(t.map(String)).size === 3)).filter((l) => l.length);
  }
  function stl(p) {
    const l = solids(p).flat(), b = new ArrayBuffer(84 + l.length * 50), d = new DataView(b), hi = [-1e9, -1e9, -1e9], lo = [1e9, 1e9, 1e9];
    d.setUint32(80, l.length, true);
    let at = 84;
    for (const t of l) {
      const u = t[1].map((v, i) => v - t[0][i]), w = t[2].map((v, i) => v - t[0][i]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], k = Math.hypot(...n) || 1;
      for (const v of [n.map((x) => x / k), ...t]) for (const x of v) { d.setFloat32(at, x, true); at += 4; }
      for (const v of t) v.forEach((x, i) => { hi[i] = Math.max(hi[i], x); lo[i] = Math.min(lo[i], x); });
      at += 2;
    }
    return { b: new Uint8Array(b), mm: hi.map((v, i) => v - lo[i]), n: l.length };
  }

  const API = { tools, ages, shapes, build, glb, stl, solids, outlines, hull, wider, area, lay };
  if (typeof module !== 'undefined' && module.exports) { module.exports = API; return; }
  // ================ the worker ================
  let made = null;
  root.onmessage = (ev) => {
    const q = ev.data;
    try {
      tools(() => { root.module = { exports: {} }; root.importScripts('roofs.js'); const r = root.module.exports; delete root.module; root.importScripts('../mundo/light/city.js'); return r; });
      if (q.k === 'shapes' || (q.p && q.p.here)) ages(() => root.importScripts('../mundo/light/era.js'));
      if (q.k === 'shapes') root.postMessage({ k: 'shapes', l: shapes(q.names) });
      if (q.k === 'build') { made = build(q.p); root.postMessage({ k: 'built', m: made }); }
      if (q.k === 'glb') { const b = glb(made, q.jpg, q.glow); root.postMessage({ k: 'glb', b }, [b.buffer]); }
      if (q.k === 'stl') { const o = stl(q.p); root.postMessage({ k: 'stl', b: o.b, mm: o.mm }, [o.b.buffer]); }
    } catch (e) { root.postMessage({ k: 'no', at: q.k, e: String((e && e.message) || e).slice(0, 80) }); }
  };
})(typeof self !== 'undefined' ? self : globalThis);
