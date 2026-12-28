// Teselo 1.5.0 S13: the city challenge in a browser, without the app (https://cesio.es/teselo/ciudad/?city=<id>&block=<n>).
// This page hosts the game's own city frame (app/ = a copy of game-blocks/src/mundo, products/tools/web_city.py) in a
// same-origin iframe and gives it a small web window.TzCity: read-only server calls, no coins of the game, no ads, no
// rewarded buttons (the frame hides them when B.rewarded is missing). The page plays the challenged block's duel against
// its holder's robot (or the grey machine), then asks to install the game to keep the block. Without a link: a sample duel
// in the visitor's city. Counters only (POST /v1/city/web: no ids, no cookies). Plain script, no modules.
(function () {
  'use strict';
  const API = 'https://gamekit-api.onrender.com';
  const PKG = 'io.github.ces107.teselo';
  const MAX_DUELS = 3;
  const READS = /^\/v1\/city\/(map|rules|season|event|replay|public|find|data|wx)(?:[/?]|$)/;
  const $ = (i) => document.getElementById(i);
  const qs = new URLSearchParams(location.search);
  const nav = (navigator.language || 'es').toLowerCase().slice(0, 2);
  const lang = /^(es|en|pt)$/.test(qs.get('lang') || '') ? qs.get('lang') : (nav === 'es' || nav === 'pt' ? nav : 'en');
  // the frame (core.js) speaks es / en / pt from the bridge's lang; a Portuguese line missing here falls back to Spanish, as core does
  const T = (es, en, pt) => (lang === 'pt' ? (pt || es) : lang === 'en' ? en : es);
  const ua = navigator.userAgent || '';
  const ANDROID = /Android/i.test(ua), IOS = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  document.documentElement.lang = lang;

  // ---------------- the link ----------------
  function readLink() {
    const c = String(qs.get('city') || '').toLowerCase(), b = String(qs.get('block') || '');
    if (!/^[a-z0-9_-]{2,32}$/.test(c) || !/^\d{1,6}$/.test(b)) return null;
    return { city: c, block: Number(b) };
  }
  const link = readLink();
  // ?city=<id> alone (a city's share page without a block, a search result): the sample duel in that city
  const cityOnly = !link && /^[a-z0-9_-]{2,32}$/i.test(qs.get('city') || '') ? String(qs.get('city')).toLowerCase() : '';
  // ?calle=CODE: an invitation to build a block together (gamekit-api city_pair.py). Nothing of a duel then
  const calle = /^[a-z]{8}$/i.test(qs.get('calle') || '') ? String(qs.get('calle')).toUpperCase() : '';
  const S = { street: false, pub: false, duels: 0, wins: 0, last: null, ready: false, M: null, k: null, city: link ? link.city : '', owner: null, shown: '' };

  // ---------------- counters (no ids, no cookies: city_public.py) ----------------
  // our own browsers are not counted: ?nosotros=1 once on any page of cesio.es, ?nosotros=0 undoes it; nor is a page on any other host
  const OURS = (() => { try { const q = new URLSearchParams(location.search).get('nosotros'); if (q !== null) localStorage.setItem('adivina:nosotros', q === '0' ? '0' : '1'); } catch (e) { /* closed store */ }
    try { return location.hostname !== 'cesio.es' || localStorage.getItem('adivina:nosotros') === '1'; } catch (e) { return false; } })();
  function count(ev, extra) {
    if (OURS) return;
    const body = JSON.stringify(Object.assign({ ev, city: calle ? 'calle' : S.city || 'none', block: calle ? -1 : S.k ? S.k.i : (link ? link.block : -1) }, extra || {}));
    try {
      if (navigator.sendBeacon && navigator.sendBeacon(API + '/v1/city/web', new Blob([body], { type: 'text/plain' }))) return;
      fetch(API + '/v1/city/web', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body, keepalive: true }).catch(() => null);
    } catch (e) { /* offline: not counted */ }
  }

  // ---------------- install ----------------
  function playUrl() {
    const L = window.TzLink;
    return calle ? L.store('par', { code: calle, hl: lang }) : link ? L.store('calle', { c: link.city, b: link.block, hl: lang }) : L.store('ciudad', { hl: lang });
  }
  function install() {
    count('install');
    setTimeout(() => { location.href = playUrl(); }, 60);
  }
  function shareUrl() {
    const k = S.k;
    return 'https://cesio.es/teselo/r/' + (/^[a-z]+$/.test(S.city) ? S.city + '/' : '') + '?city=' + encodeURIComponent(S.city) + '&block=' + (k ? k.i : (link ? link.block : 0));
  }
  function share() {
    count('share');
    const text = T('Juega contra mí en Teselo, un puzle de bloques gratis. La partida es en ' + cityName() + '.', 'Play against me in Teselo, a free block puzzle game. The match is in ' + cityName() + '.',
      'Jogue contra mim no Teselo, um quebra-cabeça de blocos grátis. A partida é em ' + cityName() + '.');
    const url = shareUrl();
    if (navigator.share) { navigator.share({ title: 'Teselo', text, url }).catch(() => null); return; }
    const done = () => toast(T('Enlace copiado', 'Link copied', 'Link copiado'));
    try { navigator.clipboard.writeText(text + ' ' + url).then(done, () => prompt('', url)); } catch (e) { prompt('', url); }
  }

  // ---------------- the card (one DOM sheet over the frame) ----------------
  const card = $('card'), cardIn = $('card-in');
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
  function btn(label, cls, fn) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'h-btn ' + (cls || '');
    b.innerHTML = label;
    b.addEventListener('click', fn);
    return b;
  }
  function playBadge() {
    const a = document.createElement('a');
    a.className = 'h-play';
    a.href = playUrl();
    a.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 2.5v19l10.2-9.5z" fill="#34a853"/><path d="M4 2.5l10.2 9.5 3.3-3.1L5.3 2z" fill="#4285f4"/>' +
      '<path d="M4 21.5l10.2-9.5 3.3 3.1-12.2 6.9z" fill="#ea4335"/><path d="M17.5 8.9l3.4 1.9c.9.5.9 1.9 0 2.4l-3.4 1.9-3.3-3.1z" fill="#fbbc04"/></svg>' +
      '<span><small>' + T('Gratis en', 'Free on', 'Grátis no') + '</small>Google Play</span>';
    a.addEventListener('click', (e) => { e.preventDefault(); install(); });
    return a;
  }
  // three links of their own, never one line of text; the credit of the map stays
  function legalRow() {
    const p = document.createElement('p');
    p.className = 'h-legal';
    p.innerHTML = '<a href="../privacy.html">' + T('Privacidad', 'Privacy', 'Privacidade') + '</a><a href="https://www.openstreetmap.org/copyright">' + T('Mapa', 'Map', 'Mapa') + ' © OpenStreetMap</a><a href="../../">Cesio</a>';
    return p;
  }
  // one single way to Google Play on the screen: the bar's goes while the sheet has its own
  function oneStore(box) { $('h-get').classList.toggle('h-off', !!box && !!box.querySelector('.h-play, .h-store')); }
  // under a sheet of this page the map keeps its own «Jugar» out of sight: one button, not two
  function mapButton(on) {
    const f = $('f');
    try { const b = f && f.contentDocument && f.contentDocument.getElementById('bot'); if (b) b.style.visibility = on ? '' : 'hidden'; } catch (e) { /* the map is not here yet */ }
  }
  function show(name, html, buttons) {
    S.shown = name;
    mapButton(false);
    cardIn.innerHTML = html;
    const row = document.createElement('div');
    row.className = 'h-row';
    for (const b of buttons) if (b) row.appendChild(b);
    cardIn.appendChild(row);
    cardIn.appendChild(legalRow());
    oneStore(cardIn);
    card.classList.add('on');
    card.setAttribute('aria-hidden', 'false');
  }
  function hide() {
    S.shown = '';
    mapButton(true);
    oneStore(null);
    card.classList.remove('on');
    card.setAttribute('aria-hidden', 'true');
  }
  let toastT = 0;
  function toast(text) {
    const t = $('h-toast');
    t.textContent = text;
    t.classList.add('on');
    clearTimeout(toastT);
    toastT = setTimeout(() => t.classList.remove('on'), 2200);
  }
  function emblem(id) {
    return id ? '<img class="h-emb" src="app/art/emblem/' + esc(id) + '.webp" alt="" onerror="this.remove()">' : '';
  }
  function cityName() {
    const M = S.M;
    try { if (M && M.cities && S.city) return M.cities.name(S.city); } catch (e) { /* the frame's list */ }
    return S.city ? S.city.charAt(0).toUpperCase() + S.city.slice(1) : '';
  }
  function blockName(k) {
    if (k && k.names && k.names[0]) return k.names[0];
    if (S.owner && S.owner.name) return S.owner.name;
    return T('Zona ', 'Area ', 'Zona ') + ((k ? k.i : (link ? link.block : 0)) + 1);
  }
  function ownerLine() {
    const o = S.owner;
    if (!o && !S.pub && !S.ready) return '';   // not known yet: never say «nobody» before the server answered
    if (!o) return T('Juegas contra el ordenador.', 'You play against the computer.', 'Você joga contra o computador.');
    const fl = o.floors ? T(' (' + o.floors + (o.floors === 1 ? ' planta)' : ' plantas)'), ' (' + o.floors + (o.floors === 1 ? ' floor)' : ' floors)'), ' (' + o.floors + (o.floors === 1 ? ' andar)' : ' andares)')) : '';
    if (o.kind === 'guardian') return T('Juegas contra el ordenador', 'You play against the computer', 'Você joga contra o computador') + fl;
    return T('Juegas contra el robot de ', 'You play against the robot of ', 'Você joga contra o robô de ') + '<b style="color:' + esc(o.color || '#333') + '">' + esc(o.nick) + '</b>' + fl;
  }
  // «Jugar» can be pressed from the first moment: before the map is here the touch is remembered, and the match begins by itself
  function playButton() {
    const waits = S.want && !S.ready;
    return btn(waits ? T('Cargando el mapa…', 'Loading the map…', 'Carregando o mapa…') : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.2v15.6a1 1 0 0 0 1.5.8l12.4-7.8a1 1 0 0 0 0-1.6L8.5 3.4A1 1 0 0 0 7 4.2z"/></svg>' + T('Jugar', 'Play', 'Jogar'),
      'h-go' + (waits ? ' h-wait' : ''), () => go());
  }
  function introLink() {
    const html = emblem(S.city) + '<h1>' + T('Te han retado a Teselo', 'You have been challenged at Teselo', 'Você foi desafiado no Teselo') + '</h1>' +
      '<p class="h-big">' + esc(blockName(S.k)) + ', ' + esc(cityName()) + '</p>' +
      '<p>' + ownerLine() + '</p>' +
      '<p class="h-mini">' + T('Partida por turnos: coloca piezas y completa filas para ganar las casillas de tu rival.',
        'A turn-by-turn match: place pieces and complete rows to win your rival\'s squares.',
        'Partida por turnos: coloque peças e complete filas para ganhar as casas do rival.') + '</p>';
    show('intro', html, [playButton()]);
  }
  function introSample() {
    const html = emblem(S.city) + '<h1>' + T('Puzle de bloques en el mapa de tu ciudad', 'Block puzzle on the map of your city', 'Quebra-cabeça de blocos no mapa da sua cidade') + '</h1>' +
      '<p class="h-big">' + esc(cityName()) + '</p>' +
      '<p>' + T('Partida por turnos: coloca piezas y completa filas para ganar las casillas de tu rival.',
        'A turn-by-turn match: place pieces and complete rows to win your rival\'s squares.',
        'Partida por turnos: coloque peças e complete filas para ganhar as casas do rival.') + '</p>';
    show('intro', html, [playButton()]);
  }
  function intro() { if (link && (S.k || !S.ready)) introLink(); else introSample(); }
  function otherOrMap() {
    return S.duels < MAX_DUELS ? btn(T('Seguir jugando', 'Keep playing', 'Continuar jogando'), 'h-w', hide) : null;
  }
  function wonCard() {
    const l = S.last || {};
    const html = '<img class="h-hero" src="app/art/hero/trophy.webp" alt="" onerror="this.remove()">' +
      '<h1>' + T('¡Has ganado!', 'You won!', 'Você ganhou!') + '</h1>' +
      '<p class="h-big">' + esc(blockName(l.k)) + ', ' + esc(cityName()) + '</p>' +
      '<p class="h-score"><b>' + (l.me | 0) + '</b><span>' + T('a', 'to', 'a') + '</span><b>' + (l.rv | 0) + '</b></p>' +
      '<p>' + T('Instala Teselo para jugar en todo el mapa de tu ciudad.', 'Install Teselo to play on the whole map of your city.', 'Instale o Teselo para jogar em todo o mapa da sua cidade.') + '</p>';
    show('won', html, [playBadge(), btn(T('Retar a un amigo', 'Challenge a friend', 'Desafiar um amigo'), 'h-w', share), otherOrMap(), webOnly()]);
  }
  function lostCard() {
    const l = S.last || {};
    const html = '<h1>' + T('Has perdido', 'You lost', 'Você perdeu') + '</h1>' +
      '<p class="h-score"><b>' + (l.me | 0) + '</b><span>' + T('a', 'to', 'a') + '</span><b>' + (l.rv | 0) + '</b></p>' +
      '<p>' + T('Instala Teselo para jugar en todo el mapa de tu ciudad.', 'Install Teselo to play on the whole map of your city.', 'Instale o Teselo para jogar em todo o mapa da sua cidade.') + '</p>';
    show('lost', html, [S.duels < MAX_DUELS ? btn(T('Revancha', 'Rematch', 'Revanche'), 'h-go', () => { hide(); duelOn(l.k); }) : null, playBadge(), webOnly()]);
  }
  function installCard(why) {
    const html = emblem(S.city) + '<h1>' + T('Instala Teselo gratis', 'Install Teselo for free', 'Instale o Teselo grátis') + '</h1>' +
      '<p>' + (why || T('En la app puedes jugar en todo el mapa de tu ciudad.',
        'In the app you can play on the whole map of your city.',
        'No app você pode jogar em todo o mapa da sua cidade.')) + '</p>';
    show('install', html, [playBadge(), btn(T('Volver al mapa', 'Back to the map', 'Voltar ao mapa'), 'h-w', hide), webOnly()]);
  }
  // iPhone / desktop: no Play; the full game also runs in the browser
  function webOnly() {
    if (ANDROID) return null;
    const a = document.createElement('a');
    a.className = 'h-btn h-w h-web';
    a.href = '../';
    a.textContent = IOS ? T('Jugar en el navegador', 'Play in the browser', 'Jogar no navegador') : T('Jugar en el ordenador', 'Play on this computer', 'Jogar no computador');
    return a;
  }

  // ---------------- duels ----------------
  function blockOf(i) {
    const M = S.M;
    return M && M.play ? M.play.find((k) => k.i === i) || null : null;
  }
  function duelOn(k) {
    const M = S.M;
    if (!M || !k || !M.duelAt) return;
    if (S.duels >= MAX_DUELS) { installCard(); return; }
    if (M.sheetOpen && M.sheetOpen() && M.closeSheet) M.closeSheet();   // the frame's own pop-ups (the daily chest) stay out of the duel
    M.duelAt(k);
  }
  function go() {
    if (!S.ready) { S.want = true; intro(); return; }
    hide();
    duelOn(S.k || (S.M.nearestFree ? S.M.nearestFree(S.M.ctr[0], S.M.ctr[1]) : null));
  }
  function hook(M) {
    // every duel start passes here (the map's tap, «Jugar», the attack sheet): the 4th one asks for the app
    const D = M.duel, start = D.start;
    D.start = function (k, opp) {
      if (S.duels >= MAX_DUELS) { installCard(T('Has jugado ' + MAX_DUELS + ' partidas. Para seguir jugando, instala Teselo.',
        'You have played ' + MAX_DUELS + ' matches. To keep playing, install Teselo.',
        'Você jogou ' + MAX_DUELS + ' partidas. Para continuar, instale o Teselo.')); return undefined; }
      // the visitor's first duel against the grey machine is the game's own first duel (the hand, a slower rival, no genes)
      if (S.duels === 0 && opp && opp.kind === 'grey' && !opp.boss) opp.ftue = true;
      return start.call(this, k, opp);
    };
    M.on('duel:start', (e) => { S.duels++; S.k = e.k || S.k; count('play'); });
    M.on('duel:end', (e) => {
      S.last = { k: e.k, me: e.me, rv: e.rv, won: e.won };
      if (e.won) S.wins++;
      count(e.won ? 'win' : 'lose', { me: e.me | 0, rv: e.rv | 0 });
      // a win: the frame's own win sheet shows first (score, coins), then this card asks to install to keep the block;
      // «Otro duelo» / «Seguir» hides it over the frame's sheet (its street run «Siguiente» still works)
      if (e.won) setTimeout(wonCard, 1800);
    });
    // a loss: once the player left the frame's loss sheet
    M.on('duel:done', (e) => { if (!e.won && !S.shown) setTimeout(lostCard, 200); });
    M.on('city:loaded', (e) => { S.city = e.id; });
  }

  // ---------------- the web bridge the frame sees (game-blocks/src/game/ui.js TzCity has the full one) ----------------
  function get(path, body) {
    const p = new URLSearchParams();
    for (const k of Object.keys(body || {})) if (body[k] != null) p.set(k, body[k]);
    p.set('game', 'teselo');
    return fetch(API + path + (path.indexOf('?') < 0 ? '?' : '&') + p.toString()).then((r) => {
      if (!r.ok) { const e = new Error('http ' + r.status); e.status = r.status; throw e; }
      return r.json();
    });
  }
  window.TzCity = {
    lang, api: API, web: true,
    call(method, path, body) {
      if (String(method).toUpperCase() !== 'GET' || !READS.test(String(path))) {
        const e = new Error('web: read only'); e.status = 403;   // the web never writes: world.js drops a 4xx write
        return Promise.reject(e);
      }
      return get(String(path), body);
    },
    me() { return null; },
    takeLink() { return null; },   // the page starts the challenged duel itself (go)
    after() { return Promise.resolve(false); },
    interstitial() { return Promise.resolve(false); },
    notifyOptIn() { return Promise.resolve(false); },
    rewardedState() { return 'off'; },
    ads() { return { noAds: true, instant: false, noConsent: false }; },
    cfg(key, def) { return def; },
    live() { return {}; },
    track() { /* counted by this page */ },
    sfx() { /* the game's sounds live in the app */ },
    badge() { /* no Inicio here */ },
    error(where, e) { try { console.error('[city] ' + where, e); } catch (x) { /* no console */ } },
    shop() { installCard(T('La tienda de Teselo solo está en la app.', 'The Teselo shop is only in the app.', 'A loja do Teselo só está no app.')); },
    share(text) { share(text); },
    open() { /* already open */ },
    close() { installCard(); },
  };

  // ---------------- the frame's save: a link starts on its city, the game's first-open tour is skipped (this page guides) ----------------
  function seedSave() {
    let s = null;
    try { s = JSON.parse(localStorage.getItem('tz_city2') || 'null'); } catch (e) { s = null; }
    if (!s || typeof s !== 'object') s = {};
    s.ftue = { step: 'done' };
    if (link || cityOnly) s.city = link ? link.city : cityOnly;
    try { localStorage.setItem('tz_city2', JSON.stringify(s)); } catch (e) { /* private mode: the frame starts fresh */ }
  }
  function frameReady(M) {
    if (S.ready) return;
    S.ready = true;
    S.M = M;
    S.city = (M.sv && M.sv.city) || S.city;
    if (!link) count('open');   // the sample: counted once the visitor's city is known
    $('h-get').href = playUrl();
    if (link && S.city === link.city) S.k = blockOf(link.block);
    // the frame's fresh map (world.js) is the truth about who holds the block now
    const e = S.k && M.world && M.world.ownerOf ? M.world.ownerOf(S.k) : null;
    if (e) S.owner = { nick: e.nick, color: e.color, floors: e.floors | 0, name: e.name, kind: e.kind, lvl: e.robot ? e.robot.lvl : 1 };
    else if (S.k && M.world && M.world.owners && Object.keys(M.world.owners).length) S.owner = null;
    if (link && !S.k) toast(T('Ese lugar ya no está en el mapa. Juega en otro.', 'That place is no longer on the map. Play in another one.', 'Esse lugar não está mais no mapa. Jogue em outro.'));
    if (S.want) { S.want = false; go(); return; }
    if (S.shown === 'intro' || !S.shown) intro();
  }
  function watch(f) {
    let tries = 0;
    const iv = setInterval(() => {
      let M = null;
      try { M = f.contentWindow.M; } catch (e) { M = null; }
      if (M && M.duel && M.duel.start && !M.__web) { M.__web = 1; hook(M); }
      if (M && M.C && M.play && M.play.length) {
        // the map of owners: wait for the first sync (or 2.5 s) so the duel is against the block's real holder
        clearInterval(iv);
        let done = false;
        const fin = () => { if (!done) { done = true; frameReady(M); } };
        if (link && M.on) M.on('world:sync', fin);
        setTimeout(fin, link ? 2500 : 0);
      } else if (++tries > 300) {   // 30 s
        clearInterval(iv);
        installCard(T('No se ha podido cargar el mapa de la ciudad. Prueba en la app.', 'The city map could not load. Try the app.', 'Não foi possível carregar o mapa da cidade. Tente no app.'));
      }
    }, 100);
  }
  function loadPublic() {
    if (!link) return;
    get('/v1/city/public', { city: link.city, block: link.block }).then((j) => {
      S.pub = true;
      if (!S.ready || !S.owner) S.owner = j && j.owner ? j.owner : null;
      if (S.shown === 'intro') intro();
    }, () => { S.pub = true; if (S.shown === 'intro') intro(); });
  }

  // ---------------- 1.9.0: a player's street first (F3), and the invitation to build a block together (F2) ----------------
  function page(title, text, buttons) {
    $('c-t').textContent = title;
    $('c-p').textContent = text;
    $('c-p').hidden = !text;
    $('c-b').replaceChildren(...buttons.filter(Boolean), legalRow());
    oneStore($('c-b'));
    $('calle').hidden = false;
  }
  function small(label, fn) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'c-line'; b.textContent = label;
    b.addEventListener('click', fn);
    return b;
  }
  const noPic = (e) => { $('c-pic').replaceChildren(); try { console.error('[calle]', e); } catch (x) { /* no console */ } };   // the words and the button stay
  // the owner's last blocks, as they look; the challenge stays one tap away
  function streetPage(j) {
    S.street = true;
    const list = j.blocks.map((x) => ({ c: x.city, b: x.block, n: x.n, f: (x.look || {}).f || {}, d: (x.look || {}).d || {}, r: (x.look || {}).r || {} })), at = Math.max(0, list.findIndex((e) => e.c === link.city && e.b === link.block));
    const own = T('La calle de ' + (j.nick || 'un jugador'), (j.nick ? j.nick + '’s' : 'A player’s') + ' street', 'A rua de ' + (j.nick || 'um jogador')), rule = T('Cada nivel ganado en Teselo levanta un edificio de una calle real.', 'Every level won in Teselo raises a building on a real street.', 'Cada nível vencido no Teselo ergue um prédio de uma rua real.');
    const go = btn(T('Haz la tuya', 'Make yours', 'Faça a sua'), 'h-go' + (ANDROID ? ' h-store' : ''), () => { if (ANDROID) { install(); return; } count('install'); location.href = '../'; });
    page(own, rule, [go, ANDROID ? null : playBadge(), small(T('Jugar una partida contra ' + (j.nick || 'su robot'), 'Play a match against ' + (j.nick || 'their robot'), 'Jogar uma partida contra ' + (j.nick || 'o robô')), () => { S.street = false; $('calle').hidden = true; challenge(); })]);
    window.WebCalle.blocks($('c-pic'), list, at).then((r) => r.on((i) => { const n = r.name(i); $('c-p').textContent = (n ? n + '. ' : '') + rule; })).catch(noPic);
  }
  function twoPage(j) {
    const n = (j && j.nick) || '', gone = !!(j && j.gone);
    const web = () => { count('install'); location.href = '../?calle=' + calle; };
    if (gone) {
      page(j.late ? T('Esta invitación ha caducado', 'This invitation has expired', 'Este convite expirou') : T('Esta invitación ya se ha usado', 'This invitation has already been used', 'Este convite já foi usado'),
        T('En Teselo puedes construir tu propia calle e invitar a quien quieras.', 'In Teselo you can build your own street and invite anyone.', 'No Teselo você pode construir a sua rua e convidar quem quiser.'), [playBadge(), webOnly()]);
      return;
    }
    const title = T((n || 'Alguien') + ' quiere construir una manzana contigo', (n || 'Someone') + ' wants to build a block with you', (n || 'Alguém') + ' quer construir um quarteirão com você');
    const go = btn(esc(n ? T('Construir con ' + n, 'Build with ' + n, 'Construir com ' + n) : T('Construir', 'Build', 'Construir')), 'h-go' + (ANDROID ? ' h-store' : ''), ANDROID ? install : web);
    // the game is there already, and this page opened all the same (a browser inside another app)
    const have = ANDROID ? small(T('Ya tengo Teselo', 'I already have Teselo', 'Já tenho o Teselo'), () => { location.href = 'intent://cesio.es/teselo/r/?calle=' + calle + '#Intent;scheme=https;package=' + PKG + ';S.browser_fallback_url=' + encodeURIComponent(playUrl()) + ';end'; }) : null;
    page(title, T('Teselo es un puzle de bloques gratis. Cada nivel que gane uno de los dos levanta una casa.', 'Teselo is a free block puzzle. Each level either of you wins raises a house.', 'Teselo é um quebra-cabeça de blocos grátis. Cada nível que um de vocês vencer ergue uma casa.'), [go, have, ANDROID ? null : playBadge()]);
    if (j) window.WebCalle.blocks($('c-pic'), [{ c: j.city, b: j.block, n: j.need, who: j.seq }], 0).catch(noPic);
  }
  const soon = (p, ms) => Promise.race([p, new Promise((ok) => { setTimeout(() => ok(null), ms); })]).catch(() => null);
  function start() {
    if (calle) { count('open'); soon(get('/v1/city/pair/see', { code: calle }), 9000).then(twoPage); return; }
    if (!link) { challenge(); return; }
    count('open');
    soon(get('/v1/city/street/see', { city: link.city, block: link.block }), 2500).then((j) => { if (j && j.blocks && j.blocks.length) streetPage(j); else challenge(); });
  }
  function boot() {
    $('h-get').addEventListener('click', (e) => { e.preventDefault(); install(); });
    $('h-get').href = playUrl();
    $('h-get-t').textContent = T('Instalar gratis', 'Get it free', 'Instalar grátis');
    document.title = T('Teselo, puzle de bloques en el mapa de tu ciudad', 'Teselo, a block puzzle on the map of your city', 'Teselo, quebra-cabeça de blocos no mapa da sua cidade');
    card.addEventListener('click', (e) => { if (e.target === card && S.shown === 'intro') go(); });   // a touch on the map behind the sheet is «Jugar» too
    start();
  }
  // the duel of the link, or a sample one
  function challenge() {
    seedSave();
    intro();
    loadPublic();
    const f = document.createElement('iframe');
    f.id = 'f';
    f.className = 'h-frame';
    f.title = 'Teselo';
    f.src = 'app/index.html';
    ptTexts(() => {
      $('stage').appendChild(f);
      watch(f);
    });
  }
  // Portuguese: the frame reads its texts from the parent's GamekitLang, as in the app (lang/ = a copy of meta/lang.js and the
  // game's dictionaries). Only a Portuguese visitor loads them; if one fails the frame opens in Spanish, never blank
  function ptTexts(then) {
    if (lang !== 'pt') { then(); return; }
    const files = ['lang.js', 'pt.js', 'pt-shell.js', 'pt-city.js'];
    const next = () => {
      const name = files.shift();
      if (!name) {
        if (window.GamekitLang && window.GamekitLang.use) window.GamekitLang.use('pt');
        then();
        return;
      }
      const s = document.createElement('script');
      s.src = 'lang/' + name;
      s.onload = next;
      s.onerror = next;
      document.head.appendChild(s);
    };
    next();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
