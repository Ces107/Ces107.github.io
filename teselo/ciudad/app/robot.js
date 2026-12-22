// Teselo 1.5.0 «Ciudad» robot (S7): the policy that learns from the player's own placements, its level, its three traits,
// its chips (perks bought with coins), its page, autoplay by default and the demonstration log kept on this phone.
// API (coord/v140/API.md, M.robot): feat, learn, choose, me, tempo, ready, page/open, look, pace, traits, chips, buy.
// The same features, weights, level -> moves weighed and chips run on the server in gamekit-api/app/city_sim.py
// (the nightly robot war): change one, change the other.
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
    { id: 'first', lvl: 2, cost: 300, n: ['Sale antes', 'Starts sooner'], d: ['Su primera pieza llega 1,5 s antes', 'Its first piece lands 1.5 s sooner'] },
    { id: 'gold', lvl: 3, cost: 400, n: ['Ve el oro', 'Sees gold'], d: ['Va antes a las casillas de oro', 'Goes for gold squares first'] },
    { id: 'guard', lvl: 4, cost: 500, n: ['Guardia', 'Guard'], d: ['+3 s cuando defiende tus manzanas', '+3 s when it defends your blocks'] },
    { id: 'fast', lvl: 5, cost: 600, n: ['Más rápido', 'Faster'], d: ['Juega un 5 % más rápido', 'Plays 5 % faster'] },
    { id: 'wide', lvl: 6, cost: 800, n: ['Mira más', 'Looks further'], d: ['Compara un 50 % más de jugadas', 'Weighs 50 % more moves'] },
    { id: 'steal', lvl: 7, cost: 900, n: ['Un robo', 'One steal'], d: ['Tapa una casilla del rival una vez por duelo', 'Covers one rival square once a duel'] },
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
  // under a piece), the rival squares the lines rule would bank to who, and its length (short edge lines never count)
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
  // full lines (rows and columns) this move makes: they bank and clear; gene lines hands the closer the rival's squares too
  function lines(G, c, who, f) {
    const all = has(G, 'lines');
    for (const horiz of [true, false]) {
      const seen = [];
      for (const z of c) {
        const y = G.cells[z][horiz ? 1 : 0];
        if (seen.includes(y)) continue;
        seen.push(y);
        const r = line(G, horiz, y, c, who);
        if (r.free !== r.fill || !counts(G, horiz, y, r.len)) continue;
        f[6]++;
        if (all) f[9] += r.took;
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
  const look = (lvl, chips) => Math.floor((6 + 2 * Math.max(1, Math.min(10, Math.trunc(Number(lvl) || 1)))) * ((chips || []).includes('wide') ? 1.5 : 1));
  // w: omitted = your robot; an array = plain weights; an object = another player's robot {w, wg, lvl, chips} (opp)
  function policy(w) {
    if (!w) return { w: st.w, wg: st.wg, chips: st.chips, lvl: lvl(), net: st.net };
    if (Array.isArray(w)) return { w };
    return w;
  }
  function pick(G, options, w, k) {
    let b = null, v = -1e9;
    for (let t = 0; t < options.length && t < k; t++) {
      const q = options[t];
      if (!q.f) q.f = feat(G, q.p, q.i, q.j, q.who || 1);
      const s = dot(q.f, w);
      if (s > v) { v = s; b = q; }
    }
    return b;
  }
  // options come shuffled from the duel: the first look(lvl) of them are a fair sample of what the robot can see
  function choose(G, options, w) {
    if (!options || !options.length) return null;
    const r = policy(w), k = r.lvl ? look(r.lvl, r.chips) : options.length, q = netQ(r.net);
    if (q) return pickNet(G, options, q, k);
    const ww = r.w && r.w.length < NF && !r.wg ? r.w : eff(r, genes(G));
    return pick(G, options, ww, k);
  }
  // the same with the network: the moment (time, lead, free board) is read once for all the moves
  function pickNet(G, options, q, k) {
    const ctx = ctxOf(G, options[0].who || 1);
    let b = null, v = -Infinity;
    for (let t = 0; t < options.length && t < k; t++) {
      const o = options[t];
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
    const was = !!st.net;
    st.net = net >= lin + 0.03 ? P : null;
    st.nn.on = !!st.net;
    if (st.net && !was) M.toast(T('Tu robot ahora piensa con una red neuronal', 'Your robot now thinks with a neural network'), 2600);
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
    if (!q) return dot(mine, w) > dot(pick(G, alt, w, alt.length).f, w) ? 1 : 0;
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
  // the player's own pace, ms per square (the duel measures it between two of the player's pieces: G.gap or tempo())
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
  function sparkHtml() {
    const h = st.hist.filter((x) => Array.isArray(x) && x.length === 3);
    if (h.length < 2) return '';
    const lo = Math.max(0, Math.min(...h.map((x) => x[1])) - 5), hi = Math.min(100, Math.max(...h.map((x) => x[1])) + 5), span = Math.max(1, hi - lo);
    const pts = h.map((x, k) => (k * 100 / (h.length - 1)).toFixed(1) + ',' + (28 - (x[1] - lo) * 26 / span).toFixed(1)).join(' ');
    return '<div class="ro-spark"><svg viewBox="0 0 100 30" preserveAspectRatio="none" style="display:block;width:100%;height:36px;fill:none">' +
      '<polyline fill="none" stroke="#ffd257" stroke-width="2" vector-effect="non-scaling-stroke" points="' + pts + '"/></svg><small>' +
      T('acierto, últimos ' + h.length + ' días: ' + h[0][1] + ' % → ' + h[h.length - 1][1] + ' %',
        'accuracy, last ' + h.length + ' days: ' + h[0][1] + ' % → ' + h[h.length - 1][1] + ' %') + '</small></div>';
  }
  function levelCheck() {
    const l = lvl();
    if (l > st.lvl) {
      M.toast(T('Tu robot sube a nivel ' + l, 'Your robot is now level ' + l), 2600);
      M.emit('robot:level', { lvl: l });
      if (M.sfx) M.sfx('win');
      const c = CHIPS.find((x) => x.lvl === l);
      if (c) setTimeout(() => M.toast(T('Nuevo chip para tu robot: ', 'New chip for your robot: ') + T(c.n[0], c.n[1]), 2600), 2700);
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
    { n: ['rápido', 'quick'], face: 'fast', f: (w, pace) => (620 - pace) / 300 },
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
  // ms per square a robot really plays at (its pace, the «Más rápido» chip)
  function pace(r) {
    r = r || st;
    return Math.max(250, Math.min(1100, num(r.pace, 620))) * ((r.chips || []).includes('fast') ? 0.95 : 1);
  }

  // ---------------- chips ----------------
  const owns = (id) => st.chips.includes(id);
  // a chip as a prize (S3's pass, chests): free, once; -> true when it is new
  function give(id) {
    if (!CHIP[id] || st.chips.includes(id)) return false;
    st.chips.push(id);
    M.saveSoon();
    M.emit('robot:chip', { id, free: true });
    M.toast(T('Chip nuevo para tu robot: ', 'New chip for your robot: ') + T(CHIP[id].n[0], CHIP[id].n[1]), 2600);
    return true;
  }
  function buy(id) {
    const c = CHIP[id];
    if (!c || owns(id) || lvl() < c.lvl) return false;
    if (!M.spend(c.cost, 'robot:' + id)) { M.toast(T('Te faltan monedas', 'Not enough coins')); return false; }
    st.chips.push(id);
    M.saveSoon();
    M.emit('robot:chip', { id });
    M.toast(T('Tu robot ya tiene «', 'Your robot now has «') + T(c.n[0], c.n[1]) + '»', 2400);
    if (M.sfx) M.sfx('win');
    return true;
  }

  // ---------------- the robot page ----------------
  const pct = (v) => Math.round(v * 100) + ' %';
  function chipHtml(c) {
    const own = owns(c.id), locked = lvl() < c.lvl;
    let tail = '<b class="ro-coin">' + c.cost + '</b>';
    if (own) tail = '<b class="ro-ok">✓</b>';
    else if (locked) tail = '<b class="ro-lock">' + T('Nivel ', 'Level ') + c.lvl + '</b>';
    return '<button type="button" class="ro-chip' + (own ? ' ro-own' : '') + (locked ? ' ro-locked' : '') + '" data-chip="' + c.id + '"' + (own || locked ? ' disabled' : '') +
      '><span><b>' + T(c.n[0], c.n[1]) + '</b><small>' + T(c.d[0], c.d[1]) + '</small></span>' + tail + '</button>';
  }
  function weightsHtml() {
    let h = '';
    for (let k = 0; k < NF; k++) {
      const v = Math.max(-1, Math.min(1, st.w[k] / CLIP)), wd = Math.round(Math.abs(v) * 50);
      h += '<div class="ro-w"><span>' + T(FNAME[k][0], FNAME[k][1]) + '</span><i><u class="' + (v < 0 ? 'ro-neg' : 'ro-pos') + '" style="width:' + wd + '%"></u></i></div>';
    }
    return h;
  }
  function headHtml() {
    const l = lvl(), nx = nextLv();
    let need = T('Nivel máximo', 'Top level');
    if (nx && nx.k === 'n') need = T('Nivel ' + (l + 1) + ': ' + nx.left + ' jugadas más', 'Level ' + (l + 1) + ': ' + nx.left + ' more moves');
    else if (nx) need = T('Nivel ' + (l + 1) + ': acertar el ' + nx.left + ' %', 'Level ' + (l + 1) + ': guess ' + nx.left + ' %');
    if (!ready()) need = T('Te está mirando: ' + (READY - st.n) + ' piezas más', 'Watching you: ' + (READY - st.n) + ' more pieces');
    let u = nx ? nx.u : 1;
    if (!ready()) u = st.n / READY;
    return '<div class="ro-head"><span class="ro-face"><img src="' + face() + '" alt=""><b class="ro-lv">' + l + '</b></span><div><h2>' + T('Tu robot', 'Your robot') + '</h2><small>' +
      T('Nivel ', 'Level ') + l + ' · ' + st.n + T(' jugadas vistas', ' moves seen') + '</small></div></div>' +
      '<div class="ro-meter"><u style="width:' + Math.round(Math.max(0, Math.min(1, u)) * 100) + '%"></u></div><small class="ro-need">' + need + '</small>' +
      '<div class="ro-traits">' + traits().map((t) => '<i>' + M.esc(t) + '</i>').join('') + '</div>';
  }
  function statsHtml() {
    if (!ready()) return '';
    const chance = 1 / Math.max(2, st.set);
    return '<p class="ro-acc"><b>' + pct(accNow()) + '</b>' + T('acierta dónde pondrías tu pieza', 'of your moves guessed right') +
      '<small>' + T('al azar sería ' + pct(chance) + ' · últimas ' + st.hits.length + ' jugadas', 'a random pick gets ' + pct(chance) + ' · last ' + st.hits.length + ' moves') + '</small></p>' +
      sparkHtml() + netHtml() + '<p class="ro-pace">' + T('Una casilla cada ', 'One square every ') + (pace() / 1000).toFixed(2).replace('.', M.EN ? '.' : ',') + ' s</p>' + guardHtml();
  }
  // the network's honest numbers: moves it never trained on, guessed by the network and by the plain weights
  function netTexts() {
    const r = st.nn, sets = setsLoad().length, nn = T('Red neuronal', 'Neural network');
    if (!r) return [nn, T('empieza a entrenar con ' + Math.max(0, 50 - sets) + ' jugadas más', 'starts training after ' + Math.max(0, 50 - sets) + ' more moves')];
    return [nn + ' · ' + (r.on ? T('activa', 'on') : T('aún no gana', 'not ahead yet')),
      T('en ' + r.n + ' jugadas que no vio: red ' + pct(r.net) + ' · pesos ' + pct(r.lin), 'on ' + r.n + ' moves it never saw: network ' + pct(r.net) + ' · weights ' + pct(r.lin))];
  }
  function netHtml() {
    const t = netTexts();
    return '<p class="ro-net"><b>' + t[0] + '</b><small>' + t[1] + '</small></p>';
  }
  // a training that ends while the robot page or the «Enséñale» summary is open updates its line in place
  M.on('robot:net', () => {
    const el = typeof document === 'undefined' ? null : document.querySelector('.mu-sheet-in .ro-net');
    if (!el) return;
    const t = netTexts();
    el.querySelector('b').textContent = t[0];
    el.querySelector('small').textContent = t[1];
  });
  // how it holds my blocks: the night war's own fight, 12 nights on up to 4 of my blocks, against a robot of its level
  // and pace; played two fights a tick after the sheet opens (a fight is ~1-5 ms on a phone)
  const GUARD_N = 12;
  const myBlocks = () => { const own = M.mine ? M.mine() : {}; return (M.play || []).filter((k) => own[k.i] && own[k.i].on).slice(0, 4); };
  const guardHtml = () => (myBlocks().length ? '<p class="ro-guard"><b></b><span></span></p>' : '');
  function guardFill(d) {
    const el = d && d.querySelector('.ro-guard'), ks = myBlocks();
    if (!el || !ks.length) return;
    const tally = { held: 0, n: 0 };
    const step = () => {
      if (!el.isConnected || tally.n >= GUARD_N) return;
      for (let t = 0; t < 2 && tally.n < GUARD_N; t++, tally.n++) {
        const k = ks[tally.n % ks.length];
        tally.held += forecast(k, { n: 1, seed: tally.n }).held;
      }
      el.firstChild.textContent = tally.held + ' / ' + tally.n;
      el.lastChild.textContent = T('noches aguanta tus manzanas contra un robot de su nivel y su ritmo', 'nights it holds your blocks against a robot of its level and pace');
      if (tally.n < GUARD_N) setTimeout(step, 0);
    };
    setTimeout(step, 260);
  }
  function pageHtml() {
    return '<div class="ro">' + headHtml() + statsHtml() + ladderHtml() +
      '<label class="ro-sw"><input type="checkbox" id="ro-auto"' + (st.auto ? ' checked' : '') + (ready() ? '' : ' disabled') + '><span>' +
      T('Juega por mí en los duelos', 'Plays for me in duels') + '</span></label>' +
      '<div class="ro-chips">' + CHIPS.map(chipHtml).join('') + '</div>' +
      '<details class="ro-more"><summary>' + T('Lo que valora', 'What it values') + '</summary>' + weightsHtml() +
      '<p>' + T('Cada vez que pones una pieza, tu robot adivina antes dónde la pondrías y luego acerca lo que valora a tu jugada.',
        'Each time you place a piece, your robot first guesses where you would put it, then moves what it values toward your move.') + '</p></details>' +
      '<details class="ro-more"><summary>' + T('Tus jugadas guardadas', 'Your saved moves') + ' · ' + st.demos.length + ' / ' + DEMOS + '</summary>' +
      '<p>' + T('Se quedan en este teléfono.', 'They stay on this phone.') + '</p>' +
      '<label class="ro-sw"><input type="checkbox" id="ro-share"><span>' + T('Compartir para entrenar robots', 'Share to train robots') + '</span></label>' +
      '<p><small>' + T('En esta versión no se envía nada.', 'Nothing is sent in this version.') + '</small></p>' +
      '<button type="button" class="ro-del" id="ro-del">' + T('Borrar jugadas guardadas', 'Delete saved moves') + '</button></details>' +
      '<p class="ro-foot">' + T('Cuando no estás, defiende tus manzanas con todo esto.', 'While you are away it defends your blocks with all of this.') + '</p></div>';
  }
  function bind(d) {
    if (!d) return;
    for (const el of d.querySelectorAll('[data-chip]')) el.addEventListener('click', (e) => { e.stopPropagation(); if (buy(el.dataset.chip)) page(); });
    const au = d.querySelector('#ro-auto');
    if (au) au.addEventListener('change', () => { st.auto = au.checked && ready(); M.saveSoon(); });
    const sh = d.querySelector('#ro-share');
    if (sh) sh.addEventListener('change', () => { st.share = false; sh.checked = false; M.toast(T('Todavía no: en esta versión no se envía nada', 'Not yet: nothing is sent in this version'), 2600); });
    const del = d.querySelector('#ro-del');
    if (del) del.addEventListener('click', (e) => { e.stopPropagation(); st.demos = []; M.saveSoon(); page(); });
  }
  function page() {
    const watch = ready() && (M.play || []).length ? [T('Ver a tu robot jugar', 'Watch your robot play') + ' ▶', 'w', spar] : null;
    const teach = (M.play || []).length ? [T('Enséñale', 'Teach it') + ' · 30 s', 'w', gym] : null;
    const train = M.duel && M.duel.practice && (M.play || []).length ? [T('Entrenar', 'Train'), 'g', () => M.duel.practice()] : null;   // S4: a duel against it
    const bo = M.money && M.money.boostButton ? M.money.boostButton(() => page()) : null;   // S8: tonight's extra attacks
    const d = M.sheet(pageHtml(), [bo, teach, train, watch, [T('Vale', 'OK'), '']], { cls: 'ro-sheet' });
    bind(d);
    guardFill(d);
    ladderFill(d);
  }

  // ---------------- the ladder: my robot's place among all robots (city_elo.py) and its last 5 night fights ----------------
  const ladderHtml = () => '<div class="ro-ladder"><p class="ro-rank"><b></b><span></span></p><ol class="ro-fights"></ol>' +
    '<details class="ro-more ro-top"><summary>' + T('Los mejores robots', 'The best robots') + '</summary><ol></ol></details></div>';
  const sign = (n) => (n > 0 ? '+' : '') + n;
  function ladderRank(box, e) {
    const b = box.querySelector('.ro-rank b'), s = box.querySelector('.ro-rank span'), me = e && e.me;
    b.textContent = me ? '#' + me.rank : '';
    if (me) {
      const d = me.d ? T(' · ' + sign(me.d) + ' esta noche', ' · ' + sign(me.d) + ' last night') : '';
      s.textContent = T(' de ' + me.of + ' robots · ' + me.elo + ' puntos', ' of ' + me.of + ' robots · ' + me.elo + ' points') + d;
    } else s.textContent = T('Entra en la clasificación tras su primera noche', 'Joins the ladder after its first night');
    const ol = box.querySelector('.ro-top ol');
    ol.textContent = '';
    for (const r of (e && e.top) || []) {
      const li = document.createElement('li');
      li.textContent = r.rank + '. ' + (r.nick || T('Anónimo', 'Anonymous')) + ' · ' + r.elo;
      if (r.mine) li.className = 'ro-mine';
      ol.appendChild(li);
    }
    box.querySelector('.ro-top').hidden = !(e && e.top && e.top.length);
  }
  const FIGHT = { robot_won: ['ganó a ', 'beat ', 1], robot_lost: ['perdió contra ', 'lost to ', 0], defended: ['defendió de ', 'held off ', 1],
    lost: ['cayó ante ', 'fell to ', 0] };
  const nightFights = () => (((M.sv.world || {}).inbox) || []).filter((e) => e.robot === 1 && FIGHT[e.kind]).slice(0, 5);
  function watchFight(e) {
    if (!M.call || !e.rp) return;
    M.call('GET', '/v1/city/replay', { id: e.rp }).then((r) => {
      if (!r || !Array.isArray(r.log)) return;
      const mine = { nick: T('Tu robot', 'Your robot'), color: M.world && M.world.color ? M.world.color() : RP_COL.a, face: face() };
      const them = { nick: e.nick || T('Gris', 'Grey'), color: e.color }, att = e.kind === 'robot_won' || e.kind === 'robot_lost';
      replay({ cells: r.cells, log: r.log, gold: r.gold, title: e.name, a: att ? mine : them, b: att ? them : mine,
        score: att ? [e.me, e.rv] : [e.rv, e.me], back: page });
    }, () => M.toast(T('Esta pelea ya no está', 'This fight is gone'), 2000));
  }
  function fightRow(e) {
    const f = FIGHT[e.kind], li = document.createElement('li'), txt = document.createElement('span');
    li.className = f[2] ? 'ro-w' : 'ro-l';
    txt.textContent = T('Tu robot ' + f[0], 'Your robot ' + f[1]) + (e.nick || T('Gris', 'Grey')) + ' · ' + e.me + '–' + e.rv;
    li.appendChild(txt);
    if (e.rp) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = '▶';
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
      const was = st.elo && st.elo.me ? st.elo.me.elo : null;
      if (j.me && was !== null && j.me.elo !== was) {
        const d = j.me.elo - was;
        M.toast(d > 0 ? T('Tu robot sube ' + d + ' puntos', 'Your robot gained ' + d + ' points') : T('Tu robot baja ' + -d + ' puntos', 'Your robot lost ' + -d + ' points'), 2400);
      }
      st.elo = { me: j.me, top: (j.top || []).slice(0, 10), at: Date.now() };
      M.saveSoon();
      if (box.isConnected) ladderRank(box, st.elo);
    }, () => null);
  }

  // ---------------- the duel without a screen: a step-by-step twin of gamekit-api/app/city_sim.py ----------------
  // Same dice (mulberry32 seeded by FNV-1a of String(seed)), same steps in the same order, so sim(cells, rule, a, b, seed)
  // returns the server's very fight for the same inputs: the phone can replay a night fight or forecast a defence.
  // Change one file, change the other (the journal has the parity check).
  const SM = { DUEL: 60000, GROW: 7000, GUST: 8000, FOG: 1600, GOLDEN: 50000, PAD: 7, MIN: 650, NEVER: 1e18, TRIES: 4, WAIT: 900 };
  const STRIDES = [7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 53];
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
    const chips = r.chips || [], pace = Math.max(250, Math.min(1100, Number(r.pace) || 620));
    return { w: smVec(r, on), pace: pace * (chips.includes('fast') ? 0.95 : 1), k: look(r.lvl, chips), hand: new Array(nhand).fill(null),
      dealt: 0, combo: 0, gust: false, steal1: chips.includes('steal'), first: chips.includes('first'), next: 0, net: netQ(r.net) };
  }
  // the defender's head start in ms: the block's floors (def, 0-6 s) + 3 s with «guard»
  function smLock(r) {
    return 1000 * (((r.chips || []).includes('guard') ? 3 : 0) + Math.max(0, Math.min(6, Number(r.def) || 0)));
  }
  function smGrid(b, cells) {
    let nx = 0, ny = 0;
    for (const c of cells) { nx = Math.max(nx, c[0] + 1); ny = Math.max(ny, c[1] + 1); }
    const st = nx + 2 * SM.PAD, grid = new Array(st * (ny + 2 * SM.PAD)).fill(-1);
    const cpos = cells.map((c) => (c[1] + SM.PAD) * st + c[0] + SM.PAD);
    cpos.forEach((p, z) => { grid[p] = z; });
    Object.assign(b, { nx, ny, stride: st, grid, cpos, s: new Array(b.n).fill(0), free: b.n });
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
    const b = { rnd, on, cells, n: cells.length, now: 0, log: null, bank: [0, 0, 0], shown: [0, 0, 0], pmin,
      pmax: Math.max(pmin, Math.min(6, int(rule.max, 4))), nhand: Math.max(1, Math.min(5, int(rule.hand, 3))) };
    for (const g of ['steal', 'surround', 'bomb', 'grow', 'lines', 'golden', 'wind', 'mirror', 'double']) b['g_' + g] = on.includes(g);
    smGrid(b, cells);
    smLines(b, cells);
    smGenes(b);
    return b;
  }
  function smSet(b, z, v) {
    const o = b.s[z];
    if (!o && v) { b.rfree[b.ry[z]]--; b.cfree[b.rx[z]]--; b.free--; }
    else if (o && !v) { b.rfree[b.ry[z]]++; b.cfree[b.rx[z]]++; b.free++; }
    b.s[z] = v;
    if (b.log && o !== v) b.log.push(Math.floor(b.now / 100), z, v);
    if (b.g_golden) b.x2[z] = v && b.now >= SM.GOLDEN ? 1 : 0;
  }
  // replay log: a side's banked points after every change, as [tenths, -1 (a) / -2 (b), total]
  function smBanked(b) {
    if (!b.log) return;
    for (const who of [1, 2]) {
      if (b.bank[who] === b.shown[who]) continue;
      b.shown[who] = b.bank[who];
      b.log.push(Math.floor(b.now / 100), -who, b.bank[who]);
    }
  }
  const smVal = (b, z) => (b.gold[z] ? 3 : 1) * (b.x2[z] ? 2 : 1);
  function smCover(b) {
    const w = b.cloud[0], x = b.cloud[1], y = b.cloud[2];
    b.cells.forEach((c, z) => { b.fog[z] = x <= c[0] && c[0] < x + w && y <= c[1] && c[1] < y + 2 ? 1 : 0; });
  }
  // one move of the cloud: sideways, and up or down every third move, bouncing at the edges
  function smCloud(b, c) {
    c[5]++;
    if (c[1] + c[3] < 0 || c[1] + c[3] + c[0] > b.nx) c[3] = -c[3];
    c[1] = Math.max(0, Math.min(b.nx - c[0], c[1] + c[3]));
    if (c[5] % 3) return;
    if (c[2] + c[4] < 0 || c[2] + c[4] + 2 > b.ny) c[4] = -c[4];
    c[2] = Math.max(0, Math.min(b.ny - 2, c[2] + c[4]));
  }
  function smDrift(b) {
    const c = b.cloud;
    if (!c) return;
    const moves = Math.floor(b.now / SM.FOG);
    if (moves <= c[5]) return;
    while (c[5] < moves) smCloud(b, c);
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
  function smDeal(b, sd) {
    sd.dealt++;
    if (b.g_bomb && sd.dealt % 5 === 0) return [BOMB.map((d) => d[1] * b.stride + d[0]), true];
    if (!b.free) return null;
    const p = [smStart(b)], want = b.pmin + Math.floor(b.rnd() * (b.pmax - b.pmin + 1));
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
  function smBombs(b, offs, hi, who, o) {
    const rv = 3 - who, seen = new Set();
    for (let z = 0; z < b.n; z++) {
      if (b.s[z] !== rv) continue;
      for (const q of offs) {
        const base = b.cpos[z] - q;
        if (seen.has(base)) continue;
        seen.add(base);
        const c = smBombOn(b, offs.map((u) => b.grid[base + u]), who);
        if (c) o.push([hi, c, true]);
      }
    }
    return seen.size > 0;
  }
  function smStep(total, rnd) {
    const at = Math.floor(rnd() * STRIDES.length);
    for (const q of [...STRIDES.slice(at), ...STRIDES]) if (total % q) return q;
    return 1;
  }
  function smWalk(b, sd, who, live, o) {
    const n = b.n, steals = b.g_steal || sd.steal1 ? 1 : 0, total = live.length * n, step = smStep(total, b.rnd);
    let at = Math.floor(b.rnd() * total);
    const found = new Set();
    for (let t = 0; t < total; t++) {
      const hi = live[Math.floor(at / n)], z = at % n;
      at = (at + step) % total;
      const v = b.s[z];
      if (v === who || (v && !steals)) continue;
      const offs = sd.hand[hi][0], c = smFits(b, offs.map((u) => b.grid[b.cpos[z] - offs[0] + u]), who, steals);
      if (!c) continue;
      o.push([hi, c, false]);
      found.add(hi);
      if (o.length >= sd.k) return;
    }
    if (who === 1) for (const hi of live) if (!found.has(hi)) sd.hand[hi] = smDeal(b, sd);   // duel.js refill
  }
  function smOptions(b, sd, who) {
    const o = [], live = [];
    for (let hi = 0; hi < sd.hand.length; hi++) {
      const p = sd.hand[hi];
      if (p !== null && p[1] && !smBombs(b, p[0], hi, who, o) && who === 1) sd.hand[hi] = smDeal(b, sd);
      else if (p !== null && !p[1]) live.push(hi);
    }
    if (live.length) smWalk(b, sd, who, live, o);
    return o;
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
    const k = c.length, r = [0, 0];   // lines, rival squares the lines rule would bank
    for (const [idx, free, ok, lines] of b.axes) {
      const seen = [];
      for (const z of c) {
        const y = idx[z];
        if (free[y] > k || !ok[y] || seen.includes(y)) continue;
        seen.push(y);
        if (free[y] !== smFills(b, c, idx, y)) continue;
        r[0]++;
        if (b.g_lines) r[1] += lines[y].filter((t) => b.s[t] === 3 - who && !c.includes(t)).length;
      }
    }
    return r;
  }
  function smValue(b, c, bomb, who, w) {
    if (bomb) {
      let n = 0;
      for (const z of c) if (b.s[z] === 3 - who) n++;
      return n * (w[7] + w[1]);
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
    return (w[0] * own / k + w[1] * en / k + w[2] * ed / k + w[3] * gl + w[4] * mid / k + w[5] * k / 5 +
      w[6] * row + w[7] * st + w[8] * hole + w[9] * (take + took) + w[10] * ic);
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
  // full lines bank their squares' points (gene lines: all for who) and empty; -> how many lines
  function smClear(b, zs, who) {
    const [n, marked] = smFull(b, zs);
    for (const z of [...marked].sort(asc)) {
      const o = b.g_lines ? who : b.s[z];
      if (o) b.bank[o] += smVal(b, z);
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
  // the 11 features of a move for the network (city_sim feats)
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
    return [(SM.DUEL - b.now) / SM.DUEL, lead, b.free / b.n, b.g_lines ? 1 : 0, b.g_steal ? 1 : 0];
  }
  function smPickNet(b, sd, who, o) {
    const ctx = smCtx(b, who);
    let best = o[0], bv = -Infinity;
    for (const q of o) {
      const v = netScore(sd.net, xqOf(smFeats(b, q[1], q[2], who), ctx));
      if (v > bv) { best = q; bv = v; }
    }
    return best;
  }
  function smPick(b, sd, who, o) {
    if (sd.net) return smPickNet(b, sd, who, o);
    let best = o[0], bv = -SM.NEVER;
    for (const q of o) {
      const v = smValue(b, q[1], q[2], who, sd.w);
      if (v > bv) { best = q; bv = v; }
    }
    return best;
  }
  const smMs = (b, sd, n) => Math.max(SM.MIN, n * sd.pace * (0.85 + 0.35 * b.rnd()));
  // gene wind: after a gust the defender's next piece lands one square downwind when it fits there
  function smBlown(b, sd, move, steals) {
    if (!sd.gust) return move;
    sd.gust = false;
    const shift = b.wdir[1] * b.stride + b.wdir[0], zs = move[1].map((z) => b.grid[b.cpos[z] + shift]);
    const moved = move[2] ? smBombOn(b, zs, 2) : smFits(b, zs, 2, steals);
    return moved ? [move[0], moved, move[2]] : move;
  }
  // the closer banks 2 a line x its combo; gene double: a combo of 2 or a double line stops the rival / a second turn
  function smAfter(b, sd, sides, who, n) {
    sd.combo = n ? sd.combo + 1 : 0;
    if (!n) return;
    const cb = sd.combo, rv = sides[1];
    b.bank[who] += 2 * n * Math.max(1, cb);
    if (!b.g_double || (cb < 2 && n < 2)) return;
    sd.combo = 0;
    if (who === 1) rv.next = Math.max(rv.next, b.now) + smMs(b, rv, 3);
    else rv.next = b.now + 250;
  }
  function smLand(b, sides, who, move) {
    const sd = sides[who - 1], c = move[1], bomb = move[2];
    if (!bomb && !b.g_steal && sd.steal1 && c.some((z) => b.s[z])) sd.steal1 = false;
    if (who === 1 && b.g_mirror && !bomb) {
      const m = c.map((z) => b.mir[z]);
      b.mirrorNext = Math.min(...m) >= 0 ? m : null;
    }
    const n = smPut(b, c, bomb, who);
    if (!bomb) smAfter(b, sd, sides, who, n);
    smBanked(b);
  }
  function smTurnA(b, sides) {
    const sd = sides[0], o = smOptions(b, sd, 1);
    if (!o.length) { sd.next += SM.MIN; return; }
    const q = smPick(b, sd, 1, o);
    sd.hand[q[0]] = null;
    sd.next = b.now + smMs(b, sd, q[1].length);
    smLand(b, sides, 1, q);
    sd.hand[q[0]] = smDeal(b, sd);
  }
  // the rival's seat holds one piece: up to 4 deals until one fits (duel.js ownOptions)
  function smRivalOptions(b, sd) {
    let o = [];
    for (let t = 0; t < SM.TRIES; t++) {
      if (sd.hand[0] === null || t) sd.hand[0] = smDeal(b, sd);
      if (sd.hand[0] === null) return o;
      o = smOptions(b, sd, 2);
      if (o.length) return o;
    }
    return o;
  }
  function smMirror(b, steals) {
    const c = smFits(b, b.mirrorNext, 2, steals);
    b.mirrorNext = null;
    return c ? [0, c, false] : null;
  }
  function smTurnB(b, sides) {
    const sd = sides[1], steals = b.g_steal || sd.steal1 ? 1 : 0;
    let move = b.mirrorNext ? smMirror(b, steals) : null;
    if (!move) {
      const o = smRivalOptions(b, sd);
      if (!o.length) { sd.next = b.now + SM.WAIT; return; }
      move = smPick(b, sd, 2, o);
      sd.hand[0] = smDeal(b, sd);
    }
    sd.next = b.now + smMs(b, sd, move[1].length);
    smLand(b, sides, 2, smBlown(b, sd, move, steals));
  }
  function smTick(b, sides, ticks, t) {
    const tick = ticks.grow <= ticks.gust ? 'grow' : 'gust';
    if (!(ticks[tick] <= t && ticks[tick] < SM.DUEL)) return false;
    b.now = ticks[tick];
    ticks[tick] += tick === 'grow' ? SM.GROW : SM.GUST;
    if (tick === 'grow') smGrow(b);
    else sides[1].gust = true;
    return true;
  }
  function smRun(b, sides) {
    const ticks = { grow: b.g_grow ? SM.GROW : SM.NEVER, gust: b.g_wind ? SM.GUST : SM.NEVER };
    for (;;) {
      const ta = sides[0].next < SM.DUEL ? sides[0].next : SM.NEVER, tb = sides[1].next < SM.DUEL ? sides[1].next : SM.NEVER;
      const t = Math.min(ta, tb);
      if (smTick(b, sides, ticks, t)) continue;
      if (t >= SM.NEVER || t > b.stop) break;
      b.now = t;
      smDrift(b);
      if (ta <= tb) smTurnA(b, sides);
      else smTurnB(b, sides);
    }
  }
  // first moves (duel.js arrive): the defender at 2.2 s (0.7 s with «first», 0.6 s with a head start), the attacker
  // after the head start and one thinking time (1.5 s less with «first»)
  function smOpen(bd, sides, lock) {
    const sa = sides[0], sb = sides[1];
    for (let h = 0; h < sa.hand.length; h++) sa.hand[h] = smDeal(bd, sa);
    sb.hand[0] = smDeal(bd, sb);
    sa.next = Math.max(lock, 2.5 * sa.pace * (0.85 + 0.35 * bd.rnd()) - (sa.first ? 1500 : 0));
    if (lock) sb.next = 600;
    else sb.next = sb.first ? 700 : 2200;
  }
  // a = the attacker, b = the defender (the block's owner); robots as M.robot.me() (+ def: floors' seconds for b)
  // the fight up to stop ms (the whole minute without it) -> the board as it is then
  function simRun(cells, rule, a, b, seed, log, stop) {
    const bd = smBoard(cells, rule || {}, dice(seed));
    if (log) bd.log = [];
    bd.stop = stop || SM.NEVER;
    const sides = [smSide(a || {}, bd.on, bd.nhand), smSide(b || {}, bd.on, 1)];
    smOpen(bd, sides, smLock(b || {}));
    smRun(bd, sides);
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

  // ---------------- «Enséñale»: 30 seconds of «¿aquí?» that teach the robot ----------------
  // A real moment of a fight on one of today's blocks (the sim, stopped at a random second), one piece, and the move
  // your robot would make, glowing. «Sí» = it guessed right; «No» = tap the one you would play among its next four.
  // Every answer is a labelled set: the weights learn at once, the network at its next training.
  const GYM_MS = 30000, GYM_ALT = 4, GYM_COL = ['#e0679a', '#4cc38a', '#b48cf0', '#f0a24c'];
  const GY = { end: 0, asked: 0, right: 0, acc0: 0, q: null, cv: null, d: null, no: false, sec: -1 };
  function gymBoard() {
    const ks = (M.play || []).filter((k) => k.cells && k.cells.length >= 12);
    if (!ks.length) return null;
    const k = ks[Math.floor(Math.random() * ks.length)], stop = 6000 + Math.floor(Math.random() * 44000);
    const bd = simRun(k.cells, today(), me(), { lvl: 3 }, 'gym' + Date.now() + GY.asked, false, stop);
    const id = new Array(bd.nx * bd.ny).fill(-1);
    bd.cells.forEach((c, z) => { id[c[1] * bd.nx + c[0]] = z; });
    return { nx: bd.nx, ny: bd.ny, n: bd.n, cells: bd.cells, s: bd.s, gold: bd.gold, ice: bd.ice, on: bd.on,
      rowOK: bd.rowok.map(Number), colOK: bd.colok.map(Number), time: (SM.DUEL - stop) / 1000, a: smScore(bd, 1), b: smScore(bd, 2),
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
  // why the robot likes its move: the feature that lifts it most above the other moves, by its own weights
  const WHY = [['junto a lo tuyo', 'next to yours'], ['pegada al rival', 'against the rival'], ['en el borde', 'on the edge'],
    ['por el oro', 'for the gold'], ['al centro', 'in the middle'], ['pieza grande', 'big piece'], ['hace línea', 'makes a line'],
    ['roba casillas', 'steals squares'], null, ['captura', 'captures'], ['rompe hielo', 'breaks ice']];
  function why(G, top, alts) {
    if (!top || !top.f || !alts.length) return '';
    const w = eff({ w: st.w, wg: st.wg }, genes(G));
    let best = -1, bv = 0.05;
    for (let k = 0; k < NF; k++) {
      if (!WHY[k]) continue;
      let m = 0;
      for (const o of alts) m += o.f[k];
      const v = w[k] * (top.f[k] - m / alts.length);
      if (v > bv) { bv = v; best = k; }
    }
    return best < 0 ? '' : T('piensa: ' + WHY[best][0], 'it thinks: ' + WHY[best][1]);
  }
  function gymScore(G, pol, o, ctx) {
    const q = netQ(pol.net);
    return q ? netScore(q, xqOf(o.f, ctx)) : dot(o.f, eff(pol, genes(G)));
  }
  function gymAsk() {
    const sp = gymSpot();
    if (!sp) return false;
    const o = sp.o.sort(() => Math.random() - 0.5).slice(0, SET_OPT), pol = { w: st.w, wg: st.wg, net: st.net };
    const top = choose(sp.G, o, pol), ctx = ctxOf(sp.G, 1);
    const alts = o.filter((x) => x !== top).map((x) => [x, gymScore(sp.G, pol, x, ctx)]).sort((a, b) => b[1] - a[1]).map((x) => x[0]);
    GY.q = { G: sp.G, top, alts, shown: alts.slice(0, GYM_ALT), why: why(sp.G, top, alts) };
    GY.no = false;
    gymSize();
    gymText();
    return true;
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
    st.hits.push(hit);
    if (st.hits.length > HITS) st.hits.splice(0, st.hits.length - HITS);
    st.acc = accNow();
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
    if (!GY.no) { GY.no = true; gymText(); return; }
    GY.asked++;   // «Ninguna»: none of the four; no label, a miss
    st.hits.push(0);
    if (!gymAsk()) gymEnd();
  }
  function gymTap(e) {
    if (!GY.no || !GY.q) return;
    const r = GY.cv.getBoundingClientRect(), G = GY.q.G, s = r.width / G.nx;
    const z = G.at(Math.floor((e.clientX - r.left) / s), Math.floor((e.clientY - r.top) / s));
    if (z < 0) return;
    const k = GY.q.shown.findIndex((o) => (cellsOf(G, o.p, o.i, o.j) || []).includes(z));
    if (k >= 0) gymLearn([GY.q.top, ...GY.q.shown], k + 1, 0);
  }
  function gymText() {
    const d = GY.d;
    if (!d) return;
    d.querySelector('.ro-gym-sc').textContent = GY.asked ? T('acierta ', 'right ') + GY.right + ' / ' + GY.asked : '';
    const ask = T('¿La pondrías aquí?', 'Would you play it here?') + (GY.q.why ? ' · ' + GY.q.why : '');
    d.querySelector('.ro-gym-msg').textContent = GY.no ? T('Toca la que pondrías tú', 'Tap the one you would play') : ask;
    d.querySelector('.ro-yes').hidden = GY.no;
    d.querySelector('.ro-no').textContent = GY.no ? T('Ninguna', 'None') : T('No', 'No');
  }
  function gymCell(g, G, z, s) {
    const c = G.cells[z], v = G.s[z];
    g.fillStyle = [RP_EMPTY, '#3f8fc9', '#8d887a'][v] || RP_EMPTY;
    if (!v && G.ice[z]) g.fillStyle = '#9fd3e6';
    g.fillRect(c[0] * s + 1, c[1] * s + 1, s - 2, s - 2);
    if (G.gold[z]) { g.fillStyle = '#ffd257'; g.beginPath(); g.arc(c[0] * s + s / 2, c[1] * s + s / 2, s * 0.16, 0, 7); g.fill(); }
  }
  function gymPiece(g, G, o, s, col, fill) {
    g.strokeStyle = col;
    g.fillStyle = col;
    g.lineWidth = Math.max(2, s * 0.09);
    for (const z of cellsOf(G, o.p, o.i, o.j) || []) {
      const c = G.cells[z];
      g.globalAlpha = fill;
      g.fillRect(c[0] * s + 2, c[1] * s + 2, s - 4, s - 4);
      g.globalAlpha = 1;
      g.strokeRect(c[0] * s + 3, c[1] * s + 3, s - 6, s - 6);
    }
  }
  function gymFrame(now) {
    const cv = GY.cv;
    if (!cv || !cv.isConnected || !GY.q) { GY.cv = null; return; }
    const left = Math.max(0, Math.ceil((GY.end - now) / 1000));
    if (left !== GY.sec) { GY.sec = left; GY.d.querySelector('.ro-gym-t').textContent = String(left); }
    if (!left) { gymEnd(); return; }
    const G = GY.q.G, g = cv.getContext('2d'), s = cv.clientWidth / G.nx, dpr = cv.width / cv.clientWidth || 1;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, cv.clientWidth, cv.clientHeight);
    for (let z = 0; z < G.n; z++) gymCell(g, G, z, s);
    if (GY.no) {
      gymPiece(g, G, GY.q.top, s, '#ffffff', 0.12);
      GY.q.shown.forEach((o, k) => gymPiece(g, G, o, s, GYM_COL[k], 0.35));
    } else gymPiece(g, G, GY.q.top, s, '#ffd257', 0.35 + 0.25 * Math.sin(now / 150));
    requestAnimationFrame(gymFrame);
  }
  function gymEnd() {
    if (!GY.q) return;
    GY.q = null;
    GY.cv = null;
    trainSoon();
    const a1 = accNow(), up = a1 - GY.acc0;
    const msg = '<div class="ro ro-gym"><h2>' + T('Tu robot acertó ', 'Your robot got ') + GY.right + T(' de ', ' of ') + GY.asked + '</h2>' +
      '<p class="ro-acc"><b>' + pct(a1) + '</b>' + T('acierta ahora dónde pondrías tu pieza', 'of your moves it now guesses right') +
      (Math.abs(up) >= 0.005 ? '<small>' + T('antes ', 'before ') + pct(GY.acc0) + '</small>' : '') + '</p>' + netHtml() + '</div>';
    M.sheet(msg, [[T('Otra vez', 'Again'), 'w', gym], [T('Vale', 'OK'), '', page]], { cls: 'ro-sheet' });
  }
  // the canvas takes the shape of the question's block (each one is another block)
  function gymSize() {
    const cv = GY.cv, G = GY.q && GY.q.G;
    if (!cv || !G) return;
    const wpx = Math.max(160, Math.min(360, (GY.d.clientWidth || 320) - 36)), dpr = Math.min(2, window.devicePixelRatio || 1);
    const hpx = Math.round(wpx * G.ny / G.nx), w = Math.round(wpx * dpr), h = Math.round(hpx * dpr);
    if (cv.width === w && cv.height === h) return;
    cv.style.width = wpx + 'px';
    cv.style.height = hpx + 'px';
    cv.width = w;
    cv.height = h;
  }
  M.on('sheet:close', () => { GY.q = null; GY.cv = null; });   // the X, back or a tap outside end the lesson too: no result sheet over a duel
  function gym() {
    GY.asked = 0;
    GY.right = 0;
    GY.acc0 = accNow();
    GY.sec = -1;
    if (!gymAsk()) { M.toast(T('Hoy no hay manzanas para enseñarle', 'No blocks to teach it on today'), 2200); return; }
    const html = '<div class="ro ro-gym"><div class="ro-gym-top"><b class="ro-gym-t">30</b><img class="ro-gym-face" src="' + face() + '" alt="">' +
      '<span class="ro-gym-sc"></span></div><canvas class="ro-gym-cv"></canvas><p class="ro-gym-msg"></p><div class="ro-gym-btns">' +
      '<button type="button" class="ro-yes">' + T('Sí', 'Yes') + '</button><button type="button" class="ro-no">No</button></div></div>';
    const d = M.sheet(html, [[T('Salir', 'Leave'), '', () => { GY.q = null; page(); }]], { cls: 'ro-sheet' });
    if (!d) return;
    GY.d = d;
    const cv = d.querySelector('.ro-gym-cv');
    cv.addEventListener('pointerdown', gymTap);
    d.querySelector('.ro-yes').addEventListener('click', (e) => { e.stopPropagation(); gymYes(); });
    d.querySelector('.ro-no').addEventListener('click', (e) => { e.stopPropagation(); gymNo(); });
    GY.cv = cv;
    gymSize();
    GY.end = performance.now() + GYM_MS;
    gymText();
    requestAnimationFrame(gymFrame);
  }

  // ---------------- replay of a night fight (city_sim.py fight(..., log=True)) on a small board in a sheet ----------------
  // o = {cells: [[i, j]], log: [tenths, square, side, ...], gold: [squares], title, a: {nick, color}, b: {nick, color},
  //      score: [a, b] (the server's final points)}. Plays a 60 s fight in about 8 s; «Otra vez» starts it again.
  const RP_EMPTY = '#121a1b';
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
    g.fillStyle = [RP_EMPTY, RP.o.a.color, RP.o.b.color][sd] || RP_EMPTY;
    const w = (s - 3) * (sd ? k : 1);
    g.fillRect(x + (s - w) / 2, y + (s - w) / 2, w, w);
    if (RP.gold[z]) { g.fillStyle = '#ffd257'; g.beginPath(); g.arc(x + s / 2, y + s / 2, s * 0.18, 0, 7); g.fill(); }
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
    const t = rpAdvance(now), g = cv.getContext('2d'), dpr = cv.width / cv.clientWidth || 1, s = cv.clientWidth / RP.nx;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, cv.clientWidth, cv.clientHeight);
    RP.o.cells.forEach((c, z) => rpCell(g, z, c[0] * s, c[1] * s, s, now));
    const done = RP.k + 2 >= RP.o.log.length, sc = done && RP.o.score ? RP.o.score : rpScore();
    if (RP.box) RP.box.textContent = sc[0] + ' – ' + sc[1] + ' · ' + Math.min(60, Math.ceil(t / 10)) + ' s';
    // keep drawing while squares change and 300 ms after the last one (its pop eases out), then stop
    const lastPop = done ? Math.max(...RP.pop) : now;
    RP.run = now - lastPop < 300;
    if (RP.run) requestAnimationFrame(rpFrame);
  }
  const RP_COL = { a: '#3f8fc9', b: '#8d887a' };
  function rpSide(x, d) {
    const ok = x && /^#[0-9a-f]{6}$/i.test(x.color || ''), f = x && String(x.face || '');
    return { nick: (x && x.nick) || '', color: ok ? x.color : RP_COL[d], face: /^art\/robots\/[a-z]+\.webp$/.test(f) ? f : '' };
  }
  const rpFace = (x) => (x.face ? '<img class="ro-rp-face" src="' + x.face + '" alt="">' : '');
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
    const head = '<h2>' + M.esc(o.title || T('La pelea de esta noche', "Tonight's fight")) + '</h2><div class="ro-rp-who"><b class="ro-rp-a">' + rpFace(RP.o.a) + '<i style="background:' +
      RP.o.a.color + '"></i>' + M.esc(RP.o.a.nick) + '</b><b class="ro-rp-b">' + M.esc(RP.o.b.nick) + '<i style="background:' + RP.o.b.color + '"></i>' +
      rpFace(RP.o.b) + '</b></div>' +
      '<canvas class="ro-rp-cv"></canvas><p class="ro-rp-sc"></p>';
    const sh = M.share && M.share.replayButton ? M.share.replayButton(o) : null;   // S10: this fight as a GIF
    const d = M.sheet(head, [[T('Otra vez', 'Again'), 'w', () => rpReset(performance.now()), true], sh, [T('Vale', 'OK'), '', o.back || null]], { cls: 'ro-sheet' });
    if (!d) return;
    const cv = d.querySelector('.ro-rp-cv'), wpx = Math.max(120, d.clientWidth - 36 || 300), dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.style.width = wpx + 'px';
    cv.style.height = Math.round(wpx * RP.ny / RP.nx) + 'px';
    cv.width = Math.round(wpx * dpr);
    cv.height = Math.round(wpx * RP.ny / RP.nx * dpr);
    RP.cv = cv;
    RP.box = d.querySelector('.ro-rp-sc');
    RP.run = false;
    rpReset(performance.now());
  }

  const today = () => (M.rules && M.rules.R) || { on: [], min: 2, max: 4, hand: 3 };
  // the chance my robot keeps block k one night: n fights of the night war against a robot of its own level and pace
  // (default weights, the server's ±5 % pace spread), with the block's floors (M.meta.defence) and its chips.
  // o = {n: 20, def: seconds (default: the block's floors), vs: attacker robot, rule, seed: first fight}. -> {held, n}
  // A tie keeps the block (the server only moves it on an attacker's win).
  function forecast(k, o) {
    o = o || {};
    const n = Math.max(1, Math.min(60, o.n || 20)), mine = me(), rule = o.rule || today(), s0 = o.seed || 0;
    let def = o.def;
    if (def === undefined) def = M.meta && M.meta.defence ? Number(M.meta.defence(k)) || 0 : 0;
    const b = { ...mine, def }, base = o.vs || { lvl: mine.lvl, pace: mine.pace };
    let held = 0;
    for (let t = s0; t < s0 + n; t++) {
      const a = { ...base, pace: Math.round((base.pace || 620) * (0.95 + 0.1 * ((t * 7) % 11) / 10)) };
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
    const r = sim(k.cells, today(), me(), rv ? rv.robot : { lvl: 3 }, seed, true);
    const b = rv ? { nick: T('El robot de ', "Robot of ") + rv.nick, color: rv.color, face: face(rv.robot) } : { nick: T('El gris', 'Grey'), color: '#8d887a' };
    replay({ cells: k.cells, log: r.log, gold: r.gold, score: [r.a, r.b], title: (k.names && k.names[0]) || T('Manzana ', 'Block ') + (k.i + 1),
      a: { nick: T('Tu robot', 'Your robot'), color: '#3f8fc9', face: face() }, b, back: page });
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
  M.on('hud', () => { const b = M.$('rob'); if (b) b.textContent = T('Tu robot', 'Your robot') + (ready() ? ' · ' + lvl() : ''); });
  M.on('boot', () => { const b = M.$('rob'); if (b) b.addEventListener('click', page); });
  M.on('city:loaded', preloadFaces);

  M.robot = { feat, learn, choose, me, tempo, ready, page, open: page, look, pace, traits, lvl, buy, owns, duelStats, replay, sim, dice, forecast, spar, face, faceImg, gym, give,
    chips: CHIPS, FEATS: FNAME.map((x) => x[1]), DEF };
})();
