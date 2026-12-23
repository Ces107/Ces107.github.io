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
  const CFG = { on: true, cars: 22, trees: 240, lamps: 90, lamps3d: 420, liveMs: 15000, fps: 30, carNight: 0.45 };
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
  // the grid with the blocks painted in (the distance field's sources); null without blocks
  function field(C) {
    const K = (C && C.K) || [], bb = bounds(K);
    if (!bb) return null;
    const g = Math.max(2.5, Math.sqrt((bb.x1 - bb.x0 + 20) * (bb.y1 - bb.y0 + 20) / CELLS_MAX));
    const nx = Math.ceil((bb.x1 - bb.x0) / g) + 5, ny = Math.ceil((bb.y1 - bb.y0) / g) + 5;
    const S = { g, ox: bb.x0 - 2 * g, oy: bb.y0 - 2 * g, nx, ny, dist: new Uint16Array(nx * ny).fill(60000), lanes: [], lo: HW_MIN * 3 / g, hi: HW_MAX * 3 / g };
    for (const k of K) if (okBox(k)) paint(S, k);
    return S;
  }
  // the lanes from a finished distance field, longest first
  function finish(S) {
    ridges(S, 0);
    ridges(S, 1);
    S.lanes.sort((p, q2) => q2.len - p.len);
    return S;
  }
  // all at once (tests, rebuild); the game builds in slices (buildSliced)
  function streets(C) {
    const S = field(C);
    if (!S) return null;
    pass(S.dist, S.nx, S.ny, true);
    pass(S.dist, S.nx, S.ny, false);
    return finish(S);
  }
  // a block's box: its cells are 0 (the distance field's sources)
  function paint(S, k) {
    const { g, ox, oy, nx, ny, dist } = S;
    const i0 = Math.max(0, Math.ceil((k.x0 - ox) / g - 0.5)), i1 = Math.min(nx - 1, Math.floor((k.x1 - ox) / g - 0.5));
    const j0 = Math.max(0, Math.ceil((k.y0 - oy) / g - 0.5)), j1 = Math.min(ny - 1, Math.floor((k.y1 - oy) / g - 0.5));
    if (i1 < i0) return;
    for (let j = j0; j <= j1; j++) dist.fill(0, j * nx + i0, j * nx + i1 + 1);
  }
  // one pass of the 3-4 chamfer distance transform (forward: from the top left; then backward). The grid's outer ring
  // is never a block and never visited, so no bounds checks: a plain loop the phone's interpreter runs fast
  function pass(d, nx, ny, fwd) {
    for (let yy = 1; yy < ny - 1; yy++) passRow(d, nx, fwd ? yy : ny - 1 - yy, fwd);
  }
  function passRow(d, nx, y, fwd) {
    const sx = fwd ? -1 : 1, sy = fwd ? -nx : nx, row = y * nx;
    for (let xx = 1; xx < nx - 1; xx++) {
      const i = row + (fwd ? xx : nx - 1 - xx);
      if (d[i]) d[i] = Math.min(d[i], d[i + sx] + 3, d[i + sy] + 3, d[i + sy + sx] + 4, d[i + sy - sx] + 4);
    }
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
  function reset() { nS = 0; cars.length = 0; lanes = []; laneTot = 0; S = null; }
  function build(id) {
    const t0 = performance.now();
    reset();
    job = null;
    const S0 = M.C && M.C.K ? streets(M.C) : null;
    if (S0) populate(S0, id, t0);
  }
  /* the same in slices of ~8 ms between frames: a phone's cold JIT takes a few hundred ms over the distance field, never
     in one long frame. A city loaded meanwhile drops the job (its own starts) */
  let job = null;
  function buildSliced(id) {
    reset();
    const S0 = M.C && M.C.K ? field(M.C) : null;
    job = S0 ? { id, C: M.C, S: S0, fwd: true, y: 1, t0: performance.now() } : null;
    if (job) setTimeout(slice, 0);
  }
  function sliceRows(j, S0, end) {
    const t0 = performance.now();
    while (j.y < end && performance.now() - t0 < 8) {
      for (let r = 0; r < 8 && j.y < end; r++, j.y++) passRow(S0.dist, S0.nx, j.fwd ? j.y : S0.ny - 1 - j.y, j.fwd);
    }
  }
  function slice() {
    const j = job;
    if (!j) return;
    if (j.C !== M.C) { job = null; return; }
    const S0 = j.S, end = S0.ny - 1;
    sliceRows(j, S0, end);
    if (j.y >= end && j.fwd) { j.fwd = false; j.y = 1; }
    if (j.y < end) { setTimeout(slice, 0); return; }
    job = null;
    try {
      populate(finish(S0), j.id, j.t0);
    } catch (e) {
      if (M.report) M.report('props', e);
      reset();
    }
    kick();
    wake();
  }
  function edgeLamps(S0, [ex, ey, ux, uy, len], grid, out) {
    const n = Math.max(1, Math.round(len / 34));
    for (let j = 0; j < n; j++) {
      const s = (j + 0.5) / n * len, x = ex + ux * s, y = ey + uy * s;
      if (out.length >= CFG.lamps3d * 4 || clearOf(S0, x, y) < 0.5 || near(grid, 6, x, y, 6) || nearLamp(out, x, y)) continue;
      put(grid, 6, x, y);
      out.push(x, y, 1, 0);
    }
  }
  // the 3D city lights every street: also along the edges of the blocks no lane runs by
  function blockLamps(grid, lp) {
    for (const k of (M.C && M.C.K) || []) {
      const w = k.x1 - k.x0, h = k.y1 - k.y0;
      for (const e of [[k.x0, k.y0 - 2.5, 1, 0, w], [k.x0, k.y1 + 2.5, 1, 0, w], [k.x0 - 2.5, k.y0, 0, 1, h], [k.x1 + 2.5, k.y0, 0, 1, h]]) edgeLamps(S, e, grid, lp);
    }
  }
  function nearLamp(out, x, y) {
    for (let i = 0; i < out.length; i += 4) if (Math.abs(out[i] - x) + Math.abs(out[i + 1] - y) < 20) return true;
    return false;
  }
  // trees, lamps and cars on a city's lanes (deterministic per city id)
  function populate(S0, id, t0) {
    S = S0;
    const R = rng(seedOf(id));
    lanes = S.lanes;
    const grid = new Map(), tr = [], lp = [];
    // lamps first (sparse, on most streets), then trees on the wide ones (the avenues first: lanes are longest first)
    const treeO = { off: 0, step: 12, skip: 0.25, ends: 7, clear: 1.4, gap: 4.6, kind: 0, cap: CFG.trees };
    const lampO = { off: 0, step: 30, skip: 0.15, ends: 8, clear: 0.6, gap: 3, kind: 1, cap: Math.max(CFG.lamps, CFG.lamps3d) };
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
    blockLamps(grid, lp);
    const nT = Math.min(CFG.trees, tr.length / 4), nL = lp.length / 4;
    nS = nT + nL;
    SX = new Float32Array(nS); SY = new Float32Array(nS); SKD = new Uint8Array(nS); SV = new Uint8Array(nS);
    SZ = new Float32Array(nS); SD = new Float32Array(nS); SO = new Uint16Array(nS);
    for (let i = 0; i < nS; i++) {
      const a = i < nT ? tr : lp, q = (i < nT ? i : i - nT) * 4;
      SX[i] = a[q]; SY[i] = a[q + 1]; SKD[i] = i >= nT + CFG.lamps ? 2 : a[q + 2];   // kind 2: a lamp only the 3D city shows (the 2D map keeps its budget)
      SV[i] = a[q + 3]; SZ[i] = 0.8 + R() * 0.4; SO[i] = i;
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
    ver++;
    M.emit('props:ready', { id });
  }
  let ver = 0;   // goes up with every built city (the 3D meshes follow it)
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
  const F = { on: false, c: 1, s: 0, ct: 1, st: 0, z: 1, dpr: 1, al: 1, night: 0, d: 1, si: 0, ci: 0, sh: '', W: 0, H: 0, ox: 0, oy: 0, still: false };
  let lastMove = 0, rOrd = Number.NaN, lastT = 0, liveUntil = 0, timer = 0;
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
  // the cars from far to near
  function sortCars() {
    const nC = Math.min(cars.length, 256);
    for (let i = 0; i < nC; i++) {
      const c = cars[i];
      CD[i] = depth(c.x, c.y);
      let j = i;
      while (j > 0 && CD[CO[j - 1]] > CD[i]) { CO[j] = CO[j - 1]; j--; }
      CO[j] = i;
    }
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
    F.still = !!M.still;   // core paints its ready picture of the map: no cars in it, they are drawn over it (live)
    if (!F.still) {
      const dt = Math.min(0.1, Math.max(0, (now - lastT) / 1000));
      lastT = now;
      if (!reduce && now < liveUntil && onMap()) { stepCars(dt); lastMove = now; }
    }
    if (rOrd !== cam.r) {
      for (let i = 0; i < nS; i++) SD[i] = depth(SX[i], SY[i]);
      SO.sort(bySD);
      rOrd = cam.r;
    }
    sortCars();
    F.si = 0; F.ci = 0;
    F.on = true;
  }
  function off(pad) { return q[0] < -pad || q[0] > F.W + pad || q[1] < -pad || q[1] > F.H + pad; }
  // under the buildings: the trees' soft shadows (one path) and, at night, the lamps' pools of light
  function under(g, now) {
    begin(now);
    if (!F.on) return;
    if (gl3()) { frame3d(); F.on = false; return; }
    const ga = g.globalAlpha;
    shadows(g);
    if (F.night > 0.03) pools(g);
    g.globalAlpha = ga;
  }
  /* ---------------------------------------------------------------- the same props in the 3D city (gl.js) ----------- */
  const gl3 = () => !!(M.gl && M.gl.on && M.gl.three && M.gl.scene);
  const D3 = { scene: null, ver: -1, all: [], cars: null, lights: null, halo: null, moved: -1, night: -1 };
  // a box or a gem as triangles in one list: P positions, C colours (the normals come from the faces)
  function box3(P, C, [x0, x1, y0, y1, z0, z1], c) {
    const v = [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]];
    for (const f of [[4, 7, 6, 5], [0, 4, 5, 1], [2, 6, 7, 3], [1, 5, 6, 2], [3, 7, 4, 0]]) {
      for (const j of [0, 1, 2, 0, 2, 3]) { P.push(...v[f[j]]); C.push(...c); }
    }
  }
  function gem3(T, P, C, [r, sy, y, x, z], c) {
    const a = new T.IcosahedronGeometry(r, 0).getAttribute('position');
    for (let i = 0; i < a.count; i++) { P.push(a.getX(i) + x, a.getY(i) * sy + y, a.getZ(i) + z); C.push(...c); }
  }
  function geo3(T, P, C) {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(new Float32Array(P), 3));
    g.setAttribute('color', new T.BufferAttribute(new Float32Array(C), 3));
    g.computeVertexNormals();
    return g;
  }
  function inst3(T, geo, mat, n, shadow) {
    const m = new T.InstancedMesh(geo, mat, Math.max(1, n));
    m.count = n; m.frustumCulled = false; m.castShadow = !!shadow;
    M.gl.scene.add(m);
    D3.all.push(m);
    return m;
  }
  function drop3() {
    for (const m of D3.all) {
      if (m.parent) m.parent.remove(m);
      m.geometry.dispose(); m.material.dispose();
      if (m.dispose) m.dispose();
    }
    D3.all = []; D3.cars = null; D3.lights = null; D3.halo = null; D3.moved = -1; D3.night = -1;
  }
  const GREENS = ['#4f9d63', '#6bb06a', '#3f8a68', '#86b85c'], PAINT = ['#d9574a', '#f0f0ea', '#3c79b8', '#e8b23c', '#4a5560'];
  const HALO_VS = 'uniform float uPx;\nvarying float vF;\nvoid main() {\n  vec4 mv = modelViewMatrix * vec4(position, 1.0);\n  gl_Position = projectionMatrix * mv;\n' +
    '  gl_PointSize = clamp(uPx * 7.0 / -mv.z, 5.0, 60.0);\n}';
  const HALO_FS = 'uniform float uNight;\nvoid main() {\n  float d = length(gl_PointCoord - 0.5) * 2.0;\n  float a = max(0.0, 1.0 - d);\n' +
    '  gl_FragColor = vec4(vec3(1.0, 0.74, 0.38) * (a * a * 0.5 + smoothstep(0.72, 0.9, a)) * uNight, 1.0);\n}';
  function build3d() {
    const T = M.gl.three, tr = [], lp = [];
    drop3();
    D3.scene = M.gl.scene; D3.ver = ver;
    for (let i = 0; i < nS; i++) (SKD[i] === 0 ? tr : lp).push(i);
    const lam = () => new T.MeshLambertMaterial({ vertexColors: true }), m4 = new T.Matrix4(), col = new T.Color();
    let P = [], C = [];
    box3(P, C, [-0.35, 0.35, 0, 2.6, -0.35, 0.35], [0.16, 0.09, 0.05]);
    gem3(T, P, C, [3.1, 0.95, 4.7, 0, 0], [1, 1, 1]);
    gem3(T, P, C, [2.1, 0.9, 6.9, 0.5, -0.3], [1.15, 1.15, 1.1]);
    const trees = inst3(T, geo3(T, P, C), lam(), tr.length, true);
    tr.forEach((i, z) => {
      const k = SZ[i];
      m4.makeRotationY(i * 2.4).scale(new T.Vector3(k, k, k)).setPosition(SX[i], 0, SY[i]);
      trees.setMatrixAt(z, m4);
      trees.setColorAt(z, col.set(GREENS[SV[i] % GREENS.length]));
    });
    P = []; C = [];
    box3(P, C, [-0.16, 0.16, 0, LAMP_H, -0.16, 0.16], [0.03, 0.05, 0.07]);
    box3(P, C, [-0.5, 0.5, LAMP_H - 0.2, LAMP_H + 0.4, -0.5, 0.5], [0.5, 0.45, 0.35]);
    const lamps = inst3(T, geo3(T, P, C), lam(), lp.length, false), at = new Float32Array(lp.length * 3);
    lp.forEach((i, z) => {
      lamps.setMatrixAt(z, m4.makeTranslation(SX[i], 0, SY[i]));
      at[z * 3] = SX[i]; at[z * 3 + 1] = LAMP_H + 0.2; at[z * 3 + 2] = SY[i];
    });
    const hg = new T.BufferGeometry();
    hg.setAttribute('position', new T.BufferAttribute(at, 3));
    D3.halo = new T.Points(hg, new T.ShaderMaterial({ uniforms: { uNight: { value: 0 }, uPx: { value: 1 } }, vertexShader: HALO_VS, fragmentShader: HALO_FS, transparent: true, depthWrite: false, blending: T.AdditiveBlending }));
    D3.halo.frustumCulled = false; D3.halo.renderOrder = 3;
    M.gl.scene.add(D3.halo);
    D3.all.push(D3.halo);
    // cars: +x is forward; the body in the car's paint, a dark cabin
    P = []; C = [];
    const h = CAR_L / 2;
    box3(P, C, [-h, h, 0.35, 1.5, -1.25, 1.25], [1, 1, 1]);
    box3(P, C, [-h * 0.6, h * 0.35, 1.5, 2.4, -1.05, 1.05], [0.07, 0.1, 0.13]);
    D3.cars = inst3(T, geo3(T, P, C), lam(), cars.length, false);
    cars.forEach((c, z) => D3.cars.setColorAt(z, col.set(PAINT[c.col % PAINT.length])));
    // their lights: two lamps each end and a fading beam on the street, added to the picture
    P = []; C = [];
    for (const s of [-0.8, 0.8]) {
      box3(P, C, [h, h + 0.2, 0.7, 1.2, s - 0.35, s + 0.35], [1, 0.9, 0.65]);
      box3(P, C, [-h - 0.2, -h, 0.7, 1.2, s - 0.35, s + 0.35], [1, 0.05, 0.03]);
    }
    const w = [0.42, 0.34, 0.2], o = [0, 0, 0];
    for (const [x, z, c] of [[h, -1, w], [h, 1, w], [h + 13, 3.4, o], [h, -1, w], [h + 13, 3.4, o], [h + 13, -3.4, o]]) { P.push(x, 0.4, z); C.push(...c); }
    D3.lights = inst3(T, geo3(T, P, C), new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending, fog: false }), cars.length, false);
    M.gl.touch(true);
  }
  // before gl.js draws: the cars' places (only when they moved) and the lamps by the hour
  function frame3d() {
    if (D3.scene !== M.gl.scene || D3.ver !== ver) build3d();
    if (F.night !== D3.night) {
      D3.night = F.night;
      D3.halo.material.uniforms.uNight.value = F.night; D3.halo.visible = F.night > 0.03;
      D3.lights.material.color.setScalar(F.night); D3.lights.visible = F.night > 0.05;
      M.gl.touch();
      D3.moved = -1;
    }
    const px = M.H / 2 * M.gl.camera.projectionMatrix.elements[5] * M.gl.renderer.getPixelRatio();   // px of a metre at 1 m from the eye
    D3.halo.material.uniforms.uPx.value = px;
    if (D3.moved === lastMove) return;
    D3.moved = lastMove;
    const A = D3.cars.instanceMatrix.array, B = D3.lights.instanceMatrix.array;
    for (const [i, c] of cars.entries()) {
      const q0 = i * 16, k = c.a * (c.night ? 1 : 1 - F.night), on = k > 0.03 ? k : 0;
      A[q0] = c.ux * on; A[q0 + 2] = c.uy * on; A[q0 + 5] = on; A[q0 + 8] = -c.uy * on; A[q0 + 10] = c.ux * on;
      A[q0 + 12] = c.x; A[q0 + 14] = c.y; A[q0 + 15] = 1;
    }
    B.set(A);
    D3.cars.instanceMatrix.needsUpdate = true; D3.lights.instanceMatrix.needsUpdate = true;
    M.gl.touch();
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
    g.globalCompositeOperation = 'source-over';   // the same light on the screen and on core's ready picture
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
    const ga = g.globalAlpha, nC = F.still ? 0 : Math.min(cars.length, 256);
    let drew = false, car = false;
    for (;;) {
      const sd = F.si < nS ? SD[SO[F.si]] : Infinity, cd = F.ci < nC ? CD[CO[F.ci]] : Infinity;
      const m = Math.min(sd, cd);
      if (m === Infinity || m >= limit) break;
      if (sd <= cd) drawStatic(g, SO[F.si++]);
      else { drawCar(g, cars[CO[F.ci++]]); car = true; }
      drew = true;
    }
    if (car) g.setTransform(F.dpr, 0, 0, F.dpr, 0, 0);   // a car draws in the ground plane's own transform
    if (drew) g.globalAlpha = ga;
  }
  function drawStatic(g, i) {
    if (SKD[i] === 2) return;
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
    g.setTransform(p * A, p * B, p * Cc, p * D, p * (q[0] - F.ox), p * (q[1] - F.oy));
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
  /* wraps M.bldAfter (look.js's, or any wrapper made before boot) ONCE, on 'boot': after building b, the props between
     b and the next building. Never re-hooked (a module that wraps after props would otherwise be wrapped back into a
     loop), and a re-entry guard breaks any cycle another wrapper could still make, whatever the script order */
  let prevAfter = null, hooked = false, inAfter = false;
  function after(g, b, s, t) {
    if (inAfter) return;
    inAfter = true;
    try {
      if (prevAfter) prevAfter(g, b, s, t);
    } finally { inAfter = false; }
    if (!F.on || !b) return;
    nextDepths();
    flush(g, b.s11n);
  }
  function hookAfter() {
    if (hooked) return;
    hooked = true;
    prevAfter = typeof M.bldAfter === 'function' && M.bldAfter !== after ? M.bldAfter : null;
    M.bldAfter = after;
  }
  // after the buildings: whatever is left (in front of the last building), then the halos of the lit lamps
  function mapLayer(g) {
    if (!F.on) return;
    flush(g, Infinity);
    const gl = F.night > 0.05 ? glow() : null;
    if (gl) {
      const ga = g.globalAlpha, op = g.globalCompositeOperation, z = F.z;
      g.globalCompositeOperation = 'source-over';   // the same light on the screen and on core's ready picture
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

  /* ---------------------------------------------------------------- the cars over the map's ready picture (core.js) ---
     The picture has the city without its cars. Each car is drawn on a small sheet of its own, what stands in front of it
     (buildings, tree crowns) is cut out of it, and the rest goes on the screen */
  const SH = { cv: null, g: null }, SHR = 52, p0 = [0, 0], p1 = [0, 0], p2 = [0, 0];
  function hides(g, b, f) {   // building b as a solid shape: its roof and the walls that face the camera
    const h = b.h * f, n = b.p.length, sg = b.sg || 1;
    g.beginPath();
    for (let i = 0; i < n; i++) { M.Pin(b.p[i][0], b.p[i][1], h, p0); if (i) g.lineTo(p0[0], p0[1]); else g.moveTo(p0[0], p0[1]); }
    g.fill();
    for (let i = 1; i < n; i++) {
      const a = b.p[i - 1], c = b.p[i];
      M.Pin(a[0], a[1], 0, p0); M.Pin(c[0], c[1], 0, p1);
      if ((p0[0] - p1[0]) * sg <= 0) continue;
      g.beginPath(); g.moveTo(p0[0], p0[1]); g.lineTo(p1[0], p1[1]);
      M.Pin(c[0], c[1], h, p2); g.lineTo(p2[0], p2[1]);
      M.Pin(a[0], a[1], h, p2); g.lineTo(p2[0], p2[1]);
      g.fill();
    }
  }
  function radOf(b) {
    if (!b.rd) b.rd = Math.max(...b.p.map((p) => Math.hypot(p[0] - b.m[0], p[1] - b.m[1])));
    return b.rd;
  }
  // what is painted after the car and may lie over it
  const inFront = [];
  function frontOf(c, len) {
    const v = depth(c.x, c.y), u = c.x * F.c - c.y * F.s, slope = F.st / Math.max(0.2, F.ct);
    inFront.length = 0;
    for (const b of M.order) {
      const dv = b.m[0] * F.s + b.m[1] * F.c - v;
      if (dv <= 0 || dv > 260) continue;
      const r = radOf(b) + len, st = M.styleOf(b.k), f = st ? st.h : 0.22;
      if (Math.abs(b.m[0] * F.c - b.m[1] * F.s - u) < r && dv < r + b.h * f * slope) inFront.push(b, f);
    }
    return v;
  }
  function crowns(g, c, v) {
    let any = false;
    g.beginPath();
    for (let i = 0; i < nS; i++) {
      if (SKD[i] !== 0 || SD[i] <= v || Math.abs(SX[i] - c.x) > 16 || Math.abs(SY[i] - c.y) > 16) continue;
      const r = Math.min(70, Math.max(3, TREE_D * 0.5 * SZ[i] * F.z)) * 0.86;
      M.Pin(SX[i], SY[i], 0, p0);
      const y = p0[1] - TREE_H * F.st * F.z;
      g.moveTo(p0[0] + r, y); g.ellipse(p0[0], y, r, r * (0.55 + 0.45 * F.ct), 0, 0, 6.2832);
      any = true;
    }
    if (any) g.fill();
  }
  function liveCar(g, c, dpr) {
    M.Pin(c.x, c.y, 0, q);
    if (off(30) || c.a < 0.03) return;
    const len = Math.min(CAR_L * 1.7, Math.max(CAR_L, 7 / F.z)), v = frontOf(c, len * 1.5), x = Math.round(q[0]) - SHR, y = Math.round(q[1]) - SHR, s = SH.g;
    s.setTransform(1, 0, 0, 1, 0, 0);
    s.globalAlpha = 1; s.globalCompositeOperation = 'source-over';
    s.clearRect(0, 0, SH.cv.width, SH.cv.height);
    F.ox = x; F.oy = y;
    drawCar(s, c);
    F.ox = 0; F.oy = 0;
    s.setTransform(dpr, 0, 0, dpr, -x * dpr, -y * dpr);
    s.globalAlpha = 1; s.globalCompositeOperation = 'destination-out'; s.fillStyle = '#000';
    for (let i = 0; i < inFront.length; i += 2) hides(s, inFront[i], inFront[i + 1]);
    crowns(s, c, v);
    g.drawImage(SH.cv, x, y, SHR * 2, SHR * 2);
  }
  function live(g, now, dpr) {
    if (!CFG.on || !S || !SKD || !cars.length) return;
    const was = { ...F }, cam = M.cam;
    F.al = 1; F.c = Math.cos(cam.r); F.s = Math.sin(cam.r); F.ct = Math.cos(cam.t); F.st = Math.sin(cam.t); F.z = cam.z; F.W = M.W; F.H = M.H; F.dpr = dpr;
    theme();
    const dt = Math.min(0.1, Math.max(0, (now - lastT) / 1000));
    lastT = now;
    if (!reduce && now < liveUntil) { stepCars(dt); lastMove = now; }
    if (!SH.cv) { SH.cv = document.createElement('canvas'); SH.g = SH.cv.getContext('2d'); }
    const side = Math.ceil(SHR * 2 * dpr);
    if (SH.cv.width !== side) { SH.cv.width = side; SH.cv.height = side; }
    const ga = g.globalAlpha;
    g.globalAlpha = 1;
    try { for (const c of cars) liveCar(g, c, dpr); } finally { g.globalAlpha = ga; Object.assign(F, was); }
  }
  PR.live = live;
  PR.F = F;

  /* ---------------------------------------------------------------- motion on demand ---------------------------------- */
  function pump() {
    if (timer) return;
    timer = setTimeout(() => {
      timer = 0;
      if (performance.now() < liveUntil && M.scene === 'map' && !document.hidden) {   // a sheet up: the map behind is a still picture
        if (M.kickLive) { M.kickLive(); } else { kick(); }
        pump();
      }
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
  under.own3d = true;   // gl.js: not a ground mark
  mapLayer.still = true;   // trees and lamps stand still: they are part of core's ready picture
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
      try {
        buildSliced((d && d.id) || (M.sv && M.sv.city));
      } catch (e) {
        if (M.report) M.report('props', e);
        reset();
      }
    });
    M.on('gl:drop', () => { drop3(); D3.scene = null; });   // gl.js gave the scene up: its meshes go too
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
