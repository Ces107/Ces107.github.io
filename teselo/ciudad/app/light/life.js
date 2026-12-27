/* Teselo 1.9.0 «Ciudad»: who and what is in the street when you stand in it (light/walk.js), only then. Standing cut-outs on one stack of
 * pictures: people who pass by (painted here), the player's neighbours (their painted faces, art/street/nb-*.webp) at a door (the twins: at
 * a window with flowers), what each shop puts outside (art/street/shop-*.webp on a table, in a crate, on a board). Small trees in planters along the
 * player's pavement; asphalt and kerbs as real strips (the ground's picture has one cell every metre and a half: too coarse from here); no parked
 * car on the player's side, half of the others. All of it goes back when the camera goes up. LT.life = { start, step, end, list } */
(function () {
  'use strict';
  const M = window.M, LT = M && M.light;
  if (!LT || !LT.walk) return;
  const E = LT.E, C2 = LT.city, N = 256, LINE = '#3b2a26', rnd = LT.face.rnd, ART = 'art/street/';
  const X = LT.life = { list: [], roof: null };
  let queue = [], want = [], S = null, clock = 0, shownAt = 0, dirty = false;

  // ---------------- the painter: a dark line round flat colours, as in the game's pictures ----------------
  const canvas = () => { const c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d'); g.lineJoin = g.lineCap = 'round'; g.strokeStyle = LINE; g.lineWidth = 5; return [c, g]; };
  const blob = (g, col, f) => { g.beginPath(); f(g); g.closePath(); g.fillStyle = col; g.fill(); g.stroke(); };
  const dark = (g, f) => { g.save(); g.globalAlpha = 0.16; g.fillStyle = '#2a1a50'; g.beginPath(); f(g); g.fill(); g.restore(); };
  // [coat, trousers, skin, hair, hat or 0, scarf or 0]
  const LOOKS = [['#d9574a', '#3f4a6a', '#f3c39b', '#5a3a26', 0, '#ffe2a8'], ['#3f7fbf', '#5b4a44', '#b9794f', '#2c1f1c', '#f2b632', 0], ['#4a9c74', '#39415c', '#f6d0ae', '#c9803c', 0, 0], ['#e8a93a', '#4b3f63', '#8a5637', '#241a1a', 0, '#d9574a'],
    ['#8a63b8', '#3a4560', '#f3c39b', '#d9b26a', 0, '#fff1d6'], ['#35556f', '#6b5648', '#f0b98d', '#8a8a92', '#c2473d', 0], ['#e07f9a', '#46506e', '#c98a5e', '#33211c', 0, 0], ['#f0e2c8', '#2f4a63', '#f6d0ae', '#7a4a2a', '#2f8f7a', 0]];
  // the same people in other times (light/era.js): dark coats and hats in 1925, loud ones in 1985, pale and long in 2125
  const AGES = [LOOKS,
    ['#2f2c33', '#4a3b34', '#5b4a3a', '#26323a', '#6b5a48', '#3a2f2c', '#7d6a58', '#23262e'].map((c, i) => [c, i % 2 ? '#2a262b' : '#3a3230', LOOKS[i][2], LOOKS[i][3], i % 3 === 2 ? '#e8dcc4' : '#2b2529', i % 4 === 1 ? '#efe4cd' : 0]),
    ['#e8388f', '#18a7b5', '#f2c418', '#7b4fd0', '#f05a28', '#27b36a', '#3a6fe0', '#f4f1ea'].map((c, i) => [c, i % 2 ? '#5a7fb8' : '#3f5f98', LOOKS[i][2], LOOKS[i][3], 0, i % 3 === 0 ? '#f7f3e6' : 0]),
    ['#eef3f6', '#d7e9ea', '#f3e2d6', '#dcd6ee', '#cfe6da', '#f7f1e2', '#d5e2f4', '#efd9e2'].map((c, i) => [c, '#8fa6b4', LOOKS[i][2], LOOKS[i][3], 0, '#7fe3ee'])];
  const looks = () => AGES[LT.era ? LT.era.n() : 0];
  const legs = (g, col, step) => {
    const a = step ? 17 : 5;
    for (const s of [-1, 1]) { blob(g, col, (q) => { q.moveTo(128 + s * 4 - (s < 0 ? 18 : 0), 172); q.lineTo(128 + s * 4 + (s < 0 ? 0 : 18), 172); q.lineTo(128 + s * a + 12, 236); q.lineTo(128 + s * a - 11, 236); }); blob(g, '#4a3530', (q) => q.ellipse(128 + s * a, 240, 15, 8, 0, 0, 7)); }
  };
  // a passer-by from the front, or from behind for who walks away
  function person(l, back, step) {
    const [c, g] = canvas(), [coat, pants, skin, hair, hat, scarf] = l, sw = step ? 9 : -4;
    legs(g, pants, step);
    for (const s of [-1, 1]) blob(g, coat, (q) => { q.moveTo(128 + s * 26, 98); q.quadraticCurveTo(128 + s * 58, 118, 128 + s * (46 + sw * s * 0.4), 160 + sw * s); q.lineTo(128 + s * (32 + sw * s * 0.4), 158 + sw * s); q.lineTo(128 + s * 26, 126); });
    for (const s of [-1, 1]) blob(g, skin, (q) => q.arc(128 + s * (40 + sw * s * 0.4), 165 + sw * s, 8, 0, 7));
    blob(g, coat, (q) => { q.moveTo(98, 96); q.quadraticCurveTo(128, 84, 158, 96); q.lineTo(166, 186); q.quadraticCurveTo(128, 196, 90, 186); });
    dark(g, (q) => { q.moveTo(140, 92); q.lineTo(158, 96); q.lineTo(166, 186); q.lineTo(144, 190); });
    if (!back) { g.beginPath(); g.moveTo(128, 104); g.lineTo(128, 188); g.lineWidth = 3; g.stroke(); g.lineWidth = 5; }
    blob(g, hair, (q) => q.arc(128, 54, 33, 0, 7));
    if (!back) { blob(g, skin, (q) => q.ellipse(128, 60, 27, 28, 0, 0, 7)); g.fillStyle = hair; g.beginPath(); g.ellipse(128, 38, 29, 13, 0, Math.PI, 0); g.fill(); g.fillStyle = LINE; for (const s of [-10, 10]) { g.beginPath(); g.arc(128 + s, 60, 3.6, 0, 7); g.fill(); } g.lineWidth = 3; g.beginPath(); g.arc(128, 67, 9, 0.35, 2.8); g.stroke(); g.lineWidth = 5; }
    if (hat) { blob(g, hat, (q) => { q.moveTo(94, 48); q.quadraticCurveTo(96, 12, 128, 14); q.quadraticCurveTo(160, 12, 162, 48); q.quadraticCurveTo(128, 38, 94, 48); }); blob(g, '#fff4e0', (q) => q.arc(128, 13, 9, 0, 7)); }
    if (scarf) { blob(g, scarf, (q) => q.ellipse(128, 92, 30, 10, 0, 0, 7)); blob(g, scarf, (q) => q.rect(back ? 118 : 136, 96, 14, 34)); }
    return c;
  }
  /* the painted face without its round background: what is light and like the colour next to the ring, as far as the dark line round the person */
  function cut(im) {
    const n = 192, c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true });
    c.width = c.height = n; g.beginPath(); g.arc(96, 96, 80, 0, 7); g.clip(); g.drawImage(im, 0, 0, n, n);
    const d = g.getImageData(0, 0, n, n), p = d.data, seen = new Uint8Array(n * n), todo = [];
    for (let a = 0; a < 360; a += 2) { const t = a * Math.PI / 180, x = Math.round(96 + Math.cos(t) * 76), y = Math.round(96 + Math.sin(t) * 76), i = y * n + x; if (y < 130 && p[i * 4] + p[i * 4 + 1] + p[i * 4 + 2] > 540) todo.push([i, i]); }
    while (todo.length) {
      const [i, s] = todo.pop();
      if (seen[i]) continue;
      seen[i] = 1;
      for (const j of [i - 1, i + 1, i - n, i + n]) {
        if (j < 0 || j >= n * n || seen[j] || !p[j * 4 + 3]) continue;
        const near = Math.abs(p[j * 4] - p[i * 4]) + Math.abs(p[j * 4 + 1] - p[i * 4 + 1]) + Math.abs(p[j * 4 + 2] - p[i * 4 + 2]), far = Math.abs(p[j * 4] - p[s * 4]) + Math.abs(p[j * 4 + 1] - p[s * 4 + 1]) + Math.abs(p[j * 4 + 2] - p[s * 4 + 2]);
        if (near < 30 && far < 90) todo.push([j, s]);
      }
    }
    for (let i = 0; i < n * n; i++) { const x = i % n - 96, y = Math.floor(i / n) - 96; if (seen[i] || (y < 34 && x * x + y * y > 5600)) p[i * 4 + 3] = 0; }
    const o = document.createElement('canvas'); o.width = o.height = n; o.getContext('2d').putImageData(d, 0, 0);
    const at = (x, y) => { const i = (y * n + x) * 4; return 'rgb(' + p[i] + ',' + p[i + 1] + ',' + p[i + 2] + ')'; };
    return { c: o, coat: at(66, 164), skin: at(96, 104) };
  }
  // a neighbour at the door, one hand up
  function neighbour(im) {
    const [c, g] = canvas(), f = cut(im);
    legs(g, '#46506e', 0);
    blob(g, f.coat, (q) => { q.moveTo(84, 122); q.quadraticCurveTo(60, 100, 50, 74); q.lineTo(66, 66); q.quadraticCurveTo(80, 92, 104, 108); });
    blob(g, f.skin, (q) => q.arc(56, 62, 12, 0, 7));
    blob(g, f.coat, (q) => { q.moveTo(166, 116); q.quadraticCurveTo(188, 140, 176, 172); q.lineTo(160, 170); q.lineTo(156, 136); });
    blob(g, f.skin, (q) => q.arc(168, 178, 9, 0, 7));
    blob(g, f.coat, (q) => { q.moveTo(86, 112); q.lineTo(170, 112); q.lineTo(168, 188); q.quadraticCurveTo(128, 200, 88, 188); });
    g.drawImage(f.c, 16, 16, 160, 152, 55, 0, 146, 139);
    return c;
  }
  // somebody born in the street (game/life.js), at their door: the painted bust on a body of the colours it wears; a child is smaller
  function dweller(im, age) {
    const [c, g] = canvas(), k = age < 6 ? 0.62 : age < 13 ? 0.76 : age < 18 ? 0.92 : 1, t = document.createElement('canvas'), h = t.getContext('2d', { willReadFrequently: true });
    t.width = t.height = 64; h.drawImage(im, 0, 0, 64, 64);
    const at = (x, y) => { const p = h.getImageData(x, y, 1, 1).data; return p[3] > 200 ? 'rgb(' + p[0] + ',' + p[1] + ',' + p[2] + ')' : '#8a6a5a'; }, coat = at(20, 61), skin = at(27, 33);
    g.translate(128, 252); g.scale(k, k); g.translate(-128, -252);
    legs(g, '#46506e', 0);
    for (const s of [-1, 1]) { blob(g, coat, (q) => { q.moveTo(128 + s * 34, 112); q.quadraticCurveTo(128 + s * 58, 130, 128 + s * 52, 168); q.lineTo(128 + s * 36, 168); q.lineTo(128 + s * 28, 134); }); blob(g, skin, (q) => q.arc(128 + s * 44, 173, 8, 0, 7)); }
    blob(g, coat, (q) => { q.moveTo(84, 112); q.lineTo(172, 112); q.lineTo(168, 188); q.quadraticCurveTo(128, 200, 88, 188); });
    g.drawImage(im, 66, 0, 124, 124);
    return c;
  }
  // a neighbour at an open window: cream frame, shutters, flowers on the sill
  function windowOf(im, flowers) {
    const [c, g] = canvas();
    for (const s of [0, 1]) { blob(g, '#2f8f7a', (q) => q.rect(s ? 208 : 8, 62, 40, 150)); g.lineWidth = 3; for (let y = 78; y < 206; y += 15) { g.beginPath(); g.moveTo(s ? 215 : 15, y); g.lineTo(s ? 241 : 41, y); g.stroke(); } g.lineWidth = 5; }
    const arch = (r, y) => (q) => { q.moveTo(128 - r, y); q.lineTo(128 - r, 98); q.arc(128, 98, r, Math.PI, 0); q.lineTo(128 + r, y); };
    blob(g, '#fff2d8', arch(86, 222));
    blob(g, '#ffd98f', arch(70, 214));
    g.save(); g.beginPath(); arch(68, 214)(g); g.clip(); g.drawImage(im, 14, 14, 164, 164, 56, 32, 144, 144); g.restore();
    g.beginPath(); arch(70, 214)(g); g.stroke();
    blob(g, '#b8653d', (q) => q.rect(34, 206, 188, 32));
    if (flowers) for (const x of [34, 98, 158]) g.drawImage(flowers, x - 4, 150, 72, 72);
    return c;
  }
  // what a shop has outside its door
  function goods(id, im) {
    const [c, g] = canvas(), info = window.TzShops.info(id), col = info ? info.col : ['#d9574a', '#fff'];
    if (id === 'quiosco' || id === 'bicis') { g.drawImage(im, 0, 0, N, N); return c; }
    if (['fruteria', 'floristeria', 'panaderia', 'libreria', 'jugueteria'].includes(id)) {
      for (const x of [34, 206]) blob(g, '#8a5a3c', (q) => q.rect(x, 168, 16, 78));
      blob(g, '#c98a5a', (q) => { q.moveTo(20, 118); q.lineTo(236, 118); q.lineTo(248, 176); q.lineTo(8, 176); });
      const s = id === 'floristeria' ? 108 : 84;
      for (const [x, y] of [[68, 100], [128, 92], [188, 100], [52, 138], [128, 136], [204, 138]]) g.drawImage(im, x - s / 2, y - s / 2, s, s);
      blob(g, col[0], (q) => q.rect(8, 164, 240, 28));
      g.fillStyle = col[1]; for (let x = 20; x < 240; x += 34) { g.beginPath(); g.arc(x + 6, 178, 6, 0, 7); g.fill(); }
      return c;
    }
    for (const s of [-1, 1]) blob(g, '#8a5a3c', (q) => { q.moveTo(128 + s * 70, 60); q.lineTo(128 + s * 82, 60); q.lineTo(128 + s * 96, 248); q.lineTo(128 + s * 82, 248); });
    blob(g, col[0], (q) => q.roundRect(46, 26, 164, 190, 14));
    blob(g, '#fff6e2', (q) => q.roundRect(60, 40, 136, 162, 8));
    g.drawImage(im, 66, 58, 124, 124);
    return c;
  }

  // a small tree in its planter: a trunk, a round crown of leaves in three greens, some oranges or snow-white lights
  function tree(k) {
    const [c, g] = canvas(), G = [['#3f7d49', '#5a9d55', '#86bf66'], ['#4b7d3c', '#6fa04c', '#a3c765']][k];
    blob(g, '#8a5a3c', (q) => { q.moveTo(120, 120); q.lineTo(136, 120); q.lineTo(139, 212); q.lineTo(117, 212); });
    const lobes = []; for (let i = 0; i < 11; i++) lobes.push([128 + Math.cos(i * 0.571) * 50, 82 + Math.sin(i * 0.571) * 44, 26 + rnd(i, 81 + k) * 6]);
    g.fillStyle = LINE; for (const [x, y, q] of lobes) { g.beginPath(); g.arc(x, y, q + 4, 0, 7); g.fill(); }
    g.fillStyle = G[0]; for (const [x, y, q] of lobes) { g.beginPath(); g.arc(x, y, q, 0, 7); g.fill(); } g.beginPath(); g.arc(128, 82, 52, 0, 7); g.fill();
    for (let l = 1; l < 3; l++) for (let i = 0; i < 26; i++) { const a = rnd(i, 83 + l) * 6.28, d = Math.sqrt(rnd(i, 85 + l)) * (l === 1 ? 60 : 48), x = 124 + Math.cos(a) * d - l * 5, y = 80 + Math.sin(a) * d * 0.85 - l * 8; g.fillStyle = G[l]; g.beginPath(); g.ellipse(x, y, 11 - l * 2, 6, a, 0, 7); g.fill(); }
    for (let i = 0; i < 9; i++) { const a = i * 2.4, d = 18 + i * 5; g.fillStyle = k ? '#fff3b8' : '#ff9d3a'; g.beginPath(); g.arc(128 + Math.cos(a) * d, 84 + Math.sin(a) * d * 0.8, k ? 4 : 6.5, 0, 7); g.fill(); }
    blob(g, '#c9754a', (q) => { q.moveTo(84, 204); q.lineTo(172, 204); q.lineTo(162, 250); q.lineTo(94, 250); }); blob(g, '#e08d5e', (q) => q.rect(78, 196, 100, 16));
    return c;
  }

  // ---------------- the pictures, one a frame while the camera comes down ----------------
  const files = new Map();
  function file(name, f) {
    let q = files.get(name);
    if (!q) { q = { im: new Image(), ok: false, wait: [] }; files.set(name, q); q.im.onload = () => { q.ok = true; for (const w of q.wait.splice(0)) w(q.im); }; q.im.onerror = () => { q.wait.length = 0; files.delete(name); }; q.im.src = ART + name + '.webp'; }
    if (q.ok) f(q.im); else q.wait.push(f);
  }
  function picture(key, make, from) {   // -> its number in the stack
    let i = want.indexOf(key);
    if (i >= 0) return i;
    if (want.length >= 34) return -1;
    i = want.push(key) - 1;
    const mine = S, go = (im) => { if (S === mine) queue.push([i, () => make(im)]); };
    if (from) file(from, go); else go();
    return i;
  }
  function paintOne() {
    const q = queue.shift();
    if (!q) return;
    LT.gpu.put(S.tex, q[0], N, N, q[1]());
    S.ready.add(q[0]); dirty = true;
    if (!queue.length || S.ready.size % 6 === 0) LT.gpu.mips(S.tex);
  }

  // ---------------- the street itself ----------------
  // asphalt and kerbs of the streets in a box; kerbs first: at a crossing the asphalt of the other street lies over them
  function roads(box) {
    const kerb = [], tar = [], G = M.C.G;
    if (!G || !G.r) return null;
    for (const r of G.r) {
      if (r[0] <= 5) continue;
      const p = C2.ringOf(r, 2).filter((q, i, l) => !i || Math.hypot(q[0] - l[i - 1][0], q[1] - l[i - 1][1]) > 0.4), n = p.length, w = r[0] / 2;
      if (n < 2) continue;
      const side = p.map((q, i) => {
        const a = p[Math.max(0, i - 1)], b = p[Math.min(n - 1, i + 1)], u = [q[0] - a[0], q[1] - a[1]], v = [b[0] - q[0], b[1] - q[1]], lu = Math.hypot(...u) || 1, lv = Math.hypot(...v) || 1;
        const s = i === 0 ? v : i === n - 1 ? u : [u[0] / lu + v[0] / lv, u[1] / lu + v[1] / lv], l = Math.hypot(...s) || 1, k = i && i < n - 1 ? Math.min(1.6, 2 / Math.max(0.6, l)) : 1;
        return [-s[1] / l * k, s[0] / l * k];
      });
      for (let i = 1; i < n; i++) {
        const a = p[i - 1], b = p[i], A = side[i - 1], B = side[i];
        if (Math.max(a[0], b[0]) < box[0] || Math.min(a[0], b[0]) > box[2] || Math.max(a[1], b[1]) < box[1] || Math.min(a[1], b[1]) > box[3]) continue;
        const quad = (out, d0, d1, z, k) => { const q = [[a[0] + A[0] * d0, a[1] + A[1] * d0], [b[0] + B[0] * d0, b[1] + B[1] * d0], [b[0] + B[0] * d1, b[1] + B[1] * d1], [a[0] + A[0] * d1, a[1] + A[1] * d1]]; for (const j of [0, 1, 2, 0, 2, 3]) out.push(q[j][0], q[j][1], z, j === 0 || j === 1 ? d0 : d1, w, 0, k); };
        quad(kerb, -w - 0.38, w + 0.38, 0.012, 0); quad(tar, -w, w, 0.02, 1);
      }
    }
    return LT.gpu.strip(new Float32Array(kerb.concat(tar)));
  }
  /* way = { P, side, half, wall, step, fronts }: the middle line, on which hand the player's houses are at each point (-1 left .. 1 right), half the
     street, metres from the middle to the houses */
  X.start = (way, folk) => {
    X.end();
    const x0 = Math.min(...way.P.map((p) => p[0])) - 420, x1 = Math.max(...way.P.map((p) => p[0])) + 420, y0 = Math.min(...way.P.map((p) => p[1])) - 420, y1 = Math.max(...way.P.map((p) => p[1])) + 420, box = [x0, y0, x1, y1];
    want = []; queue = []; clock = 0;
    S = { way, tex: LT.gpu.stack(N, N, 34, true), ready: new Set(), fixed: [], pass: [], b: null, n: 0, was: [] };
    E.roads = roads(box); E.flat = E.roads ? box : null;
    // people: every eight metres or so one, half of them coming towards us
    const len = way.P.length * way.step, n = Math.min(60, Math.floor(len / 8.5));
    for (let i = 0; i < n; i++) {
      const back = i % 2 === 1, k = Math.floor(rnd(i, 71) * 4) * 2 + (back ? 1 : 0), l = looks()[k];
      S.pass.push({ at: len * (i + rnd(i, 72) * 0.7) / n, v: (back ? 1 : -1) * (0.85 + rnd(i, 73) * 0.5), lane: rnd(i, 74), t: rnd(i, 75) * 9, far: i % 4 === 3, pic: [0, 1].map((s) => picture('p' + k + s, () => person(l, back, s))) });
    }
    for (const [i, q] of folk.entries()) {
      if (q.life) S.fixed.push({ x: q.x, y: q.y, z: 0, s: 1.95, n: null, glow: 0, foot: 0.5, flip: 0, pic: picture('l' + q.id + ':' + q.life.age, (im) => dweller(im, q.life.age), q.pic) });
      else if (q.win) S.fixed.push({ x: q.x, y: q.y, z: 6, s: 2.7, n: q.n, glow: 1, pic: picture('w' + q.id, (im) => windowOf(im, (files.get('shop-floristeria') || {}).ok ? files.get('shop-floristeria').im : null), 'nb-' + q.id) });
      else S.fixed.push({ x: q.x, y: q.y, z: 0, s: 1.95, n: null, glow: 0, foot: 0.5, flip: i % 2, pic: picture('n' + q.id, neighbour, 'nb-' + q.id) });
    }
    for (const q of way.fronts) {
      const big = q.id === 'quiosco' ? 2.7 : q.id === 'bicis' ? 1.9 : 1.55, out = q.id === 'quiosco' ? 1.7 : 1.15;
      for (const a of q.id === 'quiosco' ? [1] : [-1, 1]) S.fixed.push({ x: q.x + q.n[0] * out - q.n[1] * a * q.wide * 0.36, y: q.y + q.n[1] * out + q.n[0] * a * q.wide * 0.36, z: 0, s: big, n: null, glow: 0.25, foot: big * 0.5, pic: picture('g' + q.id, (im) => goods(q.id, im), 'shop-' + q.id) });
    }
    // small trees along the kerb on the player's side; what is parked or grows there on the map goes for now
    const lamps = E.pl.lamps;
    for (let i = 4; i < way.P.length - 3; i += 7) {
      const w = way.spot(i, way.half[i] + 0.7);
      if (lamps.some((q) => Math.hypot(q[0] - w[0], q[1] - w[1]) < 2.5) || way.wall[i] - way.half[i] < 2 || way.fronts.some((q) => Math.hypot(q.x - w[0], q.y - w[1]) < 3.4)) continue;
      const k = i % 2;
      S.fixed.push({ x: w[0], y: w[1], z: 0, s: 3.1 + rnd(i, 8) * 0.5, n: null, glow: 0.12, foot: 0.8, near: 5.5, pic: picture('t' + k, () => tree(k)) });
    }
    const cell = S.cell = new Set();
    way.P.forEach((p, i) => { const q = way.spot(i, way.half[i]); for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) cell.add((Math.floor(q[1] / 3) + a) * 65536 + Math.floor(q[0] / 3) + b); });
    for (const b of [...E.batches, ...(LT.extra || []).flatMap((f) => f())]) X.clear(b);
    E.gather = null; dirty = true;
  };
  // from the player's kerb goes what is parked or grows there, and one car in two of the others (b: a batch of engine.js)
  X.clear = (b) => {
    if (!S || !S.cell || b.moves || S.was.some((q) => q[0] === b) || !['car', 'car25', 'car85', 'lamp', 'lamp25', 'lamp85', 'oak', 'ash', 'cypress', 'palm', 'bush'].includes(b.name)) return;
    const o = [], lamp = b.name.startsWith('lamp'), car = b.name.startsWith('car');
    for (let i = 0; i < b.data.length; i += 10) if ((!S.cell.has(Math.floor(b.data[i + 1] / 3) * 65536 + Math.floor(b.data[i] / 3)) || (lamp && (i / 10) % 3 === 0)) && (!car || (i / 10) % 2)) for (let j = 0; j < 10; j++) o.push(b.data[i + j]);
    S.was.push([b, b.data]); b.data = new Float32Array(o);
  };
  // another time while standing in the street: the passers-by change their clothes, one picture a frame
  X.dress = () => {
    if (!S) return;
    want.forEach((key, i) => { if (/^p\d\d$/.test(key)) queue.push([i, () => person(looks()[Number(key[1])], Number(key[1]) % 2 === 1, Number(key[2]))]); });
  };
  // now: people walk on while `live` -> did anything move
  X.step = (dt, live, eye) => {
    if (!S) return false;
    if (queue.length) paintOne();
    if (live) clock += dt / 1000;
    if (!(dirty || live) || (live && !dirty && clock - shownAt < 0.03)) return false;
    dirty = false; shownAt = clock;
    const w = S.way, len = w.P.length * w.step, o = [], put = (x, y, z, s, q, flip) => { if (q.pic >= 0 && S.ready.has(q.pic)) o.push([Math.hypot(x - eye[0], y - eye[1]), [x, y, z, s, s, q.pic, q.n ? q.n[0] : 0, q.n ? q.n[1] : 0, flip ? 1 : 0, q.glow || 0, q.foot || 0, q.near || 3.4]]); };
    for (const q of S.fixed) put(q.x, q.y, q.z, q.s, q, q.flip);
    for (const q of S.pass) {
      const at = (((q.at + q.v * clock) % len) + len) % len, i = at / w.step, j = Math.floor(i), a = w.half[j] + 1.5, b = Math.max(a, w.wall[j] - 1.9), p = w.spot(i, q.far ? -(w.half[j] + 1.6) : a + (b - a) * q.lane), step = Math.floor(clock * 2.6 + q.t) % 2;
      if (p && Math.hypot(p[0] - eye[0], p[1] - eye[1]) > 2.6) put(p[0], p[1], 0.03 * step, 1.85, { pic: q.pic[step], foot: 0.42 }, step);
    }
    o.sort((a, b) => a[0] - b[0]);
    X.list = o.filter((q) => q[0] < 160);
    S.n = X.list.length;
    if (!S.b) S.b = E.gl.createBuffer();
    E.gl.bindBuffer(E.gl.ARRAY_BUFFER, S.b); E.gl.bufferData(E.gl.ARRAY_BUFFER, new Float32Array(X.list.flatMap((q) => q[1])), E.gl.DYNAMIC_DRAW);
    E.cards = { b: S.b, n: S.n, tex: S.tex };
    return true;
  };
  X.busy = () => !!S && queue.length > 0;
  X.end = () => {
    const s = S;
    S = null; queue = []; want = []; X.list = []; files.clear();
    E.cards = null; E.flat = null;
    if (!s || !E.gl) { E.roads = null; return; }
    for (const [b, d] of s.was) b.data = d;
    E.gl.deleteTexture(s.tex);
    if (s.b) E.gl.deleteBuffer(s.b);
    if (E.roads) { E.gl.deleteBuffer(E.roads.b); E.gl.deleteVertexArray(E.roads.vao); }
    E.roads = null; E.gather = null;
  };
})();
