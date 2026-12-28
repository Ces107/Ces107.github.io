// cesio.es/teselo/gigante/: any real street of a city centre becomes a giant, in the browser, nothing to install.
// The page is a map: search a city, a town or a street, or tap a building; the game's own giant page (giant/, a copy of
// game-blocks/src/giant made by products/tools/web_giant.py) opens over it and asks everything of window.GiantHost below.
// Each city has an address of its own (<city>/, the same page with data-city). A link (<city>/?b=<building>, or ?c=<town>&b=<building>, or &g=<its number among the drawable ones>, as the app sends it) opens on that very street. What the visitor makes stays in this browser (localStorage).
// Counters only (POST /v1/city/web, city "giant": no ids, no cookies). Plain script, no modules.
(function () {
  'use strict';
  const API = 'https://gamekit-api.onrender.com', APP = 'io.github.ces107.teselo', KEY = 'tz_web_giant', HOUR = 36e5;
  const PLACES = window.GIANT_PLACES, STREETS = window.CITY_STREETS || {}, $ = (id) => document.getElementById(id);
  const qs = new URLSearchParams(location.search), nav2 = (navigator.language || 'es').toLowerCase().slice(0, 2), nav = ['ca', 'gl', 'eu'].includes(nav2) ? 'es' : nav2;
  const lang = ['es', 'en', 'pt'].find((l) => l === qs.get('lang')) || (nav === 'es' || nav === 'pt' ? nav : 'en'), I = ['es', 'en', 'pt'].indexOf(lang);
  const T = (...l) => l[I], FIRST = T('madrid', 'madrid', 'saopaulo');
  const BY = new Map(PLACES.map((p) => [p.id, p]));   // {id, cc, n: [es, en, pt], ll: [lat, lon]}
  const known = new Map();   // towns met in a search or a link: id -> {id, cc, n, ll}
  const TOWN = /^(g\d{1,11}|p\d{5}(-\d{6})?)$/, SPAIN = /^p\d{5}(-\d{6})?$/;   // g: a town of the server; p: a Spanish municipality or one of its villages, its houses from cesio.es/pueblos (spain.js)
  const casa = (/[#&]casa=([0-9A-Z]{3,20})/.exec(location.hash) || [])[1] || '';   // the house of a link: what follows # is never sent to a server
  const info = (id) => BY.get(id) || known.get(id) || null;
  const nameOf = (id) => { const p = info(id); return p ? p.n[I] || p.n[0] : id; };

  // ---------------- small things ----------------
  const legal = document.createElement('a'); legal.textContent = T('Privacidad', 'Privacy', 'Privacidade');
  const maker = document.createElement('a'); maker.textContent = 'Cesio'; maker.href = '../../';
  // our own browsers are not counted: ?nosotros=1 once on any page of cesio.es, ?nosotros=0 undoes it; nor is a page on any other host
  const OURS = (() => { try { const q = new URLSearchParams(location.search).get('nosotros'); if (q !== null) localStorage.setItem('adivina:nosotros', q === '0' ? '0' : '1'); } catch (e) { /* closed store */ }
    try { return location.hostname !== 'cesio.es' || localStorage.getItem('adivina:nosotros') === '1'; } catch (e) { return false; } })();
  function count(ev) {
    if (OURS) return;
    const body = JSON.stringify({ ev, city: 'giant', block: -1 });
    try {
      if (navigator.sendBeacon && navigator.sendBeacon(API + '/v1/city/web', new Blob([body], { type: 'text/plain' }))) { return; }
      fetch(API + '/v1/city/web', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body, keepalive: true }).catch(() => null);
    } catch (e) { /* offline: not counted */ }
  }
  let noteT = 0;
  function note(text) { const n = $('note'); n.textContent = text; n.style.top = frame ? '42%' : ''; n.classList.add('on'); clearTimeout(noteT); noteT = setTimeout(() => n.classList.remove('on'), 3200); }
  function make(tag, cls, text) { const e = document.createElement(tag); if (cls) { e.className = cls; } if (text) { e.textContent = text; } return e; }
  const plain = (s) => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const playUrl = () => 'https://play.google.com/store/apps/details?id=' + APP + '&hl=' + lang + '&referrer=' + encodeURIComponent('utm_source=giant&utm_medium=web&utm_campaign=giant');

  // ---------------- what this browser keeps: { last: key, g: { key: {home, page, trip, at, t} } }, a key is <city>.<building> ----------------
  function read() {
    try { const o = JSON.parse(localStorage.getItem(KEY) || 'null'); if (o && o.g && typeof o.g === 'object') { return o; } } catch (e) { /* broken: as if there were nothing */ }
    return { last: '', g: {} };
  }
  const S = read();
  const mineAll = () => Object.keys(S.g).filter((k) => S.g[k] && S.g[k].home && S.g[k].page).sort((a, b) => (S.g[b].t || 0) - (S.g[a].t || 0));   // newest first
  let stored = true;   // false = the last try did not reach the disk, and the card says so
  function store() {
    stored = false;
    try { localStorage.setItem(KEY, JSON.stringify(S)); stored = true; } catch (e) { /* full, or a private window */ }
    return stored;
  }

  // ---------------- the maps ----------------
  const maps = new Map();
  function script(src) {
    return new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => { s.remove(); no(new Error('no file')); }; document.head.appendChild(s); });
  }
  function server(path, args) {
    const c = new AbortController(), end = setTimeout(() => c.abort(), 25000);   // the server may be waking up
    return fetch(API + path + '?' + new URLSearchParams({ ...args, game: 'teselo' }), { signal: c.signal }).then((r) => { if (!r.ok) { throw new Error('http ' + r.status); } return r.json(); }).finally(() => clearTimeout(end));
  }
  const spain = () => (window.SpainTowns ? Promise.resolve(window.SpainTowns) : script('spain.js').then(() => window.SpainTowns));
  function houses(id) {
    if (BY.has(id)) { return script('../ciudad/app/city/' + id + '.js').then(() => window.CITY_DATA[id]); }
    return SPAIN.test(id) ? spain().then((s) => s.map(id, casa)) : server('/v1/city/data/' + id, { v: 2 });
  }
  function mapOf(id) {
    if (!maps.has(id)) {
      maps.set(id, houses(id).then((d) => {
        if (!d || !Array.isArray(d.B) || !d.B.length) { throw new Error('no map'); }
        if (d.ll && known.has(id) && !known.get(id).ll) { known.get(id).ll = d.ll; }
        if (!info(id)) { known.set(id, { id, cc: d.cc || '', n: [d.name || id], ll: d.ll || null }); }
        return d;
      }));
      maps.get(id).catch(() => maps.delete(id));   // the next try asks again
    }
    return maps.get(id);
  }
  const good = (b) => !!(b && b.p && b.p.length > 3);
  const slim = (B) => B.filter(good).map((b) => ({ h: b.h, p: b.p }));

  // ---------------- the city on the canvas: north is up, a finger or the mouse moves it ----------------
  const cv = $('map'), g = cv.getContext('2d'), INK = ['#fff3d8', '#ffe2b0', '#f6cfae', '#e9d7b8', '#ffeccb'];
  let C = null, W = 0, H = 0, cam = { x: 0, y: 0, z: 1 }, least = 0.2, raf = 0, picked = -1, pulse = 0;
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // the houses of a Spanish municipality come from the land register of its region; the other maps are OpenStreetMap's
  const REGISTER = { '01': 'Arabako Foru Aldundia', 20: 'Gipuzkoako Foru Aldundia', 31: 'Gobierno de Navarra', 48: 'Bizkaiko Foru Aldundia' };
  const catastro = (id) => '© ' + (REGISTER[id.slice(1, 3)] || 'Dirección General del Catastro');
  function credits() {
    const c = $('credit'); c.textContent = '';
    c.append(C && SPAIN.test(C.id) ? T('Edificios: ', 'Buildings: ', 'Prédios: ') + catastro(C.id) : T('Mapa: © colaboradores de OpenStreetMap', 'Map: © OpenStreetMap contributors', 'Mapa: © colaboradores do OpenStreetMap'), legal, maker);
  }
  function city(id, d) {
    const a = (d.ang || 0) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), turn = (q) => [q[0] * c - q[1] * s, q[0] * s + q[1] * c];
    const o = { id, d, B: d.B.map((b) => (good(b) ? b.p.map(turn) : null)), mid: [], paths: INK.map(() => new Path2D()), names: [], street: new Map() };
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    o.B.forEach((p, i) => {
      if (!p) { return; }
      const path = o.paths[i * 7 % INK.length]; let x = 0, y = 0;
      p.forEach((q, j) => { if (j) { path.lineTo(q[0], q[1]); } else { path.moveTo(q[0], q[1]); } x += q[0] / p.length; y += q[1] / p.length; });
      path.closePath(); o.mid[i] = [x, y];
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    });
    const names = STREETS[id] || {};
    (d.K || []).forEach((k, i) => {
      const nm = names[i], b = (k.b || []).filter((n) => o.B[n]);
      if (!nm || !b.length) { return; }
      for (const n of b) { o.street.set(n, nm); }
      o.names.push({ nm, b: b[0], at: turn([(k.x0 + k.x1) / 2, (k.y0 + k.y1) / 2]) });
    });
    o.box = [x0, y0, x1, y1];
    return o;
  }
  const NAMES = 0.55;   // from this zoom on the streets have their names
  function home() {
    const [x0, y0, x1, y1] = C.box, z = Math.min(W / (x1 - x0 + 60), Math.max(H * 0.55, H - 250) / (y1 - y0 + 60));
    // close enough to read the streets, in the middle of those that have a name (a big city as a whole shows none)
    const half = (v) => v.sort((a, b) => a - b)[v.length >> 1], mid = (n) => (SPAIN.test(C.id) ? 0 : half(C.names.length ? C.names.map((s) => s.at[n]) : C.mid.filter(Boolean).map((m) => m[n])));   // a Spanish municipality is measured from its own centre
    const near = Math.max(z * (W < 700 ? 1.5 : 1), NAMES * 1.35);
    // no more empty land at a side than the map needs: a town narrower than the window stays in its middle
    const within = (v, lo, hi, half) => (hi - lo <= half * 2 ? (lo + hi) / 2 : Math.max(lo + half, Math.min(hi - half, v)));
    least = z * 0.7;
    cam = { x: within(mid(0), x0, x1, W / 2 / near), y: within(mid(1), y0, y1, H / 2 / near) + 30 / near, z: near };
  }
  function size() {
    const r = Math.min(2, window.devicePixelRatio || 1); W = window.innerWidth; H = window.innerHeight;
    cv.width = Math.round(W * r); cv.height = Math.round(H * r); cv.ratio = r; draw();
  }
  function draw() { if (!raf) { raf = requestAnimationFrame(paint); } }
  const toMap = (x, y) => [(x - W / 2) / cam.z + cam.x, (y - H / 2) / cam.z + cam.y], toScreen = (p) => [(p[0] - cam.x) * cam.z + W / 2, (p[1] - cam.y) * cam.z + H / 2];
  function paint(now) {
    raf = 0; const r = cv.ratio;
    g.setTransform(r, 0, 0, r, 0, 0); g.fillStyle = '#3a7583'; g.fillRect(0, 0, W, H);
    if (!C) { return; }
    const z = cam.z * r;
    g.setTransform(z, 0, 0, z, (W / 2 - cam.x * cam.z) * r, (H / 2 - cam.y * cam.z + 3) * r); g.fillStyle = '#23505e';
    for (const p of C.paths) { g.fill(p); }   // each house's shadow on the ground
    g.setTransform(z, 0, 0, z, (W / 2 - cam.x * cam.z) * r, (H / 2 - cam.y * cam.z) * r);
    C.paths.forEach((p, i) => { g.fillStyle = INK[i]; g.fill(p); });
    if (picked >= 0) { chosen(now); }
    g.setTransform(r, 0, 0, r, 0, 0);
    if (cam.z > NAMES) { labels(); }
    if (picked >= 0 && pulse < 1) { draw(); }
  }
  function chosen(now) {   // the chosen house in gold; it swells once when it is chosen
    const p = C.B[picked], m = C.mid[picked]; if (!chosen.t0) { chosen.t0 = now; }
    pulse = calm ? 1 : Math.min(1, (now - chosen.t0) / 420); const k = 1 + 0.35 * Math.sin(Math.PI * pulse) * (1 - pulse * 0.5);
    g.beginPath(); p.forEach((q, i) => { const x = m[0] + (q[0] - m[0]) * k, y = m[1] + (q[1] - m[1]) * k; if (i) { g.lineTo(x, y); } else { g.moveTo(x, y); } }); g.closePath();
    g.fillStyle = '#ffc53a'; g.fill(); g.lineJoin = 'round'; g.lineWidth = 3 / cam.z; g.strokeStyle = '#8f4a2e'; g.stroke();
  }
  function labels() {   // street names, none over another
    const put = []; g.font = '600 13px "GK Fredoka", system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = 4; g.strokeStyle = '#fffaf0'; g.fillStyle = '#5a3320';
    const had = new Set();
    for (const n of C.names) {
      const [x, y] = toScreen(n.at); if (x < -60 || x > W + 60 || y < 80 || y > H || had.has(n.nm)) { continue; }
      const w = g.measureText(n.nm).width / 2 + 6;
      if (put.some((q) => Math.abs(q[0] - x) < q[2] + w && Math.abs(q[1] - y) < 20)) { continue; }
      put.push([x, y, w]); had.add(n.nm); g.strokeText(n.nm, x, y); g.fillText(n.nm, x, y);
    }
  }
  const fingers = new Map(); let moved = 0, glide = 0;
  function hold() {
    const [x0, y0, x1, y1] = C.box;
    cam.z = Math.max(least, Math.min(6, cam.z)); cam.x = Math.max(x0, Math.min(x1, cam.x)); cam.y = Math.max(y0, Math.min(y1, cam.y));
  }
  function zoomAt(x, y, k) { const a = toMap(x, y); cam.z = Math.max(least, Math.min(6, cam.z * k)); const b = toMap(x, y); cam.x += a[0] - b[0]; cam.y += a[1] - b[1]; hold(); draw(); }
  cv.addEventListener('pointerdown', (e) => {
    $('q').blur(); shutList();
    if (!C) { return; }
    cancelAnimationFrame(glide); glide = 0;
    if (!fingers.size) { moved = 0; }
    fingers.set(e.pointerId, [e.clientX, e.clientY]); cv.classList.add('drag');
    try { cv.setPointerCapture(e.pointerId); } catch (x) { /* the finger already left */ }
  });
  cv.addEventListener('pointermove', (e) => {
    const was = fingers.get(e.pointerId); if (!was) { return; }
    const other = [...fingers].find(([id]) => id !== e.pointerId), at = [e.clientX, e.clientY];
    moved += Math.hypot(at[0] - was[0], at[1] - was[1]);
    if (other) {
      const o = other[1], a = Math.hypot(was[0] - o[0], was[1] - o[1]), b = Math.hypot(at[0] - o[0], at[1] - o[1]);
      cam.x -= (at[0] - was[0]) / 2 / cam.z; cam.y -= (at[1] - was[1]) / 2 / cam.z; moved += 20;
      if (a > 10) { zoomAt((at[0] + o[0]) / 2, (at[1] + o[1]) / 2, b / a); }
    } else { cam.x -= (at[0] - was[0]) / cam.z; cam.y -= (at[1] - was[1]) / cam.z; }
    hold(); fingers.set(e.pointerId, at); draw();
  });
  function up(e) {
    if (!fingers.delete(e.pointerId)) { return; }
    if (!fingers.size) { cv.classList.remove('drag'); }
    if (e.type === 'pointerup' && !fingers.size && moved < 10) { tap(e.clientX, e.clientY); }
  }
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  cv.addEventListener('wheel', (e) => { if (C) { e.preventDefault(); zoomAt(e.clientX, e.clientY, Math.exp(-Math.max(-80, Math.min(80, e.deltaY)) * 0.004)); } }, { passive: false });
  function inside(p, x, y) {
    let on = false;
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) { if ((p[i][1] > y) !== (p[j][1] > y) && x < (p[j][0] - p[i][0]) * (y - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) { on = !on; } }
    return on;
  }
  function tap(x, y) {
    const [mx, my] = toMap(x, y); let best = -1, near = 30 / cam.z;   // a finger is wide: the closest house within 30 px
    C.B.forEach((p, i) => { if (!p) { return; } if (inside(p, mx, my)) { best = i; near = -1; } else { const d = Math.hypot(C.mid[i][0] - mx, C.mid[i][1] - my); if (d < near) { best = i; near = d; } } });
    if (best >= 0) { choose(best); }
  }
  function flyTo(m, z) {
    const a = { ...cam }, t0 = performance.now(), b = { x: m[0], y: m[1] + 40 / z, z };
    cancelAnimationFrame(glide);
    const step = (now) => {
      const u = calm ? 1 : Math.min(1, Math.max(0, now - t0) / 520), k = u * u * (3 - 2 * u);
      cam = { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z * (b.z / a.z) ** k }; draw(); glide = u < 1 ? requestAnimationFrame(step) : 0;
    };
    glide = requestAnimationFrame(step);
  }

  // ---------------- the card ----------------
  function card(title, text, buttons) {
    const c = $('card'); c.textContent = '';
    c.append(make('h1', '', title)); if (text) { c.append(make('p', '', text)); }
    for (const [label, act, gold] of buttons) { const b = make('button', gold ? 'big gold' : 'big', label); b.type = 'button'; b.onclick = act; c.append(b); }
  }
  const streetAt = (b) => (C && C.street.get(b)) || '';
  const streetOf = (o) => o.home.name || nameIn(o);
  const nameIn = (o) => (info(o.home.city) || !o.home.town ? nameOf(o.home.city) : o.home.town.n[I] || o.home.town.n[0]);
  const mineRow = (k) => row(streetOf(S.g[k]), S.g[k].home.name ? nameIn(S.g[k]) : '', () => reopen(k));
  function mineButtons(but) {   // the giants made before in this browser: the only one, or a list of all
    const l = mineAll().filter((k) => k !== but);
    if (!l.length) { return []; }
    if (l.length === 1) { const s = streetOf(S.g[l[0]]); return [[T('Volver con tu gigante de ' + s, 'Back to your giant from ' + s, 'Voltar ao seu gigante de ' + s), () => reopen(l[0])]]; }
    return [[T('Ver mis otros gigantes', 'See my other giants', 'Ver meus outros gigantes'), () => show(l.map(mineRow))]];
  }
  function cardStart() {
    const n = nameOf(C.id);
    card(T('Elige una calle de ' + n, 'Choose a street in ' + n, 'Escolha uma rua de ' + n),
      T('Toca un edificio. Los de su calle se levantan, forman un gigante y tú le enseñas a andar.', 'Tap a building. The ones on its street stand up as a giant, and you teach it to walk.', 'Toque em um prédio. Os da rua dele se levantam, formam um gigante e você o ensina a andar.'), mineButtons());
  }
  function choose(b, linked) {
    picked = b; chosen.t0 = 0; pulse = 0; flyTo(C.mid[b], Math.max(cam.z, 1.1));
    const s = streetAt(b), n = nameOf(C.id), where = s ? s + ', ' + n : n, y = C.d.B[b].year;
    const mine = S.g[C.id + '.' + b];
    const old = y ? T('Este edificio es de ' + y + '. Los de su calle forman el gigante.', 'This building is from ' + y + '. The ones on its street make the giant.', 'Este prédio é de ' + y + '. Os da rua dele formam o gigante.') : '';
    card(where, linked && !y ? T('Alguien te ha enviado esta calle. Sus edificios se levantan y forman un gigante.', 'Somebody sent you this street. Its buildings stand up as a giant.', 'Alguém enviou esta rua para você. Os prédios dela se levantam e formam um gigante.') : old,
      [[mine ? T('Volver con este gigante', 'Back to this giant', 'Voltar a este gigante') : T('Hacer un gigante con esta calle', 'Make a giant from this street', 'Fazer um gigante com esta rua'), () => open(b), true], ...mineButtons(C.id + '.' + b)]);
    draw();
  }
  function failed(id, then, gone) {   // gone = the server has no such map: trying again would not help
    const again = [T('Probar otra vez', 'Try again', 'Tentar de novo'), () => go(id, then), true];
    const other = [T('Abrir el mapa de ' + nameOf(FIRST), 'Open the map of ' + nameOf(FIRST), 'Abrir o mapa de ' + nameOf(FIRST)), () => go(FIRST), gone];
    card(gone ? T('No tenemos el mapa de ese sitio', 'We do not have the map of that place', 'Não temos o mapa desse lugar') : T('No se ha podido abrir el mapa', 'The map could not be opened', 'Não foi possível abrir o mapa'),
      gone ? T('Busca arriba otra ciudad.', 'Search for another city above.', 'Busque outra cidade acima.') : T('Comprueba tu conexión a internet.', 'Check your internet connection.', 'Verifique sua conexão com a internet.'),
      [...(gone ? [] : [again]), ...(id === FIRST ? [] : [other])]);
  }
  // the address and the title follow the city, so that the browser's own «share» or a bookmark leads to it
  let opened = false;   // the first city keeps the address it was opened with (a link's building, or none at all)
  function address() {
    const start = !opened; opened = true; if (start && first !== c) { return; }
    const n = nameOf(C.id), s = lang === qs.get('lang') ? 'lang=' + lang : '', at = BY.has(C.id) ? C.id + '/' : '';
    document.title = T('Teselo: convierte una calle de ' + n + ' en un gigante', 'Teselo: turn a street in ' + n + ' into a giant', 'Teselo: transforme uma rua de ' + n + ' em um gigante');
    if (start || (history.state && history.state.giant)) { return; }   // this step belongs to an open giant
    const ask = [at ? '' : 'c=' + C.id, s].filter(Boolean).join('&');
    try { history.replaceState(null, '', new URL(at + (ask ? '?' + ask : ''), document.baseURI)); } catch (e) { /* opened from a file */ }
  }
  let asked = 0;
  function go(id, then) {   // open a city; then(): once it is on the screen
    const my = ++asked; shutList(); $('q').value = '';
    if (!C || C.id !== id) { card(info(id) ? T('Abriendo ' + nameOf(id) + '…', 'Opening ' + nameOf(id) + '…', 'Abrindo ' + nameOf(id) + '…') : T('Abriendo el mapa…', 'Opening the map…', 'Abrindo o mapa…'), '', []); }
    mapOf(id).then((d) => {
      if (my !== asked) { return; }
      picked = -1; C = city(id, d); home(); draw(); address(); credits(); cardStart(); if (then) { then(); }
    }).catch((e) => { if (my === asked) { failed(id, then, /^http (400|404|422)$/.test(e && e.message)); } });
  }

  // ---------------- the search: streets of this city, the cities, any town of the server ----------------
  let searchT = 0, wanted = '';
  function shutList() { $('found').hidden = true; clearTimeout(searchT); wanted = ''; }
  function row(name, small, act) { const b = make('button'); b.type = 'button'; b.setAttribute('role', 'option'); b.append(make('span', '', name)); if (small) { b.append(make('small', '', small)); } b.onclick = act; return b; }
  const country = (cc) => { try { return new Intl.DisplayNames([lang], { type: 'region' }).of(cc); } catch (e) { return cc; } };
  function closeName(n, q) { const x = plain(n); if (x === q) { return 0; } if (x.startsWith(q)) { return 1; } return x.includes(q) ? 2 : 3; }   // 3 = not it
  const closeTo = (p, q) => Math.min(...p.n.map((n) => closeName(n, q)));
  const cities = (q) => PLACES.map((p) => [closeTo(p, q), p]).filter((x) => x[0] < 3).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
  const cityRow = (p) => row(p.n[I] || p.n[0], country(p.cc), () => go(p.id));
  function here(q) {
    const out = cities(q).map(cityRow), had = new Set();
    if (C) {
      for (const n of C.names) {
        if (had.has(n.nm) || !plain(n.nm).includes(q)) { continue; }
        had.add(n.nm); out.push(row(n.nm, nameOf(C.id), () => { shutList(); $('q').value = ''; choose(n.b); })); if (had.size > 11) { break; }
      }
    }
    return out;
  }
  function show(rows, line) { const f = $('found'); f.textContent = ''; f.append(...rows); if (line) { f.append(make('p', '', line)); } f.hidden = false; f.scrollTop = 0; }
  function townRow(t) {
    if (BY.has(t.id)) { return cityRow(BY.get(t.id)); }   // one of our cities under its longer name (Santiago de Chile)
    known.set(t.id, { id: t.id, cc: t.cc || '', n: [t.name], ll: [t.lat, t.lon] }); return row(t.name, t.a1 || country(t.cc), () => go(t.id));
  }
  function spainRow(t) {
    known.set(t.id, { id: t.id, cc: 'ES', n: [t.name], ll: null }); return row(t.name, t.prov || country('ES'), () => go(t.id));
  }
  const nothing = () => (C ? T('No encontramos esa calle en ' + nameOf(C.id) + ' ni una ciudad con ese nombre.', 'We found no such street in ' + nameOf(C.id) + ' and no city with that name.', 'Não encontramos essa rua em ' + nameOf(C.id) + ' nem uma cidade com esse nome.')
    : T('No encontramos una ciudad con ese nombre.', 'We found no city with that name.', 'Não encontramos uma cidade com esse nome.'));
  function towns(text, q) {   // the towns the server already has a map of
    const end = (l, line) => { if (wanted === q) { show([...here(q), ...l], line); } };
    const listed = new Set(cities(q).map((p) => p.id));
    const said = new Set(PLACES.map((p) => plain(p.n[0])));   // a city of the game is not offered twice
    const ours = spain().then((s) => s.find(text)).then((l) => l.filter((t) => !said.has(plain(t.name))), () => []);
    ours.then((l) => { if (l.length) { end(l.map(spainRow), T('Buscando más sitios…', 'Searching more places…', 'Buscando mais lugares…')); } });
    Promise.all([server('/v1/city/find', { q: text.slice(0, 40), cc: '' }).catch(() => null), ours]).then(([j, es]) => {
      const had = new Set(es.map((t) => plain(t.name))), l = ((j && j.towns) || []).filter((t) => (BY.has(t.id) ? !listed.has(t.id) : t.ready && TOWN.test(t.id) && !(t.cc === 'ES' && had.has(plain(t.name)))));
      const rows = [...es.map(spainRow), ...l.map(townRow)];
      if (!j && !rows.length) { throw new Error('no answer'); }
      end(rows, here(q).length + rows.length ? '' : nothing());
    }).catch(() => end([], T('No se han podido buscar pueblos. Comprueba tu conexión.', 'Towns could not be searched. Check your connection.', 'Não foi possível buscar cidades. Verifique sua conexão.')));
  }
  function search() {
    const text = $('q').value.trim(), q = plain(text); wanted = q; clearTimeout(searchT);
    if (!q) { if (document.activeElement === $('q')) { show(PLACES.map(cityRow)); } else { shutList(); } return; }
    const rows = here(q); if (q.length < 2) { show([], T('Escribe al menos dos letras.', 'Type at least two letters.', 'Digite pelo menos duas letras.')); return; }
    show(rows, T('Buscando pueblos…', 'Searching towns…', 'Buscando cidades…'));
    searchT = setTimeout(() => towns(text, q), 350);
  }

  // ---------------- the giant's page and what it may ask ----------------
  let frame = null, now = null;   // now = {key, o: the kept record or null, here}
  const llOf = (id) => { const p = info(id); return (p && p.ll) || (now && now.o && now.o.home.city === id && now.o.home.ll) || null; };
  function kmOf(a, b) {
    const p = llOf(a), q = llOf(b), r = Math.PI / 180; if (!p || !q) { return 0; }
    const u = Math.sin((q[0] - p[0]) * r / 2) ** 2 + Math.cos(p[0] * r) * Math.cos(q[0] * r) * Math.sin((q[1] - p[1]) * r / 2) ** 2;
    return Math.round(12742 * Math.asin(Math.sqrt(Math.min(1, u))));
  }
  function kept() {   // this giant's record, made the first time it is needed
    if (!now.o) { now.o = S.g[now.key] = { home: { city: now.here.id, b: now.b, ref: now.ref, name: now.here.street, ll: llOf(now.here.id), town: info(now.here.id) } }; }
    now.o.t = Date.now(); S.last = now.key; return now.o;
  }
  const from = () => { const o = now.o; if (!o) { return now.here.id; } return o.trip && Date.now() >= o.trip.eta ? o.trip.to : o.at || o.home.city; };
  const linkOf = () => 'https://cesio.es/teselo/gigante/' + (BY.has(now.here.id) ? now.here.id + '/?b=' : '?c=' + now.here.id + (now.ref ? '#casa=' : '&b=')) + (now.ref || now.b);
  async function share(canvas, text) {
    count('share');
    const words = text + ' ' + T('Haz el tuyo aquí:', 'Make yours here:', 'Faça o seu aqui:') + ' ' + linkOf();
    const blob = await new Promise((ok) => { canvas.toBlob(ok, 'image/png'); });
    const file = blob && typeof File === 'function' ? new File([blob], 'teselo-gigante.png', { type: 'image/png' }) : null;
    if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], text: words }); return true; } catch (e) { if (e && e.name === 'AbortError') { return true; } }   // they changed their mind: nothing failed
    }
    if (!blob) { return false; }
    const a = make('a'), url = URL.createObjectURL(blob); a.href = url; a.download = 'teselo-gigante.png'; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 20000);
    let copied = false;
    try { await navigator.clipboard.writeText(words); copied = true; } catch (e) { /* no clipboard here: the picture alone */ }
    note(copied ? T('Foto descargada y enlace copiado', 'Picture downloaded and link copied', 'Foto baixada e link copiado') : T('Foto descargada', 'Picture downloaded', 'Foto baixada'));
    return true;
  }
  function hostOf() {
    const css = getComputedStyle($('top')), top = Math.max(0, (Number.parseFloat(css.top) || 16) - 16);
    return {
      lang, edges: { t: top, b: 0, l: 0, r: 0 }, here: now.here,
      places: () => PLACES.filter((p) => p.id !== from()).map((p) => ({ id: p.id, name: nameOf(p.id), km: kmOf(from(), p.id) })).sort((a, b) => (a.km || 1e9) - (b.km || 1e9)),
      place: (id) => mapOf(id).then((d) => ({ id, name: nameOf(id), B: slim(d.B) })),
      trip(id) { const a = from(), km = kmOf(a, id), at = Date.now(), o = kept(); o.trip = { from: a, to: id, at, km, eta: at + Math.min(20, Math.max(1, km / 100)) * HOUR }; store(); return { ...o.trip }; },
      tripNow: () => (now.o && now.o.trip ? { ...now.o.trip } : null),
      tripDone() { const o = now.o; if (o && o.trip) { o.at = o.trip.to; delete o.trip; store(); } },
      credit: SPAIN.test(now.here.id) ? T('Edificios: ', 'Buildings: ', 'Prédios: ') + catastro(now.here.id) : '',
      coins: () => 0,   // no coins and no videos on the web
      offer: () => '', rewarded: (k, cb) => { if (cb) { cb(false); } }, hurry: () => null, left: () => null,
      load: () => (now.o && now.o.page) || null,
      save(o) { const t = JSON.stringify(o); if (!t || t.length > 120000) { return false; } kept().page = JSON.parse(t); return store(); },
      reset() { delete S.g[now.key]; now.o = null; S.last = mineAll()[0] || ''; return store(); },
      sound: () => null, quiet: () => false, track(step) { if (step === 'first10') { count('win'); } }, share,   // win = it walked ten steps alone
      error: (where, e) => { try { console.error('[giant] ' + where, e); } catch (x) { /* no console */ } },
      fail() { close(); note(T('Este navegador no ha podido mostrar el gigante. Prueba con otro navegador.', 'This browser could not show the giant. Try another browser.', 'Este navegador não conseguiu mostrar o gigante. Tente em outro navegador.')); },
      close,
    };
  }
  function open(b) {
    if (frame || !C) { return; }
    const key = C.id + '.' + b; count('play');
    now = { key, b, ref: C.d.B[b].ref || '', o: S.g[key] || null, here: { id: C.id, name: nameOf(C.id), B: slim(C.d.B), k: b, block: C.d.B.slice(0, b).filter(good).length, street: streetAt(b) } };
    if (now.o) { S.last = key; store(); }
    window.GiantHost = hostOf(); shutList();
    card(T('Preparando la calle…', 'Getting the street ready…', 'Preparando a rua…'), '', []);   // seen until the giant's page has loaded; close() writes the next one
    const f = frame = make('iframe', 'frame'); f.title = T('Gigante', 'Giant', 'Gigante'); f.src = 'giant/index.html';
    f.addEventListener('load', () => {
      if (frame !== f) { return; }
      let ok = false; try { ok = typeof f.contentWindow.goBack === 'function'; } catch (e) { ok = false; }   // the browser's own error page
      if (ok) { f.classList.add('in'); f.focus(); return; }
      close(); note(T('No se ha podido abrir el gigante. Comprueba tu conexión a internet.', 'The giant could not be opened. Check your internet connection.', 'Não foi possível abrir o gigante. Verifique sua conexão com a internet.'));
    });
    document.body.append(f); history.pushState({ giant: 1 }, '');
  }
  function reopen(key) {
    const o = S.g[key]; if (!o) { return; }
    if (o.home.town && !info(o.home.city)) { known.set(o.home.city, o.home.town); }
    const start = () => {
      const at = o.home.ref ? C.d.B.findIndex((x) => x.ref === o.home.ref) : -1, b = at >= 0 ? at : o.home.b;   // its number in the list can change, its reference does not
      if (b !== o.home.b) { delete S.g[key]; o.home.b = b; S.g[C.id + '.' + b] = o; }
      choose(b); open(b);
    };
    if (C && C.id === o.home.city) { start(); } else { go(o.home.city, start); }
  }
  function close(byBack) {
    const f = frame; if (!f) { return; }
    frame = null; f.classList.remove('in');
    setTimeout(() => { f.remove(); if (!frame) { window.GiantHost = null; } }, 230);
    if (byBack !== 'back' && history.state && history.state.giant) { history.back(); }
    if (picked >= 0 && C) { after(); } else if (C) { cardStart(); }
  }
  function after() {   // back on the map: the same giant, another street, the game
    const o = S.g[C.id + '.' + picked]; if (!o || !o.page) { picked = -1; cardStart(); draw(); return; }
    const b = picked, away = o.trip && Date.now() < o.trip.eta;
    if (!stored) {
      card(T('Tu gigante no se ha podido guardar', 'Your giant could not be saved', 'Não foi possível salvar seu gigante'), T('Este navegador no deja guardar datos. El gigante se perderá al cerrar la página.', 'This browser does not allow saving. The giant will be lost when you close the page.', 'Este navegador não permite salvar dados. O gigante será perdido ao fechar a página.'),
        [[T('Volver con este gigante', 'Back to this giant', 'Voltar a este gigante'), () => open(b), true]]);
      return;
    }
    card(away ? T('Tu gigante va andando a ' + nameOf(o.trip.to), 'Your giant is walking to ' + nameOf(o.trip.to), 'Seu gigante está andando para ' + nameOf(o.trip.to)) : T('Tu gigante se queda guardado aquí', 'Your giant is kept here', 'Seu gigante fica guardado aqui'),
      T('Si vuelves con este navegador, lo encontrarás. Teselo es un juego gratis de Android donde también puedes hacer gigantes.', 'Come back in this browser and you will find it. Teselo is a free Android game where you can make giants too.', 'Se você voltar neste navegador, vai encontrá-lo. O Teselo é um jogo grátis para Android onde você também pode fazer gigantes.'),
      [[T('Volver con este gigante', 'Back to this giant', 'Voltar a este gigante'), () => open(b), true], [T('Elegir otra calle', 'Choose another street', 'Escolher outra rua'), () => { picked = -1; cardStart(); draw(); }], ...mineButtons(C.id + '.' + b)]);
  }
  window.addEventListener('pageshow', (e) => { if (e.persisted && frame) { location.reload(); } });   // back from another site: the giant's page has let go of its picture
  window.addEventListener('popstate', () => {
    if (!frame) { return; }
    try { frame.contentWindow.goBack(); } catch (e) { close('back'); return; }   // still loading
    if (frame) { history.pushState({ giant: 1 }, ''); }   // it only closed a sheet of its own
  });
  document.addEventListener('visibilitychange', () => { try { if (frame && frame.contentWindow.rest) { frame.contentWindow.rest(document.hidden); } } catch (e) { /* still loading */ } });

  // ---------------- start ----------------
  document.documentElement.lang = lang;
  document.title = T('Teselo: convierte una calle de tu ciudad en un gigante', 'Teselo: turn a street in your city into a giant', 'Teselo: transforme uma rua da sua cidade em um gigante');
  const q = $('q'), get = $('get');
  q.placeholder = T('Ciudad o calle', 'City or street', 'Cidade ou rua'); q.setAttribute('aria-label', T('Busca una ciudad o una calle', 'Search for a city or a street', 'Busque uma cidade ou uma rua'));
  get.textContent = T('Instalar Teselo', 'Install Teselo', 'Instalar Teselo'); get.setAttribute('aria-label', T('Teselo, juego gratis en Google Play', 'Teselo, free game on Google Play', 'Teselo, jogo grátis no Google Play')); get.href = playUrl(); get.addEventListener('click', () => count('install'));
  legal.href = '../privacy.html'; credits();
  q.addEventListener('input', search); q.addEventListener('focus', search);
  q.addEventListener('keydown', (e) => { if (e.key === 'Escape') { shutList(); q.blur(); } if (e.key === 'Enter') { const b = $('found').querySelector('button'); if (b && q.value.trim()) { q.blur(); b.click(); } } });
  window.addEventListener('resize', size); size();
  const c = String(qs.get('c') || document.documentElement.dataset.city || '').toLowerCase(), b = Number.parseInt(qs.get('b'), 10), mine = S.g[S.last];
  if (history.state && history.state.giant) { history.back(); }   // reloaded with the giant open: its step in the history is no longer needed
  const first = BY.has(c) || TOWN.test(c) ? c : (mine && mine.home && mine.home.city) || FIRST;
  if (mine && mine.home && mine.home.town && !BY.has(mine.home.city)) { known.set(mine.home.city, mine.home.town); }
  function linked() {   // -> the building of the link, or -1
    if (first !== c) { return -1; }
    if (casa) { return C.d.B.findIndex((x) => x.ref === casa); }
    const n = Number.parseInt(qs.get('g'), 10); if (n >= 0) { let left = n; return C.d.B.findIndex((x) => good(x) && left-- === 0); }
    return b >= 0 && C.B[b] ? b : -1;
  }
  go(first, () => { const at = linked(); if (at >= 0) { choose(at, true); } });
  if (document.fonts && document.fonts.load) { document.fonts.load('600 13px "GK Fredoka"').then(draw, () => null); }
  count('open');
})();
