/* Teselo 1.5.0 «Ciudad» — mundo/towns.js (S9): any town on the map as a city board («Tu pueblo»).
   The server (gamekit-api app/city_gen.py) finds the town in GeoNames, builds its blocks from OpenStreetMap once and
   keeps them; this file searches, asks for a build, shows its progress, and caches up to KEEP towns on the phone
   (IndexedDB, else nothing: the network copy is cached forever). Ids 'g<geonameid>'; once loaded a town is a city like
   the others (window.CITY_DATA[id], M.setCity), so ownership, guardians and the war work by id.
   API (S6's picker calls it, see cities.js): M.towns = {search(q) -> Promise<[{id, gid, name, admin, cc, n, ready, pop}]>,
   gen(gid, onPct) -> Promise<id>, load(id, then, {name}), stop(), learn(id, name), name(id), has(id), list(), credit}.
   1.7.0: + data(id) -> Promise<data>, a town's map without opening it (the giant's street), this phone's copy first.
   Offline: only cached towns open. Data: © OpenStreetMap contributors (ODbL); prebuilt towns: Overture Maps;
   names: GeoNames (CC BY 4.0). */
(function () {
  'use strict';
  const M = window.M;
  M.loaded.push('towns');
  const KEEP = 4, MAX_CHARS = 700000, POLL_MS = 2500, POLL_MAX_MS = 6 * 60 * 1000;
  const TOWN = /^g\d{1,11}$/;
  const T = (es, en, pt) => M.T(es, en, pt);
  const credit = '© OpenStreetMap contributors · Overture Maps Foundation · GeoNames';
  const mem = {};   // id -> data, this session
  const ASK_MORE = 864e5;   // a town whose missing houses the server does not know yet: asked again after a day
  const MAPS = 3;           // this phone knows the towns made again (gamekit-api app/city_grown.py ASKS): it asks for the newest map. 1.8.x said 2
  const int = (v) => (Number.isFinite(+v) ? Math.trunc(+v) : 0);

  // ---------------- the index of my towns: sv.towns = {idx: {id: {name, cc, n, at}}} ----------------
  function idx() {
    const sv = M.sv || {};
    if (!sv.towns || typeof sv.towns !== 'object') sv.towns = { idx: {} };
    if (!sv.towns.idx) sv.towns.idx = {};
    return sv.towns.idx;
  }
  function note(id, d) {
    const x = idx();
    x[id] = { name: String(d.name || name(id)).slice(0, 80), cc: String(d.cc || '').slice(0, 2), n: int(d.n), at: Date.now() };
    const giant = (k) => !!(M.giant && M.giant.needs && M.giant.needs(k));   // the giant's own street is there: that map stays
    const old = Object.keys(x).filter((k) => k !== id && k !== (M.sv && M.sv.city) && !giant(k)).sort((a, b) => x[a].at - x[b].at);
    while (Object.keys(x).length > KEEP && old.length) { const k = old.shift(); delete x[k]; idbDel(k); }
    if (M.saveSoon) M.saveSoon();
  }
  // names seen this session (a search, the server's rankings and reports): a town this phone never opened still has one
  const seen = new Map();
  function learn(id, nm) { if (TOWN.test(String(id)) && nm) seen.set(String(id), String(nm).slice(0, 80)); }
  const name = (id) => { const t = idx()[id]; return (t && t.name) || (mem[id] && mem[id].name) || seen.get(id) || ''; };

  // ---------------- IndexedDB (one store, key = town id, value = the JSON text) ----------------
  let dbp = null;
  function db() {
    if (dbp) return dbp;
    dbp = window.TzEnds.store('teselo_towns', 1, (d) => { d.createObjectStore('c'); }, 'towns');
    dbp.catch(() => { dbp = null; });
    return dbp;
  }
  function txDone(d, mode, fn, ok, no) {
    const tx = d.transaction('c', mode), req = fn(tx.objectStore('c'));
    tx.oncomplete = () => ok(req && req.result);
    tx.onerror = () => no(tx.error);
    tx.onabort = () => no(tx.error);
  }
  function store(mode, fn) {
    return db().then((d) => window.TzEnds.wait(new Promise((ok, no) => txDone(d, mode, fn, ok, no)), 8000, () => { dbp = null; throw new Error('store late'); }, 'towns'));
  }
  const idbGet = (id) => store('readonly', (s) => s.get(id)).catch(() => null);
  const idbPut = (id, txt) => store('readwrite', (s) => s.put(txt, id)).catch(() => null);
  function idbDel(id) { store('readwrite', (s) => s.delete(id)).catch(() => null); }

  // ---------------- server ----------------
  function call(method, path, body) {
    if (!M.call) return Promise.reject(new Error('offline'));
    return Promise.resolve(M.call(method, path, body));
  }
  function search(q) {   // every name it finds is remembered: load() can say it at once
    q = String(q || '').trim().slice(0, 40);
    if (q.length < 2) return Promise.resolve([]);
    return call('GET', '/v1/city/find', { q, cc: M.cc || '' }).then((j) => (j && j.towns ? j.towns : []).map((t) => ({
      id: t.id, gid: t.gid, name: t.name, admin: t.a1 || '', cc: t.cc || '', n: t.ready ? t.n || '' : '', ready: !!t.ready, pop: int(t.pop),
    }))).then((l) => { l.forEach((t) => learn(t.id, t.name)); return l; });
  }
  const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
  function poll(job, onPct, t0) {
    return call('GET', '/v1/city/job/' + job, {}).then((j) => {
      if (onPct) onPct(int(j.pct), int(j.ahead), j.state);
      if (j.state === 'done') return j.id;
      if (j.state === 'small' || j.state === 'fail' || j.state === 'wait') throw Object.assign(new Error(j.state), { why: j.state });
      if (Date.now() - t0 > POLL_MAX_MS) throw Object.assign(new Error('slow'), { why: 'slow' });
      return sleep(POLL_MS).then(() => poll(job, onPct, t0));
    }, (e) => {
      if (Date.now() - t0 > POLL_MAX_MS || (e && e.status === 404)) throw Object.assign(new Error('lost'), { why: 'fail' });
      return sleep(POLL_MS * 2).then(() => poll(job, onPct, t0));   // a dropped poll: the job goes on on the server
    });
  }
  // -> Promise<id>; rejects with e.why = 'cap' | 'busy' | 'small' | 'fail' | 'slow' | 'offline'
  function gen(gid, onPct) {
    return call('POST', '/v1/city/gen', { gid: +gid }).then((j) => {
      if (!j || !j.ok) throw Object.assign(new Error('refused'), { why: j && j.cap ? 'cap' : 'busy' });
      if (onPct) onPct(int(j.pct), int(j.ahead), j.state);
      if (j.state === 'done') return j.id;
      if (j.state === 'small' || j.state === 'fail' || j.state === 'wait') throw Object.assign(new Error(j.state), { why: j.state });
      return poll(j.job, onPct, Date.now());
    }, (e) => { throw Object.assign(e || new Error('offline'), { why: e && e.why ? e.why : 'offline' }); });
  }
  const notBuilt = (e) => e && e.status === 404;
  function fetchData(id) {
    return call('GET', '/v1/city/data/' + id, { v: MAPS }).then((d) => {
      if (!d || !d.K || !d.B) throw Object.assign(new Error('bad data'), { why: 'fail' });
      return more(id, d);
    });
  }
  /* a town built before 1.9.0 lacks its houses round a courtyard. The town never changes (its block numbers are in saves): those houses come
     apart and stay in this phone's copy as d.h, which houses.js puts in as k.more. d.ha = when the server last had no answer. Never fails */
  function more(id, d) {
    if (int(d.v) >= 2 || d.h || Date.now() - (d.ha || 0) < ASK_MORE) return Promise.resolve(d);   // made since 1.9.0: it has them all
    return call('GET', '/v1/city/more/' + id, {}).then((j) => {
      if (j && Array.isArray(j.h)) d.h = j.h; else d.ha = Date.now();
      return d;
    }).catch(() => d);
  }
  // an old copy opens at once, as it is; its missing houses are asked for behind it and are there the next time it opens
  function later(id, d) {
    renew(id, d).then((done) => { if (!done) houses(id, d); });
  }
  /* a town made before with too few blocks is made again on the server (Sagunto had 10): the new map has all of the old one with the same
     numbers, and more. Asked for once a day behind the game; it is there the next time the town opens. -> true when it has come */
  function renew(id, d) {
    if (Date.now() - (d.va || 0) < ASK_MORE) return Promise.resolve(false);
    return call('GET', '/v1/city/ver/' + id, {}).then((j) => {
      d.va = Date.now();
      if (int(j && j.v) <= (int(d.v) || 1)) { keep(id, d); return false; }
      return fetchData(id).then((x) => { const ok = same(d, x); if (ok) { x.va = Date.now(); keep(id, x); } return ok; });
    }).catch(() => false);
  }
  // every block that could be played is where it was, with the same number: my blocks are saved by it
  function same(d, x) {
    return x.K.length >= d.K.length && d.K.every((k, i) => !k.pc || (!!x.K[i].pc && x.K[i].x0 === k.x0 && x.K[i].y0 === k.y0 && x.K[i].cells.length === k.cells.length));
  }
  function houses(id, d) {
    if (int(d.v) >= 2 || d.h || Date.now() - (d.ha || 0) < ASK_MORE) return;
    more(id, d).then(() => { if (d.h || d.ha) keep(id, d); });
  }

  // ---------------- the progress sheet ----------------
  const WHY = {
    cap: () => T('Hoy ya has creado 5 pueblos. Mañana puedes crear más.', 'You made 5 towns today. More tomorrow.', 'Hoje você já criou 5 cidades. Amanhã tem mais.'),
    busy: () => T('Ahora hay mucha cola. Prueba en un rato.', 'The queue is full right now. Try again soon.', 'A fila está cheia agora. Tente daqui a pouco.'),
    small: (n) => T(n + ' tiene muy pocas manzanas para jugar.', n + ' has too few blocks to play.', n + ' tem poucos quarteirões para jogar.'),
    wait: (n) => T('Ahora no se puede crear ' + n + '. Vuelve en un rato.', n + ' cannot be made right now. Come back in a while.', 'Agora não dá para criar ' + n + '. Volte daqui a pouco.'),
    slow: () => T('Está tardando mucho. Vuelve a probar en un rato.', 'This is taking long. Try again in a while.', 'Está demorando. Tente de novo daqui a pouco.'),
    fail: () => T('No se ha podido crear. Prueba otra vez.', 'Could not build it. Try again.', 'Não foi possível criar. Tente de novo.'),
    offline: () => T('Sin conexión', 'No connection', 'Sem conexão'),
  };
  let shown = null;   // the progress sheet's own state {id, el, pct, shown, ahead, timer, real}; el = null once it was closed
  function sheetHtml(nm, words) {
    return `<h2>${M.esc(nm)}</h2><div class="tw-pg"><p class="tw-msg">${M.esc(words)}</p>` +
      '<div class="tw-bar"><i class="tw-fill"></i></div><p class="tw-q"></p>' +
      `<p class="tw-cr">${M.esc(credit)}</p></div>`;
  }
  const BUILDING = () => T('Creando las calles de tu pueblo…', 'Making the streets of your town…', 'Criando as ruas da sua cidade…');
  const OPENING = () => T('Abriendo su mapa…', 'Opening its map…', 'Abrindo o mapa…');
  function paint(s) {
    if (!s.el) return;
    if (s.real) s.shown = Math.min(Math.max(s.shown + 0.6, s.pct), Math.max(s.pct + 14, 4), 99);   // creeps between the server's steps
    else s.shown += (92 - s.shown) * 0.09;                                                          // a download: no steps to tell
    const f = s.el.querySelector('.tw-fill'), q = s.el.querySelector('.tw-q');
    if (f) f.style.transform = 'scaleX(' + (s.shown / 100).toFixed(3) + ')';
    if (!q || !s.real) return;
    q.textContent = s.ahead > 0 ? T('Pueblos que van antes que el tuyo: ' + s.ahead, 'Towns before yours: ' + s.ahead, 'Cidades antes da sua: ' + s.ahead) : Math.round(s.shown) + ' %';
  }
  function openProgress(id, nm, real) {
    const s = { id, pct: 0, shown: 0, ahead: 0, real, el: null, timer: 0 };
    s.el = M.sheet(sheetHtml(nm, real ? BUILDING() : OPENING()), [[M.esc(T('Seguir jugando', 'Keep playing', 'Continuar jogando')), 'w']], { cls: 'tw-sheet' });
    s.timer = setInterval(() => paint(s), 400);
    const off = M.on('sheet:close', () => { clearInterval(s.timer); s.el = null; off(); });
    shown = s;
    paint(s);
    return s;
  }
  // -> true when the player was still looking at it
  function closeProgress(s) {
    if (!s) return false;
    if (shown === s) shown = null;
    clearInterval(s.timer);
    const open = !!s.el;
    if (open && M.closeSheet) M.closeSheet();
    return open;
  }

  // ---------------- open a town ----------------
  // the latest city asked for (any city: cities.js calls stop() before it opens one of its own): an older answer never
  // moves the player
  let ask = 0;
  const duelOn = () => !!(M.duel && M.duel.active && M.duel.active());
  // may the city change now? only from the map: a duel in play belongs to a block of the city it started in
  const onMap = () => !M.C || (!duelOn() && (M.scene === 'map' || (M.scene === 'sheet' && M.under === 'map')));
  function use(id, d, then) {
    if (M.cities && M.cities.clean) M.cities.clean(d);
    (window.CITY_DATA || (window.CITY_DATA = {}))[id] = d;
    mem[id] = d;
    note(id, d);
    if (M.setCity && M.setCity(id, d) === false) return;
    if (then) then(id);
  }
  function keep(id, d) {
    const txt = JSON.stringify(d);
    if (txt.length <= MAX_CHARS) idbPut(id, txt);
  }
  function cached(id) {
    if (mem[id]) return Promise.resolve(mem[id]);
    return idbGet(id).then((txt) => { try { return txt ? JSON.parse(txt) : null; } catch (e) { return null; } });
  }
  // a town's data without going there (giant.js): this phone's copy first, so it opens without a connection. One that had to
  // be downloaded is kept: only the giant asks, for the town of its own street
  function data(id) {
    return cached(id).then((d) => {
      if (d && d.B) return d;
      return fetchData(id).then((x) => {
        if (M.cities && M.cities.clean) M.cities.clean(x);
        mem[id] = x;
        keep(id, x);
        note(id, x);
        return x;
      });
    });
  }
  function failed(why, nm) {
    if (M.toast) M.toast((WHY[why] || WHY.fail)(nm || T('Este pueblo', 'This town', 'Esta cidade')), 3200);
    if (!M.C && M.cities && M.cities.load && M.cities.def) M.cities.load(M.cities.def(M.cc));   // first open: any city rather than none
  }
  // «ready» waits for the map: never over a duel, and after whatever sheet is open
  function offer(id, nm, d, then) {
    if (M.sv && M.sv.city === id) return;
    if (!onMap()) {
      const off = M.on('scene', () => { if (onMap()) { off(); setTimeout(() => offer(id, nm, d, then), 900); } });
      return;
    }
    const go = () => { ask++; if (onMap()) use(id, d, then); else offer(id, nm, d, then); };
    M.sheet(`<h2>${M.esc(nm)}</h2><p>${M.esc(T('Tu pueblo ya está listo.', 'Your town is ready.', 'Sua cidade está pronta.'))}</p>`,
      [[M.esc(T('Ir', 'Go', 'Ir')), 'g', go], [M.esc(T('Luego', 'Later', 'Depois')), 'w']], { queue: true });
  }
  // the data is here: straight in while the player is still waiting for it on the map, else it is kept and offered
  function arrived(my, id, nm, d, then, s) {
    const waited = closeProgress(s);
    if (my === ask && onMap() && (s ? waited : M.scene !== 'sheet')) { use(id, d, then); return; }
    offer(id, nm, d, then);
  }
  function build(my, id, then, nm) {
    const s = openProgress(id, nm, true);
    gen(id.slice(1), (pct, ahead) => { s.pct = pct; s.ahead = ahead; }).then(fetchData).then((d) => {
      keep(id, d);
      arrived(my, id, d.name || nm, d, then, s);
    }, (e) => {
      closeProgress(s);
      failed(e && e.why, nm);
    });
  }
  function download(my, id, then, nm) {
    let s = null;
    // slower than a blink: say whose map is on its way
    const t = setTimeout(() => { if (my === ask && M.C && M.scene === 'map' && !duelOn()) s = openProgress(id, nm, false); }, 300);
    fetchData(id).then((x) => {
      clearTimeout(t);
      keep(id, x);
      mem[id] = x;
      arrived(my, id, x.name || nm, x, then, s);
    }, (e) => {
      clearTimeout(t);
      const waited = closeProgress(s);
      if (my !== ask) return;
      if (!notBuilt(e)) failed(e && e.why ? e.why : 'offline', nm);
      else if (onMap() && (waited || !s)) build(my, id, then, nm);
    });
  }
  function load(id, then, hint) {
    if (!TOWN.test(String(id))) { failed('fail'); return; }
    const my = ++ask;
    if (hint && hint.name) learn(id, hint.name);
    const nm = name(id) || T('Tu pueblo', 'Your town', 'Sua cidade');
    cached(id).then((d) => {
      if (d && d.K) later(id, d);
      if (my !== ask) return;
      if (!d || !d.K) download(my, id, then, nm);
      else if (onMap()) use(id, d, then);
      else offer(id, nm, d, then);
    });
  }

  M.towns = {
    search, gen, load, data, name, learn, credit,
    stop: () => { ask++; },
    has: (id) => TOWN.test(String(id)),
    list: () => { const x = idx(); return Object.keys(x).sort((a, b) => x[b].at - x[a].at).map((id) => ({ id, ...x[id] })); },
  };
})();
