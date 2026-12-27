// 1.5.1 nightly: draws any rule set. Tiles keep their id from the engine, so every change between two boards is one move,
// one birth or one end, whatever the rules are.
(function (root) {
  'use strict';
  const E = root.NightlyEngine, STONE = E.STONE, PI2 = Math.PI * 2;
  function round(c, x, y, w, h, r) { if (c.roundRect) { c.roundRect(x, y, w, h, r); } else { c.rect(x, y, w, h); } }   // a WebView before Chrome 99 has square corners
  // colour and shape always go together (colour-blind players); order games also carry their number as dots
  const PALETTES = [
    ['#ff6b5e', '#ffc83d', '#3fc1b0', '#5a8dff', '#c77bff', '#ff9ec4', '#8fd14f', '#f58b2e', '#f4f0e6'],
    ['#ffd166', '#ef5b7a', '#26c6da', '#9ccc65', '#8c7bff', '#ff9a4d', '#f3b6d8', '#4f86f7', '#f4f0e6'],
    ['#7be0ad', '#ff7f50', '#ffe156', '#b28dff', '#4db5ff', '#ff6fa5', '#d7e36b', '#3aa99f', '#f4f0e6'],
    ['#4fc3f7', '#ffb74d', '#f06292', '#aed581', '#fff176', '#9575cd', '#4db6ac', '#ff8a65', '#f4f0e6'],
  ];
  const poly = (k, turn) => (c, r) => { for (let i = 0; i < k; i++) { const a = PI2 * i / k + turn; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); } };
  const SHAPES = [
    (c, r) => c.arc(0, 0, r * 0.82, 0, PI2),
    poly(3, -Math.PI / 2),
    (c, r) => c.rect(-r * 0.72, -r * 0.72, r * 1.44, r * 1.44),
    poly(4, 0),
    (c, r) => { for (let i = 0; i < 10; i++) { const a = PI2 * i / 10 - Math.PI / 2, q = i % 2 ? r * 0.5 : r; c.lineTo(Math.cos(a) * q, Math.sin(a) * q); } },
    poly(6, 0),
    (c, r) => { c.arc(0, 0, r * 0.88, 0.25, Math.PI - 0.25); },
    (c, r) => { const w = r * 0.32; for (const [x, y] of [[-w, -r], [w, -r], [w, -w], [r, -w], [r, w], [w, w], [w, r], [-w, r], [-w, w], [-r, w], [-r, -w], [-w, -w]]) { c.lineTo(x, y); } },
    (c, r) => c.ellipse(0, 0, r, r * 0.55, 0, 0, PI2),
  ];
  const DOTS = [[], [[0, 0]], [[-1, -1], [1, 1]], [[-1, -1], [0, 0], [1, 1]], [[-1, -1], [1, -1], [-1, 1], [1, 1]], [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]],
    [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]], [[-1, -1], [1, -1], [-1, 0], [0, 0], [1, 0], [-1, 1], [1, 1]], [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]], [[-1, -1], [0, -1], [1, -1], [-1, 0], [0, 0], [1, 0], [-1, 1], [0, 1], [1, 1]]];
  const ordered = (G) => G.m === 'run3' || G.e === 'up' || G.v === 'paint';

  function sprite(G, v, size, pal) {
    const c = document.createElement('canvas'), x = c.getContext('2d'), r = size / 2;
    c.width = c.height = Math.ceil(size);
    const col = v === STONE ? '#8b95a3' : pal[(v - 1) % pal.length];
    root.LabKit.paint(x, size, col);   // the game's own block, its mark on it
    x.translate(r, r * 0.97); x.fillStyle = v === STONE ? 'rgba(20,39,47,.55)' : 'rgba(20,39,47,.78)'; x.beginPath();
    if (v === STONE) { for (const [a, b, d] of [[-0.2, -0.16, 0.13], [0.2, 0.02, 0.1], [-0.06, 0.24, 0.08]]) { x.moveTo(a * size + d * size, b * size); x.arc(a * size, b * size, d * size, 0, PI2); } } else if (ordered(G)) {
      for (const [a, b] of DOTS[v]) { x.moveTo(a * size * 0.21 + size * 0.085, b * size * 0.21); x.arc(a * size * 0.21, b * size * 0.21, size * 0.085, 0, PI2); }
    } else { SHAPES[(v - 1) % SHAPES.length](x, size * 0.25); }
    x.closePath(); x.fill();
    return c;
  }
  function skin(G, seed, size) {
    const pal = PALETTES[Math.abs(seed) % PALETTES.length], map = {};
    return (v) => { if (!map[v]) { map[v] = sprite(G, v, size, pal); } return map[v]; };
  }
  const colourOf = (seed, v) => PALETTES[Math.abs(seed) % PALETTES.length][(v - 1) % 9];

  // ---- the board ----
  const MS = { hand: 150, fall: 180, new: 190, hit: 260, rock: 220 };
  const ease = (t) => 1 - (1 - t) * (1 - t), mix = (a, b, t) => a + (b - a) * t;
  class Board {
    constructor(cv, G, seed, box) {
      const n = G.n, push = G.v === 'push', dpr = Math.min(2, root.devicePixelRatio || 1);
      this.G = G; this.cv = cv; this.c = cv.getContext('2d'); this.cell = Math.floor(Math.min(push ? box / (n + 1.24) : (box - 32) / n, 74)); this.rim = push ? Math.round(this.cell * 0.62) : 16;   // the arrows of «push» stand on the wood
      this.size = this.cell * n + this.rim * 2; this.dpr = dpr; this.seed = seed;
      cv.width = cv.height = this.size * dpr; cv.style.width = cv.style.height = this.size + 'px';
      this.tile = skin(G, seed, this.cell * dpr); this.queue = []; this.now = null; this.prev = null; this.t0 = 0; this.pops = []; this.marks = []; this.ghost = []; this.hand = null; this.raf = 0;
      this.view = {}; this.floor = G.g;
    }
    xy(i) { return [this.rim + (i % this.G.n) * this.cell, this.rim + Math.trunc(i / this.G.n) * this.cell]; }
    show(state, view) { this.now = this.prev = [...state.b]; this.queue = []; this.pops = []; this.floor = state.g; this.view = view || {}; this.kick(); }
    run(frames, done) { for (const f of frames) { this.queue.push(f); } this.done = done; if (!this.cur) { this.nextFrame(performance.now()); } this.kick(); }
    rush() { while (this.cur || this.queue.length) { this.nextFrame(performance.now()); } this.pops = []; this.kick(); }
    nextFrame(t) {
      if (this.cur) { this.now = this.cur.b; }
      this.prev = this.now; this.cur = this.queue.shift() || null; this.t0 = t;
      if (!this.cur) { const f = this.done; this.done = null; if (f) { f(); } return; }
      this.was = new Map();
      for (let i = 0; i < this.prev.length; i++) { if (this.prev[i] & 15) { this.was.set(this.prev[i] >> 4, i); } }
      this.isIn = new Set();
      for (const x of this.cur.b) { if (x & 15) { this.isIn.add(x >> 4); } }
      if (this.cur.g !== undefined) { this.floor = this.cur.g; }
      for (const h of this.cur.hits) { this.addPop(h, t); }
      if (this.onframe) { this.onframe(this.cur); }
    }
    addPop(h, t) {
      let x = 0, y = 0;
      for (const i of h.cells) { const p = this.xy(i); x += p[0]; y += p[1]; }
      this.pops.push({ x: x / h.cells.length + this.cell / 2, y: y / h.cells.length + this.cell / 2, pts: h.pts, chain: h.chain, t });
      if (this.pops.length > 6) { this.pops.shift(); }
    }
    stop() { cancelAnimationFrame(this.raf); this.raf = -1; this.done = this.onframe = null; }   // another board takes the canvas
    kick() { if (!this.raf) { this.raf = requestAnimationFrame((t) => { this.raf = 0; this.draw(t); }); } }
    put(v, x, y, s, a) {
      const c = this.c, z = this.cell * s;
      c.globalAlpha = a; c.drawImage(this.tile(v), x + (this.cell - z) / 2, y + (this.cell - z) / 2, z, z);
      if (v === this.view.gold) { this.ring(x, y, s); }
      c.globalAlpha = 1;
    }
    ring(x, y, s) { const c = this.c, z = this.cell * 0.92 * s; c.strokeStyle = '#fffbe0'; c.lineWidth = this.cell * 0.07; c.beginPath(); round(c, x + (this.cell - z) / 2, y + (this.cell - z) / 2, z, z, this.cell * 0.22); c.stroke(); }
    draw(t) {
      const c = this.c, k = this.cell, n = this.G.n;
      c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); c.clearRect(0, 0, this.size, this.size);
      this.ground(c, k, n);
      if (this.cur) {
        const speed = 1 + Math.min(2, this.queue.length / 8), u = Math.max(0, Math.min(1, (t - this.t0) * speed / (MS[this.cur.why] || 180)));
        c.save(); c.beginPath(); c.rect(this.rim, this.rim, k * n, k * n); c.clip();
        this.tween(u);
        c.restore();
        if (u >= 1) { this.nextFrame(t); }
      } else { for (let i = 0; i < this.now.length; i++) { const v = this.now[i] & 15; if (v) { const p = this.xy(i); this.put(v, p[0], p[1], 1, 1); } } }
      this.over(c, k, t);
      if (this.cur || this.pops.length || this.hand) { this.kick(); }
    }
    ground(c, k, n) {
      const r = this.rim, w = k * n;
      root.LabKit.frame(c, r, r, w, w, r - 5);
      for (let i = 0; i < n * n; i++) { const p = this.xy(i); root.LabKit.well(c, p[0], p[1], k); }
      if (this.floor >= 0) {   // the side things fall to
        const f = this.floor;
        const dx = E.DX[f], dy = E.DY[f], m = r + w / 2, far = w / 2 + 6;   // three gold arrows painted on that side of the frame
        c.fillStyle = '#ffd23f'; c.strokeStyle = '#6d4420'; c.lineWidth = 2; c.lineJoin = 'round';
        for (const a of [-1, 0, 1]) {
          const x = m + dx * far + Math.abs(dy) * a * w / 3, y = m + dy * far + Math.abs(dx) * a * w / 3;
          c.beginPath(); c.moveTo(x + dx * 5, y + dy * 5); c.lineTo(x - dx * 4 + dy * 8, y - dy * 4 + dx * 8); c.lineTo(x - dx * 4 - dy * 8, y - dy * 4 - dx * 8); c.closePath(); c.stroke(); c.fill();
        }
      }
      if (this.G.w.includes('mirror')) { c.fillStyle = 'rgba(255,255,255,.35)'; for (let y = 0; y < w; y += 12) { c.fillRect(r + w / 2 - 1, r + y, 2, 6); } }
      if (this.G.v === 'push') { this.arrows(c, k, n); }
    }
    arrows(c, k, n) {
      const r = this.rim, w = k * n;
      c.fillStyle = 'rgba(255,247,232,.8)';
      for (let a = 0; a < n; a++) {
        const m = r + (a + 0.5) * k;
        for (const [x, y, d] of [[r * 0.45, m, 0], [m, r * 0.45, 1], [r * 1.55 + w, m, 2], [m, r * 1.55 + w, 3]]) {
          c.save(); c.translate(x, y); c.rotate(d * Math.PI / 2); c.beginPath(); c.moveTo(-r * 0.16, -k * 0.17); c.lineTo(r * 0.26, 0); c.lineTo(-r * 0.16, k * 0.17); c.closePath(); c.fill(); c.restore();
        }
      }
    }
    tween(u) {
      const why = this.cur.why, b = this.cur.b, e = ease(u);
      for (const [i, x] of b.entries()) {
        const v = x & 15;
        if (!v) { continue; }
        const from = this.was.get(x >> 4), p = this.xy(i);
        if (from === undefined) { this.born(v, i, p, e, why); continue; }
        const q = this.xy(from), far = why === 'hand' && this.G.v === 'slide' && Math.abs(q[0] - p[0]) + Math.abs(q[1] - p[1]) > this.cell * 1.5;
        if (far) { this.wrap(v, q, p, e); continue; }
        const changed = (this.prev[from] & 15) !== v, bump = changed ? 1 + 0.18 * Math.sin(u * Math.PI) : 1;
        this.put(changed && u < 0.4 ? this.prev[from] & 15 : v, mix(q[0], p[0], e), mix(q[1], p[1], e), bump, 1);
      }
      this.leaving(u);
    }
    wrap(v, q, p, e) {   // round the edge: leaves on one side, enters on the other
      const sx = Math.sign(q[0] - p[0]) * this.cell, sy = Math.sign(q[1] - p[1]) * this.cell;
      this.put(v, q[0] + sx * e, q[1] + sy * e, 1, 1); this.put(v, p[0] - sx * (1 - e), p[1] - sy * (1 - e), 1, 1);
    }
    leaving(u) {   // the tiles that end here swell a little and fade
      for (const [i, x] of this.prev.entries()) {
        const v = x & 15;
        if (!v || this.isIn.has(x >> 4)) { continue; }
        const p = this.xy(i);
        this.put(v, p[0], p[1], u < 0.3 ? 1 + u * 0.5 : Math.max(0.05, 1.15 * (1 - u) / 0.7), Math.min(1, 2 * (1 - u)));
      }
    }
    born(v, i, p, e, why) {
      const f = this.floor, side = why === 'new' && this.G.f === 'full' && f >= 0;
      if (side) { const d = (1 - e) * this.cell * 2.2; this.put(v, p[0] - E.DX[f] * d, p[1] - E.DY[f] * d, 1, 1); } else { this.put(v, p[0], p[1], 0.3 + 0.7 * e, e); }
    }
    over(c, k, t) {
      const box = (i, col, w) => { const p = this.xy(i); c.strokeStyle = col; c.lineWidth = w; c.beginPath(); round(c, p[0] + 2, p[1] + 2, k - 4, k - 4, k * 0.22); c.stroke(); };
      for (const i of this.ghost) { c.setLineDash([4, 5]); box(i, 'rgba(255,255,255,.75)', 2); c.setLineDash([]); }
      for (const i of this.marks) { box(i, '#fff', 3.5); }
      c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
      this.pops = this.pops.filter((p) => t - p.t < 850);
      for (const p of this.pops) {
        const u = Math.max(0, (t - p.t) / 850), z = Math.min(40, 20 + Math.sqrt(p.pts) * 1.3);
        c.globalAlpha = Math.min(1, 3 * (1 - u)); c.font = '600 ' + Math.round(z) + 'px "GK Fredoka", system-ui, sans-serif';
        c.lineWidth = 6; c.strokeStyle = '#17333e'; c.fillStyle = p.chain > 1 ? '#ffc94d' : '#fff';
        c.strokeText('+' + p.pts, p.x, p.y - u * 26); c.fillText('+' + p.pts, p.x, p.y - u * 26); c.globalAlpha = 1;
      }
      if (this.hand) { this.finger(c, k, t); }
    }
    finger(c, k, t) {   // {from: [x, y], to: [x, y]}: a hand that presses and, for a drag, travels
      const h = this.hand, u = ((t - h.t) % 1300) / 1300, go = Math.max(0, Math.min(1, (u - 0.25) / 0.4)), press = u > 0.15 && u < 0.72 ? 1 : 0;
      const x = mix(h.from[0], h.to[0], ease(go)), y = mix(h.from[1], h.to[1], ease(go)), r = k * (press ? 0.92 : 1) / 46;
      c.globalAlpha = u > 0.85 ? (1 - u) / 0.15 : 1;
      c.save(); c.translate(x, y); c.scale(x + k > this.rim + k * this.G.n ? -1 : 1, 1); c.rotate(y + k * 1.2 > this.rim + k * this.G.n ? -1.3 : -0.35); c.scale(r, r);   // the tip of the finger is at 0, 0
      c.beginPath(); c.moveTo(-7, 3); c.arc(0, 3, 7, Math.PI, 0); c.lineTo(7, 20); c.quadraticCurveTo(14, 16, 17, 22); c.quadraticCurveTo(24, 19, 26, 26); c.quadraticCurveTo(33, 25, 33, 33); c.lineTo(32, 46); c.quadraticCurveTo(30, 60, 18, 60);
      c.lineTo(6, 60); c.quadraticCurveTo(-3, 59, -8, 49); c.lineTo(-17, 37); c.quadraticCurveTo(-19, 28, -11, 29); c.lineTo(-7, 33); c.closePath();
      c.lineJoin = 'round'; c.strokeStyle = '#4a2c17'; c.lineWidth = 5; c.stroke(); c.fillStyle = '#fff3dc'; c.fill();
      c.lineWidth = 2; c.strokeStyle = '#d9b98c'; c.beginPath(); c.moveTo(7, 22); c.lineTo(7, 33); c.moveTo(17, 24); c.lineTo(17, 34); c.moveTo(26, 28); c.lineTo(26, 36); c.stroke(); c.restore(); c.globalAlpha = 1;
    }
  }

  // ---- the little pictures of the rules ----
  function arrow(c, x1, y1, x2, y2) {
    const a = Math.atan2(y2 - y1, x2 - x1);
    c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.moveTo(x2 - 6 * Math.cos(a - 0.6), y2 - 6 * Math.sin(a - 0.6)); c.lineTo(x2, y2); c.lineTo(x2 - 6 * Math.cos(a + 0.6), y2 - 6 * Math.sin(a + 0.6)); c.stroke();
  }
  const HANDPIC = {
    pop(p) { p.t(1, 18, 20); p.t(1, 33, 20); p.t(1, 18, 35); p.dot(26, 28); },
    pick(p) { p.t(1, 28, 34, 0.45); p.t(1, 28, 22); p.dot(28, 24); },
    swap(p) { p.t(1, 16, 28); p.t(2, 40, 28); p.a(20, 14, 37, 14); p.a(37, 43, 20, 43); },
    slide(p) { p.t(1, 13, 28); p.t(2, 28, 28); p.t(3, 43, 28); p.a(14, 45, 42, 45); },
    turn(p) { p.t(1, 20, 20); p.t(2, 36, 20); p.t(2, 20, 36); p.t(3, 36, 36); p.arc(); },
    paint(p, G) { for (const [x, y] of G.c === 'ex' ? [[14, 14], [42, 14], [28, 28], [14, 42], [42, 42]] : [[28, 13], [13, 28], [43, 28], [28, 43]]) { p.t(1, x, y); } if (G.c === 'plus') { p.t(1, 28, 28); } p.dot(28, 28); },
    drop(p) { p.hole(28, 38); p.t(1, 28, 16); p.a(28, 25, 28, 34); },
    push(p) { p.t(1, 11, 28); p.t(2, 33, 28); p.t(3, 47, 28); p.a(12, 44, 32, 44); },
    skate(p) { p.t(1, 13, 28); p.t(15, 46, 28); p.a(22, 28, 36, 28); },
  };
  const GOAL = { line3: [[13, 28], [28, 28], [43, 28]], line4: [[8, 28], [21, 28], [35, 28], [48, 28]], square: [[20, 20], [36, 20], [20, 36], [36, 36]], group4: [[13, 20], [28, 20], [28, 35], [43, 35]], group5: [[13, 20], [28, 20], [28, 35], [43, 35], [43, 20]],
    group6: [[13, 13], [28, 13], [28, 28], [43, 28], [43, 43], [28, 43]], diag3: [[13, 13], [28, 28], [43, 43]], tap: [[13, 20], [28, 20], [28, 35], [43, 35], [43, 20], [13, 35]] };
  const EXTRA = {
    up(p) { p.t(1, 10, 16); p.t(1, 10, 28); p.t(1, 10, 40); p.a(19, 28, 28, 28); p.t(2, 41, 28); },
    blast(p) { p.t(1, 28, 28); for (const [x, y] of [[28, 10], [46, 28], [28, 46], [10, 28]]) { p.t(2, x, y, 0.4); } },
    stone(p) { p.t(1, 12, 28); p.a(21, 28, 32, 28); p.t(15, 43, 28); },
    tint(p) { p.t(1, 28, 28); for (const [x, y] of [[28, 11], [45, 28], [28, 45], [11, 28]]) { p.t(1, x, y, 0.65); } },
    gold(p, G, gold) { p.t(gold || 1, 28, 21); p.txt('×3', 28, 44); }, streak(p) { p.txt('×2', 13, 38); p.txt('×3', 27, 29); p.txt('×4', 42, 18); },
    spin(p) { p.sq(); p.arc(); }, mirror(p) { p.t(1, 13, 28); p.t(1, 43, 28); p.bar(); },
    echo(p) { p.t(1, 18, 22, 0.4); p.t(1, 36, 34); p.a(24, 46, 10, 40); }, rocks(p) { p.t(15, 28, 36); p.txt('3', 28, 14); },
  };
  function picture(cv, G, seed, what, gold) {
    const k = 2, c = cv.getContext('2d'), tile = skin(G, seed, 34);
    cv.width = cv.height = 56 * k; c.scale(k, k); c.strokeStyle = c.fillStyle = '#fff7e8'; c.lineWidth = 2.6; c.lineCap = c.lineJoin = 'round'; c.textAlign = 'center'; c.textBaseline = 'middle';
    const p = {
      t(v, x, y, a) { c.globalAlpha = a || 1; c.drawImage(tile(v), x - 8, y - 8, 16, 16); c.globalAlpha = 1; }, a: (x1, y1, x2, y2) => arrow(c, x1, y1, x2, y2),
      dot(x, y) { c.fillStyle = 'rgba(255,255,255,.85)'; c.strokeStyle = '#17333e'; c.beginPath(); c.arc(x, y, 6.5, 0, PI2); c.fill(); c.stroke(); c.strokeStyle = c.fillStyle = '#fff7e8'; },
      arc() { c.beginPath(); c.arc(28, 28, 22, -2.2, 0.2); c.stroke(); arrow(c, 49.5, 27, 49, 33); }, hole(x, y) { c.setLineDash([3, 4]); c.strokeRect(x - 8, y - 6, 16, 16); c.setLineDash([]); },
      txt(s, x, y) { c.font = '600 17px "GK Fredoka", system-ui, sans-serif'; c.fillText(s, x, y); }, bar() { c.setLineDash([4, 5]); c.beginPath(); c.moveTo(28, 10); c.lineTo(28, 46); c.stroke(); c.setLineDash([]); },
      sq() { c.strokeRect(17, 17, 22, 22); c.fillStyle = '#ffc94d'; c.fillRect(16, 38, 24, 4); c.fillStyle = '#fff7e8'; },
    };
    if (what === 'v') { HANDPIC[G.v](p, G); } else if (what !== 'm') { EXTRA[what](p, G, gold); } else if (G.m === 'run3') { [1, 2, 3].forEach((v, i) => p.t(v, 13 + i * 15, 28)); } else { for (const [x, y] of GOAL[G.m]) { p.t(1, x, y); } }
  }
  root.NightlyDraw = { Board, picture, skin, colourOf };
})(window);
