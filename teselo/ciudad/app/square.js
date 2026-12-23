// Teselo 1.9.0 «Ciudad»: the square that the player repairs (game/square.js: which one, what stands where, how it looks; game/square-page.js: its page).
//   M.B.square(city) -> { x, y, n } | null        M.B.squareNow(city): hour, day, market, fiesta        M.B.squareOpen(city): its page over the city
//   M.square = { p: its layout or null, n: steps done, ver, o(): what the painters are told, tap(x, y) -> true: it was a tap on it, read() }
// Here: the painted map (a still picture: over the houses behind it, under those before it), the tap, and the band on Sundays at noon. The city in real
// light has its own (light/square.js) from the same layout. Never a square on the player's own real street: the bridge says null for it.
(function () {
  'use strict';
  const M = window.M, X = window.TzSquare;
  if (!M || !M.layers || !X) return;
  M.loaded.push('square');
  const Q = M.square = { p: null, n: 0, ver: 0, o, tap, read };
  let C = null, at = null;
  function read() {
    const B = M.B, id = M.sv && M.sv.city, q = B && B.square && id && M.C ? B.square(id) : null, now = M.C;
    let p = null;
    if (q && now.G) { const s = X.find(now, now.G, q); p = s ? X.plan(now, now.G, s.g) : null; }
    if (p === Q.p && (!q || q.n === Q.n) && C === now) return;
    C = now; at = q; Q.p = p; Q.n = p ? q.n : 0; Q.ver++;
    if (M.look && M.look.retheme) M.look.retheme();   // the ready picture is painted again with it
    if (M.light && M.light.redress) M.light.redress();
    M.kick();
  }
  const soon = (ms) => setTimeout(() => { try { read(); } catch (e) { M.report('square', e); } }, ms);
  M.on('city:leave', () => { Q.p = null; Q.n = 0; Q.ver++; hush(); });
  M.on('city:loaded', () => soon(300));
  M.on('resume', () => soon(300));
  let told = null, toldAt = 0;
  function o() {
    if (!told || Date.now() - toldAt > 60000) { toldAt = Date.now(); told = (M.B && M.B.squareNow && M.B.squareNow(M.sv.city)) || { hour: new Date().getHours(), day: new Date().getDay(), market: 0, fiesta: null, still: false }; }
    return told;
  }
  function tap(x, y) {
    if (!Q.p || !X.inside(Q.p.ring, x, y) || !M.B.squareOpen) return false;
    if (M.sfx) M.sfx('pick');
    Promise.resolve(M.B.squareOpen(M.sv.city)).catch((e) => M.report('square', e));
    return true;
  }

  // ---------------- the painted map ----------------
  const pics = {};
  function image(src) {
    if (!pics[src]) { const im = pics[src] = new Image(); im.onload = () => { im.ok = 1; if (Q.p) { if (M.look && M.look.retheme) M.look.retheme(); M.kick(); } }; im.src = src; }
    return pics[src].ok ? pics[src] : null;
  }
  const depth = (x, y) => x * Math.sin(M.cam.r) + y * Math.cos(M.cam.r);
  // a tree of the city's own kind: two soft balls on a trunk
  function tree(g, x, y, z, kind, seed) {
    const r = 2.7 * z, up = 4.6 * z, dark = M.look && M.look.th ? 1 - M.look.th.d : 0, c = dark > 0.5 ? ['#2c5a58', '#3b7466'] : seed % 2 > 1 ? ['#5f9f48', '#86c25c'] : ['#4f9550', '#79b858'];
    if (r > 3) { g.fillStyle = '#7a5636'; g.fillRect(x - z * 0.25, y - up * 0.6, z * 0.5, up * 0.6); }
    g.fillStyle = c[0]; g.beginPath(); g.arc(x, y - up, r, 0, 7); g.fill();
    g.fillStyle = c[1]; g.beginPath(); g.arc(x - r * 0.22, y - up - r * 0.24, r * 0.68, 0, 7); g.fill();
  }
  function layer(g) {
    const p = Q.p;
    if (!p || !M.scape || !M.C || M.cur) return;
    const b = p.box, z = M.cam.z, q = M.P(p.c[0], p.c[1], 0), R = Math.hypot(b[2] - b[0], b[3] - b[1]) * z;
    if (q[0] < -R || q[0] > M.W + R || q[1] < -R || q[1] > M.H + R) return;
    const th = (M.look && M.look.th) || {}, view = { P: (x, y, h) => M.P(x, y, h || 0), z, r: M.cam.r, t: M.cam.t, w: M.W, h: M.H, q: Math.min(2, window.devicePixelRatio || 1) };
    const wx = M.look && M.look.wx && M.look.wx.kind;
    X.paint(g, view, p, Q.n, { ...o(), still: true, night: th.winA || 0, snow: wx === 'snow', art: (n) => (X.PAINTED.includes(n) ? image('art/street/' + n + '.webp') : null), tree }, 1.3);
    // the houses before it stand before it
    const d = depth(p.c[0], p.c[1]), far = Math.hypot(b[2] - b[0], b[3] - b[1]) / 2 + 45;
    for (const h of M.order || []) {
      if (!h.m || Math.hypot(h.m[0] - p.c[0], h.m[1] - p.c[1]) > far || depth(h.m[0], h.m[1]) <= d || X.inside(p.ring, h.m[0], h.m[1])) continue;
      const st = M.styleOf(h.k), a = g.globalAlpha;
      if (!st) continue;
      g.globalAlpha = st.alpha; M.scape.bld(g, h, st.h, st, false); g.globalAlpha = a;
    }
  }
  layer.still = true;
  M.layers.map.push(layer);

  // ---------------- the band: Sundays, the hour of noon, when the bandstand is there and the city may sound ----------------
  // a slow waltz of eight bars, our own: [note of the tune (semitones over A4), beats] and the chord under each bar
  const TUNE = [[[3, 2], [7, 1]], [[12, 2], [10, 1]], [[8, 1], [7, 1], [5, 1]], [[7, 3]], [[5, 2], [8, 1]], [[7, 2], [3, 1]], [[2, 1], [5, 1], [-2, 1]], [[3, 3]]];
  const CHORD = [[-21, -5, -2], [-21, -5, -2], [-16, -4, 0], [-21, -5, -2], [-16, -4, 0], [-21, -5, -2], [-14, -2, 2], [-21, -5, -2]], BEAT = 0.42;
  let out = null, bar = 0, when = 0, every = 0;
  function host() { try { const w = window.parent; if (w && w !== window && w.GamekitSfx) return w.GamekitSfx; } catch (e) { return null; } return window.GamekitSfx || null; }   // eslint-disable-line sonarjs/no-ignored-exceptions -- another origin: no sound
  function loud() {
    if (!Q.p || Q.n < 5 || document.hidden || M.body === 'light' || !X.concert(o()) || !(M.scene === 'map' || M.scene === 'walk')) return 0;
    if (M.B && M.B.cfg && M.B.cfg('city.sound.place', true) === false) return 0;
    const W = M.light && M.light.walk && M.light.walk.on ? M.light.walk.view().eye : null, s = Q.p.spots.bandstand, x = W ? W[0] : M.cam.x, y = W ? W[1] : M.cam.y, d = Math.hypot(s[0] - x, s[1] - y);
    return Math.max(0, 1 - d / (W ? 130 : 260)) * (W ? 1 : Math.min(1, Math.max(0, (M.cam.z - 1) / 2)));
  }
  function note(a, t, semi, len, vol, kind) {
    const s = a.createOscillator(), g = a.createGain(), f = a.createBiquadFilter();
    s.type = kind; s.frequency.value = 440 * Math.pow(2, semi / 12); f.type = 'lowpass'; f.frequency.value = kind === 'sawtooth' ? 1500 : 700;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.05); g.gain.setTargetAtTime(vol * 0.6, t + 0.08, 0.12); g.gain.setTargetAtTime(0, t + len * 0.82, 0.05);
    s.connect(f); f.connect(g); g.connect(out); s.start(t); s.stop(t + len + 0.3);
  }
  function hush() { if (out) { const g = out; out = null; try { g.gain.setTargetAtTime(0, g.context.currentTime, 0.25); } catch (e) { M.report('square band', e); } setTimeout(() => g.disconnect(), 1500); } }
  function play() {
    const h = host(), a = h && typeof h.ctx === 'function' ? h.ctx() : null, v = a && a.state === 'running' ? loud() : 0;
    if (!v) { hush(); return; }
    if (!out) { out = a.createGain(); out.gain.value = 0; out.connect((typeof h.master === 'function' && h.master()) || a.destination); when = a.currentTime + 0.2; bar = 0; }
    out.gain.setTargetAtTime(0.32 * v, a.currentTime, 0.4);
    while (when < a.currentTime + 1.6) {
      let t = when;
      for (const [semi, beats] of TUNE[bar]) { note(a, t, semi, beats * BEAT, 0.16, 'sawtooth'); note(a, t, semi - 12, beats * BEAT, 0.07, 'triangle'); t += beats * BEAT; }
      const [low, m1, m2] = CHORD[bar];
      note(a, when, low, BEAT, 0.3, 'triangle');
      for (const b of [1, 2]) { note(a, when + b * BEAT, m1, BEAT * 0.5, 0.08, 'sawtooth'); note(a, when + b * BEAT, m2, BEAT * 0.5, 0.08, 'sawtooth'); }
      when += 3 * BEAT; bar = (bar + 1) % TUNE.length;
    }
  }
  every = setInterval(() => { try { play(); } catch (e) { clearInterval(every); hush(); M.report('square band', e); } }, 1000);
})();
