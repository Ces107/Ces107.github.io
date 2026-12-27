// Tu rastro: how the tile looks. Only reads the world, never writes to it.
// Three layers: the bare tile (made once), the settled ink (mended only where it changed) and, each frame, what lives: marks, tint, flame, drop.
(function (root) {
  'use strict';
  // The ground is white glaze, not terracotta. In daylight blue on terracotta is about 2 to 1 and gold on it 1.4 to 1, so the floor would vanish;
  // on glaze they are about 7 to 1 and 2.7 to 1, wall strong and floor weak. Terracotta stays as the clay rim and in the marks, where the glaze is missing.
  const GLAZE = '#f6f3ea', CLAY_DARK = '#8f4a2e', GOLD = ['#c0862a', '#c58a2b', '#c98f33'];
  const DEEP = '#133874', COBALT = ['#1a4a97', '#1c4c9b', '#1d4fa0', '#2053a5', '#2458aa'], CHARCOAL = '#38332f';
  const GW = 180, GH = 320, U = 64, RIM = 4, FADE = 320, GRAINS = 220, HOLD = 1000, NOISE = 4096, TAU = Math.PI * 2;

  function hash(a, b) {
    let h = Math.imul(a + 0x9e37, 0x85ebca6b) ^ Math.imul(b + 0x7f4a, 0xc2b2ae35);
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h ^= h >>> 12; h = Math.imul(h, 0x297a2d39);
    return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
  }
  function dice(seed) {
    let s = seed >>> 0;
    return () => { s = (s + 0x6d2b79f5) >>> 0; let r = Math.imul(s ^ (s >>> 15), 1 | s); r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r; return ((r ^ (r >>> 14)) >>> 0) / 4294967296; };
  }
  // the hand: width and tone wander slowly along the line, always the same for the same node
  const WIDTH = new Float32Array(NOISE), TONE = new Uint8Array(NOISE);
  function wander(i, span, seed) {
    const a = Math.floor(i / span), f = i / span - a, s = f * f * (3 - 2 * f), last = NOISE / span;
    return hash(a, seed) * (1 - s) + hash((a + 1) % last, seed) * s;
  }
  for (let i = 0; i < NOISE; i++) { WIDTH[i] = 0.9 + 0.2 * wander(i, 16, 1); TONE[i] = Math.min(4, Math.floor(wander(i, 32, 2) * 5)); }

  const sheet = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  const clamp = (v) => Math.max(0, Math.min(1, v));
  const pixels = (g) => g.setTransform(1, 0, 0, 1, 0, 0);
  let moving = false;   // something was still on its way to its place in the picture just drawn
  const ease = (v, to, dt, tau) => {
    const r = v + (to - v) * (1 - Math.exp(-dt / tau));
    if (Math.abs(to - r) < 0.004) { return to; }
    moving = true; return r;
  };

  let grain = null;
  function clayGrain() {   // one small square of fired clay, light and dark crumbs
    if (grain) { return grain; }
    grain = sheet(128, 128);
    const g = grain.getContext('2d'), im = g.createImageData(128, 128), r = dice(7);
    for (let i = 0; i < im.data.length; i += 4) {
      const v = r(), light = v > 0.5;
      im.data[i] = light ? 255 : 60; im.data[i + 1] = light ? 214 : 24; im.data[i + 2] = light ? 180 : 10;
      im.data[i + 3] = Math.pow(Math.abs(v - 0.5) * 2, 3) * 46;
    }
    g.putImageData(im, 0, 0);
    return grain;
  }

  // ---- the bare tile. geo = {k: pixels per cell, ox, oy: where cell 0,0 falls, w, h}
  const bulge = (i) => 1.5 + 0.7 * hash(i, 5);
  function edge(c) {   // the glaze ends by hand, always a little outside the world
    const n = 40;
    c.beginPath();
    c.moveTo(3, -bulge(0));
    for (let i = 1; i < n; i++) { c.lineTo(3 + (GW - 6) * i / n, -bulge(i)); }
    c.quadraticCurveTo(GW + 1.8, -1.8, GW + 1.8, 3);
    for (let i = 1; i < n; i++) { c.lineTo(GW + bulge(i + 50), 3 + (GH - 6) * i / n); }
    c.quadraticCurveTo(GW + 1.8, GH + 1.8, GW - 3, GH + 1.8);
    for (let i = 1; i < n; i++) { c.lineTo(GW - 3 - (GW - 6) * i / n, GH + bulge(i + 100)); }
    c.quadraticCurveTo(-1.8, GH + 1.8, -1.8, GH - 3);
    for (let i = 1; i < n; i++) { c.lineTo(-bulge(i + 150), GH - 3 - (GH - 6) * i / n); }
    c.quadraticCurveTo(-1.8, -1.8, 3, -bulge(0));
    c.closePath();
  }
  function bare(c, geo) {
    c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1;
    c.fillStyle = '#b8864c'; c.fillRect(0, 0, geo.w, geo.h);   // the wood of the game's frame
    const crumbs = c.createPattern(clayGrain(), 'repeat');
    c.fillStyle = crumbs; c.fillRect(0, 0, geo.w, geo.h);
    c.setTransform(geo.k, 0, 0, geo.k, geo.ox, geo.oy);
    edge(c);
    c.lineJoin = 'round'; c.strokeStyle = '#80562f'; c.lineWidth = 1.1; c.stroke();
    c.fillStyle = GLAZE; c.fill();
    c.save(); c.clip();
    c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 0.22; c.fillStyle = crumbs; c.fillRect(0, 0, geo.w, geo.h);
    c.setTransform(geo.k, 0, 0, geo.k, geo.ox, geo.oy); c.globalAlpha = 0.16; c.fillStyle = CLAY_DARK;
    const r = dice(31);
    for (let i = 0; i < 70; i++) { const x = r() * GW, y = r() * GH; c.beginPath(); c.arc(x, y, 0.14 + 0.16 * r(), 0, TAU); c.fill(); }
    pattern(c);
    c.restore(); c.globalAlpha = 1;
  }
  // the old drawing of the tile, worn and very pale: a double border, a quarter of a flower in each corner and one whole in the middle. Never as strong as a wall
  function pattern(c) {
    c.globalAlpha = 0.2; c.strokeStyle = c.fillStyle = '#5b8fd0'; c.lineCap = 'round';
    c.lineWidth = 1.6; c.strokeRect(5, 5, GW - 10, GH - 10); c.lineWidth = 0.7; c.strokeRect(8.5, 8.5, GW - 17, GH - 17);
    const flower = (x, y, r) => {
      for (let i = 0; i < 8; i++) {
        c.save(); c.translate(x, y); c.rotate(i * Math.PI / 4);
        c.beginPath(); c.moveTo(0, r * 0.2); c.bezierCurveTo(r * 0.34, r * 0.45, r * 0.26, r * 0.8, 0, r); c.bezierCurveTo(-r * 0.26, r * 0.8, -r * 0.34, r * 0.45, 0, r * 0.2); if (i % 2) { c.stroke(); } else { c.fill(); }
        c.restore();
      }
      c.beginPath(); c.arc(x, y, r * 1.14, 0, TAU); c.stroke();
    };
    c.lineWidth = 1; flower(GW / 2, GH / 2, 46);
    for (const x of [8.5, GW - 8.5]) { for (const y of [8.5, GH - 8.5]) { c.save(); c.beginPath(); c.rect(8.5, 8.5, GW - 17, GH - 17); c.clip(); flower(x, y, 34); c.restore(); } }
    c.fillStyle = '#e0a63a'; c.beginPath(); c.arc(GW / 2, GH / 2, 6, 0, TAU); c.fill();
  }

  // ---- the ink. A node leans a little on its two neighbours, so 32 directions read as one curve
  function nx(W, i) { return i > 0 && i < W.count - 1 ? (W.px[i - 1] + 2 * W.px[i] + W.px[i + 1]) / 256 : W.px[i] / U; }
  function ny(W, i) { return i > 0 && i < W.count - 1 ? (W.py[i - 1] + 2 * W.py[i] + W.py[i + 1]) / 256 : W.py[i] / U; }
  // bounds in 1/64 cell of what is being mended; a node outside them cannot reach the mended area
  let bx0 = 0, by0 = 0, bx1 = 0, by1 = 0;
  const near = (W, i) => W.px[i] >= bx0 && W.px[i] <= bx1 && W.py[i] >= by0 && W.py[i] <= by1;
  function everywhere() { bx0 = by0 = -1e9; bx1 = by1 = 1e9; }

  function thread(c, W, from, to, dx, dy) {   // nodes from..to-1 as one path: one stroke, so see-through ink never doubles
    let pen = false;
    c.beginPath();
    for (let i = from; i < to; i++) {
      if (!near(W, i)) { pen = false; continue; }
      const x = nx(W, i) + dx, y = ny(W, i) + dy;
      if (pen) { c.lineTo(x, y); } else { c.moveTo(x, y); c.lineTo(x + 0.01, y); pen = true; }
    }
  }
  function brush(c, W, from, to, wide, thin, tones) {   // node by node, each with its own width and tone
    for (let i = from; i < to; i++) {
      if (!near(W, i)) { continue; }
      const n = i % NOISE, a = i > from ? i - 1 : i;
      c.strokeStyle = tones.length === 1 ? tones[0] : tones[TONE[n] % tones.length];
      c.lineWidth = wide * WIDTH[n] - thin;
      c.beginPath(); c.moveTo(nx(W, a), ny(W, a)); c.lineTo(nx(W, i) + 0.01, ny(W, i)); c.stroke();
    }
  }
  const EDGE = [DEEP];
  function ink(c, W) {
    const f = Math.min(W.flame, W.count), n = W.count;
    c.lineCap = 'round'; c.lineJoin = 'round'; c.globalAlpha = 1;
    // floor: flat and worn, no edge, no light on it
    brush(c, W, 0, f, 3.7, 0, GOLD);
    c.fillStyle = GLAZE; c.globalAlpha = 0.34;
    for (let i = 3; i < f; i += 5) {
      if (!near(W, i)) { continue; }
      c.beginPath(); c.arc(nx(W, i) + (hash(i, 8) - 0.5) * 2, ny(W, i) + (hash(i, 9) - 0.5) * 2, 0.16 + 0.2 * hash(i, 10), 0, TAU); c.fill();
    }
    c.globalAlpha = 1;
    // wall: it throws a shade, its colour gathers at the edges, and a thin light runs along its upper side
    c.strokeStyle = 'rgba(66,44,28,0.24)'; c.lineWidth = 4.2; thread(c, W, f, n, 0.55, 1.05); c.stroke();
    brush(c, W, f, n, 4.4, 0, EDGE);
    brush(c, W, f, n, 4.4, 1.2, COBALT);
    c.strokeStyle = 'rgba(200,220,250,0.62)'; c.lineWidth = 0.8; thread(c, W, f, n, -0.45, -0.65); c.stroke();
  }

  // ---- marks: a glazed button of clay to be reached (as wide as what counts as reached), a blue one with a gold heart once it is. level 0 = to do, 1 = filled
  function knob(c, x, y, r, dark, body, light) {
    c.fillStyle = 'rgba(66,44,28,0.26)'; c.beginPath(); c.arc(x + 0.5, y + 1.3, r, 0, TAU); c.fill();
    c.fillStyle = dark; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
    c.fillStyle = body; c.beginPath(); c.arc(x, y - 0.35, r * 0.83, 0, TAU); c.fill();
    c.fillStyle = light; c.beginPath(); c.ellipse(x - r * 0.25, y - r * 0.42, r * 0.36, r * 0.2, -0.5, 0, TAU); c.fill();
  }
  function mark(c, x, y, level, swell, ring) {
    if (level < 1) {
      c.globalAlpha = 1 - level; knob(c, x, y, 5.6, CLAY_DARK, '#d9774b', 'rgba(255,236,214,0.75)');
      c.fillStyle = GLAZE; c.beginPath(); c.arc(x, y, 1.7, 0, TAU); c.fill();
    }
    if (level > 0) {
      const r = 5.8 * swell * (0.35 + 0.65 * level);
      if (ring > 0) { c.globalAlpha = level * ring * 0.6; c.strokeStyle = '#e8a92e'; c.lineWidth = 1.1; c.beginPath(); c.arc(x, y, r + 2.4 * swell, 0, TAU); c.stroke(); }
      c.globalAlpha = level; knob(c, x, y, r, DEEP, COBALT[4], 'rgba(214,230,255,0.8)');
      c.fillStyle = '#ffc53a'; c.beginPath(); c.arc(x, y, r * 0.36, 0, TAU); c.fill();
    }
    c.globalAlpha = 1;
  }

  // ---- the drop: a bead heavy with ink. go = 0..1 how fast, turn = where to, dry = 0..1 once the flame has it
  function bead(c, x, y, size, turn, go, dry) {
    const r = 4.5 * size * (1 - 0.3 * dry), a = r * (1 + 0.24 * go), b = r * (1 - 0.13 * go);
    c.globalAlpha = 0.24; c.fillStyle = '#422c1c'; c.beginPath(); c.ellipse(x + 0.7, y + 1.2, a, b, turn, 0, TAU); c.fill();
    c.globalAlpha = 1; c.fillStyle = DEEP; c.beginPath(); c.ellipse(x, y, a, b, turn, 0, TAU); c.fill();
    c.fillStyle = COBALT[1]; c.beginPath(); c.ellipse(x - 0.15, y - 0.25, a * 0.78, b * 0.76, turn, 0, TAU); c.fill();
    if (dry > 0) { c.globalAlpha = dry; c.fillStyle = '#8a5a24'; c.beginPath(); c.ellipse(x, y, a + 0.05, b + 0.05, turn, 0, TAU); c.fill(); }
    c.globalAlpha = 0.85 * (1 - dry); c.fillStyle = '#eef3fb'; c.beginPath(); c.ellipse(x - r * 0.32, y - r * 0.4, r * 0.24, r * 0.15, -0.6, 0, TAU); c.fill();
    c.globalAlpha = 1;
  }

  // ---- the flame: three tongues, one inside the other, that never sway together
  function tongue(c, x, y, w, h, sway) {
    c.beginPath(); c.moveTo(x + sway, y - h);
    c.bezierCurveTo(x + sway * 0.4 + w * 0.35, y - h * 0.6, x + w, y - h * 0.35, x + w * 0.82, y);
    c.bezierCurveTo(x + w * 0.6, y + w * 0.75, x - w * 0.6, y + w * 0.75, x - w * 0.82, y);
    c.bezierCurveTo(x - w, y - h * 0.35, x + sway * 0.4 - w * 0.5, y - h * 0.5, x + sway, y - h);
    c.fill();
  }
  function fire(c, x, y, size, t) {
    const a = Math.sin(t * 0.0071) + 0.5 * Math.sin(t * 0.0173 + 1), b = Math.sin(t * 0.0097 + 2), h = size * (6.6 + 0.6 * b), w = size * 2.7;
    c.fillStyle = 'rgba(255,150,40,0.16)'; c.beginPath(); c.arc(x, y - h * 0.25, h * 1.15, 0, TAU); c.fill();
    c.fillStyle = 'rgba(255,170,60,0.22)'; c.beginPath(); c.arc(x, y - h * 0.25, h * 0.75, 0, TAU); c.fill();
    c.fillStyle = '#c4431c'; tongue(c, x, y, w, h, a * size * 0.8);
    c.fillStyle = '#eb8a26'; tongue(c, x, y + 0.2 * size, w * 0.68, h * (0.66 + 0.05 * a), b * size * 0.6);
    c.fillStyle = '#ffe3a1'; tongue(c, x, y + 0.4 * size, w * 0.36, h * (0.34 + 0.04 * b), a * size * 0.25);
  }

  // ---- the return: the drawing falls into grains, they walk by a rule that undoes itself, and the same drawing comes back
  function flock(W) {
    const b = new Uint8Array(GW * GH), list = [], from = [], to = [], r = dice(Math.trunc(Number(W.tile.n) || 0) * 7919 + 13);
    for (let i = 0; i < b.length; i++) { if (W.grid[i]) { b[i] = 1; list.push(i); } }
    const total = list.length, spots = [0, 0, 0, 0, 0, 0, 0, 0];
    let undone = 0;
    function loosen(j) {
      for (let q = Math.floor(total * j / 10), end = Math.floor(total * (j + 1) / 10); q < end; q++) {
        if (r() >= 0.4) { continue; }
        const i = list[q], x = i % GW, y = (i - x) / GW;
        let n = 0;
        for (let dy = -1; dy <= 1; dy++) { for (let dx = -1; dx <= 1; dx++) {
          const X = x + dx, Y = y + dy;
          if (X >= 0 && Y >= 0 && X < GW && Y < GH && !b[Y * GW + X]) { spots[n++] = Y * GW + X; }
        } }
        if (!n) { continue; }
        const p = spots[Math.floor(r() * n)];
        b[i] = 0; b[p] = 1; from.push(i); to.push(p);
      }
    }
    function gather(j) {   // the same moves, last one first
      const end = Math.floor(from.length * (j + 1) / 10);
      for (; undone < end; undone++) { const q = from.length - 1 - undone; b[to[q]] = 0; b[from[q]] = 1; }
    }
    function half(off) {   // each half undoes itself: turning keeps the count, and so does swapping two for two
      const turns = off ? 1 : 3;
      for (let y = off; y + 1 < GH; y += 2) {
        for (let x = off, i = y * GW + off; x + 1 < GW; x += 2, i += 2) {
          const p = b[i], q = b[i + 1], u = b[i + GW], v = b[i + GW + 1], n = p + q + u + v;
          if (n === turns) { b[i] = v; b[i + 1] = u; b[i + GW] = q; b[i + GW + 1] = p; }
          else if (n === 2) { b[i] = 1 - p; b[i + 1] = 1 - q; b[i + GW] = 1 - u; b[i + GW + 1] = 1 - v; }
        }
      }
    }
    const R = { b, k: 0, next() {
      const k = R.k++;
      if (k < 10) { loosen(k); } else if (k < 110) { half((k - 10) & 1); } else if (k < 210) { half((209 - k) & 1); } else if (k < GRAINS) { gather(k - 210); }
    } };
    return R;
  }
  const abgr = (hex, d) => { const v = Number.parseInt(hex.slice(1), 16); return ((255 << 24) | (Math.min(255, (v & 255) + d) << 16) | (Math.min(255, ((v >> 8) & 255) + d) << 8) | Math.min(255, (v >> 16) + d)) >>> 0; };


  function place(g, w, h, rim) {
    g.w = w; g.h = h; g.k = Math.min(w / (GW + 2 * rim), h / (GH + 2 * rim));
    g.ox = (w - GW * g.k) / 2; g.oy = (h - GH * g.k) / 2;
    return g;
  }

  root.Trace = root.Trace || {};
  root.Trace.paint = function (canvas) {
    const c = canvas.getContext('2d', { alpha: false }) || canvas.getContext('2d');
    const geo = { k: 1, ox: 0, oy: 0, w: 1, h: 1 };
    const tile = sheet(1, 1), settled = sheet(1, 1), old = sheet(1, 1), s = settled.getContext('2d');
    let ratio = 1;
    let last = null, seenCount = 0, seenFlame = 0, clock = 0, now = 0, fading = 0, show = null;
    // what eases, so nothing comes or goes in one frame
    const level = new Float32Array(64), dirty = new Float64Array(8 * 4);
    let dirtyN = 0, pickL = 0, flameL = 0, dryL = 0, tintL = 0, tintN = 0, ghostL = 0, ghost = null, hintL = 0, hint = null, go = 0, turn = 0, wasX = 0, wasY = 0, leadX = 0, leadY = 0, short = 0, breath = 1;   // breath: how much the drop swells at rest, 0 on a finished tile

    const cells = (g) => g.setTransform(geo.k, 0, 0, geo.k, geo.ox, geo.oy);

    // ---- settled ink
    function repaint(W) {
      pixels(s); s.globalAlpha = 1; s.clearRect(0, 0, geo.w, geo.h);
      if (W) { cells(s); everywhere(); ink(s, W); seenCount = W.count; seenFlame = W.flame; }
    }
    function touch(x, y) {   // one more dirty cell: it joins an area nearby or opens a new one
      let i = 0;
      for (; i < dirtyN; i++) { const o = i * 4; if (x > dirty[o] - 10 && x < dirty[o + 2] + 10 && y > dirty[o + 1] - 10 && y < dirty[o + 3] + 10) { break; } }
      if (i === 8) { i = 7; }
      const o = i * 4;
      if (i === dirtyN) { dirtyN++; dirty[o] = dirty[o + 2] = x; dirty[o + 1] = dirty[o + 3] = y; return; }
      if (x < dirty[o]) { dirty[o] = x; } if (x > dirty[o + 2]) { dirty[o + 2] = x; }
      if (y < dirty[o + 1]) { dirty[o + 1] = y; } if (y > dirty[o + 3]) { dirty[o + 3] = y; }
    }
    function mend(W, x0, y0, x1, y1) {   // whole pixels, so a mended area never shows its border
      const a = Math.max(0, Math.floor(geo.ox + x0 * geo.k)), b = Math.max(0, Math.floor(geo.oy + y0 * geo.k));
      const w = Math.min(geo.w, Math.ceil(geo.ox + x1 * geo.k)) - a, h = Math.min(geo.h, Math.ceil(geo.oy + y1 * geo.k)) - b;
      if (w <= 0 || h <= 0) { return; }
      s.save(); pixels(s); s.beginPath(); s.rect(a, b, w, h); s.clip(); s.clearRect(a, b, w, h);
      cells(s); bx0 = (x0 - 6) * U; by0 = (y0 - 6) * U; bx1 = (x1 + 6) * U; by1 = (y1 + 6) * U;
      ink(s, W); s.restore();
    }

    // ---- what the tile shows is laid over the next picture and thins out
    function dissolve() {
      if (old.width !== geo.w || old.height !== geo.h) { old.width = geo.w; old.height = geo.h; }
      const g = old.getContext('2d'); pixels(g); g.globalAlpha = 1; g.drawImage(canvas, 0, 0);
      fading = FADE;
    }
    function veil(dt) {
      if (fading <= 0) { return; }
      moving = true;
      const f = clamp(fading / FADE);
      pixels(c); c.globalAlpha = f * f * (3 - 2 * f); c.drawImage(old, 0, 0); c.globalAlpha = 1;
      fading -= dt;
    }
    function settle(W) {   // every easing value where it belongs, at once (the dissolve hides it)
      for (let i = 0; i < W.marks.length; i++) { level[i] = W.marks[i].taken ? 1 : 0; }
      flameL = W.status === 'play' || W.status === 'stuck' ? 1 : 0; dryL = W.status === 'dead' ? 1 : 0;
      short = clamp(1 - W.left / 70); tintL = 0; ghostL = 0; hintL = 0; go = 0; breath = W.status === 'done' ? 0 : 1; wasX = W.drop.x; wasY = W.drop.y;
    }

    function dropNow(W, t) {
      const rest = 1 + 0.045 * Math.sin(t * 0.0026) * (1 - go) * (1 - dryL) * breath;
      bead(c, (W.drop.x + leadX) / U, (W.drop.y + leadY) / U, rest, turn, go, dryL);
    }

    // the road left behind: under the ink, pale, thin
    function left(v, dt) {
      const there = v.ghost && v.ghost.length > 1;
      if (there && ghost !== v.ghost) { ghost = v.ghost; ghostL = 0; }
      ghostL = ease(ghostL, there ? 1 : 0, dt, 160);
      cells(c); c.lineCap = 'round'; c.lineJoin = 'round';
      if (ghost && ghostL > 0) {
        c.globalAlpha = ghostL; c.strokeStyle = '#c3bfb6'; c.lineWidth = 1.5; c.beginPath();
        c.moveTo(ghost[0][0] / U, ghost[0][1] / U);
        for (let i = 1; i < ghost.length; i++) { c.lineTo(ghost[i][0] / U, ghost[i][1] / U); }
        c.stroke();
      }
    }
    // see ahead: the stretch that will be floor on arrival
    function ahead(W, wish, dt) {
      if (wish) {
        const to = W.reach(wish[0], wish[1]);
        if (tintL === 0 || tintN < W.flame) { tintN = Math.max(W.flame, tintL === 0 ? 0 : tintN); }
        tintN += (to - tintN) * (1 - Math.exp(-dt / 70));
      }
      tintL = ease(tintL, wish ? 1 : 0, dt, 130);
      const tintTo = Math.min(W.count, Math.round(tintN));
      if (tintL > 0 && tintTo - W.flame > 1) { c.globalAlpha = 0.62 * tintL; c.strokeStyle = '#e3b04c'; c.lineWidth = 2.9; thread(c, W, W.flame, tintTo, 0, 0); c.stroke(); }
    }
    // just burnt: still dark, it pales into gold a few nodes further back
    function scorch(W, dt) {
      flameL = ease(flameL, W.status === 'done' || W.status === 'dead' ? 0 : 1, dt, 220);
      if (flameL > 0) {
        c.lineCap = 'butt'; c.strokeStyle = '#6f3316'; c.lineWidth = 2.7;
        for (let j = 0; j < 5; j++) {
          const b = Math.min(W.count, W.flame + 1) - j * 3, a = Math.max(0, b - 4);
          if (b - a > 1) { c.globalAlpha = flameL * 0.7 * (1 - j / 5); thread(c, W, a, b, 0, 0); c.stroke(); }
        }
        c.lineCap = 'round';
      }
      c.globalAlpha = 1;
    }
    function dots(W, pick, dt) {
      pickL = ease(pickL, pick ? 1 : 0, dt, 200);
      const swell = 0.5 + 0.5 * Math.sin(now * 0.0024);
      for (let i = 0; i < W.marks.length; i++) {
        const m = W.marks[i];
        level[i] = ease(level[i], m.taken ? 1 : 0, dt, 90);
        mark(c, m.x + 0.5, m.y + 0.5, level[i], 1 + 0.2 * pickL * swell, pickL * (0.4 + 0.6 * swell));
      }
    }
    // the best road, in charcoal points
    function charcoal(way, dt) {
      const there = way && way.length;
      if (there && hint !== way) { hint = way; hintL = 0; }
      hintL = ease(hintL, there ? 1 : 0, dt, there ? 260 : 200);
      if (hint && hintL > 0) {
        let hx = -1e9, hy = -1e9;
        c.globalAlpha = hintL * 0.85; c.fillStyle = CHARCOAL; c.beginPath();
        for (const point of hint) {
          const x = point[0] / U, y = point[1] / U;
          if ((x - hx) * (x - hx) + (y - hy) * (y - hy) < 20) { continue; }
          c.moveTo(x + 0.75, y); c.arc(x, y, 0.75, 0, TAU); hx = x; hy = y;
        }
        c.fill(); c.globalAlpha = 1;
      }
    }
    // the bead leans where it goes
    function lean(W, dt) {
      const x = W.drop.x + leadX, y = W.drop.y + leadY, mx = x - wasX, my = y - wasY, far = Math.hypot(mx, my) / U;
      wasX = x; wasY = y;
      if (far > 0.05) { let d = Math.atan2(my, mx) - turn; d = Math.atan2(Math.sin(d), Math.cos(d)); turn += go < 0.1 ? d : d * 0.4; }
      go = ease(go, clamp(far / 2.5), dt, far > 0.05 ? 60 : 150);
      dryL = ease(dryL, W.status === 'dead' ? 1 : 0, dt, 260);
      breath = ease(breath, W.status === 'done' ? 0 : 1, dt, 260);
      dropNow(W, now);
    }
    function flame(W, dt) {
      if (flameL > 0 && W.count) {
        const f = Math.min(W.flame, W.count - 1);
        short = ease(short, clamp(1 - W.left / 70), dt, 180);
        c.globalAlpha = clamp(flameL * 1.5); fire(c, nx(W, f), ny(W, f), (1.5 + 0.9 * short) * (0.4 + 0.6 * flameL), now); c.globalAlpha = 1;
      }
    }

    function draw(W, view) {
      if (show) { return; }   // the return is on the tile: it draws itself
      if (W !== last) { api.all(W); }
      const v = view || NOTHING, t = v.t === undefined ? performance.now() : v.t, dt = Math.max(0, Math.min(50, t - clock));
      clock = t; now += dt; moving = false;
      leadX = v.lead ? v.lead[0] : 0; leadY = v.lead ? v.lead[1] : 0;

      pixels(c); c.globalAlpha = 1; c.drawImage(tile, 0, 0);
      left(v, dt);
      pixels(c); c.globalAlpha = 1; c.drawImage(settled, 0, 0); cells(c); everywhere();
      ahead(W, W.status === 'play' && v.finger ? v.finger : null, dt);
      scorch(W, dt);
      dots(W, v.pick, dt);
      charcoal(v.hint, dt);
      lean(W, dt);
      flame(W, dt);
      veil(dt);
    }
    const NOTHING = {};

    function swarm(W, done) {
      const end = typeof done === 'function' ? done : () => {};
      if (show) { cancelAnimationFrame(show.raf); show = null; }
      if (W !== last) { api.all(W); }
      if (root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches) { end(); return; }
      const R = flock(W), small = sheet(GW, GH), g = small.getContext('2d'), im = g.createImageData(GW, GH), out = new Uint32Array(im.data.buffer), hue = new Uint32Array(GW * GH);
      for (let i = 0; i < hue.length; i++) { const d = Math.floor(hash(i, 21) * 3) * 9; hue[i] = abgr(W.grid[i] === 2 ? GOLD[0] : COBALT[1], d); }
      const me = { raf: 0 };
      let before = 0, spent = 0, held = 0, drawn = -1;
      dissolve(); settle(W); flameL = 0; pickL = 0; show = me;
      function grains(k) {   // k = how far through the return: the tile, the grains, and the drawing as they give way to it
        if (R.k !== drawn) { drawn = R.k; for (let i = 0; i < out.length; i++) { out[i] = R.b[i] ? hue[i] : 0; } g.putImageData(im, 0, 0); }
        const whole = k < 10 ? 1 - k / 10 : Math.max(0, (k - 210) / 10);
        pixels(c); c.globalAlpha = 1; c.drawImage(tile, 0, 0);
        if (whole < 1) { cells(c); c.globalAlpha = Math.min(1, 2 - 2 * whole); c.imageSmoothingEnabled = false; c.drawImage(small, 0, 0); c.imageSmoothingEnabled = true; }
        if (whole > 0) { pixels(c); c.globalAlpha = Math.min(1, 2 * whole); c.drawImage(settled, 0, 0); }
        c.globalAlpha = 1; cells(c);
      }
      function frame(t) {
        if (show !== me) { return; }
        const dt = before ? Math.min(100, t - before) : 0;
        before = t; now += dt; spent += dt;
        const k = Math.min(GRAINS, spent * 0.055);   // 55 a second: four seconds
        while (R.k < Math.floor(k)) { R.next(); }
        grains(k);
        for (let i = 0; i < W.marks.length; i++) { mark(c, W.marks[i].x + 0.5, W.marks[i].y + 0.5, level[i], 1, 0); }
        dropNow(W, now);
        veil(dt);
        if (k >= GRAINS) { held += dt; if (held >= HOLD) { show = null; end(); return; } }   // the exact drawing again, a second to look at it
        me.raf = requestAnimationFrame(frame);
      }
      me.raf = requestAnimationFrame(frame);
    }

    const api = {
      fit(cssW, cssH) {
        ratio = Math.min(2, root.devicePixelRatio || 1);
        const w = Math.max(1, Math.round(cssW * ratio)), h = Math.max(1, Math.round(cssH * ratio));
        if (w === geo.w && h === geo.h) { return; }
        place(geo, w, h, RIM);
        canvas.width = w; canvas.height = h; canvas.style.width = cssW + 'px'; canvas.style.height = cssH + 'px';
        tile.width = settled.width = w; tile.height = settled.height = h;
        bare(tile.getContext('2d'), geo); repaint(last);
        fading = 0;
        pixels(c); c.globalAlpha = 1; c.drawImage(tile, 0, 0); c.drawImage(settled, 0, 0);
      },
      draw,
      changed(W, list) {
        if (W !== last || W.count < seenCount || W.flame < seenFlame) { api.all(W); return; }
        dirtyN = 0;
        if (list) { for (const cell of list) { const x = cell % GW; touch(x, (cell - x) / GW); } }
        // a node may own no cell and still be seen: go by the nodes too
        for (let i = Math.max(0, seenFlame - 1); i < W.flame && i < W.count; i++) { touch(W.px[i] >> 6, W.py[i] >> 6); }
        if (W.count > seenCount) { for (let i = Math.max(0, seenCount - 2); i < W.count; i++) { touch(W.px[i] >> 6, W.py[i] >> 6); } }
        for (let i = 0; i < dirtyN; i++) { const o = i * 4; mend(W, dirty[o] - 5, dirty[o + 1] - 5, dirty[o + 2] + 6, dirty[o + 3] + 6); }
        seenCount = W.count; seenFlame = W.flame;
      },
      all(W) {   // a new tile, or a return to a mark: the old picture dissolves into this one
        if (show) { cancelAnimationFrame(show.raf); show = null; }
        dissolve(); last = W; repaint(W); settle(W);
      },
      swarm,
      picture(W) {
        const p = sheet(1080, 1920), g = p.getContext('2d'), at = place({}, 1080, 1920, 8);
        bare(g, at); everywhere(); ink(g, W);
        for (const m of W.marks) { mark(g, m.x + 0.5, m.y + 0.5, m.taken ? 1 : 0, 1, 0); }
        bead(g, W.drop.x / U, W.drop.y / U, 1, 0, 0, W.status === 'dead' ? 1 : 0);
        return p;
      },
      toWorld(cssX, cssY) { return [Math.round((cssX * ratio - geo.ox) / geo.k * U), Math.round((cssY * ratio - geo.oy) / geo.k * U)]; },
      busy() { return !!show || fading > 0 || moving; }   // the next picture will not be like this one; the breathing of a tile being played does not count
    };
    return api;
  };
})(window);
