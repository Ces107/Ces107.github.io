// Pinta la calle: the jars. Glass with square shoulders, house paint inside, a wooden lid. Only drawing and where the paint lies in a tilted jar.
//   const J = PaintJars.shape(w, h, d)     a jar w by h css px, d pixels a css px. Its own point is the middle of its base; up is negative
//   J.draw(g, pot, now)                    one jar: pot = { x, y, tilt, units: [ids], from, amount, wrap, lid, ... } (see below)
//   J.pose(lx, ly, tilt, side)             where its base goes so that its lip is at lx, ly
//   J.angle(v)                             how far it leans for v units to reach the lip
//   PaintJars.mark(g, id, x, y, r, light)  the sign of a paint: one small shape, always the same
(function (root) {
  'use strict';
  const TAU = Math.PI * 2, ROOM = 4;
  const { PAINT, shade, fall } = root.PaintStreet;
  const LIGHT = new Set([2, 7, 8, 11, 12, 10]);   // on these paints a white sign would not be seen: theirs is a darker tone of the paint
  const canvas = (w, h) => { const c = root.document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; };

  // ---------------- the twelve signs, r = half their size ----------------
  const star = (g, n, a, b, r) => { for (let i = 0; i < n * 2; i++) { const t = -Math.PI / 2 + (i * Math.PI) / n, q = (i % 2 ? b : a) * r; g.lineTo(Math.cos(t) * q, Math.sin(t) * q); } g.closePath(); };
  const SIGN = [null,
    (g, r) => g.arc(0, 0, r * 0.86, 0, TAU),
    (g, r) => { g.rect(-r * 0.76, -r * 0.76, r * 1.52, r * 1.52); },
    (g, r) => { g.moveTo(0, -r * 0.95); g.lineTo(r, r * 0.8); g.lineTo(-r, r * 0.8); g.closePath(); },
    (g, r) => star(g, 5, 1.08, 0.5, r),
    (g, r) => { const a = r * 0.34, b = r * 0.95; g.moveTo(-a, -b); for (const [x, y] of [[a, -b], [a, -a], [b, -a], [b, a], [a, a], [a, b], [-a, b], [-a, a], [-b, a], [-b, -a], [-a, -a]]) { g.lineTo(x, y); } g.closePath(); },
    (g, r) => { g.moveTo(0, -r * 1.1); g.bezierCurveTo(r * 0.25, -r * 0.5, r * 0.8, -r * 0.1, r * 0.8, r * 0.3); g.arc(0, r * 0.3, r * 0.8, 0, Math.PI); g.bezierCurveTo(-r * 0.8, -r * 0.1, -r * 0.25, -r * 0.5, 0, -r * 1.1); g.closePath(); },
    (g, r) => { const q = r * 1.02; g.translate(q * 0.16, 0); g.arc(0, 0, q, 0.9, TAU - 0.9); g.arc(q * 0.75, 0, q * 0.79, -1.736, 1.736, true); g.closePath(); },
    (g, r) => { g.moveTo(0, r * 0.98); g.bezierCurveTo(-r * 1.7, -r * 0.2, -r * 0.75, -r * 1.35, 0, -r * 0.42); g.bezierCurveTo(r * 0.75, -r * 1.35, r * 1.7, -r * 0.2, 0, r * 0.98); g.closePath(); },
    (g, r) => { const a = r * 0.3; g.moveTo(-r, a); g.bezierCurveTo(-r * 0.4, -r * 1.3, r * 0.3, r * 0.9, r, -a * 1.7); g.lineTo(r, a * 0.7); g.bezierCurveTo(r * 0.3, r * 1.75, -r * 0.4, -r * 0.35, -r, a * 3); g.closePath(); },
    (g, r) => { g.arc(0, 0, r * 0.95, 0, TAU); g.moveTo(r * 0.46, 0); g.arc(0, 0, r * 0.46, 0, TAU, true); },
    (g, r) => { g.moveTo(0, -r * 1.12); g.lineTo(r * 0.82, 0); g.lineTo(0, r * 1.12); g.lineTo(-r * 0.82, 0); g.closePath(); },
    (g, r) => { g.moveTo(-r * 0.75, r * 0.95); g.bezierCurveTo(-r * 1.2, -r * 0.5, -r * 0.1, -r * 1.05, r * 0.9, -r * 0.95); g.bezierCurveTo(r * 1.1, r * 0.3, r * 0.3, r * 1.05, -r * 0.45, r * 0.62); g.lineTo(-r * 0.75, r * 0.95); g.closePath(); }];
  const tone = (id) => (LIGHT.has(id) ? shade(PAINT[id], -0.42) : '#ffffff');
  function mark(g, id, x, y, r, alpha) {
    g.save(); g.translate(x, y); g.globalAlpha *= alpha || (LIGHT.has(id) ? 0.78 : 0.88);
    g.beginPath(); SIGN[id](g, r); g.fillStyle = tone(id); g.fill(); g.restore();
  }

  const soft = (id) => shade(PAINT[id], id === 12 ? 0.6 : 0.3), deep = (id) => shade(PAINT[id], -0.22);
  const made = new Map();
  function body(g, b, l, r, wave, beat, more) {   // one paint, from side to side; the glass cuts it. Its upper edge rocks while more falls in
    g.beginPath(); g.moveTo(-300, b.y0 + more); g.lineTo(-300, b.y1);
    if (wave) { for (let k = 0; k <= 10; k++) { const t = k / 10; g.lineTo(l - 4 + (r - l + 8) * t, b.y1 + Math.sin(t * 5.4 + beat) * wave); } }
    g.lineTo(300, b.y1); g.lineTo(300, b.y0 + more); g.closePath(); g.fill();
  }
  function seam(g, x, y, rx, ry, id) {   // where it rests on the paint below
    g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI); g.fill();
    g.strokeStyle = deep(id); g.globalAlpha = 0.45; g.lineWidth = 1; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI); g.stroke(); g.globalAlpha = 1;
  }
  function surface(g, x, y, half, ry, id) {   // seen a little from above
    g.fillStyle = soft(id); g.beginPath(); g.ellipse(x, y, half + 1, ry, 0, 0, TAU); g.fill();
    g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 0.8; g.beginPath(); g.ellipse(x, y, Math.max(0.5, half - 0.6), ry * 0.86, 0, 0.2, Math.PI - 0.2); g.stroke();
  }
  function shape(w, h, d) {
    const key = [w, h, d].join(' ');
    if (made.has(key)) { return made.get(key); }
    if (made.size > 3) { made.clear(); }
    const T = Math.max(2.4, w * 0.062), hw = w / 2, SH = h * 0.835, NE = h * 0.885, RIM = h * 0.965, nk = w * 0.375;   // glass, half, shoulder, neck, rim, half of the neck
    // the outline of the glass, from the left of the base round to the right
    function glass(g, i) {   // i = inwards
      const a = hw - i, rb = w * 0.17 - i * 0.5, rs = w * 0.2 - i * 0.5, n = nk - i;
      g.moveTo(-a + rb, -i); g.quadraticCurveTo(-a, -i, -a, -i - rb); g.lineTo(-a, -SH + rs + i * 0.4); g.quadraticCurveTo(-a, -NE + i, -n - 1, -NE + i * 0.8);
      g.quadraticCurveTo(-n, -NE + i * 0.6, -n, -NE - 2); g.lineTo(-n, -RIM); g.lineTo(n, -RIM); g.lineTo(n, -NE - 2); g.quadraticCurveTo(n, -NE + i * 0.6, n + 1, -NE + i * 0.8);
      g.quadraticCurveTo(a, -NE + i, a, -SH + rs + i * 0.4); g.lineTo(a, -i - rb); g.quadraticCurveTo(a, -i, a - rb, -i); g.closePath();
    }
    // the inside as points, for the areas
    const P = [], a = hw - T, rb = w * 0.17 - T * 0.5, rs = w * 0.2 - T * 0.5, n = nk - T;
    const bend = (p, c, q) => { for (let i = 0; i <= 4; i++) { const t = i / 4, u = 1 - t; P.push([u * u * p[0] + 2 * u * t * c[0] + t * t * q[0], u * u * p[1] + 2 * u * t * c[1] + t * t * q[1]]); } };
    bend([-a + rb, -T], [-a, -T], [-a, -T - rb]); bend([-a, -SH + rs + T * 0.4], [-a, -NE + T], [-n - 1, -NE + T * 0.8]); P.push([-n, -NE - 2], [-n, -RIM], [n, -RIM], [n, -NE - 2]);
    bend([n + 1, -NE + T * 0.8], [a, -NE + T], [a, -SH + rs + T * 0.4]); bend([a, -T - rb], [a, -T], [a - rb, -T]);
    const turned = (t) => { const c = Math.cos(t), s = Math.sin(t); return P.map(([x, y]) => [x * c - y * s, x * s + y * c]); };
    function under(q, y) {   // the area of the inside below the line y (y grows downwards)
      let sum = 0, px = 0, py = 0, fx = 0, fy = 0, has = false;
      const add = (x, z) => { if (has) { sum += px * z - x * py; } else { fx = x; fy = z; has = true; } px = x; py = z; };
      for (let i = 0; i < q.length; i++) {
        const A = q[i], B = q[(i + 1) % q.length], ia = A[1] >= y, ib = B[1] >= y;
        if (ia) { add(A[0], A[1]); }
        if (ia !== ib) { const t = (y - A[1]) / (B[1] - A[1]); add(A[0] + (B[0] - A[0]) * t, y); }
      }
      return has ? Math.abs(sum + px * fy - fx * py) / 2 : 0;
    }
    const UNIT = under(P, -SH + h * 0.02) / ROOM;
    function line(q, v) {   // the height the surface of v units has in the jar as it stands
      let lo = Infinity, hi = -Infinity;
      for (const p of q) { lo = Math.min(lo, p[1]); hi = Math.max(hi, p[1]); }
      for (let i = 0; i < 15; i++) { const m = (lo + hi) / 2; if (under(q, m) > v * UNIT) { lo = m; } else { hi = m; } }
      return (lo + hi) / 2;
    }
    function chord(q, y) {   // from where to where the glass goes at that height
      let l = Infinity, r = -Infinity;
      for (let i = 0; i < q.length; i++) { const A = q[i], B = q[(i + 1) % q.length]; if ((A[1] >= y) !== (B[1] >= y)) { const x = A[0] + (B[0] - A[0]) * ((y - A[1]) / (B[1] - A[1])); l = Math.min(l, x); r = Math.max(r, x); } }
      return l < r ? [l, r] : [0, 0];
    }
    const LIP = [n, -RIM];
    const LEAN = [];   // for each eighth of a unit, how far it leans until the paint is at the lip
    for (let k = 0; k <= ROOM * 8; k++) {
      let lo = 0.12, hi = 1.78;
      for (let i = 0; i < 13; i++) { const t = (lo + hi) / 2, q = turned(t), ly = LIP[0] * Math.sin(t) + LIP[1] * Math.cos(t); if (line(q, k / 8) > ly) { lo = t; } else { hi = t; } }
      LEAN.push(Math.min(1.74, (lo + hi) / 2));
    }
    function angle(v) { const x = Math.max(0, Math.min(ROOM * 8 - 0.001, v * 8)), i = Math.floor(x); return LEAN[i] + (LEAN[i + 1] - LEAN[i]) * (x - i); }
    function pose(lx, ly, tilt, side) { const t = tilt * side, x = LIP[0] * side, y = LIP[1]; return [lx - (x * Math.cos(t) - y * Math.sin(t)), ly - (x * Math.sin(t) + y * Math.cos(t))]; }

    // ---- the glass, painted once: what is behind the paint and what is before it
    const PX = 8, PT = Math.ceil(h * 0.06) + 6, cw = w + PX * 2, ch = h + PT + 8;
    function layer(f) { const c = canvas(cw * d, ch * d), g = c.getContext('2d'); g.setTransform(d, 0, 0, d, (PX + hw) * d, (PT + h) * d); f(g); return c; }
    const back = layer((g) => {
      g.beginPath(); glass(g, 0); g.fillStyle = fall(g, -hw, 0, hw, 0, ['rgba(214,240,246,.34)', 'rgba(190,226,236,.13)', 'rgba(190,226,236,.12)', 'rgba(214,240,246,.3)']); g.fill();
      g.fillStyle = fall(g, 0, -h, 0, 0, ['rgba(255,255,255,.12)', 'rgba(255,255,255,0)', 'rgba(255,255,255,.1)']); g.fill();
      g.strokeStyle = 'rgba(255,255,255,.2)'; g.lineWidth = 1; g.beginPath(); g.ellipse(0, -T - 1, hw - T - 3, w * 0.07, 0, 0, TAU); g.stroke();
      g.fillStyle = 'rgba(10,30,40,.24)'; g.beginPath(); g.ellipse(0, -RIM, nk - T * 0.4, w * 0.055, 0, 0, TAU); g.fill();
    });
    const front = layer((g) => {
      g.save(); g.beginPath(); glass(g, 0); g.clip();
      // the thick wall of the glass, lit from the left
      g.lineWidth = T * 2; g.strokeStyle = fall(g, -hw, 0, hw, 0, ['rgba(255,255,255,.62)', 'rgba(225,244,250,.3)', 'rgba(225,244,250,.22)', 'rgba(240,250,255,.5)']); g.beginPath(); glass(g, 0); g.stroke();
      g.fillStyle = fall(g, 0, -T * 2.1, 0, 0, ['rgba(255,255,255,0)', 'rgba(255,255,255,.34)']); g.fillRect(-hw, -T * 2.1, w, T * 2.1);
      g.fillStyle = fall(g, -hw, 0, hw, 0, ['rgba(0,20,40,.2)', 'rgba(255,255,255,.07)', 'rgba(0,20,40,0)', 'rgba(0,20,40,.3)']); g.fillRect(-hw, -h, w, h);
      g.restore();
      // the two streaks of light
      g.lineCap = 'round'; g.strokeStyle = fall(g, 0, -SH, 0, -h * 0.12, ['rgba(255,255,255,.92)', 'rgba(255,255,255,.5)', 'rgba(255,255,255,.12)']); g.lineWidth = w * 0.075; g.beginPath(); g.moveTo(-hw + w * 0.17, -SH + h * 0.04); g.lineTo(-hw + w * 0.17, -h * 0.2); g.stroke();
      g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = w * 0.05; g.beginPath(); g.moveTo(-hw + w * 0.175, -h * 0.135); g.lineTo(-hw + w * 0.175, -h * 0.115); g.stroke();
      g.strokeStyle = 'rgba(255,255,255,.34)'; g.lineWidth = w * 0.035; g.beginPath(); g.moveTo(hw - w * 0.15, -SH + h * 0.06); g.lineTo(hw - w * 0.15, -h * 0.3); g.stroke();
      // its edge
      g.lineJoin = 'round'; g.strokeStyle = 'rgba(12,40,52,.62)'; g.lineWidth = 1.5; g.beginPath(); glass(g, -0.4); g.stroke();
      g.strokeStyle = 'rgba(255,255,255,.42)'; g.lineWidth = 0.8; g.beginPath(); glass(g, 0.9); g.stroke();
      // the lip, and the paper tag tied round the neck (nothing is written on it)
      g.fillStyle = fall(g, -nk, 0, nk, 0, ['rgba(255,255,255,.9)', 'rgba(214,236,244,.55)', 'rgba(255,255,255,.7)']); g.strokeStyle = 'rgba(12,40,52,.6)'; g.lineWidth = 1.1;
      root.LabKit.box(g, -nk - w * 0.035, -h, (nk + w * 0.035) * 2, h * 0.05, h * 0.024); g.fill(); g.stroke();
      const ty = -NE - h * 0.006, th = h * 0.044; g.fillStyle = fall(g, -nk, 0, nk, 0, ['#e9d6ae', '#fff4d9', '#d8bf8f']); g.strokeStyle = 'rgba(92,58,24,.75)'; g.lineWidth = 0.9; g.beginPath(); g.rect(-nk - 0.6, ty - th, nk * 2 + 1.2, th); g.fill(); g.stroke();
    });
    // the lid of a full jar
    const LH = h * 0.125, LW = w * 0.93;
    const lid = (() => {
      const c = canvas((LW + 8) * d, (LH + 10) * d), g = c.getContext('2d'); g.setTransform(d, 0, 0, d, (LW / 2 + 4) * d, (LH + 4) * d);
      g.lineJoin = 'round'; g.strokeStyle = '#5b3614'; g.lineWidth = 1.4;
      root.LabKit.box(g, -LW / 2, -LH, LW, LH, LH * 0.34); g.fillStyle = fall(g, 0, -LH, 0, 0, ['#f0c384', '#cf9148', '#a8692c']); g.fill();
      g.save(); g.clip(); g.strokeStyle = 'rgba(110,62,20,.4)'; g.lineWidth = 0.9; for (let i = 1; i < 4; i++) { g.beginPath(); g.moveTo(-LW / 2, -LH + (LH * i) / 4 + 1); g.bezierCurveTo(-LW * 0.2, -LH + (LH * i) / 4 - 1.6, LW * 0.1, -LH + (LH * i) / 4 + 2, LW / 2, -LH + (LH * i) / 4); g.stroke(); }
      g.fillStyle = 'rgba(255,244,214,.55)'; g.fillRect(-LW / 2, -LH + 1.4, LW, LH * 0.14); g.restore(); root.LabKit.box(g, -LW / 2, -LH, LW, LH, LH * 0.34); g.stroke();
      return c;
    })();

    // units may be parts: [[id, how much]], bottom first
    function paint(g, list, q, o) {
      let v = 0, y0 = Infinity;
      for (const p of q) { y0 = y0 === Infinity ? p[1] : Math.max(y0, p[1]); }
      const bands = [];
      for (const [id, much] of list) { if (much <= 0.004) { continue; } v += much; const y1 = line(q, v); bands.push({ id, y0, y1, much }); y0 = y1; }
      const flat = Math.max(0, Math.cos(o.tilt || 0)), last = bands.length - 1;
      const round = 0.35 + 0.65 * flat, dip = (half, i) => Math.min(half * 0.17, (bands[i].y0 - bands[i].y1) * 0.45);
      bands.forEach((b, i) => {
        const [l, r] = chord(q, Math.min(b.y1 + 0.5, b.y0 - 0.3)), half = Math.max(1, (r - l) / 2), [l0, r0] = chord(q, b.y0 - 0.4), h0 = Math.max(1, (r0 - l0) / 2);
        const cx = (l + r) / 2, c0 = (l0 + r0) / 2, ry = dip(half, i) * round, r1 = i ? Math.min(dip(h0, i), dip(h0, i - 1)) * round : 0, wave = i === last ? o.wave || 0 : 0;
        g.fillStyle = PAINT[b.id]; body(g, b, l, r, wave, o.beat, i ? 0.7 : 30);
        if (i) { seam(g, c0, b.y0, h0 + 2, r1, b.id); }
        if (i === last) { surface(g, cx, b.y1 + wave * 0.4, half, ry, b.id); }
        Object.assign(b, { cx: (c0 + cx) / 2, room: b.y0 - b.y1, top: i === last ? ry : 0, low: r1 });
      });
      return bands;
    }
    // what is left on the glass where the paint was, thinner and thinner
    function thin(g, [id, k, u0, u1]) {
      const y1 = line(P, u1), y0 = line(P, u0);
      g.globalAlpha = 0.24 * k; g.fillStyle = PAINT[id]; g.beginPath(); g.moveTo(-hw, y0 + 4); g.lineTo(-hw, y1); g.lineTo(hw, y1);
      for (let i = 0; i <= 8; i++) { g.lineTo(hw - (w * i) / 8, y0 + 3 + (i % 3) * 3 * (1.6 - k)); }
      g.closePath(); g.fill(); g.globalAlpha = 1;
    }
    function signs(g, bands, wrap) {   // the sign of each paint, in the middle of its band; none on what is in paper
      let from = 0;
      for (const b of bands) {
        const at = from, r = Math.min(w * 0.15, 11, (b.room - b.top * 0.5) * 0.36); from += b.much;
        if (at + b.much / 2 >= wrap && r > 2.4) { mark(g, b.id, b.cx, (b.y0 + b.y1) / 2 + b.top * 0.5 + b.low * 0.35, Math.max(r, Math.min(6, b.room * 0.42))); }
      }
    }
    function cover(g, e) {   // the lid: 0 = in the air, 1 = shut
      const y = -h + LH * 0.8 - (1 - e) * h * 0.42;
      g.globalAlpha = Math.min(1, e * 4 + 0.2); g.rotate((1 - e) * -0.16); g.drawImage(lid, -LW / 2 - 4, y - LH - 4, lid.width / d, lid.height / d); g.globalAlpha = 1;
    }
    // pot: x, y (its base), tilt (0 = upright, clockwise), parts [[id, much]] bottom first, wrap = units still in paper from the bottom,
    //      film [id, 0..1 how much is left of it, from unit, to unit], lid 0 (in the air) .. 1 (shut) or -1 none, glow 0..1, label 0..1, beat, wave, stream
    function draw(g, pot) {
      const tilt = pot.tilt || 0, q = turned(tilt), w0 = PX + hw, h0 = PT + h;
      g.save(); g.translate(pot.x, pot.y);
      g.save(); g.rotate(tilt); g.drawImage(back, -w0, -h0, back.width / d, back.height / d);
      g.beginPath(); glass(g, T); g.clip();
      if (pot.film) { thin(g, pot.film); }
      g.rotate(-tilt);
      const bands = paint(g, pot.parts, q, pot);
      if (pot.wrap) { paper(g, pot, tilt); }
      signs(g, bands, pot.wrap || 0);
      if (pot.stream) { pot.stream(g); }
      g.restore();
      g.save(); g.rotate(tilt); g.drawImage(front, -w0, -h0, front.width / d, front.height / d);
      if (pot.label > 0) { label(g, pot); }
      if (pot.glow > 0) { shine(g, pot.glow); }
      if (pot.lid >= 0) { cover(g, pot.lid); }
      g.restore(); g.restore();
    }
    function paper(g, pot, tilt) {   // what has not been seen yet: brown paper round the jar, up to there
      g.save(); g.rotate(tilt);
      const y = line(P, pot.wrap), n = 7;
      g.beginPath(); g.moveTo(-hw, 2); g.lineTo(-hw, y + 1); for (let i = 0; i <= n; i++) { g.lineTo(-hw + (w * i) / n, y + (i % 2 ? -2.2 : 1.4)); } g.lineTo(hw, 2); g.closePath();
      g.fillStyle = fall(g, -hw, 0, hw, 0, ['#b98a55', '#dcb27c', '#d0a067', '#a87845']); g.fill(); g.strokeStyle = 'rgba(92,56,22,.7)'; g.lineWidth = 1; g.stroke();
      g.strokeStyle = 'rgba(110,70,30,.35)'; g.lineWidth = 1; g.beginPath(); for (let u = 0.5; u < pot.wrap; u++) { const a0 = line(P, u); g.moveTo(-hw, a0); g.lineTo(-w * 0.1, a0 - 5); g.lineTo(hw, a0 + 3); } g.stroke();
      g.strokeStyle = '#f4e3bf'; g.lineWidth = 1.6; const s = y / 2 - T / 2; g.beginPath(); g.moveTo(-hw, s); g.lineTo(hw, s); g.stroke();
      g.restore();
    }
    function label(g, pot) {   // a full jar has its label: the sign of its paint
      const id = pot.parts[0][0], k = pot.label, lw = w * 0.62, lh = Math.min(h * 0.36, lw * 0.95);
      g.save(); g.globalAlpha = Math.min(1, k * 1.6); g.translate(0, -h * 0.42); g.scale(0.8 + 0.2 * k, 0.8 + 0.2 * k);
      root.LabKit.box(g, -lw / 2, -lh / 2, lw, lh, 5); g.fillStyle = 'rgba(20,20,30,.2)'; g.save(); g.translate(0, 1.6); g.fill(); g.restore(); g.fillStyle = fall(g, 0, -lh / 2, 0, lh / 2, ['#fffdf6', '#f1e3c6']); root.LabKit.box(g, -lw / 2, -lh / 2, lw, lh, 5); g.fill(); g.strokeStyle = 'rgba(92,58,24,.55)'; g.lineWidth = 1; g.stroke();
      g.beginPath(); SIGN[id](g, lh * 0.27); g.fillStyle = PAINT[id]; g.fill(); g.strokeStyle = shade(PAINT[id], -0.45); g.lineWidth = 1.2; g.stroke();
      g.restore();
    }
    function shine(g, k) { g.save(); g.beginPath(); glass(g, 0); g.clip(); const x = -w + (1 - k) * w * 2.2; g.globalAlpha = Math.sin(k * Math.PI) * 0.75; g.fillStyle = fall(g, x - w * 0.5, 0, x + w * 0.5, w * 0.3, ['rgba(255,255,255,0)', 'rgba(255,255,255,.95)', 'rgba(255,255,255,0)']); g.fillRect(-w, -h, w * 2, h); g.restore(); }
    const it = { w, h, draw, pose, angle, lip: LIP, level: (v) => line(P, v), pad: PX, over: PT, LH };
    made.set(key, it);
    return it;
  }
  root.PaintJars = { shape, mark, tone, SIGN, LIGHT };
}(window));
