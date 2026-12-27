// Teselo 1.9.0 «Ciudad», the city in real light: what the players put on their roofs (game/roofs.js describes the twelve, mundo/shops.js says which house has
// which: b.roof). Batches like the engine's own (LT.extra). What the city had put there by itself goes. Moving: the train and the doves, two roofs at most,
// at the hours at which the cars move; none with reduced motion.
// M.light.roofs = { drive(now) } (engine.js drive).
(function () {
  'use strict';
  const M = window.M, LT = M && M.light, R = window.TzRoofs;
  if (!LT || !LT.E || !LT.city || !LT.city.shape || !LT.gpu || !LT.gpu.batch || !R) return;
  const E = LT.E, lin = (c) => LT.sky.linOf(c), WHITE = '#ffffff', MOVING = 2;
  const calm = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  // the shapes told to the engine's builder: a face looks up or to the front, and what lies flat on something is a little above it
  function told(s, far) {
    const lay = [], out = (p) => {
      const a = p[0], b = p[1], c = p[2], u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], ny = u[2] * w[0] - u[0] * w[2], nz = u[0] * w[1] - u[1] * w[0];
      return ny * 0.6 + nz * 0.8 < 0;
    };
    const up = (p) => {
      const z = p[0][2];
      if (z > 0.6 || p.some((q) => Math.abs(q[2] - z) > 1e-6)) return p;
      if (!lay.includes(z)) lay.push(z);
      const by = 0.025 * (lay.indexOf(z) + 1);
      return p.map((q) => [q[0], q[1], z + by]);
    };
    return {
      box: s.box, tube: (x, y, z0, z1, r0, r1, col, k, n, lid) => s.tube(x, y, z0, z1, r0, r1, col, k, far ? Math.max(5, Math.ceil(n / 2)) : n, lid),
      ball: (x, y, z, rx, rz, col, k, cuts, rough, seed) => { if (!far || rx > 0.16 || k === 2) s.ball(x, y, z, rx, rz, col, k, far ? 0 : cuts, rough, seed); },
      quad(a, b, c, d, col, k) { const p = up([a, b, c, d]); if (out(p)) p.reverse(); s.quad(...p, col, k); },
      tri(a, b, c, col, k) { const p = out([a, b, c]) ? [c, b, a] : [a, b, c]; s.tri(...p, col, k); }
    };
  }
  function kind(name, far, tell, shadow) {
    const B = LT.meshes();
    if (!B[name]) B[name] = LT.city.shape((s) => tell(told(s, false)));
    if (far && !B[far]) B[far] = LT.city.shape((s) => tell(told(s, true)));
    LT.gpu.KIND[name] = [name, far || name, far || name, far ? 1.7 : 2.2, far ? 200 : 120, shadow];
    return name;
  }
  const open = () => { const h = new Date().getHours(); return h >= 22 || h < 6; };   // the observatory
  function nameOf(id) {
    if (id === 'observatorio') { const o = open(); return kind(o ? 'rfobs2' : 'rfobs', o ? 'rfobs2f' : 'rfobsf', (s) => R.mesh(id, s, undefined, o), 1); }
    const parts = id === 'tren' && !calm;                        // its train goes by itself
    return kind('rf' + id, 'rf' + id + 'f', (s) => R.mesh(id, s, parts ? false : undefined), 1);
  }

  let made = null, clock = 0, last = 0;
  // the city's own things on those roofs go
  function clear(l) {
    const own = new Set(l.map((o) => o.i));
    for (const q of E.batches) {
      if (!['garden', 'pool', 'sun', 'hatch', 'tank', 'ac', 'sky', 'chimney'].includes(q.name)) continue;
      const d = q.data, keep = [];
      for (let i = 0; i < d.length; i += 10) if (!own.has(d[i + 7])) for (let j = 0; j < 10; j++) keep.push(d[i + j]);
      if (keep.length < d.length) { q.data = new Float32Array(keep); q.k = keep.length / 10; }
    }
  }
  function wipe() { if (made && made.gl === E.gl && !E.gl.isContextLost()) for (const b of made.l) E.gl.deleteBuffer(b.ib); made = null; }
  function batches() {
    if (!E.gl || !E.batches || !E.houses || E.C !== M.C || !R.on()) return [];
    if (made && made.gl === E.gl && made.of === E.batches && made.ver === M.roofsVer && made.open === open()) return made.l;
    wipe();
    const l = E.houses.filter((o) => o.b && o.b.roof && (M.own(o.b.k) || o.b.k.worn)), by = {};
    for (const o of l) { const [x, y, a, s, id] = o.b.roof, n = nameOf(id); (by[n] = by[n] || []).push([x, y, o.deck || 0, s, ...lin(WHITE), o.i, a, 0]); }
    if (l.length) clear(l);
    made = { gl: E.gl, of: E.batches, ver: M.roofsVer, open: open(), l: Object.keys(by).map((n) => LT.gpu.batch(n, by[n])), go: l.filter((o) => ['tren', 'palomar'].includes(o.b.roof[4])), moves: {} };
    E.gather = null;
    drive(performance.now());
    return made.l;
  }
  (LT.extra = LT.extra || []).push(batches);

  const dove = (s) => { s.ball(0, 0, 0, 0.34, 0.16, WHITE, 0, 0, 0, 0); for (const k of [-1, 1]) s.tri([0.2, 0, 0.05], [-0.22, 0, 0.05], [-0.15, 0.75 * k, 0.32], WHITE, 0); };
  function put(n, rows, tell) {
    let b = made.moves[n];
    if (!b) { if (!rows.length) return; kind(n, null, tell, 0); b = made.moves[n] = Object.assign(LT.gpu.batch(n, []), { moves: true, plain: true }); made.l.push(b); E.gather = null; }
    b.data = new Float32Array(rows.flat()); b.k = rows.length;
    if (b.vis.length < b.data.length) b.vis = new Float32Array(b.data.length);
  }
  function drive(now) {
    if (!made || !made.go.length || made.gl !== E.gl || calm) return;
    clock += Math.min(60, Math.max(0, now - last)) / 1000; last = now;
    const night = LT.night || 0, dusk = night > 0.05 && night < 0.95, eye = LT.walk && LT.walk.on ? LT.walk.view().eye : [M.cam.x, M.cam.y];
    const near = made.go.filter((o) => o.b.roof[4] === 'tren' || dusk).map((o) => [Math.hypot(o.b.roof[0] - eye[0], o.b.roof[1] - eye[1]), o]).sort((a, b) => a[0] - b[0]).map((q) => q[1]), rows = [[], [], []], birds = [];
    for (const [n, o] of near.entries()) {
      const [x, y, a, s, id] = o.b.roof, c = Math.cos(a), q = Math.sin(a), z = o.deck || 0, at = (u, v) => [x + (u * c - v * q) * s, y + (u * q + v * c) * s], w = lin(WHITE);
      if (id === 'tren') for (let i = 0; i < 3; i++) {
        const t = (n < MOVING ? clock / 20 : 0.34) - i * 0.052, p = R.rules.track(t), f = R.rules.track(t + 0.004);   // a train that is not one of the two stands at its station
        rows[i].push([...at(p[0], p[1]), z, s, ...w, o.i, a + Math.atan2(f[1] - p[1], f[0] - p[0]), 0]);
      } else if (n < MOVING) for (let i = 0; i < 5; i++) {
        const t = clock * 0.7 + i * 0.42, r = 5 + (i % 3) * 0.8;
        birds.push([...at(Math.cos(t) * r, Math.sin(t) * r * 0.85), z + 6 + (i % 3) * 0.6 + Math.sin(t * 2) * 0.5, 1.3 + 0.2 * Math.sin(clock * 14 + i), ...w, o.i, a + t + 1.57, 0]);
      }
    }
    rows.forEach((l, i) => put('rfwagon' + i, l, (s) => R.wagon(s, i, 0, 0, 0)));
    put('rfdove', birds, dove);
  }
  LT.roofs = { drive };
})();
