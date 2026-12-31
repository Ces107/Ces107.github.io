// Teselo 1.5.0 «Ciudad» core (S1): the M namespace, bus, save, bridge, camera, map render, scenes, sheets, toasts, HUD, FTUE.
// The exact API, the events and their payloads: products/gamekit/coord/v140/API.md. Plain script, no modules; loads first.
(function () {
  'use strict';
  const $ = (i) => document.getElementById(i);
  function findBridge() {
    // the game's window.TzCity (game-blocks/src/game/ui.js); null in a plain browser or when the parent is another origin
    try { const W = window.parent; return (W !== window && ((W.TzAwake && W.TzAwake.bridge(window)) || W.TzCity)) || null; }   // TzAwake: this page is asleep under Inicio (game/street-awake.js)
    catch (e) { return null; }
  }
  const B = findBridge();
  // 1.5.0 S17: Portuguese. The bridge decides ('es' | 'en' | 'pt', the player's choice in Ajustes); a plain browser: its own
  // language. A string with no pt falls back to the game's pt dictionary (lang/pt-city.js, keyed by the exact Spanish), then
  // to the SPANISH text on purpose (closer to a Portuguese reader than English)
  // 1.9.0: HQ 'city.map' { ground: the real streets, parks and water, kept: the picture of the last visit }, both on as shipped
  function mapCfg(k) {
    try { return !B || !B.cfg || B.cfg('city.map.' + k, true) !== false; } catch (e) { return true; }   // no config: as shipped
  }
  const groundOn = () => mapCfg('ground') && !oldMap(tierNow());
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
  function fadeIn(atOnce) {   // atOnce: the picture lies over it
    const h = hold;
    hold = null;
    if (!h) return;
    if (h.playState !== 'running' && h.playState !== 'pending') return;   // on screen already (the page was busy for 3 s)
    frame.style.opacity = '1';   // the game sets it when the page has loaded: this may be earlier
    h.cancel();
    if (atOnce) { frame.style.transition = 'none'; return; }
    if (!still()) frame.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: 'ease-out' });
  }
  // 1.8.C: the whole city as it was last seen lies over this page from the tap on (game/city-picture.js), and a finger already moves it.
  // Once the city's data are here this page draws that same picture, at the same camera, and the finger goes on in it (keptStart)
  const KP = B && window.parent.TzCityPic ? window.parent.TzCityPic : null;
  const kept = () => !!KP && KP.live();
  function keptOut() {
    document.body.classList.add('mu-keptout');
    document.body.classList.remove('mu-kept');
    setTimeout(() => document.body.classList.remove('mu-keptout'), 260);
  }
  let keptT = 0, keptKey = '';
  const nowKey = () => sv.city + ' ' + KP.part(sv.city) + (inLight() ? ' light ' : ' ') + ' ' + M.play.filter(own).length;
  // the whole city for the next opening, once a visit, a while after it is whole and still; again after a won block or at another part of the day
  function keepSoon(ms) { if (KP && !keptT) keptT = setTimeout(() => { keptT = 0; if (M.C && keptKey !== nowKey() && !safe(keepPic, true)) keepSoon(1500); }, ms || 2500); }
  // the city is left before the whole of it has a picture: the one round the opening view, better than none
  const nearHome = (p) => { const h = home(), z = p.cam.z / h.z; return z > 0.9 && z < 1.15 && Math.hypot(p.cam.x - h.x, p.cam.y - h.y) * p.cam.z < Math.min(p.mx, p.my) * 0.7; };
  // -> true: kept, or never to be asked again; false: not now
  function keepPic(leaving) {
    if (!KP || !mapCfg('kept') || sv.ftue.step !== 'done') return true;
    if (!M.C || loading || active() !== 'map' || M.cur || moves() || !!pan || unsettled() || !near0(cam.r, 0.62) || !near0(cam.t, 0.92)) return false;
    const light = inLight(), p = light ? wholeCity() : known(all) && !all.kept ? all : known(pic) && !pic.quick && steady(pic) && (PIC.one || (leaving && nearHome(pic))) ? pic : null, part = !!p && p === pic && !PIC.one, px = M.body === 'light' ? 1.2e6 : 2.4e6;
    if (!p) return false;
    const c = light ? M.light.whole(p, px) : p.cv, h = (M.entry && M.entry.rest && safe(() => M.entry.rest(), null)) || home(), f = M.look && M.look.th && M.look.th.far;
    if (!c || !c.width) return false;
    clampCam();
    const r = part ? Math.min(p.mx, p.my / Math.sin(1.5708 - cam.t)) / p.cam.z * 0.7 : 0;   // a picture of a part: the camera stays where it covers the screen
    KP.keep(c, { part, c: sv.city, pid: sv.pid, w: p.w, h: p.h, ox: p.W / 2 + p.mx, oy: p.H * p.cam.cy + p.my, x: p.cam.x, y: p.cam.y, z: p.cam.z, px, home: { x: h.x, y: h.y, z: h.z, cy: h.cy }, edge: part ? [p.cam.x - r, p.cam.y - r, p.cam.x + r, p.cam.y + r] : [edge.x0, edge.y0, edge.x1, edge.y1],
      bg: Array.isArray(f) ? '#' + f.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('') : '' });
    keptKey = nowKey();
    return true;
  }
  // 1.9.0 L5 I2: what the player saw last, for the card «Ciudad» of Inicio (game/home-street.js card()): cut round the player's own
  // block (B.homeBlock), large and in the middle. Not on the page, or too small in it: the picture Inicio paints itself stays
  function cardPic() {
    if (!M.C || loading || active() !== 'map' || M.cur || flight || rise || !(M.W > 0)) return;
    const mine = B && B.homeBlock ? B.homeBlock() : null, k0 = mine && mine.c === sv.city && M.C.K ? M.C.K[mine.b] : null;
    if (!k0) return;
    const at = [[k0.x0, k0.y0], [k0.x1, k0.y0], [k0.x1, k0.y1], [k0.x0, k0.y1]].flatMap((p) => [P(p[0], p[1], 0), P(p[0], p[1], 24)]), xs = at.map((p) => p[0]), ys = at.map((p) => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), w = Math.max((x1 - x0) * 1.16, (y1 - y0) * 1.06 * 1.65), h = w / 1.65, X = (x0 + x1 - w) / 2, Y = (y0 + y1 - h) / 2;
    if (w < 110 || X < 0 || Y < 0 || X + w > M.W || Y + h > M.H) return;
    const c = document.createElement('canvas'), x = c.getContext('2d'), low = inLight() ? safe(() => M.light.still(), null) : null;
    c.width = 352; c.height = 213;
    x.imageSmoothingQuality = 'high';
    for (const s of [low, cv]) if (s && s.width) { const k = s.width / M.W, q = s.height / M.H; x.drawImage(s, X * k, Y * q, w * k, h * q, 0, 0, c.width, c.height); }
    // L8 I2: one for each part of the day of this city (game/home-street.js cards()): Inicio never shows it at another hour
    const old = readJSON('tz_city_card'), part = KP ? KP.part(sv.city) : 'd', all3 = { v: 2, [part]: { by: 'c', key: mine.key, t: Date.now(), pic: c.toDataURL('image/webp', 0.78) } };
    for (const n of ['d', 'g', 'n']) if (n !== part && old && old.v === 2 && old[n] && old[n].key === mine.key) all3[n] = old[n];
    try { localStorage.setItem('tz_city_card', JSON.stringify(all3)); } catch (e) { return; }   // no room: the one from before stays
  }
  function sign() {
    if (!loading) return;
    if (kept()) { setTimeout(sign, 400); return; }   // the player has the city already: no waiting page over it
    signAt = performance.now();
    document.body.classList.add('mu-sign');   // ✕ stands over the picture: a way out
    fadeIn();
  }
  // nothing over Inicio yet, neither the block that grows nor the last picture: the tap is answered at once
  const signT = setTimeout(sign, kept() || (B && B.entry && safe(() => B.entry(), null)) ? SIGN_MS : 0);
  setTimeout(lift, 15000);   // whatever failed, the picture never stays for good
  function lift() {
    if (!loading) return;
    const left = signAt ? signAt + SIGN_MIN - performance.now() : 0;   // a picture that shows for one moment is a blink
    if (left > 0) { setTimeout(lift, left); return; }
    loading = false;
    clearTimeout(signT);
    const seen = signAt || !hold || hold.playState === 'finished', under = kept();
    $('load').classList.add(seen && !under ? 'mu-out' : 'mu-off');
    document.body.classList.remove('mu-sign');
    fadeIn(under);
    if (B && B.shown) safe(() => B.shown());   // 1.9.0: Inicio's block, over this page until now, leaves
    for (const f of unseen.splice(0)) f();
  }
  const unseen = [];
  const whenSeen = (f) => { if (loading) unseen.push(f); else f(); };   // f() once the city is on screen
  // lift once the plate has its emblem (half a second at most: a town may have none) and two frames were drawn after it
  let upSoon = false;   // the frames before the waiting page goes are whole ones
  function liftSoon() {
    if (!loading) return;
    const t0 = performance.now(), im = new Image();
    let n = 0;
    im.src = M.look && M.look.emblemUrl ? M.look.emblemUrl(sv.city) || '' : '';
    const look = () => {
      if (!loading) return;
      // the emblem and the map's first picture; after half a second the streets are enough (the houses come up on them), and nothing waits for more than 1.2 s
      const ms = performance.now() - t0, some = pic || !PIC.on || (ms > 500 && job && job.i >= 0);
      if ((some && (im.complete || ms > 500)) || ms > 1200) { n++; upSoon = true; }
      if (n > 2) lift(); else requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  }

  // 1.13.0: the languages read over English (the game's gamekit/src/meta/lang.js)
  const OL = (() => { try { return EN && window.parent !== window && window.parent.GamekitLang && window.parent.GamekitLang.own() ? window.parent.GamekitLang : null; } catch (e) { return null; } })();
  const eng = (en, es) => (OL ? OL.tr(en, es) : en);
  const T = (es, en, pt) => {
    if (PT) return pt === undefined || pt === null ? ptOf(es) : pt;
    return EN ? eng(en, es) : es;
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
    for (const x of told(evt, data)) void x;
    return data;
  }
  // the same, one listener a turn
  function* told(evt, data) {
    for (const fn of subs[evt] || []) {
      try { fn(data); } catch (e) { report(evt + (owner.get(fn) ? ' @' + owner.get(fn) : ''), e); }
      yield;
    }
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
    if (s.gl && (typeof s.gl !== 'object' || ['pref', 'live', 'gpu'].some((n) => n in s.gl))) delete s.gl;   // what 1.5.0 saved about its 3D map; light/engine.js: { slow, lost, out, roll, own }
    return fill(s, { v: 2, pid: newPid(), city: null, own: {}, seen: Date.now(), ftue: { step: 'fly' }, robot: {}, duel: {}, rules: {},
      meta: {}, world: {}, look: {}, cities: {}, dev: { coins: 300 } });
  }
  const sv = loadSave();
  // speed: the saved city's data file starts loading now, while the other module scripts are still being parsed (the
  // cities loader's own <script src="city/<id>.js"> then gets the preloaded file); a first visit has no saved city yet
  if (/^[a-z0-9_-]{1,40}$/.test(String(sv.city || '')) && !/^g\d+$/.test(sv.city)) {   // a searched town has no file here
    try {
      for (const f of ['.js', '.g.js']) {   // its houses, its real ground
        const l = document.createElement('link');
        l.rel = 'preload'; l.as = 'script'; l.href = 'city/' + sv.city + f;
        if (f === '.js' || groundOn()) document.head.appendChild(l);
      }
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
  // 1.9.0: what n coins cost in the store's own money, as markup; '' while HQ chests.eurTag is not on
  function eurHtml(n) { const t = B && B.eurText ? String(safe(() => B.eurText(n), '') || '') : ''; return t ? '<small class="me-eur">' + t.replace(/[<>&]/g, '') + '</small>' : ''; }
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
  // a module may own the projection (light/engine.js for a moment: the marks on the ground, from above; M.proj = {P, Pin, inv}): every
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
      if (waiting.length > 3) { const old = waiting.shift(); if (old.done) setTimeout(() => safe(old.done), 0); }   // 1.9.0 L6: not flown, but whoever waits for it is told
      return;
    }
    startFlight(f);
  }
  function startFlight(f) {
    pan = null; glide = null;   // a finger that was already down takes the map again when the flight ends
    f.from = { ...cam };
    f.t0 = 0;   // its first frame starts its clock: a frame comes with the time it was asked for, on a busy phone well before now, and a flight cannot begin before its start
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
  function sleep(on) { asleep = !!on; if (on) { cancelAnimationFrame(raf); raf = 0; picOld(); } else askKick(); }
  function kick() { if (!raf && !asleep && !resting()) raf = requestAnimationFrame(tick); }
  function askKick() {
    stale = allOld = true;   // something on the map may have changed: new pictures of it
    if (!inTick) liveTo = Math.max(performance.now(), slideTo) + 900;
    kick();
  }
  // the last picture fades out over the new one: the map and a duel's board, or two cities, never swap in one frame
  const ghost = { cv: null, t: 0 };
  const GHOST_MS = 200, LIGHT_IN = 250;   // LIGHT_IN: the city in real light comes in: one fade, nothing else changes
  let ghostMs = GHOST_MS;
  function ghostTake() {
    if (still() || document.hidden || !M.C || !cv.width) return;
    if (!ghost.cv) ghost.cv = document.createElement('canvas');
    ghost.cv.width = cv.width; ghost.cv.height = cv.height;
    const x = ghost.cv.getContext('2d'), low = inLight() ? safe(() => M.light.still(), null) : null;
    if (low) x.drawImage(low, 0, 0, cv.width, cv.height);
    x.drawImage(cv, 0, 0);
    ghost.t = -1; ghostMs = GHOST_MS;   // its time starts with the first frame that draws it
  }
  function ghostDraw(now) {
    if (!ghost.t) return;
    if (ghost.t < 0) ghost.t = now;
    const u = (now - ghost.t) / ghostMs;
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
  // every house of a block: the city's own (k.b, all that the duels and the levels' street know) and the ones houses.js put in
  const housesOf = (k) => (window.TzHouses ? window.TzHouses.of(k) : k.b || []);
  const halfWay = (l) => l.sort((a, b) => a - b)[l.length >> 1];   // the number in the middle: a few far ones do not move it
  function* prep(C) {
    if (M.scape) M.scape.lots(C);   // a block the map has as one outline only: its houses
    yield;
    C.K.forEach((k, i) => {
      k.i = i;
      for (const b of housesOf(k)) {
        const q = C.B[b];
        if (!q || !q.p) continue;   // a building the cut lost: the block keeps the others
        q.k = k; q.m = centroid(q);
        if (k.pc) q.c = pieceColour(k, q.m);
      }
    });
    yield;
    if (M.scape) yield* M.scape.prepTurns(C);
    yield;
    if (window.TzHouses) yield* window.TzHouses.nestTurns(C);
    yield;
    const play = C.K.filter((k) => k.pc), order = C.B.filter((b) => b && b.k);
    if (!play.length) throw new Error('no playable block');
    const xs = play.map((k) => mid(k)[0]), ys = play.map((k) => mid(k)[1]);
    // a town made bigger keeps the few blocks it had far away: its middle is where most of its blocks are
    if (C.v >= 2) return { play, order, ctr: [halfWay(xs), halfWay(ys)] };
    return { play, order, ctr: [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2] };
  }
  // the city's real ground (its shape: gamekit-api/app/city_ground.py): a town has it inside, our cities in city/<id>.g.js; null = none
  function realGround(id, C) {
    const G = C.G || (window.CITY_GROUND && window.CITY_GROUND[id]);
    return M.ground && G && Array.isArray(G.r) && Array.isArray(G.b) ? { g: [], w: [], s: [], t: [], ...G } : null;
  }
  // data = window.CITY_DATA[id] (a fresh copy: modules may write on blocks)
  // false = the data is missing or broken: the old city (if any) stays and the picker opens
  function setCity(id, data) {
    let ok = true;
    opening = null;   // a city asked for meanwhile takes the place of the one on its way
    for (const x of cityTurns(id, data)) if (x === false) ok = false;   // all its turns at once
    return ok ? undefined : false;
  }
  // the first city, while the page opens: the same work in short turns, a frame between them. then(true | false)
  let opening = null;
  function firstCity(id, data, then) {
    if (booted || M.C || opening) return false;
    const work = opening = cityTurns(id, data), line = new MessageChannel();   // a message comes at once, a timer 4 ms later each time
    let ok = true;
    const turn = () => {
      const t0 = performance.now(), most = kept() ? 14 : 40;   // nothing moves on the screen without the picture: longer turns
      while (opening === work && performance.now() - t0 < most) {
        const x = work.next();
        if (x.value === false) ok = false;
        if (x.done) { opening = null; line.port1.close(); then(ok); kick(); return; }
      }
      if (opening === work) line.port2.postMessage(0); else line.port1.close();
    };
    line.port1.onmessage = () => { try { turn(); } catch (e) { opening = null; line.port1.close(); report('city ' + id, e); cityFail(id); } };
    line.port2.postMessage(0);
    return true;
  }
  // yields false when the data are broken
  function* cityTurns(id, data) {
    let C = null, r = null;
    try {
      C = JSON.parse(JSON.stringify(data));
      yield;
      C.G = realGround(id, C);
      yield;
      if (window.TzHouses) yield* window.TzHouses.addTurns(C, mapCfg('more') ? (C.h ? C : C.G) : null);   // the houses round a courtyard (houses.js); C.h: a town's, apart (towns.js more)
      yield;
      r = yield* prep(C);
      if (M.look && M.look.cityTurns) yield* M.look.cityTurns(C);
    } catch (e) { report('city ' + id, e); cityFail(id); yield false; return; }
    if (M.C) { ghostTake(); emit('city:leave', { id: sv.city }); }   // the picture first (the light city goes with it); its last numbers, while the map is still that city's
    M.C = C; M.cur = null; rise = null; styles.length = 0;
    flight = null; waiting.length = 0; pan = null; glide = null;   // a flight on its way was to a place of the city before
    M.play = r.play; M.order = r.order; M.ctr = r.ctr;
    if (failMsg || (tourName && $('msg').textContent === tourName)) { failMsg = false; msg(''); }   // the tour's line says the city left behind
    tourName = '';
    sv.city = id;
    Object.assign(cam, home());
    dropStale(C);
    decayLocal();
    if (M.B && M.B.street) safe(() => M.B.street(M, id));   // 1.9.0: the blocks built by winning levels (game/street.js)
    save();
    yield;
    hud();
    yield;
    yield* told('city:loaded', { id });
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
    if (/^g\d/.test(sv.city) && (C.v || 1) < 2) return;   // the first map of a town that may have a bigger one: a block won there, on another phone, waits for it
    const o = mineAll();
    for (const i of Object.keys(o)) if (!C.K[i] || !C.K[i].pc) delete o[i];
  }
  function claim(k, e) {
    const o = mineAll(), old = o[k.i] || {};
    let s = 1;
    if (e && e.me > e.rv * 1.5) s = 3;
    else if (e && e.me > e.rv * 1.2) s = 2;
    o[k.i] = { ...old, on: 1, t: Date.now(), l: (old.l || 0) + 1, s, st: 0 };   // st: built by levels; won in a duel it is a block like the others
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
  // scape.js paints the house (and calls M.bldAfter after it, for what stands between two houses)
  function drawBuilding(b, dim, alone) {
    if (b.held && !alone && M.scape) return;   // it stands in a courtyard: drawn with the house round it
    M.drawHeld = (x) => { const a = g.globalAlpha; drawBuilding(x, dim, true); g.globalAlpha = a; };
    const st = styles[b.k.i], up = !!rise && rise.k === b.k;
    g.globalAlpha = dim * st.alpha;
    if (M.scape) M.scape.bld(g, b, up ? riseF(b, st.h) : st.h, st, up);
    else if (M.bldAfter) M.bldAfter(g, b);
  }
  // back to front: only when the view turns
  function sortOrder(r) {
    if (sortedR === r && sortedFor === M.order) return;
    const c = Math.cos(r), s = Math.sin(r);
    M.order.sort((a, b) => (a.m[0] * s + a.m[1] * c) - (b.m[0] * s + b.m[1] * c));
    sortedR = r; sortedFor = M.order;
  }
  let sortedR = Number.NaN, sortedFor = null;
  function drawMap() {
    const fl = Math.sin(cam.t) / Math.sin(0.92), cur = M.cur, hide = cur && !rise;
    if (hide && fl < 0.02) return;
    sortOrder(cam.r);
    for (const k of M.C.K) blockStyle(k);
    const pad = 90 * cam.z, dim = hide ? Math.min(1, fl * 1.2) : 1;
    for (const b of M.order) {
      if ((hide && cur === b.k) || offScreen(b, pad)) continue;
      drawBuilding(b, dim);
    }
    g.globalAlpha = 1;
  }
  // the capture: the block's buildings rise from the ground outward (1.5 s); done() at the end
  function riseBlock(k, done) { rise = { k, t: 0, u: 0, done }; kick(); }
  function runLayer(list, now) {
    let more = false;
    for (const fn of list) {
      try { if (fn(g, now)) more = true; } catch (e) { report('layer', e); }
    }
    return more;
  }
  function stepFlight(now) {
    if (!flight.t0) flight.t0 = now;
    const u = Math.min(1, (now - flight.t0) / flight.d), e = ease(u);
    for (const q of Object.keys(flight.to)) cam[q] = flight.from[q] + (flight.to[q] - flight.from[q]) * e;
    if (u < 1) return;
    const d = flight.done;
    flight = null;
    if (d) { try { d(); } catch (x) { report('fly done', x); } }
    if (!flight && waiting.length) startFlight(waiting.shift());
  }
  function stepRise(now) {
    if (!rise.t) rise.t = now;
    rise.u = (now - rise.t) / 1500;
    if (rise.u < 1) return;
    const d = rise.done;
    rise = null;
    if (d) { try { d(); } catch (x) { report('rise done', x); } }
  }
  // M.opts.drawBuildings false: the style hooks still run for every block each frame
  function mapPass() {
    if (M.opts.drawBuildings !== false) { drawMap(); return; }
    for (const k of M.C.K) blockStyle(k);
  }
  // ---------------- 1.6.2: the map as one ready picture ----------------
  // Painting the city means about a thousand buildings, wall by wall, so it is painted once, larger than the screen, and that picture
  // is all that ever moves: it slides and scales under the finger, and is laid down on the ground plane of a camera that turns
  // (put). While anything moves nothing is painted. At rest the next picture is made a step a frame: first what the screen shows,
  // then the whole city once, coarser (it fills what a long drag reaches), then the large one. A block that changed since (won, a
  // floor up) is painted over the picture until the next one has it (patch).
  // HQ: live config 'city.map' { look: 'old' } gives back the map of 1.8.1 (scape.js), read when the city opens; { cache: false }
  // paints everything straight on the screen in every frame, only for a phone that shows the picture wrong
  const PIC = { on: true, px: 7e6, far: 4e6, q: 2, ms: 5, n: 40, age: 60000 };
  function picBudget() {   // by the phone (gamekit's quality) and by the painter
    if (M.old) PIC.n = 150;
    else if (M.tier === 'mid') Object.assign(PIC, { px: 1.6e6, far: 2e6, q: 1.5, n: 24 });
    if (M.body === 'light') Object.assign(PIC, { px: 1.6e6, q: 1, one: true });   // a phone with little memory: one picture, wider, a pixel each
  }
  let pic = null, all = null, job = null, spare = null, stale = true, allOld = true;
  const near0 = (a, b) => Math.abs(a - b) < 1e-6;
  const known = (p) => !!p && p.C === M.C;
  function steady(p) { return known(p) && p.W === M.W && p.H === M.H && near0(p.cam.r, cam.r) && near0(p.cam.t, cam.t) && near0(p.cam.cy, cam.cy); }
  const canPic = () => PIC.on && !!M.C && !M.proj && M.opts.drawBuildings !== false && !inLight();
  // the view moves; a finger that rests on the glass lets the next picture go on
  const moves = () => !!flight || !!glide || (!!pan && pan.m > SLOP && performance.now() - pan.lt < 140);
  // a block rises, changes its height or has an effect on it: the city of this moment is not the one to keep
  const unsettled = () => !!rise || !!(M.look && M.look.moving && M.look.moving()) || !!(M.fx && M.fx.busy && M.fx.busy());
  const quiet = () => !moves() && !M.cur && active() === 'map' && !unsettled();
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
  // is a new picture wanted? (asked at rest only) the old one is out of date, of another view or scale, or ends too near
  function wanted(p, now) {
    if (!p || p.quick || stale || !steady(p) || now - p.at > PIC.age) return true;
    const [x, y, s] = lies(p);
    if (Math.abs(s - 1) > 0.004) return true;
    return Math.min(-x, x + p.w * s - M.W) < p.mx * 0.3 || Math.min(-y, y + p.h * s - M.H) < p.my * 0.3;
  }
  // how much wider and higher than the screen a picture is, on each side
  function margins(quick) {
    if (quick) return [0, 0];
    if (PIC.one) return [Math.round(M.W * 0.7), Math.round(M.H * 0.4)];   // nothing lies around it
    const part = M.W > 600 ? [0.2, 0.15] : [0.4, 0.22];
    return [Math.round(M.W * part[0]), Math.round(M.H * part[1])];
  }
  function jobStart(now, quick) {
    const [mx, my] = margins(quick), w = M.W + 2 * mx, h = M.H + 2 * my, q = Math.min(dpr, PIC.q, Math.sqrt(PIC.px / (w * h)));
    const c = (!quick && spare) || document.createElement('canvas'), W = Math.round(w * q), H = Math.round(h * q);
    if (!quick) spare = null;
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    stale = false;
    return { quick: !!quick, bare: bare(), cv: c, g: c.getContext('2d'), C: M.C, order: M.order, W: M.W, H: M.H, w, h, mx, my, q, i: -1, gs: 0, at: now, props: null, cam: { x: cam.x, y: cam.y, z: cam.z, r: cam.r, t: cam.t, cy: cam.cy } };
  }
  // the whole city in one picture, at the opening view's scale. The one before it stays in use until this one is whole
  function wholeCity() {
    const c = Math.cos(cam.r), s = Math.sin(cam.r), ct = Math.cos(cam.t), z = Math.max(M.W / 900, M.H / 800);
    let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
    for (const b of M.order) {
      const u = b.m[0] * c - b.m[1] * s, v = b.m[0] * s + b.m[1] * c;
      u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
    }
    u0 -= 90; u1 += 90; v0 -= 200; v1 += 90;   // room for the outlines, and for the roofs at the far side
    const w = Math.ceil((u1 - u0) * z), h = Math.ceil((v1 - v0) * ct * z), u = (u0 + u1) / 2, v = (v0 + v1) / 2;
    return { C: M.C, order: M.order, W: M.W, H: M.H, w, h, mx: w / 2 - M.W / 2, my: h / 2 - M.H * cam.cy, cam: { x: u * c + v * s, y: v * c - u * s, z, r: cam.r, t: cam.t, cy: cam.cy } };
  }
  function jobAll(now) {
    const j = wholeCity(), q = Math.min(dpr, PIC.q, Math.sqrt(PIC.far / (j.w * j.h))), p = document.createElement('canvas');
    allOld = false;
    p.width = Math.round(j.w * q); p.height = Math.round(j.h * q);
    return { ...j, all: true, cv: p, g: p.getContext('2d'), q, i: -1, gs: 0, at: now, props: null };
  }
  // ---- 1.8.C: the picture of the last visit is the map until the city in real light, or the first painted picture, takes its place ----
  function keptStart() {
    const h = KP.take((kind, e) => route(kind, e)), f = h.f;
    Object.assign(cam, { x: h.cam.x, y: h.cam.y, z: h.cam.z, r: 0.62, t: 0.92, cy: home().cy });
    all = pic = { all: true, quick: true, kept: true, cv: h.cv, C: M.C, order: M.order, W: M.W, H: M.H, w: f.w, h: f.h, mx: f.ox - M.W / 2, my: f.oy - M.H * cam.cy, q: h.cv.width / f.w, i: 0, gs: 0, at: performance.now(), part: !!f.part,
      was: f.ship ? M.C.K.map((k) => { blockStyle(k); const st = styles[k.i]; return own(k) ? [false, '', 0] : [st.mine, st.col, st.h]; }) : null,   // no block of the player is in it: patch paints them over it
      cam: { x: f.x, y: f.y, z: f.z, r: 0.62, t: 0.92, cy: cam.cy } };
    if (f.part) allOld = true;   // the rest of the city is painted at once
    document.body.classList.add('mu-kept');
    lift();
    if (M.light && M.light.start) setTimeout(() => M.light.start(), 60);
    let n = 0;   // two frames drawn under it, then it goes: the same picture, and names, flags and buttons come up
    const look = () => { if (++n < 3) { kick(); requestAnimationFrame(look); return; } KP.drop(180); keptOut(); if (M.entry && M.entry.settle) safe(() => M.entry.settle()); };
    requestAnimationFrame(look);
    if (h.tap) setTimeout(() => { if (M.scene === 'map' && !moves()) { const q = P(h.tap[0], h.tap[1], 0); tapAt(q[0], q[1]); } }, 240);
  }
  // the city in real light is on its way. A phone that needs longer than this for it keeps the painted map for the whole visit (light/engine.js late). HQ city.light.wait
  const LIGHT_MS = Math.max(500, Math.min(20000, Number(B && B.cfg && safe(() => B.cfg('city.light.wait', 3000), 3000)) || 3000));
  let lightBy = 0;   // set when a city is on the screen, and when the app comes back to it
  function lightTime() { lightBy = performance.now() + LIGHT_MS; setTimeout(kick, LIGHT_MS + 50); }
  const lightSoon = () => performance.now() < lightBy && !!(M.light && M.light.coming && M.light.coming());
  // nothing is painted while the light is being made: what is on the screen is already the city
  const waitLight = () => known(pic) && !!pic.kept && !pic.part && lightSoon();
  // f() with the picture's own size, camera and canvas in place of the screen's; everything back afterwards, whatever happens
  function inPicture(j, f) {
    const W = M.W, H = M.H, c = { ...cam }, g0 = g, F = M.props && M.props.F, f0 = F ? { ...F } : null;
    M.W = j.w; M.H = j.h; Object.assign(cam, j.cam); cam.cy = (j.H * j.cam.cy + j.my) / j.h; g = j.g; M.still = true;
    if (M.scape) M.scape.aim(j.q);
    if (F && j.props) Object.assign(F, j.props);
    try { f(); } finally {
      if (F) { j.props = { ...F }; Object.assign(F, f0); }
      M.W = W; M.H = H; Object.assign(cam, c); g = g0; M.still = false;
    }
  }
  function jobWipe(j) {
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    g.clearRect(0, 0, j.cv.width, j.cv.height);
    g.setTransform(j.q, 0, 0, j.q, 0, 0);
    for (const k of M.C.K) blockStyle(k);   // first: the ground shows whose each block is, and the shadow of its height
    j.was = M.C.K.map((k) => { const st = styles[k.i]; return [st.mine, st.col, st.h]; });
  }
  // the ground takes several frames, a step in each (its wide strokes are the heavy part); then the marks on it
  function jobGround(j, now) {
    if (!j.gs) jobWipe(j);
    if (!M.scape || M.scape.groundStep(g, j.gs++, j.quick ? 1 : 3)) { runLayer(M.layers.under, now); j.i = 0; }
  }
  // a few buildings more; true = the picture is whole
  function jobStep(j, now) {
    if (M.scape && !M.scape.warm(PIC.ms)) return false;   // what the painter works out once a city and once an hour, in short turns
    if (j.i < 0) { inPicture(j, () => jobGround(j, now)); return false; }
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
    if (job && !job.all && !job.quick) spare = job.cv;
    else if (job) job.cv.width = 0;
    if (job && job.all) allOld = true;
    else if (job) stale = true;
    job = null;
  }
  // the app was away, or another page over the city: the pictures still show, and are made again
  function picOld() { jobOff(); stale = allOld = true; }
  // painted straight for a while: the old pictures are of another moment, they are never shown again
  function picDrop() {
    picOld();
    if (pic) pic.C = null;
    if (all) all.C = null;
  }
  // the app has been away for a while, or Android asks for memory: no picture is kept
  let rested = 0;
  function picGo() {
    for (const p of [pic, all, job]) if (p) p.cv.width = 0;
    if (spare) spare.width = 0;
    pic = all = job = spare = null;
    stale = allOld = true;
  }
  function picFree() {
    picGo();
    if (ghost.cv) { ghost.cv.width = 0; ghost.t = 0; }
    rested = -1;
  }
  // back after that: the screen keeps what it showed until the first picture is whole, 1.5 s at most -> true = not yet
  function restHold(now) {
    if (!rested) return false;
    if (rested < 0) rested = now;
    if (known(pic) || !canPic() || M.cur || active() !== 'map' || now - rested > 1500) { rested = 0; return false; }
    try { picStep(now); } catch (e) { rested = 0; report('map picture', e); return false; }
    if (known(pic)) rested = 0;
    return !!rested;
  }
  const painted = () => !PIC.on || PIC.one || !canPic() || lightSoon() || known(all);   // 1.8.F: the whole city is there to pull back over (entry.js)
  const allWanted = () => !PIC.one && (allOld || !all || !steady(all));
  // props.js still works out where the trees, the lamps and the people stand: a picture made now would lose the ones on the screen
  const bare = () => !!M.props && !!M.props.making && M.props.making() === true;
  function jobNeeded(now) { return bare() || !!pic.part || !!pic.bare || (!lightSoon() && wanted(pic, now)) || allWanted(); }
  function jobNext(now) {
    if (!known(pic)) return jobStart(now, true);
    if (bare()) return null;
    if (pic.part || pic.bare) return jobStart(now, true);
    // the whole city for a finger that drags; the large sharp one would be thrown away as soon as it is made (28 MB)
    if (lightSoon()) { stale = false; return allWanted() ? jobAll(now) : null; }
    if (!PIC.one && !stale && steady(pic) && (!all || !steady(all))) return jobAll(now);
    if (wanted(pic, now)) return jobStart(now);
    return allWanted() ? jobAll(now) : null;
  }
  function blit(p) {
    const [x, y, s] = lies(p), r = (v) => (Math.abs(s - 1) < 1e-4 ? Math.round(v * dpr) / dpr : v);
    g.drawImage(p.cv, r(x), r(y), p.w * s, p.h * s);
  }
  // the old picture goes: its canvas is kept for the next large one, a quick one's is given back
  let gone = null;   // the picture of the opening fades out over the first one of the page: its light is not quite the same
  function goneDraw(now) {
    const { p, t } = gone, u = (now - t) / 350;
    if (u < 1 && p.cv.width && p.C === M.C) { put(p, 1 - u); kick(); return; }
    if (p !== all) p.cv.width = 0;
    gone = null;
  }
  function retire() {
    if (!pic) return;
    if (pic === all) return;   // the picture of the last visit lies around the new one until the whole city is painted
    if (pic.quick) pic.cv.width = 0;
    else spare = pic.cv;
  }
  // one more step of the picture on its way. The first one of a city goes on even while the view moves
  function picStep(now) {
    if (job && (job.C !== M.C || job.order !== M.order || job.W !== M.W || job.H !== M.H || (known(pic) && !steady(job)))) jobOff();
    if (!job) job = jobNext(now);
    if (!job) return;
    sortOrder(job.cam.r);
    if (!jobStep(job, now)) return;
    if (job.all) {
      if (all && all !== pic) all.cv.width = 0;
      all = job;
      keepSoon();
    } else { if (pic && pic.kept && !still()) gone = { p: pic, t: now }; else retire(); pic = job; }
    job = null;
  }
  // the steps of one frame. While there is no picture yet nothing moves on the screen: it takes most of the time
  function picTurn(now) {
    const t0 = performance.now(), most = (known(pic) && !pic.part && !pic.bare) || moves() ? 0 : loading && !kept() ? 36 : 26;
    let n = 0;
    do picStep(now); while (job && ++n < 6 && performance.now() - t0 < most);
  }
  // what is on the screen comes before the city in real light (light/engine.js pump)
  const painting = () => canPic() && (!known(pic) || !!job || bare() || !!pic.part || !!pic.bare);
  // the whole city, only outside the sharp picture
  function blitAround() {
    const [x, y, s] = lies(pic);
    g.save();
    g.beginPath(); g.rect(0, 0, M.W, M.H); g.rect(x + 1, y + 1, pic.w * s - 2, pic.h * s - 2); g.clip('evenodd');
    blit(all);
    g.restore();
    blit(pic);
  }
  // the picture laid on the ground as a camera that has turned, tilted or gone away sees it
  function put(p, al) {
    const a = p.cam, c = Math.cos(cam.r - a.r), s = Math.sin(cam.r - a.r), z = cam.z / a.z, ct = Math.cos(cam.t), k = Math.cos(a.t), q = Pin(a.x, a.y, 0, PQ);
    g.save();
    g.globalAlpha = al;
    g.transform(c * z, s * ct * z, -s * z / k, c * ct * z / k, q[0], q[1]);
    g.drawImage(p.cv, -(p.W / 2 + p.mx), -(p.H * a.cy + p.my), p.w, p.h);
    g.restore();
  }
  function picLay(p, al) {
    if (al === 1 && steady(p) && covers(p)) blit(p);
    else if (al === 1 && p === pic && steady(p) && steady(all)) blitAround();
    else {
      if (al === 1 && p === pic && known(all) && !M.old) put(all, 1);   // 1.8.1's pictures have no ground: two of them would show each house twice
      put(p, al);
    }
  }
  // the few blocks that are not as the picture has them (a whole other hour is for the next picture)
  function changed(p) {
    const l = p.was ? M.C.K.filter((k) => {
      const a = p.was[k.i], st = styles[k.i];
      return st && ((rise && rise.k === k) || a[0] !== st.mine || a[1] !== st.col || Math.abs(a[2] - st.h) > 0.004);
    }) : [];
    if (l.length <= 12) return l;
    if (p.part) return l.slice(0, 12);
    return rise ? [rise.k] : [];
  }
  function patch(p, now) {
    runLayer(M.layers.under.filter((f) => f.own3d && !f.still), now);   // fx.js: this frame's clock and camera of its effects
    const l = changed(p);
    if (!l.length) return;
    const pad = 90 * cam.z;
    if (M.scape) M.scape.aim(dpr);
    for (const b of M.order) if (l.includes(b.k) && !offScreen(b, pad)) drawBuilding(b, 1, true);
    g.globalAlpha = 1;
  }
  // a block is changing: what it leaves behind is for the next picture
  function overtaken() {
    stale = allOld = true;
    if (known(pic)) jobOff();
  }
  function cars(now) {
    if (!M.props || !M.props.live) return;
    try { M.props.live(g, now, dpr); } catch (e) { report('cars', e); }
  }
  // the map from its picture
  function picDraw(now) {
    const al = M.cur && !rise ? Math.min(1, Math.sin(cam.t) / Math.sin(0.92) * 1.2) : 1;   // down over a duel's block the city fades
    if (al < 0.024) return;
    const live = unsettled();
    if (live) overtaken();
    if ((quiet() || (!known(pic) && !M.cur)) && !waitLight()) picTurn(now);
    const p = known(pic) ? pic : job;
    if (!p) return;
    if (stale || live) for (const k of M.C.K) blockStyle(k);   // names and heights that changed while a picture is on its way
    picLay(p, al);
    if (gone) goneDraw(now);
    if (al < 1) return;
    patch(gone ? gone.p : p, now);   // the player's blocks are not in the picture that fades
    if (p === pic && steady(p)) cars(now);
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
  // ---- which painter draws the map: light/engine.js on a phone that can (M.light.on), else the painted picture below ----
  const inLight = () => !!(M.light && M.light.on);
  function lightDraw(now) {
    if (stale || unsettled() || M.cur) for (const k of M.C.K) blockStyle(k);   // whose each block is, how high
    if (stale) { M.light.old = true; stale = false; }
    runLayer(M.layers.under.filter((f) => f.own3d && !f.still), now);   // fx.js: this frame's clock and camera of its effects
    try { M.light.draw(now); } catch (e) { report('light', e); M.light.stop('error'); }
    if (inLight() && active() === 'map' && !M.cur && M.scape && M.scape.names) M.scape.names(g, dpr, moves() || !!rise);   // the streets' names, on this canvas
    return true;
  }
  // light/engine.js is ready: its city takes the place of the painted one, which fades (and gives its memory back)
  function lightOn() { ghostTake(); ghostMs = LIGHT_IN; picGo(); stale = true; keepSoon(); }
  // it stops: the painted map again, at once or (hold) when its first picture is whole; until then the screen keeps what it shows
  function mapBack(hold) { picGo(); rested = hold ? -1 : 0; askKick(); }
  // the map from its ready picture -> it is on the screen
  function mapPicture(now) {
    if (inLight()) return lightDraw(now);
    if (!canPic()) { picDrop(); return false; }
    try { picDraw(now); return true; } catch (e) { PIC.on = false; job = pic = all = spare = null; report('map picture', e); return false; }
  }
  // the map painted straight (under = what lies below the buildings, look.js: shadows, ground marks) and its layers -> one more frame
  function mapLayers(now, ready) {
    if (!M.C) return false;
    if (ready) return runLayer(M.layers.map.filter((f) => !f.still), now);
    if (M.scape) M.scape.aim(dpr);
    const under = runLayer(M.layers.under, now);
    try { mapPass(); } catch (e) { report('map', e); }
    return runLayer(M.layers.map, now) || under;
  }
  // a picture of the map is being made, or has to be
  function picWork(now) {
    if (inLight()) return !!M.light.more;
    if (!canPic() || M.cur || waitLight()) return false;
    return !known(pic) || (active() === 'map' && unsettled()) || (quiet() && (!!job || jobNeeded(now)));
  }
  // the waiting page lies over the city: nothing is drawn for nobody, the time goes into the first picture
  const under = () => loading && !upSoon && !known(pic) && canPic() && active() === 'map' && !M.cur && !flight && !rise && !kept();
  function tick(now) {
    raf = 0;
    if (opening && M.C) return;   // half of the page does not know the city yet; the last turn asks for a frame
    if (under()) { try { picTurn(now); } catch (e) { PIC.on = false; job = null; report('map picture', e); } kick(); return; }
    inTick = true;
    const moved = stepAll(now), sc = M.scenes[active()], more = sceneCall(sc, 'step', now) || moved;
    if (restHold(now)) { kick(); inTick = false; return; }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const bare = !!(sc && sc.bare && inLight());   // light/walk.js: down in the street nothing of the map is drawn
    const whole = sceneCall(sc, 'covers');   // a scene whose own picture hides the map (duel.js): nothing is painted under it
    if (!whole && inLight()) g.clearRect(0, 0, M.W, M.H);   // the city in real light shows through, on its own canvas under this one
    else if (!whole) { g.fillStyle = background(); g.fillRect(0, 0, M.W, M.H); }
    const ready = !whole && mapPicture(now), lay = !whole && !bare && mapLayers(now, ready), drew = sceneCall(sc, 'draw', g, now);
    const over = !bare && runLayer(M.layers.over, now), ui = !bare && runLayer(M.layers.ui, now);
    ghostDraw(now);
    if (KP && !M.proj) KP.follow(cam);
    if ([more, lay, drew, over, ui].some(Boolean) || (!whole && picWork(now))) kick();
    inTick = false;
  }

  // ---------------- scenes and input ----------------
  // the button at the top: out of the city from the map, back to the map from anywhere else
  function exitName(vis) {
    const x = $('x'), map = vis === 'map';
    const home = OL ? OL.tr('Home', 'city') : T('Inicio', 'Home', 'Início');   // 1.13.0: a word as short as its button
    x.textContent = map ? home : '←';
    x.setAttribute('aria-label', map ? T('Volver a Inicio', 'Back to Home', 'Voltar ao Início') : T('Volver al mapa', 'Back to the map', 'Voltar ao mapa'));
  }
  function go(name) {
    const from = M.scene, was = active();
    if (from === name) return;
    scErr = 0;
    if (name === 'sheet') M.under = from === 'sheet' ? M.under : from;
    M.scene = name;
    letGo();
    const vis = name === 'sheet' ? M.under : name;
    if (vis !== was && vis !== 'walk' && was !== 'walk') ghostTake();   // the way down to the street is one movement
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
    const [x, y] = M.inv(X, Y + 4), on = (M.net && M.net.pick(X, Y)) || (M.look && M.look.flagAt ? M.look.flagAt(X, Y) : null);
    if (!on && M.square && M.square.tap(...M.inv(X, Y))) return;   // the player's square: its page
    const k = on || nearestBlock(x, y, M.play);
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
    if (B && window.parent.TzBlind && window.parent.TzBlind.no('battle')) return;   // 1.9.0 L9 F5: against the clock and on a canvas: whoever plays without looking is told first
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
      grab(Object.keys(touches).length > 1 || e.going ? 99 : 0);   // going: this finger was already moving the picture of the last visit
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
      if (f.n === 2) { const w = pan.z * f.d / pan.d; cam.z = zIn(w); if (w > cam.z * 1.12) deep = true; else if (w < cam.z * 1.02) deep = false; }
      putAt(pan.w, f.X, f.Y);
      track(pan);
      kick();
    },
    up(e) {
      if (!touches[e.pointerId]) return;
      delete touches[e.pointerId];
      const p = pan, low = deep;
      deep = false;
      if (!p) return;
      if (low && safe(overMine, false) && safe(homeward, false)) { letGo(); return; }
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
      deep = false;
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
  // 1.9.0 L8 I2, the way back to Inicio: with two fingers down to one's own block as far as the camera goes and a little more, and let go
  let deep = false, homing = false;
  const homeAt = () => { const a = B && B.homeAt && !B.toLevel ? safe(() => B.homeAt(), null) : null; return a && a.c === sv.city && a.z > 0 && M.C && M.C.K[a.b] ? a : null; };
  function overMine() {
    const a = homeAt(), k = a && M.C.K[a.b], l = k ? [[k.x0, k.y0], [k.x1, k.y0], [k.x1, k.y1], [k.x0, k.y1]].map((q) => P(q[0], q[1], 0)) : [];
    return !!k && Math.min(...l.map((q) => q[0])) < M.W * 0.5 && Math.max(...l.map((q) => q[0])) > M.W * 0.5 && Math.min(...l.map((q) => q[1])) < M.H * 0.6 && Math.max(...l.map((q) => q[1])) > M.H * 0.3;
  }
  // where the camera has to be for a block to stand as Inicio has it (a: homeAt())
  function asHome(a) {
    const h = home(), dx = (M.W / 2 - a.X) / a.z, dy = (M.H * h.cy - a.Y) / a.z / Math.cos(0.92), c = Math.cos(0.62), s = Math.sin(0.62);
    return { x: a.x + dx * c + dy * s, y: a.y - dx * s + dy * c, z: a.z, r: 0.62, t: 0.92, cy: h.cy };
  }
  // L8 I2, city.home.live: this page under Inicio. at(a): the camera as Inicio's -> whether it can; up(): it has been opened
  const awake = {
    at(a) {
      if (a.c !== sv.city || !M.C || !M.C.K[a.b]) return false;
      const c = asHome(a);
      if (flight || Math.hypot(cam.x - c.x, cam.y - c.y) * a.z < 0.5 && Math.abs(cam.z - c.z) < 1e-4) return true;
      glide = null; Object.assign(cam, c); kick();
      return true;
    },
    up() {
      const shown = () => { document.body.classList.remove('mu-asleep'); if (B.shown) B.shown(); emit('resume', { awayMs: 0, boot: false }); kick(); };
      if (!kept()) { shown(); fly(home(), null, still() ? 1 : 900); return; }
      KP.done((ok) => {
        if (ok) { const f = KP.take((kind, e) => route(kind, e)); Object.assign(cam, { x: f.cam.x, y: f.cam.y, z: f.cam.z, r: 0.62, t: 0.92, cy: home().cy }); kick(); requestAnimationFrame(() => requestAnimationFrame(() => KP.drop(180))); setTimeout(() => KP.drop(180), 400); }
        shown();
      });
    },
  };
  // the camera goes to where the block stands on Inicio, which is under this page, and the page leaves over it. -> false: not from here
  function homeward() {
    if (homing) return true;
    const a = homeAt();
    if (!a || (B.cfg && B.cfg('city.cross', true) === false) || loading || active() !== 'map' || M.cur || flight || rise || duelUp() || M.body === 'light' || sv.ftue.step !== 'done' || !near0(cam.r, 0.62) || !near0(cam.t, 0.92)) return false;
    homing = true;
    letGo();
    safe(() => keepPic(true)); safe(cardPic);
    let left = false;
    const end = () => { if (left) return; left = true; leave(true); };
    setTimeout(end, 1100);   // a flight that was cut, or no frames at all
    document.body.classList.add('mu-homing');
    fly(asHome(a), end, still() ? 1 : Math.round(Math.min(520, 240 + 160 * Math.abs(Math.log(cam.z / a.z)))));
    return true;
  }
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
  // the scene each finger went down in: its end is told there, whatever scene is on by then (1.9.0, game/fingers.js: a finger off the glass holds nothing)
  const born = new Map();
  function endWhereBorn(kind, e) {
    if (kind === 'down') { born.set(e.pointerId, M.scene); return; }
    if (kind !== 'up' && kind !== 'cancel') return;
    const name = born.get(e.pointerId), sc = M.scenes[name];
    born.delete(e.pointerId);
    if (sc && name !== M.scene && sc.cancel) { try { sc.cancel(e); } catch (x) { report(name + ' input cancel', x); } }
  }
  function route(kind, e) {
    endWhereBorn(kind, e);
    if (M.scene === 'sheet') {
      if (kind === 'up' || kind === 'cancel') letGo();   // the sheet came up under the finger
      return;
    }
    const sc = M.scenes[M.scene];
    if (sc && sc[kind]) { try { sc[kind](e); } catch (x) { report(M.scene + ' input ' + kind, x); if (kind !== 'cancel' && sc.cancel) { try { sc.cancel(e); } catch (y) { /* told above */ } } sceneErr(); } }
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
    // 1.8.C: «3 manzanas tuyas»: «3/40» did not say of what
    const own1 = n === 1 ? T('1 manzana tuya', '1 block of yours', '1 quarteirão seu') : T(n + ' manzanas tuyas', n + ' blocks of yours', n + ' quarteirões seus');
    // eslint-disable-next-line no-unsanitized/property -- numbers and a city name from our own list
    $('top').innerHTML = '<b>' + (n ? own1 : '') + '</b><span>' + esc(M.cities.name(sv.city)) + '</span>';
    if (!(M.first && safe(() => M.first.foot(), false))) $('go').textContent = T('Jugar', 'Play');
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
      let over = false;
      const done = () => { over = true; setCity(id, window.CITY_DATA[id]); if (then) then(); };
      if (window.CITY_DATA && window.CITY_DATA[id]) { done(); return; }
      const s = document.createElement('script');
      s.src = 'city/' + id + '.js';
      s.onload = done;
      s.onerror = () => { over = true; cityFail(id); };
      window.TzEnds.clock(12000, () => { if (!over) cityFail(id); }, 'city_file');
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
  // first.js asks which city is theirs (over the default one, seen from high up, or over the block their levels built), then the tour starts there
  let stayC = null;   // the city whose picture was up at the tap: the tour starts from that view, with no jump
  function ftueStart(stay) {
    stayC = stay ? M.C : null;
    if (!stay && !(M.entry && safe(() => M.entry.near(), false))) high();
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
    const stay = !!stayC && stayC === M.C;
    if (M.entry && safe(() => M.entry.start(stay), false)) return;   // 1.9.0: a block of their own: from it
    const h = stay ? home() : high();
    tourName = M.cities.name(sv.city);
    msg(tourName);
    fly(h, () => {
      const k = (M.first && safe(() => M.first.first(), null)) || nearestFree(M.ctr[0], M.ctr[1]);
      if (!k) { ftue.done('all'); return; }
      ftue.done('fly');
      toast(tourWords(k), 2600);
      setTimeout(() => duel(k), 900);
    }, stay ? 900 : 2200);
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
  function leave(there) {   // there: the camera is where Inicio has the block already, and the pictures are taken
    if (there !== true && safe(homeward, false)) return;
    sv.seen = Date.now();
    note('closed');
    if (there !== true) { safe(() => keepPic(true)); safe(cardPic); }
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
    if (document.hidden) { safe(() => keepPic(true)); picOld(); hiddenAt = Date.now(); sv.seen = hiddenAt; emit('hide', {}); save(); keep(); return; }
    const away = hiddenAt ? Date.now() - hiddenAt : 0;
    hiddenAt = 0;
    if (!inLight()) lightTime();
    emit('resume', { awayMs: away, boot: false });
    kick();
  });
  // the game's page (ui.js): hidden for 20 s, or Android wants the memory. All of it is made again on the way back
  window.addEventListener('gk:trim', () => { if (document.hidden) { picFree(); emit('rest', {}); } });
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
  // the phone's level (gamekit's quality on the game's page): 'full' | 'mid' | 'lite'
  function tierNow() {
    let t = '';
    try { t = window.parent !== window ? window.parent.document.documentElement.dataset.quality : ''; } catch (e) { t = ''; }   // another origin, or opened alone: full
    return t === 'mid' || t === 'lite' ? t : 'full';
  }
  // the map as 1.8.1 painted it: on a weak phone, or because HQ says so. One answer for as long as this page is open
  function oldMap(t) {
    if (t === 'lite') return true;
    try { return !!B && !!B.cfg && B.cfg('city.map', { cache: true, look: 'new' }).look === 'old'; } catch (e) { return false; }   // no config: the new one
  }
  // the phone's body (gamekit's quality.js): 'light' = little memory or a weak chip | 'normal' | 'strong'
  function bodyNow() {
    try { return (window.parent !== window && window.parent.document.documentElement.dataset.body) || 'normal'; } catch (e) { return 'normal'; }   // opened alone
  }
  const TIER = tierNow();
  const M = window.M = {
    tier: TIER, old: oldMap(TIER), body: bodyNow(), ground: groundOn(),
    T, EN, PT, lang: LANG, OL, B, sv, save, saveSoon, on, emit, report, esc, today, night, cc: 'ES',
    coins, eurHtml, spend, grant, me, call, after, sfx,
    C: null, play: [], order: [], ctr: [0, 0], cur: null, W: 0, H: 0, bg: '#1c2627', COL,
    cam, P, Pin, inv, fly, whenMap, whenSeen, painted, home, boardCam, mid, sleep, kick: askKick, kickLive: kick, styleOf: (k) => styles[k.i], still: false, shade, ease, g, cv,
    layers: { under: [], map: [], over: [], ui: [] },
    styleHooks: [], blockStyle, own, claim, unclaim, mine: mineAll, freeBlocks, nearestFree, riseBlock,
    riseOf: (b, f) => (rise && rise.k === b.k ? riseF(b, f) : f), lightBy: () => lightBy || Infinity, rising: (k) => !!rise && (!k || rise.k === k), calm: () => !loading && quiet(), lightOn, mapBack,
    scene: 'map', under: 'map', scenes: { map: mapScene, sheet: {} }, go, tapBlock, duelAt: duel, opp,
    sheet, closeSheet, sheetOpen: () => !!sheetOpt, toast, msg, hud, badge, note,
    awake, ftue, goBack, leave, setCity, firstCity, painting,
    cities: defaultCities,
    opts: { localDecay: true, sendResult: true, drawBuildings: true },
    proj: null,
    loaded: [],   // the module files that ran, in order (each pushes its name)
    $,
  };
  M.cc = guessCc();

  // ---------------- boot: after every module script ran (they are plain scripts after this one) ----------------
  const MODS = ['rules', 'duel', 'robot', 'team', 'world', 'meta', 'look', 'scape', 'shops', 'first', 'cities', 'towns', 'money', 'calendar', 'share', 'sounds', 'music', 'net', 'entry', 'fx', 'props'];
  let booted = false;
  function cityId() {
    const e = B && B.entry ? safe(() => B.entry(), null) : null;   // the block on Inicio's picture: its city, on the first visit or asked for
    if (e && (e.go || !sv.city) && safe(() => M.cities.has(e.c), false)) return e.c;
    try { return sv.city && M.cities.has(sv.city) ? sv.city : M.cities.def(M.cc); } catch (e) { report('cities', e); M.cities = defaultCities; }
    return sv.city && defaultCities.has(sv.city) ? sv.city : defaultCities.def(M.cc);
  }
  window.addEventListener('teselo:shut', () => emit('rest', {}));   // the page is closing (game/rest.js): the memory of the light goes with it
  function bootCity() {
    const id = cityId();
    on('city:loaded', () => { if (booted) lightTime(); });   // another city in the same visit has its own time for the light
    on('city:loaded', () => { if (!booted && !opening) setTimeout(afterCity, 0); });   // the first city came from the picker after a failure
    try { M.cities.load(id, afterCity); } catch (e) { report('cities load', e); cityFail(id); }
    setTimeout(() => { if (!M.C && !sheetOpt) cityFail(id); }, 12000);   // a load that never ends (a stalled file)
  }
  function afterCity() {
    if (booted || !M.C) return;
    booted = true;
    lightTime();
    const first = sv.ftue.step === 'fly';
    const away = sv.seen ? Date.now() - sv.seen : 0;
    emit('resume', { awayMs: away, boot: true });
    sv.seen = Date.now();
    const link = B && B.takeLink ? safe(() => B.takeLink(), null) : null;
    if (link) emit('link', link);   // opened from a push: {kind: 'city_lost' | 'city_night', ...the push data}
    if (kept() && (link || KP.city() !== sv.city)) KP.drop(0);
    if (first && !kept()) ftueStart();
    else if (first) { /* below, over the picture */ } else if (sv.ftue.step === 'build') ftue.done('build');
    else if (sv.ftue.step === 'map') ftueMap();
    const plain = () => { liftSoon(); if (!first && !link && M.entry) safe(() => M.entry.again()); };
    if (!kept()) { plain(); return; }
    KP.done((ok) => {
      if (ok && loading && M.C) { keptStart(); if (first) ftueStart(true); return; }
      if (first) ftueStart();
      plain();
    });
  }
  function boot() {
    if (B && B.asleep) document.body.classList.add('mu-asleep');
    exitName('map');
    $('x').addEventListener('click', () => goBack());
    // a tap on the dim part around a sheet = back (a sheet with back: false stays)
    $('sheet').addEventListener('click', (e) => { if (e.target === $('sheet') && sheetOpt) goBack(); });
    // its second line, «3 manzanas tuyas», goes from one of theirs to the next (entry.js turn); its name opens the cities
    $('top').addEventListener('click', (e) => {
      const b = $('top').querySelector('b'), r = b && b.textContent ? b.getBoundingClientRect() : null;
      if (r && r.height > 0 && e.clientY > r.top - 2 && M.entry && M.entry.turn && safe(() => M.entry.turn(), false)) { sfx('tap'); return; }
      M.cities.picker();
    });
    $('go').addEventListener('click', () => {
      if (rise || flight || !M.C) return;
      if (M.first && M.first.calm()) { M.first.level(); return; }   // 1.8.C: the same green button as on Inicio
      // the first duels, and while the whole city is in view: the block that suits (first.js); else the one looked at
      const hm = home(), near = Math.hypot(cam.x - hm.x, cam.y - hm.y) < 40, F = M.first;
      const k = (F && (near || F.wins() < 5) && safe(() => F.pick(), null)) || nearestFree(cam.x, cam.y);
      if (k) duel(k);
      else M.cities.picker();   // the whole city is mine: another one
    });
    try { if (B && B.cfg) PIC.on = B.cfg('city.map', { cache: true, look: 'new' }).cache !== false; } catch (e) { report('city.map', e); }
    picBudget();
    size();
    for (const m of MODS) if (!M.loaded.includes(m) && !M[m]) report('module ' + m + ' did not load', new Error(m));
    emit('boot', {});
    if (sv.city) $('load').lastElementChild.textContent = M.cities.name(sv.city);
    bootCity();
  }
  // 1.9.0 L6 I1: there is always something to press (game/alive.js): the paper goes, then back to the map, then out of the city
  if (window.TzAlive) {
    window.TzAlive.start({
      where: () => 'city_' + (M.scene || 'load'),
      covered: () => !!flight,
      steps: [() => { if (!sheetOpt) return false; closeSheet(); return true; }, () => { if (M.scene === 'map') return false; if (M.duel && M.duel.active && M.duel.active()) M.duel.leave(); else go('map'); return true; }],
      last: [() => { leave(); return true; }],
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else setTimeout(boot, 0);
})();
