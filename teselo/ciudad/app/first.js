// Teselo 1.5.0 «Ciudad», R3 first: the first ten minutes and the first three days. What a new player sees and when (the
// rail's discs come one by one with the won duels), the next step (one line over «Jugar», always one, a tap does it), the
// words on leaving (what will be waiting) and which block «Jugar» picks. State: sv.first. Numbers: AT (won duels) and STEPS.
'use strict';
(function () {
  const M = window.M;
  if (!M) return;
  if (M.loaded) M.loaded.push('first');
  const T = (es, en, pt) => M.T(es, en, pt);
  const DAY = 864e5;
  const st = () => {
    const sv = M.sv;
    if (!sv.first || typeof sv.first !== 'object') sv.first = {};
    const f = sv.first;
    if (!f.t0) f.t0 = Date.now();
    if (!f.on) f.on = {};
    if (!f.did) f.did = {};
    return f;
  };
  const life = (key) => (M.meta && M.meta.life ? M.meta.life(key) : 0);
  // won duels ever (1.4.0's count too: an old player keeps everything on the map)
  const wins = () => Math.max(life('win'), Number(M.sv.duel && M.sv.duel.win) || 0);
  const dayNo = (t) => { const d = new Date(t); return Math.floor((t - d.getTimezoneOffset() * 6e4) / DAY); };
  const days = () => Math.max(0, dayNo(Date.now()) - dayNo(st().t0));   // 0 = the first day
  // days with a won duel after the first one: days away open nothing (somebody back after three days finds the map he knew)
  const more1 = () => Math.max(0, (st().played || 0) - 1);
  function playedToday() {
    const f = st(), d = dayNo(Date.now());
    if (f.pd === d) return;
    f.pd = d;
    f.played = (f.played || 0) + 1;
  }
  const toured = () => !M.ftue || M.ftue.step === 'done';

  // ---------- what is on the map: won duels needed (each more day played counts as 1). Once shown, a part stays ----------
  const AT = { album: 2, rules: 2, event: 2, missions: 3, hot: 3, robot: 4, feed: 4, pass: 5, districts: 5, shop: 6, season: 7, bell: 7, team: 8 };
  const SAY = {
    album: ['Álbum: una carta por cada edificio', 'Album: one card per building', 'Álbum: uma carta por prédio'],
    missions: ['Misiones: tres nuevas cada día', 'Missions: three new ones every day', 'Missões: três novas por dia'],
    robot: ['Tu robot aprende de cómo juegas', 'Your robot learns from how you play', 'Seu robô aprende com o seu jogo'],
    pass: ['Pase: premios por jugar, cada semana', 'Pass: prizes for playing, every week', 'Passe: prêmios por jogar, toda semana'],
    shop: ['Tienda: tejados, caras y mejoras', 'Shop: roofs, faces and upgrades', 'Loja: telhados, rostos e melhorias'],
    season: ['Ranking: quién tiene más ciudad', 'Ranking: who holds the most', 'Ranking: quem tem mais cidade'],
    team: ['Equipo: juega la ciudad con amigos', 'Team: play the city with friends', 'Equipe: jogue a cidade com amigos'],
  };
  function reportWaits() {
    try { return ((JSON.parse(localStorage.getItem('tz_city_badge')) || {}).report || 0) > 0; } catch (e) { return false; }   // no storage: the bell waits for its win
  }
  // the parts looked at once a day at most sit behind one disc («Más»): nine discs ran under the next step on a 740 px screen
  const FOLD = ['bell', 'season', 'team'];
  let more = null, open = false;
  function waiting(name) {
    const b = document.querySelector('.mu-rb-' + name);
    return !!b && !!st().on[name] && (b.classList.contains('mu-has') || b.classList.contains('wo-has'));
  }
  function fold() {
    if (calm()) { document.body.classList.remove('fi-fold', 'fi-more'); return; }   // all in one sheet: look.js moreSheet
    const n = FOLD.filter((x) => st().on[x]).length;
    if (n > 1 && !more && M.look && M.look.btn) {
      if (M.look.ICON) M.look.ICON.more = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="2.6"/><circle cx="12" cy="12" r="2.6"/><circle cx="19" cy="12" r="2.6"/></svg>';
      more = M.look.btn({ name: 'more', icon: 'more', es: 'Más', en: 'More', pt: 'Mais', order: 20, tap: () => { open = !open; fold(); } });
    }
    document.body.classList.toggle('fi-fold', !!more && n > 1 && !open);
    document.body.classList.toggle('fi-more', !!more && open);   // «Más» swaps the discs: all of them do not fit a 740 px screen
    if (more) M.look.badge('more', !open && FOLD.some(waiting) ? 'dot' : 0);
  }
  const due = (name) => toured() && (wins() + more1() >= AT[name] || (name === 'bell' && reportWaits()));
  // closed by HQ live.retired.city: their discs, the steps that speak of them and what tells they came
  const LEFT = new Set(['album', 'missions', 'pass', 'team', 'season']), left = (name) => LEFT.has(name) && !!(window.TzRetired && window.TzRetired.has('city'));
  const shows = (name) => !left(name) && (!AT[name] || !!st().on[name]);
  // tell = false on opening the city; true after a duel: said, with a small jump. Two discs at most come at once (the
  // rest with the next duel), except for a player from before 1.5.0, who had the whole map
  function reveal(tell) {
    const f = st();
    let fresh = '', n = 0;
    for (const name of Object.keys(AT)) {
      if (!f.on[name] && !left(name) && due(name) && (f.old || !SAY[name] || n < 2)) {
        f.on[name] = 1;
        if (SAY[name] && !(name === 'shop' && left('pass'))) { n++; fresh = fresh || name; }   // closed: with «shop» come the coin packs on the coins, no disc
      }
      document.body.classList.toggle('fi-no-' + name, !shows(name));
    }
    fold();
    if (!fresh || !tell) return;
    M.saveSoon();
    const s = SAY[fresh], b = document.querySelector('.mu-rb-' + (calm() ? 'more' : fresh));
    M.toast(T(s[0], s[1], s[2]), 2600);
    if (b && b.animate) b.animate([{ transform: 'scale(0)' }, { transform: 'scale(1.2)', offset: 0.6 }, { transform: 'scale(1)' }], { duration: 480, easing: 'ease-out' });
  }

  // ---------- the block «Jugar» takes: next to mine first (it grows the network), no landmark and a small one at the start ----------
  function dread(k, w) {
    let d = 0;
    if (k.lm) d = w < 8 ? 5000 : 60;
    if (w < 4) d += Math.max(0, (k.cells ? k.cells.length : 40) - 36) * 6;
    return d;
  }
  // nobody's blocks are over: the weakest robot near mine; a guardian last, but first in the tour (no player loses a block to it)
  function heldBy(k) {
    const o = M.opp(k), tour = !!M.ftue && M.ftue.step !== 'done';
    if (o.guard) return tour ? -4000 : 3000;
    return 45 * ((Number(o.lvl) || 1) - 1 + 2 * (Number(o.floors) || 0));
  }
  const pick = () => (M.ftue && M.ftue.step === 'duel' ? first() : best());   // the tour's duel: always its own block
  const notSite = (k) => k.i !== M.site;   // the plot where their own building is going up (street.js city)
  function best() {
    let free = M.freeBlocks().filter(notSite), held = null;
    if (!free.length) { free = M.play.filter((k) => !M.own(k) && !M.blockStyle(k).mine && notSite(k)); held = heldBy; }
    if (!free.length) return null;   // the whole city is mine
    const last = M.entry && M.entry.block ? M.entry.block() : null, mine = (last ? [last] : M.play.filter((k) => M.own(k))).map(M.mid), from = mine.length ? mine : [M.ctr], w = wins();   // beside the last one they built: the city opens there
    let to = null, bs = Infinity;
    for (const k of free) {
      const m = M.mid(k), d = Math.min(...from.map((p) => Math.hypot(m[0] - p[0], m[1] - p[1]))) + dread(k, w) + (held ? held(k) : 0);
      if (d < bs) { bs = d; to = k; }
    }
    return to;
  }
  // the tour's block: near the middle, small, no landmark; kept, so a lost first duel is played again on the same one
  // 1.9.0: with a block built by their levels, one that touches it: nobody's first, small, no landmark
  function beside() {
    const mine = M.entry && M.net ? M.entry.block() : null;
    if (!mine) return null;
    const m = M.mid(mine), all = M.net.near(mine).filter((k) => k.pc && !M.own(k) && notSite(k)), free = new Set(M.freeBlocks());
    const far = (k) => { const q = M.mid(k); return Math.hypot(q[0] - m[0], q[1] - m[1]) + dread(k, 0) + (free.has(k) ? 0 : 1e4 + heldBy(k)); };
    return all.reduce((a, k) => (a && far(a) <= far(k) ? a : k), null);
  }
  function first() {
    const f = st(), was = f.k0 && f.k0[0] === M.sv.city ? M.play.find((k) => k.i === f.k0[1] && !M.own(k)) : null;
    const k = was || beside() || best();
    if (k) f.k0 = [M.sv.city, k.i];
    return k;
  }
  const play = () => { const k = pick(); if (k) M.duelAt(k); else M.cities.picker(); };
  // the tour's duel on a block somebody holds: their name and colour, but the easy machine of every first duel
  const opp0 = M.opp;
  M.opp = (k) => {
    const o = opp0(k);
    if (!o.o || !M.ftue || M.ftue.step !== 'duel') return o;
    return { ...o, ftue: true, boss: false, floors: 0, def: 0, pace: 1100, lvl: 1, wg: {}, chips: [], revenge: false };
  };

  // ---------- the first open: which city is yours (one tap). Its real streets are the reason to stay, and new players spread
  // over the country instead of all landing on the same 40 blocks ----------
  let asked = null;   // {go, off}: the question is open
  function answered(how) {
    const a = asked;
    if (!a) return;
    asked = null;
    if (a.off) a.off();
    st().city = 1;
    if (M.B && M.B.track) M.B.track('first_city', { city: M.sv.city, how });
    a.go();
  }
  // the list closed with nothing chosen: the city behind it. A town being built keeps its own sheet open meanwhile
  function listWait() {
    if (!asked) return;
    if (M.sheetOpen()) { asked.quiet = 0; setTimeout(listWait, 500); return; }
    asked.quiet = (asked.quiet || 0) + 1;
    if (asked.quiet > 3) answered('none');
    else setTimeout(listWait, 500);
  }
  function otherCity() {
    if (!asked) return;
    asked.off = M.on('city:loaded', () => setTimeout(answered, 0, 'other'));
    M.cities.picker();
    listWait();
  }
  function cityTap(ev) {
    ev.stopPropagation();
    const id = ev.currentTarget.dataset.city;
    M.sfx('tap');
    M.closeSheet();
    if (id === M.sv.city) answered('same');
    else M.cities.load(id, () => answered('tile'));
  }
  const cityTile = (c) => '<button type="button" class="fi-ct" data-city="' + c.id + '"><img src="' + (M.cities.emblem(c.id) || 'art/city/flag.webp') + '" alt=""><span>' + M.esc(M.cities.name(c.id)) + '</span></button>';
  // whoever has a block, won or built by levels, has a city already: it is not asked (1.8.C). A street in another of the game's cities: that one opens
  function lives() {
    if ((M.entry && M.entry.block()) || Object.values(M.sv.own || {}).some((c) => c && Object.values(c).some((o) => o && o.on))) return true;
    return false;
  }
  function where(go) {
    const C = M.cities;
    // 1.9.0 L7 I5: whoever has a street is not asked: its city is the answer, and for a street at home the nearest one of the game
    const h = (M.B && M.B.streetCity && M.B.streetCity()) || '';
    if (!st().city && (lives() || h === M.sv.city)) st().city = 1;
    if (!st().city && h && C && C.has && C.has(h)) { st().city = 1; C.load(h, go); return true; }
    if (st().city || !C || !C.list || (M.sv.world && M.sv.world.dare)) return false;   // a challenge link: the tour runs where it is
    if (M.B && M.B.cfg && M.B.cfg('city.first.ask', true) === false) return false;
    // from a country without cities here: the biggest city of six countries, and another question
    const cc = (C.get(M.sv.city) || {}).cc, far = !!(C.abroad && C.abroad()), seen = new Set();
    const l = C.list.filter((c) => (far ? !seen.has(c.cc) && seen.add(c.cc) : c.cc === cc)).slice(0, 6);
    if (l.length < 2) return false;
    asked = { go, off: null };
    const d = M.sheet('<h2>' + (far ? T('Elige una ciudad', 'Pick a city', 'Escolha uma cidade') : T('¿Cuál es tu ciudad?', 'Which city is yours?', 'Qual é a sua cidade?')) + '</h2><p>' + T('Vas a jugar en sus calles de verdad.', 'You will play on its real streets.', 'Você vai jogar nas ruas de verdade dela.') +
      '</p><div class="fi-cy">' + l.map(cityTile).join('') + '</div>', [[T('Otra ciudad o pueblo', 'Another city or town', 'Outra cidade'), 'w', otherCity]], { back: () => answered('back') });
    for (const b of d.querySelectorAll('.fi-ct')) b.addEventListener('click', cityTap);
    return true;
  }

  // ---------- the next step ----------
  const meta = () => M.meta;
  const mineN = () => M.play.filter((k) => M.own(k)).length;
  const floorsN = () => M.play.reduce((n, k) => n + (M.own(k) ? meta().floors(k) : 0), 0);
  // my block with the cheapest next floor
  function cheapest() {
    let best = null, bf = 5;
    for (const k of M.play) {
      const f = M.own(k) ? meta().floors(k) : 5;
      if (f < bf) { bf = f; best = k; }
    }
    return best ? { k: best, cost: meta().cost(bf + 1) } : null;
  }
  const buildNow = () => { const c = cheapest(); if (c) meta().openBuild(c.k); else play(); };
  // the first steps, in order: [id, sticker, text, how many now, how many needed, coins, what a tap does]
  const STEPS = [
    ['two', 'city/flag', () => T('Gana la manzana de al lado', 'Win the block next door', 'Ganhe o quarteirão ao lado'), wins, 2, 20, play],
    ['up', 'city/crane', () => T('Sube otra planta', 'Build one more floor', 'Construa mais um andar'), () => Math.max(floorsN(), life('floor')), 2, 20, buildNow],
    ['net', 'city/rent', () => T('Gana 3 manzanas que se toquen', 'Win 3 blocks that touch each other', 'Ganhe 3 quarteirões que se toquem'), () => meta().network().size, 3, 40, play],
    ['five', 'city/flag', () => T('Gana 5 duelos', 'Win 5 duels', 'Ganhe 5 duelos'), wins, 5, 50, play],
    ['fl5', 'city/crane', () => T('Construye 5 plantas', 'Build 5 floors', 'Construa 5 andares'), () => Math.max(floorsN(), life('floor')), 5, 50, buildNow],
    ['ten', 'city/flag', () => T('Consigue 8 manzanas', 'Get 8 blocks', 'Consiga 8 quarteirões'), mineN, 8, 80, play],
  ];
  function stepNow() {
    const f = st();
    for (const s of STEPS) {
      if (f.did[s[0]]) continue;
      const n = s[3]();
      if (n < s[4]) return { art: s[1], text: s[2](), n, of: s[4], pay: s[5], go: s[6] };
      f.did[s[0]] = 1;
      if (f.old) continue;            // a player from before these steps: ticked off, not paid
      M.saveSoon();
      meta().grant(s[5], 'step');
      M.toast(T('Hecho', 'Done', 'Feito') + ': +' + s[5] + ' ' + T('monedas', 'coins', 'moedas'), 2000);
    }
    return null;
  }
  // after the steps: the thing nearest to paying, in this order. A tap does it
  function nearDistrict() {
    let best = null;
    for (const d of meta().districts()) {
      const left = d.ks.length - d.have;
      if (left > 0 && left <= 2 && (!best || left < best.left)) best = { d, left };
    }
    return best;
  }
  function playIn(ks) {
    const free = M.freeBlocks().filter((k) => ks.includes(k.i));
    if (free.length) { M.duelAt(free[0]); return; }
    const k = M.play.find((x) => ks.includes(x.i) && !M.own(x));   // the last ones belong to someone: that block's own sheet
    if (k) M.tapBlock(k);
  }
  function missionNear() {
    const l = meta().missions().filter((m) => !m.done);
    l.sort((a, b) => (a.n - a.p) / a.n - (b.n - b.p) / b.n);
    return l[0] || null;
  }
  const NEXT = [
    () => (meta().vouchers() > 0 && cheapest() ? { art: 'city/crane', text: T('Tienes una planta gratis', 'You have a free floor', 'Você tem um andar grátis'), go: buildNow } : null),
    () => {
      const c = cheapest();
      return c && M.coins() >= c.cost && c.cost <= 100 ? { art: 'city/crane', text: T('Sube una planta', 'Build a floor', 'Construa um andar'), cost: c.cost, go: buildNow } : null;
    },
    () => {
      const x = nearDistrict();
      if (!x) return null;
      const more = x.left === 1 ? T('Te falta 1 manzana para tener todo el barrio', '1 more block and the whole district is yours', 'Falta 1 quarteirão para ter o bairro todo')
        : T('Te faltan 2 manzanas para tener todo el barrio', '2 more blocks and the whole district is yours', 'Faltam 2 quarteirões para ter o bairro todo');
      return { art: 'city/flag', text: more, n: x.d.have, of: x.d.ks.length, go: () => playIn(x.d.ks) };
    },
    () => {
      const m = missionNear();
      return m ? { art: 'city/missions', text: m.text, n: m.n > 1 ? m.p : undefined, of: m.n, pay: m.pay, go: () => meta().openMissions() } : null;
    },
    // most of the city held, nothing free: the next one before the dear floors
    () => (!M.freeBlocks().length && mineN() >= M.play.length * 0.9 ? { art: 'city/flag', text: T('Elige otra ciudad para jugar', 'Pick another city to play', 'Escolha outra cidade para jogar'), go: () => M.cities.picker() } : null),
    () => {
      const c = cheapest();
      return c ? { art: 'city/crane', text: T('Próxima planta', 'Next floor', 'Próximo andar'), n: Math.min(M.coins(), c.cost), of: c.cost, go: M.coins() >= c.cost ? buildNow : play } : null;
    },
    () => {
      const k = M.freeBlocks().length ? null : pick(), o = k ? M.opp(k) : null;
      return o && o.nick ? { art: 'city/flag', text: T('Quítale una manzana a ' + o.nick, 'Take a block from ' + o.nick, 'Tome um quarteirão de ' + o.nick), go: play } : null;
    },
    () => (M.freeBlocks().length ? { art: 'city/flag', text: T('Gana otra manzana', 'Win another block', 'Ganhe outro quarteirão'), n: mineN(), of: M.play.length, go: play } : null),
    () => ({ art: 'city/flag', text: T('Empieza otra ciudad', 'Start another city', 'Comece outra cidade'), go: () => M.cities.picker() }),
  ];
  function next() {
    if (!M.C || !meta()) return null;
    if (M.ftue.step === 'duel') {        // the first duel was lost or left: the same block again, one tap away
      const k = first();
      const text = M.entry && M.entry.block() ? T('Gana el duelo y la manzana de al lado también es tuya.', 'Win the duel and the block next door is yours too.', 'Vença o duelo e o quarteirão ao lado também é seu.')
        : T('Gana tu primera manzana', 'Win your first block', 'Ganhe seu primeiro quarteirão');
      return k ? { art: 'city/flag', text, go: () => M.duelAt(k) } : null;
    }
    if (!toured()) return null;
    const s = stepNow(), gift = NEXT[0]();   // a free floor waits: that first (steps done meanwhile are paid all the same)
    if (gift || s) return gift || s;
    for (const f of NEXT) { const x = f(); if (x) return x; }
    return null;
  }
  let pill = null, parts = null, cur = null, sig = '', busy = false;
  function el(tag, cls) { const e = document.createElement(tag); e.className = cls; return e; }
  function pillMake() {
    pill = el('button', 'mu-p mu-onmap fi-nx');
    pill.type = 'button';
    parts = { im: el('img', 'fi-im'), t: el('span', 'fi-t'), n: el('b', 'fi-n'), c: el('em', 'fi-c') };
    parts.im.alt = '';
    parts.im.draggable = false;
    pill.append(parts.im, parts.t, parts.n, parts.c);
    pill.addEventListener('click', (ev) => {
      ev.stopPropagation();
      if (!cur || M.scene !== 'map') return;
      M.sfx('tap');
      cur.go();
    });
    M.$('ui').appendChild(pill);
  }
  function paint() {
    if (busy) return;                 // a step paid inside next() emits 'coins' and 'hud': one paint is enough
    busy = true;
    try { cur = next(); } finally { busy = false; }
    if (!pill) pillMake();
    document.body.classList.toggle('fi-on', !!cur);
    if (!cur) return;
    const n = cur.of > 1 && cur.n !== undefined ? cur.n + '/' + cur.of : '';
    let c = '';
    if (cur.pay) c = '+' + cur.pay;
    else if (cur.cost) c = String(cur.cost);
    const now = [cur.art, cur.text, n, c].join('|');
    if (now === sig) return;
    const was = sig;
    sig = now;
    wake();
    const src = 'art/' + cur.art + '.webp';
    if (parts.im.getAttribute('src') !== src) parts.im.setAttribute('src', src);
    parts.t.textContent = cur.text;
    parts.n.textContent = n;
    parts.c.textContent = c;
    if (was && pill.animate) pill.animate([{ transform: 'scale(.94)' }, { transform: 'scale(1.03)', offset: 0.6 }, { transform: 'none' }], { duration: 320, easing: 'ease-out' });
  }

  // ---------- leaving: once a day in the first week, what will be waiting (true numbers), then the city closes ----------
  const row = (art, big, small) => '<div class="fi-row"><img src="art/' + art + '.webp" alt=""><div><b>' + big + '</b><small>' + small + '</small></div></div>';
  function bye(leave) {
    const f = st(), today = dayNo(Date.now()), m = meta();
    if (f.bye === today || days() > 6 || !toured() || !m || !m.tomorrow || !mineN()) return false;
    f.bye = today;
    m.chestNow();                     // today's chest never opened: it is paid before tomorrow's is promised
    const t = m.tomorrow(), n = mineN(), B = M.B;
    const rows = (left('missions') ? '' : row('city/chest', T('Mañana: +', 'Tomorrow: +', 'Amanhã: +') + t.pay + ' ' + T('monedas', 'coins', 'moedas') + (t.gift ? T(' y ', ' and ', ' e ') + M.esc(t.gift) : ''),
      T('El cofre del día ', 'The chest of day ', 'O baú do dia ') + t.n)) +
      row('city/rent', T('+' + t.rent + ' monedas de alquiler', '+' + t.rent + ' coins of rent', '+' + t.rent + ' moedas de aluguel'), T('En ' + t.hours + ' horas', 'In ' + t.hours + ' hours', 'Em ' + t.hours + ' horas')) +
      row('city/shield', T('Tu robot juega por ti', 'Your robot plays for you', 'Seu robô joga por você'),
        n === 1 ? T('Defiende tu manzana', 'It defends your block', 'Defende o seu quarteirão') : T('Defiende tus ' + n + ' manzanas', 'It defends your ' + n + ' blocks', 'Defende os seus ' + n + ' quarteirões'));
    // 'yes' = reminders are on already (one line says it), 'ask' = the green button asks, 'none' = nothing about them
    let push = 'none';
    if (B && B.notifyState) push = B.notifyState();
    else if (B && B.notifyOptIn) push = 'ask';
    const ask = push === 'ask' && !f.ask && !(M.sv.world && M.sv.world.askedPush);
    const bt = [];
    if (ask) {
      bt.push([T('Avísame mañana', 'Remind me tomorrow', 'Me avise amanhã'), 'g', () => {
        f.ask = 1;
        let gone = false;
        const out = () => { if (!gone) { gone = true; leave(); } };
        Promise.resolve(B.notifyOptIn()).then(out, out);
      }]);
    }
    bt.push([T('Salir', 'Leave', 'Sair'), 'w', leave]);
    bt.push([T('Seguir jugando', 'Keep playing', 'Continuar jogando'), ask ? 'w' : 'g', null]);
    M.sheet('<h2>' + T('Hasta mañana', 'See you tomorrow', 'Até amanhã') + '</h2>' + rows + (push === 'yes' ? '<p>' + T('Te avisamos mañana.', 'We will remind you tomorrow.', 'Avisamos você amanhã.') + '</p>' : ''), bt, { back: leave });
    return true;
  }

  // ---------- 1.8.C (CITY-HOME.md): the foot. The large green button is the one of Inicio, «Nivel 24»: the city closes and the level starts. Beside
  // it, smaller and cream, «Batalla» with what it pays; the block it goes to has a ring on the map. HQ city.foot.level, false = «Jugar» as before.
  // Counted: city_foot { k: level | battle | block | more | home } ----------
  const calm = () => !!(M.B && M.B.level && M.B.playLevel && M.B.cfg && M.B.cfg('city.foot.level', true) !== false);
  const count = (k) => { if (M.B && M.B.track) M.B.track('foot', { k }); };
  const SWORDS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 3l10.5 11.5M20 3L9.5 14.5" stroke="#7d8b96" stroke-width="3.6" stroke-linecap="round"/><path d="M4 3l9 10M20 3l-9 10" stroke="#eef3f6" stroke-width="1.6" stroke-linecap="round"/><path d="M12.8 17.200l4.4-4.400M11.2 17.200l-4.4-4.400M16 16l3.6 4M8 16l-3.6 4" stroke="#c97f1e" stroke-width="2.8" stroke-linecap="round"/></svg>';
  let bt = null, btK = null, footKey = '', quietT = 0;
  function level() {
    if (M.scene !== 'map') return;
    count('level');
    M.sfx('tap');
    M.B.playLevel();
    M.leave();
  }
  function battle(ev) {
    ev.stopPropagation();
    if (M.scene !== 'map') return;
    count('battle');
    if (btK) M.duelAt(btK); else { M.sfx('tap'); M.cities.picker(); }
  }
  function foot() {
    const on = calm(), go = M.$('go');
    document.body.classList.toggle('ft-lv', on);
    if (!on || !go) return false;
    if (!bt) {
      bt = el('button', 'mu-btn ft-bt');
      bt.type = 'button';
      bt.addEventListener('click', battle);
      go.parentNode.insertBefore(bt, go);
    }
    btK = M.C && M.play.length ? pick() : null;
    const l = M.B.level() || {}, pay = btK && M.meta && M.meta.winPay ? M.meta.winPay(btK) : 0, key = [l.n, l.text, btK ? 1 : 0, pay].join('|');
    if (key === footKey && go.querySelector('.ft-n')) return true;
    footKey = key;
    const n = el('b', 'ft-n'), s = el('small', 'ft-s'), w = el('b', 'ft-w'), c = el('small', 'ft-c');
    n.textContent = T('Nivel ', 'Level ', 'Nível ') + (Math.trunc(Number(l.n)) || 1);
    s.textContent = l.text || '';
    go.replaceChildren(n, s);
    w.textContent = btK ? T('Batalla', 'Battle', 'Batalha') : T('Otra ciudad', 'Another city', 'Outra cidade');
    c.textContent = pay > 0 ? '+' + pay : '';
    bt.innerHTML = SWORDS;   // eslint-disable-line no-unsanitized/property -- a constant drawing
    bt.append(w, c);
    return true;
  }
  // the line over the foot and the ring say it for 6 s, and again when the map comes back or the words are others
  function wake() {
    clearTimeout(quietT);
    document.body.classList.remove('ft-quiet');
    if (calm()) quietT = setTimeout(() => { document.body.classList.add('ft-quiet'); M.kick(); }, 6000);
    M.kick();
  }
  let tagged = false;
  function ringNow() {
    const tag = !!(M.entry && M.entry.points && M.entry.points());   // its bubble on the map says the same as the line over the foot: one of the two
    if (tag !== tagged) { tagged = tag; document.body.classList.toggle('ft-tag', tag); }
    if (btK && M.scene === 'map' && M.entry && M.entry.ring && !M.entry.points() && !M.own(btK) && document.body.classList.contains('ft-lv')) M.entry.ring(M.g, btK);
    return false;
  }

  M.first = { calm, foot, level, count, shows, pick, first, cur: () => (toured() ? cur : null), where, wins, days, next: () => next(), bye, paint, reveal: () => reveal(false) };

  // ---------- wiring ----------
  M.on('boot', () => {
    M.layers.over.unshift(ringNow);   // before the flags: the names stay on top of the ring
    M.$('x').addEventListener('click', () => { if (M.scene === 'map') count('home'); }, true);
    const f = st();
    if (f.seen) return;
    f.seen = 1;
    if (wins() >= 5) f.old = 1;       // played the city before 1.5.0
  });
  M.on('city:loaded', () => { reveal(false); paint(); });
  M.on('resume', () => { reveal(false); paint(); });
  M.on('ftue', (e) => { if (e && e.step === 'done') { reveal(false); paint(); } });
  M.on('duel:done', (e) => {
    if (e && e.won) playedToday();
    reveal(true);
    paint();
  });
  M.on('hud', () => { fold(); paint(); });
  M.on('scene', (e) => { if (e && e.from === 'map' && open) { open = false; fold(); } if (e && e.to === 'map') wake(); });
  M.on('block:tap', () => count('block'));
  for (const ev of ['meta:floor', 'meta:collect', 'meta:chest', 'coins', 'world:sync']) M.on(ev, paint);
  reveal(false);
})();
