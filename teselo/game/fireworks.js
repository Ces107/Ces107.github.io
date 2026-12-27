/* Teselo 1.9.0 L8: the fireworks and the bulbs of every string of lights. ONE painter: the greeting card (game/card-scene.js, also on the web),
 * the streets of the game (game/street-fiesta.js) and the picture of the event in Google Play (android-app/play/event_shots.py).
 *   window.TzFire = {
 *     shell(x, y, r, kind, hue, seed, thin)   one firework: kind 'peony' | 'willow' | 'ring' | 'heart' | 'palm', hue a name of PALE,
 *                                  thin: 1, or less for fewer sparks -> b, with b.life in seconds
 *     burst(g, b, t)               it, t seconds after it opened
 *     rocket(g, b, t)              on its way up, t from 0 to RISE, from b.y0
 *     bulb(g, x, y, r, col, on)    one bulb, its middle at x, y; on: with its light, else coloured glass
 *     PALE, KINDS, fade(g, x, y, r, 'r,g,b', a) a soft light, rnd(n) the same number from 0 to 1 for the same n } */
(function (root) {
  'use strict';
  const TAU = Math.PI * 2;
  const rgb = (h) => [1, 3, 5].map((i) => Number.parseInt(h.slice(i, i + 2), 16));
  const mix = (a, b, t) => { const p = rgb(a), q = rgb(b); return '#' + p.map((v, i) => Math.round(v + (q[i] - v) * t).toString(16).padStart(2, '0')).join(''); };
  const rnd = (n) => { let h = Math.imul((n | 0) + 0x9e37, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const fade = (g, x, y, r, c, a) => { const s = g.createRadialGradient(x, y, 0, x, y, r); s.addColorStop(0, 'rgba(' + c + ',' + a + ')'); s.addColorStop(0.45, 'rgba(' + c + ',' + a * 0.38 + ')'); s.addColorStop(1, 'rgba(' + c + ',0)'); g.fillStyle = s; g.fillRect(x - r, y - r, 2 * r, 2 * r); };

  // every one is arithmetic of its own time: the page and the picture paint the same, and nothing is kept from one frame to the next
  const PALE = { gold: ['#ffa81f', '#ffd878'], rose: ['#ff3f74', '#ffc06a'], mint: ['#1fdc9a', '#e9ff9a'], sky: ['#3f96ff', '#d6f4ff'], coral: ['#ff6426', '#ffe08a'], lilac: ['#b45cff', '#ff9fd0'] }   // strong: they are light over a blue sky;
  const KINDS = ['peony', 'willow', 'ring', 'peony', 'heart', 'peony', 'palm'];
  function shell(x, y, r, kind, hue, seed, thin) {
    const n = Math.round({ peony: 84, willow: 66, ring: 44, heart: 46, palm: 18 }[kind] * (thin || 1)), l = [];
    for (let i = 0; i < n; i++) {
      const a = rnd(seed * 91 + i * 2) * TAU, z = rnd(seed * 91 + i * 2 + 1) * 2 - 1, k = Math.sqrt(1 - z * z), v = i % 3 ? 1 : 0.56;
      if (kind === 'ring') { const t = i / n * TAU; l.push([Math.cos(t), Math.sin(t) * 0.42 + Math.cos(t) * 0.26, 0]); } else if (kind === 'heart') { const t = i / n * TAU; l.push([0.062 * 16 * Math.sin(t) ** 3, -0.062 * (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)), 1]); } else if (kind === 'palm') { const t = i / n * TAU + rnd(seed) * 0.4; l.push([Math.cos(t), Math.sin(t) * 0.8 - 0.25, 0]); } else l.push([Math.cos(a) * k * v, Math.sin(a) * k * v, i % 3 ? 0 : 1]);
    }
    return { x, y, r, kind, l, c: PALE[hue], life: { peony: 2.3, willow: 3.6, ring: 2, heart: 2.8, palm: 2.9 }[kind], fall: { peony: 0.2, willow: 0.52, ring: 0.14, heart: 0.12, palm: 0.5 }[kind], long: { peony: 0.36, willow: 1.5, ring: 0.2, heart: 0.12, palm: 0.6 }[kind], seed };
  }
  const gone = (t) => 1 - Math.exp(-2.7 * t);
  function burst(g, b, t) {      // t: seconds since it opened
    if (t < 0 || t > b.life) return;
    const q = t / b.life, a = q < 0.08 ? q / 0.08 : Math.pow(1 - (q - 0.08) / 0.92, 0.85), at = (s) => [gone(s) * b.r, b.fall * b.r * s * s * 0.42], A0 = at(t);
    g.globalCompositeOperation = 'lighter'; g.lineCap = 'round';
    if (t < 0.5) fade(g, b.x, b.y, b.r * (0.5 + t), rgb(b.c[0]).join(','), 0.34 * (1 - t / 0.5) * Math.min(1, t / 0.06));
    for (const inner of [0, 1]) {
      const col = b.c[b.kind === 'heart' ? 0 : inner];
      [[b.long, 0.24, 2.7], [b.long * 0.5, 0.5, 2.1], [Math.min(0.05, b.long * 0.16), 1, 2.3]].forEach(([back, k, wide]) => {
        const B = at(Math.max(0, t - back));
        g.globalAlpha = a * k; g.strokeStyle = back < 0.06 ? mix(col, '#ffffff', 0.3) : col; g.lineWidth = Math.max(1.3, wide * b.r / 100);
        g.beginPath();
        for (let i = 0; i < b.l.length; i++) {
          const p = b.l[i];
          if (p[2] !== inner || (q > 0.55 && rnd(b.seed + i * 13 + Math.floor(t * 14)) < (q - 0.55) * 1.6)) continue;   // they go out one by one, twinkling
          g.moveTo(b.x + p[0] * B[0], b.y + p[1] * B[0] + B[1]); g.lineTo(b.x + p[0] * A0[0], b.y + p[1] * A0[0] + A0[1] + 0.01);
        }
        g.stroke();
      });
    }
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  }
  const RISE = 0.85;
  function rocket(g, b, t) {     // t: from 0 to RISE, on its way up
    const k = 1 - Math.pow(1 - t / RISE, 2.2), y = b.y0 + (b.y - b.y0) * k, k2 = 1 - Math.pow(1 - Math.max(0, t - 0.14) / RISE, 2.2), y2 = b.y0 + (b.y - b.y0) * k2, x = b.x + Math.sin(k * 5 + b.seed) * 1.6;
    g.globalCompositeOperation = 'lighter'; g.lineCap = 'round'; g.strokeStyle = '#ffd890'; g.globalAlpha = 0.5; g.lineWidth = 1.6; g.beginPath(); g.moveTo(x, y2); g.lineTo(x, y); g.stroke();
    g.globalAlpha = 0.95; g.fillStyle = '#fff6da'; g.beginPath(); g.arc(x, y, 1.5, 0, TAU); g.fill(); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  }

  function bulb(g, x, y, r, col, on) {
    if (on) { g.save(); g.globalCompositeOperation = 'lighter'; fade(g, x, y, r * 4.6, rgb(col).join(','), 0.55); g.restore(); }
    g.fillStyle = on ? mix(col, '#ffffff', 0.35) : col; g.beginPath(); g.ellipse(x, y, r * 0.8, r * 1.1, 0, 0, TAU); g.fill();
  }
  root.TzFire = { PALE, KINDS, shell, burst, rocket, RISE, bulb, fade, rnd };
})(typeof window !== 'undefined' ? window : globalThis);
