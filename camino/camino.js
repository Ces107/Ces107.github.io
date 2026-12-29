/* The walk: a tall page, one fixed canvas. The scroll says how many metres have been walked; the camera goes along the way with the way ahead always down, so the ground moves with the finger. */
(() => {
  'use strict';
  const T = JSON.parse(document.getElementById('words').textContent), ROOT = T.root, $ = (i) => document.getElementById(i), cv = $('land'), q = cv.getContext('2d'), stage = $('stage'), walk = $('walk'), COARSE = matchMedia('(pointer:coarse)').matches, CALM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const PAPER = '#e4c98f', LAND = '#eedcaf', INK = '#17130d', LATER = '#b08f55', PLOT = '#cdb27a', RED = '#c22a16', WATER = '#3d6470', BINS = 10, BIN = 250, LEN = BIN * BINS;
  // ---- who comes, one word, never the address; our own browsers opened ?nosotros=1 once and are not counted
  const U = new URLSearchParams(location.search), KEY = 'adivina:nosotros'; try { const v = U.get('nosotros'); if (v !== null) { localStorage.setItem(KEY, v === '0' ? '0' : '1'); } } catch (e) { /* closed store */ }
  const OURS = (() => { try { return location.hostname !== 'cesio.es' || localStorage.getItem(KEY) === '1'; } catch (e) { return false; } })();
  const SRC = (() => {
    const de = U.get('de'); if (['wa', 'fb', 'tt', 'ig', 'yt', 'g', 'press', 'link'].includes(de)) { return de; } let h = ''; try { h = new URL(document.referrer).hostname; } catch (e) { return 'direct'; }
    const w = [['fb', /(^|\.)(facebook\.com|fb\.me)$/], ['wa', /(^|\.)(whatsapp\.com|wa\.me)$/], ['tt', /(^|\.)tiktok\.com$/], ['ig', /(^|\.)instagram\.com$/], ['yt', /(^|\.)(youtube\.com|youtu\.be)$/], ['g', /(^|\.)google\.[a-z.]+$/]].find((x) => x[1].test(h)); return w ? w[0] : 'link';
  })(), told = {};
  function tell(ev, how) { const k = ev + (how || ''); if (OURS || told[k]) { return; } told[k] = 1; try { navigator.sendBeacon('https://gamekit-api.onrender.com/v1/city/web', new Blob([JSON.stringify({ ev, how, city: T.count, block: -1, src: SRC })], { type: 'text/plain' })); } catch (e) { /* not counted */ } }

  // ---- the diaries on sale: books.js says which; the ones without a number stay hidden
  const zone = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch (e) { return ''; } })(), city = zone.split('/')[1], B = window.BOOKS || {};
  const shop = T.lang === 'es' ? 'es' : ({ London: 'co.uk', Dublin: 'co.uk', Berlin: 'de', Vienna: 'de', Zurich: 'de', Toronto: 'ca', Vancouver: 'ca', Halifax: 'ca', Winnipeg: 'ca', Edmonton: 'ca' }[city] || (/^Australia/.test(zone) ? 'com.au' : 'com'));
  for (const a of document.querySelectorAll('[data-book]')) {
    const n = (B[a.dataset.book] || {})[T.lang]; if (!n) { a.remove(); continue; }
    const l = a.matches('a') ? a : a.querySelector('a'); l.href = `https://www.amazon.${shop}/dp/${n}`; l.addEventListener('click', () => tell('book', a.dataset.book.slice(0, 8))); a.hidden = false;
  }
  const KEYB = (B.sarria || {})[T.lang] ? 'sarria' : 'frances', stops = [];   // the same book, small, twice beside the way: it passes by with the land
  for (const s of T.stops) { const n = (B[KEYB] || {})[T.lang]; if (!n) { break; } const a = document.createElement('a'); a.className = 'by'; a.rel = 'noopener'; a.href = `https://www.amazon.${shop}/dp/${n}`; a.innerHTML = `<img src="${ROOT}${KEYB}-${T.lang}.webp" width="300" height="450" alt=""><span></span>`; a.lastChild.textContent = T.by; a.addEventListener('click', () => tell('book', KEYB)); stage.append(a); stops.push({ a, from: s, on: false }); }
  const cards = document.querySelectorAll('.card'); if ('IntersectionObserver' in window) { const io = new IntersectionObserver((l) => l.forEach((x) => { if (x.isIntersecting && x.target.querySelector('[data-book]')) { tell('shelf'); } }), { threshold: .5 }); cards.forEach((c) => io.observe(c)); }
  for (const a of document.querySelectorAll('[data-print]')) { a.addEventListener('click', () => tell('print')); }
  $('send').addEventListener('click', async () => {
    const url = location.origin + location.pathname + '?de=wa'; tell('share');
    try { if (navigator.share) { await navigator.share({ title: document.title, text: T.share, url }); return; } } catch (e) { return; }
    try { await navigator.clipboard.writeText(T.share + ' ' + url); $('send').textContent = T.copied; } catch (e) { location.href = 'https://wa.me/?text=' + encodeURIComponent(T.share + ' ' + url); }
  });

  // ---- data
  let W = null, X = [], Y = [], CX = [], CY = [], TH = [], N = 0, labels = [], ranked = [], old = null, lake = null, townP = null, vars_ = null, wayAll = null; const pieces = new Map(), RANK = { T: 0, C: 0, h: 1, i: 2, c: 3, a: 3, r: 4 };
  const line = (a, p, close) => { let x = a[0] / 2, y = -a[1] / 2; p.moveTo(x, y); for (let i = 2; i < a.length; i += 2) { x += a[i] / 2; y -= a[i + 1] / 2; p.lineTo(x, y); } if (close) { p.closePath(); } };   // metres, y down as on a screen
  function gauss(A, sig) { const r = Math.ceil(3 * sig), w = [], n = A.length; let t = 0; for (let i = -r; i <= r; i++) { w.push(Math.exp(-.5 * (i / sig) ** 2)); t += w[w.length - 1]; } const at = (i) => (i < 0 ? 2 * A[0] - A[Math.min(n - 1, -i)] : i >= n ? 2 * A[n - 1] - A[Math.max(0, 2 * n - 2 - i)] : A[i]); return A.map((_, i) => { let s = 0; for (let j = -r; j <= r; j++) { s += at(i + j) * w[j + r]; } return s / t; }); }
  function start(d) {
    W = d; let x = 0, y = 0; for (let i = 0; i < d.way.length; i += 2) { x = i ? x + d.way[i] : d.way[0]; y = i ? y + d.way[i + 1] : d.way[1]; X.push(x / 2); Y.push(-y / 2); } N = X.length;
    CX = gauss(X, 9); CY = gauss(Y, 9); const gx = gauss(X, 26), gy = gauss(Y, 26); let last = 0;
    for (let i = 0; i < N; i++) { const a = Math.max(0, i - 2), b = Math.min(N - 1, i + 2); let t = Math.atan2(gy[b] - gy[a], gx[b] - gx[a]); while (t - last > Math.PI) { t -= 2 * Math.PI; } while (t - last < -Math.PI) { t += 2 * Math.PI; } last = t; TH.push(Math.PI / 2 - t); }   // turned so that ahead is down
    labels = d.labels.map(([s, a, b, k, n]) => ({ s, x: a / 2, y: -b / 2, k, n: k === 'C' ? T.cathedral : k === 'a' ? T.airport : n }));
    ranked = [...labels].sort((a, b) => RANK[a.k] - RANK[b.k]); vars_ = new Path2D(); d.var.forEach((v) => line(v, vars_)); lake = new Path2D(); d.lake.forEach((v) => line(v, lake, true)); townP = new Path2D(); line(d.town, townP, true); wayAll = new Path2D(); X.forEach((v, i) => (i ? wayAll.lineTo(v, Y[i]) : wayAll.moveTo(v, Y[i])));
    const m = document.querySelector('main'), below = scrollY - m.offsetTop; size();   // the page is much taller now: whoever was already reading the table stays there
    let kept = null; try { kept = JSON.parse(sessionStorage.getItem('camino')); } catch (e) { /* closed store */ } const nav = (performance.getEntriesByType('navigation')[0] || {}).type;
    if (jump()) { /* there */ } else if (kept && nav !== 'navigate') { scrollTo({ top: kept.b > 0 ? m.offsetTop + kept.b : walk.offsetTop + kept.f * total, behavior: 'instant' }); } else if (below > -h) { scrollTo({ top: m.offsetTop + below, behavior: 'instant' }); } else if (location.hash) { const e = $(location.hash.slice(1)); if (e) { e.scrollIntoView(); } }
    shown = null; ask(); tell('open'); hint();
  }
  const at = (A, s) => { const f = Math.max(0, Math.min(N - 1, s / W.step)), i = Math.min(N - 2, Math.floor(f)); return i === N - 2 ? A[i] + (A[i + 1] - A[i]) * Math.min(1, (s - i * W.step) / Math.max(1, W.len - i * W.step)) : A[i] + (A[i + 1] - A[i]) * (f - i); };
  function piece(c) {   // 2.5 km of buildings, edges of plots and streams, in ten parts so that only what is seen is drawn
    if (c < 0 || c * LEN > W.len) { return null; } let p = pieces.get(c); if (p) { return p.b ? p : null; } p = {}; pieces.set(c, p);
    fetch(ROOT + 'd/' + c + '.json').then((r) => r.json()).then((d) => {
      p.b = d.map(([b, g, l, s]) => {
        const o = { b: new Path2D(), g: new Path2D(), l: new Path2D(), s: new Path2D(), box: [] };
        [[b, o.b], [g, o.g]].forEach(([l2, path]) => l2.forEach((h) => { const rs = typeof h[0] === 'number' ? [h] : h; rs.forEach((r) => line(r, path, true)); let x = rs[0][0] / 2, y = -rs[0][1] / 2, a = x, e = x, f = y, m = y; for (let i = 2; i < rs[0].length; i += 2) { x += rs[0][i] / 2; y -= rs[0][i + 1] / 2; a = Math.min(a, x); e = Math.max(e, x); f = Math.min(f, y); m = Math.max(m, y); } o.box.push([(a + e) / 2, (f + m) / 2, Math.hypot(e - a, m - f) / 2]); }));
        l.forEach((v) => line(v, o.l)); s.forEach((v) => line(v, o.s)); return o;
      }); const placed = labels.filter((l) => l.s >= c * LEN && l.s < (c + 1) * LEN); if (placed.length) { place(placed, p); } ask();
    }).catch(() => { setTimeout(() => pieces.delete(c), 4000); });
    return null;
  }

  // ---- size, and what each point of the scroll means
  let w = 0, h = 0, dpr = 1, K = .62, wide = false, SPEED = 1, LIM = 0, midX = 0, ay = 0, seg = [], total = 0;
  const FONT = (z, f) => `${f === 'i' ? 'italic 400' : f === 'b' ? '700' : '400'} ${z}px "Old Standard", Georgia, serif`;
  function size() {
    const keep = seg.length ? where(scrollY - walk.offsetTop) : null; w = stage.clientWidth; h = stage.clientHeight; dpr = Math.min(2, devicePixelRatio || 1); cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); wide = w >= 900;
    K = wide ? Math.min(1.2, w * .4 / 500) : Math.min(.8, (w - 24) / 560); LIM = wide ? w - 178 : w; midX = wide ? w * .66 : w / 2; stops.forEach((c) => { c.s = undefined; }); ay = h * .46; SPEED = COARSE ? 1 / K : 3.6 / K;   // SPEED: metres for each pixel of scroll
    const P = Math.max(0, W.brk - 380), hold = Math.round(h * 3.4), end = Math.round(h * 1.6);
    seg = [{ t: 'w', a: 0, b: P, n: P / SPEED }, { t: 'p', a: P, b: P, n: hold }, { t: 'w', a: P, b: W.len, n: (W.len - P) / SPEED }, { t: 'e', a: W.len, b: W.len, n: end }]; total = seg.reduce((v, s) => v + s.n, 0); walk.style.height = Math.round(total + h) + 'px';
    for (const [c, p] of pieces) { if (p.b) { const l = labels.filter((v) => v.s >= c * LEN && v.s < (c + 1) * LEN); place(l, p); } }
    if (keep && scrollY > walk.offsetTop + 4 && keep.y < total) { scrollTo(0, walk.offsetTop + back(keep)); } shown = null; ask();
  }
  function where(y) { let u = Math.max(0, y); for (let i = 0; i < seg.length; i++) { const g = seg[i]; if (u <= g.n || i === seg.length - 1) { const f = Math.min(1, u / g.n); return { i, f, s: g.a + (g.b - g.a) * f, y }; } u -= g.n; } return { i: 0, f: 0, s: 0, y }; }
  const back = (k) => seg.slice(0, k.i).reduce((v, s) => v + s.n, 0) + k.f * seg[k.i].n, yOf = (s) => (s <= seg[1].a ? s / SPEED : seg[0].n + seg[1].n + (s - seg[1].a) / SPEED);

  // ---- names: beside their place, off the way and off the buildings, as they will be seen when one gets there
  function place(l, p) {
    const boxes = p.b.flatMap((b) => b.box), done = [];
    l.sort((a, b) => RANK[a.k] - RANK[b.k]);
    for (const n of l) {
      n.z = n.k === 'T' ? (wide ? 34 : 28) : n.k === 'h' ? (wide ? 21 : 18) : n.k === 'C' ? 20 : wide ? 16 : 14; n.f = n.k === 'T' || n.k === 'h' ? 'b' : 'i'; q.font = FONT(n.z, n.f); n.w = q.measureText(n.n).width;
      const th = at(TH, n.s), c = Math.cos(th), s = Math.sin(th), ox = at(CX, n.s), oy = at(CY, n.s), loc = (x, y) => [((x - ox) * c - (y - oy) * s) * K, ((x - ox) * s + (y - oy) * c) * K]; const m = loc(n.x, n.y), hb = boxes.map((b) => [...loc(b[0], b[1]), b[2] * K]).filter((b) => Math.abs(b[0] - m[0]) < 260 && Math.abs(b[1] - m[1]) < 200), wy = []; for (let d = -500; d <= 500; d += 15) { const v = n.s + d; if (v >= 0 && v <= W.len) { wy.push(loc(at(X, v), at(Y, v))); } }
      const turns = [-600, -400, -200, 0, 200, 400, 600].map((d) => at(TH, Math.max(0, Math.min(W.len, n.s + d)))), others = done.filter((o) => Math.hypot(o.x - n.x, o.y - n.y) < 900).flatMap((o) => turns.map((t) => { const a = o.x - n.x, b = o.y - n.y; return [m[0] + (a * Math.cos(t) - b * Math.sin(t)) * K + o.dx, m[1] + (a * Math.sin(t) + b * Math.cos(t)) * K + o.dy, o.w / 2 + 6, o.z * .5 + 3]; })), side = wide ? 330 : w / 2 - 6; let best = null; const W2 = n.w / 2 + 4, H2 = n.z * .42 + 2, gap = n.k === 'c' || n.k === 'C' ? 8 : 0;
      for (let r = 0; r < 150; r += 7) {
        for (let k = 0; k < (r ? 20 : 1); k++) {
          const a = k * Math.PI / 10, dx = r * Math.cos(a) * 1.3, dy = r * Math.sin(a), x = m[0] + dx, y = m[1] + dy; if (Math.abs(x) + W2 > side) { continue; }
          let bad = r * .5 + (gap && Math.abs(dx) < W2 + gap && Math.abs(dy) < H2 + gap ? 60 : 0); for (const v of wy) { if (Math.abs(v[0] - x) < W2 + 5 && Math.abs(v[1] - y) < H2 + 5) { bad += 30; } } for (const v of others) { if (Math.abs(v[0] - x) < W2 + v[2] && Math.abs(v[1] - y) < H2 + v[3]) { bad += 400; } } for (const b of hb) { if (Math.abs(b[0] - x) < W2 + b[2] * .7 && Math.abs(b[1] - y) < H2 + b[2] * .7) { bad += 14; } }
          if (!best || bad < best[0]) { best = [bad, dx, dy]; }
        } if (best && best[0] < r * .5) { break; }
      }
      n.off = !best || best[0] >= 400 && n.k !== 'T' && n.k !== 'h'; if (best) { [, n.dx, n.dy] = best; } if (!n.off) { done.push(n); } n.ok = true;
    }
  }

  // ---- the small card of the diary: where, all the time that it is on the screen, it covers neither the way nor a name, and as few buildings as possible
  async function settle(c) {   // in small steps, so that the walk does not stop while it is worked out
    const p0 = Math.floor((c.from - 2500) / LEN), ps = [0, 1, 2, 3, 4, 5].map((i) => piece(p0 + i)); if (ps.some((p) => !p)) { return; } c.busy = true; const K0 = K, w0 = w; let t0 = performance.now();
    const cw = c.a.offsetWidth / 2 + 10, ch = c.a.offsetHeight / 2 + 10, hs = ps.flatMap((p) => p.b.flatMap((b) => b.box)), nm = labels.filter((n) => n.ok && !n.off && Math.abs(n.s - c.from) < 8000), R = Math.hypot(cw, ch), far = (w + h) / K, side = midX - 250 * K - cw, xs = wide ? [side - 30, side - 60, side - 90, side] : [w - cw + 4, cw - 4]; let best = null;
    const cams = []; for (let v = c.from - 3200; v < c.from + 7000; v += 30) { const th = at(TH, v); cams.push([v, Math.cos(th), Math.sin(th), at(CX, v), at(CY, v)]); }
    const wy = []; for (let u = c.from - 3500; u < c.from + 8500; u += 20) { wy.push([at(X, u), at(Y, u)]); } for (const v of W.var) { let x = 0, y = 0; for (let i = 0; i < v.length; i += 2) { const px = x, py = y; x += v[i] / 2; y -= v[i + 1] / 2; const m = i ? Math.ceil(Math.hypot(x - px, y - py) / 20) : 1; for (let j = 1; j <= m; j++) { wy.push([px + (x - px) * j / m, py + (y - py) * j / m]); } } }   // the other marked paths too
    for (let s = c.from; s < c.from + 4500; s += 40) {
      if (performance.now() - t0 > 5) { await new Promise((ok) => setTimeout(ok, 12)); if (K !== K0 || w !== w0) { c.busy = false; return; } t0 = performance.now(); }
      const X0 = at(X, s), Y0 = at(Y, s), close = (x, y, r) => Math.hypot(x - X0, y - Y0) < r, H = hs.filter((b) => close(b[0], b[1], w / K + 250)), NM = nm.filter((n) => close(n.x, n.y, w / K + 300)), WY = wy.filter((q2) => close(q2[0], q2[1], w / K + 250));
      for (const cx of xs) {
        if (cx - cw < -8) { continue; } let bad = (s - c.from) * .004;
        for (const [v, co, si, ox, oy] of cams) {
          if (best && bad >= best[0]) { break; } const sx = (x, y) => midX + ((x - ox) * co - (y - oy) * si) * K, sy = (x, y) => ay + ((x - ox) * si + (y - oy) * co) * K, cy = sy(X0, Y0); if (Math.abs(v - s) > far + 2500 || cy < -ch || cy > h + ch || !(Math.abs(sx(X0, Y0) - w / 2) < w / 2 + 40)) { continue; }
          let d = 1e9; for (const [x, y] of WY) { const a = Math.abs(sx(x, y) - cx) - cw, e = Math.abs(sy(x, y) - cy) - ch; if (a < 14 && e < 14) { bad += 60; } if (e < 0) { d = Math.min(d, a); } } bad += Math.max(0, 1 - d / (200 * K)) * .6;   // the further from the way, the better
          for (const n of NM) { const nx = Math.max(n.w / 2 + 6, Math.min(LIM - n.w / 2 - 6, sx(n.x, n.y) + n.dx)); if (Math.abs(sx(n.x, n.y) - w / 2) < w / 2 + 40 && Math.abs(nx - cx) < cw + n.w / 2 && Math.abs(sy(n.x, n.y) + n.dy - cy) < ch + n.z * .6) { bad += n.k === 'r' ? 4 : 60; } }
          for (const b of H) { if (Math.abs(sx(b[0], b[1]) - cx) < cw + b[2] * K && Math.abs(sy(b[0], b[1]) - cy) < ch + b[2] * K) { bad += 25; } }
        }
        if (!best || bad < best[0]) { best = [bad, s, cx]; }
      }
    }
    [, c.s, c.x] = best; c.bad = best[0]; c.busy = false; ask(); const X0 = at(X, c.s), Y0 = at(Y, c.s);
    for (const n of nm) { if (n.k === 'r') { for (const [, co, si, ox, oy] of cams) { const sx = (x, y) => midX + ((x - ox) * co - (y - oy) * si) * K, sy = (x, y) => ay + ((x - ox) * si + (y - oy) * co) * K, nx = Math.max(n.w / 2 + 6, Math.min(LIM - n.w / 2 - 6, sx(n.x, n.y) + n.dx)); if (Math.abs(nx - c.x) < cw + n.w / 2 && Math.abs(sy(n.x, n.y) + n.dy - sy(X0, Y0)) < ch + n.z * .6) { n.off = true; break; } } } }   // the name of a stream that would lie under the card is left out
  }
  // ---- drawing
  const mixed = (u) => { const a = [228, 201, 143], b = [238, 220, 175]; return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * u)).join()})`; };
  const ease = (u) => { const v = Math.max(0, Math.min(1, u)); return v * v * (3 - 2 * v); }, mix = (a, b, u) => a + (b - a) * u; let shown = null, asked = false, drift = 0, capt = '';
  function ask() { if (!asked) { asked = true; requestAnimationFrame(frame); } }
  function text(s, x, y, font, col, halo, al) { q.font = font; q.textAlign = al || 'center'; q.textBaseline = 'middle'; if (halo) { q.lineJoin = 'round'; q.lineWidth = 5; q.strokeStyle = halo; q.strokeText(s, x, y); } q.fillStyle = col; q.fillText(s, x, y); }
  function frame() {
    asked = false; if (!W) { return; } let y = scrollY - walk.offsetTop; if (y > total + h * 1.05) { return; } y = Math.min(y, total);
    if (shown === null || COARSE || Math.abs(y - shown) > 6000 || CALM) { shown = y; } else { shown += (y - shown) * .22; if (Math.abs(y - shown) < .4) { shown = y; } else { ask(); } }
    const S = where(shown); if (drift && S.s < 700) { S.s += drift * (1 - S.s / 700); } draw(S);
  }
  function draw(S) {
    const g = seg[S.i], s = S.s; let k = K, x = at(CX, s), y = at(CY, s), th = at(TH, s), px = midX, py = ay, was = 0, flood = 1, today = 1, ground = 1, over = 0, cap = '';
    if (Math.abs(s - W.brk) < 2600 && g.t === 'w') { was = s < W.brk ? 0 : .28 * (1 - ease((s - W.brk - 100) / 900)); flood = 1; }
    if (g.t === 'p') {   // the valley of the Miño: the map of 1952, the water, today
      const f = S.f, z = ease(f / .16) * (1 - ease((f - .86) / .14)), kv = Math.min(w / 1500, h / 1750); k = Math.exp(mix(Math.log(K), Math.log(kv), z)); x = mix(x, 613150 - W.o[0], z); y = mix(y, -(4739990 - W.o[1]), z); px = mix(midX, wide ? w * .56 : w / 2, z); py = mix(ay, h * .47, z); th = mix(th, near2(0, th), z); ground = 1 - z * (1 - ease((f - .64) / .14));   // north above, so that the names of the old map can be read
      was = Math.max(ease(f / .14), 0) * mix(1, .28, ease((f - .64) / .14)); flood = f < .06 ? 1 - ease(f / .06) : ease((f - .36) / .28); today = f < .1 ? 1 - ease(f / .1) : ease((f - .66) / .12); cap = f > .12 && f < .38 ? T.porto[0] : f >= .38 && f < .67 ? T.porto[1] : f >= .67 && f < .9 ? T.porto[2] : '';
    }
    if (!wide && s < 1200 && g.t === 'w') { py = mix(h * .79, ay, ease(s / 1200)); }
    let kEnd = 0; if (g.t === 'e') {   // from the cathedral, back to the whole way
      over = ease(S.f / .8); const B4 = whole(); k = Math.exp(mix(Math.log(K), Math.log(B4.k), over)); const u = (1 / K - 1 / k) / (1 / K - 1 / B4.k); x = mix(x, B4.x, u); y = mix(y, B4.y, u); th = mix(th, B4.th, ease(S.f / .6)); px = mix(midX, B4.px, over); py = mix(ay, B4.py, over); kEnd = over; if (over > .97) { cap = ''; }
    }
    const c = Math.cos(th), sn = Math.sin(th), near = 1 - ease((K / k - 2.6) / 5), to = (a, b) => [px + ((a - x) * c - (b - y) * sn) * k, py + ((a - x) * sn + (b - y) * c) * k], cam = () => q.setTransform(dpr * k * c, dpr * k * sn, -dpr * k * sn, dpr * k * c, dpr * (px - (x * c - y * sn) * k), dpr * (py - (x * sn + y * c) * k)), flat = () => q.setTransform(dpr, 0, 0, dpr, 0, 0);
    flat(); q.fillStyle = PAPER; q.fillRect(0, 0, w, h); if (!wide && kEnd < 1) { /* the paper of the cover, the ground a little lighter */ }
    // ground: 250 metres on each side
    const reach = Math.hypot(w, h) / k * (g.t === 'w' ? .62 : .8) + 300, i0 = Math.max(0, Math.floor((s - reach) / W.step)), i1 = Math.min(N - 1, Math.ceil((s + reach) / W.step)); cam(); q.lineJoin = q.lineCap = 'round'; const part = new Path2D(); if (kEnd < .9) { for (let i = i0; i <= i1; i++) { if (i === i0) { part.moveTo(X[i], Y[i]); } else { part.lineTo(X[i], Y[i]); } } q.strokeStyle = LAND; q.lineWidth = 500; q.globalAlpha = 1; if (ground < 1) { q.strokeStyle = mixed(ground); } q.stroke(part); if (Math.abs(s - W.brk) < reach + 800) { q.fillStyle = ground < 1 ? mixed(ground) : LAND; q.fill(townP); } }
    const b0 = Math.max(0, Math.floor((s - reach) / BIN)), b1 = Math.min(Math.floor(W.len / BIN), Math.floor((s + reach) / BIN)), bins = []; if (near > .02 || kEnd < .5) { for (let b = b0; b <= b1; b++) { const p = piece(Math.floor(b / BINS)); if (p && p.b[b % BINS]) { bins.push(p.b[b % BINS]); } } }
    if (g.t === 'w') { piece(Math.floor(s / LEN) + 1); piece(Math.floor(s / LEN) - 1); }
    if (Math.abs(s - W.brk) < 9000 && !old) { old = new Image(); old.onload = ask; old.src = ROOT + 'portomarin-1952.webp'; }
    const A = near; if (A > .01) {
      q.globalAlpha = A * today; q.strokeStyle = PLOT; q.lineWidth = Math.max(.9 / k, .9); bins.forEach((b) => q.stroke(b.l)); q.globalAlpha = A * today; q.strokeStyle = WATER; q.lineWidth = 1.6 / k; bins.forEach((b) => q.stroke(b.s));
    }
    if (was > .01 && old && old.complete && old.naturalWidth) { const [ox, oy, D] = [W.old[0] / 2, -W.old[1] / 2, W.old[2] / 2]; q.globalAlpha = was; q.globalCompositeOperation = 'multiply'; q.drawImage(old, ox, oy, D, D); q.globalCompositeOperation = 'source-over'; }
    if (Math.abs(s - W.brk) < reach + 2200 && kEnd < .5 && flood > .001) {   // the lake grows from the bed of the old river
      const lw = 460; q.save(); q.clip(lake, 'evenodd'); q.globalAlpha = was > .01 && g.t === 'p' ? mix(.9, .8, flood) : was ? .8 : .92; q.strokeStyle = q.fillStyle = WATER; if (flood > .995) { q.fill(lake, 'evenodd'); } else { q.lineWidth = lw * 2 * flood; q.lineJoin = 'round'; q.stroke(river()); } q.restore(); q.globalAlpha = 1;
    }
    if (A > .01) { q.globalAlpha = A * today; q.fillStyle = LATER; bins.forEach((b) => q.fill(b.g, 'evenodd')); q.fillStyle = INK; bins.forEach((b) => q.fill(b.b, 'evenodd')); }
    // the way: black ahead, as in the book, and red behind
    if (A > .01 && g.t !== 'e') { q.globalAlpha = A; q.strokeStyle = INK; q.lineWidth = 1.4 / k; q.setLineDash([1 / k, 5 / k]); q.stroke(vars_); q.setLineDash([]); }
    if (kEnd < .5 && g.t !== 'e') {
      const a = new Path2D(), n = Math.floor(s / W.step); a.moveTo(at(X, s), at(Y, s)); for (let i = n + 1; i <= i1; i++) { a.lineTo(X[i], Y[i]); } q.globalAlpha = 1; q.lineCap = 'butt'; q.strokeStyle = LAND; q.lineWidth = 7 / k; q.stroke(a); q.strokeStyle = INK; q.lineWidth = 3 / k; q.stroke(a); q.lineCap = 'round';
      const b = new Path2D(); for (let i = i0; i <= n; i++) { if (i === i0) { b.moveTo(X[i], Y[i]); } else { b.lineTo(X[i], Y[i]); } } b.lineTo(at(X, s), at(Y, s)); q.strokeStyle = LAND; q.lineWidth = 9 / k; q.stroke(b); q.strokeStyle = RED; q.lineWidth = 5 / k; q.stroke(b);
    } else { q.globalAlpha = 1; q.strokeStyle = PAPER; q.lineWidth = 8 / k; q.stroke(wayAll); q.strokeStyle = RED; q.lineWidth = mix(5, 4, kEnd) / k; q.stroke(wayAll); }
    flat(); q.globalAlpha = 1;
    // kilometres left, as round stones on the way
    if (A > .3 && g.t !== 'e') { const m0 = Math.ceil((W.len - s - reach) / 1000), m1 = Math.floor((W.len - s + reach) / 1000); for (let m = Math.max(1, m0); m <= m1; m++) { const v = W.len - m * 1000; if (v < 0) { continue; } const [a, b] = to(at(X, v), at(Y, v)); if (a < -20 || a > w + 20 || b < -20 || b > h + 20) { continue; } q.beginPath(); q.arc(a, b, 14, 0, 7); q.fillStyle = v <= s ? RED : LAND; q.fill(); q.lineWidth = 1.2; q.strokeStyle = v <= s ? RED : INK; q.stroke(); text(m, a, b + .5, FONT(m > 99 ? 13 : 15, 'b'), v <= s ? LAND : INK); } }
    if (A > .3 && kEnd < .4) {
      q.globalAlpha = g.t === 'p' ? 1 : A; const kept = []; for (const n of ranked) {
        if (!n.ok || n.off || Math.abs(n.s - s) > reach) { n.v = undefined; continue; } if (g.t === 'p' && S.f > .08 && S.f < .92 && n.n !== 'Portomarín') { continue; } if (g.t === 'p' && S.f > .1 && today < .5) { continue; }
        const [a, b] = to(n.x, n.y); if (a < -40 || a > w + 40) { n.v = undefined; continue; } if (n.k === 'c' || n.k === 'C') { q.lineWidth = 4.5; q.strokeStyle = LAND; q.lineCap = 'butt'; const X_ = () => { q.beginPath(); q.moveTo(a - 5, b - 2); q.lineTo(a + 5, b - 2); q.moveTo(a, b - 7); q.lineTo(a, b + 7); q.stroke(); }; X_(); q.lineWidth = 1.8; q.strokeStyle = INK; X_(); }
        const up = g.t === 'p' ? ease(S.f / .1) * (1 - ease((S.f - .9) / .1)) : 0, e = Math.max(n.w / 2 + 6, Math.min(LIM - n.w / 2 - 6, a + mix(n.dx, 0, up))); const y1 = b + mix(n.dy, -360 * k - n.z * .6, up), hit = kept.some((o) => Math.abs(o[0] - e) < o[2] + n.w / 2 + 3 && Math.abs(o[1] - y1) < o[3] + n.z * .42); if (!hit) { kept.push([e, y1, n.w / 2, n.z * .42]); }   // two names never one over the other: the smaller one fades while they pass
        const was1 = n.v === undefined ? +!hit : n.v; n.v = was1 + (+!hit - was1) * .3; if (Math.abs(n.v - +!hit) < .03) { n.v = +!hit; } else { ask(); } if (n.v > 0) { const ga = q.globalAlpha; q.globalAlpha = ga * n.v; text(n.n, e, y1, FONT(n.z, n.f), n.k === 'r' ? '#28505c' : INK, LAND); q.globalAlpha = ga; }
      } q.globalAlpha = 1;
    }
    for (const c of stops) {
      if (c.s === undefined && !c.busy && Math.abs(s - c.from) < 9000 && g.t === 'w') { settle(c); }
      const [x1, y1] = c.s === undefined || g.t !== 'w' ? [0, -1e4] : to(at(X, c.s), at(Y, c.s)), v = y1 > -160 && y1 < h + 160 && Math.abs(x1 - w / 2) < w / 2 + 40;
      if (v) { c.a.style.transform = `translate(${Math.round(c.x - c.a.offsetWidth / 2)}px,${(y1 - c.a.offsetHeight / 2).toFixed(1)}px)`; if (y1 > 60 && y1 < h - 60) { tell('shelf'); } } if (v !== c.on) { c.on = v; c.a.classList.toggle('on', v); }
    }
    if (kEnd > .55) { towns(to, (kEnd - .55) / .45); }
    // who walks
    const [a, b] = to(at(X, s), at(Y, s)); q.beginPath(); q.arc(a, b, 9, 0, 7); q.fillStyle = LAND; q.fill(); q.beginPath(); q.arc(a, b, 6.2, 0, 7); q.fillStyle = RED; q.fill();
    // words of the page
    const left = Math.max(0, W.len - s) / 1000, num = left.toFixed(1).replace('.', T.dot); if ($('left').textContent !== num) { $('left').textContent = num; } if (cap !== capt) { capt = cap; if (cap) { $('cap').textContent = cap; } $('cap').classList.toggle('on', !!cap); }
    const f = s / W.len; $('dot').style.top = f * 100 + '%'; $('done').style.height = f * 100 + '%'; stage.classList.toggle('end', kEnd > .3 || g.t === 'p' && S.f > .03 && S.f < .97); stage.classList.toggle('go', shown > 40); if (s > 1000) { tell('play'); } if (s >= W.len - 5) { tell('win'); }
  }
  let river_ = null; function river() { if (river_) { return river_; } river_ = new Path2D(); (W.river || []).forEach((v) => line(v, river_)); return river_; }
  let whole_ = null, wholeAt = ''; function whole() {   // the whole way on the screen: from top to bottom on a phone, from right to left (north above) on a wide screen
    if (wholeAt === w + 'x' + h) { return whole_; } wholeAt = w + 'x' + h; const dx = X[N - 1] - X[0], dy = Y[N - 1] - Y[0], th = wide ? 0 : Math.PI / 2 - Math.atan2(dy, dx), c = Math.cos(th), s = Math.sin(th); let a = 1e9, b = -1e9, d = 1e9, e = -1e9; for (let i = 0; i < N; i += 4) { const u = X[i] * c - Y[i] * s, v = X[i] * s + Y[i] * c; a = Math.min(a, u); b = Math.max(b, u); d = Math.min(d, v); e = Math.max(e, v); }
    const k = wide ? Math.min((w - 300) / (b - a), (h - 300) / (e - d)) : Math.min((w - 190) / (b - a), (h - 210) / (e - d)), u = (a + b) / 2, v = (d + e) / 2; whole_ = { k, th: near2(th, TH[N - 1]), x: u * c + v * s, y: -u * s + v * c, px: w / 2, py: wide ? h * .48 : h * .5 }; return whole_;
  }
  const near2 = (t, r) => { while (t - r > Math.PI) { t -= 2 * Math.PI; } while (t - r < -Math.PI) { t += 2 * Math.PI; } return t; };
  function towns(to, al) { q.globalAlpha = Math.min(1, al * 1.4); T.towns.forEach(([n, s], i) => { const [a, b] = to(at(X, s), at(Y, s)), v = Math.round((W.len - s) / 1000); q.beginPath(); q.arc(a, b, 5, 0, 7); q.fillStyle = INK; q.fill(); if (wide) { const up = i % 2 ? 1 : -1; text(n, a, b + up * 30, FONT(19, 'b'), INK, PAPER); if (v) { text(v + ' km', a, b + up * 52, FONT(15), INK, PAPER); } } else { text(n, a + 16, b - (v ? 8 : 0), FONT(18, 'b'), INK, PAPER, 'left'); if (v) { text(v + ' km', a + 16, b + 11, FONT(14), INK, PAPER, 'left'); } } }); q.globalAlpha = 1; }

  // ---- going to a place by its name (#ferreiros), and the first steps that go by themselves so that the finger knows
  function jump() { const n = decodeURIComponent(location.hash.slice(1)), t = n && T.at[n]; if (t === undefined || t === '') { return false; } scrollTo({ top: walk.offsetTop + yOf(t), behavior: 'instant' }); shown = null; ask(); return true; }
  document.addEventListener('click', (e) => { const a = e.target.closest && e.target.closest('a[href^="#"]'); if (!a || !W) { return; } const n = a.getAttribute('href').slice(1); if (T.at[n] === undefined) { return; } e.preventDefault(); history.replaceState(null, '', '#' + n); jump(); });
  function hint() { if (CALM || scrollY > 30 || location.hash) { return; } let t0 = 0, stop = false; const end = () => { stop = true; }; ['touchstart', 'wheel', 'keydown'].forEach((e) => addEventListener(e, end, { once: true, passive: true })); const go = (t) => { t0 = t0 || t; const u = (t - t0 - 900) / 3200; if (stop) { return; } drift = 150 * ease(u); ask(); if (u < 1) { requestAnimationFrame(go); } }; requestAnimationFrame(go); }
  try { history.scrollRestoration = 'manual'; } catch (e) { /* old browser */ }
  addEventListener('pagehide', () => { if (W) { try { const m = document.querySelector('main').offsetTop; sessionStorage.setItem('camino', JSON.stringify({ b: scrollY - m, f: Math.min(1, (scrollY - walk.offsetTop) / total) })); } catch (e) { /* closed store */ } } });
  addEventListener('scroll', ask, { passive: true }); addEventListener('hashchange', jump); let rs = 0; addEventListener('resize', () => { if (W && (stage.clientWidth !== w || Math.abs(stage.clientHeight - h) > 4)) { clearTimeout(rs); rs = setTimeout(size, 60); } });
  Promise.all([fetch(ROOT + 'd/way.json').then((r) => r.json()), document.fonts ? Promise.race([Promise.all([document.fonts.load('700 20px "Old Standard"'), document.fonts.load('italic 400 20px "Old Standard"'), document.fonts.load('400 20px "Old Standard"')]), new Promise((r) => setTimeout(r, 1500))]) : 0]).then(([d]) => start(d));
  window.CAMINO = { go: (s) => scrollTo(0, walk.offsetTop + yOf(s)), at: (y) => where(y), get seg() { return seg; }, get h() { return h; }, get top() { return walk.offsetTop; }, draw: (S) => draw(S), pieces, labels: () => labels, stops, get lim() { return LIM; }, geo: { x: (s) => at(X, s), y: (s) => at(Y, s), cam: (s) => { const th = at(TH, s), c = Math.cos(th), i = Math.sin(th), a = at(CX, s), b = at(CY, s); return (x, y) => [midX + ((x - a) * c - (y - b) * i) * K, ay + ((x - a) * i + (y - b) * c) * K]; } }, time: (n) => { const t = performance.now(); for (let i = 0; i < n; i++) { draw(where(scrollY - walk.offsetTop + i)); } return (performance.now() - t) / n; } };
})();
