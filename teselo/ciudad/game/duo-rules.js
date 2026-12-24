/* Teselo 1.9.0 L9 F2 «two phones, one street»: the rules of a game played by two, each on an 8 x 8 of their own, with one goal and one bar of
 * moves for both. No page, no socket, no clock of its own: node test/duo-190.test.js, tools/duo-sim.js. The page of the guest and the game use
 * this same file (duo.js draws it, gamekit-api/app/duo.py only passes the plays on).
 *   TzDuoRules.make({ g, b, s, l, m }) -> G      g: number of the game in this room, b: board 0-11, s: seed, l / m: lines and moves (cfg(b, hq))
 *     G.place(side, i, r, c, w) -> res | null    i: 0-2 the tray, 3 the piece that came from the other one. res = { rows, cols, cleared: [{ i, color }],
 *                                                cells, cross: [row...] (lines that go from end to end of both), n }
 *     G.pass(side, i, w) -> { piece, n } | null  over the edge into the other's 4th place. Spends no move. Null while one is waiting there
 *     G.play(side, op) / G.fits(side, i, r, c)   op = a number of the log (code / read below)
 *     G.sides[k] = { board, tray: [p, p, p, p | null], log: [op...], lines }     G.lines, G.spent, G.left
 *     G.ended() -> '' | 'won' | 'lost'           lost: no moves left, or neither can place or pass
 *     G.can(side) -> { place, pass }             what that side can still do
 *     G.logs() -> [text, text] · TzDuoRules.load(o, a, h) -> G or null (a log that is not possible: NEVER an exception)
 *     G.half() for whoever stays alone: half the moves that were left, and four in ten of the lines (nobody sends the piece that is missing). G.whole() when the other is back
 * BOTH PHONES GET THE SAME GAME whatever the order the plays arrive in: a side depends only on its own plays and on the pieces it was sent; lines and
 * moves are sums; a line across is a pair of clears of one row less than CROSS_MS apart, counted from both logs. So nobody has to be right: the
 * two logs, one after the other or mixed, always say the same.
 * w = the room's clock in ms (the server's, the same for both); it is kept in steps of STEP ms. */
(function (root, make) {
  const D = make(typeof module === 'object' && module.exports ? require('./core.js') : root.TeseloCore);
  if (typeof module === 'object' && module.exports) module.exports = D; else root.TzDuoRules = D;
})(typeof window !== 'undefined' ? window : globalThis, function (C) {
  'use strict';
  const N = 8, V = 1, STEP = 220, CROSS_MS = 6000, CROSS_LINES = 2, ALONE = 0.4, OPS = 110, T_MAX = 32767;   // a line across: 1 + 1 + 2 = four
  const A64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

  // ================ the twelve boards ================
  // each map is one street of 16 x 8 cells: the left half is the host's, the right half the guest's. l, m: lines and moves, measured with
  // tools/duo-sim.js (loops/L9-O2.md has the table). p: the pieces of each side, null = the game's own. From the sixth on each one is dealt what
  // the other's board asks for: that is what there is to talk about
  const BOARDS = [
    { l: 10, m: 31, map: [   // the first: two kerbs with a gap each
      '................', '................', '................', '................', '................', '................', '000..0000000..00', '3333..3333..3333'] },
    { l: 12, m: 34, map: [   // a stair on each side, going up to the middle
      '................', '................', '................', '......5..5......', '.....55..55.....', '....225..522....', '00.0222..2220.00', '000.222..222.000'] },
    { l: 14, m: 40, map: [   // two arches
      '................', '................', '................', '..4444....4444..', '.44..44..44..44.', '.4....4..4....4.', '14....4114....41', '1.1111.11.1111.1'] },
    { l: 16, m: 39, map: [   // a road between two pavements
      '................', '66.6666..6666.66', '6666.66..66.6666', '................', '................', '22.2222..2222.22', '2222.22..22.2222', '................'] },
    { l: 18, m: 42, map: [   // windows
      '................', '.11..11..11..11.', '.11..11..11..11.', '................', '................', '.33..33..33..33.', '.33..33..33..33.', '0000.000000.0000'] },
    { l: 18, m: 39, map: [   // two doors and a long street. From here on, what one is dealt is what the other's board asks for
      '................', '222..222........', '222..222........', '........55555.55', '........55555.55', '..55555555555.55', '..55555555555.55', '................'],
      p: [['i3', 'i4', 'l4', 'i2'], ['o4', 'v3', 'r6', 't4']] },
    { l: 20, m: 40, map: [   // the bridge
      '................', '33.33333333333..', '33.33333333333..', '33.33333........', '33.3333311..1111', '........11..1111', '...11...........', '.111111.........'],
      p: [['o4', 'v3', 'r6', 'l4'], ['i3', 'i4', 'l4', 'i2']] },
    { l: 22, m: 39, map: [   // two towers
      '66....66........', '666..666........', '666..66666666.66', '........66666.66', '........66666.66', '0..0000000.00000', '0..0000000.00000', '0......000.00000'],
      p: [['i3', 'i4', 'i5', 'l4'], ['o4', 'r6', 'v3', 's4']] },
    { l: 23, m: 42, map: [   // the comb
      '4.44.44444..4444', '4.44.44444..4444', '4.44.444........', '4.44.4444444..44', '........4444..44', '................', '1111.111..111111', '1111.111..111111'],
      p: [['o4', 'r6', 'v3', 'l4'], ['i3', 'i4', 'i5', 'v3']] },
    { l: 24, m: 41, map: [   // a square with its fountain
      '555..555555.5555', '555..555555.5555', '5......5555.5555', '..2222......2...', '..2222......2...', '5......55555.555', '5..555555555.555', '5..555555555.555'],
      p: [['i3', 'i4', 'i5', 'l4'], ['o4', 'r6', 's4', 't4']] },
    { l: 25, m: 40, map: [   // two stairs that do not meet
      '...............3', '00.....03.....33', '0000.000333..333', '0000.000333..333', '0000.0003......3', '0000.00033333..3', '00.0000033333..3', '00.00000........'],
      p: [['o4', 'r6', 'o9', 'v3'], ['i4', 'i5', 'i3', 'l5']] },
    { l: 26, m: 42, map: [   // the whole street
      '66..66666.666666', '66..66666.666666', '........6.666666', '1111..11........', '1111..11........', '........444444.4', '4..44444444444.4', '4..44444444444.4'],
      p: [['i4', 'i5', 'i3', 'l5'], ['o4', 'r6', 'o9', 's4']] }
  ];

  // ================ small things ================
  const whole = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
  // a play in 24 bits: 9 of what (0-255 = i * 64 + r * 8 + c, 256-258 = passes i) and 15 of when
  const code = (what, w) => what * 32768 + Math.max(0, Math.min(T_MAX, Math.floor((Number(w) || 0) / STEP)));
  const read = (op) => { const what = Math.floor(op / 32768), w = (op % 32768) * STEP; return what > 255 ? { pass: true, i: what - 256, w } : { pass: false, i: what >> 6, r: (what >> 3) & 7, c: what & 7, w }; };
  const text = (log) => log.map((op) => A64[(op >> 18) & 63] + A64[(op >> 12) & 63] + A64[(op >> 6) & 63] + A64[op & 63]).join('');
  function untext(s) {
    if (typeof s !== 'string' || s.length % 4 || s.length > OPS * 4) return null;
    const out = [];
    for (let k = 0; k < s.length; k += 4) {
      let op = 0;
      for (let j = 0; j < 4; j++) { const v = A64.indexOf(s[k + j]); if (v < 0) return null; op = op * 64 + v; }
      if (Math.floor(op / 32768) > 258) return null;
      out.push(op);
    }
    return out;
  }
  const half = (map, side) => { const b = []; map.forEach((row) => { for (let c = 0; c < N; c++) { const ch = row[side * N + c]; b.push(ch >= '0' && ch <= '6' ? Number(ch) : -1); } }); return b; };
  // the goal and the moves of a board; HQ's live.duo.lines / moves (in %, 100 = as measured) make all of them longer or shorter
  function cfg(b, hq) {
    const B = BOARDS[b] || BOARDS[0], k = (v) => { const n = Number(v); return n > 0 ? Math.max(40, Math.min(200, n)) / 100 : 1; };
    return { l: Math.max(2, Math.min(60, Math.round(B.l * k(hq && hq.lines)))), m: Math.max(4, Math.min(60, Math.round(B.m * k(hq && hq.moves)))) };
  }

  // how many pairs of clears of one row, one of each side, are less than CROSS_MS apart. Never fewer after one more play
  function pairs(a, b) {
    let i = 0, j = 0, n = 0;
    while (i < a.length && j < b.length) {
      if (Math.abs(a[i] - b[j]) <= CROSS_MS) { n++; i++; j++; } else if (a[i] < b[j]) i++; else j++;
    }
    return n;
  }

  function make(o) {
    const B = BOARDS[o.b];
    if (!B || !whole(o.g, 1, 99) || !whole(o.s, 0, 4294967295) || !whole(o.l, 1, 99) || !whole(o.m, 1, 60)) return null;
    const sides = [0, 1].map((k) => {
      const pool = B.p && B.p[k] ? C.poolOf(B.p[k]) : null;
      return { board: half(B.map, k), tray: [], log: [], lines: 0, last: 0, rand: C.rng(C.hashString('duo:' + o.s + ':' + k)), pool: pool && pool.list, rows: Array.from({ length: N }, () => []) };
    });
    const G = { ...o, sides, lines: 0, spent: 0, cut: null };
    Object.defineProperty(G, 'left', { get: () => Math.max(0, target().m - G.spent) });
    Object.defineProperty(G, 'goal', { get: () => target().l });
    const target = () => (G.cut ? { l: G.cut.l, m: G.cut.m } : { l: o.l, m: o.m });

    function piece(S) {
      const u = S.rand(), v = S.rand();
      if (!S.pool) { const p = C.makePiece(((q) => () => q.shift())([u, v])); return { shape: p.shape, cells: p.cells, color: p.color, used: false }; }
      let tot = 0, x, s = S.pool[S.pool.length - 1][0];
      S.pool.forEach((e) => { tot += e[1]; });
      x = u * tot;
      for (const e of S.pool) { x -= e[1]; if (x < 0) { s = e[0]; break; } }
      return { shape: s, cells: C.SHAPES[s].cells, color: Math.floor(v * C.COLORS), used: false };
    }
    // as a level deals: again, three times at most, until the three fit
    function deal(S) {
      const three = () => [piece(S), piece(S), piece(S)], all = (t) => t.every((p) => C.fitsAnywhere(S.board, p.cells));
      let t = three();
      for (let k = 0; k < 3 && !all(t); k++) t = three();
      for (let k = 0; k < 12 && !t.some((p) => C.fitsAnywhere(S.board, p.cells)); k++) t = three();   // never three that have no place, if there is any that has
      S.tray = [...t, S.tray[3] || null];
    }
    sides.forEach(deal);

    const crossed = () => { let n = 0; for (let r = 0; r < N; r++) n += pairs(sides[0].rows[r], sides[1].rows[r]); return n; };
    const sum = () => { G.lines = sides[0].lines + sides[1].lines + crossed() * CROSS_LINES; };
    const step = (S, w) => { S.last = Math.max(S.last, Math.min(T_MAX, Math.floor((Number(w) || 0) / STEP))); return S.last * STEP; };
    const spare = (S) => S.tray.slice(0, 3).some((p) => !p.used);
    const over = () => G.lines >= target().l || G.spent >= target().m;

    G.fits = (k, i, r, c) => { const p = sides[k].tray[i]; return !!p && !p.used && whole(r, 0, 7) && whole(c, 0, 7) && !over() && C.canPlace(sides[k].board, p.cells, r, c); };
    function put(k, i, r, c, w) {
      const S = sides[k], p = S.tray[i], at = step(S, w), was = [0, 1, 2, 3, 4, 5, 6, 7].map((y) => pairs(sides[0].rows[y], sides[1].rows[y]));
      p.cells.forEach((q) => { S.board[(r + q[0]) * N + c + q[1]] = p.color; });
      const full = C.fullLines(S.board), gone = new Set(), cleared = [];
      full.rows.forEach((y) => { for (let x = 0; x < N; x++) gone.add(y * N + x); S.rows[y].push(at); });
      full.cols.forEach((x) => { for (let y = 0; y < N; y++) gone.add(y * N + x); });
      [...gone].sort((a, b) => a - b).forEach((q) => { cleared.push({ i: q, color: S.board[q] }); S.board[q] = -1; });
      S.lines += full.rows.length + full.cols.length;
      G.spent++;
      if (i === 3) S.tray[3] = null; else p.used = true;
      S.log.push(code(i * 64 + r * 8 + c, at));
      if (!spare(S)) deal(S);
      sum();
      return { rows: full.rows, cols: full.cols, cleared, cells: p.cells, color: p.color, cross: full.rows.filter((y) => pairs(sides[0].rows[y], sides[1].rows[y]) > was[y]), n: S.log.length - 1, w: at };
    }
    G.place = (k, i, r, c, w) => (sides[k].log.length < OPS && G.fits(k, i, r, c) ? put(k, i, r, c, w) : null);
    const passable = (k, i) => { const p = i >= 0 && i < 3 && sides[k].tray[i]; return !!p && !p.used && !sides[1 - k].tray[3]; };
    function send(k, i, w) {
      const S = sides[k], p = S.tray[i], at = step(S, w);
      sides[1 - k].tray[3] = { shape: p.shape, cells: p.cells, color: p.color, used: false };
      p.used = true;
      S.log.push(code(256 + i, at));
      if (!spare(S)) deal(S);
      return { piece: p, n: S.log.length - 1, w: at };
    }
    G.pass = (k, i, w) => (sides[k].log.length < OPS && !over() && !G.cut && passable(k, i) ? send(k, i, w) : null);
    // a play that has already been made (the other's, or a log's): it is checked by the board alone. Both may spend the last move at the same moment
    G.play = (k, op) => {
      const x = read(op), S = sides[k];
      if (S.log.length >= OPS) return null;
      if (x.pass) return passable(k, x.i) ? send(k, x.i, x.w) : null;
      const p = S.tray[x.i];
      return p && !p.used && C.canPlace(S.board, p.cells, x.r, x.c) ? put(k, x.i, x.r, x.c, x.w) : null;
    };
    G.can = (k) => ({ place: sides[k].tray.some((p) => p && !p.used && C.fitsAnywhere(sides[k].board, p.cells)), pass: !G.cut && !sides[1 - k].tray[3] });
    G.ended = () => {
      if (G.lines >= target().l) return 'won';
      if (G.spent >= target().m) return 'lost';
      const who = G.cut ? [G.cut.side] : [0, 1];
      return who.some((k) => { const x = G.can(k); return x.place || x.pass; }) ? '' : 'lost';
    };
    G.half = (side) => { if (!G.cut) G.cut = { side, l: G.lines + Math.ceil(Math.max(0, o.l - G.lines) * ALONE), m: G.spent + Math.ceil(Math.max(0, o.m - G.spent) / 2) }; };
    G.whole = () => { G.cut = null; };
    G.logs = () => sides.map((S) => text(S.log));
    // what the board's painter asks for (ask-board.js): one side of the game
    G.view = (k, say) => ({ get board() { return sides[k].board; }, get tray() { return sides[k].tray; },
      canPlace: (cells, r, c) => !over() && C.canPlace(sides[k].board, cells, r, c), place: (i, r, c) => { const res = G.place(k, i, r, c, say.now()); if (res) say.did(res, i, r, c); return res; } });
    return G;
  }

  // two logs -> the game. A side's play that needs the other's (a piece that has not been sent yet) waits for it
  function load(o, a, h) {
    const logs = [untext(a), untext(h)], G = logs[0] && logs[1] ? make(o) : null;
    if (!G) return null;
    const at = [0, 0];
    for (let moved = true; moved;) {
      moved = false;
      for (let k = 0; k < 2; k++) while (at[k] < logs[k].length && G.play(k, logs[k][at[k]])) { at[k]++; moved = true; }
    }
    return at[0] === logs[0].length && at[1] === logs[1].length && text(logs[0]) === G.logs()[0] && text(logs[1]) === G.logs()[1] ? G : null;
  }

  return { V, N, STEP, CROSS_MS, OPS, BOARDS, make, load, cfg, code, read, text, untext, pairs, half };
});
