/* Teselo 1.9.0 the hour in the city on the screen, not on this phone: somebody in Madrid who looks at Lima at nine in the morning sees
 * three in the night. M.clock = { hour(ms) -> 0..24 with minutes, month() -> 0..11, south() -> the city is below the equator,
 *   awake() -> [windows with somebody up, shops, the shops that shut late], each 0..1: the city goes to sleep. HQ: city.light.hours (true) } */
(function () {
  'use strict';
  const M = window.M;
  if (!M) return;
  // the country's clock; a city with another one by its id. Any other country: by its longitude, an hour every 15 degrees
  const LAND = { ES: 'Europe/Madrid', PT: 'Europe/Lisbon', MX: 'America/Mexico_City', CO: 'America/Bogota', PE: 'America/Lima', CL: 'America/Santiago', AR: 'America/Argentina/Buenos_Aires',
    UY: 'America/Montevideo', EC: 'America/Guayaquil', VE: 'America/Caracas', CU: 'America/Havana', PY: 'America/Asuncion', CR: 'America/Costa_Rica', GT: 'America/Guatemala', BO: 'America/La_Paz',
    DO: 'America/Santo_Domingo', BR: 'America/Sao_Paulo', SV: 'America/El_Salvador', HN: 'America/Tegucigalpa', NI: 'America/Managua', PA: 'America/Panama', PR: 'America/Puerto_Rico', FR: 'Europe/Paris', IT: 'Europe/Rome', DE: 'Europe/Berlin', GB: 'Europe/London' };
  const CITY = { laspalmas: 'Atlantic/Canary', manaus: 'America/Manaus' }, FMT = new Map();
  const where = () => (M.look && M.look.where && M.look.where()) || null;
  function zone() {
    const id = (M.sv && M.sv.city) || '', c = M.cities && M.cities.get ? M.cities.get(id) : null, w = where(), cc = (c && c.cc) || (M.C && M.C.cc) || '';
    if (cc === 'ES' && w && w[1] < -12) return 'Atlantic/Canary';
    return CITY[id] || LAND[cc] || '';
  }
  function format(z) {
    if (!FMT.has(z)) {
      let f = null;
      try { f = new Intl.DateTimeFormat('en-GB', { timeZone: z, hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }); } catch (e) { f = null; }   // an old WebView without that zone
      FMT.set(z, f);
    }
    return FMT.get(z);
  }
  function hour(ms) {
    const d = new Date(ms || Date.now()), z = zone(), f = z ? format(z) : null, w = where();
    if (f) {
      const p = {};
      for (const x of f.formatToParts(d)) p[x.type] = Number(x.value);
      if (Number.isFinite(p.hour)) return p.hour % 24 + (p.minute || 0) / 60;
    }
    if (w) return (d.getUTCHours() + d.getUTCMinutes() / 60 + Math.round(w[1] / 15) + 24) % 24;
    return d.getHours() + d.getMinutes() / 60;
  }
  // the share of lit windows by the hour, mixed in between; nobody sees it by day. At 17 in December it is dark and everybody is up
  const UP = [[0, 0.4], [1, 0.18], [2, 0.08], [5, 0.08], [6, 0.3], [7, 0.5], [9, 0.6], [11, 1], [22, 1], [23, 0.75], [24, 0.4]], ALL = [1, 1, 1];
  const SHUT = 0.12;                    // a shut shop keeps a small lamp
  let last = null, at = 0, city = null;
  function awake() {
    const now = Date.now();
    if (last && now - at < 20000 && city === M.C) return last;
    at = now; city = M.C;
    let on = true;
    try { on = !M.B || !M.B.cfg || M.B.cfg('city.light.hours', true) !== false; } catch (e) { on = true; }   // no config: as shipped
    if (!on) return last = ALL;
    const h = hour(now), i = Math.max(1, UP.findIndex((x) => x[0] > h)), a = UP[i - 1], b = UP[i], day = h >= 7;
    return last = [a[1] + (b[1] - a[1]) * (h - a[0]) / (b[0] - a[0]), day && h < 22 ? 1 : SHUT, day || h < 1 ? 1 : SHUT];
  }
  M.clock = { hour, awake, month: () => new Date().getMonth(), south: () => { const w = where(); return !!w && w[0] < 0; } };
})();
