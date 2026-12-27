/* Teselo 1.9.0 L8 F2: midnight goes round the 60 cities (game/newyear.js). On the 31st and the 1st: in the list of cities, the line «Ya es 2027 en 41 de 60
 * ciudades» and the year beside each one where it has come; and in the city on the screen, its own midnight with fireworks. HQ city.midnight (true) */
(function () {
  'use strict';
  const M = window.M, N = window.TzNewYear;
  if (!M || !N || !window.TzSky || !M.cities) return;
  M.loaded.push('midnight');
  const on = () => { const B = M.B; return !(B && B.cfg && B.cfg('city.midnight', true) === false); }, name = (id) => M.cities.name(id), words = () => (on() ? N.line(Date.now(), M.lang, name, M.sv.city) : '');
  M.cities.badges.push((id) => { const q = on() ? N.now(Date.now()) : null; return q && q.in.includes(id) ? String(q.y) : ''; });
  // the line over the list, true to the minute while the list is open
  const was = M.cities.picker;
  M.cities.picker = () => {
    was();
    const pk = document.querySelector('.ci-pk'), t = words();
    if (!pk || !t) return;
    const e = document.createElement('p');
    e.className = 'ci-ny'; e.setAttribute('role', 'status'); e.textContent = t;
    pk.prepend(e);
    const tick = setInterval(() => { if (!e.isConnected) { clearInterval(tick); return; } const s = words(); if (s && s !== e.textContent) e.textContent = s; }, 5000);
  };
  // the city on the screen: at its own midnight, once
  let timer = 0, done = '';
  function fire(id) {
    if (document.hidden || M.sv.city !== id || done === id) return;
    done = id;
    const host = document.getElementById('ui').parentElement, h = host.clientHeight;
    window.TzSky(host, { ms: 14000, z: 2, top: h * 0.14, low: h * 0.42 });
  }
  function wait() {
    clearTimeout(timer);
    const id = M.sv.city, q = on() ? N.now(Date.now()) : null;
    if (!q || !N.IDS.includes(id) || done === id) return;
    const left = N.at(id, q.y) - Date.now();
    if (left > -6e4 && left < 23 * 36e5) timer = setTimeout(() => fire(id), Math.max(0, left));
  }
  M.on('city:loaded', wait);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) wait(); });
  wait();
})();
