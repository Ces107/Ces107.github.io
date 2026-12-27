// Tu rastro: the law of the tile. No screen, no clock, no chance, whole numbers only: the same steps give the same run on every phone.
// A blue fuse crosses the tile and burns from its far end, two nodes for each one you draw. Blue is a wall, yours too; burnt is floor.
(function (root) {
  'use strict';
  // one step = one of 32 directions, one cell long, in 1/64 of a cell. Written out, never computed: sines may differ between phones
  const V = [[64,0],[63,12],[59,24],[53,36],[45,45],[36,53],[24,59],[12,63],[0,64],[-12,63],[-24,59],[-36,53],[-45,45],[-53,36],[-59,24],[-63,12],[-64,0],[-63,-12],[-59,-24],[-53,-36],[-45,-45],[-36,-53],[-24,-59],[-12,-63],[0,-64],[12,-63],[24,-59],[36,-53],[45,-45],[53,-36],[59,-24],[63,-12]];
  const GW = 180, GH = 320, U = 64, FRESH = 12, TAKE2 = 49, FLAME = 2, WIDE = 6, SLIDE = 4, LEAD = 6 * 64;
  const BODY = [], BRUSH = [[0, 0], [1, 0], [0, 1], [-1, 0], [0, -1]], CODE = '0123456789abcdefghijklmnopqrstuv';
  for (let y = -3; y <= 3; y++) { for (let x = -3; x <= 3; x++) { if (x * x + y * y <= 9) { BODY.push([x, y]); } } }

  // the direction (0..31) that goes furthest towards (dx, dy)
  function best(dx, dy) {
    let k = 0, top = -Infinity;
    for (let i = 0; i < 32; i++) { const d = V[i][0] * dx + V[i][1] * dy; if (d > top) { top = d; k = i; } }
    return k;
  }

  function world(tile) {
    const W = { tile, grid: new Uint8Array(GW * GH), own: new Int32Array(GW * GH), px: [], py: [], steps: [], marks: tile.marks.map(([x, y]) => ({ x, y, taken: 0 })),
      taken: 0, status: 'play', count: 0, F: 0, lit: tile.lit, flame: 0, drop: { x: 0, y: 0 } };
    let changed = [];
    const snaps = [];

    function lay(x, y) {
      const n = W.count, cx = x >> 6, cy = y >> 6;
      W.px[n] = x; W.py[n] = y; W.count = n + 1; W.drop.x = x; W.drop.y = y;
      for (const [bx, by] of BRUSH) {
        const X = cx + bx, Y = cy + by;
        if (X < 0 || Y < 0 || X >= GW || Y >= GH) { continue; }
        const c = Y * GW + X;
        if (W.grid[c] !== 1) { W.grid[c] = 1; W.own[c] = n + 1; changed.push(c); }
      }
    }
    function burn() {   // the oldest blue node turns to gold: only the cells that are still its own
      const n = W.flame, cx = W.px[n] >> 6, cy = W.py[n] >> 6;
      for (const [bx, by] of BRUSH) {
        const X = cx + bx, Y = cy + by;
        if (X < 0 || Y < 0 || X >= GW || Y >= GH) { continue; }
        const c = Y * GW + X;
        if (W.own[c] === n + 1) { W.grid[c] = 2; W.own[c] = 0; changed.push(c); }
      }
      W.flame = n + 1;
    }
    function free(x, y) {   // may the drop stand there? Blue that it already touched never holds it
      const cx = x >> 6, cy = y >> 6, ox = W.drop.x >> 6, oy = W.drop.y >> 6, old = W.count - FRESH;
      if (cx < 3 || cy < 3 || cx > GW - 4 || cy > GH - 4) { return false; }
      for (const [bx, by] of BODY) {
        const X = cx + bx, Y = cy + by, c = Y * GW + X;
        if (W.grid[c] === 1 && W.own[c] <= old) {
          const dx = X - ox, dy = Y - oy;
          if (dx * dx + dy * dy > 9) { return false; }
        }
      }
      return true;
    }
    function save() {
      snaps.push({ grid: new Uint8Array(W.grid), own: new Int32Array(W.own), marks: W.marks.map((m) => m.taken), taken: W.taken, count: W.count, flame: W.flame, steps: W.steps.length, x: W.drop.x, y: W.drop.y });
    }
    const shut = () => !V.some(([x, y]) => free(W.drop.x + x, W.drop.y + y));   // a snail drawn inwards: nothing moves any more, not even the flame

    W.step = function (k) {
      if (W.status !== 'play') { return false; }
      const x = W.drop.x + V[k][0], y = W.drop.y + V[k][1];
      if (!free(x, y)) { return false; }
      lay(x, y); W.steps.push(k);
      const cx = x >> 6, cy = y >> 6;
      const m = W.marks.find((o) => !o.taken && (o.x - cx) * (o.x - cx) + (o.y - cy) * (o.y - cy) <= TAKE2);
      if (m) { W.taken++; m.taken = W.taken; }
      if (W.taken === W.marks.length) { W.status = 'done'; return true; }   // the last mark wins over the flame
      for (let i = 0; i < FLAME && W.flame < W.count; i++) { burn(); }
      if (W.flame >= W.count) { W.status = 'dead'; if (m) { m.taken = 0; W.taken--; } } else if (m) { save(); }
      return true;
    };

    // one step nearer to the finger's wish; false = there, or nothing that gets nearer is open
    function nearer(tx, ty, out, wide) {
      const dx = tx - W.drop.x, dy = ty - W.drop.y, far = dx * dx + dy * dy;
      if (far < U * U) { return false; }
      const k = best(dx, dy), l = V[(k + 31) % 32], r = V[(k + 1) % 32], side = r[0] * dx + r[1] * dy >= l[0] * dx + l[1] * dy ? 1 : 31;
      let ok = false;
      for (let j = 0; j <= wide * 2 && !ok; j++) {
        const a = (j + 1) >> 1, q = (k + (j % 2 ? side : 32 - side) * a) % 32, nx = dx - V[q][0], ny = dy - V[q][1];
        if (nx * nx + ny * ny < far) { ok = W.step(q); }
        if (!ok) { out.blocked = true; }
      }
      return ok;
    }
    // the finger's wish: up to max steps towards it, sliding along what is in the way. Every step gets nearer, so it never trembles against a wall
    // wide = how far it may turn aside, in 32nds of a turn: a finger at a place, WIDE; a thumb that only points, less (steer)
    W.aim = function (tx, ty, max, wide) {
      const out = { steps: 0, blocked: false, changed: null, marks: [] }, had = W.taken;
      changed = [];
      while (out.steps < max && W.status === 'play' && nearer(tx, ty, out, wide || WIDE)) { out.steps++; }
      if (out.blocked && W.status === 'play' && shut()) { W.status = 'stuck'; }
      for (let i = had + 1; i <= W.taken; i++) { out.marks.push(i); }
      out.changed = changed; changed = [];
      return out;
    };

    // the thumb's way (dx, dy one unit long): max steps along it. There are only 32 ways to step, so what each step missed is made up by the
    // next ones; along a wall it slides, and straight against it it stays: no step is spent there
    let offX = 0, offY = 0;
    W.steer = function (dx, dy, max) {
      const out = { steps: 0, blocked: false, changed: [], marks: [] };
      while (out.steps < max && W.status === 'play') {
        const x = W.drop.x, y = W.drop.y, r = W.aim(Math.round(x + dx * LEAD + offX), Math.round(y + dy * LEAD + offY), 1, SLIDE);
        for (const c of r.changed) { out.changed.push(c); }
        for (const m of r.marks) { out.marks.push(m); }
        out.blocked = r.blocked;
        if (r.blocked) { offX = offY = 0; }
        if (!r.steps) { break; }
        out.steps++;
        if (!r.blocked) {
          offX += dx * U - (W.drop.x - x); offY += dy * U - (W.drop.y - y);
          const l = Math.hypot(offX, offY); if (l > U) { offX *= U / l; offY *= U / l; }
        }
      }
      return out;
    };

    // back to the moment mark number `order` was taken (0 = the start). Gives the road left behind, for its ghost
    W.back = function (order) {
      const s = snaps[order], ghost = [];
      if (!s) { return null; }
      for (let i = s.count - 1; i < W.count; i++) { ghost.push([W.px[i], W.py[i]]); }
      W.grid.set(s.grid); W.own.set(s.own); W.marks.forEach((m, i) => { m.taken = s.marks[i]; });
      W.taken = s.taken; W.count = s.count; W.flame = s.flame; W.steps.length = s.steps; W.drop.x = s.x; W.drop.y = s.y;
      snaps.length = order + 1; W.status = 'play'; changed = [];
      return ghost;
    };
    // where the flame would be on arriving there in a straight line. Only to be looked at
    W.reach = (x, y) => Math.min(W.count, W.flame + Math.round(FLAME * Math.hypot(x - W.drop.x, y - W.drop.y) / U));
    Object.defineProperties(W, { road: { get: () => W.count - W.F }, budget: { get: () => W.F - W.lit }, left: { get: () => W.F - W.lit - (W.count - W.F) } });

    // the fuse walks its own drawing with the same steps; its first part is already burnt
    const P = tile.path;
    lay(P[0][0] * U + 32, P[0][1] * U + 32);
    for (let i = 1; i < P.length; i++) {
      const tx = P[i][0] * U + 32, ty = P[i][1] * U + 32;
      for (;;) { const dx = tx - W.drop.x, dy = ty - W.drop.y; if (dx * dx + dy * dy < U * U) { break; } const k = best(dx, dy); lay(W.drop.x + V[k][0], W.drop.y + V[k][1]); }
    }
    W.F = W.count;
    while (W.flame < W.lit) { burn(); }
    save(); changed = [];
    return W;
  }

  const encode = (W) => '1.' + W.tile.n + '.' + W.steps.map((k) => CODE[k]).join('');
  function replay(tile, text) {   // null if one single step is not possible: nobody can send a road that was not walked
    const p = String(text).split('.'), W = world(tile);
    if (p.length !== 3 || p[0] !== '1' || p[1] !== String(tile.n) || p[2].length > W.budget) { return null; }
    for (const ch of p[2]) { const k = CODE.indexOf(ch); if (k < 0 || !W.step(k)) { return null; } }
    return W;
  }
  const api = { K: { GW, GH, U, V, BODY, BRUSH, FRESH, TAKE2, FLAME }, world, encode, replay };
  if (typeof module === 'object' && module.exports) { module.exports = api; } else { root.Trace = Object.assign(root.Trace || {}, api); }
})(typeof window === 'undefined' ? globalThis : window);
