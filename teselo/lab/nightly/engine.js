// Copyright (c) 2026 Cesio (cesio.dev). All rights reserved.
// 1.5.1 nightly (N1): the rule language. A game is a small object of parts ("spec"); this file plays any of them.
// Pure and deterministic (integers only), used by the page, by tools/lab/nightly-*.js and mirrored by gamekit-api/app/lab_nightly.py.
//
// spec: {v verb, m match, e effect, g gravity, f refill, w [twists], n side, k colours, p points, t moves, c paint shape, seed}
//   v  pop  tap a group of 2 or more      pick  tap a tile, it goes away      swap  two neighbours change places
//      slide a line moves one step round   turn  a 2x2 block turns              paint a cross changes to the next colour
//      drop put the next tile on a gap     push  the next tile enters a line    skate a tile glides until something stops it
//   m  line3 line4 square group4 group5 group6 diag3 run3 (three in a row, one, two, three)
//   e  clear | up (they join in one tile of the next kind) | blast (takes the neighbours) | stone (they stay as stone) | tint (neighbours take the colour)
//   g  -1 none, 0 right, 1 down, 2 left, 3 up      f  full | drip | none
//   w  gold (one colour pays triple, it changes every 3 moves) streak (scoring moves in a row pay more) spin (gravity turns every move)
//      mirror (the move is done on the other side too) echo (your previous move is done again) rocks (a stone every 3 moves)
// A cell is id * 16 + kind; kind 0 = gap, 1..9 = tiles, 15 = stone. A move is place * 4 + direction.
(function (root) {
  'use strict';
  const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1], STONE = 15, TOP = 8, DEEP = 12;
  const CROSS = { plus: [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]], ex: [[0, 0], [1, 1], [-1, -1], [1, -1], [-1, 1]], arms: [[1, 0], [-1, 0], [0, 1], [0, -1]] };
  const has = (G, w) => G.w.includes(w), div = (a, b) => Math.trunc(a / b), kind = (b, i) => b[i] & 15;
  const solid = (v) => v !== 0 && v !== STONE, inside = (n, x, y) => x >= 0 && y >= 0 && x < n && y < n;

  function rnd(s, m) {   // mulberry32, state in s.r
    s.r = Math.imul(s.r + 0x6D2B79F5, 1);
    let t = Math.imul(s.r ^ (s.r >>> 15), 1 | s.r);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) % m;
  }
  const spawnKinds = (G) => (G.e === 'up' ? 3 : G.k);
  const tile = (s, v) => (++s.id) * 16 + v;

  // ---- matches: a mask of the cells that take part ----
  const ORTHO = [[1, 0], [0, 1]], DIAG = [[1, 1], [-1, 1]], ALL = [0, 1, 2, 3], lineTab = {}, nearTab = {};
  function lines(n, len, steps, key) {   // every run of len cells on the board, flat
    const k = n * 100 + len * 10 + key;
    if (!lineTab[k]) {
      const out = [];
      for (let i = 0; i < n * n; i++) {
        for (const [dx, dy] of steps) {
          if (!inside(n, i % n + dx * (len - 1), div(i, n) + dy * (len - 1))) { continue; }
          for (let j = 0; j < len; j++) { out.push(i + j * (dx + dy * n)); }
        }
      }
      lineTab[k] = Int16Array.from(out);
    }
    return lineTab[k];
  }
  const RING = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];
  function near(n, diag) {   // the neighbours of every cell
    const k = n * 2 + (diag ? 1 : 0), steps = diag ? RING : RING.filter(([x, y]) => !x || !y);
    if (!nearTab[k]) {
      nearTab[k] = Array.from({ length: n * n }, (_, i) => steps.filter(([dx, dy]) => inside(n, i % n + dx, div(i, n) + dy)).map(([dx, dy]) => i + dx + dy * n));
    }
    return nearTab[k];
  }
  function runAt(b, tab, i, len, same) {   // len cells from tab[i] are the same kind, or go up / down one by one
    const v = kind(b, tab[i]);
    if (!solid(v)) { return false; }
    const d = same ? 0 : kind(b, tab[i + 1]) - v;
    if (!same && d !== 1 && d !== -1) { return false; }
    for (let j = 1; j < len; j++) { const u = kind(b, tab[i + j]); if (!u || u !== v + d * j) { return false; } }   // 2, 1, gap is no run
    return true;
  }
  function markLine(b, tab, mask, len, same) {
    let any = false;
    for (let i = 0; i < tab.length; i += len) {
      if (!runAt(b, tab, i, len, same)) { continue; }
      any = true;
      for (let j = 0; j < len; j++) { mask[tab[i + j]] = 1; }
    }
    return any;
  }
  // the connected cells of the same kind from i; {only: a mask to stay in, mixed: any kind, diag: corners count}
  function flood(b, n, i, seen, o) {
    const v = kind(b, i), out = [i], tab = near(n, o && o.diag), only = o && o.only, mixed = o && o.mixed;
    seen[i] = 1;
    for (const a of out) {
      for (const j of tab[a]) {
        if (seen[j] || (only && !only[j]) || (mixed ? !kind(b, j) : kind(b, j) !== v)) { continue; }
        seen[j] = 1; out.push(j);
      }
    }
    return out;
  }
  function markSquares(b, n, mask) {
    let any = false;
    for (let i = 0; i < n * (n - 1); i++) {
      const v = kind(b, i);
      if (i % n === n - 1 || !solid(v) || kind(b, i + 1) !== v || kind(b, i + n) !== v || kind(b, i + n + 1) !== v) { continue; }
      for (const j of [i, i + 1, i + n, i + n + 1]) { mask[j] = 1; }
      any = true;
    }
    return any;
  }
  function markGroups(b, n, mask, need) {
    const seen = new Uint8Array(n * n);
    let any = false;
    for (let i = 0; i < n * n; i++) {
      if (seen[i] || !solid(kind(b, i))) { continue; }
      const c = flood(b, n, i, seen);
      if (c.length >= need) { any = true; for (const j of c) { mask[j] = 1; } }
    }
    return any;
  }
  function find(G, b, mask) {
    const n = G.n;
    mask.fill(0);
    switch (G.m) {
      case 'line3': return markLine(b, lines(n, 3, ORTHO, 0), mask, 3, true);
      case 'line4': return markLine(b, lines(n, 4, ORTHO, 0), mask, 4, true);
      case 'diag3': return markLine(b, lines(n, 3, DIAG, 1), mask, 3, true);
      case 'run3': return markLine(b, lines(n, 3, ORTHO, 0), mask, 3, false);
      case 'square': return markSquares(b, n, mask);
      default: return markGroups(b, n, mask, +G.m.slice(5));
    }
  }

  // ---- board physics ----
  // cell j of line a, counted from the side that direction d comes from
  function along(n, a, d, j) { const q = d < 2 ? j : n - 1 - j; return d % 2 ? q * n + a : a * n + q; }
  function settleLine(b, n, a, up) {
    let to = 0, moved = false;
    for (let j = 0; j < n; j++) {
      const i = along(n, a, up, j);
      if (!kind(b, i)) { continue; }
      if (j !== to) { b[along(n, a, up, to)] = b[i]; b[i] = 0; moved = true; }
      to++;
    }
    return moved;
  }
  function settle(G, s) {
    if (s.g < 0) { return false; }
    let moved = false;
    for (let a = 0; a < G.n; a++) { if (settleLine(s.b, G.n, a, (s.g + 2) % 4)) { moved = true; } }   // from the floor up
    return moved;
  }
  function calm(G, s, fresh) {   // new tiles never give a match by luck: change the ones that do
    const mask = new Uint8Array(G.n * G.n), K = spawnKinds(G);
    for (let r = 0; r < 6 && G.v !== 'pop'; r++) {
      if (!find(G, s.b, mask)) { return; }
      const bad = fresh.filter((i) => mask[i]);
      if (!bad.length) { return; }
      for (const i of bad) { s.b[i] = (s.b[i] & ~15) | (1 + rnd(s, K)); }
    }
  }
  function refill(G, s) {
    const fresh = [];
    for (let i = 0; i < s.b.length; i++) { if (!kind(s.b, i)) { s.b[i] = tile(s, 1 + rnd(s, spawnKinds(G))); fresh.push(i); } }
    calm(G, s, fresh);
    return fresh.length > 0;
  }
  function gapAt(s) {
    const gaps = [];
    for (let i = 0; i < s.b.length; i++) { if (!kind(s.b, i)) { gaps.push(i); } }
    return gaps.length ? gaps[rnd(s, gaps.length)] : -1;
  }

  // ---- what a match does ----
  const goldOf = (G, s) => (has(G, 'gold') ? 1 + (div(s.turn, 3) % G.k) : 0);
  function around(G, cells, fn) {
    const inC = new Uint8Array(G.n * G.n), tab = near(G.n, false);
    for (const i of cells) { inC[i] = 1; }
    for (const i of cells) { for (const j of tab[i]) { if (!inC[j]) { inC[j] = 1; fn(j); } } }
  }
  function worth(G, s, cells, chain) {
    const v = kind(s.b, cells[0]), size = cells.length, gold = goldOf(G, s);
    let pts = (G.p === 'big' ? size * size : size * 3) * Math.min(chain, 5) * (G.e === 'up' ? v : 1);
    if (gold && cells.some((i) => kind(s.b, i) === gold)) { pts *= 3; }
    return has(G, 'streak') ? pts * Math.min(1 + s.streak, 5) : pts;
  }
  function spill(G, b, v, j) {   // what a match does to a neighbour; returns points
    const u = kind(b, j);
    if (u === STONE) { b[j] = 0; return 2; }
    if (u && G.e === 'blast') { b[j] = 0; return 1; }
    if (u && G.e === 'tint') { b[j] = (b[j] & ~15) | v; }
    return 0;
  }
  function effect(G, s, cells, chain, touch, rec) {
    const b = s.b, v = kind(b, cells[0]);
    let pts = worth(G, s, cells, chain);
    if (G.e === 'stone') { for (const i of cells) { b[i] = (b[i] & ~15) | STONE; } } else {
      const at = cells.includes(touch) ? touch : cells[0], keep = b[at];
      around(G, cells, (j) => { pts += spill(G, b, v, j); });
      for (const i of cells) { b[i] = 0; }
      if (G.e === 'up' && v < TOP) { b[at] = (keep & ~15) | (v + 1); }
    }
    if (rec) { rec.hits.push({ cells: [...cells], pts, chain, v }); }
    return pts;
  }
  const snap = (s, rec, why) => { if (rec) { rec.frames.push({ b: [...s.b], why, g: s.g, hits: rec.hits.splice(0) }); } };

  function hitAll(G, s, mask, chain, touch, rec) {
    const seen = new Uint8Array(s.b.length), sets = [], how = { only: mask, mixed: G.m === 'run3', diag: G.m === 'diag3' };
    let got = 0;
    for (let i = 0; i < s.b.length; i++) { if (mask[i] && !seen[i]) { sets.push(flood(s.b, G.n, i, seen, how)); } }
    for (const c of sets) {
      const live = c.filter((i) => kind(s.b, i));   // a neighbour's blast may have taken some
      if (live.length) { got += effect(G, s, live, chain, touch, rec); }
    }
    return got;
  }
  function resolve(G, s, touch, chain, rec) {
    const mask = new Uint8Array(s.b.length);
    let got = 0;
    for (let loop = 1; loop <= DEEP; loop++) {
      if (settle(G, s)) { snap(s, rec, 'fall'); }
      if (G.f === 'full' && refill(G, s)) { snap(s, rec, 'new'); }
      if (G.v === 'pop' || !find(G, s.b, mask)) { break; }
      got += hitAll(G, s, mask, chain + loop, touch, rec);
      snap(s, rec, 'hit');
    }
    return got;
  }

  // ---- moves: each does the hand's part and returns the cell it touched ----
  const next = (G, s) => { const t = tile(s, s.q.shift()); s.q.push(1 + rnd(s, spawnKinds(G))); return t; };
  const HAND = {
    pick(G, s, a) { s.b[a] = 0; return a; },
    swap(G, s, a, d) { const b = s.b, j = a + DX[d] + DY[d] * G.n, x = b[a]; b[a] = b[j]; b[j] = x; return j; },
    turn(G, s, a) { const b = s.b, n = G.n, x = b[a]; b[a] = b[a + n]; b[a + n] = b[a + n + 1]; b[a + n + 1] = b[a + 1]; b[a + 1] = x; return a; },
    paint(G, s, a) {
      const b = s.b;
      for (const i of crossAt(G, a)) { if (solid(kind(b, i))) { b[i] = (b[i] & ~15) | (kind(b, i) % G.k + 1); } }
      return a;
    },
    drop(G, s, a) { s.b[a] = next(G, s); return a; },
    skate(G, s, a, d) { const to = glide(G, s.b, a, d), x = s.b[a]; s.b[a] = 0; s.b[to] = x; return to; },
    slide(G, s, a, d) {
      const b = s.b, n = G.n, last = b[along(n, a, d, n - 1)];
      for (let j = n - 1; j > 0; j--) { b[along(n, a, d, j)] = b[along(n, a, d, j - 1)]; }
      b[along(n, a, d, 0)] = last;
      return -1;
    },
    push(G, s, a, d) {   // the first gap takes the push; with none, the last tile falls out
      const b = s.b, n = G.n;
      let j = 0;
      while (j < n - 1 && kind(b, along(n, a, d, j))) { j++; }
      for (; j > 0; j--) { b[along(n, a, d, j)] = b[along(n, a, d, j - 1)]; }
      b[along(n, a, d, 0)] = next(G, s);
      return along(n, a, d, 0);
    },
  };
  function crossAt(G, a) { return CROSS[G.c].filter(([x, y]) => inside(G.n, a % G.n + x, div(a, G.n) + y)).map(([x, y]) => a + x + y * G.n); }
  function glide(G, b, a, d) {
    let x = a % G.n, y = div(a, G.n);
    while (inside(G.n, x + DX[d], y + DY[d]) && !kind(b, (y + DY[d]) * G.n + x + DX[d])) { x += DX[d]; y += DY[d]; }
    return y * G.n + x;
  }
  function act(G, s, mv, rec) {
    const a = mv >> 2;
    if (G.v === 'pop') {
      const got = effect(G, s, flood(s.b, G.n, a, new Uint8Array(s.b.length)), 1, a, rec);
      snap(s, rec, 'hit');
      return { touch: a, got };
    }
    const touch = HAND[G.v](G, s, a, mv & 3);
    snap(s, rec, 'hand');
    return { touch, got: 0 };
  }

  const ask = (G, b, a, d) => (inside(G.n, a % G.n + DX[d], div(a, G.n) + DY[d]) ? kind(b, a + DX[d] + DY[d] * G.n) : -1);   // the kind next door, -1 outside
  const CAN = {
    pop: (G, b, a, d, v) => solid(v) && ALL.some((e) => ask(G, b, a, e) === v),
    pick: (G, b, a, d, v) => solid(v),
    paint: (G, b, a, d, v) => v !== STONE && (G.c === 'arms' || v !== 0),
    drop: (G, b, a, d, v) => v === 0,
    swap(G, b, a, d, v) { const u = d < 2 ? ask(G, b, a, d) : -1; return u !== -1 && u !== v && u !== STONE && v !== STONE; },
    turn(G, b, a, d, v) {
      if (a % G.n === G.n - 1 || a >= G.n * (G.n - 1)) { return false; }
      const q = [v, kind(b, a + 1), kind(b, a + G.n), kind(b, a + G.n + 1)];
      return !q.includes(STONE) && q.some((u) => u !== v);
    },
    skate: (G, b, a, d, v) => solid(v) && ask(G, b, a, d) === 0,
    push: (G, b, a) => a < G.n,
    slide(G, b, a, d) {
      if (a >= G.n) { return false; }
      const f = kind(b, along(G.n, a, d, 0));
      for (let j = 1; j < G.n; j++) { if (kind(b, along(G.n, a, d, j)) !== f) { return true; } }
      return false;
    },
  };
  const WAYS = { slide: 1, push: 1, skate: 1, swap: 1 }, SIDE = { slide: 1, push: 1 };
  function legal(G, s, mv) {
    const a = mv >> 2, d = mv & 3;
    return mv >= 0 && a < s.b.length && (d === 0 || !!WAYS[G.v]) && CAN[G.v](G, s.b, a, d, kind(s.b, a));
  }
  function moves(G, s) {
    const out = [], top = (SIDE[G.v] ? G.n : G.n * G.n) * 4, step = WAYS[G.v] ? 1 : 4;
    if (s.left > 0) { for (let mv = 0; mv < top; mv += step) { if (legal(G, s, mv)) { out.push(mv); } } }
    return out;
  }
  function flip(G, mv) {   // the same move on the other side (left <-> right)
    const n = G.n, a = mv >> 2, d = mv & 3, x = a % n, row = a - x, back = d % 2 ? d : 2 - d;
    if (SIDE[G.v]) { return d % 2 ? (n - 1 - a) * 4 + d : a * 4 + back; }
    if (G.v === 'turn' || (G.v === 'swap' && d === 0)) { return x === n - 1 ? -1 : (row + n - 2 - x) * 4; }
    return (row + n - 1 - x) * 4 + (G.v === 'skate' ? back : d);
  }

  const FULL = { pop: 100, pick: 100, drop: 25 };   // % of the board filled at the start when it does not refill
  function start(G, seed) {
    const s = { b: new Int32Array(G.n * G.n), r: Math.trunc(seed === undefined ? G.seed : seed), id: 0, q: [], g: G.g, left: G.t, turn: 0, streak: 0, score: 0, last: -1 };
    const share = G.f === 'full' ? 100 : FULL[G.v] || 50, fresh = [];
    for (let i = 0; i < s.b.length; i++) { if (rnd(s, 100) < share) { s.b[i] = tile(s, 1 + rnd(s, spawnKinds(G))); fresh.push(i); } }
    calm(G, s, fresh);
    if (settle(G, s)) { calm(G, s, [...s.b.keys()].filter((i) => kind(s.b, i))); }
    for (let i = 0; i < 3; i++) { s.q.push(1 + rnd(s, spawnKinds(G))); }
    return s;
  }
  function drip(G, s) {
    const fresh = [];
    for (let i = 0; i < 2; i++) {
      const j = gapAt(s);
      if (j >= 0) { s.b[j] = tile(s, 1 + rnd(s, spawnKinds(G))); fresh.push(j); }
    }
    return fresh;
  }
  function world(G, s, rec) {   // after the hand: new tiles, stones, gravity
    const fresh = G.f === 'drip' ? drip(G, s) : [];
    if (has(G, 'rocks') && s.turn % 3 === 0) {
      const j = rnd(s, s.b.length);
      if (kind(s.b, j) !== STONE) { s.b[j] = tile(s, STONE); }
      snap(s, rec, 'rock');
    }
    if (fresh.length) { calm(G, s, fresh); snap(s, rec, 'new'); }
    if (has(G, 'spin') && s.g >= 0) { s.g = (s.g + 1) % 4; }
    if (settle(G, s)) { snap(s, rec, 'fall'); }   // tiles at rest; what now touches counts on the next move
  }
  function play(G, s, mv, rec) {   // one turn; returns the points it made. rec = {frames: [], hits: []} to draw it
    const prev = s.last;
    let got = 0;
    const once = (m) => { const r = act(G, s, m, rec); got += r.got + resolve(G, s, r.touch, r.got ? 1 : 0, rec); };
    once(mv);
    const other = has(G, 'mirror') ? flip(G, mv) : mv;
    if (other !== mv && legal(G, s, other)) { once(other); }
    if (has(G, 'echo') && prev >= 0 && legal(G, s, prev)) { once(prev); }
    s.last = mv; s.score += got; s.streak = got ? s.streak + 1 : 0; s.turn++; s.left--;
    world(G, s, rec);
    return got;
  }
  const copy = (s) => ({ b: new Int32Array(s.b), r: s.r, id: s.id, q: [...s.q], g: s.g, left: s.left, turn: s.turn, streak: s.streak, score: s.score, last: s.last });

  const api = { start, play, moves, legal, copy, goldOf, find, flip, rnd, has, kind, flood, along, glide, crossAt, STONE, DX, DY };
  if (typeof module === 'object' && module.exports) { module.exports = api; } else { root.NightlyEngine = api; }
})(typeof window === 'undefined' ? globalThis : window);
