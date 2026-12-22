/* fx.js (S16, Teselo 1.5.0 «Ciudad»): the mosaic comes apart and goes back together.
 * When a block changes hands, each of its buildings breaks into tesserae (thin tiles) thrown out from the capture point
 * with rigid-body physics (gravity, tumbling, bounces and friction on the street). Then every tile turns over in the air
 * and flies back to its place showing the new owner's colour on its other face, floor by floor, the building squashing
 * and stretching as each floor lands. A new floor drops onto the roof as a ring of tiles; a bomb in the duel throws the
 * squares it clears as debris.
 * One solver for both backends (metres, h up, fixed step 1/60, typed arrays, nothing allocated per frame):
 *   2D: the canvas map; each tile's 4 corners projected like core's P, the rebuilt building drawn in its depth slot
 *   3D: S14's three.js scene (M.gl), one InstancedMesh of tiles (see gl3d below)
 * Off: HQ city.fx = false, prefers-reduced-motion, a phone under 40 fps (core's own rise plays instead).
 * Public: M.fx.{capture(k, done) -> bool, lost(k), floor(k), bomb(x, y, w, col), demo(kind), busy(), stats(), cfg} */
(function () {
  'use strict';
  const M = window.M;
  if (!M) return;
  M.fx = M.fx || {};
  const FX = M.fx;
  if (M.loaded) M.loaded.push('fx');

  const CFG = {
    on: true,
    tiles: 300,     // 2D tiles for one capture
    tiles3d: 600,   // 3D tiles for one capture
    shatter: 1050,  // ms of physics before the tiles fly home
    fly: 520,       // ms of one tile's flight home
    gap: 110,       // ms between two floors landing, at most
    stack: 640,     // ms for all the floors of one building, at most
    spread: 220,    // ms between the first and the last building of a block starting to rebuild
    settle: 420,    // ms after the last floor
    g: 34,          // gravity m/s² (stylised: a 20 m building's tiles are on the street in about a second)
    minFps: 40,
    ms: 2,          // own budget per frame
  };
  FX.cfg = CFG;
  const reduce = (() => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } })();   // old WebView: motion on

  /* ================================================================ the tile pool ======================== */
  const N = 640, NS = 5;                     // tiles; shade levels per colour
  const PX = new Float32Array(N * 3), VX = new Float32Array(N * 3), WX = new Float32Array(N * 3);
  const QX = new Float32Array(N * 4), SQ = new Float32Array(N * 4), TQ = new Float32Array(N * 4);
  const S0 = new Float32Array(N * 3), TP = new Float32Array(N * 3), NO = new Float32Array(N * 3);
  const HX = new Float32Array(N), HY = new Float32Array(N), LF = new Float32Array(N);
  const TW = new Float32Array(N), TS = new Float32Array(N), TA = new Float32Array(N), TL = new Float32Array(N);
  const ST = new Uint8Array(N), C0 = new Uint8Array(N), C1 = new Uint8Array(N), SL = new Uint8Array(N), BI = new Uint16Array(N);
  const KEY = new Uint16Array(N), ORD = new Uint16Array(N), SXY = new Float32Array(N * 8);
  const CNT = new Uint16Array(32 * NS + 1), BEG = new Uint16Array(32 * NS + 1);
  // states: 0 off, 1 physics (still until TW), 2 flying home, 3 at its place until its floor lands (TL), 4 dropping (a new floor)
  const OFF = 0, PHYS = 1, FLY = 2, HOLD = 3, DROP = 4;
  const REST = 0.28, MU = 0.62, DT = 1 / 60;
  let top = 0;                                // the next free tile (effects take contiguous ranges)

  // a cheap repeatable random per tile (no Math.random in the hot loop, same look on every run)
  const hash = (i, s) => { const x = Math.sin(i * 12.9898 + s * 78.233) * 43758.5453; return x - Math.floor(x); };

  /* ================================================================ quaternions ========================== */
  const AX = new Float32Array(3), AY = new Float32Array(3), AZ = new Float32Array(3);
  // the tile's local axes (x along the wall, y up the wall, z = its front face's normal) from its quaternion
  function axes(q, o) {
    const x = q[o], y = q[o + 1], z = q[o + 2], w = q[o + 3];
    AX[0] = 1 - 2 * (y * y + z * z); AX[1] = 2 * (x * y + z * w); AX[2] = 2 * (x * z - y * w);
    AY[0] = 2 * (x * y - z * w); AY[1] = 1 - 2 * (x * x + z * z); AY[2] = 2 * (y * z + x * w);
    AZ[0] = 2 * (x * z + y * w); AZ[1] = 2 * (y * z - x * w); AZ[2] = 1 - 2 * (x * x + y * y);
  }
  // quaternion of the rotation whose columns are the axes bx, by, bz (rotation matrix -> quaternion)
  function quatOf(out, o, bx, by, bz) {
    const m00 = bx[0], m10 = bx[1], m20 = bx[2], m01 = by[0], m11 = by[1], m21 = by[2], m02 = bz[0], m12 = bz[1], m22 = bz[2];
    const tr = m00 + m11 + m22;
    let s;
    if (tr > 0) {
      s = Math.sqrt(tr + 1) * 2;
      out[o + 3] = 0.25 * s; out[o] = (m21 - m12) / s; out[o + 1] = (m02 - m20) / s; out[o + 2] = (m10 - m01) / s;
    } else if (m00 > m11 && m00 > m22) {
      s = Math.sqrt(1 + m00 - m11 - m22) * 2;
      out[o + 3] = (m21 - m12) / s; out[o] = 0.25 * s; out[o + 1] = (m01 + m10) / s; out[o + 2] = (m02 + m20) / s;
    } else if (m11 > m22) {
      s = Math.sqrt(1 + m11 - m00 - m22) * 2;
      out[o + 3] = (m02 - m20) / s; out[o] = (m01 + m10) / s; out[o + 1] = 0.25 * s; out[o + 2] = (m12 + m21) / s;
    } else {
      s = Math.sqrt(1 + m22 - m00 - m11) * 2;
      out[o + 3] = (m10 - m01) / s; out[o] = (m02 + m20) / s; out[o + 1] = (m12 + m21) / s; out[o + 2] = 0.25 * s;
    }
  }
  function normQ(q, o) {
    const l = Math.hypot(q[o], q[o + 1], q[o + 2], q[o + 3]) || 1;
    q[o] /= l; q[o + 1] /= l; q[o + 2] /= l; q[o + 3] /= l;
  }

  /* ================================================================ the solver =========================== *
   * Each tile is a thin plate (half sizes HX, HY, mass 1, inertia of a plate taken as isotropic). Semi-implicit Euler,
   * then the 4 corners against the street (h = 0): normal impulse with restitution, Coulomb friction, position fix. */
  function contact(i, rx, ry, rz, pen) {
    const o = i * 3, invI = 3 / (HX[i] * HX[i] + HY[i] * HY[i] + 0.01);
    const w0 = WX[o], w1 = WX[o + 1], w2 = WX[o + 2];
    const vx = VX[o] + w1 * rz - w2 * ry, vy = VX[o + 1] + w2 * rx - w0 * rz, vz = VX[o + 2] + w0 * ry - w1 * rx;
    PX[o + 2] += pen * 0.8;
    if (vz >= 0) return;
    const j = -(1 + REST) * vz / (1 + invI * (rx * rx + ry * ry));
    VX[o + 2] += j; WX[o] += invI * j * ry; WX[o + 1] -= invI * j * rx;
    const tl = Math.hypot(vx, vy);
    if (tl < 1e-4) return;
    const tx = vx / tl, ty = vy / tl, cx = -rz * ty, cy = rz * tx, cz = rx * ty - ry * tx;
    const jt = Math.min(MU * j, tl / (1 + invI * (cx * cx + cy * cy + cz * cz)));
    VX[o] -= jt * tx; VX[o + 1] -= jt * ty;
    WX[o] -= jt * invI * cx; WX[o + 1] -= jt * invI * cy; WX[o + 2] -= jt * invI * cz;
  }
  function ground(i) {
    const o = i * 3;
    axes(QX, i * 4);
    for (let c = 0; c < 4; c++) {
      const sx = (c & 1 ? 1 : -1) * HX[i], sy = (c & 2 ? 1 : -1) * HY[i];
      const rx = AX[0] * sx + AY[0] * sy, ry = AX[1] * sx + AY[1] * sy, rz = AX[2] * sx + AY[2] * sy;
      const z = PX[o + 2] + rz;
      if (z < 0) contact(i, rx, ry, rz, -z);
    }
  }
  function spin(i, dt) {
    const o = i * 3, q = i * 4, w0 = WX[o], w1 = WX[o + 1], w2 = WX[o + 2], h = 0.5 * dt;
    const x = QX[q], y = QX[q + 1], z = QX[q + 2], w = QX[q + 3];
    QX[q] = x + h * (w0 * w + w1 * z - w2 * y);
    QX[q + 1] = y + h * (w1 * w + w2 * x - w0 * z);
    QX[q + 2] = z + h * (w2 * w + w0 * y - w1 * x);
    QX[q + 3] = w - h * (w0 * x + w1 * y + w2 * z);
    normQ(QX, q);
  }
  function stepTile(i, dt) {
    const o = i * 3, drag = 1 - 0.12 * dt;
    VX[o + 2] -= CFG.g * dt;
    VX[o] *= drag; VX[o + 1] *= drag; VX[o + 2] *= drag;
    WX[o] *= 0.996; WX[o + 1] *= 0.996; WX[o + 2] *= 0.996;
    PX[o] += VX[o] * dt; PX[o + 1] += VX[o + 1] * dt; PX[o + 2] += VX[o + 2] * dt;
    spin(i, dt);
    if (PX[o + 2] < HX[i] + HY[i]) ground(i);                            // only near the street
    // resting on the street: let it lie still (no jitter, no cost)
    if (PX[o + 2] < HX[i] + HY[i] && VX[o] * VX[o] + VX[o + 1] * VX[o + 1] + VX[o + 2] * VX[o + 2] < 0.06 && WX[o] * WX[o] + WX[o + 1] * WX[o + 1] + WX[o + 2] * WX[o + 2] < 0.3) SL[i] = 1;
  }

  /* ================================================================ effects ============================== */
  // at most 4 at once (a street run captures blocks in a row); each owns tiles [a, a + n)
  const EF = [];
  for (let s = 0; s < 4; s++) EF.push({ on: false, kind: '', k: null, t0: 0, a: 0, n: 0, end: 0, done: null, hide: false, bl: [], q: null, R: [], T0: [], gap: [], pal: [], sh: [], wall: [], pts: [], cx: 0, cy: 0 });
  let NK = 0, hide = new Uint8Array(0), refs = [], hookCol = [], hookMine = new Uint8Array(0), hookH = new Float32Array(0);
  function active() {
    for (const e of EF) if (e.on) return true;
    return false;
  }
  function freeSlot() {
    for (const e of EF) if (!e.on) return e;
    return null;
  }

  // the colour core draws a building with (st = the block's style of this frame)
  const colourOf = (b, col, mine, base) => col || (mine && b.c) || base || '#dcd5c7';
  // 3D lights the hour itself: the colours before look.js tints them (b.c0 = a tile's own colour, grey = the free cream)
  function raw3(b, col, mine, k) {
    if (typeof col === 'string' && col.charAt(0) === '#') return col;
    if (mine) return b.c0 || b.c || '#86a8d8';
    return k.lm ? '#ecc77e' : '#dcd5c7';
  }
  function palIdx(e, col) {
    let i = e.pal.indexOf(col);
    if (i < 0 && e.pal.length < 32) { e.pal.push(col); i = e.pal.length - 1; }
    return Math.max(0, i);
  }
  const SHADE = [0.56, 0.7, 0.83, 0.95, 1.06];
  function shades(e) {
    e.sh.length = 0;
    for (const c of e.pal) for (const f of SHADE) e.sh.push(M.shade ? M.shade(c, f) : c);
  }
  function buildingsOf(k) {
    const out = [], B = M.C && M.C.B;
    for (const bi of k.b || []) {
      const b = B && B[bi];
      if (b && b.p && b.p.length > 2) out.push(b);
    }
    return out;
  }
  function signedArea(p) {
    let a = 0;
    for (let i = 1; i < p.length; i++) a += p[i - 1][0] * p[i][1] - p[i][0] * p[i - 1][1];
    return a / 2;
  }
  function inside(p, x, y) {
    let c = false;
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
      const a = p[i], b = p[j];
      if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c;
    }
    return c;
  }
  function bbox(p) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const q of p) { x0 = Math.min(x0, q[0]); y0 = Math.min(y0, q[1]); x1 = Math.max(x1, q[0]); y1 = Math.max(y1, q[1]); }
    return [x0, y0, x1, y1];
  }
  const rowsOf = (H, s) => Math.max(1, Math.round(H / s));
  function countFor(bl, H, s, roof) {
    let n = 0;
    bl.forEach((b, q) => {
      let cols = 0;
      for (let i = 1; i < b.p.length; i++) cols += Math.max(1, Math.round(Math.hypot(b.p[i][0] - b.p[i - 1][0], b.p[i][1] - b.p[i - 1][1]) / s));
      n += cols * rowsOf(H[q], s);
      if (roof) n += Math.max(0, Math.abs(signedArea(b.p)) / (s * s));
    });
    return n;
  }
  // the tile size that fits the budget (tiles a little taller than wide read as tesserae)
  function tileSize(bl, H, budget, roof) {
    let area = 0;
    bl.forEach((b, q) => {
      let per = 0;
      for (let i = 1; i < b.p.length; i++) per += Math.hypot(b.p[i][0] - b.p[i - 1][0], b.p[i][1] - b.p[i - 1][1]);
      area += per * H[q] + (roof ? Math.abs(signedArea(b.p)) : 0);
    });
    let s = Math.max(1.4, Math.sqrt(area / Math.max(1, budget)));
    for (let it = 0; it < 12 && countFor(bl, H, s, roof) > budget; it++) s *= 1.1;
    return s;
  }

  /* tile emission: the slot (its place on the new building) in TP / TQ, the start in PX / QX */
  const BX = new Float32Array(3), BY = new Float32Array(3), BZ = new Float32Array(3);
  const SLOT = { x: 0, y: 0, z: 0, z0: 0, hx: 1, hy: 1, nx: 0, ny: 0, nz: 1, c0: 0, c1: 0, land: 0, q: 0 };
  function addTile(e) {
    if (e.n >= e.cap) return -1;
    const i = e.a + e.n++, o = i * 3, q = i * 4;
    TP[o] = SLOT.x; TP[o + 1] = SLOT.y; TP[o + 2] = SLOT.z;
    PX[o] = SLOT.x; PX[o + 1] = SLOT.y; PX[o + 2] = SLOT.z0;
    NO[o] = SLOT.nx; NO[o + 1] = SLOT.ny; NO[o + 2] = SLOT.nz;
    HX[i] = SLOT.hx; HY[i] = SLOT.hy;
    quatOf(QX, q, BX, BY, BZ);                                           // front face out: the old colour shows
    BX[0] = -BX[0]; BX[1] = -BX[1]; BX[2] = -BX[2]; BZ[0] = -BZ[0]; BZ[1] = -BZ[1]; BZ[2] = -BZ[2];
    quatOf(TQ, q, BX, BY, BZ);                                           // turned over at its place: the new colour shows
    BX[0] = -BX[0]; BX[1] = -BX[1]; BX[2] = -BX[2]; BZ[0] = -BZ[0]; BZ[1] = -BZ[1]; BZ[2] = -BZ[2];
    C0[i] = SLOT.c0; C1[i] = SLOT.c1;
    TL[i] = SLOT.land; SL[i] = 0; ST[i] = PHYS; LF[i] = hash(i, 3); BI[i] = SLOT.q;
    VX[o] = 0; VX[o + 1] = 0; VX[o + 2] = 0; WX[o] = 0; WX[o + 1] = 0; WX[o + 2] = 0;
    return i;
  }
  // the walls of building b, row by row (row r lands at T0 + r * gap); old height H0, new H1
  function walls(e, q, b, s) {
    const p = b.p, H1 = e.H1[q], R = e.R[q], rh = H1 / R, sq = e.H0[q] / H1, sg = signedArea(p) >= 0 ? 1 : -1;
    for (let i = 1; i < p.length; i++) {
      const ex = p[i][0] - p[i - 1][0], ey = p[i][1] - p[i - 1][1], len = Math.hypot(ex, ey);
      if (len < 0.3) continue;
      const cols = Math.max(1, Math.round(len / s));
      BX[0] = sg * ex / len; BX[1] = sg * ey / len; BX[2] = 0;
      BY[0] = 0; BY[1] = 0; BY[2] = 1;
      BZ[0] = BX[1]; BZ[1] = -BX[0]; BZ[2] = 0;                           // x × up = the wall's outward normal
      SLOT.hx = len / cols / 2; SLOT.hy = rh / 2; SLOT.nx = BZ[0]; SLOT.ny = BZ[1]; SLOT.nz = 0;
      for (let r = 0; r < R; r++) {
        SLOT.land = e.T0[q] + r * e.gap[q];
        for (let c = 0; c < cols; c++) {
          const u = (c + 0.5) / cols;
          SLOT.x = p[i - 1][0] + ex * u; SLOT.y = p[i - 1][1] + ey * u; SLOT.z = (r + 0.5) * rh; SLOT.z0 = SLOT.z * sq;
          if (addTile(e) < 0) return;
        }
      }
    }
  }
  // the roof: a grid of flat tiles inside the footprint; they land last (the cap)
  function roof(e, q, b, s) {
    const bb = bbox(b.p), H1 = e.H1[q];
    BX[0] = 1; BX[1] = 0; BX[2] = 0; BY[0] = 0; BY[1] = 1; BY[2] = 0; BZ[0] = 0; BZ[1] = 0; BZ[2] = 1;
    SLOT.hx = s / 2; SLOT.hy = s / 2; SLOT.nx = 0; SLOT.ny = 0; SLOT.nz = 1;
    SLOT.land = e.T0[q] + e.R[q] * e.gap[q];
    for (let x = bb[0] + s / 2; x < bb[2]; x += s) {
      for (let y = bb[1] + s / 2; y < bb[3]; y += s) {
        if (!inside(b.p, x, y)) continue;
        SLOT.x = x; SLOT.y = y; SLOT.z = H1; SLOT.z0 = e.H0[q];
        if (addTile(e) < 0) return;
      }
    }
  }
  // thrown out from the capture point (under the block's centre), as a ring that runs outward
  function throwTiles(e) {
    const ox = e.cx, oy = e.cy, oz = -6;
    for (let i = e.a; i < e.a + e.n; i++) {
      const o = i * 3, dx = PX[o] - ox, dy = PX[o + 1] - oy, dz = PX[o + 2] - oz, d = Math.hypot(dx, dy, dz) || 1;
      const sp = 7 + 8 * hash(i, 1);
      VX[o] = dx / d * sp + (hash(i, 2) - 0.5) * 3;
      VX[o + 1] = dy / d * sp + (hash(i, 4) - 0.5) * 3;
      VX[o + 2] = dz / d * sp + 3 + 5 * hash(i, 5);
      WX[o] = (hash(i, 6) - 0.5) * 18; WX[o + 1] = (hash(i, 7) - 0.5) * 18; WX[o + 2] = (hash(i, 8) - 0.5) * 10;
      TW[i] = Math.hypot(dx, dy) / 70 * 1000 + 40 * hash(i, 9);            // the shock runs out at 70 m/s
      const jit = 80 * hash(i, 10);
      TA[i] = TL[i] - jit;
      TS[i] = TA[i] - CFG.fly;
    }
  }
  function reset(e) {
    e.on = true; e.n = 0; e.done = null; e.hide = false;
    e.bl.length = 0; e.R.length = 0; e.T0.length = 0; e.gap.length = 0; e.pal.length = 0; e.sh.length = 0;
    e.H0 = []; e.H1 = []; e.wall.length = 0; e.pts.length = 0; e.q = new Map();
  }
  // a block's buildings, sorted by distance from its centre (the near ones rebuild first)
  function prepBlock(e, k) {
    const bl = buildingsOf(k);
    if (!bl.length) return null;
    e.cx = (k.x0 + k.x1) / 2; e.cy = (k.y0 + k.y1) / 2;
    const rad = Math.hypot(k.x1 - k.x0, k.y1 - k.y0) / 2 || 1;
    bl.sort((a, b) => Math.hypot(a.m[0] - e.cx, a.m[1] - e.cy) - Math.hypot(b.m[0] - e.cx, b.m[1] - e.cy));
    e.rad = rad;
    return bl;
  }
  // old = {col, mine, base, h}: how the block looked before; the new look is the block's style now
  function startShatter(kind, k, old, done) {
    const e = freeSlot();
    if (!e || !k || !M.C) return false;
    if (!active()) top = 0;
    const room = N - top;
    const budget = Math.min(room, Math.round((is3d() ? CFG.tiles3d : CFG.tiles) * scale));
    if (budget < 40) return false;
    reset(e);
    const bl = prepBlock(e, k);
    if (!bl) { e.on = false; return false; }
    const st = M.blockStyle(k), h1 = Math.max(0.12, Number(st.h) || 1), h0 = Math.max(0.12, Number(old.h) || 0.22);
    bl.forEach((b) => { e.H1.push(Math.max(2.4, (b.h || 8) * h1)); e.H0.push(Math.max(1.2, (b.h || 8) * h0)); });
    const s = tileSize(bl, e.H1, budget, true), d3 = is3d();
    e.kind = kind; e.k = k; e.t0 = performance.now(); e.a = top; e.cap = budget; e.done = done || null;
    let end = 0;
    bl.forEach((b, q) => {
      const R = rowsOf(e.H1[q], s), d = Math.hypot(b.m[0] - e.cx, b.m[1] - e.cy) / e.rad;
      e.bl.push(b); e.q.set(b, q); e.R.push(R);
      e.gap.push(Math.min(CFG.gap, CFG.stack / (R + 1)));
      e.T0.push(CFG.shatter + CFG.fly * 0.85 + Math.min(1, d) * CFG.spread);
      end = Math.max(end, e.T0[q] + R * e.gap[q]);
      SLOT.c0 = palIdx(e, d3 ? raw3(b, old.raw, old.mine, k) : colourOf(b, old.col, old.mine, old.base));
      SLOT.c1 = palIdx(e, d3 ? raw3(b, hookCol[k.i], hookMine[k.i], k) : colourOf(b, st.col, st.mine, st.base));
      SLOT.q = q;
      walls(e, q, b, s);
      roof(e, q, b, s);
    });
    e.end = end + CFG.settle;
    shades(e);
    walls2d(e, st);
    throwTiles(e);
    top += e.n;
    e.hide = true;
    setHide(k, 1);
    if (is3d()) gl3d.begin(e);
    M.kick();
    return true;
  }
  // a floor of mine went up: a ring of tiles drops onto the new roof (look.js lifts the building meanwhile)
  function startFloor(k, h0, h1) {
    const e = freeSlot();
    if (!e || !k || !M.C) return false;
    if (!active()) top = 0;
    const budget = Math.min(N - top, Math.round(160 * scale));
    if (budget < 24) return false;
    reset(e);
    const bl = prepBlock(e, k);
    if (!bl) { e.on = false; return false; }
    const st = M.blockStyle(k);
    e.kind = 'floor'; e.k = k; e.t0 = performance.now(); e.a = top; e.cap = budget;
    const band = bl.map((b) => Math.max(2.2, (b.h || 8) * Math.max(0.08, h1 - h0)));
    const s = Math.max(2, tileSize(bl, band, budget, false));
    bl.forEach((b, q) => {
      e.bl.push(b); e.R.push(1); e.T0.push(0); e.gap.push(0);
      e.H1.push(band[q]); e.H0.push(band[q]);
      const c = palIdx(e, colourOf(b, st.col, st.mine, st.base)), first = e.a + e.n;
      SLOT.c0 = c; SLOT.c1 = c;
      walls(e, q, b, s);
      dropRing(e, first, (b.h || 8) * h1 - band[q], q);
    });
    e.end = 1150;
    shades(e);
    top += e.n;
    if (is3d()) gl3d.begin(e);
    M.kick();
    return true;
  }
  // the ring's tiles fall from 16-22 m above the new top floor, land 380-620 ms in, bounce, and go at 1 s
  function dropRing(e, first, z0, q) {
    for (let i = first; i < e.a + e.n; i++) {
      const o = i * 3;
      TP[o + 2] += z0;
      TQ[i * 4] = QX[i * 4]; TQ[i * 4 + 1] = QX[i * 4 + 1]; TQ[i * 4 + 2] = QX[i * 4 + 2]; TQ[i * 4 + 3] = QX[i * 4 + 3];
      S0[o + 2] = 16 + 6 * hash(i, 11);
      TS[i] = 60 * q + 120 * hash(i, 12);
      TA[i] = TS[i] + 380 + 120 * hash(i, 13);
      TL[i] = 1000;
      ST[i] = DROP;
      PX[o] = TP[o]; PX[o + 1] = TP[o + 1]; PX[o + 2] = TP[o + 2] + S0[o + 2];
    }
  }
  function finish(e) {
    if (!e.on) return;
    e.on = false;
    for (let i = e.a; i < e.a + e.n; i++) ST[i] = OFF;
    if (e.hide && e.k) setHide(e.k, 0);
    if (is3d()) gl3d.end(e);
    const d = e.done;
    e.done = null; e.k = null; e.q = null;
    if (d) { try { d(); } catch (x) { M.report('fx done', x); } }
    M.kick();
  }
  function setHide(k, v) {
    if (k.i < NK) hide[k.i] = v;
    if (!M.gl || typeof M.gl.hideBlock !== 'function') return;
    try { M.gl.hideBlock(k, !!v); } catch (x) { M.report('gl.hideBlock', x); }
  }

  /* ================================================================ per frame =========================== */
  const smooth = (u) => u * u * (3 - 2 * u);
  function beginFlight(i) {
    const o = i * 3, q = i * 4;
    S0[o] = PX[o]; S0[o + 1] = PX[o + 1]; S0[o + 2] = PX[o + 2];
    const d = QX[q] * TQ[q] + QX[q + 1] * TQ[q + 1] + QX[q + 2] * TQ[q + 2] + QX[q + 3] * TQ[q + 3], sg = d < 0 ? -1 : 1;
    for (let c = 0; c < 4; c++) SQ[q + c] = QX[q + c] * sg;                // the short way round
    ST[i] = FLY;
  }
  // home along a cubic Bezier: up from where it lay, then in from just outside its wall
  function flight(i, t) {
    const o = i * 3, q = i * 4, u = Math.min(1, Math.max(0, (t - TS[i]) / Math.max(1, TA[i] - TS[i])));
    const e = smooth(u), a = 1 - e, l1 = 6 + 5 * LF[i], l2 = 2.5 + 2 * LF[i];
    const b0 = a * a * a, b1 = 3 * a * a * e, b2 = 3 * a * e * e, b3 = e * e * e;
    PX[o] = b0 * S0[o] + b1 * S0[o] + b2 * (TP[o] + NO[o] * 4) + b3 * TP[o];
    PX[o + 1] = b0 * S0[o + 1] + b1 * S0[o + 1] + b2 * (TP[o + 1] + NO[o + 1] * 4) + b3 * TP[o + 1];
    PX[o + 2] = b0 * S0[o + 2] + b1 * (S0[o + 2] + l1) + b2 * (TP[o + 2] + NO[o + 2] * 4 + l2) + b3 * TP[o + 2];
    const r = smooth(Math.min(1, u * 1.2));
    for (let c = 0; c < 4; c++) QX[q + c] = SQ[q + c] + (TQ[q + c] - SQ[q + c]) * r;
    normQ(QX, q);
    if (u >= 1) ST[i] = HOLD;
  }
  // a floor's tile falling (ease-in), then a small bounce on the roof
  function drop(i, t) {
    const o = i * 3;
    if (t < TS[i]) { PX[o + 2] = TP[o + 2] + S0[o + 2]; return; }
    if (t < TA[i]) { const u = (t - TS[i]) / (TA[i] - TS[i]); PX[o + 2] = TP[o + 2] + S0[o + 2] * (1 - u * u); return; }
    const v = t - TA[i];
    PX[o + 2] = TP[o + 2] + 0.9 * Math.exp(-v / 90) * Math.sin(v / 26);
    if (t >= TL[i]) ST[i] = OFF;
  }
  function physics(i, t, steps) {
    if (t >= TS[i]) { beginFlight(i); return; }
    if (t < TW[i] || SL[i]) return;
    for (let k = 0; k < steps; k++) stepTile(i, DT);
  }
  // in 3D the tiles at their places are the rebuilt building until the end; in 2D the drawn floor takes them
  function advance(e, t, steps, d3) {
    for (let i = e.a; i < e.a + e.n; i++) {
      const s = ST[i];
      if (s === PHYS) physics(i, t, steps);
      else if (s === FLY) flight(i, t);
      else if (s === DROP) drop(i, t);
      else if (s === HOLD && t >= TL[i] && !d3) ST[i] = OFF;
    }
  }
  // fixed step: the physics runs at 60 Hz whatever the frame rate (at most 4 steps a frame)
  let acc = 0, lastStep = 0;
  function steps(now) {
    const dt = lastStep ? Math.min(0.07, (now - lastStep) / 1000) : DT;
    lastStep = now;
    acc += dt;
    let n = 0;
    while (acc >= DT && n < 4) { acc -= DT; n++; }
    if (n >= 4) acc = 0;
    return n;
  }

  /* ================================================================ 2D drawing ========================== */
  const PJ = { W2: 0, Hc: 0, c: 1, s: 0, ct: 1, st: 0, z: 1, x: 0, y: 0, vx: 0, vy: 0, vz: 1, lx: 0, ly: 0, lz: 1 };
  // core's P, with the camera's trig once a frame; plus the view direction and a key light from the upper left
  function camera() {
    const cam = M.cam;
    PJ.W2 = M.W / 2; PJ.Hc = M.H * cam.cy; PJ.c = Math.cos(cam.r); PJ.s = Math.sin(cam.r);
    PJ.ct = Math.cos(cam.t); PJ.st = Math.sin(cam.t); PJ.z = cam.z; PJ.x = cam.x; PJ.y = cam.y;
    PJ.vx = PJ.s * PJ.st; PJ.vy = PJ.c * PJ.st; PJ.vz = PJ.ct;               // towards the viewer
    let lx = PJ.vx * 0.7 - PJ.c * 0.45 - PJ.s * 0.3, ly = PJ.vy * 0.7 + PJ.s * 0.45 - PJ.c * 0.3, lz = PJ.vz * 0.7 + 0.45;
    const l = Math.hypot(lx, ly, lz) || 1;
    lx /= l; ly /= l; lz /= l;
    PJ.lx = lx; PJ.ly = ly; PJ.lz = lz;
  }
  const sx = (x, y) => PJ.W2 + ((x - PJ.x) * PJ.c - (y - PJ.y) * PJ.s) * PJ.z;
  const sy = (x, y, h) => PJ.Hc + (((x - PJ.x) * PJ.s + (y - PJ.y) * PJ.c) * PJ.ct - h * PJ.st) * PJ.z;
  // one tile: its 4 corners on screen (shrunk 12 %: the grout between tesserae) and its colour + shade bucket
  function project(i) {
    const o = i * 3, h = HX[i] * 0.88, v = HY[i] * 0.88;
    axes(QX, i * 4);
    const f = AZ[0] * PJ.vx + AZ[1] * PJ.vy + AZ[2] * PJ.vz, sgn = f >= 0 ? 1 : -1;
    const lam = Math.max(0, sgn * (AZ[0] * PJ.lx + AZ[1] * PJ.ly + AZ[2] * PJ.lz));
    KEY[i] = (sgn > 0 ? C0[i] : C1[i]) * NS + Math.min(NS - 1, Math.trunc(lam * NS));
    for (let c = 0; c < 4; c++) {
      const a = (c === 1 || c === 2 ? 1 : -1) * h, b = (c >= 2 ? 1 : -1) * v;
      const x = PX[o] + AX[0] * a + AY[0] * b, y = PX[o + 1] + AX[1] * a + AY[1] * b, z = PX[o + 2] + AX[2] * a + AY[2] * b;
      SXY[i * 8 + c * 2] = sx(x, y);
      SXY[i * 8 + c * 2 + 1] = sy(x, y, z);
    }
  }
  // tiles grouped by colour and shade: one path and one fill per group (at most 32 colours x 5 shades)
  function drawTiles(g, e) {
    const nk = e.pal.length * NS;
    CNT.fill(0, 0, nk);
    let m = 0;
    for (let i = e.a; i < e.a + e.n; i++) {
      if (ST[i] === OFF) continue;
      project(i);
      CNT[KEY[i]]++;
      m++;
    }
    if (!m) return;
    let s = 0;
    for (let k = 0; k < nk; k++) { BEG[k] = s; s += CNT[k]; }
    for (let i = e.a; i < e.a + e.n; i++) if (ST[i] !== OFF) ORD[BEG[KEY[i]]++] = i;
    let at = 0;
    for (let k = 0; k < nk; k++) {
      if (!CNT[k]) continue;
      g.fillStyle = e.sh[k];
      g.beginPath();
      for (let n = 0; n < CNT[k]; n++) quad(g, ORD[at++]);
      g.fill();
    }
  }
  function quad(g, i) {
    const o = i * 8;
    g.moveTo(SXY[o], SXY[o + 1]); g.lineTo(SXY[o + 2], SXY[o + 3]); g.lineTo(SXY[o + 4], SXY[o + 5]); g.lineTo(SXY[o + 6], SXY[o + 7]);
    g.closePath();
  }

  /* the rebuilt building in its depth slot (core calls M.bldAfter right after each building): floors landed so far,
     the whole stack squashing on each landing and stretching back (volume kept: wider when lower) */
  function walls2d(e, st) {
    for (const b of e.bl) {
      const col = colourOf(b, st.col, st.mine, st.base), list = [];
      for (let i = 1; i < b.p.length; i++) {
        const lx = b.p[i][0] - b.p[i - 1][0], ly = b.p[i][1] - b.p[i - 1][1];
        list.push(M.shade ? M.shade(col, 0.5 + 0.22 * Math.abs(lx) / (Math.hypot(lx, ly) || 1)) : col);
      }
      e.wall.push({ col, list, edge: M.shade ? M.shade(col, 0.72) : col, s: b.p.map(() => [0, 0]), t: b.p.map(() => [0, 0]) });
    }
  }
  // how much of building q stands at time t: the fraction of its floors landed and the squash of the last landing
  const SQS = { f: 0, k: 1 };
  function stack(e, q, t) {
    const R = e.R[q], gap = Math.max(1, e.gap[q]), u = t - e.T0[q];
    if (u < 0) { SQS.f = 0; SQS.k = 1; return SQS; }
    const nl = Math.min(R + 1, Math.trunc(u / gap) + 1), since = u - (nl - 1) * gap;
    SQS.f = Math.min(R, nl) / R;
    SQS.k = 1 - 0.14 * Math.exp(-since / 120) * Math.sin(since / 36);
    return SQS;
  }
  function prism(g, e, q, b, t) {
    const sq = stack(e, q, t);
    if (sq.f <= 0) return;
    const w = e.wall[q], ref = refs[b.k.i], stH = ref && typeof ref.h === 'number' ? ref.h : 1;
    const H = (b.h || 8) * stH * sq.f * sq.k, wide = 1 / Math.sqrt(sq.k), mx = b.m[0], my = b.m[1], n = b.p.length;
    for (let i = 0; i < n; i++) {
      const x = mx + (b.p[i][0] - mx) * wide, y = my + (b.p[i][1] - my) * wide;
      w.s[i][0] = sx(x, y); w.s[i][1] = sy(x, y, 0);
      w.t[i][0] = w.s[i][0]; w.t[i][1] = sy(x, y, H);
    }
    const a = g.globalAlpha;
    g.globalAlpha = 1;
    if (H * PJ.st > 0.3) {
      for (let i = 1; i < n; i++) {
        g.fillStyle = w.list[i - 1];
        g.beginPath(); g.moveTo(w.s[i - 1][0], w.s[i - 1][1]); g.lineTo(w.s[i][0], w.s[i][1]); g.lineTo(w.t[i][0], w.t[i][1]); g.lineTo(w.t[i - 1][0], w.t[i - 1][1]); g.fill();
      }
    }
    g.fillStyle = w.col; g.strokeStyle = w.edge; g.lineWidth = 0.8;
    g.beginPath(); g.moveTo(w.t[0][0], w.t[0][1]);
    for (let i = 1; i < n; i++) g.lineTo(w.t[i][0], w.t[i][1]);
    g.fill(); g.stroke();
    g.globalAlpha = a;
  }
  function effectOf(k) {
    for (const e of EF) if (e.on && e.k === k) return e;
    return null;
  }
  underLayer.own3d = true;   // gl.js: not a ground mark
  let frameT = 0;
  function wrapBld() {
    const base = M.bldAfter;
    M.bldAfter = function (g, b, s, t) {
      const i = b && b.k ? b.k.i : -1;
      if (i >= 0 && i < NK && hide[i]) {
        const e = effectOf(b.k), q = e && e.q ? e.q.get(b) : undefined;
        if (e && q !== undefined && !is3d()) prism(g, e, q, b, frameT - e.t0);
        return;
      }
      if (base) base(g, b, s, t);
    };
  }

  /* ================================================================ frame loop, perf guard ================ */
  let wasOn = false, ema = 16.7, samples = 0, lastFrame = 0, slowTill = 0, cost = 0, scale = 1, slowFrames = 0;
  const slow = () => performance.now() < slowTill;
  function measure(now) {
    const d = now - lastFrame, run = active();
    lastFrame = now;
    // only an effect's own frames count: the map's cars redraw at 30 a second on purpose, that is not a slow phone
    if (!run || !wasOn) { wasOn = run; ema = 16.7; samples = 0; return; }
    if (d <= 0 || d > 250) return;
    ema += (d - ema) * 0.08;
    samples++;
    if (samples > 30 && ema > 1000 / CFG.minFps) slowTill = now + 60000;    // under 40 fps: no effects for a minute
  }
  // under the buildings, before core draws them: this frame's clock and camera for the rebuilt buildings (bldAfter);
  // in 3D the whole update runs here, so gl.js renders this frame's tiles (its map layer draws the scene)
  function underLayer(g, now) {
    if (!active()) { lastStep = 0; return false; }
    frameT = now;
    if (is3d()) {
      redraw3();
      return update(g, now, true);
    }
    camera();
    return true;
  }
  // the map layer: physics + 2D tiles (the rebuilt buildings are drawn by the bldAfter wrapper)
  function mapLayer(g, now) {
    if (!active() || is3d()) return false;
    if (glBlind()) {
      for (const e of EF) if (e.on) finish(e);
      return false;
    }
    return update(g, now, false);
  }
  function update(g, now, d3) {
    const c0 = performance.now(), n = steps(now);
    frameT = now;
    if (!d3) camera();
    for (const e of EF) {
      if (!e.on) continue;
      const t = now - e.t0;
      if (t >= e.end || (slowFrames > 20 && e.kind !== 'floor') || glBlind()) { finish(e); continue; }
      advance(e, t, n, d3);
      if (d3) gl3d.draw(e, t);
      else drawTiles(g, e);
    }
    slowFrames = ema > 34 ? slowFrames + 1 : 0;                              // under 30 fps mid-effect: end it now
    const d = performance.now() - c0;
    cost += (d - cost) * 0.1;
    if (cost > CFG.ms) scale = Math.max(0.3, scale * 0.97);
    else if (cost < CFG.ms * 0.4) scale = Math.min(1, scale * 1.01);
    return active();
  }
  // the 'over' layer runs every frame of every scene: it measures the frame rate and draws the duel's debris
  function overLayer(g, now) {
    measure(now);
    const more = debris(g, now);
    if (pendFloor.i < 0) return more;
    floorNow();
    return true;
  }

  /* ================================================================ duel debris (screen px) ============== */
  const DN = 128, DXY = new Float32Array(DN * 2), DV = new Float32Array(DN * 2), DA = new Float32Array(DN * 2), DS = new Float32Array(DN), DT0 = new Float32Array(DN);
  const DCOL = new Array(DN).fill('#fff');
  let dNext = 0, dLive = 0, bombAt = 0;
  // a bomb cleared a square at (x, y), w px wide, colour col: 4 shards flung out and falling
  FX.bomb = function (x, y, w, col, cx, cy) {
    if (!CFG.on || reduce) return;
    bombAt = performance.now();
    const ox = cx === undefined ? x : cx, oy = cy === undefined ? y + w : cy;
    for (let s = 0; s < 4; s++) {
      const i = dNext;
      dNext = (dNext + 1) % DN;
      const px = x + ((s & 1) - 0.5) * w * 0.5, py = y + ((s >> 1) - 0.5) * w * 0.5, dx = px - ox, dy = py - oy, d = Math.hypot(dx, dy) || 1;
      const sp = 260 + 260 * Math.random();
      DXY[i * 2] = px; DXY[i * 2 + 1] = py;
      DV[i * 2] = dx / d * sp + (Math.random() - 0.5) * 120; DV[i * 2 + 1] = dy / d * sp - 340 - 200 * Math.random();
      DA[i * 2] = Math.random() * 6.28; DA[i * 2 + 1] = (Math.random() - 0.5) * 22;
      DS[i] = w * (0.36 + 0.12 * Math.random()); DT0[i] = bombAt; DCOL[i] = col || '#e39a85';
    }
    dLive = Math.min(DN, dLive + 4);
    M.kick();
  };
  let dLast = 0;
  function debris(g, now) {
    if (!dLive) { dLast = 0; return false; }
    const dt = dLast ? Math.min(0.05, (now - dLast) / 1000) : 0.016;
    dLast = now;
    let live = 0;
    const a0 = g.globalAlpha;
    for (let i = 0; i < DN; i++) {
      const age = now - DT0[i];
      if (!DT0[i] || age > 760) continue;
      live++;
      DV[i * 2 + 1] += 1900 * dt;
      DXY[i * 2] += DV[i * 2] * dt; DXY[i * 2 + 1] += DV[i * 2 + 1] * dt; DA[i * 2] += DA[i * 2 + 1] * dt;
      shard(g, i, 1 - Math.pow(age / 760, 2));
    }
    g.globalAlpha = a0;
    dLive = live;
    return live > 0;
  }
  function shard(g, i, al) {
    const x = DXY[i * 2], y = DXY[i * 2 + 1], r = DS[i] / 2, c = Math.cos(DA[i * 2]) * r, s = Math.sin(DA[i * 2]) * r;
    g.globalAlpha = al;
    g.fillStyle = DCOL[i];
    g.beginPath(); g.moveTo(x + c - s, y + s + c); g.lineTo(x - c - s, y - s + c); g.lineTo(x - c + s, y - s - c); g.lineTo(x + c + s, y + s - c); g.closePath(); g.fill();
  }
  // duel.js's own call, one per square a bomb clears (either side): M.fx.cell(x, y, w, col) before the square empties
  let direct = false;
  FX.cell = function (x, y, w, col) { direct = true; FX.bomb(x, y, w, col); };
  // until duel.js calls M.fx.cell: the player's bombs only ('duel:place' comes before the squares clear)
  function onPlace(d) {
    const G = M.duel && M.duel.G, p = d && d.p;
    if (direct || !G || !p || !p.bomb || !G.Z || typeof G.at !== 'function') return;
    const Z = G.Z, cx = Z.x + (d.i + p.w / 2) * Z.w, cy = Z.y + (d.j + p.h / 2) * Z.h;
    for (const c of p.c) {
      const z = G.at(d.i + c[0], d.j + c[1]);
      if (z >= 0 && G.s[z] === 2) FX.bomb(Z.x + (d.i + c[0] + 0.5) * Z.w, Z.y + (d.j + c[1] + 0.5) * Z.h, Z.w, G.col && G.col[z], cx, cy);
    }
  }

  /* ================================================================ 3D (S14's three.js scene) =========== *
   * Expected from gl.js: M.gl = {on, three (THREE), scene, camera, v3(x, y, h, out Vector3) world metres -> scene},
   * optional hideBlock(k, bool). Tiles = one InstancedMesh (unit box), matrices from the solver, colour per face turned
   * to the viewer. The rebuilt building is the tiles themselves until the effect ends (then gl.js shows the block). */
  const is3d = () => !!(M.gl && M.gl.on && M.gl.three && M.gl.scene && M.gl.camera);
  // world metres -> scene: gl.js's own v3 if it has one, else its geometry's mapping (x, h, y)
  function v3(x, y, h, out) {
    if (typeof M.gl.v3 === 'function') return M.gl.v3(x, y, h, out);
    return out.set(x, h, y);
  }
  // gl.js draws a frame only when something changed: the tiles did (their shadows too)
  function redraw3() { if (M.gl && M.gl.touch) M.gl.touch(true); }
  const gl3d = {
    mesh: null, mat: null, cols: null, up: { value: 0 }, L: new Float32Array(12), det: 1,
    ensure() {
      if (this.mesh && this.mesh.parent === M.gl.scene) return this.mesh;   // a new scene (lost context, 3D off and on): a new mesh
      const T = M.gl.three, geo = new T.BoxGeometry(1, 1, 0.14);
      this.mat = new T.MeshLambertMaterial({ vertexColors: false });
      // after dark the tiles keep some light of their own, as the player's blocks do: the capture reads at night too
      const up = this.up;
      this.mat.onBeforeCompile = (sh) => {
        sh.uniforms.uUp = up;
        sh.fragmentShader = 'uniform float uUp;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * uUp;');
      };
      this.mesh = new T.InstancedMesh(geo, this.mat, N);
      this.mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      this.mesh.frustumCulled = false;
      this.mesh.castShadow = true;                                      // the tiles' shadows fall on the street with the city's
      this.mesh.count = 0;
      this.cols = [];
      for (let i = 0; i < N; i++) this.mesh.setColorAt(i, new T.Color(1, 1, 1));
      M.gl.scene.add(this.mesh);
      this.basis();
      return this.mesh;
    },
    // world metres -> scene units: a linear map L (+ origin) read from gl.js's own v3()
    basis() {
      const T = M.gl.three, v = new T.Vector3(), o = new T.Vector3(), L = this.L;
      v3(0, 0, 0, o);
      [[1, 0, 0], [0, 1, 0], [0, 0, 1]].forEach((u, c) => {
        v3(u[0], u[1], u[2], v);
        L[c * 3] = v.x - o.x; L[c * 3 + 1] = v.y - o.y; L[c * 3 + 2] = v.z - o.z;
      });
      L[9] = o.x; L[10] = o.y; L[11] = o.z;
      const det = L[0] * (L[4] * L[8] - L[7] * L[5]) - L[3] * (L[1] * L[8] - L[7] * L[2]) + L[6] * (L[1] * L[5] - L[4] * L[2]);
      this.det = det < 0 ? -1 : 1;                                        // a mirror map: flip the thin axis (the box is symmetric)
    },
    begin(e) {
      try {
        const T = M.gl.three, m = this.ensure();
        e.c3 = e.pal.map((c) => new T.Color(c));
        m.count = Math.max(m.count, e.a + e.n);
      } catch (x) { M.report('fx 3d', x); }
    },
    end() {
      if (this.mesh && !active()) this.mesh.count = 0;
      redraw3();
    },
    draw(e, t) {
      if (!this.mesh) return;
      try { this.fill(e, t); } catch (x) { M.report('fx 3d', x); }
    },
    fill(e, t) {
      const th = M.look && M.look.th;
      this.up.value = th && typeof th.d === 'number' ? 0.55 * (1 - th.d) : 0;
      const m = this.mesh, el = m.instanceMatrix.array, cam = M.gl.camera, cp = cam && cam.position;
      for (let i = e.a; i < e.a + e.n; i++) {
        const o = i * 16;
        if (ST[i] === OFF) { el.fill(0, o, o + 16); continue; }
        axes(QX, i * 4);
        place3(e, i, t);
        this.col(m, e, i, cp);
        this.put(el, o, i);
      }
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    },
    // the instance matrix: the tile's axes times its size (12 % grout), at P3 (the squashed place once its floor stands)
    put(el, o, i) {
      const L = this.L;
      col3(el, o, L, AX, 1.76 * HX[i]);
      col3(el, o + 4, L, AY, 1.76 * HY[i]);
      col3(el, o + 8, L, AZ, this.det * Math.min(0.5, Math.min(HX[i], HY[i]) * 0.3));
      el[o + 12] = L[9] + L[0] * P3[0] + L[3] * P3[1] + L[6] * P3[2];
      el[o + 13] = L[10] + L[1] * P3[0] + L[4] * P3[1] + L[7] * P3[2];
      el[o + 14] = L[11] + L[2] * P3[0] + L[5] * P3[1] + L[8] * P3[2];
      el[o + 15] = 1;
    },
    // the face the camera sees: front = the old colour, back = the new one
    col(m, e, i, cp) {
      const L = this.L;
      let f = 1;
      if (cp) {
        const wx = L[9] + L[0] * P3[0] + L[3] * P3[1] + L[6] * P3[2], wy = L[10] + L[1] * P3[0] + L[4] * P3[1] + L[7] * P3[2], wz = L[11] + L[2] * P3[0] + L[5] * P3[1] + L[8] * P3[2];
        const nx = L[0] * AZ[0] + L[3] * AZ[1] + L[6] * AZ[2], ny = L[1] * AZ[0] + L[4] * AZ[1] + L[7] * AZ[2], nz = L[2] * AZ[0] + L[5] * AZ[1] + L[8] * AZ[2];
        f = nx * (cp.x - wx) + ny * (cp.y - wy) + nz * (cp.z - wz);
      }
      const c = e.c3[f >= 0 ? C0[i] : C1[i]];
      if (c && m.instanceColor) m.setColorAt(i, c);
    },
  };
  // where tile i is drawn: its place, or in 3D (the tiles are the rebuilt building) squashed with its building's stack
  const P3 = new Float32Array(3);
  function place3(e, i, t) {
    const p = i * 3;
    P3[0] = PX[p]; P3[1] = PX[p + 1]; P3[2] = PX[p + 2];
    if (ST[i] !== HOLD || t < TL[i] || e.kind === 'floor') return;
    const b = e.bl[BI[i]], sq = stack(e, BI[i], t), wide = 1 / Math.sqrt(sq.k);
    if (!b) return;
    P3[0] = b.m[0] + (PX[p] - b.m[0]) * wide; P3[1] = b.m[1] + (PX[p + 1] - b.m[1]) * wide; P3[2] = PX[p + 2] * sq.k;
  }
  // one column of the instance matrix: the scene image of a world axis, times its length
  function col3(el, o, L, a, len) {
    el[o] = (L[0] * a[0] + L[3] * a[1] + L[6] * a[2]) * len;
    el[o + 1] = (L[1] * a[0] + L[4] * a[1] + L[7] * a[2]) * len;
    el[o + 2] = (L[2] * a[0] + L[5] * a[1] + L[8] * a[2]) * len;
    el[o + 3] = 0;
  }

  /* ================================================================ triggers ============================= */
  // the 3D city on but its scene not exposed (or gone): no 2D tiles over the GL canvas, the effect is skipped
  const glBlind = () => !!(M.gl && M.gl.on) && !is3d();
  const on = () => CFG.on && !reduce && !slow() && !!M.C && !glBlind();
  function onScreen(k) {
    if (is3d()) return true;
    const cam = M.cam, x = (k.x0 + k.x1) / 2, y = (k.y0 + k.y1) / 2;
    camera();
    const X = sx(x, y), Y = sy(x, y, 0), pad = 60 + Math.hypot(k.x1 - k.x0, k.y1 - k.y0) * cam.z;
    return X > -pad && X < M.W + pad && Y > -pad && Y < M.H + pad;
  }
  const onMap = () => M.scene === 'map' || (M.scene === 'sheet' && M.under === 'map');
  // the look before a duel (its colour, owner, height): the capture shatters what the block was
  let snap = null;
  function snapshot(k) {
    const r = k && k.i < NK ? refs[k.i] : null;
    snap = r ? { i: k.i, city: M.sv && M.sv.city, col: r.col, raw: hookCol[k.i], mine: !!r.mine, base: r.base, h: r.h, at: Date.now() } : null;
  }
  function before(k) {
    const fresh = snap && snap.i === k.i && snap.city === (M.sv && M.sv.city) && Date.now() - snap.at < 20 * 60000;
    if (fresh) return snap;
    const r = refs[k.i];
    return { col: null, raw: null, mine: false, base: (r && r.base) || '#dcd5c7', h: 0.22 };
  }
  // core's capture (M.riseBlock) -> the shatter and the rebuild; false = core's own rise plays
  FX.capture = function (k, done) {
    if (!k || !on() || !onMap() || effectOf(k) || !onScreen(k)) return false;
    return startShatter('cap', k, before(k), done);
  };
  FX.lost = function (k) {
    if (!k || !on() || !onMap() || effectOf(k) || !onScreen(k)) return false;
    const i = k.i;
    const col = hookMine[i] ? null : hookCol[i];
    return startShatter('lost', k, { col, raw: col, mine: !!hookMine[i] || !col, base: null, h: hookH[i] || 1 }, null);
  };
  // a floor built: wait one frame so the block's new height is known, then drop the ring
  const pendFloor = { i: -1, h0: 0, at: 0 };
  const lastF = {};
  FX.floor = function (k) {
    if (!k || !on() || !onMap() || effectOf(k) || !onScreen(k)) return false;
    pendFloor.i = k.i; pendFloor.h0 = hookH[k.i] || 1; pendFloor.at = performance.now();
    M.kick();
    return true;
  };
  function floorNow() {
    const i = pendFloor.i, k = M.C && M.C.K[i];
    if (performance.now() - pendFloor.at < 30) { M.kick(); return; }
    pendFloor.i = -1;
    if (k) startFloor(k, pendFloor.h0, Math.max(pendFloor.h0 + 0.1, hookH[i] || 1));
  }
  function onFloor(d) {
    const i = d ? Number(d.k) : -1, k = M.C && M.C.K[i], f = Number(d && d.f) || 0, key = (M.sv && M.sv.city) + ':' + i;
    const up = f > (lastF[key] || 0);
    lastF[key] = f;
    if (k && up && M.own && M.own(k)) FX.floor(k);
  }
  function onLost(d) {
    const k = d && d.k;
    if (k && typeof k.i === 'number') FX.lost(k);
  }
  FX.busy = () => {
    let left = 0;
    const now = performance.now();
    for (const e of EF) if (e.on) left = Math.max(left, e.end - (now - e.t0));
    return Math.max(0, Math.round(left));
  };
  FX.stats = () => ({ fps: Math.round(1000 / ema), ms: Math.round(cost * 100) / 100, scale: Math.round(scale * 100) / 100, slow: slow(), tiles: EF.reduce((n, e) => n + (e.on ? e.n : 0), 0), d3: is3d() });
  // for the node check (coord/v140/tools/s16-fx-check.cjs): the lowest tile centre in flight or on the street
  FX._probe = () => {
    let minZ = 1e9;
    for (let i = 0; i < N; i++) if (ST[i] === PHYS) minZ = Math.min(minZ, PX[i * 3 + 2]);
    return { minZ };
  };
  // design shots on a headless browser (its frame rate is not a phone's): forget the slow minute
  FX.unslow = () => { slowTill = 0; samples = 0; };
  FX.snap = (k) => snapshot(k);   // shots: remember block k's look as 'before the duel'
  // look at it without a duel: M.fx.demo() shatters the block nearest the screen centre into my colours
  FX.demo = function (kind) {
    if (!M.C || !M.play) return false;
    const c = M.inv(M.W / 2, M.H / 2), k = M.play.reduce((a, b) => (Math.hypot(M.mid(b)[0] - c[0], M.mid(b)[1] - c[1]) < Math.hypot(M.mid(a)[0] - c[0], M.mid(a)[1] - c[1]) ? b : a));
    slowTill = 0;
    if (kind === 'floor') return startFloor(k, 0.8, 1.1);
    if (kind === 'bomb') { FX.bomb(M.W / 2, M.H / 2, 40, '#e39a85'); return true; }
    snapshot(k);
    return startShatter(kind === 'lost' ? 'lost' : 'cap', k, snap || before(k), null);
  };

  /* ================================================================ wiring ============================== */
  function hook(k, st) {
    const i = k.i;
    if (i >= NK) return;
    refs[i] = st;
    hookCol[i] = st.col; hookMine[i] = st.mine ? 1 : 0; hookH[i] = typeof st.h === 'number' ? st.h : 1;
    if (hide[i]) st.alpha = 0;
  }
  function onCity() {
    for (const e of EF) if (e.on) finish(e);
    NK = (M.C && M.C.K.length) || 0;
    hide = new Uint8Array(NK); hookMine = new Uint8Array(NK); hookH = new Float32Array(NK);
    refs = new Array(NK).fill(null); hookCol = new Array(NK).fill(null);
    snap = null; top = 0;
  }
  function liveCfg() {
    if (!M.B || typeof M.B.cfg !== 'function') return;
    try {
      CFG.on = M.B.cfg('city.fx', true) !== false;
      CFG.tiles = Math.max(60, Math.min(N, Math.trunc(Number(M.B.cfg('city.fxTiles', CFG.tiles)) || CFG.tiles)));
      CFG.tiles3d = Math.max(60, Math.min(N, Math.trunc(Number(M.B.cfg('city.fxTiles3d', CFG.tiles3d)) || CFG.tiles3d)));
    } catch (x) { M.report('fx cfg', x); }
  }
  function wrapRise() {
    const base = M.riseBlock;
    if (typeof base !== 'function' || base.fx) return;
    const rise = function (k, done) {
      let ok = false;
      try { ok = FX.capture(k, done); } catch (x) { M.report('fx capture', x); ok = false; }
      if (!ok) base(k, done);
    };
    rise.fx = true;
    M.riseBlock = rise;
  }
  if (Array.isArray(M.styleHooks)) M.styleHooks.push(hook);
  if (M.layers && Array.isArray(M.layers.under)) M.layers.under.push(underLayer);
  if (M.layers && Array.isArray(M.layers.map)) M.layers.map.push(mapLayer);
  if (M.layers && Array.isArray(M.layers.over)) M.layers.over.push(overLayer);
  M.on('boot', () => { liveCfg(); wrapRise(); wrapBld(); });
  M.on('city:loaded', onCity);
  M.on('duel:start', (d) => snapshot(d && d.k));
  M.on('duel:place', onPlace);
  M.on('block:lost', onLost);
  M.on('meta:floor', onFloor);
  M.on('money:cfg', liveCfg);
  M.on('scene:fail', () => { for (const e of EF) if (e.on) finish(e); });
})();
