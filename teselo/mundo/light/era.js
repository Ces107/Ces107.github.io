/* Teselo 1.9.0 «Your street in another time»: the city in real light as it might have been in 1925 or 1985, or be in 2125. The houses, the shops and
 * the people's names stay; what drives, what lights, what stands on the roofs, what the roads are made of and the colour of the picture change.
 * The game says which time it is (window.parent.TzEra, game/era.js); this file has no price and no words but the year on a small sign.
 *   LT.era = { set(id), now() -> what the shaders need, of(b) -> how much of a batch is there, step(now), drive(now), dusk() 0..1, noLines(), id() }
 * The change takes 2.5 s: the light goes down to dusk and comes back, and meanwhile the things go and come a few at a time. No flash, no cut. */
(function () {
  'use strict';
  const M = window.M, LT = M && M.light;
  if (!LT || !LT.E || !LT.city || !LT.city.shape) return;
  const E = LT.E, shape = LT.city.shape, rnd = LT.face.rnd, lin = (c) => LT.sky.linOf(c), IDS = ['now', '1925', '1985', '2125'], MS = 2500;
  const still = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const clamp = (v) => Math.min(1, Math.max(0, v)), smooth = (v) => { v = clamp(v); return v * v * (3 - 2 * v); }, mix = (a, b, u) => a + (b - a) * u;

  // ---------------- the colours: how much colour is left, what is laid over it, contrast, dark corners, the light of its lamps ----------------
  const matrix = (s, g) => { const L = [0.2126, 0.7152, 0.0722], o = []; for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) o.push(((r === c ? s : 0) + (1 - s) * L[c]) * g[r]); return o; };   // column after column
  const LOOK = [
    { m: matrix(1, [1, 1, 1]), k: 1, dark: 0, lamp: [2.3, 1.32, 0.56] },
    { m: matrix(0.35, [1.13, 1, 0.78]), k: 0.97, dark: 0.34, lamp: [1.75, 1.02, 0.34] },
    { m: matrix(0.88, [1.07, 1.01, 0.9]), k: 0.9, dark: 0.06, lamp: [2.7, 1.12, 0.2] },
    { m: matrix(1.05, [0.96, 1.02, 1.05]), k: 1.04, dark: 0, lamp: [0.75, 1.15, 1.5] },
  ];
  let was = 0, cur = 0, u = 1, t0 = 0, value = null, vAt = -1, said = null;
  function now() {
    if (value && vAt === u) return value;
    const a = LOOK[was], b = LOOK[cur], k = smooth(u);
    vAt = u;
    value = { m: new Float32Array(a.m.map((v, i) => mix(v, b.m[i], k))), k: mix(a.k, b.k, k), dark: mix(a.dark, b.dark, k), lamp: a.lamp.map((v, i) => mix(v, b.lamp[i], k)), was, id: cur, u: k };
    return value;
  }

  // ---------------- the things ----------------
  // a wheel standing along x: r, half its width, spokes or a plate
  function wheel(s, x, y, r, w, n, col, hub, thin) {
    const P = (a, q, o) => [x + Math.cos(a) * q, y + o, r + Math.sin(a) * q], side = Math.sign(y) || 1, N = [0, side, 0], in1 = r * (thin ? 0.82 : 0.55);
    for (let i = 0; i < n; i++) {
      const a = i / n * 6.2832, b = (i + 1) / n * 6.2832;
      s.quad(P(a, r, -w), P(b, r, -w), P(b, r, w), P(a, r, w), col, 0);
      s.tri(P(a, r, w * side), P(b, r, w * side), P(b, in1, w * side), col, 0, [N, N, N]); s.tri(P(a, r, w * side), P(b, in1, w * side), P(a, in1, w * side), col, 0, [N, N, N]);
      if (!thin) s.tri([x, y + w * side, r], P(a, in1, w * side), P(b, in1, w * side), hub, 0, [N, N, N]);
      else if (i % 2) s.tri([x, y, r], P(a, in1, 0), P(a + 0.16, in1, 0), hub, 0, [N, N, N]);
    }
  }
  const twice = (y, f) => { f(y); f(-y); };
  function meshes() {
    const B = LT.meshes();
    if (B.car25) return;
    // upright, a high cabin, a short bonnet with its radiator, wheels like a bicycle's
    B.car25 = shape((s) => {
      s.box(-1.75, -0.6, 1.8, 0.6, 0.5, 0.7, '#17151a', 0);
      s.box(-1.45, -0.74, 0.3, 0.74, 0.7, 1.28, '#ffffff', 1, 0.02); s.box(-1.38, -0.7, 0.24, 0.7, 1.28, 1.86, '#8fa3ad', 4, 0.03); s.box(-1.55, -0.8, 0.42, 0.8, 1.86, 2.0, '#17151a', 0, 0.12);
      for (const x of [-1.42, -0.6, 0.2]) twice(0.71, (y) => s.box(x - 0.05, y - 0.03, x + 0.05, y + 0.03, 1.26, 1.88, '#17151a', 0));
      s.box(0.3, -0.42, 1.62, 0.42, 0.7, 1.2, '#ffffff', 1, 0.05); s.box(1.6, -0.36, 1.7, 0.36, 0.6, 1.24, '#d9b25a', 0);
      twice(0.72, (y) => { s.box(0.85, y - 0.14, 1.85, y + 0.14, 0.84, 0.92, '#17151a', 0, 0.02); s.box(-1.75, y - 0.14, -0.75, y + 0.14, 0.84, 0.92, '#17151a', 0, 0.02); s.box(-0.8, y - 0.1, 0.9, y + 0.1, 0.42, 0.5, '#2a262c', 0); wheel(s, 1.3, y, 0.42, 0.05, 8, '#1d1a1f', '#d8c39a', true); wheel(s, -1.2, y, 0.42, 0.05, 8, '#1d1a1f', '#d8c39a', true); });
      twice(0.42, (y) => s.ball(1.72, y, 1.06, 0.13, 0.13, '#ffe3a2', 2, 0, 0, 0));
    });
    // a horse and its cart with sacks
    B.cart = shape((s) => {
      const h = '#7d5236', d = '#4c3122';
      s.box(1.25, -0.3, 2.75, 0.3, 1.0, 1.62, h, 0, 0.07); s.box(2.45, -0.15, 2.85, 0.15, 1.45, 2.25, h, 0, 0.03); s.box(2.6, -0.14, 3.35, 0.14, 2.0, 2.32, h, 0, 0.05); s.box(2.35, -0.06, 2.55, 0.06, 1.55, 2.4, d, 0);
      for (const [x, y] of [[1.42, 0.2], [1.55, -0.2], [2.5, 0.2], [2.62, -0.2]]) s.box(x - 0.08, y - 0.08, x + 0.08, y + 0.08, 0, 1.05, d, 0);
      s.box(1.1, -0.05, 1.26, 0.05, 0.8, 1.5, d, 0); twice(0.42, (y) => s.box(0.4, y - 0.04, 2.5, y + 0.04, 1.08, 1.16, '#8f6038', 0));
      s.box(-2.0, -0.72, 0.5, 0.72, 0.92, 1.06, '#a9713f', 0); twice(0.7, (y) => { s.box(-2.0, y - 0.04, 0.5, y + 0.04, 1.06, 1.42, '#c08a52', 0); wheel(s, -0.8, y * 1.2, 0.66, 0.06, 10, '#6b4427', '#b98652', true); }); s.box(-2.02, -0.72, -1.94, 0.72, 1.06, 1.42, '#c08a52', 0);
      for (const [x, y, r] of [[-1.5, 0.25, 0.4], [-1.4, -0.3, 0.38], [-0.7, 0, 0.44], [0, 0.22, 0.36]]) s.ball(x, y, 1.3, r, 0.34, '#e2d2ab', 0, 0, 0.1, 3);
    });
    // nine metres, two doors, a row of lit windows, the pole to a wire that nobody draws
    B.tram = shape((s) => {
      s.box(-3.6, -0.8, 3.6, 0.8, 0.12, 0.5, '#2b272c', 0); s.box(-4.5, -1.08, 4.5, 1.08, 0.5, 1.46, '#ffffff', 1, 0.02); s.box(-4.52, -1.1, 4.52, 1.1, 1.4, 1.52, '#f0dcae', 0);
      s.box(-4.42, -1.02, 4.42, 1.02, 1.5, 2.36, '#ffe2a6', 2); for (let i = 0; i <= 8; i++) twice(1.03, (y) => s.box(-4.46 + i * 1.115 - 0.09, y - 0.04, -4.46 + i * 1.115 + 0.09, y + 0.04, 1.5, 2.38, '#f0dcae', 0));
      s.box(-4.62, -1.16, 4.62, 1.16, 2.36, 2.58, '#f6ead0', 0, 0.16); s.box(-3.3, -0.52, 3.3, 0.52, 2.58, 2.84, '#e6d3a8', 0, 0.08); s.box(-0.3, -0.04, 0.05, 0.04, 2.84, 4.2, '#3a3438', 0);
      for (const x of [-4.55, 4.55]) s.ball(x, 0, 1.12, 0.19, 0.19, '#fff0c0', 2, 0, 0, 0);
    });
    // a low gas lamp: a fluted foot, a bar for the ladder, four panes
    B.lamp25 = shape((s) => { s.tube(0, 0, 0, 0.55, 0.24, 0.12, '#26302c', 0, 8); s.tube(0, 0, 0.55, 3.0, 0.075, 0.055, '#2d3833', 0, 6); s.box(-0.34, -0.03, 0.34, 0.03, 2.72, 2.78, '#2d3833', 0); s.box(-0.17, -0.17, 0.17, 0.17, 3.0, 3.62, '#ffcf78', 2, -0.1); s.box(-0.32, -0.32, 0.32, 0.32, 3.62, 3.92, '#26302c', 0, 0.24); s.ball(0, 0, 4.0, 0.07, 0.09, '#26302c', 0, 0, 0, 0); });
    // the street of the eighties: a square car, a bent lamp post, an aerial on each roof
    B.car85 = shape((s) => {
      s.box(-2.05, -0.82, 2.05, 0.82, 0.3, 0.86, '#ffffff', 1, 0.03); s.box(-1.62, -0.78, 0.78, 0.78, 0.86, 1.38, '#2a3a4e', 4, 0.2); s.box(-1.4, -0.6, 0.56, 0.6, 1.37, 1.44, '#ffffff', 1, 0.02);
      twice(0.68, (y) => { for (const x of [-1.32, -0.3]) s.box(x - 0.06, y - 0.05, x + 0.06, y + 0.05, 0.9, 1.4, '#ffffff', 1); });
      s.box(-2.14, -0.84, -2.0, 0.84, 0.36, 0.54, '#26252b', 0); s.box(2.0, -0.84, 2.14, 0.84, 0.36, 0.54, '#26252b', 0); s.box(2.02, -0.34, 2.07, 0.34, 0.6, 0.78, '#1b1a20', 0);
      twice(0.58, (y) => { s.box(2.02, y - 0.2, 2.09, y + 0.2, 0.6, 0.78, '#fff3cc', 2); s.box(-2.09, y - 0.22, -2.02, y + 0.22, 0.6, 0.76, '#ff4a3c', 2); });
      twice(0.76, (y) => { s.box(-1.9, y > 0 ? 0.81 : -0.84, 1.9, y > 0 ? 0.84 : -0.81, 0.52, 0.6, '#26252b', 0); for (const x of [-1.24, 1.26]) wheel(s, x, y, 0.33, 0.1, 8, '#201f25', '#b9bcc6'); });
    });
    B.lamp85 = shape((s) => { s.tube(0, 0, 0, 1, 0.16, 0.1, '#7d828c', 0, 6); s.tube(0, 0, 1, 7, 0.09, 0.06, '#9aa0aa', 0, 6); s.quad([0, -0.06, 6.9], [1.7, -0.05, 7.25], [1.7, 0.05, 7.25], [0, 0.06, 6.9], '#9aa0aa', 0); s.quad([0, 0.06, 6.98], [1.7, 0.05, 7.33], [1.7, -0.05, 7.33], [0, -0.06, 6.98], '#b4bac4', 0); s.box(1.25, -0.17, 2.1, 0.17, 7.16, 7.24, '#ffa63c', 2); s.box(1.2, -0.2, 2.15, 0.2, 7.24, 7.4, '#8b919b', 0, 0.08); });
    B.aerial = shape((s) => { s.box(-0.035, -0.035, 0.035, 0.035, 0, 2.7, '#8b8f99', 0); s.box(-0.75, -0.03, 0.75, 0.03, 2.42, 2.48, '#9ca1ab', 0); for (const [x, w] of [[-0.7, 0.62], [-0.42, 0.52], [-0.14, 0.46], [0.16, 0.4], [0.44, 0.34], [0.7, 0.28]]) s.box(x - 0.025, -w, x + 0.025, w, 2.44, 2.49, '#b9bdc6', 0); });
    // 2125: a round cabin that hangs in the air with a ring of light; and the woods on the roofs
    B.pod = shape((s) => { s.ball(0, 0, 0, 1.5, 0.72, '#ffffff', 1, 1, 0, 0); s.ball(0.2, 0, 0.32, 1.12, 0.62, '#a8e8ff', 4, 1, 0, 0); s.tube(0, 0, -0.42, -0.26, 1.1, 1.36, '#9cf4ff', 2, 14); });
    B.wood = shape((s) => { s.box(-2.6, -2.0, 2.6, 2.0, 0, 0.42, '#efe9dc', 0, 0.04, '#5b8f4a'); for (const [x, y, r, z] of [[-1.4, -0.7, 1.15, 1.6], [1.2, 0.8, 1.3, 1.9], [0.9, -1.0, 0.8, 1.1], [-1.5, 1.0, 0.8, 1.2]]) { s.box(x - 0.09, y - 0.09, x + 0.09, y + 0.09, 0.4, z, '#8a5f43', 0); s.ball(x, y, z + r * 0.6, r, r * 0.9, '#ffffff', 3, 0, 0.22, 4 + Math.round(z * 10)); } });
    // [near, far, from the whole city, the least points of a metre, metres in the street, shadow]: engine.js KIND
    Object.assign(LT.gpu.KIND, {
      car25: ['car25', 'car25', 'car2', 0, 220, 1], car85: ['car85', 'car85', 'car2', 0, 220, 1], cart: ['cart', 'cart', 'car2', 1.2, 200, 0], tram: ['tram', 'tram', 'tram', 0, 420, 0],
      lamp25: ['lamp25', 'lamp25', 'lamp25', 1.7, 150, 0], lamp85: ['lamp85', 'lamp85', 'lamp85', 1.7, 180, 0], aerial: ['aerial', 'aerial', 'aerial', 2.2, 110, 0], pod: ['pod', 'pod', 'pod', 0, 420, 0], wood: ['wood', 'wood', 'wood', 1.2, 120, 1],
    });
  }

  // which of today's things each time has: now, 1925, 1985, 2125 (what is not here has always been there)
  const HAS = { car: [1, 0, 0, 0], lamp: [1, 0, 0, 0], ac: [1, 0, 1, 0], sun: [1, 0, 0, 1], sky: [1, 0, 1, 1], tank: [1, 1, 1, 0], pool: [1, 0, 1, 1] };
  const there = (b, e) => { if (b === E.moving) return e ? 0 : 1; if (b.age !== undefined) return b.age === e ? 1 : 0; const h = HAS[b.name]; return h ? h[e] : 1; };
  function of(b) {
    if (!cur && u >= 1) return there(b, 0);
    const a = there(b, was), z = there(b, cur);
    if (u >= 1 || a === z) return z;
    return (i) => { const r = (i * 0.618034) % 1; return z ? smooth((u * 2 - 0.95 - r * 0.65) / 0.35) : 1 - smooth((u * 2 - r * 0.65) / 0.35); };   // out in the first half, in in the second, a few at a time
  }

  const DARK = ['#1c1a1f', '#1f2a29', '#3b1d20', '#262632'], LOUD = ['#d8392f', '#f0c22e', '#2f6fd0', '#f2efe6', '#2e9a5b'], POD = ['#f4f7fa', '#ffd9c2', '#cfeee6', '#e4dcfa'], LEAF = ['#4a8054', '#648f58', '#41775c'];
  let made = { C: null, gl: null, by: {} }, clock = 0, last = 0;
  const row = (x, y, z, size, col, house, turn, seed) => [x, y, z, size, ...lin(col), house, turn, seed || 0];
  // where a lamp's arm points: to the nearest street
  function towards(x, y, L) {
    let d = 30, a = 0;
    for (const s of L) { const dx = s[2] - s[0], dy = s[3] - s[1], t = clamp(((x - s[0]) * dx + (y - s[1]) * dy) / (dx * dx + dy * dy || 1)), px = s[0] + dx * t - x, py = s[1] + dy * t - y, q = Math.hypot(px, py); if (q < d) { d = q; a = Math.atan2(py, px); } }
    return a;
  }
  function roofSpot(o, k) {   // a place on the roof, some way in from its edge
    const p = o.inn || o.p, i = (o.seed + k) % p.length, a = p[i], SC = M.scape, ring = p.concat([p[0]]);
    const c = p.reduce((s, q) => [s[0] + q[0] / p.length, s[1] + q[1] / p.length], [0, 0]);
    for (const f of [0.45, 0.7, 0.95]) { const x = a[0] + (c[0] - a[0]) * f, y = a[1] + (c[1] - a[1]) * f; if (SC.inside(ring, x, y)) return [x, y, SC.edgeDist(ring, x, y)]; }
    return null;
  }
  function rowsOf(e) {
    const out = {}, put = (n, r) => { (out[n] = out[n] || []).push(r); }, pl = E.pl;
    if (e === 1) {
      pl.cars.forEach(([x, y, ux, uy], i) => { if (i % 4 === 0) put('car25', row(x, y, 0, 1, DARK[i / 4 % 4], -1, Math.atan2(uy, ux))); });
      for (const [x, y] of pl.lamps) put('lamp25', row(x, y, 0, 1, '#ffffff', -1, rnd(Math.round(x), 3)));
      for (const o of E.houses) { if (o.b.roof) continue; if (o.m2 < 50) continue; const q = roofSpot(o, 1); if (q && q[2] > 0.8) put('chimney', row(q[0], q[1], o.deck || 1.2, 0.95, '#ffffff', o.i, rnd(o.seed, 4) * 3)); }
    } else if (e === 2) {
      const L = ((M.C.G && M.C.G.r) || []).filter((r) => r[0] > 5).flatMap((r) => { const s = []; for (let i = 2; i + 3 < r.length; i += 2) s.push([r[i] / 10, r[i + 1] / 10, r[i + 2] / 10, r[i + 3] / 10]); return s; });
      pl.cars.forEach(([x, y, ux, uy], i) => put('car85', row(x, y, 0, 1, LOUD[(i * 7 + Math.floor(i / 5)) % 5], -1, Math.atan2(uy, ux))));
      for (const [x, y] of pl.lamps) put('lamp85', row(x, y, 0, 1, '#ffffff', -1, towards(x, y, L)));
      for (const o of E.houses) { if (o.b.roof) continue; const q = roofSpot(o, 0); if (q) put('aerial', row(q[0], q[1], o.deck || 1.4, 1, '#ffffff', o.i, rnd(o.seed, 5) * 6.28)); }
    } else if (e === 3) {
      for (const o of E.houses) { if (o.b.roof) continue; if (o.m2 < 90 || rnd(o.seed, 6) < 0.25) continue; const q = roofSpot(o, 2); if (q && q[2] > 1.4) put('wood', row(q[0], q[1], o.deck || 0.4, Math.min(1.5, q[2] / 2.9), LEAF[o.seed % 3], o.i, rnd(o.seed, 7) * 6.28, rnd(o.seed, 9))); }
    }
    return out;
  }
  function wipe() { if (made.gl && made.gl === E.gl) for (const l of Object.values(made.by)) for (const b of l) E.gl.deleteBuffer(b.ib); made = { C: E.C, gl: E.gl, by: {} }; }
  function batches(e) {
    if (!E.pl || !E.houses || !E.gl) return [];
    if (made.C !== E.C || made.gl !== E.gl) wipe();
    if (!made.by[e]) {
      const rows = rowsOf(e);
      made.by[e] = Object.keys(rows).map((n) => LT.gpu.batch(n, rows[n]));
      for (const n of MOVES[e]) made.by[e].push(Object.assign(LT.gpu.batch(n, []), { moves: true, plain: true }));   // no shadow of theirs: it would be drawn again at each step
      for (const b of made.by[e]) { b.age = e; }
      if (made.by[e].some((b) => b.moves)) drive(last);
    }
    if (LT.walk && LT.walk.on && LT.life && LT.life.clear) for (const b of made.by[e]) LT.life.clear(b);   // each once a walk, also those made before it
    return made.by[e];
  }
  (LT.extra = LT.extra || []).push(() => (cur || (u < 1 && was) ? [...(was && u < 1 ? batches(was) : []), ...(cur ? batches(cur) : [])] : []));

  // ---------------- what moves: at the hours at which the cars do (engine.js drive) ----------------
  const MOVES = { 1: ['car25', 'cart', 'tram'], 2: ['car85'], 3: ['pod'] };
  let ways = null, waysOf = null;
  function runs() {
    if (waysOf !== M.C) {
      const R = M.scape && M.scape.real ? M.scape.real() : null, l = (R && R.runs) || [];
      ways = { long: [...l].filter((r) => r.len > 45 && r.w > 5).sort((a, b) => b.len - a.len).slice(0, 30), wide: [...l].filter((r) => r.len > 60).sort((a, b) => b.w - a.w || b.len - a.len)[0] || null }; waysOf = M.C;
    }
    return ways;
  }
  const on = (r, s, o) => [r.ax + r.ux * s - r.uy * o, r.ay + r.uy * s + r.ux * o];
  function fill(b, rows) { b.data = new Float32Array(rows.flat()); b.k = rows.length; }
  function drive(t) {
    clock += Math.min(60, Math.max(0, t - last)) / 1000; last = t;
    for (const e of new Set([was, cur])) {
      const l = e && made.by[e];
      if (!l) continue;
      const get = (n) => l.find((b) => b.moves && b.name === n), it = M.props && M.props.items ? M.props.items() : null, cars = it && it.cars ? it.cars.filter((c) => !c.man) : [], night = LT.night || 0, eye = LT.walk && LT.walk.on ? LT.walk.view().eye : null, seen = (x, y) => (eye ? clamp((Math.hypot(x - eye[0], y - eye[1]) - 11) / 7) : 1);
      const like = (n, cols, every) => fill(get(n), cars.filter((c, i) => i % every === 0).map((c, i) => row(c.x, c.y, 0, c.a * (c.night ? 1 : 1 - night) * seen(c.x, c.y), cols[i % cols.length], -1, Math.atan2(c.uy, c.ux))).filter((r) => r[3] > 0.05));
      const W = runs();
      if (e === 1) {
        like('car25', DARK, 4);
        fill(get('cart'), W.long.slice(1, 3).map((r, i) => { const s = (clock * 1.5 + i * 37) % r.len, p = on(r, s, r.w / 2 - 1.6); return row(p[0], p[1], 0, Math.min(clamp(s / 5), clamp((r.len - s) / 5)) * seen(...p), '#ffffff', -1, Math.atan2(r.uy, r.ux)); }).filter((r) => r[3] > 0.05));
        const r = W.wide, go = r ? r.len - 14 : 0, T = go / 5.5 + 4, q = clock % (2 * T), back = q > T, w = smooth((back ? q - T : q) / (T - 4)), s = 7 + go * (back ? 1 - w : w);   // to the end, four seconds, back again
        fill(get('tram'), r ? [row(...on(r, s, 0), 0, seen(...on(r, s, 0)), '#b8372c', -1, Math.atan2(r.uy, r.ux))] : []);
      } else if (e === 2) like('car85', LOUD, 1);
      else fill(get('pod'), W.long.flatMap((r, i) => [0, 1].map((k) => { const v = 3.2 + (i % 4) * 0.7, s = (clock * v + r.len * (k * 0.5 + rnd(i, 21))) % r.len, d = k ? -1 : 1, p = on(r, d > 0 ? s : r.len - s, d * 1.8); return row(p[0], p[1], 14 + (i % 3) * 1.3 + Math.sin(clock * 0.7 + i) * 0.12, Math.min(clamp(s / 6), clamp((r.len - s) / 6)), POD[(i + k) % 4], -1, Math.atan2(r.uy * d, r.ux * d)); })).filter((r) => r[3] > 0.05));
    }
  }

  // ---------------- from one time to another ----------------
  function set(id, atOnce) {
    const n = Math.max(0, IDS.indexOf(String(id || 'now')));
    if (n === cur) { sign(); return; }
    if (n) meshes();
    was = cur; cur = n; vAt = -1;
    u = atOnce || still || !LT.on ? 1 : 0; t0 = 0;
    E.gather = null; E.ver++;
    if (LT.life && LT.life.dress) LT.life.dress(cur);
    sign();
    M.kick();
  }
  // -> is it changing: the engine draws another frame
  function step(t) {
    if (u >= 1) return false;
    if (!t0) t0 = t;
    u = clamp((t - t0) / MS); E.gather = null;
    if (u >= 1) { was = cur; E.ver++; sign(); }   // the shadows once more, with what stands there now
    return true;
  }
  const dusk = () => (u >= 1 ? 0 : smooth(1 - Math.abs(u * 2 - 1)));

  // ---------------- the year on a sign, and that nobody claims it was so ----------------
  const T0 = (es, en, pt) => (M.T ? M.T(es, en, pt) : es);
  function sign() {
    const G = game(), many = !!(G && G.usable && G.usable().length > 1), y = cur ? IDS[cur] : many ? T0('Hoy', 'Today', 'Hoje') : '', ui = document.getElementById('ui');
    if (!said && !y) return;
    if (!said) {
      if (!ui) return;
      said = document.createElement('button'); said.type = 'button'; said.className = 'mu-era';
      said.append(document.createElement('b'), document.createElement('span'));
      said.addEventListener('click', () => { const G = game(); if (M.sfx) M.sfx('tap'); if (G && G.fromCity) G.fromCity(); });
      ui.append(said);
    }
    if (y) { said.firstChild.textContent = y; said.disabled = !many; said.lastChild.textContent = cur ? T0('Imaginada', 'Imagined', 'Imaginada') : ''; }
    said.classList.toggle('mu-open', !!y);
  }

  // ---------------- the game says which ----------------
  function game() { try { return window.parent !== window ? window.parent.TzEra || null : window.TzEra || null; } catch (e) { return null; } }   // another origin: always today
  function read(atOnce) { const G = game(); if (G) set(G.now(), atOnce); }
  LT.era = { meshes, set, now, of, step, drive, dusk, noLines: () => (u < 0.5 ? was : cur) === 1 || (u < 0.5 ? was : cur) === 3, id: () => IDS[cur], n: () => cur, read };
  const G = game();
  if (G && G.hear) G.hear((id) => { if (document.hidden || !LT.on) read(true); else set(id); });
  M.on('city:loaded', () => { waysOf = null; read(true); });
  M.on('resume', () => read(true));
  read(true);
  M.loaded.push('era');
})();
