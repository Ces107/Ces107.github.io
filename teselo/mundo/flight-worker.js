/* Teselo 1.9.0 L5 F2 «The first time you see your city»: everything heavy of the flight is made here, in a worker, so the game never waits for it
 * (game/flight.js shows it and moves the camera). No page of «Ciudad» is opened: no save, no coins, no names of players, no lesson.
 *   <- { t: 'make', ... }   the place, the block already painted by the game, the light of that moment
 *   -> { t: 'near', back, fore }        the streets and houses round the block, at the height of the block's own picture
 *   -> { t: 'path', far, at, cars, q }  how far the camera goes up, the point it goes up from, the streets with cars
 *   -> { t: 'pic', i, bmp }             the same place from higher and higher: pictures 1..n; the last one is the city's quarter
 *   -> { t: 'names', bmp }              the names of its avenues, for the height where the camera stands still
 *   -> { t: 'all' }                     nothing more to paint: the flight can start
 *   -> { t: 'no', why }                 it cannot be made: the game shows the block on its own ground
 *   -> { off: 1, bmp }                  before all of these: a red point painted here, so the game knows that it arrives (game/off.js); owed-worker.js too
 * The places are painted by the game's own painter (game/street-scene.js). Data: © OpenStreetMap contributors. */
'use strict';
self.window = self;
if (!self.requestAnimationFrame) self.requestAnimationFrame = (f) => setTimeout(() => f(performance.now()), 16);

// ---------------- what the painters ask of a page ----------------
const PICS = {};
class Picture {   // a picture of the game, handed over already read
  constructor() { this.bmp = null; this.complete = false; this.naturalWidth = this.naturalHeight = this.width = this.height = 0; }
  set src(name) {
    const b = PICS[name];
    if (!b) { setTimeout(() => { if (this.onerror) this.onerror(); }, 0); return; }
    this.bmp = b; this.complete = true;
    this.naturalWidth = this.width = b.width; this.naturalHeight = this.height = b.height;
    setTimeout(() => { if (this.onload) this.onload(); }, 0);
  }
  decode() { return this.complete ? Promise.resolve() : Promise.reject(new Error('no picture')); }
}
self.Image = Picture;
self.GamekitArt = { pic: (kind, name) => (PICS[name] ? name : '') };
self.document = {
  hidden: false, head: { appendChild() {} }, body: { dataset: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, append() {}, insertBefore() {} },
  documentElement: { dataset: {}, classList: { contains: () => false } }, addEventListener() {}, removeEventListener() {}, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [],
  createElement: () => { const c = new OffscreenCanvas(1, 1); c.style = {}; c.setAttribute = () => {}; c.remove = () => {}; return c; }
};
// the first answer: a red point. The page looks whether it arrives (game/off.js)
let red = null;
try {
  const c = self.document.createElement('canvas');
  c.width = c.height = 2;
  const t = c.getContext('2d');
  t.fillStyle = '#f00'; t.fillRect(0, 0, 2, 2);
  red = c.transferToImageBitmap();
} catch (e) { /* a worker without a canvas: it says so */ }
self.postMessage({ off: red ? 1 : 0, bmp: red }, red ? [red] : []);
for (const name of ['CanvasRenderingContext2D', 'OffscreenCanvasRenderingContext2D']) {
  const X = self[name];
  if (!X) continue;
  const draw = X.prototype.drawImage;
  X.prototype.drawImage = function (im, ...a) { return draw.call(this, im && im.bmp ? im.bmp : im, ...a); };
}

let job = null, Z = null;
const RC = Math.cos(0.62), RS = Math.sin(0.62), TC = Math.cos(0.92);
const post = (m, l) => self.postMessage(m, l || []);
const oops = (e) => post({ t: 'no', why: String((e && e.message) || e).slice(0, 120) });
const rest = () => new Promise((f) => { setTimeout(f, 0); });
const flat = (x, y) => [x * RC - y * RS, (x * RS + y * RC) * TC];
const hash = (n) => { const v = Math.sin(n * 12.9898) * 43758.5453; return v - Math.floor(v); };

// ---------------- the place ----------------
function load(o) {
  importScripts('houses.js', '../game/street-scene.js');
  Z = self.TzScene;
  if (o.C) return { C: o.C, G: o.G || o.C.G || null };   // a town: the game has it
  importScripts('city/' + o.city + '.js');
  const C = (self.CITY_DATA || {})[o.city];
  let G = null;
  try { importScripts('city/' + o.city + '.g.js'); G = (self.CITY_GROUND || {})[o.city]; } catch (e) { G = null; }   // no ground of its own: a street round every house
  if (o.more) self.TzHouses.add(C, G);
  return { C, G: C.G || G };
}
// which house is near a point: the city in squares of 30 m
function grid(near) {
  const at = new Map(), S = 30, key = (a, b) => a * 4096 + b;
  for (const b of near) {
    const xs = b.p.map((q) => q[0]), ys = b.p.map((q) => q[1]);
    for (let i = Math.floor(Math.min(...xs) / S); i <= Math.floor(Math.max(...xs) / S); i++) for (let j = Math.floor(Math.min(...ys) / S); j <= Math.floor(Math.max(...ys) / S); j++) { const k = key(i, j); if (!at.has(k)) at.set(k, []); at.get(k).push(b); }
  }
  return (x, y) => (at.get(key(Math.floor(x / S), Math.floor(y / S))) || []).some((b) => inside(b.p, x, y));
}
function inside(p, x, y) {
  let on = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > y) !== (p[j][1] > y) && x < (p[j][0] - p[i][0]) * (y - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) on = !on;
  return on;
}
// trees and lamps of the whole quarter, evenly (the painter's own planting stops at 150, for a page about one block)
function plant(near, taken) {
  const trees = [], lamps = [], land = near.land;
  if (!land) return null;
  let n = 0;
  for (const r of land.ways) {
    if (r.w <= 6) continue;
    let left = 9;
    for (let i = 1; i < r.p.length; i++) {
      const a = r.p[i - 1], b = r.p[i], len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / len, uy = (b[1] - a[1]) / len;
      for (; left < len; left += 11) {
        const side = ++n % 2 ? 1 : -1, o = side * (r.w / 2 + 1.8), x = a[0] + ux * left - uy * o, y = a[1] + uy * left + ux * o;
        if (hash(n) < 0.25 || taken(x, y)) continue;
        if (n % 5 === 0) lamps.push([x, y]); else trees.push([x, y, hash(n + 7) < 0.3 ? 'oak' : 'tree', 5.6]);
      }
      left -= len;
    }
  }
  for (const p of land.green) {
    const xs = p.map((q) => q[0]), ys = p.map((q) => q[1]);
    for (let x = Math.min(...xs) + 5; x < Math.max(...xs); x += 12) for (let y = Math.min(...ys) + 5; y < Math.max(...ys); y += 12) {
      const j = hash(Math.round(x * 3 + y * 7919)), a = x + j * 7, b = y + hash(j * 999) * 7;
      if (j < 0.78 && inside(p, a, b) && !taken(a, b)) trees.push([a, b, j < 0.2 ? 'oak' : j < 0.3 ? 'bush' : 'tree', j < 0.3 && j >= 0.2 ? 4 : 7]);
    }
  }
  return { trees, lamps };
}

// ---------------- the pictures ----------------
// picture i: the place q times smaller than the block's own picture, the camera where the flight has it at that height. more = a margin round the
// screen (its share) in which the picture fades out: the next one, from higher up, goes on under it
function frameAt(o, q, more) {
  const w = o.w * (1 + 2 * more), h = o.h * (1 + 2 * more), d = (1 - q) / Math.max(1e-6, 1 - o.far), x = o.mx + o.D[0] * d + o.w * more, y = o.my + o.D[1] * d + o.h * more;
  const f = Z.place(o.v, o.g, w, h, o.k * q, x - (o.mx - o.ox) * q, y - (o.my - o.oy) * q);
  f.light = o.light; f.hour = o.hour; f.era = 'now';
  f.at = [x, y]; f.q = q;
  return f;
}
function sheet(f, r) { const c = new OffscreenCanvas(Math.max(1, Math.round(f.w * r)), Math.max(1, Math.round(f.h * r))), g = c.getContext('2d', { willReadFrequently: true }); g.setTransform(r, 0, 0, r, 0, 0); return { c, g }; }   // painted by this worker itself: the graphics side stays the board's
function feather(s, f, more) {
  const g = s.g, a = f.w * more / (1 + 2 * more), b = f.h * more / (1 + 2 * more);
  g.save(); g.globalCompositeOperation = 'destination-out';
  for (const [x0, y0, x1, y1, X, Y, W, H] of [[0, 0, a, 0, 0, 0, a, f.h], [f.w, 0, f.w - a, 0, f.w - a, 0, a, f.h], [0, 0, 0, b, 0, 0, f.w, b], [0, f.h, 0, f.h - b, 0, f.h - b, f.w, b]]) {
    const c = g.createLinearGradient(x0, y0, x1, y1);
    c.addColorStop(0, '#000'); c.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = c; g.fillRect(X, Y, W, H);
  }
  g.restore();
}
const out = (s) => (s.c.transferToImageBitmap ? s.c.transferToImageBitmap() : s.c);
// parked and passing cars, small and in the game's colours
const CARS = ['#f26d57', '#ffb938', '#4c8fe6', '#2cb597', '#fff6e4', '#7a6bd0'];
function cars(g, f, near) {
  if (!near.land || f.z < 0.8) return;
  let n = 0;
  for (const r of near.land.ways) {
    if (r.w < 7) continue;
    for (let i = 1; i < r.p.length; i++) {
      const a = r.p[i - 1], b = r.p[i], len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / len, uy = (b[1] - a[1]) / len;
      for (let d = 9; d < len - 6; d += 15) {
        const j = hash(++n * 1.7);
        if (j > 0.42) continue;
        const side = n % 2 ? 1 : -1, o = side * r.w * 0.24, x = a[0] + ux * d - uy * o, y = a[1] + uy * d + ux * o, m = f.P(x, y);
        if (m[0] < -20 || m[0] > f.w + 20 || m[1] < -20 || m[1] > f.h + 20) continue;
        const box = (l, w, up) => [[-l, -w], [l, -w], [l, w], [-l, w]].map(([p, q]) => f.P(x + ux * p - uy * q, y + uy * p + ux * q, up)), draw = (p, c) => { g.fillStyle = c; g.beginPath(); p.forEach((q, k) => { if (k) g.lineTo(q[0], q[1]); else g.moveTo(q[0], q[1]); }); g.fill(); };
        draw(box(2.4, 1.2, 0), 'rgba(40,28,60,.35)'); draw(box(2.2, 0.95, 0.9), dim(CARS[Math.floor(j * 14) % 6], f.light)); if (f.z > 1.6) draw(box(1.1, 0.8, 1.5), f.light && f.light.k > 0.4 ? '#2a3570' : 'rgba(255,255,255,.72)');
      }
    }
  }
}
function dim(c, L) {
  if (!L || L.k < 0.05) return c;
  const a = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)), b = [42, 53, 112];
  return 'rgb(' + a.map((v, i) => Math.round(v + (b[i] - v) * L.k * 0.55)).join(',') + ')';
}
// the player's block, so that the eye never loses it: at night a warm light on all that is round it
function warm(g, o, f, how) {
  const xs = f.v.ground.map((q) => q[0] * f.k), r = (Math.max(...xs) - Math.min(...xs)) * 1.05, dark = o.light ? o.light.k : 0;
  if (dark <= 0.3) return;
  g.save(); g.translate(f.mx, f.my); g.scale(1, 0.72); g.globalCompositeOperation = how;
  const c = g.createRadialGradient(0, 0, r * 0.2, 0, 0, r);
  c.addColorStop(0, 'rgba(255,190,90,' + (0.5 * dark).toFixed(2) + ')'); c.addColorStop(0.5, 'rgba(255,180,80,' + (0.2 * dark).toFixed(2) + ')'); c.addColorStop(1, 'rgba(255,180,80,0)');
  g.fillStyle = c; g.fillRect(-r, -r, 2 * r, 2 * r);
  g.restore();
}
// from higher up, its edge in gold
function edge(g, f) {
  const p = f.v.ground.map((q) => [q[0] * f.k + f.ox, q[1] * f.k + f.oy]), slab = 13 * f.k, a = Math.min(1, (1 - f.q) * 1.6);   // street.js slab(): 13 wide, drawn from 5 up to 0
  g.save(); g.lineJoin = 'round';
  g.beginPath(); p.forEach((q, i) => { if (i) g.lineTo(q[0], q[1] + 3 * f.k); else g.moveTo(q[0], q[1] + 3 * f.k); }); g.closePath();
  for (const [w, s] of [[16, 'rgba(255,190,50,' + (0.3 * a).toFixed(2) + ')'], [9, 'rgba(255,246,220,' + a.toFixed(2) + ')'], [6, 'rgba(255,184,40,' + a.toFixed(2) + ')']]) { g.lineWidth = slab + w; g.strokeStyle = s; g.stroke(); }
  g.restore();
}
function put(g, o, f) { g.save(); g.translate(f.ox - o.ox * f.q, f.oy - o.oy * f.q); g.scale(f.q, f.q); g.imageSmoothingQuality = 'high'; g.drawImage(o.bmp, 0, 0, o.w, o.h); g.restore(); }
const TALL = 1.5;   // the city's houses, a little taller than round one block: from above they must read as houses
function near2(all, o, f) {
  const l = all.filter((b) => { const q = f.P(b.m[0], b.m[1]); return q[0] > -90 && q[0] < f.w + 90 && q[1] > -90 && q[1] < f.h + 160; }).map((b) => (b.mine ? b : { ...b, h: b.h * TALL }));
  l.land = all.land;
  return l;
}

// where the city is and where its map ends
let known0 = null;
function ends(C, land) {
  if (known0 && known0.C === C && known0.land === land) return known0;
  const S = 30, full = new Set(), key = (a, b) => a * 65536 + b, add = (x, y) => { const a = Math.floor(x / S), b = Math.floor(y / S); for (let i = -1; i < 2; i++) for (let k = -1; k < 2; k++) full.add(key(a + i, b + k)); };
  for (const b of C.B) if (b && b.p) for (const q of b.p) add(q[0], q[1]);
  const open = land ? land.green.concat(land.square, land.water) : [], filled = new Map();
  const some = (a, b) => { const k = key(a, b); if (full.has(k)) return true; if (!filled.has(k)) filled.set(k, open.some((p) => inside(p, (a + 0.5) * S, (b + 0.5) * S))); return filled.get(k); };
  // a street between houses is city; the sand beside the last house is not: there is nothing on its other side
  const known = new Map(), there = (x, y) => {
    const a = Math.floor(x / S), b = Math.floor(y / S), k = key(a, b);
    if (!known.has(k)) { let all = true; for (let i = -1; i < 2 && all; i++) for (let n = -1; n < 2 && all; n++) all = some(a + i, b + n); known.set(k, all); }
    return known.get(k);
  };
  return known0 = { C, land, S, some, there };
}
// the map ends somewhere, and past the last houses there is nothing: a soft haze lies over it, as far away from the air, and never over a street
function haze(g, f, o, C, land) {
  const { S, some } = ends(C, land), c = [[0, 0], [f.w, 0], [0, f.h], [f.w, f.h]].map((q) => f.inv(q[0], q[1])), lim = (i, k) => [Math.floor(Math.min(...c.map((q) => q[i])) / S) - 3, Math.ceil(Math.max(...c.map((q) => q[i])) / S) + 3], [x0, x1] = lim(0), [y0, y1] = lim(1);
  if ((x1 - x0) * (y1 - y0) > 60000) return;
  const dark = o.light ? o.light.k : 0, col = [[247, 58], [243, 72], [235, 128]].map(([d, n]) => Math.round(d + (n - d) * dark)).join(','), R = 82 * f.z;
  const puff = new OffscreenCanvas(128, 128), h = puff.getContext('2d', { willReadFrequently: true }), k = h.createRadialGradient(64, 64, 0, 64, 64, 64);
  k.addColorStop(0, 'rgba(' + col + ',.5)'); k.addColorStop(0.5, 'rgba(' + col + ',.2)'); k.addColorStop(1, 'rgba(' + col + ',0)');
  h.fillStyle = k; h.fillRect(0, 0, 128, 128);
  for (let a = x0; a <= x1; a++) for (let b = y0; b <= y1; b++) {
    const q = f.P((a + 0.5) * S, (b + 0.5) * S);
    if (q[0] < -R || q[0] > f.w + R || q[1] < -R || q[1] > f.h + R) continue;
    let empty = true;
    for (let i = -1; i < 2 && empty; i++) for (let n = -1; n < 2 && empty; n++) empty = !some(a + i, b + n);
    if (empty) g.drawImage(puff, q[0] - R, q[1] - R * 0.7, 2 * R, 1.4 * R);
  }
  puff.width = puff.height = 0;
}

// how high the camera goes and where the block is then: the lowest height, from the one of «Ciudad» down, at which the city fills the screen
// (a map ends somewhere, and beyond it there is only sand), with the block as near the middle as that lets it
function aim(o, z0, at, C, land) {
  const { there } = ends(C, land);
  const p0 = flat(at[0], at[1]), want = 0.85 * Math.max(o.w / 900, o.h / 800), top = z0 * 0.5;
  let best = null;
  for (let z = Math.min(top, want); ; z = Math.min(top, z * 1.12)) {
    const far = z / z0, mx = Math.min(o.w * 0.24, o.w * 0.42 * (1 - far)), my = Math.min(o.h * 0.17, o.h * 0.38 * (1 - far));
    for (let i = -3; i <= 3; i++) for (let k = -3; k <= 3; k++) {
      const D = [mx * i / 3, my * k / 3];
      let n = 0;
      for (let a = 0; a < 9; a++) for (let b = 0; b < 17; b++) {
        const X = (o.w * a / 8 - o.mx - D[0]) / z + p0[0], Y = ((o.h * b / 16 - o.my - D[1]) / z + p0[1]) / TC;
        if (there(X * RC + Y * RS, Y * RC - X * RS)) n++;
      }
      const c = n / 153, v = Math.min(0.99, c) * 9 - Math.hypot(i, k) * 0.07 - (z / want - 1) * 0.6;
      if (!best || v > best.v) best = { v, z, D };
    }
    if (z >= top - 1e-9) break;
  }
  return best;
}

async function make(o) {
  const { C, G } = load(o), K = C && C.K && C.K[o.b];
  if (!K || !K.b) throw new Error('no block');
  for (const k of Object.keys(o.pics || {})) PICS[k] = o.pics[k];
  const my = job = { G };
  o.mx = o.f.mx; o.my = o.f.my; o.ox = o.f.ox; o.oy = o.f.oy; o.D = [0, 0]; o.far = 1;
  const f0 = frameAt(o, 1, 0), at = f0.mid, yard = o.v.ground.map((q) => f0.inv(q[0] * o.k + o.ox, q[1] * o.k + o.oy)), own = new Map((o.mine || []).flatMap(([b, n]) => ((C.K[b] || {}).b || []).map((i) => [i, n])));
  // every picture is made of the same houses, trees and cars: where one gives way to the next nothing changes but how fine it is
  const M0 = 0.1, first = frameAt(o, 1, M0), round = Z.around(C, o.b, Math.hypot(o.w, o.h / TC) / 2 / Math.min(first.z * 0.5, 0.85 * Math.max(o.w / 900, o.h / 800)) * 1.45 + 90, G);
  const all = round.filter((b) => !inside(yard, b.m[0], b.m[1]));   // a small house of the same plot that is not among the player's: it would stand in front of theirs
  all.land = round.land;
  for (const b of all) if (own.has(b.n)) { b.mine = 1; b.n = own.get(b.n); }
  const taken = grid(all), green = plant(all, taken);
  const dress = (f) => {
    if (!green) return;
    const seen = (x) => { const q = f.P(x[0], x[1]); return q[0] > -12 && q[0] < f.w + 12 && q[1] > -4 && q[1] < f.h + 16; };
    f.spots = green.trees.filter(seen).sort((x, y) => Z.depth(x) - Z.depth(y)); f.lamps = green.lamps.filter(seen);
  };
  // the block's own height first: it is what the player sees first, and all he sees if nothing else comes
  const close = near2(all, o, first), a = sheet(first, o.dpr), b = sheet(first, o.dpr);
  dress(first);
  Z.ground(a.g, first, close); cars(a.g, first, all); Z.houses(a.g, first, close, false); haze(a.g, first, o, C, all.land); warm(a.g, o, first, 'lighter'); Z.houses(b.g, first, close, true); warm(b.g, o, first, 'source-atop');
  feather(a, first, M0);   // never the houses in front: half there over half a ground they look pale
  const p = [out(a), out(b)];
  post({ t: 'near', back: p[0], fore: p[1], more: M0 }, p);
  await rest();
  if (job !== my) return;
  const go = aim(o, first.z, at, C, all.land);
  o.far = o.weak ? Math.max(0.5, go.z / first.z) : go.z / first.z; o.D = go.D;   // a weak phone: the same way, half as high
  const steps = Math.max(2, Math.ceil(Math.log(1 / o.far) / Math.log(1.85))), qs = Array.from({ length: steps + 1 }, (x, i) => Math.pow(o.far, i / steps));
  post({ t: 'path', far: o.far, D: o.D, q: qs, z: first.z, cars: o.weak ? [] : lanes(o, first, all) });
  for (let i = 1; i <= steps; i++) {
    await rest();
    if (job !== my) return;
    const more = i === steps ? 0.03 : 0.1, f = frameAt(o, qs[i], more), s = sheet(f, o.dpr), l = near2(all, o, f);
    dress(f);
    Z.ground(s.g, f, l); cars(s.g, f, all);
    await rest();
    if (job !== my) return;
    Z.houses(s.g, f, l, false); haze(s.g, f, o, C, all.land); warm(s.g, o, f, 'lighter'); edge(s.g, f); put(s.g, o, f);
    const front = sheet(f, o.dpr);
    Z.houses(front.g, f, l, true); warm(front.g, o, f, 'source-atop'); s.g.drawImage(front.c, 0, 0, f.w, f.h); front.c.width = front.c.height = 0;
    if (i < steps) feather(s, f, more);
    const bmp = out(s);
    if (i === steps) names(o, f, all, more);
    post({ t: 'pic', i, bmp, more }, [bmp]);
  }
  Z.rest();
  post({ t: 'all' });
}
// some cars that move: straight pieces of street near the block, in the coordinates of its own picture -> [x0, y0, x1, y1, ms, colour]
function lanes(o, first, wide) {
  const l = [], more = [first.at[0] - o.mx, first.at[1] - o.my], b0 = first.v.bs.flatMap((b) => b.polys.flat().flatMap((q) => [[q[0], q[1]], [q[0], q[1] - b.up]])).map((q) => [q[0] * first.k + first.ox, q[1] * first.k + first.oy]);
  const X = b0.map((q) => q[0]), Y = b0.map((q) => q[1]), box = [Math.min(...X) - 12, Math.min(...Y) - 12, Math.max(...X) + 12, Math.max(...Y) + 4];   // the block's houses: a car never drives over them
  if (!wide.land) return l;
  let n = 0;
  for (const r of wide.land.ways) {
    if (r.w < 7) continue;
    for (let i = 1; i < r.p.length; i++) {
      let a = r.p[i - 1], b = r.p[i];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 70) continue;
      if (++n % 2) [a, b] = [b, a];
      const ux = (b[0] - a[0]) / len, uy = (b[1] - a[1]) / len, s = r.w * 0.22, p = first.P(a[0] + uy * s, a[1] - ux * s), q = first.P(b[0] + uy * s, b[1] - ux * s), d = Math.hypot((p[0] + q[0]) / 2 - first.at[0], (p[1] + q[1]) / 2 - first.at[1]);
      if (crosses(p, q, box)) continue;
      l.push([d, [p[0] - more[0], p[1] - more[1], q[0] - more[0], q[1] - more[1], Math.round(len / 13 * 1000), dim(CARS[n % 6], o.light)]]);
    }
  }
  return l.sort((a, b) => a[0] - b[0]).slice(0, 16).map((x) => x[1]);
}
const crosses = (p, q, b) => { for (let i = 0; i <= 24; i++) { const x = p[0] + (q[0] - p[0]) * i / 24, y = p[1] + (q[1] - p[1]) * i / 24; if (x > b[0] && x < b[2] && y > b[1] && y < b[3]) return true; } return false; };
// the names of the avenues, each along its street, none over another or over the block
function names(o, f, wide, more) {
  if (!wide.land || !job.G || !o.font) return;
  const c = new OffscreenCanvas(Math.round(o.w * o.dpr), Math.round(o.h * o.dpr)), g = c.getContext('2d', { willReadFrequently: true }), dx = -o.w * more, dy = -o.h * more, size = Math.max(12, Math.min(15, o.w / 28)), best = new Map(), done = [[f.at[0] + dx - 62, f.at[1] + dy - 60, 124, 110]];
  g.setTransform(o.dpr, 0, 0, o.dpr, 0, 0);
  g.font = '400 ' + size + 'px "GK Fredoka"'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  for (const r of job.G.r || []) {
    if (!r[1] || r[0] < 7) continue;
    const p = [];
    for (let i = 2; i + 1 < r.length; i += 2) { const q = f.P(r[i] / 10, r[i + 1] / 10); p.push([q[0] + dx, q[1] + dy]); }
    for (let i = 0; i + 1 < p.length; i++) {
      let j = i + 1;
      const a0 = Math.atan2(p[j][1] - p[i][1], p[j][0] - p[i][0]);
      while (j + 1 < p.length && Math.abs(Math.sin(Math.atan2(p[j + 1][1] - p[j][1], p[j + 1][0] - p[j][0]) - a0)) < 0.09) j++;
      const cut = clip(p[i], p[j], o.w, o.h);
      if (cut) { const len = Math.hypot(cut[2] - cut[0], cut[3] - cut[1]), was = best.get(r[1]); if (!was || len > was.len) best.set(r[1], { name: r[1], len, cut, w: r[0] }); }
      i = j - 1;
    }
  }
  const list = [...best.values()].sort((a, b) => b.w * 9 + b.len - a.w * 9 - a.len);
  let left = 9;
  for (const x of list) {
    const tw = g.measureText(x.name).width, [x0, y0, x1, y1] = x.cut;
    if (!left) break;
    if (tw + 16 > x.len || tw > o.w * 0.7) continue;
    let turn = Math.atan2(y1 - y0, x1 - x0);
    if (turn > Math.PI / 2 || turn <= -Math.PI / 2) turn += Math.PI;
    for (const t of [0.5, 0.35, 0.65, 0.22, 0.78]) {
      const X = x0 + (x1 - x0) * t, Y = y0 + (y1 - y0) * t, bw = Math.abs(Math.cos(turn)) * tw + size, bh = Math.abs(Math.sin(turn)) * tw + size, box = [X - bw / 2, Y - bh / 2, bw, bh];
      if (Math.min(t, 1 - t) * x.len < tw / 2 + 4 || box[1] < o.top || box[1] + bh > o.h * 0.8 || done.some((b) => box[0] < b[0] + b[2] && b[0] < box[0] + bw && box[1] < b[1] + b[3] && b[1] < box[1] + bh)) continue;
      done.push(box); left--;
      g.save(); g.translate(X, Y); g.rotate(turn);
      g.lineWidth = 4; g.strokeStyle = o.light && o.light.k > 0.4 ? 'rgba(16,22,58,.9)' : 'rgba(58,38,24,.86)'; g.strokeText(x.name, 0, 0); g.fillStyle = '#fff'; g.fillText(x.name, 0, 0);
      g.restore();
      break;
    }
  }
  const bmp = c.transferToImageBitmap();
  post({ t: 'names', bmp }, [bmp]);
}
// the part of a line that is on the screen
function clip(a, b, w, h) {
  let t0 = 0, t1 = 1;
  const dx = b[0] - a[0], dy = b[1] - a[1];
  for (const [p, q] of [[-dx, a[0] - 8], [dx, w - 8 - a[0]], [-dy, a[1] - 8], [dy, h - 8 - a[1]]]) {
    if (p === 0) { if (q < 0) return null; continue; }
    const t = q / p;
    if (p < 0) t0 = Math.max(t0, t); else t1 = Math.min(t1, t);
  }
  return t0 < t1 ? [a[0] + dx * t0, a[1] + dy * t0, a[0] + dx * t1, a[1] + dy * t1] : null;
}

// ---------------- the messages ----------------
async function start(o) {
  if (o.face) {
    try { const F = new FontFace('GK Fredoka', o.face); await F.load(); self.fonts.add(F); o.font = true; } catch (e) { o.font = false; }   // without the game's letters there are no names
  }
  await make(o);
}
self.onmessage = (e) => {
  const m = e.data || {};
  if (m.t === 'make') start(m).catch(oops);
  else if (m.t === 'stop') { job = null; self.close(); }
};
