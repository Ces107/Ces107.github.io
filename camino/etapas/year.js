/* year.js : the day of arrival, and the year with the days of walking painted back from it */
(() => {
  'use strict';
  const $ = (i) => document.getElementById(i), T = JSON.parse($('conf').textContent), DAY = 864e5, WD = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'], MO = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const say = (t) => { const d = new Date(t); return `${WD[d.getUTCDay()]} ${d.getUTCDate()} de ${MO[d.getUTCMonth()]}`; }, iso = (t) => new Date(t).toISOString().slice(0, 10), A = Date.UTC(2027, 0, 1), Z = Date.UTC(2027, 11, 31);
  let day = Date.UTC(2027, 6, 25), way = 0; const cells = [...document.querySelectorAll('#year [data-d]')];
  function show() {
    const w = T[way], from = day - (w.n - 1) * DAY; $('day').value = iso(day); $('go').textContent = say(from) + (new Date(from).getUTCFullYear() < 2027 ? ' de 2026' : ''); $('via').value = way; $('see').href = `../${w.page}/${w.hash}&d=${iso(from)}`; $('back').textContent = `${w.n} días andando, desde ${w.from}. Llegas el ${say(day)}.`;
    for (const c of cells) { const t = Date.parse(c.dataset.d); c.className = t === day ? 'end' : t >= from && t < day ? 'on' : ''; }
  }
  $('day').addEventListener('change', (e) => { const t = Date.parse(e.target.value); if (t >= A && t <= Z) { day = t; } show(); }); $('via').addEventListener('change', (e) => { way = +e.target.value; show(); });
  $('year').addEventListener('click', (e) => { const c = e.target.closest('[data-d]'); if (c) { day = Date.parse(c.dataset.d); show(); } }); show();
})();
