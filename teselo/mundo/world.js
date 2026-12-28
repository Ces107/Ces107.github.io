// Teselo 1.5.0 «Ciudad» world (S2): server sync, owners on the map, claims, report, revenge, season, push. API: coord/v140/API.md
// The server side is gamekit-api/app/city_world.py (its docstring has every route and answer). Offline-first: every call may
// fail; the last map of each city stays in sv.world.maps and the writes wait in a small queue (sv.world.q) until the server
// answers.
//   M.world.owners        {blockIndex: {nick, color, floors, mine, o, pk, since, name, def, robot: {w, pace, lvl}}} of this city
//   M.world.top           [{pk, nick, color, blocks, floors, score, rank}] this city's season ranking (10)
//   M.world.crown(pk)     1-3 for the season's top 3, else 0 (S5's crowns); entry.pk groups one owner's blocks
//   M.world.ownerOf(k)    the entry of block k, or null (grey)
//   M.world.build(k, n, paid)   tell the server block k has n floors now (S3 calls it after a floor; queued offline). The server
//                         takes one floor a call, so every floor it does not know yet goes first, in order
//   M.world.raise(k, n)   the same without a payment: floors only this phone knows (1.4.0's, an insured block's)
//   M.world.openReport() / openSeason() / sync() / unseen()
// events: 'world:sync' {city} after a fresh map, 'world:claim' {k, owner} after the server answered a claim,
// 'world:report' {fresh} after new report events arrived
(function () {
  'use strict';
  const M = window.M;
  if (!M) return;
  M.loaded.push('world');
  const T = M.T, esc = M.esc, sv = M.sv;
  const W = { maps: {}, q: [], inbox: [], since: 0, seenId: 0, paid: [], mig: {}, synced: false, war: 0, play: '', ...sv.world };
  sv.world = W;
  if (W.synced) M.opts.localDecay = false;   // the server owns the map now: 1.4.0's local «grey takes it back» stays off

  const MAP_MS = 60000, ROBOT_MS = 60000, Q_MAX = 40, Q_TTL = 2 * 864e5, INBOX_MAX = 60, SHOW_GAP = 5 * 60000;
  const PALETTE = ['#2f6f9f', '#b8452f', '#4c9a83', '#8e5aa8', '#d9a441', '#3f8fc9', '#c8613a', '#5d8f3a', '#a8476d', '#2a9d84'];
  let owners = {}, top = [], robots = {}, lastMap = 0, lastRobot = 0, lastRep = 0, shownAt = 0;
  let mapBusy = false, repBusy = false, flushing = false, afterSync = null, lostClaim = null, claimN = 0;

  // ---------------- small helpers ----------------
  function crc(s) {
    let c = -1;
    for (let i = 0; i < s.length; i++) {
      c ^= s.codePointAt(i);
      for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
    return (c ^ -1) >>> 0;
  }
  function int(v) { return Math.trunc(+v || 0); }
  function me() { return M.me(); }
  function myColor() { return PALETTE[crc(String(me().id || '')) % PALETTE.length]; }   // = the server's color_of (zlib.crc32)
  function blockName(k) { return (k.names && k.names[0]) || T('Manzana ', 'Block ') + (k.i + 1); }
  // a player who chose «No salir en el ranking» comes as "~anon" (city_world.ANON): the name everyone sees, set once on arrival
  const ANON = '~anon';
  function unanon(o, key) {
    if (o && o[key] === ANON) o[key] = T('Anónimo', 'Anonymous');
    return o;
  }
  // a guardian is called after a landmark: whole words, never a hotel or a bank
  function guardWord(cut, i) {
    const n = M.look && M.look.fullName ? M.look.fullName(cut) : String(cut || ''), k = n ? null : blockAt(i);
    return n || (k ? blockName(k) : T('esta ciudad', 'this city', 'esta cidade'));
  }
  // towns this phone never opened: the server says their names (cn)
  function learn(list) { for (const x of list || []) if (x && x.cn && M.towns && M.towns.learn) M.towns.learn(x.city, x.cn); }
  function unanonMap(j) {
    if (j.league) learn(j.league.cities);
    for (const k of Object.keys(j.owners || {})) unanon(j.owners[k], 'nick');
    for (const x of [...(j.top || []), ...(j.recent || []), ...(j.world || [])]) unanon(x, 'nick');
    for (const x of j.news || []) { unanon(x, 'nick'); unanon(x, 'by'); }
    return j;
  }
  const isBrand = (n) => !!(M.cities && M.cities.brand && M.cities.brand(n));
  function evName(e) {
    const k = e.city === sv.city ? blockAt(e.block) : null;
    return (isBrand(e.name) ? '' : e.name) || (k ? blockName(k) : T('Manzana ', 'Block ') + (e.block + 1));
  }
  function cityName(id) { return M.cities && M.cities.name ? M.cities.name(id) : id; }
  function blockAt(i) { const k = M.C && M.C.K[i]; return k && k.pc ? k : null; }
  function robotSnap() {
    try { return M.robot && M.robot.me ? M.robot.me() : null; } catch (e) { M.report('world:robot', e); return null; }
  }
  function ruleSlot() { const R = M.rules && M.rules.R; return R && R.slot != null ? R.slot : -1; }
  function online() { return !!(M.B && M.B.call); }

  // ---------------- the owners of this city (the last map of each city is kept) ----------------
  function useMap(city) {
    const m = W.maps[city] || {};
    owners = m.owners || {};
    top = m.top || [];
    robots = m.robots || {};
    Object.assign(M.world, { owners, top, me: m.me || null, season: m.season || null, tw: m.tw || [] });   // tw: the others' towers of Infinito (tower.js)
  }
  function keepMaps() {
    const ids = Object.keys(W.maps).sort((a, b) => (W.maps[b].at || 0) - (W.maps[a].at || 0));
    for (const id of ids.slice(3)) if (id !== sv.city) delete W.maps[id];
  }
  function applyMap(city, j) {
    unanonMap(j);
    W.maps[city] = { owners: j.owners || {}, robots: j.robots || {}, top: j.top || [], me: j.me || null, season: j.season || null,
      recent: j.recent || [], news: j.news || [], tw: Array.isArray(j.tw) ? j.tw : [], league: j.league || null, sponsors: j.sponsors || {}, at: Date.now() };
    if (j.war) W.war = j.war;
    if (j.guarded === false && city === sv.city) seedGuards(city);
    keepMaps();
    if (!W.synced) { W.synced = true; M.opts.localDecay = false; }
    if (city !== sv.city) return;
    useMap(city);
    reconcile();
    M.saveSoon();
    M.kick();
    M.emit('world:sync', { city });
    if (afterSync) { const f = afterSync; afterSync = null; f(); }
  }
  // a city nobody opened yet has no guardians: this phone tells the server which blocks are its landmarks (the K with lm,
  // else the playable blocks with the most building names), once; the server seeds them and ~15 % of the others
  function landmarks() {
    const named = M.play.filter((k) => k.names && k.names[0]);
    const lm = named.filter((k) => k.lm);
    const pool = lm.length ? lm : named.sort((a, b) => b.names.length - a.names.length || a.i - b.i).slice(0, 4);
    return pool.slice(0, 5).map((k) => [k.i, M.look && M.look.shortName ? M.look.shortName(k.names[0]) : k.names[0].slice(0, 24)]);
  }
  function seedGuards(city) {
    W.seeded = W.seeded || {};
    if (W.seeded[city] || !M.play.length) return;
    const lms = landmarks();
    if (!lms.length) return;
    W.seeded[city] = 1;
    enqueue('seed', '/v1/city/seed', { v: 3, city, cc: M.cc, lms, play: M.play.map((k) => k.i) });
  }
  function pending(i) { return W.q.some((x) => x.kind === 'claim' && x.b.city === sv.city && x.b.block === i); }
  // a block won on this phone the server never heard of (1.4.0 kept them on the phone only, or a claim that gave up):
  // asked for once a day; the server gives it only while it is still free
  // guard: a guardian moved into a block won in 1.4.0 (they are seeded after those wins): the winner keeps it
  function askOnce(k, day, guard) {
    const key = sv.city + ':' + k.i + (guard ? ':' + guard.o : '');
    if (W.mig[key] === day || W.q.length >= Q_MAX / 2) return;   // the rest at the next map
    W.mig[key] = day;
    const at = lastRobot, b = claimBody(k, { won: 1, me: 1, rv: 0, secs: 30 }, guard ? guard.o : '');
    b.mig = 1;
    if (Date.now() - at < ROBOT_MS) { delete b.robot; lastRobot = at; }   // 25 claims in a row carry the robot once
    enqueue('claim', '/v1/city/claim', b);
  }
  // a block of mine here (local) that the server gives to o (null = to nobody) -> true when somebody took it
  function settle(k, o, local, day) {
    if (o && o.mine) { delete local.m; if (local.st) local.st = 1; return false; }   // the server knows it now
    if (pending(k.i)) return false;
    // 1.9.0: built by levels (game/street.js) and not on the board yet: it is asked for by its own way, never as a duel won
    if (local.st && !o) return false;
    if (local.st === 2) { M.unclaim(k, o.nick); return false; }   // somebody had it before: the street goes on in the next free one
    if (!o || (local.m && isGuard(o))) { askOnce(k, day, o); return false; }
    delete local.m;
    M.unclaim(k, o.nick);
    return true;
  }
  // a guardian is called after a landmark, as in the news: its nick alone would read as a building that takes a block
  function tookText(o, k) {
    const b = blockName(k);
    if (!isGuard(o)) return T(o.nick + ' te ha quitado ' + b, o.nick + ' took ' + b, o.nick + ' tomou ' + b + ' de você');
    const g = guardWord(o.nick, k.i);
    return T('El Guardián de ' + g + ' te ha quitado ' + b, 'The ' + g + ' guardian took ' + b, 'O Guardião de ' + g + ' tomou ' + b + ' de você');
  }
  // the server's map is the truth: mine there = mine here; another player's there = not mine here (unless my claim waits)
  function reconcile() {
    const day = M.today();
    let took = null;
    for (const k of M.play) {
      const o = owners[k.i], local = M.own(k);
      if (local) { if (settle(k, o, local, day)) took = took || [o, k]; }
      else if (o && o.mine) M.mine()[k.i] = { on: 1, t: Date.now(), l: 1, s: 1 };
    }
    if (took) M.toast(tookText(took[0], took[1]), 3000);
    for (const key of Object.keys(W.mig)) if (W.mig[key] !== day) delete W.mig[key];
    M.hud();
  }
  function syncMap(force) {
    const city = sv.city;
    if (!city || mapBusy || !online()) return;
    if (!force && Date.now() - lastMap < MAP_MS - 2000) return;
    const n = claimN;
    mapBusy = true;
    lastMap = Date.now();
    M.call('GET', '/v1/city/map', { city, v: 3 }).then((j) => {
      mapBusy = false;
      if (claimN !== n) { syncMap(true); return; }   // this map may be older than a claim answered meanwhile
      if (j && j.owners) applyMap(city, j);
      if (city !== sv.city) syncMap(true);   // the city changed while this one was on its way
    }, () => { mapBusy = false; if (city !== sv.city) syncMap(true); });
  }

  // ---------------- the write queue (claims, floors, robot), one call at a time, in order ----------------
  function enqueue(kind, path, body, paid) {
    const x = { kind, path, b: body, t: Date.now() };
    if (paid) x.paid = paid;
    W.q.push(x);
    // too long: a floor or a robot goes first (the next map asks for them again), a won block last
    while (W.q.length > Q_MAX) W.q.splice(Math.max(0, W.q.findIndex((y) => y.kind !== 'claim' && !y.paid)), 1);
    M.saveSoon();
    flush();
  }
  // a block won now goes before the 1.4.0 blocks and the floors still on their way (the server takes 20-30 a minute); floors
  // keep their order among themselves, after the claim of their block
  function nextWrite() {
    const of = (f) => W.q.find((x) => x.kind === 'claim' && f(x.b));
    return W.q.find((x) => x.kind === 'seed') || of((b) => !b.mig) || of(() => true) || W.q[0];
  }
  // 1.4.0's blocks and floors go one every 3.5 s: faster, the server answers 429 (20 claims a minute) and online.js then
  // holds every signed call of the game for 30 s or more
  const OLD_MS = 3500;
  let oldAt = 0, oldT = 0;
  function tooSoon(x) {
    if (!x.b.mig && !x.b.quiet) return false;
    const now = Date.now(), wait = oldAt + OLD_MS - now;
    if (wait <= 0 || wait > OLD_MS) { oldAt = now; return false; }   // wait > OLD_MS: the clock went back
    if (!oldT) oldT = setTimeout(() => { oldT = 0; flush(); }, wait);
    return true;
  }
  function flush() {
    if (flushing || !online()) return;
    const now = Date.now();
    W.q = W.q.filter((x) => now - x.t < Q_TTL);
    const x = nextWrite();
    if (!x || tooSoon(x)) return;
    flushing = true;
    M.call('POST', x.path, x.b).then((j) => {
      flushing = false;
      W.q = W.q.filter((y) => y !== x);
      if (x.kind === 'claim') claimN++;
      answered(x, j, null);
      M.saveSoon();
      flush();
    }, (e) => {
      flushing = false;
      if (!e || !e.status || e.status === 401 || e.status === 429 || e.status >= 500) return;   // offline, re-registering, slowed down, server down: later
      W.q = W.q.filter((y) => y !== x);   // any other 4xx: this write can never pass (409: the block changed hands meanwhile)
      answered(x, null, e);
      M.saveSoon();
      flush();
    });
  }
  function refused(err, b, here) {
    if (err.status !== 409 || !here) return;
    if (b.won && !b.mig) M.toast(T('Otro jugador ganó antes esta manzana', 'Another player won this block first', 'Outro jogador ganhou este quarteirão antes'), 2400);
    syncMap(true);
  }
  function mineNow(block, j, mig) {
    owners[block] = j.owner;
    M.kick();
    if (!j.owner.mine || mig) return;
    askPush();
    if (!j.guard) return;
    const g = guardWord(j.guard, block);
    M.toast(T('Has vencido al Guardián de ' + g, 'You beat the ' + g + ' guardian'), 3000);
  }
  // the answer to a floor. Full for today: the rest goes tomorrow. Not my block any more: the coins come back
  // (meta.js 'world:nofloor'). Out of step: a fresh map says how many floors it has, and raise() goes on from there
  function builtAnswer(x, j, err) {
    const b = x.b, o = b.city === sv.city ? owners[b.block] : null, same = (y) => y.kind === 'build' && y.b.city === b.city && y.b.block === b.block;
    if (!err) {
      if (!j || !j.cap) return;
      W.full = M.today();
      W.q = W.q.filter((y) => y.kind !== 'build');
      if (o && o.mine) o.floors = int(j.floors);
      return;
    }
    const all = [x, ...W.q.filter(same)], paid = all.filter((y) => y.paid);
    W.q = W.q.filter((y) => !same(y));
    const key = b.city + ':' + b.block;
    nope[key] = (nope[key] || 0) + 1;
    if (err.status === 403 && paid.length) M.emit('world:nofloor', { city: b.city, block: b.block, n: paid.length, coins: paid.reduce((t, y) => t + y.paid, 0) });
    if (o) syncMap(true);
  }
  // won, but over a limit: 60 blocks a day, or 20 a day from other players (then the owner comes with the answer
  // and keeps it). The phone had painted it as mine when the duel ended
  function overCap(k, owner) {
    if (owner) owners[k.i] = owner; else delete owners[k.i];
    M.unclaim(k, null, true);   // nobody took it from him
    M.kick();
    if (owner && owner.kind !== 'guardian') M.toast(T('Hoy ya no puedes quitar más manzanas a otros jugadores', 'You cannot take more blocks from other players today', 'Hoje você não pode mais tomar quarteirões de outros jogadores'), 3200);
    else M.toast(T('Por hoy no puedes ganar más manzanas', 'No more blocks for you today'), 2600);
  }
  function answered(x, j, err) {
    if (x.kind === 'seed' && j && j.owners) applyMap(x.b.city, j);
    if (x.kind === 'build') builtAnswer(x, j, err);
    if (x.kind !== 'claim') return;
    const b = x.b, here = b.city === sv.city, k = here ? blockAt(b.block) : null;
    if (err) { refused(err, b, here); return; }
    if (j && j.cap && b.mig) return;   // a 1.4.0 block: asked for again tomorrow
    if (j && j.cap && k && b.won) { overCap(k, j.owner); return; }
    if (j && j.owner && here) mineNow(b.block, j, b.mig);
    if (k) M.emit('world:claim', { k, owner: (j && j.owner) || null });
  }
  // the notification ask, once, right after the server gave me my first block (the push city_lost says who took one)
  let askWait = false;
  function askPush() {
    if (M.first && (M.first.wins() < 6 || (sv.first && sv.first.ask))) return;   // R3 first: the first day it is asked on leaving, with tomorrow's chest as the reason
    if (W.askedPush || !M.B || !M.B.notifyOptIn || (M.ftue && M.ftue.step !== 'done')) return;
    if (M.B.notifyState && M.B.notifyState() !== 'ask') return;   // on already, or the button could do nothing (web, switched off)
    // on the map only: the answer comes seconds after the win, when «Siguiente manzana» already runs the next duel's clock
    askWait = (M.scene === 'sheet' ? M.under : M.scene) !== 'map';
    if (askWait) return;
    W.askedPush = Date.now();
    M.saveSoon();
    M.sheet('<h2><img src="art/city/bell.webp" alt="">' + T('La manzana es tuya', 'The block is yours', 'O quarteirão é seu') + '</h2><p>' + T('¿Te avisamos si alguien te la quita?', 'Shall we tell you when someone takes it?') + '</p>',
      [[T('Avisarme', 'Tell me'), 'g', () => { Promise.resolve(M.B.notifyOptIn()).catch(() => false); }], [T('Ahora no', 'Not now'), 'w']], { queue: true });
  }
  M.on('scene', (e) => { if (askWait && e && e.to === 'map') setTimeout(askPush, 1500); });
  function claimBody(k, e, opp) {
    const body = { city: sv.city, block: k.i, won: e.won ? 1 : 0, me: int(e.me), rv: int(e.rv), secs: Math.round(e.secs || 0), slot: ruleSlot(),
      cc: M.cc, opp_owner: opp || '', name: blockName(k), color: myColor(), cells: k.cells, cpid: sv.pid };
    if (W.play !== sv.city) { body.play = M.play.map((q) => q.i); W.play = sv.city; }   // the city's playable blocks, once
    const rb = robotSnap();
    if (rb) { body.robot = rb; lastRobot = Date.now(); }
    return body;
  }
  function sendRobot() {
    const rb = robotSnap();
    if (!rb || Date.now() - lastRobot < ROBOT_MS) return;
    lastRobot = Date.now();
    enqueue('robot', '/v1/city/robot', { ...rb, color: myColor(), city: sv.city, cpid: sv.pid });
  }

  // ---------------- duels: another player's block is defended by that player's robot ----------------
  const baseOpp = M.opp;
  // the defending robot's head start by floors: S3's table (meta.js cfg.def, HQ-tunable), the same DEF_S as the night war
  const DEF_S = [0, 0.5, 1, 1.5, 2, 3];
  function defOf(f) {
    const n = Math.max(0, Math.min(5, int(f)));
    try { if (M.meta && M.meta.defenceOf) return Number(M.meta.defenceOf(n)) || 0; } catch (e) { M.report('meta.defenceOf', e); }
    return DEF_S[n];
  }
  // a city guardian (city_live.py): the landmark's boss, nobody's robot. Its nick is the landmark's name
  function isGuard(o) { return !!o && o.kind === 'guardian'; }
  // the server keeps a landmark's name cut at 24 letters («Mercado de»): the block's own name when this phone has it
  function guardName(o, k) {
    const n = (k && k.names && k.names[0]) || guardWord(o.nick, k ? k.i : -1);
    return T('Guardián de ' + n, n + ' guardian');
  }
  function guardOpp(k, o, rb) {
    const w = Array.isArray(rb.w) && rb.w.length >= 6 ? rb.w : baseOpp(k).w;
    return { kind: 'guardian', guard: true, boss: true, nick: guardName(o, k), color: o.color, w, pace: rb.pace || 560, lvl: rb.lvl || 8, chips: [],
      floors: int(o.floors), def: defOf(o.floors), o: o.o, pk: o.pk, revenge: false };
  }
  M.opp = function (k) {
    const o = owners[k.i];
    if (!o || o.mine) return baseOpp(k);
    const rb = robots[o.pk] || o.robot || {};
    if (isGuard(o)) return guardOpp(k, o, rb);
    const w = Array.isArray(rb.w) && rb.w.length ? rb.w : baseOpp(k).w;
    return { kind: 'robot', nick: o.nick, color: o.color, w, wg: rb.wg || {}, pace: rb.pace || 700, lvl: rb.lvl || 1, chips: rb.chips || [],
      floors: int(o.floors), def: defOf(o.floors), o: o.o, pk: o.pk, boss: false, revenge: tookFromMe(k, o) };
  };
  // this owner took this very block from me in the last 7 days: the duel is a revenge (S3 may pay more, S4 may say so)
  function tookFromMe(k, o) {
    const since = Date.now() - 7 * 864e5;
    return W.inbox.some((e) => e.kind === 'lost' && e.city === sv.city && e.block === k.i && e.nick === o.nick && e.at > since);
  }
  M.on('block:tap', (e) => {
    const o = owners[e.k.i];
    if (e.handled || !o || o.mine || M.own(e.k)) return;
    e.handled = true;
    attackSheet(e.k, o);
  });
  // somebody else's block: meta.js draws it (its street, what a win pays, its robot)
  function theirSheet(k, o, sub, extra, buttons) {
    const rb = robots[o.pk] || o.robot || {}, plain = M.look && M.look.faceOf ? M.look.faceOf(rb) : 'calm', face = 'robots/' + (isGuard(o) ? 'boss' : plain);
    const x = M.meta && M.meta.theirs ? M.meta.theirs(k, { floors: int(o.floors), color: o.color, lvl: rb.lvl || (isGuard(o) ? 8 : 1), face }, sub) : null;
    const d = M.sheet((x ? x.html : '<h2>' + esc(blockName(k)) + '</h2><p>' + sub + '</p>') + extra, buttons);
    if (x && d) x.paint(d);
  }
  function guardSheet(k, o) {
    theirSheet(k, o, T('Si le ganas, cobras un 50 % más de monedas.', 'Beat it and you get 50 % more coins.', 'Se você vencer, recebe 50 % a mais de moedas.'), '',
      [[fight(k, T('Atacar', 'Attack')), 'g', () => M.duelAt(k)], M.gift ? M.gift.button(k) : null, [T('Mapa', 'Map'), 'w']]);
  }
  // 1.9.0: a block built by levels: that player's street (game/street-visit.js, over this page). Not on the web page, which has no such bridge
  function seeButton(k, o) {
    if (!o.st || !M.B || !M.B.visit || !M.B.cfg || M.B.cfg('city.visit.on', true) === false) return null;
    return [T('Ver su calle', 'See their street', 'Ver esta rua'), '', () => M.B.visit({ city: sv.city, block: k.i }).then((r) => {
      if (r === 'none') M.toast(T('Esta calle no se puede ver ahora', 'This street cannot be seen now', 'Esta rua não pode ser vista agora'), 2200);
      if (r === 'offline') M.toast(T('No hay conexión', 'No connection', 'Sem conexão'), 2200);
    }).catch((e) => M.report('world:visit', e))];
  }
  const fight = (k, was) => (M.meta && M.meta.fightWord ? M.meta.fightWord(k, was) : was);   // «Batalla +50»
  function attackSheet(k, o) {
    if (isGuard(o)) { guardSheet(k, o); return; }
    const go = tookFromMe(k, o) ? T('Venganza', 'Revenge') : fight(k, T('Atacar', 'Attack'));
    theirSheet(k, o, T('De ', 'Held by ', 'De ') + esc(o.nick), sponsorLine(k), [[go, 'g', () => M.duelAt(k)], seeButton(k, o), M.gift ? M.gift.button(k) : null, [T('Mapa', 'Map'), 'w']]);
  }
  // a lost duel against an owner's robot tells the owner «your robot held it», but only once the duel is over: a rewarded
  // continue may still turn it into a win ('duel:end' fires twice then)
  M.on('duel:end', (e) => {
    const k = e.k;
    if (!k || !sv.city) return;
    const o = owners[k.i], opp = e.opp || {};
    const against = opp.kind === 'robot' || opp.kind === 'guardian' ? opp.o || (o && o.o) || '' : '';
    lostClaim = null;
    if (e.won) {
      enqueue('claim', '/v1/city/claim', claimBody(k, e, against));
      const fl = o && !o.mine ? Math.max(0, int(o.floors) - 1) : 0;
      owners[k.i] = { ...o, nick: me().nick, color: myColor(), mine: true, floors: fl };
    } else if (o && !o.mine) lostClaim = claimBody(k, e, against);
    else sendRobot();
  });
  function sendLost() {
    if (lostClaim) enqueue('claim', '/v1/city/claim', lostClaim);
    lostClaim = null;
  }
  M.on('duel:done', sendLost);
  M.on('duel:start', sendLost);   // «Otra vez» goes to the next duel with no 'duel:done'

  // ---------------- the map: other players' colours (style hooks run every frame: no allocation here) ----------------
  M.styleHooks.push((k, st) => {
    const o = owners[k.i];
    if (!o) return;
    if (o.mine) { st.mine = true; st.owner = 'me'; return; }
    if (st.mine) return;   // my claim still waits for the server: mine on this phone
    st.owner = o.nick;
    st.col = o.color;
    st.h = 0.8 + 0.16 * int(o.floors);
    st.flag = o;   // S5: nick, color, floors, pk (M.world.crown(pk)); a guardian: kind 'guardian', nick = its landmark
    if (o.kind === 'guardian') st.guard = true;
  });
  function crown(pk) {
    for (let i = 0; i < 3 && i < top.length; i++) if (top[i].pk === pk && top[i].score > 0) return i + 1;
    return 0;
  }

  // ---------------- floors (S3 calls M.world.build after a paid floor) ----------------
  const nope = {};   // 'city:block' -> floors refused since the city opened: after 3 it waits for the next opening
  // the floors of my block i the server has or is about to get
  function sentFloors(city, i) {
    const o = owners[i];
    return W.q.reduce((n, x) => (x.kind === 'build' && x.b.city === city && x.b.block === i ? Math.max(n, x.b.floors) : n), o && o.mine ? int(o.floors) : 0);
  }
  function raise(k, floors, paid) {
    if (!k || !sv.city || W.full === M.today()) return;   // 40 floors today already: the next day's map asks for the rest
    const city = sv.city, o = owners[k.i], want = int(floors);
    if (nope[city + ':' + k.i] > 2 || (!paid && W.q.length >= Q_MAX / 2)) return;
    const have = sentFloors(city, k.i);
    for (let f = have + 1; f <= want; f++) {
      const last = !!paid && f === want, b = { city, block: k.i, floors: f };
      if (!last) b.quiet = 1;   // no line in the city's news: it was built long ago
      enqueue('build', '/v1/city/build', b, last ? paid : 0);
    }
    if (o && o.mine) o.floors = Math.max(have, want);
  }
  function build(k, floors, paid) { raise(k, floors, int(paid)); }

  // ---------------- the war report ----------------
  function mergeEvents(list) {
    learn(list);
    const have = new Set(W.inbox.map((x) => x.id));
    let fresh = 0;
    for (const e of list) {
      if (have.has(e.id)) continue;
      W.inbox.push(unanon(e, 'nick')); fresh++;
      if (e.at > W.since) W.since = e.at;
    }
    W.inbox.sort((a, b) => b.at - a.at || b.id - a.id);
    if (W.inbox.length > INBOX_MAX) W.inbox.length = INBOX_MAX;
    return fresh;
  }
  // season_reward coins are granted here, once per event id (the server only writes the event)
  function payRewards() {
    for (const e of W.inbox) {
      if (e.kind !== 'season_reward' || !e.coins || W.paid.includes(e.id)) continue;
      W.paid.push(e.id);
      M.grant(e.coins, 'season');
      M.toast(T('Puesto ' + e.rank + ' de la temporada: +' + e.coins + ' monedas', 'Season place ' + e.rank + ': +' + e.coins + ' coins', 'Posição ' + e.rank + ' da temporada: +' + e.coins + ' moedas'), 3000);
    }
    if (W.paid.length > 50) W.paid.splice(0, W.paid.length - 50);
  }
  function unseen() { return W.inbox.filter((e) => e.id > W.seenId).length; }
  function syncReport() {
    if (repBusy || !online()) return;
    repBusy = true;
    lastRep = Date.now();
    M.call('GET', '/v1/city/report', { since: Math.max(0, W.since - 1000) }).then((j) => {
      repBusy = false;
      if (!j || !Array.isArray(j.events)) return;
      if (j.war) W.war = j.war;
      const fresh = mergeEvents(j.events);
      payRewards();
      M.badge({ report: unseen() });
      M.saveSoon();
      M.emit('world:report', { fresh });
      if (fresh) autoShow();
    }, () => { repBusy = false; });
  }
  function autoShow() {
    if (!unseen() || M.scene !== 'map' || M.sheetOpen() || (M.ftue && M.ftue.step !== 'done') || (M.first && M.first.calm())) return;   // 1.8.C: its disc says it
    if (Date.now() - shownAt < SHOW_GAP) return;
    openReport();
  }
  // the pictures of the news: the game's own stickers
  const ART_EV = { lost: 'robots/fierce', defended: 'city/shield', season_reward: 'city/crown', robot_lost: 'robots/calm', robot_won: 'hero/trophy' };
  const icon = (kind) => '<img src="art/' + (ART_EV[kind] || 'robots/calm') + '.webp" alt="" draggable="false">';
  function lostText(who, what, robot) {
    return robot ? T('El robot de ' + who + ' te quitó ' + what, who + "'s robot took " + what) : T(who + ' te quitó ' + what, who + ' took ' + what);
  }
  function robotText(e, who, what) {
    if (e.kind === 'robot_won') return e.nick ? T('Tu robot le quitó ' + what + ' a ' + who, 'Your robot took ' + what + ' from ' + who) : T('Tu robot ganó ', 'Your robot won ') + what;
    return e.nick ? T('Tu robot perdió contra ' + who + ' en ' + what, 'Your robot lost to ' + who + ' at ' + what) : T('Tu robot perdió contra un robot gris en ' + what, 'Your robot lost to a grey robot at ' + what, 'Seu robô perdeu para um robô cinza em ' + what);
  }
  function evText(e) {
    const who = esc(e.nick), what = esc(evName(e));
    if (e.kind === 'lost') return lostText(who, what, e.robot);
    if (e.kind === 'defended') return T('Tu robot defendió ' + what + ' de ', 'Your robot held ' + what + ' against ') + who;
    if (e.kind === 'season_reward') return T('Temporada en ', 'Season in ') + esc(cityName(e.city)) + ': ' + T('puesto ', 'place ') + e.rank + ', +' + e.coins + T(' monedas', ' coins', ' moedas');
    return robotText(e, who, what);
  }
  const TONE = { lost: 'wo-bad', robot_lost: 'wo-bad', defended: 'wo-good', robot_won: 'wo-good', season_reward: 'wo-gold' };
  function evRow(e) {
    const score = e.kind === 'season_reward' ? '' : '<small class="wo-sc">' + e.me + '–' + e.rv + '</small>';
    const where = e.city === sv.city ? '' : ' <small>' + esc(cityName(e.city)) + '</small>';
    const watch = e.rp ? '<button type="button" class="wo-watch" data-rp="' + int(e.rp) + '" data-id="' + int(e.id) + '">' + T('Ver', 'Watch') + '</button>' : '';
    return '<li class="wo-ev ' + (TONE[e.kind] || '') + '">' + icon(e.kind) + '<span>' + evText(e) + where + score + '</span>' + watch + '</li>';
  }
  const box = (cls, v, one, many) => '<span class="' + cls + '">' + v + '<small>' + (v === 1 ? one : many) + '</small></span>';
  function tally(list) {
    const n = { robot_won: 0, defended: 0, lost: 0 };
    for (const e of list) if (n[e.kind] != null) n[e.kind]++;
    return '<div class="wo-tally">' + box('wo-good', n.robot_won, T('ganada', 'won', 'ganho'), T('ganadas', 'won', 'ganhos')) +
      box('wo-good', n.defended, T('defendida', 'defended', 'defendido'), T('defendidas', 'defended', 'defendidos')) +
      box('wo-bad', n.lost, T('perdida', 'lost', 'perdido'), T('perdidas', 'lost', 'perdidos')) + '</div>';
  }
  // «Venganza»: the last block each player took from me, while it is still theirs (another city: fly there first)
  function revengeList(list) {
    const seen = new Set(), out = [];
    for (const e of list) {
      const key = e.city + ':' + e.block, o = e.city === sv.city ? owners[e.block] : null;
      // a map older than the loss still says «mine»
      if (e.kind !== 'lost' || seen.has(key) || (o && o.mine && (W.maps[sv.city] || {}).at > e.at)) continue;
      seen.add(key);
      out.push(e);
      if (out.length >= 3) break;
    }
    return out;
  }
  function duelOn() { return !!(M.duel && M.duel.active && M.duel.active()); }
  // another city: the duel once its map is fresh; offline after 3 s with the last map (as dareSync); never over a running
  // duel, and a sync that comes later starts nothing
  function revengeAway(e) {
    const f = () => { if (sv.city === e.city && !duelOn()) revenge(e); };
    afterSync = f;
    M.cities.load(e.city);
    setTimeout(() => { if (afterSync === f) { afterSync = null; f(); } }, 3000);
  }
  function revenge(e) {
    if (e.city !== sv.city) { revengeAway(e); return; }
    const k = blockAt(e.block), o = owners[e.block];
    if (!k) return;
    if (o && o.mine) { M.toast(T('Esa manzana ya es tuya otra vez', 'That block is yours again', 'Esse quarteirão já é seu de novo'), 2200); return; }
    M.fly(M.boardCam(k), () => M.duelAt(k), 500);
  }
  // the player who took most from me in the last 7 days (2 or more): a name to come back for
  function nemesis() {
    const n = {}, since = Date.now() - 7 * 864e5;
    let best = null;
    for (const e of W.inbox) {
      if (e.kind !== 'lost' || e.at < since || !e.nick) continue;
      n[e.nick] = (n[e.nick] || 0) + 1;
      if (!best || n[e.nick] > n[best.nick]) best = e;
    }
    if (!best || n[best.nick] < 2) return '';
    return '<p class="wo-nem"><i class="wo-dot" style="background:' + esc(best.color) + '"></i>' + T(esc(best.nick) + ' te ha quitado ' + n[best.nick] + ' manzanas esta semana', esc(best.nick) + ' took ' + n[best.nick] + ' of your blocks this week', esc(best.nick) + ' tomou ' + n[best.nick] + ' quarteirões seus esta semana') + '</p>';
  }
  function warAt() {
    if (!W.war) return '';
    const at = new Date(W.war).toLocaleTimeString(M.EN ? 'en' : 'es', { hour: '2-digit', minute: '2-digit' });
    return '<p class="wo-sub">' + T('Los robots vuelven a pelear a las ' + at, 'The robots fight again at ' + at, 'Os robôs lutam de novo às ' + at) + '</p>';
  }
  function openReport() {
    shownAt = Date.now();
    const list = W.inbox.slice(0, 20);
    const fresh = list.filter((e) => e.id > W.seenId);
    const none = '<p class="sk-why">' + T('Esta noche no ha pasado nada. Gana manzanas: tu robot las defenderá.', 'Nothing happened tonight. Win blocks: your robot will defend them.') + '</p>';
    const rows = list.length ? '<ul class="wo-list">' + list.map(evRow).join('') + '</ul>' : none;
    const html = '<h2><img src="art/city/bell.webp" alt="">' + T('Noticias', 'News', 'Notícias') + '</h2>' + (fresh.length ? tally(fresh) : '') + nemesis() + (M.team && M.team.reportLine ? M.team.reportLine() : '') + rows + warAt();
    const buttons = revengeList(fresh.length ? fresh : list).map((e) => [
      '<span>' + T('Venganza', 'Revenge') + '</span><span>' + esc(e.nick) + ', ' + esc(M.look && M.look.shortName ? M.look.shortName(evName(e)) : evName(e)) + '</span>', 'g', () => revenge(e)]);
    buttons.push([buttons.length ? T('Vale', 'OK') : T('Volver al mapa', 'Back to the map', 'Voltar ao mapa'), 'w']);
    for (const e of list) if (e.id > W.seenId) W.seenId = e.id;
    M.badge({ report: 0 });
    bell();
    M.saveSoon();
    const d = M.sheet(html, buttons, { cls: 'wo-sheet', queue: true });
    if (d) d.querySelectorAll('.wo-watch').forEach((b) => b.addEventListener('click', (ev) => { ev.stopPropagation(); watch(b.dataset); }));
  }
  // a night fight robot against robot, replayed by S7's M.robot.replay (city_sim's log; a = the attacker, b = the defender)
  function watch(ds) {
    const e = W.inbox.find((x) => x.id === int(ds.id));
    if (!e || !M.robot || !M.robot.replay) return;
    if (!online()) { M.robot.noFight(null); return; }
    M.call('GET', '/v1/city/replay', { id: int(ds.rp) }).then((r) => {
      if (!r || !Array.isArray(r.log)) { M.robot.noFight({ status: 404 }); return; }
      const mine = { nick: T('Tu robot', 'Your robot'), color: myColor() }, them = { nick: e.nick || T('Robot gris', 'Grey robot', 'Robô cinza'), color: e.color };
      const iAttacked = e.kind === 'robot_won' || e.kind === 'robot_lost';
      M.robot.replay({ cells: r.cells, log: r.log, gold: r.gold, title: evName(e), a: iAttacked ? mine : them, b: iAttacked ? them : mine,
        score: iAttacked ? [e.me, e.rv] : [e.rv, e.me] });
    }, (err) => M.robot.noFight(err));
  }

  // ---------------- the season (weekly per city, Monday 00:00 UTC) ----------------
  function left(ms) {
    const h = Math.max(0, Math.round((ms - Date.now()) / 36e5));
    return h >= 24 ? Math.floor(h / 24) + ' d ' + (h % 24) + ' h' : h + ' h';
  }
  // the points (blocks + floors), one number: the line under the list says what they are
  function points(r) { return r.score == null ? int(r.blocks) + int(r.floors) : int(r.score); }
  function rankRow(r) {
    const cls = (r.rank <= 3 ? ' wo-top' + r.rank : '') + (r.mine || (r.pk && r.pk === me().id) ? ' wo-me' : '');
    return '<li class="wo-rank' + cls + '"><i>' + r.rank + '</i><i class="wo-dot" style="background:' + esc(r.color) + '"></i><span>' + esc(r.nick) +
      '</span><b>' + points(r) + '</b></li>';
  }
  function worldHtml(list) {
    if (!list || !list.length) return '';
    return '<ol class="wo-list">' + list.slice(0, 5).map(rankRow).join('') + '</ol>';
  }
  // ---------------- the league of countries (city_live.py): every block a player holds counts for his country ----------------
  let regions = null;
  function country(cc) {
    try {
      if (!regions && typeof Intl !== 'undefined' && Intl.DisplayNames) regions = new Intl.DisplayNames([T('es', 'en')], { type: 'region' });
      return (regions && regions.of(cc)) || cc;
    } catch (e) {   // an old WebView without region names: the code itself
      M.report('world:region', e);
      return cc;
    }
  }
  function ordinal(n) {
    if (T('es', 'en') === 'es') return n + 'º';
    const s = n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th';
    return n + s;
  }
  function barRow(name, score, max, mine, cc) {
    const pc = Math.max(4, Math.round((100 * score) / Math.max(1, max)));
    return '<li class="wo-bar' + (mine ? ' wo-mine' : '') + '"><span>' + (cc && M.cities.flag ? M.cities.flag(cc) : '') + esc(name) + '</span><b>' + score + '</b><i style="width:' + pc + '%"></i></li>';
  }
  function leagueHtml(lg) {
    if (!lg || !lg.countries || !lg.countries.length) return '';
    const max = lg.countries[0].score;
    const rows = lg.countries.map((x) => barRow(ordinal(x.rank) + ' ' + country(x.cc), x.score, max, x.cc === lg.mine, x.cc)).join('');
    const cs = lg.cities || [], cmax = cs.length ? cs[0].score : 1;
    const cities = cs.length > 1 ? '<h3 class="wo-h3">' + esc(country(lg.mine)) + '</h3><ol class="wo-bars">' +
      cs.map((x) => barRow(cityName(x.city), x.score, cmax, x.city === sv.city)).join('') + '</ol>' : '';
    return '<ol class="wo-bars">' + rows + '</ol><p class="wo-sub">' + T('Tus manzanas dan puntos a tu país cada noche.', 'Your blocks give your country points every night.', 'Seus quarteirões dão pontos ao seu país toda noite.') + '</p>' + cities;
  }
  // an empty list: nobody holds a block, or this phone does not know yet ('wait': asking now, 'off': it could not ask)
  function noRows(state) {
    if (state === 'wait') return T('Cargando la clasificación…', 'Loading the ranking…', 'Carregando a classificação…');
    if (state === 'off') return T('No se ha podido cargar la clasificación. Comprueba que tienes conexión a internet.', 'The ranking could not be loaded. Check your internet connection.', 'Não foi possível carregar a classificação. Verifique sua conexão com a internet.');
    return T('Nadie tiene manzanas aquí todavía.', 'Nobody holds a block here yet.');
  }
  function seasonHtml(s) {
    const rows = (s.top || []).map(rankRow).join('');
    const unit = s.me && s.me.blocks === 1 ? T(' manzana', ' block', ' quarteirão') : T(' manzanas', ' blocks', ' quarteirões');
    const mine = s.me && s.me.rank ? '<p class="wo-sub">' + T('Tú: puesto ', 'You: place ') + s.me.rank + T(' con ', ' with ', ' com ') + s.me.blocks + unit + '</p>' : '';
    const prizes = (s.prizes || []).map((p, i) => '<span class="wo-top' + (i + 1) + '"><i>' + (i + 1) + '</i><b>+' + p + ' <i class="me-c"></i></b></span>').join('');
    const empty = '<p>' + noRows(s.state) + '</p>';
    // one strip of tabs: this city, all the cities, the countries (only the lists the server sent)
    const parts = [['c', T('Esta ciudad', 'This city', 'Esta cidade'), '<div class="wo-prizes">' + prizes + '</div><p class="wo-sub">' + T('Los 3 con más manzanas y plantas ganan monedas el lunes.', 'The 3 with the most blocks and floors win coins on Monday.', 'Os 3 com mais quarteirões e andares ganham moedas na segunda.') + '</p>' + (rows ? '<ol class="wo-list">' + rows + '</ol>' : empty) + mine],
      ['w', T('Todas', 'All cities', 'Todas'), worldHtml(s.world)], ['l', T('Países', 'Countries', 'Países'), leagueHtml(s.league)]].filter((x) => x[2]);
    if (!parts.some((x) => x[0] === tabNow)) tabNow = 'c';
    return '<h2><img src="art/city/crown.webp" alt="">' + T('Temporada', 'Season') + '<small>' + esc(cityName(sv.city)) + (s.ends ? ', ' + T('Acaba en ', 'Ends in ').toLowerCase() + left(s.ends) : '') + '</small></h2>' +
      (parts.length > 1 ? '<div class="tm-tabs">' + parts.map((x) => '<button type="button" data-part="' + x[0] + '"' + (x[0] === tabNow ? ' class="me-on"' : '') + '>' + x[1] + '</button>').join('') + '</div>' : '') +
      parts.map((x) => '<div data-list="' + x[0] + '"' + (x[0] === tabNow ? '' : ' hidden') + '>' + x[2] + '</div>').join('');
  }
  let tabNow = 'c';
  function seasonTabs(d) {
    for (const b of d.querySelectorAll('[data-part]')) {
      b.addEventListener('click', (ev) => {
        ev.stopPropagation();
        M.sfx('tap');
        tabNow = b.dataset.part;
        for (const x of d.querySelectorAll('[data-part]')) x.classList.toggle('me-on', x === b);
        for (const x of d.querySelectorAll('[data-list]')) x.hidden = x.dataset.list !== tabNow;
      });
    }
  }
  function openSeason() {
    tabNow = 'c';
    const kept = W.maps[sv.city], m = kept || {};
    const local = { top: m.top || [], me: m.me, ...m.season };
    if (!kept) local.state = online() ? 'wait' : 'off';
    const d = M.sheet(seasonHtml(local), [[T('Vale', 'OK'), 'w'], M.share && M.share.posterButton ? M.share.posterButton() : null, sponsorLink()], { cls: 'wo-sheet wo-season' });   // its own class: the report's extras (team line, lost offer) stay out
    if (d) seasonTabs(d);
    if (!online() || !d) return;
    const city = sv.city;
    const fill = (s) => {
      if (city !== sv.city || !M.sheetOpen() || !d.querySelector('.wo-prizes')) return;
      const btns = [...d.children].filter((b) => b.tagName === 'BUTTON');
      // eslint-disable-next-line no-unsanitized/property -- built here; nicknames go through M.esc
      d.innerHTML = seasonHtml(s);
      btns.forEach((b) => d.appendChild(b));
      if (M.panel) M.panel.head(d);
      seasonTabs(d);
    };
    const off = () => { if (!kept) fill({ ...local, state: 'off' }); };   // with a kept map its last numbers stay
    M.call('GET', '/v1/city/season', { city }).then((j) => { if (j) fill({ ...local, state: '', ...unanonMap(j) }); else off(); }, off);
  }

  // ---------------- two map buttons: the report bell and the season crown (S5 may restyle them: the S2 CSS fence) ----------------
  const SVG = {
    bell: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 22a2.5 2.5 0 0 0 2.5-2.5h-5A2.5 2.5 0 0 0 12 22zm7-6v-5a7 7 0 0 0-5.5-6.8V3a1.5 1.5 0 0 0-3 0v1.2A7 7 0 0 0 5 11v5l-2 2v1h18v-1z"/></svg>',
    crown: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7l4.5 4L12 4l4.5 7L21 7l-2 12H5z"/></svg>',
  };
  function mkBtn(cls, icon, label, fn) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'mu-p mu-onmap wo-btn ' + cls;
    b.setAttribute('aria-label', label);
    // eslint-disable-next-line no-unsanitized/property -- a constant icon
    b.innerHTML = SVG[icon] + '<b class="wo-n"></b>';
    b.addEventListener('click', (ev) => { ev.stopPropagation(); M.sfx('tap'); fn(); });
    const ui = M.$('ui');
    if (ui) ui.appendChild(b);
    return b;
  }
  let bellBtn = null;
  function bell() {
    if (!bellBtn) return;
    const n = unseen();
    bellBtn.querySelector('.wo-n').textContent = n ? String(Math.min(99, n)) : '';
    bellBtn.classList.toggle('wo-has', n > 0);
  }
  M.on('boot', () => {
    bellBtn = mkBtn('wo-bell', 'bell', T('Noticias de tus manzanas', 'News of your blocks', 'Notícias dos seus quarteirões'), openReport);
    mkBtn('wo-crown', 'crown', T('Temporada', 'Season'), openSeason);
    bell();
  });

  // ---------------- when to talk to the server ----------------
  M.on('city:loaded', (e) => {
    useMap(e.id);
    feedUse();
    if (W.maps[e.id]) reconcile();
    syncMap(true);
    flush();
  });
  M.on('resume', () => { syncReport(); syncMap(true); flush(); });
  M.on('tick:minute', () => {
    syncMap(false);
    flush();
    if (Date.now() - lastRep > 10 * 60000) syncReport();
  });
  M.on('world:report', bell);

  // ---------------- the city's news (real events only: city_live.py), one line at a time on the map (tap = fly there) ----------------
  let feedEl = null, feedI = 0, feedList = [];
  function ago(ms) {
    const m = Math.max(1, Math.round((Date.now() - ms) / 60000));
    if (m < 60) return T('hace ' + m + ' min', m + ' min ago');
    return T('hace ' + Math.round(m / 60) + ' h', Math.round(m / 60) + ' h ago');
  }
  // what the robots' night changed; the fights themselves are not news
  function warText(n, m) {
    if (!m) return T('Anoche los robots no ganaron ninguna manzana', 'The robots won no blocks last night', 'Ontem à noite os robôs não ganharam nenhum quarteirão');
    return m === 1 ? T('Anoche 1 manzana cambió de dueño', '1 block changed hands last night', 'Ontem à noite 1 quarteirão mudou de dono')
      : T('Anoche ' + m + ' manzanas cambiaron de dueño', m + ' blocks changed hands last night', 'Ontem à noite ' + m + ' quarteirões mudaram de dono');
  }
  function newsText(e) {
    const k = blockAt(e.block), what = (isBrand(e.name) ? '' : e.name) || (k ? blockName(k) : T('una manzana', 'a block'));
    switch (e.kind) {
      case 'take': return T(e.nick + ' le quitó ' + what + ' a ' + e.by, e.nick + ' took ' + what + ' from ' + e.by);
      case 'guard': { const g = guardWord(e.by, e.block); return T(e.nick + ' venció al Guardián de ' + g, e.nick + ' beat the ' + g + ' guardian'); }
      case 'floor': return T(e.nick + ' subió ' + what + ' a ' + e.n + ' plantas', e.nick + ' raised ' + what + ' to ' + e.n + ' floors');
      case 'retake': { const g = guardWord(e.nick, -1); return T('El Guardián de ' + g + ' ocupó ' + what, 'The ' + g + ' guardian took ' + what); }
      case 'war': return warText(int(e.n), int(e.m));
      default: return e.nick + T(' ganó ', ' won ') + what;
    }
  }
  // two lines hold ~56 letters: a longer story keeps its last name and goes without its age
  const withAge = (t, at) => (t.length > 46 ? t : t + ', ' + ago(at));
  function feedShow() {
    if (!feedEl) return;
    const e = feedList.length ? feedList[feedI % feedList.length] : null;
    feedEl.classList.toggle('wo-off', !e);
    if (!e) return;
    feedEl.classList.toggle('wo-gold', e.kind === 'league');
    feedEl.firstChild.style.background = e.color || 'var(--wo-feed-dot)';
    feedEl.lastChild.textContent = e.text || withAge(newsText(e), e.at);
    feedEl.dataset.block = String(e.block == null ? -1 : e.block);
    feedEl.dataset.kind = e.kind;
    M.emit('world:line', {});   // look.js measures the band the flags keep clear of
  }
  function feedNext() {
    if (document.hidden || M.scene !== 'map' || feedList.length < 2) return;
    feedI++;
    feedEl.classList.add('wo-swap');   // the old words fade, then the new ones come
    setTimeout(() => { feedShow(); feedEl.classList.remove('wo-swap'); }, 170);
  }
  // the message core and the calendar write (M.msg): it speaks first in this line; the city's own name is on the plate already
  function msgLine() {
    const m = M.$('msg'), t = m ? m.textContent.trim() : '';
    return t && t !== cityName(sv.city) ? [{ kind: 'msg', text: t }] : [];
  }
  // «España 2º esta semana» (tap = the ranking)
  function leagueLine() {
    const lg = (W.maps[sv.city] || {}).league;
    if (!lg || !lg.cc || int(lg.n) < 2) return [];
    const at = country(lg.cc) + ' ' + ordinal(lg.rank);
    return [{ kind: 'league', text: T(at + ' en la liga de países', at + ' in the league of countries', at + ' na liga de países'), color: 'var(--mu-gold-d)' }];
  }
  function feedUse() {
    const m = W.maps[sv.city] || {}, mine = me().nick;
    const news = (m.news || []).filter((e) => Date.now() - e.at < 2 * 864e5);
    feedList = [...msgLine(), ...leagueLine(), ...(news.length ? news : (m.recent || []).filter((e) => e.nick !== mine && Date.now() - e.at < 2 * 864e5))];
    feedI = 0;
    feedShow();
  }
  // a tap: the league opens the ranking, the message of the day its rules, a capture flies to its block
  function feedTap(ev) {
    ev.stopPropagation();
    M.sfx('tap');
    const kind = feedEl.dataset.kind;
    if (kind === 'league') openSeason();
    else if (kind === 'msg') M.rules.explain();
    else {
      const k = blockAt(int(feedEl.dataset.block));
      if (k) M.fly({ x: M.mid(k)[0], y: M.mid(k)[1] });
    }
  }
  M.on('boot', () => {
    feedEl = document.createElement('button');
    feedEl.type = 'button';
    feedEl.className = 'mu-p mu-onmap wo-feed wo-off';
    feedEl.appendChild(document.createElement('i'));
    feedEl.appendChild(document.createElement('span'));
    feedEl.addEventListener('click', feedTap);
    const ui = M.$('ui');
    if (ui) { ui.appendChild(feedEl); ui.classList.add('wo-tick'); }
    try { new MutationObserver(feedUse).observe(M.$('msg'), { childList: true, characterData: true, subtree: true }); } catch (e) { M.report('world:msg', e); }
    feedUse();
    setInterval(feedNext, 8000);   // slow: one line every 8 s
  });
  M.on('world:sync', feedUse);
  M.on('ftue', (e) => { if (e.step === 'done') setTimeout(autoShow, 1500); });
  M.on('save:full', () => { W.inbox.length = Math.min(W.inbox.length, 20); keepMaps(); });
  // opened from a push (S1: the parent hands the push data over): the report first, it has the «Venganza» buttons
  M.on('link', (e) => {
    if (!e || (e.kind !== 'city_lost' && e.kind !== 'city_night')) return;
    shownAt = 0;
    if (unseen()) openReport();
    else { syncReport(); setTimeout(() => { if (!M.sheetOpen()) openReport(); }, 2500); }
  });
  // ---------------- the challenge link: share a block I hold; the link opens the game on that block's duel ----------------
  // https://cesio.es/teselo/?city=<id>&block=<n> is a verified App Link (the manifest's /teselo/ path, like ?nivel=);
  // S1 reads city + block off the launch URL and hands {kind: 'duel', city, block} to the frame as a 'link'
  const WEB = 'https://cesio.es/teselo/r/';
  function shareApi() {
    if (M.B && M.B.share) return { share: (o) => M.B.share(o.text) };
    try { return window.parent && window.parent !== window ? window.parent.GamekitShare || null : window.GamekitShare || null; } catch (e) { return null; }
  }
  // the static cities have their own share page (r/<id>/: a preview with the city's monument); server-made towns use r/
  function dareUrl(k) {
    const c = encodeURIComponent(sv.city);
    return WEB + (/^[a-z]+$/.test(sv.city) ? c + '/' : '') + '?city=' + c + '&block=' + k.i;
  }
  function dare(k) {
    const S = shareApi(), o = owners[k.i];
    if (!S || !o || !o.mine) return;
    const n = int(o.floors), word = n === 1 ? T(' planta', ' floor') : T(' plantas', ' floors');
    const fl = n ? T(' con ', ' with ') + n + word : '';
    const line = T('Me he quedado ' + blockName(k) + ' en ' + cityName(sv.city) + fl + '. ¿Me la quitas en Teselo?',
      'I hold ' + blockName(k) + ' in ' + cityName(sv.city) + fl + '. Can you take it from me in Teselo?');
    Promise.resolve(S.share({ text: line + '\n' + dareUrl(k), toast: (m) => M.toast(m, 2200), copied: T('Enlace copiado', 'Link copied') }))
      .catch((e) => M.report('world:share', e));
    if (M.B && M.B.track) M.B.track('dare', { city: sv.city });
  }
  // S3's build sheet adds it (meta.js buildButtons: bt.push(M.world.dareButton(k)), null when it cannot share)
  function dareButton(k) {
    const o = k && owners[k.i];
    return o && o.mine && shareApi() ? [T('Retar a alguien', 'Dare someone'), 'w', () => dare(k)] : null;
  }
  function dareGo(b) {
    const k = blockAt(b);
    if (!k) return;
    const o = owners[k.i];
    M.fly({ x: M.mid(k)[0], y: M.mid(k)[1] });
    if (o && o.mine) M.toast(T('Esta manzana ya es tuya', 'This block is already yours', 'Este quarteirão já é seu'), 2400);
    else if (o) attackSheet(k, o);
    else M.duelAt(k);
  }
  function dareOpen(d) {
    const city = String(d.city || ''), b = int(d.block);
    if (!M.cities.has(city) || b < 0) return;
    if (sv.ftue && sv.ftue.step && sv.ftue.step !== 'done') { W.dare = { city, block: b }; return; }   // after the first duel
    M.whenMap(() => {
      if (city === sv.city) dareSync(b);
      else M.cities.load(city, () => dareSync(b));
    });
  }
  // the duel once the city's map is fresh (who holds the block now); offline after 3 s with the last map
  function dareSync(b) {
    const f = () => { if (!(M.duel && M.duel.G)) dareGo(b); };   // a finished duel with its result up counts too
    afterSync = f;
    syncMap(true);
    setTimeout(() => { if (afterSync === f) { afterSync = null; f(); } }, 3000);
  }
  M.on('link', (e) => { if (e && e.kind === 'duel') dareOpen(e); });
  M.on('ftue', (e) => {
    if (!e || e.step !== 'done' || !W.dare) return;
    const d = W.dare;
    W.dare = null;
    setTimeout(() => dareOpen(d), 1200);
  });

  // ---------------- sponsored blocks (city_sponsor.py): a real business on the block where it really stands ----------------
  // Labelled «Patrocinado» / «Sponsored». A sponsor never changes a duel: its flag, logo and offer, and after a win there
  // «<name> te invita: <offer>» with the day's code (crc32 of sp:<city>:<block>:<UTC day>, base 36: the shop checks it on
  // cesio.es/teselo/patrocina/, the server's code_of is the same)
  const SPONSOR_PAGE = 'https://cesio.es/teselo/patrocina/';
  function sponsorOf(k) { const m = W.maps[sv.city]; return (k && m && m.sponsors && m.sponsors[k.i]) || null; }
  function dayWords(d) {
    let loc = 'es';
    if (M.PT) loc = 'pt-BR'; else if (M.EN) loc = 'en';
    try { return new Date(d + 'T12:00:00Z').toLocaleDateString(loc, { day: 'numeric', month: 'long' }); } catch (e) { return d; }
  }
  function utcDay() { return new Date().toISOString().slice(0, 10); }
  function sponsorCode(city, block, day) {
    let n = crc('sp:' + city + ':' + block + ':' + day) % (36 ** 4), out = '';
    for (let i = 0; i < 4; i++) { out = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'.charAt(n % 36) + out; n = Math.floor(n / 36); }
    return out;
  }
  function logoUrl(sp) {
    const u = String(sp.logo || '');
    if (/^https:\/\//.test(u)) return u;
    return u && M.B && M.B.api ? M.B.api + u : '';
  }
  function sponsorHead(sp) {
    const lg = logoUrl(sp);
    const img = lg ? '<img class="wo-splogo" src="' + esc(lg) + '" alt="" referrerpolicy="no-referrer">' : '<i class="wo-dot" style="background:' + esc(sp.color) + '"></i>';
    return '<div class="wo-head">' + img + '<h2>' + esc(sp.name) + '</h2></div><p class="wo-sptag">' + T('Patrocinado', 'Sponsored') + '</p>';
  }
  function sponsorLine(k) {
    const sp = sponsorOf(k);
    if (!sp) return '';
    const offer = sp.offer ? ': ' + esc(sp.offer) : '';
    return '<p class="wo-sptag">' + T('Patrocinado por ', 'Sponsored by ') + esc(sp.name) + offer + '</p>';
  }
  function sponsorSheet(k, sp) {
    const offer = sp.offer ? '<p class="wo-spoffer">' + esc(sp.offer) + '</p>' : '';
    const html = sponsorHead(sp) + '<p>' + esc(blockName(k)) + '</p>' + offer +
      '<p class="wo-sub">' + T('Gana el duelo aquí y enséñalo en el local.', 'Win the duel here and show it at the place.') + '</p>';
    M.sheet(html, [[fight(k, T('Jugar', 'Play')), 'g', () => M.duelAt(k)], M.gift ? M.gift.button(k, true) : null, [T('Mapa', 'Map'), 'w']]);
  }
  function sponsorWin(k, sp) {
    const day = utcDay(), code = sponsorCode(sv.city, k.i, day);
    const offer = sp.offer ? T(esc(sp.name) + ' te invita: ', esc(sp.name) + ' treats you: ') + esc(sp.offer) : T('Has ganado en ', 'You won at ') + esc(sp.name);
    const html = sponsorHead(sp) + '<p class="wo-spoffer">' + offer + '</p>' +
      '<p class="wo-spcode"><b>' + code + '</b><span>' + dayWords(day) + ', ' + esc(blockName(k)) + '</span></p>' +
      '<p class="wo-sub">' + T('Enséñalo en el local hoy. El código cambia cada día.', 'Show it at the place today. The code changes every day.') + '</p>';
    M.sheet(html, [[T('Volver al mapa', 'Back to the map', 'Voltar ao mapa'), 'g']], { queue: true, cls: 'wo-sheet' });
  }
  const spWon = [];   // «Siguiente manzana» wins several blocks before the map is back
  M.on('duel:end', (e) => {
    const k = e && e.won ? e.k : null, sp = sponsorOf(k);
    if (sp && !spWon.some((x) => x[0] === k)) spWon.push([k, sp]);
  });
  M.on('duel:done', () => {
    const L = spWon.splice(0, 3);
    if (L.length) setTimeout(() => L.forEach((x) => sponsorWin(x[0], x[1])), 700);   // after the result sheet closed
  });
  // a sponsored block: S5 draws st.sponsor (flag + logo + «Patrocinado»); a free one flies the business's name meanwhile
  M.styleHooks.push((k, st) => {
    const sp = sponsorOf(k);
    if (!sp) return;
    st.sponsor = sp;
    if (!st.flag && !st.owner && !st.mine) st.flag = { text: sp.name };
  });
  M.on('block:tap', (e) => {
    const sp = !e.handled && sponsorOf(e.k);
    if (!sp || owners[e.k.i] || M.own(e.k)) return;   // owned: the owner's sheet (it names the sponsor too)
    e.handled = true;
    sponsorSheet(e.k, sp);
  });
  // «¿Tienes un negocio aquí?»: the sponsor page (S6's picker / S5's credits may add sponsorLink())
  function openSponsorPage() {
    const url = SPONSOR_PAGE + '?city=' + encodeURIComponent(sv.city || '');
    try { (window.parent && window.parent !== window ? window.parent : window).open(url, '_blank', 'noopener'); } catch (e) { M.report('world:sponsor-page', e); }
  }
  function sponsorLink() { return [T('¿Tienes un negocio aquí?', 'Own a business here?'), 'w', openSponsorPage]; }

  // ---------------- the city's ads, counted for the nightly tuning (city_tune.py: ads per player-day by arm) ----------------
  // money.js emits 'city:ad' {kind: 'i' | 'r'} when an ad showed in the city; sent with the city's own pid, like the results
  const STAT_MS = 5 * 60000;
  let statAt = 0;
  M.on('city:ad', (e) => {
    const d = M.today();
    if (!W.ads || W.ads.day !== d) W.ads = { day: d, i: 0, r: 0 };
    if (e && e.kind === 'r') W.ads.r++;
    else W.ads.i++;
    M.saveSoon();
  });
  function statBack(b) {
    if (W.ads && W.ads.day === b.day) { W.ads.i += b.i; W.ads.r += b.r; }
  }
  function sendStat(force) {
    const a = W.ads, api = M.B && M.B.api;
    if (!a || !(a.i + a.r) || !api || !sv.pid || (!force && Date.now() - statAt < STAT_MS)) return;
    statAt = Date.now();
    const body = { pid: sv.pid, day: a.day, i: a.i, r: a.r };
    W.ads = { day: a.day, i: 0, r: 0 };
    try {
      fetch(api + '/v1/city/stat', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(body), keepalive: true })
        .then((r) => { if (r.status >= 500) statBack(body); }, () => statBack(body));   // server down / offline: next time
    } catch (e) { M.report('world:stat', e); }
  }
  M.on('tick:minute', () => sendStat(false));
  M.on('resume', () => sendStat(true));

  // the robot changed (a chip bought, a level up): the server's copy defends tonight
  M.on('robot:chip', () => { lastRobot = 0; sendRobot(); });
  M.on('robot:level', () => { lastRobot = 0; sendRobot(); });

  M.world = { owners, top, me: null, season: null, crown, ownerOf: (k) => owners[k.i] || null, known: () => !!W.maps[sv.city], build, raise, unseen, color: myColor,
    sync: () => { syncMap(true); syncReport(); flush(); }, openReport, openSeason, dare, dareButton, dareOpen,
    isGuard: (k) => isGuard(owners[k.i]), sponsorOf, sponsorLink, openSponsorPage, sponsorCode };
})();
