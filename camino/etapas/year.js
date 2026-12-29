/* year.js : the day of arrival, and the year with the days of walking painted back from it */
(() => {
  'use strict';
  const $ = (i) => document.getElementById(i), C = JSON.parse($('conf').textContent), T = C.ways, DAY = 864e5, US = C.lang === 'en';
  const WD = US ? ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] : ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'], MO = US ? ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'] : ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const say = (t) => { const d = new Date(t), w = WD[d.getUTCDay()], m = MO[d.getUTCMonth()], n = d.getUTCDate(), old = d.getUTCFullYear() < 2027; return US ? `${w}, ${m} ${n}${old ? ', 2026' : ''}` : `${w} ${n} de ${m}${old ? ' de 2026' : ''}`; }, iso = (t) => new Date(t).toISOString().slice(0, 10), A = Date.UTC(2027, 0, 1), Z = Date.UTC(2027, 11, 31);
  const U = new URLSearchParams(location.search), told = {}, OURS = (() => { try { return location.hostname !== 'cesio.es' || localStorage.getItem('adivina:nosotros') === '1'; } catch (e) { return false; } })();
  const SRC = (() => { const de = U.get('de'); if (['wa', 'fb', 'tt', 'ig', 'yt', 'g', 'press', 'link'].includes(de)) { return de; } let h = ''; try { h = new URL(document.referrer).hostname; } catch (e) { return 'direct'; } const w = [['fb', /(^|\.)(facebook\.com|fb\.me)$/], ['wa', /(^|\.)(whatsapp\.com|wa\.me)$/], ['ig', /(^|\.)instagram\.com$/], ['g', /(^|\.)google\.[a-z.]+$/]].find((x) => x[1].test(h)); return w ? w[0] : 'link'; })();
  function tell(ev) { if (OURS || told[ev]) { return; } told[ev] = 1; try { navigator.sendBeacon('https://gamekit-api.onrender.com/v1/city/web', new Blob([JSON.stringify({ ev, city: 'etapas', block: C.count, src: SRC })], { type: 'text/plain' })); } catch (e) { /* not counted */ } }
  let day = Date.UTC(2027, 6, 25), way = 0; const cells = [...document.querySelectorAll('#year [data-d]')];
  function show(by) {
    const w = T[way], from = day - (w.n - 1) * DAY; $('day').value = iso(day); $('go').textContent = say(from); $('via').value = way; $('see').href = `../${w.page}/${w.hash}&d=${iso(from)}`; $('back').textContent = US ? `${w.n} days on foot from ${w.from}. You arrive on ${say(day)}.` : `${w.n} días andando, desde ${w.from}. Llegas el ${say(day)}.`;
    for (const c of cells) { const t = Date.parse(c.dataset.d); c.className = t === day ? 'end' : t >= from && t < day ? 'on' : ''; } if (by) { tell('play'); }
  }
  $('day').addEventListener('change', (e) => { const t = Date.parse(e.target.value); if (t >= A && t <= Z) { day = t; } show(1); }); $('via').addEventListener('change', (e) => { way = +e.target.value; show(1); });
  $('year').addEventListener('click', (e) => { const c = e.target.closest('[data-d]'); if (c) { day = Date.parse(c.dataset.d); show(1); } }); show(); tell('open');
})();
