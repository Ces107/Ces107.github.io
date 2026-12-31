/* Teselo 1.9.0 «Levels to city»: every Aventura level won for the first time raises one real building of a real block of the
 * player's own city (OpenStreetMap contributors, ODbL: mundo/city/<id>.js). A whole block is the player's in «Ciudad».
 *   window.TzStreet = { onWin(level, stars, el), home(el), city(M, id), expects(level), add(id, part), repaint() }
 *     onWin  the win screen: el (96 px high at most; el.dataset.w, h: a picture of that size with its words under it) gets the block, the
 *            new building drops in its place; el.dataset.done = '1' when nothing more comes from the street
 *     before(level, el)   the block as it stood before that win, for the first frame of the result
 *     home   the Ciudad card of Inicio: a canvas and a line; empty while there is nothing to show
 *     city   mundo/core.js, each time a city opens: the finished blocks go into the city's own save
 *     add    what others put on the block and on the result (LAYERS and TURNS below say in which order):
 *            add(id, { paint(g, v, o), sig(), home(ui), strip(ui), news(r), closed(ui, e), finished(r), visit(el), speaking() }),
 *            every one optional.
 *            o = { up, whole, e, hour } (hour: the phone's, where the picture follows the time of day: Inicio; else undefined)
 *            paint     its layer: v = view(), o.up = buildings standing, o.whole, o.e = the finished block's record (null: in work)
 *            sig       a string that changes when Inicio has to be painted again
 *            home      Inicio has just been painted: ui = strip()
 *            strip     a result's strip has come to rest: a small mark of its own beside whatever has the turn
 *            news      the result of a won level, r = { level, whole, built }: null, or the function(ui) that shows its one new
 *                      thing. Asking changes nothing; what is not shown now is asked again at the next result
 *            closed    a block has just been finished on a result: ui = its strip, e = its record; after its news
 *            finished  every Aventura level that ends, won or lost (the platform's 'finished'); visit: Inicio is shown; speaking: true = it has the word on Inicio
 *     expects  true = the result of this won level has something to show here
 *     left     { street, left, of } = the buildings the block in work still needs, or null (no name yet, nothing left)
 *     due(level) true = the building of this level is up and nobody has seen it rise yet (kept in the save: s.sl)
 *     stage, rehome, cityName, topCities, findCity, makeTown, close3: the first three levels in one take (game/take.js), at the end
 *     going(id), move(plan), owns(id)   «Change city»: what would go there and where it would stand (nothing written), that done, and its one requirement (move.js)
 *     lookOf(e) the look of a finished block, the one form everybody uses (server, widget, web page): { f: { house: façade }, d: { house: shop }, r: { house: roof } },
 *              its e.f, e.d and e.r and nothing else (never where it is)
 *     picture(e | null, w, h, hour) the block painted on its ground under its sky, a canvas (street-picture.js)
 *     block(e) the shapes of the finished block e (a record of state().L) -> Promise; stands() the block Inicio shows now
 * The count is booked by the platform's own 'finished' (a result nobody looked at counts too); onWin only shows it.
 * State: P.data.street (in the game's save, so in the cloud): { v, l: last level counted, i: blocks finished, k: buildings up in
 * this one, n: buildings it needs, w: 1 = the welcome block of a player from before 1.9.0, c: city, b: block, s: street,
 * h: city to go on in, m: 1 = moved to the city the player chose (2: by hand, «Change city»), gone: [[city, block]] places left, L: [finished blocks] }. The shapes of the block in work and
 * of the last one stay on the phone (localStorage tz_street), so Inicio paints them without the city's 130 KB file.
 * Numbers and reasons: gamekit/coord/v190/STREET.md. HQ: city.street { on }. */
(function (root) {
  'use strict';
  const NEED = [3, 6, 7, 8, 9, 10, 11, 12], NEED_MAX = 14, WELCOME = 8, OLD_FROM = 5, KEEP = 60, SHARE = 0.4;
  const COL = ['#4c8fe6', '#ffb938', '#f26d57', '#2cb597', '#86c63f', '#a07bea'];   // the player's own houses, as the city paints them (mundo/look.js TILES)
  // the cities of each country, biggest first: the first one is where a player starts (the same rule as mundo/cities.js def)
  const CITIES = {
    ES: 'madrid barcelona valencia sevilla zaragoza malaga murcia palma laspalmas bilbao alicante cordoba valladolid vigo gijon acoruna granada sansebastian pamplona santander salamanca',
    MX: 'mexico guadalajara monterrey puebla merida queretaro', CO: 'bogota medellin cali barranquilla', PE: 'lima', CL: 'santiago',
    AR: 'buenosaires cordobaar rosario mendoza laplata mardelplata tucuman', UY: 'montevideo', EC: 'quito', VE: 'caracas', CU: 'lahabana', PY: 'asuncion',
    CR: 'sanjose', GT: 'guatemala', BO: 'lapaz', DO: 'santodomingo', BR: 'saopaulo riodejaneiro belohorizonte salvador fortaleza recife portoalegre curitiba manaus',
    PT: 'lisboa porto'
  };
  // where they are, in the same order (latitude, longitude): the one nearest to the player's own home (cityHere)
  const AT = {
    ES: [40.4, -3.7, 41.4, 2.2, 39.5, -0.4, 37.4, -6, 41.7, -0.9, 36.7, -4.4, 38, -1.1, 39.6, 2.7, 28.1, -15.4, 43.3, -2.9, 38.3, -0.5, 37.9, -4.8, 41.7, -4.7, 42.2, -8.7, 43.5, -5.7, 43.4, -8.4, 37.2, -3.6, 43.3, -2, 42.8, -1.6, 43.5, -3.8, 41, -5.7],
    MX: [19.4, -99.1, 20.7, -103.3, 25.7, -100.3, 19, -98.2, 21, -89.6, 20.6, -100.4], CO: [4.7, -74.1, 6.2, -75.6, 3.4, -76.5, 11, -74.8], PE: [-12, -77], CL: [-33.4, -70.7],
    AR: [-34.6, -58.4, -31.4, -64.2, -32.9, -60.7, -32.9, -68.8, -34.9, -58, -38, -57.6, -26.8, -65.2], UY: [-34.9, -56.2], EC: [-0.2, -78.5], VE: [10.5, -66.9], CU: [23.1, -82.4], PY: [-25.3, -57.6],
    CR: [9.9, -84.1], GT: [14.6, -90.5], BO: [-16.5, -68.1], DO: [18.5, -69.9], BR: [-23.6, -46.6, -22.9, -43.2, -19.9, -43.9, -13, -38.5, -3.7, -38.5, -8, -34.9, -30, -51.2, -25.4, -49.3, -3.1, -60],
    PT: [38.7, -9.1, 41.1, -8.6]
  };
  function nearestCity(ll) {
    let best = '', d = Infinity;
    for (const cc of Object.keys(CITIES)) CITIES[cc].split(' ').forEach((id, i) => {
      const y = AT[cc][i * 2] - ll[0], x = (AT[cc][i * 2 + 1] - ll[1]) * Math.cos(ll[0] * Math.PI / 180), k = x * x + y * y;
      if (k < d) { d = k; best = id; }
    });
    return best;
  }
  const ZONES = {
    'Europe/Madrid': 'ES', 'Atlantic/Canary': 'ES', 'Africa/Ceuta': 'ES', 'America/Bogota': 'CO', 'America/Lima': 'PE',
    'America/Santiago': 'CL', 'America/Punta_Arenas': 'CL', 'America/Montevideo': 'UY', 'America/Guayaquil': 'EC',
    'America/Caracas': 'VE', 'America/Havana': 'CU', 'America/Asuncion': 'PY', 'America/Costa_Rica': 'CR',
    'America/Guatemala': 'GT', 'America/La_Paz': 'BO', 'America/Santo_Domingo': 'DO',
    'Europe/Lisbon': 'PT', 'Atlantic/Madeira': 'PT', 'Atlantic/Azores': 'PT', 'America/Buenos_Aires': 'AR', 'America/Cordoba': 'AR'
  };
  const Z_MX = /^America\/(Mexico_City|Monterrey|Merida|Cancun|Chihuahua|Ciudad_Juarez|Tijuana|Hermosillo|Mazatlan|Matamoros|Bahia_Banderas|Ojinaga)$/;
  const Z_BR = /^America\/(Sao_Paulo|Bahia|Fortaleza|Recife|Belem|Maceio|Araguaina|Santarem|Manaus|Cuiaba|Campo_Grande|Porto_Velho|Boa_Vista|Rio_Branco|Eirunepe|Noronha)$/;
  const TOWN = /^g\d{1,11}$/;
  // 1.9.0 «Your real street»: a block at home has c = 'h1' .. 'h9' and an empty name in the save, which goes to the cloud. What 'h1' is
  // (town, street, first block, names) stays on the phone: localStorage tz_home and the area's map in IndexedDB (game/street-home.js).
  // It is PRIVATE: never sent to the server, never in the public map, a duel, a ranking, a link, a notification, an event or a log line.
  const HOME = /^h\d$/;
  const NO_STREET = /^(transmetro|transmilenio|mio|metro\S*)$/i;   // a bus line the map draws as a street

  // ================ the rules (no page: node test/street.test.js) ================
  const need = (i) => (i < NEED.length ? NEED[i] : NEED_MAX);
  function zoneCountry(tz) {
    if (ZONES[tz]) return ZONES[tz];
    if (Z_MX.test(tz)) return 'MX';
    if (Z_BR.test(tz)) return 'BR';
    return /^America\/Argentina\//.test(tz) ? 'AR' : '';
  }
  // the player's country: the profile's, the phone's time zone, the language's region; a phone in another American country: Mexico
  function countryOf(profile, tz, lang) {
    const cc = String(profile || '').toUpperCase();
    if (CITIES[cc]) return cc;
    const z = zoneCountry(String(tz || '')), reg = (String(lang || '').split('-')[1] || '').toUpperCase();
    if (z) return z;
    if (CITIES[reg]) return reg;
    return /^America\//.test(String(tz || '')) ? 'MX' : 'ES';
  }
  const cityFor = (cc) => (CITIES[cc] || CITIES.ES).split(' ')[0];
  // the city after `id` in its country (id has no free block left); a town's: the first of cc
  function nextCity(id, tried, cc) {
    const l = (Object.values(CITIES).find((x) => x.split(' ').includes(id)) || CITIES[cc] || CITIES.ES).split(' ');
    const at = l.indexOf(id), ring = [...l.slice(at + 1), ...l.slice(0, Math.max(0, at))];
    return ring.find((x) => !tried.includes(x)) || '';
  }
  // the city after `id`: first the neighbourhoods of the same city that have room (nb: the server's {of: the city, l: [{id, name, free}]}, nearest
  // first; it says nothing while HQ has them off), then the next city of the country
  function onward(id, tried, nb, cc) {
    const l = nb && Array.isArray(nb.l) ? nb.l : [], x = l.find((q) => q && TOWN.test(q.id) && q.free > 0 && !tried.includes(q.id));
    return x ? x.id : nextCity((nb && nb.of) || id, tried, cc);
  }
  // n whole blocks for one player and only `here` places in this city: the nearest neighbourhood where they all fit, side by side. '' = they stay
  function together(n, here, nb) {
    const x = here < n && nb && Array.isArray(nb.l) ? nb.l.find((q) => q && TOWN.test(q.id) && q.free >= n) : null;
    return x ? x.id : '';
  }
  // a new state. unlocked = the level the player would play now: from OLD_FROM on, a player from before 1.9.0 gets a whole block
  function fresh(unlocked) {
    const u = Math.max(1, Math.trunc(Number(unlocked) || 1)), old = u >= OLD_FROM;
    return { v: 1, l: u - 1, i: 0, k: old ? WELCOME : 0, n: old ? WELCOME : NEED[0], w: old ? 1 : 0, c: '', b: -1, s: '', L: [] };
  }
  // a level won: the first time only, one building. -> false when it raises nothing. A block still waiting to be closed (its
  // city file has not loaded yet) keeps the extra buildings for the next one (x)
  function win(s, level) {
    const n = Math.trunc(Number(level) || 0);
    if (n <= s.l) return false;
    s.l = n;
    if (s.k < s.n) s.k++; else s.x = (s.x || 0) + 1;
    return true;
  }
  // 1.9.0 L5 F5: one more house that no level raised (house2.js: a video). l and sl are left alone: the next level still raises its own.
  // t = the token of that video: the same one asked for twice (the app died after paying) adds nothing. hx = all of them so far, for the
  // server: it knows from which level a block can be finished. -> false when that token has been paid
  function extra(s, t) {
    const h = s.h2 || (s.h2 = {});
    if (!t || h.t === t) return false;
    h.t = t;
    s.hx = (s.hx || 0) + 1;
    if (s.k < s.n) s.k++; else s.x = (s.x || 0) + 1;
    return true;
  }
  // the block is whole: written down, and the next one starts (with the buildings won meanwhile)
  function close(s, now, alts) {
    s.i++;
    const e = { c: s.c, b: s.b, s: s.s, i: s.i, n: s.n, l: s.l, t: Math.round(now / 1000), z: 0, a: alts || [] };
    if (s.hx > 0) e.hx = s.hx;
    if (s.was) { e.was = s.was; delete s.was; }
    if (s.hp) { e.hp = s.hp; delete s.hp; }   // the houses that somebody won for the player (ask.js): [[house, face], ...]
    s.L.push(e);
    if (s.L.length > KEEP) s.L.splice(0, s.L.length - KEEP);
    s.n = need(s.i); s.k = Math.min(s.n, s.x || 0); s.x = Math.max(0, (s.x || 0) - s.k);
    s.b = -1; s.w = 0;
    return e;
  }

  // ---------------- shapes ----------------
  const areaOf = (p) => { let a = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) a += p[j][0] * p[i][1] - p[i][0] * p[j][1]; return a / 2; };
  function midOf(p) { let x = 0, y = 0; for (const q of p) { x += q[0]; y += q[1]; } return [x / p.length, y / p.length]; }
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  // the side of p where (x - at) · d <= 0 (Sutherland-Hodgman on one line)
  function clip(p, at, d) {
    const out = [], side = (q) => (q[0] - at[0]) * d[0] + (q[1] - at[1]) * d[1];
    for (let i = 0; i < p.length; i++) {
      const a = p[i], b = p[(i + 1) % p.length], sa = side(a), sb = side(b);
      if (sa <= 0) out.push(a);
      if ((sa < 0 && sb > 0) || (sa > 0 && sb < 0)) { const t = sa / (sa - sb); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
    }
    return out;
  }
  // its long side's direction (the longest wall)
  function longWall(p) {
    let best = [1, 0], len = 0;
    p.forEach((a, i) => { const b = p[(i + 1) % p.length], l = dist(a, b); if (l > len) { len = l; best = [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; } });
    return best;
  }
  // one footprint cut across its longer way into two of about the same size
  function halves(p) {
    const u = longWall(p), v = [-u[1], u[0]], span = (d) => { const l = p.map((q) => q[0] * d[0] + q[1] * d[1]); return [Math.min(...l), Math.max(...l)]; };
    const su = span(u), sv = span(v), d = su[1] - su[0] >= sv[1] - sv[0] ? u : v, m = d === u ? su : sv, whole = Math.abs(areaOf(p));
    let lo = m[0], hi = m[1];
    for (let i = 0; i < 12; i++) {
      const x = (lo + hi) / 2;
      if (Math.abs(areaOf(clip(p, [d[0] * x, d[1] * x], d))) < whole / 2) lo = x; else hi = x;
    }
    const at = [d[0] * lo, d[1] * lo];
    return [clip(p, at, d), clip(p, at, [-d[0], -d[1]])];
  }
  const part = (polys, h, c) => ({ polys, h, c, a: polys.reduce((s, p) => s + Math.abs(areaOf(p)), 0), m: midOf(polys.reduce((l, p) => l.concat(p), [])) });
  // the smallest one goes with its nearest neighbour
  function joinOne(l) {
    const i = l.reduce((m, x, j) => (x.a < l[m].a ? j : m), 0), x = l.splice(i, 1)[0];
    const j = l.reduce((m, y, q) => (dist(y.m, x.m) < dist(l[m].m, x.m) ? q : m), 0), y = l[j];
    l[j] = part(y.polys.concat(x.polys), (y.h * y.a + x.h * x.a) / Math.max(1, y.a + x.a), y.c);
  }
  // the biggest one (a footprint as large as the whole block in some maps) becomes two houses, one a little taller
  function cutOne(l) {
    const i = l.reduce((m, x, j) => (x.a > l[m].a ? j : m), 0), x = l.splice(i, 1)[0];
    const q = x.polys.length > 1 ? [x.polys.slice(0, 1), x.polys.slice(1)] : halves(x.polys[0]).map((p) => [p]);
    if (q.some((g) => g.some((p) => p.length < 3))) { l.push(x); return false; }
    q.forEach((g, j) => l.push(part(g, x.h * (j ? 1.1 : 0.92), (x.c + j * 2 + l.length) % COL.length)));
    return true;
  }
  // the map's own slant (mundo/core.js cam r 0.62, t 0.92): the block has one shape everywhere, on the card, on a result and in the city
  const TURN = 0.62, TILT = 0.92, TC = Math.cos(TURN), TS = Math.sin(TURN), TF = Math.cos(TILT);
  const north = (p) => p[0] * TS + p[1] * TC;   // back to front in that slant
  // block k of the city C in exactly n buildings, back to front (each new one stands before the ones that are up):
  // { o: [x, y], l: [[height dm, colour, [x, y, x, y...] dm, ...]] }, or null when its data is broken
  const art = () => root.TzBlockArt || null;                  // block-art.js: the relief, the courtyard, what stands on the roofs
  function shapes(C, k, n) {
    const K = C && C.K && C.K[k];
    if (!K || !K.b) return null;
    const colour = colourer(K);
    const l = K.b.map((i) => C.B[i]).filter((b) => b && b.p && b.p.length > 2).map((b) => {
      const p = dist(b.p[0], b.p[b.p.length - 1]) < 0.05 ? b.p.slice(0, -1) : b.p;   // the map's rings end where they start
      return part([p], b.h || 9, colour(midOf(p)));
    }).filter((x) => x.a > 1);
    if (!l.length) return null;
    while (l.length > n) joinOne(l);
    while (l.length < n) { if (!cutOne(l)) return null; }
    l.sort((a, b) => north(a.m) - north(b.m));
    const o = [K.x0, K.y0], dm = (p) => p.reduce((s, q) => s.concat(Math.round((q[0] - o[0]) * 10), Math.round((q[1] - o[1]) * 10)), []);
    const out = { o, l: l.map((x) => [Math.round(x.h * 10), x.c, ...x.polys.map(dm)]) }, y = art() ? art().yards(C, k) : [];
    if (y.length) out.y = y;                                    // the houses in its courtyard
    return out;
  }
  // the colour the building wears on the city's map: its nearest piece's (mundo/core.js pieceColour)
  function colourer(K) {
    const cx = (K.x1 - K.x0) / (K.nx || 1), cy = (K.y1 - K.y0) / (K.ny || 1), pc = K.pc || [];
    return (m) => {
      let bd = 1e9, c = 0;
      pc.forEach((s, z) => s.forEach((q) => { const d = Math.hypot(K.x0 + (q[0] + 0.5) * cx - m[0], K.y0 + (q[1] + 0.5) * cy - m[1]); if (d < bd) { bd = d; c = z % COL.length; } }));
      return c;
    };
  }

  // ---------------- which block ----------------
  function crc(str) { let h = 2166136261; for (const ch of String(str)) h = Math.imul(h ^ ch.codePointAt(0), 16777619) >>> 0; return h; }
  const centre = (k) => [(k.x0 + k.x1) / 2, (k.y0 + k.y1) / 2];
  // the blocks a level may build, best first: never a landmark (the guardians'), one in q.taken (another player's, mine, one
  // built before) or, with q.mine blocks built here already, more than SHARE of the city. q: { taken: Set, names: { block:
  // street }, street: the last one's, from: [block] it starts near, who: the player's id, n: buildings, mine, home: 1 = the player's own
  // area, which is nobody else's: every block of it may be built }
  // two blocks on both sides of a street (the rule of mundo/net.js: 46 m apart at most, side by side for 8 m)
  function touch(a, b) {
    const gx = Math.max(a.x0, b.x0) - Math.min(a.x1, b.x1), gy = Math.max(a.y0, b.y0) - Math.min(a.y1, b.y1);
    return (gx > -12 && gx <= 46 && -gy >= 8 && gx >= gy) || (gy > -12 && gy <= 46 && -gx >= 8);
  }
  // metres from the block K to the line [x, y, x, y ...] (decimetres, as the ground's streets G.r)
  function near(K, l) {
    let best = 1e9;
    for (let i = 2; i < l.length; i += 2) {
      const ax = l[i - 2] / 10, ay = l[i - 1] / 10, bx = l[i] / 10, by = l[i + 1] / 10, n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 6));
      for (let j = 0; j <= n; j++) {
        const x = ax + (bx - ax) * j / n, y = ay + (by - ay) * j / n;
        best = Math.min(best, Math.hypot(Math.max(K.x0 - x, 0, x - K.x1), Math.max(K.y0 - y, 0, y - K.y1)));
      }
    }
    return best;
  }
  function candidates(C, q) {
    const play = C.K.map((k, i) => [k, i]).filter((x) => x[0].pc && x[0].b), names = q.names || {}, same = {};
    if (!q.home && (q.mine || 0) >= Math.floor(play.length * SHARE)) return [];
    const free = play.filter((x) => (q.home || !x[0].lm) && !q.taken.has(x[1]));
    for (const x of free) { const s = names[x[1]]; if (s) same[s] = (same[s] || 0) + 1; }
    const from = (q.from || []).map((i) => C.K[i]).filter(Boolean).map(centre);
    const at = from.length ? from : [midOf(play.map((x) => centre(x[0])))];
    // 0: another one across the street, 1: only a landmark's block (Lisbon), 2: nothing
    const by = (l, x) => l.some((y) => y !== x && touch(x[0], y[0])), beside = (x) => (by(free, x) ? 0 : by(play, x) ? 1 : 2);
    const cost = (x) => {
      const m = centre(x[0]), s = names[x[1]] || '', b = x[0].b.length;
      let d = Math.min(...at.map((p) => dist(p, m)));
      if (!from.length) d = d * 0.5 + (crc((q.who || '') + ':' + (s || x[1])) % 1000) * 0.4;   // new players spread over the streets of the middle
      if (!from.length) d += beside(x) * 2500;                                // the first one: «Ciudad» offers the block next door
      if (s && s === q.street) d -= 1e4;                                   // the street goes on
      return d - Math.min(4, same[s] || 0) * 60 + (s ? 0 : 250) + Math.max(0, q.n - b) * 25;   // a long street, a name, real houses enough
    };
    const l = free.map((x) => [cost(x), x[1]]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((x) => x[1]), alone = new Set(l.filter((k) => lonely(C, k)));
    return alone.size ? [...l.filter((k) => !alone.has(k)), ...alone] : l;   // for everybody: on Inicio such a block floats in the middle of nothing
  }
  // nearly nothing is built round the block k, as far as Inicio shows: under LONE of the ground within ROUND metres of it is under a roof
  const ROUND = 60, LONE = 0.05, solitude = new WeakMap();   // city -> { block: is it }
  function lonely(C, k) {
    let known = solitude.get(C);
    if (!known) { known = { m: C.B.map((b) => (b && b.p && b.p.length > 2 ? [midOf(b.p), Math.abs(areaOf(b.p))] : null)), is: {} }; solitude.set(C, known); }
    if (known.is[k] === undefined) {
      const K = C.K[k], at = centre(K), own = new Set(K.b), r = Math.hypot(K.x1 - K.x0, K.y1 - K.y0) / 2, far = r + ROUND;
      const built = known.m.reduce((n, q, i) => (q && !own.has(i) && dist(q[0], at) < far ? n + q[1] : n), 0);
      known.is[k] = built < LONE * Math.PI * (far * far - r * r);
    }
    return known.is[k];
  }
  // the blocks l of C with those that look like a block first: houses round a yard, neither a strip nor a field with a house at each end
  function handsome(C, l) {
    const good = (k) => {
      const ps = C.K[k].b.map((i) => C.B[i]).filter((b) => b && b.p && b.p.length > 2).map((b) => b.p), pts = ps.flat();
      if (pts.length < 3) return false;
      const h = hull(pts), a = Math.abs(areaOf(h)), long = Math.max(...h.map((p) => Math.max(...h.map((q) => dist(p, q)))));
      return long < 190 && a > 0 && long * long / a < 3.4 && ps.reduce((n, p) => n + Math.abs(areaOf(p)), 0) / a > 0.34;
    };
    const ok = new Set(l.filter(good));
    return [...l.filter((k) => ok.has(k)), ...l.filter((k) => !ok.has(k))];
  }
  const cleanStreet = (s) => { const t = String(s || '').replace(/\s*\(.*\)$/, '').trim(); return NO_STREET.test(t) ? '' : t; };

  // the named streets a block of the city C stands on, the nearest first. G: its ground, r = [[width, name or 0, x, y, x, y...]], decimetres
  function streetsOf(C, G, k) {
    const pts = [], near = new Map();
    for (const i of (C.K[k] && C.K[k].b) || []) for (const p of (C.B[i] && C.B[i].p) || []) pts.push(p);
    for (const r of pts.length && G && Array.isArray(G.r) ? G.r : []) {
      const name = r[1] ? cleanStreet(r[1]) : '', w = r[0] / 2 + 16;
      if (!name) continue;
      for (let i = 2; i + 3 < r.length; i += 2) {
        const ax = r[i] / 10, ay = r[i + 1] / 10, ux = r[i + 2] / 10 - ax, uy = r[i + 3] / 10 - ay, l = ux * ux + uy * uy || 1;
        for (const p of pts) {
          const t = Math.max(0, Math.min(1, ((p[0] - ax) * ux + (p[1] - ay) * uy) / l)), far = Math.hypot(ax + ux * t - p[0], ay + uy * t - p[1]);
          if (far < w && far < (near.get(name) || 1e9)) near.set(name, far);
        }
      }
    }
    return [...near].sort((a, b) => a[1] - b[1]).map((x) => x[0]);
  }
  // two blocks in a row never bear the same name (1.9.0 L5 I1): with the last one on `was`, the next of this one's streets
  function nameOf(d, k, was) {
    const s = d.names[k] || streetsOf(d.C, d.G, k)[0] || '';   // (a town has no list of names: the nearest street of its own ground)
    return (s && s === was && streetsOf(d.C, d.G, k).find((x) => x !== was)) || s;
  }

  // ---------------- blocks that go to another city (move.js, and the first visit to the city) ----------------
  // a place in the city `id` (d: its file) for each block of `list` (records: n, was), each beside the one before. NOTHING IS WRITTEN
  // -> [{ b, s, a, g: its shapes }] in the same order, or null: not all of them fit. A block that stood there before gets its old place back when
  // it is free. q: { taken: Set, there: the finished blocks that stand there already, from: [block] the first one starts near, who }
  function seats(list, id, d, q) {
    const out = [], done = [], taken = new Set([...q.taken, ...q.there.map((e) => e.b)]), keep = new Set(q.keep || []);
    let last = q.by || q.there[q.there.length - 1];              // q.by: the block in work that is there already: the others near it
    // q.lead: the last of the list is the main building. It chooses first, so it stands in the same place whoever comes with it, and the others near it
    for (const e of q.lead && list.length ? [list[list.length - 1], ...list.slice(0, -1)] : list) {
      const l0 = handsome(d.C, candidates(d.C, { taken, names: d.names, street: last ? last.s : '', from: last ? [last.b] : q.from || [], who: q.who, n: e.n, mine: q.there.length + done.length })), l = [...l0.filter((b) => !keep.has(b)), ...l0.filter((b) => keep.has(b))];
      const was = e.was && e.was[0] === id ? l.indexOf(e.was[1]) : -1;
      if (was > 0) l.unshift(...l.splice(was, 1));
      let g = null;
      const at = l.findIndex((b) => { g = shapes(d.C, b, e.n); return !!g; });
      if (at < 0) return null;
      const x = { b: l[at], s: nameOf(d, l[at], last ? last.s : '') || cleanStreet((d.C.K[l[at]].names || [])[0]) };
      done.push(x);
      out[list.indexOf(e)] = { ...x, a: l.slice(at + 1, at + 6), g };
      taken.add(x.b);
      last = q.lead ? done[0] : x;
    }
    for (const x of out) x.a = x.a.filter((b) => !out.some((y) => y.b === b));   // if somebody has it already it never goes where another of these stands
    return out;
  }
  // the finished block e to the place x of the city `id`: its number, its houses and all that is on them stay; the server and the map hear of it.
  // s.gone = the places left, so that every phone with this save clears them from its own map. e.ls: lost in a battle: it is on no map
  function goes(s, e, id, x) {
    if (!HOME.test(e.c)) {
      e.was = [e.c, e.b];
      s.gone = [...(s.gone || []), e.was].filter((q) => q[0] !== id || q[1] !== x.b).slice(-120);
    }
    Object.assign(e, { c: id, b: x.b, s: x.s, z: e.ls ? 2 : 0, a: x.a, mv: 1 });
    for (const k of ['y', 'o', 'at']) delete e[k];
    if (s.lw) delete s.lw[e.i];                               // its houses without windows are others (life.js)
  }
  // a square repaired in the city `from`, where no block of theirs is left, is repaired in `id` too: square-page.js finds which one it is
  function squareGoes(s, from, id) {
    const q = (s.sq || {})[from];
    if (!q || !q.n || from === id || HOME.test(from) || s.L.some((e) => e.c === from) || ((s.sq[id] || {}).n > 0)) return;
    s.sq[id] = { n: q.n, d: q.d || 0 };
    delete s.sq[from];
  }
  // the block in work, with houses up, stands in the city `id` already: it stays as it is, and only the others can come
  const stays = (s, id) => s.k > 0 && s.b >= 0 && s.c === id;
  // what going() found is done: the finished blocks p.list to p.seats, the one in work (p.cur) to the last seat; the next levels build there
  function moved1(s, p) {
    const left = new Set(p.list.map((e) => e.c)), used = new Set(p.seats.map((x) => x.b));
    p.list.forEach((e, i) => goes(s, e, p.id, p.seats[i]));
    if (p.cur) {
      const x = p.seats[p.list.length];
      if (HOME.test(s.c)) delete s.was; else s.was = [s.c, s.b];
      Object.assign(s, { c: p.id, b: x.b, s: x.s, a: x.a });
    } else if (stays(s, p.id)) { if (s.a) s.a = s.a.filter((b) => !used.has(b)); } else { Object.assign(s, { c: p.id, b: -1, s: '' }); delete s.a; delete s.was; }
    s.h = ''; s.m = 2;                                          // 2: chosen by hand: a visit to another city does not take the next block there
    delete s.full; delete s.f0;
    for (const c of left) squareGoes(s, c, p.id);
  }
  // what goes: the main building (the block in work with houses up, else the last finished one); with `all`, their other finished blocks too, wherever
  // they are. A finished block of the player's private street never leaves it: only the next levels build in the other city
  function goers(s, id, all) {
    const cur = s.k > 0 && s.b >= 0, main = cur ? null : s.L[s.L.length - 1] || null, at = cur ? s.c : (main || s).c, open = (e) => e.c !== id && !HOME.test(e.c);
    const rest = s.L.filter((e) => e !== main && open(e));
    return { id, at, cur: cur && s.c !== id, main: main && open(main) ? main : null, rest: rest.length, list: [...(all ? rest : []), ...(main && open(main) ? [main] : [])] };
  }

  // ================ painting: the block in the map's slant, on one canvas ================
  const TALL = 1.1;   // a little taller than in the city (0.8): the picture is small
  const iso = (o, x, y) => [x * TC - y * TS, (x * TS + y * TC) * TF];
  const rgb = (h) => [1, 3, 5].map((i) => Number.parseInt(h.slice(i, i + 2), 16));
  const mix = (a, b, t) => { const p = rgb(a), q = rgb(b); return 'rgb(' + p.map((v, i) => Math.round(v + (q[i] - v) * t)).join(',') + ')'; };
  const dark = (h, f) => mix(h, '#2b1c12', 1 - f);
  function points(flat) { const l = []; for (let i = 0; i < flat.length; i += 2) l.push(iso(null, flat[i] / 10, flat[i + 1] / 10)); return l; }
  function hull(pts) {
    const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]), half = (l) => {
      const h = [];
      for (const q of l) {
        while (h.length > 1 && (h[h.length - 1][0] - h[h.length - 2][0]) * (q[1] - h[h.length - 2][1]) - (h[h.length - 1][1] - h[h.length - 2][1]) * (q[0] - h[h.length - 2][0]) <= 0) h.pop();
        h.push(q);
      }
      h.pop();
      return h;
    };
    return half(p).concat(half(p.reverse()));
  }
  // the block g fitted in w x h px: every building and where it stands, the same at each count
  function view(g, w, h) {
    const bs = g.l.map((x) => ({ up: Math.max(5, x[0] / 10) * TALL, col: COL[x[1]] || COL[0], polys: x.slice(2).map(points) }));
    const all = bs.reduce((l, b) => l.concat(...b.polys), []), xs = all.map((p) => p[0]), ys = all.map((p) => p[1]);
    const tops = Math.min(...bs.map((b) => Math.min(...b.polys.map((p) => Math.min(...p.map((q) => q[1])))) - b.up));
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(tops, ...ys), y1 = Math.max(...ys), pad = 9;
    const s = Math.min((w - pad * 2) / Math.max(1, x1 - x0), (h - pad * 2) / Math.max(1, y1 - y0));
    const ox = w / 2 - (x0 + x1) / 2 * s, oy = h - pad - 1 - y1 * s, at = (q) => [q[0] * s + ox, q[1] * s + oy];
    for (const b of bs) { b.up *= s; b.polys = b.polys.map((p) => p.map(at)); b.m = midOf(b.polys[0]); }
    let c = null, y = null;                                     // court: made when it is asked for (g.y may come later, with the city's file)
    return { bs, all: bs, s, w, h, g, ground: hull(all.map(at)), get court() { if (art() && (!c || y !== g.y)) { y = g.y; c = art().plan(this.all === bs ? { bs, s } : { bs: this.all, s }, g, (a, b) => at(iso(null, a, b))); } return c; } };
  }
  function trace(g, p, dy) { g.beginPath(); p.forEach((q, i) => { if (i) g.lineTo(q[0], q[1] - dy); else g.moveTo(q[0], q[1] - dy); }); g.closePath(); }
  function slab(g, v) {
    g.lineJoin = 'round';
    const edge = [[-3, 11, '#b39b74'], [0, 11, '#eadfc6'], [0, 7, '#f6eedb']];
    for (const [dy, wide, col] of art() ? edge : [[-5, 13, 'rgba(74,44,23,.16)'], ...edge]) {   // (block-art.js ground() throws the one shadow)
      g.strokeStyle = g.fillStyle = col; g.lineWidth = wide;
      trace(g, v.ground, dy); g.stroke(); g.fill();
    }
  }
  // a plot with nothing on it yet
  function plot(g, b) {
    g.lineWidth = 1; g.lineJoin = 'round';
    for (const p of b.polys) { trace(g, p, 0); g.fillStyle = '#dccdaa'; g.fill(); g.strokeStyle = '#c3b088'; g.stroke(); }
  }
  // the windows of one wall a -> z, up px high; lit(n) says which ones have their light on
  function panes(g, a, z, b, v, lit, only) {
    const len = Math.hypot(z[0] - a[0], z[1] - a[1]), cols = Math.floor(len / 5.2), rows = Math.floor((b.up - 2) / 5.4);
    if (cols < 1 || rows < 1 || len < 6) return;
    const w = Math.min(2.8, len / cols * 0.5) / len, ph = 2.8;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const on = lit(b, r * 7 + c * 3 + Math.round(a[0]));
        if (only && !on) continue;
        const t = (c + 0.5) / cols - w / 2, dy = b.up * (rows - r - 0.18) / rows, x = a[0] + (z[0] - a[0]) * t, y = a[1] + (z[1] - a[1]) * t - dy;
        const ex = (z[0] - a[0]) * w, ey = (z[1] - a[1]) * w;
        g.fillStyle = on ? '#ffe08a' : 'rgba(43,28,18,.42)';
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + ex, y + ey); g.lineTo(x + ex, y + ey + ph); g.lineTo(x, y + ph); g.closePath(); g.fill();
      }
    }
  }
  function walls(p, fn) {
    const ccw = areaOf(p) > 0;
    p.forEach((a, i) => { const z = p[(i + 1) % p.length]; if ((z[0] > a[0]) !== ccw) fn(ccw ? z : a, ccw ? a : z); });
  }
  // which façade the house x = { i, e } wears (e null: the block in work, dressed as its city), or '' = the plain house below
  function faceOf(x) {
    const F = root.TzFacades;
    if (!F || !F.on || !x || !F.on() || (x.e && x.e.who !== undefined)) return '';
    return F.of(x.e || state(), x.i);
  }
  // a house of several parts, the far ones first: what stands in front covers what is behind. Two parts are compared where one is before the
  // other on the screen (the x they share, at its middle): the one whose foot is lower there is nearer
  const ORDER = new WeakMap();
  function foot(p, x) {
    let y = -Infinity;
    p.forEach((a, i) => { const z = p[(i + 1) % p.length]; if (Math.min(a[0], z[0]) <= x && Math.max(a[0], z[0]) >= x) y = Math.max(y, a[0] === z[0] ? Math.max(a[1], z[1]) : a[1] + (z[1] - a[1]) * (x - a[0]) / (z[0] - a[0])); });
    return y;
  }
  function deep(polys) {
    if (polys.length < 2) return polys;
    let l = ORDER.get(polys);
    if (l) return l;
    const rest = polys.map((p) => { const xs = p.map((q) => q[0]); return { p, a: Math.min(...xs), z: Math.max(...xs), y: Math.max(...p.map((q) => q[1])) }; }).sort((a, b) => a.y - b.y);
    const before = (a, b) => { const x0 = Math.max(a.a, b.a), x1 = Math.min(a.z, b.z); return x1 - x0 > 0.5 && foot(a.p, (x0 + x1) / 2) < foot(b.p, (x0 + x1) / 2) - 0.01; };
    l = [];
    while (rest.length) { const i = rest.findIndex((a) => !rest.some((b) => b !== a && before(b, a))); l.push(rest.splice(Math.max(0, i), 1)[0].p); }
    ORDER.set(polys, l);
    return l;
  }
  const SHINE = new Map();   // lights() below, by the names facades.js gives them
  // (1.9.0 L10 I2) a generator, and so is all that paints a block: a piece from one `yield` to the next. Whoever has time takes them all (done), whoever has not
  // gives them to the queue (work.js, block-work.js): nobody paints a wall in another way
  const seen = (p) => { const l = []; walls(p, (a, z) => l.push([a, z])); return l; };
  function done(steps) { while (!steps.next().done); }
  function* dressed(g, b, v, lit, id, x) {
    const F = root.TzFacades, hue = b.col, o = { id, hue, hm: b.up / (v.s * TALL), lit: SHINE.get(lit) || 'none' }, iso = [TC * v.s, TS * TF * v.s, -TS * v.s, TC * TF * v.s], A = x ? art() : null, tone = F.tint(id, hue);
    for (const p of deep(b.polys)) {
      if (!A) {
        for (const [a, z] of seen(p)) { F.wall(g, a, z, b.up, { ...o, m: Math.hypot(z[0] - a[0], (z[1] - a[1]) / TF) / v.s, sun: (z[1] - a[1]) * (z[0] - a[0]) > 0 }); yield; }
        F.roof(g, p, b.up, { id, hue, iso });
        yield;
        continue;
      }
      const own = !!(x.e && x.e.r && x.e.r[x.i]), row = v.g && v.g.l[x.i], fm = row && v.all ? A.form(v.g, x.i, id) : null, part = fm ? (fm.parts.find((q) => q.of === b.polys.indexOf(p)) || {}).x : null;
      const crown = !own && part && part.kind !== 'flat' ? part : null, night = o.lit === 'bright' || o.lit === 'dim' || o.lit === 'few', cover = A.cover(id, hue, x.i);
      const at = v.all ? v.all.indexOf(v.bs[x.i]) : -1, up = x.up === undefined ? 0 : x.up;   // up = houses that stand; alone (a house near): nothing hides it
      for (const [a, z] of seen(p)) {
        if (at >= 0 && up && A.hidden(v, at, a, z, b.up, up)) continue;
        const m = Math.hypot(z[0] - a[0], (z[1] - a[1]) / TF) / v.s, sun = (z[1] - a[1]) * (z[0] - a[0]) > 0, grid = A.grid(id, m, o.hm);
        const how = { ...o, m, sun, grid };
        for (const f of F.makes(g, a, z, b.up, how)) { f(); yield; }   // its pictures, one a piece: the first time it is they that take long
        F.wall(g, a, z, b.up, how);
        yield;
        A.trim(g, a, z, b, v, { tone, light: mix(tone, '#ffffff', 0.62), shade: mix(tone, '#8d7486', 0.42), sun, fl: grid[1], fh: b.up / grid[1] });
        if (fm && fm.bay && !(x.e && x.e.ro && x.e.ro[x.i])) A.stand(g, a, z, b, v, { grid, m, sun, kind: fm.bay, night, tone, col: A.WOOD[fm.seed % A.WOOD.length], seed: fm.seed });
        yield;
      }
      const steep = crown && crown.kind !== 'attic', shade = () => { if (at >= 0 && row) A.top(g, p, b, v, at, { up: up || 1e9 }); };
      if (steep) { trace(g, p, b.up); g.fillStyle = cover; g.fill(); } else { F.roof(g, p, b.up, { id, hue, iso, col: cover }); shade(); }
      yield;
      const first = p === b.polys[0] && !own && v.all && v.all[x.i];
      if (first) { A.furnish(g, b, v, x.i, id, false); yield; }
      if (crown) A.crown(g, v, b, x.i, { x: crown, col: cover, wall: tone, night, seed: fm.seed });
      yield;
      if (steep) shade();
      if (fm && fm.tower && p === b.polys[0] && !own) A.turret(g, v, x.i, b, fm.tower, tone, night ? 1 : 0);
    }
    if (A && v.all && v.all[x.i] && !(x.e && x.e.r && x.e.r[x.i])) A.furnish(g, b, v, x.i, id, true);
  }
  // a block built by two (street-two.js): e.who says who raised each house, 'a' or 'b'; the house has their colour
  const TWO = { a: '#ffb938', b: '#4c8fe6' };
  function house(g, b0, v, lit, x) { done(houseBy(g, b0, v, lit, x)); }
  // a light phone paints no façade: its houses still have the two colours of the one they wear, [wall, roof]. null: the plain colour of a piece
  function tones(x, col) {
    const F = root.TzFacades;
    if (!x || !art() || !F || !F.pale || !F.pale() || (x.e && x.e.who !== undefined)) return null;
    const id = F.of(x.e || state(), x.i);
    return id ? [F.tint(id, col), art().cover(id, col, x.i)] : null;
  }
  function* houseBy(g, b0, v, lit, x) {
    const by = x && x.e && x.e.who !== undefined ? TWO[x.e.who[x.i]] : '', b = by ? { ...b0, col: by } : b0;
    for (const p of b.polys) {
      g.fillStyle = 'rgba(74,44,23,.2)';
      g.save(); g.translate(Math.min(5, b.up * 0.18), Math.min(3, b.up * 0.1)); trace(g, p, 0); g.fill(); g.restore();
    }
    const id = faceOf(x);
    if (id) { yield* dressed(g, b, v, lit, id, x); return; }
    const [wall, roof] = tones(x, b.col) || [b.col, mix(b.col, '#ffffff', 0.3)];
    for (const p of deep(b.polys)) {
      walls(p, (a, z) => {
        const sun = (z[1] - a[1]) * (z[0] - a[0]) > 0;   // the light comes from above left
        g.fillStyle = dark(wall, sun ? 0.88 : 0.66);
        g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(z[0], z[1]); g.lineTo(z[0], z[1] - b.up); g.lineTo(a[0], a[1] - b.up); g.closePath(); g.fill();
        panes(g, a, z, b, v, lit);
      });
      trace(g, p, b.up);
      g.fillStyle = roof; g.fill();
      g.lineJoin = 'round'; g.lineWidth = 1; g.strokeStyle = mix(roof, '#ffffff', 0.36); g.stroke();
    }
  }
  // where a house will be: its walls and its roof in the colour of its façade, for the moment in which it is not painted yet
  function unpainted(g, v, i, e) {
    const by = e && e.who !== undefined ? TWO[e.who[i]] : '', b = by ? { ...v.bs[i], col: by } : v.bs[i], F = root.TzFacades, id = faceOf({ i, e }), two = id ? null : tones({ i, e }, b.col), tone = id ? F.tint(id, b.col) : (two || [b.col])[0];
    for (const p of deep(b.polys)) {
      for (const [a, z] of seen(p)) {
        g.fillStyle = (z[1] - a[1]) * (z[0] - a[0]) > 0 ? tone : dark(tone, 0.72);
        g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(z[0], z[1]); g.lineTo(z[0], z[1] - b.up); g.lineTo(a[0], a[1] - b.up); g.closePath(); g.fill();
      }
      trace(g, p, b.up);
      g.fillStyle = id && art() ? art().cover(id, b.col, i) : (two || [0, mix(tone, '#ffffff', 0.3)])[1];
      g.fill();
    }
  }
  // the block in few strokes, by day, for a picture of some 60 points (street-kept.js): a few ms, where paint() takes seconds on a slow phone
  function small(g, v, up, whole, e) {
    slab(g, v);
    v.bs.forEach((b, i) => { if (i >= up) plot(g, b); });
    for (const [i, b] of v.bs.entries()) {
      if (i >= up || !b.polys.length) continue;
      unpainted(g, v, i, e);
      for (const p of deep(b.polys)) {
        for (const [a, z] of seen(p)) holes(g, a, z, b.up);
        trace(g, p, b.up); g.lineJoin = 'round'; g.lineWidth = 1; g.strokeStyle = 'rgba(255,255,255,.5)'; g.stroke();
      }
    }
    if (whole) flag(g, v, e);
  }
  // its windows: fewer and larger than those of panes(), or nothing of them would be seen
  function holes(g, a, z, up) {
    const len = Math.hypot(z[0] - a[0], z[1] - a[1]), cols = Math.floor(len / 7.5), rows = Math.floor(up / 9);
    g.fillStyle = 'rgba(43,28,38,.5)';
    for (let n = 0; n < rows * cols; n++) {
      const r = Math.floor(n / cols), c = n % cols, t = (c + 0.28) / cols, x = a[0] + (z[0] - a[0]) * t, y = a[1] + (z[1] - a[1]) * t - up * (rows - r - 0.22) / rows, ex = (z[0] - a[0]) * 0.44 / cols, ey = (z[1] - a[1]) * 0.44 / cols, h = up / rows * 0.46;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + ex, y + ey); g.lineTo(x + ex, y + ey + h); g.lineTo(x, y + h); g.closePath(); g.fill();
    }
  }
  const dim = (b, n) => crc(b.col + n) % 5 === 0;
  const bright = (b, n) => crc(b.col + n) % 5 < 3;
  // the windows by the hour of the day: lit from 19 to 24, a few still from 0 to 7, none by day
  const few = (b, n) => crc(b.col + n) % 11 === 0;
  const none = () => false;
  for (const [f, k] of [[dim, 'dim'], [bright, 'bright'], [few, 'few'], [none, 'none']]) SHINE.set(f, k);
  // merry: the season of lights (street-fiesta.js): earlier, and more of them while people sleep
  function lights(hour, whole, merry) {
    if (hour === undefined) return whole || merry ? bright : dim;
    if (hour >= (merry ? 17 : 19)) return bright;
    if (hour >= 7) return none;
    return merry ? dim : few;
  }
  // the curtains and the warm light of the floors the player has furnished (rooms.js): this phone's own blocks only
  function rooms(g, v, i, o) {
    if (!root.TzRooms || !o.whole || !o.e || !o.e.ro || !o.e.ro[i] || o.e.who !== undefined || o.e.out) return;
    g.save(); try { root.TzRooms.outside(g, v, i, o.e, o.hour, faceOf({ i, e: o.e })); } catch (e) { oops('paint rooms', e); } g.restore();
  }
  // what stands in the courtyard after the house i (block-art.js); -1: what comes before every house, -2: its ground
  function court(g, v, i, o) {
    const A = art();
    if (!A || !v.all) return;
    g.save(); try { if (i === -2) { A.garden(g, v, o.whole ? o.up : 0); A.ground(g, v, o.up); } else A.court(g, v, i, o.up, o.hour !== undefined && (o.hour >= 19 || o.hour < 7)); } catch (e) { oops('paint court', e); } g.restore();
  }
  // what the player has put on the roof (roofs.js), painted with its house: the houses that stand before it cover it
  function roof(g, v, i, o) {
    if (!root.TzRoofs || !o.e || !o.e.r || !o.e.r[i] || !v.bs[i].polys.length) return;
    g.save(); try { root.TzRoofs.house(g, v, i, o.e, o.hour); } catch (e) { oops('paint roof', e); } g.restore();
  }
  // the player's flag on the highest roof of a finished block, in the free corner when something is up there
  function flag(g, v, e) {
    const b = v.bs.reduce((m, x) => (x.m[1] - x.up < m.m[1] - m.up ? x : m), v.bs[0]), n = v.bs.indexOf(b), at = root.TzRoofs && e && e.r ? root.TzRoofs.free(v, n, e) : null, A = art(), x = at ? at[0] : b.m[0], y = at ? at[1] : b.m[1] - b.up - (A && !(e && e.r && e.r[n]) ? A.over(v, n, faceOf({ i: n, e })) : 0);
    g.lineWidth = A ? 0.62 : 1.6; g.lineCap = 'round'; g.strokeStyle = '#6b4526';
    g.beginPath(); g.moveTo(x, y); g.lineTo(x, y - 13); g.stroke();
    if (A) { g.fillStyle = '#f2c14a'; g.beginPath(); g.arc(x, y - 13.3, 0.75, 0, 7); g.fill(); }
    g.fillStyle = '#f2a93b'; g.beginPath(); g.moveTo(x + 0.6, y - 13); g.lineTo(x + 11, y - 9.6); g.lineTo(x + 0.6, y - 6.2); g.closePath(); g.fill();
    g.fillStyle = 'rgba(255,255,255,.45)'; g.beginPath(); g.moveTo(x + 0.6, y - 13); g.lineTo(x + 11, y - 9.6); g.lineTo(x + 0.6, y - 10.4); g.closePath(); g.fill();
  }
  function* houses(g, v, o) {
    for (const [i, b] of v.bs.entries()) {
      if (i >= o.up) return;
      if (!b) continue;
      if (i === 0) court(g, v, -1, o);
      yield* houseBy(g, b, v, lights(o.hour, o.whole, RULES.merry && RULES.merry(o)), { i, e: o.e, up: o.up });
      rooms(g, v, i, o);
      yield;
      roof(g, v, i, o);
      if (b.polys.length) court(g, v, i, o);                  // (a painter that goes house by house sends the others empty)
      yield 'house';
    }
  }
  // everything painted on the block, from the ground up. One line each: a new thing takes its place here with add(id, { paint })
  // and never paints inside another's
  const LAYERS = [
    ['slab', (g, v, o) => { slab(g, v); court(g, v, -2, o); }],
    ['plots', (g, v, o) => v.bs.forEach((b, i) => { if (i >= o.up) plot(g, b); })],
    ['houses', Object.assign((g, v, o) => done(houses(g, v, o)), { steps: houses })],
    ['shops', null],        // the shops on the ground floor
    ['local', null],        // the shut door of the second story, and what it becomes (story-shop.js)
    ['neighbours', null],   // the people at the windows
    ['hands', null],        // two hands at the door of a house that somebody won for the player (ask.js)
    ['lives', null],        // those who were born here, at theirs; a chair, a tree (life.js)
    ['flowers', null],      // left by other players (street-visit.js)
    ['mail', null],         // the mailbox on the pavement (mail.js)
    ['flag', (g, v, o) => { if (o.whole) flag(g, v, o.e); }],
    ['fiesta', null]        // lights, bunting and the memories of past fiestas (street-fiesta.js)
  ];
  // the block with its first `up` buildings standing; whole = finished: every house with its lights, and the flag
  // how (street-picture.js, a picture that somebody keeps): 'plain' = without today's fiesta; 'still' = without its clock, which would stop;
  // or { plain, still, k: how many px of the screen one unit of v is, years: the memories say their year (the street page) }
  // The bare painter, with no light and no street. A picture of the game asks TzStreet.picture or TzStreet.pose (street-picture.js), which call it; by itself
  // only: a page's own scene that sets the light round it (TzScene.over: street-shops.js, site.js, street-city.js, flight.js, street-two.js, film.js) and
  // what runs without street-picture.js: mundo/owed-worker.js, tools/web_city/calle.js and ayuda.js (written by tools/web_city.py)
  function paint(g, v, up, whole, e, hour, how) { done(steps(g, v, up, whole, e, hour, how)); }
  // the same, a piece at a time: `yield 'house'` = one more house is whole. how.not: layers that are left out
  function* steps(g, v, up, whole, e, hour, how) {
    const o = { up, whole: !!whole, e: e || null, hour, plain: how === 'plain' || (how && how.plain) || false, still: how === 'still' || !!(how && how.still), k: (how && how.k) || 1, years: !!(how && how.years) };
    const guest = !!e && (e.who !== undefined || !!e.out);   // a block of two or another player's: my memories of the fiestas are not on it
    o.guest = guest;                                            // (its lights of the season are, all the same)
    const not = (how && how.not) || [];
    for (const [id, fn] of LAYERS) {
      if (!fn || not.includes(id) || (guest && id === 'neighbours')) continue;
      if (fn.steps) yield* fn.steps(g, v, o); else fn(g, v, o);
      yield id;
    }
  }
  // one new thing at a time on a result, the first of these that has something; the others wait for the next result
  // the fiesta before the shops: it ends with the day, their question waits for as long as it has to
  const TURNS = ['block', 'neighbours', 'fiesta', 'shops', 'monument'];
  function turn(parts, r) {
    for (const id of TURNS) { const show = parts[id] && parts[id].news ? parts[id].news(r) : null; if (show) return show; }
    return null;
  }

  // the buildings the block in work still needs: only with its place known by name and some of it standing
  function left(s) {
    const n = s.n - s.k, home = HOME.test(s.c);   // home: the reminders say it without the street (a locked screen is read by anybody)
    return s.b >= 0 && (s.s || home) && s.k > 0 && n > 0 ? { street: home ? '' : s.s, left: n, of: s.n } : null;
  }

  const RULES = { seats, goers, moved1, resettle, LAYERS, TURNS, turn, midOf, lights, left, need, countryOf, cityFor, nextCity, onward, together, fresh, win, extra, close, shapes, candidates, lonely, cleanStreet, streetsOf, nameOf, view, paint, steps, small, unpainted, faceOf, HOME, near, nearestCity, AT, CITIES, TWO, NEED, NEED_MAX, WELCOME, SHARE, KEEP, areaOf, house, walls, deep, hull };
  if (typeof module !== 'undefined' && module.exports) { module.exports = RULES; return; }

  // ================ the page ================
  const doc = root.document, GEO = 'tz_street', BASE = root.TZ_MUNDO || 'mundo/';
  const B = () => root.TzCity || null;
  const plat = () => (root.Teselo && root.Teselo.P) || null;
  const lang = () => (B() && B().lang) || 'es';
  const tr = (en, es) => (root.GamekitLang && root.GamekitLang.tr ? root.GamekitLang.tr(en, es) : en);   // 1.13.0: the languages read over English
  const T = (es, en, pt) => { const l = lang(); if (l === 'pt') return pt; return l === 'es' ? es : tr(en, es); };
  const still = () => !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const told = {};
  const oops = (where, e) => { if (!told[where] && B() && B().error && !/no free block/.test(e && e.message)) { told[where] = 1; B().error('street ' + where, e); } };   // once a session each
  const today = () => new Date().toISOString().slice(0, 10);
  const cue = (n, a, b) => { if (B() && B().sfx) B().sfx(n, a, b); };
  const after = (ms) => new Promise((ok) => { setTimeout(ok, ms); });
  // the game has a street: its houses are counted, whoever looks at them or not
  function there() {
    if (!plat() || !B() || !B().cfg || B().cfg('city.street.on', true) === false) return false;
    const S = root.GamekitShare;
    return !(S && S.target && S.target() === 'portal');   // the portals' builds have no city
  }
  // 1.12.0 I16: and this player wants it in front (street-front.js), or its page is open
  const on = () => there() && (!root.TzStreetFront || root.TzStreetFront.near());
  function read(key) { try { return JSON.parse(root.localStorage.getItem(key)) || null; } catch (e) { return null; } }   // closed storage or broken text = nothing kept
  function write(key, v) { try { root.localStorage.setItem(key, JSON.stringify(v)); } catch (e) { /* full: painted from the city's file next time */ } }
  function state() {
    const P = plat(), D = P.data;
    if (!D.street || D.street.v !== 1 || !Array.isArray(D.street.L)) D.street = fresh((D.progress || {}).unlocked);
    if (!(D.street.sl >= 0)) D.street.sl = D.street.l;   // sl = the last level whose building was seen rising (in the save: a new session never raises it again)
    return D.street;
  }
  const save = () => { const P = plat(); if (P && P.commit) P.commit(); };
  // ---------------- the player's own street (its pages: game/street-home.js) ----------------
  // tz_home = { v, now: the area where the next block rises | '', a: { h1: { town, street, b: its first block, sq: [lat, lon] asked for,
  // n: { block: street } } }, want: a street still being drawn }. Only this phone has it
  const HKEY = 'tz_home';
  const homes = () => { const h = read(HKEY); return h && h.a ? h : { v: 1, now: '', a: {} }; };
  const homeAsk = () => on() && B().cfg('city.street.home', false) === true;
  const homeNow = () => { const h = homes(); return homeAsk() && h.now && h.a[h.now] ? h.now : ''; };
  const homeName = (e) => { const a = HOME.test(e.c) ? homes().a[e.c] : null; return (a && a.n && a.n[e.b]) || ''; };
  // C1: how a finished block looks, copied: what the player chose, only houses that are there
  const only = (o, n) => Object.fromEntries(Object.entries(o || {}).filter(([i, id]) => i >= 0 && i < n && id && typeof id === 'string'));
  const lookOf = (e) => ({ f: only(e && e.f, (e && e.n) || 0), d: only(e && e.d, (e && e.n) || 0), r: only(e && e.r, (e && e.n) || 0) });
  const nameAt = (e) => e.s || homeName(e);   // the street of a finished block or of the one in work, for this phone's own screens
  // a block at home whose map this phone does not have (another phone, or the player deleted the street): the same number of houses, on
  // no street in particular
  function someBlock(n) {
    const across = Math.max(1, Math.ceil(n / 2)), l = [];
    for (let i = 0; i < n; i++) {
      const row = i < across ? 0 : 1, m = row ? n - across : across, w = 620 / m, x = (row ? i - across : i) * w, y = row * 190;
      l.push([140 + (i * 53) % 90, i % COL.length, [x, y, x + w - 14, y, x + w - 14, y + 170, x, y + 170].map(Math.round)]);
    }
    return { o: [0, 0], l };
  }

  let geo = null;   // { cur: { c, b, n, g }, last: { c, b, s, g } }
  const shapesKept = () => { if (!geo) geo = read(GEO) || {}; return geo; };
  const curGeo = (s) => { const x = shapesKept().cur; return x && s.b >= 0 && x.c === s.c && x.b === s.b && x.n === s.n && x.g ? x.g : null; };
  function lastGeo(s) { const x = shapesKept().last, e = s.L[s.L.length - 1]; return x && e && x.c === e.c && x.b === e.b && x.g ? x.g : null; }

  // any finished block's shapes stay on the phone (about 2 KB each), as many as a street has: with them its page opens without the city's file
  const KEPT = KEEP, geoKey = (e) => [e.c, e.b, e.n].join(' ');
  function blockHere(e) {
    const x = shapesKept(), row = (x.row || []).find((r) => r.k === geoKey(e));
    if (x.last && x.last.g && x.last.c === e.c && x.last.b === e.b) return x.last.g;
    return row ? row.g : null;
  }
  function remember(e, g) {
    const x = shapesKept(), k = geoKey(e);
    x.row = [{ k, g }, ...(x.row || []).filter((r) => r.k !== k)].slice(0, KEPT);
    write(GEO, geo);
    return g;
  }
  function block(e) {
    const have = blockHere(e);
    if (have) return Promise.resolve(have);
    return cityData(e.c).then((d) => {
      const g = shapes(d.C, e.b, e.n);
      if (!g) throw new Error('broken block');
      return remember(e, g);
    }).catch((x) => { if (HOME.test(e.c)) return someBlock(e.n); throw x; });
  }

  // ---------------- what others add (LAYERS, TURNS) ----------------
  let homeBox = null;                                             // Inicio's card, once it has been on view
  const atHome = () => { const T = root.Teselo, D = root.TzDay; return !!T && T.screen === 'menu' && !(D && D.up()); };
  const parts = { block: { news: (r) => (r.whole ? owned : null) } };
  function add(id, part) {
    parts[id] = part;
    const l = LAYERS.find((x) => x[0] === id);
    if (homeBox && part.visit) setTimeout(() => { if (homeBox.isConnected && on() && atHome()) part.visit(homeBox); }, 0);   // 1.9.0 L10 I1: it comes with the late file, and Inicio is already on view
    if (l && part.paint) l[1] = (g, v, o) => { g.save(); try { part.paint(g, v, o); } catch (e) { oops('paint ' + id, e); } g.restore(); };
  }
  // one of them failing never stops the block or the others
  const each = (what, ...a) => Object.keys(parts).map((id) => { try { return parts[id][what] ? parts[id][what](...a) : ''; } catch (e) { oops(what + ' ' + id, e); return ''; } });
  // a part has the word on Inicio, or is about to take it: the others wait
  const speaking = () => each('speaking').some(Boolean);
  function newsOf(r) { try { return turn(parts, r); } catch (e) { oops('news', e); return null; } }

  // ---------------- the city's file: read once for each block, then let go (the block's shapes are what stays) ----------------
  const loads = {};
  function script(src, done) {
    return root.TzEnds.file(src, 12000, 'city_file').then(() => { const v = done(); if (!v) { throw new Error('empty ' + src); } return v; });
  }
  const take = (name, id) => () => { const D = root[name] || {}, v = D[id]; if (name === 'CITY_STREETS') { delete root[name]; return v || {}; } delete D[id]; return v; };
  // a town of the server: the copy the city keeps on this phone (mundo/towns.js), else the server's
  function town(id) {
    return kept(id).then((d) => (d && d.K ? d : B().call('GET', '/v1/city/data/' + id, { v: 3 }).then((x) => { if (x && x.K && x.B) { keepTown(id, JSON.stringify(x)); } return x; })));
  }
  // a town their street stands in opens without a connection the next time (the copy that mundo/towns.js reads and renews)
  function keepTown(id, txt) {
    if (txt.length > 6e6) return;
    root.TzEnds.store('teselo_towns', 1, (b) => { b.createObjectStore('c'); }, 'store_town').then((b) => {
      const t = b.transaction('c', 'readwrite');
      t.oncomplete = t.onerror = t.onabort = () => b.close();
      t.objectStore('c').put(txt, id);
    }).catch(() => null);                  // no room for it: asked for again
  }
  function kept(id) {
    const W = root.TzEnds;
    return W.store('teselo_towns', 1, (b) => { b.createObjectStore('c'); }, 'store_town').then((b) => {
      // waits: 3 s, W.wait on the next line
      const got = new Promise((ok, no) => { const q = b.transaction('c').objectStore('c').get(id); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); });
      return W.wait(got, 3000, null, 'store_town').then((t) => { b.close(); return t ? JSON.parse(t) : null; }, (x) => { b.close(); throw x; });
    }).catch(() => null);                  // no copy
  }
  // the player's own area: this phone's copy or nothing. The server is never asked for it by this road
  const homeData = (id) => kept(id).then((d) => { if (!d || !d.K) { throw new Error('no home map'); } return { C: root.TzHouses ? root.TzHouses.add(d) : d, names: (homes().a[id] || {}).n || {}, G: d.G || null }; });
  // a block kept before its courtyard was: it gets it now, the same object that a page may be showing
  function mend(id, C) {
    const A = art(), x = shapesKept(), l = [x.cur, x.last, ...(x.row || []).map((r) => { const k = r.k.split(' '); return { c: k[0], b: Number(k[1]), g: r.g }; })];
    if (!A) return;
    let any = false;
    for (const q of l) if (q && q.g && q.c === id && !q.g.y && C.K[q.b]) { const y = A.yards(C, q.b); if (y.length) { q.g.y = y; any = true; } }
    if (any) write(GEO, geo);
  }
  function cityData(id) {
    if (HOME.test(id)) return homeData(id);
    if (loads[id]) return loads[id];
    const data = TOWN.test(id) ? town(id) : script(BASE + 'city/' + id + '.js', take('CITY_DATA', id));
    // the houses round a courtyard come with the city's ground (mundo/houses.js), in the page's surroundings as in the city; no file: without them
    const more = root.TzHouses && (!B() || !B().cfg || B().cfg('city.map.more', true) !== false), ground = more && !TOWN.test(id) ? script(BASE + 'city/' + id + '.g.js', take('CITY_GROUND', id)).catch(() => null) : null;
    const names = TOWN.test(id) ? Promise.resolve({}) : script(BASE + 'streets.js', take('CITY_STREETS', id)).catch(() => ({}));
    loads[id] = Promise.all([data, names, ground]).then(async (x) => {
      const H = root.TzHouses, more1 = H && [x[0], more && x[0].h ? x[0] : x[2]];
      if (H && !(H.addTurns && root.TzWork && await root.TzWork.run('houses:' + id, () => H.addTurns(...more1), { first: true }))) H.add(...more1);   // h: a town's missing houses, kept with its copy (mundo/towns.js more)
      mend(id, x[0]);
      const S = {};
      for (const i of Object.keys(x[1])) { const s = cleanStreet(x[1][i]); if (s) S[i] = s; }
      return { C: x[0], names: S, G: (x[0] && x[0].G) || x[2] };   // G: the real streets, parks and squares round a block (street-scene.js)
    });
    const drop = () => { delete loads[id]; };
    loads[id].then(() => setTimeout(drop, 20000), drop);
    return loads[id];
  }
  // who holds what there: this phone's city save and, with a connection, the server's map (3 s at most: offline never waits)
  function board(id, most) {
    if (HOME.test(id)) { const a = homes().a[id] || {}; return Promise.resolve({ taken: new Set(), from: a.b >= 0 ? [a.b] : [] }); }   // nobody else builds there, and nobody is told
    const sv = read('tz_city2') || {}, W = ((sv.world || {}).maps || {})[id] || {}, own = (sv.own || {})[id] || {}, home = ((sv.meta || {}).hm || {})[id];
    const mine = Object.keys(own).filter((i) => own[i] && own[i].on).map(Number), ask = B() && B().call ? B().call('GET', '/v1/city/map', { city: id, v: 3, nb: 1 }) : Promise.reject(new Error('offline'));
    return Promise.race([ask, after(most || 3000).then(() => null)]).catch(() => null).then((j) => {
      const owners = (j && j.owners) || W.owners || {}, held = Object.keys(owners).map(Number);
      for (const x of (j && j.nb && j.nb.l) || []) {
        if (TOWN.test(x.id) && x.name) towns[x.id] = String(x.name).slice(0, 80);
      }
      return { taken: new Set([...held, ...mine]), from: home !== undefined && mine.includes(home) ? [home] : mine, nb: j && j.nb };
    });
  }
  function query(s, id, d, b) {
    const built = s.L.filter((e) => e.c === id), last = built[built.length - 1];
    const me = B().me ? B().me() : null;
    for (const e of built) b.taken.add(e.b);
    for (const x of s.no || []) if (x[0] === id) b.taken.add(x[1]);
    // the house somebody sent stands there (gift-house.js): nothing is built over it, and a street that begins begins beside it
    const gift = root.TzGiftHouse ? root.TzGiftHouse.block(id, d.C) : -1, by = gift >= 0 && !last && (HOME.test(id) || !b.from.length);
    if (gift >= 0) b.taken.add(gift);
    if (by) b.from = [gift];
    const street = by ? d.names[gift] || '' : '';
    if (HOME.test(id)) return { taken: b.taken, names: d.names, street: last ? homeName(last) : street || (homes().a[id] || {}).street || '', from: last ? [last.b] : b.from, n: s.n, mine: 0, home: 1 };
    return { taken: b.taken, names: d.names, street: last ? last.s : street, from: last ? [last.b] : b.from, who: (me && me.id) || String((plat().data.meta || {}).firstDay || ''), n: s.n, mine: built.length };
  }
  function place(s, id, k, d) {
    const K = d.C.K[k];
    const last = s.L[s.L.length - 1];
    s.c = id; s.b = k; s.s = HOME.test(id) ? '' : nameOf(d, k, last && last.c === id ? last.s : '') || cleanStreet((K.names || [])[0]);   // home: the save never has the name
  }
  const TOLD_MS = 6000;   // street.css .tz-st-told fades in and out within it
  // the street goes on somewhere else because `from` is full: its name is kept, and Inicio says it once, when nothing else is on it (tellMove)
  function wentOn(s, from, id) {
    if (towns[id]) s.tn = { ...s.tn, [id]: towns[id] };
    if (HOME.test(from)) return;
    s.nw = [from, id];
  }
  function tellMove() {
    const s = state(), q = s.nw, menu = root.document.getElementById && root.document.getElementById('menu');
    if (!Array.isArray(q) || !menu || !atHome() || (root.TzLayers && root.TzLayers.top())) return;       // another time
    delete s.nw;
    save();
    const a = cityName(q[0]), b = cityName(q[1]), near = b.startsWith(a + ' · ') ? b.slice(a.length + 3) : '';
    if (!a || !b || s.c !== q[1]) return;
    const p = root.document.createElement('p');
    p.className = 'tz-st-told';
    p.setAttribute('role', 'status');
    p.textContent = near
      ? T('El centro de ' + a + ' está lleno. Tu calle sigue en ' + near + '.', 'The centre of ' + a + ' is full. Your street goes on in ' + near + '.', 'O centro de ' + a + ' está cheio. Sua rua continua em ' + near + '.')
      : T('No queda sitio en ' + a + '. Tu calle sigue en ' + b + '.', 'There is no room left in ' + a + '. Your street goes on in ' + b + '.', 'Não há mais lugar em ' + a + '. Sua rua continua em ' + b + '.');
    menu.append(p);
    setTimeout(() => p.remove(), TOLD_MS);
  }
  // the block in work has its place and its shapes: picks one when it has none -> Promise<shapes>
  function site(id, tried) {
    const s = state();
    return Promise.all([cityData(id), board(id)]).then(([d, b]) => {
      if (s.b >= 0 && s.c === id) return d;
      const q = query(s, id, d, b), all = candidates(d.C, q), l = TOWN.test(id) || s.m === 2 ? handsome(d.C, all) : all, start = HOME.test(id) ? b.from[0] : came(s, id, l, d);
      if (start >= 0 && l.includes(start)) l.unshift(...l.splice(l.indexOf(start), 1));   // the block the player pointed at is the first
      if (l.length) {
        place(s, id, l[0], d); s.a = l.slice(1, 6);
        if (tried.length) wentOn(s, tried[0], id);
        return d;
      }
      if (HOME.test(id)) { homeFull(id); return site(home0(), tried); }   // every block there is built: on in the public city
      const next = tried.length < 6 ? onward(id, [...tried, id], b.nb, country0()) : '';
      if (!next) { s.full = today(); save(); throw new Error('no free block'); }
      return site(next, [...tried, id]);
    });
  }
  // 1.9.0 L9 I2 (owed.js): places in the public city, then in the next ones of its country, for whole blocks of sizes[i] houses, each beside the
  // one before. NOTHING IS WRITTEN, and the server's map is waited for `ms` at most -> Promise<[{ e: { c, b, s, n, a }, g: its shapes }]>, all of them or a rejection
  function lots(sizes, ms) {
    const s = state(), t = { ...s, L: [...s.L], no: [...(s.no || [])] }, pub = (c) => (c && !HOME.test(c) ? c : ''), got = [], tried = [];
    const lay = (id) => Promise.all([cityData(id), board(id, ms)]).then(([d, b]) => {
      const nb = b.nb, whole = got.length || tried.length ? '' : together(sizes.length, candidates(d.C, query(t, id, d, b)).length, nb);
      if (whole) { tried.push(id); return lay(whole); }
      while (got.length < sizes.length) {
        t.n = sizes[got.length];
        const l = candidates(d.C, query(t, id, d, b));
        if (!l.length) break;
        const g = shapes(d.C, l[0], t.n);
        if (!g) { t.no.push([id, l[0]]); continue; }
        place(t, id, l[0], d);
        const e = { c: id, b: l[0], s: t.s, n: t.n, a: l.slice(1, 6) };
        t.L.push(e); got.push({ e, g });
      }
      if (got.length === sizes.length) return got;
      tried.push(id);
      const next = tried.length < 6 ? onward(id, tried, nb, country0()) : '';
      if (!next) throw new Error('no free block');
      return lay(next);
    });
    return lay(pub(s.c) || pub(s.h) || home0()).then(() => {
      const mine = new Set(got.map((x) => x.e.c + ' ' + x.e.b));
      for (const x of got) x.e.a = x.e.a.filter((b) => !mine.has(x.e.c + ' ' + b));   // if somebody has one of them already it never goes where another of these stands
      return got;
    });
  }
  // the shapes of a finished block, kept on this phone; the last one's are what Inicio shows
  function hold(e, g) {
    const s = state();
    remember(e, g);
    if (s.L[s.L.length - 1] === e) { shapesKept().last = { c: e.c, b: e.b, s: e.s, g }; write(GEO, geo); }
  }
  // the block in work starts there: x = one of lots()
  function begin(x) {
    const s = state();
    s.c = x.e.c; s.b = x.e.b; s.s = x.e.s; s.a = x.e.a; s.h = '';
    shapesKept().cur = { c: s.c, b: s.b, n: s.n, g: x.g };
    write(GEO, geo);
  }
  // installed from the page of a street (plaque.js): s.f0 = [city, block]: that block, or another free one of the same street
  function came(s, id, l, d) {
    const f = s.f0;
    if (!Array.isArray(f) || f[0] !== id) return -1;
    delete s.f0;
    if (l.includes(f[1])) return f[1];
    const k = l.find((x) => d.names[x] && d.names[x] === d.names[f[1]]);
    return k === undefined ? -1 : k;
  }
  function homeFull(id) { const h = homes(); if (h.now === id) h.now = ''; if (h.a[id]) h.a[id].full = 1; write(HKEY, h); }
  let busy = null;
  function ready() {
    const s = state(), have = curGeo(s);
    // the block in work stands on a street this phone does not know (another phone, deleted): its houses go on in the public city
    if (!have && !busy && [s.c, s.h].some((c) => HOME.test(c) && !homes().a[c])) { if (HOME.test(s.c)) { s.c = ''; s.b = -1; s.s = ''; } if (HOME.test(s.h)) s.h = ''; }
    if (have) return Promise.resolve(have);
    if (busy) return busy;
    if (s.full === today()) return Promise.reject(new Error('no free block'));   // looked for today already
    const pub = (c) => (HOME.test(c) ? '' : c), id = s.b >= 0 ? s.c : homeNow() || pub(s.h) || pub(s.c) || home0();
    busy = site(id, []).then((d) => {
      const g = shapes(d.C, s.b, s.n);
      if (!g) { s.no = [...(s.no || []), [s.c, s.b]]; s.b = -1; throw new Error('broken block'); }   // never picked again
      s.h = '';
      shapesKept().cur = { c: s.c, b: s.b, n: s.n, g };
      write(GEO, geo);
      save();
      return g;
    });
    const free = () => { busy = null; };
    busy.then(free, free);
    return busy;
  }
  // the city chosen in «Ciudad», else the one the player's country starts in
  function home0() {
    const sv = read('tz_city2');
    if (sv && sv.city) return sv.city;
    return cityFor(country0());
  }
  function country0() {
    const me = B().me ? B().me() : null;
    let tz = '';
    try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) { tz = ''; }   // an old WebView without zones
    return countryOf(me && me.country, tz, root.navigator.language);
  }
  // the next block rises on the player's own street (id) from now on, or in their public city ('' ). The block in work is not thrown
  // away: the change comes when it is finished. now = it has just been finished and nobody has gone on (the end of level 3), or it has no house yet
  function homeGo(id, now) {
    const s = state();
    s.h = id || home0();
    if (s.b >= 0 && (now || !s.k)) { s.b = -1; s.s = ''; delete s.a; delete shapesKept().cur; write(GEO, geo); }
    delete s.full;
    save();
    homeSig = '';
    return now ? ready() : Promise.resolve(null);
  }
  // the finished blocks of the area `id` find their place again on a map drawn anew (another phone): the first one on the block pointed at
  function homeAgain(id) {
    return homeData(id).then((d) => {
      const s = state(), mine = s.L.filter((e) => e.c === id), x = shapesKept(), first = homes().a[id].b;
      x.row = (x.row || []).filter((r) => !r.k.startsWith(id + ' '));
      if (root.TzStreet.kept) root.TzStreet.kept.forget();
      const taken = new Set();
      for (const e of mine) {
        const l = candidates(d.C, { taken, names: d.names, street: homes().a[id].street, from: [first], n: e.n, mine: 0, home: 1 });
        if (!l.length) break;
        e.b = l.includes(first) ? first : l[0];
        taken.add(e.b);
        const g = shapes(d.C, e.b, e.n);
        if (g) remember(e, g);
        if (g && s.L[s.L.length - 1] === e) x.last = { c: e.c, b: e.b, s: '', g };
      }
      write(GEO, geo); save();
      homeSig = '';
    });
  }
  // «Borrar mi calle de este móvil»: everything of it on this phone. The finished blocks stay the player's, with no street; the houses of the
  // one in work go on in the public city
  function homeForget() {
    const s = state(), x = shapesKept(), ids = Object.keys(homes().a);
    if (root.TzHomeStreet) root.TzHomeStreet.forget();   // its pictures too
    if (root.TzStreet.kept) root.TzStreet.kept.forget();
    try { root.localStorage.removeItem(HKEY); } catch (e) { write(HKEY, { v: 1, now: '', a: {} }); }
    x.row = (x.row || []).filter((r) => !HOME.test(r.k.split(' ')[0]));
    if (x.last && HOME.test(x.last.c)) delete x.last;
    if (x.cur && HOME.test(x.cur.c)) delete x.cur;
    write(GEO, geo);
    if (HOME.test(s.c)) { s.c = ''; s.b = -1; s.s = ''; delete s.a; }
    if (HOME.test(s.h)) s.h = '';
    save();
    homeSig = '';
    return ids;
  }
  // a whole block: it is the player's. The next one is chosen when the next level starts
  function finish(g) {
    const s = state();
    if (s.k < s.n || s.b < 0) return null;
    const first = !s.i, e = close(s, Date.now(), s.a || []);
    delete s.a;
    if (HOME.test(e.c)) { e.z = 2; delete e.a; e.s = ''; }   // a block at home is never sent: it is this phone's alone
    shapesKept().last = { c: e.c, b: e.b, s: e.s, g };
    delete shapesKept().cur;
    remember(e, g);
    save();
    if (B().track) B().track('street', { n: e.i, k: first ? 'first' : 'more' });
    send();
    return e;
  }

  // ---------------- the server: each finished block once, in order (gamekit-api app/city_street.py) ----------------
  let sending = false, sentAt = 0;
  // once: until 28 Dec 2026 the server refused a street in a city built to 60 %, and that block stayed on this phone alone. It asks again, and
  // seatAgain finds it another place in the same city if somebody has it by now
  function askAgain(s) {
    if (s.rz) return;
    s.rz = 1;
    for (const e of s.L) {
      if (e.z === 2 && !e.ls && !HOME.test(e.c)) { e.z = 0; e.mv = 1; }
    }
  }
  function send() {
    const s = state();
    askAgain(s);
    const e = s.L.find((x) => x.z === 0 && !HOME.test(x.c));   // on purpose: home blocks never leave the phone
    if (!e || sending || !B().call || !B().me || !B().me() || Date.now() - sentAt < 5000) return;
    const { c, b } = e;
    sending = true; sentAt = Date.now();
    B().call('POST', '/v1/city/street', { v: 3, n: e.i, lvl: e.l, city: e.c, block: e.b, alt: e.a || [], name: e.s, ...(e.hx ? { x: e.hx } : null), ...(e.mv ? { move: 1 } : null) }).then((j) => {
      sending = false;
      if (e.c !== c || e.b !== b) { sentAt = 0; send(); return; }   // it went to another city while its answer was on the way
      answer(e, j || {});
      if (e.z) { sentAt = 0; send(); }
    }, () => { sending = false; });   // no connection: asked again with the next win or visit to Inicio
  }
  function answer(e, j) {
    if (j.wait) { sentAt = Date.now() + Math.min(3600, Number(j.wait) || 60) * 1000; return; }   // sooner than the server believes, or the day's most: asked again then
    if (!j.ok && j.lost) e.ls = 1;         // somebody had won it in the city it left: it stays in their street and is on no map
    else if (!j.ok && e.mv && e.mv < 3) { seatAgain(e); return; }
    e.z = j.ok ? 1 : 2;                    // 2: refused for good (nothing free there): it stays on this phone
    delete e.a;
    if (j.ok && j.block !== e.b && j.block >= 0) { e.o = e.b; e.b = j.block; moved(e, j.kept); }
    if (j.ok) delete e.mv;
    save();
  }
  // a block that went to another city while there was no connection: somebody has all the places it asked for. Others there, twice
  function seatAgain(e) {
    const id = e.c;
    e.mv++;
    Promise.all([cityData(id), board(id)]).then(([d, b]) => {
      const s = state(), x = e.c === id ? seats([e], id, d, { taken: b.taken, there: s.L.filter((y) => y.c === id && y !== e), who: whoAmI() }) : null;
      if (!x) { if (e.c === id) { e.z = 2; save(); } return; }
      e.o = e.b;
      Object.assign(e, { b: x[0].b, s: x[0].s, a: x[0].a }); delete e.y;
      hold(e, x[0].g); save(); repaint();
      sentAt = 0; send();
    }).catch((x) => oops('seat', x));
  }
  // somebody won the block first: the buildings stand on the next free one
  const nameBefore = (s, e) => { const p = s.L[s.L.indexOf(e) - 1]; return p && p.c === e.c ? p.s : ''; };   // the name of the block built before e there
  function moved(e, kept) {
    const s = state(), was = e.s;
    delete e.y;
    cityData(e.c).then((d) => {
      e.s = nameOf(d, e.b, nameBefore(s, e));
      if (s.L[s.L.length - 1] === e) { shapesKept().last = { c: e.c, b: e.b, s: e.s, g: shapes(d.C, e.b, e.n) }; write(GEO, geo); }
      save();
      const say = root.Teselo && root.Teselo.shell && root.Teselo.shell.toast;
      if (say && was && e.s && !e.ow && !kept) say(T('Otro jugador ganó antes la manzana de ' + was + '. La tuya está ahora en ' + e.s, 'Another player won the block on ' + was + ' first. Yours is now on ' + e.s, 'Outro jogador ganhou antes o quarteirão da ' + was + '. O seu agora fica na ' + e.s));
    }).catch((x) => oops('moved', x));
  }

  // ---------------- inside «Ciudad» (mundo/core.js setCity calls it before 'city:loaded') ----------------
  function deliver(M, id, s) {
    const mine = M.mine();
    for (const [c, b] of s.gone || []) if (c === id && mine[b] && mine[b].st && !s.L.some((e) => e.c === c && e.b === b)) delete mine[b];   // it went to another city
    for (const e of s.L) {
      if (e.c !== id || HOME.test(e.c) || e.ls) continue;   // on purpose: a block at home is never put on the public map (its id is no city's either)
      if (e.o !== undefined && mine[e.o] && mine[e.o].st) { mine[e.o].on = 0; delete e.o; }
      const o = mine[e.b];
      if (o && o.st && e.z === 1) o.st = 1;
      if ((e.y && o) || !M.C.K[e.b] || !M.C.K[e.b].pc) continue;
      e.y = 1;                             // once: a block lost later stays lost
      if (!o || !o.on) mine[e.b] = { on: 1, t: Date.now(), t0: e.t * 1000, l: 1, s: 1, ...e.ob, st: e.z === 1 ? 1 : 2 };
      delete e.ob;                         // its floors, from the city it left
    }
  }
  // the first visit: the player says which city is theirs, and the street built so far goes there with them
  function moveTo(M, id, s) {
    if (!resettle(s, id, M.C, M.sv.pid, (M.sv.own || {})[s.c] || {})) return;
    geo = {};
    write(GEO, geo);
    cityData(id).then((d) => { for (const e of s.L) if (e.c === id) e.s = nameOf(d, e.b, nameBefore(s, e)) || e.s; save(); }).catch((x) => oops('names', x));
    setTimeout(send, 0);
  }
  // its core: every block of s's city gets a place in the city `id` (its data C) -> false: not all of them fit there, and nothing has moved.
  // old = what the city's save has of the one left
  function resettle(s, id, C, who, old) {
    const l = s.L.filter((e) => e.c === s.c), p = seats(l, id, { C, names: {} }, { taken: new Set(), there: s.L.filter((e) => e.c === id && e.c !== s.c), who, lead: true });
    if (!p) return false;
    l.forEach((e, i) => { if (old[e.b] && old[e.b].st) { delete old[e.b]; } goes(s, e, id, p[i]); });   // what its houses wear and sell (f, fb, d) goes with them
    s.c = id; s.b = -1; s.m = 1;
    return true;
  }
  let live = null;   // the city that is open, or was
  function city(M, id) {
    if (!on() || !M || !M.C || !M.mine) return;
    const s = state(), first = !!M.ftue && M.ftue.step === 'fly';
    live = M;
    if (first && s.c && s.c !== id && !s.m && !HOME.test(s.c)) moveTo(M, id, s);
    deliver(M, id, s);
    M.site = s.c === id && s.b >= 0 ? s.b : -1;   // where their next block rises: no battle is offered for it (mundo/first.js)
    const here = Object.values(M.mine()).some((o) => o && o.on && !o.st);
    if (!homeNow() && !HOME.test(s.c) && id !== s.c && s.m !== 2 && (here || (first && !s.L.length))) { s.h = id; if (!s.k) s.b = -1; }   // the next block rises in the city they play now
    save();
  }

  // ================ what is seen ================
  const el = (tag, cls, text) => { const e = doc.createElement(tag); e.className = cls; if (text) e.textContent = text; return e; };
  const DPR = () => Math.min(3, root.devicePixelRatio || 1);
  function canvas(w, h, cls) {
    const c = el('canvas', cls), r = DPR(), g = c.getContext('2d');
    c.width = Math.round(w * r); c.height = Math.round(h * r);
    c.style.width = w + 'px'; c.style.height = h + 'px';
    if (g) g.setTransform(r, 0, 0, r, 0, 0);
    return { c, g };
  }
  const ofN = (k, n) => k + T(' de ', ' of ', ' de ') + n;
  // the result's picture: 150 x 92 beside its words, or the size its place gives (ui.js, a won level that says one thing)
  const sizeOf = (box) => { const w = Number(box.dataset.w), h = Number(box.dataset.h); return w && h ? { w, h } : { w: 150, h: 92 }; };
  function strip(s, k, n, w, h) {
    const box = el('div', 'tz-st'), pic = el('div', 'tz-st-pic'), txt = el('div', 'tz-st-txt'), name = el('b', 'tz-st-name', s || T('Tu calle', 'Your street', 'Sua rua')), num = el('span', 'tz-st-n', ofN(k, n)), bar = el('i', 'tz-st-bar'), fill = el('i', 'tz-st-fill'), sub = el('small', 'tz-st-sub');
    bar.append(fill); txt.append(name, num, bar, sub); box.append(pic, txt);
    pic.style.width = w + 'px';
    if (h > 92) pic.style.height = h + 'px';
    fill.style.transform = 'scaleX(' + k / n + ')';
    return { box, pic, txt, name, num, fill, sub, w, h: h || 92 };
  }
  const plain = (e, frames, o) => (e.animate ? e.animate(frames, o) : null);
  function dust(pic, b) {
    const wide = Math.max(8, Math.max(...b.polys[0].map((p) => p[0])) - Math.min(...b.polys[0].map((p) => p[0])));
    for (let i = 0; i < 8; i++) {
      const d = el('i', 'tz-st-dust'), side = i % 2 ? 1 : -1, x = b.m[0] + side * wide * (0.15 + 0.1 * (i >> 1)), y = b.m[1] + (i % 3) * 2;
      pic.append(d);
      const a = plain(d, [{ transform: 'translate(' + x + 'px,' + y + 'px) scale(.3)', opacity: 0.95 }, { transform: 'translate(' + (x + side * (9 + i * 2.2)) + 'px,' + (y - 3 - (i % 4) * 2.4) + 'px) scale(1.25)', opacity: 0 }],
        { duration: 420 + i * 30, easing: 'cubic-bezier(.15,.7,.4,1)', fill: 'both' });
      root.TzEnds.after(a, () => d.remove(), 'dust');
    }
  }
  // the new building falls into its plot, the ground gives, its lights come on -> Promise at rest (one canvas again).
  // 1.9.0 L5 F1: the house raised under the board (game/site-play.js) flies from there to its place in the block -> its movement, or null
  function carried(ui, b, level) {
    const P = root.TzSitePlay, a = level && P ? P.house(level) : null, to = a ? ui.pic.getBoundingClientRect() : null;
    if (!a || !(to.width > 0) || !a.canvas.animate) return null;
    const q = b.polys.flat(), x0 = Math.min(...q.map((p) => p[0])), x1 = Math.max(...q.map((p) => p[0])), y1 = Math.max(...q.map((p) => p[1])), f = a.frame, r = a.rect, s = (x1 - x0) / r.w;
    const x = to.left + x0 - (r.x - f.x) * s, y = to.top + y1 - (r.y + r.h - f.y) * s, at = (px, py, z) => 'translate(' + px.toFixed(1) + 'px,' + py.toFixed(1) + 'px) scale(' + z.toFixed(3) + ')';
    doc.body.append(a.canvas);
    const fly = a.canvas.animate([{ transform: at(f.x, f.y, 1), easing: 'cubic-bezier(.3,0,.5,1)' }, { transform: at((f.x + x) / 2, Math.min(f.y, y) - 46, (1 + s) / 2), offset: 0.6, easing: 'cubic-bezier(.5,0,.8,.6)' }, { transform: at(x, y, s) }], { duration: 620, fill: 'both' });
    root.TzEnds.anim(fly, 0, 'house_fly').then(() => a.canvas.remove());
    return fly;
  }
  // 1.9.0 L10 I2: a block on the canvas c in the pauses (work.js 'win:' + part), its houses plain until it is whole -> a promise, or null when it is painted already.
  // It is asked for with the screen it belongs to: on another one it is dropped. After 1.5 s the rest goes in larger pieces: the house that falls waits for it
  // the block of a won level on its piece of street, at its own hour (street-picture.js); before that file is here, the block alone
  const posing = () => (root.TzStreet && root.TzStreet.pose ? root.TzStreet : null);
  function pose(g, v, up, whole, e) { if (posing()) posing().pose(g, v, up, whole, e); else paint(g, v, up, whole, e); }
  // only what is left of a painting, 40 ms at a time: the screen still moves in between
  async function toEnd(it, here) {
    for (let more = true; more && here();) {
      const end = root.performance.now() + 40;
      while (more && root.performance.now() < end) more = !it.next().done;
      if (more) await after(0);
    }
  }
  function calmly(part, c, v, up, whole, e, bare) {
    const W = root.TzWork, C = root.TzCity, name = 'win:' + part, at = root.Teselo && root.Teselo.screen;
    const here = () => !root.Teselo || root.Teselo.screen === at, now = () => { c.g.clearRect(0, 0, v.w, v.h); pose(c.g, v, up, whole, e); }, Q = posing();
    if (!W || (C && C.cfg && C.cfg('live.work.on', true) === false)) { now(); return null; }
    if (bare && Q) Q.poseUnder(c.g, v, e, up); else if (bare) for (let i = 0; i < up && i < v.bs.length; i++) unpainted(c.g, v, i, e);
    const t = bare ? canvas(v.w, v.h, c.c.className) : c;          // not seen yet: on its own canvas
    const it = (Q ? Q.poseSteps : steps)(t.g, v, up, whole, e);
    let late = false;                                              // the queue has it no more
    const job = (Q ? Q.poseReady(v, e) : Promise.resolve()).then(() => !late && W.run(name, it, { first: true, ms: 28, alive: here }));
    return root.TzEnds.wait(job, 1500, 'late', 'win_block').then(async (ok) => {
      if (ok === 'late') {
        late = true;
        W.drop(name);
        await toEnd(it, here);
      }
      if (here() && (ok === true || ok === 'late')) {
        if (t !== c) { c.c.replaceWith(t.c); c.c.width = c.c.height = 0; Object.assign(c, t); }   // its place is taken, not copied: a copy is a stop of its own
      } else if (here()) now();
    });
  }
  let stood = null;                                              // the block as it was before the win, when it is on its canvas: { c, g, k, w, h }
  // o (game/take.js): w, h another size; rise: it stands up from the ground; level: the house comes from under the board
  function drop(ui, g, k, whole, o) {
    const { w, h } = { w: 150, h: 92, ...o }, v = view(g, w, h), had = stood && stood.g === g && stood.k === k - 1 && stood.w === w && stood.h === h ? stood : null, base = had ? had.c : canvas(w, h, 'tz-st-c');
    stood = null;
    ui.pic.append(base.c);
    if (!base.g || still() || !base.c.animate) {
      const p = base.g ? calmly('all', base, v, k, whole, ui.e, !had) : null;
      if (p) return p.then(() => ui.land());
      ui.land();
      return Promise.resolve();
    }
    const p = had ? null : calmly('base', base, v, k - 1, false, null, true);
    return p ? p.then(() => falls(ui, v, base, k, whole, o)) : falls(ui, v, base, k, whole, o);
  }
  function walled(w, h, v, i, e) {
    const x = canvas(w, h, ''), Q = posing();
    if (Q) Q.poseHouse(x.g, v, i, e, 60); else { x.g.translate(0, 60); house(x.g, v.bs[i], v, none, { i, e }); }
    return x.c;
  }
  function falls(ui, v, base, k, whole, o) {
    const { w, h } = v, rise = !!(o && o.rise), b = v.bs[k - 1];
    const s = canvas(w, h + 60, 'tz-st-c tz-st-fly'), glow = canvas(w, h, 'tz-st-c');
    s.g.translate(0, 60); done(houseBy(s.g, b, v, none, null));       // on its way: the plain bright colour of a piece
    const walls = walled(w, h + 60, v, k - 1, ui.e);                 // it has them the moment it stands
    const lights1 = calmly('glow', glow, v, k, whole, ui.e);        // while the house falls
    glow.c.style.opacity = '0';
    s.c.style.transformOrigin = b.m[0] + 'px ' + (b.m[1] + 60) + 'px';
    ui.pic.append(s.c, glow.c);
    const come = rise ? null : carried(ui, b, o && o.level);
    if (come) s.c.style.opacity = '0';
    const fall = come || (rise ? s.c.animate([{ transform: 'scale(1.2,.05)', opacity: 1 }, { transform: 'scale(.9,1.14)', opacity: 1, offset: 0.7 }, { transform: 'scale(1.09,.8)', opacity: 1 }], { duration: 300, easing: 'ease-out', fill: 'both' }) : s.c.animate([{ transform: 'translateY(-74px)', opacity: 0 }, { transform: 'translateY(-62px)', opacity: 1, offset: 0.22 }, { transform: 'none', opacity: 1 }], { duration: 440, delay: 160, easing: 'cubic-bezier(.55,0,.9,.55)', fill: 'both' }));
    const then = (a, fn) => root.TzEnds.after(a, fn, 'house');   // each step has its own end, and all of them together one more
    return root.TzEnds.wait(new Promise((ok) => {
      then(fall, () => {
        s.c.style.opacity = '';
        s.g.setTransform(1, 0, 0, 1, 0, 0); s.g.clearRect(0, 0, s.c.width, s.c.height); s.g.drawImage(walls, 0, 0);
        cue('thud'); cue('place', 7);
        if (B().haptic) B().haptic(18);
        dust(ui.pic, b);
        plain(base.c, [{ transform: 'none' }, { transform: 'translateY(2.5px)', offset: 0.35 }, { transform: 'none' }], { duration: 230, easing: 'ease-out' });
        const sit = s.c.animate([{ transform: 'scale(1.09,.8)' }, { transform: 'scale(.96,1.08)', offset: 0.5 }, { transform: 'none' }], { duration: 300, easing: 'ease-out' });
        ui.land();
        const lit1 = (f) => then(sit, () => { if (lights1) lights1.then(f); else f(); });
        lit1(() => {
          cue('goalLand');
          const lit = glow.c.animate([{ opacity: 0 }, { opacity: 1 }], { duration: whole ? 520 : 260, easing: 'ease-out', fill: 'both' });
          then(lit, () => { base.c.remove(); s.c.remove(); glow.c.style.opacity = ''; lit.cancel(); ok(); });
        });
      });
    }), 5000, () => { if (ui.pic.isConnected) { s.c.remove(); glow.c.style.opacity = ''; } }, 'house_all');
  }
  function count(ui, k, n) {
    ui.num.textContent = ofN(k, n);
    ui.fill.style.transform = 'scaleX(' + k / n + ')';
    if (!still()) plain(ui.num, [{ transform: 'scale(1)' }, { transform: 'scale(1.18)', offset: 0.35 }, { transform: 'scale(1)' }], { duration: 300, easing: 'ease-out' });
  }
  function owned(ui) {
    ui.box.classList.add('tz-st-own');
    ui.num.textContent = T('¡Es tuya!', 'It is yours!', 'É sua!');
    ui.sub.textContent = ui.e && HOME.test(ui.e.c) ? T('Solo tú la ves', 'Only you see it', 'Só você o vê') : T('Te da monedas en Ciudad', 'It gives you coins in City', 'Dá moedas para você na Cidade');
    if (!still()) plain(ui.num, [{ transform: 'scale(.6)', opacity: 0 }, { transform: 'scale(1.14)', opacity: 1, offset: 0.6 }, { transform: 'none' }], { duration: 380, easing: 'ease-out' });
    cue('unlock');
  }
  // the building of this level is up and has not been seen rising yet: the one rule for the strip and for the room kept for it
  function due(level) {
    if (!on()) return false;
    const s = state(), n = Math.trunc(Number(level) || 0);
    return n === s.l && n > s.sl && s.k > 0;
  }
  let asked = 0;   // the last onWin's number: an older one whose shapes come late draws nothing
  const ofHouses = () => T('casas', 'houses', 'casas');
  function before(level, box) {
    const n = Math.trunc(Number(level) || 0), my = asked;
    if (!on()) return;
    const show = () => {
      if (my !== asked || !box.isConnected) return;
      const s = state(), g = curGeo(s), at = due(n) && g ? { g, k: s.k - 1, n: s.n, whole: false, name: nameAt(s), e: null } : stands();
      if (at) box.replaceChildren(rest(at, sizeOf(box)).box);
    };
    if (due(n) && !curGeo(state())) ready().then(show).catch((e) => oops('win', e)); else show();
  }
  // a block at rest, with its words
  function rest(at, z) {
    const ui = strip(at.name, at.k, at.n, z.w, z.h), c = canvas(z.w, z.h, 'tz-st-c');
    ui.e = at.e;
    ui.box.classList.add('tz-st-plain'); ui.sub.textContent = ofHouses();
    if (at.whole) ui.num.textContent = T('Terminada', 'Finished', 'Terminado');
    if (at.whole) ui.sub.textContent = T('con ' + at.n + ' casas', 'with ' + at.n + ' houses', 'com ' + at.n + ' casas');
    ui.pic.append(c.c);
    stood = null;
    if (!c.g) return ui;
    const p = calmly('rest', c, view(at.g, z.w, z.h), at.k, at.whole, at.e, true), known = () => { stood = { c, g: at.g, k: at.whole ? -1 : at.k, w: z.w, h: z.h }; };
    if (p) p.then(known); else known();
    return ui;
  }
  // 1.10.0: the next house begins on the result, before the tap: when this one stands and is counted, the next plot lights up in the same picture and
  // stays so; the walk to the board starts from it (next.js). Nobody waits for it: the result is over already. A weak or a slow phone goes without
  const SOON = 250, SLOW = 4000;
  function begins(ui, g, r, my) {
    const N = root.TzNext, Q = root.GamekitQuality, light = !!Q && !!Q.body && Q.body() === 'light';
    if (r.whole || light || !g.l[r.k] || Date.now() - r.t0 > SLOW || !N || !N.plot || !N.on() || B().cfg('live.loops.next', true) === false) return;
    setTimeout(() => {
      if (my !== asked || !ui.pic.isConnected) return;
      try {
        const v = view(g, ui.w, ui.h), p = N.plot(v.bs[r.k], v, r.level);
        p.classList.add('tz-st-next');
        ui.pic.append(p);
        if (!still()) plain(p, [{ transform: 'translateY(6px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 260, easing: 'ease-out' });
      } catch (e) { oops('begins', e); }
    }, SOON);
  }
  function onWin(level, stars, box) {
    if (!box) return;
    const z = sizeOf(box), big = z.h > 92;   // big: the block of before() stands there already, and stays until the new one is painted
    if (!big) box.replaceChildren();
    if (!on()) { box.dataset.done = '1'; return; }
    const s = state(), n = Math.trunc(Number(level) || 0);
    if (win(s, n)) save();                 // the platform's 'finished' has booked it already; a page without it: here
    const my = ++asked;
    if (!due(n)) { quiet(n, box, z); box.dataset.done = '1'; return; }   // a level played again raises nothing
    const k = s.k, need0 = s.n, whole = k >= need0, first = !s.i && k === 1, t0 = Date.now();
    ready().then((g) => {
      const name = nameAt(s), e = whole ? finish(g) : null;
      if (!box.isConnected || my !== asked) return;
      s.sl = n; save();
      const ui = strip(name, k - 1, need0, z.w, z.h);
      ui.e = e;
      const rule = first && !s.r1;   // told once in a life (1.9.0 L5 I1): here or over the board after level 1 (take.js)
      if (rule) { s.r1 = 1; save(); }
      ui.sub.textContent = rule ? T('Cada nivel ganado levanta una casa', 'Each level you win raises a house', 'Cada nível vencido ergue uma casa') : ofHouses();
      if (!first) ui.box.classList.add('tz-st-plain');
      ui.land = () => count(ui, k, need0);
      box.replaceChildren(ui.box);
      if (!still() && !big) plain(ui.box, [{ transform: 'translateY(10px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 220, easing: 'ease-out' });
      return drop(ui, g, k, whole, { ...z, level: n }).then(() => {
        const show = box.isConnected ? newsOf({ level: n, whole, built: true }) : null;
        each('strip', ui);
        if (show) { box.dataset.news = '1'; ui.box.classList.remove('tz-st-plain'); show(ui); }   // the result gives it time to be read (ui.js seqCity)
        if (e && box.isConnected) each('closed', ui, e);
        begins(ui, g, { k, whole, level: n + 1, t0 }, my);
      });
    }).catch((e) => { oops('win', e); }).then(() => { if (my === asked) box.dataset.done = '1'; });
  }
  // ---------------- one more house, with a video (house2.js) ----------------
  // in the save first, whatever is on the screen -> what there is to show: { g, k, n, whole, name, e }; null: paid before, or its block is
  // not known here yet (it is closed, if whole, the next time Inicio is seen)
  function extraNow(token) {
    const s = state();
    if (!extra(s, token)) return null;
    save();
    const g = curGeo(s), r = { g, k: s.k, n: s.n, whole: s.k >= s.n, name: nameAt(s), e: null };
    if (r.whole && g) r.e = finish(g);
    homeSig = '';
    return g ? r : null;
  }
  // the result's picture, as onWin leaves it: build(ui, z) raises the house on it -> Promise. A block that is whole has its whole ceremony
  function raise(box, r, build) {
    const z = sizeOf(box), my = ++asked, ui = strip(r.name, r.k - 1, r.n, z.w, z.h), t0 = Date.now();
    ui.e = r.e;
    ui.sub.textContent = ofHouses();
    ui.box.classList.add('tz-st-plain');
    ui.land = () => count(ui, r.k, r.n);
    box.dataset.done = '0';
    box.replaceChildren(ui.box);
    return Promise.resolve().then(() => build(ui, z)).catch((e) => { oops('raise', e); ui.pic.replaceChildren(rest(r, z).pic.firstChild); count(ui, r.k, r.n); }).then(() => {
      if (!box.isConnected || my !== asked) return;
      const show = r.whole ? newsOf({ level: state().l, whole: true, built: true }) : null;
      each('strip', ui);
      if (show) { box.dataset.news = '1'; ui.box.classList.remove('tz-st-plain'); show(ui); }
      if (r.e) each('closed', ui, r.e);
      begins(ui, r.g, { k: r.k, whole: r.whole, level: state().l + 1, t0 }, my);
    }).catch((e) => oops('raise', e)).then(() => { if (my === asked) box.dataset.done = '1'; });
  }
  // the block as it stands now: { g, k, n, whole, name, e } or null (not known on this phone yet)
  function stands() {
    const s = state(), g = s.k > 0 ? curGeo(s) : null, e = s.L[s.L.length - 1], w = lastGeo(s);
    if (g && s.k < s.n) return { g, k: s.k, n: s.n, whole: false, name: nameAt(s), e: null };
    return w ? { g: w, k: e.n, n: e.n, whole: true, name: nameAt(e), e } : null;
  }
  // a level that raises no building, with something new all the same (a fiesta's lines): the block as it stands, and that
  function quiet(n, box, z) {
    const at = stands(), end = took === n ? at && at.e : null, show = at ? newsOf({ level: n, whole: !!end, built: !!end }) : null;
    took = 0;
    if (!show) return;
    const ui = rest(at, z);
    ui.box.classList.remove('tz-st-plain');
    if (z.h <= 92) { ui.sub.textContent = ''; ui.num.textContent = ofN(at.k, at.n); }
    box.replaceChildren(ui.box);
    if (end) each('strip', ui);
    box.dataset.news = '1'; show(ui);
    if (end) each('closed', ui, end);
  }
  // asked before the stars land, to keep the room of the strip
  function expects(level) {
    if (!on()) return false;
    const n = Math.trunc(Number(level) || 0);
    if (due(n) || took === n) return true;
    return !!stands() && !!newsOf({ level: n, whole: false, built: false });
  }

  // Inicio: the block as it stands, painted again only when it has changed
  let homeSig = '';
  // the hour the windows follow; HQ live.home.street false: the same lights all day, as before
  const dayOn = () => B().cfg('live.home.street', true) !== false;
  const clock = () => { const C = root.GamekitConnection; return C && C.shared ? C.shared().now() : Date.now(); };
  const hourNow = () => (!dayOn() ? undefined : root.TzHour ? root.TzHour.hour() : new Date(clock()).getHours());   // C30: hour.js
  const missing = (n) => (n === 1 ? T('Falta 1 casa', '1 house to go', 'Falta 1 casa') : T('Faltan ' + n + ' casas', n + ' houses to go', 'Faltam ' + n + ' casas'));
  function homePaint(box, g, k, n, name, whole, e) {
    const HS = root.TzHomeStreet, city = HS ? HS.card() : null, hour = hourNow();
    if (city && !box.firstChild) { homeSig = ''; box.append(el('i')); }   // empty it has no size (gk-theme.css)
    const z = city ? city.size() || [176, 106] : [], sig = [...z, name, k, n, whole, lang(), hour, city ? city.key : '', ...(city ? [] : each('sig'))].join('|');
    if (sig === homeSig && box.firstChild) return;
    homeSig = sig;
    const w = z[0] || Math.max(96, Math.min(150, box.clientWidth || 150)), h = z[1] || Math.round(w * 0.613), ui = strip(name, k, n, w), c = canvas(w, h, 'tz-st-c');
    if (!c.g) return;
    // 1.9.0 L5 I2: the block is Inicio itself (home-street.js), so this card shows the city as the player last saw it, from edge to edge whatever size it was kept at
    if (city) { city.draw(c.g, w, h); ui.box.classList.add('tz-st-city'); ui.pic.style.width = ''; } else pose(c.g, view(g, w, h), whole ? g.l.length : k, whole, e);
    ui.pic.append(c.c);
    ui.box.classList.add('tz-st-home');
    if (hour !== undefined && !whole) ui.num.textContent = missing(n - k);
    if (whole) ui.box.classList.add('tz-st-own');
    if (whole) ui.num.textContent = T('Manzana terminada', 'Block finished', 'Quarteirão pronto');
    box.replaceChildren(ui.box);
    each('home', ui);
  }
  function homeShow(box) {
    const s = state(), g = s.k > 0 ? curGeo(s) : lastGeo(s);
    if (s.k > 0 && s.k < s.n && g) { homePaint(box, g, s.k, s.n, nameAt(s), false); return true; }
    const e = s.L[s.L.length - 1], whole = e && lastGeo(s);
    if (whole) homePaint(box, whole, 1, 1, nameAt(e), true, e);
    return !!whole && s.k < 1;
  }
  let homeT = 0;
  const scene = () => { if (root.TzHomeStreet) root.TzHomeStreet.look(); };   // the picture of Inicio looks at it again
  function repaint() { if (homeBox && homeBox.isConnected && on()) homeShow(homeBox); scene(); }
  function home(box) {
    if (!box) return;
    homeBox = box;
    if (!on()) { box.replaceChildren(); return; }
    send();
    if (root.TzDay && root.TzDay.up() && parts.day) parts.day.visit(box);   // the day's prize first; it calls the others when it is taken
    else each('visit', box);
    if (state().nw) calm(tellMove);
    if (homeShow(box) || homeT) return;
    // nothing to paint from on this phone yet (the welcome block, a save that came from another phone): once Inicio is quiet
    const s = state();
    if (!s.k && !s.L.length) return;
    homeT = setTimeout(() => calm(() => {
      homeT = 0;
      settle().then(() => { if (box.isConnected) homeShow(box); scene(); }).catch((e) => oops('home', e));
    }), 1200);
  }
  // the shapes of what has to be seen; closes a block that was whole before its place was known
  function settle() {
    const s = state();
    if (s.k > 0) return ready().then((g) => finish(g));
    const e = s.L[s.L.length - 1];
    if (!e || lastGeo(s)) return Promise.resolve();
    return cityData(e.c).then((d) => shapes(d.C, e.b, e.n)).catch((x) => { if (HOME.test(e.c)) return someBlock(e.n); throw x; }).then((g) => { shapesKept().last = { c: e.c, b: e.b, s: e.s, g }; write(GEO, geo); });
  }
  // ================ the first three levels in one take (game/take.js has the scene; here the block and its city) ================
  // three plain houses on three plots: what stands there while the real block of a slow phone is still on its way
  const PLAIN = { o: [0, 0], l: [[150, 0, [0, 0, 170, 0, 170, 190, 0, 190]], [210, 1, [185, 0, 340, 0, 340, 190, 185, 190]], [170, 2, [0, 205, 340, 205, 340, 330, 0, 330]]] };
  let took = 0;   // the level whose whole block the take has just shown: its result has the strip at rest and what others add to it
  // the block of the first three levels in `host`, w x h px -> { real(), load(), still(k, whole), raise(k, o), lift(), fall() }
  function stage(host, w, h) {
    const ui = { pic: host, land() {}, e: null };
    let g = curGeo(state()) || PLAIN;
    const plain3 = () => g === PLAIN;
    host.style.width = w + 'px'; host.style.height = h + 'px';
    function stand(k, whole) {
      const c = canvas(w, h, 'tz-st-c');
      if (c.g) pose(c.g, view(g, w, h), k, whole);
      host.replaceChildren(c.c);
    }
    // every house on its own canvas over the bare ground: they leave upwards (out) or come down, one after the other -> Promise
    function houses(out, whole) {
      const v = view(g, w, h), base = canvas(w, h, 'tz-st-c');
      if (!base.g || still() || !base.c.animate) { stand(out ? 0 : 3, whole); return Promise.resolve(); }
      pose(base.g, v, 0, false);
      host.replaceChildren(base.c);
      return root.TzEnds.wait(Promise.all(v.bs.map((b, i) => new Promise((ok) => {
        const s = canvas(w, h + 60, 'tz-st-c tz-st-fly'), up = [{ transform: 'none', opacity: 1 }, { transform: 'translateY(-70px)', opacity: 0 }];
        s.g.translate(0, 60); done(houseBy(s.g, b, v, none, null));
        host.append(s.c);
        const a = s.c.animate(out ? up : [...up].reverse(), { duration: out ? 260 : 340, delay: i * 90, easing: out ? 'ease-in' : 'cubic-bezier(.55,0,.9,.55)', fill: 'both' });
        root.TzEnds.after(a, () => { if (!out) { cue('thud'); dust(host, b); } ok(); }, 'houses');
      }))), 3000, null, 'houses_all').then(() => stand(out ? 0 : 3, whole));
    }
    return {
      real: () => !plain3(),
      load: () => (plain3() ? ready().then((x) => { g = x; }) : Promise.resolve()),
      still: stand,
      raise(k, whole, o) { host.replaceChildren(); ui.land = (o && o.land) || (() => {}); return drop(ui, g, k, whole, { w, h, rise: !(o && o.sky) }).then(() => { if (host.isConnected) stand(k, whole); }); },
      lift: () => houses(true, true),
      fall: () => { g = curGeo(state()) || g; return houses(false, true); }
    };
  }
  // levels 1 to 3 in one take: a player whose very first block is in work, one level at a time
  function takes(level) {
    if (!on() || (B().cfg && B().cfg('live.ftue.take', true) === false)) return false;
    const s = state();
    if (level === 3 && !curGeo(s)) return false;   // no real block yet: level 3 has its usual result
    return level >= 1 && level <= 3 && !s.i && !s.w && !s.L.length && s.n === 3 && s.k === level - 1 && s.l === level - 1;
  }
  function saw(level) { const s = state(); if (level > s.sl) { s.sl = level; if (level === 1) s.r1 = 1; save(); } }   // r1: level 1's line is told over the board
  // the third building is up and the player goes on: the block is closed here, before the result
  function close3(level) {
    const s = state(), g = curGeo(s);
    saw(level);
    if (g && finish(g)) took = level;
  }
  // the block in work goes to another city, chosen by the player: its shapes there. Nothing changes if that city cannot be read
  function rehome(id) {
    const s = state(), was = { ...s, L: s.L.map((e) => ({ ...e })) }, cur = shapesKept().cur;
    const back = (e) => { for (const k of Object.keys(s)) delete s[k]; Object.assign(s, was); shapesKept().cur = cur; write(GEO, geo); save(); throw e; };
    return (busy || Promise.resolve()).catch(() => null).then(() => cityData(id)).then((d) => {
      if (!resettle(s, id, d.C, String((plat().data.meta || {}).firstDay || ''), {})) throw new Error('no free block');
      for (const e of s.L) if (e.c === id) e.s = nameOf(d, e.b, nameBefore(s, e)) || e.s;
      delete shapesKept().cur; delete s.a; delete s.full;
      s.h = id;
      return ready();
    }).then((g) => { chosen(id); return g; }, back);
  }
  // ================ «Change city» (move.js has the page) ================
  const whoAmI = () => { const me = B().me ? B().me() : null; return (me && me.id) || String((plat().data.meta || {}).firstDay || ''); };
  const moveSig = (s) => JSON.stringify([s.i, s.k, s.n, s.c, s.b, s.L.map((e) => [e.i, e.c, e.b])]);
  // what would go to the city `id` and where each would stand -> Promise<{ one, all }>: goers() + seats (null: no room), in, sig. NOTHING IS WRITTEN
  function going(id, tried) {
    return (busy || Promise.resolve()).catch(() => null).then(settle).catch(() => null).then(() => Promise.all([cityData(id), board(id)])).then(([d, b]) => {
      const s = state(), there = s.L.filter((e) => e.c === id), gift = root.TzGiftHouse ? root.TzGiftHouse.block(id, d.C) : -1;
      for (const x of s.no || []) if (x[0] === id) b.taken.add(x[1]);
      if (gift >= 0) b.taken.add(gift);
      const by = stays(s, id) ? { b: s.b, s: s.s } : null;
      if (by) b.taken.add(s.b);
      const keep = s.L.filter((e) => e.was && e.was[0] === id).map((e) => e.was[1]);   // where their blocks stood there: for each its own
      const plan = (all) => {
        const p = goers(s, id, all), l = [...p.list, ...(p.cur ? [{ n: s.n, was: s.was }] : [])];
        return { ...p, sig: moveSig(s), seats: l.length ? seats(l, id, d, { taken: b.taken, there, from: gift >= 0 && !b.from.length ? [gift] : b.from, who: whoAmI(), lead: !!(p.main || p.cur), keep, by }) : [] };
      };
      // no room where they want to go: their street stands in a neighbourhood of that city (to: which one)
      const one = plan(false), out = [...(tried || []), id], x = one.seats || out.length > 4 ? '' : (((b.nb || {}).l) || []).find((q) => TOWN.test(q.id) && q.free > 0 && !out.includes(q.id));
      if (x) return going(x.id, out);
      return { one, all: plan(true), to: tried ? { id, name: cityName(id) } : null };
    });
  }
  // one of those two is done -> false: the street has changed since, or there is no room: nothing has moved
  function move(p) {
    const s = state(), sv = read('tz_city2') || {}, maps = [sv.own, B().frame && live && live.sv ? live.sv.own : null].filter(Boolean), x = shapesKept();
    if (!p.seats || p.sig !== moveSig(s)) return false;
    const F = root.TzFiestas, here = [...p.list];
    for (const e of here) {
      for (const own of maps) {
        const o = (own[e.c] || {})[e.b];
        if (o && !o.on && e.y) e.ls = 1;                       // a battle took it from them: it goes in their street, and comes back on no map
        if (o && o.on && o.st) { if (o.f) { e.ob = { ...o }; delete e.ob.m; } delete own[e.c][e.b]; }
      }
      if (!e.cc) e.cc = (F && F.CITY_CC && F.CITY_CC[e.c]) || country0();   // its people keep the names they have
    }
    moved1(s, p);
    here.forEach((e, i) => remember(e, p.seats[i].g));
    if (p.cur) x.cur = { c: s.c, b: s.b, n: s.n, g: p.seats[here.length].g }; else if (!stays(s, p.id)) delete x.cur;
    const e = s.L[s.L.length - 1], at = here.indexOf(e);
    if (at >= 0) x.last = { c: e.c, b: e.b, s: e.s, g: p.seats[at].g };
    write(GEO, geo);
    write('tz_city2', sv);
    chosen(p.id);
    save();
    homeSig = '';
    sentAt = 0; setTimeout(send, 0);
    repaint();
    return true;
  }
  // a block of theirs on the map, won in a battle or finished with levels: in any city, or (there) in that one
  function owns(id) {
    const own = (read('tz_city2') || {}).own || {}, in1 = (c) => Object.values(own[c] || {}).some((o) => o && o.on);
    return (id ? in1(id) : Object.keys(own).some(in1)) || state().L.some((e) => !id || e.c === id);
  }
  // the city has its answer: it opens there and does not ask again (mundo/first.js where)
  function chosen(id) {
    if (towns[id]) { const s = state(); s.tn = { ...s.tn, [id]: towns[id] }; }   // the name of a town, for the next time the game opens
    const h = homes();
    if (h.now) { h.now = ''; write(HKEY, h); }   // another city was chosen after the street: the next block rises there
    const sv = read('tz_city2') || {};
    sv.city = id; sv.first = { ...sv.first, city: 1 };
    write('tz_city2', sv);
  }
  // ---------- which city ----------
  const towns = {};   // the towns found in this session: id -> name
  function cityName(id) {
    const n = (root.TzCityNames || {})[id], l = lang();
    if (HOME.test(id)) return (homes().a[id] || {}).town || '';
    if (!n) return towns[id] || (state().tn || {})[id] || '';
    if (l === 'pt') return n[3];
    return l === 'es' ? n[1] : n[2];
  }
  const topCities = () => (CITIES[country0()] || CITIES.ES).split(' ').slice(0, 6);
  const bare = (x) => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  // cities and towns whose name starts like q: the 60 of the phone at once, the server's towns when there is a connection
  function findCity(q, got) {
    const b = bare(q), N = root.TzCityNames || {};
    if (b.length < 2) { got([]); return; }
    const here = Object.keys(N).filter((id) => N[id].slice(1).some((x) => bare(x).startsWith(b))).slice(0, 5).map((id) => ({ id, name: cityName(id), where: '' }));
    got(here);
    if (!B().call) return;
    B().call('GET', '/v1/city/find', { q: String(q).trim().slice(0, 40), cc: country0() }).then((j) => {
      const more = ((j && j.towns) || []).filter((t) => !here.some((c) => bare(c.name) === bare(t.name))).slice(0, 8).map((t) => { towns[t.id] = String(t.name).slice(0, 80); return { id: t.id, name: towns[t.id], where: t.a1 || '', gid: t.ready ? 0 : t.gid }; });
      got([...here, ...more]);
    }, () => got(here, true));
  }
  // a town nobody has asked for yet: the server draws it (about a minute), pct(0-100) meanwhile -> Promise
  function makeTown(t, pct) {
    if (!t.gid) return Promise.resolve();
    const until = Date.now() + 180000;
    const look = (j) => {
      if (j.state === 'done') return null;
      if (!j.job && !j.state) throw new Error('refused');
      if (['small', 'fail', 'wait'].includes(j.state) || Date.now() > until) throw new Error('town ' + j.state);
      pct(Math.max(0, Math.min(99, Math.trunc(Number(j.pct) || 0))));
      return after(2500).then(() => B().call('GET', '/v1/city/job/' + (j.job || t.job), {})).then((x) => look({ ...x, job: j.job || t.job }));
    };
    return B().call('POST', '/v1/city/gen', { gid: Number(t.gid) }).then((j) => { if (!j || !j.ok) { throw new Error('refused'); } return look(j); });
  }

  const calm = (f) => { if (root.requestIdleCallback) root.requestIdleCallback(f, { timeout: 4000 }); else setTimeout(f, 50); };

  // a level starts: 2.5 s later, with the board at rest, the block of its win is made ready
  function levelStart() {
    if (!on()) return;
    setTimeout(() => calm(() => { ready().catch((e) => oops('ready', e)); }), 2500);
  }
  function finished(r) {
    if (!r || r.mode !== 'level' || !there()) return;
    const seen = on();
    if (r.won && win(state(), r.level)) {
      if (!seen) state().qt = 1;           // houses that nobody has seen rise: owed.js shows them the day they are wanted
      save();
    }
    if (seen) each('finished', r);
  }
  function wire() {
    const P = plat();
    if (!P || !P.on) return false;
    P.on('levelStart', levelStart);
    P.on('finished', finished);
    if (there()) state();                  // a player from before 1.9.0 is known as one from the first start
    return true;
  }
  // the city of the map where the player's street is; at home, the nearest one. '' = no street yet (mundo/first.js: nobody is asked what this says)
  function cityHere() {
    const s = state();
    if (!s.c || !HOME.test(s.c)) return s.c || '';
    const h = homes().a[s.c];
    return h && Array.isArray(h.sq) && h.sq.length === 2 ? nearestCity(h.sq) : cityFor(country0());
  }
  root.TzStreet = { going, move, owns, cityHere, extra: extraNow, raise, drop, dust, onWin, before, home, city, expects, due, takes, saw, close3, stage, rehome, there, cityName, topCities, findCity, makeTown, add, repaint, rules: RULES, state, ready, save, on, home0, country: country0, T, still, el, canvas, cue, speaking,
    left: () => (on() ? left(state()) : null), plain: PLAIN, block, blockHere, lots, hold, begin, finish, lookOf, data: cityData, stands, plots: () => curGeo(state()), sig: (id) => { try { return parts[id] && parts[id].sig ? String(parts[id].sig()) : ''; } catch (e) { return ''; } }, looks: () => each('sig').join('|'), missing, dayOn, clock, hour: hourNow,
    homeAsk, homeNow, homeName, homes, homeWrite: (h) => write(HKEY, h), homeGo, homeAgain, homeForget, homeData };
  setTimeout(() => { if (!wire()) root.addEventListener('load', wire, { once: true }); }, 0);
})(typeof window !== 'undefined' ? window : globalThis);
