// Pinta la calle: how it sounds. Paint, glass, wood and a brush, all made here; quiet, and nothing at all when the game is muted.
//   PaintSound.pour(from, to, seconds)  the note rises as the jar fills (units)     lift() put() no() knock() brush(seconds) star(i)
(function (root) {
  'use strict';
  const Audio = root.AudioContext || root.webkitAudioContext;
  let ac = null, bus = null, hiss = null, mute = () => false;
  function open() {
    if (ac || !Audio || mute() || root.document.hidden) { return; }
    ac = new Audio(); bus = ac.createGain(); bus.gain.value = 0.55; bus.connect(ac.destination);
    root.document.addEventListener('visibilitychange', () => { const p = root.document.hidden ? ac.suspend() : null; if (p) { p.catch(() => {}); } });
  }
  function ready() {
    if (!Audio || mute() || root.document.hidden) { return null; }
    open();
    if (ac.state !== 'running') { const p = ac.resume(); if (p && p.catch) { p.catch(() => {}); } }
    return ac;
  }
  const safe = (f) => (...a) => { try { if (ready()) { f(ac.currentTime + 0.004, ...a); } } catch (e) { /* no sound is never a fault of the game */ } };
  function noise() {
    if (!hiss) { hiss = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = hiss.getChannelData(0); for (let i = 0; i < d.length; i++) { d[i] = Math.random() * 2 - 1; } }
    return hiss;
  }
  // a tone from f0 to f1, loud at once and dying in s seconds
  function tone(t, f0, f1, loud, s, type) {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type || 'sine'; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + s);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(loud, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0008, t + s);
    o.connect(g); g.connect(bus); o.start(t); o.stop(t + s + 0.02);
  }
  function air(t, kind, [f0, f1, q], loud, s, slow) {
    const rise = slow || 0.02, n = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    n.buffer = noise(); n.loop = true; f.type = kind; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.linearRampToValueAtTime(f1, t + s);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(loud, t + rise); g.gain.setValueAtTime(loud, t + Math.max(rise, s * 0.7)); g.gain.linearRampToValueAtTime(0, t + s);
    n.connect(f); f.connect(g); g.connect(bus); n.start(t, Math.random() * 0.5); n.stop(t + s + 0.02);
  }
  const high = (v) => 330 * Math.pow(2, v * 0.42);   // the air left in the jar is what sings: less of it, higher
  root.PaintSound = {
    init(f) { mute = f; },
    // to open the sound takes a phone long enough to be felt under a finger: it is done in a pause before the first tap
    ahead() { try { open(); if (ac) { noise(); } } catch (e) { /* no sound is never a fault of the game */ } },
    lift: safe((t) => { tone(t, 1500, 1720, 0.05, 0.09); tone(t, 3150, 3300, 0.018, 0.06); }),
    put: safe((t) => { tone(t, 880, 700, 0.05, 0.08); air(t, 'lowpass', [500, 200, 0.5], 0.05, 0.05); }),
    no: safe((t) => { tone(t, 230, 190, 0.09, 0.09, 'triangle'); tone(t + 0.08, 210, 170, 0.07, 0.1, 'triangle'); }),
    pour: safe((t, from, to, s) => {
      const a = high(from), b = high(to);
      air(t, 'bandpass', [a * 2.2, b * 2.4, 3.2], 0.16, s + 0.05, 0.03); air(t, 'bandpass', [a * 5, b * 5.4, 1.2], 0.028, s, 0.03);
      const n = Math.max(3, Math.round(s / 0.052));
      for (let i = 0; i < n; i++) { const k = i / n, f = (a + (b - a) * k) * (0.96 + Math.random() * 0.1); tone(t + s * k + Math.random() * 0.012, f, f * 1.5, 0.075, 0.06); }
      tone(t + s, b * 1.05, b * 1.9, 0.07, 0.08);
    }),
    knock: safe((t) => { tone(t, 250, 150, 0.34, 0.1, 'triangle'); tone(t, 620, 420, 0.1, 0.05); air(t, 'lowpass', [1800, 400, 0.6], 0.22, 0.045); tone(t + 0.05, 200, 140, 0.12, 0.08, 'triangle'); }),
    brush: safe((t, s, n) => { const k = n || 4; for (let i = 0; i < k; i++) { air(t + (s * i) / k, 'bandpass', i % 2 ? [2600, 1700, 0.9] : [1700, 2700, 0.9], 0.05, (s / k) * 0.92, s / k * 0.3); } }),
    star: safe((t, i) => { const f = 523 * Math.pow(2, [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26][Math.min(11, i)] / 12); tone(t, f, f, 0.12, 0.42); tone(t, f * 2, f * 2, 0.045, 0.25); })
  };
  root.document.addEventListener('visibilitychange', () => { if (root.document.hidden && ac && ac.state === 'running') { const p = ac.suspend(); if (p && p.catch) { p.catch(() => {}); } } });
}(window));
