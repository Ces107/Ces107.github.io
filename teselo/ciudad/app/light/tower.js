// Teselo 1.9.0 «Ciudad» in real light: the towers of Infinito (mundo/tower.js has the list). Each one is one more house of the engine's list, after all the others:
// storeys that step back, the player's most used façade on its walls, windows that light up at night, and a crown of gold that shines then.
// engine.js calls M.light.tower: room(first) when a city is made -> how many houses to keep free, faces() -> façades it needs on the walls,
// read(E, ours) before the houses' numbers go to the chip -> 0 nothing new, 1 changed, 2 still growing, draw(E, count), drop(gl).
(function () {
  'use strict';
  const M = window.M, LT = M && M.light;
  if (!LT || !LT.city || !M.tower) return;
  const MOST = 21, F = LT.city.F, ROW = 32, GROW = 2200, WALL = 0, DECK = 2, TRIM = 3, CROWN = 6, FA = window.TzFacades;
  let first = 0, own = null, wrote = '', slots = null, start = 0;   // own = { gl, vao, vb, ib, n, ver }
  const facesOn = () => { try { return !!FA && FA.on(); } catch (e) { return false; } };
  const list = () => M.tower.list.slice(0, MOST);
  const lin = (c) => [1, 3, 5].map((i) => Math.pow(parseInt(c.slice(i, i + 2), 16) / 255, 2.2));
  const sq = (p) => { let a = 0; for (let i = 0; i < 4; i++) { const q = p[(i + 1) % 4]; a += p[i][0] * q[1] - q[0] * p[i][1]; } return a; };

  function mesh() {
    const v = [], idx = [], nor = [];
    const quad = (house, stuff, n, ...c) => { const i = v.length / 8; for (const q of c) { v.push(q[0], q[1], q[2], q[3], q[4], q[5], house, stuff); nor.push(n); } idx.push(i, i + 1, i + 2, i, i + 2, i + 3); };
    // four walls from a (share, metres) up to b, turned as city.js turns its own
    const walls = (id, stuff, p, a, b, u, w) => { for (let i = 0; i < 4; i++) { const c = p[i], d = p[(i + 1) % 4], l = Math.hypot(d[0] - c[0], d[1] - c[1]), n = [(d[1] - c[1]) / l, -(d[0] - c[0]) / l, 0], U = u === undefined ? [l, 0] : [u, u], V = w === undefined ? l : w; quad(id, stuff, n, [...d, ...a, U[0], V], [...c, ...a, U[1], V], [...c, ...b, U[1], V], [...d, ...b, U[0], V]); } };
    const flat = (id, stuff, p, z, u) => quad(id, stuff, [0, 0, 1], ...p.map((q) => [...q, ...z, u || q[0], u ? -1 : q[1]]));
    const strip = (id, p, q, z) => { for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; quad(id, TRIM, [0, 0, 1], [...p[i], ...z, 2, 0], [...p[j], ...z, 2, 0], [...q[j], ...z, 2, 1], [...q[i], ...z, 2, 1]); } };
    list().forEach((t, k) => {
      const id = first + k, at = (w, more) => { const p = M.tower.corners(t, w, more); return sq(p) > 0 ? p : p.reverse(); };
      t.tiers.forEach(([f, z, w], i) => {
        const p = at(w), top = i === t.tiers.length - 1;
        walls(id, WALL, p, [f, f ? 0 : -0.6], [z, 0]);
        if (!top) { const o = at(w, 0.35), q = at(w, -0.6); walls(id, TRIM, o, [z, -0.5], [z, 0.9], 2, -1); strip(id, o, q, [z, 0.9]); flat(id, DECK, q, [z, 0.88]); return; }
        // the crown: a band of gold round the last floor, a point at each corner; the roof stays free for its number
        const o = at(w, 0.45), q = at(w, -0.7);
        walls(id, CROWN, o, [z, -4.2], [z, 1.3]); for (let e = 0; e < 4; e++) { const j = (e + 1) % 4; quad(id, CROWN, [0, 0, 1], [...o[e], z, 1.3, 0, 9], [...o[j], z, 1.3, 0, 9], [...q[j], z, 1.3, 0, 9], [...q[e], z, 1.3, 0, 9]); }
        flat(id, DECK, q, [z, 1.26]);
        const r = Math.min(1.1, t.s * w * 0.16), c = Math.cos(t.a), s = Math.sin(t.a);
        for (const m of at(w, -r)) {
          const b = [[-r, -r], [r, -r], [r, r], [-r, r]].map(([x, y]) => [m[0] + x * c - y * s, m[1] + x * s + y * c]);
          for (let e = 0; e < 4; e++) { const g = b[e], h = b[(e + 1) % 4], l = 2 * r, n = [(h[1] - g[1]) / l * 0.95, -(h[0] - g[0]) / l * 0.95, 0.3], tip = [m[0], m[1], z, 7.5, 0, 9]; quad(id, CROWN, n, [...h, z, 1.3, 0, 9], [...g, z, 1.3, 0, 9], tip, tip); }
        }
      });
    });
    const n = nor.length, buf = new ArrayBuffer(n * F * 4), f = new Float32Array(buf), b = new Int8Array(buf);
    for (let i = 0; i < n; i++) { for (let j = 0; j < 8; j++) f[i * F + j] = v[i * 8 + j]; for (let j = 0; j < 3; j++) b[(i * F + 8) * 4 + j] = nor[i][j] * 127; }
    return { f, idx: new Uint32Array(idx) };
  }
  function drop(gl) { if (own && own.gl === gl) { gl.deleteBuffer(own.vb); gl.deleteBuffer(own.ib); gl.deleteVertexArray(own.vao); } own = null; wrote = ''; slots = null; }
  function build(gl) {
    drop(gl);
    const m = mesh(), st = F * 4, vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vb = LT.gpu.buffer(gl.ARRAY_BUFFER, m.f);
    [[0, 4, gl.FLOAT, false, 0], [1, 4, gl.FLOAT, false, 16], [2, 3, gl.BYTE, true, 32]].forEach(([i, n, type, norm, at]) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, type, norm, st, at); });
    const ib = LT.gpu.buffer(gl.ELEMENT_ARRAY_BUFFER, m.idx);
    gl.bindVertexArray(null);
    own = { gl, vao, vb, ib, n: m.idx.length, ver: M.tower.ver };
  }
  // the numbers of a house (engine.js ROW)
  function dress(H, i, t, E, ours) {
    const id = t.f && facesOn() && E.slots.has(t.f) ? t.f : '', s = id ? E.slots.get(id) : 0, seed = Math.trunc(Math.abs(t.x * 7 + t.y * 13)), r = id ? FA.roofOf(id) : { col: '#e2b18c' }, roof = lin(r.col), w = id ? [1, 1, 1] : lin('#f0d9b4'), mark = lin(t.mine ? M.tower.gold : '#e8d9c0');
    H[i + 1] = 1; H[i + 2] = seed % 997; H[i + 3] = t.mine ? 3 : 2;
    H.set([...w, t.mine ? 0.85 : 0.5], i + 4); H.set([...roof, 2], i + 8);
    H.set(id ? [ours + s, LT.face.WALLS, s, 1] : [seed % LT.face.WALLS, LT.face.WALLS, 0, 0], i + 12); H.set([...mark, 1], i + 16);
  }
  LT.tower = {
    room(n) { first = n; wrote = ''; return MOST; },
    faces: () => (facesOn() ? list().map((t) => t.f).filter((id) => id && FA.info(id)) : []),
    read(E, ours, now) {
      const l = list();
      if (!l.length && !own) return 0;
      let news = 0;
      if (!own || own.gl !== E.gl || own.ver !== M.tower.ver) { build(E.gl); wrote = ''; news = 1; }
      const key = M.tower.ver + ' ' + E.slots.size;
      if (wrote !== key || slots !== E.slots) { l.forEach((t, k) => dress(E.house, (first + k) * ROW, t, E, ours)); wrote = key; slots = E.slots; news = 1; }
      l.forEach((t, k) => {
        const i = (first + k) * ROW, was = Number(M.sv.tw) || 0;
        let h = t.h;
        if (t.mine && t.m > was) {     // a new record: it goes up before your eyes, once
          if (!start) start = now + 700;
          const u = Math.max(0, Math.min(1, (now - start) / GROW)), from = Math.min(t.h * 0.9, was);
          h = Math.max(0.2, from + (t.h - from) * (1 - Math.pow(1 - u, 3)));
          if (u >= 1) { M.sv.tw = t.m; start = 0; M.saveSoon(); } else news = 2;
        }
        if (Math.abs(E.house[i] - h) > 0.004) { E.house[i] = h; news = Math.max(news, 1); }
      });
      return news;
    },
    draw(E, count) {
      if (!own || own.gl !== E.gl || !own.n) return;
      const gl = E.gl;
      gl.bindVertexArray(own.vao); gl.drawElements(gl.TRIANGLES, own.n, gl.UNSIGNED_INT, 0); count(own.n / 3);
    },
    drop
  };
})();
