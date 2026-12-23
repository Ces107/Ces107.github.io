// Teselo 1.9.0 «Ciudad», the city in real light: the pictures of the houses nobody has dressed: four façades of two floors by three windows, their ground floor,
// and three roofs (clay tiles, broken glazed tile, terrace). The façades of the players' blocks are game/facades.js's (engine.js puts them beside these).
// M.light.face = { WALLS, GROUNDS, ROOFS, wall(n), ground(n), roof(n) -> [colour, mask] canvases }. mask: red = how much of the house's own colour it takes, green = glass.
(function () {
  'use strict';
  const M = window.M;
  if (!M) return;
  const LT = M.light = M.light || {}, S = 512;
  const rnd = (a, b) => { let h = Math.imul(a + 0x9e37, 0x85ebca6b) ^ Math.imul(b + 0x79b9, 0xc2b2ae35); h ^= h >>> 13; h = Math.imul(h, 0x27d4eb2f); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  function pair(size) {
    return [0, 1].map(() => { const c = document.createElement('canvas'); c.width = c.height = size; return c; });
  }
  // a pen on both pictures at once: box(x, y, w, h, colour, tint 0-1, glass 0-1)
  function pen(cs) {
    const g = cs[0].getContext('2d'), m = cs[1].getContext('2d');
    const P = {
      g, m,
      box(x, y, w, h, col, tint, glass) {
        g.fillStyle = col; g.fillRect(x, y, w, h);
        if (tint !== undefined) { m.fillStyle = 'rgb(' + Math.round(tint * 255) + ',' + Math.round((glass || 0) * 255) + ',0)'; m.fillRect(x, y, w, h); }
      },
      shade(x, y, w, h, a) { g.fillStyle = 'rgba(38,26,60,' + a + ')'; g.fillRect(x, y, w, h); },
      light(x, y, w, h, a) { g.fillStyle = 'rgba(255,255,255,' + a + ')'; g.fillRect(x, y, w, h); },
      path(f, col, tint, glass) {
        for (const [c, s] of [[g, col], [m, 'rgb(' + Math.round((tint || 0) * 255) + ',' + Math.round((glass || 0) * 255) + ',0)']]) { c.fillStyle = s; c.beginPath(); f(c); c.fill(); }
      },
      down(x, y, w, h, a) { const q = g.createLinearGradient(0, y, 0, y + h); q.addColorStop(0, 'rgba(38,26,60,' + a + ')'); q.addColorStop(1, 'rgba(38,26,60,0)'); g.fillStyle = q; g.fillRect(x, y, w, h); },
    };
    return P;
  }
  const CREAM = '#fff6e4', IRON = '#3b3148', GLASS = '#3c5578', GLASS2 = '#26395a';
  // plaster: white, takes the house's colour whole; a breath of stains so that it is never one flat tone
  function plaster(P, seed, n) {
    P.box(0, 0, S, S, '#ffffff', 1);
    for (let i = 0; i < (n || 46); i++) {
      const w = 40 + rnd(i, seed) * 130, h = 18 + rnd(i, seed + 1) * 70, x = rnd(i, seed + 2) * S, y = rnd(i, seed + 3) * S, dark = i % 3;
      for (const [u, v] of [[0, 0], [-S, 0], [0, -S], [-S, -S]]) {
        const q = P.g.createRadialGradient(x + u, y + v, 0, x + u, y + v, w);
        q.addColorStop(0, dark ? 'rgba(120,90,110,.05)' : 'rgba(255,255,255,.3)'); q.addColorStop(1, 'rgba(255,255,255,0)');
        P.g.fillStyle = q; P.g.save(); P.g.translate(0, (y + v) * (1 - h / w)); P.g.scale(1, h / w); P.g.fillRect(x + u - w, y + v - w, w * 2, w * 2); P.g.restore();
      }
    }
  }
  // the opening of a window: deep, dark at the top and at the left, two leaves with light bars and a shine
  function glass(P, x, y, w, h, bars) {
    P.box(x - 5, y - 5, w + 10, h + 10, CREAM, 0.18);
    P.shade(x - 5, y + h + 3, w + 10, 3, 0.25);
    P.box(x, y, w, h, GLASS, 0, 1);
    const q = P.g.createLinearGradient(x, y, x + w, y + h);
    q.addColorStop(0, '#5f7fa6'); q.addColorStop(0.42, GLASS); q.addColorStop(1, GLASS2);
    P.g.fillStyle = q; P.g.fillRect(x, y, w, h);
    P.g.fillStyle = 'rgba(235,246,255,.34)'; P.g.beginPath(); P.g.moveTo(x, y + h * 0.1); P.g.lineTo(x + w * 0.8, y + h * 0.1); P.g.lineTo(x, y + h * 0.62); P.g.fill();
    P.box(x + w / 2 - 4, y, 8, h, CREAM, 0.05, 0);
    for (const u of bars || [0.36]) P.box(x, y + h * u - 3, w, 6, CREAM, 0.05, 0);
    P.down(x, y, w, 30, 0.6); P.shade(x, y, 7, h, 0.4);
  }
  function rail(P, x, y, w, h) {   // an iron balcony on its slab
    P.shade(x + 5, y + h, w, 24, 0.2); P.down(x + 2, y + h + 10, w, 34, 0.24);
    P.box(x - 4, y + h - 3, w + 8, 14, CREAM, 0.2); P.shade(x - 4, y + h + 6, w + 8, 5, 0.22);
    P.g.fillStyle = 'rgba(59,49,72,.2)'; P.g.fillRect(x, y, w, h);
    P.box(x - 2, y - 3, w + 4, 7, IRON, 0, 0);
    for (let i = 0; i <= Math.round(w / 13); i++) P.box(x + i * (w - 4) / Math.round(w / 13), y, 4, h, IRON, 0, 0);
  }
  function pots(P, x, y, w, seed) {
    const n = Math.max(2, Math.round(w / 30));
    for (let i = 0; i < n; i++) {
      const u = x + (i + 0.5) * w / n, c = ['#ff5d6c', '#ffd35a', '#ff86b8', '#ffffff'][Math.floor(rnd(seed, i) * 4)];
      P.path((c2) => c2.arc(u, y - 4, 12, 0, 6.3), '#3f9150', 0, 0); P.path((c2) => c2.arc(u - 4, y - 8, 7, 0, 6.3), '#74c25c', 0, 0);
      for (let j = 0; j < 3; j++) P.path((c2) => c2.arc(u + (j - 1) * 7, y - 8 + (j % 2) * 5, 3.6, 0, 6.3), c, 0, 0);
    }
  }
  function band(P, y, h) { P.box(0, y, S, h, '#fffaf0', 0.45); P.light(0, y, S, 2, 0.7); P.shade(0, y + h - 2, S, 3, 0.2); P.down(0, y + h, S, 18, 0.2); }
  const CW = S / 3;
  const WALLS = [
    // plaster with shutters
    (P) => {
      plaster(P, 3);
      for (let r = 0; r < 2; r++) {
        for (let c = 0; c < 3; c++) {
          const w = 72, h = 132, x = c * CW + (CW - w) / 2, y = r * 256 + 60;
          for (const s of [-1, 1]) {
            const X = s < 0 ? x - 39 : x + w + 5;
            P.shade(X + 4, y + 2, 34, h + 6, 0.2); P.box(X, y - 4, 34, h + 8, '#4f8f86', 0.0); P.box(X + 4, y + 2, 26, h - 4, '#3f7d76', 0);
            for (let i = 0; i < 11; i++) P.light(X + 5, y + 6 + i * 11, 24, 3, 0.24);
          }
          glass(P, x, y, w, h);
          if ((c + r) % 3 === 1) { P.box(x - 14, y + h + 8, w + 28, 10, '#c87a52', 0); pots(P, x - 14, y + h + 8, w + 28, c + r * 5); } else { P.box(x - 14, y + h + 7, w + 28, 9, CREAM, 0.2); P.shade(x - 14, y + h + 16, w + 28, 5, 0.22); }
        }
        band(P, r * 256 + 6, 15);
      }
    },
    // tall windows with iron balconies
    (P) => {
      plaster(P, 9);
      for (let r = 0; r < 2; r++) {
        for (let c = 0; c < 3; c++) {
          const w = 80, h = 158, x = c * CW + (CW - w) / 2, y = r * 256 + 52;
          P.box(x - 18, y - 24, w + 36, 15, '#fffaf0', 0.25); P.shade(x - 18, y - 11, w + 36, 5, 0.25); P.box(x - 9, y - 10, w + 18, h + 12, '#fffaf0', 0.4);
          glass(P, x, y, w, h, [0.3, 0.74]);
          rail(P, x - 24, y + h - 58, w + 48, 60);
          if ((c * 2 + r) % 3 === 0) pots(P, x - 20, y + h - 58, w + 40, c + r * 7);
        }
        band(P, r * 256 + 3, 9);
      }
    },
    // brick, white stone round the windows, blinds half down
    (P) => {
      P.box(0, 0, S, S, '#f4e7e2', 1);
      for (let y = 0, j = 0; y < S; y += 10.667, j++) {
        for (let x = 0, i = 0; x < S; x += 32, i++) P.g.fillStyle = 'rgba(' + (rnd(i, j) < 0.5 ? '90,40,40' : '255,255,255') + ',' + (rnd(i, j + 60) * 0.16).toFixed(3) + ')', P.g.fillRect(x + (j % 2) * 16, y, 31, 9.6);
        P.shade(0, y + 9.4, S, 1.6, 0.14);
      }
      for (let r = 0; r < 2; r++) {
        for (let c = 0; c < 3; c++) {
          const w = 98, h = 120, x = c * CW + (CW - w) / 2, y = r * 256 + 68, roll = 18 + Math.floor(rnd(c, r + 4) * 3) * 18;
          P.box(x - 9, y - 16, w + 18, h + 30, '#fffaf0', 0.2); P.shade(x - 14, y + h + 14, w + 28, 5, 0.25);
          glass(P, x, y, w, h, []);
          P.box(x, y, w, roll, '#f1e6d2', 0.05, 0); for (let i = 0; i < roll; i += 6) P.shade(x, y + i, w, 1.6, 0.16);
          P.down(x, y + roll, w, 14, 0.5);
        }
        P.box(0, r * 256 + 4, S, 20, '#fffaf0', 0.2); P.shade(0, r * 256 + 22, S, 4, 0.22);
      }
    },
    // round arches, cloth awnings
    (P) => {
      plaster(P, 21);
      for (let r = 0; r < 2; r++) {
        for (let c = 0; c < 3; c++) {
          const w = 84, h = 140, x = c * CW + (CW - w) / 2, y = r * 256 + 66, arch = (e) => (q) => { q.moveTo(x - e, y + h + e / 2); q.lineTo(x - e, y + 24); q.arc(x + w / 2, y + 24, w / 2 + e, Math.PI, 0); q.lineTo(x + w + e, y + h + e / 2); };
          P.path(arch(11), '#fffaf0', 0.35); P.path(arch(4), '#e5d6c4', 0.4);
          P.path(arch(0), GLASS, 0, 1);
          P.g.save(); P.g.beginPath(); arch(0)(P.g); P.g.clip();
          const q = P.g.createLinearGradient(x, y - 10, x + w, y + h); q.addColorStop(0, '#86a6c9'); q.addColorStop(0.5, GLASS); q.addColorStop(1, GLASS2); P.g.fillStyle = q; P.g.fillRect(x, y - 20, w, h + 20);
          P.shade(x, y - 20, 8, h + 20, 0.4); P.g.restore();
          P.box(x + w / 2 - 4, y - 10, 8, h + 10, CREAM, 0.05, 0); P.box(x, y + 26, w, 6, CREAM, 0.05, 0);
          if ((c + r * 2) % 4 === 1) {
            const cl = r ? '#ffb938' : '#ef5b4c';
            P.shade(x - 8, y + 40, w + 22, 14, 0.25);
            for (let i = 0; i < 7; i++) P.box(x - 12 + i * (w + 24) / 7, y - 14, (w + 24) / 7 + 0.5, 56, i % 2 ? '#fff8ea' : cl, 0, 0);
            P.down(x - 12, y - 14, w + 24, 56, 0.18);
          }
          P.box(x - 18, y + h + 6, w + 36, 10, '#fffaf0', 0.3); P.shade(x - 18, y + h + 16, w + 36, 5, 0.24);
        }
        band(P, r * 256 + 4, 12);
      }
    },
  ];
  // a stone foot along every ground floor
  function foot(P) { P.box(0, S - 62, S, 62, '#efe3d2', 0.3); P.light(0, S - 62, S, 5, 0.6); for (let x = 0; x < S; x += 85.33) P.shade(x, S - 58, 3, 58, 0.12); P.down(0, 0, S, 60, 0.28); }
  const GROUNDS = [
    // homes: a tall door and two windows with bars
    (P) => {
      P.box(0, 0, S, S, '#fbf1e2', 0.72);
      for (let y = 0, j = 0; y < S - 62; y += 64, j++) { P.shade(0, y, S, 4, 0.13); for (let x = (j % 2) * 42; x < S; x += 85.33) P.shade(x, y, 3, 64, 0.08); }
      foot(P);
      for (const c of [0, 2]) {
        const x = c * CW + 48, w = 76;
        glass(P, x, 118, w, 260, [0.3]);
        for (let i = 0; i < 5; i++) P.box(x + 6 + i * 15, 114, 5, 268, IRON, 0, 0);
        P.box(x - 14, 386, w + 28, 16, CREAM, 0.15);
      }
      P.path((q) => { q.moveTo(178, S); q.lineTo(178, 150); q.arc(256, 150, 78, Math.PI, 0); q.lineTo(334, S); }, '#fffaf0', 0.2);
      P.path((q) => { q.moveTo(194, S); q.lineTo(194, 156); q.arc(256, 156, 62, Math.PI, 0); q.lineTo(318, S); }, '#8d5836', 0);
      P.path((q) => { q.arc(256, 156, 50, Math.PI, 0); }, '#ffe3a0', 0, 1);
      P.box(253, 160, 6, S - 160, '#5e3823', 0); for (const x of [208, 270]) for (const y of [196, 340]) { P.box(x, y, 36, 118, '#a56c45', 0); P.shade(x, y, 36, 5, 0.3); }
      P.down(194, 150, 124, 60, 0.3);
    },
  ];
  const R = 256;
  const ROOFS = [
    // clay tiles: rows of half pipes, each tile of a slightly other clay
    (P) => {
      P.box(0, 0, R, R, '#ffffff', 1);
      const n = 8, w = R / n, rows = 8, h = R / rows;
      for (let i = 0; i < n; i++) for (let j = 0; j < rows; j++) {
        const v = rnd(i, j), q = P.g.createLinearGradient(i * w, 0, (i + 1) * w, 0);
        q.addColorStop(0, 'rgba(70,24,30,.5)'); q.addColorStop(0.2, 'rgba(90,30,30,.12)'); q.addColorStop(0.5, 'rgba(255,250,230,.42)'); q.addColorStop(0.82, 'rgba(90,30,30,.14)'); q.addColorStop(1, 'rgba(70,24,30,.5)');
        P.g.fillStyle = v < 0.5 ? 'rgba(120,50,40,' + ((0.5 - v) * 0.36).toFixed(3) + ')' : 'rgba(255,225,170,' + ((v - 0.5) * 0.5).toFixed(3) + ')'; P.g.fillRect(i * w, j * h, w, h);
        P.g.fillStyle = q; P.g.fillRect(i * w, j * h, w, h);
        P.down(i * w, j * h, w, 11, 0.42);
      }
    },
    // broken glazed tile, pale joints
    (P) => {
      P.box(0, 0, R, R, '#fbeee0', 0.62);
      const n = 9, c = R / n, pt = (i, j) => [((i + 0.2 + 0.6 * rnd((i + n) % n, (j + n) % n)) * c), ((j + 0.2 + 0.6 * rnd((i + n) % n, (j + n) % n + 40)) * c)];
      for (let i = -1; i <= n; i++) for (let j = -1; j <= n; j++) {
        const a = pt(i, j), b = pt(i + 1, j), d = pt(i + 1, j + 1), e = pt(i, j + 1), mx = (a[0] + b[0] + d[0] + e[0]) / 4, my = (a[1] + b[1] + d[1] + e[1]) / 4, u = 0.9, v = rnd((i + n) % n, (j + n) % n + 90);
        const to = (p) => [mx + (p[0] - mx) * u, my + (p[1] - my) * u], g = Math.round(196 + 59 * v);
        P.path((q) => { for (const p of [a, b, d, e]) q.lineTo(...to(p)); }, v > 0.955 ? '#fffdf6' : 'rgb(' + g + ',' + g + ',' + g + ')', v > 0.955 ? 0.4 : 1, 0.0);
      }
    },
    // a terrace: large square paving
    (P) => {
      P.box(0, 0, R, R, '#ffffff', 1);
      for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) { const c = R / 6, v = rnd(i + 3, j); P.g.fillStyle = v < 0.5 ? 'rgba(100,60,60,' + (v * 0.42).toFixed(3) + ')' : 'rgba(255,255,255,.3)'; P.g.fillRect(i * c, j * c, c, c); P.shade(i * c, j * c, c, 2.4, 0.3); P.shade(i * c, j * c, 2.4, c, 0.3); }
    },
  ];
  const make = (list, size) => (n) => { const cs = pair(size); list[n](pen(cs)); return cs; };
  LT.face = { S, R, WALLS: WALLS.length, GROUNDS: GROUNDS.length, ROOFS: ROOFS.length, wall: make(WALLS, S), ground: make(GROUNDS, S), roof: make(ROOFS, R), rnd };
})();
