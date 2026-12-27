/* Teselo 1.9.0 what the street sounds like in another time (light/era.js), made here, no file: 1925 a gramophone in some window and a horse that
 * passes; 1985 a small radio and a moped far away; 2125 a soft hum, and today's sparrows. The tunes are the game's own. Mixed by ambience.js, under
 * its rules (two at a time, 2 s of crossfade, the game's switch): M.ambience.age() -> [[loop, share] ...] or null today; M.ambience.make[loop](a). */
(function () {
  'use strict';
  const M = window.M, A = M && M.ambience, LT = M && M.light;
  if (!A || !LT || !LT.era) return;
  const RATE = 22050, TAU = 6.283185;
  // s seconds of silence, filled by f(c, n); its last bit runs into its first, so that nothing clicks
  function loop(a, s, f) {
    const n = Math.floor(RATE * s), b = a.createBuffer(1, n, RATE), c = b.getChannelData(0);
    f(c, n);
    let top = 0;
    for (let i = 0; i < n; i++) top = Math.max(top, Math.abs(c[i]));
    for (let i = 0; i < n; i++) c[i] *= 0.16 / (top || 1);
    return b;
  }
  // a note at t (s), around the end of the loop too; wave(phase, age) -> -1..1
  function note(c, n, t, len, hz, vol, wave) {
    const i0 = Math.floor(t * RATE), m = Math.floor(len * RATE);
    for (let i = 0; i < m; i++) { const u = i / RATE, env = Math.min(1, u * 60) * Math.exp(-u * 3.2 / len) * Math.min(1, (len - u) * 40); c[(i0 + i) % n] += vol * env * wave(TAU * hz * u, u); }
  }
  // only the middle of the sound, as from a small horn or a small box
  function thin(c, n, low, high) {
    let l = 0, h = 0;
    for (let k = 0; k < 2; k++) for (let i = 0; i < n; i++) { l += (c[i] - l) * high; h += (l - h) * low; if (k) c[i] = l - h; }
  }
  const hz = (m) => 440 * 2 ** ((m - 69) / 12);
  A.make = {
    // a waltz of sixteen bars on an old record: melody, bass and two chords, a slow waver, crackle
    age25: (a) => loop(a, 19.2, (c, n) => {
      const beat = 0.4, T = [[76, 2], [74, 1], [72, 3], [71, 1], [72, 1], [74, 1], [67, 3], [69, 2], [71, 1], [72, 2], [76, 1], [74, 6], [77, 2], [76, 1], [74, 3], [72, 1], [74, 1], [76, 1], [69, 3], [71, 2], [72, 1], [74, 2], [71, 1], [72, 6]], B = [48, 45, 50, 43, 53, 48, 43, 43, 50, 43, 48, 45, 50, 43, 48, 48];
      let t = 0;
      const reed = (p, u) => Math.sin(p + 0.35 * Math.sin(TAU * 5.1 * u)) + 0.5 * Math.sin(2 * p) + 0.28 * Math.sin(3 * p);
      for (const [m, l] of T) { note(c, n, t * beat, l * beat * 0.98, hz(m), 0.5, reed); t += l; }
      B.forEach((m, i) => { note(c, n, i * 3 * beat, 0.5, hz(m), 0.5, reed); for (const j of [1, 2]) for (const k of [12, 16, 19]) note(c, n, (i * 3 + j) * beat, 0.24, hz(m + k), 0.14, reed); });
      thin(c, n, 0.11, 0.42);
      for (let i = 0; i < n; i++) c[i] += (Math.random() - 0.5) * 0.02;
      for (let k = 0; k < 150; k++) { const i = Math.floor(Math.random() * (n - 40)), v = (0.1 + Math.random() * 0.25) * (Math.random() < 0.5 ? -1 : 1); for (let j = 0; j < 20; j++) c[i + j] += v * Math.exp(-j / 4); }
    }),
    // a horse at a walk that comes, passes and goes, on cobbles
    hooves: (a) => loop(a, 13, (c, n) => {
      for (let t = 0.3, k = 0; t < 12.2; t += k % 2 ? 0.31 : 0.24, k++) {
        const near = Math.sin(Math.PI * t / 12.5) ** 2, i0 = Math.floor(t * RATE), f = [780, 640, 860, 700][k % 4];
        for (let i = 0; i < 1500; i++) { const u = i / RATE; c[(i0 + i) % n] += near * (Math.sin(TAU * f * u) * 0.7 + (Math.random() - 0.5) * Math.exp(-u * 240)) * Math.exp(-u * 95); }
      }
    }),
    // four chords of the eighties on a kitchen radio
    age85: (a) => loop(a, 16, (c, n) => {
      const q = 0.25, C = [[57, 60, 64], [53, 57, 60], [48, 55, 64], [55, 59, 62]], L = [76, 0, 76, 74, 72, 0, 69, 0, 72, 0, 74, 72, 69, 0, 0, 0, 76, 0, 79, 76, 74, 0, 72, 0, 74, 0, 71, 74, 67, 0, 0, 0], saw = (p) => { const x = (p / TAU) % 1; return 2 * x - 1; }, sq = (p) => (Math.sin(p) > 0 ? 0.7 : -0.7);
      for (let i = 0; i < 64; i++) {
        const ch = C[Math.floor(i / 8) % 4], t = i * q;
        note(c, n, t, 0.2, hz(ch[0] - 12), 0.45, saw); note(c, n, t, 0.16, hz(ch[i % 3] + 12), 0.2, sq);
        if (L[i % 32]) note(c, n, t, q * 1.8, hz(L[i % 32]), 0.34, (p, u) => saw(p + 0.2 * Math.sin(TAU * 6 * u)));
        if (i % 4 === 2) note(c, n, t, 0.14, 180, 0.7, () => Math.random() * 2 - 1); else if (i % 4 === 0) note(c, n, t, 0.16, 70, 0.9, (p) => Math.sin(p));
      }
      thin(c, n, 0.1, 0.5);
    }),
    // a moped goes by some streets away
    moped: (a) => loop(a, 14, (c, n) => {
      let p = 0;
      for (let i = 0; i < n; i++) { const t = i / RATE, near = Math.exp(-((t - 6.5) ** 2) / 5), f = (t < 6.5 ? 104 : 96) + 5 * Math.sin(t * 1.7); p += f / RATE; const x = p % 1; c[i] = near * ((x < 0.3 ? 1 : -0.35) * 0.6 + (Math.random() - 0.5) * 0.4); }
      thin(c, n, 0.02, 0.2);
    }),
    // what moves in the air: a chord that breathes, whole turns in the length of the loop
    hum: (a) => loop(a, 12, (c, n) => {
      for (const [f, v, k] of [[110, 1, 1], [165, 0.6, 2], [220, 0.45, 3], [330, 0.2, 1], [440, 0.1, 2]]) for (let i = 0; i < n; i++) { const t = i / RATE; c[i] += v * Math.sin(TAU * f * t) * (0.6 + 0.4 * Math.sin(TAU * k * t / 12)); }
    }),
  };
  A.age = () => { const n = LT.on ? LT.era.n() : 0; return n ? [null, [['age25', 0.75], ['hooves', 0.9]], [['age85', 0.65], ['moped', 0.7]], [['hum', 0.5], ['birds', 0.9]]][n] : null; };
})();
