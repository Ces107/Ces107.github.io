// Radio: a real station plays live; you tap its country on the map. Five stations a round. The phone connects straight to the station.
(function () {
  'use strict';
  const ALL = window.RadioStations, O = window.LabOffer, K = window.LabKit, BEST = 5, ROUND = 5, WAIT = 6000, TRIES = 5, KEY = 'tz-radio', $ = (id) => document.getElementById(id);
  let L = null;
  try { L = window.parent !== window && window.parent.TzLab ? window.parent.TzLab : null; } catch (e) { L = null; }   // another origin: on its own
  const words = window.RadioWords((L && L.lang) || navigator.language), T = words.t, I = words.i;
  const sfx = (n) => { if (L && L.sfx) { L.sfx(n); } };
  document.documentElement.lang = words.lang; document.title = T('name'); $('live').lastElementChild.textContent = T('live');

  // ---- words and button ----
  function say(a, b, c) { $('more').classList.remove('lab-best', 'lab-new'); $('more').hidden = false; $('won').classList.remove('lab-coins'); $('ribbon').textContent = ''; $('quiet').hidden = true; $('say').textContent = a || ''; $('more').textContent = b || ''; $('won').textContent = c || ''; }
  function prize(c, got) { $('prize').hidden = !c; $('prize').textContent = String(c); $('prize').classList.toggle('lab-got', !!got); }
  function button(k, act) {   // when one label takes another's place, the second tap of a double one does not press it
    const b = $('go'), at = !b.disabled && b.dataset.k && b.dataset.k !== k ? performance.now() + 450 : 0;
    b.classList.toggle('off', !k); b.disabled = !k; b.dataset.k = k;
    if (k) { b.textContent = T(k); b.onclick = () => { if (performance.now() >= at) { act(); } }; }
  }

  // ---- the radio: one player; it fades in and out, and it is silent at once when the page goes ----
  const audio = new Audio(), arcs = [...$('live').querySelectorAll('path')];
  let call = 0, step = 0, late = 0, fade = 0, loud = 1, heard = null, lost = null;
  audio.preload = 'none';
  function music(rest) {   // the game's own music rests while the radio plays
    try { const m = window.parent !== window && window.parent.GamekitMusic && window.parent.GamekitMusic.last; if (m && m.hold) { m.hold('radio', rest); } } catch (e) { /* on its own, or the page around is leaving */ }
  }
  function ramp(to, ms, then) {
    clearInterval(fade); const from = audio.volume, t0 = performance.now();
    fade = setInterval(() => { const t = Math.min(1, (performance.now() - t0) / ms); audio.volume = from + (to - from) * t; if (t === 1) { clearInterval(fade); if (then) { then(); } } }, 30);
  }
  function hush() {
    call++; clearTimeout(late); clearInterval(fade); heard = lost = null; audio.pause();
    if (audio.hasAttribute('src')) { audio.removeAttribute('src'); audio.load(); }
    $('live').classList.remove('on');
  }
  function drop() { call++; clearTimeout(late); heard = lost = null; }   // the old station fades out and can no longer say anything
  function tune(s, ok, no) {   // ok = its sound is really here; no(why) = refused, broken or not within 6 s
    hush(); music(true);
    const mine = call, bad = (why) => { if (mine === call) { hush(); no(why); } };
    loud = s.loud; audio.volume = 0; audio.src = s.url;
    heard = () => { step = performance.now(); heard = null; clearTimeout(late); lost = () => bad('lost'); $('live').classList.add('on'); ramp(loud, 700); ok(); };
    lost = () => bad('broken');
    late = setTimeout(() => bad('late'), WAIT);
    const p = audio.play(); if (p && p.catch) { p.catch((e) => { if (e && e.name === 'NotAllowedError') { bad('touch'); } }); }
  }
  audio.addEventListener('timeupdate', () => {   // the waves step with the sound that has really arrived; they stand still when it does
    step = performance.now();
    if (audio.currentTime > 0.05 && heard) { heard(); }
    const n = Math.floor(audio.currentTime * 2) % 4; arcs.forEach((a, i) => a.classList.toggle('on', (i >> 1) < n));
  });
  for (const n of ['error', 'ended']) { audio.addEventListener(n, () => { if (lost && audio.hasAttribute('src')) { lost(); } }); }

  setInterval(() => { if (lost && !heard && !document.hidden && performance.now() - step > 8000) { step = performance.now(); lost(); } }, 1000);   // silent without an error

  // ---- which stations ----
  const mem = (() => {
    let m = null;
    try { m = JSON.parse(localStorage.getItem(KEY)); } catch (e) { /* unreadable or blocked: nothing heard yet */ }
    return Array.isArray(m) ? m.filter((x) => typeof x === 'string') : [];
  })();
  function remember(id) { mem.push(id); mem.splice(0, Math.max(0, mem.length - 120)); try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch (e) { /* a full or blocked store: this visit only */ } }
  function pick() {   // not heard lately, no country twice in a round, tiny countries less often
    const free = ALL.filter((s) => !used.has(s[0]) && !mem.includes(s[0] + s[1])), from = free.length ? free : ALL;
    let s = null; for (let i = 0; i < 8; i++) { s = from[Math.floor(Math.random() * from.length)]; if (!atlas.small(s[0]) || Math.random() < 0.3) { break; } }
    return { cc: s[0], name: s[1], url: s[2], lat: s[3], lon: s[4], loud: s[5] / 10, city: s[6 + I] || s[6] };
  }
  function km(a, b, c, d) { const r = Math.PI / 180, h = Math.sin((c - a) * r / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin((d - b) * r / 2) ** 2; return 12742 * Math.asin(Math.min(1, Math.sqrt(h))); }

  // ---- a round ----
  let mode = 'start', n = 0, now = null, spot = null, used = new Set(), dots = [], hits = 0, paid = 0, points = 0, quiet = false,   // quiet = no radio to be had: countries are asked by their name, without coins
    helped = 0;   // helped = the station of this round whose part of the map was shown
  const atlas = window.RadioAtlas($('cv'), (f) => {
    if (mode !== 'ask') { return; }
    spot = f; atlas.mark(f); sfx('tap'); if (!quiet) { say(atlas.name(f.c.id, I)); } button('here', answer);
  });

  function start() {
    mode = 'start'; $('count').textContent = T('name'); $('step').textContent = ''; prize(0); atlas.world();
    let off = false; try { off = !!(L && L.muted && L.muted()); } catch (e) { off = false; }
    say(T('intro'), off ? T('muted') : ''); button(off ? 'anyway' : 'listen', round);
  }
  function round() { n = 0; used = new Set(); dots = []; hits = paid = points = helped = 0; quiet = false; O.hide($('twice')); atlas.world(); next(); }
  function next() {
    if (n >= ROUND) { end(); return; }
    n++; $('step').textContent = T(quiet ? 'nth' : 'count', n); atlas.world();
    if (quiet) { byName(); return; }
    prize(BEST); search();
  }
  // the same map without the radio: a country is asked by its name
  function byName() {
    const s = pick(); used.add(s.cc); now = s; spot = null; mode = 'ask'; prize(0); atlas.mark(null); atlas.tapping(true); say(T('find', atlas.name(s.cc, I))); button('');
  }
  function silent() { quiet = true; n = hits = paid = points = helped = 0; used = new Set(); dots = []; sfx('tap'); next(); }
  function search() {   // a station that does not answer gives way to another, without a word
    if (helped === n) { helped = 0; }   // the station it was shown for has gone silent
    O.hide($('zone')); mode = 'seek'; spot = null; now = null; atlas.tapping(false); atlas.mark(null); say(T('seek')); button('');
    let left = TRIES;
    const go = () => {
      if (navigator.onLine === false) { hush(); stop('offline'); return; }
      const s = pick(); used.add(s.cc);
      tune(s, () => { now = s; remember(s.cc + s.name); ask(); }, (why) => {
        if (why === 'touch') { used.delete(s.cc); mode = 'touch'; say(T('intro')); button('listen', search); return; }
        if (--left) { go(); } else { stop('fail'); }
      });
    };
    drop(); ramp(0, audio.paused ? 1 : 220, go);
  }
  function stop(k) { mode = 'stop'; music(false); say(T(k)); button('retry', search); $('quiet').textContent = T('silent'); $('quiet').hidden = false; $('quiet').onclick = silent; }
  function ask() {
    mode = 'ask'; atlas.tapping(true); say(T('ask')); button('');
    lost = broke;
    if (helped) { return; }
    const s = now, mine = n;
    O.show($('zone'), 'zone', T('zone'), () => {
      if (mode !== 'ask' || now !== s) { return; }
      helped = mine; spot = null; atlas.mark(null); atlas.zone(s.lon, s.lat); say(T('near')); button('');
    }, { start: hush, end: again });   // the radio is silent under a video
  }
  function again() { if (quiet) { return; } if (mode === 'ask' && !document.hidden) { tune(now, () => { lost = mode === 'ask' ? broke : hush; }, gone); } }
  const gone = () => { if (mode === 'ask') { search(); } };   // an answer already given stays on the screen
  function broke() { tune(now, () => { lost = mode === 'ask' ? gone : hush; }, gone); }   // it broke while you were listening: once more, then another one
  // coins for how near the tap was: the country, then steps of distance in km
  const NEAR = [[800, 4], [1600, 3], [3000, 2], [5000, 1]];
  function worthOf(right, d) {
    if (right) { return 5; }
    const step = NEAR.find((x) => d <= x[0]);
    return step ? step[1] : 0;
  }
  function payFor(worth) {
    if (!worth) { return 0; }
    try { return L && L.coins ? Number(L.coins(worth)) || 0 : 0; } catch (e) { /* the game around is leaving */ return 0; }
  }
  function verdict(right, d, got) {
    const far = d < 20 ? Math.ceil(d) : Math.round(d / 10) * 10;
    return (right ? T('right') : T('far', words.num(far))) + (got ? '\n' + coins(got) : '');
  }
  function answer() {
    if (mode !== 'ask' || !spot) { return; }
    mode = 'told'; O.hide($('zone')); atlas.tapping(false); lost = quiet ? null : () => hush();
    const right = spot.c.id === now.cc, d = right ? 0 : Math.max(1, km(atlas.LAT(spot.y), atlas.LON(spot.x), now.lat, now.lon)), to = { x: atlas.X(now.lon), y: atlas.Y(now.lat), vague: !now.city };
    atlas.show(spot, now.cc, to, right); dots.push({ x: to.x, y: to.y, right }); if (right) { hits++; }
    const got = quiet ? 0 : payFor(worthOf(right, d));
    paid += got; points += worthOf(right, d); sfx(right ? 'win' : 'place');
    const land = atlas.name(now.cc, I);
    if (quiet) { say(land, '', verdict(right, d, 0)); } else { say(now.name, now.city && now.city !== land ? now.city + ', ' + land : land, verdict(right, d, got)); }
    prize(got, true); if (got) { K.fly($('won'), $('prize')); }
    if (right) { $('ribbon').textContent = K.praise(I); K.party($('ribbon')); }
    button('next', next);
  }
  const coins = (c) => (c === 1 ? T('coin') : T('coins', words.num(c)));
  function end() {
    mode = 'end'; drop(); ramp(0, 300, leave); atlas.world(dots); $('step').textContent = ''; prize(0); total(paid);
    if (quiet) { button('again', round); return; }   // it looks for the radio again first
    record = K.mark('radio', { best: points }); total(paid); button('again', () => O.next(round));
    if (hits > 2) { $('ribbon').textContent = K.praise(I); K.party($('ribbon')); }
    O.done(); O.twice($('twice'), (c) => { total(paid + c); });
  }
  let record = null;
  function total(c) {
    say(T('total', hits), '', c ? coins(c) : ''); $('won').classList.toggle('lab-coins', !!c);
    if (record && !quiet) { $('more').classList.add('lab-best'); K.best($('more'), record, I, ROUND * BEST); }
  }

  // ---- leaving: silence at once ----
  function leave() { hush(); music(false); }
  function out() { leave(); if (L && L.close) { L.close(); } else { history.back(); } }
  window.goBack = out;   // Android back (game/ui.js)
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); out(); } });
  $('close').setAttribute('aria-label', T('close')); $('close').addEventListener('click', out);
  window.addEventListener('pagehide', leave);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { leave(); return; }
    if (mode === 'seek') { search(); } else if (mode === 'ask') { again(); } else if (mode === 'told' && !quiet) { tune(now, () => { lost = () => hush(); }, () => {}); }
  });
  start();
})();
