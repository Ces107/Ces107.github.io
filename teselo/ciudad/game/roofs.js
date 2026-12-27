/* Teselo 1.9.0 «You choose the roofs» (L4 F1): what a player puts on the roof of a house of their blocks. Each of the twelve is described once, below in THINGS,
 * with a few solid shapes in metres, and is seen the same everywhere: on the street page, the widget, the reminder and the film (paint, on a canvas), and in
 * the city in real light (mesh, given to mundo/light/roofs.js). Nothing here is a picture file.
 *   window.TzRoofs = {
 *     LIST, info(id), name(id, lang), on(), price(id), of(e, i) -> id | '', paid(e, i, id), put(e, i, id), cost(e, i, id)
 *     place(polys, id) -> { x, y, a, s, w, d } where it stands on that roof (metres and the turn of its long side), or null: it does not fit
 *     fits(g, i, id) the same for the house i of shapes() g;   corner(g, i, id) -> [x, y] metres of the roof that it leaves free, for a neighbour's cat
 *     house(g, v, i, e, hour) the roof of one house, painted with it (street.js);   free(v, i, e) the px of its free corner;   lights(g, v, e, k) their light over a dark picture, k = 0..1 of night
 *     live(e, l) the houses whose moving part somebody else draws now;   movers(v, e, hour) -> what moves on them, for the street page
 *     patch(id, a, u, dark) one of them for the painted map
 *     thumb(id, w, h) a picture for the row;   mesh(id, s) the shapes, told to s = { box, tube, ball, quad, tri } (light/city.js);   inCity(e, g) -> [[x, y, a, s, id]] }
 * A pool, trees, a cinema are only ever somebody's choice: the city itself puts none (light/engine.js things).
 * State: e.r = { house: id }, e.rb = { house: [the ones paid for] } in the finished block's record: one paid for costs nothing again on that house.
 * HQ city.street.roofs { on, price: { id: coins } }. The price does not go up with how many there are. */
(function (root) {
  'use strict';
  const KINDS = [   // id, name, coins, metres wide and deep, the least roof (m²) it is offered for
    ['macetas', 'Macetas', 'Potted plants', 'Vasos', 0, 6, 4.4, 0], ['ropa', 'Ropa tendida', 'Washing line', 'Roupa no varal', 0, 6.4, 4, 0], ['palomar', 'Palomar', 'Dovecote', 'Pombal', 300, 4.6, 4.6, 0],
    ['huerto', 'Huerto', 'Vegetable garden', 'Horta', 400, 6.8, 5, 0], ['solar', 'Placas solares', 'Solar panels', 'Placas solares', 400, 7, 5.2, 0], ['terraza', 'Mesas y luces', 'Tables and lights', 'Mesas e luzes', 600, 7, 5.4, 0],
    ['jardin', 'Jardín con árboles', 'Garden with trees', 'Jardim com árvores', 700, 9, 6.8, 0], ['piscina', 'Piscina', 'Swimming pool', 'Piscina', 900, 10.4, 7, 90], ['baloncesto', 'Pista de baloncesto', 'Basketball court', 'Quadra de basquete', 900, 15, 9, 220],
    ['cine', 'Cine de verano', 'Open-air cinema', 'Cinema ao ar livre', 1400, 8.6, 7, 0], ['observatorio', 'Observatorio', 'Observatory', 'Observatório', 1800, 6, 6, 0], ['tren', 'Tren de juguete', 'Toy train', 'Trem de brinquedo', 2400, 12, 8, 150]
  ];
  const LIST = KINDS.map(([id, es, en, pt, price, w, d, least]) => ({ id, es, en, pt, price, w, d, least })), BY = Object.fromEntries(LIST.map((x) => [x.id, x]));

  // ================ the rules (no page) ================
  const info = (id) => BY[id] || null;
  const name = (id, lang) => { const x = BY[id]; if (!x) { return ''; } if (lang === 'pt') { return x.pt; } return lang === 'es' ? x.es : x.en; };
  function game() { try { return root.parent && root.parent.TzCity ? root.parent : root; } catch (e) { return root; } }   // inside «Ciudad» (an iframe) the game is the parent page
  const conf = () => { const C = game().TzCity; return (C && C.cfg && C.cfg('city.street.roofs', { on: true })) || {}; };
  function on() { const Q = game().GamekitQuality; return !!root.document && conf().on !== false && !(Q && Q.body && Q.body() === 'light'); }
  const price = (id) => { const x = BY[id], p = (conf().price || {})[id]; return x ? Math.max(0, Math.round(Number(p === undefined ? x.price : p) || 0)) : 0; };
  const of = (e, i) => { const id = e && e.r && e.r[i]; return id && BY[id] ? id : ''; };
  const paid = (e, i, id) => ((e && e.rb && e.rb[i]) || []).includes(id);
  const cost = (e, i, id) => (!id || of(e, i) === id || paid(e, i, id) ? 0 : price(id));
  function put(e, i, id) {
    if (id && cost(e, i, id)) e.rb = { ...e.rb, [i]: [...((e.rb || {})[i] || []), id] };
    e.r = { ...e.r }; if (id) e.r[i] = id; else delete e.r[i];
  }

  // ---------------- where it stands ----------------
  function inside(p, x, y) {
    let c = false;
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > y) !== (p[j][1] > y) && x < (p[j][0] - p[i][0]) * (y - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) c = !c;
    return c;
  }
  const area = (p) => Math.abs(p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0)) / 2;
  const TURN = 0.62;   // the view of the street and of the city
  // points of a roof, the middle first
  function points(p) {
    const xs = p.map((q) => q[0]), ys = p.map((q) => q[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), n = 7, l = [];
    let a = 0, cx = 0, cy = 0;
    p.forEach((q, i) => { const r = p[(i + 1) % p.length], c = q[0] * r[1] - r[0] * q[1]; a += c; cx += (q[0] + r[0]) * c; cy += (q[1] + r[1]) * c; });
    const m = Math.abs(a) > 1e-6 ? [cx / (3 * a), cy / (3 * a)] : [(x0 + x1) / 2, (y0 + y1) / 2];
    for (let i = 1; i < n; i++) for (let j = 1; j < n; j++) { const q = [x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * j / n]; if (inside(p, q[0], q[1])) l.push(q); }
    l.sort((u, v) => Math.hypot(u[0] - m[0], u[1] - m[1]) - Math.hypot(v[0] - m[0], v[1] - m[1]));
    return inside(p, m[0], m[1]) ? [m, ...l] : l;
  }
  // does the rectangle w x d, turned by a, lie on the roof p with a little room at the edge
  function lies(p, x, y, a, w, d) {
    const c = Math.cos(a), s = Math.sin(a), W = w / 2 + 0.5, D = d / 2 + 0.5;
    for (const [u, v] of [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]]) if (!inside(p, x + u * W * c - v * D * s, y + u * W * s + v * D * c)) return false;
    return !p.some((q) => { const dx = q[0] - x, dy = q[1] - y; return Math.abs(dx * c + dy * s) < W && Math.abs(dy * c - dx * s) < D; });
  }
  function place(polys, id) {
    const x = BY[id], p = x && [...polys].sort((a, b) => area(b) - area(a))[0];
    if (!p || p.length < 3 || area(p) < x.least) return null;
    let bl = 0, a0 = 0;
    p.forEach((q, i) => { const r = p[(i + 1) % p.length], l = Math.hypot(r[0] - q[0], r[1] - q[1]); if (l > bl) { bl = l; a0 = Math.atan2(r[1] - q[1], r[0] - q[0]); } });
    const at = points(p);
    // as large as the roof takes, but never so large that it stops being a thing on a roof
    for (let s = Math.min(1.6, Math.sqrt(area(p) * 0.62 / (x.w * x.d))); s >= 0.66; s -= 0.1) {
      for (const q of at) for (const t of [0, Math.PI / 2]) {
        if (!lies(p, q[0], q[1], a0 + t, x.w * s, x.d * s)) continue;
        let a = a0 + t;
        if (Math.cos(a + TURN) < 0) a += Math.PI;                 // its front looks at whoever looks at the street
        return { x: q[0], y: q[1], a, s, w: x.w, d: x.d, id };
      }
    }
    return null;
  }
  const seen = new WeakMap();                                     // shapes() of a block -> { 'house id': its place }
  const polysOf = (g, i) => g.l[i].slice(2).map((l) => { const p = []; for (let k = 0; k + 1 < l.length; k += 2) { p.push([l[k] / 10, l[k + 1] / 10]); } return p; });
  function fits(g, i, id) {
    if (!g || !g.l || !g.l[i] || !BY[id]) return null;
    if (!seen.has(g)) seen.set(g, {});
    const by = seen.get(g), k = i + ' ' + id;
    if (by[k] === undefined) by[k] = place(polysOf(g, i), id);
    return by[k];
  }
  // a free place of the roof, three metres wide where there is one: the neighbour's cat keeps it
  function corner(g, i, id) {
    const at = fits(g, i, id);
    if (!at) return null;
    const by = seen.get(g), k = i + ' c ' + id;
    if (by[k] !== undefined) return by[k];
    const p = polysOf(g, i).sort((a, b) => area(b) - area(a))[0], c = Math.cos(at.a), s = Math.sin(at.a);
    let best = null, most = -1e9;
    for (const q of [...points(p), ...p.map((v) => [v[0] + (at.x - v[0]) * 0.14, v[1] + (at.y - v[1]) * 0.14])]) {
      const dx = q[0] - at.x, dy = q[1] - at.y, out = Math.max(Math.abs(dx * c + dy * s) - at.w * at.s / 2, Math.abs(dy * c - dx * s) - at.d * at.s / 2);
      if (out > most && inside(p, q[0], q[1])) { most = out; best = q; }
    }
    return (by[k] = best);
  }
  // for the city map: metres of the city, only what is on
  function inCity(e, g) {
    if (!on() || !g) return [];
    return Object.keys(e.r || {}).filter((i) => i < e.n && of(e, i)).map((i) => { const q = fits(g, Number(i), of(e, i)); return q ? [g.o[0] + q.x, g.o[1] + q.y, q.a, q.s, q.id] : null; }).filter(Boolean);
  }

  // ================ the twelve, in metres: x along, y towards whoever looks, z up. The middle of the roof is 0, 0 ================
  // kinds of a face: 0 its own colour, 2 a light at night, 4 glass
  const GREEN = ['#4f9a4a', '#62ad55', '#3f8743', '#77ba5c'];
  function slab(s, id, col, edge) { const x = BY[id], w = x.w / 2, d = x.d / 2; s.box(-w, -d, w, d, -3.2, 0.12, edge || '#c9b48f', 0, 0, col); }   // its foot goes down through the tiles of a sloping roof
  function flat(s, x0, y0, x1, y1, z, col, kind) { s.quad([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], col, kind || 0); }
  // a straight stick between two points, square, r thick
  function beam(s, a, b, r, col, kind) {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || 1, u = d.map((v) => v / l), h = Math.abs(u[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1];
    let n = [u[1] * h[2] - u[2] * h[1], u[2] * h[0] - u[0] * h[2], u[0] * h[1] - u[1] * h[0]];
    const m = Math.hypot(...n) || 1;
    n = n.map((v) => v / m * r);
    const o = [u[1] * n[2] - u[2] * n[1], u[2] * n[0] - u[0] * n[2], u[0] * n[1] - u[1] * n[0]], P = (p, i, j) => [p[0] + n[0] * i + o[0] * j, p[1] + n[1] * i + o[1] * j, p[2] + n[2] * i + o[2] * j], R = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (let i = 0; i < 4; i++) { const p = R[i], q = R[(i + 1) % 4]; s.quad(P(a, ...p), P(a, ...q), P(b, ...q), P(b, ...p), col, kind || 0); }
  }
  function pot(s, x, y, r, i, bloom) {
    s.tube(x, y, 0.12, 0.12 + r * 1.1, r * 0.66, r * 0.92, ['#c8643e', '#d9794e', '#e9dcc6'][i % 3], 0, 8, '#6b4a34');
    s.ball(x, y, 0.12 + r * 1.9, r * 1.12, r * 1.05, GREEN[i % 4], 0, 1, 0.2, i + 3);
    if (bloom) for (const [a, b, c] of [[-0.5, 0.45, 2.3], [0.45, 0.6, 2.1], [0.05, 0.1, 2.85]]) s.ball(x + a * r, y + b * r, 0.12 + r * c, r * 0.34, r * 0.32, bloom, 0, 0, 0, 0);
  }
  function tree(s, x, y, k, i) {
    s.tube(x, y, 0.1, 1.5 * k, 0.17 * k, 0.12 * k, '#8a5f43', 0, 6);
    s.ball(x, y, 2.25 * k, 1.15 * k, 1.05 * k, GREEN[i % 4], 0, 1, 0.16, i + 2);
    s.ball(x + 0.5 * k, y + 0.35 * k, 1.9 * k, 0.72 * k, 0.66 * k, GREEN[(i + 1) % 4], 0, 1, 0.16, i + 7);
    s.ball(x - 0.35 * k, y - 0.2 * k, 2.9 * k, 0.66 * k, 0.6 * k, GREEN[(i + 3) % 4], 0, 1, 0.16, i + 5);
  }
  function sunshade(s, x, y, r, col) {
    s.tube(x, y, 0.1, 2.3, 0.05, 0.05, '#fff3e0', 0, 5);
    for (let i = 0; i < 8; i++) { const a = i * 0.7854, b = a + 0.7854; s.tri([x, y, 2.75], [x + Math.cos(a) * r, y + Math.sin(a) * r, 2.15], [x + Math.cos(b) * r, y + Math.sin(b) * r, 2.15], i % 2 ? '#fff8ea' : col, 0); }
  }
  function lounger(s, x, y, col) { s.box(x - 0.38, y - 0.5, x + 0.38, y + 1.05, 0.3, 0.44, col, 0, 0.02); s.quad([x - 0.38, y - 0.5, 0.42], [x + 0.38, y - 0.5, 0.42], [x + 0.38, y - 1.05, 0.95], [x - 0.38, y - 1.05, 0.95], col, 0); s.box(x - 0.3, y - 0.4, x + 0.3, y - 0.1, 0.1, 0.3, '#fff3e0', 0); s.box(x - 0.3, y + 0.6, x + 0.3, y + 0.8, 0.1, 0.3, '#fff3e0', 0); }
  const CLOTHES = [[-2.5, 1.6, 1.45, '#fffdf6'], [-0.75, 0.8, 0.95, '#e0563f'], [0.2, 0.75, 1.25, '#3f7fc4'], [1.1, 0.95, 0.8, '#f2c14a'], [2.15, 0.6, 1.0, '#7bbf8a']], CLOTHES2 = [[-2.4, 0.7, 1.0, '#f39ab0'], [-1.55, 1.7, 1.4, '#e9f2fb'], [0.35, 0.8, 1.2, '#7a6bc0'], [1.3, 1.4, 1.3, '#fff3d6']];
  // the shapes that move are told apart: move = true tells only them, false all the rest, undefined everything
  const THINGS = {
    macetas(s) {
      slab(s, 'macetas', '#e8d2ab');
      [[-2.3, -1.4, 0.5, '#ef5b4c'], [-1.2, -1.55, 0.4, ''], [0.05, -1.35, 0.62, '#ffd24a'], [1.35, -1.5, 0.42, '#ff8fb0'], [2.3, -1.2, 0.52, ''], [-2.35, 0.2, 0.4, '#ffd24a'], [2.35, 0.35, 0.44, '#ef5b4c'], [-1.9, 1.5, 0.52, '#ff8fb0'], [1.95, 1.5, 0.38, '']].forEach((p, i) => pot(s, p[0], p[1], p[2], i, p[3]));
      s.tube(0, 0.7, 0.12, 0.95, 0.5, 0.62, '#4f8fb8', 0, 10, '#6b4a34'); s.tube(0, 0.7, 0.9, 1.9, 0.1, 0.07, '#8a5f43', 0, 5); s.ball(0, 0.7, 2.45, 0.85, 0.8, '#4f9a4a', 0, 1, 0.16, 4);   // the lemon tree
      for (const [x, y, z] of [[-0.45, 1.15, 2.3], [0.4, 1.3, 2.65], [0.1, 1.45, 2.05], [0.7, 0.9, 2.25]]) s.ball(x, y, z, 0.15, 0.17, '#ffd93d', 0, 0, 0, 0);
    },
    ropa(s, move) {
      const lines = [[-0.95, CLOTHES2], [0.95, CLOTHES]];
      if (move !== true) {
        slab(s, 'ropa', '#ead9b8');
        for (const [y] of lines) { for (const x of [-2.95, 2.95]) { s.tube(x, y, 0.12, 2.35, 0.08, 0.07, '#7a5a40', 0, 6); beam(s, [x, y - 0.42, 2.2], [x, y + 0.42, 2.2], 0.05, '#7a5a40'); } beam(s, [-2.95, y, 2.24], [2.95, y, 2.24], 0.028, '#6b5a50'); }
        s.box(-0.5, 1.45, 0.5, 1.9, 0.12, 0.55, '#d3a067', 0, -0.06, '#fffdf6');
      }
      if (move === false) return;
      for (const [y, l] of lines) for (const [x, w, h, c] of l) s.quad([x, y, 2.22 - h], [x + w, y, 2.22 - h], [x + w, y, 2.22], [x, y, 2.22], c, 0);
    },
    palomar(s) {
      slab(s, 'palomar', '#e8d2ab');
      for (const [x, y] of [[-0.8, -0.8], [0.8, -0.8], [0.8, 0.8], [-0.8, 0.8]]) s.box(x - 0.09, y - 0.09, x + 0.09, y + 0.09, 0.12, 1.2, '#8a5f43', 0);
      s.box(-1.15, -1.15, 1.15, 1.15, 1.15, 1.3, '#a9764e', 0); s.box(-1, -1, 1, 1, 1.3, 2.95, '#fff9ec', 0);
      for (const [x, z] of [[-0.5, 1.75], [0.5, 1.75], [-0.5, 2.4], [0.5, 2.4]]) { flat3(s, x, 1.01, z, 0.22, '#5a4038'); flat4(s, 1.01, x, z, 0.22, '#5a4038'); }
      const e = 1.4, t = [0, 0, 4.1], q = [[-e, -e, 2.85], [e, -e, 2.85], [e, e, 2.85], [-e, e, 2.85]];
      for (let i = 0; i < 4; i++) s.tri(q[i], q[(i + 1) % 4], t, '#d2603f', 0);
      s.ball(0, 0, 4.15, 0.16, 0.18, '#f2c14a', 0, 0, 0, 0);
      for (const [x, y, z, d] of [[-1.55, 1.2, 0.36, 1], [1.5, 1.6, 0.36, -1], [1.0, 1.02, 1.55, 1]]) { s.ball(x, y, z, 0.27, 0.23, '#ffffff', 0, 0, 0, 0); s.ball(x + 0.24 * d, y, z + 0.22, 0.14, 0.13, '#ffffff', 0, 0, 0, 0); s.ball(x + 0.38 * d, y + 0.02, z + 0.2, 0.05, 0.04, '#f0953a', 0, 0, 0, 0); }
    },
    huerto(s) {
      slab(s, 'huerto', '#d8bd92');
      for (const [y, kind] of [[-1.6, 0], [0, 1], [1.6, 2]]) {
        s.box(-3, y - 0.58, 2.1, y + 0.58, 0.12, 0.62, '#a9764e', 0, 0, '#5f4231');
        for (let i = 0; i < 6; i++) {
          const x = -2.6 + i * 0.85;
          if (kind === 0) { beam(s, [x, y, 0.6], [x, y, 2.2], 0.04, '#cfa46f'); s.ball(x, y, 1.45, 0.34, 0.72, GREEN[i % 4], 0, 1, 0.2, i); s.ball(x + 0.18, y + 0.28, 1.25, 0.14, 0.14, '#e8443f', 0, 0, 0, 0); s.ball(x - 0.16, y + 0.28, 1.75, 0.13, 0.13, '#ef5b4c', 0, 0, 0, 0); }
          else if (kind === 1) s.ball(x, y, 0.76, 0.36, 0.26, ['#8fd05c', '#7cc24f'][i % 2], 0, 1, 0.22, i);
          else { s.ball(x, y, 0.8, 0.32, 0.3, GREEN[(i + 1) % 4], 0, 1, 0.22, i); if (i % 2) s.ball(x, y + 0.2, 0.78, 0.24, 0.22, '#f0953a', 0, 1, 0, 0); }
        }
      }
      s.tube(2.75, 1.3, 0.12, 0.72, 0.28, 0.24, '#3f8fc4', 0, 9, '#2f6f9c'); beam(s, [2.95, 1.45, 0.3], [3.25, 1.75, 0.85], 0.05, '#3f8fc4');
      s.tube(2.75, -1.5, 0.12, 1.35, 0.42, 0.42, '#7c96a8', 0, 10, '#4fb0dc');
    },
    solar(s) {
      slab(s, 'solar', '#dfd3bf');
      for (const y of [-1.45, 0.85]) {
        for (let i = 0; i < 3; i++) {
          const x = -3.05 + i * 2.05, f = y + 0.85, b = y - 0.6, P = (u, v, k) => [x + u * 1.95, f + (b - f) * v, 0.42 + 1.25 * v + (k || 0)];
          s.quad(P(0, 0), P(1, 0), P(1, 1), P(0, 1), '#eef3f8', 0);
          for (let m = 0; m < 3; m++) for (let n = 0; n < 2; n++) s.quad(P(0.05 + m * 0.31, 0.06 + n * 0.46, 0.02), P(0.33 + m * 0.31, 0.06 + n * 0.46, 0.02), P(0.33 + m * 0.31, 0.48 + n * 0.46, 0.02), P(0.05 + m * 0.31, 0.48 + n * 0.46, 0.02), (m + n) % 2 ? '#24508f' : '#2c5da3', 4);
          s.quad([x, b, 0.12], [x + 1.95, b, 0.12], [x + 1.95, b, 1.67], [x, b, 1.67], '#8f98ad', 0);
          beam(s, [x + 0.15, f - 0.1, 0.12], [x + 0.15, f - 0.1, 0.5], 0.05, '#8f98ad'); beam(s, [x + 1.8, f - 0.1, 0.12], [x + 1.8, f - 0.1, 0.5], 0.05, '#8f98ad');
        }
      }
      s.box(2.95, 1.9, 3.35, 2.4, 0.12, 0.95, '#f4f1ea', 0); s.ball(3.15, 2.42, 0.75, 0.07, 0.07, '#8dff7a', 2, 0, 0, 0);
    },
    terraza(s) {
      slab(s, 'terraza', '#cf9a68');
      for (let i = 0; i < 6; i++) flat(s, -3.4, -2.45 + i * 0.84, 3.4, -2.4 + i * 0.84, 0.13, '#b98253');
      for (const [x, y] of [[-1.85, -0.75], [1.5, -1.1], [0.1, 1.05]]) {
        s.tube(x, y, 0.12, 0.85, 0.07, 0.07, '#5a4a48', 0, 6); s.tube(x, y, 0.85, 0.94, 0.68, 0.68, '#fff8ea', 0, 14, '#fff8ea');
        for (const a of [0.5, 2.6, 4.7]) { const u = x + Math.cos(a) * 1.05, v = y + Math.sin(a) * 1.0; s.tube(u, v, 0.12, 0.56, 0.26, 0.26, '#2c9c8a', 0, 8, '#37b8a3'); }
        s.ball(x, y, 1.05, 0.1, 0.13, '#ffcf6a', 2, 0, 0, 0);
      }
      const C = [[-3.2, -2.4], [3.2, -2.4], [3.2, 2.4], [-3.2, 2.4]], top = 2.7;
      for (const [x, y] of C) s.tube(x, y, 0.12, top, 0.08, 0.07, '#6b4a34', 0, 6);
      for (const [a, b] of [[0, 1], [1, 2], [2, 3], [3, 0], [0, 2], [1, 3]]) {
        const p = C[a], q = C[b], n = 6, at = (t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, top - 0.05 - 0.55 * 4 * t * (1 - t)];
        for (let i = 0; i < n; i++) { beam(s, at(i / n), at((i + 1) / n), 0.018, '#4a3a3c'); if (i) { const m = at(i / n); s.ball(m[0], m[1], m[2] - 0.1, 0.13, 0.14, '#ffd98a', 2, 0, 0, 0); } }
      }
      pot(s, -2.8, 1.85, 0.36, 1, '#ff8fb0'); pot(s, 2.8, 1.8, 0.36, 2, '#ffd24a');
    },
    jardin(s) {
      slab(s, 'jardin', '#f1e4c8'); s.box(-4.25, -3.15, 4.25, 3.15, 0.1, 0.26, '#d8c39a', 0, 0, '#7cbf5a');
      for (const [x, y, r] of [[-1.2, 1.5, 1.4], [1.8, -1, 1.7], [2.6, 1.7, 1.1]]) s.tube(x, y, 0.27, 0.3, r, r, '#8ccb65', 0, 16, '#8ccb65');
      flat(s, -0.55, -0.3, 0.5, 3.1, 0.32, '#efe0bd'); flat(s, -4.2, -0.4, 0.5, 0.45, 0.32, '#efe0bd');
      tree(s, -2.6, -1.7, 1.25, 0); tree(s, 0.7, -2.0, 1.05, 2); tree(s, 3.1, -1.3, 1.35, 1); tree(s, 2.9, 1.9, 0.9, 3);
      s.box(-3.2, 0.75, -1.5, 1.2, 0.62, 0.74, '#c98a52', 0); s.quad([-3.2, 0.72, 0.8], [-1.5, 0.72, 0.8], [-1.5, 0.6, 1.35], [-3.2, 0.6, 1.35], '#c98a52', 0); for (const x of [-3.05, -1.75]) s.box(x, 0.8, x + 0.12, 1.15, 0.26, 0.62, '#4a4560', 0);
      for (let i = 0; i < 9; i++) s.ball(-3.7 + i * 0.36, 2.55 + (i % 2) * 0.25, 0.45, 0.2, 0.2, ['#ff8fb0', '#ffd24a', '#ffffff', '#ef5b4c'][i % 4], 0, 0, 0, 0);
      for (let i = 0; i < 5; i++) s.ball(1.0 + i * 0.42, 2.75, 0.42, 0.24, 0.22, GREEN[i % 4], 0, 0, 0.2, i);
    },
    piscina(s) {
      slab(s, 'piscina', '#f7ead0'); s.box(-4.75, -3.05, 1.95, 3.05, 0.1, 0.4, '#e9d6b0', 0, 0, '#fffaf0');
      flat(s, -4.2, -2.5, 1.4, 2.5, 0.41, '#1fa6dc', 2); flat(s, -3.95, -2.1, 1.4, 2.5, 0.42, '#37c3f0', 2);
      for (const [x, y, w] of [[-3.3, -1.3, 1.3], [-1.2, -0.3, 1.6], [-2.8, 0.9, 1.1], [-0.4, 1.6, 1.2], [-0.9, -1.7, 0.9]]) flat(s, x, y, x + w, y + 0.13, 0.43, '#a6ecff', 2);
      s.tube(-2.3, 0.2, 0.42, 0.66, 0.72, 0.6, '#ff7fa8', 0, 14); s.tube(-2.3, 0.2, 0.655, 0.665, 0.34, 0.34, '#37c3f0', 0, 12, '#37c3f0');   // a swimming ring
      s.ball(0.3, -1.1, 0.66, 0.3, 0.3, '#ffd24a', 0, 1, 0, 0); s.ball(0.3, -1.1, 0.72, 0.24, 0.27, '#ef5b4c', 0, 1, 0, 0);
      for (const x of [0.7, 1.1]) { beam(s, [x, 2.45, 0.35], [x, 2.5, 1.15], 0.045, '#ffffff'); beam(s, [x, 2.5, 1.15], [x, 2.95, 1.15], 0.045, '#ffffff'); beam(s, [x, 2.95, 1.15], [x, 2.95, 0.4], 0.045, '#ffffff'); }
      sunshade(s, 3.6, -1.95, 1.35, '#ef5b4c'); sunshade(s, 3.75, 1.15, 1.25, '#ffb938');
      lounger(s, 2.95, -1.1, '#ff8f6b'); lounger(s, 4.2, -0.75, '#ff8f6b'); lounger(s, 3.0, 2.0, '#2cb597'); lounger(s, 4.35, 2.15, '#2cb597');
      pot(s, -4.9, 2.95, 0.36, 0, ''); pot(s, -4.9, -2.95, 0.36, 2, '#ff8fb0');
    },
    baloncesto(s) {
      slab(s, 'baloncesto', '#d9774a'); flat(s, -7.1, -4.1, 7.1, 4.1, 0.13, '#e2875a');
      for (const k of [-1, 1]) flat(s, k > 0 ? 4.0 : -7.0, -1.5, k > 0 ? 7.0 : -4.0, 1.5, 0.14, '#3f7fb8');
      const W = '#fffaf0', w = 0.12, line = (a, b, c, d) => flat(s, Math.min(a, c) - w / 2, Math.min(b, d) - w / 2, Math.max(a, c) + w / 2, Math.max(b, d) + w / 2, 0.15, W), ring = (x, y, r, a0, a1, n) => { for (let i = 0; i < n; i++) { const a = a0 + (a1 - a0) * i / n, b = a0 + (a1 - a0) * (i + 1) / n, P = (t, q) => [x + Math.cos(t) * q, y + Math.sin(t) * q, 0.15]; s.quad(P(a, r - w), P(a, r), P(b, r), P(b, r - w), W, 0); } };
      line(-7, -4, 7, -4); line(-7, 4, 7, 4); line(-7, -4, -7, 4); line(7, -4, 7, 4); line(0, -4, 0, 4); ring(0, 0, 1.3, 0, 6.2832, 20);
      for (const k of [-1, 1]) { line(4 * k, -1.5, 7 * k, -1.5); line(4 * k, 1.5, 7 * k, 1.5); line(4 * k, -1.5, 4 * k, 1.5); ring(6.2 * k, 0, 3.4, k > 0 ? 1.5708 : -1.5708, k > 0 ? 4.7124 : 1.5708, 14); }
      for (const k of [-1, 1]) {
        s.tube(7.15 * k, 0, 0.12, 2.9, 0.12, 0.1, '#4a4560', 0, 6); beam(s, [7.15 * k, 0, 2.7], [6.6 * k, 0, 2.9], 0.07, '#4a4560');
        s.box(Math.min(6.5 * k, 6.62 * k), -0.95, Math.max(6.5 * k, 6.62 * k), 0.95, 2.5, 3.75, '#ffffff', 0);
        for (let i = 0; i < 10; i++) { const a = i * 0.6283, b = a + 0.6283, P = (t) => [6.05 * k + Math.cos(t) * 0.4, Math.sin(t) * 0.4, 2.75], q = (t) => [6.05 * k + Math.cos(t) * 0.24, Math.sin(t) * 0.24, 2.15]; beam(s, P(a), P(b), 0.05, '#ff5a2e'); beam(s, P(a), q(a + 0.3), 0.02, '#ffffff'); }
      }
      s.ball(1.9, 1.7, 0.45, 0.32, 0.32, '#f0852e', 0, 1, 0, 0);
      s.box(-2.2, -4.45, 2.2, -4.2, 0.4, 0.55, '#c98a52', 0); for (const x of [-2, 1.9]) s.box(x, -4.42, x + 0.12, -4.24, 0.12, 0.4, '#4a4560', 0);
    },
    cine(s, move) {
      if (move === true) return;
      slab(s, 'cine', '#7d6f92', '#b7a58c');
      for (const x of [-3.05, 2.9]) s.box(x, -3.2, x + 0.16, -3.05, 0.12, 4.75, '#4a4560', 0);
      s.box(-3.15, -3.12, 3.15, -2.98, 0.95, 4.8, '#38324a', 0); s.quad([-2.95, -2.96, 1.15], [2.95, -2.96, 1.15], [2.95, -2.96, 4.6], [-2.95, -2.96, 4.6], '#e6f2ff', 2);
      for (let r = 0; r < 3; r++) for (let i = 0; i < 6; i++) {
        const x = -2.75 + i * 1.02 + (r % 2 ? 0.2 : 0), y = -0.7 + r * 1.2, c = ['#e0563f', '#f2b13a', '#e0563f'][r];
        s.box(x - 0.36, y - 0.3, x + 0.36, y + 0.24, 0.42, 0.55, c, 0); s.quad([x - 0.36, y + 0.24, 0.5], [x + 0.36, y + 0.24, 0.5], [x + 0.36, y + 0.4, 1.15], [x - 0.36, y + 0.4, 1.15], c, 0); s.box(x - 0.3, y - 0.22, x - 0.22, y + 0.2, 0.12, 0.42, '#4a4560', 0); s.box(x + 0.22, y - 0.22, x + 0.3, y + 0.2, 0.12, 0.42, '#4a4560', 0);
      }
      s.box(-0.35, 2.75, 0.35, 3.25, 1.0, 1.4, '#4a4560', 0); s.tube(0, 3.0, 0.12, 1.0, 0.06, 0.06, '#4a4560', 0, 5); s.ball(0, 2.72, 1.2, 0.13, 0.13, '#dff0ff', 2, 0, 0, 0);
      s.box(3.0, 1.5, 3.9, 2.4, 0.4, 1.3, '#e0563f', 0, 0, '#fff8ea'); s.box(2.9, 1.4, 4.0, 2.5, 2.1, 2.3, '#fff8ea', 0); for (const [x, y] of [[3.0, 1.5], [3.85, 1.5], [3.0, 2.35], [3.85, 2.35]]) { s.box(x, y, x + 0.06, y + 0.06, 1.3, 2.1, '#fff8ea', 0); } s.ball(3.45, 1.95, 1.45, 0.34, 0.24, '#fff0b8', 2, 0, 0.2, 3);
    },
    observatorio(s, move, open) {
      slab(s, 'observatorio', '#e3d3b4');
      s.tube(0, 0, 0.12, 0.45, 2.55, 2.45, '#d9c6a0', 0, 18, '#efe0c6'); s.tube(0, 0, 0.45, 2.3, 2.05, 2.05, '#fffaf0', 0, 18); s.tube(0, 0, 2.3, 2.55, 2.22, 2.22, '#d9a441', 0, 18, '#d9a441');
      const R = 2.1, N = 5, up = (i) => i / N * 1.5708;
      for (let i = 0; i < N; i++) { const a = up(i), b = up(i + 1); s.tube(0, 0, 2.55 + Math.sin(a) * R * 0.95, 2.55 + Math.sin(b) * R * 0.95, Math.cos(a) * R, Math.max(0.02, Math.cos(b) * R), ['#6f8fc0', '#7898c8', '#83a2d0', '#8dabd8', '#97b4df'][i], 0, 18); }
      // the opening of the dome looks to the front; at night it is wide and there is light in it
      const w = open === false ? 0.16 : 0.42, at = (a, x) => [x, Math.cos(a) * (R + 0.05), 2.55 + Math.sin(a) * (R * 0.95 + 0.05)];
      for (let i = 1; i < 7; i++) { const a = i * 0.2, b = a + 0.2; s.quad(at(a, -w), at(a, w), at(b, w), at(b, -w), open === false ? '#3a4a70' : '#ffd98a', open === false ? 0 : 2); }
      if (open !== false) { beam(s, [0, 0.9, 3.4], [0, 3.0, 4.75], 0.24, '#c98f2e'); beam(s, [0, 2.8, 4.62], [0, 3.15, 4.85], 0.31, '#f2c14a'); }
      flat3(s, 0, 2.08, 1.15, 0.36, '#7a5140', 0.72); flat3(s, -1.15, 1.74, 1.55, 0.2, '#ffe08a', 0.24, 2); flat3(s, 1.15, 1.74, 1.55, 0.2, '#ffe08a', 0.24, 2);
      pot(s, -2.55, 2.5, 0.32, 1, '#ffd24a'); pot(s, 2.55, 2.5, 0.32, 0, '#ff8fb0');
    },
    tren(s, move) {
      if (move === true) return;
      slab(s, 'tren', '#7cbf5a', '#c9b48f');
      const n = 32, P = (i, k, z) => { const q = track(i / n), t = track(i / n + 0.004), l = Math.hypot(t[0] - q[0], t[1] - q[1]) || 1; return [q[0] - (t[1] - q[1]) / l * k, q[1] + (t[0] - q[0]) / l * k, z]; };
      for (let i = 0; i < n; i++) {
        s.quad(P(i, -0.55, 0.14), P(i + 1, -0.55, 0.14), P(i + 1, 0.55, 0.14), P(i, 0.55, 0.14), '#d8c6a4', 0);
        s.quad(P(i + 0.3, -0.45, 0.17), P(i + 0.55, -0.45, 0.17), P(i + 0.55, 0.45, 0.17), P(i + 0.3, 0.45, 0.17), '#8a5f43', 0);
        for (const k of [-0.28, 0.28]) s.quad(P(i, k - 0.05, 0.22), P(i + 1, k - 0.05, 0.22), P(i + 1, k + 0.05, 0.22), P(i, k + 0.05, 0.22), '#6a6478', 0);
      }
      s.box(-1.7, -0.75, 0.3, 0.65, 0.12, 1.35, '#fff3d6', 0); s.quad([-1.95, 0.9, 1.3], [0.55, 0.9, 1.3], [0.55, -0.05, 2.15], [-1.95, -0.05, 2.15], '#d2603f', 0); s.quad([-1.95, -0.05, 2.15], [0.55, -0.05, 2.15], [0.55, -1.0, 1.3], [-1.95, -1.0, 1.3], '#b9522f', 0);   // the station
      flat3(s, -0.7, 0.66, 0.55, 0.24, '#7a5140', 0.42); flat3(s, -1.35, 0.66, 0.75, 0.16, '#ffe08a', 0.17, 2); flat3(s, -0.05, 0.66, 0.75, 0.16, '#ffe08a', 0.17, 2);
      tree(s, 1.75, -0.6, 0.72, 0); tree(s, 2.7, 0.35, 0.6, 2); tree(s, -3.0, 0.1, 0.62, 1); s.ball(1.9, 0.85, 0.35, 0.5, 0.35, '#4f9a4a', 0, 1, 0.2, 2);
      tree(s, -5.4, -3.3, 0.6, 3); tree(s, 5.4, 3.2, 0.55, 1); tree(s, 5.35, -3.35, 0.7, 2);
      beam(s, [-3.9, 3.55, 0.12], [-3.9, 3.55, 1.5], 0.06, '#4a4560'); s.ball(-3.9, 3.58, 1.55, 0.17, 0.17, '#8dff7a', 2, 0, 0, 0);
      if (move === undefined) for (let i = 0; i < 3; i++) { const q = track(0.34 - i * 0.052), t = track(0.35 - i * 0.052); wagon(s, i, q[0], q[1], Math.atan2(t[1] - q[1], t[0] - q[0])); }
    }
  };
  // a window or a door on a wall that looks to the front (or to the right)
  function flat3(s, x, y, z, w, col, h, kind) { const v = h || w; s.quad([x - w, y, z - v], [x + w, y, z - v], [x + w, y, z + v], [x - w, y, z + v], col, kind || 0); }
  function flat4(s, x, y, z, w, col) { s.quad([x, y + w, z - w], [x, y - w, z - w], [x, y - w, z + w], [x, y + w, z + w], col, 0); }
  // the oval of the train, t = 0..1 of the way round
  function track(t) {
    const L = 5.2, r = 2.75, all = 2 * L + 2 * Math.PI * r, h = L / 2;
    let d = ((t % 1) + 1) % 1 * all;
    if (d < L) return [-h + d, r];
    d -= L;
    if (d < Math.PI * r) { const a = Math.PI / 2 - d / r; return [h + Math.cos(a) * r, Math.sin(a) * r]; }
    d -= Math.PI * r;
    if (d < L) return [h - d, -r];
    const a = -Math.PI / 2 - (d - L) / r;
    return [-h + Math.cos(a) * r, Math.sin(a) * r];
  }
  // the engine and its two wagons, about 0, 0 and turned by a
  function wagon(s, i, x, y, a) {
    const c = Math.cos(a), q = Math.sin(a), P = (u, v, z) => [x + u * c - v * q, y + u * q + v * c, z], col = ['#e8443f', '#f2b13a', '#3f8fc4'][i];
    const box = (u0, v0, u1, v1, z0, z1, k, top) => { const A = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]; for (let j = 0; j < 4; j++) { const m = A[j], n = A[(j + 1) % 4]; s.quad(P(m[0], m[1], z0), P(n[0], n[1], z0), P(n[0], n[1], z1), P(m[0], m[1], z1), k, 0); } s.quad(P(u0, v0, z1), P(u1, v0, z1), P(u1, v1, z1), P(u0, v1, z1), top || k, 0); };
    box(-0.78, -0.46, 0.78, 0.46, 0.3, 0.5, '#3a3546');
    if (i) { box(-0.74, -0.44, 0.74, 0.44, 0.5, 1.05, col, i === 1 ? '#5a4038' : '#fff3d6'); if (i === 1) { for (const u of [-0.4, 0.05, 0.42]) { const p = P(u, 0, 1.12); s.ball(p[0], p[1], p[2], 0.24, 0.2, '#4a3a3c', 0, 0, 0.2, 1); } } return; }
    box(-0.72, -0.44, -0.12, 0.44, 0.5, 1.5, col, '#3a3546'); box(-0.12, -0.32, 0.74, 0.32, 0.5, 1.05, col, '#ef6a58');
    const p = P(0.45, 0, 0); s.tube(p[0], p[1], 1.0, 1.55, 0.11, 0.17, '#3a3546', 0, 8, '#1f1b28');
    const f = P(0.8, 0, 0.8); s.ball(f[0], f[1], f[2], 0.13, 0.13, '#fff0b8', 2, 0, 0, 0);
  }
  // told to any builder of shapes: move (the part that goes, or all the rest), open (the observatory's dome)
  function mesh(id, s, move, open) { if (THINGS[id]) THINGS[id](s, move, open); }

  const RULES = { LIST, KINDS, info, name, price, of, paid, put, cost, place, fits, corner, inCity, inside, area, track, mesh, on };
  if (typeof module !== 'undefined' && module.exports) { module.exports = RULES; return; }

  // ================ the painter: the same shapes on a canvas ================
  const doc = root.document, TF = Math.cos(0.92), TS = Math.sin(0.92);
  const rgb = (h) => [1, 3, 5].map((i) => Number.parseInt(h.slice(i, i + 2), 16));
  const shades = new Map();
  // lit from above left, never to black: a shade goes towards a warm violet
  function shade(c, k) {
    const key = c + Math.round(k * 24);
    let v = shades.get(key);
    if (v) return v;
    const p = rgb(c), q = k < 1 ? [58, 32, 72] : [255, 255, 255], t = k < 1 ? (1 - k) * 0.95 : Math.min(0.6, k - 1);
    v = 'rgb(' + p.map((x, i) => Math.round(x + (q[i] - x) * t)).join(',') + ')';
    shades.set(key, v);
    return v;
  }
  // the builder that keeps the faces: { p: points, n: normal, c, k: kind } and balls { b: [x, y, z, rx, rz], c, k }
  function keeper() {
    const l = [], face = (p, c, k, n) => {
      let m = n;
      if (!m) { const a = p[0], b = p[1], d = p[2], u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [d[0] - a[0], d[1] - a[1], d[2] - a[2]]; m = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; const q = Math.hypot(...m) || 1; m = m.map((v) => v / q); }
      l.push({ p, n: m, both: !n, c, k: k || 0, o: l.length, m: p.reduce((s, q) => [s[0] + q[0] / p.length, s[1] + q[1] / p.length, s[2] + q[2] / p.length], [0, 0, 0]), top: Math.max(...p.map((q) => q[2])) });
    };
    const S = {
      l,
      tri: (a, b, c, col, k) => face([a, b, c], col, k), quad: (a, b, c, d, col, k) => face([a, b, c, d], col, k),
      box(x0, y0, x1, y1, z0, z1, col, k, e0, topCol) {
        const e = e0 || 0, z = Math.max(z0, -0.35), A = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], B = [[x0 + e, y0 + e], [x1 - e, y0 + e], [x1 - e, y1 - e], [x0 + e, y1 - e]], N = [[0, -1, 0], [1, 0, 0], [0, 1, 0], [-1, 0, 0]];
        for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; face([[...A[i], z], [...A[j], z], [...B[j], z1], [...B[i], z1]], col, k, N[i]); }
        face(B.map((q) => [...q, z1]), topCol || col, topCol ? 0 : k, [0, 0, 1]);
      },
      tube(x, y, z0, z1, r0, r1, col, k, n, lid) {
        const at = (i, r, z) => { const a = i / n * 6.2832; return [x + Math.cos(a) * r, y + Math.sin(a) * r, z]; }, tilt = r0 > r1 ? Math.min(0.95, (r0 - r1) / (z1 - z0 + 0.01) * 0.6) : 0;
        if (z1 - z0 > 0.02) for (let i = 0; i < n; i++) { const a = (i + 0.5) / n * 6.2832, c = Math.sqrt(1 - tilt * tilt); face([at(i, r0, z0), at(i + 1, r0, z0), at(i + 1, r1, z1), at(i, r1, z1)], col, k, [Math.cos(a) * c, Math.sin(a) * c, tilt]); }
        if (lid) { const p = []; for (let i = 0; i < n; i++) { p.push(at(i, r1, z1)); } face(p, lid, k, [0, 0, 1]); }
      },
      ball(x, y, z, rx, rz, c, k) { l.push({ b: [x, y, z, rx, rz], c, k: k || 0, o: l.length, m: [x, y, z], top: z + rz }); }
    };
    return S;
  }
  const kept = {};
  function faces(id, move, open) { const key = id + ' ' + move + ' ' + open; if (!kept[key]) { const s = keeper(); mesh(id, s, move, open); kept[key] = s.l; } return kept[key]; }
  /* l = faces; the middle of the thing at cx, cy px, u = px a metre, a = its turn as it is seen; o: { night: 0..1 its lights are on, only: 2 = just the
     lights (over a picture that is already dark) } */
  function draw(g, l, cx, cy, u, a, o) {
    const c = Math.cos(a), s = Math.sin(a), at = (p) => [cx + (p[0] * c - p[1] * s) * u, cy + (p[0] * s + p[1] * c) * u * TF - p[2] * u * TS], night = o.night || 0;
    const row = o.only ? l.filter((f) => f.k === 2) : l;
    // from far to near; what lies flat on the floor first, in the order in which it was laid
    const far = new Map(row.map((f) => [f, !f.b && (f.top < 0.3 || (f.top < 0.5 && Math.abs(f.n[2]) > 0.9)) ? f.o - 1e6 : ((f.m[0] * s + f.m[1] * c) * TS + f.m[2] * TF) * 100]));
    const seenFrom = (f) => { const n = f.n; return (n[0] * s + n[1] * c) * TS + n[2] * TF; };
    for (const f of [...row].sort((x, y) => far.get(x) - far.get(y))) {
      const lamp = f.k === 2, col = lamp && !night && !f.b ? shade(f.c, 0.94) : f.c;
      if (f.b) {
        const q = at(f.b), rx = f.b[3] * u, ry = (f.b[4] * 0.86 + f.b[3] * 0.14) * u;
        if (rx < 0.35) continue;
        if (lamp && night) { g.fillStyle = f.c; g.beginPath(); g.ellipse(q[0], q[1], rx * 1.15, ry * 1.15, 0, 0, 7); g.fill(); continue; }
        g.fillStyle = shade(col, 0.72); g.beginPath(); g.ellipse(q[0], q[1], rx, ry, 0, 0, 7); g.fill();
        if (rx < 1) continue;
        g.fillStyle = shade(col, 0.95); g.beginPath(); g.ellipse(q[0] - rx * 0.13, q[1] - ry * 0.16, rx * 0.8, ry * 0.78, 0, 0, 7); g.fill();
        if (rx < 2) continue;
        g.fillStyle = shade(col, 1.2); g.beginPath(); g.ellipse(q[0] - rx * 0.3, q[1] - ry * 0.38, rx * 0.42, ry * 0.36, 0, 0, 7); g.fill();
        continue;
      }
      const back = seenFrom(f) <= 0;
      if (back && !f.both) continue;
      const p = f.p.map(at);
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      for (const q of p) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
      if (x1 - x0 < 0.3 && y1 - y0 < 0.3) continue;
      const nx = (f.n[0] * c - f.n[1] * s) * (back ? -1 : 1), up = Math.abs(f.n[2]), k = up > 0.9 ? 1.02 : 0.8 - 0.14 * nx + 0.22 * up;
      g.fillStyle = lamp ? (night ? f.c : shade(f.c, Math.min(1, k + 0.1))) : shade(col, k);
      g.beginPath(); p.forEach((q, i) => { if (i) g.lineTo(q[0], q[1]); else g.moveTo(q[0], q[1]); }); g.closePath(); g.fill();
      if (u > 1.4) { g.strokeStyle = g.fillStyle; g.lineWidth = 0.5; g.stroke(); }   // no hairline between two faces
    }
  }
  // any other small solid told to s, painted as the twelve are (block-art.js): key = its name, kept for the next time
  const others = new Map(), stamps = new Map();
  root.addEventListener('gk:trim', () => stamps.clear());
  function solid(g, key, tell, cx, cy, u, a) {
    let l = others.get(key);
    if (!l) { const s = keeper(); tell(s); l = s.l; if (others.size > 60) { others.clear(); } others.set(key, l); }
    stamp(g, key, l, 3.4, cx, cy, u, a, {});
  }
  // a block has the same few things many times, and is painted many times: each is painted once at its size and turn. r = metres from its middle to its side
  function stamp(g, key, l, r, cx, cy, u, a, o) {
    const m = g.getTransform ? g.getTransform() : null, q = m && !m.b && !m.c ? m.a : 0;
    if (!q || u * q * r > 260) { draw(g, l, cx, cy, u, a, o); return; }
    const k = [key, Math.round(u * q * 8), Math.round(a * 60), o.night || 0].join('|');
    let c = stamps.get(k);
    if (!c) {
      const W = Math.ceil(u * q * r), H = Math.ceil(u * q * (r * 0.62 + Math.max(...l.map((f) => f.top)) * TS)), D = Math.ceil(u * q * (r * 0.62 + 0.8));
      c = doc.createElement('canvas'); c.width = W * 2; c.height = H + D; c.at = [W, H];
      const t = c.getContext('2d');
      if (!t) return;
      draw(t, l, W, H, u * q, a, o);
      if (stamps.size > 160) stamps.clear();
      stamps.set(k, c);
    }
    g.drawImage(c, cx - c.at[0] / q, cy - c.at[1] / q, c.width / q, c.height / q);
  }
  // where the thing of the house i stands in the view v: { cx, cy, u, a } px, or null
  function spot(v, i, id) {
    const q = v.g && fits(v.g, i, id), b = v.bs[i];
    if (!q || !b) return null;
    // the view keeps metres turned by TURN and flattened by TF: read back from the first point of the house
    const l = v.g.l[i][2], p = b.polys[0][0], c = Math.cos(TURN), s = Math.sin(TURN), dx = q.x - l[0] / 10, dy = q.y - l[1] / 10;
    return { cx: p[0] + (dx * c - dy * s) * v.s, cy: p[1] + (dx * s + dy * c) * TF * v.s - b.up, u: v.s * q.s, a: q.a + TURN, at: q };
  }
  let alive = null;                                               // { e, l: [houses] }: their moving part is drawn by the street page
  const live = (e, l) => { alive = e && l && l.length ? { c: e.c, b: e.b, l } : null; };
  const isDark = (h) => h !== undefined && (h >= 19 || h < 7), late = (h) => h === undefined || h >= 22 || h < 6;
  // no two pools of a street are the same one: another shape, other colours, the other way round. 0 = the one of the list (roofs.js THINGS)
  const poolOf = (e, i) => (i * 5 + (Number(e.b) || 0)) % 6;
  const POOLS = [null, ['#d6a06c', '#e8bd8a', '#2f9fc0', '#fff8ea', '#f2c14a', '#3f7fc4'], ['#eef0ea', '#ffffff', '#ffb938', '#ef5b4c', '#fff3e0', '#ff8f6b'], ['#e6c9a2', '#fff4dc', '#7bbf8a', '#f39ab0', '#2cb597', '#ffd98a'], ['#c98a6a', '#e9b48a', '#ef5b4c', '#3f7fc4', '#fffaf0', '#7a6bc0'], ['#dfe6e4', '#fffaf0', '#7a6bc0', '#ffb938', '#f39ab0', '#4f8fb8']], ways = [];
  function pool(n) {
    if (ways[n]) return ways[n];
    const k = keeper(), m = n % 2 ? -1 : 1, X = (p) => [p[0] * m, p[1], p[2]], [deck, rim, sun1, sun2, bed1, bed2] = POOLS[n];
    const s = { quad: (a, b, c, d, col, q) => k.quad(X(a), X(b), X(c), X(d), col, q), tri: (a, b, c, col, q) => k.tri(X(a), X(b), X(c), col, q), tube: (x, ...l) => k.tube(x * m, ...l), ball: (x, ...l) => k.ball(x * m, ...l), box: (x0, y0, x1, y1, ...l) => (m > 0 ? k.box(x0, y0, x1, y1, ...l) : k.box(-x1, y0, -x0, y1, ...l)) };
    slab(s, 'piscina', deck);
    const water = (r, z, c) => {
      if (n === 1 || n === 4) { for (const [x, y, q] of [[-2.6, -0.5, 2.1], [-0.5, 0.6, 1.8]]) s.tube(x, y, z - 0.02, z, q + r, q + r, c, 2, 22, c); }   // two rounds
      else if (n === 2) { s.tube(-1.6, 0, z - 0.02, z, 2.7 + r, 2.7 + r, c, 2, 26, c); }                                                                          // one round
      else if (n === 3) { flat(s, -4.4 - r, -2.4 - r, -2.0 + r, 2.4 + r, z, c, 2); flat(s, -4.4 - r, 0.2 - r, 1.2 + r, 2.4 + r, z, c, 2); }                       // an L
      else flat(s, -4.4 - r, -1.3 - r, 4.4 + r, 1.9 + r, z, c, 2);                                                                                                 // long and narrow
    };
    water(0.42, 0.16, rim); water(0, 0.18, '#1fa6dc'); water(-0.32, 0.2, '#37c3f0');
    for (const [x, y, w] of n === 5 ? [[-3.4, 0, 1.3], [-0.6, 0.9, 1.6], [2, -0.3, 1.2]] : n === 3 ? [[-3.9, -1.2, 1.2], [-3.5, 1.2, 1.5], [-0.9, 1.5, 1.2]] : [[-3.2, -0.5, 1.2], [-1.4, 0.8, 1.3], [-2.4, 0.3, 0.9]]) flat(s, x, y, x + w, y + 0.13, 0.22, '#a6ecff', 2);
    if (n === 5) { sunshade(s, -3.2, -2.5, 1.15, sun1); sunshade(s, 2.9, -2.5, 1.15, sun2); for (const x of [-1.7, -0.6, 0.6, 1.6]) lounger(s, x, -2.35, x < 0 ? bed1 : bed2); }
    else { sunshade(s, 3.7, n === 2 ? 1.6 : -1.9, 1.35, sun1); if (n !== 2) { sunshade(s, 3.6, 1.3, 1.15, sun2); } lounger(s, 2.7, -1.6, bed1); lounger(s, 3.0, 0.9, bed2); if (n !== 1) lounger(s, 4.2, 2.1, bed2); }
    if (n === 2 || n === 4) { pot(s, 4.4, -2.7, 0.55, 1, '#ff8fb0'); pot(s, 2.0, 2.8, 0.45, 2, '#ffd24a'); }
    pot(s, -4.8, 2.9, 0.4, n, n % 2 ? '#ffd24a' : ''); pot(s, -4.8, -2.9, 0.42, n + 1, '#ef5b4c');
    return (ways[n] = k.l);
  }
  // the roof of one house, painted with it so that the houses before it cover it
  function house(g, v, i, e, hour) {
    const id = on() ? of(e, i) : '', p = id ? spot(v, i, id) : null;
    if (!p) return;
    const goes = !!alive && alive.c === e.c && alive.b === e.b && alive.l.includes(i), open = id === 'observatorio' ? late(hour) : undefined;
    const way = id === 'piscina' ? poolOf(e, i) : 0;
    const still = goes && (id === 'tren' || id === 'ropa');
    stamp(g, [id, way, still, open].join(','), way ? pool(way) : faces(id, still ? false : undefined, open), Math.hypot(BY[id].w, BY[id].d) / 2 + 1.2, p.cx, p.cy, p.u * (id === 'piscina' ? 0.9 : 1), p.a, { night: isDark(hour) ? 1 : 0 });
  }
  /* over a picture that is already dark (street-shops.js): the water of a pool, the screen, the bulbs, and the light they give around */
  const GLOW = { piscina: ['70,215,255', 0.62], cine: ['190,215,255', 0.6], terraza: ['255,196,104', 0.62], observatorio: ['255,214,140', 0.4], tren: ['255,214,140', 0.22] };
  function lights(g, v, e, k, hour) {
    if (!on() || !e.r) return;
    for (let i = 0; i < v.bs.length; i++) {
      const id = of(e, i), p = id && GLOW[id] ? spot(v, i, id) : null;
      if (!p || hidden(v, i, p)) continue;
      g.save();
      g.globalAlpha = Math.min(1, k * 1.1);
      const way = id === 'piscina' ? poolOf(e, i) : 0;
      draw(g, way ? pool(way) : faces(id, undefined, id === 'observatorio' ? late(hour) : undefined), p.cx, p.cy, p.u * (id === 'piscina' ? 0.9 : 1), p.a, { night: 1, only: 2 });
      g.globalAlpha = 1; g.globalCompositeOperation = 'lighter';
      const r = p.at.w * p.u * 0.8, y = p.cy - (id === 'cine' ? 1.6 : 0.2) * p.u, c = g.createRadialGradient(0, 0, 0, 0, 0, r), [col, a] = GLOW[id];
      c.addColorStop(0, 'rgba(' + col + ',' + (a * k * 0.55).toFixed(3) + ')'); c.addColorStop(0.45, 'rgba(' + col + ',' + (a * k * 0.24).toFixed(3) + ')'); c.addColorStop(1, 'rgba(' + col + ',0)');
      g.translate(p.cx, y); g.scale(1, TF * 1.15); g.fillStyle = c; g.fillRect(-r, -r, 2 * r, 2 * r);
      g.restore();
    }
  }
  // a higher house in front covers the middle of that roof
  function hidden(v, i, p) {
    for (let j = i + 1; j < v.bs.length; j++) { const b = v.bs[j]; for (const q of b.polys) for (let u = 0; u <= b.up; u += Math.max(1, b.up / 8)) if (inside(q, p.cx, p.cy + u)) return true; }
    return false;
  }
  // the free place of that roof in the view, px: a flag, a cat -> [x, y] or null: nothing chosen there
  function free(v, i, e) {
    const id = on() ? of(e, i) : '', q = id && v.g ? corner(v.g, i, id) : null, p = q ? spot(v, i, id) : null;
    if (!p) return null;
    const dx = q[0] - p.at.x, dy = q[1] - p.at.y, c = Math.cos(TURN), s = Math.sin(TURN);
    return [p.cx + (dx * c - dy * s) * v.s, p.cy + (dx * s + dy * c) * TF * v.s];
  }
  // a small picture of one, on its own piece of roof
  // dusk = [colour, how much]: in the light of that hour (poster-art.js), and by night with its lamps on
  function thumb(id, w, h, turn, dusk) {
    const c = doc.createElement('canvas'), r = Math.min(3, root.devicePixelRatio || 1), g = c.getContext('2d'), x = BY[id];
    c.width = Math.round(w * r); c.height = Math.round(h * r); c.style.width = w + 'px'; c.style.height = h + 'px';
    if (!g) return c;
    g.scale(r, r);
    if (!x) { const s = keeper(); s.box(-3.6, -2.6, 3.6, 2.6, -0.35, 0.12, '#c9b48f', 0, 0, '#ead9b8'); draw(g, s.l, w / 2, h * 0.6, w * 0.95 / 8.8, 0.5, {}); return c; }   // the plain roof
    const a = turn === undefined ? 0.5 : turn, wide = Math.abs(Math.cos(a)) * x.w + Math.abs(Math.sin(a)) * x.d, deep = (Math.abs(Math.sin(a)) * x.w + Math.abs(Math.cos(a)) * x.d) * TF, high = { cine: 4.8, observatorio: 5, palomar: 4.2, baloncesto: 3.4, piscina: 2.6 }[id] || 3;
    const u = Math.min(w * 0.95 / wide, h * 0.95 / (deep + high * TS * 0.62));
    const l = faces(id, undefined, id === 'observatorio' ? true : undefined), y = h - 3 - deep * u / 2 - 0.3 * u;
    draw(g, l, w / 2, y, u, a, { night: id === 'cine' ? 1 : 0 });
    if (dusk) {
      g.save(); g.globalCompositeOperation = 'source-atop'; g.globalAlpha = dusk[1]; g.fillStyle = dusk[0]; g.fillRect(0, 0, w, h); g.restore();
      if (dusk[2]) draw(g, l, w / 2, y, u, a, { night: 1, only: 2 });
    }
    return c;
  }
  // one face list on a canvas of its own, for what moves: { c, x, y } its place in the view's px
  function sprite(l, p, box, k, night) {
    const c = doc.createElement('canvas'), g = c.getContext('2d'), w = box * 2 * p.u, h = box * 2 * p.u;
    c.width = Math.ceil(w * k); c.height = Math.ceil(h * k);
    if (g) { g.scale(k, k); draw(g, l, w / 2, h * 0.68, p.u, p.a, { night }); }
    return { c, w, h, dx: -w / 2, dy: -h * 0.68 };
  }
  /* one thing for the painted map (mundo/scape.js): a = its turn as it is seen, u = px a metre, dark 0..1 -> { c, w, h, dx, dy } for that u, kept for
     the next house that has it; null: too small to be seen */
  const patches = new Map();
  function patch(id, a, u, dark) {
    const x = BY[id];
    if (!x || x.w * u < 8) return null;
    const big = 2 ** Math.min(4, Math.ceil(Math.log2(u * 1.2))), t = Math.round(a / 0.2618), d = Math.round((dark || 0) * 3), key = [id, t, big, d].join(',');
    let q = patches.get(key);
    if (!q) {
      if (patches.size > 60) patches.clear();
      const l = faces(id, undefined, id === 'observatorio' ? d > 1 : undefined), p = { u: big, a: t * 0.2618 }, box = x.w * 0.62 + 1.5;
      q = sprite(l, p, box, 1, 0);
      const g = d ? q.c.getContext('2d') : null;
      if (g) {
        g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-atop'; g.fillStyle = 'rgba(18,22,74,' + (d * 0.14).toFixed(2) + ')'; g.fillRect(0, 0, q.c.width, q.c.height);
        g.globalCompositeOperation = 'source-over'; draw(g, l, q.w / 2, q.h * 0.68, big, p.a, { night: 1, only: 2 });
      }
      patches.set(key, q);
    }
    const k = u / big;
    return { c: q.c, w: q.w * k, h: q.h * k, dx: q.dx * k, dy: q.dy * k };
  }
  /* what moves on the roofs of a block at that hour, the dearest first: [{ i, id, ms, parts: [{ c, w, h, frames: [{ x, y, o? }], ... }] }], px of the view;
     the page makes them go with transforms only (street-roofs.js) */
  const GOES = ['tren', 'cine', 'palomar', 'ropa'];
  function movers(v, e, hour, k) {
    if (!on() || !e || !e.r) return [];
    const out = [], night = isDark(hour) ? 1 : 0;
    for (const id of GOES) for (let i = 0; i < v.bs.length; i++) {
      const p = of(e, i) === id ? spot(v, i, id) : null;
      if (!p || hidden(v, i, p)) continue;
      const c = Math.cos(p.a), s = Math.sin(p.a), at = (x, y, z) => [p.cx + (x * c - y * s) * p.u, p.cy + (x * s + y * c) * p.u * TF - z * p.u * TS];
      if (id === 'tren') {
        const N = 32, parts = [0, 1, 2].map((n) => {
          const by = 8, pics = [];
          for (let q = 0; q < by; q++) { const f = keeper(); wagon(f, n, 0, 0, q / by * 6.2832); pics.push(sprite(f.l, p, 1.5, k, night)); }   // as it is seen in eight directions
          const frames = [];
          for (let m = 0; m <= N; m++) { const t = m / N - n * 0.052, a = track(t), b = track(t + 0.01), w = at(a[0], a[1], 0); frames.push({ x: w[0], y: w[1], q: Math.round((Math.atan2(b[1] - a[1], b[0] - a[0]) / 6.2832 + 1) * by) % by }); }
          return { pics, frames };
        });
        out.push({ i, id, ms: 20000, parts });
      } else if (id === 'cine' && night) {
        const q = [at(-2.95, -2.96, 1.15), at(2.95, -2.96, 1.15), at(2.95, -2.96, 4.6), at(-2.95, -2.96, 4.6)];
        out.push({ i, id, ms: 7000, screen: q });
      } else if (id === 'palomar' && ((hour >= 7 && hour < 10) || (hour >= 17 && hour < 21))) {
        const parts = [0, 1, 2].map((n) => { const frames = []; for (let m = 0; m <= 24; m++) { const a = (m / 24 + n * 0.11) * 6.2832, w = at(Math.cos(a) * (4.6 + n * 0.5), Math.sin(a) * (3.6 + n * 0.4), 6 + n * 0.5 + Math.sin(a * 2) * 0.5); frames.push({ x: w[0], y: w[1] }); } return { bird: Math.max(5, p.u * 1.1), frames }; });
        out.push({ i, id, ms: 9000, parts });
      } else if (id === 'ropa') out.push({ i, id, ms: 3400, cloth: sprite(faces('ropa', true), p, 4.4, k, 0), x: p.cx, y: p.cy, top: 2.22 * p.u * TS });
    }
    return out;
  }
  root.TzRoofs = { rules: RULES, LIST, info, name, on, price, of, paid, put, cost, place, fits, corner, inCity, mesh, solid, house, lights, live, free, movers, patch, wagon, thumb, spot, conf };
})(typeof window !== 'undefined' ? window : globalThis);
