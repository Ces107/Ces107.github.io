// «Aviones»: the airliners in the air right now over a city. Tap one, say where it is going (or coming from), see its route on the Earth.
// Every plane is a real one: between two answers of the server it flies on at its own speed and heading, and nothing is ever made up.
(function () {
  'use strict';
  const G = window.PlanesGlobe, O = window.LabOffer, K = window.LabKit, $ = (id) => document.getElementById(id), ROUND = 5, CUT = 80, PAY = 5, TAU = Math.PI * 2;
  const POLL = 240000, TOO_OLD = 480000;
  let TOP = 64;   // under the title, measured in size()
  let L = null;
  try { L = window.parent !== window && window.parent.TzLab ? window.parent.TzLab : null; } catch (e) { L = null; }   // another origin: on its own
  const W = window.PlanesWords((L && L.lang) || navigator.language), T = W.t, still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const sfx = (n) => { try { if (L && L.sfx) { L.sfx(n); } } catch (e) { /* the page around is leaving */ } };
  const ease = (v) => { const c = G.clamp(v); return c * c * (3 - 2 * c); };
  document.documentElement.lang = W.lang; document.title = T('name');

  const cv = $('cv'), g = cv.getContext('2d'), sky = new Map(), done = new Set(), known = new Set();   // done: not to be asked now; known: answered in this visit, so it pays no more
  let w = 0, h = 0, V = null, city = W.own(), first = '', places = {}, skyAt = 0, asking = 0, timer = 0, raf = 0, drawn = 0, looked = 0;
  let mode = 'look';                       // look, pick, ask, told, sum, none, map (no connection: cities to find)
  let helped = false;                      // the offer of this round (one wrong city less) is used
  let one = null, n = 0, right = 0;        // the plane in question; planes asked and planes right in this round
  let cam = null, fly = null, route = null;

  // ---- the server's sky ----
  function ask(tries) {
    clearTimeout(timer);
    const mine = ++asking, id = city;
    const get = L && L.call ? Promise.resolve().then(() => L.call('GET', '/v1/lab/planes?city=' + id)) : Promise.reject(new Error('alone'));
    get.then((r) => {
      if (mine !== asking) { return; }
      if (r.state === 'wait' && (tries || 0) < 8) { timer = setTimeout(() => ask((tries || 0) + 1), 2500); return; }
      if (r.state === 'ok' || r.state === 'empty') { take(r); settle(r.state); } else { settle('down'); }
    }).catch(() => { if (mine === asking) { settle('down'); } });
  }
  function settle(state) {   // an answer came, or none did
    if (state === 'down' && (!sky.size || Date.now() - skyAt > TOO_OLD)) { sky.clear(); }
    if (mode === 'map') { if (state === 'ok' && open().length) { n = right = 0; pick(); } return; }
    if (!n && !open().length) { done.clear(); }
    if (mode === 'look' || mode === 'pick' || mode === 'none') {
      if (open().length) { pick(); } else if (n && state !== 'down') { sum(); } else if (state === 'down') { atlas(); } else { none('empty'); }
    }
    timer = setTimeout(poll, Math.max(20000, POLL - (Date.now() - skyAt)));
  }
  function poll() { if (!document.hidden && mode === 'pick') { ask(); } else { timer = setTimeout(poll, 5000); } }   // nothing is asked while a question is open

  const num = (v) => typeof v === 'number' && Number.isFinite(v);
  function good(p, all) {
    return p && p.id && num(p.lat) && num(p.lon) && num(p.trk) && num(p.kt) && num(p.ft) && typeof p.air === 'string' && (p.ask === 'to' || p.ask === 'from') &&
      Array.isArray(p.not) && p.not.length === 2 && [p.from, p.to, ...p.not].every((c) => Array.isArray(all[c]) && all[c].length === 5);
  }
  function take(r) {
    const now = Date.now(), at = now - (Number(r.age) || 0) * 1000, here = new Set();
    skyAt = at; places = { ...places, ...r.places };
    for (const p of Array.isArray(r.planes) ? r.planes : []) {
      if (!good(p, places)) { continue; }
      here.add(p.id);
      const old = sky.get(p.id); if (old && old === one) { continue; }   // the plane in question stays as it was asked
      const q = { ...p, at, off: [0, 0], turned: p.trk, seen: 0, gone: false };
      const u = G.vec(q.lat, q.lon), v = G.vec(places[q.to][0], places[q.to][1]);
      q.end = Math.acos(Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1] + u[2] * v[2]))) * G.KM;   // it never flies past its airport
      if (old) {   // it stays where it is drawn and slides to its new place
        const a = where(old, now), b = G.ahead(q.lat, q.lon, q.trk, km(q, now));
        q.turned = old.turned; q.seen = old.seen;
        q.off = [a[0] - b[0], a[1] - b[1]]; q.moved = now;
      }
      sky.set(p.id, q);
    }
    for (const [id, p] of sky) { if (!here.has(id) && p !== one) { p.gone = true; } }
  }
  const km = (p, now) => Math.min(p.end, p.kt * 1.852 * Math.max(0, now - p.at) / 3600000);
  function where(p, now) {
    const a = G.ahead(p.lat, p.lon, p.trk, km(p, now)), k = p.moved ? Math.exp(-(now - p.moved) / 1600) : 0;
    return k > 0.002 ? [a[0] + p.off[0] * k, a[1] + p.off[1] * k] : a;
  }
  const free = (p) => !p.gone && !done.has(p.id);
  function open() {   // the planes that can still be asked about and can be reached with a finger
    const c = home(), now = Date.now(), E = G.view(g, w, h), b = box('low'); E.look(c, b.x, b.y);
    return [...sky.values()].filter((p) => { const q = E.put(...where(p, now)); return free(p) && q[0] > 6 && q[0] < w - 6 && q[1] > TOP && q[1] < b.low; });
  }

  // ---- the screen ----
  function box(band) {   // the part of the map no words lie on
    const low = h - ($(band || (mode === 'ask' || mode === 'told' || mode === 'sum' ? 'panel' : 'low')).offsetHeight || 0) + (!band && mode === 'told' ? CUT : 0);
    return { x: w / 2, y: (TOP + low) / 2, low, h: low - TOP };
  }
  function home() {
    const c = G.around(city), b = h - ($('low').offsetHeight || 0) - TOP;
    return { lat: c.lat, lon: c.lon, r: Math.min(w, Math.max(220, b)) / 2 / (c.km * (mode === 'map' ? 1.55 : 1)) * G.KM };
  }
  function goTo(to, ms, after) {
    const b = box();
    if (!cam || still) { cam = { ...to, x: b.x, y: b.y }; fly = null; if (after) { after(); } wake(); return; }
    fly = { a: cam, to, ms, t0: performance.now(), after }; wake();
  }
  function size() {
    const d = Math.min(2, window.devicePixelRatio || 1); w = $('stage').clientWidth; h = $('stage').clientHeight;
    if (cv.width !== Math.round(w * d) || cv.height !== Math.round(h * d)) { cv.width = Math.round(w * d); cv.height = Math.round(h * d); }
    TOP = document.querySelector('header').getBoundingClientRect().bottom + 8;
    g.setTransform(d, 0, 0, d, 0, 0); V = G.view(g, w, h);
  }

  // ---- the words ----
  const name = (code) => W.pick(places[code].slice(2));
  function show(m) {
    mode = m;
    const up = m === 'ask' || m === 'told' || m === 'sum';
    $('panel').classList.toggle('rise', $('panel').classList.contains('off'));   // rising, it already shows the right words
    $('panel').classList.toggle('off', !up); $('panel').inert = !up; $('low').classList.toggle('off', up); $('low').inert = up;
    $('panel').classList.toggle('short', m === 'told'); $('panel').classList.remove('sum');   // an answer needs less room than a question: the panel goes down and more of the route is seen
    $('ask').classList.toggle('off', m !== 'ask'); $('ask').inert = m !== 'ask'; $('told').classList.toggle('off', m === 'ask'); $('told').inert = m === 'ask';
  }
  function say(k, retry) {
    $('say').textContent = T(k, { c: W.city(city) }); $('retry').hidden = !retry; $('retry').className = 'go'; $('retry').textContent = T('retry'); $('credit').textContent = T('credit');
    step(k === 'tap' ? T('now', { c: W.city(city) }) : ''); prize(k === 'tap' ? PAY : 0);   // only said while it is true
  }
  function step(text) { $('step').textContent = text; }
  function prize(c, got) { $('prize').hidden = !c; $('prize').textContent = String(c); $('prize').classList.toggle('lab-got', !!got); }
  const I = Math.max(0, ['es', 'en', 'pt'].indexOf(W.lang));
  // 1.9.0 L8 I4: opened by the aeroplane of the street (game/places.js): that sky, and that plane is the first question
  (() => { const q = new URLSearchParams(location.search), c = q.get('city'); if (W.at[c]) { city = c; first = String(q.get('first') || ''); } })();
  function look() { show('look'); say('look'); goTo(home(), 700); ask(); }
  function pick() { one = null; route = null; const back = mode !== 'pick'; show('pick'); say('tap'); const f = first && open().find((p) => p.id === first); first = ''; if (f) { goTo(home(), 500, () => { if (mode === 'pick' && !one) { choose(f); } }); return; } if (back) { goTo(home(), 900); } }
  // ---- without a connection there are no planes: the cities of the map, one after another, without coins ----
  let quiz = null;   // {list, i, right, target, hit, busy}
  function atlas() {
    mode = 'map'; const at = home(), b = box('low'), E = G.view(g, w, h); E.look(at, b.x, b.y);
    const near = [], c = G.around(city), mid = E.put(c.lat, c.lon);
    const all = window.PlanesLand.near, big = Object.keys(all).filter((id) => id !== city).map((id) => { const p = W.at[id]; return [p[0], p[1], ...W.names[id]]; });
    for (const o of [...c.towns, ...W.more, ...big, ...Object.keys(all).flatMap((id) => all[id][2])]) {   // the ones a finger can tell apart
      const p = E.put(o[0], o[1]);
      if (p[0] < 26 || p[0] > w - 26 || p[1] < TOP + 20 || p[1] > b.low - 26 || Math.hypot(p[0] - mid[0], p[1] - mid[1]) < 34) { continue; }
      if (near.every((q) => Math.hypot(E.put(q[0], q[1])[0] - p[0], E.put(q[0], q[1])[1] - p[1]) > 44)) { near.push(o); }
    }
    if (near.length < 2) { mode = 'look'; none('down'); return; }
    const list = [...near]; for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
    n = right = 0; helped = false;
    quiz = { near, list: list.slice(0, ROUND), i: 0, right: 0, hit: null, wrong: null, busy: false };
    show('map'); question(true);
  }
  function question(first) {
    quiz.hit = quiz.wrong = null; quiz.busy = false;
    if (first) { say('off', true); $('retry').className = 'plain'; $('retry').textContent = T('seek'); $('credit').textContent = T('off'); }
    $('say').textContent = T('find', { c: W.pick(quiz.list[quiz.i].slice(2)) });
    step(T('place', { n: quiz.i + 1, m: quiz.list.length }));
    goTo(home(), first ? 500 : 0);
  }
  function guess(x, y) {
    const b = box(); V.look(cam, cam.x, cam.y);
    let hit = null, far = 60;
    for (const o of quiz.near) { const p = V.put(o[0], o[1]), d = Math.hypot(p[0] - x, p[1] - y); if (d < far && p[1] < b.low + 10) { far = d; hit = o; } }
    if (!hit || quiz.busy) { return; }
    const want = quiz.list[quiz.i], ok = hit === want, q = quiz; q.busy = true; q.hit = want; q.wrong = ok ? null : hit;
    if (ok) { q.right++; } sfx(ok ? 'place' : 'nope');
    $('say').textContent = T(ok ? 'found' : 'lost', { c: W.pick(want.slice(2)) }); K.pop($('say')); wake();
    setTimeout(() => {
      if (quiz !== q || mode !== 'map') { return; }
      q.i++; if (q.i < q.list.length) { question(false); } else { mapped(q); }
    }, ok ? 1300 : 2000);
  }
  function mapped(q) {
    show('sum'); step(''); $('trip').textContent = ''; $('answer').textContent = T('cities', { n: q.right, m: q.list.length }); $('won').textContent = ''; $('best').hidden = true;
    $('ribbon').textContent = q.right * 2 > q.list.length ? K.praise(I) : ''; O.hide($('twice'));
    if ($('ribbon').textContent) { sfx('win'); K.party($('ribbon')); }
    button('again', look); goTo(home(), 700);   // it looks for the planes again first
  }
  function pins(alpha) {
    const c = G.around(city), pin = (o, r, colour) => { const p = V.put(o[0], o[1]); g.fillStyle = 'rgba(12,45,60,.28)'; g.beginPath(); g.arc(p[0] + 2, p[1] + 4, r + 2, 0, TAU); g.fill(); g.fillStyle = '#1c353f'; g.beginPath(); g.arc(p[0], p[1], r + 3, 0, TAU); g.fill(); g.fillStyle = colour; g.beginPath(); g.arc(p[0], p[1], r, 0, TAU); g.fill(); return p; };
    g.globalAlpha = alpha;
    for (const o of quiz.near) { if (o !== quiz.hit && o !== quiz.wrong) { pin(o, 10, '#ffbf3a'); } }
    const own = pin([c.lat, c.lon], 6, '#fffaf0'); const under = quiz.near.some((o) => { const p = V.put(o[0], o[1]); return Math.abs(p[0] - own[0]) < 50 && p[1] > own[1] && p[1] - own[1] < 48; });
    text(W.city(city), own[0], own[1] + (under ? -19 : 20), 17, '#fffaf0');
    for (const [o, colour] of [[quiz.wrong, '#e0533d'], [quiz.hit, '#34b352']]) { if (o) { const p = pin(o, 13, colour); text(W.pick(o.slice(2)), p[0], p[1] - 27, 19, '#fffaf0'); } }
    g.globalAlpha = 1;
  }

  function none(k) { show('none'); say(k, true); goTo(home(), 500); }
  function change(id) {
    if (id === city && mode !== 'none') { return; }
    sfx('tap'); city = id; n = right = 0; helped = false; sky.clear(); cam = null; press(); look();
    if (!still && cv.animate) { cv.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220 }); }
  }
  function press() { for (const b of $('cities').children) { b.setAttribute('aria-pressed', String(b.dataset.id === city)); } }

  // ---- a plane ----
  cv.addEventListener('pointerup', (e) => {
    if ((mode !== 'pick' && mode !== 'map') || !cam) { return; }
    const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    if (mode === 'map') { guess(x, y); return; }
    const now = Date.now(), b = box(); let best = null, far = 48;
    V.look(cam, cam.x, cam.y);
    for (const p of sky.values()) {
      if (!free(p)) { continue; }
      const q = V.put(...where(p, now)), d = Math.hypot(q[0] - x, q[1] - y);
      if (d < far && q[1] < b.low + 10) { far = d; best = p; }
    }
    if (best) { choose(best); }
  });
  let askedAt = 0;
  function choose(p) {
    one = p; askedAt = performance.now(); sfx('pick'); step(T('nth', { n: n + 1, m: Math.min(ROUND, n + open().length) })); prize(known.has(p.id) ? 0 : PAY);
    $('air').textContent = p.air; $('high').textContent = W.high(p.ft); $('what').textContent = T(p.ask);
    const yes = p.ask === 'to' ? p.to : p.from, all = [yes, ...p.not];
    for (let i = 2; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [all[i], all[j]] = [all[j], all[i]]; }
    $('opts').replaceChildren(...all.map((c) => {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = name(c); b.dataset.c = c;
      b.addEventListener('click', () => answer(c, yes)); return b;
    }));
    const wrong = [...$('opts').children].filter((b) => b.dataset.c !== yes), can = !helped && O.show($('fewer'), 'remove', T('fewer'), () => {
      if (one !== p || mode !== 'ask' || route) { return; }
      helped = true; const b = wrong[Math.floor(Math.random() * wrong.length)]; b.disabled = true; b.classList.add('out'); sfx('place');
    });
    if (!can) { O.hide($('fewer')); }
    $('panel').classList.toggle('tall', !!can);
    show('ask');
    const at = where(p, Date.now()), c = home(); goTo({ lat: at[0], lon: at[1], r: c.r * 1.6 }, 700);
  }
  function colourAnswers(c, yes) {
    for (const b of $('opts').children) { b.disabled = true; if (b.dataset.c === yes) { b.classList.add('yes'); } else if (b.dataset.c === c) { b.classList.add('no'); } }
  }
  function payFor() { try { return L && L.coins ? Number(L.coins(PAY)) || 0 : 0; } catch (e) { /* the game around is leaving */ return 0; } }
  const coinsText = (c) => T(c === 1 ? 'coin' : 'coins', { n: c });
  function answer(c, yes) {
    if (mode !== 'ask' || route || performance.now() - askedAt < 350) { return; }
    const ok = c === yes, p = one; let coins = 0;
    const fresh = !known.has(p.id);
    n++; done.add(p.id); known.add(p.id); O.hide($('fewer')); O.hide($('twice'));
    colourAnswers(c, yes);
    if (ok) { right++; sfx('place'); coins = fresh ? payFor() : 0; } else { sfx('nope'); }
    const at = where(p, Date.now()), a = G.arc(places[p.from], at), b = G.arc(at, places[p.to]);
    route = { way: [...a, ...b.slice(1)], t0: 0, ends: [p.from, p.to].map((k) => ({ v: G.vec(places[k][0], places[k][1]), name: name(k) })) };
    $('answer').textContent = T(p.ask + (ok ? 'Yes' : 'No'), { c: name(yes) }); $('trip').textContent = T('trip', { a: name(p.from), b: name(p.to), n: W.num(Math.round(far(places[p.from], places[p.to]) / 10) * 10) }); $('won').textContent = coins ? coinsText(coins) : ''; $('ribbon').textContent = ''; $('best').hidden = true;
    if (coins) { prize(coins, true); } else { prize(0); }
    const end = n >= ROUND || !open().length; button(end ? 'end' : 'next', end ? sum : on);
    setTimeout(() => {   // the green and the red are seen first; then the Earth
      if (one !== p || !route) { return; }
      show('told'); if (coins) { K.fly($('won'), $('prize')); }
      const v = box(), far = G.frame(route.way, w - 90, Math.max(52, v.h - 100), home().r * 1.2, Math.min(w - 24, v.h - 16) / 2);
      goTo(far, 1500, () => { if (route) { route.t0 = performance.now(); } });
    }, still ? 500 : 750);
  }
  function far(a, b) { const u = G.vec(a[0], a[1]), v = G.vec(b[0], b[1]); return Math.acos(Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1] + u[2] * v[2]))) * G.KM; }
  function button(k, act) {   // the second tap of a double one does not press what has just appeared
    const b = $('next'), t0 = performance.now(); b.textContent = T(k);
    b.onclick = () => { if (performance.now() - t0 < 500) { return; } sfx('tap'); act(); };
  }
  function on() {   // the next plane
    one = null; route = null;
    if (Date.now() - skyAt > POLL) { if (Date.now() - skyAt > TOO_OLD) { sky.clear(); look(); return; } ask(); }
    if (open().length) { pick(); } else { sum(); }
  }
  function sum() {
    one = null; route = null; $('trip').textContent = ''; show('sum'); step(''); prize(0);
    $('answer').textContent = T(n === 1 ? 'sum1' : 'sum', { n: right, m: n }); $('won').textContent = ''; button('again', () => O.next(again));
    O.done(); O.twice($('twice'), (c) => { $('won').textContent = coinsText(c); });
    K.best($('best'), K.mark('planes', { best: right }), I, ROUND); $('ribbon').textContent = right * 2 > n ? K.praise(I) : '';
    if (!$('ribbon').textContent) { $('panel').classList.add('short', 'sum'); }   // without a ribbon it holds less
    if (right) { sfx('win'); } if ($('ribbon').textContent) { K.party($('ribbon')); }
    goTo(home(), 1200);
  }
  function again() {
    n = right = 0; helped = false;
    if (!open().length) { done.clear(); }   // the same planes again only when there are no others
    if (Date.now() - skyAt > POLL) { sky.clear(); look(); } else if (open().length) { pick(); } else { look(); }
  }

  // ---- the picture ----
  function wake() { if (!raf && !document.hidden) { raf = requestAnimationFrame(tick); } }
  function tick(t) {
    raf = requestAnimationFrame(tick);
    const busy = fly || mode === 'look' || (route && (!route.t0 || t - route.t0 < 2600)) || [...sky.values()].some((p) => p.seen < 1 || p.gone || (p.moved && Date.now() - p.moved < 8000)) || grown !== (one ? 1 : 0) || crowd !== (mode === 'told' ? 0 : 1);
    if (!busy && t - drawn < 90) { return; }   // planes alone creep: eleven pictures a second are enough
    const dt = Math.min(100, t - drawn); drawn = t;
    if (fly) {
      const u = ease((t - fly.t0) / fly.ms), b = box(), c = G.between(fly.a, fly.to, u);
      cam = { ...c, x: fly.a.x + (b.x - fly.a.x) * u, y: fly.a.y + (b.y - fly.a.y) * u };
      if (t - fly.t0 >= fly.ms) { const f = fly; fly = null; if (f.after) { f.after(); } }
    }
    if (cam) { draw(t, dt); }
    if (!fly) { idle(t); }
  }
  function idle(t) {   // with the map in its place: the planes may have gone, or there is none and the map rests until goTo() wakes it
    if (mode === 'pick' && t - looked > 2000) { looked = t; if (!open().length) { gone(); } }
    if (cam && (mode === 'none' || mode === 'map' || (mode === 'sum' && !n)) && !sky.size && grown === 0 && crowd === 1) { cancelAnimationFrame(raf); raf = 0; }
  }
  function gone() { if (n) { sum(); } else { look(); } }   // the last planes flew out of reach between two answers of the server
  let grown = 0, last = null, crowd = 1;   // crowd: the towns and the other planes, which leave while a route is shown
  function draw(t, dt) {
    const now = Date.now(), base = home().r, detail = G.clamp((cam.r / base - 0.4) / 0.35), c = G.around(city);
    const u = route && route.t0 ? (t - route.t0) / 1700 : null;   // how far the route has been drawn
    V.look(cam, cam.x, cam.y); V.earth(city, detail, cam.r > w * 2.2);
    crowd = G.clamp(crowd + (mode === 'told' ? -dt : dt) / 400);
    countries(c);
    if (mode === 'map' && quiz) { pins(1); } else if (detail > 0 && crowd > 0) { towns(c, detail * crowd); }
    if (mode === 'look' && !sky.size) { search(c, t); }
    way(u);
    grow(dt);
    others(now, dt, ease((detail - 0.1) / 0.5) * crowd * (one ? 0.55 : 1));   // far from the city only the plane in question is left
    ends(u);
    chosen(now);
  }
  function grow(dt) {   // the plane in question swells, and shrinks back after
    grown = one ? Math.min(1, grown + dt / 260) : Math.max(0, grown - dt / 260);
    if (one) { last = one; }
  }
  function others(now, dt, alpha) {   // every other plane comes and goes softly
    for (const p of sky.values()) {
      if (p === one) { continue; }
      if (km(p, now) >= p.end) { p.gone = true; }
      p.seen = p.gone ? p.seen - dt / 500 : Math.min(1, p.seen + dt / 500);
      if (p.seen <= 0) { sky.delete(p.id); continue; }
      const back = p === last ? ease(grown) : 0;
      plane(p, now, (p.big ? 24 : 19) + 12 * back, done.has(p.id) ? '#a9bfc5' : '#fffdf8', p.seen * alpha, done.has(p.id) ? '#7d9aa3' : '#e0533d');
    }
  }
  function chosen(now) {
    if (!one) { return; }
    one.seen = 1;
    plane(one, now, (one.big ? 24 : 19) + (route && mode === 'told' ? 0 : 12) * ease(grown), '#ffcf4d', 1, '#e0533d');
  }
  function plane(p, now, s, colour, alpha, tips) {
    if (alpha <= 0) { return; }
    const at = where(p, now), a = V.put(...at); if (a[2] < 0 || a[0] < -40 || a[0] > w + 40 || a[1] < -40 || a[1] > h + 40) { return; }
    let d = (p.trk - p.turned) % 360; if (d > 180) { d -= 360; } else if (d < -180) { d += 360; }
    p.turned += d * (still ? 1 : 0.04);
    const b = V.put(...G.ahead(at[0], at[1], p.turned, 5)), way = Math.atan2(b[0] - a[0], a[1] - b[1]);
    g.globalAlpha = alpha; G.plane(g, a[0], a[1], s, way, colour, tips); g.globalAlpha = 1;
  }
  function text(s, x, y, px, colour) {   // never past the edges
    g.font = '600 ' + px + 'px "GK Fredoka", system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const half = g.measureText(s).width / 2 + 16, cx = Math.max(half, Math.min(w - half, x));
    g.lineJoin = 'round'; g.lineWidth = 4; g.strokeStyle = '#1c353f'; g.strokeText(s, cx, y); g.fillStyle = colour; g.fillText(s, cx, y);
  }
  function countries(c) {   // the names of the countries, in the green of the map, where nothing else is written
    const taken = [V.put(c.lat, c.lon), ...(mode === 'map' && quiz ? quiz.near : c.towns).map((o) => V.put(o[0], o[1])), ...(route ? route.ends.map((e) => V.at(e.v)) : [])];
    g.font = '600 15px "GK Fredoka", system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = 4; g.strokeStyle = 'rgba(255,255,255,.6)'; g.fillStyle = '#3c6b3a';
    for (const [x, y, names] of V.names(TOP + 14)) {
      const s = names[I]; if (taken.some((p) => Math.abs(p[0] - x) < 70 && Math.abs(p[1] + 8 - y) < 30)) { continue; }
      taken.push([x, y]); g.strokeText(s, x, y); g.fillText(s, x, y);
    }
  }
  function towns(c, alpha) {
    g.globalAlpha = alpha;
    const dot = (p, r, colour) => { g.fillStyle = colour; g.beginPath(); g.arc(p[0], p[1], r, 0, TAU); g.fill(); };
    for (const o of c.towns) { const p = V.put(o[0], o[1]); if (p[0] > 10 && p[0] < w - 10) { dot(p, 2.5, '#fff6dd'); text(W.pick(o.slice(2)), p[0], p[1] + 13, 14, '#fff6dd'); } }
    const p = V.put(c.lat, c.lon); dot(p, 4, '#fffaf0'); text(W.city(city), p[0], p[1] + 17, 17, '#fffaf0');
    g.globalAlpha = 1;
  }
  function search(c, t) {   // looking: an open ring that turns round the city
    const p = V.put(c.lat, c.lon), a = t / 500; g.strokeStyle = '#fffaf0'; g.lineWidth = 4; g.lineCap = 'round'; g.beginPath(); g.arc(p[0], p[1], 46, a, a + 4.2); g.stroke();
  }
  function way(u) {
    if (u === null) { return; }
    const upto = ease(still ? 1 : u); V.line(route.way, upto, '#14262e', 7, 1.5); V.line(route.way, upto, '#ffbf3a', 4, 0);
  }
  function ends(since) {
    if (since === null) { return; }
    const u = still ? 9 : since, p = route.ends.map((e) => V.at(e.v)), up = p[0][1] < p[1][1];
    route.ends.forEach((e, i) => {
      const a = ease(i ? (u - 0.85) * 5 : u * 5); if (a <= 0 || p[i][2] < 0) { return; }
      g.globalAlpha = a; g.fillStyle = '#14262e'; g.beginPath(); g.arc(p[i][0], p[i][1], 8, 0, TAU); g.fill(); g.fillStyle = i ? '#ffbf3a' : '#fffaf0'; g.beginPath(); g.arc(p[i][0], p[i][1], 5.5, 0, TAU); g.fill();
      text(e.name, p[i][0], p[i][1] + ((i === 0) === up ? -21 : 22), 19, '#fffaf0'); g.globalAlpha = 1;
    });
  }

  // ---- the page ----
  function out() { sfx('tap'); if (L && L.close) { L.close(); } else { history.back(); } }
  window.goBack = out;   // Android back (game/ui.js)
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); out(); } });
  $('close').setAttribute('aria-label', T('close')); $('close').addEventListener('click', out);
  $('title').textContent = T('name'); $('credit').textContent = T('credit'); $('retry').textContent = T('retry'); $('retry').addEventListener('click', () => { sfx('tap'); look(); });
  $('cities').append(...[city, ...W.busy.filter((c) => c !== city)].map((c) => {
    const b = document.createElement('button'); b.type = 'button'; b.dataset.id = c; b.textContent = W.city(c); b.addEventListener('click', () => change(c)); return b;
  }));
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { cancelAnimationFrame(raf); raf = 0; return; }
    if (mode === 'ask' && !route && Date.now() - skyAt > TOO_OLD) { one = null; sky.clear(); look(); } else if (mode === 'pick' && Date.now() - skyAt > TOO_OLD) { sky.clear(); look(); } else if (mode === 'pick' && Date.now() - skyAt > POLL) { ask(); }   // away for long: the old sky is not shown as now
    wake();
  });
  window.addEventListener('resize', () => {
    size();
    if (mode === 'told') { if (!fly && cam) { const b = box(); cam = { ...cam, x: b.x, y: b.y }; } wake(); return; }
    fly = null; cam = null;
    if (mode === 'ask' && one) { const a = where(one, Date.now()); goTo({ lat: a[0], lon: a[1], r: home().r * 1.6 }, 0); } else { goTo(home(), 0); }
  });
  window.addEventListener('online', () => { if (mode === 'map' || mode === 'none') { K.nudge($('retry'), false); void $('retry').offsetWidth; K.nudge($('retry'), true); } });   // the way to the planes is open again
  if (document.fonts && document.fonts.ready) { document.fonts.ready.then(wake); }   // a still map is drawn again with its letters
  size(); press(); look();
}());
