// Teselo 1.5.0 «Ciudad» rules of the day (S4): one genome per country, bred every night by the server; offline = the date's own.
// Gene ids and their order match gamekit-api app/city.py GENES. API: coord/v140/API.md (M.rules)
//   M.rules.R            the day's rule {day, slot, on: [ids], min, max, hand, riv}
//   M.rules.has(id)      the gene is on today (M.has too)
//   M.rules.IDS          the 12 ids, server order; GENES[id] = [name, one-line rule] in the player's language
//   M.rules.name(id) / text(id) / icon(g, id, x, y, r)  a small canvas drawing of the gene (no allocation)
//   M.rules.extra(seed, on) -> a gene not in `on` (a landmark block's extra rule)
//   M.rules.top() / cname() / explain()   town totals, country name, the «Today in ...» sheet
//   event 'rules' {rule, top} when the server's rule arrives
(function () {
  'use strict';
  const M = window.M, T = M.T, sv = M.sv;
  if (!sv.rules) sv.rules = {};
  const IDS = ['steal', 'surround', 'gold', 'bomb', 'grow', 'lines', 'ice', 'wind', 'mirror', 'golden', 'fog', 'double'];
  const GENES = {
    steal: [T('Robar', 'Steal'), T('Puedes poner tu pieza encima de una casilla del rival', 'You can put your piece on top of one rival square', 'Você pode colocar sua peça em cima de uma casa do rival')],
    surround: [T('Rodear', 'Surround'), T('Si rodeas una casilla del rival, es tuya', 'Surround a rival square and it is yours', 'Se você cercar uma casa do rival, ela é sua')],
    gold: [T('Oro ×3', 'Gold ×3'), T('Las casillas doradas valen 3 puntos', 'Gold squares are worth 3 points', 'As casas douradas valem 3 pontos')],
    bomb: [T('Bombas', 'Bombs'), T('Cada quinta pieza es una bomba que quita casillas al rival', 'Every fifth piece is a bomb that removes rival squares', 'Cada quinta peça é uma bomba que tira casas do rival')],
    grow: [T('Crece solo', 'It grows'), T('Cada dos turnos tú y el rival ganáis una casilla', 'Every two turns you and the rival gain one square', 'A cada dois turnos você e o rival ganham uma casa')],
    lines: [T('Filas dobles', 'Double rows', 'Filas em dobro'), T('Las casillas de una fila completa valen doble', 'The squares of a completed row count double', 'As casas de uma fila completa valem o dobro')],
    ice: [T('Hielo', 'Ice'), T('Las casillas heladas necesitan dos piezas', 'Frozen squares need two pieces', 'As casas geladas precisam de duas peças')],
    wind: [T('Viento', 'Wind'), T('Cada tres turnos el viento mueve la pieza del rival', 'Every three turns the wind moves the rival\'s piece', 'A cada três turnos o vento move a peça do rival')],
    mirror: [T('Espejo', 'Mirror'), T('Cada dos turnos el rival copia tu pieza al otro lado', 'Every two turns the rival copies your piece on the other side', 'A cada dois turnos o rival copia sua peça do outro lado')],
    golden: [T('Final de oro', 'Golden end'), T('Las 2 últimas piezas valen doble', 'The last 2 pieces count double', 'As 2 últimas peças valem o dobro')],
    fog: [T('Nube', 'Cloud'), T('No se puede poner bajo la nube, que se mueve cada turno', 'No pieces under the cloud, which moves every turn', 'Não dá para colocar sob a nuvem, que se move a cada turno')],
    double: [T('Doble turno', 'Double turn'), T('Con dos líneas seguidas el rival pierde un turno', 'Two lines in a row and the rival misses a turn', 'Com duas linhas seguidas o rival perde um turno')],
  };
  function hash(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) { h ^= s.codePointAt(i); h = Math.imul(h, 16777619); }
    h ^= h >>> 15; h = Math.imul(h, 2246822507);
    return (h ^ (h >>> 13)) >>> 0;
  }
  function localRule() {
    const d = M.today(), h = hash(M.cc + d), on = [IDS[h % IDS.length]], b = IDS[(h >>> 8) % IDS.length];
    if (b !== on[0]) on.push(b);
    return { day: d, slot: -1, on, min: 2 + ((h >>> 16) % 2), max: 4 + ((h >>> 18) % 2), hand: 3, riv: 1 };
  }
  // a rule from the server or the save, made safe: unknown ids out, numbers in range
  function clean(r) {
    const o = { ...localRule(), ...r };
    o.on = Array.isArray(o.on) ? o.on.filter((g, i, a) => GENES[g] && a.indexOf(g) === i).slice(0, 4) : localRule().on;
    o.min = Math.max(1, Math.min(4, Math.trunc(o.min) || 2));
    o.max = Math.max(o.min, Math.min(6, Math.trunc(o.max) || 4));
    o.hand = Math.max(2, Math.min(4, Math.trunc(o.hand) || 3));
    o.riv = Math.max(0.6, Math.min(1.6, Number(o.riv) || 1));
    return o;
  }
  const saved = sv.rules.rule;
  const R = { rule: saved && saved.day === M.today() ? clean(saved) : localRule() };
  let ruleOn = M.today();   // the phone's day the rule was set on: the server's own day may be another (a wrong date, seconds around midnight)
  const THE = new Set(['US', 'GB', 'DO', 'PH', 'NL', 'AE']);   // English: «Today in the United States»
  const cname = () => { try { return new Intl.DisplayNames([M.lang], { type: 'region' }).of(M.cc); } catch (e) { return M.cc; } };   // eslint-disable-line compat/compat -- guarded: old WebViews show the code
  let top = sv.rules.top || {}, asked = 0;
  function fetchRules() {
    const api = M.B && M.B.api;
    if (!api || Date.now() - asked < 60000) return;
    asked = Date.now();
    // &city: the server leans the day's rule to that city's real weather (city_wx: rain -> ice, wind -> wind, heat -> golden)
    const city = sv.city ? '&city=' + encodeURIComponent(sv.city) : '';
    fetch(api + '/v1/city/rules?pid=' + encodeURIComponent(sv.pid) + '&cc=' + M.cc + city).then((r) => r.json()).then((d) => {
      if (!d || !d.rule || !Array.isArray(d.rule.on)) return;
      M.cc = d.cc || M.cc;
      const r = clean(d.rule);
      r.wx = wxOf(d.rule.wx || d.wx);
      leanWx(r);
      ruleOn = M.today();
      R.rule = r; sv.rules.rule = r; top = d.top || {}; sv.rules.top = top;
      M.save(); M.hud();
      M.emit('rules', { rule: r, top });
    }).catch(() => { /* offline-first: the date's own rule stays */ });
  }
  // the real weather the rule leaned to: {kind, gene, temp, wind} or null (S5's met.no data through S2's city_wx)
  function wxOf(w) {
    if (!w || typeof w !== 'object' || typeof w.kind !== 'string') return null;
    return { kind: w.kind, gene: GENES[w.gene] ? w.gene : '', temp: Number(w.temp) || 0, wind: Number(w.wind) || 0, city: String(w.city || '') };
  }
  // the day's rule leans to the weather's gene, as the server's city_wx.lean: it replaces the last gene when the rule has 2+
  // (the server already did it when it knew the city; this keeps an older answer or a saved rule right)
  function leanWx(r) {
    const g = r.wx && r.wx.gene;
    if (!g || r.on.includes(g)) return r;
    if (r.on.length >= 2) r.on[r.on.length - 1] = g;
    else r.on.push(g);
    return r;
  }
  const WXT = {
    rain: ['Llueve en la ciudad', 'It is raining in the city'], storm: ['Tormenta en la ciudad', 'A storm over the city'],
    snow: ['Nieva en la ciudad', 'It is snowing in the city'], fog: ['Niebla en la ciudad', 'Fog over the city'],
    cloud: ['Nublado en la ciudad', 'Clouds over the city'], clear: ['Cielo despejado', 'Clear sky'],
  };
  // the words for the gene the weather brought today ('' for the others): «Llueve en la ciudad», «Viento: 9 m/s», «32 °C»
  function wxWord(g) {
    const w = R.rule && R.rule.wx;
    if (!w || !w.gene || w.gene !== g) return '';
    if (g === 'wind') return T('Hoy hace viento de verdad', 'It is really windy today', 'Hoje está ventando de verdade');
    if (g === 'golden') return T('Hoy hace calor de verdad', 'It is really hot today', 'Hoje está quente de verdade');
    const t = WXT[w.kind];
    return t ? T(t[0], t[1]) : '';
  }
  // a new day while the city is open: the date's own rule until the server answers
  function rule() {
    if (ruleOn !== M.today()) { ruleOn = M.today(); R.rule = localRule(); asked = 0; fetchRules(); }
    return R.rule;
  }
  const name = (g) => (GENES[g] ? GENES[g][0] : g);
  const text = (g) => (GENES[g] ? GENES[g][1] : '');
  // the gene badges (art/genes/<id>.webp, the lead's stickers): <img> in chips and sheets, Image objects for the canvas
  const ART = 'art/genes/', IMG = {};
  const src = (g) => ART + g + '.webp';
  const imgTag = (g, cls) => '<img class="' + cls + '" src="' + src(g) + '" alt="" draggable="false">';
  function badge(g) {
    if (!GENES[g]) { return null; }
    if (!IMG[g]) {
      IMG[g] = new Image();
      IMG[g].decoding = 'async';
      IMG[g].onload = () => { if (M.duel && M.duel.G) { M.kick(); } };   // a duel at rest is drawn once more
      IMG[g].src = src(g);
    }
    const im = IMG[g];
    return im.complete && im.naturalWidth > 0 ? im : null;
  }
  // what the duels play today: the day's rule and the gene of a fiesta (calendar.js adds it to M.rules.R)
  const shown = () => (M.rules ? M.rules.R : rule()).on;
  function chips() {
    const el = M.$('rules');
    if (!el) return;
    // eslint-disable-next-line no-unsanitized/property -- gene names and file names from the table above
    el.innerHTML = '<i>' + T('Hoy en', THE.has(M.cc) ? 'Today in the' : 'Today in') + ' ' + M.esc(cname()) + '</i>' + shown().map((x) => '<i class="du-chip">' + imgTag(x, 'du-gi') + GENES[x][0] + '</i>').join('');
  }
  function explain() {
    const row = (x) => '<li>' + imgTag(x, 'du-gb') + '<p><b>' + GENES[x][0] + '</b>' + GENES[x][1] + (wxWord(x) ? '<small>' + M.esc(wxWord(x)) + '</small>' : '') + '</p></li>';
    M.sheet('<h2 class="du-won"><span>' + T('Hoy en', THE.has(M.cc) ? 'Today in the' : 'Today in') + ' ' + M.esc(cname()) + '</span></h2><ul class="du-rules">' + shown().map(row).join('') + '</ul>' +
      '<p class="du-small">' + T('Mañana habrá otras reglas', 'Tomorrow there are other rules', 'Amanhã haverá outras regras') + '</p>', [[T('Volver al mapa', 'Back to the map', 'Voltar ao mapa'), 'g']], { cls: 'du-end' });
  }
  // a landmark block plays with one rule more: the first of this list (from a seed) that is not on already
  const EXTRA = ['ice', 'fog', 'wind', 'golden', 'gold', 'surround', 'mirror', 'double', 'lines', 'steal'];
  function extra(seed, on) {
    for (let t = 0; t < EXTRA.length; t++) {
      const g = EXTRA[(Math.abs(seed) + t) % EXTRA.length];
      if (!on.includes(g)) { return g; }
    }
    return null;
  }

  // ---------------- icons: one small picture per gene in a dark disc of radius r; fixed paths, nothing allocated ----------------
  const TAU = Math.PI * 2;
  function box(g, x, y, s, col) { g.fillStyle = col; g.fillRect(x - s / 2, y - s / 2, s, s); }
  function line(g, x0, y0, x1, y1) { g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); }
  function dot(g, x, y, r, col) { g.fillStyle = col; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); }
  const DRAW = {
    steal(g, x, y, s) { box(g, x - s * 0.35, y + s * 0.25, s, '#8d887a'); box(g, x + s * 0.3, y - s * 0.25, s, '#3f8fc9'); },
    surround(g, x, y, s) {
      box(g, x, y, s * 0.7, '#8d887a');
      box(g, x + s * 0.8, y, s * 0.5, '#3f8fc9'); box(g, x - s * 0.8, y, s * 0.5, '#3f8fc9'); box(g, x, y + s * 0.8, s * 0.5, '#3f8fc9'); box(g, x, y - s * 0.8, s * 0.5, '#3f8fc9');
    },
    gold(g, x, y, s) { dot(g, x, y, s * 0.9, '#ffd257'); dot(g, x, y, s * 0.4, '#b8862a'); },
    bomb(g, x, y, s) { dot(g, x - s * 0.15, y + s * 0.15, s * 0.75, '#e9e4d4'); g.strokeStyle = '#d9a441'; line(g, x + s * 0.35, y - s * 0.35, x + s * 0.85, y - s * 0.85); },
    grow(g, x, y, s) { box(g, x, y, s * 1.3, '#4c9a83'); g.strokeStyle = '#e9e4d4'; line(g, x - s * 0.4, y, x + s * 0.4, y); line(g, x, y - s * 0.4, x, y + s * 0.4); },
    lines(g, x, y, s) { box(g, x - s * 0.72, y, s * 0.62, '#3f8fc9'); box(g, x, y, s * 0.62, '#3f8fc9'); box(g, x + s * 0.72, y, s * 0.62, '#d9a441'); },
    ice(g, x, y, s) { box(g, x, y, s * 1.4, '#bfe3f2'); g.strokeStyle = '#ffffff'; line(g, x - s * 0.45, y - s * 0.45, x + s * 0.45, y + s * 0.45); line(g, x + s * 0.45, y - s * 0.45, x - s * 0.45, y + s * 0.45); },
    wind(g, x, y, s) {
      g.strokeStyle = '#e9e4d4';
      line(g, x - s, y - s * 0.55, x + s * 0.5, y - s * 0.55); line(g, x - s * 0.7, y, x + s, y); line(g, x - s, y + s * 0.55, x + s * 0.4, y + s * 0.55);
    },
    mirror(g, x, y, s) {
      box(g, x - s * 0.62, y, s * 0.6, '#3f8fc9'); box(g, x + s * 0.62, y, s * 0.6, '#8d887a');
      g.strokeStyle = '#e9e4d4'; line(g, x, y - s, x, y - s * 0.45); line(g, x, y - s * 0.15, x, y + s * 0.15); line(g, x, y + s * 0.45, x, y + s);
    },
    golden(g, x, y, s) { g.strokeStyle = '#ffd257'; g.beginPath(); g.arc(x, y, s * 0.85, 0, TAU); g.stroke(); line(g, x, y, x, y - s * 0.55); line(g, x, y, x + s * 0.42, y); },
    fog(g, x, y, s) { g.fillStyle = '#dfe6e4'; g.beginPath(); g.arc(x - s * 0.45, y + s * 0.18, s * 0.45, 0, TAU); g.arc(x + s * 0.05, y - s * 0.15, s * 0.6, 0, TAU); g.arc(x + s * 0.55, y + s * 0.2, s * 0.42, 0, TAU); g.fill(); },
    double(g, x, y, s) {
      g.fillStyle = '#e9e4d4';
      g.beginPath(); g.moveTo(x - s * 0.85, y - s * 0.6); g.lineTo(x, y); g.lineTo(x - s * 0.85, y + s * 0.6); g.fill();
      g.beginPath(); g.moveTo(x - s * 0.05, y - s * 0.6); g.lineTo(x + s * 0.8, y); g.lineTo(x - s * 0.05, y + s * 0.6); g.fill();
    },
  };
  // the sticker when it has loaded, else the small vector drawing in a dark disc
  function icon(g, id, x, y, r) {
    const im = badge(id);
    if (im) { g.drawImage(im, x - r * 1.25, y - r * 1.25, r * 2.5, r * 2.5); return; }
    const f = DRAW[id];
    if (!f) return;
    g.fillStyle = 'rgba(18,26,27,.78)'; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
    g.lineWidth = Math.max(1.5, r * 0.14); g.lineCap = 'round';
    f(g, x, y, r * 0.42);
  }

  M.rules = {
    IDS, GENES, hash, localRule,
    get R() { return rule(); },
    has: (gene) => rule().on.includes(gene),
    top: () => top,
    cname, explain, name, text, wxWord, icon, extra, badge, imgTag, src,
    wx: () => (rule().wx || null),
  };
  M.has = M.rules.has;
  M.on('hud', chips);
  M.on('resume', () => { if (M.B && M.B.api) { fetchRules(); } });
  M.on('city:loaded', () => { asked = 0; if (M.B && M.B.api) { fetchRules(); } });   // another city: its own weather
  M.on('boot', () => {
    const el = M.$('rules');
    if (el) { el.addEventListener('click', explain); }
    for (const g of IDS) { badge(g); }   // preload the 12 stickers (a few KB each), never waited on
    fetchRules();
  });
})();
