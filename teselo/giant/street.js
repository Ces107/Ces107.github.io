// Any street of any city: from the building the player tapped, the houses of its street in order and the line down the
// middle of the road. The map has buildings and no roads, so the road is found as the free space between two rows of fronts.
// A house here is [height, x, y, x, y ...] in metres of the map, with the last point not repeated.
// The long pieces of work are generators (their names end in G): the page gives them a few milliseconds at a time.
const StreetLib = (() => {
  'use strict';
  const START = [-37, -358], CELL = 40;   // where the street of the giant begins on stage; the squares that sort the walls
  const cl = (x, a, b) => Math.min(b, Math.max(a, x)), r1 = (v) => Math.round(v * 10) / 10, far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const whole = (g) => { let r = g.next(); while (!r.done) { r = g.next(); } return r.value; };
  function flat(b) {
    const p = b.p, n = p.length, last = n > 1 && far(p[0], p[n - 1]) < 0.05 ? n - 1 : n, o = [Math.max(3, r1(+b.h || 6))];
    for (let i = 0; i < last; i++) { o.push(r1(p[i][0]), r1(p[i][1])); }
    return o;
  }
  function* flatsG(B) {
    const R = [];
    let n = 0;
    for (const b of B) {
      const r = flat(b);
      if (r.length >= 7) { R.push(r); }
      if (n++ % 200 === 199) { yield; }
    }
    return R;
  }

  // ---------- which buildings can be part of a body
  function shapely(h, most, least, room = 24) {
    const k = Math.cbrt(h.vol) || 1;
    return h.area > room && Math.max(h.w, h.d, h.h) / k <= most && Math.min(h.w, h.d, h.h) / k >= least && h.area / (h.w * h.d || 1) > 0.42;
  }

  const LEAST = 900;   // the usual house is never smaller; less than this only when a hamlet's houses are cut into small parts
  const usable = (h, m, loose) => shapely(h, loose ? 2.7 : 2.15, loose ? 0.3 : 0.42, m < LEAST ? 9 : 24) && h.vol >= m / (loose ? 9 : 4.5) && h.vol <= m * (loose ? 5 : 3);
  function typical(H, at) {   // the usual volume of a house around here
    const v = H.filter((h) => h.area > 40 && h.area < 900 && shapely(h, 2.3, 0.4)).map((h) => [far(h.c, at), h.vol]).sort((a, b) => a[0] - b[0]).slice(0, 60).map((x) => x[1]).sort((a, b) => a - b);
    return v.length < 8 ? 6000 : cl(v[v.length >> 1], LEAST, 14000);
  }
  const around = (C, mine, reach) => { let n = 0; for (const h of C.H) { if (usable(h, C.m) && far(h.c, mine.c) < reach) { n++; } } return n; };
  const byAt = (C) => (a, b) => far(a.c, C.at) - far(b.c, C.at);
  const nearestOf = (C, ok) => { let b = null; for (const h of C.H) { if (ok(h) && (!b || far(h.c, C.at) < far(b.c, C.at))) { b = h; } } return b; };

  // ---------- a building as big as a whole block goes in as several parts of itself
  const sideFor = (h, m) => r1(cl(Math.sqrt(m / h.h), Math.max(m < LEAST ? 4 : 8, h.h * 0.5), Math.max(12, h.h * 2.3)));
  function clip(p, k, v, sign) {   // the part of p with sign * coordinate k <= sign * v
    const o = [];
    for (let i = 0; i < p.length; i++) {
      const a = p[i], b = p[(i + 1) % p.length], da = sign * (a[k] - v), db = sign * (b[k] - v);
      if (da <= 0) { o.push(a); }
      if (da * db < 0) { const t = da / (da - db); o.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
    }
    return o;
  }
  function inside(p, x, y) {
    let on = false;
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) { if ((p[i][1] > y) !== (p[j][1] > y) && x < (p[j][0] - p[i][0]) * (y - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) { on = !on; } }
    return on;
  }

  // ---------- the free space between the fronts
  function wallsOf(H) {   // every wall, in the squares it goes through -> metres of free way from a point
    const g = new Map();
    const put = (s) => {
      const u1 = Math.floor(Math.max(s[0], s[2]) / CELL), v0 = Math.floor(Math.min(s[1], s[3]) / CELL), v1 = Math.floor(Math.max(s[1], s[3]) / CELL);
      for (let u = Math.floor(Math.min(s[0], s[2]) / CELL); u <= u1; u++) {
        for (let v = v0; v <= v1; v++) { const k = u * 4096 + v; if (!g.has(k)) { g.set(k, []); } g.get(k).push(s); }
      }
    };
    for (const h of H) { h.p.forEach((a, i) => { const b = h.p[(i + 1) % h.p.length]; put([a[0], a[1], b[0], b[1]]); }); }
    return (x, y, dx, dy, most) => {
      let best = most; const ex = x + dx * most, ey = y + dy * most, u1 = Math.floor(Math.max(x, ex) / CELL), v0 = Math.floor(Math.min(y, ey) / CELL), v1 = Math.floor(Math.max(y, ey) / CELL);
      for (let u = Math.floor(Math.min(x, ex) / CELL); u <= u1; u++) {
        for (let v = v0; v <= v1; v++) { for (const s of g.get(u * 4096 + v) || []) { best = Math.min(best, hit(s, x, y, dx, dy)); } }
      }
      return best;
    };
  }
  function hit(s, x, y, dx, dy) {   // how far along the ray the wall stands
    const wx = s[2] - s[0], wy = s[3] - s[1], q = dx * wy - dy * wx;
    if (Math.abs(q) < 1e-9) { return Infinity; }
    const t = ((s[0] - x) * wy - (s[1] - y) * wx) / q, w = ((s[0] - x) * dy - (s[1] - y) * dx) / q;
    return t > 0 && w >= 0 && w <= 1 ? t : Infinity;
  }
  function march(free, x, y, vx, vy) {   // walks down the middle of the road until something stands in the way
    const out = []; let lost = 0;
    for (let i = 0; i < 52 && lost < 5; i++) {
      if (free(x, y, vx, vy, 8) < 8) { break; }
      const px = x, py = y; x += vx * 6; y += vy * 6;
      const l = free(x, y, vy, -vx, 34), r = free(x, y, -vy, vx, 34), open = (l < 34 ? 0 : 1) + (r < 34 ? 0 : 1);
      if (!open) { const k = cl((l - r) / 2, -1.4, 1.4); x += vy * k; y -= vx * k; }
      lost = open === 2 ? lost + 1 : 0;
      const d = Math.hypot(x - px, y - py) || 1; vx = vx * 0.7 + (x - px) / d * 0.3; vy = vy * 0.7 + (y - py) / d * 0.3;
      const n = Math.hypot(vx, vy); vx /= n; vy /= n; out.push([x, y]);
    }
    return out;
  }
  function along(line, x, y) {   // [distance to the line, metres along it]
    let b = 1e9, at = 0, s = 0;
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1], dx = line[i][0] - a[0], dy = line[i][1] - a[1], l = Math.hypot(dx, dy) || 1e-6, u = cl(((x - a[0]) * dx + (y - a[1]) * dy) / l / l, 0, 1), d = Math.hypot(x - a[0] - u * dx, y - a[1] - u * dy);
      if (d < b) { b = d; at = s + u * l; }
      s += l;
    }
    return [b, at];
  }
  const near = (line, h, most = 1e9) => {
    let b = along(line, h.c[0], h.c[1])[0];
    if (b - Math.hypot(h.w, h.d) / 2 > most) { return b; }
    for (const q of h.p) { b = Math.min(b, along(line, q[0], q[1])[0]); }
    return b;
  };
  function* frontsG(line, half, N, ok) {   // the houses that stand on this road
    const L = []; let n = 0;
    for (const h of N) { if (ok(h) && near(line, h, half + 5) <= half + 5) { L.push(h); } if (n++ % 60 === 59) { yield; } }
    return L;
  }
  function* roadsG(H, mine) {   // one possible street for every front of the house
    const free = wallsOf(H), out = [], p = mine.p, fronts = p.map((a, i) => [a, p[(i + 1) % p.length]]).map(([a, b]) => ({ a, b, l: far(a, b) })).filter((e) => e.l >= 3.5).sort((x, y) => y.l - x.l).slice(0, 8);
    for (const { a, b, l } of fronts) {
      yield;
      const tx = (b[0] - a[0]) / l, ty = (b[1] - a[1]) / l, mx = (a[0] + b[0]) / 2 + ty * 0.3, my = (a[1] + b[1]) / 2 - tx * 0.3, g = free(mx, my, ty, -tx, 45);
      if (g < 3) { continue; }
      const half = g >= 45 ? 8 : g / 2, x = mx + ty * half, y = my - tx * half, line = [...march(free, x, y, -tx, -ty).reverse(), [x, y], ...march(free, x, y, tx, ty)];
      if (line.length > 3) { out.push({ line, half: Math.min(half, 16), front: l }); }
    }
    return out;
  }

  // ---------- from the map to the stage
  function middle(R) {
    let x = 0, y = 0; for (const r of R) { x += r[1] / R.length; y += r[2] / R.length; }
    const d = R.map((r) => Math.hypot(r[1] - x, r[2] - y)).sort((a, b) => a - b);
    return { c: [x, y], r: d[Math.floor(d.length * 0.9)] || 300 };
  }
  const move = (raw, T) => { const o = [r1(raw[0] * T.f)]; for (let i = 1; i < raw.length; i += 2) { const q = T.at(raw[i], raw[i + 1]); o.push(q[0], q[1]); } return o; };
  function* moveG(R, T) {   // many of them
    const out = [];
    for (const r of R) { if (out.push(move(r, T)) % 200 === 0) { yield; } }
    return out;
  }

  // ---------- the line of the road, only where the houses are and without its small corners
  function stretch(line, own) {
    const a = own[0].s - 8, b = Math.max(own[own.length - 1].s + 8, a + 60), L = []; let s = 0;
    for (let i = 0; i < line.length; i++) {
      if (i) { s += far(line[i], line[i - 1]); }
      if (s >= a && s <= b) { L.push([...line[i]]); }
    }
    return L.length > 3 ? L : line.map((q) => [...q]);
  }
  function straight(road, own, mine) {   // where the road is very short or turns back on itself, the houses stand along a straight one
    const k = road.reduce((o, q, i) => (far(q, mine.c) < far(road[o], mine.c) ? i : o), 0), e = road[Math.max(0, k - 3)], g = road[Math.min(road.length - 1, k + 3)], end = road[road.length - 1], chord = far(road[0], end);
    let arc = 0; for (let i = 1; i < road.length; i++) { arc += far(road[i], road[i - 1]); }
    const u = chord > arc * 0.8 ? [road[0], end] : [e, g], l = far(u[0], u[1]) || 1, d = [(u[1][0] - u[0][0]) / l, (u[1][1] - u[0][1]) / l], o = road[k], S = own.map((h) => (h.c[0] - o[0]) * d[0] + (h.c[1] - o[1]) * d[1]), lo = Math.min(...S) - 8, hi = Math.max(...S) + 8;
    if (chord >= arc * 0.8 && chord >= (hi - lo) * 0.7) { return road; }
    return Array.from({ length: 13 }, (_, i) => { const v = lo + (hi - lo) * i / 12; return [o[0] + d[0] * v, o[1] + d[1] * v]; });
  }
  function roadOf(line, own, mine) {
    const road = straight(stretch(line, own), own, mine);
    for (let k = 0; k < 3; k++) { for (let i = 1; i < road.length - 1; i++) { for (const e of [0, 1]) { road[i][e] = (road[i - 1][e] + road[i][e] * 2 + road[i + 1][e]) / 4; } } }
    return road.filter((_, i) => i % 3 === 0 || i === road.length - 1).map((q) => q.map(r1));
  }

  function touches(raw, O) {
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (let i = 1; i < raw.length; i += 2) { x0 = Math.min(x0, raw[i]); x1 = Math.max(x1, raw[i]); y0 = Math.min(y0, raw[i + 1]); y1 = Math.max(y1, raw[i + 1]); }
    return O.some((o) => o.c[0] > x0 && o.c[0] < x1 && o.c[1] > y0 && o.c[1] < y1);
  }
  const isIn = (O, c) => O.some((o) => far(o.c, c) < 0.8);   // one of these houses stands there
  function* cityG(B, f) { const R = yield* flatsG(B), M = middle(R); return { f, R, mid: [0, 0], r: M.r * f, at: (x, y) => [(x - M.c[0]) * f, (y - M.c[1]) * f] }; }
  function* middleG(B, own) { return middle(B.length ? yield* flatsG(B) : own); }

  // Y: where the houses go in the body (layout.js)
  return function lib(Y) {
    const NEED = Y.SLOTS.length, UNIT = 113;   // the houses of a giant and its size on stage
    function cut(h, side) {
      const nx = Math.max(1, Math.round(h.w / side)), ny = Math.max(1, Math.round(h.d / side));
      if (nx * ny < 2 || nx * ny > 900) { return []; }
      const c = Math.cos(h.t), s = Math.sin(h.t), P = h.p.map((q) => { const x = q[0] - h.c[0], y = q[1] - h.c[1]; return [x * c + y * s, y * c - x * s]; }), out = [];
      const piece = (q) => {
        const raw = [h.h];
        for (const z of q) { const x = r1(h.c[0] + z[0] * c - z[1] * s), y = r1(h.c[1] + z[0] * s + z[1] * c), n = raw.length; if (n < 3 || Math.hypot(raw[n - 2] - x, raw[n - 1] - y) > 0.3) { raw.push(x, y); } }
        if (raw.length < 7) { return; }
        const k = Y.house(raw);
        if (k.area > 4) { out.push(Object.assign(k, { raw, side })); }
      };
      for (let i = 0; i < nx; i++) {
        const x0 = -h.w / 2 + h.w * i / nx, col = clip(clip(P, 0, x0, -1), 0, x0 + h.w / nx, 1);
        for (let j = 0; j < ny && col.length > 2; j++) {
          const y0 = -h.d / 2 + h.d * j / ny, q = clip(clip(col, 1, y0, -1), 1, y0 + h.d / ny, 1);
          if (q.length > 2) { piece(q); }
        }
      }
      return out;
    }

    // ---------- the choice, step by step. C: { H: the houses as they are now, at: where the player tapped, m: the usual volume }
    const split = (C, h) => { const q = cut(h, sideFor(h, C.m)); if (q.length) { C.H = [...C.H.filter((x) => x !== h), ...q]; } };
    function* surveyG(B, tapped) {
      const H = []; let n = 0;
      for (const b of B) {
        const raw = flat(b);
        if (raw.length >= 7) { H.push(Object.assign(Y.house(raw), { raw, side: 0 })); }
        if (n++ % 24 === 23) { yield; }
      }
      if (!H.length) { return null; }
      const mid = [0, 0]; for (const h of H) { mid[0] += h.c[0] / H.length; mid[1] += h.c[1] / H.length; }
      const at = tapped && tapped.area > 0 ? tapped.c : mid; yield;
      return { H, at, m: typical(H, at) };
    }
    function mineOf(C) {   // the tapped house, or the nearest one that can be in a body
      const fits = (h) => usable(h, C.m, true), first = nearestOf(C, () => true);
      if (!fits(first) && (C.small || first.area > 500 || first.vol > C.m * 5)) { split(C, first); }
      const mine = nearestOf(C, fits); if (mine) { return mine; }
      for (const h of [...C.H].sort(byAt(C)).slice(0, 12)) { split(C, h); }
      return nearestOf(C, fits);
    }
    function* enoughG(C, mine) {   // too few houses around: the big buildings go in as parts
      const want = NEED + 6, count = (reach) => around(C, mine, reach);
      if (count(170) >= want) { return; }
      for (const h of C.H.filter((x) => !usable(x, C.m) && x.vol > C.m * 1.5 && x !== mine).sort(byAt(C))) {
        if (count(170) >= want || (far(h.c, C.at) > 260 && count(400) >= want)) { return; }
        split(C, h); yield;
      }
    }
    function* streetG(C, mine) {
      const ok = (h) => h === mine || usable(h, C.m), N = C.H.filter((h) => far(h.c, mine.c) < 380); let best = null;
      for (const w of yield* roadsG(N, mine)) {
        const L = yield* frontsG(w.line, w.half, N, ok), v = Math.min(L.length, NEED + 4) + Math.min(6, w.front * 0.25);
        if (!best || v > best.v) { best = { v, L, line: w.line }; }
      }
      if (!best) { const c = Math.cos(mine.t), s = Math.sin(mine.t), o = [mine.c[0] - s * (mine.d / 2 + 5), mine.c[1] + c * (mine.d / 2 + 5)]; best = { L: [mine], line: [-90, -45, 0, 45, 90].map((k) => [o[0] + c * k, o[1] + s * k]) }; }
      if (!best.L.includes(mine)) { best.L.push(mine); }
      return best;
    }
    function nearestRun(own, mine) {   // a long street: the houses in a row that stand closest together, mine about the middle
      const i = own.indexOf(mine); let b = null;
      for (let k = Math.max(0, i - NEED + 1); k <= i && k + NEED <= own.length; k++) { const v = own[k + NEED - 1].s - own[k].s + Math.abs(i - k - NEED / 2) * 2; if (!b || v < b.v) { b = { v, k }; } }
      return own.slice(b.k, b.k + NEED);
    }
    function* behindG(C, own, mine, line, loose) {   // a short street: the houses behind it come too
      const more = []; let n = 0;
      for (const h of C.H) {
        if (n++ % 60 === 59) { yield; }
        if (own.includes(h) || !usable(h, C.m, loose)) { continue; }
        h.s = along(line, h.c[0], h.c[1])[1]; more.push([near(line, h) + 0.3 * Math.abs(h.s - mine.s) + 0.5 * far(h.c, mine.c), h]);
      }
      more.sort((a, b) => a[0] - b[0]);
      return [...own, ...more.slice(0, NEED - own.length).map((x) => x[1])];
    }
    function* pickG(B, block) {   // block = place of the tapped building in B
      let r = null;
      for (const part of [1, 0.4, 0.15, 0.06, 0.02]) { r = yield* tryG(B, block, part); if (r.few === undefined) { break; } }   // a hamlet: its few houses give more and smaller parts each
      return r;
    }
    function* tryG(B, block, part) {
      const tapped = B[block] ? Y.house(flat(B[block])) : null, C = yield* surveyG(B, tapped); if (!C) { return { few: 0 }; }
      C.m *= part; C.small = part < 1;
      const mine = mineOf(C); if (!mine) { return { few: 0 }; }
      const moved = !!tapped && !inside(tapped.p, mine.c[0], mine.c[1]) && far(mine.c, C.at) > 6;
      yield; yield* enoughG(C, mine);
      const best = yield* streetG(C, mine), line = best.line;
      for (const h of best.L) { h.s = along(line, h.c[0], h.c[1])[1]; }
      let own = best.L.sort((a, b) => a.s - b.s);
      if (own.length > NEED) { own = nearestRun(own, mine); }
      for (const loose of [false, true]) { if (own.length < NEED) { own = yield* behindG(C, own, mine, line, loose); } }
      if (own.length < NEED) { return { few: own.length }; }
      own.sort((a, b) => a.s - b.s);
      return { own: own.map((h) => h.raw), cut: own.map((h) => h.side), mine: own.indexOf(mine), line: roadOf(line, own, mine), moved, street: best.L.length };
    }

    // ---------- what is left of the city once the houses have gone. Works from the saved street too
    function partsLeft(raw, O, cuts, same) {
      const h = Y.house(raw); if (same(h.c)) { return []; }
      const k = O.findIndex((o, i) => cuts[i] && inside(h.p, o.c[0], o.c[1])); if (k < 0) { return [raw]; }
      return cut(h, cuts[k]).filter((q) => !same(q.c)).map((q) => q.raw);
    }
    function* restG(B, own, cuts) {
      const O = own.map((r) => Y.house(r)), out = [], same = (c) => isIn(O, c); let n = 0;
      for (const raw of yield* flatsG(B)) {
        if (touches(raw, O)) { out.push(...partsLeft(raw, O, cuts, same)); } else { out.push(raw); }
        if (n++ % 80 === 79) { yield; }
      }
      return out;
    }

    // ---------- from the map to the stage: every giant is drawn the same size, so the city is what grows or shrinks
    function stageOf(st, M) {   // the street lies from right to left and the city, whose middle is M, is on the near side
      const S = Y.scaleOf(st.own.map((r) => Y.house(r))), f = UNIT / S, L = [...st.line]; let a = L[0], b = L[L.length - 1];
      const turn = () => Math.PI - Math.atan2(b[1] - a[1], b[0] - a[0]), z = (t) => (M.c[0] - a[0]) * Math.sin(t) + (M.c[1] - a[1]) * Math.cos(t);
      if (z(turn()) < 0) { L.reverse(); a = L[0]; b = L[L.length - 1]; }
      const t = turn(), c = Math.cos(t) * f, s = Math.sin(t) * f, T = { f, S, at: (x, y) => [START[0] + (x - a[0]) * c - (y - a[1]) * s, START[1] + (x - a[0]) * s + (y - a[1]) * c] };
      return Object.assign(T, { line: L.map((q) => T.at(q[0], q[1])), mid: T.at(M.c[0], M.c[1]), r: M.r * f });
    }
    return { NEED, UNIT, pick: (B, block) => whole(pickG(B, block)), pickG, restG, stageOf, cityG, middleG, move, moveG };
  };
})();
if (typeof module !== 'undefined') { module.exports = StreetLib; }
