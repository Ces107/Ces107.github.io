// Teselo 1.9.0 «Ciudad»: which blocks touch across a street, the lights on the streets between mine, and the block under the
// finger, its houses included. These three were the parts of the 3D map of 1.5.0 that the flat map still used:
// M.net = { near(k), pick(X, Y) }.
(function () {
  'use strict';
  const M = window.M;
  if (!M) return;
  M.loaded.push('net');

  // two blocks touch when their boxes face each other over at most GAP metres, side by side for at least SIDE metres
  const GAP = 46, SIDE = 8;
  let of = null, pairs = [];
  function pairOf(a, b) {
    const gx = Math.max(a.x0, b.x0) - Math.min(a.x1, b.x1), oy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
    const gy = Math.max(a.y0, b.y0) - Math.min(a.y1, b.y1), ox = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
    if (gx > -12 && gx <= GAP && oy >= SIDE && gx >= gy) {
      return { a, b, up: true, c: (Math.min(a.x1, b.x1) + Math.max(a.x0, b.x0)) / 2, s0: Math.max(a.y0, b.y0), s1: Math.min(a.y1, b.y1), w: Math.max(4, gx) };
    }
    if (gy > -12 && gy <= GAP && ox >= SIDE) {
      return { a, b, up: false, c: (Math.min(a.y1, b.y1) + Math.max(a.y0, b.y0)) / 2, s0: Math.max(a.x0, b.x0), s1: Math.min(a.x1, b.x1), w: Math.max(4, gy) };
    }
    return null;
  }
  function touching() {
    if (of === M.C) return pairs;
    of = M.C; pairs = [];
    const l = M.play;
    for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) { const p = pairOf(l[i], l[j]); if (p) pairs.push(p); }
    return pairs;
  }
  const mine = (k) => { const s = M.styleOf(k); return s ? !!s.mine : !!M.own(k); };   // as the map shows it (the server's map too)

  // ---------------- the lights on the streets between two blocks of mine, under the houses ----------------
  // along the street between them, and the bridge across it at the middle
  function stroke(p, g) {
    const m = (p.s0 + p.s1) / 2, h = p.w / 2 + 2, pad = Math.min(6, (p.s1 - p.s0) / 4);
    const to = (f, u, v) => { const q = p.up ? M.P(u, v, 0) : M.P(v, u, 0); g[f](q[0], q[1]); };
    to('moveTo', p.c, p.s0 + pad); to('lineTo', p.c, p.s1 - pad);
    to('moveTo', p.c - h, m); to('lineTo', p.c + h, m);
  }
  function lights(g) {
    if (!M.C || Math.sin(M.cam.t || 0) < 0.3) return false;
    const l = touching().filter((p) => mine(p.a) && mine(p.b));
    if (!l.length) return false;
    g.save();
    g.lineCap = 'round';
    for (const [alpha, col, wide] of [[0.28, '#7dffd8', Math.max(5, 5 * M.cam.z)], [0.95, '#e9fff7', Math.max(1.2, 0.9 * M.cam.z)]]) {
      g.globalAlpha = alpha; g.strokeStyle = col; g.lineWidth = wide;
      g.beginPath();
      for (const p of l) stroke(p, g);
      g.stroke();
    }
    g.restore();
    return false;
  }

  // ---------------- the finger: the frontmost house under it, then the block it belongs to ----------------
  const crosses = (a, b, X, Y) => (a[1] > Y) !== (b[1] > Y) && X < (b[0] - a[0]) * (Y - a[1]) / (b[1] - a[1]) + a[0];
  function within(l, X, Y) {
    let on = false;
    l.forEach((a, i) => { if (crosses(a, l[(i + 1) % l.length], X, Y)) on = !on; });
    return on;
  }
  function hit(b, h, X, Y) {
    const low = b.p.map((q) => M.P(q[0], q[1], 0)), top = b.p.map((q) => M.P(q[0], q[1], h));
    if (within(top, X, Y)) return true;
    return low.some((a, i) => { const j = (i + 1) % low.length; return within([a, low[j], top[j], top[i]], X, Y); });
  }
  // the playable block whose house is there; undefined = no house: the ground decides
  function pick(X, Y) {
    if (!M.C || !M.order) return undefined;
    const s = Math.sin(M.cam.r), c = Math.cos(M.cam.r);
    let best = null, front = -Infinity;
    for (const b of M.order) {
      const d = b.m[0] * s + b.m[1] * c;
      if (d <= front || !b.p || b.p.length < 3 || !(b.h > 0)) continue;
      const q = M.P(b.m[0], b.m[1], 0), st = M.styleOf(b.k);
      if (Math.abs(q[0] - X) > 260 || Math.abs(q[1] - Y) > 320) continue;
      if (hit(b, b.h * (st && typeof st.h === 'number' ? st.h : 0.22), X, Y)) { best = b; front = d; }
    }
    return best && best.k.pc ? best.k : undefined;
  }

  M.net = {
    near: (k) => touching().filter((p) => p.a === k || p.b === k).map((p) => (p.a === k ? p.b : p.a)),   // the blocks that touch k
    pick,
  };
  M.on('boot', () => { M.layers.under.push(lights); });
})();
