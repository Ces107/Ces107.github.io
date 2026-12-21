// Teselo 1.5.0 «Ciudad», S8 money + live ops: the city's HQ config, its ad moments (interstitial cadence, rewarded
// placements), the city offer sheet, the funnel analytics and the weekend «Asalto» (server: gamekit-api app/city_events.py).
// Journal and numbers: coord/v140/S8-money.md.
// Retention first: no interstitial on the player's first city day, never in the FTUE, never inside a duel, 90 s apart and
// only from the 2nd duel of a session. Nothing here is read by the duel: paying never changes an opponent. The base game's
// rules stay in force through the bridge: «Sin anuncios» = no interstitial and every ▶ paid at once with no video
// (ads.js instant mode), the game's own caps and gaps; a player without ad consent gets the city offer sheet in the
// interstitial's slot (the base game's house card), with the same caps.
(function () {
  'use strict';
  const M = window.M;
  if (!M) return;
  if (M.loaded) M.loaded.push('money');
  const T = (es, en) => M.T(es, en);
  const GAME = 'teselo';

  // ---------- the numbers (every one is an HQ key: city.money.<path>, see the journal's key list) ----------
  const cfg = {
    inter: { on: true, from: 2, gap: 90, firstDay: false },   // from = duels of this session before one; gap s; firstDay true = day 1 too
    rw: { floor: 1, floorTop: 3, boost: 1, coins: 2, coinsN: 60 },   // a day: free floors by ▶ (up to floor floorTop), night boosts, coin ▶ of +coinsN
    offer: { on: true, perDay: 2, gapMin: 10, first: true },   // the city offer sheet: a day, minutes apart; first = the first «no coins» always
    boost: { on: true, tries: 2, from: 18, to: 3 },   // the night boost: +tries attacks tonight, offered from:00 to to:00 local
    ev: { on: true, pollMin: 5, rent: 2 },   // the weekend «Asalto»: live refresh, rent multiplier while it runs
    session: { gapMin: 5 },   // minutes away that start a new session
  };

  // ---------- state: sv.money ----------
  const DEF = () => ({ v: 1, d0: '', ia: 0, oa: 0, short1: 0, day: null, cfg: {}, ev: null, last: null, paid: [], srv: {}, bq: null, al: {} });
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
  const fmt = (n) => Math.round(n).toLocaleString(M.EN ? 'en' : 'es');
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
    return v !== undefined && typeof v === typeof def ? v : def;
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
  function rewarded(place, cb) {
    const B = M.B;
    if (!B || !B.rewarded) { cb(false); return; }
    let done = false;
    const end = (ok) => {
      if (done) return;
      done = true;
      track('rw', { k: place + ':' + (ok ? 'ok' : 'no') });
      cb(!!ok);
    };
    try { B.rewarded(end, 'city_' + place); } catch (e) {
      if (M.report) M.report('money rewarded', e);
      end(false);
    }
  }

  // every rewarded ad the city shows (S3's double rent, S4's «15 s más», S3's double win, mine) reports 'city:ad' r for
  // S2's ads measure: the frame gets its own view of the bridge (the parent's object stays untouched; core keeps the raw one)
  if (M.B && typeof M.B.rewarded === 'function' && !M.B.s8) {
    const raw = M.B, w = { s8: true };
    for (const k of Object.keys(raw)) {
      const f = raw[k];
      if (typeof f === 'function') Object.defineProperty(w, k, { value: f.bind(raw), enumerable: true, writable: true });
      else Object.defineProperty(w, k, { get: () => raw[k], enumerable: true });
    }
    w.rewarded = (cb, place) => raw.rewarded((ok) => {
      if (ok) M.emit('city:ad', { kind: 'r' });
      if (typeof cb === 'function') cb(ok);
    }, place);
    M.B = w;
  }

  // ---------- interstitial cadence ----------
  let sess = { duels: 0, t0: Date.now() }, lastSlot = 0;
  function interWhy() {
    const s = S();
    if (!cfg.inter.on) return 'off';
    if (!ftueDone()) return 'ftue';
    if (!cfg.inter.firstDay && s.d0 === M.today()) return 'day1';
    if (sess.duels < cfg.inter.from) return 'early';
    if (Date.now() - s.ia < cfg.inter.gap * 1000) return 'gap';
    if (M.scene === 'duel' || M.cur) return 'duel';
    return '';
  }
  // -> Promise<shown> | null (API.md M.after)
  function interSlot() {
    const now = Date.now();
    if (now - lastSlot < 3000) return null;   // duel.js calls M.after right after 'duel:done': one slot
    lastSlot = now;
    if (interWhy()) return null;
    const a = adsInfo(), B = M.B;
    if (a.noAds || a.instant || !B) return null;   // «Sin anuncios», the starter's days, the Club: no interstitial, no card
    S().ia = now;
    M.saveSoon();
    if (a.noConsent) {
      track('inter', { k: 'card' });
      return Promise.resolve(offer('slot'));
    }
    track('inter', { k: 'ask' });
    const fn = B.interstitial || B.after;
    const r = fn ? safe(() => fn.call(B), null) : null;
    if (!r || typeof r.then !== 'function') return null;
    return r.then((shown) => {
      if (shown) { track('inter', { k: 'shown' }); M.emit('city:ad', { kind: 'i' }); }
      return !!shown;
    }, () => false);
  }
  // a city duel is a game for the ads layer's «games between interstitials» floor (ads.js levelEnded), as a level is
  // the game's own per-game hooks (S1's bridge): the ads floor, and a won duel grows the Hucha like a won level
  function duelEnded(won) { const B = M.B; if (B && B.duelEnded) safe(() => B.duelEnded({ won: !!won })); }

  // ---------- the city offer sheet: the game's shop (coins, «Sin anuncios», the starter pack) + a coin ▶ ----------
  const WHY = {
    short: (o) => [T('Te faltan ' + fmt(o.need) + ' monedas', fmt(o.need) + ' coins short'), T('Hay monedas en la Tienda, o mira un anuncio corto.', 'Get coins in the Shop, or watch a short ad.')],
    lost: (o) => [T('Te han quitado ' + o.name, o.name + ' was taken'), T('Gana el duelo y vuelve a ser tuya. Las plantas se pagan con monedas.', 'Win the duel and it is yours again. Floors are paid in coins.')],
    album: () => [T('Ciudad completa', 'City complete'), T('En la próxima ciudad, las plantas también se pagan con monedas.', 'In the next city, floors cost coins too.')],
    slot: () => [T('Tienda', 'Shop'), T('Packs de monedas y «Sin anuncios».', 'Coin packs and «No ads».')],
  };
  function offerOk(why) {
    const s = S(), D = day();
    if (!cfg.offer.on || !ftueDone() || M.scene === 'duel' || M.cur) return false;
    if (why === 'short' && cfg.offer.first && !s.short1) return true;   // the first time out of coins: always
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
  // live: the first-purchase moment), else its shop
  function toShop(why, o) {
    const B = M.B, need = o && o.need;
    if (need > 0 && B && B.needCoins && safe(() => B.needCoins(need, 'city_' + why), false)) return;
    if (B && B.shop) B.shop();
  }
  function offer(why, o) {
    if (!offerOk(why)) return false;
    const B = M.B, shop = !!(B && B.shop), ad = coinAdOk(), s = S(), D = day();
    if (!shop && !ad) return false;
    const t = WHY[why](o || {});
    const buttons = [
      shop ? ['<span>' + T('Tienda', 'Shop') + '</span>', '', () => { track('click', { k: why + ':shop' }); toShop(why, o); }] : null,
      ad ? ['<span>' + T('Ver anuncio', 'Watch an ad') + ' ▶</span><span>+' + fmt(cfg.rw.coinsN) + ' ' + COIN + '</span>', 'g', () => coinAd(why)] : null,
      [T('Ahora no', 'Not now'), 'w', () => track('click', { k: why + ':no' })],
    ];
    M.sheet('<div class="mo"><h2>' + M.esc(t[0]) + '</h2><p>' + M.esc(t[1]) + '</p></div>', buttons, { queue: true, cls: 'mo-sheet' });
    if (why === 'short') s.short1 = s.short1 || Date.now();
    D.offers++;
    s.oa = Date.now();
    M.saveSoon();
    track('offer', { k: why, n: o && o.need });
    return true;
  }
  // out of coins: core's M.spend said no (a floor, a robot chip ...)
  const baseSpend = M.spend;
  M.spend = function (n, why) {
    const ok = baseSpend(n, why);
    if (!ok && n > 0) {
      const need = Math.max(1, Math.round(n - M.coins()));
      track('short', { k: String(why || '').slice(0, 10), n: need });
      setTimeout(() => offer('short', { need }), 0);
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
    });
  }
  const kOf = (k) => (typeof k === 'number' && M.C && M.C.K ? M.C.K[k] : k);
  // a ready-made M.sheet button for S3's build sheet: [label, cls, fn] or null; after() reopens the sheet
  function floorButton(k, after) {
    const kk = kOf(k);
    if (!canFloorAd(kk)) return null;
    return ['<span>' + T('Planta gratis', 'Free floor') + ' ▶</span><span>' + T('1 al día', '1 a day') + '</span>', 'g', () => floorAd(kk, (ok) => {
      if (ok) M.toast(T('Planta construida', 'Floor built'));
      if (after) after(ok);
    })];
  }
  // the same for S7's robot page: tonight's +N attacks
  function boostButton(after) {
    if (!canBoost()) return null;
    return ['<span>' + T('Esta noche', 'Tonight') + ' ▶</span><span>+' + cfg.boost.tries + ' ' + T('ataques', 'attacks') + '</span>', 'g', () => boost((ok) => { if (after) after(ok); })];
  }
  const boostHours = () => {
    const h = new Date().getHours();
    return cfg.boost.from <= cfg.boost.to ? h >= cfg.boost.from && h < cfg.boost.to : h >= cfg.boost.from || h < cfg.boost.to;
  };
  function ownsAny() { const m = M.mine ? M.mine() : null; return !!m && Object.keys(m).some((i) => m[i] && m[i].on); }
  function canBoost() {
    const s = S();
    return cfg.boost.on && !!s.srv.boost && ownsAny() && dayN('boost') < cfg.rw.boost && s.srv.night !== true && rwOk('boost');
  }
  function sendBoost() {
    const q = S().bq;
    if (!q) return;
    M.call('POST', '/v1/city/event/boost', { city: q.city }).then((j) => {
      const s = S();
      s.bq = null;
      if (j && j.ok) s.srv.night = true;
      M.saveSoon();
    }, () => { /* offline: kept in bq, sent with the next live refresh */ });
  }
  function boost(done) {
    rewarded('boost', (ok) => {
      if (ok) {
        dayBump('boost');
        S().bq = { city: cityId(), t: Date.now() };
        sendBoost();
        M.toast(T('Esta noche tu robot ataca ' + cfg.boost.tries + ' veces más', 'Tonight your robot attacks ' + cfg.boost.tries + ' more times'), 3000);
      }
      if (done) done(ok);
    });
  }
  function boostHtml() {
    const base = S().srv.base || 3;
    return '<div class="mo"><h2>' + T('Tu robot esta noche', 'Your robot tonight') + '</h2><p>' +
      T('Cada noche ataca hasta ' + base + ' manzanas. Con un anuncio, ' + cfg.boost.tries + ' más.', 'Each night it attacks up to ' + base + ' blocks. With an ad, ' + cfg.boost.tries + ' more.') + '</p></div>';
  }
  function offerBoost() {
    if (!canBoost() || !boostHours() || !ftueDone() || M.sheetOpen() || S().al.boost === M.today()) return;
    S().al.boost = M.today();
    track('offer', { k: 'boost' });
    M.sheet(boostHtml(), [
      [T('Ver anuncio', 'Watch an ad') + ' ▶', 'g', () => boost()],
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
    for (const e of [S().ev, S().last]) {
      if (!e || e.city !== cityId() || !Number.isFinite(e.starts) || !Number.isFinite(e.ends)) continue;
      const a = Math.max(t0, e.starts), b = Math.min(t1, e.ends);
      if (b > a) h += ((b - a) / 36e5) * (x - 1);
    }
    return h;
  }
  function evEnds(e) {
    const d = new Date(e.ends);
    return d.toLocaleString(M.EN ? 'en' : 'es', { weekday: 'long', hour: '2-digit', minute: '2-digit' });
  }
  // a themed weekend (S10's real calendar: Reyes, Fallas, Día de Muertos ...) names itself; else «Asalto»
  const evName = (e) => (e && e.theme && e.theme.es ? T(String(e.theme.es), String(e.theme.en || e.theme.es)) : T('Asalto', 'Assault'));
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
    evEl.querySelector('.mo-ev-bar u').style.width = pct + '%';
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
      M.esc(topName(x)) + '</b><i>' + fmt(Number(x.wins) || 0) + '</i></li>').join('') + '</ol>';
  }
  function evSheet() {
    const e = evNow();
    if (!e) return;
    track('event', { k: 'tap' });
    const left = Math.max(0, e.goal - e.done);
    const goal = left > 0
      ? T('Faltan ' + fmt(left) + ' duelos ganados en esta ciudad, entre todos.', fmt(left) + ' more duels won in this city, by everyone together.')
      : T('Meta conseguida. El premio llega al terminar.', 'Goal reached. The prize comes when it ends.');
    const when = e.theme ? T('Estos días', 'These days') : T('Fin de semana', 'Weekend');
    M.sheet('<div class="mo">' + evArt(e) + '<h2>' + M.esc(evName(e)) + '</h2><p>' +
      when + T(': el alquiler vale el doble. Cada duelo ganado aquí, de cualquier jugador, suma.', ': rent counts double. Every duel won here, by any player, counts.') + '</p><p>' +
      goal + '</p><p>' + T('Si se llega, ' + fmt(e.prize) + ' monedas para cada jugador que haya ganado un duelo.', 'If it is reached, ' + fmt(e.prize) + ' coins for each player who won a duel.') + '</p><p class="mo-sub">' +
      T('Tus duelos: ', 'Your duels: ') + fmt(e.mine || 0) + ' · ' + T('termina el ', 'ends ') + M.esc(evEnds(e)) + '</p>' + evTop(e) + '</div>',
    [[T('Vale', 'OK'), 'w']], { cls: 'mo-sheet' });
  }
  function evMake() {
    if (evEl || !M.$('ui')) return;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'mu-p mo-ev mu-onmap';
    b.hidden = true;
    const t = document.createElement('b');
    t.textContent = T('Asalto', 'Assault');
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
  // a finished event that reached its goal: the prize, once (the server books it; the client grants the coins)
  function prize() {
    const L = S().last;
    if (!L || L.paid || !L.mine || L.done < L.goal || S().paid.includes(L.id)) return;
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
        T('La ciudad llegó a la meta. Gracias por tus ' + fmt(L.mine) + ' duelos.', 'The city reached the goal. Thanks for your ' + fmt(L.mine) + ' duels.') + '</p></div>',
      [[T('Vale', 'OK'), '']], { queue: true, cls: 'mo-sheet' });
    }, () => { /* offline: asked again at the next refresh */ });
  }
  function liveDone(j) {
    busy = false;
    if (!j || typeof j !== 'object') return;
    const s = S();
    if (j.cfg && typeof j.cfg === 'object') { s.cfg = cityKeys(j.cfg, {}); applyCfg(); }
    s.ev = j.event && j.event.ends > Date.now() ? j.event : null;
    s.last = j.last || null;
    s.srv = { boost: !!(j.boost && j.boost.on), night: !!(j.boost && j.boost.tonight), base: (j.boost && j.boost.base) || 3 };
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
    M.call('GET', '/v1/city/event', { city: id, cc, arm: tuneId() }).then(liveDone, () => { busy = false; });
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
    rentCheck();
    evShow();
    live(true);
  }
  function onResume(e) {
    if (!e || e.boot) return;
    if (e.awayMs > cfg.session.gapMin * 60000) { sess = { duels: 0, t0: Date.now() }; track('open', { k: 'resume', n: Math.round(e.awayMs / 6e4) }); }
    live(false);
  }
  function onDuelStart(d) {
    const o = d && d.opp;
    albumAt = albumHave();
    track('duel', { k: OPP(o), n: d && d.k && d.k.cells ? d.k.cells.length : 0, lvl: o && o.lvl, gene: genes(M.rules && M.rules.R) });
    if (o && o.revenge) track('revenge', { k: OPP(o) });
  }
  function onDuelEnd(d) {
    if (!d) return;
    if (!d.cont) { sess.duels++; duelEnded(d.won); }
    track(d.won ? 'win' : 'lose', { k: OPP(d.opp) + (d.cont ? 'c' : ''), n: d.secs, me: d.me, rv: d.rv, gene: genes(d.rule), lvl: d.opp && d.opp.lvl });
    if (d.won) evWin();
  }
  function onDuelDone(d) {
    const a = albumHave();
    if (albumAt >= 0 && a > albumAt) track('card', { n: a - albumAt });
    albumAt = -1;
    interSlot();
    if (d && d.won) setTimeout(offerBoost, 600);
  }
  function onCoins(d) {
    if (!d) return;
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
    track('lost', { k: d && d.by ? 'p' : 'g' });
    if (k && ftueDone()) lost = { name: (k.names && k.names[0]) || T('tu manzana', 'your block'), t: Date.now() };
  }
  // the offer after a lost block waits for the report sheet (S2) to close, or a quiet minute on the map
  function lostOffer() {
    if (!lost || M.sheetOpen() || M.scene !== 'map') return;
    const o = lost;
    lost = null;
    if (Date.now() - o.t < 30 * 60000) offer('lost', { name: o.name });
  }
  function onSheetOpen(d) {
    lastCls = (d && d.opt && d.opt.cls) || '';
    if (lastCls === 'wo-sheet') track('report', { k: 'wo' });
  }
  function onSheetClose() {
    if (lastCls === 'wo-sheet' && lost) setTimeout(lostOffer, 500);
    lastCls = '';
  }

  M.on('boot', () => { S(); applyCfg(); evMake(); });
  M.on('rules', () => applyCfg());   // a new rule may bring a new tune
  M.on('city:loaded', onLoaded);
  M.on('resume', onResume);
  M.on('tick:minute', () => { live(false); rentCheck(); evShow(); lostOffer(); });
  M.on('ftue', (d) => track('ftue', { k: d && d.step }));
  M.on('duel:start', onDuelStart);
  M.on('duel:end', onDuelEnd);
  M.on('duel:done', onDuelDone);
  M.on('coins', onCoins);
  M.on('meta:floor', onFloor);
  M.on('meta:album', () => { track('album', { k: 'done' }); setTimeout(() => offer('album'), 0); });
  M.on('block:lost', onLost);
  M.on('sheet:open', onSheetOpen);
  M.on('sheet:close', onSheetClose);
  M.on('hud', evShow);
  // core's interstitial moment (duel.js calls it after the capture flight): the cadence above decides
  M.after = interSlot;

  M.money = {
    cfg, get, track, rentX, live: () => live(true), event: evNow,
    rentHours, canFloorAd, floorAd, canBoost, boost, offer: (why, o) => offer(why || 'slot', o),
    floorButton, boostButton, interWhy, applied: () => applied, adsInfo,
  };
})();
