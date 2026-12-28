// Teselo 1.5.0 «Ciudad», S8 money + live ops: the city's HQ config, its ad moments (interstitial cadence, rewarded
// placements), the city offer sheet, the funnel analytics and the weekend «Asalto» (server: gamekit-api app/city_events.py).
// Journal and numbers: coord/v140/S8-money.md.
// Retention first: on the player's first city day only from the 5th duel (none on the install day), never in the FTUE,
// never inside a duel, never for a duel nobody played, and only from the 2nd duel of a session. Nothing here is read by the duel: paying never changes an opponent. The base game's
// rules stay in force through the bridge: «Sin anuncios» = no interstitial and every ▶ paid at once with no video
// (ads.js instant mode), the game's own caps and gaps; a player without ad consent gets the city offer sheet in the
// interstitial's slot (the base game's house card), with the same caps.
(function () {
  'use strict';
  const M = window.M;
  if (!M) return;
  if (M.loaded) M.loaded.push('money');
  const T = (es, en, pt) => M.T(es, en, pt);
  const GAME = 'teselo';

  // ---------- the numbers (every one is an HQ key: city.money.<path>, see the journal's key list) ----------
  const cfg = {
    // from = duels of this session before one; gap s; perDay = the most a day; day1From = from which duel of the first city day
    // (0 = none that day). The game's floors stay on top (ads.js: 3 games and 4 min between two, 60 s after a ▶, 90 s after
    // launch) and HQ's ads.intensity scales gap and perDay (retain.js cityWhy): at 0.5 = 180 s and 4 a day.
    // day0From = from which duel of the INSTALL day (0 = none that day, as shipped: an HQ experiment, not a default);
    // inRun = inside a street run, from which of its blocks on the green button may open one (0 = only when the run ends);
    // noAdsAfter = after the nth interstitial of a day the next slot is the «Sin anuncios» card (0 = never), every noAdsDays;
    // noAdsRw = or after the nth ▶ video of the day (the same product pays every ▶ at once)
    inter: { on: true, from: 2, gap: 90, perDay: 8, day1From: 5, day0From: 0, inRun: 2, noAdsAfter: 2, noAdsRw: 4, noAdsDays: 3 },
    // a day: free floors by ▶ (up to floor floorTop), night boosts, coin ▶ of +coinsN. rescues = «3 piezas más» in one duel;
    // rescuesFree = a day for a player whose ▶ has no video (else «Sin esperas» would win any block by tapping)
    rw: { floor: 1, floorTop: 3, boost: 1, coins: 2, coinsN: 60, rescues: 1, rescuesFree: 5 },
    // the city offer sheet: a day, minutes apart. Out of coins is the answer to the player's own tap: no daily count, only
    // shortGap s apart (first = the first one always); passAt = the pass tier whose reach
    // offers the premium row once that week (0 = never), and once more in the pass's last passLastH hours (0 = never)
    offer: { on: true, perDay: 3, gapMin: 8, first: true, shortGap: 45, passAt: 5, passLastH: 30 },
    boost: { on: true, tries: 2, hours: 8 },   // the night boost: +tries attacks in the next war, offered in the last `hours` before it
    ev: { on: true, pollMin: 5, rent: 2 },   // the weekend «Asalto»: live refresh, rent multiplier while it runs
    session: { gapMin: 5 },   // minutes away that start a new session
  };

  // ---------- state: sv.money ----------
  const DEF = () => ({ v: 1, d0: '', ia: 0, oa: 0, short1: 0, day: null, cfg: {}, ev: null, last: null, paid: [], srv: {}, bq: null, al: {}, cut: [] });
  function S() {
    const sv = M.sv;
    if (!sv.money || typeof sv.money !== 'object') sv.money = {};
    const m = sv.money, d = DEF();
    for (const k of Object.keys(d)) if (m[k] === undefined || m[k] === null) m[k] = d[k];
    return m;
  }
  function day() {
    const s = S(), d = M.today();
    if (!s.day || s.day.d !== d) s.day = { d, rw: {}, offers: 0 };
    return s.day;
  }
  const dayN = (place) => day().rw[place] || 0;
  function dayBump(place) { const D = day(); D.rw[place] = (D.rw[place] || 0) + 1; M.saveSoon(); }
  const ftueDone = () => !M.ftue || M.ftue.step === 'done';
  const cityId = () => (M.sv && M.sv.city) || '';
  const fmt = (n) => Math.round(n).toLocaleString(M.EN ? 'en' : 'es', { useGrouping: 'always' });
  const COIN = '<i class="me-c"></i>';
  function safe(fn, d) {
    try { return fn(); } catch (e) {
      if (M.report) M.report('money', e);
      return d;
    }
  }

  // ---------- analytics: one name per funnel step, through the game's hub (consent rules there) ----------
  // fp keys (gamekit analytics-fp.js folds city_<step> into the event `city`, k = '<step>:<k>', n): see the journal
  function track(step, p) {
    const B = M.B;
    if (!B || !B.track) return;
    const q = p || {};
    try { B.track('city_' + step, { ...q, k: String(q.k === undefined ? '' : q.k).slice(0, 14), n: Math.round(Number(q.n) || 0), city: cityId() }); } catch (e) { /* analytics never breaks the city */ }
  }
  const OPP = (o) => {
    if (!o) return 'g';
    if (o.boss) return 'b';
    return o.kind === 'robot' ? 'r' : 'g';
  };
  const genes = (r) => (r && Array.isArray(r.on) ? r.on.join('+') : '').slice(0, 40);

  // ---------- HQ config: flat dotted keys city.<module>.<path> applied into each module's own numbers ----------
  // A key applies only where the module has that number (same type, >= 0), like the game's remote.js; a key HQ removes
  // goes back to the shipped value. Sources: the city's own live answer (fresh each visit), else the game's cached
  // live-config payload (same origin: its base config + the events running now).
  const TARGETS = [
    ['city.money.', () => cfg],
    ['city.meta.', () => M.meta && M.meta.cfg],
    ['city.robot.chips.', () => M.robot && M.robot.chips],
    ['city.duel.', () => M.duel && M.duel.cfg],
    ['city.world.', () => M.world && M.world.cfg],
    ['city.look.', () => M.look && M.look.cfg],
  ];
  const ORIG = new Map();   // flat key -> [object, key, shipped value]
  function segOf(o, s) {
    if (Array.isArray(o) && !/^\d+$/.test(s)) return o.findIndex((x) => x && x.id === s);   // chips by id: city.robot.chips.gold.cost
    return Array.isArray(o) ? Number(s) : s;
  }
  function leafOf(root, path) {
    let o = root;
    const p = path.split('.');
    for (let i = 0; i < p.length; i++) {
      if (!o || typeof o !== 'object') return null;
      const k = segOf(o, p[i]);
      if (k === -1 || !(k in o)) return null;
      if (i === p.length - 1) return [o, k];
      o = o[k];
    }
    return null;
  }
  function fits(cur, v) {
    if (typeof cur === 'number') return typeof v === 'number' && Number.isFinite(v) && v >= 0;
    return (typeof cur === 'boolean' || typeof cur === 'string') && typeof cur === typeof v;
  }
  function setKey(key, v) {
    const t = TARGETS.find((x) => key.startsWith(x[0]));
    const root = t ? t[1]() : null;
    const s = root ? leafOf(root, key.slice(t[0].length)) : null;
    if (!s || !fits(s[0][s[1]], v)) return false;
    if (!ORIG.has(key)) ORIG.set(key, [s[0], s[1], s[0][s[1]]]);
    s[0][s[1]] = v;
    return true;
  }
  function cityKeys(src, out) {
    for (const k of Object.keys(src || {})) if (k.indexOf('city.') === 0) out[k] = src[k];
    return out;
  }
  function parentKeys() {
    const out = {};
    try {
      const p = JSON.parse(localStorage.getItem(GAME + '.liveconfig') || 'null');
      if (!p || typeof p !== 'object') return out;
      cityKeys(p.config, out);
      const now = Date.now();
      for (const e of Array.isArray(p.events) ? p.events : []) if (e && e.startsAt * 1000 <= now && now < e.endsAt * 1000) cityKeys(e.overrides, out);
    } catch (e) { /* no storage / a broken cache: the shipped numbers */ }
    return out;
  }
  let applied = 0;
  // S2's nightly per-country tuner (city_tune.py): today's rule carries `tune` = {rent, coin, grey, gap}: rent x the rent
  // rate, coin x a duel's pay, grey = the director's target, gap = the interstitial gap in s. Turned into the same city.*
  // keys over the SHIPPED numbers, so an HQ key for the same number (set by hand) still wins; a pin is city.tune.<knob>
  // on the server (served to everyone as this same tune)
  const TUNE = { rent: [0.5, 2], coin: [0.5, 2], grey: [0.4, 0.85], gap: [30, 600] };
  const tuneOf = () => {
    const r = M.rules && M.rules.R, t = r && r.tune, out = {};
    if (!t || typeof t !== 'object') return out;
    for (const k of Object.keys(TUNE)) if (Number.isFinite(t[k]) && t[k] >= TUNE[k][0] && t[k] <= TUNE[k][1]) out[k] = t[k];
    return out;
  };
  function shipped(key) {
    if (ORIG.has(key)) return ORIG.get(key)[2];
    const t = TARGETS.find((x) => key.startsWith(x[0]));
    const root = t ? t[1]() : null;
    const s = root ? leafOf(root, key.slice(t[0].length)) : null;
    return s ? s[0][s[1]] : undefined;
  }
  function tuneKeys() {
    const u = tuneOf(), out = {}, x = (key, f) => {
      const v = shipped(key);
      if (typeof v === 'number') out[key] = Math.round(v * f * 1000) / 1000;
    };
    if (u.rent) for (let i = 0; i < 6; i++) x('city.meta.rent.' + i, u.rent);
    if (u.coin) { x('city.meta.win.base', u.coin); x('city.meta.win.per', u.coin); }
    if (u.gap) out['city.money.inter.gap'] = Math.round(u.gap);
    if (u.grey) out['city.duel.target'] = u.grey;
    return out;
  }
  const tuneId = () => {   // the arm the phone plays under, for the day rows (e.g. r1.25c1g0.62p90)
    const u = tuneOf();
    return Object.keys(u).map((k) => k[0] + u[k]).join('').slice(0, 24);
  };
  const flatAll = () => ({ ...tuneKeys(), ...parentKeys(), ...S().cfg });   // default < tune < HQ
  function applyCfg() {
    const flat = flatAll(), done = new Set();
    for (const k of Object.keys(flat)) if (setKey(k, flat[k])) done.add(k);
    for (const [k, o] of ORIG) if (!done.has(k)) { o[0][o[1]] = o[2]; ORIG.delete(k); }
    applied = done.size;
    M.emit('money:cfg', { n: applied });
  }
  function get(key, def) {   // any module: M.money.get('city.x.y', 3) = HQ's value of a key nobody declared, else def
    const v = flatAll()[key];
    if (v === undefined) return def;
    return def === null || def === undefined || typeof v === typeof def ? v : def;   // no default: whatever HQ set (city.pass.price.<cc>)
  }

  // ---------- the bridge's ads (S1's ui.js; each piece optional: an older bridge keeps 1.4.0's behaviour) ----------
  function adsInfo() {
    const B = M.B;
    const a = B && B.ads ? safe(() => B.ads(), null) : null;
    return a && typeof a === 'object' ? a : { noAds: false, instant: false, noConsent: false };
  }
  function rwOk(place) {
    const B = M.B;
    if (!B || !B.rewarded) return false;
    if (!B.rewardedState) return true;
    return safe(() => B.rewardedState('city_' + place), 'ready') !== 'off';
  }
  // « ▶» after a button's words, only for a player who will see a video («Sin esperas», the starter's days and the Club pay at once)
  const play = () => (adsInfo().instant ? '' : ' <i class="sk-ad">▶</i>');
  // «3 piezas más» on a lost duel that was already carried on `cont` times
  function canRescue(cont) {
    const B = M.B;
    if (!B || !rwOk('rescue') || (Number(cont) || 0) >= cfg.rw.rescues) return false;
    return !adsInfo().instant || dayN('rescue') < cfg.rw.rescuesFree;
  }
  // what a video of the city pays if the app dies under it (ui.js City.rewarded): n = coins, paid at the game's next start;
  // the rest is paid here when the city opens (payOwed). null = nothing makes sense by then: the duel or the run is gone
  const PROMISE = {
    city_coins: () => ({ n: cfg.rw.coinsN }),
    city_double: () => ({ n: M.meta.last.n }),
    city_rent: () => ({ n: M.meta.pending() }),   // the rent itself still waits in the city: this is its double
    city_chest: () => {   // the chest was opened before the video
      const C = M.meta.cfg, rent = M.meta.pending();
      return { n: C.chest[(Math.max(1, M.meta.streak().n) - 1) % C.chest.length] + (rent >= C.rentMin ? rent : 0) };
    },
    city_boost: () => ({ t: warAt(), c: cityId() }),
    city_tier: () => ({ t: M.meta.pass().end }),
  };
  function promiseOf(place, given) {
    const p = given || (PROMISE[place] ? safe(PROMISE[place], null) : null);
    return p ? { ...p, g: 1 } : null;
  }
  function rewarded(place, cb, promise) {
    const B = M.B;
    if (!B || !B.rewarded) { cb(false); return; }
    let done = false;
    const end = (ok) => {
      if (done) return;
      done = true;
      track('rw', { k: place + ':' + (ok ? 'ok' : 'no') });
      cb(!!ok);
    };
    try { B.rewarded(end, 'city_' + place, promise); } catch (e) {
      if (M.report) M.report('money rewarded', e);
      end(false);
    }
  }

  // every rewarded ad the city shows (S3's double rent, S4's «3 piezas más», S3's double win, mine) reports 'city:ad' r for
  // S2's ads measure: the frame gets its own view of the bridge (the parent's object stays untouched; core keeps the raw one)
  if (M.B && typeof M.B.rewarded === 'function' && !M.B.s8) {
    const raw = M.B, w = { s8: true };
    for (const k of Object.keys(raw)) {
      const f = raw[k];
      if (typeof f === 'function') Object.defineProperty(w, k, { value: f.bind(raw), enumerable: true, writable: true });
      else Object.defineProperty(w, k, { get: () => raw[k], enumerable: true });
    }
    w.rewarded = (cb, place, promise) => raw.rewarded((ok, why) => {
      if (ok) {
        M.emit('city:ad', { kind: 'r' });
        if (!place || place === 'city_rescue') dayBump('rescue');
        if (!adsInfo().instant) dayBump('video');
      }
      else if (why === 'nofill' || why === 'timeout') M.toast(T('Ahora no hay anuncios', 'No ads right now', 'Sem anúncios agora'), 2200);   // the game's own toast is under this frame
      if (typeof cb === 'function') cb(ok);
    }, place, promiseOf(place, promise));
    M.B = w;
  }

  // ---------- interstitial cadence ----------
  let sess = { duels: 0, t0: Date.now() }, lastSlot = 0;
  // the duel just finished: an interstitial only after a duel that was played (duel:end with moves; quitting with back
  // before a move sends no duel:end) and never after a run of 3+ lost duels in a row
  let lastEnd = null, lossRun = 0;
  const END_MS = 600000, LOSS_RUN = 3;
  function interWhy(atResult) {
    const s = S();
    if (!cfg.inter.on) return 'off';
    if (!ftueDone()) return 'ftue';
    if (s.d0 === M.today() && (cfg.inter.day1From <= 0 || (s.d0n || 0) < cfg.inter.day1From)) return 'day1';
    if (sess.duels < cfg.inter.from) return 'early';
    if (!lastEnd || Date.now() - lastEnd.t > END_MS || lastEnd.moves <= 0) return 'noplay';
    if (lossRun >= LOSS_RUN) return 'losses';
    if (Date.now() - s.ia < cfg.inter.gap * 1000) return 'gap';
    if (!atResult && (M.scene === 'duel' || M.cur)) return 'duel';
    if (M.giant && M.giant.up && M.giant.up()) return 'giant';   // never in the middle of its game
    return '';
  }
  // day0: the install day's slot is free for who has played day0From duels (the game's own gate, retain.js, holds that day)
  const interRules = () => ({ perDay: cfg.inter.perDay, gapMs: cfg.inter.gap * 1000, day0: cfg.inter.day0From > 0 && (S().d0n || 0) >= cfg.inter.day0From });
  // the first-party card in an interstitial's place (bridge houseCard: «Sin anuncios», the starter pack, the Club): for a
  // player who gave no ad consent, and once in a while «Sin anuncios» right after the ads it removes. -> Promise<shown>
  let cardUp = false;   // the game's own card is on screen: the city runs under it
  function houseCard(kind) {
    const B = M.B;
    if (!B || !B.houseCard) return kind ? Promise.resolve(false) : Promise.resolve(offer('slot'));   // an older bridge: the city's own sheet
    cardUp = true;
    return Promise.resolve(safe(() => B.houseCard({ ...interRules(), kind: kind || '' }), false)).then((ok) => {
      cardUp = false;
      if (ok) track('inter', { k: kind || 'card' });
      return !!ok;
    }, () => { cardUp = false; return false; });
  }
  function noAdsDue() {
    const n = cfg.inter.noAdsAfter, v = cfg.inter.noAdsRw, s = S(), B = M.B;
    return ((n > 0 && (day().inter || 0) >= n) || (v > 0 && dayN('video') >= v)) && !!(B && B.houseCard) && Date.now() - (s.na || 0) > cfg.inter.noAdsDays * 864e5;
  }
  // a break the player's own tap opens (a result's «Seguir», «Siguiente manzana», «Otra vez»): fn runs when the ad has
  // closed, or at once without one. run = blocks played in the street run that goes on (none: no run, or it ends here)
  function breakThen(fn, run) {
    let went = false;
    const go = () => { if (!went) { went = true; fn(); } };
    const form = adsInfo().formDue;   // the consent form: two minutes to read it
    let left = 105;   // s more for the consent form, then on: one that never answers must not hold the player
    const late = () => { if (cardUp || (form && left-- > 0)) setTimeout(late, 1000); else go(); };   // never a duel under a card
    const held = run > 0 && (cfg.inter.inRun <= 0 || run < cfg.inter.inRun);
    const p = held ? null : safe(() => interSlot(true), null);
    lastEnd = null;   // this duel's break is over: nothing opens later over the map
    if (p) {
      p.then(go, go);
      setTimeout(late, 15000);   // an ad that never answers does not keep the player there; behind a real one this only gets the map ready
    } else go();
  }
  // -> Promise<shown> | null (API.md M.after). atResult = asked from a result's button, before the map is back
  function interSlot(atResult) {
    const now = Date.now();
    if (now - lastSlot < 3000) return null;   // duel.js calls M.after right after 'duel:done': one slot
    lastSlot = now;
    if (interWhy(atResult === true)) return null;
    lastEnd = null;   // one slot per played duel
    const a = adsInfo(), B = M.B;
    if (a.noAds || a.instant || !B) return null;   // «Sin anuncios», the starter's days, the Club: no interstitial, no card
    if (a.noConsent && !a.formDue) return houseCard('').then(book);
    if (noAdsDue()) {
      return houseCard('noads').then((ok) => {
        if (!ok) return askInter(B);   // nothing to sell here, or the slot is not due yet
        S().na = Date.now();
        return book(true);
      });
    }
    return askInter(B);
  }
  const book = (shown) => { if (shown) { S().ia = Date.now(); M.saveSoon(); } return !!shown; };   // the gap counts from a shown one
  function askInter(B) {
    track('inter', { k: 'ask' });
    const fn = B.interstitial || B.after;
    const r = fn ? safe(() => fn.call(B, interRules()), null) : null;
    if (!r || typeof r.then !== 'function') return null;
    return r.then((shown) => {
      if (shown) { day().inter = (day().inter || 0) + 1; track('inter', { k: 'shown' }); M.emit('city:ad', { kind: 'i' }); }
      return book(shown);
    }, () => false);
  }
  // the game's own per-game hooks (S1's bridge): a city duel is a game for the ads layer's «games between interstitials»
  // floor (ads.js levelEnded), as a level is, and a won one grows the Hucha like a won level
  const near = () => { if (ftueDone() && M.B && M.B.nearAd) safe(() => M.B.nearAd(interRules())); };   // ads load on demand: the end of this may want one
  function duelEnded(won) { const B = M.B; if (B && B.duelEnded) safe(() => B.duelEnded({ won: !!won })); }
  // a finished stretch of play with the giant (its first steps alone, a journey begun, an arrival: giant.js) counts as a duel
  // played for every rule above: the first day's count, the duels of the session, the gaps, the day's most. It is neither
  // won nor lost: a run of lost duels stays as it was
  function played() {
    const s = S();
    sess.duels++;
    if (s.d0 === M.today()) s.d0n = (s.d0n || 0) + 1;
    duelEnded(false);
    M.saveSoon();
  }
  // the player leaves the giant's page after at least one of those -> Promise<shown> | null
  function giantLeft() {
    lastEnd = { t: Date.now(), moves: 1 };
    const p = interSlot();
    lastEnd = null;   // refused: nothing opens later over the map
    return p;
  }

  // ---------- the city offer sheet: the game's shop (coins, «Sin anuncios», the starter pack) + a coin ▶ ----------
  const WHY = {
    short: (o) => [T('Te faltan ' + fmt(o.need) + ' monedas', 'You need ' + fmt(o.need) + ' more coins'), ''],
    lost: (o) => [T('Te han quitado ' + o.name, o.name + ' was taken', 'Tomaram ' + o.name + ' de você'), ''],
    album: () => [T('Ciudad completa', 'City complete', 'Cidade completa'), T('Hay más ciudades por conquistar.', 'There are more cities to win.', 'Há mais cidades para conquistar.')],
    pass: (o) => [T('Nivel ' + o.tier + ' del pase', 'Pass tier ' + o.tier, 'Nível ' + o.tier + ' do passe'), passPrizes() ? T('Con el pase premium cobras también estos premios', 'The premium pass gives you these prizes too', 'Com o passe premium você também recebe estes prêmios') : T('Con el pase premium cobras ahora ' + o.tier + ' premios más.',
      'The premium pass gives you ' + o.tier + ' more prizes now.', 'Com o passe premium você recebe agora mais ' + o.tier + ' prêmios.'), passPrizes()],
    slot: () => [T('Tienda', 'Shop'), T('Packs de monedas y «Sin anuncios».', 'Coin packs and «No ads».')],
  };
  const WHY_ART = { short: 'coin', lost: 'shield', album: 'album', pass: 'chest', slot: 'shop' };
  // what the premium row pays at once for the tiers already reached, drawn by meta.js (a roof x1, two floors x2, coins); '' without it
  function passPrizes() {
    const p = M.meta && M.meta.premium ? safe(() => M.meta.premium(), null) : null;
    return p && p.art ? '<div class="v151-got">' + p.art + '</div>' : '';
  }
  function offerOk(why) {
    const s = S(), D = day();
    if (!cfg.offer.on || !ftueDone() || M.scene === 'duel' || M.cur) return false;
    if (why === 'lost' && M.first && M.first.days() < 4) return false;   // R3 first: the first days the war report's «Venganza» is enough
    if (why === 'short') return (cfg.offer.first && !s.short1) || Date.now() - (s.sa || 0) >= cfg.offer.shortGap * 1000;
    return D.offers < cfg.offer.perDay && Date.now() - s.oa >= cfg.offer.gapMin * 60000;
  }
  function coinAdOk() { return cfg.rw.coinsN > 0 && dayN('coins') < cfg.rw.coins && rwOk('coins'); }
  function coinAd(why) {
    track('click', { k: why + ':ad' });
    rewarded('coins', (ok) => {
      if (!ok) return;
      dayBump('coins');
      M.grant(cfg.rw.coinsN, 'rw_coins');
      if (M.look && M.look.coinFly) safe(() => M.look.coinFly((M.W || innerWidth) / 2, (M.H || innerHeight) / 2, cfg.rw.coinsN));
      M.toast('+' + fmt(cfg.rw.coinsN) + ' ' + T('monedas', 'coins'));
      M.hud();
    });
  }
  // the game's own «Te faltan monedas» sheet when there is a shortfall (its top row = the starter pack while that window is
  // live: the first-purchase moment), else its shop. The sheet reads «have / price»: it gets the price, not the shortfall
  function toShop(why, o) {
    const B = M.B, need = o && o.need;
    if (need > 0 && B && B.needCoins && safe(() => B.needCoins(M.coins() + need, 'city_' + why), false)) return true;
    // no shortfall (the shop's own «Comprar monedas»): the packs too, over the city; the game's shop closes the city
    if (B && B.needCoins && safe(() => B.needCoins(M.coins() + 1, 'city_' + why), false)) return true;
    if (!B || !B.shop) return false;
    B.shop();
    return true;
  }
  // any module, a tap on something it cannot pay: straight to the packs (price = what it costs, 0 = nothing in particular)
  function buy(price, why) {
    const need = Math.max(1, Math.ceil(price - M.coins()));
    track('click', { k: String(why || 'buy').slice(0, 9) + ':buy' });
    return toShop(why || 'buy', { need });
  }
  // meta.js «Seguro»: a taken block keeps its floors for some days
  function insurable() { return !!(M.meta && M.meta.upgrade && M.meta.openShop && safe(() => M.meta.upgrade('ins'), 1) <= 0); }
  // «▶» and the video only for a player who will see one («Sin esperas», the starter's days and the Club are paid at once)
  const adWord = () => (adsInfo().instant ? T('Gratis', 'Free', 'Grátis') : T('Ver anuncio', 'Watch an ad', 'Ver anúncio') + ' <i class="sk-ad">▶</i>');
  const btn = (a, b) => '<span>' + a + '</span>' + (b ? '<span>' + b + '</span>' : '');
  // the buttons of each moment, best first: what the player wanted, then coins, then the way out
  const click = (why, k) => track('click', { k: why + ':' + k });
  const goBtn = (why, text, api, fn) => (api ? [[text, 'g', () => { click(why, 'go'); fn(); }]] : []);
  function lostButtons(o) {
    const out = goBtn('lost', T('Recuperar la manzana', 'Take the block back', 'Recuperar o quarteirão'), o.k && M.duelAt, () => M.duelAt(o.k));
    if (insurable()) out.push([T('Seguro para tus manzanas', 'Insurance for your blocks', 'Seguro para seus quarteirões'), '', () => { click('lost', 'ins'); M.meta.openShop('u', 'ins'); }]);
    return out;
  }
  function coinButtons(why, o) {
    const fa = o.floor ? floorButton(o.floor) : null, out = fa ? [fa] : [];
    if (coinAdOk()) out.push([btn(adWord(), '+' + fmt(cfg.rw.coinsN) + ' ' + COIN), fa ? '' : 'g', () => coinAd(why)]);
    if (M.B && M.B.shop) out.push([why === 'short' ? T('Comprar monedas', 'Buy coins', 'Comprar moedas') : T('Ver la tienda', 'See the shop', 'Ver a loja'), out.length ? '' : 'g', () => { click(why, 'shop'); toShop(why, o); }]);
    return out;
  }
  function offerButtons(why, o) {
    if (why === 'pass') return goBtn(why, T('Ver el pase', 'See the pass', 'Ver o passe'), M.meta && M.meta.openPass, () => M.meta.openPass());
    if (why === 'album') return goBtn(why, T('Elegir ciudad', 'Choose a city', 'Escolher cidade'), M.cities && M.cities.picker, () => M.cities.picker());
    return why === 'lost' ? lostButtons(o) : coinButtons(why, o);
  }
  function offer(why, o) {
    if (!offerOk(why)) return false;
    const q = o || {}, s = S(), D = day(), buttons = offerButtons(why, q);
    if (!buttons.length) return false;
    const t = WHY[why](q);
    buttons.push([T('Ahora no', 'Not now', 'Agora não'), 'w', () => track('click', { k: why + ':no' })]);
    M.sheet('<div class="mo"><h2><img src="art/city/' + WHY_ART[why] + '.webp" alt="">' + M.esc(t[0]) + '</h2>' + (t[1] ? '<p>' + M.esc(t[1]) + '</p>' : '') + (t[2] || '') + '</div>', buttons, { queue: true, cls: 'mo-sheet' });
    if (why === 'short') { s.sa = Date.now(); s.short1 = s.short1 || s.sa; }
    else { D.offers++; s.oa = Date.now(); }
    M.saveSoon();
    track('offer', { k: why, n: o && o.need });
    return true;
  }
  // out of coins: core's M.spend said no (a floor, a robot chip ...)
  // k = the block a floor was for (meta.js build): today's free one is offered on that same block
  const baseSpend = M.spend;
  M.spend = function (n, why, k) {
    const ok = baseSpend(n, why);
    if (!ok && n > 0) {
      const need = Math.max(1, Math.round(n - M.coins()));
      track('short', { k: String(why || '').slice(0, 10), n: need });
      const floor = why === 'floor' && k !== undefined ? kOf(k) : null;
      setTimeout(() => offer('short', { need, floor }), 0);
    }
    return ok;
  };

  // ---------- rewarded: a free floor, the night boost ----------
  function canFloorAd(k) {
    if (!k || !M.meta || !M.own || !M.own(k) || (Number(M.meta.rent(k)) || 0) <= 0 || dayN('floor') >= cfg.rw.floor) return false;   // rent > 0: meta keeps it as mine
    const f = M.meta.floors(k), top = Math.min(cfg.rw.floorTop, (M.meta.cfg && M.meta.cfg.maxF) || 5);
    return f < top && rwOk('floor');
  }
  // the ▶ pays the next floor's coins and builds it (net 0 coins; the server takes the floor as any other). A build that
  // fails takes the coins back (the ad stays uncounted)
  function floorAd(k, done) {
    const price = M.meta.cost(M.meta.floors(k) + 1);
    rewarded('floor', (ok) => {
      let built = false;
      if (ok && canFloorAd(k)) {
        const cost = M.meta.cost(M.meta.floors(k) + 1);
        M.grant(cost, 'rw_floor');
        built = !!safe(() => M.meta.build(k), false);
        if (built) dayBump('floor');
        else baseSpend(cost, 'rw_floor');
      }
      if (done) done(built);
    }, { n: price });   // cut off by the app's death: the floor's price in coins
  }
  const kOf = (k) => (typeof k === 'number' && M.C && M.C.K ? M.C.K[k] : k);
  // a ready-made M.sheet button for S3's build sheet: [label, cls, fn] or null; after() reopens the sheet
  function floorButton(k, after) {
    const kk = kOf(k);
    if (!canFloorAd(kk)) return null;
    return [btn(T('Planta gratis', 'Free floor', 'Andar grátis') + play(), T(cfg.rw.floor + ' al día', cfg.rw.floor + ' a day', cfg.rw.floor + ' por dia')), 'g', () => floorAd(kk, (ok) => {
      if (ok && !after) M.toast(T('Planta construida', 'Floor built'));   // the block's panel shows the floor rise
      if (after) after(ok);
    })];
  }
  // the next robot war, ms: one moment for the whole world (city_world.py WAR_HOUR, 03:00 UTC): 04:00 in Spain, 21:00 the
  // evening before in Mexico. The server says it (boost.at); an older server: the next 03:00 UTC
  const WAR_UTC = 3 * 36e5, DAY_MS = 864e5;
  function warAt() {
    const now = Date.now(), at = Number(S().srv.at) || 0;
    if (at > now && at - now <= DAY_MS) return at;
    return (Math.floor((now - WAR_UTC) / DAY_MS) + 1) * DAY_MS + WAR_UTC;
  }
  const warTime = () => new Date(warAt()).toLocaleTimeString(M.EN ? 'en' : 'es', { hour: '2-digit', minute: '2-digit' });
  // the boost is for the next war only: offered in its last hours, never a day ahead
  const boostHours = () => { const left = warAt() - Date.now(); return left > 6e4 && left <= cfg.boost.hours * 36e5; };
  // the same for S7's robot page: the next war's +N attacks
  function boostButton(after) {
    if (!canBoost() || !boostHours()) return null;
    return ['<span>+' + cfg.boost.tries + ' ' + T('ataques', 'attacks') + play() + '</span><span>' + T('a las ', 'at ', 'às ') + warTime() + '</span>', 'g', () => boost((ok) => { if (after) after(ok); })];
  }
  function ownsAny() { const m = M.mine ? M.mine() : null; return !!m && Object.keys(m).some((i) => m[i] && m[i].on); }
  function canBoost() {
    const s = S();
    return cfg.boost.on && !!s.srv.boost && ownsAny() && dayN('boost') < cfg.rw.boost && s.srv.night !== warAt() && rwOk('boost');
  }
  function sendBoost() {
    const q = S().bq;
    if (!q) return;
    M.call('POST', '/v1/city/event/boost', { city: q.city }).then((j) => {
      const s = S();
      s.bq = null;
      if (j && j.ok) s.srv.night = warAt();   // boosted: which war
      M.saveSoon();
    }, () => { /* offline: kept in bq, sent with the next live refresh */ });
  }
  function boost(done) {
    rewarded('boost', (ok) => {
      if (ok) {
        dayBump('boost');
        S().bq = { city: cityId(), t: Date.now() };
        sendBoost();
        M.toast(T('A las ' + warTime() + ' tu robot ataca ' + cfg.boost.tries + ' veces más', 'At ' + warTime() + ' your robot attacks ' + cfg.boost.tries + ' more times', 'Às ' + warTime() + ' seu robô ataca mais ' + cfg.boost.tries + ' vezes'), 3000);
      }
      if (done) done(ok);
    });
  }
  // the videos that were cut off by the app's death and pay something of the city's own, each once: its id is saved here
  // with the prize, before the debt leaves the game's save
  const CUT = () => T('Tu premio del vídeo que se cortó: ', 'Your reward from the video that was cut off: ', 'Seu prêmio do vídeo que foi interrompido: ');
  function boostOwed(pr) {
    if (pr.t !== warAt() || S().srv.night === pr.t) return false;   // that night's attack is over
    dayBump('boost');
    S().bq = { city: pr.c, t: Date.now() };
    M.toast(CUT() + T('a las ' + warTime() + ' tu robot ataca ' + cfg.boost.tries + ' veces más', 'at ' + warTime() + ' your robot attacks ' + cfg.boost.tries + ' more times', 'às ' + warTime() + ' seu robô ataca mais ' + cfg.boost.tries + ' vezes'), 4500);
    return true;
  }
  function tierOwed(pr) {
    const p = M.meta.pass();
    if (M.meta.shut && M.meta.shut()) { M.meta.grant(10 + p.tier + 1, 'kept'); return true; }   // the video was watched and there is no pass now: its level in coins
    if (pr.t !== p.end || p.tier >= p.tiers) return false;   // another week's pass, or a finished one
    if (M.sv.meta && M.sv.meta.ps) M.sv.meta.ps.ad = M.today();   // the day's one (meta.js tierAd)
    M.meta.passAdd(p.need - p.pts);
    M.toast(CUT() + T('+1 nivel del pase', '+1 pass tier', '+1 nível do passe'), 4500);
    return true;
  }
  function payOwed() {
    const B = M.B, s = S();
    if (!B || !B.owedAd) return;
    const once = (pay) => (pr, id) => {
      if (s.cut.includes(id)) return false;
      const ok = pay(pr);
      if (ok) { s.cut = [...s.cut, id].slice(-6); M.save(); }
      return ok;
    };
    B.owedAd('city_boost', once(boostOwed));
    B.owedAd('city_tier', once(tierOwed));
    for (const p of B.owedPaid()) if (p === 'coins' || p === 'floor') dayBump(p);   // paid in coins at the start: the day's count
  }
  function boostHtml() {
    const base = S().srv.base || 3;
    const n = base + cfg.boost.tries, at = warTime();
    return '<div class="mo"><h2><img src="art/robots/calm.webp" alt="">' + T('Tu robot ataca a las ' + at, 'Your robot attacks at ' + at, 'Seu robô ataca às ' + at) + '</h2><p class="mo-big">' + base + '<em class="me-to">' + n + '</em></p><p>' + T('Atacará ' + n + ' manzanas en vez de ' + base, 'It will attack ' + n + ' blocks instead of ' + base, 'Ele vai atacar ' + n + ' quarteirões em vez de ' + base) + '</p></div>';
  }
  function offerBoost() {
    if (!canBoost() || !boostHours() || !ftueDone() || M.scene !== 'map' || M.sheetOpen() || S().al.boost === M.today()) return;
    S().al.boost = M.today();
    track('offer', { k: 'boost' });
    M.sheet(boostHtml(), [
      [adWord(), 'g', () => boost()],
      [T('Ahora no', 'Not now'), 'w', () => track('click', { k: 'boost:no' })],
    ], { queue: true, cls: 'mo-sheet' });
  }

  // ---------- the weekend «Asalto» (server city_events.py): ×2 rent + one city goal for everyone ----------
  let evEl = null, busy = false, lastLive = 0;
  const evNow = () => {
    const e = S().ev, now = Date.now();
    return e && e.city === cityId() && e.starts <= now && now < e.ends ? e : null;
  };
  const evX = () => (cfg.ev.on ? Math.max(1, cfg.ev.rent) : 1);
  let rx = 1;   // the rent multiplier in force (changes announced by 'money:rent' BEFORE they apply: meta banks the rent so far)
  function rentX() { return rx; }
  function rentCheck() {
    const x = evNow() ? evX() : 1;
    if (x === rx) return;
    M.emit('money:rent', { from: rx, to: x });
    rx = x;
    M.kick();
  }
  // rent hours between t0 and t1 (ms) with the event's hours of this city counted x times: meta's pend() for a block whose
  // clock started at t0 (a player away all weekend still gets the weekend at x2, and Thursday at x1)
  function rentHours(t0, t1) {
    let h = Math.max(0, t1 - t0) / 36e5;
    const x = evX();
    if (x <= 1) return h;
    const seen = new Set();
    for (const e of [S().ev, S().last]) {
      if (!e || seen.has(e.id) || e.city !== cityId() || !Number.isFinite(e.starts) || !Number.isFinite(e.ends)) continue;
      seen.add(e.id);   // the running one and the last one can be the same event (a phone offline since it ended)
      const a = Math.max(t0, e.starts), b = Math.min(t1, e.ends);
      if (b > a) h += ((b - a) / 36e5) * (x - 1);
    }
    return h;
  }
  function evEnds(e) {
    const d = new Date(e.ends);
    return d.toLocaleString(M.lang, { weekday: 'long', hour: '2-digit', minute: '2-digit' });
  }
  // a themed weekend (S10's real calendar: Reyes, Fallas, Día de Muertos ...) names itself; else «Asalto»
  const evName = (e) => (e && e.theme && e.theme.es ? T(String(e.theme.es), String(e.theme.en || e.theme.es)) : T('Reto de la ciudad', 'City challenge', 'Desafio da cidade'));
  const evArt = (e) => {
    const a = e && e.theme && String(e.theme.sticker || '');
    return /^art\/[a-z0-9_/-]{1,60}\.webp$/.test(a) ? '<img class="mo-art" src="' + a + '" alt="">' : '';
  };
  function evShow() {
    const e = evNow();
    if (!evEl) return;
    evEl.hidden = !e;
    if (!e) return;
    const nm = evName(e);
    if (evEl.firstChild.textContent !== nm) evEl.firstChild.textContent = nm;
    const pct = Math.max(0, Math.min(100, Math.round((100 * e.done) / Math.max(1, e.goal))));
    evEl.querySelector('.mo-ev-n').textContent = fmt(Math.min(e.done, e.goal)) + ' / ' + fmt(e.goal);
    evEl.querySelector('.mo-ev-bar u').style.transform = 'scaleX(' + pct / 100 + ')';
    evEl.classList.toggle('mo-ev-ok', e.done >= e.goal);
  }
  // who won most duels in this event (the server's top 5, and my place below it when I am not in it)
  function topName(x) {
    if (x.me) return T('Tú', 'You');
    return x.name === '~anon' || !x.name ? T('Anónimo', 'Anonymous') : String(x.name);
  }
  function evTop(e) {
    const top = Array.isArray(e.top) ? e.top.slice(0, 6) : [];
    if (!top.length) return '';
    return '<ol class="mo-top">' + top.map((x, i) => '<li' + (x.me ? ' class="mo-me"' : '') + '><span>' + fmt(x.rank || i + 1) + '</span><b>' +
      M.esc(topName(x)) + '</b><i>' + fmt(Number(x.wins) || 0) + (Number(x.wins) === 1 ? T(' duelo', ' duel', ' duelo') : T(' duelos', ' duels', ' duelos')) + '</i></li>').join('') + '</ol>';
  }
  // the weekend in numbers: the rent's multiplier in force (HQ city.money.ev.rent), the city's goal, my duels, the prize
  const chip = (h, cls) => '<span class="v151-chip' + (cls ? ' ' + cls : '') + '">' + h + '</span>';
  const fact = (pic, v, w) => '<div><span><img class="v151-ic" src="art/' + pic + '.webp" alt=""><b>' + v + '</b></span><small>' + w + '</small></div>';
  function evSheet() {
    const e = evNow();
    if (!e) return;
    track('event', { k: 'tap' });
    const pct = Math.max(0, Math.min(100, Math.round((100 * e.done) / Math.max(1, e.goal)))), x = Math.round(evX() * 100) / 100;
    const rest = (x > 1 ? chip(T('Alquiler ×', 'Rent ×', 'Aluguel ×') + String(x)) : '') + (e.theme && e.theme.gene && M.rules && M.rules.name ? chip(T('Regla: ', 'Rule: ', 'Regra: ') + M.esc(M.rules.name(e.theme.gene))) : '');
    M.sheet('<div class="mo"><h2>' + M.esc(evName(e)) + '<small>' + T('Hasta el ', 'Until ', 'Até ') + M.esc(evEnds(e)) + '</small></h2>' + evArt(e) + '<p>' + T('Entre todos hay que ganar ' + fmt(e.goal) + ' duelos en esta ciudad.', 'Everyone together must win ' + fmt(e.goal) + ' duels in this city.', 'Todos juntos precisam vencer ' + fmt(e.goal) + ' duelos nesta cidade.') + '</p>' +
      '<div class="me-bar v151-barn"><u style="width:' + pct + '%"></u><em>' + fmt(Math.min(e.done, e.goal)) + ' / ' + fmt(e.goal) + '</em></div><div class="v151-st">' +
      fact('city/gift', '+' + fmt(e.prize), T('monedas de premio', 'coins as the prize', 'moedas de prêmio')) + fact('hero/trophy', fmt(e.mine || 0), T('duelos que has ganado', 'duels you won', 'duelos que você venceu')) + '</div><div class="v151-chips">' + rest + '</div>' + evTop(e) + '</div>',
    [[T('Volver al mapa', 'Back to the map', 'Voltar ao mapa'), 'w']], { cls: 'mo-sheet' });
  }
  function evMake() {
    if (evEl || !M.$('ui')) return;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'mu-p mo-ev mu-onmap';
    b.hidden = true;
    const t = document.createElement('b');
    t.textContent = T('Reto de la ciudad', 'City challenge', 'Desafio da cidade');
    const bar = document.createElement('i');
    bar.className = 'mo-ev-bar';
    bar.appendChild(document.createElement('u'));
    const n = document.createElement('span');
    n.className = 'mo-ev-n';
    b.append(t, bar, n);
    b.addEventListener('click', evSheet);
    M.$('ui').appendChild(b);
    evEl = b;
  }
  // a finished event that reached its goal: the prize, once (the server books it; the client grants the coins). Asked again
  // while this phone has no answer: L.paid may be a prize whose answer was lost, and the server says it again for a day
  function prize() {
    const L = S().last;
    if (!L || !L.mine || L.done < L.goal || S().paid.includes(L.id)) return;
    M.call('POST', '/v1/city/event/prize', { id: L.id }).then((j) => {
      if (!j || !j.ok || !Number.isFinite(j.coins) || j.coins <= 0) return;
      const s = S();
      if (s.paid.includes(L.id)) return;
      s.paid.push(L.id);
      if (s.paid.length > 20) s.paid.splice(0, s.paid.length - 20);
      L.paid = true;
      M.grant(j.coins, 'asalto');
      M.saveSoon();
      track('prize', { n: j.coins });
      M.sheet('<div class="mo"><h2>' + T('Meta conseguida', 'Goal reached') + '</h2><p class="mo-big">+' + fmt(j.coins) + ' ' + COIN + '</p><p>' +
        T('Entre todos habéis ganado los duelos que pedía la ciudad.', 'Together you won all the duels the city asked for.', 'Juntos vocês venceram os duelos que a cidade pedia.') + '</p></div>',
      [[T('Volver al mapa', 'Back to the map', 'Voltar ao mapa'), 'g']], { queue: true, cls: 'mo-sheet', gold: true });
    }, () => { /* offline: asked again at the next refresh */ });
  }
  function liveDone(j) {
    busy = false;
    if (!j || typeof j !== 'object') return;
    const s = S();
    if (j.cfg && typeof j.cfg === 'object') { s.cfg = cityKeys(j.cfg, {}); applyCfg(); }
    // the last event's hours leave this phone (a newer one takes its place): the rent they made is banked first
    if (s.last && (!j.last || j.last.id !== s.last.id)) M.emit('money:rent', { from: rx, to: rx });
    s.ev = j.event && j.event.ends > Date.now() ? j.event : null;
    s.last = j.last || null;
    s.srv = { boost: !!(j.boost && j.boost.on), at: Number(j.boost && j.boost.at) || 0, night: 0, base: (j.boost && j.boost.base) || 3 };
    if (j.boost && j.boost.tonight) s.srv.night = warAt();
    if (j.boost && j.boost.tries > 0) cfg.boost.tries = j.boost.tries;
    M.saveSoon();
    rentCheck();
    evShow();
    M.emit('money:event', { on: !!evNow(), x: rentX() });
    prize();
  }
  function live(force) {
    const id = cityId();
    if (!id || busy || (!force && Date.now() - lastLive < cfg.ev.pollMin * 60000)) return;
    busy = true;
    lastLive = Date.now();
    const cc = (M.cities && M.cities.cc ? safe(() => M.cities.cc(id), '') : '') || M.cc || '';
    const next = () => { if (id !== cityId()) live(true); };   // the city changed while this one was on its way
    M.call('GET', '/v1/city/event', { city: id, cc, arm: tuneId() }).then((j) => { liveDone(j); next(); }, () => { busy = false; next(); });
    sendBoost();
  }
  // a won duel counts at once on this phone (the server counts it from the claim)
  function evWin() {
    const e = evNow();
    if (!e) return;
    e.done++;
    e.mine = (e.mine || 0) + 1;
    evShow();
  }

  // ---------- funnel listeners ----------
  let albumAt = -1, floorCost = 0, lastCls = '', lost = null, opened = false;
  const albumHave = () => (M.meta && M.meta.album ? safe(() => M.meta.album().have, -1) : -1);
  function onLoaded(d) {
    const s = S(), first = !s.d0;
    if (first) s.d0 = M.today();
    const away = M.sv.seen ? Math.max(0, Date.now() - M.sv.seen) : 0;
    let k = opened ? 'city' : 'back';
    if (first) k = 'first';
    track('open', { k, n: Math.round(away / 36e5), id: d && d.id });
    opened = true;
    if (lost && lost.city !== cityId()) lost = null;
    rentCheck();
    evShow();
    safe(payOwed);
    live(true);
  }
  function onResume(e) {
    if (!e || e.boot) return;
    if (e.awayMs > cfg.session.gapMin * 60000) { sess = { duels: 0, t0: Date.now() }; track('open', { k: 'resume', n: Math.round(e.awayMs / 6e4) }); }
    live(false);
  }
  function onDuelStart(d) {
    const o = d && d.opp;
    lastEnd = null;
    near();
    albumAt = albumHave();
    track('duel', { k: OPP(o), n: d && d.k && d.k.cells ? d.k.cells.length : 0, lvl: o && o.lvl, gene: genes(M.rules && M.rules.R) });
    if (o && o.revenge) track('revenge', { k: OPP(o) });
  }
  function onDuelEnd(d) {
    if (!d) return;
    if (!d.cont) {
      const s = S();
      sess.duels++;
      if (s.d0 === M.today()) s.d0n = (s.d0n || 0) + 1;
      duelEnded(d.won);
    }
    // moves: the pieces the player placed (the rival's points are no play); without duel.js's state, his own points
    const g = M.duel && M.duel.G;
    const moves = g && g.k === d.k && Number.isFinite(g.placed) ? g.placed : Number(d.me) || 0;
    lastEnd = { t: Date.now(), moves };
    if (d.won) lossRun = 0;
    else if (!d.cont) lossRun++;
    // eased = the rival's pieces that came late to help a losing player: a trailing «:e» in k (HQ keeps only k and n), how many in e
    const eased = Number(d.eased) || 0;
    track(d.won ? 'win' : 'lose', { k: OPP(d.opp) + (d.cont ? 'c' : '') + (eased > 0 ? ':e' : ''), e: eased, n: d.secs, me: d.me, rv: d.rv, gene: genes(d.rule), lvl: d.opp && d.opp.lvl });
    if (d.won) evWin();
  }
  function onDuelDone(d) {
    const a = albumHave();
    if (albumAt >= 0 && a > albumAt) track('card', { n: a - albumAt });
    albumAt = -1;
    // no interstitial from here: duel.js asks M.after itself, only after a duel that was played (homeDone's `ad`)
    if (d && d.won) setTimeout(offerBoost, 600);
  }
  // the shop's «Monedas ×2» (double_2h, eco.doubleHours) doubles the coins of games: a won city duel is one, so its pay
  // doubles too while it runs (S1's bridge doubleActive(); an older bridge: no change). Gives that product a job here
  const dblOn = () => { const B = M.B; return !!(B && B.doubleActive && safe(() => B.doubleActive(), false)); };
  function onCoins(d) {
    if (!d) return;
    if ((d.why === 'duel' || d.why === 'duel_close') && d.n > 0 && dblOn()) {
      M.grant(d.n, 'duel_dx');
      M.toast(T('Has cobrado el doble: +' + fmt(d.n) + ' monedas', 'You got double: +' + fmt(d.n) + ' coins', 'Você recebeu o dobro: +' + fmt(d.n) + ' moedas'), 2200);
    }
    if (d.why === 'floor' && d.n < 0) floorCost = -d.n;
    else if (d.why === 'rent' || d.why === 'rent_x2') track('rent', { k: d.why === 'rent_x2' ? 'x2' : 'x1', n: d.n });
  }
  function onFloor(d) {
    if (!floorCost) return;
    track('floor', { k: String(d && d.f), n: floorCost });
    floorCost = 0;
  }
  function onLost(d) {
    const k = d && d.k;
    if (d && d.cap) return;   // a win over the daily limit: nobody took it
    track('lost', { k: d && d.by ? 'p' : 'g' });
    if (k && ftueDone()) lost = { i: k.i, city: cityId(), name: (k.names && k.names[0]) || T('tu manzana', 'your block', 'seu quarteirão'), t: Date.now() };
  }
  // the offer after a lost block waits for the report sheet (S2) to close, or a quiet minute on the map
  function lostOffer() {
    if (!lost || M.sheetOpen() || M.scene !== 'map') return;
    const o = lost, k = o.city === cityId() ? kOf(o.i) : null;   // the city changed since: its button would go to another place
    lost = null;
    if (k && Date.now() - o.t < 30 * 60000 && !(M.own && M.own(k))) offer('lost', { name: o.name, k });
  }
  // the premium row at the tier that makes it worth it: once a week, on a quiet map
  let passTier = 0;
  function onPass(d) { if (d && cfg.offer.passAt > 0 && d.tier >= cfg.offer.passAt) passTier = d.tier; }
  // its last hours: the prizes of the bottom row go on Monday for whoever has earned them and not bought it
  function passLast() {
    if (M.meta && M.meta.shut && M.meta.shut()) { passTier = 0; return; }   // no pass, no offer of it (HQ live.retired.city)
    if (passTier || cfg.offer.passLastH <= 0 || cfg.offer.passAt <= 0 || !M.meta || !M.meta.pass || !M.meta.premium) return;
    const p = M.meta.pass(), left = p.end - Date.now();
    if (left > 0 && left <= cfg.offer.passLastH * 36e5 && p.tier >= cfg.offer.passAt && S().al.passLast !== p.end) passTier = p.tier;
  }
  function passOffer() {
    passLast();
    if (!passTier || M.sheetOpen() || M.scene !== 'map' || Date.now() - lastSlot < 5000 || !M.meta || !M.meta.premium || !M.meta.pass) return;
    const p = M.meta.pass(), s = S();
    const last = p.end - Date.now() <= cfg.offer.passLastH * 36e5, key = last ? 'passLast' : 'pass';
    if (M.meta.premium().on || s.al[key] === p.end) { passTier = 0; return; }
    if (!offer('pass', { tier: p.tier })) return;
    s.al[key] = p.end;
    passTier = 0;
  }
  function onSheetOpen(d) {
    lastCls = (d && d.opt && d.opt.cls) || '';
    if (lastCls === 'wo-sheet') track('report', { k: 'wo' });
  }
  function onSheetClose() {
    if (lastCls === 'wo-sheet' && lost) setTimeout(lostOffer, 500);
    else if (passTier) setTimeout(passOffer, 700);
    lastCls = '';
  }

  // S4's in-duel tools (hammer / freeze) read M.duel.cfg.boost.<id>: the object exists so HQ city.duel.boost.* applies
  function duelNums() { if (M.duel && M.duel.cfg && !M.duel.cfg.boost) M.duel.cfg.boost = { hammer: 40, freeze: 30 }; }
  M.on('boot', () => { S(); duelNums(); applyCfg(); evMake(); });
  M.on('duel:boost', (d) => track('tool', { k: d && d.id }));
  M.on('rules', () => applyCfg());   // a new rule may bring a new tune
  M.on('city:loaded', onLoaded);
  M.on('resume', onResume);
  M.on('tick:minute', () => { live(false); rentCheck(); evShow(); lostOffer(); passOffer(); });
  M.on('ftue', (d) => track('ftue', { k: d && d.step }));
  M.on('duel:start', onDuelStart);
  M.on('duel:end', onDuelEnd);
  M.on('duel:done', onDuelDone);
  M.on('coins', onCoins);
  M.on('meta:floor', onFloor);
  M.on('meta:album', () => { track('album', { k: 'done' }); setTimeout(() => offer('album'), 0); });
  M.on('block:lost', onLost);
  M.on('meta:pass', onPass);
  M.on('sheet:open', onSheetOpen);
  M.on('sheet:close', onSheetClose);
  M.on('hud', evShow);
  // core's interstitial moment (duel.js calls it after the capture flight): the cadence above decides
  M.after = () => interSlot();

  M.money = {
    cfg, get, track, rentX, live: () => live(true), event: evNow,
    rentHours, canFloorAd, floorAd, canBoost, boost, offer: (why, o) => offer(why || 'slot', o),
    floorButton, boostButton, interWhy, breakThen, played, giantLeft, near, buy, applied: () => applied, adsInfo, play, rwOk, canRescue, warAt,
  };
})();
