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
  const S = { pub: false, duels: 0, wins: 0, last: null, ready: false, M: null, k: null, city: link ? link.city : '', owner: null, web: null, shown: '' };

  // ---------------- counters (no ids, no cookies: city_public.py) ----------------
  function count(ev, extra) {
    const body = JSON.stringify(Object.assign({ ev, city: S.city || 'none', block: S.k ? S.k.i : (link ? link.block : -1) }, extra || {}));
    try {
      if (navigator.sendBeacon && navigator.sendBeacon(API + '/v1/city/web', new Blob([body], { type: 'text/plain' }))) return;
      fetch(API + '/v1/city/web', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body, keepalive: true }).catch(() => null);
    } catch (e) { /* offline: not counted */ }
  }

  // ---------------- install ----------------
  function playUrl() {
    const ref = link ? 'utm_source=challenge&utm_medium=web&utm_campaign=city&utm_content=' + link.city + '-' + link.block
      : 'utm_source=challenge&utm_medium=web&utm_campaign=city_sample&utm_content=' + (S.city || 'none');
    return 'https://play.google.com/store/apps/details?id=' + PKG + '&referrer=' + encodeURIComponent(ref) + '&hl=' + lang;
  }
  function install() {
    count('install');
    setTimeout(() => { location.href = playUrl(); }, 60);
  }
  function shareUrl() {
    const k = S.k;
    return 'https://cesio.es/teselo/r/?city=' + encodeURIComponent(S.city) + '&block=' + (k ? k.i : (link ? link.block : 0));
  }
  function share() {
    count('share');
    const text = T('¿Me ganas esta manzana de ' + cityName() + ' en Teselo?', 'Can you win this block of ' + cityName() + ' in Teselo?',
      'Consegue tomar este quarteirão de ' + cityName() + ' no Teselo?');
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
  function show(name, html, buttons) {
    S.shown = name;
    cardIn.innerHTML = html;
    const row = document.createElement('div');
    row.className = 'h-row';
    for (const b of buttons) if (b) row.appendChild(b);
    cardIn.appendChild(row);
    const legal = document.createElement('p');
    legal.className = 'h-legal';
    legal.innerHTML = '<a href="../privacy.html">' + T('Privacidad', 'Privacy', 'Privacidade') + '</a> · ' + T('Mapa', 'Map', 'Mapa') + ' © OpenStreetMap · Cesio';
    cardIn.appendChild(legal);
    card.classList.add('on');
    card.setAttribute('aria-hidden', 'false');
  }
  function hide() {
    S.shown = '';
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
    return T('Manzana ', 'Block ', 'Quarteirão ') + ((k ? k.i : (link ? link.block : 0)) + 1);
  }
  function ownerLine() {
    const o = S.owner;
    if (!o && !S.pub && !S.ready) return '';   // not known yet: never say «nobody» before the server answered
    if (!o) return T('Nadie la tiene todavía. La defiende la máquina.', 'Nobody holds it yet. The machine defends it.', 'Ainda não tem dono. A máquina o defende.');
    const fl = o.floors ? T(' · ' + o.floors + (o.floors === 1 ? ' planta' : ' plantas'), ' · ' + o.floors + (o.floors === 1 ? ' floor' : ' floors'), ' · ' + o.floors + (o.floors === 1 ? ' andar' : ' andares')) : '';
    if (o.kind === 'guardian') return T('La defiende el guardián de la ciudad', 'The city guardian defends it', 'Defendido pelo guardião da cidade') + fl;
    return T('La defiende el robot de ', 'Defended by the robot of ', 'Defendido pelo robô de ') + '<b style="color:' + esc(o.color || '#333') + '">' + esc(o.nick) + '</b>' + fl;
  }
  function webLine() {
    const w = S.web;
    if (!w || !(w.plays > 0)) return '';
    const best = w.best > 0 ? T(' · récord de hoy: ', ' · today\'s best: ', ' · recorde de hoje: ') + w.best : '';
    return '<p class="h-mini">' + T(w.plays + (w.plays === 1 ? ' duelo hoy en ' : ' duelos hoy en ') + esc(cityName()) + ' desde la web',
      w.plays + (w.plays === 1 ? ' duel today in ' : ' duels today in ') + esc(cityName()) + ' from the web',
      w.plays + (w.plays === 1 ? ' duelo hoje em ' : ' duelos hoje em ') + esc(cityName()) + ' pela web') + best + '</p>';
  }
  function introLink() {
    const html = emblem(S.city) + '<h1>' + T('Te han retado', 'You have been challenged', 'Você foi desafiado') + '</h1>' +
      '<p class="h-big">' + esc(blockName(S.k)) + ' · ' + esc(cityName()) + '</p>' +
      '<p>' + ownerLine() + '</p>' + webLine() +
      '<p class="h-mini">' + T('Un duelo de 60 segundos sobre la manzana real. Coloca piezas y cubre más casillas que el rival.',
        'A 60-second duel on the real block. Place pieces and cover more squares than your rival.',
        'Um duelo de 60 segundos no quarteirão real. Coloque peças e cubra mais casas que o rival.') + '</p>';
    show('intro', html, [btn(S.ready ? T('Jugar el duelo', 'Play the duel', 'Jogar o duelo') : T('Cargando la ciudad…', 'Loading the city…', 'Carregando a cidade…'), 'h-go' + (S.ready ? '' : ' h-wait'), () => go())]);
  }
  function introSample() {
    const html = emblem(S.city) + '<h1>' + T('Tu ciudad real es el tablero', 'Your real city is the board', 'Sua cidade real é o tabuleiro') + '</h1>' +
      '<p class="h-big">' + esc(cityName()) + '</p>' +
      '<p>' + T('Cada manzana de la ciudad es un duelo de 60 segundos. Gánalas, construye plantas y tu robot las defiende de noche.',
        'Every block of the city is a 60-second duel. Win them, build floors, and your robot defends them at night.',
        'Cada quarteirão da cidade é um duelo de 60 segundos. Conquiste, construa andares e seu robô os defende à noite.') + '</p>';
    show('intro', html, [btn(S.ready ? T('Jugar un duelo', 'Play a duel', 'Jogar um duelo') : T('Cargando la ciudad…', 'Loading the city…', 'Carregando a cidade…'), 'h-go' + (S.ready ? '' : ' h-wait'), () => go()), playBadge()]);
  }
  function intro() { if (link && (S.k || !S.ready)) introLink(); else introSample(); }
  function otherOrMap() {
    return S.duels < MAX_DUELS ? btn(T('Seguir jugando', 'Keep playing', 'Continuar jogando'), 'h-w', hide) : null;
  }
  function wonCard() {
    const l = S.last || {};
    const html = '<img class="h-hero" src="app/art/hero/trophy.webp" alt="" onerror="this.remove()">' +
      '<h1>' + T('¡Manzana ganada!', 'Block won!', 'Quarteirão conquistado!') + '</h1>' +
      '<p class="h-big">' + esc(blockName(l.k)) + ' · ' + esc(cityName()) + '</p>' +
      '<p class="h-score"><b>' + (l.me | 0) + '</b><span>' + T('a', 'to', 'a') + '</span><b>' + (l.rv | 0) + '</b></p>' +
      '<p>' + T('Instala Teselo para quedarte la manzana: tu robot la defenderá esta noche.', 'Install Teselo to keep the block: your robot will defend it tonight.', 'Instale o Teselo para ficar com o quarteirão: seu robô vai defendê-lo esta noite.') + '</p>' +
      '<p class="h-mini">' + T('Marca a batir: ', 'Score to beat: ', 'Placar a bater: ') + (l.me | 0) + '</p>';
    show('won', html, [playBadge(), btn(T('Retar a alguien', 'Dare someone', 'Desafiar alguém'), 'h-w', share), otherOrMap(), webOnly()]);
  }
  function lostCard() {
    const l = S.last || {};
    const html = '<h1>' + T('Casi', 'So close', 'Quase') + '</h1>' +
      '<p class="h-score"><b>' + (l.me | 0) + '</b><span>' + T('a', 'to', 'a') + '</span><b>' + (l.rv | 0) + '</b></p>' +
      '<p>' + T('En la app tu propio robot aprende cómo juegas y te ayuda a recuperarla.', 'In the app your own robot learns how you play and helps you win it back.', 'No app, seu próprio robô aprende como você joga e ajuda a recuperá-lo.') + '</p>';
    show('lost', html, [S.duels < MAX_DUELS ? btn(T('Revancha', 'Rematch', 'Revanche'), 'h-go', () => { hide(); duelOn(l.k); }) : null, playBadge(), webOnly()]);
  }
  function installCard(why) {
    const html = emblem(S.city) + '<h1>' + T('Sigue en la app', 'Keep going in the app', 'Continue no app') + '</h1>' +
      '<p>' + (why || T('Toda la ciudad, tus manzanas, plantas y tu robot que pelea de noche, gratis en Android.',
        'The whole city, your blocks, floors and your robot that fights at night, free on Android.',
        'A cidade inteira, seus quarteirões, andares e seu robô que luta à noite, grátis no Android.')) + '</p>';
    show('install', html, [playBadge(), btn(T('Seguir mirando', 'Keep looking', 'Continuar olhando'), 'h-w', hide), webOnly()]);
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
    if (!S.ready) return;
    hide();
    duelOn(S.k || (S.M.nearestFree ? S.M.nearestFree(S.M.ctr[0], S.M.ctr[1]) : null));
  }
  function hook(M) {
    // every duel start passes here (the map's tap, «Jugar», the attack sheet): the 4th one asks for the app
    const D = M.duel, start = D.start;
    D.start = function (k, opp) {
      if (S.duels >= MAX_DUELS) { installCard(T('Has jugado ' + MAX_DUELS + ' duelos. Instala Teselo para seguir: es gratis.',
        'You played ' + MAX_DUELS + ' duels. Install Teselo to keep playing: it is free.',
        'Você jogou ' + MAX_DUELS + ' duelos. Instale o Teselo para continuar: é grátis.')); return undefined; }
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
    shop() { installCard(T('Las monedas y la tienda están en la app.', 'Coins and the shop are in the app.', 'As moedas e a loja estão no app.')); },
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
    if (link && !S.k) toast(T('Esa manzana ya no existe: juega otra', 'That block is gone: play another', 'Esse quarteirão não existe mais: jogue outro'));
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
        installCard(T('La ciudad no ha podido cargar aquí. En la app va mejor.', 'The city could not load here. It runs better in the app.', 'A cidade não carregou aqui. No app funciona melhor.'));
      }
    }, 100);
  }
  function loadPublic() {
    if (!link) return;
    get('/v1/city/public', { city: link.city, block: link.block }).then((j) => {
      S.pub = true;
      if (!S.ready || !S.owner) S.owner = j && j.owner ? j.owner : null;
      S.web = j && j.web ? j.web : null;
      if (S.shown === 'intro') intro();
    }, () => { S.pub = true; if (S.shown === 'intro') intro(); });
  }

  function boot() {
    $('h-get').addEventListener('click', (e) => { e.preventDefault(); install(); });
    $('h-get').href = playUrl();
    $('h-get-t').textContent = T('Instalar gratis', 'Get it free', 'Instalar grátis');
    seedSave();
    intro();
    loadPublic();
    if (link) count('open');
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
