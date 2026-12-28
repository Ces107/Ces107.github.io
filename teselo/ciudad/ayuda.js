// Teselo 1.9.0 L8 F1 «¿Lo ganas tú?»: a level somebody has lost, played by whoever opens the link (https://cesio.es/teselo/ayuda/?s=... or #...).
// The board is the game's (game/ask-board.js) and so are its rules (rules/<version>.js = core.js as it was when it was sent, tools/ask-rules-pack.js).
// WHAT GOES OUT: the number of the slip, the moves that win and the face that was touched, if any; and three counts with nothing about who (open, win,
// install). No cookie, nothing kept on the phone. A game that is lost is thrown away and nobody is told.
// NEVER AN ERROR: no server = the board is in the link and the answer goes back by link; a board that cannot be read = the words and the button.
(function () {
  'use strict';
  const API = 'https://gamekit-api.onrender.com', PKG = 'io.github.ces107.teselo', E = window.TzEnds, B = window.TzAskBoard, K = window.TzLink, doc = document, W = window.TzAskText(window.ASK_LANG || 'en'), WHO = window.TzAskText.WHO;
  const lang = window.ASK_LANG || 'en', T = (es, en, pt) => { if (lang === 'pt') return pt; return lang === 'es' ? es : en; };
  const $ = (id) => doc.getElementById(id), ANDROID = /Android/i.test(navigator.userAgent || ''), still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const what = K ? K.parse(location.href) : null;
  let A = null, d = null, game = null, board = null, lost = 0, moves = [], face = 0, sent = '';
  // our own browsers are not counted: ?nosotros=1 once on any page of cesio.es, ?nosotros=0 undoes it; nor is a page on any other host
  const OURS = (() => { try { const q = new URLSearchParams(location.search).get('nosotros'); if (q !== null) localStorage.setItem('adivina:nosotros', q === '0' ? '0' : '1'); } catch (e) { /* closed store */ }
    try { return location.hostname !== 'cesio.es' || localStorage.getItem('adivina:nosotros') === '1'; } catch (e) { return false; } })();
  function count(ev) {
    if (OURS) return;
    const body = JSON.stringify({ ev, city: 'ayuda', block: -1 });
    try { if (navigator.sendBeacon && navigator.sendBeacon(API + '/v1/city/web', new Blob([body], { type: 'text/plain' }))) return; } catch (e) { /* not counted */ }
  }
  function log(e) { try { console.warn('[ayuda]', e && e.message); } catch (x) { /* no console */ } }
  const el = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  const button = (cls, text, fn) => { const b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', fn); return b; };
  const asked = (path, body, ms) => E.wait(fetch(API + path, { method: body ? 'POST' : 'GET', credentials: 'omit', referrerPolicy: 'no-referrer', ...(body ? { headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(body) } : null) })
    .then((r) => { if (!r.ok) throw new Error('http ' + r.status); return r.json(); }), ms, () => { throw new Error('late'); }, 'ayuda_net');

  // ---------------- the words ----------------
  // the line over the board says the moves, and only before the first one that it can be won; the plate says what is still to do
  function told() {
    const n = game.movesLeft, p = game.goalProgress();
    $('say').textContent = moves.length ? W.left(n) : W.can(n);
    $('goal').hidden = p.have >= p.target;
    $('todo').textContent = W.todo(game);
  }

  // ---------------- to the store, or to the game ----------------
  const store = () => (K ? K.make('ayuda', { id: what && what.id }).store + '&hl=' + lang : 'https://play.google.com/store/apps/details?id=' + PKG);
  // the same level, or the same answer, in the game of whoever has it. (An intent has no # of its own for the text: ?t=)
  function inGame() {
    const it = what && (what.id ? '?s=' + what.id : '?t=' + what.text);
    return 'intent://cesio.es/teselo/ayuda/' + (it || '') + '#Intent;scheme=https;package=' + PKG + ';S.browser_fallback_url=' + encodeURIComponent(store()) + ';end';
  }
  function builds() {
    const go = el('a', 'go', T('Construir mi calle', 'Build my street', 'Construir minha rua')), have = el('a', 'quiet', T('Ya tengo Teselo', 'I already have Teselo', 'Já tenho o Teselo'));
    go.href = ANDROID ? store() : '../?utm_source=share&utm_campaign=ayuda';   // no Play Store on an iPhone: the game itself, in the browser
    have.href = inGame(); have.hidden = true;
    go.addEventListener('click', () => { count('install'); if (ANDROID) setTimeout(() => { have.hidden = false; }, 1200); });
    return [go, have];
  }
  const given = (t) => Promise.resolve(navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject(new Error('no clipboard'))).then(() => T('Enlace copiado. Pégalo en un mensaje.', 'Link copied. Paste it in a message.', 'Link copiado. Cole em uma mensagem.'), () => '');
  function send(t, b) {
    const done = (said) => { count('share'); if (said) b.textContent = said; };
    if (!navigator.share) { given(t).then(done); return; }
    E.share(navigator.share({ text: t }), 'ayuda').then(() => done(''), (e) => { if (e && e.name === 'AbortError') return; given(t).then(done); });
  }

  // ---------------- the end of a game ----------------
  function card(kids, words) {
    const c = $('end'), h = el('h2', '', words);
    h.id = 'endsay';
    c.replaceChildren(...kids(h));
    c.classList.add('in'); c.hidden = false;
    c.getBoundingClientRect();
    c.classList.remove('in');
    // the finished board stays whole over the sheet, as far as the screen lets it
    const r = $('board').getBoundingClientRect(), lift = game ? Math.min(r.top + Math.min(r.height, r.width) + 10 - (innerHeight - c.offsetHeight), r.top - 12) : 0;
    if (lift > 0) { $('say').style.visibility = 'hidden'; $('board').style.transform = 'translateY(' + -Math.round(lift) + 'px)'; }
    return h;
  }
  const close = () => { $('end').hidden = true; $('say').style.visibility = $('board').style.transform = ''; };
  // the house of that level, painted by the game; it is on its way while the board is played, and without it there are only the words
  let scene = null;
  const painter = () => { scene = scene || ['app/houses.js', 'game/city-names.js', 'game/facades.js', 'game/street.js', 'game/street-scene.js', 'game/gift-scene.js'].reduce((p, f) => p.then(() => E.file(f, 20000)), Promise.resolve()); return scene; };
  function house(box) {
    const G = window.TzGift, F = window.TzFacades;
    if (!G || !G.alone || !F) return;
    const f = G.FACES[(d.l * 7) % G.FACES.length], hue = d.l % 6;
    const put = (quiet) => { try { const c = G.alone(170, 150, f, hue); if (quiet) c.style.animation = 'none'; box.replaceChildren(c); } catch (e) { log(e); } };
    put(false);
    if (F.ready) F.ready(() => { if (box.isConnected) put(true); });   // its painted front has come
  }
  function faces(h, tell) {
    const row = el('div', 'who');
    WHO.forEach((id, i) => {
      const b = button('', '', () => { face = i + 1; row.querySelectorAll('button').forEach((x, k) => x.setAttribute('aria-pressed', String(k === i))); tell(); }), im = el('img');
      im.alt = ''; im.src = 'app/art/street/nb-' + id + '.webp';
      b.setAttribute('aria-pressed', 'false'); b.setAttribute('aria-label', W.face + ' ' + (i + 1));
      b.append(im); row.append(b);
    });
    return row;
  }
  function won() {
    count('win');
    const m = moves.slice(), box = el('div', 'house'), foot = builds(), by = button('go', W.answer, () => {
      const address = K.make('ayuda', { text: A.sayBack(d, m, face) }).url;
      send(W.iWon(d.l) + address, by);
    });
    let h = null, n = 0;
    // with a slip the answer goes by itself, and again with the face when one is touched; without it, or if the server does not take it, by link
    const link = () => { sent = 'link'; h.textContent = W.won; if (!by.isConnected) { foot[0].className = 'quiet'; foot[0].before(by); } };
    function tell() {
      if (!what.id || sent === 'link') { if (sent !== 'link') link(); return; }
      const my = ++n;
      asked('/v1/slip/' + what.id + '/answer', { a: { m, f: face } }, 12000).then(() => { sent = 'yes'; h.textContent = W.seen; }, (e) => { log(e); if (my === n && sent !== 'yes') link(); });
    }
    h = card((x) => [box, x, el('p', '', W.who), faces(x, tell), ...foot], W.won);
    painter().then(() => house(box), log);
    tell();
  }
  const again = (cls) => button(cls, W.again, () => { close(); begin(); });
  function failed() {
    lost++;
    if (lost < 3) { card((h) => [h, again('go')], game.movesLeft > 0 ? W.noFit : W.noMoves); return; }
    const on = button('quiet', W.pass, () => send(W.message(d.m) + ' ' + location.href, on));
    const foot = builds();
    card((h) => [h, foot[0], on, again('quiet'), foot[1]], W.hard);
  }

  // ---------------- the board ----------------
  function moved(res, i, r, c) {
    moves.push(i * 64 + r * 8 + c);
    $('how').style.visibility = 'hidden';   // its room stays: the board never moves under a finger
    told();
    if (!game.over) return;
    board.block(true);
    const g = game;
    setTimeout(() => { if (g === game) { if (g.won) won(); else failed(); } }, still ? 200 : 700);
  }
  function begin() {
    game = A.start(d); moves = [];
    told();
    if (board) { board.set(game); board.block(false); return; }
    const height = () => Math.max(300, innerHeight - ($('goal').getBoundingClientRect().bottom - $('say').getBoundingClientRect().top) - 142);   // under them: how to play, «Empezar otra vez»
    board = B.mount($('board'), { game, reduced: still, height, onMove: moved });
    window.ASK = { get game() { return game; }, board, d };   // for whoever looks at this page (coord/v190/loops/tools-n2)
    $('foot').replaceChildren(again('quiet'));
  }
  const rules = (v) => (window.TzAskRules && window.TzAskRules.V === v ? Promise.resolve() : E.file('rules/' + v + '.js', 20000)).then(() => { if (!window.TzAskRules || window.TzAskRules.V !== v) throw new Error('rules'); A = window.TzAskRules; });
  function bare(words) {   // nothing to play: the words and the button
    alone((h) => [h, ...builds()], words);
  }
  // a page without a board: a house of the game over the words
  function alone(kids, words) {
    $('ask').classList.add('bare');
    const box = el('div', 'house');
    d = d || { l: Number((/^a-(\d{1,4})-/.exec((what && what.text) || '') || [0, 33])[1]) };
    painter().then(() => house(box), log);
    return card((h) => [box, ...kids(h)], words);
  }
  function play(x) {
    d = x;
    return rules(d.v).then(() => {
      if (!A.open(d) || !B.can(A.start(d))) throw new Error('not a board');
      $('how').textContent = W.drag;
      $('how').hidden = false;
      begin();
      setTimeout(() => painter().catch(log), 1500);
    });
  }
  function start() {
    count('open');
    const back = what && what.text && /^a-(\d{1,4})-/.exec(what.text);
    if (back) {   // the answer, opened where the game is not
      const h = alone((x) => { const go = el('a', 'go', W.how); go.href = ANDROID ? inGame() : store(); return [x, go]; },
        W.helped(back[1]));
      return h;
    }
    $('say').textContent = W.ask;
    setTimeout(() => { if (!game && $('end').hidden) { $('how').style.visibility = ''; $('how').textContent = T('Un momento', 'One moment', 'Um momento'); $('how').hidden = false; } }, 2500);
    const gone = (e) => { log(e); bare(W.gone); };
    if (!what || what.kind !== 'ayuda') return gone(new Error('no link'));
    if (what.text) {
      const m = /^(\d{1,4})-(\d{1,4})-(\d{1,2})-([\w-]+)$/.exec(what.text);
      return m ? play({ v: +m[1], l: +m[2], m: +m[3], b: m[4] }).catch(gone) : gone(new Error('not a board'));
    }
    return asked('/v1/slip/' + what.id, null, 60000).then((r) => { if (r.k !== 'help') throw new Error('another kind'); return play(r.d); }).catch(gone);   // a server that was asleep takes half a minute
  }
  window.addEventListener('hashchange', () => location.reload());
  if (window.ASK_ART) B.art(window.ASK_ART);
  start();
})();
