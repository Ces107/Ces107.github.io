// Teselo 1.5.0 «Ciudad» 3D (S14): the map as a real 3D city in WebGL2 (three.js r170, vendor/three.module.min.js, MIT,
// fetched with import() only when the 3D view is on). Under the 2D canvas: core keeps the camera, the input, the style
// hooks, the layers (flags, confetti, coins) and the duel; this file draws the buildings, the ground, the sun's light and
// shadow, the lit windows and the player's network. M.gl = {on, state, set(pref), toggle(), stats}; M.net = the network.
// Projection: a perspective camera with core's cam semantics (x, y, z px per metre at the target, r turn, t tilt, cy):
// near the target it matches core's P to first order; while 3D is on M.P / M.Pin / M.inv are the perspective ones.
(function () {
  'use strict';
  const M = window.M;
  if (!M) return;
  M.loaded.push('gl');
  const T = M.T;
  const FOV = 34 * Math.PI / 180;             // vertical field of view: a mild perspective (a city seen from a hill)
  const TANH = Math.tan(FOV / 2);
  // 1.5.1: the 3D map is off for good (the flat one looks better): it never starts, there is no switch, a phone that had it on
  // is back on the flat map, and three.js is not in the app (kept in game-blocks/parked/three). The network (M.net), the taps on
  // buildings (M.gl.pick) and the sun stay in use. To bring it back: true here, and the vendor folder back in src/mundo
  const ON = false;
  const HK = 'city.gl';                         // HQ kill switch: city.gl = false keeps every phone on the 2D map
  const TEST_N = 30, TEST_SKIP = 6, MAX_MS = 36;   // the first 30 frames (after 6 of warm-up) must average <= 36 ms
  const TIERS = [{ dpr: 2, sh: 2, map: 1536 }, { dpr: 1.5, sh: 1, map: 1024 }, { dpr: 1, sh: 0, map: 512 }];   // sh: 2 soft shadows, 1 hard, 0 none
  const RISE_MS = 1500;
  const MARK_MS = 14 * 864e5, TIER_MS = 7 * 864e5;   // how long 'slow' and 'crash' keep a phone on the 2D map; then one better tier is tried
  const RAD = Math.PI / 180;

  // ---------------- save (sv.gl): pref 'auto' | 'on' | 'off'; slow = the phone failed the frame test (auto stays 2D) ----------------
  function st0() {
    const sv = M.sv;
    if (!sv.gl || typeof sv.gl !== 'object') sv.gl = { pref: 'auto', slow: 0, tier: 0 };
    return sv.gl;
  }
  function hqOn() {
    if (!M.B || typeof M.B.cfg !== 'function') return true;
    try { return M.B.cfg(HK, true) !== false; } catch (e) { return true; }
  }
  // HQ city.glPct: how many phones of 100 start in 3D on their own (a new renderer goes out in steps). Each phone draws its
  // number once; the 2D / 3D switch stays for everybody
  function inShare() {
    let n;
    try { n = Number(M.B.cfg(HK + 'Pct', 100)); } catch (e) { return true; }
    if (!Number.isFinite(n) || n >= 100) return true;
    const s = st0();
    if (!(s.roll >= 0 && s.roll < 100)) { s.roll = Math.floor(Math.random() * 100); if (M.saveSoon) M.saveSoon(); }
    return s.roll < n;
  }
  // Android vitals, 22 Dec 2026: most of the game's freezes (ANR) happen inside the graphics driver of PowerVR, small Mali and old
  // Adreno chips, on the flat game already. Those phones keep the 2D map unless the player picks 3D. HQ city.glGpu = false: no filter
  function strong(name) {
    const n = String(name || ''), num = (re) => { const m = n.match(re); return m ? Number(m[1]) : 0; };
    if (/adreno/i.test(n)) { const a = num(/adreno\D*(\d{3})/i); return a >= 620 && a !== 702; }
    if (/immortalis|xclipse/i.test(n)) return true;
    if (/mali/i.test(n)) { const g = num(/mali-g(\d+)/i); return (g >= 68 && g < 100) || g >= 610; }
    if (/powervr/i.test(n)) return /DXT/.test(n);
    return !/android/i.test(navigator.userAgent);   // a computer, an iPhone; a chip nobody knows stays flat
  }
  // the chip's name, asked once per phone and only over a still map (start)
  function askGpu() {
    const s = st0();
    if (typeof s.gpu === 'string') return;
    let n = '';
    // the game asked at launch (gamekit's quality.js): no second graphics context for the same answer
    try { n = String(JSON.parse(localStorage.getItem('gamekit.quality.gpu') || '{}').r || ''); } catch (e) { n = ''; }
    if (!n) {
      try {
        const g = document.createElement('canvas').getContext('webgl2'), x = g && g.getExtension('WEBGL_debug_renderer_info');
        if (g) n = String(g.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : g.RENDERER) || '');
        const l = g && g.getExtension('WEBGL_lose_context');
        if (l) l.loseContext();
      } catch (e) { /* no name: '' */ }
    }
    s.gpu = n.slice(0, 80);
  }
  function weakGpu() {
    const s = st0();
    if (typeof s.gpu !== 'string' || s.notest || strong(s.gpu)) return false;
    try { return M.B.cfg(HK + 'Gpu', true) !== false; } catch (e) { return true; }
  }
  function lowMem() {
    const nav = /** @type {any} */ (window.navigator || {}), dm = Number(nav['deviceMemory']) || 0;   // absent = unknown
    return dm > 0 && dm < 3;
  }
  function hasGL2() {
    if (G.gl2 !== null) return G.gl2;
    G.gl2 = typeof window.WebGL2RenderingContext === 'function';
    return G.gl2;
  }
  // may this phone show the 3D view now? ('' = yes, else why not)
  function why() {
    const s = st0();
    if (!ON) return 'parked';
    if (!hqOn()) return 'hq';
    if (!hasGL2()) return 'gl2';
    if (s.pref === 'off') return 'off';
    if (s.pref === 'on') return '';
    if (!inShare()) return 'share';
    if (lowMem()) return 'mem';
    if (weakGpu()) return 'gpu';
    if (G.slowSession || (s.slow >= 2 && Date.now() - (s.slowAt || 0) < MARK_MS)) return 'slow';   // slow in two sessions: 2D for two weeks
    if (G.lost > 1 || G.lostAway > 4) return 'lost';
    if (G.bad > 1) return 'build';
    if (s.crash >= 2 && Date.now() - (s.crashAt || 0) < MARK_MS) return 'crash';
    return '';
  }

  const G = M.gl = {
    on: false,            // the 3D city is what the map shows (test or on)
    state: 'off',         // 'off' | 'loading' | 'test' | 'on' | 'fail'
    gl2: null,
    why: '',
    strong,               // (chip name) -> does 3D start on its own there
    lost: 0,              // graphics contexts lost on screen in this session (the second one stays on the 2D map)
    lostAway: 0,          // lost while the app was away (Android takes them back when it likes): five are allowed
    bad: 0,               // loads or builds that failed
    // something outside this file moved in the scene (cars, tiles): draw the next frame; shadows = the shadow pass too
    touch(shadows) { DIRTY.on = true; if (shadows) DIRTY.sh = true; },
    // the playable block under the finger, buildings included, in 2D and 3D (undefined = no building there: use the ground)
    pick: (X, Y) => pickAt(X, Y),
    stats: { frames: 0, shadows: 0, calls: 0, tris: 0, fps: 0, tier: 0, bld: 0, verts: 0, ms: 0, net: 0 },
    set(pref) { setPref(pref); },
    toggle() { setPref(shown() ? 'off' : 'on'); },
    // the sun over the city now: {el, az} in degrees (az from north, clockwise)
    sun: (ms) => { const s = sunNow(ms || Date.now()); return { el: s.el / RAD, az: s.az / RAD }; },
    // for other 3D effects (S16 fx.js): three.js, the scene and the camera while 3D is on (null otherwise); hideBlock(k, on)
    // hides a block's buildings (on = false shows them again); the caller kicks frames while its effect runs
    get three() { return G.on ? THREE : null; },
    get scene() { return G.on ? scene : null; },
    get camera() { return G.on ? camera : null; },
    get renderer() { return G.on ? R : null; },
    hideBlock(k, on) {
      const i = typeof k === 'number' ? k : k && k.i;
      if (typeof i !== 'number') return;
      if (on === false) HID.delete(i); else HID.add(i);
      M.kick();
    },
  };
  const HID = new Set();
  const DIRTY = { on: true, sh: true, marks: true, cam: '', at: 0, key: '' };

  // ================================================================ the network (shared with S3) ===============
  // The player's owned blocks that touch across one street form a network. Two blocks touch when their boxes face each
  // other across a gap of at most NET_GAP metres and run side by side for at least NET_OV metres.
  const NET_GAP = 46, NET_OV = 8;
  const NET = { C: null, pairs: [], mine: new Uint8Array(0), own: [], col: [], links: [], groups: [], gid: new Int32Array(0), ver: 0, sig: -1 };
  function pairOf(a, b) {
    const gx = Math.max(a.x0, b.x0) - Math.min(a.x1, b.x1), oy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
    const gy = Math.max(a.y0, b.y0) - Math.min(a.y1, b.y1), ox = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
    if (gx > -12 && gx <= NET_GAP && oy >= NET_OV && gx >= gy) {
      const x = (Math.min(a.x1, b.x1) + Math.max(a.x0, b.x0)) / 2, y0 = Math.max(a.y0, b.y0), y1 = Math.min(a.y1, b.y1);
      return { i: a.i, j: b.i, ax: 'y', c: x, s0: y0, s1: y1, w: Math.max(4, gx) };
    }
    if (gy > -12 && gy <= NET_GAP && ox >= NET_OV) {
      const y = (Math.min(a.y1, b.y1) + Math.max(a.y0, b.y0)) / 2, x0 = Math.max(a.x0, b.x0), x1 = Math.min(a.x1, b.x1);
      return { i: a.i, j: b.i, ax: 'x', c: y, s0: x0, s1: x1, w: Math.max(4, gy) };
    }
    return null;
  }
  function netPrep(C) {
    if (NET.C === C) return;
    NET.C = C; NET.pairs = []; NET.sig = -1;
    const P = C.K.filter((k) => k.pc);
    for (let a = 0; a < P.length; a++) {
      for (let b = a + 1; b < P.length; b++) {
        const p = pairOf(P[a], P[b]);
        if (p) NET.pairs.push(p);
      }
    }
    NET.mine = new Uint8Array(C.K.length);
    NET.own = new Array(C.K.length).fill(null);
    NET.col = new Array(C.K.length).fill('');
    NET.gid = new Int32Array(C.K.length).fill(-1);
  }
  // who holds block i for the network: 'me', another owner's nickname, or null (from the style hooks: the server's map too).
  // fromCap: what the last frame's styles said (no hook runs again; the frame's own path)
  const RD = { m: 0, who: '', col: '' };
  function readOne(k, cap) {
    const i = k.i;
    if (cap) { RD.m = CAP.mine[i]; RD.who = CAP.who[i]; RD.col = CAP.raw[i]; return RD; }
    const s = M.blockStyle(k);
    RD.m = s.mine ? 1 : 0;
    RD.who = s.owner && s.owner !== 'me' ? String(s.owner) : '';
    RD.col = typeof s.col === 'string' ? s.col : '';
    return RD;
  }
  function sigOf(i, r) {
    if (r.m) return i * 2 + 1;
    return r.who ? i * 2 + 2 + r.who.length * 977 : 0;
  }
  function netRead(fromCap) {
    const C = M.C;
    if (!C) return false;
    netPrep(C);
    const cap = fromCap && CAP.mine.length === C.K.length;
    let sig = 0;
    for (const k of M.play) {
      const i = k.i, r = readOne(k, cap);
      NET.mine[i] = r.m;
      NET.own[i] = r.m ? 'me' : r.who || null;
      NET.col[i] = r.col || '#9aa7ad';
      sig = Math.trunc(Math.imul(sig, 31) + sigOf(i, r));
    }
    if (sig === NET.sig) return false;
    NET.sig = sig;
    netGroups();
    return true;
  }
  function addAdj(adj, a, b) {
    if (!adj[a]) adj[a] = [];
    adj[a].push(b);
  }
  // the links to draw (mine, and other owners' between two blocks of the same owner) and my adjacency
  function netLinks(adj) {
    NET.links = [];
    for (const p of NET.pairs) {
      const both = NET.mine[p.i] && NET.mine[p.j];
      const other = !both && NET.own[p.i] && NET.own[p.i] !== 'me' && NET.own[p.i] === NET.own[p.j];
      if (both || other) NET.links.push(p);
      if (both) { addAdj(adj, p.i, p.j); addAdj(adj, p.j, p.i); }
    }
  }
  function flood(i, z, adj, gid) {
    const g = [], stack = [i];
    gid[i] = z;
    while (stack.length) {
      const v = stack.pop();
      g.push(v);
      for (const w of adj[v] || []) {
        if (gid[w] >= 0) continue;
        gid[w] = z;
        stack.push(w);
      }
    }
    return g;
  }
  function netGroups() {
    const n = NET.mine.length, gid = NET.gid, adj = new Array(n);
    gid.fill(-1);
    netLinks(adj);
    const groups = [];
    for (let i = 0; i < n; i++) if (NET.mine[i] && gid[i] < 0) groups.push(flood(i, groups.length, adj, gid));
    // biggest first; group ids follow that order
    groups.sort((a, b) => b.length - a.length);
    groups.forEach((g, z) => { for (const v of g) gid[v] = z; });
    NET.groups = groups;
    NET.ver++;
    G.stats.net = NET.links.length;
    M.emit('net:change', { groups: groups.length, biggest: groups.length ? groups[0].length : 0, links: NET.links.length });
  }
  M.net = {
    // my groups of touching blocks, biggest first: [[block index ...]]
    groups() { netRead(); return NET.groups.map((g) => [...g]); },
    // how many of my blocks are in k's network (0 = k is not mine, 1 = alone)
    size(k) {
      netRead();
      const i = typeof k === 'number' ? k : k && k.i;
      const z = typeof i === 'number' ? NET.gid[i] : -1;
      return z >= 0 && NET.groups[z] ? NET.groups[z].length : 0;
    },
    // the street links between my blocks: [{i, j}] (also other owners' links when all = true)
    links(all) { netRead(); return NET.links.filter((p) => all || (NET.mine[p.i] && NET.mine[p.j])).map((p) => ({ i: p.i, j: p.j })); },
    // the free blocks that would join my network (a good next target)
    edge() {
      netRead();
      const out = [];
      for (const p of NET.pairs) {
        if (NET.mine[p.i] && !NET.own[p.j] && !out.includes(p.j)) out.push(p.j);
        if (NET.mine[p.j] && !NET.own[p.i] && !out.includes(p.i)) out.push(p.i);
      }
      return out;
    },
    get ver() { return NET.ver; },
  };
  M.on('city:loaded', () => { NET.sig = -1; netRead(); });
  M.on('block:won', () => netRead());
  M.on('block:lost', () => netRead());
  M.on('world:sync', () => netRead());

  // the network on the 2D map (phones without the 3D view): one still glow path on the streets, under the buildings
  const PA = [0, 0], PB = [0, 0];
  function netPath(g) {
    for (const p of NET.links) {
      if (!(NET.mine[p.i] && NET.mine[p.j])) continue;
      segEnds(p);
      M.Pin(SE[0], SE[1], 0, PA); M.Pin(SE[2], SE[3], 0, PB);
      g.moveTo(PA[0], PA[1]); g.lineTo(PB[0], PB[1]);
      M.Pin(SE[4], SE[5], 0, PA); M.Pin(SE[6], SE[7], 0, PB);
      g.moveTo(PA[0], PA[1]); g.lineTo(PB[0], PB[1]);
    }
  }
  function net2d(g) {
    if (G.on || !M.C || !M.Pin) return;
    netRead(true);
    if (!NET.links.length) return;
    if (Math.sin(M.cam.t || 0) < 0.3) return;
    g.save();
    g.lineCap = 'round';
    for (let pass = 0; pass < 2; pass++) {
      g.beginPath();
      netPath(g);
      g.globalAlpha = pass ? 0.95 : 0.28;
      g.strokeStyle = pass ? '#e9fff7' : '#7dffd8';
      g.lineWidth = pass ? Math.max(1.2, 0.9 * M.cam.z) : Math.max(5, 5 * M.cam.z);
      g.stroke();
    }
    g.restore();
  }
  // a link's two strokes: along the street between the blocks, and the bridge across it at the middle
  const SE = new Float64Array(8);
  function segEnds(p) {
    const m = (p.s0 + p.s1) / 2, h = p.w / 2 + 2, pad = Math.min(6, (p.s1 - p.s0) / 4);
    if (p.ax === 'y') { SE[0] = p.c; SE[1] = p.s0 + pad; SE[2] = p.c; SE[3] = p.s1 - pad; SE[4] = p.c - h; SE[5] = m; SE[6] = p.c + h; SE[7] = m; }
    else { SE[0] = p.s0 + pad; SE[1] = p.c; SE[2] = p.s1 - pad; SE[3] = p.c; SE[4] = m; SE[5] = p.c - h; SE[6] = m; SE[7] = p.c + h; }
  }

  // ================================================================ the sun ================================
  // The standard low-precision solar position (Astronomical Almanac, ~0.01 deg): elevation and azimuth for the city's
  // latitude / longitude at this UTC instant. M.look.force (S5's debug elevation) wins for the elevation.
  function where() {
    const C = M.C || {};
    if (typeof C.lat === 'number' && typeof C.lon === 'number') return [C.lat, C.lon];
    if (Array.isArray(C.ll) && C.ll.length === 2) return C.ll;
    if (M.look && typeof M.look.where === 'function') {
      try { const w = M.look.where(); if (w) return w; } catch (e) { /* look.js mid-load */ }
    }
    return [40, -new Date().getTimezoneOffset() / 4];   // the phone's zone: its sun is close enough
  }
  const SUN = { el: 0.6, az: 2.4, at: 0 };
  function sunNow(ms) {
    const w = where(), d = ms / 864e5 - 10957.5;
    const g = (357.529 + 0.98560028 * d) * RAD, q = 280.459 + 0.98564736 * d;
    const L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD, e = (23.439 - 3.6e-7 * d) * RAD;
    const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)), dec = Math.asin(Math.sin(e) * Math.sin(L));
    const gmst = 18.697374558 + 24.06570982441908 * d, lst = (gmst * 15 + w[1]) * RAD, H = lst - ra, lat = w[0] * RAD;
    SUN.el = Math.asin(Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(H));
    SUN.az = Math.atan2(-Math.sin(H), Math.tan(dec) * Math.cos(lat) - Math.sin(lat) * Math.cos(H));
    if (M.look && typeof M.look.force === 'number') SUN.el = M.look.force * RAD;
    SUN.at = ms;
    return SUN;
  }
  G.sunPos = sunNow;   // pure check: M.gl.sunPos(Date.UTC(2026, 5, 21, 12)) at Valencia ~ 73 deg, az ~ 180

  // ================================================================ projection ===============================
  // world (x, y metres on the ground, h up) -> three (X = x, Y = h, Z = y). Camera basis from core's cam:
  // right R = (c, 0, -s), up U = (-s cos t, sin t, -c cos t), back B = (s sin t, cos t, c sin t); eye = target + D B,
  // D = H / (2 z tan(fov/2)) so the target keeps z px per metre and sits at (W/2, H cy).
  const PJ = { x: NaN, y: 0, z: 0, r: 0, t: 0, cy: 0, W: 0, H: 0, ex: 0, ey: 0, ez: 0, rx: 1, rz: 0, ux: 0, uy: 1, uz: 0, bx: 0, by: 1, bz: 0, F: 1, D: 1, D0: 1, tn: 0 };
  const OPEN = { k: 1, dir: 0, last: 0, wait: 0 };   // the lens: 0 = as flat as the 2D map, 1 = the full perspective
  function pj() {
    const c = M.cam, tn = TANH * (0.05 + 0.95 * smooth(OPEN.k));
    if (c.x === PJ.x && c.y === PJ.y && c.z === PJ.z && c.r === PJ.r && c.t === PJ.t && c.cy === PJ.cy && M.W === PJ.W && M.H === PJ.H && Math.abs(tn - PJ.tn) < 1e-9) return PJ;
    PJ.x = c.x; PJ.y = c.y; PJ.z = c.z; PJ.r = c.r; PJ.t = c.t; PJ.cy = c.cy; PJ.W = M.W; PJ.H = M.H; PJ.tn = tn;
    const cr = Math.cos(c.r), sr = Math.sin(c.r), ct = Math.cos(c.t), st = Math.sin(c.t);
    PJ.rx = cr; PJ.rz = -sr;
    PJ.ux = -sr * ct; PJ.uy = st; PJ.uz = -cr * ct;
    PJ.bx = sr * st; PJ.by = ct; PJ.bz = cr * st;
    PJ.F = M.H / (2 * tn);
    PJ.D = PJ.F / Math.max(1e-3, c.z);
    PJ.D0 = PJ.D * tn / TANH;                     // the full lens's distance: the fog and the clip planes are measured with it
    PJ.ex = c.x + PJ.D * PJ.bx; PJ.ey = PJ.D * PJ.by; PJ.ez = c.y + PJ.D * PJ.bz;
    return PJ;
  }
  function Pin3(x, y, h, out) {
    const p = pj(), dx = x - p.ex, dy = h - p.ey, dz = y - p.ez;
    const xc = dx * p.rx + dz * p.rz, yc = dx * p.ux + dy * p.uy + dz * p.uz, w = Math.max(1, -(dx * p.bx + dy * p.by + dz * p.bz));
    out[0] = p.W / 2 + xc * p.F / w;
    out[1] = p.H * p.cy - yc * p.F / w;
    return out;
  }
  function P3(x, y, h) { return Pin3(x, y, h, [0, 0]); }
  // screen -> the ground (h = 0); a point above the horizon lands far away along the view
  function inv3(X, Y) {
    const p = pj(), a = (X - p.W / 2) / p.F, b = -(Y - p.H * p.cy) / p.F;
    const dx = p.rx * a + p.ux * b - p.bx, dy = p.uy * b - p.by, dz = p.rz * a + p.uz * b - p.bz;
    if (dy > -1e-3) { const n = Math.hypot(dx, dz) || 1; return [p.ex + dx / n * 4000, p.ez + dz / n * 4000]; }
    const l = -p.ey / dy;
    return [p.ex + dx * l, p.ez + dz * l];
  }
  G.P = P3; G.Pin = Pin3; G.inv = inv3;
  const P2 = { P: M.P, Pin: M.Pin, inv: M.inv };
  function useProj(on) {
    M.P = on ? P3 : P2.P; M.Pin = on ? Pin3 : P2.Pin; M.inv = on ? inv3 : P2.inv;
    if (M.proj !== undefined || on) M.proj = on ? { P: P3, Pin: Pin3, inv: inv3 } : null;   // core routes its own taps / pans through M.proj when it has it (ASK S1)
  }

  // ---------------- core's 2D buildings off while 3D draws them: core's M.opts.drawBuildings when it has it; else the map
  // layer clears the 2D canvas right after core drew them (M.order is never touched: share.js / props.js read it) ----------------
  function core2d(on) {
    if (M.opts && 'drawBuildings' in M.opts) M.opts.drawBuildings = on;
  }

  // ================================================================ the style capture ========================
  // A hook kept just before look.js's (which is kept last): the raw colours other hooks chose, before look tints them
  // for the 2D hour (the 3D light does the hour). After the frame's styles ran, st.h is look's animated height.
  const CAP = { raw: [], who: [], st: [], guard: new Uint8Array(0), mine: new Uint8Array(0), own: new Uint8Array(0), sp: [] };
  function capHook(k, st) {
    const i = k.i;
    if (typeof i !== 'number' || !st) return;
    if (i >= CAP.guard.length) return;
    CAP.st[i] = st;
    // in 3D a landmark nobody holds stands over the city (look.js reads the height after this hook: its flag and the taps follow)
    if (G.on && k.lm && k.pc && !st.mine && !st.owner && st.h < 0.62) st.h = 0.62;
    CAP.mine[i] = st.mine ? 1 : 0;
    CAP.own[i] = st.mine || st.owner ? 1 : 0;
    CAP.guard[i] = st.guard || (k.lm && k.pc && !st.mine && !st.owner) ? 1 : 0;
    CAP.who[i] = st.owner && st.owner !== 'me' ? String(st.owner) : '';
    CAP.raw[i] = typeof st.col === 'string' && st.col.charAt(0) === '#' ? st.col : '';
    const sp = st.sponsor;
    CAP.sp[i] = sp && typeof sp === 'object' ? String(sp.color || sp.col || '#f2c14e') : '';
  }
  M.styleHooks.push(capHook);
  function keepCapBeforeLook() {
    const H = M.styleHooks, look = M.look && M.look.hook;
    const at = H.indexOf(capHook), want = look && H[H.length - 1] === look ? H.length - 2 : H.length - 1;
    if (at === want) return;
    if (at >= 0) H.splice(at, 1);
    if (look && H[H.length - 1] === look) H.splice(H.length - 1, 0, capHook);
    else H.push(capHook);
  }
  function capAlloc(n) {
    if (CAP.guard.length === n) return;
    CAP.guard = new Uint8Array(n); CAP.mine = new Uint8Array(n); CAP.own = new Uint8Array(n);
    CAP.raw = new Array(n).fill(''); CAP.who = new Array(n).fill(''); CAP.st = new Array(n).fill(null); CAP.sp = new Array(n).fill('');
  }

  // ================================================================ three.js, loaded on demand =================
  let THREE = null, R = null, cv = null, scene = null, camera = null, sun = null, hemi = null;
  let city = null, blkTex = null, blkData = null, NK = 0, U = null, netMesh = null, netMat = null, groundMesh = null;
  let loadP = null;
  // three.js is an ES module: a one-line inline module script imports it (relative to mundo/index.html) and hands it over
  function loadThree() {
    if (THREE) return Promise.resolve(THREE);
    if (!loadP) {
      loadP = new Promise((ok, no) => {
        if (window.TZ_THREE) { ok(window.TZ_THREE); return; }
        const s = document.createElement('script');
        const tm = setTimeout(() => no(new Error('three timeout')), 20000);
        window.addEventListener('tz-three', () => { clearTimeout(tm); if (window.TZ_THREE) ok(window.TZ_THREE); else no(new Error('three empty')); }, { once: true });
        s.type = 'module';
        s.addEventListener('error', () => { clearTimeout(tm); no(new Error('three load')); });
        s.textContent = "import * as T from './vendor/three.module.min.js'; window.TZ_THREE = T; window.dispatchEvent(new Event('tz-three'));";
        document.head.appendChild(s);
      }).then((m) => { THREE = m; return m; });
      loadP.catch(() => { loadP = null; });
    }
    return loadP;
  }

  // the palette (the game's board, S5's look.js): read live so a retheme follows
  const PAL = { street: '#2c5a6a', side: '#3d6f7d', idle: '#4d7684', free: '#dcd5c7', boss: '#ecc77e', mine: '#7fb3a3', plinth: '#9ff0d8', win: '#ffd98a', winMine: '#ffeab0', far: '#5f909b' };
  function pal() {
    const L = M.look && M.look.COL;
    if (!L) return PAL;
    for (const key of ['idle', 'free', 'boss', 'mine', 'plinth', 'win', 'winMine', 'far']) if (typeof L[key] === 'string') PAL[key] = L[key];
    if (typeof L.near === 'string') PAL.street = L.near;
    return PAL;
  }
  const tmpC = { r: 0, g: 0, b: 0 };
  let colObj = null;
  // '#rrggbb' -> linear rgb (three's colour management: vertex colours and data textures are linear)
  function lin(hex, out) {
    if (!colObj) colObj = new THREE.Color();
    try { colObj.set(hex || '#888888'); } catch (e) { colObj.set('#888888'); }
    out.r = colObj.r; out.g = colObj.g; out.b = colObj.b;
    return out;
  }

  // ---------------- the city's geometry: every footprint extruded, one merged mesh; per-block colour and height live in a data texture ----------------
  // vertex attributes: position (real height at the top ring, 0 at the base), normal, color (the trencadís colour of a playable
  // block's building), aBlk (block index; NK = buildings outside the blocks), aWin (s along the wall in metres, seed, wall 1 / roof 0,
  // distance from the block centre 0..1 for the capture wave)
  function ringOf(p) {
    const closed = p.length > 1 && p[0][0] === p[p.length - 1][0] && p[0][1] === p[p.length - 1][1];
    return closed ? p.length - 1 : p.length;
  }
  function areaOf(p, n) {
    let a = 0;
    for (let i = 0; i < n; i++) { const q = p[i], r = p[(i + 1) % n]; a += q[0] * r[1] - r[0] * q[1]; }
    return a / 2;
  }
  function seedOf(i) { const x = Math.sin(i * 12.9898 + 4.1414) * 43758.5453; return x - Math.floor(x); }
  function usable(b) {
    return !!b && Array.isArray(b.p) && b.p.length >= 3 && b.h > 0 && ringOf(b.p) >= 3;
  }
  // the geometry writer: the current building's colour / block / seed / wave distance, then vertices one by one
  const GW = { pos: null, nor: null, col: null, blk: null, win: null, idx: null, v: 0, c: { r: 1, g: 1, b: 1 }, kb: 0, seed: 0, rad: 0, s: 0, wall: 1 };
  function vert(x, y, z, N) {
    const v = GW.v, c = GW.c;
    GW.pos[v * 3] = x; GW.pos[v * 3 + 1] = y; GW.pos[v * 3 + 2] = z;
    GW.nor[v * 3] = N[0]; GW.nor[v * 3 + 1] = N[1]; GW.nor[v * 3 + 2] = N[2];
    GW.col[v * 3] = c.r; GW.col[v * 3 + 1] = c.g; GW.col[v * 3 + 2] = c.b;
    GW.blk[v] = GW.kb;
    GW.win[v * 4] = GW.s; GW.win[v * 4 + 1] = GW.seed; GW.win[v * 4 + 2] = GW.wall; GW.win[v * 4 + 3] = GW.rad;
    GW.v++;
    return v;
  }
  // push a triangle wound so that its face normal points along N (three's front faces)
  function wind(a, b, c, N) {
    const pos = GW.pos, ax = pos[a * 3], ay = pos[a * 3 + 1], az = pos[a * 3 + 2];
    const ux = pos[b * 3] - ax, uy = pos[b * 3 + 1] - ay, uz = pos[b * 3 + 2] - az;
    const vx = pos[c * 3] - ax, vy = pos[c * 3 + 1] - ay, vz = pos[c * 3 + 2] - az;
    const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
    if (fx * N[0] + fy * N[1] + fz * N[2] >= 0) GW.idx.push(a, b, c);
    else GW.idx.push(a, c, b);
  }
  function rawTile(b) {
    const c = b.c0 === undefined ? b.c : b.c0;   // look.js keeps the day colour in c0 and tints c for the 2D hour
    return c || PAL.mine;
  }
  function waveRad(b, k) {
    if (!k || !b.m) return 0;
    const mx = (k.x0 + k.x1) / 2, my = (k.y0 + k.y1) / 2, rr = Math.hypot(k.x1 - k.x0, k.y1 - k.y0) / 2 || 1;
    return Math.min(1, Math.hypot(b.m[0] - mx, b.m[1] - my) / rr);
  }
  const UP = [0, 1, 0], NW = [0, 0, 0];
  // walls: outward normals, two triangles per edge
  function walls(p, rn, h, sg) {
    GW.wall = 1; GW.s = 0;
    for (let i = 0; i < rn; i++) {
      const a = p[i], e = p[(i + 1) % rn], dx = e[0] - a[0], dz = e[1] - a[1], L = Math.hypot(dx, dz) || 1;
      NW[0] = dz / L * sg; NW[1] = 0; NW[2] = -dx / L * sg;
      const s0 = GW.s;
      const v0 = vert(a[0], 0, a[1], NW), v3 = vert(a[0], h, a[1], NW);
      GW.s = s0 + L;
      const v1 = vert(e[0], 0, e[1], NW), v2 = vert(e[0], h, e[1], NW);
      wind(v0, v1, v2, NW); wind(v0, v2, v3, NW);
    }
  }
  // the roof: one cap (earcut through three's ShapeUtils), facing up
  function roof(p, rn, h) {
    GW.wall = 0; GW.s = 0;
    const ring = [], base = GW.v;
    for (let i = 0; i < rn; i++) GW.edge.push(base + i, base + (i + 1) % rn);
    for (let i = 0; i < rn; i++) { ring.push(new THREE.Vector2(p[i][0], p[i][1])); vert(p[i][0], h, p[i][1], UP); }
    let tris = [];
    try { tris = THREE.ShapeUtils.triangulateShape(ring, []); } catch (e) { tris = []; }
    for (const t of tris) wind(base + t[0], base + t[1], base + t[2], UP);
  }
  // the holidays' bulbs (look.js draws them on the 2D map): one point every ~5 m of roof edge, lit on the player's blocks
  function bulbs(p, rn, h, i) {
    if (!festive()) return;
    for (let j = 0; j < rn; j++) {
      const a = p[j], e = p[(j + 1) % rn], L = Math.hypot(e[0] - a[0], e[1] - a[1]), n = Math.floor(L / 5);
      for (let q = 0; q < n; q++) {
        const u = (q + 0.5) / n;
        GW.bulb.push([a[0] + (e[0] - a[0]) * u, h, a[1] + (e[1] - a[1]) * u, i, GW.bulb.length % 5]);
      }
    }
  }
  function festive() {   // the same days as look.js: 12 Dec - 6 Jan
    const d = new Date(), m = d.getMonth(), day = d.getDate();
    return (m === 11 && day >= 12) || (m === 0 && day <= 6);
  }
  function buildGeometry(C) {
    const n = C.K.length, list = [...C.B.keys()].filter((bi) => usable(C.B[bi])), nv = list.reduce((v, bi) => v + ringOf(C.B[bi].p) * 5, 0);
    Object.assign(GW, { pos: new Float32Array(nv * 3), nor: new Float32Array(nv * 3), col: new Float32Array(nv * 3), blk: new Float32Array(nv), win: new Float32Array(nv * 4), idx: [], edge: [], bulb: [], v: 0 });
    for (const bi of list) {
      const b = C.B[bi], p = b.p, rn = ringOf(p), k = b.k;
      GW.kb = k && typeof k.i === 'number' ? k.i : n;
      GW.seed = seedOf(bi);
      GW.rad = waveRad(b, k);
      lin(k && k.pc ? rawTile(b) : '#ffffff', GW.c);
      walls(p, rn, b.h, areaOf(p, rn) >= 0 ? 1 : -1);
      roof(p, rn, b.h);
      if (k && k.pc) bulbs(p, rn, b.h, k.i);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(GW.pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(GW.nor, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(GW.col, 3));
    geo.setAttribute('aBlk', new THREE.BufferAttribute(GW.blk, 1));
    geo.setAttribute('aWin', new THREE.BufferAttribute(GW.win, 4));
    geo.setIndex(new THREE.BufferAttribute(GW.v > 65535 ? new Uint32Array(GW.idx) : new Uint16Array(GW.idx), 1));
    geo.computeBoundingSphere();
    // the roofs' outlines share the vertices (one more index), as the 2D map draws them
    const lines = new THREE.BufferGeometry();
    for (const n2 of Object.keys(geo.attributes)) lines.setAttribute(n2, geo.attributes[n2]);
    lines.setIndex(new THREE.BufferAttribute(GW.v > 65535 ? new Uint32Array(GW.edge) : new Uint16Array(GW.edge), 1));
    const pts = new THREE.BufferGeometry();
    pts.setAttribute('position', new THREE.BufferAttribute(new Float32Array(GW.bulb.flatMap((q) => [q[0], q[1], q[2]])), 3));
    pts.setAttribute('aBlk', new THREE.BufferAttribute(new Float32Array(GW.bulb.map((q) => q[3])), 1));
    pts.setAttribute('aTone', new THREE.BufferAttribute(new Float32Array(GW.bulb.map((q) => q[4])), 1));
    G.stats.bld = list.length; G.stats.verts = GW.v; G.stats.tri0 = GW.idx.length / 3;
    GW.pos = null; GW.nor = null; GW.col = null; GW.blk = null; GW.win = null; GW.idx = null; GW.edge = null; GW.bulb = null;
    return { geo, lines, pts };
  }
  // the blocks' ground (pavement) as one mesh: a quad per block box, 0.15 m up, coloured per block from the texture's row 2
  function buildPads(C) {
    const n = C.K.length, pos = new Float32Array(n * 4 * 3), blk = new Float32Array(n * 4), pd = new Float32Array(n * 16), idx = [];
    C.K.forEach((k, i) => {
      const q = [[k.x0, k.y0], [k.x1, k.y0], [k.x1, k.y1], [k.x0, k.y1]];
      for (let j = 0; j < 4; j++) { pos[(i * 4 + j) * 3] = q[j][0]; pos[(i * 4 + j) * 3 + 1] = 0.15; pos[(i * 4 + j) * 3 + 2] = q[j][1]; blk[i * 4 + j] = i; pd.set([q[j][0] - k.x0, q[j][1] - k.y0, k.x1 - k.x0, k.y1 - k.y0], (i * 4 + j) * 4); }
      const b = i * 4;
      idx.push(b, b + 2, b + 1, b, b + 3, b + 2);
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const nor = new Float32Array(n * 4 * 3);
    for (let i = 0; i < n * 4; i++) nor[i * 3 + 1] = 1;
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('aBlk', new THREE.BufferAttribute(blk, 1));
    geo.setAttribute('aPd', new THREE.BufferAttribute(pd, 4));
    geo.setIndex(idx);
    return geo;
  }

  // ---------------- shaders: three's Lambert with the block texture (colour, height, windows) spliced in ----------------
  const VS_HEAD = 'attribute float aBlk;\nattribute vec4 aWin;\nuniform sampler2D uBlk;\nuniform float uRiseK;\nuniform float uRiseU;\n' +
    'varying vec4 vWin;\nvarying vec4 vLit;\nvarying float vY;\nvarying vec2 vXZ;\n';
  // the capture wave (core's riseF): buildings rise from the block's centre outward
  const VS_RISE = 'float riseF(float f, float rad) {\n  float u = clamp((uRiseU - rad * 0.45) / 0.5, 0.0, 1.0);\n' +
    '  if (u <= 0.0) return 0.02;\n  float w = u - 1.0;\n  return f * (1.0 + 1.6 * w * w * w + 0.6 * w * w);\n}\n';
  const VS_FETCH = 'vec4 bA = texelFetch(uBlk, ivec2(int(aBlk + 0.5), 0), 0);\nvec4 bB = texelFetch(uBlk, ivec2(int(aBlk + 0.5), 1), 0);\n';
  const VS_SCALE = 'float hf = bB.r;\nif (abs(aBlk - uRiseK) < 0.5) hf = riseF(hf, aWin.w);\ntransformed.y *= hf;\n' +
    'if (bB.g > 0.5) transformed = vec3(0.0, -200.0, 0.0);\n';
  function vsPatch(sh, depth, line) {
    sh.vertexShader = VS_HEAD + VS_RISE + sh.vertexShader;
    if (depth) {
      sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + VS_FETCH + VS_SCALE);
      return;
    }
    sh.vertexShader = sh.vertexShader
      .replace('#include <color_vertex>', VS_FETCH + 'vColor = mix(color, bA.rgb, bA.a);\nvWin = aWin;\nvec4 bD = texelFetch(uBlk, ivec2(int(aBlk + 0.5), 3), 0);\nvLit = vec4(bB.b, bB.a, bD.a, 1.0 - bA.a);\n')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + VS_SCALE + 'vY = transformed.y;\nvXZ = position.xz' + (line ? '' : ' + normal.xz * 2.5') + ';\n');
  }
  // windows: a grid of 3.2 m floors and ~3 m bays on the walls; by day dark glass, by night some lit (per block kind)
  // uLamp: the street lamps' light on the ground (a soft map of the city from above); uBox: metres -> that map
  const FS_LAMP = 'uniform sampler2D uLamp;\nuniform vec4 uBox;\nuniform vec3 uLampC;\nvarying vec2 vXZ;\n' +
    'float lampAt(vec2 p) { return texture2D(uLamp, (p - uBox.xy) * uBox.zw).r; }\n' +
    'uniform sampler2D uCloudT;\nuniform vec3 uCloud;\n' +
    'vec3 shadeAt(vec2 p) { return mix(vec3(1.0), vec3(0.62, 0.72, 0.86), uCloud.z * smoothstep(0.2, 0.9, texture2D(uCloudT, p / 900.0 + uCloud.xy).r)); }\n' +
    'float footAt(vec2 p) { return 1.0 - 0.42 * smoothstep(0.02, 0.75, texture2D(uLamp, (p - uBox.xy) * uBox.zw).g); }\n';
  const FS_HEAD = FS_LAMP + 'uniform float uNight;\nuniform float uDark;\nuniform vec3 uWin;\nvarying vec4 vWin;\nvarying vec4 vLit;\nvarying float vY;\n' +
    'float hsh(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }\n';
  const FS_WIN = [
    'float wmask = 0.0; float wlit = 0.0;',
    'if (vWin.z > 0.5 && vY > 2.6) {',
    '  vec2 g = vec2(vWin.x / 3.1, vY / 3.2);',
    '  vec2 f = fract(g); vec2 fw = fwidth(g) * 0.8 + 1e-4;',
    '  float wx = smoothstep(0.22 - fw.x, 0.22 + fw.x, f.x) * (1.0 - smoothstep(0.78 - fw.x, 0.78 + fw.x, f.x));',
    '  float wy = smoothstep(0.32 - fw.y, 0.32 + fw.y, f.y) * (1.0 - smoothstep(0.80 - fw.y, 0.80 + fw.y, f.y));',
    '  float fz = clamp(max(fw.x, fw.y) * 2.0 - 0.6, 0.0, 1.0);',
    '  wmask = mix(wx * wy, 0.3, fz);',
    '  float bOn = step(hsh(vec3(vWin.y * 91.0, 3.0, 7.0)), vLit.x);',
    '  float on = step(hsh(vec3(floor(g.x), floor(g.y), vWin.y * 57.0)), vLit.y);',
    '  wlit = mix(on, vLit.y, fz) * bOn * uNight;',
    '}',
    'vec3 body = diffuseColor.rgb;',
    'diffuseColor.rgb *= (0.93 + 0.14 * fract(vWin.y * 7.3)) * (1.0 - wmask * mix(0.22, 0.5, uNight));',
    'if (vWin.z > 0.5) diffuseColor.rgb *= mix(0.7, 1.0, smoothstep(0.0, 9.0, vY));',   // the foot of a wall is darker
    // by day the glass shows the sky, some panes more than others
    'float pane = hsh(vec3(floor(vWin.x / 3.1), floor(vY / 3.2), vWin.y * 31.0));',
    'diffuseColor.rgb = mix(diffuseColor.rgb, pane > 0.8 ? vec3(0.62, 0.8, 0.92) : vec3(0.1, 0.2, 0.3), wmask * 0.5 * (1.0 - uDark));',
    // the roofs: a skylight here and there, dark glass by day, some lit at night
    'float sky = 0.0; float skyOn = 0.0;',
    'if (vWin.z < 0.5) {',
    '  vec2 rg = vXZ / vec2(6.5, 8.0), rc = floor(rg), rf = fract(rg), rw = fwidth(rg) + 1e-4;',
    '  float rh = hsh(vec3(rc, vWin.y * 13.0));',
    '  vec2 re = smoothstep(vec2(0.32) - rw, vec2(0.32) + rw, rf) * (1.0 - smoothstep(vec2(0.62) - rw, vec2(0.62) + rw, rf));',
    '  sky = re.x * re.y * step(rh, 0.17) * (1.0 - clamp(max(rw.x, rw.y) * 3.0 - 0.5, 0.0, 1.0));',
    '  skyOn = step(rh, 0.17 * vLit.x * 0.6);',
    '  diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.3, 0.46, 0.58), vec3(0.05, 0.08, 0.13), uDark), sky * 0.75);',
    '}',
    'diffuseColor.rgb *= shadeAt(vXZ);',
  ].join('\n');
  function fsPatch(sh) {
    sh.fragmentShader = FS_HEAD + sh.fragmentShader
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + FS_WIN)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' +
        'float tone = hsh(vec3(floor(vWin.x / 3.1), floor(vY / 3.2), 5.0));\n' +
        'vec3 wc = tone < 0.62 ? uWin : (tone < 0.86 ? vec3(1.0, 0.45, 0.13) : vec3(0.55, 0.8, 1.0));\n' +
        'totalEmissiveRadiance += wc * wmask * wlit * 1.15;\n' +
        'totalEmissiveRadiance += uWin * sky * skyOn * uNight;\n' +
        'totalEmissiveRadiance += body * (1.0 - sky * 0.75) * vLit.z * uDark * (vWin.z > 0.5 ? 0.6 : 1.0);\n' +
        'if (vWin.z > 0.5) totalEmissiveRadiance += (body * 0.7 + 0.12) * uLampC * lampAt(vXZ) * exp(-vY / 8.0) * uNight;');
  }
  function materials() {
    U = U || { uDark: { value: 0 }, uLamp: { value: lampTex }, uMark: { value: markTex }, uBox: { value: new THREE.Vector4(0, 0, 1, 1) }, uLampC: { value: new THREE.Color('#ffb25e').multiplyScalar(2) }, uEdge: { value: new THREE.Color(1, 1, 1) },
      uCloudT: { value: cloudTex() }, uCloud: { value: new THREE.Vector3(0, 0, 0) }, uBlk: { value: blkTex }, uRiseK: { value: -1 }, uRiseU: { value: 1 }, uNight: { value: 0 }, uPx: { value: 0 }, uWin: { value: new THREE.Color(PAL.win) } };
    U.uBlk.value = blkTex; U.uLamp.value = lampTex; U.uMark.value = markTex;   // one uniform set for every city (the ground keeps its program)
    const bm = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
    bm.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, U); vsPatch(sh, false); fsPatch(sh); };
    bm.customProgramCacheKey = () => 'tz-bld';
    const dm = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    dm.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, U); vsPatch(sh, true); };
    dm.customProgramCacheKey = () => 'tz-bld-depth';
    // pads: colour from row 2 of the block texture, a kerb in the block's own colour (row 3) along the edge
    const pm = new THREE.MeshLambertMaterial({ color: 0xffffff });
    pm.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = 'attribute float aBlk;\nattribute vec4 aPd;\nuniform sampler2D uBlk;\nvarying vec4 vPad;\nvarying vec4 vKerb;\nvarying vec4 vPd;\nvarying vec2 vXZ;\n' + sh.vertexShader
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPad = texelFetch(uBlk, ivec2(int(aBlk + 0.5), 2), 0);\nvKerb = texelFetch(uBlk, ivec2(int(aBlk + 0.5), 3), 0);\nvPd = aPd;\nvXZ = position.xz;\n');
      sh.fragmentShader = FS_LAMP + 'uniform float uNight;\nuniform float uDark;\nvarying vec4 vPad;\nvarying vec4 vKerb;\nvarying vec4 vPd;\n' + sh.fragmentShader
        .replace('#include <color_fragment>', '#include <color_fragment>\nvec2 ed = min(vPd.xy, vPd.zw - vPd.xy);\nfloat e1 = min(ed.x, ed.y), aa = fwidth(e1);\n' +
          'float kerb = (1.0 - smoothstep(1.8 - aa, 1.8 + aa, e1)) * vPad.a;\ndiffuseColor.rgb = mix(vPad.rgb, vKerb.rgb, kerb) * shadeAt(vXZ) * mix(footAt(vXZ), 1.0, kerb * 0.7);\n')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' +
          'totalEmissiveRadiance += vKerb.rgb * uDark * (kerb * 0.55 + vPad.a * 0.1 * exp(-e1 / 7.0)) + (diffuseColor.rgb * 0.8 + 0.05) * uLampC * lampAt(vXZ) * uNight;');
    };
    pm.customProgramCacheKey = () => 'tz-pad2';
    // the roofs' outlines: the building's own colour, darker by day, brighter than the roof at night
    const lm = new THREE.LineBasicMaterial({ color: 0xffffff, vertexColors: true });
    lm.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, U);
      vsPatch(sh, false, true);
      sh.fragmentShader = 'uniform vec3 uEdge;\nvarying vec4 vLit;\n' + sh.fragmentShader
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.96, 0.88), vLit.w * 0.6) * uEdge * (1.0 + vLit.w * 0.7);\n');
    };
    lm.customProgramCacheKey = () => 'tz-line';
    const xm = new THREE.ShaderMaterial({ uniforms: U, vertexShader: XM_VS, fragmentShader: XM_FS, transparent: true, depthWrite: false });
    return { bm, dm, pm, lm, xm };
  }
  // the bulbs: round points over the player's roofs (row 2's alpha is 1 only on the player's blocks)
  const XM_VS = 'attribute float aBlk;\nattribute float aTone;\nuniform sampler2D uBlk;\nuniform float uNight;\nuniform float uPx;\nvarying vec3 vC;\n' +
    'void main() {\n  vec4 bB = texelFetch(uBlk, ivec2(int(aBlk + 0.5), 1), 0);\n  vec4 bP = texelFetch(uBlk, ivec2(int(aBlk + 0.5), 2), 0);\n' +
    '  vC = aTone < 0.5 ? vec3(1.0, 0.13, 0.09) : aTone < 1.5 ? vec3(1.0, 0.68, 0.1) : aTone < 2.5 ? vec3(0.17, 0.8, 0.22) : aTone < 3.5 ? vec3(0.22, 0.58, 1.0) : vec3(1.0, 0.9, 0.68);\n' +
    '  vec4 mv = modelViewMatrix * vec4(position.x, position.y * bB.r + 0.4, position.z, 1.0);\n  gl_Position = projectionMatrix * mv;\n' +
    '  gl_PointSize = clamp(uPx / -mv.z, 2.5, 14.0);\n' +
    '  if (bP.a < 0.95 || bB.g > 0.5 || uNight < 0.15) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);\n}';
  const XM_FS = 'varying vec3 vC;\nvoid main() {\n  float d = length(gl_PointCoord - 0.5) * 2.0;\n  if (d > 1.0) discard;\n' +
    '  gl_FragColor = vec4(mix(vC, vec3(1.0), 0.45 * (1.0 - smoothstep(0.0, 0.5, d))), 1.0 - smoothstep(0.7, 1.0, d));\n  #include <colorspace_fragment>\n}';
  // the guardians' light: a soft shaft over each block held by a guardian, only after dark
  const BM_VS = 'varying float vH;\nvarying float vF;\nvoid main() {\n  vH = position.y;\n  vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);\n' +
    '  vec3 n = normalize(mat3(modelViewMatrix) * normal);\n  vF = abs(dot(n, normalize(-mv.xyz)));\n  gl_Position = projectionMatrix * mv;\n}';
  const BM_FS = 'uniform float uNight;\nvarying float vH;\nvarying float vF;\nvoid main() {\n  float a = (1.0 - vH) * (1.0 - vH) * vF * vF * uNight * 0.34;\n  gl_FragColor = vec4(vec3(1.0, 0.72, 0.28) * a, 1.0);\n}';
  // the network: glowing ribbons on the streets, a pulse running along them (additive, no depth write)
  const NET_VS = 'attribute vec3 aNet;\nvarying vec3 vNet;\nvarying vec3 vCol;\nattribute vec3 aCol;\n' +
    'void main() { vNet = aNet; vCol = aCol; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
  const NET_FS = 'uniform float uTime;\nuniform float uNight;\nvarying vec3 vNet;\nvarying vec3 vCol;\n' +
    'void main() {\n  float a = exp(-vNet.y * vNet.y * 5.0);\n  float core = exp(-vNet.y * vNet.y * 60.0);\n' +
    '  float pulse = 0.55 + 0.45 * sin(vNet.x * 0.16 - uTime * 2.6);\n  float k = vNet.z * (0.55 + 0.45 * uNight);\n' +
    '  gl_FragColor = vec4(vCol * (a * 0.55 * pulse + core * 0.9) * k, 1.0);\n}';
  function netMaterial() {
    return new THREE.ShaderMaterial({
      vertexShader: NET_VS, fragmentShader: NET_FS,
      uniforms: { uTime: { value: 0 }, uNight: { value: 0 } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
  }
  function buildNet() {
    const L = NET.links, quads = [];
    for (const p of L) {
      const mine = NET.mine[p.i] && NET.mine[p.j];
      lin(mine ? PAL.plinth : NET.col[p.i], tmpC);
      const col = [tmpC.r, tmpC.g, tmpC.b], k = mine ? 1 : 0.45;
      segEnds(p);
      quads.push([SE[0], SE[1], SE[2], SE[3], mine ? 7 : 5, col, k]);
      quads.push([SE[4], SE[5], SE[6], SE[7], mine ? 5 : 4, col, k * 0.9]);
    }
    const n = quads.length, pos = new Float32Array(n * 12), net = new Float32Array(n * 12), cl = new Float32Array(n * 12), idx = [];
    quads.forEach((q, z) => {
      const dx = q[2] - q[0], dy = q[3] - q[1], L2 = Math.hypot(dx, dy) || 1, nx = -dy / L2 * q[4], ny = dx / L2 * q[4];
      const P = [[q[0] + nx, q[1] + ny, 0, 1], [q[0] - nx, q[1] - ny, 0, -1], [q[2] - nx, q[3] - ny, L2, -1], [q[2] + nx, q[3] + ny, L2, 1]];
      for (let j = 0; j < 4; j++) {
        const o = (z * 4 + j) * 3;
        pos[o] = P[j][0]; pos[o + 1] = 0.45; pos[o + 2] = P[j][1];
        net[o] = P[j][2]; net[o + 1] = P[j][3]; net[o + 2] = q[6];
        cl[o] = q[5][0]; cl[o + 1] = q[5][1]; cl[o + 2] = q[5][2];
      }
      const b = z * 4;
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aNet', new THREE.BufferAttribute(net, 3));
    geo.setAttribute('aCol', new THREE.BufferAttribute(cl, 3));
    geo.setIndex(idx);
    if (netMesh) { netMesh.geometry.dispose(); netMesh.geometry = geo; netMesh.visible = n > 0; return; }
    netMesh = new THREE.Mesh(geo, netMat);
    netMesh.frustumCulled = false;
    netMesh.renderOrder = 2;
    netMesh.visible = n > 0;
    scene.add(netMesh);
  }

  // ---------------- the scene ----------------
  function makeRenderer() {
    cv = document.createElement('canvas');
    cv.className = 'gl-cv';
    cv.setAttribute('aria-hidden', 'true');
    const v = M.cv || document.getElementById('v');
    v.parentNode.insertBefore(cv, v);   // under the 2D canvas: flags, coins, the duel and the HUD stay on top
    R = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: false, stencil: false, powerPreference: 'high-performance' });
    R.outputColorSpace = THREE.SRGBColorSpace;
    R.shadowMap.enabled = true;
    R.shadowMap.autoUpdate = false;    // drawn again only when a block, the sun or the view's box changes
    R.shadowMap.type = THREE.PCFSoftShadowMap;
    R.info.autoReset = true;
    const own = cv;
    cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (own === cv) fail('lost'); });   // not the ones dropped on purpose
    scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0x5f909b, 800, 4000);
    camera = new THREE.PerspectiveCamera(34, 1, 10, 9000);
    camera.matrixAutoUpdate = false;
    hemi = new THREE.HemisphereLight(0xdbeeff, 0x2c5a6a, 1.4);
    scene.add(hemi);
    sun = new THREE.DirectionalLight(0xfff1dc, 2.2);
    sun.castShadow = true;
    sun.shadow.mapSize.set(TIERS[0].map, TIERS[0].map);
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 1.2;
    sun.shadow.camera.matrixAutoUpdate = true;
    scene.add(sun);
    scene.add(sun.target);
    const gm = new THREE.MeshLambertMaterial({ color: 0x2c5a6a });
    groundMesh = new THREE.Mesh(new THREE.PlaneGeometry(24000, 24000).rotateX(-Math.PI / 2), gm);
    gm.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = 'varying vec2 vXZ;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvXZ = position.xz;\n');
      sh.fragmentShader = FS_LAMP + 'uniform sampler2D uMark;\nuniform float uNight;\nuniform float uDark;\n' + sh.fragmentShader
        .replace('#include <color_fragment>', '#include <color_fragment>\nvec4 mk = texture2D(uMark, (vXZ - uBox.xy) * uBox.zw);\ndiffuseColor.rgb = mix(diffuseColor.rgb, mk.rgb, mk.a) * shadeAt(vXZ) * footAt(vXZ);\n')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += mk.rgb * mk.a * uDark * 0.25 + (diffuseColor.rgb + 0.04) * uLampC * lampAt(vXZ) * uNight;');
    };
    groundMesh.receiveShadow = true;
    groundMesh.frustumCulled = false;
    scene.add(groundMesh);
    netMat = netMaterial();
    sizeR();
  }
  function sizeR() {
    if (!R) return;
    const tier = TIERS[G.stats.tier] || TIERS[0];
    R.setPixelRatio(Math.min(window.devicePixelRatio || 1, tier.dpr));
    R.setSize(M.W || window.innerWidth, M.H || window.innerHeight, false);
    R.shadowMap.enabled = tier.sh > 0;
    R.shadowMap.type = tier.sh > 1 ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    if (sun) {
      sun.castShadow = tier.sh > 0;
      if (sun.shadow.mapSize.x !== tier.map) {
        sun.shadow.mapSize.set(tier.map, tier.map);
        if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
      }
    }
    DIRTY.on = true; DIRTY.sh = true; SB.r = 0;
    if (scene) scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; });
  }
  function disposeCity() {
    if (!city) return;
    for (const m of [city.bld, city.pad, city.line, city.bulb]) { scene.remove(m); m.geometry.dispose(); }
    for (const m of Object.values(city.mats)) m.dispose();
    for (const t of [lampTex, markTex]) if (t) t.dispose();
    lampTex = null; markTex = null;
    if (blkTex) blkTex.dispose();
    city = null; blkTex = null;
  }
  // ---------------- two pictures of the city from above: the lamps' light (soft, 1 texel = 2-3 m) and the ground marks (districts,
  // team rings, lane dashes: the 2D under layers of other modules drawn once into a texture, so the buildings cover them) ----------------
  let lampTex = null, markTex = null, lampCv = null, markCv = null;
  const BOX = { x: 0, y: 0, w: 1, h: 1 };
  const LAMP_PX = 512, MARK_PX = 1024;
  function canvasTex(px, color) {
    const c = document.createElement('canvas');
    c.width = c.height = px;
    const t = new THREE.CanvasTexture(c);
    t.flipY = false; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter;
    if (color) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }
  function cityBox(C) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const k of C.K) { x0 = Math.min(x0, k.x0); y0 = Math.min(y0, k.y0); x1 = Math.max(x1, k.x1); y1 = Math.max(y1, k.y1); }
    BOX.x = x0 - 60; BOX.y = y0 - 60; BOX.w = x1 - x0 + 120; BOX.h = y1 - y0 + 120;
    lampTex = canvasTex(LAMP_PX, false); markTex = canvasTex(MARK_PX, true);
    lampCv = lampTex.image; markCv = markTex.image;
  }
  // where buildings stand, blurred, in the green part of the lamps' picture: the ground darkens softly at their feet
  function footprints(g, fx, fy) {
    g.globalCompositeOperation = 'lighter';
    g.fillStyle = 'rgb(0,255,0)';
    g.filter = 'blur(' + Math.max(1, 4.5 * fx).toFixed(1) + 'px)';
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.beginPath();
    for (const b of M.C.B) {
      if (!usable(b)) continue;
      b.p.forEach((q, j) => { const x = (q[0] - BOX.x) * fx, y = (q[1] - BOX.y) * fy; if (j) g.lineTo(x, y); else g.moveTo(x, y); });
      g.closePath();
    }
    g.fill();
    g.filter = 'none';
  }
  // the lamps of props.js (it says 'props:ready' when a city's streets are traced)
  function lampMap() {
    if (!lampTex || !lampCv) return;
    const g = lampCv.getContext('2d'), it = M.props && M.props.items ? M.props.items() : null, fx = LAMP_PX / BOX.w, fy = LAMP_PX / BOX.h, r = 17;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = '#000'; g.fillRect(0, 0, LAMP_PX, LAMP_PX);
    footprints(g, fx, fy);
    if (it && it.n) {
      g.globalCompositeOperation = 'lighter';
      const gr = g.createRadialGradient(0, 0, 0, 0, 0, r);
      gr.addColorStop(0, 'rgb(200,0,0)'); gr.addColorStop(0.25, 'rgb(105,0,0)'); gr.addColorStop(0.6, 'rgb(28,0,0)'); gr.addColorStop(1, 'rgb(0,0,0)');
      g.fillStyle = gr;
      for (let i = 0; i < it.n; i++) {
        if (it.kind[i] === 0) continue;
        g.setTransform(fx, 0, 0, fy, (it.x[i] - BOX.x) * fx, (it.y[i] - BOX.y) * fy);
        g.fillRect(-r, -r, r * 2, r * 2);
      }
    }
    lampTex.needsUpdate = true;
    DIRTY.on = true; DIRTY.marks = true;
  }
  // the clouds' shadows: one soft picture that repeats over the city and drifts while the map moves
  let cloudT = null;
  function cloudTex() {
    if (cloudT) return cloudT;
    const n = 128;
    cloudT = canvasTex(n, false);
    cloudT.wrapS = cloudT.wrapT = THREE.RepeatWrapping;
    const g = cloudT.image.getContext('2d');
    g.fillStyle = '#000'; g.fillRect(0, 0, n, n);
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 34; i++) {
      const grp = i % 4, r = 9 + seedOf(i + 50) * 15, x = seedOf(grp) * n + (seedOf(i + 9) - 0.5) * 52, y = seedOf(grp + 20) * n + (seedOf(i + 30) - 0.5) * 30;
      for (const ox of [-n, 0, n]) {
        for (const oy of [-n, 0, n]) {
          const q = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
          q.addColorStop(0, 'rgba(255,255,255,0.42)'); q.addColorStop(1, 'rgba(255,255,255,0)');
          g.fillStyle = q; g.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
        }
      }
    }
    cloudT.needsUpdate = true;
    return cloudT;
  }
  const MP = { fx: 1, fy: 1 };
  function mPin(x, y, h, out) { out[0] = (x - BOX.x) * MP.fx; out[1] = (y - BOX.y) * MP.fy; return out; }
  function mP(x, y, h) { return mPin(x, y, h, [0, 0]); }
  function lanesOn(g) {
    const L = M.props && M.props.lanes ? M.props.lanes() : [];
    g.strokeStyle = 'rgba(236,244,240,0.34)'; g.lineWidth = 1; g.setLineDash([5, 6]);
    g.beginPath();
    for (const l of L) {
      if (l.hw < 5) continue;
      const a = mP(l.ax, l.ay, 0), b = mP(l.bx, l.by, 0);
      g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]);
    }
    g.stroke(); g.setLineDash([]);
  }
  function marks(now) {
    if (!markTex || !onMap() || now - DIRTY.at < 250) return;
    DIRTY.marks = false; DIRTY.at = now;
    const g = markCv.getContext('2d'), keep = { P: M.P, Pin: M.Pin, inv: M.inv, proj: M.proj };
    MP.fx = MARK_PX / BOX.w; MP.fy = MARK_PX / BOX.h;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1; g.clearRect(0, 0, MARK_PX, MARK_PX);
    lanesOn(g);
    M.P = mP; M.Pin = mPin; M.proj = { P: mP, Pin: mPin, inv: keep.inv };
    try {
      for (const fn of M.layers.under) {
        if (fn === under2d || fn.own3d) continue;   // own3d: a layer with its own 3D drawing (props.js, fx.js)
        g.save();
        try { fn(g, now); } catch (e) { M.report('gl marks', e); }
        g.restore();
      }
    } finally { M.P = keep.P; M.Pin = keep.Pin; M.inv = keep.inv; M.proj = keep.proj; }
    markTex.needsUpdate = true;
    DIRTY.on = true;
  }
  const onMap = () => M.scene === 'map' || (M.scene === 'sheet' && M.under === 'map');

  function buildCity() {
    const C = M.C;
    if (!C || !scene) return;
    if (city && city.C === C) return;
    disposeCity();
    pal();
    const t0 = performance.now();
    NK = C.K.length;
    capAlloc(NK);
    blkData = new Float32Array((NK + 1) * 4 * 4);
    blkTex = new THREE.DataTexture(blkData, NK + 1, 4, THREE.RGBAFormat, THREE.FloatType);
    blkTex.magFilter = THREE.NearestFilter; blkTex.minFilter = THREE.NearestFilter;
    blkTex.needsUpdate = true;
    cityBox(C);
    const mats = materials(), gs = buildGeometry(C);
    U.uBox.value.set(BOX.x, BOX.y, 1 / BOX.w, 1 / BOX.h);
    const bld = new THREE.Mesh(gs.geo, mats.bm);
    const line = new THREE.LineSegments(gs.lines, mats.lm), bulb = new THREE.Points(gs.pts, mats.xm);
    line.frustumCulled = false; bulb.frustumCulled = false; bulb.renderOrder = 3;
    bld.customDepthMaterial = mats.dm;
    bld.castShadow = true; bld.receiveShadow = true;
    bld.frustumCulled = false;
    const pad = new THREE.Mesh(buildPads(C), mats.pm);
    pad.receiveShadow = true;
    pad.frustumCulled = false;
    for (const m of [bld, pad, line, bulb]) scene.add(m);
    city = { C, bld, pad, line, bulb, mats, key: '' };
    lampMap();
    DIRTY.on = true; DIRTY.sh = true; DIRTY.marks = true; SB.r = 0;
    NET.sig = -1;
    netRead();
    buildNet();
    G.stats.ms = Math.round(performance.now() - t0);
  }

  // ---------------- every frame: the block texture from the styles, the light from the sun, the camera from cam ----------------
  const LIT_B = [0.3, 0.7, 1], LIT_W = [0.3, 0.45, 0.62];
  const cA = { r: 0, g: 0, b: 0 }, cP = { r: 0, g: 0, b: 0 }, cS = { r: 0, g: 0, b: 0 };
  function mixC(a, b, t, out) { out.r = a.r + (b.r - a.r) * t; out.g = a.g + (b.g - a.g) * t; out.b = a.b + (b.b - a.b) * t; return out; }
  const colCache = new Map();
  function linC(hex) {
    let v = colCache.get(hex);
    if (!v) { v = lin(hex, { r: 0, g: 0, b: 0 }); colCache.set(hex, v); }
    return v;
  }
  // block i's look in 3D (scratch BS): colour (mode 0 = each building's trencadís tile), height factor, lit windows, pavement
  // glow: how strong the kerb is (1 = the player's); lift: the light of its own the block has after dark
  const BS = { col: null, mode: 1, h: 0.3, lb: 0, lw: 0, pad: null, glow: 0, kerb: null, lift: 0 };
  function bodyCol(i, k) {
    BS.mode = 1;
    if (CAP.guard[i] && !CAP.mine[i]) return HC.boss;
    if (CAP.raw[i]) return linC(CAP.raw[i]);
    if (CAP.mine[i]) { BS.mode = 0; return linC(PAL.mine); }
    if (!k.pc) return HC.idle;
    return k.lm ? HC.boss : HC.free;
  }
  function padOf(i, k, side) {
    BS.glow = 0; BS.lb = LIT_B[0]; BS.lw = LIT_W[0]; BS.lift = k.pc ? 0.09 : 0; BS.kerb = side;
    if (CAP.mine[i]) { BS.lift = 0.26; BS.kerb = HC.plinth; BS.lb = LIT_B[2]; BS.lw = LIT_W[2]; BS.glow = 1; return mixC(side, HC.plinth, 0.42, cP); }
    if (CAP.own[i]) { BS.lift = 0.22; BS.kerb = CAP.raw[i] ? linC(CAP.raw[i]) : side; BS.lb = LIT_B[1]; BS.lw = LIT_W[1]; BS.glow = 0.9; return mixC(side, CAP.raw[i] ? linC(CAP.raw[i]) : side, 0.38, cP); }
    if (CAP.sp[i]) { BS.glow = 0.8; BS.kerb = linC(CAP.sp[i]); return mixC(side, linC(CAP.sp[i]), 0.45, cP); }
    if (!k.pc) return side;
    const boss = CAP.guard[i] || k.lm;
    BS.glow = boss ? 0.8 : 0.45; BS.kerb = boss ? HC.kerbBoss : HC.kerbFree; BS.lift = boss ? 0.5 : 0.32;
    return mixC(side, BS.kerb, boss ? 0.2 : 0.12, cP);
  }
  function blockLook(i, side) {
    const k = i < NK ? M.C.K[i] : null;
    if (!k) { BS.col = HC.idle; BS.mode = 1; BS.h = 0.42; BS.pad = side; BS.kerb = side; BS.lift = 0; BS.glow = 0; BS.lb = LIT_B[0]; BS.lw = LIT_W[0]; return BS; }
    const st = CAP.st[i];
    BS.h = st && typeof st.h === 'number' ? st.h : 0.22;
    if (!k.pc) BS.h = Math.max(BS.h, 0.42);
    BS.col = bodyCol(i, k);
    BS.pad = padOf(i, k, side);
    return BS;
  }
  function fillBlocks() {
    const d = blkData, W4 = (NK + 1) * 4, hide = M.cur && !RISE.k ? M.cur.i : -1, side = HC.side;
    let changed = false, shape = false;   // shape: a height or a hidden block (only those move a shadow)
    for (let i = 0; i <= NK; i++) {
      const b = blockLook(i, side);
      changed = put4(d, i * 4, b.col.r, b.col.g, b.col.b, b.mode) || changed;
      const o = W4 + i * 4, h0 = d[o], g0 = d[o + 1];
      if (put4(d, o, b.h, i === hide || HID.has(i) ? 1 : 0, b.lb, b.lw)) { changed = true; shape = shape || h0 !== d[o] || g0 !== d[o + 1]; }
      changed = put4(d, W4 * 2 + i * 4, b.pad.r, b.pad.g, b.pad.b, b.glow) || changed;
      changed = put4(d, W4 * 3 + i * 4, b.kerb.r, b.kerb.g, b.kerb.b, b.lift) || changed;
    }
    if (changed) { blkTex.needsUpdate = true; DIRTY.on = true; }
    if (shape) DIRTY.sh = true;
  }
  // the numbers are compared as the texture keeps them (32 bits): 0.42 never equals the stored 0.41999998
  function put4(d, o, a, b, c, e) {
    a = Math.fround(a); b = Math.fround(b); c = Math.fround(c); e = Math.fround(e);
    if (d[o] === a && d[o + 1] === b && d[o + 2] === c && d[o + 3] === e) return false;
    d[o] = a; d[o + 1] = b; d[o + 2] = c; d[o + 3] = e;
    return true;
  }
  // the light of this hour: sun (or moon) colour, sky and ground, fog, window glow; S5's theme (dayness, golden, weather) when it is there
  const SUNC = { r: 0, g: 0, b: 0 };
  const WX_K = { cloud: 0.55, fog: 0.7, rain: 0.85, storm: 1, snow: 0.6 };
  const TV = { d: 1, gl: 0, wc: 0, night: 0 };
  // the city's own colours at this hour: by night the game's board (PAL), by day light streets of stone and pale roofs
  const NIGHT_GOLD = '#f0b24e';                 // a guardian's stone under a blue moon: PAL.boss turned drab
  const DAYC = { street: '#b4c0bf', side: '#b5cf9f', idle: '#9bb1bd', free: '#fff4dc', boss: '#f6bd4b', kerbFree: '#ffffff', kerbBoss: '#e08a1e', plinth: '#54d6b2' };
  const HC = { street: null, side: null, idle: null, free: null, boss: null, kerbFree: null, kerbBoss: null, plinth: null, key: '' };
  for (const n of Object.keys(DAYC)) HC[n] = { r: 0, g: 0, b: 0 };
  function hourCols(h) {
    const dd = h.d, snow = M.look && M.look.wx && M.look.wx.kind === 'snow' ? 0.55 : 0;
    const key = dd.toFixed(3) + ':' + snow;
    if (key === HC.key) return;
    HC.key = key;
    const N = { street: PAL.street, side: PAL.side, idle: PAL.idle, free: PAL.free, boss: NIGHT_GOLD, kerbFree: PAL.free, kerbBoss: PAL.boss, plinth: PAL.plinth };
    for (const n of Object.keys(DAYC)) mixC(linC(N[n]), linC(DAYC[n]), dd, HC[n]);
    if (snow) for (const n of ['street', 'side', 'idle']) mixC(HC[n], linC('#f3f7fa'), snow * (0.4 + 0.6 * h.d), HC[n]);
  }
  // the hour: dayness, golden glow, cloud cover, window light (S5's theme when it is there, else from the sun here)
  function hour(elD) {
    const TH = M.look && M.look.th, wx = M.look && M.look.wx;
    TV.d = TH && typeof TH.d === 'number' ? TH.d : smooth((elD + 6) / 12);
    if (TH && typeof TH.g === 'number') TV.gl = TH.g;
    else TV.gl = elD > -6 ? Math.max(0, 1 - Math.abs(elD - 4) / 10) : 0;
    TV.wc = (wx && wx.kind && WX_K[wx.kind]) || 0;
    TV.night = TH && typeof TH.winA === 'number' ? TH.winA : smooth((0.62 - TV.d) / 0.5);
    return TV;
  }
  // the light's direction in three's axes: the sun by day; at night a high moon opposite it, so the city keeps its shape
  function lightDir(s) {
    const up = s.el > -4 * RAD, el = up ? Math.max(13 * RAD, s.el) : 42 * RAD, az = up ? s.az : s.az + Math.PI;
    const ang = (M.C && typeof M.C.ang === 'number' ? M.C.ang : 0) * RAD, ca = Math.cos(-ang), sa = Math.sin(-ang);
    const hE = Math.sin(az), hN = Math.cos(az);                 // east / north parts of the light's ground direction
    // data coords: east = (ca, sa), north = (sa, -ca) (prepc: y = -north, then turned by -ang)
    const ce = Math.cos(el);
    LD.x = (hE * ca + hN * sa) * ce; LD.y = Math.sin(el); LD.z = (hE * sa - hN * ca) * ce;
  }
  function haze(d, h) {
    const TH = M.look && M.look.th, far = TH ? TH.far : null;
    if (typeof far === 'number') { cS.r = srgbLin((far >> 16 & 255) / 255); cS.g = srgbLin((far >> 8 & 255) / 255); cS.b = srgbLin((far & 255) / 255); }
    else mixC(linC('#1d3150'), linC(PAL.far), d, cS);
    const k = d * (1 - h.gl) * (1 - 0.65 * h.wc);
    mixC(cS, linC('#c3deee'), k * 0.92, cS);            // a clear day ends in a pale blue sky, a sunset in peach, a dawn in rose
    return mixC(cS, linC(d > 0.6 ? '#f6b98a' : '#b987a4'), h.gl * (1 - 0.65 * h.wc) * (0.35 + 0.65 * d), cS);
  }
  function light(now) {
    const s = sunNow(Date.now()), h = hour(s.el / RAD), d = h.d;
    lightDir(s);
    hourCols(h);
    mixC(linC('#ffeed6'), linC('#ff9f58'), Math.min(1, h.gl * 1.3), SUNC);
    mixC(linC('#a9c2ff'), SUNC, d, SUNC);
    sun.color.setRGB(SUNC.r, SUNC.g, SUNC.b);
    // by day the ground gets about the same light at any height of the sun (a winter noon is bright too)
    const noon = 2.75 / Math.max(0.62, LD.y);
    sun.intensity = (0.95 * (1 - d) + d * (noon * (1 - h.gl) + 9 * h.gl)) * (1 - 0.6 * h.wc);
    sun.shadow.radius = 2 + 4 * h.wc;
    mixC(linC('#7c9cdc'), linC('#c4defa'), d, cA);
    mixC(cA, linC('#d9b4d6'), h.gl * d * 0.8, cA);           // a lilac sky against the orange sun at the golden hour
    hemi.color.setRGB(cA.r, cA.g, cA.b);
    const gr = HC.street;
    hemi.groundColor.setRGB(gr.r * 0.9, gr.g * 0.9, gr.b * 0.9);
    hemi.intensity = 1.05 + (0.3 + 0.9 * h.wc + 1.1 * h.gl) * d;
    U.uNight.value = h.night; U.uDark.value = 1 - d;
    U.uPx.value = 2.4 * PJ.F * R.getPixelRatio();
    mixC(linC('#8fa6d8'), linC('#9c9a98'), d, cA);          // the outlines: darker than the roof by day, lighter at night
    U.uEdge.value.setRGB(cA.r, cA.g, cA.b);
    netMat.uniforms.uNight.value = h.night;
    netMat.uniforms.uTime.value = now / 1000;
    U.uCloud.value.z = 0.6 * d * (1 - h.wc);
    const hz = haze(d, h);   // the far haze (look's sky colour, the war hour's ember included)
    scene.fog.color.setRGB(hz.r, hz.g, hz.b);
    R.setClearColor(scene.fog.color, 1);
    groundMesh.material.color.setRGB(gr.r, gr.g, gr.b);
    const key = d.toFixed(3) + h.gl.toFixed(2) + h.wc + h.night.toFixed(3) + hz.r.toFixed(4) + Math.round(s.el * 60) + ':' + Math.round(s.az * 60);
    if (key !== DIRTY.key) { DIRTY.key = key; DIRTY.on = true; DIRTY.sh = true; SB.r = 0; }
  }
  const LD = { x: 0.4, y: 0.8, z: 0.4 };
  function srgbLin(c) { return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
  function smooth(v) { v = Math.min(1, Math.max(0, v)); return v * v * (3 - 2 * v); }
  // the camera matrices from core's cam (the same numbers P / inv use), and the shadow box fitted to what is on screen
  const CORN = [[0, 0], [1, 0], [0, 1], [1, 1], [0.5, 0.5]];
  function placeCamera() {
    const p = pj(), m = camera.matrix.elements;
    // column-major: right, up, back, eye
    m[0] = p.rx; m[1] = 0; m[2] = p.rz; m[3] = 0;
    m[4] = p.ux; m[5] = p.uy; m[6] = p.uz; m[7] = 0;
    m[8] = p.bx; m[9] = p.by; m[10] = p.bz; m[11] = 0;
    m[12] = p.ex; m[13] = p.ey; m[14] = p.ez; m[15] = 1;
    camera.matrixWorldNeedsUpdate = true;
    camera.updateMatrixWorld(true);
    const n = Math.max(5, p.D - p.D0 * 0.88), f = p.D + p.D0 * 6 + 4000, e = camera.projectionMatrix.elements;
    e.fill(0);
    e[0] = 2 * p.F / p.W; e[5] = 2 * p.F / p.H; e[9] = 2 * p.cy - 1;
    e[10] = -(f + n) / (f - n); e[11] = -1; e[14] = -2 * f * n / (f - n);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    camera.near = n; camera.far = f;
    camera.position.set(p.ex, p.ey, p.ez);   // read by fx.js (which face of a tile the eye sees); the matrix is set above
    scene.fog.near = p.D + p.D0 * 0.02;
    scene.fog.far = p.D + p.D0 * 2.1 + 200;
    fitShadow(p);
  }
  function fitShadow(p) {
    if (!sun.castShadow) return;
    let cx = 0, cz = 0;
    const pts = [];
    for (const c of CORN) {
      const q = inv3(c[0] * p.W, c[1] * p.H);
      pts.push(q);
      cx += q[0]; cz += q[1];
    }
    cx /= CORN.length; cz /= CORN.length;
    let r = 60;
    for (const q of pts) r = Math.max(r, Math.hypot(q[0] - cx, q[1] - cz));
    r = Math.min(1400, r + 40);
    // the box is kept while the view stays inside it (the shadow pass is skipped while the map pans)
    if (SB.r && Math.hypot(cx - SB.x, cz - SB.z) + r <= SB.r && SB.r < r * 2.2) return;
    r *= 1.2;
    SB.x = cx; SB.z = cz; SB.r = r;
    DIRTY.sh = true;
    const tx = 2 * r / sun.shadow.mapSize.x;
    const dist = r + 400, sc = sun.shadow.camera;
    sun.position.set(cx + LD.x * dist, LD.y * dist, cz + LD.z * dist);
    sun.target.position.set(cx, 0, cz);
    sun.target.updateMatrixWorld();
    sc.left = -r; sc.right = r; sc.top = r; sc.bottom = -r; sc.near = 1; sc.far = dist * 2 + 300;
    sc.updateProjectionMatrix();
    sun.shadow.normalBias = 0.6 + tx * 0.8;
  }
  const SB = { x: 0, z: 0, r: 0 };

  // ---------------- the finger: the frontmost building of the picture under it, then the block it belongs to ----------------
  const QA = [0, 0], QB = [0, 0];
  function crosses(a, b, X, Y) { return (a[1] > Y) !== (b[1] > Y) && X < (b[0] - a[0]) * (Y - a[1]) / (b[1] - a[1]) + a[0]; }
  function inRing(p, n, h, X, Y) {
    let on = false;
    for (let i = 0; i < n; i++) {
      M.Pin(p[i][0], p[i][1], h, QA); M.Pin(p[(i + 1) % n][0], p[(i + 1) % n][1], h, QB);
      if (crosses(QA, QB, X, Y)) on = !on;
    }
    return on;
  }
  const W4P = [[0, 0], [0, 0], [0, 0], [0, 0]];
  function inWall(a, b, h, X, Y) {
    M.Pin(a[0], a[1], 0, W4P[0]); M.Pin(b[0], b[1], 0, W4P[1]); M.Pin(b[0], b[1], h, W4P[2]); M.Pin(a[0], a[1], h, W4P[3]);
    let on = false;
    for (let i = 0; i < 4; i++) if (crosses(W4P[i], W4P[(i + 1) % 4], X, Y)) on = !on;
    return on;
  }
  function hitBld(b, h, X, Y) {
    const p = b.p, n = ringOf(p);
    if (inRing(p, n, h, X, Y)) return true;
    for (let i = 0; i < n; i++) if (inWall(p[i], p[(i + 1) % n], h, X, Y)) return true;
    return false;
  }
  function pickAt(X, Y) {
    if (!M.C || !M.order) return undefined;
    const s = Math.sin(M.cam.r), c = Math.cos(M.cam.r);
    let best = null, bd = -Infinity;
    for (const b of M.order) {
      const d = b.m[0] * s + b.m[1] * c, st = CAP.st[b.k.i];
      if (d <= bd || !usable(b)) continue;
      M.Pin(b.m[0], b.m[1], 0, QA);
      if (Math.abs(QA[0] - X) > 260 || Math.abs(QA[1] - Y) > 320) continue;
      if (hitBld(b, b.h * (st && typeof st.h === 'number' ? st.h : 0.22), X, Y)) { best = b; bd = d; }
    }
    return best && best.k.pc ? best.k : undefined;
  }

  // ---------------- the guardians' shafts of light ----------------
  let beam = null, beamKey = '';
  function dropBeam() {
    if (!beam) return;
    if (beam.parent) beam.parent.remove(beam);
    beam.geometry.dispose(); beam.material.dispose();
    beam = null;
  }
  function beams() {
    let key = NK + ':';
    for (let i = 0; i < NK; i++) if (CAP.guard[i] && !CAP.own[i]) key += i + ',';
    if (key === beamKey && beam && beam.parent === scene) return;
    beamKey = key;
    dropBeam();
    const L = M.C.K.filter((k) => CAP.guard[k.i] && !CAP.own[k.i]);
    if (!L.length) return;
    const geo = new THREE.CylinderGeometry(1.5, 1, 1, 14, 1, true).translate(0, 0.5, 0);
    beam = new THREE.InstancedMesh(geo, new THREE.ShaderMaterial({ uniforms: { uNight: U.uNight }, vertexShader: BM_VS, fragmentShader: BM_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }), L.length);
    const m = new THREE.Matrix4();
    L.forEach((k, z) => {
      const t = k.b.map((bi) => M.C.B[bi]).filter((b) => b && b.m).sort((a, b) => b.h - a.h)[0];   // its tallest building
      const c = t ? t.m : M.mid(k);
      m.makeScale(9, 150, 9).setPosition(c[0], 1, c[1]);
      beam.setMatrixAt(z, m);
    });
    beam.frustumCulled = false; beam.renderOrder = 4;
    scene.add(beam);
    DIRTY.on = true;
  }

  // ---------------- the capture wave (core's riseBlock: wrapped, core still runs its own) ----------------
  const RISE = { k: null, t: 0 };
  const baseRise = M.riseBlock;
  if (typeof baseRise === 'function') {
    M.riseBlock = function (k, done) {
      RISE.k = k; RISE.t = performance.now();
      return baseRise(k, done);
    };
  }

  // ---------------- the frame (from core's tick: the under layer clears the 2D canvas, the map layer draws the city) ----------------
  // Visible: the map, a sheet over it, the duel's flights; hidden once the duel's board is straight down (the 2D board)
  function shows() {
    const t = M.cam.t || 0, fl = Math.sin(t) / Math.sin(0.92);
    if (M.cur && !RISE.k && fl < 0.02) return 0;
    if (M.cur && !RISE.k) return Math.min(1, fl * 1.2);
    return 1;
  }
  let lastPaint = 0, lastOp = -1, resize = false;
  function under2d(g) {
    if (!G.on) net2d(g);
    return false;
  }
  const FT = { n: 0, last: 0, sum: 0, cnt: 0 };
  function riseWave(now) {
    const u = (now - RISE.t) / RISE_MS;
    if (u >= 1.05 || !M.C.K.includes(RISE.k)) { RISE.k = null; U.uRiseK.value = -1; }
    else { U.uRiseK.value = RISE.k.i; U.uRiseU.value = Math.max(0, u); }
    G.touch(true);
  }
  // true = the camera moved since the last picture
  function camMoved() {
    const c = M.cam, ck = c.x + ',' + c.y + ',' + c.z + ',' + c.r + ',' + c.t + ',' + c.cy, moved = ck !== DIRTY.cam;
    DIRTY.cam = ck;
    return moved;
  }
  function mapLayer(g, now) {
    if (!G.on || !city) return false;
    keepCapBeforeLook();
    const op = shows();
    if (op !== lastOp) { cv.style.opacity = op >= 1 ? '' : String(op); cv.style.visibility = op <= 0 ? 'hidden' : ''; lastOp = op; }
    if (op <= 0) { FT.last = 0; SLOW.last = 0; return false; }
    if (resize) { resize = false; sizeR(); }   // here, so the emptied canvas is painted in this same frame
    g.clearRect(0, 0, M.W, M.H);   // the 3D city shows through the 2D canvas (core's 2D city and look's shadows go)
    if (city.C !== M.C) buildCity();
    if (RISE.k) riseWave(now);
    if (netRead(true)) { buildNet(); G.touch(); }
    if (DIRTY.marks) marks(now);
    lens(now);
    light(now);
    fillBlocks();
    beams();
    placeCamera();
    return picture(now);
  }
  function picture(now) {
    const moved = camMoved();
    // nothing changed in the city (a toast, a coin in flight, a flag): the picture on the canvas is still right
    if (!moved && !DIRTY.on && G.state !== 'test') { SLOW.last = 0; return DIRTY.marks; }
    paint();
    if (OPEN.dir < 0 && OPEN.k <= 0) { offNow(); return true; }
    if (moved) watch(now);
    return frameTest(now) || DIRTY.marks || OPEN.dir !== 0;
  }
  function paint() {
    const sh = DIRTY.sh, t = performance.now(), dt = Math.min(50, t - lastPaint);
    lastPaint = t;
    U.uCloud.value.x = (U.uCloud.value.x - dt * 5e-6) % 1; U.uCloud.value.y = (U.uCloud.value.y + dt * 2e-6) % 1;   // a slow wind, only while frames are drawn
    if (sh) R.shadowMap.needsUpdate = true;
    DIRTY.on = false; DIRTY.sh = false;
    R.render(scene, camera);
    G.stats.frames++;
    if (R.shadowMap.enabled && sh) G.stats.shadows++;
    G.stats.calls = R.info.render.calls; G.stats.tris = R.info.render.triangles;
  }
  // after the test: 45 moving frames in a row (a pan, a flight) over 45 ms on average = a lighter tier, then the 2D map
  const SLOW = { last: 0, n: 0, sum: 0 };
  function watch(now) {
    const d = SLOW.last ? now - SLOW.last : 0;
    SLOW.last = now;
    if (G.state !== 'on' || d <= 0 || d > 400) return;
    SLOW.n++; SLOW.sum += d;
    if (SLOW.n < 45) return;
    const ms = SLOW.sum / SLOW.n;
    SLOW.n = 0; SLOW.sum = 0;
    if (ms <= 45) return;
    if (G.stats.tier < TIERS.length - 1) { lighter(); return; }
    if (st0().pref !== 'on' && ms > 60) tooSlow();
  }
  function lighter() {
    const s = st0();
    G.stats.tier++;
    s.tier = G.stats.tier; s.tierAt = Date.now();
    M.saveSoon();
    resize = true;
  }
  function tooSlow() {
    const s = st0();
    s.slow = (s.slow || 0) + 1; s.slowAt = Date.now();
    G.slowSession = true;
    M.saveSoon();
    fail('slow');
  }
  // the first 30 frames: over 36 ms on average -> a lighter tier (no soft shadows, then no shadows and 1x pixels) and
  // again; still slow -> the 2D map for this session (the next session starts at the tier that was tried last)
  function frameTest(now) {
    if (G.state !== 'test') return false;
    const gap = now - FT.last;   // a duel, an ad or the background in between is not a slow frame
    if (FT.last && FT.n >= TEST_SKIP && gap < 400) { FT.sum += gap; FT.cnt++; }
    FT.last = now; FT.n++;
    if (FT.cnt < TEST_N) return true;
    const ms = FT.sum / Math.max(1, FT.cnt);
    G.stats.fps = Math.round(1000 / Math.max(1, ms));
    if (ms <= MAX_MS || (st0().pref === 'on' && G.stats.tier >= TIERS.length - 1)) { done3d(); return false; }
    if (G.stats.tier < TIERS.length - 1) {
      lighter();
      FT.n = 0; FT.last = 0; FT.sum = 0; FT.cnt = 0;
      return true;
    }
    tooSlow();
    return false;
  }
  function done3d() {
    G.state = 'on';
    onAt = Date.now();
    st0().tier = G.stats.tier; st0().slow = 0;
    M.saveSoon();
    tog();
    M.emit('gl', { on: true, fps: G.stats.fps, tier: G.stats.tier });
    tell();
    if (M.B && M.B.track) { try { M.B.track('gl', { fps: G.stats.fps, tier: G.stats.tier, tris: G.stats.tris, calls: G.stats.calls }); } catch (e) { /* analytics optional */ } }
  }

  // ---------------- on / off ----------------
  // a phone with up to 4 GB starts at 1.5x pixels and hard shadows
  function startTier() {
    const dm = Number(/** @type {any} */ (window.navigator || {})['deviceMemory']) || 8;
    return dm <= 4 ? 1 : 0;
  }
  // a page that died with the 3D on (memory) comes back one tier lighter, the second time on the 2D map
  function deadPage() {
    const s = st0();
    if (!s.live || s.notest || G.on || G.state === 'loading') return;
    const n = Date.now() - (s.crashAt || 0) < MARK_MS ? s.crash || 0 : 0;   // an old one does not count
    s.live = 0; s.crash = n + 1; s.crashAt = Date.now();
    s.tier = Math.min(TIERS.length - 1, (s.tier || 0) + 1); s.tierAt = Date.now();
    if (s.crash >= 2 && s.pref === 'on') s.pref = 'auto';   // picked by hand, but it closes the game: back to the 2D map
    M.saveSoon();
    if (M.B && M.B.track) { try { M.B.track('gl_dead', { n: s.crash }); } catch (e) { /* analytics optional */ } }
  }
  // a tier saved a week ago was perhaps a hot phone or a busy minute: try one better
  function savedTier() {
    const s = st0(), t0 = startTier();
    if ((s.tier || 0) > t0 && Date.now() - (s.tierAt || 0) > TIER_MS) { s.tier--; s.tierAt = Date.now(); }
    return Math.min(TIERS.length - 1, Math.max(s.tier || 0, t0));
  }
  // the 3D city loads and opens only over a still map: never during the tour's flight and first duel, any duel or a capture
  function calm() {
    const step = M.ftue ? M.ftue.step : 'done';
    return M.scene === 'map' && !M.cur && !document.hidden && (step === 'done' || step === 'map') && !(M.fx && M.fx.busy && M.fx.busy() > 0);
  }
  let waitT = 0, offT = 0, onAt = 0;
  function later(ms) {
    if (!ON || waitT || G.on || G.state === 'loading') return;
    waitT = setTimeout(() => {
      waitT = 0;
      if (G.on || !M.C || why()) return;
      if (calm()) start();
      else if (M.scene === 'map' && !M.cur) later(700);   // a capture still plays; the rest says so when it ends (scene, ftue)
    }, ms);
  }
  const rest = () => new Promise((ok) => setTimeout(ok, 30));   // a frame for the map between two heavy steps
  function start() {
    deadPage();
    G.why = why();
    if (G.why || G.on || G.state === 'loading' || !M.C) { tog(); return; }
    if (!calm()) { later(700); tog(); return; }
    if (st0().pref !== 'on') {
      askGpu();
      G.why = why();
      if (G.why) { M.save(); tog(); return; }
    }
    clearTimeout(offT);
    G.state = 'loading';
    tog();
    st0().live = 1;
    M.save();
    loadThree().then(rest).then(build).then(open3, (e) => {
      M.report('gl start', e);
      G.bad++;
      if (G.state === 'loading') fail('build');
    });
  }
  // the renderer, the city and its shaders, one step at a time while the 2D map goes on
  function build() {
    if (G.state !== 'loading') return null;
    if (!R) makeRenderer();
    return rest().then(() => {
      if (G.state !== 'loading' || !R) return null;
      buildCity();
      G.stats.tier = savedTier();
      sizeR();
      light(performance.now()); fillBlocks(); placeCamera();
      return R.compileAsync(scene, camera);
    });
  }
  function open3() {
    if (G.state !== 'loading' || !R) return;
    if (!calm()) { G.state = 'off'; st0().live = 0; tog(); later(700); return; }   // a duel began meanwhile: all is ready for later
    buildCity();                               // another city was picked meanwhile
    FT.n = 0; FT.last = 0; FT.sum = 0; FT.cnt = 0;
    fade();
    G.state = st0().notest ? 'on' : 'test';   // notest: design shots on a software renderer (never set by the game)
    G.on = true;
    onAt = Date.now();
    cv.style.display = '';
    OPEN.k = still() ? 1 : 0; OPEN.dir = still() ? 0 : 1; OPEN.last = 0; OPEN.wait = 260;
    useProj(true);
    core2d(false);
    G.touch(true); DIRTY.marks = true;
    tog();
    M.kick();
  }

  // ---------------- between the flat map and the 3D one: the last picture fades out, then the lens opens. A long lens (k = 0)
  // draws the blocks where the 2D map does, so nothing jumps; back to 2D the same way round ----------------
  const still = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const shown = () => (G.on && OPEN.dir >= 0) || G.state === 'loading';
  function fade() {
    const v = M.cv;
    if (still() || !v || !v.parentNode || document.hidden) return;
    const c = document.createElement('canvas'), w = c.width = Math.ceil(v.width / 2), h = c.height = Math.ceil(v.height / 2), g = c.getContext('2d');
    if (!g) return;
    if (G.on && cv) g.drawImage(cv, 0, 0, w, h);   // called right after paint(): the 3D picture is still there
    g.drawImage(v, 0, 0, w, h);
    c.className = 'gl-fade';
    v.parentNode.insertBefore(c, v.nextSibling);
    requestAnimationFrame(() => requestAnimationFrame(() => { c.style.opacity = '0'; }));
    setTimeout(() => { c.remove(); c.width = 0; }, 900);
  }
  function lens(now) {
    if (!OPEN.dir) return;
    const dt = OPEN.last ? Math.min(50, now - OPEN.last) : 0;
    OPEN.last = now;
    DIRTY.on = true;
    if (OPEN.wait > 0) { OPEN.wait -= dt; return; }
    OPEN.k = Math.min(1, Math.max(0, OPEN.k + OPEN.dir * dt / (OPEN.dir > 0 ? 900 : 420)));
    if (OPEN.dir > 0 && OPEN.k >= 1) OPEN.dir = 0;
  }

  function stop(state) {
    const was = G.on;
    if (was && state !== 'lost') fade();
    G.on = false;
    G.state = state === 'off' ? 'off' : 'fail';
    OPEN.dir = 0; OPEN.k = 1;
    st0().live = 0;
    if (cv) cv.style.display = 'none';
    useProj(false);
    core2d(true);
    if (was) M.emit('gl', { on: false });
    tog();
    M.kick();
  }
  function fail(why2) {
    G.why = why2;
    stop(why2);
    if (M.B && M.B.track) { try { M.B.track('gl_off', { why: why2, tier: G.stats.tier, fps: G.stats.fps }); } catch (e) { /* analytics optional */ } }
    if (why2 === 'lost') {
      if (document.hidden) G.lostAway++; else G.lost++;
      later(1500);                                // away: 'resume' starts it again
    }
    drop(why2 === 'lost');
  }
  // gives the phone its memory back: the canvas, the shadow map, the city's geometry and textures (a later start builds afresh)
  function drop(gone) {
    const c = cv, r = R;
    cv = null; R = null;
    try {
      disposeCity();
      if (r) { r.dispose(); if (!gone) r.forceContextLoss(); }
    } catch (e) { /* the context is gone already */ }
    if (c) c.remove();
    scene = null; camera = null; netMesh = null; groundMesh = null; city = null; beam = null; sun = null; hemi = null;
    lampTex = null; markTex = null; lampCv = null; markCv = null; blkTex = null; lastOp = -1; SB.r = 0; DIRTY.key = '';
    M.emit('gl:drop', {});
  }
  function setPref(pref) {
    if (!ON) return;
    const s = st0();
    s.pref = pref === 'on' || pref === 'off' ? pref : 'auto';
    if (s.pref === 'on') { s.slow = 0; s.crash = 0; s.tier = startTier(); G.slowSession = false; G.lost = 0; G.lostAway = 0; G.bad = 0; }
    M.saveSoon();
    if (s.pref === 'off') turnOff();
    else if (G.on) OPEN.dir = OPEN.k < 1 ? 1 : 0;   // it was closing: open again
    else start();
    tog();
    M.kick();
    if (s.pref === 'on' && why() === 'gl2') M.toast(T('Este móvil no puede mostrar la ciudad en 3D', 'This phone cannot show the city in 3D'), 2600);
  }
  function turnOff() {
    if (G.on && !still() && M.scene === 'map' && !M.cur) { OPEN.dir = -1; OPEN.last = 0; OPEN.wait = 0; return; }   // the lens closes first (mapLayer ends it)
    offNow();
  }
  function offNow() {
    stop('off');
    clearTimeout(offT);
    offT = setTimeout(() => { if (!G.on && G.state === 'off' && st0().pref === 'off') drop(false); }, 20000);   // a quick change of mind stays instant
  }

  // ---------------- two fingers on the 3D city: core zooms; here they also turn it, tilt it (both up or down) and hold the
  // ground under them. The next flight (a duel, home) brings the usual view back ----------------
  const TW = { p: new Map(), on: false, mode: '', a: 0, d: 1, y: 0, r: 0, t: 0, z: 1, w: [0, 0] };
  const T_MIN = 0.3, T_MAX = 1.14;
  function two() {
    const [p, q] = [...TW.p.values()];
    return { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2, a: Math.atan2(q.y - p.y, q.x - p.x), d: Math.hypot(q.x - p.x, q.y - p.y) || 1, ya: p.y - p.y0, yb: q.y - q.y0 };
  }
  function twStart() {
    for (const p of TW.p.values()) p.y0 = p.y;
    const f = two(), c = M.cam;
    TW.on = true; TW.mode = ''; TW.a = f.a; TW.d = f.d; TW.y = f.y; TW.r = c.r; TW.t = c.t; TW.z = c.z; TW.w = inv3(f.x, f.y);
  }
  const turn = (f) => { const d = f.a - TW.a; return Math.atan2(Math.sin(d), Math.cos(d)); };
  // what the fingers mean: both the same way up or down = tilt; a twist of 7 degrees or a pinch = turn and zoom
  function twMode(f) {
    if (Math.abs(turn(f)) > 0.12 || Math.abs(f.d / TW.d - 1) > 0.14) {
      TW.mode = 'turn';
      TW.a = f.a;                                // starts from here: no jump
    } else if (f.ya * f.yb > 0 && Math.min(Math.abs(f.ya), Math.abs(f.yb)) > 12) {
      TW.mode = 'tilt';
      TW.y = f.y;
    }
  }
  function twMove() {
    const f = two(), c = M.cam;
    if (!TW.mode) twMode(f);
    if (TW.mode === 'tilt') {
      c.z = TW.z;
      c.t = Math.min(T_MAX, Math.max(T_MIN, TW.t - (f.y - TW.y) * 0.004));
    } else {
      if (TW.mode === 'turn') c.r = TW.r + turn(f);
      const w = inv3(f.x, f.y);                  // the point that was between the fingers stays between them
      c.x += TW.w[0] - w[0]; c.y += TW.w[1] - w[1];
    }
    M.kick();
  }
  function wrapTouch() {
    const S = M.scenes && M.scenes.map;
    if (!S || S.gl3) return;
    S.gl3 = true;
    const { down, move, up, cancel } = S;
    S.down = function (e) {
      TW.p.set(e.pointerId, { x: e.clientX, y: e.clientY, y0: e.clientY });
      const more = down.call(S, e);
      if (TW.p.size === 2 && G.on && !OPEN.dir) twStart(); else TW.on = false;
      return more;
    };
    S.move = function (e) {
      const p = TW.p.get(e.pointerId), more = move.call(S, e);
      if (p) { p.x = e.clientX; p.y = e.clientY; }
      if (p && TW.on && G.on && TW.p.size === 2 && !M.cur) twMove();
      return more;
    };
    const lift = (fn) => function (e) {
      TW.p.delete(e.pointerId);
      if (TW.on) { TW.on = false; M.emit('map:moved', { x: M.cam.x, y: M.cam.y }); }
      return fn.call(S, e);
    };
    S.up = lift(up); S.cancel = lift(cancel);
  }
  // said once, when the city opens in 3D and its first duels are behind
  function tell() {
    const s = st0();
    if (s.told || !M.first || !M.first.wins || M.first.wins() < 3) return;
    setTimeout(() => {
      if (!G.on || !calm() || s.told) return;
      s.told = 1;
      M.saveSoon();
      M.toast(T('Gira la ciudad con dos dedos', 'Turn the city with two fingers', 'Gire a cidade com dois dedos'), 2600);
    }, 2500);
  }

  // ---------------- the 2D / 3D switch on the map (S5 may move it into the rail: class gl-tog) ----------------
  let btn = null;
  function tog() {
    if (!btn) return;
    const can = hqOn() && hasGL2();
    btn.hidden = !can;
    btn.textContent = shown() ? '2D' : '3D';
    btn.classList.toggle('gl-now', G.on || st0().pref !== 'auto');   // index.html: a new player sees the switch as soon as there is something to switch
    btn.setAttribute('aria-label', shown() ? T('Ver el mapa plano', 'Flat map') : T('Ver la ciudad en 3D', 'City in 3D'));
    btn.classList.toggle('gl-busy', G.state === 'loading');
  }
  function mountBtn() {
    const ui = document.getElementById('ui');
    if (!ui || btn) return;
    btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'gl-tog mu-p mu-onmap';
    btn.addEventListener('click', (e) => { 
      e.stopPropagation();
      if (M.sfx) M.sfx('tap');
      G.toggle();
    });
    ui.appendChild(btn);
    tog();
  }

  M.on('boot', () => {
    M.layers.under.push(under2d);      // the network on the 2D map, under its buildings
    if (!ON) { delete M.sv.gl; return; }   // what 1.5.0 saved about 3D goes
    M.layers.map.unshift(mapLayer);
    wrapTouch();
    mountBtn();
  });
  M.on('city:loaded', () => {
    capAlloc(M.C.K.length);
    HID.clear();
    if (G.on) buildCity();
    else later(500);
  });
  M.on('resize', () => { sizeR(); });
  M.on('props:ready', () => { if (city) lampMap(); });
  for (const e of ['hud', 'block:won', 'block:lost', 'world:sync', 'tick:minute', 'scene']) M.on(e, () => { DIRTY.marks = true; });
  for (const e of ['scene', 'ftue', 'duel:done', 'sheet:close']) M.on(e, () => later(700));   // the map may be still again
  const away = () => { FT.last = 0; SLOW.last = 0; if (ON) st0().live = 0; };
  M.on('hide', away);
  M.on('close', away);
  window.addEventListener('pagehide', () => { away(); M.save(); });
  M.on('resume', () => {
    if (G.on) { st0().live = 1; G.touch(true); }
    else if (M.C) later(600);
  });
  // three good minutes clear the phone's record: an old lost context or dead page is not held against it
  M.on('tick:minute', () => {
    if (G.state !== 'on' || Date.now() - onAt < 18e4) return;
    G.lost = 0; G.lostAway = 0;
    if (st0().crash) { st0().crash = 0; M.saveSoon(); }
  });
})();
