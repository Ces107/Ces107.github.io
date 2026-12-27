// 1.8.1 lab: Teselo's own board and blocks for the small games: the same recipes as the game's (sprite, stageBase in game/ui.js),
// so a block, a well and the wooden frame look the same in every one of them.
//   paint(g, px, colour)                 one block on a canvas of px by px
//   tile(g, x, y, size, colour, real)    one block; real = its size on screen when the canvas is scaled
//   frame(g, x, y, w, h, wide)           the board's surface at x, y, w, h with its wooden frame round it
//   well(g, x, y, size)                  one empty square of the board
// 1.9.0: what every small game does the same way
//   mark(id, {best, low, n})             a round of game <id> is over: keeps the best (low = the smaller one wins), the days in a row and
//                                        the number of rounds on this phone -> { best, first, better, days }
//   record(id)                           { b, d, s, n } as kept (best, last day, days in a row, rounds) or null
//   pop(el) · count(el, n, text)         a small bounce · a number that counts up; text(k) writes it
//   party(el) · fly(from, to)            a shower of paper from an element, once · coins from one element to another
//   best(el, rec, i, of) · praise(i)      the line about the best, and the word of a won round, in the player's language
//   nudge(el, on)                        the thing to touch first breathes three times (the only hint a game gives by itself)
(function (root) {
  'use strict';
  const WOOD = '#b8864c', WOOD_DARK = '#80562f', BOARD = '#2a5566', WELL = '#214554', WELL_LIP = '#162f39', FULL = 200;
  let kept = new Map();
  function shade(hex, k) {
    const n = Number.parseInt(hex.slice(1), 16), to = k < 0 ? 0 : 255, p = Math.abs(k);
    return 'rgb(' + [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(v + (to - v) * p)).join(',') + ')';
  }
  function box(g, x, y, w, h, r) {   // (roundRect is missing in older WebViews)
    g.beginPath(); g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  }
  function paint(g, px, colour) {
    const i = px * 0.045, w = px - i * 2, r = px * 0.22, lip = px * 0.085;
    g.fillStyle = 'rgba(0,18,28,.32)'; box(g, i, i + px * 0.03, w, w, r); g.fill();
    g.fillStyle = shade(colour, -0.3); box(g, i, i, w, w, r); g.fill();
    const face = g.createRadialGradient(px * 0.5, px * 0.3, 0, px * 0.5, px * 0.3, px * 0.78);
    face.addColorStop(0, shade(colour, 0.42)); face.addColorStop(0.62, colour); face.addColorStop(1, shade(colour, -0.2));
    g.fillStyle = face; box(g, i, i, w, w - lip, r); g.fill();
    const rim = g.createLinearGradient(0, i, 0, i + w * 0.6);
    rim.addColorStop(0, 'rgba(255,255,255,.55)'); rim.addColorStop(1, 'rgba(255,255,255,0)');
    g.strokeStyle = rim; g.lineWidth = Math.max(1, px * 0.03); box(g, i + px * 0.02, i + px * 0.02, w - px * 0.04, w - lip - px * 0.04, r * 0.9); g.stroke();
    const gloss = g.createLinearGradient(0, i + px * 0.08, 0, i + px * 0.3);
    gloss.addColorStop(0, 'rgba(255,255,255,.36)'); gloss.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gloss; box(g, i + px * 0.13, i + px * 0.08, w - px * 0.26, px * 0.2, px * 0.09); g.fill();
    g.fillStyle = 'rgba(255,255,255,.6)'; g.beginPath(); g.arc(i + px * 0.2, i + px * 0.17, px * 0.035, 0, 7); g.fill();
  }
  function tile(g, x, y, size, colour, real) {
    const px = Math.max(8, Math.ceil((real || size) * Math.min(2.5, root.devicePixelRatio || 1) / 8) * 8), key = colour + px;   // in steps, so a growing piece does not paint a new one each frame
    let c = kept.get(key);
    if (!c) {
      if (kept.size > FULL) { kept = new Map(); }
      c = document.createElement('canvas'); c.width = c.height = px;
      const own = c.getContext('2d');
      if (!own) { g.save(); g.translate(x, y); g.scale(size / px, size / px); paint(g, px, colour); g.restore(); return; }   // no second canvas on this phone: painted in its place
      paint(own, px, colour); kept.set(key, c);
    }
    g.drawImage(c, x, y, size, size);
  }
  function frame(g, x, y, w, h, wide) {
    const f = wide || 11, r = 10 + f * 0.8, wood = g.createLinearGradient(0, y - f, 0, y + h + f);
    g.fillStyle = 'rgba(8,24,32,.3)'; box(g, x - f, y - f + 8, w + f * 2, h + f * 2, r); g.fill();
    g.fillStyle = WOOD_DARK; box(g, x - f, y - f + 4, w + f * 2, h + f * 2, r); g.fill();
    wood.addColorStop(0, shade(WOOD, 0.16)); wood.addColorStop(0.5, WOOD); wood.addColorStop(1, shade(WOOD, -0.1));
    g.fillStyle = wood; box(g, x - f, y - f, w + f * 2, h + f * 2, r); g.fill();
    g.strokeStyle = 'rgba(255,255,255,.4)'; g.lineWidth = 1.5; box(g, x - f + 1.5, y - f + 1.5, w + f * 2 - 3, h + f * 2 - 3, r - 1); g.stroke();
    g.fillStyle = 'rgba(60,30,5,.5)'; box(g, x - 4, y - 4, w + 8, h + 8, 12); g.fill();
    g.fillStyle = BOARD; box(g, x - 3, y - 2, w + 6, h + 5, 11); g.fill();
  }
  function well(g, x, y, size) {
    const i = size * 0.08, s = size - i * 2, r = size * 0.18, top = Math.max(1, size * 0.045);
    g.fillStyle = 'rgba(255,255,255,.1)'; box(g, x + i, y + i + 1, s, s, r); g.fill();
    g.fillStyle = WELL_LIP; box(g, x + i, y + i, s, s, r); g.fill();
    g.fillStyle = WELL; box(g, x + i, y + i + top, s, s - top, r); g.fill();
  }
  // ---------------- the best of each game, on this phone (the cards of the menu read it) ----------------
  const KEY = 'tz-lab-best', DAY = 864e5;
  const today = () => { const n = new Date(); return Math.round(Date.UTC(n.getFullYear(), n.getMonth(), n.getDate()) / DAY); };
  function records() {
    try { const o = JSON.parse(root.localStorage.getItem(KEY) || 'null'); return o && typeof o === 'object' ? o : {}; } catch (e) { return {}; }   // broken or no storage: as if there were none
  }
  function record(id) { const r = records()[id]; return r && typeof r === 'object' ? r : null; }
  function mark(id, o) {
    const all = records(), was = record(id) || {}, now = today(), had = typeof was.b === 'number', v = o && typeof o.best === 'number' ? o.best : null;
    const better = v !== null && (!had || (o.low ? v < was.b : v > was.b));
    const days = was.d === now ? was.s || 1 : (was.d === now - 1 ? (was.s || 0) + 1 : 1);
    const r = { d: now, s: days, n: (was.n || 0) + (o && o.n === 0 ? 0 : 1) };
    if (better) { r.b = v; } else if (had) { r.b = was.b; }
    all[id] = r;
    try { root.localStorage.setItem(KEY, JSON.stringify(all)); } catch (e) { /* no room: only the card of the menu misses it */ }
    return { best: r.b, first: !had, better: better && had, days };
  }

  // ---------------- small celebrations: transform and opacity only, once, and none for who asked for no motion ----------------
  const calm = () => { try { return !!root.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } };
  const moves = (e) => !!(e && e.animate && e.getBoundingClientRect) && !calm();
  function pop(el) {
    if (moves(el)) { el.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.16)', offset: 0.4 }, { transform: 'scale(1)' }], { duration: 260, easing: 'ease-out' }); }
  }
  function count(el, n, text) {
    const say = text || String;
    if (!el) { return; }
    if (!moves(el) || n < 2) { el.textContent = say(n); return; }
    const t0 = root.performance.now(), run = (el.labRun || 0) + 1; el.labRun = run; el.textContent = say(0);
    const step = (t) => {
      if (el.labRun !== run) { return; }
      const k = Math.min(1, Math.max(0, (t - t0) / 600)); el.textContent = say(Math.round(n * (1 - (1 - k) * (1 - k))));
      if (k < 1) { root.requestAnimationFrame(step); }
    };
    root.requestAnimationFrame(step);
  }
  function bit(cls, x, y, colour) {
    const b = document.createElement('i'); b.className = cls; b.style.left = x + 'px'; b.style.top = y + 'px';
    if (colour) { b.style.background = colour; }
    document.body.append(b); return b;
  }
  function send(b, frames, opt) { const a = b.animate(frames, opt), end = () => b.remove(); a.onfinish = end; a.oncancel = end; }
  const PAPER = ['#e0533d', '#ffbf3a', '#34b352', '#4a86e0', '#5fd0b3', '#fffaf0'];
  const RISE = 280;   // a panel is still coming up when these are asked for
  function party(el) { if (moves(el)) { root.setTimeout(() => paper(el), RISE); } }
  function paper(el) {
    const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + Math.min(r.height / 2, 40);
    for (let i = 0; i < 22; i++) {
      const a = Math.PI * (1.08 + 0.84 * i / 21), d = 70 + (i * 53 % 90), dx = Math.cos(a) * d * 1.3, dy = Math.sin(a) * d, turn = (i % 2 ? 1 : -1) * (180 + i * 23);
      send(bit('lab-paper', x, y, PAPER[i % PAPER.length]), [{ transform: 'translate(0,0) rotate(0)', opacity: 1 }, { transform: 'translate(' + dx + 'px,' + dy + 'px) rotate(' + turn + 'deg)', opacity: 1, offset: 0.45, easing: 'ease-in' },
        { transform: 'translate(' + dx * 1.25 + 'px,' + (dy + 190) + 'px) rotate(' + turn * 2 + 'deg)', opacity: 0 }], { duration: 1100 + i * 13, easing: 'cubic-bezier(.15,.7,.4,1)', fill: 'forwards' });
    }
  }
  function fly(from, to) { if (moves(from) && moves(to)) { root.setTimeout(() => purse(from, to), RISE); } }
  function purse(from, to) {
    const a = from.getBoundingClientRect(), b = to.getBoundingClientRect(), x = a.left + a.width / 2, y = a.top + a.height / 2, dx = b.left + b.width / 2 - x, dy = b.top + b.height / 2 - y;
    for (let i = 0; i < 6; i++) {
      const sx = Math.cos(i * 1.05) * 34, sy = Math.sin(i * 1.05) * 26;
      send(bit('lab-coin', x, y), [{ transform: 'translate(0,0) scale(.4)', opacity: 0 }, { transform: 'translate(' + sx + 'px,' + sy + 'px) scale(1)', opacity: 1, offset: 0.35 }, { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(.7)', opacity: 1 }],
        { duration: 620, delay: i * 45, easing: 'ease-in-out', fill: 'both' });
    }
    root.setTimeout(() => pop(to), 700);
  }
  // the line about the best on a panel: rec = what mark() gave back; i = 0 es, 1 en, 2 pt; of = the most there is
  const BEST = ['Mejor puntuación: {n}', 'Best score: {n}', 'Melhor pontuação: {n}'], BEATEN = ['Nueva mejor puntuación', 'New best score', 'Nova melhor pontuação'], PRAISE = ['¡Muy bien!', 'Well done!', 'Muito bem!'];
  function best(el, rec, i, of) {
    if (!el) { return; }
    const has = rec && typeof rec.best === 'number';
    el.hidden = !has; el.textContent = has ? (rec.better ? BEATEN[i] : BEST[i].replace('{n}', rec.best + (of ? '/' + of : ''))) : '';
    el.classList.toggle('lab-new', !!(rec && rec.better));
  }
  const praise = (i) => PRAISE[i];
  function nudge(el, on) { if (el && el.classList) { el.classList.toggle('lab-nudge', !!on); } }
  root.LabKit = { paint, tile, frame, well, box, WOOD, WOOD_DARK, BOARD, mark, record, today, pop, count, party, fly, nudge, best, praise };
}(window));
