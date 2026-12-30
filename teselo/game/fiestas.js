// Teselo 1.9.0: the real fiestas of Spain and Latin America, for the city (mundo/calendar.js) and for the player's street
// (game/street-fiesta.js). No page in here: the table, the dates, and what a street does on each fiesta.
//   window.TzFiestas = { TABLE, STREET, FROM, CITY_CC, TZ, DAY, easter, startOf, scope, iso, msOf, localDay, came, list, onDay, street, look, add, open }
//     list(cc, city, from, to) / onDay(cc, city, day)   the city's (the server has the same rows: gamekit-api app/city_cal.py)
//     street(cc, city, day)    the fiesta of a street that day, or null: TABLE and STREET. Everything here works on days 'YYYY-MM-DD'
//     season(day, cc)          C23, the season of lights: 'xmas' from 1 December to 6 January, else ''. Not a fiesta: only how a street looks
//     seasonEnd(day)           the last day of the season `day` is in, or ''
//     look(ev, cc)             how the street wears it: { kind, colours, strings: 'flags' | 'bulbs', lines, coins, icon, fire, grapes }
//     add(fi, ev, lines) / open(fi, ev)   what a level gives: lines counted, a parcel of the Kings opened
// Dates: fixed days, or days from Easter Sunday (computed, Gregorian). Nothing guessed: a fiesta whose dates move by local
// decree (Feria de Abril, Semana Grande, Vendimia ...) is not in the table.
(function (root) {
  'use strict';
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

  // only the player's street has these (the server's copy of TABLE does not know them): same columns.
  // Reyes outside Spain: the countries where the Kings leave presents on the night of 5 January (press, checked 23 Dec 2026)
  const STREET = [
    ['reyes', 'MX AR UY PY DO PR VE', '01-05', 2, 'double', 'city/chest', 'Reyes', 'Three Kings'],
  ];
  const GRAPES = ['ES', 'MX', 'CL', 'CR'];   // twelve grapes at midnight (same check); elsewhere New Year has its lights, its clock and 12 lines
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


  // 1.11.0: a neighbourhood of a city («Madrid · Chamberí», g1900001004: the 1st of these, its 4th) keeps the city's fiestas. The order is the
  // server's (gamekit-api app/data/neighbours.json, `no`) and never changes
  const WHOLE = 'madrid barcelona valencia sevilla mexico bogota lima buenosaires cordobaar rosario quito montevideo zaragoza guadalajara guatemala medellin acoruna alicante asuncion barranquilla belohorizonte bilbao cali caracas cordoba curitiba fortaleza gijon granada lahabana lapaz laplata laspalmas lisboa malaga manaus mardelplata mendoza merida monterrey murcia palma pamplona porto portoalegre puebla queretaro recife riodejaneiro salamanca salvador sanjose sansebastian santander santiago santodomingo saopaulo tucuman valladolid vigo'.split(' ');
  function whole(city) {
    const m = /^g19(\d{5})\d{3}$/.exec(city || '');
    return (m && WHOLE[+m[1] - 1]) || city;
  }

  const PLACE = ['', 'all', 'country', 'city'];
  function artOf(row, city) {
    if (row[5] === 'g') return 'genes/' + row[4];
    if (row[5] === 'e') return 'emblem/' + city;
    return row[5];
  }
  // Portuguese names (S17: a missing one stays Spanish here, and the dictionary of the page translates it)
  const PT_NAME = { navidad: 'Natal', anonuevo: 'Ano Novo', setembro7: 'Independência', republicabr: 'Proclamação da República',
    saopaulo: 'Aniversário de São Paulo', dosdejulho: 'Dois de Julho', gaucho: 'Dia do Gaúcho', portugal10: 'Dia de Portugal',
    republicapt: 'Implantação da República' };
  function make(row, y, lvl, city) {
    const s = startOf(row, y);
    return { id: row[0], start: iso(s), end: iso(s + (row[3] - 1) * DAY), days: row[3], gene: row[4], art: 'art/' + artOf(row, city) + '.webp',
      es: row[6], en: row[7], pt: PT_NAME[row[0]] || '', lvl, place: PLACE[lvl] };
  }
  function byStart(p, q) {
    if (p.start !== q.start) return p.start < q.start ? -1 : 1;
    return q.lvl - p.lvl || p.days - q.days;
  }
  // every fiesta of (cc, city) overlapping [from, to] (days 'YYYY-MM-DD'), by first day; a city's own first on equal days
  function list(cc, part, from, to, rows) {
    const city = whole(part), a = msOf(from < FROM ? FROM : from), b = msOf(to), out = [];
    if (b < a) return out;
    for (let y = new Date(a).getUTCFullYear() - 1; y <= new Date(b).getUTCFullYear(); y++) {
      for (const row of rows || TABLE) {
        const lvl = scope(row[1], cc, city);
        if (!lvl) continue;
        const s = startOf(row, y), e = s + (row[3] - 1) * DAY;
        if (e >= a && s <= b) out.push(make(row, y, lvl, city));
      }
    }
    return out.sort(byStart);
  }
  // the fiesta of one day: the most local one (city > country > all), then the shortest
  function onDay(cc, city, day, rows) {
    const l = list(cc, city, day, day, rows);
    l.sort((p, q) => q.lvl - p.lvl || p.days - q.days);
    return l[0] || null;
  }

  // ---------------- the player's street ----------------
  const street = (cc, city, day) => onDay(cc, city, day, [...TABLE, ...STREET]);
  // the season of lights, in every country of the table; the street and the city (mundo/look.js) ask here
  const BULBS = ['#ff5a4e', '#ffd257', '#6fdc7e', '#7fc8ff', '#fff4d6'];
  const inSeason = (day) => { const d = String(day || '').slice(5); return d >= '12-01' || (d !== '' && d <= '01-06'); };
  const season = (day, cc) => (inSeason(day) && ALL.split(' ').includes(cc) ? 'xmas' : '');
  const seasonEnd = (day) => (inSeason(day) ? Number(day.slice(0, 4)) + (day.slice(5) >= '12-01' ? 1 : 0) + '-01-06' : '');
  const LINES = 12, COINS = 120;   // clear this many lines while it lasts; what New Year's twelve pay, and the three parcels together
  // what is inside the three parcels, in the order they are opened: the same for everybody, never drawn by chance
  const PARCELS = [{ coins: 40 }, { boosters: { undo: 1 } }, { coins: 80 }];
  // the colours of each country's flag (read from mundo/art/flags.webp)
  const FLAG = {
    ES: ['#c8202b', '#f6c21a'], MX: ['#1f7a5a', '#fffdf5', '#cd1f2f'], AR: ['#74abdf', '#fffdf5'], CO: ['#ffcd00', '#1c439c', '#c8202b'],
    CL: ['#fffdf5', '#1f4fa3', '#d52a1e'], PE: ['#d91022', '#fffdf5'], VE: ['#fcce0d', '#26408f', '#ce142b'], EC: ['#ffe11a', '#26408f', '#d90f1c'],
    UY: ['#fffdf5', '#1d4bab'], PY: ['#d52b1d', '#fffdf5', '#1d4bab'], BO: ['#d62a1d', '#fbe307', '#0c7f42'], CR: ['#1d3a94', '#fffdf5', '#da291c'],
    CU: ['#1d4096', '#fffdf5', '#c91a1f'], GT: ['#4997cf', '#fffdf5'], DO: ['#1d4a8a', '#fffdf5', '#cd1226'], HN: ['#1d4bab', '#fffdf5'],
    SV: ['#1f56b8', '#fffdf5'], NI: ['#0f6cc4', '#fffdf5'], PA: ['#fffdf5', '#1f4488', '#da131b'], PR: ['#e02020', '#fffdf5', '#2160d8'],
    BR: ['#1f9f44', '#f2d922', '#2f5aa0'], PT: ['#1a7a2c', '#e02020']
  };
  // the fiestas with a dress of their own; every other one: bunting in the flag's colours and its own picture
  // icon: 'group:key' of the game's pictures (GamekitArt.pic), 'grapes' = the bunch (street-fiesta.js), else a file under mundo/. The final ones: L1-art.md
  const DRESS = {
    anonuevo: { kind: 'newyear', strings: 'bulbs', colours: ['#ffe08a', '#fff6d8', '#ff9d5c', '#8fd3ff'], coins: COINS, icon: 'grapes' },
    reyes: { kind: 'kings', strings: 'bulbs', colours: ['#ffd24a', '#7fc4ff', '#ff8f8f'], lines: 0, icon: 'icon:crown' },
    carnaval: { kind: 'carnival', strings: 'flags', colours: ['#e8487f', '#ffc928', '#27a7a0', '#7b4fc4', '#ff8a2b'], icon: 'art/street/mask.webp' },
    navidad: { strings: 'bulbs', colours: ['#ff6b5e', '#ffe08a', '#6fd08a'], icon: 'map:xmas' },
    semanasanta: { fire: false, colours: ['#6b4a9c', '#f3ead3'], icon: 'map:church' },
    muertos: { colours: ['#ff8a2b', '#e8487f', '#7b4fc4', '#ffc928'], icon: 'map:flowers' },
    guadalupe: { icon: 'map:church' }
  };
  function look(ev, cc) {
    const d = DRESS[ev.id] || {};
    return { kind: d.kind || 'bunting', strings: d.strings || 'flags', colours: d.colours || FLAG[cc] || FLAG.ES, coins: d.coins || 0,
      lines: d.lines === undefined ? LINES : d.lines, icon: (ev.id === 'anonuevo' && !GRAPES.includes(cc) ? '' : d.icon) || ev.art,
      fire: d.fire !== false, grapes: ev.id === 'anonuevo' && GRAPES.includes(cc) };
  }
  // the year a memory wears: the one the fiesta ends in (New Year's Eve of 2026 = 2027)
  const yearOf = (ev) => Number(ev.end.slice(0, 4));
  // fi = the save's s.fi: { id, y: the fiesta being counted, have: lines so far, got: those of the last level, op: parcels
  // opened, ok: 1 finished, show: 'lines' | 'done' | 'parcel' still to be shown on a result, m: [[id, year, art]] memories }
  const fresh = () => ({ id: '', y: 0, have: 0, got: 0, op: 0, ok: 0, show: '', m: [] });
  // the fiesta of today is the one counted: another one starts at zero; the memories stay for ever. No fiesta: nothing waits
  function follow(fi, ev) {
    if (!ev) { fi.show = ''; return fi; }
    const y = yearOf(ev);
    if (fi.id === ev.id && fi.y === y) return fi;
    return Object.assign(fi, fresh(), { id: ev.id, y, m: fi.m || [], say: '', par: 0, un: 0 });
  }
  function keep(fi, icon) { fi.ok = 1; fi.show = 'done'; fi.m.push([fi.id, fi.y, icon]); }
  // the lines of one level -> what it pays ({ coins } or null)
  function add(fi, ev, lines, cc) {
    const L = look(ev, cc), n = Math.max(0, Math.trunc(Number(lines) || 0));
    follow(fi, ev);
    if (!L.lines || fi.ok || !n) return null;
    fi.got = Math.min(n, L.lines - fi.have);
    fi.have += fi.got;
    fi.show = 'lines';
    if (fi.have < L.lines) return null;
    keep(fi, L.icon);
    return L.coins ? { coins: L.coins } : null;
  }
  // the parcels opened and not told yet, together: { from, to, coins, boosters }
  function unseen(fi) {
    const from = Math.max(1, fi.op - Math.max(1, fi.un || 1) + 1), out = { from, to: fi.op, coins: 0, boosters: {} };
    for (const p of PARCELS.slice(from - 1, fi.op)) { out.coins += p.coins || 0; Object.assign(out.boosters, p.boosters); }
    return out;
  }
  // a level won on the Kings' day opens the next parcel -> what is in it, or null (none left, or it is still the eve)
  // the three Kings have been: from six in the morning of the 6th, on the street and on this phone. Before that a child has no present yet
  const DAWN = 6 * 36e5;
  function came(ev, cc, t) {
    const d = new Date(t - DAWN);
    return localDay(cc, t - DAWN) >= ev.end && d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) >= ev.end;
  }
  function open(fi, ev, day, cc) {
    follow(fi, ev);
    if (ev.id !== 'reyes' || day !== ev.end || fi.op >= PARCELS.length) return null;
    const got = PARCELS[fi.op++];
    fi.un = (fi.un || 0) + 1;   // opened, still to be told on a result (another piece of news may go first)
    fi.show = 'parcel';
    if (fi.op >= PARCELS.length) { keep(fi, look(ev, cc).icon); fi.show = 'parcel'; }
    return got;
  }

  const F = { whole, ALL: ALL.split(' '), TABLE, STREET, FROM, CITY_CC, TZ, DAY, FLAG, PARCELS, LINES, pad, easter, startOf, scope, iso, msOf, localDay, came, list, onDay, street, season, seasonEnd, BULBS, look, yearOf, fresh, follow, add, open, unseen };
  if (typeof module !== 'undefined' && module.exports) module.exports = F;
  else root.TzFiestas = F;
})(typeof window !== 'undefined' ? window : globalThis);
