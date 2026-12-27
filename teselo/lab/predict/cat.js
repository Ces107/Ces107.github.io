// The cat: the rules of the board and the guess. No DOM, so node can play it (test/predict-151.test.js,
// sim.js next to it). Everything runs on the phone.
//   rules   6 tiles; a tile's coins grow with the turns it is left alone; you take one a turn. The cat hides under ONE tile
//           before you choose. Not there: the coins are yours. There: none. Either way the tile starts again
//           at 0. Every turn pays the same way: nothing is worth more for being caught before (a x5 for breaking a habit was here
//           until 22 Dec 2026: losing on purpose with the empty tile and then taking the 8 paid 40 a time)
//   guess   a probability for every tile, learnt from this player's own moves only; the cat goes under the likeliest one
(function (root) {
  'use strict';
  const GROW = [0, 1, 2, 6, 8, 10], N = 6, TURNS = 20, COLS = 3;
  const START = [0, 1, 2, 3, 4, 5];            // the ages of the first board, shuffled

  // ---------- board ----------
  function newBoard(rnd) {
    const a = [...START];
    for (let i = N - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  const coins = (age) => GROW[Math.min(age, GROW.length - 1)];
  // what a move does: {won, got}, and the board one turn later
  function play(ages, pick, cat) {
    const won = pick !== cat, got = won ? coins(ages[pick]) : 0;
    return { won, got, ages: ages.map((a, i) => (i === pick ? 0 : Math.min(a + 1, GROW.length - 1))) };
  }

  // ---------- the guess ----------
  // what the cat looks at, for each tile: how rich it is, where it is, and what happened to you last time
  const NF = 25;
  const col = (i) => i % COLS, line = (i) => Math.trunc(i / COLS);
  // what happened last time (L), seen from tile i, the rank-th richest
  function since(f, L, i, rank) {
    const on = (k, yes) => { if (yes) f[k] = 1; };
    on(11, i === L.pick);
    on(12, i === L.cat && !L.won);
    on(13, i === L.cat && L.won);                                     // where it has just seen the cat
    on(14, col(i) === col(L.pick) || line(i) === line(L.pick));
    on(15, i === (L.pick + 1) % N);                                   // going round
    if (rank < 2) f[(L.won ? 16 : 17) + 2 * rank] = 1;                // brave after a win, or after a loss
    on(20, rank === L.rank);                                          // the same kind of choice again
    if (rank === 0) f[21 + Math.min(L.rank, 2)] = 1;
    on(24, rank !== L.rank && rank < 3);                              // a change of kind
  }
  function features(st) {
    const v = st.ages.map(coins);
    return v.map((x, i) => {
      const f = new Array(NF).fill(0), rank = v.filter((y) => y > x).length;
      f[0] = x / 10;
      if (rank < 4) f[1 + rank] = 1;
      f[5 + i] = 1;                                                   // a favourite place
      if (st.last) since(f, st.last, i, rank);
      return f;
    });
  }
  // Four readers of the same player: slow, middle and quick to change their mind, and one that says «no idea» (all tiles
  // alike). Each one's say grows with how well it has guessed this player, so its certainty is an honest one: against dice
  // «no idea» wins and it stays low. Before it knows you the cat believes that people like the rich tiles (an assumption).
  const RATE = [0.12, 0.35, 0.8], KEEP = [0.998, 0.98, 0.9], SHARE = 0.02;
  const newWeights = () => { const a = new Array(NF).fill(0); a[0] = 1.6; a[1] = 0.5; return a; };
  function blank() {
    return { v: 3, n: 0, w: RATE.map(newWeights), say: [0.25, 0.25, 0.25, 0.25] };
  }
  // the saved memory if it is whole, a new one if not
  const row = (a, n) => Array.isArray(a) && a.length === n && a.every((x) => Number.isFinite(x));
  const rows = (a, n, m) => Array.isArray(a) && a.length === n && a.every((x) => row(x, m));
  const whole = (m, b) => m.v === b.v && Number.isInteger(m.n) && rows(m.w, b.w.length, NF) && row(m.say, b.say.length) && m.say.every((x) => x > 0);
  function restore(json) {
    const b = blank();
    try {
      const m = JSON.parse(json);
      if (m && whole(m, b)) return m;
    } catch (_e) { /* unreadable: start again */ }
    return b;
  }
  function soft(w, F) {
    const s = F.map((f) => { let x = 0; for (let k = 0; k < NF; k++) { x += f[k] * w[k]; } return x; });
    const m = Math.max(...s), e = s.map((x) => Math.exp(x - m)), t = e.reduce((a, b) => a + b, 0);
    return e.map((x) => x / t);
  }
  // each reader's odds; the last one is «no idea»
  const each = (mem, F) => [...mem.w.map((w) => soft(w, F)), F.map(() => 1 / N)];
  const blend = (mem, P) => P[0].map((_, i) => P.reduce((a, p, k) => a + mem.say[k] * p[i], 0));
  function learn(mem, F, P, pick) {
    mem.w.forEach((w, r) => {
      for (let k = 0; k < NF; k++) {
        let g = F[pick][k];
        for (let i = 0; i < N; i++) g -= P[r][i] * F[i][k];
        w[k] = w[k] * KEEP[r] + RATE[r] * g;
      }
    });
    const say = mem.say.map((s, k) => s * P[k][pick]), t = say.reduce((a, b) => a + b, 0);
    mem.say = say.map((s) => (s / t) * (1 - SHARE) + SHARE / say.length);
    mem.n++;
  }

  // ---------- one game ----------
  // a game left half way, if what was saved is whole: {ages, sum, log}
  const onBoard = (i) => Number.isInteger(i) && i >= 0 && i < N;
  function halfway(s) {
    if (!s || !row(s.ages, N) || !s.ages.every((a) => Number.isInteger(a) && a >= 0) || !Number.isFinite(s.sum)) return null;
    if (!Array.isArray(s.log) || !s.log.length || s.log.length >= TURNS || !s.log.every((l) => l && onBoard(l.pick) && onBoard(l.cat) && onBoard(l.rank))) return null;
    return { ages: s.ages, last: s.log[s.log.length - 1], turn: s.log.length, sum: s.sum, log: s.log };
  }
  function game(mem, rnd, saved) {
    const st = halfway(saved) || { ages: newBoard(rnd), last: null, turn: 0, sum: 0, log: [] };
    let F = null, P = null;
    return {
      st,
      // the tile the cat goes under; ties are broken by rnd
      guess() {
        F = features(st); P = each(mem, F);
        const p = blend(mem, P);
        let b = 0;
        for (let i = 1; i < N; i++) if (p[i] > p[b] + 1e-9 || (Math.abs(p[i] - p[b]) <= 1e-9 && rnd() < 0.5)) b = i;
        st.cat = b; st.p = p; st.sure = p[b];
        return b;
      },
      move(pick) {
        const v = st.ages.map(coins), rank = v.filter((x) => x > v[pick]).length, r = play(st.ages, pick, st.cat);
        learn(mem, F, P, pick);
        st.last = { pick, cat: st.cat, won: r.won, rank, got: r.got, sure: st.sure, odds: st.p[pick] };
        st.log.push(st.last);
        st.ages = r.ages; st.sum += r.got; st.turn++;
        return st.last;
      },
      over: () => st.turn >= TURNS,
    };
  }

  // ---------- the coins ----------
  // never shown, only for the coins. 100 = what dice take: the mean of a player who chooses by dice, measured with sim.js
  const DICE = 92.5;
  const score = (sum) => Math.round(sum / DICE * 100);

  // The coins of a game: 1 for every 10 over the dice. A day pays its best game only: what it has already paid is taken off.
  //   paid = {day, n}: the last day that paid, and how much
  const worth = (n) => Math.max(0, Math.round((n - 100) / 10));
  function owed(paid, day, n) {
    const had = paid && paid.day === day && Number.isFinite(paid.n) ? paid.n : 0;
    return { pay: Math.max(0, worth(n) - had), paid: { day, n: Math.max(had, worth(n)) } };
  }

  root.TzCat = { N, COLS, TURNS, GROW, DICE, coins, play, newBoard, features, soft, blank, restore, game, score, owed };
  if (typeof module === 'object' && module.exports) module.exports = root.TzCat;
})(typeof window === 'object' ? window : globalThis);
