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
  // the looks of the pages round a duel and of the robot's
  (function looks() {
    const l = document.createElement('link');
    l.rel = 'stylesheet';
    l.href = 'duel190.css';
    if (document.head) { document.head.appendChild(l); }
  })();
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
  // my pieces in the game's own tile colours, the rival's all in its owner's one colour; white words outlined in ink
  const PC = ['#1fa99a', '#5590f0', '#eb9600', '#ef7444', '#9873ee', '#ec5a92', '#5aae3c'], ME_TAKE = '#f2b632', ME_GROW = '#1fa99a', ME_TXT = '#c9f5e8';
  const INK = '#24211d', INK_B = '#4a2c17', GREY = '#8e99a9', EMPTY = '#e8dcc4', BASE = '#2a5566', CREAM = '#fffaf0', GOLD = '#ffd257', ICE = '#bfe3f2', HOT = '#ff8a5c', STONE = '#cbbd9f';
  const FONT = '"GK Fredoka",ui-rounded,"SF Pro Rounded",Nunito,"Segoe UI",Roboto,sans-serif';
  const BOMB = [[0, 0], [1, 0], [0, 1], [1, 1]];
  const ROUNDS = 10, ROUNDS_FIRST = 6, ROUNDS_TAG = 7, GOLDEN_ROUNDS = 2, FLY_MS = 480, OPEN_MS = 220, WIN_MS = 1000, LOSS_MS = 650;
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
  const LT = {};
  const lt = (c) => LT[c] || (LT[c] = M.shade(c, 1.25));

  // the safe areas (a notch, the gesture bar), read once per duel from a probe styled in mundo.css (S4 fence)
  let SAT = 0, SAB = 12, SL = 16, SR = 16;   // the top bar; from the foot and the sides, the margin of every page already in it (game/safe.css)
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
      SAB = Number.parseFloat(cs.paddingBottom) || 12;
      SL = Number.parseFloat(cs.paddingLeft) || 16;
      SR = Number.parseFloat(cs.paddingRight) || 16;
    } catch (e) {   // an old WebView without env(): no insets
      M.report('safeAreas', e);
      SAT = 0;
      SAB = 12;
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
  const rivalCol = () => G.rcol;
  function colourOf(opp) { return opp.kind !== 'grey' && /^#[\da-f]{6}$/i.test(opp.color || '') ? opp.color : GREY; }
  // my colours in this duel: the ones nobody can take for the rival's
  function apart(a, b) {
    const x = Number.parseInt(a.slice(1), 16), y = Number.parseInt(b.slice(1), 16), d = (s) => ((x >> s) & 255) - ((y >> s) & 255);
    return Math.hypot(d(16), d(8), d(0)) > 95;
  }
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
    return mk(norm(grow(st, len, any)), who === 1 ? G.mine[rnd(G.mine.length)] : rivalCol());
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
    q = mk([[0, 0]], who === 1 ? G.mine[0] : rivalCol());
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
    if (a !== G.a || b !== G.b) {   // the numbers on screen go up (or down) to it
      const now = performance.now(), c = G.cnt;
      countUp(now);
      c.t = now; c.a = G.va; c.b = G.vb;
      awake(c.d + 60);
    }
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
    if (now < G.note.t + G.note.ms) { return; }   // never over news that has not been read
    if (who === 1) { note(T('¡Vas por delante!', 'You take the lead!', 'Você está na frente!'), ME_TXT); } else { note(T('El rival va ganando', 'The rival is ahead', 'O rival está na frente'), HOT); }
  }

  // ---------------- juice: floating words and flying squares, fixed pools ----------------
  const FL = [], FY = [];
  for (let k = 0; k < 8; k++) { FL.push({ t: -1, ms: 1000, x: 0, y: 0, s: '', pts: '', col: CREAM, big: false }); }
  for (let k = 0; k < 48; k++) { FY.push({ t: -1, x0: 0, y0: 0, side: 1, col: CREAM, bot: false }); }
  function oldest(pool) {
    let f = pool[0];
    for (const q of pool) {
      if (q.t < f.t) { f = q; }
    }
    return f;
  }
  // pts: its points, a line under it
  function float(s, x, y, col, big, pts) {
    const f = oldest(FL), now = performance.now(), own = pts ? 70 : 36;
    let yy = y;   // two words at once never sit on each other: the new one goes under
    for (let t = 0; t < FL.length; t++) {
      for (const o of FL) {
        const oy = o.y - (now - o.t) * 34 / o.ms, gap = o.pts ? 74 : 38;
        if (o !== f && o.t > 0 && now - o.t < o.ms * 0.9 && oy - yy < own && yy - oy < gap) { yy = oy + gap; }
      }
    }
    f.t = now;
    f.ms = Math.max(1000, 600 + 45 * s.length);   // time to read it
    f.x = x;
    f.y = yy;
    f.s = s;
    f.col = col || CREAM;
    f.big = !!big;
    f.pts = pts || '';
    awake(f.ms + 40);
  }
  // news in a sentence: one line on a plate at the board's lower edge
  function note(s, col) {
    const n = G.note;
    n.s = s; n.col = col || CREAM; n.t = performance.now(); n.ms = Math.max(1600, 800 + 45 * s.length);
    awake(n.ms + 40);
  }
  function flyer(z, side, t) {
    const f = oldest(FY), c = G.cells[z], Z = G.Z;
    f.t = t;
    f.x0 = Z.x + (c[0] + 0.5) * Z.w;
    f.y0 = Z.y + (c[1] + 0.5) * Z.h;
    f.side = side;
    f.col = G.col[z];
    f.bot = G.s[z] === 2;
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
      G.ws[z] = G.s[z];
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
  // the first time a rule of this duel does something, its line is said too (help)
  function fire(id, now) {
    if (!has(id)) { return; }
    FIRE[id] = now;
    awake(FIRE_MS + 60);
    if (G.tell.includes(id) && !G.said['h' + id]) { G.said['h' + id] = 1; help(id, now + 1200); }
  }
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
    const Z = G.Z;
    LIFT.ms = CALM ? 0 : DROP_MS;
    LIFT.x = x - Z.x - (i + p.w / 2) * Z.w;
    LIFT.y = y - Z.y - (j + p.h / 2) * Z.h;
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
      G.ws[z] = who;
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
    const tc = who === 1 ? ME_TAKE : rivalCol();
    for (let z = 0; z < G.n; z++) {
      if (G.s[z] === 3 - who && surrounded(z, who)) {
        take(z, who, now + 90, tc);
        PUT.took++;
        if (PUT.m < G.xs.length) { G.xs[PUT.m] = G.cells[z][0]; G.ys[PUT.m] = G.cells[z][1]; PUT.m++; }
      }
    }
  }
  function lineWord(lines, cb) {
    if (cb >= 2) { return T('¡Combo ×', 'Combo ×', 'Combo ×') + cb + '!'; }
    return lines > 1 ? T('¡Doble línea!', 'Double line!', 'Linha dupla!') : T('¡Línea!', 'Line!', 'Linha!');
  }
  // the closer gets the whole line (won) and 2 points a line × the combo (its pieces in a row that complete one)
  function afterLines(who, lines, won, now, xy) {
    G.combo[who] = lines ? G.combo[who] + 1 : 0;
    if (!lines) { return; }
    G.ln[who] += lines;
    const cb = G.combo[who], bonus = 2 * lines * cb;
    G.bank[who] += bonus;
    float(lineWord(lines, cb), xy[0], xy[1] - 10, who === 1 ? GOLD : lt(rivalCol()), who === 1 && (cb >= 2 || lines > 1), '+' + (won + bonus));   // the rival's words stay small
    sfx('clear', lines, cb);
    if (who === 1) { buzz(cb >= 2 || lines > 1 ? BUZZ_LINE : 12); }
    if (cb < 2 && lines < 2) { return; }
    if (who === 1) { fever(); }
    if (has('double')) {
      G.combo[who] = 0;
      doubleTurn(who, now);
    }
  }
  // two pieces in a row that complete a line (or two lines with one piece): my next two pieces count double
  const FEVER_N = 2;
  function fever() {
    if (G.left <= 1 && !G.tag) { return; }   // no piece left to count double
    G.fever = FEVER_N;
    G.fevers++;
    note(T('Tus 2 próximas piezas valen doble', 'Your next 2 pieces count double', 'Suas 2 próximas peças valem o dobro'), GOLD);
    sfx('powerup');
  }
  function crackWord(who, xy) {
    const tower = PUT.tower > 0;
    sfx(tower ? 'snap' : 'ice');
    if (who !== 1) { return; }
    if (tower && !G.towSaid) {
      G.towSaid = true;
      note(T('Pon otra pieza en la torre', 'Put another piece on the tower', 'Coloque outra peça na torre'), STONE);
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
    awake(LIFT.ms + 1400);   // the fall, the squash, the sweep and the squares on their way to the score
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
  function doubleTurn(who, now) {
    if (who === 1 && noMoreTurns()) { return; }
    fire('double', now);
    if (who === 1) {
      G.skip++;
      note(T('¡El rival pierde un turno!', 'The rival misses a turn!', 'O rival perde um turno!'), GOLD);
    } else {
      G.togo++;
      note(T('El rival juega dos veces', 'The rival plays twice', 'O rival joga duas vezes'), HOT);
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
    G.from = G.rh.indexOf(q.p);
    G.rh[G.from] = deal(2);
    return q;
  }
  function rivalMove(now) {
    let q = mirrorMove();
    const mirror = !!q;
    G.from = 0;
    if (!q) { q = ownMove(); }
    if (!q) { G.togo = 0; turnOf(1, now); return; }   // nothing goes anywhere: its turn passes
    let wi = q.i, wj = q.j;
    if (G.gust) {   // gene wind: the gust pushes this piece one square downwind when it fits there
      G.gust = false;
      if (fits(q.p, q.i + G.wind[0], q.j + G.wind[1], 2)) { wi = q.i + G.wind[0]; wj = q.j + G.wind[1]; }
    }
    const Z = G.Z;
    G.rmv = { q, wi, wj, mirror, t: now, d: 700, x0: heldX(G.from, 2), y0: heldY(),
      x1: Z.x + (q.i + q.p.w / 2) * Z.w, y1: Z.y + (q.j + q.p.h / 2) * Z.h, x2: Z.x + (wi + q.p.w / 2) * Z.w, y2: Z.y + (wj + q.p.h / 2) * Z.h };
  }
  function laid(p, i, j, x, y, now) {
    leave(G.gone[2], x, y, p, now);
    G.last2 = { t: now, c: p.bomb ? [] : p.c.map((c) => [c[0] + i, c[1] + j]) };
    put(p, i, j, 2, now);
  }
  function rivalLand(now) {
    const m = G.rmv, q = m.q;
    G.rmv = null;
    if (fits(q.p, m.wi, m.wj, 2)) {
      if (m.mirror) { fire('mirror', now); ruleWord('mirror', T('El rival te copia', 'The rival copies you', 'O rival copia você'), cellXY(m.wi + q.p.w / 2 - 0.5, m.wj + q.p.h / 2 - 0.5), 2); }
      laid(q.p, m.wi, m.wj, m.x2, m.y2, now);
    } else if (fits(q.p, q.i, q.j, 2)) { laid(q.p, q.i, q.j, m.x1, m.y1, now); }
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
  // places one from its own two pieces (under my face) for my side; the rival places two a turn, the win ×1.5 ----------------
  function robotLvl() {
    try { return M.robot && M.robot.lvl ? Number(M.robot.lvl()) || 0 : 0; } catch (e) { M.report('robot.lvl', e); return 0; }
  }
  function tagOK(o, ftue) { return !ftue && o.kind === 'robot' && !o.practice && !!(M.robot && M.robot.choose) && robotLvl() >= TAG_LVL; }
  function setTag(on) {
    G.tag = on ? { hand: [deal(1), deal(1)], mv: null, next: 0, go: false, x: heldX(0, 1), y: heldY(), n: 0 } : null;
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
    const from = t.hand.indexOf(q.p);
    t.hand[from] = deal(1);
    t.mv = { q, t: now, d: 460, x0: heldX(from, 1), y0: heldY(), x1: Z.x + (q.i + q.p.w / 2) * Z.w, y1: Z.y + (q.j + q.p.h / 2) * Z.h };
  }
  function tagTick(now) {
    const t = G.tag;
    if (!t || !t.go) { return; }
    if (t.mv && now - t.mv.t > t.mv.d) {
      const q = t.mv.q;
      leave(G.gone[1], t.mv.x1, t.mv.y1, q.p, now);
      t.mv = null;
      t.go = false;
      if (fits(q.p, q.i, q.j, 1)) { t.n++; put(q.p, q.i, q.j, 1, now); }
      if (!G.over) { endRound(now); }
      return;
    }
    if (!t.mv && now > t.next) { tagMove(now); }
  }
  // the toggle, under my side of the scores, until the first piece lands; my robot's choice is remembered (sv.duel.tag)
  function tagRect() { return { x: LY.x + 14, y: LY.ry + 6, w: 158, h: LY.rh }; }   // where its pieces will be
  const tagOpen = () => G.tagOK && !G.puts && !G.over;
  function inTag(e) {
    if (!tagOpen()) { return false; }
    return inRect(e, tagRect(), 8);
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
  const padW = () => (LY.w - 36) / G.R.hand;
  const slotX = (k) => LY.x + 18 + padW() * (k + 0.5);
  const slotY = () => LY.ty + LY.th / 2;
  const hintY = () => LY.fy + LY.fh / 2 - 6;   // the first duel's words stand in the place of the helpers
  const trayScale = (p, Z) => Math.min(0.72, (padW() - 16) / (p.w * Z.w), (LY.th - 30) / (p.h * Z.h));
  // FTUE: where the hand shows the drag (the best spot for one piece of the tray)
  function hintFor() {
    const o = options(G.hand, 1, 60), q = o.length ? greyPick(o, 1, GW) : null;
    G.hint = q ? { q, k: G.hand.indexOf(q.p) } : null;
  }

  // ---------------- start ----------------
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
    const n = k.cells.length, gr = grid(k), rcol = colourOf(opp);
    return {
      k, opp, n, cells: k.cells, on, ftue, boss, ...gr,
      R: { min: ftue ? 2 : R.min, max: ftue ? 4 : R.max, hand: ftue ? 3 : R.hand, riv: R.riv || 1 },
      rule: { ...R, on: [...on] },
      s: new Uint8Array(n), col: new Array(n).fill(EMPTY), pop: new Float64Array(n), crk: new Float64Array(n), brk: new Float64Array(n), fall: new Float32Array(n), ox: new Float32Array(n), oy: new Float32Array(n), mx: new Float32Array(n), by: new Float32Array(n), wt: new Float32Array(n), late: new Int16Array(n),
      rcol, me: apart(ME_VS, rcol) ? ME_VS : '#3f7fe0', mine: PC.filter((p) => apart(p, rcol)), rel: worn(), ws: new Uint8Array(n), note: { t: -1e9, ms: 1, s: '', col: CREAM }, cnt: { t: 0, d: 700, a: 0, b: 0 }, va: 0, vb: 0, seen: [], born: [], from: 0, live: 0, rest: false,
      gone: [null, { t: -1e9, x: 0, y: 0 }, { t: -1e9, x: 0, y: 0 }], last2: { t: 0, c: [] }, names: null, stage: null, sign: null, wait: false, warm: 0, card: null, prize: 0, risen: false, shownN: 0, ease: 0, eased: 0, tire: 0, said: {}, ln: [0, 0, 0],
      gold: new Uint8Array(n), ice: new Uint8Array(n), tw: new Uint8Array(n), mods: [], towSaid: false,
      fever: 0, fevers: 0, lead: 0, leadAt: -1e9, ko: false, hold: 0, introTo: 1e12, shown: false, wv: new Float64Array(n).fill(-1e9), wc: new Array(n).fill(EMPTY), cardAt: 0, cardMs: 0, tell: [], help: '', helpTo: 0, paid2: 0, ahead: false, back: null, ot: false, stars: 0, starNew: false, puts: 0, tagOK: false, used: {}, adBoost: false, run: 0, mult: 1, bonusParts: [], autoAt: 0, autoN: 0, tag: null, street: 0, x2: new Uint8Array(n), tmp: new Int16Array(n), clr: new Uint8Array(n),
      rt: new Uint8Array(gr.ny), ct: new Uint8Array(gr.nx), xs: new Int16Array(n + 8), ys: new Int16Array(n + 8),
      bank: [0, 0, 0], a: 0, b: 0, e: n, pa: 0, pb: 0,
      dealt: [0, 0, 0], combo: [0, 0, 0], hand: [], mq: null,
      time: 60, el: 0, sizes: [], total: 0, left: 0, round: 0, who: 0, togo: 0, skip: 0, solo: false, turnAt: 0, endAt: 0, pend: null, more: null, headN: 0, rh: [], hold2: 1, tact: 0, dir0: 0, thV: 0, thKey: -1, thN: 0, thr: new Uint8Array(gr.ny), thc: new Uint8Array(gr.nx), over: false, ready: false, res: null, sent: false, cont: 0, placed: 0, secs: 0,
      next: 0, last: 0, golden: false, gap: null,
      auto: false, mv: null, rmv: null, dirty: true, hint: null, iceSaid: false,
      arm: { x: M.W * 0.1, y: M.H * 0.7 }, rarm: { x: M.W * 0.86, y: M.H * 0.15 }, Z: { x: 0, y: 0, w: 1, h: 1 }, al: 1,
      t0: performance.now(), wind: null, gust: false, gustT: -1e9, cl: null,
      gw: opp.w && opp.w.length >= 6 && opp.kind !== 'robot' ? opp.w : GW, rface: null, mface: null, chip: false,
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
  // face; grey its own. Loaded once, drawn only when ready (never waited on) ----
  const FACES = {};
  function faceImg(path) {
    if (!path) { return null; }
    if (!FACES[path]) {
      FACES[path] = new Image();
      FACES[path].decoding = 'async';
      FACES[path].onload = () => { if (G) { M.kick(); } };   // a duel at rest is drawn once more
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
    if (opp.kind === 'guardian') { return 'art/robots/shield.webp'; }
    if (opp.kind !== 'robot') { return 'art/duel/grey.webp'; }
    if (opp.practice) { return myFace() || 'art/robots/calm.webp'; }   // my own robot, with its own face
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
  // the rival waits for the first touch: the time to look at the card
  function introMs() {
    const n = rulesNow().length;
    if (!n && !G.prize) { return 700; }
    return 1700 + 450 * n + (introNote() ? 700 : 0);
  }
  function begin(now) {
    G.hold = 0;
    G.introTo = Math.min(G.introTo, now + 200);   // the card goes
    G.last = now;
    if ((G.tag || G.auto) && M.robot && M.robot.owns && M.robot.owns('first')) { headStart(1, 2); score(); }
    turnOf(G.ftue ? 1 : 2, now);   // the very first duel starts with the player's own piece
  }
  function setRounds(n) { G.total = n; setLeft(n); }
  function setLeft(n) {
    G.left = n;
    G.time = 60 * Math.max(0, n) / Math.max(1, G.total);   // the measure robot.js and music.js read: 60 at the start, 0 at the end
  }

  // ---------------- turns ----------------
  function turnOf(who, now) {
    if (!G || G.over) { return; }
    G.turnAt = now;
    G.thV++;
    awake(700);
    if (who === 2 && (G.solo || G.skip > 0)) {
      if (!G.solo) { G.skip--; }
      turnOf(1, now);
      return;
    }
    G.who = who;
    if (who === 2) {
      G.togo = G.tag ? 2 : 1;
      G.next = now + 450;
      if (G.wind && (G.round + 1) % 3 === 0) { G.gust = true; G.gustT = now; awake(GUST_MS + 60); fire('wind', now); sfx('whoosh'); }
      return;
    }
    G.autoAt = 0;
    refill();
    if (!G.hand.some(Boolean)) {   // no square left where anything goes: my turn passes
      note(T('No te cabe ninguna pieza', 'None of your pieces fit', 'Nenhuma peça sua cabe'), CREAM);
      afterMine(now);
      return;
    }
    turnWord(now);
    if (G.pend) { landPend(now); }
  }
  // the last piece says how far the block is (a near miss is the reason to try again); at my first turn, a rule that never
  // does anything by itself is said
  const QUIET = ['fog', 'lm', 'old', 'big'];
  function turnWord(now) {
    const n = G.b - G.a + 1;
    if (G.left === 1 && !G.ftue && G.round) {
      if (n > 0) {
        note(n === 1 ? T('Última pieza: te falta 1 punto', 'Last piece: you need 1 point', 'Última peça: falta 1 ponto')
          : T('Última pieza: te faltan ' + n + ' puntos', 'Last piece: you need ' + n + ' points', 'Última peça: faltam ' + n + ' pontos'), HOT);
      } else { note(T('Última pieza: vas ganando', 'Last piece: you are winning', 'Última peça: você está ganhando'), ME_TXT); }
    }
    const id = G.round || G.said.quiet ? '' : QUIET.find((q) => G.tell.includes(q));
    if (id) { G.said.quiet = 1; help(id, now + 400); }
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
      note(T('Las 2 últimas piezas valen doble', 'The last 2 pieces count double', 'As 2 últimas peças valem o dobro'), GOLD);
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
    G.tell = (ftue ? [] : [...G.on, ...G.mods]).filter((g) => !known(g)).slice(0, TELL_MAX);
  }
  // a rule is new for two duels, three rules a duel at most: its picture is on the card and its line comes the first time it
  // does something. A card closed at once counts a quarter. A tap on its picture says it again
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
    drag = null;
    keptTrim();
    G = state(k, o, genesOf(k, R, ftue, boss, jefe), R, ftue, boss);
    layout();
    setup(o, ftue, boss, jefe);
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
    M.fly(M.boardCam(k), () => arrive(k), atBoard(k) ? 60 : OPEN_MS);
  }

  // ---------------- each frame ----------------
  function rivalTick(now) {
    if (G.rmv) { if (now - G.rmv.t > G.rmv.d) { rivalLand(now); } return; }
    if (G.who === 2 && now > G.next) { rivalMove(now); }
  }
  function myTick(now) {
    if (G.mv && now - G.mv.t > G.mv.d) {
      const q = G.mv.q;
      leave(G.gone[1], G.mv.x1, G.mv.y1, q.p, now);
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
  // -> does the duel need another frame (moving). While I think it does not: the next one comes with my touch
  function step(now) {
    if (!G) { return false; }
    if (M.scene !== 'duel') { return !!G.res && now - G.res.t < 2000; }   // a sheet over a running duel pauses it
    if (G.warm < 16) { warm(); }
    if (!G.ready) { return true; }
    if (G.over) { return now < G.live; }
    if (G.adWait && now - G.adWait < 12e4) { return true; }   // the 2 min: a video that never answers does not hold it for ever
    if (!G.rest && now - G.last > 400) { shiftTimers(now - G.last - 100); G.last = now - 100; }   // away: every timer waits
    if (G.hold && waitTouch(now)) { return true; }
    G.el += Math.min(60000, now - G.last);   // at rest the time I think counts, the phone in a pocket does not
    G.last = now;
    runTicks(now);
    const on = !!G && moving(now);
    if (G) { G.rest = !on; }
    return on;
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
    note(T('Empate: una pieza más, vale doble', 'A draw: one more piece, it counts double', 'Empate: mais uma peça, vale o dobro'), GOLD);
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
    awake(520);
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
    awake(2100);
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
  const STAR = 'M12 1.8l3.1 6.5 7.1.9-5.2 4.9 1.3 7.1L12 17.7l-6.3 3.5L7 14.1 1.8 9.2l7.1-.9z';
  function starsHtml() {
    if (!G.stars) { return ''; }
    let h = '';
    for (let k = 0; k < 3; k++) { h += '<svg class="' + (k < G.stars ? 'du-on' : '') + '" viewBox="0 0 24 24" aria-hidden="true"><path d="' + STAR + '"/></svg>'; }
    return '<div class="du-stars" role="img" aria-label="' + T(G.stars + ' de 3 estrellas', G.stars + ' of 3 stars', G.stars + ' de 3 estrelas') + '">' + h + '</div>' +
      (G.starNew ? '<p class="du-small">' + T('¡Mejor que antes!', 'Better than before!', 'Melhor que antes!') + '</p>' : '');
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
  // the result's paper went away with no button of its own (another module closed it): the board has nothing left to say, so the map
  // comes back. G.wait: a video or a break of ours is up, and its answer decides
  function bareClose() {
    const g0 = G;
    if (!g0 || !g0.over || !g0.shown) { return; }
    setTimeout(() => {
      if (G !== g0 || !g0.over || g0.wait || M.scene !== 'duel' || (M.sheetOpen && M.sheetOpen())) { return; }
      toMap();
    }, 0);
  }
  M.on('sheet:close', bareClose);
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
  // what the next block pays, in words: «×1.5» alone does not say of what
  const nextPay = (nx) => { const p = Math.round((nx - 1) * 100); return T('+' + p + ' % de monedas', '+' + p + '% coins', '+' + p + '% de moedas'); };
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
    g0.wait = true;
    try {
      M.B.rewarded((ok) => {
        g0.wait = false;
        if (G !== g0) { return; }
        if (!ok) { lossSheet(); return; }
        RUN.sigue = true;
        RUN.miss = RUN.i;
        endEvent();
        runOn(g0, false);
      }, 'city_run');
    } catch (e) {
      M.report('rewarded', e);
      g0.wait = false;
      lossSheet();
    }
  }
  function runWord(won, n, of) {
    if (n === of) { return T('Has ganado las ' + n + ' manzanas seguidas', 'You won all ' + n + ' blocks in a row', 'Você ganhou os ' + n + ' quarteirões seguidos'); }
    if (won) { return T('Llevas ' + n + ' de ' + of + ' manzanas: cada una paga más', n + ' of ' + of + ' blocks won: each one pays more', n + ' de ' + of + ' quarteirões: cada um paga mais'); }
    return T('Has ganado ' + n + ' de ' + of + ' manzanas', 'You won ' + n + ' of ' + of + ' blocks', 'Você ganhou ' + n + ' de ' + of + ' quarteirões');
  }
  function runHtml(won) {
    if (!RUN && !G.street) { return ''; }
    const ks = RUN ? RUN.ks : G.street, i = RUN ? RUN.i : 0, miss = RUN ? RUN.miss : -1, n = i + (won ? 1 : 0) - (miss >= 0 && miss < i ? 1 : 0);
    if (!n) { return ''; }
    let dots = '';
    for (let q = 0; q < ks.length; q++) { dots += '<i class="' + ((q < i || (q === i && won)) && q !== miss ? 'du-on' : '') + '"></i>'; }
    return '<p class="du-run"><span>' + dots + '</span>' + M.esc(runWord(won, n, ks.length)) + '</p>';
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
    G.card = null;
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
    g.textAlign = 'center'; g.textBaseline = 'middle';
    if (!M.look || !M.look.nearBy || M.look.nearBy()) { word(g, T('Jefe', 'Boss'), p[0], p[1] + 6, 16, GOLD); }   // from afar the face alone
    g.restore();
    return !im || (!!JA && JA.more());   // until the face has loaded
  }
  function jefeHtml(k) {
    const name = streetName(k) || T('Manzana ', 'Block ', 'Quarteirão ') + (k.i + 1);
    let who = !JF.ok ? '' : T('El primero que lo venza hoy gana ' + JEFE_FIRST + ' monedas más', 'The first to beat it today gets ' + JEFE_FIRST + ' extra coins', 'O primeiro a vencê-lo hoje ganha mais ' + JEFE_FIRST + ' moedas');
    if (JF.by) { who = T(JF.by + ' lo venció primero hoy', JF.by + ' beat it first today', JF.by + ' o venceu primeiro hoje'); }
    const top = JF.top.map((r) => '<li><span>' + M.esc(String(r.nick || '?')) + '</span><b>' + Math.trunc(Number(r.me) || 0) + '–' + Math.trunc(Number(r.rv) || 0) + '</b></li>').join('');
    return '<div class="du-res du-win du-jefe">' + title(T('Jefe de la ciudad', 'City boss', 'Chefe da cidade')) + '<img class="du-big" src="art/robots/boss.webp" alt="" draggable="false"><p class="du-plate"><span>' + M.esc(name) + '</span></p>' +
      '<p class="du-coins"><i></i><b>×' + JEFE_X + '</b></p><p>' + T('Juega muy bien. Véncelo hoy y ganas ' + JEFE_X + ' veces más monedas', 'It plays very well. Beat it today and win ' + JEFE_X + ' times the coins', 'Ele joga muito bem. Vença hoje e ganhe ' + JEFE_X + ' vezes mais moedas') + '</p>' +
      (who ? '<p class="du-small">' + M.esc(who) + '</p>' : '') + (top ? '<ol class="du-top">' + top + '</ol>' : '') + '</div>';
  }
  function jefeSheet(k) {
    const open = () => M.sheet(jefeHtml(k), [
      [T('Luchar', 'Fight'), 'g', () => start(k, { kind: 'grey', boss: true, jefe: true, nick: T('Jefe de la ciudad', 'City boss') })],
      M.gift ? M.gift.button(k, true) : null,
      [T('Mapa', 'Map'), 'w'],
    ].filter(Boolean), { cls: 'du-end' });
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
    return { kind: 'robot', practice: true, nick: T('Tu robot', 'Your robot'), color: '#9b7fd6', w: r.w, wg: r.wg, pace: r.pace, lvl: r.lvl || 1, chips: r.chips || [], floors: 0, def: 0 };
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
  // ---- the result, once: the title on its ribbon, the block rising (or who kept it), both faces and scores, what it paid
  const END = (g0, back) => ({ cls: 'du-end', back: () => { if (G === g0) { back(); } } });
  function practiceSheet() {
    const g0 = G, won = G.a > G.b;
    endShow(M.sheet('<div class="du-res' + (won ? ' du-win' : '') + '">' + title(won ? T('Has ganado a tu robot', 'You beat your robot', 'Você venceu seu robô') : T('Tu robot te ha ganado', 'Your robot beat you', 'Seu robô venceu você')) + scoreHtml() +
      '<p class="du-small">' + T('Es un entrenamiento: no ganas ni pierdes manzanas', 'This is practice: you win or lose no blocks', 'É um treino: você não ganha nem perde quarteirões') + '</p></div>', [
      [T('Otra vez', 'Again'), 'g', () => again(g0)],
      [T('Mapa', 'Map'), 'w', () => leaveFrom(g0)],
    ], END(g0, toMap)), won);
  }
  function rivalName(o) {
    if ((o.kind === 'guardian' || o.jefe) && o.nick) { return o.nick; }
    if (o.practice) { return T('Tu robot', 'Your robot'); }
    if (G && G.boss && G.k.names && G.k.names[0] && o.kind !== 'robot') { return G.k.names[0]; }
    if (o.kind === 'robot') { return T('Robot de ' + (o.nick || '?'), (o.nick || '?') + '\'s robot'); }
    return T('Robot gris', 'Grey robot', 'Robô cinza');
  }
  // under a face there is room for one or two words
  function rivalShort() {
    const o = G.opp;
    if (o.jefe) { return T('Jefe', 'Boss', 'Chefe'); }
    if (o.practice) { return T('Tu robot', 'Your robot', 'Seu robô'); }
    if (o.kind === 'robot' || o.kind === 'guardian') { return String(o.nick || '?'); }
    return G.boss ? bossName() : T('Robot gris', 'Grey robot', 'Robô cinza');
  }
  const title = (s) => '<h2 class="du-won"><span>' + M.esc(s) + '</span></h2>';
  const near8 = () => G.b - G.a <= Math.max(2, Math.round((G.a + G.b) * 0.08));
  function lossHead() {
    const d = G.b - G.a;
    if (d === 0) { return T('¡Empate!', 'A draw!', 'Empate!'); }
    if (!near8()) { return T('Has perdido', 'You lost', 'Você perdeu'); }
    return d === 1 ? T('Has perdido por 1 punto', 'You lost by 1 point', 'Você perdeu por 1 ponto') : T('Has perdido por ' + d + ' puntos', 'You lost by ' + d + ' points', 'Você perdeu por ' + d + ' pontos');
  }
  function scoreHtml() {
    const a = G.a, b = G.b, img = (src) => '<img class="du-face" src="' + M.esc(src) + '" alt="" draggable="false">';
    return '<div class="du-vs" style="--me:' + G.me + ';--rv:' + M.esc(rivalCol()) + ';--cut:' + Math.max(36, Math.min(64, a + b ? a / (a + b) * 100 : 50)).toFixed(1) + '%">' + img(G.mface || CALM_FACE) + '<b class="du-me">' + a + '</b><b class="du-rv">' + b + '</b>' + img(G.rface || GREY_FACE) + '</div>';
  }
  // what this duel paid (meta.js sets M.meta.last inside the 'duel:end' emit); the number counts up (endShow)
  const paid = () => { const L = M.meta && M.meta.last; return L && L.k === G.k.i && L.n > 0 ? L.n + (G.paid2 || 0) : 0; };
  function extrasHtml() {
    const n = paid();
    return n ? '<p class="du-coins" data-n="' + n + '"><i></i><b>+' + n + '</b></p>' : '';
  }
  // one line about this very duel that the next try can change: no double points yet
  function lossTip() {
    if (G.fevers || G.ftue) { return ''; }
    return '<p class="du-tip">' + T('Completa filas en dos turnos seguidos y tus 2 próximas piezas valen doble', 'Complete rows on two turns running and your next 2 pieces count double', 'Complete filas em duas vezes seguidas e suas 2 próximas peças valem o dobro') + '</p>';
  }
  function lossHtml() {
    const o = G.opp, best = G.best ? Math.max(G.a, G.best) : 0;
    let who = T('El robot gris se queda la manzana', 'The grey robot keeps the block', 'O robô cinza fica com o quarteirão');
    if (o.kind === 'robot') { who = T('El robot de ' + (o.nick || '?') + ' se queda la manzana', (o.nick || '?') + '\'s robot keeps the block', 'O robô de ' + (o.nick || '?') + ' fica com o quarteirão'); }
    if (o.kind === 'guardian') { who = T('El ' + (o.nick || 'guardián') + ' se queda la manzana', 'The ' + (o.nick || 'guardian') + ' keeps the block'); }
    if (o.jefe) { who = T('Puedes volver a intentarlo hoy', 'You can try again today', 'Você pode tentar de novo hoje'); }
    return '<div class="du-res du-lost">' + title(lossHead()) + scoreHtml() + '<p>' + M.esc(who) + '</p>' + extrasHtml() + lossTip() +
      (best ? '<p class="du-small">' + T('Tu mejor marca en esta manzana: ' + best + ' puntos', 'Your best on this block: ' + best + ' points', 'Sua melhor marca neste quarteirão: ' + best + ' pontos') + '</p>' : '') + runHtml(false) + '</div>';
  }
  function winHtml() {
    const name = streetName(G.k);
    runNextK();   // looks the street up once: the run line shows on the first win
    return '<div class="du-res du-win">' + title(winWord()) + starsHtml() + '<canvas class="du-rise" aria-hidden="true"></canvas>' + (name ? '<p class="du-plate"><span>' + M.esc(name) + '</span></p>' : '') + scoreHtml() + extrasHtml() + runHtml(true) + '</div>';
  }
  function winWord() { return G.ko ? T('¡K.O.!', 'K.O.!', 'Nocaute!') : T('¡Has ganado!', 'You win!', 'Você ganhou!'); }
  // the sheet is up: its block rises, its coins count. Once: back from the «Doble» video only the number goes on
  function endShow(d, won) {
    if (!d || !d.querySelector) { return; }
    const cv = d.querySelector('.du-rise'), p = d.querySelector('.du-coins'), n = p ? Number(p.dataset.n) : 0, from = G.risen ? G.shownN : 0, first = !G.risen && !CALM;
    const paint = cv ? riser(cv, G.k, won ? G.mine : [rivalCol()]) : null, t0 = performance.now();
    if (!G.risen && !CALM) { d.classList.add('du-first'); }
    G.risen = true;
    G.shownN = n;
    const frame = () => {
      const t = performance.now() - t0, u = CALM ? 1 : Math.max(0, Math.min(1, (t - (first ? 450 : 0)) / 650));
      if (paint && (first || t < 20 || CALM)) { paint(first ? t : 1e9); }
      if (n) { p.lastChild.textContent = '+' + Math.round(from + (n - from) * out3(u)); }
      if (d.isConnected !== false && !CALM && t < 1300) { requestAnimationFrame(frame); }
    };
    frame();
  }
  // the block's own buildings from the map's slant, in my colours, coming up one after the other -> paint(ms since the start)
  function riser(cv, k, cols) {
    const d = DPR(), w = 220, h = 118, g = cv.getContext('2d'), bs = (k.b || []).map((i) => M.C.B[i]).filter((b) => b && b.p && b.p.length > 2);
    cv.width = w * d; cv.height = h * d;
    if (!g || !bs.length) { return null; }
    const px = (p) => (p[0] - p[1]) * 0.866, py = (p) => (p[0] + p[1]) * 0.5, all = bs.flatMap((b) => b.p), xs = all.map(px), ys = all.map(py), top = Math.max(...bs.map((b) => b.h || 8));
    const x0 = Math.min(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), s = Math.min((w - 20) / (Math.max(...xs) - x0 || 1), (h - 52) / (y1 - y0 || 1)), mx = (w - (Math.max(...xs) - x0) * s) / 2, my = h - 10 - (y1 - y0) * s;
    const list = bs.map((b, i) => ({ q: b.p.map((p) => [mx + (px(p) - x0) * s, my + (py(p) - y0) * s]), z: 10 + 30 * (b.h || 8) / top, c: cols[i % cols.length], y: Math.max(...b.p.map(py)) })).sort((a, b) => a.y - b.y);
    return (t) => {
      g.setTransform(d, 0, 0, d, 0, 0);
      g.clearRect(0, 0, w, h);
      list.forEach((b, i) => house(g, b, t >= 1e9 ? 1 : pop1((t - 150 - i * Math.min(60, 500 / list.length)) / 420)));
    };
  }
  const pop1 = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : out3(u) + 0.12 * Math.sin(u * Math.PI));
  function house(g, b, u) {
    const q = b.q, z = b.z * u;
    const face = (pts, col) => { g.fillStyle = col; g.beginPath(); pts.forEach((p, i) => { if (i) { g.lineTo(p[0], p[1]); } else { g.moveTo(p[0], p[1]); } }); g.closePath(); g.fill(); };
    face(q.map((p) => [p[0] + 3, p[1] + 3]), 'rgba(74,44,23,.18)');
    if (u <= 0) { return; }
    const mid = q.reduce((v, p) => v + p[1], 0) / q.length;
    q.forEach((p, i) => { const r = q[(i + 1) % q.length]; if ((p[1] + r[1]) / 2 > mid) { face([p, r, [r[0], r[1] - z], [p[0], p[1] - z]], ink(b.c, (p[0] < r[0]) === (p[1] < r[1]) ? -0.12 : -0.34)); } });
    face(q.map((p) => [p[0], p[1] - z]), ink(b.c, 0.24));
    g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 1; g.stroke();
  }
  // R3 money: the break between two duels opens on the result's own button (never over the map); no ad due = at once
  // run = blocks played so far in a street run that goes on (HQ city.money.inter.inRun says from which one)
  function atBreak(g0, fn, run) {
    const go = () => { g0.wait = false; if (G === g0) { fn(); } };
    g0.wait = true;
    if (M.money && M.money.breakThen && !g0.ftue) { M.money.breakThen(go, run); } else { go(); }
  }
  function goOn(g0) { if (G === g0) { atBreak(g0, winExit); } }
  // «Doble»: a rewarded ad doubles this win's coins (meta.js keeps the daily cap), then the capture as usual
  function doubleWin(g0) {
    g0.wait = true;
    try {
      M.meta.double((ok, n) => {
        g0.wait = false;
        if (G !== g0) { return; }
        if (ok && n) { g0.paid2 = n; }
        winSheet();   // back to the same sheet: the next block and the run's ×N are still there
      });
    } catch (e) {
      M.report('meta.double', e);
      g0.wait = false;
      if (G === g0) { winSheet(); }
    }
  }
  function canDouble() {
    try { return !G.ftue && !!(M.meta && M.meta.canDouble && M.meta.canDouble()); } catch (e) { M.report('meta.canDouble', e); return false; }
  }
  // a video pays for this button («Quitar anuncios» bought: no video, no picture of one)
  const video = () => (M.money && M.money.play && !M.money.play() ? '' : '<img class="du-vid" src="art/duel/video.webp" alt="" draggable="false">');
  function winSheet() {
    const g0 = G, L = M.meta && M.meta.last, n = L && L.won ? L.n : 0;
    const html = winHtml(), nk = runNextK(), nx = RUN_X[Math.min(RUN_X.length - 1, G.run + 1)];
    endShow(M.sheet(html, [
      canDouble() ? [video() + T('Doble', 'Double') + ' <span>+' + n + '</span>', 'du-dbl', () => doubleWin(g0)] : null,
      nk ? ['<span class="du-two">' + nextWord(nk) + '<small>' + nextPay(nx) + '</small></span>', 'g', () => atBreak(g0, () => runOn(g0, true), RUN ? RUN.i + 1 : 1)] : null,
      !nk && RUN && nearRun(G.k) ? [T('Otra calle', 'Another street', 'Outra rua'), 'g', () => newRun(g0)] : null,
      nk || RUN ? [T('Mapa', 'Map'), 'w', () => goOn(g0)] : [T('Volver al mapa', 'Back to the map', 'Voltar ao mapa'), 'g', () => goOn(g0)],
      G.opp.jefe && shareApi() ? [T('Compartir', 'Share'), 'du-share', () => shareJefe(g0), true] : null,
      !G.opp.jefe && M.share && M.share.winButton ? M.share.winButton(G.k) : null,   // S10: the capture card (before / after)
    ], END(g0, winExit)), true);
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
    const st = '★'.repeat(g0.stars || 1), url = 'https://cesio.es/teselo/r/' + (/^[a-z]+$/.test(sv.city) ? sv.city + '/' : '') + '?city=' + encodeURIComponent(sv.city) + '&block=' + g0.k.i;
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
    endShow(M.sheet(lossHtml(), [
      ads ? [video() + '<span class="du-two">' + T('3 piezas más', '3 more pieces', 'Mais 3 peças') + '<small>' + T('el rival no juega', 'the rival does not play', 'o rival não joga') + '</small></span>', 'du-dbl', () => rescue(g0)] : null,
      !G.ftue && canSigue() ? [video() + T('Seguir por la calle', 'Go on along the street', 'Continuar pela rua'), 'du-dbl', () => sigue(g0)] : null,
      [T('Otra vez', 'Again'), 'g', () => again(g0)],
      [T('Mapa', 'Map'), 'w', () => leaveFrom(g0)],
    ], END(g0, toMap)), false);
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
    Object.assign(G, { over: false, shown: false, risen: false, shownN: 0, stars: 0, last2: { t: 0, c: [] }, ko: false, hold: 0, res: null, sent: false, cont: G.cont + 1, golden: false, solo: true, skip: 0,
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
    g0.wait = true;
    try {
      M.B.rewarded((ok) => {
        g0.wait = false;
        if (G !== g0) { return; }
        if (ok) { resume3(); } else { lossSheet(); }
      });
    } catch (e) {
      M.report('rewarded', e);
      g0.wait = false;
      lossSheet();
    }
  }

  // ---------------- drawing (1.9.0): the game's own parts. The still things (the real streets round the block, the wooden
  // frame, the squares, the bars) are painted once into one picture, G.stage; a frame lays it down and draws the pieces on it.
  // Nothing moves = no frame at all (moving) ----------------
  const DPR = () => Math.min(2, window.devicePixelRatio || 1);
  const FONTS = {};
  const font = (n) => FONTS[n] || (FONTS[n] = '600 ' + n + 'px ' + FONT);
  const TINT = {};
  function ink(h, k) {   // towards white (k > 0) or black
    const key = h + k;
    if (TINT[key]) { return TINT[key]; }
    const n = Number.parseInt(h.slice(1), 16), to = k < 0 ? 0 : 255, p = Math.abs(k), v = (s) => Math.round(((n >> s) & 255) + (to - ((n >> s) & 255)) * p);
    TINT[key] = '#' + ((1 << 24) | (v(16) << 16) | (v(8) << 8) | v(0)).toString(16).slice(1);
    return TINT[key];
  }
  function box(g, x, y, w, h, r) {
    g.beginPath();
    if (g.roundRect) { g.roundRect(x, y, w, h, Math.max(0, Math.min(r, w / 2, h / 2))); } else { g.rect(x, y, w, h); }
  }
  // a filled rounded box; a box without size must not throw out of the frame
  function rr(g, x, y, w, h, r) {
    if (!(w > 0 && h > 0)) { return; }
    box(g, x, y, w, h, r);
    g.fill();
  }
  function fall(g, y0, y1, ...cs) {   // a gradient from top to bottom
    const l = g.createLinearGradient(0, y0, 0, y1);
    cs.forEach((c, i) => l.addColorStop(i / (cs.length - 1), c));
    return l;
  }
  function fitFont(g, s, size, mw) {   // the largest size up to `size` that fits mw: smaller letters, never squeezed ones
    let n = size;
    g.font = font(n);
    while (mw && n > 12 && g.measureText(s).width > mw) { n -= n > 24 ? 2 : 1; g.font = font(n); }
    return n;
  }
  // white (or coloured) words outlined in ink: the game's display treatment
  function word(g, s, x, y, size, col, mw, out) {
    const n = fitFont(g, s, size, mw);
    g.lineJoin = 'round';
    g.lineWidth = Math.max(3, n * 0.2);
    g.strokeStyle = out || INK;
    g.strokeText(s, x, y);
    g.fillStyle = col;
    g.fillText(s, x, y);
    return n;
  }
  function plain(g, s, x, y, size, col, mw) {
    fitFont(g, s, size, mw);
    g.fillStyle = col;
    g.fillText(s, x, y);
  }
  // ---- pictures kept by name and size: painted once, laid down after that
  let KEPT = new Map();
  function keptTrim() { if (KEPT.size > 160) { KEPT = new Map(); } }   // between two duels, never in the middle of one
  function kept(id, w, h, paint) {
    const key = id + '|' + Math.round(w * 2) + '|' + Math.round(h * 2);
    let c = KEPT.get(key);
    if (c) { return c; }
    c = document.createElement('canvas');
    const d = DPR();
    c.width = Math.max(1, Math.ceil(w * d));
    c.height = Math.max(1, Math.ceil(h * d));
    c.id = id;
    const g = c.getContext('2d');
    if (g) { g.setTransform(c.width / w, 0, 0, c.height / h, 0, 0); g.textAlign = 'center'; g.textBaseline = 'middle'; paint(g, w, h); }
    KEPT.set(key, c);
    return c;
  }
  // one block of the game (game/ui.js sprite): contact shadow, lip, lit face, light rim, gloss. bot = the rival's: a small robot's face on it
  // 1.9.0 L5 F4: rel = the relief of the player's own pieces (game/pieces.js, in the page this one is inside), only on their own and from 22 px
  function reliefs() { try { return (window.parent && window.parent.TzPieces) || null; } catch (e) { return null; } }   // another site's page around ours cannot be read
  const worn = () => { const R = reliefs(); return R ? R.worn() : ''; };
  function paintTile(g, w, h, col, bot, rel) {
    const s = Math.min(w, h), i = s * 0.045, bw = w - 2 * i, bh = h - 2 * i, r = s * 0.22, lip = s * 0.1;
    g.fillStyle = 'rgba(0,18,28,.34)'; rr(g, i, i + s * 0.035, bw, bh, r);
    g.fillStyle = ink(col, -0.36); rr(g, i, i, bw, bh, r);
    const f = g.createRadialGradient(w * 0.5, h * 0.28, 0, w * 0.5, h * 0.28, s * 0.8);
    f.addColorStop(0, ink(col, 0.4)); f.addColorStop(0.62, col); f.addColorStop(1, ink(col, -0.18));
    g.fillStyle = f; rr(g, i, i, bw, bh - lip, r);
    if (rel && reliefs()) {
      g.save(); box(g, i, i, bw, bh - lip, r); g.clip();
      reliefs().draw(g, rel, { x: i, y: i, w: bw, h: bh - lip, one: 1, light: ink(col, 0.75), dark: ink(col, -0.6) });
      g.restore();
    }
    g.strokeStyle = fall(g, i, i + bh * 0.6, 'rgba(255,255,255,.6)', 'rgba(255,255,255,0)');
    g.lineWidth = Math.max(1, s * 0.035);
    box(g, i + s * 0.02, i + s * 0.02, bw - s * 0.04, bh - lip - s * 0.04, r * 0.9); g.stroke();
    g.fillStyle = fall(g, i + s * 0.07, i + s * 0.3, 'rgba(255,255,255,.4)', 'rgba(255,255,255,0)');
    rr(g, i + s * 0.12, i + s * 0.07, bw - s * 0.24, s * 0.2, s * 0.09);
    if (bot) { visor(g, w / 2, i + (bh - lip) * 0.56, s, col); }
  }
  function visor(g, x, y, s, col) {
    g.fillStyle = ink(col, -0.62); rr(g, x - s * 0.27, y - s * 0.15, s * 0.54, s * 0.3, s * 0.13);
    g.fillStyle = '#d6f6ff';
    for (const a of [-1, 1]) { g.beginPath(); g.arc(x + a * s * 0.125, y, s * 0.062, 0, TAU); g.fill(); }
  }
  // a square at (x, y); one picture per colour for the board's size and one for the small ones, whatever the size it is drawn at
  // small ones come in three sizes: a piece that grows on its way took a new picture in every frame
  const snap8 = (v) => Math.max(8, Math.ceil(v / 8) * 8);
  function tileOf(w, h, col, bot) {
    const big = w > G.Z.w * 0.45, bw = big ? G.Z.w : snap8(w), bh = big ? G.Z.h : snap8(h), eyes = bot && w > 11;
    let id = bot ? 'dot' : 'tile';
    if (eyes) { id = 'bot'; }
    const rel = !bot && Math.min(w, h) >= 22 ? G.rel || '' : '';
    return kept(id + rel + col, bw, bh, (q, a, b) => paintTile(q, a, b, col, eyes, rel));
  }
  function sq(g, x, y, w, h, col, bot) { g.drawImage(tileOf(w, h, col, bot), x, y, w, h); }
  // the pictures the first moves need, one a frame while the board opens and its card is read
  function warm() {
    const Z = G.Z, n = G.warm++, cols = G.mine;
    if (n < cols.length) { tileOf(Z.w, Z.h, cols[n], false); }
    if (n === cols.length) { tileOf(Z.w, Z.h, G.rcol, true); }
    if (n === cols.length + 1) { handOf(handCol()); }
    if (n === cols.length + 2) { handOf(G.me); }
    if (n === cols.length + 3) { kept('halo', 96, 96, paintHalo); }
  }
  function paintBomb(g, w, h) {
    const s = Math.min(w, h), x = w / 2, y = h * 0.56, f = g.createRadialGradient(x - s * 0.12, y - s * 0.14, 0, x, y, s * 0.4);
    f.addColorStop(0, '#8b97a8'); f.addColorStop(0.5, '#3b4350'); f.addColorStop(1, '#1b2029');
    g.fillStyle = f; g.beginPath(); g.arc(x, y, s * 0.36, 0, TAU); g.fill();
    g.strokeStyle = '#ffd257'; g.lineWidth = s * 0.07; g.stroke();
  }
  const badge = (id) => (M.rules && M.rules.badge ? M.rules.badge(id) : null);
  function piece(g, p, x, y, w, h, bot) {
    if (p.bomb) {   // four squares: one round bomb over them
      const a = w * p.w, b = h * p.h, im = badge('bomb');
      g.drawImage(im || kept('bomb', a, b, paintBomb), x - a / 2, y - b / 2, a, b);
      return;
    }
    for (const c of p.c) { sq(g, x + (c[0] - p.w / 2) * w, y + (c[1] - p.h / 2) * h, w, h, p.col, bot); }
  }
  // the shade under a piece held over the board
  function shadeOf(g, p, x, y, w, h) {
    if (p.bomb) { return; }
    g.fillStyle = 'rgba(8,24,32,.28)';
    for (const c of p.c) { rr(g, x + (c[0] - p.w / 2) * w + 2, y + (c[1] - p.h / 2) * h + h * 0.24, w - 4, h - 2, w * 0.24); }
  }
  // ---- the robot's hand: a cap in its colour and three soft fingers. It brings a piece and goes; it never rests on the board
  const HAND = 62;
  // a round glove seen from above, its cuff in the player's colour: parts = [x, y, w, h, r, colour], on a square of 64
  const GLOVE = ['#ffffff', '#d5dfe6'];
  function gloved(g, parts, col) {
    for (const [lw, line] of [[9, '#fff'], [4.5, '#3a2a20'], [0, '']]) {
      for (const [x, y, w, h, r, c] of parts) {
        box(g, x, y, w, h, r);
        if (lw) { g.lineWidth = lw; g.strokeStyle = line; g.lineJoin = 'round'; g.stroke(); continue; }
        g.fillStyle = c ? fall(g, y, y + h, ink(col, 0.35), col, ink(col, -0.25)) : fall(g, y, y + h, ...GLOVE);
        g.fill();
      }
    }
  }
  const GRAB = [[8, 30, 11, 25, 5.5], [20, 33, 11.5, 27, 5.7], [32.5, 33, 11.5, 27, 5.7], [45, 30, 11, 25, 5.5], [9, 15, 46, 28, 13], [18, 6, 28, 13, 5, 1]];
  function paintHand(g, w, h, col) {
    g.scale(w / 64, h / 64);
    gloved(g, GRAB, col);
    g.strokeStyle = 'rgba(58,42,32,.55)'; g.lineWidth = 1.8; g.lineCap = 'round';
    for (const x of [19.5, 32, 44.5]) { g.beginPath(); g.moveTo(x, 36); g.lineTo(x, 45); g.stroke(); }
    g.fillStyle = 'rgba(255,255,255,.55)'; rr(g, 22, 8, 12, 3, 1.5);
  }
  // the glove that shows the first move: its finger's tip at the top left
  const POINT = [[13, 6, 12, 34, 6], [24, 26, 11, 20, 5.5], [34, 28, 11, 18, 5.5], [44, 30, 10, 16, 5], [13, 32, 41, 21, 10], [20, 49, 28, 12, 5, 1]];
  function paintPoint(g, w, h) {
    g.scale(w / 64, h / 64);
    gloved(g, POINT, ME_VS);
    g.strokeStyle = 'rgba(58,42,32,.55)'; g.lineWidth = 1.8; g.lineCap = 'round';
    for (const x of [24.5, 34.5, 44.5]) { g.beginPath(); g.moveTo(x, 32); g.lineTo(x, 40); g.stroke(); }
  }
  const handOf = (col) => kept('hand' + col, HAND, HAND, (q, w, h) => paintHand(q, w, h, col));
  function hand(g, x, y, col) { g.drawImage(handOf(col), x - HAND / 2, y - HAND * 0.78, HAND, HAND); }
  // ---- small pictures: a coin, the gold / ice / tower squares, the squares under the cloud
  function disc(g, x, y, r, col) { g.fillStyle = col; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); }
  function paintCoin(g, w, h) {
    const r = Math.min(w, h) / 2 - 1, x = w / 2, y = h / 2;
    disc(g, x, y + r * 0.08, r * 0.92, '#a8640c');
    disc(g, x, y - r * 0.04, r * 0.92, fall(g, y - r, y + r, '#ffe998', '#ffc83c', '#f0a020'));
    disc(g, x, y, r * 0.66, '#d98d14');
    disc(g, x, y + r * 0.05, r * 0.6, fall(g, y - r * 0.6, y + r * 0.6, '#ffb92e', '#ffdc6b'));
    disc(g, x - r * 0.42, y - r * 0.48, r * 0.14, 'rgba(255,255,255,.75)');
  }
  function drawCoin(g, x, y, d) {   // the game's own coin; the painted one until its picture is here
    const im = art('art/city/coin.webp');
    g.drawImage(im ? kept('coin2', d, d, (q, w, h) => q.drawImage(im, 0, 0, w, h)) : kept('coin', d, d, paintCoin), x - d / 2, y - d / 2, d, d);
  }
  function paintGold(g, w, h) {   // an empty square worth three
    const s = Math.min(w, h), i = s * 0.09;
    g.fillStyle = '#b5700c'; rr(g, i, i, w - 2 * i, h - 2 * i, s * 0.18);
    g.fillStyle = fall(g, i, h - i, '#ffe38a', '#f7b42c'); rr(g, i, i + s * 0.045, w - 2 * i, h - 2 * i - s * 0.09, s * 0.17);
    g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = s * 0.04; box(g, i + s * 0.09, i + s * 0.12, w - 2 * i - s * 0.18, h - 2 * i - s * 0.24, s * 0.11); g.stroke();
    word(g, '×3', w / 2, h * 0.52, Math.round(s * 0.42), '#fff', w * 0.8, '#8a4f06');
  }
  function paintTower(g, w, h) {   // a tall building: it needs two pieces
    const s = Math.min(w, h);
    paintTile(g, w, h, '#d9c6a0');
    for (let k = 0; k < 6; k++) {
      const c = k % 3, r = Math.trunc(k / 3);
      g.fillStyle = '#7d6847'; rr(g, w * (0.21 + c * 0.215), h * (0.2 + r * 0.3), w * 0.15, h * 0.21, s * 0.04);
      g.fillStyle = (r + c) % 3 ? '#9fdcf0' : '#ffe08a'; rr(g, w * (0.23 + c * 0.215), h * (0.225 + r * 0.3), w * 0.11, h * 0.16, s * 0.03);
    }
  }
  function paintShut(g, w, h) {   // under the cloud: nothing can be put here
    const s = Math.min(w, h), i = s * 0.09;
    g.save();
    box(g, i, i, w - 2 * i, h - 2 * i, s * 0.18); g.clip();
    g.fillStyle = '#7f98a3'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#a9bdc6'; g.lineWidth = s * 0.1;
    g.beginPath(); for (let k = -3; k < 5; k++) { g.moveTo(k * s * 0.28, h); g.lineTo(k * s * 0.28 + h, 0); } g.stroke();
    g.restore();
    g.strokeStyle = '#e6eff3'; g.lineWidth = Math.max(1, s * 0.045); box(g, i, i, w - 2 * i, h - 2 * i, s * 0.18); g.stroke();
  }
  function paintIce(g, w, h) {
    const s = Math.min(w, h), i = s * 0.06, a = w - 2 * i, b = h - 2 * i;
    g.fillStyle = '#4c93b5'; rr(g, i, i, a, b, s * 0.2);
    g.fillStyle = fall(g, i, h - i, '#f1fcff', '#a9def3', '#86c9e8'); rr(g, i, i, a, b - s * 0.09, s * 0.2);
    g.strokeStyle = 'rgba(255,255,255,.95)'; g.lineWidth = s * 0.05; box(g, i + s * 0.1, i + s * 0.1, a - s * 0.2, b - s * 0.29, s * 0.12); g.stroke();
    g.lineWidth = s * 0.07; g.lineCap = 'round';
    g.beginPath(); g.moveTo(w * 0.3, h * 0.5); g.lineTo(w * 0.5, h * 0.28); g.moveTo(w * 0.42, h * 0.62); g.lineTo(w * 0.7, h * 0.32); g.stroke();
  }
  const flat = (g, id, x, y, w, h, paint) => g.drawImage(kept(id, G.Z.w, G.Z.h, paint), x, y, w, h);
  function drawFace(g, im, x, y, s) { if (im) { g.drawImage(im, x - s / 2, y - s / 2, s, s); } }

  // ---------------- where everything stands: one column of 480 px at most, from the safe area above to the one below ----------------
  const FR = 12;   // the wooden frame's width
  const LY = { x: 0, w: 360, low: false, bar: 50, vy: 58, vh: 62, ry: 122, rh: 34, ty: 560, th: 104, fy: 676, fh: 52, top: 170, bot: 540 };
  function layout() {
    const H = M.H, w = Math.min(M.W, 480), low = H - SAT - SAB < 688;
    LY.w = w; LY.x = (M.W - w) / 2; LY.low = low;
    LY.bar = SAT + (low ? 54 : 56);
    LY.vy = LY.bar + (low ? 9 : 14); LY.vh = low ? 52 : 60;
    LY.ry = LY.vy + LY.vh; LY.rh = low ? 28 : 34;
    LY.fh = low ? 50 : 56; LY.fy = H - SAB - (low ? 0 : 2) - LY.fh;
    LY.th = low ? 88 : 108; LY.ty = LY.fy - (low ? 9 : 14) - LY.th;
    LY.top = LY.ry + LY.rh + FR + (low ? 10 : 16);
    LY.bot = LY.ty - FR - (low ? 16 : 24);
    if (G) { placeBoard(w); }
  }
  // the block's own shape in nearly square cells, in the middle of the room between the scores and the tray
  function placeBoard(w) {
    const k = G.k, Z = G.Z, wide = Math.max(0.88, Math.min(1.14, (k.x1 - k.x0) / G.nx / ((k.y1 - k.y0) / G.ny) || 1));
    const h = Math.max(8, Math.min(54 / wide, (w - 2 * FR - 16) / G.nx / wide, (LY.bot - LY.top) / G.ny));
    Z.h = h; Z.w = h * wide;
    Z.x = M.W / 2 - Z.w * G.nx / 2;
    Z.y = (LY.top + LY.bot) / 2 - h * G.ny / 2;
    G.stage = null;
    G.sign = null;
    G.card = null;
    if (!drag) { G.arm.x = M.W / 2; G.arm.y = LY.ty + LY.th / 2; }
  }
  M.on('resize', () => { if (G) { safeAreas(); layout(); M.kick(); } });
  // ---------------- the still picture ----------------
  const ART = {};
  // a picture of art/ -> the image once it is there, else null; when it arrives it asks for a frame (still: and for the still picture again)
  function art(path, still) {
    if (!ART[path]) {
      const im = new Image();
      ART[path] = im;
      im.decoding = 'async';
      im.onload = () => { if (G) { if (still) { G.stage = null; } M.kick(); } };
      im.src = path;
    }
    const im = ART[path];
    return im.complete && im.naturalWidth > 0 ? im : null;
  }
  const TREES = 'art/props/trees.webp', CARS = 'art/props/cars.webp', WOOD = 'art/duel/wood.webp', PUFF = 'art/fx/puff.webp', HAMMER = 'art/duel/hammer.webp', VIDEO = 'art/duel/video.webp';
  M.on('city:loaded', () => { for (const p of [TREES, CARS, WOOD]) { art(p, true); } for (const p of [PUFF, HAMMER, VIDEO]) { art(p); } });
  const seedOf = (n) => { const v = Math.sin(n * 127.1 + 11.7) * 43758.5453; return v - Math.floor(v); };
  const ROOFS = ['#e79b74', '#f1c58c', '#eadbb8', '#d98a68', '#f4dfc4', '#e3b07e', '#cfd6cf'];
  // world metres -> the board's place on the screen, the streets round it included
  function mapper() {
    const k = G.k, Z = G.Z, sx = Z.w * G.nx / (k.x1 - k.x0), sy = Z.h * G.ny / (k.y1 - k.y0);
    return { sx, sy, X: (x) => Z.x + (x - k.x0) * sx, Y: (y) => Z.y + (y - k.y0) * sy };
  }
  function outline(g, p, m, dx, dy) {
    g.beginPath();
    p.forEach((q, i) => { if (i) { g.lineTo(m.X(q[0]) + dx, m.Y(q[1]) + dy); } else { g.moveTo(m.X(q[0]) + dx, m.Y(q[1]) + dy); } });
    g.closePath();
  }
  // the city's real blocks round this one, from above, at the board's own scale: roofs with their shade, trees, parked cars
  function paintCity(g) {
    const W = M.W, H = M.H, m = mapper(), pad = 3.4 * m.sx;
    g.fillStyle = fall(g, 0, H, '#c3cccb', '#a7b3b4'); g.fillRect(0, 0, W, H);
    const near = ((M.C && M.C.K) || []).filter((q) => m.X(q.x1) > -60 && m.X(q.x0) < W + 60 && m.Y(q.y1) > -60 && m.Y(q.y0) < H + 60);
    const at4 = (q, e) => [m.X(q.x0) - e, m.Y(q.y0) - e, (q.x1 - q.x0) * m.sx + 2 * e, (q.y1 - q.y0) * m.sy + 2 * e];
    g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 2; g.setLineDash([10, 12]);
    for (const q of near) { box(g, ...at4(q, pad * 2.6), 14); g.stroke(); }
    g.setLineDash([]);
    for (const q of near) {
      const [x, y, w, h] = at4(q, pad);
      g.fillStyle = 'rgba(40,60,66,.3)'; rr(g, x, y + 3, w, h, 10);
      g.fillStyle = '#eee3cb'; rr(g, x, y, w, h, 10);
      g.fillStyle = '#a5cc86'; rr(g, ...at4(q, 0), 6);
    }
    for (const q of near) { if (q !== G.k) { for (const b of q.b || []) { paintRoof(g, M.C.B[b], b, m); } } }
    near.forEach((q, n) => paintStreet(g, q, n, m, pad));
    const l = g.createRadialGradient(W * 0.2, 0, 0, W * 0.2, 0, H);
    l.addColorStop(0, 'rgba(255,248,220,.5)'); l.addColorStop(0.5, 'rgba(255,248,220,.12)'); l.addColorStop(1, 'rgba(18,50,60,.3)');
    g.fillStyle = l; g.fillRect(0, 0, W, H);
  }
  function paintRoof(g, b, n, m) {
    if (!b || !b.p || b.p.length < 3) { return; }
    const up = Math.min(12, 3 + (Number(b.h) || 12) * 0.22), c = ROOFS[Math.floor(seedOf(n) * ROOFS.length)];
    g.fillStyle = 'rgba(40,50,60,.28)'; outline(g, b.p, m, up * 0.7, up); g.fill();
    g.fillStyle = ink(c, -0.25); outline(g, b.p, m, 0, 0); g.fill();
    g.fillStyle = c; outline(g, b.p, m, -1.5, -up * 0.45); g.fill();
    g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 1.4; g.stroke();
  }
  // trees on the pavement and cars at the kerb, on the four sides of a block
  function paintStreet(g, q, n, m, pad) {
    const trees = art(TREES, true), cars = art(CARS, true), x0 = m.X(q.x0), x1 = m.X(q.x1), y0 = m.Y(q.y0), y1 = m.Y(q.y1);
    for (let t = 0; t < 4; t++) {
      const far = t % 2 ? 1 : -1, along = t < 2, len = along ? x1 - x0 : y1 - y0;
      for (let d = 24; d < len - 14; d += 46) {
        const v = seedOf(n * 97 + t * 13 + d), tree = v < 0.55, e = pad * (tree ? 0.3 : 1.9), car = v > 0.74;
        const edge = along ? (far > 0 ? y1 : y0) + far * e : (far > 0 ? x1 : x0) + far * e, x = along ? x0 + d : edge, y = along ? edge : y0 + d;
        if (tree && trees) { g.drawImage(trees, v < 0.3 ? 0 : 64, 0, 64, 64, x - 11, y - 13, 22, 22); }
        if (car && cars) { parked(g, cars, x, y, along, v); }
      }
    }
  }
  function parked(g, im, x, y, along, v) {
    const c = Math.floor(v * 997) % 5, r = Math.floor(v * 1301) % 4;
    g.save();
    g.translate(x, y);
    if (along) { g.rotate(Math.PI / 2); }
    g.fillStyle = 'rgba(30,45,50,.3)'; rr(g, -7, -12, 16, 27, 5);
    g.drawImage(im, c * 32, r * 56, 32, 56, -8, -14, 16, 28);
    g.restore();
  }
  function woody(g, x, y, w, h, top, low) {   // a rectangle of the game's wood
    const im = art(WOOD, true);
    g.fillStyle = fall(g, y, y + h, top, low); g.fillRect(x, y, w, h);
    if (!im) { return; }
    g.save();
    g.beginPath(); g.rect(x, y, w, h); g.clip();
    g.globalAlpha = 0.55;
    for (let a = x; a < x + w; a += 256) { for (let b = y; b < y + h; b += 128) { g.drawImage(im, a, b, 256, 128); } }
    g.restore();
  }
  // a soft shadow in seven plain boxes: a real blur over a third of the screen is slow on a weak phone
  function softShade(g, x, y, w, h, r) {
    g.fillStyle = 'rgba(16,36,44,.075)';
    for (let e = 12; e >= -6; e -= 3) { rr(g, x - e, y - e, w + 2 * e, h + 2 * e, r + e); }
  }
  function paintFrame(g, x, y, w, h) {
    const f = FR, R = 20;
    softShade(g, x - f, y - f + 14, w + 2 * f, h + 2 * f, R);
    g.fillStyle = '#80562f'; rr(g, x - f, y - f + 5, w + 2 * f, h + 2 * f, R);
    g.save();
    box(g, x - f, y - f, w + 2 * f, h + 2 * f, R); g.clip();
    woody(g, x - f, y - f, w + 2 * f, h + 2 * f, '#d8a668', '#a9743e');
    g.restore();
    g.strokeStyle = fall(g, y - f, y + h * 0.6, 'rgba(255,255,255,.75)', 'rgba(255,255,255,.1)'); g.lineWidth = 1.6; box(g, x - f + 1.4, y - f + 1.4, w + 2 * f - 2.8, h + 2 * f - 2.8, R - 1); g.stroke();
    g.strokeStyle = 'rgba(80,44,14,.55)'; g.lineWidth = 1; box(g, x - f + 0.5, y - f + 0.5, w + 2 * f - 1, h + 2 * f - 1, R); g.stroke();
    g.fillStyle = '#5c3713'; rr(g, x - 4.5, y - 4.5, w + 9, h + 9, 12);
  }
  function paintBoard(g) {
    const Z = G.Z, x = Z.x, y = Z.y, w = Z.w * G.nx, h = Z.h * G.ny;
    paintFrame(g, x, y, w, h);
    g.save();
    box(g, x - 3, y - 3, w + 6, h + 6, 11); g.clip();
    g.fillStyle = BASE; g.fillRect(x - 3, y - 3, w + 6, h + 6);
    const p = g.createRadialGradient(x + w / 2, y + h * 0.4, w * 0.05, x + w / 2, y + h * 0.4, w * 0.75);
    p.addColorStop(0, 'rgba(120,200,215,.2)'); p.addColorStop(1, 'rgba(0,0,0,.16)');
    g.fillStyle = p; g.fillRect(x - 3, y - 3, w + 6, h + 6);
    paintGarden(g);
    for (const c of G.cells) { paintWell(g, x + c[0] * Z.w, y + c[1] * Z.h, Z.w, Z.h); }
    paintPlan(g);
    if (has('mirror')) { g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 2; g.setLineDash([5, 6]); g.beginPath(); g.moveTo(x + w / 2, y); g.lineTo(x + w / 2, y + h); g.stroke(); g.setLineDash([]); }
    g.fillStyle = fall(g, y - 3, y + 16, 'rgba(0,0,0,.36)', 'rgba(0,0,0,0)'); g.fillRect(x - 3, y - 3, w + 6, 19);
    g.restore();
  }
  function paintWell(g, x, y, w, h) {
    const s = Math.min(w, h), i = s * 0.07, a = w - 2 * i, b = h - 2 * i, r = s * 0.18, t = Math.max(1.5, s * 0.05);
    g.fillStyle = 'rgba(255,255,255,.13)'; rr(g, x + i, y + i + 1.2, a, b, r);
    g.fillStyle = '#143039'; rr(g, x + i, y + i, a, b, r);
    g.fillStyle = '#234b5a'; rr(g, x + i + 0.5, y + i + t, a - 1, b - t - 0.5, r);
    g.fillStyle = fall(g, y + i + t, y + i + b, 'rgba(0,0,0,.26)', 'rgba(0,0,0,0)', 'rgba(255,255,255,.07)'); rr(g, x + i + 0.5, y + i + t, a - 1, b - t - 0.5, r);
  }
  // the real floor plan of the block's buildings, faint, in the squares
  function paintPlan(g) {
    const m = mapper();
    g.strokeStyle = 'rgba(168,226,236,.26)'; g.lineWidth = 1.3; g.lineJoin = 'round';
    for (const b of G.k.b || []) { const q = M.C.B[b]; if (q && q.p) { outline(g, q.p, m, 0, 0); g.stroke(); } }
  }
  // what is not built is the block's garden: grass, a hedge, trees, a fountain where there is room for one
  const open = (i, j) => i >= 0 && j >= 0 && i < G.nx && j < G.ny && at(i, j) < 0;
  function gardenCells() {
    const all = [];
    for (let j = 0; j < G.ny; j++) { for (let i = 0; i < G.nx; i++) { if (open(i, j)) { all.push([i, j]); } } }
    return all;
  }
  function hedge(g, all, dy) {
    const Z = G.Z, w = Z.w, h = Z.h;
    g.beginPath();
    for (const [i, j] of all) {
      const x = Z.x + i * w, y = Z.y + j * h + dy;
      if (!open(i, j - 1)) { g.moveTo(x + 2, y + 2); g.lineTo(x + w - 2, y + 2); }
      if (!open(i, j + 1)) { g.moveTo(x + 2, y + h - 3); g.lineTo(x + w - 2, y + h - 3); }
      if (!open(i - 1, j)) { g.moveTo(x + 2, y + 2); g.lineTo(x + 2, y + h - 3); }
      if (!open(i + 1, j)) { g.moveTo(x + w - 2, y + 2); g.lineTo(x + w - 2, y + h - 3); }
    }
    g.stroke();
  }
  function fountainAt(all) {   // the 2 x 2 opening nearest the middle
    let best = null, bd = 1e9;
    for (const [i, j] of all) {
      const d = Math.hypot(i + 1 - G.nx / 2, j + 1 - G.ny / 2);
      if (d < bd && open(i + 1, j) && open(i, j + 1) && open(i + 1, j + 1)) { bd = d; best = [i, j]; }
    }
    return best;
  }
  function paintGarden(g) {
    const Z = G.Z, w = Z.w, h = Z.h, all = gardenCells(), f = fountainAt(all);
    for (const [i, j] of all) { g.fillStyle = (i + j) % 2 ? '#84c463' : '#7abb5a'; g.fillRect(Z.x + i * w - 0.5, Z.y + j * h - 0.5, w + 1, h + 1); }
    g.lineCap = 'round';
    g.strokeStyle = '#35752f'; g.lineWidth = 6; hedge(g, all, 1.5);
    g.strokeStyle = '#57a344'; g.lineWidth = 4; hedge(g, all, 0);
    if (f) { paintFountain(g, Z.x + (f[0] + 1) * w, Z.y + (f[1] + 1) * h, Math.min(w, h) * 0.62); }
    for (const [i, j] of all) {
      const v = seedOf(i * 17 + j * 41 + (G.k.i || 0)), wet = f && i - f[0] >= 0 && i - f[0] < 2 && j - f[1] >= 0 && j - f[1] < 2;
      if (!wet && v > 0.22) { gardenTree(g, Z.x + (i + 0.5) * w + (v - 0.6) * 6, Z.y + (j + 0.5) * h, Math.min(w, h) * (0.66 + 0.2 * v), v); }
    }
  }
  function gardenTree(g, x, y, s, v) {
    const im = art(TREES, true);
    g.fillStyle = 'rgba(20,60,20,.3)'; g.beginPath(); g.arc(x + 3, y + s * 0.16, s * 0.42, 0, TAU); g.fill();
    if (im) { g.drawImage(im, 64 * Math.floor(v * 4), 0, 64, 64, x - s / 2, y - s / 2, s, s); }
  }
  function paintFountain(g, x, y, r) {
    for (const [a, c, dy] of [[1.28, '#e9dcb9', 0], [1, '#a89468', 3], [1, '#f3ead0', 0], [0.82, '#3f97bd', 0], [0.76, '#6fcbe6', 1], [0.34, '#f3ead0', 0], [0.2, '#8fe0f2', 0]]) { disc(g, x, y + dy, r * a, c); }
    g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 1.5; g.beginPath(); g.arc(x, y, r * 0.56, -2.6, -1.2); g.stroke();
  }
  // the block's street on an enamel plate, as on its corner
  function streetName(k) {
    const c = window['CITY_STREETS'], l = c && c[sv.city];
    return String((l && l[k.i]) || (k.names && k.names[0]) || '');
  }
  // the street's plate hangs over the frame, also over the yellow one of the double points: a picture of its own
  function drawSign(g) {
    const w = Math.min(LY.w - 24, G.Z.w * G.nx + 2 * FR), h = 32;
    if (!G.sign) { G.sign = kept('sign' + sv.city + G.k.i + '_' + Math.round(w), w, h, (c) => paintSign(c, w / 2, 14, w)); }
    g.drawImage(G.sign, M.W / 2 - w / 2, G.Z.y - FR + 1 - 14, w, h);
  }
  function paintSign(g, x, y, room) {
    let t = streetName(G.k);
    if (!t) { return; }
    g.textAlign = 'center'; g.textBaseline = 'middle';
    fitFont(g, t, 14, room - 34);
    while (t.length > 8 && g.measureText(t).width > room - 34) { t = t.slice(0, -2).trim() + '…'; }
    const w = g.measureText(t).width + 26, h = 24;
    g.fillStyle = 'rgba(30,20,8,.4)'; rr(g, x - w / 2, y - h / 2 + 3, w, h, 7);
    g.fillStyle = '#fff'; rr(g, x - w / 2, y - h / 2, w, h, 7);
    g.fillStyle = fall(g, y - h / 2, y + h / 2, '#3b78c4', '#1f4f94'); rr(g, x - w / 2 + 2, y - h / 2 + 2, w - 4, h - 4, 5);
    g.fillStyle = '#fff'; g.fillText(t, x, y + 0.5);
  }
  // the wooden bar above, and the tray: a plate of the board's own surface in a thin wooden rim, a pad under each piece
  function paintBars(g) {
    const W = M.W, h = LY.bar, x = LY.x + 10, w = LY.w - 20, y = LY.ty, th = LY.th, n = G.R.hand, pw = (w - 16) / n;
    g.fillStyle = 'rgba(16,36,44,.3)'; g.fillRect(0, 0, W, h + 7);
    g.fillStyle = '#6d4420'; g.fillRect(0, 0, W, h + 4);
    woody(g, 0, 0, W, h, '#d8a668', '#b07a42');
    g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(0, h - 1.5, W, 1.5);
    const f = LY.fy - (LY.low ? 6 : 9);   // the shelf of the helper buttons, down to the edge of the screen
    g.fillStyle = 'rgba(16,36,44,.3)'; g.fillRect(0, f - 5, W, 5);
    woody(g, 0, f, W, M.H - f, '#c08a50', '#8f5f31');
    g.fillStyle = '#e2b67c'; g.fillRect(0, f, W, 2.5);
    softShade(g, x, y + 8, w, th, 22);
    g.fillStyle = '#80562f'; rr(g, x, y + 3, w, th, 22);
    g.fillStyle = fall(g, y, y + th, '#cf9c5e', '#a26f3b'); rr(g, x, y, w, th, 22);
    g.fillStyle = fall(g, y, y + th, '#33677a', '#254d5c'); rr(g, x + 4, y + 4, w - 8, th - 8, 18);
    for (let k = 0; k < n; k++) {
      const px = x + 8 + pw * k + 3;
      g.fillStyle = 'rgba(255,255,255,.12)'; rr(g, px, y + 11, pw - 6, th - 20, 14);
      g.fillStyle = 'rgba(8,30,40,.34)'; rr(g, px, y + 10, pw - 6, th - 20, 14);
    }
  }
  let stageCv = null;
  function stage() {
    if (G.stage) { return G.stage; }
    if (!stageCv) { stageCv = document.createElement('canvas'); }
    const c = stageCv, d = DPR(), w = Math.round(M.W * d), h = Math.round(M.H * d);
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const g = c.getContext('2d');
    if (g) {
      g.setTransform(d, 0, 0, d, 0, 0);
      g.globalAlpha = 1;
      paintCity(g);
      paintBoard(g);
      paintBars(g);
    }
    G.stage = c;
    return c;
  }

  // ---------------- the squares ----------------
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
  function paintRim(g, w, h) {   // this square counts double
    const s = Math.min(w, h);
    box(g, s * 0.085, s * 0.085, w - s * 0.17, h - s * 0.2, s * 0.2);
    g.strokeStyle = '#a4620a'; g.lineWidth = s * 0.13; g.stroke();
    g.strokeStyle = '#ffd34a'; g.lineWidth = s * 0.085; g.stroke();
  }
  const falling = (z, now) => now < G.pop[z] + G.fall[z];
  function drawOwned(g, z, x0, y0, w0, h0, now) {
    setBox(z, x0, y0, w0, h0, now);
    const x = BOX.x, y = BOX.y, w = BOX.w, h = BOX.h;
    sq(g, x, y, w, h, G.col[z], G.s[z] === 2);
    if (G.x2[z]) { flat(g, 'rim', x, y, w, h, paintRim); }
    if (G.gold[z] && !falling(z, now)) { drawCoin(g, x + w * 0.76, y + h * 0.24, Math.round(G.Z.w * 0.46)); }
  }
  // ice just cracked: four shards fall away
  function drawShards(g, z, x, y, w, h, u) {
    g.globalAlpha = G.al * (1 - u);
    g.fillStyle = G.tw[z] ? STONE : ICE;
    for (let k = 0; k < 4; k++) {
      const side = k % 2;
      rr(g, x + w * (0.12 + 0.42 * side) + (side ? 1 : -1) * u * w * 0.35, y + h * (0.12 + 0.4 * (k >> 1)) + u * u * h * 0.7, w * 0.32 * (1 - u * 0.5), h * 0.28 * (1 - u * 0.5), w * 0.08);
    }
    g.globalAlpha = G.al;
  }
  // a square of a cleared line: it waits for the wave, swells a little and shrinks away
  function drawWaiting(g, z, x, y, now) {
    setBox(z, x, y, G.Z.w, G.Z.h, now);
    sq(g, BOX.x, BOX.y, BOX.w, BOX.h, G.wc[z], G.ws[z] === 2);
  }
  function drawWave(g, z, x, y, w, h, v) {
    const k = (1 + 0.5 * v) * (1 - v * v), a = x + w * (1 - k) / 2, b = y + h * (1 - k) / 2;
    sq(g, a, b, w * k, h * k, G.wc[z], G.ws[z] === 2);
    g.globalAlpha = G.al * (1 - v) * 0.8;
    g.fillStyle = '#fff'; rr(g, a, b, w * k, h * k, w * 0.2);
    g.globalAlpha = G.al;
  }
  function drawHard(g, x, y, w, h, tower) { if (tower) { flat(g, 'tower', x, y, w, h, paintTower); } else { flat(g, 'ice', x, y, w, h, paintIce); } }
  function drawEmpty(g, z, x, y, w, h, now) {
    if (cloudAt(G.cells[z][0], G.cells[z][1])) { flat(g, 'shut', x, y, w, h, paintShut); }
    if (G.ice[z]) { drawHard(g, x, y, w, h, G.ice[z] === TOWER); return; }
    if (G.gold[z]) { flat(g, 'gold', x, y, w, h, paintGold); }
    const v = (now - G.wv[z]) / WAVE_MS;
    if (v <= 0) { drawWaiting(g, z, x, y, now); } else if (v < 1) { drawWave(g, z, x, y, w, h, v); }
    const u = (now - G.crk[z]) / 400;
    if (u >= 0 && u < 1) { drawShards(g, z, x, y, w, h, u); }
  }
  // the end: the block fills with the winner's pieces, from the middle out
  function drawTaken(g, z, x, y, now) {
    const c = G.cells[z], w = G.Z.w, h = G.Z.h, u = (now - G.res.t - 60 * Math.hypot(c[0] + 0.5 - G.nx / 2, c[1] + 0.5 - G.ny / 2)) / 260, won = G.res.won;
    if (u <= 0) { return false; }
    const k = u < 1 ? 0.6 + 0.4 * u + 0.18 * Math.sin(u * Math.PI) : 1;
    sq(g, x + w * (1 - k) / 2, y + h * (1 - k) / 2, w * k, h * k, won ? G.mine[(c[0] + c[1]) % G.mine.length] : rivalCol(), !won);
    return true;
  }
  const onTop = (z, now) => now < G.brk[z] || (landing(z, now) && (G.s[z] > 0 || now < G.wv[z]));
  // what a tile still above its square leaves to see: the ice or the tower it is about to break, the gold
  function underLate(g, z, x, y, w, h, now) {
    if (now < G.brk[z]) { drawHard(g, x, y, w, h, !!G.tw[z]); } else if (G.gold[z] && falling(z, now)) { flat(g, 'gold', x, y, w, h, paintGold); }
  }
  function drawCells(g, now, Z) {
    const w = Z.w, h = Z.h;
    let late = 0;
    for (let z = 0; z < G.n; z++) {
      const c = G.cells[z], x = Z.x + c[0] * w;
      let y = Z.y + c[1] * h;
      if (G.res && drawTaken(g, z, x, y, now)) { continue; }
      if (onTop(z, now)) { underLate(g, z, x, y, w, h, now); G.late[late++] = z; continue; }   // after the others: it comes down over them
      y += nudge(c, h, now);
      if (G.s[z]) { drawOwned(g, z, x, y, w, h, now); } else { drawEmpty(g, z, x, y, w, h, now); }
    }
    for (let k = 0; k < late; k++) {
      const z = G.late[k], c = G.cells[z], x = Z.x + c[0] * w, y = Z.y + c[1] * h;
      if (G.s[z]) { drawOwned(g, z, x, y, w, h, now); } else { drawWaiting(g, z, x, y, now); }
    }
  }
  // the sweep: a bright bar runs from the closing square to both ends of the line, the tiles go behind it
  function drawSweeps(g, now, Z) {
    if (CALM) { return; }
    for (const s of SW) {
      const d = (now - s.t) / s.step, end = Math.max(s.from - s.lo, s.hi - s.from) + 1.5;
      if (d < 0 || d > end) { continue; }
      g.globalAlpha = G.al * 0.9 * Math.min(1, end - d);
      g.fillStyle = s.who === 1 ? '#fff6cf' : ink(rivalCol(), 0.6);
      if (s.from + d <= s.hi + 0.5) { sweepBar(g, s, s.from + d, Z); }
      if (s.from - d >= s.lo - 0.5) { sweepBar(g, s, s.from - d, Z); }
    }
    g.globalAlpha = G.al;
  }
  function sweepBar(g, s, p, Z) {
    if (s.ax) { rr(g, Z.x + s.at * Z.w - 3, Z.y + (p + 0.3) * Z.h, Z.w + 6, Z.h * 0.4, Z.h * 0.2); } else { rr(g, Z.x + (p + 0.3) * Z.w, Z.y + s.at * Z.h - 3, Z.w * 0.4, Z.h + 6, Z.w * 0.2); }
  }
  // dust and crumbs from under a landed piece, to both sides of its lower edge
  function drawCrumbs(g, now, Z) {
    if (CALM) { return; }
    const im = art(PUFF);
    for (const q of HITS) {
      const u = (now - q.t) / 380;
      if (u <= 0 || u >= 1) { continue; }
      for (let k = 0; k < 6; k++) { crumb(g, q, k, u, Z, im); }
    }
    g.globalAlpha = G.al;
  }
  function crumb(g, q, k, u, Z, im) {
    const dust = k < 2, side = k % 2 ? 1 : -1, far = 0.25 + 0.2 * (k >> 1), s = dust ? Z.w * 0.9 * (0.5 + 0.7 * u) : Z.w * 0.16 * (1 - 0.5 * u);
    const x = Z.x + (q.x + side * (q.w / 2 + far * u * (2 - u))) * Z.w - s / 2, y = Z.y + (q.by - 0.1 - 0.5 * far * Math.sin(u * Math.PI)) * Z.h - s / 2;
    g.globalAlpha = G.al * (1 - u) * (dust ? 0.55 : 1);
    if (!dust) { g.fillStyle = CREAM; rr(g, x, y, s, s, s * 0.3); } else if (im) { g.drawImage(im, x, y, s, s); }
  }
  // gene fog: a soft cloud one can see through, sliding to the next squares; the squares it shuts are marked under it
  const PUFFS = [[0.24, 0.62, 0.3], [0.45, 0.42, 0.36], [0.7, 0.5, 0.32], [0.82, 0.68, 0.24], [0.5, 0.72, 0.3], [0.14, 0.72, 0.2]];
  function paintCloud(g, w, h) {
    for (const [low, a, c] of [[0.05, 0.5, '120,150,165'], [0, 1, '255,255,255']]) {
      for (const p of PUFFS) {
        const x = p[0] * w, y = (p[1] + low) * h, r = p[2] * Math.min(w * 0.72, h), f = g.createRadialGradient(x, y - r * 0.2, r * 0.2, x, y, r);
        f.addColorStop(0, 'rgba(' + c + ',' + a + ')'); f.addColorStop(0.7, 'rgba(' + c + ',' + a * 0.75 + ')'); f.addColorStop(1, 'rgba(' + c + ',0)');
        disc(g, x, y, r, f);
      }
    }
  }
  function drawCloud(g, now, Z) {
    const c = G.cl, e = M.ease(Math.min(1, (now - c.mt) / 450)), o = Z.w * 0.34, w = c.w * Z.w + 2 * o, h = c.h * Z.h + 2 * o;
    g.globalAlpha = G.al * 0.58;
    g.drawImage(kept('cloud', w, h, paintCloud), Z.x + (c.pi + (c.i - c.pi) * e) * Z.w - o, Z.y + (c.pj + (c.j - c.pj) * e) * Z.h - o, w, h);
    g.globalAlpha = G.al;
  }
  function streak(g, Z, k, f, gu) {
    const bw = Z.w * G.nx, bh = Z.h * G.ny, dx = G.wind[0], dy = G.wind[1], l = Z.w * (0.9 + 1.4 * gu), side = 0.15 + 0.7 * k / 3;
    const x = Z.x + bw * (dx ? f : side), y = Z.y + bh * (dx ? side : f);
    g.moveTo(x, y);
    g.quadraticCurveTo(x + dx * l * 0.5 - (dx ? 0 : 7), y + dy * l * 0.5 - (dx ? 7 : 0), x + dx * l, y + dy * l);
  }
  // gene wind: white streaks the way it blows; they only move in a gust
  const GUST_MS = 900;
  function drawWind(g, now, Z) {
    const gu = Math.max(0, Math.min(1, 1 - (now - G.gustT) / GUST_MS)), ph = gu > 0 ? 1 - gu : 0;
    g.save();
    g.beginPath(); g.rect(Z.x, Z.y, Z.w * G.nx, Z.h * G.ny); g.clip();
    g.globalAlpha = G.al * (0.26 + 0.6 * gu);
    g.strokeStyle = '#fff'; g.lineWidth = 2.5; g.lineCap = 'round';
    g.beginPath();
    for (let k = 0; k < 4; k++) { streak(g, Z, k, (0.08 + k * 0.27 + ph) % 1, gu); }
    g.stroke();
    g.restore();
  }
  // the frame turns gold while my pieces count double
  function drawFever(g, Z) {
    if (!dbl(1) || G.over) { return; }
    box(g, Z.x - 7.5, Z.y - 7.5, Z.w * G.nx + 15, Z.h * G.ny + 15, 15);
    g.strokeStyle = '#8a5206'; g.lineWidth = 7; g.stroke();
    g.strokeStyle = '#ffd24a'; g.lineWidth = 4.5; g.stroke();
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
    g.fillStyle = 'rgba(255,214,84,.7)';
    for (let z = 0; z < G.n; z++) {
      if (!G.clr[z]) { continue; }
      G.clr[z] = 0;
      const c = G.cells[z];
      rr(g, Z.x + c[0] * Z.w + 1, Z.y + c[1] * Z.h + 1, Z.w - 2, Z.h - 2, Z.w * 0.2);
    }
  }
  function drawGhost(g, Z) {
    if (!drag || !drag.at) { return; }
    if (!fits(drag.p, drag.at[0], drag.at[1], 1)) { drag.at = near(); }   // the cloud moved over it, or the rival placed there
    if (!drag.at) { return; }
    ghostLines(g, Z);
    const p = drag.p, i = drag.at[0], j = drag.at[1];
    g.globalAlpha = 0.6 * G.al;
    piece(g, p, Z.x + (i + p.w / 2) * Z.w, Z.y + (j + p.h / 2) * Z.h, Z.w, Z.h);
    g.globalAlpha = G.al;
    if (!p.bomb) { edges(g, p.c, i, j, Z); }
  }
  function edges(g, cells, i, j, Z) {
    g.strokeStyle = '#fff'; g.lineWidth = 2;
    for (const c of cells) { box(g, Z.x + (c[0] + i) * Z.w + 2.5, Z.y + (c[1] + j) * Z.h + 2, Z.w - 5, Z.h - 6, Z.w * 0.18); g.stroke(); }
  }
  const ease2 = (u) => M.ease(Math.max(0, Math.min(1, u)));
  const out3 = (u) => 1 - Math.pow(1 - Math.max(0, Math.min(1, u)), 3);
  // ---------------- my tray ----------------
  function drawTray(g, now, Z) {
    const mine = mineNow() && !G.over, x = LY.x + 10, w = LY.w - 20;
    if (mine) {   // my turn: the tray's rim is lit
      g.strokeStyle = 'rgba(255,214,84,.35)'; g.lineWidth = 9; box(g, x - 1, LY.ty - 1, w + 2, LY.th + 2, 23); g.stroke();
      g.strokeStyle = '#ffd24a'; g.lineWidth = 4; box(g, x + 1, LY.ty + 1, w - 2, LY.th - 2, 21); g.stroke();
    }
    if (!mine && !G.over && !G.hold) { g.globalAlpha = G.al * 0.55; }   // paler while the others play
    for (let k = 0; k < G.R.hand; k++) {
      const p = G.hand[k];
      if (p && !busy(p)) { trayPiece(g, p, k, now, Z); }
    }
    g.globalAlpha = G.al;
    if (mine) { drawTab(g, now); }
  }
  function trayPiece(g, p, k, now, Z) {
    const s = trayScale(p, Z), bk = G.back && G.back.p === p ? (now - G.back.t) / 170 : 1, X = slotX(k), Y = slotY();
    if (bk < 1) {   // let go over no good spot: it glides back
      const e = 1 - (1 - bk) * (1 - bk), ks = 1 + (s - 1) * e;
      piece(g, p, G.back.x + (X - G.back.x) * e, G.back.y + (Y - G.back.y) * e, Z.w * ks, Z.h * ks);
      return;
    }
    if (G.seen[k] !== p) { G.seen[k] = p; G.born[k] = now; }
    const b = CALM ? 1 : (now - G.born[k]) / 220, kk = b < 1 && b >= 0 ? s * (0.5 + 0.5 * out3(b) + 0.1 * Math.sin(b * Math.PI)) : s;   // a new piece pops into its place
    piece(g, p, X, Y, Z.w * kk, Z.h * kk);
  }
  // «Te toca» on the tray's edge; while my pieces count double it says so
  function drawTab(g, now) {
    if (G.ftue) { return; }
    const hot = dbl(1), s = hot ? T('Te toca: vale doble', 'Your turn: counts double', 'Sua vez: vale o dobro') : T('Te toca', 'Your turn', 'Sua vez'), u = CALM ? 1 : out3((now - G.turnAt) / 220);
    g.font = font(15);
    const w = g.measureText(s).width + 34, x = M.W / 2, y = LY.ty + 1 + (1 - u) * 10;
    g.globalAlpha = G.al * u;
    g.fillStyle = hot ? '#9a3412' : '#8a5206'; rr(g, x - w / 2, y - 11, w, 26, 13);
    g.fillStyle = hot ? fall(g, y - 13, y + 11, '#ffb27a', '#f0683a') : fall(g, y - 13, y + 11, '#ffe58c', '#f9b52c'); rr(g, x - w / 2, y - 13, w, 25, 12.5);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    if (hot) { word(g, s, x, y, 15, '#fff', 0, '#8d2f10'); } else { plain(g, s, x, y, 15, INK_B); }
    g.globalAlpha = G.al;
  }
  // ---------------- the others' pieces: both hang under their own side of the scores ----------------
  const heldN = (side) => (side === 2 ? G.rh.length : 2);
  const heldStep = (side) => [54, 54, 44, 36, 28][Math.min(4, heldN(side))];
  const heldC = (p, side) => Math.min(LY.low ? 10.5 : 13, (LY.rh - 5) / p.h, (heldStep(side) - 3) / p.w);
  const heldX = (k, side) => (side === 2 ? LY.x + LY.w - 68 - heldStep(2) * (k + 0.5) : LY.x + 68 + heldStep(1) * (k + 0.5));
  const heldY = () => LY.ry + LY.rh / 2 + 1;
  function plate(g, x, w) {
    g.fillStyle = '#80562f'; rr(g, x, LY.ry - 10, w, LY.rh + 14, 12);
    g.fillStyle = fall(g, LY.ry - 10, LY.ry + LY.rh, '#33677a', '#254d5c'); rr(g, x + 2.5, LY.ry - 10, w - 5, LY.rh + 10.5, 10);
  }
  // the pieces the rival holds, all of them in view: what it can place next
  function drawHeld(g) {
    const n = G.rh.length;
    if (G.solo || !n) { return; }
    plate(g, LY.x + LY.w - 70 - heldStep(2) * n, heldStep(2) * n + 4);
    if (G.skip > 0) { g.globalAlpha = G.al * 0.35; }
    for (let k = 0; k < n; k++) { const p = G.rh[k]; if (p) { const c = heldC(p, 2); piece(g, p, heldX(k, 2), heldY(), c, c, true); } }
    g.globalAlpha = G.al;
  }
  // a piece on its way: it grows out of its owner's plate with the hand over it; then the hand is gone in a moment
  function carry(g, p, x, y, t, col, bot, s0, Z) {
    const k = s0 + (1 - s0) * out3(t / 0.35), up = Math.sin(Math.max(0, Math.min(1, t)) * Math.PI) * 10;
    shadeOf(g, p, x, y + up, Z.w * k, Z.h * k);
    piece(g, p, x, y - up, Z.w * k, Z.h * k, bot);
    hand(g, x, y - up - p.h * Z.h * k / 2 + 10, col);
  }
  const GONE_MS = 260;
  function goneHand(g, q, now, col) {
    const u = (now - q.t) / GONE_MS;
    if (u >= 1 || u < 0 || CALM) { return; }
    g.globalAlpha = G.al * (1 - u * u);
    hand(g, q.x, q.y - 90 * u * u, col);
    g.globalAlpha = G.al;
  }
  const leave = (q, x, y, p, now) => { q.t = now; q.x = x; q.y = y - p.h * G.Z.h / 2 + 10; };
  const handCol = () => (G.boss && G.opp.kind !== 'robot' ? '#4a4038' : rivalCol());
  function drawRival(g, now, Z) {
    const m = G.rmv;
    drawHeld(g);
    if (m) {   // in flight; a gust drifts it one square in the last part
      const t = (now - m.t) / m.d, u = ease2(t), wu = ease2((t - 0.55) / 0.45);
      G.rarm.x = m.x0 + (m.x1 - m.x0) * u + (m.x2 - m.x1) * wu;
      G.rarm.y = m.y0 + (m.y1 - m.y0) * u + (m.y2 - m.y1) * wu;
      carry(g, m.q.p, G.rarm.x, G.rarm.y, t, handCol(), true, heldC(m.q.p, 2) / Z.w, Z);
      return;
    }
    goneHand(g, G.gone[2], now, handCol());
    if (G.who === 1 && !G.over) { lastEdge(g, now, Z); }
  }
  // its last piece keeps a light edge while I think about mine
  function lastEdge(g, now, Z) {
    const L = G.last2;
    g.globalAlpha = G.al * Math.max(0, Math.min(1, (now - L.t) / 200));
    for (const c of L.c) { const z = at(c[0], c[1]); if (z >= 0 && G.s[z] === 2) { edges(g, [c], 0, 0, Z); } }
    g.globalAlpha = G.al;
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
    box(g, Z.x + (ax ? n : lo) * Z.w + 1, Z.y + (ax ? lo : n) * Z.h + 1, (ax ? 1 : hi - lo + 1) * Z.w - 2, (ax ? hi - lo + 1 : 1) * Z.h - 2, Z.w * 0.2);
    g.strokeStyle = 'rgba(94,20,8,.55)'; g.lineWidth = 6; g.stroke();
    g.strokeStyle = HOT; g.lineWidth = 3.2; g.stroke();
  }
  if (typeof SD.thr !== 'number') { SD.thr = 0; }   // how often the frame has been explained
  function drawThreats(g, now, Z) {
    if (G.over || G.who !== 1 || G.auto) { return; }
    const key = threatKey();
    if (key !== G.thKey) { G.thKey = key; findThreats(); }
    if (!G.thN) { return; }
    for (let y = 0; y < G.ny; y++) { if (G.thr[y]) { frameLine(g, Z, 0, y); } }
    for (let x = 0; x < G.nx; x++) { if (G.thc[x]) { frameLine(g, Z, 1, x); } }
    if (SD.thr < 4 && !drag && !G.said.thr && now - G.turnAt > 500) {
      G.said.thr = 1;
      SD.thr++;
      note(T('El rival puede completar la línea marcada', 'The rival can complete the marked line', 'O rival pode completar a linha marcada'), HOT);
    }
  }
  function drawMine(g, now, Z) {
    if (G.mv) {   // my robot plays for me
      const m = G.mv, t = (now - m.t) / m.d, u = ease2(t);
      G.arm.x = m.x0 + (m.x1 - m.x0) * u;
      G.arm.y = m.y0 + (m.y1 - m.y0) * u;
      carry(g, m.q.p, G.arm.x, G.arm.y, t, G.me, false, trayScale(m.q.p, Z), Z);
    } else if (drag) {
      const u = Math.min(1, (now - drag.t) / 90), e = 1 - (1 - u) * (1 - u), s0 = trayScale(drag.p, Z), s = s0 + (1 - s0) * e;   // up to the finger in 90 ms, then exactly with it
      G.arm.x = drag.sx + (drag.x - drag.sx) * e;
      G.arm.y = drag.sy + (drag.y - drag.sy) * e;
      shadeOf(g, drag.p, G.arm.x, G.arm.y + 6, Z.w * s, Z.h * s);
      piece(g, drag.p, G.arm.x, G.arm.y, Z.w * s, Z.h * s);
    } else if (G.pend) {   // let go a moment before my turn: it waits over its place
      const q = G.pend.q, p = G.pend.d.p;
      G.arm.x = Z.x + (q[0] + p.w / 2) * Z.w;
      G.arm.y = Z.y + (q[1] + p.h / 2) * Z.h;
      g.globalAlpha = G.al * 0.75;
      piece(g, p, G.arm.x, G.arm.y, Z.w, Z.h);
      g.globalAlpha = G.al;
    } else { goneHand(g, G.gone[1], now, G.me); }
  }
  // my robot in a tag duel: its two pieces hang under my side, its hand brings them
  function drawTag(g, now, Z) {
    const t = G.tag;
    if (!t || tagOpen()) { return; }
    plate(g, LY.x + 66, 2 * heldStep(1) + 4);
    for (let k = 0; k < t.hand.length; k++) { const p = t.hand[k]; if (p) { const c = heldC(p, 1); piece(g, p, heldX(k, 1), heldY(), c, c); } }
    if (!t.mv) { return; }
    const v = (now - t.mv.t) / t.mv.d, u = ease2(v);
    t.x = t.mv.x0 + (t.mv.x1 - t.mv.x0) * u;
    t.y = t.mv.y0 + (t.mv.y1 - t.mv.y0) * u;
    carry(g, t.mv.q.p, t.x, t.y, v, G.me, false, heldC(t.mv.q.p, 1) / Z.w, Z);
  }
  // the tag toggle until the first piece lands: my robot at my side, lit when it plays
  function drawTagPill(g) {
    if (!tagOpen()) { return; }
    const r = tagRect(), on = !!G.tag, y = r.y + r.h / 2, x = r.x + r.w - 17;
    g.fillStyle = on ? '#14594a' : '#b89a63'; rr(g, r.x, r.y + 3, r.w, r.h, r.h / 2);
    g.fillStyle = on ? fall(g, r.y, r.y + r.h, '#45c79f', '#1f8f74') : fall(g, r.y, r.y + r.h, '#fff9ea', '#f0dfba'); rr(g, r.x, r.y, r.w, r.h, r.h / 2);
    drawFace(g, faceImg(G.mface || CALM_FACE), r.x + 17, y - 1, 30);
    g.textAlign = 'left'; g.textBaseline = 'middle';
    plain(g, T('Con tu robot', 'With your robot', 'Com seu robô'), r.x + 34, y, 13, on ? '#0b3a2f' : INK_B, r.w - 66);
    disc(g, x, y, 9, on ? '#fff' : '#cdb88e');
    if (on) { tick(g, x, y, 0.5, '#1f8f74'); }
  }
  function tick(g, x, y, k, col) {
    g.strokeStyle = col; g.lineWidth = 5 * k + 0.5; g.lineCap = 'round'; g.lineJoin = 'round';
    g.beginPath(); g.moveTo(x - 9 * k, y); g.lineTo(x - 2 * k, y + 7 * k); g.lineTo(x + 10 * k, y - 7 * k); g.stroke();
  }
  // ---------------- the head to head ----------------
  // both faces and names, two large scores and one bar behind them: the line between the two colours goes with the points
  const ME_VS = '#23ab8b', CALM_FACE = 'art/robots/calm.webp', GREY_FACE = 'art/duel/grey.webp';
  const nick = () => { try { return String((M.B && M.B.me && M.B.me().nick) || ''); } catch (e) { M.report('me', e); return ''; } };
  function drawVs(g, now) {
    const x = LY.x + 22, w = LY.w - 44, y = LY.vy, h = LY.vh, share = G.va + G.vb > 0 ? G.va / (G.va + G.vb) : 0.5, cut = x + w * Math.max(0.33, Math.min(0.67, 0.5 + (share - 0.5) * 0.8)), rv = rivalCol();
    g.fillStyle = 'rgba(16,36,44,.35)'; rr(g, x - 4, y + 5, w + 8, h + 2, 20);
    g.fillStyle = '#fff6de'; rr(g, x - 4, y - 3, w + 8, h + 6, 20);
    g.save();
    box(g, x, y, w, h, 16); g.clip();
    g.fillStyle = fall(g, y, y + h, ink(rv, 0.12), ink(rv, -0.26)); g.fillRect(x, y, w, h);
    g.fillStyle = fall(g, y, y + h, ink(G.me, 0.16), ink(G.me, -0.22));
    g.beginPath(); g.moveTo(x, y); g.lineTo(cut + 9, y); g.lineTo(cut - 9, y + h); g.lineTo(x, y + h); g.fill();
    g.strokeStyle = '#fff6de'; g.lineWidth = 4; g.beginPath(); g.moveTo(cut + 9, y); g.lineTo(cut - 9, y + h); g.stroke();
    g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(x, y, w, h * 0.42);
    g.restore();
    drawSide(g, now, 1, G.va, y, h);
    drawSide(g, now, 2, G.vb, y, h);
    if (G.left <= 2 && G.ready && !G.over && G.a !== G.b) { drawLead(g, cut, y + h); }
  }
  function drawLead(g, x, y) {   // the last two rounds: how far ahead or behind, on the line itself
    const d = G.a - G.b;
    g.fillStyle = d > 0 ? '#14594a' : '#8d2f1d'; rr(g, x - 23, y - 9, 46, 24, 12);
    g.fillStyle = d > 0 ? '#1f8f74' : '#d64d2e'; rr(g, x - 23, y - 11, 46, 23, 11.5);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    word(g, d > 0 ? '+' + d : '−' + -d, x, y + 1, 16, '#fff', 40);
  }
  function drawSide(g, now, side, v, y, h) {
    const left = side === 1, s = left ? 1 : -1, on = G.who === side && !G.over, fx = left ? LY.x + 40 : LY.x + LY.w - 40, tx = fx + s * 40, my = y + h / 2;
    const size = h + (on ? 24 : 14), bump = 1 + 0.2 * Math.max(0, 1 - Math.abs(now - (left ? G.pa : G.pb)) / 260), line = ink(left ? G.me : rivalCol(), -0.6);
    if (on) { g.drawImage(kept('halo', 96, 96, paintHalo), fx - size * 0.66, my - size * 0.66, size * 1.32, size * 1.32); }
    if (!on && G.who) { g.globalAlpha = G.al * 0.86; }
    drawFace(g, faceImg(left ? G.mface || CALM_FACE : G.rface), fx, my - 2, size);
    if (!left && G.skip > 0) { g.globalAlpha = G.al * 0.86; drawFace(g, badge('ice'), fx, my + 4, 52); }   // it misses its next turn
    g.globalAlpha = G.al;
    g.textBaseline = 'middle'; g.textAlign = left ? 'left' : 'right';
    if (!G.names) { G.names = [nick() || T('Tú', 'You', 'Você'), rivalShort()]; }
    word(g, G.names[side - 1], tx, y + h * 0.23, 13, '#fff', LY.w / 2 - 94, line);
    g.save(); g.translate(tx, y + h * 0.67); g.scale(bump, bump);
    word(g, String(Math.round(v)), 0, 0, LY.low ? 32 : 36, '#fff', 0, line);
    g.restore();
  }
  function paintHalo(g, w, h) {
    const f = g.createRadialGradient(w / 2, h / 2, w * 0.2, w / 2, h / 2, w / 2);
    f.addColorStop(0, 'rgba(255,224,110,1)'); f.addColorStop(0.7, 'rgba(255,206,70,.85)'); f.addColorStop(0.78, 'rgba(255,206,70,.35)'); f.addColorStop(1, 'rgba(255,206,70,0)');
    g.fillStyle = f; g.fillRect(0, 0, w, h);
  }
  // the rounds left, ten small tiles in the wooden bar; a used one leaves its hole
  function paintPip(g, w, h, on) {
    if (!on) { g.fillStyle = 'rgba(90,60,25,.3)'; rr(g, 0, 0, w, h, 3); return; }
    g.fillStyle = '#a4620a'; rr(g, 0, 0, w, h, 3);
    g.fillStyle = fall(g, 0, h, '#ffe78f', '#ffb728'); rr(g, 0, 0, w, h - 2, 3);
  }
  function leftWord() {
    if (G.left <= 0) { return T('Fin', 'End', 'Fim'); }
    return G.left === 1 ? T('Último turno', 'Last turn', 'Último turno') : T('Quedan ' + G.left + ' turnos', G.left + ' turns left', 'Faltam ' + G.left + ' turnos');
  }
  function drawPips(g) {
    const n = Math.max(G.total, G.left, 1), x0 = LY.x + SL + 50, x1 = LY.x + LY.w - SR - markCols() * markW(), w = Math.min(x1 - x0 - 8, 212), x = (x0 + x1) / 2 - w / 2, h = LY.low ? 34 : 38, y = LY.bar - h - 6, gap = (w - 24) / n, s = Math.min(13, gap - 2);
    g.fillStyle = '#b98a4f'; rr(g, x, y + 2, w, h, 13);
    g.fillStyle = fall(g, y, y + h, '#fffdf5', '#f3e4c3'); rr(g, x, y, w, h - 1, 13);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    plain(g, leftWord(), x + w / 2, y + 11, 13, G.left <= 2 ? '#b3301b' : INK_B, w - 14);
    for (let k = 0; k < n; k++) { const on = k < G.left; g.drawImage(kept(on ? 'pip1' : 'pip0', s, 11, (q, a, b) => paintPip(q, a, b, on)), x + 12 + gap * k + (gap - s) / 2, y + h - 16, s, 11); }
  }
  // the city's marks on this board, as small pictures (next to the genes' stickers)
  function modIcon(g, id, x, y, r) {
    if (id === 'lm' || id === 'tall') { const d = r * 2.2; g.drawImage(id === 'lm' ? kept('gold', d, d, paintGold) : kept('tower', d, d, paintTower), x - d / 2, y - d / 2, d, d); return; }
    if (id === 'big') { for (let k = 0; k < 4; k++) { sq(g, x - r + (k % 2) * r, y - r + (k >> 1) * r, r, r, ME_VS); } return; }
    const s = r * 0.86;
    for (let k = 0; k < 2; k++) { sq(g, x - s + k * s, y - s / 2, s, s, '#ef7444'); }
  }
  const marks = () => G.on.length + G.mods.length;
  const two = () => marks() > 4;   // five or six: two rows of three, so the turns left keep their room
  const markCols = () => (two() ? 3 : marks());
  function markW() {
    if (two()) { return 28; }
    return LY.w < 380 && marks() > 3 ? 31 : 36;
  }
  const markX = (i) => LY.x + LY.w - SR - (markCols() - i % markCols() - 0.5) * markW();
  const markMid = () => LY.bar - (LY.low ? 24 : 27);
  function markY(i) {
    const d = LY.low ? 10 : 11.5;
    if (!two()) { return markMid(); }
    return markMid() + (i < 3 ? -d : d);
  }
  const markR = () => (two() ? 10 : 13);
  function ruleIcon(g, id, x, y, r) { if (MODS[id]) { modIcon(g, id, x, y, r); } else if (M.rules && M.rules.icon) { M.rules.icon(g, id, x, y, r); } }
  function drawMarks(g, now) {
    const n = G.on.length;
    for (let i = 0; i < n; i++) { ruleIcon(g, G.on[i], markX(i), markY(i), markR() * swell(G.on[i], now)); }
    for (let i = 0; i < G.mods.length; i++) { ruleIcon(g, G.mods[i], markX(n + i), markY(n + i), markR()); }
  }
  // points go up while the squares of the line arrive
  function countUp(now) {
    const c = G.cnt, u = Math.max(0, Math.min(1, (now - c.t) / c.d));
    G.va = c.a + (G.a - c.a) * u;
    G.vb = c.b + (G.b - c.b) * u;
  }
  // ---------------- words ----------------
  function popIn(t) {
    if (CALM) { return 1; }
    return t < 150 ? 0.5 + 0.65 * out3(t / 150) : 1 + 0.15 * Math.max(0, 1 - (t - 150) / 120);
  }
  function drawFloats(g, now) {
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (const f of FL) {
      const u = (now - f.t) / f.ms;
      if (f.t < 0 || u < 0) { continue; }
      if (u >= 1) { f.t = -1; continue; }
      drawFloat(g, f, u, now - f.t);
    }
    g.globalAlpha = G.al;
  }
  // a word of the board: large, inside the block's width, its points under it
  function drawFloat(g, f, u, t) {
    const mw = Math.min(LY.w - 24, G.Z.w * G.nx + 8), k = popIn(t), line = f.big ? '#6b2a08' : INK;
    const n = fitFont(g, f.s, f.big ? 42 : 28, mw), hw = Math.min(mw, g.measureText(f.s).width) / 2 + 6;
    g.globalAlpha = G.al * (u < 0.72 ? 1 : (1 - u) / 0.28);
    g.save();
    g.translate(Math.max(LY.x + 10 + hw, Math.min(LY.x + LY.w - 10 - hw, f.x)), f.y - u * 34);
    g.scale(k, k);
    word(g, f.s, 0, 0, n, f.col, 0, line);
    if (f.pts) { word(g, f.pts, 0, f.big ? 39 : 29, f.big ? 34 : 24, '#fff', mw, line); }
    g.restore();
  }
  // one line of news on a dark plate over the board's lower edge; the newest takes its place
  function drawNote(g, now) {
    const n = G.note, t = now - n.t;
    if (!n.s || t < 0 || t > n.ms || G.over) { return; }
    const mw = LY.w - 60, y = Math.min(LY.ty - 38, G.Z.y + G.Z.h * G.ny - 6);
    fitFont(g, n.s, 17, mw);
    const w = Math.min(mw, g.measureText(n.s).width) + 36, x = M.W / 2 - w / 2;
    g.globalAlpha = G.al * Math.max(0, Math.min(1, t / 140, (n.ms - t) / 200));
    g.fillStyle = 'rgba(22,34,40,.94)'; rr(g, x, y - 19, w, 38, 19);
    g.strokeStyle = n.col; g.lineWidth = 2; box(g, x + 1, y - 18, w - 2, 36, 18); g.stroke();
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = '#fff'; g.fillText(n.s, M.W / 2, y + 0.5);
    g.globalAlpha = G.al;
  }
  // the squares of a cleared line fly to the score of whoever closed it
  const FLY_SQ = 520;
  function drawFlyers(g, now, Z) {
    const by = LY.vy + LY.vh * 0.66;
    for (const f of FY) {
      const u = (now - f.t) / FLY_SQ;
      if (f.t < 0 || u < 0) { continue; }
      if (u >= 1) {
        f.t = -1;
        if (f.side === 1) { G.pa = now; } else { G.pb = now; }
        continue;
      }
      const e = u * u * (3 - 2 * u), tx = f.side === 1 ? LY.x + 104 : LY.x + LY.w - 104, k = Z.w * (0.8 - 0.34 * u);
      sq(g, f.x0 + (tx - f.x0) * e - k / 2, f.y0 + (by - f.y0) * e - Math.sin(u * Math.PI) * 46 - k / 2, k, k, f.col, f.bot);
    }
  }
  // ---------------- the opening: what I win and today's rules as pictures, in one glance ----------------
  function bossName() {
    if (G.opp.jefe) { return T('Jefe de la ciudad', 'City boss'); }
    if (G.opp.kind === 'guardian' && G.opp.nick) { return G.opp.nick; }
    return (G.k.names && G.k.names[0]) || T('Edificio famoso', 'Famous building');
  }
  function introTitle() {
    if (G.opp.practice) { return T('Entrenamiento', 'Training', 'Treino'); }
    if (RUN) { return T('Manzana ' + (RUN.i + 1) + ' de ' + RUN.ks.length, 'Block ' + (RUN.i + 1) + ' of ' + RUN.ks.length, 'Quarteirão ' + (RUN.i + 1) + ' de ' + RUN.ks.length); }
    if (G.opp.revenge) { return T('Venganza', 'Revenge'); }
    return G.boss ? bossName() : T('Gana esta manzana', 'Win this block', 'Ganhe este quarteirão');
  }
  function introNote() {
    if (G.headN === 1) { return T('El rival empieza con 1 casilla puesta', 'The rival starts with 1 square placed', 'O rival começa com 1 casa colocada'); }
    if (G.headN) { return T('El rival empieza con ' + G.headN + ' casillas puestas', 'The rival starts with ' + G.headN + ' squares placed', 'O rival começa com ' + G.headN + ' casas colocadas'); }
    if (G.tagOK) { return T('Con tu robot, el rival pone dos piezas por turno', 'With your robot, the rival places two pieces a turn', 'Com seu robô, o rival coloca duas peças por vez'); }
    return G.boss ? T('Este rival juega mejor que los demás', 'This rival plays better than the others', 'Este rival joga melhor que os outros') : '';
  }
  function ruleName(id) { return MODS[id] ? MODS[id][0] : (M.rules && M.rules.name ? M.rules.name(id) : id); }
  function ruleText(id) { return MODS[id] ? MODS[id][1] : (M.rules && M.rules.text ? M.rules.text(id) : ''); }
  const rulesNow = () => [...G.on, ...G.mods].slice(0, 4);
  function panel(g, x, y, w, h, r) {   // the game's cream paper with its gold edge
    g.fillStyle = 'rgba(16,30,36,.34)'; rr(g, x - 2, y + 9, w + 4, h + 2, r);
    g.fillStyle = '#c97f1e'; rr(g, x, y + 5, w, h, r);
    g.fillStyle = '#f2a93b'; rr(g, x, y, w, h, r);
    g.fillStyle = fall(g, y, y + h, '#fff9ea', '#f6ebd2'); rr(g, x + 4, y + 4, w - 8, h - 8, r - 4);
  }
  function ribbon(g, x, y, w, h, top, low, end) {   // folded ends behind the band
    g.fillStyle = end;
    for (const s of [-1, 1]) {
      const a = x + s * (w / 2 - 12), b = x + s * (w / 2 + 14);
      g.beginPath(); g.moveTo(a, y + 7); g.lineTo(b, y + 7); g.lineTo(b - s * 9, y + 7 + h / 2); g.lineTo(b, y + 7 + h); g.lineTo(a, y + 7 + h); g.fill();
    }
    g.fillStyle = low; rr(g, x - w / 2, y + 3, w, h, 8);
    g.fillStyle = fall(g, y, y + h, top, low); rr(g, x - w / 2, y, w, h, 8);
    g.fillStyle = 'rgba(255,255,255,.28)'; rr(g, x - w / 2 + 6, y + 4, w - 12, 4, 2);
  }
  const introW = () => Math.min(LY.w - 44, 320);
  const introH = () => 50 + (G.prize ? 74 : 0) + (rulesNow().length ? 98 : 0) + (introNote() ? 26 : 0);
  function introPrize(g, W, x, y, w) {
    g.fillStyle = 'rgba(201,127,30,.16)'; rr(g, x + 18, y, w - 36, 64, 18);
    g.font = font(40);
    const s = '+' + G.prize, x0 = W / 2 - (g.measureText(s).width + 56) / 2;
    drawCoin(g, x0 + 23, y + 32, 46);
    g.textAlign = 'left'; word(g, s, x0 + 56, y + 34, 40, '#fff', w - 110, '#8a4a08'); g.textAlign = 'center';
  }
  function paintIntro(g, W, H) {
    const w = W - 60, x = 30, ids = rulesNow(), boss = G.boss, n = introNote();
    panel(g, x, 30, w, H - 60, 24);
    ribbon(g, W / 2, 14, w - 26, 44, boss ? '#ffd569' : '#2a8f74', boss ? '#e8962a' : '#1f7a63', boss ? '#a65f10' : '#0f4338');
    word(g, introTitle(), W / 2, 37, 23, '#fff', w - 60, boss ? '#7a3f06' : '#0c3a30');
    let y = 70;
    if (G.prize) { introPrize(g, W, x, y, w); y += 74; }
    ids.forEach((id, i) => { const c = (w - 24) / ids.length, cx = x + 12 + c * (i + 0.5); ruleIcon(g, id, cx, y + 34, 26); plain(g, ruleName(id), cx, y + 78, 15, INK_B, c - 6); });
    if (ids.length) { y += 98; }
    if (n) { plain(g, n, W / 2, y + 2, 14, '#7a4d20', w - 26); }
  }
  function introCard(w, h) {
    if (!G.card) {
      const c = document.createElement('canvas'), d = DPR();
      c.width = Math.ceil(w * d); c.height = Math.ceil(h * d);
      const q = c.getContext('2d');
      if (q) { q.setTransform(d, 0, 0, d, 0, 0); q.textAlign = 'center'; q.textBaseline = 'middle'; paintIntro(q, w, h); }
      G.card = c;
    }
    return G.card;
  }
  function drawIntro(g, now) {
    const left = G.introTo - now;
    if (!G.ready || left <= 0 || G.over || G.ftue || G.placed || drag || !(G.prize || rulesNow().length || introNote())) { return; }
    const w = introW() + 60, h = introH() + 60, u = CALM ? 1 : Math.max(0, now - G.cardAt) / 260, k = u < 1 ? 0.7 + 0.3 * out3(u) + 0.06 * Math.sin(u * Math.PI) : 1;
    g.globalAlpha = G.al * Math.max(0, Math.min(1, left / 200, CALM ? 1 : u * 2));
    g.drawImage(introCard(w, h), M.W / 2 - w * k / 2, (LY.top + LY.bot) / 2 - h * k / 2, w * k, h * k);
    g.globalAlpha = G.al;
  }
  // a tap on a rule's picture, or the first time it does something: its picture, its name and its line for 3 s, the duel goes on
  const HELP_MS = 3000;
  function help(id, from) { G.help = id; G.helpTo = from + HELP_MS; awake(G.helpTo - performance.now() + 60); M.kick(); }
  function drawHelp(g, now) {
    const left = G.helpTo - now;
    if (left <= 0 || left > HELP_MS || G.over || !G.help) { return; }
    const w = LY.w - 20, x = LY.x + 10, y = LY.vy - 4, h = 76;
    g.globalAlpha = G.al * Math.max(0, Math.min(1, left / 200, (HELP_MS - left) / 120 + 0.05));
    panel(g, x, y, w, h, 20);
    ruleIcon(g, G.help, x + 42, y + h / 2, 23);
    g.textAlign = 'left'; g.textBaseline = 'middle';
    plain(g, ruleName(G.help), x + 80, y + 21, 18, '#1f7a63', w - 96);
    const l = twoLines(g, ruleText(G.help), 14, w - 96);
    l.forEach((s, i) => plain(g, s, x + 80, y + (l.length > 1 ? 41 : 48) + 16 * i, 14, INK_B, w - 92));
    g.globalAlpha = G.al;
  }
  function twoLines(g, s, size, mw) {
    g.font = font(size);
    if (g.measureText(s).width <= mw) { return [s]; }
    const L = M.OL, ws = (L ? L.cut(s) : s).split(' ');   // this page has no dictionary of its own
    let a = '';
    while (ws.length && g.measureText(a + ws[0]).width <= mw) { a += ws.shift() + ' '; }
    const two = [a.trim(), ws.join(' ')];
    return L ? two.map((x) => L.whole(x)) : two;
  }
  function finger(g, x, y) { g.drawImage(kept('point', 60, 60, paintPoint), x - 14, y - 2, 60, 60); }
  // FTUE: a hand shows the drag from the tray to a good spot until the first piece lands (HINT_N times: it does not run for ever)
  const HINT_MS = 1900, HINT_N = 12;
  const hinting = (now) => G.ftue && !G.placed && !drag && !!G.hint && now - G.t0 < HINT_MS * HINT_N;
  function drawHint(g, now, Z) {
    if (!G.ftue || !G.ready || G.over || drag) { return; }
    g.textAlign = 'center'; g.textBaseline = 'middle';
    if (G.placed) {   // the second thing to learn, until it happens
      if (!G.ln[1]) { word(g, T('Completa una fila y ganas todas sus casillas', 'Complete a row and win all its squares', 'Complete uma fila e ganhe todas as casas'), M.W / 2, hintY(), 18, '#fff', M.W - 24); }
      return;
    }
    if (!G.hint) { return; }
    const q = G.hint.q, cyc = ((now - G.t0) % HINT_MS) / HINT_MS, x0 = slotX(G.hint.k), y0 = slotY(), u = ease2((cyc - 0.15) / 0.6);
    const x = x0 + (Z.x + (q.i + q.p.w / 2) * Z.w - x0) * u, y = y0 + (Z.y + (q.j + q.p.h / 2) * Z.h - y0) * u, a = cyc < 0.85 ? 1 : (1 - cyc) / 0.15;
    const s0 = trayScale(q.p, Z), s = s0 + (1 - s0) * u;   // it grows on its way up, as a real one
    g.globalAlpha = G.al * a * 0.6;
    piece(g, q.p, x, y, Z.w * s, Z.h * s);
    g.globalAlpha = G.al * a;
    finger(g, x, y);
    g.globalAlpha = G.al;
    word(g, T('Arrastra una pieza a la manzana', 'Drag a piece onto the block'), M.W / 2, hintY(), 22, '#fff', M.W - 24);
  }
  // squares in the pieces' colours fall over a won block; every place comes from k and the time, nothing is kept
  const RAIN_N = 44;
  function drawRain(g, now) {
    if (!G.res || !G.res.won || CALM) { return; }
    const dt = now - G.res.t;
    if (dt > 2000) { return; }
    g.globalAlpha = G.al * Math.min(1, (2000 - dt) / 400);
    for (let k = 0; k < RAIN_N; k++) {
      const a = (k * 0.7549) % 1, b = (k * 0.5698) % 1, t = (dt - b * 500) / 1000;
      if (t < 0) { continue; }
      const s = 8 + 7 * b;
      g.fillStyle = k % 5 ? G.mine[k % G.mine.length] : GOLD;
      rr(g, M.W * a + Math.sin(t * 4 + k) * 14, -20 + t * M.H * (0.45 + 0.3 * b) + t * t * 60, s, s * (0.35 + 0.65 * Math.abs(Math.cos(t * 5 + k))), 2);
    }
    g.globalAlpha = G.al;
  }
  // ---------------- the row under the tray: the two helpers and my robot, equal buttons with their price on them ----------------
  // the hammer breaks 3 rival squares, the freeze makes the rival miss its next turn. Once each a duel; paid in coins, or one a
  // duel free with a short ad when the coins are short
  const BOOSTS = ['hammer', 'freeze'], BCOST = { hammer: 40, freeze: 30 }, HAMMER_N = 3;
  let COINS = -1;
  M.on('coins', (e) => { if (e && Number.isFinite(Number(e.total))) { COINS = Number(e.total); if (G) { M.kick(); } } });
  M.on('duel:start', () => { COINS = -1; });   // coins bought on the map since the last duel
  function coinsNow() {
    if (COINS < 0) { try { COINS = Number(M.coins ? M.coins() : 0) || 0; } catch (e) { M.report('coins', e); COINS = 0; } }
    return COINS;
  }
  const boostOn = () => !G.ftue && !G.opp.practice && !G.over && G.ready;
  const cost = (id) => Math.max(0, Math.trunc(Number((M.duel.cfg.boost || {})[id]) || BCOST[id]));   // HQ city.duel.boost.<id>
  const footN = () => (boostOn() ? BOOSTS.length : 0) + (G.chip ? 1 : 0);
  // button i of n in the row under the tray
  function footRect(i, n) {
    const w = Math.min(110, (LY.w - SL - SR - (n - 1) * 8) / n);
    return { w, h: LY.fh, y: LY.fy, x: M.W / 2 - (n * w + (n - 1) * 8) / 2 + i * (w + 8) };
  }
  const FOOT = { hammer: ['#ffb765', '#f08c2c', '#a9560d'], freeze: ['#86cbff', '#3f8fe0', '#1f579b'], on: ['#6fdc9a', '#2fa85b', '#1a6b37'], off: ['#fff9ea', '#eedcb4', '#b99a62'], used: ['#c9ced1', '#a4adb2', '#727c82'] };
  function paintButton(g, w, h, c) {
    g.fillStyle = 'rgba(16,36,44,.4)'; rr(g, 0, 5, w, h - 5, 17);
    g.fillStyle = '#fff'; rr(g, 0, 0, w, h - 3, 17);
    g.fillStyle = c[2]; rr(g, 2.5, 2.5, w - 5, h - 8, 15);
    g.fillStyle = fall(g, 2, h - 9, c[0], c[1]); rr(g, 2.5, 2.5, w - 5, h - 13, 15);
    g.fillStyle = 'rgba(255,255,255,.34)'; rr(g, 8, 5, w - 16, (h - 12) * 0.36, 9);
  }
  function button(g, r, look) { g.drawImage(kept('foot' + look, r.w, r.h, (q, w, h) => paintButton(q, w, h, FOOT[look])), r.x, r.y, r.w, r.h); }
  function drawBoosts(g) {
    G.chip = !G.over && robotReady();
    const n = footN();
    if (boostOn()) { BOOSTS.forEach((id, i) => drawBoost(g, id, footRect(i, n))); }
    if (G.chip) { drawChip(g, footRect(n - 1, n)); }
  }
  function drawBoost(g, id, r) {
    const used = !!G.used[id], c = cost(id), y = r.y + r.h / 2 - 3, s = r.h * 0.8, tx = r.x + 10 + s + (r.w - 16 - s) / 2;
    button(g, r, used ? 'used' : id);
    if (used) { g.globalAlpha = G.al * 0.55; }
    drawFace(g, id === 'hammer' ? art(HAMMER) : badge('ice'), r.x + 9 + s / 2, y, s);
    g.globalAlpha = G.al;
    if (used) { tick(g, tx, y, 1, '#fff'); return; }
    if (coinsNow() < c && !G.adBoost && M.B && M.B.rewarded) { drawFace(g, art(VIDEO), tx, y, 34); return; }   // a short video pays for it
    drawCoin(g, tx - 13, y, 19);
    g.textAlign = 'left'; g.textBaseline = 'middle';
    const eur = M.B && M.B.eurText ? M.B.eurText(c) : '';   // 1.9.0: HQ chests.eurTag
    word(g, String(c), tx, y + (eur ? -5 : 0.5), 18, '#fff', 0, FOOT[id][2]);
    if (eur) word(g, eur, tx - 22, y + 11, 11, '#fff', 0, FOOT[id][2]);
    g.textAlign = 'center';
  }
  // my robot plays for me: its face and a switch, once it has seen 30 moves
  function robotReady() {
    try { return !!(M.robot && M.robot.ready && M.robot.ready()); } catch (e) { M.report('robot.ready', e); return false; }
  }
  function drawChip(g, r) {
    const y = r.y + r.h / 2 - 3, s = r.h * 0.8, w = Math.min(40, r.w - s - 22), x = r.x + 12 + s;
    button(g, r, G.auto ? 'on' : 'off');
    drawFace(g, faceImg(G.mface || CALM_FACE), r.x + 8 + s / 2, y, s);
    g.fillStyle = G.auto ? '#1a6b37' : '#b99a62'; rr(g, x, y - 10, w, 20, 10);
    disc(g, G.auto ? x + w - 10 : x + 10, y, 8, '#fff');
  }
  function inRect(e, r, m) { return e.clientX >= r.x - m && e.clientX <= r.x + r.w + m && e.clientY >= r.y - m && e.clientY <= r.y + r.h + m; }
  function inBoost(e) {
    if (!boostOn()) { return -1; }
    for (let i = 0; i < BOOSTS.length; i++) { if (inRect(e, footRect(i, footN()), 4)) { return i; } }
    return -1;
  }
  function inChip(e) { return !!G.chip && inRect(e, footRect(footN() - 1, footN()), 4); }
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
    note(n ? T('Casillas que pierde el rival: ', 'Squares the rival loses: ', 'Casas que o rival perde: ') + n : T('El rival no tiene casillas', 'The rival has no squares', 'O rival não tem casas'), HOT);
    sfx('boom');
    score();
    G.dirty = true;
  }
  const noMoreTurns = () => G.solo || G.left <= 1 + G.skip;   // the rival has no turn left to miss
  function freeze() {
    G.skip++;
    G.thV++;
    note(T('El rival pierde su próximo turno', 'The rival misses its next turn', 'O rival perde a próxima vez'), ICE);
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
      note(T('El rival no tiene casillas', 'The rival has no squares', 'O rival não tem casas'), CREAM);
      return;
    }
    if (id === 'freeze' && noMoreTurns()) {   // nothing to stop any more: nothing to pay
      note(T('Al rival ya no le quedan turnos', 'The rival has no turns left', 'O rival não tem mais vezes'), CREAM);
      return;
    }
    const c = cost(id), g0 = G;
    if (coinsNow() >= c && M.spend && M.spend(c, 'duel_' + id)) { applyBoost(g0, id); return; }
    if (!G.adBoost && M.B && M.B.rewarded) { boostAd(g0, id); return; }
    sfx('nope');
    if (M.money && M.money.offer) { M.money.offer('short', { need: c - coinsNow() }); }
  }
  // a line in this turn and one in the next make two pieces count double: the first is done, said on my side under the scores
  function drawMeter(g) {
    if (G.over || G.tag || tagOpen() || G.fever > 0 || G.combo[1] < 1 || G.left < 2) { return; }
    const x = LY.x + 64;
    plate(g, x, 114);
    g.textAlign = 'left'; g.textBaseline = 'middle';
    plain(g, T('Otra línea:', 'One more line:', 'Mais uma linha:'), x + 11, heldY(), 13, '#fff', 74);
    word(g, '×2', x + 84, heldY() + 0.5, 18, GOLD, 0);
  }
  // is anything on this board still moving? At rest not one frame is drawn: a touch, the clock of a move or a picture that arrives wakes it
  function moving(now) {
    if (!G.ready || now < G.live || G.rmv || G.mv || G.endAt || G.hold || (G.adWait && now - G.adWait < 12e4)) { return true; }
    if (G.over) { return false; }
    return G.who === 2 || !!(G.tag && G.tag.go) || (G.auto && mineNow()) || hinting(now);
  }
  // whoever has something to show asks for the frame too: a piece let go after a still moment found the board at rest, and it stayed frozen (HQ 101, 102)
  function awake(ms) { if (G) { G.live = Math.max(G.live, performance.now() + ms); M.kick(); } }
  function draw(g, now) {
    if (!G || !M.C) { return false; }
    const Z = G.Z;
    countUp(now);
    g.globalAlpha = G.al;
    g.drawImage(stage(), 0, 0, M.W, M.H);
    drawFever(g, Z);
    drawSign(g);
    drawCells(g, now, Z);
    drawSweeps(g, now, Z);
    drawCrumbs(g, now, Z);
    if (G.cl) { drawCloud(g, now, Z); }
    if (G.wind) { drawWind(g, now, Z); }
    drawThreats(g, now, Z);
    drawGhost(g, Z);
    drawTray(g, now, Z);
    drawBoosts(g);
    drawPips(g);
    drawMarks(g, now);   // the genes of this duel and the city's marks
    drawMeter(g);
    drawTag(g, now, Z);
    drawRival(g, now, Z);
    drawTagPill(g);
    drawVs(g, now);
    drawFlyers(g, now, Z);
    drawMine(g, now, Z);
    drawFloats(g, now);
    drawNote(g, now);
    drawIntro(g, now);
    drawHelp(g, now);
    drawHint(g, now, Z);
    drawRain(g, now);
    g.globalAlpha = 1;
    return moving(now);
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
    drag.seen = performance.now();
    drag.x = e.clientX;
    drag.y = e.clientY - (e.pointerType === 'touch' ? drag.p.h * Z.h / 2 + 44 : 0);
    drag.at = near();
    if (drag.path.length < 120) { drag.path.push([Math.round(performance.now() - drag.t), Number(((drag.x - Z.x) / Z.w).toFixed(2)), Number(((drag.y - Z.y) / Z.h).toFixed(2))]); }
  }
  // a tap on a rule's picture in the bar says what it does (the duel goes on)
  function markTap(e) {
    const n = marks();
    if (!n || e.clientY > LY.bar + 6) { return false; }
    const c = Math.round((e.clientX - markX(0)) / markW()), i = c + (two() && e.clientY > markMid() ? 3 : 0);
    if (c < 0 || c >= markCols() || i >= n) { return false; }
    help(i < G.on.length ? G.on[i] : G.mods[i - G.on.length], performance.now());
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
  // (a finger the phone still counts but that has been silent for HAND_IDLE gives way to any new one, as on the levels' board: ui.js)
  const HAND_IDLE = 1500;
  function otherFinger(e) {
    if (!drag || !e || e.pointerId === undefined || e.pointerId === drag.id) { return false; }
    return e.type !== 'pointerdown' || !(e.isPrimary || performance.now() - drag.seen > HAND_IDLE);
  }
  // 1.9.0 (César, 23 Dec: the piece stayed held and only the robot's button let it go): the ONE way a held piece goes back to its place. A touch
  // on the board returned before it reached 'drag', so a hand whose end was never told stayed for ever
  function letGo() {
    if (!drag) { return; }
    const d = drag;
    drag = null;
    if (G && !G.over) { giveBack(d, performance.now()); G.dirty = true; G.rest = false; }
  }
  function down(e) {
    if (G && G.over) { drag = null; skipCard(); return; }
    if (!G || !G.ready || otherFinger(e)) { return; }
    letGo();   // this down is a new touch: nothing is in the hand any more
    if (tapped(e)) { return; }
    if (G.auto || G.pend || e.clientY < LY.ty - 14) { return; }
    const k = nearestSlot(e.clientX);
    if (k < 0) { return; }
    touched(performance.now());
    drag = { id: e.pointerId, seen: performance.now(), p: G.hand[k], t: performance.now(), path: [], x: 0, y: 0, at: null, sx: slotX(k), sy: slotY(), n: 0, q: { p: null, i: 0, j: 0 } };
    G.arm.x = slotX(k);
    G.arm.y = slotY();
    track(e);
    sfx('pick');
    M.emit('duel:grab', { p: drag.p });
    awake(140);   // the piece on its way up to the finger
    M.kick();
  }
  // what the robot learns from a placement of the player, before the board changes
  function teach(d, q, now) {
    G.gap = (now - G.turnAt) / d.p.c.length;   // how long I looked at this turn, a square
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
      if (d.y < LY.ty) { sfx('nope'); }
      giveBack(d, performance.now());
      G.dirty = true;   // a piece that goes nowhere by now is changed
      return;
    }
    const now = performance.now();
    if (mineNow()) { place(d, q, now); } else if (G.who) { G.pend = { d, q }; M.kick(); } else { giveBack(d, now); }   // the others still play: it waits over its place
  }
  function giveBack(d, now) {
    G.back = { p: d.p, x: d.x, y: d.y, t: now };
    awake(240);
    M.kick();
  }
  // my turn comes with a piece waiting over the block
  function landPend(now) {
    const d = G.pend.d, q = G.pend.q;
    G.pend = null;
    if (!fits(d.p, q[0], q[1], 1)) {
      sfx('nope');
      note(T('Ahí ya no cabe', 'It no longer fits there', 'Ali já não cabe'), HOT);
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
  // (and in the moment of the result: its sheet comes first)
  const playing = () => !!G && (!G.over ? M.scene === 'duel' : !!G.res && performance.now() - G.res.t < 2600);
  if (toast0) {
    M.toast = (text, ms) => {
      if (!playing()) { toast0(text, ms); return; }
      if (held.length < 3) { held.push([text, ms]); }
    };
    const flush = () => {
      if (!held.length || G) { return; }
      const t = held.shift();
      toast0(t[0], t[1]);
      if (held.length) { setTimeout(flush, (t[1] || 2400) + 200); }
    };
    M.on('duel:done', () => setTimeout(flush, 600));
  }
  M.on('sheet:open', () => { letGo(); if (G) { G.rest = false; } });   // its 'up' would go to the sheet
  M.scenes.duel = {
    down,
    move(e) { if (drag && G && !otherFinger(e)) { track(e); M.kick(); } },
    up,
    cancel(e) { if (!otherFinger(e)) { letGo(); M.kick(); } },
    back() {   // Android back inside a duel: leave it (a running duel leaves with no result)
      if (!G) { return false; }
      toMap();
      return true;
    },
    step, draw,
    // its picture hides the whole map from the first frame, also while the camera is on its way: the city painted again and again under the
    // opening was up to 3 s of drawing waiting in line, and the duel's own frames waited behind it. The map fades out as one picture (core.js, ghost)
    covers: () => !!G && !!M.C,
  };

  // ---------------- nothing waits for ever ----------------
  // Every HEAL ms, apart from the frames (they rest while I think): a hand with no finger is let go, and a turn that is not mine and has not
  // changed in STILL looks is passed on. None of it should ever run; when it does, HQ gets it as an error with the state it found
  const HEAL = 700, STILL = 12;
  let seenAs = '', looks = 0;
  const waits = () => G.hold || (G.adWait && performance.now() - G.adWait < 12e4) || (mineNow() && !G.auto && !G.pend);
  const asIs = () => [G.who, G.left, G.round, G.togo, G.placed, G.autoN, G.a, G.b, G.tag ? G.tag.n + (G.tag.go ? 'g' : '') : '', G.pend ? 'p' : ''].join('.');
  function passOn(now) {
    M.report('duel.stuck', new Error(seenAs));
    G.rmv = null; G.mv = null; G.gust = false;
    const p = G.pend;
    G.pend = null;
    if (p) { giveBack(p.d, now); }
    if (G.left <= 0) { G.endAt = 0; lastRound(now); }
    else if (G.who === 2) { G.togo = 0; turnOf(1, now); }
    else if (G.tag && G.tag.go) { G.tag.go = false; G.tag.mv = null; endRound(now); }
    else if (G.who === 1) { G.dirty = true; if (G.auto) { G.auto = false; } }   // my robot found no move: the hand is mine again
    else { turnOf(1, now); }
    if (G) { G.rest = false; }
    M.kick();
  }
  function lookAfter() {
    if (!G || G.over || M.scene !== 'duel' || document.hidden) { looks = 0; return; }
    if (!G.ready) { if (++looks >= STILL) { looks = 0; M.report('duel.late', new Error('the camera never arrived')); arrive(G.k); } return; }   // 1.9.0 L6
    if (drag && window.TzFingers && !window.TzFingers.has(drag.id)) { letGo(); }
    if (waits()) { looks = 0; return; }
    const s = asIs();
    if (s !== seenAs) { seenAs = s; looks = 0; return; }
    if (++looks >= STILL) { looks = 0; passOn(performance.now()); }
  }
  setInterval(() => { try { lookAfter(); } catch (x) { M.report('duel.lookAfter', x); } }, HEAL);

  M.duel = {
    held: () => !!drag,   // is a piece in the hand (tools)
    cfg: (M.duel && M.duel.cfg) || { target: 0.62, losing: { slow: 0.2, chance: 0.7 } },   // HQ city.duel.target, city.duel.losing.slow / .chance (money.js writes them)
    start, leave: () => toMap(), fits, options, auto, practice,
    stars: (k) => (k ? Number(SD.st[starKey(k)]) || 0 : 0),   // the best stars of my wins on a block (0-3), for the album / map
    jefe: () => (M.play ? jefeBlock(performance.now()) : null),
    value: (z) => (G ? value(z) : 0), cloud: (i, j) => (G ? cloudAt(i, j) : false),
    active: () => !!G && !G.over,
    paint: { tile: paintTile, well: paintWell, gold: paintGold, ice: paintIce, grey: GREY, mine: PC },   // robot.js: its training board and its replays
    get G() { return G; },
  };
})();
