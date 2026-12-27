// Teselo 1.9.0 «Ciudad», the city in real light: its shapes. Houses with walls, cornices, roofs of tile round a terrace; and one mesh for each small thing
// (trees, cars, lamps, chimneys, bulbs), drawn many times. Pure arithmetic: no canvas, no graphics context.
// M.light.city = { houses(C), ground(C), place(C): generators, a little work at each step, so the page never stops }.
(function () {
  'use strict';
  const M = window.M;
  if (!M) return;
  const LT = M.light = M.light || {};
  const rnd = (a, b) => LT.face.rnd(a, b);
  const area2 = (p) => { let a = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += p[i][0] * q[1] - q[0] * p[i][1]; } return a; };

  // ---------------- polygons ----------------
  // ear clipping; p = open ring -> indices of its triangles, turning as the ring does
  /* a ring with several courtyards can get stuck half way: where three of its ways meet in one corner the data walks them in an order that crosses
     itself. Then once more: the ways of each such corner in their order round it, the cuts opened by a hair */
  // keep: a corner in a straight line gets its flat triangle too: a closed solid needs it (game/table-worker.js)
  function tri(p, keep) {
    const A = Math.abs(area2(p)) || 1, off = (l) => { let a = 0; for (let i = 0; i < l.length; i += 3) a += Math.abs(area2([p[l[i]], p[l[i + 1]], p[l[i + 2]]])); return Math.abs(a / A - 1); };
    const l = earsOf(p, keep), o = off(l);
    if (o < 0.01 || p.length < 8) return l;
    const sg = area2(p) > 0 ? 1 : -1, n = p.length, way = (a, b) => Math.atan2((p[b][1] - p[a][1]) * sg, p[b][0] - p[a][0]);
    let ix = p.map((q, i) => i);
    for (let v = 0; v < n; v++) {
      const at = [];
      ix.forEach((i, k) => { if (same(p[i], p[v])) at.push(k); });
      if (at.length < 3 || ix[at[0]] !== v) continue;
      const from = way(v, ix[(at[0] + n - 1) % n]), loops = at.slice(1).map((e, k) => ix.slice(at[k], e)), turn = (q) => { if (q.length < 2) return 0; const t = (from - way(v, q[1])) % 6.283185; return t < 0 ? t + 6.283185 : t; };
      loops.sort((a, b) => turn(a) - turn(b));
      ix = [...ix.slice(0, at[0]), ...loops.flat(), ...ix.slice(at[at.length - 1])];
    }
    const open = ix.map((i, k) => {
      const q = p[i];
      if (!p.some((w, j) => j !== i && same(w, q))) return q;
      const a = p[ix[(k + n - 1) % n]], c = p[ix[(k + 1) % n]], u = Math.hypot(q[0] - a[0], q[1] - a[1]) || 1, w = Math.hypot(c[0] - q[0], c[1] - q[1]) || 1;
      return [q[0] - ((q[1] - a[1]) / u + (c[1] - q[1]) / w) * sg * 0.01, q[1] + ((q[0] - a[0]) / u + (c[0] - q[0]) / w) * sg * 0.01];
    }), m = earsOf(open, keep).map((k) => ix[k]);
    return off(m) < o ? m : l;
  }
  function earsOf(p, keep) {
    const n = p.length, l = [], out = [], sg = area2(p) > 0 ? 1 : -1, cr = (a, b, c) => ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) * sg;
    for (let i = 0; i < n; i++) l.push(i);
    let on = 0;                         // a hair over 0 once no other ear is left: a corner may lie on the ear's edge (both ways of the cut to a courtyard)
    for (let guard = n * n; l.length > 3 && guard > 0; guard--) {
      let cut = false;
      for (let i = 0; i < l.length; i++) {
        const ia = l[(i + l.length - 1) % l.length], ib = l[i], ic = l[(i + 1) % l.length], a = p[ia], b = p[ib], c = p[ic], k = cr(a, b, c);
        if (k <= 1e-9) { if (k > -1e-9) { if (keep) out.push(ia, ib, ic); l.splice(i, 1); cut = true; break; } continue; }
        if (l.some((j) => j !== ia && j !== ib && j !== ic && cr(a, b, p[j]) >= on && cr(b, c, p[j]) >= on && cr(c, a, p[j]) >= on && !same(p[j], a) && !same(p[j], b) && !same(p[j], c))) continue;
        out.push(ia, ib, ic); l.splice(i, 1); cut = true; break;
      }
      if (!cut) { if (on) break; on = 1e-3; } else on = 0;
    }
    if (l.length === 3) out.push(...l);
    return out;
  }
  const same = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) < 1e-6;
  // the open ring p with each side moved inwards by its own d (negative: outwards); null when it folds
  function move(p, d, sg) {
    const n = p.length, out = [], nx = [], ny = [];
    for (let i = 0; i < n; i++) { const a = p[i], b = p[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; nx.push(-(b[1] - a[1]) / l * sg); ny.push((b[0] - a[0]) / l * sg); }
    for (let i = 0; i < n; i++) {
      const h = (i + n - 1) % n, k = nx[h] * ny[i] - ny[h] * nx[i];
      if (Math.abs(k) < 0.17) { const m = Math.abs(d[h]) > Math.abs(d[i]) ? h : i; out.push([p[i][0] + nx[m] * d[m], p[i][1] + ny[m] * d[m]]); continue; }
      const a = (d[h] * ny[i] - d[i] * ny[h]) / k, b = (nx[h] * d[i] - nx[i] * d[h]) / k;   // where the two moved sides meet
      out.push([p[i][0] + a, p[i][1] + b]);
    }
    const big = Math.max(...d.map(Math.abs));
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      if ((out[j][0] - out[i][0]) * (p[j][0] - p[i][0]) + (out[j][1] - out[i][1]) * (p[j][1] - p[i][1]) < -1e-6) return null;
      if (Math.hypot(out[i][0] - p[i][0], out[i][1] - p[i][1]) > big * 2.6 + 0.01) return null;
    }
    if (area2(out) * sg <= 0 || crossed(out)) return null;
    return out;
  }
  function crossed(p) {
    const n = p.length, o = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const a = p[i], b = p[(i + 1) % n], c = p[j], d = p[(j + 1) % n];
      if (o(a, b, c) * o(a, b, d) < -1e-9 && o(c, d, a) * o(c, d, b) < -1e-9) return true;
    }
    return false;
  }

  // ---------------- the houses ----------------
  /* a vertex, 40 bytes: x, y, share of the house's height, metres over that | u, v, house, stuff | normal (3 bytes) | colour (4 bytes)
     stuff: 0 wall, 1 sloped roof, 2 flat roof or terrace, 3 trim (cornice, parapet), 4 gable: bare wall, 5 the top storey that stands back
     u of a trim: 0 plain, 1 the edge of a roof (whose it is), 2 the same on the outer edge of its block; v: 0 its outer line .. 1 its inner one, -1 upright */
  const WALL = 0, SLOPE = 1, DECK = 2, TRIM = 3, GABLE = 4, ATTIC = 5, F = 9;
  function Sink() {
    let cap = 1 << 17, buf = new ArrayBuffer(cap * F * 4), f = new Float32Array(buf), b = new Int8Array(buf), n = 0;
    const idx = [], low = [];   // low: without cornices and parapets, for who sees the whole city at once
    return {
      fine: false,
      get n() { return n; },
      v(x, y, zf, zo, u, w, house, stuff, nx, ny, nz) {
        if (n >= cap) { cap *= 2; const o = new Float32Array(cap * F); o.set(f); buf = o.buffer; f = o; b = new Int8Array(buf); }
        const i = n * F;
        f[i] = x; f[i + 1] = y; f[i + 2] = zf; f[i + 3] = zo; f[i + 4] = u; f[i + 5] = w; f[i + 6] = house; f[i + 7] = stuff;
        const k = i * 4 + 32; b[k] = nx * 127; b[k + 1] = ny * 127; b[k + 2] = nz * 127;
        return n++;
      },
      get at() { return idx.length; },
      get lowAt() { return low.length; },
      t(a, c, d) { idx.push(a, c, d); if (!this.fine) low.push(a, c, d); },
      // four corners, each [x, y, zf, zo, u, v]; the normal is given or comes from them
      quad(a, c, d, e, house, stuff, N) {
        const z = (q) => q[2] * 20 + q[3], u = [d[0] - a[0], d[1] - a[1], z(d) - z(a)], w = [e[0] - c[0], e[1] - c[1], z(e) - z(c)];
        let m = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
        const l = Math.hypot(...m) || 1, back = !!N && m[0] * N[0] + m[1] * N[1] + m[2] * N[2] < 0;   // turned the wrong way for the side it shows
        m = N || m.map((q) => q / l);
        const i = [a, c, d, e].map((q) => this.v(q[0], q[1], q[2], q[3], q[4] || 0, q[5] || 0, house, stuff, ...m));
        if (back) { this.t(i[0], i[2], i[1]); this.t(i[0], i[3], i[2]); } else { this.t(i[0], i[1], i[2]); this.t(i[0], i[2], i[3]); }
      },
      // the two lists one after the other: low begins at `full`
      done() { const all = new Uint32Array(idx.length + low.length); all.set(idx); all.set(low, idx.length); return { vert: new Float32Array(buf, 0, n * F), n, idx: all, full: idx.length }; },
    };
  }
  const key = (a, b) => a[0] + ' ' + a[1] + ' ' + b[0] + ' ' + b[1];
  function openRing(b) {
    const p = [];
    for (const q of b.p) if (!p.length || !same(p[p.length - 1], q)) p.push(q);
    if (p.length > 1 && same(p[0], p[p.length - 1])) p.pop();
    return p;
  }
  // how many of a city's roofs are of tile, by what its roofs are like (share of 1)
  const TILED = { ES: 0.66, PT: 0.8, MX: 0.16, AR: 0.2, CL: 0.3, PE: 0.12, CO: 0.45, EC: 0.4, UY: 0.2, VE: 0.3, BR: 0.4, CU: 0.35, CR: 0.35, GT: 0.4, PY: 0.45, BO: 0.4 };
  // metres from a point to a closed line
  function toLine(l, x, y) {
    let d = 1e9;
    for (let i = 0; i < l.length; i++) { const a = l[i], b = l[(i + 1) % l.length], dx = b[0] - a[0], dy = b[1] - a[1], u = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1))); d = Math.min(d, Math.hypot(a[0] + dx * u - x, a[1] + dy * u - y)); }
    return d;
  }
  /* o.tone = 0..5, the shade of its roof: never the one of a house that touches it. Only looks at houses of its own block and nearer than a wall's width */
  function tones(list) {
    const by = new Map();
    for (const o of list) { o.bb = [1e9, 1e9, -1e9, -1e9]; for (const q of o.p) o.bb = [Math.min(o.bb[0], q[0]), Math.min(o.bb[1], q[1]), Math.max(o.bb[2], q[0]), Math.max(o.bb[3], q[1])]; const k = o.b.k.i; if (!by.has(k)) by.set(k, []); by.get(k).push(o); }
    for (const l of by.values()) for (const [i, o] of l.entries()) {
      const used = new Set(), first = Math.floor(rnd(Math.trunc(Math.abs(o.b.m[0] * 5.1 + o.b.m[1] * 9.7)), 61) * 6);
      for (let j = 0; j < i; j++) { const q = l[j].bb, a = o.bb; if (q[0] - a[2] < 1.2 && a[0] - q[2] < 1.2 && q[1] - a[3] < 1.2 && a[1] - q[3] < 1.2) used.add(l[j].tone); }
      o.tone = first;
      for (let t = 0; t < 6; t++) if (!used.has((first + t) % 6)) { o.tone = (first + t) % 6; break; }
    }
  }
  /* houses near each other lie together in the list of corners: cells = [{ from, n, lf, ln (the same in `low`), x0, y0, x1, y1, h }], and only the cells in view are drawn */
  const CELL = 100;
  function* houses(C, cc) {
    const S = Sink(), at = new Map(), list = [], share = TILED[cc] === undefined ? 0.4 : TILED[cc];
    C.B.forEach((b) => { if (!b || !b.k || !b.p || b.p.length < 4) return; const p = openRing(b); if (p.length < 3) return; const o = { b, p, i: 0, cell: Math.floor(b.m[1] / CELL) * 4096 + Math.floor(b.m[0] / CELL) }; list.push(o); for (let i = 0; i < p.length; i++) at.set(key(p[i], p[(i + 1) % p.length]), o); });
    list.sort((a, b) => a.cell - b.cell);
    tones(list); yield;
    const cells = [], hulls = new Map(), hull = (i) => { if (!hulls.has(i)) hulls.set(i, ringOf(M.look && M.look.hullOf ? M.look.hullOf(i) : [], 0, 1)); return hulls.get(i); };
    let c = null;
    for (const [i, o] of list.entries()) {
      o.i = i;
      if (!c || c.id !== o.cell) { c = { id: o.cell, from: S.at, n: 0, lf: S.lowAt, ln: 0, x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9, h: 0 }; cells.push(c); }
      o.hull = o.b.k.pc ? hull(o.b.k.i) : null;
      house(S, o, at, share);
      c.n = S.at - c.from; c.ln = S.lowAt - c.lf; c.h = Math.max(c.h, o.b.h * 2.3 + 6);
      for (const q of o.p) { c.x0 = Math.min(c.x0, q[0] - 1); c.x1 = Math.max(c.x1, q[0] + 1); c.y0 = Math.min(c.y0, q[1] - 1); c.y1 = Math.max(c.y1, q[1] + 1); }
      if (i % 3 === 2) yield;
    }
    for (const o of list) delete o.hull;
    yield;
    return { ...S.done(), list, cells };
  }
  const edges = (o, p, joined) => p.map((q, i) => { if (joined[i]) return 0; const t = p[(i + 1) % p.length]; return o.hull && o.hull.length > 2 && toLine(o.hull, (q[0] + t[0]) / 2, (q[1] + t[1]) / 2) < 1.4 ? 2 : 1; });
  function house(S, o, at, share) {
    const { p, b, i: id } = o, a = area2(p), sg = a > 0 ? 1 : -1, n = p.length, m2 = Math.abs(a) / 2;
    const seed = Math.trunc(Math.abs(b.m[0] * 7.3 + b.m[1] * 13.1)) + n;
    o.seed = seed; o.m2 = m2; o.deck = 0; o.tiled = false;
    // sides that another house shares: no cornice there, and the roof goes on to the next one
    // a house round a courtyard (mundo/houses.js) is one ring that walks to the courtyard and back on the same line: nothing stands on that line
    const cut = o.cut = p.map((q, i) => at.get(key(p[(i + 1) % n], q)) === o), court = cut.includes(true);
    const joined = p.map((q, i) => { if (cut[i]) return true; const t = at.get(key(p[(i + 1) % n], q)) || at.get(key(q, p[(i + 1) % n])); return !!t && t !== o; });
    // whose the roof is runs along its open sides; the white line only along those that are the block's own outline
    const edge = edges(o, p, joined);
    for (let i = 0; i < n; i++) {
      const c = p[i], d = p[(i + 1) % n], l = Math.hypot(d[0] - c[0], d[1] - c[1]) || 1, N = [(d[1] - c[1]) / l * sg, -(d[0] - c[0]) / l * sg, 0];
      if (cut[i]) continue;
      const A = [c[0], c[1], 0, -0.6, 0, l], B = [d[0], d[1], 0, -0.6, l, l], Bt = [d[0], d[1], 1, 0, l, l], At = [c[0], c[1], 1, 0, 0, l];
      if (sg > 0) S.quad(B, A, At, Bt, id, WALL, N); else S.quad(A, B, Bt, At, id, WALL, N);
    }
    const tiled = !b.k.lm && m2 > 26 && rnd(seed, 77) < share, hang = p.map((q, i) => (joined[i] ? 0 : tiled ? -0.62 : -0.3)), rim = move(p, hang, sg) || p;
    const top = tiled ? 0.12 : 0.75, low = tiled ? -0.42 : -0.55;
    if (rim !== p) {
      S.fine = true;
      ringWall(S, rim, joined, sg, id, low, top, TRIM, edge);
      ringFlat(S, p, rim, joined, sg, id, low, -1);
      S.fine = false;
    } else ringWall(S, p, cut, sg, id, 0, top, TRIM, edge);
    if (tiled && slopes(S, o, rim, joined, sg, top, edge)) return;
    if (tiled && !court) {   // an outline with many small steps: the roof goes over a plainer one
      for (const step of [1.6, 3.2]) {
        const q = plainer(p, joined, step);
        if (!q || q.p.length === p.length) continue;
        const r2 = move(q.p, q.joined.map((j) => (j ? 0 : -0.62)), sg);
        if (r2 && slopes(S, o, r2, q.joined, sg, top, edges(o, q.p, q.joined))) { cap(S, p, sg, id, 0.01, DECK); return; }
      }
    }
    // a flat roof behind its parapet
    const inn = move(p, p.map((q, i) => { if (cut[i]) return 0; return joined[i] ? 0.12 : 0.66; }), sg) || move(p, p.map((q, i) => { if (cut[i]) return 0; return joined[i] ? 0.12 : 0.42; }), sg);
    if (!inn) { cap(S, rim, sg, id, top, DECK); o.deck = top; return; }
    between(S, rim, inn, sg, id, top, top, TRIM, edge);
    S.fine = true; ringWall(S, inn, cut, -sg, id, 0.02, top, TRIM); S.fine = false;
    cap(S, inn, sg, id, 0.02, DECK);
    o.deck = 0.02; o.inn = inn;
    if (!court) attic(S, o, inn, sg);
  }
  // the top storey of a large house stands back from the street, with a terrace round it
  function attic(S, o, inn, sg) {
    if (o.m2 < 180 || rnd(o.seed, 51) > 0.86) return;
    for (const d of [4.6, 3.4, 2.5, 1.8]) {
      const q = move(inn, inn.map(() => d), sg), n = q ? q.length : 0;
      if (!q || Math.abs(area2(q)) / 2 < 60) continue;
      const up = 2.9, rim = move(q, q.map(() => -0.35), sg) || q, low = move(rim, rim.map(() => 0.6), sg);
      for (let i = 0; i < n; i++) {
        const a = q[i], b = q[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (l < 0.02) continue;
        S.quad([a[0], a[1], 1, 0, 0, l], [b[0], b[1], 1, 0, l, l], [b[0], b[1], 1, up, l, l], [a[0], a[1], 1, up, 0, l], o.i, ATTIC, [(b[1] - a[1]) / l * sg, -(b[0] - a[0]) / l * sg, 0]);
      }
      S.fine = true; ringWall(S, rim, rim.map(() => false), sg, o.i, up - 0.25, up + 0.35, TRIM); S.fine = false;
      if (low) { between(S, rim, low, sg, o.i, up + 0.35, up + 0.35, TRIM); S.fine = true; ringWall(S, low, low.map(() => false), -sg, o.i, up, up + 0.35, TRIM); S.fine = false; cap(S, low, sg, o.i, up, DECK); } else cap(S, rim, sg, o.i, up + 0.35, DECK);
      o.deck = low ? up : up + 0.35; o.inn = low || rim; o.under = inn; o.attic = q;
      return;
    }
  }
  // the ring without its steps under `step` metres
  function plainer(p, joined, step) {
    const q = [], j = [];
    p.forEach((a, i) => { const n = p[(i + 1) % p.length]; if (Math.hypot(n[0] - a[0], n[1] - a[1]) >= step) { q.push(a, n); j.push(joined[i], null); } });
    const o = [], k = [];   // the long sides, joined where they meet
    for (let i = 0; i < q.length; i += 2) {
      const h = (i + q.length - 2) % q.length, a = q[h], b = q[h + 1], c = q[i], d = q[i + 1], ux = b[0] - a[0], uy = b[1] - a[1], vx = d[0] - c[0], vy = d[1] - c[1], x = (ux * vy - uy * vx) / ((Math.hypot(ux, uy) * Math.hypot(vx, vy)) || 1);
      if (Math.abs(x) < 0.17) { o.push([(b[0] + c[0]) / 2, (b[1] + c[1]) / 2]); k.push(j[i]); continue; }
      const t = ((c[0] - a[0]) * vy - (c[1] - a[1]) * vx) / (ux * vy - uy * vx), m = [a[0] + ux * t, a[1] + uy * t];
      if (Math.hypot(m[0] - c[0], m[1] - c[1]) > step * 2.5) return null;
      o.push(m); k.push(j[i]);
    }
    return o.length > 2 ? { p: o, joined: k } : null;
  }
  // upright strip along a ring from zo a to zo b, over the house's height
  function ringWall(S, p, skip, sg, id, a, b, stuff, edge) {
    const n = p.length;
    for (let i = 0; i < n; i++) {
      if (skip[i]) continue;
      const c = p[i], d = p[(i + 1) % n], l = Math.hypot(d[0] - c[0], d[1] - c[1]);
      if (l < 0.02) continue;
      const e = edge ? edge[i] : 0, N = [(d[1] - c[1]) / l * sg, -(d[0] - c[0]) / l * sg, 0], A = [c[0], c[1], 1, a, e, -1], B = [d[0], d[1], 1, a, e, -1], Bt = [d[0], d[1], 1, b, e, -1], At = [c[0], c[1], 1, b, e, -1];
      if (sg > 0) S.quad(B, A, At, Bt, id, stuff, N); else S.quad(A, B, Bt, At, id, stuff, N);
    }
  }
  // the flat strip between two rings at one height; look -1 = seen from below
  function ringFlat(S, p, q, skip, sg, id, z, look) {
    const n = p.length;
    for (let i = 0; i < n; i++) {
      if (skip[i]) continue;
      const j = (i + 1) % n, a = [...p[i], 1, z], b = [...p[j], 1, z], c = [...q[j], 1, z], d = [...q[i], 1, z];
      if (sg * look > 0) S.quad(a, b, c, d, id, TRIM, [0, 0, look]); else S.quad(d, c, b, a, id, TRIM, [0, 0, look]);
    }
  }
  function between(S, p, q, sg, id, za, zb, stuff, edge) {
    const n = p.length;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, e = edge ? edge[i] : 0, a = [...p[i], 1, za, e, 0], b = [...p[j], 1, za, e, 0], c = [...q[j], 1, zb, e, 1], d = [...q[i], 1, zb, e, 1];
      if (sg > 0) S.quad(a, b, c, d, id, stuff, [0, 0, 1]); else S.quad(d, c, b, a, id, stuff, [0, 0, 1]);
    }
  }
  function cap(S, p, sg, id, z, stuff) {
    const t = tri(p), v = p.map((q) => S.v(q[0], q[1], 1, z, q[0], q[1], id, stuff, 0, 0, 1));
    for (let i = 0; i < t.length; i += 3) { if (sg > 0) S.t(v[t[i]], v[t[i + 1]], v[t[i + 2]]); else S.t(v[t[i]], v[t[i + 2]], v[t[i + 1]]); }
  }
  // tiles rising from the eaves to a terrace in the middle, or to a ridge on a narrow house
  function slopes(S, o, rim, joined, sg, top, edge) {
    const id = o.i, n = rim.length, wide = Math.sqrt(o.m2);
    for (const deep of [Math.min(6.4, wide * 0.36), Math.min(4.6, wide * 0.27), 2.9, 1.9]) {
      if (deep < 1.6) continue;
      const q = move(rim, joined.map((j) => (j ? 0 : deep)), sg);
      if (!q || q.some((c, i) => Math.hypot(c[0] - rim[i][0], c[1] - rim[i][1]) > deep * 1.7)) continue;   // a long thin point
      const up = top + deep * 0.52;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n, a = rim[i], b = rim[j], c = q[j], d = q[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / l, uy = (b[1] - a[1]) / l;
        const U = (r) => (r[0] - a[0]) * ux + (r[1] - a[1]) * uy, slope = joined[i] ? 0 : deep * 1.13;
        const A = [a[0], a[1], 1, top, 0, 0], B = [b[0], b[1], 1, top, l, 0], Cc = [c[0], c[1], 1, up, U(c), slope], D = [d[0], d[1], 1, up, U(d), slope];
        const wallish = joined[i] && Math.abs((d[0] - a[0]) * uy - (d[1] - a[1]) * ux) < 0.05;
        const N = wallish ? [uy * sg, -ux * sg, 0] : null;
        if (sg > 0) S.quad(A, B, Cc, D, id, wallish ? GABLE : SLOPE, N); else S.quad(B, A, D, Cc, id, wallish ? GABLE : SLOPE, N);
      }
      // the first metre over the eaves: whose it is (a strip just over the tiles)
      const line = edge && edge.length === n ? move(rim, joined.map((j) => (j ? 0 : 0.95)), sg) : null;
      if (line) for (let i = 0; i < n; i++) {
        if (joined[i]) continue;
        const j = (i + 1) % n, z = 0.05, e = edge[i], a = [...rim[i], 1, top + z, e, 0], b = [...rim[j], 1, top + z, e, 0], c = [...line[j], 1, top + 0.95 * 0.52 + z, e, 1], d = [...line[i], 1, top + 0.95 * 0.52 + z, e, 1];
        if (sg > 0) S.quad(a, b, c, d, id, TRIM); else S.quad(b, a, d, c, id, TRIM);
      }
      // the terrace: a low kerb round it, a little sunken floor
      const cut = q.map((c, i) => o.cut.length === n && o.cut[i]), inn = move(q, cut.map((c) => (c ? 0 : 0.34)), sg);
      if (inn) { S.fine = true; ringWall(S, q, cut, sg, id, up, up + 0.34, TRIM); between(S, q, inn, sg, id, up + 0.34, up + 0.34, TRIM); ringWall(S, inn, cut, -sg, id, up - 0.1, up + 0.34, TRIM); S.fine = false; cap(S, inn, sg, id, up - 0.1, DECK); } else cap(S, q, sg, id, up, DECK);
      o.deck = up - (inn ? 0.1 : 0); o.inn = inn || q; o.tiled = true;
      return true;
    }
    return false;
  }

  // ---------------- small things: x, y, z, normal, colour, kind. kind 0 its own colour, 1 the thing's colour, 2 a light at night, 3 leaves, 4 glass ----------------
  function Shape() {
    const v = [], S = {
      v,
      tri(a, b, c, col, kind, N) {
        let n = N;
        if (!n) { const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]; n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; const l = Math.hypot(...n) || 1; n = n.map((q) => q / l); n = [n, n, n]; }
        [a, b, c].forEach((p, i) => v.push(...p, ...n[i], ...LT.sky.linOf(col), kind || 0));
      },
      quad(a, b, c, d, col, kind) { S.tri(a, b, c, col, kind); S.tri(a, c, d, col, kind); },
      // a box, narrower at the top by k
      box(x0, y0, x1, y1, z0, z1, col, kind, k, topCol) {
        const e = k || 0, A = [x0, y0, z0], B = [x1, y0, z0], C = [x1, y1, z0], D = [x0, y1, z0], a = [x0 + e, y0 + e, z1], b = [x1 - e, y0 + e, z1], c = [x1 - e, y1 - e, z1], d = [x0 + e, y1 - e, z1];
        S.quad(A, B, b, a, col, kind); S.quad(B, C, c, b, col, kind); S.quad(C, D, d, c, col, kind); S.quad(D, A, a, d, col, kind); S.quad(a, b, c, d, topCol || col, topCol ? 0 : kind);
      },
      tube(x, y, z0, z1, r0, r1, col, kind, n, lid) {
        for (let i = 0; i < n; i++) {
          const a = i / n * 6.2832, b = (i + 1) / n * 6.2832, p = (t, r, z) => [x + Math.cos(t) * r, y + Math.sin(t) * r, z], N = (t) => [Math.cos(t), Math.sin(t), 0];
          S.tri(p(b, r0, z0), p(a, r0, z0), p(a, r1, z1), col, kind, [N(b), N(a), N(a)]); S.tri(p(b, r0, z0), p(a, r1, z1), p(b, r1, z1), col, kind, [N(b), N(a), N(b)]);
          if (lid) S.tri([x, y, z1], p(b, r1, z1), p(a, r1, z1), lid, kind, [[0, 0, 1], [0, 0, 1], [0, 0, 1]]);
        }
      },
      // a rounded lump: an icosahedron cut once (or twice), its skin moved a little
      ball(x, y, z, rx, rz, col, kind, cuts, rough, seed) {
        const t = 1.618, P = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map((q) => { const l = Math.hypot(...q); return q.map((k) => k / l); });
        let T = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]].map((q) => q.map((i) => P[i]));
        const half = (a, b) => { const m = [a[0] + b[0], a[1] + b[1], a[2] + b[2]], l = Math.hypot(...m); return m.map((k) => k / l); };
        for (let c = 0; c < cuts; c++) T = T.flatMap(([a, b, d]) => { const p = half(a, b), q = half(b, d), r = half(d, a); return [[a, p, r], [p, b, q], [r, q, d], [p, q, r]]; });
        const out = (d) => { const k = 1 + (rough || 0) * (rnd(Math.round(d[0] * 31 + 40) + (seed || 0), Math.round(d[1] * 31 + d[2] * 977 + 1200)) - 0.5); return [x + d[0] * rx * k, y + d[1] * rx * k, z + d[2] * rz * k]; };
        for (const q of T) S.tri(out(q[0]), out(q[1]), out(q[2]), col, kind, q);
      },
    };
    return S;
  }
  const shape = (f) => { const s = Shape(); f(s); return new Float32Array(s.v); };
  const MESH = {};
  LT.meshes = () => {
    if (MESH.oak) return MESH;
    // trees one metre and a half of trunk, crowns of three or four lumps
    MESH.oak = shape((s) => { s.tube(0, 0, 0, 3, 0.36, 0.24, '#8a5f43', 0, 6); s.ball(0, 0, 5.1, 2.9, 2.5, '#ffffff', 3, 1, 0.2, 3); s.ball(1.25, 0.7, 4.3, 1.9, 1.6, '#ffffff', 3, 0, 0.22, 9); s.ball(-1.2, -0.7, 4.6, 1.8, 1.6, '#ffffff', 3, 0, 0.22, 14); s.ball(0.1, -0.2, 6.7, 1.75, 1.4, '#ffffff', 3, 0, 0.2, 20); });
    MESH.ash = shape((s) => { s.tube(0, 0, 0, 3.2, 0.32, 0.22, '#8a5f43', 0, 6); s.ball(0, 0, 5.6, 2.3, 3, '#ffffff', 3, 1, 0.22, 5); s.ball(0.9, -0.8, 4.4, 1.6, 1.6, '#ffffff', 3, 0, 0.22, 11); s.ball(-0.9, 0.7, 4.7, 1.6, 1.7, '#ffffff', 3, 0, 0.22, 31); });
    MESH.cypress = shape((s) => { s.tube(0, 0, 0, 1, 0.24, 0.2, '#8a5f43', 0, 5); s.ball(0, 0, 5.2, 1.25, 4.7, '#ffffff', 3, 1, 0.16, 5); });
    MESH.bush = shape((s) => { s.ball(0, 0, 0.8, 1.3, 1, '#ffffff', 3, 1, 0.25, 5); s.ball(0.9, 0.5, 0.6, 0.9, 0.8, '#ffffff', 3, 1, 0.25, 8); });
    MESH.palm = shape((s) => {
      s.tube(0, 0, 0, 4.2, 0.42, 0.3, '#a07a55', 0, 6); s.tube(0, 0, 4.2, 8.6, 0.3, 0.24, '#b08a60', 0, 6); s.ball(0, 0, 8.7, 0.55, 0.5, '#b7803a', 0, 0, 0);
      for (let i = 0; i < 9; i++) {
        const a = i * 0.698, c = Math.cos(a), d = Math.sin(a), P = [[0.2, 8.8, 0.35], [1.7, 9.6, 0.62], [3.2, 9.1, 0.5], [4.2, 7.7, 0.08]];
        for (let j = 0; j < 3; j++) { const [r, z, w] = P[j], [r2, z2, w2] = P[j + 1], L = (R, Z, W) => [c * R - d * W, d * R + c * W, Z]; s.quad(L(r, z, -w), L(r, z, w), L(r2, z2, w2), L(r2, z2, -w2), '#ffffff', 3); s.quad(L(r, z, w), L(r, z, -w), L(r2, z2, -w2), L(r2, z2, w2), '#ffffff', 3); }
      }
    });
    // the same ones far away: a few triangles each
    MESH.oak1 = shape((s) => { s.tube(0, 0, 0, 3, 0.4, 0.3, '#8a5f43', 0, 3); s.ball(0, 0, 4.9, 3, 2.5, '#ffffff', 3, 0, 0.2, 3); s.ball(0.5, 0.2, 6.6, 1.9, 1.5, '#ffffff', 3, 0, 0.2, 9); });
    MESH.ash1 = shape((s) => { s.tube(0, 0, 0, 3.2, 0.36, 0.28, '#8a5f43', 0, 3); s.ball(0, 0, 5.5, 2.4, 3.1, '#ffffff', 3, 0, 0.2, 5); });
    MESH.cypress1 = shape((s) => { s.ball(0, 0, 5, 1.35, 4.9, '#ffffff', 3, 0, 0.16, 5); });
    MESH.bush1 = shape((s) => { s.ball(0.3, 0.2, 0.8, 1.6, 1, '#ffffff', 3, 0, 0.2, 5); });
    MESH.palm1 = shape((s) => { s.tube(0, 0, 0, 8.6, 0.42, 0.26, '#a87f5a', 0, 3); for (let i = 0; i < 6; i++) { const a = i * 1.047, c = Math.cos(a), d = Math.sin(a), L = (r, w, z) => [c * r - d * w, d * r + c * w, z]; s.tri(L(0.1, 0, 9.2), L(2.2, 0.9, 9.3), L(4.1, 0, 7.9), '#ffffff', 3); s.tri(L(0.1, 0, 9.2), L(4.1, 0, 7.9), L(2.2, -0.9, 9.3), '#ffffff', 3); } });
    MESH.tree2 = shape((s) => { s.ball(0, 0, 4.4, 3, 3.6, '#ffffff', 3, 0, 0.2, 3); });   // from the whole city: one lump
    MESH.lamp = shape((s) => { s.tube(0, 0, 0, 0.7, 0.26, 0.16, '#3f3a52', 0, 6); s.tube(0, 0, 0.7, 5.2, 0.1, 0.08, '#4a4560', 0, 5); s.box(-0.34, -0.34, 0.34, 0.34, 5.2, 6.05, '#fff2cf', 2, -0.08); s.box(-0.46, -0.46, 0.46, 0.46, 6.05, 6.45, '#3f3a52', 0, 0.32); });
    // a small round car: its body and its glass swell along it, then a roof, wheels, lamps
    MESH.car = shape((s) => {
      const loft = (xs, wide, low, top, col, kind, lid) => {
        const n = 12, ring = xs.map((x) => { const w = wide(x), z0 = low, z1 = top(x), o = []; for (let i = 0; i < n; i++) { const a = i / n * 6.2832, c = Math.cos(a), d = Math.sin(a), q = (v) => Math.sign(v) * Math.pow(Math.abs(v), 0.55); o.push([x, q(c) * w, (z0 + z1) / 2 + q(d) * (z1 - z0) / 2]); } return o; });
        const nor = (i, j) => { const a = ring[Math.min(xs.length - 1, i + 1)][j], b = ring[Math.max(0, i - 1)][j], c = ring[i][(j + 1) % n], d = ring[i][(j + n - 1) % n], u = [a[0] - b[0], a[1] - b[1], a[2] - b[2]], v = [c[0] - d[0], c[1] - d[1], c[2] - d[2]], r = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = -(Math.hypot(...r) || 1); return r.map((k) => k / l); };
        for (let i = 0; i + 1 < xs.length; i++) for (let j = 0; j < n; j++) { const k = (j + 1) % n, up = lid && j > 0 && j < 5, A = ring[i][j], B = ring[i + 1][j], C = ring[i + 1][k], D = ring[i][k], N = [nor(i, j), nor(i + 1, j), nor(i + 1, k), nor(i, k)]; s.tri(A, B, C, up ? lid : col, up ? 1 : kind, [N[0], N[1], N[2]]); s.tri(A, C, D, up ? lid : col, up ? 1 : kind, [N[0], N[2], N[3]]); }
      };
      const e = (x, m, k) => Math.pow(Math.max(0, 1 - Math.pow(Math.abs(x) / m, k)), 1 / k);
      loft([-1.98, -1.9, -1.7, -1.2, -0.4, 0.4, 1.2, 1.7, 1.9, 1.98], (x) => 0.12 + 0.8 * e(x, 2, 4), 0.26, (x) => 0.42 + 0.62 * e(x - 0.05, 2.1, 3), '#ffffff', 1);
      loft([-1.42, -1.34, -1.05, -0.5, 0.2, 0.62, 0.86, 0.94], (x) => 0.1 + 0.68 * e(x + 0.24, 1.2, 4), 0.86, (x) => 0.92 + 0.72 * e(x + 0.24, 1.2, 3), '#33465f', 4, '#ffffff');
      for (const x of [-1.22, 1.22]) for (const y of [-0.82, 0.82]) { const k = Math.sign(y) * 0.12, P = (a, r, o) => [x + Math.cos(a) * r, y + o, 0.34 + Math.sin(a) * r]; for (let i = 0; i < 10; i++) { const a = i * 0.6283, b = a + 0.6283; s.quad(P(a, 0.34, -k), P(b, 0.34, -k), P(b, 0.34, k), P(a, 0.34, k), '#2a2833', 0); s.quad(P(a, 0.34, k), P(b, 0.34, k), P(b, 0.34, -k), P(a, 0.34, -k), '#2a2833', 0); for (const [r, o, col] of [[0.34, k, '#2a2833'], [0.17, k * 1.15, '#d9dce4']]) { const N = [0, Math.sign(y), 0]; s.tri([x, y + o, 0.34], P(a, r, o), P(b, r, o), col, 0, [N, N, N]); s.tri([x, y + o, 0.34], P(b, r, o), P(a, r, o), col, 0, [N, N, N]); } } }
      for (const y of [-0.56, 0.56]) { s.ball(1.86, y, 0.68, 0.14, 0.14, '#fff2c4', 2, 0, 0, 0); s.ball(-1.88, y, 0.7, 0.12, 0.12, '#ff5a48', 2, 0, 0, 0); }
    });
    MESH.car1 = shape((s) => { s.box(-2.15, -0.92, 2.15, 0.92, 0.2, 1.0, '#ffffff', 1, 0.05); s.box(-1.5, -0.84, 1.0, 0.84, 1.0, 1.62, '#2f4059', 4, 0.26, '#ffffff'); });
    MESH.car2 = shape((s) => { s.box(-2.15, -0.92, 2.15, 0.92, 0.2, 1.3, '#ffffff', 1, 0.1); });
    MESH.wire = shape((s) => { const N = [[0, 0, 1], [0, 0, 1], [0, 0, 1]]; for (const [y, z] of [[0, 0.001], [0.0007, 0]]) for (const q of [1, -1]) { s.tri([-0.5, -y, -z], [0.5, -y, -z], [0.5, y, z], '#ffffff', 1, N); if (q > 0) s.tri([-0.5, -y, -z], [0.5, y, z], [-0.5, y, z], '#ffffff', 1, N); } });   // the wire of the bulbs: one metre, stretched along a wall
    MESH.chimney = shape((s) => { s.box(-0.62, -0.42, 0.62, 0.42, -0.6, 1.7, '#d9917a', 0); s.box(-0.78, -0.58, 0.78, 0.58, 1.7, 1.95, '#f6e6d2', 0); s.tube(-0.3, 0, 1.95, 2.45, 0.2, 0.17, '#c8694a', 0, 6, '#5a3428'); s.tube(0.3, 0, 1.95, 2.45, 0.2, 0.17, '#c8694a', 0, 6, '#5a3428'); });
    MESH.ac = shape((s) => { s.box(-0.9, -0.6, 0.9, 0.6, 0.1, 1.05, '#e8ebf2', 0, 0.03); s.tube(0, 0, 1.05, 1.1, 0.44, 0.44, '#8d97ab', 0, 8, '#6e778c'); });
    MESH.hatch = shape((s) => { s.box(-1.3, -1.1, 1.3, 1.1, 0, 2.3, '#fff3e0', 1, 0); s.box(-1.45, -1.25, 1.45, 1.25, 2.3, 2.5, '#f1d9bd', 0); s.box(-0.4, 1.08, 0.4, 1.16, 0, 1.8, '#7a5140', 0); });
    MESH.sky = shape((s) => { s.box(-1.2, -0.8, 1.2, 0.8, 0, 0.3, '#fff3e0', 0); s.box(-1.05, -0.65, 1.05, 0.65, 0.3, 0.75, '#ffe7a8', 2, 0.36); });
    MESH.tank = shape((s) => { for (const [x, y] of [[-0.6, -0.6], [0.6, -0.6], [0.6, 0.6], [-0.6, 0.6]]) s.box(x - 0.08, y - 0.08, x + 0.08, y + 0.08, 0, 1.1, '#6f6a80', 0); s.tube(0, 0, 1.05, 2.9, 1.05, 1.05, '#c08a5c', 0, 10); s.tube(0, 0, 2.9, 3.6, 1.18, 0.06, '#a8643f', 0, 10); });
    MESH.sun = shape((s) => { for (const y of [-1.1, 0.9]) { s.quad([-1.9, y + 0.8, 0.25], [-1.9, y - 0.6, 1.15], [1.9, y - 0.6, 1.15], [1.9, y + 0.8, 0.25], '#2c4c86', 4); s.quad([1.9, y + 0.8, 0.2], [1.9, y - 0.6, 1.1], [-1.9, y - 0.6, 1.1], [-1.9, y + 0.8, 0.2], '#8f98ad', 0); } });
    MESH.garden = shape((s) => {
      s.box(-3, -2.2, 3, 2.2, 0, 0.18, '#c98f62', 0, 0, '#d9a578');
      for (const [x, y, r] of [[-2.5, -1.7, 0.7], [2.5, -1.7, 0.6], [2.5, 1.6, 0.7], [-2.5, 1.6, 0.55]]) { s.box(x - 0.42, y - 0.42, x + 0.42, y + 0.42, 0.1, 0.7, '#e9dcc6', 0, -0.05); s.ball(x, y, 1.15, r, r, '#5fae57', 0, 1, 0.25, 3); }
      s.tube(0, 0, 0.1, 2.5, 0.06, 0.06, '#fff3e0', 0, 5);
      for (let i = 0; i < 8; i++) { const a = i * 0.7854, b = a + 0.7854; s.tri([0, 0, 2.95], [Math.cos(a) * 1.75, Math.sin(a) * 1.75, 2.3], [Math.cos(b) * 1.75, Math.sin(b) * 1.75, 2.3], i % 2 ? '#fff8ea' : '#ffffff', i % 2 ? 0 : 1); s.tri([0, 0, 2.85], [Math.cos(b) * 1.7, Math.sin(b) * 1.7, 2.28], [Math.cos(a) * 1.7, Math.sin(a) * 1.7, 2.28], '#c9a58a', 0); }
      s.tube(-0.9, 0.2, 0.15, 0.85, 0.42, 0.42, '#fff8ea', 0, 8, '#fff8ea'); s.box(0.5, -0.5, 1.9, 0.1, 0.15, 0.5, '#fff8ea', 0);
    });
    MESH.pool = shape((s) => { s.box(-2.9, -2, 2.9, 2, 0, 0.34, '#fff8ea', 0, 0); s.quad([-2.35, -1.45, 0.36], [2.35, -1.45, 0.36], [2.35, 1.45, 0.36], [-2.35, 1.45, 0.36], '#3cc0ea', 4); s.box(2.95, -1.4, 3.6, 0.2, 0.1, 0.4, '#ff8f6b', 0); });
    MESH.bulb = shape((s) => { const r = 0.34, P = [[r, 0, 0], [0, r, 0], [-r, 0, 0], [0, -r, 0]]; for (let i = 0; i < 4; i++) { const a = P[i], b = P[(i + 1) % 4]; s.tri(a, b, [0, 0, r], '#ffffff', 5); s.tri(b, a, [0, 0, -r], '#ffffff', 5); } });
    MESH.bulb1 = shape((q) => { q.tube(0, 0, 0.1, 0.22, 0.05, 0.05, '#3a3550', 0, 4); q.ball(0, 0, 0, 0.13, 0.15, '#ffffff', 5, 0, 0, 0); });   // the same one near the eye
    MESH.fountain = shape((s) => { s.tube(0, 0, 0, 0.8, 4.4, 4.4, '#f1e2c8', 0, 20, '#f1e2c8'); s.tube(0, 0, 0.8, 0.84, 3.7, 3.7, '#46bfe8', 4, 20, '#56c8ee'); s.tube(0, 0, 0.8, 2.6, 0.5, 0.34, '#eadabd', 0, 8); s.tube(0, 0, 2.6, 2.95, 0.8, 1.6, '#f6ead2', 0, 14, '#6fd3f2'); s.ball(0, 0, 3.6, 0.35, 0.9, '#e9fbff', 0, 1, 0.3, 2); });
    MESH.kiosk = shape((s) => { s.tube(0, 0, 0, 2.7, 1.9, 1.9, '#fff3dc', 0, 8); s.tube(0, 0, 0.9, 2.0, 1.94, 1.94, '#ffd98a', 2, 8); s.tube(0, 0, 2.7, 4.5, 2.9, 0.1, '#1f9d84', 0, 8); s.ball(0, 0, 4.7, 0.28, 0.3, '#ffc23d', 0, 0, 0); });
    return MESH;
  };

  // ---------------- the ground as distances, one cell every `m` metres: a sharp edge at any size on the screen ----------------
  /* red: metres to the outline of the nearest block (inside it, minus); green: to the nearest house; blue: to the edge of the road (on it, minus);
     alpha: to the nearest green (inside, minus). A second picture, half as fine: red water, green squares, blue beaches. 0-255 = -16 .. 16 metres */
  const R = 16;
  function field(box, n) {
    const m = (box[2] - box[0]) / n, H = Math.round((box[3] - box[1]) / m), d = new Float32Array(n * H).fill(R * 2);
    return { d, n, H, m, x0: box[0], y0: box[1] };
  }
  function segment(f, a, b, w) {
    const reach = R + w, i0 = Math.max(0, Math.floor((Math.min(a[0], b[0]) - reach - f.x0) / f.m)), i1 = Math.min(f.n - 1, Math.ceil((Math.max(a[0], b[0]) + reach - f.x0) / f.m));
    const j0 = Math.max(0, Math.floor((Math.min(a[1], b[1]) - reach - f.y0) / f.m)), j1 = Math.min(f.H - 1, Math.ceil((Math.max(a[1], b[1]) + reach - f.y0) / f.m)), ux = b[0] - a[0], uy = b[1] - a[1], l2 = ux * ux + uy * uy || 1;
    for (let j = j0; j <= j1; j++) {
      const y = f.y0 + (j + 0.5) * f.m - a[1];
      for (let i = i0; i <= i1; i++) {
        const x = f.x0 + (i + 0.5) * f.m - a[0], t = Math.max(0, Math.min(1, (x * ux + y * uy) / l2)), dx = x - ux * t, dy = y - uy * t, q = dx * dx + dy * dy, k = j * f.n + i;
        if (f.d[k] + w > 0 && q < (f.d[k] + w) * (f.d[k] + w)) f.d[k] = Math.sqrt(q) - w;
      }
    }
  }
  // a closed outline: the distance to it, minus inside
  function outline(f, inn, p) {
    for (let i = 0; i < p.length; i++) segment(f, p[i], p[(i + 1) % p.length], 0);
    let y0 = 1e9, y1 = -1e9;
    for (const q of p) { y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
    for (let j = Math.max(0, Math.floor((y0 - f.y0) / f.m)); j <= Math.min(f.H - 1, Math.ceil((y1 - f.y0) / f.m)); j++) {
      const y = f.y0 + (j + 0.5) * f.m, xs = [];
      for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; if ((a[1] > y) !== (b[1] > y)) xs.push(a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1])); }
      xs.sort((a, b) => a - b);
      for (let s = 0; s + 1 < xs.length; s += 2) for (let i = Math.max(0, Math.ceil((xs[s] - f.x0) / f.m - 0.5)); i <= Math.min(f.n - 1, Math.floor((xs[s + 1] - f.x0) / f.m - 0.5)); i++) inn[j * f.n + i] = 1;
    }
  }
  function* closed(box, n, rings) {
    const f = field(box, n), inn = new Uint8Array(f.d.length);
    let k = 0;
    for (const p of rings) if (p.length > 2) { outline(f, inn, p); if (k++ % 6 === 5) yield; }
    for (let i = 0; i < f.d.length; i++) if (inn[i]) f.d[i] = -f.d[i];
    return f;
  }
  // flat lists of decimetres [x, y, x, y ...] (city ground files) -> [[x, y] ...] in metres
  const ringOf = (l, from, per) => { const o = [], k = per || 10; for (let i = from || 0; i + 1 < l.length; i += 2) o.push([l[i] / k, l[i + 1] / k]); return o; };
  function* ground(C, box, n, hulls) {
    const G = C.G, half = n >> 1, h = yield* closed(box, n, hulls);
    const foot = yield* closed(box, n, C.B.filter((b) => b && b.p).map(openRing)), pack = (a) => Math.max(0, Math.min(255, Math.round((a / R * 0.5 + 0.5) * 255)));
    const road = field(box, n), WALK = 5, green = G ? yield* closed(box, n, (G.g || []).map((l) => ringOf(l))) : field(box, n);
    if (G) for (const [k, r] of (G.r || []).filter((q) => q[0] > WALK).entries()) { const l = ringOf(r, 2); for (let i = 1; i < l.length; i++) segment(road, l[i - 1], l[i], r[0] / 2); if (k % 6 === 5) yield; }   // 5 m or less: people walk there, no road
    // the second picture reaches as far as the drawn ground does, the sea and its beach among it; never more than twice the city's box
    const g = (G && G.b) || null, side = box[2] - box[0], wide = !g ? box : [0, 1, 2, 3].map((i) => (i < 2 ? Math.max(box[i] - side / 2, Math.min(box[i], g[i] / 10)) : Math.min(box[i] + side / 2, Math.max(box[i], g[i] / 10))));
    const water = G ? yield* closed(wide, half, (G.w || []).map((l) => ringOf(l))) : null, sq = G ? yield* closed(wide, half, (G.s || []).map((l) => ringOf(l))) : null, sand = G && G.a ? yield* closed(wide, half, G.a.map((l) => ringOf(l))) : null;
    const one = new Uint8Array(n * h.H * 4), low = water || field(box, half), H2 = low.H, two = new Uint8Array(half * H2 * 3);
    for (let i = 0; i < n * h.H; i++) {
      const hd = h.d[i];
      one[i * 4] = pack(hd); one[i * 4 + 1] = pack(foot.d[i]);
      // no streets in the data: eleven metres round every block are road, what lies beyond is green
      one[i * 4 + 2] = pack(G ? road.d[i] : Math.abs(hd - 7.05) - 3.95); one[i * 4 + 3] = pack(G ? green.d[i] : 21 - hd);
      if (i % 40000 === 39999) yield;
    }
    for (let i = 0; i < half * H2; i++) { two[i * 3] = pack(water ? water.d[i] : R); two[i * 3 + 1] = pack(sq ? sq.d[i] : R); two[i * 3 + 2] = pack(sand ? sand.d[i] : R); }
    const at = (f, x, y) => { const i = Math.floor((x - f.x0) / f.m), j = Math.floor((y - f.y0) / f.m); return i < 0 || j < 0 || i >= f.n || j >= f.H ? R : f.d[j * f.n + i]; };
    return { one, two, n, H: h.H, half, H2, hasG: !!G, wide: [low.x0, low.y0, low.x0 + half * low.m, low.y0 + H2 * low.m], box: [box[0], box[1], box[0] + n * h.m, box[1] + h.H * h.m], foot: (x, y) => at(foot, x, y), hull: (x, y) => at(h, x, y), road: (x, y) => (G ? at(road, x, y) : Math.abs(at(h, x, y) - 7.05) - 3.95), green: (x, y) => (G ? at(green, x, y) : 21 - at(h, x, y)), water: (x, y) => (water ? at(water, x, y) : R), sand: (x, y) => (sand ? at(sand, x, y) : R) };
  }

  // ---------------- what stands in the streets ----------------
  /* with the city's own streets: crossings, middle lines, lamps, trees on the wide ones, parked cars; trees in the parks, one here and there in the
     yards and on the ground that nobody has drawn (no lawn there: it may be a house we have not).
     Without them: what props.js found between the blocks. -> { marks: [[x, y, ux, uy, half length, half width] ...], trees, lamps, cars, spots: [[x, y, r, kind]] } */
  const MOST = 3200;
  function* place(C, gr, items, warm) {
    const out = { marks: [], trees: [], lamps: [], cars: [], things: [] }, taken = new Map(), R0 = (a, b) => rnd(a, b);
    const free = (x, y, r) => { const i = Math.floor(x / 8), j = Math.floor(y / 8); for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const q of taken.get((i + a) + ':' + (j + b)) || []) if (Math.hypot(q[0] - x, q[1] - y) < r) return false; return true; };
    const put = (x, y) => { const k = Math.floor(x / 8) + ':' + Math.floor(y / 8); if (!taken.has(k)) taken.set(k, []); taken.get(k).push([x, y]); };
    const tree = (x, y, s, seed) => { const v = R0(seed, 5), kind = v < (warm ? 0.3 : 0.1) ? (warm ? 'palm' : 'cypress') : v < 0.62 ? 'oak' : 'ash'; put(x, y); out.trees.push([x, y, s * (0.85 + R0(seed, 6) * 0.35), kind, seed]); };
    if (gr.hasG) yield* alongStreets(C, gr, out, { free, put, tree, R0 });
    else if (items) {
      for (let i = 0; i < items.n; i++) {
        const x = items.x[i], y = items.y[i];
        if (items.kind[i] === 0) tree(x, y, 0.8 + (i % 7) * 0.05, i); else if (items.kind[i] < 3) out.lamps.push([x, y]); else out.things.push([x, y, items.v && items.v[i] ? 'kiosk' : 'fountain']);
      }
    }
    if (gr.hasG) {
      const b = gr.box, step = 6.5;
      const park = [];
      for (let y = b[1], row = 0; y < b[3]; y += step, row++) for (let x = b[0]; x < b[2]; x += step) {
        if (x === b[0] && row % 12 === 11) yield;
        const i = Math.round(x * 3 + y * 7919), X = x + R0(i, 1) * 5, Y = y + R0(i, 2) * 5, g = gr.green(X, Y), park1 = g < -1.6, yard = !park1 && (gr.hull(X, Y) < -5 || gr.hull(X, Y) > 7.5) && gr.foot(X, Y) > 3.4;
        if (!yard && !park1) continue;
        if (gr.road(X, Y) < 1.5 || gr.water(X, Y) < 1.5 || gr.sand(X, Y) < 1.5 || gr.foot(X, Y) < 3.2 || !free(X, Y, 4.6)) continue;
        if (yard ? R0(i, 3) < 0.8 : R0(Math.floor(X / 34), Math.floor(Y / 34)) < 0.38 ? R0(i, 3) < 0.86 : R0(i, 3) < 0.4) continue;
        park.push([X, Y, i, yard ? 0.74 : 1.05]); put(X, Y);
      }
      // no more than so many: fewer everywhere, not none at one end
      const keep = (MOST - out.trees.length) / Math.max(1, park.length);
      for (const [X, Y, i, s] of park) if (R0(i, 12) < keep) { if (R0(i, 4) < 0.16) out.trees.push([X, Y, 0.9 + R0(i, 6) * 0.5, 'bush', i]); else tree(X, Y, s, i); }
      const c = M.ctr || [0, 0];   // a fountain in the squares and parks nearest to the middle
      const l = (C.G.s || []).concat(C.G.g || []).map((q) => ringOf(q)).filter((q) => Math.abs(area2(q)) / 2 > 700).map((q) => mid(q)).filter((q) => gr.foot(q[0], q[1]) > 9 && gr.road(q[0], q[1]) > 6 && gr.water(q[0], q[1]) > 6).sort((p, q) => Math.hypot(p[0] - c[0], p[1] - c[1]) - Math.hypot(q[0] - c[0], q[1] - c[1])).slice(0, 5);
      l.forEach((q, i) => { out.things.push([q[0], q[1], i % 3 === 2 ? 'kiosk' : 'fountain']); });
      out.trees = out.trees.filter((t) => !l.some((q) => Math.hypot(q[0] - t[0], q[1] - t[1]) < 7.5));
    }
    return out;
  }
  const mid = (q) => { let x = 0, y = 0; for (const p of q) { x += p[0] / q.length; y += p[1] / q.length; } return [x, y]; };
  function* alongStreets(C, gr, out, { free, put, tree, R0 }) {
    const L = (C.G.r || []).filter((r) => r[0] > 5).map((r) => ({ w: r[0] / 2, p: ringOf(r, 2) })), cells = new Map(), K = 40;
    L.forEach((s, id) => { for (let i = 1; i < s.p.length; i++) { const a = s.p[i - 1], b = s.p[i], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 20)); for (let j = 0; j <= n; j++) { const k = Math.floor((a[0] + (b[0] - a[0]) * j / n) / K) + ':' + Math.floor((a[1] + (b[1] - a[1]) * j / n) / K); if (!cells.has(k)) cells.set(k, new Map()); cells.get(k).set(id + ':' + i, [id, a, b, s.w]); } } });
    const far = (a, b, x, y) => { const ux = b[0] - a[0], uy = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * ux + (y - a[1]) * uy) / (ux * ux + uy * uy || 1))); return Math.hypot(a[0] + ux * t - x, a[1] + uy * t - y); };
    // metres to the edge of the nearest street that crosses this one (a piece of the same street in the same line does not count)
    const crossing = (id, x, y, ux, uy) => {
      let d = 60;
      for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const q of (cells.get((Math.floor(x / K) + a) + ':' + (Math.floor(y / K) + b)) || new Map()).values()) {
        if (q[0] === id) continue;
        const l = Math.hypot(q[2][0] - q[1][0], q[2][1] - q[1][1]) || 1, along = Math.abs((q[2][0] - q[1][0]) * ux + (q[2][1] - q[1][1]) * uy) / l;
        if (along > 0.85) continue;
        d = Math.min(d, far(q[1], q[2], x, y) - q[3]);
      }
      return d;
    };
    for (const [id, s] of L.entries()) {
      if (id % 4 === 3) yield;
      let run = 0, was = -1;
      for (let i = 1; i < s.p.length; i++) {
        const a = s.p[i - 1], b = s.p[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (l < 0.5) continue;
        const ux = (b[0] - a[0]) / l, uy = (b[1] - a[1]) / l;
        for (let t = 0; t < l; t += 1, run += 1) {
          const x = a[0] + ux * t, y = a[1] + uy * t, d = crossing(id, x, y, ux, uy), n = Math.round(run);
          if (s.w >= 3.4 && was >= 0 && ((was < 2.4 && d >= 2.4) || (was >= 2.4 && d < 2.4)) && gr.foot(x, y) > 2) for (let o = -s.w + 0.7; o < s.w - 0.5; o += 1.25) out.marks.push([x - uy * o, y + ux * o, ux, uy, 1.45, 0.36]);
          was = d;
          if (d > 6 && s.w >= 3.4 && n % 7 === 0) out.marks.push([x, y, ux, uy, 1.5, 0.1]);
          if (d > 6 && s.w >= 6 && n % 7 === 3) for (const o of [-s.w / 2, s.w / 2]) out.marks.push([x - uy * o, y + ux * o, ux, uy, 1.1, 0.08]);
          for (const side of [-1, 1]) {
            const px = (o) => x - uy * o * side, py = (o) => y + ux * o * side;
            if (d > 4 && (n + (side > 0 ? 13 : 0)) % 26 === 5 && gr.foot(px(s.w + 0.8), py(s.w + 0.8)) > 0.7 && free(px(s.w + 0.8), py(s.w + 0.8), 9)) { put(px(s.w + 0.8), py(s.w + 0.8)); out.lamps.push([px(s.w + 0.8), py(s.w + 0.8)]); }
            if (s.w >= 4.5 && d > 5 && n % 10 === 1 && gr.foot(px(s.w + 1.5), py(s.w + 1.5)) > 2.6 && gr.road(px(s.w + 1.5), py(s.w + 1.5)) > 0.6 && free(px(s.w + 1.5), py(s.w + 1.5), 5) && R0(id * 61 + n, side + 4) > 0.14) tree(px(s.w + 1.5), py(s.w + 1.5), 0.8, id * 61 + n + side);
            if (s.w >= 3.4 && d > 9 && n % 6 === 2 && gr.foot(px(s.w - 1.1), py(s.w - 1.1)) > 1 && R0(id * 91 + n, side + 9) < 0.26) out.cars.push([px(s.w - 1.1), py(s.w - 1.1), side > 0 ? -ux : ux, side > 0 ? -uy : uy, Math.floor(R0(id + n, 12) * 7)]);
          }
        }
      }
    }
  }
  LT.city = { houses, ground, place, move, area: area2, tri, F, ringOf, CELL, shape };
})();
