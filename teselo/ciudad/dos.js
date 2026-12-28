// Teselo 1.9.0 L9 F2: the page of whoever has no Teselo and points the camera at the other one's phone (https://cesio.es/teselo/dos/#XXXXXXXXXX). It is the
// game's own files (game/duo*.js, ask-board.js, facades.js); here is only what the app gives in the app: the store, sounds, the counts. Without a number in
// the address, or with one that is over, this phone can open a street itself: two people play with nothing installed on either.
// WHAT GOES OUT: the plays (duo.py) and three counts with nothing about who (open, share, install). WHAT STAYS on the phone: the seat, for two hours; and
// what the web game of the same address needs for the half of the house to be there (tz_duo_half). No cookie.
(function () {
  'use strict';
  const API = 'https://gamekit-api.onrender.com', E = window.TzEnds, K = window.TzLink, lang = window.ASK_LANG || 'en', T = (es, en, pt) => { if (lang === 'pt') return pt; return lang === 'es' ? es : en; };
  const ANDROID = /Android/i.test(navigator.userAgent || ''), here = /^(localhost|127\.0\.0\.1)$/.test(location.hostname), q = new URLSearchParams(location.search);
  const api = here ? 'ws://' + location.hostname + ':' + (Number(q.get('api')) || 8124) : API.replace('https', 'wss');   // a look at it on a developer's machine never reaches the real server
  const seen = {};
  // our own browsers are not counted: ?nosotros=1 once on any page of cesio.es, ?nosotros=0 undoes it; nor is a page on any other host
  const OURS = (() => { try { const q = new URLSearchParams(location.search).get('nosotros'); if (q !== null) localStorage.setItem('adivina:nosotros', q === '0' ? '0' : '1'); } catch (e) { /* closed store */ }
    try { return location.hostname !== 'cesio.es' || localStorage.getItem('adivina:nosotros') === '1'; } catch (e) { return false; } })();
  function count(ev) {   // each one once a visit
    if (seen[ev] || OURS) return;
    seen[ev] = 1;
    const body = JSON.stringify({ ev, city: 'dos', block: -1 });
    try { if (navigator.sendBeacon) navigator.sendBeacon(API + '/v1/city/web', new Blob([body], { type: 'text/plain' })); } catch (e) { /* not counted */ }
  }

  // ---------------- sounds: a few notes, made here (the game's own are in the app) ----------------
  let A = null;
  function note(f, at, ms, v, kind) {
    const o = A.createOscillator(), g = A.createGain(), t = A.currentTime + at / 1000;
    o.type = kind || 'triangle'; o.frequency.setValueAtTime(f, t);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + ms / 1000);
    o.connect(g); g.connect(A.destination); o.start(t); o.stop(t + ms / 1000 + 0.02);
  }
  const SOUND = { tap: () => note(620, 0, 60, 0.06), place: () => { note(210, 0, 90, 0.16); note(420, 0, 50, 0.05); }, soft: () => note(330, 0, 90, 0.05), swoosh: () => { note(300, 0, 90, 0.08); note(450, 60, 110, 0.07); },
    clear: (n) => { for (let i = 0; i < 3; i++) note([523, 659, 784][i] * (n > 1 ? 1.122 : 1), i * 60, 210, 0.1); }, unlock: () => [523, 659, 784, 1047].forEach((f, i) => note(f, i * 75, 300, 0.1)),
    fanfare: () => [523, 523, 659, 784, 659, 784, 1047].forEach((f, i) => note(f, i * 110, 330, 0.11)), lose: () => [392, 349, 311].forEach((f, i) => note(f, i * 170, 300, 0.08)) };
  function cue(k, n) {
    try { if (!A) { const C = window.AudioContext || window.webkitAudioContext; if (!C || (navigator.userActivation && !navigator.userActivation.hasBeenActive)) return; A = new C(); } if (A.state === 'suspended') A.resume().catch(() => null); if (SOUND[k]) SOUND[k](n); } catch (e) { /* silence */ }
  }
  const BUZZ = { land: 12, clear: [14, 30, 18], win: [20, 40, 20, 40, 30], bad: [10, 40, 10] };
  const buzz = (k) => { try { if (navigator.vibrate && navigator.userActivation && navigator.userActivation.hasBeenActive) navigator.vibrate(BUZZ[k] || 10); } catch (e) { /* no motor */ } };

  // ---------------- what the page has instead of the app ----------------
  const hl = { es: 'es', en: 'en', pt: 'pt-BR' }[lang];
  const store = (seed) => ({ href: ANDROID ? K.store('dos', { hl }) : '../?utm_source=share&utm_campaign=dos', tap() {
    count('install');
    try { if (seed) localStorage.setItem('tz_duo_half', JSON.stringify({ s: seed, at: Date.now() })); } catch (e) { /* its street begins without it */ }
  } });
  const copied = (u) => Promise.resolve(navigator.clipboard ? navigator.clipboard.writeText(u) : null);
  const share = (u) => { count('share'); const text = T('Juega conmigo ahora: ', 'Play with me now: ', 'Joga comigo agora: ') + u; return navigator.share ? navigator.share({ text }) : copied(u); };
  function full() {
    const d = document.documentElement;
    if (ANDROID && d.requestFullscreen) { try { Promise.resolve(d.requestFullscreen({ navigationUI: 'hide' })).catch(() => null); } catch (e) { /* it plays with the bar */ } }
  }
  let D = null;
  function start() {
    const p = K.parse(location.href), id = p && p.kind === 'dos' ? p.id : '', old = window.TzDuo.kept(id), k = old && old.over && !id ? null : old;   // no code in the address and the last game over: a new street
    const won = Math.max(0, Math.min(12, Number(localStorage.getItem('tz_duo_n')) || 0));
    D = window.TzDuo.open({ el: document.getElementById('dos'), lang, url: api, art: 'app/', id: k ? k.id : id, key: k ? k.key : '', won, cue, buzz, full, share, store,
      link: (x) => K.make('dos', { id: x }).url,
      prize() { try { localStorage.setItem('tz_duo_n', String(Math.min(12, won + 1))); } catch (e) { /* it begins again at the first */ } return ''; },
      track(x) { if (x === 'open') count('open'); },
      close() { location.href = '../'; } });
    window.DUO = D;   // for whoever looks at this page
  }
  window.addEventListener('hashchange', () => { if (D) D.close(false); });
  try { start(); } catch (e) { E.say('dos'); throw e; }
})();
