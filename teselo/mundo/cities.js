/* Teselo 1.5.0 «Ciudad» — mundo/cities.js (S6): the list of real city centres, the picker sheet, lazy loading.
   Data: mundo/city/<id>.js sets window.CITY_DATA.<id> (OpenStreetMap contributors, ODbL). Built by
   plusUltra/state/teselo-big-2026-12-21/cities.js; the list below is written by its mklist.js. */
(function () {
  'use strict';
  const M = window.M;
  // id, country, Spanish name, English name, playable blocks, landmark blocks, has a monument sticker (art/emblem/<id>.webp),
  // character from the real map: tint, favourite gene, built share d (0-1), mean height h (m), grid angle, grid regularity (0-1),
  // Portuguese name (when it differs)
  const LIST = [
    ["madrid","ES","Madrid","Madrid",40,15,1,"#b25334","gold",0.66,16.5,3.75,0.62],
    ["barcelona","ES","Barcelona","Barcelona",39,9,1,"#2cc1c3","lines",0.78,19.1,45.25,0.82],
    ["valencia","ES","València","Valencia",40,3,1,"#463cb4","mirror",0.6,18.3,61.25,0.5],
    ["sevilla","ES","Sevilla","Seville",40,11,1,"#964a65","fog",0.53,14.8,84.75,0.09],
    ["zaragoza","ES","Zaragoza","Zaragoza",40,3,1,"#6ea24e","steal",0.55,19.3,24.25,0.13],
    ["malaga","ES","Málaga","Málaga",25,4,1,"#8a4c9e","steal",0.52,18.1,71.25,0.12],
    ["murcia","ES","Murcia","Murcia",40,8,1,"#9a4c5a","fog",0.51,15.9,87.25,0.09],
    ["palma","ES","Palma","Palma",40,3,1,"#4b7f9b","ice",0.54,16,50.25,0.12],
    ["laspalmas","ES","Las Palmas","Las Palmas",40,1,1,"#ae3d55","bomb",0.56,17.1,86.75,0.44],
    ["bilbao","ES","Bilbao","Bilbao",40,14,1,"#9fab3f","gold",0.65,18,16.75,0.39],
    ["alicante","ES","Alicante","Alicante",35,2,1,"#4d4baf","grow",0.68,20.8,60.25,0.25],
    ["cordoba","ES","Córdoba","Córdoba",25,3,1,"#9e644c","golden",0.52,18,4.25,0.12],
    ["valladolid","ES","Valladolid","Valladolid",40,10,1,"#a67654","fog",0.49,21.1,6.25,0.08],
    ["vigo","ES","Vigo","Vigo",34,5,1,"#54a343","ice",0.6,16.8,27.25,0.3],
    ["gijon","ES","Gijón","Gijón",34,5,1,"#8a45a5","steal",0.51,17,70.75,0.27],
    ["acoruna","ES","A Coruña","A Coruña",30,4,1,"#af785a","grow",0.53,25.2,5.25,0.13],
    ["granada","ES","Granada","Granada",30,1,1,"#664ea2","golden",0.54,19.1,64.25,0.13],
    ["sansebastian","ES","Donostia / San Sebastián","San Sebastián",40,7,1,"#4c35b1","surround",0.75,16.2,62.75,0.6],
    ["pamplona","ES","Pamplona","Pamplona",30,7,1,"#497c9c","double",0.57,16.4,50.75,0.14],
    ["santander","ES","Santander","Santander",18,5,1,"#b44b81","grow",0.52,21.9,82.25,0.28],
    ["salamanca","ES","Salamanca","Salamanca",40,11,1,"#4f9348","fog",0.67,14,28.75,0.09],
    ["mexico","MX","Ciudad de México","Mexico City",40,12,1,"#ba7a2c","lines",0.9,16.5,8.25,0.81],
    ["guadalajara","MX","Guadalajara","Guadalajara",33,4,1,"#9b3642","ice",0.65,11.7,88.25,0.44],
    ["monterrey","MX","Monterrey","Monterrey",40,2,1,"#b66f35","surround",0.72,17.1,6.75,0.63],
    ["puebla","MX","Puebla","Puebla",40,8,1,"#34be27","lines",0.72,15.8,28.75,0.89],
    ["merida","MX","Mérida","Mérida",40,6,0,"#ac8635","surround",0.96,14.4,10.25,0.58],
    ["queretaro","MX","Querétaro","Querétaro",40,5,1,"#873da4","surround",0.86,14.8,70.75,0.41],
    ["bogota","CO","Bogotá","Bogotá",40,12,1,"#34b247","gold",0.61,16.5,32.25,0.62],
    ["medellin","CO","Medellín","Medellín",37,1,1,"#9b4b51","bomb",0.52,16,88.75,0.13],
    ["cali","CO","Cali","Cali",40,3,1,"#8f449c","surround",0.83,15.4,72.75,0.23],
    ["barranquilla","CO","Barranquilla","Barranquilla",34,1,1,"#a4ae37","golden",0.58,16,16.25,0.54],
    ["lima","PE","Lima","Lima",34,7,1,"#37a950","steal",0.58,14.8,33.25,0.53],
    ["santiago","CL","Santiago","Santiago",40,15,1,"#bd3271","surround",0.73,18.4,83.25,0.7],
    ["buenosaires","AR","Buenos Aires","Buenos Aires",40,13,1,"#c92c49","lines",0.61,19.8,87.25,0.86],
    ["cordobaar","AR","Córdoba","Córdoba",40,10,1,"#8ab72a","lines",0.93,14.4,19.75,0.83],
    ["rosario","AR","Rosario","Rosario",40,12,1,"#b6992f","gold",0.71,16.1,11.75,0.73],
    ["mendoza","AR","Mendoza","Mendoza",40,2,1,"#b89e28","lines",0.96,15,12.25,0.84],
    ["laplata","AR","La Plata","La Plata",40,2,1,"#27b99e","lines",0.9,14.9,42.25,0.88],
    ["mardelplata","AR","Mar del Plata","Mar del Plata",40,1,1,"#24bc40","lines",0.97,14.8,32.75,0.94],
    ["tucuman","AR","San Miguel de Tucumán","San Miguel de Tucumán",40,3,1,"#b89928","lines",0.97,15,11.75,0.85],
    ["montevideo","UY","Montevideo","Montevideo",20,5,1,"#6343a8","double",0.61,17,64.75,0.33],
    ["quito","EC","Quito","Quito",40,18,1,"#3c9676","gold",0.66,10.9,39.75,0.32],
    ["caracas","VE","Caracas","Caracas",38,16,1,"#cfa730","gold",0.68,22.4,11.25,0.79],
    ["lahabana","CU","La Habana","Havana",40,7,1,"#258ac1","lines",0.56,15.9,50.25,0.95],
    ["asuncion","PY","Asunción","Asunción",40,2,1,"#2da43f","bomb",0.65,10.9,32.25,0.68],
    ["sanjose","CR","San José","San José",40,8,1,"#b15035","surround",0.77,16.7,3.25,0.59],
    ["guatemala","GT","Ciudad de Guatemala","Guatemala City",24,4,1,"#bc7824","lines",0.7,14.7,8.25,0.96],
    ["lapaz","BO","La Paz","La Paz",26,5,1,"#4ca456","wind",0.49,18.2,31.75,0.17],
    ["santodomingo","DO","Santo Domingo","Santo Domingo",32,12,1,"#8241a4","gold",0.56,15.8,69.75,0.32],
    ["saopaulo","BR","São Paulo","São Paulo",38,8,1,"#b25e53","grow",0.53,23.9,1.75,0.2],
    ["riodejaneiro","BR","Río de Janeiro","Rio de Janeiro",32,0,1,"#486fad","steal",0.56,19.7,54.25,0.27,"Rio de Janeiro"],
    ["belohorizonte","BR","Belo Horizonte","Belo Horizonte",26,2,1,"#b8b632","bomb",0.61,17.3,14.75,0.68],
    ["salvador","BR","Salvador","Salvador",24,7,1,"#4ba098","bomb",0.51,16.9,43.75,0.14],
    ["fortaleza","BR","Fortaleza","Fortaleza",37,2,1,"#91a829","golden",0.71,11.3,17.75,0.77],
    ["recife","BR","Recife","Recife",36,6,1,"#40a54f","bomb",0.57,16.2,32.25,0.36],
    ["portoalegre","BR","Porto Alegre","Porto Alegre",37,8,1,"#9d4fab","grow",0.62,20.8,72.75,0.18],
    ["curitiba","BR","Curitiba","Curitiba",40,5,1,"#703dae","ice",0.7,17.8,66.75,0.44],
    ["manaus","BR","Manaos","Manaus",40,1,1,"#ab3c3b","ice",0.56,16.2,0.25,0.47,"Manaus"],
    ["lisboa","PT","Lisboa","Lisbon",19,7,1,"#9444a2","golden",0.53,15.8,72.75,0.27,"Lisboa"],
    ["porto","PT","Oporto","Porto",38,26,1,"#7c964a","fog",0.54,15.5,20.25,0.1,"Porto"],
  ];
  const CITIES = LIST.map((r) => ({
    id: r[0], cc: r[1], es: r[2], en: r[3], n: r[4], lm: r[5], em: !!r[6], tint: r[7] || '', gene: r[8] || '',
    ch: { d: r[9], h: r[10], ang: r[11], reg: r[12] }, pt: r[13] || '',
  }));
  const BY = {};
  CITIES.forEach((c) => { BY[c.id] = c; });
  // country order = list order (Spain first); the player's country goes to the top in the picker
  const CC = [];
  CITIES.forEach((c) => { if (!CC.includes(c.cc)) CC.push(c.cc); });
  const CN = {
    ES: ['España', 'Spain'], MX: ['México', 'Mexico'], CO: ['Colombia', 'Colombia'], PE: ['Perú', 'Peru'], CL: ['Chile', 'Chile'],
    AR: ['Argentina', 'Argentina'], UY: ['Uruguay', 'Uruguay'], EC: ['Ecuador', 'Ecuador'], VE: ['Venezuela', 'Venezuela'],
    CU: ['Cuba', 'Cuba'], PY: ['Paraguay', 'Paraguay'], CR: ['Costa Rica', 'Costa Rica'], GT: ['Guatemala', 'Guatemala'],
    BO: ['Bolivia', 'Bolivia'], DO: ['República Dominicana', 'Dominican Republic'],
    BR: ['Brasil', 'Brazil', 'Brasil'], PT: ['Portugal', 'Portugal', 'Portugal'],
  };
  const TZ = {
    'Europe/Madrid': 'ES', 'Atlantic/Canary': 'ES', 'Africa/Ceuta': 'ES', 'America/Bogota': 'CO', 'America/Lima': 'PE',
    'America/Santiago': 'CL', 'America/Punta_Arenas': 'CL', 'America/Montevideo': 'UY', 'America/Guayaquil': 'EC',
    'America/Caracas': 'VE', 'America/Havana': 'CU', 'America/Asuncion': 'PY', 'America/Costa_Rica': 'CR',
    'America/Guatemala': 'GT', 'America/La_Paz': 'BO', 'America/Santo_Domingo': 'DO',
    'Europe/Lisbon': 'PT', 'Atlantic/Madeira': 'PT', 'Atlantic/Azores': 'PT',
  };
  const TZ_MX = /^America\/(Mexico_City|Monterrey|Merida|Cancun|Chihuahua|Ciudad_Juarez|Tijuana|Hermosillo|Mazatlan|Matamoros|Bahia_Banderas|Ojinaga)$/;
  const TZ_BR = /^America\/(Sao_Paulo|Bahia|Fortaleza|Recife|Belem|Maceio|Araguaina|Santarem|Manaus|Cuiaba|Campo_Grande|Porto_Velho|Boa_Vista|Rio_Branco|Eirunepe|Noronha)$/;
  const EN = () => !!M.EN;
  const PT = () => M.lang === 'pt' || M.PT === true;
  const T = (es, en, pt) => (pt && PT() ? pt : M.T(es, en));
  const esc = (s) => M.esc(s);
  const fold = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  // the flag: a cell of art/flags.webp (16 a row, in this order; flag-icons, MIT), the same on every phone
  const FLAGS = 'adaeafagaialamaoaqarasatauawaxazbabbbdbebfbgbhbibjblbmbnbobqbrbsbtbvbwbybzcacccdcfcgchcickclcmcncocpcrcucvcwcxcyczdedgdjdkdmdodzeceeegeheresetfifjfkfmfofrgagbgdgegfggghgiglgmgngpgqgrgsgtgugwgyhkhmhnhrhthuicidieiliminioiqirisitjejmjojpkekgkhkikmknkpkrkwkykzlalblclilklrlsltlulvlymamcmdmemfmgmhmkmlmmmnmompmqmrmsmtmumvmwmxmymznancnenfngninlnonpnrnunzompapcpepfpgphpkplpmpnprpsptpwpyqarerorsrurwsasbscsdsesgshsisjskslsmsnsosrssstsvsxsysztctdtftgthtjtktltmtntotrtttvtwtzuaugumusuyuzvavcvevgvivnvuwfwsxkyeytzazmzw';
  function flag(cc) {
    const c = String(cc || '').toLowerCase();
    let n = -1;
    for (let i = 0; i < FLAGS.length && n < 0; i += 2) if (FLAGS.slice(i, i + 2) === c) n = i / 2;
    return n < 0 ? '' : '<i class="ci-f" style="background-position:' + (n % 16) * 100 / 15 + '% ' + Math.floor(n / 16) * 100 / 15 + '%"></i>';
  }
  function cname(cc) {
    const n = CN[cc];
    if (!n) return cc;
    if (PT() && n[2]) return n[2];
    return EN() ? n[1] : n[0];
  }
  function cityName(c) {
    if (PT() && c.pt) return c.pt;
    return EN() ? c.en : c.es;
  }
  // the city's monument sticker (192 px webp, relative to mundo/index.html); '' when it has none
  const emblem = (id) => (BY[id] && BY[id].em ? 'art/emblem/' + id + '.webp' : '');
  // towns made on the server (S9, ids g<geonameid>) go through M.towns
  const TOWN = /^g\d+$/;
  const town = (id) => (TOWN.test(id) && M.towns) || null;
  function name(id) {
    const c = BY[id];
    if (c) return cityName(c);
    const t = town(id);
    return (t && t.name && t.name(id)) || (M.B && M.B.townName && M.B.townName(id)) || (TOWN.test(id) ? T('Otro pueblo', 'Another town', 'Outra cidade') : id);
  }
  const has = (id) => !!BY[id] || !!town(id);
  // under the name: how many blocks of it are mine, or how many it has
  function blocksLine(id, n) {
    const own = (M.sv && M.sv.own && M.sv.own[id]) || {}, mine = Object.keys(own).filter((i) => own[i] && own[i].on).length;
    if (!n) return '';
    return mine ? T('Tienes ' + Math.min(mine, n) + ' de ' + n + ' manzanas', 'You have ' + Math.min(mine, n) + ' of ' + n + ' blocks', 'Você tem ' + Math.min(mine, n) + ' de ' + n + ' quarteirões')
      : T(n + ' manzanas', n + ' blocks', n + ' quarteirões');
  }

  // the player's country: their profile, then the phone's time zone, then the language region; '' = unknown
  function profileCountry() {
    try {
      const me = M.B && M.B.me && M.B.me();
      return me && me.country ? String(me.country).toUpperCase() : '';
    } catch (e) {
      if (M.report) M.report('cities:me', e);
      return '';
    }
  }
  function timeZone() {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    } catch (e) {
      return '';   // very old WebView without Intl time zones
    }
  }
  function country() {
    const cc = profileCountry();
    if (CN[cc]) return cc;
    const tz = timeZone();
    if (TZ[tz]) return TZ[tz];
    if (TZ_MX.test(tz)) return 'MX';
    if (TZ_BR.test(tz)) return 'BR';
    if (/^America\/Argentina\//.test(tz) || tz === 'America/Buenos_Aires' || tz === 'America/Cordoba') return 'AR';
    const reg = ((typeof navigator !== 'undefined' && navigator.language) || '').split('-')[1];
    if (reg && CN[reg.toUpperCase()]) return reg.toUpperCase();
    return /^America\//.test(tz) ? 'MX' : '';
  }
  // a player from a country with no city here (the US, France): «which city is yours?» has no answer for them
  function abroad() { const cc = profileCountry(); return !!cc && !CN[cc]; }
  // the player's default city: the first (largest) one of their country
  function def(cc) {
    const want = country() || (CN[cc] ? cc : 'ES');
    const c = CITIES.find((x) => x.cc === want);
    return (c || CITIES[0]).id;
  }

  // ---------------- names of businesses never title a block ----------------
  // a hotel, a bank or a shop on the open map would fly over the city, name a district or a guardian and stand in the store
  // pictures for free; those places are what the game sells as «Patrocinado». Museums and theatres keep their name
  const SHOP = new RegExp('(^|[\\s(\\-])(' + ['gran hotel', 'hotel', 'hotels', 'h[oô]tel', 'hostal', 'hostel\\S*', 'hospedaria', 'boutique house', 'aparta?mentos?', 'apartments?', 'aparthotel', 'apart',
    'suites?', 'inn', 'residences?', 'residentas', 'luxury', 'resort', 'spa', 'parking', 'safepark', 'aparcamientos?', 'garagem', 'garaje', 'farmacias?', 'farmácia', 'farmacity', 'drogaria',
    'supermercado', 'hipermercado', 'hipercentro', 'shopping', 'mall', 'centro comercial', 'banco', 'banc', '\\S*bank', '\\S*bancomer', 'bancoval', 'produbanco', 'banregio', 'banorte', 'banreservas',
    'bankunión', 'caixa', 'bbva', 'bcp', 'hsbc', 'icbc', 'citi', 'macro', 'credicoop', 'bradesco', 'itaú', 'davivienda', 'credomatic', 'hipotecario', 'unicaja', 'ibercaja', 'abanca', 'sabadell', 'provencred', 'efectivo sí',
    'corte inglés', 'mercadona', 'carrefour', 'zara', 'ripley', 'modatelas', 'milano', 'pague menos', 'mcdonald\\S*', 'starbucks', 'burger king', 'accenture', 'iberdrola', 'telefónica', 'claro', 'svenson', 'work café',
    'nh', 'ibis', 'h10', 'eurostars', 'vincci', 'petit palace', 'rosewood', 'mandarin oriental', 'toc', 'zenit', 'vp', 'h&m',
    // nor is a party, a union, a clinic or the memory of victims something to win
    'partido', 'partit', 'sindicato', 'sindicat', 'psol', 'psoe', 'pnv', 'eaj-pnv', 'ugt', 'ccoo', 'diretório municipal', 'tortura', 'igreja universal', 'clínica', 'clinica', 'funeraria', 'funerária', 'tanatorio'].join('|') + ')(?=$|[\\s,.)\\-])|^(santander|galicia( más)?)$', 'i');
  const PUBLIC = /museo|museu|biblioteca|cultural|teatro|teatre|^banco (de españa|central)|edificio del banco de españa/i;
  const brand = (n) => SHOP.test(String(n || '')) && !PUBLIC.test(String(n));
  // a city's data with those names taken out (its blocks then use the next name, or «Manzana N»)
  function clean(d) {
    for (const k of (d && d.K) || []) {
      if (!k || !k.names || !k.names.some(brand)) continue;
      const l = k.names.filter((n) => !brand(n));
      if (l.length) k.names = l;
      else delete k.names;
    }
    return d;
  }

  // lazy loading: one <script> per city, cached in window.CITY_DATA; concurrent asks share one request
  const wait = {};
  function data(id, done, fail) {
    const D = window.CITY_DATA || (window.CITY_DATA = {});
    if (D[id]) {
      if (done) done(D[id]);
      return;
    }
    if (wait[id]) {
      wait[id].push([done, fail]);
      return;
    }
    wait[id] = [[done, fail]];
    const s = document.createElement('script');
    let left = 1;
    s.src = 'city/' + id + '.js';
    const end = () => {
      if (--left > 0) return;
      late();
      const q = wait[id] || [];
      delete wait[id];
      if (D[id]) clean(D[id]);
      else s.remove();
      for (const [d, f] of q) {
        if (D[id] && d) d(D[id]);
        else if (!D[id] && f) f(id);
      }
    };
    // 1.9.0 L6: a file that neither comes nor fails: 12 s, then as one that failed (without its second file the city opens as it is)
    const late = window.TzEnds.clock(12000, () => { left = 1; end(); }, 'city_file');
    s.onload = end;
    s.onerror = end;
    // 1.9.0: its real ground (streets, parks, water) beside it, in its own file; without that file the city is whole too
    if (M.ground && !(window.CITY_GROUND && window.CITY_GROUND[id])) {
      const e = document.createElement('script');
      left = 2;
      e.src = 'city/' + id + '.g.js';
      e.onload = end;
      e.onerror = end;
      document.head.appendChild(e);
    }
    document.head.appendChild(s);
  }
  // core's failure path (says so, emits 'city:fail', opens the picker): M.cityFail when core exports it, else setCity
  // with no data, which core treats as a broken city (report + cityFail)
  function failed(id) {
    if (M.cityFail) M.cityFail(id);
    else if (M.setCity) M.setCity(id, null);
  }
  // open a city: the core's setCity preps it and emits 'city:loaded' {id}. A file that does not load falls back to the
  // player's country default, then Madrid; when all fail, core's failure path runs (never a silent black screen)
  let asked = 0;   // the latest city asked for: an older file that arrives late never moves the player
  function load(id, then, hint) {
    const t = town(id), my = ++asked;
    if (t && t.load) {
      t.load(id, then, hint);
      return;
    }
    if (M.towns && M.towns.stop) M.towns.stop();
    const first = BY[id] ? id : def();
    const tries = [first, def(), 'madrid'].filter((x, i, a) => BY[x] && a.indexOf(x) === i);
    const next = (n) => {
      if (n >= tries.length) {
        failed(first);
        return;
      }
      const cid = tries[n];
      data(cid, (d) => {
        if (my !== asked) return;
        const on = (ok) => {
          if (ok === false) return;   // broken data: core already ran its failure path
          if (n > 0 && M.toast) M.toast(T('No se pudo abrir la ciudad', 'Could not open the city', 'Não foi possível abrir a cidade'), 2500);
          if (then) then(cid);
        };
        if (!(M.firstCity && M.firstCity(cid, d, on))) on(M.setCity ? M.setCity(cid, d) : true);
      }, () => { if (my === asked) next(n + 1); });
    };
    next(0);
  }
  const cur = () => (M.sv && has(M.sv.city) ? M.sv.city : def());

  // picker sheet: search box on top, cities grouped by country (player's country first); other modules may add a
  // short badge per city (album %, crown...) with M.cities.badges.push(id => 'text')
  const badges = [];
  const img = (cls, src, px) => '<img class="' + cls + '" src="' + src + '" alt="" width="' + px + '" height="' + px + '" loading="lazy" decoding="async">';
  // (a count of cards beside a count of blocks read as two totals of one thing: only words show here)
  function badgeHtml(id) {
    let b = '';
    for (const fn of badges) {
      try {
        const v = fn(id);
        if (v && !/^\d+\/\d+$/.test(v)) b += '<span class="ci-bd">' + esc(v) + '</span>';
      } catch (e) {
        if (M.report) M.report('cities:badge', e);
      }
    }
    return b;
  }
  function rowHtml(c, cid) {
    const tint = /^#[0-9a-f]{6}$/.test(c.tint) ? ' style="--ci-t: ' + c.tint + '"' : '';
    const tr = blocksLine(c.id, c.n);
    const cls = c.id === cid ? 'ci-row ci-on' : 'mu-w ci-row';
    return '<button class="' + cls + '" type="button" data-city="' + c.id + '"' + tint + '>' +
      (c.em ? img('ci-em', emblem(c.id), 40) : '<i class="ci-em"></i>') +
      '<span class="ci-nm">' + esc(cityName(c)) + (tr ? '<small>' + esc(tr) + '</small>' : '') + '</span>' +
      badgeHtml(c.id) + '</button>';
  }
  const hay = (c) => fold([c.es, c.en, c.pt, cname(c.cc), (CN[c.cc] || []).join(' '), c.cc].join(' '));
  const PIN = '<svg viewBox="0 0 24 24"><path d="M12 1.8c-4.2 0-7.4 3.2-7.4 7.3 0 5.3 6.2 11.6 6.5 11.9.5.5 1.3.5 1.8 0 .3-.3 6.5-6.6 6.5-11.9 0-4.1-3.2-7.3-7.4-7.3zm0 4.6a2.8 2.8 0 1 1 0 5.6 2.8 2.8 0 0 1 0-5.6z"/></svg>';
  const canFind = () => !!(M.towns && M.towns.search);
  const head = (fl, text) => '<div class="ci-cc">' + fl + '<span>' + esc(text) + '</span></div>';
  // the way in to any other town, first in the list: a tap puts the cursor in the search box
  function townRow() {
    return '<button class="ci-row ci-town" type="button" data-town="1"><i class="ci-em ci-pin">' + PIN + '</i><span class="ci-nm">' +
      esc(T('Tu pueblo', 'Your town', 'Sua cidade')) + '<small>' + esc(T('Escribe su nombre y juega en sus calles', 'Type its name and play on its streets', 'Digite o nome e jogue nas suas ruas')) + '</small></span></button>';
  }
  // the town's own sticker once it was opened (look.js draws it from its map), else its country's flag
  function townPic(t) {
    const u = M.look && M.look.townPic ? M.look.townPic(t.id) : '';
    return u ? img('ci-em', esc(u), 44) : '<i class="ci-em ci-pf">' + flag(t.cc) + '</i>';
  }
  function townHtml(t, cid) {
    return '<button class="' + (t.id === cid ? 'ci-row ci-on' : 'mu-w ci-row') + '" type="button" data-gid="' + esc(t.id) + '">' + townPic(t) +
      '<span class="ci-nm">' + esc(t.name || name(t.id)) + '<small>' + esc([t.admin, blocksLine(t.id, t.n)].filter(Boolean).join(', ')) + '</small></span></button>';
  }
  // towns opened before (kept on the phone: they open without the network)
  function myTowns(f, cid) {
    const l = M.towns && M.towns.list ? M.towns.list().filter((t) => !f || fold(t.name).includes(f)) : [];
    return l.length ? head('', T('Tus pueblos', 'Your towns', 'Suas cidades')) + l.map((t) => townHtml(t, cid)).join('') : '';
  }
  // rows() = {html, n}: n = how many of the game's own cities match
  function rows(q) {
    const f = fold(q.trim()), me = country() || M.cc, cid = cur();
    const order = [...CC].sort((a, b) => (b === me) - (a === me));
    let h = (!f && canFind() ? townRow() : '') + myTowns(f, cid), n = 0;
    for (const cc of order) {
      const hit = CITIES.filter((c) => c.cc === cc && (!f || hay(c).includes(f)));
      n += hit.length;
      if (hit.length) h += head(flag(cc), cname(cc)) + hit.map((c) => rowHtml(c, cid)).join('');
    }
    return { html: h, n };
  }
  // one of the game's own cities under its GeoNames name
  const ours = (t) => t.pop > 50000 && CITIES.some((c) => c.cc === t.cc && [c.es, c.en, c.pt].some((x) => x && fold(x) === fold(t.name)));
  // the server's towns for a query (data-gid = the id S9 gives, e.g. g2509954), without the ones already on the list
  function townRows(list) {
    const cid = cur(), mine = new Set(M.towns.list ? M.towns.list().map((t) => t.id) : []);
    const l = (list || []).filter((t) => !mine.has(t.id) && !ours(t)).slice(0, 20);
    if (!l.length) return '';
    return head('', T('Pueblos y ciudades', 'Towns and cities', 'Cidades')) + l.map((t) => townHtml(t, cid)).join('') + '<div class="ci-cr">' + esc(M.towns.credit || '') + '</div>';
  }
  function sponsorButton() {
    try {
      const sp = M.world && M.world.sponsorLink ? M.world.sponsorLink() : null;
      return sp ? [esc(sp[0]), 'ci-sp', sp[2]] : null;
    } catch (e) {
      if (M.report) M.report('cities:sponsor', e);
      return null;
    }
  }
  const FIND_MS = 450, MIN_Q = 3;
  function pick(id, nm) {
    if (M.closeSheet) M.closeSheet();
    if (id !== (M.sv && M.sv.city) || !M.C) load(id, (cid) => { if (cid === id) bring(id); }, nm ? { name: nm } : undefined);
  }
  // 1.9.0 L10 «Change city»: a city chosen in this list where they have no block: may their building come here? (game/move.js answers and does it)
  function bring(id) {
    const own = (M.sv && M.sv.own && M.sv.own[id]) || {}, q = M.B && M.B.moveAsk && !Object.values(own).some((o) => o && o.on) ? M.B.moveAsk(id, name(id)) : null;
    if (!q || (M.scene !== 'map' && M.scene !== undefined)) return;
    M.sheet('<h2>' + esc(q.title) + '</h2><p>' + esc(q.text) + '</p>', [q.yes && [esc(q.yes), 'g', () => { M.closeSheet(); M.B.moveOpen(id, name(id), () => load(id)); }], [esc(q.no), 'w']], { cls: 'ci-bring' });
  }
  function picker() {
    const html = '<h2>' + esc(T('Ciudades', 'Cities', 'Cidades')) + '</h2><div class="ci-pk">' +
      '<input class="ci-q" type="search" enterkeyhint="search" autocomplete="off" spellcheck="false" aria-label="' + esc(T('Tu ciudad o tu pueblo', 'Your city or town', 'Sua cidade')) + '" placeholder="' + esc(T('Tu ciudad o tu pueblo', 'Your city or town', 'Sua cidade')) + '">' +
      '<div class="ci-ls"></div><div class="ci-tw"></div></div>';
    // the last button: S2's «¿Tienes un negocio aquí?» link to the sponsor page
    const el = M.sheet(html, [[esc(T('Cerrar', 'Close', 'Fechar')), 'w'], sponsorButton()].filter(Boolean), { cls: 'ci-sheet' });
    const q = el && el.querySelector('.ci-q'), l = el && el.querySelector('.ci-ls'), tw = el && el.querySelector('.ci-tw');
    if (!q || !l || !tw) return;
    let seq = 0, timer = 0, hits = 0, done = '';
    const say = (es, en, pt) => '<div class="ci-none">' + esc(T(es, en, pt)) + '</div>';
    const put = (h) => {
      // eslint-disable-next-line no-unsanitized/property -- fixed markup, or townRows(), which escapes every field
      tw.innerHTML = h;
    };
    const none = () => (hits ? '' : say('Nada con ese nombre', 'Nothing by that name', 'Nada com esse nome'));
    // the server's search: 450 ms after the last letter, or at once with the keyboard's search key
    const find = () => {
      const t = q.value.trim();
      clearTimeout(timer);
      if (!canFind() || t.length < MIN_Q || t === done) return;
      const my = ++seq;
      done = t;
      put(say('Buscando…', 'Searching…', 'Buscando…'));
      Promise.resolve(M.towns.search(t)).then((list) => { if (my === seq) put(townRows(list) || none()); }, () => {
        if (my !== seq) return;
        done = '';
        put(hits ? '' : say('Sin conexión', 'No connection', 'Sem conexão'));
      });
    };
    const draw = () => {
      const r = rows(q.value), t = q.value.trim();
      seq++;
      done = '';
      hits = r.n + (r.html ? 1 : 0);
      clearTimeout(timer);
      // eslint-disable-next-line no-unsanitized/property -- rows() escapes every name
      l.innerHTML = r.html;
      const will = canFind() && t.length >= MIN_Q;
      if (!t || (will && hits)) put('');
      else put(will ? say('Buscando…', 'Searching…', 'Buscando…') : none());
      if (will) timer = setTimeout(find, FIND_MS);
    };
    draw();
    q.addEventListener('input', draw);
    q.addEventListener('search', find);
    q.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); find(); q.blur(); } });
    el.querySelector('.ci-pk').addEventListener('click', (e) => {   // the picker's own element: the sheet stays, a listener on it would pile up
      const at = (sel) => (e.target.closest ? e.target.closest(sel) : null);
      const g = at('[data-gid]'), b = at('[data-city]');
      if (at('[data-town]')) q.focus();
      else if (g) pick(g.dataset.gid, g.querySelector('.ci-nm').firstChild.textContent);
      else if (b) pick(b.dataset.city);
    });
  }

  M.cities = { list: CITIES, has, get: (id) => BY[id] || null, name, emblem, flag, country, cname, def, abroad, cur, data, load, picker, badges, brand, clean };
})();
