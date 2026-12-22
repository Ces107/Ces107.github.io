// Teselo 1.5.0 «Ciudad» real calendar (S10): the fiestas of Spain and Latin America on their real dates, per country or
// per city. Each one is a themed day or span: one of the 12 genes is on in every duel of that city, a sticker, and a line
// on the map («Novedades», core's #msg line under the city plate). The server (gamekit-api app/city_cal.py, the SAME
// table) names S8's weekend «Asalto» after it and stretches its window over the fiesta (event.theme, money.js shows it).
// Dates: fixed days, or days from Easter Sunday (computed, Gregorian). Nothing guessed: a fiesta whose dates move by
// local decree (Feria de Abril, Semana Grande, Vendimia ...) is not in the table.
//   M.cal.now(city?, t?)        -> the fiesta of that city (default: the open one) at t, or null:
//                                  {id, start, end ('YYYY-MM-DD', end included), days, gene, art, es, en, name, place}
//   M.cal.next(n?, city?)       -> the next n fiestas of that city (today's first)
//   M.cal.list(cc, city, from, to) -> every fiesta of a country / city between two days ('YYYY-MM-DD')
//   M.cal.gene()                -> the gene the fiesta adds to the open city's duels today, or null (already on / none)
//   M.cal.line(ev)              -> «Fallas · Bombas en cada duelo · hasta el 19 mar»
//   M.cal.upcomingHtml(n?)      -> '<ul class="ca-next">' of the next n fiestas (sticker, name, days) for any sheet
//   M.cal.easter(y) -> [month, day];  M.cal.cc(city) -> country code;  M.cal.TABLE
// HQ (bridge cfg): city.cal.on (true) the whole calendar, city.cal.gene (true) the gene in the duels.
// API: coord/v140/API.md · journal coord/v140/S10-share.md
(function () {
  'use strict';
  const M = window.M;
  if (!M) return;
  M.loaded.push('calendar');
  const T = M.T, sv = M.sv;
  if (!sv.cal || typeof sv.cal !== 'object') sv.cal = {};
  const S = sv.cal;
  if (!S.seen || typeof S.seen !== 'object') S.seen = {};

  // ---------------- the table ----------------
  // [id, where, when, days, gene, art, name es, name en]
  //   where: '*' = every country below (ALL), upper-case codes = those countries, lower-case ids = those cities
  //   when:  'MM-DD' (that day every year) or 'E+n' / 'E-n' (days from Easter Sunday)
  //   art:   'g' = the gene's sticker, 'e' = the city's emblem, else a path under art/
  const ALL = 'ES MX AR CO CL PE VE EC UY PY BO CR CU GT DO HN SV NI PA PR BR PT';
  const LENT = 'ES MX AR CO CL PE VE EC UY PY BO CR GT DO HN SV NI PA PR BR PT';   // Carnaval before Lent (Cuba's is in summer)
  const TABLE = [
    // every country
    ['navidad', '*', '12-24', 2, 'gold', 'city/chest', 'Navidad', 'Christmas'],
    ['anonuevo', '*', '12-31', 2, 'golden', 'g', 'Año Nuevo', 'New Year'],
    ['carnaval', LENT, 'E-50', 4, 'mirror', 'g', 'Carnaval', 'Carnival'],             // Saturday to Shrove Tuesday (Ash Wednesday = E-46)
    ['semanasanta', '*', 'E-3', 4, 'lines', 'g', 'Semana Santa', 'Holy Week'],        // Maundy Thursday to Easter Sunday
    // Spain
    ['reyes', 'ES', '01-05', 2, 'double', 'city/chest', 'Reyes', 'Three Kings'],
    ['hispanidad', 'ES', '10-12', 1, 'surround', 'city/flag', 'Fiesta Nacional', 'National Day'],
    ['fallas', 'valencia', '03-15', 5, 'bomb', 'e', 'Fallas', 'Fallas'],
    ['hogueras', 'alicante', '06-20', 5, 'bomb', 'e', 'Hogueras', 'Hogueras'],
    ['sanfermin', 'pamplona', '07-06', 9, 'wind', 'e', 'San Fermín', 'San Fermín'],
    ['pilar', 'zaragoza', '10-12', 1, 'surround', 'e', 'El Pilar', 'El Pilar'],
    ['sanisidro', 'madrid', '05-15', 1, 'grow', 'e', 'San Isidro', 'San Isidro'],
    ['dosdemayo', 'madrid', '05-02', 1, 'steal', 'e', 'Dos de Mayo', 'Madrid Day'],
    ['santjordi', 'barcelona', '04-23', 1, 'grow', 'e', 'Sant Jordi', 'Sant Jordi'],
    ['merce', 'barcelona', '09-24', 1, 'bomb', 'e', 'La Mercè', 'La Mercè'],
    ['tamborrada', 'sansebastian', '01-20', 1, 'double', 'e', 'Tamborrada', 'Tamborrada'],
    ['galicia', 'acoruna vigo', '07-25', 1, 'wind', 'e', 'Día de Galicia', 'Galicia Day'],
    ['andalucia', 'sevilla malaga granada cordoba', '02-28', 1, 'gold', 'e', 'Día de Andalucía', 'Andalusia Day'],
    ['nouoctubre', 'valencia alicante', '10-09', 1, 'surround', 'e', '9 d\'Octubre', 'Valencian Day'],
    ['asturias', 'gijon', '09-08', 1, 'ice', 'e', 'Día de Asturias', 'Asturias Day'],
    ['canarias', 'laspalmas', '05-30', 1, 'wind', 'e', 'Día de Canarias', 'Canary Islands Day'],
    ['baleares', 'palma', '03-01', 1, 'gold', 'e', 'Día de las Illes Balears', 'Balearic Islands Day'],
    ['murcia', 'murcia', '06-09', 1, 'grow', 'e', 'Día de la Región de Murcia', 'Murcia Day'],
    ['castilla', 'valladolid salamanca', '04-23', 1, 'ice', 'e', 'Día de Castilla y León', 'Castile and León Day'],
    ['aragon', 'zaragoza', '04-23', 1, 'steal', 'e', 'San Jorge', 'Aragon Day'],
    ['cantabria', 'santander', '07-28', 1, 'ice', 'e', 'Día de las Instituciones', 'Cantabria Day'],
    // Latin America
    ['muertos', 'MX', '11-01', 2, 'fog', 'g', 'Día de Muertos', 'Day of the Dead'],
    ['grito', 'MX', '09-15', 2, 'bomb', 'city/flag', 'Independencia', 'Independence Day'],
    ['guadalupe', 'MX', '12-12', 1, 'golden', 'g', 'Virgen de Guadalupe', 'Our Lady of Guadalupe'],
    ['cincodemayo', 'puebla', '05-05', 1, 'steal', 'e', 'Cinco de Mayo', 'Cinco de Mayo'],
    ['mayo25', 'AR', '05-25', 1, 'surround', 'city/flag', '25 de Mayo', 'May Revolution'],
    ['bandera', 'AR', '06-20', 1, 'lines', 'city/flag', 'Día de la Bandera', 'Flag Day'],
    ['julio9', 'AR', '07-09', 1, 'double', 'city/flag', '9 de Julio', 'Independence Day'],
    ['julio20', 'CO', '07-20', 1, 'gold', 'city/flag', '20 de Julio', 'Independence Day'],
    ['patriascl', 'CL', '09-18', 2, 'grow', 'city/flag', 'Fiestas Patrias', 'Fiestas Patrias'],
    ['patriaspe', 'PE', '07-28', 2, 'surround', 'city/flag', 'Fiestas Patrias', 'Independence Day'],
    ['julio5', 'VE', '07-05', 1, 'steal', 'city/flag', '5 de Julio', 'Independence Day'],
    ['agosto10', 'EC', '08-10', 1, 'lines', 'city/flag', '10 de Agosto', 'Independence Day'],
    ['agosto25', 'UY', '08-25', 1, 'surround', 'city/flag', '25 de Agosto', 'Independence Day'],
    ['mayo14', 'PY', '05-14', 2, 'gold', 'city/flag', 'Independencia', 'Independence Day'],
    ['agosto6', 'BO', '08-06', 1, 'ice', 'city/flag', '6 de Agosto', 'Independence Day'],
    ['sept15', 'CR GT HN SV NI', '09-15', 1, 'lines', 'city/flag', '15 de Septiembre', 'Independence Day'],
    ['febrero27', 'DO', '02-27', 1, 'steal', 'city/flag', '27 de Febrero', 'Independence Day'],
    // Brazil, Portugal (S6's cities of 1.5.0; names in Spanish / English: S17's pt dictionary translates the Spanish)
    ['tiradentes', 'BR', '04-21', 1, 'steal', 'city/flag', 'Tiradentes', 'Tiradentes'],
    ['setembro7', 'BR', '09-07', 1, 'surround', 'city/flag', 'Independencia', 'Independence Day'],
    ['republicabr', 'BR', '11-15', 1, 'lines', 'city/flag', 'Día de la República', 'Republic Day'],
    ['saopaulo', 'saopaulo', '01-25', 1, 'grow', 'e', 'Aniversario de São Paulo', 'São Paulo Day'],
    ['saosebastiao', 'riodejaneiro', '01-20', 1, 'golden', 'e', 'São Sebastião', 'São Sebastião'],
    ['dosdejulho', 'salvador', '07-02', 1, 'bomb', 'e', '2 de Julio', 'Bahia Independence Day'],
    ['gaucho', 'portoalegre', '09-20', 1, 'wind', 'e', 'Día del Gaúcho', 'Gaúcho Day'],
    ['saojoao', 'recife fortaleza salvador porto', '06-23', 2, 'bomb', 'e', 'São João', 'São João'],
    ['abril25', 'PT', '04-25', 1, 'surround', 'city/flag', '25 de Abril', 'Freedom Day'],
    ['portugal10', 'PT', '06-10', 1, 'lines', 'city/flag', 'Día de Portugal', 'Portugal Day'],
    ['republicapt', 'PT', '10-05', 1, 'double', 'city/flag', 'Día de la República', 'Republic Day'],
    ['santoantonio', 'lisboa', '06-12', 2, 'grow', 'e', 'Santo António', 'Santo António'],
  ];
  const FROM = '2026-12-22';   // the first day of the calendar (1.5.0 ships on 22 Dec 2026)
  // the city ids of S6's list and their country (a generated town 'g<id>' asks M.cities / M.towns, else the player's)
  const CITY_CC = {
    acoruna: 'ES', alicante: 'ES', barcelona: 'ES', bilbao: 'ES', cordoba: 'ES', gijon: 'ES', granada: 'ES', laspalmas: 'ES',
    madrid: 'ES', malaga: 'ES', murcia: 'ES', palma: 'ES', pamplona: 'ES', salamanca: 'ES', sansebastian: 'ES', santander: 'ES',
    sevilla: 'ES', valencia: 'ES', valladolid: 'ES', vigo: 'ES', zaragoza: 'ES',
    mexico: 'MX', guadalajara: 'MX', monterrey: 'MX', puebla: 'MX', queretaro: 'MX',
    buenosaires: 'AR', cordobaar: 'AR', rosario: 'AR', mendoza: 'AR', laplata: 'AR', mardelplata: 'AR', tucuman: 'AR',
    bogota: 'CO', medellin: 'CO', cali: 'CO', barranquilla: 'CO', lima: 'PE', santiago: 'CL', caracas: 'VE', quito: 'EC',
    montevideo: 'UY', asuncion: 'PY', lapaz: 'BO', sanjose: 'CR', lahabana: 'CU', guatemala: 'GT', santodomingo: 'DO', merida: 'MX',
    saopaulo: 'BR', riodejaneiro: 'BR', belohorizonte: 'BR', salvador: 'BR', fortaleza: 'BR', recife: 'BR', portoalegre: 'BR',
    curitiba: 'BR', manaus: 'BR', lisboa: 'PT', porto: 'PT',
  };
  // each country's main time zone, with its winter offset when the WebView has no time zone data (= city_events.TZ)
  const TZ = {
    ES: ['Europe/Madrid', 1], MX: ['America/Mexico_City', -6], AR: ['America/Argentina/Buenos_Aires', -3], CL: ['America/Santiago', -3],
    CO: ['America/Bogota', -5], PE: ['America/Lima', -5], VE: ['America/Caracas', -4], EC: ['America/Guayaquil', -5],
    UY: ['America/Montevideo', -3], PY: ['America/Asuncion', -3], BO: ['America/La_Paz', -4], CR: ['America/Costa_Rica', -6],
    CU: ['America/Havana', -5], GT: ['America/Guatemala', -6], DO: ['America/Santo_Domingo', -4], PA: ['America/Panama', -5],
    HN: ['America/Tegucigalpa', -6], SV: ['America/El_Salvador', -6], NI: ['America/Managua', -6], PR: ['America/Puerto_Rico', -4],
    BR: ['America/Sao_Paulo', -3], PT: ['Europe/Lisbon', 0],
  };

  // ---------------- date maths (UTC days, no time zone inside) ----------------
  // Easter Sunday, anonymous Gregorian algorithm (Meeus / Jones / Butcher): 2026-04-05, 2027-03-28, 2028-04-16
  function easter(y) {
    const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
    const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
    const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), n = h + l - 7 * m + 114;
    return [Math.floor(n / 31), (n % 31) + 1];
  }
  const DAY = 864e5;
  const pad = (n) => (n < 10 ? '0' : '') + n;
  const iso = (ms) => { const d = new Date(ms); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); };
  const msOf = (s) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
  // the first day of a row in year y (ms, UTC midnight)
  function startOf(row, y) {
    const w = row[2];
    if (w[0] === 'E') { const e = easter(y); return Date.UTC(y, e[0] - 1, e[1]) + Number(w.slice(1)) * DAY; }
    return Date.UTC(y, +w.slice(0, 2) - 1, +w.slice(3, 5));
  }
  // where: '*' (every country), countries ('ES MX'), or cities ('valencia alicante'). -> 0 no, 1 all, 2 country, 3 city
  function scope(where, cc, city) {
    if (where === '*') return ALL.split(' ').includes(cc) ? 1 : 0;
    const parts = where.split(' ');
    if (city && parts.includes(city)) return 3;
    return parts.includes(cc) ? 2 : 0;
  }
  const PLACE = ['', 'all', 'country', 'city'];
  function artOf(row, city) {
    if (row[5] === 'g') return 'genes/' + row[4];
    if (row[5] === 'e') return 'emblem/' + city;
    return row[5];
  }
  // Portuguese names (S17: a missing one stays Spanish, as everywhere in the city)
  const PT_NAME = { navidad: 'Natal', anonuevo: 'Ano Novo', setembro7: 'Independência', republicabr: 'Proclamação da República',
    saopaulo: 'Aniversário de São Paulo', dosdejulho: 'Dois de Julho', gaucho: 'Dia do Gaúcho', portugal10: 'Dia de Portugal',
    republicapt: 'Implantação da República' };
  function make(row, y, lvl, city) {
    const s = startOf(row, y);
    return { id: row[0], start: iso(s), end: iso(s + (row[3] - 1) * DAY), days: row[3], gene: row[4], art: 'art/' + artOf(row, city) + '.webp',
      es: row[6], en: row[7], name: T(row[6], row[7], PT_NAME[row[0]] || row[6]), lvl, place: PLACE[lvl] };
  }
  function byStart(p, q) {
    if (p.start !== q.start) return p.start < q.start ? -1 : 1;
    return q.lvl - p.lvl || p.days - q.days;
  }
  // every fiesta of (cc, city) overlapping [from, to] (days 'YYYY-MM-DD'), by first day; a city's own first on equal days
  function list(cc, city, from, to) {
    const a = msOf(from < FROM ? FROM : from), b = msOf(to), out = [];
    if (b < a) return out;
    for (let y = new Date(a).getUTCFullYear() - 1; y <= new Date(b).getUTCFullYear(); y++) {
      for (const row of TABLE) {
        const lvl = scope(row[1], cc, city);
        if (!lvl) continue;
        const s = startOf(row, y), e = s + (row[3] - 1) * DAY;
        if (e >= a && s <= b) out.push(make(row, y, lvl, city));
      }
    }
    return out.sort(byStart);
  }
  // the fiesta of one day: the most local one (city > country > all), then the shortest
  function onDay(cc, city, day) {
    const l = list(cc, city, day, day);
    l.sort((p, q) => q.lvl - p.lvl || p.days - q.days);
    return l[0] || null;
  }

  // ---------------- the city's country and its local day ----------------
  // S6's list (cc(id) or get(id).cc), S9's towns: whichever answers a known country first
  function askCc(c) {
    const Ci = M.cities || {}, Tw = M.towns || {};
    const tries = [() => Ci.cc(c), () => Ci.get(c).cc, () => Tw.cc(c)];
    for (const f of tries) {
      let v = '';
      try { v = f(); } catch (e) { v = ''; }   // that module is not there (or has no such city): the next one
      if (TZ[v]) return v;
    }
    return '';
  }
  function cityCc(id) {
    const c = id || sv.city || '';
    return CITY_CC[c] || askCc(c) || (TZ[M.cc] ? M.cc : 'ES');
  }
  const fmts = {};
  // 'YYYY-MM-DD' in the country's time zone (the server's days are the same)
  function localDay(cc, t) {
    const z = TZ[cc] || TZ.ES;
    try {
      const f = fmts[z[0]] || (fmts[z[0]] = new Intl.DateTimeFormat('en-US', { timeZone: z[0], year: 'numeric', month: '2-digit', day: '2-digit' }));
      const p = {};
      for (const x of f.formatToParts(t)) p[x.type] = x.value;
      if (p.year && p.month && p.day) return p.year + '-' + p.month + '-' + p.day;
    } catch (e) { /* no tz data on this WebView: the fixed offset */ }
    return iso(t + z[1] * 36e5);
  }

  // ---------------- HQ switches ----------------
  function cfg(key, def) {
    try { return M.B && M.B.cfg ? M.B.cfg('city.cal.' + key, def) : def; } catch (e) { return def; }
  }

  // ---------------- now / next (memo: the answer changes at most once a minute) ----------------
  const memo = { at: 0, city: '', ev: null };
  function now(city, t) {
    const c = city || sv.city || '';
    if (!cfg('on', true)) return null;
    const tt = t || Date.now(), mine = !city && !t;
    if (mine && memo.city === c && tt - memo.at < 30000) return memo.ev;
    const cc = cityCc(c), ev = onDay(cc, c, localDay(cc, tt));
    if (mine) { memo.at = tt; memo.city = c; memo.ev = ev; }
    return ev;
  }
  function next(n, city) {
    const c = city || sv.city || '', cc = cityCc(c), d = localDay(cc, Date.now());
    if (!cfg('on', true)) return [];
    return list(cc, c, d, iso(msOf(d) + 400 * DAY)).slice(0, n || 3);
  }
  // the gene of the fiesta (never in the first duel: duel.js gives the FTUE no genes at all)
  function gene(base) {
    const ev = now();
    if (!ev || !cfg('gene', true)) return null;
    const on = (base && base.on) || [];
    return on.includes(ev.gene) ? null : ev.gene;
  }
  const MON = { es: ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'], en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
    pt: ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'] };
  function dayText(s) {
    const m = +s.slice(5, 7) - 1, d = +s.slice(8, 10);
    return M.EN ? MON.en[m] + ' ' + d : d + ' ' + T(MON.es[m], '', MON.pt[m]);
  }
  function geneName(g) { return M.rules && M.rules.name ? M.rules.name(g) : g; }
  // «Fallas · Bombas en cada duelo · hasta el 19 mar» (a one-day fiesta: no «hasta»)
  function line(ev) {
    if (!ev) return '';
    // static pieces only (S17's Portuguese dictionary is keyed by whole Spanish strings)
    let s = ev.name + ' · ' + geneName(ev.gene) + ' ' + T('en cada duelo', 'in every duel', 'em cada duelo');
    if (ev.days > 1) s += ' · ' + T('hasta el', 'until', 'até') + ' ' + dayText(ev.end);
    return s;
  }

  // ---------------- the gene in the day's rule: M.rules.R gets it (a copy, cached), M.rules.has / M.has follow ----------------
  let baseR = () => (M.rules ? M.rules.R : null);   // the day's rule without the fiesta's gene
  function wrapRules() {
    const R = M.rules;
    if (!R || R.calWrapped) return;
    const d = Object.getOwnPropertyDescriptor(R, 'R');
    if (!d || !d.get || !d.configurable) return;
    const base = d.get;
    baseR = () => base.call(R);
    let cb = null, cg = null, cout = null;
    Object.defineProperty(R, 'R', {
      configurable: true, enumerable: true,
      get() {
        const r = base.call(R);
        let g = null;
        try { g = gene(r); } catch (e) { M.report('cal:gene', e); }
        if (!g || !r || !Array.isArray(r.on)) return r;
        if (r !== cb || g !== cg) { cb = r; cg = g; cout = { ...r, on: [...r.on, g], cal: now().id }; }
        return cout;
      },
    });
    R.has = (g) => { const r = R.R; return !!(r && r.on && r.on.includes(g)); };
    M.has = R.has;
    R.calWrapped = true;
  }

  // ---------------- «Novedades»: core's line under the city plate, on the map ----------------
  // no fiesta today: the next one when it is a week away or less («Fallas en 3 días · Bombas en cada duelo»)
  function soon() {
    const nx = next(1)[0];
    if (!nx) return '';
    const cc = cityCc(), n = Math.round((msOf(nx.start) - msOf(localDay(cc, Date.now()))) / DAY);
    if (n < 1 || n > 7) return '';
    const g = geneName(nx.gene);
    const when = n === 1 ? T('mañana', 'tomorrow', 'amanhã') : T('en', 'in', 'em') + ' ' + n + ' ' + T('días', 'days', 'dias');
    return nx.name + ' ' + when + ' · ' + g + ' ' + T('en cada duelo', 'in every duel', 'em cada duelo');
  }
  let shown = '';
  function paint() {
    const el = M.$('msg');
    if (!el) return;
    const ev = now(), txt = ev ? line(ev) : soon();
    const cur = el.textContent || '';
    const theirs = cur !== '' && cur !== shown;   // core's own message (a city that did not open, the grey's night) stays
    if (theirs) {
      if (!txt) shown = '';
      return;
    }
    if (cur !== txt) M.msg(txt);
    shown = txt;
  }
  // once a day per fiesta, after the first duel: one toast on open
  function hello() {
    const ev = now();
    if (!ev || (sv.ftue && sv.ftue.step && sv.ftue.step !== 'done')) return;
    const key = ev.id + '@' + (sv.city || '');
    const day = localDay(cityCc(), Date.now());
    if (S.seen[key] === day) return;
    S.seen[key] = day;
    for (const k of Object.keys(S.seen)) if (S.seen[k] < iso(msOf(day) - 30 * DAY)) delete S.seen[k];
    M.saveSoon();
    const where = M.cities && M.cities.name ? M.cities.name(sv.city) : '';
    M.toast(T('Hoy:', 'Today:', 'Hoje:') + ' ' + ev.name + (where ? ' ' + T('en', 'in', 'em') + ' ' + where : ''), 3200);
    if (M.B && M.B.track) M.B.track('cal', { k: ev.id, city: sv.city || '' });
  }
  function refresh() { memo.at = 0; paint(); }

  // the next fiestas of the open city as a small list for any sheet (S8's Asalto sheet, S4's rules sheet): sticker, name, days
  const range = (e) => dayText(e.start) + (e.days > 1 ? ' – ' + dayText(e.end) : '');
  function upcomingHtml(n) {
    const l = next(n || 3);
    if (!l.length) return '';
    return '<ul class="ca-next">' + l.map((e) => '<li><img src="' + M.esc(e.art) + '" alt=""><b>' + M.esc(e.name) + '</b><span>' + M.esc(range(e)) + '</span></li>').join('') + '</ul>';
  }

  M.cal = { TABLE, FROM, CITY_CC, TZ, easter, list, onDay, now, next, gene: () => gene(baseR()), line, cc: cityCc, localDay, dayText, upcomingHtml };
  M.on('boot', wrapRules);
  M.on('city:loaded', () => { refresh(); setTimeout(hello, 2600); });
  M.on('day', refresh);
  M.on('tick:minute', paint);
  M.on('resume', paint);
  M.on('ftue', (e) => { if (e && e.step === 'done') setTimeout(hello, 4000); });
})();
