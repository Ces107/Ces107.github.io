/* Teselo 1.9.0 L9 I2: the neighbourhood of the levels already won, seen from above, painted away from the game (game/owed.js shows it and moves it).
 *   <- { t: 'hood', city, C, G, more, blocks: [{ b: block of the city, g: its shapes (street.js), up: houses that stand, old: 1 = they were there already }], w, h, dpr, top, foot, pics }
 *   -> { t: 'hood', base, sheet, houses: [[x, y, w, h on the sheet (px), X, Y on the picture, middle X, foot Y, depth, block]], blocks: [{ x, y, w, flag: [x, y], pts }], z }
 *   -> { t: 'no', why }
 * sheet: the houses in the flat colour of a piece, on their way; brick: the same ones in the same places as they are once they stand, walls and tiles (L10 I4).
 * base = the streets, the houses of others and the player's plots, empty; sheet = each of the new houses by itself, with what stands before it cut out
 * of it, so that laid in the order of `depth` they are where the city has them. Painters: flight-worker.js, game/street-scene.js, game/street.js (its
 * rules only). Data: © OpenStreetMap contributors. */
/* global Z, PICS, load, flat, inside, near2, plant, grid, sheet, cars, rest, haze, out, post, oops */   // from flight-worker.js
'use strict';
importScripts('flight-worker.js');

const SHEET = 1024, GAP = 2;
function painter() {   // street.js without a page: it hands over its rules
  self.module = { exports: {} };
  importScripts('../game/street.js');
  const R = self.module.exports;
  delete self.module;
  return R;
}
const middle = (p) => [p.reduce((a, q) => a + q[0], 0) / p.length, p.reduce((a, q) => a + q[1], 0) / p.length];
const pairs = (l) => { const p = []; for (let i = 0; i + 1 < l.length; i += 2) p.push([l[i], l[i + 1]]); return p; };

// everything a house covers on the picture: its foot, its roof and the walls between them
function shape(g, low, up) {
  const run = (p) => { let a = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) a += p[j][0] * p[i][1] - p[i][0] * p[j][1]; const l = a < 0 ? [...p].reverse() : p; l.forEach((q, i) => { if (i) g.lineTo(q[0], q[1]); else g.moveTo(q[0], q[1]); }); g.closePath(); };   // one turn for all, so that they add up
  run(low); run(low.map((q) => [q[0], q[1] - up]));
  low.forEach((q, i) => { const n = low[(i + 1) % low.length]; run([q, n, [n[0], n[1] - up], [q[0], q[1] - up]]); });
}

// from this high a house is two colours, its wall and its roof: those of the real façades
const BRICK = [['#e0b184', '#c9623b'], ['#d9987a', '#b65138'], ['#ead09c', '#d37545'], ['#cf8f76', '#a84a36'], ['#e3bd9a', '#c25a3a']];
function brick(R, g, h, lit, L) {
  const [wall, roof] = BRICK[(h.i * 2 + h.n) % BRICK.length];
  R.house(g, { ...h.b, col: Z.wallAt(wall, L) }, h.x.v, lit, null);
  g.fillStyle = Z.wallAt(roof, L);
  for (const p of h.b.polys) { g.beginPath(); p.forEach((q, i) => { if (i) g.lineTo(q[0], q[1] - h.b.up); else g.moveTo(q[0], q[1] - h.b.up); }); g.closePath(); g.fill(); }
}

async function hood(o) {
  const { C, G } = load(o), R = painter();
  for (const k of Object.keys(o.pics || {})) PICS[k] = o.pics[k];
  await Z.warm();
  const own = new Set(o.blocks.flatMap((b) => (C.K[b.b] || {}).b || []));
  // how near: every block of the player's inside the room there is, and never so near that a neighbourhood looks like one block
  const pts = o.blocks.flatMap((b) => b.g.l.flatMap((x) => x.slice(2).flatMap((l) => pairs(l).map((q) => { const e = flat(b.g.o[0] + q[0] / 10, b.g.o[1] + q[1] / 10); return [e[0], e[1], x[0] / 10]; }))));
  const xs = pts.map((q) => q[0]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...pts.map((q) => q[1] - q[2])), y1 = Math.max(...pts.map((q) => q[1]));
  const z = Math.max(0.42, Math.min(2.3, (o.w - 28) / (x1 - x0 + 14), (o.foot - o.top) / (y1 - y0 + 10)));
  const mid = [o.w / 2 - (x0 + x1) / 2 * z, (o.top + o.foot) / 2 - (y0 + y1) / 2 * z];
  // each block's own view, laid on the one picture: a point of the city is at the same place for all of them
  const views = o.blocks.map((b) => {
    const v = R.view(b.g, 150, 150), k = z / v.s, first = b.g.l[0][2], at = flat(b.g.o[0] + first[0] / 10, b.g.o[1] + first[1] / 10), p = v.bs[0].polys[0][0];
    return { v, k, ox: at[0] * z + mid[0] - p[0] * k, oy: at[1] * z + mid[1] - p[1] * k, ...b };
  });
  const a = views[views.length >> 1], f = Z.place(a.v, a.g, o.w, o.h, a.k, a.ox, a.oy);
  f.light = o.light; f.hour = o.light ? o.light.hour : 9; f.era = 'now'; f.q = 1; f.at = [f.mx, f.my];
  const corner = [[0, 0], [o.w, 0], [0, o.h], [o.w, o.h]].map((q) => f.inv(q[0], q[1])), K = C.K[a.b], heart = [(K.x0 + K.x1) / 2, (K.y0 + K.y1) / 2];
  const round = Z.around(C, a.b, Math.max(...corner.map((q) => Math.hypot(q[0] - heart[0], q[1] - heart[1]))) + 60, G);
  const yards = views.map((x) => x.v.ground.map((q) => f.inv(q[0] * x.k + x.ox, q[1] * x.k + x.oy)));
  let all = round.filter((b) => !own.has(b.n) && !yards.some((y) => inside(y, b.m[0], b.m[1])));
  all.land = round.land;
  const near = near2(all, o, f), green = plant(all, grid(all.concat(round.filter((b) => own.has(b.n)))));
  if (green) {
    const seen = (x) => { const q = f.P(x[0], x[1]); return q[0] > -12 && q[0] < f.w + 12 && q[1] > -4 && q[1] < f.h + 16 && !yards.some((y) => inside(y, x[0], x[1])); };
    f.spots = green.trees.filter(seen).sort((x, y) => Z.depth(x) - Z.depth(y)); f.lamps = green.lamps.filter(seen);
  }
  const s = sheet(f, o.dpr), g = s.g, into = (x, fn) => { g.save(); g.translate(x.ox, x.oy); g.scale(x.k, x.k); fn(); g.restore(); };
  Z.ground(g, f, near); cars(g, f, all);
  const plots = sheet(f, o.dpr), p0 = plots.g;               // the player's plots on their own sheet: the light of the hour goes over them alone
  for (const x of views) { p0.save(); p0.translate(x.ox, x.oy); p0.scale(x.k, x.k); R.LAYERS.slice(0, 2).forEach((l) => l[1](p0, x.v, { up: x.old ? x.v.bs.length : 0, whole: false, e: null, hour: 9 })); p0.restore(); }
  Z.air(p0, f, null);
  g.drawImage(plots.c, 0, 0, f.w, f.h);
  await rest();
  const none = R.lights(9), lit = R.lights(f.hour), houses = [], placed = [];
  views.forEach((x, n) => x.v.bs.forEach((b, i) => {
    if (i >= x.up) return;
    const m = middle(pairs(x.g.l[i][2])), h = { x, n, i, b, z: Z.depth([x.g.o[0] + m[0] / 10, x.g.o[1] + m[1] / 10]) };
    if (x.old) placed.push(h); else houses.push(h);
  }));
  // the houses of others and those that were the player's already, from the far ones to the near ones
  const back = near.map((b) => ({ z: Z.depth(b.m), b })).concat(placed.map((h) => ({ z: h.z, h }))).sort((p, q) => p.z - q.z), line = Z.depth(f.mid);
  for (const p of back) if (p.h) into(p.h.x, () => brick(R, g, p.h, lit, f.light)); else Z.houses(g, f, [p.b], p.z > line);
  haze(g, f, o, C, all.land);
  await rest();

  // the new ones, each on its own piece of the sheet
  const r = o.dpr, box = (low, up) => { const X = low.map((q) => q[0]), Y = low.map((q) => q[1]); return [Math.min(...X), Math.min(...Y) - up, Math.max(...X), Math.max(...Y)]; };
  const before = back.map((p) => { const low = p.h ? p.h.b.polys.map((l) => l.map((q) => [q[0] * p.h.x.k + p.h.x.ox, q[1] * p.h.x.k + p.h.x.oy])) : [p.b.p.map((q) => f.P(q[0], q[1]))], up = p.h ? p.h.b.up * p.h.x.k : f.P(0, 0)[1] - f.P(0, 0, Math.max(2.4, p.b.h * 0.24))[1]; return { z: p.z, low, up, box: box(low.flat(), up) }; });
  let X = GAP, Y = GAP, row = 0;
  for (const h of houses) {
    const x = h.x, low = h.b.polys.map((l) => l.map((q) => [q[0] * x.k + x.ox, q[1] * x.k + x.oy])), up = h.b.up * x.k, c = box(low.flat(), up);
    h.box = [Math.floor(c[0]) - 2, Math.floor(c[1]) - 2, Math.ceil(c[2]) + 2 + Math.ceil(5 * x.k), Math.ceil(c[3]) + 2 + Math.ceil(3 * x.k)];
    h.w = Math.ceil((h.box[2] - h.box[0]) * r); h.h = Math.ceil((h.box[3] - h.box[1]) * r);
    if (X + h.w + GAP > SHEET) { X = GAP; Y += row + GAP; row = 0; }
    h.X = X; h.Y = Y; X += h.w + GAP; row = Math.max(row, h.h);
    h.mid = [(c[0] + c[2]) / 2, c[3]];
  }
  const lay = (one) => {
    const t = new OffscreenCanvas(SHEET, Math.max(4, Y + row + GAP)), q = t.getContext('2d', { willReadFrequently: true });
    for (const h of houses) piece(q, h, one);
    return t;
  };
  const piece = (q, h, one) => {
    const x = h.x;
    q.save();
    q.beginPath(); q.rect(h.X, h.Y, h.w, h.h); q.clip();
    q.setTransform(r, 0, 0, r, h.X - h.box[0] * r, h.Y - h.box[1] * r);
    q.save(); q.translate(x.ox, x.oy); q.scale(x.k, x.k); one(q, h); q.restore();
    q.globalCompositeOperation = 'destination-out'; q.fillStyle = '#000';
    for (const p of before) {
      if (p.z <= h.z || p.box[0] > h.box[2] || p.box[2] < h.box[0] || p.box[1] > h.box[3] || p.box[3] < h.box[1]) continue;
      for (const l of p.low) { q.beginPath(); shape(q, l, p.up); q.fill('nonzero'); }
    }
    q.restore();
  };
  const base = out(s), pic = out({ c: lay((q, h) => R.house(q, h.b, h.x.v, none, null)) }), stood = out({ c: lay((q, h) => brick(R, q, h, lit, f.light)) });
  Z.rest();
  post({ t: 'hood', base, sheet: pic, brick: stood, z,
    houses: houses.map((h) => [h.X, h.Y, h.w, h.h, h.box[0], h.box[1], h.mid[0], h.mid[1], h.z, h.n]),
    blocks: views.map((x) => {
      const p = x.v.ground.map((u) => [u[0] * x.k + x.ox, u[1] * x.k + x.oy]), gx = p.map((u) => u[0]), gy = p.map((u) => u[1]), top = x.v.bs.reduce((m, b) => (b.m[1] - b.up < m.m[1] - m.up ? b : m));
      return { x: (Math.min(...gx) + Math.max(...gx)) / 2, y: (Math.min(...gy) + Math.max(...gy)) / 2, w: Math.max(...gx) - Math.min(...gx), h: Math.max(...gy) - Math.min(...gy), flag: [top.m[0] * x.k + x.ox, (top.m[1] - top.up) * x.k + x.oy], pts: p };
    }) }, [base, pic, stood]);
}
const flights = self.onmessage;
self.onmessage = (e) => { if (e.data && e.data.t === 'hood') hood(e.data).catch(oops); else flights(e); };
