// Tu rastro: how the tile sounds. Clay, brush and fire, all made here. Quiet; without audio everything is a silent no.
(function (root) {
  'use strict';
  const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21], ROOT = 392, LOUD = 0.5;
  // a glazed bowl struck with a stick: partials that do not agree, [ratio, loudness, seconds]
  const BOWL = [[1, 0.5, 0.75], [2.32, 0.26, 0.4], [4.25, 0.13, 0.2], [6.63, 0.06, 0.1]];
  let ac = null, bus = null, enabled = true, hiss = null, embers = null, burning = null, brush = null, brushAt = 0;
  const live = new Set();

  function ready() {   // null when there is nothing to play on
    if (!ac || !enabled || document.hidden) { return null; }
    if (ac.state !== 'running') { const p = ac.resume(); if (p && p.catch) { p.catch(() => {}); } }
    if (!bus) { bus = ac.createGain(); bus.gain.value = LOUD; bus.connect(ac.destination); }
    return ac;
  }
  const safe = (f) => function (a, b) { try { f(a, b); } catch (e) { /* no sound is never a fault of the game */ } };
  const unit = (v) => (v > 0 ? Math.min(1, v) : 0);

  function noise() {
    if (hiss) { return hiss; }
    hiss = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const d = hiss.getChannelData(0);
    for (let i = 0; i < d.length; i++) { d[i] = Math.random() * 2 - 1; }
    return hiss;
  }
  function crumbs() {   // four seconds of small cracks at uneven moments, with nothing between them
    if (embers) { return embers; }
    const rate = ac.sampleRate, n = rate * 4;
    embers = ac.createBuffer(1, n, rate);
    const d = embers.getChannelData(0);
    for (let at = 0; at < n - rate * 0.06;) {
      const loud = 0.15 + 0.85 * Math.pow(Math.random(), 3), fall = rate * (0.0015 + 0.008 * Math.random()), len = Math.floor(fall * 6);
      let low = 0;
      for (let i = 0; i < len; i++) { low += ((Math.random() * 2 - 1) - low) * 0.45; d[at + i] += low * loud * Math.exp(-i / fall); }
      at += Math.floor(rate * (0.008 + 0.13 * Math.pow(Math.random(), 2)));
    }
    return embers;
  }
  function start(src, at, end) {
    live.add(src); src.onended = () => { live.delete(src); };
    src.start(at); if (end) { src.stop(end); }
    return src;
  }
  function envelope(at, top, rise, fall) {
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(top, at + rise); g.gain.exponentialRampToValueAtTime(0.0001, at + rise + fall);
    g.connect(bus);
    return g;
  }
  function loop(buffer, kind, hz, q) {   // a loop that begins silent
    const src = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    src.buffer = buffer; src.loop = true; f.type = kind; f.frequency.value = hz; f.Q.value = q; g.gain.value = 0;
    src.connect(f); f.connect(g); g.connect(bus); start(src, ac.currentTime);
    return { src, f, g };
  }
  function puff(at, kind, from, to, top, rise, fall) {   // a breath of noise whose colour moves
    const src = ac.createBufferSource(), f = ac.createBiquadFilter();
    src.buffer = noise(); src.loop = true; f.type = kind; f.Q.value = 0.7;
    f.frequency.setValueAtTime(from, at); f.frequency.exponentialRampToValueAtTime(to, at + rise + fall);
    src.connect(f); f.connect(envelope(at, top, rise, fall)); start(src, at, at + rise + fall + 0.05);
  }
  function strike(hz, at, loud, short) {
    for (const [ratio, part, time] of BOWL) {
      const o = ac.createOscillator();
      o.frequency.value = Math.min(12000, hz * ratio);
      o.connect(envelope(at, part * loud, 0.002, time * (short || 1))); start(o, at, at + time * (short || 1) + 0.05);
    }
    puff(at, 'bandpass', 3200, 1800, 0.12 * loud, 0.001, 0.018);
  }
  function thud(at, hz, loud) {   // unglazed, thick, no ring
    const o = ac.createOscillator();
    o.frequency.setValueAtTime(hz, at); o.frequency.exponentialRampToValueAtTime(hz * 0.6, at + 0.12);
    o.connect(envelope(at, loud, 0.003, 0.15)); start(o, at, at + 0.2);
    puff(at, 'lowpass', 900, 300, loud * 0.5, 0.002, 0.05);
  }
  const note = (i) => ROOT * Math.pow(2, (SCALE[i % SCALE.length] + 24 * Math.floor(i / SCALE.length)) / 12);

  function hush(cut) {   // everything ends now, with a very short fade so it does not click; cut = the page is leaving, no time for a fade
    burning = brush = null;
    if (!ac || !bus) { live.clear(); return; }
    const t = ac.currentTime, b = bus;
    bus = null;
    if (cut === true) { b.disconnect(); }
    b.gain.cancelScheduledValues(t); b.gain.setValueAtTime(LOUD, t); b.gain.linearRampToValueAtTime(0, t + 0.03);
    for (const src of live) { try { src.stop(t + 0.04); } catch (e) { /* already over */ } }
    live.clear();
    setTimeout(() => { try { b.disconnect(); } catch (e) { /* gone */ } }, 120);
  }

  root.Trace = root.Trace || {};
  root.Trace.sound = {
    on: safe((yes) => { enabled = !!yes; if (!enabled) { hush(); } }),
    wake: safe(() => {   // inside the first touch: only then may a phone make sound
      const Audio = root.AudioContext || root.webkitAudioContext;
      if (!ac && Audio) { ac = new Audio(); }
      ready();
    }),
    mark: safe((order, n) => {
      if (!ready()) { return; }
      const t = ac.currentTime + 0.005, i = Math.max(0, Math.trunc(Number(order) || 0) - 1);
      strike(note(i), t, 0.5);
      if (order === n) { strike(note(i) * 1.5, t + 0.09, 0.3); }
    }),
    crackle: safe((level) => {
      const v = unit(level);
      if (v === 0) {
        if (burning) { const t = ac.currentTime; burning.g.gain.setTargetAtTime(0, t, 0.06); burning.src.stop(t + 0.4); burning = null; }
        return;
      }
      if (!ready()) { return; }
      if (!burning) { burning = loop(crumbs(), 'lowpass', 900, 0.5); burning.level = 0; }
      if (Math.abs(v - burning.level) < 0.02) { return; }
      const t = ac.currentTime;
      burning.level = v;
      burning.g.gain.setTargetAtTime(0.06 + 0.5 * v * v, t, 0.12); burning.f.frequency.setTargetAtTime(700 + 1500 * v, t, 0.12); burning.src.playbackRate.setTargetAtTime(0.75 + 0.55 * v, t, 0.12);
    }),
    draw: safe((speed) => {   // fades by itself when it is no longer called
      const v = unit(speed);
      if ((v === 0 && !brush) || !ready()) { return; }
      const t = ac.currentTime;
      if (v > 0 && t - brushAt < 0.03 && brush) { return; }
      if (!brush) { brush = loop(noise(), 'bandpass', 1300, 0.8); }
      brushAt = t;
      const g = brush.g.gain;
      g.cancelScheduledValues(t); g.setTargetAtTime(0.045 * v, t, 0.04); g.setTargetAtTime(0, t + 0.14, 0.05);
      brush.f.frequency.setTargetAtTime(1000 + 1100 * v, t, 0.06);
    }),
    dead: safe(() => {
      if (!ready()) { return; }
      const t = ac.currentTime + 0.005;
      puff(t, 'bandpass', 3600, 500, 0.2, 0.03, 0.55); thud(t + 0.1, 120, 0.4);
    }),
    stuck: safe(() => {
      if (!ready()) { return; }
      const t = ac.currentTime + 0.005;
      thud(t, 170, 0.3); thud(t + 0.15, 145, 0.24);
    }),
    done: safe((left) => {   // more fuse to spare, more bowls
      if (!ready()) { return; }
      const t = ac.currentTime + 0.12, n = 3 + Math.round(unit(left) * 4);
      for (let i = 0; i < n; i++) { strike(note(i + 3), t + i * 0.1, 0.34 + (i === n - 1 ? 0.12 : 0), i === n - 1 ? 1.6 : 1); }
    }),
    fire: safe(() => {   // the kiln, as long as the return: a breath in, cracks, and the glaze ticking as it cools
      if (!ready()) { return; }
      const t = ac.currentTime + 0.005, src = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
      puff(t, 'lowpass', 160, 420, 0.3, 0.9, 1.5);
      src.buffer = crumbs(); src.loop = true; f.type = 'lowpass'; f.frequency.value = 1500;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.35, t + 0.8); g.gain.setValueAtTime(0.35, t + 1.9); g.gain.linearRampToValueAtTime(0, t + 3.4);
      src.connect(f); f.connect(g); g.connect(bus); start(src, t, t + 3.5);
      for (let i = 0; i < 6; i++) { strike(1500 + 1400 * Math.random(), t + 2.2 + i * 0.28 + 0.12 * Math.random(), 0.07, 0.35); }
      strike(ROOT, t + 4, 0.4, 1.5);
    }),
    stop: safe(() => hush())
  };

  const away = safe(() => { hush(true); if (ac && ac.state === 'running') { const p = ac.suspend(); if (p && p.catch) { p.catch(() => {}); } } });
  root.addEventListener('pagehide', away);
  document.addEventListener('visibilitychange', () => { if (document.hidden) { away(); } });
})(window);
