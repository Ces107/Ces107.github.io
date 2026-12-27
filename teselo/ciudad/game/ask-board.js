/* Teselo 1.9.0 L8 F1: the board alone, played with a finger, for a page that is not the game: the web page of «¿Lo ganas tú?» (/r/ayuda), the street
 * of two phones (/r/dos), the replay inside the game and the picture that is sent. It looks as the game's own (the tiles, wells and pieces that ride
 * on them are ui.js's recipes) and knows no rule: it paints the game it is given and hands it the moves.
 *   TzAskBoard.art({ pics: { ice: url... }, paths: { key: svg path... }, tiles: [seven colours, the player's skin] })   the pictures of what rides on a tile. Without them: plain shapes, never an error
 *   TzAskBoard.can(game)               every thing on this board has a look here
 *   TzAskBoard.paint(g, game, L)       the board at L { bx, by, cell, dpr } (and its tray in L.slots), still
 *   TzAskBoard.ready()                 a promise: the pictures are here (or will not come)
 *   TzAskBoard.piece(g, piece, cx, cy, w, h, dpr)   one piece, as it lies in a place of the tray
 *   TzAskBoard.mount(el, o) -> b       o: { game, slots: 3 | 4, reduced, onMove(res, i, r, c), onBad(i), onOut(i, x, y) -> true = taken, onDrag(i, x, y) / onDrag(-1),
 *                                           off(i, -1 | 0 | 1) -> true: the finger is over the left / right edge of the board and the piece is not for it }
 *     game = { board: 64 numbers (-1 empty), tray: [{ cells, color, used } | null], canPlace(cells, r, c) or core.js's canPlace(i, r, c), place(i, r, c) -> res | null }
 *     b.set(game)  b.draw()  b.block(on)  b.resize()  b.stop()  b.busy()  b.slot(i) -> { x, y, w, h } on the page
 *     b.play(i, r, c, ms) -> promise of res: the piece flies there by itself, in ms at most      b.clear({ rows, cols, cells: [{ i, color }] }, at)   at: performance.now() of its start
 * ONE FINGER HOLDS ONE PIECE. pointercancel, a hidden page, a lost focus and block(true) put it back in its place. */
(function (root) {
  'use strict';
  const N = 8, STONE = 7, WALL = 8, FACTORY = 9, LOCK = 10;
  let TILES = ['#1fa99a', '#5590f0', '#eb9600', '#ef7444', '#9873ee', '#ec5a92', '#5aae3c'];   // the skin of a new player (config.js 'vivid')
  const ROCK = '#8b95a3', BOARD = '#2a5566', WELL = '#214554', WOOD = '#b8864c';
  const MC = { ice: '#cdeefa', iceEdge: '#6fb8dd', vine: '#4c9f4f', bomb: '#343a46', hot: '#e0533d', fuse: '#6b7280', clock: '#f0b429', clockBg: '#3b6fb5', bolt: '#ffd23f',
    wall: '#a39484', factory: '#8a94a3', chain: '#6e7480', mosaic: '#e0a82e', pad: '#b07a2a', key: '#f5c542', balloon: '#ec4f5e', spin: '#5d6f8c' };
  const OVER = ['ice', 'vine', 'bomb', 'clock', 'bolt', 'key', 'balloon'];
  const POP = 230, LAND = 170, FLY = 420, BACK = 190;
  const art = { pics: {}, paths: {}, img: {} }, sprites = new Map();
  const doc = () => root.document;
  const clampN = (v, a, b) => Math.max(a, Math.min(b, v));
  const ease = (k) => 1 - Math.pow(1 - clampN(k, 0, 1), 3);

  // ================ paint ================
  const hexOf = (h) => Number.parseInt(h.slice(1), 16);
  function shade(hex, amt) {
    const n = hexOf(hex), t = amt < 0 ? 0 : 255, p = Math.abs(amt), f = (v) => Math.round(v + (t - v) * p);
    return '#' + ((1 << 24) | (f(n >> 16) << 16) | (f((n >> 8) & 255) << 8) | f(n & 255)).toString(16).slice(1);
  }
  const rgba = (hex, a) => { const n = hexOf(hex); return 'rgba(' + (n >> 16) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')'; };
  function rr(g, x, y, w, h, r) {
    g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  }
  function fade(g, x0, y0, x1, y1, stops) { const l = g.createLinearGradient(x0, y0, x1, y1); stops.forEach((s) => l.addColorStop(s[0], s[1])); return l; }
  // one small picture per look and size, kept
  function kept(key, px, make) {
    let c = sprites.get(key);
    if (c) return c;
    if (sprites.size > 400) sprites.clear();
    c = doc().createElement('canvas');
    c.width = c.height = Math.max(2, px);
    make(c.getContext('2d'), c.width);
    sprites.set(key, c);
    return c;
  }
  function tileSprite(color, size, dpr, stone) {
    return kept('t' + color + size.toFixed(1) + '@' + dpr, Math.round(size * dpr), (g, px) => {
      const i = px * 0.035, w = px - i * 2, r = px * 0.23, lip = px * 0.11;
      g.fillStyle = 'rgba(0,14,22,0.42)'; rr(g, i, i + px * 0.035, w, w, r); g.fill();
      g.fillStyle = shade(color, stone ? -0.3 : -0.36); rr(g, i, i, w, w, r); g.fill();
      if (stone) g.fillStyle = fade(g, 0, i, 0, i + w - lip, [[0, shade(color, 0.08)], [0.55, color], [1, shade(color, -0.05)]]);
      else {
        const f = g.createRadialGradient(px * 0.5, px * 0.3, 0, px * 0.5, px * 0.3, px * 0.78);
        f.addColorStop(0, shade(color, 0.42)); f.addColorStop(0.62, color); f.addColorStop(1, shade(color, -0.2)); g.fillStyle = f;
      }
      rr(g, i, i, w, w - lip, r); g.fill();
      if (!stone) {
        g.save(); rr(g, i, i, w, w - lip, r); g.clip();
        g.fillStyle = fade(g, 0, i + (w - lip) * 0.6, 0, i + w - lip, [[0, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,0.2)']]); g.fillRect(0, 0, px, px);
        g.restore();
      }
      g.strokeStyle = fade(g, 0, i, 0, i + w * 0.6, [[0, 'rgba(255,255,255,0.55)'], [1, 'rgba(255,255,255,0)']]); g.lineWidth = Math.max(1, px * 0.03);
      rr(g, i + px * 0.02, i + px * 0.02, w - px * 0.04, w - lip - px * 0.04, r * 0.9); g.stroke();
      if (stone) {
        [[0.3, 0.36, 0.07, -0.16], [0.62, 0.3, 0.05, -0.14], [0.46, 0.62, 0.06, -0.15], [0.72, 0.6, 0.04, -0.13], [0.24, 0.6, 0.03, 0.18], [0.56, 0.47, 0.025, 0.2]].forEach((d) => {
          g.fillStyle = shade(color, d[3]); g.beginPath(); g.arc(px * d[0], px * d[1], px * d[2], 0, 7); g.fill();
        });
        return;
      }
      g.fillStyle = fade(g, 0, i + px * 0.07, 0, i + px * 0.4, [[0, 'rgba(255,255,255,0.58)'], [1, 'rgba(255,255,255,0.04)']]); rr(g, i + px * 0.11, i + px * 0.07, w - px * 0.22, px * 0.27, px * 0.13); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.6)'; g.beginPath(); g.ellipse(i + px * 0.21, i + px * 0.18, px * 0.06, px * 0.038, -0.6, 0, 7); g.fill();
    });
  }
  function tile(g, L, v, x, y, k, size) {
    const color = typeof v === 'string' ? v : v === STONE ? ROCK : TILES[v] || TILES[0], s = size || L.cell, w = s * (k == null ? 1 : k);
    g.drawImage(tileSprite(color, s, L.dpr, v === STONE || typeof v === 'string'), x + (s - w) / 2, y + (s - w) / 2, w, w);
  }
  // the picture of what rides on a tile: the game's own, else its silhouette. false = neither
  function icon(g, L, key, cx, cy, size, fill, drop) {
    const im = art.img[key];
    if (im && im.complete && im.naturalWidth) { g.drawImage(im, cx - size / 2, cy - size / 2, size, size); return true; }
    if (!art.paths[key] || !root.Path2D) return false;
    const c = kept('i' + key + fill + size.toFixed(1) + '@' + L.dpr, Math.round(size * L.dpr), (q, px) => {
      const p = new root.Path2D(art.paths[key]);
      q.scale(px / 512, px / 512);
      if (drop) { q.save(); q.translate(0, 18); q.fillStyle = drop; q.fill(p); q.restore(); }
      q.fillStyle = fill; q.fill(p);
    });
    g.drawImage(c, cx - size / 2, cy - size / 2, size, size);
    return true;
  }
  function dot(g, cx, cy, r, fill) { g.fillStyle = fill; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill(); }
  function badge(g, L, x, y, n, bg) {
    const c = L.cell, r = c * 0.21, cx = x + c * 0.73, cy = y + c * 0.73;
    dot(g, cx, cy, r, bg); g.lineWidth = Math.max(1.2, c * 0.04); g.strokeStyle = '#fff'; g.stroke();
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '700 ' + Math.round(r * 1.35) + 'px "GK Fredoka", Fredoka, system-ui, sans-serif';
    g.fillText(String(n), cx, cy + r * 0.08);
  }
  function gem(g, x, y, c, k) {
    const s = c * 0.56 * (k == null ? 1 : k), cx = x + c / 2, cy = y + c / 2;
    const poly = (fill, p) => { g.beginPath(); p.forEach((q, i) => g[i ? 'lineTo' : 'moveTo'](cx + q[0] * s, cy + q[1] * s)); g.closePath(); g.fillStyle = fill; g.fill(); };
    g.fillStyle = 'rgba(140,225,245,0.28)'; g.beginPath(); g.ellipse(cx, cy + s * 0.08, s * 0.62, s * 0.5, 0, 0, 7); g.fill();
    poly('#3f9bb4', [[-0.5, -0.18], [-0.26, -0.45], [0.26, -0.45], [0.5, -0.18], [0, 0.5]]);
    g.strokeStyle = 'rgba(20,70,90,0.55)'; g.lineWidth = Math.max(1, s * 0.05); g.lineJoin = 'round'; g.stroke();
    poly('#66c3da', [[-0.5, -0.18], [-0.1, -0.18], [0, 0.5]]);
    poly('#9fe0ee', [[-0.5, -0.18], [-0.26, -0.45], [0.26, -0.45], [0.5, -0.18]]);
    poly('#d6f6fc', [[-0.16, -0.45], [0.16, -0.45], [0.08, -0.18], [-0.08, -0.18]]);
  }
  function block(g, L, game, v, i, x, y) {   // what does not move: a wall, a rock factory, a closed cell
    const c = L.cell, cx = x + c / 2, cy = y + c / 2, mx = game.mx || {};
    if (v === WALL) { tile(g, L, MC.wall, x, y); if (!icon(g, L, 'wall', cx, cy + c * 0.02, c * 0.74, '#6d5f52')) { g.fillStyle = '#6d5f52'; rr(g, x + c * 0.25, y + c * 0.3, c * 0.5, c * 0.4, 3); g.fill(); } return; }
    if (v === FACTORY) {
      tile(g, L, MC.factory, x, y);
      if (!icon(g, L, 'factory', cx, cy + c * 0.06, c * 0.74, '#3d434d')) { g.fillStyle = '#3d434d'; g.fillRect(x + c * 0.25, y + c * 0.35, c * 0.5, c * 0.35); }
      for (let k = 0; k < 2; k++) dot(g, x + c * (0.38 + k * 0.24), y + c * 0.2, c * 0.065, k < (mx.hp ? mx.hp[i] : 1) ? '#ffd166' : 'rgba(0,0,0,0.25)');
      return;
    }
    const pad = !!(mx.pad && mx.pad[i]);
    g.fillStyle = pad ? 'rgba(160,110,40,0.35)' : 'rgba(190,205,215,0.2)'; rr(g, x + c * 0.08, y + c * 0.08, c * 0.84, c * 0.84, c * 0.18); g.fill();
    if (icon(g, L, pad ? 'padlock' : 'chain', cx, cy, c * (pad ? 0.74 : 0.92), pad ? '#f0c26a' : '#c4ccd6', 'rgba(0,14,22,0.5)')) return;
    g.strokeStyle = pad ? MC.key : '#c4ccd6'; g.lineWidth = c * 0.08; g.beginPath(); g.moveTo(x + c * 0.24, y + c * 0.24); g.lineTo(x + c * 0.76, y + c * 0.76); g.moveTo(x + c * 0.76, y + c * 0.24); g.lineTo(x + c * 0.24, y + c * 0.76); g.stroke();
  }
  const RIDE = {
    ice(g, L, mx, i, x, y, c) {
      const n = mx.ice[i], ins = c * 0.07, w = c - ins * 2;
      g.fillStyle = rgba(MC.ice, n > 1 ? 0.78 : 0.55); rr(g, x + ins, y + ins, w, w, c * 0.2); g.fill();
      g.fillStyle = fade(g, x, y, x + c, y + c, [[0, 'rgba(255,255,255,0.75)'], [0.4, 'rgba(255,255,255,0.05)'], [0.62, 'rgba(255,255,255,0.35)'], [1, 'rgba(255,255,255,0)']]); g.fill();
      g.strokeStyle = rgba(MC.iceEdge, 0.9); g.lineWidth = Math.max(1.5, c * (n > 1 ? 0.07 : 0.045)); g.stroke();
      icon(g, L, 'ice', x + c / 2, y + c / 2, c * 0.62, '#ffffff', 'rgba(50,120,165,0.55)');
      if (n > 1) badge(g, L, x, y, n, '#2f7fae');
    },
    vine(g, L, mx, i, x, y, c) { if (!icon(g, L, 'vine', x + c / 2, y + c / 2, c, MC.vine, 'rgba(20,60,20,0.5)')) { g.strokeStyle = MC.vine; g.lineWidth = c * 0.09; g.beginPath(); g.arc(x + c / 2, y + c / 2, c * 0.3, 0, 5); g.stroke(); } },
    bomb(g, L, mx, i, x, y, c) { if (!icon(g, L, 'bomb', x + c * 0.44, y + c * 0.45, c * 0.82, MC.bomb, 'rgba(255,255,255,0.35)')) dot(g, x + c / 2, y + c / 2, c * 0.28, MC.bomb); badge(g, L, x, y, mx.bomb[i], mx.bomb[i] <= 3 ? MC.hot : MC.fuse); },
    clock(g, L, mx, i, x, y, c) { if (!icon(g, L, 'clock', x + c * 0.44, y + c * 0.46, c * 0.68, MC.clock, 'rgba(90,60,0,0.45)')) dot(g, x + c / 2, y + c / 2, c * 0.26, MC.clock); badge(g, L, x, y, mx.clock[i], MC.clockBg); },
    bolt(g, L, mx, i, x, y, c) { if (!icon(g, L, 'bolt', x + c / 2, y + c / 2, c * 0.8, MC.bolt, 'rgba(120,80,0,0.45)')) dot(g, x + c / 2, y + c / 2, c * 0.22, MC.bolt); },
    key(g, L, mx, i, x, y, c) { dot(g, x + c / 2, y + c / 2, c * 0.34, 'rgba(255,236,170,0.5)'); if (!icon(g, L, 'key', x + c / 2, y + c / 2, c * 0.74, MC.key, 'rgba(90,60,0,0.5)')) dot(g, x + c / 2, y + c / 2, c * 0.18, MC.key); },
    balloon(g, L, mx, i, x, y, c) { if (!icon(g, L, 'balloon', x + c / 2, y + c * 0.48, c * 0.9, MC.balloon, 'rgba(90,20,30,0.4)')) dot(g, x + c / 2, y + c * 0.44, c * 0.28, MC.balloon); }
  };
  const rides = (mx, i) => { for (const k of OVER) if (mx && mx[k] && mx[k][i]) return k; return ''; };
  function under(g, L, mx) {
    const c = L.cell;
    if (mx.belt) mx.belt.forEach((d, r) => {
      if (!d) return;
      const y = L.by + r * c;
      g.fillStyle = 'rgba(200,215,225,0.16)'; rr(g, L.bx + 1, y + c * 0.1, c * N - 2, c * 0.8, c * 0.22); g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = Math.max(2, c * 0.07); g.lineCap = g.lineJoin = 'round';
      for (let k = 0; k < N; k++) { const x = L.bx + (k + 0.5) * c, w = c * 0.13 * d; g.beginPath(); g.moveTo(x - w, y + c * 0.36); g.lineTo(x + w, y + c * 0.5); g.lineTo(x - w, y + c * 0.64); g.stroke(); }
    });
    for (let i = 0; i < N * N; i++) {
      const x = L.bx + (i % N) * c, y = L.by + Math.trunc(i / N) * c;
      if (mx.spin && mx.spin[i]) { g.fillStyle = 'rgba(160,190,240,0.22)'; rr(g, x + c * 0.03, y + c * 0.03, c * 1.94, c * 1.94, c * 0.28); g.fill(); }
      if (mx.mosaic && mx.mosaic[i] === 2) { g.fillStyle = rgba(MC.mosaic, 0.32); for (let k = 0; k < 9; k++) g.fillRect(x + c * (0.12 + (k % 3) * 0.27), y + c * (0.12 + Math.trunc(k / 3) * 0.27), c * 0.22, c * 0.22); }
    }
  }
  function over(g, L, game) {
    const mx = game.mx, c = L.cell;
    for (let i = 0; i < N * N; i++) {
      const x = L.bx + (i % N) * c, y = L.by + Math.trunc(i / N) * c, cx = x + c, cy = y + c;
      if (mx.mosaic && mx.mosaic[i] === 1) {
        g.lineWidth = Math.max(2, c * 0.085); g.strokeStyle = MC.mosaic; rr(g, x + c * 0.07, y + c * 0.07, c * 0.86, c * 0.86, c * 0.2); g.stroke();
        if (game.board[i] === -1) { g.beginPath(); g.moveTo(x + c * 0.5, y + c * 0.3); g.lineTo(x + c * 0.7, y + c * 0.5); g.lineTo(x + c * 0.5, y + c * 0.7); g.lineTo(x + c * 0.3, y + c * 0.5); g.closePath(); g.stroke(); }
      }
      if (mx.spin && mx.spin[i]) {
        g.strokeStyle = 'rgba(205,222,255,0.75)'; g.lineWidth = Math.max(2, c * 0.06); rr(g, x + c * 0.03, y + c * 0.03, c * 1.94, c * 1.94, c * 0.28); g.stroke();
        dot(g, cx, cy, c * 0.26, 'rgba(255,255,255,0.92)');
        if (!icon(g, L, 'rotate', cx, cy, c * 0.39, MC.spin)) { g.strokeStyle = MC.spin; g.lineWidth = c * 0.06; g.beginPath(); g.arc(cx, cy, c * 0.14, 0, 5); g.stroke(); }
      }
      if (mx.fog && mx.fog[i]) { g.fillStyle = 'rgba(236,240,245,0.97)'; rr(g, x + 1, y + 1, c - 2, c - 2, c * 0.24); g.fill(); icon(g, L, 'fog', x + c / 2, y + c / 2, c * 0.7, 'rgba(140,155,175,0.6)'); }
    }
  }
  // the wood, the deep board and its 64 wells: once for each size
  function stage(L) {
    const c = L.cell, bs = c * N, fr = Math.max(6, c * 0.26), w = bs + fr * 2 + 24;
    return kept('stage' + c.toFixed(2) + '@' + L.dpr, Math.ceil(w * L.dpr), (g) => {
      g.scale(L.dpr, L.dpr); g.translate(fr + 12, fr + 8);
      const R = c * 0.42;
      g.save(); g.shadowColor = 'rgba(20,40,50,0.38)'; g.shadowBlur = 12 * L.dpr; g.shadowOffsetY = 5 * L.dpr; g.fillStyle = shade(WOOD, -0.3); rr(g, -fr, -fr + 4, bs + fr * 2, bs + fr * 2, R); g.fill(); g.restore();
      g.fillStyle = fade(g, 0, -fr, 0, bs + fr, [[0, shade(WOOD, 0.16)], [0.5, WOOD], [1, shade(WOOD, -0.1)]]); rr(g, -fr, -fr, bs + fr * 2, bs + fr * 2, R); g.fill();
      g.strokeStyle = fade(g, 0, -fr, 0, bs * 0.5, [[0, 'rgba(255,255,255,0.6)'], [1, 'rgba(255,255,255,0)']]); g.lineWidth = 1.5; rr(g, -fr + 1, -fr + 1, bs + fr * 2 - 2, bs + fr * 2 - 2, R - 1); g.stroke();
      g.fillStyle = BOARD; rr(g, -3, -3, bs + 6, bs + 6, R * 0.6); g.fill();
      const ci = c * 0.055, cs = c - ci * 2, wr = c * 0.2, wt = Math.max(1.5, c * 0.045), wh = cs - Math.max(2, c * 0.05);
      for (let i = 0; i < N * N; i++) {
        const x = (i % N) * c + ci, y = Math.trunc(i / N) * c + ci;
        g.fillStyle = 'rgba(160,220,235,0.26)'; rr(g, x, y + 1, cs, cs, wr); g.fill();
        g.fillStyle = shade(WELL, -0.42); rr(g, x, y, cs, cs - 0.5, wr); g.fill();
        g.fillStyle = WELL; rr(g, x + 0.5, y + wt, cs - 1, wh, wr); g.fill();
        g.fillStyle = fade(g, 0, y + wt, 0, y + wt + wh, [[0, 'rgba(0,10,16,0.52)'], [0.38, 'rgba(0,0,0,0)'], [0.74, 'rgba(255,255,255,0)'], [1, 'rgba(150,215,230,0.2)']]); g.fill();
      }
    });
  }
  function size(cells) { let h = 0, w = 0; cells.forEach((q) => { h = Math.max(h, q[0] + 1); w = Math.max(w, q[1] + 1); }); return { h, w }; }
  function piece(g, L, p, cx, cy, c, alpha) {
    const d = size(p.cells), x = cx - d.w * c / 2, y = cy - d.h * c / 2;
    if (alpha != null) g.globalAlpha = alpha;
    p.cells.forEach((q) => tile(g, L, p.color, x + q[1] * c, y + q[0] * c, 1, c));
    g.globalAlpha = 1;
  }
  const small = (L, s, p) => { const d = size(p.cells); return Math.min(L.cell * 0.62, (s.w - 14) / d.w, (s.h - 14) / d.h); };
  // hide: cells painted by whoever calls (a clearing); lit: { cell: colour }, the lines a held piece would clear
  function cells(g, L, game, hide, lit) {
    const c = L.cell, mx = game.mx || null;
    const fr = Math.max(6, c * 0.26), st = stage(L);
    g.drawImage(st, L.bx - fr - 12, L.by - fr - 8, st.width / L.dpr, st.height / L.dpr);
    if (mx) under(g, L, mx);
    for (let i = 0; i < N * N; i++) {
      const v = game.board[i], x = L.bx + (i % N) * c, y = L.by + Math.trunc(i / N) * c;
      if (v === -1 || (hide && hide.has(i))) continue;
      if (v >= WALL) { block(g, L, game, v, i, x, y); continue; }
      tile(g, L, lit && lit[i] != null && v !== STONE ? lit[i] : v, x, y);
      if (game.gems && game.gems[i]) gem(g, x, y, c);
      const k = rides(mx, i);
      if (k) RIDE[k](g, L, mx, i, x, y, c);
    }
    if (mx) over(g, L, game);
  }
  function pads(g, L) {
    if (!L.slots || !L.slots.length) return;
    const a = L.slots[0], z = L.slots[L.slots.length - 1], x = a.x - 4, w = z.x + z.w - a.x + 8;
    g.fillStyle = shade(WOOD, -0.3); rr(g, x, a.y - 1, w, a.h + 5, 18); g.fill();
    g.fillStyle = shade(WOOD, 0.04); rr(g, x, a.y - 4, w, a.h + 5, 18); g.fill();
    g.fillStyle = BOARD; rr(g, x + 4, a.y, w - 8, a.h - 3, 14); g.fill();
    L.slots.forEach((s) => { g.fillStyle = 'rgba(8,30,40,0.3)'; rr(g, s.x + 5, s.y + 5, s.w - 10, s.h - 13, 11); g.fill(); });
  }
  function paint(g, game, L) {
    cells(g, L, game);
    pads(g, L);
    (L.slots || []).forEach((s, i) => { const p = game.tray[i]; if (p && !p.used) piece(g, L, p, s.x + s.w / 2, s.y + s.h / 2 - 2, small(L, s, p)); });
  }

  function setArt(o) {
    if (o && Array.isArray(o.tiles) && o.tiles.length === TILES.length && o.tiles.join() !== TILES.join()) { TILES = [...o.tiles]; sprites.clear(); }
    Object.assign(art.paths, (o && o.paths) || {});
    Object.entries((o && o.pics) || {}).forEach(([k, u]) => { if (!u || art.pics[k]) return; art.pics[k] = u; const im = new root.Image(); im.src = u; art.img[k] = im; });
  }
  function ready() {
    return Promise.all(Object.values(art.img).map((im) => (im.complete ? null : root.TzEnds.image(im.src, 3000, 'ask_art'))));
  }
  const can = (game) => !!game && !game.boss && game.board.every((v) => v <= LOCK);

  // ================ one's finger ================
  function mount(el, o) {
    const cv = doc().createElement('canvas'), g = cv.getContext('2d'), slots = o.slots === 4 ? 4 : 3, still = !!o.reduced;
    cv.style.cssText = 'display:block;width:100%;touch-action:none;-webkit-user-select:none;user-select:none';
    el.appendChild(cv);
    let game = o.game, L = null, hand = null, fx = [], back = null, blocked = false, flying = 0, raf = 0, over = false;
    const now = () => root.performance.now();
    // canPlace(cells, r, c), or core.js's Game, whose first is the tray's place
    const fits = (i, r, c) => { const p = game.tray[i]; return !!p && !p.used && (typeof game.anyFits === 'function' ? game.canPlace(i, r, c) : game.canPlace(p.cells, r, c)); };
    function resize() {
      const w = el.clientWidth || 320, dpr = Math.min(3, root.devicePixelRatio || 1);
      const room = o.height ? o.height() : 0, k = 0.26 * 2 + 0.2;   // the frame, in cells
      let cell = (w - 8) / (N + k);
      if (room) cell = Math.min(cell, room / (N + k + 2.75));
      cell = Math.max(24, Math.floor(cell * dpr) / dpr);
      const fr = Math.max(6, cell * 0.26), bs = cell * N, bx = Math.round((w - bs) / 2), by = Math.round(fr + 4), sw = (bs + fr * 2 - 8) / slots, sh = Math.min(sw, cell * 2.6), sy = by + bs + fr + 12;
      const hgt = Math.ceil(sy + sh + 8);
      L = { bx, by, cell, dpr, w, h: hgt, slots: Array.from({ length: slots }, (_, i) => ({ x: bx - fr + 4 + i * sw, y: sy, w: sw, h: sh })) };
      cv.width = Math.round(w * dpr); cv.height = Math.round(hgt * dpr); cv.style.height = hgt + 'px';
      letGo(false);
      paintNow();
    }
    function kick() { if (!raf && !over) raf = root.requestAnimationFrame(() => { raf = 0; paintNow(); }); }
    const at = (e) => { const b = cv.getBoundingClientRect(); return { x: (e.clientX - b.left) * (L.w / b.width), y: (e.clientY - b.top) * (L.h / b.height) }; };
    // where a held piece is drawn (its centre) and the cell it would go to
    function held(t) {
      const p = game.tray[hand.i], d = size(p.cells), k = still ? 1 : ease((t - hand.t0) / 120), up = hand.touch ? (d.h / 2 + 0.9) * L.cell * k : 0;
      return { p, d, x: hand.x, y: hand.y - up, c: L.cell * (0.62 + 0.38 * k) };
    }
    function aim() {
      if (!hand) return null;
      if (o.off && o.off(hand.i, hand.x < L.bx ? -1 : hand.x > L.bx + L.cell * N ? 1 : 0)) return null;   // over the edge it is no longer for this board
      const h = held(hand.t0 + 1000), x = (h.x - L.bx) / L.cell - h.d.w / 2, y = (h.y - L.by) / L.cell - h.d.h / 2;
      let best = null;
      for (let r = Math.floor(y); r <= Math.floor(y) + 1; r++) for (let c = Math.floor(x); c <= Math.floor(x) + 1; c++) {
        const far = Math.hypot(r - y, c - x);
        if (far < 0.95 && (!best || far < best.far) && fits(hand.i, r, c)) best = { r, c, far };
      }
      return best;
    }
    function lines(p, r, c) {   // the lines that would be full, for the light under a held piece
      const set = new Set(p.cells.map((q) => (r + q[0]) * N + c + q[1])), full = (i) => set.has(i) || (game.board[i] >= 0 && game.board[i] < WALL), lit = {};
      for (let k = 0; k < N; k++) {
        const row = [...Array(N).keys()].map((j) => k * N + j), col = [...Array(N).keys()].map((j) => j * N + k);
        [row, col].forEach((l) => { if (l.every(full)) l.forEach((i) => { lit[i] = p.color; }); });
      }
      return lit;
    }
    function paintNow() {
      if (over || !L) return;
      const t = now();
      fx = fx.filter((f) => t < f.t0 + f.ms);
      g.setTransform(L.dpr, 0, 0, L.dpr, 0, 0);
      g.clearRect(0, 0, L.w, L.h);
      const a = hand && hand.aim, p = hand && game.tray[hand.i], lit = a && p ? lines(p, a.r, a.c) : null, pops = fx.filter((f) => f.k === 'pop'), lands = fx.filter((f) => f.k === 'land');
      cells(g, L, game, lands.length ? new Set(lands.flatMap((f) => f.cells)) : null, lit);
      lands.forEach((f) => { const k = clampN((t - f.t0) / f.ms, 0, 1), s = 1 + 0.12 * Math.sin(k * Math.PI); f.cells.forEach((i) => { if (game.board[i] >= 0 && game.board[i] < WALL) tile(g, L, game.board[i], L.bx + (i % N) * L.cell, L.by + Math.trunc(i / N) * L.cell, s); }); });
      pops.forEach((f) => pop(f, t));
      if (a && p) {
        p.cells.forEach((q) => { const x = L.bx + (a.c + q[1]) * L.cell, y = L.by + (a.r + q[0]) * L.cell; g.globalAlpha = 0.5; tile(g, L, p.color, x, y); g.globalAlpha = 1; g.strokeStyle = 'rgba(255,255,255,0.75)'; g.lineWidth = 2; rr(g, x + 2, y + 2, L.cell - 4, L.cell - 4, L.cell * 0.2); g.stroke(); });
      }
      pads(g, L);
      const fly = fx.filter((f) => f.k === 'fly')[0];
      L.slots.forEach((s, i) => {
        const q = game.tray[i];
        if (!q || q.used || (hand && hand.i === i) || (back && back.i === i) || (fly && fly.i === i)) return;
        piece(g, L, q, s.x + s.w / 2, s.y + s.h / 2 - 2, small(L, s, q), blocked && !flying ? 0.55 : null);
      });
      if (back) {
        const k = still ? 1 : ease((t - back.t0) / BACK), q = game.tray[back.i], s = L.slots[back.i];
        if (k >= 1 || !q || q.used) { back = null; if (q && !q.used) piece(g, L, q, s.x + s.w / 2, s.y + s.h / 2 - 2, small(L, s, q)); } else piece(g, L, q, back.x + (s.x + s.w / 2 - back.x) * k, back.y + (s.y + s.h / 2 - 2 - back.y) * k, L.cell + (small(L, s, q) - L.cell) * k);
      }
      if (fly) {
        const k = clampN((t - fly.t0) / fly.ms, 0, 1), e = k * k * (3 - 2 * k), q = fly.p, d = size(q.cells), s = L.slots[fly.i], x0 = s.x + s.w / 2, y0 = s.y + s.h / 2 - 2, c0 = small(L, s, q);
        piece(g, L, q, x0 + (L.bx + (fly.c + d.w / 2) * L.cell - x0) * e, y0 + (L.by + (fly.r + d.h / 2) * L.cell - y0) * e, c0 + (L.cell - c0) * e);
      }
      if (hand && p) { const h = held(t); piece(g, L, h.p, h.x, h.y, h.c); if (t - hand.t0 < 130) kick(); }
      if (fx.length || back) kick();
    }
    function pop(f, t) {
      const q = Math.trunc(f.i / N), x = L.bx + (f.i % N) * L.cell, y = L.by + q * L.cell, k = clampN((t - f.t0 - f.wait) / POP, 0, 1), s = k < 0.25 ? 1 + k * 0.4 : 1.1 * (1 - (k - 0.25) / 0.75);
      if (game.board[f.i] !== -1 && k > 0) return;
      if (s > 0.03) { g.globalAlpha = 1 - k * 0.5; tile(g, L, f.color, x, y, s); if (f.gem) gem(g, x, y - k * L.cell * 0.5, L.cell, 1 + k * 0.3); g.globalAlpha = 1; }
    }
    // cells: [{ i, color, gem }]; each one a little after its neighbour, along its line
    function clear(x, atMs) {
      const t0 = Math.max(atMs || 0, now()), list = (x && x.cells) || [];
      if (!still) list.forEach((q) => { const wait = (Math.trunc(q.i / N) + (q.i % N)) * 12; fx.push({ k: 'pop', i: q.i, color: q.color == null || q.color < 0 ? 0 : q.color, gem: !!q.gem, t0, wait, ms: POP + wait }); });
      kick();
    }
    function done(res, i, r, c) {
      if (!res) return null;
      const p = res.cells || [];
      if (!still) fx.push({ k: 'land', cells: p.map((q) => (r + q[0]) * N + c + q[1]), t0: now(), ms: LAND });
      clear({ cells: res.cleared || [] });
      if (o.onMove) o.onMove(res, i, r, c);
      return res;
    }
    function letGo(fly) {
      if (!hand) return;
      const h = held(now());
      if (fly && !still) back = { i: hand.i, x: h.x, y: h.y, t0: now() };
      try { if (cv.hasPointerCapture(hand.id)) cv.releasePointerCapture(hand.id); } catch (e) { /* it has gone already */ }
      hand = null;
      if (o.onDrag) o.onDrag(-1);
      kick();
    }
    function down(e) {
      if (blocked || flying || over || (e.pointerType === 'mouse' && e.button)) return;
      if (hand) { if (e.isPrimary === false) return; letGo(true); }
      const q = at(e), i = L.slots.findIndex((s) => q.x >= s.x && q.x < s.x + s.w && q.y >= s.y - 8 && q.y < s.y + s.h + 10), p = i >= 0 && game.tray[i];
      if (!p || p.used) return;
      e.preventDefault();
      hand = { id: e.pointerId, i, x: q.x, y: q.y, t0: now(), touch: e.pointerType !== 'mouse', aim: null };
      back = null;
      try { cv.setPointerCapture(e.pointerId); } catch (x) { /* the window hears it too */ }
      if (o.onDrag) o.onDrag(i, e.clientX, e.clientY);
      kick();
    }
    function move(e) {
      if (!hand || e.pointerId !== hand.id) return;
      const q = at(e);
      hand.x = q.x; hand.y = q.y; hand.aim = aim();
      if (o.onDrag) o.onDrag(hand.i, e.clientX, e.clientY);
      kick();
    }
    function up(e) {
      if (!hand || e.pointerId !== hand.id) return;
      move(e);
      const { i, x, y, aim: a } = hand;
      if (a) { letGo(false); done(game.place(i, a.r, a.c), i, a.r, a.c); return; }
      const out = x < L.bx || x > L.bx + L.cell * N || y < L.by || y > L.by + L.cell * N;
      if (out && o.onOut && o.onOut(i, e.clientX, e.clientY)) { letGo(false); return; }
      letGo(true);
      if (!out && o.onBad) o.onBad(i);
    }
    const lost = (e) => { if (hand && (!e || e.pointerId == null || e.pointerId === hand.id)) letGo(true); };
    const hid = () => { if (doc().hidden) lost(); };
    const gone = () => lost(), sized = () => resize();
    cv.addEventListener('pointerdown', down);
    root.addEventListener('pointermove', move);
    root.addEventListener('pointerup', up);
    root.addEventListener('pointercancel', lost);
    root.addEventListener('blur', gone);
    root.addEventListener('resize', sized);
    doc().addEventListener('visibilitychange', hid);
    function play(i, r, c, quick) {
      letGo(false);
      const p = game.tray[i];
      if (!p || p.used || !fits(i, r, c)) return Promise.resolve(null);
      const ms = still ? 60 : quick ? Math.min(FLY, quick) : FLY;
      flying++;
      fx.push({ k: 'fly', i, r, c, p, t0: now(), ms: ms + 200 });
      kick();
      return new Promise((ok) => root.TzEnds.after(null, () => {
        flying--;
        fx = fx.filter((f) => f.k !== 'fly');
        ok(over ? null : done(game.place(i, r, c), i, r, c));
      }, 'ask_fly', ms));
    }
    function stop() {
      if (over) return;
      letGo(false);
      over = true;
      root.cancelAnimationFrame(raf);
      root.removeEventListener('pointermove', move);
      root.removeEventListener('pointerup', up);
      root.removeEventListener('pointercancel', lost);
      root.removeEventListener('blur', gone);
      root.removeEventListener('resize', sized);
      doc().removeEventListener('visibilitychange', hid);
      cv.remove();
    }
    resize();
    ready().then(() => { sprites.clear(); kick(); });
    return {
      canvas: cv, resize, stop, play, clear, draw: kick, set(x) { letGo(false); game = x; fx = []; back = null; kick(); },
      block(on) { blocked = !!on; if (blocked) letGo(true); kick(); }, busy: () => !!(hand || flying || fx.length),
      slot(i) { const b = cv.getBoundingClientRect(), s = L.slots[i]; return { x: b.left + s.x, y: b.top + s.y, w: s.w, h: s.h }; },
      cell(r, c) { const b = cv.getBoundingClientRect(); return { x: b.left + L.bx + (c + 0.5) * L.cell, y: b.top + L.by + (r + 0.5) * L.cell, w: L.cell }; }
    };
  }

  // one piece alone, as it lies in a place of the tray of w x h
  const lone = (g, p, cx, cy, w, h, dpr) => { const L = { cell: w * 0.45, dpr }; piece(g, L, p, cx, cy, small(L, { w, h }, p)); };

  const A = { art: setArt, ready, can, paint, piece: lone, mount };
  if (typeof module !== 'undefined' && module.exports) module.exports = A; else root.TzAskBoard = A;
})(typeof window !== 'undefined' ? window : globalThis);
