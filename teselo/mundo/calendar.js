// Teselo 1.5.0 «Ciudad» real calendar (S10): the fiestas of Spain and Latin America on their real dates, per country or
// per city. Each one is a themed day or span: one of the 12 genes is on in every duel of that city, a sticker, and a line
// on the map («Novedades», core's #msg line under the city plate). The server (gamekit-api app/city_cal.py, the SAME
// table) names S8's weekend «Asalto» after it and stretches its window over the fiesta (event.theme, money.js shows it).
// 1.9.0: the table and its dates are in ../game/fiestas.js (loaded before this file; build.py puts it in the builds).
//   M.cal.now(city?, t?)        -> the fiesta of that city (default: the open one) at t, or null:
//                                  {id, start, end ('YYYY-MM-DD', end included), days, gene, art, es, en, name, place}
//   M.cal.next(n?, city?)       -> the next n fiestas of that city (today's first)
//   M.cal.list(cc, city, from, to) -> every fiesta of a country / city between two days ('YYYY-MM-DD')
//   M.cal.gene()                -> the gene the fiesta adds to the open city's duels today, or null (already on / none)
//   M.cal.line(ev)              -> «Fallas hasta el 19 mar»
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

  // ---------------- the table and the dates: game/fiestas.js (the player's street reads the same ones) ----------------
  const F = window.TzFiestas;
  if (!F) { M.report('cal:load', new Error('no game/fiestas.js')); return; }
  const { TABLE, FROM, CITY_CC, TZ, DAY, easter, iso, msOf, localDay } = F;
  const named = (ev) => (ev ? { ...ev, name: T(ev.es, ev.en, ev.pt || ev.es) } : null);
  const list = (cc, city, from, to) => F.list(cc, city, from, to).map(named);
  const onDay = (cc, city, day) => named(F.onDay(cc, city, day));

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
    return M.EN ? T('', MON.en[m] + ' ' + d) : d + ' ' + T(MON.es[m], '', MON.pt[m]);
  }
  // «Fallas hasta el 19 mar» (a one-day fiesta: «Hoy: San Juan»). Its rule is already among the rules at the foot of the map
  function line(ev) {
    if (!ev) return '';
    // static pieces only (S17's Portuguese dictionary is keyed by whole Spanish strings)
    return ev.days > 1 ? ev.name + ' ' + T('hasta el', 'until', 'até') + ' ' + dayText(ev.end) : T('Hoy:', 'Today:', 'Hoje:') + ' ' + ev.name;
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
  // no fiesta today: the next one when it is a week away or less («Fallas en 3 días»)
  function soon() {
    const nx = next(1)[0];
    if (!nx) return '';
    const cc = cityCc(), n = Math.round((msOf(nx.start) - msOf(localDay(cc, Date.now()))) / DAY);
    if (n < 1 || n > 7) return '';
    const when = n === 1 ? T('mañana', 'tomorrow', 'amanhã') : T('en ' + n + ' días', 'in ' + n + ' days', 'em ' + n + ' dias');
    return nx.name + ' ' + when;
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
    const words = where ? T('Hoy: ' + ev.name + ' en ' + where, 'Today: ' + ev.name + ' in ' + where, 'Hoje: ' + ev.name + ' em ' + where) : T('Hoy:', 'Today:', 'Hoje:') + ' ' + ev.name;
    if (M.panel) M.panel.say(words, 'city/calendar', 3200); else M.toast(words, 3200);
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
