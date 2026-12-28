// Teselo 1.9.0 L6 F3: the page of a house sent by link (https://cesio.es/teselo/r/casa/#...). Whoever opens it sees their own street from above
// and a house that comes down on it. Painted by the game's own files (game/gift-scene.js); published by products/tools/web_city.py.
// NOTHING HERE SAYS WHAT THE LINK HAS: it goes after the #, which no browser sends. What does go out: the file of a city (this same site), or
// the square of 200 m to draw, asked of the server with nothing about who asks (city_area.py keeps no address beside it), and four counts
// without a place (open, seen, install). No cookie, nothing kept on the phone.
// IT CAN BE ANSWERED HERE (1.9.0 L7 F1), without the game: a façade, a colour, a sentence (gift-scene.js answer), and the phone's own share sheet.
// The answer's link has no street: this page shows its house on a street of the reader's country, and the button takes it to the game of whoever
// sent the first one, the only phone that knows whom it is from. «share» counts it, without a place.
// NEVER AN ERROR: a broken link, a town that cannot be found, no connection: a street of the reader's own country, or the words and the button.
(function () {
  'use strict';
  const API = 'https://gamekit-api.onrender.com', PKG = 'io.github.ces107.teselo', G = window.TzGift, S = window.TzStreet, E = window.TzEnds, F = window.TzFacades;
  const lang = window.GIFT_LANG || 'en', T = (es, en, pt) => { if (lang === 'pt') return pt; return lang === 'es' ? es : en; };
  const ANDROID = /Android/i.test(navigator.userAgent || ''), host = document.getElementById('scene'), hello = document.getElementById('hello');
  const text = G ? G.parse(location.href) : '', gift = text ? G.unpack(text) : null;
  const backText = G && !text ? G.parseBack(location.href) : '', back = backText ? G.unpackBack(backText) : null, itself = text || backText;

  // our own browsers are not counted: ?nosotros=1 once on any page of cesio.es, ?nosotros=0 undoes it; nor is a page on any other host
  const OURS = (() => { try { const q = new URLSearchParams(location.search).get('nosotros'); if (q !== null) localStorage.setItem('adivina:nosotros', q === '0' ? '0' : '1'); } catch (e) { /* closed store */ }
    try { return location.hostname !== 'cesio.es' || localStorage.getItem('adivina:nosotros') === '1'; } catch (e) { return false; } })();
  function count(ev) {
    if (OURS) return;
    const body = JSON.stringify({ ev, city: 'casa', block: -1 });
    try { if (navigator.sendBeacon && navigator.sendBeacon(API + '/v1/city/web', new Blob([body], { type: 'text/plain' }))) return; } catch (e) { /* not counted */ }
  }
  function log(e) { try { console.warn('[casa]', e && e.message); } catch (x) { /* no console */ } }

  const HOW = T('Cada nivel ganado levanta una casa en una calle de verdad.', 'Every level you win raises a house on a real street.', 'Cada nível vencido ergue uma casa numa rua de verdade.');

  // ---------------- the maps ----------------
  const cities = {};
  function city(id) {
    if (!cities[id]) cities[id] = Promise.all([E.file('app/city/' + id + '.js', 20000), E.file('app/city/' + id + '.g.js', 20000).catch(() => null)]).then(() => {
      const C = (window.CITY_DATA || {})[id], ground = (window.CITY_GROUND || {})[id] || null;
      if (!C || !C.B || !C.K) throw new Error('no city');
      if (window.TzHouses) window.TzHouses.add(C, ground);
      return { C, G: ground };
    });
    return cities[id];
  }
  const asked = (path, body) => { const o = { method: body ? 'POST' : 'GET', credentials: 'omit', referrerPolicy: 'no-referrer' }; if (body) { o.headers = { 'Content-Type': 'text/plain' }; o.body = JSON.stringify(body); } return E.wait(fetch(API + path, o).then((r) => { if (!r.ok) throw new Error('refused ' + r.status); return r.json(); }), 25000, () => { throw new Error('late'); }, 'casa'); };
  function drawn(j) {
    if (!j || !j.B || !j.K) throw new Error('no map');
    if (window.TzHouses) window.TzHouses.add(j, j.h ? j : null);
    return { C: j, G: j.G || null };
  }
  // the square was drawn when the house was made; one drawn long ago may have to be made again: half a minute
  function square(sq, until) {
    return asked('/v1/area/map', { lat: Math.round((sq[0] + 0.5) * 20) / 1e4, lon: Math.round((sq[1] + 0.5) * 20) / 1e4 }).then((j) => {
      if (j.state === 'done') return drawn(j);
      if (j.state === 'small' || Date.now() > until) throw new Error('no map');
      return new Promise((ok) => { setTimeout(ok, 2500); }).then(() => square(sq, until));
    });
  }
  function place(o) {
    if (o.sq) return square(o.sq, Date.now() + 45000);
    return o.c[0] === 'g' && /\d$/.test(o.c) ? asked('/v1/city/data/' + o.c + '?v=2').then(drawn) : city(o.c);
  }
  // a street of the reader's own country, with a house on it: for a link that cannot be read
  function somewhere() {
    const like = back ? { f: back.f, h: back.h, s: 0 } : gift;
    let tz = '';
    try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) { tz = ''; }
    const id = S.rules.cityFor(S.rules.countryOf('', tz, navigator.language));
    return city(id).then((d) => {
      const names = window.TzCityNames && window.TzCityNames[id], where = names ? names[{ es: 1, en: 2, pt: 3 }[lang]] : '';
      if (back) return { d, o: G.any(d, id, like), says: T('Alguien te ha contestado', 'Someone wrote back', 'Alguém respondeu'), line: G.lineBack(back.s, lang) };
      return { d, o: G.any(d, id, like), says: gift ? T('Alguien ha hecho una casa para ti', 'Someone has made a house for you', 'Alguém fez uma casa para você') : G.elsewhere(null, where, lang), line: gift && G.elsewhere(gift, where, lang) === undefined ? undefined : HOW };
    });
  }

  // ---------------- the button ----------------
  // the town and the block go with the install only when it is one of the game's cities: a block is played there by anybody. A street of the
  // map never does
  function store(o, d) {
    const say = { hl: lang };
    if (gift && o && o.c && o.c === gift.c && /^[a-z]+$/.test(o.c)) {
      const n = G.find(d.C, o.x, o.y), b = n < 0 ? -1 : G.blockOf(d.C, n);
      if (b >= 0) Object.assign(say, { c: o.c, b, f: o.f, h: o.h });
    }
    return window.TzLink.store('casa', say);
  }
  // the answer: over the page, which waits as it is
  let page = null;
  const given = (t) => Promise.resolve(navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject(new Error('no clipboard'))).then(() => T('Enlace copiado. Pégalo en un mensaje.', 'Link copied. Paste it in a message.', 'Link copiado. Cole em uma mensagem.'), () => t);
  function send(address) {
    const t = T('Te he contestado con una casa: ', 'I answered you with a house: ', 'Respondi para você com uma casa: ') + address, sent = () => { count('share'); return true; };
    if (!navigator.share) return given(t).then((said) => { sent(); return said; });
    return E.share(navigator.share({ text: t }), 'casa_back').then(sent, (e) => { if (e && e.name === 'AbortError') { return false; } return given(t); });
  }
  function reply(build) {
    if (page) return;
    page = G.answer(document.getElementById('scene'), { lang, n: G.mark(text), send, oops: log, back: () => { page.close(); page = null; }, done: [build()] });
  }
  function buttons(shop) {
    if (gift) {
      const a = document.createElement('button'), rest = link(shop);
      a.type = 'button'; a.className = 'go'; a.textContent = T('Contestar con una casa', 'Answer with a house', 'Responder com uma casa');
      a.addEventListener('click', () => reply(() => link(shop)[0]));
      rest[0].className = 'more';
      return [a, ...rest];
    }
    return link(shop);
  }
  function link(shop) {
    const go = document.createElement('a'), have = document.createElement('a');
    go.className = 'go'; go.textContent = T('Construye el resto de la calle', 'Build the rest of the street', 'Construa o resto da rua');
    go.href = ANDROID ? shop : '../?utm_source=casa&utm_campaign=casa' + (itself ? '#casa=' + itself : '');   // no Play Store on an iPhone: the game itself, in the browser
    have.className = 'have'; have.hidden = true; have.textContent = T('Ya tengo Teselo', 'I already have Teselo', 'Já tenho o Teselo');
    have.href = 'intent://cesio.es/teselo/r/casa/' + (itself ? '?k=' + itself : '') + '#Intent;scheme=https;package=' + PKG + ';S.browser_fallback_url=' + encodeURIComponent(shop) + ';end';
    if (back) {   // its reader has the game: they sent the first house from it
      go.textContent = T('Ver la casa en Teselo', 'See the house in Teselo', 'Ver a casa no Teselo');
      if (ANDROID) go.href = have.href;
      return [go];
    }
    go.addEventListener('click', () => { count('install'); if (ANDROID && gift) setTimeout(() => { have.hidden = false; }, 1200); });   // back from the store: the house opens in the game
    return [go, have];
  }

  // ---------------- the page ----------------
  const foot = (o, d) => buttons(store(o, d));
  // says: the words over the sky when it is not the street of the link
  function show(o, d, line, says) {
    const was = hello.querySelector('.tz-gs-sign');
    if (was) was.remove();
    if (says) hello.textContent = says; else if (hello.lastElementChild) hello.lastElementChild.remove();
    const s = G.make(host, d, o, { lang, line, name: !back, top: hello, foot: foot(o, d), wait: 2600, oops: log });
    return s.ready.then(() => s.play(), (e) => { s.close(); throw e; }).then(() => { count('win'); });
  }
  // no street at all (no connection, an old browser): the sky, the words, the button
  function bare() {
    const old = host.querySelector('.tz-gs');
    if (old) old.remove();
    host.classList.add('bare');
    const l = document.createElement('div'), p = document.createElement('p');
    l.className = 'tz-gs-letter on'; p.className = 'tz-gs-line';
    p.textContent = HOW;
    if (gift) p.textContent = G.line(gift.s, lang); else if (back) p.textContent = G.lineBack(back.s, lang);
    l.append(p, ...buttons(store()));
    host.append(l);
  }
  // a square that is being drawn, a slow connection: say so under the words, instead of a still sky
  const slow = () => setTimeout(() => {
    if (host.querySelector('.tz-gs, .tz-gs-letter')) return;
    const p = document.createElement('small');
    p.className = 'wait'; p.textContent = T('Estamos dibujando la calle', 'We are drawing the street', 'Estamos desenhando a rua');
    hello.append(p);
  }, 2500);
  function start() {
    count('open'); slow();
    if (back) hello.textContent = T('Alguien te ha contestado', 'Someone wrote back', 'Alguém respondeu');
    const its = gift ? place(gift).then((d) => { if (G.find(d.C, gift.x, gift.y) < 0) throw new Error('no house there'); return show(gift, d); }) : Promise.reject(new Error('no link'));
    its.catch((e) => { log(e); return somewhere().then((x) => show(x.o, x.d, x.line, x.says)); }).catch((e) => { log(e); bare(); });
  }
  window.addEventListener('hashchange', () => location.reload());     // another link opened in the same tab
  if (G && S && E && F) start();
})();
