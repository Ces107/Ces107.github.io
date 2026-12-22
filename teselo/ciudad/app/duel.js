// Teselo 1.5.0 «Ciudad» duel (S4): 60 seconds on a real block, two robot arms place pieces, the rules of the day on top.
// A full line (row or column) banks its squares for their owners and empties, so the block stays in play the whole minute.
// API (coord/v140/API.md, M.duel): start(k, opp), leave(), G (the live state, read-only for others), fits, options, value,
// cloud, auto(on), active(). Events: 'duel:start' {k, opp}, 'duel:grab' {p}, 'duel:place' {p, i, j}, 'duel:end' {k, won,
// me, rv, secs, opp, rule, cont} (twice when a lost duel is won after the rewarded continue), 'duel:done' {k, won}.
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
  const FBIG = '600 190px ' + FONT, F14 = '600 14px ' + FONT, F16 = '600 16px ' + FONT, F18 = '600 18px ' + FONT, F22 = '600 22px ' + FONT, F30 = '600 30px ' + FONT, F40 = '600 40px ' + FONT, F56 = '600 56px ' + FONT;
  const BOMB = [[0, 0], [1, 0], [0, 1], [1, 1]];
  const DUR = 60, GROW_MS = 7000, GUST_MS = 8000, CLOUD_MS = 1600, GOLDEN_S = 10, FLY_MS = 480, WIN_MS = 1000, LOSS_MS = 650;
  // the director (grey only): sv.duel.d2 multiplies grey's pace, 0.6-4.5, ×0.95 after a win and ×1.08 after a loss, so it
  // settles where p·ln 0.95 + (1 - p)·ln 1.08 = 0: p = 0.60 won. 1.5.0 duels last the whole minute (lines clear), so 1.4.0's
  // sv.duel.dir (tuned for boards full in 15 s) is not carried over: everybody starts at 2.0
  const sv = M.sv, DMIN = 0.6, DMAX = 4.5;
  if (!sv.duel) { sv.duel = {}; }
  const SD = sv.duel;
  if (typeof SD.d2 !== 'number' || Number.isNaN(SD.d2) || SD.d2 <= 0) { SD.d2 = 2; }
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
    const R = G.R, any = !!G.rs, st = G.cells[any ? rnd(G.n) : G.tmp[rnd(nf)]];   // seeded: the shape never depends on the board
    return mk(norm(grow(st, R.min + rnd(R.max - R.min + 1), any)), who === 1 ? PC[rnd(PC.length)] : rivalCol());
  }
  const deal = (who) => seeded(who, () => dealRaw(who));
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
  // the lead changes hands: a word over the block, at most one every 6 s, not in the opening
  function leadCue(who) {
    const was = G.lead, now = performance.now();
    G.lead = who;
    if (!was || was === who || G.over || G.T0 - G.time < 12 || now - G.leadAt < 6000) { return; }
    G.leadAt = now;
    if (who === 1) { float(T('¡Vas por delante!', 'You take the lead!', 'Você está na frente!'), M.W / 2, G.Z.y + 6, ME_TXT, true); } else { float(T('Te adelanta por ' + (G.b - G.a), 'Behind by ' + (G.b - G.a), 'Atrás por ' + (G.b - G.a)), M.W / 2, G.Z.y + 6, HOT); }
  }

  // ---------------- juice: floating words and flying squares, fixed pools ----------------
  const FL = [], FY = [];
  for (let k = 0; k < 8; k++) { FL.push({ t: -1, x: 0, y: 0, s: '', col: CREAM, big: false }); }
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
        const oy = o.y - (now - o.t) * 0.044;
        if (o !== f && o.t > 0 && now - o.t < 900 && Math.abs(oy - yy) < 32) { yy = oy + 34; }
      }
    }
    f.t = now;
    f.x = x;
    f.y = yy;
    f.s = s;
    f.col = col || CREAM;
    f.big = !!big;
  }
  function flyer(z, side, now, k) {
    const f = oldest(FY), c = G.cells[z], Z = G.Z;
    f.t = now + k * 22;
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
  // the row and the column through (x, y), each looked at once per placement (G.rt / G.ct); mark = flag their squares
  function markLine(x, y, mark) {
    let n = 0;
    if (y >= 0 && y < G.ny && !G.rt[y]) {
      G.rt[y] = 1;
      if (rowFull(y)) { n++; if (mark) { markRow(y); } }
    }
    if (x >= 0 && x < G.nx && !G.ct[x]) {
      G.ct[x] = 1;
      if (colFull(x)) { n++; if (mark) { markCol(x); } }
    }
    return n;
  }
  function unmark(x, y) {
    if (y >= 0 && y < G.ny) { G.rt[y] = 0; }
    if (x >= 0 && x < G.nx) { G.ct[x] = 0; }
  }
  // a square counts double in the golden end, and mine during a fever
  const dbl = (who, now) => (G.golden || (who === 1 && now < G.fever) ? 1 : 0);
  function take(z, who, now, col) {
    if (G.s[z] === who) { return; }
    G.s[z] = who;
    G.col[z] = col;
    G.pop[z] = now;
    G.x2[z] = dbl(who, now);
  }
  // every flagged square banks its points for its owner (gene lines: all for the closer) and empties
  const WAVE_MS = 260, WAVE_STEP = 26;
  function bankMarked(who, now) {
    const all = has('lines');
    let n = 0;
    for (let z = 0; z < G.n; z++) {
      if (!G.clr[z]) { continue; }
      G.clr[z] = 0;
      const o = all ? who : G.s[z], far = Math.abs(G.cells[z][0] - G.xs[0]) + Math.abs(G.cells[z][1] - G.ys[0]);
      G.wv[z] = now + far * WAVE_STEP;
      G.wc[z] = G.col[z];
      if (o) {
        G.bank[o] += value(z);
        flyer(z, o, now, n++);
      }
      G.s[z] = 0;
      G.x2[z] = 0;
      G.pop[z] = now;
    }
  }
  // full lines through the m squares in G.xs / G.ys: they bank and clear; -> how many lines
  function clearLines(m, who, now) {
    let lines = 0;
    for (let k = 0; k < m; k++) { lines += markLine(G.xs[k], G.ys[k], true); }
    for (let k = 0; k < m; k++) { unmark(G.xs[k], G.ys[k]); }
    if (lines) { bankMarked(who, now); }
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
  // ---------------- a placement ----------------
  const PUT = { took: 0, gold: 0, cracked: 0, cleared: 0, stole: 0, m: 0, tower: 0 };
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
      G.crk[z] = now;
      PUT.cracked++;
      PUT.tower += G.tw[z];
      return;
    }
    if (G.s[z] === 3 - who) { PUT.stole++; }
    PUT.gold += G.gold[z];
    G.s[z] = who;
    G.col[z] = p.col;
    G.pop[z] = now;
    G.x2[z] = dbl(who, now);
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
  // the closer gets 2 points a line × the combo (consecutive pieces of the same side that clear)
  function afterLines(who, lines, now, xy) {
    G.combo[who] = lines ? G.combo[who] + 1 : 0;
    if (!lines) { return; }
    G.ln[who] += lines;
    const cb = G.combo[who], bonus = 2 * lines * Math.max(1, cb);
    G.bank[who] += bonus;
    float(lineWord(lines, cb, bonus), xy[0], xy[1] - 10, who === 1 ? GOLD : lt(rivalCol()), who === 1 && (cb >= 2 || lines > 1));   // the rival's words stay small
    sfx('clear', lines, cb);
    if (who === 1) { buzz(cb >= 2 || lines > 1 ? BUZZ_LINE : 12); }
    if (who === 1 && (cb >= 3 || lines >= 2) && now > G.fever) { fever(now, xy); }
    if (has('double') && (cb >= 2 || lines >= 2)) {
      G.combo[who] = 0;
      doubleTurn(who, now, xy);
    }
  }
  // the fever: three clearing pieces in a row (or two lines with one piece): for 6 s every square I place counts double
  const FEVER_MS = 6000;
  function fever(now, xy) {
    G.fever = now + FEVER_MS;
    G.fevers++;
    float(T('¡Fiebre! ×2 durante 6 s', 'Fever! ×2 for 6 s'), M.W / 2, xy[1] + 40, HOT, true);
    sfx('powerup');
  }
  function crackWord(who, xy) {
    const tower = PUT.tower > 0;
    sfx(tower ? 'snap' : 'ice');
    if (who !== 1) { return; }
    if (tower && !G.towSaid) {
      G.towSaid = true;
      float(T('Torre: una pieza más', 'Tower: one more piece'), xy[0], xy[1] + 16, STONE);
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
      if (who === 1) { buzz(8); }
    }
  }
  function ruleTold(p, who, lines, now, xy) {
    if (p.bomb) { fire('bomb', now); }
    if (PUT.gold) { fire('gold', now); }
    if (PUT.cracked > PUT.tower) { fire('ice', now); }
    if (lines) { fire('lines', now); }
    if (PUT.stole) { fire('steal', now); ruleWord('steal', T('¡Robada!', 'Stolen!', 'Roubada!'), xy, who); }
    if (PUT.took) { fire('surround', now); ruleWord('surround', T('¡Rodeada!', 'Surrounded!', 'Cercada!'), xy, who); }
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
    for (const c of p.c) { placeCell(p, c[0] + i, c[1] + j, who, now); }
    if (PUT.stole && who === 2 && !has('steal')) { G.rsteal = 0; }
    if (has('surround') && !p.bomb) { surround(who, now); }
    const lines = p.bomb ? 0 : clearLines(PUT.m, who, now), xy = cellXY(i + p.w / 2 - 0.5, j + p.h / 2 - 0.5);
    ruleTold(p, who, lines, now, xy);
    if (!p.bomb) { afterLines(who, lines, now, xy); }
    putSounds(p, who, lines, xy);
    G.dirty = true;
    score();
    if (!G.e) { finish(now); }
  }
  // gene double: two lines in a row -> the other side loses a turn (the rival waits one more move; against the player,
  // the rival plays its next piece at once)
  function doubleTurn(who, now, xy) {
    fire('double', now);
    if (who === 1) {
      G.next = Math.max(G.next, now) + moveTime(3);
      G.pause = G.next;
      float(T('¡Rival parado!', 'Rival stopped!'), xy[0], xy[1] + 22, GOLD, true);
    } else {
      G.next = now + 250;
      float(T('Turno doble', 'Double turn'), xy[0], xy[1] + 22, CREAM);
    }
    sfx('zap');
  }

  // ---------------- the rival ----------------
  function paceOf() {
    const o = G.opp;
    let ms = 620 * (G.jefe || G.opp.jefe ? Math.min(SD.d2, 2) * 0.85 : SD.d2) * (G.R.riv || 1);   // the boss of the day ignores a slow director
    if (o.kind === 'robot') { ms = M.robot && M.robot.pace ? M.robot.pace(o) : Math.max(250, Math.min(1100, Number(o.pace) || 620)); }
    if (o.slow > 1) { ms *= o.slow; }   // first.js: a player's robot against somebody still learning
    if (G.boss) { ms *= 0.8; }
    if (o.kind !== 'robot') { ms *= Math.pow(RUN_FASTER, G.run); }   // a street run: the machine a little quicker each block
    if (o.ftue) { ms *= 2.4; }
    if (G.tag) { ms /= TAG_RIVAL; }
    return ms;
  }
  // grey only: a close finish. The player 20 % ahead makes grey a bit quicker, 20 % behind a bit slower. Robots of players never change
  function band() {
    if (G.opp.kind === 'robot') { return 1; }
    const lead = (G.a - G.b) / (G.a + G.b + 10);
    if (lead > 0.2) { return 0.85; }
    return lead < -0.2 ? 1.15 : 1;
  }
  function moveTime(len) { return Math.max(650, len * G.pace * band() * (0.85 + Math.random() * 0.35)); }
  // gene mirror: the rival copies the player's last piece on the other side when it fits
  function mirrorMove() {
    const m = G.mq;
    G.mq = null;
    return m && fits(m.p, m.i, m.j, 2) ? m : null;
  }
  function ownOptions() {
    let o = [];
    for (let t = 0; t < 4 && !o.length; t++) {
      if (!G.rn || t) { G.rn = deal(2); }
      if (!G.rn) { return o; }
      o = options([G.rn], 2, G.opp.kind === 'robot' ? 40 : 16);
    }
    return o;
  }
  function ownMove() {
    const o = ownOptions();
    if (!o.length) { return null; }
    let q;
    if (G.opp.kind === 'robot') { q = robotPick(o, G.opp); } else if (G.ftue) { q = o[0]; } else { q = greyPick(o, 2, G.gw); }   // the first duel: grey plays any spot
    G.rn = deal(2);
    return q;
  }
  function rivalMove(now) {
    let q = mirrorMove();
    const mirror = !!q;
    if (!q) { q = ownMove(); }
    if (!q) { G.next = now + 900; return; }
    G.next = now + moveTime(q.p.c.length);
    let wi = q.i, wj = q.j;
    if (G.gust) {   // gene wind: the gust pushes this piece one square downwind when it fits there
      G.gust = false;
      if (fits(q.p, q.i + G.wind[0], q.j + G.wind[1], 2)) { wi = q.i + G.wind[0]; wj = q.j + G.wind[1]; }
    }
    const Z = G.Z;
    G.rmv = { q, wi, wj, mirror, t: now, d: 480, x0: G.rarm.x, y0: G.rarm.y,
      x1: Z.x + (q.i + q.p.w / 2) * Z.w, y1: Z.y + (q.j + q.p.h / 2) * Z.h, x2: Z.x + (wi + q.p.w / 2) * Z.w, y2: Z.y + (wj + q.p.h / 2) * Z.h };
  }
  function rivalLand(now) {
    const m = G.rmv, q = m.q;
    G.rmv = null;
    if (fits(q.p, m.wi, m.wj, 2)) {
      if (m.mirror) { fire('mirror', now); ruleWord('mirror', T('Copia', 'Copy', 'Cópia'), cellXY(m.wi + q.p.w / 2 - 0.5, m.wj + q.p.h / 2 - 0.5), 2); }
      put(q.p, m.wi, m.wj, 2, now);
      return;
    }
    if ((m.wi !== q.i || m.wj !== q.j) && fits(q.p, q.i, q.j, 2)) { put(q.p, q.i, q.j, 2, now); }
  }

  // ---------------- autoplay: your robot plays your hand with your weights ----------------
  function robotMe() {
    try { return (M.robot && M.robot.me && M.robot.me()) || null; } catch (e) { M.report('robot.me', e); return null; }
  }
  function autoMove(now) {
    const o = options(G.hand, 1, 40);
    if (!o.length) { return; }
    let q = null;
    if (M.robot && M.robot.choose) {
      try { q = M.robot.choose(G, o); } catch (e) { M.report('robot.choose', e); }
    }
    if (!q) { q = greyPick(o, 1, GW); }
    const k = G.hand.indexOf(q.p), Z = G.Z, pace = M.robot && M.robot.pace ? M.robot.pace() : 620;
    G.mv = { q, t: now, d: Math.max(420, pace * 1.6), x0: slotX(k), y0: slotY(), x1: Z.x + (q.i + q.p.w / 2) * Z.w, y1: Z.y + (q.j + q.p.h / 2) * Z.h };
  }
  function auto(on) {
    if (!G || G.over) { return false; }
    G.auto = on == null ? !G.auto : !!on;
    if (G.auto) { drag = null; }
    M.kick();
    return G.auto;
  }

  // ---------------- tag team: my robot (level 3+) plays with me against another player's robot, at the same time,
  // from its own two-piece tray (top left), with its own arm and my side's points; the rival twice as fast, the win ×1.5 ----------------
  function robotLvl() {
    try { return M.robot && M.robot.lvl ? Number(M.robot.lvl()) || 0 : 0; } catch (e) { M.report('robot.lvl', e); return 0; }
  }
  function tagOK(o, ftue) { return !ftue && o.kind === 'robot' && !o.practice && !!(M.robot && M.robot.choose) && robotLvl() >= TAG_LVL; }
  function setTag(on) {
    G.tag = on ? { hand: [deal(1), deal(1)], mv: null, next: performance.now() + 1500, x: 70, y: restY(), n: 0 } : null;
    SD.tag = !!on;
    G.pace = paceOf();
    setMult();
  }
  function tagTime(len) {
    let pace = 620;
    try { pace = M.robot.pace ? Number(M.robot.pace()) || 620 : 620; } catch (e) { M.report('robot.pace', e); }
    return Math.max(650, len * pace * (0.85 + Math.random() * 0.35));
  }
  function tagRefill() {
    const h = G.tag.hand;
    for (let k = 0; k < h.length; k++) {
      if (!h[k] || !anyFit(h[k], 1)) { h[k] = deal(1); }
    }
  }
  function tagMove(now) {
    const t = G.tag;
    tagRefill();
    const o = options(t.hand, 1, 40);
    if (!o.length) { t.next = now + 900; return; }
    let q = null;
    try { q = M.robot.choose(G, o); } catch (e) { M.report('robot.choose', e); }
    if (!q) { q = greyPick(o, 1, GW); }
    const Z = G.Z;
    t.hand[t.hand.indexOf(q.p)] = null;
    t.mv = { q, t: now, d: 460, x0: t.x, y0: t.y, x1: Z.x + (q.i + q.p.w / 2) * Z.w, y1: Z.y + (q.j + q.p.h / 2) * Z.h };
    t.next = now + tagTime(q.p.c.length);
  }
  function tagTick(now) {
    const t = G.tag;
    if (!t || now < G.lock) { return; }
    if (t.mv && now - t.mv.t > t.mv.d) {
      const q = t.mv.q;
      t.mv = null;
      if (fits(q.p, q.i, q.j, 1)) { t.n++; put(q.p, q.i, q.j, 1, now); }
      return;
    }
    if (!t.mv && now > t.next) { tagMove(now); }
  }
  // the toggle, bottom left, until the first piece lands; my robot's choice is remembered (sv.duel.tag)
  function tagRect() { return { x: 12, y: restY() - 8, w: 132, h: 38 }; }   // where its tray will rest (top left)
  const tagOpen = () => G.tagOK && !G.puts && !G.over;
  function inTag(e) {
    if (!tagOpen()) { return false; }
    const r = tagRect();
    return e.clientX >= r.x && e.clientX <= r.x + r.w && e.clientY >= r.y && e.clientY <= r.y + r.h;
  }

  // ---------------- the hand ----------------
  function busy(p) { return (drag && drag.p === p) || (G.mv && G.mv.q.p === p); }
  function refill() {
    if (!G || G.over) { return; }
    for (let k = 0; k < G.R.hand; k++) {
      const p = G.hand[k];
      if (!p || (!busy(p) && !anyFit(p, 1))) { G.hand[k] = deal(1); }
    }
  }
  const slotX = (k) => M.W * (k + 0.5) / G.R.hand;
  const slotY = () => M.H * 0.815;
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
      s: new Uint8Array(n), col: new Array(n).fill(EMPTY), pop: new Float64Array(n), crk: new Float64Array(n), said: {}, ln: [0, 0, 0],
      gold: new Uint8Array(n), ice: new Uint8Array(n), tw: new Uint8Array(n), mods: [], towSaid: false,
      fever: 0, fevers: 0, lead: 0, leadAt: -1e9, ko: false, hold: 0, introTo: 1e12, shown: false, wv: new Float64Array(n).fill(-1e9), wc: new Array(n).fill(EMPTY), cardAt: 0, cardMs: 0, tell: [], help: '', helpTo: 0, paid2: 0, ahead: false, gd: 1e9, gs: '', fresh: 0, back: null, ot: false, stars: 0, starNew: false, puts: 0, tagOK: false, used: {}, adBoost: false, run: 0, mult: 1, multS: '', runS: '', bonusParts: [], tag: null, street: 0, x2: new Uint8Array(n), tmp: new Int16Array(n), clr: new Uint8Array(n),
      rt: new Uint8Array(gr.ny), ct: new Uint8Array(gr.nx), xs: new Int16Array(n + 8), ys: new Int16Array(n + 8),
      bank: [0, 0, 0], a: 0, b: 0, e: n, ta: '0', tb: '0', ua: 0.5, pa: 0, pb: 0,
      dealt: [0, 0, 0], combo: [0, 0, 0], hand: [], rn: null, mq: null,
      time: DUR, T0: DUR, over: false, ready: false, res: null, sent: false, cont: 0, placed: 0, secs: 0,
      next: 0, grow: 0, last: 0, extra: 0, pause: 0, lock: 0, golden: false, gap: null, lastMe: 0,
      auto: false, mv: null, rmv: null, dirty: true, hint: null, iceSaid: false, beat: 0, tickS: 99, clockS: '60',
      arm: { x: M.W * 0.1, y: M.H * 0.7 }, rarm: { x: M.W * 0.86, y: M.H * 0.15 }, Z: { x: 0, y: 0, w: 1, h: 1 }, al: 1,
      fp: null, fpKey: Number.NaN, t0: performance.now(), wind: null, gust: false, gustAt: 0, gustT: -1e9, cl: null,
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
      G.cl = { i, j, w, h, dx: Math.random() < 0.5 ? -1 : 1, dy: 1, pi: i, pj: j, mt: 0, at: 0, n: 0 };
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
    tall: [T('Torres', 'Towers'), T('Piden dos piezas', 'They need two pieces')],
    old: [T('Casco antiguo', 'Old town'), T('Piezas pequeñas', 'Small pieces')],
    big: [T('Un gran edificio', 'One big building'), T('Piezas grandes', 'Big pieces')],
  };
  const chip = (opp, id) => opp.kind === 'robot' && Array.isArray(opp.chips) && opp.chips.includes(id);
  // the extra seconds of a defended block: its floors (S2 sends opp.def, S3's table 0-6 s) + the owner robot's «guard»
  // chip (3 s), as city_sim.py
  function floorSeconds(k, opp) {
    const m = M.meta;
    if (opp.kind === 'robot' || opp.kind === 'guardian') {   // S2's server map: the owner's floors (a guardian's too)
      if (opp.def !== undefined && opp.def !== null && Number.isFinite(Number(opp.def))) { return Number(opp.def); }
      return m && m.defenceOf ? m.defenceOf(opp.floors) : 0;
    }
    return m && m.defence ? m.defence(k) : 0;
  }
  function defence(k, opp) {
    let def = 0;
    try { def = Math.max(0, Math.min(6, Number(floorSeconds(k, opp)) || 0)); } catch (e) { M.report('meta.defence', e); }
    return def + (chip(opp, 'guard') ? 3 : 0);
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
    const now = performance.now(), def = defence(k, G.opp);
    G.ready = true;
    G.last = now;
    G.introTo = now + introMs();
    G.cardAt = now;
    if (def) { begin(now, def); } else { G.hold = G.introTo; }
    M.kick();
  }
  // the clock and the rival wait for the first touch: the time to read the card (the first duel waits as long as it takes)
  function introMs() {
    if (G.ftue) { return 1e9; }
    return G.fresh ? Math.min(5200, 1500 + 1100 * G.fresh) : 1000;
  }
  function begin(now, def) {
    G.hold = 0;
    G.last = now;
    G.lock = def ? now + def * 1000 : 0;   // the defender plays alone first
    let first = chip(G.opp, 'first') ? 400 : 1500;   // the owner robot's «first» chip
    if (G.ftue) { first = 3500; } else if (def) { first = 600; }
    G.next = now + first;
    G.grow = now + GROW_MS;
    G.gustAt = now + GUST_MS;
    if (G.cl) { G.cl.at = now + CLOUD_MS; }
    if (G.tag) { G.tag.next = Math.max(now, G.lock) + 1200; }
  }
  const holding = (now) => G.hold > now && !drag && !G.puts && !G.auto;
  // a sheet over the duel or the phone in a pocket: every timer moves on by the time away
  const TIMERS = ['next', 'grow', 'gustAt', 'lock', 'extra', 'pause', 'fever', 'hold', 'introTo', 'cardAt', 'helpTo', 'beat', 'lastMe'];
  function shiftTimers(d) {
    for (const t of TIMERS) { if (G[t]) { G[t] += d; } }
    if (G.cl) { G.cl.at += d; G.cl.mt += d; }
    if (G.rmv) { G.rmv.t += d; }
    if (G.mv) { G.mv.t += d; }
    if (G.tag) { G.tag.next += d; if (G.tag.mv) { G.tag.mv.t += d; } }
  }
  // everything a fresh G needs before the camera flies in
  function setup(o, ftue, boss, jefe) {
    G.jefe = jefe && !jefeBeaten();   // the ×3 is today's first win only; a rematch after it is a plain landmark
    G.practice = !!o.practice;
    G.run = RUN ? RUN.i : 0;
    G.pace = paceOf();
    G.rsteal = chip(o, 'steal') ? 1 : 0;
    setMult();
    G.rface = faceSrc(o, boss);
    G.mface = myFace();
    if (jefe) { const h = jefeHash('jefe|' + sv.city + '|' + M.today()); G.rs = [stream(h ^ 0x9E3779B9), stream(h), stream(h + 7919), stream(h + 104729)]; }
    seeded(0, seedGenes);
    cityMods();
    score();
    for (let i = 0; i < G.R.hand; i++) { G.hand.push(deal(1)); }
    G.rn = deal(2);
    G.dealt[2] = 0;   // the preview piece does not count towards the rival's fifth-piece bomb
    G.tagOK = tagOK(o, ftue);
    if (G.tagOK && SD.tag !== false) { setTag(true); }
    G.tell = [...G.on, ...G.mods].filter((g) => !known(g)).slice(0, TELL_MAX);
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
    NEXT = null;
    clearDesk(ftue);
    M.cur = k;
    M.go('duel');
    M.emit('duel:start', { k, opp: o });
    M.fly(M.boardCam(k), () => arrive(k), atBoard(k) ? 60 : FLY_MS);
  }

  // ---------------- the clock ----------------
  function clockTick(now) {
    const s = Math.max(0, Math.ceil(G.time));
    if (s !== G.tickS) {
      G.tickS = s;
      G.clockS = String(s);
      if (s <= 5 && s > 0) { sfx('tick', s); }
      if (s === GOLDEN_S) { lastTen(); }
      if (s === GOLDEN_S && has('golden') && !G.golden) {
        G.golden = true;
        fire('golden', now);
        float(T('Todo vale doble', 'Everything counts double'), M.W / 2, G.Z.y + G.Z.h * G.ny / 2, GOLD, true);
        sfx('powerup');
      }
    }
    // the last 10 s of a close duel: a soft heartbeat
    if (G.time <= 10 && Math.abs(G.a - G.b) <= Math.max(3, (G.a + G.b) * 0.1) && now - G.beat > 1000) { G.beat = now; sfx('heartbeat'); }
  }
  // ten seconds left: say how far the block is (a near miss is the reason to try once more)
  function lastTen() {
    const d = G.b - G.a, y = G.Z.y + G.Z.h * G.ny / 2 + 44;
    if (d >= 0) { float(T('¡Te faltan ' + (d + 1) + '!', (d + 1) + ' to go!'), M.W / 2, y, HOT, true); } else { float(T('¡Aguanta!', 'Hold on!'), M.W / 2, y, ME_TXT, true); }
  }
  function rivalTick(now) {
    if (G.rmv && now - G.rmv.t > G.rmv.d) { rivalLand(now); return; }
    if (!G.rmv && now > G.next && now > G.extra) { rivalMove(now); }
  }
  function myTick(now) {
    if (G.mv && now - G.mv.t > G.mv.d) {
      const q = G.mv.q;
      G.mv = null;
      if (fits(q.p, q.i, q.j, 1)) {
        G.hand[G.hand.indexOf(q.p)] = null;
        G.placed++;
        if (has('mirror') && !q.p.bomb) { G.mq = mirrorOf(q.p, q.i, q.j); }
        put(q.p, q.i, q.j, 1, now);
      }
      return;
    }
    if (G.auto && !G.mv && !drag && now > G.lock) { autoMove(now); }
  }
  function geneTick(now) {
    if (G.wind && now > G.gustAt) { G.gustAt = now + GUST_MS; G.gust = true; G.gustT = now; fire('wind', now); sfx('whoosh'); }
    if (G.cl && now > G.cl.at) { moveCloud(now); }
    if (has('grow') && now > G.grow) { G.grow = now + GROW_MS; fire('grow', now); growBoth(now); }
  }
  // the card is on screen and nothing has been touched yet: time stands still
  function waitTouch(now) {
    if (!holding(now)) { begin(now, 0); return false; }
    G.last = now;
    if (G.dirty) { tidy(); }
    return true;
  }
  function tidy() {
    G.dirty = false;
    refill();
    if (G.ftue && !G.placed) { hintFor(); }
  }
  const TICKS = [rivalTick, myTick, tagTick, geneTick];
  function step(now) {
    if (!G) { return false; }
    if (M.scene !== 'duel') { return !!G.res && now - G.res.t < 2000; }   // a sheet over a running duel pauses it
    if (!G.ready) { return true; }
    if (G.over) { return now - G.res.t < 2000; }
    if (G.adWait && now - G.adWait < 12e4) { return true; }   // the 2 min: a video that never answers does not hold it for ever
    if (now - G.last > 400) { shiftTimers(now - G.last - 100); G.last = now - 100; }   // away: the clock and every timer lose the same 0.1 s
    if (G.hold && waitTouch(now)) { return true; }
    G.time -= (now - G.last) / 1000;
    G.last = now;
    clockTick(now);
    runTicks(now);
    return true;
  }
  function runTicks(now) {
    for (const f of TICKS) {
      f(now);
      if (!G || G.over) { return; }
    }
    if (G.dirty) { tidy(); }
    if (G.time <= 0) { timeUp(now); } else { koCheck(now); }
  }
  // a duel that is already decided ends there (nobody watches 30 lost seconds): 2.5 times the rival's points and 40 more
  // after half a minute, 3 times and 50 more against the player. The boss of the day counts margins: always to the end
  function koCheck(now) {
    const el = G.T0 - G.time, me = G.ftue ? 20 : 30, lead = G.ftue ? 30 : 40;
    if (G.opp.jefe || G.practice || G.ot || G.cont || drag || G.time < 6) { return; }   // the last seconds are played
    const mine = el >= me && G.a - G.b >= lead && G.a >= G.b * 2.5;
    G.ko = mine || (!G.ftue && el >= 35 && G.b - G.a >= 50 && G.b >= G.a * 3);
    if (G.ko) { finish(now); }
  }
  // the bell rings with a piece over a good spot: it lands
  function buzzer() {
    if (!drag || !drag.at || !fits(drag.p, drag.at[0], drag.at[1], 1)) { return; }
    const xy = cellXY(drag.at[0] + drag.p.w / 2 - 0.5, drag.at[1] + drag.p.h / 2 - 0.5);
    float(T('¡Sobre la bocina!', 'On the buzzer!', 'No último segundo!'), xy[0], xy[1] + 30, GOLD, true);
    up();
  }
  function timeUp(now) {
    buzzer();
    if (!G || G.over) { return; }
    if (G.a === G.b && !G.ot && !G.ftue) { overtime(); } else { finish(now); }
  }
  // a draw at 0: 10 s of overtime where everything counts double (once)
  function overtime() {
    G.ot = true;
    G.time = 10;
    G.T0 += 10;
    G.golden = true;
    G.tickS = 99;
    float(T('¡Prórroga! 10 s, todo doble', 'Overtime! 10 s, all double'), M.W / 2, G.Z.y + G.Z.h * G.ny / 2, GOLD, true);
    sfx('powerup');
  }
  function bounce(pos, d, size, max) { return pos + d < 0 || pos + d + size > max ? -d : d; }
  function moveCloud(now) {
    const c = G.cl;
    c.pi = c.i;
    c.pj = c.j;
    c.mt = now;
    c.at = now + CLOUD_MS;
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
  // the director's steps: a win makes grey quicker (×0.95), a loss slower by 0.95 ** (−T / (1 − T)), which settles at the
  // target win rate T (0.62: ×1.087). T = the server's nightly bandit (rule.tune.target, or .grey, S2) or HQ's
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
    const T = dirTarget(), m = Math.abs(G.a - G.b) / Math.max(1, G.a + G.b), win = Math.pow(0.95, 1 + Math.min(2, m / 0.15));
    return won ? win : Math.pow(win, -T / (1 - T));
  }
  function finish(now) {
    if (!G || G.over) { return; }
    G.over = true;
    drag = null;
    G.mv = null;
    G.rmv = null;
    const won = G.a > G.b, g0 = G;
    G.secs = Math.round(G.T0 - Math.max(0, G.time));
    G.res = { t: now || performance.now(), won };
    if (won && !G.opp.practice) { starsAt(); }
    if (G.opp.kind !== 'robot' && !G.ftue && !G.opp.jefe) { SD.d2 = Math.max(DMIN, Math.min(DMAX, SD.d2 * dirStep(won))); }   // grey only: ~62 % won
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
    M.emit('duel:end', { k: G.k, won, me: G.a, rv: G.b, secs: G.secs, opp: G.opp, rule: G.rule, cont: G.cont, run: G.run, mult: G.mult, tag: !!G.tag });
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
  // straight in (the camera glides on, no map; an ad only from its 2nd block on, on the green button), the machine a little quicker each block, the pay ×1.5 ... ×3.
  // A loss ends it (the blocks taken stay); one rewarded «Sigue la racha» a run skips the lost block ----------------
  const RUN_X = [1, 1.5, 2, 2.5, 3], RUN_FASTER = 0.9, RUN_MAX = 4;
  const TAG_X = 1.5, TAG_RIVAL = 2, TAG_LVL = 3;   // tag team: the win pays ×1.5, the rival plays twice as fast (at 1.35 a tag duel was 349-90)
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
    const go = () => {
      if (G) { return; }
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
    let t = T('Racha de calle', 'Street run');
    if (won && last) { t = T('¡Calle entera!', 'The whole street!'); } else if (!won && RUN) { t = T('Se acaba la racha', 'The run ends here'); }
    return '<p class="du-run"><b>' + M.esc(t) + '</b> <span>' + d + '</span></p>';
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
    if (G.run > 0) { out.push([M.esc(T('Racha ', 'Run ') + (G.run + 1)), '×' + runX()]); }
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
  // today's date + the city pick it among the free landmark blocks, else the biggest free ones). Quicker than any grey,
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
        M.toast(T('¡Eres el primero de la ciudad hoy! +' + JEFE_FIRST, 'First in the city today! +' + JEFE_FIRST), 3200);
      }
      if (SD.jefeOut.length) { jefeLater(); }
    }, () => { jefeBusy = false; });
  }
  const jefeLater = () => { if (jefeKept().length) { setTimeout(jefeSend, 4000); } };   // after the claims world.js sends first
  M.on('resume', jefeLater);
  // the map: the boss's face over its block, with «Jefe» under it (drawn only while the map is on screen; no animation)
  const JP = [0, 0];
  function jefeLayer(g, now) {
    if (G || !M.C || (M.scene !== 'map' && !(M.scene === 'sheet' && M.under === 'map')) || jefeBeaten()) { return false; }
    const k = jefeBlock(now), im = faceImg('art/robots/boss.webp');
    if (!k) { return false; }
    const mx = (k.x0 + k.x1) / 2, my = (k.y0 + k.y1) / 2, p = M.Pin ? M.Pin(mx, my, 42, JP) : M.P(mx, my, 42);
    if (M.look && M.look.clear && !M.look.clear(p[0], p[1] - 20)) { return false; }   // not under the rail or the news line
    g.globalAlpha = 1;
    if (im) { g.drawImage(im, p[0] - 24, p[1] - 52, 48, 48); }
    g.font = F16; g.textAlign = 'center'; g.textBaseline = 'middle';
    olText(g, T('Jefe', 'Boss'), p[0], p[1] + 6, GOLD);
    return !im;   // until the face has loaded
  }
  function jefeHtml(k) {
    const name = (k.names && k.names[0]) || T('Manzana ', 'Block ') + (k.i + 1);
    let who = !JF.ok ? '' : T('Hoy nadie lo ha vencido. Sé el primero: +' + JEFE_FIRST, 'Nobody has beaten it today. Be the first: +' + JEFE_FIRST);
    if (JF.by) { who = T('Hoy lo venció primero ' + JF.by + (JF.n > 1 ? ' · ' + JF.n + ' victorias' : ''), 'First to beat it today: ' + JF.by + (JF.n > 1 ? ' · ' + JF.n + ' wins' : '')); }
    const top = JF.top.map((r) => '<li>' + M.esc(String(r.nick || '?')) + ' <b>' + Math.trunc(Number(r.me) || 0) + '–' + Math.trunc(Number(r.rv) || 0) + '</b></li>').join('');
    return '<div class="du-res du-jefe"><img class="du-face" src="art/robots/boss.webp" alt="" draggable="false"><h2 class="du-won">' + T('Jefe de la ciudad', 'City boss') + '</h2>' +
      '<p>' + M.esc(name) + '<br><small>' + T('Más rápido, dos reglas más. La victoria de hoy paga ×' + JEFE_X, 'Quicker, two more rules. Today\'s win pays ×' + JEFE_X) + '</small></p>' +
      (who ? '<p class="du-coins"><small>' + M.esc(who) + '</small></p>' : '') + (top ? '<ol class="du-top">' + top + '</ol>' : '') + '</div>';
  }
  function jefeSheet(k) {
    const open = () => M.sheet(jefeHtml(k), [
      [T('Luchar', 'Fight'), 'g', () => start(k, { kind: 'grey', boss: true, jefe: true, nick: T('Jefe de la ciudad', 'City boss') })],
      [T('Mapa', 'Map'), 'w'],
    ]);
    open();
    jefeAsk().then(() => { if (M.sheetOpen && M.sheetOpen() && !G && JF.k === k) { open(); } });
  }
  M.on('block:tap', (e) => {
    if (!e || e.handled || G || !e.k || jefeBeaten() || (sv.ftue && sv.ftue.step !== 'done')) { return; }
    if (e.k !== jefeBlock(performance.now())) { return; }
    e.handled = true;
    jefeSheet(e.k);
  });
  M.on('city:loaded', () => { JF.key = ''; JF.asked = 0; jefeLater(); });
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
      '<br><small>' + T('Entrenar no gana ni pierde manzanas. Tu robot aprende de cada pieza.', 'Practice wins or loses no block. Your robot learns from every piece.') + '</small></p>' + extrasHtml() + '</div>', [
      [T('Otra', 'Again'), 'g', () => again(g0)],
      [T('Mapa', 'Map'), 'w', () => leaveFrom(g0)],
    ], { back: () => { if (G === g0) { toMap(); } } });
  }
  function rivalName(o) {
    if ((o.kind === 'guardian' || o.jefe) && o.nick) { return o.nick; }
    if (o.practice) { return T('Tu robot', 'Your robot'); }
    if (G && G.boss && G.k.names && G.k.names[0] && o.kind !== 'robot') { return G.k.names[0]; }
    if (o.kind === 'robot') { return T('Robot de ' + (o.nick || '?'), (o.nick || '?') + '\'s robot'); }
    return T('Gris: la máquina', 'Grey: the machine');
  }
  function lossHead(a, b, who) {
    const d = b - a;
    if (d === 0) { return T('¡Empate!', 'A draw!', 'Empate!'); }
    if (d <= Math.max(2, Math.round((a + b) * 0.08))) { return T('¡Por solo ' + d + '!', 'Only ' + d + ' short!'); }
    return who;
  }
  function scoreHtml() {
    const a = G.a, b = G.b, tot = Math.max(1, a + b);
    return '<div class="du-score"><b class="du-me">' + a + '</b><span>–</span><b class="du-rv">' + b + '</b></div>' +
      '<div class="du-bar"><u class="du-me" style="width:' + (a / tot * 100).toFixed(1) + '%"></u><u class="du-rv" style="width:' + (b / tot * 100).toFixed(1) +
      '%;background:' + M.esc(rivalCol()) + '"></u></div>';
  }
  const faceTag = () => (G.rface ? '<img class="du-face" src="' + M.esc(G.rface) + '" alt="" draggable="false">' : '');
  // what this duel paid (meta.js sets M.meta.last inside the 'duel:end' emit; its labels come escaped) and what my robot guessed
  function extrasHtml() {
    let h = '';
    const L = M.meta && M.meta.last;
    if (L && L.k === G.k.i && L.n > 0) {
      let parts = (L.parts || []).map((p) => p[0] + ' ' + M.esc(String(p[1]))).join(' · ');
      if (G.paid2) { parts = T('Doble', 'Double') + ' ×2' + (parts ? ' · ' + parts : ''); }
      h += '<p class="du-coins"><b>+' + (L.n + (G.paid2 || 0)) + '</b> ' + T('monedas', 'coins') + (parts ? '<br><small>' + parts + '</small>' : '') + '</p>';
    }
    let r = null;
    try { r = M.robot && M.robot.duelStats ? M.robot.duelStats() : null; } catch (e) { M.report('robot.duelStats', e); }
    if (r && r.moves) { h += '<p class="du-rob"><small>' + T('Tu robot acertó ' + r.hits + ' de ' + r.moves, 'Your robot guessed ' + r.hits + ' of ' + r.moves) + '</small></p>'; }
    return h;
  }
  function lossNote() {
    if (!G.best) { return ''; }
    return '<p class="du-coins"><small>' + (G.a > G.best ? T('Tu mejor marca aquí: ', 'Your best here: ', 'Sua melhor marca aqui: ') + G.a + ' (+' + (G.a - G.best) + ')' : T('Tu mejor marca aquí: ', 'Your best here: ', 'Sua melhor marca aqui: ') + G.best) + '</small></p>';
  }
  // one line about this very duel that the next try can change: no fever yet, or fewer lines than the rival
  function lossTip() {
    let t = '';
    if (!G.fevers) {
      t = T('Tres piezas seguidas que cierran línea dan fiebre: 6 s a doble.', 'Three pieces in a row that close a line give a fever: 6 s at double.', 'Três peças seguidas que fecham linha dão febre: 6 s em dobro.');
    } else if (G.ln[2] > G.ln[1]) {
      t = T('Líneas cerradas: tú ' + G.ln[1] + ', el rival ' + G.ln[2], 'Lines closed: you ' + G.ln[1] + ', the rival ' + G.ln[2], 'Linhas fechadas: você ' + G.ln[1] + ', o rival ' + G.ln[2]);
    }
    return t ? '<p><small>' + t + '</small></p>' : '';
  }
  function lossHtml() {
    const o = G.opp;
    let who = T('El gris se queda la manzana.', 'Grey keeps the block.');
    if (o.kind === 'robot') { who = T('El robot de ' + (o.nick || '?') + ' se queda la manzana.', (o.nick || '?') + '\'s robot keeps the block.'); }
    if (o.kind === 'guardian') { who = T('El ' + (o.nick || 'guardián') + ' se queda la manzana.', 'The ' + (o.nick || 'guardian') + ' keeps the block.'); }
    if (o.jefe) { who = T('El jefe aguanta. Tienes todo el día.', 'The boss holds. You have all day.', 'O chefe aguenta. Você tem o dia todo.'); }
    const head = lossHead(G.a, G.b, who);
    return '<div class="du-res">' + (head === who ? '' : '<h2 class="du-won">' + M.esc(head) + '</h2>') + scoreHtml() + '<p>' + faceTag() + M.esc(who) + '</p>' + (G.ftue ? '' : lossTip()) + lossNote() + runHtml(false) + extrasHtml() + '</div>';
  }
  function winHtml() {
    const names = (G.k.names || []).slice(0, 3).map((x) => M.esc(x)).join(' · ');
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
  const RESCUE_MAX = 50;   // 15 s alone are worth about 45 points: never sell a rescue that cannot win
  function lossSheet() {
    const g0 = G, B = M.B, ads = !G.ftue && B && B.rewarded && G.b - G.a <= RESCUE_MAX && (M.money && M.money.canRescue ? M.money.canRescue(G.cont) : !G.cont);
    M.sheet(lossHtml(), [
      [T('Otra vez', 'Again'), 'g', () => again(g0)],
      ads ? [T('15 s más, el rival parado', '15 s more, the rival stands still') + play(), '', () => rescue(g0)] : null,
      !G.ftue && canSigue() ? [T('Sigue la racha', 'Keep the run') + play() + ' <span>×' + RUN_X[Math.min(RUN_X.length - 1, G.run + 1)] + '</span>', '', () => sigue(g0)] : null,
      [T('Mapa', 'Map'), 'w', () => leaveFrom(g0)],
    ], { back: () => { if (G === g0) { toMap(); } } });
  }
  // the rewarded «15 s más»: the rival stands still 15 s and loses 6 squares; a win after it is a second duel:end (cont: 1)
  function resume15() {
    const now = performance.now();
    let n = 6;
    for (let z = 0; z < G.n && n > 0; z++) {
      if (G.s[z] === 2) { G.s[z] = 0; G.x2[z] = 0; G.pop[z] = now; n--; }
    }
    SD.lose = Math.max(0, SD.lose - 1);
    Object.assign(G, { over: false, shown: false, ko: false, hold: 0, res: null, sent: false, cont: G.cont + 1, time: 15, T0: G.T0 + 15, tickS: 99, golden: false,
      extra: now + 15000, next: now + 15000, last: now, dirty: true });
    G.combo[1] = 0;
    G.combo[2] = 0;
    score();
    M.go('duel');
    M.kick();
  }
  function rescue(g0) {
    try {
      M.B.rewarded((ok) => {
        if (G !== g0) { return; }
        if (ok) { resume15(); } else { lossSheet(); }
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
  function drawOwned(g, z, x, y, w, h, now) {
    const u = (now - G.pop[z]) / 220;
    if (u >= 0 && u < 1) {
      const k = 1 + 0.25 * Math.sin(u * Math.PI);
      g.save(); g.translate(x + w / 2, y + h / 2); g.scale(k, k); sq(g, -w / 2, -h / 2, w, h, G.col[z]); g.restore();
    } else {
      sq(g, x, y, w, h, G.col[z]);
    }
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
  function drawWave(g, z, x, y, w, h, v) {
    const k = v <= 0 ? 1 : (1 + 0.5 * v) * (1 - v * v);
    sq(g, x + w * (1 - k) / 2, y + h * (1 - k) / 2, w * k, h * k, G.wc[z]);
  }
  function drawEmpty(g, z, x, y, w, h, now) {
    emptyTile(g, x, y, w, h);
    if (G.ice[z] === TOWER) { drawTower(g, x, y, w, h); return; }
    if (G.ice[z]) { drawIce(g, x, y, w, h); return; }
    const v = (now - G.wv[z]) / WAVE_MS;
    if (v < 1) { drawWave(g, z, x, y, w, h, v); }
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
  function drawCells(g, now, Z) {
    const w = Z.w, h = Z.h, won = !!(G.res && G.res.won);
    for (let z = 0; z < G.n; z++) {
      const c = G.cells[z], x = Z.x + c[0] * w, y = Z.y + c[1] * h;
      if (won && drawTaken(g, z, x, y, now)) { continue; }
      if (G.s[z]) { drawOwned(g, z, x, y, w, h, now); } else { drawEmpty(g, z, x, y, w, h, now); }
      if (G.gold[z]) { drawCoin(g, x + w / 2, y + h / 2, w); }
    }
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
  // the fever's warm rim around the block, fading out over its last second
  function drawFever(g, now, Z) {
    const left = G.fever - now;
    if (left <= 0) { return; }
    g.globalAlpha = G.al * Math.min(1, left / 1000) * (0.55 + 0.25 * Math.sin(now / 120));
    g.strokeStyle = HOT;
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
    if (!fits(drag.p, drag.at[0], drag.at[1], 1)) {   // the cloud moved over it, or the rival was quicker
      drag.at = near();
      if (!drag.at && !drag.p.bomb && !G.cl) {
        sfx('nope');
        float(T('El rival llegó antes', 'The rival got there first', 'O rival chegou antes'), drag.x, drag.y - 20, lt(rivalCol()));
      }
    }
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
    const locked = now < G.lock;
    if (locked) { g.globalAlpha = G.al * 0.4; }
    for (let k = 0; k < G.R.hand; k++) {
      const p = G.hand[k];
      if (p && !busy(p)) {
        const s = Math.min(0.7, M.W / G.R.hand * 0.8 / (p.w * Z.w), M.H * 0.15 / (p.h * Z.h));
        const bk = G.back && G.back.p === p ? (now - G.back.t) / 170 : 1;
        if (bk < 1) {   // let go over no good spot: it glides back
          const e = 1 - (1 - bk) * (1 - bk), ks = 1 + (s - 1) * e;
          piece(g, p, G.back.x + (slotX(k) - G.back.x) * e, G.back.y + (slotY() - G.back.y) * e, Z.w * ks, Z.h * ks);
        } else { piece(g, p, slotX(k), slotY(), Z.w * s, Z.h * s); }
      }
    }
    g.globalAlpha = G.al;
    if (locked) {
      g.fillStyle = CREAM; g.font = F22; g.textAlign = 'center'; g.textBaseline = 'middle';
      olText(g, T('Defensa: ', 'Defence: ') + Math.ceil((G.lock - now) / 1000), M.W / 2, slotY(), CREAM);
    }
  }
  const ease2 = (u) => M.ease(Math.max(0, Math.min(1, u)));
  function pauseSign(g, x, y) {
    g.fillStyle = CREAM;
    g.fillRect(x - 6, y - 8, 4, 16);
    g.fillRect(x + 2, y - 8, 4, 16);
  }
  // the rival's hand rests under the HUD rows (score, clock + name, rule pictures), right of the board's top
  const restY = () => Math.max(M.H * 0.15, SAT + 112);
  function drawRival(g, now, Z) {
    const m = G.rmv;
    if (m) {   // in flight; a gust drifts it one square in the last part
      const t = (now - m.t) / m.d, u = ease2(t), wu = ease2((t - 0.55) / 0.45);
      G.rarm.x = m.x0 + (m.x1 - m.x0) * u + (m.x2 - m.x1) * wu;
      G.rarm.y = m.y0 + (m.y1 - m.y0) * u + (m.y2 - m.y1) * wu;
      piece(g, m.q.p, G.rarm.x, G.rarm.y, Z.w, Z.h);
    } else {
      G.rarm.x += (M.W * 0.86 - G.rarm.x) * 0.08;
      G.rarm.y += (restY() - G.rarm.y) * 0.08;
      if (G.rn && !G.mq) { piece(g, G.rn, G.rarm.x, G.rarm.y + Z.h * 0.3, Z.w * 0.5, Z.h * 0.5); }   // its next piece, in its hand
    }
    const paused = now < G.pause || now < G.extra;
    let c = rivalCol();
    if (G.boss && G.opp.kind !== 'robot') { c = BOSS; }
    arm(g, M.W + 6, restY() + M.H * 0.04, G.rarm.x, G.rarm.y, paused ? STOP : c, 1);
    drawFace(g, faceImg(G.rface), EL.x, EL.y, 40);
    if (paused) { pauseSign(g, G.rarm.x - 26, G.rarm.y - 8); }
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
    arm(g, -6, ry + M.H * 0.04, t.x, t.y, now < G.lock ? STOP : ME_GROW, -1);
    drawFace(g, faceImg(G.mface), EL.x, EL.y, 40);
  }
  // the tag toggle until the first piece lands: «Con tu robot ×1.5» lit when on
  function drawTagPill(g) {
    if (!tagOpen()) { return; }
    const r = tagRect();
    g.fillStyle = G.tag ? ME_GROW : CHIP; rr(g, r.x, r.y, r.w, r.h, 8);
    g.font = F16; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = CREAM;
    g.fillText((G.tag ? '✓ ' : '+ ') + T('Tu robot', 'Your robot') + ' ×' + TAG_X, r.x + r.w / 2, r.y + r.h / 2, r.w - 10);
  }
  // a tug of war: my share of all the points so far; past the middle mark the block is mine
  function drawBar(g, now, top) {
    const W = M.W, x0 = 74, x1 = W - 130, bh = 14, by = top + 15, bw = x1 - x0, share = G.a + G.b > 0 ? G.a / (G.a + G.b) : 0.5;
    G.ua += (share - G.ua) * 0.15;
    g.fillStyle = rivalCol(); rr(g, x0, by, bw, bh, 4);
    g.fillStyle = ME_BAR; rr(g, x0, by, bw * G.ua, bh, 4);
    g.fillStyle = CREAM; g.fillRect(x0 + bw / 2 - 1, by - 3, 2, bh + 6);
    if (G.time <= 10 && G.ready && !G.over) {   // the last ten seconds: how far ahead or behind, live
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
  // the clock: plain until the last 10 s, then warm (gold in a golden end), a small beat each second
  function drawClock(g, top) {
    const last = G.time <= 10 && G.ready, fr = G.time - Math.floor(G.time), k = last ? 1 + 0.16 * fr * fr : 1;
    let col = CREAM;
    if (last) { col = G.golden ? GOLD : HOT; }
    g.save(); g.translate(M.W / 2, top + 58); g.scale(k, k);
    g.font = last ? F40 : F30; g.textAlign = 'center';
    olText(g, G.clockS, 0, 0, col);
    g.restore();
  }
  // the last five seconds, large and pale over the block
  function drawCount(g, Z) {
    if (G.over || !G.ready || G.time > 5 || G.time <= 0) { return; }
    const fr = G.time - Math.floor(G.time), k = 1 + 0.12 * fr * fr;
    g.save(); g.translate(M.W / 2, Z.y + Z.h * G.ny / 2); g.scale(k, k);
    g.globalAlpha = G.al * (0.1 + 0.16 * fr);
    g.font = FBIG; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = INK;
    g.fillText(G.clockS, 0, 0);
    g.restore();
    g.globalAlpha = G.al;
  }
  // a street run's dots and the pay multiplier, left of the clock
  function drawMult(g, top) {
    if (!G.multS && !RUN) { return; }
    if (!G.runS) { G.runS = (RUN ? runDots() + '  ' : '') + G.multS; }
    g.font = F18; g.textAlign = 'left'; g.textBaseline = 'middle';
    olText(g, G.runS, 14, top + 58, GOLD, M.W / 2 - 60);
  }
  // the city's marks on this board, as small pictures (next to the genes' stickers)
  function modIcon(g, id, x, y, r) {
    if (id === 'lm') { drawCoin(g, x, y, r * 4); return; }
    if (id === 'tall') { drawTower(g, x - r, y - r, r * 2, r * 2); return; }
    g.fillStyle = ME_GROW;
    if (id === 'big') { rr(g, x - r * 0.8, y - r * 0.8, r * 1.6, r * 1.6, r * 0.3); return; }
    const s = r * 0.7;
    for (let k = 0; k < 4; k++) { rr(g, x - r * 0.85 + (k % 2) * r, y - r * 0.85 + Math.trunc(k / 2) * r, s, s, s * 0.25); }
  }
  function drawMarks(g, now, top) {
    const n = G.on.length, nm = G.mods.length, all = n + nm, x0 = M.W / 2 - (all - 1) / 2 * 34;
    if (n && M.rules && M.rules.icon) { for (let i = 0; i < n; i++) { M.rules.icon(g, G.on[i], x0 + i * 34, top + 92, 13 * swell(G.on[i], now)); } }
    for (let i = 0; i < nm; i++) { modIcon(g, G.mods[i], x0 + (n + i) * 34, top + 92, 11); }
  }
  function drawHud(g, now) {
    const top = SAT + 12, W = M.W;
    drawBar(g, now, top);
    drawClock(g, top);
    drawMarks(g, now, top);   // the genes of this duel and the city's marks, as small pictures under the clock
    drawMult(g, top);
    // who the rival is: grey says it is the machine; a player's robot shows the nickname in its colour
    if (!G.rname) { G.rname = (G.opp.revenge ? T('Venganza · ', 'Revenge · ') : '') + rivalName(G.opp) + (G.opp.kind !== 'grey' && G.opp.lvl ? T(' · nv. ', ' · lv. ') + G.opp.lvl : ''); }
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
      const u = (now - f.t) / 1000;
      if (f.t < 0 || u < 0) { continue; }
      if (u >= 1) { f.t = -1; continue; }
      g.globalAlpha = G.al * (u < 0.7 ? 1 : (1 - u) / 0.3);
      g.font = f.big ? F30 : F22;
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
    const wx = RU.wxWord ? RU.wxWord(id) : '';   // the real weather brought this rule today
    g.font = F14; g.fillStyle = wx ? TEAL_D : MUTE; g.fillText((wx ? wx + ' · ' : '') + (RU.text ? RU.text(id) : ''), px + 56, y + 12, tw);
  }
  // the first seconds: who, what it pays and the rules of this duel, plain, over the board; gone on the first pick
  function introRows() { return G.fresh + (G.boss ? 1 : 0) + (G.opp.revenge ? 1 : 0) + (G.prize ? 1 : 0) + (RUN ? 1 : 0) + (G.tag ? 1 : 0); }
  function modLine(g, id, px, y, pw) {
    const tw = pw - 70, t = MODS[id];
    modIcon(g, id, px + 30, y, 15);
    g.font = F18; g.fillStyle = INK_T; g.fillText(t[0], px + 56, y - 9, tw);
    g.font = F14; g.fillStyle = MUTE; g.fillText(t[1], px + 56, y + 12, tw);
  }
  function bossName() {
    if (G.opp.jefe) { return T('Jefe · ', 'Boss · ') + ((G.k.names && G.k.names[0]) || T('Manzana ', 'Block ') + (G.k.i + 1)); }
    if (G.opp.kind === 'guardian' && G.opp.nick) { return G.opp.nick; }
    return (G.k.names && G.k.names[0]) || T('Edificio famoso', 'Famous building');
  }
  function introHead(g, px, y, pw) {
    const tw = pw - (G.rface ? 100 : 32);
    let yy = y;
    if (RUN) {
      g.font = F22; g.fillStyle = GOLD_D; g.fillText(T('Racha de calle ', 'Street run ') + (RUN.i + 1) + '/' + RUN.ks.length + '  ' + G.multS, px + 16, yy - 8, tw);
      g.font = F14; g.fillStyle = MUTE; g.fillText(runDots() + '  ' + T('Si pierdes, se acaba', 'Lose and it ends'), px + 16, yy + 13, tw);
      yy += 52;
    }
    if (G.tag) {
      g.font = F22; g.fillStyle = TEAL_D; g.fillText(T('Tu robot juega contigo', 'Your robot plays with you') + '  ×' + TAG_X, px + 16, yy - 8, tw);
      g.font = F14; g.fillStyle = MUTE; g.fillText(T('El rival va el doble de rápido', 'The rival plays twice as fast', 'O rival joga duas vezes mais rápido'), px + 16, yy + 13, tw);
      yy += 52;
    }
    if (G.opp.revenge) {
      g.font = F22; g.fillStyle = RED; g.fillText(T('Venganza', 'Revenge'), px + 16, yy, tw);
      yy += 52;
    }
    if (G.boss) {
      g.font = F22; g.fillStyle = GOLD_D; g.fillText(bossName(), px + 16, yy - 8, tw);
      g.font = F14; g.fillStyle = MUTE; g.fillText(G.opp.jefe ? T('Más rápido y con dos reglas más', 'Faster, and two more rules', 'Mais rápido e com duas regras a mais') : T('Más rápido y con una regla más', 'Faster, and one more rule'), px + 16, yy + 13, tw);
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
    const pw = Math.min(M.W - 24, 420), px = (M.W - pw) / 2, py = SAT + 124, a = Math.min(1, left / 250);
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
    if (!G.ftue || G.placed || drag || !G.hint || !G.ready) { return; }
    const q = G.hint.q, cyc = ((now - G.t0) % 1900) / 1900, x0 = slotX(G.hint.k), y0 = slotY(), u = ease2((cyc - 0.15) / 0.6);
    const x = x0 + (Z.x + (q.i + q.p.w / 2) * Z.w - x0) * u, y = y0 + (Z.y + (q.j + q.p.h / 2) * Z.h - y0) * u, a = cyc < 0.85 ? 1 : (1 - cyc) / 0.15;
    g.globalAlpha = G.al * a * 0.5;
    piece(g, q.p, x, y, Z.w, Z.h);
    g.globalAlpha = G.al * a;
    finger(g, x, y);
    g.globalAlpha = G.al;
    g.font = F22; g.textAlign = 'center'; g.textBaseline = 'middle';
    olText(g, T('Arrastra una pieza a la manzana', 'Drag a piece onto the block'), M.W / 2, M.H * 0.7, CREAM, M.W - 24);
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
  // a K.O., a win by a hair or a plain one
  function winWord() {
    if (G.ko) { return T('¡K.O.!', 'K.O.!', 'Nocaute!'); }
    const d = G.a - G.b;
    return d <= 5 ? T('¡Por solo ' + d + '!', 'By just ' + d + '!', 'Por apenas ' + d + '!') : T('¡Tuya!', 'Yours!');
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
  // ---------------- boosters, bottom middle: the hammer breaks 3 rival squares, the freeze stops the rival 5 s. Once
  // each a duel; paid in coins, or one a duel free with a short ad when the coins are short ----------------
  const BOOSTS = ['hammer', 'freeze'], BCOST = { hammer: 40, freeze: 30 }, FREEZE_MS = 5000, HAMMER_N = 3;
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
    float(n ? T('Martillo −', 'Hammer −') + n : T('Nada que romper', 'Nothing to break'), c[0], c[1], HOT, true);
    sfx('boom');
    score();
    G.dirty = true;
  }
  function freeze(now) {
    G.extra = Math.max(G.extra, now) + FREEZE_MS;
    G.next = Math.max(G.next, G.extra);
    const c = cellXY(G.nx / 2 - 0.5, G.ny / 2 - 0.5);
    float(T('Rival congelado 5 s', 'Rival frozen 5 s'), c[0], c[1], ICE, true);
    sfx('ice');
  }
  function applyBoost(g0, id) {
    if (G !== g0 || G.over) { return; }
    G.used[id] = 1;
    const now = performance.now();
    touched(now);
    if (G.hold) { begin(now, 0); }   // a booster is a first touch too: its seconds never run behind the card
    if (id === 'hammer') { hammer(now); } else { freeze(now); }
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
    const c = cost(id), g0 = G;
    if (coinsNow() >= c && M.spend && M.spend(c, 'duel_' + id)) { applyBoost(g0, id); return; }
    if (!G.adBoost && M.B && M.B.rewarded) { boostAd(g0, id); return; }
    sfx('nope');
    if (M.money && M.money.offer) { M.money.offer('short', { need: c - coinsNow() }); }
  }
  // three clearing pieces in a row make a fever: how many so far, bottom left; during the fever, what is left of it
  function drawMeter(g, now) {
    const left = G.fever - now, n = Math.min(2, G.combo[1]);
    if (G.over || (left <= 0 && !n)) { return; }
    const x = 14, y = M.H - SAB - 33;
    g.font = F14; g.textAlign = 'left'; g.textBaseline = 'middle';
    olText(g, left > 0 ? T('Fiebre ×2', 'Fever ×2', 'Febre ×2') : T('Fiebre', 'Fever', 'Febre'), x, y - 10, left > 0 ? HOT : CREAM);
    g.fillStyle = CHIP; rr(g, x, y + 2, 78, 10, 5);
    g.fillStyle = HOT; rr(g, x, y + 2, 78 * (left > 0 ? Math.min(1, left / FEVER_MS) : n / 3), 10, 5);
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
    drawGenes(g, now, Z);
    drawFever(g, now, Z);
    drawCount(g, Z);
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
    const all = G.on.length + G.mods.length, y = SAT + 104;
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
    if (G.auto || e.clientY < M.H * 0.7) { return; }
    if (performance.now() < G.lock) { sfx('nope'); return; }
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
    G.gap = G.lastMe ? (now - G.lastMe) / d.p.c.length : null;
    G.lastMe = now;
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
  function up(e) {   // no event: the buzzer lets go
    if (!drag || otherFinger(e)) { return; }
    if (drag.at && G && !fits(drag.p, drag.at[0], drag.at[1], 1)) { drag.at = near(); }   // taken since the last frame: the spot beside it
    const d = drag, q = d.at;
    drag = null;
    if (!G || G.over) { return; }
    if (!q || !fits(d.p, q[0], q[1], 1)) {
      if (d.y < M.H * 0.7) { sfx('nope'); }
      G.back = { p: d.p, x: d.x, y: d.y, t: performance.now() };
      M.kick();
      return;
    }
    const now = performance.now();
    teach(d, q, now);
    if (has('mirror') && !d.p.bomb) { G.mq = mirrorOf(d.p, q[0], q[1]); }
    G.hand[G.hand.indexOf(d.p)] = null;
    G.placed++;
    M.emit('duel:place', { p: d.p, i: q[0], j: q[1] });
    put(d.p, q[0], q[1], 1, now);
    if (G && !G.over) { refill(); }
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
    cfg: (M.duel && M.duel.cfg) || { target: 0.62 },   // HQ city.duel.target (money.js writes it)
    start, leave: () => toMap(), fits, options, auto, practice,
    stars: (k) => (k ? Number(SD.st[starKey(k)]) || 0 : 0),   // the best stars of my wins on a block (0-3), for the album / map
    jefe: () => (M.play ? jefeBlock(performance.now()) : null),
    value: (z) => (G ? value(z) : 0), cloud: (i, j) => (G ? cloudAt(i, j) : false),
    active: () => !!G && !G.over,
    get G() { return G; },
  };
})();
