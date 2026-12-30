// Pinta la calle: the street. Six levels are one street of one city: six rows of houses up a hill, a house for each paint of the level.
//   PaintStreet.of(k)                     what street k (0 = the first) is: { k, city, rows: [{ n, houses: [{ paint, face, cols, floors, roof, x, w, h }], side }] }
//   PaintStreet.open(k, opt)              the same street ready to be painted: { ready, draw(g, view), house(r, i), ... } (below)
// The fronts are the game's own (art/facade), their walls take the colour of the jar through walls/<id>.webp (tools/lab/paint-walls.py)
(function (root) {
  'use strict';
  const V = root.PaintLevels, doc = root.document, TAU = Math.PI * 2;
  const W = 360, U = 27, FLOOR = 1.5, LOW = 0.75, ROWS = 6, PAVE = 9, TALL = 196, PAD = 34;   // in the street's own units: a street is 360 wide, a window's column 27; PAD = the trees that stick out at the sides
  const INK = 'rgba(66,38,26,.85)';
  // the 12 paints (an id is its place, from 1), far apart in lightness as well as in hue
  const PAINT = ['', '#2e6be4', '#ffcf2b', '#e23c36', '#2f9b46', '#8a49d2', '#ff8a1c', '#ff97c8', '#66cbff', '#87502f', '#35d0b4', '#b4e03a', '#f8f1e0'];

  // city: its name, its fronts (its own first), its roofs, the sky, what grows there, and what stands on top of the hill (a big emblem, or a prop)
  const CITY = [
    ['cartagena', ['Cartagena', 'Cartagena', 'Cartagena'], ['cartagena', 'contraventanas', 'macetas'], 'tile flat', 0, 'palm bush', 'castle'],
    ['habana', ['La Habana', 'Havana', 'Havana'], ['habana', 'deco', 'valencia'], 'flat flat tile', 1, 'palm bush', '@lahabana'],
    ['lisboa', ['Lisboa', 'Lisbon', 'Lisboa'], ['lisboa', 'contraventanas', 'porto'], 'tile dormer', 2, 'orange flowers', '@lisboa'],
    ['guanajuato', ['Guanajuato', 'Guanajuato', 'Guanajuato'], ['guanajuato', 'puebla', 'cartagena'], 'flat tile', 3, 'cypress bush', 'church'],
    ['laboca', ['Buenos Aires', 'Buenos Aires', 'Buenos Aires'], ['laboca', 'ladrillo', 'toldos'], 'flat gable', 0, 'oak bush', '@buenosaires'],
    ['sevilla', ['Sevilla', 'Seville', 'Sevilha'], ['sevilla', 'macetas', 'madrid'], 'tile flat', 3, 'orange flowers', '@sevilla'],
    ['amsterdam', ['Ámsterdam', 'Amsterdam', 'Amsterdã'], ['amsterdam', 'ladrillo', 'amsterdam'], 'step gable step', 2, 'tree flowers', 'windmill'],
    ['puebla', ['Puebla', 'Puebla', 'Puebla'], ['puebla', 'guanajuato', 'macetas'], 'flat tile', 1, 'cypress flowers', '@puebla'],
    ['porto', ['Oporto', 'Porto', 'Porto'], ['porto', 'lisboa', 'contraventanas'], 'tile dormer', 0, 'olive bush', '@porto'],
    ['salvador', ['Salvador', 'Salvador', 'Salvador'], ['salvador', 'habana', 'cartagena'], 'tile gable', 1, 'palm flowers', '@salvador'],
    ['venecia', ['Venecia', 'Venice', 'Veneza'], ['venecia', 'contraventanas', 'venecia'], 'tile flat', 3, 'cypress bush', 'sail'],
    ['valencia', ['Valencia', 'Valencia', 'Valência'], ['valencia', 'barcelona', 'macetas'], 'flat tile', 0, 'orange bush', '@valencia'],
    ['coruna', ['A Coruña', 'A Coruña', 'A Corunha'], ['coruna', 'bilbao', 'coruna'], 'dormer tile', 2, 'tree bush', '@acoruna'],
    ['barcelona', ['Barcelona', 'Barcelona', 'Barcelona'], ['barcelona', 'valencia', 'madrid'], 'flat dormer', 1, 'oak flowers', '@barcelona'],
    ['paris', ['París', 'Paris', 'Paris'], ['paris', 'toldos', 'barcelona'], 'mansard', 3, 'tree flowers', 'temple'],
    ['madrid', ['Madrid', 'Madrid', 'Madri'], ['madrid', 'ladrillo', 'sevilla'], 'tile dormer', 0, 'oak bush', '@madrid'],
    ['bilbao', ['Bilbao', 'Bilbao', 'Bilbao'], ['bilbao', 'entramado', 'coruna'], 'dormer tile', 2, 'tree bush', '@bilbao']
  ];
  const SKY = [['#3f9fe4', '#9fdcf6', '#fdf3d2'], ['#28a5b8', '#93dfd9', '#fff0c4'], ['#5b8fe6', '#b9d3f6', '#ffe6d6'], ['#4d8fd6', '#f6c9a0', '#ffe9b0']];
  const HILL = [['#a8d977', '#4f9a4a'], ['#9fd68c', '#3f9468'], ['#a9d58a', '#4c8f5a'], ['#c3d06e', '#6f9444']];
  // props.webp, six to a row, 128 px each, standing on the lower edge
  const PROP = ['tree', 'orange', 'oak', 'cypress', 'palm', 'olive', 'bush', 'flowers', 'lamp', 'stall', 'fountain', 'pot', 'windmill', 'castle', 'church', 'temple', 'sail', 'roofs'];

  // ---------------- what a street is: from its number only ----------------
  const COLS = [[], [3], [3, 3], [3, 3, 3], [3, 3, 2, 3], [3, 2, 3, 2, 3]];
  function widths(c, d) {
    const l = c < 6 ? [...COLS[c]] : Array.from({ length: c }, (_, i) => (i < 13 - c ? 2 : 1));
    for (let i = l.length - 1; i > 0; i--) { const j = d(i + 1), t = l[i]; l[i] = l[j]; l[j] = t; }
    return l;
  }
  function row(k, r, city, d) {
    const n = k * ROWS + r + 1, paints = V.level(n).colours, cols = widths(paints.length, d), roofs = city[3].split(' '), all = cols.reduce((a, b) => a + b, 0);
    let x = (W - all * U) / 2, last = '', high = 0;
    const houses = paints.map((paint, i) => {
      let face = city[2][d(4) < 2 ? 0 : 1 + d(2)];
      if (face === last) { face = city[2].find((f) => f !== last) || face; }
      last = face;
      let floors = (r < 2 ? 1 : 2) + d(2);
      if (cols[i] === 1 && floors < 3) { floors++; }
      if (floors === high && d(3)) { floors = floors > 1 && d(2) ? floors - 1 : Math.min(3, floors + 1); }   // no long level line of roofs
      high = floors;
      const h = { paint, face, cols: cols[i], floors, up: d(2), roof: roofs[d(roofs.length)], tone: d(3), bits: d(8), x, w: cols[i] * U, h: (floors * FLOOR + LOW) * U };
      x += h.w;
      return h;
    });
    return { n, r, houses, left: (W - all * U) / 2, seed: d(1e6) };
  }
  function of(k) {
    const city = CITY[k % CITY.length], d = V.dice(Math.imul(k + 3, 0x5bd1e995));
    return { k, id: city[0], names: city[1], city, rows: Array.from({ length: ROWS }, (_, r) => row(k, r, city, d)) };
  }

  // ---------------- pictures ----------------
  const kept = new Map();
  function picture(src) {   // -> { im, ok, then(f) }: f as soon as it is there; one that never comes is one less picture
    let p = kept.get(src);
    if (p) { return p; }
    const im = new root.Image(), wait = [];
    p = { im, ok: false, over: false, when(f) { if (p.over) { f(); } else { wait.push(f); } } };
    const end = () => { p.ok = im.width > 0; p.over = true; wait.splice(0).forEach((f) => f()); };
    im.onload = end; im.onerror = end;
    im.src = src;
    kept.set(src, p);
    return p;
  }
  const FACE = '../../art/facade/', EMBLEM = '../../mundo/art/emblem/big/';
  const props = () => picture('props.webp');
  function needs(s) {
    const l = new Set();
    for (const f of new Set(s.rows.flatMap((r) => r.houses.map((h) => h.face)))) { l.add(FACE + f + '.webp'); l.add(FACE + f + '-g.webp'); l.add('walls/' + f + '.webp'); }
    if (s.city[6][0] === '@') { l.add(EMBLEM + s.city[6].slice(1) + '.webp'); }
    return [...l];
  }
  function canvas(w, h) { const c = doc.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }
  function shade(hex, k) {
    const n = Number.parseInt(hex.slice(1), 16), to = k < 0 ? 0 : 255, p = Math.abs(k);
    return 'rgb(' + [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(v + (to - v) * p)).join(',') + ')';
  }
  function fall(g, x0, y0, x1, y1, l) { const v = g.createLinearGradient(x0, y0, x1, y1); l.forEach((c, i) => v.addColorStop(i / (l.length - 1), c)); return v; }

  // ---------------- one house ----------------
  // the columns of a front that a narrower house shows (its door is in the middle one)
  const FROM = { 1: 1, 2: 1, 3: 0 }, THIRD = 512 / 3;
  function front(g, h, f, low) {   // the fronts, floor by floor, as they are painted
    const a = FROM[h.cols] * THIRD, w = h.cols * THIRD, fh = FLOOR * U;
    for (let i = 0; i < h.floors; i++) { const y = -h.h + i * fh; g.drawImage(f, a, ((i + h.up) % 2) * 256 + 1, w, 254, h.x, y, h.w, fh + 0.3); }
    g.drawImage(low, a, 0, w, 128, h.x, -LOW * U, h.w, LOW * U);
  }
  function wall(g, h, m) {   // where its wall is (320x400: two floors of 160, then 80)
    const t = 320 / 3, a = FROM[h.cols] * t, w = h.cols * t, fh = FLOOR * U;
    for (let i = 0; i < h.floors; i++) { g.drawImage(m, a, ((i + h.up) % 2) * 160 + 0.6, w, 158.8, h.x, -h.h + i * fh, h.w, fh + 0.3); }
    g.drawImage(m, a, 320, w, 80, h.x, -LOW * U, h.w, LOW * U);
  }
  const TILE = [['#e2703f', '#a8431f'], ['#d85f3c', '#96381f'], ['#e98a4c', '#b1542a']], SLATE = [['#6f86a3', '#42546e'], ['#7a7f96', '#4a4e66'], ['#64909a', '#365c68']];
  function tiles(g, x, y, w, h, inset, two) {   // a roof seen from the street: rows of round tiles, a ridge
    const path = () => { g.beginPath(); g.moveTo(x - 1.6, y); g.lineTo(x + inset, y - h); g.lineTo(x + w - inset, y - h); g.lineTo(x + w + 1.6, y); g.closePath(); };
    path(); g.fillStyle = fall(g, 0, y - h, 0, y, two); g.fill();
    g.save(); path(); g.clip();
    const n = Math.round(w / 4.4), rows = Math.max(2, Math.round(h / 4.6));
    for (let r = 0; r < rows; r++) {
      const ya = y - h + (h * r) / rows, yb = ya + h / rows;
      g.strokeStyle = 'rgba(90,25,10,.38)'; g.lineWidth = 0.7; g.beginPath();
      for (let i = -1; i <= n; i++) { const cx = x + ((i + (r % 2) * 0.5 + 0.5) * w) / n, q = w / n / 2; g.moveTo(cx - q, yb - 1.4); g.quadraticCurveTo(cx, yb + 1.3, cx + q, yb - 1.4); }
      g.stroke();
      g.fillStyle = 'rgba(255,225,180,.2)'; g.fillRect(x - 2, ya, w + 4, 0.9);
    }
    g.fillStyle = fall(g, x, 0, x + w, 0, ['rgba(255,240,200,.18)', 'rgba(255,240,200,0)', 'rgba(60,10,20,.2)']); g.fillRect(x - 2, y - h, w + 4, h);
    g.restore();
    path(); g.strokeStyle = INK; g.lineWidth = 1; g.lineJoin = 'round'; g.stroke();
    g.fillStyle = two[0]; g.strokeStyle = INK; g.lineWidth = 0.8; g.beginPath(); g.rect(x + inset - 1.2, y - h - 1.6, w - inset * 2 + 2.4, 2.4); g.fill(); g.stroke();
  }
  function cornice(g, x, y, w) { g.fillStyle = fall(g, 0, y - 3.4, 0, y + 0.4, ['#fffaf0', '#d9cbb2']); g.strokeStyle = INK; g.lineWidth = 0.8; g.beginPath(); g.rect(x - 1, y - 3.2, w + 2, 3.6); g.fill(); g.stroke(); }
  function chimney(g, x, y, h) { g.fillStyle = fall(g, x, 0, x + 6, 0, ['#f0d9bd', '#b98f6d']); g.strokeStyle = INK; g.lineWidth = 0.8; g.beginPath(); g.rect(x, y - h, 6, h); g.fill(); g.stroke(); g.fillStyle = '#c65f3a'; g.beginPath(); g.rect(x - 1, y - h - 2.2, 8, 2.6); g.fill(); g.stroke(); }
  function pane(g, x, y, r) { g.fillStyle = '#fff8ea'; g.strokeStyle = INK; g.lineWidth = 0.8; g.beginPath(); g.arc(x, y, r + 1.5, 0, TAU); g.fill(); g.stroke(); g.fillStyle = fall(g, x - r, y - r, x + r, y + r, ['#8fd0f2', '#4f9fd0']); g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); g.strokeStyle = '#fff8ea'; g.lineWidth = 0.9; g.beginPath(); g.moveTo(x - r, y); g.lineTo(x + r, y); g.moveTo(x, y - r); g.lineTo(x, y + r); g.stroke(); }
  // the wall goes on above the last floor (a gable): it takes the paint too
  function crest(g, h, y, colour, step) {
    const c = h.x + h.w / 2, t = Math.min(h.w * 0.62, 25), q = [];
    if (step) { const n = 4, dx = (h.w / 2 - 3.4) / n, dy = t / n; q.push([h.x + 0.4, y]); for (let i = 0; i < n; i++) { q.push([h.x + 0.4 + i * dx, y - (i + 1) * dy], [h.x + 0.4 + (i + 1) * dx, y - (i + 1) * dy]); } for (let i = n - 1; i >= 0; i--) { q.push([h.x + h.w - 0.4 - (i + 1) * dx, y - (i + 1) * dy], [h.x + h.w - 0.4 - i * dx, y - (i + 1) * dy]); } q.push([h.x + h.w - 0.4, y]); }
    else { q.push([h.x + 0.4, y], [c, y - t], [h.x + h.w - 0.4, y]); }
    g.beginPath(); q.forEach((p) => g.lineTo(p[0], p[1])); g.closePath();
    g.fillStyle = fall(g, 0, y - t, 0, y, [shade(colour, 0.12), colour]); g.fill(); g.lineJoin = 'round';
    if (step) { g.strokeStyle = INK; g.lineWidth = 2.6; g.stroke(); g.strokeStyle = '#fff6e6'; g.lineWidth = 1.3; g.stroke(); }
    else { g.strokeStyle = INK; g.lineWidth = 4; g.beginPath(); g.moveTo(h.x - 1.4, y + 0.4); g.lineTo(c, y - t - 0.8); g.lineTo(h.x + h.w + 1.4, y + 0.4); g.stroke(); g.strokeStyle = TILE[h.tone][0]; g.lineWidth = 2.5; g.stroke(); }
    pane(g, c, y - t * 0.36, Math.min(4.4, t * 0.19));
    return t;
  }
  function flat(g, h) {   // a terrace with its balusters
    const y = -h.h, { w, x } = h, n = Math.max(3, Math.round(w / 5.4)), q = w / n;
    if (h.bits & 1) { chimney(g, x + w * 0.7, y - 2, 11); }
    g.fillStyle = '#f4ead7'; g.strokeStyle = INK; g.lineWidth = 0.8;
    for (let i = 0; i < n; i++) { g.beginPath(); g.rect(x + i * q + q * 0.28, y - 8, q * 0.44, 5.4); g.fill(); g.stroke(); }
    g.beginPath(); g.rect(x - 0.6, y - 10, w + 1.2, 2.8); g.fill(); g.stroke();
  }
  function gable(g, h, colour) { if (h.bits & 1) { chimney(g, h.x + h.w * 0.72, -h.h - 4, 15); } crest(g, h, -h.h, colour, h.roof === 'step'); }
  function mansard(g, h) {
    const y = -h.h, { w, x } = h, t = 17;
    if (h.bits & 1) { chimney(g, x + w - 9, y - 12, 13); }
    g.beginPath(); g.moveTo(x - 0.6, y); g.quadraticCurveTo(x + 2.4, y - t * 0.6, x + 3.4, y - t); g.lineTo(x + w - 3.4, y - t); g.quadraticCurveTo(x + w - 2.4, y - t * 0.6, x + w + 0.6, y); g.closePath();
    g.fillStyle = fall(g, 0, y - t, 0, y, SLATE[h.tone]); g.fill(); g.strokeStyle = INK; g.lineWidth = 1; g.stroke();
    g.strokeStyle = 'rgba(255,255,255,.16)'; g.lineWidth = 0.6; g.beginPath(); for (let i = 1; i < 5; i++) { g.moveTo(x + 2, y - (t * i) / 5); g.lineTo(x + w - 2, y - (t * i) / 5); } g.stroke();
    for (let i = 0; i < h.cols; i++) { const cx = x + (i + 0.5) * U; g.fillStyle = '#fff6e6'; g.strokeStyle = INK; g.lineWidth = 0.8; g.beginPath(); g.moveTo(cx - 4.6, y - 2.4); g.lineTo(cx - 4.6, y - 10); g.quadraticCurveTo(cx, y - 15.5, cx + 4.6, y - 10); g.lineTo(cx + 4.6, y - 2.4); g.closePath(); g.fill(); g.stroke(); g.fillStyle = '#6db8e2'; g.fillRect(cx - 2.6, y - 10, 2.2, 6.4); g.fillRect(cx + 0.4, y - 10, 2.2, 6.4); }
  }
  function tiled(g, h, colour) {   // tiles; with a small window in the middle when it is a 'dormer'
    const y = -h.h, { w, x } = h, high = h.roof === 'dormer', cx = x + w / 2;
    if (h.bits & 1) { chimney(g, h.bits & 2 ? x + w * 0.2 : x + w * 0.66, y - 6, 15); }
    tiles(g, x, y, w, high ? 15 : 12.5, Math.min(w * 0.16, 9), high && h.tone ? SLATE[h.tone] : TILE[h.tone]);
    if (!high) { return; }
    g.fillStyle = colour; g.strokeStyle = INK; g.lineWidth = 0.9; g.beginPath(); g.moveTo(cx - 5.6, y - 1.6); g.lineTo(cx - 5.6, y - 9.6); g.lineTo(cx, y - 15); g.lineTo(cx + 5.6, y - 9.6); g.lineTo(cx + 5.6, y - 1.6); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = '#fff6e6'; g.fillRect(cx - 3.2, y - 9.2, 6.4, 6.6); g.fillStyle = '#6db8e2'; g.fillRect(cx - 2.4, y - 8.4, 2, 5); g.fillRect(cx + 0.4, y - 8.4, 2, 5);
  }
  const ROOFS = { flat, gable, step: gable, mansard, tile: tiled, dormer: tiled };
  function roof(g, h, colour) { ROOFS[h.roof](g, h, colour); cornice(g, h.x, 0.4 - h.h, h.w); }
  const PLASTER = '#efe9dd';
  function plain(g, h, colour) {   // before its pictures are here: a wall and its windows
    g.fillStyle = colour; g.fillRect(h.x, -h.h, h.w, h.h); g.fillStyle = 'rgba(70,90,110,.35)';
    for (let f = 0; f < h.floors; f++) { for (let c = 0; c < h.cols; c++) { g.fillRect(h.x + (c + 0.28) * U, -h.h + (f * FLOOR + 0.35) * U, U * 0.44, U * 0.8); } }
    g.fillRect(h.x + h.w / 2 - U * 0.2, -U * 0.52, U * 0.4, U * 0.52);
  }
  // all the houses of a row, side by side on their ground line: colours = the 12 paints, or null for bare plaster
  function houses(g, r, z, w, high, painted) {
    const list = r.houses.map((h) => ({ h, f: picture(FACE + h.face + '.webp'), low: picture(FACE + h.face + '-g.webp'), m: picture('walls/' + h.face + '.webp'), colour: painted ? PAINT[h.paint] : PLASTER }));
    const mask = canvas(w, high), m = mask.getContext('2d'), set = (c) => c.setTransform(z, 0, 0, z, PAD * z, TALL * z);
    set(g);
    for (const { h, f, low, colour } of list) { if (f.ok && low.ok) { front(g, h, f.im, low.im); } else { plain(g, h, colour); } }
    set(m); for (const x of list) { if (x.m.ok && x.f.ok) { wall(m, x.h, x.m.im); } }
    const paint = canvas(w, high), p = paint.getContext('2d');
    p.drawImage(mask, 0, 0); set(p); p.globalCompositeOperation = 'multiply';
    for (const { h, colour } of list) { p.fillStyle = colour; p.fillRect(h.x, -h.h - 1, h.w, h.h + 1); }
    p.setTransform(1, 0, 0, 1, 0, 0); p.globalCompositeOperation = 'destination-in'; p.drawImage(mask, 0, 0);
    g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(paint, 0, 0); set(g);
    mask.width = mask.height = paint.width = paint.height = 1;
    for (const { h, colour } of list) {
      g.fillStyle = fall(g, h.x, 0, h.x + h.w, 0, ['rgba(255,250,225,.16)', 'rgba(255,250,225,0)', 'rgba(30,15,50,0)', 'rgba(30,15,50,.17)']); g.fillRect(h.x, -h.h, h.w, h.h);
      g.fillStyle = fall(g, 0, -h.h, 0, -h.h + 9, ['rgba(40,20,40,.3)', 'rgba(40,20,40,0)']); g.fillRect(h.x, -h.h, h.w, 9);   // the shadow of its roof
      g.strokeStyle = INK; g.lineWidth = 1.1; g.strokeRect(h.x + 0.3, -h.h, h.w - 0.6, h.h + 1);
      roof(g, h, colour);
    }
  }
  function bare(g, c) {   // bare plaster: no colour, and lighter
    const own = canvas(c.width, c.height), o = own.getContext('2d');
    o.drawImage(c, 0, 0);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'saturation'; g.fillStyle = '#808080'; g.fillRect(0, 0, c.width, c.height);
    g.globalCompositeOperation = 'destination-in'; g.drawImage(own, 0, 0);
    g.globalCompositeOperation = 'source-atop'; g.fillStyle = 'rgba(226,219,208,.36)'; g.fillRect(0, 0, c.width, c.height);
    g.globalCompositeOperation = 'source-over';
    own.width = own.height = 1;
  }
  function slope(v, x, amp, ph) { const q = (x - v.w / 2) / v.w; return q * q * amp * 3.4 + Math.sin(q * 9 + ph) * amp * 0.16; }   // how far under its top the hill is at x
  function stand(g, name, x, y, h, flip) {   // a prop on its feet
    const p = props(), i = PROP.indexOf(name);
    if (!p.ok || i < 0) { return; }
    g.save(); g.translate(x, y); g.fillStyle = 'rgba(30,40,20,.22)'; g.beginPath(); g.ellipse(h * 0.05, -h * 0.02, h * 0.36, h * 0.07, 0, 0, TAU); g.fill();
    if (flip) { g.scale(-1, 1); }
    g.drawImage(p.im, (i % 6) * 128, Math.floor(i / 6) * 128, 128, 128, -h / 2, -h * 0.985, h, h); g.restore();
  }
  // the ground of a row: its pavement, the paved street, and the wall that holds it up
  const WIDE = 560, SINK = 150;   // the same ground for every row, wider than any screen
  function ground(z) {
    const d = V.dice(77), c = canvas(WIDE * z, SINK * z), g = c.getContext('2d');
    g.scale(z, z);
    g.fillStyle = fall(g, 0, 0, 0, PAVE, ['#f3e6cd', '#d9c39d']); g.fillRect(0, 0, WIDE, PAVE);
    g.strokeStyle = 'rgba(120,86,50,.35)'; g.lineWidth = 0.7; g.beginPath(); for (let x = 5; x < WIDE; x += 13) { g.moveTo(x, 0); g.lineTo(x - 2, PAVE - 2.4); } g.stroke();
    g.fillStyle = '#b08f63'; g.fillRect(0, PAVE - 2.6, WIDE, 2.6);
    g.fillStyle = fall(g, 0, PAVE, 0, SINK, ['#cdae86', '#a07c50']); g.fillRect(0, PAVE, WIDE, SINK - PAVE);
    for (let y = PAVE + 2, k = 0; y < SINK; y += 8, k++) {
      for (let x = -9 + (k % 2) * 8; x < WIDE; x += 15 + d(5)) { g.fillStyle = ['rgba(255,240,205,.24)', 'rgba(110,72,38,.13)', 'rgba(255,240,205,.12)'][d(3)]; root.LabKit.box(g, x, y, 13, 6.4, 1.8); g.fill(); }
    }
    g.fillStyle = fall(g, 0, PAVE, 0, PAVE + 9, ['rgba(70,40,20,.32)', 'rgba(70,40,20,0)']); g.fillRect(0, PAVE, WIDE, 9);
    return c;
  }
  function garden(g, room, grow, d, at) {   // one side of a row with few houses
    for (let x = 12; x < room - 14; x += 22 + d(12)) { stand(g, d(4) ? grow[0] : 'cypress', at(x), -2 + d(3), 44 + d(26), d(2)); }
    for (let x = 4; x < room - 8; x += 17 + d(9)) { stand(g, d(2) ? grow[1] : 'bush', at(x), 4 + d(2), 15 + d(9), d(2)); }
    stand(g, 'lamp', at(room - 9), 5, 44);
  }
  function beside(g, r, city) {   // trees and flowers where there is no house, and a lamp or two
    const d = V.dice(r.seed), grow = city[5].split(' ');
    if (r.left > 26) { garden(g, r.left, grow, d, (v) => v); garden(g, r.left, grow, d, (v) => W - v); return; }
    const l = r.houses.filter((h, i) => i && h.x > 30 && h.x < W - 30);
    if (l.length) { stand(g, 'lamp', l[d(l.length)].x, 6, 36); }
    stand(g, d(2) ? grow[1] : 'pot', d(2) ? 9 : W - 9, 6, 15);
  }

  // ---------------- a street ready to be painted ----------------
  function cloud(g, x, y, s, a) {
    g.save(); g.globalAlpha = a;
    for (const [dx, dy, q] of [[-0.9, 0.1, 0.42], [-0.4, -0.18, 0.58], [0.25, -0.28, 0.66], [0.8, 0.02, 0.5], [0, 0.12, 0.55]]) {
      const l = g.createRadialGradient(x + dx * s - q * s * 0.3, y + dy * s - q * s * 0.5, 0, x + dx * s, y + dy * s, q * s);
      l.addColorStop(0, '#fff'); l.addColorStop(0.75, 'rgba(250,252,255,.96)'); l.addColorStop(1, 'rgba(214,230,244,.9)'); g.fillStyle = l; g.beginPath(); g.arc(x + dx * s, y + dy * s, q * s, 0, TAU); g.fill();
    }
    g.restore();
  }
  function drop(r) { for (const c of new Set([r.full, r.grey, r.now])) { if (c) { c.width = c.height = 1; } } r.full = r.grey = r.now = null; }
  function cut(r, i) { const h = r.houses[i], y = -h.h - 34; return [h.x - 0.4, y, h.w + 0.8, h.h + 34]; }   // the place of a house, roof and all
  function stamp(r, i, from) {
    if (!r.now || !from) { return; }
    const z = r.z, [x, y, w, h] = cut(r, i), sx = Math.round((x + PAD) * z), sy = Math.round((y + TALL) * z), sw = Math.round(w * z), sh = Math.round(h * z), g = r.now.getContext('2d');
    g.clearRect(sx, sy, sw, sh); g.drawImage(from, sx, sy, sw, sh, sx, sy, sw, sh);
  }
  function tool(g, x, y, b, colour, dir, q) {   // the wide brush
    const z = Math.max(0.8, b / 15), a = Math.min(1, (1 - q) * 12, q * 20);
    g.save(); g.globalAlpha = a; g.translate(x, y); g.rotate(dir * 0.5); g.scale(z, z);
    g.fillStyle = 'rgba(30,20,20,.22)'; g.beginPath(); g.ellipse(5, 8, 7, 9, 0.4, 0, TAU); g.fill();
    g.lineJoin = 'round'; g.strokeStyle = INK; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(-1.8, 9); g.lineTo(-2.6, 26); g.quadraticCurveTo(0, 30, 2.6, 26); g.lineTo(1.8, 9); g.closePath(); g.stroke(); g.fillStyle = fall(g, -3, 0, 3, 0, ['#f0b96c', '#b8742f']); g.fill();
    g.beginPath(); g.rect(-6.4, 3.2, 12.8, 6.6); g.stroke(); g.fillStyle = fall(g, -6, 0, 6, 0, ['#f3f6f8', '#9aa6b2']); g.fill();
    g.beginPath(); g.moveTo(-6, 3.6); g.lineTo(-6.8, -5); for (let i = 0; i <= 6; i++) { g.lineTo(-6.8 + i * 2.27, i % 2 ? -8.4 : -6); } g.lineTo(6, 3.6); g.closePath(); g.stroke(); g.fillStyle = fall(g, 0, -8, 0, 5, [shade(colour, 0.12), colour, '#e6cfa4']); g.fill();
    g.restore();
  }
  // opt: { z: pixels a unit for the row being painted, z0: for the others, row: which one (or -1), told: when a picture came and it can be drawn again }
  function open(k, opt) {
    const s = of(k), rows = s.rows.map((r) => ({ ...r, high: 0, grey: null, full: null, now: null, on: new Set(), z: 0 }));
    let sky = null, far = null, floor = null, over = false;   // far = all that is behind the row being played, once
    for (const r of rows) { r.high = Math.max(...r.houses.map((h) => h.h)) + 26; }
    // the pictures of a row: `full` painted, `grey` bare, `now` what is seen. The row being played needs the three (`full` when the first brush comes, or before
    // in a pause), the others only the one they show
    function one(r, painted) {
      const z = r.z, c = canvas((W + PAD * 2) * z, (TALL + PAVE) * z), g = c.getContext('2d');
      houses(g, r, z, c.width, c.height, painted); if (!painted) { bare(g, c); }
      g.setTransform(z, 0, 0, z, PAD * z, TALL * z); beside(g, r, s.city);
      return c;
    }
    function whole(r) { if (!r.full) { r.full = one(r, true); } return r.full; }
    function make(r, z) {
      const all = r.on.size === r.houses.length, close = r.r === opt.row, w = (W + PAD * 2) * z, high = (TALL + PAVE) * z;
      drop(r);
      r.z = z;
      if (r.on.size) { whole(r); }
      if (close || !all) { r.grey = one(r, false); }
      if (!close && (all || !r.on.size)) { r.now = r.full || r.grey; return; }
      r.now = canvas(w, high);
      r.now.getContext('2d').drawImage(all ? r.full : r.grey, 0, 0);
      if (!all) { for (const i of r.on) { stamp(r, i, r.full); } }
    }
    const list = needs(s).map(picture);
    list.push(props());
    let left = list.filter((p) => !p.over).length, due = false;
    const come = () => { left--; if (!over && !due && left === 0) { due = true; root.setTimeout(() => { due = false; if (over) { return; } for (const r of rows) { r.stale = true; } sky = far = null; if (opt.told) { opt.told(left === 0); } }, 0); } };
    for (const p of list) { if (!p.over) { p.when(come); } }
    if (!left && opt.told) { root.setTimeout(() => { if (!over) { opt.told(true); } }, 0); }
    const zoom = (r) => (r.r === opt.row ? opt.z : opt.z0);
    const ready = (r) => { if (!r.now || r.stale || r.z < zoom(r) - 0.01 || r.z > zoom(r) * 2.4) { r.stale = false; make(r, zoom(r)); } return r; };

    function heaven(w, h) {
      if (sky && sky.width === w && sky.height === h) { return sky; }
      const c = canvas(w, h), g = c.getContext('2d'), a = SKY[s.city[4]], z = w / W;
      g.fillStyle = fall(g, 0, 0, 0, h * 0.62, a); g.fillRect(0, 0, w, h);
      const sun = g.createRadialGradient(w * 0.2, h * 0.1, 0, w * 0.2, h * 0.1, w * 0.7); sun.addColorStop(0, 'rgba(255,248,200,.85)'); sun.addColorStop(0.35, 'rgba(255,244,190,.3)'); sun.addColorStop(1, 'rgba(255,244,190,0)'); g.fillStyle = sun; g.fillRect(0, 0, w, h);
      cloud(g, w * 0.8, 118 * z * 0.9, 26 * z, 0.95); cloud(g, w * 0.16, 150 * z * 0.9, 17 * z, 0.8); cloud(g, w * 0.55, 92 * z * 0.9, 13 * z, 0.6);
      sky = c; return c;
    }
    // view: { w, h, d: pixels a css px, r: the row being painted, t: 0 = close to it, 1 = the whole street, base: where its ground is when close,
    //         zoom: css px a unit when close, top, foot: the room of the whole street, going: [{ i, p }] houses under the brush }
    function pose(j, v) {   // where row j is: x, y of its ground line, its size, how far off it looks
      const z0 = v.w / W, t = v.t, back = j - v.r, all = j / (ROWS - 1);
      const sf = z0 * (1 - 0.2 * all), low = v.foot, up = v.top + (rows[ROWS - 1].high + 56) * z0 * 0.8, yf = low - (low - up) * (1 - Math.pow(1 - all, 1.12));
      let yc = v.base, sc = v.zoom, fog = 0;
      if (back > 0) { const q = Math.pow(0.86, back); sc = z0 * q * (0.62 + 0.38 * v.zoom / z0); yc = v.base - (PAVE + 26 * (1 - q) / (1 - 0.86)) * v.zoom * 0.9; fog = Math.min(0.62, 0.3 + 0.1 * back); }
      if (back < 0) { yc = v.h + rows[j].high * z0 + 40 + -back * 30; sc = z0; }
      return { x: v.w / 2 + (v.aside || 0), y: yc + (yf - yc) * t, s: sc + (sf - sc) * t, fog: fog * (1 - t) + 0.05 * all * t };
    }
    function band(g, r, p, v) {   // r = null: the ground alone
      const z = (r ? r.z : opt.z0) / v.d, k = p.s / z;   // (the ground is in the row's own size, whatever it was painted at)
      g.save(); g.translate(p.x, p.y); g.scale(k, k);
      if (!floor) { floor = ground(opt.z0); }
      g.drawImage(floor, (-WIDE / 2) * z, -0.4 * z, WIDE * z, SINK * z);
      g.fillStyle = '#a07c50'; g.fillRect((-WIDE / 2) * z, (SINK - 1) * z, WIDE * z, 900 * z);   // and on down to the edge of the screen
      if (r) { g.drawImage(r.now, (-W / 2 - PAD) * z, -TALL * z, r.now.width / v.d, r.now.height / v.d); }
      g.restore();
    }
    function hill(g, v, a, b, y0, amp, ph) {
      const cs = HILL[s.city[4]];
      g.beginPath(); g.moveTo(-10, v.h);
      for (let x = -10; x <= v.w + 10; x += 12) { g.lineTo(x, y0 + slope(v, x, amp, ph)); }
      g.lineTo(v.w + 10, v.h); g.closePath(); g.fillStyle = fall(g, 0, y0, 0, y0 + 260, [a || cs[0], b || cs[1]]); g.fill();
    }
    function mark(g, v, p) {   // what stands on top of the hill
      const e = s.city[6], big = 124 * p.s, x = v.w * (0.5 + (k % 2 ? 0.17 : -0.17)), y = p.y + slope(v, x, 34, k) + 24 * p.s;   // they are drawn from a corner: the front corner of the base goes down the slope, so that the others touch the grass
      if (e[0] === '@') { const im = picture(EMBLEM + e.slice(1) + '.webp'); if (im.ok) { g.drawImage(im.im, x - big / 2, y - big * 0.94, big, big); } } else { stand(g, e, x, y, big * 0.86); }
    }
    function behind(g, v) {
      g.drawImage(heaven(Math.round(v.w * v.d), Math.round(v.h * v.d)), 0, 0, v.w, v.h);
      const last = pose(ROWS - 1, v), at = Math.max(0, v.r), ht = last.y - (rows[ROWS - 1].high - 34) * last.s;
      hill(g, v, null, null, ht, 34, k); mark(g, v, { y: ht + 10 * last.s, s: last.s });
      for (let j = ROWS - 1; j > at; j--) {
        const p = pose(j, v);
        ready(rows[j]); band(g, rows[j], p, v);
        if (p.fog > 0.01) { g.fillStyle = 'rgba(216,236,244,' + (p.fog - (j < ROWS - 1 ? pose(j + 1, v).fog * 0.7 : 0)).toFixed(3) + ')'; g.fillRect(0, 0, v.w, p.y + PAVE * p.s); }
      }
    }
    function empty(g, v) {   // before the houses are ready: the sky, the hills and the ground they will stand on
      g.drawImage(heaven(Math.round(v.w * v.d), Math.round(v.h * v.d)), 0, 0, v.w, v.h);
      const last = pose(ROWS - 1, v);
      hill(g, v, null, null, last.y - (rows[ROWS - 1].high - 34) * last.s, 34, k); band(g, null, pose(Math.max(0, v.r), v), v);
    }
    function around(g, v) {   // only the houses of v.only have changed: the rest of the picture stays as it is
      const p = pose(v.r, v); g.beginPath();
      for (const i of v.only) { const [x, y, w, h] = cut(rows[v.r], i); g.rect(p.x + (x - W / 2 - 34) * p.s, p.y + (y - 8) * p.s, (w + 68) * p.s, (h + 42) * p.s); }
      g.clip();
    }
    function away(g, v, key) {   // all that is behind the row being played: painted once while the camera is still
      if (v.t !== 0) { behind(g, v); return; }
      if (!far || far.key !== key) { far = canvas(v.w * v.d, v.h * v.d); far.key = key; const f = far.getContext('2d'); f.setTransform(v.d, 0, 0, v.d, 0, 0); behind(f, v); }
      g.drawImage(far, 0, 0, v.w, v.h);
    }
    function near(g, v) {   // the row being played, and the ones below it. v.more(g, units): what the page adds to it (signs, people), in the units of the row
      for (let j = Math.max(0, v.r); j >= 0; j--) {
        const p = pose(j, v), r = rows[j];
        if (p.y - r.high * p.s > v.h) { continue; }
        ready(r); band(g, r, p, v);
        if (j !== v.r) { continue; }
        if (v.going) { brush(g, r, p, v); }
        if (v.more) { g.save(); g.translate(p.x, p.y); g.scale(p.s, p.s); g.translate(-W / 2, 0); v.more(g, p.s); g.restore(); }
      }
    }
    function draw(g, v) {
      if (over) { return; }
      const key = [v.w, v.h, v.d, v.r, v.base, v.zoom].join(' '), seen = v.show === undefined ? 1 : v.show;
      g.setTransform(v.d, 0, 0, v.d, 0, 0);
      if (seen < 1) { empty(g, v); }
      if (!seen) { return; }
      g.save(); g.globalAlpha = seen;
      if (v.only && v.t === 0 && seen === 1 && far && far.key === key) { around(g, v); }
      away(g, v, key); near(g, v);
      g.restore();
    }
    // a house half painted: the painted one shows under the path of the brush, that climbs from side to side
    const PASS = 0.62;   // of a column: how high each sweep is
    function brush(g, r, p, v) {
      for (const { i, p: q } of v.going) {
        const [x, y, w, h] = cut(r, i), hh = r.houses[i], n = Math.max(3, Math.round((hh.h + 12) / (PASS * U))), bh = (hh.h + 14) / n, f = q * n, k0 = Math.min(n - 1, Math.floor(f)), u = Math.min(1, f - k0), right = k0 % 2 === 0;
        const e = u * u * (3 - 2 * u), bx = right ? x - 3 + (w + 6) * e : x + w + 3 - (w + 6) * e, by = -(k0 + 0.5) * bh, lift = bh * 0.5;
        g.save(); g.translate(p.x, p.y); g.scale(p.s, p.s); g.translate(-W / 2, 0);
        g.save(); g.beginPath();
        // what is done: whole sweeps below, and this one up to the brush, its edge uneven as bristles leave it
        g.rect(x, -k0 * bh, w, k0 * bh + 2);
        const s0 = right ? x : x + w, dir = right ? 1 : -1; g.moveTo(s0, by + lift + 0.5);
        for (let b = 0; b <= 6; b++) { g.lineTo(bx + dir * (b % 2 ? 2.4 : -0.6), by + lift - (b * bh) / 6); }
        g.lineTo(s0, by - lift + Math.sin(k0 * 3) * 0.8); g.closePath(); g.clip();
        g.beginPath(); g.rect(x, y, w, h); g.clip();
        const c = whole(r); g.drawImage(c, -PAD, -TALL, c.width / r.z, c.height / r.z);
        g.restore();
        tool(g, bx, by, bh, PAINT[hh.paint], dir, q);
        g.restore();
      }
    }
    return {
      k, s, rows,
      draw, pose, ready,
      ahead(r) { const x = ready(rows[r]); if (x.r === opt.row) { whole(x); } },   // in a pause: what the first brush will need
      // the rows that are seen, one at a time so that the jars can be played meanwhile; then done()
      build(done) {
        const l = rows.filter((r) => r.r >= opt.row), step = () => { if (over) { return; } if (l.length) { ready(l.shift()); root.setTimeout(step, 0); } else { done(); } };
        step();
      },
      done(r, i) { const x = rows[r]; if (!x.on.has(i)) { x.on.add(i); if (x.now) { stamp(x, i, whole(x)); } } },
      undo(r, i) { const x = rows[r]; if (!x.on.delete(i)) { return; } if (x.grey) { stamp(x, i, x.grey); } else { x.stale = true; } },
      paint(upto) { for (const r of rows.slice(0, upto)) { r.on = new Set(r.houses.keys()); r.stale = true; } },
      left() { return rows.reduce((a, r) => a + r.houses.length - r.on.size, 0); },
      size(o) { Object.assign(opt, o); sky = far = null; },
      close() { over = true; rows.forEach(drop); for (const c of [sky, far, floor]) { if (c) { c.width = 1; } } }
    };
  }
  function ask(k) { for (const src of needs(of(k))) { picture(src); } }   // the next street's pictures, before they are wanted
  function forget(keep) { const all = new Set(keep.flatMap((k) => needs(of(k)))); for (const src of kept.keys()) { if (src !== 'props.webp' && !all.has(src)) { kept.delete(src); } } }
  root.PaintStreet = { W, U, FLOOR, LOW, ROWS, PAVE, PAINT, CITIES: CITY.length, of, open, ask, forget, picture, shade, fall, left: (k, from) => of(k).rows.reduce((a, r) => a + (r.n >= from ? r.houses.length : 0), 0) };
}(window));
