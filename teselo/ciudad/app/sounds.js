/* Teselo 1.5.0 «Ciudad» sounds (S11 owns this file): the city's own short clips for moments the game had no cue for.
 * Clips: Kenney (www.kenney.nl, CC0) Casino Audio, Impact Sounds, Music Jingles, Sci-fi Sounds, levelled and encoded
 * to mono Ogg Opus by S11's make_city_sfx.py into sounds-pack.js (base64, 25 KB of audio), loaded after boot.
 *
 *   M.sfx(name)  core's wrapper keeps working for the game's cues; these names now play the city's clips:
 *     'rent'      coins piling up (rent collected)            'build'     a floor built (a wooden thunk, two variants)
 *     'capture'   a short fanfare (a block taken)              'whirr'     the rival's robot arm moving a piece
 *     'bell'      the night report arrived                     'guardian'  a guardian (landmark boss) steps in
 *   Until the clips are decoded a city name falls back to the nearest game cue (coin, thud, fanfare, whoosh, unlock,
 *   powerup). The clips play on the game's own AudioContext and master (GamekitSfx.ctx() / .master() in the parent):
 *   the game's mute and volume apply; in a plain browser a context of its own after the first tap.
 * Auto (cfg.auto, default on: nobody has to call them): 'meta:collect' n > 0 -> rent; 'coins' with why 'floor' and n < 0
 * -> build; 'duel:done' won -> capture; 'world:report' fresh > 0 -> bell; 'duel:start' against a guardian -> guardian;
 * the rival's arm starting a move (M.duel.G.rmv, checked in the over layer) -> whirr. The same name twice inside its
 * gap (GAP ms) plays once, so a module calling M.sfx('whirr') itself never doubles it. */
(function () {
  'use strict';
  const M = window.M;
  if (!M) return;
  const SN = M.sounds = M.sounds || {};
  const CFG = { auto: true, gain: 1, armPoll: true };
  SN.cfg = CFG;
  const NAMES = { rent: ['rent'], build: ['build', 'build2'], capture: ['capture'], whirr: ['whirr'], bell: ['bell'], guardian: ['guardian'] };
  const FALLBACK = { rent: 'coin', build: 'thud', capture: 'fanfare', whirr: 'whoosh', bell: 'unlock', guardian: 'powerup' };
  const GAP = { rent: 250, build: 120, capture: 700, whirr: 150, bell: 900, guardian: 900 };
  const JIT = { rent: 0.04, build: 0.06, whirr: 0.05 };   // a little pitch jitter where the clip repeats
  const bufs = {}, last = {}, turn = {};
  let own = null, packAsked = false, decoding = false, decodedAll = false;

  /* the game's audio (same origin in the app); a plain browser makes its own after a gesture */
  function host() {
    try {
      const p = window.parent;
      if (p && p !== window && p.GamekitSfx) return p.GamekitSfx;
    } catch (e) { /* a parent of another origin cannot be read: no shared audio */ }
    return window.GamekitSfx || null;
  }
  const OUT = { a: null, out: null };
  function out() {
    const h = host();
    if (h && typeof h.ctx === 'function') {
      const a = h.ctx();
      if (!a) return null;   // muted, or the game's context is being made (the next call has it)
      OUT.a = a; OUT.out = (typeof h.master === 'function' && h.master()) || a.destination;
      return OUT;
    }
    if (!own) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      own = new AC();
    }
    if (own.state === 'suspended') own.resume().catch(() => {});
    OUT.a = own; OUT.out = own.destination;
    return OUT;
  }

  /* the pack: a script added after boot (never on the first frame) */
  function askPack() {
    if (packAsked || window.CITY_SFX) { decodeSoon(); return; }
    packAsked = true;
    const s = document.createElement('script');
    s.src = 'sounds-pack.js';
    s.async = true;
    s.onload = decodeSoon;
    s.onerror = () => { packAsked = false; };   // offline cache miss: the game's cues stand in
    window.TzEnds.clock(20000, s.onerror);
    document.head.appendChild(s);
  }
  function bytes(b64) {
    const bin = atob(b64), u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.codePointAt(i);
    return u.buffer;
  }
  // one clip at a time, a moment apart (decoding is off the main thread, the base64 is not)
  function decodeSoon() {
    if (decoding || decodedAll || !window.CITY_SFX) return;
    const o = out();
    if (!o) { setTimeout(decodeSoon, 1500); return; }
    const todo = Object.keys(window.CITY_SFX).filter((n) => !(n in bufs));   // a failed clip stays null (not retried)
    if (!todo.length) { decodedAll = true; return; }
    decoding = true;
    const nm = todo[0], next = () => { decoding = false; setTimeout(decodeSoon, 40); };
    const done = (b) => { bufs[nm] = b || null; next(); };
    try {
      const p = o.a.decodeAudioData(bytes(window.CITY_SFX[nm]), done, () => done(null));
      if (p && p.catch) p.catch(() => {});
    } catch (e) {
      if (M.report) M.report('sounds ' + nm, e);   // a clip the WebView cannot decode: its fallback cue plays
      done(null);
    }
  }

  /* -> true when a clip played (or was swallowed inside its gap) */
  function play(name) {
    const list = NAMES[name];
    if (!list) return false;
    const now = Date.now();
    if (last[name] && now - last[name] < GAP[name]) return true;
    const o = out();
    if (!o) return false;
    const t = turn[name] = ((turn[name] || 0) + 1) % list.length, b = bufs[list[t]];
    if (!b) { askPack(); return false; }
    last[name] = now;
    const s = o.a.createBufferSource(), g = o.a.createGain();
    s.buffer = b;
    if (JIT[name]) s.playbackRate.value = 1 + (Math.random() * 2 - 1) * JIT[name];
    g.gain.value = Math.max(0, Math.min(2, Number(CFG.gain) || 1));
    s.connect(g);
    g.connect(o.out);
    s.onended = () => { try { g.disconnect(); } catch (e) { /* already gone with the context */ } };
    s.start();
    return true;
  }
  SN.play = play;
  SN.names = Object.keys(NAMES);

  /* M.sfx: the city's names first, everything else as before */
  const base = M.sfx;
  function sfx(name, a, b) {
    if (NAMES[name]) {
      if (play(name)) return;
      if (base) base(FALLBACK[name], a, b);
      return;
    }
    if (base) base(name, a, b);
  }
  M.sfx = sfx;

  /* ---------------------------------------------------------------- the moments, by the bus ------------------------- */
  const later = (name, ms) => setTimeout(() => sfx(name), ms);
  let armRef = null;
  // the rival's arm: a new move object = a new reach for a piece
  function armLayer() {
    if (!CFG.auto || !CFG.armPoll || M.scene !== 'duel') { armRef = null; return; }
    const G = M.duel && M.duel.G, m = G && G.rmv;
    if (m && m !== armRef) sfx('whirr');
    armRef = m || null;
  }
  if (M.layers && Array.isArray(M.layers.over)) M.layers.over.push(armLayer);
  if (M.on) {
    M.on('boot', () => {
      try {
        if (M.B && typeof M.B.cfg === 'function') Object.assign(CFG, M.B.cfg('city.sounds', CFG));
      } catch (e) { /* the shipped numbers stay */ }
      setTimeout(askPack, 2500);
    });
    M.on('meta:collect', (d) => { if (CFG.auto && d && d.n > 0) sfx('rent'); });
    M.on('coins', (d) => { if (CFG.auto && d && d.why === 'floor' && d.n < 0) later('build', 120); });
    M.on('duel:done', (d) => { if (CFG.auto && d && d.won) later('capture', 260); });
    M.on('world:report', (d) => { if (CFG.auto && d && d.fresh > 0) sfx('bell'); });
    M.on('duel:start', (d) => {
      const o = d && d.opp;
      if (CFG.auto && o && (o.kind === 'guardian' || o.guard)) later('guardian', 450);
    });
  }
  if (Array.isArray(M.loaded)) M.loaded.push('sounds');
})();
