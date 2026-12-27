/* Teselo 1.9.0 «Ciudad»: the miniature city. The ground (streets, pavements, crossings, parks, gardens, soft shadows) and every
 * building with volume (two or three wall tones by one light, windows, shops, roofs with their terraces, tanks and chimneys).
 *
 * The data (city/<id>.js, © OpenStreetMap contributors) has the outline and the height of each building and which block it
 * belongs to. Its real ground is M.C.G (city/<id>.g.js or inside a town's JSON; the shape: gamekit-api/app/city_ground.py):
 * streets with their width and name, parks, water, squares, railway. A city without it: a street is what lies between two
 * blocks, and where no block stands within 11 m of a point the ground is green; no water, nobody told us where it is. With or
 * without: a block's own inner courtyard is a garden (with them a paved yard: only what the data calls green is green). HQ: city.map.ground (core.js).
 *
 * Speed: the camera only slides and scales on the map, so core.js keeps the painted city as a picture and this file runs
 * once per picture. The ground is a dozen Path2D in world metres drawn through the ground plane's own transform (the
 * browser walks the points, not this script). A wall's windows are ONE filled rectangle: a small tile repeated by a pattern,
 * laid on the wall by a transform. Roof things, trees, cars and people are cells of one sheet (sprites), painted once an
 * hour. API: M.scape (end of file). It reads M.look (colours of the hour) and M.props (the streets it finds). */
(function () {
  'use strict';
  const M = window.M;
  if (!M) return;
  const SC = M.scape = {};
  const L = () => M.look;
  const OLD = !!M.old, MID = M.tier === 'mid';   // core.js: the map of 1.8.1 (end of file) | fewer things on a middling phone
  const R0 = 0.62, T0 = 0.92, C0 = Math.cos(R0), S0 = Math.sin(R0), CT0 = Math.cos(T0), ST0 = Math.sin(T0);   // the map's own view (core.js cam)
  const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };

  /* ---------------------------------------------------------------- the hour's colours ---------------------------- */
  // [day, golden hour, night, how much snow lies on it]
  const PAL = {
    grass: ['#a5d679', '#cfd268', '#2d6e6c', 0.8], grassD: ['#93c968', '#bec45a', '#286362', 0.8], grassL: ['#b9e28f', '#e2dd7c', '#378077', 0.8],
    road: ['#b4b2c0', '#cda59d', '#3b4d80', 0.25], kerb: ['#8d8aa0', '#a57f80', '#2a3966', 0.2],
    pave: ['#f6ead1', '#ffdca8', '#7282b2', 0.7], paveD: ['#dccba7', '#e8b67c', '#56659a', 0.6],
    plaza: ['#ecd6ad', '#f0c08a', '#66769f', 0.6], water: ['#62c3e6', '#7fbccb', '#1f4a86', 0.15], shore: ['#e2f7fc', '#ffe6c4', '#6f95d0', 0.3], rail: ['#a8957f', '#a97f66', '#36456f', 0.5],
    sand: ['#f4dc9c', '#f6c585', '#6d7598', 0.4],
    mark: ['#ffffff', '#fff2e2', '#a9b9e6', 0], garden: ['#9ed073', '#c9cb62', '#2f716a', 0.8],
    yard: ['#e3d3b4', '#eabf92', '#5b699a', 0.7], yardD: ['#d6c39f', '#dcab7c', '#4f5d8c', 0.6],
  };
  const DEEP = '#10173a', DOWN = 0.42;   // by night the streets go down into the dark as those of Inicio do (game/street-scene.js, the same two)
  const HUE = {};                       // PAL at this hour
  let skinKey = null;
  // idle houses: [wall, roof] by turns. Sand and clay, quiet: the players' blocks are the colour of this city
  const IDLE = [['#f3e3c3', '#dc9a74'], ['#ecd9b6', '#e6cfa4'], ['#f7ead0', '#d28d6b'], ['#e9d3ac', '#dfc597'], ['#f1dfc0', '#e2a983'], ['#f5e7cc', '#ead8b2']];
  let idle = [];
  const freeOf = new Map(), tones = new Map();
  function skin() {
    const look = L(), th = look.th, wx = (look.wx && look.wx.kind) || '', key = th.key + wx;
    if (key === skinKey) return;
    skinKey = key;
    const d = 1 - (1 - th.d) * (1 - 0.65 * th.g), g = th.g, snow = wx === 'snow' ? 1 : 0, grey = { cloud: 0.1, rain: 0.2, storm: 0.26, fog: 0.16 }[wx] || 0;
    for (const n of Object.keys(PAL)) {
      const p = PAL[n];
      let c = look.mix(look.mix(p[0], p[1], g * 0.9), p[2], 1 - d);
      c = look.mix(c, DEEP, DOWN * (1 - d));
      if (snow) c = look.mix(c, d > 0.5 ? '#f6fbff' : '#8fa6cf', p[3]);
      HUE[n] = look.mix(c, d > 0.5 ? '#8f9db0' : '#22304f', grey);
    }
    tones.clear(); freeOf.clear();
    const sleep = (c, n) => look.mix(look.tint(c), n, 0.72 * (1 - d));   // the houses nobody plays, as dark at night as in real light
    idle = IDLE.map(([w, r]) => ({ w: toneOf(sleep(w, '#4a4460'), 0), roof: sleep(r, '#373450') }));
    for (const i of idle) { i.hipL = look.mix(i.roof, '#ffffff', 0.16); i.hipD = look.dark(i.roof, 0.82); i.rim = look.mix(i.w.base, '#ffffff', 0.5 - 0.3 * (1 - d)); }
  }
  /* one colour as a building: four wall tones by the light (upper left), the roof, its sunken floor and its light edge */
  const SHADE = [0.97, 0.87, 0.74, 0.64];
  // v: a shade of its own for a house in a street of one colour (1 lighter, -1 darker)
  function toneOf(col, v) {
    const k = col + v;
    let t = tones.get(k);
    if (t) return t;
    const look = L();
    let c = col;
    if (v > 0) c = look.mix(col, '#ffffff', 0.1); else if (v < 0) c = look.dark(col, 0.92);
    t = { base: c, wall: SHADE.map((s) => look.dark(c, s)), roof: look.mix(c, '#ffffff', 0.16), floor: look.mix(c, '#ffffff', 0.04), rim: look.mix(c, '#ffffff', 0.55) };
    if (tones.size > 400) tones.clear();
    tones.set(k, t);
    return t;
  }
  // a block to win: bright cream, each building with a breath of the colour it will take
  function freeTone(b) {
    const c = b.c0 || b.c || '#ffffff';
    let t = freeOf.get(c);
    if (t) return t;
    const look = L(), dark = 1 - look.th.d;   // L10 I6: at night a pale house among the others, never a white one: the values of the city in real light (light/sky.js NIGHT)
    const lit = (x, n, u) => look.mix(look.tintLit(x), n, u * dark), wall = lit(look.mix('#f8ecd6', c, 0.06), '#8a7a80', 0.72), top = lit(look.mix('#f6ebd6', c, 0.24), '#5f6384', 0.84);
    t = { ...toneOf(wall, 0), roof: top, floor: look.mix(top, '#ffffff', 0.22 - 0.16 * dark), rim: look.mix(top, '#ffffff', 0.6 - 0.36 * dark) };
    freeOf.set(c, t);
    return t;
  }

  /* ---------------------------------------------------------------- the camera, once per picture ------------------- */
  const A = { al: 1, ax: 1, ay: 0, bx: 0, by: 1, ex: 0, ey: 0, hz: 1, z: 1, q: 1, fl: 1, map: true, near: 1, W: 0, H: 0 };
  // core.js calls it before it paints: q = canvas pixels per screen px
  SC.aim = (q) => {
    const cam = M.cam, c = Math.cos(cam.r), s = Math.sin(cam.r), ct = Math.cos(cam.t), st = Math.sin(cam.t), z = cam.z;
    A.ax = c * z; A.bx = -s * z; A.ay = s * ct * z; A.by = c * ct * z; A.hz = st * z; A.z = z; A.q = q;
    A.ex = M.W / 2 - (cam.x * A.ax + cam.y * A.bx); A.ey = M.H * cam.cy - (cam.x * A.ay + cam.y * A.by);
    A.fl = st / ST0; A.map = Math.abs(cam.r - R0) < 1e-3 && Math.abs(cam.t - T0) < 1e-3;
    A.near = Math.max(0, 1 - 4 * (Math.abs(cam.r - R0) + Math.abs(cam.t - T0)));
    A.W = M.W; A.H = M.H;
    skin();
  };

  /* ---------------------------------------------------------------- the sheet of small things --------------------- *
   * Everything seen from the map's own angle, in metres: P(x, y, h) -> the cell's px. Two sizes: near and far */
  const CELL = { tree0: [9, 12], tree1: [9, 12], tree2: [9, 12], tree3: [9, 12], palm: [12, 14], cypress: [6, 13], bush: [6, 6], tank: [6, 8], chimney: [4, 6], ac: [5, 5], sky: [6, 6], deck: [13, 13],
    green: [11, 10], pool: [11, 10], solar: [9, 8], fountain: [15, 14], kiosk: [12, 13] };
  const PAINT = ['#ef5b4c', '#fff6e6', '#3f8fe0', '#ffc23d', '#3fbf8f'], DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const SHIRT = ['#ef5b4c', '#3f8fe0', '#ffc23d', '#3fbf8f', '#a77bf0', '#fff6e6'];
  for (let c = 0; c < 5; c++) for (let d = 0; d < 4; d++) CELL['car' + c + d] = [9, 8];
  for (let c = 0; c < 6; c++) CELL['man' + c] = [3, 5];
  const AT = {};                        // name -> [x, y, w, h] in metres on the sheet
  const SHEET = { w: 0, h: 0, near: null, far: null };
  const NEAR = 9, FAR = 3.5;            // px of a metre
  (function pack() {
    const W = 96;
    let x = 0, y = 0, row = 0;
    for (const n of Object.keys(CELL).sort((a, b) => CELL[b][1] - CELL[a][1])) {
      const [w, h] = CELL[n];
      if (x + w > W) { x = 0; y += row + 0.5; row = 0; }
      AT[n] = [x, y, w, h];
      x += w + 0.5; row = Math.max(row, h);
    }
    SHEET.w = W; SHEET.h = y + row;
  })();
  const pen = { g: null, ox: 0, oy: 0, k: 1 };
  // the foot of a thing stands in the middle of its cell, 2.4 m (or a quarter of a flat thing) over the cell's floor
  const footY = (n) => (['deck', 'green', 'pool', 'solar', 'fountain'].includes(n) ? CELL[n][1] * 0.6 : CELL[n][1] - Math.min(2.4, CELL[n][1] * 0.32));
  const at = (x, y, h) => [pen.ox + (x * C0 - y * S0) * pen.k, pen.oy + ((x * S0 + y * C0) * CT0 - (h || 0) * ST0) * pen.k];
  function poly(col, ...pts) {
    const g = pen.g;
    g.fillStyle = col;
    g.beginPath();
    for (const p of pts) { const q = at(p[0], p[1], p[2]); g.lineTo(q[0], q[1]); }   // the first lineTo of a path only moves
    g.closePath(); g.fill();
  }
  // a box: the wall that looks down-left has the light, the one that looks down-right is in shade
  function box([x0, y0, x1, y1], z0, z1, col, top) {
    const look = L();
    poly(look.dark(col, 0.92), [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]);
    poly(look.dark(col, 0.7), [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]);
    poly(top || look.mix(col, '#ffffff', 0.25), [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]);
  }
  function disc(col, x, y, h, r, flat) {
    const q = at(x, y, h), g = pen.g;
    g.fillStyle = col;
    g.beginPath(); g.ellipse(q[0], q[1], r * pen.k, r * pen.k * (flat ? CT0 : 1), 0, 0, 6.2832); g.fill();
  }
  function tube(col, x, y, z0, z1, r) {
    const look = L(), a = at(x, y, z0), b = at(x, y, z1), g = pen.g, w = r * pen.k, gr = g.createLinearGradient(a[0] - w, 0, a[0] + w, 0);
    gr.addColorStop(0, look.mix(col, '#ffffff', 0.25)); gr.addColorStop(0.45, col); gr.addColorStop(1, look.dark(col, 0.62));
    g.fillStyle = gr;
    g.beginPath(); g.ellipse(a[0], a[1], w, w * CT0, 0, 0, Math.PI); g.lineTo(b[0] - w, b[1]); g.ellipse(b[0], b[1], w, w * CT0, 0, Math.PI, 0, true); g.closePath(); g.fill();
  }
  const shadeAt = (x, y, rx, ry) => { const q = at(x, y, 0), g = pen.g; g.fillStyle = 'rgba(20,24,60,.2)'; g.beginPath(); g.ellipse(q[0] + rx * 0.3 * pen.k, q[1] + ry * 0.15 * pen.k, rx * pen.k, ry * pen.k, 0, 0, 6.2832); g.fill(); };
  // a round crown: dark below, light above left, a few leaves of light; fruit on the orange tree
  function crown(cols, h, r, fruit) {
    const [d, m, l] = cols;
    disc(d, 0, 0, h, r);
    disc(m, -0.35, -0.1, h + 0.55, r * 0.88);
    disc(l, -1.1, -0.35, h + 1.35, r * 0.52);
    const q = at(0, 0, h), g = pen.g;
    for (let i = 0; i < (fruit ? 9 : 0); i++) {
      const a = i * 2.4, u = r * 0.24 * Math.sqrt(i + 0.5) * pen.k;
      g.fillStyle = '#c95e12'; g.beginPath(); g.arc(q[0] + Math.cos(a) * u, q[1] + Math.sin(a) * u + 0.1 * pen.k, 0.44 * pen.k, 0, 6.2832); g.fill();
      g.fillStyle = '#ff9d2e'; g.beginPath(); g.arc(q[0] + Math.cos(a) * u - 0.06 * pen.k, q[1] + Math.sin(a) * u, 0.36 * pen.k, 0, 6.2832); g.fill();
    }
  }
  const GREEN = [['#3f8f4a', '#5cb457', '#8fd46d'], ['#4c9a3f', '#74bd49', '#aade6a'], ['#2f8357', '#45a868', '#7bcf86'], ['#3d8a3f', '#57ab4c', '#84cb62']];
  function trunk(h) { shadeAt(0, 0, 3, 1.7); box([-0.4, -0.4, 0.4, 0.4], 0, h, '#8a5a36'); }
  function palm() {
    const g = pen.g;
    shadeAt(0, 0, 3.2, 1.7);
    const a = at(0, 0, 0), b = at(0.4, 0, 9.4), k = pen.k;
    g.lineCap = 'round';
    for (const [col, w] of [['#8b6239', 1], ['#b98a55', 0.5]]) { g.strokeStyle = col; g.lineWidth = w * k; g.beginPath(); g.moveTo(a[0], a[1]); g.quadraticCurveTo(a[0] - 0.7 * k, (a[1] + b[1]) / 2, b[0], b[1]); g.stroke(); }
    for (let i = 0; i < 9; i++) {
      const t = i * 0.698 + 0.3, x = Math.cos(t), y = Math.sin(t) * 0.62;
      g.strokeStyle = y < 0 ? '#3d8d4c' : ['#5fbf55', '#4aa851'][i % 2];
      g.lineWidth = 1.15 * k;
      g.beginPath(); g.moveTo(b[0], b[1]); g.quadraticCurveTo(b[0] + x * 2.6 * k, b[1] + (y * 2.2 - 1.9) * k, b[0] + x * 4.6 * k, b[1] + (y * 3.6 + 0.9) * k); g.stroke();
    }
  }
  function deck() {
    box([-4, -3, 4, 3], 0, 0.35, '#cf9360', '#e5b07c');
    for (let y = -2; y < 3; y++) poly('rgba(120,70,30,.28)', [-4, y, 0.36], [4, y, 0.36], [4, y + 0.14, 0.36], [-4, y + 0.14, 0.36]);
    for (const [x, y] of [[-3.3, -2.3], [3.3, -2.3], [3.3, 2.3]]) { box([x - 0.5, y - 0.5, x + 0.5, y + 0.5], 0.35, 0.9, '#c96b45'); disc('#57ab4c', x, y, 1.5, 0.75); disc('#8fd46d', x - 0.2, y, 1.8, 0.4); }
    box([-1.7, -0.4, -0.6, 1.7], 0.35, 0.8, '#fff6e6'); box([1.2, -0.4, 2.3, 1.7], 0.35, 0.8, '#fff6e6');
    parasol(0.2, 0, 4.2, 2.6, '#ef5b4c');
  }
  function parasol(x, y, h, r, col) {
    box([x - 0.1, y - 0.1, x + 0.1, y + 0.1], 0.3, h, '#f5e7cc');
    for (let i = 0; i < 8; i++) {
      const a = i * 0.7854, b = a + 0.7854, cloth = Math.cos(a + 0.4 - 2.4) > -0.2 ? col : L().dark(col, 0.84);
      poly(i % 2 ? '#fff9ee' : cloth, [x, y, h + 0.7], [x + Math.cos(a) * r, y + Math.sin(a) * r, h - 0.5], [x + Math.cos(b) * r, y + Math.sin(b) * r, h - 0.5]);
    }
  }
  function car(col, d) {
    const [x, y] = DIRS[d], al = 2.7, w = 1.25, X = x ? al : w, Y = y ? al : w, cx = -x * 0.3, cy = -y * 0.3, hx = x ? 1.5 : 1.02, hy = y ? 1.5 : 1.02;
    shadeAt(0, 0, 2.9, 1.7);
    box([-X, -Y, X, Y], 0.25, 1.35, col);
    box([cx - hx, cy - hy, cx + hx, cy + hy], 1.35, 2.35, '#4b6286', L().mix(col, '#ffffff', 0.12));
    lights(x, y, al, w);
  }
  function lights(x, y, al, w) {
    const near = x + y > 0 ? 1 : -1;      // the end we see: its headlamps when it comes, its tail lamps when it goes
    for (const s of [-w * 0.62, w * 0.62]) disc(near > 0 ? '#fff3b8' : '#ff5340', x * al * near + (y ? s : 0), y * al * near + (x ? s : 0), 0.95, 0.3);
  }
  function man(col) {
    shadeAt(0, 0, 0.8, 0.45);
    tube('#46506e', 0, 0, 0, 1.1, 0.34);
    tube(col, 0, 0, 0.9, 2.3, 0.48);
    disc('#5a3a26', 0, 0, 3, 0.52);
    disc('#f3c39b', 0.05, 0.1, 2.8, 0.44);
  }
  const DRAW = {
    tree0: () => { trunk(3.4); crown(GREEN[0], 5.2, 3.5); }, tree1: () => { trunk(3.2); crown(GREEN[1], 4.9, 3.2); }, tree2: () => { trunk(3.6); crown(GREEN[2], 5.4, 3.6); },
    tree3: () => { trunk(3.2); crown(GREEN[3], 5, 3.4, true); }, palm,
    cypress: () => { shadeAt(0, 0, 1.8, 1); const g = pen.g, q = at(0, 0, 5.4), k = pen.k; for (const [c, x, w, h] of [['#2f7a4b', 0, 1.7, 4.8], ['#459a58', -0.3, 1.2, 4.2], ['#79c274', -0.65, 0.5, 2.8]]) { g.fillStyle = c; g.beginPath(); g.ellipse(q[0] + x * k, q[1], w * k, h * k, 0, 0, 6.2832); g.fill(); } },
    bush: () => { shadeAt(0, 0, 1.9, 1); crown(GREEN[1], 1.3, 1.6); },
    tank: () => { shadeAt(0, 0, 2, 1.2); for (const [x, y] of [[-0.9, 0.9], [0.9, 0.9], [0.9, -0.9]]) box([x - 0.14, y - 0.14, x + 0.14, y + 0.14], 0, 1.4, '#7a6a5c');
      tube('#c98d55', 0, 0, 1.3, 4, 1.7); disc('#e3ad75', 0, 0, 4, 1.7, true); poly('#a5653b', [-1.85, 0.4, 4], [0, 1.85, 4], [1.85, -0.4, 4], [0, 0, 5.5]); poly('#c98257', [-1.85, 0.4, 4], [0, 1.85, 4], [0, 0, 5.5]); },
    chimney: () => { shadeAt(0.3, 0, 1.2, 0.7); box([-0.75, -0.6, 0.75, 0.6], 0, 2.6, '#d08060'); box([-0.95, -0.8, 0.95, 0.8], 2.6, 3, '#f1dcc0'); poly('#6d4333', [-0.45, -0.35, 3.01], [0.45, -0.35, 3.01], [0.45, 0.35, 3.01], [-0.45, 0.35, 3.01]); },
    ac: () => { shadeAt(0.2, 0, 1.5, 0.9); box([-1.25, -0.9, 1.25, 0.9], 0, 1.5, '#e9edf2'); disc('#9aa7b8', 0, 0, 1.52, 0.75, true); disc('#c9d2dd', 0, 0, 1.52, 0.35, true); },
    sky: () => { box([-1.9, -1.4, 1.9, 1.4], 0, 0.5, '#f5efe2'); poly('#a9dcf5', [-1.7, 1.2, 0.5], [1.7, 1.2, 0.5], [0, 0, 1.6]); poly('#5ea7d6', [1.7, -1.2, 0.5], [1.7, 1.2, 0.5], [0, 0, 1.6]); poly('#d5f0fb', [-1.7, -1.2, 0.5], [-1.7, 1.2, 0.5], [0, 0, 1.6]); },
    deck, green: () => { box([-3.5, -2.8, 3.5, 2.8], 0, 0.5, '#f1dfc0', '#86c95f'); poly('#a5dc7b', [-2.9, -2.2, 0.51], [0.4, -2.2, 0.51], [-0.8, 2.2, 0.51], [-2.9, 2.2, 0.51]); for (const [x, y, c] of [[-2.3, -1.6, 0], [2.4, -1.5, 2], [2.3, 1.6, 1], [-0.4, 0.2, 0]]) { disc(GREEN[c][0], x, y, 1.1, 0.95); disc(GREEN[c][2], x - 0.25, y - 0.1, 1.55, 0.5); } },
    pool: () => { box([-3.6, -2.7, 3.6, 2.7], 0, 0.4, '#fff6e6'); poly('#37b6e6', [-2.9, -2, 0.42], [2.9, -2, 0.42], [2.9, 2, 0.42], [-2.9, 2, 0.42]); poly('#8fdff7', [-2.9, -2, 0.43], [0.9, -2, 0.43], [-1.1, 2, 0.43], [-2.9, 2, 0.43]); box([1, -2.5, 2.1, -0.5], 0.4, 0.8, '#ef5b4c'); },
    solar: () => { for (const y of [-1.3, 0.9]) { poly('#24406f', [-2.7, y + 1.4, 0.3], [2.7, y + 1.4, 0.3], [2.7, y, 1.5], [-2.7, y, 1.5]); poly('#5c8fd6', [-2.5, y + 1.25, 0.45], [-0.2, y + 1.25, 0.45], [-0.2, y + 0.15, 1.42], [-2.5, y + 0.15, 1.42]); poly('#4376bd', [0.1, y + 1.25, 0.45], [2.5, y + 1.25, 0.45], [2.5, y + 0.15, 1.42], [0.1, y + 0.15, 1.42]); } },
    fountain: () => { disc('#d3bd92', 0.2, 0.3, 0, 5.3, true); tube('#efdcb4', 0, 0, 0, 0.9, 4.8); disc('#fff4d8', 0, 0, 0.9, 4.8, true); disc('#46bfe8', 0, 0, 0.8, 4, true); disc('#8fe0f6', -0.8, -0.3, 0.8, 2.4, true); tube('#e9d3a6', 0, 0, 0.6, 3, 0.55); disc('#fff4d8', 0, 0, 3, 1.7, true); disc('#8fe0f6', 0, 0, 3.15, 1.25, true); disc('#ffffff', 0, 0, 3.9, 0.55); disc('#e4f8ff', -0.7, 0.4, 3.3, 0.35); disc('#e4f8ff', 0.7, 0.2, 3.3, 0.35); },
    kiosk: () => { shadeAt(0, 0, 4.2, 2.4); tube('#fff1d6', 0, 0, 0, 3.2, 2.5); tube('#ef5b4c', 0, 0, 1.6, 2.1, 2.6); parasol(0, 0, 4.4, 4, '#1f9d84'); disc('#ffc23d', 0, 0, 5.4, 0.45); },
  };
  for (let c = 0; c < 5; c++) for (let d = 0; d < 4; d++) DRAW['car' + c + d] = () => car(PAINT[c], d);
  for (let c = 0; c < 6; c++) DRAW['man' + c] = () => man(SHIRT[c]);
  function penAt(n) { const [x, y, w] = AT[n]; pen.ox = (x + w / 2) * pen.k; pen.oy = (y + footY(n)) * pen.k; }
  // painted a few things at a time (warm); the sheet of the hour before serves until the new one is whole
  function* sheetAt(k) {
    const cv = canvas(SHEET.w * k, SHEET.h * k), g = cv.getContext('2d'), look = L(), th = look.th;
    if (!g) return cv;
    let n = 0;
    for (const name of Object.keys(CELL)) { pen.g = g; pen.k = k; penAt(name); DRAW[name](); if ((++n & 3) === 0) yield; }
    pen.g = g; pen.k = k;
    // the hour over all of them at once
    g.globalCompositeOperation = 'source-atop';
    const wash = (col, a) => { g.globalAlpha = Math.max(0, a); g.fillStyle = col; g.fillRect(0, 0, cv.width, cv.height); };
    wash('#f2a96a', 0.2 * th.g * th.d); wash('#1b2f66', 0.42 * (1 - th.d) * (1 - 0.65 * th.g));
    if (look.wx && look.wx.kind === 'snow') wash('#f6fbff', 0.4);
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    for (let i = 0; i < 20 && th.winA > 0.05; i++) {   // the cars' lamps stay lit
      const c = Math.floor(i / 4), d = i % 4;
      penAt('car' + c + d);
      lights(DIRS[d][0], DIRS[d][1], 2.7, 1.25);
    }
    return cv;
  }
  /* a thing of the sheet with its foot at the screen point X, Y; k = its size (1 = life) */
  function sprite(g, n, X, Y, k) {
    const c = AT[n], z = A.z * k, far = z * A.q < FAR * 1.35, S = far ? FAR : NEAR, w = c[2] * z, h = c[3] * z;
    const x = X - w / 2, y = Y - footY(n) * z;
    if (!SHEET.near || x > A.W || y > A.H || x + w < 0 || y + h < 0) return;
    g.drawImage(far ? SHEET.far : SHEET.near, c[0] * S, c[1] * S, c[2] * S, c[3] * S, x, y, w, h);
  }
  SC.sprite = sprite;
  const sideOf = (v, a, b) => (v > 0 ? a : b);
  SC.carDir = (ux, uy) => (Math.abs(ux) > Math.abs(uy) ? sideOf(ux, 0, 1) : sideOf(uy, 2, 3));

  /* ---------------------------------------------------------------- walls: windows and shops as tiles -------------- */
  const LEVELS = [5, 8, 13, 21, 34, 56], TILE = new Map(), N = 4;   // N x N windows a tile; px of one window's cell
  const rnd = (a, b) => { let h = Math.imul(a + 0x9e37, 0x85ebca6b) ^ Math.imul(b + 0x79b9, 0xc2b2ae35); h ^= h >>> 13; h = Math.imul(h, 0x27d4eb2f); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  function tile(g, kind, px, lit) {
    const key = kind + px + ':' + lit;
    let p = TILE.get(key);
    if (p) return p;
    const cv = canvas(px * N, px * N), t = cv.getContext('2d');
    const one = kind === 'win' ? win : shop;
    for (let i = 0; i < N * N; i++) one(t, px, i % N, Math.floor(i / N), lit);
    p = g.createPattern(cv, 'repeat');
    TILE.set(key, p);
    return p;
  }
  function win(t, p, c, r, lit) {
    const x = c * p, y = r * p, day = lit < 0, w = Math.max(2, Math.round(p * 0.44)), h = Math.max(2, Math.round(p * 0.56)), X = x + Math.round((p - w) / 2), Y = y + Math.round(p * 0.2), e = Math.max(1, Math.round(p * 0.07));
    const on = lit > 0 && rnd(c + 5 * r, 7) * 100 < lit, [frame, glass, shine, bar] = day ? PANE.day : PANE.night;
    if (p > 7) { t.fillStyle = frame; t.fillRect(X - e, Y - e, w + 2 * e, h + 2 * e); }
    t.fillStyle = glass;
    if (on) t.fillStyle = rnd(c, r + 3) < 0.3 ? '#ffedb0' : '#ffd06a';
    t.fillRect(X, Y, w, h);
    if (p < 12) return;
    t.fillStyle = on ? 'rgba(255,250,220,.75)' : shine;
    t.beginPath(); t.moveTo(X, Y); t.lineTo(X + w * 0.75, Y); t.lineTo(X, Y + h * 0.6); t.fill();
    t.fillStyle = bar;
    t.fillRect(X + w / 2 - e / 2, Y, e, h);
    if (rnd(c, r) < 0.4) balcony(t, X, Y, w, h, e);
    else { t.fillStyle = 'rgba(60,40,40,.22)'; t.fillRect(X - e, Y + h + e, w + 2 * e, e); }
  }
  // a window's frame, its glass, the light on it, its middle bar
  const PANE = { day: ['rgba(255,252,240,.62)', 'rgba(52,88,138,.66)', 'rgba(200,232,255,.42)', 'rgba(255,252,240,.7)'], night: ['rgba(255,255,255,.13)', 'rgba(16,24,66,.5)', 'rgba(200,232,255,.14)', 'rgba(30,30,60,.35)'] };
  function balcony(t, X, Y, w, h, e) {
    t.fillStyle = 'rgba(74,52,60,.5)';
    t.fillRect(X - 2 * e, Y + h * 0.62, w + 4 * e, e);
    for (let i = 0; i < 5; i++) t.fillRect(X - 2 * e + i * (w + 3 * e) / 4, Y + h * 0.62, e, h * 0.38 + e);
  }
  const CLOTH = ['#ef5b4c', '#1f9d84', '#ffb938', '#3f8fe0'];
  function shop(t, p, c, r, lit) {
    const x = c * p, y = r * p, e = Math.max(1, Math.round(p * 0.08)), top = y + p * 0.24, col = CLOTH[(c + r * 2) % 4];
    if (lit < 0) t.fillStyle = 'rgba(62,98,146,.72)'; else t.fillStyle = rnd(c, r + 11) < 0.7 ? '#ffd98a' : 'rgba(18,26,70,.6)';
    t.fillRect(x + e, top, p - 2 * e, p * 0.7);
    if (p > 12) { t.fillStyle = lit < 0 ? 'rgba(220,242,255,.4)' : 'rgba(255,255,255,.3)'; t.fillRect(x + e * 2, top + p * 0.3, p * 0.22, p * 0.3); }
    if ((c + r) % 3 === 0) { t.fillStyle = 'rgba(96,58,38,.85)'; t.fillRect(x + p * 0.34, top + p * 0.12, p * 0.32, p * 0.58); return; }
    const n = p > 12 ? 5 : 3, w = (p - e) / n;   // the striped awning
    for (let i = 0; i < n; i++) { t.fillStyle = i % 2 ? '#fff8ea' : col; t.fillRect(x + e / 2 + i * w, y + p * 0.12, w + 0.3, p * 0.32); }
    t.fillStyle = 'rgba(30,20,50,.22)'; t.fillRect(x + e, y + p * 0.44, p - 2 * e, p * 0.09);
  }
  const level = (px) => LEVELS.find((l) => l > px * 0.82) || LEVELS[LEVELS.length - 1];
  /* whole facades, FW windows by FH floors, painted once for each size and light: a wall is one piece of one of them (it was two
     patterns, each with its own transform, and twice that at dusk) */
  const FW = 20, FH = 16, FAC = new Map();
  function facade(p, lit, shops) {
    const a = Math.round(L().th.winA * 10) / 10, key = p + ':' + (a ? lit : -1) + ':' + (shops ? 1 : 0) + ':' + a;
    let c = FAC.get(key);
    if (c) return c;
    c = canvas(FW * p, FH * p);
    const t = c.getContext('2d'), up = FH - (shops ? 1 : 0);
    for (const [al, on] of [[1 - a, -1], [a, lit]]) {
      if (al < 0.05) continue;
      t.globalAlpha = al;
      t.fillStyle = tile(t, 'win', p, on); t.fillRect(0, 0, FW * p, up * p);
      if (shops) { t.fillStyle = tile(t, 'shop', p, on); t.fillRect(0, up * p, FW * p, p); }
    }
    if (FAC.size > 24) FAC.clear();
    FAC.set(key, c);
    return c;
  }
  const SEEN = MID ? 5 : 3.4;           // canvas px of a window's column: under it a wall goes without, nobody could count them
  /* the windows of the wall s0 -> s1 (screen px at its foot) of H px: floors rows by cols columns; shops = its last row are shops */
  function dressWall(g, s0, s1, H, { cols, fls, id, lit, shops }) {
    const l = s0[0] < s1[0] ? s0 : s1, r = l === s0 ? s1 : s0, dx = r[0] - l[0], dy = r[1] - l[1], q = A.q, cw = dx / cols;
    if (cw * q < SEEN) return;
    const p = level(Math.min(H / fls, cw * 1.25) * q), rows = Math.min(FH, fls), im = facade(p, lit, shops);
    const v = shops ? FH - rows : Math.min((id >> 2) & 3, FH - rows), ky = H / (rows * p);
    for (let at = 0; at < cols; at += FW) {   // a wall longer than a facade takes two
      const n = Math.min(FW, cols - at), u = Math.min(id & 3, FW - n), w = n * p, k = 1 / (cols * p), x = l[0] + dx * at / cols, y = l[1] + dy * at / cols;
      g.setTransform(q * dx * k, q * dy * k, 0, q * ky, q * x, q * (y - H));
      g.drawImage(im, u * p, v * p, w, rows * p, 0, 0, w, rows * p);
    }
    g.setTransform(q, 0, 0, q, 0, 0);
  }

  /* ---------------------------------------------------------------- what a building is, worked out once ------------ */
  function areaOf(p) {
    let a = 0;
    for (let i = 1; i < p.length; i++) a += p[i - 1][0] * p[i][1] - p[i][0] * p[i - 1][1];
    return a / 2;
  }
  function inside(p, x, y) {
    let c = false;
    for (let i = 1; i < p.length; i++) {
      const a = p[i - 1], b = p[i];
      if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c;
    }
    return c;
  }
  function edgeDist(p, x, y) {
    let d = 1e9;
    for (let i = 1; i < p.length; i++) {
      const ax = p[i - 1][0], ay = p[i - 1][1], ux = p[i][0] - ax, uy = p[i][1] - ay, u = Math.max(0, Math.min(1, ((x - ax) * ux + (y - ay) * uy) / (ux * ux + uy * uy || 1)));
      d = Math.min(d, Math.hypot(x - ax - ux * u, y - ay - uy * u));
    }
    return d;
  }
  // the ring p moved inwards by d metres; null when it would fold over itself
  function inset(p, d) {
    const n = p.length - 1, out = [], sg = areaOf(p) > 0 ? 1 : -1;
    for (let i = 0; i < n; i++) {
      const a = p[(i + n - 1) % n], b = p[i], c = p[(i + 1) % n];
      const l1 = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, l2 = Math.hypot(c[0] - b[0], c[1] - b[1]) || 1;
      const nx1 = -(b[1] - a[1]) / l1 * sg, ny1 = (b[0] - a[0]) / l1 * sg, nx2 = -(c[1] - b[1]) / l2 * sg, ny2 = (c[0] - b[0]) / l2 * sg;
      const k = d / Math.max(0.35, 1 + nx1 * nx2 + ny1 * ny2);
      out.push([b[0] + (nx1 + nx2) * k, b[1] + (ny1 + ny2) * k]);
    }
    out.push(out[0]);
    for (let i = 1; i <= n; i++) if ((out[i][0] - out[i - 1][0]) * (p[i][0] - p[i - 1][0]) + (out[i][1] - out[i - 1][1]) * (p[i][1] - p[i - 1][1]) < 0) return null;
    return areaOf(out) * sg > 0 ? out : null;
  }
  SC.inset = inset;
  // four tones by where a wall looks: the light stands at the upper left of the map
  function toneClass(nx, ny) { const v = nx * C0 - ny * S0; return [-0.3, 0.12, 0.5].filter((x) => v >= x).length; }
  // the box around the outline along its longest wall -> centre, axis, half sizes, how much of the box it fills
  function fit(p) {
    let bl = 0, ux = 1, uy = 0;
    for (let i = 1; i < p.length; i++) { const x = p[i][0] - p[i - 1][0], y = p[i][1] - p[i - 1][1], l = Math.hypot(x, y); if (l > bl) { bl = l; ux = x / l; uy = y / l; } }
    let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9;
    for (const q of p) { const a = q[0] * ux + q[1] * uy, b = -q[0] * uy + q[1] * ux; a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b); }
    let ha = (a1 - a0) / 2, hb = (b1 - b0) / 2;
    const ca = (a0 + a1) / 2, cb = (b0 + b1) / 2, x = ca * ux - cb * uy, y = ca * uy + cb * ux, full = Math.abs(areaOf(p)) / (4 * ha * hb || 1);
    if (hb > ha) { [ha, hb] = [hb, ha]; [ux, uy] = [-uy, ux]; }
    return { x, y, ux, uy, ha, hb, full };
  }
  /* a hipped roof over a house that is nearly a rectangle: corners c0..c3 and the ridge r0, r1 */
  function hipOf(f) {
    if (f.full < 0.84 || f.hb < 2 || f.hb > 11) return null;
    const { x, y, ux, uy, ha, hb } = f, c = (a, b) => [x + ux * a - uy * b, y + uy * a + ux * b], e = 0.5, r = Math.max(0, ha - hb * 0.9);
    const cs = [c(-ha - e, -hb - e), c(ha + e, -hb - e), c(ha + e, hb + e), c(-ha - e, hb + e)], rs = [c(-r, 0), c(r, 0)];
    // the faces, far ones first; each with the way it looks
    const faces = [[cs[0], cs[1], rs[1], rs[0], uy, -ux], [cs[1], cs[2], rs[1], rs[1], ux, uy], [cs[2], cs[3], rs[0], rs[1], -uy, ux], [cs[3], cs[0], rs[0], rs[0], -ux, -uy]]
      .map((q) => ({ p: q.slice(0, 4), lit: q[4] * C0 - q[5] * S0 < 0.1, d: q[4] * S0 + q[5] * C0 })).sort((a, b) => a.d - b.d);
    return { faces, up: Math.min(4.6, hb * 0.62) };
  }
  const THINGS = [['deck', 4.6], ['green', 4.1], ['solar', 3.4], ['tank', 2.1], ['sky', 2.2], ['ac', 1.7], ['chimney', 1.3]];
  function wantOn(area) {
    if (area > 620) return 3 + Math.min(3, Math.floor(area / 900));
    if (area > 260) return 2;
    return area < 55 ? 0 : 1;
  }
  // the things on a flat roof: how many by its size, each where it fits
  function thingsOf(b, area, id) {
    const out = [];
    const want = wantOn(area);
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (const q of b.p) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
    for (let t = 0; t < 26 && out.length < want; t++) {
      const x = x0 + (x1 - x0) * rnd(id, t * 2), y = y0 + (y1 - y0) * rnd(id, t * 2 + 1);
      if (!inside(b.p, x, y)) continue;
      const room = Math.min(edgeDist(b.p, x, y) - 1, ...out.map((o) => Math.hypot(o.x - x, o.y - y) - o.r));
      const fits = THINGS.filter((q) => q[1] <= room && !out.some((o) => o.n === q[0]));
      if (!fits.length) continue;
      const q = fits[Math.floor(rnd(id, t + 90) * Math.min(4, fits.length))];
      out.push({ n: q[0], x, y, r: q[1] });
    }
    return out.sort((a, c) => (a.x * S0 + a.y * C0) - (c.x * S0 + c.y * C0));
  }
  function workOut(b) {
    const p = b.p, n = p.length, a = areaOf(p), sg = a > 0 ? 1 : -1, id = Math.trunc(Math.abs(b.m[0] * 7.3 + b.m[1] * 13.1)) + n, tc = new Uint8Array(n), len = new Float32Array(n);
    for (let i = 1; i < n; i++) {
      const x = p[i][0] - p[i - 1][0], y = p[i][1] - p[i - 1][1], l = Math.hypot(x, y) || 1;
      tc[i] = toneClass(y / l * sg, -x / l * sg); len[i] = l;
    }
    const area = Math.abs(a), r = { id, sg, tc, len, area, v: [0, 1, -1][id % 3], in: area > 70 && !b.cut ? inset(p, Math.min(1.5, Math.sqrt(area) * 0.09)) : null, hip: null, things: null };
    r.it = r.in ? r.in.map(() => [0, 0]) : null;
    if (area < 900 && !b.cut) r.hip = hipOf(fit(p));
    b.rt = r; b.sg = sg;
    return r;
  }
  /* two houses that share a wall (the map has it twice, once each way): nobody sees it unless its neighbour is lower */
  const wallKey = (p, q) => p[0] + ' ' + p[1] + ' ' + q[0] + ' ' + q[1];
  const covers = (o, b) => !!o && o !== b && o.k === b.k && o.h >= b.h - 0.1;
  function* partyTurns(C) {
    const at2 = new Map(), all = C.B.filter((b) => b && b.k);
    let n = 0;
    for (const b of all) { for (let i = 1; i < b.p.length; i++) at2.set(wallKey(b.p[i - 1], b.p[i]), b); if ((++n & 31) === 0) yield; }
    for (const b of all) { b.pw = Uint8Array.from(b.p, (q, i) => (i && covers(at2.get(wallKey(q, b.p[i - 1])), b) ? 1 : 0)); if ((++n & 31) === 0) yield; }
  }
  const HO = window.TzHouses, all = (k) => (HO ? HO.of(k) : k.b || []);   // every house of a block, the ones round a courtyard too
  /* the data has some blocks as one outline without its houses (b.s): lots of ~20 m around a courtyard, on the same outline */
  const plain = (k) => (k.b || []).length === 1 && !k.lm && !(k.names && k.names.length);
  // the houses that take the place of this outline, or null: it is a house itself
  function lotsOf(k, b) {
    const area = b && b.p && !b.more && !b.cut ? Math.abs(areaOf(b.p)) : 0;   // a house round its courtyard is one already (houses.js)
    return area >= 1100 && (b.s || (plain(k) && area > 4200)) ? splitOne(b, area) : null;
  }
  function lots(C) {
    for (const k of C.K) {
      const given = k.b ? k.b.length : 0;   // the list grows with the new houses
      for (let i = 0; i < given; i++) {
        const bi = k.b[i], l = lotsOf(k, C.B[bi]);
        if (!l) continue;
        C.B[bi] = l[0];
        for (const x of l.slice(1)) k.b.push(C.B.push(x) - 1);
      }
    }
  }
  function tidy(p, step) {   // corners that are no corners, and steps under `step` m, only make crooked lots
    const o = [];
    for (let i = 0; i < p.length - 1; i++) if (!o.length || Math.hypot(p[i][0] - o[o.length - 1][0], p[i][1] - o[o.length - 1][1]) > step) o.push(p[i]);
    const q = o.filter((b, i) => { const a = o[(i + o.length - 1) % o.length], c = o[(i + 1) % o.length]; return Math.abs((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])) > 0.12 * Math.hypot(b[0] - a[0], b[1] - a[1]) * Math.hypot(c[0] - b[0], c[1] - b[1]); });
    if (q.length < 3) return null;
    q.push(q[0]);
    return q;
  }
  const mix = (a, c, u) => [a[0] + (c[0] - a[0]) * u, a[1] + (c[1] - a[1]) * u];
  // the outline and the line of its courtyard, for the deepest houses that fit: a small step in the outline is evened out
  // before the houses are made thin
  function court(b, area) {
    const ways = [6, 14, 20].map((step) => tidy(b.p, step)).filter((t) => t && Math.abs(Math.abs(areaOf(t)) - area) < area * 0.16);
    for (let d = Math.min(33, Math.sqrt(area) * 0.3); d > 7; d *= 0.8) {
      for (const p of ways) { const inn = inset(p, d); if (inn) return [p, inn]; }
    }
    return null;
  }
  function splitOne(b, area) {
    const way = court(b, area);
    if (!way) return null;
    const out = [], [p, inn] = way;
    for (let i = 1; i < p.length; i++) {
      const l = Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]), n = Math.max(1, Math.round(l / 21));
      for (let j = 0; j < n; j++) {
        const a = mix(p[i - 1], p[i], j / n), c = mix(p[i - 1], p[i], (j + 1) / n), d = mix(inn[i - 1], inn[i], (j + 1) / n), e = mix(inn[i - 1], inn[i], j / n);
        out.push({ h: Math.round(b.h * (0.8 + 0.4 * rnd(i * 31 + j, Math.round(b.p[0][0]))) * 10) / 10, p: [a, c, d, e, a] });
      }
    }
    return out.length > 2 ? out : null;
  }
  const once = (f, name) => (C) => { try { if (!OLD) f(C); } catch (e) { M.report('scape:' + name, e); } };
  SC.lots = once(lots, 'lots');
  SC.prep = (C) => { for (const x of SC.prepTurns(C)) void x; };
  // a little at each step (core.js prep)
  SC.prepTurns = function* (C) { try { if (!OLD) yield* partyTurns(C); } catch (e) { M.report('scape:walls', e); } };

  /* ---------------------------------------------------------------- one building ----------------------------------- */
  // kind: 0 nobody can play it, 1 to win, 2 another player's, 3 mine
  const LIT = [26, 34, 48, 66];
  const up = (kind) => Math.max(M.clock ? M.clock.awake()[0] : 1, kind === 3 ? 0.35 : 0);   // how many are still up at this hour; in the player's houses always some
  function look3(b, st) {
    if (st.col) return toneOf(st.col, (b.rt || workOut(b)).v);
    if (st.mine && b.c) return toneOf(b.c, 0);
    return b.k.pc ? freeTone(b) : null;
  }
  const VIS = new Int16Array(4096);
  function points(b, h) {
    const p = b.p, n = p.length, s = b.ss || (b.ss = p.map(() => [0, 0])), t = b.st || (b.st = p.map(() => [0, 0])), H = h * A.hz;
    for (let i = 0; i < n; i++) {
      const x = p[i][0], y = p[i][1], X = x * A.ax + y * A.bx + A.ex, Y = x * A.ay + y * A.by + A.ey;
      s[i][0] = X; s[i][1] = Y; t[i][0] = X; t[i][1] = Y - H;
    }
    return H;
  }
  // the edge of a roof; a courtyard's too, never the line that joins it to the outer wall (houses.js b.cut)
  function edge(g, b, t) {
    const l = b.cut && HO ? HO.sides(b) : null;
    if (!l) { ring(g, t); return; }
    g.beginPath();
    for (const i of l) { g.moveTo(t[i - 1][0], t[i - 1][1]); g.lineTo(t[i][0], t[i][1]); }
  }
  function ring(g, t) {
    g.beginPath(); g.moveTo(t[0][0], t[0][1]);
    for (let i = 1; i < t.length; i++) g.lineTo(t[i][0], t[i][1]);
    g.closePath();
  }
  const PARTS = [2, 0], WHOLE = [0];    // the walls of a courtyard are painted before the outer ones, which stand in front of them
  const partsOf = (b) => (b.cut ? PARTS : WHOLE);
  // rising = its neighbours are not at its height now: every wall counts
  SC.bld = (g, b, f, st, rising) => {
    const h = b.h * f, H = points(b, h), ga = g.globalAlpha;
    if (!b.rt) workOut(b);
    if (ga > 0.01) {
      if (OLD) house181(g, b, H, st);
      else house(g, b, h, H, st, rising);
      g.globalAlpha = ga;
    }
    if (M.bldAfter) M.bldAfter(g, b, b.ss, b.st);
  };
  // the houses in the courtyard of b: after its walls, under the edge of its roof
  function held(b) { if (b.holds && M.drawHeld) for (const x of b.holds) M.drawHeld(x); }
  function kindOf(b, st) {
    if (st.mine) return 3;
    if (st.owner) return 2;
    return b.k.pc ? 1 : 0;
  }
  // by night the blocks of others go down (a phone without façades has them in one colour), and theirs keeps its own
  function asleep(t, k) {
    if (k < 0.05) return t;
    const to = (c) => L().mix(c, '#2f2c44', 0.6 * k);
    return { ...t, base: to(t.base), wall: t.wall.map(to), roof: to(t.roof), floor: to(t.floor), rim: to(t.rim) };
  }
  function house(g, b, h, H, st, rising) {
    const kind = kindOf(b, st);
    if ((kind > 1 || b.k.lm) && H > 0.4 && facesOn()) { faced(g, b, h, H, st, kind, rising); return; }
    const id = kind || st.col ? null : idle[b.rt.id % idle.length], down = !id && (kind === 2 || (b.k.lm && kind < 3)) ? L().th.winA : 0, tn = id ? id.w : asleep(look3(b, st), down);
    if (H > 0.4) walls(g, b, H, tn.wall, kind, rising);
    held(b);
    if (id) idleRoof(g, b, id, h); else flatRoof(g, b, b.st, tn, h, kind);
  }
  /* 1.9.0 the houses of the players' blocks and of the landmarks wear façades (game/facades.js): the ones their owner chose (shops.js: b.face),
     else the ones of this city; the quiet sand houses stay as they are */
  const FA = window.TzFacades;
  let faceT = -1e9, faceOk = false;
  function facesOn() {
    const now = performance.now();
    if (FA && FA.on && now - faceT > 1000) { faceT = now; faceOk = !OLD && FA.on(); }
    return faceOk;
  }
  function faced(g, b, h, H, st, kind, rising) {
    const R = b.rt, s = b.ss, l = partsOf(b).flatMap((w) => Array.from(VIS.subarray(0, facing(b, rising, w)))), face = ((kind === 3 || b.k.worn) && b.face) || FA.def((M.city && M.city.id) || (M.sv && M.sv.city) || '', R.id), hue = (kind === 3 && !st.col ? b.c : st.col) || R.id % 3;
    const dark = L().th.winA, mineLit = kind === 3 ? dark : 0, lit = rnd(R.id, 71) >= up(kind) && kind !== 3 ? 'none' : dark > 0.6 ? 'bright' : dark > 0.15 ? 'dim' : 'none', far = !A.map && A.z < 1.6, veil = dark > 0.05 ? 'rgba(18,22,74,' + (dark * 0.42).toFixed(2) + ')' : '';
    const quad = (i, c) => { g.fillStyle = c; g.beginPath(); g.moveTo(s[i - 1][0], s[i - 1][1]); g.lineTo(s[i][0], s[i][1]); g.lineTo(s[i][0], s[i][1] - H); g.lineTo(s[i - 1][0], s[i - 1][1] - H); g.closePath(); g.fill(); };
    let dim = lit === 'none' ? 1 : 0.5;          // of the night over a wall: less where the windows are lit, and least on theirs
    if (mineLit) dim = 0.95;
    const plain = far && mineLit ? L().mix(FA.tint(face, hue), '#ffb65c', 0.2 * mineLit) : '';
    for (const i of l) {
      const p = s[i - 1], z = s[i], sun = R.tc[i] < 2;
      if (far || H * A.q < 6) { quad(i, plain || FA.tint(face, hue)); if (!sun) quad(i, 'rgba(58,32,48,.3)'); } else FA.wall(g, p[0] < z[0] ? p : z, p[0] < z[0] ? z : p, H, { id: face, hue, m: R.len[i], hm: h, sun, lit });
      if (veil) quad(i, veil.replace(/[\d.]+\)$/, (v) => (Number.parseFloat(v) * dim).toFixed(2) + ')'));   // lit windows stay bright
    }
    held(b);
    FA.roof(g, s, H, { id: face, hue, iso: [A.ax, A.ay, A.bx, A.by], sides: b.cut && HO ? HO.sides(b) : null });
    // from afar whose it is, near its own tiles: the same step as in real light (light/engine.js uOwn)
    const whose = (L().owners && L().owners().col[b.k.i]) || hue, u = kind > 1 && typeof whose === 'string' ? Math.max(0, Math.min(1, (2.1 - A.z) / 0.95)) : 0, ga = g.globalAlpha;
    if (u > 0.02) { g.globalAlpha = ga * (kind === 3 ? 0.86 : 0.72) * u; g.fillStyle = L().mix(whose, mineLit ? '#93abc8' : '#ffffff', 0.12 + 0.5 * mineLit); ring(g, b.st); g.fill(); g.globalAlpha = ga; }
    if (dark > 0.05) { g.globalAlpha = ga * (kind === 3 ? 0.4 : 0.68) * dark; g.fillStyle = '#2f2c44'; ring(g, b.st); g.fill(); g.globalAlpha = ga; }   // by night the others go down, and theirs less: the brightest of the map, never in daylight
    if (veil && kind !== 3 && !far) { g.fillStyle = veil; ring(g, b.st); g.fill(); }
    if (kind && A.near > 0) roofTops(g, b, h, kind);
  }
  // the walls that look at us -> VIS; how many
  // part, only of a house round a courtyard: 2 = the walls of the courtyard, 0 = the outer ones
  function facing(b, rising, part) {
    const s = b.ss, sg = b.rt.sg, pw = rising ? null : b.pw, cut = b.cut;
    let m = 0;
    for (let i = 1; i < s.length; i++) { if ((!cut || cut[i] === part) && (s[i - 1][0] - s[i][0]) * sg > 0.02 && !(pw && pw[i])) VIS[m++] = i; }
    return m;
  }
  function walls(g, b, H, wall, kind, rising) { for (const w of partsOf(b)) wallsOf(g, b, H, wall, kind, facing(b, rising, w)); }
  function wallsOf(g, b, H, wall, kind, m) {
    const R = b.rt, s = b.ss, t = b.st;
    for (let c = 0; c < 4; c++) {
      g.fillStyle = wall[c];
      g.beginPath();
      for (let j = 0; j < m; j++) {
        const i = VIS[j];
        if (R.tc[i] !== c) continue;
        g.moveTo(s[i - 1][0], s[i - 1][1]); g.lineTo(s[i][0], s[i][1]); g.lineTo(t[i][0], t[i][1]); g.lineTo(t[i - 1][0], t[i - 1][1]); g.closePath();
      }
      g.fill();
    }
    if (H * A.q < 6 || (!A.map && (!kind || A.z < 1.6))) return;   // while the camera turns every frame is painted: from afar the houses go without
    const fls = Math.max(1, Math.min(24, Math.round(H / A.hz / 3.5)));
    for (let j = 0; j < m; j++) {
      const i = VIS[j], len = R.len[i];
      if (len > 3.6) dressWall(g, s[i - 1], s[i], H, { cols: Math.max(1, Math.round(len / 3.7)), fls, id: R.id + i, lit: Math.max(5, Math.round(LIT[kind] * up(kind) / 5) * 5), shops: kind > 1 && len > 6 && fls > 1 });
    }
  }
  function idleRoof(g, b, id, h) {
    const R = b.rt, t = b.st;
    if (!R.hip) {
      g.fillStyle = id.roof; g.strokeStyle = id.rim; g.lineWidth = Math.min(1.6, 0.5 + 0.35 * A.z);
      ring(g, t); g.fill(); edge(g, b, t); g.stroke();
      return;
    }
    const up = R.hip.up;
    for (const f of R.hip.faces) {
      g.fillStyle = f.lit ? id.hipL : id.hipD;
      g.beginPath();
      for (let j = 0; j < 4; j++) {
        const p = f.p[j], X = p[0] * A.ax + p[1] * A.bx + A.ex, Y = p[0] * A.ay + p[1] * A.by + A.ey - (h + (j > 1 ? up : 0)) * A.hz;
        if (j) g.lineTo(X, Y); else g.moveTo(X, Y);
      }
      g.closePath(); g.fill();
    }
  }
  function roofThings(b) {
    const R = b.rt;
    if (!R.things) R.things = b.k.lm ? [] : thingsOf(b, R.area, R.id);
    return R.things;
  }
  function flatRoof(g, b, t, tn, h, kind) {
    const R = b.rt;
    g.fillStyle = tn.roof; g.strokeStyle = tn.rim; g.lineWidth = Math.min(2, 0.5 + 0.45 * A.z);
    ring(g, t); g.fill();
    if (R.in && A.map) {
      for (let i = 0; i < R.in.length; i++) { const p = R.in[i]; R.it[i][0] = p[0] * A.ax + p[1] * A.bx + A.ex; R.it[i][1] = p[0] * A.ay + p[1] * A.by + A.ey - h * A.hz; }
      g.fillStyle = tn.floor;
      ring(g, R.it); g.fill();
    }
    edge(g, b, t); g.stroke();
    if (kind && A.near > 0) roofTops(g, b, h, kind);
  }
  // what its owner put on that roof (game/roofs.js), instead of the city's own things
  function chosen(g, b, h) {
    const R = window.TzRoofs, [x, y, a, s, id] = b.roof;
    if (!R || !R.patch || !R.on()) return false;
    const c = Math.cos(a), n = Math.sin(a), tilt = Math.hypot(A.ay, A.by) / A.z || 1, q = R.patch(id, Math.atan2((c * A.ay + n * A.by) / tilt, c * A.ax + n * A.bx), A.z * s, L().th.winA);
    if (!q) return true;
    g.globalAlpha *= A.near;
    g.drawImage(q.c, x * A.ax + y * A.bx + A.ex + q.dx, x * A.ay + y * A.by + A.ey - h * A.hz + q.dy, q.w, q.h);
    return true;
  }
  function roofTops(g, b, h, kind) {
    if (b.roof && (kind === 3 || b.k.worn) && chosen(g, b, h)) return;
    g.globalAlpha *= A.near;
    const l = roofThings(b), n = kind === 1 ? Math.min(1, l.length) : l.length;   // the roofs fill up once somebody lives there
    for (let i = 0; i < n; i++) { const o = l[i]; sprite(g, o.n, o.x * A.ax + o.y * A.bx + A.ex, o.x * A.ay + o.y * A.by + A.ey - h * A.hz, 1); }
  }

  /* ---------------------------------------------------------------- the ground ------------------------------------- */
  const STREET = 11, WALK = 3.1, SIDE = 10;   // metres from a block: how far its street goes; its pavement; the paved ground on the street's other side
  let gr = null;                        // the city's ground as paths in metres (groundOf); per block: its outline, its pavement, its shadow and for which height
  function add(P, p) {
    P.moveTo(p[0][0], p[0][1]);
    for (let i = 1; i < p.length; i++) P.lineTo(p[i][0], p[i][1]);
    P.closePath();
  }
  function flatRing(h) {
    const o = [];
    for (let i = 0; i < h.length; i += 2) o.push([h[i], h[i + 1]]);
    if (o.length) o.push(o[0]);
    return o;
  }
  // a small house in the open, far from every other block, stands in the green with a path round it: no ring road of its own
  function alone(C, k) {
    if (k.pc || (k.x1 - k.x0) * (k.y1 - k.y0) > 5000) return false;
    const far = STREET + SIDE;
    return !C.K.some((o) => o !== k && o.x0 - k.x1 < far && k.x0 - o.x1 < far && o.y0 - k.y1 < far && k.y0 - o.y1 < far);
  }
  /* ---- the real ground (C.G), worked out once a city, a little at a time. Its numbers are decimetres ---- */
  const GRID = 40;                      // metres of a square of the streets' index
  function track(P, a, from, close) {
    for (let i = from; i + 1 < a.length; i += 2) { if (i === from) P.moveTo(a[i] / 10, a[i + 1] / 10); else P.lineTo(a[i] / 10, a[i + 1] / 10); }
    if (close) P.closePath();
  }
  const seg = (a, i) => a[i] + ' ' + a[i + 1] + ' ' + a[i + 2] + ' ' + a[i + 3];
  // the water's edge: not where the map was cut, nor along the line that joins an island to the bank (walked there and back)
  function shore(P, a, [x0, y0, x1, y1]) {
    const r = [...a, a[0], a[1]], all = new Set();
    for (let i = 0; i + 3 < r.length; i += 2) all.add(seg(r, i));
    for (let i = 0; i + 3 < r.length; i += 2) {
      const [ax, ay, bx, by] = r.slice(i, i + 4), cut = (ax === bx && (ax === x0 || ax === x1)) || (ay === by && (ay === y0 || ay === y1));
      if (cut || all.has(bx + ' ' + by + ' ' + ax + ' ' + ay)) continue;
      P.moveTo(ax / 10, ay / 10); P.lineTo(bx / 10, by / 10);
    }
  }
  /* the straight runs of a street: [{ ax, ay, bx, by, ux, uy, len, w, name }], a bend of more than ~8 degrees ends one */
  function runs(r) {
    const out = [];
    let s = 2;
    const end = (e) => {
      const ax = r[s] / 10, ay = r[s + 1] / 10, bx = r[e] / 10, by = r[e + 1] / 10, len = Math.hypot(bx - ax, by - ay);
      if (len > 14) out.push({ ax, ay, bx, by, ux: (bx - ax) / len, uy: (by - ay) / len, len, w: r[0], name: r[1] || '' });
      s = e;
    };
    for (let i = 4; i + 1 < r.length; i += 2) {
      if (i + 3 >= r.length) { end(i); break; }
      const a = Math.atan2(r[i + 1] - r[s + 1], r[i] - r[s]), b = Math.atan2(r[i + 3] - r[i + 1], r[i + 2] - r[i]), d = Math.abs(((b - a + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
      if (d > 0.14) end(i);
    }
    return out;
  }
  function index(R, r) {
    for (let i = 2; i + 3 < r.length; i += 2) {
      const s = [r[i] / 10, r[i + 1] / 10, r[i + 2] / 10, r[i + 3] / 10, r[0] / 2], m = 12;
      for (let x = Math.floor((Math.min(s[0], s[2]) - m) / GRID); x <= Math.floor((Math.max(s[0], s[2]) + m) / GRID); x++) {
        for (let y = Math.floor((Math.min(s[1], s[3]) - m) / GRID); y <= Math.floor((Math.max(s[1], s[3]) + m) / GRID); y++) {
          const k = x + ' ' + y;
          if (!R.at.has(k)) R.at.set(k, []);
          R.at.get(k).push(s);
        }
      }
    }
  }
  const NONE = [];
  // the street under a point -> [metres to its edge (below 0 = on it), its half width]; [99, 0] = none within 12 m
  function roadNear(R, x, y, not) {
    let d = 99, hw = 0;
    for (const s of R.at.get(Math.floor(x / GRID) + ' ' + Math.floor(y / GRID)) || NONE) {
      if (s === not) continue;
      const ux = s[2] - s[0], uy = s[3] - s[1], u = Math.max(0, Math.min(1, ((x - s[0]) * ux + (y - s[1]) * uy) / (ux * ux + uy * uy || 1))), e = Math.hypot(x - s[0] - ux * u, y - s[1] - uy * u) - s[4];
      if (e < d) { d = e; hw = s[4]; }
    }
    return [d, hw];
  }
  // a crossing where a street ends in another one, on this side of its pavement
  function crossing(R, r, end) {
    const n = r.length, i = end ? n - 2 : 2, j = end ? n - 4 : 4, x = r[i] / 10, y = r[i + 1] / 10, dx = r[j] / 10 - x, dy = r[j + 1] / 10 - y, len = Math.hypot(dx, dy);
    if (r[0] < 6 || r[0] > 14 || len < 22) return;
    const ux = dx / len, uy = dy / len;
    let hw = 0;                         // of the other street: one that does not run along this one
    for (const s of R.at.get(Math.floor(x / GRID) + ' ' + Math.floor(y / GRID)) || NONE) {
      const sx = s[2] - s[0], sy = s[3] - s[1], l = Math.hypot(sx, sy) || 1, u = Math.max(0, Math.min(1, ((x - s[0]) * sx + (y - s[1]) * sy) / (l * l)));
      if (Math.hypot(x - s[0] - sx * u, y - s[1] - sy * u) < 1.5 && Math.abs((sx * ux + sy * uy) / l) < 0.8) hw = Math.max(hw, s[4]);
    }
    if (hw >= 3) zebra(R.zebra, { ax: x, ay: y, ux, uy, hw: r[0] / 2 + WALK }, hw + 2.6);
  }
  function* realTurns(G) {
    const D = G.C.G, R = G.real;
    for (const p of D.g || NONE) track(R.green, p, 0, true);
    for (const p of D.s || NONE) track(R.plaza, p, 0, true);
    for (const p of D.a || NONE) track(R.sand, p, 0, true);
    for (const p of D.w || NONE) { track(R.water, p, 0, true); shore(R.shore, p, D.b); }
    for (const p of D.t || NONE) track(R.rail, p, 0, false);
    yield;
    let n = 0;
    for (const r of D.r) {
      const key = r[0] <= 5 ? 5 : r[0];
      if (!R.ways.has(key)) R.ways.set(key, new Path2D());
      if (key === 5 && r[0] < 5) track(R.lane, r, 2, false); else track(R.ways.get(key), r, 2, false);
      if (r[0] >= 10) track(R.dash, r, 2, false);
      index(R, r);
      for (const u of runs(r)) R.runs.push(u);
      if ((++n & 15) === 0) yield;
    }
    for (const r of D.r) { crossing(R, r, false); crossing(R, r, true); if ((++n & 15) === 0) yield; }
    R.names = R.runs.filter((u) => u.name).sort((a, b) => b.len - a.len);
  }
  function realNew() {
    const R = { green: new Path2D(), plaza: new Path2D(), sand: new Path2D(), water: new Path2D(), shore: new Path2D(), rail: new Path2D(), dash: new Path2D(), zebra: new Path2D(), lane: new Path2D(), ways: new Map(), at: new Map(), runs: [], names: [], turn: null };
    return R;
  }
  function groundNew(C) {
    gr = { C, at: 0, lone: new Path2D(), road: new Path2D(), hull: new Path2D(), foot: new Path2D(), garden: new Path2D(), dash: null, zebra: null, spots: null, lawn: null, rings: [], out: [], sh: [], shH: new Float32Array(C.K.length).fill(-1), shAll: null, real: C.G && !OLD ? realNew() : null };
    if (gr.real) gr.real.turn = realTurns(gr);
  }
  // one turn more of the real ground -> true = it is whole
  function realOn(R) {
    if (!R || !R.turn) return true;
    if (R.turn.next().done) R.turn = null;
    return !R.turn;
  }
  function groundOfBlock(C, k) {
    const h = flatRing(L().hullOf(k.i));
    gr.rings[k.i] = h;
    for (const bi of all(k)) if (C.B[bi] && C.B[bi].p) add(gr.foot, C.B[bi].p);
    if (h.length < 4) return;
    add(gr.hull, h);
    if (!alone(C, k)) add(gr.road, h); else add(gr.lone, h);
    const inn = inset(h, 5);
    if (inn) add(gr.garden, inn);
  }
  function groundOf(C) {
    if (!gr || gr.C !== C) groundNew(C);
    while (gr.at < C.K.length) groundOfBlock(C, C.K[gr.at++]);
    while (!realOn(gr.real));
    return gr;
  }
  /* what is worked out once a city (its ground, each house, the things on its roof) and once an hour (the sheet), a little in
     each frame before the first picture: done in the first paint, it was one long frame. core.js: true = nothing left */
  function* warmUp(C) {
    for (const [name, k] of [['near', NEAR], ['far', FAR]]) SHEET['new' + name] = yield* sheetAt(k);
    SHEET.near = SHEET.newnear; SHEET.far = SHEET.newfar;
    if (OLD) return;
    if (!gr || gr.C !== C) groundNew(C);
    while (gr.at < C.K.length) { groundOfBlock(C, C.K[gr.at++]); yield; }
    while (!realOn(gr.real)) yield;
    for (const k of C.K.filter((q) => q.pc && gr.rings[q.i].length > 3)) { lineRound(gr, k); yield; }
    for (const b of C.B.filter((x) => x && x.k && !x.rt)) {
      workOut(b);
      if (b.k.pc) roofThings(b);
      yield;
    }
  }
  let turn = null, turnC = null, turnKey = '';
  // out of sight (core.js 'rest'): the sheet and the windows are let go, and SC.warm makes them again before the next picture
  if (M.on) M.on('rest', () => { SHEET.near = SHEET.far = SHEET.newnear = SHEET.newfar = null; TILE.clear(); turn = turnC = null; turnKey = ''; });
  SC.warm = (ms) => {
    skin();
    if (turnC !== M.C || turnKey !== skinKey) { turn = warmUp(M.C); turnC = M.C; turnKey = skinKey; }
    const t0 = performance.now();
    while (turn) {
      if (turn.next().done) turn = null;
      else if (performance.now() - t0 > ms) return false;
    }
    return true;
  };
  /* what props.js found between the blocks: centre lines, crossings where two streets meet, open ground */
  SC.streets = (lanes, open) => {
    const G = !OLD && M.C && groundOf(M.C);
    if (!G) return;
    G.dash = new Path2D(); G.zebra = new Path2D(); G.spots = new Path2D(); G.lawn = new Path2D();
    for (const l of G.real ? NONE : lanes.filter((q) => q.hw > 5.2 && q.hw < STREET + 0.6)) {   // wider than that, its middle is no road
      G.dash.moveTo(l.ax + l.ux * 7, l.ay + l.uy * 7); G.dash.lineTo(l.bx - l.ux * 7, l.by - l.uy * 7);
      zebra(G.zebra, l, 2.2); zebra(G.zebra, l, l.len - 2.2);
    }
    open.forEach(([x, y, r], i) => {   // soft patches of another green, so that a lawn is never one flat colour
      const P = i % 2 ? G.spots : G.lawn, e = r * (0.8 + rnd(i, 3) * 0.7);
      P.moveTo(x + e, y); P.ellipse(x, y, e, e * (0.5 + rnd(i, 4) * 0.4), rnd(i, 5) * 3, 0, 6.2832);
    });
  };
  function zebra(P, l, s) {
    const w = Math.min(STREET, l.hw - WALK) - 0.4, nx = -l.uy, ny = l.ux, x = l.ax + l.ux * s, y = l.ay + l.uy * s;
    for (let o = -w; o <= w - 0.8; o += 1.9) {
      const q = (a, b) => [x + l.ux * a + nx * (o + b), y + l.uy * a + ny * (o + b)];
      add(P, [q(-1.5, 0), q(1.5, 0), q(1.5, 1), q(-1.5, 1)]);
    }
  }
  /* the shadows: each house's outline swept away from the light by its height; one shape, so they never add up */
  function sweep(P, p, dx, dy, sg) {
    const n = p.length, f = (i) => (sg > 0 ? p[i] : p[n - 1 - i]);
    P.moveTo(f(0)[0] + dx, f(0)[1] + dy);
    for (let i = 1; i < n; i++) P.lineTo(f(i)[0] + dx, f(i)[1] + dy);
    P.closePath();
    for (let i = 1; i < n; i++) {
      const a = f(i - 1), b = f(i);
      if ((b[0] - a[0]) * dy - (b[1] - a[1]) * dx >= 0) continue;    // the walls on the light's side add nothing
      P.moveTo(a[0], a[1]); P.lineTo(a[0] + dx, a[1] + dy); P.lineTo(b[0] + dx, b[1] + dy); P.lineTo(b[0], b[1]); P.closePath();
    }
  }
  function shadowPath(G, len) {
    const C = G.C, kh = L().heights(), dx = C0 * 0.86 + S0 * 0.5, dy = -S0 * 0.86 + C0 * 0.5;
    if (len !== G.len) { G.len = len; G.shH.fill(-1); }
    const moved = C.K.filter((k) => Math.abs(G.shH[k.i] - kh[k.i]) >= 0.004);
    for (const k of moved) {
      const P = new Path2D(), f = kh[k.i] * len;
      for (const b of all(k).map((i) => C.B[i]).filter((x) => x && x.p)) sweep(P, b.p, dx * b.h * f, dy * b.h * f, (b.rt || workOut(b)).sg);
      G.sh[k.i] = P; G.shH[k.i] = kh[k.i];
    }
    if (moved.length || !G.shAll) { G.shAll = new Path2D(); for (const P of G.sh.filter(Boolean)) G.shAll.addPath(P); }
    return G.shAll;
  }
  /* the pavement of a block says whose it is: mine white and gold, another player's in their colour, one to win a gold line.
     Blocks of one colour are one path: 40 strokes over half the screen each were most of the ground's cost */
  function plotSet(sets, w, col) {
    const key = w === 2 ? col : w;
    if (!sets.has(key)) sets.set(key, { w, col: PLOT[w] || col, P: new Path2D(), O: new Path2D() });
    return sets.get(key);
  }
  // the line round a block, only where its street has room for it: between two rows of an old town the lines of both sides
  // lay on the houses opposite and covered the street
  const ROOM = 1.6, SHORT = 6;
  function lineRound(G, k) {
    if (G.out[k.i] === undefined) G.out[k.i] = lineOf(G, k, inset(G.rings[k.i], -WALK));
    return G.out[k.i];
  }
  function lineOf(G, k, o) {
    if (!o) return null;
    const e = 2 * WALK + ROOM, by = G.C.K.filter((q) => q !== k && q.x0 < k.x1 + e && q.x1 > k.x0 - e && q.y0 < k.y1 + e && q.y1 > k.y0 - e).map((q) => G.rings[q.i]).filter((q) => q.length > 3);
    const free = ([x, y]) => !by.some((q) => inside(q, x, y) || edgeDist(q, x, y) < WALK + ROOM), P = new Path2D();
    let run = [], len = 0;
    const end = () => {
      if (len > SHORT) for (const [i, q] of run.entries()) { if (i) P.lineTo(q[0], q[1]); else P.moveTo(q[0], q[1]); }
      run = [];
      len = 0;
    };
    const go = (q, d) => {
      if (!free(q)) { end(); return; }
      if (run.length) len += d;
      run.push(q);
    };
    go(o[0], 0);
    for (let i = 1; i < o.length; i++) {
      const a = o[i - 1], b = o[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(l / 2.5));
      for (let j = 1; j <= n; j++) go([a[0] + (b[0] - a[0]) * j / n, a[1] + (b[1] - a[1]) * j / n], l / n);
    }
    end();
    return P;
  }
  function plots(g, G) {
    const own = L().owners(), sets = new Map();
    for (const k of G.C.K) {
      const h = G.rings[k.i], w = own.kind[k.i];
      if (!k.pc || h.length < 4) continue;
      const q = plotSet(sets, w, own.col[k.i]);
      add(q.P, h);
      const line = lineRound(G, k);
      if (line) q.O.addPath(line);
    }
    for (const { w, col, P, O } of sets.values()) {
      g.strokeStyle = col; g.fillStyle = col;
      g.globalAlpha = A.al * (w === 1 ? 0.27 : 0.37); g.lineWidth = 2 * WALK - 0.6; g.stroke(P);
      if (w > 1) g.fill(P);
      g.globalAlpha = A.al * 0.92; g.lineWidth = w === 1 ? 1.9 : 1.6; g.stroke(O);
    }
    g.globalAlpha = A.al;
  }
  // where the map ends the ground goes on in the city's own colour of this hour (it was a flat green, black-green at night: Madrid at 412)
  function beyond(g) { g.fillStyle = HUE.yardD; g.fillRect(-1e5, -1e5, 2e5, 2e5); }
  const PLOT = { 1: '#ffc233', 3: '#ffffff' };
  function stroke(g, P, w, c) { g.lineWidth = w; g.strokeStyle = c; g.stroke(P); }
  // while the camera turns every frame is painted, and nobody reads kerbs: pavement, road, blocks
  function plain2(g, G) {
    g.lineJoin = 'bevel';
    if (G.real) { plainReal(g, G); return; }
    beyond(g);
    stroke(g, G.road, 2 * STREET, HUE.road);
    g.fillStyle = HUE.pave; g.fill(G.hull); stroke(g, G.hull, 2 * WALK, HUE.pave);
  }
  // the ground in steps, each a few wide strokes: core.js paints one a frame (they are the heavy part), a large picture in bands
  const STEPS = [
    (g, G) => {
      beyond(g);
      if (G.lawn) { g.fillStyle = HUE.grassL; g.fill(G.lawn); g.fillStyle = HUE.grassD; g.fill(G.spots); }
      stroke(g, G.lone, 11, HUE.paveD); stroke(g, G.lone, 10, HUE.pave);
    },
    (g, G) => { stroke(g, G.road, 2 * (STREET + SIDE) + 1, HUE.paveD); stroke(g, G.road, 2 * (STREET + SIDE), HUE.pave); },
    (g, G) => { stroke(g, G.road, 2 * STREET, HUE.kerb); stroke(g, G.road, 2 * STREET - 1, HUE.road); },
    (g, G) => {
      if (G.dash) {
        g.globalAlpha = A.al * 0.8;
        g.setLineDash([3, 4]); stroke(g, G.dash, 0.5, HUE.mark); g.setLineDash([]);
        g.globalAlpha = A.al * 0.92;
        g.fillStyle = HUE.mark; g.fill(G.zebra);
        g.globalAlpha = A.al;
      }
      stroke(g, G.road, 2 * WALK + 1.1, HUE.kerb);
    },
    (g, G) => { g.fillStyle = HUE.pave; g.fill(G.hull); stroke(g, G.hull, 2 * WALK, HUE.pave); },
    plots,
    // inside a block: a yard. Green only where the data says so (a lawn there was a house that we had not); with no data at all, the gardens of 1.8.1
    (g, G) => {
      g.fillStyle = G.real ? HUE.yard : HUE.garden; g.fill(G.garden);
      if (G.real) stroke(g, G.garden, 1, HUE.yardD);
      stroke(g, G.foot, 3.6, HUE.pave);
    },
    shade
  ];
  /* ---- the steps of the real ground: base, greens and squares, water, the blocks' pavement and gardens, streets, marks ---- */
  function board(g, G) {                // the city lies on the meadow as a piece of pavement with round corners
    const b = G.C.G.b.map((v) => v / 10), r = 34;
    if (!G.real.base) {
      const P = G.real.base = new Path2D();
      P.moveTo(b[0] + r, b[1]); P.arcTo(b[2], b[1], b[2], b[3], r); P.arcTo(b[2], b[3], b[0], b[3], r); P.arcTo(b[0], b[3], b[0], b[1], r); P.arcTo(b[0], b[1], b[2], b[1], r); P.closePath();
    }
    beyond(g);
    stroke(g, G.real.base, 2, HUE.paveD);
    g.fillStyle = HUE.pave; g.fill(G.real.base);
  }
  function parks(g, G) {
    const R = G.real;
    stroke(g, R.green, 1.4, HUE.paveD);
    g.fillStyle = HUE.grass; g.fill(R.green);
    if (G.lawn) { g.fillStyle = HUE.grassL; g.fill(G.lawn); g.fillStyle = HUE.grassD; g.fill(G.spots); }
    stroke(g, R.plaza, 1.2, HUE.paveD);
    g.fillStyle = HUE.plaza; g.fill(R.plaza);
    g.fillStyle = HUE.sand; g.fill(R.sand);
  }
  function waters(g, G) {
    const R = G.real;
    g.fillStyle = HUE.water; g.fill(R.water);
    stroke(g, R.shore, 2.6, HUE.shore);
  }
  const waysOf = (R, f) => { for (const [w, P] of R.ways) f(P, w); };
  function kerbs(g, G) {
    const R = G.real;
    g.lineCap = 'round';
    waysOf(R, (P, w) => { if (w > 5) stroke(g, P, w + 2 * WALK, HUE.pave); });   // over a park or a river the street brings its own pavement
    waysOf(R, (P, w) => { if (w > 5) stroke(g, P, w + 1, HUE.kerb); });
  }
  function roads(g, G) {
    const R = G.real;
    g.lineCap = 'round';
    stroke(g, R.lane, 3.6, HUE.plaza);
    waysOf(R, (P, w) => stroke(g, P, w, w > 5 ? HUE.road : HUE.plaza));
    stroke(g, R.rail, 3, HUE.rail);
    g.lineCap = 'butt';
    g.setLineDash([0.5, 1.6]); stroke(g, R.rail, 2.4, HUE.paveD); g.setLineDash([]);
  }
  function marks(g, G) {
    g.globalAlpha = A.al * 0.8;
    g.setLineDash([3, 4]); stroke(g, G.real.dash, 0.5, HUE.mark); g.setLineDash([]);
    g.globalAlpha = A.al * 0.92;
    g.fillStyle = HUE.mark; g.fill(G.real.zebra);
    g.globalAlpha = A.al;
  }
  function plainReal(g, G) {
    const R = G.real;
    if (G.C.G.c) { beyond(g); stroke(g, G.road, 2 * (STREET + SIDE), HUE.pave); } else board(g, G);
    g.fillStyle = HUE.grass; g.fill(R.green); g.fillStyle = HUE.plaza; g.fill(R.plaza); g.fillStyle = HUE.sand; g.fill(R.sand); g.fillStyle = HUE.water; g.fill(R.water);
    waysOf(R, (P, w) => { if (w > 5) stroke(g, P, w, HUE.road); });
  }
  /* a street's name lies along it, one a street, where a house in front does not hide it; readable from left to right */
  const NAME_Z = 1.6, NAMES = 26, HID = [0, 3, 7, 12, 18];
  function behind(x, y) {               // does a house stand on this point, or between it and the eye?
    const C = M.C, kh = L().heights();
    return HID.some((t) => {
      const X = x + S0 * t, Y = y + C0 * t;
      return C.K.some((k) => X > k.x0 && X < k.x1 && Y > k.y0 && Y < k.y1 && all(k).some((i) => { const b = C.B[i]; return b && b.p && b.h * kh[k.i] * ST0 > t * CT0 && inside(b.p, X, Y); }));
    });
  }
  const FONT = 40;
  function nameSpot(u, wide, size) {    // the middle of the text on this run, or null
    const half = wide * size / FONT / 2;
    if (u.len < 2 * half + 5) return null;
    for (const f of [0.5, 0.32, 0.68]) {
      const s = Math.max(half + 2, Math.min(u.len - half - 2, u.len * f)), x = u.ax + u.ux * s, y = u.ay + u.uy * s;
      const X = x * A.ax + y * A.bx + A.ex, Y = x * A.ay + y * A.by + A.ey;
      if (X < 0 || Y < 0 || X > A.W || Y > A.H) continue;
      if ([-0.9, -0.3, 0.3, 0.9].some((e) => behind(x + u.ux * half * e, y + u.uy * half * e))) continue;
      return [x, y, Math.hypot(X - A.W / 2, Y - A.H / 2)];
    }
    return null;
  }
  // the names that fit now, where each goes
  function namesNow(g, G) {
    const best = new Map();
    g.font = '600 ' + FONT + 'px Fredoka, sans-serif';
    for (const u of G.real.names) {
      const size = Math.min(Math.max(3.4, u.w * 0.62), 7.5);
      if (size * A.z < 8 || u.w < 3) continue;
      const at = nameSpot(u, u.wide || (u.wide = g.measureText(u.name).width), size), old = best.get(u.name);
      if (at && (!old || at[2] < old.at[2])) best.set(u.name, { u, at, size });
    }
    return [...best.values()].sort((a, b) => a.at[2] - b.at[2]).slice(0, NAMES);
  }
  function write(g, l) {
    g.font = '600 ' + FONT + 'px Fredoka, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const { u, at, size } of l) {
      const flip = u.ux * A.ax + u.uy * A.bx < 0, dark = L().th.d < 0.45;
      g.save();
      g.translate(at[0], at[1]); g.rotate(Math.atan2(u.uy, u.ux) + (flip ? Math.PI : 0)); g.scale(size / FONT, size / FONT);
      g.lineWidth = 9; g.strokeStyle = dark ? '#16224a' : '#5a5570'; g.fillStyle = '#fffdf6';
      g.strokeText(u.name, 0, 0); g.fillText(u.name, 0, 0);
      g.restore();
    }
  }
  function names(g, G) {
    if (A.z >= NAME_Z && A.map && !M.cur) write(g, namesNow(g, G));
  }
  /* over the city in real light (light/engine.js), on core.js's canvas: while the map moves the names go with it; at rest the ones that fit are found again */
  const OVER = { C: null, l: [], x: 0, y: 0, z: 0, W: 0 };
  SC.names = (g, dpr, moving) => {
    const C = M.C, c = M.cam, o = OVER;
    if (OLD || !C || !C.G || !L().hullOf || c.z < NAME_Z) return;
    SC.aim(dpr);
    if (!A.map) return;
    const G = groundOf(C);
    if (!G.real || !G.real.names) return;
    if (o.C !== C || (!moving && (o.x !== c.x || o.y !== c.y || o.z !== c.z || o.W !== M.W))) Object.assign(o, { C, x: c.x, y: c.y, z: c.z, W: M.W, l: namesNow(g, G) });
    g.save();
    g.transform(A.ax, A.ay, A.bx, A.by, A.ex, A.ey); g.lineJoin = 'round';
    write(g, o.l);
    g.restore();
  };
  const blocksOn = (g, G) => { STEPS[4](g, G); STEPS[6](g, G); };   // the pavement of the blocks, then their gardens
  const REAL = [board, parks, waters, blocksOn, kerbs, roads, marks, plots, shade, names];
  const COAST = [STEPS[0], STEPS[1], ...REAL.slice(1)];             // the sea is not in the map: its meadow stays, and no pavement is laid on it
  function steps() {
    const D = !OLD && M.C && M.C.G;
    if (!D) return STEPS;
    return D.c ? COAST : REAL;
  }
  function shade(g, G) {
    const th = L().th;
    if (th.shA <= 0.01) return;
    const el = Math.max(9, th.el), len = th.d > 0.2 ? Math.min(1.05, 0.42 / Math.max(0.3, Math.tan(el * Math.PI / 180))) : 0.22;
    g.globalAlpha = A.al * Math.min(0.3, th.shA * 1.05);
    g.fillStyle = th.d > 0.4 ? '#2b2457' : '#0a1238';
    g.fill(shadowPath(G, Math.round(len * 20) / 20));
    g.globalAlpha = A.al * 0.14;                                // the dark line where a wall meets the ground
    stroke(g, G.foot, 1.2, '#2b2457');
  }
  // the steps from..to on the ground plane; band = [first, end] in canvas px from the top, or the whole canvas
  function lay(g, from, to, band) {
    if (!M.C || !L().hullOf) return;
    A.al = M.cur ? Math.min(1, A.fl * 1.2) : 1;
    if (A.fl < 0.04) return;
    if (OLD) { ground181(g); return; }
    const G = groundOf(M.C);
    g.save();
    if (band) { g.beginPath(); g.rect(0, band[0] / A.q, A.W, (band[1] - band[0]) / A.q); g.clip(); }
    g.globalAlpha = A.al;
    g.transform(A.ax, A.ay, A.bx, A.by, A.ex, A.ey);
    g.lineCap = 'butt'; g.lineJoin = 'round';
    for (const f of A.map ? steps().slice(from, to) : [plain2]) {
      g.globalAlpha = A.al;
      f(g, G);
    }
    g.restore();
  }
  let laid = false;                     // core.js laid the ground of this picture step by step: look.js under() does not again
  SC.ground = (g) => {
    if (!laid) lay(g, 0, steps().length);
    laid = false;
  };
  // step n of a picture made in so many bands -> true when that was the last one
  SC.groundStep = (g, n, bands) => {
    const N0 = OLD || !A.map ? 1 : steps().length, B = N0 === 1 ? 1 : bands, i = Math.floor(n / N0), h = Math.ceil(A.H * A.q), e = (k) => Math.floor(h * k / B);
    lay(g, n % N0, N0 === 1 ? steps().length : n % N0 + 1, B > 1 ? [e(i), i === B - 1 ? h + 1 : e(i + 1)] : null);
    laid = n >= N0 * B - 1;
    return laid;
  };

  /* ================================================================ the map of 1.8.1 ============================ *
   * For weak phones and for HQ's 'city.map' { look: 'old' } (core.js M.old): flat walls and roofs, one soft shadow a block, lit
   * windows only at night, the owner's colour on the street around his block. look.js has its colours, props.js its fewer things */
  const O = { C: null, wide: [], win: { z: 1, fls: 1, rowH: 1, wh: 1, lit: 0, id: 0, any: false } };
  const pin2 = [0, 0], RAD = Math.PI / 180;
  // a block's outline pushed out by d metres from its middle: the owner's ground on the street around it
  function grow181(hl, d) {
    const n = hl.length / 2, out = new Float32Array(hl.length);
    let cx = 0, cy = 0;
    for (let j = 0; j < n; j++) { cx += hl[j * 2] / n; cy += hl[j * 2 + 1] / n; }
    for (let j = 0; j < n; j++) {
      const dx = hl[j * 2] - cx, dy = hl[j * 2 + 1] - cy, l = Math.hypot(dx, dy) || 1;
      out[j * 2] = hl[j * 2] + dx / l * d; out[j * 2 + 1] = hl[j * 2 + 1] + dy / l * d;
    }
    return out;
  }
  function wide181() {
    if (O.C !== M.C) { O.C = M.C; O.wide = M.C.K.map((k) => grow181(L().hullOf(k.i), 4.5)); }
    return O.wide;
  }
  function off181(hl) {
    if (!hl || hl.length < 6) return true;
    const q = M.Pin(hl[0], hl[1], 0, pin2), mg = 300;
    return q[0] < -mg || q[0] > M.W + mg || q[1] < -mg || q[1] > M.H + mg;
  }
  function ring181(g, hl, ox, oy) {
    for (let j = 0; j < hl.length; j += 2) {
      const p = M.Pin(hl[j] + ox, hl[j + 1] + oy, 0, pin2);
      if (j) g.lineTo(p[0], p[1]); else g.moveTo(p[0], p[1]);
    }
    g.closePath();
  }
  function ground181(g) {
    const look = L(), th = look.th, C = M.C, ga = g.globalAlpha;
    if (th.shA <= 0.01) return;
    // a still light from the upper left of the screen; the shadow grows long as the sun lowers, at night only a short one
    const c = Math.cos(M.cam.r), s = Math.sin(M.cam.r), kh = look.heights(), len = th.d > 0.2 ? Math.min(1.5, 0.34 / Math.max(0.2, Math.tan(Math.max(5, th.el) * RAD))) : 0.14;
    const x = (0.8 * c + 0.6 * s) * len, y = (0.6 * c - 0.8 * s) * len;
    g.globalAlpha = A.al; g.fillStyle = th.shCol;
    g.beginPath();
    for (const k of C.K) {
      const hl = look.hullOf(k.i);
      if (off181(hl)) continue;
      const h = Math.max(0, ...(k.b || []).map((i) => (C.B[i] ? C.B[i].h : 0))) * 0.6 * (kh[k.i] || 0.22);
      ring181(g, hl, x * h, y * h);
    }
    g.fill();
    owned181(g, look.owners(), 0.16 + 0.12 * (1 - th.d));
    if (th.winA > 0.12 && look.streetLights !== false) lamps181(g, th);
    g.globalAlpha = ga;
  }
  function owned181(g, own, a) {
    for (const k of M.C.K) {
      const w = own.kind[k.i], hl = wide181()[k.i];
      if (w < 2 || off181(hl)) continue;
      g.globalAlpha = A.al * (w === 3 ? a + 0.08 : a);
      g.fillStyle = w === 3 ? '#9ff0d8' : own.col[k.i] || '#dcd5c7';
      g.beginPath(); ring181(g, hl, 0, 0); g.fill();
    }
  }
  function lamps181(g, th) {
    const z = M.cam.z, v = Math.max(0, Math.min(1, (th.winA - 0.12) / 0.5)), a = v * v * (3 - 2 * v) * A.al, r = Math.min(9, 3.5 + 2.2 * z), d = Math.min(2.4, 0.9 + 0.45 * z);
    const each = (f) => { g.beginPath(); for (const hl of wide181()) { for (let j = 0; j < hl.length && !off181(hl); j += 2) f(M.Pin(hl[j], hl[j + 1], 0, pin2)); } g.fill(); };
    g.globalAlpha = 0.16 * a; g.fillStyle = '#ffc874';
    each((p) => { g.moveTo(p[0] + r, p[1]); g.ellipse(p[0], p[1], r, r * 0.55, 0, 0, 6.2832); });
    g.globalAlpha = 0.9 * a; g.fillStyle = '#fff0c4';
    each((p) => g.rect(p[0] - d / 2, p[1] - d / 2, d, d));
  }
  function house181(g, b, H, st) {
    const s = b.ss, t = b.st, n = s.length, sg = b.rt.sg, col = st.col || (st.mine && b.c) || st.base;
    if (H > 0.3) {
      for (let i = 1; i < n; i++) {
        if ((s[i - 1][0] - s[i][0]) * sg <= 0 || (b.cut && b.cut[i] === 1)) continue;
        g.fillStyle = M.shade(col, 0.5 + 0.22 * Math.abs(b.p[i][0] - b.p[i - 1][0]) / (b.rt.len[i] || 1));
        g.beginPath(); g.moveTo(s[i - 1][0], s[i - 1][1]); g.lineTo(s[i][0], s[i][1]); g.lineTo(t[i][0], t[i][1]); g.lineTo(t[i - 1][0], t[i - 1][1]); g.fill();
      }
    }
    g.fillStyle = col; g.strokeStyle = M.shade(col, 0.72); g.lineWidth = 0.8;
    ring(g, t); g.fill(); edge(g, b, t); g.stroke();
    if (st.mine) gloss181(g, t, sg);
    if (L().th.winA > 0.03 && H >= 5) windows181(g, b, H, kindOf(b, st));
  }
  // the light edge on the player's roofs, where they face up the screen
  function gloss181(g, t, sg) {
    const ga = g.globalAlpha;
    g.beginPath();
    for (let j = 1; j < t.length; j++) if ((t[j][0] - t[j - 1][0]) * sg > 0.5) { g.moveTo(t[j - 1][0], t[j - 1][1]); g.lineTo(t[j][0], t[j][1]); }
    g.globalAlpha = ga * (0.35 + 0.3 * L().th.d);
    g.strokeStyle = '#fffaf0'; g.lineWidth = Math.min(2.2, 0.9 + 0.35 * A.z); g.lineCap = 'round';
    g.stroke();
    g.globalAlpha = ga;
  }
  // % of the buildings with light and % of their windows, by whose they are: nobody's, to win, another player's, mine
  const LIT_B = [14, 14, 45, 100], LIT_W = [30, 30, 40, 62];
  function windows181(g, b, H, kind) {
    const W = O.win, ga = g.globalAlpha;
    if (rnd(b.rt.id, 1) * 100 >= LIT_B[kind]) return;
    W.z = A.z; W.lit = LIT_W[kind]; W.id = b.rt.id; W.any = false;
    W.fls = Math.max(1, Math.min(14, Math.floor(H / Math.max(3.6, 2.5 * A.z))));
    W.rowH = H / (W.fls + 0.35); W.wh = Math.max(1, W.rowH * 0.42);
    g.globalAlpha = ga * L().th.winA * (kind === 3 ? 1 : 0.85);
    g.fillStyle = kind === 3 ? '#ffeab0' : '#ffd98a';
    g.beginPath();
    for (let j = 1; j < b.ss.length; j++) if (!b.cut || !b.cut[j]) wall181(g, b.ss, j, b.rt.sg);
    if (W.any) g.fill();
    g.globalAlpha = ga;
  }
  function wall181(g, s, j, sg) {
    const W = O.win, ax = s[j - 1][0], ay = s[j - 1][1], dx = s[j][0] - ax, dy = s[j][1] - ay, len = Math.hypot(dx, dy);
    if (-dx * sg <= 0.5 || len < 5) return;
    const cols = Math.max(1, Math.floor(len / Math.max(4.5, 3.8 * W.z))), ww = Math.max(1, Math.abs(dx) / cols * 0.45);
    for (let i = 0; i < W.fls * cols; i++) {
      const r = Math.floor(i / cols), c = i % cols, u = (c + 0.5) / cols;
      if (rnd(W.id * 64 + j, r * 97 + c) * 100 >= W.lit) continue;
      g.rect(ax + dx * u - ww / 2, ay + dy * u - W.rowH * (r + 0.72) - W.wh / 2, ww, W.wh);
      W.any = true;
    }
  }

  /* the real ground for others (props.js): the straight runs of its streets, how far a point is from the nearest one's edge */
  SC.real = () => (!OLD && M.C && M.C.G ? groundOf(M.C).real : null);
  // the ground worked out for ms more -> true: whole (props.js waits for it: all at once it was one long frame)
  SC.groundSoon = (ms) => {
    const C = M.C, t0 = performance.now();
    if (OLD || !C) return true;
    if (!gr || gr.C !== C) groundNew(C);
    while (performance.now() - t0 < ms) {
      if (gr.at < C.K.length) groundOfBlock(C, C.K[gr.at++]);
      else if (realOn(gr.real)) return true;
    }
    return false;
  };
  SC.roadGap = (x, y) => { const R = SC.real(); return R ? roadNear(R, x, y)[0] : 99; };
  SC.WALK = WALK;
  SC.STREET = STREET; SC.inside = inside; SC.edgeDist = edgeDist; SC.rnd = rnd;
  SC.ring = (i) => (M.C ? groundOf(M.C).rings[i] : null) || [];   // a block's outline, closed
  SC.flat = () => A.near;                                        // 1 at the map's own angle .. 0 once the camera has turned away: the sheet's things fade
  if (Array.isArray(M.loaded)) M.loaded.push('scape');
})();
