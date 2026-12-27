// Copyright (c) 2026 Cesio (cesio.dev). All rights reserved.
// 1.5.1 lab / board: the rules both pages share, no DOM (test/lab-board-151.test.js). Squares are [x, y], a grid is a flat array.
// Practice (no connection) deals and closes lines with the same rules as the server (gamekit-api/app/lab_board.py).
(function (root) {
  'use strict';
  const L = {};

  L.size = function (cells) {
    let w = 0, h = 0;
    cells.forEach(function (p) { w = Math.max(w, p[0] + 1); h = Math.max(h, p[1] + 1); });
    return [w, h];
  };

  // the squares (indexes) a piece takes at x, y on a w x h grid; null = part of it is outside
  L.at = function (cells, x, y, w, h) {
    const out = [];
    for (const p of cells) {
      const a = x + p[0], b = y + p[1];
      if (a < 0 || b < 0 || a >= w || b >= h) return null;
      out.push(b * w + a);
    }
    return out;
  };

  L.fits = function (grid, cells, x, y, w, h) {
    const at = L.at(cells, x, y, w, h);
    return !!at && at.every(function (k) { return !grid[k]; });
  };

  // the nearest place (in squares) to the fractional x, y where the piece fits, within `reach`; null = none
  L.snap = function (grid, cells, fx, fy, w, h, reach) {
    let best = null, d0 = reach * reach;
    for (let y = Math.floor(fy - reach); y <= fy + reach; y++) {
      for (let x = Math.floor(fx - reach); x <= fx + reach; x++) {
        const d = (x - fx) * (x - fx) + (y - fy) * (y - fy);
        if (d <= d0 && L.fits(grid, cells, x, y, w, h)) { best = [x, y]; d0 = d; }
      }
    }
    return best;
  };

  L.hasPlace = function (grid, cells, n) {
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (L.fits(grid, cells, x, y, n, n)) return true;
    return false;
  };

  L.lineCells = function (kind, i, n) {
    const out = [];
    for (let k = 0; k < n; k++) out.push(kind === 'r' ? i * n + k : k * n + i);
    return out;
  };

  // how many squares each row and column has: {r: [], c: []}
  L.counts = function (grid, n) {
    const r = new Array(n).fill(0), c = new Array(n).fill(0);
    for (let k = 0; k < n * n; k++) if (grid[k]) { r[Math.floor(k / n)]++; c[k % n]++; }
    return { r: r, c: c };
  };

  L.full = function (grid, n) {
    const t = L.counts(grid, n), out = [];
    t.r.forEach(function (v, i) { if (v === n) out.push(['r', i]); });
    t.c.forEach(function (v, i) { if (v === n) out.push(['c', i]); });
    return out;
  };

  // practice: put a piece (value v), clear what is full -> the lines [[kind, index]]
  L.drop = function (grid, cells, x, y, n, v) {
    L.at(cells, x, y, n, n).forEach(function (k) { grid[k] = v; });
    const gone = L.full(grid, n);
    gone.forEach(function (g) { L.lineCells(g[0], g[1], n).forEach(function (k) { grid[k] = 0; }); });
    return gone;
  };

  // ---- one solution
  // '5-1f-e:acf' or '5-1f-e' -> {w, h, on: [1 | 0], pieces: 'acf'}
  L.shape = function (text) {
    const two = text.split(':'), rows = two[0].split('-'), w = +rows.shift(), on = [];
    rows.forEach(function (r) { const v = Number.parseInt(r, 16); for (let x = 0; x < w; x++) on.push(v >> x & 1); });
    return { w: w, h: rows.length, on: on, pieces: two[1] || '' };
  };

  // the grid of a board being solved: -1 outside, 0 free, i + 1 = piece i. put[i] = [x, y] or null
  L.solving = function (shape, pieces, put, skip) {
    const g = shape.on.map(function (v) { return v ? 0 : -1; });
    put.forEach(function (at, i) {
      if (at && i !== skip) L.at(pieces[i], at[0], at[1], shape.w, shape.h).forEach(function (k) { g[k] = i + 1; });
    });
    return g;
  };

  L.done = function (shape, pieces, put) {
    return put.length === pieces.length && put.every(Boolean) && L.solving(shape, pieces, put, -1).every(function (v) { return v !== 0; });
  };

  // a saved placing read back from the phone: anything that does not fit any more is taken out
  L.clean = function (shape, pieces, put) {
    const out = pieces.map(function () { return null; });
    pieces.forEach(function (cells, i) {
      const at = Array.isArray(put) ? put[i] : null;
      if (Array.isArray(at) && Number.isInteger(at[0]) && Number.isInteger(at[1]) &&
        L.fits(L.solving(shape, pieces, out, -1), cells, at[0], at[1], shape.w, shape.h)) out[i] = [at[0], at[1]];
    });
    return out;
  };

  // lay the pieces of a tray in rows: [{x, y}] in squares and the size used; `wide` squares fit in one row
  L.tray = function (list, wide) {
    let x = 0, y = 0, tall = 0, right = 0;
    const at = list.map(function (cells) {
      const s = L.size(cells);
      if (x && x + s[0] > wide) { x = 0; y += tall + 0.8; tall = 0; }
      const p = [x, y];
      x += s[0] + 0.8;
      tall = Math.max(tall, s[1]);
      right = Math.max(right, x - 0.8);
      return p;
    });
    return { at: at, w: right, h: y + tall };
  };

  // coins for lines closed since the last visit: the first visit on a phone only takes the number (nothing is paid twice)
  L.owed = function (saved, now) { return Number.isInteger(saved) ? Math.max(0, now - saved) : 0; };

  if (typeof module !== 'undefined' && module.exports) module.exports = L;
  else root.LabBoardLogic = L;
})(typeof window === 'undefined' ? globalThis : window);
