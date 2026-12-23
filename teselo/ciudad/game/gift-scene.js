/* Teselo 1.9.0 L6 F3 «A house for somebody»: the link, and what the person who opens it sees: a real street from above at this hour, with
 * its houses pale, and one that comes down on it in colour with its light on. ONE painter for the web page of the link (cesio.es/teselo/r/casa/,
 * products/tools/web_city/casa.js), for whoever makes the house (gift-house.js) and for a player who gets one.
 *   window.TzGift = { ...rules, make(host, d, o, x) }
 *   o, a house for somebody = { c: a city of the game ('granada') or a town ('g2517117'), or sq: [row, col] of the 0.002 degree square that
 *     gamekit-api city_area.py draws; x, y: the middle of the building in the metres of that map; f: façade id ('own:=' + its 41 signs for
 *     one of the player's own); h: 0-5 the wall's colour (street.js COL); s: 0-7 the sentence }
 *   pack(o) -> its text, '' when it cannot be sent; unpack(text) -> o or null, NEVER an exception; url(text, lang); parse(address) -> text or ''
 *   find(C, x, y) -> the number of that building in the map C, or -1
 *   make -> { ready: Promise, play() -> Promise, rest(), dress(f, h), word(s), shot(w, h), close() }
 *     d = { C, G }: the map and its ground (street.js data()). x = { lang, hour, letter: false (no letter), foot: [elements under the sentence],
 *     name: false (no street sign), line: its own sentence, wait: ms to wait for the painted façade, thud(): the house touches the ground }
 *   any(d, id, o) -> a house (as o, or its own) on a street of the city id: for a link that cannot be read; elsewhere(o, city's name, lang) -> its
 *     sentence, undefined = o's own is still true there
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
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_', VER = 1, OWN = 63, OWN_LEN = 41, FAR = 2047;
  const PAGES = { es: 'casa', en: 'house', pt: 'rua' }, WEB = 'https://cesio.es/teselo/r/';
  const LET = 'abcdefghijklmnopqrstuvwxyz';
  const lineOf = (s, lang) => { const l = LINES[s] || LINES[0]; if (lang === 'pt') return l[2]; return lang === 'es' ? l[0] : l[1]; };
  // a check of twelve bits: a link cut or changed on its way is known as one
  function sum(bits, tail) {
    let h = 2166136261;
    for (const c of bits + '|' + tail) h = Math.imul(h ^ c.codePointAt(0), 16777619) >>> 0;
    return (h ^ (h >>> 12) ^ (h >>> 24)) & 4095;
  }
  const whole = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
  const put = (v, n) => v.toString(2).padStart(n, '0');
  function pack(o) {
    if (!o || !whole(o.x, -FAR, FAR) || !whole(o.y, -FAR, FAR) || !whole(o.h, 0, 5) || !whole(o.s, 0, LINES.length - 1)) return '';
    const c = String(o.c || ''), own = String(o.f || '').startsWith('own:='), tail = own ? o.f.slice(5) : '', face = own ? OWN : FACES.indexOf(o.f);
    if (face < 0 || (own && !new RegExp('^[\\w-]{' + OWN_LEN + '}$').test(tail))) return '';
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
    if (!whole(check, 0, 4095) || check !== sum(b.slice(0, end), tail) || tail.length !== (own ? OWN_LEN : 0)) return null;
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
  const RULES = { FACES, LINES, PAGES, pack, unpack, url, parse, find, blockOf, middle, areaOf, outer, house, shape, line: lineOf };
  if (typeof module !== 'undefined' && module.exports) { module.exports = RULES; return; }

  // ================ the scene ================
  const doc = root.document, S = root.TzStreet, Z = root.TzScene, F = root.TzFacades, E = root.TzEnds;
  if (!S || !Z || !F || !E) return;
  const R = S.rules, COL_VIEW = 150, MX = 46, UP = 24, DOWN = 34, PX = 1500000, REACH = 230;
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
  // the street a building stands on, by the names of the map; '' when it has none
  function street(C, G, n) { return R.streetsOf({ B: C.B, K: [{ b: [n] }] }, G, 0)[0] || ''; }

  const live = new Set();
  F.ready(() => { for (const f of live) f(); });                    // a painted façade has come
  function make(host, d, o0, x0) {
    const x = x0 || {}, o = { ...o0 }, lang = x.lang || 'es', n = find(d.C, o.x, o.y), G0 = d.G || d.C.G || null;
    if (n < 0) throw new Error('no such house');
    const box = el('div', 'tz-gs'), far = el('div', 'tz-gs-far'), move = el('div', 'tz-gs-move'), cam = el('div', 'tz-gs-cam');
    const letter = x.letter === false ? null : el('div', 'tz-gs-letter'), text = el('p', 'tz-gs-line'), by = el('small', 'tz-gs-by', '© OpenStreetMap contributors');
    let gone = false, turn = 0, now = null, ends = [], played = false, here = null;
    move.append(cam); box.append(far, move);
    const name = x.name === false ? '' : street(d.C, G0, n);
    if (letter) {
      if (name) { const s = el('b', 'tz-gs-sign'); s.append(el('span', '', name)); letter.append(s); }
      letter.append(text, ...(x.foot || []), by);
      box.append(letter);
    } else box.append(by);
    text.textContent = x.line === undefined ? lineOf(o.s, lang) : x.line;
    host.append(box);

    function lightNow() {
      const at = new Date(), hour = x.hour === undefined ? at.getHours() : x.hour;
      if (x.hour !== undefined) at.setHours(hour, 0, 0, 0);
      return { hour, L: Z.light({ at: at.getTime(), hour, ll: x.hour === undefined && d.C.ll ? d.C.ll : null }) };
    }
    // where everything goes: the world is larger than the screen, so that a finger can move it a little
    function layout() {
      const w = box.clientWidth, h = box.clientHeight, foot = letter ? Math.max(h * 0.42, h - letter.offsetHeight) : h - 14, b = d.C.B[n], g = shape(b, o.h);
      if (!w || !h || !g) throw new Error('no room');
      const v = R.view(g, COL_VIEW, COL_VIEW), one = v.bs[0], top = 8, high = foot - top;
      let z = Math.max(3.3, Math.min(8, w / 78, high / 100));
      const xs = one.polys[0].map((q) => q[0]), ys = one.polys[0].map((q) => q[1]), wide = (Math.max(...xs) - Math.min(...xs)) / v.s, tall = (one.up + Math.max(...ys) - Math.min(...ys)) / v.s;
      z = Math.max(1.6, Math.min(z, w * 0.62 / wide, high * 0.6 / tall));   // a tower, or a block of flats as long as the street: from further away
      const W = Math.round(w + 2 * MX), H = Math.round(h + UP + DOWN), k = z / v.s, cx = W / 2, cy = UP + top + high * 0.8;   // cy: the lowest point of its pavement
      const f = Z.place(v, g, W, H, k, cx - (Math.min(...xs) + Math.max(...xs)) / 2 * k, cy - Math.max(...ys) * k);
      const hz = Math.round(UP + top + high * 0.24);
      return { w, h, W, H, f, v, one, g, sky: { W, H: Math.round(hz + 40), hz, top: UP + top, foot: UP + foot }, r: Math.min(root.devicePixelRatio || 1, 2, Math.sqrt(PX / (W * H))) };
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
      const near = cl(Z.around({ B: d.C.B, K: [{ b: [n], x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) }] }, 0, REACH, G0));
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
      const pale = 0.26 * (1 - L.k * 0.8), veil = (g) => { g.save(); g.globalCompositeOperation = 'source-atop'; g.fillStyle = 'rgba(255,248,234,' + pale.toFixed(3) + ')'; g.fillRect(0, 0, W, H); g.restore(); };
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
      const c = run(cam, [{ transform: 'scale(1.1)' }, { transform: 'none' }], { duration: 2300, easing: 'cubic-bezier(.2,.6,.2,1)' });
      ends.push(c);
      await later(700);
      if (gone || now !== P) return;
      P.dark.c.style.opacity = '1';
      const drop = -(P.at.y + P.at.h - 30);
      await over(run(P.dark.c, [{ transform: 'translateY(' + drop + 'px)' }, { transform: 'none' }], { duration: 560, easing: 'cubic-bezier(.5,0,.9,.5)' }), 560, 'gift_fall');
      if (gone || now !== P) return;
      if (x.thud) { try { x.thud(); } catch (e) { fail(e); } }
      dust();
      run(P.back.c, [{ transform: 'none' }, { transform: 'translateY(3px)', offset: 0.35 }, { transform: 'none' }], { duration: 260, easing: 'ease-out', fill: 'none' });
      const sit = [{ transform: 'scale(1.07,.86)' }, { transform: 'scale(.97,1.05)', offset: 0.5 }, { transform: 'none' }];
      await over(run(P.dark.c, sit, { duration: 340, easing: 'ease-out', fill: 'none' }), 340, 'gift_sit');
      await later(420);
      if (gone || now !== P) return;
      P.lit.c.style.opacity = '1'; P.halo.style.opacity = String(P.glow);
      run(P.halo, [{ opacity: 0 }, { opacity: P.glow }], { duration: 900, easing: 'ease-out', fill: 'none' });
      await over(run(P.lit.c, [{ opacity: 0 }, { opacity: 1 }], { duration: 620, easing: 'ease-out', fill: 'none' }), 620, 'gift_light');
      if (gone || now !== P) return;
      P.busy = 0;
      see(false, true); smoke();
      if (letter) letter.classList.add('on');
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
  root.TzGift = { ...RULES, COLOURS, make, street, stand, any, elsewhere };
})(typeof window !== 'undefined' ? window : globalThis);
