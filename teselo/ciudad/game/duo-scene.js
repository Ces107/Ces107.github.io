/* Teselo 1.9.0 L9 F2 «two phones, one street»: the street behind the two boards, half on each phone. The houses are the host's, painted by the game's own
 * façades and shops (facades.js, shopfronts.js). Everything that moves is arithmetic of the room's clock: the same on both without a message.
 *   TzDuoScene.mount(el, { side: 0 | 1, now(), slow(), still, top() }) -> s      side 0 = the left half     top(): px at the top that something else covers
 *     s.look(list)         [[façade, colour, floors, shop]] (up to 14 houses: seven for each phone), as gamekit-api app/duo.py lets it pass
 *     s.house(seed, at)    the long house of both comes up, from the clock's `at`      s.pan(at)  and the street goes by (the guest's farewell)
 *     s.clean()  neither       s.size()  the element has another size       s.stop()
 *   TzDuoScene.look(list)  the finished houses of a street -> that list      node test/duo-190.test.js (the rules) */
(function (root) {
  'use strict';
  const EACH = 7, PLAIN = 99, LONG = 5, TRAM = 26000;
  const rnd = (n) => { let h = Math.imul((n | 0) + 0x9e37, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), int = (v, a, b, d) => (Number.isInteger(v) && v >= a && v <= b ? v : d);
  // a street with nothing of anybody's: fourteen houses, always the same ones
  const own = Array.from({ length: EACH * 2 }, (_, i) => [[0, 3, 1, 5, 2, 7, 4, 0, 6, 1, 3, 8, 2, 5][i], i % 3, 2 + Math.floor(rnd(i * 7 + 2) * 3), i % 3 === 1 ? [0, 1, 3, 5, 7][i % 5] : PLAIN]);
  function full(v) {
    const l = (Array.isArray(v) ? v : []).filter((h) => Array.isArray(h) && h.length === 4).slice(0, EACH * 2).map((h) => [int(h[0], 0, 99, 0), int(h[1], 0, 5, 0), int(h[2], 1, 9, 3), int(h[3], 0, 99, PLAIN)]);
    return own.map((d, i) => l[i] || (l.length ? [d[0], d[1], d[2], PLAIN] : d));
  }
  // [{ id, hue, fl, shop }] (ids of the game; a façade of the player's own stays at home) -> what may leave the phone: numbers
  function look(list, F, S) {
    return (list || []).slice(-EACH * 2).map((h) => { const f = F.LIST.findIndex((x) => x.id === h.id), s = S ? S.LIST.findIndex((x) => x.id === h.shop || x[0] === h.shop) : -1; return [Math.max(0, f), int(h.hue, 0, 5, 0), int(h.fl, 1, 9, 3), s < 0 ? PLAIN : s]; });
  }
  const RULES = { EACH, PLAIN, TRAM, own, full, look };
  if (typeof module !== 'undefined' && module.exports) { module.exports = RULES; return; }

  const doc = root.document;
  const canvas = (cls) => { const c = doc.createElement('canvas'); c.className = cls; c.setAttribute('aria-hidden', 'true'); return c; };
  const box = (g, x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
  function round(g, x, y, w, h, r, c) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); g.fillStyle = c; g.fill(); }
  function dot(g, x, y, r, c) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = c; g.fill(); }
  const F = () => root.TzFacades, S = () => root.TzShops;
  const idOf = (n) => { const l = F().LIST; return l[n % l.length].id; };
  const shopOf = (n) => { const l = S() && S().LIST; if (!l || n >= l.length) return ''; const x = l[n]; return Array.isArray(x) ? x[0] : x.id; };

  // a house seen from the front, its foot at x, y: fl floors of fh
  function front(g, x, y, w, fl, fh, id, hue, shop) {
    const up = fl * fh, r = F().roofOf(id), cap = Math.max(3, fh * 0.2);
    F().wall(g, [x, y], [x + w, y], up, { id, hue, m: w / fh * 3.4, hm: fl * 3.4, sun: 1 });
    box(g, x - 1.5, y - up - cap, w + 3, cap, r.col);
    box(g, x - 1.5, y - up - cap, w + 3, cap * 0.32, 'rgba(255,255,255,.32)');
    box(g, x, y - up, w, cap * 0.45, 'rgba(60,36,12,.18)');
    if (shop && S() && S().front) {
      const m = w * 0.12;
      g.save();
      try { S().front(g, { a: [x + m, y], z: [x + w - m, y], h: fh * 0.92, sun: 1 }, shop, { sign: 0 }); } catch (e) { /* a shop this version does not know: the house without it */ }
      g.restore();
    }
  }
  function tree(g, x, y, k, n) {
    box(g, x - k * 0.05, y - k * 0.45, k * 0.1, k * 0.45, '#7b5431');
    const c = n % 2 ? ['#5fa04c', '#7dbb5e'] : ['#4f9551', '#74b765'];
    dot(g, x, y - k * 0.72, k * 0.34, c[0]); dot(g, x - k * 0.2, y - k * 0.58, k * 0.22, c[0]); dot(g, x + k * 0.2, y - k * 0.58, k * 0.22, c[0]);
    dot(g, x - k * 0.08, y - k * 0.8, k * 0.2, c[1]);
  }
  function lamp(g, x, y, k) { box(g, x - 1.2, y - k, 2.4, k, '#3d4a57'); dot(g, x, y - k, 3.6, '#fff3cf'); box(g, x - 4, y - k - 4.6, 8, 2.4, '#3d4a57'); }

  function mount(el, o) {
    const back = canvas('du-sky'), row = canvas('du-row'), tram = canvas('du-tram'), hold = doc.createElement('div'), big = canvas('du-long'), rain = canvas('du-rain');
    hold.className = 'du-hold'; hold.append(big);
    el.append(back, row, hold, tram, rain);
    let list = full(null), W = 0, H = 0, K = 1, L = null, over = false, raf = 0, nap = 0, long = null, pan = 0, run = -1, pace = 8000, wide = false;
    const at = (c, w, h) => { c.width = Math.max(1, Math.round(w * K)); c.height = Math.max(1, Math.round(h * K)); c.style.width = w + 'px'; c.style.height = h + 'px'; const g = c.getContext('2d'); g.setTransform(K, 0, 0, K, 0, 0); return g; };
    // everything from the width of the phone: two equal phones have equal streets, and two different ones the same houses at the same places of their half
    function lay() {
      const road = Math.round(clamp(H * 0.16, 26, W * 0.2)), foot = H - road, room = foot - (o.top ? o.top() : 0) - 6;
      L = { road, foot, fh: clamp(room / 5.4, 11, W * 0.105) };
    }
    const widths = (k) => { const l = Array.from({ length: EACH }, (_, i) => 1 + rnd(k * 31 + i * 5 + 1) * 0.5), t = l.reduce((a, b) => a + b, 0); return l.map((w) => w / t); };
    function houses(g, k, x0) {
      let x = x0;
      widths(k).forEach((q, i) => {
        const h = list[k * EACH + i], w = q * W;
        front(g, x + 0.5, L.foot, w - 1, clamp(h[2], 2, 5), L.fh, idOf(h[0]), h[1], shopOf(h[3]));
        x += w;
      });
      [0.17, 0.47, 0.86].forEach((q, i) => tree(g, x0 + (q + rnd(k * 9 + i) * 0.05) * W, L.foot + L.road * 0.24, L.fh * 1.55, i + k));
      [0.32, 0.68].forEach((q) => lamp(g, x0 + q * W, L.foot + L.road * 0.24, L.fh * 1.5));
    }
    function pavement(g, y, r, x, w) {
      g.save(); g.beginPath(); g.rect(x, y, w, r * 0.42); g.clip();
      box(g, x, y, w, r * 0.34, '#eadcc0'); box(g, x, y, w, 2, '#d8c6a4');
      for (let i = -15; i < 30; i++) box(g, (i / 14) * W, y + 2, 1, r * 0.34 - 2, 'rgba(150,120,80,.25)');
      box(g, x, y + r * 0.34, w, r * 0.08, '#c9b48e');
      g.restore();
    }
    function sky() {
      const g = at(back, W, H), s = g.createLinearGradient(0, 0, 0, L.foot);
      s.addColorStop(0, '#58b0ea'); s.addColorStop(0.7, '#bfe4f7'); s.addColorStop(1, '#e8f6fb');
      g.fillStyle = s; g.fillRect(0, 0, W, H);
      const X = (q) => (q - o.side) * W;   // 0..2: along both phones
      const sun = g.createRadialGradient(X(0.72), L.foot * 0.36, 0, X(0.72), L.foot * 0.36, W * 0.7);
      sun.addColorStop(0, 'rgba(255,244,196,.95)'); sun.addColorStop(0.12, 'rgba(255,238,176,.55)'); sun.addColorStop(1, 'rgba(255,238,176,0)');
      g.fillStyle = sun; g.fillRect(0, 0, W, L.foot);
      [[0.2, 0.3, 1], [1.02, 0.24, 1.25], [1.72, 0.4, 0.9]].forEach((c) => {
        const x = X(c[0]), y = L.foot * c[1], k = W * 0.05 * c[2];
        [[-1.5, 0.2, 0.7], [-0.6, -0.2, 1], [0.5, -0.05, 1.15], [1.5, 0.25, 0.7]].forEach((p) => dot(g, x + p[0] * k, y + p[1] * k, p[2] * k, 'rgba(255,255,255,.75)'));
      });
      for (let i = 0; i < 26; i++) { const x = X(i / 12 - 0.04), h = L.fh * (2.4 + rnd(i * 3) * 2.3); box(g, Math.floor(x), L.foot - h, Math.ceil(W / 12) + 1, h, i % 2 ? '#a9d3ea' : '#b6daee'); }   // the roofs behind
      const y = L.foot, r = L.road;
      pavement(g, y, r, 0, W); box(g, 0, y + r * 0.42, W, r, '#7d868f');
      for (const q of [0.62, 0.84]) { box(g, 0, y + r * q, W, 2, '#5b646e'); box(g, 0, y + r * q, W, 0.8, '#c4ccd2'); }
    }
    function paint() {
      if (over || !W || !F()) return;
      const g = at(row, wide ? W * 4 : W, H);
      if (wide) { for (let i = 0; i < 4; i++) houses(g, (i + 1) % 2, i * W); } else houses(g, o.side, 0);
      if (long) longHouse();
    }
    // a tram seen from the side; both ends are the same: it goes and comes
    function drawTram() {
      const h = Math.min(L.fh * 1.75, L.road * 2.1), w = Math.min(h * 3.6, W * 0.6), g = at(tram, w + 8, h + 8);
      g.translate(4, 4);
      const y0 = h * 0.2, bh = h * 0.66;
      g.strokeStyle = '#4a4f57'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(w * 0.44, y0); g.lineTo(w * 0.52, h * 0.09); g.lineTo(w * 0.42, 1); g.moveTo(w * 0.36, 1); g.lineTo(w * 0.48, 1); g.stroke();
      round(g, w * 0.03, y0 - h * 0.05, w * 0.94, h * 0.14, h * 0.06, '#c98a16');
      round(g, 0, y0, w, bh, h * 0.13, '#f6b92e');
      round(g, w * 0.012, y0 + bh * 0.1, w * 0.976, bh * 0.46, h * 0.07, '#fff3d8');
      const n = 7, ww = w * 0.94 / n;
      for (let i = 0; i < n; i++) {
        const x = w * 0.03 + i * ww, door = i === 1 || i === 5;
        if (door) { round(g, x + ww * 0.1, y0 + bh * 0.16, ww * 0.8, bh * 0.76, 2, '#c97f1e'); round(g, x + ww * 0.18, y0 + bh * 0.2, ww * 0.29, bh * 0.4, 1.5, '#8fc7e4'); round(g, x + ww * 0.53, y0 + bh * 0.2, ww * 0.29, bh * 0.4, 1.5, '#8fc7e4'); continue; }
        round(g, x + ww * 0.09, y0 + bh * 0.17, ww * 0.82, bh * 0.34, 2, '#6fb0d4'); box(g, x + ww * 0.16, y0 + bh * 0.2, ww * 0.2, bh * 0.28, 'rgba(255,255,255,.4)');
        dot(g, x + ww * 0.62, y0 + bh * 0.4, bh * 0.075, ['#6b4a34', '#c98d63', '#3b2a22'][i % 3]); box(g, x + ww * 0.62 - bh * 0.09, y0 + bh * 0.46, bh * 0.18, bh * 0.05, ['#d65a4a', '#3f8f7a', '#4c72c4'][i % 3]);
      }
      box(g, 0, y0 + bh * 0.6, w, bh * 0.05, '#d9952a'); round(g, w * 0.02, y0 + bh, w * 0.96, h * 0.06, 2, '#3d444d');
      for (const q of [0.14, 0.24, 0.76, 0.86]) { dot(g, w * q, h * 0.94, h * 0.07, '#2f353c'); dot(g, w * q, h * 0.94, h * 0.03, '#9aa3ab'); }
      dot(g, w * 0.018, y0 + bh * 0.76, h * 0.035, '#fff7d1'); dot(g, w * 0.982, y0 + bh * 0.76, h * 0.035, '#fff7d1');
      tram.style.top = (L.foot + L.road * 0.86 - h * 0.99 - 4) + 'px';
      L.tram = w;
    }
    // ---------------- the long house: from 0.1 of the left phone to 1.9 of the right one, its door on the line between them ----------------
    function longHouse() {
      const fh = Math.min(W * 0.17, (L.foot - (o.top ? o.top() : 0) - 20) / (LONG + 0.9)), g = at(big, W, H), x = (0.1 - o.side) * W, w = W * 1.8, id = idOf(long.seed), hue = long.seed % 3;
      front(g, x, L.foot, w, LONG, fh, id, hue, '');
      const cx = (1 - o.side) * W, dw = fh * 1.15, dh = fh * 0.84;   // the door, half on each phone
      box(g, cx - dw * 0.62, L.foot - dh * 1.12, dw * 1.24, dh * 1.12, F().tint(id, hue)); round(g, cx - dw / 2, L.foot - dh, dw, dh + 4, 6, '#8a5328'); round(g, cx - dw * 0.42, L.foot - dh * 0.92, dw * 0.39, dh, 4, '#b0703a'); round(g, cx + dw * 0.03, L.foot - dh * 0.92, dw * 0.39, dh, 4, '#b0703a');
      dot(g, cx - dw * 0.07, L.foot - dh * 0.45, 2.6, '#ffd878'); dot(g, cx + dw * 0.07, L.foot - dh * 0.45, 2.6, '#ffd878');
      // little flags along the first floor, from one end to the other
      const y = L.foot - fh * 1.06, col = ['#e0533d', '#ffb938', '#3f8f7a', '#4c72c4'], n = 34;
      g.strokeStyle = '#fff9ea'; g.lineWidth = 1.5; g.beginPath();
      const sag = (i) => y + Math.sin((i % 8.5) / 8.5 * Math.PI) * fh * 0.16;
      for (let i = 0; i <= n; i += 0.25) { const X = x + w * i / n; if (i) g.lineTo(X, sag(i)); else g.moveTo(X, sag(i)); }
      g.stroke();
      for (let i = 0; i < n; i++) { const X = x + w * (i + 0.5) / n, Y = sag(i + 0.5), z = w / n * 0.4; g.beginPath(); g.moveTo(X - z, Y); g.lineTo(X + z, Y); g.lineTo(X, Y + z * 2.1); g.closePath(); g.fillStyle = col[i % 4]; g.fill(); }
      pavement(g, L.foot, L.road, x, w); box(g, x, L.foot, w, Math.max(3, L.road * 0.07), 'rgba(60,36,12,.22)');   // its own pavement: the trees of before were here
      hold.style.height = (L.foot + L.road * 0.42) + 'px';
    }
    const PAPER = ['#ffb938', '#e0533d', '#3f8f7a', '#4c8fe6', '#fff9ea', '#d98fb0'];
    function paper(t) {   // t: seconds since the house stood
      const g = rain.getContext('2d');
      g.setTransform(K, 0, 0, K, 0, 0); g.clearRect(0, 0, W, H);
      if (t < 0 || t > 4.2) return;
      for (let i = 0; i < 90; i++) {
        const x = (rnd(i * 3) * 2.1 - 0.05 - o.side) * W + Math.sin(t * 2 + i) * 9, y = -20 + (t - rnd(i * 5) * 1.1) * H * (0.3 + rnd(i) * 0.16), s = 3 + rnd(i * 7) * 3.5;
        if (x < -9 || x > W + 9 || y < -12) continue;
        g.save(); g.translate(x, y); g.rotate(i + t * (1.5 + rnd(i) * 2)); g.globalAlpha = clamp((4.2 - t) / 0.8, 0, 1); g.scale(1, Math.abs(Math.cos(t * 3 + i)) * 0.8 + 0.2); box(g, -s, -s * 0.6, s * 2, s * 1.2, PAPER[i % PAPER.length]); g.restore();
      }
    }
    function frame() {
      raf = 0;
      if (over) return;
      const t = o.now();
      let soon = false;
      if (long) {
        const k = o.still ? (t >= long.at ? 1 : 0) : clamp((t - long.at) / 1500, 0, 1), e = 1 - Math.pow(1 - k, 3);
        big.style.transform = 'translateY(' + (1 - e) * (L.foot + 4) + 'px)' + (pan ? ' translateX(' + -Math.max(0, t - pan) / 1000 * W * 0.085 + 'px)' : '');
        if (k < 1) soon = true;
        if (!o.still && long.rain !== 0) { const s = (t - long.at - 1200) / 1000; paper(s); if (s < 4.3) soon = true; else long.rain = 0; }
      }
      if (pan && wide && !o.still) { const d = (Math.max(0, t - pan) / 1000 * W * 0.085) % (W * 2); row.style.transform = 'translateX(' + -d + 'px)'; soon = true; }
      if (!o.still) {
        const n = Math.floor(t / TRAM), q = t - n * TRAM - 3000;
        if (n !== run && q >= 0) { run = n; pace = o.slow() > 400 ? 15000 : 8000; }   // decided once for each time it goes by
        const k = q / pace, len = L.tram / W, from = n % 2 ? 2 : -len, to = n % 2 ? -len : 2, x = (from + (to - from) * k - o.side) * W, is = n === run && k >= 0 && k <= 1 && x < W && x > -L.tram - 8;
        tram.style.visibility = is ? 'visible' : 'hidden';
        if (is) { tram.style.transform = 'translateX(' + (x - 4) + 'px)'; soon = true; }
      }
      if (soon) raf = root.requestAnimationFrame(frame); else { root.clearTimeout(nap); nap = root.setTimeout(kick, 120); }
    }
    function kick() { if (!raf && !over) raf = root.requestAnimationFrame(frame); }
    function size() {
      const w = el.clientWidth, h = el.clientHeight;
      if (!w || !h || (w === W && h === H)) return;
      W = w; H = h; K = Math.min(2, root.devicePixelRatio || 1);
      lay(); sky(); paint(); drawTram(); at(rain, W, H);
      kick();
    }
    if (F() && F().ready) F().ready(paint);
    size(); kick();
    return {
      look(v) { list = full(v); paint(); },
      house(seed, t) { long = { seed: seed % F().LIST.length, at: t }; longHouse(); kick(); },
      pan(t) { pan = t; wide = true; paint(); kick(); },
      clean() { long = null; pan = 0; wide = false; row.style.transform = big.style.transform = ''; at(big, W, H); at(rain, W, H); paint(); },
      size, get L() { return L; },
      stop() { over = true; root.cancelAnimationFrame(raf); root.clearTimeout(nap); for (const c of [back, row, hold, tram, rain]) c.remove(); }
    };
  }
  root.TzDuoScene = { ...RULES, mount };
})(typeof window !== 'undefined' ? window : globalThis);
