/* Teselo board mechanics (0.9.0, slice M): the 10 mechanics' ids, unlock levels, board codes and state.
 * The rules live in core.js (Game._hit / Game._afterMove); the planner and board builder in gen.js; the drawing in ui.js.
 * Full design: game-blocks/LEVELS-MECHANICS.md.
 *
 * One verb for everything: a line cleared THROUGH a cell hits it (chains: a line cleared NEXT to it).
 *   ice      Hielo         25  a tile under 1-2 layers of ice: each hit cracks a layer, then the tile clears as usual
 *   bomb     Bomba         50  a tile with a fuse: -1 every move, at 0 it blows up (level lost); a hit defuses it
 *   wall     Muro          75  a block that never clears; it counts as full, so lines through it still clear
 *   clock    Cuenta atrás 100  a tile with a timer: hit it before 0 for +2 moves; at 0 it turns into plain stone
 *   vine     Enredadera   125  a tile wrapped in vine (a hit cuts the vine, the tile stays); every move with no vine cut,
 *                              one vine grows onto a neighbouring tile
 *   bolt     Rayo         150  a tile with a lightning bolt: when hit it also strikes its whole row and column
 *   factory  Fábrica      175  a block that drops a rock (stone) next to it every few moves; 2 hits break it
 *   chain    Cadenas      200  a chained, closed cell: no piece fits there and its row / column cannot fill; a line
 *                              cleared right next to it (row above / below, column left / right) breaks the chains
 *   fog      Niebla       225  a cloud over cells: what is under it is hidden (pieces still fit where it is empty);
 *                              a piece placed on it or a line cleared through it blows it away
 *   belt     Cinta        250  a conveyor row: after every move its tiles slide one cell (wrapping around)
 * 0.14.0 (stream M, levels 301-500):
 *   mosaic   Mosaico      300  golden-framed cells: a line cleared through one (holding a tile) restores it; goal 'mosaic'
 *   padlock  Candado      325  padlocked cells (board code LOCK + pad flag) take no piece and block their row / column
 *                              until a line clears through the key tile: then every padlock opens
 *   spin     Giratorio    350  a 2x2 turntable: after every move its four cells turn one step clockwise
 *   balloon  Globo        375  a balloon tile rises one cell after every move when the cell above is free (from the top
 *                              row it comes back in at the bottom of its column); a line through it pops it; goal 'balloons'
 *
 * Board codes (core board array): -1 empty, 0..6 colour, 7 STONE, 8 WALL, 9 FACTORY, 10 LOCK (chained cell or padlock).
 * Per-cell state (flat N*N arrays, only the kinds a level uses): ice (layers), vine (1), bomb (fuse), clock (timer),
 * bolt (1), fog (1), hp (factory hit points), mosaic (1 marked, 2 restored), pad (1 = this LOCK is a padlock), key (1),
 * spin (1 on a turntable's top-left cell), balloon (1); per row: belt (+1 right, -1 left, 0 none); facEvery / facT (rock
 * timer); counters mosGot (cells restored), balGot (balloons popped).
 */
(function (root) {
  'use strict';
  const N = 8, STONE = 7, WALL = 8, FACTORY = 9, LOCK = 10;
  const CLOCK_BONUS = 2;      // moves won by hitting a clock in time
  const FACTORY_HP = 2;

  // order = unlock order; `hint` = the one short label of the first level (1-3 words), es / en
  const LIST = [
    { id: 'ice', at: 25, icon: 'ice', es: 'Hielo', en: 'Ice', hint: ['Rompe el hielo', 'Break the ice'] },
    { id: 'bomb', at: 50, icon: 'timebomb', es: 'Bomba', en: 'Bomb', hint: ['Bórrala a tiempo', 'Defuse in time'] },
    { id: 'wall', at: 75, icon: 'wall', es: 'Muro', en: 'Wall', hint: ['Muro fijo', 'Fixed wall'] },
    { id: 'clock', at: 100, icon: 'hourglass', es: 'Cuenta atrás', en: 'Countdown', hint: ['+2 movimientos', '+2 moves'] },
    { id: 'vine', at: 125, icon: 'vine', es: 'Enredadera', en: 'Vine', hint: ['Crece si esperas', 'Grows each move'] },
    { id: 'bolt', at: 150, icon: 'bolt', es: 'Rayo', en: 'Lightning', hint: ['Limpia en cruz', 'Clears a cross'] },
    { id: 'factory', at: 175, icon: 'factory', es: 'Fábrica de rocas', en: 'Rock factory', hint: ['Suelta rocas', 'Drops rocks'] },
    { id: 'chain', at: 200, icon: 'chains', es: 'Cadenas', en: 'Chains', hint: ['Rompe la cadena', 'Break the chain'] },
    { id: 'fog', at: 225, icon: 'fog', es: 'Niebla', en: 'Fog', hint: ['Oculta casillas', 'Hides squares'] },
    { id: 'belt', at: 250, icon: 'belt', es: 'Cinta', en: 'Conveyor', hint: ['Mueve la fila', 'Moves the row'] },
    // 0.14.0 (stream M): goal = this mechanic's own goal type when the level holds it (mosaic / balloons)
    // (QA Q2: named Teselas / Tiles for players, the world mosaics and the Gran Mosaico already use "Mosaico"; id unchanged)
    { id: 'mosaic', at: 300, icon: 'mosaic', es: 'Teselas', en: 'Tesserae', hint: ['Restaura teselas', 'Restore tesserae'], goal: 'mosaic' },
    { id: 'padlock', at: 325, icon: 'padlock', es: 'Candado', en: 'Padlock', hint: ['Busca la llave', 'Find the key'] },
    { id: 'spin', at: 350, icon: 'spin', es: 'Giratorio', en: 'Turntable', hint: ['Gira cada turno', 'Turns every move'] },
    { id: 'balloon', at: 375, icon: 'balloon', es: 'Globo', en: 'Balloon', hint: ['Revienta los globos', 'Pop the balloons'], goal: 'balloons' }
  ];
  const BY = {};
  LIST.forEach(function (m, k) { m.k = k; BY[m.id] = m; });
  // per-cell state arrays and which mechanic owns them
  const CELL = ['ice', 'vine', 'bomb', 'clock', 'bolt', 'fog', 'hp', 'mosaic', 'pad', 'key', 'spin', 'balloon'];
  // tile overlays (at most one per tile; they ride on the tile: conveyors, turntables). key / balloon: 0.14.0
  const OVER = ['ice', 'vine', 'bomb', 'clock', 'bolt', 'key', 'balloon'];

  function zeros(n) { const a = []; for (let i = 0; i < n; i++) { a.push(0); } return a; }
  // a level def's `mech` -> fresh game state (deep copy; missing arrays stay absent)
  function create(mech) {
    if (!mech) return null;
    const s = { facEvery: mech.facEvery || 0, facT: 0, boom: -1 };
    CELL.forEach(function (k) { if (mech[k]) s[k] = mech[k].slice(); });
    if (mech.belt) s.belt = mech.belt.slice();
    if (s.mosaic) s.mosGot = 0;     // 0.14.0: cells restored ('mosaic' goal)
    if (s.balloon) s.balGot = 0;    // 0.14.0: balloons popped ('balloons' goal)
    return s;
  }
  // 0.14.0: the four cells of the turntable whose top-left cell is i, in clockwise order (TL, TR, BR, BL)
  function spinCells(i) { return [i, i + 1, i + N + 1, i + N]; }
  // the marked (not yet restored) mosaic cells / balloons left
  function count(a, v) { return a ? a.filter(function (x) { return x === v; }).length : 0; }
  // does the cell count as full for a line? (the chained cell does not; it also takes no piece)
  function fills(v) { return v !== -1 && v !== LOCK; }
  // the overlay kind on a tile, or ''
  function overlay(mx, i) {
    if (!mx) return '';
    for (let k = 0; k < OVER.length; k++) if (mx[OVER[k]] && mx[OVER[k]][i]) return OVER[k];
    return '';
  }
  // which mechanics a level def uses (ids, in unlock order)
  function used(def) {
    const out = {}, b = def.board, m = def.mech || {};
    for (let i = 0; i < b.length; i++) {
      if (b[i] === WALL) out.wall = 1; else if (b[i] === FACTORY) out.factory = 1;
      else if (b[i] === LOCK) { if (m.pad && m.pad[i]) out.padlock = 1; else out.chain = 1; }
    }
    ['ice', 'vine', 'bomb', 'clock', 'bolt', 'fog', 'mosaic', 'spin', 'balloon'].forEach(function (k) { if (m[k] && m[k].some(Boolean)) out[k] = 1; });
    if (m.belt && m.belt.some(Boolean)) out.belt = 1;
    return LIST.filter(function (x) { return out[x.id]; }).map(function (x) { return x.id; });
  }

  // 0.16.2 (bugs #59/#60): the lines a move PLAYS = the placement's (pre: { rows, cols }, from linesAfter) + the ones a conveyor /
  // turntable / balloon completed after it (res.extraLines; the 'cascade' event holds their rows / cols). The core keeps
  // res.lines = the placement's own (combo, quests, verifiers), the board's effects read this. belt = 1 when some came from the cascade
  function fxLines(res, pre) {
    const rows = [...((pre && pre.rows) || [])], cols = [...((pre && pre.cols) || [])];
    const n = Math.trunc(+(res && res.lines) || 0); let more = 0;
    ((res && res.events) || []).forEach(function (e) {
      if (!e || e.type !== 'cascade') return;
      more += Math.trunc(+e.lines || 0);
      (e.rows || []).forEach(function (x) { if (!rows.includes(x)) rows.push(x); });
      (e.cols || []).forEach(function (x) { if (!cols.includes(x)) cols.push(x); });
    });
    more = Math.max(more, Math.trunc(+(res && res.extraLines) || 0));
    return { lines: n + more, rows: rows, cols: cols, belt: more ? 1 : 0 };
  }

  // ---------- 1.3.0 GOALUX: display data only (coord/v130/GOALUX.md) ----------
  // The board's mechanic colours (ui.js MC) and the three silhouettes the gamekit icon set lacks (game-icons.net, CC BY 3.0,
  // gamekit/CREDITS.md: Mosaico = delapouite/stone-path, key = lorc/key, Globo = lorc/balloons; ui.js MXI holds the same paths)
  const COL = { ice: '#cdeefa', iceEdge: '#6fb8dd', vine: '#4c9f4f', bomb: '#343a46', fuse: '#e0533d', clock: '#f0b429', clockBg: '#3b6fb5',
    bolt: '#ffd23f', wall: '#a39484', factory: '#8a94a3', chain: '#6e7480', fog: '#f4f6f8', mosaic: '#e0a82e', pad: '#b07a2a', key: '#f5c542',
    balloon: '#ec4f5e', spin: '#5d6f8c' };
  const PATHS = {
    mosaic: 'M158.8 18c-8.4 20.13-22.8 56.15-36.1 95.9l28.9.9c4.9-26.18 15.9-51.18 27.5-77.02L186 18zm46.3 0-8.3 23.72 46.7 10.36 66.6-7.47c9.6-10.68 9.3-19.68 11.7-26.61zm-14.3 40.83c-13.5 17.65-17.5 36.95-19.7 56.57l42.2 1.3 21.1-.3c-1-15.8-1.1-31.5 4.8-46.79zm111.5 4.78-44.9 5.03c-5.2 15.82-6.1 31.66-4.8 47.46l31.1-.4c11.2-16.81 15.2-35.36 18.6-52.09zM117 131.7c-11.3 6.8-11.5 18.9-9.4 32.1 31.9 11.8 56.8 14 89.2 17.4-.1-15.6-1.6-31.3 3.7-46.9zm161.4 2.1c-19.7 2.3-39.4 4.1-59.8.8l-3.9 48.8c28.8-.5 42.3 5.4 52.4 7.4 1.7-17.9 5.8-37.5 11.3-57zm-175.2 47.4c-11.75 28.4-14.76 56.3-8.94 83.1l41.54-25.2 11.1-46.2zm61.7 13.8-11.7 48.4 79.3 35.4 51.7 1.8c-8.9-25-17.2-47.6-17.8-71.8-33.8-7.8-67.7-14.4-101.5-13.8zm-24.6 62.3-44.34 27c2 18.4 5.14 38.1 9.14 57.9l106.4-53.1zm101.1 39.8 10.2 66.1c24.5 3.8 42.7-3.9 63.3-7.1l1.1-12c-8.6-15-16.7-30.2-23.7-45.3zm-25.8 9.5-89 44.9 59.2 19.1c18.7 4.7 35.9.8 47.9-5.4-1.4-20.1-3.8-42.8-18.1-58.6zm-105.7 58.5c-14.64 3.8 9.1 92.3 23 88.7l62.3-20.2-20-47.4zm221.9 5.4c.7 21.3.2 42-5.4 59.8 9.9 6.5 49 14.2 57.6 16.5-5.7-28-27.8-52.4-52.2-76.3zm-18.5 3.8c-38.3 7.1-76.2 15.1-117.9 13.3l17 40.4 46.3-15.1c12.9 6.6 34.9 10.2 49.9 14.1 5.2-17.6 5.1-35.1 4.7-52.7zm-61.6 59.8c-36.2 16.2-74 28.7-113.7 37.1-11.5 7.9-1.5 20.6 7.1 22.8h148.6zm23.9 2.9 40.1 57h104.9c-5.2-6.4-11.5-14.2-19.1-24z',
    key: 'm356.5 16.375-174.906 255.22 1.53 1.06 31.97 22.314 175.062-255.5L356.5 16.374zm90.063 62.22c-20.16 29.418-44.122 23.1-68.25 8.905l-48.688 72.875c21.278 16.55 36.46 35.645 18.594 61.72l42.967 29.468 28.907-42.157-14.72-9.156a21.36 21.36 0 0 1-10.78 2.906c-11.85 0-21.47-9.62-21.47-21.47 0-11.847 9.62-21.436 21.47-21.436s21.437 9.59 21.437 21.438c0 .195-.025.4-.03.593l15.906 9.907 17.938-26.218-37.688-23.5 11.03-17.72 14.94 9.313 10.093-16.188 24.25 15.094 17.092-24.94-43-29.436zM141.22 268.624c-.31.01-.628.023-.94.063a14.12 14.12 0 0 0-2.53.562c-3.51 1.11-7.4 4.066-10.125 7.938-2.724 3.87-4.16 8.487-4 12.125.16 3.637 1.257 6.338 5.25 9.125l76.594 53.468c3.283 2.293 5.727 2.35 9.124 1.156 3.396-1.192 7.323-4.26 10.125-8.218 2.8-3.96 4.352-8.66 4.31-12.188-.04-3.53-.89-5.787-4.374-8.22L148.03 270.97c-2.546-1.78-4.657-2.42-6.81-2.345zM84.28 312.78c-24.354.41-45.504 9.52-57.655 27.25-16.95 24.737-11.868 59.753 9.625 90.283a41.776 41.776 0 0 0-2.875 15.187c0 23.243 19.07 42.313 42.313 42.313a41.922 41.922 0 0 0 23.406-7.125c43.208 18.488 88.07 12.714 108.28-16.782 18.695-27.28 10.884-66.912-16.374-99.312l-63.094-44.03c-14.016-5.107-28.07-7.7-41.25-7.783-.792-.004-1.59-.012-2.375 0zm-8.593 109.126c13.143 0 23.594 10.45 23.594 23.594 0 13.143-10.45 23.625-23.593 23.625-13.142 0-23.624-10.482-23.624-23.625s10.482-23.594 23.624-23.594z',
    balloon: 'M153.03 23.656c-7.817.13-15.85 1.054-24 2.875C28.356 49.033 26.89 199.884 165.563 248.595l-24.875 26.125 50.032 23.592 1.78-43.562c29.715 12.604 48.848 25.695 60.563 39 14.296 16.238 18.538 32.814 18.25 52.75-.043 2.955-.21 5.976-.47 9.063-41.823-7.816-76.908 9.98-93.156 36.343-9.494 15.405-12.62 34.01-6.5 51.188 6.12 17.177 21.345 32.088 45.344 40.937L223 466.5c-20.147-7.43-30.196-18.396-34.22-29.688-4.02-11.29-2.144-23.753 4.845-35.093 12.075-19.593 39.196-34.915 74.75-27.72-5.81 33.572-18.25 73.787-19.03 120.844h18.686c.84-42.738 12.676-80.404 18.626-115.375 41.503 15.78 78.795 8.483 102.906-11.626 17.17-14.32 27.544-35.056 28.532-57.28l17.844 30.936 26.375-35.563-40.22-14c93.154-102.85 24.31-230.453-69.906-205.25-95.71 25.604-114.367 160.712 46.97 213.657 2.425 20.61-5.843 40.045-21.563 53.156-18.773 15.656-48.37 22.47-85.063 8.25-1.106-.43-2.21-.826-3.31-1.22.438-4.627.714-9.23.78-13.78.333-23.017-5.476-45.547-22.906-65.344-14.603-16.585-36.784-31.238-69.375-44.78 104.097-113.053 43.227-214.435-44.69-212.97z'
  };
  // GOAL pictograms: ONE picture per goal type, the same on the level card, the goal band, the HUD pill and the result (ui.js
  // goalIcon asks goalPic first). lines / gems keep their full-colour sprites (#i-lines, #i-gem); the others are the board's
  // own silhouette in its board colour with a dark rim and a soft drop, so no goal is a flat one-colour glyph next to a 3D gem.
  // type -> [icon key (gamekit icon set, or PATHS), fill, rim]
  const GOAL_PIC = { ice: ['ice', COL.ice, '#2f7fb0'], score: ['target', '#ff7a59', '#8a2a12'], mosaic: ['mosaic', '#f3c04a', '#7a4b00'],
    balloons: ['balloon', COL.balloon, '#7a1626'], boss: ['skull', '#f6f1e7', '#4a3624'] };
  // -> html of goal type t's pictogram ('' = keep the sprite: lines, gems, an unknown type). pathOf(key) -> path data (the
  // game passes the gamekit icon set; PATHS has the three it lacks). Pure, no ids (a page holds many copies)
  function goalPic(t, pathOf) {
    const g = Object.prototype.hasOwnProperty.call(GOAL_PIC, t) ? GOAL_PIC[t] : null;
    if (!g) return '';
    const d = PATHS[g[0]] || (typeof pathOf === 'function' ? pathOf(g[0]) : '');
    if (!d || !/^[\d\s.,a-zA-Z-]+$/.test(d)) return '';
    return '<svg viewBox="-24 -24 560 560" class="tz-gp" data-gp="' + t + '" aria-hidden="true">' +
      '<path d="' + d + '" fill="#000" opacity=".25" transform="translate(0 26)"/>' +
      '<path d="' + d + '" fill="' + g[1] + '" stroke="' + g[2] + '" stroke-width="30" stroke-linejoin="round" paint-order="stroke"/></svg>';
  }

  // MINI-DEMOS (gamekit onboard-ui playDemo): a mechanic's first level, a first goal type, a booster's first use or long
  // press show a 2-3 s animation on a small board with at most 3 words (the mechanic's `hint`). A scene = frames on a 3 x 5
  // board; a frame = { b: [3 rows of 5 tokens] (absent = the board stays), hand: [r, c] | 'btn', flash: [['r', 1], ['c', 2],
  // [r, c]], pop: { at: [r, c] | 'count', t }, count: { ic | use, t }, fly: [r, c] (a goal item flies to the count), belt: [rows],
  // ms }. Token: '.' empty, a digit = a tile of that colour, 'p' = the piece just dropped, '*' = a gem on its stone, or a
  // kind letter (KINDS) + an optional colour digit + an optional '#n' badge (a fuse, a timer).
  const KINDS = {
    I: { k: 'ice', ic: 'ice' }, B: { k: 'bomb', ic: 'timebomb' }, W: { k: 'wall', ic: 'wall', solid: 1 }, C: { k: 'clock', ic: 'hourglass' },
    V: { k: 'vine', ic: 'vine' }, Z: { k: 'bolt', ic: 'bolt' }, F: { k: 'factory', ic: 'factory', solid: 1 }, f: { k: 'factory cracked', ic: 'factory', solid: 1 },
    R: { k: 'rock', solid: 1 }, L: { k: 'chain', ic: 'chains', solid: 1 }, G: { k: 'fog', ic: 'fog' }, M: { k: 'mosaic' }, m: { k: 'mosaic done', solid: 1 },
    P: { k: 'pad', ic: 'padlock', solid: 1 }, K: { k: 'key', path: 'key' }, S: { k: 'spin' }, A: { k: 'balloon', path: 'balloon' }
  };
  function R3(a, b, c) { return [a, b, c]; }
  const FULL = R3('1 3 2 4 1', '2 4 1 3 5', '5 1 3 2 4');
  const DEMO = {
    ice: [{ b: R3('3 . 1 4 .', '1 4 I2 . 5', '. 2 . 3 1') }, { b: R3('3 . 1 4 .', '1 4 I2 p 5', '. 2 . 3 1'), hand: [1, 3] },
      { flash: [['r', 1]] }, { b: R3('3 . 1 4 .', '. . 2 . .', '. 2 . 3 1') }],
    bomb: [{ b: R3('2 . 5 . 1', '3 B1#3 . 4 2', '. 1 . 2 .') }, { b: R3('2 . 5 . 1', '3 B1#2 p 4 2', '. 1 . 2 .'), hand: [1, 2] },
      { flash: [['r', 1]] }, { b: R3('2 . 5 . 1', '. . . . .', '. 1 . 2 .') }],
    wall: [{ b: R3('1 . 3 . 2', '4 W . 1 3', '. 2 . 5 .') }, { b: R3('1 . 3 . 2', '4 W p 1 3', '. 2 . 5 .'), hand: [1, 2] },
      { flash: [['r', 1]] }, { b: R3('1 . 3 . 2', '. W . . .', '. 2 . 5 .') }],
    clock: [{ b: R3('. 1 . 2 4', '2 3 C5#4 . 1', '4 . 3 . .'), count: { ic: 'steps', t: '5' } },
      { b: R3('. 1 . 2 4', '2 3 C5#3 p 1', '4 . 3 . .'), hand: [1, 3] }, { flash: [['r', 1]] },
      { b: R3('. 1 . 2 4', '. . . . .', '4 . 3 . .'), pop: { at: [1, 2], t: '+2' }, count: { ic: 'steps', t: '7' } }],
    vine: [{ b: R3('1 . 2 . .', '3 V4 . 5 2', '1 2 . 4 .') }, { b: R3('1 . 2 . .', '3 V4 . 5 2', '1 V2 . 4 .'), ms: 600 },
      { b: R3('1 . 2 . .', '3 V4 p 5 2', '1 V2 . 4 .'), hand: [1, 2] }, { flash: [['r', 1]] },
      { b: R3('1 . 2 . .', '. 4 . . .', '1 V2 . 4 .') }],
    bolt: [{ b: R3('1 . 4 2 .', '3 5 . Z2 1', '. 4 . 1 .') }, { b: R3('1 . 4 2 .', '3 5 p Z2 1', '. 4 . 1 .'), hand: [1, 2] },
      { flash: [['r', 1], ['c', 3]] }, { b: R3('1 . 4 . .', '. . . . .', '. 4 . . .') }],
    factory: [{ b: R3('. 1 . . 3', '2 F . 4 1', '. 3 . 2 .') }, { b: R3('. 1 R . 3', '2 F . 4 1', '. 3 . 2 .'), ms: 600 },
      { b: R3('. 1 R . 3', '2 F p 4 1', '. 3 . 2 .'), hand: [1, 2] }, { flash: [['r', 1]] },
      { b: R3('. 1 R . 3', '. f . . .', '. 3 . 2 .') }],
    chain: [{ b: R3('3 L . 2 .', '1 4 . 5 2', '. . 3 . 1') }, { b: R3('3 L . 2 .', '1 4 p 5 2', '. . 3 . 1'), hand: [1, 2] },
      { flash: [['r', 1], [0, 1]] }, { b: R3('3 . . 2 .', '. . . . .', '. . 3 . 1') }],
    fog: [{ b: R3('G2 G . 1 .', 'G 3 . 4 .', '. 1 . 2 3') }, { b: R3('G2 G . 1 .', 'p 3 . 4 .', '. 1 . 2 3'), hand: [1, 0] },
      { b: R3('G2 p . 1 .', 'p 3 . 4 .', '. 1 . 2 3'), hand: [0, 1] }, { b: R3('2 p . 1 .', 'p 3 . 4 .', '. 1 . 2 3') }],
    belt: [{ b: R3('. 2 . . 4', '1 . 3 . 5', '2 . . 1 .'), belt: [1] }, { b: R3('p 2 . . 4', '1 . 3 . 5', '2 . . 1 .'), hand: [0, 0], belt: [1] },
      { b: R3('p 2 . . 4', '5 1 . 3 .', '2 . . 1 .'), belt: [1] }, { b: R3('p 2 . . 4', '5 1 . 3 .', '2 p . 1 .'), hand: [2, 1], belt: [1] },
      { b: R3('p 2 . . 4', '. 5 1 . 3', '2 p . 1 .'), belt: [1] }],
    mosaic: [{ b: R3('. 2 . 1 .', '3 M4 . 1 2', '. . 5 . .') }, { b: R3('. 2 . 1 .', '3 M4 p 1 2', '. . 5 . .'), hand: [1, 2] },
      { flash: [['r', 1]] }, { b: R3('. 2 . 1 .', '. m . . .', '. . 5 . .') }],
    padlock: [{ b: R3('P P . 1 .', '2 . K3 . 4', '. 1 . 5 .') }, { b: R3('P P . 1 .', '2 p K3 . 4', '. 1 . 5 .'), hand: [1, 1] },
      { b: R3('P P . 1 .', '2 p K3 p 4', '. 1 . 5 .'), hand: [1, 3] }, { flash: [['r', 1]] },
      { b: R3('. . . 1 .', '. . . . .', '. 1 . 5 .') }],
    spin: [{ b: R3('. S1 S2 . 3', '4 S4 S3 . .', '. . . 2 1') }, { b: R3('. S1 S2 . 3', '4 S4 S3 . .', '. p . 2 1'), hand: [2, 1] },
      { b: R3('. S4 S1 . 3', '4 S3 S2 . .', '. p . 2 1') }, { b: R3('. S3 S4 . 3', '4 S2 S1 . .', '. p . 2 1'), ms: 600 }],
    balloon: [{ b: R3('. 1 . 3 .', '2 . 4 . 1', '5 A3 . 2 .') }, { b: R3('. 1 . 3 .', '2 A3 4 . 1', '5 . p 2 .'), hand: [2, 2] },
      { b: R3('. 1 . 3 .', '2 A3 4 p 1', '5 . p 2 .'), hand: [1, 3] }, { flash: [['r', 1]] },
      { b: R3('. 1 . 3 .', '. . . . .', '5 . p 2 .') }]
  };
  // the first level of a goal type (L5 gems, L7 points): the counter on the demo reads as the HUD pill does (have / target)
  // 1.9.0 I5: say = the whole sentence, [es, en, pt], for the first level that asks for it (onboard-ui: it stays until it can be read)
  const GOAL_DEMO = {
    gems: { hint: ['Libera los diamantes', 'Free the gems'], say: ['Completa la línea de cada diamante para sacarlo', 'Fill the line each gem is in to free it', 'Complete a linha de cada diamante para tirá-lo'], max: 12, f: [{ b: R3('. 1 . 2 .', '3 * . 4 2', '. 5 . * 1'), count: { use: 'i-gem', t: '0/2' } },
      { b: R3('. 1 . 2 .', '3 * p 4 2', '. 5 . * 1'), hand: [1, 2] }, { flash: [['r', 1]] },
      { b: R3('. 1 . 2 .', '. . . . .', '. 5 . * 1'), fly: [1, 1], count: { use: 'i-gem', t: '1/2' } }] },
    score: { hint: ['Suma puntos', 'Score points'], say: ['Cada línea que completas da puntos', 'Every line you fill gives you points', 'Cada linha que você completa dá pontos'], max: 12, f: [{ b: R3('. 1 . 2 .', '3 4 . 4 2', '. 5 . 3 1'), count: { ic: 'target', t: '0/60' } },
      { b: R3('. 1 . 2 .', '3 4 p 4 2', '. 5 . 3 1'), hand: [1, 2] }, { flash: [['r', 1]] },
      { b: R3('. 1 . 2 .', '. . . . .', '. 5 . 3 1'), pop: { at: [1, 2], t: '+10' }, count: { ic: 'target', t: '10/60' } }] }
  };
  // boosters: tap the booster (the round button under the little board), then the board where it aims
  const BOOST_DEMO = {
    bomb: [{ b: FULL }, { hand: 'btn' }, { hand: [1, 2] }, { flash: [[0, 1], [0, 2], [0, 3], [1, 1], [1, 2], [1, 3], [2, 1], [2, 2], [2, 3]] },
      { b: R3('1 . . . 1', '2 . . . 5', '5 . . . 4') }],
    blast: [{ b: FULL }, { hand: 'btn' }, { hand: [1, 2] }, { flash: [['r', 1], ['c', 2]] }, { b: R3('1 3 . 4 1', '. . . . .', '5 1 . 2 4') }],
    colour: [{ b: R3('1 3 2 3 1', '3 4 1 2 3', '5 3 2 1 4') }, { hand: 'btn' }, { hand: [0, 1] }, { flash: [[0, 1], [0, 3], [1, 0], [1, 4], [2, 1]] },
      { b: R3('1 . 2 . 1', '. 4 1 2 .', '5 . 2 1 4') }],
    rotate: [{ b: R3('. 2 . . .', '. 2 . . .', '. 2 2 . .') }, { hand: 'btn' }, { b: R3('. . . . .', '. 2 2 2 .', '. 2 . . .') }, { ms: 700 }],
    shuffle: [{ b: R3('1 . . 5 5', '1 . . . .', '1 1 . . .') }, { hand: 'btn' }, { b: R3('. . . . .', '. . . . .', '. . . . .'), ms: 380 },
      { b: R3('. 4 4 . 3', '. 4 4 . 3', '. . . . 3') }],
    undo: [{ b: R3('1 . 2 . 3', '. 4 . . .', '5 . 3 . 1') }, { b: R3('1 . 2 p 3', '. 4 . p .', '5 . 3 p 1'), hand: [1, 3] }, { hand: 'btn' },
      { b: R3('1 . 2 . 3', '. 4 . . .', '5 . 3 . 1') }],
    moves: [{ b: R3('1 . 2 . 3', '. 4 . 1 .', '5 . 3 . 1'), count: { ic: 'steps', t: '2' } }, { hand: 'btn' },
      { pop: { at: 'count', t: '+3' }, count: { ic: 'steps', t: '5' } }, { ms: 700 }]
  };
  // -> { id: { f, hint?: [es, en], say?: [es, en, pt], ic?, bst?, max?, kinds, paths, col } } for the gamekit demo registry (root.GamekitDemos):
  // 'mx-<mechanic>' (the id of ui.js mechHint's guide), 'goal-<type>', 'bst-<booster>'. Pure
  function demos() {
    const out = {}, base = { kinds: KINDS, paths: PATHS, col: COL };
    LIST.forEach(function (m) { if (DEMO[m.id]) out['mx-' + m.id] = { f: DEMO[m.id], hint: m.hint, ic: m.icon, ...base }; });
    Object.keys(GOAL_DEMO).forEach(function (t) { out['goal-' + t] = { ...GOAL_DEMO[t], ...base }; });
    Object.keys(BOOST_DEMO).forEach(function (b) { out['bst-' + b] = { f: BOOST_DEMO[b], bst: b, ...base }; });
    return out;
  }

  const Mech = { N: N, STONE: STONE, WALL: WALL, FACTORY: FACTORY, LOCK: LOCK, CLOCK_BONUS: CLOCK_BONUS, FACTORY_HP: FACTORY_HP,
    LIST: LIST, BY: BY, CELL: CELL, OVER: OVER, create: create, fills: fills, overlay: overlay, used: used, zeros: zeros,
    spinCells: spinCells, count: count, fxLines: fxLines,
    COL: COL, PATHS: PATHS, GOAL_PIC: GOAL_PIC, goalPic: goalPic, KINDS: KINDS, DEMO: DEMO, GOAL_DEMO: GOAL_DEMO, BOOST_DEMO: BOOST_DEMO, demos: demos };
  if (typeof module !== 'undefined' && module.exports) module.exports = Mech;
  else {
    root.TeseloMech = Mech;
    root.GamekitDemos = { ...root.GamekitDemos, ...demos() };   // 1.3.0 GOALUX: gamekit onboard-ui reads it lazily
  }
})(this);
