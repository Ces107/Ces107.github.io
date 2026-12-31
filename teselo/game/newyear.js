/* Teselo 1.9.0 L8 F2: midnight goes round the 60 cities. Arithmetic only: no server, nothing invented.
 *   window.TzNewYear = {
 *     at(city, y)   the moment (ms) at which the year y begins there, or NaN
 *     now(t, mine)  on the 31st and the 1st: { y, n: cities where it has begun, of: 60, in: [their ids], next: { c, min } or null }; null on any other day.
 *                   Many cities have the same midnight: next.c is `mine` when it is one of them, else the best known
 *     line(t, lang, name, mine) -> the words for now(t), or ''. name(id) -> how that city is called }
 * The hours are the ones of 31 December (fiestas.js TZ: southern summer time where there is any), so no time zone data is needed. test/newyear-190.test.js */
(function (root) {
  const over = (en, es) => (root.GamekitLang && root.GamekitLang.tr ? root.GamekitLang.tr(en, es) : en);   // 1.13.0: the languages read over English
  'use strict';
  const node = typeof module !== 'undefined' && module.exports, F = node ? require('./fiestas.js') : root.TzFiestas;
  if (!F) return;
  // two cities have not the hour of their country's capital
  const OWN = { laspalmas: 0, manaus: -4 }, HOUR = 36e5, SOON = 10;
  const KNOWN = ['madrid', 'lisboa', 'saopaulo', 'buenosaires', 'caracas', 'bogota', 'mexico'];   // one for each of the six waves
  const IDS = Object.keys(F.CITY_CC);
  const shift = (c) => { if (OWN[c] !== undefined) { return OWN[c]; } const z = F.TZ[F.CITY_CC[c]]; return z ? z[1] : NaN; };
  const at = (c, y) => Date.UTC(y, 0, 1) - shift(c) * HOUR;
  function now(t, mine) {
    const d = new Date(t + 12 * HOUR), y = d.getUTCMonth() === 11 ? d.getUTCFullYear() + 1 : d.getUTCFullYear(), l = IDS.map((c) => [c, at(c, y)]).filter((q) => q[1] > 0).sort((a, b) => a[1] - b[1]);
    if (!l.length || t < l[0][1] - 23 * HOUR || t >= Date.UTC(y, 0, 2)) return null;
    const got = l.filter((q) => q[1] <= t), k = l[got.length], same = k ? l.filter((q) => q[1] === k[1]).map((q) => q[0]) : [];
    return { y, n: got.length, of: l.length, in: got.map((q) => q[0]), next: k ? { c: [mine, ...KNOWN].find((c) => same.includes(c)) || k[0], min: Math.ceil((k[1] - t) / 6e4) } : null };
  }
  function line(t, lang, name, mine) {
    const q = now(t, mine), T = (a, b, c) => { if (lang === 'pt') return c; return lang === 'es' ? a : over(b, a); };
    if (!q) return '';
    if (q.next && q.next.min < SOON) { const m = q.next.min, c = name(q.next.c); return m === 1 ? T('En 1 minuto, ', 'In 1 minute, ', 'Em 1 minuto, ') + c : T('En ', 'In ', 'Em ') + m + T(' minutos, ', ' minutes, ', ' minutos, ') + c; }
    if (!q.n) return '';
    return T('Ya es ' + q.y + ' en ' + q.n + ' de ' + q.of + ' ciudades', 'It is ' + q.y + ' in ' + q.n + ' of ' + q.of + ' cities', 'Já é ' + q.y + ' em ' + q.n + ' de ' + q.of + ' cidades');
  }
  const API = { at, now, line, IDS };
  if (node) module.exports = API; else root.TzNewYear = API;
})(typeof window !== 'undefined' ? window : globalThis);
