/* Teselo core: pure game logic (no DOM). Loaded by the page and by test/core.test.js in node. */
(function (root) {
  'use strict';
  // 0.9.0 board mechanics (ids, board codes, state): game/mechanics.js, loaded first
  const M = root.TeseloMech || (typeof require === 'function' ? require('./mechanics.js') : null);
  const WALL = M.WALL, FACTORY = M.FACTORY, LOCK = M.LOCK;

  const N = 8;              // board is N x N
  const TRAY = 3;           // pieces offered at once
  const DAILY_TRAYS = 12;   // a daily challenge is 12 trays (36 pieces)
  const EPOCH = '2026-10-26'; // daily #1

  // ---- seeded RNG -------------------------------------------------------
  // cyrb53-style string hash -> 32-bit seed, then mulberry32.
  function hashString(str) {
    let h1 = 0xdeadbeef ^ str.length, h2 = 0x41c6ce57 ^ str.length;
    for (let i = 0; i < str.length; i++) {
      const ch = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (h1 ^ h2) >>> 0;
  }

  function rng(seed) {
    let a = seed >>> 0;
    const f = function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    f.state = function () { return a; };
    return f;
  }

  // ---- dates ------------------------------------------------------------
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function dateKey(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function dayNumber(key) {
    // whole days between EPOCH and key, both read as UTC midnights; #1 on EPOCH
    const p = key.split('-'), e = EPOCH.split('-');
    const a = Date.UTC(+p[0], +p[1] - 1, +p[2]), b = Date.UTC(+e[0], +e[1] - 1, +e[2]);
    return Math.round((a - b) / 86400000) + 1;
  }
  function prevKey(key) {
    const p = key.split('-');
    const t = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]) - 86400000);
    return t.getUTCFullYear() + '-' + pad(t.getUTCMonth() + 1) + '-' + pad(t.getUTCDate());
  }

  // ---- pieces -----------------------------------------------------------
  // Each shape is a list of [row, col] cells. Weight = relative chance.
  const SHAPES = [];
  function norm(cells) {
    let r0 = Infinity, c0 = Infinity;
    cells.forEach(function (p) { r0 = Math.min(r0, p[0]); c0 = Math.min(c0, p[1]); });
    const out = cells.map(function (p) { return [p[0] - r0, p[1] - c0]; });
    out.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
    return out;
  }
  function rot(cells) { return norm(cells.map(function (p) { return [p[1], -p[0]]; })); }
  function key(cells) { return cells.map(function (p) { return p.join(','); }).join(';'); }
  function addAll(name, base, weight, mirror) {
    const seen = {}, variants = [], c = norm(base);
    const sets = [c];
    if (mirror) sets.push(norm(c.map(function (p) { return [p[0], -p[1]]; })));
    sets.forEach(function (s) {
      for (let i = 0; i < 4; i++) {
        const k = key(s);
        if (!seen[k]) { seen[k] = 1; variants.push(s); }
        s = rot(s);
      }
    });
    variants.forEach(function (v) { SHAPES.push({ name: name, cells: v, w: weight / variants.length }); });
  }
  addAll('dot', [[0, 0]], 3);
  addAll('i2', [[0, 0], [0, 1]], 6);
  addAll('i3', [[0, 0], [0, 1], [0, 2]], 7);
  addAll('v3', [[0, 0], [1, 0], [1, 1]], 7);
  addAll('i4', [[0, 0], [0, 1], [0, 2], [0, 3]], 7);
  addAll('o4', [[0, 0], [0, 1], [1, 0], [1, 1]], 7);
  addAll('t4', [[0, 0], [0, 1], [0, 2], [1, 1]], 6);
  addAll('s4', [[0, 1], [0, 2], [1, 0], [1, 1]], 5, true);
  addAll('l4', [[0, 0], [1, 0], [2, 0], [2, 1]], 7, true);
  addAll('i5', [[0, 0], [0, 1], [0, 2], [0, 3], [0, 4]], 4);
  addAll('r6', [[0, 0], [0, 1], [0, 2], [1, 0], [1, 1], [1, 2]], 4);
  addAll('l5', [[0, 0], [1, 0], [2, 0], [2, 1], [2, 2]], 4);
  addAll('o9', [[0, 0], [0, 1], [0, 2], [1, 0], [1, 1], [1, 2], [2, 0], [2, 1], [2, 2]], 3);
  // 0.10.1 DEAL: rare shapes (Aventura from level 50, levels with def.rare only). Appended AFTER the base set with weight
  // 0: pickShape / TOTAL_W / the bias pools never reach them, so the daily stream, the server verifier
  // (gamekit-api verifiers/teselo.py) and every saved tray index are bit-for-bit what 0.10.0 had. Game._piece swaps a
  // dealt piece for one of them with probability level.rare (its own RNG stream, see _aux).
  const BASE_SHAPES = SHAPES.length;
  addAll('d2', [[0, 0], [1, 1]], 0, true);                          // diagonal pair (2 variants)
  addAll('d3', [[0, 0], [1, 1], [2, 2]], 0, true);                  // diagonal three (2 variants)
  addAll('x5', [[0, 1], [1, 0], [1, 1], [1, 2], [2, 1]], 0);        // plus (1 variant)
  addAll('u5', [[0, 0], [0, 2], [1, 0], [1, 1], [1, 2]], 0);        // U (4 rotations)
  const RARE = ['d2', 'd3', 'x5', 'u5'], RARE_IDX = {};
  for (let si = BASE_SHAPES; si < SHAPES.length; si++) {
    const nm = SHAPES[si].name;
    if (!RARE_IDX[nm]) RARE_IDX[nm] = [];
    RARE_IDX[nm].push(si);
  }
  function isRare(i) { return i >= BASE_SHAPES && i < SHAPES.length; }
  // ---- 0.15.0 CRAFT: a level's own piece set (signature levels: levels.js SIGNATURE, gamekit coord/v0150/specs/CRAFT.md) ----
  // Strictly opt-in: a level def without these fields deals bit for bit as before (test/levels-hash.test.js, test/craft.test.js).
  //   pool  ['i2', ['o4', 3], ...]  shape names (base or rare), optional weight: every piece of the level is one of them, by
  //         its base weight (a rare shape: POOL_W), one main-stream draw for the shape and one for the colour (as makePiece).
  //         No rare swap, no bias; the help (assist, stuck tray, Buena mano, Pieza favorita) only deals shapes of the pool.
  //   open  [['i4', 'i3:1', 'i2'], ['dot']]  the first trays, the same on EVERY attempt: 'name' = its first variant,
  //         'name:k' = variant k in SHAPES order, a cell list, or a SHAPES index; a tray with fewer than 3 entries is filled
  //         by the level's dealer. A scripted tray is never re-rolled, helped or changed by a pet.
  //   same  true: every tray is three copies of one pool shape (one colour).
  // In the game and its saves: level.pool = [[SHAPES index, weight]...] (every variant of each name, the weight split
  // evenly), level.open = [[SHAPES index...]...], level.same = 1.
  const BY_NAME = {};
  SHAPES.forEach(function (s, i) {
    if (!BY_NAME[s.name]) BY_NAME[s.name] = [];
    BY_NAME[s.name].push(i);
  });
  const POOL_W = { d2: 5, d3: 5, x5: 4, u5: 4 };   // a rare shape's weight in a pool (its base weight is 0: never in the plain stream)
  function nameWeight(nm) { return POOL_W[nm] || BY_NAME[nm].reduce(function (a, i) { return a + SHAPES[i].w; }, 0); }
  function poolOf(list) {
    if (!Array.isArray(list) || !list.length) return null;
    const out = []; let tot = 0;
    list.forEach(function (e) {
      const k = Array.isArray(e) ? e[0] : e, w0 = Array.isArray(e) ? +e[1] : NaN;
      if (typeof k === 'number') { if (SHAPES[k] && w0 > 0) { out.push([Math.trunc(k), w0]); tot += w0; } return; }   // already resolved
      const vs = BY_NAME[k];
      if (!vs) return;
      const w = (w0 > 0 ? w0 : nameWeight(k)) / vs.length;
      vs.forEach(function (i) { out.push([i, w]); tot += w; });
    });
    return out.length && tot > 0 ? { list: out } : null;
  }
  // 'name' | 'name:k' | SHAPES index | cell list -> SHAPES index, -1 = unknown
  function shapeOf(x) {
    if (typeof x === 'number') return SHAPES[x] ? Math.trunc(x) : -1;
    if (typeof x === 'string') { const p = x.split(':'), vs = BY_NAME[p[0]], k = +p[1] || 0; return vs && vs[k] != null ? vs[k] : -1; }
    if (Array.isArray(x) && x.length && Array.isArray(x[0])) { const k = key(norm(x)); for (let s = 0; s < SHAPES.length; s++) if (key(SHAPES[s].cells) === k) return s; }
    return -1;
  }
  function openOf(list) {
    if (!Array.isArray(list) || !list.length) return null;
    const out = list.map(function (t) { return (Array.isArray(t) ? t : []).slice(0, TRAY).map(shapeOf).filter(function (s) { return s >= 0; }); });
    return out.some(function (t) { return t.length; }) ? out : null;
  }
  // u in [0, 1) -> the SHAPES index it picks among [[index, weight]...]
  function weighted(list, u) {
    let tot = 0, k;
    for (k = 0; k < list.length; k++) tot += list[k][1];
    let x = u * tot;
    for (k = 0; k < list.length; k++) { x -= list[k][1]; if (x < 0) return list[k][0]; }
    return list[list.length - 1][0];
  }
  const TOTAL_W = SHAPES.reduce(function (s, p) { return s + p.w; }, 0);
  const COLORS = 7;
  // 0.10.5 PETS: the Pieza favorita families (coord/v0105/PETS-DESIGN.md §5.2): a re-drawn piece is one of the family's base
  // shapes, by their base weights. small = the 1-3 cell pieces, nobig = all but the four big ones, line = the straight ones
  const BIG = ['o9', 'r6', 'l5', 'i5'];
  const FAMILY = {
    small: function (nm) { return ['dot', 'i2', 'i3', 'v3'].includes(nm); },
    nobig: function (nm) { return !BIG.includes(nm); },
    line: function (nm) { return ['i3', 'i4', 'i5'].includes(nm); }
  };
  const FAM_IDX = {};
  Object.keys(FAMILY).forEach(function (f) {
    const idx = [], cum = []; let tot = 0;
    for (let s = 0; s < BASE_SHAPES; s++) {
      if (!FAMILY[f](SHAPES[s].name)) continue;
      tot += SHAPES[s].w; idx.push(s); cum.push(tot);
    }
    FAM_IDX[f] = { idx: idx, cum: cum, tot: tot };
  });
  function famPick(f, u) {
    const F = FAM_IDX[f], x = u * F.tot;
    for (let k = 0; k < F.idx.length; k++) if (x < F.cum[k]) return F.idx[k];
    return F.idx[F.idx.length - 1];
  }

  function pickShape(rand) {
    let x = rand() * TOTAL_W;
    for (let i = 0; i < BASE_SHAPES; i++) { x -= SHAPES[i].w; if (x < 0) return i; }
    return BASE_SHAPES - 1;   // float edge: the last BASE shape (what SHAPES.length - 1 was before the rare ones)
  }
  // Level piece pools: bias > 0 favours big pieces (hard levels), bias < 0 small friendly ones (easy levels and
  // the silent help after repeated fails). Each shape's weight is multiplied by exp(bias * (cells - 4)).
  // bias 0 (endless, daily) keeps the plain pool and the exact RNG stream the ranking server replays.
  const BIAS_W = {};
  function biasWeights(bias) {
    const k = bias.toFixed(3);
    if (BIAS_W[k]) return BIAS_W[k];
    const w = SHAPES.map(function (s) { return s.w * Math.exp(bias * (s.cells.length - 4)); });
    const tot = w.reduce(function (a, v) { return a + v; }, 0);
    BIAS_W[k] = { w: w, tot: tot };
    return BIAS_W[k];
  }
  function pickShapeBiased(rand, bias) {
    const b = biasWeights(bias); let x = rand() * b.tot;
    for (let i = 0; i < BASE_SHAPES; i++) { x -= b.w[i]; if (x < 0) return i; }
    return BASE_SHAPES - 1;
  }
  function makePiece(rand, bias) {
    const s = bias ? pickShapeBiased(rand, bias) : pickShape(rand);
    return { shape: s, cells: SHAPES[s].cells, color: Math.floor(rand() * COLORS), used: false };
  }
  function makeTray(rand, bias) {
    const t = [];
    for (let i = 0; i < TRAY; i++) t.push(makePiece(rand, bias));
    return t;
  }

  // ---- board ------------------------------------------------------------
  // board: flat array N*N, -1 empty, else color index
  function emptyBoard() { const b = []; for (let i = 0; i < N * N; i++) { b.push(-1); } return b; }
  // a fixed block of the board mechanics (wall, rock factory, chained cell): never a tile a clear removes as such
  function isFixed(v) { return v === WALL || v === FACTORY || v === LOCK; }
  function hasFixed(b) { return b.some(isFixed); }

  function canPlace(board, cells, r, c) {
    for (let i = 0; i < cells.length; i++) {
      const rr = r + cells[i][0], cc = c + cells[i][1];
      if (rr < 0 || cc < 0 || rr >= N || cc >= N) return false;
      if (board[rr * N + cc] !== -1) return false;
    }
    return true;
  }

  function fitsAnywhere(board, cells) {
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) if (canPlace(board, cells, r, c)) return true;
    return false;
  }

  // rows/cols that would be complete after placing cells at r,c (board unchanged)
  function linesAfter(board, cells, r, c) {
    const b = [...board];
    cells.forEach(function (p) { b[(r + p[0]) * N + c + p[1]] = 0; });
    return fullLines(b);
  }

  // a chained cell (mechanics LOCK) never counts as full
  function fullLines(b) {
    const rows = [], cols = [];
    for (let i = 0; i < N; i++) {
      let rf = true, cf = true;
      for (let j = 0; j < N; j++) {
        const x = b[i * N + j], y = b[j * N + i];
        if (x === -1 || x === LOCK) rf = false;
        if (y === -1 || y === LOCK) cf = false;
      }
      if (rf) rows.push(i);
      if (cf) cols.push(i);
    }
    return { rows: rows, cols: cols };
  }

  function clearScore(lines, combo) {
    // lines cleared at once: 1 -> 10, 2 -> 30, 3 -> 60, 4 -> 100 ...; x combo step
    if (!lines) return 0;
    return 10 * lines * (lines + 1) / 2 * (1 + combo);
  }

  // ---- game -------------------------------------------------------------
  // opts: { seed: number, daily: bool, level: levelDef }
  //   levelDef (see levels.js): { id, seed, goal: {type: 'lines'|'gems'|'score'|'ice'|'boss', target}, moves,
  //                              board: flat N*N (-1 empty, 0..6 colour, STONE, WALL, FACTORY, LOCK),
  //                              gems: flat N*N (1 = gem on that cell), mech: board mechanics state (mechanics.js),
  //                              boss: the boss spec of a boss level (slice B, echoed) }
  //   'ice' goal: crack N ice layers. 'boss' goal: drain N hit points; a clear deals its line points / 10
  //   (lines * (lines + 1) / 2 * (1 + combo)) plus 1 per lightning fired.
  const STONE = 7;
  const ASSIST_MAX = 0.9, RARE_MAX = 0.08;   // 0.10.1 DEAL: PLAN R6 (h <= .9) and (c) (rare share cap 8 %)
  function clampN(v, lo, hi) { return Math.max(lo, Math.min(hi, +v || 0)); }
  const BOOSTERS = ['rotate', 'bomb', 'undo', 'shuffle', 'blast', 'colour', 'moves'];   // 0.10.0 L: blast (level 20), colour (27), moves (34)

  function Game(opts) {
    this.daily = !!opts.daily;
    this.seed = opts.seed >>> 0;
    this.rand = rng(this.seed);
    this.board = emptyBoard();
    this.gems = null;      // level only: flat N*N, 1 where a gem sits
    this.level = null;
    this.score = 0;
    this.combo = 0;        // consecutive clear-streak level (0 = none)
    this.sinceClear = 0;   // placements since the last clear
    this.trayNo = 0;       // trays dealt so far
    this.moves = 0;
    this.lines = 0;
    this.gemsGot = 0;
    this.special = -1;     // liveops special (gamekit specials, BRIEF item 20): the cell that carries it, -1 = none
    this.trayLog = [];     // per tray: lines cleared during it (daily share string)
    this.over = false;
    this.done = false;     // daily finished all trays
    this.won = false;      // level goal reached
    this.stuck = false;    // over because nothing fits
    this.outOfMoves = false;
    this.continued = false;
    this.boostersUsed = 0;
    this.failB = null;     // 0.15.9 RC: the boosters used at the first fail, set by the first revive (DDA fairness)
    this._undo = null;
    this.mx = null;        // board mechanics state (levels only; mechanics.js), null = a plain board
    this.iceGot = 0;       // ice layers cracked ('ice' goal)
    this.exploded = false; // a bomb's fuse ran out (level lost)
    this.boss = null;      // boss level: { hp, max }
    this.paws = null;      // 0.10.5 PETS: flat N*N, the spawn number of the paw on that cell (0 = none), null = no paw yet
    this.petS = null;      // 0.10.5 PETS: { room, imp, paw, got } the pet's moves room left, Impulso fired, paws spawned / paid
    // 0.11.0 W2-B: Infinito only (no level, not the daily): the op log the ranking server replays (see "Infinito replay")
    // and the keep-alive trays still owed after a revive. null = no log (a level, the daily, a run saved before 0.11.0)
    this.elog = opts.level || opts.daily ? null : '';
    this.keep = 0;
    this.floors = 0;   // 1.9.0: the floors of Infinito's tower (game/tower.js); the server counts them again from the log
    // round 2: the run's id (a fresh random nonce) and its start day: with the install's player id they make the seed
    // (Core.endlessSeed), so a copied log never replays for another install or another day. '' = an unbound run
    this.rid = opts.rid || '';
    this.rday = opts.rday || '';
    if (opts.level) {
      const L = opts.level;
      this.level = { id: L.id, goal: { type: L.goal.type, target: L.goal.target }, moves: L.moves };
      // 0.15.0 CRAFT: the level's own piece set and scripted first trays (signature levels). A pool replaces bias and rare
      const pool = poolOf(L.pool), open = openOf(L.open);
      if (pool) { this.level.pool = pool.list; if (L.same) this.level.same = 1; }
      if (open) this.level.open = open;
      if (L.bias && !pool) this.level.bias = L.bias;   // piece pool (levels.js tier lever)
      if (L.help) this.level.help = 1;        // silent help after 3+ fails in a row (levels.forAttempt)
      if (L.stuck) this.level.stuck = 1;      // 0.9.1 T: stuck help (gamekit meta/stuck.js: 3 losses + 6 revives), see _stuckTray
      if (L.safe) this.level.safe = 1;        // 0.15.8: no fail state (level 1, levels.js HAND): _dealSafe, _settle
      if (L.calm && typeof L.calm === 'object' && !(Array.isArray(L.stages) && L.stages.length)) this.level.calm = calmOf(L.calm);   // not on show / prologue stage games (rails)   // 0.16.1 EASY: the anti-loss rules (calmOf, _calmDeal, _calmMoves, _calmRescue)
      if (L.feel && typeof L.feel === 'object' && !(Array.isArray(L.stages) && L.stages.length)) this.level.feel = feelOf(L.feel);   // 1.0.0 FEEL: gentle opening + JUSTO (_feelDeal)
      // 0.10.1 DEAL: graded assist h (gamekit P.coach, frozen per attempt; replaces help / stuck when present) and the rare
      // piece share (levels from 50 with the unlock). Both ride in the saved run (level is in FIELDS).
      if (L.assist != null && L.assist === +L.assist) this.level.assist = clampN(L.assist, 0, ASSIST_MAX);
      // 1.0.1: the part of that h the DDA dealt (levels.js ddaAssist): ui.js playerAssist never reports it as player help
      if (L.ddaH > 0 && L.ddaH === +L.ddaH) this.level.ddaH = clampN(L.ddaH, 0, ASSIST_MAX);
      if (L.rare > 0 && !pool) this.level.rare = clampN(L.rare, 0, RARE_MAX);
      if (L.pxm && typeof L.pxm === 'object') this.level.pxm = { ...L.pxm };   // 0.11.1 S2: a Reto's helped trays (_trayH)
      if (L.difficulty) this.level.difficulty = L.difficulty;
      if (L.boostMoves > 0) this.level.xm = Math.trunc(L.boostMoves);   // 0.11.0: moves a booster added (the level card's +3): no F6 points
      if (L.cont > 0) this.level.cont = Math.trunc(L.cont);   // 0.10.4 LEVELS: the tuned limit, the most one continue gives (contMoves)
      if (L.bm > 0) this.level.bm = Math.trunc(L.bm);   // 1.0.1: the board's own limit, before the pet's / +3 item's moves (levels.js boardOf)
      if (L.head > 0 && L.goal.type !== 'boss') this.level.head = Math.max(0, Math.min(Math.trunc(L.head), L.goal.target - 1));   // 1.9.0 L5 F3: the part of the goal done before the first move (night.js)
      if (L.gb) this.level.gb = 1;   // 1.9.0 L6 I3: a board of levels.js GUESTS: won on it, its replays stay on it
      if (L.v) this.level.v = L.v;   // 1.9.0: which set the board is from (levels.js ROWS190), saved with the run
      if (starCutsOk(L.st)) this.level.st = [L.st[0], L.st[1]];   // 0.15.3 STARS: the level's star cuts (starsFor), saved with the run
      if (L.petMoves > 0) this.level.pm = Math.trunc(L.petMoves);   // 0.15.3 STARS: the pet's free moves (start + earned, _petMoves): no star
      if (L.boss) this.level.boss = JSON.parse(JSON.stringify(L.boss));
      // level editor (community levels, game/clevel.js toLevel): the creator's dealer. pool = [[SHAPES index, weight]...],
      // seq = SHAPES indices dealt first in order; `at` = how many of seq were dealt (saved with the level). See _dealC
      if (L.cdeal && Array.isArray(L.cdeal.pool) && L.cdeal.pool.length) {
        const pool = L.cdeal.pool.filter(function (x) { return SHAPES[x[0]] && x[1] > 0; }).map(function (x) { return [Math.trunc(x[0]), +x[1]]; });   // x[0] is a SHAPES index here (small, finite)
        let tot = 0;
        pool.forEach(function (x) { tot += x[1]; });
        const seq = (L.cdeal.seq || []).filter(function (s) { return !!SHAPES[s]; }).map(function (s) { return Math.trunc(s); });
        if (pool.length) this.level.cdeal = { pool: pool, tot: tot, seq: seq, at: 0 };
      }
      if (L.mech) this.mx = M.create(L.mech);
      if (L.goal.type === 'boss') this.boss = { hp: L.goal.target, max: L.goal.target };
      this.seed = (L.seed >>> 0) || this.seed;
      this.rand = rng(this.seed);
      this.board = [...L.board];
      // 0.10.1: a board with fixed blocks but no per-cell mechanic state (Muro levels: walls only, no `mech`) still needs
      // the mechanics path; the plain path wiped the walls and reported them as tiles of colour 8 (the UI froze, BUG)
      if (!this.mx && hasFixed(this.board)) this.mx = M.create({});
      this.gems = L.gems ? [...L.gems] : emptyBoard().map(function () { return 0; });
      this.movesLeft = L.moves;
      this._petInit(L);
      // 0.16.0 prologue (game/prologue.js): fixed stages, each a board + a tray (_dealStage). Opt-in: no other level has it
      if (Array.isArray(L.stages) && L.stages.length) { this.level.stages = JSON.parse(JSON.stringify(L.stages)); this.level.stage = -1; this.deal = stageDeal; }
    }
    this.deal();
  }
  // 0.16.0 prologue: level.stages = [{ board: flat N*N, tray: [{ s: SHAPES index, color, at: [r, c] } | null x3] }]. The first
  // deal opens stage 0; each later deal (its tray used up) swaps in the next stage's board and tray (the combo starts again)
  // and leaves _stageEv { n: stages done, from: the board it replaced } for place()'s result (res.stage). A piece with `at`
  // can only go there (canPlace: the prologue's rails). After the last stage the goal is met (a guard: its lines meet it)
  // a stages game's own deal (set on the instance: the constructor and restore), instead of Game.prototype.deal
  function stageDeal() { this._dealStage(); this.trayNo++; this.trayLog.push(0); }
  Game.prototype._dealStage = function () {
    const L = this.level, next = L.stage + 1;
    if (next >= L.stages.length) {
      L.stage = L.stages.length;
      this.lines = Math.max(this.lines, L.goal.target);
      this.tray.forEach(function (p) { p.used = true; });
      this._stageEv = { n: L.stages.length, from: null };
      return;
    }
    const st = L.stages[next], dot = BY_NAME.dot[0];
    if (next > 0) {
      this._stageEv = { n: next, from: [...this.board], combo: this.combo };   // combo: the move's own (place() reports it)
      this.board = [...st.board];
      if (!st.keep) { this.combo = 0; this.lastClearMove = 0; this.sinceClear = 0; }   // 0.16.1: keep = the combo chain goes on
    }
    L.stage = next;
    this.tray = st.tray.map(function (e) {
      if (!e || !SHAPES[e.s]) return { shape: dot, cells: SHAPES[dot].cells, color: 0, used: true };
      return { shape: e.s, cells: SHAPES[e.s].cells, color: Math.trunc(e.color) || 0, used: false, at: e.at ? [e.at[0], e.at[1]] : null };
    });
  };

  // ---- 0.10.5 PETS: the picked pet's board hooks (gamekit meta/pets-fx.js REG 'hook' keys; coord/v0105/PETS-DESIGN.md §5.2) --
  // level.pet (Aventura normal levels: ui.js startLevel from P.pets.levelFx; a Reto board carries hand / fav only):
  //   hand  chance per dealt tray that one slot becomes the best line-completing shape (Buena mano: the assist's _lineSlot)
  //   fav   { fam, p }  chance per dealt piece of a re-draw from the family (Pieza favorita; never a rare piece; colour kept)
  //   paw   { give, p, n }  chance per dealt tray of a paw on a coloured tile, at most n a level (Huellas); clearing it pays
  //   imp   { on, p, k }  chance of +1 move on a clear / a 2+ line clear / a combo x3, at most k a level (Impulso)
  //   zap   N  0.12.0 Q4 Zarpazo: every N placements the board's fullest line leaves (a cleared line; a counter, no roll)
  // 0.12.0 Q4: a paw lands on a tile of the board's fullest line (so it is cleared soon and pays); the pieces Buena mano /
  // Pieza favorita dealt are reported (res.pet { k: 'piece', slots }) so the board can show the pet brought them.
  // L.pet.room = the moves the pet may still add mid-level (its budget, Levels.petBudget, minus its start moves): Impulso and
  // the +2 of a paw stop there. The host leaves it off against a live boss (the chance effects are off there); a killed boss's
  // replay is a normal level for the pets module (its chips show the hooks), so a boss goal plays what level.pet holds.
  // Two streams of their own, seeded from the attempt seed, so the main and aux streams stay bit for bit what 0.10.4 dealt:
  // the dealer stream (hand, fav: what a Reto replays) and the play stream (paw, imp). Saved as `pd` / `pp`.
  const GIVES = ['helper', 'blast', 'coins', 'mix'], IMP_ON = ['clear', 'multi', 'combo'];
  function chance(p) { return clampN(p, 0, 1); }
  function count(v) { return Math.max(0, Math.floor(+v || 0)); }   // a whole count >= 0 (NaN / missing -> 0)
  function favOf(f) { return f && FAM_IDX[f.fam] && f.p > 0 ? { fam: f.fam, p: chance(f.p) } : null; }
  function pawOf(w) { return w && GIVES.includes(w.give) && w.p > 0 && w.n >= 1 ? { give: w.give, p: chance(w.p), n: count(w.n) } : null; }
  function impOf(m) { return m && IMP_ON.includes(m.on) && m.p > 0 && m.k >= 1 ? { on: m.on, p: chance(m.p), k: count(m.k) } : null; }
  function solidTile(v) { return v !== -1 && !isFixed(v); }
  function zapOf(z) { const n = count(z); return n >= 2 ? Math.min(n, 99) : 0; }
  function petOf(o) {
    if (!o || typeof o !== 'object') return null;
    const out = {}, fav = favOf(o.fav), paw = pawOf(o.paw), imp = impOf(o.imp), zap = zapOf(o.zap);
    if (o.hand > 0) out.hand = chance(o.hand);
    if (zap) out.zap = zap;
    if (fav) out.fav = fav;
    if (paw) out.paw = paw;
    if (imp) out.imp = imp;
    return Object.keys(out).length ? out : null;
  }
  Game.prototype._petInit = function (L) {
    const pet = petOf(L.pet);
    if (!pet) return;
    this.level.pet = pet;
    this.petS = { room: count(L.pet.room), imp: 0, paw: 0, got: [], zc: 0 };
  };
  Game.prototype._pet = function (k) { const p = this.level && this.level.pet; return (p && p[k]) || null; };
  Game.prototype._petDeal = function () {
    if (!this.pdr) this.pdr = rng(hashString('teselo-pet:' + this.seed));
    return this.pdr;
  };
  Game.prototype._petPlay = function () {
    if (!this.ppr) this.ppr = rng(hashString('teselo-paw:' + this.seed));
    return this.ppr;
  };
  // Pieza favorita: a re-draw from the family on the dealer stream (shape only; the colour the main stream drew stays)
  Game.prototype._favSwap = function (p) {
    const fav = this._pet('fav');
    if (!fav || isRare(p.shape)) return;
    // 0.15.0 CRAFT: on a level with its own pool the re-draw stays inside it (the family's shapes the pool holds, by the
    // pool's weights); a pool with none of them is left alone, and so is the dealer stream
    const own = this.level.pool ? this.level.pool.filter(function (x) { return FAMILY[fav.fam](SHAPES[x[0]].name); }) : null;
    if (own && !own.length) return;
    const d = this._petDeal();
    if (d() >= fav.p) return;
    const s = own ? weighted(own, d()) : famPick(fav.fam, d());
    p.shape = s; p.cells = SHAPES[s].cells;
    if (this._favMk) this._favMk.push(p);   // 0.12.0 Q4: shown on the tray (deal: petMk)
  };
  // after every tray is dealt: Buena mano (one slot = the best line-completing shape, on the dealer stream), then a paw
  // 0.12.0 Q4: + petMk = the tray slots the pet's dealer touched this deal (not saved: the board's pop only)
  Game.prototype._petTray = function (scripted) {
    const hand = this._pet('hand'), was = [...this.tray], fm = this._favMk || [];
    if (hand && !scripted) {   // 0.15.0 CRAFT: a scripted tray (level.open) is the same on every attempt
      const d = this._petDeal();
      if (d() < hand) this._lineSlot(d);
    }
    this.petMk = [];
    for (let i = 0; i < TRAY; i++) if (this.tray[i] !== was[i] || fm.includes(this.tray[i])) this.petMk.push(i);
    this._favMk = null;
    if (this._pet('paw')) this._pawSpawn();
  };
  // Huellas: at chance p a paw lands on a coloured tile (the pickSpecial rule: no overlay, not the special's cell, no gem,
  // no other paw), at most n a level. No such tile: nothing spawns and nothing is counted
  Game.prototype._pawSpawn = function () {
    const pw = this._pet('paw'), st = this.petS;
    if (st.paw >= pw.n) return;
    const r = this._petPlay();
    if (r() >= pw.p) return;
    const cells = this._pawCells();
    if (!cells.length) return;
    if (!this.paws) this.paws = emptyBoard().map(function () { return 0; });
    st.paw++;
    this.paws[cells[Math.floor(r() * cells.length)]] = st.paw;
  };
  // 0.12.0 Q4: only the free tiles of the fullest line(s) through them (rows and columns counted alike): a paw sits where
  // the next clear is likeliest, so it pays (0.10.5 put it on any tile and half were never cleared)
  Game.prototype._pawCells = function () {
    const all = [], row = new Array(N).fill(0), col = new Array(N).fill(0);
    let i;
    for (i = 0; i < N * N; i++) if (solidTile(this.board[i])) { row[Math.floor(i / N)]++; col[i % N]++; }
    let best = 0;
    for (i = 0; i < N * N; i++) {
      const v = this.board[i];
      if (v < 0 || v >= STONE || M.overlay(this.mx, i) || i === this.special) continue;
      if ((this.paws && this.paws[i]) || (this.gems && this.gems[i])) continue;
      const sc = Math.max(row[Math.floor(i / N)], col[i % N]);
      all.push({ i: i, sc: sc });
      if (sc > best) best = sc;
    }
    const out = all.filter(function (x) { return x.sc === best; }).map(function (x) { return x.i; });
    return out;
  };
  // a tile with a paw leaves the board (any clear, booster, blast): the paw is queued to pay (_pawPay)
  Game.prototype._pawTake = function (i, o) {
    const id = this.paws && this.paws[i];
    if (!id) return;
    this.paws[i] = 0; o.paw = 1;
    if (!this._pawQ) this._pawQ = [];
    this._pawQ.push({ i: i, id: id });
  };
  // the design's payloads (PETS-DESIGN §5.2): the default when no host books them (node tools, tests). ui.js sets
  // game.onPaw = P.pets.pawGift, which books the kit's part (a helper, coins) and answers the same shapes
  function pawGift(give, u) {
    if (give === 'coins') return { k: 'coins', n: 4 };
    if (give !== 'mix') return { k: give, n: 1 };   // helper, blast
    if (u < 1 / 3) return { k: 'moves', n: 2 };
    return u < 2 / 3 ? { k: 'bomb', n: 1 } : { k: 'coins', n: 6 };
  }
  Game.prototype._gift = function (give, u) {
    if (typeof this.onPaw !== 'function') return pawGift(give, u);
    try { return this.onPaw(give, u) || null; } catch (e) { return null; }   // a broken host hook never stops the move
  };
  // the paws this action cleared pay, in the order they left the board: the game's part here (Zarpazo, +2 moves inside the
  // room), the rest is the host's (onPaw). -> [{ k: 'paw', i, give, gift, cleared?, moves? }]
  Game.prototype._pawPay = function (ev) {
    const q = this._pawQ, pw = this._pet('paw'), out = [];
    if (!q || !pw) { this._pawQ = null; return out; }
    for (let k = 0; k < q.length && k < 16; k++) {   // a Zarpazo may clear another paw: it joins the queue
      const h = q[k], g = this._gift(pw.give, this._petPlay()()), e = { k: 'paw', i: h.i, give: pw.give, gift: g };
      this.petS.got.push(h.id);
      if (g && g.k === 'blast') e.cleared = this._zarpazo(h.i, ev);
      else if (g && g.k === 'moves') e.moves = this._petMoves(g.n);
      out.push(e);
    }
    this._pawQ = null;
    return out;
  };
  // Zarpazo (a 'blast' paw): the fuller of the paw's row and column leaves the board, row on a tie, and counts as one cleared
  // line (the lines goal, a line's points, no combo; gems count, mechanics react as to any clear). A line just took the paw,
  // so this is mostly the other line through it. Measured (tools/pets-board.js, 6,280 paired normal attempts): a plain wipe
  // LOST wins (-0.3 pp: it takes the near-full lines the goal needs), the line version wins +1.1 pp at 10 % a tray, <= 2
  Game.prototype._zarpazo = function (i, ev) {
    const r = Math.floor(i / N), c = i % N, b = this.board, idx = [];
    let nr = 0, nc = 0, j;
    for (j = 0; j < N; j++) {
      if (solidTile(b[r * N + j])) nr++;
      if (solidTile(b[j * N + c])) nc++;
    }
    for (j = 0; j < N; j++) idx.push(nr >= nc ? r * N + j : j * N + c);
    return this._lineOut(idx, ev);
  };
  // the board's fullest line -> { n, row, at }: the most solid tiles; on a tie the lowest index, a row before the column of
  // the same index (n 0 = an empty board)
  function fullestLine(b) {
    const out = { n: 0, row: true, at: 0 };
    for (let k = 0; k < N; k++) {
      let nr = 0, nc = 0;
      for (let j = 0; j < N; j++) {
        if (solidTile(b[k * N + j])) nr++;
        if (solidTile(b[j * N + k])) nc++;
      }
      if (nr > out.n) { out.n = nr; out.row = true; out.at = k; }
      if (nc > out.n) { out.n = nc; out.row = false; out.at = k; }
    }
    return out;
  }
  // 0.12.0 Q4 Zarpazo every N placements (level.pet.zap): the board's fullest row or column (fullestLine) leaves as one
  // cleared line, like a Zarpazo paw. -> { k: 'zap', i, row, at, cleared } or null (nothing to clear, the goal already
  // reached). The counter (petS.zc) counts placements only; an undo takes it back with the board
  Game.prototype._zap = function (ev) {
    const n = this._pet('zap'), st = this.petS;
    if (!n) return null;
    st.zc = (st.zc || 0) + 1;
    if (st.zc < n) return null;
    st.zc = 0;
    const gp = this.level ? this.goalProgress() : null;
    const ln = gp && gp.have >= gp.target ? null : fullestLine(this.board);
    if (!ln || !ln.n) return null;
    const idx = [];
    for (let j = 0; j < N; j++) idx.push(ln.row ? ln.at * N + j : j * N + ln.at);
    const got = this._lineOut(idx, ev);
    return got.length ? { k: 'zap', i: idx[Math.floor(N / 2)], row: ln.row, at: ln.at, cleared: got } : null;
  };
  // one pet line (Zarpazo): the tiles leave and count as one cleared line (the lines goal, its points, no combo)
  Game.prototype._lineOut = function (idx, ev) {
    const got = this._wipe(idx, ev);
    if (got.length) {
      this.lines++;
      this.trayLog[this.trayLog.length - 1]++;
      this.score += clearScore(1, 0);
    }
    return got;
  };
  // moves the pet earns mid-level: at most what is left of its room -> the moves added
  Game.prototype._petMoves = function (n) {
    const st = this.petS, a = Math.min(count(n), st.room);
    st.room -= a;
    this.movesLeft += a;
    if (a > 0 && this.level) this.level.pm = (this.level.pm || 0) + a;   // 0.15.3 STARS: free moves, off the star cuts (starsFor)
    return a;
  };
  // Impulso after a placement that cleared n lines -> { k: 'imp', moves } or null
  Game.prototype._impulse = function (n) {
    const im = this._pet('imp'), st = this.petS;
    if (!im || !n || st.imp >= im.k || st.room <= 0) return null;
    const on = im.on === 'clear' || (im.on === 'multi' && n >= 2) || (im.on === 'combo' && this.combo >= 2);
    if (!on || this._petPlay()() >= im.p) return null;
    st.imp++;
    return { k: 'imp', moves: this._petMoves(1) };
  };
  // the pet's part of a placement (after the clears and the mechanics): Impulso, then the paws it cleared
  // 0.12.0 Q4: + the Zarpazo counter (before the paws pay: a paw the swipe took pays in this move)
  Game.prototype._petAfter = function (n, ev) {
    const im = this._impulse(n), zp = this._zap(ev), out = this._pawPay(ev);
    if (zp) out.unshift(zp);
    if (im) out.unshift(im);
    return out;
  };
  // undo takes back the board, never a gift: a paw already paid stays paid (no second helper / coins from the same paw)
  Game.prototype._keepPaid = function (got) {
    this.petS.got = got;
    if (!this.paws) return;
    for (let i = 0; i < N * N; i++) if (this.paws[i] && got.includes(this.paws[i])) this.paws[i] = 0;
  };

  Game.prototype._bias = function () { return (this.level && this.level.bias) || 0; };
  // ---- 0.10.1 DEAL: rare pieces and the graded assist ----
  // The second RNG stream (seeded from the level seed) takes every draw the rare pieces and the assist decisions need, so
  // the main stream (shapes, colours, re-rolls) is the very one 0.10.0 dealt: h = 0 and rare = 0 give the same trays, and
  // a rare piece only swaps the shape of a slot the main stream already dealt (its colour stays). Saved as `ra`.
  Game.prototype._aux = function () {
    if (!this.aux) this.aux = rng(hashString('teselo-aux:' + this.seed));
    return this.aux;
  };
  // shapes the help may deal in this game: the base set, plus the rare ones on a level that has them (a locked player
  // never gets a rare shape from the stuck / line help)
  Game.prototype._shapeCount = function () { return this.level && this.level.rare > 0 ? SHAPES.length : BASE_SHAPES; };
  // 0.15.0 CRAFT: one piece of the level's own pool: the shape and the colour, one main-stream draw each (as makePiece).
  // With help on (assistLevel > 0: the coach's h, the silent help, the stuck help) the pool leans away from its big shapes:
  // a shape of more than 4 cells weighs exp(-POOL_LEAN x (cells - 4)) of its weight at full help (h >= .6), so a pool of
  // giants deals its smallest ones more often. Shapes of up to 4 cells keep their weights (under a move limit smaller
  // pieces make a level harder, levels.js forAttempt), so a pool of small pieces deals the same with or without help.
  const POOL_LEAN = 0.4;
  Game.prototype._poolShape = function () {
    const P = this.level.pool, h = Math.min(1, this.assistLevel() / 0.6) || 0;
    if (h <= 0) return weighted(P, this.rand());
    let tot = 0, k; const w = [];
    for (k = 0; k < P.length; k++) { w[k] = P[k][1] * Math.exp(-POOL_LEAN * h * Math.max(0, SHAPES[P[k][0]].cells.length - 4)); tot += w[k]; }
    let x = this.rand() * tot;
    for (k = 0; k < P.length; k++) { x -= w[k]; if (x < 0) return P[k][0]; }
    return P[P.length - 1][0];
  };
  Game.prototype._poolPiece = function () {
    const s = this._poolShape(), p = { shape: s, cells: SHAPES[s].cells, color: Math.floor(this.rand() * COLORS), used: false };
    this._favSwap(p);
    return p;
  };
  // level.same: three copies of one pool shape, one colour (two main-stream draws a tray)
  // (s given: the help's line-completing shape takes the whole tray, in the colour the tray had: no draw)
  Game.prototype._sameTray = function (s) {
    const keep = s != null && this.tray && this.tray[0];
    if (s == null) s = this._poolShape();
    const c = keep ? this.tray[0].color : Math.floor(this.rand() * COLORS), t = [];
    for (let i = 0; i < TRAY; i++) t.push({ shape: s, cells: SHAPES[s].cells, color: c, used: false });
    return t;
  };
  // a scripted tray (level.open[trayNo]): its shapes in order, a colour draw each; a slot it leaves open is the dealer's
  Game.prototype._dealOpen = function (sc) {
    const t = [];
    for (let i = 0; i < TRAY; i++) {
      if (sc[i] != null && SHAPES[sc[i]]) t.push({ shape: sc[i], cells: SHAPES[sc[i]].cells, color: Math.floor(this.rand() * COLORS), used: false });
      else t.push(this._piece());
    }
    this.tray = t;
  };
  Game.prototype._piece = function () {
    if (this.level && this.level.pool) return this._poolPiece();
    const p = makePiece(this.rand, this._bias()), q = this.level && this.level.rare;
    if (q > 0) {
      const a = this._aux();
      if (a() < q) {
        const vs = RARE_IDX[RARE[Math.floor(a() * RARE.length)]], s = vs[Math.floor(a() * vs.length)];
        p.shape = s; p.cells = SHAPES[s].cells;
      }
    }
    this._favSwap(p);
    return p;
  };
  Game.prototype._tray = function () {
    if (this.level && this.level.pool && this.level.same) return this._sameTray();   // 0.15.0 CRAFT
    if (!(this.level && (this.level.pool || this.level.rare > 0 || this._pet('fav')))) return makeTray(this.rand, this._bias());
    const t = [];
    for (let i = 0; i < TRAY; i++) t.push(this._piece());
    return t;
  };
  // the graded dealer (PLAN (b), ramps re-set in DEAL-B: ASSIST_MAP below). Per tray: with probability min(1, 2h) the kind
  // tray (best of 4 by fit x 3 + a line-completing piece, + 1 more when that line takes something toward the goal),
  // otherwise the level rule (re-roll up to 3 times until every piece fits); then with probability ramp(h, .5, .85) the
  // whole tray is the stuck tray (always from h .85), else with probability ramp(h, .25, .6) (h >= .3) one slot becomes the
  // best line-completing shape on the board; h > 0 and nothing fits: up to 6 re-rolls. The h steps rank lines by what they
  // do for the goal (placeValue: gems, ice, lit fuses), so the help works on gem / ice / bomb levels too.
  // h = 0 draws nothing from the aux stream: the plain 0.10.0 level dealing.
  Game.prototype._dealAssist = function (h, K) {
    const a = h > 0 ? this._aux() : null;
    this.tray = this._tray();
    this._sc = h > 0 ? this._scan() : null;   // the board does not change during a deal
    if (a && a() < Math.min(1, h * AMAP.k)) {
      let best = this.tray, bestV = -1; const top = TRAY * 3 + (this._goalLevel() ? 2 : 1);
      for (let k = 0; k <= 3; k++) {
        if (k) this.tray = this._tray();
        const v = this.fitCount() * 3 + this._trayClear();
        if (v > bestV) { bestV = v; best = this.tray; }
        if (v >= top) break;
      }
      this.tray = best;
    } else {
      for (let t = 0; t < 3 && this.fitCount() < TRAY; t++) this.tray = this._tray();
    }
    // QA-C (DEAL-B round 2): on a boss goal the whole stuck tray dealt LESS damage than one line slot (boss 298 fail
    // .21 with the line slot alone, .50 with the stuck tray): the boss keeps the line slot (from h .3, always from .6)
    const ps = this.boss ? 0 : Math.min(AMAP.sMax == null ? 1 : AMAP.sMax, ramp(h, AMAP.s0, AMAP.s1)), pl = h >= AMAP.lMin ? ramp(h, AMAP.l0, AMAP.l1) : 0;
    if (ps >= 1 || (a && ps > 0 && a() < ps)) this._stuckTray(true);
    else if (a && pl > 0 && a() < pl) this._lineSlot(a);
    for (let r = 0; h > 0 && r < 6 && !this.anyFits(); r++) this.tray = this._tray();
    this._sc = null;
    if (K > 0 && !this.boss && !this.level.calm) this._nearMiss(K);   // 1.0.0 block G: the coach's near-miss moment
  };
  function ramp(h, lo, hi) {
    if (h < lo) return 0;
    return h >= hi ? 1 : (h - lo) / (hi - lo);
  }
  // DEAL-B (tools/converge.js, 16 players x 300 levels, same tables): the phase-A steps (k 1, stuck only at .85, line slot
  // from .6) left h .35-.6 nearly idle; these ramps cut the weak player's hard-level attempts 3.51 -> 3.21 with the strong
  // player's within 1 % of coach off (tools/assist.js, medium bot, all 40 levels: fail 34.5 / 19.3 / 7.6 / 5.6 % at
  // h 0 / .35 / .6 / .85). Exported (Core.ASSIST_MAP) for the tools; never changed at run time by the game.
  // QA-C round 1 ("help never hurts"): with the stuck tray ramping to 100 % at h .85, some levels were harder at .85 than
  // at .6 (238: 2.5 -> 15 % fail, 274: 21 -> 31 %, boss 298: 34 -> 53 %). Now every lever saturates at h .6 (kind tray
  // from .5, line slot from .6, stuck tray share capped at sMax .5 from .6; never on a boss goal), so from .6 up the
  // dealing is the same: more h can never deal worse (tools/helpmono.js, test/helpmono.test.js). keep = slots of the
  // stuck tray left with the level rule's piece (0: all three are line-completers).
  const AMAP = { k: 2, s0: 0.5, s1: 0.6, sMax: 0.5, lMin: 0.3, l0: 0.25, l1: 0.6, keep: 0 };
  // does this level have goal cells a line can take (gems, ice) or lit fuses a line can defuse?
  Game.prototype._goalLevel = function () {
    const t = this.level && this.level.goal.type, mx = this.mx;
    return !!((t === 'gems' && this.gems) || (t === 'ice' && mx && mx.ice) || (mx && mx.bomb) ||
      (t === 'mosaic' && mx && mx.mosaic) || (t === 'balloons' && mx && mx.balloon));   // 0.14.0
  };
  // what the completed lines l take toward the goal: a gem (gems goal) or an ice layer (ice goal) 1 each, a bomb 2 when its
  // fuse is <= 4, else .5
  Game.prototype._goalHits = function (l) {
    if (!this._goalLevel()) return 0;
    let v = 0; const seen = {}; let j; const self = this;
    const at = function (i) { if (!seen[i]) { seen[i] = 1; v += self._cellGoal(i); } };
    l.rows.forEach(function (r) { for (j = 0; j < N; j++) at(r * N + j); });
    l.cols.forEach(function (c) { for (j = 0; j < N; j++) at(j * N + c); });
    return v;
  };
  // the best placement of `cells` that completes a line: lines + 2 x its goal hits (0 = it completes nothing)
  // (QA-A perf probe) the board read once per deal: row / column fill (a chained cell never counts), goal weight per cell
  // (_cellGoal) and per row / column. _awareValue / _trayClear then score a placement from these counts instead of
  // copying the board for every placement (linesAfter); the values are the very same (_goalHits counts every cell of the
  // completed lines once: rows + columns - their crossings).
  Game.prototype._scan = function () {
    const b = this.board, rf = [], cf = [], rw = [], cw = [], g = []; let i, j; const goal = this._goalLevel();
    for (i = 0; i < N; i++) { rf[i] = 0; cf[i] = 0; rw[i] = 0; cw[i] = 0; }
    for (i = 0; i < N; i++) { for (j = 0; j < N; j++) {
      const k = i * N + j, w = goal ? this._cellGoal(k) : 0;
      g[k] = w;
      if (w) { rw[i] += w; cw[j] += w; }
      if (b[k] !== -1 && b[k] !== LOCK) { rf[i]++; cf[j]++; }
    } }
    return { rf: rf, cf: cf, rw: rw, cw: cw, g: g, goal: goal };
  };
  const LR = [], LC = [];
  // the line value of placing `inf` at (r, c) (legal): 0 = no line, else lines + 2 x goal hits
  function placeValue(sc, inf, r, c) {
    let nr = 0, nc = 0, v = 0, k, x;
    for (k = 0; k < inf.ro.length; k++) { x = r + inf.ro[k]; if (sc.rf[x] + inf.rc[k] === N) { LR[nr++] = x; v += sc.rw[x]; } }
    for (k = 0; k < inf.co.length; k++) { x = c + inf.co[k]; if (sc.cf[x] + inf.cc[k] === N) { LC[nc++] = x; v += sc.cw[x]; } }
    if (!(nr + nc)) return 0;
    if (sc.goal && v) for (let a = 0; a < nr; a++) for (let z = 0; z < nc; z++) v -= sc.g[LR[a] * N + LC[z]];
    return nr + nc + 2 * v;
  }
  // 0 = no unused piece completes a line, 1 = one does, 2 = one does and that line takes something toward the goal
  Game.prototype._trayClear = function () {
    let out = 0; const b = this.board, sc = this._sc || this._scan();
    for (let i = 0; i < this.tray.length && out < 2; i++) {
      const p = this.tray[i];
      if (p.used) continue;
      const inf = SHAPE_INFO(p.cells);
      for (let r = 0; r + inf.h <= N && out < 2; r++) { for (let c = 0; c + inf.w <= N && out < 2; c++) {
        if (!canPlace(b, p.cells, r, c)) continue;
        const v = placeValue(sc, inf, r, c);
        if (!v) continue;
        // a goal hit makes the value exceed the line count (lines + 2 x hits)
        let lines = 0, k;
        for (k = 0; k < inf.ro.length; k++) if (sc.rf[r + inf.ro[k]] + inf.rc[k] === N) lines++;
        for (k = 0; k < inf.co.length; k++) if (sc.cf[c + inf.co[k]] + inf.cc[k] === N) lines++;
        out = Math.max(out, v > lines ? 2 : 1);
      } }
    }
    return out;
  };
  // goal weight of every row / column (gems on a gems level, ice layers on an ice level, lit fuses x2) and how full each
  // one is; null on a level without goal cells
  Game.prototype._goalMap = function () {
    if (!this._goalLevel()) return null;
    const rw = [], cw = [], rf = [], cf = []; let i, j; const b = this.board;
    for (i = 0; i < N; i++) { rw[i] = 0; cw[i] = 0; rf[i] = 0; cf[i] = 0; }
    for (i = 0; i < N; i++) { for (j = 0; j < N; j++) {
      const k = i * N + j, w = this._cellGoal(k);
      if (w) { rw[i] += w; cw[j] += w; }
      if (b[k] !== -1 && b[k] !== LOCK) { rf[i]++; cf[j]++; }
    } }
    return { rw: rw, cw: cw, rf: rf, cf: cf };
  };
  Game.prototype._cellGoal = function (k) {
    const t = this.level && this.level.goal.type, mx = this.mx; let v = 0;
    if (t === 'gems' && this.gems && this.gems[k]) v++;
    if (t === 'ice' && mx && mx.ice && mx.ice[k]) v++;
    if (mx && mx.bomb && mx.bomb[k]) v += mx.bomb[k] <= 4 ? 2 : 0.5;
    if (t === 'mosaic' && mx && mx.mosaic && mx.mosaic[k] === 1) v++;      // 0.14.0: a marked cell left
    if (t === 'balloons' && mx && mx.balloon && mx.balloon[k]) v++;         // 0.14.0: a balloon
    return v;
  };
  // one pass over the placements of `cells`: 100 + the best line value (placeValue: lines + 2 x goal hits) when it
  // completes a line, else (goal level, no line yet) the builder value below; always < 100 without a line
  Game.prototype._awareValue = function (cells, gm) {
    const b = this.board, sc = this._sc || this._scan(), inf = SHAPE_INFO(cells); let line = 0, build = 0, k, la = -1, ba = -1;
    for (let r = 0; r + inf.h <= N; r++) { for (let c = 0; c + inf.w <= N; c++) {
      if (!canPlace(b, cells, r, c)) continue;
      const v = placeValue(sc, inf, r, c);
      if (v > line) { line = v; la = r * N + c; }
      if (line || !gm) continue;
      // DEAL-B: the builder value is the goal line this placement brings closest to full (a little more for richer lines).
      // Phase A summed cells over every goal line it touched, which favoured big pieces spread over several lines: on
      // level 266 (1 gem, 8 moves) the help then LOST more than no help (win .47 -> .32 at h .6); now .57
      let u = 0, rr, cc;
      for (k = 0; k < inf.ro.length; k++) { rr = r + inf.ro[k]; if (gm.rw[rr]) u = Math.max(u, (gm.rf[rr] + inf.rc[k]) / N * (1 + 0.2 * gm.rw[rr])); }
      for (k = 0; k < inf.co.length; k++) { cc = c + inf.co[k]; if (gm.cw[cc]) u = Math.max(u, (gm.cf[cc] + inf.cc[k]) / N * (1 + 0.2 * gm.cw[cc])); }
      u *= 50;
      if (u > build) { build = u; ba = r * N + c; }
    } }
    this._at = line ? la : ba;   // where that value is reached (the sequential stuck tray places it there)
    if (line) return 100 + line;
    return gm ? Math.min(99, build) : 0;
  };
  const SI = {};
  function SHAPE_INFO(cells) {
    const k = key(cells);
    if (SI[k]) return SI[k];
    let h = 0, w = 0; const rows = {}, cols = {};
    cells.forEach(function (p) { h = Math.max(h, p[0] + 1); w = Math.max(w, p[1] + 1); rows[p[0]] = (rows[p[0]] || 0) + 1; cols[p[1]] = (cols[p[1]] || 0) + 1; });
    const ro = Object.keys(rows).map(Number), co = Object.keys(cols).map(Number);
    SI[k] = { h: h, w: w, ro: ro, rc: ro.map(function (x) { return rows[x]; }), co: co, cc: co.map(function (x) { return cols[x]; }) };
    return SI[k];
  }
  // shapes that complete at least one row / column somewhere on the current board, the most lines first (ties in a
  // random order from `rand`). aware (the graded dealer): ranked by _awareValue (100 + line value with goal hits) instead
  // of lines; on a goal level where nothing completes a line, the shapes that build toward a goal line follow.
  Game.prototype._lineShapes = function (rand, aware) {
    const board = this.board, ranked = [], gm = aware ? this._goalMap() : null;
    const own = this.level && this.level.pool, ns = own ? own.length : this._shapeCount();   // 0.15.0 CRAFT: only the level's pool
    for (let q = 0; q < ns; q++) {
      const s = own ? own[q][0] : q, cells = SHAPES[s].cells; let most = 0;
      if (aware) most = this._awareValue(cells, gm);
      else { for (let r = 0; r < N && most < 4; r++) { for (let c = 0; c < N; c++) {
        if (!canPlace(board, cells, r, c)) continue;
        const l = linesAfter(board, cells, r, c), n = l.rows.length + l.cols.length;
        if (n > most) most = n;
      } } }
      if (most) ranked.push({ s: s, n: most, k: rand(), at: aware ? this._at : -1, c: cells.length });
    }
    // 0.16.2 (helpmono L126, red since 0.15.6): on a score goal the help ranked equal line values at random, so a pool of
    // small line-finishers (126: o4 i2 i3 v3 dot) dealt dots and dominoes that score little under the move limit: the weak
    // bot failed 59 % at h .35 and 79 % at h .6. Equal line values now go to the bigger piece (more points). Levels 1-10
    // and calm levels (the 0.16.1 onboarding) keep the random order
    const big = aware && this.level && this.level.goal && this.level.goal.type === 'score' && this.level.id > 10 && !this.level.calm;
    ranked.sort(function (x, y) { return y.n - x.n || (big ? y.c - x.c : 0) || x.k - y.k; });
    return ranked;
  };
  // h >= .6: one slot (the first piece that does not fit, else the first that clears nothing, else a random one) becomes
  // the best line-completing shape; its colour stays. Nothing changes when no shape completes a line or the tray already
  // holds the best one.
  Game.prototype._lineSlot = function (a) {
    const ranked = this._lineShapes(a, true);
    if (!ranked.length) return;
    const sh = ranked[0].s, self = this; let i;
    if (this.level && this.level.same) { this.tray = this._sameTray(sh); return; }   // 0.15.0 CRAFT: the triplet stays one
    for (i = 0; i < TRAY; i++) if (this.tray[i].shape === sh) return;
    let slot = -1;
    for (i = 0; i < TRAY && slot < 0; i++) if (!fitsAnywhere(this.board, this.tray[i].cells)) slot = i;
    for (i = 0; i < TRAY && slot < 0; i++) if (!clearsSome(self.board, this.tray[i].cells)) slot = i;
    if (slot < 0) slot = Math.floor(a() * TRAY);
    this.tray[slot] = { shape: sh, cells: SHAPES[sh].cells, color: this.tray[slot].color, used: false };
  };
  function clearsSome(board, cells) {
    for (let r = 0; r < N; r++) { for (let c = 0; c < N; c++) {
      if (!canPlace(board, cells, r, c)) continue;
      const l = linesAfter(board, cells, r, c);
      if (l.rows.length || l.cols.length) return true;
    } }
    return false;
  }
  // the assist strength this attempt plays with: h, or the 0.10.0 switches read as h (help 1 -> .35, stuck 1 -> .9)
  Game.prototype.assistLevel = function () {
    const L = this.level;
    if (!L) return 0;
    if (L.assist != null) return L.assist;
    if (L.stuck) return 0.9;
    return L.help ? 0.35 : 0;
  };
  // 0.11.1 S2 (QA-S2 r1 #1): level.pxm = { trayNo: h } = the trays the coach dealt with more help (pass proximity /
  // near-miss: ui.js proxDeal writes it, a Reto board id carries it, levels.js boardOf / boardDef), so a friend's Reto
  // deals every tray with the very h the creator's did
  // 1.0.0 (block G, coord/v100/BOARD.md 05:40): an entry x >= 1 is K + h, the coach's near-miss weight K (1..12) for that
  // tray and its h (the fraction, <= .9); x < 1 is h alone (K 0), as before
  Game.prototype._trayX = function () {
    const L = this.level, x = L.pxm ? L.pxm[this.trayNo] : undefined;
    return typeof x === 'number' && Number.isFinite(x) && x >= 0 ? x : null;
  };
  Game.prototype._trayH = function () {
    const x = this._trayX();
    if (x == null) return this.level.assist;
    return clampN(x >= 1 ? Math.round((x - Math.floor(x)) * 100) / 100 : x, 0, ASSIST_MAX);
  };
  Game.prototype._trayK = function () {
    const x = this._trayX();
    return x != null && x >= 1 ? Math.min(NEAR_K_MAX, Math.floor(x)) : 0;
  };
  Game.prototype.deal = function () {
    this._favMk = this.petS ? [] : null;   // 0.12.0 Q4: the pieces Pieza favorita re-draws (_petTray -> petMk)
    this.near = 0;   // 1.0.0 block G: 1 = this tray got the near-miss piece (_nearMiss)
    const sc = this.level && this.level.open ? this.level.open[this.trayNo] : null;   // 0.15.0 CRAFT: a scripted tray
    const safe = !!(this.level && this.level.safe);
    if (sc && sc.length) this._dealOpen(sc);
    else if (this.level && this.level.cdeal) this._dealC();   // level editor: the creator's dealer (no assist, no pets)
    else if (safe) this._dealSafe();   // 0.15.8: level 1 (no fail state) replaces the coach's dealer too
    else if (this.level && this.level.assist != null) this._dealAssist(this._trayH(), this._trayK());   // 0.10.1 DEAL: replaces help / stuck; 1.0.0 near-miss K
    else this._dealRules();
    if (this.petS) this._petTray(!!(sc && sc.length));   // 0.10.5 PETS: Buena mano, Huellas (after the dealer's own rules)
    this._afterDeal(safe, !!(sc && sc.length));   // a pet's re-draw too (_safeFit); 0.16.1 EASY: every piece fits, a line-finisher leans in (_calmDeal); 1.0.0 FEEL (_feelDeal)
    this.trayNo++;
    this.trayLog.push(0);
  };
  // level editor (community levels; gamekit-api verifiers/clevel.py deals the very same pieces): each slot takes the next
  // scripted shape while the sequence lasts, else a weighted pick from the pool (one main-stream draw), then a colour
  // (one draw). A tray with no scripted piece is dealt again (at most 3 times) until all three pieces fit, as Aventura.
  Game.prototype._cPiece = function () {
    const D = this.level.cdeal; let s = -1;
    if (D.at < D.seq.length) s = D.seq[D.at++];
    else {
      let x = this.rand() * D.tot;
      s = D.pool[D.pool.length - 1][0];
      for (let k = 0; k < D.pool.length; k++) { x -= D.pool[k][1]; if (x < 0) { s = D.pool[k][0]; break; } }
    }
    return { shape: s, cells: SHAPES[s].cells, color: Math.floor(this.rand() * COLORS), used: false };
  };
  Game.prototype._dealC = function () {
    const D = this.level.cdeal, a0 = D.at, mk = () => { const t = []; for (let i = 0; i < TRAY; i++) { t.push(this._cPiece()); } return t; };
    this.tray = mk();
    if (D.at > a0 || a0 < D.seq.length) return;
    for (let t = 0; t < 3 && this.fitCount() < TRAY; t++) this.tray = mk();
  };
  Game.prototype._dealRules = function () {
    const bias = this._bias();
    this.tray = this._tray();
    // endless and levels are a little kinder: re-roll (up to 3 times) a tray where nothing fits.
    // The daily stays a pure function of the date so everyone gets the same pieces.
    // Levels go further (their fails should come from the move limit, not from a bad refill): re-roll until every
    // piece of the new tray fits somewhere (3 tries).
    if (this.level && this.level.help) {
      // silent help (levels.forAttempt, after repeated fails): the same 3 re-rolls also look for a tray where
      // one piece completes a line
      let best = this.tray, bestV = -1;
      for (let h = 0; h <= 3; h++) {
        if (h) this.tray = this._tray();
        const v = this.fitCount() * 2 + (this.canClear() ? 1 : 0);
        if (v > bestV) { bestV = v; best = this.tray; }
        if (v === TRAY * 2 + 1) break;
      }
      this.tray = best;
    } else if (this.level) {
      for (let t = 0; t < 3 && this.fitCount() < TRAY; t++) this.tray = this._tray();
    } else if (this.keep > 0 && !this.daily) {
      this.keep--;
      this._keepTray();
    } else {
      for (let k = 0; !this.daily && k < 3 && !this.anyFits(); k++) this.tray = makeTray(this.rand, bias);
    }
    // 0.9.1 T item 8: the stuck help goes on top (it replaces pieces of the tray the rules above settled on)
    if (this.level && this.level.stuck) this._stuckTray();
  };
  // 0.15.8 (gamekit coord/v0158/PROPOSALS.md B, César 17 Nov: "Level 1 cannot be lost"): a level with `safe` (level 1,
  // levels.js HAND) has no fail state, and (César 08:57) its pieces cannot be placed without making a line: every piece
  // dealt is FORCED where the board allows it: it fits, and every legal placement of it completes a row or column
  // (forcedOn). Each tray after the scripted one is a pool tray; _safeFit swaps every unused piece that is not forced for
  // the smallest forced pool shape (else, when it fits nowhere, for the smallest pool shape that fits, else a dot: it fits
  // any hole, a board is never full). _settle runs it after every move (a guard: level 1's board and tray keep every piece
  // forced in any order, so it never swaps there), deals a fresh tray when nothing fits, and gives SAFE_MORE moves at 0.
  // Main stream only, so an attempt is still a pure function of its seed (a Reto of level 1 replays it).
  const SAFE_MORE = 5;
  function forcedOn(board, cells) {
    let any = false;
    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        if (!canPlace(board, cells, r, c)) continue;
        const l = linesAfter(board, cells, r, c);
        if (!l.rows.length && !l.cols.length) return false;
        any = true;
      }
    }
    return any;
  }
  Game.prototype._dealSafe = function () {
    this.tray = this._tray();
  };
  // -> true when a piece was swapped
  Game.prototype._safeFit = function () {
    const board = this.board, own = this.level.pool ? this.level.pool.map(function (x) { return x[0]; }) : [];
    own.sort(function (a, b) { return SHAPES[a].cells.length - SHAPES[b].cells.length || a - b; });
    own.push(BY_NAME.dot[0]);
    const first = function (ok) { return own.find(function (x) { return ok(board, SHAPES[x].cells); }); };
    let changed = false;
    this.tray.forEach(function (p, i, t) {
      if (p.used || forcedOn(board, p.cells)) return;
      let s = first(forcedOn);
      if (s == null && !fitsAnywhere(board, p.cells)) s = first(fitsAnywhere);
      if (s == null || s === p.shape) return;
      t[i] = { shape: s, cells: SHAPES[s].cells, color: p.color, used: false };
      changed = true;
    });
    return changed;
  };
  // 0.11.0 W2-B (BACKLOG §C 3, keep-alive): the first tray DEALT after an Infinito revive is drawn again from the main
  // stream (at most KEEP_TRIES more trays) until all three pieces fit the board; the first tray with the most fitting
  // pieces is kept. A fixed rule of the game: no parameter, no player data, no second stream (DECISIONS question 4: the
  // same dealer for everyone), so gamekit-api verifiers/endless.py deals the very same pieces when it replays the run.
  const KEEP_TRAYS = 1, KEEP_TRIES = 8;
  Game.prototype._keepTray = function () {
    let best = this.tray, bv = this.fitCount();
    for (let t = 0; t < KEEP_TRIES && bv < TRAY; t++) {
      this.tray = makeTray(this.rand, 0);
      const v = this.fitCount();
      if (v > bv) { bv = v; best = this.tray; }
    }
    this.tray = best;
  };
  // Stuck help (0.9.1 T item 8): a player who lost this level 3 times in a row while spending 6+ revives gets, silently, a
  // tray of pieces that each complete at least one row / column on the CURRENT board. Every shape x every position is
  // searched; shapes are ranked by the most lines one placement clears (ties in a random order from the game's own RNG,
  // so the stream stays a pure function of the seed), the best distinct shapes fill the slots in that order, a colour is
  // drawn per piece. Slots left over (fewer line-completing shapes than slots) keep the piece the normal dealing chose,
  // and with no line-completing placement at all the whole tray is the normal one. It adds to `level.help` (small
  // pieces, a tray where one piece completes a line): that runs first and still shapes the leftover slots.
  // 0.10.1 DEAL: only the shapes this game may deal (_shapeCount: no rare shape without the unlock); the h >= .85 step of
  // the graded dealer is this same tray.
  Game.prototype._stuckTray = function (aware) {
    if (aware) return this._stuckSeq();
    const ranked = this._lineShapes(this.rand, aware);
    if (!ranked.length) return;
    if (this.level && this.level.same) { this.tray = this._sameTray(ranked[0].s); return; }   // 0.15.0 CRAFT
    for (let i = 0; i < TRAY && i < ranked.length; i++) {
      const sh = ranked[i].s;
      this.tray[i] = { shape: sh, cells: SHAPES[sh].cells, color: Math.floor(this.rand() * COLORS), used: false };
    }
  };
  // 0.10.1 DEAL-B: the graded dealer's stuck tray. Shapes are ranked on the current board (goal-aware, as before), and
  // the slots are filled in that order, but a shape is taken only if it still fits once the shapes before it are placed
  // where they score (their lines cleared) on a scratch board: the three pieces fit together. The one-shot fill could
  // deal three big builders that each fit alone but block each other (level 114: a weak player stuck at the first deal
  // 60 attempts in a row).
  Game.prototype._stuckSeq = function () {
    const ranked = this._lineShapes(this.rand, true);
    if (!ranked.length) return;
    if (this.level && this.level.same) { this.tray = this._sameTray(ranked[0].s); return; }   // 0.15.0 CRAFT
    const b = [...this.board]; let slot = 0, k; const lim = TRAY - (AMAP.keep | 0);
    const wipe = function (x) { if (!isFixed(b[x])) b[x] = -1; };
    for (let j = 0; j < ranked.length && slot < lim; j++) {
      const cells = SHAPES[ranked[j].s].cells; let at = ranked[j].at, r0 = Math.trunc(at / N), c0 = at % N;
      if (at < 0 || !canPlace(b, cells, r0, c0)) {   // its best spot is taken by an earlier pick: any spot left?
        at = -1;
        for (let r = 0; r < N && at < 0; r++) for (let c = 0; c < N && at < 0; c++) if (canPlace(b, cells, r, c)) at = r * N + c;
        if (at < 0) continue;
        r0 = (at / N) | 0; c0 = at % N;
      }
      this.tray[slot++] = { shape: ranked[j].s, cells: cells, color: Math.floor(this.rand() * COLORS), used: false };
      for (k = 0; k < cells.length; k++) b[(r0 + cells[k][0]) * N + c0 + cells[k][1]] = 0;
      const fl = fullLines(b);
      fl.rows.forEach(function (rr) { for (let q = 0; q < N; q++) wipe(rr * N + q); });
      fl.cols.forEach(function (cc) { for (let q = 0; q < N; q++) wipe(q * N + cc); });
    }
  };
  // can some unused tray piece complete a row or column right now?
  Game.prototype.canClear = function () {
    for (let i = 0; i < this.tray.length; i++) {
      const p = this.tray[i];
      if (p.used) continue;
      for (let r = 0; r < N; r++) { for (let c = 0; c < N; c++) {
        if (!canPlace(this.board, p.cells, r, c)) continue;
        const l = linesAfter(this.board, p.cells, r, c);
        if (l.rows.length || l.cols.length) return true;
      } }
    }
    return false;
  };
  Game.prototype.fitCount = function () {
    const self = this;
    return this.tray.filter(function (p) { return !p.used && fitsAnywhere(self.board, p.cells); }).length;
  };

  Game.prototype.canPlace = function (i, r, c) {
    const p = this.tray[i];
    return !!p && !p.used && !this.over && (!p.at || (p.at[0] === r && p.at[1] === c)) && canPlace(this.board, p.cells, r, c);   // 0.16.0: p.at = the prologue's rails
  };

  Game.prototype.goalProgress = function () {
    if (!this.level) return null;
    const g = this.level.goal;
    let have;
    if (g.type === 'lines') have = this.lines;
    else if (g.type === 'gems') have = this.gemsGot;
    else if (g.type === 'ice') have = this.iceGot;
    else if (g.type === 'mosaic') have = (this.mx && this.mx.mosGot) || 0;      // 0.14.0 Mosaico: cells restored
    else if (g.type === 'balloons') have = (this.mx && this.mx.balGot) || 0;    // 0.14.0 Globo: balloons popped
    else if (g.type === 'boss') have = this.boss ? this.boss.max - this.boss.hp : 0;
    else have = this.score;
    if (this.level.head) have += this.level.head;
    const out = { type: g.type, have: Math.min(have, g.target), target: g.target, movesLeft: this.movesLeft };
    if (this.boss) out.hp = this.boss.hp;
    return out;
  };

  // 1..3 stars on a win. 0.15.3 STARS (launch review 14 Nov: on level 12 a strong player won 22 of 27 replays and never got
  // 3 stars; the one 30 % / 12 % share rule gave 3 stars on 1-10 % of the wins of a median hard level, because 0.15.1 tuned
  // the limits to a 7-10 % slack): a level carries its own cuts in moves left, opt.st = [a3, a2] (levels.js, fit per level
  // by tools/stars.js to the tier targets), 3 stars at >= a3 left, 2 at >= a2, else 1. Each +3 booster used (opt.xm, the
  // level's booster moves) raises the cut by 1, so 2 of its 3 moves count; the pet's free moves (opt.pm: its start moves,
  // Impulso, a paw's +2; level.pm) raise it by floor(2 pm / 3), so a third of them counts (review MAJOR #1, lead's final
  // decision 15 Nov: the 1:1 lift left pet owners with fewer stars, copas and album cards than players without a pet, and
  // the gacha sells the pets; with 2/3 a pet owner banks at least what a non-owner does and about what the share rule
  // gave a pet owner, test/stars-band.test.js). A continue
  // rates as before 0.15.3: its moves count and 3 stars stay reachable (lead D2: no monetisation value removed). Without
  // valid cuts (the daily, Infinito, community levels, a run saved before 0.15.3) the share rule stays: 3 stars at >= 30 %
  // of the limit left, 2 at >= 12 % (no discount, as today).
  const STAR_XM = 3;   // booster moves per star-cut step (BOOST_MOVES and the level card's +3)
  function starCutsOk(st) {
    return Array.isArray(st) && st.length === 2 && Number.isInteger(st[0]) && Number.isInteger(st[1]) && st[1] >= 0 && st[0] > st[1];
  }
  // the moves a cut is raised by: 1 a +3 booster, floor(2 pm / 3) the pet's free moves (starCuts and starMiss read it too)
  const STAR_PM = [2, 3];   // the pet's free moves: 2 of each 3 raise the cuts
  function starLift(opt) {
    const pm = Math.max(0, Math.trunc(opt.pm || 0));
    return Math.floor(Math.max(0, opt.xm || 0) / STAR_XM) + Math.floor(pm * STAR_PM[0] / STAR_PM[1]);
  }
  function starsFor(movesLeft, moves, opt) {
    const st = opt && opt.st;
    if (starCutsOk(st)) {
      const left = movesLeft - starLift(opt);
      if (left >= st[0]) return 3;
      return left >= st[1] ? 2 : 1;
    }
    const f = moves ? movesLeft / moves : 0;
    if (f >= 0.3) return 3;
    return f >= 0.12 ? 2 : 1;
  }
  Game.prototype._starOpt = function () {
    const L = this.level;
    return { st: L.st, xm: L.xm || 0, pm: L.pm || 0 };
  };
  // the moves left (as the pill counts them) a win needs for 3 and for 2 stars: [c3, c2]. null = no move limit (the
  // daily, Infinito). The HUD's star ticks and the near-miss cue
  Game.prototype.starCuts = function () {
    const L = this.level;
    if (!L || typeof L.moves !== 'number' || L.moves <= 0) return null;
    const o = this._starOpt();
    if (starCutsOk(o.st)) {
      const d = starLift(o);
      return [o.st[0] + d, o.st[1] + d];
    }
    let c3 = 0, c2 = 0;
    while (c3 < L.moves && starsFor(c3, L.moves) < 3) c3++;
    while (c2 < c3 && starsFor(c2, L.moves) < 2) c2++;
    return [c3, c2];
  };
  // a won level that missed a star by exactly 1 move: 3 or 2 (that star), else 0 (a continued win too: its stars are real)
  Game.prototype.starMiss = function () {
    if (!this.won || !this.level) return 0;
    const c = this.starCuts(), m = Math.trunc(this.movesLeft || 0), s = Math.trunc(this.stars || 0);
    if (!c) return 0;
    if (s === 2 && m === c[0] - 1) return 3;
    if (s === 1 && m === c[1] - 1) return 2;
    return 0;
  };

  // 0.10.5 F6 (César: "he perdido retos por hacerlos demasiado rápido"): a WON level's leftover moves become points at the
  // end, MOVE_BONUS each (a bot's median placement scores ~11, its 90th percentile ~18: finishing sooner never scores less
  // than playing the moves out). Computed, never written into score: the rules, the stars (moves left), the goal of a
  // score level and the saves stay as they are. finalScore() is the result every scoreboard reads (Retos, duels, the
  // ghost, P.finished); the daily and Infinito have no move limit, so their bonus is 0.
  // 0.11.0 (César, 6 Nov, §B 18): moves a booster added (+3 in the level or on the level card, level.xm) are never points:
  // only the level's own moves left count, so a paid booster gives no edge in a score contest
  const MOVE_BONUS = 20;
  Game.prototype.moveBonus = function () {
    return this.level && this.won ? Math.max(0, (this.movesLeft || 0) - (this.level.xm || 0)) * MOVE_BONUS : 0;
  };
  Game.prototype.finalScore = function () { return this.score + this.moveBonus(); };
  // 0.12.0 P3 FEEL (combo meter): the live combo as the board shows it, read only (the rule is in place() below: a clear
  // within 3 placements of the last one continues it). -> { n: the combo reached, shown "×n" as the clear's popup
  // says it (0 = no combo alive), left: placements left before it breaks (0..3) }. A saved run without the fields reads as no combo.
  const COMBO_WINDOW = 3;
  Game.prototype.comboState = function () {
    const since = Math.trunc(+this.sinceClear || 0), combo = Math.trunc(+this.combo || 0);
    const on = !!this.lastClearMove && since < COMBO_WINDOW && combo >= 1;
    return { n: on ? combo + 1 : 0, left: on ? COMBO_WINDOW - since : 0 };
  };

  // remove cells (a list of indices) from the board; returns [{i, color, gem, special}]
  // (a board with mechanics hits them instead: _hit)
  Game.prototype._wipe = function (idx, ev) {
    if (this.mx) return this._hit(idx, ev || []);
    const self = this, out = [];
    idx.forEach(function (k) {
      if (self.board[k] === -1 || isFixed(self.board[k])) return;   // 0.10.1: fixed blocks never leave as tiles
      const gem = self.gems && self.gems[k] ? 1 : 0;
      const o = { i: k, color: self.board[k], gem: gem };
      if (k === self.special) { o.special = 1; self.special = -1; }   // cleared: the special is collected (never a rule)
      self._pawTake(k, o);
      out.push(o);
      self.board[k] = -1;
      if (gem) { self.gems[k] = 0; self.gemsGot++; }
    });
    return out;
  };

  // ---- board mechanics (mechanics.js has the list; LEVELS-MECHANICS.md the rules) ----
  // hit cells at once (a cleared line, a lightning cross, the bomb booster, a continue): every cell reacts once.
  // Returns the removed tiles [{i, color, gem, special}] (like _wipe) and pushes mechanic events into ev.
  Game.prototype._hit = function (idx, ev) {
    const mx = this.mx, b = this.board, out = [], seen = {}, q = idx.slice(); let k, j;
    for (k = 0; k < q.length; k++) seen[q[k]] = 1;
    for (k = 0; k < q.length; k++) {
      const i = q[k], v = b[i];
      if (mx.fog && mx.fog[i]) { mx.fog[i] = 0; ev.push({ type: 'fog', i: i }); }
      if (v === -1 || v === WALL) continue;
      if (v === LOCK) {
        if (mx.pad && mx.pad[i]) continue;   // 0.14.0 Candado: only the key opens a padlock (_openPads)
        b[i] = -1; ev.push({ type: 'unlock', i: i }); continue;
      }
      if (v === FACTORY) {
        if (!mx.hp) mx.hp = M.zeros(N * N);
        mx.hp[i] =Math.max(0, (mx.hp[i] | 0) - 1);
        if (!mx.hp[i]) b[i] = -1;
        ev.push({ type: 'factory', i: i, hp: mx.hp[i] });
        continue;
      }
      // 0.14.0 Mosaico: a hit on a marked cell that holds a tile restores it (the tile itself reacts below as usual)
      if (mx.mosaic && mx.mosaic[i] === 1) { mx.mosaic[i] = 2; mx.mosGot = (mx.mosGot || 0) + 1; ev.push({ type: 'mosaic', i: i }); }
      if (mx.ice && mx.ice[i]) { mx.ice[i]--; this.iceGot++; ev.push({ type: 'ice', i: i, left: mx.ice[i] }); continue; }
      if (mx.vine && mx.vine[i]) { mx.vine[i] = 0; mx.cut = 1; ev.push({ type: 'vine', i: i }); continue; }
      if (mx.bomb && mx.bomb[i]) { mx.bomb[i] = 0; ev.push({ type: 'defuse', i: i }); }
      if (mx.clock && mx.clock[i]) {
        mx.clock[i] = 0;
        if (this.level) this.movesLeft += M.CLOCK_BONUS;
        ev.push({ type: 'clock', i: i, moves: M.CLOCK_BONUS });
      }
      if (mx.bolt && mx.bolt[i]) {   // lightning: its row and column are hit too (each cell once)
        mx.bolt[i] = 0; mx.fired = (mx.fired | 0) + 1;
        ev.push({ type: 'bolt', i: i });
        const r = Math.trunc(i / N), c = i % N;
        for (j = 0; j < N; j++) {
          if (!seen[r * N + j]) { seen[r * N + j] = 1; q.push(r * N + j); }
          if (!seen[j * N + c]) { seen[j * N + c] = 1; q.push(j * N + c); }
        }
      }
      // 0.14.0 Candado: the key tile opens every padlock; Globo: a hit pops the balloon (its tile clears below)
      if (mx.key && mx.key[i]) { mx.key[i] = 0; ev.push({ type: 'key', i: i }); this._openPads(ev); }
      if (mx.balloon && mx.balloon[i]) { mx.balloon[i] = 0; mx.balGot = (mx.balGot || 0) + 1; ev.push({ type: 'pop', i: i }); }
      const gem = this.gems && this.gems[i] ? 1 : 0, o = { i: i, color: v, gem: gem };
      if (i === this.special) { o.special = 1; this.special = -1; }
      this._pawTake(i, o);
      out.push(o);
      b[i] = -1;
      if (gem) { this.gems[i] = 0; this.gemsGot++; }
    }
    return out;
  };
  // chains break when a line is cleared right next to them (row above / below, column left / right)
  // 0.14.0 Candado: the key was hit, every padlock opens (an empty cell)
  Game.prototype._openPads = function (ev) {
    const mx = this.mx, b = this.board;
    if (!mx.pad) return;
    for (let i = 0; i < N * N; i++) {
      if (!mx.pad[i]) continue;
      mx.pad[i] = 0;
      if (b[i] === LOCK) { b[i] = -1; ev.push({ type: 'padopen', i: i }); }
    }
  };
  Game.prototype._unlockNear = function (rows, cols, ev) {
    const b = this.board, self = this, pad = this.mx.pad;
    function un(i) { if (b[i] === LOCK && !(pad && pad[i])) { b[i] = -1; ev.push({ type: 'unlock', i: i }); if (self.mx.fog && self.mx.fog[i]) self.mx.fog[i] = 0; } }
    rows.forEach(function (r) { for (let d = -1; d <= 1; d += 2) if (r + d >= 0 && r + d < N) for (let c = 0; c < N; c++) un((r + d) * N + c); });
    cols.forEach(function (c) { for (let d = -1; d <= 1; d += 2) if (c + d >= 0 && c + d < N) for (let r = 0; r < N; r++) un(r * N + c + d); });
  };
  // clear full lines (fl) on a board with mechanics; returns the removed tiles
  Game.prototype._clearLines = function (fl, ev) {
    const mark = {}, idx = [];
    fl.rows.forEach(function (rr) { for (let j = 0; j < N; j++) mark[rr * N + j] = 1; });
    fl.cols.forEach(function (cc) { for (let j = 0; j < N; j++) mark[j * N + cc] = 1; });
    for (const k in mark) idx.push(+k);
    idx.sort(function (a, z) { return a - z; });
    const out = this._hit(idx, ev);
    this._unlockNear(fl.rows, fl.cols, ev);
    return out;
  };
  // a boss takes damage: line points / 10 plus 1 per lightning fired
  Game.prototype._bossHit = function (lines, combo, bolts, ev) {
    if (!this.boss || this.boss.hp <= 0) return 0;
    const dmg = clearScore(lines, combo) / 10 + (bolts | 0);
    if (!dmg) return 0;
    this.boss.hp = Math.max(0, this.boss.hp - dmg);
    ev.push({ type: 'hit', dmg: dmg, hp: this.boss.hp });
    if (!this.boss.hp) ev.push({ type: 'defeated' });
    return dmg;
  };
  // deterministic pick among n candidates (no RNG draw: the piece stream stays the bot-proven one)
  function pickOf(n, salt) { return n ? (Math.imul(salt + 1, 2654435761) >>> 0) % n : -1; }
  const NB = [[-1, 0], [0, 1], [1, 0], [0, -1]];
  // after every placement on a board with mechanics: conveyors slide, turntables turn, balloons rise (0.14.0), fuses and
  // timers tick, vines grow, factories drop rocks, then lines the conveyors / turntables / balloons filled clear (no
  // combo). Returns the extra lines cleared.
  // 0.15.0 (QA Q1 6): on a board with a moving part a fuse at 1 waits for the lines the move completes (the cascade
  // below): one that runs through the bomb defuses it; only a bomb still lit then goes off (_mxBooms, after the cascade).
  // A board with no moving part keeps the 0.14 order and events exactly (gamekit-api verifiers/clevel.py: the same)
  Game.prototype._afterMove = function (ev, cleared) {
    const mx = this.mx, moving = !!(mx.belt || mx.spin || mx.balloon);
    if (mx.belt) this._mxBelts(ev);
    if (mx.spin) this._mxSpins(ev);
    if (mx.balloon) this._mxBalloons(ev);
    const due = mx.bomb ? this._mxFuses(ev, moving) : null;
    if (mx.clock) this._mxClocks(ev);
    if (mx.vine && !mx.cut) this._mxVines(ev);
    mx.cut = 0;
    if (mx.hp && mx.facEvery) this._mxFactories(ev);
    const extra = moving ? this._mxBeltLines(ev, cleared) : 0;
    if (due) this._mxBooms(due, ev);
    return extra;
  };
  // 0.14.0 Giratorio: each 2x2 turntable turns one step clockwise (TL -> TR -> BR -> BL -> TL); what sits on its cells
  // rides along (tiles, gems, paws, overlays, the liveops special). The floor stays (fog, mosaic marks). A turntable with
  // a fixed block on it is jammed (the board builder never puts one there)
  Game.prototype._mxSpins = function (ev) {
    const mx = this.mx, b = this.board, self = this;
    for (let i = 0; i < N * N; i++) {
      if (!mx.spin[i]) continue;
      const q = M.spinCells(i);
      if (q.some(function (x) { return isFixed(b[x]); })) continue;
      if (q.every(function (x) { return b[x] === -1; })) continue;   // nothing on it: nothing to show
      const arrs = [b, this.gems, this.paws, ...M.OVER.filter(function (x) { return mx[x]; }).map(function (x) { return mx[x]; })];
      arrs.forEach(function (a) {
        if (!a) return;
        const t = a[q[3]];
        a[q[3]] = a[q[2]]; a[q[2]] = a[q[1]]; a[q[1]] = a[q[0]]; a[q[0]] = t;
      });
      const sp = q.indexOf(self.special);
      if (sp >= 0) self.special = q[(sp + 1) % 4];
      ev.push({ type: 'spin', i: i });
    }
  };
  // 0.14.0 Globo: each balloon rises one cell when the cell above is free; from the top row the cell "above" is the
  // bottom cell of its column (it floats out and comes back in from below). Top rows first, each balloon once a move.
  // Everything that rides on its tile moves with it, as on a conveyor / turntable: the tile, its gem, a paw, every
  // overlay array (the balloon's own included) and the liveops special (the builder and the runtime rules keep gems,
  // paws, specials and other overlays off a balloon, but the move never leaves one behind: test/mechanics.test.js)
  Game.prototype._mxBalloons = function (ev) {
    const mx = this.mx, b = this.board, at = [];
    for (let i = 0; i < N * N; i++) if (mx.balloon[i]) at.push(i);
    const arrs = [this.gems, this.paws, ...M.OVER.filter(function (x) { return mx[x]; }).map(function (x) { return mx[x]; })];
    for (const i of at) {
      const r = Math.trunc(i / N), to = r > 0 ? i - N : (N - 1) * N + (i % N);
      if (b[to] !== -1) continue;
      b[to] = b[i]; b[i] = -1;
      arrs.forEach(function (a) { if (a) { a[to] = a[i]; a[i] = 0; } });
      if (this.special === i) this.special = to;
      if (mx.fog && mx.fog[to]) { mx.fog[to] = 0; ev.push({ type: 'fog', i: to }); }   // like a piece, it blows the fog away
      ev.push({ type: 'rise', i: i, to: to, wrap: r === 0 });
    }
  };
  // 1. conveyors: the row's contents (tiles, gems, overlays, paws, the liveops special) slide one cell, wrapping around
  Game.prototype._mxBelts = function (ev) {
    const mx = this.mx, b = this.board;
    for (let r = 0; r < N; r++) {
      const d = mx.belt[r];
      if (!d) continue;
      const arrs = [b, this.gems, this.paws, ...M.OVER.filter(function (x) { return mx[x]; }).map(function (x) { return mx[x]; })];
      arrs.forEach(function (a) {
        if (!a) return;
        const row = a.slice(r * N, r * N + N);
        for (let cc = 0; cc < N; cc++) a[r * N + ((cc + d + N) % N)] = row[cc];
      });
      if (this.special >= 0 && ((this.special / N) | 0) === r) this.special = r * N + ((this.special % N) + d + N) % N;
      ev.push({ type: 'belt', r: r, d: d });
    }
  };
  // 2. bomb fuses: at 0 the bomb blows up and the level is lost. 0.15.0: with defer (a moving part on the board) a fuse
  // at 1 stays lit and is returned in the due list for _mxBooms; returns that list, or null when nothing waits
  Game.prototype._mxFuses = function (ev, defer) {
    const mx = this.mx, due = [];
    for (let i = 0; i < N * N; i++) {
      if (defer && mx.bomb[i] === 1) { due.push(i); continue; }
      if (mx.bomb[i] > 0 && --mx.bomb[i] === 0) {
        this.exploded = true; mx.boom = i;
        ev.push({ type: 'boom', i: i });
      }
    }
    return due.length ? due : null;
  };
  // 0.15.0: the fuses at 1 that waited for the cascade: a line through the bomb defused it (_hit); one still lit goes off
  Game.prototype._mxBooms = function (due, ev) {
    const mx = this.mx;
    for (const i of due) {
      if (mx.bomb[i] !== 1) continue;
      mx.bomb[i] = 0; this.exploded = true; mx.boom = i;
      ev.push({ type: 'boom', i: i });
    }
  };
  // 3. countdown tiles: at 0 the bonus is gone and the tile is a plain stone
  Game.prototype._mxClocks = function (ev) {
    const mx = this.mx, b = this.board;
    for (let i = 0; i < N * N; i++) {
      if (mx.clock[i] > 0 && --mx.clock[i] === 0) {
        if (b[i] >= 0 && b[i] < STONE) b[i] = STONE;
        ev.push({ type: 'clockout', i: i });
      }
    }
  };
  // 4. vines: a move that cut no vine lets one vine grow onto a neighbouring plain tile
  Game.prototype._mxVines = function (ev) {
    const mx = this.mx, b = this.board, cand = [];
    for (let i = 0; i < N * N; i++) {
      if (!mx.vine[i]) continue;
      const r = (i / N) | 0, c = i % N;
      for (let k = 0; k < 4; k++) {
        const rr = r + NB[k][0], cc2 = c + NB[k][1], t = rr * N + cc2;
        if (rr < 0 || cc2 < 0 || rr >= N || cc2 >= N) continue;
        if (b[t] >= 0 && b[t] <= STONE && !M.overlay(mx, t) && !(this.gems && this.gems[t]) && !cand.includes(t)) cand.push(t);
      }
    }
    const at = cand[pickOf(cand.length, this.moves)];
    if (at != null) { mx.vine[at] = 1; ev.push({ type: 'grow', i: at }); }
  };
  // 5. rock factories: every facEvery moves each one drops a stone on an empty neighbour (never completing a line)
  Game.prototype._mxFactories = function (ev) {
    const mx = this.mx;
    mx.facT = (mx.facT | 0) + 1;
    if (mx.facT >= mx.facEvery) { mx.facT = 0; this._mxDropRocks(ev); }
  };
  // the empty neighbours of cell i where a stone would complete no line
  function rockSpots(b, i) {
    const r = (i / N) | 0, c = i % N, spots = [];
    for (let k = 0; k < 4; k++) {
      const r2 = r + NB[k][0], c2 = c + NB[k][1], t2 = r2 * N + c2;
      if (r2 < 0 || c2 < 0 || r2 >= N || c2 >= N || b[t2] !== -1) continue;
      b[t2] = STONE;
      const f = fullLines(b);
      b[t2] = -1;
      if (!f.rows.length && !f.cols.length) spots.push(t2);
    }
    return spots;
  }
  Game.prototype._mxDropRocks = function (ev) {
    const mx = this.mx, b = this.board;
    for (let i = 0; i < N * N; i++) {
      if (b[i] !== FACTORY) continue;
      const spots = rockSpots(b, i);
      const s = spots[pickOf(spots.length, this.moves + i)];
      if (s != null) { b[s] = STONE; if (mx.fog) { mx.fog[s] = 0; } ev.push({ type: 'rock', i: s, from: i }); }
    }
  };
  // 6. lines a conveyor completed clear now (they count, without combo). Returns the extra lines cleared.
  Game.prototype._mxBeltLines = function (ev, cleared) {
    const mx = this.mx, fl = fullLines(this.board), n = fl.rows.length + fl.cols.length;
    if (!n) return 0;
    const f0 = mx.fired | 0;
    const got = this._clearLines(fl, ev);
    for (let k = 0; k < got.length; k++) cleared.push(got[k]);
    this.lines += n;
    this.trayLog[this.trayLog.length - 1] += n;
    this.score += clearScore(n, 0);
    this._bossHit(n, 0, (mx.fired | 0) - f0, ev);
    ev.push({ type: 'cascade', rows: fl.rows, cols: fl.cols, lines: n });
    return n;
  };

  // after any board change: level win / fail, stuck.
  // pre = the level card's blasts before the first move (preBlast): they may fill the goal, never end the level. 0.13.1
  // (César's bug 46, level 221 "5 gems" + a pre-level bomb and line): the blasts took every gem, the level opened already
  // won, the result showed without the win being booked, the level never unlocked and "Siguiente" replayed it forever.
  // Now the win lands on the first move (booked like any other)
  // 0.15.8: on a safe level (level 1) neither end comes (defensive guards: level 1's design reaches its goal in 2 moves
  // whatever the player does): 0 moves = SAFE_MORE more, the pieces left re-forced (_safeFit), no room = a fresh tray. ->
  // null, or { more, dealt } for place()'s result (the HUD pill, the tray's deal-in)
  Game.prototype._settle = function (pre) {
    let note = null;
    if (this.level && !this.won) {
      const p = this.goalProgress();
      if (p.have >= p.target && pre) return null;
      if (p.have >= p.target) { this.won = true; this.over = true; this.exploded = false; this.stars = starsFor(this.movesLeft, this.level.moves, this._starOpt()); }
      else if (this.exploded) { this.over = true; }
      else note = this._moveGuard();
    }
    if (!this.over && this.level && this.level.safe) note = this._safeKeep(note);
    if (!this.over && !this.anyFits()) note = this._calmRescue(note);
    return note;
  };
  // 0.16.1 EASY (César 20 Nov: "the first 10 levels ... almost impossible to lose"; coord/v0161/easy/API.md): the anti-loss rules
  // of a level with `calm` (levels.js calmOf from the HQ live.levels.calm block; Aventura only, set by the game, never from
  // ads / coins / purchases / payer state). Three rules, each HQ-tunable and off at 0:
  //  - dealer (always): every piece of a dealt tray fits somewhere (else it becomes the smallest shape that does, a dot at worst),
  //    and with probability `line` a tray with no line-finisher gets one (the assist's best line slot, aux stream);
  //  - moves: when `at` moves or fewer are left and the goal is not met, `more` quiet extra moves (at most `max` times a
  //    level; booked in level.xm: no F6 points, no extra star), res.more = the HUD pill;
  //  - rescue: a board where nothing fits is not the end: a fresh fitting tray, free, up to `rescues` times a level.
  // Counters e / r ride in the saved run (level is in FIELDS). The main stream is untouched (an attempt stays a pure function
  // of its seed); the line pick uses the aux stream.
  const CALM_DEF = { line: 0.7, at: 1, more: 4, max: 2, rescues: 5 };
  function calmOf(x) {
    const o = {};
    Object.keys(CALM_DEF).forEach(function (k) { const v = x[k] != null && Number.isFinite(+x[k]) ? +x[k] : CALM_DEF[k]; o[k] = k === 'line' ? clampN(v, 0, 1) : Math.max(0, Math.min(12, Math.trunc(v))); });
    if (x.fit != null && !+x.fit) o.fit = 0;   // 1.3.0 LEVELS2: fit 0 = no «every piece fits» rule (levels.js calmFor fitTo)
    o.e = 0; o.r = 0;
    return o;
  }
  const SMALL_SHAPES = [];
  Game.prototype._afterDeal = function (safe, scripted) {
    if (safe) this._safeFit();
    this.justo = 0;
    const L = this.level;
    if (L && L.feel && !safe && !scripted && !L.cdeal && !L.pool) this._feelDeal();
    if (L && L.calm) this._calmDeal();
  };
  // every unused piece fits somewhere: one that does not becomes the smallest shape that does (a dot at worst). No draw.
  // (calm's dealer rule, and feel.fit's for the early levels)
  Game.prototype._fitAll = function () {
    const board = this.board;
    if (!SMALL_SHAPES.length) {
      SHAPES.forEach(function (s, i) { if (!RARE_IDX[s.name]) SMALL_SHAPES.push(i); });
      SMALL_SHAPES.sort(function (x, y) { return SHAPES[x].cells.length - SHAPES[y].cells.length || x - y; });
    }
    this.tray.forEach(function (p, i, t) {
      if (p.used || fitsAnywhere(board, p.cells)) return;
      const s = SMALL_SHAPES.find(function (x) { return fitsAnywhere(board, SHAPES[x].cells); });
      if (s != null) t[i] = { shape: s, cells: SHAPES[s].cells, color: p.color, used: false };
    });
  };
  Game.prototype._calmDeal = function () {
    const a = this._aux(), board = this.board;
    if (this.level.calm.fit !== 0) this._fitAll();   // 1.3.0 LEVELS2: past calm.fitTo a piece may not fit (the rescue tray still saves «sin hueco»)
    const pl = this.level.calm.line;
    if (pl > 0 && a() < pl && !this.tray.some(function (p) { return !p.used && clearsSome(board, p.cells); })) {
      this._sc = this._scan();
      this._lineSlot(a);
      this._sc = null;
    }
  };
  // ---- 1.0.0 DEALER FEEL (gamekit coord/v100/dealer/JOURNAL.md; César 21 Nov: "the exciting start when you only get simple,
  // big, regular pieces" and "the satisfying moment when you get EXACTLY the piece you needed") ----
  // level.feel (levels.js feelFor from HQ live.levels.feel; Aventura only, set by ui.js from the level number and the config,
  // never from ads / coins / purchases / payer state, DDA-MODEL §4.6). Off on the daily, Infinito, scripted trays and the
  // level-editor / safe / stage / own-pool levels (their pieces are designed):
  //  - open (o, ot): the gentle opening. On tray t < ot each irregular piece (v3 t4 s4 l4 l5) that fits and completes no line
  //    becomes, with chance o x (1 - t / ot), a regular one of the SAME size (i3 / o4 i4 / i5) that fits: the cells per move
  //    the level was tuned on stay (no free wins), only the shapes get friendlier, fading to the normal mix.
  //  - justo (p, pc, pn, k, dry, late, full, gap, max): the «JUSTO» moment. When some shape has a perfect fit on the board (a
  //    placement whose every cell lands in a line it completes) and no piece of the new tray has one, then with chance
  //    (pc cruising | p | pn near a loss: dry spell of `dry` placements, `late` moves or fewer left, board `full`) x k, one
  //    slot becomes the best such shape (most lines + 2 x goal hits, then the bigger piece). At most `max` a level, `gap`
  //    trays apart, so it stays luck. k = the near-miss weight (the «difficulty» stream's knob, default 1).
  //  - fit: every piece of every tray fits (calm's dealer rule, _fitAll) for the early levels a calm block does not cover.
  // Counters j (given), jn (trays that had one anyway), jt (tray of the last given) ride in the saved run (level is in
  // FIELDS); game.justo = 1 given / 2 natural on the tray just dealt (0 = none). Every draw is on its own stream
  // ('teselo-feel:' + seed, saved as rf): the main and aux streams deal exactly what they dealt before 1.0.0.
  // tuned on the first-try bots (tools/dealer-feel.js, 147 levels x 100 bots): every tier within ~1 se of its feel-off rate
  const FEEL_DEF = { o: 0.6, ot: 4, p: 0.06, pc: 0.02, pn: 0.1, k: 1, dry: 5, late: 2, full: 0.6, gap: 4, max: 2, fit: 0 };
  const FEEL_INT = { ot: [0, 12], dry: [1, 30], late: [0, 12], gap: [0, 12], max: [0, 12] };
  function feelOf(x) {
    const o = {};
    Object.keys(FEEL_DEF).forEach(function (k) {
      const v = x[k] != null && Number.isFinite(+x[k]) ? +x[k] : FEEL_DEF[k];
      if (FEEL_INT[k]) o[k] = Math.max(FEEL_INT[k][0], Math.min(FEEL_INT[k][1], Math.trunc(v)));
      else if (k === 'k') o[k] = clampN(v, 0, 4);
      else if (k === 'fit') o[k] = v ? 1 : 0;
      else o[k] = clampN(v, 0, 1);
    });
    o.j = 0; o.jn = 0; o.jt = -99;
    return o;
  }
  const FEEL_REG = { v3: ['i3'], t4: ['o4', 'i4'], s4: ['o4', 'i4'], l4: ['o4', 'i4'], l5: ['i5'] };
  const FEEL_TO = {};
  Object.keys(FEEL_REG).forEach(function (nm) { FEEL_TO[nm] = FEEL_REG[nm].flatMap(function (r) { return BY_NAME[r]; }); });
  Game.prototype._feel = function () {
    if (!this.frs) this.frs = rng(hashString('teselo-feel:' + this.seed));
    return this.frs;
  };
  Game.prototype._feelDeal = function () {
    const F = this.level.feel;
    if (F.fit) this._fitAll();
    this._feelOpen(F);
    this._feelJusto(F);
  };
  Game.prototype._feelOpen = function (F) {
    const t = this.trayNo, q = F.ot > 0 && t < F.ot ? F.o * (1 - t / F.ot) : 0;
    if (q <= 0) return;
    const f = this._feel(), board = this.board;
    this.tray.forEach(function (p, i, tr) {
      const to = !p.used && FEEL_TO[SHAPES[p.shape].name];
      if (!to || f() >= q || !fitsAnywhere(board, p.cells) || clearsSome(board, p.cells)) return;
      const k0 = Math.floor(f() * to.length);
      for (let k = 0; k < to.length; k++) {
        const s = to[(k0 + k) % to.length];
        if (fitsAnywhere(board, SHAPES[s].cells)) { tr[i] = { shape: s, cells: SHAPES[s].cells, color: p.color, used: false }; return; }
      }
    });
  };
  // the board's perfect fits: per row / column the empty cells a line still needs (99 = a chained cell: never full)
  const PFI = [];
  function pfInfo(s) {
    if (PFI[s]) return PFI[s];
    const cells = SHAPES[s].cells;
    // per cell: [row offset, column offset, cells of the piece in its row, in its column]
    PFI[s] = { at: cells.map(function (p) {
      return [p[0], p[1], cells.filter(function (x) { return x[0] === p[0]; }).length, cells.filter(function (x) { return x[1] === p[1]; }).length];
    }) };
    return PFI[s];
  }
  Game.prototype._needs = function () {
    const b = this.board, rn = [], cn = [];
    for (let i = 0; i < N; i++) { rn[i] = 0; cn[i] = 0; }
    for (let i = 0; i < N; i++) { for (let j = 0; j < N; j++) {
      const v = b[i * N + j];
      if (v === -1) { rn[i]++; cn[j]++; } else if (v === LOCK) { rn[i] = 99; cn[j] = 99; }
    } }
    for (let i = 0; i < N; i++) {
      rn[i] = Math.min(99, rn[i]);
      cn[i] = Math.min(99, cn[i]);
    }
    return { rn: rn, cn: cn };
  };
  // the lines a legal placement of cells at (r, c) completes when every cell lands in one of them, else null
  function perfectAt(nd, I, r, c) {
    const rows = [], cols = [];
    for (const x of I.at) {
      const rr = r + x[0], cc = c + x[1], fr = nd.rn[rr] === x[2], fc = nd.cn[cc] === x[3];
      if (!fr && !fc) return null;
      if (fr && !rows.includes(rr)) rows.push(rr);
      if (fc && !cols.includes(cc)) cols.push(cc);
    }
    return { rows: rows, cols: cols };
  }
  // the best perfect fit of shape s: 0 = none, else lines + 2 x goal hits of its best placement
  Game.prototype._perfect = function (s, nd) {
    const cells = SHAPES[s].cells, I = pfInfo(s), board = this.board; let best = 0;
    for (let x = 0; x < N * N; x++) {
      const r = Math.trunc(x / N), c = x % N, l = canPlace(board, cells, r, c) ? perfectAt(nd, I, r, c) : null;
      if (l) best = Math.max(best, l.rows.length + l.cols.length + 2 * this._goalHits(l));
    }
    return best;
  };
  // the near-loss signals the JUSTO chance reads (board and moves only): 'need' | 'cruise' | 'normal'
  Game.prototype._justoMood = function () {
    const F = this.level.feel, b = this.board;
    if (this.sinceClear >= F.dry) return 'need';
    let fill = 0;
    for (let i = 0; i < b.length; i++) if (b[i] !== -1) fill++;
    if (fill >= F.full * N * N) return 'need';
    const gp = this.goalProgress(), m = this.level.moves;
    if (gp && gp.target > 0 && m > 0) {
      const got = gp.have / gp.target;
      if (got < 1 && this.movesLeft <= F.late) return 'need';
      if (got - (m - this.movesLeft) / m >= 0.15 && this.sinceClear <= 1) return 'cruise';
    }
    return 'normal';
  };
  // the JUSTO chance of the next tray (0..1) from the board and moves now; 0 when the level's budget is spent
  Game.prototype.justoChance = function () {
    const F = this.level && this.level.feel;
    if (!F || F.j >= F.max || this.trayNo - F.jt < F.gap) return 0;
    const pm = { need: F.pn, cruise: F.pc, normal: F.p };
    return clampN(pm[this._justoMood()] * F.k, 0, 1);
  };
  // the JUSTO shapes: the best perfect fits (most lines + 2 x goal hits, then the bigger piece), [] = none on this board
  Game.prototype._justoTop = function (nd) {
    let best = 0, top = [];
    for (let s = 0, ns = this._shapeCount(); s < ns; s++) {
      const v = this._perfect(s, nd), w = v ? v * 100 + SHAPES[s].cells.length : 0;
      if (w > best) { best = w; top = [s]; } else if (w && w === best) top.push(s);
    }
    return top;
  };
  // the slot the JUSTO piece takes: the first that fits nowhere, else the first that clears nothing, else a random one
  function justoSlot(tray, board, f) {
    const free = function (ok) { return tray.findIndex(function (p) { return !p.used && ok(p); }); };
    let slot = free(function (p) { return !fitsAnywhere(board, p.cells); });
    if (slot < 0) slot = free(function (p) { return !clearsSome(board, p.cells); });
    return slot < 0 ? Math.floor(f() * TRAY) : slot;
  }
  Game.prototype._feelJusto = function (F) {
    const nd = this._needs(), self = this;
    if (this.tray.some(function (p) { return !p.used && self._perfect(p.shape, nd) > 0; })) { F.jn++; this.justo = 2; return; }
    const pj = this.justoChance(), f = pj > 0 ? this._feel() : null;
    if (!f || f() >= pj) return;
    const top = this._justoTop(nd);
    if (!top.length) return;
    const sh = top[Math.floor(f() * top.length)], slot = justoSlot(this.tray, this.board, f);
    this.tray[slot] = { shape: sh, cells: SHAPES[sh].cells, color: this.tray[slot].color, used: false };
    F.j++; F.jt = this.trayNo; this.justo = 1;
  };
  // ---- 1.0.0 block G: the near-miss weight (coord/v100/BOARD.md 05:40, «difficulty» owns the coach side) ----
  // A tray the coach marked with K > 0 (level.pxm[trayNo] = K + h; never calm / boss, the coach sends K 0 on L1-L10, stages,
  // Diario, unmasked Retos): every candidate shape (the level's pool, else the base set + the rare ones it has) gets a
  // near-miss score from its best placement: 2 = it leaves the goal exactly 1 unit short (lines / gems / ice / mosaic /
  // balloons; it must complete a line), 1 = it leaves a line 1 cell short, 0 else. One draw on its own stream
  // ('teselo-nm:' + seed, saved as rn) picks a shape by weight (pool or base weight) x K for the best-scoring ones, x 1 for
  // the rest; a best one drawn takes the first slot that fits nowhere, else the first that clears nothing (never a
  // line-finisher), else nothing changes. A tray that already holds a best one is left as it is. game.near = 1 when it gave one.
  const NEAR_K_MAX = 12;
  Game.prototype._goalUnits = function (l) {
    const t = this.level.goal.type, mx = this.mx || {}, seen = {}; let v = 0;
    if (t === 'lines') return l.rows.length + l.cols.length;
    const arr = { gems: this.gems, ice: mx.ice, mosaic: mx.mosaic, balloons: mx.balloon }[t];
    if (!arr) return 0;
    const at = (k) => {
      if (seen[k]) return;
      seen[k] = 1;
      if (arr[k] && (t !== 'mosaic' || arr[k] === 1)) v++;   // mosaic: 1 = a marked cell left
    };
    l.rows.forEach(function (r) { for (let j = 0; j < N; j++) at(r * N + j); });
    l.cols.forEach(function (c) { for (let j = 0; j < N; j++) at(j * N + c); });
    return v;
  };
  // the lines a legal placement completes, and whether it leaves some line it touches 1 cell short
  function linesAt(nd, I, r, c) {
    const rows = [], cols = [], rs = {}, cs = {};
    for (const x of I.at) { rs[r + x[0]] = x[2]; cs[c + x[1]] = x[3]; }
    let near = false;
    Object.keys(rs).forEach(function (k) { const a = nd.rn[k] - rs[k]; if (a === 0) rows.push(+k); else if (a === 1) near = true; });
    Object.keys(cs).forEach(function (k) { const a = nd.cn[k] - cs[k]; if (a === 0) cols.push(+k); else if (a === 1) near = true; });
    return { rows: rows, cols: cols, near: near };
  }
  Game.prototype._nearScore = function (s, nd, gp) {
    const cells = SHAPES[s].cells, I = pfInfo(s), goalOn = gp && NEAR_GOALS.includes(gp.type); let best = 0;
    for (let x = 0; x < N * N && best < 2; x++) {
      const r = Math.trunc(x / N), c = x % N;
      if (!canPlace(this.board, cells, r, c)) continue;
      const l = linesAt(nd, I, r, c), n = l.rows.length + l.cols.length;
      const got = n && goalOn ? this._goalUnits(l) : 0;
      if (n && goalOn && gp.have + got === gp.target - 1) best = 2;
      else if (l.near) best = Math.max(best, 1);
    }
    return best;
  };
  const NEAR_GOALS = ['lines', 'gems', 'ice', 'mosaic', 'balloons'];
  Game.prototype._nearPool = function () {
    const own = this.level.pool;
    if (own) return own;
    const out = [];
    for (let s = 0, ns = this._shapeCount(); s < ns; s++) out.push([s, isRare(s) ? POOL_W[SHAPES[s].name] / BY_NAME[SHAPES[s].name].length : SHAPES[s].w]);
    return out;
  };
  Game.prototype._nearMiss = function (K) {
    const nd = this._needs(), gp = this.goalProgress(), pool = this._nearPool();
    const sc = pool.map((e) => this._nearScore(e[0], nd, gp)), top = Math.max(0, ...sc);
    if (!top) return;
    const best = pool.filter(function (e, i) { return sc[i] === top; }).map(function (e) { return e[0]; });
    if (this.tray.some(function (p) { return !p.used && best.includes(p.shape); })) return;
    if (!this.nmr) this.nmr = rng(hashString('teselo-nm:' + this.seed));
    const s = weighted(pool.map(function (e, i) { return [e[0], e[1] * (sc[i] === top ? K : 1)]; }), this.nmr());
    if (!best.includes(s)) return;
    const board = this.board, slot = this.tray.findIndex(function (p) { return !p.used && !fitsAnywhere(board, p.cells); });
    const i = slot >= 0 ? slot : this.tray.findIndex(function (p) { return !p.used && !clearsSome(board, p.cells); });
    if (i < 0) return;
    this.tray[i] = { shape: s, cells: SHAPES[s].cells, color: this.tray[i].color, used: false };
    this.near = 1;
  };
  // the moves check of _settle: calm's quiet extra moves first, else out of moves at 0 (-> a note or null)
  Game.prototype._moveGuard = function () {
    const more = this.level.calm ? this._calmMoves() : null;
    if (more) return more;
    return this.movesLeft <= 0 ? this._noMoves() : null;
  };
  Game.prototype._calmMoves = function () {
    const c = this.level.calm;
    if (c.e >= c.max || c.more <= 0 || this.movesLeft > c.at) return null;
    c.e++;
    this.movesLeft += c.more;
    this.level.xm = (this.level.xm || 0) + c.more;
    return { more: c.more, dealt: false };
  };
  // nothing fits: calm = a free fresh tray (it fits: _calmDeal), else the old end
  Game.prototype._calmRescue = function (note) {
    const c = this.level && this.level.calm;
    if (c && c.r < c.rescues) {
      c.r++;
      this.deal();
      if (this.anyFits()) return { more: note ? note.more : 0, dealt: true, rescue: true };
    }
    this.over = true; this.stuck = true;
    return note;
  };
  Game.prototype._noMoves = function () {
    if (this.level.safe) { this.movesLeft += SAFE_MORE; return { more: SAFE_MORE, dealt: false }; }
    this.over = true; this.outOfMoves = true;
    return null;
  };
  // a safe level after a move: every piece left forced again; nothing fits = a fresh tray (it always fits: _safeFit's dot
  // fits any hole; if it ever did not, _settle's old "no room" end stands)
  Game.prototype._safeKeep = function (note) {
    const more = note ? note.more : 0;
    let dealt = this._safeFit();
    if (!this.anyFits()) { this.deal(); dealt = true; }
    return dealt ? { more: more, dealt: true } : note;
  };

  // place tray piece i with its top-left at (r, c). Returns a result object or null if illegal.
  Game.prototype.place = function (i, r, c) {
    if (!this.canPlace(i, r, c)) return null;
    if (!this.daily) this._undo = this.toJSON();
    const p = this.tray[i], self = this, mx = this.mx, ev = mx || this.boss ? [] : null;
    p.cells.forEach(function (q) {
      const k = (r + q[0]) * N + c + q[1];
      self.board[k] = p.color;
      if (mx && mx.fog && mx.fog[k]) { mx.fog[k] = 0; ev.push({ type: 'fog', i: k }); }   // a piece blows the fog away
    });
    p.used = true;
    // daily: compact move log (tray index, row, col) so the ranking server can replay the game
    if (this.daily || (this.level && this.level.cdeal)) {   // level editor: a community run is replayed the same way
      if (!this.mlog) this.mlog = [];
      this.mlog.push(i * 64 + r * 8 + c);
    }
    this._op(i * 64 + r * 8 + c);   // 0.11.0 W2-B: Infinito replay log (no-op elsewhere)
    this.moves++;
    if (this.level) this.movesLeft--;
    const placed = p.cells.length;
    const fl = fullLines(this.board);
    const n = fl.rows.length + fl.cols.length;
    let cleared = []; const f0 = mx ? mx.fired | 0 : 0;
    if (n) {
      if (mx) cleared = this._clearLines(fl, ev);
      else {
        const mark = {};
        fl.rows.forEach(function (rr) { for (let j = 0; j < N; j++) mark[rr * N + j] = 1; });
        fl.cols.forEach(function (cc) { for (let j = 0; j < N; j++) mark[j * N + cc] = 1; });
        cleared = this._wipe(Object.keys(mark).map(Number));
      }
      this.combo = this.sinceClear < 3 && this.lastClearMove ? this.combo + 1 : 0;
      this.lastClearMove = this.moves;
      this.sinceClear = 0;
      this.lines += n;
      if (!this.level && !this.daily) this.floors += FLOORS[Math.min(n, 4)];
      this.trayLog[this.trayLog.length - 1] += n;
      if (this.combo >= 2) this.combo3 = (this.combo3 || 0) + 1; // 'combo x3 or better' quest metric
    } else {
      this.sinceClear++;
      if (this.sinceClear >= 3) { this.combo = 0; this.lastClearMove = 0; }
    }
    let pts = placed + clearScore(n, this.combo);
    const allClear = n > 0 && this.board.every(function (v) { return v === -1 || v === WALL; });
    if (allClear) pts += 300;
    this.score += pts;
    let boss = null, extra = 0;
    if (ev) {
      if (n || (mx && (mx.fired | 0) > f0)) this._bossHit(n, n ? this.combo : 0, mx ? (mx.fired | 0) - f0 : 0, ev);
      // board mechanics act after the move, unless it just won the level
      const gp = this.level ? this.goalProgress() : null;
      if (mx && !(gp && gp.have >= gp.target)) extra = this._afterMove(ev, cleared);
      if (this.boss) boss = { dmg: ev.reduce(function (a, e) { return a + (e.type === 'hit' ? e.dmg : 0); }, 0), hp: this.boss.hp, max: this.boss.max };
    }
    let pet = this.petS ? this._petAfter(n, ev) : null;   // 0.10.5 PETS: Impulso, the paws this move cleared

    let dealt = false;
    if (this.tray.every(function (t) { return t.used; })) {
      if (this.daily && this.trayNo >= DAILY_TRAYS) { this.done = true; this.over = true; }
      else { this.deal(); dealt = true; }
    }
    const safe = this._settle();
    if (safe && safe.dealt) dealt = true;   // 0.15.8 level 1: a fresh tray instead of "no moves"
    const res = { r: r, c: c, cells: p.cells, color: p.color, placed: placed, rows: fl.rows, cols: fl.cols,
      lines: n, cleared: cleared, gems: cleared.filter(function (x) { return x.gem; }).length,
      combo: n ? this.combo : 0, points: pts, allClear: allClear, dealt: dealt,
      over: this.over, done: this.done, won: this.won, stars: this.stars || 0 };
    if (ev) { res.events = ev; res.extraLines = extra; if (boss) { res.boss = boss; } if (this.exploded) res.exploded = true; }
    if (safe && safe.more) res.more = safe.more;   // 0.15.8 level 1: the moves it got instead of "out of moves"
    if (safe && safe.rescue) res.rescue = 1;       // 0.16.1 calm: the free fresh tray (HQ: calm_assist k rescue)
    // 1.0.0 FEEL: every cell of the piece landed in a line it completed (the «JUSTO» fit, for the board's juice / analytics)
    if (n && p.cells.every(function (q) { return fl.rows.includes(r + q[0]) || fl.cols.includes(c + q[1]); })) res.perfect = 1;
    if (this._stageEv) {   // 0.16.0 prologue: a stage ended (_dealStage); the move's combo, not the next stage's fresh 0
      if (n && this._stageEv.combo != null) res.combo = this._stageEv.combo;
      res.stage = { n: this._stageEv.n, from: this._stageEv.from };
      this._stageEv = null;
    }
    // 0.12.0 Q4: the new tray's pieces the pet brought (Buena mano / Pieza favorita), for the board's pop
    if (dealt && this.petMk && this.petMk.length) pet = [...(pet || []), { k: 'piece', slots: [...this.petMk] }];
    if (pet && pet.length) res.pet = pet;
    return res;
  };

  // a cell for a liveops special: a coloured tile if the board has some (seeded pick), else an empty cell near the middle.
  // Pure decoration for the rules: it only rides on a tile the player clears anyway
  Game.prototype.pickSpecial = function (seed) {
    const r = rng((seed >>> 0) || 1), filled = [], empty = [];
    for (let i = 0; i < N * N; i++) {
      const v = this.board[i], row = (i / N) | 0, col = i % N;
      if (v >= 0 && v < STONE && !M.overlay(this.mx, i) && !(this.paws && this.paws[i])) filled.push(i);
      // 0.14.2 (QA Q1, Q3): not on an empty Teselas to-do cell, where the special's gold glow read as a gold tile
      else if (v === -1 && row >= 1 && row <= N - 2 && col >= 1 && col <= N - 2 && !(this.mx && this.mx.mosaic && this.mx.mosaic[i])) empty.push(i);
    }
    const pool = filled.length ? filled : empty;
    return pool.length ? pool[Math.floor(r() * pool.length)] : -1;
  };

  // ---- boosters (never in the daily: everyone plays the same puzzle) -----
  // Usable while playing, and also when the game is over only because nothing fits.
  Game.prototype.canBoost = function () {
    return !this.daily && !this.won && !this.outOfMoves && (!this.over || this.stuck);
  };
  Game.prototype._afterBoost = function () {
    this.boostersUsed++;
    if (this.stuck) { this.over = false; this.stuck = false; }
    this._settle();
  };
  // rotate tray piece i a quarter turn clockwise
  Game.prototype.rotate = function (i) {
    const p = this.tray[i];
    if (!this.canBoost() || !p || p.used) return false;
    const cells = rot(p.cells), k = key(cells);
    if (k === key(p.cells)) return false; // dot, square: nothing to rotate
    for (let s = 0; s < SHAPES.length; s++) if (key(SHAPES[s].cells) === k) { p.shape = s; break; }
    p.cells = cells;
    this._op(OP.rot + i);
    this._afterBoost();
    return { i: i, cells: cells };
  };
  // clear the 3x3 block centred on (r, c); gems inside count, no line points
  Game.prototype.bomb = function (r, c) {
    if (!this.canBoost() || r < 0 || c < 0 || r >= N || c >= N) return false;
    const idx = [];
    for (let dr = -1; dr <= 1; dr++) { for (let dc = -1; dc <= 1; dc++) {
      const rr = r + dr, cc = c + dc;
      if (rr >= 0 && cc >= 0 && rr < N && cc < N) idx.push(rr * N + cc);
    } }
    this._op(OP.bomb, r * N + c);
    return this._boostWipe(idx, r, c);
  };
  // 0.10.0 L: wipe a list of cells for a booster (no line points; gems inside count, mechanics are hit like any clear)
  Game.prototype._boostWipe = function (idx, r, c) {
    this._undo = null;
    const ev = this.mx ? [] : null, f0 = this.mx ? this.mx.fired | 0 : 0;
    const cleared = this._wipe(idx, ev);
    this.score += cleared.length;
    if (ev && this.boss && (this.mx.fired | 0) > f0) this._bossHit(0, 0, (this.mx.fired | 0) - f0, ev);
    const pet = this.petS ? this._pawPay(ev) : null;
    this._afterBoost();
    const out = { r: r, c: c, cleared: cleared, gems: cleared.filter(function (x) { return x.gem; }).length, won: this.won };
    if (ev) out.events = ev;
    if (pet && pet.length) out.pet = pet;
    return out;
  };
  // Blast: clear the whole row and column of (r, c)
  Game.prototype.blast = function (r, c) {
    if (!this.canBoost() || r < 0 || c < 0 || r >= N || c >= N) return false;
    const idx = []; let k;
    for (k = 0; k < N; k++) { idx.push(r * N + k); if (k !== r) idx.push(k * N + c); }
    this._op(OP.blast, r * N + c);
    const out = this._boostWipe(idx, r, c);
    out.row = r; out.col = c;
    return out;
  };
  // Colour clear: every tile of the colour at (r, c) leaves the board (stones, walls and empty cells: nothing happens)
  Game.prototype.colourClear = function (r, c) {
    if (!this.canBoost() || r < 0 || c < 0 || r >= N || c >= N) return false;
    const col = this.board[r * N + c];
    if (col < 0 || col >= STONE) return false;
    const idx = [];
    for (let k = 0; k < N * N; k++) if (this.board[k] === col) idx.push(k);
    this._op(OP.colour, r * N + c);
    const out = this._boostWipe(idx, r, c);
    out.color = col;
    return out;
  };
  // Moves: +3 placements on a level with a move limit (no use in endless / daily play)
  const BOOST_MOVES = 3;
  Game.prototype.canMoves = function () { return !!this.level && this.canBoost(); };
  Game.prototype.extraMoves = function () {
    if (!this.canMoves()) return false;
    this.movesLeft += BOOST_MOVES;
    this.level.xm = (this.level.xm || 0) + BOOST_MOVES;   // booster moves: no F6 points (moveBonus)
    this._undo = null;
    this._afterBoost();
    return { moves: BOOST_MOVES, movesLeft: this.movesLeft };
  };
  // new pieces for the unused tray slots
  Game.prototype.shuffle = function () {
    if (!this.canBoost()) return false;
    const self = this;
    this._op(OP.shuffle);
    for (let k = 0; k < 4; k++) {
      this.tray.forEach(function (p, i) { if (!p.used) self.tray[i] = self._piece(); });
      if (this.anyFits()) break;
    }
    this._undo = null;
    this._afterBoost();
    return true;
  };
  // take back the last placement (one step)
  Game.prototype.canUndo = function () { return !!this._undo && !this.daily && !this.won; };
  Game.prototype.undo = function () {
    if (!this.canUndo()) return false;
    const g = Game.restore(this._undo), keep = this.boostersUsed + 1, cont = this.continued, fb = this.failB, got = this.petS ? [...this.petS.got] : null, lg = this.elog;
    for (const k in g) if (Object.prototype.hasOwnProperty.call(g, k)) this[k] = g[k];
    this.boostersUsed = keep;
    this.continued = cont;
    this.failB = fb;   // 0.15.9 RC: goes with continued (the first fail's boosters)
    if (got) this._keepPaid(got);
    this._undo = null;
    this.elog = lg;   // the log keeps the placement and adds the undo (the snapshot's own log stopped before it)
    this._op(OP.undo);
    return true;
  };

  // save / restore (the RNG continues exactly where it was: mulberry32 state is its seed)
  const FIELDS = ['daily', 'seed', 'board', 'score', 'combo', 'sinceClear', 'lastClearMove', 'trayNo', 'moves', 'lines',
    'trayLog', 'over', 'done', 'continued', 'level', 'gems', 'gemsGot', 'movesLeft', 'won', 'stuck', 'outOfMoves',
    'stars', 'boostersUsed', 'combo3', 'mlog', 'special', 'mx', 'iceGot', 'exploded', 'boss', 'paws', 'petS', 'elog', 'keep', 'floors', 'rid', 'rday',
    'failB'];   // 0.15.9 RC: the boosters at the first fail of a continued attempt (revive), null before one
  function copyField(v) {   // arrays shallow, plain objects deep (JSON), the rest as is
    if (Array.isArray(v)) return v.slice();
    return v && typeof v === 'object' ? JSON.parse(JSON.stringify(v)) : v;
  }
  // ---- 0.11.0 W2-B: Infinito replay (gamekit-api app/verifiers/endless.py is the same machine in Python) ----
  // A run is a pure function of its seed and this op log, one byte (2 hex chars) per op, the cell bytes r * 8 + c:
  //   00-bf place  tray * 64 + r * 8 + c          c0-c2 rotate tray piece 0-2
  //   c3 <cell> bomb   c4 <cell> blast   c5 <cell> colour clear   c6 shuffle   c7 undo   c8 + k revive with rung k (1-7)
  //   d0 + k revive with rung k WITHOUT the keep-alive tray (the rule's keepAlive off, or the ladder off = 0.10.6)
  // Only what changes the board, the tray or the score is logged, in the order it happened; a booster or revive that
  // answered false is not. The log stops (null: the run stays unverified) past ELOG_MAX chars. ENDLESS_REVIVES = the
  // revives one run may have (the Infinito ladder, config.segunda.endless; the server refuses a replay with more).
  const OP = { rot: 0xC0, bomb: 0xC3, blast: 0xC4, colour: 0xC5, shuffle: 0xC6, undo: 0xC7, revive: 0xC8, bare: 0xD0 };
  const ELOG_MAX = 16000, ENDLESS_REVIVES = 3;
  const FLOORS = [0, 1, 2, 4, 6];   // 1.9.0: by the lines one piece clears; more than four: six (verifiers/endless.py FLOORS)
  function hx(v) { return (v < 16 ? '0' : '') + v.toString(16); }
  Game.prototype._op = function (a, b) {
    if (this.elog == null) return;
    const s = this.elog + hx(a) + (b == null ? '' : hx(b));
    this.elog = s.length > ELOG_MAX ? null : s;
  };
  Game.prototype.replayLog = function () { return typeof this.elog === 'string' ? this.elog : null; };
  // the reference replay (tests, tools): a fresh Infinito game of `seed` with every op applied -> the game, or null when
  // the log is malformed or an op is refused by the rules (the server's verdict for the same log)
  const CELL_OPS = { 0xC3: 'bomb', 0xC4: 'blast', 0xC5: 'colourClear' };
  // one op byte (+ its cell byte `a` for the cell ops) -> did the rules accept it
  function replayOp(g, v, a) {
    if (v < OP.rot) return !!g.place(v >> 6, (v >> 3) & 7, v & 7);
    if (v < OP.bomb) return !!g.rotate(v - OP.rot);
    if (CELL_OPS[v]) return a < N * N && !!g[CELL_OPS[v]](Math.trunc(a / N), a % N);
    if (v === OP.shuffle) return g.shuffle();
    if (v === OP.undo) return g.undo();
    if (v > OP.revive && v <= OP.revive + 7) return g.revive(v - OP.revive, ENDLESS_REVIVES);   // revive: never past the ladder
    return v > OP.bare && v <= OP.bare + 7 && g.revive(v - OP.bare, ENDLESS_REVIVES, { keep: false });
  }
  // every op of `log` applied to game g, in order -> g, or null at the first op the rules refuse (or a malformed log)
  function applyLog(g, log) {
    if (typeof log !== 'string' || log.length % 2 || !/^[0-9a-f]*$/.test(log)) return null;
    for (let x = 0; x < log.length; x += 2) {
      const v = Number.parseInt(log.substr(x, 2), 16);
      let a = 0;
      if (CELL_OPS[v]) { x += 2; a = x < log.length ? Number.parseInt(log.substr(x, 2), 16) : N * N; }
      if (!replayOp(g, v, a)) return null;
    }
    return g;
  }
  function replay(seed, log) { return applyLog(new Game({ seed: seed >>> 0 }), log); }

  // daily move log as 2 hex chars per placement: tray * 64 + row * 8 + col
  Game.prototype.moveLog = function () {
    return (this.mlog || []).map(function (v) { return (v < 16 ? '0' : '') + v.toString(16); }).join('');
  };
  Game.prototype.toJSON = function () {
    const o = { v: 2, rs: this.rand.state() }, self = this;
    FIELDS.forEach(function (k) {
      const v = self[k];
      o[k] = copyField(v);
    });
    o.tray = this.tray.map(function (p) { return p.at ? { s: p.shape, c: p.color, u: p.used, a: [...p.at] } : { s: p.shape, c: p.color, u: p.used }; });
    if (this.aux) o.ra = this.aux.state();   // 0.10.1 DEAL: the rare / assist stream (absent = not used yet)
    if (this.pdr) o.pd = this.pdr.state();   // 0.10.5 PETS: the pet's dealer / play streams (absent = not used yet)
    if (this.ppr) o.pp = this.ppr.state();
    if (this.frs) o.rf = this.frs.state();   // 1.0.0 FEEL: the opening / JUSTO stream (absent = not used yet)
    if (this.nmr) o.rn = this.nmr.state();   // 1.0.0 block G: the near-miss stream (absent = not used yet)
    return o;
  };
  // 0.10.1: a save that does not describe a playable game (bad board values, missing tray, unknown shapes) -> null, so the
  // caller starts the level clean instead of restoring something the UI cannot draw (BUG: a frozen board on every entry)
  function validSave(o) {
    if (!o || (o.v !== 1 && o.v !== 2) || !Array.isArray(o.board) || o.board.length !== N * N) return false;
    for (let i = 0; i < o.board.length; i++) { const v = o.board[i]; if (typeof v !== 'number' || v !== (v | 0) || v < -1 || v > LOCK) return false; }
    if (!Array.isArray(o.tray) || o.tray.length !== TRAY) return false;
    // 0.10.1 DEAL: an unknown shape index (>= SHAPES.length: a backup from a newer client) is re-dealt by restore
    for (let t = 0; t < o.tray.length; t++) { const p = o.tray[t]; if (!p || !(p.s >= 0 && p.s === (p.s | 0)) || !(p.c >= 0 && p.c < COLORS)) return false; }
    if (o.gems != null && (!Array.isArray(o.gems) || o.gems.length !== N * N)) return false;
    if (o.level && (!o.level.goal || typeof o.level.goal.target !== 'number')) return false;
    return validPets(o);
  }
  // 0.10.5 PETS: paws (a flat board of spawn numbers) and the pet's counters, when the save has them
  function validPets(o) {
    if (o.paws != null && (!Array.isArray(o.paws) || o.paws.length !== N * N)) return false;
    return o.petS == null || (typeof o.petS === 'object' && Array.isArray(o.petS.got));
  }
  Game.restore = function (o) {
    if (!validSave(o)) return null;
    const g = Object.create(Game.prototype);
    FIELDS.forEach(function (k) {
      const v = o[k];
      g[k] = copyField(v);
    });
    g.lastClearMove = g.lastClearMove || 0;
    g.gemsGot = g.gemsGot || 0;
    g.boostersUsed = g.boostersUsed || 0;
    g.level = g.level || null;
    if (g.level && g.level.stages) g.deal = stageDeal;   // 0.16.0 prologue
    g.gems = g.gems || null;
    if (g.special == null) g.special = -1;
    g.mx = g.mx || null;   // saves from before 0.9.0 have no mechanics
    if (!g.mx && hasFixed(g.board)) g.mx = M.create({});   // 0.10.1: a Muro run saved by 0.9.x / 0.10.0 (walls, no mx)
    g.iceGot = g.iceGot || 0;
    g.exploded = !!g.exploded;
    g.boss = g.boss || null;
    // 0.11.0 W2-B: a run saved before 0.11.0 (or a broken log) has no replayable log: it stays unverified on the board
    g.elog = typeof g.elog === 'string' && g.elog.length % 2 === 0 && /^[0-9a-f]*$/.test(g.elog) ? g.elog : null;
    g.keep = g.keep > 0 ? Math.min(KEEP_TRAYS, Math.trunc(g.keep)) : 0;
    // 1.9.0: a run saved before the tower: its floors come from its log, as the server counts them (no log: from here on)
    if (!(g.floors >= 0)) { const again = !g.level && !g.daily && g.moves > 0 && g.elog ? replay(g.seed, g.elog) : null; g.floors = again ? again.floors : 0; }
    g.rid = typeof g.rid === 'string' ? g.rid : '';
    g.rday = typeof g.rday === 'string' ? g.rday : '';
    g._undo = null;
    g.rand = rng(o.rs);
    g.aux = o.ra != null ? rng(o.ra) : null;
    g.frs = o.rf != null ? rng(o.rf) : null;
    g.nmr = o.rn != null ? rng(o.rn) : null;
    petStreams(g, o);
    g.tray = o.tray.map(function (t) {
      if (SHAPES[t.s]) return { shape: t.s, cells: SHAPES[t.s].cells, color: t.c, used: t.u, ...(Array.isArray(t.a) ? { at: [t.a[0], t.a[1]] } : null) };   // 0.16.0: a = the prologue's rails
      return t.u ? { shape: 0, cells: SHAPES[0].cells, color: t.c, used: true } : g._piece();
    });
    return g;
  };

  function petStreams(g, o) {
    g.paws = g.paws || null;
    g.petS = g.petS || null;
    g.pdr = o.pd != null ? rng(o.pd) : null;
    g.ppr = o.pp != null ? rng(o.pp) : null;
  }

  Game.prototype.anyFits = function () {
    const self = this;
    return this.tray.some(function (p) { return !p.used && fitsAnywhere(self.board, p.cells); });
  };

  // the moves continue rung k gives a level out of moves: 5 x k, and (0.10.4 LEVELS) never more than the level's own tuned
  // limit (level.cont, set by levels.forAttempt): one continue is at most a fresh attempt's worth, so the 5-rung ladder can
  // no longer stack +75 moves on a 13-move boss. Levels without `cont` (saves from before 0.10.4, tests) keep 5 x k.
  Game.prototype.contMoves = function (k) {
    const a = 5 * (k || 1), c = this.level ? this.level.cont | 0 : 0;
    return c > 0 ? Math.min(a, c) : a;
  };
  // "Segunda oportunidad" continue (0.8.3), never in the daily. `k` = the rung (gamekit config.segunda.ladder k): level out of
  // moves -> contMoves(k) (+5 x k) moves; otherwise wipe the (k + 1) fullest rows and columns, re-deal if still stuck.
  // `continued` counts the continues used (it was a boolean: an old save's `true` counts as 1); `max` = how many are allowed (default 1).
  // 0.11.0 W2-B: o.keep === false = an Infinito revive without the keep-alive tray (logged as its own op, d0 + k)
  Game.prototype.revive = function (k, max, o) {
    k = k || 1;
    if (this.daily || (this.continued | 0) >= (max || 1) || this.won || !this.over) return false;
    if (!this.level) {   // 0.11.0 W2-B: an Infinito rung is a whole k 1..7 (one log op) and owes a keep-alive tray
      const keep = !(o && o.keep === false);
      k = Math.max(1, Math.min(7, Math.trunc(k) || 1));
      this._op((keep ? OP.revive : OP.bare) + k);
      this.keep = keep ? KEEP_TRAYS : 0;
    }
    // 0.15.9 RC (DDA fairness, DDA-MODEL §4.6): the boosters the attempt had used at its first fail. With a continue the
    // coach learns that fail, exactly what a give-up there teaches (ui.js levelResult failB): theta never reads the choice
    if (Math.trunc(+this.continued || 0) === 0) this.failB = Math.trunc(+this.boostersUsed || 0);
    this.continued = (this.continued | 0) + 1;
    if (this.exploded) {   // a bomb blew up: it is gone, the other fuses get +3 x k moves
      const mx = this.mx;
      if (mx.boom >= 0) { this.board[mx.boom] = -1; mx.bomb[mx.boom] = 0; }
      mx.boom = -1;
      if (mx.bomb) for (let bi = 0; bi < N * N; bi++) if (mx.bomb[bi]) mx.bomb[bi] += 3 * k;
      this.exploded = false;
      this.over = false;
      if (this.movesLeft <= 0) this.movesLeft = this.contMoves(k);
      if (!this.anyFits()) this.stuck = true;
    }
    if (this.outOfMoves) {
      this.movesLeft += this.contMoves(k);
      this.outOfMoves = false;
      this.over = false;
      if (!this.anyFits()) this.stuck = true;
    }
    if (this.stuck || !this.level) {
      const b = this.board, rows = [], cols = [];
      for (let i = 0; i < N; i++) {
        let rc = 0, cc = 0;
        for (let j = 0; j < N; j++) { if (b[i * N + j] !== -1) { rc++; } if (b[j * N + i] !== -1) cc++; }
        rows.push([rc, i]); cols.push([cc, i]);
      }
      rows.sort(function (a, z) { return z[0] - a[0]; });
      cols.sort(function (a, z) { return z[0] - a[0]; });
      const idx = [], w = Math.min(N, k + 1);
      rows.slice(0, w).forEach(function (r) { for (let j = 0; j < N; j++) idx.push(r[1] * N + j); });
      cols.slice(0, w).forEach(function (c) { for (let j = 0; j < N; j++) idx.push(j * N + c[1]); });
      this._wipe(idx);
      if (this.petS) this.revivePet = this._pawPay(null);   // 0.10.5 PETS: paws the wipe took still pay (ui.js shows them)
      this.over = false;
      this.stuck = false;
      let tries = 0;
      while (!this.anyFits() && tries++ < 20) { this.tray = this._tray(); }
    }
    this._undo = null;
    this._settle();
    return true;
  };

  // 1.9.0 F1 «Go back to the move where it went wrong»: the other way to use rung `continued + 1`. `o` = a snapshot of this
  // attempt (the _undo of one of its last placements: place()), taken after its last booster and its last continue. The
  // board, the tray, the moves left and every random stream are the snapshot's, so the same play deals the same pieces.
  // What the attempt knows stays: the trays the coach helped (level.pxm: _trayH deals them again as they were) with the
  // attempt's own h, the paws already paid, a special already collected. level.back = 1: no more help of the coach is dealt
  // to it (ui.js proxDeal), so the game plays on exactly as the search played it (game/back.js). In place, as undo
  Game.prototype.canGoBack = function (o, max) {
    return !!(o && this.level && !this.level.stages && !this.boss && !this.daily && !this.won && this.over &&
      (this.continued | 0) < (max || 1) && o.moves < this.moves && !o.over && o.seed === this.seed && o.level && o.level.id === this.level.id &&
      (o.boostersUsed | 0) === (this.boostersUsed | 0) && (o.continued | 0) === (this.continued | 0));
  };
  Game.prototype.goBack = function (o, max) {
    const g = this.canGoBack(o, max) ? Game.restore(o) : null;
    if (!g) return false;
    const L = this.level, used = this.continued | 0, fb = used === 0 ? this.boostersUsed | 0 : this.failB;
    const got = this.petS ? [...this.petS.got] : null, taken = this.special === -1;
    for (const k in g) if (Object.prototype.hasOwnProperty.call(g, k)) this[k] = g[k];
    if (L.assist != null) this.level.assist = L.assist;
    if (L.pxm) this.level.pxm = { ...L.pxm };
    if (L.px) this.level.px = L.px;
    this.level.back = 1;
    this.continued = used + 1;
    this.failB = fb;   // as revive: the coach learns the first fail, never the choice after it
    if (got) this._keepPaid(got);
    if (taken) this.special = -1;
    this._undo = null;
    this._pawQ = null;
    return true;
  };

  // 0.15.9: the opening share of a goal a pet's Rayo may take (preBlast opt.pet): floor(target / 2), 3 of 6 gems, 2 of 5 ice.
  // A half, not a third (César: "nerf pets only a little"; tools/dda-measure.js-style bot runs, 46 normal levels x 50 first
  // tries): one Rayo was worth +1.52 ℓ on gems levels before (the whole goal), +0.77 at a half, +0.25 at a third; lines /
  // score levels ~0 either way
  const PET_PRE_SHARE = 1 / 2;
  // a cell's part in the level goal for a pet's Rayo: 1 = a goal object a hit collects (a gem tile, an ice layer, a
  // balloon, an unrestored mosaic mark), 2 = a lightning tile (its cascade may collect more), 0 = none. null = this goal
  // has no objects on the board (lines, score, a boss): nothing to keep
  Game.prototype._goalCell = function () {
    const t = this.level && this.level.goal && this.level.goal.type, mx = this.mx || {}, gm = this.gems;
    const own = { gems: function (k) { return gm && gm[k]; }, ice: function (k) { return mx.ice && mx.ice[k] > 0; },
      balloons: function (k) { return mx.balloon && mx.balloon[k]; }, mosaic: function (k) { return mx.mosaic && mx.mosaic[k] === 1; } }[t];
    if (!own) return null;
    return function (k) {
      if (own(k)) return 1;
      return mx.bolt && mx.bolt[k] ? 2 : 0;
    };
  };

  // 0.10.0 O1: pre-level boosters bought on the level card (gamekit meta/prelevel.js), applied once on a fresh level
  // before the first move. 'line' clears the fullest row + the fullest column, 'bomb' the fullest 3x3 (gems count x2 in
  // the pick). The tray and the piece sequence are never touched (rand is not used). -> { kind, cleared, events } | null
  // 0.15.9 (César's bug 57: Lobo L2 = 2 opening Rayos; level 252 "6 gems" was won on the first placement, 253 "5 ice" in
  // 3 s; over levels 10-500 two Rayos took a whole gems goal on 94 of 127 levels): opt.pet = a pet's Rayo. It picks its
  // lines by tiles only (no gem bonus) and takes goal objects only while all the opening blasts together stay within
  // floor(target x PET_PRE_SHARE) of the goal; past that they stay on the board (the rest of its line still clears) and a
  // lightning tile is left too (its cascade could take more). The level card's paid line / bomb are unchanged
  Game.prototype.preBlast = function (kind, opt) {
    if (!this.level || this.over || this.moves || this.daily) return null;
    const b = this.board, g = this.gems, solid = function (i) { return b[i] !== -1 && b[i] !== WALL; }, idx = []; let i, j, r, c;
    const byPet = !!(opt && opt.pet), goal = byPet ? this._goalCell() : null;
    const w = function (k) {
      if (!solid(k)) return 0;
      return g && g[k] && !byPet ? 3 : 1;   // a gem tile counts 1 + 2 (a pet's Rayo: 1)
    };
    if (kind === 'line') {
      let br = -1, bc = -1, sr = 0, sc = 0;
      for (i = 0; i < N; i++) {
        let rs = 0, cs = 0;
        for (j = 0; j < N; j++) { rs += w(i * N + j); cs += w(j * N + i); }
        if (rs > sr) { sr = rs; br = i; }
        if (cs > sc) { sc = cs; bc = i; }
      }
      for (j = 0; j < N; j++) { if (br >= 0) { idx.push(br * N + j); } if (bc >= 0 && j !== br) idx.push(j * N + bc); }
    } else if (kind === 'bomb') {
      let best = 0, at = -1;
      for (r = 1; r < N - 1; r++) { for (c = 1; c < N - 1; c++) {
        let s = 0;
        for (i = -1; i <= 1; i++) for (j = -1; j <= 1; j++) s += w((r + i) * N + c + j);
        if (s > best) { best = s; at = r * N + c; }
      } }
      if (at >= 0) for (i = -1; i <= 1; i++) for (j = -1; j <= 1; j++) idx.push(at + i * N + j);
    } else return null;
    if (goal) {   // a pet's Rayo: the goal objects past the opening share (and any lightning) stay on the board
      const p = this.goalProgress();
      // 0.16.1 B3: opt.base = the goal's progress before the pet's Rayos (a paid line / bomb of the level card went first): the
      // pet's share counts from there (what the pet itself took), not paid progress; and the pets together never finish the
      // goal (target - 1 - have), so a paid half + a pet half cannot win the level before the first move. No base = 0
      const base = Math.max(0, Math.min(p.have, Number.isFinite(opt.base) ? opt.base : 0));
      let room = Math.max(0, Math.min(Math.floor(p.target * PET_PRE_SHARE) - (p.have - base), p.target - 1 - p.have));
      for (let k = 0; k < idx.length; k++) {
        const x = goal(idx[k]);
        if (x === 1 && room > 0) room--;
        else if (x) { idx.splice(k, 1); k--; }
      }
    }
    const ev = this.mx ? [] : null, cleared = idx.length ? this._wipe(idx, ev) : [];
    const pet = this.petS ? this._pawPay(ev) : null;
    this._undo = null;
    this._settle(true);
    const out = { kind: kind, cleared: cleared };
    if (ev) out.events = ev;
    if (pet && pet.length) out.pet = pet;
    return out;
  };

  // Wordle-style result: one square per tray, colour by lines cleared in it
  function shareSquare(n) {
    if (n === undefined) return '⬛';
    if (n === 0) return '⬜';
    if (n === 1) return '🟨';
    return n === 2 ? '🟧' : '🟥';
  }
  function shareGrid(trayLog, total) {
    let out = '';
    for (let i = 0; i < total; i++) {
      const n = trayLog[i];
      out += shareSquare(n);
      if (i % 6 === 5 && i < total - 1) out += '\n';
    }
    return out;
  }

  // 0.10.0 T2: `streak` = consecutive dailies played up to this one; shown from 2 days ("🔥5"), the store link is added by GamekitShare
  // 0.16.2 #71: `world` (optional) = the world position line ("Top 3 del mundo hoy", gamekit shell/rank-ui.js worldLine), last line
  // 1.0.1 C (red team r3): `plain` = practice CPU scores on the board: the line without the 🌍 (no world claim)
  function shareText(g, dateKeyStr, streak, world, plain) {
    const head = 'Teselo #' + dayNumber(dateKeyStr) + ' · ' + g.score + (g.done ? ' ✔' : ' ✖') + (streak >= 2 ? ' · 🔥' + streak : '');
    const grid = head + '\n' + shareGrid(g.trayLog, DAILY_TRAYS);
    if (!world) return grid;
    return grid + (plain ? '\n' : '\n🌍 ') + world;
  }
  // consecutive days with a daily result, counting back from `today` (results = { 'YYYY-MM-DD': rec })
  function dailyStreak(results, today) {
    let n = 0, k = today;
    while (results && results[k] && n < 4000) { n++; k = prevKey(k); }
    return n;
  }

  // streak bookkeeping: rec = {last: 'YYYY-MM-DD', streak: n, best: n}
  function bumpStreak(rec, today) {
    rec = rec || { last: '', streak: 0, best: 0 };
    if (rec.last === today) return rec;
    const streak = rec.last === prevKey(today) ? rec.streak + 1 : 1;
    return { last: today, streak: streak, best: Math.max(rec.best || 0, streak) };
  }
  function liveStreak(rec, today) {
    if (!rec) return 0;
    return rec.last === today || rec.last === prevKey(today) ? rec.streak : 0;
  }

  // 0.11.0 W2-B (BACKLOG §C 3): the revive ladder's "usual accepter". hist = the player's last revive offers, oldest first,
  // '1' taken (any way) / '0' let go; ui.js keeps the last HIST_MAX. Pure, payer-blind (it never sees how a revive was paid
  // for, only whether one was taken), the same thresholds for everyone (the rule reviveLadder's takerMin / takerPct).
  const HIST_MAX = 20;
  function pushHist(hist, took) { const s = String(hist || '').replace(/[^01]/g, '') + (took ? '1' : '0'); return s.slice(-HIST_MAX); }
  function acceptRate(hist) {
    const s = String(hist || '').replace(/[^01]/g, '');
    let a = 0;
    for (let i = 0; i < s.length; i++) if (s[i] === '1') a++;
    return s.length ? a / s.length : 0;
  }
  function isTaker(hist, min, pct) {
    const s = String(hist || '').replace(/[^01]/g, '');
    return s.length >= Math.max(1, Math.trunc(+min || 0)) && acceptRate(s) * 100 >= +pct;
  }
  // the two Infinito rules (CONTRACT §R; ui.js defines them on P.rules, params + CLAMP in gamekit economy/live/rules.js).
  // decide(ctx, clamped params) -> { fire, n, why }: pure, payer-blind (they read the record and the accept history only)
  const RULES = {
    // "¡Nuevo récord!" when the run passes the record it started with, from a record of minBest points
    recordBurst: { opts: { modes: ['endless'], clamp: { minBest: [0, 100000] }, ints: { minBest: 1 } },
      decide: function (ctx, p) { const b = Math.trunc(+ctx.best || 0), on = b > 0 && b >= p.minBest; return { fire: on, n: b, why: on ? '' : 'low' }; } },
    // the taker rung of the Infinito ladder: a rewarded ad only for a usual accepter (n = the accept rate in %)
    reviveLadder: { opts: { modes: ['endless'], clamp: { takerPct: [50, 100], takerMin: [2, 20] }, ints: { takerPct: 1, takerMin: 1 } },
      decide: function (ctx, p) {
        const h = String(ctx.hist || '').replace(/[^01]/g, ''), t = isTaker(h, p.takerMin, p.takerPct);
        let why = '';
        if (!t) why = h.length < p.takerMin ? 'few' : 'rate';
        return { fire: t, n: Math.round(acceptRate(h) * 100), why: why };
      } }
  };

  const Core = {
    N: N, TRAY: TRAY, DAILY_TRAYS: DAILY_TRAYS, EPOCH: EPOCH, SHAPES: SHAPES, COLORS: COLORS, STONE: STONE,
    BASE_SHAPES: BASE_SHAPES, RARE: RARE, isRare: isRare, ASSIST_MAX: ASSIST_MAX, RARE_MAX: RARE_MAX, ASSIST_MAP: AMAP,
    BOOSTERS: BOOSTERS, starsFor: starsFor, starCutsOk: starCutsOk, MOVE_BONUS: MOVE_BONUS, rot: rot, WALL: WALL, FACTORY: FACTORY, LOCK: LOCK, Mech: M,
    hashString: hashString, rng: rng, dateKey: dateKey, dayNumber: dayNumber, prevKey: prevKey,
    emptyBoard: emptyBoard, canPlace: canPlace, fitsAnywhere: fitsAnywhere, fullLines: fullLines,
    linesAfter: linesAfter, clearScore: clearScore, makeTray: makeTray, makePiece: makePiece, Game: Game,
    shapeInfo: SHAPE_INFO,   // { h, w, ro, rc, co, cc } of a cell list, memoised (shared with levels.js; never mutate it)
    poolOf: poolOf, openOf: openOf, shapeOf: shapeOf, BY_NAME: BY_NAME, POOL_W: POOL_W,   // 0.15.0 CRAFT: a level's own pool / scripted trays
    pawGift: pawGift, FAMILIES: Object.keys(FAMILY), PET_PRE_SHARE: PET_PRE_SHARE,   // 0.10.5 PETS: the default paw payloads, the Pieza favorita families
    FEEL: FEEL_DEF, feelOf: feelOf,   // 1.0.0 FEEL: the dealer's opening / JUSTO defaults and their clamp
    dailySeed: function (key) { return hashString('teselo:' + key); },
    // round 2: an Infinito run's seed from the install's player id, the run's start day and its random id (the server
    // derives the same from the signed player id: a log copied to another install or replayed another day never verifies)
    endlessSeed: function (pid, day, rid) { return hashString('teselo-endless:' + pid + ':' + day + ':' + rid); },
    replay: replay, applyLog: applyLog, ENDLESS_REVIVES: ENDLESS_REVIVES, KEEP_TRAYS: KEEP_TRAYS, KEEP_TRIES: KEEP_TRIES,   // 0.11.0 W2-B Infinito replay
    acceptRate: acceptRate, isTaker: isTaker, pushHist: pushHist, HIST_MAX: HIST_MAX, RULES: RULES,
    shareGrid: shareGrid, shareText: shareText, dailyStreak: dailyStreak, bumpStreak: bumpStreak, liveStreak: liveStreak
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = Core;
  else root.TeseloCore = Core;
})(this);
