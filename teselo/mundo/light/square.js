// Teselo 1.9.0 «Ciudad» in real light: the player's square (mundo/square.js has which one; game/square.js its layout and the shapes of its things).
// Its things are batches like the engine's own (LT.extra), its ground a picture that lies on the engine's (LT.square.plate). What moves (the carousel, the swings,
// the water, the people, the pigeons) is placed again at the hours at which the cars move: at rest nothing is drawn.
//   engine.js calls LT.square: plate(pass, count) while it draws the ground, drive(now) with the cars, spots() -> [[x, y, radius, strength]] for the picture of the lamps
(function () {
  'use strict';
  const M = window.M, LT = M && M.light, X = window.TzSquare;
  if (!LT || !LT.E || !LT.city || !LT.city.shape || !LT.gpu.begin || !M.square || !X) return;
  const E = LT.E, Q = M.square, lin = (c) => LT.sky.linOf(c), SIDE = 1024, BIG = ['sqfount', 'sqjet', 'sqband', 'sqcar', 'sqroof', 'sqsign', 'sqxmas', 'sqstall', 'sqswing'], GREEN = ['#4f8f52', '#639f55', '#5a9558', '#74a152'];
  const FS = LT.gpu.lit + `in vec3 vP; in vec4 vC; out vec4 o; uniform sampler2D uTex;
  void main(){ vec4 t = texture(uTex, vC.xy); if (t.a < .02) discard; vec3 c = t.rgb / max(t.a, .01); c *= c; c = mix(c, vec3(.86, .90, .96), uSnow * .6);
    o = vec4(last(lit(c * (.94 + .1 * noise(vP.xy * 5.)), vP, vec3(0., 0., 1.), 1.), vP), t.a); }`;
  let made = null, plateOf = null, prog = null, progGl = null;

  function meshes() {
    const B = LT.meshes();
    if (B.sqbench) return;
    for (const name of X.NAMES) {
      B[name] = LT.city.shape((s) => { for (const f of X.faces(name)) for (let i = 1; i + 1 < f.p.length; i++) s.tri(f.p[0], f.p[i], f.p[i + 1], f.c, f.k, [f.n, f.n, f.n]); });
      const big = BIG.includes(name);
      LT.gpu.KIND[name] = [name, name, name, big ? 0 : name === 'sqlamp' || name === 'sqbench' || name === 'sqhorse' ? 1.4 : 2.6, big ? 320 : 170, big || name === 'sqlamp' || name === 'sqhorse' ? 1 : 0];
    }
  }
  const row = (x) => { const tree = x[0] === 'oak' || x[0] === 'ash'; return [x[1], x[2], x[3], x[4], ...lin(tree ? GREEN[Math.floor(x[5]) % 4] : x[6] || '#ffffff'), -1, x[5], tree ? (x[5] % 1) : 0]; };
  function by(l) { const o = {}; for (const x of l) (o[x[0]] = o[x[0]] || []).push(row(x)); return o; }
  // what the city had put there by itself (its trees, a lamp, a fountain) goes: the player's square has its own
  function clear(p) {
    const b = p.box, on = (x, y) => x > b[0] && x < b[2] && y > b[1] && y < b[3] && X.inside(p.ring, x, y);
    for (const q of E.batches) {
      if (!['oak', 'ash', 'cypress', 'palm', 'bush', 'lamp', 'fountain', 'kiosk'].includes(q.name)) continue;
      const d = q.data, o = [];
      for (let i = 0; i < d.length; i += 10) if (!on(d[i], d[i + 1])) for (let j = 0; j < 10; j++) o.push(d[i + j]);
      if (o.length < d.length) { q.data = new Float32Array(o); q.k = o.length / 10; }
    }
    for (const k of ['trees', 'lamps', 'things']) if (E.pl && E.pl[k]) E.pl[k] = E.pl[k].filter((q) => !on(q[0], q[1]));
  }
  function wipe() { if (made && made.gl === E.gl && !E.gl.isContextLost()) for (const b of made.l) E.gl.deleteBuffer(b.ib); made = null; }
  function batches() {
    if (!Q.p || !E.gl || !E.batches || E.C !== M.C) return [];
    if (made && made.gl === E.gl && made.ver === Q.ver && made.of === E.batches && made.day === dayKey()) return made.l;
    wipe(); meshes(); clear(Q.p);
    const still = by(X.things(Q.p, Q.n, Q.o())), l = Object.keys(still).map((n) => LT.gpu.batch(n, still[n]));
    made = { gl: E.gl, ver: Q.ver, of: E.batches, day: dayKey(), l, moves: {} };
    E.gather = null; E.dirty = true;                          // the picture of the lamps, once more
    drive(performance.now());
    M.kick();
    return l;
  }
  const dayKey = () => { const o = Q.o(); return o.market + ' ' + (o.fiesta ? o.fiesta.kind + o.fiesta.colours : ''); };
  (LT.extra = LT.extra || []).push(batches);

  // ---------------- what moves ----------------
  const calm = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  let clock = 0, last = 0;
  function drive(now) {
    if (!made || !Q.p || made.gl !== E.gl) return;
    clock += Math.min(60, Math.max(0, now - last)) / 1000; last = now;
    const near = M.cam.z > 1.1 || (LT.walk && LT.walk.on), rows = by(X.moving(Q.p, Q.n, { ...Q.o(), still: calm }, calm ? 1.3 : clock));
    for (const n of new Set([...Object.keys(made.moves), ...Object.keys(rows)])) {
      let b = made.moves[n];
      if (!b) { b = made.moves[n] = Object.assign(LT.gpu.batch(n, []), { moves: true, plain: true }); made.l.push(b); }   // no shadow of theirs: it would be drawn again at each step
      if (!near && b.k && !BIG.includes(n)) continue;         // too small to be seen: they stay as they are
      b.data = new Float32Array((rows[n] || []).flat()); b.k = b.data.length / 10;
    }
  }

  // ---------------- its ground ----------------
  function paint(gl) {
    const p = Q.p, b = p.box, w = b[2] - b[0] + 1, h = b[3] - b[1] + 1, k = SIDE / Math.max(w, h), c = document.createElement('canvas'), g = c.getContext('2d');
    c.width = Math.ceil(w * k); c.height = Math.ceil(h * k);
    g.scale(k, k); g.translate(0.5 - b[0], 0.5 - b[1]);
    X.flat(g, p, Q.n, { night: 0 });
    const tex = gl.createTexture(), any = gl.getExtension('EXT_texture_filter_anisotropic');
    gl.activeTexture(gl.TEXTURE0 + 10); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, c);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (any) gl.texParameterf(gl.TEXTURE_2D, any.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    c.width = 0;
    const x0 = b[0] - 0.5, y0 = b[1] - 0.5, x1 = x0 + w, y1 = y0 + h, v = [];
    for (const [x, y, s, t] of [[x0, y0, 0, 0], [x1, y0, 1, 0], [x1, y1, 1, 1], [x0, y0, 0, 0], [x1, y1, 1, 1], [x0, y1, 0, 1]]) v.push(x, y, 0.02, s, t, 0, 0);
    return { gl, ver: Q.ver, tex, ...LT.gpu.strip(new Float32Array(v)) };
  }
  function drop() { const o = plateOf; if (o && !o.gl.isContextLost()) { o.gl.deleteTexture(o.tex); o.gl.deleteBuffer(o.b); o.gl.deleteVertexArray(o.vao); } plateOf = null; }
  function plate(pass, count) {
    const gl = E.gl;
    if (!Q.p || E.C !== M.C) { if (plateOf) drop(); return; }
    if (progGl !== gl) { prog = LT.gpu.begin(LT.gpu.flat, FS, 'square'); LT.gpu.finish(prog); progGl = gl; }
    if (!plateOf || plateOf.gl !== gl || plateOf.ver !== Q.ver) { drop(); plateOf = paint(gl); }
    pass(prog);
    gl.activeTexture(gl.TEXTURE0 + 10); gl.bindTexture(gl.TEXTURE_2D, plateOf.tex);
    gl.bindVertexArray(plateOf.vao); gl.drawArrays(gl.TRIANGLES, 0, 6); count(2);
  }
  // where its light falls at night
  function spots() {
    const p = Q.p, n = Q.n, o = [];
    if (!p) return o;
    if (n >= 2) for (const [x, y] of p.lamps) o.push([x, y, 11, 0.75]);
    const s = p.spots, on = (q, r, a) => { if (q) o.push([q[0], q[1], r * p.k, a]); };
    if (n >= 3) on(s.fountain, 10, 0.55);
    if (n >= 5) on(s.bandstand, 11, 0.9);
    if (n >= 6) on(s.carousel || s.fountain, 17, 1);
    if (Q.o().market) for (const [x, y] of p.stalls) o.push([x, y, 6, 0.7]);
    return o;
  }
  LT.square = { plate, drive, spots };
})();
