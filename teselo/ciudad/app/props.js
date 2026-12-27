/* Teselo «Ciudad» street life: trees, street lamps, squares, slow cars and people in the streets between the blocks. All are
 * cells of scape.js's sheet, drawn at the map's own angle (1.9.0; they were flat pictures seen from above).
 *
 * Streets: the city files carry blocks, not streets. The blocks' boxes (C.K x0..y1, the grid is turned to the axes)
 * are painted on a grid of ~2.5 m; a distance transform gives every free cell its distance to the nearest block; the
 * ridge of that field across a street (a cell farther from the blocks than both of its neighbours across) is the
 * street's centre line. Straight ridge runs of 40 m or more are the lanes. Trees go on the pavements of the wide
 * streets, lamps on most streets, cars drive on the right of each lane, people walk on its pavements. Where no block is
 * near (scape.js paints it green): groves, and a fountain or a kiosk in the middle of the open places.
 * With the city's real ground (M.C.G, scape.js SC.real) the lanes are its own streets, the trees stand in its parks and along the
 * streets of 12 m or more, the fountain and the kiosk on its squares; the distance field only says how near a block is.
 * Drawing: between the buildings, in the renderer's own back-to-front order (M.bldAfter is wrapped: after building b,
 * every prop in front of b and behind the next building is drawn), so a tall block hides the street behind it.
 * The lamps' pools of light go in the under layer. Night (M.look.th.winA): lamps light up, fewer cars, headlights.
 * Motion: cars and people move only for a while after the player touches the map (cfg.liveMs) at ~30 frames a second, then
 * they stop where they are (no idle animation: battery). Reduced motion: they never move.
 * Cost: what stands still is in core.js's ready picture. Over it, each frame: about 30 small pictures, culled; only the
 * ones with something in front of them take the longer way (cut out on a sheet of their own). */
(function () {
  'use strict';
  const M = window.M;
  if (!M) return;
  const PR = M.props = M.props || {};
  /* HQ may tune it: live config 'city.props' (M.B.cfg) */
  const CFG = { on: true, cars: 18, people: 14, trees: 240, parks: 620, yards: 200, lamps: 90, lamps3d: 420, liveMs: 5000, fps: 30, carNight: 0.45 };
  PR.cfg = CFG;
  PR.making = () => !!job;   // the trees and people of this city are not all in place yet (core.js jobNext)
  const kick = () => { if (M.kick) M.kick(); };
  const reduce = (() => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } })();

  /* sizes in metres (a little larger than life so they read at the home zoom, ~1 px a metre) */
  const CAR_L = 5.4, MAN_H = 2.5, TREE_R = 3.4, TREE_H = 5.2, LAMP_H = 6.8, POOL_R = 8, REC = 5;   // REC: numbers a prop takes in a list (x, y, kind, variant, size)
  const HW_MIN = 3.5, HW_MAX = 24, RUN_MIN = 40, CELLS_MAX = 420000;
  const NCOL = 5, NMAN = 6;             // colours of the cars and of the people on scape.js's sheet
  const EDGE = 72;                      // metres of country around the city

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
    bb.x0 -= EDGE; bb.y0 -= EDGE; bb.x1 += EDGE; bb.y1 += EDGE;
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
    return sorted(S);
  }
  function sorted(S) {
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
  /* static props in typed arrays: kind 0 tree / 1 lamp / 3 a fountain or a kiosk, variant, size factor, depth (for the camera's turn), order */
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
  // gap: least distance to another prop, kind, size, cap}; the variant comes from pick(R)
  function along(S0, L, o, R, grid, out, pick) {
    const nxv = -L.uy, nyv = L.ux;
    for (let side = -1; side <= 1; side += 2) {
      for (let s = o.ends + R() * o.step * 0.5; s < L.len - o.ends; s += o.step * (0.85 + R() * 0.3)) {
        if (out.length >= o.cap * REC) return;
        if (R() < o.skip) continue;
        const x = L.ax + L.ux * s + nxv * o.off * side, y = L.ay + L.uy * s + nyv * o.off * side;
        if (clearOf(S0, x, y) < o.clear || near(grid, 6, x, y, o.gap)) continue;
        put(grid, 6, x, y);
        out.push(x, y, o.kind, pick(R), o.size * (0.88 + R() * 0.24));
      }
    }
  }
  function reset() { nS = 0; cars.length = 0; lanes = []; laneTot = 0; S = null; }
  function build(id) {
    const t0 = performance.now();
    reset();
    job = null;
    const S0 = M.C && M.C.K ? streets(M.C) : null;
    if (S0) for (const x of populate(S0, id, t0)) void x;   // all its turns at once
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
    if (M.scape && M.scape.groundSoon && !M.scape.groundSoon(8)) { setTimeout(slice, 0); return; }
    try {
      if (!j.turn) j.turn = (function* () { ridges(S0, 0); yield; ridges(S0, 1); yield; yield* populate(sorted(S0), j.id, j.t0); })();
      const t0 = performance.now();
      while (performance.now() - t0 < 8) if (j.turn.next().done) { job = null; break; }
      if (job) { setTimeout(slice, 0); return; }
    } catch (e) {
      job = null;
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
      if (out.length >= CFG.lamps3d * REC || clearOf(S0, x, y) < 0.5 || near(grid, 6, x, y, 6) || nearLamp(out, x, y)) continue;
      put(grid, 6, x, y);
      out.push(x, y, 1, 0, 1);
    }
  }
  // the city in real light lights every street: also along the edges of the blocks no lane runs by
  function blockLamps(grid, lp) {
    for (const k of (M.C && M.C.K) || []) {
      const w = k.x1 - k.x0, h = k.y1 - k.y0;
      for (const e of [[k.x0, k.y0 - 2.5, 1, 0, w], [k.x0, k.y1 + 2.5, 1, 0, w], [k.x0 - 2.5, k.y0, 0, 1, h], [k.x1 + 2.5, k.y0, 0, 1, h]]) edgeLamps(S, e, grid, lp);
    }
  }
  function nearLamp(out, x, y) {
    for (let i = 0; i < out.length; i += REC) if (Math.abs(out[i] - x) + Math.abs(out[i + 1] - y) < 20) return true;
    return false;
  }
  /* the open ground: points of a loose grid farther from every block than a street is wide -> [[x, y, metres to a block]] */
  function openGround(S0) {
    const out = [], far = (M.scape ? M.scape.STREET : 11) + 4, r = rng(11);
    for (let y = S0.oy + 6; y < S0.oy + (S0.ny - 2) * S0.g; y += 11) {
      for (let x = S0.ox + 6; x < S0.ox + (S0.nx - 2) * S0.g; x += 11) {
        const X = x + r() * 7, Y = y + r() * 7, d = clearOf(S0, X, Y);
        if (d > far && d < 1000) out.push([X, Y, d]);
      }
    }
    return out;
  }
  // at most n of them, from the whole list
  const thin = (l, n) => { const step = Math.max(1, l.length / n); return Array.from({ length: Math.min(n, l.length) }, (_, i) => l[Math.floor(i * step)]); };
  // a fountain or a kiosk in the middle of the open places between blocks, the nearest to the city's centre first; six at most
  function squares(open, grid, out) {
    const c = M.ctr || [0, 0], l = open.filter((o) => o[2] > 17 && o[2] < 44).sort((a, b) => Math.hypot(a[0] - c[0], a[1] - c[1]) - 6 * a[2] - Math.hypot(b[0] - c[0], b[1] - c[1]) + 6 * b[2]);
    for (const [x, y] of l) {
      if (out.length >= 6 * REC) return;
      let free = true;
      for (let i = 0; i < out.length; i += REC) if (Math.hypot(out[i] - x, out[i + 1] - y) < 150) free = false;
      if (!free) continue;
      for (const [u, v] of [[0, 0], [5, 0], [-5, 0], [0, 5], [0, -5]]) put(grid, 6, x + u, y + v);   // no tree on it
      out.push(x, y, 3, (out.length / REC) % 2, 1);
    }
  }
  // trees in groups, not in rows: some 60 m squares have many, others few
  function groves(open, R, grid, out, tree) {
    const most = out.length / REC + CFG.parks, p = Math.min(0.6, 1.3 * CFG.parks / Math.max(1, open.length)), rnd = M.scape ? M.scape.rnd : () => 0.6;
    for (const [x, y] of open) {
      if (out.length / REC >= most) return;
      const thick = rnd(Math.floor(x / 60), Math.floor(y / 60)) > 0.45 ? 1.5 : 0.3;
      if (R() > p * thick || near(grid, 6, x, y, 5.5)) continue;
      put(grid, 6, x, y);
      out.push(x, y, 0, tree(R), 1.05 + R() * 0.55);
    }
  }
  // the blocks' inner gardens: inside the outline of the block, clear of its houses
  function gardens(R, grid, out, tree) {
    const SC = M.scape, C = M.C, most = out.length / REC + CFG.yards;
    if (!SC || !C) return;
    for (const k of C.K) {
      const h = SC.ring(k.i), bs = (k.b || []).map((i) => C.B[i]).filter((b) => b && b.p);
      for (let t = 0; h.length > 3 && t < 7; t++) {
        const x = k.x0 + (k.x1 - k.x0) * R(), y = k.y0 + (k.y1 - k.y0) * R();
        if (out.length / REC >= most) return;
        if (!SC.inside(h, x, y) || near(grid, 6, x, y, 5) || bs.some((b) => SC.inside(b.p, x, y) || SC.edgeDist(b.p, x, y) < 3)) continue;
        put(grid, 6, x, y);
        out.push(x, y, 0, R() < 0.3 ? 5 : tree(R), 0.7 + R() * 0.2);
      }
    }
  }
  /* ---- the same from the real ground (scape.js SC.real, M.C.G) ---- */
  // its streets as lanes: hw = from the middle to the far side of the pavement; ped: people only
  function realLanes(R) {
    const w = (M.scape && M.scape.WALK) || 3;
    return R.runs.filter((u) => u.len >= RUN_MIN).map((u) => ({ ax: u.ax, ay: u.ay, bx: u.bx, by: u.by, ux: u.ux, uy: u.uy, len: u.len, w: u.w, ped: u.w <= 5, hw: u.w / 2 + (u.w <= 5 ? 1 : w) })).sort((a, b) => b.len - a.len);
  }
  const pairs = (a) => { const o = []; for (let i = 0; i + 1 < a.length; i += 2) o.push([a[i] / 10, a[i + 1] / 10]); if (o.length) o.push(o[0]); return o; };
  function boxed(p) {
    const r = { p, x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9 };
    for (const [x, y] of p) { r.x0 = Math.min(r.x0, x); r.y0 = Math.min(r.y0, y); r.x1 = Math.max(r.x1, x); r.y1 = Math.max(r.y1, y); }
    return r;
  }
  const holds = (l, x, y) => l.some((q) => x > q.x0 && x < q.x1 && y > q.y0 && y < q.y1 && M.scape.inside(q.p, x, y));
  // points of a loose grid inside the parks, off their streets and out of the water -> [[x, y, metres to the park's edge, at most 24]]
  function parkGround(D) {
    const out = [], r = rng(11), wet = D.w.map((a) => boxed(pairs(a)));
    for (const q of D.g.map((a) => boxed(pairs(a)))) {
      for (let y = q.y0 + 2; y < q.y1; y += 9) {
        for (let x = q.x0 + 2; x < q.x1; x += 9) {
          const X = x + r() * 6, Y = y + r() * 6;
          if (!M.scape.inside(q.p, X, Y) || M.scape.roadGap(X, Y) < 2.6 || holds(wet, X, Y)) continue;
          const d = M.scape.edgeDist(q.p, X, Y);
          if (d > 1.6) out.push([X, Y, Math.min(24, d)]);
        }
      }
    }
    return out;
  }
  // a fountain or a kiosk in the middle of the real squares, the largest first; six at most
  function realSquares(D, grid, out) {
    const l = D.s.map((a) => boxed(pairs(a))).filter((q) => q.x1 - q.x0 > 22 && q.y1 - q.y0 > 22).sort((a, b) => (b.x1 - b.x0) * (b.y1 - b.y0) - (a.x1 - a.x0) * (a.y1 - a.y0));
    for (const q of l) {
      if (out.length >= 6 * REC) return;
      const x = (q.x0 + q.x1) / 2, y = (q.y0 + q.y1) / 2;
      if (!M.scape.inside(q.p, x, y) || M.scape.edgeDist(q.p, x, y) < 9 || M.scape.roadGap(x, y) < 7 || clearOf(S, x, y) < 7) continue;
      for (const [u, v] of [[0, 0], [5, 0], [-5, 0], [0, 5], [0, -5]]) put(grid, 6, x + u, y + v);
      out.push(x, y, 3, (out.length / REC) % 2, 1);
    }
  }
  // -> { lanes, open: where trees may stand in groups, lawn: patches of another green }
  function realGround(R) {
    const D = M.C.G, park = parkGround(D);
    let open = park;
    if (D.c) {                            // where the sea is, nobody knows: that meadow keeps its trees, off the streets and the water
      const wet = D.w.map((a) => boxed(pairs(a)));
      open = park.concat(openGround(S).filter(([x, y]) => M.scape.roadGap(x, y) > 3 && !holds(wet, x, y)));
    }
    return { lanes: realLanes(R), open, lawn: thin(park.filter((o) => o[2] > 7), 200).map((o) => [o[0], o[1], o[2] - 3]) };
  }
  /* the kinds of tree: four round ones (one with oranges) and a fifth by the place: palms where it is warm, else cypresses */
  const HIGH = new Set(['bogota', 'lapaz', 'quito', 'mexico', 'puebla', 'guatemala', 'queretaro']);   // warm on the globe, cool on their mountains
  let TREES = [];
  function treePick() {
    const w = M.look && M.look.where ? M.look.where() : null, warm = !!w && Math.abs(w[0]) < 39.7 && !HIGH.has(M.sv && M.sv.city), p = warm ? 0.3 : 0.14;
    TREES = ['tree0', 'tree1', 'tree2', 'tree3', warm ? 'palm' : 'cypress', 'bush'];
    return (r) => (r() < p ? 4 : Math.floor(r() * 4));
  }
  const PLACE = ['fountain', 'kiosk'];
  // trees, lamps, cars and people on a city's lanes (deterministic per city id)
  function* populate(S0, id, t0) {   // in turns: slice()
    S = S0;
    const R = rng(seedOf(id)), real = !M.old && M.scape && M.scape.real ? M.scape.real() : null, G = real ? realGround(real) : null;
    yield;
    lanes = G ? G.lanes : S.lanes;
    const grid = new Map(), tr = [], lp = [], sq = [], tree = treePick();
    // the squares, then the lamps (sparse, on most streets), then the trees: the wide streets (the avenues first: lanes are
    // longest first), the open ground, the blocks' inner gardens
    const treeO = { off: 0, step: 12, skip: 0.25, ends: 9, clear: 1.4, gap: 4.6, kind: 0, size: 0.66, cap: CFG.trees };
    const lampO = { off: 0, step: 30, skip: 0.15, ends: 8, clear: 0.6, gap: 3, kind: 1, size: 1, cap: Math.max(CFG.lamps, CFG.lamps3d) };
    const bare = M.old ? [] : null, open = bare || (G ? G.open : openGround(S));
    if (G) realSquares(M.C.G, grid, sq); else squares(open, grid, sq);
    for (const L of lanes.filter((l) => l.hw >= 4)) { lampO.off = L.hw - 1.1; along(S, L, lampO, R, grid, lp, () => 0); }
    yield;
    for (const L of lanes.filter((l) => (G ? l.w >= 12 : l.hw >= 6.5))) { treeO.off = L.hw - 2.1; along(S, L, treeO, R, grid, tr, tree); }
    yield;
    groves(open, R, grid, tr, tree);
    yield;
    gardens(R, grid, tr, tree);
    yield;
    blockLamps(grid, lp);
    yield;
    if (M.scape) M.scape.streets(lanes, G ? G.lawn : thin(open.filter((o) => o[2] > 24), 260).map((o) => [o[0], o[1], Math.min(24, o[2] - 12)]));
    const all = [...tr, ...sq, ...lp], first = (tr.length + sq.length) / REC;
    nS = all.length / REC;
    SX = new Float32Array(nS); SY = new Float32Array(nS); SKD = new Uint8Array(nS); SV = new Uint8Array(nS);
    SZ = new Float32Array(nS); SD = new Float32Array(nS); SO = new Uint16Array(nS);
    for (let i = 0; i < nS; i++) {
      const q = i * REC;
      SX[i] = all[q]; SY[i] = all[q + 1]; SKD[i] = i >= first + CFG.lamps ? 2 : all[q + 2];   // kind 2: a lamp only the city in real light shows (the painted map keeps its budget)
      SV[i] = all[q + 3]; SZ[i] = all[q + 4]; SO[i] = i;
    }
    // cars: lanes picked by length; one speed per lane and direction (no car runs through the one ahead)
    laneW = new Float32Array(lanes.length);
    lanes.forEach((L, i) => { laneTot += L.len; laneW[i] = laneTot; });
    const nC = Math.min(CFG.cars, Math.round(laneTot / 70)), nP = Math.min(CFG.people, Math.round(laneTot / 60));
    for (let i = 0; i < nC + nP; i++) {
      const man = i >= nC, c = { man, l: 0, dir: 1, s: 0, v: 6, col: Math.floor(R() * (man ? NMAN : NCOL)), side: R() < 0.5 ? 1 : -1, night: R() < CFG.carNight, x: 0, y: 0, ux: 1, uy: 0, a: 0, d: 0 };
      cars.push(c);
      spawn(c, R, true);
    }
    rOrd = Number.NaN;
    buildMs = Math.round(performance.now() - t0);
    M.emit('props:ready', { id });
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
    if (c.man) return true;
    for (const o of cars) if (o !== c && !o.man && o.l === l && o.dir === dir && Math.abs(o.s - s) < 11) return false;
    return true;
  }
  // a car onto a lane (at load: anywhere along it; later: at its start, after a gap from the car ahead)
  function spawn(c, R, anywhere) {
    c.a = 0;
    if (!lanes.length) return;
    for (let tries = 0; tries < 6; tries++) {
      const l = laneAt(R() * laneTot), L = lanes[l], dir = R() < 0.5 ? 1 : -1, s = anywhere ? R() * L.len : 0;
      if ((L.ped && !c.man) || !freeAt(c, l, dir, s)) continue;
      c.l = l; c.dir = dir; c.s = s; c.v = c.man ? 1 + c.col * 0.12 : laneSpeed(l, dir);
      place(c);
      return;
    }
  }
  // world position, heading and fade of a car from its lane and distance (it drives on the right); a person: on a pavement
  function place(c) {
    const L = lanes[c.l];
    if (!L) return;
    const off = c.man ? Math.max(1, L.hw - 1.7) * c.side : Math.min(2.6, L.hw * 0.34), ux = L.ux * c.dir, uy = L.uy * c.dir;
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
  const F = { on: false, c: 1, s: 0, ct: 1, st: 0, z: 1, al: 1, night: 0, si: 0, ci: 0, W: 0, H: 0, still: false };
  let lastMove = 0, rOrd = Number.NaN, lastT = 0, liveUntil = 0, timer = 0;
  const CO = new Uint8Array(256), CD = new Float32Array(256);
  const bySD = (a, b) => SD[a] - SD[b];
  const depth = (x, y) => x * F.s + y * F.c;
  function onMap() { return M.scene === 'map' || (M.scene === 'sheet' && M.under === 'map'); }
  function theme() {
    const th = M.look && M.look.th;
    F.night = th && typeof th.winA === 'number' ? th.winA : 0;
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
    if (!CFG.on || !M.C || !S || job || !M.cam || !M.Pin) return;
    const cam = M.cam, fl = Math.sin(cam.t) / Math.sin(0.92), hide = !!M.cur;
    if (hide && fl < 0.05) return;
    F.al = hide ? Math.min(1, fl * 1.2) : 1;
    F.c = Math.cos(cam.r); F.s = Math.sin(cam.r); F.ct = Math.cos(cam.t); F.st = Math.sin(cam.t); F.z = cam.z;
    F.W = M.W; F.H = M.H;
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
  // under the buildings: at night, the lamps' pools of light
  function under(g, now) {
    begin(now);
    if (!F.on) return;
    if (M.light && M.light.on) { F.on = false; return; }   // it has its own
    const ga = g.globalAlpha;
    if (F.night > 0.03) pools(g);
    g.globalAlpha = ga;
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
    let drew = false;
    for (;;) {
      const sd = F.si < nS ? SD[SO[F.si]] : Infinity, cd = F.ci < nC ? CD[CO[F.ci]] : Infinity;
      const m = Math.min(sd, cd);
      if (m === Infinity || m >= limit) break;
      if (sd <= cd) drawStatic(g, SO[F.si++]);
      else drawCar(g, cars[CO[F.ci++]]);
      drew = true;
    }
    if (drew) g.globalAlpha = ga;
  }
  function drawStatic(g, i) {
    if (SKD[i] === 2) return;
    const z = F.z;
    M.Pin(SX[i], SY[i], 0, q);
    if (SKD[i] !== 1) {
      g.globalAlpha = F.al;
      if (M.scape) M.scape.sprite(g, SKD[i] === 3 ? PLACE[SV[i]] : TREES[SV[i]], q[0], q[1], SZ[i]);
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
  // how large it is drawn: from afar a little larger than life, or nobody would see it
  const sizeOf = (c) => (c.man ? Math.min(2.2, Math.max(1, 5.5 / (MAN_H * F.z))) : Math.min(1.7, Math.max(1, 9 / (CAR_L * F.z))));
  function drawCar(g, c) {
    const SC = M.scape, a = F.al * c.a * (c.night ? 1 : 1 - F.night * 0.85) * (SC ? SC.flat() : 0);
    if (a < 0.03) return;
    M.Pin(c.x, c.y, 0, q);
    if (off(30)) return;
    const k = sizeOf(c);
    g.globalAlpha = a;
    if (!c.man && F.night > 0.05) {                          // its light on the road ahead
      const gl = glow(), r = 6 * k * F.z;
      M.Pin(c.x + c.ux * 6 * k, c.y + c.uy * 6 * k, 0, q2);
      g.globalAlpha = a * F.night * 0.75;
      if (gl) g.drawImage(gl, q2[0] - r, q2[1] - r * F.ct, r * 2, r * 2 * F.ct);
      g.globalAlpha = a;
    }
    SC.sprite(g, c.man ? 'man' + c.col : 'car' + c.col + SC.carDir(c.ux, c.uy), q[0], q[1], k);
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
     The picture has the city without its cars and people. One with nothing in front of it goes straight on the screen; any other
     is drawn on a small sheet of its own, what stands in front (buildings, tree crowns) is cut out of it, and the rest goes on */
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
  let inFront = [];
  function frontOf(c, len) {
    const v = depth(c.x, c.y), u = c.x * F.c - c.y * F.s, slope = F.st / Math.max(0.2, F.ct), key = M.C, o = c.fr;
    if (o && o.key === key && o.r === M.cam.r && o.t === M.cam.t && Math.abs(o.x - c.x) + Math.abs(o.y - c.y) < 1.5 && performance.now() - o.at < 2000) { inFront = o.l; return v; }
    const l = [];
    for (const b of M.order) {
      const dv = b.m[0] * F.s + b.m[1] * F.c - v;
      if (dv <= 0 || dv > 260) continue;
      const r = radOf(b) + len, st = M.styleOf(b.k), f = st ? st.h : 0.22;
      if (Math.abs(b.m[0] * F.c - b.m[1] * F.s - u) < r && dv < r + b.h * f * slope) l.push(b, f);
    }
    c.fr = { key, r: M.cam.r, t: M.cam.t, x: c.x, y: c.y, at: performance.now(), l };
    inFront = l;
    return v;
  }
  // the trees in front of it -> how many (g = null only counts)
  function crowns(g, c, v) {
    let n = 0;
    if (g) g.beginPath();
    for (let i = 0; i < nS; i++) {
      if (SKD[i] !== 0 || SD[i] <= v || SV[i] > 3 || Math.abs(SX[i] - c.x) > 16 || Math.abs(SY[i] - c.y) > 16) continue;
      n++;
      if (!g) continue;
      const r = TREE_R * SZ[i] * F.z;
      M.Pin(SX[i], SY[i], 0, p0);
      const y = p0[1] - TREE_H * SZ[i] * F.st * F.z;
      g.moveTo(p0[0] + r, y); g.arc(p0[0], y, r, 0, 6.2832);
    }
    if (g && n) g.fill();
    return n;
  }
  function liveCar(g, c, dpr) {
    M.Pin(c.x, c.y, 0, q);
    if (off(30) || c.a < 0.03) return;
    const v = frontOf(c, c.man ? 3 : CAR_L * 1.7);
    if (!inFront.length && !crowns(null, c, v)) { drawCar(g, c); return; }
    const x = Math.round(q[0]) - SHR, y = Math.round(q[1]) - SHR, s = SH.g;
    s.setTransform(1, 0, 0, 1, 0, 0);
    s.globalAlpha = 1; s.globalCompositeOperation = 'source-over';
    s.clearRect(0, 0, SH.cv.width, SH.cv.height);
    s.setTransform(dpr, 0, 0, dpr, -x * dpr, -y * dpr);
    drawCar(s, c);
    s.globalAlpha = 1; s.globalCompositeOperation = 'destination-out'; s.fillStyle = '#000';
    for (let i = 0; i < inFront.length; i += 2) hides(s, inFront[i], inFront[i + 1]);
    crowns(s, c, v);
    g.globalAlpha = 1;
    g.drawImage(SH.cv, x, y, SHR * 2, SHR * 2);
  }
  function live(g, now, dpr) {
    if (!CFG.on || !S || !SKD || !cars.length || !M.scape) return;
    const was = { ...F }, cam = M.cam;
    F.al = 1; F.c = Math.cos(cam.r); F.s = Math.sin(cam.r); F.ct = Math.cos(cam.t); F.st = Math.sin(cam.t); F.z = cam.z; F.W = M.W; F.H = M.H;
    M.scape.aim(dpr);
    theme();
    const dt = Math.min(0.1, Math.max(0, (now - lastT) / 1000));
    lastT = now;
    if (!reduce && now < liveUntil) { stepCars(dt); lastMove = now; }
    if (!SH.cv) { SH.cv = document.createElement('canvas'); SH.g = SH.cv.getContext('2d'); }
    const side = Math.ceil(SHR * 2 * dpr);
    if (SH.cv.width !== side) { SH.cv.width = side; SH.cv.height = side; }
    const ga = g.globalAlpha;
    try { for (const c of cars) liveCar(g, c, dpr); } finally { g.globalAlpha = ga; Object.assign(F, was); }
  }
  if (M.on) M.on('rest', () => { if (SH.cv) SH.cv.width = SH.cv.height = 0; });   // made again by the next car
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
  // a phone that saves battery (game/rest.js, of the page this one is in)
  function saving() {
    try { return !!window.parent.TzRest.poor(); } catch (e) { return false; }   // opened by itself: nobody to ask
  }
  function wake(ms) {
    if (reduce || !CFG.on || M.body === 'light' || saving()) return;   // nothing moves in the street there
    liveUntil = Math.max(liveUntil, performance.now() + (ms || CFG.liveMs));   // 1.9.0 L10 I7.6: five seconds after the last touch the city is still, in either light
    pump();
  }

  /* ---------------------------------------------------------------- wiring ----------------------------------------- */
  function readCfg() {
    try {
      if (M.B && typeof M.B.cfg === 'function') Object.assign(CFG, M.B.cfg('city.props', CFG));
    } catch (e) { /* the shipped numbers stay */ }
    if (M.old) Object.assign(CFG, { cars: Math.min(CFG.cars, 22), people: 0, parks: 0, yards: 0 });           // the map of 1.8.1
    else if (M.tier === 'mid') Object.assign(CFG, { cars: Math.min(CFG.cars, 10), people: Math.min(CFG.people, 5), parks: Math.min(CFG.parks, 260), yards: Math.min(CFG.yards, 80) });
    if (M.body === 'light') Object.assign(CFG, { cars: 0, people: 0 });
  }
  under.own3d = true;   // not a mark on the ground (core.js, light/engine.js)
  under.still = true;   // the lamps' light is in core's ready picture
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
  PR.items = () => ({ n: nS, x: SX, y: SY, kind: SKD, v: SV, size: SZ, cars });   // light/city.js, light/engine.js
  // the cars drive for a while after the last touch (light/engine.js, once a frame) -> did they move
  PR.step = (now) => {
    const dt = Math.min(0.1, Math.max(0, (now - lastT) / 1000));
    lastT = now;
    if (reduce || now >= liveUntil || !(onMap() || M.scene === 'walk')) return false;
    stepCars(dt); lastMove = now;
    return true;
  };
  PR.under = under;
  PR.after = after;
  if (Array.isArray(M.loaded)) M.loaded.push('props');
})();
