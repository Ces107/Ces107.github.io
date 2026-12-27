/* Teselo 1.9.0 «You choose the shop on the ground floor»: the twelve shops, what they cost, and how a shop front is painted.
 * One table and one painter for the player's street (street-shops.js) and for the city (mundo/shops.js). No page needed: test/shops.test.js
 *   window.TzShops = { LIST, info(id), price(e, id, cfg), opened(e), cinemaIn(L, e), spots(bs), wall(p, up, skip), front(g, spot, id, o), pic(id, done)
 * THE SIGN THE PLAYER WRITES (1.9.0 L6 F4; its page: shop-sign.js):
 *     words(e, i)       what is written on the shop of the house i of the finished block e: { t: the words, f: 0..5 the letters, c: 0..5 the board }, or null
 *     packed(w) <-> read(text)   the same as one line of text, 'fc' + the words: it lives in e.sg = { house: text } and NOWHERE ELSE (contract C14: it
 *                       is never sent; another player sees the picture of the shop)
 *     clean(text)       what may be written: up to LETTERS_MOST letters, a flag or a face with its colour counting as one
 *     board(g, x, y, w, h, words, o)   a board with them, its middle at x, y, in at most w x h; the letters get smaller, or two lines, and are never cut.
 *                       o = { full: the board fills w x h, part: 0..1 how much of it is painted, least: px a letter must have on the screen (else it paints
 *                       nothing and gives null), dot: px of the canvas in one of the screen } -> { x, y, w, h, tip: [x, y] where the brush is, size }
 *     front's o.name = words (with part, crew): the board goes over the awning in place of the round picture, wherever its letters can be read */
(function (root) {
  'use strict';
  // id, es, en, pt, the two colours of its awning
  const LIST = [
    ['panaderia', 'Panadería', 'Bakery', 'Padaria', '#e8892b', '#fff3d6'],
    ['quiosco', 'Quiosco', 'Kiosk', 'Quiosque', '#d8362f', '#ffffff'],
    ['peluqueria', 'Peluquería', 'Hairdresser', 'Cabeleireiro', '#e0457f', '#ffe1ec'],
    ['cafeteria', 'Cafetería', 'Coffee shop', 'Cafeteria', '#7a4526', '#f3dfc0'],
    ['fruteria', 'Frutería', 'Fruit shop', 'Hortifrúti', '#3da63f', '#fff27a'],
    ['libreria', 'Librería', 'Bookshop', 'Livraria', '#2c62c9', '#e4eeff'],
    ['jugueteria', 'Juguetería', 'Toy shop', 'Loja de brinquedos', '#ffc21f', '#e2453a'],
    ['farmacia', 'Farmacia', 'Pharmacy', 'Farmácia', '#0f9d63', '#ffffff'],
    ['floristeria', 'Floristería', 'Flower shop', 'Floricultura', '#9450d2', '#ffd3ee'],
    ['heladeria', 'Heladería', 'Ice cream shop', 'Sorveteria', '#55c6dc', '#ffd9e6'],
    ['bicis', 'Taller de bicis', 'Bike shop', 'Loja de bicicletas', '#26344f', '#ff9a3c'],
    ['cine', 'Cine', 'Cinema', 'Cinema', '#9c1626', '#ffd24a']
  ].map((x) => ({ id: x[0], es: x[1], en: x[2], pt: x[3], col: [x[4], x[5]] }));
  const PRICES = { p0: 0, p1: 150, p2: 250, p3: 400, p4: 600, cinema: 1200 };   // HQ city.street.shops: the first of a block, the second... the fifth and on
  const info = (id) => LIST.find((x) => x.id === id) || null;
  const opened = (e) => Object.keys((e && e.d) || {}).length;
  // the cinema of that street (one only), as [its block's record, house] or null. A block without a street name is its own street
  function cinemaIn(L, e) {
    for (const x of L) {
      if (x !== e && (!e.s || x.s !== e.s || x.c !== e.c)) continue;
      const i = Object.keys(x.d || {}).find((q) => x.d[q] === 'cine');
      if (i !== undefined) return [x, Number(i)];
    }
    return null;
  }
  // what the next shop of the block e costs; another shop in a place that has one costs the same
  function price(e, id, cfg) {
    const c = { ...PRICES, ...cfg };
    if (c.free) return 0;   // «Toda la calle» (street_all)
    return Math.max(0, Math.round(id === 'cine' ? c.cinema : c['p' + Math.min(4, opened(e))]));
  }

  // ---------------- where a front goes: the longest piece of wall that looks at the player with nothing before it ----------------
  const areaOf = (p) => { let a = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) a += p[j][0] * p[i][1] - p[i][0] * p[j][1]; return a; };
  function inside(p, x, y) {
    let on = false;
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > y) !== (p[j][1] > y) && x < (p[j][0] - p[i][0]) * (y - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) on = !on;
    return on;
  }
  // the walls of an outline that look at the player, from left to right
  function facing(p) {
    const ccw = areaOf(p) > 0, out = [];
    p.forEach((a, i) => { const z = p[(i + 1) % p.length]; if (a[0] !== z[0] && (z[0] > a[0]) !== ccw) out.push(ccw ? [z, a, i] : [a, z, i]); });   // i: its number
    return out;
  }
  // a house b (its outlines on the ground, up px high) hides the point
  const hides = (b, x, y) => b.polys.some((p) => { for (let u = 0; u <= 8; u++) if (inside(p, x, y + b.up * u / 8)) return true; return false; });
  const STEPS = 16;
  // the longest run of the wall w that no house of `before` hides -> [from, to] in 0..1
  function seen(w, high, before) {
    let best = [0, 0], from = -1;
    for (let i = 0; i <= STEPS; i++) {
      const t = (i + 0.5) / STEPS, x = w[0][0] + (w[1][0] - w[0][0]) * t, y = w[0][1] + (w[1][1] - w[0][1]) * t;
      const ok = i < STEPS && !before.some((b) => hides(b, x, y - high * 0.2) || hides(b, x, y - high * 0.9));
      if (ok && from < 0) from = i;
      if (!ok && from >= 0) { if (i - from > best[1] - best[0]) best = [from, i]; from = -1; }
    }
    return [best[0] / STEPS, best[1] / STEPS];
  }
  const LEAST = 0.055;   // of the block's width: a narrower piece of wall is no shop
  // bs = the houses of view() (street.js), back to front -> for each one { a, z, h, sun } or null: no wall of it can be seen
  // asked many times for the same view: kept while its houses are as high as they were
  const known = new WeakMap();
  function spots(bs) {
    const key = bs.length + ' ' + bs.reduce((a, b) => a + (b ? b.up : 0), 0), had = known.get(bs);
    if (had && had.key === key) return [...had.l];
    const l = find(bs);
    known.set(bs, { key, l });
    return [...l];
  }
  function find(bs) {
    const xs = bs.flatMap((b) => b.polys.flat().map((q) => q[0])), wide = Math.max(...xs) - Math.min(...xs);
    return bs.map((b, i) => {
      const before = bs.slice(i + 1);
      let best = null, bl = wide * LEAST;
      for (const w of b.polys.flatMap(facing)) {
        if (w[1][0] - w[0][0] <= bl) continue;
        const h = high(w[1][0] - w[0][0], b.up), [f, t] = seen(w, h, before.concat({ polys: b.polys.filter((p) => !p.includes(w[0])), up: b.up }));
        const at = (u) => [w[0][0] + (w[1][0] - w[0][0]) * u, w[0][1] + (w[1][1] - w[0][1]) * u], l = (w[1][0] - w[0][0]) * (t - f);
        if (l > bl) { bl = l; best = spot(at(f), at(t), b.up); }
      }
      return best;
    });
  }
  const high = (w, up) => Math.min(up * 0.4, w * 0.62);
  function spot(a, z, up) { return { a, z, h: high(z[0] - a[0], up), sun: (z[1] - a[1]) * (z[0] - a[0]) > 0 }; }
  // the longest wall of one outline (screen px) that looks at the player: a house of the city's map
  function wall(p, up, skip) {
    let best = null;
    for (const w of facing(p)) if (!(skip && skip(w[2])) && (!best || w[1][0] - w[0][0] > best[1][0] - best[0][0])) best = w;
    return best ? spot(best[0], best[1], up) : null;
  }

  // ---------------- painting: x along the wall, y down it ----------------
  function box(g, x, y, w, h, col) { g.fillStyle = col; g.fillRect(x, y, w, h); }
  function shutter(g, w, h, open) {
    const y1 = -h * open;
    if (open >= 0.98) return;
    box(g, w * 0.05, -h * 0.94, w * 0.9, h * 0.94 + y1, '#b9b3a8');
    const n = Math.max(2, Math.round(h / 3.2)), d = h * 0.94 / n;
    for (let i = 0; i < n; i++) { const y = -h * 0.94 + i * d; if (y + d * 0.45 < y1) box(g, w * 0.05, y, w * 0.9, d * 0.42, '#d9d4c9'); }
    box(g, w * 0.05, y1 - Math.max(0.8, h * 0.07), w * 0.9, Math.max(0.8, h * 0.07), '#8d867a');
  }
  function glass(g, w, h, lit) {
    box(g, w * 0.05, -h * 0.94, w * 0.9, h * 0.94, '#3a2415');
    const n = Math.max(1, Math.round(w / Math.max(9, h * 1.5))), each = w * 0.9 / n;
    for (let i = 0; i < n; i++) {
      const x = w * 0.05 + each * i, door = i === n >> 1 && n > 1;
      box(g, x + each * 0.07, -h * (door ? 0.86 : 0.82), each * 0.86, h * (door ? 0.86 : 0.62), lit > 0.5 ? '#ffe7a0' : '#7f93a0');
      if (lit > 0.5) box(g, x + each * 0.07, -h * 0.5, each * 0.86, h * 0.14, '#fff8dd');
    }
  }
  // the awning rolls out of the wall towards the player, k = how far (0..1): wide stripes over the upper half of the front, a scalloped
  // edge, and its shadow on the window. A cinema has a flat board with bulbs instead
  function awning(g, w, h, col, k, cinema) {
    if (k <= 0.02) return;
    const top = -h * 1.16, drop = h * 0.66 * k, side = Math.min(w * 0.05, h * 0.16) * k, n = Math.max(3, Math.round(w / Math.max(3.4, h * 0.42)) | 1), hem = h * 0.15 * k;
    const x0 = (i) => w * i / n, x1 = (i) => -side + (w + side * 2) * i / n;
    box(g, 0, top + drop, w, h * 0.24, 'rgba(43,28,18,.32)');
    if (cinema) {
      box(g, -side, top, w + side * 2, drop, col[0]);
      box(g, -side, top + drop - Math.max(1, h * 0.09), w + side * 2, Math.max(1, h * 0.09), col[1]);
      g.fillStyle = col[1];
      const m = Math.max(4, Math.round(w / Math.max(3, h * 0.3)));
      for (let i = 0; i < m; i++) { g.beginPath(); g.arc((i + 0.5) * w / m, top + drop * 0.42, Math.max(0.7, h * 0.09), 0, 7); g.fill(); }
      return;
    }
    for (let i = 0; i < n; i++) {
      g.fillStyle = col[i % 2];
      g.beginPath(); g.moveTo(x0(i), top); g.lineTo(x0(i + 1), top); g.lineTo(x1(i + 1), top + drop); g.quadraticCurveTo((x1(i) + x1(i + 1)) / 2, top + drop + hem * 2, x1(i), top + drop); g.closePath(); g.fill();
    }
    g.fillStyle = 'rgba(255,255,255,.3)'; g.beginPath(); g.moveTo(0, top); g.lineTo(w, top); g.lineTo(w + side * 0.25, top + drop * 0.25); g.lineTo(-side * 0.25, top + drop * 0.25); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(43,28,18,.35)'; g.lineWidth = Math.max(0.35, h * 0.03); g.beginPath(); g.moveTo(-side, top + drop); g.lineTo(0, top); g.lineTo(w, top); g.lineTo(w + side, top + drop); g.stroke();
  }
  // ---------------- the words on the sign ----------------
  const LETTERS_MOST = 14, LEAST_PX = 7;
  // three fonts travel with the game, so a sign is the same on every phone (sign-fonts.css: Oleo Script, Abril Fatface). The phone's own come after
  // them, for the writings those three do not have (Arabic, Cyrillic, faces)
  const REST = ', system-ui, sans-serif', ROUND = '"GK Fredoka"' + REST, BRUSH = '"GK Oleo"' + REST, FAT = '"GK Abril"' + REST;
  // the letters: f the font, up = capitals, k = how large beside the others, gap between letters. deep: a hard shadow; edge, glow: a line round them, thin or thick; line: under them
  const LETTERS = [
    { f: BRUSH, w: 400, k: 1.12, deep: 1 },
    { f: FAT, w: 400, k: 1.02, line: 1 },
    { f: ROUND, w: 400, k: 1, edge: 1 },
    { f: FAT, w: 400, k: 0.9, up: 1, gap: 0.05, deep: 1 },
    { f: BRUSH, w: 400, k: 1.1, glow: 1 },
    { f: ROUND, w: 400, k: 0.9, up: 1, gap: 0.05 }
  ];
  // the board, its letters, its frame, the shadow of the letters
  const BOARDS = [['#fff3d4', '#5a2a12', '#c97f1e', '#e9b35c'], ['#1d6a4b', '#fff6d8', '#e0b957', '#0c3b29'], ['#b4262f', '#fff6e2', '#f3c24a', '#651018'], ['#1e4f95', '#ffffff', '#9cc8f2', '#0d2a57'], ['#2b2622', '#ffdb70', '#b08a47', '#8a4b16'], ['#ffc933', '#3c2209', '#a8690f', '#e2932a']];
  const cut = root.Intl && root.Intl.Segmenter ? new root.Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
  const lettersOf = (t) => (cut ? Array.from(cut.segment(t), (x) => x.segment) : Array.from(t));
  // no line breaks, nothing that turns the direction of the text round; `typing`: the space just written at its end stays
  function clean(text, typing) {
    const t = String(text === undefined || text === null ? '' : text).slice(0, 200).replace(/[\p{Cc}\u00ad\u061c\u200b\u200e\u200f\u2028-\u202e\u2060-\u2069\ufeff]/gu, ' ').replace(/\s+/g, ' ').replace(/^ /, '');
    const l = lettersOf(t).slice(0, LETTERS_MOST).map((x) => (x.length > 16 ? Array.from(x)[0] : x)).join('');
    return typing ? l : l.trim();
  }
  function read(text) {
    if (typeof text !== 'string' || !/^[0-5][0-5]/.test(text)) return null;
    const t = clean(text.slice(2));
    return t ? { t, f: Number(text[0]), c: Number(text[1]) } : null;
  }
  const packed = (w) => (w && clean(w.t) ? '' + (LETTERS[w.f] ? w.f : 0) + (BOARDS[w.c] ? w.c : 0) + clean(w.t) : '');
  let signsOn = () => true;   // HQ city.street.signs.on (shop-sign.js)
  const words = (e, i) => (e && e.sg && typeof e.sg === 'object' && (e.d || {})[i] && e.who === undefined && !e.out && signsOn() ? read(e.sg[i]) : null);

  // the fonts are read the first time a sign is painted (a canvas does not wait for them), and then whoever asked with waiting(fn) paints again
  const late = [];
  let come = 0;   // 0 not asked, 1 on their way, 2 here (or not coming: the phone's own then)
  function fonts() {
    const F = root.document && root.document.fonts;
    if (!F || !F.load) return true;
    if (!come) {
      come = 1;
      const end = () => { if (come === 2) return; come = 2; fitted.clear(); for (const f of late) f(); };
      Promise.all([ROUND, BRUSH, FAT].map((f) => F.load('400 40px ' + f, 'Aañ'))).then(end, end);
      setTimeout(end, 6000);
    }
    return come === 2;
  }
  let ruler = null;
  const fitted = new Map();   // what has been measured: the words, their letters and the room -> lines and size
  const fontOf = (L, px) => (L.slant ? 'italic ' : '') + L.w + ' ' + px + 'px ' + L.f;
  const spaced = (g, L, px) => { if ('letterSpacing' in g) g.letterSpacing = ((L.gap || 0) * px).toFixed(2) + 'px'; };   // always: the ruler keeps the last one
  // one line, or two at a space where that makes the letters clearly larger -> { lines: [[text, width at 100 px]], size }
  function fit(name, w, h) {
    const key = [name.f, name.t, (w / h).toFixed(2)].join('|'), had = fitted.get(key);
    if (had) return { lines: had.lines, size: had.k * h };
    if (!ruler) ruler = root.document.createElement('canvas').getContext('2d');
    const L = LETTERS[name.f] || LETTERS[0], t = L.up ? name.t.toLocaleUpperCase() : name.t;
    ruler.font = fontOf(L, 100); spaced(ruler, L, 100);
    const wide = (x) => Math.max(1, ruler.measureText(x).width + 14), one = [[t, wide(t)]], tall = L.k;
    const size = (l) => Math.min(w * 0.93 / Math.max(...l.map((x) => x[1])) * 100, h * (l.length > 1 ? 0.41 : 0.66) * tall);
    let best = { lines: one, size: size(one) };
    for (let i = t.indexOf(' '); i > 0; i = t.indexOf(' ', i + 1)) {
      const l = [t.slice(0, i), t.slice(i + 1)].map((x) => [x, wide(x)]), n = size(l);
      if (n > best.size * (best.lines.length > 1 ? 1 : 1.18)) best = { lines: l, size: n };
    }
    if (!fonts()) return best;                                  // the letters are still on their way: measured again
    fitted.set(key, { lines: best.lines, k: best.size / h });
    if (fitted.size > 80) fitted.delete(fitted.keys().next().value);
    return best;
  }
  function dotOf(g) {
    const c = g.canvas, css = c && c.style ? parseFloat(c.style.width) : 0;
    return css > 0 ? c.width / css : Math.max(1, ((c && c.width) || 0) / 420);
  }
  const arabic = (t) => /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/.test(t);   // written from right to left
  function rounded(g, x, y, w, h, r) {
    const q = Math.min(r, w / 2, h / 2);
    g.beginPath(); g.moveTo(x + q, y); g.arcTo(x + w, y, x + w, y + h, q); g.arcTo(x + w, y + h, x, y + h, q); g.arcTo(x, y + h, x, y, q); g.arcTo(x, y, x + w, y, q); g.closePath();
  }
  function board(g, cx, cy, w, h, name, o) {
    const q = o || {}, L = LETTERS[name.f] || LETTERS[0], [wood, ink, edge, shade] = BOARDS[name.c] || BOARDS[0], { lines, size } = fit(name, w, h), m = g.getTransform ? g.getTransform() : { a: 1, b: 0 };
    if (q.least && size * Math.hypot(m.a, m.b) < q.least * (q.dot || dotOf(g))) return null;
    const most = Math.max(...lines.map((l) => l[1])) * size / 100, step = size / L.k * 1.08, W = q.full ? w : Math.min(w, Math.max(most * 1.07 + size * 0.7, h * 0.9)), H = q.full ? h : Math.min(h, step * lines.length + size * 0.42), x = cx - W / 2, y = cy - H / 2, e = Math.max(0.35, H * 0.055);
    g.save();
    g.fillStyle = 'rgba(43,28,18,.32)'; rounded(g, x + e * 0.8, y + e * 1.3, W, H, H * 0.16); g.fill();
    g.fillStyle = edge; rounded(g, x, y, W, H, H * 0.16); g.fill();
    g.fillStyle = wood; rounded(g, x + e, y + e, W - e * 2, H - e * 2, H * 0.12); g.fill();
    g.fillStyle = 'rgba(255,255,255,.14)'; rounded(g, x + e, y + e, W - e * 2, (H - e * 2) * 0.42, H * 0.12); g.fill();
    g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.lineJoin = 'round';
    g.font = fontOf(L, size); spaced(g, L, size);
    // how far the brush has got: whole letters, line after line
    const all = lines.map((l) => lettersOf(l[0])), total = all.reduce((n, l) => n + l.length, 0), upTo = q.part === undefined ? total : Math.max(0, Math.min(total, q.part * total));
    let left = upTo, tip = [cx, cy];
    lines.forEach(([t, ww], n) => {
      const done = Math.min(all[n].length, left), wide = (ww - 14) * size / 100, X = cx - wide / 2, Y = cy + (n - (lines.length - 1) / 2) * step + size * 0.35, back = arabic(t);
      left -= done;
      if (done <= 0) return;
      const whole = Math.floor(done + 1e-6), at = done >= all[n].length ? wide : g.measureText(all[n].slice(0, whole).join('')).width;
      const next = whole < all[n].length ? g.measureText(all[n].slice(0, whole + 1).join('')).width : at, here = at + (next - at) * (done - whole);
      g.save();
      if (done < all[n].length) { g.beginPath(); g.rect(back ? X + wide - here : X - size, Y - size * 1.6, (back ? size : here + size), size * 2.4); g.clip(); }
      if (L.glow) { g.strokeStyle = shade; g.lineWidth = size * 0.2; g.strokeText(t, X, Y); }
      if (L.deep) { g.fillStyle = shade; for (const d of [0.035, 0.07]) g.fillText(t, X + size * d, Y + size * d); }
      if (L.edge) { g.strokeStyle = shade; g.lineWidth = size * 0.12; g.strokeText(t, X, Y + size * 0.03); }
      g.fillStyle = ink; g.fillText(t, X, Y);
      g.restore();
      if (L.line && lines.length === 1) { g.fillStyle = edge; g.fillRect(back ? X + wide - here : X, Y + size * 0.2, here, Math.max(0.3, size * 0.055)); }
      tip = [back ? X + wide - here : X + here, Y - size * 0.3];
    });
    g.restore();
    return { x, y, w: W, h: H, tip, size, back: arabic(name.t), done: upTo >= total };
  }
  /* the painter on the ladder, before the wall: tip = where the brush is, foot = the ground there, m = px of a metre; up 0..1 how far he has climbed,
     side: 1 = he stands to the right of what he has painted */
  function painter(g, tip, foot, m, up, side, swing) {
    const X = tip[0] + side * m * 0.5, top = tip[1] + m * 0.12, low = foot + m * 0.35, base = X + side * m * 0.55, on = (y) => X + (base - X) * (y - top) / (low - top);
    const stand = top + m * 0.62 + m * 0.75, feet = low + (stand - low) * up, x = on(feet), line = (a, b, c, d, w, col) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.moveTo(a, b); g.lineTo(c, d); g.stroke(); };
    g.save(); g.lineCap = 'round';
    for (const [w, c] of [[m * 0.17, '#5c3a1a'], [m * 0.09, '#e3ab69']]) {
      for (const s of [-0.24, 0.24]) line(X + s * m, top, base + s * m, low, w, c);
      for (let y = top + m * 0.2; y < low - m * 0.1; y += m * 0.34) line(on(y) - m * 0.24, y, on(y) + m * 0.24, y, w * 0.8, c);
    }
    for (const s of [-1, 1]) line(x + s * m * 0.1, feet - m * 0.02 - (s > 0 ? m * 0.08 * Math.abs(swing) : 0), x + s * m * 0.08, feet - m * 0.6, m * 0.17, '#dfe7ee');
    g.fillStyle = '#ffffff'; rounded(g, x - m * 0.2, feet - m * 1.12, m * 0.4, m * 0.62, m * 0.12); g.fill();
    g.fillStyle = '#4c8fe6'; g.fillRect(x - m * 0.2, feet - m * 1.12, m * 0.4, m * 0.16);
    const hx = x, hy = feet - m * 1.27;
    line(x + side * m * 0.14, feet - m, x + side * m * 0.3, feet - m * 0.72, m * 0.11, '#4c8fe6');   // the hand on the ladder
    g.fillStyle = '#e9b48c'; g.beginPath(); g.arc(hx, hy, m * 0.17, 0, 7); g.fill();
    g.fillStyle = '#fffaf0'; g.beginPath(); g.arc(hx, hy - m * 0.03, m * 0.185, Math.PI, 0); g.fill(); g.fillRect(hx - m * 0.24, hy - m * 0.06, m * 0.48, m * 0.06);
    if (up > 0.98) {
      const sx = x - side * m * 0.16, sy = feet - m * 1.02, bx = tip[0] + side * m * 0.12, by = tip[1] + m * 0.1 * swing;
      line(sx, sy, bx + side * m * 0.12, by + m * 0.06, m * 0.11, '#4c8fe6');
      line(bx + side * m * 0.14, by + m * 0.07, bx, by, m * 0.055, '#8a5a30'); line(bx, by, tip[0], tip[1] + m * 0.1 * swing, m * 0.09, '#2b2622');
    }
    g.restore();
  }
  // the board over the awning, on the wall itself -> false: its letters could not be read at this size
  function written(g, s, q) {
    const w = s.z[0] - s.a[0], tilt = (s.z[1] - s.a[1]) / w, H = s.h * 0.92, cy = -s.h * 1.2 - H / 2 - (1 - q.drop) * s.h, n = q.name;
    g.save();
    g.globalAlpha *= Math.min(1, q.drop * 2);
    g.transform(1, tilt, 0, 1, s.a[0], s.a[1]);
    const b = board(g, w / 2, cy, w * 1.04, H, n, { least: LEAST_PX, part: n.part, dot: n.dot });
    g.restore();
    if (b && n.crew !== undefined) {
      const at = (p) => [s.a[0] + p[0], s.a[1] + p[1] + p[0] * tilt], t = at(n.part > 0 ? b.tip : [b.back ? b.x + b.w * 0.94 : b.x + b.w * 0.06, cy]);
      painter(g, t, s.a[1] + (t[0] - s.a[0]) * tilt, s.h / 2.5, n.crew, b.back ? -1 : 1, n.swing || 0);
    }
    return !!b;
  }
  /* one ground floor. id '' = its shutter down. o = { im: the shop's picture (none yet: no sign), sign: its size in px, and while
     it opens open, out, drop (0..1 each) and lit; without them it is open } */
  function front(g, s, id, o) {
    const q = { open: 1, out: 1, drop: 1, lit: 1, ...o }, w = s.z[0] - s.a[0], x = info(id);
    g.save();
    g.transform(1, (s.z[1] - s.a[1]) / w, 0, 1, s.a[0], s.a[1]);
    glass(g, w, s.h, x ? q.lit : 0);
    shutter(g, w, s.h, x ? q.open : 0);
    if (!s.sun) box(g, w * 0.05, -s.h * 0.94, w * 0.9, s.h * 0.94, 'rgba(43,28,18,.16)');
    if (x) awning(g, w, s.h, x.col, q.out, id === 'cine');
    g.restore();
    if (x && q.name && q.drop > 0 && written(g, s, q)) return;
    if (x && q.im && q.sign && q.drop > 0) sign(g, s, q);
  }
  function sign(g, s, q) {
    const c = middle(s), r = q.sign / 2, y = c[1] - s.h * 1.16 - r * 0.85 - (1 - q.drop) * r * 3;
    g.save();
    g.globalAlpha *= Math.min(1, q.drop * 2);
    g.fillStyle = 'rgba(43,28,18,.3)'; g.beginPath(); g.arc(c[0] + r * 0.1, y + r * 0.16, r * 1.12, 0, 7); g.fill();
    g.fillStyle = '#c97f1e'; g.beginPath(); g.arc(c[0], y, r * 1.14, 0, 7); g.fill();
    g.fillStyle = '#fff9ea'; g.beginPath(); g.arc(c[0], y, r * 1.02, 0, 7); g.fill();
    g.drawImage(q.im, c[0] - r * 0.86, y - r * 0.86, r * 1.72, r * 1.72);
    g.restore();
  }
  const middle = (s) => [(s.a[0] + s.z[0]) / 2, (s.a[1] + s.z[1]) / 2];

  // ---------------- the pictures (mundo/art/street/shop-<id>.webp) ----------------
  const pics = {};
  const src = (id) => (/\/(mundo|ciudad\/app)\//.test(root.location.pathname) ? '' : root.TZ_MUNDO || 'mundo/') + 'art/street/shop-' + id + '.webp';
  // -> the picture, or null while it loads: done() once it has
  function pic(id, done) {
    let p = pics[id];
    if (!p) {
      p = pics[id] = { im: new root.Image(), ok: false, wait: [] };
      p.im.onload = () => { p.ok = true; const l = p.wait; p.wait = []; for (const f of l) f(); };
      p.im.src = src(id);
    }
    if (p.ok) return p.im;
    if (done && !p.wait.includes(done)) p.wait.push(done);
    return null;
  }

  const API = { fonts, waiting: (f) => { late.push(f); }, LIST, PRICES, info, price, opened, cinemaIn, spots, wall, front, middle, pic, src, LETTERS, BOARDS, LETTERS_MOST, clean, read, packed, words, board, lettersOf, gate: (f) => { signsOn = f; } };
  if (typeof module !== 'undefined' && module.exports) { module.exports = API; return; }
  root.TzShops = API;
})(typeof window !== 'undefined' ? window : globalThis);
