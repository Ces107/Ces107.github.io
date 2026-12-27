// Teselo 1.6.3: the giant made of your street. The page itself is ../giant/ (its own frame over the city); this file is the
// way in and what the page may ask of the game (window.GiantHost): the city's real buildings, the other cities, the
// journey, coins, sharing. The contract: plusUltra/state/bigidea/round-1/BUILD-GIANT.md. HQ: city.giant = false takes it out,
// city.giantCoins = the most coins a day, city.giantAds.arrive / .coins = false takes that video out.
// 1.7.0: a copy of it travels in the game's save (copies(), core.js keep, ui.js City.keep). Videos, for the page:
//   offer(kind) -> '' (no button) | 'ad' (a video, wear ▶) | 'now' («Sin esperas»: at once, no video), kind = 'arrive' (the
//     journey ends now) | 'coins' (the coins of the last arrival once more; extra() = how many). Ask it when a button is drawn
//   rewarded(kind, cb): cb(ok, coins); the reward is stored before cb runs, and also if the page was closed meanwhile
//   hurry() -> the journey as it stands ({from, to, at, eta, km} | null): after a paid 'arrive' its eta has passed
//   left(): the player leaves an arrival or the page: the city's usual break -> Promise<an ad was shown>
(function () {
  'use strict';
  const M = window.M;
  if (!M) return;
  M.loaded.push('giant');
  const T = M.T, KEY = 'tz_city_giant', APART = 'tz_city_giants', HOUR = 36e5, MAX = 120000;
  const LL = { valencia: [39.47, -0.38], madrid: [40.42, -3.7], barcelona: [41.39, 2.17], sevilla: [37.39, -5.99], zaragoza: [41.65, -0.89], malaga: [36.72, -4.42],
    murcia: [37.98, -1.13], palma: [39.57, 2.65], laspalmas: [28.12, -15.43], bilbao: [43.26, -2.93], alicante: [38.35, -0.48], cordoba: [37.89, -4.78],
    valladolid: [41.65, -4.72], vigo: [42.24, -8.72], gijon: [43.54, -5.66], acoruna: [43.37, -8.4], granada: [37.18, -3.6], sansebastian: [43.32, -1.98],
    pamplona: [42.82, -1.64], santander: [43.46, -3.81], salamanca: [40.97, -5.66], mexico: [19.43, -99.13], guadalajara: [20.67, -103.35], monterrey: [25.67, -100.31],
    puebla: [19.04, -98.2], merida: [20.97, -89.62], queretaro: [20.59, -100.39], bogota: [4.6, -74.08], medellin: [6.25, -75.57], cali: [3.45, -76.53],
    barranquilla: [10.98, -74.79], lima: [-12.05, -77.04], santiago: [-33.44, -70.65], buenosaires: [-34.6, -58.38], cordobaar: [-31.42, -64.18], rosario: [-32.95, -60.64],
    mendoza: [-32.89, -68.84], laplata: [-34.92, -57.95], mardelplata: [-38, -57.55], tucuman: [-26.83, -65.2], montevideo: [-34.9, -56.19], quito: [-0.22, -78.51],
    caracas: [10.5, -66.91], lahabana: [23.14, -82.38], asuncion: [-25.28, -57.63], sanjose: [9.93, -84.08], guatemala: [14.64, -90.51], lapaz: [-16.5, -68.15],
    santodomingo: [18.47, -69.89], saopaulo: [-23.55, -46.63], riodejaneiro: [-22.91, -43.18], belohorizonte: [-19.92, -43.94], salvador: [-12.97, -38.5], fortaleza: [-3.73, -38.53],
    recife: [-8.05, -34.88], portoalegre: [-30.03, -51.23], curitiba: [-25.43, -49.27], manaus: [-3.13, -60.02], lisboa: [38.71, -9.14], porto: [41.15, -8.61] };   // lat, lon of the centres
  const cfg = (k, d) => (M.B && M.B.cfg ? M.B.cfg(k, d) : d);
  const on = () => cfg('city.giant', true) !== false && M.ftue && M.ftue.step === 'done';
  function track(step, n) {
    try { if (M.B && M.B.track) M.B.track('giant', { k: String(step).slice(0, 32), n: Math.round(Number(n)) || 0, city: M.sv.city || '' }); } catch (e) { M.report('giant track', e); }
  }

  // ---------------- what this phone keeps: { home: {city, block, name}, page: the page's own save, trip, at, paid: {day, n},
  // again: {n, at} the last arrival's coins, owe: [{key, n, why}] coins on their way to the wallet, t: last change, pid + who: whose it is } ----------------
  function read(k) {
    let o;
    try { o = JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { o = null; }   // broken: as if there were none
    return o && typeof o === 'object' ? o : null;
  }
  function put(k, o) {
    try { localStorage.setItem(k, JSON.stringify(o)); return true; } catch (e) { M.report('giant save', e); return false; }
  }
  function forget() {
    try { localStorage.removeItem(KEY); } catch (e) { M.report('giant save', e); }
  }
  // another account's giant stays on this phone, apart, until that account is back (the last three)
  function setApart(o) {
    const all = read(APART) || {};
    all[o.pid] = o;
    for (const id of Object.keys(all).sort((a, b) => (all[b].t || 0) - (all[a].t || 0)).slice(3)) delete all[id];
    put(APART, all);
  }
  // the phone's giant, if it is this player's. It follows the city (core.js pick): its pid travels with the city's save
  function ours(kept) {
    const o = read(KEY), sv = M.sv;
    if (!o || !o.pid || o.pid === sv.pid) return o;
    if (kept && kept.pid) { setApart(o); return null; }        // another account came with its own city
    return o.who && sv.who && o.who !== sv.who ? null : o;     // a new start: the giant goes, as the city did
  }
  // two copies of one player: what was paid in either stays paid
  function paidToo(a, b) {
    const same = a.home && b.home && a.home.city === b.home.city && a.home.block === b.home.block;
    if (same && a.page && b.page) a.page.paid = [...new Set([...(a.page.paid || []), ...(b.page.paid || [])])];
    if (b.paid && (!a.paid || b.paid.day > a.paid.day)) a.paid = b.paid;
    else if (b.paid && b.paid.day === a.paid.day) a.paid.n = Math.max(a.paid.n, b.paid.n);
    const has = new Set((a.owe || []).map((x) => x.key)), more = (b.owe || []).filter((x) => !has.has(x.key));
    if (more.length) a.owe = [...(a.owe || []), ...more];
  }
  // the giant to go on with: the newest of the phone's, the one set apart and the one that came with the save
  function begin() {
    const B = M.B, pid = M.sv.pid, own = ours(B && B.kept ? B.kept() : null), all = read(APART), back = all && all[pid];
    const saved = B && B.keptGiant ? B.keptGiant() : null, cloud = saved && (!saved.pid || saved.pid === pid) ? JSON.parse(JSON.stringify(saved)) : null;
    const l = [own, back, cloud].filter(Boolean).sort((a, b) => (b.t || 0) - (a.t || 0)), o = l[0] || {};
    for (const b of l.slice(1)) paidToo(o, b);
    o.pid = pid;
    if (M.sv.who) o.who = M.sv.who;
    if (o.home && !o.t) o.t = 1;   // made before 1.7.0
    if (!l.length) forget();
    else if (put(KEY, o) && back) { delete all[pid]; put(APART, all); }
    return o;
  }
  const S = begin();
  function store() {
    S.t = Math.max(Date.now(), (S.t || 0) + 1);
    S.pid = M.sv.pid;
    if (M.sv.who) S.who = M.sv.who;
    return put(KEY, S);
  }
  // for the game's save, best first: the whole of it (4 to 12 KB), or without most of its diary; a deleted giant is a few words
  // that say so, or an older copy would bring it back. null = there was never one
  function copies() {
    if (!S.t) return null;
    if (!S.home) return [{ pid: S.pid, who: S.who, t: S.t, paid: S.paid, owe: S.owe }];
    const p = S.page;
    return p && Array.isArray(p.log) ? [S, { ...S, page: { ...p, log: p.log.slice(-4) } }] : [S];
  }
  // a town made on the server that the giant needs (towns.js keeps its map on this phone)
  const needs = (id) => (!!S.home && S.home.city === id) || S.at === id || (!!S.trip && S.trip.to === id);

  // ---------------- cities and the journey ----------------
  const llOf = (id) => LL[id] || (S.home && S.home.city === id && S.home.ll) || (M.C && M.sv.city === id && M.C.ll) || (((window.CITY_DATA || {})[id] || {}).ll) || null;
  function kmOf(a, b) {
    const p = llOf(a), q = llOf(b), r = Math.PI / 180;
    if (!p || !q) return 0;
    const u = Math.sin((q[0] - p[0]) * r / 2) ** 2 + Math.cos(p[0] * r) * Math.cos(q[0] * r) * Math.sin((q[1] - p[1]) * r / 2) ** 2;
    return Math.round(12742 * Math.asin(Math.sqrt(Math.min(1, u))));
  }
  const good = (b) => !!(b && b.p && b.p.length > 3 && !b.more);   // more: put in by houses.js after the city's own
  const slim = (B) => (B || []).filter(good).map((b) => ({ h: b.h, p: b.p }));
  const slimAt = (B, i) => B.slice(0, i).filter(good).length;   // where building i stands in slim(B)
  const from = () => (S.trip && Date.now() >= S.trip.eta ? S.trip.to : S.at || (S.home && S.home.city) || M.sv.city);
  function places() {
    const a = from();
    return Object.keys(LL).filter((id) => id !== a && M.cities.has(id)).map((id) => ({ id, name: M.cities.name(id), km: kmOf(a, id) })).sort((x, y) => (x.km || 1e9) - (y.km || 1e9));
  }
  function place(id) {
    return new Promise((ok, no) => {
      setTimeout(() => no(new Error('timeout')), 12000);
      if (id === M.sv.city && M.C) { ok({ id, name: M.cities.name(id), B: slim(M.C.B) }); return; }
      const give = (d) => ok({ id, name: M.cities.name(id), B: slim(d.B) });
      if (LL[id]) M.cities.data(id, give, () => no(new Error('no data')));
      else M.towns.data(id).then(give).catch(no);   // this phone's copy first: it opens without a connection
    });
  }
  // 100 km an hour, one hour at least and twenty at most: it arrives the same day or the next
  function trip(id) {
    const a = from(), km = kmOf(a, id), at = Date.now();
    S.trip = { from: a, to: id, at, km, eta: at + Math.min(20, Math.max(1, km / 100)) * HOUR };
    delete S.again;
    store();
    notice();
    track('trip', km);
    stretch();
    return { ...S.trip };
  }
  const tripNow = () => (S.trip ? { ...S.trip } : null);
  // the notice of its arrival, where the game plans its reminders (ui.js cityNoteSource): the journey's end as it stands now
  function notice() {
    const t = S.trip, way = !!t && t.eta > Date.now(), nm = way ? M.cities.name(t.to) : '';
    M.badge({ trip: way ? { at: t.eta, who: S.who || '', es: 'El gigante que hiciste con tu calle ha llegado a ' + nm, en: 'The giant you made from your street has arrived in ' + nm, pt: 'O gigante que você fez com a sua rua chegou a ' + nm } : null });
  }
  function tripDone() {
    if (S.trip) { S.at = S.trip.to; S.again = { n: 0, at: Date.now() }; stretch(); }
    delete S.trip;
    store();
    notice();
    dot();
  }
  function coins(n) {
    const d = M.today(), most = Number(cfg('city.giantCoins', 150)) || 0;
    if (S.paid && S.paid.day > d) return 0;   // the phone's date went back: that day's coins are paid already (as TzLab.coins)
    if (!S.paid || S.paid.day !== d) S.paid = { day: d, n: 0 };
    const c = Math.max(0, Math.min(Math.floor(Number(n)) || 0, most - S.paid.n));
    if (!c) return 0;
    S.paid.n += c;
    if (S.again && !S.again.n && Date.now() - S.again.at < 5000) S.again.n = c;   // the page pays an arrival right after tripDone()
    pay(c, 'giant');
    return c;
  }
  // coins: written down here first, then into the wallet with their key in one write (ui.js giantPay). A phone that dies in
  // the middle pays them on the next start, once
  function pay(n, why, key) {
    S.owe = [...(S.owe || []), { key: key || Date.now().toString(36) + Math.random().toString(36).slice(2, 8), n, why }];
    store();
    settle();
  }
  function settle() {
    const l = S.owe || [], B = M.B;
    if (!l.length) return;
    try {
      for (const o of l) {
        if (B && B.giantPay) {
          B.giantPay(o.key, o.n, o.why);
          M.emit('coins', { n: o.n, why: o.why, total: M.coins() });
        } else M.grant(o.n, o.why);
      }
    } catch (e) { M.report('giant coins', e); return; }   // they wait here for the next time: a key already paid is not paid again
    delete S.owe;
    store();
  }

  // ---------------- videos: the city's own way (money.js, ui.js City.rewarded): its caps, «Sin esperas», its words without an ad ----------------
  const PLACE = { arrive: 'giant_arrive', coins: 'giant_coins' }, SOON = 120000;   // no video for the last two minutes of a journey
  // the arrival's key: its second coins are paid once, here or by the game at its start when the video was cut off (ui.js)
  const againKey = () => 'again' + S.again.at;
  const extra = () => (S.again && S.again.n && !(M.B && M.B.giantPaid && M.B.giantPaid(againKey())) ? S.again.n : 0);
  function canGive(k) {
    if (k === 'arrive') return !!S.trip && S.trip.eta - Date.now() > SOON;
    return k === 'coins' && extra() > 0;
  }
  function offer(kind) {
    const k = String(kind);
    if (!canGive(k) || cfg('city.giantAds.' + k, true) === false || !M.money || !M.money.rwOk(PLACE[k])) return '';
    return M.money.adsInfo().instant ? 'now' : 'ad';
  }
  // the reward, on disk before anybody hears of it -> the coins given
  function earn(k) {
    if (k === 'arrive') {
      if (!S.trip) return 0;
      S.trip.eta = Math.max(S.trip.at + 1, Math.min(S.trip.eta, Date.now()));
      store();
      notice();
      dot();
      return 0;
    }
    const n = extra();
    if (!n) return 0;
    const key = againKey();
    delete S.again;   // in the same write as the coins: once
    pay(n, 'giant_x2', key);
    return n;
  }
  let busyTo = 0, sayT = 0;
  // the city's own line («no ads»), over the page that covers the city
  function over() {
    document.body.classList.add('gg-say');
    clearTimeout(sayT);
    sayT = setTimeout(() => document.body.classList.remove('gg-say'), 2600);
  }
  function rewarded(kind, cb) {
    const k = String(kind), f = frame;
    const end = (ok, n) => {
      if (frame !== f || typeof cb !== 'function') return;
      try { cb(ok, n); } catch (e) { M.report('giant reward', e); }
    };
    if (Date.now() < busyTo) { end(false, 0); return; }   // a second tap while the first one waits for its video
    if (!offer(k)) {
      over();
      M.toast(T('Ahora no hay anuncios', 'No ads right now', 'Sem anúncios agora'), 2200);
      end(false, 0);
      return;
    }
    busyTo = Date.now() + 120000;
    let once = false;
    const got = (ok) => {
      if (once) return;
      once = true;
      busyTo = 0;
      const n = ok ? earn(k) : 0;
      if (!ok) over();
      track((ok ? 'rw_' : 'rwno_') + k, n);
      end(!!ok, n);
    };
    // what it pays if the app dies under the video: these coins, or the end of this journey (arriveOwed)
    const promise = k === 'coins' ? { g: 1, n: extra(), a: S.again.at } : { g: 1, t: S.trip.at };
    try { M.B.rewarded(got, 'city_' + PLACE[k], promise); } catch (e) { M.report('giant reward', e); got(false); }
  }
  // the app died under the video that ended a journey: it ends now, if it is still that one
  function arriveOwed(pr) {
    if (!S.trip || S.trip.at !== pr.t || S.trip.eta <= Date.now()) return false;
    earn('arrive');
    const c = M.cities.name(S.trip.to);
    M.toast(T('Tu premio del vídeo que se cortó: tu gigante ya ha llegado a ' + c, 'Your reward from the video that was cut off: your giant has arrived in ' + c, 'Seu prêmio do vídeo que foi interrompido: seu gigante já chegou a ' + c), 4500);
    return true;
  }
  // a stretch of play is over (it walks alone, it sets off, it arrives): a duel played, for the city's ad rules
  function stretch() { if (M.money && M.money.played) M.money.played(); }
  // giant/main.js calls it once the page has gone, only when a stretch ended in this visit
  function left() {
    const p = M.money && M.money.giantLeft ? M.money.giantLeft() : null;
    return Promise.resolve(p).then((shown) => !!shown, () => false);
  }

  // ---------------- the page ----------------
  let frame = null, here = null, pending = false;
  function edges() {
    const s = getComputedStyle(document.documentElement), v = (k) => Number.parseFloat(s.getPropertyValue(k)) || 0;
    return { t: v('--sat'), b: v('--sab'), l: v('--sal'), r: v('--sar') };
  }
  // the web page of the giants, open at this same street: who gets the picture makes a giant there without installing anything
  // (products/tools/web_giant.py; g = the building's place among the drawable ones, as in S.home.b)
  function webLink() {
    const h = S.home;
    if (!h || M.share.draw.portal()) return '';
    const town = !!(M.towns && M.towns.has && M.towns.has(h.city)), id = encodeURIComponent(h.city);
    return '\n' + T('Haz tu gigante con esta calle o con la tuya: ', 'Make your own giant with this street or with yours: ', 'Faça seu gigante com esta rua ou com a sua: ')
      + 'https://cesio.es/teselo/gigante/' + (town ? '?c=' + id + '&g=' : id + '/?g=') + h.b;
  }
  function hostOf() {
    return { lang: M.lang, get edges() { return edges(); }, here, places, place, trip, tripNow, tripDone, coins,
      track(step, n) { track(step, n); if (step === 'first10') stretch(); },
      offer, extra, rewarded, hurry: tripNow, left,
      load: () => S.page || null,
      save(o) {
        const t = JSON.stringify(o);
        if (!t || t.length > MAX) { M.report('giant save', new Error('size ' + (t || '').length)); return false; }
        S.page = JSON.parse(t);
        if (!S.home) S.home = { city: here.id, block: here.k, b: here.block, name: here.street, ll: llOf(here.id) };
        return store();
      },
      // the page starts over with another street
      reset() {
        for (const k of ['page', 'home', 'trip', 'at', 'again']) delete S[k];
        const ok = store();
        notice();
        return ok;
      },
      sound: (n) => M.sfx(n),
      quiet: () => { const a = M.B && M.B.audio ? M.B.audio() : null; return !!(a && !a.sfx); },
      // -> 'shared' | 'saved' | 'text' | 'failed': the page tells the player, the city's own line would stand behind it
      share: (cv, text) => M.share.send(cv, 'image/png', 'teselo-gigante.png', String(text || '') + webLink(), 'giant', { quiet: true }).catch(() => 'failed'),
      fail(why) {
        M.report('giant', new Error(String(why)));
        shut();
        M.toast(S.home ? T('No se ha podido mostrar el gigante. Está guardado.', 'The giant could not be shown. It is saved.', 'Não foi possível mostrar o gigante. Ele está salvo.')
          : T('No se ha podido hacer el gigante. Prueba otra vez.', 'The giant could not be made. Try again.', 'Não foi possível fazer o gigante. Tente de novo.'), 3200);
      },
      error: (where, e) => M.report('giant ' + where, e),
      close: shut };
  }
  function open(k) {
    if (frame || pending || !M.C) return;
    const id = S.home ? S.home.city : M.sv.city, saved = !!S.home;
    const ready = (d) => {
      if (frame) return;
      const b = saved ? S.home.b : slimAt(M.C.B, (k.b || [0])[0]);
      here = { id, name: M.cities.name(id), B: slim(d.B), k: saved ? S.home.block : k.i, block: b, street: saved ? S.home.name : streetOf(k.i) };
      window.GiantHost = hostOf();
      const f = frame = document.createElement('iframe');
      f.src = '../giant/index.html';
      f.title = T('Gigante', 'Giant', 'Gigante');
      f.className = 'gg-frame';
      f.addEventListener('load', () => shown(f));
      document.body.appendChild(f);
      if (M.money && M.money.near) M.money.near();   // leaving it may want an ad
      if (M.note) M.note('giant');
      track('open', saved ? 1 : 0);
    };
    if (id === M.sv.city) { ready(M.C); return; }
    pending = true;
    // a duel or a sheet opened meanwhile: the giant waits for the next tap
    place(id).then((p) => { pending = false; if (M.scene === 'map') ready({ B: p.B }); }, () => { pending = false; M.toast(T('Sin conexión', 'No connection', 'Sem conexão'), 2200); });
  }
  function shown(f) {
    if (frame !== f) return;
    f.classList.add('gg-in');
    setTimeout(() => { if (frame === f && M.sleep) M.sleep(true); }, 260);
  }
  function shut() {
    const f = frame;
    if (!f) return;
    frame = null;
    if (M.sleep) M.sleep(false);
    try { if (f.contentWindow.rest) f.contentWindow.rest(true); } catch (e) { M.report('giant rest', e); }
    f.classList.remove('gg-in');
    setTimeout(() => { f.remove(); if (!frame) window.GiantHost = null; }, 230);
    dot();
    if (M.note) M.note('map');
    M.kick();
  }
  // Android back while the page is up: the page decides (a sheet of its own first)
  const cityBack = window.goBack;
  window.goBack = function () {
    if (!frame) return cityBack();
    try { frame.contentWindow.goBack(); } catch (e) { shut(); }   // still loading, or broken
    return true;
  };

  // ---------------- the way in ----------------
  const streetOf = (i) => { const l = (window['CITY_STREETS'] || {})[M.sv.city]; return (l && l[i]) || ''; };
  function ask(k) {
    const st = streetOf(k.i);
    M.sheet('<div class="gg"><h2>' + T('Convierte una calle en un gigante', 'Turn a street into a giant', 'Transforme uma rua em um gigante') + '</h2><img src="' + PIC + '" alt="" width="132" height="132"><p>' +
      (st ? T('Los edificios de ', 'The buildings of ', 'Os prédios de ') + M.esc(st) : T('Los edificios de esta calle', 'The buildings of this street', 'Os prédios desta rua')) +
      T(' y los de al lado se convierten en un gigante:', ' and the ones next to them become a giant:', ' e os do lado viram um gigante:') + '</p><ol><li>' +
      [T('Levantas la calle', 'You lift the street', 'Você levanta a rua'), T('Formas su cuerpo con las casas', 'You make its body with the houses', 'Você forma o corpo com as casas'), T('Le enseñas a andar', 'You teach it to walk', 'Você o ensina a andar')].join('</li><li>') + '</li></ol></div>',
    [[T('Hacer el gigante', 'Make the giant', 'Fazer o gigante'), 'g', () => open(k)], [T('Elegir otra calle', 'Choose another street', 'Escolher outra rua'), 'w', choose], [T('Ahora no', 'Not now', 'Agora não'), 'w']], { cls: 'gg-sheet' });
  }
  function choose() {
    setTimeout(() => M.gift && M.gift.pick(T('Toca un edificio de la calle que quieras', 'Tap a building on the street you want', 'Toque em um prédio da rua que quiser'), ask), 320);   // once the sheet has gone
  }
  function start() {
    track('click', S.home ? 1 : 0);
    if (S.home) { open(); return; }
    const h = M.meta && M.meta.home ? M.meta.home() : -1, k = M.play.find((x) => x.i === h) || M.play.find((x) => M.own(x)) || M.nearestFree(M.cam.x, M.cam.y) || M.play[0];
    if (k) ask(k);
  }
  function button(k) {
    if (!k || !on() || S.home) return null;
    return [T('Hacer un gigante con esta calle', 'Make a giant from this street', 'Fazer um gigante com esta rua'), 'w', () => ask(k)];
  }
  const box = (x, y, w, h, c, d) => '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="3" fill="' + c + '"/><rect x="' + x + '" y="' + (y + h - 4) + '" width="' + w + '" height="4" rx="2" fill="' + d + '"/>';
  const FIG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">' + box(20, 47, 11, 14, '#25b89a', '#17806b') + box(33, 47, 11, 14, '#ff8a3c', '#c95f17') + box(9, 28, 9, 19, '#3b9be8', '#2670ae') + box(46, 28, 9, 19, '#ff5f86', '#c23a5e') +
    box(19, 27, 26, 21, '#a365e8', '#7440b4') + '<rect x="27" y="32" width="10" height="10" rx="2" fill="#ffd65a"/><path d="M32 32v10M27 37h10" stroke="#b9761a" stroke-width="1.6"/>' + box(16, 3, 32, 25, '#ffc53a', '#c9821a') +
    '<circle cx="25" cy="14" r="6" fill="#fff"/><circle cx="39" cy="14" r="6" fill="#fff"/><circle cx="26" cy="15" r="3" fill="#33231a"/><circle cx="38" cy="15" r="3" fill="#33231a"/><path d="M27 22q5 4 10 0" fill="none" stroke="#33231a" stroke-width="2" stroke-linecap="round"/></svg>';
  const PIC = 'data:image/svg+xml,' + encodeURIComponent(FIG);
  const img = new Image();
  img.src = PIC;
  let made = false;
  function rail() {
    if (made || !on() || !M.look || !M.look.btn) return;
    made = true;
    if (M.look.ICON) M.look.ICON.giant = FIG;
    M.look.btn({ name: 'giant', icon: 'giant', es: 'Gigante', en: 'Giant', order: 4, tap: start });
    dot();
  }
  // the red dot: it has arrived and nobody has seen it yet
  function dot() {
    if (made && M.look.badge) M.look.badge('giant', S.trip && Date.now() >= S.trip.eta ? 'dot' : 0);
  }

  // it stands on its street, on the map, while it is at home; and in the city it has reached
  function layer(g) {
    if (!S.home || !on() || !M.C || !img.complete || !img.naturalWidth || !(M.scene === 'map' || (M.scene === 'sheet' && M.under === 'map'))) return;
    const t = S.trip, away = t && Date.now() < t.eta;
    if (away || from() !== M.sv.city) return;
    const k = S.home.city === M.sv.city ? M.C.K[S.home.block] : null, p = k ? M.P((k.x0 + k.x1) / 2, (k.y0 + k.y1) / 2, 0) : M.P(M.ctr[0], M.ctr[1], 0);
    const w = Math.max(34, Math.min(120, 70 * M.cam.z));
    if (p[0] < -w || p[0] > M.W + w || p[1] < 0 || p[1] > M.H + w) return;
    g.fillStyle = 'rgba(20,34,40,.3)'; g.beginPath(); g.ellipse(p[0], p[1], w * 0.3, w * 0.1, 0, 0, 7); g.fill();
    g.drawImage(img, p[0] - w / 2, p[1] - w * 0.95, w, w);
  }
  if (M.layers && Array.isArray(M.layers.over)) M.layers.over.push(layer);

  const css = document.createElement('style');
  css.textContent = `
.gg { text-align: center; }
.gg img { display: block; margin: 6px auto 10px; }
.gg ol { list-style: none; counter-reset: gg; display: grid; gap: 8px; width: max-content; max-width: 100%; margin: 12px auto 4px; padding: 0; text-align: left; }
.gg li { counter-increment: gg; display: flex; align-items: center; gap: 10px; font-size: 17px; line-height: 1.2; }
.gg li::before { content: counter(gg); flex: none; display: grid; place-items: center; width: 30px; height: 30px; border-radius: 50%; background: linear-gradient(#2d9a7a, #14594a); color: #fff; box-shadow: 0 2px 0 #0d4034; }
.gg-frame { position: fixed; inset: 0; width: 100%; height: 100%; border: 0; z-index: 90; background: #a9ddee; opacity: 0; transition: opacity .22s ease-out; }
.gg-frame.gg-in { opacity: 1; }
.gg-say #toast.mu-toast { z-index: 91; top: 42%; left: 0; right: 0; margin: 0 auto; max-width: calc(100% - 32px); text-align: center; }
@media (prefers-reduced-motion: reduce) { .gg-frame { transition: none; } }
`;
  document.head.appendChild(css);
  M.on('boot', () => {
    const p = S.page && S.page.home;
    if (S.home && p && p.name && M.towns && M.towns.learn) M.towns.learn(S.home.city, p.name);   // a town this phone never opened has its name
    settle();
    if (M.B && M.B.owedAd) M.B.owedAd('city_' + PLACE.arrive, arriveOwed);
    notice();   // this giant's journey: a new phone has no notice yet, and another account's is not ours
    setTimeout(rail, 0);
  });
  M.on('scene', rail);
  M.on('city:loaded', () => setTimeout(rail, 0));
  M.on('tick:minute', dot);
  M.on('resume', dot);
  M.on('hide', () => { try { if (frame && frame.contentWindow.rest) frame.contentWindow.rest(true); } catch (e) { M.report('giant rest', e); } });
  M.on('resume', () => { try { if (frame && frame.contentWindow.rest) frame.contentWindow.rest(false); } catch (e) { M.report('giant rest', e); } });
  M.giant = { open: start, button, pic: PIC, has: () => !!S.home, up: () => !!frame, copies, needs };
})();
