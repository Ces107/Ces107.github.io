/* Teselo 1.9.0 L8 I1 (contract C20): every address the game or its web pages hand out is made here, and here is read what brought a player.
 *   window.TzLink = { make, store, parse, came, ready, see, KINDS, WEB, PKG }
 *     make(kind, o) -> { url, store }   url = the page of ours that opens for whoever touches it (the game itself where it is installed);
 *                    store = Google Play, with the texts and pictures of that kind (LISTED) and the kind in its referrer
 *       kind      o                                                      url
 *       ayuda     { id: the slip } or { text: the board, no server }     ayuda/?s=ID            ayuda/#TEXT    (outside r/: see dos)
 *       2027      { text: TzCard.pack(), lang, y }                       2027/#TEXT   2027/en/#TEXT   (y: another year)
 *       casa      { text: TzGift.pack(), lang, c, b, f, h }              r/casa/#TEXT  r/house/  r/rua/
 *       regalo    { text: TzPack.pack(), lang } a parcel for a day       regalo/#regalo=TEXT   regalo/en/   regalo/pt/   (outside r/: see dos. Its own
 *                                                                        address, because the preview of a message is that of the address)
 *       calle     { c, b } a street of the game's cities                 r/CITY/?city=c&block=b
 *       nivel     { code } a player's level                              ?nivel=CODE
 *       par       { code, lang } a block to build with somebody          r/juntos/?calle=CODE    r/together/   r/junto/
 *       dos       { id: ten signs } two phones, one street               dos/#ID   (outside r/: a game older than 1.9.0 opens every r/ and would show nothing)
 *       tres      { c, b } the first block, built in the browser (front.js)   the game on the web
 *       reto      { text, code, lang } a challenge                       r/reto/?reto=TEXT    r/challenge/   r/desafio/
 *     An address of its own for each kind and language, because the picture and the words of a message are those of its address. Their pages: tools/web_city.py
 *       web, replay, calles, ciudad...: any other word, letters and signs up to 20: a store address only, url = the game on the web
 *     What the store carries to the first start (Google gives it back once): c-b, c-b-FACEh, a code or a slip's id. NEVER a street outside the
 *     game's cities: c is checked, and without it nothing goes. o.hl = the language of the store's page (web pages only)
 *     parse(address) -> { kind, text | id | code | c, b } or null, NEVER an exception: what others wrote is checked, sign by sign
 *     came() -> what brought this player in this session { kind, ..., via: 'link' | 'play' | 'web' } or null; the same answer until the page closes
 *     ready(ms) -> a promise of came(): it answers as soon as there is a link, or it is known that there is none, or ms have passed (HQ
 *                live.links.wait, 1200). It never fails
 *     see(fn)    fn(link) for a link that arrives later: Google took longer, or the game was open already
 * No page needed for the rules: node test/link-190.test.js. Addresses sent before 1.9.0 go on opening: parse() reads them all. */
(function (root) {
  'use strict';
  const WEB = 'https://cesio.es/teselo/', PKG = 'io.github.ces107.teselo', PLAY = 'https://play.google.com/store/apps/details?id=' + PKG;
  const KINDS = ['ayuda', '2027', 'regalo', 'casa', 'calle', 'nivel', 'par', 'dos', 'tres'];
  // the kinds with a page of their own in Google Play (Play Console, custom store listings, by link). Google shows the main one for a word it does
  // not know, so a word may be here before its page is there
  const LISTED = ['casa', 'regalo', 'ayuda', '2027'];
  const PAIRS = { es: 'juntos', en: 'together', pt: 'junto' }, DARE = { es: 'reto', en: 'challenge', pt: 'desafio' };
  const HOUSE = { es: 'casa', en: 'house', pt: 'rua' }, CARD = { es: '', en: 'en/', pt: 'pt/' };
  // PAIR: the letters of an invitation (gamekit-api app/city_pair.py LETTERS)
  const PAIR = /^[A-HJKMNP-Z]{8}$/, CODE = /^[2-9A-HJKMNP-Z]{6}$/, SLIP = /^[2-9A-HJKMNP-Z]{10}$/, TEXT = /^[\w-]{4,4000}$/, CITY = /^[a-z]{2,16}$/, FACE = /^[a-z]{3,16}$/, PARCEL = /^[\w-]{7}[2-9A-HJKMNP-Z]{10}$/;   // PARCEL: parcel-scene.js TEXT
  const block = (b) => { const n = Number(b); return Number.isInteger(n) && n >= 0 && n < 100000 ? n : -1; };
  const up = (s) => String(s || '').toUpperCase();
  const text = (s) => (TEXT.test(String(s || '')) ? String(s) : '');
  // a city of the game: its list of names where it is loaded; a page without it hands over cities of its own
  const city = (c) => { const N = root.TzCityNames; return CITY.test(String(c || '')) && (!N || !!N[c]) ? String(c) : ''; };

  // ================ making them ================
  function page(kind, o) {
    const t = text(o.text), c = city(o.c), b = block(o.b), hash = (p) => WEB + p + (t ? '#' + t : '');
    if (kind === 'ayuda') return SLIP.test(up(o.id)) ? WEB + 'ayuda/?s=' + up(o.id) : hash('ayuda/');
    if (kind === '2027') return hash((Number.isInteger(o.y) ? o.y : 2027) + '/' + (CARD[o.lang] === undefined ? CARD.en : CARD[o.lang]));
    if (kind === 'casa') return hash('r/' + (HOUSE[o.lang] || HOUSE.en) + '/');
    if (kind === 'regalo') return WEB + 'regalo/' + (CARD[o.lang] === undefined ? CARD.en : CARD[o.lang]) + (t ? '#regalo=' + t : '');
    if (kind === 'dos') return WEB + 'dos/' + (SLIP.test(up(o.id)) ? '#' + up(o.id) : '');
    if (kind === 'calle') return c && b >= 0 ? WEB + 'r/' + c + '/?city=' + c + '&block=' + b : WEB;
    if (kind === 'par') return PAIR.test(up(o.code)) ? WEB + 'r/' + (PAIRS[o.lang] || PAIRS.en) + '/?calle=' + up(o.code) : WEB;
    if (kind === 'nivel') return CODE.test(up(o.code)) ? WEB + '?nivel=' + up(o.code) : WEB;
    if (kind === 'reto') return o.text ? WEB + 'r/' + (DARE[o.lang] || DARE.en) + '/?reto=' + encodeURIComponent(String(o.text)) : WEB;
    return WEB;
  }
  // what the first start is told: never more than this
  function content(kind, o) {
    if (kind === 'ayuda') return SLIP.test(up(o.id)) ? up(o.id) : '';
    if (kind === 'par' || kind === 'nivel') return (kind === 'par' ? PAIR : CODE).test(up(o.code)) ? up(o.code) : '';
    if (kind === 'regalo' && PARCEL.test(String(o.text || ''))) return String(o.text);   // the parcel itself: it has no place and no name, and it is what they install for
    if (kind === 'dos') return '';                                // the room is over by the time they have installed
    const c = city(o.c), b = block(o.b), h = Number(o.h);
    if (!c || b < 0) return '';
    return c + '-' + b + (FACE.test(String(o.f || '')) ? '-' + o.f + (Number.isInteger(h) && h >= 0 && h < 6 ? h : '') : '');
  }
  function store(kind, o) {
    const x = o || {}, k = /^[\w-]{1,20}$/.test(String(kind || '')) ? String(kind) : 'web', more = content(k, x);
    if (k === 'reto') return PLAY + '&referrer=' + encodeURIComponent('reto_' + (/^[\w-]{1,40}$/.test(String(x.code || '')) ? x.code : 'web'));   // read by meta/retos.js: the welcome pack
    const ref = 'utm_source=share&utm_medium=' + k + '&utm_campaign=' + k + (more ? '&utm_content=' + more : '');
    return PLAY + (LISTED.includes(k) ? '&listing=' + k : '') + (/^[a-z]{2}(-[A-Za-z0-9]{2,3})?$/.test(String(x.hl || '')) ? '&hl=' + x.hl : '') + '&referrer=' + encodeURIComponent(ref);
  }
  const make = (kind, o) => { const x = o || {}; return { url: page(String(kind), x), store: store(kind, x) }; };

  // ================ reading them ================
  const street = (c, b) => (city(c) && block(b) >= 0 ? { kind: 'calle', c, b: block(b) } : null);
  function parse(address) {
    const s = String(address || '').trim().slice(0, 6000), at = (re) => { const m = re.exec(s); return m ? m[1] : ''; };
    const end = '(?:[?&#]|$)';
    if (/\/teselo\/(?:r\/)?ayuda\//.test(s) || /[?#&]ayuda=/.test(s)) {
      const id = up(at(new RegExp('[?&](?:s|ayuda)=([A-Za-z0-9]{10})' + end))), t = text(at(/#(?:ayuda=)?([\w-]+)$/) || at(/[?&]t=([\w-]+)/));   // ?t=: from the page's «Ya tengo Teselo», where a # has no room
      if (id && SLIP.test(id)) return { kind: 'ayuda', id };
      return t ? { kind: 'ayuda', text: t } : null;
    }
    if (/\/teselo\/dos\//.test(s)) { const id = up(at(new RegExp('[?&]s=([A-Za-z0-9]{10})' + end)) || at(/#([A-Za-z0-9]{10})$/)); return SLIP.test(id) ? { kind: 'dos', id } : null; }
    let t = text(at(/[?&#]regalo=([\w-]+)(?:[&#]|$)/));   // ?regalo=: from the page's «Ya tengo Teselo»
    if (t) return { kind: 'regalo', text: t };
    t = text(at(/\/20\d\d\/(?:(?:en|pt)\/)?(?:index\.html)?(?:\?[^#]*)?#([\w-]+)$/) || at(/#feliz=([\w-]+)$/));
    if (t) return { kind: '2027', text: t };
    t = text(at(/\/r\/(?:casa|house|rua)\/(?:index\.html)?(?:\?[^#]*)?#([\w-]+)$/) || at(/\/r\/(?:casa|house|rua)\/(?:index\.html)?\?(?:[^#]*&)?k=([\w-]+)/) || at(/#casa=([\w-]+)$/));
    if (t) return { kind: 'casa', text: t };
    t = up(at(new RegExp('[?&]calle=([A-Za-z]{8})' + end)));
    if (PAIR.test(t)) return { kind: 'par', code: t };
    t = up(at(new RegExp('[?&#]nivel=([A-Za-z0-9]{6})' + end)) || at(/^teselo:\/\/nivel\/([A-Za-z0-9]{6})/i));
    if (CODE.test(t)) return { kind: 'nivel', code: t };
    if (/[?&]reto=[^&#]/.test(s) || /^teselo:\/\/reto\//i.test(s)) return { kind: 'reto' };
    return street(at(/[?&]city=([a-z]{2,16})(?:&|#|$)/i).toLowerCase(), at(/[?&]block=(\d{1,5})(?:&|#|$)/) || -1);
  }
  // the kind and what it carries, of an installation (meta/attribution.js). The names before 1.9.0: casa, challenge, reto_, nivel
  function fromPlay(a) {
    if (!a || a.via !== 'play') return null;
    let k = '';
    if (a.source === 'share') k = a.medium;
    else if (a.source === 'casa') k = 'casa';
    else if (a.source === 'challenge') k = a.campaign === 'calle' ? 'par' : 'calle';
    else if (/^reto_/.test(String(a.raw || ''))) k = 'reto';
    else if (a.raw === 'nivel') k = 'nivel';
    if (k !== 'reto' && !KINDS.includes(k)) return null;
    const c = String(a.content || ''), out = { kind: k };
    if (k === 'dos') return out;
    if (k === 'regalo' && PARCEL.test(c)) { out.text = c; return out; }
    if (k === 'ayuda') { if (SLIP.test(up(c))) out.id = up(c); return out; }
    if (k === 'par' || k === 'nivel') { if ((k === 'par' ? PAIR : CODE).test(up(c))) out.code = up(c); return out; }
    const m = /^([a-z]{2,16})-(\d{1,5})(?:-([a-z]{3,16})([0-5])?)?$/.exec(c), q = m && street(m[1], m[2]);
    if (q) { out.c = q.c; out.b = q.b; if (m[3]) { out.f = m[3]; out.h = Number(m[4]) || 0; } }
    return out;
  }
  const RULES = { KINDS, LISTED, WEB, PKG, make, store, parse, fromPlay };
  if (typeof module !== 'undefined' && module.exports) { module.exports = RULES; return; }

  // ================ what brought this player ================
  const KEY = 'tz_link', late = [], doc = root.document;
  let got = null, over = false, waits = [], last = '', lastAt = 0;
  const conf = () => { const P = root.Teselo && root.Teselo.P, l = P && P.cfg && P.cfg.live && P.cfg.live.links; return l || { on: true, wait: 1200 }; };
  const oops = (e) => { if (root.TzCity && root.TzCity.error) root.TzCity.error('link', e); };
  const call = (f, x) => { try { f(x); } catch (e) { oops(e); } };
  function settle() { over = true; const l = waits; waits = []; for (const f of l) f(got); }
  function note(q, via) {
    if (!q) return;
    const x = { ...q, via };
    if (!got) { got = x; settle(); }
    for (const f of late) call(f, x);
  }
  function address(url, via) {
    if (!url || (url === last && Date.now() - lastAt < 3000)) return;   // the address that opened the game comes a second time as appUrlOpen
    last = url; lastAt = Date.now();
    note(parse(url), via);
  }
  // Google's answer is kept by attribution.js and given again at every start: it brings the player once
  function installed(a) {
    const q = fromPlay(a);
    let seen = true;                                             // closed storage: it would come back at each start
    try { seen = !!root.localStorage.getItem(KEY); if (!seen && a && a.via === 'play') root.localStorage.setItem(KEY, '1'); } catch (e) { oops(e); }
    if (!q || seen) return;
    if (got && got.kind === q.kind) got = { ...q, ...got };      // the link itself came first and says more
    else note(q, 'play');
  }
  function start(asked) {
    const A = root.GamekitAttribution, end = () => asked.then(() => { if (!over) settle(); });
    if (!A || !A.onReady) { end(); return; }
    if (A.onUpdate) A.onUpdate(installed);                       // it answered after its time: the thing goes to the mailbox
    A.onReady((a) => { installed(a); end(); });
  }
  function boot() {
    const cap = root.Capacitor, app = !!(cap && cap.isNativePlatform && cap.isNativePlatform()), App = app && cap.Plugins && cap.Plugins.App;
    if (!app) note(parse((root.location && root.location.href) || ''), 'web');
    if (App && App.addListener) App.addListener('appUrlOpen', (e) => { if (e && e.url) address(e.url, 'link'); });
    const asked = App && App.getLaunchUrl ? Promise.resolve(App.getLaunchUrl()).then((r) => { if (r && r.url) address(r.url, 'link'); }, () => null) : Promise.resolve();
    if (doc && doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', () => start(asked), { once: true }); else start(asked);
  }
  function ready(ms) {
    if (over || conf().on === false) return Promise.resolve(came());
    const w = Number(ms === undefined ? conf().wait : ms);
    return new Promise((ok) => { waits.push(ok); setTimeout(() => ok(got), w >= 0 && w <= 5000 ? w : 1200); });
  }
  const came = () => (conf().on === false ? null : got);
  root.TzLink = { ...RULES, came, ready, see: (f) => { late.push(f); } };
  boot();
})(typeof window !== 'undefined' ? window : globalThis);
