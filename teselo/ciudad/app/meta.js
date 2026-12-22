// Teselo 1.5.0 «Ciudad», S3 meta: duel pay, rent, floors, defence, album, daily missions, streak chest, double rent.
// Plain browser JS on the shared namespace M (core.js: coins / spend / grant go through the game's bridge). The numbers and
// the week they were sized for: coord/v140/S3-meta.md; all of them sit in M.meta.cfg so the lead can retune in one place.
// Nothing here is read by the duel except defence(k), and no coin ever changes an opponent: pay is computed after the duel.
// Who owns a block is core's (M.own(k), sv.own); this file keeps per block: floors, rent clock, banked rent, lost flag.
'use strict';
(function () {
  const M = window.M;
  if (!M) return;
  if (M.loaded) M.loaded.push('meta');
  const T = (es, en, pt) => M.T(es, en, pt);
  const esc = (s) => M.esc(s);
  const cfg = {
    cost: [0, 50, 90, 140, 220, 360],     // coins to build floor f (1..5); R3: the next floor stays about two won duels away
    rent: [0.35, 0.7, 1.05, 1.4, 1.75, 2.1], // coins per hour of a block with f floors (x the network, x1.25 a whole district)
    town: 5,                              // my home (the first block I hold in a city, until I lose it) pays x(1 + 5): with one
                                          // floor 34 coins over a night. The others pay the plain rate, so a new block never
                                          // lowers the total (R3: a bonus shared by all the blocks did, 33.6 -> 31.8)
    cap: 8,                               // hours of rent a block holds
    def: [0, 0.5, 1, 1.5, 2, 3],          // extra seconds for the robot that defends a block with f floors (S7's sim, 23:11:
                                          // 2 s made a block unbeatable on steal days; 1 s holds 17 of 20 nights)
    hgt: [1, 1.35, 1.7, 2.05, 2.4, 2.75], // height factor of an owned block with f floors (core's grey is 0.22)
    win: { base: 20, per: 0.8 },          // a won duel: round5(base + per x squares of the block)
    opp: { robot: 1.25, lvl: 0.05, robotMax: 1.75, boss: 1.5, floor: 0.1 },
    war: [21, 22],                        // local hours of the x2
    close: 0.1, cons: 10,                 // a loss by <= 10 % of the points scored (or 2 squares) pays 10
    chest: [40, 60, 80, 100, 130, 160, 250],
    gift: [0, 1, 2, 0, 1, 0, 3],          // with the chest of day 1..7: 1 a free floor, 2 a roof, 3 a face (looks in the first week only)
    album: 1500, albumAt: [0.25, 0.5, 0.75], albumPay: [100, 150, 200],   // the whole album, and on the way
    chestDbl: 1,                          // the day's chest doubles with a ▶ (0 = no)
    allBonus: 40, dblMin: 20, rentMin: 12, maxF: 5,
    net: { per: 0.08, max: 1.8 }, nbGap: 30,   // the network (lead 23:4x): my blocks touching across a street (<= 30 m apart)
                                          // form groups; each one's blocks earn x(1 + 0.08 (size - 1)), at most x1.8 (only the biggest one's did:
                                          // when another group outgrew it the total fell)
    awayMin: 30,                          // minutes away before the welcome sheet offers the rent
    dblDuel: 3,                           // won duels a day whose pay a rewarded ad can double (keeps the week table)
    // round 2: districts, streets, the weekly pass, the city shop's prices
    hot: 2,                                    // the block of the day: a win there pays x2
    boost: { vault: { h: 16, days: 7, p: 1200 }, ins: { days: 3, p: 600 } },   // the shop's upgrades
    deal: 0.3,                                 // the shop's look of the day: -30 %
    dist: { rent: 0.25, pay: 100, per: 20 },   // a whole district: rent +25 % on its blocks; once: 100 + 20 a block
    street: { pay: 40, ang: 20, max: 16 },     // a whole street (3-6 blocks in a line, within ang degrees): once 40
    pass: { over: 80, overPay: 25,      // after the last tier: every 80 points, 25 coins (a heavy player ends the 30 tiers on day 3)
      price: 900, need: 30, per: 1.5, win: 10, loss: 3, floor: 8, rent: 0.1, mission: 10, all: 10, card: 5, chest: 10, district: 30, street: 10, ach: 20 },
    price: { roof: [300, 450, 600, 800, 1000, 1300, 1800, 2500], face: [0, 300, 450, 600, 800, 1000, 1500, 2500], flag: [0, 400, 800, 1200, 2000] },
  };
  // HQ can retune any number above without an APK: the game's config live.city.meta (same keys, same shapes) through the
  // bridge's live(); anything of another shape is ignored
  const okNum = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
  function mergeCfg(dst, src) {
    for (const key of Object.keys(dst)) {
      const d = dst[key], v = src[key];
      if (v === undefined || v === null) continue;
      if (typeof d === 'number' && okNum(v)) dst[key] = v;
      else if (Array.isArray(d) && Array.isArray(v) && v.length === d.length && v.every(okNum)) dst[key] = [...v];
      else if (d && typeof d === 'object' && !Array.isArray(d) && typeof v === 'object') mergeCfg(d, v);
    }
  }
  function liveCfg() {
    try {
      const L = M.B && M.B.live ? M.B.live() : null;
      if (L && L.meta && typeof L.meta === 'object') mergeCfg(cfg, L.meta);
    } catch (e) { if (M.report) M.report('meta cfg', e); }
  }
  const MIS = {
    win3: { g: 'win', ev: 'win', n: 3, pay: 50, es: 'Gana 3 duelos', en: 'Win 3 duels' },
    win2: { g: 'win', ev: 'win', n: 2, pay: 35, es: 'Gana 2 duelos', en: 'Win 2 duels' },
    floor2: { g: 'floor', ev: 'floor', n: 2, pay: 40, es: 'Construye 2 plantas', en: 'Build 2 floors' },
    floor1: { g: 'floor', ev: 'floor', n: 1, pay: 25, es: 'Construye 1 planta', en: 'Build 1 floor' },
    collect2: { g: 'rent', ev: 'collect', n: 2, pay: 30, es: 'Recoge el alquiler 2 veces', en: 'Collect rent twice' },
    rent60: { g: 'rent', ev: 'rent', n: 60, pay: 35, es: 'Recoge 60 monedas de alquiler', en: 'Collect 60 coins of rent' },
    named: { g: 'take', ev: 'named', n: 1, pay: 40, es: 'Gana una manzana con nombre', en: 'Win a block with a named building' },
    big: { g: 'take', ev: 'big', n: 1, pay: 40, es: 'Gana una manzana de 50 casillas o más', en: 'Win a block of 50 squares or more' },
    back: { g: 'take', ev: 'back', n: 1, pay: 50, es: 'Recupera una manzana que perdiste', en: 'Take back a block you lost', need: 'lost' },
    margin: { g: 'skill', ev: 'margin', n: 1, pay: 45, es: 'Gana por 10 casillas o más', en: 'Win by 10 squares or more' },
    fast: { g: 'skill', ev: 'fast', n: 1, pay: 40, es: 'Gana un duelo en menos de 45 segundos', en: 'Win a duel in under 45 seconds' },
    war: { g: 'skill', ev: 'war', n: 1, pay: 50, es: 'Gana un duelo entre las 21:00 y las 22:00', en: 'Win a duel between 9 and 10 pm' },
    cards2: { g: 'card', ev: 'card', n: 2, pay: 45, es: 'Consigue 2 cartas nuevas', en: 'Get 2 new album cards', need: 'cards' },
    hot: { g: 'take', ev: 'hot', n: 1, pay: 50, es: 'Gana la manzana del día', en: 'Win the block of the day' },
    rival: { g: 'take', ev: 'rival', n: 1, pay: 60, es: 'Gana una manzana al robot de otro jugador', en: "Win a block from another player's robot", need: 'rivals' },
  };
  // owner colours: one more for each city whose album is complete (the first is gold)
  const COLS = [['#d9a441', 'Oro', 'Gold'], ['#c8553d', 'Teja', 'Brick'], ['#3f8f6f', 'Verde', 'Green'], ['#6c5fb5', 'Violeta', 'Violet'],
    ['#2c7fb8', 'Azul', 'Blue'], ['#e07a9a', 'Rosa', 'Pink'], ['#e9e4d4', 'Marfil', 'Ivory'], ['#222b2c', 'Pizarra', 'Slate']];
  const COIN = '<i class="me-c"></i>';
  // the lead's stickers (art/city/*.webp, 160 px, drawn at 40-64 px): sheet headers and the rent marker on the map
  const ART = (n, cls) => '<img class="' + (cls || 'me-art') + '" src="art/city/' + n + '.webp" alt="" draggable="false">';
  const rentImg = typeof Image === 'function' ? new Image() : null;   // no Image (not a browser): the drawn coin stays
  if (rentImg) { rentImg.decoding = 'async'; rentImg.src = 'art/city/rent.webp'; }

  // ---------- state: sv.meta (core creates it as {}) ----------
  // dz / sz: districts and streets already paid (per city); sk: the shop's looks; ps: the weekly pass
  const DEF = () => ({ v: 1, b: {}, cards: {}, done: {}, ms: {}, mig: {}, cols: [], col: null, day: null, st: { last: '', n: 0 }, ld: null, tips: {}, ap: {}, nc: {}, hm: {},
    free: 0, vis: {}, lt: {}, lg: {}, dz: {}, sz: {}, sk: { r: null, f: null, g: null, own: [] }, ps: { w: -1, pts: 0, tier: 0, seen: 0, ad: '' } });
  let metaObj = null;
  // style hooks call this every frame: after the first fill it is one comparison
  function S() {
    const sv = M.sv;
    if (metaObj && sv.meta === metaObj) return metaObj;
    if (!sv.meta || typeof sv.meta !== 'object') sv.meta = {};
    const m = sv.meta, d = DEF();
    for (const k of Object.keys(d)) if (m[k] === undefined || m[k] === null) m[k] = d[k];
    metaObj = m;
    return m;
  }
  const saveSoon = () => { if (M.saveSoon) M.saveSoon(); else M.save(); };
  let city = null, cards = [], cardsOf = {}, toasts = [], hudEl = null;
  const cityId = () => city || M.sv.city || '';
  const ki = (k) => {
    if (k === null || k === undefined) return -1;
    if (typeof k === 'number') return k;
    return typeof k.i === 'number' ? k.i : -1;
  };
  const K = (i) => (M.C && M.C.K ? M.C.K[i] || null : null);
  const blocks = () => { const st = S(), id = cityId(); if (!st.b[id]) { st.b[id] = {}; } return st.b[id]; };
  const rec = (i) => blocks()[i] || null;
  const isMine = (k) => { const x = typeof k === 'number' ? K(k) : k; return !!(x && M.own && M.own(x)); };
  const fmt = (n) => Math.round(n).toLocaleString(M.EN ? 'en' : 'es');
  const secs = (v) => v.toLocaleString(M.EN ? 'en' : 'es') + ' s';
  const r5 = (n) => Math.max(5, Math.round(n / 5) * 5);
  const pad = (n) => (n < 10 ? '0' : '') + n;
  const dayKey = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const today = () => dayKey(new Date());
  const yesterday = () => { const d = new Date(); d.setDate(d.getDate() - 1); return dayKey(d); };
  const war = () => { const h = new Date().getHours(); return h >= cfg.war[0] && h < cfg.war[1]; };
  function hash(s) {
    let h = 2166136261;
    for (const ch of s) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  const emit = (e, d) => { try { M.emit(e, d); } catch (err) { if (M.report) M.report('meta', err); } };

  // ---------- coins: core's wallet (the game's real coins through the bridge) ----------
  const coins = () => M.coins();
  function grant(n, why) { if (n > 0) M.grant(Math.round(n), why); }
  // coins fly from a screen point to the HUD's coin pill (S5's look.js); nothing when it is not there
  function fly(x, y, n) { try { if (M.look && M.look.coinFly) M.look.coinFly(x, y, n); } catch (e) { /* cosmetic */ } }
  function flyFromBlock(k, n) {
    if (!k || !M.P) return;
    const m = M.mid(k), p = M.P(m[0], m[1], 0);
    fly(p[0], p[1], n);
  }
  function flyFromEl(el, n) {
    if (!el || !el.getBoundingClientRect) { fly((M.W || innerWidth) / 2, (M.H || innerHeight) / 2, n); return; }
    const r = el.getBoundingClientRect();
    fly(r.left + r.width / 2, r.top + r.height / 2, n);
  }
  // R3 first.js: how far a new player is (won duels) and whether a part of the map is already there for them
  const newbie = (w) => !!M.first && M.first.wins() < w && M.first.days() < 1;
  const seenPart = (name) => !M.first || M.first.shows(name);
  // several things said in one moment become one toast
  function toast(t) {
    toasts.push(t);
    if (toasts.length > 1) return;
    setTimeout(() => { const s = toasts.join(' · '); toasts = []; M.toast(s, 2800); }, 0);
  }

  // ---------- rent ----------
  // neighbours: playable blocks whose boxes are <= nbGap metres apart (street width), computed once per city
  let NB = [];
  const gapOf = (a, b) => Math.max(a.x0 - b.x1, b.x0 - a.x1, a.y0 - b.y1, b.y0 - a.y1);
  function makeNeighbours() {
    NB = [];
    const p = M.play || [];
    for (const a of p) NB[a.i] = p.filter((b) => b !== a && gapOf(a, b) <= cfg.nbGap).map((b) => b.i);
  }
  // my networks: connected groups of my blocks over NB, refreshed after every change of hands (start / stop bank first)
  let NET = { groups: [], best: -1 }, netOf = [], netSig = '';
  function netGroup(i, seen) {
    const g = [], todo = [i];
    seen[i] = 1;
    while (todo.length) {
      const a = todo.pop();
      g.push(a);
      for (const j of NB[a] || []) {
        if (seen[j] || !isMine(j)) continue;
        seen[j] = 1;
        todo.push(j);
      }
    }
    return g.sort((x, y) => x - y);
  }
  function netRefresh() {
    const seen = {}, groups = [];
    netOf = [];
    for (const k of M.play || []) {
      if (seen[k.i] || !isMine(k.i)) continue;
      groups.push(netGroup(k.i, seen));
    }
    let best = -1;
    groups.forEach((g, n) => {
      for (const i of g) netOf[i] = n;
      if (best < 0 || g.length > groups[best].length) best = n;
    });
    NET = { groups, best };
    netNews();
    const sig = groups.map((g) => g.join(',')).join('|') + '#' + best;
    if (sig === netSig) return;
    netSig = sig;
    emit('meta:network', { best, size: netSize(), groups: groups.length });   // S5 / S14 redraw their lines (M.meta.network())
  }
  // a rival who takes the block that joined two parts cuts the network: say so (the war report says who)
  let netBest = -1, netCity = '';
  function netNews() {
    const at = M.sv.city, was = netCity === at ? netBest : -1, now = netSize();   // another city's network was not cut, it is elsewhere (cityId() still says the old one while the new one loads)
    netBest = now; netCity = at;
    if (now >= 3) tip('net', 1, T('Tus manzanas unidas forman una red: cuanto más grande, más alquiler da cada una.', 'Your joined blocks form a network: the bigger it is, the more rent each one pays.'));
    if (was > 0 && was - now > 1) toast(T('Te han cortado la red: ahora es de ' + now + ' manzanas', 'Your network was cut: it is ' + now + ' blocks now'));
  }
  const netSize = () => (NET.best >= 0 ? NET.groups[NET.best].length : 0);
  const netMultOf = (n) => Math.min(cfg.net.max, 1 + cfg.net.per * Math.max(0, n - 1));
  const inBest = (i) => NET.best >= 0 && netOf[i] === NET.best;
  function mineNear(i) {
    const l = NB[i];
    if (!l) return 0;
    let n = 0;
    for (const j of l) if (isMine(j)) n++;
    return n;
  }
  const groupN = (i) => (netOf[i] === undefined ? 1 : NET.groups[netOf[i]].length);
  const nbMult = (i) => netMultOf(groupN(i));
  const capH = () => (upOn('vault') ? cfg.boost.vault.h : cfg.cap);   // the safe doubles what a block holds
  const teamMult = (i) => (M.team && M.team.rentMult ? M.team.rentMult(i) : 1);   // S12: a district held whole by my team
  // my home: S().hm[city]. Lost = the tallest of the others, for good (counted again after every change of hands, once the
  // rent is banked)
  let onN = 0;
  const homeOf = () => { const h = S().hm[cityId()]; return h === undefined ? -1 : h; };
  function countOn() {
    const o = blocks(), on = Object.keys(o).filter((i) => o[i].on), h = o[homeOf()];
    onN = on.length;
    if ((h && h.on) || !onN) return;
    on.sort((a, b) => (o[b].f || 0) - (o[a].f || 0) || o[a].t - o[b].t);
    S().hm[cityId()] = Number(on[0]);
  }
  const multOf = (b) => (b.i !== undefined && b.i === homeOf() ? 1 + cfg.town : 1) * (b.i === undefined ? 1 : nbMult(b.i) * distMult(b.i) * teamMult(b.i));
  const rate = (b) => cfg.rent[b.f || 0] * multOf(b);
  // freeze every block's rent so far (before a neighbour changes hands, the rates change)
  function bankAll(now) { const o = blocks(); for (const i of Object.keys(o)) if (o[i].on) { o[i].a = pend(o[i], now); o[i].t = now; } }
  function pend(b, now) {
    if (!b) return 0;
    if (!b.on) return b.a || 0;
    const h = M.money ? M.money.rentHours(b.t, now) : Math.max(0, (now - b.t) / 36e5);   // S8: an Asalto's hours count double
    const x = M.money && h > Math.max(0, now - b.t) / 36e5 + 1e-6 ? Math.max(1, M.money.cfg.ev.rent) : 1;   // R3 money: event hours in this period: the cap grows with them, also after the end
    const held = Number((S().bo || {}).vault) > b.t ? cfg.boost.vault.h : cfg.cap;   // the safe ran out since: what it held stays
    return Math.max(b.a || 0, Math.min((b.a || 0) + rate(b) * h, rate(b) * held * x));   // a slower rate never takes banked coins
  }
  M.on('money:rent', () => { bankAll(Date.now()); saveSoon(); });   // R3 money: an event starts, ends or is forgotten
  function pendAll(now) {
    const o = blocks();
    let s = 0;
    for (const i of Object.keys(o)) s += pend(o[i], now);
    return s;
  }
  // when the first block is full (for the dot on Inicio's «Ciudad»); 0 = no blocks
  function fullAt(frac) {
    const o = blocks(), part = frac || 1;
    let t = 0;
    for (const i of Object.keys(o)) {
      const b = o[i];
      if (!b.on) continue;
      const left = (rate(b) * capH() * part - (b.a || 0)) / rate(b);
      const at = b.t + Math.max(0, left) * 36e5;
      if (!t || at < t) t = at;
    }
    return Math.round(t);
  }
  const anyFull = () => { const t = fullAt(); return t > 0 && t <= Date.now(); };
  function collect(k, x, fromEl) {
    const o = blocks(), now = Date.now();
    let n = 0;
    // the whole of what the button said: the cents are rounded once, not a block at a time (+126 paid 124)
    const l = k === null ? Object.values(o) : [o[k]].filter(Boolean);
    for (const b of l) { n += pend(b, now); b.a = 0; b.t = now; }
    const w = Math.floor(n);
    if (l.length) l[0].a = n - w;
    n = w;
    n *= x || 1;
    if (n <= 0) return 0;
    grant(n, x > 1 ? 'rent_x2' : 'rent');
    if (k === null) flyFromEl(fromEl || hudPart('rent'), n);
    else flyFromBlock(K(k), n);
    bump('collect', 1);
    bump('rent', n);
    passAdd(n * cfg.pass.rent);
    count('rent', n);
    emit('meta:collect', { n, k });
    saveSoon(); hud(); badge();
    return n;
  }
  // Inicio's dot (S1): only when a visit is worth it, a block holding half its 8 h of rent or more, or the day's chest
  function worthVisit(now) {
    const o = blocks();
    for (const i of Object.keys(o)) {
      const b = o[i];
      if (b.on && pend(b, now) >= Math.max(1, rate(b) * capH() * 0.5)) return true;
    }
    return false;
  }
  function badge() {
    if (!M.badge) return;
    const now = new Date(), midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime();
    const half = fullAt(0.5), at = half ? Math.min(half, midnight) : midnight;   // tomorrow's chest lights it too
    // what waits right now, for the pill on Inicio's button: coins at t, coins an hour, the most they reach, the chest
    const o = blocks(), on = Object.keys(o).map((i) => o[i]).filter((b) => b.on), sum = (f) => on.reduce((t, b) => t + f(b), 0);
    const wait = { t: now.getTime(), a: Math.floor(pendAll(now.getTime())), r: sum(rate), max: Math.floor(sum((b) => rate(b) * capH())), day: S().st.last, chest: chestPay(chestDue() ? streakNext() : streakNow() + 1), first: chestPay(1) };
    M.badge({ wait, rent: worthVisit(now.getTime()) || (!!city && chestDue()), rentAt: at, note: rentNote(now.getTime()) });
  }
  // ---------- the rent reminder: the game's Avisos (notify.js, through S1's 'city' source) read badge.note = {at, n, city,
  // es, en} and schedule it with their own consent, caps and quiet hours. at = the first moment, at the player's usual
  // hour, when my blocks hold ~80 % of their cap; never 23:00-09:00 here either ----------
  function learnHour() {
    const st = S(), h = new Date().getHours();
    st.hrs = [...(st.hrs || []), h].slice(-20);   // the hours the city was opened, the last 20
    saveSoon();
  }
  function usualHour() {
    const hs = (S().hrs || []).filter((h) => h >= 9 && h < 23);
    if (!hs.length) return 19;
    const n = new Array(24).fill(0);
    for (const h of hs) n[h]++;
    let best = hs[hs.length - 1];
    for (let h = 9; h < 23; h++) if (n[h] > n[best]) best = h;
    return best;
  }
  // hours from now until the blocks hold `part` of their summed cap (0 = already; -1 = never: no blocks)
  function hoursTo(part, now) {
    const o = blocks(), on = Object.keys(o).map((i) => o[i]).filter((b) => b.on);
    if (!on.length) return -1;
    const full = on.reduce((t, b) => t + rate(b) * capH(), 0);
    for (let h = 0; h <= capH(); h += 0.25) {
      const v = on.reduce((t, b) => t + pend(b, now + h * 36e5), 0);
      if (v >= full * part) return h;
    }
    return capH();
  }
  function rentNote(now) {
    const h = hoursTo(0.8, now);
    if (h < 0 || !city) return null;
    const ready = now + h * 36e5, d = new Date(ready), uh = Math.max(10, Math.min(20, usualHour()));   // after 21:00 the game's quiet hours move a note to the next morning
    const ask = M.sv.first && M.sv.first.ask ? 1 : 0;   // «Avísame mañana» was tapped: ui.js puts this note first that day
    d.setHours(uh, 0, 0, 0);
    if (d.getTime() < ready) d.setDate(d.getDate() + 1);
    const at = d.getTime(), n = Math.floor(pendAll(at)), name = cityName(city);
    // tomorrow's visit: the chest and its gift say more than the rent
    if (dayKey(d) !== today() && !chestDue()) {
      const w = tomorrow();
      const g = (x) => (x ? T(' y ', ' and ', ' e ') + x : '');
      return { at, n, ask, city, es: 'Cofre del día ' + w.n + ': +' + w.pay + g(w.gift) + '. Y ' + fmt(n) + ' monedas de alquiler en ' + name,
        pt: 'Baú do dia ' + w.n + ': +' + w.pay + g(w.gift) + '. E ' + fmt(n) + ' moedas de aluguel em ' + name,
        en: 'Chest of day ' + w.n + ': +' + w.pay + g(w.gift) + '. And ' + fmt(n) + ' coins of rent in ' + name };
    }
    if (n < cfg.dblMin) return null;
    return { at, n, ask, city, es: 'Tu alquiler está listo: ' + fmt(n) + ' monedas en ' + name, pt: 'Seu aluguel está pronto: ' + fmt(n) + ' moedas em ' + name, en: 'Your rent is ready: ' + fmt(n) + ' coins in ' + name };
  }

  // ---------- my blocks: start / stop the rent clock, floors, cards ----------
  function start(i, quiet) {
    const o = blocks(), now = Date.now();
    if (!o[i]) o[i] = { i, on: 0, f: 0, t: now, a: 0 };
    const b = o[i];
    b.i = i;
    if (b.on) return;
    bankAll(now);
    b.on = 1; b.t = now;
    countOn();
    if (b.lost) { b.lost = 0; b.back = now; }
    giveCards(i, quiet);
    districtsCheck(quiet);
    saveSoon();
  }
  function stop(i) {
    const b = rec(i);
    if (!b || !b.on) return;
    const now = Date.now();
    bankAll(now);
    b.on = 0; b.lost = 1;
    countOn();
    if (!upOn('ins')) b.f = Math.max(0, (b.f || 0) - 1);   // insured: the floors wait for me
    districtsCheck(true);
    saveSoon();
    emit('meta:floor', { k: i, f: b.f });
  }
  // the phone's clock was ahead and went back: a block counts its rent from now, not from a time still to come
  function clockBack(now) { const o = blocks(); for (const i of Object.keys(o)) if (o[i].t > now) o[i].t = now; }
  // core's map is the truth: blocks it says are mine start renting, the others stop (the grey's decay while away too)
  // core has moved on to another city, onCity has not run yet: M.play is the new city's, blocks() still the old one's
  const between = () => !!city && city !== M.sv.city;
  function reconcile() {
    if (!M.play || between()) return;
    const st = S(), first = !st.mig[cityId()];
    clockBack(Date.now());
    for (const k of M.play) {
      const mine = isMine(k), b = rec(k.i);
      if (mine && !(b && b.on)) { start(k.i, true); if (first) oldFloors(k); } else if (!mine && b && b.on) stop(k.i);
      if (mine) serverFloors(k);
    }
    if (first) { st.mig[cityId()] = 1; saveSoon(); }
    districtsCheck(true);
  }
  // the server's map (S2) may know more floors on my block (built on another phone, or taken with the old owner's floors - 1),
  // or fewer (1.4.0's floors, an insured block taken and won back): the higher number stands, and the server gets the rest
  function serverFloors(k) {
    const o = M.world && M.world.ownerOf ? M.world.ownerOf(k) : null, b = rec(k.i);
    if (!o || !o.mine || !b) return;
    const f = Math.max(0, Math.min(cfg.maxF, Math.trunc(Number(o.floors) || 0)));
    if (f > (b.f || 0)) b.f = f;
    else if (f < (b.f || 0) && M.world.raise) M.world.raise(k, b.f);
  }
  // a floor paid for a block that was somebody else's by then: the coins back, the floor off
  function floorBack(d) {
    const b = (S().b[d.city] || {})[d.block];
    if (b) b.f = Math.max(0, (b.f || 0) - d.n);
    grant(d.coins, 'floor_back');
    toast(T('Esa manzana ya no era tuya. Te devolvemos ' + fmt(d.coins) + ' monedas', 'That block was no longer yours. You get ' + fmt(d.coins) + ' coins back',
      'Esse quarteirão já não era seu. Devolvemos ' + fmt(d.coins) + ' moedas'));
    saveSoon(); hud();
  }
  // a 1.4.0 block won l times stood taller: it starts with l - 1 floors (at most 3)
  function oldFloors(k) {
    const o = M.own(k), b = rec(k.i);
    if (o && b) b.f = Math.min(3, Math.max(0, (o.l || 1) - 1));
  }
  function build(k, free) {
    const i = ki(k), b = rec(i);
    if (!b || !b.on || (b.f || 0) >= cfg.maxF) return false;
    const cost = free ? 0 : cfg.cost[(b.f || 0) + 1];
    if (!free && !M.spend(cost, 'floor')) return false;
    const now = Date.now();
    b.a = pend(b, now); b.t = now;
    b.f = (b.f || 0) + 1;
    if (M.world && M.world.build) M.world.build(K(i), b.f, cost);
    saveSoon();
    bump('floor', 1);
    passAdd(cfg.pass.floor);
    count('floor', 1);
    emit('meta:floor', { k: i, f: b.f });
    ftueDone();
    M.kick();
    hud();
    return true;
  }
  const ftueDone = () => { if (M.ftue && M.ftue.step === 'build') M.ftue.done('build'); };

  // ---------- album ----------
  // a named card is keyed by its name (it survives a new cut of the city data), a nameless block by its number
  function makeCards() {
    cards = []; cardsOf = {};
    const seen = {};
    (M.play || []).forEach((k) => {
      const names = k.names && k.names.length ? k.names : [null];
      cardsOf[k.i] = names.map((nm) => {
        let id = nm ? 'n:' + nm : 'k:' + k.i;
        if (seen[id]) id += '#' + k.i;
        seen[id] = 1;
        const c = { id, k, n: k.i + 1, name: nm || T('Manzana ', 'Block ') + (k.i + 1), named: !!nm };   // the same number as the flags, the news and the pushes
        cards.push(c);
        return c;
      });
    });
  }
  const cardIds = (i) => cardsOf[i] || [];
  const haveOf = (id) => { const st = S(); if (!st.cards[id]) { st.cards[id] = {}; } return st.cards[id]; };
  function giveCards(i, quiet) {
    const have = haveOf(cityId());
    let fresh = 0, first = null;
    for (const c of cardIds(i)) {
      if (have[c.id]) continue;
      have[c.id] = 1; fresh++;
      if (!first) first = c;
    }
    if (!fresh) return;
    if (!quiet) {
      const st = S();
      st.nc[cityId()] = (st.nc[cityId()] || 0) + fresh;   // new since the album was last opened: the rail's red count
      if (seenPart('album')) toast(fresh === 1 ? T('Carta nueva: ', 'New card: ') + first.name : fresh + T(' cartas nuevas', ' new cards'));
      bump('card', fresh);
      passAdd(fresh * cfg.pass.card);
      count('card', fresh);
    }
    albumCheck(quiet);
  }
  function album(id) {
    const have = haveOf(id || cityId());
    let h = 0;
    for (const c of cards) if (have[c.id]) h++;
    return { have: h, total: cards.length };
  }
  // a quarter, half, three quarters of the album pay on the way
  function milestones(id, a, st, quiet) {
    let m = st.ms[id] || 0;
    while (m < cfg.albumAt.length && a.have >= Math.ceil(a.total * cfg.albumAt[m])) {
      grant(cfg.albumPay[m], 'album');
      if (!quiet) toast(T('Álbum al ', 'Album at ') + Math.round(cfg.albumAt[m] * 100) + ' % +' + cfg.albumPay[m]);
      m++;
    }
    st.ms[id] = m;
  }
  function albumCheck(quiet) {
    const id = cityId(), st = S(), a = album(id);
    if (!a.total) return;
    st.ap[id] = [a.have, a.total];
    milestones(id, a, st, quiet);
    if (a.have < a.total || st.done[id]) return;
    st.done[id] = today();
    st.free = (st.free || 0) + 1;   // the next city's first block is free
    atLeast('gold', Object.keys(st.done).filter((c) => st.done[c]).length);
    const col = COLS[st.cols.length % COLS.length][0];
    if (!st.cols.includes(col)) st.cols.push(col);
    grant(cfg.album, 'album');
    saveSoon();
    emit('meta:album', { id, col });
    if (!quiet) setTimeout(albumDone, 1200);
  }
  function albumDone() {
    sheet('<div class="me">' + ART('flag', 'me-art me-art-l') + '<h2>' + T('Ciudad completa', 'City complete') + '</h2><p class="me-big">+' + fmt(cfg.album) + ' ' + COIN + '</p>' +
      '<p>' + T('Tienes todas las cartas. La ciudad es de oro en tu colección y tu primera manzana en otra ciudad será gratis.',
        'You have every card. The city is gold in your collection, and your first block in another city is free.') + '</p>' +
      '<p>' + T('Elige el color de tus manzanas:', 'Pick the colour of your blocks:') + '</p>' + colours() + '</div>',
    [[T('Otra ciudad', 'Another city'), 'g', () => { if (M.cities && M.cities.picker) M.cities.picker(); }], [T('Colección', 'Collection'), '', openCities], [T('Seguir aquí', 'Stay here'), 'w', null]], { queue: true });
  }
  function colours() {
    const st = S();
    if (!st.cols.length) return '';
    let s = '<div class="me-cols">';
    for (const c of st.cols) {
      const n = COLS.find((x) => x[0] === c), label = n ? T(n[1], n[2]) : c;
      s += '<button class="me-col' + (st.col === c ? ' me-on' : '') + '" data-col="' + c + '" style="background:' + c + '" aria-label="' + esc(label) + '"></button>';
    }
    return s + '</div>';
  }
  // clicks inside my sheet markup (colour swatches, album cards): one listener, so queued sheets work too
  function pickColour(e) {
    const st = S(), c = e.dataset.col;
    st.col = st.col === c ? null : c;
    for (const x of document.querySelectorAll('.me-col')) x.classList.toggle('me-on', x.dataset.col === st.col);
    saveSoon();
    emit('meta:colour', { col: st.col });
    M.kick();
  }
  function onClick(ev) {
    const t = ev.target && ev.target.closest ? ev.target.closest('.me-col, .me-card, .me-up, .me-it, .me-cy') : null;
    if (!t) return;
    ev.stopPropagation();
    if (t.classList.contains('me-col')) { pickColour(t); return; }
    if (t.classList.contains('me-cy')) { cityTap(t); return; }
    if (t.classList.contains('me-up')) { upTap(t); return; }
    if (t.classList.contains('me-it')) {
      if (t.dataset.pass) openPass();
      else itemTap(t);
      return;
    }
    M.closeSheet();
    showBlock(K(Number(t.dataset.k)));
  }
  function cardHtml(c, have) {
    const sub = '<small>' + (c.named ? T('Manzana ', 'Block ') + c.n : '&nbsp;') + '</small>';
    if (!have[c.id]) return '<button class="me-card" data-k="' + c.k.i + '"><b>?</b>' + sub + '</button>';
    return '<button class="me-card me-on' + (c.named ? ' me-nm' : '') + '" data-k="' + c.k.i + '"><b>' + esc(c.name) + '</b>' + sub + '</button>';
  }
  function openAlbum() {
    const id = cityId(), have = haveOf(id), a = album(id), done = S().done[id];
    S().nc[id] = 0;
    hud();
    const pct = a.total ? a.have / a.total * 100 : 0;
    const sub = done ? T('Completo. Corona y color ganados.', 'Complete. Crown and colour won.')
      : T('Completo: +', 'Complete: +') + fmt(cfg.album) + ' ' + COIN + T(' y una corona', ' and a crown');
    sheet('<div class="me"><h2>' + ART('album') + T('Álbum', 'Album') + ' <span class="me-n">' + a.have + ' / ' + a.total + '</span></h2>' +
      '<div class="me-bar"><u style="width:' + pct + '%"></u></div><p class="me-sub">' + sub + '</p>' +
      albumGrid(have) + (done ? colours() : '') + '</div>',
    [cityList().length ? [T('Colección de ciudades', 'City collection'), '', openCities] : null, [T('Cerrar', 'Close'), 'w', null]], { cls: 'me-wide' });
  }
  // fly the camera to a block (a missing card points at where to win it)
  function showBlock(k) {
    if (!k || !M.fly || !M.home) return;
    const h = M.home(), m = M.mid(k);
    M.fly(Object.assign(h, { x: m[0], y: m[1], z: h.z * 2 }));
  }

  // ---------- missions ----------
  function pool() {
    const have = haveOf(cityId()), o = blocks();
    const lost = Object.keys(o).some((i) => o[i].lost);
    const left = cards.some((c) => !have[c.id]);
    const rivals = !!(M.world && M.world.owners && Object.keys(M.world.owners).some((i) => !M.world.owners[i].mine));
    const ok = { lost, cards: left, rivals };
    return Object.keys(MIS).filter((m) => !MIS[m].need || ok[MIS[m].need]);
  }
  function pick(t) {
    const ids = pool(), out = [], g = {};
    let h = hash(t + ':m');
    while (ids.length && out.length < 3) {
      const m = ids.splice(h % ids.length, 1)[0];
      h = Math.imul(h ^ (h >>> 13), 2246822507) >>> 0;
      if (g[MIS[m].g]) continue;
      g[MIS[m].g] = 1;
      out.push(m);
    }
    return out;
  }
  function day() {
    const st = S(), t = today();
    if (!st.day || st.day.d !== t) st.day = { d: t, ids: pick(t), p: {}, got: {}, all: 0 };
    return st.day;
  }
  function bump(ev, n) {
    const D = day();
    let hit = false;
    for (const id of D.ids) {
      const m = MIS[id];
      if (!m || m.ev !== ev || D.got[id]) continue;
      D.p[id] = Math.min(m.n, (D.p[id] || 0) + (n || 1));
      if (D.p[id] < m.n) continue;
      D.got[id] = 1; hit = true;
      grant(m.pay, 'mission');
      passAdd(cfg.pass.mission);
      toast(T('Misión hecha +', 'Mission done +') + m.pay);
    }
    if (!hit) return;
    if (!D.all && D.ids.every((id) => D.got[id])) {
      D.all = 1;
      grant(cfg.allBonus, 'missions');
      passAdd(cfg.pass.all);
      toast(T('Las 3 misiones +', 'All 3 missions +') + cfg.allBonus);
    }
    flyFromEl(hudPart('missions'), 10);
    saveSoon(); hud();
  }
  function missionRow(id, D) {
    const m = MIS[id], p = D.p[id] || 0, ok = D.got[id];
    let right = '✓';
    if (!ok) right = (m.n > 1 ? p + '/' + m.n + ' · ' : '') + '+' + m.pay + ' ' + COIN;
    return '<div class="me-row' + (ok ? ' me-ok' : '') + '"><div><b>' + T(m.es, m.en) + '</b><div class="me-bar"><u style="width:' + (p / m.n * 100) + '%"></u></div></div>' +
      '<span>' + right + '</span></div>';
  }
  function openMissions() {
    const D = day(), due = chestDue(), n = streakNext();
    const rows = D.ids.map((id) => missionRow(id, D)).join('');
    const bt = [];
    if (due) bt.push(['<span>' + T('Abrir el cofre', 'Open the chest') + '</span><span>+' + chestPay(n) + ' ' + COIN + '</span>', 'g', () => claimChest(n)]);
    bt.push([T('Logros', 'Achievements'), '', openAch]);
    bt.push([T('Cerrar', 'Close'), 'w', null]);
    sheet('<div class="me"><h2>' + ART('missions') + T('Misiones de hoy', "Today's missions") + '</h2>' + rows +
      '<p class="me-sub">' + T('Las 3: +', 'All 3: +') + cfg.allBonus + ' ' + COIN + ' · ' + T('Mañana, otras 3.', 'New ones tomorrow.') + '</p>' +
      '<h3>' + T('Días seguidos: ', 'Days in a row: ') + streakNow() + '</h3>' + week(due ? n : streakNow(), !due) + '</div>', bt);
  }

  // ---------- streak chest (consecutive days with the city opened) ----------
  // one day missed does not break the row (R3: somebody who comes back on day 3 opens the chest of day 3, not of day 1)
  const alive = (d) => { const x = new Date(); x.setDate(x.getDate() - 2); return d === today() || d === yesterday() || d === dayKey(x); };
  const streakNow = () => { const st = S().st; return alive(st.last) ? st.n : 0; };
  function streakNext() {
    const st = S().st;
    if (st.last === today()) return st.n;
    return alive(st.last) ? st.n + 1 : 1;
  }
  // the gift with the chest of day n: {k: 'floor'} a free floor, {k: 'look', key, name} a roof or a face, null
  function giftOf(n) {
    const g = cfg.gift[(Math.max(1, n) - 1) % 7];
    if (g === 1) return { k: 'floor', name: T('una planta gratis', 'a free floor', 'um andar grátis') };
    if (!g || n > 7) return null;
    const kind = g === 2 ? 'r' : 'f', list = g === 2 ? ROOFS : FACES;
    const x = list.find((y) => y[0] !== 'calm' && !owns(kind + ':' + y[0]));
    return x ? { k: 'look', key: kind + ':' + x[0], name: (g === 2 ? T('el tejado ', 'the roof ', 'o telhado ') : T('la cara ', 'the face ', 'o rosto ')) + T(x[1], x[2]) } : null;
  }
  const giftArt = (n) => ['', ART('crane', 'me-gf'), swatch(ROOFS[0][3]), ARTP('robots/wise', 'me-gf')][cfg.gift[(n - 1) % 7]] || '';
  function payGift(n) {
    const g = giftOf(n);
    if (!g) return '';
    if (g.k === 'floor') S().fv = (S().fv || 0) + 1;
    else {
      SK().own.push(g.key);
      if (g.key[0] !== 'r') { wear(g.key[0], g.key.slice(2)); emit('meta:skin', skinOf()); M.kick(); }   // a roof waits in the shop: it changes the colour of the whole city
    }
    return g.name;
  }
  // what the next day brings (the words on leaving, the reminder)
  function tomorrow() {
    const n = (chestDue() ? streakNext() : streakNow()) + 1, g = giftOf(n), h = capH();
    return { n, pay: chestPay(n), gift: g ? g.name : '', rent: Math.floor(pendAll(Date.now() + h * 36e5)), hours: h };
  }
  const chestPay = (n) => cfg.chest[(Math.max(1, n) - 1) % cfg.chest.length];
  const chestDue = () => S().st.last !== today();
  function week(n, got) {
    const w0 = Math.floor((Math.max(1, n) - 1) / 7) * 7;
    let s = '<div class="me-week">';
    for (let d = 1; d <= 7; d++) {
      const x = w0 + d;
      let cl = '';
      if (x < n || (x === n && got)) cl = 'me-ok';
      else if (x === n) cl = 'me-now';
      s += '<i class="' + cl + '"><b>' + x + '</b><small>' + chestPay(x) + '</small>' + (x <= 7 || cfg.gift[d - 1] === 1 ? giftArt(x) : '') + '</i>';
    }
    return s + '</div>';
  }
  // the welcome: once a visit, one sheet with the day's chest and (after 30 min away) the rent waiting, x2 with an ad
  let chestAsked = false, away = 0, greeted = false;
  function welcomeHtml(due, n, rent) {
    let h = '<div class="me">';
    if (due) {
      const g = giftOf(n), t = giftOf(n + 1);
      const line = (g ? T('Hoy, además, ', 'Today also ', 'Hoje também ') + '<b>' + esc(g.name) + '</b>. ' : '') +
        T('Mañana: +', 'Tomorrow: +', 'Amanhã: +') + chestPay(n + 1) + (t ? T(' y ', ' and ', ' e ') + esc(t.name) : '') + '.';
      h += '<h2>' + ART('chest') + T('Cofre del día ', 'Chest, day ') + n + '<span class="me-n">+' + chestPay(n) + ' ' + COIN + '</span></h2>' + week(n, false) + '<p class="me-sub">' + line + '</p>';
    }
    if (rent) {
      const who = onN === 1 ? T('Tu manzana sigue siendo tuya y ha cobrado sin ti.', 'Your block is still yours and earned without you.', 'Seu quarteirão continua seu e rendeu sem você.')
        : T('Tus ' + onN + ' manzanas han cobrado sin ti.', 'Your ' + onN + ' blocks earned without you.', 'Seus ' + onN + ' quarteirões renderam sem você.');
      h += '<h2>' + ART('rent') + T('Alquiler', 'Rent') + '<span class="me-n">+' + fmt(rent) + ' ' + COIN + '</span></h2><p class="me-sub">' + who + '</p>';
    }
    return h + '</div>';
  }
  const play = () => (M.money && M.money.play ? M.money.play() : ' ▶');
  // no ▶ button where no video can come (ads.js offerState 'off': no provider, consent not answered yet)
  const adOk = (place) => (M.money && M.money.rwOk ? M.money.rwOk(place) : !!(M.B && M.B.rewarded));
  function welcomeButtons(due, n, rent) {
    const both = (x) => () => {
      if (due) claimChest(n);
      if (rent) collect(null, x);
    };
    const B = M.B, bt = [];
    const gift = due && cfg.chestDbl > 0 ? chestPay(n) : 0;   // R3 money: the ▶ doubles the chest too (HQ city.meta.chestDbl, 0 = the rent alone)
    if ((gift || rent >= cfg.dblMin) && adOk(gift ? 'chest' : 'rent')) {
      const word = gift ? T('Cobrar el doble', 'Collect double', 'Em dobro') : T('Alquiler doble', 'Double rent', 'Aluguel em dobro');
      bt.push(['<span>' + word + play() + '</span><span>+' + fmt(rent * 2 + (due ? chestPay(n) : 0) + gift) + ' ' + COIN + '</span>', 'g', () => {
        if (due) claimChest(n);
        B.rewarded((ok) => {
          if (rent) collect(null, ok ? 2 : 1);
          if (ok && gift) { grant(gift, 'chest_x2'); flyFromEl(null, gift); }
        }, gift ? 'city_chest' : 'city_rent');
      }]);
    }
    const label = rent ? T('Recoger', 'Collect') : T('Abrir', 'Open');
    const total = (rent || 0) + (due ? chestPay(n) : 0);
    bt.push(['<span>' + label + '</span><span>+' + fmt(total) + ' ' + COIN + '</span>', bt.length ? '' : 'g', both(1)]);
    return bt;
  }
  function maybeChest() {
    if (chestAsked || !city || M.scene !== 'map') return;
    if (M.ftue && M.ftue.step !== 'done') return;          // the first open is S1's tour; the welcome comes after it
    if (newbie(2) && !S().st.last) return;                 // the first chest waits for the second won duel: one thing at a time
    const due = chestDue(), n = streakNext();
    const rent = away >= cfg.awayMin * 60000 ? Math.floor(pendAll(Date.now())) : 0;
    if (!due && rent < cfg.rentMin) return;
    chestAsked = true;
    greeted = true;
    sheet(welcomeHtml(due, n, rent >= cfg.rentMin ? rent : 0), welcomeButtons(due, n, rent >= cfg.rentMin ? rent : 0), { queue: true });
  }
  // coming back: first what was earned, then the night's report (its «Venganza» leads into a duel). The report opened on top
  // of the chest before, with yesterday's map, so it had no «Venganza»
  function reportNext() {
    if (!greeted) return;
    greeted = false;
    setTimeout(() => {
      if (M.scene === 'map' && !M.sheetOpen() && M.world && M.world.unseen && M.world.unseen()) M.world.openReport();
    }, 1500);
  }
  function claimChest(n) {
    const st = S().st;
    if (st.last === today()) return;
    const pay = chestPay(n);
    st.n = n; st.last = today();
    atLeast('streak', n);
    grant(pay, 'chest');
    const roof = (giftOf(n) || {}).k === 'look' && cfg.gift[(n - 1) % 7] === 2, g = payGift(n);
    if (g) toast(T('Es tuyo: ', 'Yours: ', 'É seu: ') + g + (roof ? T('. Póntelo en la tienda', '. Put it on in the shop', '. Coloque na loja') : ''));
    passAdd(cfg.pass.chest);
    flyFromEl(null, pay);
    saveSoon();
    emit('meta:chest', { n, pay });
  }

  // ---------- build sheet ----------
  function floorsHtml(f) {
    let s = '<div class="me-fl">';
    for (let i = cfg.maxF; i >= 1; i--) {
      let cl = '';
      if (i <= f) cl = 'me-on';
      else if (i === f + 1) cl = 'me-next';
      s += '<i class="' + cl + '"></i>';
    }
    return s + '<i class="me-g"></i></div>';
  }
  const blockName = (k) => { const c = cardIds(k.i)[0]; return c ? c.name : T('Manzana', 'Block'); };
  function cardLines(i) {
    const cs = cardIds(i), have = haveOf(cityId());
    if (!cs.length) return '';
    return '<p class="me-sub">' + cs.map((c) => (have[c.id] ? '✓ ' + esc(c.name) : '? ' + T('carta por descubrir', 'card still hidden'))).join('<br>') + '</p>';
  }
  function openFree(k) {
    const n = mineNear(k.i), near = n ? '<p class="me-sub">' + T('Toca ' + n + ' manzanas tuyas: se une a tu red y su alquiler crece.', 'Touches ' + n + ' of your blocks: it joins your network and its rent grows.') + '</p>' : '';
    sheet('<div class="me"><h2>' + ART('flag') + esc(blockName(k)) + '</h2>' + cardLines(k.i) + hotLine(k) + near + districtLine(k.i) + streetLine(k.i) + '<p>' + T('Gana el duelo y construye aquí.', 'Win the duel and build here.') + '</p></div>',
      [canFree(k) ? [T('Tomarla gratis', 'Take it free'), 'g', () => takeFree(k)] : null, [T('Jugar', 'Play'), canFree(k) ? '' : 'g', () => { if (M.duelAt) M.duelAt(k); }], [T('Cerrar', 'Close'), 'w', null]]);
  }
  // «Red de 7 manzanas: alquiler ×1,48» or «Fuera de tu red principal (7): alquiler base»
  const xFmt = (v) => '×' + v.toLocaleString(M.EN ? 'en' : 'es', { maximumFractionDigits: 2 });
  function nearLine(i) {
    const n = netSize();
    if (i === undefined || n < 2) return '';
    const g = groupN(i);
    if (g > 1 && !inBest(i)) return '<p class="me-sub">' + T('Grupo de ' + g + ' manzanas unidas · alquiler ', 'Group of ' + g + ' joined blocks · rent ', 'Grupo de ' + g + ' quarteirões unidos · aluguel ') + xFmt(netMultOf(g)) + '</p>';
    if (inBest(i)) return '<p class="me-sub">' + T('Tu red: ' + n + ' manzanas unidas · alquiler ', 'Your network: ' + n + ' joined blocks · rent ') + xFmt(netMultOf(n)) + '</p>';
    return '<p class="me-sub">' + T('Fuera de tu red mayor (' + n + ' manzanas): alquiler base. Únela ganando las de en medio.', 'Outside your biggest network (' + n + ' blocks): base rent. Join it by winning the blocks between.') + '</p>';
  }
  // what the block has and, after the arrow, with one floor more; then one line: the thing nearest to paying
  function statsHtml(b) {
    const f = b.f || 0, m = multOf(b), up = f < cfg.maxF;
    const to = (v) => (up ? '<em class="me-to">' + v + '</em>' : '');
    const now = '<div class="me-stats"><span>' + T('Alquiler cada ' + capH() + ' h', 'Rent every ' + capH() + ' h', 'Aluguel a cada ' + capH() + ' h') + '<b>+' + fmt(rate(b) * capH()) + to('+' + fmt((cfg.rent[f + 1] || 0) * m * capH())) + '</b></span>' +
      '<span>' + T('Defensa', 'Defence') + '<b>+' + secs(cfg.def[f]) + to('+' + secs(cfg.def[f + 1] || 0)) + '</b></span></div>';
    const line = up ? '' : '<p class="me-sub">' + T('Edificio terminado.', 'Building finished.') + '</p>';
    const home = b.i === homeOf() && onN > 1 ? '<p class="me-sub">' + T('Es tu casa: su alquiler vale por ' + (1 + cfg.town) + '.', 'It is your home: its rent counts ' + (1 + cfg.town) + ' times.', 'É a sua casa: o aluguel vale por ' + (1 + cfg.town) + '.') + '</p>' : '';
    return now + line + home + (home ? '' : streetLine(b.i, true) || districtLine(b.i) || nearLine(b.i));
  }
  // the ways to the next floor: with a voucher that one alone; else the price, today's ▶ floor (money.js) and, when short, the packs
  function floorButtons(i, next, opt) {
    const st = S();
    if (st.fv > 0) return [['<span>' + T('Planta gratis', 'Free floor') + '</span><span>' + T('te quedan ', 'left: ', 'restam ') + st.fv + '</span>', 'g', () => voucherFloor(i, opt), true]];
    const short = coins() < next, M$ = M.money;
    const bt = [['<span>' + T('Subir una planta', 'Build a floor') + '</span><span>' + fmt(next) + ' ' + COIN + '</span>', short ? 'w' : 'g', () => {
      if (!build(i)) toast(T('Te faltan ' + fmt(next - coins()) + ' monedas', fmt(next - coins()) + ' coins short'));
      openBuild(i, opt);
    }, true]];
    if (!M$) return bt;
    if (M$.floorButton) bt.push(M$.floorButton(i, () => openBuild(i, opt)));   // null when today's is used
    if (short && M.B && M.B.shop) bt.push([T('Comprar monedas', 'Buy coins', 'Comprar moedas'), 'w', () => M$.buy(next, 'floor')]);
    return bt;
  }
  function buildButtons(i, b, opt) {
    const f = b.f || 0, bt = f < cfg.maxF ? floorButtons(i, cfg.cost[f + 1], opt) : [], p = Math.floor(pend(b, Date.now()));
    if (p > 0) {
      const full = p >= Math.floor(rate(b) * capH()) ? T(' (lleno)', ' (full)') : '';
      bt.push(['<span>' + T('Recoger', 'Collect') + full + '</span><span>+' + fmt(p) + ' ' + COIN + '</span>', '', () => { collect(i, 1); openBuild(i, opt); }, true]);
    }
    if (!newbie(3) && M.world && M.world.dareButton) bt.push(M.world.dareButton(K(i)));   // S2's «Retar a alguien» (null: cannot share)
    bt.push([T('Cerrar', 'Close'), 'w', ftueDone]);
    return bt;
  }
  function openBuild(k, opt) {
    const i = ki(k), kk = K(i);
    if (!kk) return;
    const b = rec(i);
    if (!isMine(kk) || !b || !b.on) { openFree(kk); return; }
    opt = opt || {};
    if (opt.ftue) { firstBuild(i, kk, b); return; }
    const fc = seenPart('robot') && M.robot && M.robot.forecast ? '<p class="me-sub me-fc"></p>' : '';
    const d = sheet('<div class="me"><h2>' + ART('crane') + esc(blockName(kk)) + '</h2>' + floorsHtml(b.f || 0) + statsHtml(b) + fc + '</div>',
      buildButtons(i, b, opt), { back: ftueDone });
    if (fc && d) setTimeout(() => forecastLine(d, kk, b.f || 0), 350);   // 16 fights: 18 ms on the PC, ~100 ms on a phone, after the sheet's opening
  }
  // the tour's floor: free, one line, one button; the sheet closes and the building grows in view
  function firstBuild(i, k, b) {
    const f = Math.min(cfg.maxF, (b.f || 0) + 1), m = multOf(b), a = fmt(rate(b) * capH()), z = fmt(cfg.rent[f] * m * capH()), h = capH();
    sheet('<div class="me"><h2>' + ART('crane') + T('Tu casa', 'Your home', 'A sua casa') + '</h2>' + floorsHtml(b.f || 0) +
      '<p class="me-hint">' + T('Te paga alquiler aunque no juegues. Más alta, paga más: de ' + a + ' a ' + z + ' monedas cada ' + h + ' h.',
      'It pays you rent even when you are away. Taller pays more: from ' + a + ' to ' + z + ' coins every ' + h + ' h.',
      'Paga aluguel mesmo sem você jogar. Mais alto, paga mais: de ' + a + ' a ' + z + ' moedas a cada ' + h + ' h.') + '</p></div>',
    [['<span>' + T('Subir una planta', 'Build a floor') + '</span><span>' + T('Gratis', 'Free', 'Grátis') + '</span>', 'g', () => {
      if (!build(i, true)) ftueDone();
      if (M.look && M.look.pop) M.look.pop(k, 'city/crane', 0);
    }]], { back: ftueDone });
  }
  // «Tu robot la defiende 9 de 12 noches · con otra planta 11»: S7's night-war sim on this block, after the sheet is up
  const FC_N = 8;
  function forecastLine(d, k, f) {
    const e = d.querySelector('.me-fc');
    if (!e) return;
    try {
      const a = M.robot.forecast(k, { n: FC_N, def: cfg.def[f] }).held;
      const more = f < cfg.maxF ? Math.max(a, M.robot.forecast(k, { n: FC_N, def: cfg.def[f + 1] }).held) : -1;   // 8 fights are noisy: a floor never defends worse
      // said only when it helps to decide: a floor that holds more nights, or a block that needs nothing
      if (more > a) e.textContent = T('De ' + FC_N + ' noches, tu robot la defiende ' + a + '. Con otra planta, ' + more, 'Out of ' + FC_N + ' nights your robot holds it ' + a + '. With one more floor, ' + more, 'De ' + FC_N + ' noites, seu robô a defende em ' + a + '. Com mais um andar, em ' + more);
      else if (a >= FC_N - 1) e.textContent = T('Tu robot la defiende casi todas las noches', 'Your robot holds it almost every night', 'Seu robô defende quase todas as noites');
    } catch (err) { if (M.report) M.report('meta forecast', err); }
  }

  // ---------- double rent (HUD «Recoger») ----------
  function openCollect(el) {
    const n = Math.floor(pendAll(Date.now())), B = M.B;
    if (n <= 0) { toast(T('Aún no hay alquiler', 'No rent yet')); return; }
    if (!adOk('rent') || n < cfg.dblMin) { collect(null, 1, el); return; }
    const o = blocks(), owned = Object.keys(o).filter((i) => o[i].on).length;
    sheet('<div class="me"><h2>' + ART('rent') + T('Alquiler', 'Rent') + '</h2><p class="me-big">+' + fmt(n) + ' ' + COIN + '</p>' +
      '<p class="me-sub">' + T('De tus ' + owned + ' manzanas. Cada una guarda hasta ' + capH() + ' h.', 'From your ' + owned + ' blocks. Each one holds up to ' + capH() + ' h.') + '</p></div>',
    [['<span>' + T('Recoger el doble', 'Collect double') + play() + '</span><span>+' + fmt(n * 2) + ' ' + COIN + '</span>', 'g', () => B.rewarded((ok) => collect(null, ok ? 2 : 1, el), 'city_rent')],
      ['<span>' + T('Recoger', 'Collect') + '</span><span>+' + fmt(n) + ' ' + COIN + '</span>', '', () => collect(null, 1, el)]]);
  }

  // ---------- duel pay ----------
  function lossPay(d) {
    const me = Number(d.me) || 0, rv = Number(d.rv) || 0;
    const close = rv - me <= Math.max(2, Math.round(cfg.close * (me + rv)));
    // the first losses pay too (played to the end, before the 10th win): two in a row left a new player with nothing
    if (!close && M.first && M.first.wins() < 10 && Number(d.secs) >= 30) return { n: cfg.cons, parts: [[T('Buen intento', 'Good try', 'Boa tentativa'), cfg.cons]] };
    return close ? { n: cfg.cons, parts: [[T('Por poco', 'So close'), cfg.cons]] } : { n: 0, parts: [] };
  }
  function oppMult(o, parts) {
    if (o.boss) { parts.push([T('Monumento', 'Landmark'), '×' + cfg.opp.boss]); return cfg.opp.boss; }
    if (o.kind !== 'robot') return 1;
    const m = Math.min(cfg.opp.robotMax, cfg.opp.robot + cfg.opp.lvl * (Number(o.lvl) || 0));
    parts.push([o.nick ? T('Robot de ', 'Robot of ') + esc(o.nick) : T('Robot', 'Robot'), '×' + m.toFixed(2)]);
    return m;
  }
  function reward(k, d) {
    if (!d.won) return lossPay(d);
    const cells = k && k.cells ? k.cells.length : 40, o = d.opp || {};
    const base = r5(cfg.win.base + cfg.win.per * cells), parts = [[T('Manzana de ', 'Block of ') + cells + T(' casillas', ' squares'), base]];
    let m = oppMult(o, parts);
    const fl = Math.min(cfg.maxF, Math.max(0, Number(o.floors) || 0));
    if (fl) { m *= 1 + cfg.opp.floor * fl; parts.push([fl + (fl === 1 ? T(' planta', ' floor') : T(' plantas', ' floors')), '+' + Math.round(cfg.opp.floor * fl * 100) + ' %']); }
    let n = r5(base * m);
    if (war()) { n *= 2; parts.push(['21-22 h', '×2']); }
    if (isHot(k)) { n *= cfg.hot; parts.push([T('Manzana del día', 'Block of the day'), '×' + cfg.hot]); }
    return { n, parts };
  }
  function winMissions(k, d, i) {
    bump('win', 1);
    count('win', 1);
    if (k.names && k.names.length) bump('named', 1);
    if (k.cells && k.cells.length >= 50) bump('big', 1);
    if ((Number(d.me) || 0) - (Number(d.rv) || 0) >= 10) bump('margin', 1);
    if (d.secs !== undefined && Number(d.secs) < 45) bump('fast', 1);
    if (war()) bump('war', 1);
    if (d.opp && d.opp.kind === 'robot') bump('rival', 1);
    if (isHot(k)) bump('hot', 1);
    const b = rec(i);
    if (b && b.back && Date.now() - b.back < 15000) { b.back = 0; bump('back', 1); }
  }
  function onDuelEnd(d) {
    const i = ki(d && d.k), k = K(i);
    if (!k) return;
    const st = S(), now = Date.now(), ld = st.ld;
    if (ld && ld.k === i && ld.won && d.won && now - ld.t < 5000) return;   // the same win told twice
    const p = reward(k, d);
    let n = p.n;
    // a duel that goes on from a paid loss (the rewarded «15 s más») pays the difference; a new duel on the same block pays whole
    if (d.cont && ld && ld.k === i && !ld.won && now - ld.t < 180000) n = Math.max(0, n - (ld.n || 0));
    st.ld = { k: i, t: now, won: !!d.won, n: d.cont && ld && ld.k === i && !ld.won ? Math.max(n, ld.n || 0) : n };
    M.meta.last = { k: i, n, won: !!d.won, parts: p.parts };
    grant(n, d.won ? 'duel' : 'duel_close');
    passAdd(d.won ? cfg.pass.win : cfg.pass.loss);
    if (d.won) {
      const b = rec(i);
      if (!b || !b.on) start(i, false);
      winMissions(k, d, i);
    }
    saveSoon(); hud();
  }

  // ---------- x2 on a won duel's pay with a rewarded ad (S4's result screen shows the button when canDouble()) ----------
  function canDouble() {
    const L = M.meta.last, D = day();
    return !!(L && L.won && L.n > 0 && !L.x2 && (D.x2 || 0) < cfg.dblDuel && adOk('double'));
  }
  function double(cb) {
    if (!canDouble()) {
      if (cb) cb(false, 0);
      return;
    }
    const L = M.meta.last;
    L.x2 = true;
    M.B.rewarded((ok) => {
      if (ok) {
        const D = day();
        D.x2 = (D.x2 || 0) + 1;
        grant(L.n, 'duel_x2');
        saveSoon();
      } else L.x2 = false;
      if (cb) cb(!!ok, ok ? L.n : 0);
    }, 'city_double');
  }

  // ---------- sheets: core's (buttons [label, cls, fn, keepOpen]); returns the sheet's element ----------
  function sheet(html, bt, opt) { return M.sheet(html, bt.filter(Boolean), opt || {}); }

  // ---------- HUD: four small buttons; S5 places them with CSS ([data-hud=...]) ----------
  const HUD = [['coins', T('Monedas', 'Coins')], ['rent', T('Recoger alquiler', 'Collect rent')], ['album', T('Álbum', 'Album')], ['missions', T('Misiones', 'Missions')],
    ['pass', T('Pase de la semana', 'Weekly pass')], ['shop', T('Tienda de la ciudad', 'City shop')]];
  const hudPart = (name) => (hudEl ? hudEl.querySelector('[data-hud="' + name + '"]') : null);
  function hudMake() {
    if (hudEl) return hudEl;
    const A = M.look && M.look.ART_OF;   // S5's rail stickers for my two new discs
    if (A && !A.pass) A.pass = 'city/chest';
    if (A && !A.shop) A.shop = 'robots/gold';
    hudEl = document.createElement('div');
    hudEl.className = 'me-hud';
    for (const [name, label] of HUD) {
      const b = document.createElement('button');
      b.dataset.hud = name;
      b.className = 'me-h me-h-' + name;
      b.setAttribute('aria-label', label);
      const ic = document.createElement('i'), num = document.createElement('b');
      ic.className = name === 'coins' || name === 'rent' ? 'me-c' : 'me-ic';
      b.append(ic, num);
      if (name === 'rent') { const s = document.createElement('small'); s.textContent = T('Recoger', 'Collect'); b.append(s); }
      b.addEventListener('click', (ev) => { ev.stopPropagation(); hudTap(name, b); });
      hudEl.append(b);
    }
    (document.getElementById('ui') || document.body).append(hudEl);
    return hudEl;
  }
  function hudTap(name, el) {
    if (M.scene !== 'map') return;
    if (name === 'rent') openCollect(el);
    else if (name === 'album') openAlbum();
    else if (name === 'pass') openPass();
    else if (name === 'shop') openShop();
    else openMissions();
  }
  function setNum(name, v) { const e = hudPart(name); const b = e && e.querySelector('b'); if (b && b.textContent !== v) b.textContent = v; }
  function hudShow() {
    if (!hudEl) return;
    const vis = M.scene === 'sheet' ? M.under : M.scene;
    hudEl.hidden = !city || vis !== 'map';
  }
  function hud() {
    if (!city) return;
    hudMake();
    const n = Math.floor(pendAll(Date.now())), a = album(), D = day();
    setNum('coins', fmt(coins()));
    setNum('rent', '+' + fmt(n));
    setNum('album', a.have + '/' + a.total);
    setNum('missions', D.ids.filter((id) => D.got[id]).length + '/' + D.ids.length);
    const ps = PS();
    setNum('pass', ps.tier + '/' + TIERS);
    setNum('shop', T('Tienda', 'Shop'));
    const r = hudPart('rent');
    r.classList.toggle('me-off', n < 1);
    r.classList.toggle('me-full', n >= 1 && anyFull());
    if (M.look && M.look.badge) {
      M.look.badge('album', S().nc[city] || 0);
      M.look.badge('missions', chestDue() ? 'dot' : 0);
      M.look.badge('pass', ps.tier > ps.seen ? ps.tier - ps.seen : 0);
      M.look.badge('shop', deal().key && !deal().seen ? 'dot' : 0);
    }
    if (n >= 1 && onMap()) tip('rent', 1, T('Tus manzanas pagan alquiler. Toca Recoger.', 'Your blocks pay rent. Tap Collect.'));
    hudShow();
  }

  // ---------- map: taller with floors; the album's colour on my blocks ----------
  function styleHook(k, st) {
    if (!st.mine) {
      // another player's block: the same floors-to-height curve as mine (S2's flag carries its floors)
      const f = st.owner && st.flag ? Number(st.flag.floors) : -1;
      if (f >= 0) st.h = cfg.hgt[Math.min(cfg.maxF, Math.trunc(f))];
      if (st.owner && st.flag && st.flag.skin) otherSkin(k, st, st.flag.skin);
      return;
    }
    const b = rec(k.i);
    const f = b && b.on ? b.f || 0 : 0;
    st.h = cfg.hgt[f];
    st.floors = f;
    const col = S().col, sc = ROOF[S().sk.r];
    if (sc) st.col = sc[k.i % sc.length];
    else if (col) st.col = col;
  }
  // another player's looks (S2's owner record carries skin {r, c}): their roof scheme or album colour
  function otherSkin(k, st, sk) {
    const sc = ROOF[sk.r];
    if (sc) st.col = sc[k.i % sc.length];
    else if (typeof sk.c === 'string' && sk.c.length === 7 && sk.c.startsWith('#')) st.col = sk.c;
  }

  // ---------- rent on the map: a coin over each of my blocks holding half its rent or more (tap it to collect) ----------
  let topH = [];
  function makeTops() {
    topH = [];
    for (const k of M.play || []) {
      let h = 0;
      for (const bi of k.b) h = Math.max(h, (M.C.B[bi] && M.C.B[bi].h) || 0);
      topH[k.i] = h;
    }
  }
  const onMap = () => M.scene === 'map' || (M.scene === 'sheet' && M.under === 'map');
  function rentLayer(g) {
    if (!city || !M.play || !onMap() || !M.meta.drawRent) return;   // nothing animates here: no return value
    const now = Date.now(), o = blocks();
    for (const k of M.play) {
      const b = o[k.i];
      if (!b || !b.on) continue;
      const v = pend(b, now), full = rate(b) * capH();
      if (v < Math.max(1, full * 0.5)) continue;
      const p = M.P((k.x0 + k.x1) / 2, (k.y0 + k.y1) / 2, (topH[k.i] || 10) * cfg.hgt[b.f || 0]);
      const r = v >= full - 0.01 ? 11 : 8, y = p[1] - r - 8;
      if (rentImg && rentImg.complete && rentImg.naturalWidth) {
        const z = r * 3.4;                                  // 27 px half full, 37 px full
        g.drawImage(rentImg, p[0] - z / 2, y - z / 2 - 4, z, z);
        continue;
      }
      g.fillStyle = '#7d2c1d';
      g.beginPath(); g.arc(p[0], y + 2, r, 0, 7); g.fill();
      g.fillStyle = '#d9a441';
      g.beginPath(); g.arc(p[0], y, r, 0, 7); g.fill();
      g.fillStyle = '#f3d27a';
      g.beginPath(); g.arc(p[0] - r * 0.3, y - r * 0.3, r * 0.3, 0, 7); g.fill();
    }
  }
  // a plain hint the first few times (never during the first-open tour)
  function tip(key, times, text) {
    const t = S().tips;
    if ((t[key] || 0) >= times || (M.ftue && M.ftue.step !== 'done')) return;
    t[key] = (t[key] || 0) + 1;
    saveSoon();
    setTimeout(() => M.toast(text, 3000), 700);
  }

  // ---------- city load ----------
  function onCity(d) {
    city = (d && d.id) || M.sv.city || null;
    if (!city) return;
    countOn();
    makeCards();
    makeTops();
    makeNeighbours();
    makeDistricts();
    makeStreets();
    reconcile();
    const a = album(city);
    if (a.total) S().ap[city] = [a.have, a.total];
    visit();
    setTimeout(freeTip, 4000);
    setTimeout(hotTip, 6000);
    pickerBadge();
    day();
    hud();
    setTimeout(maybeChest, 1500);
  }
  // a city counts as visited once the player is in it: not the one behind the first open's question
  function visit() {
    if (!city || (M.ftue && M.ftue.step === 'fly')) return;
    S().vis[city] = S().vis[city] || today();
    atLeast('city', Object.keys(S().vis).length);
  }
  // the city picker (S6) shows each city's album: «12/31», or «Álbum completo»
  let badged = false;
  function pickerBadge() {
    const c = M.cities;
    if (badged || !c || !Array.isArray(c.badges)) return;
    badged = true;
    c.badges.push((id) => {
      const st = S();
      if (st.done[id]) return '★ ' + T('Álbum completo', 'Album complete');
      const a = st.ap[id];
      return a && a[0] ? a[0] + '/' + a[1] : '';
    });
  }
  // another module (S2's world) may change who owns what: core's sv.own stays the truth, the floors are mirrored here
  function setOwn(k, o) {
    const i = ki(k);
    if (!K(i) || !o) return;
    reconcile();
    const b = rec(i);
    if (b && o.f !== undefined) b.f = Math.max(0, Math.min(cfg.maxF, Math.trunc(Number(o.f) || 0)));
    saveSoon(); hud(); M.kick();
  }
  function floorsOf(k) {
    const kk = typeof k === 'number' ? K(k) : k;
    if (!kk) return 0;
    if (isMine(kk)) { const b = rec(kk.i); return b && b.on ? b.f || 0 : 0; }
    const o = M.world && M.world.ownerOf ? M.world.ownerOf(kk) : null;   // another player's block: the server's floors
    const w = o && !o.mine ? Number(o.floors) || 0 : 0;
    return Math.max(0, Math.min(cfg.maxF, Math.trunc(w)));
  }

  // ======================================== round 2 ========================================
  // ---------- districts (barrios): the city's playable blocks in 4-6 groups by where they stand (k-means on the block
  // centres, seeded from the middle outwards: the same groups on every phone). A whole district: rent +25 % on its blocks,
  // its outline lit on the map, a one-time pay. A whole street (3-6 blocks in a line): a one-time pay ----------
  const DCOL = ['#e0a526', '#2c7fb8', '#3f8f6f', '#c8553d', '#6c5fb5', '#e07a9a'];
  let DIS = [], dOf = [], dFull = [], STR = [];
  const cen = (k) => [(k.x0 + k.x1) / 2, (k.y0 + k.y1) / 2];
  const dd = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const distMult = (i) => (dFull[dOf[i]] ? 1 + cfg.dist.rent : 1);
  function nearest(p, cs) {
    let best = 0, bd = Infinity;
    for (const [j, c] of cs.entries()) {
      const d = dd(p, c);
      if (d < bd) { bd = d; best = j; }
    }
    return best;
  }
  function farSeeds(pts, n) {
    const mid = [0, 0];
    for (const p of pts) { mid[0] += p[0] / pts.length; mid[1] += p[1] / pts.length; }
    const cs = [pts[nearest(mid, pts)]];
    while (cs.length < n) {
      let best = 0, bd = -1;
      for (const [j, p] of pts.entries()) {
        const d = dd(p, cs[nearest(p, cs)]);
        if (d > bd) { bd = d; best = j; }
      }
      cs.push(pts[best]);
    }
    return cs.map((p) => [...p]);
  }
  function means(pts, as, cs) {
    for (let j = 0; j < cs.length; j++) {
      let x = 0, y = 0, n = 0;
      for (const [q, p] of pts.entries()) {
        if (as[q] !== j) continue;
        x += p[0]; y += p[1]; n++;
      }
      if (n) cs[j] = [x / n, y / n];
    }
  }
  function kmeans(pts, n) {
    const cs = farSeeds(pts, n);
    let as = [];
    for (let it = 0; it < 30; it++) {
      const next = pts.map((p) => nearest(p, cs));
      const same = next.every((v, q) => v === as[q]);
      as = next;
      if (same) break;
      means(pts, as, cs);
    }
    return as;
  }
  function hullSide(p, out) {
    for (const q of p) {
      let n = out.length;
      while (n >= 2 && cross(out[n - 2], out[n - 1], q) <= 0) { out.pop(); n--; }
      out.push(q);
    }
    out.pop();
  }
  function hull(ps) {
    const p = [...ps].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    if (p.length < 3) return p;
    const lo = [], up = [];
    hullSide(p, lo);
    hullSide([...p].reverse(), up);
    return [...lo, ...up];
  }
  // a district is named after its landmark, else its biggest named block
  function districtName(ks) {
    let best = '', bs = -1;
    for (const i of ks) {
      const k = K(i), nm = k && k.names && k.names[0];
      if (!nm) continue;
      const s = (k.lm ? 1000 : 0) + (k.cells ? k.cells.length : 0);
      if (s > bs) { bs = s; best = nm; }
    }
    return best;
  }
  function makeDistrict(g) {
    const id = DIS.length, corners = [], c = [0, 0], pad = 5;
    for (const k of g) {
      dOf[k.i] = id;
      c[0] += (k.x0 + k.x1) / 2 / g.length; c[1] += (k.y0 + k.y1) / 2 / g.length;
      corners.push([k.x0 - pad, k.y0 - pad], [k.x1 + pad, k.y0 - pad], [k.x1 + pad, k.y1 + pad], [k.x0 - pad, k.y1 + pad]);
    }
    const ks = g.map((k) => k.i);
    DIS.push({ id, ks, c, hull: hull(corners), col: DCOL[id % DCOL.length], name: districtName(ks), key: String(hash(ks.join(','))) });
  }
  function makeDistricts() {
    DIS = []; dOf = []; dFull = []; netBest = -1;
    const p = M.play || [];
    if (p.length < 4) return;
    const n = p.length >= 16 ? Math.max(4, Math.min(6, Math.round(p.length / 7))) : Math.max(1, Math.floor(p.length / 4));
    const as = kmeans(p.map(cen), n), groups = [];
    for (let j = 0; j < n; j++) groups.push([]);
    p.forEach((k, q) => groups[as[q]].push(k));
    for (const g of groups) if (g.length) makeDistrict(g);
  }
  const paidOf = (key) => { const st = S(), id = cityId(); if (!st[key][id]) { st[key][id] = {}; } return st[key][id]; };
  function haveIn(d) {
    let n = 0;
    for (const i of d.ks) {
      if (isMine(i)) n++;
    }
    return n;
  }
  const dName = (d) => (d.name ? esc(d.name) : T('Barrio ', 'District ') + (d.id + 1));
  const distPay = (d) => cfg.dist.pay + cfg.dist.per * d.ks.length;
  // after every change of hands (start / stop bank the rent first, so the +25 % starts and ends at the right minute)
  function districtsCheck(quiet) {
    netRefresh();
    if (!DIS.length) return;
    const paid = paidOf('dz');
    for (const d of DIS) {
      const full = haveIn(d) === d.ks.length;
      if (full === !!dFull[d.id]) continue;
      dFull[d.id] = full;
      if (full && !paid[d.key]) districtDone(d, paid, quiet);
    }
    if (seenPart('districts') && DIS.some((d) => !dFull[d.id] && haveIn(d) * 2 >= d.ks.length)) tip('dist', 1, T('Haz tuyo un barrio entero: su alquiler sube un 25 %.', 'Make a whole district yours: its rent goes up 25 %.'));
    streetsCheck();
  }
  function districtDone(d, paid, quiet) {
    const pay = distPay(d);
    paid[d.key] = today();
    grant(pay, 'district');
    passAdd(cfg.pass.district);
    count('district', 1);
    saveSoon();
    emit('meta:district', { id: d.id, name: d.name, n: d.ks.length, pay, col: d.col });
    if (quiet) { toast(T('Barrio completo +', 'District complete +') + pay); return; }
    if (M.look && M.look.pop) d.ks.forEach((i, n) => M.look.pop(K(i), 'city/flag', 150 * n));
    setTimeout(() => districtSheet(d, pay), 1400);
  }
  function districtSheet(d, pay) {
    const pc = Math.round(cfg.dist.rent * 100);
    sheet('<div class="me">' + ART('flag', 'me-art me-art-l') + '<h2>' + T('Barrio completo', 'District complete') + '</h2><p class="me-big">+' + fmt(pay) + ' ' + COIN + '</p>' +
      '<p><i class="me-dot" style="background:' + d.col + '"></i>' + dName(d) + ': ' + T('sus ' + d.ks.length + ' manzanas son tuyas. Su alquiler sube un ' + pc + ' %.',
        'all ' + d.ks.length + ' blocks are yours. Their rent goes up ' + pc + ' %.') + '</p></div>',
    [[T('Vale', 'OK'), 'g', null]], { queue: true });
  }
  // «Barrio: Llotja · 3/7 · entero: alquiler +25 % y +240»
  function districtLine(i) {
    const d = DIS[dOf[i]];
    if (!d || !seenPart('districts')) return '';
    const pc = Math.round(cfg.dist.rent * 100);
    const tail = dFull[d.id] ? T('entero: alquiler +', 'whole: rent +') + pc + ' %'
      : T('entero: alquiler +' + pc + ' % y +', 'whole: rent +' + pc + ' % and +') + fmt(distPay(d)) + ' ' + COIN;
    return '<p class="me-sub"><i class="me-dot" style="background:' + d.col + '"></i>' + T('Barrio: ', 'District: ') + dName(d) + ' · ' + haveIn(d) + '/' + d.ks.length + ' · ' + tail + '</p>';
  }

  // streets: from each pair of neighbour blocks, walk on both ways while the next neighbour keeps the direction
  function stepTo(at, ux, uy, line) {
    const c0 = cen(K(at));
    let best = -1, bc = Math.cos(cfg.street.ang * Math.PI / 180);
    for (const j of NB[at] || []) {
      if (line.includes(j)) continue;
      const c = cen(K(j)), dx = c[0] - c0[0], dy = c[1] - c0[1], cos = (dx * ux + dy * uy) / (Math.hypot(dx, dy) || 1);
      if (cos > bc) { bc = cos; best = j; }
    }
    return best;
  }
  function walk(line, ux, uy, front) {
    let at = front ? line[line.length - 1] : line[0];
    for (let n = stepTo(at, ux, uy, line); n >= 0 && line.length < 6; n = stepTo(at, ux, uy, line)) {
      if (front) line.push(n);
      else line.unshift(n);
      at = n;
    }
  }
  function lineOf(a, b) {
    const ca = cen(K(a)), cb = cen(K(b)), l = Math.hypot(cb[0] - ca[0], cb[1] - ca[1]) || 1;
    const ux = (cb[0] - ca[0]) / l, uy = (cb[1] - ca[1]) / l, line = [a, b];
    walk(line, ux, uy, true);
    walk(line, -ux, -uy, false);
    return line;
  }
  function makeStreets() {
    STR = [];
    const seen = {};
    for (const a of M.play || []) {
      for (const j of NB[a.i] || []) {
        if (j < a.i) continue;
        const line = lineOf(a.i, j);
        if (line.length < 3) continue;
        const key = String(hash([...line].sort((x, y) => x - y).join(',')));
        if (!seen[key]) { seen[key] = 1; STR.push({ ks: line, key }); }
      }
    }
    STR = STR.filter((s) => !STR.some((o) => o.ks.length > s.ks.length && inside(s.ks, o.ks)));
    STR.sort((a, b) => b.ks.length - a.ks.length);
    STR.length = Math.min(STR.length, cfg.street.max);
  }
  const inside = (a, b) => a.every((i) => b.includes(i));
  function streetsCheck() {
    if (!STR.length) return;
    const paid = paidOf('sz');
    let n = 0;
    for (const s of STR) {
      if (paid[s.key] || !s.ks.every((i) => isMine(i))) continue;
      paid[s.key] = today(); n++;
    }
    if (!n) return;
    grant(n * cfg.street.pay, 'street');
    passAdd(n * cfg.pass.street);
    count('street', n);
    saveSoon();
    emit('meta:street', { n });
    toast((n === 1 ? T('Calle entera +', 'Whole street +') : n + T(' calles enteras +', ' whole streets +')) + n * cfg.street.pay);
  }
  // the streets a block is on (for its sheet): «Calle de 4: 3/4 tuyas»
  // close = only when one block is missing (the block sheet shows one line)
  function streetLine(i, close) {
    const paid = paidOf('sz');
    const s = STR.find((x) => x.ks.includes(i) && !paid[x.key]);
    if (!s || !seenPart('districts')) return '';
    let n = 0;
    for (const j of s.ks) if (isMine(j)) n++;
    if (close && n < s.ks.length - 1) return '';
    return '<p class="me-sub">' + T('Calle de ' + s.ks.length + ' manzanas: ' + n + ' tuyas · entera +', 'Street of ' + s.ks.length + ' blocks: ' + n + ' yours · whole +') + cfg.street.pay + ' ' + COIN + '</p>';
  }

  // the map: every district's ground outline (dashed; lit and tinted when whole) and its count over the middle
  const PT = [0, 0], DASH = [7, 6], SOLID = [];
  const toured = () => !M.ftue || M.ftue.step === 'done';
  const showDistricts = () => !!(city && DIS.length && M.meta.drawDistricts && M.Pin && onMap() && toured() && seenPart('districts'));
  function districtPath(g, h) {
    g.beginPath();
    for (const [j, q] of h.entries()) {
      M.Pin(q[0], q[1], 0, PT);
      if (j) g.lineTo(PT[0], PT[1]);
      else g.moveTo(PT[0], PT[1]);
    }
    g.closePath();
  }
  function districtLayer(g) {
    if (!showDistricts()) return;   // nothing animates here: no return value
    g.save();
    g.lineJoin = 'round';
    for (const d of DIS) {
      if (d.hull.length < 3) continue;
      const full = dFull[d.id];
      districtPath(g, d.hull);
      g.globalAlpha = full ? 0.2 : 0.07;
      g.fillStyle = d.col;
      g.fill();
      g.globalAlpha = full ? 0.9 : 0.5;
      g.strokeStyle = d.col;
      g.lineWidth = full ? 3 : 1.5;
      g.setLineDash(full ? SOLID : DASH);
      g.stroke();
    }
    g.restore();
  }
  function pillPath(g, x, y, w, h) {
    const r = h / 2;
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }
  // not under the rail, the plate or «Jugar», nor over a flag
  function labelOut(x, y, w, band) {
    if (x < 6 || x + w > M.W - 78 || y < band || y + 22 > M.H - 150) return true;
    return !!(M.look && M.look.flagIn && M.look.flagIn(x, y, x + w, y + 22));
  }
  function districtLabels(g) {
    if (!showDistricts()) return;
    g.save();
    g.font = '400 12px ' + ((M.look && M.look.font) || 'system-ui, sans-serif');
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    const band = M.look && M.look.bandTop ? M.look.bandTop() : 0;   // below the plate / news / league column
    for (const d of DIS) {
      M.Pin(d.c[0], d.c[1], 0, PT);
      const full = dFull[d.id], txt = full ? '+' + Math.round(cfg.dist.rent * 100) + ' %' : haveIn(d) + '/' + d.ks.length;
      const w = g.measureText(txt).width + 26, x = PT[0] - w / 2, y = PT[1] - 11;
      if (labelOut(x, y, w, band)) continue;
      g.globalAlpha = 0.92;
      g.fillStyle = full ? d.col : '#1c2627';
      pillPath(g, x, y, w, 22);
      g.fill();
      g.fillStyle = full ? '#ffffff' : d.col;
      g.beginPath(); g.arc(x + 11, y + 11, 4.5, 0, 6.2832); g.fill();
      g.fillStyle = '#ffffff';
      g.fillText(txt, x + 19, y + 12);
    }
    g.restore();
  }

  // ---------- the city shop: looks bought with coins (none of them changes a duel) ----------
  const ROOFS = [
    ['terra', 'Terracota', 'Terracotta', ['#c8553d', '#d9774f', '#b04a34']],
    ['mar', 'Mar', 'Sea', ['#2c7fb8', '#4a9ccc', '#24689a']],
    ['bosque', 'Bosque', 'Forest', ['#3f8f6f', '#5aa785', '#327258']],
    ['lavanda', 'Lavanda', 'Lavender', ['#6c5fb5', '#8b80cf', '#5a4e9c']],
    ['coral', 'Coral', 'Coral', ['#e07a9a', '#eb98b1', '#c9627f']],
    ['marfil', 'Marfil', 'Ivory', ['#e9e4d4', '#f5f0e1', '#d6cdb5']],
    ['pizarra', 'Pizarra', 'Slate', ['#2f3a3b', '#435150', '#56625f']],
    ['oro', 'Oro', 'Gold', ['#d9a441', '#e9bf5d', '#c08a2b']],
  ];
  const PALETA = ['paleta', 'Paleta', 'Palette', COLS.map((c) => c[0])];   // the weekly pass's last tier only
  const ROOF = {};
  for (const r of [...ROOFS, PALETA]) ROOF[r[0]] = r[3];
  // the robot's face: the eight stickers of art/robots; «Según juega» = S7's trait face (the default)
  const FACES = [['calm', 'Tranquilo', 'Calm'], ['wise', 'Sabio', 'Wise'], ['fast', 'Rápido', 'Quick'], ['sneaky', 'Pillo', 'Sneaky'],
    ['shield', 'Escudo', 'Shield'], ['fierce', 'Fiero', 'Fierce'], ['gold', 'Dorado', 'Gold'], ['boss', 'Jefe', 'Boss']];
  // the flag's cloth (S5 draws it once M.look.flagStyles is true; until then the shop does not sell flags)
  const FLAGS = [['cola', 'Cola', 'Swallowtail'], ['pico', 'Pico', 'Pennant'], ['recta', 'Recta', 'Square'], ['franja', 'Franja', 'Stripe'], ['estrella', 'Estrella', 'Star']];
  const flagsOn = () => !!(M.look && M.look.flagStyles);
  const ARTP = (p, cls) => '<img class="' + (cls || 'me-art') + '" src="art/' + p + '.webp" alt="" draggable="false">';
  const SK = () => S().sk;
  const owns = (key) => SK().own.includes(key);
  function itemOf(kind, id) {
    const pick = (list, prices) => {
      const j = list.findIndex((x) => x[0] === id);
      if (j < 0) return null;
      const p = prices[j] || 0, cut = p && deal().key === kind + ':' + id;
      return { p: cut ? r5(p * (1 - cfg.deal)) : p, was: cut ? p : 0, name: T(list[j][1], list[j][2]) };
    };
    if (kind === 'r') {
      if (id === 'none') return { p: 0, name: T('Mosaico', 'Mosaic') };
      if (id === PALETA[0]) return owns('r:' + id) ? { p: 0, name: T(PALETA[1], PALETA[2]) } : null;
      return pick(ROOFS, cfg.price.roof);
    }
    if (kind === 'c') return S().cols.includes(id) ? { p: 0, name: colName(id) } : null;
    if (kind === 'f') return id === 'auto' ? { p: 0, name: T('Según juega', 'As it plays') } : pick(FACES, cfg.price.face);
    if (kind === 'g') return pick(FLAGS, cfg.price.flag);
    return null;
  }
  function colName(c) { const n = COLS.find((x) => x[0] === c); return n ? T(n[1], n[2]) : c; }
  function worn(kind, id) {
    const sk = SK(), col = S().col;
    if (kind === 'r') return id === 'none' ? !sk.r && !col : sk.r === id;
    if (kind === 'c') return !sk.r && col === id;
    if (kind === 'f') return id === 'auto' ? !sk.f : sk.f === id;
    return id === FLAGS[0][0] ? !sk.g : sk.g === id;
  }
  function wear(kind, id) {
    const sk = SK(), st = S();
    if (kind === 'r') { sk.r = id === 'none' ? null : id; st.col = null; }
    else if (kind === 'c') { sk.r = null; st.col = id; }
    else if (kind === 'f') sk.f = id === 'auto' ? null : id;
    else sk.g = id === FLAGS[0][0] ? null : id;
  }
  function itemHtml(kind, id, vis) {
    const it = itemOf(kind, id);
    if (!it) return '';
    const own = it.p === 0 || owns(kind + ':' + id), on = worn(kind, id);
    let tail = (it.was ? '<s>' + fmt(it.was) + '</s> ' : '') + fmt(it.p) + ' ' + COIN;
    if (on) tail = T('Puesto', 'On', 'Em uso');
    else if (own) tail = T('Poner', 'Use');
    let cl = 'me-it';
    if (own) cl += ' me-own';
    if (on) cl += ' me-on';
    return '<button type="button" class="' + cl + '" data-sk="' + kind + ':' + esc(id) + '">' + vis + '<small>' + esc(it.name) + '</small><b>' + tail + '</b></button>';
  }
  const swatch = (c) => '<i class="me-sw" style="background:linear-gradient(135deg,' + c[0] + ' 0 34%,' + c[1 % c.length] + ' 34% 67%,' + c[2 % c.length] + ' 67%)"></i>';
  function roofItems() {
    const mosaic = M.COL && M.COL.length >= 3 ? M.COL : ['#c8553d', '#3f8f6f', '#2c7fb8'];
    let h = itemHtml('r', 'none', swatch(mosaic));
    for (const c of S().cols) h += itemHtml('c', c, swatch([c, c, c]));
    for (const r of ROOFS) h += itemHtml('r', r[0], swatch(r[3]));
    if (owns('r:' + PALETA[0])) h += itemHtml('r', PALETA[0], swatch(PALETA[3]));
    else h += '<button type="button" class="me-it me-lock" data-pass="1">' + swatch(PALETA[3]) + '<small>' + T(PALETA[1], PALETA[2]) + '</small><b>' + T('Pase, nivel 30', 'Pass, tier 30') + '</b></button>';
    return h;
  }
  function faceItems() {
    const base = baseFace ? baseFace() : 'art/robots/calm.webp';
    let h = itemHtml('f', 'auto', '<img class="me-face" src="' + esc(base) + '" alt="">');
    for (const f of FACES) h += itemHtml('f', f[0], ARTP('robots/' + f[0], 'me-face'));
    return h;
  }
  function flagItems() {
    let h = '';
    for (const f of FLAGS) h += itemHtml('g', f[0], '<i class="me-fg me-fg-' + f[0] + '"></i>');
    return h;
  }
  // today's offer: one look not owned, -30 % for the day (the same pick all day, kept in sv.meta.deal)
  function deal() {
    const st = S(), t = today();
    if (st.deal && st.deal.d === t) return st.deal;
    const all = [...ROOFS.map((r) => 'r:' + r[0]), ...FACES.slice(1).map((f) => 'f:' + f[0])].filter((k) => !owns(k));
    st.deal = { d: t, key: all.length ? all[hash(t + ':deal') % all.length] : '', seen: 0 };
    return st.deal;
  }
  function dealHtml() {
    const d = deal();
    if (!d.key || owns(d.key)) return '';
    const kind = d.key[0], id = d.key.slice(2);
    const vis = kind === 'r' ? swatch(ROOF[id]) : ARTP('robots/' + id, 'me-face');
    return '<h3>' + T('Oferta de hoy: -', "Today's offer: -") + Math.round(cfg.deal * 100) + ' %</h3><div class="me-shop me-deal">' + itemHtml(kind, id, vis) + '</div>';
  }
  // the first thing in the shop the player cannot pay yet (the coin packs say «have / price»); 0 = he can pay it all
  function cheapest() {
    const all = [...ROOFS.map((r) => 'r:' + r[0]), ...FACES.slice(1).map((f) => 'f:' + f[0])].filter((k) => !owns(k)).map((k) => itemOf(k[0], k.slice(2)).p);
    if (!premOn()) all.push(premPrice());
    for (const id of Object.keys(cfg.boost)) if (!upOn(id)) all.push(cfg.boost[id].p);
    const over = all.filter((p) => p > coins());
    return over.length ? Math.min(...over) : 0;
  }
  function openShop() {
    const dl = deal();
    if (!dl.seen) { dl.seen = 1; saveSoon(); hud(); }
    let h = '<div class="me"><h2>' + ARTP('city/shop') + T('Tienda de la ciudad', 'City shop') + '<span class="me-n">' + fmt(coins()) + ' ' + COIN + '</span></h2>' + dealHtml() +
      '<h3>' + T('Tejados de tus manzanas', 'Roofs of your blocks') + '</h3><div class="me-shop">' + roofItems() + '</div>' +
      '<h3>' + T('Cara de tu robot', "Your robot's face") + '</h3><div class="me-shop">' + faceItems() + '</div>';
    h += '<h3>' + T('Mejoras', 'Upgrades') + '</h3><div class="me-ups">' + UPS.map(upHtml).join('') + '</div>';
    if (flagsOn()) h += '<h3>' + T('Bandera', 'Flag') + '</h3><div class="me-shop">' + flagItems() + '</div>';
    h += '<p class="me-sub">' + T('Nada de esta tienda cambia un duelo.', 'Nothing in this shop changes a duel.') + '</p></div>';
    const bt = [];
    if (M.B && M.B.shop) bt.push([T('Comprar monedas', 'Buy coins'), 'g', () => { if (!M.money || !M.money.buy(cheapest(), 'shop')) M.B.shop(); }]);
    bt.push([T('Pase de la semana', 'Weekly pass'), '', openPass]);
    bt.push([T('Cerrar', 'Close'), 'w', null]);
    sheet(h, bt, { cls: 'me-wide' });
    tip('shop', 1, T('Lo que compres aquí se ve en el mapa.', 'What you buy here shows on the map.'));
  }
  // short of coins: S8's offer (packs, a coin ad) right away; without it, the toast alone
  function short(need) {
    toast(T('Te faltan ' + fmt(need) + ' monedas', fmt(need) + ' coins short'));
    if (!M.money || !M.money.offer) return;
    M.closeSheet();
    setTimeout(() => { if (!M.money.offer('short', { need })) openShop(); }, 300);
  }
  function itemTap(el) {
    const raw = el.dataset.sk || '', cut = raw.indexOf(':');
    if (cut < 1) return;
    const kind = raw.slice(0, cut), id = raw.slice(cut + 1), it = itemOf(kind, id), key = kind + ':' + id;
    if (!it) return;
    if (it.p > 0 && !owns(key)) {
      if (coins() < it.p) { short(it.p - coins()); return; }
      if (!M.spend(it.p, 'skin_' + kind)) return;
      SK().own.push(key);
      toast(T('Es tuyo: ', 'Yours: ') + it.name);
      if (M.sfx) M.sfx('win');
    }
    wear(kind, id);
    saveSoon();
    emit('meta:skin', skinOf());
    M.kick();
    openShop();
  }
  // what other phones need to draw my looks (S2 carries it in the owner record): {r roof scheme, c album colour, f face, g flag}
  function skinOf() { const sk = SK(); return { r: sk.r || null, c: S().col || null, f: sk.f || null, g: sk.g || null }; }
  // my robot's face: the one bought, else S7's trait face (duel.js and look.js ask M.robot.face(); robot.js's own page: ASK S7)
  let baseFace = null;
  function wrapFace() {
    const R = M.robot;
    if (!R || typeof R.face !== 'function' || R.face.meta) return;
    const base = R.face;
    baseFace = () => base();
    const f = (r) => {
      const p = SK().f;
      return !r && p ? 'art/robots/' + p + '.webp' : base(r);
    };
    f.meta = true;
    R.face = f;
  }

  // ---------- the weekly pass (free): 30 tiers a week, points from all the city does; it starts again with S2's season
  // (Monday 00:00 UTC). A tier pays the moment it is reached: nothing to claim, nothing lost at the reset ----------
  const TIERS = 30, WEEK = 6048e5, MON = 3456e5;   // 1970-01-05 00:00 UTC was a Monday
  const weekNo = () => Math.floor((Date.now() - MON) / WEEK);
  const weekStop = () => MON + (weekNo() + 1) * WEEK;
  const needOf = (t) => Math.round(cfg.pass.need + cfg.pass.per * t);   // points from tier t - 1 to tier t
  function PS() {
    const p = S().ps, w = weekNo();
    if (p.w !== w) { p.w = w; p.pts = 0; p.ov = 0; p.tier = 0; p.seen = 0; p.fg = {}; p.pg = {}; }
    return p;
  }
  function rewardOf(t) {
    if (t === TIERS) return { k: 'look', key: 'r:' + PALETA[0] };
    if (t === 15) return { k: 'face' };
    if (t % 10 === 0) return { k: 'chip' };
    if (t % 5 === 0) return { k: 'chest', n: t === 25 ? 200 : 100 };
    return { k: 'coins', n: r5(10 + t) };
  }
  function nextChip() {
    const R = M.robot;
    if (!R || !R.chips || !R.owns || !R.lvl) return null;
    const l = R.lvl();
    return R.chips.find((c) => !R.owns(c.id) && c.lvl <= l) || null;
  }
  // a reward as it pays today: a face or roof already owned, a chip with no chip to give, become coins
  function resolve(r) {
    if (r.k === 'face') {
      const f = FACES.find((x, j) => j > 0 && !owns('f:' + x[0]));
      return f ? { k: 'look', key: 'f:' + f[0], vis: ARTP('robots/' + f[0], 'me-ico'), name: T(f[1], f[2]) } : { k: 'coins', n: 500 };
    }
    if (r.k === 'chip') {
      const c = nextChip();
      if (c && M.robot.give) return { k: 'chip', id: c.id, vis: ARTP('robots/calm', 'me-ico'), name: T(c.n[0], c.n[1]) };
      return { k: 'coins', n: c ? c.cost : 300 };
    }
    if (r.k === 'look') return owns(r.key) ? { k: 'coins', n: 800 } : { k: 'look', key: r.key, vis: swatch(PALETA[3]), name: T(PALETA[1], PALETA[2]) };
    return r;
  }
  function passPay(t) {
    const r = resolve(rewardOf(t));
    keep('fg', t, r);
    let what = '';
    if (r.k === 'look') { SK().own.push(r.key); what = r.name; }
    else if (r.k === 'chip') { M.robot.give(r.id); what = r.name; }
    else { grant(r.n, 'pass'); what = '+' + r.n; }
    if (premOn()) what += ' · ' + premPay(t);
    if (seenPart('pass')) toast(T('Pase: nivel ', 'Pass: tier ') + t + ' ' + what);
  }
  function passOver(p, n) {
    p.ov = (p.ov || 0) + n;
    const k = Math.floor(p.ov / Math.max(1, cfg.pass.over));
    if (k < 1) return;
    p.ov -= k * cfg.pass.over;
    grant(k * cfg.pass.overPay, 'pass');
    toast(T('Pase completo: +', 'Pass complete: +', 'Passe completo: +') + k * cfg.pass.overPay);
  }
  function passAdd(n) {
    if (typeof n !== 'number' || n <= 0) return;
    const p = PS();
    if (p.tier >= TIERS) { passOver(p, n); return; }
    p.pts += n;
    let up = 0;
    while (p.tier < TIERS && p.pts >= needOf(p.tier + 1)) {
      p.pts -= needOf(p.tier + 1);
      p.tier++; up++;
      passPay(p.tier);
    }
    if (p.tier >= TIERS) p.pts = 0;
    if (!up) return;
    if (seenPart('pass')) tip('pass', 1, T('Has subido en el pase de la semana. Tócalo para ver los premios.', 'You went up in the weekly pass. Tap it to see the prizes.'));
    saveSoon();
    emit('meta:pass', { tier: p.tier });
    hud();
  }
  function rewardVis(r) {
    if (r.k === 'chest') return ART('chest', 'me-ico') + '<small>' + r.n + '</small>';
    if (r.k === 'coins') return COIN + '<small>' + r.n + '</small>';
    return r.vis + '<small>' + esc(r.name) + '</small>';
  }
  function tierHtml(j, t) {
    let cl = 'me-t';
    if (j <= t) cl += ' me-ok';
    else if (j === t + 1) cl += ' me-now';
    const fg = PS().fg, paid = j <= t && fg && fg[j];
    return '<i class="' + cl + '"><b>' + j + '</b>' + rewardVis(paid || resolve(rewardOf(j))) + premCell(j, t) + '</i>';
  }
  const canTierAd = () => { const p = PS(); return p.ad !== today() && p.tier < TIERS && adOk('tier'); };
  function tierAd() {
    M.B.rewarded((ok) => {
      if (!ok) return;
      const p = PS();
      p.ad = today();
      passAdd(needOf(p.tier + 1) - p.pts);
      openPass();
    }, 'city_tier');
  }
  function leftText() {
    const left = Math.max(0, weekStop() - Date.now()), d = Math.floor(left / 864e5), h = Math.floor((left % 864e5) / 36e5);
    return T('Quedan ' + d + ' d ' + h + ' h', d + ' d ' + h + ' h left');
  }
  function openPass() {
    const p = PS(), t = p.tier, need = t < TIERS ? needOf(t + 1) : 1;
    p.seen = t;
    saveSoon(); hud();
    emit('pass_view', { tier: t, prem: premOn() });
    track('pass_view', { k: premOn() ? 'prem' : 'free', n: t });
    let cells = '';
    for (let j = 1; j <= TIERS; j++) cells += tierHtml(j, t);
    const sub = t >= TIERS ? T('Pase completo. Hasta el lunes, +' + cfg.pass.overPay + ' monedas cada ' + cfg.pass.over + ' puntos.', 'Pass complete. Until Monday, +' + cfg.pass.overPay + ' coins every ' + cfg.pass.over + ' points.', 'Passe completo. Até segunda, +' + cfg.pass.overPay + ' moedas a cada ' + cfg.pass.over + ' pontos.')
      : T(Math.floor(p.pts) + ' / ' + need + ' puntos para el nivel ' + (t + 1), Math.floor(p.pts) + ' / ' + need + ' points to tier ' + (t + 1));
    const html = '<div class="me"><h2>' + ART('chest') + T('Pase de la semana', 'Weekly pass') + '<span class="me-n">' + t + ' / ' + TIERS + '</span></h2>' +
      '<div class="me-bar"><u style="width:' + (t >= TIERS ? 100 : Math.round(p.pts / need * 100)) + '%"></u></div><p class="me-sub">' + sub + ' · ' + leftText() + '</p>' +
      '<div class="me-track">' + cells + '</div>' +
      '<p class="me-sub">' + T('Arriba, gratis para todos. Abajo, premium: se compra con monedas y vale hasta el lunes. Puntos por duelos, plantas, alquiler, misiones, cartas, calles y barrios.',
        'Top row: free for everyone. Bottom row: premium, bought with coins, valid until Monday. Points for duels, floors, rent, missions, cards, streets and districts.') + '</p></div>';
    const bt = [];
    if (!premOn()) bt.push(['<span>' + T('Pase premium', 'Premium pass') + '</span><span>' + fmt(premPrice()) + ' ' + COIN + '</span>', 'g', buyPrem, true]);
    if (canTierAd()) bt.push(['<span>' + T('Subir un nivel', 'Go up a tier') + play() + '</span>', premOn() ? 'g' : '', tierAd]);
    bt.push([T('Tienda de la ciudad', 'City shop'), '', openShop]);
    bt.push([T('Cerrar', 'Close'), 'w', null]);
    const d = sheet(html, bt, { cls: 'me-wide' });
    if (d) setTimeout(() => centreTrack(d), 60);
  }
  function centreTrack(d) {
    const tr = d.querySelector('.me-track'), now = tr && (tr.querySelector('.me-now') || tr.lastElementChild);
    if (now) tr.scrollLeft = Math.max(0, now.offsetLeft - tr.clientWidth / 2 + now.offsetWidth / 2);
  }

  // ---------- prestige: a complete album makes the city gold and gives a free first block in another city; the
  // collection of cities shows every emblem (art/emblem/<id>.webp), grey until visited, gold when complete ----------
  const cityList = () => {
    const c = M.cities, l = c && Array.isArray(c.list) ? c.list : [];
    return l.map((x) => (typeof x === 'string' ? { id: x } : x)).filter((x) => x && x.id);
  };
  const cityName = (id) => { try { return (M.cities && M.cities.name && M.cities.name(id)) || id; } catch (e) { return id; } };
  const mineHere = () => { const o = blocks(); return Object.keys(o).some((i) => o[i].on); };
  // the free block: any grey block nobody holds (not a landmark's guardian) in a city where I hold nothing yet
  function canFree(k) {
    const st = S();
    if ((st.free || 0) <= 0 || st.done[cityId()] || mineHere() || !k || k.lm) return false;
    if (M.world && M.world.known && !M.world.known()) return false;   // the city's map has not come yet: it may be somebody's
    const o = M.world && M.world.ownerOf ? M.world.ownerOf(k) : null;
    return !o;
  }
  function takeFree(k) {
    if (!canFree(k)) return;
    const st = S();
    st.free--;
    M.claim(k, {});
    emit('block:won', { k });
    if (M.riseBlock) M.riseBlock(k);
    if (M.world && M.world.sync) M.world.sync();   // S2's map asks the server for a block won on this phone
    saveSoon(); hud(); M.kick();
    toast(T('Manzana gratis: es tuya', 'Free block: it is yours'));
  }
  function freeTip() {
    const st = S();
    if (st.free > 0 && !st.done[cityId()] && !mineHere()) tip('free:' + cityId(), 1, T('Tu primera manzana aquí es gratis: toca una gris.', 'Your first block here is free: tap a grey one.'));
  }
  function cityCell(c, st) {
    const id = c.id, gold = !!st.done[id], seen = !!(st.vis[id] || st.ap[id]), a = st.ap[id];
    let cl = 'me-cy';
    if (gold) cl += ' me-gold';
    else if (!seen) cl += ' me-off';
    let sub = '&nbsp;';
    if (gold) sub = '★';
    else if (a && a[1]) sub = a[0] + '/' + a[1];
    return '<button type="button" class="' + cl + '" data-city="' + esc(id) + '"><img src="art/emblem/' + esc(id) + '.webp" alt="" loading="lazy" draggable="false">' +
      '<small>' + esc(cityName(id)) + '</small><b>' + sub + '</b></button>';
  }
  function openCities() {
    const st = S(), list = cityList();
    if (!list.length) return;
    const gold = list.filter((c) => st.done[c.id]).length, seen = list.filter((c) => st.vis[c.id] || st.ap[c.id]).length;
    const free = st.free > 0 ? '<p class="me-hint">' + T('Tienes ' + st.free + ' manzana gratis para otra ciudad.', 'You have ' + st.free + ' free block for another city.') + '</p>' : '';
    sheet('<div class="me"><h2>' + ART('album') + T('Colección de ciudades', 'City collection') + '<span class="me-n">★ ' + gold + ' / ' + list.length + '</span></h2>' +
      '<p class="me-sub">' + T('Visitadas: ', 'Visited: ') + seen + ' · ' + T('álbum completo: la ciudad se vuelve de oro.', 'a complete album turns the city gold.') + '</p>' + free +
      '<div class="me-cities">' + list.map((c) => cityCell(c, st)).join('') + '</div></div>',
    [[T('Cerrar', 'Close'), 'w', null]], { cls: 'me-wide' });
  }
  function cityTap(el) {
    const id = el.dataset.city;
    if (!id || id === cityId()) { M.closeSheet(); return; }
    M.closeSheet();
    if (M.cities && M.cities.load) M.cities.load(id);
  }

  // ---------- the block of the day: one playable block per city and day, the same on every phone (FNV of date + city);
  // a win there pays double and is a mission; the map rings it in gold ----------
  let hotK = null, hotDay = '';
  function hot() {
    const t = today() + ':' + cityId();
    if (hotDay === t) return hotK;
    hotDay = t;
    const p = (M.play || []).filter((k) => !k.lm);
    hotK = p.length ? p[hash(t + ':hot') % p.length] : null;
    return hotK;
  }
  const isHot = (k) => !!k && hot() === k;
  function hotLine(k) {
    if (!isHot(k)) return '';
    return '<p class="me-hint">' + T('Manzana del día: ganarla paga ×' + cfg.hot + '.', 'Block of the day: a win here pays ×' + cfg.hot + '.') + '</p>';
  }
  function hotTip() {
    const k = hot(), st = S();
    if (!k || st.hotSeen === hotDay || (M.ftue && M.ftue.step !== 'done') || !seenPart('hot')) return;
    st.hotSeen = hotDay;
    saveSoon();
    setTimeout(() => M.toast(T('La manzana del borde dorado paga ×' + cfg.hot + ' hoy', 'The block with the golden edge pays ×' + cfg.hot + ' today', 'O quarteirão de borda dourada paga ×' + cfg.hot + ' hoje'), 3200), 2500);
  }
  const HOT_A = [0, 0], HOT_B = [0, 0];
  function hotLayer(g) {
    const k = hot();
    if (!k || !city || !onMap() || !M.Pin || !toured() || !seenPart('hot')) return;
    const x0 = k.x0 - 3, y0 = k.y0 - 3, x1 = k.x1 + 3, y1 = k.y1 + 3;
    g.save();
    g.strokeStyle = '#ffbf3a';
    g.lineWidth = 4;
    g.globalAlpha = 0.95;
    g.setLineDash(SOLID);
    g.beginPath();
    M.Pin(x0, y0, 0, HOT_A); g.moveTo(HOT_A[0], HOT_A[1]);
    M.Pin(x1, y0, 0, HOT_B); g.lineTo(HOT_B[0], HOT_B[1]);
    M.Pin(x1, y1, 0, HOT_B); g.lineTo(HOT_B[0], HOT_B[1]);
    M.Pin(x0, y1, 0, HOT_B); g.lineTo(HOT_B[0], HOT_B[1]);
    g.closePath();
    g.stroke();
    g.restore();
  }
  function albumGrid(have) {
    if (!DIS.length) return '<div class="me-grid">' + cards.map((c) => cardHtml(c, have)).join('') + '</div>';
    let h = '';
    for (const d of DIS) {
      const cs = cards.filter((c) => dOf[c.k.i] === d.id);
      if (!cs.length) continue;
      h += '<h3><i class="me-dot" style="background:' + d.col + '"></i>' + dName(d) + ' <span class="me-n">' + haveIn(d) + '/' + d.ks.length + '</span></h3>' +
        '<div class="me-grid">' + cs.map((c) => cardHtml(c, have)).join('') + '</div>';
    }
    return h;
  }

  // ---------- achievements (lifetime, every city): four steps each, paid the moment a step is reached ----------
  const ACH = [
    ['win', 'Duelos ganados', 'Duels won', [10, 50, 200, 1000]],
    ['floor', 'Plantas construidas', 'Floors built', [10, 50, 150, 500]],
    ['rent', 'Alquiler recogido', 'Rent collected', [500, 3000, 15000, 60000]],
    ['card', 'Cartas del álbum', 'Album cards', [20, 100, 300, 1000]],
    ['district', 'Barrios enteros', 'Whole districts', [1, 5, 15, 40]],
    ['street', 'Calles enteras', 'Whole streets', [1, 10, 30, 100]],
    ['city', 'Ciudades visitadas', 'Cities visited', [2, 5, 15, 40]],
    ['gold', 'Ciudades de oro', 'Gold cities', [1, 3, 10, 25]],
    ['streak', 'Días seguidos', 'Days in a row', [3, 7, 30, 100]],
  ];
  const ACH_PAY = [50, 120, 300, 800];
  const achOf = (key) => ACH.find((a) => a[0] === key);
  function achStep(a) {
    const st = S(), v = st.lt[a[0]] || 0;
    let n = 0;
    while (n < a[3].length && v >= a[3][n]) n++;
    return n;
  }
  function achCheck(a) {
    const st = S(), had = st.lg[a[0]] || 0, now = achStep(a);
    if (now <= had) return;
    st.lg[a[0]] = now;
    for (let j = had; j < now; j++) {
      grant(ACH_PAY[j], 'achievement');
      passAdd(cfg.pass.ach);
      toast(T(a[1], a[2]) + ': ' + a[3][j] + ' ★ +' + ACH_PAY[j]);
    }
    saveSoon();
    emit('meta:achievement', { id: a[0], step: now });
  }
  function count(key, n) {
    const a = achOf(key);
    if (!a || typeof n !== 'number' || n <= 0) return;
    const st = S();
    st.lt[key] = (st.lt[key] || 0) + n;
    achCheck(a);
  }
  function atLeast(key, v) {
    const a = achOf(key), st = S();
    if (!a || (st.lt[key] || 0) >= v) return;
    st.lt[key] = v;
    achCheck(a);
  }
  function achRow(a) {
    const st = S(), v = st.lt[a[0]] || 0, n = achStep(a), top = n >= a[3].length;
    const goal = top ? Math.max(1, v) : a[3][n], from = n ? a[3][n - 1] : 0;
    const pc = top ? 100 : Math.round(((v - from) / Math.max(1, goal - from)) * 100);
    const stars = '★'.repeat(n) + '☆'.repeat(a[3].length - n);
    const right = top ? '✓' : '+' + ACH_PAY[n] + ' ' + COIN;
    return '<div class="me-row' + (top ? ' me-ok' : '') + '"><div><b>' + T(a[1], a[2]) + '</b> <small>' + stars + '</small><div class="me-bar"><u style="width:' + pc + '%"></u></div>' +
      '<small>' + fmt(v) + ' / ' + fmt(goal) + '</small></div><span>' + right + '</span></div>';
  }
  function openAch() {
    const got = ACH.reduce((s, a) => s + achStep(a), 0);
    sheet('<div class="me"><h2>' + ART('flag') + T('Logros', 'Achievements') + '<span class="me-n">★ ' + got + ' / ' + ACH.length * 4 + '</span></h2>' +
      ACH.map(achRow).join('') + '</div>', [[T('Cerrar', 'Close'), 'w', null]], { cls: 'me-wide' });
  }

  // ---------- upgrades (coin sinks with a use, none of them in a duel): the safe holds 16 h of rent instead of 8 for a
  // week; the insurance keeps a block's floors when a rival takes it, for 3 days. Buying again adds the time ----------
  const UPS = [['vault', 'Caja fuerte', 'Safe', 'Tus manzanas guardan 16 h de alquiler, no 8', 'Your blocks hold 16 h of rent, not 8', 'rent'],
    ['ins', 'Seguro', 'Insurance', 'Si te quitan una manzana, no pierde plantas', 'A block taken from you keeps its floors', 'shield']];
  const upLeft = (id) => Math.max(0, ((S().bo || {})[id] || 0) - Date.now());
  const upOn = (id) => upLeft(id) > 0;
  function leftShort(ms) {
    const d = Math.floor(ms / 864e5), h = Math.ceil((ms % 864e5) / 36e5);
    return d ? d + ' d ' + h + ' h' : h + ' h';
  }
  function upHtml(u) {
    const c = cfg.boost[u[0]], left = upLeft(u[0]);
    const tail = left ? T('Activa: ', 'On: ') + leftShort(left) + ' · +' + c.days + ' d ' + fmt(c.p) + ' ' + COIN : c.days + ' d · ' + fmt(c.p) + ' ' + COIN;
    return '<button type="button" class="me-it me-up' + (left ? ' me-on' : '') + '" data-up="' + u[0] + '">' + ART(u[5], 'me-face') + '<small><b>' + T(u[1], u[2]) + '</b> ' + T(u[3], u[4]) + '</small><b>' + tail + '</b></button>';
  }
  function upTap(el) {
    const id = el.dataset.up, c = cfg.boost[id], u = UPS.find((x) => x[0] === id);
    if (!c || !u) return;
    if (coins() < c.p) { short(c.p - coins()); return; }
    if (!M.spend(c.p, 'up_' + id)) return;
    const st = S();
    if (!st.bo) st.bo = {};
    if (id === 'vault') bankAll(Date.now());
    st.bo[id] = Math.max(Date.now(), st.bo[id] || 0) + c.days * 864e5;
    toast(T(u[1], u[2]) + ': ' + leftShort(upLeft(id)));
    if (M.sfx) M.sfx('win');
    saveSoon();
    emit('meta:upgrade', { id, until: st.bo[id] });
    openShop();
  }

  // ---------- the pass's premium track (lead 00:0x): bought with coins for this week (HQ city.pass.price, per country
  // city.pass.price.<cc>), every tier gets a second reward; bought late, the tiers already reached pay at once ----------
  const VOUCH = [3, 6, 9, 13, 17, 22, 26, 29];
  function premOf(t) {
    if (t === TIERS) return { k: 'title' };
    if (t === 20) return { k: 'slot' };
    if (VOUCH.includes(t)) return { k: 'voucher' };
    if (t % 5 === 0) return { k: 'roof' };
    if (t % 4 === 0) return { k: 'face' };
    if (t === 7 || t === 19) return { k: 'flag' };
    return { k: 'coins', n: r5(20 + 3 * t) };
  }
  const unowned = (kind, list, from) => list.find((x, j) => j >= from && !owns(kind + ':' + x[0])) || null;
  function premLook(r) {
    if (r.k === 'roof') {
      const x = unowned('r', [...ROOFS].reverse(), 0);
      return x ? { k: 'look', key: 'r:' + x[0], vis: swatch(x[3]), name: T(x[1], x[2]) } : { k: 'coins', n: 600 };
    }
    if (r.k === 'face') {
      const x = unowned('f', FACES, 1);
      return x ? { k: 'look', key: 'f:' + x[0], vis: ARTP('robots/' + x[0], 'me-ico'), name: T(x[1], x[2]) } : { k: 'coins', n: 400 };
    }
    const x = flagsOn() ? unowned('g', FLAGS, 1) : null;
    return x ? { k: 'look', key: 'g:' + x[0], vis: '<i class="me-fg me-fg-' + x[0] + '"></i>', name: T(x[1], x[2]) } : { k: 'coins', n: 300 };
  }
  // a reward only S2 / S7 can deliver (a 2nd night robot, a district title) is coins until their side says it is there
  function premResolve(r) {
    if (r.k === 'roof' || r.k === 'face' || r.k === 'flag') return premLook(r);
    if (r.k === 'voucher') return { k: 'voucher', vis: ART('crane', 'me-ico'), name: T('Planta gratis', 'Free floor') };
    if (r.k === 'slot') return M.world && M.world.slots ? { k: 'slot', vis: ARTP('robots/shield', 'me-ico'), name: T('2.º robot', '2nd robot') } : { k: 'coins', n: 400 };
    if (r.k === 'title') return M.world && M.world.titles ? { k: 'title', vis: ART('flag', 'me-ico'), name: T('Título', 'Title') } : { k: 'coins', n: 500 };
    return r;
  }
  const premOn = () => PS().prem === weekNo();
  function premPrice() {
    const g = M.money && M.money.get, cc = String(M.cc || '').toLowerCase();
    const v = g ? Number(g('city.pass.price.' + cc, null) || g('city.pass.price', cfg.pass.price)) : cfg.pass.price;
    return v > 0 ? Math.round(v) : cfg.pass.price;
  }
  // what a reached tier paid stays what its cell shows (a look bought later must not change the past)
  function keep(slot, t, r) {
    const p = PS();
    if (!p[slot]) p[slot] = {};
    p[slot][t] = { k: r.k, n: r.n, vis: r.vis, name: r.name };
  }
  function premPay(t) {
    const r = premResolve(premOf(t)), st = S();
    keep('pg', t, r);
    let what = '';
    if (r.k === 'look') { SK().own.push(r.key); what = r.name; }
    else if (r.k === 'voucher') { st.fv = (st.fv || 0) + 1; what = r.name; }
    else if (r.k === 'slot') { st.slot2 = weekStop(); what = r.name; }
    else if (r.k === 'title') { st.title = { w: weekNo(), city: cityId() }; what = r.name; }
    else { grant(r.n, 'pass_premium'); what = '+' + r.n; }
    return what;
  }
  function track(step, o) { try { if (M.money && M.money.track) M.money.track(step, o); } catch (e) { if (M.report) M.report('meta track', e); } }
  function buyPrem() {
    const price = premPrice(), p = PS();
    if (premOn()) return;
    if (coins() < price) {
      track('pass_short', { n: price - coins() });
      if (!M.money || !M.money.buy(price, 'pass')) short(price - coins());
      return;
    }
    if (!M.spend(price, 'pass_premium')) return;
    p.prem = weekNo();
    const got = [];
    for (let j = 1; j <= p.tier; j++) got.push(premPay(j));
    saveSoon();
    emit('pass_buy', { price, tier: p.tier });
    track('pass_buy', { k: String(p.tier), n: price });
    toast(T('Pase premium de esta semana', "This week's premium pass") + (got.length ? ' · ' + got.length + T(' premios', ' prizes') : ''));
    if (M.sfx) M.sfx('win');
    openPass();
  }
  // what buying it now would pay for the tiers already reached (money.js's offer): how many of each kind, the coins added up
  function premNow() {
    const out = {};
    for (let j = 1; j <= PS().tier; j++) {
      const r = premOf(j), x = premResolve(r), k = x.k === 'coins' ? 'coins' : r.k;
      out[k] = (out[k] || 0) + (k === 'coins' ? x.n : 1);
    }
    return out;
  }
  function premCell(j, t) {
    const pg = PS().pg, on = premOn(), r = (on && j <= t && pg && pg[j]) || premResolve(premOf(j));
    let cl = 'me-pr';
    if (!on) cl += ' me-lk';
    else if (j <= t) cl += ' me-ok';
    return '<span class="' + cl + '">' + rewardVis(r) + '</span>';
  }
  // a floor paid with a voucher (the premium track's): the same build, no coins
  function voucherFloor(i, opt) {
    const st = S();
    if ((st.fv || 0) <= 0) return;
    if (build(i, true)) st.fv--;
    saveSoon();
    openBuild(i, opt);
  }

  // ---------- public ----------
  M.meta = {
    cfg, last: null, drawRent: true, drawDistricts: true,
    coins, grant, spend: (n, why) => M.spend(n, why),
    floors: floorsOf,
    height: (k) => cfg.hgt[floorsOf(k)],
    defence: (k) => cfg.def[floorsOf(k)],
    defenceOf: (f) => cfg.def[Math.max(0, Math.min(cfg.maxF, Math.trunc(Number(f) || 0)))],
    cost: (f) => cfg.cost[f] || 0,
    pending: (k) => Math.floor(k === undefined || k === null ? pendAll(Date.now()) : pend(rec(ki(k)), Date.now())),
    rent: (k) => { const b = rec(ki(k)); return b && b.on ? rate(b) : 0; },
    reward: (k, d) => reward(K(ki(k)), d || { won: true }),
    collect: (k) => collect(k === undefined || k === null ? null : ki(k), 1),
    build, openBuild, openAlbum, openMissions, openCollect, canDouble, double,
    album: (id) => album(id),
    crown: (id) => !!S().done[id || cityId()],
    colour: () => S().col,
    missions: () => { const D = day(); return D.ids.map((id) => ({ id, text: T(MIS[id].es, MIS[id].en), n: MIS[id].n, p: D.p[id] || 0, pay: MIS[id].pay, done: !!D.got[id] })); },
    streak: () => ({ n: streakNow(), due: chestDue(), next: chestPay(streakNext()) }),
    set: setOwn,
    hud,
    // round 2
    openShop, openPass, openCities, openAch, achievements: () => ACH.map((a) => ({ id: a[0], v: S().lt[a[0]] || 0, step: achStep(a), goals: [...a[3]] })), free: () => S().free || 0, canFree: (k) => canFree(K(ki(k))), takeFree: (k) => takeFree(K(ki(k))), skin: skinOf, face: () => SK().f || null, flag: (sk) => (sk && sk.g) || FLAGS[0][0],
    roof: (sk, i) => { const sc = sk && ROOF[sk.r]; return sc ? sc[(i || 0) % sc.length] : null; },
    districts: () => DIS.map((d) => ({ id: d.id, name: d.name, col: d.col, ks: [...d.ks], have: haveIn(d), full: !!dFull[d.id] })),
    district: (k) => { const d = DIS[dOf[ki(k)]]; return d ? { id: d.id, name: d.name, col: d.col, n: d.ks.length, have: haveIn(d), full: !!dFull[d.id] } : null; },
    pass: () => { const p = PS(); return { tier: p.tier, pts: p.pts, need: p.tier < TIERS ? needOf(p.tier + 1) : 0, tiers: TIERS, end: weekStop() }; },
    home: () => homeOf(), network: () => ({ groups: NET.groups.map((g) => [...g]), best: NET.best, size: netSize(), mult: netMultOf(netSize()) }),
    premium: () => ({ on: premOn(), price: premPrice(), now: premNow() }), vouchers: () => S().fv || 0, robotSlots: () => ((S().slot2 || 0) > Date.now() ? 2 : 1),
    title: () => { const x = S().title; return x && x.w === weekNo() ? x : null; },
    upgrade: (id) => upLeft(id), capHours: () => capH(),
    usualHour, rentNote: () => rentNote(Date.now()), life: (key) => S().lt[key] || 0, tomorrow,
    chestNow: () => { if (chestDue()) claimChest(streakNext()); },
    passAdd, hot: () => hot(), isHot: (k) => isHot(K(ki(k))),
  };

  // ---------- wiring ----------
  M.on('city:loaded', onCity);
  M.on('boot', () => { liveCfg(); pickerBadge(); wrapFace(); });
  M.on('duel:end', onDuelEnd);
  M.on('block:won', (d) => {
    if (between()) return;
    const i = ki(d && d.k);
    if (i >= 0 && isMine(i)) start(i, false);
    hud();
  });
  M.on('block:lost', (d) => {
    if (between()) return;
    const i = ki(d && d.k);
    if (i >= 0) stop(i);
    hud();
  });
  // a tap on one of my blocks: collect it and open its sheet (core then skips the duel)
  M.on('block:tap', (e) => {
    if (e && !e.handled && canFree(e.k) && !isMine(e.k)) { e.handled = true; openFree(e.k); return; }   // a free block to take
    if (!e || e.handled || !isMine(e.k)) return;
    e.handled = true;
    reconcile();
    collect(e.k.i, 1);
    openBuild(e.k);
  });
  M.on('tick:minute', () => { reconcile(); hud(); maybeChest(); });
  M.on('resume', (e) => { learnHour(); chestAsked = false; away = (e && e.awayMs) || 0; reconcile(); hud(); setTimeout(maybeChest, 1500); });
  M.on('coins', hud);
  M.on('world:report', (e) => { if (e && e.fresh) maybeChest(); });   // before world.js opens the report by itself
  M.on('sheet:close', reportNext);
  M.on('ftue', (e) => { if (e && e.step === 'duel') visit(); });
  M.on('ftue', (e) => { if (e && e.step === 'done') setTimeout(maybeChest, 3500); });
  M.on('hud', () => { if (city) { reconcile(); hud(); } });
  M.on('scene', (e) => { hudShow(); if (e && e.to === 'map') setTimeout(maybeChest, 800); });
  M.on('world:sync', () => { if (city) { reconcile(); hud(); } });
  M.on('world:nofloor', floorBack);
  M.on('world:claim', () => { if (city) { reconcile(); hud(); } });
  M.on('hide', badge);
  M.on('close', badge);
  M.styleHooks.push(styleHook);
  document.addEventListener('click', onClick);
  M.layers.map.push(rentLayer);
  M.layers.map.push(districtLabels);
  if (M.layers.under) { M.layers.under.push(districtLayer); M.layers.under.push(hotLayer); }
})();
