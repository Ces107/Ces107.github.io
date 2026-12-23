// Teselo 1.5.0 «Ciudad» robot (S7): the policy that learns from the player's own placements, its level, its three traits,
// its chips (perks bought with coins), its page, autoplay by default and the demonstration log kept on this phone.
// API (coord/v140/API.md and coord/v180/TURNS.md, M.robot): feat, learn, choose, tact, me, tempo, ready, page/open, traits,
// chips, buy. The same features, weights, level -> moves thought and chips run on the server in gamekit-api/app/city_sim.py
// (the nightly robot war): change one, change the other. A duel goes by turns: no robot is quicker than another.
(function () {
  'use strict';
  const M = window.M, T = M.T;
  const NB = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  // eleven numbers per placement (city_sim.FEATS, same order): own / rival neighbours, edges, gold, centre, size,
  // rows closed, rival squares covered, empty squares boxed in, rival squares captured (surround / rows rules), ice cracked
  const DEF = [0.2, 0.5, 0.1, 0.6, 0, 0.2, 0.3, 0.4, -0.2, 0.5, -0.3];
  const NF = DEF.length, READY = 30, DEMOS = 150, HITS = 100, CLIP = 3;
  const FNAME = [['junto a lo tuyo', 'next to yours'], ['junto al rival', 'next to the rival'], ['bordes', 'edges'], ['oro', 'gold'],
    ['centro', 'middle'], ['piezas grandes', 'big pieces'], ['hacer líneas', 'making lines'], ['robar', 'stealing'],
    ['dejar huecos', 'leaving holes'], ['capturar', 'capturing'], ['romper hielo', 'breaking ice']];
  // moves seen for each level (1-10); accuracy caps it too: level <= 3 + 20 x accuracy
  const LV = [0, 30, 80, 150, 250, 400, 600, 900, 1300, 1800];
  // chips: bought once with coins, unlocked by level. The server's city_sim.py honours the same ids
  const CHIPS = [
    { id: 'first', pic: 'genes/grow', lvl: 2, cost: 300, n: ['Empieza con ventaja', 'Head start', 'Começa com vantagem'], d: ['Empieza cada duelo con 2 casillas puestas', 'Starts every duel with 2 squares already placed', 'Começa cada duelo com 2 casas já colocadas'] },
    { id: 'gold', pic: 'genes/gold', lvl: 3, cost: 400, n: ['Ve el oro', 'Sees gold'], d: ['Va antes a las casillas de oro', 'Goes for gold squares first'] },
    { id: 'guard', pic: 'city/shield', lvl: 4, cost: 500, n: ['Guardia', 'Guard'], d: ['Empieza con 2 casillas más cuando defiende', 'Starts with 2 more squares when it defends', 'Começa com 2 casas a mais quando defende'] },
    { id: 'fast', pic: 'genes/lines', lvl: 5, cost: 600, n: ['Una pieza más', 'One more piece', 'Uma peça a mais'], d: ['Tiene una pieza más para elegir', 'Has one more piece to choose from', 'Tem uma peça a mais para escolher'] },
    { id: 'wide', pic: 'robots/wise', lvl: 6, cost: 800, n: ['Piensa mejor', 'Thinks better', 'Pensa melhor'], d: ['Elige mejor dónde pone cada pieza', 'Picks a better place for each piece', 'Escolhe melhor onde colocar cada peça'] },
    { id: 'steal', pic: 'genes/steal', lvl: 7, cost: 900, n: ['Roba una casilla', 'Steals a square', 'Rouba uma casa'], d: ['Le quita una casilla al rival en cada duelo', 'Takes one square from the rival in every duel', 'Tira uma casa do rival em cada duelo'] },
  ];
  const CHIP = {};
  for (const c of CHIPS) CHIP[c.id] = c;

  // ---------------- save (M.sv.robot; 1.4.0's six weights grow to ten, the rest keep their meaning) ----------------
  const st = M.sv.robot;
  const num = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
  function fixW(w) {
    const o = [...DEF];
    if (Array.isArray(w)) for (let k = 0; k < NF && k < w.length; k++) o[k] = Math.max(-CLIP, Math.min(CLIP, num(w[k], DEF[k])));
    return o;
  }
  // per-rule corrections start at zero
  function fixD(d) {
    const o = new Array(NF).fill(0);
    if (Array.isArray(d)) for (let k = 0; k < NF && k < d.length; k++) o[k] = Math.max(-CLIP, Math.min(CLIP, num(d[k], 0)));
    return o;
  }
  st.w = fixW(st.w);
  if (!st.wg || typeof st.wg !== 'object') st.wg = {};
  for (const g of Object.keys(st.wg)) st.wg[g] = fixD(st.wg[g]);
  st.n = Math.max(0, Math.round(num(st.n, 0)));
  st.acc = Math.max(0, Math.min(1, num(st.acc, 0)));
  st.pace = Math.max(250, Math.min(1100, num(st.pace, 620)));
  if (!Array.isArray(st.hits)) st.hits = [];
  st.set = num(st.set, 13);                                  // moves the robot picks from when it guesses (for the chance line)
  if (!Array.isArray(st.demos)) st.demos = [];
  if (!Array.isArray(st.chips)) st.chips = [];
  st.chips = st.chips.filter((id) => CHIP[id]);
  st.auto = !!st.auto;
  st.share = false;   // 1.5.0: the switch is shown OFF and nothing is ever sent (no upload in this version)
  st.lvl = num(st.lvl, 1);
  if (!Array.isArray(st.net) || st.net.length !== 160 || !st.net.every((v) => Number.isFinite(v))) st.net = null;
  if (!st.nn || typeof st.nn !== 'object') st.nn = null;
  if (!st.elo || typeof st.elo !== 'object') st.elo = null;
  if (!Array.isArray(st.hist)) st.hist = [];   // [[day, accuracy %, moves seen]] one per day it learnt, the last 30

  // ---------------- features: what a placement looks like ----------------
  function cellsOf(G, p, i, j) {
    const c = [];
    for (const d of p.c) {
      const z = G.at(d[0] + i, d[1] + j);
      if (z >= 0) c.push(z);
      else if (!p.bomb) return null;
    }
    return c;
  }
  // a rival square whose squares on the block would all be who's after the move (and at least 2): the surround rule takes it
  function ringed(G, q, c, who) {
    const x = G.cells[q][0], y = G.cells[q][1];
    let m = 0;
    for (const d of NB) {
      const t = G.at(x + d[0], y + d[1]);
      if (t < 0) continue;
      if (!c.includes(t) && G.s[t] !== who) return false;
      m++;
    }
    return m > 1;
  }
  // an empty square with no empty neighbour left after the move
  function boxed(G, q, c) {
    const x = G.cells[q][0], y = G.cells[q][1];
    for (const d of NB) {
      const t = G.at(x + d[0], y + d[1]);
      if (t >= 0 && !G.s[t] && !c.includes(t)) return false;
    }
    return true;
  }
  // one neighbour q of the piece: edge, own, rival (maybe surrounded), or an empty square it boxes in
  function side(G, q, c, who, f) {
    if (q < 0) { f[2]++; return; }
    if (c.includes(q)) return;
    const v = G.s[q];
    if (v === who) f[0]++;
    else if (v) {
      f[1]++;
      if (has(G, 'surround') && ringed(G, q, c, who)) f[9]++;
    } else if (boxed(G, q, c)) f[8]++;
  }
  function around(G, c, who, f) {
    for (const z of c) {
      const x = G.cells[z][0], y = G.cells[z][1];
      for (const d of NB) side(G, G.at(x + d[0], y + d[1]), c, who, f);
    }
  }
  // a line (row y when horiz, else column y) after the move: empty squares, the ones the piece fills (ice stays empty
  // under a piece), the rival squares the line would bank to who, and its length (short edge lines never count)
  function line(G, horiz, y, c, who) {
    const r = { free: 0, fill: 0, took: 0, len: 0 }, ice = G.ice, m = horiz ? G.nx : G.ny;
    for (let x = 0; x < m; x++) {
      const t = horiz ? G.at(x, y) : G.at(y, x);
      if (t < 0) continue;
      r.len++;
      const v = G.s[t], inPiece = c.includes(t);
      if (!v) r.free++;
      if (inPiece && !v && !(ice && ice[t])) r.fill++;
      else if (v === 3 - who && !inPiece) r.took++;
    }
    return r;
  }
  // does this row / column count as a line? (duel.js G.rowOK / G.colOK, else the same rule: max(3, half the grid))
  function counts(G, horiz, y, len) {
    const ok = horiz ? G.rowOK : G.colOK;
    if (ok) return !!ok[y];
    return len >= Math.max(3, Math.ceil((horiz ? G.nx : G.ny) / 2));
  }
  // full lines (rows and columns) this move makes: they bank for who, the rival's squares too, and clear
  function lines(G, c, who, f) {
    for (const horiz of [true, false]) {
      const seen = [];
      for (const z of c) {
        const y = G.cells[z][horiz ? 1 : 0];
        if (seen.includes(y)) continue;
        seen.push(y);
        const r = line(G, horiz, y, c, who);
        if (r.free !== r.fill || !counts(G, horiz, y, r.len)) continue;
        f[6]++;
        f[9] += r.took;
      }
    }
  }
  // the rules on in this duel: the duel's own list, else today's rules (M.rules)
  function genes(G) {
    const on = G.on || (M.rules && M.rules.R && M.rules.R.on) || [];
    return on.filter((g) => typeof g === 'string');
  }
  const has = (G, id) => (G.has ? G.has(id) : genes(G).includes(id));
  function feat(G, p, i, j, who) {
    const f = new Array(NF).fill(0), c = cellsOf(G, p, i, j);
    if (!c || !c.length) return f;
    if (p.bomb) {   // a bomb only clears rival squares: worth what it steals
      for (const z of c) if (G.s[z] === 3 - who) { f[1]++; f[7]++; }
      return f;
    }
    for (const z of c) {
      const x = G.cells[z][0], y = G.cells[z][1];
      if (G.s[z]) f[7]++;
      if (G.gold[z]) f[3]++;
      if (G.ice && G.ice[z]) f[10]++;
      const u = (x + 0.5) / G.nx - 0.5, v = (y + 0.5) / G.ny - 0.5;
      f[4] += 1 - Math.sqrt(u * u + v * v) * 1.4;
    }
    around(G, c, who, f);
    lines(G, c, who, f);
    const k = c.length;
    f[0] /= k; f[1] /= k; f[2] /= k; f[4] /= k; f[5] = k / 5;
    return f;
  }

  // ---------------- policy ----------------
  function dot(f, w) {
    let s = 0;
    for (let k = 0; k < f.length && k < w.length; k++) s += f[k] * w[k];
    return s;
  }
  // the weights a robot plays with today: its own + what it learnt under each rule that is on + the gold chip
  function eff(r, genes) {
    const w = fixW(r.w), wg = r.wg || {};
    for (const g of genes || []) if (Array.isArray(wg[g])) for (let k = 0; k < NF; k++) w[k] += num(wg[g][k], 0);
    if ((r.chips || []).includes('gold')) w[3] += 1.5;
    return w;
  }
  // 1.8.0: how good a robot is = in how many of its moves it thinks (city_sim.py has the same table by level): what the move
  // wins, less what it leaves for the answer. In the others it picks by its own style among a few places at random
  const TACT = [0.10, 0.18, 0.26, 0.34, 0.42, 0.50, 0.58, 0.66, 0.74, 0.82];
  const CHIP_TACT = 0.02, WIDE_TACT = 0.1, FIRST_TACT = 0.08, EDGE_TACT = 1.5;   // more of it: each chip, two of them, the fixed defenders
  // the defender's in the night war: its seat (the attacker has the last word), each point of its floors' def, the «guard»
  // chip. The squares of a head start alone win nothing (whoever completes their line has them), so «first» thinks more too
  const SEAT_TACT = 0.06, DEF_TACT = 0.05, GUARD_TACT = 0.06;
  const GREY_BOT = { lvl: 3, edge: 0.65, second: 1 };   // the machine on a free block (city_world.py GREY; what they mean: smDefTact, smSecond)
  // r: omitted = my robot; an opp object or a snapshot {lvl, chips} otherwise. -> 0-1
  function tact(r) {
    r = r || { lvl: lvl(), chips: st.chips };
    const l = Math.max(1, Math.min(10, Math.trunc(Number(r.lvl) || 1))), chips = r.chips || [], t = TACT[l - 1] + CHIP_TACT * chips.length;
    return Math.min(1, t + (chips.includes('wide') ? WIDE_TACT : 0) + (chips.includes('first') ? FIRST_TACT : 0));
  }
  // w: omitted = your robot; an array = plain weights; an object = another player's robot {w, wg, chips} (opp)
  function policy(w) {
    if (!w) return { w: st.w, wg: st.wg, chips: st.chips, net: st.net };
    if (Array.isArray(w)) return { w };
    return w;
  }
  function pick(G, options, w) {
    let b = null, v = -1e9;
    for (const q of options) {
      if (!q.f) q.f = feat(G, q.p, q.i, q.j, q.who || 1);
      const s = dot(q.f, w);
      if (s > v) { v = s; b = q; }
    }
    return b;
  }
  // the style of a robot: the move it likes best of the ones the caller gives it (the duel: 3 at random)
  function choose(G, options, w) {
    if (!options || !options.length) return null;
    const r = policy(w), q = netQ(r.net);
    if (q) return pickNet(G, options, q);
    return pick(G, options, r.w && r.w.length < NF && !r.wg ? r.w : eff(r, genes(G)));
  }
  // the same with the network: the moment (rounds left, lead, free board) is read once for all the moves
  function pickNet(G, options, q) {
    const ctx = ctxOf(G, options[0].who || 1);
    let b = null, v = -Infinity;
    for (const o of options) {
      if (!o.f) o.f = feat(G, o.p, o.i, o.j, o.who || 1);
      const s = netScore(q, xqOf(o.f, ctx));
      if (s > v) { v = s; b = o; }
    }
    return b;
  }

  // ---------------- the neural policy: a small network trained on this phone from the player's own moves ----------------
  // 16 inputs = the 11 features + 5 about the moment (time left, the lead, free board, lines on, steal on), 8 hidden units:
  //   score = a.x + sum_j v_j * ss(W_j.x + b_j),  ss(u) = u / (1 + |u|)
  // Inference runs in whole numbers (inputs x64, weights x256), so the phone and city_sim.py give the very same score.
  // Training (floats, Adam, softmax over each set of moves) runs in small slices when no duel is on; the network only
  // replaces the plain weights when it guesses better on moves it never trained on (one set in five is held out).
  const NI = 16, NH = 8, NP = NI + NH * NI + 2 * NH, SETS = 240, SET_OPT = 11, NET_KEY = 'tz_robot_sets';
  const OB = NI, OBB = NI + NH * NI, OV = OBB + NH;   // offsets in the flat parameter list: a | W (row per unit) | b | v
  const q64 = (v) => Math.floor(v * 64 + 0.5);
  function ctxOf(G, who) {
    const t = typeof G.time === 'number' ? Math.max(0, Math.min(1, G.time / 60)) : 1;
    const mine = who === 2 ? G.b : G.a, rv = who === 2 ? G.a : G.b;
    const lead = typeof mine === 'number' && typeof rv === 'number' ? Math.max(-2, Math.min(2, (mine - rv) / 20)) : 0;
    const free = G.n && typeof G.e === 'number' ? G.e / G.n : 0.5;
    return [t, lead, free, has(G, 'lines') ? 1 : 0, has(G, 'steal') ? 1 : 0];
  }
  const NETQ = new WeakMap();
  // -> the network in whole numbers {a, W, b, v} (cached per parameter list), or null when the list is not a network
  function netQ(P) {
    if (!Array.isArray(P) || P.length !== NP) return null;
    let q = NETQ.get(P);
    if (q) return q;
    const r = (k, s) => Math.floor(Math.max(-8, Math.min(8, Number(P[k]) || 0)) * s + 0.5);
    q = { a: [], W: [], b: [], v: [] };
    for (let i = 0; i < NI; i++) q.a.push(r(i, 256));
    for (let k = 0; k < NH * NI; k++) q.W.push(r(OB + k, 256));
    for (let j = 0; j < NH; j++) { q.b.push(r(OBB + j, 16384)); q.v.push(r(OV + j, 256)); }
    NETQ.set(P, q);
    return q;
  }
  // the score of one move: xq = the 16 inputs x64 (whole numbers); exact integer sums, one division per unit
  function netScore(q, xq) {
    let s = 0;
    for (let i = 0; i < NI; i++) s += q.a[i] * xq[i];
    s *= 4;
    for (let j = 0; j < NH; j++) {
      let u = 0;
      for (let i = 0; i < NI; i++) u += q.W[j * NI + i] * xq[i];
      u += q.b[j];
      s += q.v[j] * Math.floor((u / (16384 + Math.abs(u))) * 256 + 0.5);
    }
    return s;
  }
  const xqOf = (f, ctx) => [...f, ...ctx].map(q64);

  // the training sets, on this phone only: [chosen, options, genes bitmask, id, ...16 inputs x64 per option]
  const GBIT = ['steal', 'surround', 'gold', 'bomb', 'grow', 'lines', 'ice', 'wind', 'mirror', 'golden', 'fog', 'double'];
  const NS = { sets: null, id: 0, fresh: 0, busy: false, duel: false };
  function setsLoad() {
    if (NS.sets) return NS.sets;
    NS.sets = [];
    try {
      const o = JSON.parse(localStorage.getItem(NET_KEY) || 'null');
      if (o && Array.isArray(o.s)) NS.sets = o.s.filter((x) => Array.isArray(x) && x.length === 4 + x[1] * NI);
      NS.id = Math.max(0, ...NS.sets.map((x) => x[3] + 1));
    } catch (e) {   // an unreadable store starts the training sets again (they live only on this phone)
      NS.sets = [];
      if (M.report) M.report('robot.sets', e);
    }
    return NS.sets;
  }
  let setsT = 0;
  function setsSave() {
    clearTimeout(setsT);
    setsT = setTimeout(() => {
      try { localStorage.setItem(NET_KEY, JSON.stringify({ v: 1, s: NS.sets })); } catch (e) { NS.sets.splice(0, NS.sets.length >> 1); }
    }, 1500);
  }
  // one labelled set: the inputs of every move shown and the one the player chose
  function setAdd(xs, chosen, on) {
    const sets = setsLoad();
    let g = 0;
    GBIT.forEach((id, k) => { if (on.includes(id)) g |= 1 << k; });
    const row = [chosen, xs.length, g, NS.id++];
    for (const x of xs) row.push(...x);
    sets.push(row);
    if (sets.length > SETS) sets.splice(0, sets.length - SETS);
    NS.fresh++;
    setsSave();
    if (NS.fresh >= 15) trainSoon();
  }
  // «Borrar jugadas guardadas»: these too, and a save still on its way. What it has learned from them stays in its numbers
  function setsClear() {
    clearTimeout(setsT);
    NS.sets = []; NS.fresh = 0;
    try { localStorage.removeItem(NET_KEY); } catch (e) { M.report('robot.sets', e); }
  }
  function setX(row, q) { return row.slice(4 + q * NI, 4 + (q + 1) * NI); }
  const setOn = (row) => GBIT.filter((id, k) => row[2] & (1 << k));
  // strict: the chosen move must score above every other one (a tie is a miss)
  function hitBy(row, score) {
    const s0 = score(setX(row, row[0]), row);
    for (let q = 0; q < row[1]; q++) if (q !== row[0] && score(setX(row, q), row) >= s0) return 0;
    return 1;
  }
  const held = (row) => row[3] % 5 === 0;
  function linScore(xq, row) { return dot(xq.slice(0, NF).map((v) => v / 64), eff({ w: st.w, wg: st.wg }, setOn(row))); }

  // float network for training
  function netInit(seed) {
    const r = dice(seed), P = new Array(NP).fill(0), w = eff({ w: st.w, wg: {} }, []);
    for (let i = 0; i < NF; i++) P[i] = w[i];
    for (let k = 0; k < NH * NI; k++) P[OB + k] = (r() - 0.5) * 0.6;
    for (let j = 0; j < NH; j++) P[OV + j] = (r() - 0.5) * 0.2;
    return P;
  }
  // forward one move: -> score, keeping the units' sums in z (for the gradient)
  function netF(P, x, z) {
    let s = 0;
    for (let i = 0; i < NI; i++) s += P[i] * x[i];
    for (let j = 0; j < NH; j++) {
      let u = P[OBB + j];
      for (let i = 0; i < NI; i++) u += P[OB + j * NI + i] * x[i];
      z[j] = u;
      s += P[OV + j] * (u / (1 + Math.abs(u)));
    }
    return s;
  }
  function netB(P, x, z, ds, g) {
    for (let i = 0; i < NI; i++) g[i] += ds * x[i];
    for (let j = 0; j < NH; j++) {
      const u = z[j], d = 1 + Math.abs(u), dz = ds * P[OV + j] / (d * d);
      g[OV + j] += ds * (u / d);
      g[OBB + j] += dz;
      for (let i = 0; i < NI; i++) g[OB + j * NI + i] += dz * x[i];
    }
  }
  // softmax over one set: gradient of -log p(chosen) added into g
  function setGrad(P, row, g) {
    const n = row[1], xs = [], zs = [], s = [];
    let mx = -1e9;
    for (let q = 0; q < n; q++) {
      xs.push(setX(row, q).map((v) => v / 64));
      zs.push(new Array(NH));
      s.push(netF(P, xs[q], zs[q]));
      mx = Math.max(mx, s[q]);
    }
    let zz = 0;
    for (let q = 0; q < n; q++) { s[q] = Math.exp(s[q] - mx); zz += s[q]; }
    for (let q = 0; q < n; q++) netB(P, xs[q], zs[q], s[q] / zz - (q === row[0] ? 1 : 0), g);
  }
  const TR = { P: null, m: null, v: null, t: 0, ep: 0, order: null, at: 0 };
  function adam(g, nb) {
    TR.t++;
    const lr = 0.01, b1 = 0.9, b2 = 0.999, c1 = 1 - Math.pow(b1, TR.t), c2 = 1 - Math.pow(b2, TR.t);
    for (let k = 0; k < NP; k++) {
      const gk = g[k] / nb + (k >= OB && k < OBB ? 1e-3 * TR.P[k] : 0);
      TR.m[k] = b1 * TR.m[k] + (1 - b1) * gk;
      TR.v[k] = b2 * TR.v[k] + (1 - b2) * gk * gk;
      TR.P[k] = Math.max(-8, Math.min(8, TR.P[k] - lr * (TR.m[k] / c1) / (Math.sqrt(TR.v[k] / c2) + 1e-8)));
    }
  }
  const EPOCHS = 40, BATCH = 16, SLICE_MS = 6;
  function trainStart(train) {
    TR.P = Array.isArray(st.net) && st.net.length === NP ? st.net.map(Number) : netInit('net' + st.n);
    TR.m = new Array(NP).fill(0);
    TR.v = new Array(NP).fill(0);
    TR.t = 0;
    TR.ep = 0;
    TR.at = 0;
    TR.order = train.map((x, k) => k);
  }
  // one slice of training (a few minibatches); -> true when all epochs are done
  function trainSlice(train) {
    const t0 = performance.now(), g = new Array(NP);
    while (performance.now() - t0 < SLICE_MS) {
      if (TR.at >= TR.order.length) {
        TR.ep++;
        TR.at = 0;
        if (TR.ep >= EPOCHS) return true;
      }
      g.fill(0);
      const end = Math.min(TR.order.length, TR.at + BATCH);
      for (let k = TR.at; k < end; k++) setGrad(TR.P, train[TR.order[k]], g);
      adam(g, end - TR.at);
      TR.at = end;
    }
    return false;
  }
  // the network goes in only when it guesses held-out moves better than the plain weights (by 3 points at least)
  function trainEnd(val) {
    const P = TR.P.map((v) => Math.round(v * 1000) / 1000), q = netQ(P);
    let hn = 0, hl = 0;
    for (const row of val) { hn += hitBy(row, (x) => netScore(q, x)); hl += hitBy(row, linScore); }
    const n = val.length, net = hn / n, lin = hl / n;
    st.nn = { net: Math.round(net * 1000) / 1000, lin: Math.round(lin * 1000) / 1000, n, sets: setsLoad().length, at: Math.round(Date.now() / 1000) };
    st.net = net >= lin + 0.03 ? P : null;
    st.nn.on = !!st.net;
    M.emit('robot:net', st.nn);
    M.saveSoon();
  }
  function trainRun() {
    const sets = setsLoad(), train = sets.filter((r) => !held(r)), val = sets.filter(held);
    if (NS.busy || train.length < 40 || val.length < 10) return;
    NS.busy = true;
    NS.fresh = 0;
    trainStart(train);
    const step = () => {
      if (NS.duel) { setTimeout(step, 1000); return; }
      if (!trainSlice(train)) { setTimeout(step, 30); return; }
      NS.busy = false;
      trainEnd(val);
    };
    setTimeout(step, 30);
  }
  function trainSoon() { if (!NS.busy) setTimeout(trainRun, 2000); }
  M.on('boot', () => { if (setsLoad().length >= 50 && (!st.nn || NS.fresh)) setTimeout(trainSoon, 8000); });   // after an update / a restart
  M.on('duel:start', () => { NS.duel = true; });
  M.on('duel:end', () => { NS.duel = false; });
  M.on('duel:done', () => { NS.duel = false; });

  // ---------------- learning: guess first, then learn (the accuracy is measured before each correction) ----------------
  function nudge(w, a, b, rate) {
    for (let k = 0; k < NF; k++) w[k] = Math.max(-CLIP, Math.min(CLIP, w[k] + rate * (a[k] - b[k])));
  }
  // what the robot expected you to do, on average: each move weighted by how likely it thought it was (softmax).
  // Learning toward «your move minus the expected one» on every placement beat the old fix-on-miss rule on scripted
  // noisy players: 37.6 % vs 30.0 % guessed after 300 moves (sets of up to 13), 59.2 % vs 56.4 % for steady players.
  function expected(fs, w) {
    const e = fs.map((f) => Math.exp(Math.min(30, dot(f, w))));
    let z = 0;
    for (const v of e) z += v;
    const m = new Array(NF).fill(0);
    fs.forEach((f, q) => { for (let k = 0; k < NF; k++) m[k] += (e[q] / z) * f[k]; });
    return m;
  }
  function accNow() {
    if (st.hits.length < 10) return st.acc;
    let s = 0;
    for (const h of st.hits) s += h;
    return s / st.hits.length;
  }
  function remember(p, i, j, path, G, hit) {
    // one demonstration, kept on this phone only: shape, target, rules on, guessed or not, hand path [ms, x, y]
    st.demos.push({ c: p.c, to: [i, j], on: genes(G).slice(0, 4), hit, at: Math.round(Date.now() / 1000),
      path: (path || []).filter((q, k) => k % 3 === 0).slice(0, 40) });
    if (st.demos.length > DEMOS) st.demos.splice(0, st.demos.length - DEMOS);
  }
  // did the robot's active policy (the network when it is on, else the weights) pick the player's move? A tie is a miss:
  // the number on the page is never flattered
  function guessed(G, mine, alt, w, ctx) {
    const q = netQ(st.net);
    for (const o of alt) if (!o.f) o.f = feat(G, o.p, o.i, o.j, 1);
    if (!q) return dot(mine, w) > dot(pick(G, alt, w).f, w) ? 1 : 0;
    const s0 = netScore(q, xqOf(mine, ctx));
    return alt.every((o) => netScore(q, xqOf(o.f, ctx)) < s0) ? 1 : 0;
  }
  function learn(G, hand, p, i, j, path) {
    const all = (G.options ? G.options(hand, 1, 13) : M.duel.options(hand, 1, 13)) || [];
    const alt = all.filter((q) => !(q.p === p && q.i === i && q.j === j)).slice(0, 12);
    if (typeof G.gap === 'number' && G.gap > 0) gap(G.gap);
    if (!alt.length) return;
    const on = genes(G), w = eff({ w: st.w, wg: st.wg }, on), ctx = ctxOf(G, 1);
    const mine = feat(G, p, i, j, 1), hit = guessed(G, mine, alt, w, ctx);
    st.hits.push(hit);
    duel.moves++;
    duel.hits += hit;
    if (st.hits.length > HITS) st.hits.splice(0, st.hits.length - HITS);
    st.acc = accNow();
    st.set += (alt.length + 1 - st.set) * 0.05;
    st.n++;
    const ex = expected([mine, ...alt.map((q) => q.f)], w);
    nudge(st.w, mine, ex, 0.15);
    for (const g of on) {
      if (!Array.isArray(st.wg[g])) st.wg[g] = fixD(null);
      nudge(st.wg[g], mine, ex, 0.075);
    }
    remember(p, i, j, path, G, hit);
    setAdd([mine, ...alt.slice(0, SET_OPT - 1).map((q) => q.f)].map((f) => xqOf(f, ctx)), 0, on);
    histNote();
    levelCheck();
    M.saveSoon();
  }
  // the player's own pace, ms per square (the duel measures it between two of the player's pieces: G.gap or tempo()). It only
  // describes how he plays (two of the traits): no robot is quicker for it
  let gapAt = 0;
  function gap(ms) {
    gapAt = Date.now();
    if (ms > 0 && ms < 4000) st.pace += (Math.max(250, Math.min(1100, ms)) - st.pace) * 0.08;
  }
  function tempo(ms) { if (Date.now() - gapAt > 50) gap(ms); }

  // ---------------- level, traits, snapshot ----------------
  function lvl() {
    let byN = 0;
    for (const t of LV) if (st.n >= t) byN++;
    return st.n < READY ? 1 : Math.max(1, Math.min(byN, 3 + Math.floor(accNow() * 20)));
  }
  // the accuracy line of the robot page: today's point moves with every move, a new day adds one
  function histNote() {
    const day = Math.floor(Date.now() / 864e5), last = st.hist[st.hist.length - 1], v = Math.round(accNow() * 100);
    if (last && last[0] === day) { last[1] = v; last[2] = st.n; return; }
    st.hist.push([day, v, st.n]);
    if (st.hist.length > 30) st.hist.splice(0, st.hist.length - 30);
  }
  function levelCheck() {
    const l = lvl();
    if (l > st.lvl) {
      M.toast(T('Tu robot sube a nivel ' + l, 'Your robot is now level ' + l), 2600);
      M.emit('robot:level', { lvl: l });
      if (M.sfx) M.sfx('win');
      const c = CHIPS.find((x) => x.lvl === l);
      if (c) setTimeout(() => M.toast(T('Nueva mejora para tu robot: ', 'New upgrade for your robot: ', 'Nova melhoria para seu robô: ') + T(c.n[0], c.n[1], c.n[2]), 2600), 2700);
    }
    st.lvl = l;
  }
  // what the next level asks for: moves, or a better guess rate
  function nextLv() {
    const l = lvl();
    if (l >= 10) return null;
    const needN = LV[l], needAcc = (l + 1 - 3) / 20;
    if (st.n < needN) return { k: 'n', left: needN - st.n, u: (st.n - LV[l - 1]) / (needN - LV[l - 1]) };
    return { k: 'acc', left: Math.ceil(needAcc * 100), u: Math.min(1, accNow() / needAcc) };
  }
  const ready = () => st.n >= READY;
  // three plain traits from how far its weights moved from where every robot starts
  // face = the art of its strongest trait (mundo/art/robots/<face>.webp); 'boss' is the landmark guardians' (S4)
  const TRAITS = [
    { n: ['ataca', 'attacks'], face: 'fierce', f: (w) => w[1] - DEF[1] + w[7] - DEF[7] + w[9] - DEF[9] },
    { n: ['defiende', 'defends'], face: 'shield', f: (w) => w[0] - DEF[0] - (w[8] - DEF[8]) },
    { n: ['va al oro', 'goes for gold'], face: 'gold', f: (w) => w[3] - DEF[3] },
    { n: ['hace líneas', 'makes lines'], face: 'wise', f: (w) => w[6] - DEF[6] },
    { n: ['al centro', 'takes the middle'], face: 'calm', f: (w) => w[4] - DEF[4] },
    { n: ['por los bordes', 'hugs the edges'], face: 'sneaky', f: (w) => w[2] - DEF[2] },
    { n: ['piezas grandes', 'big pieces'], face: 'fierce', f: (w) => w[5] - DEF[5] },
    { n: ['decidido', 'decisive'], face: 'fast', f: (w, pace) => (620 - pace) / 300 },
    { n: ['con calma', 'unhurried'], face: 'calm', f: (w, pace) => (pace - 620) / 300 },
  ];
  const FACES = ['calm', 'fierce', 'gold', 'shield', 'sneaky', 'fast', 'wise', 'boss'];
  // a robot that has not seen 30 moves is still learning (another player's snapshot without n counts as grown)
  const young = (r) => typeof r.n === 'number' && r.n < READY;
  function ranked(r) {
    const w = fixW(r.w), pace = num(r.pace, 620);
    return TRAITS.map((t) => ({ t, v: t.f(w, pace) })).sort((a, b) => b.v - a.v);
  }
  function traits(r) {
    r = r || st;
    if (young(r)) return [T('aprendiendo', 'learning')];
    return ranked(r).slice(0, 3).map((x) => T(x.t.n[0], x.t.n[1]));
  }
  // -> 'art/robots/<id>.webp' (relative to mundo/index.html) for my robot (no argument) or any snapshot {w, pace, n?}
  function face(r) {
    const pick = !r && M.meta && M.meta.face ? M.meta.face() : null;   // the face bought in S3's shop, for my own robot
    if (pick && FACES.includes(pick)) return 'art/robots/' + pick + '.webp';
    r = r || st;
    let id = 'calm';
    if (r.boss) id = 'boss';
    else if (FACES.includes(r.face) && !Array.isArray(r.w)) id = r.face;   // a map entry that only carries its face (S2)
    else if (!young(r)) id = ranked(r)[0].t.face;
    return 'art/robots/' + id + '.webp';
  }
  // preload the eight faces once the city opens (never blocks a frame)
  const faceImg = {};
  function preloadFaces() {
    for (const id of FACES) if (!faceImg[id]) { faceImg[id] = new Image(); faceImg[id].src = 'art/robots/' + id + '.webp'; }
  }
  function me() {
    const wg = {};
    for (const g of Object.keys(st.wg)) wg[g] = st.wg[g].map((v) => Math.round(v * 1000) / 1000);
    return { w: st.w.map((v) => Math.round(v * 1000) / 1000), wg, pace: Math.round(st.pace), acc: Math.round(accNow() * 1000) / 1000,
      n: st.n, lvl: lvl(), chips: [...st.chips], net: st.net ? [...st.net] : null };
  }
  // ---------------- chips ----------------
  const owns = (id) => st.chips.includes(id);
  // a chip as a prize (S3's pass, chests): free, once; -> true when it is new
  function give(id) {
    if (!CHIP[id] || st.chips.includes(id)) return false;
    st.chips.push(id);
    M.saveSoon();
    M.emit('robot:chip', { id, free: true });
    M.toast(T('Nueva mejora para tu robot: ', 'New upgrade for your robot: ', 'Nova melhoria para seu robô: ') + T(CHIP[id].n[0], CHIP[id].n[1], CHIP[id].n[2]), 2600);
    return true;
  }
  function buy(id) {
    const c = CHIP[id];
    if (!c || owns(id) || lvl() < c.lvl) return false;
    if (!M.spend(c.cost, 'robot:' + id)) { M.toast(T('Te faltan monedas', 'Not enough coins')); return false; }
    st.chips.push(id);
    M.saveSoon();
    M.emit('robot:chip', { id });
    M.toast(T('Mejora comprada: ', 'Upgrade bought: ', 'Melhoria comprada: ') + T(c.n[0], c.n[1], c.n[2]), 2400);
    if (M.sfx) M.sfx('win');
    return true;
  }

  // ---------------- the robot page ----------------
  // an upgrade as a card: its picture, its name, and its price, its level's lock or a tick. A tap tells what it does (one line and,
  // when it can be bought, the button)
  const TICK = '<svg class="ro-tick" viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 12.8l5 5L19.5 7.2"/></svg>';
  const picOf = (c) => '<img src="art/' + c.pic + '.webp" alt="" draggable="false">';
  const nameOf = (c) => T(c.n[0], c.n[1], c.n[2]);
  const can = (c) => !owns(c.id) && lvl() >= c.lvl;
  function chipHtml(c) {
    const own = owns(c.id), locked = !own && lvl() < c.lvl;
    let tail = '<b class="ro-coin">' + c.cost + M.eurHtml(c.cost) + '</b>';
    if (own) tail = '<b class="ro-ok">' + TICK + '</b>';
    else if (locked) tail = '<b class="ro-lock"><img src="art/duel/lock.webp" alt="">' + T('Nivel ', 'Level ', 'Nível ') + c.lvl + '</b>';
    return '<button type="button" class="ro-chip' + (own ? ' ro-own' : '') + (locked ? ' ro-locked' : '') + '" data-chip="' + c.id + '">' + picOf(c) + '<span>' + nameOf(c) + '</span>' + tail + '</button>';
  }
  function oneHtml(c) {
    return '<p><b>' + nameOf(c) + '</b>' + T(c.d[0], c.d[1], c.d[2]) + '</p>' + (can(c) ? '<button type="button" class="ro-buy" data-buy="' + c.id + '">' + T('Comprar', 'Buy') + '<b class="ro-coin">' + c.cost + M.eurHtml(c.cost) + '</b></button>' : '');
  }
  const pieces = (n) => (n === 1 ? ['1 pieza', '1 more piece', '1 peça'] : [n + ' piezas', n + ' more pieces', n + ' peças']);
  // how far the next level is, in one line, and how full its bar
  function needOf(l, nx) {
    if (!ready()) return [T('Pon ' + pieces(READY - st.n)[0] + ' más para que aprenda a jugar', 'Place ' + pieces(READY - st.n)[1] + ' so it learns to play', 'Coloque mais ' + pieces(READY - st.n)[2] + ' para ele aprender a jogar'), st.n / READY];
    if (!nx) return [T('Nivel máximo', 'Top level'), 1];
    if (nx.k === 'n') return [T('Pon ' + pieces(nx.left)[0] + ' más para que suba al nivel ' + (l + 1), 'Place ' + pieces(nx.left)[1] + ' to take it to level ' + (l + 1), 'Coloque mais ' + pieces(nx.left)[2] + ' para ele subir ao nível ' + (l + 1)), nx.u];
    return [T('Juega más duelos para que suba al nivel ' + (l + 1), 'Play more duels to take it to level ' + (l + 1), 'Jogue mais duelos para ele subir ao nível ' + (l + 1)), nx.u];
  }
  // what the next level brings: the upgrade it unlocks, playing beside you from level 3, else a better game
  function giftOf(l) {
    const c = CHIPS.find((x) => x.lvl === l), a = [];
    if (c && !owns(c.id)) a.push([picOf(c), nameOf(c)]);
    if (l === 3) a.push(['<img src="' + face() + '" alt="">', T('Juega a tu lado contra otros robots', 'Plays beside you against other robots', 'Joga ao seu lado contra outros robôs')]);
    if (!a.length) a.push(['<img src="art/robots/wise.webp" alt="">', T('Juega un poco mejor', 'Plays a little better', 'Joga um pouco melhor')]);
    return '<div class="ro-gift"><b>' + T('Nivel ', 'Level ', 'Nível ') + l + '</b>' + a.map((x) => '<span>' + x[0] + x[1] + '</span>').join('') + '</div>';
  }
  // the title stays at the top while the page scrolls: nothing passes under the close
  const topHtml = (t, cls) => '<div class="ro-title' + (cls || '') + '"><h2 class="du-won"><span>' + t + '</span></h2></div>';
  function headHtml() {
    const l = lvl(), need = needOf(l, nextLv());
    return topHtml(T('Tu robot', 'Your robot'), ' ro-gold') + '<div class="ro-stage"><img class="ro-big" src="' + face() + '" alt="" draggable="false"></div>' +
      '<div class="ro-lvl"><b class="ro-lv" aria-label="' + T('Nivel ', 'Level ', 'Nível ') + l + '">' + l + '</b><div class="ro-meter"><u style="width:' + Math.round(Math.max(0, Math.min(1, need[1])) * 100) + '%"></u></div>' + (l < 10 ? '<b class="ro-lv ro-nx">' + (l + 1) + '</b>' : '') + '</div>' +
      '<p class="ro-need">' + need[0] + '</p>' + (l < 10 ? giftOf(l + 1) : '');
  }
  const first = () => CHIPS.find(can) || CHIPS.find((c) => !owns(c.id)) || CHIPS[0];
  let sel = '';   // the card that is open
  function pageHtml() {
    if (!CHIP[sel]) sel = first().id;
    return '<div class="ro">' + headHtml() +
      '<label class="ro-sw' + (ready() ? '' : ' ro-off') + '"><span>' + T('Mi robot juega los duelos por mí', 'My robot plays my duels for me', 'Meu robô joga os duelos por mim') + '</span><input type="checkbox" id="ro-auto"' + (st.auto ? ' checked' : '') + (ready() ? '' : ' disabled') + '></label>' +
      '<div class="ro-chips">' + CHIPS.map(chipHtml).join('') + '</div><div class="ro-one"></div>' + ladderHtml() +
      '<details class="ro-more"><summary>' + T('Tus jugadas guardadas', 'Your saved moves') + '</summary>' +
      '<p>' + T('Tu robot aprende de tus jugadas, y se quedan en este teléfono.', 'Your robot learns from your moves, and they stay on this phone.', 'Seu robô aprende com suas jogadas, e elas ficam neste telefone.') + '</p>' +
      '<button type="button" class="ro-del" id="ro-del">' + T('Borrar jugadas guardadas', 'Delete saved moves') + '</button></details>' +
      '<p class="ro-foot">' + T('Tu robot defiende tus manzanas cuando no estás', 'Your robot defends your blocks while you are away', 'Seu robô defende seus quarteirões quando você não está') + '</p></div>';
  }
  function delMoves(e) {
    e.stopPropagation();
    st.demos = [];
    setsClear();
    M.saveSoon();
    page();
    M.toast(T('Jugadas borradas. Tu robot conserva lo que ya ha aprendido.', 'Moves deleted. Your robot keeps what it has already learned.', 'Jogadas apagadas. Seu robô mantém o que já aprendeu.'), 3200);
  }
  // the open card: its line under the cards, with the button when it can be bought
  function pickChip(d, id) {
    const one = d.querySelector('.ro-one');
    sel = id;
    for (const el of d.querySelectorAll('[data-chip]')) el.classList.toggle('ro-sel', el.dataset.chip === id);
    if (!one || !CHIP[id]) return;
    one.innerHTML = oneHtml(CHIP[id]);   // eslint-disable-line no-unsanitized/property -- our own names and numbers
    one.style.setProperty('--at', String((CHIPS.indexOf(CHIP[id]) % 3 + 0.5) / 3 * 100) + '%');
    const b = one.querySelector('[data-buy]');
    if (b) b.addEventListener('click', (e) => { e.stopPropagation(); if (buy(id)) page(); });
  }
  function bind(d) {
    if (!d) return;
    for (const el of d.querySelectorAll('[data-chip]')) el.addEventListener('click', (e) => { e.stopPropagation(); if (M.sfx) M.sfx('tap'); pickChip(d, el.dataset.chip); });
    pickChip(d, sel);
    const au = d.querySelector('#ro-auto');
    if (au) au.addEventListener('change', () => { st.auto = au.checked && ready(); M.saveSoon(); });
    const del = d.querySelector('#ro-del');
    if (del) del.addEventListener('click', delMoves);
  }
  function page() {
    const watch = ready() && (M.play || []).length ? [T('Verlo jugar', 'Watch it play', 'Ver jogar'), 'w', spar] : null;
    const teach = (M.play || []).length ? [T('Enseñarle jugadas', 'Teach it moves', 'Ensinar jogadas'), 'w', gym] : null;
    const train = M.duel && M.duel.practice && (M.play || []).length ? [T('Entrenar', 'Train'), 'g', () => M.duel.practice()] : null;   // S4: a duel against it
    const bo = M.money && M.money.boostButton ? M.money.boostButton(() => page()) : null;   // S8: tonight's extra attacks
    const d = M.sheet(pageHtml(), [train, bo, teach, watch, [T('Vale', 'OK'), '']], { cls: 'ro-sheet ro-page' });
    bind(d);
    ladderFill(d);
  }

  // ---------------- the ladder: my robot's place among all robots (city_elo.py) and its last 5 night fights ----------------
  const ladderHtml = () => '<div class="ro-ladder"><p class="ro-rank"><b></b><span></span></p><ol class="ro-fights"></ol>' +
    '<details class="ro-more ro-top"><summary>' + T('Los mejores robots', 'The best robots') + '</summary><ol></ol></details></div>';
  function ladderRank(box, e) {
    const b = box.querySelector('.ro-rank b'), s = box.querySelector('.ro-rank span'), me = e && e.me;
    box.querySelector('.ro-rank').hidden = !me;
    b.textContent = me ? T('Puesto ', 'Place ', 'Posição ') + me.rank : '';
    s.textContent = me ? T(' de ' + me.of + ' robots', ' of ' + me.of + ' robots', ' de ' + me.of + ' robôs') : '';
    const ol = box.querySelector('.ro-top ol');
    ol.textContent = '';
    for (const r of (e && e.top) || []) {
      const li = document.createElement('li');
      li.textContent = r.rank + '. ' + (r.nick || T('Anónimo', 'Anonymous')) + ', ' + r.elo + T(' puntos', ' points', ' pontos');
      if (r.mine) li.className = 'ro-mine';
      ol.appendChild(li);
    }
    box.querySelector('.ro-top').hidden = !(e && e.top && e.top.length);
  }
  const FIGHT = { robot_won: ['ganó a ', 'beat ', 1], robot_lost: ['perdió contra ', 'lost to ', 0], defended: ['defendió de ', 'held off ', 1],
    lost: ['perdió una manzana contra ', 'lost a block to ', 0, 'perdeu um quarteirão para '] };
  const nightFights = () => (((M.sv.world || {}).inbox) || []).filter((e) => e.robot === 1 && FIGHT[e.kind]).slice(0, 5);
  // why a fight does not open: the server no longer has it (it answered so), or there was no answer
  function noFight(err) {
    M.toast(err && err.status >= 400 && err.status < 500 && err.status !== 429 ? T('Ya no se puede ver esta pelea', 'This fight can no longer be watched', 'Não dá mais para ver esta luta')
      : T('No se ha podido abrir la pelea. Comprueba que tienes conexión a internet.', 'The fight could not be opened. Check your internet connection.', 'Não foi possível abrir a luta. Verifique sua conexão com a internet.'), 2800);
  }
  function watchFight(e) {
    if (!M.call || !e.rp) return;
    M.call('GET', '/v1/city/replay', { id: e.rp }).then((r) => {
      if (!r || !Array.isArray(r.log)) { noFight({ status: 404 }); return; }
      const mine = { nick: T('Tu robot', 'Your robot'), color: M.world && M.world.color ? M.world.color() : RP_COL.a, face: face() };
      const them = { nick: e.nick || T('Robot gris', 'Grey robot', 'Robô cinza'), color: e.color }, att = e.kind === 'robot_won' || e.kind === 'robot_lost';
      replay({ cells: r.cells, log: r.log, gold: r.gold, title: e.name, a: att ? mine : them, b: att ? them : mine,
        score: att ? [e.me, e.rv] : [e.rv, e.me], back: page });
    }, noFight);
  }
  function fightRow(e) {
    const f = FIGHT[e.kind], li = document.createElement('li'), txt = document.createElement('span');
    li.className = f[2] ? 'ro-w' : 'ro-l';
    txt.textContent = T('Tu robot ' + f[0], 'Your robot ' + f[1], f[3] && 'Seu robô ' + f[3]) + (e.nick || T('un robot gris', 'a grey robot', 'um robô cinza')) + ' (' + e.me + '–' + e.rv + ')';
    li.appendChild(txt);
    if (e.rp) {
      const b = document.createElement('button');
      b.type = 'button';
      if (M.look && M.look.ICON) b.innerHTML = M.look.ICON.play;   // eslint-disable-line no-unsanitized/property -- our own icon markup
      else b.textContent = T('Ver', 'Watch');
      b.setAttribute('aria-label', T('Ver la pelea', 'Watch the fight', 'Ver a luta'));
      b.addEventListener('click', (ev) => { ev.stopPropagation(); watchFight(e); });
      li.appendChild(b);
    }
    return li;
  }
  function ladderFill(d) {
    const box = d && d.querySelector('.ro-ladder');
    if (!box) return;
    ladderRank(box, st.elo);
    const ol = box.querySelector('.ro-fights');
    for (const e of nightFights()) ol.appendChild(fightRow(e));
    if (!M.call) return;
    M.call('GET', '/v1/city/elo', {}).then((j) => {
      if (!j || typeof j !== 'object' || !('me' in j)) return;
      st.elo = { me: j.me, top: (j.top || []).slice(0, 10), at: Date.now() };
      M.saveSoon();
      if (box.isConnected) ladderRank(box, st.elo);
    }, () => null);
  }

  // ---------------- the duel without a screen: a step-by-step twin of gamekit-api/app/city_sim.py ----------------
  // Same dice (mulberry32 seeded by FNV-1a of String(seed)), same steps in the same order, so sim(cells, rule, a, b, seed)
  // returns the server's very fight for the same inputs: the phone can replay a night fight or forecast a defence.
  // Change one file, change the other (city-robot-151.test.js and test_city_sim_151.py hold them together). Rules: v180/TURNS.md.
  // TRIES: deals until a piece fits; TOP: moves weighed against the answer; STYLE: moves a style pick sees; PLACE / CLEAR:
  // the replay's own time, tenths of a second a piece and a cleared line take (a fight has no clock)
  const SM = { ROUNDS: 10, GOLDEN: 2, SIZES: 40, TRIES: 12, TOP: 5, STYLE: 3, PLACE: 10, CLEAR: 5, PAD: 7, HEAD_DEF: 1.3, HEAD_CHIP: 2, HEAD_MAX: 8, EDGE_HOLDS: 2 };
  const BOMB = [[0, 0], [1, 0], [0, 1], [1, 1]];
  function dice(seed) {
    let h = 2166136261;
    for (const ch of String(seed)) h = Math.imul(h ^ (ch.codePointAt(0) & 0xffff), 16777619) >>> 0;
    let a = h;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a) >>> 0;
      t = (((t + (Math.imul(t ^ (t >>> 7), 61 | t) >>> 0)) >>> 0) ^ t) >>> 0;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const int = (v, d) => Math.trunc(Number(v) || d);
  function smVec(r, on) {
    const src = Array.isArray(r.w) && r.w.length ? r.w : DEF, w = [];
    for (let k = 0; k < NF; k++) w.push(k < src.length ? Number(src[k]) : DEF[k]);
    const wg = r.wg && typeof r.wg === 'object' && !Array.isArray(r.wg) ? r.wg : {};
    for (const g of on) {
      const d = wg[g];
      if (Array.isArray(d)) for (let k = 0; k < d.length && k < NF; k++) w[k] += Number(d[k]);
    }
    if ((r.chips || []).includes('gold')) w[3] += 1.5;
    return w.map((v) => Math.max(-6, Math.min(6, v)));
  }
  function smSide(r, on, nhand) {
    const chips = r.chips || [];
    let hold = nhand + (r.edge ? SM.EDGE_HOLDS : 0);
    if (chips.includes('fast')) hold = Math.max(nhand, Math.min(4, nhand + 1));   // 4 at most, as duel.js
    return { who: 1, w: smVec(r, on), tact: tact(r), hand: new Array(hold).fill(null),
      dealt: 0, combo: 0, steal1: chips.includes('steal'), net: netQ(r.net) };
  }
  const smDef = (r) => Math.max(0, Math.min(6, Number(r.def) || 0));
  // in how many of its moves the defender b thinks. b.edge: the machine on a free block, a guardian: more often than
  // the attacker a (and it holds two pieces more)
  function smDefTact(b, a) {
    const t = b.edge ? tact(a) + EDGE_TACT * (1 - b.edge) : tact(b) + SEAT_TACT;
    return Math.min(1, t + DEF_TACT * smDef(b) + ((b.chips || []).includes('guard') ? GUARD_TACT : 0));
  }
  // b.second (only the machine on a free block): the chance that it places a second piece in a round. From level 6 on it
  // already thinks in every move, so this is its answer to the attacker's chips: by his level, for each point they are worth
  // (the thinking they add, and SECOND_FAST for the piece more of «fast»). city_sim.py second_chance
  const SECOND = [0, 0, 0, 0, 0, 0.11, 0.53, 0.78, 1.08, 1.4], SECOND_FAST = 0.08;
  function smSecond(b, a) {
    if (!b.second) return 0;
    const k = Math.max(1, Math.min(10, int(a.lvl, 1))) - 1;
    return Math.min(1, SECOND[k] * (tact(a) - TACT[k] + ((a.chips || []).includes('fast') ? SECOND_FAST : 0)));
  }
  // squares a robot has placed before the first round: the block's floors (def, 0-6) and the «guard» chip when it defends,
  // the «first» chip in either seat
  function smHeadStart(r, defends) {
    const chips = r.chips || [];
    let n = chips.includes('first') ? SM.HEAD_CHIP : 0;
    if (defends) n += Math.ceil(SM.HEAD_DEF * smDef(r)) + (chips.includes('guard') ? SM.HEAD_CHIP : 0);
    return Math.min(SM.HEAD_MAX, n);
  }
  function smGrid(b, cells) {
    let nx = 0, ny = 0;
    for (const c of cells) { nx = Math.max(nx, c[0] + 1); ny = Math.max(ny, c[1] + 1); }
    const st = nx + 2 * SM.PAD, grid = new Array(st * (ny + 2 * SM.PAD)).fill(-1);
    const cpos = cells.map((c) => (c[1] + SM.PAD) * st + c[0] + SM.PAD);
    cpos.forEach((p, z) => { grid[p] = z; });
    Object.assign(b, { nx, ny, stride: st, grid, cpos, s: new Array(b.n).fill(0), free: b.n, places: new Map() });
    b.nbin = cpos.map((p) => NB.map((d) => grid[p + d[1] * st + d[0]]).filter((q) => q >= 0));
    b.nedge = b.nbin.map((t) => 4 - t.length);
    b.mir = cells.map((c) => grid[(c[1] + SM.PAD) * st + nx - 1 - c[0] + SM.PAD]);
    b.cx = cells.map((c) => {
      const u = (c[0] + 0.5) / nx - 0.5, v = (c[1] + 0.5) / ny - 0.5;
      return 1 - Math.sqrt(u * u + v * v) * 1.4;
    });
  }
  function smLines(b, cells) {
    b.ry = cells.map((c) => c[1]);
    b.rx = cells.map((c) => c[0]);
    b.rows = [];
    b.cols = [];
    for (let y = 0; y < b.ny; y++) b.rows.push([]);
    for (let x = 0; x < b.nx; x++) b.cols.push([]);
    for (let z = 0; z < b.n; z++) { b.rows[b.ry[z]].push(z); b.cols[b.rx[z]].push(z); }
    b.rfree = b.rows.map((r) => r.length);
    b.cfree = b.cols.map((c) => c.length);
    b.rowok = b.rows.map((r) => r.length >= Math.max(3, Math.ceil(b.nx / 2)));
    b.colok = b.cols.map((c) => c.length >= Math.max(3, Math.ceil(b.ny / 2)));
    b.axes = [[b.ry, b.rfree, b.rowok, b.rows], [b.rx, b.cfree, b.colok, b.cols]];
    b.lines = [...b.rows.filter((r, y) => b.rowok[y]), ...b.cols.filter((c, x) => b.colok[x])];
  }
  function smFog(b) {
    const rnd = b.rnd, w = Math.max(2, Math.floor(b.nx / 3 + 0.5));
    const i = Math.floor(rnd() * Math.max(1, b.nx - w + 1)), j = Math.floor(rnd() * Math.max(1, b.ny - 1));
    b.cloud = [w, i, j, rnd() < 0.5 ? -1 : 1, 1, 0];   // w, i, j, dx, dy, moves made
    smCover(b);
  }
  function smGenes(b) {
    const n = b.n, rnd = b.rnd;
    b.gold = new Array(n).fill(0);
    if (b.on.includes('gold')) for (let t = 0; t < Math.max(3, Math.floor(n / 14)); t++) b.gold[Math.floor(rnd() * n)] = 1;
    b.ice = new Array(n).fill(0);
    if (b.on.includes('ice')) {
      for (let t = 0; t < Math.max(2, Math.floor(n / 9)); t++) {
        const z = Math.floor(rnd() * n);
        if (!b.gold[z]) b.ice[z] = 1;
      }
    }
    b.x2 = new Array(n).fill(0);
    b.fog = new Array(n).fill(0);
    b.wdir = b.on.includes('wind') ? NB[Math.floor(rnd() * 4)] : [0, 0];
    b.cloud = null;
    if (b.on.includes('fog')) smFog(b);
    b.mirrorNext = null;
  }
  function smBoard(cells, rule, rnd) {
    const on = (rule.on || []).filter((g) => typeof g === 'string'), pmin = Math.max(1, Math.min(6, int(rule.min, 2)));
    // at: the replay's time in tenths; late: the golden end; skip: turns side 2 loses; togo: pieces it still places in this turn
    const b = { rnd, on, cells, n: cells.length, at: 0, late: false, log: null, bank: [0, 0, 0], shown: [0, 0, 0], pmin,
      pmax: Math.max(pmin, Math.min(6, int(rule.max, 4))), nhand: Math.max(1, Math.min(5, int(rule.hand, 3))),
      skip: 0, togo: 0, second: 0, gust: false, left: SM.ROUNDS, sizes: [] };
    for (const g of ['steal', 'surround', 'bomb', 'grow', 'lines', 'golden', 'wind', 'mirror', 'double']) b['g_' + g] = on.includes(g);
    smGrid(b, cells);
    smLines(b, cells);
    smGenes(b);
    for (let k = 0; k < SM.SIZES; k++) b.sizes.push(b.pmin + Math.floor(rnd() * (b.pmax - b.pmin + 1)));   // the same for both sides
    return b;
  }
  function smSet(b, z, v) {
    const o = b.s[z];
    if (!o && v) { b.rfree[b.ry[z]]--; b.cfree[b.rx[z]]--; b.free--; }
    else if (o && !v) { b.rfree[b.ry[z]]++; b.cfree[b.rx[z]]++; b.free++; }
    b.s[z] = v;
    if (b.log && o !== v) b.log.push(b.at, z, v);
    if (b.g_golden) b.x2[z] = v && b.late ? 1 : 0;
  }
  // replay log: a side's banked points after every change, as [tenths, -1 (a) / -2 (b), total]
  function smBanked(b) {
    if (!b.log) return;
    for (const who of [1, 2]) {
      if (b.bank[who] === b.shown[who]) continue;
      b.shown[who] = b.bank[who];
      b.log.push(b.at, -who, b.bank[who]);
    }
  }
  const smVal = (b, z) => (b.gold[z] ? 3 : 1) * (b.x2[z] ? 2 : 1);
  const smFresh = (b, z) => (b.gold[z] ? 3 : 1) * (b.late ? 2 : 1);   // a square placed now
  function smCover(b) {
    const w = b.cloud[0], x = b.cloud[1], y = b.cloud[2];
    b.cells.forEach((c, z) => { b.fog[z] = x <= c[0] && c[0] < x + w && y <= c[1] && c[1] < y + 2 ? 1 : 0; });
  }
  // the cloud moves at the end of a round: sideways, and up or down every third move, bouncing at the edges
  function smDrift(b) {
    const c = b.cloud;
    c[5]++;
    if (c[1] + c[3] < 0 || c[1] + c[3] + c[0] > b.nx) c[3] = -c[3];
    c[1] = Math.max(0, Math.min(b.nx - c[0], c[1] + c[3]));
    if (c[5] % 3 === 0) {
      if (c[2] + c[4] < 0 || c[2] + c[4] + 2 > b.ny) c[4] = -c[4];
      c[2] = Math.max(0, Math.min(b.ny - 2, c[2] + c[4]));
    }
    smCover(b);
  }
  function smStart(b) {
    let k = Math.floor(b.rnd() * b.free);
    for (let z = 0; z < b.n; z++) {
      if (b.s[z]) continue;
      if (!k) return z;
      k--;
    }
    return 0;
  }
  // one more free square next to the piece (duplicates kept: a square next to two of it is twice as likely, as on the server)
  function smGrowPiece(b, p) {
    const f = [];
    for (const z of p) for (const q of b.nbin[z]) if (!b.s[q] && !p.includes(q)) f.push(q);
    if (!f.length) return false;
    p.push(f[Math.floor(b.rnd() * f.length)]);
    return true;
  }
  // the places of a shape on this block, in the order of its squares; a bomb may hang off, so it goes row by row
  function smPlaces(b, offs, bomb) {
    const key = bomb ? 'bomb' : offs.join(',');
    let got = b.places.get(key);
    if (got) return got;
    if (bomb) {
      got = [];
      for (let j = -1; j < b.ny; j++) for (let i = -1; i < b.nx; i++) got.push(offs.map((u) => b.grid[(j + SM.PAD) * b.stride + i + SM.PAD + u]).filter((z) => z >= 0));
      got = got.filter((c) => c.length);
    } else got = b.cpos.map((p) => offs.map((u) => b.grid[p - offs[0] + u])).filter((c) => c.every((z) => z >= 0));
    b.places.set(key, got);
    return got;
  }
  // a piece = [offsets in the grid, bomb]; its size is the k-th of the fight's sizes
  function smDeal(b, sd) {
    sd.dealt++;
    if (b.g_bomb && sd.dealt % 5 === 0) return [BOMB.map((d) => d[1] * b.stride + d[0]), true];
    if (!b.free) return null;
    const p = [smStart(b)], want = b.sizes[(sd.dealt - 1) % SM.SIZES];
    while (p.length < want && smGrowPiece(b, p));
    let bx = 1e9, by = 1e9;
    for (const z of p) { bx = Math.min(bx, b.cells[z][0]); by = Math.min(by, b.cells[z][1]); }
    return [p.map((z) => (b.cells[z][1] - by) * b.stride + b.cells[z][0] - bx), false];
  }
  function smFits(b, zs, who, steals) {
    for (const z of zs) {
      if (z < 0 || b.fog[z]) return null;
      const v = b.s[z];
      if (v && (v === who || !steals)) return null;
      if (v) steals--;
    }
    return zs;
  }
  // the on-block squares of a bomb (it may hang off), or null: fogged or no rival square under it
  function smBombOn(b, zs, who) {
    const c = zs.filter((t) => t >= 0);
    if (!c.length || c.some((t) => b.fog[t]) || !c.some((t) => b.s[t] === 3 - who)) return null;
    return c;
  }
  const smSteals = (b, sd) => (b.g_steal || sd.steal1 ? 1 : 0);
  // every legal move of a hand, slot by slot: [slot, squares, bomb]
  function smMoves(b, hand, who, steals) {
    const o = [];
    hand.forEach((p, hi) => {
      if (!p) return;
      for (const c of smPlaces(b, p[0], p[1])) if (p[1] ? smBombOn(b, c, who) : smFits(b, c, who, steals)) o.push([hi, c, p[1]]);
    });
    return o;
  }
  // a piece that goes nowhere is dealt again, up to 12 times; then a single square, or nothing
  function smRefill(b, sd) {
    const steals = smSteals(b, sd), goes = (p) => !!p && smMoves(b, [p], sd.who, steals).length > 0;
    for (let hi = 0; hi < sd.hand.length; hi++) {
      let p = sd.hand[hi];
      for (let t = 0; t < SM.TRIES && !goes(p); t++) p = smDeal(b, sd);
      if (!goes(p)) p = goes([[0], false]) ? [[0], false] : null;
      sd.hand[hi] = p;
    }
  }
  // ---- a thought move: what it wins now, less what it leaves for the answer ----
  // the lines a piece could complete now: [free squares, what completing it is worth, its squares]. 2 points and twice the
  // rival's squares in it (won and taken away); gene lines, the whole line once more
  function smLineGain(b, q, who) {
    const all = b.g_lines ? 1 : 0;
    let v = 2;
    for (const z of q) {
      const k = b.s[z] === 3 - who ? 2 + all : all;
      v += k * (b.s[z] ? smVal(b, z) : smFresh(b, z));
    }
    return v;
  }
  function smNear(b, who) {
    const o = [];
    for (const q of b.lines) {
      const f = q.filter((z) => !b.s[z]);
      if (f.length && f.length <= 6 && !f.some((z) => b.ice[z])) o.push([f, smLineGain(b, q, who), q]);
    }
    return o;
  }
  const smFills2 = (f, c) => f.length <= c.length && f.every((z) => c.includes(z));
  // how many points nearer (or further ahead) a move brings its side, at once
  function smSwing(b, c, bomb, near, who) {
    let v = 0;
    const taken = c.filter((z) => b.s[z] === 3 - who);
    for (const z of taken) v += smVal(b, z);
    if (bomb) return v;
    for (const z of c) if (b.s[z] || !b.ice[z]) v += smFresh(b, z);
    for (const [, g, q] of near.filter((x) => smFills2(x[0], c))) {
      v += g;
      for (const z of taken) v -= q.includes(z) ? 2 * smVal(b, z) : 0;   // the line's worth counted it as the rival's
    }
    return v;
  }
  // the move goes into b.s and b.x2 (copies: smAnswer), its full lines gone
  function smAfterMove(b, c, bomb, near, who) {
    for (const z of c) {
      if (bomb) { b.s[z] = b.s[z] === who ? who : 0; continue; }
      if (!b.s[z] && b.ice[z]) continue;
      b.s[z] = who;
      b.x2[z] = b.late ? 1 : 0;
    }
    if (bomb) return;
    for (const x of near.filter((l) => smFills2(l[0], c))) for (const z of x[2]) { b.s[z] = 0; b.x2[z] = 0; }
  }
  // the best swing the other side could make once this move is on the board, with the pieces it holds now
  function smAnswer(b, c, bomb, near, who, other) {
    const s = b.s, x2 = b.x2;
    b.s = [...s];
    b.x2 = [...x2];
    smAfterMove(b, c, bomb, near, who);
    const rv = 3 - who, back = smNear(b, rv);
    let v = 0;
    for (const q of smMoves(b, other.hand, rv, smSteals(b, other))) v = Math.max(v, smSwing(b, q[1], q[2], back, rv));
    b.s = s;
    b.x2 = x2;
    return v;
  }
  // the 5 moves that win most now, weighed against the best answer they leave: 5 x swing - 4 x answer (whole numbers for
  // swing - 0.8 x answer). Equal moves: the order from a random start
  function smThink(b, sd, other, o) {
    const who = sd.who, k = Math.floor(b.rnd() * o.length), near = smNear(b, who);
    const v = [...o.slice(k), ...o.slice(0, k)].map((q) => [q, smSwing(b, q[1], q[2], near, who)]);
    v.sort((x, y) => y[1] - x[1]);
    let best = null, bv = -Infinity;
    for (const [q, s] of v.slice(0, SM.TOP)) {
      const x = 5 * s - 4 * smAnswer(b, q[1], q[2], near, who, other);
      if (x > bv) { bv = x; best = q; }
    }
    return best;
  }
  function smRinged(b, q, c, who) {
    let m = 0;
    for (const t of b.nbin[q]) {
      if (!c.includes(t) && b.s[t] !== who) return false;
      m++;
    }
    return m > 1;
  }
  function smNext(b, q, c, who, r) {
    const v = b.s[q];
    if (v === who) r[0]++;
    else if (v) {
      r[1]++;
      if (b.g_surround && smRinged(b, q, c, who)) r[2]++;
    } else if (b.nbin[q].every((t) => b.s[t] || c.includes(t))) r[3]++;
  }
  function smAround(b, c, who) {
    const r = [0, 0, 0, 0];   // own, rival, surrounded, boxed in
    for (const z of c) for (const q of b.nbin[z]) if (!c.includes(q)) smNext(b, q, c, who, r);
    return r;
  }
  // free, ice-less squares of the move in line y (ice only cracks, so its line stays open)
  function smFills(b, c, idx, y) {
    let f = 0;
    for (const t of c) if (idx[t] === y && !b.s[t] && !b.ice[t]) f++;
    return f;
  }
  function smCloses(b, c, who) {
    const k = c.length, r = [0, 0];   // lines, rival squares they would bank for who
    for (const [idx, free, ok, lines] of b.axes) {
      const seen = [];
      for (const z of c) {
        const y = idx[z];
        if (free[y] > k || !ok[y] || seen.includes(y)) continue;
        seen.push(y);
        if (free[y] !== smFills(b, c, idx, y)) continue;
        r[0]++;
        r[1] += lines[y].filter((t) => b.s[t] === 3 - who && !c.includes(t)).length;
      }
    }
    return r;
  }
  const asc = (x, y) => x - y;
  function smSurround(b, who, placed) {
    for (let z = 0; z < b.n; z++) {
      if (b.s[z] === 3 - who && smRinged(b, z, [], who)) { smSet(b, z, who); placed.push(z); }
    }
  }
  // the counting rows / columns through zs that are full: [lines, their squares] (rows first, then columns, as city_sim)
  function smFullLine(b, y, axis, seen, marked) {
    const [, free, ok, lines] = b.axes[axis], key = axis * 1000 + y;
    if (seen.has(key)) return 0;
    seen.add(key);
    if (!ok[y] || free[y]) return 0;
    for (const t of lines[y]) marked.add(t);
    return 1;
  }
  function smFull(b, zs) {
    const marked = new Set(), seen = new Set();
    let n = 0;
    for (const z of zs) n += smFullLine(b, b.ry[z], 0, seen, marked) + smFullLine(b, b.rx[z], 1, seen, marked);
    return [n, marked];
  }
  // full lines bank all their squares' points for who (gene lines: twice) and empty; -> how many lines
  function smClear(b, zs, who) {
    const [n, marked] = smFull(b, zs);
    if (n) b.at += SM.CLEAR;
    for (const z of [...marked].sort(asc)) {
      b.bank[who] += smVal(b, z) * (b.g_lines ? 2 : 1);
      smSet(b, z, 0);
    }
    return n;
  }
  function smPut(b, c, bomb, who) {
    if (bomb) {
      for (const z of c) if (b.s[z] === 3 - who) smSet(b, z, 0);
      return 0;
    }
    const placed = [];
    for (const z of c) {
      if (b.ice[z] && !b.s[z]) b.ice[z] = 0;   // the piece only cracks the ice: the square stays empty
      else { smSet(b, z, who); placed.push(z); }
    }
    if (b.g_surround) smSurround(b, who, placed);
    return smClear(b, placed, who);
  }
  function smGrow(b) {
    b.at += SM.CLEAR;
    for (const who of [1, 2]) {
      const f = [];
      for (let z = 0; z < b.n; z++) if (!b.s[z] && !b.ice[z] && b.nbin[z].some((q) => b.s[q] === who)) f.push(z);
      if (!f.length) continue;
      const z = f[Math.floor(b.rnd() * f.length)];
      smSet(b, z, who);
      smClear(b, [z], who);
    }
    smBanked(b);
  }
  function smScore(b, who) {
    let s = b.bank[who];
    for (let z = 0; z < b.n; z++) if (b.s[z] === who) s += smVal(b, z);
    return s;
  }
  // the 11 features of a move (city_sim feats)
  function smFeats(b, c, bomb, who) {
    if (bomb) {
      let n = 0;
      for (const z of c) if (b.s[z] === 3 - who) n++;
      return [0, n, 0, 0, 0, 0, 0, n, 0, 0, 0];
    }
    const [own, en, take, hole] = smAround(b, c, who);
    let st = 0, gl = 0, ed = 0, ic = 0, mid = 0;
    for (const z of c) {
      if (b.s[z]) st++;
      gl += b.gold[z];
      ic += b.ice[z];
      mid += b.cx[z];
      ed += b.nedge[z];
    }
    const [row, took] = smCloses(b, c, who), k = c.length;
    return [own / k, en / k, ed / k, gl, mid / k, k / 5, row, st, hole, take + took, ic];
  }
  function smCtx(b, who) {
    const lead = Math.max(-2, Math.min(2, (smScore(b, who) - smScore(b, 3 - who)) / 20));
    return [b.left / SM.ROUNDS, lead, b.free / b.n, b.g_lines ? 1 : 0, b.g_steal ? 1 : 0];
  }
  // a style move: 3 legal moves at random, its own network or weights pick; the first of equal moves wins
  function smStyle(b, sd, o) {
    const n = o.length;
    for (let t = 0; t < Math.min(SM.STYLE, n); t++) {
      const j = t + Math.floor(b.rnd() * (n - t)), q = o[t];
      o[t] = o[j];
      o[j] = q;
    }
    const ctx = smCtx(b, sd.who);
    let best = o[0], bv = -Infinity;
    for (const q of o.slice(0, SM.STYLE)) {
      const f = smFeats(b, q[1], q[2], sd.who), v = sd.net ? netScore(sd.net, xqOf(f, ctx)) : dot(f, sd.w);
      if (v > bv) { best = q; bv = v; }
    }
    return best;
  }
  // gene wind: in a gust side 2's piece lands one square downwind when it fits there
  function smBlown(b, move, steals) {
    if (!b.gust) return move;
    b.gust = false;
    const shift = b.wdir[1] * b.stride + b.wdir[0], zs = move[1].map((z) => b.grid[b.cpos[z] + shift]);
    const moved = move[2] ? smBombOn(b, zs, 2) : smFits(b, zs, 2, steals);
    return moved ? [move[0], moved, move[2]] : move;
  }
  // the closer banks 2 a line x its combo; gene double: a combo of 2 or a double line = side 2 misses its next turn, or places
  // one more piece now
  function smAfter(b, sd, n) {
    sd.combo = n ? sd.combo + 1 : 0;
    if (!n) return;
    const cb = sd.combo;
    b.bank[sd.who] += 2 * n * cb;
    if (!b.g_double || (cb < 2 && n < 2)) return;
    sd.combo = 0;
    if (sd.who === 1) b.skip++;
    else b.togo++;
  }
  function smLand(b, sd, move) {
    const who = sd.who, c = move[1], bomb = move[2];
    b.at += SM.PLACE;
    if (!bomb && !b.g_steal && sd.steal1 && c.some((z) => b.s[z])) sd.steal1 = false;
    if (who === 1 && b.g_mirror && !bomb) {
      const m = c.map((z) => b.mir[z]);
      b.mirrorNext = Math.min(...m) >= 0 ? m : null;
    }
    const n = smPut(b, c, bomb, who);
    if (!bomb) smAfter(b, sd, n);
    smBanked(b);
  }
  // one piece from the hand of a side; -> false when its turn passes (nothing goes anywhere)
  function smPlay(b, sd, other) {
    smRefill(b, sd);
    const o = smMoves(b, sd.hand, sd.who, smSteals(b, sd));
    if (!o.length) return false;
    const q = b.rnd() < sd.tact ? smThink(b, sd, other, o) : smStyle(b, sd, o);
    smLand(b, sd, sd.who === 2 ? smBlown(b, q, smSteals(b, sd)) : q);
    sd.hand[q[0]] = smDeal(b, sd);
    return true;
  }
  // gene mirror: in every second round side 2 copies side 1's last piece on the other side when it fits
  function smMirror(b, sd, r) {
    const m = r % 2 ? b.mirrorNext : null, steals = smSteals(b, sd);
    b.mirrorNext = null;
    if (!m || !smFits(b, m, 2, steals)) return false;
    smLand(b, sd, smBlown(b, [0, m, false], steals));
    return true;
  }
  function smTurnB(b, sides, r) {
    if (b.skip) { b.skip--; return; }
    b.gust = b.g_wind && (r + 1) % 3 === 0;
    for (b.togo = b.second && b.rnd() < b.second ? 2 : 1; b.togo && b.free; b.togo--) if (!smMirror(b, sides[1], r) && !smPlay(b, sides[1], sides[0])) return;
  }
  // round r (from 0): side 2 places, then side 1; -> false when no square is left: the fight is over
  function smRound(b, sides, r) {
    if (r === SM.ROUNDS - SM.GOLDEN && b.g_golden) b.late = true;
    smTurnB(b, sides, r);
    if (b.free) smPlay(b, sides[0], sides[1]);
    if (!b.free) return false;
    b.left--;
    if (b.cloud) smDrift(b);
    if (b.g_grow && r % 2) smGrow(b);
    return b.free > 0;
  }
  // n squares for a side before the first round: together, from the middle out, never on ice, never a full line
  function smHead(b, who, n) {
    const mine = [], far = b.cells.map((c) => (2 * c[0] + 1 - b.nx) ** 2 + (2 * c[1] + 1 - b.ny) ** 2);
    const last = (z) => b.axes.some(([idx, free, ok]) => ok[idx[z]] && free[idx[z]] === 1);
    while (mine.length < n) {
      let best = -1;
      for (let z = 0; z < b.n; z++) {
        if (b.s[z] || b.ice[z] || (mine.length && !b.nbin[z].some((q) => mine.includes(q))) || last(z)) continue;
        if (best < 0 || far[z] < far[best]) best = z;
      }
      if (best < 0) return;
      smSet(b, best, who);
      mine.push(best);
    }
  }
  // a = the attacker, b = the defender (the block's owner); robots as M.robot.me() (+ def: the block's floors for b, M.meta.defence)
  // the fight up to the end of round `stop` (all of them without it) -> the board as it is then
  function simRun(cells, rule, a, b, seed, log, stop) {
    const bd = smBoard(cells, rule || {}, dice(seed));
    if (log) bd.log = [];
    a = a || {};
    b = b || {};
    const sides = [smSide(a, bd.on, bd.nhand), smSide(b, bd.on, bd.nhand)];
    sides[1].who = 2;
    sides[1].tact = smDefTact(b, a);
    bd.second = smSecond(b, a);
    smHead(bd, 2, smHeadStart(b, true));
    smHead(bd, 1, smHeadStart(a, false));
    for (const sd of sides) for (let h = 0; h < sd.hand.length; h++) sd.hand[h] = smDeal(bd, sd);
    for (let r = 0; r < (stop || SM.ROUNDS) && smRound(bd, sides, r); r++);
    return bd;
  }
  function sim(cells, rule, a, b, seed, log) {
    if (!cells || !cells.length) return { winner: 'tie', a: 0, b: 0 };
    const bd = simRun(cells, rule, a, b, seed, log), sa = smScore(bd, 1), sb = smScore(bd, 2);
    let winner = 'tie';
    if (sa > sb) winner = 'a';
    else if (sb > sa) winner = 'b';
    const out = { winner, a: sa, b: sb };
    if (log) { out.log = bd.log; out.gold = []; bd.gold.forEach((g, z) => { if (g) out.gold.push(z); }); }
    return out;
  }

  // ---------------- «Enséñale»: eight questions of «¿aquí?» that teach the robot ----------------
  // A real moment of a fight on one of today's blocks (the sim, stopped after round 2 to 8), one piece, and the move
  // your robot would make, glowing. «Sí» = it guessed right; «No» = choose among three other places, by number or on the block.
  // Every answer is a labelled set: the weights learn at once, the network at its next training.
  // The paper never changes its height: the block is drawn inside a frame of a fixed size, the answers stand under it in one row
  const GYM_N = 8, GYM_ALT = 3;
  const GY = { asked: 0, right: 0, q: null, cv: null, d: null, no: false };
  function gymBoard() {
    const ks = (M.play || []).filter((k) => k.cells && k.cells.length >= 12);
    if (!ks.length) return null;
    const k = ks[Math.floor(Math.random() * ks.length)], stop = 2 + Math.floor(Math.random() * 7);
    const bd = simRun(k.cells, today(), me(), { lvl: 3 }, 'gym' + Date.now() + GY.asked, false, stop);
    const id = new Array(bd.nx * bd.ny).fill(-1);
    bd.cells.forEach((c, z) => { id[c[1] * bd.nx + c[0]] = z; });
    return { nx: bd.nx, ny: bd.ny, n: bd.n, cells: bd.cells, s: bd.s, gold: bd.gold, ice: bd.ice, on: bd.on,
      rowOK: bd.rowok.map(Number), colOK: bd.colok.map(Number), time: 60 * bd.left / SM.ROUNDS, a: smScore(bd, 1), b: smScore(bd, 2),
      e: bd.free, bd, at: (i, j) => (i < 0 || j < 0 || i >= bd.nx || j >= bd.ny ? -1 : id[j * bd.nx + i]) };
  }
  function gymFits(G, p, i, j, steal) {
    let st = steal ? 1 : 0;
    for (const d of p.c) {
      const z = G.at(i + d[0], j + d[1]);
      if (z < 0 || G.s[z] === 1) return false;
      if (G.s[z] && !st--) return false;
    }
    return true;
  }
  function gymPlaces(G, p) {
    const o = [], steal = has(G, 'steal');
    for (let j = 0; j < G.ny; j++) for (let i = 0; i < G.nx; i++) if (gymFits(G, p, i, j, steal)) o.push({ p, i, j, who: 1 });
    return o;
  }
  // a board, a piece (not a bomb) and at least 3 places for it
  function gymSpot() {
    for (let t = 0; t < 6; t++) {
      const G = gymBoard();
      if (!G) return null;
      const dl = smDeal(G.bd, { dealt: 0 });
      if (!dl || dl[1]) continue;
      const p = { c: dl[0].map((o) => [o % G.bd.stride, Math.floor(o / G.bd.stride)]) }, o = gymPlaces(G, p);
      if (o.length >= 3) return { G, p, o };
    }
    return null;
  }
  function gymScore(G, pol, o, ctx) {
    const q = netQ(pol.net);
    return q ? netScore(q, xqOf(o.f, ctx)) : dot(o.f, eff(pol, genes(G)));
  }
  // up to three other places that touch neither the robot's own nor each other: each number stands on its own piece
  function gymApart(G, top, alts) {
    const taken = new Set(cellsOf(G, top.p, top.i, top.j) || []), out = [];
    for (const o of alts) {
      const c = cellsOf(G, o.p, o.i, o.j) || [];
      if (out.length >= GYM_ALT || c.some((z) => taken.has(z))) continue;
      c.forEach((z) => taken.add(z));
      out.push(o);
    }
    return out;
  }
  function gymAsk() {
    if (GY.asked >= GYM_N) return false;
    const sp = gymSpot();
    if (!sp) return false;
    const o = sp.o.sort(() => Math.random() - 0.5).slice(0, SET_OPT), pol = { w: st.w, wg: st.wg, net: st.net };
    const top = choose(sp.G, o, pol), ctx = ctxOf(sp.G, 1);
    const alts = o.filter((x) => x !== top).map((x) => [x, gymScore(sp.G, pol, x, ctx)]).sort((a, b) => b[1] - a[1]).map((x) => x[0]);
    GY.q = { G: sp.G, top, alts, shown: gymApart(sp.G, top, alts) };
    GY.no = false;
    gymText();
    gymDraw();
    return true;
  }
  // one answer more in its rate of right guesses
  function gymHit(hit) {
    st.hits.push(hit);
    if (st.hits.length > HITS) st.hits.splice(0, st.hits.length - HITS);
    st.acc = accNow();
  }
  // one labelled set: the weights learn now (as in a duel), the set waits for the network's next training
  function gymLearn(set, chosen, hit) {
    const G = GY.q.G, on = genes(G), w = eff({ w: st.w, wg: st.wg }, on), fs = set.map((x) => x.f), ex = expected(fs, w);
    nudge(st.w, fs[chosen], ex, 0.15);
    for (const g of on) {
      if (!Array.isArray(st.wg[g])) st.wg[g] = fixD(null);
      nudge(st.wg[g], fs[chosen], ex, 0.075);
    }
    const ctx = ctxOf(G, 1);
    setAdd(fs.map((f) => xqOf(f, ctx)), chosen, on);
    gymHit(hit);
    st.n++;
    GY.asked++;
    GY.right += hit;
    histNote();
    levelCheck();
    M.saveSoon();
    if (!gymAsk()) gymEnd();
  }
  function gymYes() { if (GY.q && !GY.no) gymLearn([GY.q.top, ...GY.q.alts], 0, 1); }
  function gymNo() {
    if (!GY.q) return;
    if (!GY.no) { GY.no = true; gymText(); gymDraw(); return; }
    GY.asked++;   // «Ninguno»: none of the three; no label, a miss
    gymHit(0);
    M.saveSoon();
    if (!gymAsk()) gymEnd();
  }
  function gymPick(k) { if (GY.q && GY.no && GY.q.shown[k]) gymLearn([GY.q.top, ...GY.q.shown], k + 1, 0); }
  function gymTap(e) {
    if (!GY.no || !GY.q) return;
    const G = GY.q.G, b = gymBox(G), r = GY.cv.getBoundingClientRect();
    const z = G.at(Math.floor((e.clientX - r.left - GY.cv.clientLeft - b.x) / b.s), Math.floor((e.clientY - r.top - GY.cv.clientTop - b.y) / b.s));
    if (z >= 0) gymPick(GY.q.shown.findIndex((o) => (cellsOf(G, o.p, o.i, o.j) || []).includes(z)));
  }
  function gymText() {
    const d = GY.d;
    if (!d) return;
    d.querySelector('.ro-gym-msg').textContent = GY.no ? T('¿Dónde la pondrías tú?', 'Where would you put it?', 'Onde você a colocaria?')
      : T('Yo pondría aquí la pieza amarilla. ¿Tú también?', 'I would put the yellow piece here. Would you?', 'Eu colocaria a peça amarela aqui. Você também?');
    d.querySelector('.ro-gym-ask').hidden = GY.no;
    d.querySelector('.ro-gym-pick').hidden = !GY.no;
    d.querySelectorAll('.ro-gym-pick [data-k]').forEach((b) => { b.disabled = !GY.q || !GY.q.shown[Number(b.dataset.k)]; });
    d.querySelectorAll('.ro-gym-dots i').forEach((x, k) => { x.className = k < GY.asked ? 'ro-on' : ''; });
  }
  // the block, as large as its frame lets it, in the middle: {x, y, s: a square's side}
  function gymBox(G) {
    const w = GY.cv.clientWidth, h = GY.cv.clientHeight, s = Math.min((w - 20) / G.nx, (h - 20) / G.ny, 52);
    return { x: (w - s * G.nx) / 2, y: (h - s * G.ny) / 2, s };
  }
  // the duel's own tiles and squares (duel.js M.duel.paint)
  const paint = () => (M.duel && M.duel.paint) || null;
  function gymPut(g, x, y, s, f) { g.save(); g.translate(x, y); g.textAlign = 'center'; g.textBaseline = 'middle'; f(g, s, s); g.restore(); }
  function gymCell(g, G, z, b) {
    const P = paint(), x = b.x + G.cells[z][0] * b.s, y = b.y + G.cells[z][1] * b.s, who = G.s[z];
    if (who) gymPut(g, x, y, b.s, (c, w, h) => P.tile(c, w, h, who === 1 ? P.mine[0] : P.grey, who === 2));
    else if (G.ice[z]) gymPut(g, x, y, b.s, P.ice);
    else { P.well(g, x, y, b.s, b.s); if (G.gold[z]) gymPut(g, x, y, b.s, P.gold); }
  }
  function gymPiece(g, G, o, b, n) {
    const P = paint(), cs = cellsOf(G, o.p, o.i, o.j) || [];
    for (const z of cs) gymPut(g, b.x + G.cells[z][0] * b.s, b.y + G.cells[z][1] * b.s, b.s, (c, w, h) => P.tile(c, w, h, '#ffc52e', false));
    if (!n || !cs.length) return;
    const c = G.cells[cs[0]], x = b.x + (c[0] + 0.5) * b.s, y = b.y + (c[1] + 0.46) * b.s;
    g.fillStyle = '#fff';
    g.beginPath(); g.arc(x, y, b.s * 0.36, 0, 7); g.fill();
    g.fillStyle = '#14594a';
    g.beginPath(); g.arc(x, y, b.s * 0.3, 0, 7); g.fill();
    g.fillStyle = '#fff';
    g.font = '600 ' + Math.round(b.s * 0.42) + 'px "GK Fredoka",sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(String(n), x, y + b.s * 0.02);
  }
  // drawn once a question or an answer: nothing moves on this paper
  function gymDraw() {
    const cv = GY.cv, G = GY.q && GY.q.G;
    if (!cv || !cv.isConnected || !G || !paint()) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1), w = cv.clientWidth, h = cv.clientHeight;
    if (!w || !h) { requestAnimationFrame(gymDraw); return; }   // the paper is not laid out yet
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
    const g = cv.getContext('2d'), b = gymBox(G);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    for (let z = 0; z < G.n; z++) gymCell(g, G, z, b);
    if (GY.no) GY.q.shown.forEach((o, k) => gymPiece(g, G, o, b, k + 1));
    else gymPiece(g, G, GY.q.top, b, 0);
  }
  function gymEnd() {
    if (!GY.d) return;
    const n = GY.asked, ok = GY.right;
    GY.q = null;
    GY.cv = null;
    GY.d = null;
    trainSoon();
    const msg = '<div class="ro ro-gym-end du-win"><h2 class="du-won"><span>' + T('Tu robot ha aprendido', 'Your robot has learned', 'Seu robô aprendeu') + '</span></h2><img class="ro-big" src="' + face() + '" alt=""><p class="ro-gym-dots">' +
      '<i class="ro-on"></i>'.repeat(ok) + '<i></i>'.repeat(Math.max(0, n - ok)) + '</p><p>' + T('Ha acertado ' + ok + ' de ' + n + ' jugadas', 'It guessed ' + ok + ' of ' + n + ' moves right', 'Ele acertou ' + ok + ' de ' + n + ' jogadas') + '</p></div>';
    M.sheet(msg, [[T('Otra vez', 'Again'), 'g', gym], [T('Volver', 'Back', 'Voltar'), 'w', page]], { cls: 'ro-sheet ro-page' });
  }
  M.on('sheet:close', () => { GY.q = null; GY.cv = null; GY.d = null; });   // the X, back or a tap outside end the lesson too: no result sheet over a duel
  function gym() {
    GY.asked = 0;
    GY.right = 0;
    GY.d = null;
    GY.cv = null;
    if (!gymAsk()) { M.toast(T('Ahora no puedes enseñar a tu robot', 'You cannot teach your robot right now', 'Agora não dá para ensinar seu robô'), 2200); return; }
    const q = GY.q, pick = [0, 1, 2].map((k) => '<button type="button" data-k="' + k + '">' + (k + 1) + '</button>').join('');
    const html = '<div class="ro ro-gym">' + topHtml(T('Enseña a tu robot', 'Teach your robot', 'Ensine seu robô')) + '<p class="ro-gym-dots">' +
      '<i></i>'.repeat(GYM_N) + '</p><div class="ro-say"><img src="' + face() + '" alt=""><p class="ro-gym-msg"></p></div><canvas class="ro-gym-cv"></canvas>' +
      '<p class="ro-gym-key"><i class="ro-k1"></i>' + T('tuyas', 'yours', 'suas') + '<i class="ro-k2"></i>' + T('del rival', "the rival's", 'do rival') + '</p>' +
      '<div class="ro-gym-ans"><div class="ro-gym-ask"><button type="button" class="ro-no">No</button><button type="button" class="ro-yes">' + T('Sí', 'Yes', 'Sim') + '</button></div>' +
      '<div class="ro-gym-pick" hidden>' + pick + '<button type="button" class="ro-none">' + T('Ninguno', 'None', 'Nenhum') + '</button></div></div></div>';
    const d = M.sheet(html, [[T('Volver', 'Back', 'Voltar'), 'w', page]], { cls: 'ro-sheet ro-page ro-lesson' });
    if (!d) return;
    GY.q = q;   // opening the paper closes the one before it, and that empties the question
    GY.d = d;
    GY.cv = d.querySelector('.ro-gym-cv');
    GY.cv.addEventListener('click', gymTap);
    const on = (sel, fn) => d.querySelector(sel).addEventListener('click', (e) => { e.stopPropagation(); fn(); });
    on('.ro-yes', gymYes);
    on('.ro-no', gymNo);
    on('.ro-none', gymNo);
    d.querySelectorAll('.ro-gym-pick [data-k]').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); gymPick(Number(b.dataset.k)); }));
    gymText();
    gymDraw();
  }

  // ---------------- replay of a night fight (city_sim.py fight(..., log=True)) on a small board in a sheet ----------------
  // o = {cells: [[i, j]], log: [tenths, square, side, ...], gold: [squares], title, a: {nick, color}, b: {nick, color},
  //      score: [a, b] (the server's final points)}. The log gives every piece a second of its own, a cleared line half more, so
  // the turns are seen one by one; the whole fight plays in about 8 s. «Otra vez» starts it again.
  const RP = { cv: null, box: null, o: null, t0: 0, sides: null, pop: null, gold: null, bank: [0, 0, 0], n: 0, nx: 1, ny: 1, k: 0, run: false };
  function rpReset(now) {
    RP.sides.fill(0);
    RP.pop.fill(-1e9);
    RP.bank = [0, 0, 0];
    RP.k = 0;
    RP.t0 = now;
    if (!RP.run) { RP.run = true; requestAnimationFrame(rpFrame); }
  }
  // apply every change up to the replay clock; -> the fight's tenths of a second shown
  function rpAdvance(now) {
    const log = RP.o.log, last = log.length ? log[log.length - 3] : 0, span = Math.max(1, last) * 100 / 7.5;
    const t = Math.min(last, ((now - RP.t0) / span) * last);
    while (RP.k + 2 < log.length && log[RP.k] <= t) {
      const z = log[RP.k + 1];
      if (z >= 0 && z < RP.n) { RP.sides[z] = log[RP.k + 2]; RP.pop[z] = now; }
      else if (z === -1 || z === -2) RP.bank[-z] = Number(log[RP.k + 2]) || 0;   // a side banked a line
      RP.k += 3;
    }
    return t;
  }
  function rpCell(g, z, x, y, s, now) {
    const sd = RP.sides[z], u = Math.min(1, (now - RP.pop[z]) / 220), k = 1 + 0.25 * Math.sin(u * Math.PI);
    const P = paint(), w = s * (sd ? k : 1), d = (s - w) / 2;
    if (!P) return;
    if (!sd) { P.well(g, x, y, s, s); if (RP.gold[z]) gymPut(g, x, y, s, P.gold); return; }
    gymPut(g, x + d, y + d, w, (c, a, b) => P.tile(c, a, b, (sd === 1 ? RP.o.a : RP.o.b).color, sd === 2));
  }
  function rpScore() {
    let a = RP.bank[1], b = RP.bank[2];
    for (let z = 0; z < RP.n; z++) {
      const v = RP.gold[z] ? 3 : 1;
      if (RP.sides[z] === 1) a += v;
      else if (RP.sides[z] === 2) b += v;
    }
    return [a, b];
  }
  function rpFrame(now) {
    const cv = RP.cv;
    if (!cv || !cv.isConnected) { RP.cv = null; RP.run = false; return; }
    rpAdvance(now);
    const g = cv.getContext('2d'), dpr = cv.width / cv.clientWidth || 1, s = cv.clientWidth / RP.nx;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, cv.clientWidth, cv.clientHeight);
    RP.o.cells.forEach((c, z) => rpCell(g, z, c[0] * s, c[1] * s, s, now));
    const done = RP.k + 2 >= RP.o.log.length, sc = done && RP.o.score ? RP.o.score : rpScore();
    if (RP.box) {
      RP.box.querySelector('.du-me').textContent = String(sc[0]);
      RP.box.querySelector('.du-rv').textContent = String(sc[1]);
      RP.box.style.setProperty('--cut', Math.max(36, Math.min(64, sc[0] + sc[1] ? sc[0] / (sc[0] + sc[1]) * 100 : 50)).toFixed(1) + '%');
    }
    // keep drawing while squares change and 300 ms after the last one (its pop eases out), then stop
    const lastPop = done ? Math.max(...RP.pop) : now;
    RP.run = now - lastPop < 300;
    if (RP.run) requestAnimationFrame(rpFrame);
  }
  const RP_COL = { a: '#23ab8b', b: '#8e99a9' };
  function rpSide(x, d) {
    const ok = x && /^#[0-9a-f]{6}$/i.test(x.color || ''), f = x && String(x.face || '');
    return { nick: (x && x.nick) || '', color: ok ? x.color : RP_COL[d], face: /^art\/(robots|duel)\/[a-z]+\.webp$/.test(f) ? f : '' };
  }
  const rpFace = (x) => (x.face ? '<img class="du-face" src="' + x.face + '" alt="">' : '<i class="du-face"></i>');
  function replay(o) {
    if (!o || !Array.isArray(o.cells) || !o.cells.length || !Array.isArray(o.log)) return;
    RP.o = { cells: o.cells, log: o.log, score: o.score, a: rpSide(o.a, 'a'), b: rpSide(o.b, 'b') };
    RP.n = o.cells.length;
    RP.nx = Math.max(...o.cells.map((c) => c[0])) + 1;
    RP.ny = Math.max(...o.cells.map((c) => c[1])) + 1;
    RP.sides = new Uint8Array(RP.n);
    RP.pop = new Float64Array(RP.n);
    RP.gold = new Uint8Array(RP.n);
    for (const z of o.gold || []) if (z >= 0 && z < RP.n) RP.gold[z] = 1;
    const head = topHtml(M.esc(o.title || T('La pelea de esta noche', "Tonight's fight", 'A luta desta noite'))) + '<div class="du-vs ro-rp-vs" style="--me:' + RP.o.a.color + ';--rv:' + RP.o.b.color + ';--cut:50%">' +
      rpFace(RP.o.a) + '<b class="du-me">0</b><b class="du-rv">0</b>' + rpFace(RP.o.b) + '</div><p class="ro-rp-who"><b>' + M.esc(RP.o.a.nick) + '</b><b>' + M.esc(RP.o.b.nick) + '</b></p><canvas class="ro-rp-cv"></canvas>';
    const sh = M.share && M.share.replayButton ? M.share.replayButton(o) : null;   // S10: this fight as a GIF
    const d = M.sheet(head, [[T('Otra vez', 'Again'), 'w', () => rpReset(performance.now()), true], sh, [T('Vale', 'OK'), '', o.back || null]], { cls: 'ro-sheet ro-page ro-replay' });
    if (!d) return;
    const cv = d.querySelector('.ro-rp-cv'), high = Math.min(window.innerHeight * 0.42, 340), wpx = Math.round(Math.min(Math.max(120, d.clientWidth - 60 || 300), high * RP.nx / RP.ny)), dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.style.width = wpx + 'px';
    cv.style.height = Math.round(wpx * RP.ny / RP.nx) + 'px';
    cv.width = Math.round(wpx * dpr);
    cv.height = Math.round(wpx * RP.ny / RP.nx * dpr);
    RP.cv = cv;
    RP.box = d.querySelector('.ro-rp-vs');
    RP.run = false;
    rpReset(performance.now());
  }

  const today = () => (M.rules && M.rules.R) || { on: [], min: 2, max: 4, hand: 3 };
  // the chance my robot keeps block k one night: n fights of the night war against a robot of its own level (default
  // weights, no chips), with the block's floors (M.meta.defence) and its chips.
  // o = {n: 20, def: 0-6 (default: the block's floors), vs: attacker robot, rule, seed: first fight}. -> {held, n}
  // A tie keeps the block (the server only moves it on an attacker's win).
  function forecast(k, o) {
    o = o || {};
    const n = Math.max(1, Math.min(60, o.n || 20)), mine = me(), rule = o.rule || today(), s0 = o.seed || 0;
    let def = o.def;
    if (def === undefined) def = M.meta && M.meta.defence ? Number(M.meta.defence(k)) || 0 : 0;
    const b = { ...mine, def }, a = o.vs || { lvl: mine.lvl };
    let held = 0;
    for (let t = s0; t < s0 + n; t++) {
      if (sim(k.cells, rule, a, b, 'f' + k.i + ':' + t).winner !== 'a') held++;
    }
    return { held, n };
  }
  // «Ver a tu robot jugar»: my robot against grey on one of the city's blocks, today's rules, played and shown at once
  // another player's robot from this city's map (its owner entry carries it), else grey
  function rival() {
    const ow = (M.world && M.world.owners) || {}, list = [];
    for (const k of Object.keys(ow)) {
      const e = ow[k];
      if (e && !e.mine && e.robot && Array.isArray(e.robot.w) && e.nick && !list.some((x) => x.nick === e.nick)) list.push(e);
    }
    return list.length ? list[Math.floor(Math.random() * list.length)] : null;
  }
  function spar() {
    const ks = M.play || [];
    if (!ks.length) return;
    const k = ks[Math.floor(Math.random() * ks.length)], seed = 'spar' + Date.now(), rv = rival();
    const r = sim(k.cells, today(), me(), rv ? rv.robot : GREY_BOT, seed, true);
    const b = rv ? { nick: T('El robot de ', "Robot of ") + rv.nick, color: rv.color, face: face(rv.robot) } : { nick: T('Robot gris', 'Grey robot', 'Robô cinza'), color: RP_COL.b, face: 'art/duel/grey.webp' };
    replay({ cells: k.cells, log: r.log, gold: r.gold, score: [r.a, r.b], title: (k.names && k.names[0]) || T('Manzana ', 'Block ') + (k.i + 1),
      a: { nick: T('Tu robot', 'Your robot'), color: RP_COL.a, face: face() }, b, back: page });
  }

  // this duel's guesses, for the results screen: «tu robot acertó 7 de 12»
  const duel = { hits: 0, moves: 0 };
  M.on('duel:start', () => { duel.hits = 0; duel.moves = 0; });
  const duelStats = () => ({ hits: duel.hits, moves: duel.moves });
  // autoplay from the first move when the player turned «Juega por mí» on (the duel's own chip still toggles it)
  M.on('duel:start', () => {
    if (!(st.auto && ready())) return;
    setTimeout(() => { if (M.duel && M.duel.auto) M.duel.auto(true); }, 0);
  });
  M.on('save:full', () => {   // the phone's storage is full: keep the newest demos and half the training sets
    st.demos = st.demos.slice(-40);
    const sets = setsLoad();
    sets.splice(0, sets.length >> 1);
    setsSave();
  });
  M.on('hud', () => { const b = M.$('rob'); if (b) b.textContent = T('Tu robot', 'Your robot'); });
  M.on('boot', () => { const b = M.$('rob'); if (b) b.addEventListener('click', page); });
  M.on('city:loaded', preloadFaces);

  M.robot = { feat, learn, choose, tact, me, tempo, ready, page, open: page, traits, lvl, buy, owns, duelStats, replay, sim, dice, forecast, spar, noFight, face, faceImg, gym, give,
    chips: CHIPS, FEATS: FNAME.map((x) => x[1]), DEF };
})();
