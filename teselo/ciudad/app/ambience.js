/* Teselo 1.9.0 the sound of the place: far traffic and a bicycle bell by day, sparrows in the morning, crickets on a summer night, a low
 * wind on a winter one, rain when it rains in the real city. Four loops of 12-14 s (ambience-pack.js, made by tools/ambience.py from CC0
 * recordings: products/gamekit/CREDITS.md), read a while after the city has opened; the wind is made here.
 *   Two at a time at most, crossfaded in 2 s; louder nearer, full down in the street (light/walk.js), always far under the game's cues.
 *   On the game's own AudioContext and master (gamekit sfx.js): its switch, its volume and the background stop this too. Silent in a duel,
 *   under the giant's page, in a 'light' body, and until the player has touched the screen. HQ: city.sound.place (true).
 *   M.ambience = { want() -> [[loop, share], ...] for this minute, cfg } */
(function () {
  'use strict';
  const M = window.M;
  if (!M) return;
  const CFG = { gain: 0.55, far: 0.25, near: 0.6, street: 1, wait: 4000 }, FADE = 0.65;   // FADE: the time constant of a 2 s crossfade
  const bufs = {}, on = {};             // decoded loops; name -> { src, g } that sounds now
  let asked = false, decoding = false, touched = false, shut = false, every = 0;
  M.ambience = { want, cfg: CFG };

  function allowed() {
    if (M.body === 'light') return false;
    try { return !M.B || !M.B.cfg || M.B.cfg('city.sound.place', true) !== false; } catch (e) { return true; }   // no config: as shipped
  }
  function host() {
    try { const p = window.parent; if (p && p !== window && p.GamekitSfx) return p.GamekitSfx; } catch (e) { /* another origin */ }
    return window.GamekitSfx || null;
  }
  // -> { a, out } while the game may sound, else null: muted, no context yet or one that waits for a touch
  function audio() {
    const h = host(), a = h && typeof h.ctx === 'function' ? h.ctx() : null;
    if (!a || a.state !== 'running') return null;
    return { a, out: (typeof h.master === 'function' && h.master()) || a.destination };
  }

  // ---------------- what sounds now ----------------
  const clamp = (v) => Math.min(1, Math.max(0, v));
  // May to September of the city's own hemisphere
  const summer = () => { const m = M.clock ? M.clock.month() : new Date().getMonth(); return M.clock && M.clock.south() ? m >= 10 || m <= 2 : m >= 4 && m <= 8; };
  function want() {
    const L = M.look || {}, th = L.th || { d: 1, el: 45 }, wx = (L.wx && L.wx.kind) || '', h = M.clock ? M.clock.hour() : new Date().getHours(), d = clamp(th.d);
    const age = M.ambience.age ? M.ambience.age() : null;      // another time (light/era-sound.js): its own two
    if (age) return age;
    if (wx === 'rain' || wx === 'storm') return [['rain', wx === 'storm' ? 1 : 0.85], d > 0.5 ? ['day', 0.4] : ['wind', wx === 'storm' ? 0.9 : 0.4]];
    if (wx === 'snow') return [['wind', 0.6], ['day', 0.25 * d]];
    if (h < 11 && th.el > -7 && th.el < 24) return [['birds', 1], d > 0.5 ? ['day', 0.45] : ['wind', 0.2]];
    if (d > 0.5) return [['day', h > 14 && h < 17 ? 0.7 : 1], ['birds', 0.3]];
    if (d > 0.12) return [['day', 0.6], summer() ? ['night', 0.35] : ['wind', 0.4]];
    return summer() ? [['night', 0.9], ['day', 0.18]] : [['wind', 0.7], ['day', h < 1 || h >= 21 ? 0.25 : 0.1]];
  }
  const quietNow = () => shut || document.hidden || !M.C || M.scene === 'duel' || (M.scene === 'sheet' && M.under === 'duel') || !(M.scene === 'map' || M.scene === 'sheet' || M.scene === 'walk') || !!document.querySelector('.gg-frame');
  // how near the eye is
  function near() {
    if (M.light && M.light.walk && M.light.walk.on) return CFG.street;
    const u = clamp(((M.cam && M.cam.z) || 1) / 2.6 - 0.35);
    return (CFG.far + (CFG.near - CFG.far) * u) * (M.scene === 'sheet' ? 0.5 : 1);
  }

  // ---------------- the loops ----------------
  function ask() {
    if (asked) return;
    asked = true;
    const s = document.createElement('script');   // waits: nobody; until it comes, and if it never does, the city is quiet
    s.src = 'ambience-pack.js'; s.async = true;
    s.onload = () => s.remove();
    s.onerror = () => { s.remove(); };  // without the file the city is quiet, as it was
    document.head.appendChild(s);
  }
  function bytes(b64) {
    const bin = atob(b64), u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.codePointAt(i);
    return u.buffer;
  }
  function decode(a, name) {
    const P = window.CITY_AMBIENCE, x = P && P.l[name];
    if (!x || decoding || name in bufs) return;
    decoding = true;
    const done = (b) => { bufs[name] = b || null; decoding = false; };   // one that this WebView cannot read stays silent
    try { const p = a.decodeAudioData(bytes(x.o), done, () => done(null)); if (p && p.catch) p.catch(() => {}); } catch (e) { done(null); }
  }
  // the wind: eight seconds of soft noise, its two ends mixed; a filter that opens and closes slowly makes the gusts
  function windBuf(a) {
    if (bufs.wind) return bufs.wind;
    const r = a.sampleRate, n = r * 8, m = r, b = a.createBuffer(1, n, r), c = b.getChannelData(0), tail = new Float32Array(m);
    let v = 0;
    for (let i = 0; i < n + m; i++) { v = v * 0.985 + (Math.random() * 2 - 1) * 0.015; if (i < n) c[i] = v; else tail[i - n] = v; }
    for (let i = 0; i < m; i++) { const u = i / m; c[i] = c[i] * Math.sqrt(u) + tail[i] * Math.sqrt(1 - u); }
    bufs.wind = b;
    return b;
  }
  function start({ a, out }, name) {
    const own = M.ambience.make && M.ambience.make[name];
    if (own && !bufs[name]) bufs[name] = own(a);
    const b = name === 'wind' ? windBuf(a) : bufs[name];
    if (!b) { if (name !== 'wind') { ask(); decode(a, name); } return null; }
    const src = a.createBufferSource(), g = a.createGain(), more = [];
    src.buffer = b; src.loop = true; g.gain.value = 0;
    if (name === 'wind') {
      const f = a.createBiquadFilter(), lfo = a.createOscillator(), k = a.createGain();
      f.type = 'lowpass'; f.frequency.value = 320; lfo.frequency.value = 0.07; k.gain.value = 170;
      lfo.connect(k); k.connect(f.frequency); src.connect(f); f.connect(g); lfo.start(); more.push(lfo);
      src.start();
    } else {
      const pad = own ? 0 : window.CITY_AMBIENCE.pad, s = own ? b.duration : window.CITY_AMBIENCE.l[name].s;
      src.loopStart = pad; src.loopEnd = pad + s;
      src.connect(g); src.start(0, pad + Math.random() * s);
    }
    g.connect(out);
    return on[name] = { a, src, g, more, level: 0 };
  }
  function stop(name, secs) {
    const x = on[name];
    if (!x) return;
    delete on[name];
    try {
      x.g.gain.cancelScheduledValues(x.a.currentTime);
      x.g.gain.setTargetAtTime(0, x.a.currentTime, secs / 3);
      for (const s of [x.src, ...x.more]) s.stop(x.a.currentTime + secs);
      x.src.onended = () => { try { x.g.disconnect(); } catch (e) { /* gone with its context */ } };
    } catch (e) { /* the context was closed: nothing sounds */ }
  }
  function silence(secs) { for (const n of Object.keys(on)) stop(n, secs); }
  const WIND = 1.6;                     // the made noise is softer than the recordings
  function step() {
    if (!touched) return;
    if (quietNow() || !allowed()) { silence(M.scene === 'duel' ? 0.4 : 0.8); return; }
    const io = audio();
    if (!io) { silence(0.2); return; }
    const l = want().filter((x) => x[1] > 0.02), names = new Set(l.map((x) => x[0])), k = near() * CFG.gain;
    for (const n of Object.keys(on)) if (!names.has(n) || on[n].a !== io.a) stop(n, 2);
    for (const [n, v] of l) {
      const x = on[n] || start(io, n), level = v * k * (n === 'wind' ? WIND : 1);
      if (x && Math.abs(level - x.level) > 0.004) { x.level = level; x.g.gain.setTargetAtTime(level, io.a.currentTime, FADE); }
    }
  }
  function begin() {
    if (every || !allowed()) return;
    // the game was touched before the city opened: its context runs already. Opened alone: after the first touch here
    const h = host(), a = h && h.ctx ? h.ctx() : null;
    if (a && a.state === 'running') touched = true;
    every = setInterval(() => { try { step(); } catch (e) { clearInterval(every); silence(0.1); if (M.report) M.report('ambience', e); } }, 700);
  }
  window.addEventListener('pointerdown', () => { touched = true; shut = false; }, { passive: true });
  document.addEventListener('visibilitychange', () => { if (document.hidden) silence(0.1); });
  window.addEventListener('pagehide', () => { shut = true; silence(0.1); });
  if (M.on) {
    M.on('boot', () => setTimeout(begin, CFG.wait));
    M.on('close', () => { shut = true; silence(0.5); });
    M.on('resume', () => { shut = false; });
    M.on('scene', () => { if (every && M.scene === 'duel') silence(0.4); });
    M.on('rest', () => { silence(0.1); for (const n of Object.keys(bufs)) delete bufs[n]; });
  }
  if (Array.isArray(M.loaded)) M.loaded.push('ambience');
})();
