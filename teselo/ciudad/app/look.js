/* Teselo 1.5.0 «Ciudad» look (S5 owns this file): the map's dressing and the HUD. No game rules here; API: coord/v140/API.md.
 * master: Ildefons Cerdà (the street grid is the board) · palette: the game's own board: deep teal-blue streets
 * (#2a5566), cream empty cells for the blocks nobody owns, the game's pastel tiles for the player's blocks, under the
 * city's own sky at this minute · type: GK Fredoka, the game's display face · idea: the city is the game's board, lit
 * where people play and dark where nobody does · picture: real buildings from OpenStreetMap.
 *
 * What it draws (it reads M, and writes only M.look, M.bg, M.bldAfter, M.COL's colours and the buildings' b.c tint):
 *  - the ground: a gradient from the far haze (top of the screen) to the near street, by the sun over that city now
 *  - the hour's tint of every building (day / golden hour / night) as the LAST style hook
 *  - soft shadows: one hull per block, offset away from the light, one fill for the whole city
 *  - lit windows at night: every building of the player's blocks, many of other players', a few of the rest
 *  - flags with the owner's nickname (few at a time, never overlapping), crowns for the season's top 3
 *  - floors: a block that grows (or loses) floors rises with a small overshoot and a ring of dust
 *  - capture: confetti from the block's roof (no flash, no shake); coin fly to the HUD's coin pill
 *  - the HUD: coin pill, the rail of round buttons (report, robot, album, missions) with badges
 * Cost: frame loops run over blocks (~75 a city), never over all points, except the window pass, which runs only at
 * night, inside the renderer's own building loop, on buildings with lit windows. Nothing in a frame allocates arrays. */
(function () {
  'use strict';
  const M = window.M;
  if (!M) return;
  const L = M.look = M.look || {};
  const RAD = Math.PI / 180;
  const T = (es, en, pt) => (M.T ? M.T(es, en, pt) : es);
  const now0 = () => performance.now();
  const reduce = (() => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } })();
  const kick = () => { if (M.kick) M.kick(); };
  /* the stickers on the canvas: loaded once, drawn only once loaded (a frame never waits for a file) */
  const IMG = new Map();
  function imgUrl(url) {
    let im = IMG.get(url);
    if (!im) {
      if (IMG.size > 300) IMG.clear();
      im = new Image();
      im.decoding = 'async';
      im.referrerPolicy = 'no-referrer';
      im.onload = kick;
      im.src = url;
      IMG.set(url, im);
    }
    return im.complete && im.naturalWidth ? im : null;
  }
  const img = (path) => imgUrl('art/' + path + '.webp');
  L.img = img;
  /* a robot's face (art/robots/): its strongest trait, the same traits robot.js names (weights moved from DEF, pace).
     robot.js may own this later as M.robot.face(r) -> 'calm' | 'fierce' | ... ; look.js asks it first */
  const FACES = ['calm', 'fierce', 'gold', 'shield', 'sneaky', 'fast', 'wise', 'boss'];
  const TRAIT_W = [[[1, 1], [7, 1], [9, 1]], [[0, 1], [8, -1]], [[3, 1]], [[6, 1]], [[4, 1]], [[2, 1]], [[5, 1]]];
  const TRAIT_FACE = ['fierce', 'shield', 'gold', 'wise', 'calm', 'sneaky', 'wise'];
  function traitV(w, D, t) {
    let v = 0;
    for (const [j, sg] of TRAIT_W[t]) v += sg * ((Number(w[j]) || 0) - (Number(D[j]) || 0));
    return v;
  }
  // robot.js may answer a key ('calm') or a file ('art/robots/calm.webp'): the key
  function faceKey(f) {
    const v = String(f || ''), cut = v.slice(v.lastIndexOf('/') + 1);
    return cut.endsWith('.webp') ? cut.slice(0, -5) : cut;
  }
  function ownFace(r) {
    if (M.robot && typeof M.robot.face === 'function') {
      try { return faceKey(M.robot.face(r)); } catch (e) { return ''; }   // robot.js mid-load: look.js's own reading
    }
    return '';
  }
  function faceOf(r) {
    const f = ownFace(r);
    if (f) return f;
    if (!r) return 'calm';
    if (r.boss) return 'boss';
    if (!Array.isArray(r.w)) return 'calm';
    const D = (M.robot && M.robot.DEF) || [], pace = Number(r.pace) || 620;
    let best = 'calm', bv = 0.05;                              // a robot that moved nowhere yet is calm
    for (let t = 0; t < TRAIT_W.length; t++) {
      const v = traitV(r.w, D, t);
      if (v > bv) { bv = v; best = TRAIT_FACE[t]; }
    }
    if ((620 - pace) / 300 > bv) best = 'fast';
    return best;
  }
  L.faceOf = faceOf;
  L.FACES = FACES;

  /* ================================================================ the font: the game's Fredoka, borrowed ========
   * The game inlines «GK Fredoka» (woff2 as a data URL) in its built style.css (900 KB: too big to link from here).
   * This page is a same-origin frame of the game, so the one @font-face rule is copied from the parent's sheets. A
   * plain browser (no parent) keeps the fallback stack (mundo.css --mu-fd). */
  L.font = '"GK Fredoka", ui-rounded, "SF Pro Rounded", Nunito, "Segoe UI", system-ui, sans-serif';
  const textW = new Map();
  function rulesOf(sh) {
    try { return sh.cssRules || []; } catch (e) { return []; }   // a sheet of another origin cannot be read: skip it
  }
  function fontRule(pd) {
    for (const sh of pd.styleSheets) {
      for (const r of rulesOf(sh)) {
        if (r.type === 5 && /GK Fredoka/.test(r.style.getPropertyValue('font-family'))) return r.cssText;
      }
    }
    return '';
  }
  function parentDoc() {
    try { return window.parent !== window ? window.parent.document : null; } catch (e) { return null; }   // another origin: no font to borrow
  }
  function borrowFont() {
    const pd = parentDoc();
    const css = pd ? fontRule(pd) : '';
    if (!css) return;
    const st = document.createElement('style');
    st.textContent = css;
    document.head.appendChild(st);
    try { document.fonts.load('400 16px "GK Fredoka"').then(() => { textW.clear(); kick(); }, () => {}); } catch (e) { /* old WebView: CSS still swaps it in */ }
  }
  borrowFont();

  /* ================================================================ colour helpers ============================== */
  const hexN = (h) => { const s = h.charAt(0) === '#' ? h.slice(1) : h; return Number.parseInt(s.length === 3 ? s.replace(/./g, '$&$&') : s, 16) || 0; };
  const hex = (n) => '#' + ((n & 0xffffff) | 0x1000000).toString(16).slice(1);
  const mixN = (a, b, t) => {
    const r = (a >> 16 & 255) + ((b >> 16 & 255) - (a >> 16 & 255)) * t, g = (a >> 8 & 255) + ((b >> 8 & 255) - (a >> 8 & 255)) * t, c = (a & 255) + ((b & 255) - (a & 255)) * t;
    return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(c);
  };
  const ch = (v, f) => Math.min(255, Math.trunc(v * f));
  const mulN = (a, f) => (ch(a >> 16 & 255, f) << 16) | (ch(a >> 8 & 255, f) << 8) | ch(a & 255, f);
  const isHex = (c) => typeof c === 'string' && c.charAt(0) === '#' && (c.length === 7 || c.length === 4);
  L.mix = (a, b, t) => hex(mixN(hexN(a), hexN(b), t));
  L.dark = (a, f) => hex(mulN(hexN(a), f));

  /* the map's colours: the game's board. Streets = the board's deep teal-blue; a block nobody can play = a step
     above the street (it recedes); a playable block of nobody's = the board's cream empty cell (it asks to be filled);
     the player's blocks = the game's tiles, one per solution piece (trencadís); other players = one strong colour each */
  const COL = L.COL = {
    near: '#2c5a6a', far: '#5f909b',          // street near the eye / far haze
    idle: '#4d7684',                           // a block nobody can play
    free: '#dcd5c7',                           // a playable block of nobody's (the game's empty cell)
    mine: '#7fb3a3',                           // the player's colour where one colour is needed (flags)
    plinth: '#9ff0d8',
    lamp: '#ffc874', lampCore: '#fff0c4',      // street lights
    netCore: '#e9fff8',                        // the bright core of S3's network lines
    myFlag: '#2a9d84',                         // the player's banner when they chose no colour
    bevel: '#fffaf0',                          // the light edge on the player's roofs
    boss: '#ecc77e',                           // a guardian's block (a landmark nobody holds)                         // the player's territory on the street
    win: '#ffd98a', winMine: '#ffeab0',        // lit windows
  };
  // by day the 2D map has the 3D view's daylight (gl.js DAYC): pale streets, a light sky, soft grey roofs, warm cream blocks to
  // win. HOUR = COL at night, DAY at noon, between them at dawn and dusk (theme())
  const DAY = { near: '#a9bcbf', far: '#cbe3ee', idle: '#93abb7', free: '#fbeccd', boss: '#f3bf55' };
  const HOUR = { idle: DAY.idle, free: DAY.free, boss: DAY.boss };
  // the game's light tiles (game/ui.js PALS.light.tiles) in the order of 1.4.0's roles (0 blue, 1 gold, 2 red, 3 teal,
  // 4 light, 5 sky): the duel's pieces and the trencadís of the player's blocks are the game's own colours
  const TILES = ['#86a8d8', '#e5b567', '#e39a85', '#7fb3a3', '#9cc27a', '#a99bd8'];
  if (Array.isArray(M.COL)) for (let i = 0; i < TILES.length && i < M.COL.length; i++) M.COL[i] = TILES[i];
  /* other players' colours (S2 picks by player id: M.look.ownerCol(id)): saturated, far from the pastel tiles, the
     cream and the street */
  L.OWNER = ['#e0533d', '#3d7fd9', '#9b59d0', '#f2a516', '#d94f8c', '#58b02c', '#e9772a', '#22a9c2'];
  L.ownerCol = (id) => {
    const s = String(id || '');
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) {
      h ^= s.codePointAt(i);
      h = Math.imul(h, 16777619);
    }
    return L.OWNER[(h >>> 0) % L.OWNER.length];
  };

  /* ================================================================ the sun over the city, now ==================
   * Elevation from the city's latitude / longitude and the UTC clock, so a city on the other side of the ocean is dark
   * when it is dark there; the player's own city follows the phone's clock either way. A city without coordinates
   * (S6 may set C.lat / C.lon) falls back to this table, then to the phone's clock (sunrise ~7:00, sunset ~19:30). */
  const SPOT = { valencia: [39.47, -0.38], madrid: [40.42, -3.7], barcelona: [41.39, 2.17], bilbao: [43.26, -2.93], sevilla: [37.39, -5.99],
    zaragoza: [41.65, -0.88], malaga: [36.72, -4.42], murcia: [37.98, -1.13], palma: [39.57, 2.65], laspalmas: [28.1, -15.41],
    valladolid: [41.65, -4.72], vigo: [42.24, -8.72], gijon: [43.54, -5.66], coruna: [43.36, -8.41], acoruna: [43.36, -8.41], granada: [37.18, -3.6],
    alicante: [38.35, -0.48], cordoba: [37.88, -4.78], sansebastian: [43.32, -1.98], donostia: [43.32, -1.98], pamplona: [42.82, -1.64],
    salamanca: [40.96, -5.66], santander: [43.46, -3.81], toledo: [39.86, -4.02], cadiz: [36.53, -6.29], oviedo: [43.36, -5.85], tenerife: [28.47, -16.25],
    santacruz: [28.47, -16.25], vitoria: [42.85, -2.67], logrono: [42.47, -2.45], burgos: [42.34, -3.7], leon: [42.6, -5.57], caceres: [39.47, -6.37],
    badajoz: [38.88, -6.97], almeria: [36.84, -2.46], huelva: [37.26, -6.95], jaen: [37.77, -3.79], castellon: [39.99, -0.05], tarragona: [41.12, 1.25],
    girona: [41.98, 2.82], lleida: [41.62, 0.62], santiagodecompostela: [42.88, -8.54], compostela: [42.88, -8.54],
    mexico: [19.43, -99.13], cdmx: [19.43, -99.13], guadalajara: [20.67, -103.35], monterrey: [25.67, -100.31], puebla: [19.04, -98.2],
    bogota: [4.6, -74.08], medellin: [6.25, -75.56], cali: [3.45, -76.53], cartagena: [10.4, -75.51], lima: [-12.05, -77.04], cusco: [-13.53, -71.97],
    santiago: [-33.45, -70.66], valparaiso: [-33.05, -71.62], buenosaires: [-34.6, -58.38], cordobaar: [-31.42, -64.18], rosario: [-32.95, -60.65],
    montevideo: [-34.9, -56.19], quito: [-0.22, -78.51], guayaquil: [-2.19, -79.89], caracas: [10.5, -66.92], habana: [23.13, -82.38],
    lahabana: [23.13, -82.38], asuncion: [-25.28, -57.63], lapaz: [-16.5, -68.15], sanjose: [9.93, -84.08], panama: [8.98, -79.52],
    guatemala: [14.63, -90.51], sansalvador: [13.69, -89.22], santodomingo: [18.48, -69.9], sanjuan: [18.47, -66.1], tegucigalpa: [14.07, -87.19],
    managua: [12.13, -86.25] };
  let cityId = '';
  /* ================================================================ the real weather ======================== *
   * GET /v1/city/weather (city_weather.py: met.no over the city's centre, cached 30 min on the server) every 30 min:
   * clouds grey the sky and soften the shadows; rain, storm and snow fall in a DOM layer (CSS, composited: the canvas
   * never redraws for it); fog hazes the far city. Debug: M.look.weather('rain' | 'snow' | 'fog' | 'storm' | 'cloud' | '') */
  const WX = { kind: '', at: 0, city: '', forced: false, wind: 0 };
  const WX_CLOUD = { cloud: 0.55, fog: 0.7, rain: 0.85, storm: 1, snow: 0.6 };
  const WX_NEAR = hexN('#3b4c53'), WX_FAR = hexN('#8e9ea4'), SNOW = hexN('#f3f7fa');
  let wxEl = null;
  function wxLayer() {
    if (wxEl || !document.body) return wxEl;
    wxEl = document.createElement('div');
    wxEl.className = 'mu-wx mu-onmap';
    wxEl.setAttribute('aria-hidden', 'true');
    const ui = document.getElementById('ui');
    document.body.insertBefore(wxEl, ui || null);   // under the HUD, over the canvas
    return wxEl;
  }
  function wxApply(kind) {
    const k = WX_CLOUD[kind] === undefined && kind !== 'clear' ? '' : kind;
    if (k === WX.kind && wxEl) return;
    WX.kind = k;
    const e = wxLayer();
    if (e) e.className = 'mu-wx mu-onmap' + (k ? ' mu-wx-' + k : '') + (WX.wind >= 8 ? ' mu-wx-windy' : '');
    const cr = document.getElementById('c');   // the weather's licence (CC BY 4.0) wants its credit next to OSM's
    if (cr) cr.textContent = k && !WX.forced ? '© OpenStreetMap · MET Norway' : '© OpenStreetMap';
    TH.key = '';
    theme(Date.now());
    kick();
  }
  function wxFetch() {
    const id = (M.sv && M.sv.city) || cityId, w = where();
    if (WX.forced || !w || !M.call || (WX.city === id && Date.now() - WX.at < 30 * 60000)) return;
    WX.city = id; WX.at = Date.now();
    M.call('GET', '/v1/city/weather?lat=' + w[0].toFixed(2) + '&lon=' + w[1].toFixed(2))
      .then((r) => { if ((M.sv && M.sv.city) === id && r) wxApply(String(r.kind || '')); }, () => { /* offline: the sky stays as it is */ });
  }
  // the day's rule already carries the city's weather (S2's city_wx over the same met.no cache): use it, skip a call
  function wxFromRules(d) {
    const w = (d && d.rule && d.rule.wx) || (M.rules && M.rules.wx ? M.rules.wx() : null), id = (M.sv && M.sv.city) || cityId;
    if (WX.forced || !w || typeof w.kind !== 'string' || (w.city && w.city !== id)) return;
    WX.city = id; WX.at = Date.now(); WX.wind = Number(w.wind) || 0;
    wxApply(w.kind);
    if (wxEl) wxEl.classList.toggle('mu-wx-windy', WX.wind >= 8);
  }
  L.weather = (kind) => { WX.forced = kind !== null && kind !== undefined; wxApply(WX.forced ? String(kind) : ''); if (!WX.forced) { WX.at = 0; wxFetch(); } };
  L.where = () => where();   // gl.js: the sun over the city on screen
  L.wx = WX;
  function where() {
    const C = M.C || {};
    if (typeof C.lat === 'number' && typeof C.lon === 'number') return [C.lat, C.lon];
    if (Array.isArray(C.ll) && C.ll.length === 2) return C.ll;
    const id = String(cityId || (M.sv && M.sv.city) || '').toLowerCase();
    return SPOT[id] || SPOT[id.replace(/[^a-z]/g, '')] || null;
  }
  L.force = null;    // a number = the sun's elevation in degrees (to look at the night by day: M.look.force = -20; M.kick())
  function sunElev(ms) {
    if (typeof L.force === 'number') return L.force;
    const d = new Date(ms), w = where();
    if (!w) { const h = d.getHours() + d.getMinutes() / 60; return 66 * Math.sin((h - 7.2) / 24 * 2 * Math.PI) - 8; }
    const N = (ms - Date.UTC(d.getUTCFullYear(), 0, 0)) / 864e5;
    const lat = w[0] * RAD, decl = 23.44 * RAD * Math.sin(2 * Math.PI * (284 + N) / 365);
    const ut = d.getUTCHours() + d.getUTCMinutes() / 60, H = (ut + w[1] / 15 - 12) * 15 * RAD;
    return Math.asin(Math.sin(lat) * Math.sin(decl) + Math.cos(lat) * Math.cos(decl) * Math.cos(H)) / RAD;
  }
  L.sun = sunElev;
  const clamp01 = (v) => Math.min(1, Math.max(0, v));
  const smooth = (v) => { v = clamp01(v); return v * v * (3 - 2 * v); };

  /* the theme of this minute: dayness d (0 night, 1 day), golden g (the glow around sunrise and sunset) */
  const TH = L.th = { d: 1, g: 0, el: 45, key: '', near: 0, far: 0, winA: 0, shA: 0, shCol: 'rgba(0,0,0,0)' };
  const WAR = hexN('#ff6a3d'), NIGHT = hexN('#16223a'), GOLD = hexN('#f2a96a'), N_NEAR = hexN('#14304a'), N_FAR = hexN('#335a8c'), G_NEAR = hexN('#d59a80'), G_FAR = hexN('#f0a07a');
  const tintCache = new Map(), litCache = new Map();
  let grad = null, gradKey = '';
  function theme(ms) {
    const el = sunElev(ms), d = smooth((el + 6) / 12), gl = el > -6 && el < 14 ? Math.max(0, 1 - Math.abs(el - 2) / 10) : 0;
    const war = M.night && M.night() ? 1 : 0;   // 21:00-22:00, «Hora de la guerra» (prizes ×2): an ember glow on the horizon
    const key = Math.round(d * 40) + ':' + Math.round(gl * 20) + ':' + war + ':' + WX.kind;
    TH.el = el;
    if (key === TH.key) return false;
    TH.key = key; TH.d = d; TH.g = gl; TH.war = war;
    const nr = mixN(hexN(DAY.near), G_NEAR, gl * 0.3), fr = mixN(hexN(DAY.far), G_FAR, gl * 0.75);
    for (const n of ['idle', 'free', 'boss']) HOUR[n] = L.mix(COL[n], DAY[n], d);
    const wc = WX_CLOUD[WX.kind] || 0;                          // the real weather greys the sky, softens the shadows
    TH.near = mixN(mixN(mixN(nr, WX_NEAR, wc * 0.5 * d), N_NEAR, 1 - d), WAR, war * 0.08);
    TH.far = mixN(mixN(mixN(fr, WX_FAR, wc * 0.6 * d), N_FAR, 1 - d), WAR, war * 0.34);
    TH.winA = smooth((0.62 - d * (1 - 0.35 * wc)) / 0.5);      // windows light up through dusk (earlier under a dark sky)
    TH.shA = (d * (0.2 + 0.08 * (1 - gl)) + (1 - d) * 0.16) * (1 - 0.6 * wc);   // long and faint at sunset, a contact shadow at night
    TH.shCol = 'rgba(6,18,28,' + TH.shA.toFixed(3) + ')';
    tintCache.clear(); litCache.clear(); gradKey = '';
    retint();
    return true;
  }
  /* a building colour at this hour: toward the night blue and darker, or warmed at the golden hour */
  function tint(col) {
    if (!isHex(col)) return col;
    let v = tintCache.get(col);
    if (v) return v;
    let n = hexN(col);
    if (WX.kind === 'snow') n = mixN(n, SNOW, 0.32);            // snow settles on the city
    if (TH.g > 0) n = mixN(n, GOLD, 0.18 * TH.g * TH.d);
    if (TH.d < 1) n = mulN(mixN(n, NIGHT, 0.3 * (1 - TH.d)), 1 - 0.12 * (1 - TH.d));
    v = hex(n);
    tintCache.set(col, v);
    return v;
  }
  L.tint = tint;
  /* a building of a playable block at this hour, anyone's or nobody's: a little of the night. Most people play in the
     evening: the blocks to win and the won ones keep their colour, the rest of the city goes to sleep around them */
  function tintLit(col) {
    if (!isHex(col) || (TH.d >= 1 && WX.kind !== 'snow')) return tint(col);
    let v = litCache.get(col);
    if (v) return v;
    let n = hexN(col);
    if (WX.kind === 'snow') n = mixN(n, SNOW, 0.18);
    if (TH.g > 0) n = mixN(n, GOLD, 0.18 * TH.g * TH.d);
    n = mulN(mixN(n, NIGHT, 0.14 * (1 - TH.d)), 1 - 0.04 * (1 - TH.d));
    v = hex(n);
    litCache.set(col, v);
    return v;
  }
  L.tintLit = tintLit;
  /* look at another hour now: M.look.force = -20 (night) / 2 (sunset) / null (the real sun); then M.look.retheme() */
  L.retheme = () => { TH.key = ''; theme(Date.now()); kick(); };
  /* the player's blocks are painted per building (b.c, the trencadís colour, set by core at load): keep the day colour in
     b.c0 and write the hour's into b.c, once per theme change (a few times an hour at most) */
  function retint() {
    const C = M.C;
    if (!C || !C.B) return;
    for (const b of C.B) {
      if (!b.c) continue;
      if (b.c0 === undefined || b.c !== b.c1) b.c0 = b.c;   // core coloured it afresh (a new city)
      b.c = b.c1 = tintLit(b.c0);
    }
  }

  /* the frame's background: core fills it with M.bg (a colour or, here, a gradient), once a frame. A module that wants
     its own (a duel's backdrop) sets M.bg = '#rrggbb'; M.bg = null gives the sky back */
  let bgOver = null, armedAt = 0;
  const BOARD_FAR = hexN('#3f7b8c'), BOARD_NEAR = hexN('#2a5566');
  // 0 (the city seen at an angle) .. 10 (looking straight down on a duel's board), in tenths: the gradient is rebuilt
  // at most 10 times in a camera flight
  function boardness() {
    const cam = M.cam;
    if (!cam || M.scene === 'map' || (M.scene === 'sheet' && M.under === 'map')) return 0;
    return Math.round(10 * smooth((0.62 - Math.sin(cam.t || 0)) / 0.42));
  }
  function sky() {
    armedAt = now0();
    if (bgOver) return bgOver;
    const H = M.H || 0, b = boardness(), gk = H + ':' + TH.key + ':' + b;
    if (!H || !M.g) return hex(TH.near);
    if (gk !== gradKey || !grad) {
      // the duel is the game's own board: as the camera comes down over a block the sky turns into the board's teal,
      // whatever the hour (dark cells on a night-navy sky did not read)
      const u = b / 10, far = mixN(TH.far, BOARD_FAR, u), near = mixN(TH.near, BOARD_NEAR, u);
      grad = M.g.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, hex(far));
      grad.addColorStop(0.5, hex(mixN(far, near, 0.72)));
      grad.addColorStop(1, hex(near));
      gradKey = gk;
      document.documentElement.style.setProperty('--mu-ground', hex(near));
    }
    return grad;
  }
  try {
    Object.defineProperty(M, 'bg', { configurable: true, enumerable: true, get: sky, set: (v) => { bgOver = v || null; } });
  } catch (e) { /* M frozen: core's own colour stays */ }

  /* ================================================================ per-city caches ============================ */
  let C0 = null, NK = 0;
  let kTop = new Float32Array(0), kTopB = new Int32Array(0), kH = new Float32Array(0), kRaw = [], kOwn = new Uint8Array(0), kMine = new Uint8Array(0);
  let kSp = [], kCloth = new Uint8Array(0), kGuard = new Uint8Array(0), kFace = [], kFlag = [], kCrown = new Uint8Array(0), kLm = new Uint8Array(0), kWon = new Uint8Array(0);
  let aFrom = new Float32Array(0), aTo = new Float32Array(0), aT0 = new Float64Array(0), seen = new Uint8Array(0);
  let hulls = [], hullsX = [];
  const PT = [0, 0];
  const pin = (x, y, h) => (M.Pin ? M.Pin(x, y, h, PT) : M.P(x, y, h));   // no allocation where core offers Pin
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  function chainPush(ch2, p) {
    while (ch2.length > 1 && cross(ch2[ch2.length - 2], ch2[ch2.length - 1], p) <= 0) ch2.pop();
    ch2.push(p);
  }
  function hull(pts) {                  // monotone chain over [[x, y]] -> Float32Array [x0, y0, x1, y1 ...]
    pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const lo = [], up = [];
    for (const p of pts) chainPush(lo, p);
    for (let i = pts.length - 1; i >= 0; i--) chainPush(up, pts[i]);
    lo.pop();
    up.pop();
    const h = [...lo, ...up], out = new Float32Array(h.length * 2);
    h.forEach((p, i) => { out[i * 2] = p[0]; out[i * 2 + 1] = p[1]; });
    return out;
  }
  function centre(b) {
    let x = 0, y = 0;
    for (const p of b.p) { x += p[0]; y += p[1]; }
    return [x / b.p.length, y / b.p.length];
  }
  // block i: its tallest building (the flag's pole, the confetti's roof) and the hull of its buildings (its shadow)
  function blockInfo(C, i) {
    const k = C.K[i], pts = [];
    let best = -1, bh = -1;
    for (const bi of k.b) {
      const b = C.B[bi];
      if (!b || !b.p) continue;
      if (b.h > bh) { bh = b.h; best = bi; }
      const step = Math.max(1, b.p.length >> 4);           // a hull needs no more than ~16 points of a courtyard ring
      for (let j = 0; j < b.p.length; j += step) pts.push([b.p[j][0], b.p[j][1]]);
    }
    kTopB[i] = best;
    if (best >= 0) {
      const m = centre(C.B[best]);
      kTop[i * 3] = m[0]; kTop[i * 3 + 1] = m[1]; kTop[i * 3 + 2] = bh;
    }
    hulls[i] = pts.length > 2 ? hull(pts) : new Float32Array(0);
    hullsX[i] = grow(hulls[i], 4.5);
  }
  // a hull pushed outward by d metres (from its centroid): the owner's plinth on the street around the block
  function grow(hl, d) {
    const n = hl.length / 2, out = new Float32Array(hl.length);
    let cx = 0, cy = 0;
    for (let j = 0; j < n; j++) { cx += hl[j * 2]; cy += hl[j * 2 + 1]; }
    cx /= n || 1; cy /= n || 1;
    for (let j = 0; j < n; j++) {
      const dx = hl[j * 2] - cx, dy = hl[j * 2 + 1] - cy, l = Math.hypot(dx, dy) || 1;
      out[j * 2] = hl[j * 2] + dx / l * d; out[j * 2 + 1] = hl[j * 2 + 1] + dy / l * d;
    }
    return out;
  }
  function alloc(n) {
    kTop = new Float32Array(n * 3); kTopB = new Int32Array(n).fill(-1); kH = new Float32Array(n).fill(0.22); kRaw = new Array(n).fill('');
    kOwn = new Uint8Array(n); kMine = new Uint8Array(n); kFlag = new Array(n).fill(''); kCrown = new Uint8Array(n); kLm = new Uint8Array(n); kWon = new Uint8Array(n); kFace = new Array(n).fill(''); kGuard = new Uint8Array(n); kCloth = new Uint8Array(n); kSp = new Array(n).fill(null);
    aFrom = new Float32Array(n); aTo = new Float32Array(n); aT0 = new Float64Array(n); seen = new Uint8Array(n);
    hulls = new Array(n); hullsX = new Array(n);
  }
  function prepCity() {
    const C = M.C;
    if (!C || !C.K) return false;
    if (C === C0) return true;
    C0 = C; NK = C.K.length;
    alloc(NK);
    for (let i = 0; i < NK; i++) blockInfo(C, i);
    retint();
    return true;
  }
  function kOf(d) {
    if (!d) return null;
    const k = d.k;
    if (typeof k === 'number') return M.C && M.C.K[k];
    return k && typeof k.i === 'number' ? k : null;
  }

  /* ================================================================ the style hook (kept LAST) ================
   * Reads what the other hooks decided (st.mine, st.owner, st.col, st.h, st.flag, st.crown, st.lm) and turns it into
   * the hour's colours, the animated height and the flag list the over layer draws. */
  const easeOut = (u) => 1 + 2.2 * Math.pow(u - 1, 3) + 1.2 * Math.pow(u - 1, 2);   // ~10 % overshoot, settles at 1
  const RISE = 950, SINK = 650;
  let animTill = 0, hasUnder = false;
  // a landmark nobody holds flies its building's name, cut to what reads on a pennant (whole words, <= 20 letters)
  const lmNames = new Map(), JOIN = new Set(['de', 'del', 'la', 'las', 'el', 'los', 'y', 'e', 'i', 'of', 'the', 'and',
    'do', 'da', 'dos', 'das', 'o', 'a', 'os', 'as', 'em', 'no', 'na', 'dels', 'les', 'els', 'en', 'al', 'per', 'eta', 'para', 'con', 'san', 'santa', 'são', 'sant', '-', '·']);
  // the kind of building says little on a flag: «Edificio de la Compañía Colonial» flies «Compañía Colonial»
  const KIND = new Set(['edificio', 'mercado', 'parroquia', 'iglesia', 'palacio', 'palacete', 'casa', 'museo', 'hotel', 'teatro', 'convento', 'monasterio', 'colegio', 'centro',
    'capilla', 'ermita', 'real', 'antiguo', 'antigua', 'igreja', 'capela', 'prédio', 'church', 'building', 'santuario', 'instituto', 'biblioteca', 'ayuntamiento', 'catedral', 'ministerio',
    'basílica', 'templo', 'parròquia', 'paróquia', 'església', 'igrexa', 'claustre', 'casa-palacio', 'palácio', 'vicepresidencia', 'aparcamientos', 'hospedería']);
  const SAINT = new Set(['san', 'santa', 'são', 'sant']);        // a name may start with these, never end
  const joins = (w) => JOIN.has(w.toLowerCase());
  const LM_MAX = 20;
  function takeWords(words, n) {
    const out = [];
    let len = 0;
    for (const w of words) {
      if (len + w.length > n) break;
      out.push(w);
      len += w.length + 1;
    }
    while (out.length > 1 && joins(out[out.length - 1])) out.pop();                 // never end on a joining word
    return out;
  }
  function shortName(full) {
    if (full.length <= LM_MAX + 4) return full;
    const words = full.split(/\s+/);
    let a = 0;
    while (a < words.length - 1 && (KIND.has(words[a].toLowerCase()) || (joins(words[a]) && !SAINT.has(words[a].toLowerCase())))) a++;
    const out = takeWords(words.slice(a), LM_MAX);
    // one word left of a longer name («Niñas») says nothing: its kind goes with it when the two fit
    if (out.length === 1 && a > 0) {
      let b = a - 1;
      while (b > 0 && !KIND.has(words[b].toLowerCase())) b--;
      const all = takeWords(words.slice(b), LM_MAX + 6);
      if (all.length > a - b) return all.join(' ');
    }
    return out.length ? out.join(' ') : full.slice(0, LM_MAX - 1) + '…';
  }
  function lmName(k) {
    const full = (k.names && k.names[0]) || '';
    let v = lmNames.get(full);
    if (v === undefined) { v = shortName(full); lmNames.set(full, v); }
    return v;
  }
  L.shortName = shortName;
  /* a guardian's name as the server sends it was cut at 24 letters («Edificio del Banco de»): the whole name of this city's
     block when one starts like it, else without its last joining words; '' = nothing worth saying (a hotel, a bank) */
  const cutNames = new Map();
  const cityNames = () => ((M.C && M.C.K) || []).flatMap((k) => k.names || []);
  L.fullName = (cut) => {
    const t = String(cut || '').trim();
    if (!t) return '';
    const key = cityId + '|' + t;
    let v = cutNames.get(key);
    if (v === undefined) {
      const whole = t.length > 12 ? cityNames().find((n) => n.startsWith(t)) : '';
      if (whole) v = shortName(whole);
      else v = M.cities && M.cities.brand && M.cities.brand(t) ? '' : takeWords(t.split(/\s+/), 60).join(' ');
      cutNames.set(key, v);
    }
    return v;
  };
  // st.flag: a string, or S2's owner object {nick, color, floors, pk}, or {text} (a landmark's name)
  function flagText(fl) {
    if (typeof fl === 'string') return fl;
    if (!fl) return '';
    return String(fl.nick || fl.text || fl.name || '');
  }
  function crownFor(st) {
    const pk = st.flag && st.flag.pk;
    if (pk && M.world && typeof M.world.crown === 'function') {
      try { return Math.trunc(Number(M.world.crown(pk)) || 0); } catch (e) { return 0; }   // S2's ranking not loaded yet
    }
    return Math.trunc(Number(st.crown) || 0) || crownOf(st.ownerId || st.owner);
  }
  const blockNo = (i) => T('Manzana ', 'Block ') + (i + 1);
  // the landmark's name; a guardian of the server's on a nameless block still says where it stands
  const guardText = (i, k, st) => lmName(k) || (st.flag ? L.fullName(flagText(st.flag)) || blockNo(i) : '');
  // what the other hooks said about block i
  function readStyle(i, k, st) {
    const mine = !!st.mine;
    kMine[i] = mine ? 1 : 0;
    kOwn[i] = mine || st.owner ? 1 : 0;
    kLm[i] = st.lm || st.landmark || k.lm ? 1 : 0;
    kGuard[i] = st.guard || (kLm[i] && !kOwn[i] && k.pc) ? 1 : 0;   // S2's guardian blocks, and a free playable landmark
    kSp[i] = st.sponsor && typeof st.sponsor === 'object' ? st.sponsor : null;   // S2: a real business sponsors it
    // a guardian's nick is its landmark's name as the server cut it («Mercado de»): the block's own name reads whole
    const txt = (kGuard[i] && !mine && !kSp[i] && guardText(i, k, st)) || flagText(st.flag) || (kLm[i] && !kOwn[i] ? lmName(k) : '');
    if (txt !== kFlag[i]) { kFlag[i] = txt; kFace[i] = txt ? faceFor(k, st) : ''; kCloth[i] = clothOf(st.flag && st.flag.skin); }   // only when the flag changes
    kCrown[i] = crownFor(st);
  }
  // the face on a block's flag: a landmark nobody holds = its guardian (boss); another player's = their robot's face
  /* flag cloths S3's shop sells (M.meta.flag(skin) -> 'cola' | 'pico' | 'recta' | 'franja' | 'estrella'): look.js draws
     all five, so the shop may sell them */
  const CLOTHS = ['cola', 'pico', 'recta', 'franja', 'estrella'];
  L.flagStyles = true;
  function clothOf(skin) {
    if (!skin || !M.meta || typeof M.meta.flag !== 'function') return 0;
    try { return Math.max(0, CLOTHS.indexOf(String(M.meta.flag(skin)))); } catch (e) { return 0; }   // meta.js mid-load: the swallowtail
  }
  function faceFor(k, st) {
    if (kGuard[k.i]) return 'boss';
    if (!kOwn[k.i]) return '';
    if (st.mine) return '';
    const o = st.flag && typeof st.flag === 'object' ? st.flag : null;
    if (o && o.skin && o.skin.f) return faceKey(o.skin.f);     // the face they bought in S3's shop
    let r = o && o.robot && o.robot.w ? o.robot : null;
    if (!r && M.opp) {
      try { r = M.opp(k); } catch (e) { r = null; }   // the owner's robot not synced yet: calm
    }
    return faceOf(r);
  }
  // a playable landmark nobody holds is a guardian's block: warm gold stone among the cream
  const mapCol = (k) => {
    if (!k.pc) return HOUR.idle;
    return k.lm ? HOUR.boss : HOUR.free;
  };
  // colours: another player's one colour, or the map's palette (the player's blocks keep their per-building tiles)
  function colours(i, k, st) {
    if (kGuard[i] && !st.mine) { kRaw[i] = HOUR.boss; st.col = tintLit(HOUR.boss); }   // a guardian's: gold stone
    else if (isHex(st.col)) { kRaw[i] = st.col; st.col = tintLit(st.col); }
    else kRaw[i] = st.mine ? COL.mine : mapCol(k);
    if (!st.base || st.base === '#56676a' || st.base === '#334143') st.base = mapCol(k);
    st.base = k.pc ? tintLit(st.base) : tint(st.base);
  }
  // height: every change of the target animates (a floor built, a block won or lost)
  function height(i, st, t) {
    const h = typeof st.h === 'number' ? st.h : 0.22;
    if (!seen[i]) { seen[i] = 1; aTo[i] = h; aFrom[i] = h; aT0[i] = 0; }
    else if (Math.abs(h - aTo[i]) > 1e-3 && kWon[i]) { aTo[i] = h; aFrom[i] = h; aT0[i] = 0; }   // a capture: core's rise wave lifts it
    else if (Math.abs(h - aTo[i]) > 1e-3) retarget(i, h, t);
    st.h = curH(i, t);
    kH[i] = st.h;
  }
  function retarget(i, h, t) {
    aFrom[i] = curH(i, t); aTo[i] = h; aT0[i] = reduce ? 0 : t;
    kick();
    if (reduce) return;
    animTill = Math.max(animTill, t + RISE);
    if (h <= aFrom[i] + 0.04) return;
    puff(i);
    if (kMine[i]) pop(i, 'city/crane', 0);                   // a floor of mine went up
  }
  function hook(k, st) {
    if (!st || !k || typeof k.i !== 'number') return;
    if (C0 !== M.C) prepCity();
    const i = k.i;
    if (i >= NK) return;
    const t = now0();
    readStyle(i, k, st);
    colours(i, k, st);
    height(i, st, t);
    // a block just won: its confetti once the city is back on screen (the camera tilted over the map again)
    if (kWon[i] && st.mine && onMap() && M.cam && Math.sin(M.cam.t) > 0.45) { kWon[i] = 0; burst(i, 90, 1, 220); pop(i, 'city/flag', 120); }
    // no under layer in the renderer: shadows go down after the last block's style, before the first building
    if (i === NK - 1 && !hasUnder && armedAt && t - armedAt < 40) { armedAt = 0; shadows(M.g); }
  }
  function curH(i, t) {
    if (!aT0[i]) return aTo[i];
    const up = aTo[i] > aFrom[i], u = (t - aT0[i]) / (up ? RISE : SINK);
    if (u >= 1) { aT0[i] = 0; return aTo[i]; }
    return aFrom[i] + (aTo[i] - aFrom[i]) * (up ? easeOut(Math.max(0, u)) : smooth(u));
  }
  L.hook = hook;
  function keepHookLast() {
    const H = M.styleHooks;
    if (!Array.isArray(H) || H[H.length - 1] === hook) return;
    const at = H.indexOf(hook);
    if (at >= 0) H.splice(at, 1);
    H.push(hook);
  }
  /* the season's top 3: M.world.season.top = [{id, nick}] or [id], best first (S2) */
  function crownOf(id) {
    if (!id) return 0;
    const s = M.world && M.world.season, top = s && (s.top || s.rank);
    if (!Array.isArray(top)) return 0;
    for (let r = 0; r < 3 && r < top.length; r++) {
      const e = top[r];
      if (e === id || (e && (e.id === id || e.pid === id || e.nick === id))) return r + 1;
    }
    return 0;
  }

  /* ================================================================ shadows (under the buildings) ============= */
  let shX = 0, shY = 0;
  function shadows(g) {
    const cam = M.cam, P = M.P, C = M.C;
    if (!g || !cam || !P || !C || !NK || TH.shA <= 0.01) return;
    if (Math.sin(cam.t || 0) < 0.05) return;                  // the duel's top-down board: no city to shade
    // the light: a still key light from the upper left of the screen (the map turns, the light does not); the shadow
    // grows long as the sun lowers; at night only a short contact shadow
    const c = Math.cos(cam.r || 0), s = Math.sin(cam.r || 0), ux = 0.8, uy = 0.6;
    const len = TH.d > 0.2 ? Math.min(1.5, 0.34 / Math.max(0.2, Math.tan(Math.max(5, TH.el) * RAD))) : 0.14;
    shX = (ux * c + uy * s) * len; shY = (-ux * s + uy * c) * len;
    const ga = g.globalAlpha;
    g.globalAlpha = 1;
    g.fillStyle = TH.shCol;
    g.beginPath();
    for (let i = 0; i < NK; i++) shadowOf(g, C, i);
    g.fill();
    plinths(g);
    if (TH.winA > 0.12 && L.streetLights) streetLights(g);
    g.globalAlpha = ga;
  }
  /* S3's «red»: the player's owned blocks joined into a network, drawn as arcs of light from roof to roof (a wide soft
     stroke and a bright core, stronger at night). M.meta.network() -> [[a, b], ...] block indices (or a flat [a, b ...]);
     read on 'hud' / 'meta:network' / a new city, never per frame */
  let netK = new Int32Array(0), netN = 0;
  const kIndex = (a) => (typeof a === 'object' && a ? a.i : Number(a));
  function readNet() {
    netN = 0;
    if (!M.meta || typeof M.meta.network !== 'function' || !NK) return;
    let raw = null;
    try { raw = M.meta.network(); } catch (e) { raw = null; }   // meta.js mid-change: no lines this time
    const list = Array.isArray(raw) ? raw.flat() : [];
    const n = Math.floor(list.length / 2);
    if (netK.length < n * 2) netK = new Int32Array(n * 2 + 8);
    for (let e = 0; e < n; e++) {
      const a = kIndex(list[e * 2]), b = kIndex(list[e * 2 + 1]);
      if (a >= 0 && a < NK && b >= 0 && b < NK && kTopB[a] >= 0 && kTopB[b] >= 0) { netK[netN * 2] = a; netK[netN * 2 + 1] = b; netN++; }
    }
    kick();
  }
  function netPath(g) {
    g.beginPath();
    for (let e = 0; e < netN; e++) {
      const a = netK[e * 2], b = netK[e * 2 + 1];
      let p = P_(a, false);
      const x0 = p[0], y0 = p[1];
      p = P_(b, false);
      const x1 = p[0], y1 = p[1], lift = Math.min(60, 18 + Math.hypot(x1 - x0, y1 - y0) * 0.22);
      g.moveTo(x0, y0);
      g.quadraticCurveTo((x0 + x1) / 2, Math.min(y0, y1) - lift, x1, y1);
    }
  }
  function network(g) {
    if (!netN || !onMap() || (M.cam && Math.sin(M.cam.t) < 0.5)) return;
    const z = (M.cam && M.cam.z) || 1, night = 1 - TH.d, ga = g.globalAlpha;
    g.lineCap = 'round'; g.lineJoin = 'round';
    netPath(g);
    g.strokeStyle = COL.plinth;
    g.globalAlpha = ga * (0.22 + 0.2 * night); g.lineWidth = Math.min(10, 4 + 2 * z);
    g.stroke();
    g.globalAlpha = ga * (0.7 + 0.3 * night); g.lineWidth = Math.min(3, 1.2 + 0.5 * z);
    g.strokeStyle = COL.netCore;
    g.stroke();
    g.globalAlpha = ga;
  }
  /* territory: the street around every owned block takes its owner's colour, faintly (the player's own a little
     stronger, and more at night: lit where people play). One fill per owned block, under the buildings */
  function plinths(g) {
    const a0 = 0.16 + 0.12 * (1 - TH.d);
    for (let i = 0; i < NK; i++) {
      if (!kOwn[i]) continue;
      const hl = hullsX[i];
      if (!hl || hl.length < 6 || offMap(i)) continue;
      g.globalAlpha = kMine[i] ? a0 + 0.08 : a0;
      g.fillStyle = kMine[i] ? COL.plinth : kRaw[i] || COL.free;
      g.beginPath();
      ring(g, hl, 0, 0);
      g.fill();
    }
    g.globalAlpha = 1;
  }
  /* street lights at dusk and night: a warm lamp on the street at each corner of every block's outline (the grown hull),
     a soft pool and a bright dot; two paths for the whole city, culled per block */
  L.streetLights = true;   // props.js (S11) may draw its own lamp posts and set this false
  function streetLights(g) {
    const z = (M.cam && M.cam.z) || 1, a = smooth((TH.winA - 0.12) / 0.5), r = Math.min(9, 3.5 + 2.2 * z), d = Math.min(2.4, 0.9 + 0.45 * z);
    g.fillStyle = COL.lamp;
    g.globalAlpha = 0.16 * a;
    g.beginPath();
    for (let i = 0; i < NK; i++) lampsOf(g, i, r, true);
    g.fill();
    g.globalAlpha = 0.9 * a;
    g.fillStyle = COL.lampCore;
    g.beginPath();
    for (let i = 0; i < NK; i++) lampsOf(g, i, d, false);
    g.fill();
  }
  function lampsOf(g, i, r, pool) {
    const hl = hullsX[i];
    if (!hl || hl.length < 6 || offMap(i)) return;
    for (let j = 0; j < hl.length; j += 2) {
      const p = pin(hl[j], hl[j + 1], 0);
      if (pool) { g.moveTo(p[0] + r, p[1]); g.ellipse(p[0], p[1], r, r * 0.55, 0, 0, 6.2832); }
      else g.rect(p[0] - r / 2, p[1] - r / 2, r, r);
    }
  }
  function offMap(i) {
    const q = pin(kTop[i * 3], kTop[i * 3 + 1], 0), mg = 240;
    return q[0] < -mg || q[0] > M.W + mg || q[1] < -mg || q[1] > M.H + mg;
  }
  // a closed ring of world points (offset ox, oy) into the current path, through the camera
  function ring(g, hl, ox, oy) {
    let p = pin(hl[0] + ox, hl[1] + oy, 0);
    g.moveTo(p[0], p[1]);
    for (let j = 2; j < hl.length; j += 2) {
      p = pin(hl[j] + ox, hl[j + 1] + oy, 0);
      g.lineTo(p[0], p[1]);
    }
    g.closePath();
  }
  // block i's hull moved away from the light by its height, added to the one path (culled off screen)
  function shadowOf(g, C, i) {
    const hl = hulls[i];
    if (!hl || hl.length < 6 || offMap(i)) return;
    const tb = kTopB[i], bh = (tb >= 0 ? C.B[tb].h : 10) * 0.6 * (kH[i] || 0.22);
    ring(g, hl, shX * bh, shY * bh);
  }
  function under(g) {
    hasUnder = true;
    keepHookLast();
    if (prepCity() && !(M.gl && M.gl.on)) shadows(g);   // the 3D view casts real ones
    return false;
  }
  L.under = under;

  /* ================================================================ lit windows ============================== *
   * M.bldAfter(g, b, s, t) is called by the map renderer right after it draws building b (s = base points, t = roof
   * points, screen px [x, y]); it lights windows on the walls that face the camera. A building of the player's lights
   * 62 % of its windows; another player's: 45 % of buildings, 40 % of windows; nobody's: 14 % of buildings, 30 %. */
  function hash(a, b) {
    let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35);
    h ^= h >>> 13;
    h = Math.imul(h, 0x27d4eb2f);
    return (h ^ (h >>> 16)) >>> 0;
  }
  // per building kind (0 nobody's, 1 another player's, 2 the player's): % of buildings lit, % of their windows lit
  const LIT_B = [14, 45, 100], LIT_W = [30, 40, 62];
  const WIN = { z: 1, fls: 1, rowH: 1, wh: 1, lit: 0, id: 0, any: false };   // one reused scratch object (no per-frame allocation)
  function winId(b) {
    if (!b.wid) b.wid = Math.trunc(b.m ? b.m[0] * 7.3 + b.m[1] * 13.1 : b.h * 31) || 1;
    return b.wid;
  }
  function signedArea(s) {
    let area = 0;
    for (let j = 0; j < s.length - 1; j++) area += s[j][0] * s[j + 1][1] - s[j + 1][0] * s[j][1];
    return area > 0 ? 1 : -1;
  }
  // the lit windows of one wall (s[j-1] -> s[j]) into the current path
  function wallWindows(g, s, j, sg) {
    const ax = s[j - 1][0], ay = s[j - 1][1], dx = s[j][0] - ax, dy = s[j][1] - ay;
    if (-dx * sg <= 0.5) return;                              // the wall faces away (or is seen edge-on)
    const len = Math.hypot(dx, dy);
    if (len < 5) return;
    const cols = Math.max(1, Math.floor(len / Math.max(4.5, 3.8 * WIN.z))), ww = Math.max(1, Math.abs(dx) / cols * 0.45);
    for (let r = 0; r < WIN.fls; r++) {
      for (let c = 0; c < cols; c++) {
        if (hash(WIN.id * 64 + j, r * 97 + c) % 100 >= WIN.lit) continue;
        const u = (c + 0.5) / cols;
        g.rect(ax + dx * u - ww / 2, ay + dy * u - WIN.rowH * (r + 0.72) - WIN.wh / 2, ww, WIN.wh);
        WIN.any = true;
      }
    }
  }
  /* the player's roofs carry the tile's light bevel (the game's pieces have it): the roof edges that face up the screen,
     in one light stroke. Only the player's buildings (a few dozen), so the city's own stay matt */
  function roofGloss(g, t, sg) {
    let any = false;
    g.beginPath();
    for (let j = 1; j < t.length; j++) {
      const ax = t[j - 1][0], ay = t[j - 1][1], dx = t[j][0] - ax;
      if (dx * sg <= 0.5) continue;
      g.moveTo(ax, ay); g.lineTo(t[j][0], t[j][1]);
      any = true;
    }
    if (!any) return;
    const ga = g.globalAlpha;
    g.globalAlpha = ga * (0.35 + 0.3 * TH.d);
    g.strokeStyle = COL.bevel; g.lineWidth = Math.min(2.2, 0.9 + 0.35 * ((M.cam && M.cam.z) || 1)); g.lineCap = 'round';
    g.stroke();
    g.globalAlpha = ga;
  }
  /* the holidays (12 Dec - 6 Jan): strings of coloured bulbs along the player's roofs once the windows light up.
     Still (no twinkle: nothing redraws for it); one path per colour per building */
  const XMAS = ['#ff5a4e', '#ffd257', '#6fdc7e', '#7fc8ff', '#fff4d6'];
  function holidays() {
    const d = new Date(), m = d.getMonth(), day = d.getDate();
    return (m === 11 && day >= 12) || (m === 0 && day <= 6);
  }
  let xmasOn = holidays();
  function bulbs(g, t, sg) {
    const z = (M.cam && M.cam.z) || 1, step = Math.max(6, 7 * Math.sqrt(z)), r = Math.min(2.6, 1.25 + 0.35 * z);
    const ga = g.globalAlpha;
    g.globalAlpha = ga * smooth((TH.winA - 0.15) / 0.4);
    let c = 0;
    for (const col of XMAS) {          // no closure per building per frame
      g.fillStyle = col;
      g.beginPath();
      bulbPass(g, t, sg, step, r, c++);
      g.fill();
    }
    g.globalAlpha = ga;
  }
  // the bulbs of colour c along the roof edges that face the camera (and the light-facing ones: the whole front ring)
  function bulbPass(g, t, sg, step, r, c) {
    let n = 0;
    for (let j = 1; j < t.length; j++) {
      const ax = t[j - 1][0], ay = t[j - 1][1], dx = t[j][0] - ax, dy = t[j][1] - ay, len = Math.hypot(dx, dy);
      if (-dx * sg <= 0.5 || len < step) continue;
      const k = Math.floor(len / step);
      for (let q = 0; q < k; q++, n++) {
        if (n % XMAS.length !== c) continue;
        const u = (q + 0.5) / k, x = ax + dx * u, y = ay + dy * u + 1.2;
        g.moveTo(x + r, y);
        g.arc(x, y, r, 0, 6.2832);
      }
    }
  }
  function bldAfter(g, b, s, t) {
    if (!b || !s || !t || s.length < 4 || !b.k) return;
    const i = b.k.i;
    if (kMine[i]) roofGloss(g, t, signedArea(s));
    if (kMine[i] && xmasOn && TH.winA > 0.15) bulbs(g, t, signedArea(s));
    if (TH.winA <= 0.03) return;
    const kind = kMine[i] ? 2 : kOwn[i], id = winId(b);
    if (hash(id, 1) % 100 >= LIT_B[kind]) return;
    const hpx = s[0][1] - t[0][1];
    if (hpx < 5) return;
    WIN.z = (M.cam && M.cam.z) || 1; WIN.lit = LIT_W[kind]; WIN.id = id; WIN.any = false;
    WIN.fls = Math.max(1, Math.min(14, Math.floor(hpx / Math.max(3.6, 2.5 * WIN.z))));
    WIN.rowH = hpx / (WIN.fls + 0.35); WIN.wh = Math.max(1, WIN.rowH * 0.42);
    const sg = signedArea(s), ga = g.globalAlpha;
    g.globalAlpha = ga * TH.winA * (kind === 2 ? 1 : 0.85);
    g.fillStyle = kind === 2 ? COL.winMine : COL.win;
    g.beginPath();
    for (let j = 1; j < s.length; j++) wallWindows(g, s, j, sg);
    if (WIN.any) g.fill();
    g.globalAlpha = ga;
  }
  L.bldAfter = bldAfter;
  M.bldAfter = bldAfter;

  /* ================================================================ flags + crowns ========================== */
  const FMAX = 5, cand = [], placed = new Float32Array(FMAX * 4);
  const CROWN = ['', '#ffc53a', '#e4e9ee', '#e89a5c'], CROWN_D = ['', '#b8761a', '#8a949e', '#9a5a26'];
  const FONT13 = '400 13px ' + L.font, FONT10 = '400 10px ' + L.font;
  function onMap() { return M.scene === 'map' || (M.scene === 'sheet' && M.under === 'map'); }
  function flags(g) {
    const P = M.P, cam = M.cam;
    if (!P || !NK || !onMap() || (cam && Math.sin(cam.t) < 0.5)) { fShown.clear(); lastGot = 0; return false; }
    if (fCity !== M.C) { fShown.clear(); fCity = M.C; }
    collectFlags();
    bossAt();
    const n = cand.length / 4;
    if (!n && !fShown.size) { lastGot = 0; return false; }
    g.font = FONT13;
    g.textBaseline = 'middle';
    g.textAlign = 'left';
    g.lineJoin = 'round';
    for (const f of fShown.values()) f.on = false;
    let got = 0;
    for (let pass = 0; pass < n && got < FMAX; pass++) {
      const a = bestFlag(n);
      if (a < 0) break;
      cand[a * 4 + 3] = 1e10;
      if (placeFlag(cand[a * 4], cand[a * 4 + 1], cand[a * 4 + 2], got)) got++;
    }
    lastGot = got;
    return drawFlags(g);
  }
  /* 1.6.1: a flag that stands keeps standing while the map moves (it only gives way when it no longer fits), and it comes
     and goes in 150 ms. Picked afresh each frame, names jumped from block to block and flipped sides under the finger.
     fShown: block -> { on: placed in this frame, a: 0..1, left, ...what drawFlag needs } */
  const fShown = new Map(), FADE = 150;
  let fLast = 0, fCity = null;
  function drawFlags(g) {
    const now = now0(), dt = Math.min(50, now - fLast), ga = g.globalAlpha;
    fLast = now;
    let more = false;
    for (const [i, f] of fShown) {
      f.a = fadeTo(f.a, f.on, dt);
      if (!f.on && f.a > 0 && !follow(i, f)) f.a = 0;
      if (f.a <= 0 && !f.on) { fShown.delete(i); continue; }
      if (f.a < 1) more = true;
      g.globalAlpha = ga * f.a;
      drawFlag(g, f);
    }
    g.globalAlpha = ga;
    return more;
  }
  // a flag on its way out stays on its own roof
  function follow(i, f) {
    if (i >= NK || kTopB[i] < 0 || !f.txt) return false;
    const q = pin(kTop[i * 3], kTop[i * 3 + 1], kTop[i * 3 + 2] * (kH[i] || 0.22));
    f.x = q[0]; f.y = q[1]; f.top = q[1] - 34;
    return true;
  }
  // candidates: blocks with a flag text whose roof is on screen, clear of the HUD bands; nearer the middle first,
  // crowns and landmarks a little ahead. cand = [i, x, y, score] * n (one reused array)
  /* the top band flags keep clear of: the city plate, the message, S2's news and league lines (measured on 'hud', not
     per frame); a flag stands ~40 px above its roof */
  let bandTop = 120, bandBot = 1e6;
  L.bandTop = () => bandTop;   // the y under the top HUD column (plate, message, news, league): canvas markers stay below it
  // may a canvas marker stand at x, y? never under the rail, the top column or the chips and buttons at the bottom
  L.clear = (x, y) => x >= 8 && x <= M.W - 82 && y >= bandTop && y <= Math.min(bandBot, M.H - 158);
  function measureBand() {
    // offsetTop, not the painted place: the bars may be sliding in at this moment
    bandBot = 1e6;
    for (const sel of ['.mu-rules', '.fi-nx']) {
      const low = document.querySelector(sel);
      if (low && low.offsetHeight > 0) bandBot = Math.min(bandBot, low.offsetTop - 6);
    }
    const plate = document.getElementById('top');
    let b = 138 + (plate && plate.offsetHeight > 0 ? plate.offsetTop : 12);   // room for a toast or a news line of two lines, always: the name flags never step aside for one
    for (const sel of ['#top', '#msg', '.wo-feed', '.mo-ev']) {
      const e = document.querySelector(sel);
      const r = e && e.getBoundingClientRect ? e.getBoundingClientRect() : null;
      if (r && r.height > 0 && r.bottom > b) b = r.bottom;
    }
    bandTop = b + 42;
    fitRail(bandBot);
  }
  /* a short screen (a 360 px phone with the three-button bar): the rail gives up size, then its words, until it ends above
     the chips. Measured from its full size each time the space changes */
  let railKey = '';
  function fitRail(bot) {
    if (!rail || !rail.getBoundingClientRect || rail.offsetHeight <= 0 || bot > 1e5) return;
    const key = Math.round(bot) + ':' + M.W + 'x' + M.H + ':' + rail.offsetHeight;
    if (key === railKey) return;
    rail.classList.remove('lk-r1', 'lk-r2');
    for (const c of ['lk-r1', 'lk-r2']) if (rail.offsetTop + rail.offsetHeight > bot) rail.classList.add(c);
    railKey = Math.round(bot) + ':' + M.W + 'x' + M.H + ':' + rail.offsetHeight;
  }
  /* the player's own banner: one flag over their tallest block (their name, their robot's face, their colour), so the
     map says whose city this is becoming. Name and face are read on 'hud', never per frame */
  const ME = { nick: '', face: 'calm', col: '', cloth: 0 };
  let myK = -1;
  function readMe() {
    const m = M.me ? M.me() : null;                 // core's me() never throws (the bridge call is guarded there)
    ME.nick = String((m && m.nick) || '').slice(0, 16);
    const c = M.meta && M.meta.colour ? M.meta.colour() : '';
    ME.col = isHex(c) ? c : '';
    ME.cloth = M.meta && M.meta.skin ? clothOf(M.meta.skin()) : 0;
  }
  // the player's tallest block on screen (clear of the HUD), or -1
  function myBest(W, H) {
    let best = -1, bh = 0;
    if (!ME.nick) return -1;
    for (let i = 0; i < NK; i++) {
      const h = kH[i] + (i === myK ? 0.5 : 0);   // the banner stays where it is unless another block is clearly taller
      if (!kMine[i] || kTopB[i] < 0 || h <= bh) continue;
      const q = pin(kTop[i * 3], kTop[i * 3 + 1], kTop[i * 3 + 2] * kH[i]);
      if (!L.clear(q[0], q[1])) continue;
      bh = h; best = i;
    }
    return best;
  }
  const flagOf = (i) => (i === myK ? ME.nick : kFlag[i]);
  // who gets a flag first: how much nearer to the middle of the screen a block counts
  const flagBonus = (i) => (kCrown[i] ? 120 : 0) + (kLm[i] || kGuard[i] ? 40 : 0) + (kSp[i] ? 30 : 0) + (i === myK ? 400 : 0) + (fShown.has(i) ? 220 : 0);
  function collectFlags() {
    const W = M.W, H = M.H, cx = W / 2, cy = H * 0.48;
    cand.length = 0;
    myK = myBest(W, H);
    for (let i = 0; i < NK; i++) {
      if ((!kFlag[i] && i !== myK) || kTopB[i] < 0) continue;
      const q = pin(kTop[i * 3], kTop[i * 3 + 1], kTop[i * 3 + 2] * (kH[i] || 0.22));
      if (!L.clear(q[0], q[1])) continue;   // never under the rail or the bands
      cand.push(i, q[0], q[1], Math.hypot(q[0] - cx, q[1] - cy) - flagBonus(i));
    }
  }
  function bestFlag(n) {
    let bi = -1, bs = 1e9;
    for (let a = 0; a < n; a++) {
      const sc = cand[a * 4 + 3];
      if (sc < bs) { bs = sc; bi = a; }
    }
    return bi;
  }
  // the boss of the day (duel.js draws its face and «Jefe» 42 m over its block): no flag stands on it
  const JR = { on: false, x: 0, y: 0 };
  function bossAt() {
    const k = M.duel && M.duel.jefe ? M.duel.jefe() : null;
    JR.on = !!k;
    if (!k) return;
    const p = pin((k.x0 + k.x1) / 2, (k.y0 + k.y1) / 2, 42);
    JR.x = p[0]; JR.y = p[1];
  }
  let lastGot = 0;
  function fadeTo(a, on, dt) {   // one step of a sign's opacity, in or out
    const step = on ? dt : -dt;
    return reduce ? Number(!!on) : Math.max(0, Math.min(1, a + step / FADE));
  }
  /* the other signs of the map (a district's count, a team's name, the boss) come and go the same way: const A = M.look.fader();
     A.at(key, shown) -> its opacity now (0 = do not draw); A.more() at the end of the layer -> true while one is changing */
  L.fader = () => {
    const at = new Map();
    let last = 0, dt = 0, busy = false, city = null;
    return {
      begin() { const n = now0(); dt = Math.min(50, n - last); last = n; busy = false; if (city !== M.C) { at.clear(); city = M.C; } },
      at(key, on) {
        const a = at.get(key) || 0, b = fadeTo(a, on, dt);
        if (b !== (on ? 1 : 0)) busy = true;
        if (b !== a) at.set(key, b);
        return b;
      },
      more: () => busy,
    };
  };
  // is a flag standing in this box? (the last frame's flags: S3's district counts keep out of them)
  L.flagIn = (x0, y0, x1, y1) => overlaps(x0 - 6, y0 - 6, x1 + 6, y1 + 6, lastGot);
  function overlaps(r0, r1, r2, r3, got) {
    for (let p = 0; p < got; p++) {
      const o = p * 4;
      if (r0 < placed[o + 2] && r2 > placed[o] && r1 < placed[o + 3] && r3 > placed[o + 1]) return true;
    }
    return false;
  }
  // the picture at the pole end: a sponsored free block's logo, my robot's face on my banner, else the block's face
  function flagFace(i, sp) {
    if (sp && !kOwn[i]) return spLogo(sp);
    const fk = i === myK ? ME.face : kFace[i];
    return fk ? img('robots/' + fk) : null;
  }
  function flagCloth(i, sp) {
    if (sp && !kOwn[i]) return 2;                              // a business: the square cloth
    return i === myK ? ME.cloth : kCloth[i];
  }
  function flagRoom(cr, face, cloth) {   // -> [width for what stands beside the name, height over the cloth]
    let extra = 0, lift = 0;
    if (cr) { extra = 18; lift = 4; }
    if (face) { extra = 24; lift = cr ? 22 : 8; }             // the face sits at the pole end, the crown on its head
    if (cloth === 4) extra += 10;                              // room for the star at the free end
    return [extra, lift];
  }
  function placeFlag(i, x, y, got) {
    const cr = kCrown[i], txt = flagOf(i), was = fShown.get(i);
    const sp = kSp[i], face = flagFace(i, sp), cloth = flagCloth(i, sp);
    const [extra, lift] = flagRoom(cr, face, cloth);
    const full = Math.min(170, measure(M.g, txt)), top = y - 34, w = full + 18 + extra;
    // near the rail the cloth flies to the left of its pole; it turns back only with room to spare
    const left = x + w > M.W - (was && was.left ? 104 : 80);
    if (left && x - w < 10) return false;                    // no room on either side: a name squeezed or cut says nothing
    const r0 = left ? x - w - 4 : x - 6, r1 = top - lift, r2 = left ? x + 6 : x + w + 4, r3 = y + (sp ? 14 : 2);
    if (overlaps(r0, r1, r2, r3, got) || (JR.on && r0 < JR.x + 30 && r2 > JR.x - 30 && r1 < JR.y + 16 && r3 > JR.y - 54)) return false;
    placed[got * 4] = r0; placed[got * 4 + 1] = r1; placed[got * 4 + 2] = r2; placed[got * 4 + 3] = r3;
    const f = was || { a: 0, fh: 22 };
    if (f.a > 0 && f.left !== left) f.a = 0.01;              // it turns round: the new side fades in
    Object.assign(f, { on: true, i, x, y, top, txt, tw: full, fw: w, cr, left, face, cloth, sp });
    if (!was) fShown.set(i, f);
    return true;
  }
  function measure(g, s) {
    let w = textW.get(s);
    if (w !== undefined) return w;
    w = g.measureText(s).width;
    if (textW.size > 400) textW.clear();
    textW.set(s, w);
    return w;
  }
  const darkC = new Map();
  function darkOf(c, f) {
    const k = c + f;
    let v = darkC.get(k);
    if (!v) { v = L.dark(c, f); darkC.set(k, v); }
    return v;
  }
  // a guardian's pennant: black and gold, like boss.webp; an owner's: their colour, white words outlined in its dark
  const LM_LOOK = { face: '#2e2b2a', edge: '#b98417', ink: '#ffd257', ol: '' }, OWN_LOOK = { face: '', edge: '', ink: '#fff', ol: '' };
  function flagLook(f) {
    if (kGuard[f.i]) return LM_LOOK;               // a landmark nobody holds: its guardian's black and gold
    const spc = f.sp && !kOwn[f.i] && isHex(f.sp.color) ? f.sp.color : '';
    const raw = spc || (f.i === myK && (ME.col || COL.myFlag)) || kRaw[f.i] || COL.free;
    OWN_LOOK.face = raw; OWN_LOOK.edge = darkOf(raw, 0.62); OWN_LOOK.ol = darkOf(raw, 0.42);
    return OWN_LOOK;
  }
  function drawFlag(g, f) {
    const c = flagLook(f), x = f.x, top = f.top, fh = f.fh;
    // the pole, from the roof
    g.strokeStyle = '#3a2a1e'; g.lineWidth = 2; g.lineCap = 'round';
    g.beginPath(); g.moveTo(x, f.y); g.lineTo(x, top - 3); g.stroke();
    g.fillStyle = '#ffd257'; g.beginPath(); g.arc(x, top - 4, 2.6, 0, 6.2832); g.fill();
    // the cloth: a pennant with a swallowtail, its dark lip under it, the gloss on its top half
    const nt = 6, x0 = f.left ? x - 1 - f.fw : x + 1, x1 = x0 + f.fw;
    g.fillStyle = c.edge;
    pennant(g, x0, top + 2.5, x1, fh, nt, f);
    g.fillStyle = c.face;
    pennant(g, x0, top, x1, fh, nt, f);
    clothMark(g, f, x0, x1, c);
    g.fillStyle = 'rgba(255,255,255,.26)';
    g.fillRect(f.left ? x0 + nt : x0, top, f.fw - nt, fh * 0.44);
    const tx = flagBadge(g, f, x0, x1, f.left ? x0 + nt + 5 : x0 + 7);
    if (c.ol) { g.strokeStyle = c.ol; g.lineWidth = 3; g.strokeText(f.txt, tx, top + fh / 2 + 1, f.tw); }
    g.fillStyle = c.ink;
    g.fillText(f.txt, tx, top + fh / 2 + 1, f.tw);
    if (f.sp) spTag(g, f, x0, x1);
  }
  /* sponsored blocks (S2's city_sponsor): the business's logo where a robot's face goes, its colour on a square cloth, and
     always the honest tag «Patrocinado» / «Sponsored» in a small cream pill under the cloth */
  function spLogo(sp) {
    const u = String(sp.logo || '');
    if (/^https:\/\//.test(u)) return imgUrl(u);
    return u && M.B && M.B.api ? imgUrl(M.B.api + u) : null;
  }
  const SP_WORD = () => T('Patrocinado', 'Sponsored');
  function spTag(g, f, x0, x1) {
    const word = SP_WORD(), font = g.font;
    g.font = FONT10;
    const w = measure(g, word) + 10, h = 13, y = f.top + f.fh + 4, x = f.left ? x1 - w : x0;
    g.fillStyle = 'rgba(255,250,240,.94)';
    g.beginPath();
    if (g.roundRect) g.roundRect(x, y, w, h, 6.5); else g.rect(x, y, w, h);
    g.fill();
    g.fillStyle = '#5f5748';
    g.fillText(word, x + 5, y + h / 2 + 0.5);
    g.font = font;
  }
  // the robot's face sticker at the pole end (a crown on its head), or the crown alone before the words; -> the words' x
  function flagBadge(g, f, x0, x1, tx) {
    const cy = f.top + f.fh / 2;
    if (f.face) {
      const fx = f.left ? x1 - 13 : x0 + 11;
      g.drawImage(f.face, fx - 15, cy - 15, 30, 30);
      if (f.cr) crown(g, fx, cy - 19, 6.5, f.cr);
      return f.left ? tx : tx + 22;
    }
    if (!f.cr) return tx;
    crown(g, tx + 6, cy + 0.5, 6.5, f.cr);
    return tx + 17;
  }
  // the cloth from the pole end to the free end, the swallowtail cut into the free end (left = flies to the left)
  // cloth 0 swallowtail, 1 pointed, 2-4 square (3 and 4 add their mark in clothMark)
  function pennant(g, x0, y0, x1, fh, nt, f) {
    const left = f.left, pole = left ? x1 : x0, tip = left ? x0 : x1, cut = left ? x0 + nt : x1 - nt;
    g.beginPath(); g.moveTo(pole, y0);
    if (f.cloth === 1) { const c2 = left ? x0 + nt * 1.8 : x1 - nt * 1.8; g.lineTo(c2, y0); g.lineTo(tip, y0 + fh / 2); g.lineTo(c2, y0 + fh); }
    else if (f.cloth >= 2) { g.lineTo(tip, y0); g.lineTo(tip, y0 + fh); }
    else { g.lineTo(tip, y0); g.lineTo(cut, y0 + fh / 2); g.lineTo(tip, y0 + fh); }
    g.lineTo(pole, y0 + fh); g.closePath(); g.fill();
  }
  // franja: a light band across the middle; estrella: a gold star at the free end
  function clothMark(g, f, x0, x1, c) {
    if (f.cloth === 3) {
      g.fillStyle = c.edge;
      g.fillRect(x0, f.top + f.fh * 0.62, x1 - x0, f.fh * 0.2);
    } else if (f.cloth === 4) {
      g.fillStyle = '#ffd257';
      star(g, f.left ? x0 + 8 : x1 - 8, f.top + f.fh / 2, 5.2);
    }
  }
  function star(g, x, y, r) {
    g.beginPath();
    for (let j = 0; j < 10; j++) {
      const a = -Math.PI / 2 + j * Math.PI / 5, rr = j % 2 ? r * 0.45 : r;
      g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    g.closePath(); g.fill();
  }
  function crownPath(g, x, y, r) {
    g.beginPath();
    g.moveTo(x - r, y + r * 0.62); g.lineTo(x - r, y - r * 0.55); g.lineTo(x - r * 0.42, y - r * 0.02); g.lineTo(x, y - r * 0.85);
    g.lineTo(x + r * 0.42, y - r * 0.02); g.lineTo(x + r, y - r * 0.55); g.lineTo(x + r, y + r * 0.62); g.closePath();
  }
  /* a crown of rank 1-3 (gold, silver, bronze) centred at x, y, half-width r (canvas; a season sheet may use it) */
  function crown(g, x, y, r, rank) {
    g.fillStyle = CROWN_D[rank] || CROWN_D[1]; crownPath(g, x, y + 1.6, r); g.fill();
    g.fillStyle = CROWN[rank] || CROWN[1]; crownPath(g, x, y, r); g.fill();
  }
  L.crown = crown;

  /* ================================================================ confetti + dust (pooled) =============== */
  const PN = 192, pX = new Float32Array(PN), pY = new Float32Array(PN), pVX = new Float32Array(PN), pVY = new Float32Array(PN),
    pR = new Float32Array(PN), pVR = new Float32Array(PN), pT = new Float64Array(PN), pLife = new Float32Array(PN), pC = new Uint8Array(PN),
    pK = new Int32Array(PN).fill(-1), pS = new Float32Array(PN);
  const PCOL = [...TILES, '#fffaf0', '#ffc53a'], DUST = PCOL.length;   // dust is drawn apart, in stone
  let pNext = 0, pLive = 0, pLast = 0;
  function burst(i, n, kind, delay) {
    if (reduce || i < 0 || i >= NK) return;
    const t = now0() + (delay || 0);
    for (let a = 0; a < n; a++) {
      const p = pNext;
      pNext = (pNext + 1) % PN;
      pK[p] = i; pT[p] = t;
      if (kind === 1) {               // confetti: a fountain from the roof
        const ang = -Math.PI / 2 + (Math.random() - 0.5) * 1.6, sp = 240 + Math.random() * 320;
        pX[p] = (Math.random() - 0.5) * 24; pY[p] = 0; pVX[p] = Math.cos(ang) * sp; pVY[p] = Math.sin(ang) * sp;
        pR[p] = Math.random() * 6.28; pVR[p] = 5 + Math.random() * 9; pLife[p] = 1.5 + Math.random() * 0.7;
        pC[p] = Math.trunc(Math.random() * PCOL.length); pS[p] = 5 + Math.random() * 3.5;
      } else {                        // dust: a low ring at the foot of the block
        const ang = Math.random() * 6.28, sp = 40 + Math.random() * 60;
        pX[p] = Math.cos(ang) * 12; pY[p] = Math.sin(ang) * 5; pVX[p] = Math.cos(ang) * sp; pVY[p] = Math.sin(ang) * sp * 0.4 - 8;
        pR[p] = 0; pVR[p] = 0; pLife[p] = 0.6 + Math.random() * 0.35; pC[p] = DUST; pS[p] = 4 + Math.random() * 5;
      }
    }
    pLive = Math.max(pLive, t + 2400);
    kick();
  }
  function puff(i) { burst(i, 16, 2, 0); }
  L.confetti = (k, n) => { const kk = typeof k === 'number' ? k : k && k.i; if (typeof kk === 'number') { prepCity(); burst(kk, n || 90, 1, 0); } };
  function particles(g, now) {
    if (!pLive) return false;
    if (now > pLive) { pLive = 0; pLast = 0; return false; }
    if (!M.P || !NK) return false;
    const dt = Math.min(0.05, Math.max(0, (now - (pLast || now)) / 1000));
    pLast = now;
    for (let ci = 0; ci <= DUST; ci++) colourPass(g, ci, now, dt);
    g.globalAlpha = 1;
    return true;
  }
  // every live particle of one colour in one path, one fill
  function colourPass(g, ci, now, dt) {
    const dust = ci === DUST;
    g.fillStyle = dust ? '#d9cfb9' : PCOL[ci];
    g.globalAlpha = dust ? 0.5 : 1;
    g.beginPath();
    let any = false;
    for (let p = 0; p < PN; p++) {
      if (pK[p] >= 0 && pC[p] === ci && particle(g, p, now, dt, dust)) any = true;
    }
    if (any) g.fill();
  }
  // one particle: gravity and air, then a rect at the block's roof as it is on screen now (the camera may be flying)
  function particle(g, p, now, dt, dust) {
    const age = (now - pT[p]) / 1000;
    if (age < 0) return false;
    if (age > pLife[p]) { pK[p] = -1; return false; }
    const i = pK[p], drag = dust ? 0.9 : 0.985;
    if (!dust) pVY[p] += 760 * dt;
    pVX[p] *= drag; pVY[p] *= drag; pX[p] += pVX[p] * dt; pY[p] += pVY[p] * dt; pR[p] += pVR[p] * dt;
    const o = P_(i, dust);
    let w = pS[p] * (Math.abs(Math.cos(pR[p])) * 0.85 + 0.15), hh = pS[p] * 0.6;   // confetti flips as it turns
    if (dust) { w = pS[p] * (0.8 + 0.6 * age / pLife[p]); hh = w * 0.55; }        // dust spreads as it fades
    g.rect(o[0] + pX[p] - w / 2, o[1] + pY[p] - hh / 2, w, hh);
    return true;
  }
  const P_ = (i, ground) => pin(kTop[i * 3], kTop[i * 3 + 1], ground ? 0 : kTop[i * 3 + 2] * (kH[i] || 0.22));

  /* ================================================================ HUD ======================================
   * look.js builds the map HUD's chrome; the modules own what the buttons do. Each rail button emits 'hud:<name>'
   * ({handled:false}); M.look.badge(name, n) puts a count on it (0 hides it). Buttons: report (S2), robot (#rob, S7),
   * album + missions (S3). A module may add its own: M.look.btn({name, icon, es, en, order}). */
  const ICON = {
    bell: '<svg viewBox="0 0 24 24"><path d="M12 2.5c-3.6 0-6.2 2.8-6.2 6.4v3.7L4 15.6c-.5.8 0 1.7 1 1.7h14c1 0 1.5-.9 1-1.7l-1.8-3V8.9c0-3.6-2.6-6.4-6.2-6.4z"/><path d="M9.3 18.6a2.8 2.8 0 0 0 5.4 0z"/></svg>',
    robot: '<svg viewBox="0 0 24 24"><path d="M11 1.8h2v3.4h-2z"/><circle cx="12" cy="2.4" r="1.7"/><path d="M6 5.6h12a3 3 0 0 1 3 3v7.6a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V8.6a3 3 0 0 1 3-3z"/><path fill="#fff" d="M8.6 10a1.7 1.7 0 1 1 0 3.4 1.7 1.7 0 0 1 0-3.4zm6.8 0a1.7 1.7 0 1 1 0 3.4 1.7 1.7 0 0 1 0-3.4zM8.5 15.6h7v1.6h-7z"/><path d="M1 10h2v5H1zm20 0h2v5h-2z"/></svg>',
    album: '<svg viewBox="0 0 24 24"><path d="M9.2 2.6l9.6 2.2c.9.2 1.4 1 1.2 1.9l-3 13c-.2.9-1 1.4-1.9 1.2l-9.6-2.2c-.9-.2-1.4-1-1.2-1.9l3-13c.2-.9 1-1.4 1.9-1.2z" opacity=".55"/><path d="M4.4 5.5h9.8c.9 0 1.6.7 1.6 1.6v13.3c0 .9-.7 1.6-1.6 1.6H4.4c-.9 0-1.6-.7-1.6-1.6V7.1c0-.9.7-1.6 1.6-1.6z"/><path fill="#fff" d="M9.3 9.4l1.2 2.5 2.7.4-2 1.9.5 2.7-2.4-1.3-2.4 1.3.5-2.7-2-1.9 2.7-.4z"/></svg>',
    missions: '<svg viewBox="0 0 24 24"><path d="M6 3.5h12c1.1 0 2 .9 2 2v14c0 1.1-.9 2-2 2H6c-1.1 0-2-.9-2-2v-14c0-1.1.9-2 2-2z"/><path fill="#fff" d="M7 8.6l1.5 1.5 2.6-2.8 1.1 1-3.7 3.9L5.9 9.7zM13.4 8.6h4.4v1.8h-4.4zM7 14.6l1.5 1.5 2.6-2.8 1.1 1-3.7 3.9-2.6-2.6zm6.4 0h4.4v1.8h-4.4z"/></svg>',
    play: '<svg viewBox="0 0 24 24"><path d="M8 4.8c0-1 1.1-1.6 1.9-1.1l10.4 6.9c.8.5.8 1.7 0 2.2L9.9 19.7c-.8.5-1.9-.1-1.9-1.1z"/></svg>',
    close: '<svg viewBox="0 0 24 24"><path d="M6.3 4.2L12 9.9l5.7-5.7 2.1 2.1-5.7 5.7 5.7 5.7-2.1 2.1-5.7-5.7-5.7 5.7-2.1-2.1 5.7-5.7-5.7-5.7z"/></svg>',
    back: '<svg viewBox="0 0 24 24"><path d="M10.6 4.4l2.1 2.1-4 4H20v3H8.7l4 4-2.1 2.1L3 12z"/></svg>',
    pin: '<svg viewBox="0 0 24 24"><path d="M12 1.8c-4.2 0-7.4 3.2-7.4 7.3 0 5.3 6.2 11.6 6.5 11.9.5.5 1.3.5 1.8 0 .3-.3 6.5-6.6 6.5-11.9 0-4.1-3.2-7.3-7.4-7.3zm0 4.6a2.8 2.8 0 1 1 0 5.6 2.8 2.8 0 0 1 0-5.6z"/></svg>',
    gear: '<svg viewBox="0 0 24 24"><path d="M10.3 2h3.4l.5 2.6 1.6.7 2.2-1.5 2.4 2.4-1.5 2.2.7 1.6 2.6.5v3.4l-2.6.5-.7 1.6 1.5 2.2-2.4 2.4-2.2-1.5-1.6.7-.5 2.6h-3.4l-.5-2.6-1.6-.7-2.2 1.5-2.4-2.4 1.5-2.2-.7-1.6L2 13.7v-3.4l2.6-.5.7-1.6-1.5-2.2 2.4-2.4 2.2 1.5 1.6-.7zM12 8.6a3.4 3.4 0 1 0 0 6.8 3.4 3.4 0 0 0 0-6.8z"/></svg>',
  };
  L.ICON = ICON;
  /* the rail: the modules' own HUD buttons, moved (their handlers and references stay) into one right-hand column,
     each a glossy disc with its icon and one word or number under it. Who: S2's bell + season crown (.wo-btn), S7's
     #rob, S3's .me-hud (kept whole with display: contents, so its own querySelector still finds its buttons; its coin
     pill is fixed to the top bar by CSS). Order: rent, report, season, robot, album, missions, then any other. */
  const ORDER = { rent: 1, bell: 2, season: 3, robot: 4, album: 5, missions: 6, pass: 7, shop: 8 };
  const ONLY_WORD = new Set(['album', 'missions', 'pass', 'shop']);   // S3 writes «0/30» there: the word says more, the badge says when
  const WORD = { bell: ['Noticias', 'News', 'Notícias'], season: ['Ranking', 'Ranking'], robot: ['Robot', 'Robot'], album: ['Álbum', 'Album'], missions: ['Misiones', 'Missions'], rent: ['Recoger', 'Collect'], pass: ['Pase', 'Pass'], shop: ['Tienda', 'Shop'] };
  const ICON_OF = { bell: 'bell', robot: 'robot', album: 'album', missions: 'missions' };
  /* the boosters-style stickers (art/, 160 px webp, white outline): the rail wears them; the svg stays as the fallback
     when a file does not load */
  const ART_OF = { bell: 'city/bell', rent: 'city/rent', album: 'city/album', missions: 'city/missions', season: 'city/flag', build: 'city/crane', chest: 'city/chest', defence: 'city/shield', team: 'city/team', shop: 'city/shop' };
  L.ART_OF = ART_OF;
  const artUrl = (path) => 'art/' + path + '.webp';
  L.artUrl = artUrl;
  // the sticker on a rail disc (first child); a file that fails to load gives the module's own icon back
  function sticker(b, path) {
    let im = b.querySelector('img.mu-rb-art');
    if (!im) {
      im = el('img', 'mu-rb-art');
      im.alt = '';
      im.decoding = 'async';
      im.draggable = false;
      im.addEventListener('error', () => { b.classList.remove('mu-art'); im.remove(); });
      b.insertBefore(im, b.firstChild);
    }
    const url = artUrl(path);
    if (im.getAttribute('src') !== url) im.setAttribute('src', url);
    b.classList.add('mu-art');
  }
  const btns = {}, pendingBadge = {};
  let rail = null;
  function el(tag, cls, html) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    // eslint-disable-next-line no-unsanitized/property -- our own icon markup (ICON) only
    if (html) e.innerHTML = html;
    return e;
  }
  function nameOf(e) {
    if (e.id === 'rob') return 'robot';
    if (e.classList.contains('wo-bell')) return 'bell';
    if (e.classList.contains('wo-crown')) return 'season';
    return (e.dataset && e.dataset.hud) || '';
  }
  // one rail disc: the class, its order, an icon when the module drew none, the word under it
  function dress(b, name) {
    b.classList.add('mu-rb', 'mu-rb-' + name);
    b.classList.remove('mu-btn', 'mu-p');
    b.style.order = String(ORDER[name] || 9);
    btns[name] = b;
    const ic = b.querySelector('i.me-ic, i.mu-rb-ic');
    if (ICON_OF[name] && !b.querySelector('svg')) {
      if (ic) ic.innerHTML = ICON[ICON_OF[name]];   // eslint-disable-line no-unsanitized/property -- our own icon markup
      else b.insertBefore(el('i', 'mu-rb-ic', ICON[ICON_OF[name]]), b.firstChild);
    }
    if (ART_OF[name]) sticker(b, ART_OF[name]);
    if (WORD[name] && !b.querySelector(ONLY_WORD.has(name) ? '.mu-rb-w' : '.mu-rb-w, b:not(.wo-n)')) b.appendChild(el('span', 'mu-rb-w')).textContent = T(WORD[name][0], WORD[name][1], WORD[name][2]);
    if (!b.querySelector('.mu-badge')) b.appendChild(el('em', 'mu-badge'));
  }
  /* S7 writes «Tu robot · N» into #rob as plain text on each hud(): the text goes to the label and the level to a chip */
  function dressRobot() {
    const b = document.getElementById('rob');
    if (!b || !rail) return;
    if (b.parentNode !== rail) rail.appendChild(b);
    let txt = '';
    for (let j = b.childNodes.length - 1; j >= 0; j--) {   // backwards: the list is live
      const n = b.childNodes[j];
      if (n.nodeType !== 3) continue;
      txt = n.textContent + txt;
      n.remove();
    }
    if (!b.querySelector('.mu-rb-ic')) {
      b.insertBefore(el('i', 'mu-rb-ic', ICON.robot), b.firstChild);
      b.appendChild(el('span', 'mu-rb-w')).textContent = T('Robot', 'Robot');
      b.appendChild(el('em', 'mu-lvl'));
    }
    dress(b, 'robot');
    robotFace();
    if (txt) {
      const nums = txt.match(/\d+/g);
      b.querySelector('.mu-lvl').textContent = nums ? nums[nums.length - 1] : '';
      b.setAttribute('aria-label', txt.trim());
    }
  }
  // the rail's robot = the player's own robot's face (its strongest trait)
  function robotFace() {
    const b = btns.robot;
    if (!b) return;
    let f = '';
    try { f = M.robot && typeof M.robot.face === 'function' ? faceKey(M.robot.face()) : ''; } catch (e) { f = ''; }   // robot.js not ready
    if (!f) {
      let r = null;
      try { r = M.robot && M.robot.me ? M.robot.me() : null; } catch (e) { r = null; }
      f = faceOf(r);
    }
    ME.face = f;
    sticker(b, 'robots/' + ME.face);
  }
  /* the city's emblem (art/emblem/<city id>.webp, a sticker of its landmark) big on the city plate; core rewrites the
     plate's words on each hud(), so the picture rides on a CSS variable (::before), set once the file has loaded */
  /* a town has no sticker in the game: it gets one drawn from its own map, its five central blocks (around the landmark)
     with their real buildings in the game's tile colours, cut out like the other stickers. Kept on the phone (~10 KB),
     so the picker shows it too: M.look.townPic(id) -> data URL or '' */
  const PIC = 192, PIC_KEY = 'tz_city_pic_';
  const townPics = new Map();
  L.townPic = (id) => {
    if (!townPics.has(id)) { let v = ''; try { v = localStorage.getItem(PIC_KEY + id) || ''; } catch (e) { v = ''; } townPics.set(id, v); }   // storage closed: drawn again
    return townPics.get(id);
  };
  const midOf = (k) => [(k.x0 + k.x1) / 2, (k.y0 + k.y1) / 2];
  const metres = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  // the opening view of a town whose blocks lie far apart: when none is near h, h moves to the one nearest of l (mine, or all
  // when none is) and its neighbours. A city with blocks in view keeps its view
  const NEAR = 170;   // metres: what a phone shows around the centre
  L.anchor = (h, l) => {
    if (!l.length) return h;
    const c = [h.x, h.y], all = M.play.map(midOf), n = Math.min(3, all.length);
    if (all.filter((p) => metres(p, c) < NEAR).length >= n) return h;
    const at = l.map(midOf).reduce((a, b) => (metres(b, c) < metres(a, c) ? b : a)), by = all.filter((p) => metres(p, at) < NEAR);
    h.x = by.reduce((a, p) => a + p[0], 0) / by.length;
    h.y = by.reduce((a, p) => a + p[1], 0) / by.length;
    return h;
  };
  // where to look: the landmark nearest the centre, else the block with the closest neighbours -> {at, r (metres), l}
  function picPlace(C) {
    const l = M.play.map(midOf), c = M.ctr || [0, 0], lms = M.play.filter((k) => k.lm).map(midOf);
    const third = (m) => l.map((q) => metres(q, m)).sort((x, y) => x - y)[Math.min(3, l.length - 1)];
    const at = lms.length ? lms.sort((x, y) => metres(x, c) - metres(y, c))[0] : [...l].sort((x, y) => third(x) - third(y))[0];
    const r = Math.min(125, Math.max(70, third(at)));
    return { at, r, l: C.B.filter((b) => b && b.p && b.p.length > 2 && metres(centre(b), at) < r) };
  }
  // one building: the walls that face the viewer, lighter to the left, then its roof
  function picBuilding(g, b, at, up, paint) {
    const n = b.p.length, col = paint || b.c0 || b.c || '#e6d9bd', q = b.p.map(at), ccw = signedArea([...q, q[0]]) > 0;
    for (let j = 0; j < n; j++) {
      const a = q[j], z = q[(j + 1) % n];
      if ((z[0] > a[0]) === ccw) continue;
      g.fillStyle = L.dark(col, (z[1] - a[1]) * (z[0] - a[0]) > 0 ? 0.82 : 0.62);
      g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(z[0], z[1]); g.lineTo(z[0], z[1] - up); g.lineTo(a[0], a[1] - up); g.closePath(); g.fill();
    }
    g.fillStyle = g.strokeStyle = L.mix(col, '#ffffff', 0.12);
    g.lineWidth = 0.6;
    g.beginPath();
    q.forEach((p, j) => { if (j) g.lineTo(p[0], p[1] - up); else g.moveTo(p[0], p[1] - up); });
    g.closePath(); g.fill(); g.stroke();
  }
  function drawTown(C) {
    const cv = el('canvas'), out = el('canvas'), g = cv.getContext('2d'), o = out.getContext('2d'), pl = picPlace(C), bs = pl.l, H = (b) => Math.max(9, b.h || 0) * 1.3;
    if (!g || !o || !bs.length) return '';
    cv.width = cv.height = out.width = out.height = PIC;
    // the round of ground they stand on: a disc in the map's slant (its long half = r * 1.225)
    const dx = pl.r * 1.225, dy = pl.r * 0.707, m = [px(pl.at), py(pl.at)];
    let x0 = m[0] - dx, x1 = m[0] + dx, y0 = m[1] - dy, y1 = m[1] + dy + 9;
    for (const b of bs) for (const p of b.p) { x0 = Math.min(x0, px(p)); x1 = Math.max(x1, px(p)); y0 = Math.min(y0, py(p) - H(b)); y1 = Math.max(y1, py(p)); }
    const s = Math.min((PIC - 20) / (x1 - x0), (PIC - 20) / (y1 - y0)), ox = PIC / 2 - (x0 + x1) / 2 * s, oy = PIC / 2 - (y0 + y1) / 2 * s;
    const at = (p) => [px(p) * s + ox, py(p) * s + oy];
    for (const [down, col] of [[9, '#8f9c92'], [0, '#c9d3c4'], [-1, '#dde4d8']]) {
      g.fillStyle = col;
      g.beginPath(); g.ellipse(m[0] * s + ox, (m[1] + Math.max(0, down)) * s + oy, dx * s - (down < 0 ? 4 : 0), dy * s - (down < 0 ? 3 : 0), 0, 0, 6.2832); g.fill();
    }
    bs.sort((a, b) => py(centre(a)) - py(centre(b)));
    for (const b of bs) picBuilding(g, b, at, H(b) * s);
    // the paper edge: the cut-out in white, stamped around itself
    for (let a = 0; a < 16; a++) o.drawImage(cv, 5 * Math.cos(a * Math.PI / 8), 5 * Math.sin(a * Math.PI / 8));
    o.globalCompositeOperation = 'source-in';
    o.fillStyle = '#ffffff'; o.fillRect(0, 0, PIC, PIC);
    o.globalCompositeOperation = 'source-over';
    o.drawImage(cv, 0, 0);
    return out.toDataURL('image/webp', 0.85);
  }
  function townPic(id) {
    const old = L.townPic(id);
    if (old || !M.C) return old;
    let url = '';
    try { url = drawTown(M.C); } catch (e) { if (M.report) M.report('look:town', e); }
    townPics.set(id, url);
    try { if (url) localStorage.setItem(PIC_KEY + id, url); } catch (e) { /* storage full: drawn again next time */ }
    return url;
  }
  // the towns that left the phone's list take their picture with them
  function dropPics() {
    const keep = new Set((M.towns && M.towns.list ? M.towns.list() : []).map((t) => PIC_KEY + t.id));
    try { for (const k of Object.keys(localStorage)) if (k.startsWith(PIC_KEY) && !keep.has(k)) localStorage.removeItem(k); } catch (e) { /* storage closed */ }
  }
  const isTown = (id) => !!(M.towns && M.towns.has && M.towns.has(id));
  function emblemSrc(id) {
    if (!isTown(id)) return 'art/emblem/' + id + '.webp';
    const u = townPic(id);
    dropPics();
    return u;
  }
  let emblemFor = '';
  function emblem() {
    const top = document.getElementById('top'), id = (M.sv && M.sv.city) || cityId;
    if (!top || !id || id === emblemFor) return;
    emblemFor = id;
    // a long word gets smaller letters: a name is never broken inside a word
    const long = Math.max(...String(M.cities && M.cities.name ? M.cities.name(id) : '').split(/[\s-]+/).map((w) => w.length));
    top.style.setProperty('--mu-top-k', Math.max(0.56, Math.min(1, Math.min(120, (M.W || innerWidth) - (innerWidth <= 340 ? 262 : 280)) / (long * 9.8))).toFixed(2));
    const url = emblemSrc(id), im = new Image();
    // the plate keeps its room for the picture. A town's comes a moment later: the old one fades meanwhile (never beside the new
    // name); one of our own cities has it at once (core.js plate)
    top.classList.toggle('mu-emb-next', !!url && isTown(id));
    if (!url) { top.classList.remove('mu-emb'); return; }
    im.onload = () => {
      if (emblemFor !== id) return;
      top.style.setProperty('--mu-emblem', 'url("' + url + '")');
      top.classList.add('mu-emb');
      top.classList.remove('mu-emb-next');
    };
    im.onerror = () => { if (emblemFor === id) top.classList.remove('mu-emb', 'mu-emb-next'); };
    im.src = url;
  }
  L.emblemUrl = (id) => (isTown(id) ? L.townPic(id) : 'art/emblem/' + id + '.webp');
  /* the first time a city opens on this phone: its emblem and name big in the middle, then the emblem flies into the
     city plate (where it stays). 1.7 s, no flash; skipped with reduced motion or when the emblem has no file */
  function intro(id) {
    const sv = M.sv;
    if (reduce || !sv || !id || !document.getElementById('ui')) return;
    sv.look = sv.look || {};
    sv.look.met = sv.look.met || {};
    if (sv.look.met[id]) return;
    sv.look.met[id] = 1;
    if (M.saveSoon) M.saveSoon();
    const im = new Image();
    im.onload = () => introPlay(id, im);
    im.src = emblemSrc(id) || '';
  }
  function introPlay(id, im) {
    const box = el('div', 'mu-intro'), nm = el('b', 'mu-intro-n');
    im.className = 'mu-intro-em';
    im.alt = '';
    nm.textContent = M.cities && M.cities.name ? M.cities.name(id) : id;
    box.append(im, nm);
    document.getElementById('ui').appendChild(box);
    const top = document.getElementById('top');
    if (top) top.classList.add('mu-emb-wait');                  // the plate's own emblem waits for this one to land
    setTimeout(() => { if (top) top.classList.remove('mu-emb-wait'); }, 2400);
    if (!box.animate) { setTimeout(() => box.remove(), 1700); return; }
    box.animate([{ opacity: 0, transform: 'scale(.6)' }, { opacity: 1, transform: 'scale(1.06)', offset: 0.6 }, { opacity: 1, transform: 'scale(1)' }], { duration: 420, easing: 'ease-out' });
    nm.animate([{ opacity: 1 }, { opacity: 1, offset: 0.7 }, { opacity: 0 }], { duration: 1500, fill: 'forwards' });
    setTimeout(() => introFly(box, im), 1050);
  }
  // the emblem from the middle of the screen into the plate's left end (where ::before draws it)
  function introFly(box, im) {
    const top = document.getElementById('top'), a = im.getBoundingClientRect();
    const r = top && top.classList.contains('mu-emb') ? top.getBoundingClientRect() : null;
    if (!r || !a.width) {
      box.remove();
      if (top) top.classList.remove('mu-emb-wait');
      return;
    }
    const tx = r.left + 35 - (a.left + a.width / 2), ty = r.top + r.height / 2 - 4 - (a.top + a.height / 2), sc = 70 / a.width;
    const an = im.animate([{ transform: 'none' }, { transform: 'translate(' + tx + 'px,' + ty + 'px) scale(' + sc + ')' }], { duration: 560, easing: 'cubic-bezier(.5,0,.25,1)', fill: 'forwards' });
    an.onfinish = () => { top.classList.remove('mu-emb-wait'); box.remove(); };
  }
  function adopt(e) {
    if (!rail || !e || e.nodeType !== 1 || e === rail || e.dataset.muRail) return;
    if (e.classList.contains('me-hud')) {
      e.dataset.muRail = '1';
      e.classList.add('mu-rail-group');
      rail.appendChild(e);
      for (const b of e.querySelectorAll('[data-hud]')) { if (b.dataset.hud === 'coins') coinPill(b); else dress(b, b.dataset.hud); }
      return;
    }
    const name = nameOf(e);
    if (name === 'coins') { coinPill(e); return; }
    if (!name || e.tagName !== 'BUTTON') return;
    if (name === 'robot') return;   // dressRobot
    e.dataset.muRail = '1';
    dress(e, name);
    rail.appendChild(e);
  }
  function coinPill(b) {
    b.classList.add('mu-coins');
    L.coinTarget = b;
    const ic = b.querySelector('i');
    if (ic) ic.classList.add('mu-coin');
  }
  /* M.look.btn({name, icon: a key of M.look.ICON, es, en, order, tap}) -> a rail button of a module that has none */
  L.btn = (d) => {
    mountHud();
    if (d.name === 'more' && !d.own) return btns.more || L.btn({ ...MORE, own: 1 });   // the rail folds itself (railFold)
    if (btns[d.name]) return btns[d.name];
    const b = el('button', 'mu-rb');
    b.type = 'button';
    b.setAttribute('aria-label', T(d.es, d.en));
    b.appendChild(el('i', 'mu-rb-ic', ICON[d.icon] || ''));
    b.appendChild(el('span', 'mu-rb-w')).textContent = T(d.es, d.en);
    b.addEventListener('click', (ev) => {
      ev.stopPropagation();
      if (M.sfx) M.sfx('tap');
      if (d.tap) d.tap();
    });
    if (d.order) ORDER[d.name] = d.order;
    b.dataset.muRail = '1';
    dress(b, d.name);
    rail.appendChild(b);
    return b;
  };
  /* a count on a rail button (n = 0 hides it; 'dot' = a dot without a number) */
  L.badge = (name, n) => {
    if (!COLLECT.has(name)) { counts[name] = n; waitNums(); return; }
    const b = btns[name];
    if (!b) { pendingBadge[name] = n; return; }
    const e = b.querySelector('.mu-badge'), on = n === 'dot' || n > 0, was = b.classList.contains('mu-has');
    b.classList.toggle('mu-has', !!on);
    b.classList.toggle('mu-dot', n === 'dot');
    let txt = '';
    if (on && n !== 'dot') txt = n > 99 ? '99+' : String(n);
    e.textContent = txt;
    if (on && !was && !reduce && e.animate) e.animate([{ transform: 'scale(.4)' }, { transform: 'scale(1.18)' }, { transform: 'scale(1)' }], { duration: 260, easing: 'ease-out' });
  };
  /* 1.5.1: three discs and «Más». The red dot says one thing only, that something waits to be collected: the other counts
     are plain numbers on the tiles of «Más». Four parts or fewer all stand in the rail; then the once-a-day ones go in */
  const COLLECT = new Set(['missions', 'giant']), PRIME = ['rent', 'missions', 'robot', 'giant'], counts = {};
  const MORE = { name: 'more', icon: 'more', es: 'Más', en: 'More', order: 20, tap: () => moreSheet() };
  ICON.more = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="2.6"/><circle cx="12" cy="12" r="2.6"/><circle cx="19" cy="12" r="2.6"/></svg>';
  const isOn = (name) => !document.body.classList.contains('fi-no-' + name);
  let inMore = [], folded = false, foldKey = '';
  // a plain number, not the red dot: someone waits for me (the team's calls, the report's news). On its disc, or added up on
  // «Más» while the disc is inside
  function plainNum(name, n) {
    const b = btns[name], e = b && b.querySelector('.mu-badge');
    if (!e) return;
    b.classList.toggle('v151-num', n > 0);
    e.textContent = n > 0 ? String(Math.min(99, n)) : '';
  }
  function waitNums() {
    const bell = btns.bell && btns.bell.querySelector('.wo-n'), wait = { bell: Number(bell && bell.textContent) || 0, team: Number(counts.team) || 0 };
    let sum = 0;
    for (const n of Object.keys(wait)) {
      const inside = inMore.includes(n);
      if (inside) sum += wait[n];
      plainNum(n, inside ? 0 : wait[n]);
    }
    plainNum('more', sum);
  }
  function railFold() {
    if (!rail) return;
    foldParts();
    waitNums();
  }
  function foldParts() {
    const open = Object.keys(btns).filter((n) => n !== 'more' && isOn(n)), rest = open.filter((n) => !PRIME.includes(n));
    const fold = open.length > 4, key = fold + open.join(',');
    if (key === foldKey) return;
    const fresh = foldKey && fold && folded && rest.some((n) => !inMore.includes(n));
    foldKey = key; folded = fold; inMore = fold ? rest : [];
    for (const n of Object.keys(btns)) btns[n].classList.toggle('v151-in', inMore.includes(n));
    if (fold && !btns.more) L.btn({ ...MORE, own: 1 });
    if (btns.more) btns.more.classList.toggle('v151-in', !fold);
    if (fresh && !reduce && btns.more.animate) btns.more.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.22)' }, { transform: 'scale(1)' }], { duration: 420, easing: 'ease-out' });
  }
  // a tile's number: the module's own («8/43», «#2»), else how many are new
  function tileNum(name) {
    const b = btns[name], own = b.querySelector('b:not(.wo-n)'), n = b.querySelector('.wo-n');
    const v = (own && own.textContent) || (n && n.textContent) || (counts[name] > 0 ? '+' + counts[name] : '');
    return /\d/.test(v) ? v : '';
  }
  function moreSheet() {
    const esc = M.esc, names = [...inMore].sort((a, b) => (ORDER[a] || 9) - (ORDER[b] || 9));
    const tile = (n) => {
      const w = btns[n].querySelector('.mu-rb-w');
      return '<button type="button" class="v151-tile" data-rail="' + esc(n) + '"><img src="' + artUrl(ART_OF[n] || 'city/flag') + '" alt="" draggable="false"><span>' + esc((w && w.textContent) || btns[n].getAttribute('aria-label')) + '</span><b>' + esc(tileNum(n)) + '</b></button>';
    };
    const d = M.sheet('<div class="v151-tiles">' + names.map(tile).join('') + '</div>', [], { cls: 'v151-moresheet' });
    if (!d) return;
    for (const b of d.querySelectorAll('.v151-tile')) {
      b.addEventListener('click', (ev) => {
        ev.stopPropagation();
        if (M.sfx) M.sfx('tap');
        M.closeSheet();
        btns[b.dataset.rail].click();
      });
    }
  }
  function mountHud() {
    if (rail) return;
    const ui = document.getElementById('ui') || document.body;
    rail = el('div', 'mu-rail mu-onmap');
    ui.appendChild(rail);
    adoptAll(ui);
    dressRobot();
    dressGo();
    // modules that build their buttons later (S3 on the city's load) are adopted as they appear
    try { new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) adopt(n); }).observe(ui, { childList: true }); } catch (e) { /* no observer: the 'hud' event re-adopts */ }
    try { const rb = document.getElementById('rob'); if (rb) new MutationObserver(() => { if (!rb.querySelector('.mu-rb-ic') || rb.firstChild.nodeType === 3) dressRobot(); }).observe(rb, { childList: true }); } catch (e) { /* the 'hud' event re-dresses it */ }
    const news = btns.bell && btns.bell.querySelector('.wo-n');
    try { if (news) new MutationObserver(waitNums).observe(news, { childList: true }); } catch (e) { /* the 'hud' event counts them */ }
    for (const n of Object.keys(pendingBadge)) { L.badge(n, pendingBadge[n]); delete pendingBadge[n]; }
    try { new MutationObserver(railFold).observe(document.body, { attributes: true, attributeFilter: ['class'] }); } catch (e) { /* the 'hud' event folds it */ }
    railFold();
  }
  function adoptAll(ui) {
    for (let j = ui.children.length - 1; j >= 0; j--) adopt(ui.children[j]);   // backwards: adopt() moves children out
  }
  function readopt() {
    if (!rail) return;
    const ui = rail.parentNode;
    if (ui) adoptAll(ui);
    dressRobot();
    railFold();
  }
  // «Jugar»: a white disc with the green triangle before core's word (core rewrites the text on each hud(): re-dressed)
  function dressGo() {
    const go = document.getElementById('go');
    if (!go) return;
    let ic = go.querySelector('.mu-go-ic');
    if (!ic) ic = el('i', 'mu-go-ic', ICON.play);
    if (go.firstChild !== ic) go.insertBefore(ic, go.firstChild);
    go.classList.toggle('mu-x2', /×2/.test(go.textContent));
  }

  /* ================================================================ coin fly (DOM, pooled) ================== */
  const coinPool = [];
  L.coinTarget = null;
  /* coins fly from screen point (x, y) to the coin pill; n = coins won (1-10 coins drawn); done() when the last lands.
     The pill's own module (S3) writes the number; each landing coin bumps the pill */
  L.coinFly = function (x, y, n, done) {
    mountHud();
    const root = document.getElementById('ui') || document.body, tgt = L.coinTarget;
    const r = tgt && tgt.isConnected && tgt.getClientRects().length ? tgt.getBoundingClientRect() : { left: (M.W || innerWidth) - 150, top: 14, width: 110, height: 44 };
    const tx = r.left + 22, ty = r.top + r.height / 2;
    const c = Math.max(1, Math.min(10, Math.round(Math.sqrt(Math.max(1, n || 1)) * 1.4)));
    let left = c;
    const land = () => {
      left--;
      if (tgt && tgt.animate && !reduce) tgt.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.12)' }, { transform: 'scale(1)' }], { duration: 170, easing: 'ease-out' });
      if (left % 3 === 0 && M.sfx) M.sfx('coin');
      if (!left && done) done();
    };
    if (reduce || !root.animate) {
      for (let a = 0; a < c; a++) land();
      return;
    }
    for (let a = 0; a < c; a++) {
      const e = coinPool.pop() || el('i', 'mu-fly');
      root.appendChild(e);
      const bx = x + (Math.random() - 0.5) * 96, by = y - 34 - Math.random() * 56;
      const an = e.animate([
        { transform: 'translate(' + x + 'px,' + y + 'px) scale(.5)', opacity: 0, easing: 'cubic-bezier(.2,.7,.3,1)' },
        { transform: 'translate(' + bx + 'px,' + by + 'px) scale(1.1)', opacity: 1, offset: 0.3, easing: 'cubic-bezier(.55,0,.85,.45)' },
        { transform: 'translate(' + tx + 'px,' + ty + 'px) scale(.72)', opacity: 1 },
      ], { duration: 720 + a * 32, delay: a * 58, fill: 'both' });
      an.onfinish = () => { e.remove(); an.cancel(); coinPool.push(e); land(); };
    }
  };

  /* ================================================================ sheets: the close, the one action, the cards == */
  /* the round close rides on the sheet's top right corner; then a «Vale» / «Cerrar» under other buttons says the same
     thing twice, so it goes (its handler is what the close runs). A long sheet keeps its green button in sight */
  const BYE = new Set(['Vale', 'OK', 'Cerrar', 'Close', 'Fechar', 'Mapa', 'Map', 'Ahora no', 'Not now', 'Agora não']);
  let xBtn = null, xBye = null;
  function closeTap(ev) {
    ev.stopPropagation();
    if (xBye && xBye.isConnected) { xBye.click(); return; }
    if (M.sfx) M.sfx('tap');
    if (typeof window['goBack'] === 'function') window['goBack'](); else if (M.closeSheet) M.closeSheet();
  }
  function xPlace() {
    const s = document.getElementById('sheet'), d = s && s.firstElementChild;
    if (d && xBtn) xBtn.style.bottom = d.offsetHeight + 'px';
  }
  function xMake() {
    const s = document.getElementById('sheet');
    if (xBtn || !s) return;
    xBtn = el('button', 'lk-x', ICON.close);
    xBtn.type = 'button';
    xBtn.setAttribute('aria-label', T('Cerrar', 'Close'));
    xBtn.addEventListener('click', closeTap);
    s.appendChild(xBtn);
    const RO = window['ResizeObserver'];                        // Chrome 64+; without it the close is placed at each open
    if (RO) new RO(xPlace).observe(s.firstElementChild);
  }
  /* 1.5.1: one main button a sheet. The first green one stays big; the others stand small in one row under it (or over it,
     as the module ordered them), two or three across */
  function oneMain(bs) {
    const main = bs.find((b) => b.classList.contains('mu-g')) || null, rest = bs.filter((b) => b !== main && !b.classList.contains('lk-off'));
    if (main && rest.length) small(rest);
    return main;
  }
  function small(rest) {
    const long = Math.max(...rest.map((b) => b.textContent.trim().length)), n = rest.length;
    const across = n === 3 && long > 13 ? 2 : Math.min(n, 3);
    rest.forEach((b, j) => {
      b.classList.remove('mu-g');
      b.classList.add('v151-2nd');
      const alone = n === 3 && across === 2 && j === 2;   // a third one alone takes the whole row
      b.style.setProperty('--v151-n', String(alone ? 1 : across));
      b.style.marginRight = alone || j % across === across - 1 || j === n - 1 ? '0' : '8px';
    });
  }
  function sheetDress(e) {
    const s = document.getElementById('sheet'), d = s && s.firstElementChild;
    if (!d) return;
    xMake();
    const shut = !!(e && e.opt && e.opt.back === false);
    xBtn.hidden = shut;
    const bs = [...d.children].filter((b) => b.tagName === 'BUTTON');
    xBye = null;
    for (const b of shut || bs.length < 2 ? [] : bs) {
      if (b.classList.contains('mu-g') || !BYE.has(b.textContent.trim())) continue;
      xBye = b;
      b.classList.add('lk-off');
    }
    const cta = oneMain(bs.filter((b) => b !== xBye));
    if (cta && d.scrollHeight > d.clientHeight + 4) cta.classList.add('lk-cta');
    xPlace();
    cards(d);
  }
  /* an album card shows its block: the real buildings, small, in relief; mine in my tiles, the others as a shape to win */
  const CW = 88, CH = 62;
  function cards(d) {
    const list = [...d.querySelectorAll('.me-card[data-k]:not(.lk-pic)')];
    if (!list.length || !M.C) return;
    const C = M.C;
    let at = 0;
    const some = () => {                                       // a few per frame: the sheet's rise stays smooth
      for (let n = 0; n < 8 && at < list.length; n++, at++) {
        const b = list[at], k = C.K[Number(b.dataset.k)];
        if (!b.isConnected || C !== M.C) return;
        if (k && k.b && k.b.length) { b.insertBefore(cardPic(C, k, b.classList.contains('me-on')), b.firstChild); b.classList.add('lk-pic'); }
      }
      if (at < list.length) requestAnimationFrame(some);
    };
    some();
  }
  const px = (p) => (p[0] - p[1]) * 0.866, py = (p) => (p[0] + p[1]) * 0.5;   // the map's own slant
  function cardPic(C, k, on) {
    const cv = blockPic(k, { w: CW, h: CH, up: 12, col: on ? null : PAL.sil, flat: !on });
    cv.className = 'lk-card';
    return cv;
  }
  // a canvas of w x h px with the block k alone, its real buildings in the map's slant. o: col = one colour (none: its tiles),
  // flat = a silhouette, up = the tallest roof in px, hf = height factor, ghost = a taller factor drawn faint (the next floor)
  function blockPic(k, o) {
    const cv = el('canvas'), r = Math.min(2, window.devicePixelRatio || 1), g = cv.getContext('2d'), C = M.C, hf = o.hf || 1, top = Math.max(hf, o.ghost || 0);
    cv.width = o.w * r; cv.height = o.h * r;
    cv.style.width = o.w + 'px'; cv.style.height = o.h + 'px';
    const bs = C && k && k.b ? k.b.map((i) => C.B[i]).filter((b) => b && b.p && b.p.length > 2) : [];
    if (!g || !bs.length) return cv;
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (const b of bs) for (const p of b.p) { const x = px(p), y = py(p); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const s = Math.min((o.w - 8) / Math.max(1, x1 - x0), (o.h - 6 - o.up) / Math.max(1, y1 - y0)), hi = Math.max(...bs.map((b) => b.h || 8));
    const up = (b, f) => Math.max(3, (b.h || 8) / hi * o.up * f / top);
    g.setTransform(r, 0, 0, r, o.w / 2 * r, (o.h / 2 + o.up / 2) * r);
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, at = (p) => [(px(p) - cx) * s, (py(p) - cy) * s];
    bs.sort((a, b) => py(centre(a)) - py(centre(b)));
    if (o.ghost > hf) {
      g.globalAlpha = 0.3;
      for (const b of bs) picBuilding(g, b, at, up(b, o.ghost), o.col);
      g.globalAlpha = 1;
    }
    for (const b of bs) {
      if (o.flat) silhouette(g, b, at, up(b, hf), o.col); else picBuilding(g, b, at, up(b, hf), o.col);
    }
    return cv;
  }
  function silhouette(g, b, at, up, col) {
    g.fillStyle = col;
    for (let u = 0; u <= up; u += 1.5) {
      g.beginPath();
      b.p.forEach((p, j) => { const q = at(p); if (j) g.lineTo(q[0], q[1] - u); else g.moveTo(q[0], q[1] - u); });
      g.fill();
    }
  }
  // the buildings around the block k, back to front: kept, the shop paints them again at each tap
  let scene = { k: null, reach: 0, l: [] };
  function sceneOf(k, m, reach) {
    if (scene.k === k && scene.reach === reach) return scene.l;
    const l = [];
    for (const b of M.order || []) { const c = centre(b); if (metres(c, m) < reach) l.push([py(c), b]); }
    scene = { k, reach, l: l.sort((a, b) => a[0] - b[0]).map((x) => x[1]) };
    return scene.l;
  }
  // o.as = a block painted as mine (the shop, in a city where I hold none yet)
  // my streets around the block k: my blocks in the colour col(i) gives (none: their tiles) and at their height, the others pale
  function scenePic(k, o) {
    const cv = o.cv || el('canvas'), r = Math.min(2, window.devicePixelRatio || 1), g = cv.getContext('2d'), C = M.C, w = o.w, h = o.h;
    cv.width = w * r; cv.height = h * r;
    if (!g || !C || !k) return cv;
    const m = midOf(k), wide = Math.max(k.x1 - k.x0, k.y1 - k.y0) * 0.866 * 3.1, s = Math.max(w / Math.max(190, wide), 0.7), cx = px(m), cy = py(m), reach = (w + h) / s;
    g.setTransform(r, 0, 0, r, 0, 0);
    g.fillStyle = PAL.street; g.fillRect(0, 0, w, h);
    const at = (p) => [(px(p) - cx) * s + w / 2, (py(p) - cy) * s + h * 0.6];
    for (const b of sceneOf(k, m, reach)) {
      const mine = b.k === o.as || !!(M.own && M.own(b.k));
      picBuilding(g, b, at, (b.h || 8) * s * (mine ? 0.7 * o.hf(b.k) : 0.22), mine ? o.col(b.k) : PAL.pale);
    }
    return cv;
  }
  L.blockPic = blockPic;
  L.scenePic = scenePic;

  /* ================================================================ 1.5.1: each city its own sheets ============ *
   * Paper, tiles and titles take the city's own tint (cities.js; a town: one of twelve by its id), a shade deeper at night,
   * and the head of the sheet carries the city's monument */
  const TOWN_TINT = ['#b25334', '#2c7fb8', '#6ea24e', '#8a4c9e', '#c08a2b', '#2f8f86', '#ae3d55', '#4b7f9b', '#7a6a3f', '#463cb4', '#c2603a', '#3f8f6f'];
  const PAL = { sil: '#a99d86', pale: '#c9c4b8', street: '#37535c' };
  const hsl = (h, s, l) => {
    const a = s * Math.min(l, 1 - l), f = (n) => { const q = (n + h / 30) % 12; return Math.round(255 * (l - a * Math.max(-1, Math.min(q - 3, 9 - q, 1)))); };
    return hex((f(0) << 16) | (f(8) << 8) | f(4));
  };
  function hueSat(c) {
    const n = hexN(c), r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255, hi = Math.max(r, g, b), lo = Math.min(r, g, b), d = hi - lo;
    if (!d) return [40, 0.3];
    let h = (r - g) / d + 4;
    if (hi === r) h = ((g - b) / d + 6) % 6; else if (hi === g) h = (b - r) / d + 2;
    return [h * 60, Math.max(0.36, Math.min(0.62, d / (1 - Math.abs(hi + lo - 1)) || 0.4))];
  }
  function tintOf(id) {
    const c = (M.cities && Array.isArray(M.cities.list) ? M.cities.list : []).find((x) => x && x.id === id);
    if (c && isHex(c.tint)) return c.tint;
    let n = 0;
    for (const ch of String(id)) n = (n * 31 + ch.codePointAt(0)) % 9973;
    return TOWN_TINT[n % TOWN_TINT.length];
  }
  let palKey = '';
  function palette() {
    const s = document.getElementById('sheet'), id = (M.sv && M.sv.city) || cityId, dim = Math.round((1 - TH.d) * 2) / 2, key = id + ' ' + dim;
    if (!s || !id || key === palKey) return;
    const [h, sat] = hueSat(tintOf(id)), k = dim * 0.03;
    PAL.sil = hsl(h, sat * 0.42, 0.6 - k); PAL.pale = hsl(h, sat * 0.35, 0.72 - k * 2); PAL.street = hsl(h, sat * 0.5, 0.3 - k);
    const vars = { '--v151-c': hsl(h, sat, 0.42), '--v151-p0': hsl(h, 0.7, 0.975 - k * 0.6), '--mu-paper-d': hsl(h, sat * 0.8, 0.895 - k), '--mu-sand': hsl(h, sat * 0.72, 0.83 - k),
      '--mu-cream2': hsl(h, sat * 0.66, 0.8 - k), '--mu-title': hsl(h, sat, 0.27), '--mu-mute': hsl(h, sat * 0.35, 0.31) };
    for (const v of Object.keys(vars)) s.style.setProperty(v, vars[v]);
    const moved = !palKey.startsWith(id + ' ');
    palKey = key;
    if (moved) monument(id, vars['--v151-c']);
  }
  // the city's own monument (art/emblem), one flat shape in its colour behind the title; a town has none
  function monument(id, col) {
    const s = document.getElementById('sheet'), im = new Image();
    s.style.setProperty('--v151-sky', 'none');
    im.onload = () => {
      const cv = el('canvas'), g = cv.getContext('2d');
      if (!g || !palKey.startsWith(id + ' ')) return;
      cv.width = cv.height = 256;
      const r = 256 / Math.max(im.width, im.height);
      g.drawImage(im, (256 - im.width * r) / 2, 256 - im.height * r, im.width * r, im.height * r);
      g.globalCompositeOperation = 'source-atop'; g.globalAlpha = 0.72; g.fillStyle = col; g.fillRect(0, 0, 256, 256);
      g.globalCompositeOperation = 'destination-in'; g.globalAlpha = 0.2; g.fillRect(0, 0, 256, 256);
      s.style.setProperty('--v151-sky', 'url("' + cv.toDataURL('image/png') + '")');
    };
    im.onerror = () => {};
    const c = (M.cities && Array.isArray(M.cities.list) ? M.cities.list : []).find((x) => x && x.id === id);
    if (c && c.em) im.src = 'art/emblem/' + encodeURIComponent(id) + '.webp';
  }

  /* ================================================================ layers + events ====================== */
  function over(g, now) {
    if (!prepCity()) return false;
    keepHookLast();
    network(g);
    const turn = flags(g), more = particles(g, now);
    const pop = pops(g, now);
    return turn || more || pop || now < animTill;
  }

  /* ================================================================ sticker pops ============================= *
   * What just happened to a block, said with the lead's art over its roof for 1.6 s: the conquest flag on a capture,
   * the crane on a floor built, the shield on a block held at night. Pops in (scale 0 -> 1.12 -> 1, 260 ms), floats
   * up 14 px, fades for its last 300 ms. Four at most; nothing allocated per frame. */
  const POPN = 4, popK = new Int32Array(POPN).fill(-1), popT = new Float64Array(POPN), popArt = new Array(POPN).fill('');
  const POP_MS = 1600;
  let popNext = 0;
  function pop(i, art, delay) {
    if (i < 0 || i >= NK || reduce) return;
    const p = popNext;
    popNext = (popNext + 1) % POPN;
    popK[p] = i; popT[p] = now0() + (delay || 0); popArt[p] = art;
    img(art);
    kick();
  }
  L.pop = (k, art, delay) => { const kk = kOf({ k }); if (kk) pop(kk.i, art, delay); };
  function popScale(u) {
    if (u < 0.16) return 1.12 * smooth(u / 0.16);
    if (u < 0.26) return 1.12 - 0.12 * smooth((u - 0.16) / 0.1);
    return 1;
  }
  function pops(g, now) {
    let live = false;
    if (!onMap()) return false;
    const ga = g.globalAlpha;
    for (let p = 0; p < POPN; p++) {
      if (popK[p] < 0) continue;
      const u = (now - popT[p]) / POP_MS;
      if (u >= 1) { popK[p] = -1; continue; }
      live = true;
      const im = u >= 0 ? img(popArt[p]) : null;
      if (!im) continue;
      const q = P_(popK[p], false), sz = 52 * popScale(u);
      g.globalAlpha = ga * (u > 0.81 ? 1 - (u - 0.81) / 0.19 : 1);
      g.drawImage(im, q[0] - sz / 2, q[1] - 34 - 14 * smooth(u) - sz / 2, sz, sz);
    }
    g.globalAlpha = ga;
    return live;
  }
  L.over = over;
  L.moving = () => now0() < animTill;   // a block is changing its height: core paints the map afresh each frame
  if (M.layers) {
    if (Array.isArray(M.layers.under)) { M.layers.under.push(under); hasUnder = true; }
    if (Array.isArray(M.layers.over)) M.layers.over.push(over);
  }
  if (Array.isArray(M.styleHooks)) M.styleHooks.push(hook);
  if (M.on) {
    M.on('boot', () => {
      mountHud(); keepHookLast();
    });
    M.on('city:loaded', (d) => { cityId = (d && d.id) || cityId; C0 = null; prepCity(); TH.key = ''; theme(Date.now()); emblem(); intro((M.sv && M.sv.city) || cityId); wxLayer(); if (!WX.forced) { WX.at = 0; wxApply(''); wxFetch(); } kick(); });
    M.on('block:won', (d) => { const k = kOf(d); if (k && k.i < NK) kWon[k.i] = 1; });
    M.on('block:lost', (d) => { const k = kOf(d); if (k && k.i < NK) puff(k.i); });
    M.on('tick:minute', () => { if (theme(Date.now())) kick(); });
    M.on('resume', () => { TH.key = ''; theme(Date.now()); kick(); });
    M.on('resize', () => { gradKey = ''; });
    M.on('sheet:open', palette);
    M.on('sheet:open', sheetDress);
    M.on('sheet:open', () => document.body.classList.add('lk-sheet'));
    M.on('sheet:close', () => document.body.classList.remove('lk-sheet'));
    M.on('hud', () => { readopt(); dressGo(); measureBand(); readMe(); readNet(); });
    M.on('world:sync', () => setTimeout(measureBand, 50));
    window.addEventListener('teselo:edges', () => { measureBand(); kick(); });   // game/ui.js told the camera's hole and the gesture bar: the bars moved
    M.on('world:line', () => { measureBand(); kick(); });
    M.on('resize', measureBand);
    M.on('world:sync', () => { kFlag.fill(''); kick(); });
    M.on('tick:minute', () => { xmasOn = holidays(); wxFetch(); });
    M.on('resume', wxFetch);
    M.on('rules', wxFromRules);   // owners' robots may have changed: faces read again
    M.on('robot:level', robotFace);
    M.on('meta:skin', () => { readMe(); robotFace(); kick(); });
    M.on('meta:network', readNet);   // a face, roofs or a flag bought in S3's shop
    M.on('robot:chip', robotFace);
  }
  theme(Date.now());
  if (Array.isArray(M.loaded)) M.loaded.push('look');
})();
