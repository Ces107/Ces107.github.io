/* Teselo 1.9.0 L6 F3 «A house for somebody»: the link, and what the person who opens it sees: a real street from above at this hour, with
 * its houses pale, and one that comes down on it in colour with its light on. ONE painter for the web page of the link (cesio.es/teselo/r/casa/,
 * products/tools/web_city/casa.js), for whoever makes the house (gift-house.js) and for a player who gets one.
 *   window.TzGift = { ...rules, make(host, d, o, x) }
 *   o, a house for somebody = { c: a city of the game ('granada') or a town ('g2517117'), or sq: [row, col] of the 0.002 degree square that
 *     gamekit-api city_area.py draws; x, y: the middle of the building in the metres of that map; f: façade id ('own:=' + its signs for
 *     one of the player's own); h: 0-5 the wall's colour (street.js COL); s: 0-7 the sentence }
 *   pack(o) -> its text, '' when it cannot be sent; unpack(text) -> o or null, NEVER an exception; url(text, lang); parse(address) -> text or ''
 *   find(C, x, y) -> the number of that building in the map C, or -1
 *   make -> { ready: Promise, play() -> Promise, rest(), dress(f, h), word(s), shot(w, h), close() }
 *     d = { C, G }: the map and its ground (street.js data()). x = { lang, hour, letter: false (no letter), foot: [elements under the sentence],
 *     name: false (no street sign), top: an element over the sky with its words (the page of the link): the sign goes under them and the sky is higher, line: its own sentence, wait: ms to wait for the painted façade, thud(): the house touches the ground }
 *   aim(C, G, n, name) -> [x, y] to send for the building n: its middle, or three or four metres from it towards the street called `name` when the
 *     building stands on more than one: street(C, G, n, [x, y]) reads it back, and the sign says the street the sender chose
 *   any(d, id, o) -> a house (as o, or its own) on a street of the city id: for a link that cannot be read; elsewhere(o, city's name, lang) -> its
 *     sentence, undefined = o's own is still true there
 *   THE HOUSE THAT COMES BACK (1.9.0 L7 F1). Whoever gets a house answers with another one: a façade of the game, a colour and one of eight other
 *     sentences, and mark(text), eighteen bits worked out of the link they got. No street, no name: only the phone that sent that link (gift-house.js)
 *     knows it again, and a link sent before this was written can be answered too. packBack({ f, h, s, n }) -> 8 signs; unpackBack(text) -> that or
 *     null; urlBack(text, lang); parseBack(address); lineBack(s, lang). answer(host, { lang, n, send(address) -> Promise<true, or what to say instead of «on its way»; false: not sent>, done: [elements], back() }) -> { close() }
 *     is its page, the same on the web and in the game
 *   alone(w, h, f, colour) -> a canvas with that house by itself; spot(f, b) -> { x, y, w, h } where stand() puts it
 *   stand(g, f, b): a house b = { p, h, gift: { f, h } } among the houses around a block (street-scene.js houses())
 * PRIVATE BY DESIGN: the text goes after the # of the address, which no browser sends to any server. It has a place and never who lives
 * there nor who sends it, and there is no list of links anywhere. The sentences are chosen, never written: nobody can insult with our name.
 * The rules need no page (node test/gift-190.test.js). Data: © OpenStreetMap contributors. */
(function (root) {
  'use strict';
  // ================ the rules ================
  // each with its place for ever: a link sent today is opened in five years. New ones go at the end
  const FACES = ['contraventanas', 'ladrillo', 'macetas', 'toldos', 'lisboa', 'barcelona', 'madrid', 'habana', 'paris', 'entramado', 'oficinas', 'bilbao', 'venecia', 'amsterdam', 'deco', 'valencia',
    'coruna', 'sevilla', 'puebla', 'guanajuato', 'porto', 'salvador', 'cartagena', 'laboca'];
  const LINES = [
    ['Para ti, de alguien que se acuerda de tu calle.', 'For you, from someone who remembers your street.', 'Para você, de alguém que se lembra da sua rua.'],
    ['Feliz cumpleaños.', 'Happy birthday.', 'Feliz aniversário.'],
    ['Gracias por todo.', 'Thank you for everything.', 'Obrigado por tudo.'],
    ['Aquí jugábamos de pequeños.', 'We used to play here as kids.', 'A gente brincava aqui quando era criança.'],
    ['Te echo de menos.', 'I miss you.', 'Estou com saudade.'],
    ['Enhorabuena por la casa nueva.', 'Congratulations on the new house.', 'Parabéns pela casa nova.'],
    ['Feliz Navidad.', 'Merry Christmas.', 'Feliz Natal.'],
    ['Porque sí.', 'Just because.', 'Porque sim.']
  ];
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_', VER = 1, OWN = 63, OWN_SIGNS = /^[\w-]{24,64}$/ /* how many is for facades.js to say: they grew once already */, FAR = 2047;
  const PAGES = { es: 'casa', en: 'house', pt: 'rua' }, WEB = 'https://cesio.es/teselo/r/';
  const LET = 'abcdefghijklmnopqrstuvwxyz';
  const lineOf = (s, lang) => { const l = LINES[s] || LINES[0]; if (lang === 'pt') return l[2]; return lang === 'es' ? l[0] : l[1]; };
  // a check of twelve bits: a link cut or changed on its way is known as one
  function sum(bits, tail) {
    let h = 2166136261;
    for (const c of bits + '|' + tail) h = Math.imul(h ^ c.codePointAt(0), 16777619) >>> 0;
    return (h ^ (h >>> 12) ^ (h >>> 24)) & 4095;
  }
  // the sentences of an answer; each with its place for ever, like the others
  const BACK = [
    ['Me ha encantado.', 'I loved it.', 'Adorei.'],
    ['Yo también me acuerdo.', 'I remember too.', 'Eu também me lembro.'],
    ['Ven cuando quieras.', 'Come whenever you like.', 'Venha quando quiser.'],
    ['Un beso.', 'A kiss.', 'Um beijo.'],
    ['¡Qué sorpresa!', 'What a surprise!', 'Que surpresa!'],
    ['Aquí tienes tu casa.', 'Here is your house.', 'Aqui está a sua casa.'],
    ['Te quiero.', 'I love you.', 'Eu te amo.'],
    ['Gracias.', 'Thank you.', 'Valeu!']
  ];
  const lineBack = (s, lang) => { const l = BACK[s] || BACK[0]; if (lang === 'pt') return l[2]; return lang === 'es' ? l[0] : l[1]; };
  const whole = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
  const put = (v, n) => v.toString(2).padStart(n, '0');
  function pack(o) {
    if (!o || !whole(o.x, -FAR, FAR) || !whole(o.y, -FAR, FAR) || !whole(o.h, 0, 5) || !whole(o.s, 0, LINES.length - 1)) return '';
    const c = String(o.c || ''), own = String(o.f || '').startsWith('own:='), tail = own ? o.f.slice(5) : '', face = own ? OWN : FACES.indexOf(o.f);
    if (face < 0 || (own && !OWN_SIGNS.test(tail))) return '';
    let b = put(VER, 4);
    if (o.sq) {
      const [r, k] = o.sq;
      if (!whole(r, -37500, 37500) || !whole(k, -90000, 90000)) return '';
      b += '10' + put(r + 65536, 17) + put(k + 131072, 18);
    } else if (/^g[1-9]\d{0,9}$/.test(c) && Number(c.slice(1)) < 2 ** 31) b += '01' + put(Number(c.slice(1)), 31);
    else if (/^[a-z]{2,16}$/.test(c)) b += '00' + put(c.length - 1, 4) + [...c].map((l) => put(LET.indexOf(l), 5)).join('');
    else return '';
    b += put(o.x + FAR, 12) + put(o.y + FAR, 12) + put(face, 6) + put(o.h, 3) + put(o.s, 4);
    b += put(sum(b, tail), 12);
    b = b.padEnd(Math.ceil(b.length / 6) * 6, '0');
    let t = '';
    for (let i = 0; i < b.length; i += 6) t += A[Number.parseInt(b.slice(i, i + 6), 2)];
    return t + tail;
  }
  function unpack(text) {
    const t = typeof text === 'string' && /^[\w-]{10,90}$/.test(text) ? text : '';
    if (!t) return null;
    let b = '', i = 0;
    for (const c of t) b += put(A.indexOf(c), 6);
    const take = (n) => { const v = b.length >= i + n ? Number.parseInt(b.slice(i, i + n), 2) : Number.NaN; i += n; return v; };
    if (take(4) !== VER) return null;
    const kind = take(2), o = {};
    if (kind === 2) { o.c = ''; o.sq = [take(17) - 65536, take(18) - 131072]; if (!whole(o.sq[0], -37500, 37500) || !whole(o.sq[1], -90000, 90000)) return null; }
    else if (kind === 1) { const n = take(31); if (!(n > 0)) return null; o.c = 'g' + n; }
    else if (kind === 0) {
      const n = take(4) + 1;
      o.c = '';
      for (let k = 0; k < n; k++) { const l = LET[take(5)]; if (!l) return null; o.c += l; }
      if (!/^[a-z]{2,16}$/.test(o.c)) return null;
    } else return null;
    o.x = take(12) - FAR; o.y = take(12) - FAR;
    const face = take(6);
    o.h = take(3); o.s = take(4);
    const end = i, check = take(12), signs = Math.ceil(i / 6), tail = t.slice(signs), own = face === OWN;
    if (!whole(check, 0, 4095) || check !== sum(b.slice(0, end), tail) || (own ? !OWN_SIGNS.test(tail) : tail !== '')) return null;
    if (!whole(o.x, -FAR, FAR) || !whole(o.y, -FAR, FAR) || !whole(o.h, 0, 5)) return null;
    o.f = own ? 'own:=' + tail : FACES[face] || FACES[0];          // a façade or a sentence of a later version: the first one
    if (o.s >= LINES.length) o.s = 0;
    return o;
  }
  const url = (text, lang) => WEB + (PAGES[lang] || PAGES.en) + '/#' + text;
  // the text in an address: of the page of a house, or of the game on the web (#casa=...)
  function parse(address) {
    const u = String(address || ''), m = /\/r\/(?:casa|house|rua)\/?[^#]*[?&]k=([\w-]{10,90})(?:[&#]|$)/.exec(u) || /\/r\/(?:casa|house|rua)?\/?(?:\?[^#]*)?#([\w-]{10,90})$/.exec(u) || /#casa=([\w-]{10,90})$/.exec(u);
    return m && unpack(m[1]) ? m[1] : '';
  }
  // ---------------- the answer ----------------
  const VER2 = 2, NOFACE = 62;
  // eighteen bits of a link: enough to know it among the twenty this phone sent, too few to find the street again from an answer
  function mark(text) {
    let h = 2166136261;
    for (const c of 'back|' + text) h = Math.imul(h ^ c.codePointAt(0), 16777619) >>> 0;
    return (h ^ (h >>> 15)) & 262143;
  }
  function packBack(o) {
    const face = o ? FACES.indexOf(o.f) : -1;
    if (face < 0 || !whole(o.h, 0, 5) || !whole(o.s, 0, BACK.length - 1) || !whole(o.n, 0, 262143)) return '';
    let b = put(VER2, 4) + put(face, 6) + put(o.h, 3) + put(o.s, 4) + put(o.n, 18), t = '';
    b = (b + put(sum(b, 'back'), 12)).padEnd(48, '0');
    for (let i = 0; i < 48; i += 6) t += A[Number.parseInt(b.slice(i, i + 6), 2)];
    return t;
  }
  function unpackBack(text) {
    if (typeof text !== 'string' || !/^[\w-]{8}$/.test(text)) return null;
    let b = '';
    for (const c of text) b += put(A.indexOf(c), 6);
    const at = (i, n) => Number.parseInt(b.slice(i, i + n), 2), face = at(4, 6), o = { f: FACES[face] || FACES[0], h: at(10, 3), s: at(13, 4), n: at(17, 18) };
    if (at(0, 4) !== VER2 || at(47, 1) || at(35, 12) !== sum(b.slice(0, 35), 'back') || o.h > 5 || face > NOFACE) return null;
    if (o.s >= BACK.length) o.s = 0;                               // a sentence of a later version: the first one
    return o;
  }
  const urlBack = (text, lang) => url(text, lang);
  function parseBack(address) {
    const u = String(address || ''), m = /\/r\/(?:casa|house|rua)\/?[^#]*[?&]k=([\w-]{8})(?:[&#]|$)/.exec(u) || /\/r\/(?:casa|house|rua)?\/?(?:\?[^#]*)?#([\w-]{8})$/.exec(u) || /#casa=([\w-]{8})$/.exec(u);
    return m && unpackBack(m[1]) ? m[1] : '';
  }
  // ---------------- a building of the map ----------------
  function middle(p) {
    let a = 0, x = 0, y = 0;
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const c = p[j][0] * p[i][1] - p[i][0] * p[j][1]; a += c; x += (p[j][0] + p[i][0]) * c; y += (p[j][1] + p[i][1]) * c; }
    return Math.abs(a) > 0.5 ? [x / (3 * a), y / (3 * a)] : p[0];
  }
  const areaOf = (p) => { let a = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) a += p[j][0] * p[i][1] - p[i][0] * p[j][1]; return Math.abs(a) / 2; };
  // the outline without its courtyard and without the last point, which is the first again
  function outer(b) {
    const n = b.p.length, l = b.cut ? b.p.slice(1).map((q, i) => (b.cut[i + 1] ? null : b.p[i])).filter(Boolean) : b.p;
    const a = l[0], z = l[l.length - 1], shut = l.length > 3 && Math.hypot(a[0] - z[0], a[1] - z[1]) < 0.05;
    return n > 3 ? (shut ? l.slice(0, -1) : l) : [];
  }
  const house = (b) => !!b && !!b.p && b.p.length > 3;
  // the building whose middle is nearest to x, y. A map drawn again years later may have moved it a little; past 60 m it is another place
  function find(C, x, y) {
    let best = -1, far = 60;
    ((C && C.B) || []).forEach((b, i) => {
      if (!house(b)) return;
      const m = middle(b.p), d = Math.hypot(m[0] - x, m[1] - y);
      if (d < far) { far = d; best = i; }
    });
    return best;
  }
  // the block a building stands on: its number, or -1
  function blockOf(C, n) {
    const at = C.K.findIndex((k) => (k.b || []).includes(n) || (k.more || []).includes(n));
    return at;
  }
  // the building alone, as street.js shapes() gives a block
  function shape(b, h) {
    const p = outer(b), x0 = Math.min(...p.map((q) => q[0])), y0 = Math.min(...p.map((q) => q[1]));
    return p.length < 3 ? null : { o: [x0, y0], l: [[Math.round(Math.max(6, b.h || 9) * 10), h, p.reduce((l, q) => l.concat(Math.round((q[0] - x0) * 10), Math.round((q[1] - y0) * 10)), [])]] };
  }
  const RULES = { FACES, LINES, BACK, PAGES, mark, packBack, unpackBack, urlBack, parseBack, lineBack, pack, unpack, url, parse, find, blockOf, middle, areaOf, outer, house, shape, line: lineOf };
  if (typeof module !== 'undefined' && module.exports) { module.exports = RULES; return; }

  // ================ the scene ================
  const doc = root.document, S = root.TzStreet, Z = root.TzScene, F = root.TzFacades, E = root.TzEnds;
  if (!S || !Z || !F || !E) return;
  const R = S.rules, COL_VIEW = 150, SKY = 0.31 /* casa.html paints the same line before this file is here */, MX = 46, UP = 24, DOWN = 34, PX = 1500000, REACH = 230;
  const el = (tag, cls, text) => { const e = doc.createElement(tag); e.className = cls; if (text) e.textContent = text; return e; };
  const still = () => !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const breath = () => new Promise((ok) => { setTimeout(ok, 0); });
  const later = (ms) => new Promise((ok) => { setTimeout(ok, ms); });
  const run = (e, frames, o) => (e.animate && !still() ? e.animate(frames, { fill: 'both', ...o }) : null);
  const over = (a, ms, k) => (a ? E.anim(a, ms, k) : Promise.resolve());
  function sheet(w, h, r, cls) {
    const c = el('canvas', cls), g = c.getContext('2d');
    c.width = Math.max(1, Math.round(w * r)); c.height = Math.max(1, Math.round(h * r));
    c.style.width = w + 'px'; c.style.height = h + 'px';
    if (!g) throw new Error('no canvas');
    g.setTransform(r, 0, 0, r, 0, 0);
    return { c, g };
  }
  // the street a building stands on, by the names of the map; '' when it has none. at: the point of its link (aim)
  function street(C, G, n, at) {
    const l = R.streetsOf({ B: C.B, K: [{ b: [n] }] }, G, 0), m = middle(C.B[n].p), far = at ? Math.hypot(at[0] - m[0], at[1] - m[1]) : 0;
    if (l.length < 2 || far < 1.8) return l[0] || '';
    const like = (name) => { const u = towards(G, name, m); return u ? (u[0] * (at[0] - m[0]) + u[1] * (at[1] - m[1])) / far : -1; };
    return l.reduce((a, b) => (like(b) > like(a) ? b : a));
  }
  // from m, the way to the nearest point of the street called `name`; null: not on this map
  function towards(G, name, m) {
    let best = null, near = 1e9;
    for (const r of (G && G.r) || []) {
      if (!r[1] || R.cleanStreet(r[1]) !== name) continue;
      for (let i = 2; i + 3 < r.length; i += 2) {
        const ax = r[i] / 10, ay = r[i + 1] / 10, ux = r[i + 2] / 10 - ax, uy = r[i + 3] / 10 - ay, t = Math.max(0, Math.min(1, ((m[0] - ax) * ux + (m[1] - ay) * uy) / (ux * ux + uy * uy || 1)));
        const dx = ax + ux * t - m[0], dy = ay + uy * t - m[1], d = Math.hypot(dx, dy);
        if (d > 0.1 && d < near) { near = d; best = [dx / d, dy / d]; }
      }
    }
    return best;
  }
  function aim(C, G, n, name) {
    const m = middle(C.B[n].p), mid = m.map(Math.round);
    if (!name || street(C, G, n) === name) return mid;
    const u = towards(G, name, m);
    for (const far of u ? [3, 4, 5] : []) {
      const q = [Math.round(m[0] + u[0] * far), Math.round(m[1] + u[1] * far)];
      if (find(C, q[0], q[1]) === n && street(C, G, n, q) === name) return q;
    }
    return mid;
  }

  const live = new Set();
  F.ready(() => { for (const f of live) f(); });                    // a painted façade has come
  function make(host, d, o0, x0) {
    const x = x0 || {}, o = { ...o0 }, lang = x.lang || 'es', n = find(d.C, o.x, o.y), G0 = d.G || d.C.G || null;
    if (n < 0) throw new Error('no such house');
    const box = el('div', 'tz-gs'), far = el('div', 'tz-gs-far'), move = el('div', 'tz-gs-move'), cam = el('div', 'tz-gs-cam');
    const letter = x.letter === false ? null : el('div', 'tz-gs-letter'), text = el('p', 'tz-gs-line'), by = el('small', 'tz-gs-by', '© OpenStreetMap contributors');
    let gone = false, turn = 0, now = null, ends = [], played = false, here = null;
    move.append(cam); box.append(far, move);
    const name = x.name === false ? '' : street(d.C, G0, n, [o.x, o.y]);
    if (letter) {
      if (name) { const s = el('b', 'tz-gs-sign' + (x.top ? ' tz-gs-up' : '') + (name.length > 28 ? ' tz-gs-long' : '')); s.append(el('span', '', name)); (x.top || letter).append(s); }
      if (!name || x.top) letter.classList.add('tz-gs-bare');
      letter.append(text, ...(x.foot || []), by);
      box.append(letter);
    } else box.append(by);
    text.textContent = x.line === undefined ? lineOf(o.s, lang) : x.line;
    host.append(box);

    function lightNow() {
      const at = new Date(root.TzHour ? root.TzHour.at() : Date.now()), hour = x.hour === undefined ? at.getHours() : x.hour;
      if (x.hour !== undefined) at.setHours(hour, 0, 0, 0);
      return { hour, L: Z.light({ at: at.getTime(), hour, ll: x.hour === undefined && d.C.ll ? d.C.ll : null }) };
    }
    // where everything goes: the world is larger than the screen, so that a finger can move it a little
    function layout() {
      const w = box.clientWidth, h = box.clientHeight, foot = letter ? Math.max(h * 0.42, h - letter.offsetHeight) : h - 14, b = d.C.B[n], g = shape(b, o.h);
      if (!w || !h || !g) throw new Error('no room');
      const v = R.view(g, COL_VIEW, COL_VIEW), one = v.bs[0], top = 8, high = foot - top;
      let z = Math.max(3.3, Math.min(10, w / 54, high / 66));
      const xs = one.polys[0].map((q) => q[0]), ys = one.polys[0].map((q) => q[1]), wide = (Math.max(...xs) - Math.min(...xs)) / v.s, tall = (one.up + Math.max(...ys) - Math.min(...ys)) / v.s;
      z = Math.max(1.6, Math.min(z, w * 0.62 / wide, high * (x.top ? 0.46 : 0.56) / tall));   // a tower, or a block of flats as long as the street: from further away
      const W = Math.round(w + 2 * MX), H = Math.round(h + UP + DOWN), k = z / v.s, cx = W / 2, cy = UP + top + high * (x.top ? 0.86 : 0.82);   // cy: the lowest point of its pavement
      const f = Z.place(v, g, W, H, k, cx - (Math.min(...xs) + Math.max(...xs)) / 2 * k, cy - Math.max(...ys) * k);
      const hz = Math.round(UP + top + high * (x.top ? SKY : 0.24));
      return { w, h, W, H, f, v, one, g, sky: { W, H: Math.round(hz + 40), hz, top: UP + top, foot: UP + foot, deep: 0.26 }, r: Math.min(root.devicePixelRatio || 1, 2, Math.sqrt(PX / (W * H))) };
    }
    const rec = () => ({ c: o.c || 'h1', b: 0, n: 1, f: { 0: o.f }, d: {}, r: {}, out: 1 });
    // the piece of the picture that has the house, with room for its shadow
    function frameOf(P) {
      const q = P.one.polys[0], f = P.f, X = q.map((a) => a[0] * f.k + f.ox), Y = q.map((a) => a[1] * f.k + f.oy), m = 14;
      const a = Math.floor(Math.min(...X) - m), b = Math.floor(Math.min(...Y) - P.one.up * f.k - m);
      return { x: a, y: b, w: Math.ceil(Math.max(...X) + m) - a, h: Math.ceil(Math.max(...Y) + m) - b, foot: Math.max(...Y), mid: (Math.min(...X) + Math.max(...X)) / 2, wide: Math.max(...X) - Math.min(...X) };
    }
    function paintHouse(P, to, lit) {
      const { f, v } = P, at = P.at, L = f.light;
      to.g.save();
      to.g.setTransform(P.r, 0, 0, P.r, -at.x * P.r, -at.y * P.r);
      to.g.clearRect(at.x, at.y, at.w, at.h);
      f.light = { ...L, hour: lit ? 20 : 12 };
      try { Z.over(to.g, f, (g, hour) => { g.save(); g.translate(f.ox, f.oy); g.scale(f.k, f.k); R.house(g, v.bs[0], v, R.lights(hour, true), { i: 0, e: rec() }); g.restore(); }); } finally { f.light = L; to.g.restore(); }
    }
    // the street with nothing on the plot, in pieces no longer than a frame or two
    async function paint(my) {
      const alive = () => !gone && my === turn, P = layout(), { f, sky, W, H, r } = P, t = lightNow(), L = t.L;
      f.hour = t.hour; f.light = L;
      const cl = (l) => { const k = l.filter((b) => b.p.some((q) => f.P(q[0], q[1])[1] > sky.hz - 26)); k.land = l.land; return k; };
      const back = sheet(W, H, r, 'tz-gs-c'), fore = sheet(W, H, r, 'tz-gs-c'), air = sheet(W, sky.H, Math.min(r, 1.5), 'tz-gs-c');
      const b = d.C.B[n], xs = b.p.map((q) => q[0]), ys = b.p.map((q) => q[1]);
      const near = cl(Z.around({ B: d.C.B, K: [{ b: [n], x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) }] }, 0, REACH, wider(G0)));
      open(P, near);
      const low = Z.skyOf(L).low;
      air.g.fillStyle = low; air.g.fillRect(0, 0, W, sky.H);
      Z.sky(air.g, sky, L, t.hour, null);
      await Promise.race([Z.warm(), later(x.wait ? 900 : 150)]);
      if (!alive()) return null;
      f.again = null;
      Z.ground(back.g, f, near);
      await breath();
      for (let i = 0; i < near.length; i += 24) { Z.houses(back.g, f, near.slice(i, i + 24), false); await breath(); if (!alive()) return null; }
      // the pale street: a thin veil of its own light
      const pale = 0.15 * (1 - L.k * 0.8), veil = (g) => { g.save(); g.globalCompositeOperation = 'source-atop'; g.fillStyle = 'rgba(255,248,234,' + pale.toFixed(3) + ')'; g.fillRect(0, 0, W, H); g.restore(); };
      veil(back.g);
      plot(back.g, P);
      Z.haze(back.g, sky, L);
      back.g.clearRect(0, 0, W, sky.hz);
      for (let i = 0; i < near.length; i += 24) { Z.houses(fore.g, f, near.slice(i, i + 24), true); await breath(); if (!alive()) return null; }
      veil(fore.g);
      P.at = frameOf(P);
      const dark = sheet(P.at.w, P.at.h, r, 'tz-gs-c tz-gs-h'), lit = sheet(P.at.w, P.at.h, r, 'tz-gs-c tz-gs-h');
      Object.assign(P, { back, fore, air, dark, lit, L, low });
      return P;
    }
    // the streets with a name are painted as streets: in an old town most are too narrow to be told from the yards between the houses
    const wider = (G) => (G && Array.isArray(G.r) ? { ...G, r: G.r.map((q) => (q[1] && q[0] < 6 ? [6, ...q.slice(1)] : q)) } : G);
    // whatever stands before the house and would cover it is a plot still to build: its door is seen
    function open(P, near) {
      const f = P.f, a = frameOf(P), d0 = Math.max(...d.C.B[n].p.map((q) => Z.depth(q)));
      for (const b of near) {
        if (Z.depth(b.m) < Z.depth(f.mid) || Z.depth(b.m) > d0 + 45) continue;
        const q = b.p.map((c) => f.P(c[0], c[1])), X = q.map((c) => c[0]);
        if (Math.max(...X) > a.x + 10 && Math.min(...X) < a.x + a.w - 10 && Math.min(...q.map((c) => c[1])) < a.foot + 40) b.flat = 1;
      }
    }
    // the ground the house is going to stand on
    function plot(g, P) {
      const { f } = P, l = P.one.polys[0].map((q) => [q[0] * f.k + f.ox, q[1] * f.k + f.oy]);
      g.save(); g.lineJoin = 'round'; g.beginPath(); l.forEach((q, i) => { if (i) g.lineTo(q[0], q[1]); else g.moveTo(q[0], q[1]); }); g.closePath();
      g.fillStyle = Z.hue('plaza', f.light); g.fill(); g.strokeStyle = Z.hue('paveD', f.light); g.lineWidth = 2; g.stroke(); g.restore();
    }
    // the painted façade, when it still has to come: wait for it so that nobody sees the house change its clothes
    function dressed() {
      if (o.f.startsWith('own:') || !F.ART.includes(o.f)) return Promise.resolve();
      // waits: x.wait ms at most, in the race two lines down
      const p = new Promise((ok) => { here = ok; });
      F.tile(o.f, 0, undefined, { px: 256 });
      return x.wait ? Promise.race([p, later(x.wait)]) : Promise.resolve();
    }
    const came = () => { if (here) here(); if (!gone && now && !now.busy) houses(); };
    live.add(came);
    function houses() { try { paintHouse(now, now.dark, false); paintHouse(now, now.lit, true); Z.rest(); } catch (e) { fail(e); } }
    function fail(e) { if (x.oops) x.oops(e); }
    function show(P) {
      const old = now, a = P.at, halo = el('i', 'tz-gs-halo'), warm = P.L.k;
      now = P;
      far.replaceChildren(P.air.c);
      far.style.background = P.low;
      for (const s of [P.dark, P.lit]) { s.c.style.left = a.x + 'px'; s.c.style.top = a.y + 'px'; s.c.style.transformOrigin = (a.mid - a.x) + 'px ' + (a.foot - a.y) + 'px'; }
      const R0 = a.wide * 1.15 + 40;
      Object.assign(halo.style, { left: a.mid - R0 + 'px', top: a.foot - a.wide * 0.22 - R0 * 0.55 + 'px', width: 2 * R0 + 'px', height: 1.1 * R0 + 'px' });
      P.glow = 0.34 + 0.5 * warm;
      P.halo = halo;
      cam.replaceChildren(P.back.c, halo, P.dark.c, P.lit.c, P.fore.c);
      for (const [e, l, t] of [[far, -MX, -UP], [cam, -MX, -UP]]) { e.style.left = l + 'px'; e.style.top = t + 'px'; e.style.width = P.W + 'px'; e.style.height = P.H + 'px'; }
      cam.style.transformOrigin = a.mid + 'px ' + (a.foot - 20) + 'px';
      box.classList.toggle('tz-gs-night', warm > 0.5);
      if (old) free(old);
      houses();
      see(false, false);
      box.classList.add('on');
    }
    const free = (P) => { for (const s of [P.back, P.fore, P.air, P.dark, P.lit]) if (s) s.c.width = s.c.height = 0; };
    const see = (dark, lit) => { now.dark.c.style.opacity = dark ? '1' : '0'; now.lit.c.style.opacity = lit ? '1' : '0'; now.halo.style.opacity = lit ? String(now.glow) : '0'; };
    function smoke() {
      if (still()) return;
      const a = now.at;
      for (let i = 0; i < 3; i++) { const s = el('i', 'tz-gs-smoke'); s.style.left = a.mid + a.wide * 0.14 + 'px'; s.style.top = a.y + 12 + 'px'; s.style.animationDelay = i * 1.9 + 's'; cam.append(s); }
    }
    // x.van: { full, empty }: a small lorry brings it, tied on; it is empty from the moment the house comes down. It comes in from the right, stops before the plot, and leaves when the house is standing
    let van = null, unladen = null;
    function lorry(P) {
      const a = P.at, w = Math.max(74, Math.min(130, a.wide * 0.62)), im = el('img', 'tz-gs-van');
      im.alt = ''; im.decoding = 'sync'; im.src = x.van.full; im.style.width = w + 'px'; im.style.left = a.mid - w * 0.5 + 'px'; im.style.top = a.foot - w * 0.22 + 'px';
      unladen = new root.Image(); unladen.src = x.van.empty;   // here before it is needed
      cam.append(im);
      van = im;
      return over(run(im, [{ transform: 'translateX(' + (P.w * 0.62 + w) + 'px)' }, { transform: 'none' }], { duration: 900, easing: 'cubic-bezier(.15,.7,.3,1)' }), 900, 'gift_van');
    }
    function lorryGoes(P) {
      const im = van;
      van = null;
      if (im) E.after(run(im, [{ transform: 'none' }, { transform: 'translateX(' + -(P.w * 0.62 + im.offsetWidth) + 'px)' }], { duration: 900, easing: 'cubic-bezier(.6,0,.9,.5)' }), () => im.remove(), 'gift_van', 1400);
    }
    function dust() {
      const a = now.at;
      for (let i = 0; i < 12; i++) {
        const e = el('i', 'tz-gs-dust'), side = i % 2 ? 1 : -1, x1 = a.mid + side * a.wide * (0.2 + 0.05 * (i >> 1)), y = a.foot - 8 - (i % 4) * 6, size = 10 + (i % 4) * 5;
        e.style.width = e.style.height = size + 'px';
        cam.append(e);
        const m = run(e, [{ transform: 'translate(' + (x1 - size / 2) + 'px,' + (y - size / 2) + 'px) scale(.3)', opacity: 0.95 }, { transform: 'translate(' + (x1 + side * (26 + i * 5) - size / 2) + 'px,' + (y - 10 - (i % 4) * 7 - size / 2) + 'px) scale(1.5)', opacity: 0 }], { duration: 620 + i * 40, easing: 'cubic-bezier(.15,.7,.4,1)' });
        E.after(m, () => e.remove(), 'gift_dust', 1200);
      }
    }
    // then the picture is never quite still
    function breathe() { ends.push(run(cam, [{ transform: 'none' }, { transform: 'scale(1.045)' }], { duration: 7000, easing: 'ease-in-out', direction: 'alternate', iterations: Infinity })); }
    // everything in its place: the house with its light on
    function rest() {
      played = true;
      if (!now) return;
      see(false, true); smoke();
      if (letter) letter.classList.add('on');
    }
    // the house comes down, the ground gives, its light comes on, then the sentence
    async function play() {
      if (!now || gone) return;
      if (still() || !cam.animate) { rest(); return; }
      const P = now;
      P.busy = 1; played = true;
      see(false, false);
      if (letter) letter.classList.remove('on');
      const c = run(cam, [{ transform: 'scale(1.1)' }, { transform: 'none' }], { duration: 2000, easing: 'cubic-bezier(.2,.6,.2,1)' });
      ends.push(c);
      if (x.van) { await later(120); if (gone || now !== P) return; await lorry(P); } else await later(480);
      if (gone || now !== P) return;
      if (van && unladen && unladen.complete && unladen.naturalWidth) van.src = unladen.src;
      P.dark.c.style.opacity = '1';
      const drop = -(P.at.y + P.at.h - 30);
      await over(run(P.dark.c, [{ transform: 'translateY(' + drop + 'px)' }, { transform: 'none' }], { duration: 560, easing: 'cubic-bezier(.5,0,.9,.5)' }), 560, 'gift_fall');
      if (gone || now !== P) return;
      if (x.thud) { try { x.thud(); } catch (e) { fail(e); } }
      dust();
      run(P.back.c, [{ transform: 'none' }, { transform: 'translateY(3px)', offset: 0.35 }, { transform: 'none' }], { duration: 260, easing: 'ease-out', fill: 'none' });
      const sit = [{ transform: 'scale(1.07,.86)' }, { transform: 'scale(.97,1.05)', offset: 0.5 }, { transform: 'none' }];
      await over(run(P.dark.c, sit, { duration: 340, easing: 'ease-out', fill: 'none' }), 340, 'gift_sit');
      await later(120);
      if (gone || now !== P) return;
      P.lit.c.style.opacity = '1'; P.halo.style.opacity = String(P.glow);
      lorryGoes(P);
      run(P.halo, [{ opacity: 0 }, { opacity: P.glow }], { duration: 900, easing: 'ease-out', fill: 'none' });
      smoke(); breathe();
      if (letter) letter.classList.add('on');
      await over(run(P.lit.c, [{ opacity: 0 }, { opacity: 1 }], { duration: 620, easing: 'ease-out', fill: 'none' }), 620, 'gift_light');
      if (gone || now !== P) return;
      P.busy = 0;
      see(false, true);
      await later(320);
    }

    // ---------------- a finger moves the picture a little ----------------
    let hold = null, ox = 0, oy = 0;
    const soft = (v, a, b) => { if (v < a) return a + Math.max(-10, (v - a) * 0.15); return v > b ? b + Math.min(10, (v - b) * 0.15) : v; };
    const lay = () => { move.style.transform = 'translate3d(' + ox.toFixed(1) + 'px,' + oy.toFixed(1) + 'px,0)'; far.style.transform = 'translate3d(' + (ox * 0.4).toFixed(1) + 'px,' + (oy * 0.4).toFixed(1) + 'px,0)'; };
    const ease = (on) => { move.style.transition = far.style.transition = on ? 'transform .5s cubic-bezier(.15,.7,.3,1)' : 'none'; };
    function down(ev) {
      if (hold || (letter && letter.contains(ev.target)) || ev.target.closest('button, a')) return;
      hold = { id: ev.pointerId, x: ev.clientX - ox, y: ev.clientY - oy, vx: 0, vy: 0, lx: ev.clientX, ly: ev.clientY, at: ev.timeStamp };
      ease(false);
      if (box.setPointerCapture) try { box.setPointerCapture(ev.pointerId); } catch (e) { hold.free = 1; }   // the pointer has gone already
    }
    function drag(ev) {
      if (!hold || ev.pointerId !== hold.id) return;
      const dt = Math.max(1, ev.timeStamp - hold.at);
      hold.vx = (ev.clientX - hold.lx) / dt; hold.vy = (ev.clientY - hold.ly) / dt; hold.lx = ev.clientX; hold.ly = ev.clientY; hold.at = ev.timeStamp;
      ox = soft(ev.clientX - hold.x, -MX + 12, MX - 12); oy = soft(ev.clientY - hold.y, -DOWN + 12, UP - 10);
      lay();
    }
    function letGo(ev) {
      if (!hold || (ev && ev.pointerId !== undefined && ev.pointerId !== hold.id)) return;
      const go = (v, s, a, b) => Math.max(a, Math.min(b, v + s * 90));
      ox = go(ox, hold.vx, -MX + 12, MX - 12); oy = go(oy, hold.vy, -DOWN + 12, UP - 10);
      hold = null; ease(true); lay();
    }
    for (const [t, fn] of [['pointerdown', down], ['pointermove', drag], ['pointerup', letGo], ['pointercancel', letGo], ['lostpointercapture', letGo]]) box.addEventListener(t, fn);

    // ---------------- its life ----------------
    let sized = 0, was = '';
    const size = () => box.clientWidth + ' ' + box.clientHeight;
    async function build() {
      const my = ++turn;
      was = size();
      const P = await paint(my);
      if (P && !gone && my === turn) show(P); else if (P) free(P);
    }
    // turned, or the bars of the browser came and went: painted again, already at rest
    function resized() {
      clearTimeout(sized);
      sized = setTimeout(() => {
        const [w0, h0] = was.split(' ').map(Number);
        if (gone || !box.clientWidth || (box.clientWidth === w0 && Math.abs(box.clientHeight - h0) < 90)) return;
        build().then(() => { if (!gone && now && played) rest(); }).catch(fail);
      }, 220);
    }
    root.addEventListener('resize', resized);
    const ready = Promise.all([build(), dressed()]).then(() => { if (gone || !now) { throw new Error('gone'); } houses(); });
    return {
      ready, play, rest, box, name,
      dress(f, h) {
        o.f = f; o.h = h;
        dressed();
        if (!now) return;
        now.v.bs[0].col = COLOURS[h] || COLOURS[0];
        houses();
        run(now.lit.c, [{ transform: 'scale(1.05,.95)' }, { transform: 'scale(.985,1.02)', offset: 0.5 }, { transform: 'none' }], { duration: 260, easing: 'ease-out', fill: 'none' });
      },
      word(s) { o.s = s; text.textContent = lineOf(s, lang); },
      // a small picture of the house on its street, for a list -> a data URL, '' when it could not be made
      shot(w, h) {
        if (!now) return '';
        try {
          const s = sheet(w, h, 2, ''), a = now.at, k = Math.min(w * 0.6 / a.w, h * 0.66 / a.h), cx = a.mid, cy = a.y + a.h * 0.52, g = s.g;
          g.fillStyle = now.low; g.fillRect(0, 0, w, h);
          g.translate(w / 2 - cx * k, h / 2 - cy * k); g.scale(k, k);
          g.drawImage(now.air.c, 0, 0, now.W, now.sky.H); g.drawImage(now.back.c, 0, 0, now.W, now.H); g.drawImage(now.lit.c, a.x, a.y, a.w, a.h); g.drawImage(now.fore.c, 0, 0, now.W, now.H);
          const t = s.c.toDataURL('image/webp', 0.8);
          return t.length < 40000 ? t : '';
        } catch (e) { fail(e); return ''; }
      },
      close() {
        gone = true; turn++; live.delete(came);
        clearTimeout(sized);
        root.removeEventListener('resize', resized);
        for (const a of ends) if (a) a.cancel();
        ends = [];
        if (now) free(now);
        now = null;
        box.remove();
      }
    };
  }
  // ================ a gift that has arrived, among the houses of the streets around a block ================
  // on a canvas of its own: the light of the hour goes over the house and not over the street that is painted already
  function stand(g, f, b) {
    const s = shape({ p: b.p, h: b.h, cut: b.cut }, b.gift.h);
    if (!s) return;
    const v = R.view(s, COL_VIEW, COL_VIEW), one = v.bs[0], k = f.z / v.s, first = s.l[0], p0 = f.P(s.o[0] + first[2][0] / 10, s.o[1] + first[2][1] / 10), q0 = one.polys[0][0];
    const ox = p0[0] - q0[0] * k, oy = p0[1] - q0[1] * k, X = one.polys[0].map((q) => q[0] * k + ox), Y = one.polys[0].map((q) => q[1] * k + oy);
    const x0 = Math.floor(Math.min(...X) - 8), y0 = Math.floor(Math.min(...Y) - one.up * k - 8), w = Math.ceil(Math.max(...X) + 8) - x0, h = Math.ceil(Math.max(...Y) + 8) - y0;
    if (x0 > f.w || y0 > f.h || x0 + w < 0 || y0 + h < 0) return;
    const r = Math.min(4, (g.getTransform && g.getTransform().a) || 1), own = sheet(w, h, r, '');
    own.g.setTransform(r, 0, 0, r, -x0 * r, -y0 * r);
    Z.over(own.g, f, (t, hour) => { t.save(); t.translate(ox, oy); t.scale(k, k); R.house(t, one, v, R.lights(hour, true), { i: 0, e: { c: 'h1', b: 0, n: 1, f: { 0: b.gift.f }, d: {}, r: {}, out: 1 } }); t.restore(); });
    g.drawImage(own.c, x0, y0, w, h);
    own.c.width = own.c.height = 0;
  }
  // where stand() puts it: the middle of the house and its size, in the measures of the picture
  function spot(f, b) {
    const X = [], Y = [], up = Math.max(6, b.h || 9) * f.z * 0.8;
    for (const q of b.p) { const p = f.P(q[0], q[1]); X.push(p[0]); Y.push(p[1]); }
    const x0 = Math.min(...X), x1 = Math.max(...X), y0 = Math.min(...Y) - up, y1 = Math.max(...Y);
    return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0 };
  }

  // ================ the page of an answer ================
  // one house by itself, on its bit of pavement
  const ONE = { h: 12.5, p: [[0, 0], [13, 0], [13, 9], [0, 9], [0, 0]] };
  function alone(w, h, f, hue) {
    const r = Math.min(3, root.devicePixelRatio || 1), s = sheet(w, h, r, 'tz-ga-c'), g0 = shape(ONE, hue), v = R.view(g0, w * 0.86, h * 0.9), hour = root.TzHour ? root.TzHour.hour() : new Date().getHours();
    v.bs[0].col = COLOURS[hue] || COLOURS[0];
    s.g.translate((w - (v.w || w * 0.86)) / 2, h * 0.96 - (v.h || h * 0.9));
    const q = v.ground;
    s.g.beginPath(); q.forEach((p, i) => { if (i) s.g.lineTo(p[0], p[1]); else s.g.moveTo(p[0], p[1]); }); s.g.closePath();
    s.g.lineJoin = 'round'; s.g.lineWidth = 9; s.g.strokeStyle = '#d9ccb0'; s.g.fillStyle = '#d9ccb0'; s.g.stroke(); s.g.fill();
    R.house(s.g, v.bs[0], v, R.lights(hour >= 21 || hour < 7 ? 21 : 12, true), { i: 0, e: { c: 'h1', b: 0, n: 1, f: { 0: f }, d: {}, r: {}, out: 1 } });
    return s.c;
  }
  // six façades that are nothing like each other
  const SIX = ['lisboa', 'contraventanas', 'ladrillo', 'macetas', 'habana', 'amsterdam'];
  function answer(host, x) {
    const lang = x.lang || 'es', T = (a, b, c) => { if (lang === 'pt') return c; return lang === 'es' ? a : b; }, o = { f: SIX[0], h: 1, s: 0, n: x.n };
    const box = el('div', 'tz-ga'), stage = el('div', 'tz-ga-stage'), say = el('p', 'tz-ga-say'), panel = el('div', 'tz-ga-panel'), faces = el('div', 'tz-ga-faces'), dots = el('div', 'tz-ga-dots'), words = el('div', 'tz-ga-words'), foot = el('div', 'tz-ga-foot');
    const btn = (cls, text, fn) => { const b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', fn); return b; };
    let shut = false, had = null, sending = false;
    box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', T('Contestar con una casa', 'Answer with a house', 'Responder com uma casa'));
    const put = (jump) => {
      if (shut || !stage.clientWidth) return;
      let c = null;
      try { c = alone(stage.clientWidth, Math.max(80, stage.clientHeight - 58 - (Number.parseFloat(root.getComputedStyle(stage).paddingTop) || 0)), o.f, o.h); } catch (e) { if (x.oops) x.oops(e); return; }
      if (had) had.remove();
      had = c; stage.prepend(c);
      if (jump) run(c, [{ transform: 'scale(1.05,.95)' }, { transform: 'scale(.985,1.02)', offset: 0.5 }, { transform: 'none' }], { duration: 260, easing: 'ease-out', fill: 'none' });
    };
    const press = (l, k, v) => { for (const b of l.children) b.setAttribute('aria-pressed', String(b.dataset[k] === String(v))); };
    const mine = () => { press(faces, 'f', o.f); press(dots, 'h', o.h); press(words, 's', o.s); say.textContent = lineBack(o.s, lang); };
    const pick = (k, v) => { if (sending) { return; } o[k] = v; mine(); if (k === 's') { run(say, [{ transform: 'scale(.94)', opacity: 0.4 }, { transform: 'none', opacity: 1 }], { duration: 200, easing: 'ease-out', fill: 'none' }); } else put(true); if (x.tap) x.tap(); };
    faces.append(...SIX.map((id) => { const b = btn('tz-ga-f', '', () => pick('f', id)); b.dataset.f = id; b.setAttribute('aria-label', F.name(id, lang)); b.append(F.thumb(id, 60, 74, 0)); return b; }));
    dots.append(...COLOURS.slice(0, 5).map((c, i) => { const b = btn('tz-ga-d', '', () => pick('h', i)); b.dataset.h = i; b.style.background = c; b.setAttribute('aria-label', T('Color ', 'Colour ', 'Cor ') + (i + 1)); return b; }));
    words.append(...BACK.map((l, i) => { const b = btn('tz-ga-w', lineBack(i, lang), () => pick('s', i)); b.dataset.s = i; return b; }));
    const go = btn(x.cta || 'go', T('Enviar', 'Send', 'Enviar'), () => {
      if (sending) return;
      sending = true; go.disabled = true;
      Promise.resolve(x.send(urlBack(packBack(o), lang), lineBack(o.s, lang))).then((ok) => ok, () => false).then((ok) => {
        sending = false; go.disabled = false;
        if (shut || !ok) return;
        box.classList.add('tz-ga-sent'); sized();
        foot.replaceChildren(el('p', 'tz-ga-ok', typeof ok === 'string' ? ok : T('Tu casa ya está en camino.', 'Your house is on its way.', 'Sua casa já está a caminho.')), ...(x.done || []), btn('tz-ga-again', T('Enviar otra vez', 'Send again', 'Enviar de novo'), () => { box.classList.remove('tz-ga-sent'); sized(); foot.replaceChildren(go); }));
      });
    });
    const back = btn('tz-ga-x', '', () => { if (x.back) x.back(); });
    back.setAttribute('aria-label', T('Volver', 'Back', 'Voltar'));
    foot.append(go); stage.append(say); panel.append(faces, dots, words, foot); box.append(stage, back, panel); host.append(box);
    mine(); put(false);
    const came = () => { put(false); for (const b of faces.children) b.replaceChildren(F.thumb(b.dataset.f, 60, 74, 0)); };
    live.add(came);
    let t = 0;
    const sized = () => { clearTimeout(t); t = setTimeout(() => put(false), 160); };
    root.addEventListener('resize', sized);
    run(box, [{ opacity: 0, transform: 'translateY(26px)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'ease-out', fill: 'none' });
    return { box, close() { if (shut) { return; } shut = true; clearTimeout(t); live.delete(came); root.removeEventListener('resize', sized); if (had) had.width = had.height = 0; box.remove(); } };
  }
  // a street of the city `id` with a name, a house of ordinary size on it, the nearest to the middle
  function any(d, id, o) {
    let best = -1, near = 1e9;
    d.C.B.forEach((b, i) => {
      if (!house(b) || b.cut || b.p.length > 9 || !(b.h > 9 && b.h < 20)) return;
      const a = areaOf(b.p), m = middle(b.p), far = Math.hypot(m[0], m[1]);
      if (a > 130 && a < 420 && far < near && street(d.C, d.G, i)) { near = far; best = i; }
    });
    if (best < 0) throw new Error('no house');
    const m = middle(d.C.B[best].p);
    return { c: id, x: Math.round(m[0]), y: Math.round(m[1]), f: o ? o.f : F.def(id, best), h: o ? o.h : 1, s: o ? o.s : 0 };
  }
  // the sentences that speak of a street are not true on another one
  const LOCAL = [0, 3, 5];
  const elsewhere = (o, where, lang) => {
    if (o && !LOCAL.includes(o.s)) return undefined;
    if (lang === 'pt') return 'Uma casa numa rua de ' + where;
    return (lang === 'es' ? 'Una casa en una calle de ' : 'A house on a street in ') + where;
  };
  const COLOURS = ['#4c8fe6', '#ffb938', '#f26d57', '#2cb597', '#86c63f', '#a07bea'];   // street.js COL
  root.TzGift = { ...RULES, COLOURS, make, answer, alone, spot, street, aim, stand, any, elsewhere };
})(typeof window !== 'undefined' ? window : globalThis);
