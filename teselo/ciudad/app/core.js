// Teselo 1.5.0 «Ciudad» core (S1): the M namespace, bus, save, bridge, camera, map render, scenes, sheets, toasts, HUD, FTUE.
// The exact API, the events and their payloads: products/gamekit/coord/v140/API.md. Plain script, no modules; loads first.
(function () {
  'use strict';
  const $ = (i) => document.getElementById(i);
  function findBridge() {
    // the game's window.TzCity (game-blocks/src/game/ui.js); null in a plain browser or when the parent is another origin
    try { return (window.parent !== window && window.parent.TzCity) || null; } catch (e) { return null; }
  }
  const B = findBridge();
  // 1.5.0 S17: Portuguese. The bridge decides ('es' | 'en' | 'pt', the player's choice in Ajustes); a plain browser: its own
  // language. A string with no pt falls back to the game's pt dictionary (lang/pt-city.js, keyed by the exact Spanish), then
  // to the SPANISH text on purpose (closer to a Portuguese reader than English)
  function langOf() {
    if (B) return B.lang === 'pt' || B.lang === 'es' ? B.lang : 'en';
    const l = navigator.language || 'es';
    if (/^pt/i.test(l)) return 'pt';
    return l.startsWith('es') ? 'es' : 'en';
  }
  const LANG = langOf(), PT = LANG === 'pt', EN = LANG === 'en';
  function ptDict() {
    let L = null;
    try { L = PT && window.parent !== window ? window.parent.GamekitLang : null; } catch (e) { L = null; }   // another origin: no dictionary
    return L && L.tr ? L : null;
  }
  const PTD = ptDict();
  const ptOf = (es) => (PTD ? PTD.tr(es) : es);
  // 1.5.1 S1: the page stays out of sight (the menu under it stays on screen) until the map's first whole frame: city, plate,
  // rail and coins at their places. A phone that needs longer than SIGN_MS sees the loading picture (#load: the button's own
  // picture and the city's name), which goes once the map is whole. #load is over everything from the start and takes the
  // taps: nobody presses a city they cannot see. The unfinished map is never shown
  const still = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const SIGN_MS = 700, SIGN_MIN = 400;
  function frameOf() {
    try { return window.frameElement; } catch (e) { return null; }   // another origin: nothing to hold
  }
  const frame = frameOf();
  let hold = frame && frame.animate ? frame.animate([{ opacity: 0 }, { opacity: 0 }], { duration: 3000 }) : null;   // an old WebView: the game's own fade, over #load
  let loading = true, signAt = 0;
  function fadeIn() {
    const h = hold;
    hold = null;
    if (!h) return;
    if (h.playState !== 'running' && h.playState !== 'pending') return;   // on screen already (the page was busy for 3 s)
    frame.style.opacity = '1';   // the game sets it when the page has loaded: this may be earlier
    h.cancel();
    if (!still()) frame.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: 'ease-out' });
  }
  function sign() {
    if (!loading) return;
    signAt = performance.now();
    document.body.classList.add('mu-sign');   // ✕ stands over the picture: a way out
    fadeIn();
  }
  const signT = setTimeout(sign, SIGN_MS);
  setTimeout(lift, 15000);   // whatever failed, the picture never stays for good
  function lift() {
    if (!loading) return;
    const left = signAt ? signAt + SIGN_MIN - performance.now() : 0;   // a picture that shows for one moment is a blink
    if (left > 0) { setTimeout(lift, left); return; }
    loading = false;
    clearTimeout(signT);
    const seen = signAt || !hold || hold.playState === 'finished';
    $('load').classList.add(seen ? 'mu-out' : 'mu-off');
    document.body.classList.remove('mu-sign');
    fadeIn();
  }
  // lift once the plate has its emblem (half a second at most: a town may have none) and two frames were drawn after it
  function liftSoon() {
    if (!loading) return;
    const t0 = performance.now(), im = new Image();
    let n = 0;
    im.src = M.look && M.look.emblemUrl ? M.look.emblemUrl(sv.city) || '' : '';
    const look = () => {
      if (!loading) return;
      if (im.complete || performance.now() - t0 > 500) n++;
      if (n > 2) lift(); else requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  }

  const T = (es, en, pt) => {
    if (PT) return pt === undefined || pt === null ? ptOf(es) : pt;
    return EN ? en : es;
  };

  // ---------------- crash-proof: an error anywhere in the frame goes to the game's bug log with its file and line ----------------
  function asError(v) {
    if (v instanceof Error) return v;
    return new Error(String(v && v.message ? v.message : v));
  }
  function fileOf(u) { const s = String(u || ''); return s.slice(s.lastIndexOf('/') + 1) || '?'; }
  window.addEventListener('error', (e) => report('uncaught ' + fileOf(e.filename) + ':' + (e.lineno || 0), asError(e.error || e.message)));
  window.addEventListener('unhandledrejection', (e) => report('promise', asError(e.reason)));

  // ---------------- bus ----------------
  const subs = {};
  // the module file each listener came from (a module registers while its script runs): the bug log names it
  const owner = new WeakMap();
  function scriptName() {
    const c = document.currentScript, src = c && c.src ? c.src : '';
    return src ? src.slice(src.lastIndexOf('/') + 1).replace(/\.js$/, '') : '';
  }
  function on(evt, fn) {
    if (!subs[evt]) subs[evt] = [];
    if (typeof fn !== 'function') return () => null;
    owner.set(fn, scriptName());
    subs[evt].push(fn);
    return () => { subs[evt] = subs[evt].filter((f) => f !== fn); };   // a new array: an emit in progress keeps its list
  }
  function emit(evt, data) {
    const l = subs[evt];
    if (!l) return data;
    for (const fn of l) {
      try { fn(data); } catch (e) { report(evt + (owner.get(fn) ? ' @' + owner.get(fn) : ''), e); }
    }
    return data;
  }
  const reported = {};
  function report(where, e) {
    const key = where + ':' + (e && e.message);
    reported[key] = (reported[key] || 0) + 1;
    if (reported[key] > 3) return;   // a fault inside a frame repeats 60 times a second: the first three are enough
    try { console.error('[mundo] ' + where, e); } catch (x) { /* no console */ }
    if (B && B.error) { try { B.error(where, e); } catch (x) { /* the parent's reporter is optional */ } }
  }

  // ---------------- save: one object 'tz_city2'; each module keeps its own key (sv.meta, sv.robot, sv.world ...) ----------------
  const KEY = 'tz_city2', OLD = 'tz_city1';
  function readJSON(k) {
    try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; }   // private mode / broken JSON = nothing saved
  }
  function newPid() {
    try { if (crypto.randomUUID) return crypto.randomUUID(); } catch (e) { /* old WebView */ }
    return String(Math.random()).slice(2) + Date.now().toString(36);
  }
  // the 7 cities of 1.4.0 were cut again for 1.5.0, so a saved block number means another place now: 'old:new' for every
  // block 1.4.0 could be won on (made by coord/v140/tools/remap-140.js: the same place, else the nearest one still free)
  const REMAP = {
    valencia: '0:0 1:1 3:3 4:6 5:7 12:16 13:17 20:24 21:65 22:26 23:27 32:37 35:39 36:42 37:43 42:47 47:52 48:53 54:61 56:62 57:59 58:60 63:72 65:75 72:101',
    madrid: '0:28 1:29 2:27 3:32 4:26 5:25 7:36 8:37 9:38 10:39 11:40 16:59 17:60 18:61 20:65 21:57 22:58 28:78 29:79 30:73 40:89 41:90',
    barcelona: '0:2 2:12 3:8 19:42 23:40 24:41 29:90 41:72 43:62 44:85 45:83 47:67 48:66 53:78 54:79 55:80 56:81 58:82 59:86 60:87 61:88 62:95',
    bilbao: '2:10 3:14 4:13 5:15 7:21 8:23 11:25 13:27 14:29 17:34 24:20 32:56 33:57 42:66 45:67 52:79 57:88 62:103 64:106',
    mexico: '2:15 4:17 9:23 10:27 22:38 23:39 24:40 25:41 27:44 30:25 31:46 34:49 35:50 36:51 37:52 39:7 41:42 42:57 44:58 47:43 49:70 50:64 57:26 60:69 64:77',
    buenosaires: '40:33 41:19 48:51 51:59 56:67 58:66 65:71 69:84',
    santiago: '5:7 6:11 7:8 8:9 10:4 12:21 15:16 16:17 18:20 23:26 24:27 25:28 26:29 27:34 28:32 29:52 31:36 35:47 39:48 40:50 41:53 45:58 46:62 47:59 50:74 51:68 52:75',
  };
  function remapOwn(own) {
    const out = {};
    for (const id of Object.keys(own || {})) {
      if (!REMAP[id]) { out[id] = own[id]; continue; }
      const to = {}, o = {};
      for (const p of REMAP[id].split(' ')) { const x = p.split(':'); to[x[0]] = x[1]; }
      // m: won in 1.4.0, the server has not heard of it yet (world.js asks for it, and no guardian takes it meanwhile).
      // Its clock starts now, so the update itself never turns a block grey
      for (const i of Object.keys(own[id] || {})) {
        const b = own[id][i];
        if (to[i] && b && typeof b === 'object') o[to[i]] = b.on ? { ...b, t: Date.now(), m: 1 } : b;
      }
      out[id] = o;
    }
    return out;
  }
  // 1.4.0 kept one flat object; the robot's and the duel's numbers move under their modules' keys
  function migrate(o) {
    const played = (o.n || 0) + (o.win || 0) + (o.lose || 0) > 0;
    return {
      pid: o.pid, city: o.city, own: remapOwn(o.own), seen: o.seen || Date.now(),
      ftue: { step: played ? 'done' : 'fly' },
      robot: { w: o.w, n: o.n || 0, acc: o.acc || 0, pace: o.pace || 620, demos: o.demos || [] },
      duel: { dir: o.dir || 1.3, win: o.win || 0, lose: o.lose || 0 },
      rules: { rule: o.rule || null },
      from: 1,
    };
  }
  function fill(s, def) {
    for (const k of Object.keys(def)) if (s[k] === undefined || s[k] === null) s[k] = def[k];
    return s;
  }
  // the city travels inside the game's own save (a new phone, a reinstall, Google or a move code): B.keep(copy) puts it there,
  // B.kept() is the one that came with the save. Never in it: the robot's recorded moves (they stay on this phone), the
  // maps and the waiting writes (the server has them), what this phone measured of itself (gl)
  const KEEP_WORLD = ['seenId', 'paid', 'mig', 'synced', 'askedPush', 'full'];
  function copyOf(s) {
    const c = JSON.parse(JSON.stringify(s)), w = c.world || {};
    if (c.robot) delete c.robot.demos;
    delete c.gl;
    if (c.team) { delete c.team.views; delete c.team.geo; }
    c.world = {};
    for (const k of KEEP_WORLD) if (w[k] !== undefined) c.world[k] = w[k];
    return c;
  }
  const isObj = (o) => !!o && typeof o === 'object';
  function playerId() { const p = B && B.me ? safe(() => B.me(), null) : null; return (p && p.id) || ''; }
  // which city this player opens: the phone's, unless the game's save says it is another player's (another account came to
  // this phone, «Empezar de nuevo»): then the one in the save, or a new one
  function pick(here, kept, id) {
    if (isObj(kept) && kept.pid) return isObj(here) && here.pid === kept.pid ? here : copyOf(kept);
    if (isObj(here) && here.who && id && here.who !== id) return {};
    return isObj(here) ? here : null;
  }
  function loadSave() {
    const id = playerId();
    let s = pick(readJSON(KEY), B && B.kept ? safe(() => B.kept(), null) : null, id);
    if (!s) {
      const o = readJSON(OLD);
      s = isObj(o) ? migrate(o) : {};
    }
    if (id) s.who = id;
    return fill(s, { v: 2, pid: newPid(), city: null, own: {}, seen: Date.now(), ftue: { step: 'fly' }, robot: {}, duel: {}, rules: {},
      meta: {}, world: {}, look: {}, cities: {}, dev: { coins: 300 } });
  }
  const sv = loadSave();
  // speed: the saved city's data file starts loading now, while the other module scripts are still being parsed (the
  // cities loader's own <script src="city/<id>.js"> then gets the preloaded file); a first visit has no saved city yet
  if (/^[a-z0-9_-]{1,40}$/.test(String(sv.city || ''))) {
    try {
      const l = document.createElement('link');
      l.rel = 'preload'; l.as = 'script'; l.href = 'city/' + sv.city + '.js';
      document.head.appendChild(l);
    } catch (e) { report('preload', e); }
  }
  function trySave() {
    let ok = true;
    try { localStorage.setItem(KEY, JSON.stringify(sv)); } catch (e) { ok = !e; }   // quota / private mode: not saved
    return ok;
  }
  function save() {
    if (trySave()) return true;
    emit('save:full', sv);   // quota: modules drop what they can (the robot its oldest demonstrations), then once more
    return trySave();
  }
  // the giant made of the player's street (giant.js) goes beside it, if there is room: the city comes first (ui.js City.keep)
  function keep() {
    if (!B || !B.keep) return;
    const giant = M.giant && M.giant.copies ? safe(() => M.giant.copies(), undefined) : undefined;   // undefined = the one in the save stays
    safe(() => B.keep(copyOf(sv), giant));
  }
  let saveT = 0;
  function saveSoon() { if (!saveT) saveT = setTimeout(() => { saveT = 0; save(); }, 400); }

  // ---------------- country, clock ----------------
  const TZ = { 'Europe/Madrid': 'ES', 'Atlantic/Canary': 'ES', 'Africa/Ceuta': 'ES', 'America/Mexico_City': 'MX', 'America/Monterrey': 'MX', 'America/Bogota': 'CO',
    'America/Argentina/Buenos_Aires': 'AR', 'America/Argentina/Cordoba': 'AR', 'America/Lima': 'PE', 'America/Santiago': 'CL', 'America/Caracas': 'VE',
    'America/Guayaquil': 'EC', 'America/Montevideo': 'UY', 'America/Asuncion': 'PY', 'America/La_Paz': 'BO', 'America/Havana': 'CU', 'America/Costa_Rica': 'CR' };
  function zone() { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch (e) { return ''; } }
  function guessCc() {
    const me = B && B.me ? safe(() => B.me(), null) : null;
    if (me && me.country) return String(me.country).toUpperCase().slice(0, 2);
    return TZ[zone()] || ((navigator.language || '').split('-')[1] || 'ES').toUpperCase().slice(0, 2);
  }
  function safe(fn, dflt) { try { return fn(); } catch (e) { report('bridge', e); return dflt; } }
  const today = () => new Date().toISOString().slice(0, 10);
  const night = () => new Date().getHours() === 21;   // 21:00-22:00 local: «Hora de la guerra», prizes ×2

  // ---------------- coins and the bridge (a plain browser keeps pretend coins in sv.dev so the page still runs) ----------------
  function coins() { return B && B.coins ? safe(() => B.coins(), 0) : sv.dev.coins; }
  function spend(n, why) {
    n = Math.round(n);
    if (!Number.isFinite(n) || n <= 0) return false;
    let ok;
    if (B && B.spend) ok = !!safe(() => B.spend(n, why), false);
    else { ok = sv.dev.coins >= n; if (ok) sv.dev.coins -= n; }
    if (ok) { emit('coins', { n: -n, why, total: coins() }); saveSoon(); }
    return ok;
  }
  function grant(n, why) {
    n = Math.round(n);
    if (!Number.isFinite(n) || n <= 0) return;
    if (B && B.grant) safe(() => B.grant(n, why));
    else sv.dev.coins += n;
    emit('coins', { n, why, total: coins() });
    saveSoon();
  }
  function me() {
    const m = B && B.me ? safe(() => B.me(), null) : null;
    return m && m.id ? m : { id: sv.pid, nick: T('Tú', 'You'), country: M.cc };
  }
  // signed call to gamekit-api through the game (the iframe never sees the secret). Offline / no bridge = a rejected promise
  function call(method, path, body) {
    if (B && B.call) {
      try { return Promise.resolve(B.call(method, path, body)); } catch (e) { return Promise.reject(e); }
    }
    return Promise.reject(new Error('offline'));
  }
  // the interstitial moment -> Promise<shown> | null; never an ad inside the first minutes (money.js may wrap M.after)
  function after() { return sv.ftue.step === 'done' && B && B.after ? safe(() => B.after(), null) : null; }
  function sfx(name, a, b) { if (B && B.sfx) safe(() => B.sfx(name, a, b)); }

  // ---------------- canvas + camera ----------------
  const cv = $('v');
  let g = cv.getContext('2d');   // the screen; for a moment, the map's ready picture (inPicture)
  const cam = { x: 0, y: 0, z: 1, r: 0.62, t: 0.92, cy: 0.5 };
  let dpr = 1, raf = 0, flight = null, rise = null;
  const DUR = 700;
  const mid = (k) => [(k.x0 + k.x1) / 2, (k.y0 + k.y1) / 2];
  // the whole city; while I hold few blocks, turned towards them (they sat behind the rail or under «Jugar»): all the way
  // with one, not at all from 12 on. cy: the middle of the map that no button covers
  function home() {
    const h = { x: M.ctr[0], y: M.ctr[1], z: Math.max(M.W / 900, M.H / 800), r: 0.62, t: 0.92, cy: 0.45 };
    const l = M.C && sv.city ? M.play.filter(own) : [];
    if (!l.length && M.look && M.look.anchor) M.look.anchor(h, M.play);
    if (!l.length || l.length >= 12) return h;
    const u = 1 - (l.length - 1) / 11;
    let x = 0, y = 0;
    for (const k of l) { const m = mid(k); x += m[0] / l.length; y += m[1] / l.length; }
    h.x += (x - h.x) * u; h.y += (y - h.y) * u;
    if (M.look && M.look.anchor) M.look.anchor(h, l);
    return h;
  }
  function boardCam(k) {
    const m = mid(k);
    return { x: m[0], y: m[1], z: Math.min((M.W - 32) / (k.x1 - k.x0), M.H * 0.5 / (k.y1 - k.y0)), r: 0, t: 0, cy: 0.43 };
  }
  // world (metres, h = height) -> screen px
  // a module may own the projection (gl.js sets M.proj = {P, Pin, inv} while the 3D view is on, null otherwise): every
  // screen <-> world conversion in core goes through these three, so taps, pans and the 2D layers follow it
  function P(x, y, h) {
    if (M.proj) return M.proj.P(x, y, h);
    const a = x - cam.x, b = y - cam.y, c = Math.cos(cam.r), s = Math.sin(cam.r);
    return [M.W / 2 + (a * c - b * s) * cam.z, M.H * cam.cy + ((a * s + b * c) * Math.cos(cam.t) - h * Math.sin(cam.t)) * cam.z];
  }
  // the same into out[0], out[1] (no allocation: the map's hot loop)
  function Pin(x, y, h, out) {
    if (M.proj) return M.proj.Pin(x, y, h, out);
    const a = x - cam.x, b = y - cam.y, c = Math.cos(cam.r), s = Math.sin(cam.r);
    out[0] = M.W / 2 + (a * c - b * s) * cam.z;
    out[1] = M.H * cam.cy + ((a * s + b * c) * Math.cos(cam.t) - h * Math.sin(cam.t)) * cam.z;
    return out;
  }
  // screen px -> world on the ground
  function inv(X, Y) {
    if (M.proj) return M.proj.inv(X, Y);
    const u = (X - M.W / 2) / cam.z, v = (Y - M.H * cam.cy) / cam.z / Math.cos(cam.t), c = Math.cos(cam.r), s = Math.sin(cam.r);
    return [cam.x + u * c + v * s, cam.y - u * s + v * c];
  }
  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  // fly the camera to a target (any subset of x y z r t cy); done() runs on arrival. A flight with a done() is never cut:
  // a fly() during it waits its turn (the duel's intro, the capture, the first-open tour all hang on their done()).
  // A flight without done() is replaced by the next fly()
  const waiting = [];
  function fly(target, done, ms) {
    const f = { to: target, done, d: ms || DUR };
    if (flight && flight.done) {
      waiting.push(f);
      if (waiting.length > 3) waiting.shift();
      return;
    }
    startFlight(f);
  }
  function startFlight(f) {
    pan = null; glide = null;   // a finger that was already down takes the map again when the flight ends
    f.from = { ...cam };
    f.t0 = performance.now();
    flight = f;
    kick();
  }
  // 1.5.1 S2: with a sheet over the map the map is one still picture, and it stays still while the sheet slides in or out.
  // A module that asks for a frame from outside the frame (a floor went up, the server answered) gets 0.9 s of moving map
  let slideTo = 0, liveTo = 0, heldT = 0, inTick = false;
  function resting() {
    if (flight || rise || pan || glide || ghost.t || active() !== 'map') return false;
    const now = performance.now();
    if (now < slideTo) {
      if (!heldT) heldT = setTimeout(() => { heldT = 0; kick(); }, slideTo - now + 16);
      return true;
    }
    return M.scene === 'sheet' && now >= liveTo;
  }
  let asleep = false;   // giant.js: another page covers the city: not one frame is drawn under it
  function sleep(on) { asleep = !!on; if (on) { cancelAnimationFrame(raf); raf = 0; picDrop(); } else askKick(); }
  function kick() { if (!raf && !asleep && !resting()) raf = requestAnimationFrame(tick); }
  function askKick() {
    stale = allOld = true;   // something on the map may have changed: new pictures of it
    if (!inTick) liveTo = Math.max(performance.now(), slideTo) + 900;
    kick();
  }
  // the last picture fades out over the new one: the map and a duel's board, or two cities, never swap in one frame
  const ghost = { cv: null, t: 0 };
  const GHOST_MS = 200;
  function ghostTake() {
    if (still() || document.hidden || !M.C || !cv.width) return;
    if (!ghost.cv) ghost.cv = document.createElement('canvas');
    ghost.cv.width = cv.width; ghost.cv.height = cv.height;
    ghost.cv.getContext('2d').drawImage(cv, 0, 0);
    ghost.t = -1;   // its time starts with the first frame that draws it
  }
  function ghostDraw(now) {
    if (!ghost.t) return;
    if (ghost.t < 0) ghost.t = now;
    const u = (now - ghost.t) / GHOST_MS;
    if (u >= 1) { ghost.t = 0; ghost.cv.width = 0; return; }   // its memory goes back
    g.globalAlpha = 1 - u;
    g.drawImage(ghost.cv, 0, 0, M.W, M.H);
    g.globalAlpha = 1;
    kick();
  }
  // f() now, or once no duel and no result sheet is up (a link or a push must not change the city under a running duel).
  // Only the last one asked waits, 10 minutes at most
  let whenT = 0;
  function duelUp() { return !!(M.duel && M.duel.G) || M.scene === 'duel' || (M.scene === 'sheet' && M.under === 'duel'); }
  function whenMap(f) {
    clearInterval(whenT);
    if (!duelUp()) { f(); return; }
    const t0 = Date.now();
    whenT = setInterval(() => {
      if (duelUp() && Date.now() - t0 < 6e5) return;
      clearInterval(whenT);
      if (!duelUp()) f();
    }, 400);
  }
  function size() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    const w0 = M.W, h0 = M.H;
    M.W = window.innerWidth; M.H = window.innerHeight;
    cv.width = M.W * dpr; cv.height = M.H * dpr;
    // the map stays where the player left it (the keyboard of the search made it jump back to the start); turned round = the start
    if (M.C && M.cur) Object.assign(cam, boardCam(M.cur));
    else if (M.C && (!w0 || !h0 || w0 !== M.W)) Object.assign(cam, home());
    emit('resize', { W: M.W, H: M.H });
    if (!raf && !asleep) raf = requestAnimationFrame(tick);   // the size wiped the canvas: always drawn again, under a sheet too (kick() rests there)
  }
  const shc = {};
  function shade(h, f) {
    if (typeof h !== 'string' || h.length !== 7 || h[0] !== '#') return h || '#000';   // only #rrggbb is shaded
    const k = Math.round(f * 100), of = shc[h] || (shc[h] = []);   // no text built per wall
    if (of[k]) return of[k];
    const n = Number.parseInt(h.slice(1), 16);
    const c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.max(0, Math.min(255, Math.trunc(v * f))));
    of[k] = 'rgb(' + c.join(',') + ')';
    return of[k];
  }

  // ---------------- the city ----------------
  const COL = ['#2f6f9f', '#d9a441', '#b8452f', '#4c9a83', '#e3d3ae', '#7fa7b8'];
  function centroid(q) {
    let x = 0, y = 0;
    for (const p of q.p) { x += p[0]; y += p[1]; }
    return [x / q.p.length, y / q.p.length];
  }
  // each building of a playable block takes the colour of the solution piece nearest to it: owned blocks look like trencadís
  function pieceColour(k, m) {
    const cx = (k.x1 - k.x0) / k.nx, cy = (k.y1 - k.y0) / k.ny;
    let bd = 1e9, col = COL[0];
    k.pc.forEach((pc, z) => pc.forEach(([a, e]) => {
      const d = Math.hypot(k.x0 + (a + 0.5) * cx - m[0], k.y0 + (e + 0.5) * cy - m[1]);
      if (d < bd) { bd = d; col = COL[z % COL.length]; }
    }));
    return col;
  }
  function prep(C) {
    C.K.forEach((k, i) => {
      k.i = i;
      for (const b of k.b || []) {
        const q = C.B[b];
        if (!q || !q.p) continue;   // a building the cut lost: the block keeps the others
        q.k = k; q.m = centroid(q);
        if (k.pc) q.c = pieceColour(k, q.m);
      }
    });
    const play = C.K.filter((k) => k.pc), order = C.B.filter((b) => b && b.k);
    if (!play.length) throw new Error('no playable block');
    const xs = play.map((k) => mid(k)[0]), ys = play.map((k) => mid(k)[1]);
    return { play, order, ctr: [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2] };
  }
  // data = window.CITY_DATA[id] (a fresh copy: modules may write on blocks)
  // false = the data is missing or broken: the old city (if any) stays and the picker opens
  function setCity(id, data) {
    let C = null, r = null;
    try {
      C = JSON.parse(JSON.stringify(data));
      r = prep(C);
    } catch (e) { report('city ' + id, e); cityFail(id); return false; }
    if (M.C) { emit('city:leave', { id: sv.city }); ghostTake(); }   // its last numbers, while the map is still that city's
    M.C = C; M.cur = null; rise = null; styles.length = 0;
    flight = null; waiting.length = 0; pan = null; glide = null;   // a flight on its way was to a place of the city before
    M.play = r.play; M.order = r.order; M.ctr = r.ctr;
    if (failMsg || (tourName && $('msg').textContent === tourName)) { failMsg = false; msg(''); }   // the tour's line says the city left behind
    tourName = '';
    sv.city = id;
    Object.assign(cam, home());
    dropStale(C);
    decayLocal();
    save();
    hud();
    emit('city:loaded', { id });
    plate(id);
    note('city ' + id);
    askKick();
  }

  // 1.5.1: look.js takes the emblem off the plate and puts the next one on when its picture has loaded: for 70 ms the plate
  // was a pin and shorter. One of our own cities (each has a picture) keeps the plate's shape: the picture lands in its place
  function plate(id) {
    if (!M.cities.get || !M.cities.get(id) || !M.look || !M.look.emblemUrl) return;
    $('top').style.setProperty('--mu-emblem', 'url("' + M.look.emblemUrl(id) + '")');
    $('top').classList.add('mu-emb');
  }
  // the city's screens in the bug report's log (the game's own log is in the page around this one)
  let said = '';
  function bugLog() {
    try { return window.parent !== window ? window.parent.GamekitBugLog : null; } catch (e) { return null; }   // another origin: no log to write to
  }
  function note(s) {
    if (s === said) return;
    said = s;
    const L = bugLog();
    if (L && L.note) L.note('city', s);
  }
  function noteScene() {
    if (M.scene === 'sheet') {
      const h = $('sheet').querySelector('h2, h3'), c = sheetOpt && sheetOpt.cls;
      note('sheet ' + ((h && h.textContent) || c || '?').trim().slice(0, 40) + (M.under === 'duel' ? ' (duel)' : ''));
    } else if (M.scene === 'duel') note('duel block ' + (M.cur ? M.cur.i : '?'));
    else note(M.scene);
  }

  // ---------------- my blocks on this phone: sv.own[city][k.i] = { on, t, l, s } (S2's world may mirror the server's map here) ----------------
  function mineAll() {
    if (!sv.own[sv.city]) sv.own[sv.city] = {};
    return sv.own[sv.city];
  }
  function own(k) { const o = k.pc ? mineAll()[k.i] : null; return o && o.on ? o : null; }
  // the city data was cut again (S6, 1.5.0): a saved block number that is no longer a playable block is dropped
  function dropStale(C) {
    const o = mineAll();
    for (const i of Object.keys(o)) if (!C.K[i] || !C.K[i].pc) delete o[i];
  }
  function claim(k, e) {
    const o = mineAll(), old = o[k.i] || {};
    let s = 1;
    if (e && e.me > e.rv * 1.5) s = 3;
    else if (e && e.me > e.rv * 1.2) s = 2;
    o[k.i] = { ...old, on: 1, t: Date.now(), l: (old.l || 0) + 1, s };
    saveSoon();
  }
  function unclaim(k, by, cap) {   // cap: won over the daily limit, nobody took it
    const o = mineAll()[k.i];
    if (!o || !o.on) return;
    o.on = 0; o.by = by || null;
    saveSoon();
    emit('block:lost', { k, by: by || null, cap: !!cap });
  }
  // 1.4.0's rule, kept until the server owns the map (M.opts.localDecay = false turns it off): a block left alone for
  // s × 20 h goes back to grey, unless your robot (30+ moves seen) saves it with its accuracy
  function decayLocal() {
    if (!M.opts.localDecay) return;
    const o = mineAll(), now = Date.now(), rb = robotMe();
    let lost = 0, on = Object.keys(o).filter((i) => o[i].on).length;
    for (const i of Object.keys(o)) {
      const b = o[i];
      if (!b.on || now - b.t <= (b.s || 1) * 20 * 36e5) continue;
      // grey never takes the last three, nor more than two in one absence: somebody back after three days still has a city
      if (on <= 3 || lost >= 2) { b.t = now; continue; }
      if (rb.n >= 30 && Math.random() < rb.acc * 0.8) { b.t = now; } else { b.on = 0; lost++; on--; }
    }
    if (lost) msg(lost === 1 ? T('Has perdido 1 manzana', 'You lost 1 block', 'Você perdeu 1 quarteirão') : T('Has perdido ' + lost + ' manzanas', 'You lost ' + lost + ' blocks', 'Você perdeu ' + lost + ' quarteirões'));
  }
  function robotMe() { return (M.robot && M.robot.me && safe(() => M.robot.me(), null)) || { n: 0, acc: 0 }; }

  // ---------------- block styles: M.styleHooks.push(fn(k, st)) colours / raises blocks; one reused object per block ----------------
  const styles = [];
  function blockStyle(k) {
    let st = styles[k.i];
    if (!st) { st = {}; styles[k.i] = st; }
    const o = own(k);
    st.mine = !!o;
    st.owner = o ? 'me' : null;      // 'me' | another player's nickname (S2) | null = grey, nobody's
    st.col = null;                   // null = mine: each building's trencadís colour, grey: st.base; a colour = every building
    st.base = k.pc ? '#56676a' : '#334143';
    st.h = o ? 1 + Math.min(1.2, 0.14 * ((o.l || 1) - 1)) : 0.22;   // height factor of the real heights
    st.glow = 0; st.flag = null; st.alpha = 1;
    for (const fn of M.styleHooks) {
      try { fn(k, st); } catch (e) { report('styleHook', e); }
    }
    return st;
  }

  // ---------------- map render ----------------
  function wall(b, i, s, t, col) {
    const lx = b.p[i][0] - b.p[i - 1][0], ly = b.p[i][1] - b.p[i - 1][1];
    g.fillStyle = shade(col, 0.5 + 0.22 * Math.abs(lx) / (Math.hypot(lx, ly) || 1));
    g.beginPath(); g.moveTo(s[i - 1][0], s[i - 1][1]); g.lineTo(s[i][0], s[i][1]); g.lineTo(t[i][0], t[i][1]); g.lineTo(t[i - 1][0], t[i - 1][1]); g.fill();
  }
  // each building keeps its two screen-point arrays (b.ss base, b.st roof), refilled every frame
  function pts(b, key, h) {
    let a = b[key];
    if (!a) { a = b.p.map(() => [0, 0]); b[key] = a; }
    for (let i = 0; i < a.length; i++) Pin(b.p[i][0], b.p[i][1], h, a[i]);
    return a;
  }
  // which way round the outline runs: 1 or -1. The walls that look away from the camera are behind the building itself: not painted
  function turnOf(b) {
    let a = 0;
    for (let i = 0, j = b.p.length - 1; i < b.p.length; j = i++) a += b.p[j][0] * b.p[i][1] - b.p[i][0] * b.p[j][1];
    return a > 0 ? 1 : -1;
  }
  function bld(b, f, col) {
    if (!b.sg) b.sg = turnOf(b);
    const n = b.p.length, h = b.h * f, s = pts(b, 'ss', 0), t = pts(b, 'st', h);
    if (h * Math.sin(cam.t) > 0.3) for (let i = 1; i < n; i++) { if ((s[i - 1][0] - s[i][0]) * b.sg > 0) wall(b, i, s, t, col); }
    g.fillStyle = col; g.strokeStyle = shade(col, 0.72); g.lineWidth = 0.8;
    g.beginPath();
    g.moveTo(t[0][0], t[0][1]);
    for (let i = 1; i < n; i++) g.lineTo(t[i][0], t[i][1]);
    g.fill(); g.stroke();
    if (M.bldAfter) M.bldAfter(g, b, s, t);   // look.js: lit windows on the walls (s = base points, t = roof points, screen px)
  }
  function riseF(b, f) {
    const k = rise.k, m = mid(k), rad = Math.hypot(k.x1 - k.x0, k.y1 - k.y0) / 2;
    const d = Math.hypot(b.m[0] - m[0], b.m[1] - m[1]) / rad * 0.45, u = Math.max(0, Math.min(1, (rise.u - d) / 0.5));
    return u <= 0 ? 0.02 : f * (1 + 1.6 * Math.pow(u - 1, 3) + 0.6 * Math.pow(u - 1, 2));
  }
  const scratch = [0, 0];
  function offScreen(b, pad) {
    const q = Pin(b.m[0], b.m[1], 0, scratch);
    return q[0] < -pad || q[0] > M.W + pad || q[1] < -pad || q[1] > M.H + pad * 2;
  }
  function drawBuilding(b, dim) {
    const st = styles[b.k.i];
    g.globalAlpha = dim * st.alpha;
    const f = rise && rise.k === b.k ? riseF(b, st.h) : st.h;
    bld(b, f, st.col || (st.mine && b.c) || st.base);
  }
  let sortedR = Number.NaN, sortedFor = null;
  function drawMap() {
    const c = Math.cos(cam.r), s = Math.sin(cam.r), fl = Math.sin(cam.t) / Math.sin(0.92), cur = M.cur, hide = cur && !rise;
    if (hide && fl < 0.02) return;
    if (sortedR !== cam.r || sortedFor !== M.order) {   // back to front: only when the view turns
      M.order.sort((a, b) => (a.m[0] * s + a.m[1] * c) - (b.m[0] * s + b.m[1] * c));
      sortedR = cam.r; sortedFor = M.order;
    }
    for (const k of M.C.K) blockStyle(k);
    const pad = 90 * cam.z, dim = hide ? Math.min(1, fl * 1.2) : 1;
    for (const b of M.order) {
      if ((hide && cur === b.k) || offScreen(b, pad)) continue;
      drawBuilding(b, dim);
    }
    g.globalAlpha = 1;
  }
  // the capture: the block's buildings rise from the ground outward (1.5 s); done() at the end
  function riseBlock(k, done) { rise = { k, t: performance.now(), u: 0, done }; kick(); }
  function runLayer(list, now) {
    let more = false;
    for (const fn of list) {
      try { if (fn(g, now)) more = true; } catch (e) { report('layer', e); }
    }
    return more;
  }
  function stepFlight(now) {
    const u = Math.min(1, (now - flight.t0) / flight.d), e = ease(u);
    for (const q of Object.keys(flight.to)) cam[q] = flight.from[q] + (flight.to[q] - flight.from[q]) * e;
    if (u < 1) return;
    const d = flight.done;
    flight = null;
    if (d) { try { d(); } catch (x) { report('fly done', x); } }
    if (!flight && waiting.length) startFlight(waiting.shift());
  }
  function stepRise(now) {
    rise.u = (now - rise.t) / 1500;
    if (rise.u < 1) return;
    const d = rise.done;
    rise = null;
    if (d) { try { d(); } catch (x) { report('rise done', x); } }
  }
  // gl.js draws the buildings itself (M.opts.drawBuildings false): the style hooks still run for every block each frame
  function mapPass() {
    if (M.opts.drawBuildings !== false) { drawMap(); return; }
    for (const k of M.C.K) blockStyle(k);
  }
  // ---------------- 1.6.2: the map as one ready picture ----------------
  // Painting the city means about a thousand buildings, wall by wall. While only the place or the size of the view changes, the whole
  // map just slides and scales, so it is painted once, larger than the screen, and that picture is moved under the finger. The next
  // picture is painted a few buildings per frame, ahead of where the finger goes, and takes over when it is whole. Turning, tilting, a
  // rising block or an effect: painted straight on the screen, as always. HQ: live config 'city.map' {cache: false} turns it off
  // A second, coarser picture has the whole city: where a fast finger outruns the first one, it fills the rest until the next is ready
  const PIC = { on: true, px: 7e6, far: 4e6, ms: 5, n: 150, age: 4000 };
  let pic = null, all = null, job = null, spare = null, stale = true, allOld = true;
  const near0 = (a, b) => Math.abs(a - b) < 1e-6;
  function steady(p) { return p.C === M.C && p.W === M.W && p.H === M.H && near0(p.cam.r, cam.r) && near0(p.cam.t, cam.t) && near0(p.cam.cy, cam.cy); }
  function still2d() {
    if (!PIC.on || !M.C || active() !== 'map' || M.cur || rise || M.proj || M.opts.drawBuildings === false) return false;
    if (flight && ['r', 't', 'cy'].some((q) => q in flight.to && !near0(flight.to[q], cam[q]))) return false;
    return !(M.look && M.look.moving && M.look.moving()) && !(M.fx && M.fx.busy && M.fx.busy());
  }
  // where the picture p lies on the screen now: [x, y, scale]
  const PAT = [0, 0, 1], PQ = [0, 0];
  function lies(p) {
    const s = cam.z / p.cam.z, q = Pin(p.cam.x, p.cam.y, 0, PQ);
    PAT[0] = q[0] - (M.W / 2 + p.mx) * s; PAT[1] = q[1] - (M.H * cam.cy + p.my) * s; PAT[2] = s;
    return PAT;
  }
  function covers(p) {
    const [x, y, s] = lies(p);
    return s > 0.5 && s < 1.9 && x <= 0.5 && y <= 0.5 && x + p.w * s >= M.W - 0.5 && y + p.h * s >= M.H - 0.5;
  }
  // how the view moves, in screen px per ms
  function drift() {
    const v = glide || (pan && pan.m > SLOP && performance.now() - pan.lt < 80 ? pan : null);
    if (!v) return [0, 0];
    const a = Pin(cam.x, cam.y, 0, PQ), x = a[0], y = a[1], b = Pin(cam.x + v.vx, cam.y + v.vy, 0, PQ);
    return [b[0] - x, b[1] - y];
  }
  // is a new picture wanted? the old one is out of date, too large or small, or the finger is coming to its end
  function wanted(p, now) {
    if (!p || stale || !steady(p) || now - p.at > PIC.age) return true;
    const [x, y, s] = lies(p), moving = !!(pan || glide || flight);
    if (s > 1.25 || s < 0.8 || (!moving && Math.abs(s - 1) > 0.004)) return true;
    const gx = [-x, x + p.w * s - M.W], gy = [-y, y + p.h * s - M.H];
    if (!moving) return Math.min(...gx) < p.mx * 0.3 || Math.min(...gy) < p.my * 0.3;
    const d = drift();
    return (Math.abs(d[0]) > 0.02 && gx[d[0] > 0 ? 1 : 0] < p.mx * 0.75) || (Math.abs(d[1]) > 0.02 && gy[d[1] > 0 ? 1 : 0] < p.my * 0.75);
  }
  function jobStart(now) {
    const wide = M.W > 600, mx = Math.round(M.W * (wide ? 0.2 : 0.4)), my = Math.round(M.H * (wide ? 0.15 : 0.22)), w = M.W + 2 * mx, h = M.H + 2 * my, q = Math.min(dpr, Math.sqrt(PIC.px / (w * h)));
    const c = spare || document.createElement('canvas'), W = Math.round(w * q), H = Math.round(h * q);
    spare = null;
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    const d = drift(), ahead = (v, m) => Math.max(-m * 0.5, Math.min(m * 0.5, v * 220)), X = M.W / 2, Y = M.H * cam.cy;
    const at = flight || !(d[0] || d[1]) ? [cam.x, cam.y] : inv(X + ahead(d[0], mx), Y + ahead(d[1], my));
    stale = false;
    return { cv: c, g: c.getContext('2d'), C: M.C, order: M.order, W: M.W, H: M.H, w, h, mx, my, q, i: -1, at: now, props: null, cam: { x: at[0], y: at[1], z: cam.z, r: cam.r, t: cam.t, cy: cam.cy } };
  }
  // the whole city in one picture, at the opening view's scale
  function jobAll(now) {
    const c = Math.cos(cam.r), s = Math.sin(cam.r), ct = Math.cos(cam.t), z = Math.max(M.W / 900, M.H / 800);
    let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
    for (const b of M.order) {
      const u = b.m[0] * c - b.m[1] * s, v = b.m[0] * s + b.m[1] * c;
      u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
    }
    u0 -= 90; u1 += 90; v0 -= 200; v1 += 90;   // room for the outlines, and for the roofs at the far side
    const w = Math.ceil((u1 - u0) * z), h = Math.ceil((v1 - v0) * ct * z), q = Math.min(dpr, Math.sqrt(PIC.far / (w * h))), u = (u0 + u1) / 2, v = (v0 + v1) / 2;
    const p = (all && all.cv) || document.createElement('canvas'), W = Math.round(w * q), H = Math.round(h * q);
    all = null; allOld = false;
    if (p.width !== W || p.height !== H) { p.width = W; p.height = H; }
    return { all: true, cv: p, g: p.getContext('2d'), C: M.C, order: M.order, W: M.W, H: M.H, w, h, mx: w / 2 - M.W / 2, my: h / 2 - M.H * cam.cy, q, i: -1, at: now, props: null,
      cam: { x: u * c + v * s, y: v * c - u * s, z, r: cam.r, t: cam.t, cy: cam.cy } };
  }
  // f() with the picture's own size, camera and canvas in place of the screen's; everything back afterwards, whatever happens
  function inPicture(j, f) {
    const W = M.W, H = M.H, c = { ...cam }, g0 = g, F = M.props && M.props.F, f0 = F ? { ...F } : null;
    M.W = j.w; M.H = j.h; Object.assign(cam, j.cam); cam.cy = (j.H * j.cam.cy + j.my) / j.h; g = j.g; M.still = true;
    if (F && j.props) Object.assign(F, j.props);
    try { f(); } finally {
      if (F) { j.props = { ...F }; Object.assign(F, f0); }
      M.W = W; M.H = H; Object.assign(cam, c); g = g0; M.still = false;
    }
  }
  function jobOpen(j, now) {
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    g.clearRect(0, 0, j.cv.width, j.cv.height);
    g.setTransform(j.q, 0, 0, j.q, 0, 0);
    runLayer(M.layers.under, now);
    for (const k of M.C.K) blockStyle(k);
    j.i = 0;
  }
  // a few buildings more; true = the picture is whole
  function jobStep(j, now) {
    if (j.i < 0) { inPicture(j, () => jobOpen(j, now)); return false; }
    const t0 = performance.now();
    inPicture(j, () => {
      const pad = 90 * cam.z;
      for (let n = 0; j.i < j.order.length && n < PIC.n; j.i++) {
        const b = j.order[j.i];
        if (offScreen(b, pad)) continue;
        drawBuilding(b, 1);
        if ((++n & 7) === 0 && performance.now() - t0 > PIC.ms) { j.i++; break; }
      }
      g.globalAlpha = 1;
      if (j.i >= j.order.length) runLayer(M.layers.map.filter((f) => f.still), now);
    });
    return j.i >= j.order.length;
  }
  function jobOff() {
    if (job && job.all) all = { cv: job.cv, C: null };   // only its canvas is kept
    else if (job) spare = job.cv;
    job = null;
  }
  // painted straight for a while (or the app was away): the old pictures are of another moment, they are never shown again
  function picDrop() {
    jobOff();
    if (pic) pic.C = null;
    if (all) all.C = null;
    stale = allOld = true;
  }
  const calm = () => !pan && !glide && !flight;
  function jobNeeded(now) { return wanted(pic, now) || (calm() && (allOld || !all || !steady(all))); }
  // more to prepare: the next picture, or at rest the one of the whole city
  function jobNext(now) {
    if (pic && !stale && steady(pic) && (!all || !steady(all))) return jobAll(now);   // once, also under a moving finger
    if (wanted(pic, now)) return jobStart(now);
    return jobNeeded(now) ? jobAll(now) : null;
  }
  function blit(p) {
    const [x, y, s] = lies(p), r = (v) => (Math.abs(s - 1) < 1e-4 ? Math.round(v * dpr) / dpr : v);
    g.drawImage(p.cv, r(x), r(y), p.w * s, p.h * s);
  }
  // one more step of the picture on its way; true = there is one for this view
  function picStep(now) {
    if (job && (!steady(job) || job.order !== M.order)) jobOff();
    if (sortedR !== cam.r || sortedFor !== M.order) return false;   // drawMap puts the buildings in order first
    if (!job) job = jobNext(now);
    if (job && jobStep(job, now)) {
      if (job.all) all = job;
      else { spare = pic ? pic.cv : null; pic = job; }
      job = null;
    }
    return !!pic && steady(pic);
  }
  // the whole city, only outside the sharp picture
  function blitAround() {
    const [x, y, s] = lies(pic);
    g.save();
    g.beginPath(); g.rect(0, 0, M.W, M.H); g.rect(x + 1, y + 1, pic.w * s - 2, pic.h * s - 2); g.clip('evenodd');
    blit(all);
    g.restore();
  }
  // the map from the picture: true = it is on the screen; false = paint it straight (no picture reaches this view yet)
  function picDraw(now) {
    if (!picStep(now)) return false;
    if (!covers(pic)) {
      if (!all || !steady(all)) return false;
      blitAround();
    }
    if (stale) for (const k of M.C.K) blockStyle(k);   // names and heights that changed while a picture is on its way
    blit(pic);
    if (M.props && M.props.live) { try { M.props.live(g, now, dpr); } catch (e) { report('cars', e); } }
    return true;
  }
  function background() {
    try { return M.bg || '#1c2627'; } catch (e) { report('bg', e); return '#1c2627'; }   // look.js may make M.bg a getter (the sky)
  }
  // the scene that draws: a sheet keeps the scene under it on screen
  const active = () => (M.scene === 'sheet' ? M.under : M.scene);
  function sceneCall(sc, name, a, b) {
    if (!sc || !sc[name]) return false;
    try { return !!sc[name](a, b); } catch (e) { report(active() + ' ' + name, e); sceneErr(); return false; }
  }
  // a scene that keeps throwing (6 times since it opened) is left for the map; the map itself only reports
  let scErr = 0;
  function sceneErr() {
    const name = active();
    if (name === 'map' || ++scErr < 6) return;
    scErr = 0;
    report('scene ' + name + ' -> map', new Error('scene failed'));
    emit('scene:fail', { name });
    M.cur = null;
    if (sheetOpt) closeSheet();
    go('map');
    toast(T('El duelo se ha cerrado por un error. Elige otra manzana.', 'The duel closed because of an error. Pick another block.', 'O duelo fechou por um erro. Escolha outro quarteirão.'), 2400);
  }
  // the camera's own movements -> something was moving
  function stepAll(now) {
    const more = !!pan || !!flight || !!rise || !!glide;
    if (glide) stepGlide(now);
    if (flight) stepFlight(now);
    if (rise) stepRise(now);
    return more;
  }
  // the map from its ready picture -> it is on the screen
  function mapPicture(now) {
    if (!still2d()) { picDrop(); return false; }
    try { return picDraw(now); } catch (e) { PIC.on = false; job = pic = all = spare = null; report('map picture', e); return false; }
  }
  // the map painted straight (under = what lies below the buildings, look.js: shadows, ground marks) and its layers -> one more frame
  function mapLayers(now, ready) {
    if (!M.C) return false;
    if (ready) return runLayer(M.layers.map.filter((f) => !f.still), now);
    const under = runLayer(M.layers.under, now);
    try { mapPass(); } catch (e) { report('map', e); }
    return runLayer(M.layers.map, now) || under;
  }
  function tick(now) {
    raf = 0;
    inTick = true;
    const moved = stepAll(now), sc = M.scenes[active()], more = sceneCall(sc, 'step', now) || moved;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = background(); g.fillRect(0, 0, M.W, M.H);
    const lay = mapLayers(now, mapPicture(now)), drew = sceneCall(sc, 'draw', g, now);
    const over = runLayer(M.layers.over, now), ui = runLayer(M.layers.ui, now);
    ghostDraw(now);
    if (more || lay || drew || over || ui || job || (still2d() && jobNeeded(now))) kick();
    inTick = false;
  }

  // ---------------- scenes and input ----------------
  // the button at the top: out of the city from the map, back to the map from anywhere else
  function exitName(vis) {
    const x = $('x'), map = vis === 'map';
    x.textContent = map ? '✕' : '←';
    x.setAttribute('aria-label', map ? T('Salir de la ciudad', 'Leave the city', 'Sair da cidade') : T('Volver al mapa', 'Back to the map', 'Voltar ao mapa'));
  }
  function go(name) {
    const from = M.scene, was = active();
    if (from === name) return;
    scErr = 0;
    if (name === 'sheet') M.under = from === 'sheet' ? M.under : from;
    M.scene = name;
    letGo();
    const vis = name === 'sheet' ? M.under : name;
    if (vis !== was) ghostTake();
    if (vis !== was && vis === 'duel') { toastQ.length = 0; toastDrop(); }   // the map's words would lie across the duel's clock and rules
    document.body.classList.toggle('mu-s-map', vis === 'map');
    document.body.classList.toggle('mu-s-duel', vis === 'duel');
    exitName(vis);
    noteScene();
    emit('scene', { from, to: name });
    if (vis === 'map') hud();
    kick();
  }
  let pan = null;
  const touches = {};
  function nearestBlock(x, y, list) {
    let best = null, bd = 1e9;
    for (const k of list) {
      if (x < k.x0 - 8 || x > k.x1 + 8 || y < k.y0 - 8 || y > k.y1 + 8) continue;
      const m = mid(k), d = Math.hypot(m[0] - x, m[1] - y);
      if (d < bd) { bd = d; best = k; }
    }
    return best;
  }
  function tapAt(X, Y) {
    const [x, y] = M.inv(X, Y + 4), k = (M.gl && M.gl.pick && M.gl.pick(X, Y)) || nearestBlock(x, y, M.play);
    if (k) tapBlock(k);
    else emit('map:tap', { x, y, X, Y });
  }
  // a tap on a playable block: modules may take it (e.handled = true); nobody did = a duel against M.opp(k)
  function tapBlock(k) {
    const e = emit('block:tap', { k, handled: false });
    if (!e.handled) duel(k);
  }
  function duel(k) {
    if (!M.duel || !M.duel.start) return;
    sfx('pick');
    M.duel.start(k, M.opp(k));
  }
  // ---- the fingers on the map: the point of the city under them stays under them, with one finger or two. Each time a finger
  // comes or goes the hold starts again from where the fingers are now, so nothing jumps
  const SLOP = 8;
  function fingers() {
    const p = Object.values(touches), a = p[0], b = p[1];
    if (!a) return null;
    return b ? { n: 2, X: (a.x + b.x) / 2, Y: (a.y + b.y) / 2, d: Math.max(24, Math.hypot(a.x - b.x, a.y - b.y)) } : { n: 1, X: a.x, Y: a.y, d: 0 };
  }
  function grab(moved) {
    const f = fingers();
    if (!f) { pan = null; return; }
    pan = { n: f.n, X: f.X, Y: f.Y, d: f.d, z: cam.z, w: M.inv(f.X, f.Y), m: moved, vx: 0, vy: 0, lx: cam.x, ly: cam.y, lt: performance.now() };
  }
  // the city's point w goes to the screen's X, Y
  function putAt(w, X, Y) {
    const a = M.inv(X, Y);
    cam.x += w[0] - a[0]; cam.y += w[1] - a[1];
    clampCam();
  }
  function letGo() {
    for (const id of Object.keys(touches)) delete touches[id];
    pan = null; glide = null;
  }
  // a flight nobody waits for gives way to the finger; one with an end to reach (a duel's way in, a capture) goes on
  function flying() {
    if (flight && !flight.done && !waiting.length) flight = null;
    return !!(flight || rise);
  }
  const mapScene = {
    down(e) {
      if (e.isPrimary) letGo();   // the first finger of a new touch: one whose end was never told (a sheet took it) is forgotten
      touches[e.pointerId] = { x: e.clientX, y: e.clientY };
      glide = null;
      if (flying()) { pan = null; return; }
      grab(Object.keys(touches).length > 1 ? 99 : 0);
      kick();
    },
    move(e) {
      const o = touches[e.pointerId];
      if (!o) return;
      o.x = e.clientX; o.y = e.clientY;
      if (flight || rise) return;
      if (!pan) { grab(99); return; }   // the flight ended under the finger
      const f = fingers();
      if (f.n === 1 && pan.m <= SLOP) {
        pan.m = Math.max(pan.m, Math.hypot(f.X - pan.X, f.Y - pan.Y));
        if (pan.m > SLOP) grab(99);     // from here, without the first 8 px as a jump
        return;
      }
      if (f.n === 2) cam.z = zIn(pan.z * f.d / pan.d);
      putAt(pan.w, f.X, f.Y);
      track(pan);
      kick();
    },
    up(e) {
      if (!touches[e.pointerId]) return;
      delete touches[e.pointerId];
      const p = pan;
      if (!p) return;
      if (Object.keys(touches).length) { grab(99); return; }   // one finger of the pinch is still down: it goes on dragging
      pan = null;
      if (p.m <= SLOP) { tapAt(p.X, p.Y); return; }
      const v = Math.hypot(p.vx, p.vy) * cam.z;   // px per ms
      if (p.n === 1 && performance.now() - p.lt < 60 && v > 0.12) {
        const q = Math.min(1, 3.2 / v);
        glide = { vx: p.vx * q, vy: p.vy * q, t: performance.now() };
      } else emit('map:moved', { x: cam.x, y: cam.y });
      kick();
    },
    cancel(e) {
      delete touches[e.pointerId];
      if (Object.keys(touches).length && !flight && !rise) grab(99); else pan = null;
      kick();
    },
    wheel(e) {
      if (flying()) return;
      const w = M.inv(e.clientX, e.clientY);
      cam.z = zIn(cam.z * (e.deltaY > 0 ? 0.9 : 1.1));
      putAt(w, e.clientX, e.clientY);
      kick();
    },
    back() { return false; },
  };
  // the map keeps sliding after a flick and slows down (world metres per ms, smoothed over the last moves)
  let glide = null;
  function track(p) {
    const t = performance.now(), dt = t - p.lt;
    if (dt < 4) return;   // several moves in one frame: measured together with the next one
    p.vx = p.vx * 0.5 + (cam.x - p.lx) / dt * 0.5;
    p.vy = p.vy * 0.5 + (cam.y - p.ly) / dt * 0.5;
    p.lx = cam.x; p.ly = cam.y; p.lt = t;
  }
  function stepGlide(now) {
    if (flight || M.scene !== 'map') { glide = null; return; }
    const dt = Math.max(0, Math.min(40, now - glide.t)), k = Math.exp(-dt / 320);
    glide.t = now;
    cam.x += glide.vx * dt; cam.y += glide.vy * dt;
    glide.vx *= k; glide.vy *= k;
    const x = cam.x, y = cam.y;
    clampCam();
    if (cam.x !== x) glide.vx = 0;   // the edge of the city stops it that way only
    if (cam.y !== y) glide.vy = 0;
    if (Math.hypot(glide.vx, glide.vy) * cam.z < 0.02) { glide = null; emit('map:moved', { x: cam.x, y: cam.y }); }
  }
  // how far out and in: from (nearly) the whole city to one block as wide as the screen
  function zIn(z) {
    const h = Math.max(M.W / 900, M.H / 800);
    return Math.max(h * 0.6, Math.min(h * 3.6, z));
  }
  // the middle of the screen stays on the playable city: no drag or flick ends on empty ground
  let edge = null;
  function clampCam() {
    if (!M.play.length) return;
    if (!edge || edge.of !== M.play) {
      edge = { of: M.play, x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9 };
      for (const k of M.play) {
        edge.x0 = Math.min(edge.x0, k.x0); edge.y0 = Math.min(edge.y0, k.y0);
        edge.x1 = Math.max(edge.x1, k.x1); edge.y1 = Math.max(edge.y1, k.y1);
      }
    }
    cam.x = Math.max(edge.x0, Math.min(edge.x1, cam.x));
    cam.y = Math.max(edge.y0, Math.min(edge.y1, cam.y));
  }
  function route(kind, e) {
    if (M.scene === 'sheet') {
      if (kind === 'up' || kind === 'cancel') letGo();   // the sheet came up under the finger
      return;
    }
    const sc = M.scenes[M.scene];
    if (sc && sc[kind]) { try { sc[kind](e); } catch (x) { report(M.scene + ' input ' + kind, x); sceneErr(); } }
  }
  cv.addEventListener('pointerdown', (e) => {
    if (!M.C) return;
    try { cv.setPointerCapture(e.pointerId); } catch (x) { /* a pointer that already went away */ }
    route('down', e);
  });
  cv.addEventListener('pointermove', (e) => route('move', e));
  cv.addEventListener('pointerup', (e) => route('up', e));
  cv.addEventListener('pointercancel', (e) => route('cancel', e));
  cv.addEventListener('wheel', (e) => { e.preventDefault(); route('wheel', e); }, { passive: false });

  // ---------------- DOM helpers: sheet, toast, msg, HUD ----------------
  let sheetOpt = null;
  const sheetQ = [];
  const BTN = { w: 'mu-w', g: 'mu-g' };
  function btnClass(c) { return BTN[c] || c || ''; }
  // html: trusted markup built by the modules (no player text without M.esc); buttons: [[label, cls, fn, keepOpen]]
  // (cls '' blue, 'w' cream, 'g' red, or a class of yours); opt: { back: fn | false, queue: bool, cls: 'extra class' }
  function sheet(html, buttons, opt) {
    opt = opt || {};
    if (sheetOpt && opt.queue) { sheetQ.push([html, buttons, opt]); return null; }
    const s = $('sheet'), d = s.firstElementChild;
    // eslint-disable-next-line no-unsanitized/property -- module-built markup; player text goes through M.esc
    d.innerHTML = html;
    d.className = 'mu-sheet-in' + (opt.cls ? ' ' + opt.cls : '');
    (buttons || []).filter(Boolean).forEach((b) => {
      const el = document.createElement('button');
      // eslint-disable-next-line no-unsanitized/property -- module-built label (may hold an icon / a number span)
      el.innerHTML = b[0];
      el.className = btnClass(b[1]);
      el.addEventListener('click', (ev) => {
        ev.stopPropagation();
        sfx('tap');
        if (!b[3]) closeSheet();
        if (b[2]) b[2]();
      });
      d.appendChild(el);
    });
    sheetOpt = opt;
    s.classList.add('mu-open');
    d.scrollTop = 0;
    slideTo = performance.now() + 320;   // mundo.css: the paper rises in 0.3 s
    if (M.scene === 'sheet') noteScene();
    go('sheet');
    toastClear(d);
    emit('sheet:open', { opt });
    return d;
  }
  function closeSheet() {
    if (!sheetOpt) return;
    const s = $('sheet');
    s.classList.remove('mu-open');
    sheetOpt = null;
    slideTo = performance.now() + 220;
    if ($('toast').classList.contains('mu-t-foot')) toastDrop();   // it stood on the paper that goes
    if (M.scene === 'sheet') go(M.under || 'map');
    emit('sheet:close', {});
    if (sheetQ.length) { clearTimeout(pumpT); pumpT = setTimeout(pump, 160); }
  }
  // the next sheet in the queue; never over a duel: it waits for the map
  let pumpT = 0;
  function pump() {
    if (!sheetQ.length || sheetOpt) return;
    if (duelUp()) { pumpT = setTimeout(pump, 1000); return; }
    const n = sheetQ.shift();
    sheet(n[0], n[1], n[2]);
  }
  // on the map a toast waits for the one before it (each keeps at least 1.5 s; three wait at most, the same words once);
  // in a duel the newest replaces the old one at once
  let toastT = 0, toastAt = 0, toastMs = 0, dropTo = 0;
  const toastQ = [];
  function toast(text, ms) {
    const t = $('toast'), left = toastAt + 1500 - performance.now();
    if (performance.now() < dropTo) {   // the one before is still fading in another place
      toastQ.push([text, ms]);
      return;
    }
    if (M.scene === 'duel') toastQ.length = 0;
    else if (t.classList.contains('mu-open') && (left > 0 || toastQ.length)) {
      if (t.textContent === text || toastQ.some((q) => q[0] === text)) return;
      toastQ.push([text, ms]);
      if (toastQ.length > 3) toastQ.shift();
      clearTimeout(toastT);
      toastT = setTimeout(toastNext, Math.max(0, left));
      return;
    }
    toastShow(text, ms);
  }
  // over a tall sheet the place under the plate is the sheet's own title: there the toast stands at the paper's foot, over
  // its fixed button if it has one. -> px from the bottom, 0 = the usual place is free (the paper's layout: no slide in it)
  function toastFoot(t) {
    if (M.scene !== 'sheet') return 0;
    t.classList.remove('mu-t-foot');
    t.classList.add('mu-t-map');
    const d = $('sheet').firstElementChild;
    if (t.offsetTop + t.offsetHeight + 4 <= d.offsetTop) return 0;
    const b = d.querySelector('.lk-cta');
    return 18 + (b ? b.offsetHeight + 12 : 0);
  }
  // away now, with its fade; the ones that wait come after it
  function toastDrop() {
    const t = $('toast');
    if (!t.classList.contains('mu-open')) return;
    t.classList.remove('mu-open');
    dropTo = performance.now() + 200;
    clearTimeout(toastT);
    toastT = setTimeout(toastNext, 200);
  }
  // a tall sheet comes up under a notice of the map: the notice leaves its title; one that nobody could read yet comes back at the foot
  function toastClear(paper) {
    const t = $('toast');
    if (!t.classList.contains('mu-open') || !t.classList.contains('mu-t-map')) return;
    const over = t.offsetTop + t.offsetHeight + 4 > paper.offsetTop;
    if (!over) return;
    if (performance.now() - toastAt < 1000) toastQ.unshift([t.textContent, toastMs]);
    toastDrop();
  }
  function toastShow(text, ms) {
    const t = $('toast');
    t.textContent = text;
    // its place is chosen when it shows and kept until it goes: it jumped with every sheet and duel
    const foot = toastFoot(t);
    t.classList.toggle('mu-t-map', !foot && M.scene !== 'duel');
    t.classList.toggle('mu-t-foot', !!foot);
    if (foot) t.style.setProperty('--mu-foot', foot + 'px');
    t.classList.add('mu-open');
    toastAt = performance.now(); toastMs = ms;
    clearTimeout(toastT);
    toastT = setTimeout(toastNext, toastQ.length ? 1500 : ms || 2400);
  }
  function toastNext() {
    const q = toastQ.shift();
    if (q) toastShow(q[0], q[1]);
    else $('toast').classList.remove('mu-open');
  }
  function msg(text) { $('msg').textContent = text || ''; }
  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ESC[c]); }   // eslint-disable-line no-restricted-syntax -- the iframe cannot reach hub.esc
  function hud() {
    if (!sv.city || !M.play.length) return;
    const n = M.play.filter((k) => blockStyle(k).mine).length;   // the style hooks know the server's map too (world.js)
    // eslint-disable-next-line no-unsanitized/property -- numbers and a city name from our own list
    $('top').innerHTML = '<b>' + n + '<small> / ' + M.play.length + '</small></b><span>' + esc(M.cities.name(sv.city)) + '</span>';
    $('go').textContent = T('Jugar', 'Play');
    emit('hud', {});
  }

  // ---------------- cities (default loader; S6's cities.js replaces M.cities) ----------------
  const LIST = { valencia: ['València', 'ES'], madrid: ['Madrid', 'ES'], barcelona: ['Barcelona', 'ES'], bilbao: ['Bilbao', 'ES'],
    mexico: [T('Ciudad de México', 'Mexico City'), 'MX'], buenosaires: ['Buenos Aires', 'AR'], santiago: ['Santiago', 'CL'] };
  const DEF = { ES: 'madrid', MX: 'mexico', AR: 'buenosaires', CL: 'santiago' };
  const defaultCities = {
    name: (id) => (LIST[id] ? LIST[id][0] : id),
    has: (id) => !!LIST[id],
    def: (cc) => DEF[cc] || 'barcelona',
    load(id, then) {
      const done = () => { setCity(id, window.CITY_DATA[id]); if (then) then(); };
      if (window.CITY_DATA && window.CITY_DATA[id]) { done(); return; }
      const s = document.createElement('script');
      s.src = 'city/' + id + '.js';
      s.onload = done;
      s.onerror = () => cityFail(id);
      document.head.appendChild(s);
    },
    picker() {
      sheet('<h2>' + T('Elige ciudad', 'Pick a city') + '</h2>', Object.keys(LIST).map((id) => [esc(LIST[id][0]), id === sv.city ? '' : 'w', () => M.cities.load(id)]));
    },
  };

  // a city that did not load (no file, offline first open, broken data): say so and open the picker
  let failMsg = false, tourName = '';
  function cityFail(id) {
    lift();
    note('city failed ' + id);
    emit('city:fail', { id });
    if (!M.C) { msg(T('Esta ciudad no se ha podido abrir. Elige otra.', 'This city did not open. Pick another one.')); failMsg = true; }
    toast(T('No se ha podido abrir la ciudad', 'Could not open the city'), 2600);
    if (sheetOpt) return;
    try { M.cities.picker(); } catch (e) { report('picker', e); defaultCities.picker(); }
  }

  // ---------------- opponents: S2 / S4 wrap M.opp (const base = M.opp; M.opp = (k) => ... || base(k)) ----------------
  // a grey block with a landmark (S6: k.lm, its name in k.names[0]) is a boss duel (duel.js: faster, an extra rule); never in the FTUE
  function opp(k) {
    const ftue = sv.ftue.step === 'duel';
    return { kind: 'grey', nick: T('Robot gris', 'Grey robot', 'Robô cinza'), color: '#8d887a', w: [0.5, 0.5, 0.1, 0.9, 0.1, 0.1], pace: null, lvl: 1, boss: !ftue && !!(k && k.lm), ftue };
  }
  function freeBlocks() { return M.play.filter((k) => !own(k) && !blockStyle(k).owner); }
  // the nearest one nobody holds, else the nearest that is not mine; null = the whole city is mine
  function nearestFree(x, y) {
    const f = freeBlocks(), l = f.length ? f : M.play.filter((k) => !own(k) && !blockStyle(k).mine);
    let best = null, bd = 1e18;
    for (const k of l) { const m = mid(k), d = Math.hypot(m[0] - x, m[1] - y); if (d < bd) { bd = d; best = k; } }
    return best;
  }

  // ---------------- what a finished duel changes (S4's duel.js emits 'duel:end') ----------------
  function sendResult(e) {
    // 1.4.0's unsigned result (town totals and the nightly breeding of rules); S2 may set M.opts.sendResult = false
    const api = B && B.api;
    if (!M.opts.sendResult || !api) return;
    const R = M.rules && M.rules.R ? M.rules.R : {};
    const body = { pid: sv.pid, cc: M.cc, day: R.day || today(), slot: R.slot == null ? -1 : R.slot, city: sv.city, block: e.k.i, won: e.won ? 1 : 0, secs: e.secs, me: e.me, rv: e.rv, x2: night() ? 1 : 0 };
    try {
      fetch(api + '/v1/city/result', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(body), keepalive: true }).catch(() => {});
    } catch (x) { /* offline-first: nothing waits on this */ }
  }
  on('duel:end', (e) => {
    lateOwner(e);
    if (e.won) { claim(e.k, e); emit('block:won', { k: e.k }); }
    if (e.won && !M.meta) grant(night() ? 40 : 20, 'duel');   // S3's meta.js pays instead once it defines M.meta
    sendResult(e);
    ftueDuelEnd(e);
    hud();
  });

  // ---------------- FTUE: fly into the city -> a duel on the nearest grey block (S4 draws the hand) -> build a floor -> map ----------------
  const ftue = {
    get step() { return sv.ftue.step; },
    done(name) {
      if (name !== sv.ftue.step && name !== 'all') return;
      const next = { fly: 'duel', duel: 'build', build: 'map', map: 'done' }[name] || 'done';
      sv.ftue.step = name === 'all' ? 'done' : next;
      save();
      emit('ftue', { step: sv.ftue.step });
      if (sv.ftue.step === 'map') ftueMap();
    },
  };
  // the server's map came while the tour's duel ran and somebody holds this block: the win is told as a win against them,
  // or the server would refuse it («Alguien llegó antes» on the very first block)
  function lateOwner(e) {
    if (sv.ftue.step !== 'duel' || !e.won || (e.opp && e.opp.o)) return;
    const o = M.opp(e.k);
    if (o && o.o) e.opp = o;
  }
  const high = () => { const h = home(); Object.assign(cam, { ...h, z: h.z * 0.35, t: 0.2, r: 0.1 }); return h; };
  // first.js asks which city is theirs (over the default one, seen from high up), then the tour starts there
  function ftueStart() {
    high();
    kick();
    if (!(M.first && M.first.where && safe(() => M.first.where(ftueFly), false))) ftueFly();
  }
  function tourWords(k) {
    const o = M.opp(k);
    if (o.guard) return T('Gana al guardián y la manzana es tuya.', 'Beat the guardian and the block is yours.', 'Vença o guardião e o quarteirão é seu.');
    if (o.kind === 'robot') return T('Gana al robot de ' + o.nick + ' y la manzana es tuya.', 'Beat ' + o.nick + '\'s robot and the block is yours.', 'Vença o robô de ' + o.nick + ' e o quarteirão é seu.');
    return T('Gana el duelo y la manzana es tuya.', 'Win the duel and the block is yours.', 'Vença o duelo e o quarteirão é seu.');
  }
  function ftueFly() {
    const h = high();
    tourName = M.cities.name(sv.city);
    msg(tourName);
    fly(h, () => {
      const k = (M.first && safe(() => M.first.first(), null)) || nearestFree(M.ctr[0], M.ctr[1]);
      if (!k) { ftue.done('all'); return; }
      ftue.done('fly');
      toast(tourWords(k), 2600);
      setTimeout(() => duel(k), 900);
    }, 2200);
  }
  let ftueBuildK = null;
  function ftueDuelEnd(e) {
    if (sv.ftue.step !== 'duel' || !e.won) return;
    ftueBuildK = e.k;
    ftue.done('duel');
  }
  // the build step waits for the end of the capture (duel.js emits 'duel:done' once the camera is back over the city);
  // S3 calls M.ftue.done('build') once a floor is up or its sheet closed
  on('duel:done', (e) => {
    // the first one lost or left: first.js's line over «Jugar» offers the same block again
    if (sv.ftue.step !== 'build' || !ftueBuildK) return;
    const k = ftueBuildK;
    ftueBuildK = null;
    setTimeout(() => {
      if (M.meta && M.meta.openBuild) M.meta.openBuild(k, { ftue: true });
      else ftue.done('build');
    }, 400);
  });
  function ftueMap() {
    msg('');
    ftue.done('map');   // first.js shows the next step over «Jugar»
  }

  // ---------------- back, away, minutes, the badge on Inicio ----------------
  // Android back: a sheet first, then the scene (the duel leaves to the map), then close the city
  function goBack() {
    if (sheetOpt) {
      const b = sheetOpt.back;
      if (b === false) return true;
      closeSheet();
      if (typeof b === 'function') b();
      return true;
    }
    const sc = M.scenes[M.scene];
    if (sc && sc.back && sc.back()) return true;
    if (M.scene !== 'map' && M.scene !== 'sheet') { go('map'); return true; }
    if (M.first && safe(() => M.first.bye(leave), false)) return true;   // the first week, once a day: what will be waiting
    leave();
    return false;
  }
  function leave() {
    sv.seen = Date.now();
    note('closed');
    emit('close', {});
    save();
    keep();
    if (B && B.close) safe(() => B.close());
  }
  window.goBack = goBack;
  // { rent: bool, rentAt: ms (rent ready by then, 0 = none), report: n waiting } -> the game paints the dot on «Ciudad»
  function badge(patch) {
    const cur = readJSON('tz_city_badge') || {};
    const b = { rent: false, rentAt: 0, report: 0, ...cur, ...patch };
    try { localStorage.setItem('tz_city_badge', JSON.stringify(b)); } catch (e) { /* quota: the dot is optional */ }
    if (B && B.badge) safe(() => B.badge());
    return b;
  }
  let hiddenAt = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { picDrop(); hiddenAt = Date.now(); sv.seen = hiddenAt; emit('hide', {}); save(); keep(); return; }
    const away = hiddenAt ? Date.now() - hiddenAt : 0;
    hiddenAt = 0;
    emit('resume', { awayMs: away, boot: false });
    kick();
  });
  // every minute while visible; 'war' when 21:00-22:00 starts or ends, 'day' at local midnight (both also on a resume)
  let wasWar = night(), wasDay = today();
  function clockEvents() {
    const w = night(), d = today();
    if (w !== wasWar) {
      wasWar = w;
      emit('war', { on: w });
      if (w && M.C) toast(T('Hasta las 22:00 cada duelo da el doble de monedas', 'Until 22:00 every duel gives double coins', 'Até as 22:00 cada duelo dá o dobro de moedas'), 3200);
      hud();
    }
    if (d !== wasDay) { wasDay = d; emit('day', { day: d }); }
  }
  setInterval(() => {
    if (document.hidden) return;
    emit('tick:minute', { now: Date.now() });
    clockEvents();
    sv.seen = Date.now();
    saveSoon();
  }, 60000);
  on('resume', (e) => { if (!e.boot) clockEvents(); });
  window.addEventListener('resize', size);
  window.addEventListener('pagehide', () => { sv.seen = Date.now(); save(); });

  // ---------------- the namespace ----------------
  const M = window.M = {
    T, EN, PT, lang: LANG, B, sv, save, saveSoon, on, emit, report, esc, today, night, cc: 'ES',
    coins, spend, grant, me, call, after, sfx,
    C: null, play: [], order: [], ctr: [0, 0], cur: null, W: 0, H: 0, bg: '#1c2627', COL,
    cam, P, Pin, inv, fly, whenMap, home, boardCam, mid, sleep, kick: askKick, kickLive: kick, styleOf: (k) => styles[k.i], still: false, shade, ease, g, cv,
    layers: { under: [], map: [], over: [], ui: [] },
    styleHooks: [], blockStyle, own, claim, unclaim, mine: mineAll, freeBlocks, nearestFree, riseBlock,
    scene: 'map', under: 'map', scenes: { map: mapScene, sheet: {} }, go, tapBlock, duelAt: duel, opp,
    sheet, closeSheet, sheetOpen: () => !!sheetOpt, toast, msg, hud, badge, note,
    ftue, goBack, leave, setCity,
    cities: defaultCities,
    opts: { localDecay: true, sendResult: true, drawBuildings: true },
    proj: null,
    loaded: [],   // the module files that ran, in order (each pushes its name)
    $,
  };
  M.cc = guessCc();

  // ---------------- boot: after every module script ran (they are plain scripts after this one) ----------------
  const MODS = ['rules', 'duel', 'robot', 'team', 'world', 'meta', 'look', 'first', 'cities', 'towns', 'money', 'calendar', 'share', 'sounds', 'music', 'gl', 'fx', 'props'];
  let booted = false;
  function cityId() {
    try { return sv.city && M.cities.has(sv.city) ? sv.city : M.cities.def(M.cc); } catch (e) { report('cities', e); M.cities = defaultCities; }
    return sv.city && defaultCities.has(sv.city) ? sv.city : defaultCities.def(M.cc);
  }
  function bootCity() {
    const id = cityId();
    on('city:loaded', () => { if (!booted) setTimeout(afterCity, 0); });   // the first city came from the picker after a failure
    try { M.cities.load(id, afterCity); } catch (e) { report('cities load', e); cityFail(id); }
    setTimeout(() => { if (!M.C && !sheetOpt) cityFail(id); }, 12000);   // a load that never ends (a stalled file)
  }
  function afterCity() {
    if (booted || !M.C) return;
    booted = true;
    liftSoon();
    const first = sv.ftue.step === 'fly';
    const away = sv.seen ? Date.now() - sv.seen : 0;
    emit('resume', { awayMs: away, boot: true });
    sv.seen = Date.now();
    const link = B && B.takeLink ? safe(() => B.takeLink(), null) : null;
    if (link) emit('link', link);   // opened from a push: {kind: 'city_lost' | 'city_night', ...the push data}
    if (first) ftueStart();
    else if (sv.ftue.step === 'build') ftue.done('build');
    else if (sv.ftue.step === 'map') ftueMap();
  }
  function boot() {
    exitName('map');
    $('x').addEventListener('click', () => goBack());
    // a tap on the dim part around a sheet = back (a sheet with back: false stays)
    $('sheet').addEventListener('click', (e) => { if (e.target === $('sheet') && sheetOpt) goBack(); });
    $('top').addEventListener('click', () => M.cities.picker());
    $('go').addEventListener('click', () => {
      if (rise || flight || !M.C) return;
      // the first duels, and while the whole city is in view: the block that suits (first.js); else the one looked at
      const hm = home(), near = Math.hypot(cam.x - hm.x, cam.y - hm.y) < 40, F = M.first;
      const k = (F && (near || F.wins() < 5) && safe(() => F.pick(), null)) || nearestFree(cam.x, cam.y);
      if (k) duel(k);
      else M.cities.picker();   // the whole city is mine: another one
    });
    try { if (B && B.cfg) PIC.on = B.cfg('city.map', { cache: true }).cache !== false; } catch (e) { report('city.map', e); }
    size();
    for (const m of MODS) if (!M.loaded.includes(m) && !M[m]) report('module ' + m + ' did not load', new Error(m));
    emit('boot', {});
    if (sv.city) $('load').lastElementChild.textContent = M.cities.name(sv.city);
    bootCity();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else setTimeout(boot, 0);
})();
