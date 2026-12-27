/* Teselo 1.9.0 the place where a finished block stands: its real streets, the houses around it low and pale as the city map paints them
 * (mundo/scape.js: the same slant, the same sand and clay), pavements, roads and trees. For the street of Inicio (street-shops.js) and
 * the picture that grows into the city (street-city.js). Data: © OpenStreetMap contributors, the city's own file.
 *   window.TzScene = { frame(view, g, w, h, top, foot), place(v, g, w, h, k, ox, oy), around(C, b, r, G), ground(g, f, near), houses(g, f, near, front),
 *     light(o)   the light of a moment there, or null = by day: put it in f.light and everything here follows it, in the city map's own colours
 *                (mundo/scape.js PAL, mundo/look.js theme). o = { at: ms, hour, ll: [lat, lon], wx: 'rain' | 'snow' ... }
 *     sky(g, G, L, hour, mon), haze(g, G, L), skyOf(L)   the sky over a picture with a horizon, and the ground going into its air
 *     warm()   the trees' pictures are here: a promise that may never answer
 *     over(g, f, draw, quick)   the block itself in that light: draw(g, hour) paints it; its lit windows keep their light. quick: the
 *                windows of the last time (a picture that moves) }
 * G = the city's ground file (city/<id>.g.js: real streets, parks, squares, water). Without it: a street round every house. Ground that
 * nobody has drawn is a paved yard, never a meadow. */
(function (root) {
  'use strict';
  const R = 0.62, T = 0.92, RC = Math.cos(R), RS = Math.sin(R), TC = Math.cos(T), TS = Math.sin(T);
  const LOW = 0.24, WALK = 3.4, ROAD = 13;   // the height left to a house nobody has built; metres of pavement and of street around the houses
  const IDLE = [['#f3e3c3', '#dc9a74'], ['#ecd9b6', '#e6cfa4'], ['#f7ead0', '#d28d6b'], ['#e9d3ac', '#dfc597'], ['#f1dfc0', '#e2a983'], ['#f5e7cc', '#ead8b2']];   // as mundo/scape.js
  // [day, sunset, night, how much snow lies on it]: mundo/scape.js PAL
  const PAL = {
    grass: ['#a5d679', '#cfd268', '#2d6e6c', 0.8], road: ['#b4b2c0', '#cda59d', '#3b4d80', 0.25], kerb: ['#8d8aa0', '#a57f80', '#2a3966', 0.2], pave: ['#f6ead1', '#ffdca8', '#7282b2', 0.7],
    paveD: ['#dccba7', '#e8b67c', '#56659a', 0.6], plaza: ['#ecd6ad', '#f0c08a', '#66769f', 0.6], water: ['#62c3e6', '#7fbccb', '#1f4a86', 0.15], shore: ['#e2f7fc', '#ffe6c4', '#6f95d0', 0.3],
    mark: ['#ffffff', '#fff2e2', '#a9b9e6', 0], yard: ['#e3d3b4', '#eabf92', '#5b699a', 0.7]
  };
  const MINE = [['#e0b184', '#c9623b'], ['#d9987a', '#b65138'], ['#ead09c', '#d37545'], ['#cf8f76', '#a84a36'], ['#e3bd9a', '#c25a3a']];  // b.mine: the player's other blocks, brick and red tiles among the quiet ones (street-shops.js)
  const flat = (x, y) => [x * RC - y * RS, (x * RS + y * RC) * TC];
  const depth = (p) => p[0] * RS + p[1] * RC, across = (p) => p[0] * RC - p[1] * RS;   // down the screen, and along it

  // the picture of a block: view = street.js view() of its shapes g on the card's 150 px, k times larger, in a page of w x h px where it
  // may use from `top` to `foot`. x, y = the metres at the middle (mx, my) of its place, z = px a metre
  function frame(view, g, w, h, top, foot) {
    const v = view(g, 150, 150), xs = v.ground.map((q) => q[0]), y0 = Math.min(...v.bs.map((b) => Math.min(...b.polys.flat().map((q) => q[1])) - b.up)), y1 = Math.max(...v.ground.map((q) => q[1]));
    const wide = Math.max(...xs) - Math.min(...xs) + 13, high = y1 - y0 + 22, k = Math.min(w * 0.97 / wide, (foot - top) * 0.96 / high);
    const mx = w / 2, my = (top + foot) / 2;
    return set(v, g, w, h, k, mx - (Math.max(...xs) + Math.min(...xs)) / 2 * k, my - (y0 + y1 - 6) / 2 * k, mx, my);
  }
  // the same where the caller wants it (site.js): the view v drawn k times larger with its corner at ox, oy
  function place(v, g, w, h, k, ox, oy) {
    const xs = v.ground.map((q) => q[0]), ys = v.ground.map((q) => q[1]), f = set(v, g, w, h, k, ox, oy, (Math.min(...xs) + Math.max(...xs)) / 2 * k + ox, (Math.min(...ys) + Math.max(...ys)) / 2 * k + oy);
    f.wide = (Math.max(...xs) - Math.min(...xs)) * k;
    return f;
  }
  function set(v, g, w, h, k, ox, oy, mx, my) {
    const z = v.s * k, p0 = v.bs[0].polys[0][0], at = [g.o[0] + g.l[0][2][0] / 10, g.o[1] + g.l[0][2][1] / 10], q = flat(at[0], at[1]);
    // px of a point of the city: P(x, y, height)
    const cx = p0[0] * k + ox - q[0] * z, cy = p0[1] * k + oy - q[1] * z, P = (x, y, up) => { const e = flat(x, y); return [e[0] * z + cx, e[1] * z + cy - (up || 0) * TS * z]; };
    const inv = (X, Y) => { const a = (X - cx) / z, b = (Y - cy) / z / TC; return [a * RC + b * RS, b * RC - a * RS]; };
    return { v, k, z, w, h, ox, oy, mx, my, P, inv, mid: inv(mx, my) };
  }

  // the houses within r metres of the block b, without its own -> [{ p, h, n }], back to front
  function around(C, b, r, G) {
    const K = C.K[b], own = new Set(root.TzBlockArt ? K.b.concat(root.TzBlockArt.inner(C, b)) : K.b), x = (K.x0 + K.x1) / 2, y = (K.y0 + K.y1) / 2, out = [];
    C.B.forEach((q, i) => {
      if (!q || !q.p || q.p.length < 4 || own.has(i)) return;
      const p = q.p, m = [p.reduce((a, c) => a + c[0], 0) / p.length, p.reduce((a, c) => a + c[1], 0) / p.length];
      if (Math.hypot(m[0] - x, m[1] - y) < r) out.push({ p, m, h: q.h || 9, n: i, cut: q.cut });
    });
    out.sort((a, c) => depth(a.m) - depth(c.m));
    out.land = landOf(G || C.G, x, y, r * 1.5);
    return out;
  }
  // the pieces of the city's ground within r metres of x, y, in metres; null: it has no ground of its own
  function landOf(G, x, y, r) {
    if (!G || !Array.isArray(G.r)) return null;
    const cut = (l, from) => {
      const p = [];
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (let i = from; i + 1 < l.length; i += 2) { const a = l[i] / 10, b = l[i + 1] / 10; p.push([a, b]); x0 = Math.min(x0, a); x1 = Math.max(x1, a); y0 = Math.min(y0, b); y1 = Math.max(y1, b); }
      return p.length > 1 && x0 < x + r && x1 > x - r && y0 < y + r && y1 > y - r ? p : null;
    };
    const set = (l) => (l || []).map((q) => cut(q, 0)).filter(Boolean);
    return { ways: G.r.map((q) => ({ w: q[0], p: cut(q, 2) })).filter((q) => q.p), green: set(G.g), square: set([...(G.s || []), ...(G.a || [])]), water: set(G.w) };
  }

  // ---------------- the light ----------------
  const rgb = (h) => [1, 3, 5].map((i) => Number.parseInt(h.slice(i, i + 2), 16));
  const mix = (a, b, t) => { const p = rgb(a), q = rgb(b); return '#' + p.map((v, i) => Math.round(v + (q[i] - v) * t).toString(16).padStart(2, '0')).join(''); };
  const smooth = (v) => { const t = Math.min(1, Math.max(0, v)); return t * t * (3 - 2 * t); };
  const CLOUD = { cloud: 0.55, fog: 0.7, rain: 0.85, storm: 1, snow: 0.6 }, RAD = Math.PI / 180;
  // the sun over a place, in degrees: mundo/look.js sunElev
  function sun(ms, ll) {
    const d = new Date(ms), N = (ms - Date.UTC(d.getUTCFullYear(), 0, 0)) / 864e5, lat = ll[0] * RAD, decl = 23.44 * RAD * Math.sin(2 * Math.PI * (284 + N) / 365);
    const H = (d.getUTCHours() + d.getUTCMinutes() / 60 + ll[1] / 15 - 12) * 15 * RAD;
    return Math.asin(Math.sin(lat) * Math.sin(decl) + Math.cos(lat) * Math.cos(decl) * Math.cos(H)) / RAD;
  }
  function light(o) {
    if (!o || o.hour === undefined) return null;
    const el = o.ll ? sun(o.at, o.ll) : 66 * Math.sin((o.hour - 7.2) / 24 * 2 * Math.PI) - 8, k = 1 - smooth((el + 6) / 12), gold = el > -6 && el < 14 ? Math.max(0, 1 - Math.abs(el - 2) / 10) : 0;
    let hour = o.hour;                                        // the hour the windows follow: lit when it is dark there, whatever the clock says
    if (k > 0.5 && hour >= 12 && hour < 19) hour = 19;
    if (k > 0.5 && hour >= 7 && hour < 12) hour = 6;
    if (k < 0.15 && hour >= 19) hour = 18;
    return { k, gold, hour, grey: CLOUD[o.wx] || 0, snow: o.wx === 'snow', wet: o.wx === 'rain' || o.wx === 'storm' };
  }
  function hue(name, L) {
    const p = PAL[name];
    if (!L) return p[0];
    let c = mix(mix(p[0], p[1], L.gold * 0.75), p[2], L.k);
    if (L.snow) c = mix(c, L.k > 0.5 ? '#a9b7dc' : '#f7fafc', p[3]);
    c = mix(c, DEEP, L.k * FAR);
    if (L.grey) c = mix(c, L.k > 0.5 ? '#26345c' : '#8f9aa8', L.grey * (L.wet && (name === 'road' || name === 'pave') ? 0.34 : 0.2));
    return c;
  }
  // a colour that is lit by day, at this hour
  const at = (c, L) => (L ? mix(mix(mix(c, '#ff9a5c', L.gold * 0.16), '#1c2552', L.k * 0.8), '#8f9aa8', L.grey * 0.18 * (1 - L.k)) : c);
  // NIGHT, one rule (L10 I5): the streets around go down into the dark, the walls of the block go darker and bluer but keep their colour, its windows,
  // shops and lamps are the light there is. DUSK multiplies: a white wall by it is the colour of a wall in the moonlight
  const DUSK = '#7882bd', DEEP = '#10173a', FAR = 0.42;
  let spare = null;                                           // the lit windows of the block painted last
  function over(g, f, draw, quick) {
    const L = f.light;
    if (!L) { draw(g, f.hour); return; }
    draw(g, L.hour);
    if (L.k < 0.03 && L.gold < 0.05 && !L.grey) return;
    air(g, f, L.k > 0.25 && g.getTransform ? (quick && spare && spare.of === g ? spare : windows(g, draw)) : null);
  }
  // the same a piece at a time (work.js): draw(g, hour) gives the pieces. The lights come on at the end
  function* overBy(g, f, draw) {
    const L = f.light;
    yield* draw(g, L ? L.hour : f.hour);
    if (!L || (L.k < 0.03 && L.gold < 0.05 && !L.grey)) return;
    let c = null;
    if (L.k > 0.25 && g.getTransform) {
      c = root.document.createElement('canvas');              // its own: `spare` may be asked for by another picture meanwhile
      const t = c.getContext('2d');
      c.width = g.canvas.width; c.height = g.canvas.height;
      try {
        t.setTransform(g.getTransform());
        for (const x of draw(t, 12)) yield x && 'light';
        only(t, g);
        yield;
        air(g, f, c);
        rest(); spare = c; spare.of = g;                      // only now: a page that closes empties `spare`, and this picture still needed it
      } finally { if (spare !== c) c.width = c.height = 0; }
      return;
    }
    air(g, f, null);
  }
  // a block of two says with two colours who raised each house: a lighter night on it, or the yellow is no longer yellow
  const twoLight = (L, e) => (L && e && e.who !== undefined ? { ...L, k: L.k * 0.5 } : L);
  // the same for one colour: a wall painted in it needs no air over it (mundo/owed-worker.js)
  function wallAt(c, L) {
    const m = rgb(mix('#ffffff', DUSK, L.k)), g = rgb(mix(c, '#ff8a46', L.gold > 0.05 ? L.gold * 0.16 * (1 - L.k * 0.6) : 0));
    return '#' + g.map((x, i) => Math.round(x * m[i] / 255).toString(16).padStart(2, '0')).join('');
  }
  // the colour of the hour over what is painted, and the lit windows on it
  function air(g, f, lit) {
    const L = f.light;
    if (!L) return;
    g.save();
    g.globalCompositeOperation = 'source-atop';
    const wash = (c) => { g.fillStyle = c; g.fillRect(-f.w, -f.h, f.w * 3, f.h * 3); };
    if (L.gold > 0.05) wash('rgba(255,138,70,' + (L.gold * 0.16 * (1 - L.k * 0.6)).toFixed(3) + ')');
    if (L.grey) wash('rgba(120,132,150,' + (L.grey * 0.16 * (1 - L.k)).toFixed(3) + ')');
    if (L.k > 0.03) moon(g, L);
    if (lit) { g.globalCompositeOperation = 'lighter'; g.globalAlpha = Math.min(1, L.k * 1.2); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(lit, 0, 0); }
    g.restore();
  }
  // the colour of the night over what is painted on g and nowhere else (a multiply over nothing would paint its own colour)
  let film = null;
  function moon(g, L) {
    if (!film) film = root.document.createElement('canvas');
    const t = film.getContext('2d');
    film.width = g.canvas.width; film.height = g.canvas.height;
    t.fillStyle = mix('#ffffff', DUSK, L.k); t.fillRect(0, 0, film.width, film.height);
    t.globalCompositeOperation = 'destination-in'; t.drawImage(g.canvas, 0, 0);
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'multiply'; g.drawImage(film, 0, 0); g.restore();
    film.width = film.height = 0;
  }
  // what stands on the block, as it is seen: where the light of the ground cannot be
  // what is painted on t stays on the block's pavement: its outline and the stone round it (street.js slab)
  const SLAB = 11;
  function within(t, ring) {
    const m = root.document.createElement('canvas'), c = m.getContext('2d');
    m.width = t.canvas.width; m.height = t.canvas.height;
    c.setTransform(t.getTransform());
    c.lineJoin = 'round'; c.lineWidth = SLAB; c.beginPath(); trace(c, ring); c.fill(); c.stroke();
    t.save(); t.setTransform(1, 0, 0, 1, 0, 0); t.globalCompositeOperation = 'destination-in'; t.drawImage(m, 0, 0); t.restore();
    m.width = m.height = 0;
  }
  function erase(t, bs) {
    const quad = (l) => { t.beginPath(); trace(t, l); t.fill(); };
    t.globalCompositeOperation = 'destination-out'; t.fillStyle = '#000';
    for (const p of bs.flatMap((b) => b.polys.map((q) => ({ q, up: b.up })))) {
      quad(p.q); quad(p.q.map((c) => [c[0], c[1] - p.up]));
      p.q.forEach((a, i) => { const z = p.q[(i + 1) % p.q.length]; quad([a, z, [z[0], z[1] - p.up], [a[0], a[1] - p.up]]); });
    }
    t.globalCompositeOperation = 'source-over';
  }
  // the light on the pavement before the walls that look at the street: wide and warm under each shop (open(i)), smaller at each door, and low all along
  // the wall. It ends at the kerb, and it does not climb the houses: there is a faint touch of it on their first metre. l = where the walls are
  // (shopfronts.js spots), on the block's own measure
  const EASE = [[0, 1], [0.2, 0.86], [0.4, 0.55], [0.6, 0.26], [0.8, 0.07], [1, 0]];   // no edge that the eye can find
  function pools(g, f, l, open) {
    const L = f.light, v = f.v, k = v.w / 150, front = root.TzStreet && root.TzStreet.pave && root.TzStreet.pave.front;
    if (!L || L.k < 0.2) return;
    if (!film) film = root.document.createElement('canvas');
    const t = film.getContext('2d'), rows = l.map((p, i) => ({ p, i })).filter((x) => x.p && !(front && !front(v, x.p)));
    film.width = g.canvas.width; film.height = g.canvas.height;
    t.setTransform(g.getTransform()); t.translate(f.ox, f.oy); t.scale(f.k, f.k);
    const pool = (x, y, slope, r, a) => {
      const c = t.createRadialGradient(0, 0, 0, 0, 0, r);
      for (const [at, n] of EASE) c.addColorStop(at, 'rgba(255,' + Math.round(172 + 26 * n) + ',' + Math.round(88 + 32 * n) + ',' + (a * n).toFixed(3) + ')');
      t.save(); t.transform(1, slope, 0, 0.62, x, y); t.fillStyle = c; t.fillRect(-r, -r, 2 * r, 2 * r); t.restore();
    };
    const c = v.ground.reduce((m, q) => [m[0] + q[0] / v.ground.length, m[1] + q[1] / v.ground.length], [0, 0]);
    v.ground.forEach((a, i) => {                                 // low and even, all along the two sides that are seen
      const z = v.ground[(i + 1) % v.ground.length], dx = z[0] - a[0], dy = z[1] - a[1], n = Math.ceil(Math.hypot(dx, dy) / (3 * k));
      if (Math.abs(dx) < 0.1 || (c[1] - a[1]) * Math.sign(dx) * dx > (c[0] - a[0]) * Math.sign(dx) * dy) return;   // the centre is under it: a side of behind
      for (let m = 0; m < n; m++) pool(a[0] + dx * (m + 0.5) / n, a[1] + dy * (m + 0.5) / n - k, 0, 12 * k, 0.085 * L.k);
    });
    for (const { p, i } of rows) {
      const w = Math.max(1, p.z[0] - p.a[0]), dy = p.z[1] - p.a[1], shop = open(i), u = shop ? 0.5 : 0.3 + (i * 37 % 40) / 100;
      pool(p.a[0] + w * u, p.a[1] + dy * u + 1.2 * k, dy / w, shop ? Math.max(12 * k, w * 0.66) : 9 * k, (shop ? 0.8 : 0.42) * L.k);
    }
    within(t, v.ground);
    erase(t, v.bs);
    for (const { p, i } of rows) {
      const h = p.h * 0.4, c = t.createLinearGradient(0, 0, 0, -h), a = (open(i) ? 0.16 : 0.08) * L.k, w = Math.max(1, p.z[0] - p.a[0]);
      c.addColorStop(0, 'rgba(255,190,110,' + a.toFixed(3) + ')'); c.addColorStop(1, 'rgba(255,190,110,0)');
      t.save(); t.transform(1, (p.z[1] - p.a[1]) / w, 0, 1, p.a[0], p.a[1]); t.fillStyle = c; t.fillRect(0, -h, w, h); t.restore();
    }
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(film, 0, 0); g.restore();
    film.width = film.height = 0;
  }
  // what the block has at night and not at noon, as light
  function windows(g, draw) {
    if (!spare) spare = root.document.createElement('canvas');
    const c = spare, t = c.getContext('2d');
    c.of = g;
    c.width = g.canvas.width; c.height = g.canvas.height;    // (sets everything back, and clears it)
    t.setTransform(g.getTransform());
    draw(t, 12);
    only(t, g);
    return c;
  }
  function only(t, g) {
    const c = t.canvas;
    if (!film) film = root.document.createElement('canvas');
    const n = film.getContext('2d');
    film.width = c.width; film.height = c.height;                // both on black first: the difference of two see-through pixels that are the same is not nothing
    n.fillStyle = '#000'; n.fillRect(0, 0, c.width, c.height); n.drawImage(g.canvas, 0, 0);
    t.setTransform(1, 0, 0, 1, 0, 0);
    t.globalCompositeOperation = 'destination-over'; t.fillStyle = '#000'; t.fillRect(0, 0, c.width, c.height);
    t.globalCompositeOperation = 'difference'; t.drawImage(film, 0, 0);
    film.width = film.height = 0;
    t.globalCompositeOperation = 'multiply'; t.fillStyle = '#a6ff33'; t.fillRect(0, 0, c.width, c.height);   // blue glass -> yellow light: what is left of it is the warm part
    t.globalCompositeOperation = 'destination-in'; t.drawImage(g.canvas, 0, 0);   // where the block is not there is nothing: a multiply over nothing paints its own colour
  }
  function rest() { if (spare) { spare.width = spare.height = 0; spare.of = null; } }   // the page has closed

  const line = (l, f) => { const P = new root.Path2D(); for (const p of l) p.forEach((q, i) => { const a = f.P(q[0], q[1]); if (i) P.lineTo(a[0], a[1]); else P.moveTo(a[0], a[1]); }); return P; };

  function trace(g, l) { l.forEach((q, i) => { if (i) g.lineTo(q[0], q[1]); else g.moveTo(q[0], q[1]); }); g.closePath(); }
  function outline(f, near) {
    const p = new root.Path2D();
    for (const b of near) trace(p, b.p.map((q) => f.P(q[0], q[1])));
    return p;
  }
  // the ground: yards, parks, squares, water, streets with their pavements; the block's own pavement is painted with it
  // f.wide: the block's own width in px, for a page much larger than the block (film.js)
  function ground(g, f, near) {
    const L = f.light, land = near.land, all = outline(f, near), mine = new root.Path2D(), z = f.z, E = f.era && f.era !== 'now' ? root.TzEra : null, H = (n) => (E ? E.tone(f.era, n, hue(n, L)) : hue(n, L));   // f.era: another time (era.js)
    trace(mine, f.v.ground.map((q) => [q[0] * f.k + f.ox, q[1] * f.k + f.oy]));
    g.fillStyle = H('yard'); g.fillRect(0, 0, f.w, f.h);
    g.lineJoin = g.lineCap = 'round';
    const band = (path, m, col) => { g.strokeStyle = g.fillStyle = col; g.lineWidth = m * 2 * z; g.stroke(path); g.fill(path); };
    const stroke = (path, m, col) => { g.strokeStyle = col; g.lineWidth = m * z; g.stroke(path); };
    if (land) {
      const fill = (l, n, edge, m) => { const p = line(l, f); stroke(p, m, H(edge)); g.fillStyle = H(n); g.fill(p, 'evenodd'); };
      fill(land.green, 'grass', 'paveD', 1.4); fill(land.square, 'plaza', 'paveD', 1.2); fill(land.water, 'water', 'shore', 2.6);
      band(all, 1.8, H('pave'));
      if (!f.ways) { const by = new Map(); for (const r of land.ways) { if (!by.has(r.w)) by.set(r.w, []); by.get(r.w).push(r.p); } f.ways = [...by].map(([w, l]) => [w, line(l, f)]); }
      for (const [w, p] of f.ways) if (w > 5) stroke(p, w + 2 * WALK, H('pave'));
      band(mine, WALK, H('pave'));
      for (const [w, p] of f.ways) if (w > 5) stroke(p, w + 1, H('kerb'));
      for (const [w, p] of f.ways) stroke(p, Math.max(3, w), H(w > 5 ? 'road' : 'plaza'));
      g.lineCap = 'butt'; g.globalAlpha = 0.8; g.setLineDash([3 * z, 4 * z]);
      if (!E || f.era === '1985') for (const [w, p] of f.ways) if (w >= 10) stroke(p, 0.45, H('mark'));
      g.setLineDash([]); g.globalAlpha = 1; g.lineCap = 'round';
    } else {
      band(all, ROAD, H('road')); band(mine, ROAD + 2, H('road'));
      g.setLineDash([2.4 * z, 2.8 * z]);
      g.strokeStyle = H('mark'); g.lineWidth = Math.max(1.2, 0.3 * z);
      g.save();                                               // the line in the middle of the street, around the block
      g.translate(f.mx, f.my); g.scale(1 + 13 * z / (f.wide || f.w) * 1.5, 1 + 13 * z / (f.wide || f.w) * 1.7); g.translate(-f.mx, -f.my); g.stroke(mine);
      g.restore(); g.setLineDash([]);
      band(all, WALK + 0.5, H('kerb')); band(all, WALK, H('pave'));
    }
    if (!f.spots) { const s = plant(f, near); f.spots = s.trees; f.lamps = s.lamps; }
    if (L && L.k > 0.2) glow(g, f, mine, L);
    if (E) E.ground(g, f, near);
    trees(g, f);
  }
  // the street lamps' light on the pavement, and round the block, where the player's eyes are
  function glow(g, f, mine, L) {
    g.save();
    g.globalCompositeOperation = 'lighter';
    for (let m = 9; m > 0.5; m -= 0.6) { g.strokeStyle = 'rgba(255,176,84,' + (0.018 * L.k).toFixed(4) + ')'; g.lineWidth = m * 2 * f.z; g.stroke(mine); }   // many faint ones: no step is seen
    for (const [x, y] of f.lamps || []) {
      const q = f.P(x, y), r = 7.5 * f.z;
      g.save(); g.translate(q[0], q[1]); g.scale(1, TC);
      const c = g.createRadialGradient(0, 0, 0, 0, 0, r);
      c.addColorStop(0, 'rgba(255,196,104,' + (0.62 * L.k).toFixed(3) + ')'); c.addColorStop(0.35, 'rgba(255,170,80,' + (0.26 * L.k).toFixed(3) + ')'); c.addColorStop(1, 'rgba(255,150,70,0)');
      g.fillStyle = c; g.fillRect(-r, -r, 2 * r, 2 * r);
      g.restore();
    }
    g.restore();
    if (f.era && f.era !== 'now') return;
    for (const [x, y] of f.lamps || []) {                    // the lamp itself: a thin post and a small round light
      const a = f.P(x, y), b = f.P(x, y, 4.2);
      g.strokeStyle = '#2b2f4a'; g.lineWidth = Math.max(0.8, 0.22 * f.z); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke();
      g.fillStyle = '#fff0bd'; g.beginPath(); g.arc(b[0], b[1], Math.max(1.1, 0.42 * f.z), 0, 7); g.fill();
    }
  }
  function trees(g, f) {
    for (const [x, y, name, size] of f.spots) {
      const im = pic(name, f, f.light), q = f.P(x, y);
      g.fillStyle = 'rgba(43,28,38,.2)'; g.beginPath(); g.ellipse(q[0] + size * z0(f) * 0.12, q[1], size * z0(f) * 0.4, size * z0(f) * 0.17, 0, 0, 7); g.fill();
      if (im) { const w = size * z0(f), h = w * (im.naturalHeight || im.height) / (im.naturalWidth || im.width); g.drawImage(im, q[0] - w / 2, q[1] - h * 0.94, w, h); }
    }
  }
  const z0 = (f) => Math.min(4, f.z);
  // where trees and lamps stand: along the pavements, every few steps and never in a house or against the block; some in the parks
  function plant(f, near) {
    const out = [], lamps = [], mine = f.v.ground.map((q) => f.inv(q[0] * f.k + f.ox, q[1] * f.k + f.oy)), mid = f.mid, land = near.land;
    const seen = (x, y) => { const q = f.P(x, y); return q[0] > -20 && q[0] < f.w + 20 && q[1] > 0 && q[1] < f.h + 30; };
    const free = (x, y, m) => !near.some((b) => Math.hypot(b.m[0] - x, b.m[1] - y) < 60 && inside(b.p, x, y)) && !inside(mine, x, y) && gapTo(mine, x, y) > m;
    const some = (x, y) => Math.abs(Math.trunc(x * 7 + y * 13)) % 5;
    if (land) {
      const kerb = land.ways.filter((r) => r.w > 5), inRoad = (x, y, me) => kerb.some((r) => r !== me && gapTo(r.p, x, y, true) < r.w / 2 + 0.6);
      for (const r of kerb) {
        let left = 8, n = 0;
        for (let i = 1; i < r.p.length; i++) {
          const a = r.p[i - 1], b = r.p[i], len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / len, uy = (b[1] - a[1]) / len;
          for (; left < len; left += 9) {
            const side = n % 2 ? 1 : -1, o = side * (r.w / 2 + 1.7), x = a[0] + ux * left - uy * o, y = a[1] + uy * left + ux * o, lamp = n % 4 === 1;
            n++;
            if (!seen(x, y) || out.length + lamps.length > 110 || inRoad(x, y, r)) continue;
            if (lamp) { if (free(x, y, 0.5)) lamps.push([x, y]); } else if (some(x, y) > 1 && free(x, y, 4)) out.push([x, y, some(y, x) === 2 ? 'oak' : 'tree', 5.4]);
          }
          left -= len;
        }
      }
      for (const p of land.green) {
        const xs = p.map((q) => q[0]), ys = p.map((q) => q[1]), x0 = Math.max(Math.min(...xs), mid[0] - 150), x1 = Math.min(Math.max(...xs), mid[0] + 150), y0 = Math.max(Math.min(...ys), mid[1] - 150), y1 = Math.min(Math.max(...ys), mid[1] + 150);
        for (let x = x0 + 6; x < x1; x += 13) for (let y = y0 + 6; y < y1; y += 13) {
          const j = some(x, y), a = x + j * 1.6, b = y + ((j * 3) % 5) * 1.6;
          if (j < 4 && out.length < 150 && seen(a, b) && inside(p, a, b) && free(a, b, 4) && !inRoad(a, b)) out.push([a, b, ['tree', 'oak', 'bush', 'tree'][j], j === 2 ? 4 : 7]);
        }
      }
    } else {
      for (const b of near) {
        const u = b.p[b.n % (b.p.length - 1)], d = Math.hypot(u[0] - b.m[0], u[1] - b.m[1]) || 1, x = u[0] + (u[0] - b.m[0]) / d * 2.2, y = u[1] + (u[1] - b.m[1]) / d * 2.2;
        if (!seen(x, y) || !free(x, y, 4)) continue;
        if (b.n % 2) { if (b.n % 3 === 0) lamps.push([x, y]); } else out.push([x, y, b.n % 3 ? 'tree' : 'bush', b.n % 3 ? 5.4 : 3.6]);
      }
    }
    return { trees: out.sort((a, b) => depth(a) - depth(b)), lamps };
  }
  // metres from a point to a line of points (closed, or open)
  function gapTo(p, x, y, open) {
    let m = 1e9;
    for (let i = open ? 1 : 0; i < p.length; i++) {
      const a = p[(i || p.length) - 1], b = p[i], dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
      m = Math.min(m, Math.hypot(a[0] + dx * t - x, a[1] + dy * t - y));
    }
    return m;
  }
  function inside(p, x, y) {
    let on = false;
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > y) !== (p[j][1] > y) && x < (p[j][0] - p[i][0]) * (y - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) on = !on;
    return on;
  }
  // the houses behind the block (front = false) or before it
  function houses(g, f, near, front) {
    const line = depth(f.mid);
    for (const b of near) if ((depth(b.m) > line) === front) { if (b.gift && root.TzGift) root.TzGift.stand(g, f, b); else house(g, f, b); }   // gift: a house somebody sent (gift-house.js)
  }
  // low walls, a low roof with its edge, and the shadow they throw: quiet, but houses. b.flat: only its plot (gift-scene.js: it would hide the house)
  function house(g, f, b) {
    const up = b.flat ? 0.45 : Math.max(2.4, b.h * (b.mine ? 0.8 : LOW)), low = b.p.map((q) => f.P(q[0], q[1])), top = b.p.map((q) => f.P(q[0], q[1], up)), L = f.light, z = f.z;
    if (!low.some((q) => q[0] > -30 && q[0] < f.w + 30 && q[1] > -30 && q[1] < f.h + 60)) return;
    const [wall, roof] = (b.mine ? MINE[b.n % MINE.length] : IDLE[b.n % IDLE.length]).map((c) => at(c, L)), n = low.length;
    let a = 0;
    for (let i = 0, j = n - 1; i < n; j = i++) a += low[j][0] * low[i][1] - low[i][0] * low[j][1];
    g.fillStyle = 'rgba(52,40,84,' + (L ? 0.24 - 0.08 * L.grey : 0.24) + ')';
    for (const m of [0.5, 1]) { g.beginPath(); trace(g, low.map((q) => [q[0] + up * 0.62 * z * m, q[1] + up * 0.2 * z * m])); g.fill(); }
    const sides = root.TzHouses && root.TzHouses.sides(b), dark = L ? L.k : 0;   // a house round a courtyard: the courtyard's walls first
    for (let s = 0; s < (sides || low).length; s++) {
      const i = sides ? sides[s] - 1 : s, j = (i + 1) % n, l = low[i], m = low[j];
      if (l[0] === m[0] || (m[0] > l[0]) === (a > 0)) continue;
      const sunny = (m[1] - l[1]) * (m[0] - l[0]) > 0;
      g.beginPath(); trace(g, [l, m, top[j], top[i]]);
      g.fillStyle = wall; g.fill();
      g.fillStyle = sunny ? 'rgba(80,60,60,.1)' : 'rgba(66,46,72,.28)'; g.fill();
      if (up * z > 7) holes(g, l, m, up * z * TS, dark, b.n + i);
    }
    const tile = L && L.snow ? mix(roof, dark > 0.5 ? '#a9b7dc' : '#ffffff', 0.75) : roof;
    g.beginPath(); trace(g, top); g.fillStyle = tile; g.fill();
    if (root.TzBlockArt && !b.flat && !sides && z > 0.8) relief(g, f, b, up, low, top, tile, wall, a > 0);
    if (sides) { g.beginPath(); for (const i of sides) { g.moveTo(top[i - 1][0], top[i - 1][1]); g.lineTo(top[i][0], top[i][1]); } }   // no line along the cut
    g.strokeStyle = 'rgba(255,255,255,' + (0.5 - 0.32 * dark).toFixed(2) + ')'; g.lineWidth = Math.max(0.8, 0.3 * z); g.stroke();
  }
  // a little more than a box: two slopes with their ridge, or the shade of the parapet and the end of the stairs. Two or three colours, no windows more
  function relief(g, f, b, up, low, top, tile, wall, turn) {
    const z = f.z, e0 = b.p[0], e1 = b.p[b.p.length - 1], n = top.length - (e0[0] === e1[0] && e0[1] === e1[1] ? 1 : 0), fill = (l, c) => { g.beginPath(); trace(g, l); g.fillStyle = c; g.fill(); }, len = (i, j) => Math.hypot(b.p[i][0] - b.p[j][0], b.p[i][1] - b.p[j][1]);
    const c = [];                                             // its corners
    for (let i = 0; i < n; i++) { const p = b.p[(i || n) - 1], q = b.p[i], r = b.p[(i + 1) % n], x = (q[0] - p[0]) * (r[1] - q[1]) - (q[1] - p[1]) * (r[0] - q[0]), l = len((i || n) - 1, i) * len(i, (i + 1) % n); if (l > 0.2 && Math.abs(x) > 0.2 * l) c.push(i); }
    if (c.length === 4 && b.n % 3) {
      const k = len(c[0], c[1]) + len(c[2], c[3]) < len(c[1], c[2]) + len(c[3], c[0]) ? 0 : 1, q = [0, 1, 2, 3].map((i) => c[(i + k) % 4]), wide = Math.min(len(q[0], q[1]), len(q[2], q[3])), h = Math.min(3, wide * 0.2) * z * TS;
      const like = (s, t) => s < t * 1.35 && t < s * 1.35;
      if (wide > 4 && wide < 22 && like(len(q[0], q[1]), len(q[2], q[3])) && like(len(q[1], q[2]), len(q[3], q[0]))) {
        const T = q.map((i) => top[i]), e = (s, t) => [(s[0] + t[0]) / 2, (s[1] + t[1]) / 2 - h], r0 = e(T[0], T[1]), r1 = e(T[2], T[3]), y = (l) => l.reduce((s, o) => s + o[1], 0) / l.length;
        const l = [[T[1], T[2], r1, r0], [T[3], T[0], r0, r1], [T[0], T[1], r0], [T[2], T[3], r1]].sort((s, t) => y(s) - y(t));
        for (const o of l) { const left = o.length === 4 ? (o[0][0] + o[1][0]) / 2 < (r0[0] + r1[0]) / 2 : 0; fill(o, o.length === 3 ? wall : tile); fill(o, o.length === 3 ? 'rgba(66,46,72,.16)' : left ? 'rgba(255,244,214,.2)' : 'rgba(92,44,60,.16)'); }
        g.strokeStyle = 'rgba(255,246,226,.4)'; g.lineWidth = Math.max(0.7, 0.3 * z); g.beginPath(); g.moveTo(r0[0], r0[1]); g.lineTo(r1[0], r1[1]); g.stroke();
        return;
      }
    }
    const d = 1.1 * z;                                        // a flat roof lies a little lower than its edge
    g.beginPath();
    for (let i = 0; i < n; i++) { const p = top[i], q = top[(i + 1) % n]; if ((q[0] > p[0]) === turn && Math.abs(q[0] - p[0]) > z) trace(g, [p, q, [q[0], q[1] + d], [p[0], p[1] + d]]); }
    g.fillStyle = 'rgba(70,46,72,.15)'; g.fill();
    if (b.n % 2 || !inside(b.p, b.m[0], b.m[1]) || gapTo(b.p, b.m[0], b.m[1]) < 3.4) return;
    const P = (x, y, u) => f.P(b.m[0] + x, b.m[1] + y, up + u), s = 1.7, box = [[-s, -s], [s, -s], [s, s], [-s, s]], H = 2.4;
    fill(box.map(([x, y]) => { const q = P(x, y, 0); return [q[0] + 1.6 * z, q[1] + 0.5 * z]; }), 'rgba(52,40,84,.16)');
    for (let i = 0; i < 4; i++) { const p = box[i], q = box[(i + 1) % 4], a = P(p[0], p[1], 0), e = P(q[0], q[1], 0); if (a[1] + e[1] < 2 * P(0, 0, 0)[1]) continue; const l = [a, e, P(q[0], q[1], H), P(p[0], p[1], H)]; fill(l, wall); fill(l, (e[0] - a[0]) * (e[1] - a[1]) > 0 ? 'rgba(80,60,60,.08)' : 'rgba(66,46,72,.26)'); }
    fill(box.map(([x, y]) => P(x * 1.15, y * 1.15, H)), wall);
  }
  // a row of small windows on a low wall; at night one of each four has its light on
  function holes(g, a, z, up, dark, seed) {
    const len = Math.hypot(z[0] - a[0], z[1] - a[1]), n = Math.floor(len / 15);
    if (n < 1 || n > 40) return;
    const w = 4.2 / len;
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n - w / 2, x = a[0] + (z[0] - a[0]) * t, y = a[1] + (z[1] - a[1]) * t - up * 0.76, ex = (z[0] - a[0]) * w, ey = (z[1] - a[1]) * w, h = Math.min(6, up * 0.42);
      g.fillStyle = dark > 0.35 && (seed * 7 + i * 5) % 4 === 0 ? '#ffcf78' : 'rgba(60,44,72,' + (0.24 + 0.2 * dark).toFixed(2) + ')';
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + ex, y + ey); g.lineTo(x + ex, y + ey + h); g.lineTo(x, y + h); g.closePath(); g.fill();
    }
  }

  // the game's own trees: null until the picture is here, then f.again()
  const pics = {};
  function pic(name, f, L) {
    const A = root.GamekitArt, src = A && A.pic ? A.pic('map', name) : '';
    if (!src) return null;
    let p = pics[name];
    if (!p) { p = pics[name] = { im: new root.Image(), wait: new Set() }; p.im.onload = () => { for (const w of p.wait) if (w.again) w.again(); p.wait.clear(); }; p.im.src = src; }
    if (p.im.complete && p.im.naturalWidth) return L && (L.k > 0.03 || L.gold > 0.05) ? dusky(p, L) : p.im;
    p.wait.add(f);
    return null;
  }
  // the trees' pictures asked for: a promise, for whoever paints only once
  function warm() {
    // waits: whoever asks brings the clock (gift-scene.js races it, 900 ms); one whose picture fails never answers
    return Promise.all(['tree', 'oak', 'bush'].map((n) => { pic(n, {}, null); const p = pics[n]; return !p || p.im.complete ? null : new Promise((ok) => { p.wait.add({ again: ok }); }); }));
  }
  // the same tree in this light, kept while the light is the same
  function dusky(p, L) {
    const key = Math.round(L.k * 12) + '.' + Math.round(L.gold * 6);
    if (p.key === key) return p.dusk;
    const c = root.document.createElement('canvas'), g = c.getContext('2d');
    c.width = p.im.naturalWidth; c.height = p.im.naturalHeight;
    g.drawImage(p.im, 0, 0);
    g.globalCompositeOperation = 'source-atop';
    g.fillStyle = 'rgba(255,138,70,' + (L.gold * 0.18).toFixed(3) + ')'; g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = 'rgba(18,26,82,' + (L.k * 0.52).toFixed(3) + ')'; g.fillRect(0, 0, c.width, c.height);
    p.key = key; p.dusk = c;
    return c;
  }

  // ================ the sky of a picture that has a horizon: Inicio (home-street.js) and a house sent by link (gift-scene.js) ================
  // G = { W, H, hz: the horizon, top, foot: where the ground begins and ends to be looked at }
  // the sky from its top to the horizon, and the far roofs, in the light L
  function skyOf(L) {
    const c = (day, gold, night, grey) => { let x = mix(mix(day, gold, L.gold * 0.9), night, L.k); if (L.grey) x = mix(x, L.k > 0.5 ? '#222c4c' : grey, L.grey * 0.62); return x; };
    return { top: c('#58b0ea', '#7f8fd0', '#111a40', '#8a9aa8'), low: c('#dff3fb', '#ffcf9a', '#45569a', '#c6d0d6'), far: c('#b4d8ea', '#d9a08f', '#36457f', '#a9b6bf'), far2: c('#97c6dd', '#b97f8a', '#29366a', '#93a2ad') };
  }
  const rnd = (i, n) => ((Math.imul(i + 11, 2654435761) >>> 9) % 1000) / 1000 * n;
  // the sky down to the horizon, the sun or the moon, the roofs of the rest of the city. G.bare: those roofs alone, over nothing
  function sky(g, G, L, hour, mon) {
    const c = skyOf(L), hz = G.hz, W = G.W, k = Math.max(0.6, hz / 130), s = g.createLinearGradient(0, 0, 0, hz);
    s.addColorStop(0, c.top); s.addColorStop(1, c.low);
    g.save(); g.beginPath(); g.rect(0, 0, W, hz); g.clip();
    if (G.bare) g.clearRect(0, 0, W, hz); else { g.fillStyle = s; g.fillRect(0, 0, W, hz); }
    if (!G.bare && L.k > 0.5 && L.grey < 0.4) { g.fillStyle = '#fff'; for (let i = 0; i < 46; i++) { g.globalAlpha = (0.3 + (i % 5) * 0.13) * L.k; const z = i % 6 ? 1.2 : 2; g.fillRect(rnd(i, W), rnd(i * 7 + 3, hz * 0.8), z, z); } g.globalAlpha = 1; }
    const day = L.k < 0.55, t = Math.max(0, Math.min(1, (hour - 6.5) / 14)), x = day ? W * (0.1 + 0.8 * t) : W * 0.83, y = day ? hz * (0.86 - Math.sin(t * Math.PI) * 0.62) : hz * 0.3, r = (day ? 15 : 12) * k;
    if (!G.bare && L.grey < 0.8) {
      const h = g.createRadialGradient(x, y, r * 0.4, x, y, r * 4.4), a = 0.75 * (1 - L.grey * 0.8);
      h.addColorStop(0, (day ? 'rgba(255,240,190,' : 'rgba(214,224,255,') + a.toFixed(2) + ')'); h.addColorStop(1, day ? 'rgba(255,240,190,0)' : 'rgba(214,224,255,0)');
      g.fillStyle = h; g.fillRect(x - r * 4.4, y - r * 4.4, r * 8.8, r * 8.8);
      g.save();
      if (!day) { const q = new root.Path2D(); q.rect(x - r * 2, y - r * 2, r * 4, r * 4); q.arc(x + r * 0.45, y - r * 0.3, r * 0.86, 0, 7); g.clip(q, 'evenodd'); }   // a crescent: what it lacks is the sky, not a dark disc on it
      g.fillStyle = day ? mix('#fff3b8', '#ffd08a', L.gold) : '#fdf5d8'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
      g.restore();
    }
    const cl = mix(mix('#ffffff', '#ffd9c2', L.gold), '#46558f', L.k), n = G.bare ? 0 : L.grey ? 7 : 3;
    for (let i = 0; i < n; i++) {
      const cx = L.grey ? W * (i + 0.3) / n : [0.2, 0.6, 0.93][i] * W, cy = hz * (L.grey ? 0.16 + (i % 3) * 0.14 : [0.44, 0.2, 0.58][i]), w = (20 + (i * 13) % 12) * k * (L.grey ? 1.7 : 1);
      g.globalAlpha = (L.grey ? 0.55 : 0.82) * (1 - L.k * 0.45); g.fillStyle = L.grey ? mix(cl, L.k > 0.5 ? '#2a3556' : '#7d8b98', 0.45) : cl;
      g.beginPath(); g.ellipse(cx, cy, w, w * 0.3, 0, 0, 7); g.ellipse(cx - w * 0.35, cy - w * 0.2, w * 0.42, w * 0.32, 0, 0, 7); g.ellipse(cx + w * 0.2, cy - w * 0.28, w * 0.5, w * 0.42, 0, 0, 7); g.fill();
    }
    g.globalAlpha = 1;
    [[c.far, 0.3, 25, 7], [c.far2, 0.17, 19, 3]].forEach(([col, tall, step, seed], row) => {
      for (let X = -8, i = 0; X < W; i++) {
        const w = step * k * (0.7 + ((i * seed * 13) % 7) / 10), h = hz * tall * (0.5 + ((i * seed * 29) % 9) / 13), top = hz - h;
        g.fillStyle = col; g.fillRect(X, top, w + 0.6, h + 1);
        if (i % 4 === 1) { g.beginPath(); g.moveTo(X, top); g.lineTo(X + w / 2, top - 7 * k); g.lineTo(X + w, top); g.closePath(); g.fill(); }
        if (i % 5 === 3) g.fillRect(X + w * 0.6, top - 5 * k, 3 * k, 6 * k);
        if (L.k > 0.3) { g.fillStyle = 'rgba(255,214,128,' + (0.62 * L.k).toFixed(2) + ')'; for (let j = 0; j < 6; j++) if ((i * 7 + j * 5 + row) % 3 === 0) { const wy = top + 4 * k + Math.floor(j / 2) * 6 * k; if (wy < hz - 4) g.fillRect(X + w * (j % 2 ? 0.58 : 0.2), wy, 2, 2.6); } }
        X += w;
      }
    });
    if (mon && mon.complete && mon.naturalWidth) {                // the last monument the player raised, far away over the roofs
      const w = 58 * k, h = w * mon.naturalHeight / mon.naturalWidth, X = Math.min(W - w * 0.9, W * 0.8);
      g.globalAlpha = 0.95 - L.k * 0.4; g.drawImage(mon, X - w / 2, hz - h * 0.94, w, h); g.globalAlpha = 1;
    }
    g.restore();
  }
  // the ground goes into the air of the horizon
  function haze(g, G, L) {
    const c = rgb(skyOf(L).low).join(','), d = Math.max(34, (G.foot - G.top) * (G.deep || 0.42)), h = g.createLinearGradient(0, G.hz, 0, G.hz + d);
    h.addColorStop(0, 'rgba(' + c + ',.96)'); h.addColorStop(0.35, 'rgba(' + c + ',.5)'); h.addColorStop(1, 'rgba(' + c + ',0)');
    g.fillStyle = h; g.fillRect(0, 0, G.W, G.hz + d);
  }
  root.TzScene = { sky, skyOf, haze, warm, frame, place, around, ground, houses, light, over, overBy, wallAt, twoLight, air, pools, rest, depth, across, hue };
})(window);
