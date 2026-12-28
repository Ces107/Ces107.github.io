// Pinta la calle: the rules of the jars and the levels. No page here: the same numbers on every phone, whole numbers only.
//   a level is { n, jars: [[bottom .. top]], colours: [ids], empty, covered: [units still wrapped in paper, a jar] }; an id is 1 to 12 (jars.js PAINT)
//   rules: top, run, full, can, pour, won    solve(jars, limit) -> [[from, to]] or null
//   odds(jars, games, seed): in how many of so many games of random pours it is solved, the measure of how hard it is
// The first 1,200 are in list.js (tools/lab/paint-make.js chose them); after those the page makes its own, and solves each before giving it
(function () {
  'use strict';
  const node = typeof module === 'object' && !!module.exports;
  const ROOM = 4, MOST = 12, LIMIT = 6000;

  // ---- numbers by seed
  function dice(seed) {
    let a = Math.trunc(seed);
    const next = () => { a = Math.trunc(a + 0x6D2B79F5) & -1; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return (t ^ (t >>> 14)) >>> 0; };
    return (n) => next() % n;
  }
  const seedOf = (n, trial) => Math.imul(n + 1, 0x9E3779B1) ^ Math.imul(trial + 7, 0x85EBCA6B);
  function shuffle(l, d) { for (let i = l.length - 1; i > 0; i--) { const j = d(i + 1), t = l[i]; l[i] = l[j]; l[j] = t; } return l; }

  // ---- the rules, on lists (what the page plays with)
  const top = (j) => (j.length ? j[j.length - 1] : 0);
  function run(j) { let n = 0; const c = top(j); while (n < j.length && j[j.length - 1 - n] === c) { n++; } return n; }
  const full = (j) => j.length === ROOM && run(j) === ROOM;
  const can = (jars, a, b) => a !== b && jars[a].length > 0 && !full(jars[a]) && jars[b].length < ROOM && (!jars[b].length || top(jars[b]) === top(jars[a]));
  function pour(jars, a, b) {   // -> how many units went over
    if (!can(jars, a, b)) { return 0; }
    const n = Math.min(run(jars[a]), ROOM - jars[b].length);
    for (let i = 0; i < n; i++) { jars[b].push(jars[a].pop()); }
    return n;
  }
  const won = (jars) => jars.every((j) => !j.length || full(j));

  // ---- the same rules on numbers (a jar = four half bytes, the lowest one is its bottom): for the solver and the measure
  const pack = (jars) => jars.map((j) => j.reduce((v, c, i) => v | (c << (4 * i)), 0));
  function size(v) { if (v > 0xFF) { return v > 0xFFF ? 4 : 3; } if (v > 0xF) { return 2; } return v > 0 ? 1 : 0; }
  const head = (v) => (v ? v >> (4 * (size(v) - 1)) : 0);
  function same(v, n) { const c = (v >> (4 * (n - 1))) & 15; let k = 1; while (k < n && ((v >> (4 * (n - 1 - k))) & 15) === c) { k++; } return k; }
  const shut = (v) => v > 0xFFF && same(v, 4) === 4;
  const done = (s) => s.every((v) => !v || shut(v));
  const key = (s) => [...s].sort((a, b) => a - b).join('.');
  // every pour that changes something, the promising ones last (they are taken from the end). A jar of one colour into an empty one changes nothing
  function worth(v, n, r, w, m, k) {   // how good a pour of k units is: of a jar v (n units, r of them the paint on top) on the same paint in w (m units)
    if (k < r) { return 0; }
    return (same(w, m) === m ? 4 : 2) + (r === n ? 2 : 0) + (k + m === 4 ? 1 : 0);
  }
  function from(s, a, hole, l) {   // the pours of jar a
    const v = s[a], n = size(v), r = n ? same(v, n) : 4, c = head(v);
    if (r === 4) { return; }
    s.forEach((w, b) => {
      const m = size(w);
      if (a === b || m === 4) { return; }
      if (!m) { if (b === hole && r < n) { l.push([a, b, r, 1]); } return; }
      if (head(w) === c) { const k = Math.min(r, 4 - m); l.push([a, b, k, worth(v, n, r, w, m, k)]); }
    });
  }
  function pours(s) {
    const l = [], hole = s.indexOf(0);   // all empty jars are the same one
    s.forEach((v, a) => from(s, a, hole, l));
    return l.sort((x, y) => x[3] - y[3]);
  }
  function apply(s, a, b, k) {
    const t = [...s], n = size(t[a]), c = head(t[a]);
    let m = size(t[b]);
    t[a] &= (1 << (4 * (n - k))) - 1;
    for (let i = 0; i < k; i++) { t[b] |= c << (4 * m); m++; }
    return t;
  }
  // depth first; two states with the same jars in another order are one. limit = states looked at, so it ends in the same place on every phone
  function solve(jars, limit) {
    const most = limit || LIMIT, seen = new Set(), way = [];
    let left = most;
    const first = pack(jars);
    if (done(first)) { return []; }
    seen.add(key(first));
    const stack = [{ s: first, l: pours(first) }];
    while (stack.length) {
      const at = stack[stack.length - 1], m = at.l.pop();
      if (!m) { stack.pop(); way.pop(); continue; }
      const t = apply(at.s, m[0], m[1], m[2]), k = key(t);
      if (seen.has(k)) { continue; }
      seen.add(k); way.push([m[0], m[1]]); left--;
      if (done(t)) { solve.looked = most - left; return way; }
      if (left <= 0) { solve.looked = most; return null; }
      stack.push({ s: t, l: pours(t) });
    }
    solve.looked = most - left;
    return null;
  }
  function odds(jars, games, seed) {
    const d = dice(seed || 1), first = pack(jars), most = 30 + 12 * jars.length;
    let wins = 0;
    for (let g = 0; g < games; g++) {
      let s = first;
      for (let i = 0; i < most; i++) {
        const l = pours(s);
        if (!l.length) { break; }
        const m = l[d(l.length)];
        s = apply(s, m[0], m[1], m[2]);
      }
      if (done(s)) { wins++; }
    }
    return wins;
  }

  // ---- a level from its shape and its trial
  // how far apart two paints look, 0 to 9 (jars.js PAINT, in its order): neighbours come together only when there are many
  const NEAR = ['3-6', '1-4', '5-11', '6-9', '8-12', '4-12', '7-1', '2-4', '2-10', '3-11', '10-11', '9-5'];
  const near = (a, b) => NEAR.includes(a + '-' + b) || NEAR.includes(b + '-' + a);
  function paints(c, d) {
    const l = shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], d), got = [];
    const fits = (x, most) => got.length < c && !got.includes(x) && got.filter((y) => near(x, y)).length <= most;
    for (let most = 0; most < 12; most++) { for (const x of l) { if (fits(x, most)) { got.push(x); } } }
    return shuffle(got, d);
  }
  function deal(c, empty, d) {
    const l = [];
    for (let i = 0; i < c * ROOM; i++) { l.push(1 + (i >> 2)); }
    shuffle(l, d);
    const jars = [];
    for (let i = 0; i < c; i++) { jars.push(l.slice(i * ROOM, i * ROOM + ROOM)); }
    for (let i = 0; i < empty; i++) { jars.push([]); }
    return jars;
  }
  const FIRST = { 1: [[[1, 1], [1, 1]], 0], 2: [[[1, 1, 2, 2], [2, 2, 1, 1], []], 1] };   // one pour wins; three pours
  // shape = { c, empty, covered }
  function build(n, shape, trial) {
    const d = dice(seedOf(n, trial)), own = FIRST[n], jars = own ? own[0].map((j) => [...j]) : deal(shape.c, shape.empty, d);
    const c = own ? n : shape.c, ids = paints(c, d), covered = jars.map(() => 0);
    if (shape.covered) { shuffle(jars.map((j, i) => i).filter((i) => jars[i].length), d).slice(0, Math.max(2, (c + 1) >> 1)).forEach((i) => { covered[i] = ROOM - run(jars[i]); }); }
    return { n, jars: jars.map((j) => j.map((x) => ids[x - 1])), colours: ids, empty: own ? own[1] : shape.empty, covered };
  }
  const fair = (jars) => !jars.some(full);   // nobody is given a finished jar

  // ---- the list: four signs a level (colours, 0-9 a-z; empty jars, +4 with paper; trial, two signs)
  let list = null;
  const text = () => { if (list === null) { list = String((node ? require('./list.js') : window.PaintList) || ''); } return list; };
  const LISTED = () => text().length / 4;
  function entry(n) { const s = text().substr((n - 1) * 4, 4), k = Number.parseInt(s[1], 36); return { shape: { c: Number.parseInt(s[0], 36), empty: k & 3, covered: k > 3 }, trial: Number.parseInt(s.slice(2), 36) }; }
  function level(n) {
    const all = LISTED();
    if (n <= all) { const e = entry(n); return build(n, e.shape, e.trial); }
    const it = entry(Math.max(1, all - 99 + (n - all - 1) % 100)).shape, shape = { ...it, c: Math.max(3, it.c) };
    for (let trial = 0; trial < 400; trial++) {   // (two empty jars nearly always have an answer: it ends in the first few)
      const v = build(n, trial < 40 ? shape : { ...shape, empty: 2 }, trial);
      if (fair(v.jars) && solve(v.jars)) { return v; }
    }
    return build(n, entry(all).shape, entry(all).trial);
  }
  const own = { ROOM, MOST, LIMIT, top, run, full, can, pour, won, solve, odds, build, fair, level, dice, listed: LISTED, reset(s) { list = s; } };
  if (node) { module.exports = own; } else { window.PaintLevels = own; }
}());
