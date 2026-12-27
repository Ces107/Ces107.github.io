/* Teselo 1.9.0 the houses round a courtyard: the city's own file (city/<id>.js) has none of them, its ground file has them in `h`
 * (city/<id>.g.js; gamekit-api/app/city_houses.py). The city (core.js setCity) and the street of Inicio (game/street.js cityData) put them
 * in with this one file, so both show the same houses. Data: © OpenStreetMap contributors.
 *   window.TzHouses = {
 *     add(C, G)  the houses of G at the END of C.B: no number that is there moves, they are in players' saves. One whose middle lies in
 *                the box of a block goes to that block's `more`, never to its `b`: duels, the levels' street, the giant and the album read
 *                `b`. Any other makes a block of its own at the end of C.K, without `pc`: nobody can play it. Each has more: 1.
 *                A town of the server has its courtyard houses among its own, and for them only the sides are told; one built before
 *                1.9.0 has them apart as C.h (towns.js more) and is its own G here. -> C
 *     of(k)      every house of a block: b, then more
 *     nest(C)    after the middles are known: b.holds = the houses in the courtyard of b, each of them .held (painted with b)
 *     addTurns, nestTurns: the same as generators, a little at each step (core.js, while the city opens)
 *     sides(b)   the numbers i of the sides b.p[i - 1] -> b.p[i] of a house in the order to paint them, or null = an outline without a
 *                courtyard: any order. Left out: the cut (a line walked there and back, nobody sees it); the courtyard's come first
 *   }
 *   b.cut[i], only on a house with a courtyard: what the side b.p[i - 1] -> b.p[i] is: 0 outer wall, 1 the cut, 2 courtyard wall */
(function (root) {
  'use strict';
  const at = (q) => q[0] * 100003 + q[1];
  // the ring p (its last point is its first) goes to a courtyard and comes back on the same line
  function cutOf(p) {
    const n = p.length, seen = new Set();
    let twice = false;
    for (let i = 1; i < n; i++) { const k = at(p[i]); if (seen.has(k)) { twice = true; break; } seen.add(k); }
    if (!twice) return null;
    const side = new Map(), cut = new Uint8Array(n);
    for (let i = 1; i < n; i++) side.set(at(p[i - 1]) + ' ' + at(p[i]), i);
    let deep = 0, any = false;
    for (let i = 1; i < n; i++) {
      const back = side.get(at(p[i]) + ' ' + at(p[i - 1]));
      if (back) { cut[i] = 1; any = true; deep += back > i ? 1 : -1; } else if (deep > 0) cut[i] = 2;
    }
    return any ? cut : null;
  }
  function middle(p) {
    let a = 0, x = 0, y = 0;
    for (let i = 1; i < p.length; i++) { const c = p[i - 1][0] * p[i][1] - p[i][0] * p[i - 1][1]; a += c; x += (p[i - 1][0] + p[i][0]) * c; y += (p[i - 1][1] + p[i][1]) * c; }
    return a ? [x / (3 * a), y / (3 * a)] : p[0];
  }
  // the smallest block that has this point in its box
  function blockAt(K, x, y) {
    let best = null, size = 1e12;
    for (const k of K) {
      const s = (k.x1 - k.x0) * (k.y1 - k.y0);
      if (!k.more1 && x > k.x0 && x < k.x1 && y > k.y0 && y < k.y1 && s < size) { best = k; size = s; }
    }
    return best;
  }
  function own(C, p, n) {
    const xs = p.map((q) => q[0]), ys = p.map((q) => q[1]);
    C.K.push({ b: [n], x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys), more1: 1 });
  }
  function* addTurns(C, G) {
    if (!C || !C.B || !C.K) return C;
    if (C.ll) { let n = 0; for (const b of C.B) { const c = b && b.p && b.p.length > 8 && cutOf(b.p); if (c) b.cut = c; if ((++n & 63) === 0) yield; } }   // only a town of the server says where it is
    if (!G || !Array.isArray(G.h) || C.more) return C;
    C.more = 1;                         // once, whoever asks again
    for (const h of G.h) {
      if (h.length < 7) continue;
      const p = [];
      for (let i = 1; i + 1 < h.length; i += 2) p.push([h[i] / 10, h[i + 1] / 10]);
      p.push([p[0][0], p[0][1]]);
      const b = { h: h[0] / 10, p, more: 1 }, cut = cutOf(p), m = middle(p), k = blockAt(C.K, m[0], m[1]), n = C.B.push(b) - 1;
      if (cut) b.cut = cut;
      if (k) (k.more || (k.more = [])).push(n); else own(C, p, n);
      if ((n & 15) === 0) yield;
    }
    return C;
  }
  // a house that stands in another's courtyard: the painter draws it with that one, between its courtyard's walls and its roof
  function* nestTurns(C) {
    const all = C.B.filter((b) => b && b.k && b.p && b.m);
    let n = 0;
    for (const b of all) { b.holds = null; b.held = false; }
    for (const a of all) {
      if (!a.cut) continue;
      const l = [];
      for (let i = 1; i < a.p.length; i++) if (a.cut[i] === 2) l.push([a.p[i - 1], a.p[i]]);
      if (!l.length) continue;
      const xs = l.map((s) => s[0][0]), ys = l.flatMap((s) => [s[0][1], s[1][1]]), x1 = Math.max(...xs, ...l.map((s) => s[1][0])), y0 = Math.min(...ys), y1 = Math.max(...ys);
      for (const b of all) {
        if (b === a || b.held || b.cut) continue;
        const x = b.m[0], y = b.m[1];
        if (x > x1 || y < y0 || y > y1) continue;   // nearly all of them
        let inn = false;
        for (const [p, q] of l) if (p[1] > y !== q[1] > y && x < (q[0] - p[0]) * (y - p[1]) / (q[1] - p[1]) + p[0]) inn = !inn;
        if (inn) { b.held = true; (a.holds || (a.holds = [])).push(b); }
      }
      if ((++n & 15) === 0) yield;
    }
  }
  const of = (k) => (k.more ? (k.b || []).concat(k.more) : k.b || []);
  function sides(b) {
    if (!b.cut) return null;
    if (!b.sides) {
      b.sides = [];
      for (const w of [2, 0]) for (let i = 1; i < b.cut.length; i++) if (b.cut[i] === w) b.sides.push(i);
    }
    return b.sides;
  }
  const whole = (f) => (...a) => { const g = f(...a); let r = g.next(); while (!r.done) r = g.next(); return r.value; };
  root.TzHouses = { add: whole(addTurns), addTurns, of, sides, nest: whole(nestTurns), nestTurns };
})(window);
