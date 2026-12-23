// Teselo 1.9.0 L6 F3: the page of a house sent by link (https://cesio.es/teselo/r/casa/#...). Whoever opens it sees their own street from above
// and a house that comes down on it. Painted by the game's own files (game/gift-scene.js); published by products/tools/web_city.py.
// NOTHING HERE SAYS WHAT THE LINK HAS: it goes after the #, which no browser sends. What does go out: the file of a city (this same site), or
// the square of 200 m to draw, asked of the server with nothing about who asks (city_area.py keeps no address beside it), and four counts
// without a place (open, seen, install). No cookie, nothing kept on the phone.
// NEVER AN ERROR: a broken link, a town that cannot be found, no connection: a street of the reader's own country, or the words and the button.
(function () {
  'use strict';
  const API = 'https://gamekit-api.onrender.com', PKG = 'io.github.ces107.teselo', G = window.TzGift, S = window.TzStreet, E = window.TzEnds, F = window.TzFacades;
  const lang = window.GIFT_LANG || 'en', T = (es, en, pt) => { if (lang === 'pt') return pt; return lang === 'es' ? es : en; };
  const ANDROID = /Android/i.test(navigator.userAgent || ''), host = document.getElementById('scene'), hello = document.getElementById('hello');
  const text = G ? G.parse(location.href) : '', gift = text ? G.unpack(text) : null;

  function count(ev) {
    const body = JSON.stringify({ ev, city: 'casa', block: -1 });
    try { if (navigator.sendBeacon && navigator.sendBeacon(API + '/v1/city/web', new Blob([body], { type: 'text/plain' }))) return; } catch (e) { /* not counted */ }
  }
  function log(e) { try { console.warn('[casa]', e && e.message); } catch (x) { /* no console */ } }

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
    return o.c[0] === 'g' && /\d$/.test(o.c) ? asked('/v1/city/data/' + o.c).then(drawn) : city(o.c);
  }
  // a street of the reader's own country, with a house on it: for a link that cannot be read
  function somewhere() {
    let tz = '';
    try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) { tz = ''; }
    const id = S.rules.cityFor(S.rules.countryOf('', tz, navigator.language));
    return city(id).then((d) => {
      const names = window.TzCityNames && window.TzCityNames[id], where = names ? names[{ es: 1, en: 2, pt: 3 }[lang]] : '';
      return { d, o: G.any(d, id, gift), line: G.elsewhere(gift, where, lang) };
    });
  }

  // ---------------- the button ----------------
  // the town and the block go with the install only when it is one of the game's cities: a block is played there by anybody. A street of the
  // map never does
  function referrer(o, d) {
    let r = 'utm_source=casa&utm_medium=web&utm_campaign=casa';
    if (gift && o && o.c && o.c === gift.c && /^[a-z]+$/.test(o.c)) {
      const n = G.find(d.C, o.x, o.y), b = n < 0 ? -1 : G.blockOf(d.C, n);
      if (b >= 0) r += '&utm_content=' + o.c + '-' + b + (o.f.startsWith('own:') ? '' : '-' + o.f + o.h);
    }
    return r;
  }
  const play = (ref) => 'https://play.google.com/store/apps/details?id=' + PKG + '&referrer=' + encodeURIComponent(ref) + '&hl=' + lang;
  function buttons(ref) {
    const go = document.createElement('a'), have = document.createElement('a'), store = play(ref);
    go.className = 'go'; go.textContent = T('Construye el resto de la calle', 'Build the rest of the street', 'Construa o resto da rua');
    go.href = ANDROID ? store : '../?utm_source=casa&utm_campaign=casa' + (gift ? '#casa=' + text : '');   // no Play Store on an iPhone: the game itself, in the browser
    have.className = 'have'; have.hidden = true; have.textContent = T('Ya tengo Teselo', 'I already have Teselo', 'Já tenho o Teselo');
    have.href = 'intent://cesio.es/teselo/r/casa/' + (gift ? '?k=' + text : '') + '#Intent;scheme=https;package=' + PKG + ';S.browser_fallback_url=' + encodeURIComponent(store) + ';end';
    go.addEventListener('click', () => { count('install'); if (ANDROID && gift) setTimeout(() => { have.hidden = false; }, 1200); });   // back from the store: the house opens in the game
    return [go, have];
  }

  // ---------------- the page ----------------
  const foot = (o, d) => buttons(referrer(o, d));
  function show(o, d, line) {
    const s = G.make(host, d, o, { lang, line, foot: foot(o, d), wait: 2600, oops: log });
    return s.ready.then(() => {
      hello.classList.add('off');
      return s.play();
    }, (e) => { s.close(); throw e; }).then(() => { count('win'); });
  }
  // no street at all (no connection, an old browser): the sky, the words, the button
  function bare() {
    const old = host.querySelector('.tz-gs');
    if (old) old.remove();
    hello.classList.remove('off');
    host.classList.add('bare');
    const l = document.createElement('div'), p = document.createElement('p');
    l.className = 'tz-gs-letter on'; p.className = 'tz-gs-line';
    p.textContent = gift ? G.line(gift.s, lang) : T('Cada nivel ganado levanta una casa en una calle de verdad.', 'Every level you win raises a house on a real street.', 'Cada nível vencido ergue uma casa numa rua de verdade.');
    l.append(p, ...buttons('utm_source=casa&utm_medium=web&utm_campaign=casa'));
    host.append(l);
  }
  function start() {
    count('open');
    const its = gift ? place(gift).then((d) => { if (G.find(d.C, gift.x, gift.y) < 0) throw new Error('no house there'); return show(gift, d); }) : Promise.reject(new Error('no link'));
    its.catch((e) => { log(e); return somewhere().then((x) => show(x.o, x.d, x.line)); }).catch((e) => { log(e); bare(); });
  }
  window.addEventListener('hashchange', () => location.reload());     // another link opened in the same tab
  if (G && S && E && F) start(); else { hello.classList.remove('off'); }
})();
