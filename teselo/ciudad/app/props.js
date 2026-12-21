/* Teselo 1.5.0 «Ciudad» street life (S11 owns this file): trees, street lamps and slow cars in the streets between the
 * blocks. Art: Kenney Racing Pack (CC0, www.kenney.nl) cut into art/props/ (cars atlas 4 models x 5 colours, 4 trees,
 * a headlight beam). API: M.props (end of file); journal coord/v140/S11-assets.md.
 *
 * Streets: the city files carry blocks, not streets. The blocks' boxes (C.K x0..y1, the grid is turned to the axes)
 * are painted on a grid of ~2.5 m; a distance transform gives every free cell its distance to the nearest block; the
 * ridge of that field across a street (a cell farther from the blocks than both of its neighbours across) is the
 * street's centre line. Straight ridge runs of 40 m or more are the lanes. Trees go on the pavements of the wide
 * streets, lamps on most streets, cars drive on the right of each lane.
 * Drawing: between the buildings, in the renderer's own back-to-front order (M.bldAfter is wrapped: after building b,
 * every prop in front of b and behind the next building is drawn), so a tall block hides the street behind it.
 * Ground shadows and the lamps' pools of light go in the under layer (one path each). Night (look.js's own window
 * fade, M.look.th.winA): lamps light up, fewer cars, headlights and tail lights.
 * Motion: cars drive only for a while after the player touches the map (cfg.liveMs) at ~30 frames a second, then
 * they stop where they are (no idle animation: battery, S5's rule). Reduced motion: they never move.
 * Cost: a few hundred props at most, culled; positions projected with M.Pin into one scratch pair; the order of the
 * static props is sorted only when the camera turns; the cars (about 20) by insertion each frame. No allocation in a
 * frame. */
(function () {
  'use strict';
  const M = window.M;
  if (!M) return;
  const PR = M.props = M.props || {};
  /* HQ may tune it: live config 'city.props' (M.B.cfg) */
  const CFG = { on: true, cars: 22, trees: 240, lamps: 90, liveMs: 15000, fps: 30, carNight: 0.45 };
  PR.cfg = CFG;
  const kick = () => { if (M.kick) M.kick(); };
  const reduce = (() => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } })();

  /* sizes in metres (a little larger than life so they read at the home zoom, ~1 px a metre) */
  const CAR_L = 6.2, TREE_D = 7.5, TREE_H = 4.4, LAMP_H = 6.8, POOL_R = 8;
  const HW_MIN = 3.5, HW_MAX = 24, RUN_MIN = 40, CELLS_MAX = 420000;
  const CW = 32, CH = 56, NCOL = 5, NMOD = 4;   // cars atlas cells (front = up), columns = colours, rows = models

  /* ---------------------------------------------------------------- art (loaded once, never waited for) ---------- */
  const IM = {};
  function img(name) {
    let im = IM[name];
    if (!im) {
      im = new Image();
      im.decoding = 'async';
      im.onload = kick;
      im.src = 'art/props/' + name + '.webp';
      IM[name] = im;
    }
    return im.complete && im.naturalWidth ? im : null;
  }
  /* the hour's tint of the sprites: a copy of each atlas pulled toward the night blue (as look.js tints the
     buildings), redrawn only when the hour's step changes (a few times an hour) */
  const TINT = { cars: null, trees: null };
  function tinted(name, d) {
    const src = img(name);
    if (!src) return null;
    if (d >= 0.98) return src;
    let cv = TINT[name];
    if (!cv) {
      try { cv = TINT[name] = document.createElement('canvas'); } catch (e) { return src; }
      cv.width = src.naturalWidth; cv.height = src.naturalHeight; cv.dirty = '';
    }
    const key = Math.round(d * 20) + ':' + src.naturalWidth;
    if (cv.dirty !== key) {
      const c = cv.getContext('2d');
      c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
      c.clearRect(0, 0, cv.width, cv.height);
      c.drawImage(src, 0, 0);
      c.globalCompositeOperation = 'source-atop';
      c.globalAlpha = 0.62 * (1 - d);
      c.fillStyle = '#16223a';
      c.fillRect(0, 0, cv.width, cv.height);
      c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
      cv.dirty = key;
    }
    return cv;
  }
  /* a soft warm light (lamp pools, halos): drawn once on a small canvas */
  let glowCv = null;
  function glow() {
    if (glowCv) return glowCv;
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const x = c.getContext('2d');
    if (!x) return null;   // no 2D canvas here: the lamps light up without their glow
    const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,226,150,1)');
    gr.addColorStop(0.35, 'rgba(255,206,120,0.45)');
    gr.addColorStop(1, 'rgba(255,190,100,0)');
    x.fillStyle = gr;
    x.fillRect(0, 0, 64, 64);
    glowCv = c;
    return glowCv;
  }

  /* ---------------------------------------------------------------- streets from the blocks ------------------------ */
  /* -> { g, ox, oy, nx, ny, dist (Uint16, chamfer 3-4: metres = v / 3 * g), lanes: [{ax, bx, ay, by, ux, uy, len, hw}] } */
  const okBox = (k) => Number.isFinite(k.x0) && Number.isFinite(k.y0) && k.x1 > k.x0 && k.y1 > k.y0;
  function bounds(K) {
    const r = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    for (const k of K) {
      if (!okBox(k)) continue;
      r.x0 = Math.min(r.x0, k.x0); r.y0 = Math.min(r.y0, k.y0);
      r.x1 = Math.max(r.x1, k.x1); r.y1 = Math.max(r.y1, k.y1);
    }
    return r.x1 > r.x0 && r.y1 > r.y0 ? r : null;
  }
  function streets(C) {
    const K = (C && C.K) || [], bb = bounds(K);
    if (!bb) return null;
    const g = Math.max(2.5, Math.sqrt((bb.x1 - bb.x0 + 20) * (bb.y1 - bb.y0 + 20) / CELLS_MAX));
    const nx = Math.ceil((bb.x1 - bb.x0) / g) + 5, ny = Math.ceil((bb.y1 - bb.y0) / g) + 5;
    const S = { g, ox: bb.x0 - 2 * g, oy: bb.y0 - 2 * g, nx, ny, dist: new Uint16Array(nx * ny).fill(60000), lanes: [], lo: HW_MIN * 3 / g, hi: HW_MAX * 3 / g };
    for (const k of K) if (okBox(k)) paint(S, k);
    pass(S.dist, nx, ny, true);
    pass(S.dist, nx, ny, false);
    ridges(S, 0);
    ridges(S, 1);
    S.lanes.sort((p, q2) => q2.len - p.len);
    return S;
  }
  // a block's box: its cells are 0 (the distance field's sources)
  function paint(S, k) {
    const { g, ox, oy, nx, ny, dist } = S;
    const i0 = Math.max(0, Math.ceil((k.x0 - ox) / g - 0.5)), i1 = Math.min(nx - 1, Math.floor((k.x1 - ox) / g - 0.5));
    const j0 = Math.max(0, Math.ceil((k.y0 - oy) / g - 0.5)), j1 = Math.min(ny - 1, Math.floor((k.y1 - oy) / g - 0.5));
    if (i1 < i0) return;
    for (let j = j0; j <= j1; j++) dist.fill(0, j * nx + i0, j * nx + i1 + 1);
  }
  // one pass of the 3-4 chamfer distance transform (forward: from the top left; then backward)
  function pass(d, nx, ny, fwd) {
    for (let yy = 0; yy < ny; yy++) passRow(d, nx, fwd ? yy : ny - 1 - yy, fwd, yy > 0);   // the row before (above or below) exists from the second row on
  }
  function passRow(d, nx, y, fwd, hasY) {
    const sx = fwd ? -1 : 1, sy = fwd ? -nx : nx;
    for (let xx = 0; xx < nx; xx++) {
      const x = fwd ? xx : nx - 1 - xx, i = y * nx + x, lo = x > 0, hi = x < nx - 1;
      if (d[i]) d[i] = relax(d, i, fwd ? lo : hi, fwd ? hi : lo, hasY, sx, sy);
    }
  }
  function relax(d, i, hasX, hasX2, hasY, sx, sy) {
    let v = d[i];
    if (hasX) v = Math.min(v, d[i + sx] + 3);
    if (hasY) {
      v = Math.min(v, d[i + sy] + 3);
      if (hasX) v = Math.min(v, d[i + sy + sx] + 4);
      if (hasX2) v = Math.min(v, d[i + sy - sx] + 4);
    }
    return v;
  }
  /* the ridge runs of one direction: ax 0 = lanes along x (the ridge is across y), 1 = along y. A gap of 2 cells is
     bridged (the ridge wobbles where a side street opens) */
  function ridges(S, ax) {
    const Bn = ax ? S.nx : S.ny;
    for (let b = 1; b < Bn - 1; b++) ridgeLine(S, ax, b);
  }
  // the field's value at (a along, b across) when it is a ridge cell of a street of a sane width, else 0
  function ridgeAt(S, ax, a, b) {
    const nx = S.nx, i = ax ? a * nx + b : b * nx + a, v = S.dist[i], step = ax ? 1 : nx;
    return v >= S.lo && v <= S.hi && v > S.dist[i - step] && v >= S.dist[i + step] ? v : 0;
  }
  function ridgeLine(S, ax, b) {
    const A = ax ? S.ny : S.nx, run = { start: -1, last: -1, sum: 0, cnt: 0 };
    for (let a = 0; a < A; a++) {
      const v = ridgeAt(S, ax, a, b);
      if (v) {
        if (run.start < 0) { run.start = a; run.sum = 0; run.cnt = 0; }
        run.last = a; run.sum += v; run.cnt++;
      } else if (run.start >= 0 && a - run.last > 2) {
        lane(S, ax, b, run);
        run.start = -1;
      }
    }
    if (run.start >= 0) lane(S, ax, b, run);
  }
  function lane(S, ax, b, run) {
    const { g, ox, oy } = S, len = (run.last - run.start + 1) * g;
    if (len < RUN_MIN) return;
    const c = (b + 0.5) * g, p0 = (run.start + 0.5) * g, p1 = (run.last + 0.5) * g;
    const L = ax
      ? { ax: ox + c, ay: oy + p0, bx: ox + c, by: oy + p1, ux: 0, uy: 1 }
      : { ax: ox + p0, ay: oy + c, bx: ox + p1, by: oy + c, ux: 1, uy: 0 };
    L.len = p1 - p0; L.hw = run.sum / run.cnt / 3 * g;
    S.lanes.push(L);
  }
  /* distance (m) from a world point to the nearest block, from the grid (0 = inside a block) */
  function clearOf(S, x, y) {
    const i = Math.floor((x - S.ox) / S.g), j = Math.floor((y - S.oy) / S.g);
    if (i < 0 || j < 0 || i >= S.nx || j >= S.ny) return 0;
    return S.dist[j * S.nx + i] / 3 * S.g;
  }

  /* ---------------------------------------------------------------- the props of a city ------------------------------ */
  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function seedOf(id) {
    let h = 2166136261;
    const s = String(id || 'city');
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.codePointAt(i), 16777619);
    return h >>> 0;
  }
  /* static props in typed arrays: kind 0 tree / 1 lamp, variant, size factor, depth (for the camera's turn), order */
  let nS = 0, SX = null, SY = null, SKD = null, SV = null, SZ = null, SD = null, SO = null;
  /* cars: one object each (made at load, mutated in a frame) */
  const cars = [];
  let lanes = [], laneW = null, laneTot = 0, S = null, buildMs = 0;

  function near(grid, cell, x, y, r) {
    const cx = Math.floor(x / cell), cy = Math.floor(y / cell);
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const l = grid.get((cx + dx) * 73856093 ^ (cy + dy) * 19349663);
        if (!l) continue;
        for (let q = 0; q < l.length; q += 2) if (Math.hypot(l[q] - x, l[q + 1] - y) < r) return true;
      }
    }
    return false;
  }
  function put(grid, cell, x, y) {
    const key = Math.floor(x / cell) * 73856093 ^ Math.floor(y / cell) * 19349663;
    let l = grid.get(key);
    if (!l) { l = []; grid.set(key, l); }
    l.push(x, y);
  }
  // props along both pavements of a lane. o = {off: metres from the centre line, step: metres between two, skip: the
  // chance to leave a gap, ends: metres kept clear at the lane's ends (crossings), clear: least distance to a block,
  // gap: least distance to another prop, kind, cap}; the variant comes from pick(R)
  function along(S0, L, o, R, grid, out, pick) {
    const nxv = -L.uy, nyv = L.ux;
    for (let side = -1; side <= 1; side += 2) {
      for (let s = o.ends + R() * o.step * 0.5; s < L.len - o.ends; s += o.step * (0.85 + R() * 0.3)) {
        if (out.length >= o.cap * 4) return;
        if (R() < o.skip) continue;
        const x = L.ax + L.ux * s + nxv * o.off * side, y = L.ay + L.uy * s + nyv * o.off * side;
        if (clearOf(S0, x, y) < o.clear || near(grid, 6, x, y, o.gap)) continue;
        put(grid, 6, x, y);
        out.push(x, y, o.kind, pick(R));
      }
    }
  }
  function build(id) {
    const t0 = performance.now();
    nS = 0; cars.length = 0; lanes = []; laneTot = 0; S = null;
    const C = M.C;
    if (!C || !C.K) return;
    S = streets(C);
    if (!S) return;
    const R = rng(seedOf(id));
    lanes = S.lanes;
    const grid = new Map(), tr = [], lp = [];
    // lamps first (sparse, on most streets), then trees on the wide ones (the avenues first: lanes are longest first)
    const treeO = { off: 0, step: 12, skip: 0.25, ends: 7, clear: 1.4, gap: 4.6, kind: 0, cap: CFG.trees };
    const lampO = { off: 0, step: 30, skip: 0.15, ends: 8, clear: 0.6, gap: 3, kind: 1, cap: CFG.lamps };
    for (const L of lanes) {
      if (L.hw < 4) continue;
      lampO.off = L.hw - 1.1;
      along(S, L, lampO, R, grid, lp, () => 0);
    }
    for (const L of lanes) {
      if (L.hw < 6.5) continue;
      treeO.off = L.hw - 2.3;
      along(S, L, treeO, R, grid, tr, (r) => Math.floor(r() * 4));
    }
    const nT = Math.min(CFG.trees, tr.length / 4), nL = Math.min(CFG.lamps, lp.length / 4);
    nS = nT + nL;
    SX = new Float32Array(nS); SY = new Float32Array(nS); SKD = new Uint8Array(nS); SV = new Uint8Array(nS);
    SZ = new Float32Array(nS); SD = new Float32Array(nS); SO = new Uint16Array(nS);
    for (let i = 0; i < nS; i++) {
      const a = i < nT ? tr : lp, q = (i < nT ? i : i - nT) * 4;
      SX[i] = a[q]; SY[i] = a[q + 1]; SKD[i] = a[q + 2]; SV[i] = a[q + 3]; SZ[i] = 0.8 + R() * 0.4; SO[i] = i;
    }
    // cars: lanes picked by length; one speed per lane and direction (no car runs through the one ahead)
    laneW = new Float32Array(lanes.length);
    lanes.forEach((L, i) => { laneTot += L.len; laneW[i] = laneTot; });
    const nC = Math.min(CFG.cars, Math.round(laneTot / 70));
    for (let i = 0; i < nC; i++) {
      const c = { l: 0, dir: 1, s: 0, v: 6, m: Math.floor(R() * NMOD), col: Math.floor(R() * NCOL), night: R() < CFG.carNight, x: 0, y: 0, ux: 1, uy: 0, a: 0, d: 0 };
      cars.push(c);
      spawn(c, R, true);
    }
    rOrd = Number.NaN;
    buildMs = Math.round(performance.now() - t0);
  }
  const RR = rng(7);
  function laneSpeed(l, dir) { return 4.5 + ((Math.imul(l * 2 + (dir > 0 ? 1 : 0), 2654435761) >>> 0) % 1000) / 1000 * 4; }
  // a lane by length (a car is likelier on a long avenue)
  function laneAt(w) {
    let l = 0;
    while (l < lanes.length - 1 && laneW[l] < w) l++;
    return l;
  }
  function freeAt(c, l, dir, s) {
    for (const o of cars) if (o !== c && o.l === l && o.dir === dir && Math.abs(o.s - s) < 11) return false;
    return true;
  }
  // a car onto a lane (at load: anywhere along it; later: at its start, after a gap from the car ahead)
  function spawn(c, R, anywhere) {
    c.a = 0;
    if (!lanes.length) return;
    for (let tries = 0; tries < 6; tries++) {
      const l = laneAt(R() * laneTot), L = lanes[l], dir = R() < 0.5 ? 1 : -1, s = anywhere ? R() * L.len : 0;
      if (!freeAt(c, l, dir, s)) continue;
      c.l = l; c.dir = dir; c.s = s; c.v = laneSpeed(l, dir);
      place(c);
      return;
    }
  }
  // world position, heading and fade of a car from its lane and distance; drives on the right
  function place(c) {
    const L = lanes[c.l];
    if (!L) return;
    const off = Math.min(2.4, L.hw * 0.34), ux = L.ux * c.dir, uy = L.uy * c.dir;
    const sx = c.dir > 0 ? L.ax : L.bx, sy = c.dir > 0 ? L.ay : L.by;
    c.ux = ux; c.uy = uy;
    c.x = sx + ux * c.s - uy * off;
    c.y = sy + uy * c.s + ux * off;
    c.a = Math.max(0, Math.min(1, c.s / 6, (L.len - c.s) / 6));
  }
  function stepCars(dt) {
    for (const c of cars) {
      const L = lanes[c.l];
      if (!L) continue;
      c.s += c.v * dt;
      if (c.s >= L.len) spawn(c, RR, false);
      else place(c);
    }
  }

  /* ---------------------------------------------------------------- the frame ---------------------------------------- */
  const q = [0, 0], q2 = [0, 0];
  const F = { on: false, c: 1, s: 0, ct: 1, st: 0, z: 1, dpr: 1, al: 1, night: 0, d: 1, si: 0, ci: 0, sh: '', W: 0, H: 0 };
  let rOrd = Number.NaN, lastT = 0, liveUntil = 0, timer = 0;
  const CO = new Uint8Array(256), CD = new Float32Array(256);
  const bySD = (a, b) => SD[a] - SD[b];
  const depth = (x, y) => x * F.s + y * F.c;
  function onMap() { return M.scene === 'map' || (M.scene === 'sheet' && M.under === 'map'); }
  function theme() {
    const th = M.look && M.look.th;
    F.d = th && typeof th.d === 'number' ? th.d : 1;
    F.night = th && typeof th.winA === 'number' ? th.winA : 0;
    F.sh = (th && th.shCol) || 'rgba(6,18,28,0.2)';
  }
  // frame setup (the under layer runs first, before the buildings): the camera's numbers, the cars' step, the order
  function begin(now) {
    F.on = false;
    if (!CFG.on || !M.C || !S || !M.cam || !M.Pin) return;
    const cam = M.cam, fl = Math.sin(cam.t) / Math.sin(0.92), hide = !!M.cur;
    if (hide && fl < 0.05) return;
    F.al = hide ? Math.min(1, fl * 1.2) : 1;
    F.c = Math.cos(cam.r); F.s = Math.sin(cam.r); F.ct = Math.cos(cam.t); F.st = Math.sin(cam.t); F.z = cam.z;
    F.W = M.W; F.H = M.H;
    F.dpr = M.cv && M.W ? M.cv.width / M.W : 1;
    theme();
    const dt = Math.min(0.1, Math.max(0, (now - lastT) / 1000));
    lastT = now;
    if (!reduce && now < liveUntil && onMap()) stepCars(dt);
    if (rOrd !== cam.r) {
      for (let i = 0; i < nS; i++) SD[i] = depth(SX[i], SY[i]);
      SO.sort(bySD);
      rOrd = cam.r;
    }
    const nC = Math.min(cars.length, 256);
    for (let i = 0; i < nC; i++) {
      const c = cars[i];
      CD[i] = depth(c.x, c.y);
      let j = i;
      while (j > 0 && CD[CO[j - 1]] > CD[i]) { CO[j] = CO[j - 1]; j--; }
      CO[j] = i;
    }
    F.si = 0; F.ci = 0;
    F.on = true;
  }
  function off(pad) { return q[0] < -pad || q[0] > F.W + pad || q[1] < -pad || q[1] > F.H + pad; }
  // under the buildings: the trees' soft shadows (one path) and, at night, the lamps' pools of light
  function under(g, now) {
    begin(now);
    if (!F.on) return;
    const ga = g.globalAlpha;
    shadows(g);
    if (F.night > 0.03) pools(g);
    g.globalAlpha = ga;
  }
  function shadows(g) {
    const z = F.z;
    g.globalAlpha = F.al;
    g.fillStyle = F.sh;
    g.beginPath();
    let any = false;
    for (let i = 0; i < nS; i++) {
      if (SKD[i] !== 0) continue;
      M.Pin(SX[i], SY[i], 0, q);
      const r = Math.max(2.5, TREE_D * 0.5 * SZ[i] * z);
      if (off(r * 2)) continue;
      const cx = q[0] + r * 0.35, cy = q[1] + r * 0.12;
      g.moveTo(cx + r, cy);
      g.ellipse(cx, cy, r, Math.max(1, r * F.ct), 0, 0, 6.2832);
      any = true;
    }
    if (any) g.fill();
  }
  function pools(g) {
    const gl = glow();
    if (!gl) return;
    const op = g.globalCompositeOperation, r = POOL_R * F.z;
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = F.al * F.night * 0.5;
    for (let i = 0; i < nS; i++) {
      if (SKD[i] !== 1) continue;
      M.Pin(SX[i], SY[i], 0, q);
      if (off(r)) continue;
      g.drawImage(gl, q[0] - r, q[1] - r * F.ct, r * 2, r * 2 * F.ct);
    }
    g.globalCompositeOperation = op;
  }
  /* the next building's depth after b in the renderer's order (kept on the building: b.s11n), refreshed when the
     camera turns or the order changes */
  let ordRef = null, ordR = Number.NaN, ordN = -1;
  function nextDepths() {
    const o = M.order, cam = M.cam;
    if (o === ordRef && cam.r === ordR && o.length === ordN) return;
    ordRef = o; ordR = cam.r; ordN = o.length;
    for (let i = 0; i < o.length; i++) {
      const nb = o[i + 1];
      o[i].s11n = nb && nb.m ? depth(nb.m[0], nb.m[1]) : Infinity;
    }
  }
  function flush(g, limit) {
    if (!F.on) return;
    const ga = g.globalAlpha, nC = Math.min(cars.length, 256);
    let drew = false, car = false;
    for (;;) {
      const sd = F.si < nS ? SD[SO[F.si]] : Infinity, cd = F.ci < nC ? CD[CO[F.ci]] : Infinity;
      const m = sd <= cd ? sd : cd;
      if (m === Infinity || m >= limit) break;
      if (sd <= cd) drawStatic(g, SO[F.si++]);
      else { drawCar(g, cars[CO[F.ci++]]); car = true; }
      drew = true;
    }
    if (car) g.setTransform(F.dpr, 0, 0, F.dpr, 0, 0);   // a car draws in the ground plane's own transform
    if (drew) g.globalAlpha = ga;
  }
  function drawStatic(g, i) {
    const z = F.z;
    M.Pin(SX[i], SY[i], 0, q);
    if (SKD[i] === 0) {
      const r = Math.min(70, Math.max(3, TREE_D * 0.5 * SZ[i] * z)), lift = TREE_H * F.st * z;
      if (off(r + lift)) return;
      const im = tinted('trees', F.d);
      if (!im) return;
      const v = SV[i], cell = im.height || 64;
      g.globalAlpha = F.al;
      g.drawImage(im, v * cell, 0, cell, cell, q[0] - r, q[1] - lift - r * (0.55 + 0.45 * F.ct), r * 2, r * 2 * (0.55 + 0.45 * F.ct));
      return;
    }
    // a lamp: a thin post, a head that lights up at night
    const h = LAMP_H * F.st * z;
    if (h < 3 || off(h + 4)) return;
    g.globalAlpha = F.al * (0.55 + 0.35 * F.night);
    g.strokeStyle = '#24323c';
    g.lineWidth = Math.max(0.8, Math.min(2, 0.22 * z));
    g.beginPath();
    g.moveTo(q[0], q[1]);
    g.lineTo(q[0], q[1] - h);
    g.stroke();
    const hr = Math.max(1.2, Math.min(3.5, 0.45 * z));
    g.globalAlpha = F.al;
    g.fillStyle = F.night > 0.3 ? '#ffe7a8' : '#53646e';
    g.fillRect(q[0] - hr, q[1] - h - hr * 0.6, hr * 2, hr * 1.2);
  }
  function drawCar(g, c) {
    const dayA = c.night ? 1 : 1 - F.night * 0.85, a = F.al * c.a * dayA;
    if (a < 0.03) return;
    M.Pin(c.x, c.y, 0, q);
    if (off(30)) return;
    const im = tinted('cars', F.d);
    if (!im) return;
    const z = F.z, len = Math.min(CAR_L * 1.7, Math.max(CAR_L, 7 / z)), k = len / CH;
    // the ground plane's own linear map (world metres -> screen px) applied to the sprite's axes: x = the car's right,
    // y = its back (the sprite's front is up), so the car lies flat on the street at any turn or tilt of the camera
    const nx = -c.uy, ny = c.ux, cz = F.c * z, sz = F.s * z, cz2 = F.c * F.ct * z, sz2 = F.s * F.ct * z;
    const A = k * (cz * nx - sz * ny), B = k * (sz2 * nx + cz2 * ny);
    const Cc = -k * (cz * c.ux - sz * c.uy), D = -k * (sz2 * c.ux + cz2 * c.uy);
    const p = F.dpr;
    g.setTransform(p * A, p * B, p * Cc, p * D, p * q[0], p * q[1]);
    g.globalAlpha = a;
    g.drawImage(im, c.col * CW, c.m * CH, CW, CH, -CW / 2, -CH / 2, CW, CH);
    if (F.night > 0.05) {
      const beam = img('beam');
      g.globalAlpha = a * F.night * 0.8;
      if (beam) g.drawImage(beam, -CW * 0.42, -CH / 2 - CH * 0.95, CW * 0.84, CH);
      g.globalAlpha = a * F.night;
      g.fillStyle = '#fff2c4';
      g.fillRect(-CW * 0.36, -CH / 2 + 1, CW * 0.2, 4);
      g.fillRect(CW * 0.16, -CH / 2 + 1, CW * 0.2, 4);
      g.fillStyle = '#ff4a3a';
      g.fillRect(-CW * 0.38, CH / 2 - 4, CW * 0.18, 3);
      g.fillRect(CW * 0.2, CH / 2 - 4, CW * 0.18, 3);
    }
  }
  /* wraps look.js's M.bldAfter: after building b, the props between b and the next building */
  let prevAfter = null;
  function after(g, b, s, t) {
    if (prevAfter) prevAfter(g, b, s, t);
    if (!F.on || !b) return;
    nextDepths();
    flush(g, b.s11n);
  }
  function hookAfter() {
    if (M.bldAfter === after) return;
    prevAfter = typeof M.bldAfter === 'function' ? M.bldAfter : null;
    M.bldAfter = after;
  }
  // after the buildings: whatever is left (in front of the last building), then the halos of the lit lamps
  function mapLayer(g) {
    if (!F.on) return;
    flush(g, Infinity);
    const gl = F.night > 0.05 ? glow() : null;
    if (gl) {
      const ga = g.globalAlpha, op = g.globalCompositeOperation, z = F.z;
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = F.al * F.night * 0.7;
      const r = Math.max(5, Math.min(26, 2.4 * z)), h = LAMP_H * F.st * z;
      for (let i = 0; i < nS; i++) {
        if (SKD[i] !== 1) continue;
        M.Pin(SX[i], SY[i], 0, q2);
        const x = q2[0], y = q2[1] - h;
        if (x < -r || x > F.W + r || y < -r || y > F.H + r) continue;
        g.drawImage(gl, x - r, y - r, r * 2, r * 2);
      }
      g.globalCompositeOperation = op;
      g.globalAlpha = ga;
    }
    F.on = false;
  }

  /* ---------------------------------------------------------------- motion on demand ---------------------------------- */
  function pump() {
    if (timer) return;
    timer = setTimeout(() => {
      timer = 0;
      if (performance.now() < liveUntil && onMap() && !document.hidden) { kick(); pump(); }
    }, Math.round(1000 / Math.max(5, CFG.fps)));
  }
  function wake(ms) {
    if (reduce || !CFG.on) return;
    liveUntil = Math.max(liveUntil, performance.now() + (ms || CFG.liveMs));
    pump();
  }

  /* ---------------------------------------------------------------- wiring ----------------------------------------- */
  function readCfg() {
    try {
      if (M.B && typeof M.B.cfg === 'function') Object.assign(CFG, M.B.cfg('city.props', CFG));
    } catch (e) { /* the shipped numbers stay */ }
  }
  if (M.layers) {
    if (Array.isArray(M.layers.under)) M.layers.under.push(under);
    if (Array.isArray(M.layers.map)) M.layers.map.push(mapLayer);
  }
  if (M.on) {
    M.on('boot', () => {
      readCfg();
      hookAfter();
      if (M.cv && M.cv.addEventListener) M.cv.addEventListener('pointerdown', () => wake(), { passive: true });
    });
    M.on('city:loaded', (d) => {
      hookAfter();
      setTimeout(() => {
        try {
          build((d && d.id) || (M.sv && M.sv.city));
        } catch (e) {
          if (M.report) M.report('props', e);
          nS = 0; cars.length = 0; S = null;
        }
        kick();
        wake();
      }, 0);
    });
    M.on('resume', () => wake());
    M.on('sheet:close', () => wake(6000));
    M.on('duel:done', () => wake());
    M.on('scene', (e) => { if (e && e.to === 'map') wake(); });
    M.on('hide', () => { liveUntil = 0; });
  }

  /* ---------------------------------------------------------------- API ------------------------------------------ */
  PR.wake = wake;                    // cars drive for ms (default cfg.liveMs)
  PR.rebuild = () => { build(M.sv && M.sv.city); kick(); };
  PR.streets = streets;              // pure: (C) -> {lanes, dist, ...}; node-checkable
  PR.lanes = () => lanes;
  PR.stats = () => ({ lanes: lanes.length, km: Math.round(laneTot) / 1000, trees: SKD ? SKD.filter((k) => k === 0).length : 0, lamps: SKD ? SKD.filter((k) => k === 1).length : 0, cars: cars.length, ms: buildMs });
  PR.items = () => ({ n: nS, x: SX, y: SY, kind: SKD, cars });   // debug / design shots
  PR.under = under;
  PR.after = after;
  if (Array.isArray(M.loaded)) M.loaded.push('props');
})();
