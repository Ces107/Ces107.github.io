// Teselo 1.9.0 «Ciudad», the city in real light: the sun over the city at this minute and the colours of its hour.
// M.light.sky = { sun(ms) -> {el, az} in radians, hour() -> the numbers of the shaders (engine.js) }. No drawing here.
(function () {
  'use strict';
  const M = window.M;
  if (!M) return;
  const LT = M.light = M.light || {}, RAD = Math.PI / 180;
  const lin = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  // '#rrggbb' or 'rgb(r,g,b)' -> three linear numbers
  function linOf(col, out) {
    const o = out || [0, 0, 0], s = String(col || '#808080');
    if (s[0] === '#') { const n = Number.parseInt(s.slice(1), 16); o[0] = lin((n >> 16 & 255) / 255); o[1] = lin((n >> 8 & 255) / 255); o[2] = lin((n & 255) / 255); return o; }
    const m = s.match(/[\d.]+/g) || [128, 128, 128];
    for (let i = 0; i < 3; i++) o[i] = lin(Number(m[i]) / 255);
    return o;
  }
  const clamp = (v) => Math.min(1, Math.max(0, v)), smooth = (v) => { v = clamp(v); return v * v * (3 - 2 * v); };
  const mix = (a, b, u) => a.map((v, i) => v + (b[i] - v) * u);

  // the standard low-precision solar position (Astronomical Almanac, about 0.01 degrees) for the city's own place
  function sun(ms) {
    const w = (M.look && M.look.where && M.look.where()) || [40, -new Date().getTimezoneOffset() / 4], d = ms / 864e5 - 10957.5;
    const g = (357.529 + 0.98560028 * d) * RAD, q = 280.459 + 0.98564736 * d;
    const L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD, e = (23.439 - 3.6e-7 * d) * RAD;
    const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)), dec = Math.asin(Math.sin(e) * Math.sin(L));
    const H = ((18.697374558 + 24.06570982441908 * d) * 15 + w[1]) * RAD - ra, lat = w[0] * RAD;
    const el = Math.asin(Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(H));
    const az = Math.atan2(-Math.sin(H), Math.tan(dec) * Math.cos(lat) - Math.sin(lat) * Math.cos(H));
    return { el: M.look && typeof M.look.force === 'number' ? M.look.force * RAD : el, az };
  }
  // a direction towards the light, in the city's own axes (x to the right of its grid, y down it, z up)
  function dirOf(az, el) {
    const ang = ((M.C && M.C.ang) || 0) * RAD, ca = Math.cos(ang), sa = -Math.sin(ang), E = Math.sin(az), N = Math.cos(az), c = Math.cos(el);
    return [(E * ca + N * sa) * c, (E * sa - N * ca) * c, Math.sin(el)];
  }

  /* three hours; between them the numbers are mixed. key = the sun's or the moon's light, up / side / low = the light of the sky from
     above, from the horizon and back from the ground, glow = the horizon on the sun's side, far = the mist at the end of the city */
  const DAY = { key: [2.75, 2.42, 1.9], up: [0.40, 0.52, 0.80], side: [0.33, 0.38, 0.52], low: [0.30, 0.24, 0.17], glow: [0.10, 0.09, 0.07], far: linOf('#cfe6f3'), zen: linOf('#5fa5e6'), hor: linOf('#e4f1fa') };
  const GOLD = { key: [3.6, 2.2, 1.2], up: [0.33, 0.34, 0.50], side: [0.25, 0.235, 0.34], low: [0.25, 0.16, 0.12], glow: [0.22, 0.10, 0.05], far: linOf('#f3a987'), zen: linOf('#6f6fc0'), hor: linOf('#ffb67a') };
  const NIGHT = { key: [0.13, 0.17, 0.33], up: [0.045, 0.058, 0.125], side: [0.036, 0.046, 0.104], low: [0.045, 0.044, 0.068], glow: [0.0, 0.0, 0.0], far: linOf('#22376e'), zen: linOf('#0c1638'), hor: linOf('#263d78') };
  const SAT = [1.04, 0.95, 0.86];   // how much colour is left: by day, at dusk, at night
  const CLOUD = { cloud: 0.55, fog: 0.7, rain: 0.85, storm: 1, snow: 0.6 };
  function hour(ms) {
    // while the street goes to another time (light/era.js) the light runs down to dusk, or up to it at night, and back
    const s = sun(ms || (M.look && M.look.clock ? M.look.clock() : Date.now())), dusk = LT.era ? LT.era.dusk() : 0, real = s.el / RAD, el = dusk ? real + ((real > 0 ? -3.4 : 3) - real) * dusk : real, th = (M.look && M.look.th) || { winA: 0 }, kind = (M.look && M.look.wx && M.look.wx.kind) || '';
    const n = smooth((-2.6 - el) / 5), g = (1 - n) * smooth((15 - el) / 11), wc = CLOUD[kind] || 0, o = {};
    for (const k of Object.keys(DAY)) o[k] = mix(mix(DAY[k], GOLD[k], g), NIGHT[k], n);
    // clouds: less sun, a greyer and brighter sky
    if (wc) {
      const grey = (o.up[0] + o.up[1] + o.up[2]) / 3;
      o.up = mix(o.up, [grey * 1.25, grey * 1.3, grey * 1.4], wc * 0.6); o.side = mix(o.side, [grey, grey, grey * 1.1], wc * 0.5);
      o.key = o.key.map((v) => v * (1 - 0.72 * wc));
    }
    // by day and dusk the sun, never so low that the whole city lies in one shadow; by night a moon in front, to the left, so the streets keep their shape
    const up = n < 0.5, e = up ? Math.max(19, el) : 47, az = up ? s.az : 205 * RAD;
    const dim = 1 - 0.85 * (1 - Math.abs(n - 0.5) * 2 > 0.7 ? (1 - Math.abs(n - 0.5) * 2 - 0.7) / 0.3 : 0);   // while the sun hands over to the moon neither throws a shadow
    o.key = o.key.map((v) => v * dim);
    o.dir = dirOf(az, e * RAD);
    o.sunSide = dirOf(s.az, 0);
    o.n = n; o.g = g; o.win = dusk ? th.winA + (Math.max(th.winA, n) - th.winA) * dusk : th.winA; o.up3 = M.clock ? M.clock.awake() : [1, 1, 1]; o.wet = kind === 'rain' || kind === 'storm' ? 1 : 0; o.snow = kind === 'snow' ? 1 : 0;
    o.sat = (SAT[0] + (SAT[1] - SAT[0]) * g) * (1 - n) + SAT[2] * n;
    o.mist = kind === 'fog' ? 0.75 : 0.2 + 0.12 * g;
    o.key2 = [Math.round(real / 2), Math.round(s.az / RAD / 2), kind, Math.round((th.winA || 0) * 20), o.up3.map((v) => Math.round(v * 50)).join('/')].join(':');   // another picture is due when this changes: 2 degrees of sun
    return o;
  }
  LT.sky = { sun, hour, linOf, smooth };
})();
