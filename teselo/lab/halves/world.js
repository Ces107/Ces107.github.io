// En dos: the rules. A figure of square cells, one cut along the grid, two pieces that must be the same (turned or turned over).
(function (root) {
  'use strict';
  // the eight ways to lay a piece: turns, then the same turned over. [a, b, c, d]: (x, y) -> (a x + b y, c x + d y)
  const OPS = [[1, 0, 0, 1], [0, -1, 1, 0], [-1, 0, 0, -1], [0, 1, -1, 0], [-1, 0, 0, 1], [0, 1, 1, 0], [1, 0, 0, -1], [0, -1, -1, 0]];
  const key = (x, y) => (x + 64) * 256 + y + 64, turn = (o, x, y) => [o[0] * x + o[1] * y, o[2] * x + o[3] * y];
  const NEAR = [[1, 0], [0, 1], [-1, 0], [0, -1]];

  function flood(cells, set, open) {   // the cells reached from the first one; open(x, y, side) = no cut there
    const seen = new Set([key(cells[0][0], cells[0][1])]), out = [cells[0]];
    for (let i = 0; i < out.length; i++) {
      const [x, y] = out[i];
      for (let s = 0; s < 4; s++) {
        const a = x + NEAR[s][0], b = y + NEAR[s][1], k = key(a, b);
        if (!set.has(k) || seen.has(k) || (open && !open(x, y, s))) { continue; }
        seen.add(k); out.push([a, b]);
      }
    }
    return out;
  }
  const setOf = (cells) => new Set(cells.map((c) => key(c[0], c[1])));
  // the side s of a cell, as the grid edge between two corners: 'x,y,h|v'
  function wall(x, y, s) {   // 0 right, 1 below, 2 left, 3 above
    if (s === 0 || s === 2) { const at = s === 0 ? x + 1 : x; return at + ',' + y + ',v'; }
    const at = s === 1 ? y + 1 : y; return x + ',' + at + ',h';
  }
  const edge = (p, q) => (p[0] === q[0] ? p[0] + ',' + Math.min(p[1], q[1]) + ',v' : Math.min(p[0], q[0]) + ',' + p[1] + ',h');

  // a row of text a line, '#' = cell
  function read(text) {   // no flatMap: it is above the lint floor (Chrome 60)
    const out = [];
    for (const [y, r] of text.split('/').entries()) { for (const [x, c] of [...r].entries()) { if (c === '#') { out.push([x, y]); } } }
    return out;
  }

  function figure(text) {
    const cells = read(text), set = setOf(cells), has = (x, y) => set.has(key(x, y));
    const w = Math.max(...cells.map((c) => c[0])) + 1, h = Math.max(...cells.map((c) => c[1])) + 1;
    const around = (x, y) => has(x - 1, y - 1) + has(x, y - 1) + has(x - 1, y) + has(x, y);
    return {
      cells, set, has, w, h,
      inside: (x, y) => around(x, y) === 4,
      rim: (x, y) => { const n = around(x, y); return n > 0 && n < 4; },
      // can the knife go from corner p to the corner beside it? only between two cells of the figure
      passes: (p, q) => (p[0] === q[0] ? has(p[0] - 1, Math.min(p[1], q[1])) && has(p[0], Math.min(p[1], q[1])) : has(Math.min(p[0], q[0]), p[1] - 1) && has(Math.min(p[0], q[0]), p[1]))
    };
  }
  function split(F, path) {   // the pieces a cut leaves (two, when it goes from rim to rim)
    const cut = new Set(); for (let i = 1; i < path.length; i++) { cut.add(edge(path[i - 1], path[i])); }
    const a = flood(F.cells, F.set, (x, y, s) => !cut.has(wall(x, y, s))), in1 = setOf(a), b = F.cells.filter((c) => !in1.has(key(c[0], c[1])));
    return b.length ? [a, b] : [a];
  }
  // how piece b lies best on piece a: { op, dx, dy, hit } ; the same = every cell hit and none left. Of equal ones, the least turning
  function match(a, b) {
    const set = setOf(a); let best = null;
    OPS.forEach((o, op) => {
      const t = b.map((c) => turn(o, c[0], c[1])), votes = new Map();
      for (const p of t) { for (const q of a) { const k = key(q[0] - p[0], q[1] - p[1]); votes.set(k, (votes.get(k) || 0) + 1); } }
      for (const [k, hit] of votes) {
        if (best && hit <= best.hit) { continue; }
        best = { op, dx: Math.floor(k / 256) - 64, dy: (k % 256) - 64, hit };
      }
    });
    best.same = best.hit === a.length && a.length === b.length;
    best.lie = b.map((c) => { const p = turn(OPS[best.op], c[0], c[1]), x = p[0] + best.dx, y = p[1] + best.dy; return [x, y, set.has(key(x, y))]; });
    return best;
  }
  // the figure as one tile of a floor made only of itself moved, never turned: its two steps, or null
  function floor(cells) {
    const n = cells.length, all = [];
    for (let d = 1; d <= n; d++) {
      if (n % d) { continue; }
      const a = n / d;
      for (let b = 0; b < a; b++) {
        const seen = new Set();
        for (const [x, y] of cells) { const r = Math.floor(y / d), v = y - r * d, u = (((x - r * b) % a) + a) % a; seen.add(v * a + u); }
        if (seen.size === n) { all.push([[a, 0], [b, d]]); }
      }
    }
    return all[0] || null;
  }
  root.Halves = { OPS, NEAR, key, turn, flood, setOf, read, figure, split, match, floor, edge };
})(typeof window === 'undefined' ? globalThis : window);
