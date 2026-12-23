// Teselo «Ciudad» duel (S4; 1.8.0: by turns, coord/v180/TURNS.md): a real block, two robot arms, the rules of the day on top.
// Each round the rival places one piece and then the player one; no clock. Whoever completes a row or column banks all its
// squares, the other side's too, and it empties. Speed gives nothing: every number below is about where a piece goes.
// API (coord/v140/API.md, M.duel): start(k, opp), leave(), G (the live state, read-only for others), fits, options, value,
// cloud, auto(on), active(). Events: 'duel:start' {k, opp}, 'duel:grab' {p}, 'duel:place' {p, i, j}, 'duel:end' {k, won,
// me, rv, secs, turns (my pieces), lines (rows and columns my side completed), opp, rule, cont, eased (the rival's pieces placed while it was easing, see easing)} (twice when a lost duel is won after the rewarded continue), 'duel:done' {k, won}.
// opp = {kind: 'grey' | 'robot', nick, color, w, pace, lvl, boss, ftue, chips}. Grey is nobody's: the machine, and says so.
// Learning lives in robot.js (M.robot.learn / choose / tempo); this file only calls it. Hot loops allocate nothing.
(function () {
  'use strict';
  const M = window.M;
  if (!M) { return; }
  const T = M.T, TAU = Math.PI * 2, NB = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  // random numbers: Math.random, or during the seeded parts of the boss of the day one of its streams (same board, same
  // gold / ice / wind, same piece shapes for everybody that day)
  let RAND = Math.random;
  const rnd = (n) => Math.floor(RAND() * n);
  function stream(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function seeded(s, fn) {
    if (!G || !G.rs) { return fn(); }
    const o = RAND;
    RAND = G.rs[s];
    try { return fn(); } finally { RAND = o; }
  }
  // the game's own board (mundo.css tokens, look.js tiles): cream cells on teal-blue streets, my pieces in the mint /
  // blue / teal pastels, the rival in its owner's colour, gold coins, white words outlined in ink
  const PC = ['#5fd0b3', '#86a8d8', '#59c3e2'], ME_TAKE = '#e5b567', ME_GROW = '#2a9d84', ME_ARM = '#f5a01a', ME_TXT = '#c9f5e8', ME_BAR = '#5fd0b3';
  const INK = '#24211d', INK_T = '#33302b', MUTE = '#5f5748', PANEL = '#fffaf0', RIM = '#d3c09a', GOLD_D = '#c87d0e', RED = '#e0533d', TEAL_D = '#17695a';
  const GREY = '#a39e90', EMPTY = '#e8dcc4', BASE = '#2a5566', CHIP = '#6a4a33', CREAM = '#fffaf0', GOLD = '#ffd257', ICE = '#bfe3f2', HOT = '#ff8a5c', BOSS = '#7b6a48', STOP = '#5a5f5c', STONE = '#cbbd9f', STONE_D = '#8f8068';
  const FONT = '"GK Fredoka",ui-rounded,"SF Pro Rounded",Nunito,"Segoe UI",Roboto,sans-serif';
  const F14 = '600 14px ' + FONT, F16 = '600 16px ' + FONT, F18 = '600 18px ' + FONT, F22 = '600 22px ' + FONT, F30 = '600 30px ' + FONT, F56 = '600 56px ' + FONT;
  const BOMB = [[0, 0], [1, 0], [0, 1], [1, 1]];
  const ROUNDS = 10, ROUNDS_FIRST = 6, ROUNDS_TAG = 7, GOLDEN_ROUNDS = 2, FLY_MS = 480, WIN_MS = 1000, LOSS_MS = 650;
  // the director: sv.duel.d3 is how well the rivals of this player play, 0 to 3 (strength() says what a number means). It goes
  // up after a win and down after a loss, the loss further, so it settles where the player wins dirTarget() of his duels.
  // d2, the pace of the 60 s duels until 1.7.0, is not carried over: speed says nothing about how somebody thinks
  const sv = M.sv, DMAX = 2.9;
  if (!sv.duel) { sv.duel = {}; }
  const SD = sv.duel;
  function levelOf(v) {
    if (Number.isFinite(v) && v >= 0) { return v; }
    SD.best = {};   // the first time by turns: the best marks of the 60 s duels are out of reach, and the rules are explained again
    SD.seen = {};
    return SD.win > 25 ? 0.6 : 0.15;
  }
  SD.d3 = levelOf(SD.d3);
  SD.win = SD.win || 0;
  SD.lose = SD.lose || 0;
  const GW = [0.5, 0.5, 0.1, 0.9, 0.1, 0.1];

  // the parent's sound cues (ui.js cue(name, a, b) -> gamekit sfx.js): pick place snap nope ice clear tick heartbeat win
  // fail boom whoosh zap powerup. M.sfx(name) drops a and b, and tick(seconds) / clear(lines, combo) want them
  function sfx(n, a, b) {
    const B = M.B;
    if (!B || !B.sfx) { return; }
    try { B.sfx(n, a, b); } catch (e) { M.report('sfx', e); }
  }
  // a short buzz through the game's haptics (its own mute and quality rules); ms or a pattern [on, off, on ...]
  function buzz(p) {
    const B = M.B;
    if (!B || !B.haptic) { return; }
    try { B.haptic(p); } catch (e) { M.report('haptic', e); }
  }
  const BUZZ_LINE = [14, 40, 22], BUZZ_WIN = [18, 45, 18, 45, 26, 70, 60];
  const DK = {}, LT = {};
  const dk = (c) => DK[c] || (DK[c] = M.shade(c, 0.62));
  const lt = (c) => LT[c] || (LT[c] = M.shade(c, 1.25));

  // the safe areas (a notch, the gesture bar), read once per duel from a probe styled in mundo.css (S4 fence)
  let SAT = 0, SAB = 0;
  function safeAreas() {
    let p = document.getElementById('du-probe');
    if (!p) {
      p = document.createElement('div');
      p.id = 'du-probe';
      p.className = 'du-probe';
      document.body.appendChild(p);
    }
    try {
      const cs = getComputedStyle(p);
      SAT = Number.parseFloat(cs.paddingTop) || 0;
      SAB = Number.parseFloat(cs.paddingBottom) || 0;
    } catch (e) {   // an old WebView without env(): no insets
      M.report('safeAreas', e);
      SAT = 0;
      SAB = 0;
    }
  }

  // the phone asks for less motion: pieces and lines without the weight
  const CALM = (() => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches === true; } catch (e) { return false; } })();   // an old WebView: motion on
  let G = null, drag = null;
  const has = (g) => !!G && G.on.includes(g);

  // ---------------- the board ----------------
  const at = (i, j) => (i < 0 || j < 0 || i >= G.nx || j >= G.ny ? -1 : G.id[j * G.nx + i]);
  function cloudAt(i, j) {
    const c = G.cl;
    return !!c && i >= c.i && i < c.i + c.w && j >= c.j && j < c.j + c.h;
  }
  const value = (z) => (G.gold[z] ? 3 : 1) * (G.x2[z] ? 2 : 1);
  function mk(c, col, bomb) {
    let w = 0, h = 0;
    for (const q of c) {
      w = Math.max(w, q[0] + 1);
      h = Math.max(h, q[1] + 1);
    }
    return { c, col, bomb: !!bomb, w, h };
  }
  function norm(c) {
    let a = 1e9, b = 1e9;
    for (const p of c) {
      a = Math.min(a, p[0]);
      b = Math.min(b, p[1]);
    }
    return c.map((p) => [p[0] - a, p[1] - b]);
  }
  const rivalCol = () => (G.opp && G.opp.color) || GREY;
  function freeCount() {
    let nf = 0;
    for (let z = 0; z < G.n; z++) {
      if (!G.s[z]) { G.tmp[nf++] = z; }
    }
    return nf;
  }
  // a connected shape grown square by square from a free square (so it fits somewhere today)
  function grow(st, n, any) {
    const p = [[st[0], st[1]]];
    while (p.length < n) {
      const f = [];
      for (const q of p) {
        for (const d of NB) {
          const x = q[0] + d[0], y = q[1] + d[1], z = at(x, y);
          if (z >= 0 && (any || !G.s[z]) && !p.some((u) => u[0] === x && u[1] === y)) { f.push([x, y]); }
        }
      }
      if (!f.length) { break; }
      p.push(f[rnd(f.length)]);
    }
    return p;
  }
  function dealRaw(who) {
    G.dealt[who]++;
    if (has('bomb') && G.dealt[who] % 5 === 0) { return mk(BOMB, who === 1 ? '#f0ead8' : '#111', true); }
    const nf = freeCount();
    if (!nf) { return null; }
    const any = !!G.rs, st = G.cells[any ? rnd(G.n) : G.tmp[rnd(nf)]], len = G.sizes[(G.dealt[who] - 1) % G.sizes.length];   // seeded: the shape never depends on the board
    return mk(norm(grow(st, len, any)), who === 1 ? PC[rnd(PC.length)] : rivalCol());
  }
  const deal = (who) => seeded(who, () => dealRaw(who));
  // both sides get pieces of the same sizes in the same order: nobody wins because of bigger pieces
  function drawSizes() {
    const R = G.R;
    for (let k = 0; k < 40; k++) { G.sizes.push(R.min + rnd(R.max - R.min + 1)); }
  }
  // p, or another one when it goes nowhere; at worst a single square, null when not even that goes
  function fitted(p, who) {
    let q = p;
    for (let t = 0; t < 12 && !(q && anyFit(q, who)); t++) { q = deal(who); }
    if (q && anyFit(q, who)) { return q; }
    q = mk([[0, 0]], who === 1 ? PC[0] : rivalCol());
    return anyFit(q, who) ? q : null;
  }
  // can piece p go with its corner at (i, j) for side who? A scratch record, nothing allocated
  const FIT = { st: 0, n: 0, steal: false };
  function fitCell(p, x, y, who) {
    const z = at(x, y);
    if (z < 0) { return p.bomb; }   // a bomb may hang off the block
    if (cloudAt(x, y)) { return false; }
    FIT.n++;
    const s = G.s[z];
    if (p.bomb) {
      if (s === 3 - who) { FIT.st++; }
      return true;
    }
    if (s === who) { return false; }
    if (s) {
      FIT.st++;
      return FIT.steal && FIT.st <= 1;   // gene steal: one rival square may be covered
    }
    return true;
  }
  function fits(p, i, j, who) {
    if (!G || !p) { return false; }
    FIT.st = 0;
    FIT.n = 0;
    FIT.steal = has('steal') || (who === 2 && G.rsteal > 0);   // the owner robot's «steal» chip: once a duel
    for (const c of p.c) {
      if (!fitCell(p, c[0] + i, c[1] + j, who)) { return false; }
    }
    return !p.bomb || (FIT.n > 0 && FIT.st > 0);
  }
  function anyFit(p, who) {
    const s = p.bomb ? -1 : 0;
    for (let j = s; j < G.ny; j++) {
      for (let i = s; i < G.nx; i++) {
        if (fits(p, i, j, who)) { return true; }
      }
    }
    return false;
  }
  function addSpots(p, who, o) {
    const s = p.bomb ? -1 : 0;
    for (let j = s; j < G.ny; j++) {
      for (let i = s; i < G.nx; i++) {
        if (fits(p, i, j, who)) { o.push({ p, i, j, who }); }
      }
    }
  }
  function shuffle(o) {
    for (let k = o.length - 1; k > 0; k--) {
      const z = rnd(k + 1), t = o[k];
      o[k] = o[z];
      o[z] = t;
    }
  }
  function options(hand, who, max) {
    const o = [];
    if (!G) { return o; }
    for (const p of hand) {
      if (p) { addSpots(p, who, o); }
    }
    shuffle(o);
    if (max && o.length > max) { o.length = max; }
    return o;
  }

  // ---------------- grey: a fixed scorer (no learning: grey is the same machine for everybody) ----------------
  const SC = { own: 0, en: 0, ed: 0, go: 0, ct: 0, ice: 0, take: 0 };
  function scoreCell(x, y, who) {
    const z = at(x, y);
    if (z < 0) { return; }
    SC.go += G.gold[z];
    SC.ice += G.ice[z];
    if (G.s[z] === 3 - who) { SC.take++; }
    SC.ct += 1 - Math.hypot((x + 0.5) / G.nx - 0.5, (y + 0.5) / G.ny - 0.5) * 1.4;
    for (const d of NB) {
      const r = at(x + d[0], y + d[1]);
      if (r < 0) { SC.ed++; } else if (G.s[r] === who) { SC.own++; } else if (G.s[r]) { SC.en++; }
    }
  }
  function greyScore(q, who, w) {
    SC.own = 0; SC.en = 0; SC.ed = 0; SC.go = 0; SC.ct = 0; SC.ice = 0; SC.take = 0;
    for (const c of q.p.c) { scoreCell(c[0] + q.i, c[1] + q.j, who); }
    const n = q.p.c.length;
    return w[0] * SC.own / n + w[1] * SC.en / n + w[2] * SC.ed / n + w[3] * SC.go + w[4] * SC.ct / n + w[5] * n / 5 +
      SC.take * 0.8 - SC.ice * 0.35 + 1.2 * closes(q, who) + Math.random() * 0.05;
  }
  // how many lines this placement would close: the piece goes in, the lines are counted, it comes out again
  function pieceIn(q, who) {
    let m = 0;
    for (const c of q.p.c) {
      const z = at(c[0] + q.i, c[1] + q.j);
      if (z >= 0 && !G.ice[z]) {
        G.xs[m] = z;
        G.ys[m] = G.s[z];
        G.s[z] = who;
        m++;
      }
    }
    return m;
  }
  function closes(q, who, mark) {
    if (q.p.bomb) { return 0; }
    const m = pieceIn(q, who);
    let n = 0;
    for (const c of q.p.c) { n += markLine(c[0] + q.i, c[1] + q.j, !!mark); }
    for (const c of q.p.c) { unmark(c[0] + q.i, c[1] + q.j); }
    for (let k = 0; k < m; k++) { G.s[G.xs[k]] = G.ys[k]; }
    return n;
  }
  function greyPick(o, who, w) {
    let b = null, v = -1e9;
    for (const q of o) {
      const s = greyScore(q, who, w);
      if (s > v) { v = s; b = q; }
    }
    return b;
  }
  // ---------------- a thought move (coord/v180/TURNS.md): what a placement wins now, less what it leaves for the answer ----------------
  // the squares of a move go in (a bomb takes the other side's out); -> [square, what it held, ...] for undo
  function placed(q, who) {
    const u = [];
    for (const c of q.p.c) {
      const z = at(c[0] + q.i, c[1] + q.j);
      if (z < 0) { continue; }
      if (q.p.bomb) {
        if (G.s[z] === 3 - who) { u.push(z, G.s[z]); G.s[z] = 0; }
      } else if (G.s[z] || !G.ice[z]) { u.push(z, G.s[z]); G.s[z] = who; }   // ice only cracks: the square stays empty
    }
    return u;
  }
  function undo(u) { for (let k = u.length - 2; k >= 0; k -= 2) { G.s[u[k]] = u[k + 1]; } }
  // the full rows and columns through those squares: how many, and their squares
  function fullBy(u) {
    const f = { n: 0, L: [] }, rows = [], cols = [];
    for (let k = 0; k < u.length; k += 2) {
      const c = G.cells[u[k]];
      if (!rows.includes(c[1])) { rows.push(c[1]); addFull(f, 0, c[1]); }
      if (!cols.includes(c[0])) { cols.push(c[0]); addFull(f, 1, c[0]); }
    }
    return f;
  }
  function addFull(f, ax, n) {
    if (!(ax ? colFull(n) : rowFull(n))) { return; }
    f.n++;
    for (let k = 0; k < (ax ? G.ny : G.nx); k++) {
      const z = ax ? at(n, k) : at(k, n);
      if (z >= 0 && !f.L.includes(z)) { f.L.push(z); }
    }
  }
  // how many points nearer (or further ahead) this move brings who, at once
  function swing(q, who) {
    const u = placed(q, who), k2 = dbl(who) ? 2 : 1;
    let v = 0;
    for (let k = 0; k < u.length; k += 2) {
      if (!q.p.bomb) { v += (G.gold[u[k]] ? 3 : 1) * k2; }
      if (u[k + 1] === 3 - who) { v += value(u[k]); }
    }
    if (!q.p.bomb) { v += lineSwing(fullBy(u), who); }
    undo(u);
    return v;
  }
  // a completed line: 2 points each, the other side's squares change hands (they lose them, I gain them)
  function lineSwing(f, who) {
    const once = has('lines') ? 1 : 0;
    let v = 2 * f.n;
    for (const z of f.L) { v += (G.s[z] === 3 - who ? 2 + once : once) * value(z); }
    return v;
  }
  function spotsOf(hand, who) {
    const o = [];
    for (const p of hand) { if (p) { addSpots(p, who, o); } }
    return o;
  }
  function bestSwing(hand, who) {
    let v = 0;
    for (const q of spotsOf(hand, who)) { v = Math.max(v, swing(q, who)); }
    return v;
  }
  // the best move of a hand against the pieces the other side holds
  const LOOK_N = 5, ANSWER = 0.8;
  function think(hand, who, other) {
    const o = spotsOf(hand, who);
    for (const q of o) { q.v = swing(q, who) + Math.random() * 0.1; }
    o.sort((a, b) => b.v - a.v);
    let best = null, bv = -1e9;
    for (const q of o.slice(0, LOOK_N)) {
      const u = placed(q, who), gone = [];
      if (!q.p.bomb) { for (const z of fullBy(u).L) { gone.push(z, G.s[z]); } }
      for (let k = 0; k < gone.length; k += 2) { G.s[gone[k]] = 0; }
      const v = q.v - ANSWER * bestSwing(other, 3 - who);
      undo(gone);
      undo(u);
      if (v > bv) { bv = v; best = q; }
    }
    return best;
  }
  // a player's robot plays with its weights, rule weights, level and chips (robot.js: the opp object as is); without
  // robot.js it falls back to grey's scorer
  function robotPick(o, opp) {
    if (M.robot && M.robot.choose) {
      try {
        const q = M.robot.choose(G, o, opp);
        if (q) { return q; }
      } catch (e) { M.report('robot.choose', e); }
    }
    return greyPick(o, 2, GW);
  }

  // ---------------- score: banked points (cleared lines, bonuses) + the squares on the board ----------------
  function score() {
    let a = G.bank[1], b = G.bank[2], e = 0;
    for (let z = 0; z < G.n; z++) {
      const v = value(z);
      if (G.s[z] === 1) { a += v; } else if (G.s[z] === 2) { b += v; } else { e++; }
    }
    if (a !== G.a) { G.ta = String(a); }
    if (b !== G.b) { G.tb = String(b); }
    G.a = a;
    G.b = b;
    G.e = e;
    if (a !== b) { leadCue(a > b ? 1 : 2); }
  }
  // the lead changes hands: a word over the block, at most one every 6 s, not in the first two rounds
  function leadCue(who) {
    const was = G.lead, now = performance.now();
    G.lead = who;
    if (!was || was === who || G.over || G.round < 2 || now - G.leadAt < 6000) { return; }
    G.leadAt = now;
    if (who === 1) { float(T('¡Vas por delante!', 'You take the lead!', 'Você está na frente!'), M.W / 2, G.Z.y + 6, ME_TXT, true); } else { float(T('El rival va ganando', 'The rival is ahead', 'O rival está na frente'), M.W / 2, G.Z.y + 6, HOT); }
  }

  // ---------------- juice: floating words and flying squares, fixed pools ----------------
  const FL = [], FY = [];
  for (let k = 0; k < 8; k++) { FL.push({ t: -1, ms: 1000, x: 0, y: 0, s: '', col: CREAM, big: false }); }
  for (let k = 0; k < 48; k++) { FY.push({ t: -1, x0: 0, y0: 0, side: 1, col: CREAM }); }
  function oldest(pool) {
    let f = pool[0];
    for (const q of pool) {
      if (q.t < f.t) { f = q; }
    }
    return f;
  }
  function float(s, x, y, col, big) {
    const f = oldest(FL), now = performance.now();
    let yy = y;   // two words at once never sit on each other: the new one goes under
    for (let t = 0; t < FL.length; t++) {
      for (const o of FL) {
        const oy = o.y - (now - o.t) * 44 / o.ms;
        if (o !== f && o.t > 0 && now - o.t < o.ms * 0.9 && Math.abs(oy - yy) < 32) { yy = oy + 34; }
      }
    }
    f.t = now;
    f.ms = Math.max(1000, 600 + 45 * s.length);   // time to read it
    f.x = x;
    f.y = yy;
    f.s = s;
    f.col = col || CREAM;
    f.big = !!big;
  }
  function flyer(z, side, t) {
    const f = oldest(FY), c = G.cells[z], Z = G.Z;
    f.t = t;
    f.x0 = Z.x + (c[0] + 0.5) * Z.w;
    f.y0 = Z.y + (c[1] + 0.5) * Z.h;
    f.side = side;
    f.col = G.col[z];
  }
  function cellXY(i, j) { const Z = G.Z; return [Z.x + (i + 0.5) * Z.w, Z.y + (j + 0.5) * Z.h]; }

  // ---------------- lines: a row / column with enough squares (short edge rows of odd blocks never count) ----------------
  function rowFull(y) {
    if (!G.rowOK[y]) { return false; }
    for (let x = 0; x < G.nx; x++) {
      const z = at(x, y);
      if (z >= 0 && !G.s[z]) { return false; }
    }
    return true;
  }
  function colFull(x) {
    if (!G.colOK[x]) { return false; }
    for (let y = 0; y < G.ny; y++) {
      const z = at(x, y);
      if (z >= 0 && !G.s[z]) { return false; }
    }
    return true;
  }
  function markRow(y) {
    for (let x = 0; x < G.nx; x++) {
      const z = at(x, y);
      if (z >= 0) { G.clr[z] = 1; }
    }
  }
  function markCol(x) {
    for (let y = 0; y < G.ny; y++) {
      const z = at(x, y);
      if (z >= 0) { G.clr[z] = 1; }
    }
  }
  // a closed line is swept from the square that closed it to both ends, never slower than SWEEP_MS however long it is.
  // Only drawing: its points are banked and its squares are free the moment the piece is let go
  const SWEEP = 2, SWEEP_MS = 260, SW = [];
  let swT = 0, swWho = 1;
  for (let k = 0; k < 8; k++) { SW.push({ t: -1e9, ax: 0, at: 0, from: 0, lo: 0, hi: 0, step: 1, who: 1 }); }
  function addSweep(ax, line, from) {
    const s = oldest(SW), len = ax ? G.ny : G.nx;
    let lo = len, hi = 0;
    for (let k = 0; k < len; k++) {
      if ((ax ? at(line, k) : at(k, line)) >= 0) { lo = Math.min(lo, k); hi = k; }
    }
    s.t = swT; s.ax = ax; s.at = line; s.from = from; s.lo = lo; s.hi = hi; s.who = swWho;
    s.step = Math.min(38, SWEEP_MS / Math.max(1, from - lo, hi - from));
  }
  // when the sweep that is starting now passes over square z
  function sweptAt(z) {
    const c = G.cells[z];
    let t = 1e15;
    if (CALM) { return swT; }   // no bar to follow: the whole line goes together
    for (const s of SW) {
      if (s.t === swT && c[1 - s.ax] === s.at) { t = Math.min(t, s.t + Math.abs(c[s.ax] - s.from) * s.step); }
    }
    return t < 1e15 ? t : swT;
  }
  function lineFound(ax, line, from, mark) {
    if (mark) { if (ax) { markCol(line); } else { markRow(line); } }
    if (mark === SWEEP) { addSweep(ax, line, from); }
    return 1;
  }
  // the row and the column through (x, y), each looked at once per placement (G.rt / G.ct); mark = flag their squares,
  // SWEEP = and draw the sweep too
  function markLine(x, y, mark) {
    let n = 0;
    if (y >= 0 && y < G.ny && !G.rt[y]) {
      G.rt[y] = 1;
      if (rowFull(y)) { n += lineFound(0, y, x, mark); }
    }
    if (x >= 0 && x < G.nx && !G.ct[x]) {
      G.ct[x] = 1;
      if (colFull(x)) { n += lineFound(1, x, y, mark); }
    }
    return n;
  }
  function unmark(x, y) {
    if (y >= 0 && y < G.ny) { G.rt[y] = 0; }
    if (x >= 0 && x < G.nx) { G.ct[x] = 0; }
  }
  // a square counts double in the golden end, and mine while double points last (G.fever = pieces left)
  const dbl = (who) => (G.golden || (who === 1 && G.fever > 0) ? 1 : 0);
  function take(z, who, now, col) {
    if (G.s[z] === who) { return; }
    G.s[z] = who;
    G.col[z] = col;
    G.pop[z] = now;
    G.fall[z] = 0;
    G.wt[z] = 0;
    G.x2[z] = dbl(who);
  }
  // every flagged square banks its points for the side that completed the line, whoever placed it, and empties (gene lines: twice)
  const WAVE_MS = 260;
  function bankMarked(who) {
    const k2 = has('lines') ? 2 : 1;
    for (let z = 0; z < G.n; z++) {
      if (!G.clr[z]) { continue; }
      G.clr[z] = 0;
      G.wv[z] = sweptAt(z);
      G.wc[z] = G.col[z];
      if (G.s[z]) {
        G.bank[who] += value(z) * k2;
        flyer(z, who, G.wv[z]);
      }
      G.s[z] = 0;
      G.x2[z] = 0;
    }
  }
  // full lines through the m squares in G.xs / G.ys: they bank and clear; -> how many lines
  function clearLines(m, who, now) {
    let lines = 0;
    swT = now + LIFT.ms;   // the sweep starts when the piece touches the block
    swWho = who;
    for (let k = 0; k < m; k++) { lines += markLine(G.xs[k], G.ys[k], SWEEP); }
    for (let k = 0; k < m; k++) { unmark(G.xs[k], G.ys[k]); }
    if (lines) { bankMarked(who); }
    return lines;
  }

  // a rule just did something: its picture under the clock swells for a moment, so the eye learns which picture does what
  const FIRE = {}, FIRE_MS = 500;
  function fire(id, now) { if (has(id)) { FIRE[id] = now; } }
  function swell(id, now) {
    const u = (now - (FIRE[id] || -1e9)) / FIRE_MS;
    return u >= 0 && u < 1 ? 1 + 0.55 * Math.sin(u * Math.PI) : 1;
  }
  // the first times it happens in a duel, a word on the board too
  function ruleWord(id, text, xy, who) {
    if (has(id) && (G.said[id] || 0) < 2) {
      G.said[id] = (G.said[id] || 0) + 1;
      float(text, xy[0], xy[1] + 18, who === 1 ? GOLD : lt(rivalCol()));
    }
  }
  // ---------------- weight: a piece drops the last bit from the hand, squashes on its lower edge and the tiles around it
  // give a little; more for a bigger piece. Drawing only: the squares, the points and the next move are already there ----
  const DROP_MS = 80, SQUASH_MS = 240, NUDGE_MS = 280, LIFT = { ms: 0, x: 0, y: 0 }, HITS = [];
  for (let k = 0; k < 4; k++) { HITS.push({ t: -1e9, x: 0, y: 0, by: 0, w: 1, a: 0 }); }
  function weigh(z, p, i, j) {
    G.fall[z] = LIFT.ms;
    G.ox[z] = LIFT.x;
    G.oy[z] = LIFT.y;
    G.mx[z] = i + p.w / 2;
    G.by[z] = j + p.h;
    G.wt[z] = 0.14 + 0.04 * p.c.length;
  }
  function hit(p, i, j, now) {
    const h = oldest(HITS);
    h.t = now + LIFT.ms;
    h.x = i + p.w / 2;
    h.y = j + p.h / 2;
    h.by = j + p.h;
    h.w = p.w;
    h.a = 0.06 + 0.03 * p.c.length;
  }
  // the hand let go here: how far the piece is from its place, on the screen
  function liftFrom(x, y, p, i, j) {
    const Z = G.Z, P = G.press;
    LIFT.ms = CALM ? 0 : DROP_MS;
    LIFT.x = x - Z.x - (i + p.w / 2) * Z.w;
    LIFT.y = y - Z.y - (j + p.h / 2) * Z.h;
    P.t = performance.now();
    P.x = x - LIFT.x;
    P.y = y - LIFT.y;
  }
  // ---------------- a placement ----------------
  const PUT = { took: 0, gold: 0, cracked: 0, cleared: 0, stole: 0, m: 0, tower: 0, i: 0, j: 0 };
  function placeCell(p, x, y, who, now) {
    const z = at(x, y);
    if (z < 0) { return; }
    if (p.bomb) {
      if (G.s[z] === 3 - who) { G.s[z] = 0; G.x2[z] = 0; G.pop[z] = now; PUT.cleared++; }
      return;
    }
    if (G.ice[z] && !G.s[z]) {   // ice (and a tower): the first piece only cracks it
      G.tw[z] = G.ice[z] === TOWER ? 1 : 0;
      G.ice[z] = 0;
      G.crk[z] = now + LIFT.ms;   // it breaks when the piece touches it; until then the tile is still on its way down
      G.brk[z] = G.crk[z];
      G.pop[z] = now;
      G.wc[z] = p.col;
      weigh(z, p, PUT.i, PUT.j);
      PUT.cracked++;
      PUT.tower += G.tw[z];
      return;
    }
    if (G.s[z] === 3 - who) { PUT.stole++; }
    PUT.gold += G.gold[z];
    G.s[z] = who;
    G.col[z] = p.col;
    G.pop[z] = now;
    weigh(z, p, PUT.i, PUT.j);
    G.x2[z] = dbl(who);
    G.xs[PUT.m] = x;
    G.ys[PUT.m] = y;
    PUT.m++;
  }
  function surrounded(z, who) {
    const q = G.cells[z];
    let own = 0;
    for (const d of NB) {
      const r = at(q[0] + d[0], q[1] + d[1]);
      if (r >= 0) {
        if (G.s[r] !== who) { return false; }
        own++;
      }
    }
    return own > 1;
  }
  // gene surround: a rival square whose neighbours are all mine (two at least) turns mine
  function surround(who, now) {
    const tc = who === 1 ? ME_TAKE : lt(rivalCol());
    for (let z = 0; z < G.n; z++) {
      if (G.s[z] === 3 - who && surrounded(z, who)) {
        take(z, who, now + 90, tc);
        PUT.took++;
        if (PUT.m < G.xs.length) { G.xs[PUT.m] = G.cells[z][0]; G.ys[PUT.m] = G.cells[z][1]; PUT.m++; }
      }
    }
  }
  function lineWord(lines, cb, bonus) {
    if (cb >= 2) { return T('Combo ×', 'Combo ×') + cb + '  +' + bonus; }
    if (lines > 1) { return T('¡Doble línea! +', 'Double line! +') + bonus; }
    return T('¡Línea! +', 'Line! +') + bonus;
  }
  // the closer gets the whole line (won) and 2 points a line × the combo (its pieces in a row that complete one)
  function afterLines(who, lines, won, now, xy) {
    G.combo[who] = lines ? G.combo[who] + 1 : 0;
    if (!lines) { return; }
    G.ln[who] += lines;
    const cb = G.combo[who], bonus = 2 * lines * cb;
    G.bank[who] += bonus;
    float(lineWord(lines, cb, won + bonus), xy[0], xy[1] - 10, who === 1 ? GOLD : lt(rivalCol()), who === 1 && (cb >= 2 || lines > 1));   // the rival's words stay small
    sfx('clear', lines, cb);
    if (who === 1) { buzz(cb >= 2 || lines > 1 ? BUZZ_LINE : 12); }
    if (cb < 2 && lines < 2) { return; }
    if (who === 1) { fever(xy); }
    if (has('double')) {
      G.combo[who] = 0;
      doubleTurn(who, now, xy);
    }
  }
  // two pieces in a row that complete a line (or two lines with one piece): my next two pieces count double
  const FEVER_N = 2;
  function fever(xy) {
    if (G.left <= 1 && !G.tag) { return; }   // no piece left to count double
    G.fever = FEVER_N;
    G.fevers++;
    float(T('Tus 2 próximas piezas valen doble', 'Your next 2 pieces count double', 'Suas 2 próximas peças valem o dobro'), M.W / 2, xy[1] + 40, HOT, true);
    sfx('powerup');
  }
  function crackWord(who, xy) {
    const tower = PUT.tower > 0;
    sfx(tower ? 'snap' : 'ice');
    if (who !== 1) { return; }
    if (tower && !G.towSaid) {
      G.towSaid = true;
      float(T('Pon otra pieza en la torre', 'Put another piece on the tower', 'Coloque outra peça na torre'), xy[0], xy[1] + 16, STONE);
    } else if (!tower && !G.iceSaid) {
      G.iceSaid = true;
      float(T('Hielo roto', 'Ice cracked'), xy[0], xy[1] + 16, ICE);
    }
  }
  function putSounds(p, who, lines, xy) {
    if (PUT.cracked) { crackWord(who, xy); }
    if (p.bomb) {
      sfx('boom');
      if (PUT.cleared) { float('−' + PUT.cleared, xy[0], xy[1], HOT); }
    } else if (!lines) {
      sfx(who === 1 ? 'place' : 'snap', p.c.length);
      if (who === 1) { buzz(6 + 2 * p.c.length); }
    }
  }
  function ruleTold(p, who, lines, now, xy) {
    if (p.bomb) { fire('bomb', now); }
    if (PUT.gold) { fire('gold', now); }
    if (PUT.cracked > PUT.tower) { fire('ice', now); }
    if (lines) { fire('lines', now); }
    if (PUT.stole) { fire('steal', now); ruleWord('steal', T('¡Casilla robada!', 'Square stolen!', 'Casa roubada!'), xy, who); }
    if (PUT.took) { fire('surround', now); ruleWord('surround', T('¡Casillas rodeadas!', 'Squares surrounded!', 'Casas cercadas!'), xy, who); }
  }
  function put(p, i, j, who, now) {
    G.puts++;
    PUT.cracked = 0;
    PUT.tower = 0;
    PUT.cleared = 0;
    PUT.stole = 0;
    PUT.took = 0;
    PUT.gold = 0;
    PUT.m = 0;
    PUT.i = i;
    PUT.j = j;
    if (!p.bomb) { hit(p, i, j, now); }
    for (const c of p.c) { placeCell(p, c[0] + i, c[1] + j, who, now); }
    if (PUT.stole && who === 2 && !has('steal')) { G.rsteal = 0; }
    if (has('surround') && !p.bomb) { surround(who, now); }
    const was = G.bank[who], hot = who === 1 && G.fever > 0, lines = p.bomb ? 0 : clearLines(PUT.m, who, now), xy = cellXY(i + p.w / 2 - 0.5, j + p.h / 2 - 0.5);
    LIFT.ms = 0;
    LIFT.x = 0;
    LIFT.y = 0;
    ruleTold(p, who, lines, now, xy);
    if (hot) { G.fever--; }
    if (!p.bomb) { afterLines(who, lines, G.bank[who] - was, now, xy); }
    putSounds(p, who, lines, xy);
    G.dirty = true;
    score();
    if (!G.e) { finish(now); }
  }
  // gene double: two pieces in a row that complete a line -> the rival misses its next turn; the rival's: it places one more now
  function doubleTurn(who, now, xy) {
    if (who === 1 && noMoreTurns()) { return; }
    fire('double', now);
    if (who === 1) {
      G.skip++;
      float(T('¡El rival pierde un turno!', 'The rival misses a turn!', 'O rival perde um turno!'), xy[0], xy[1] + 22, GOLD, true);
    } else {
      G.togo++;
      float(T('El rival juega dos veces', 'The rival plays twice', 'O rival joga duas vezes'), xy[0], xy[1] + 22, CREAM);
    }
    sfx('zap');
  }

  // ---------------- the rival ----------------
  // how well it plays: a number from 0 to 3 -> how many pieces it holds, all in view (1, 2, 3), and in how many of its moves it
  // thinks (G.tact, 0-1); in the others it takes the best of three spots at random. Another player's robot leans on the
  // director by its level; the boss of the day is the same for everybody
  function strength() {
    const o = G.opp, L = Array.isArray(o.chips) ? o.chips.length : 0;
    if (G.ftue) { return 0; }
    if (o.jefe) { return 1.9; }
    let s = SD.d3 + ((G.R.riv || 1) - 1) * 0.5;
    if (o.kind === 'robot') { return s + (Math.max(1, Math.min(10, Number(o.lvl) || 1)) - 5) * 0.06 + 0.04 * L; }
    if (G.boss) { s += 0.35; } else if (o.kind === 'guardian') { s += 0.15; }
    return s + RUN_HARDER * G.run;   // a street run: the machine a little better each block
  }
  function arms() {
    const s = Math.max(0, Math.min(3, strength())), o = G.opp;
    let hold = 3, k = 0.9 + 0.1 * (s - 2);
    if (s < 1) { hold = 1; k = s; } else if (s < 2) { hold = 2; k = 0.5 + 0.5 * (s - 1); }
    if (o.practice) { hold = 3; k = tactOf(); }   // my own robot: as it plays for me
    G.hold2 = Math.min(4, hold + (chip(o, 'fast') ? 1 : 0));
    G.tact = Math.min(1, k + guarded(o));
  }
  // the head start alone protects little (whoever completes its line takes those squares): each floor's defence and the
  // chips «guard» and «first» also make the defender think in more of its moves, as in the night war (robot.js, city_sim.py)
  const THINKS = { wide: 0.1, guard: 0.06, first: 0.08 };
  function guarded(o) {
    if (G.ftue || o.practice) { return 0; }
    let v = 0.05 * floorSafe(G.k, o);
    for (const id of Object.keys(THINKS)) { if (chip(o, id)) { v += THINKS[id]; } }
    return v;
  }
  // in how many of its moves my robot thinks (robot.js, by its level)
  function tactOf() {
    try { return M.robot && M.robot.tact ? Math.max(0, Math.min(1, Number(M.robot.tact()) || 0)) : 0.4; } catch (e) { M.report('robot.tact', e); return 0.4; }
  }
  // how far behind the rival is, 0 (level, ahead, or less than 10 % behind) to 1 (40 % behind)
  const trail = () => Math.max(0, Math.min(1, ((G.a - G.b) / (G.a + G.b + 10) - 0.1) / 0.3));
  // the losing arm tires: a help rule. HQ city.duel.losing.slow = how much (0 = off, 0.2 = thinks up to 60 % less when far
  // behind), .chance = in how many duels. The machine's own blocks only: never a player's robot, never the boss of the day.
  // It changes how the machine chooses and nothing else, and its arm hangs lower meanwhile
  function easing(o) {
    const L = M.duel.cfg.losing || {}, slow = Math.min(1, Number(L.slow) || 0);
    if (o.kind === 'robot' || o.jefe || slow <= 0) { return 0; }
    const chance = Number.isFinite(L.chance) ? L.chance : 1;
    return Math.random() < chance ? slow : 0;
  }
  // gene mirror: every second round the rival copies the player's last piece on the other side when it fits
  function mirrorMove() {
    const m = G.round % 2 ? G.mq : null;
    G.mq = null;
    return m && fits(m.p, m.i, m.j, 2) ? m : null;
  }
  function ownMove() {
    for (let k = 0; k < G.rh.length; k++) { G.rh[k] = fitted(G.rh[k], 2); }
    const tired = G.ease * trail();
    let q = null;
    if (Math.random() < G.tact * (1 - Math.min(0.6, 3 * tired))) { q = think(G.rh, 2, G.hand); }
    if (!q) {
      const o = options(G.rh, 2, G.ftue ? 1 : 3);   // the first duel: any spot
      if (o.length) { q = G.opp.kind === 'robot' ? robotPick(o, G.opp) : greyPick(o, 2, G.gw); }
    }
    if (!q) { return null; }
    if (tired > 0) { G.eased++; }
    G.rh[G.rh.indexOf(q.p)] = deal(2);
    return q;
  }
  function rivalMove(now) {
    let q = mirrorMove();
    const mirror = !!q;
    if (!q) { q = ownMove(); }
    if (!q) { G.togo = 0; turnOf(1, now); return; }   // nothing goes anywhere: its turn passes
    let wi = q.i, wj = q.j;
    if (G.gust) {   // gene wind: the gust pushes this piece one square downwind when it fits there
      G.gust = false;
      if (fits(q.p, q.i + G.wind[0], q.j + G.wind[1], 2)) { wi = q.i + G.wind[0]; wj = q.j + G.wind[1]; }
    }
    const Z = G.Z;
    G.rmv = { q, wi, wj, mirror, t: now, d: 700, x0: G.rarm.x, y0: G.rarm.y,
      x1: Z.x + (q.i + q.p.w / 2) * Z.w, y1: Z.y + (q.j + q.p.h / 2) * Z.h, x2: Z.x + (wi + q.p.w / 2) * Z.w, y2: Z.y + (wj + q.p.h / 2) * Z.h };
  }
  function rivalLand(now) {
    const m = G.rmv, q = m.q;
    G.rmv = null;
    if (fits(q.p, m.wi, m.wj, 2)) {
      if (m.mirror) { fire('mirror', now); ruleWord('mirror', T('El rival te copia', 'The rival copies you', 'O rival copia você'), cellXY(m.wi + q.p.w / 2 - 0.5, m.wj + q.p.h / 2 - 0.5), 2); }
      put(q.p, m.wi, m.wj, 2, now);
    } else if (fits(q.p, q.i, q.j, 2)) { put(q.p, q.i, q.j, 2, now); }
    if (G.over) { return; }
    G.togo--;
    if (G.togo > 0) { G.next = now + 550; } else { turnOf(1, now); }
  }

  // ---------------- autoplay: your robot plays your hand with your weights ----------------
  function robotMe() {
    try { return (M.robot && M.robot.me && M.robot.me()) || null; } catch (e) { M.report('robot.me', e); return null; }
  }
  // it looks at the board for a moment, then flies there
  const AUTO_FLY = 480, AUTO_WAIT = 700;
  function autoTurn(now) {
    if (!G.autoAt) { G.autoAt = now + AUTO_WAIT; }
    if (now >= G.autoAt) { autoMove(now); }
  }
  // my robot's move with a hand: thought or in its own style (robot.js)
  function robotMove(hand) {
    let q = Math.random() < tactOf() ? think(hand, 1, G.rh) : null;
    if (q) { return q; }
    const o = options(hand, 1, 3);
    if (!o.length) { return null; }
    try { q = M.robot && M.robot.choose ? M.robot.choose(G, o) : null; } catch (e) { M.report('robot.choose', e); }
    return q || greyPick(o, 1, GW);
  }
  function autoMove(now) {
    const more = !!(M.robot && M.robot.owns && M.robot.owns('fast'));   // its upgrade: one piece more to choose from
    if (more) { G.more = fitted(G.more, 1); }
    const q = robotMove(more ? [...G.hand, G.more] : G.hand);
    if (!q) { return; }
    if (q.p === G.more) { G.more = G.hand[0]; G.hand[0] = q.p; }   // the chosen one comes to the tray, the first one waits
    const k = G.hand.indexOf(q.p), Z = G.Z;
    G.mv = { q, t: now, d: AUTO_FLY, x0: slotX(k), y0: slotY(), x1: Z.x + (q.i + q.p.w / 2) * Z.w, y1: Z.y + (q.j + q.p.h / 2) * Z.h };
  }
  function auto(on) {
    if (!G || G.over) { return false; }
    G.auto = on == null ? !G.auto : !!on;
    G.autoAt = 0;
    if (G.auto) { drag = null; } else { G.mv = null; }   // a piece on its way is still in the hand: it goes back
    M.kick();
    return G.auto;
  }

  // ---------------- tag team: my robot (level 3+) plays with me against another player's robot: after each of my pieces it
  // places one from its own two-piece tray (top left) for my side; the rival places two a turn, the win ×1.5 ----------------
  function robotLvl() {
    try { return M.robot && M.robot.lvl ? Number(M.robot.lvl()) || 0 : 0; } catch (e) { M.report('robot.lvl', e); return 0; }
  }
  function tagOK(o, ftue) { return !ftue && o.kind === 'robot' && !o.practice && !!(M.robot && M.robot.choose) && robotLvl() >= TAG_LVL; }
  function setTag(on) {
    G.tag = on ? { hand: [deal(1), deal(1)], mv: null, next: 0, go: false, x: 70, y: restY(), n: 0 } : null;
    SD.tag = !!on;
    if (G.who === 2) { G.togo = on ? 2 : 1; }
    setRounds(on ? ROUNDS_TAG : ROUNDS);
    setMult();
  }
  function tagMove(now) {
    const t = G.tag;
    for (let k = 0; k < t.hand.length; k++) { t.hand[k] = fitted(t.hand[k], 1); }
    const q = robotMove(t.hand);
    if (!q) { t.go = false; endRound(now); return; }
    const Z = G.Z;
    t.hand[t.hand.indexOf(q.p)] = deal(1);
    t.mv = { q, t: now, d: 460, x0: t.x, y0: t.y, x1: Z.x + (q.i + q.p.w / 2) * Z.w, y1: Z.y + (q.j + q.p.h / 2) * Z.h };
  }
  function tagTick(now) {
    const t = G.tag;
    if (!t || !t.go) { return; }
    if (t.mv && now - t.mv.t > t.mv.d) {
      const q = t.mv.q;
      t.mv = null;
      t.go = false;
      if (fits(q.p, q.i, q.j, 1)) { t.n++; put(q.p, q.i, q.j, 1, now); }
      if (!G.over) { endRound(now); }
      return;
    }
    if (!t.mv && now > t.next) { tagMove(now); }
  }
  // the toggle, bottom left, until the first piece lands; my robot's choice is remembered (sv.duel.tag)
  function tagRect() { return { x: 12, y: restY() + 22, w: 132, h: 38 }; }   // where its tray will rest (top left)
  const tagOpen = () => G.tagOK && !G.puts && !G.over;
  function inTag(e) {
    if (!tagOpen()) { return false; }
    const r = tagRect();
    return e.clientX >= r.x && e.clientX <= r.x + r.w && e.clientY >= r.y && e.clientY <= r.y + r.h;
  }

  // ---------------- the hand ----------------
  function busy(p) { return (drag && drag.p === p) || (G.mv && G.mv.q.p === p) || (G.pend && G.pend.d.p === p); }
  function refill() {
    if (!G || G.over) { return; }
    for (let k = 0; k < G.R.hand; k++) {
      const p = G.hand[k];
      if (!p || !busy(p)) { G.hand[k] = fitted(p, 1); }
    }
  }
  const slotX = (k) => M.W * (k + 0.5) / G.R.hand;
  // the first duel's words go under the tray, clear of its tallest piece and of the hand; where a navigation bar leaves no
  // room for that, the tray sits a little higher
  const hintY = () => Math.min(M.H * 0.93, M.H - SAB - 16);
  const slotY = () => (G && G.ftue ? Math.min(M.H * 0.815, hintY() - 15 - Math.max(M.H * TRAY_H / 2, 42)) : Math.min(M.H * 0.815, M.H - SAB - 60 - M.H * TRAY_H / 2));   // on a short screen the pieces stay above the row of helpers
  const TRAY_H = 0.15;   // the tallest a tray piece is drawn, of the screen
  const trayScale = (p, Z) => Math.min(0.7, M.W / G.R.hand * 0.8 / (p.w * Z.w), M.H * TRAY_H / (p.h * Z.h));
  // FTUE: where the hand shows the drag (the best spot for one piece of the tray)
  function hintFor() {
    const o = options(G.hand, 1, 60), q = o.length ? greyPick(o, 1, GW) : null;
    G.hint = q ? { q, k: G.hand.indexOf(q.p) } : null;
  }

  // ---------------- start ----------------
  // world -> screen into out (core's Pin allocates nothing; P is the fallback)
  function proj(x, y, out) {
    if (M.Pin) { return M.Pin(x, y, 0, out); }
    const p = M.P(x, y, 0);
    out[0] = p[0];
    out[1] = p[1];
    return out;
  }
  const PA = [0, 0], PB = [0, 0];
  function geo() {
    const k = G.k, a = proj(k.x0, k.y0, PA), b = proj(k.x1, k.y1, PB), Z = G.Z;
    Z.x = a[0];
    Z.y = a[1];
    Z.w = (b[0] - a[0]) / G.nx;
    Z.h = (b[1] - a[1]) / G.ny;
    return Z;
  }
  function genesOf(k, R, ftue, boss, jefe) {
    if (ftue) { return []; }
    const known = M.rules && M.rules.GENES;
    const on = R.on.filter((g) => !known || known[g]);
    for (let n = 0; n < (jefe ? 2 : 1) && boss && M.rules && M.rules.extra; n++) {
      const x = M.rules.extra(Math.trunc(k.i || 0) + n * 5, k.lm ? [...on, 'gold'] : on);   // a landmark's own squares are the gold already
      if (x) { on.push(x); }
    }
    return on;
  }
  function grid(k) {
    const nx = k.nx, ny = k.ny, id = new Int16Array(nx * ny).fill(-1), rowN = new Uint8Array(ny), colN = new Uint8Array(nx);
    k.cells.forEach((c, i) => { id[c[1] * nx + c[0]] = i; rowN[c[1]]++; colN[c[0]]++; });
    const rowOK = rowN.map((v) => (v >= Math.max(3, Math.ceil(nx / 2)) ? 1 : 0)), colOK = colN.map((v) => (v >= Math.max(3, Math.ceil(ny / 2)) ? 1 : 0));
    return { nx, ny, id, rowOK, colOK };
  }
  function state(k, opp, on, R, ftue, boss) {
    const n = k.cells.length, gr = grid(k);
    return {
      k, opp, n, cells: k.cells, on, ftue, boss, ...gr,
      R: { min: ftue ? 2 : R.min, max: ftue ? 4 : R.max, hand: ftue ? 3 : R.hand, riv: R.riv || 1 },
      rule: { ...R, on: [...on] },
      s: new Uint8Array(n), col: new Array(n).fill(EMPTY), pop: new Float64Array(n), crk: new Float64Array(n), brk: new Float64Array(n), fall: new Float32Array(n), ox: new Float32Array(n), oy: new Float32Array(n), mx: new Float32Array(n), by: new Float32Array(n), wt: new Float32Array(n), late: new Int16Array(n),
      press: { t: -1e9, x: 0, y: 0 }, ease: 0, eased: 0, tire: 0, said: {}, ln: [0, 0, 0],
      gold: new Uint8Array(n), ice: new Uint8Array(n), tw: new Uint8Array(n), mods: [], towSaid: false,
      fever: 0, fevers: 0, lead: 0, leadAt: -1e9, ko: false, hold: 0, introTo: 1e12, shown: false, wv: new Float64Array(n).fill(-1e9), wc: new Array(n).fill(EMPTY), cardAt: 0, cardMs: 0, tell: [], help: '', helpTo: 0, paid2: 0, ahead: false, gd: 1e9, gs: '', fresh: 0, back: null, ot: false, stars: 0, starNew: false, puts: 0, tagOK: false, used: {}, adBoost: false, run: 0, mult: 1, multS: '', runS: '', bonusParts: [], autoAt: 0, autoN: 0, tag: null, street: 0, x2: new Uint8Array(n), tmp: new Int16Array(n), clr: new Uint8Array(n),
      rt: new Uint8Array(gr.ny), ct: new Uint8Array(gr.nx), xs: new Int16Array(n + 8), ys: new Int16Array(n + 8),
      bank: [0, 0, 0], a: 0, b: 0, e: n, ta: '0', tb: '0', ua: 0.5, pa: 0, pb: 0,
      dealt: [0, 0, 0], combo: [0, 0, 0], hand: [], mq: null,
      time: 60, el: 0, sizes: [], total: 0, left: 0, round: 0, who: 0, togo: 0, skip: 0, solo: false, turnAt: 0, endAt: 0, pend: null, more: null, headN: 0, rh: [], hold2: 1, tact: 0, dir0: 0, thV: 0, thKey: -1, thN: 0, thr: new Uint8Array(gr.ny), thc: new Uint8Array(gr.nx), over: false, ready: false, res: null, sent: false, cont: 0, placed: 0, secs: 0,
      next: 0, last: 0, golden: false, gap: null,
      auto: false, mv: null, rmv: null, dirty: true, hint: null, iceSaid: false, leftS: '',
      arm: { x: M.W * 0.1, y: M.H * 0.7 }, rarm: { x: M.W * 0.86, y: M.H * 0.15 }, Z: { x: 0, y: 0, w: 1, h: 1 }, al: 1,
      fp: null, fpKey: Number.NaN, t0: performance.now(), wind: null, gust: false, gustT: -1e9, cl: null,
      gw: opp.w && opp.w.length >= 6 && opp.kind !== 'robot' ? opp.w : GW, rname: '', rnameW: 0, rface: null, mface: null, chip: false, chipS: '',
      has: (g) => on.includes(g), at: (i, j) => at(i, j), options: (hand, who, max) => options(hand, who, max),
    };
  }
  function seedGenes() {
    const n = G.n;
    if (has('gold')) { for (let i = 0, m = Math.max(3, Math.trunc(n / 14)); i < m; i++) { G.gold[rnd(n)] = 1; } }
    if (has('ice')) {
      for (let i = 0, m = Math.max(2, Math.trunc(n / 9)); i < m; i++) {
        const z = rnd(n);
        if (!G.gold[z]) { G.ice[z] = 1; }
      }
    }
    if (has('wind')) { G.wind = NB[rnd(4)]; }
    if (has('fog')) {
      const w = Math.max(2, Math.round(G.nx / 3)), h = 2, i = rnd(Math.max(1, G.nx - w + 1)), j = rnd(Math.max(1, G.ny - h + 1));
      G.cl = { i, j, w, h, dx: rnd(2) ? 1 : -1, dy: 1, pi: i, pj: j, mt: 0, n: 0 };
    }
  }
  // ---- the real city on the board (no new rules): a landmark's floor plan is gold, the tallest buildings need two
  // pieces (the ice rule, drawn as stone), an old town's tight buildings deal small pieces, one big building large ones ----
  const TOWER = 2;   // G.ice of a tower square (1 = the ice gene)
  const GRAIN_OLD = 0.4, GRAIN_BIG = 0.12, TOWER_M = 24;
  function inPoly(p, x, y) {
    let c = false;
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
      const a = p[i], b = p[j];
      if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) { c = !c; }
    }
    return c;
  }
  function polyArea(p) {
    let s = 0;
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) { s += (p[j][0] + p[i][0]) * (p[j][1] - p[i][1]); }
    return Math.abs(s / 2);
  }
  function buildingAt(k, x, y) {
    const B = M.C.B;
    let best = k.b[0], bd = 1e18;
    for (const b of k.b) {
      if (inPoly(B[b].p, x, y)) { return b; }
      const m = B[b].m || B[b].p[0], d = (m[0] - x) * (m[0] - x) + (m[1] - y) * (m[1] - y);
      if (d < bd) { bd = d; best = b; }
    }
    return best;
  }
  // the building standing on each square (kept on the block: core gives modules a copy of the city to write on)
  function cellBuildings(k) {
    if (!k.duB) {
      const cx = (k.x1 - k.x0) / k.nx, cy = (k.y1 - k.y0) / k.ny;
      k.duB = k.cells.map((c) => buildingAt(k, k.x0 + (c[0] + 0.5) * cx, k.y0 + (c[1] + 0.5) * cy));
    }
    return k.duB;
  }
  // a tower is taller than 24 m and than 85 % of the city's playable buildings (heights the data only guessed sit at 16 m)
  function towerHeight() {
    const C = M.C;
    if (!C.duTH) {
      const hs = [];
      for (const k of M.play) { for (const b of k.b) { hs.push(Number(C.B[b].h) || 0); } }
      hs.sort((a, b) => a - b);
      C.duTH = Math.max(TOWER_M, hs.length ? hs[Math.trunc(hs.length * 0.85)] + 0.01 : 1e9);
    }
    return C.duTH;
  }
  function landmarkOf(k) {
    if (Number.isInteger(k.lb) && k.b.includes(k.lb)) { return k.lb; }
    let best = -1, ba = -1;
    for (const b of k.b) {
      const a = polyArea(M.C.B[b].p);
      if (a > ba) { ba = a; best = b; }
    }
    return best;
  }
  function markLandmark(cb) {
    const lb = landmarkOf(G.k);
    let n = 0;
    for (let z = 0; z < G.n && n < G.n / 3; z++) {
      if (cb[z] === lb) { G.gold[z] = 1; G.ice[z] = 0; n++; }
    }
    return n;
  }
  function markTowers(cb) {
    const B = M.C.B, th = towerHeight(), cap = Math.max(2, Math.trunc(G.n / 5));
    let n = 0;
    for (let z = 0; z < G.n && n < cap; z++) {
      if (!G.gold[z] && (Number(B[cb[z]].h) || 0) >= th) { G.ice[z] = TOWER; n++; }
    }
    return n;
  }
  function grain(k) {
    const R = G.R, bpc = k.b.length / Math.max(1, G.n);
    if (bpc >= GRAIN_OLD) {
      R.min = Math.max(1, R.min - 1);
      R.max = Math.max(R.min + 1, R.max - 1);
      return 'old';
    }
    if (bpc <= GRAIN_BIG) {
      R.max = Math.min(6, R.max + 1);
      R.min = Math.min(R.max - 1, R.min + 1);
      return 'big';
    }
    return '';
  }
  function cityMods() {
    const k = G.k, out = G.mods;
    if (G.ftue || !M.C || !Array.isArray(k.b) || !k.b.length) { return; }
    let cb = null;
    try { cb = cellBuildings(k); } catch (e) { M.report('duel.city', e); return; }
    if (k.lm && markLandmark(cb) && !has('gold')) { out.push('lm'); }   // with the gold rule on, one ×3 picture says it
    if (markTowers(cb)) { out.push('tall'); }
    const gr = grain(k);
    if (gr) { out.push(gr); }
  }
  const MODS = {
    turns: [T('Por turnos', 'Turn by turn', 'Por turnos'), T('Primero pone el rival, luego tú. Sin prisa', 'The rival places first, then you. No hurry', 'Primeiro o rival, depois você. Sem pressa')],
    close: [T('Completa filas y columnas', 'Complete rows and columns', 'Complete filas e colunas'), T('Quien la completa gana todas sus casillas', 'Whoever completes one wins all its squares', 'Quem completa ganha todas as casas')],
    lm: [T('Monumento', 'Landmark'), T('Sus casillas valen ×3', 'Its squares are worth ×3')],
    tall: [T('Torres', 'Towers'), T('Cada torre necesita dos piezas', 'Each tower needs two pieces', 'Cada torre precisa de duas peças')],
    old: [T('Casco antiguo', 'Old town'), T('Piezas pequeñas', 'Small pieces')],
    big: [T('Un gran edificio', 'One big building'), T('Piezas grandes', 'Big pieces')],
  };
  const chip = (opp, id) => opp.kind === 'robot' && Array.isArray(opp.chips) && opp.chips.includes(id);
  // a defended block starts with squares of its owner already placed: its floors (S2 sends opp.def, S3's table 0-3) × 1.3,
  // two more with the owner robot's «guard» chip and two with «first», as city_sim.py
  function floorDef(k, opp) {
    const m = M.meta;
    if (opp.kind === 'robot' || opp.kind === 'guardian') {   // S2's server map: the owner's floors (a guardian's too)
      if (opp.def !== undefined && opp.def !== null && Number.isFinite(Number(opp.def))) { return Number(opp.def); }
      return m && m.defenceOf ? m.defenceOf(opp.floors) : 0;
    }
    return m && m.defence ? m.defence(k) : 0;
  }
  function floorSafe(k, opp) {
    try { return Math.max(0, Math.min(6, Number(floorDef(k, opp)) || 0)); } catch (e) { M.report('meta.defence', e); return 0; }
  }
  function defence(k, opp) {
    return Math.min(8, Math.ceil(1.3 * floorSafe(k, opp)) + (chip(opp, 'guard') ? 2 : 0) + (chip(opp, 'first') ? 2 : 0));
  }
  const toMiddle = (z) => Math.hypot(G.cells[z][0] + 0.5 - G.nx / 2, G.cells[z][1] + 0.5 - G.ny / 2);
  function canStart(z, who, mine) {
    const c = G.cells[z];
    if (G.s[z] || G.ice[z] || (mine.length && !mine.some((m) => Math.abs(G.cells[m][0] - c[0]) + Math.abs(G.cells[m][1] - c[1]) === 1))) { return false; }
    G.s[z] = who;
    const ok = !rowFull(c[1]) && !colFull(c[0]);
    G.s[z] = 0;
    return ok;
  }
  // n squares for a side before the first round: together, from the middle out, never on ice, never completing a line
  function headStart(who, n) {
    const mine = [];
    while (mine.length < n) {
      let best = -1;
      for (let z = 0; z < G.n; z++) {
        if ((best < 0 || toMiddle(z) < toMiddle(best)) && canStart(z, who, mine)) { best = z; }
      }
      if (best < 0) { break; }
      G.s[best] = who;
      G.col[best] = who === 1 ? ME_GROW : rivalCol();
      mine.push(best);
    }
    return mine.length;
  }
  // ---- faces (art/robots/<name>.webp): a player's robot shows its face (robot.js M.robot.face), a landmark the boss
  // face; grey has none, it is the machine. Loaded once, drawn only when ready (never waited on) ----
  const FACES = {};
  function faceImg(path) {
    if (!path) { return null; }
    if (!FACES[path]) {
      FACES[path] = new Image();
      FACES[path].decoding = 'async';
      FACES[path].src = path;
    }
    const im = FACES[path];
    return im.complete && im.naturalWidth > 0 ? im : null;
  }
  function facePath(f) {
    if (!f || typeof f !== 'string') { return null; }
    return f.includes('/') ? f : 'art/robots/' + f + '.webp';
  }
  function robotFace(opp) {
    try { return M.robot && M.robot.face ? facePath(M.robot.face(opp)) : null; } catch (e) { M.report('robot.face', e); return null; }
  }
  function faceSrc(opp, boss) {
    if (boss) { return 'art/robots/boss.webp'; }
    if (opp.kind !== 'robot') { return null; }
    return robotFace(opp) || facePath(opp.face) || 'art/robots/calm.webp';
  }
  function myFace() { return M.robot && M.robot.face ? robotFace() : null; }
  // what a win here pays (meta.js), for the intro
  function prizeOf(k, opp) {
    try { return M.meta && M.meta.reward ? M.meta.reward(k, { won: true, opp }).n || 0 : 0; } catch (e) { M.report('meta.reward', e); return 0; }
  }
  function arrive(k) {
    if (!G || G.k !== k) { return; }
    const now = performance.now();
    G.ready = true;
    G.last = now;
    G.introTo = now + introMs();
    G.cardAt = now;
    if (G.ftue) { begin(now); } else { G.hold = G.introTo; }
    M.kick();
  }
  // the rival waits for the first touch: the time to read the card
  function introMs() {
    if (G.fresh) { return Math.min(6500, 1800 + 1400 * G.fresh); }
    return G.tagOK ? 2500 : 1200;
  }
  function begin(now) {
    G.hold = 0;
    G.last = now;
    if ((G.tag || G.auto) && M.robot && M.robot.owns && M.robot.owns('first')) { headStart(1, 2); score(); }
    turnOf(G.ftue ? 1 : 2, now);   // the very first duel starts with the player's own piece
  }
  function setRounds(n) { G.total = n; setLeft(n); }
  function setLeft(n) {
    G.left = n;
    G.time = 60 * Math.max(0, n) / Math.max(1, G.total);   // the measure robot.js and music.js read: 60 at the start, 0 at the end
    G.leftS = String(Math.max(0, n));
  }

  // ---------------- turns ----------------
  function turnOf(who, now) {
    if (!G || G.over) { return; }
    G.turnAt = now;
    G.thV++;
    if (who === 2 && (G.solo || G.skip > 0)) {
      if (!G.solo) { G.skip--; }
      turnOf(1, now);
      return;
    }
    G.who = who;
    if (who === 2) {
      G.togo = G.tag ? 2 : 1;
      G.next = now + 450;
      if (G.wind && (G.round + 1) % 3 === 0) { G.gust = true; G.gustT = now; fire('wind', now); sfx('whoosh'); }
      return;
    }
    G.autoAt = 0;
    refill();
    if (!G.hand.some(Boolean)) {   // no square left where anything goes: my turn passes
      float(T('No te cabe ninguna pieza', 'None of your pieces fit', 'Nenhuma peça sua cabe'), M.W / 2, G.Z.y + G.Z.h * G.ny / 2, CREAM);
      afterMine(now);
      return;
    }
    turnWord();
    if (G.pend) { landPend(now); }
  }
  // the first duels say whose turn it is; the last piece says how far the block is (a near miss is the reason to try again)
  function turnWord() {
    const y = G.Z.y + G.Z.h * G.ny + 26, d = G.b - G.a;
    if (G.left === 1 && !G.ftue && G.round) {
      if (d >= 0) {
        const n = d + 1;
        float(n === 1 ? T('Última pieza: te falta 1 punto', 'Last piece: you need 1 point', 'Última peça: falta 1 ponto')
          : T('Última pieza: te faltan ' + n + ' puntos', 'Last piece: you need ' + n + ' points', 'Última peça: faltam ' + n + ' pontos'), M.W / 2, y, HOT, true);
      } else { float(T('Última pieza: vas ganando', 'Last piece: you are winning', 'Última peça: você está ganhando'), M.W / 2, y, ME_TXT, true); }
    } else if (SD.win + SD.lose < 3 && G.round < 3 && G.puts) { float(T('Te toca', 'Your turn', 'Sua vez'), M.W / 2, y, CREAM); }
  }
  // my piece is down: my robot's next in a tag duel, else the round is over
  function afterMine(now) {
    if (!G || G.over) { return; }
    if (G.tag) {
      G.tag.go = true;
      G.tag.next = now + 500;
      return;
    }
    endRound(now);
  }
  function endRound(now) {
    G.round++;
    setLeft(G.left - 1);
    if (G.cl) { moveCloud(now); }
    if (has('grow') && G.round % 2 === 0) { fire('grow', now); growBoth(now); if (G.over) { return; } }
    if (has('golden') && G.left === GOLDEN_ROUNDS && !G.golden) {
      G.golden = true;
      fire('golden', now);
      float(T('Las 2 últimas piezas valen doble', 'The last 2 pieces count double', 'As 2 últimas peças valem o dobro'), M.W / 2, G.Z.y + G.Z.h * G.ny / 2, GOLD, true);
      sfx('powerup');
    }
    G.dirty = true;
    if (G.left <= 0) { G.who = 0; G.endAt = now + 650; return; }   // the last line is seen going before the result comes
    turnOf(2, now);
  }
  const holding = (now) => G.hold > now && !drag && !G.puts && !G.auto;
  // a sheet over the duel or the phone in a pocket: every timer moves on by the time away
  const TIMERS = ['next', 'hold', 'introTo', 'cardAt', 'helpTo', 'turnAt', 'endAt'];
  function shiftTimers(d) {
    for (const t of TIMERS) { if (G[t]) { G[t] += d; } }
    if (G.cl) { G.cl.mt += d; }
    if (G.rmv) { G.rmv.t += d; }
    if (G.mv) { G.mv.t += d; }
    if (G.autoAt) { G.autoAt += d; }
    if (G.tag) { G.tag.next += d; if (G.tag.mv) { G.tag.mv.t += d; } }
  }
  // everything a fresh G needs before the camera flies in
  function setup(o, ftue, boss, jefe) {
    G.jefe = jefe && !jefeBeaten();   // the ×3 is today's first win only; a rematch after it is a plain landmark
    G.practice = !!o.practice;
    G.run = RUN ? RUN.i : 0;
    setRounds(ftue ? ROUNDS_FIRST : ROUNDS);
    arms();
    G.ease = easing(o);
    G.rsteal = chip(o, 'steal') ? 1 : 0;
    setMult();
    G.rface = faceSrc(o, boss);
    G.mface = myFace();
    if (jefe) { const h = jefeHash('jefe|' + sv.city + '|' + M.today()); G.rs = [stream(h ^ 0x9E3779B9), stream(h), stream(h + 7919), stream(h + 104729)]; }
    seeded(0, seedGenes);
    cityMods();
    seeded(0, drawSizes);
    G.headN = ftue ? 0 : headStart(2, defence(G.k, o));
    score();
    for (let i = 0; i < G.R.hand; i++) { G.hand.push(deal(1)); }
    for (let i = 0; i < G.hold2; i++) { G.rh.push(deal(2)); }
    G.tagOK = tagOK(o, ftue);
    if (G.tagOK && SD.tag !== false) { setTag(true); }
    G.tell = (ftue ? [] : ['turns', 'close', ...G.on, ...G.mods]).filter((g) => !known(g)).slice(0, TELL_MAX);
    G.fresh = G.tell.length;
  }
  // a rule is explained on the card of two duels, three rules a card at most (the others wait for the next duel: five rows
  // cannot be read in five seconds). A card closed at once counts a quarter. A tap on its picture says it again
  const TELL_MAX = 3, READ_MS = 1500;
  if (!SD.seen || typeof SD.seen !== 'object') { SD.seen = {}; }
  const known = (g) => (SD.seen[g] || 0) >= 2;
  function touched(now) { if (G && !G.cardMs) { G.cardMs = Math.max(1, Math.min(now, G.introTo) - G.cardAt); } }
  // the same block again: the camera is already there
  function atBoard(k) {
    const c = M.cam, b = M.boardCam(k);
    return Math.hypot(c.x - b.x, c.y - b.y) < 0.5 && Math.abs(c.z - b.z) < 0.01 && Math.abs(c.t) < 0.01;
  }
  // never a duel under an open sheet, nor the last duel's news over the new block
  function clearDesk(ftue) {
    if (M.sheetOpen && M.sheetOpen()) { M.closeSheet(); }
    const ts = M.$ && M.$('toast');
    if (ts && !ftue) { ts.classList.remove('mu-open'); }
  }
  function start(k, opp) {
    if (!k || !k.cells) { return; }
    const o = opp || (M.opp ? M.opp(k) : { kind: 'grey' });
    if (!o.kind) { o.kind = 'grey'; }
    safeAreas();
    const R = M.rules ? M.rules.R : { on: [], min: 2, max: 4, hand: 3, riv: 1, day: M.today(), slot: -1 };
    const ftue = !!o.ftue, boss = !ftue && o.kind !== 'robot' && !!(o.boss || k.lm);   // a player's robot is never changed
    if (boss) { o.boss = true; }   // meta.js pays a landmark ×1.5
    if (RUN && RUN.ks[RUN.i] !== k) { runStop(); }   // another duel from the map: the run is over
    const jefe = !ftue && !!o.jefe;
    G = state(k, o, genesOf(k, R, ftue, boss, jefe), R, ftue, boss);
    setup(o, ftue, boss, jefe);
    drag = null;
    for (const f of FL) { f.t = -1; }
    for (const id of G.on) { FIRE[id] = -1e9; }
    for (const f of FY) { f.t = -1; }
    for (const s of SW) { s.t = -1e9; }
    for (const h of HITS) { h.t = -1e9; }
    NEXT = null;
    clearDesk(ftue);
    M.cur = k;
    M.go('duel');
    M.emit('duel:start', { k, opp: o });
    M.fly(M.boardCam(k), () => arrive(k), atBoard(k) ? 60 : FLY_MS);
  }

  // ---------------- each frame ----------------
  function rivalTick(now) {
    if (G.rmv) { if (now - G.rmv.t > G.rmv.d) { rivalLand(now); } return; }
    if (G.who === 2 && now > G.next) { rivalMove(now); }
  }
  function myTick(now) {
    if (G.mv && now - G.mv.t > G.mv.d) {
      const q = G.mv.q;
      G.mv = null;
      if (fits(q.p, q.i, q.j, 1)) {
        G.hand[G.hand.indexOf(q.p)] = null;
        G.placed++;
        if (has('mirror') && !q.p.bomb) { G.mq = mirrorOf(q.p, q.i, q.j); }
        G.autoN++;
        put(q.p, q.i, q.j, 1, now);
        afterMine(now);
      }
      return;
    }
    if (G.auto && mineNow() && !G.mv && !drag) { autoTurn(now); }
  }
  // my own piece is what the duel waits for
  const mineNow = () => G.who === 1 && !(G.tag && G.tag.go);
  // the card is on screen and nothing has been touched yet: time stands still
  function waitTouch(now) {
    if (!holding(now)) { begin(now); return false; }
    G.last = now;
    if (G.dirty) { tidy(); }
    return true;
  }
  function tidy() {
    G.dirty = false;
    G.thV++;
    refill();
    if (G.ftue && !G.placed) { hintFor(); }
    if (mineNow() && !drag && !G.mv && !G.pend && !G.hand.some(Boolean)) { turnOf(1, performance.now()); }   // nothing goes anywhere any more: my turn passes
  }
  const TICKS = [rivalTick, myTick, tagTick];
  function step(now) {
    if (!G) { return false; }
    if (M.scene !== 'duel') { return !!G.res && now - G.res.t < 2000; }   // a sheet over a running duel pauses it
    if (!G.ready) { return true; }
    if (G.over) { return now - G.res.t < 2000; }
    if (G.adWait && now - G.adWait < 12e4) { return true; }   // the 2 min: a video that never answers does not hold it for ever
    if (now - G.last > 400) { shiftTimers(now - G.last - 100); G.last = now - 100; }   // away: every timer waits
    if (G.hold && waitTouch(now)) { return true; }
    G.el += now - G.last;
    G.last = now;
    runTicks(now);
    return true;
  }
  function runTicks(now) {
    for (const f of TICKS) {
      f(now);
      if (!G || G.over) { return; }
    }
    if (G.dirty) { tidy(); }
    if (G.endAt && now > G.endAt) { G.endAt = 0; lastRound(now); }
  }
  function lastRound(now) {
    if (G.a === G.b && !G.ot) { overtime(now); } else { finish(now); }
  }
  // a draw: one piece more each, everything counts double (once)
  function overtime(now) {
    G.ot = true;
    G.solo = false;
    setLeft(1);
    G.golden = true;
    float(T('Empate: una pieza más, vale doble', 'A draw: one more piece, it counts double', 'Empate: mais uma peça, vale o dobro'), M.W / 2, G.Z.y + G.Z.h * G.ny / 2, GOLD, true);
    sfx('powerup');
    turnOf(2, now);
    G.next = now + 1100;
  }
  function bounce(pos, d, size, max) { return pos + d < 0 || pos + d + size > max ? -d : d; }
  function moveCloud(now) {
    const c = G.cl;
    c.pi = c.i;
    c.pj = c.j;
    c.mt = now;
    c.n++;
    c.dx = bounce(c.i, c.dx, c.w, G.nx);
    c.i = Math.max(0, Math.min(G.nx - c.w, c.i + c.dx));
    if (c.n % 3 === 0) {
      c.dy = bounce(c.j, c.dy, c.h, G.ny);
      c.j = Math.max(0, Math.min(G.ny - c.h, c.j + c.dy));
    }
    G.dirty = true;
  }
  function nextTo(z, w) {
    const q = G.cells[z];
    for (const d of NB) {
      const r = at(q[0] + d[0], q[1] + d[1]);
      if (r >= 0 && G.s[r] === w) { return true; }
    }
    return false;
  }
  // gene grow: each side takes one empty square next to its area (its line may clear)
  function growOne(w, now) {
    let nf = 0;
    for (let z = 0; z < G.n; z++) {
      if (!G.s[z] && !G.ice[z] && nextTo(z, w)) { G.tmp[nf++] = z; }
    }
    if (!nf) { return; }
    const z = G.tmp[rnd(nf)];
    take(z, w, now, w === 1 ? ME_GROW : rivalCol());
    G.xs[0] = G.cells[z][0];
    G.ys[0] = G.cells[z][1];
    clearLines(1, w, now);
  }
  function growBoth(now) {
    growOne(1, now);
    growOne(2, now);
    G.dirty = true;
    score();
    if (!G.e) { finish(now); }
  }

  // ---------------- the end ----------------
  // the director's steps: a win makes the rivals play a little better, a loss worse by T / (1 - T) times as much, which settles
  // at the target win rate T (0.62: ×1.63). T = the server's nightly bandit (rule.tune.target, or .grey, S2) or HQ's
  // M.duel.cfg.target (S8's money.js); never coins, purchases or ads
  function dirTarget() {
    const tu = M.rules && M.rules.R && M.rules.R.tune, DC = M.duel.cfg || {};
    for (const v of [tu && tu.target, tu && tu.grey, DC.target]) {
      const n = Number(v);
      if (Number.isFinite(n) && n > 0) { return Math.max(0.3, Math.min(0.85, n)); }
    }
    return 0.62;
  }
  // a one-sided duel moves it up to three times as far, so a new player finds close duels in a handful, not in twenty
  function dirStep(won) {
    const T = dirTarget(), win = 0.08 * (1 + Math.min(2, Math.abs(G.a - G.b) / Math.max(1, G.a + G.b) / 0.15));
    return won ? win : -win * T / (1 - T);
  }
  function finish(now) {
    if (!G || G.over) { return; }
    G.over = true;
    drag = null;
    G.mv = null;
    G.rmv = null;
    G.pend = null;
    const won = G.a > G.b, g0 = G;
    G.secs = Math.round(G.el / 1000);
    G.ko = won && G.a - G.b >= 20 && G.a >= G.b * 2.5;
    G.res = { t: now || performance.now(), won };
    if (won && !G.opp.practice) { starsAt(); }
    G.dir0 = SD.d3;
    if (!G.practice && !G.ftue && !G.opp.jefe && !G.auto && !G.autoN) { SD.d3 = Math.max(0, Math.min(DMAX, SD.d3 + dirStep(won))); }   // ~62 % won
    if (won) { SD.win++; } else { SD.lose++; }
    touched(performance.now());
    for (const g of G.tell) { SD.seen[g] = (SD.seen[g] || 0) + (G.cardMs >= READ_MS ? 1 : 0.25); }
    bestAt();
    M.save();
    sfx(won ? 'win' : 'fail');
    buzz(won ? BUZZ_WIN : 40);
    setTimeout(() => afterFinish(g0, won), won ? WIN_MS : LOSS_MS);
  }
  // a tap on the result card opens the sheet now; not in the first moment, when the finger was still playing
  const SKIP_MS = 350;
  function skipCard() {
    if (G.res && M.scene === 'duel' && performance.now() - G.res.t > SKIP_MS) { afterFinish(G, G.res.won); }
  }
  // stars of a win by its margin over all points: 1, 2 from 20 %, 3 from 40 %; the best per block is kept
  if (!SD.st || typeof SD.st !== 'object') { SD.st = {}; }
  const starKey = (k) => sv.city + ':' + k.i;
  function starsAt() {
    const m = (G.a - G.b) / Math.max(1, G.a + G.b), n = 1 + (m >= 0.2 ? 1 : 0) + (m >= 0.4 ? 1 : 0), key = starKey(G.k), was = Number(SD.st[key]) || 0;
    G.stars = n;
    G.starNew = n > was && was > 0;
    if (n > was) { SD.st[key] = n; }
  }
  // my best points on this block, for the sheet of a lost duel (more than last time is worth saying)
  if (!SD.best || typeof SD.best !== 'object') { SD.best = {}; }
  function bestAt() {
    const key = starKey(G.k);
    G.best = Number(SD.best[key]) || 0;
    if (G.a > G.best && !G.practice) { SD.best[key] = G.a; }
  }
  function starsHtml() {
    if (!G.stars) { return ''; }
    return '<p class="du-stars">' + '★'.repeat(G.stars) + '<i>' + '★'.repeat(3 - G.stars) + '</i>' +
      (G.starNew ? ' <small>' + T('¡Mejor que antes!', 'Better than before!') + '</small>' : '') + '</p>';
  }
  function afterFinish(g0, won) {
    if (G !== g0 || G.shown || !G.over) { return; }
    G.shown = true;
    if (G.practice) {
      G.sent = true;
      M.emit('duel:practice', { k: G.k, won, me: G.a, rv: G.b, secs: G.secs });
      practiceSheet();
      return;
    }
    endEvent();
    if (won) { winSheet(); } else { lossSheet(); }
  }
  function endEvent() {
    if (!G || G.sent || G.opp.practice) { return; }
    G.sent = true;
    const won = G.a > G.b, g0 = G;
    if (won && G.jefe) { SD.jefe[sv.city] = M.today(); M.save(); }   // here, so every way out of a won duel records it
    M.emit('duel:end', { k: G.k, won, me: G.a, rv: G.b, secs: G.secs, turns: G.placed, lines: G.ln[1], opp: G.opp, rule: G.rule, cont: G.cont, run: G.run, mult: G.mult, tag: !!G.tag, eased: G.eased, auto: G.auto || G.autoN > 0 });
    if (won && G) { bonusPay(); }
    if (won && g0.opp.jefe) { jefeTell(g0); }
  }
  function homeDone(k, won) {
    M.emit('duel:done', { k, won });
  }
  function winBack(k) {
    if (M.cur || M.scene !== 'map') { homeDone(k, true); return; }
    M.fly(M.home(), () => homeDone(k, true));
  }
  // won: the capture (core's rise), a closer look at the block, then the whole city again
  function winExit() {
    const k = G.k, m = M.mid(k), h = M.home();
    endEvent();
    runStop();
    G = null;
    drag = null;
    M.cur = null;
    M.go('map');
    if (M.riseBlock) { M.riseBlock(k); }
    M.fly({ ...h, x: m[0], y: m[1], z: h.z * 2 }, () => setTimeout(() => winBack(k), Math.max(900, M.fx && M.fx.busy ? M.fx.busy() : 0)), FLY_MS);
  }
  function toMap() {
    if (!G) { return; }
    const k = G.k;
    if (G.over && G.res && G.res.won && !G.practice) {   // back in the second before the sheet: a win stays a win
      if (M.sheetOpen && M.sheetOpen()) { M.closeSheet(); }
      winExit();
      return;
    }
    if (G.over) { endEvent(); }
    runStop();
    G = null;
    drag = null;
    M.cur = null;
    if (M.sheetOpen && M.sheetOpen()) { M.closeSheet(); }
    M.go('map');
    M.fly(M.home(), () => homeDone(k, false), FLY_MS);
  }
  // ---------------- the street run «Racha de calle»: after a win, the next 2-4 free blocks along the same street,
  // straight in (the camera glides on, no map; an ad only from its 2nd block on, on the green button), the machine a little better each block, the pay ×1.5 ... ×3.
  // A loss ends it (the blocks taken stay); one rewarded «Sigue la racha» a run skips the lost block ----------------
  const RUN_X = [1, 1.5, 2, 2.5, 3], RUN_HARDER = 0.08, RUN_MAX = 4;
  const TAG_X = 1.5, TAG_LVL = 3;   // tag team: the win pays ×1.5
  let RUN = null;   // { ks: [the first block, the next ones], i: the block being played, sigue: the rewarded skip used }
  function runFree(k, seen) { return !seen.includes(k) && nobodys(k) && (k !== JF.k || jefeBeaten()); }   // the boss of the day waits for its own duel
  // no free block left in the city: a held one that is not mine (never a guardian for somebody with few wins)
  function runHeld(k, seen) {
    if (k === JF.k && !jefeBeaten()) { return false; }
    if (!k.pc || !k.cells || seen.includes(k) || (M.own && M.own(k)) || (M.blockStyle && M.blockStyle(k).mine)) { return false; }
    return SD.win >= 8 || !M.opp || M.opp(k).kind !== 'guardian';
  }
  // the next block along d: ahead, within 30 degrees of the street, the nearest (sideways counts 2.5 times)
  function stepFrom(cur, d, seen) {
    const m0 = M.mid(cur), size = Math.max(cur.x1 - cur.x0, cur.y1 - cur.y0);
    let best = null, bs = 1e18;
    for (const k of M.play) {
      const m = M.mid(k), vx = m[0] - m0[0], vy = m[1] - m0[1], along = vx * d[0] + vy * d[1], perp = Math.abs(vx * d[1] - vy * d[0]);
      const s = along + 2.5 * perp;
      if (along > 0 && along < size * 3.5 && perp < along * 0.58 && s < bs && runFree(k, seen)) { bs = s; best = k; }
    }
    return best;
  }
  function chainFrom(k0, ang) {
    const d = [Math.cos(ang), Math.sin(ang)], ks = [k0];
    let cur = k0, len = 0;
    while (ks.length <= RUN_MAX) {
      const nx = stepFrom(cur, d, ks);
      if (!nx) { break; }
      const a = M.mid(cur), b = M.mid(nx), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      len += l;
      d[0] += (b[0] - a[0]) / l;   // the street may bend: follow it half way
      d[1] += (b[1] - a[1]) / l;
      const dl = Math.hypot(d[0], d[1]) || 1;
      d[0] /= dl;
      d[1] /= dl;
      ks.push(nx);
      cur = nx;
    }
    return { ks, len };
  }
  function streetFrom(k0) {
    if (!M.play || !M.mid) { return null; }
    const base = (Number(M.C && M.C.ang) || 0) * Math.PI / 180;
    let best = null;
    for (let a = 0; a < 8; a++) {
      const c = chainFrom(k0, base + a * Math.PI / 4);
      if (!best || c.ks.length > best.ks.length || (c.ks.length === best.ks.length && c.len < best.len)) { best = c; }
    }
    return best && best.ks.length >= 3 ? best.ks : nearRun(k0);
  }
  // no straight street from here: the nearest free blocks, one after the other
  function nearRun(k0) { return nearBy(k0, runFree) || nearBy(k0, runHeld); }
  function nearBy(k0, ok) {
    const ks = [k0];
    while (ks.length <= RUN_MAX) {
      const m0 = M.mid(ks[ks.length - 1]);
      let best = null, bd = 1e18;
      for (const k of M.play) {
        const m = M.mid(k), d = Math.hypot(m[0] - m0[0], m[1] - m0[1]);
        if (d < bd && ok(k, ks)) { bd = d; best = k; }
      }
      if (!best) { break; }
      ks.push(best);
    }
    return ks.length > 1 ? ks : null;
  }
  let NEXT = null;   // the next street's start, waiting for a sheet to close
  M.on('sheet:close', () => {
    const go = NEXT;
    if (!go) { return; }
    NEXT = null;
    setTimeout(go, 350);
  });
  // the run is complete: its captures count, the slot after a duel, and the next one starts from the nearest free block
  function newRun(g0) {
    if (G !== g0) { return; }
    const k = G.k;
    endEvent();
    runStop();
    G = null;
    drag = null;
    M.cur = null;
    M.go('map');
    if (M.riseBlock) { M.riseBlock(k); }
    M.emit('duel:done', { k, won: true });
    const city = sv.city, go = () => {
      if (G || sv.city !== city) { return; }   // in another city by now: that block is not here
      if (M.scene !== 'map') { NEXT = go; return; }   // the day's chest or a sponsor's card came up: after it
      const nx = nearRun(k);
      if (nx) { start(nx[1], M.opp ? M.opp(nx[1]) : { kind: 'grey' }); }
    };
    Promise.resolve(M.after ? M.after() : null).then(() => setTimeout(go, 500), () => setTimeout(go, 500));
  }
  const runX = () => RUN_X[Math.min(RUN_X.length - 1, G.run)];
  // the run's next block; somebody may have taken it since the run began: then the nearest free ones from here
  function runAhead() {
    const nk = RUN.ks[RUN.i + 1];
    if (!nk || nobodys(nk) || G.ahead) { return nk || null; }
    G.ahead = true;   // once a duel: the sheet asks more than once
    const left = RUN.ks.length - RUN.i, near = nearRun(G.k);
    if (near) { RUN.ks = [...RUN.ks.slice(0, RUN.i), ...near].slice(0, RUN.i + left); }
    return RUN.ks[RUN.i + 1] || null;
  }
  // whose block comes next, when it is somebody's
  function nextWord(nk) {
    const o = nobodys(nk) || !M.opp ? null : M.opp(nk);
    if (!o || o.kind === 'grey') { return T('Siguiente manzana', 'Next block'); }
    return M.esc(T('Siguiente: ', 'Next: ', 'Próximo: ') + rivalName(o));
  }
  function runNextK() {
    if (G.ftue) { return null; }
    if (RUN) { return runAhead(); }
    if (G.street === 0) {
      try { G.street = streetFrom(G.k); } catch (e) { M.report('duel.street', e); G.street = null; }
    }
    return G.street ? G.street[1] : null;
  }
  // on to the next block of the street: the block just won rises behind the camera
  function runOn(g0, won) {
    if (G !== g0) { return; }
    const nk = runNextK();
    if (!nk) { winExit(); return; }
    if (!RUN) { RUN = { ks: G.street, i: 0, sigue: false, miss: -1 }; }
    RUN.i++;
    if (won) { endEvent(); }
    G = null;
    drag = null;
    M.cur = null;
    if (M.sheetOpen && M.sheetOpen()) { M.closeSheet(); }
    start(nk, M.opp ? M.opp(nk) : { kind: 'grey' });   // at once: a timer here cost 200 ms, and a toast slipped in over the next board
  }
  function runStop() { RUN = null; }
  // «Sigue la racha ▶»: a rewarded skip over the lost block, once a run, the multiplier kept
  function canSigue() { return !!(RUN && !RUN.sigue && RUN.ks[RUN.i + 1] && (M.money && M.money.rwOk ? M.money.rwOk('run') : M.B && M.B.rewarded)); }
  function sigue(g0) {
    try {
      M.B.rewarded((ok) => {
        if (G !== g0) { return; }
        if (!ok) { lossSheet(); return; }
        RUN.sigue = true;
        RUN.miss = RUN.i;
        endEvent();
        runOn(g0, false);
      }, 'city_run');
    } catch (e) {
      M.report('rewarded', e);
      lossSheet();
    }
  }
  // the street's blocks as dots: taken, this one, still ahead
  function runDots() {
    if (!RUN && !G.street) { return ''; }
    const ks = RUN ? RUN.ks : G.street, i = RUN ? RUN.i : 0;
    let s = '';
    for (let n = 0; n < ks.length; n++) {
      let c = '○';
      if (n < i) { c = RUN && RUN.miss === n ? '✕' : '●'; } else if (n === i) { c = '◉'; }
      s += c;
    }
    return s;
  }
  function runHtml(won) {
    const d = runDots();
    if (!d) { return ''; }
    const last = RUN && !RUN.ks[RUN.i + 1];
    const all = (RUN ? RUN.ks : G.street).length, i = RUN ? RUN.i : 0, n = i + (won ? 1 : 0) - (RUN && RUN.miss >= 0 && RUN.miss < i ? 1 : 0);
    if (!n) { return ''; }
    const t = won && last && n === all ? T('Has ganado toda la calle', 'You won the whole street', 'Você ganhou a rua inteira')
      : T('Has ganado ' + n + ' de las ' + all + ' manzanas de la calle', 'You won ' + n + ' of the ' + all + ' blocks in the street', 'Você ganhou ' + n + ' dos ' + all + ' quarteirões da rua');
    return '<p class="du-run"><b>' + M.esc(t) + '</b></p>';
  }
  // what a run (and a tag duel) adds to the win's pay: meta.js pays the block, duel.js adds the rest on top
  function bonusPay() {
    const L = M.meta && M.meta.last, m = G.mult;
    if (!L || !L.won || L.k !== G.k.i || m <= 1 || !M.meta.grant) { return; }
    const extra = Math.round(L.n * (m - 1));
    if (extra <= 0) { return; }
    let why = 'run';
    if (G.jefe) { why = 'jefe'; } else if (G.tag) { why = 'tag'; }
    try { M.meta.grant(extra, why); } catch (e) { M.report('meta.grant', e); return; }
    L.n += extra;
    L.parts = [...(L.parts || []), ...G.bonusParts];
  }
  function multParts() {
    const out = [];
    if (G.run > 0) { out.push([M.esc(T((G.run + 1) + ' manzanas seguidas', (G.run + 1) + ' blocks in a row', (G.run + 1) + ' quarteirões seguidos')), '×' + runX()]); }
    if (G.tag) { out.push([M.esc(T('Con tu robot', 'With your robot')), '×' + TAG_X]); }
    if (G.jefe) { out.push([M.esc(T('Jefe de la ciudad', 'City boss')), '×' + JEFE_X]); }
    return out;
  }
  function setMult() {
    G.mult = (G.run > 0 ? runX() : 1) * (G.tag ? TAG_X : 1) * (G.jefe ? JEFE_X : 1);
    G.bonusParts = multParts();
    G.prize = G.opp.practice ? 0 : Math.round(prizeOf(G.k, G.opp) * G.mult);
    G.multS = G.mult > 1 ? '×' + (Math.round(G.mult * 100) / 100) : '';
    G.runS = '';
  }

  // ---------------- «Jefe de la ciudad»: once a day per city a boss sits on one landmark (the same one on every phone:
  // today's date + the city pick it among the free landmark blocks, else the biggest free ones). Better than most greys,
  // two rules more, no director; the first win of the day pays ×3 and the server says who beat it first today ----------------
  const JEFE_X = 3, JEFE_FIRST = 250, JEFE_CHECK_MS = 30000;
  const JF = { k: null, at: 0, key: '', by: null, n: 0, top: [], asked: 0, ok: false };   // ok: the server answered for today's boss
  if (!SD.jefe || typeof SD.jefe !== 'object') { SD.jefe = {}; }   // city id -> the day I beat its boss
  const jefeBeaten = () => SD.jefe[sv.city] === M.today();
  function jefeHash(s) { return M.rules && M.rules.hash ? M.rules.hash(s) : s.length * 7919; }
  // nobody's block: not mine, no player's, no guardian's (core's freeBlocks rule)
  function nobodys(k) {
    if (!k.pc || !k.cells || (M.own && M.own(k))) { return false; }
    return !(M.blockStyle && M.blockStyle(k).owner);
  }
  // each block has its own number for the day; the boss sits on the lowest free one. A captured block elsewhere never moves
  // it (a pick by position in the list of free blocks did, and phones that knew different captures saw different bosses)
  function jefePick() {
    let c = (M.play || []).filter((k) => k.lm);
    if (!c.some(nobodys)) { c = [...(M.play || [])].sort((a, b) => b.cells.length - a.cells.length || a.i - b.i); }
    const day = sv.city + '|' + M.today() + '|';
    let best = null, bh = 0;
    for (const k of c) {
      const h = jefeHash(day + k.i);
      if (nobodys(k) && (!best || h < bh)) { best = k; bh = h; }
    }
    return best;
  }
  function jefeBlock(now) {
    const key = sv.city + '|' + M.today();
    if (key !== JF.key || now - JF.at > JEFE_CHECK_MS || (JF.k && !nobodys(JF.k))) {
      JF.at = now;
      if (key !== JF.key) { JF.ok = false; JF.by = null; JF.n = 0; JF.top = []; JF.key = key; }
      try { JF.k = jefePick(); } catch (e) { M.report('duel.jefe', e); JF.k = null; }
    }
    return JF.k;
  }
  // what the server knows about today's boss (who beat it first, how many, the best margins); one ask a minute
  function jefeSet(j) {
    if (!j || typeof j !== 'object') { return; }
    JF.ok = true;
    JF.by = j.by ? String(j.by) : null;
    JF.n = Math.max(0, Math.trunc(Number(j.n) || 0));
    JF.top = Array.isArray(j.top) ? j.top.slice(0, 5) : [];
  }
  function jefeAsk() {
    if (!M.call || Date.now() - JF.asked < 60000) { return Promise.resolve(); }
    JF.asked = Date.now();
    return M.call('GET', '/v1/city/jefe', { city: sv.city, day: M.today() }).then(jefeSet, () => {});
  }
  function jefeTell(g0) {
    if (!M.call) { return; }
    SD.jefeOut = [...jefeKept().filter((o) => o.city !== sv.city), { city: sv.city, day: M.today(), block: g0.k.i, me: g0.a, rv: g0.b, n: 0 }];   // one a city, kept until the server has it
    M.save();
    jefeSend();
  }
  let jefeBusy = false;
  // the wins still to send: today's, tried less than six times
  function jefeKept() { return (Array.isArray(SD.jefeOut) ? SD.jefeOut : []).filter((o) => o && o.day === M.today() && o.n < 6); }
  // the win that has not reached the server yet: again on every return to the game, the same day, six times at most
  function jefeSend() {
    if (jefeBusy || !M.call) { return; }
    SD.jefeOut = jefeKept();
    const o = SD.jefeOut.sort((a, b) => a.n - b.n)[0];   // the least tried first
    if (!o) { return; }
    jefeBusy = true;
    o.n++;
    M.call('POST', '/v1/city/jefe', { city: o.city, day: o.day, block: o.block, me: o.me, rv: o.rv }).then((j) => {
      jefeBusy = false;
      if (j && j.n === 0) { return; }   // the block's own claim has not reached the server yet: kept, sent again later
      SD.jefeOut = jefeKept().filter((x) => x !== o);
      const pay = !!(j && j.first) && SD.jefePaid !== o.city + o.day;   // told twice (a lost answer): paid once
      if (pay) { SD.jefePaid = o.city + o.day; }
      M.save();
      if (o.city === sv.city) { jefeSet(j); }
      if (pay) {
        if (M.meta && M.meta.grant) { M.meta.grant(JEFE_FIRST, 'jefe_first'); }
        M.toast(T('Eres el primero en vencer hoy al jefe: +' + JEFE_FIRST + ' monedas', 'You are the first to beat the boss today: +' + JEFE_FIRST + ' coins', 'Você é o primeiro a vencer o chefe hoje: +' + JEFE_FIRST + ' moedas'), 3200);
      }
      if (SD.jefeOut.length) { jefeLater(); }
    }, () => { jefeBusy = false; });
  }
  const jefeLater = () => { if (jefeKept().length) { setTimeout(jefeSend, 4000); } };   // after the claims world.js sends first
  M.on('resume', jefeLater);
  // the map: the boss's face over its block, with «Jefe» under it (drawn only while the map is on screen; no animation)
  const JP = [0, 0];
  let JA = null;
  function jefeLayer(g, now) {
    if (G || !M.C || (M.scene !== 'map' && !(M.scene === 'sheet' && M.under === 'map')) || jefeBeaten()) { return false; }
    const k = jefeBlock(now), im = faceImg('art/robots/boss.webp');
    if (!k) { return false; }
    const mx = (k.x0 + k.x1) / 2, my = (k.y0 + k.y1) / 2, p = M.Pin ? M.Pin(mx, my, 42, JP) : M.P(mx, my, 42);
    const c = M.look && M.look.clear, on = !c || (c(p[0] - 28, p[1] - 20) && c(p[0] + 28, p[1] - 20) && c(p[0], p[1] + 14));   // not under the rail or the news line
    if (!JA && M.look && M.look.fader) { JA = M.look.fader(); }
    if (JA) { JA.begin(); }
    const a = JA ? JA.at(k.i, on) : Number(on);
    if (a <= 0) { return false; }
    g.save();
    g.globalAlpha = a;
    if (im) { g.drawImage(im, p[0] - 24, p[1] - 52, 48, 48); }
    g.font = F16; g.textAlign = 'center'; g.textBaseline = 'middle';
    olText(g, T('Jefe', 'Boss'), p[0], p[1] + 6, GOLD);
    g.restore();
    return !im || (!!JA && JA.more());   // until the face has loaded
  }
  function jefeHtml(k) {
    const name = (k.names && k.names[0]) || T('Manzana ', 'Block ') + (k.i + 1);
    let who = !JF.ok ? '' : T('El primero que lo venza hoy gana ' + JEFE_FIRST + ' monedas más', 'The first to beat it today gets ' + JEFE_FIRST + ' extra coins', 'O primeiro a vencê-lo hoje ganha mais ' + JEFE_FIRST + ' moedas');
    if (JF.by) { who = T(JF.by + ' lo venció primero hoy', JF.by + ' beat it first today', JF.by + ' o venceu primeiro hoje'); }
    const top = JF.top.map((r) => '<li>' + M.esc(String(r.nick || '?')) + ' <b>' + Math.trunc(Number(r.me) || 0) + '–' + Math.trunc(Number(r.rv) || 0) + '</b></li>').join('');
    return '<div class="du-res du-jefe"><img class="du-face" src="art/robots/boss.webp" alt="" draggable="false"><h2 class="du-won">' + T('Jefe de la ciudad', 'City boss') + '</h2>' +
      '<p>' + M.esc(name) + '<br><small>' + T('Juega muy bien. Si lo vences hoy, cobras ×' + JEFE_X + ' monedas.', 'It plays very well. Beat it today and you get ×' + JEFE_X + ' coins.', 'Ele joga muito bem. Se você o vencer hoje, recebe ×' + JEFE_X + ' moedas.') + '</small></p>' +
      (who ? '<p class="du-coins"><small>' + M.esc(who) + '</small></p>' : '') + (top ? '<ol class="du-top">' + top + '</ol>' : '') + '</div>';
  }
  function jefeSheet(k) {
    const open = () => M.sheet(jefeHtml(k), [
      [T('Luchar', 'Fight'), 'g', () => start(k, { kind: 'grey', boss: true, jefe: true, nick: T('Jefe de la ciudad', 'City boss') })],
      M.gift ? M.gift.button(k, true) : null,
      [T('Mapa', 'Map'), 'w'],
    ].filter(Boolean));
    const d = open();
    // the answer redraws the boss's own sheet, never another one opened meanwhile
    jefeAsk().then(() => { if (d && d.querySelector('.du-jefe') && M.sheetOpen && M.sheetOpen() && !G && JF.k === k) { open(); } });
  }
  M.on('block:tap', (e) => {
    if (!e || e.handled || G || !e.k || jefeBeaten() || (sv.ftue && sv.ftue.step !== 'done')) { return; }
    if (e.k !== jefeBlock(performance.now())) { return; }
    e.handled = true;
    jefeSheet(e.k);
  });
  M.on('city:loaded', () => { NEXT = null; JF.key = ''; JF.asked = 0; jefeLater(); });
  if (M.layers && Array.isArray(M.layers.over)) { M.layers.over.push(jefeLayer); }

  // ---------------- practice against my own robot: any block, nothing won or lost, my robot learns from every piece ----------------
  function practiceOpp() {
    const r = robotMe() || {};
    return { kind: 'robot', practice: true, nick: T('Tu robot', 'Your robot'), color: '#7fb3a3', w: r.w, wg: r.wg, pace: r.pace, lvl: r.lvl || 1, chips: r.chips || [], floors: 0, def: 0 };
  }
  function practiceBlock() {
    const c = M.cam || { x: 0, y: 0 };
    let best = null, bd = 1e18;
    for (const k of M.play || []) {
      const m = M.mid(k), d = (m[0] - c.x) * (m[0] - c.x) + (m[1] - c.y) * (m[1] - c.y);
      if (d < bd) { bd = d; best = k; }
    }
    return best;
  }
  function practice(k) {
    const b = k || practiceBlock();
    if (!b || G) { return false; }
    if (M.sheetOpen && M.sheetOpen()) { M.closeSheet(); }
    start(b, practiceOpp());
    return true;
  }
  function practiceSheet() {
    const g0 = G, won = G.a > G.b;
    M.sheet('<div class="du-res">' + scoreHtml() + '<p>' + M.esc(won ? T('Le has ganado a tu robot.', 'You beat your robot.') : T('Tu robot te ha ganado.', 'Your robot beat you.')) +
      '<br><small>' + T('Era un entrenamiento: no ganas ni pierdes manzanas.', 'This was practice: you win or lose no blocks.', 'Era um treino: você não ganha nem perde quarteirões.') + '</small></p>' + extrasHtml() + '</div>', [
      [T('Otra vez', 'Again'), 'g', () => again(g0)],
      [T('Mapa', 'Map'), 'w', () => leaveFrom(g0)],
    ], { back: () => { if (G === g0) { toMap(); } } });
  }
  function rivalName(o) {
    if ((o.kind === 'guardian' || o.jefe) && o.nick) { return o.nick; }
    if (o.practice) { return T('Tu robot', 'Your robot'); }
    if (G && G.boss && G.k.names && G.k.names[0] && o.kind !== 'robot') { return G.k.names[0]; }
    if (o.kind === 'robot') { return T('Robot de ' + (o.nick || '?'), (o.nick || '?') + '\'s robot'); }
    return T('Robot gris', 'Grey robot', 'Robô cinza');
  }
  function lossHead(a, b, who) {
    const d = b - a;
    if (d === 0) { return T('¡Empate!', 'A draw!', 'Empate!'); }
    if (d <= Math.max(2, Math.round((a + b) * 0.08))) { return T(d === 1 ? 'Has perdido por 1 punto' : 'Has perdido por ' + d + ' puntos', d === 1 ? 'You lost by 1 point' : 'You lost by ' + d + ' points', d === 1 ? 'Você perdeu por 1 ponto' : 'Você perdeu por ' + d + ' pontos'); }
    return who;
  }
  function scoreHtml() {
    const a = G.a, b = G.b, tot = Math.max(1, a + b);
    return '<div class="du-score"><b class="du-me">' + a + '</b><span>–</span><b class="du-rv">' + b + '</b></div>' +
      '<div class="du-bar"><u class="du-me" style="width:' + (a / tot * 100).toFixed(1) + '%"></u><u class="du-rv" style="width:' + (b / tot * 100).toFixed(1) +
      '%;background:' + M.esc(rivalCol()) + '"></u></div>';
  }
  const faceTag = () => (G.rface ? '<img class="du-face" src="' + M.esc(G.rface) + '" alt="" draggable="false">' : '');
  // what this duel paid (meta.js sets M.meta.last inside the 'duel:end' emit; its labels come escaped)
  function extrasHtml() {
    let h = '';
    const L = M.meta && M.meta.last;
    if (L && L.k === G.k.i && L.n > 0) {
      const parts = G.paid2 ? T('El doble por ver el anuncio', 'Double for watching the ad', 'O dobro por ver o anúncio') : '';
      h += '<p class="du-coins"><b>+' + (L.n + (G.paid2 || 0)) + '</b> ' + T('monedas', 'coins') + (parts ? '<br><small>' + parts + '</small>' : '') + '</p>';
    }
    return h;
  }
  function lossNote() {
    if (!G.best) { return ''; }
    return '<p class="du-coins"><small>' + T('Tu mejor marca en esta manzana: ' + Math.max(G.a, G.best) + ' puntos', 'Your best on this block: ' + Math.max(G.a, G.best) + ' points', 'Sua melhor marca neste quarteirão: ' + Math.max(G.a, G.best) + ' pontos') + '</small></p>';
  }
  // one line about this very duel that the next try can change: no double points yet
  function lossTip() {
    if (G.fevers) { return ''; }
    return '<p><small>' + T('Completa filas en dos turnos seguidos y tus 2 próximas piezas valen doble.', 'Complete rows on two turns running and your next 2 pieces count double.', 'Complete filas em duas vezes seguidas e suas 2 próximas peças valem o dobro.') + '</small></p>';
  }
  function lossHtml() {
    const o = G.opp;
    let who = T('El robot gris se queda la manzana.', 'The grey robot keeps the block.', 'O robô cinza fica com o quarteirão.');
    if (o.kind === 'robot') { who = T('El robot de ' + (o.nick || '?') + ' se queda la manzana.', (o.nick || '?') + '\'s robot keeps the block.'); }
    if (o.kind === 'guardian') { who = T('El ' + (o.nick || 'guardián') + ' se queda la manzana.', 'The ' + (o.nick || 'guardian') + ' keeps the block.'); }
    if (o.jefe) { who = T('El jefe te ha ganado. Puedes volver a intentarlo hoy.', 'The boss beat you. You can try again today.', 'O chefe venceu você. Você pode tentar de novo hoje.'); }
    const head = lossHead(G.a, G.b, who);
    return '<div class="du-res">' + (head === who ? '' : '<h2 class="du-won">' + M.esc(head) + '</h2>') + scoreHtml() + '<p>' + faceTag() + M.esc(who) + '</p>' + (G.ftue ? '' : lossTip()) + lossNote() + runHtml(false) + extrasHtml() + '</div>';
  }
  function winHtml() {
    const names = M.esc((G.k.names || [])[0] || '');
    runNextK();   // looks the street up once: the run line shows on the first win
    return '<div class="du-res"><h2 class="du-won">' + winWord() + '</h2>' + starsHtml() + scoreHtml() + (names ? '<p>' + names + '</p>' : '') + runHtml(true) + extrasHtml() + '</div>';
  }
  // R3 money: the break between two duels opens on the result's own button (never over the map); no ad due = at once
  // run = blocks played so far in a street run that goes on (HQ city.money.inter.inRun says from which one)
  function atBreak(g0, fn, run) {
    const go = () => { if (G === g0) { fn(); } };
    if (M.money && M.money.breakThen && !g0.ftue) { M.money.breakThen(go, run); } else { go(); }
  }
  function goOn(g0) { if (G === g0) { atBreak(g0, winExit); } }
  // «Doble»: a rewarded ad doubles this win's coins (meta.js keeps the daily cap), then the capture as usual
  function doubleWin(g0) {
    try {
      M.meta.double((ok, n) => {
        if (G !== g0) { return; }
        if (ok && n) { g0.paid2 = n; }
        winSheet();   // back to the same sheet: the next block and the run's ×N are still there
      });
    } catch (e) {
      M.report('meta.double', e);
      if (G === g0) { winSheet(); }
    }
  }
  function canDouble() {
    try { return !G.ftue && !!(M.meta && M.meta.canDouble && M.meta.canDouble()); } catch (e) { M.report('meta.canDouble', e); return false; }
  }
  const play = () => (M.money && M.money.play ? M.money.play() : ' ▶');
  function winSheet() {
    const g0 = G, L = M.meta && M.meta.last, n = L && L.won ? L.n : 0;
    const html = winHtml(), nk = runNextK(), nx = RUN_X[Math.min(RUN_X.length - 1, G.run + 1)];
    M.sheet(html, [
      canDouble() ? [T('Doble', 'Double') + play() + ' <span>+' + n + '</span>', '', () => doubleWin(g0)] : null,
      nk ? [nextWord(nk) + ' <span>×' + nx + '</span>', 'g', () => atBreak(g0, () => runOn(g0, true), RUN ? RUN.i + 1 : 1)] : null,
      !nk && RUN && nearRun(G.k) ? [T('Otra calle', 'Another street', 'Outra rua'), 'g', () => newRun(g0)] : null,
      nk || RUN ? [T('Mapa', 'Map'), 'w', () => goOn(g0)] : [T('Seguir', 'Continue'), 'g', () => goOn(g0)],
      G.opp.jefe && shareApi() ? [T('Compartir', 'Share'), 'w', () => shareJefe(g0), true] : null,
      !G.opp.jefe && M.share && M.share.winButton ? M.share.winButton(G.k) : null,   // S10: the capture card (before / after)
    ], { back: () => { if (G === g0) { winExit(); } } });
  }
  // «Compartir» after beating the boss of the day: the score, the stars and a link that opens that block's duel
  function shareApi() {
    if (M.B && M.B.share) { return (text) => M.B.share(text); }
    try {
      const S = window.parent && window.parent !== window ? window.parent.GamekitShare : window.GamekitShare;
      return S && S.share ? (text) => S.share({ text, toast: (m) => M.toast(m, 2200), copied: T('Enlace copiado', 'Link copied') }) : null;
    } catch (e) { M.report('duel:shareApi', e); return null; }
  }
  function shareJefe(g0) {
    const sh = shareApi(), city = M.cities && M.cities.name ? M.cities.name(sv.city) : sv.city;
    if (!sh) { return; }
    const st = '★'.repeat(g0.stars || 1), url = 'https://cesio.es/teselo/?city=' + encodeURIComponent(sv.city) + '&block=' + g0.k.i;
    const line = T('He vencido al Jefe de ' + city + ' hoy: ' + g0.a + '–' + g0.b + ' ' + st + '. ¿Lo superas en Teselo?',
      'I beat the ' + city + ' city boss today: ' + g0.a + '–' + g0.b + ' ' + st + '. Can you beat that in Teselo?');
    Promise.resolve(sh(line + '\n' + url)).catch((e) => M.report('duel:share', e));
    if (M.B && M.B.track) { M.B.track('share', { k: 'jefe', city: sv.city }); }
  }
  function again(g0) {
    atBreak(g0, () => {
      const k = g0.k, op = g0.opp;
      runStop();
      G = null;
      start(k, op);
    });
  }
  function leaveFrom(g0) { if (G === g0) { atBreak(g0, toMap); } }
  const RESCUE_MAX = 22;   // three pieces alone (and six rival squares less) are worth about 25 points: never sell a rescue that cannot win
  function lossSheet() {
    const g0 = G, B = M.B, ads = !G.ftue && B && B.rewarded && G.b - G.a <= RESCUE_MAX && (M.money && M.money.canRescue ? M.money.canRescue(G.cont) : !G.cont);
    M.sheet(lossHtml(), [
      [T('Otra vez', 'Again'), 'g', () => again(g0)],
      ads ? [T('3 piezas más, el rival no juega', '3 more pieces, the rival does not play', 'Mais 3 peças, o rival não joga') + play(), '', () => rescue(g0)] : null,
      !G.ftue && canSigue() ? [T('Seguir por la calle', 'Go on along the street', 'Continuar pela rua') + play() + '', '', () => sigue(g0)] : null,
      [T('Mapa', 'Map'), 'w', () => leaveFrom(g0)],
    ], { back: () => { if (G === g0) { toMap(); } } });
  }
  // the rewarded «3 piezas más»: the rival places nothing and loses 6 squares; a win after it is a second duel:end (cont: 1)
  function resume3() {
    const now = performance.now();
    let n = 6;
    for (let z = 0; z < G.n && n > 0; z++) {
      if (G.s[z] === 2) { G.s[z] = 0; G.x2[z] = 0; G.pop[z] = now; n--; }
    }
    SD.lose = Math.max(0, SD.lose - 1);
    SD.d3 = G.dir0;   // the loss it goes on from no longer counts for the director
    Object.assign(G, { over: false, shown: false, ko: false, hold: 0, res: null, sent: false, cont: G.cont + 1, golden: false, solo: true, skip: 0,
      total: ROUNDS, endAt: 0, pend: null, last: now, dirty: true });
    if (G.tag) { G.tag.go = false; G.tag.mv = null; }
    setLeft(3);
    G.combo[1] = 0;
    G.combo[2] = 0;
    score();
    M.go('duel');
    turnOf(1, now);
    M.kick();
  }
  function rescue(g0) {
    try {
      M.B.rewarded((ok) => {
        if (G !== g0) { return; }
        if (ok) { resume3(); } else { lossSheet(); }
      });
    } catch (e) {
      M.report('rewarded', e);
      lossSheet();
    }
  }

  // ---------------- drawing ----------------
  // a filled rounded box; a cell only a few px wide (the camera's zoom-in) must not throw out of the frame (S5's shots)
  function rr(g, x, y, w, h, r) {
    if (!(w > 0 && h > 0)) { return; }
    g.beginPath();
    if (g.roundRect) { g.roundRect(x, y, w, h, Math.max(0, Math.min(r, w / 2, h / 2))); } else { g.rect(x, y, w, h); }
    g.fill();
  }
  // white (or coloured) words outlined in ink: the game's display treatment
  function olText(g, s, x, y, col, mw) {
    g.lineJoin = 'round';
    g.lineWidth = 4;
    g.strokeStyle = INK;
    g.strokeText(s, x, y, mw);
    g.fillStyle = col;
    g.fillText(s, x, y, mw);
  }
  function sq(g, x, y, w, h, col) {
    const p = Math.max(1, w * 0.035), r = w * 0.14;
    g.fillStyle = dk(col);
    rr(g, x + p, y + p, w - 2 * p, h - 2 * p, r);
    g.fillStyle = col;
    rr(g, x + p, y + p, w - 2 * p, h - 2 * p - w * 0.1, r);
    g.fillStyle = 'rgba(255,255,255,.34)';   // the tiles' gloss
    rr(g, x + w * 0.16, y + h * 0.12, w * 0.68, h * 0.16, h * 0.08);
  }
  function bombMark(g, p, x, y, w) {
    g.fillStyle = p.col === '#111' ? CREAM : '#b8452f';
    g.beginPath(); g.arc(x, y, w * 0.42, 0, TAU); g.fill();
    g.strokeStyle = GOLD;
    g.lineWidth = Math.max(2, w * 0.08);
    g.beginPath(); g.moveTo(x + w * 0.25, y - w * 0.25); g.lineTo(x + w * 0.5, y - w * 0.55); g.stroke();
  }
  function piece(g, p, x, y, w, h) {
    for (const c of p.c) { sq(g, x + (c[0] - p.w / 2) * w, y + (c[1] - p.h / 2) * h, w, h, p.col); }
    if (p.bomb) { bombMark(g, p, x, y, w); }
  }
  function joint(g, x, y, r, c) {
    g.fillStyle = c;
    g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
    g.fillStyle = CREAM;
    g.beginPath(); g.arc(x, y, r * 0.4, 0, TAU); g.fill();
  }
  function stroke3(g, bx, by, ex, ey, x, y) { g.beginPath(); g.moveTo(bx, by); g.lineTo(ex, ey); g.lineTo(x, y); g.stroke(); }
  // a two-joint arm that reaches the piece: every placement in the game is a pick-and-place job
  function arm(g, bx, by, x, y, c, up) {
    const d = Math.hypot(x - bx, y - by) || 1, L = Math.max(d * 0.56, M.H * 0.24), q = Math.sqrt(Math.max(0, L * L - d * d / 4));
    const ex = (bx + x) / 2 - (y - by) / d * up * q, ey = (by + y) / 2 + (x - bx) / d * up * q, dc = dk(c);
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.strokeStyle = dc; g.lineWidth = 15; stroke3(g, bx, by, ex, ey, x, y);
    g.strokeStyle = c; g.lineWidth = 9; stroke3(g, bx, by, ex, ey, x, y);
    joint(g, bx, by, 15, dc);
    joint(g, ex, ey, 10, dc);
    joint(g, x, y, 8, dc);
    EL.x = ex;
    EL.y = ey;
  }
  const EL = { x: 0, y: 0 };   // the last arm's elbow: the robot's face sits there
  function drawFace(g, im, x, y, s) { if (im) { g.drawImage(im, x - s / 2, y - s / 2, s, s); } }
  // the block's real footprints under the board (screen points cached while the camera stands still)
  function camKey() { const c = M.cam; return c.x * 1.3 + c.y * 7.1 + c.z * 1013 + c.t * 17 + c.r * 29 + M.W * 3.7 + M.H * 5.3; }
  function footPoly(b) {
    const p = M.C.B[b].p, a = new Float32Array(p.length * 2);
    p.forEach((q, i) => { const s = proj(q[0], q[1], PA); a[2 * i] = s[0]; a[2 * i + 1] = s[1]; });
    return a;
  }
  function footprints(g) {
    const key = camKey();
    if (!G.fp || Math.abs(key - G.fpKey) > 1e-6) { G.fpKey = key; G.fp = G.k.b.map(footPoly); }
    g.fillStyle = BASE;
    for (const a of G.fp) {
      g.beginPath();
      g.moveTo(a[0], a[1]);
      for (let i = 2; i < a.length; i += 2) { g.lineTo(a[i], a[i + 1]); }
      g.fill();
    }
  }
  // where square z's tile is drawn now: falling, squashed, nudged by a landing beside it, or in its place
  const BOX = { x: 0, y: 0, w: 0, h: 0 };
  // a frame's own time can be a little before the touch it already shows: such a frame is the start of the drop
  const EARLY = 100;
  const landing = (z, now) => !CALM && G.wt[z] > 0 && now >= G.pop[z] - EARLY && now < G.pop[z] + G.fall[z] + SQUASH_MS;
  function setBox(z, x, y, w, h, now) {
    const t = G.wt[z] ? Math.max(0, now - G.pop[z]) : now - G.pop[z], f = G.fall[z];
    BOX.x = x; BOX.y = y; BOX.w = w; BOX.h = h;
    if (!landing(z, now)) {
      if (!G.wt[z] && t >= 0 && t < 220) { grown(1 + 0.25 * Math.sin(t / 220 * Math.PI)); }
      return;
    }
    if (t < f) {
      const r = 1 - (t / f) * (t / f);
      BOX.x += G.ox[z] * r;
      BOX.y += G.oy[z] * r;
      return;
    }
    const u = (t - f) / SQUASH_MS, k = G.wt[z] * Math.exp(-3 * u) * Math.sin(u * TAU), cx = G.Z.x + G.mx[z] * w, by = G.Z.y + G.by[z] * h;
    BOX.x = cx + (x - cx) * (1 + k * 0.6);
    BOX.w = w * (1 + k * 0.6);
    BOX.y = by + (y - by) * (1 - k);
    BOX.h = h * (1 - k);
  }
  function grown(k) {
    BOX.x -= BOX.w * (k - 1) / 2; BOX.y -= BOX.h * (k - 1) / 2;
    BOX.w *= k; BOX.h *= k;
  }
  // how far down the landings push square c now (px)
  function nudge(c, h, now) {
    let dy = 0;
    if (CALM) { return 0; }
    for (const q of HITS) {
      if (now < q.t || now > q.t + 600) { continue; }
      const d = Math.hypot(c[0] + 0.5 - q.x, c[1] + 0.5 - q.y), u = (now - q.t - d * 28) / NUDGE_MS;
      if (u > 0 && u < 1) { dy += h * q.a * Math.exp(-0.6 * d - 3 * u) * Math.sin(u * TAU); }
    }
    return dy;
  }
  function drawOwned(g, z, x0, y0, w0, h0, now) {
    setBox(z, x0, y0, w0, h0, now);
    const x = BOX.x, y = BOX.y, w = BOX.w, h = BOX.h;
    sq(g, x, y, w, h, G.col[z]);
    if (G.s[z] === 2) { g.fillStyle = 'rgba(36,33,29,.3)'; rr(g, x + w * 0.34, y + h * 0.36, w * 0.32, h * 0.28, w * 0.08); }   // whose square it is, whatever the colours
    if (G.x2[z]) { g.strokeStyle = GOLD; g.lineWidth = Math.max(1.5, w * 0.07); g.strokeRect(x + w * 0.12, y + h * 0.12, w * 0.76, h * 0.76); }
  }
  function drawIce(g, x, y, w, h) {
    g.fillStyle = ICE;
    rr(g, x + 3, y + 3, w - 6, h - 6, w * 0.14);
    g.strokeStyle = '#ffffff';
    g.lineWidth = Math.max(1.5, w * 0.06);
    g.beginPath(); g.moveTo(x + w * 0.3, y + h * 0.3); g.lineTo(x + w * 0.7, y + h * 0.7); g.moveTo(x + w * 0.7, y + h * 0.3); g.lineTo(x + w * 0.3, y + h * 0.7); g.stroke();
  }
  // a tower square: stone with two rows of windows (it needs two pieces, as ice)
  function drawTower(g, x, y, w, h) {
    g.fillStyle = STONE_D;
    rr(g, x + 3, y + 3, w - 6, h - 6, w * 0.14);
    g.fillStyle = STONE;
    rr(g, x + 3, y + 3, w - 6, h - 6 - w * 0.1, w * 0.14);
    g.fillStyle = STONE_D;
    const ww = w * 0.14, wh = h * 0.16;
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 3; c++) { g.fillRect(x + w * (0.22 + c * 0.22), y + h * (0.24 + r * 0.28), ww, wh); }
    }
  }
  // ice just cracked: two shards fall away
  function drawShards(g, z, x, y, w, h, u) {
    g.globalAlpha = G.al * (1 - u);
    g.fillStyle = G.tw[z] ? STONE : ICE;
    g.fillRect(x + w * 0.15 - u * w * 0.2, y + h * 0.2 + u * h * 0.4, w * 0.3, h * 0.25);
    g.fillRect(x + w * 0.55 + u * w * 0.2, y + h * 0.25 + u * h * 0.5, w * 0.3, h * 0.25);
    g.globalAlpha = G.al;
  }
  function emptyTile(g, x, y, w, h) {
    g.fillStyle = EMPTY;
    rr(g, x + 1.5, y + 1.5, w - 3, h - 3, w * 0.14);
    g.fillStyle = 'rgba(95,87,72,.12)';
    g.fillRect(x + w * 0.12, y + 1.5, w * 0.76, h * 0.08);
  }
  // a square of a cleared line: it waits for the wave, swells a little and shrinks away
  function drawWaiting(g, z, x, y, now) {   // the sweep has not reached it yet
    setBox(z, x, y, G.Z.w, G.Z.h, now);
    sq(g, BOX.x, BOX.y, BOX.w, BOX.h, G.wc[z]);
  }
  function drawWave(g, z, x, y, w, h, v) {
    const k = (1 + 0.5 * v) * (1 - v * v);
    sq(g, x + w * (1 - k) / 2, y + h * (1 - k) / 2, w * k, h * k, G.wc[z]);
  }
  function drawEmpty(g, z, x, y, w, h, now) {
    emptyTile(g, x, y, w, h);
    if (G.ice[z] === TOWER) { drawTower(g, x, y, w, h); return; }
    if (G.ice[z]) { drawIce(g, x, y, w, h); return; }
    const v = (now - G.wv[z]) / WAVE_MS;
    if (v <= 0) { drawWaiting(g, z, x, y, now); } else if (v < 1) { drawWave(g, z, x, y, w, h, v); }
    const u = (now - G.crk[z]) / 400;
    if (u >= 0 && u < 1) { drawShards(g, z, x, y, w, h, u); }
  }
  function drawCoin(g, x, y, w) {
    g.fillStyle = GOLD; g.beginPath(); g.arc(x, y, w * 0.2, 0, TAU); g.fill();
    g.fillStyle = '#b8862a'; g.beginPath(); g.arc(x, y, w * 0.09, 0, TAU); g.fill();
  }
  // a won block turns mine, from the middle out
  function drawTaken(g, z, x, y, now) {
    const c = G.cells[z], w = G.Z.w, h = G.Z.h, u = (now - G.res.t - 60 * Math.hypot(c[0] + 0.5 - G.nx / 2, c[1] + 0.5 - G.ny / 2)) / 260;
    if (u <= 0) { return false; }
    const k = u < 1 ? 0.6 + 0.4 * u + 0.18 * Math.sin(u * Math.PI) : 1;
    drawEmpty(g, z, x, y, w, h, now);
    sq(g, x + w * (1 - k) / 2, y + h * (1 - k) / 2, w * k, h * k, PC[(c[0] + c[1]) % PC.length]);
    return true;
  }
  const onTop = (z, now) => now < G.brk[z] || (landing(z, now) && (G.s[z] > 0 || now < G.wv[z]));
  // what a tile still above its square leaves to see: the ice or the tower it is about to break, the coin
  function underLate(g, z, x, y, w, h, now) {
    emptyTile(g, x, y, w, h);
    if (now < G.brk[z]) { if (G.tw[z]) { drawTower(g, x, y, w, h); } else { drawIce(g, x, y, w, h); } }
    if (G.gold[z] && falling(z, now)) { drawCoin(g, x + w / 2, y + h / 2, w); }
  }
  const falling = (z, now) => now < G.pop[z] + G.fall[z];
  function drawCells(g, now, Z) {
    const w = Z.w, h = Z.h, won = !!(G.res && G.res.won);
    let late = 0;
    for (let z = 0; z < G.n; z++) {
      const c = G.cells[z], x = Z.x + c[0] * w;
      let y = Z.y + c[1] * h;
      if (won && drawTaken(g, z, x, y, now)) { continue; }
      if (onTop(z, now)) { underLate(g, z, x, y, w, h, now); G.late[late++] = z; continue; }   // after the others: it comes down over them
      y += nudge(c, h, now);
      if (G.s[z]) { drawOwned(g, z, x, y, w, h, now); } else { drawEmpty(g, z, x, y, w, h, now); }
      if (G.gold[z]) { drawCoin(g, x + w / 2, y + h / 2, w); }
    }
    drawLate(g, now, Z, late);
  }
  function drawLate(g, now, Z, late) {
    const w = Z.w, h = Z.h;
    for (let k = 0; k < late; k++) {
      const z = G.late[k], c = G.cells[z], x = Z.x + c[0] * w, y = Z.y + c[1] * h;
      if (G.s[z]) { drawOwned(g, z, x, y, w, h, now); } else { drawWaiting(g, z, x, y, now); }
      if (G.gold[z] && !falling(z, now)) { drawCoin(g, BOX.x + BOX.w / 2, BOX.y + BOX.h / 2, w); }
    }
  }
  // the sweep: a soft bar runs from the closing square to both ends of the line, the tiles go behind it
  function drawSweeps(g, now, Z) {
    if (CALM) { return; }
    for (const s of SW) {
      const d = (now - s.t) / s.step, end = Math.max(s.from - s.lo, s.hi - s.from) + 1.5;
      if (d < 0 || d > end) { continue; }
      g.globalAlpha = G.al * 0.85 * Math.min(1, end - d);
      g.fillStyle = s.who === 1 ? GOLD : lt(rivalCol());
      if (s.from + d <= s.hi + 0.5) { sweepBar(g, s, s.from + d, Z); }
      if (s.from - d >= s.lo - 0.5) { sweepBar(g, s, s.from - d, Z); }
    }
    g.globalAlpha = G.al;
  }
  function sweepBar(g, s, p, Z) {
    if (s.ax) { rr(g, Z.x + s.at * Z.w - 2, Z.y + (p + 0.36) * Z.h, Z.w + 4, Z.h * 0.28, Z.h * 0.14); } else { rr(g, Z.x + (p + 0.36) * Z.w, Z.y + s.at * Z.h - 2, Z.w * 0.28, Z.h + 4, Z.w * 0.14); }
  }
  // crumbs from under a landed piece, to both sides of its lower edge
  function drawCrumbs(g, now, Z) {
    if (CALM) { return; }
    g.fillStyle = CREAM;
    for (const q of HITS) {
      const u = (now - q.t) / 320;
      if (u <= 0 || u >= 1) { continue; }
      g.globalAlpha = G.al * (1 - u);
      for (let k = 0; k < 6; k++) {
        const side = k % 2 ? 1 : -1, far = 0.25 + 0.2 * (k >> 1), s = Z.w * (0.13 - 0.02 * (k >> 1)) * (1 - 0.5 * u);
        g.fillRect(Z.x + (q.x + side * (q.w / 2 + far * u * (2 - u))) * Z.w - s / 2, Z.y + (q.by - 0.1 - 0.5 * far * Math.sin(u * Math.PI)) * Z.h - s / 2, s, s);
      }
    }
    g.globalAlpha = G.al;
  }
  // gene mirror: the line down the middle
  function drawMirror(g, Z) {
    const bw = Z.w * G.nx, bh = Z.h * G.ny;
    g.strokeStyle = 'rgba(42,85,102,.6)';
    g.lineWidth = 2;
    g.setLineDash([6, 6]);
    g.beginPath(); g.moveTo(Z.x + bw / 2, Z.y - 6); g.lineTo(Z.x + bw / 2, Z.y + bh + 6); g.stroke();
    g.setLineDash([]);
  }
  // gene fog: soft white blobs over the cloud's squares, sliding to the next square
  function drawCloud(g, now, Z) {
    const c = G.cl, e = M.ease(Math.min(1, (now - c.mt) / 450)), ci = c.pi + (c.i - c.pi) * e, cj = c.pj + (c.j - c.pj) * e;
    const x = Z.x + ci * Z.w, y = Z.y + cj * Z.h, w = c.w * Z.w, h = c.h * Z.h;
    g.globalAlpha = G.al * 0.9;
    g.fillStyle = '#b9c6c9';
    g.beginPath();
    g.arc(x + w * 0.5, y + h * 0.5, h * 0.5, 0, TAU);
    g.rect(x + w * 0.16, y + h * 0.62, w * 0.68, h * 0.4);
    g.fill();
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(x + w * 0.25, y + h * 0.58, h * 0.42, 0, TAU);
    g.arc(x + w * 0.5, y + h * 0.4, h * 0.5, 0, TAU);
    g.arc(x + w * 0.76, y + h * 0.6, h * 0.4, 0, TAU);
    g.rect(x + w * 0.2, y + h * 0.55, w * 0.6, h * 0.42);
    g.fill();
    g.globalAlpha = G.al;
  }
  function streak(g, Z, k, f, gu) {
    const bw = Z.w * G.nx, bh = Z.h * G.ny, dx = G.wind[0], dy = G.wind[1];
    if (dx) {
      const y = Z.y + bh * (0.15 + 0.7 * k / 3), x = Z.x + bw * f;
      g.moveTo(x, y); g.lineTo(x + dx * Z.w * (0.8 + gu), y);
    } else {
      const x = Z.x + bw * (0.15 + 0.7 * k / 3), y = Z.y + bh * f;
      g.moveTo(x, y); g.lineTo(x, y + dy * Z.h * (0.8 + gu));
    }
  }
  // gene wind: streaks along the way it blows, stronger in a gust
  function drawWind(g, now, Z) {
    const gu = Math.max(0, 1 - (now - G.gustT) / 900), ph = (now / 600) % 1;
    g.globalAlpha = G.al * (0.3 + 0.5 * gu);
    g.strokeStyle = 'rgba(42,85,102,.85)';
    g.lineWidth = 2;
    g.lineCap = 'round';
    g.beginPath();
    for (let k = 0; k < 4; k++) { streak(g, Z, k, (k / 4 + ph) % 1, gu); }
    g.stroke();
    g.globalAlpha = G.al;
  }
  function drawGenes(g, now, Z) {
    if (has('mirror')) { drawMirror(g, Z); }
    if (G.cl) { drawCloud(g, now, Z); }
    if (G.wind) { drawWind(g, now, Z); }
  }
  // the warm rim around the block while my pieces count double
  function drawFever(g, now, Z) {
    if (G.fever <= 0 || G.over) { return; }
    g.globalAlpha = G.al * 0.75;
    g.strokeStyle = GOLD;
    g.lineWidth = 5;
    g.strokeRect(Z.x - 6, Z.y - 6, Z.w * G.nx + 12, Z.h * G.ny + 12);
    g.globalAlpha = G.al;
  }
  // the rows and columns this spot would close light up before the piece is let go
  function ghostLines(g, Z) {
    if (drag.p.bomb) { return; }
    const q = drag.q;
    q.p = drag.p; q.i = drag.at[0]; q.j = drag.at[1];
    const n = closes(q, 1, true);
    if (n) { drawMarked(g, Z); }
    if (n > drag.n) { sfx('snap'); buzz(6); }
    drag.n = n;
  }
  function drawMarked(g, Z) {
    g.globalAlpha = G.al * 0.62;
    g.fillStyle = GOLD;
    for (let z = 0; z < G.n; z++) {
      if (!G.clr[z]) { continue; }
      G.clr[z] = 0;
      const c = G.cells[z];
      rr(g, Z.x + c[0] * Z.w + 1, Z.y + c[1] * Z.h + 1, Z.w - 2, Z.h - 2, Z.w * 0.14);
    }
  }
  function drawGhost(g, Z) {
    if (!drag || !drag.at) { return; }
    if (!fits(drag.p, drag.at[0], drag.at[1], 1)) { drag.at = near(); }   // the cloud moved over it, or the rival placed there
    if (!drag.at) { return; }
    ghostLines(g, Z);
    for (const c of drag.p.c) {
      const x = Z.x + (c[0] + drag.at[0]) * Z.w, y = Z.y + (c[1] + drag.at[1]) * Z.h;
      g.globalAlpha = 0.55 * G.al;
      g.fillStyle = dk(drag.p.col); rr(g, x + 1.5, y + 1.5, Z.w - 3, Z.h - 3, Z.w * 0.14);
      g.globalAlpha = 0.75 * G.al;
      g.fillStyle = drag.p.col; rr(g, x + 4.5, y + 4.5, Z.w - 9, Z.h - 9, Z.w * 0.11);
    }
    g.globalAlpha = G.al;
  }
  function drawTray(g, now, Z) {
    if (!mineNow() && !G.over && !G.hold) { g.globalAlpha = G.al * 0.6; }   // paler while the others play
    for (let k = 0; k < G.R.hand; k++) {
      const p = G.hand[k];
      if (p && !busy(p)) {
        const s = trayScale(p, Z);
        const bk = G.back && G.back.p === p ? (now - G.back.t) / 170 : 1;
        if (bk < 1) {   // let go over no good spot: it glides back
          const e = 1 - (1 - bk) * (1 - bk), ks = 1 + (s - 1) * e;
          piece(g, p, G.back.x + (slotX(k) - G.back.x) * e, G.back.y + (slotY() - G.back.y) * e, Z.w * ks, Z.h * ks);
        } else { piece(g, p, slotX(k), slotY(), Z.w * s, Z.h * s); }
      }
    }
    g.globalAlpha = G.al;
  }
  const ease2 = (u) => M.ease(Math.max(0, Math.min(1, u)));
  // the rival's hand rests under the HUD rows (score, clock + name, rule pictures), right of the board's top
  const restY = () => Math.max(M.H * 0.15, SAT + 112);
  function drawRival(g, now, Z) {
    const m = G.rmv;
    G.tire += ((G.over ? 0 : trail()) - G.tire) * 0.05;   // behind on points: the arm hangs lower and goes home slowly
    if (m) {   // in flight; a gust drifts it one square in the last part
      const t = (now - m.t) / m.d, u = ease2(t), wu = ease2((t - 0.55) / 0.45);
      G.rarm.x = m.x0 + (m.x1 - m.x0) * u + (m.x2 - m.x1) * wu;
      G.rarm.y = m.y0 + (m.y1 - m.y0) * u + (m.y2 - m.y1) * wu + Math.sin(u * Math.PI) * G.tire * Z.h * 0.6;
      piece(g, m.q.p, G.rarm.x, G.rarm.y, Z.w, Z.h);
    } else {
      const back = 0.08 * (1 - 0.6 * G.tire);
      G.rarm.x += (M.W * 0.86 - G.rarm.x) * back;
      G.rarm.y += (restY() + 18 * G.tire - G.rarm.y) * back;
    }
    const paused = G.solo || G.skip > 0;
    let c = rivalCol();
    if (G.boss && G.opp.kind !== 'robot') { c = BOSS; }
    arm(g, M.W + 6, restY() + M.H * 0.04, G.rarm.x, G.rarm.y, paused ? STOP : c, 1);
    drawFace(g, faceImg(G.rface), EL.x, EL.y, 40);
    drawHeld(g, Z);
  }
  // the pieces the rival holds, all of them in view, above the block on its side: what it can place next
  function drawHeld(g, Z) {
    if (G.solo) { return; }
    const y = Math.max(SAT + 118, Math.min(restY() + Z.h * 0.9, Z.y - 30));
    for (let k = 0; k < G.rh.length; k++) {
      const p = G.rh[k];
      if (p) { const c = Math.min(10, 32 / Math.max(p.w, p.h)); piece(g, p, M.W * (0.94 - 0.105 * k), y, c, c); }
    }
  }
  // the rows and columns the rival could complete with a piece it holds, as the board is now or as it would be with the piece
  // under my finger: a frame in its warning colour. It is where to close first or to get in the way
  function threatKey() { return G.thV * 1e6 + (drag && drag.at ? (G.hand.indexOf(drag.p) + 1) * 1e4 + (drag.at[1] + 2) * 100 + drag.at[0] + 2 : 0); }
  function findThreats() {
    G.thr.fill(0);
    G.thc.fill(0);
    G.thN = 0;
    if (G.solo || G.skip > 0 || G.left <= 1) { return; }   // it places nothing after this piece of mine
    const q = drag && drag.at ? { p: drag.p, i: drag.at[0], j: drag.at[1] } : null, u = q ? placed(q, 1) : [], gone = [];
    if (q && !q.p.bomb) { for (const z of fullBy(u).L) { gone.push(z, G.s[z]); } }
    for (let k = 0; k < gone.length; k += 2) { G.s[gone[k]] = 0; }
    for (const o of spotsOf(G.rh, 2)) { if (!o.p.bomb) { markThreats(o); } }
    undo(gone);
    undo(u);
  }
  function markThreats(o) {
    const v = placed(o, 2);
    for (let k = 0; k < v.length; k += 2) {
      const c = G.cells[v[k]];
      if (!G.thr[c[1]] && rowFull(c[1])) { G.thr[c[1]] = 1; G.thN++; }
      if (!G.thc[c[0]] && colFull(c[0])) { G.thc[c[0]] = 1; G.thN++; }
    }
    undo(v);
  }
  function frameLine(g, Z, ax, n) {
    let lo = 99, hi = -1;
    for (let k = 0; k < (ax ? G.ny : G.nx); k++) { if ((ax ? at(n, k) : at(k, n)) >= 0) { lo = Math.min(lo, k); hi = k; } }
    if (hi < 0) { return; }
    const x = Z.x + (ax ? n : lo) * Z.w, y = Z.y + (ax ? lo : n) * Z.h, w = (ax ? 1 : hi - lo + 1) * Z.w, h = (ax ? hi - lo + 1 : 1) * Z.h;
    g.beginPath();
    if (g.roundRect) { g.roundRect(x + 1.5, y + 1.5, w - 3, h - 3, Z.w * 0.16); } else { g.rect(x + 1.5, y + 1.5, w - 3, h - 3); }
    g.stroke();
  }
  if (typeof SD.thr !== 'number') { SD.thr = 0; }   // how often the frame has been explained
  function drawThreats(g, now, Z) {
    if (G.over || G.who !== 1 || G.auto) { return; }
    const key = threatKey();
    if (key !== G.thKey) { G.thKey = key; findThreats(); }
    if (!G.thN) { return; }
    g.strokeStyle = HOT;
    g.lineWidth = 3;
    for (let y = 0; y < G.ny; y++) { if (G.thr[y]) { frameLine(g, Z, 0, y); } }
    for (let x = 0; x < G.nx; x++) { if (G.thc[x]) { frameLine(g, Z, 1, x); } }
    if (SD.thr < 4 && !drag && !G.said.thr && now - G.turnAt > 500) {
      G.said.thr = 1;
      SD.thr++;
      float(T('El rival puede completar la línea marcada', 'The rival can complete the marked line', 'O rival pode completar a linha marcada'), M.W / 2, Z.y + Z.h * G.ny + 26, HOT);
    }
  }
  function drawMine(g, now, Z) {
    if (G.mv) {
      const m = G.mv, u = ease2((now - m.t) / m.d);
      G.arm.x = m.x0 + (m.x1 - m.x0) * u;
      G.arm.y = m.y0 + (m.y1 - m.y0) * u;
      piece(g, m.q.p, G.arm.x, G.arm.y, Z.w, Z.h);
    } else if (drag) {
      const u = Math.min(1, (now - drag.t) / 90), e = 1 - (1 - u) * (1 - u), s = 0.7 + 0.3 * e;   // up to the finger in 90 ms, then exactly with it
      G.arm.x = drag.sx + (drag.x - drag.sx) * e;
      G.arm.y = drag.sy + (drag.y - drag.sy) * e;
      piece(g, drag.p, G.arm.x, G.arm.y, Z.w * s, Z.h * s);
    } else if (G.pend) {   // let go a moment before my turn: it waits over its place
      const q = G.pend.q;
      G.arm.x = Z.x + (q[0] + G.pend.d.p.w / 2) * Z.w;
      G.arm.y = Z.y + (q[1] + G.pend.d.p.h / 2) * Z.h;
      g.globalAlpha = G.al * 0.75;
      piece(g, G.pend.d.p, G.arm.x, G.arm.y, Z.w, Z.h);
      g.globalAlpha = G.al;
    } else if (now - G.press.t < DROP_MS + 60) {   // it follows the piece down
      const u = Math.max(0, Math.min(1, (now - G.press.t) / DROP_MS));
      G.arm.x += (G.press.x - G.arm.x) * u * u;
      G.arm.y += (G.press.y - G.arm.y) * u * u;
    } else {
      G.arm.x += (M.W * 0.1 - G.arm.x) * 0.1;
      G.arm.y += (M.H * 0.7 - G.arm.y) * 0.1;
    }
    arm(g, -6, M.H * 0.97, G.arm.x, G.arm.y, ME_ARM, -1);
    if (!G.tag) { drawFace(g, faceImg(G.mface), EL.x, EL.y, 36); }   // in a tag duel my robot's face is on its own arm
  }
  // my robot in a tag duel: its two pieces rest top left, its arm comes from the left edge (my side's teal)
  function drawTag(g, now, Z) {
    const t = G.tag;
    if (!t) { return; }
    const ry = restY();
    if (t.mv) {
      const u = ease2((now - t.mv.t) / t.mv.d);
      t.x = t.mv.x0 + (t.mv.x1 - t.mv.x0) * u;
      t.y = t.mv.y0 + (t.mv.y1 - t.mv.y0) * u;
      piece(g, t.mv.q.p, t.x, t.y, Z.w, Z.h);
    } else {
      t.x += (M.W * 0.14 - t.x) * 0.08;
      t.y += (ry - t.y) * 0.08;
    }
    for (let k = 0; k < t.hand.length; k++) {
      const p = t.hand[k];
      if (p && !tagOpen()) { piece(g, p, M.W * (0.08 + 0.13 * k), Math.max(SAT + 96, Math.min(ry + Z.h * 0.9, Z.y - 28)), 13, 13); }   // above the block, never on it
    }
    arm(g, -6, ry + M.H * 0.04, t.x, t.y, ME_GROW, -1);
    drawFace(g, faceImg(G.mface), EL.x, EL.y, 40);
  }
  // the tag toggle until the first piece lands: «Con tu robot ×1.5» lit when on
  function drawTagPill(g) {
    if (!tagOpen()) { return; }
    const r = tagRect();
    g.fillStyle = G.tag ? ME_GROW : CHIP; rr(g, r.x, r.y, r.w, r.h, 8);
    g.font = F16; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = CREAM;
    g.fillText((G.tag ? '✓ ' : '+ ') + T('Con tu robot', 'With your robot'), r.x + r.w / 2, r.y + r.h / 2, r.w - 10);
  }
  // a tug of war: my share of all the points so far; past the middle mark the block is mine
  function drawBar(g, now, top) {
    const W = M.W, x0 = 74, x1 = W - 130, bh = 14, by = top + 15, bw = x1 - x0, share = G.a + G.b > 0 ? G.a / (G.a + G.b) : 0.5;
    G.ua += (share - G.ua) * 0.15;
    g.fillStyle = rivalCol(); rr(g, x0, by, bw, bh, 4);
    g.fillStyle = ME_BAR; rr(g, x0, by, bw * G.ua, bh, 4);
    g.fillStyle = CREAM; g.fillRect(x0 + bw / 2 - 1, by - 3, 2, bh + 6);
    if (G.left <= 2 && G.ready && !G.over) {   // the last two rounds: how far ahead or behind
      const d = G.a - G.b;
      if (d !== G.gd) { G.gd = d; G.gs = d > 0 ? '+' + d : String(d).replace('-', '−'); }
      g.font = F22; g.textAlign = 'center'; g.textBaseline = 'middle';
      olText(g, G.gs, x0 + bw * Math.max(0.12, Math.min(0.88, G.ua)), by + bh / 2, d > 0 ? ME_TXT : HOT);
    }
    // the scores, with a small bump when points fly in
    const ka = 1 + 0.22 * Math.max(0, 1 - (now - G.pa) / 260), kb = 1 + 0.22 * Math.max(0, 1 - (now - G.pb) / 260);
    g.font = F30; g.textBaseline = 'middle';
    g.save(); g.translate(14, by + bh / 2); g.scale(ka, ka); g.textAlign = 'left'; olText(g, G.ta, 0, 0, ME_TXT); g.restore();
    g.save(); g.translate(W - 70, by + bh / 2); g.scale(kb, kb); g.textAlign = 'right'; olText(g, G.tb, 0, 0, lt(rivalCol())); g.restore();
  }
  // how many pieces I have left, under the bar: the duel's only clock
  function drawLeft(g, top) {
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = F30;
    olText(g, G.leftS, M.W / 2, top + 48, G.left <= 2 ? GOLD : CREAM);
    g.font = F14;
    olText(g, G.left === 1 ? T('pieza', 'piece left', 'peça') : T('piezas', 'pieces left', 'peças'), M.W / 2, top + 69, CREAM);
  }
  // a street run's dots, left of the pieces left
  function drawMult(g, top) {
    if (!RUN) { return; }
    if (!G.runS) { G.runS = runDots(); }
    g.font = F18; g.textAlign = 'left'; g.textBaseline = 'middle';
    olText(g, G.runS, 14, top + 58, GOLD, M.W / 2 - 60);
  }
  // the city's marks on this board, as small pictures (next to the genes' stickers)
  function modIcon(g, id, x, y, r) {
    if (id === 'lm') { drawCoin(g, x, y, r * 4); return; }
    if (id === 'tall') { drawTower(g, x - r, y - r, r * 2, r * 2); return; }
    if (id === 'turns') { sq(g, x - r, y - r * 0.45, r * 0.95, r * 0.95, PC[0]); sq(g, x + r * 0.05, y - r * 0.45, r * 0.95, r * 0.95, HOT); return; }
    if (id === 'close') { for (let k = 0; k < 4; k++) { sq(g, x - r + k * r * 0.5, y - r * 0.28, r * 0.5, r * 0.55, k === 2 ? HOT : PC[0]); } return; }
    g.fillStyle = ME_GROW;
    if (id === 'big') { rr(g, x - r * 0.8, y - r * 0.8, r * 1.6, r * 1.6, r * 0.3); return; }
    const s = r * 0.7;
    for (let k = 0; k < 4; k++) { rr(g, x - r * 0.85 + (k % 2) * r, y - r * 0.85 + Math.trunc(k / 2) * r, s, s, s * 0.25); }
  }
  function drawMarks(g, now, top) {
    const n = G.on.length, nm = G.mods.length, all = n + nm, x0 = M.W / 2 - (all - 1) / 2 * 34;
    if (n && M.rules && M.rules.icon) { for (let i = 0; i < n; i++) { M.rules.icon(g, G.on[i], x0 + i * 34, top + 100, 13 * swell(G.on[i], now)); } }
    for (let i = 0; i < nm; i++) { modIcon(g, G.mods[i], x0 + (n + i) * 34, top + 100, 11); }
  }
  function drawHud(g, now) {
    const top = SAT + 12, W = M.W;
    drawBar(g, now, top);
    drawLeft(g, top);
    drawMarks(g, now, top);   // the genes of this duel and the city's marks, as small pictures under the pieces left
    drawMult(g, top);
    // who the rival is: grey says it is the machine; a player's robot shows the nickname in its colour
    if (!G.rname) { G.rname = rivalName(G.opp) + (G.opp.kind !== 'grey' && G.opp.lvl ? T(', nivel ', ', level ', ', nível ') + G.opp.lvl : ''); }
    g.font = F16; g.textAlign = 'right';
    const mw = Math.max(60, W / 2 - 74), im = faceImg(G.rface);
    if (!G.rnameW && G.opp.kind === 'guardian' && g.measureText(G.rname).width > mw) { G.rname = rivalName(G.opp).replace(/^Guardi[áã]o?n? de | guardian$/, ''); }   // its crowned face already says guardian: the name alone, not squeezed
    olText(g, G.rname, W - 14, top + 58, lt(rivalCol()), mw);
    if (im) {
      if (!G.rnameW) { G.rnameW = Math.min(mw, g.measureText(G.rname).width); }
      drawFace(g, im, W - 14 - G.rnameW - 18, top + 58, 30);
    }
  }
  function drawFloats(g, now) {
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (const f of FL) {
      const u = (now - f.t) / f.ms;
      if (f.t < 0 || u < 0) { continue; }
      if (u >= 1) { f.t = -1; continue; }
      g.globalAlpha = G.al * (u < 0.7 ? 1 : (1 - u) / 0.3);
      g.font = f.big ? F30 : F22;
      if (f.big && g.measureText(f.s).width > M.W - 20) { g.font = F22; }
      if (g.measureText(f.s).width > M.W - 20) { g.font = F16; }
      const hw = Math.min(M.W - 20, g.measureText(f.s).width) / 2 + 10;
      olText(g, f.s, Math.max(hw, Math.min(M.W - hw, f.x)), f.y - u * 44, f.col, M.W - 20);
    }
    g.globalAlpha = G.al;
  }
  // the squares of a cleared line fly to their owner's score
  function drawFlyers(g, now) {
    const by = SAT + 34, s = Math.max(6, G.Z.w * 0.42);
    for (const f of FY) {
      const u = (now - f.t) / 520;
      if (f.t < 0 || u < 0) { continue; }
      if (u >= 1) {
        f.t = -1;
        if (f.side === 1) { G.pa = now; } else { G.pb = now; }
        continue;
      }
      const e = M.ease(u), tx = f.side === 1 ? 30 : M.W - 86, x = f.x0 + (tx - f.x0) * e, y = f.y0 + (by - f.y0) * e - Math.sin(u * Math.PI) * 40, k = s * (1 - 0.5 * u);
      g.fillStyle = f.col;
      g.fillRect(x - k / 2, y - k / 2, k, k);
    }
  }
  function introLine(g, id, px, y, pw) {
    const RU = M.rules || {};
    if (RU.icon) { RU.icon(g, id, px + 30, y, 18); }
    const tw = pw - 70;
    g.font = F18; g.fillStyle = INK_T; g.fillText(RU.name ? RU.name(id) : id, px + 56, y - 9, tw);
    g.font = F14; g.fillStyle = MUTE; g.fillText(RU.text ? RU.text(id) : '', px + 56, y + 12, tw);
  }
  // the first seconds: who, what it pays and the rules of this duel, plain, over the board; gone on the first pick
  function introRows() { return G.fresh + (G.headN ? 1 : 0) + (G.boss ? 1 : 0) + (G.opp.revenge ? 1 : 0) + (G.prize ? 1 : 0) + (RUN ? 1 : 0) + (G.tag ? 1 : 0); }
  function modLine(g, id, px, y, pw) {
    const tw = pw - 70, t = MODS[id];
    modIcon(g, id, px + 30, y, 15);
    g.font = F18; g.fillStyle = INK_T; g.fillText(t[0], px + 56, y - 9, tw);
    g.font = F14; g.fillStyle = MUTE; g.fillText(t[1], px + 56, y + 12, tw);
  }
  function bossName() {
    if (G.opp.jefe) { return T('Jefe de la ciudad', 'City boss'); }
    if (G.opp.kind === 'guardian' && G.opp.nick) { return G.opp.nick; }
    return (G.k.names && G.k.names[0]) || T('Edificio famoso', 'Famous building');
  }
  function introHead(g, px, y, pw) {
    const tw = pw - (G.rface ? 100 : 32);
    let yy = y;
    if (RUN) {
      g.font = F22; g.fillStyle = GOLD_D; g.fillText(T('Calle: manzana ' + (RUN.i + 1) + ' de ' + RUN.ks.length, 'Street: block ' + (RUN.i + 1) + ' of ' + RUN.ks.length, 'Rua: quarteirão ' + (RUN.i + 1) + ' de ' + RUN.ks.length), px + 16, yy - 8, tw);
      g.font = F14; g.fillStyle = MUTE; g.fillText(runDots(), px + 16, yy + 13, tw);
      yy += 52;
    }
    if (G.tag) {
      g.font = F22; g.fillStyle = TEAL_D; g.fillText(T('Tu robot juega contigo', 'Your robot plays with you'), px + 16, yy - 8, tw);
      g.font = F14; g.fillStyle = MUTE; g.fillText(T('El rival pone dos piezas por turno', 'The rival places two pieces a turn', 'O rival coloca duas peças por vez'), px + 16, yy + 13, tw);
      yy += 52;
    }
    if (G.opp.revenge) {
      g.font = F22; g.fillStyle = RED; g.fillText(T('Venganza', 'Revenge'), px + 16, yy, tw);
      yy += 52;
    }
    if (G.boss) {
      g.font = F22; g.fillStyle = GOLD_D; g.fillText(bossName(), px + 16, yy - 8, tw);
      g.font = F14; g.fillStyle = MUTE; g.fillText(T('Juega mejor que los demás', 'It plays better than the others', 'Joga melhor que os outros'), px + 16, yy + 13, tw);
      yy += 52;
    }
    if (G.headN) {
      g.font = F22; g.fillStyle = INK_T; g.fillText(T('Manzana defendida', 'Defended block', 'Quarteirão defendido'), px + 16, yy - 8, tw);
      g.font = F14; g.fillStyle = MUTE; g.fillText(G.headN === 1 ? T('El rival empieza con 1 casilla puesta', 'The rival starts with 1 square placed', 'O rival começa com 1 casa colocada')
        : T('El rival empieza con ' + G.headN + ' casillas puestas', 'The rival starts with ' + G.headN + ' squares placed', 'O rival começa com ' + G.headN + ' casas colocadas'), px + 16, yy + 13, tw);
      yy += 52;
    }
    if (G.prize) {
      drawCoin(g, px + 30, yy, 70);
      g.font = F22; g.fillStyle = GOLD_D; g.fillText('+' + G.prize, px + 56, yy, tw - 40);
      yy += 52;
    }
    return yy;
  }
  function drawIntro(g, now, Z) {
    const rows = introRows() || (G.rface ? 1 : 0), left = G.introTo - now;
    if (left <= 0 || G.over || G.ftue || G.placed || drag || !rows) { return; }
    const a = Math.min(1, left / 250), pw = Math.min(M.W - 32, 420), ph = 22 + rows * 52, px = (M.W - pw) / 2, py = Z.y + Z.h * G.ny / 2 - ph / 2;
    g.globalAlpha = G.al * a * 0.96;
    g.fillStyle = RIM; rr(g, px, py, pw, ph + 4, 14);
    g.fillStyle = PANEL; rr(g, px + 2, py + 2, pw - 4, ph - 2, 12);
    g.globalAlpha = G.al * a; g.textAlign = 'left'; g.textBaseline = 'middle';
    drawFace(g, faceImg(G.rface), px + pw - 36, py + 37, 52);   // who you fight: the owner robot's face, the landmark's boss
    let y = introHead(g, px, py + 37, pw);
    for (const id of G.tell) { ruleLine(g, id, px, y, pw); y += 52; }
    g.globalAlpha = G.al;
  }
  function ruleLine(g, id, px, y, pw) { if (MODS[id]) { modLine(g, id, px, y, pw); } else { introLine(g, id, px, y, pw); } }
  // a tap on a rule's picture: its name and its line under the pictures for 3 s, the duel goes on
  const HELP_MS = 3000;
  function drawHelp(g, now) {
    const left = G.helpTo - now;
    if (left <= 0 || G.over) { return; }
    const pw = Math.min(M.W - 24, 420), px = (M.W - pw) / 2, py = SAT + 132, a = Math.min(1, left / 250);
    g.globalAlpha = G.al * a;
    g.fillStyle = RIM; rr(g, px, py, pw, 60, 14);
    g.fillStyle = PANEL; rr(g, px + 2, py + 2, pw - 4, 54, 12);
    g.textAlign = 'left'; g.textBaseline = 'middle';
    ruleLine(g, G.help, px, py + 29, pw);
    g.globalAlpha = G.al;
  }
  function finger(g, x, y) {
    g.fillStyle = CREAM; g.strokeStyle = '#1c2627'; g.lineWidth = 2;
    g.beginPath(); g.arc(x + 10, y + 26, 16, 0, TAU); g.fill(); g.stroke();
    g.beginPath();
    if (g.roundRect) { g.roundRect(x + 2, y + 4, 14, 30, 7); } else { g.rect(x + 2, y + 4, 14, 30); }
    g.fill(); g.stroke();
  }
  // FTUE: a hand shows the drag from the tray to a good spot, again and again, until the first piece lands
  function drawHint(g, now, Z) {
    if (G.ftue && G.placed && !G.ln[1] && G.ready && !G.over && !drag) {   // the second thing to learn, until it happens
      g.font = F18; g.textAlign = 'center'; g.textBaseline = 'middle';
      olText(g, T('Completa una fila y ganas todas sus casillas', 'Complete a row and win all its squares', 'Complete uma fila e ganhe todas as casas'), M.W / 2, hintY(), CREAM, M.W - 24);
      return;
    }
    if (!G.ftue || G.placed || drag || !G.hint || !G.ready) { return; }
    const q = G.hint.q, cyc = ((now - G.t0) % 1900) / 1900, x0 = slotX(G.hint.k), y0 = slotY(), u = ease2((cyc - 0.15) / 0.6);
    const x = x0 + (Z.x + (q.i + q.p.w / 2) * Z.w - x0) * u, y = y0 + (Z.y + (q.j + q.p.h / 2) * Z.h - y0) * u, a = cyc < 0.85 ? 1 : (1 - cyc) / 0.15;
    g.globalAlpha = G.al * a * 0.5;
    const s0 = trayScale(q.p, Z), s = s0 + (1 - s0) * u;   // it grows on its way up, as a real one
    piece(g, q.p, x, y, Z.w * s, Z.h * s);
    g.globalAlpha = G.al * a;
    finger(g, x, y);
    g.globalAlpha = G.al;
    g.font = F22; g.textAlign = 'center'; g.textBaseline = 'middle';
    olText(g, T('Arrastra una pieza a la manzana', 'Drag a piece onto the block'), M.W / 2, hintY(), CREAM, M.W - 24);
  }
  function star(g, x, y, r) {
    g.beginPath();
    for (let k = 0; k < 10; k++) {
      const a = -Math.PI / 2 + k * Math.PI / 5, q = k % 2 ? r * 0.45 : r;
      if (k) { g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } else { g.moveTo(x + Math.cos(a) * q, y + Math.sin(a) * q); }
    }
    g.closePath();
    g.fill();
    g.stroke();
  }
  // one star every 250 ms, each with a small pop; the empty ones stay pale
  function drawStars(g, dt, cx, cy) {
    g.lineWidth = 2;
    g.strokeStyle = GOLD_D;
    for (let k = 0; k < 3; k++) {
      const u = Math.max(0, Math.min(1, (dt - 150 - k * 180) / 200)), on = k < G.stars && u > 0, s = on ? 1 + 0.35 * Math.sin(u * Math.PI) : 1;
      g.fillStyle = on ? GOLD : EMPTY;
      star(g, cx + (k - 1) * 34, cy, 13 * s);
    }
  }
  // a K.O. or a plain win
  function winWord() {
    if (G.ko) { return T('¡K.O.!', 'K.O.!', 'Nocaute!'); }
    return T('¡Has ganado!', 'You win!', 'Você ganhou!');
  }
  // squares in the pieces' colours fall behind the card; every place comes from k and the time, nothing is kept
  const RAIN = [...PC, GOLD, HOT], RAIN_N = 40;
  function drawRain(g, dt) {
    if (dt > 2000) { return; }
    g.globalAlpha = G.al * Math.min(1, (2000 - dt) / 400);
    for (let k = 0; k < RAIN_N; k++) {
      const a = (k * 0.7549) % 1, b = (k * 0.5698) % 1, t = (dt - b * 500) / 1000;
      if (t < 0) { continue; }
      const x = M.W * a + Math.sin(t * 4 + k) * 14, y = -20 + t * M.H * (0.45 + 0.3 * b) + t * t * 60, s = 7 + 6 * b;
      g.fillStyle = RAIN[k % RAIN.length];
      g.fillRect(x, y, s, s * (0.35 + 0.65 * Math.abs(Math.cos(t * 5 + k))));
    }
    g.globalAlpha = G.al;
  }
  function drawResult(g, now, Z) {
    if (!G.res || !G.res.won) { return; }
    drawRain(g, now - G.res.t);
    const u = Math.min(1, (now - G.res.t) / 350), cx = M.W / 2, cy = Z.y + Z.h * G.ny / 2, s = 0.7 + 0.3 * M.ease(u);
    g.globalAlpha = G.al * u;
    g.fillStyle = RIM; rr(g, cx - 150, cy - 62, 300, 138, 18);
    g.fillStyle = PANEL; rr(g, cx - 148, cy - 60, 296, 130, 16);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.save(); g.translate(cx, cy - 18); g.scale(s, s); g.font = F56; olText(g, winWord(), 0, 0, GOLD, 270); g.restore();
    drawStars(g, now - G.res.t, cx, cy + 22);
    g.font = F18; g.fillStyle = INK_T; g.fillText(G.ta + ' – ' + G.tb, cx, cy + 48);
    g.globalAlpha = G.al;
  }
  // ---------------- boosters, bottom middle: the hammer breaks 3 rival squares, the freeze makes the rival miss its next turn. Once
  // each a duel; paid in coins, or one a duel free with a short ad when the coins are short ----------------
  const BOOSTS = ['hammer', 'freeze'], BCOST = { hammer: 40, freeze: 30 }, HAMMER_N = 3;
  let COINS = -1;
  M.on('coins', (e) => { if (e && Number.isFinite(Number(e.total))) { COINS = Number(e.total); } });
  M.on('duel:start', () => { COINS = -1; });   // coins bought on the map since the last duel
  function coinsNow() {
    if (COINS < 0) { try { COINS = Number(M.coins ? M.coins() : 0) || 0; } catch (e) { M.report('coins', e); COINS = 0; } }
    return COINS;
  }
  const boostOn = () => !G.ftue && !G.opp.practice && !G.over && G.ready;
  const cost = (id) => Math.max(0, Math.trunc(Number((M.duel.cfg.boost || {})[id]) || BCOST[id]));   // HQ city.duel.boost.<id>
  const BR = { x: 0, y: 0, r: 22 };
  function boostAt(i) {
    BR.x = Math.min(M.W / 2, M.W - 196) + (i - (BOOSTS.length - 1) / 2) * 64;
    BR.y = M.H - SAB - 33;
    return BR;
  }
  function hammerIcon(g, x, y, r) {
    g.fillStyle = '#d9cfb9'; g.fillRect(x - r * 0.12, y - r * 0.2, r * 0.24, r * 0.85);
    g.fillStyle = '#8f8068'; rr(g, x - r * 0.55, y - r * 0.6, r * 1.1, r * 0.45, r * 0.12);
  }
  function freezeIcon(g, x, y, r) {
    g.strokeStyle = ICE; g.lineWidth = Math.max(2, r * 0.14); g.lineCap = 'round';
    g.beginPath();
    for (let k = 0; k < 3; k++) {
      const a = k * Math.PI / 3, dx = Math.cos(a) * r * 0.62, dy = Math.sin(a) * r * 0.62;
      g.moveTo(x - dx, y - dy); g.lineTo(x + dx, y + dy);
    }
    g.stroke();
  }
  function priceTag(g, id, x, y) {
    if (G.used[id]) { olText(g, '✓', x, y, ME_TXT); return; }
    const c = cost(id), adOk = !G.adBoost && !!(M.B && M.B.rewarded);
    olText(g, coinsNow() >= c || !adOk ? String(c) : '▶', x, y, GOLD);
  }
  function drawBoosts(g) {
    if (!boostOn()) { return; }
    g.font = F14; g.textAlign = 'center'; g.textBaseline = 'middle';
    let i = 0;
    for (const id of BOOSTS) {
      const b = boostAt(i++), used = !!G.used[id];
      g.globalAlpha = G.al * (used ? 0.45 : 1);
      g.fillStyle = dk(CHIP); g.beginPath(); g.arc(b.x, b.y + 3, b.r, 0, TAU); g.fill();
      g.fillStyle = CHIP; g.beginPath(); g.arc(b.x, b.y, b.r, 0, TAU); g.fill();
      if (id === 'hammer') { hammerIcon(g, b.x, b.y + 2, b.r * 0.8); } else { freezeIcon(g, b.x, b.y, b.r * 0.8); }
      priceTag(g, id, b.x + b.r * 0.8, b.y - b.r * 0.85);
    }
    g.globalAlpha = G.al;
  }
  function inBoost(e) {
    if (!boostOn()) { return -1; }
    for (let i = 0; i < BOOSTS.length; i++) {
      const b = boostAt(i);
      if (Math.hypot(e.clientX - b.x, e.clientY - b.y) <= b.r + 8) { return i; }
    }
    return -1;
  }
  // the hammer takes the rival's most valuable squares (gold first, then the golden end's)
  function hammer(now) {
    let n = 0;
    for (let k = 0; k < HAMMER_N; k++) {
      let best = -1, bv = 0;
      for (let z = 0; z < G.n; z++) {
        if (G.s[z] === 2 && value(z) > bv) { bv = value(z); best = z; }
      }
      if (best < 0) { break; }
      G.s[best] = 0; G.x2[best] = 0; G.pop[best] = now; G.crk[best] = now;
      n++;
    }
    const c = cellXY(G.nx / 2 - 0.5, G.ny / 2 - 0.5);
    float(n ? T('Casillas que pierde el rival: ', 'Squares the rival loses: ', 'Casas que o rival perde: ') + n : T('El rival no tiene casillas', 'The rival has no squares', 'O rival não tem casas'), c[0], c[1], HOT, true);
    sfx('boom');
    score();
    G.dirty = true;
  }
  const noMoreTurns = () => G.solo || G.left <= 1 + G.skip;   // the rival has no turn left to miss
  function freeze() {
    G.skip++;
    G.thV++;
    const c = cellXY(G.nx / 2 - 0.5, G.ny / 2 - 0.5);
    float(T('El rival pierde su próximo turno', 'The rival misses its next turn', 'O rival perde a próxima vez'), c[0], c[1], ICE, true);
    sfx('ice');
  }
  function applyBoost(g0, id) {
    if (G !== g0 || G.over) { return; }
    G.used[id] = 1;
    const now = performance.now();
    touched(now);
    if (id === 'hammer') { hammer(now); } else { freeze(); }
    if (G.hold) { begin(now); }   // a booster is a first touch too
    M.emit('duel:boost', { id, k: G.k });
    M.kick();
  }
  // the video is over: every timer moves on by its length before anything new starts
  function adBack(g0) {
    g0.adWait = 0;
    if (G !== g0 || G.over) { return; }
    const now = performance.now();
    shiftTimers(now - G.last);
    G.last = now;
  }
  function boostAd(g0, id) {
    g0.adWait = performance.now();   // the duel stands still while the video loads and plays (step)
    try {
      M.B.rewarded((ok) => {
        adBack(g0);
        if (ok && G === g0) { G.adBoost = true; applyBoost(g0, id); }
      }, 'duel_' + id);
    } catch (e) { adBack(g0); M.report('rewarded', e); }
  }
  function useBoost(i) {
    const id = BOOSTS[i];
    if (G.used[id]) { sfx('nope'); return; }
    if (id === 'hammer' && !G.s.includes(2)) {
      float(T('El rival no tiene casillas', 'The rival has no squares', 'O rival não tem casas'), M.W / 2, G.Z.y + G.Z.h * G.ny / 2, CREAM);
      return;
    }
    if (id === 'freeze' && noMoreTurns()) {   // nothing to stop any more: nothing to pay
      float(T('Al rival ya no le quedan turnos', 'The rival has no turns left', 'O rival não tem mais vezes'), M.W / 2, G.Z.y + G.Z.h * G.ny / 2, CREAM);
      return;
    }
    const c = cost(id), g0 = G;
    if (coinsNow() >= c && M.spend && M.spend(c, 'duel_' + id)) { applyBoost(g0, id); return; }
    if (!G.adBoost && M.B && M.B.rewarded) { boostAd(g0, id); return; }
    sfx('nope');
    if (M.money && M.money.offer) { M.money.offer('short', { need: c - coinsNow() }); }
  }
  // two pieces in a row that complete a line make the next two count double: how far I am, bottom left; then, how many are left
  function drawMeter(g, now) {
    const left = G.fever, n = Math.min(1, G.combo[1]);
    if (G.over || (left <= 0 && !n)) { return; }
    const x = 14, y = M.H - SAB - 33;
    g.font = F14; g.textAlign = 'left'; g.textBaseline = 'middle';
    olText(g, T('Puntos dobles', 'Double points', 'Pontos em dobro'), x, y - 10, left > 0 ? HOT : CREAM);
    g.fillStyle = CHIP; rr(g, x, y + 2, 78, 10, 5);
    g.fillStyle = HOT; rr(g, x, y + 2, 78 * (left > 0 ? left / FEVER_N : n / 2), 10, 5);
  }
  // autoplay chip, bottom right, once your robot has seen 30 moves
  function chipRect() { return { x: M.W - 128, y: M.H - SAB - 54, w: 116, h: 42 }; }
  function robotReady() {
    try { return !!(M.robot && M.robot.ready && M.robot.ready()); } catch (e) { M.report('robot.ready', e); return false; }
  }
  function drawChip(g) {
    G.chip = !G.over && robotReady();
    if (!G.chip) { return; }
    if (!G.chipS) { const rm = robotMe(); const ac = Math.round(((rm && rm.acc) || 0) * 100); G.chipS = 'Robot' + (ac ? ' ' + ac + ' %' : ''); }
    const r = chipRect();
    g.fillStyle = G.auto ? ME_GROW : CHIP; rr(g, r.x, r.y, r.w, r.h, 8);
    g.font = F16; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = CREAM;
    g.fillText(G.chipS, r.x + r.w / 2, r.y + r.h / 2);
  }
  function draw(g, now) {
    if (!G || !M.C) { return false; }
    const al = 1 - Math.sin(M.cam.t) / Math.sin(0.92);
    if (al < 0.05) { return true; }
    G.al = al;
    const Z = geo();
    if (!(Z.w > 3 && Z.h > 3)) { return true; }   // the camera still turned: the block's corners cross over
    g.globalAlpha = al;
    footprints(g);
    drawCells(g, now, Z);
    drawSweeps(g, now, Z);
    drawCrumbs(g, now, Z);
    drawGenes(g, now, Z);
    drawFever(g, now, Z);
    drawThreats(g, now, Z);
    drawGhost(g, Z);
    drawTray(g, now, Z);
    drawRival(g, now, Z);
    drawTag(g, now, Z);
    drawMine(g, now, Z);
    drawHud(g, now);
    drawFlyers(g, now);
    drawFloats(g, now);
    drawIntro(g, now, Z);
    drawHelp(g, now);
    drawHint(g, now, Z);
    drawResult(g, now, Z);
    drawChip(g);
    drawTagPill(g);
    drawBoosts(g);
    drawMeter(g, now);
    g.globalAlpha = 1;
    return true;
  }

  // ---------------- input ----------------
  function near() {
    const Z = G.Z, fx = (drag.x - drag.p.w / 2 * Z.w - Z.x) / Z.w, fy = (drag.y - drag.p.h / 2 * Z.h - Z.y) / Z.h, i = Math.round(fx), j = Math.round(fy);
    let b = null, bd = 1.3;
    for (let k = 0; k < 9; k++) {
      const a = (k % 3) - 1, e = Math.trunc(k / 3) - 1, d = Math.hypot(fx - i - a, fy - j - e);
      if (d < bd && fits(drag.p, i + a, j + e, 1)) { bd = d; b = [i + a, j + e]; }
    }
    return b;
  }
  function track(e) {
    const Z = G.Z;
    drag.x = e.clientX;
    drag.y = e.clientY - (e.pointerType === 'touch' ? drag.p.h * Z.h / 2 + 44 : 0);
    drag.at = near();
    if (drag.path.length < 120) { drag.path.push([Math.round(performance.now() - drag.t), Number(((drag.x - Z.x) / Z.w).toFixed(2)), Number(((drag.y - Z.y) / Z.h).toFixed(2))]); }
  }
  function inChip(e) {
    if (!G.chip) { return false; }
    const r = chipRect();
    return e.clientX >= r.x && e.clientX <= r.x + r.w && e.clientY >= r.y && e.clientY <= r.y + r.h;
  }
  // a tap on a rule's picture under the clock says what it does (the duel goes on)
  function markTap(e) {
    const all = G.on.length + G.mods.length, y = SAT + 112;
    if (!all || Math.abs(e.clientY - y) > 22) { return false; }
    const i = Math.round((e.clientX - M.W / 2) / 34 + (all - 1) / 2);
    if (i < 0 || i >= all) { return false; }
    const id = i < G.on.length ? G.on[i] : G.mods[i - G.on.length];
    G.help = id;
    G.helpTo = performance.now() + HELP_MS;
    M.kick();
    return true;
  }
  function nearestSlot(x) {
    let best = -1, bd = 1e9;
    for (let k = 0; k < G.R.hand; k++) {
      const d = Math.abs(slotX(k) - x);
      if (G.hand[k] && d < bd) { bd = d; best = k; }
    }
    return best;
  }
  // the buttons drawn on the duel's canvas: tag toggle, boosters, robot chip, rule pictures
  function tapped(e) {
    if (inTag(e)) { setTag(!G.tag); sfx('pick'); M.kick(); return true; }
    const bi = inBoost(e);
    if (bi >= 0) { useBoost(bi); return true; }
    if (inChip(e)) { auto(); return true; }
    return markTap(e);
  }
  // a palm or a second thumb never moves, drops or replaces the piece in hand. A primary pointer going down means no other
  // finger is on the glass: a drag still open then lost its own 'up' (a sheet came over it)
  function otherFinger(e) { return !!drag && !!e && e.pointerId !== undefined && e.pointerId !== drag.id && !(e.type === 'pointerdown' && e.isPrimary); }
  function down(e) {
    if (G && G.over) { skipCard(); return; }
    if (!G || !G.ready || otherFinger(e)) { return; }
    if (tapped(e)) { return; }
    if (G.auto || G.pend || e.clientY < M.H * 0.7) { return; }
    const k = nearestSlot(e.clientX);
    if (k < 0) { return; }
    touched(performance.now());
    drag = { id: e.pointerId, p: G.hand[k], t: performance.now(), path: [], x: 0, y: 0, at: null, sx: slotX(k), sy: slotY(), n: 0, q: { p: null, i: 0, j: 0 } };
    G.arm.x = slotX(k);
    G.arm.y = slotY();
    track(e);
    sfx('pick');
    M.emit('duel:grab', { p: drag.p });
    M.kick();
  }
  // what the robot learns from a placement of the player, before the board changes
  function teach(d, q, now) {
    G.gap = (now - G.turnAt) / d.p.c.length;   // how long I looked at this turn, a square
    G.chipS = '';
    if (!M.robot) { return; }
    try {
      if (!d.p.bomb && M.robot.learn) { M.robot.learn(G, G.hand, d.p, q[0], q[1], d.path); }
      if (G.gap && M.robot.tempo) { M.robot.tempo(G.gap); }
    } catch (x) { M.report('robot.learn', x); }
  }
  // gene mirror: the rival's next move is this piece, mirrored left-right
  function mirrorOf(p, i, j) {
    return { p: mk(p.c.map((c) => [p.w - 1 - c[0], c[1]]), rivalCol()), i: G.nx - i - p.w, j };
  }
  function up(e) {
    if (!drag || otherFinger(e)) { return; }
    if (drag.at && G && !fits(drag.p, drag.at[0], drag.at[1], 1)) { drag.at = near(); }   // taken since the last frame: the spot beside it
    const d = drag, q = d.at;
    drag = null;
    if (!G || G.over) { return; }
    if (!q || !fits(d.p, q[0], q[1], 1)) {
      if (d.y < M.H * 0.7) { sfx('nope'); }
      giveBack(d, performance.now());
      G.dirty = true;   // a piece that goes nowhere by now is changed
      return;
    }
    const now = performance.now();
    if (mineNow()) { place(d, q, now); } else if (G.who) { G.pend = { d, q }; M.kick(); } else { giveBack(d, now); }   // the others still play: it waits over its place
  }
  function giveBack(d, now) {
    G.back = { p: d.p, x: d.x, y: d.y, t: now };
    M.kick();
  }
  // my turn comes with a piece waiting over the block
  function landPend(now) {
    const d = G.pend.d, q = G.pend.q;
    G.pend = null;
    if (!fits(d.p, q[0], q[1], 1)) {
      sfx('nope');
      float(T('Ahí ya no cabe', 'It no longer fits there', 'Ali já não cabe'), d.x, d.y - 20, lt(rivalCol()));
      giveBack(d, now);
      G.dirty = true;
      return;
    }
    place(d, q, now);
  }
  function place(d, q, now) {
    teach(d, q, now);
    if (has('mirror') && !d.p.bomb) { G.mq = mirrorOf(d.p, q[0], q[1]); }
    G.hand[G.hand.indexOf(d.p)] = null;
    G.placed++;
    M.emit('duel:place', { p: d.p, i: q[0], j: q[1] });
    liftFrom(G.arm.x, G.arm.y, d.p, q[0], q[1]);
    put(d.p, q[0], q[1], 1, now);
    if (!G || G.over) { return; }
    refill();
    afterMine(now);
  }
  // the other modules' toasts (a new chip, a level) wait until the duel is over: they covered the block mid-play
  const toast0 = M.toast, held = [];
  const playing = () => !!G && !G.over && M.scene === 'duel';
  if (toast0) {
    M.toast = (text, ms) => {
      if (!playing()) { toast0(text, ms); return; }
      if (held.length < 2) { held.push([text, ms]); }
    };
    const flush = () => {
      if (!held.length || playing()) { return; }
      const t = held.shift();
      toast0(t[0], t[1]);
      if (held.length) { setTimeout(flush, (t[1] || 2400) + 200); }
    };
    M.on('duel:done', () => setTimeout(flush, 600));
    M.on('duel:end', () => setTimeout(flush, 2600));
  }
  M.on('sheet:open', () => { drag = null; });   // its 'up' would go to the sheet
  M.scenes.duel = {
    down,
    move(e) { if (drag && G && !otherFinger(e)) { track(e); } },
    up,
    cancel(e) { if (!otherFinger(e)) { drag = null; } },
    back() {   // Android back inside a duel: leave it (a running duel leaves with no result)
      if (!G) { return false; }
      toMap();
      return true;
    },
    step, draw,
  };

  M.duel = {
    cfg: (M.duel && M.duel.cfg) || { target: 0.62, losing: { slow: 0.2, chance: 0.7 } },   // HQ city.duel.target, city.duel.losing.slow / .chance (money.js writes them)
    start, leave: () => toMap(), fits, options, auto, practice,
    stars: (k) => (k ? Number(SD.st[starKey(k)]) || 0 : 0),   // the best stars of my wins on a block (0-3), for the album / map
    jefe: () => (M.play ? jefeBlock(performance.now()) : null),
    value: (z) => (G ? value(z) : 0), cloud: (i, j) => (G ? cloudAt(i, j) : false),
    active: () => !!G && !G.over,
    get G() { return G; },
  };
})();
