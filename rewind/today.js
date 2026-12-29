/* Today's pattern, small, for any page of cesio.es: <canvas data-rewind></canvas> and, after it, <script src="/rewind/days.js"></script><script src="/rewind/today.js"></script>.
   The squares take the text colour of the canvas and the ground stays clear. The size on the page is the page's business (CSS width). */
(() => {
  'use strict';
  const d = new Date(), l = window.REWIND_DAYS.split(' '), i = Math.max(0, Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(2026, 11, 1)) / 864e5)), v = [...l[i < l.length ? i : i % (l.length - l.length % 7)]].map((c) => parseInt(c, 36)), n = v[0], k = 12, on = new Set();
  for (let j = 1; j < v.length; j += 2) on.add(v[j] + ',' + v[j + 1]);
  for (let s = 0; s < 3; s++) { const near = new Map(); for (const q of on) { const [x, y] = q.split(',').map(Number); for (const p of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) near.set(p.join(), (near.get(p.join()) || 0) + 1); } for (const [q, c] of near) if (c === 1) on.add(q); }
  for (const c of document.querySelectorAll('canvas[data-rewind]')) { c.width = c.height = n * k; const g = c.getContext('2d'); g.fillStyle = getComputedStyle(c).color; for (const q of on) { const [x, y] = q.split(',').map(Number); g.fillRect(x * k + 1, y * k + 1, k - 2, k - 2); } }
})();
