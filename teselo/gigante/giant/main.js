/* global SimLib, LayoutLib, StreetLib, makeWorld, makeTeacher */
// The giant made of the player's street: light a house, pull the street up, give each house its place in the body, teach the
// giant to walk by holding its two hands, send it on foot to another city and see it arrive.
// The game around (window.parent.GiantHost, mundo/giant.js) gives the city and keeps everything. It calls goBack() and rest(on).
(() => {
  'use strict';
  const host = (window.parent !== window && window.parent.GiantHost) || null; if (!host) { return; }
  const THREE = window.THREE, L = SimLib(), Y = LayoutLib(), X = StreetLib(Y), TG = window.TAUGHT, V3 = THREE.Vector3, $ = id => document.getElementById(id);
  const words = window.GiantWords(host.lang), t = words.t, num = words.num, calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const below = (x, b) => (x > b ? b : x), cl = (x, a, b) => (x < a ? a : below(x, b)), ss = x => { x = cl(x, 0, 1); return x * x * (3 - 2 * x); }, mix = (a, b, k) => a + (b - a) * k, ease = x => 1 - (1 - cl(x, 0, 1)) ** 3, angle = a => Math.atan2(Math.sin(a), Math.cos(a));
  const track = (s, n) => { try { host.track(s, n || 0); } catch (e) { /* only a count */ } }, sound = n => { try { host.sound(n); } catch (e) { /* silent */ } };
  const credit = () => host.credit || t('credit');   // who made the map of these houses
  document.documentElement.lang = words.lang; document.title = t('title'); $('credit').textContent = credit(); $('name').textContent = t('title'); $('back').setAttribute('aria-label', t('back')); $('more').setAttribute('aria-label', t('menu')); $('wait').textContent = t('wait');

  // ---------- leaving, before anything can go wrong. finished: a stage has ended since the page opened (it walks alone, it left, it arrived)
  let W = null, freed = false, closing = false, sheetOn = false, finished = false, save = () => { }, halt = () => { }, wakeUp = () => { }, freeAll = () => { };
  function leave() {   // the host takes the frame away 230 ms after close()
    if (closing) { return; }
    closing = true; save(); halt(); setTimeout(() => freeAll(), 215); host.close();
    if (finished && host.left) { try { host.left(); } catch (e) { /* the map is there all the same */ } }
  }
  window.goBack = () => { if (sheetOn) { closeSheet(); } else { leave(); } };
  $('back').onclick = () => { sound('tap'); leave(); };
  try { W = makeWorld(THREE, $('gl')); } catch (e) { closing = true; host.fail('webgl ' + (e && e.message)); return; }

  const MINE = '#fff1cf', TIME = 3, HOME = [-50, -358], YAW0 = Math.PI / 2, KEYS = ['as', 'mine', 'falls', 'alone', 'best', 'log', 'extras', 'indep', 'swap', 'crutch', 'at', 'own', 'cuts', 'line', 'mid', 'street', 'home', 'visited', 'paid', 'did10', 'trip'];
  // extras: the houses of the cities it has visited, { raw, from: name, id, at: when }
  const fresh = () => ({ as: null, mine: -1, falls: 0, alone: 0, best: 0, log: [], extras: [], indep: 0, swap: null, crutch: 0, at: '', own: null, cuts: null, line: null, mid: null, street: '', home: null, visited: [], paid: [], did10: false, trip: null });
  const st = Object.assign(fresh(), { scene: '', t: 0 }), edge = { t: 0, r: 0, b: 0, l: 0 };
  let S = X.UNIT, RATE = TIME / Math.sqrt(S), H = [], HEAVY = 0, frameOf = null, L0 = [], X0 = 0, X1 = 1, sOf = [], orderH = [], VW = 360, VH = 780, wide = false;
  let sim = null, prev = null, acc = 0, gv = null, place = null, holes = [], meshes = [], POSE = null, lastTouch = 0;
  const view = new L.Sim(L.plainBody(Math.random)), tempo = { last: 0, every: 1.6, n: 0 }, teacher = makeTeacher(SimLib, L, [TG.mid, TG.calm]);
  const note = (k, o) => { st.log.push([Date.now(), k, o || {}]); if (st.log.length > 40) { st.log.splice(1, 1); } };

  // ---------- sound: low wood, only after the first touch
  const quiet = () => { try { return !!(typeof host.quiet === 'function' ? host.quiet() : host.quiet); } catch (e) { return false; } };
  let ac = null, noise = null;
  function wakeSound() {
    if (quiet()) { return; }
    if (ac) { if (ac.state === 'suspended') { ac.resume(); } return; }
    try {
      ac = new (window.AudioContext || window.webkitAudioContext)(); noise = ac.createBuffer(1, ac.sampleRate * .3, ac.sampleRate);
      const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) { d[i] = (Math.random() * 2 - 1) * Math.exp(-i / d.length * 9); }
    } catch (e) { ac = null; wrong('sound', e); }   // a phone without this sound: everything else goes on
  }
  function thud(f = 80, v = .5, len = .35, nz = .25) {
    if (!ac || ac.state !== 'running' || quiet()) { return; }
    const now = ac.currentTime, o = ac.createOscillator(), g = ac.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(f * 1.7, now); o.frequency.exponentialRampToValueAtTime(f * .7, now + len * .6);
    g.gain.setValueAtTime(0, now); g.gain.linearRampToValueAtTime(v, now + .006); g.gain.exponentialRampToValueAtTime(.001, now + len); o.connect(g).connect(ac.destination); o.start(now); o.stop(now + len);
    const n = ac.createBufferSource(), b = ac.createBiquadFilter(), h = ac.createGain(); n.buffer = noise; b.type = 'lowpass'; b.frequency.value = f * 6; h.gain.value = v * nz; n.connect(b).connect(h).connect(ac.destination); n.start(now);
  }

  // ---------- keeping it
  let savedAt = 0;
  save = () => {
    if (freed || !st.as || !st.own) { return; }
    const o = { v: 2 }; for (const k of KEYS) { o[k] = st[k]; }
    o.brain = teacher.brain() || st.brain || null; o.q = perf.q; o.every = Math.round(tempo.every * 100) / 100;
    try { host.save(o); } catch (e) { /* the next one may work */ }
    savedAt = st.t;
  };
  const lastOf = (l, ok) => { for (let i = l.length - 1; i >= 0; i--) { if (ok(l[i])) { return l[i]; } } return null; };
  const whole = d => !!d && d.v === 2 && !!d.home && Array.isArray(d.as) && d.as.length === X.NEED && Array.isArray(d.own) && d.own.length === X.NEED && !!d.line && !!d.mid;
  function load() {
    let d = null; try { d = host.load(); } catch (e) { d = null; }
    if (!whole(d)) { return null; }
    d = JSON.parse(JSON.stringify(d));
    if (!Array.isArray(d.extras)) {   // before 1.7.0 it kept only the house of the last city
      const came = lastOf(d.log || [], x => x[1] === 'lcame' && !!d.extra && x[2].c === d.extra.from);
      d.extras = d.extra ? [{ raw: d.extra.raw, from: d.extra.from, id: '', at: came ? came[0] : Date.now() }] : [];
      if (d.crutch > 0 && !d.log.some(x => x[1] === 'lhelp')) { d.log.push([Date.now(), 'lhelp', { n: 1 }]); }   // it had been helped without a word
    }
    return d;
  }

  // ---------- words on screen. say: the line that stands; notice: something that has just happened, for a few seconds, and
  // then the standing line is back. The same line with new numbers changes in place
  const standing = ['', null], news = []; let shownKey = '', shownText = '', holdTo = 0;
  // lifting the street, making the body, teaching it to walk: which of the three it is stands over the words until it walks alone
  const STEPS = { pull: 1, wind: 2, teach: 3 }, GLAD = ['wakes', 'first', 'coins10', 'walked', 'gift'];
  function stepWord() { const n = st.did10 ? 0 : STEPS[st.scene]; return n ? t('step', { n }) : ''; }
  function show(k, o) {
    if (k === shownKey && !o) { return; }
    const text = k ? t(k, o) : '', e = $('say'); if (text === shownText) { return; }
    shownText = text; if (k === shownKey) { e.textContent = text; return; }
    shownKey = k; e.classList.remove('in');
    setTimeout(() => { if (shownKey !== k) { return; } e.textContent = shownText; e.dataset.step = stepWord(); if (shownText) { requestAnimationFrame(() => { e.classList.add('in'); if (window.LabKit && GLAD.includes(k)) { window.LabKit.party(e); } }); } }, calm ? 0 : 150);
  }
  const say = (k, o) => { standing[0] = k; standing[1] = o || null; if (!holdTo) { show(k, o); } };
  const notice = (k, o, secs) => { if (holdTo) { news.push([k, o, secs]); return; } holdTo = st.t + (secs || 5); show(k, o); };
  const hush = () => { holdTo = 0; news.length = 0; say(''); };
  function lines() {   // a notice has been up long enough
    if (!holdTo || st.t < holdTo) { return; }
    holdTo = 0; const n = news.shift(); if (n) { notice(n[0], n[1], n[2]); } else { show(standing[0], standing[1]); }
  }
  let btnsH = 0;
  function press(text, f, k) { const x = document.createElement('button'); x.type = 'button'; x.textContent = text; x.className = 'gp-btn ' + (k || ''); x.onclick = () => { sound('tap'); f(); }; return x; }
  function buttons(...b) {   // [words, what it does, 'gp-gold' | 'gp-row' (a row of its own)]
    const e = $('btns'); e.textContent = '';
    for (const [text, f, k] of b) { e.append(press(text, () => { wakeSound(); lastTouch = st.t; wakeUp(); f(); }, k)); }
    btnsH = b.length ? e.offsetHeight : 0;
  }
  // the numbers on top: how the learning goes, the houses placed, the way walked
  let chipKey = '', chipAt = 0;
  function chipWords() {
    const s = st.scene, trip = st.trip;
    if (s === 'wind') { const n = st.as ? st.as.filter(x => x >= 0).length : 0; return ['', t('placed', { n, m: X.NEED }), '', n / X.NEED]; }
    if (s === 'way') { const k = Math.round(kmDone()); return trip && trip.km > 0 ? ['', t('km', { n: num(k), m: num(trip.km) }), '', k / trip.km] : ['', '', '', 0]; }
    if (s !== 'teach' || !sim) { return ['', '', '', 0]; }
    const falls = st.falls ? t('falls', { n: st.falls }) : '', count = st.alone ? t('count', { n: st.alone }) : '';
    if (!st.did10) { return st.falls ? [falls, t('learning', { n: Math.round(st.indep * 100) }), count, st.indep] : ['', '', '', 0]; }
    return [falls, count, st.visited.length ? t('cities', { n: st.visited.length }) : '', 0];
  }
  function chips() {
    if (st.t < chipAt) { return; }
    chipAt = st.t + .2; const c = chipWords(), k = c.join('|'); if (k === chipKey) { return; }
    chipKey = k; for (const i of [0, 1, 2]) { const e = $('c' + (i + 1)); e.hidden = !c[i]; e.lastElementChild.textContent = c[i]; }
    $('name').hidden = c.slice(0, 3).some(Boolean);
    $('c2').firstElementChild.style.transform = 'scaleX(' + cl(c[3], 0, 1).toFixed(3) + ')';
  }
  function dropTouch() { touch.clear(); grips[0] = grips[1] = null; dragAt = null; }
  function sheet(title, text, rows, list) {
    const e = $('sheet'); e.textContent = ''; const h = document.createElement('h2'); h.textContent = title; e.append(h);
    if (text) { const p = document.createElement('p'); p.textContent = text; e.append(p); }
    if (list) { e.append(list); }
    for (const [label, f, k] of rows) { e.append(press(label, f, k)); }
    e.hidden = $('shade').hidden = false; sheetOn = true; dropTouch(); pauseShow(); const f = e.querySelector('button'); if (f) { f.focus({ preventScroll: true }); }   // the round of learning in course goes on to its end
  }
  function closeSheet() { $('sheet').hidden = $('shade').hidden = true; sheetOn = false; comeBack(); }
  $('shade').onclick = closeSheet;
  // after a sheet, or after the app was away: the giant the player was holding waits on its feet for the thumbs
  function comeBack() {
    lastTouch = st.t;
    if (st.scene === 'teach' && sim && (T.phase === 'held' || (T.phase === 'rise' && !T.auto))) { T.grace = 12; say('waits'); }
    wakeUp();
  }

  // ---------- bodies
  const houseOf = raw => Y.house(X.move(raw, { f: frameOf.f, at: (x, y) => [x * frameOf.f, y * frameOf.f] }));
  // the houses of other cities hang on the free places of the body (W.addVisitor), one each. When there are more cities than
  // places the newest ones take the oldest places, and the list of what it has done keeps them all. guests: what they weigh and where
  let guests = [];
  function hang(g, i) { const slot = i % W.VISITORS, x = st.extras[i], l = W.addVisitor(g, slot, x.raw); if (l) { guests[slot] = l; } }
  function bodyOf(as) { return L.makeBody([...Y.build(H, as).lumps, ...guests.filter(Boolean)]); }
  const dropMeshes = () => { for (const m of meshes) { W.drop(m); } meshes = []; };
  const wall = i => W.house(H[i], i, i === st.mine ? MINE : null);
  function* meshesG() { dropMeshes(); for (let i = 0; i < H.length; i++) { meshes.push(wall(i)); yield; } return true; }
  // the giant that is drawn, a little at a time: the picture goes on with the old one until the new one is whole
  function* giantG(M) {
    const as = [...st.as], mine = st.mine; for (let i = 0; i < H.length; i++) { M.push(wall(i)); yield; }
    return yield* W.giantG(L, Y, H, M, as, mine);
  }
  let making = 0, taught = false, newBody = false;   // newBody: its houses have changed places since the teacher saw it
  async function newGiant(ms) {   // false: a newer one is on its way, or the page is closing
    const mine = ++making, M = [], on = () => mine === making && !freed && !closing, g = await build(giantG(M), ms, on);
    if (!g) { for (const m of M) { W.drop(m); } return false; }
    if (!on()) { g.free(); return false; }
    if (gv) { gv.free(); }
    gv = g; guests = []; for (let i = Math.max(0, st.extras.length - W.VISITORS); i < st.extras.length; i++) { hang(g, i); }
    if (!taught) { teacher.start(bodyOf(st.as), st.brain); } else if (newBody) { teacher.setBody(bodyOf(st.as)); }
    taught = true; newBody = false; if (sim) { sim.body = bodyOf(st.as); }
    g.set(L, view); return true;
  }
  const snap = s => ({ q: Float64Array.from(s.q), pos: [...s.pos], quat: [...s.quat] });
  const keepSnap = (p, s) => { p.q.set(s.q); for (let i = 0; i < 3; i++) { p.pos[i] = s.pos[i]; } for (let i = 0; i < 4; i++) { p.quat[i] = s.quat[i]; } };
  const putSim = (x, z, yaw, th) => { sim = new L.Sim(bodyOf(st.as), th); sim.reset(x / S, z / S, yaw); prev = snap(sim); acc = 0; };
  function showSim(s, p, a, g) {
    for (let i = 6; i < L.N; i++) { view.q[i] = mix(p.q[i], s.q[i], a); }
    let d = 0, l = 0; for (let i = 0; i < 3; i++) { view.pos[i] = mix(p.pos[i], s.pos[i], a); }
    for (let i = 0; i < 4; i++) { d += p.quat[i] * s.quat[i]; }
    const k = d < 0 ? -1 : 1; for (let i = 0; i < 4; i++) { const v = view.quat[i] = mix(p.quat[i] * k, s.quat[i], a); l += v * v; }
    l = Math.sqrt(l); for (let i = 0; i < 4; i++) { view.quat[i] /= l; }
    view.fk(); g.set(L, view);
  }

  // ---------- the street: from the map to the stage
  function setStreet() {
    frameOf = X.stageOf(st, st.mid); H = st.own.map(r => Y.house(X.move(r, frameOf))); S = Y.scaleOf(H); RATE = TIME / Math.sqrt(S); HEAVY = H.reduce((b, h, i) => (h.vol > H[b].vol ? i : b), 0);
    L0 = frameOf.line.map(q => new V3(q[0], 1, q[1])); X0 = L0[0].x; X1 = L0[L0.length - 1].x; sOf = H.map(h => cl((h.c[0] - X0) / (X1 - X0), 0, 1)); orderH = H.map((_, i) => i).sort((a, b) => sOf[a] - sOf[b]);
    POSE = new L.Sim(L.plainBody(Math.random)); POSE.reset(HOME[0] / S, HOME[1] / S, YAW0);
  }
  const lineAt = (u, out) => { const k = cl(u, 0, 1) * (L0.length - 1), i = Math.min(L0.length - 2, Math.floor(k)); return out.lerpVectors(L0[i], L0[i + 1], k - i); };

  // ---------- long pieces of work, a few milliseconds in each picture
  // waits: the next picture; in the background there is none, and it goes on when the page is back
  const picture = () => new Promise(r => requestAnimationFrame(r)), beats = []; let building = 0, loading = true;
  async function build(gen, ms, on) {   // undefined: on() says that nobody wants it any more
    let at = 0;
    for (;;) {
      const end = performance.now() + (ms || 8); let r = gen.next(); while (!r.done && performance.now() < end) { r = gen.next(); }
      if (r.done) { return r.value; }
      const now = await picture(); if (on && !on()) { return undefined; }
      if (loading && at && now - at < 120) { beats.push(now - at); }   // nothing is drawn under the cover: this is the phone's own pace
      at = now;
    }
  }
  // ---------- the cover: over the city while it is built, and when it has something to ask
  function cover(on, text) {
    const c = $('cover'), was = c.classList.contains('off'); if (text) { $('wait').textContent = text; }
    $('retry').textContent = ''; c.classList.remove('gp-asks'); c.classList.toggle('off', !on); return new Promise(r => setTimeout(r, on && was && !calm ? 310 : 0));
  }
  function ask(text, ...rows) {   // everything rests while it waits for an answer
    $('wait').textContent = text; const e = $('retry'); e.textContent = ''; for (const [k, f, c] of rows) { e.append(press(t(k), f, c)); }
    $('cover').classList.add('gp-asks'); halt();
  }
  function dropPlace() { if (place) { W.drop(place.group); } place = null; for (const h of holes) { W.drop(h); } holes = []; }
  function curve(k) { W.U.uK.value = k; if (place) { for (const m of place.group.userData.tiles) { m.frustumCulled = !k; } } }
  function put(p) { place = p; W.scene.add(p.group); W.mood(p.night); W.scene.fog.near = p.night ? 420 : 560; W.scene.fog.far = 1450; W.ground.material.color.set(p.open ? '#86bf78' : '#7fb887'); curve(p.open ? 6e-5 : 0); }
  async function veil(text) {   // down it comes. 0: something newer took its place
    const mine = ++building; making++; buttons(); hush(); $('more').hidden = true; await cover(true, text); if (mine !== building || closing) { return 0; }
    loading = true; halt(); buttons(); hush(); dropTouch(); return mine;
  }
  const mapOf = async id => { try { return id === host.here.id ? host.here.B : (await host.place(id)).B; } catch (e) { return null; } };
  function* homeG(B) { const R = yield* X.moveG(yield* X.restG(B, st.own, st.cuts), frameOf); return { group: yield* W.city(R, st.own.map(r => X.move(r, frameOf)), frameOf.mid, frameOf.r), F: frameOf, spot: HOME, gift: null }; }
  function* awayG(B) { const F = yield* X.cityG(B, frameOf.f), R = yield* X.moveG(F.R, F), spot = yield* spotG(R, F.r), gift = yield* giftG(F.R); return { group: yield* W.city(R, [], F.mid, F.r), F, spot, gift }; }
  // false: the city could not be opened (the cover says so and offers to try again) or something newer took its place
  async function open(id, name, again) {
    const home = id === st.home.id, mine = await veil(home && !st.as ? t('wait') : t('waitcity', { c: name })); if (!mine) { return false; }
    const on = () => mine === building && !closing, B = await mapOf(id); if (!on()) { return false; }
    if (!B || !B.length) { ask(t('lost', { c: name }), ['retry', again, 'gp-gold'], ['back', leave]); return false; }
    dropPlace(); const p = await build(home ? homeG(B) : awayG(B), 8, on); if (!p) { return false; }
    if (!on()) { W.drop(p.group); return false; }
    const { F, spot } = p, d = Math.hypot(F.mid[0] - spot[0], F.mid[1] - spot[1]) || 1, rad = cl(home ? d : .4 * F.r, 90, 250);
    put({ id, name, group: p.group, home: spot, yaw: home ? YAW0 : 0, night: home ? 0 : 1, C: [spot[0] + (F.mid[0] - spot[0]) / d * rad, spot[1] + (F.mid[1] - spot[1]) / d * rad], rad, gift: p.gift, open: false });
    if (home) { for (const h of H) { const k = W.hole(h); k.visible = true; holes.push(k); W.scene.add(k); } }
    return true;
  }
  async function openCountry(name) {
    if (!await veil(t('waitcity', { c: name }))) { return false; }
    dropPlace(); put({ id: '', name, group: W.country(), home: [0, 0], yaw: 0, night: 1, C: [0, 0], rad: 0, gift: null, open: true }); return true;
  }
  const reveal = () => { loading = false; cut = true; lastTouch = st.t; setBeat(); hurdle(30, 1500); wakeUp(); requestAnimationFrame(() => cover(false)); };
  function* spotG(R, r) {   // where the giant stands: among many houses and with room around it
    let best = null; const B = R.map(q => { let x = 0, y = 0, n = 0; for (let i = 1; i < q.length; i += 2) { x += q[i]; y += q[i + 1]; n++; } return [x / n, y / n]; }), w = Math.min(260, r * .6);
    const worth = (x, z) => { let near = 1e9, dens = 0; for (const b of B) { const d = Math.hypot(b[0] - x, b[1] - z); if (d < near) { near = d; } if (d < 260) { dens++; } } return Math.min(dens, 260) + Math.min(26, near) * 5; };
    for (let x = -w; x <= w; x += 16) { yield; for (let z = -w * .2; z <= w; z += 16) { const v = worth(x, z); if (!best || v > best.v) { best = { v, x, z }; } } }
    return [best.x, best.z];
  }
  function* giftG(raws) {   // the house this city leaves on the giant: of a usual size and not too long
    let b = null, n = 0;
    for (const raw of raws) {
      if (n++ % 40 === 39) { yield; }
      const h = houseOf(raw), side = Math.max(h.w, h.d, h.h); if (side > 34 || h.vol < 900 || h.vol > 9000) { continue; }
      const v = Math.abs(Math.log(h.vol / 4200)) + Math.max(0, side - 24) * .1; if (!b || v < b.v) { b = { v, raw }; }
    }
    return b && b.raw;
  }

  // ---------- fingers. A touch anywhere in the lower part of the screen is a thumb
  const touch = new Map(), grips = [null, null], gripPos = [[0, 0], [0, 0]], shown = [[0, 0], [0, 0]], ups = [0, 0], lead = [0, 0]; let dragAt = null, lastSide = -1; const cv = $('stage');
  function act(what, ...a) { const s = scenes[st.scene]; if (s && s[what]) { s[what](...a); } }
  cv.addEventListener('pointerdown', e => {
    e.preventDefault(); wakeSound(); lastTouch = st.t; if (sheetOn || !$('cover').classList.contains('off')) { return; }
    try { cv.setPointerCapture(e.pointerId); } catch (x) { /* already up */ }
    const p = [e.clientX, e.clientY]; touch.set(e.pointerId, { p, last: [...p], t: st.t, len: 0 }); wakeUp(); act('down', p, e.pointerId);
  });
  cv.addEventListener('pointermove', e => {
    const q = touch.get(e.pointerId); if (!q) { return; }
    const dx = e.clientX - q.last[0], dy = e.clientY - q.last[1]; q.len += Math.hypot(dx, dy); q.p[0] = e.clientX; q.p[1] = e.clientY; lastTouch = st.t; act('move', q.p, dx, dy, e.pointerId); q.last[0] = e.clientX; q.last[1] = e.clientY;
  });
  const end = e => {
    const q = touch.get(e.pointerId); if (!q) { return; }
    touch.delete(e.pointerId); lastTouch = st.t; if (e.type === 'pointerup' && q.len < 12 && st.t - q.t < .5) { act('tap', q.p); }
    act('up', q.p, e.pointerId);
  };
  cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end); cv.addEventListener('contextmenu', e => e.preventDefault());

  // ---------- camera: always eased
  const camP = new V3(0, 300, 300), camL = new V3(), wantP = new V3(), wantL = new V3(); let camK = 2.2, wantF = 34, cut = true;
  const camera = dt => { const k = cut ? 1 : 1 - Math.exp(-camK * dt); camP.lerp(wantP, k); camL.lerp(wantL, k); W.cam.fov = mix(W.cam.fov, wantF, k); W.cam.position.copy(camP); W.cam.lookAt(camL); W.cam.updateProjectionMatrix(); W.cam.updateMatrixWorld(); W.U.uO.value.copy(camP); cut = false; };

  // ---------- the street rises and becomes a body
  const pull = { p: 0, handle: new V3(), target: new V3(), full: 0, lit: 0, on: 0, t: 0, glow: null }, wind = { fly: [], path: 0, hot: '', queue: [], B: null, fit: null, ver: 0, born: false }, pts = Array.from({ length: 26 }, () => new V3()), list = [], tA = new V3(), tB = new V3(), scr = [0, 0, 0];
  const ball = new THREE.Mesh(new THREE.SphereGeometry(7.5, 28, 20), W.matPlain('#ffc53a', { roughness: .22 })); ball.castShadow = true; ball.visible = false; W.scene.add(ball);
  const bead = (u, out) => { const a = u * 21 + st.t * .25, r = (30 + 22 * Math.sin(u * 3.1)) * Math.min(1, u * 8), top = pull.handle; return out.set(top.x + Math.cos(a) * r, top.y - 16 - u * (st.scene === 'wind' ? 215 : 185), top.z + Math.sin(a) * r); };
  const probe = new THREE.PerspectiveCamera(36, 1, 1, 6000), seen = new V3(), fit = { key: '', back: 1, side: 0, x: 0, z: 0 };
  function fitStreet() {   // the lit house and the golden ball both in the picture, under the words: from the usual place if they are, from further back if not
    const h = H[st.mine], b = L0[0], key = h ? st.mine + ' ' + VW + ' ' + VH + ' ' + h.c : ''; if (key === fit.key) { return; } fit.key = key; fit.back = 1; fit.side = 0; if (!h) { return; }
    fit.x = (h.c[0] + b.x) / 2; fit.z = (h.c[1] + b.z) / 2; probe.aspect = VW / VH; probe.updateProjectionMatrix();
    const inside = (x, y, z) => { seen.set(x, y, z).project(probe); return Math.abs(seen.x) < .84 && seen.y > -.8 && seen.y < .42 && seen.z < 1; };
    for (let back = 1; back < 2.3; back += .1) {
      for (const side of [0, .35, .7, 1]) {
        const dx = (fit.x - wantL.x) * side, dz = (fit.z - wantL.z) * side; tA.set(wantL.x + dx, wantL.y, wantL.z + dz); probe.position.set(wantP.x + dx, wantP.y, wantP.z + dz).sub(tA).multiplyScalar(back).add(tA); probe.lookAt(tA); probe.updateMatrixWorld();
        if (inside(h.c[0], h.h / 2, h.c[1]) && inside(b.x, 12, b.z)) { fit.back = back; fit.side = side; return; }
      }
    }
  }
  function streetCamera(k) {
    wantF = 36;
    if (wide) { wantP.set(mix(30, 260, k), mix(250, 190, k), mix(-90, -120, k)); wantL.set(mix(-190, -60, k), mix(0, 105, k), mix(-350, -350, k)); } else { wantP.set(mix(215, 330, k), mix(262, 175, k), mix(-262, -215, k)); wantL.set(mix(-118, -70, k), mix(34, 104, k), mix(-352, -350, k)); }
    if (k < .01) { fitStreet(); }
    const e = (1 - k) * (1 - ss(pull.p * 1.6)); if (e > 0 && (fit.back > 1 || fit.side)) { const dx = (fit.x - wantL.x) * fit.side * e, dz = (fit.z - wantL.z) * fit.side * e; wantL.x += dx; wantL.z += dz; wantP.x += dx; wantP.z += dz; wantP.sub(wantL).multiplyScalar(mix(1, fit.back, e)).add(wantL); }
    const w = ss(pull.p * 1.6) * .8; wantL.x = mix(wantL.x, pull.handle.x, w); wantL.z = mix(wantL.z, pull.handle.z, w); wantL.y = mix(wantL.y, wide ? 105 : 92, w);
  }
  function unglow() { if (pull.glow) { pull.glow.removeFromParent(); pull.glow.material.dispose(); pull.glow = null; } }
  function light(i) {   // the player's own house: cream walls and a lamp inside
    const stand = k => { const m = meshes[k] = wall(k); m.position.set(H[k].c[0], 0, H[k].c[1]); m.rotation.set(0, -H[k].t, 0); W.scene.add(m); return m; }, old = st.mine; unglow(); st.mine = i;
    if (old >= 0 && old !== i) { W.drop(meshes[old]); stand(old); }
    W.drop(meshes[i]); const m = stand(i), w = pull.glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: W.glowTex, color: '#ffb22e', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    w.scale.setScalar(.01); w.position.set(0, H[i].h * .8, 0); m.add(w); pull.lit = 0; thud(130, .4, .3);
  }
  function liftHouse(i, j, u, lift, dt) {
    const m = meshes[i], s = m.userData; if (lift > .02 && !holes[i].visible) { holes[i].visible = true; thud(110 + (j * 29) % 70, .22, .2); W.dust(H[i].c[0], H[i].c[1], 4, 10, .5); }
    s.l = mix(s.l || 0, lift, 1 - Math.exp(-3.2 * dt)); if (lift >= 1 && s.l > .995) { s.l = 1; }
    m.position.lerpVectors(tA.set(H[i].c[0], 0, H[i].c[1]), bead(u, tB), s.l); m.position.y += Math.sin(s.l * Math.PI) * 26; m.rotation.set(Math.sin(st.t * .9 + i) * .1 * s.l, -H[i].t + s.l * Math.sin(st.t * .4 + i * 2) * .5, Math.cos(st.t * .8 + i) * .1 * s.l);
  }
  function strandHouses(dt, p) {
    const w = st.scene === 'wind', reach = p * 1.02, n = orderH.length, alive = w ? wind.queue.length : 0; let k = 0;
    for (let j = 0; j < n; j++) {
      const i = orderH[j]; if (w && !wind.queue.includes(i)) { continue; }
      if (w) { liftHouse(i, j, k++ / Math.max(8, alive) * Math.min(1, alive / 16), 1, dt); } else { liftHouse(i, j, j / n * p, ss((reach - sOf[i] * .94) / .07), dt); }
    }
    list.length = 0; list.push(pts[0].copy(pull.handle)); const last = w ? Math.min(1, alive / 16) : p; for (let i = 1; i <= 16; i++) { const b = bead(i / 16 * Math.max(.02, last), pts[i]); b.y += 9; list.push(b); }
    if (!w && p < .995) { const s = reach * .97; for (let i = 0; i < 9; i++) { list.push(lineAt(s + (1 - s) * i / 8, pts[17 + i])); } }
    W.strand.set(list, 4.2, .9); W.strand.mesh.visible = !w || alive > 1; ball.visible = !w || alive > 0; ball.position.copy(pull.handle);
  }

  const RP = { footL: [.09, .05, .15], legLL: [.085, .15, .085], legUL: [.095, .15, .1], torso: [.22, .24, .17], armUL: [.065, .12, .065], armLL: [.065, .14, .065], head: [.2, .19, .18] }; let ghost = null, ghostParts = {};
  const free = part => Y.SLOTS.some((s, i) => s[0] === part && st.as[i] < 0);
  function dropGhost() { if (!ghost) { return; } for (const k in ghostParts) { ghostParts[k].material.dispose(); } W.drop(ghost); ghost = null; ghostParts = {}; }
  function makeGhost() {
    dropGhost(); ghost = new THREE.Group();
    for (const [n] of L.PARTS) { const p = POSE.pt(L.PIDX[n], ...L.cen(n)), r = RP[n] || RP[n.slice(0, -1) + 'L'], m = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), new THREE.MeshBasicMaterial({ color: '#fff3cf', transparent: true, opacity: 0, depthWrite: false, fog: false })); m.scale.set(r[2] * S, r[1] * S, r[0] * S); m.position.set(p[0] * S, p[1] * S, p[2] * S); ghost.add(m); ghostParts[n] = m; }
    W.scene.add(ghost);
  }
  function hot(a) {
    let b = null, d0 = 1e9; for (const k in ghostParts) { if (!free(k)) { continue; } const q = W.proj(ghostParts[k].position, VW, VH, scr), d = Math.hypot(q[0] - a[0], q[1] - a[1]); if (d < d0) { d0 = d; b = k; } }
    if (b === wind.hot) { return; }
    wind.hot = b || ''; for (const k in ghostParts) { ghostParts[k].material.color.set(k === wind.hot ? '#ffc53a' : '#fff3cf'); }
  }
  const layOut = () => { const as = [...st.as], rest = H.map((_, i) => i).filter(i => !as.includes(i)); for (let i = 0; i < as.length; i++) { if (as[i] < 0) { as[i] = rest.shift(); } } wind.B = Y.build(H, as); wind.fit = W.fit(Y, wind.B); wind.ver++; };
  function slotWorld(f) {   // where a house belongs in the body as it is now, how it lies there and its size: the same as in the giant that wakes
    if (f.ver === wind.ver) { return; }
    f.ver = wind.ver; const q = wind.B.place[f.slot], z = wind.fit[f.slot], b = L.PIDX[q.part], p = POSE.pt(b, z.c[0], z.c[1], z.c[2]), R = POSE.R, r = b * 9; f.k = z.k;
    f.q.setFromRotationMatrix(new THREE.Matrix4().set(R[r], R[r + 1], R[r + 2], 0, R[r + 3], R[r + 4], R[r + 5], 0, R[r + 6], R[r + 7], R[r + 8], 0, 0, 0, 0, 1)).multiply(W.lie(q, f.slot)); f.p.set(p[0], p[1], p[2]).multiplyScalar(S).addScaledVector(tA.set(0, 1, 0).applyQuaternion(f.q), -H[f.h].h / 2 * z.k);
  }
  function placeHouse(h, slot, at = 0) { st.as[slot] = h; const m = meshes[h]; wind.fly.push({ m, h, slot, from: m.position.clone(), q0: m.quaternion.clone(), p: new V3(), q: new THREE.Quaternion(), k: 1, t: at, ver: -1, done: at > 0 }); layOut(); }
  function nextHouse() {
    const at = dragAt || [VW / 2, VH / 2]; if (!wind.hot || !free(wind.hot)) { hot(at); }
    if (!wind.hot) { return; }
    placeHouse(wind.queue.shift(), Y.SLOTS.findIndex((q, i) => q[0] === wind.hot && st.as[i] < 0)); if (!free(wind.hot)) { hot(at); }
    const n = wind.queue.length; if (n && wind.queue[0] === HEAVY) { say('heaviest'); } else if (n <= 14 || standing[0] !== 'wind') { say(n ? 'left' : '', { n }); }
  }
  function flyHouse(f, dt) {   // -> whether it has landed
    slotWorld(f); f.t += dt;
    if (f.t >= .8 && f.done) { const near = 1 - Math.exp(-8 * dt); f.m.position.lerp(f.p, near); f.m.quaternion.slerp(f.q, near); f.m.scale.setScalar(mix(f.m.scale.x, f.k, near)); return f.t >= 1.1; }
    const u = ease(f.t / .8); f.m.position.lerpVectors(f.from, f.p, u); f.m.position.y += Math.sin(u * Math.PI) * 14; f.m.quaternion.slerpQuaternions(f.q0, f.q, u); f.m.scale.setScalar(mix(1, f.k, u)); if (!f.done && f.t > .62) { f.done = true; thud(95 + (f.slot * 37) % 60, .28, .22); }
    return false;
  }

  // ---------- the giant wakes and learns
  const T = { phase: 'first', t: 0, open: 1, strides: 0, sit: 0, aloneN: 0, camYaw: 0, camP: new V3(), need: 1, quiet: 0, ga: [0, 0], gb: [0, 0], on: [false, false], fails: 0, grace: 0, same: false, btn: '', wayAt: 0, gate: 0 };
  const reset = phase => Object.assign(T, { phase, t: 0, strides: 0, sit: 0, aloneN: 0, quiet: 0, grace: 0, solo: false, pair: false, lock: false, offer: false, auto: false, dusted: false, asked: -1, said: false, fresh: false, same: false, btn: '', walked: false, tap: false });
  const goalYaw = () => { const x = sim.pos[0] * S - place.C[0], z = sim.pos[2] * S - place.C[1], r = Math.hypot(x, z) || 1, k = (r - place.rad) / 150; return Math.atan2(-z / r - x / r * k, x / r - z / r * k); };
  const styleNow = () => { const T0 = cl(tempo.every * RATE, .3, .54), k = (T0 - .3) / .24; return { T: T0, len: mix(.23, .35, k), lean: mix(.24, 0, Math.min(1, k * 1.3)) }; };
  const applyBrain = () => { if (sim && teacher.good) { sim.th = [...teacher.good]; } }, crutch = () => (st.crutch ? { k: 40 * st.crutch, d: 13 * st.crutch } : null);
  function lend(k) {   // some bodies are too hard: a little balance is lent for good, and the page says so
    const first = !st.crutch; st.crutch = Math.min(1.6, k); if (!first) { return; }
    note('lhelp', { n: st.falls }); notice('helped', { n: st.falls }, 7); track('help', st.falls);
  }
  function learned(r) {
    st.indep = r.t >= 24 && teacher.gens >= 14 ? 1 : cl(teacher.goodK * 1.07, 0, 1); if (teacher.gens >= 30 && st.indep < .95) { lend(Math.max(st.crutch, .6)); }
    if (st.crutch) { st.indep = 1; }
    T.fresh = true;
  }
  const learn = () => { teacher.gen(styleNow(), learned); };
  const homeGrip = i => [VW / 2 + (i ? -1 : 1) * Math.min(VW * .27, 130), VH - edge.b - Math.max(140, 36 + btnsH + 62)];
  function gripDown(p, id) {
    if (T.phase === 'rest') { getUp(); if (st.scene === 'teach') { say(''); } return; }
    if (T.phase === 'stop') { if (sim.mode === 'walk') { sim.stop = false; T.phase = 'alone'; T.t = 0; } else { getUp(); } return; }
    if (T.lock || st.scene === 'way' || p[1] < VH * .55) { return; }
    let i = p[0] > VW / 2 ? 0 : 1; if (grips[i] !== null) { i = 1 - i; }
    if (grips[i] !== null) { return; }
    grips[i] = id; const h = homeGrip(i); gripPos[i][0] = h[0]; gripPos[i][1] = h[1];
  }
  function gripMove(p, dx, dy, id) { const i = grips.indexOf(id); if (i < 0) { return; } const h = homeGrip(i); gripPos[i][0] = cl(gripPos[i][0] + dx, h[0] - 40, h[0] + 40); gripPos[i][1] = cl(gripPos[i][1] + dy, h[1] - 86, h[1] + 34); }
  function gripUp(p, id) { const i = grips.indexOf(id); if (i >= 0) { grips[i] = null; } }
  function tapGiant(p) { if (!gv || T.phase !== 'alone' || p[1] > VH * .7) { return; } const q = W.proj(tA.setFromMatrixPosition(gv.win.matrixWorld), VW, VH, scr); if (Math.hypot(q[0] - p[0], q[1] - p[1]) < 44) { openLog(); } }
  const raised = i => cl((homeGrip(i)[1] + 6 - gripPos[i][1]) / 78, 0, 1);
  function wanted(i) {   // how high this hand is led: by its thumb, by the other one when only one is down, half way while the giant waits
    if (T.on[i]) { return raised(i); }
    if (T.on[1 - i] && T.solo) { const o = raised(1 - i); return T.phase === 'down' ? o : 1 - o; }
    return T.grace > 0 ? .45 : 0;
  }
  function readThumbs(dt) {
    const on = T.on, k = 1 - Math.exp(-14 * dt), k2 = 1 - Math.exp(-6 * dt); on[0] = grips[0] !== null; on[1] = grips[1] !== null;
    for (const i of [0, 1]) {
      const h = homeGrip(i), f = on[i] && touch.get(grips[i]); ups[i] = mix(ups[i], wanted(i), k); if (!on[i]) { gripPos[i][0] = mix(gripPos[i][0], h[0], k2); gripPos[i][1] = mix(gripPos[i][1], h[1], k2); }
      const x = f ? cl(f.p[0], 45, VW - 45) : h[0], y = f ? f.p[1] - 78 : h[1]; shown[i][0] = mix(shown[i][0] || x, x, k); shown[i][1] = mix(shown[i][1] || y, y, k);
    }
    return on[0] || on[1];
  }
  function sitDown() {
    st.falls++; sim.mode = 'sit'; sim.modeT = 0; sim.stop = false; if (T.phase === 'alone' && st.indep >= .95 && ++T.fails > 2) { T.fails = 0; lend(st.crutch + .5); }
    T.phase = 'down'; T.t = 0; T.sit = 0; T.auto = false; T.offer = false; st.best = Math.max(st.best, T.aloneN); T.aloneN = 0; T.strides = 0; T.grace = 0; T.same = false; T.dusted = false; if (st.scene === 'teach') { buttons(); }
    learn(); save();
  }
  function getUp() { const s = sim; T.phase = 'rise'; T.t = 0; T.dusted = false; T.auto = true; T.said = false; s.mode = 'stand'; s.modeT = 0; s.split = [0, 0]; s.wide = 0; s.fn.fill(0); thud(60, .35, .5); }
  function events(s) {
    for (const e of s.ev) {
      if (e !== 'step') { continue; }
      const k = s.steps[s.steps.length - 1], f = k.s ? 11 : 8; thud(k.s ? 58 : 64, .5, .5, .3); if (T.phase !== 'come' && !calm) { W.dust(s.P[f * 3] * S, s.P[f * 3 + 2] * S, 5, 14, .55); }
      onStep();
    }
    s.ev.length = 0;
  }
  function stepAlone() {
    T.aloneN++; if (st.scene === 'teach') { st.alone++; }
    if (T.phase === 'alone' && T.aloneN === 10 && !st.did10) { st.did10 = true; finished = true; note('lten', { n: st.falls }); track('first10', st.falls); pay('ten', 30, 'coins10'); save(); }
    if (T.aloneN > 30) { T.fails = 0; }
  }
  function onStep() {
    if (T.phase === 'alone' || T.phase === 'first') { stepAlone(); } else { T.strides++; if (T.strides % 2 === 0 && T.phase === 'held') { learn(); } }
    if (T.fresh) { applyBrain(); T.fresh = false; }
    if (sim.steps.length > 60) { sim.steps.splice(0, 20); }
  }
  function pay(key, n, line, o) {   // the day's coins may be spent already: then nothing is said, and this city can still pay another day
    if (st.paid.includes(key)) { return; }
    let got = 0; try { got = Number(host.coins(n, 'giant')) || 0; } catch (e) { got = 0; }
    if (got > 0) { st.paid.push(key); sound('coin'); T.said = true; notice(line, { ...o, n: got }, 5); }
  }
  const lookCam = () => cl(angle(Math.atan2(camP.x - sim.pos[0] * S, camP.z - sim.pos[2] * S) - sim.att.yaw), -1, 1);
  function steer() { const s = sim, x = s.pos[0] * S; if (s.mode !== 'walk') { return 0; } return place.open ? cl(1.2 * angle(Math.atan2(-x, 260) - s.heading), -.3, .3) : cl(1.1 * angle(goalYaw() - s.heading), -.32, .32); }

  // what the giant is doing. s: its body, hold: a hand is held, lift: how high the higher hand is, way: it is on a journey
  const doing = {
    first(s) {
      s.help = null; if (T.t < 1.7) { s.look = [0, .2 * ss(T.t - .6)]; } else if (s.mode === 'stand') { s.th = L.clumsy(); s.walk(0); s.look = [0, 0]; }
      if (s.fallen() || T.t > 12) { sitDown(); }
    },
    down(s, dt, hold, lift, way) {
      T.sit += dt; s.help = { k: 110, d: 42 }; s.look = T.sit > 1.6 ? [lookCam() * .7, -.25] : [0, .25];
      if (T.sit > .5 && !T.dusted && s.pos[1] < .24) { T.dusted = true; thud(42, .8, .8, .5); if (!calm) { W.dust(s.pos[0] * S, s.pos[2] * S, 16, 42, 1.25); } }
      if (way) { if (T.sit > 2.6) { getUp(); } return; }
      if (T.sit > 1.2) { say(st.falls < 3 && !(hold && T.sit > 5) ? 'sat' : 'lift'); }
      if (T.sit > 1.3 && hold && lift > .55) { getUp(); T.auto = false; say('rising'); }
    },
    rise(s, dt, hold) {
      const u = cl(T.t / 2.3, 0, 1), low = s.pos[1] < L.HIPH * .965; s.hold.a = Math.max(s.hold.a, .6); if (T.auto) { s.hold.up[0] = s.hold.up[1] = .55; }
      s.pose.crouch = .8 * (1 - ss(u * 1.2)); s.help = { k: 260 * (1 - u * .8), d: 62 * (1 - u * .7), br: 60 * (1 - u), up: low ? 620 * (1 - u * .55) : 0 }; s.look = [0, 0];
      if (T.t > 2.4 || (T.t > 1.5 && !low)) { s.pose.crouch = 0; tempo.last = 0; T.quiet = 0; T.t = 0; T.strides = 0; if (T.auto && !hold) { T.phase = 'let'; T.walked = false; T.aloneN = 0; } else { T.phase = 'held'; } T.auto = false; } else if (!hold && !T.auto && T.t > .8) { T.phase = 'down'; T.sit = 1; s.mode = 'sit'; }
    },
    held(s, dt, hold) {
      const k = mix(8, 34, T.need); s.help = { k, d: k * .28 }; s.look = [lookCam() * .75, -.12]; T.quiet += dt; stride(s, 0); stride(s, 1);
      if (s.mode === 'walk') { s.th[0] = cl(tempo.every * RATE * 1.15, .34, .72); if (T.quiet > 2.8) { s.stop = true; s.help = { k: 90, d: 34, br: 150 }; } }
      heldLine();
      if (s.fallen()) { sitDown(); } else if (!hold) { if (T.left && st.indep < .95) { T.phase = 'down'; T.sit = 1; T.dusted = true; s.mode = 'sit'; s.modeT = 0; s.stop = false; } else { T.phase = 'let'; T.t = 0; T.aloneN = 0; T.walked = s.mode === 'walk'; applyBrain(); } }
    },
    let(s, dt, hold) {
      s.help = crutch(); if (hold) { T.phase = 'held'; T.t = 0; } else if (T.walked) { T.phase = 'alone'; T.t = 0; s.stop = false; } else { s.look = [0, .75 * ss(T.t / .5) * (1 - ss((T.t - 1.5) / .5))]; if (T.t > 1.7) { T.phase = 'alone'; T.t = 0; applyBrain(); s.walk(lastSide === 0 ? 1 : 0); } }
      if (s.fallen()) { sitDown(); }
    },
    alone(s, dt, hold, lift, way) {
      s.help = crutch(); const v = T.aloneN >= 2 && (T.t % 14) < 7, k = 1 - Math.exp(-2.4 * dt); s.look = [mix(s.look[0], v ? lookCam() : 0, k), mix(s.look[1], v ? -.12 : .12, k)]; if (T.aloneN > st.best) { st.best = T.aloneN; }
      if (!way) { aloneLine(s); }
      if (hold) { T.phase = 'held'; T.t = 0; T.strides = 0; T.quiet = 0; if (s.mode === 'walk') { tempo.last = st.t; } } else if (s.fallen()) { sitDown(); } else if (st.t - lastTouch > 100) { T.phase = 'stop'; T.t = 0; }
    },
    // nobody has touched it for a while: it rests, and so does the phone
    stop(s, dt, hold, lift, way) {
      s.stop = true; s.help = { k: 100, d: 38, br: Math.min(240, 120 + T.t * 60) }; if (!s.fallen() && s.mode !== 'stand' && T.t <= 3.6) { return; }
      s.mode = 'sit'; s.modeT = 0; s.stop = false; T.phase = 'rest'; T.t = 0; T.offer = false; if (!way) { buttons(); }
      if (T.btn !== 'there') { say('rest'); }
    },
    rest(s) { s.help = { k: 110, d: 42 }; s.look = [0, .3 * ss(T.t / 2)]; },
  };
  function stride(s, i) {   // a thumb that goes up is a step. The giant takes its pace from them
    if (ups[i] < .34) { lead[i] = 0; }
    if (ups[i] <= .56 || lead[i]) { return; }
    lead[i] = 1; const el = st.t - tempo.last, other = i !== lastSide; if (tempo.last && el > .35 && el < 4 && other) { tempo.every = mix(tempo.every, cl(el, .9, 2.4), .4); tempo.n++; }
    if (T.t <= .5) { return; }
    if (!other && s.mode !== 'stand') { T.same = true; return; }
    T.same = false; tempo.last = st.t; lastSide = i; T.quiet = 0; if (s.mode === 'stand') { s.walk(i); }
    s.stop = false;
  }
  function heldLine() {   // what the thumbs have to do now
    if (T.grace > 0 || !(T.on[0] || T.on[1]) || T.t < .3) { return; }
    if (st.indep >= .95 && T.strides > 3) { say('letgo'); } else if (T.on[0] && T.on[1] && ups[0] > .56 && ups[1] > .56 && T.quiet > 2) { say('lower'); } else if (T.same) { say('otherone'); } else { say(T.strides < 6 ? 'steps' : 'pace'); }
  }
  const THUMBS = ['letgo', 'lower', 'otherone', 'steps', 'pace'];
  function aloneLine(s) {
    if (st.swap && s.steps.length >= 6) { limp(); } else if (T.aloneN > 8) { T.said = true; say(T.offer && !st.visited.length ? 'next' : 'alone'); } else if ((!T.said && T.aloneN > 0) || THUMBS.includes(standing[0])) { T.said = true; say('first'); }   // the lines about thumbs go away when none is down
    if (T.aloneN >= 10 && !T.offer) { offers(); }
    if (T.aloneN % 6 === 5 && T.asked !== T.aloneN) { T.asked = T.aloneN; learn(); }
  }
  function control(dt) {
    const s = sim, on = T.on, thumbs2 = readThumbs(dt); T.t += dt; if (thumbs2) { T.grace = 0; T.left = false; } else if (T.grace > 0) { T.grace -= dt; T.left = true; }
    const hold = (thumbs2 || T.grace > 0) && !T.lock; T.need = mix(T.need, 1 - .82 * st.indep, 1 - Math.exp(-1.2 * dt)); s.turn = steer(); T.solo = T.solo || (hold && on[0] !== on[1] && !T.pair);
    if (on[0] && on[1]) { T.pair = true; T.solo = false; }
    if (!hold) { T.pair = T.solo = false; }
    const both = (on[0] && on[1]) || T.solo || T.grace > 0, firm = both ? 1 : .55, a = hold ? firm * mix(.35, 1, T.need) : 0; s.hold.a = mix(s.hold.a, a, 1 - Math.exp(-(a > s.hold.a ? 6 : 9) * dt)); if (s.hold.a < .01) { s.hold.a = 0; }
    s.hold.up[0] = ups[0]; s.hold.up[1] = ups[1]; doing[T.phase](s, dt, hold, Math.max(ups[0], ups[1]), st.scene === 'way'); if (!hold) { T.left = false; }
  }
  let limpAt = 0;
  function stepTime(k) { let n = 0, v = 0; for (let i = sim.steps.length - 1; i >= 0 && n < 6; i--) { if (sim.steps[i].s === k) { v += sim.steps[i].t; n++; } } return n ? v / n * Math.sqrt(S) / TIME : 0; }   // seconds of a step with this foot
  function limp() {
    if (st.t < limpAt) { return; }
    limpAt = st.t + 1.5;
    say(HEAVY === st.mine ? 'limpmine' : 'limp', { a: num(stepTime(0), 1), b: num(stepTime(1), 1) });
  }

  // ---------- what can be done next: the buttons at the bottom. Nothing is offered while it learns
  const giveOf = k => { try { return (host.offer && host.offer(k)) || ''; } catch (e) { return ''; } }; let askedTo = 0;
  function reward(kind, done) {   // a video, or nothing at all for those who do not need one. The game says it when there is no video
    if (Date.now() < askedTo || !host.rewarded) { return; }
    askedTo = Date.now() + 120000; const back = (ok, n) => { askedTo = 0; if (freed || closing) { return; } comeBack(); if (ok) { done(Number(n) || 0); } };
    try { host.rewarded(kind, back); } catch (e) { back(false); }
  }
  function again() {   // the coins of this arrival once more
    const n = place && place.id !== st.home.id && host.extra ? Number(host.extra()) || 0 : 0, how = n > 0 ? giveOf('coins') : ''; if (!how) { return []; }
    return [[t(how === 'now' ? 'more0' : 'more', { n }), () => reward('coins', got => { if (got > 0) { sound('coin'); notice('again', { n: got, c: place.name }, 5); } if (T.offer) { offers(); } else { buttons(...again()); } }), 'gp-gold gp-row']];
  }
  function offers() {
    T.offer = true; if (place.id === st.home.id) { buttons([t('send'), choosePlace, 'gp-gold']); return; }
    const more = again(); buttons(...more, [t('home', { c: st.home.name }), () => depart(st.home.id, st.home.name), more.length ? '' : 'gp-gold'], [t('other'), choosePlace]);
  }
  function follow(dt) { const s = sim, x = s.pos[0] * S, z = s.pos[2] * S, k = 1 - Math.exp(-2.2 * dt); T.camP.x = cut ? x : mix(T.camP.x, x, k); T.camP.z = cut ? z : mix(T.camP.z, z, k); T.camYaw += angle(s.heading - T.camYaw) * (1 - Math.exp(-.9 * dt)); const a = T.camYaw - .5, d = wide ? 440 : 560, low = 1 - cl(s.pos[1] / .66, 0, 1); wantF = 33; camK = 3.2; wantP.set(T.camP.x + Math.sin(a) * d, mix(150, 175, low), T.camP.z + Math.cos(a) * d); wantL.set(T.camP.x, (wide ? 74 : 82) - W.U.uK.value * d * d, T.camP.z); }

  // ---------- the journey and the arrival
  const kmDone = () => { const r = st.trip; return r ? r.km * cl((Date.now() - r.at) / Math.max(1, r.eta - r.at), 0, 1) : 0; }, arrived = () => !!st.trip && Date.now() >= st.trip.eta;
  function choosePlace() {
    if (!place || place.open) { return; }
    let l = []; try { l = host.places() || []; } catch (e) { l = []; }
    const e = document.createElement('div'); e.className = 'gp-list';
    for (const p of l) {
      if (p.id === place.id || p.id === st.home.id) { continue; }
      const b = press(p.name, () => { closeSheet(); depart(p.id, p.name); }), s = document.createElement('span'); b.className = '';
      s.textContent = [st.visited.includes(p.id) ? t('been') : '', p.km > 0 ? num(Math.round(p.km)) + ' km' : ''].filter(Boolean).join(' · '); b.append(s); e.append(b);
    }
    sheet(t('where'), t('long'), [[t('close'), closeSheet]], e);
  }
  function collect() {   // every city it visits leaves a house on it, one each -> whether there is a new one
    const p = place; if (!p || !p.gift || !gv || !sim || p.id === st.home.id || st.extras.some(x => x.id === p.id || x.from === p.name)) { return false; }
    st.extras.push({ raw: p.gift, from: p.name, id: p.id, at: Date.now() }); hang(gv, st.extras.length - 1); sim.body = bodyOf(st.as); teacher.setBody(sim.body); return true;
  }
  async function depart(id, name) {
    if (!sim || !place || place.open) { return; }
    const from = place.name; collect(); let r = null; try { r = host.trip(id); } catch (e) { r = null; }
    if (!r || !Number.isFinite(r.eta)) { save(); return; }
    finished = true; st.trip = { to: id, name, from, at: r.at || Date.now(), eta: r.eta, km: r.km || 0 }; note('lleft', { a: from, c: name }); save(); track('send', Math.round(r.km || 0)); await way();
  }
  async function way() {
    const r = st.trip; if (!await openCountry(r.name) || !await newGiant()) { return; }
    putSim(0, 0, 0, teacher.good); reset('alone'); st.scene = 'way'; T.open = 1; sim.walk(0); T.camYaw = 0; T.wayAt = 0; tapeOff(); $('more').hidden = false; wayLine(); reveal();
  }
  const wayLine = () => say('way', { c: st.trip.name, w: words.when(st.trip.eta) });
  function wayButtons() {
    const how = arrived() ? 'there' : giveOf('arrive'); if (how === T.btn) { return; }
    T.btn = how; if (how === 'there') { say('there', { c: st.trip.name }); buttons([t('see', { c: st.trip.name }), arrive, 'gp-gold']); } else if (how) { buttons([t(how === 'now' ? 'soon0' : 'soon'), hurry]); } else { buttons(); }
  }
  function hurry() {
    reward('arrive', () => {
      let r = null; try { r = host.hurry(); } catch (e) { r = null; }
      if (st.scene !== 'way' || !st.trip || !r || r.to !== st.trip.to) { return; }
      Object.assign(st.trip, { at: r.at, eta: r.eta }); save(); T.btn = ''; if (arrived()) { arrive(); }
    });
  }
  function wayTick(dt) {
    control(dt); follow(dt); place.group.position.z = Math.floor(sim.pos[2] * S / 600) * 600; if (T.phase !== 'rest' && standing[0] === 'rest') { wayLine(); }
    if (st.t > T.wayAt) { T.wayAt = st.t + 2; wayButtons(); }
  }
  async function arrive() {
    const r = st.trip; if (!r) { return; }
    const home = r.to === st.home.id; if (!await open(r.to, r.name, arrive) || !await newGiant()) { return; }
    const [x, z] = place.home; tapeOff();
    if (home) { note('lback', { c: r.name }); land(r.to); putSim(x, z, place.yaw, teacher.good); startAlone(); T.said = true; const all = st.extras.length, n = Math.min(all, W.VISITORS); notice(n ? 'returned' : 'returned0', { c: r.name, n, d: all ? st.extras[all - 1].from : '' }, 7); track('home', 0); reveal(); return; }
    curve(4.6e-4); T.gate = 0; putSim(x, z - 640, 0, teacher.good); sim.walk(0); reset('come'); T.lock = true; st.scene = 'come'; $('more').hidden = true; say('come', { c: r.name }); reveal();
  }
  function land(id) { finished = true; st.at = id; if (!st.visited.includes(id) && id !== st.home.id) { st.visited.push(id); } st.trip = null; save(); try { host.tripDone(); } catch (e) { /* the journey stays and is seen again */ } }
  function startAlone() { reset('alone'); st.scene = 'teach'; T.open = 1; T.camYaw = place.yaw; sim.walk(0); $('more').hidden = false; }
  const coming = {
    come(s, dt, gx, d) {
      s.help = crutch(); s.turn = cl(1.2 * angle(Math.atan2(gx - s.pos[0] * S, Math.max(120, d)) - s.heading), -.3, .3); s.look = [0, d < 260 ? .12 : 0]; if (d < 250 && standing[0] !== 'walked') { say('walked', { c: place.name }); }
      if (d < 26 || T.gate) { T.gate += dt; s.stop = true; s.help = { k: 130, d: 46, br: Math.min(260, 120 + T.gate * 90) }; if (s.mode === 'stand' || T.gate > 3.4) { s.mode = 'stand'; T.phase = 'crouch'; T.t = 0; } }
      if (s.fallen()) { const z = s.pos[2] * S; putSim(gx, z, 0, s.th); sim.walk(0); }
    },
    crouch(s) {
      const u = ss(T.t / 3.2); s.pose.crouch = .72 * u; s.turn = 0; s.help = { k: 90, d: 40, br: 60 }; s.reach = [ss((T.t - 1.5) / 1.6), 0]; s.look = [lookCam() * .8, -.25 * u]; if (T.t <= 3.4) { return; }
      say('hand'); if (!T.tap && !touch.size) { return; }
      const n = place.name, id = place.id; T.tap = false; T.phase = 'lift'; T.t = 0; sound('win'); say(''); note('lcame', { c: n }); land(id); track('arrive', st.visited.length); pay('at-' + id, 50, 'coins', { c: n });
      if (collect()) { notice('gift', { c: n }, 6); save(); }
    },
    lift(s) {
      const u = ss(T.t / 1.8); s.pose.crouch = .72 * (1 - u); s.reach = [1 - u, 0]; s.help = { k: 80, d: 36, br: 40 }; if (T.t <= 1.9) { return; }
      reset('let'); T.said = holdTo > 0; st.scene = 'teach'; T.camYaw = s.heading; T.camP.set(s.pos[0] * S, 0, s.pos[2] * S); $('more').hidden = false; T.settle = true; buttons(...again()); save();
    },
  };
  function comeTick(dt) {
    const s = sim, gx = place.home[0], gz = place.home[1], d = gz - s.pos[2] * S; T.t += dt; readThumbs(dt); coming[T.phase](s, dt, gx, d); if (st.scene !== 'come') { return; }
    const near = 1 - cl((d - 30) / 560, 0, 1); W.U.uK.value = 4.6e-4 * (1 - .9 * ss(near * 1.15)); wantF = mix(30, 34, near); camK = 1.5; const gone = (s.pos[0] * S - gx) * .6; wantP.set(gx + gone + mix(6, 70, near), mix(52, 86, ss(near)), gz + mix(170, wide ? 300 : 405, ss(near * 1.2 - .15))); const eye = wantP.z - gz, on = Math.min(1, (eye + mix(260, 0, near)) / Math.max(1, eye + d)); wantL.set(mix(wantP.x, s.pos[0] * S, on), mix(-14, wide ? 66 : 50, near), gz - mix(260, 0, near));
  }
  function teachTick(dt) { if (T.settle) { const k = W.U.uK.value * Math.exp(-dt); if (k < 1e-7) { T.settle = false; curve(0); } else { W.U.uK.value = k; } } control(dt); follow(dt); }
  const tapeOff = () => { W.strand.mesh.visible = ball.visible = false; };

  // ---------- the scenes
  const scenes = {
    pull: {
      enter(moved) {
        meshes.forEach((m, i) => { W.scene.add(m); m.position.set(H[i].c[0], 0, H[i].c[1]); m.rotation.set(0, -H[i].t, 0); }); for (const h of holes) { h.visible = false; }
        pull.p = pull.full = pull.on = pull.t = 0; pull.handle.set(X0 + 14, 14, L0[0].z); pull.target.copy(pull.handle); camK = 1.6; say(moved ? 'moved' : 'pull');
      },
      move(p, dx, dy) { if (pull.t > .6) { pull.p = cl(pull.p + (-dy + Math.abs(dx) * .12) / (VH * .62), pull.p, 1); } },
      tap(p) {
        if (pull.p > .04) { return; }
        let b = null; H.forEach((h, i) => { const q = W.proj(tA.set(h.c[0], h.h * .6, h.c[1]), VW, VH, scr), d = Math.hypot(q[0] - p[0], q[1] - p[1]); if (d < 60 && (!b || d < b.d)) { b = { d, i }; } }); if (b && b.i !== st.mine) { light(b.i); say('pull'); }
      },
      tick(dt) {
        pull.t += dt; if (pull.t > .7 && !pull.on) { pull.on = 1; light(st.mine); }
        if (pull.on && pull.glow) { pull.lit = Math.min(1, pull.lit + dt * 1.4); pull.glow.scale.setScalar(.01 + 54 * ease(pull.lit)); }
        const e = ss(pull.p); pull.target.set(mix(X0 + 14, HOME[0] + 6, e), 14 + 212 * Math.pow(pull.p, .8), L0[0].z + 8 * Math.sin(st.t)); pull.handle.lerp(pull.target, 1 - Math.exp(-6 * dt)); streetCamera(ss(pull.p * 1.15)); strandHouses(dt, pull.p); if (pull.p > .3 && pull.p < 1) { say('up'); }
        if (pull.p >= 1) { pull.full += dt; if (pull.full > 1.1) { go('wind'); } }
      },
    },
    wind: {
      enter() {
        if (!st.as) { st.as = new Array(X.NEED).fill(-1); }
        wind.fly = []; wind.path = 0; wind.hot = ''; wind.born = false; wind.queue = orderH.filter(i => i !== st.mine && !st.as.includes(i)); dragAt = null; makeGhost(); if (!st.as.includes(st.mine)) { placeHouse(st.mine, Y.HEART); }
        st.brain = null; camK = 1.4; $('more').hidden = false; say('wind'); track('pull', 0); save();
      },
      down(p) { dragAt = [p[0], p[1] - 64]; hot(dragAt); },
      move(p, dx, dy) { if (!dragAt) { dragAt = [0, 0]; } dragAt[0] = p[0]; dragAt[1] = p[1] - 64; hot(dragAt); wind.path += Math.hypot(dx, dy); while (wind.path > 42 && wind.queue.length) { wind.path -= 42; nextHouse(); } },
      up() { if (dragAt) { save(); } dragAt = null; },
      tick(dt) {
        const d = wide ? 400 : 520; wantF = 34; wantP.set(HOME[0] + d, 135, HOME[1] + 95); wantL.set(HOME[0], wide ? 105 : 92, HOME[1]); pull.target.set(HOME[0] - 34, 300, HOME[1] - 30); pull.handle.lerp(pull.target, 1 - Math.exp(-2 * dt)); strandHouses(dt, 1);
        let landed = true; for (const f of wind.fly) { if (!flyHouse(f, dt)) { landed = false; } }
        for (const k in ghostParts) { const g = ghostParts[k].material, open = free(k) ? .3 : 0; g.opacity = mix(g.opacity, k === wind.hot ? .75 : open, .15); }
        if (!wind.queue.length && landed && !wind.born) { wind.born = true; newGiant(5).then(ok => { if (ok) { born(); } }, e => { wrong('birth', e); closing = true; host.fail('birth'); }); }
      },
    },
    teach: { down: gripDown, move: gripMove, up: gripUp, tap: tapGiant, tick: teachTick }, way: { down: gripDown, up: gripUp, tap: tapGiant, tick: wayTick }, come: { down: () => { T.tap = T.phase === 'crouch' && T.t > 3.4; }, tick: comeTick },
  };
  const go = (s, o) => { st.scene = s; if (scenes[s].enter) { scenes[s].enter(o); } };
  function resumeWind() {   // closed half way through: the houses already in the body are in their places
    meshes.forEach((m, i) => { W.scene.add(m); m.rotation.set(0, -H[i].t, 0); m.userData.l = 1; }); pull.p = 1; pull.handle.set(HOME[0] - 34, 300, HOME[1] - 30); pull.target.copy(pull.handle); const had = st.as.map((h, i) => [h, i]).filter(x => x[0] >= 0);
    go('wind'); wind.fly = []; for (const [h, i] of had) { placeHouse(h, i, 2); }
    for (const f of wind.fly) { slotWorld(f); f.m.position.copy(f.p); f.m.quaternion.copy(f.q); f.m.scale.setScalar(f.k); }
  }
  const tall = () => Math.round(frameOf.S * 1.56), noteBorn = () => { note('lborn', { m: num(tall()), n: X.NEED }); track('born', tall()); };
  function born() {   // the giant that newGiant() has made takes the place of the loose houses, in the same picture
    dropMeshes(); dropGhost(); wind.fly = []; wind.B = null; tapeOff(); unglow(); putSim(HOME[0], HOME[1], YAW0, teacher.S.m); showSim(sim, prev, 1, gv); thud(60, .5, .6); st.at = st.home.id; st.scene = 'teach'; reset('first'); T.open = 0; T.need = 1; T.fails = 0; tempo.every = 1.6; T.camYaw = YAW0; T.camP.set(HOME[0], 0, HOME[1]); $('more').hidden = false;
    say('wakes'); noteBorn(); save();
  }

  // ---------- the menu
  // the heaviest house that may change places (the player's own stays in the chest), and whether it is in a foot already
  const heavy = () => { let h = -1; H.forEach((x, i) => { if (i !== st.mine && (h < 0 || x.vol > H[h].vol)) { h = i; } }); return h; };
  const inFoot = () => { const a = st.as.indexOf(heavy()); return a >= 0 && Y.SLOTS[a][0].startsWith('foot'); };
  function footRow() {
    if (!st.swap && inFoot()) { return []; }
    const put1 = HEAVY === st.mine ? 'footmine' : 'foot'; return [[t(st.swap ? 'unfoot' : put1), () => { closeSheet(); heavyFoot(); }]];
  }
  $('more').onclick = () => {
    sound('tap'); const rows = [], can = st.scene === 'teach' && sim && ['alone', 'let', 'held', 'rest'].includes(T.phase); if (can && st.did10 && T.phase === 'alone') { rows.push([t('send'), () => { closeSheet(); choosePlace(); }, 'gp-gold']); }
    if (gv) { rows.push([t('share'), sharePicture], [t('log'), openLog]); }
    if (can) { rows.push(...footRow()); }
    rows.push([t('anew'), askNew], [t('close'), closeSheet]); sheet(t('mine'), gv && st.crutch ? t('helps') : '', rows);
  };
  function askNew() { sheet(t('sure'), t('lose'), [[t('keep'), closeSheet, 'gp-gold'], [t('erase'), () => { closeSheet(); track('new', st.alone); eraseAll(); }]]); }
  function eraseAll() {   // the city asks which street the next one is made of
    teacher.stop(); making++; finished = false; st.scene = ''; try { host.reset(); } catch (e) { /* the next save replaces it */ }
    if (gv) { gv.free(); gv = null; }
    sim = null; dropMeshes(); dropGhost(); Object.assign(st, fresh()); st.brain = null; leave();
  }
  function openLog() {   // its life by dates, with the house of every city
    const e = document.createElement('div'); e.className = 'gp-list'; const all = [...st.log, ...st.extras.map(x => [x.at, 'lhouse', { c: x.from }])].sort((a, b) => a[0] - b[0]);
    for (const [ms, k, o] of all) { const p = document.createElement('p'), b = document.createElement('b'); b.textContent = words.date(ms); p.append(b, t(k, o)); e.append(p); }
    sheet(t('done'), t('sum', { f: t('falls', { n: st.falls }), n: t('count', { n: st.alone }) }), [[t('close'), closeSheet, 'gp-gold']], e);
  }
  // a giant at rest is a still picture: a little of its rest again, with its eyes shut, and the new body is drawn
  function showBody() { if (T.phase === 'rest') { T.t = Math.min(T.t, 3); } wakeUp(); }
  function heavyFoot() {   // the heaviest house changes places with the one in the toe of the left foot; nothing else changes
    if (!gv || !sim) { return; }
    if (st.swap) { st.as = st.swap; st.swap = null; } else { const h = heavy(), a = st.as.indexOf(h); if (a < 0 || a === 1) { return; } st.swap = [...st.as]; st.as[a] = st.as[1]; st.as[1] = h; }
    newBody = true; newGiant(5).then(ok => { if (ok) { showBody(); } }, e => wrong('remake', e)); sim.steps.length = 0; limpAt = 0; T.said = false; thud(70, .5, .5); save();
  }
  function photo() {
    draw(); const g = $('gl'), c = document.createElement('canvas'), x = c.getContext('2d'), w = c.width = 1080, h = c.height = 1350, foot1 = 150, k = Math.max(w / g.width, (h - foot1) / g.height), sw = w / k, sh = (h - foot1) / k; x.drawImage(g, (g.width - sw) / 2, (g.height - sh) * .3, sw, sh, 0, 0, w, h - foot1);
    x.fillStyle = '#fffaf0'; x.fillRect(0, h - foot1, w, foot1); x.fillStyle = '#f2b43c'; x.fillRect(0, h - foot1, w, 6); x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#5a3320';
    const text = t('band', { c: st.home.name }); let size = 45; do { size--; x.font = '600 ' + size + 'px "GK Fredoka", sans-serif'; } while (size > 20 && x.measureText(text).width > w - 64);
    x.fillText(text, w / 2, h - foot1 + 58); x.font = '500 28px "GK Fredoka", sans-serif'; x.fillText('Teselo · ' + credit(), w / 2, h - foot1 + 112); return c;
  }
  const SENT = { saved: 'shsaved', text: 'shtext', failed: 'shfail' };
  async function sharePicture() {   // and then the page says how it went
    closeSheet(); track('share', 0); let r = false; try { r = await host.share(photo(), t(st.street ? 'photo' : 'photo0', { s: st.street, c: st.home.name })); } catch (e) { r = false; }
    if (freed || closing) { return; }
    notice(SENT[r] || (r ? 'shok' : 'shfail'), null, 5); lastTouch = st.t; wakeUp();
  }

  // ---------- drawn over the picture: the bands from the thumbs to the hands, the two buttons, the ring round what is touched next
  const over = $('over'), ox = over.getContext('2d'), thumbs = [$('g0'), $('g1')], ring = $('ring'), was = ['', '', '']; let inked = false, ringOn = false; const move = (e, i, x, y) => { const s = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`; if (was[i] !== s) { was[i] = s; e.style.transform = s; } };
  const BANDS = [['rgba(94,52,20,.55)', 4, 1.5], ['#f0a81e', 0, 0], ['#ffe08a', -1, 0]];
  function ringAt() {   // the golden ball before anybody has moved it, the giant's hand when it is held out
    if (st.scene === 'pull') { return pull.t > 1.4 && pull.p < .02 && !touch.size ? tA.copy(pull.handle) : null; }
    return st.scene === 'come' && gv && T.phase === 'crouch' && T.t > 3.2 ? tA.setFromMatrixPosition(gv.hands[0].matrixWorld) : null;
  }
  function thumb(i, use) {
    const e = thumbs[i], on = use && T.on[i], idle = T.solo ? .5 : .92, off = T.phase === 'alone' ? .4 : idle, shows = on ? 1 : off, al = use ? shows : 0, a0 = T.ga[i]; T.ga[i] = Math.abs(al - a0) < .01 ? al : mix(a0, al, .12); if (T.ga[i] !== a0) { e.style.opacity = T.ga[i].toFixed(2); }
    if (on !== e.classList.contains('on')) { e.classList.toggle('on', !!on); }
    if (T.ga[i] > 0) { move(e, i, shown[i][0], shown[i][1]); }
    T.gb[i] = mix(T.gb[i], on || (use && T.solo && T.on[1 - i]) ? 1 : 0, .12); if (use && T.gb[i] >= .02) { band(i); }
  }
  function band(i) {
    const f = sim.hold.f, k = i * 3, need = T.need, pullF = cl(Math.sqrt(f[k] * f[k] + f[k + 1] * f[k + 1] + f[k + 2] * f[k + 2]) / 260, 0, 1), p = W.proj(tA.setFromMatrixPosition(gv.hands[i].matrixWorld), VW, VH, scr), x = shown[i][0], y = shown[i][1] - 34, sag = (1 - pullF) * 46 + 6, w = mix(7, 12, pullF) * mix(.6, 1, need), mx = (x + p[0]) / 2 + (i ? -1 : 1) * sag * .7, my = (y + p[1]) / 2 + sag; ox.lineCap = 'round'; ox.globalAlpha = T.gb[i] * mix(.5, 1, need); inked = true;
    for (const [c, m, o0] of BANDS) { const o = m < 0 ? -w * .16 : o0; ox.strokeStyle = c; ox.lineWidth = m < 0 ? w * .38 : w + m; ox.beginPath(); ox.moveTo(x, y); ox.quadraticCurveTo(mx + o, my + o, p[0] + o * .5, p[1]); ox.stroke(); }
    ox.globalAlpha = 1;
  }
  const HANDS = { rise: 1, down: 1, held: 1, let: 1, alone: 1 };
  function overlay() {
    if (inked) { ox.clearRect(0, 0, VW, VH); inked = false; }
    const at = ringAt(), r = !!at; if (r !== ringOn) { ringOn = r; ring.style.opacity = r ? 1 : 0; }
    if (r) { const p = W.proj(at, VW, VH, scr); move(ring, 2, p[0], p[1]); }
    const use = !!(sim && gv && st.scene === 'teach' && HANDS[T.phase]); thumb(0, use); thumb(1, use);
  }
  // the face lives: it blinks, looks, worries, and closes its eyes when it rests
  let blinkAt = 2;
  function moodOf(s) {
    if (T.phase === 'rest' || T.phase === 'stop') { return .5; }
    if (s.mode === 'sit') { return -.6; }
    const wob = s.att ? cl((Math.abs(s.att.roll) + Math.abs(s.att.pitch - .05)) * 2.2, 0, 1) : 0; if (T.phase === 'alone') { return 1 - wob * .8; }
    return (T.phase === 'first' ? .1 : .55) - wob;
  }
  function faceTick(dt, g, s) {
    if (st.t > blinkAt) { g.blink = 1; blinkAt = st.t + 1.8 + (st.t * 7.3 % 2.6); }
    g.blink = Math.max(0, g.blink - dt * 5.5); const b = Math.sin(Math.PI * g.blink), k = 1 - Math.exp(-7 * dt), shut = T.phase === 'rest' && T.t > 2.2, m = moodOf(s); T.open = mix(T.open, shut ? 0 : 1, 1 - Math.exp(-(shut ? 2.2 : 1.3) * dt)); g.mood = mix(g.mood, m, 1 - Math.exp(-5 * dt));
    g.gaze[0] = mix(g.gaze[0], cl((s.look[0] - s.q[6]) * 2 + s.look[0] * .35, -1, 1), k); g.gaze[1] = mix(g.gaze[1], cl(-s.look[1] * 1.32, -1, 1), k); g.look(cl(T.open * (1 - b) + (m < 0 ? .12 : 0), 0, 1.1), g.gaze[0], g.gaze[1], g.mood);
    const n = W.U.uNight.value; g.glow.material.opacity = (.5 + n * .2) * (.94 + .06 * Math.sin(st.t * 2.1)); g.glow.scale.setScalar(62 + n * 26 + (T.phase === 'come' ? cl((camP.distanceTo(g.glow.position) - 350) * .16, 0, 80) : 0));
  }

  // ---------- one tick of everything
  function physics(dt) {
    if (!sim) { return; }
    acc += dt * RATE; let n = 0; while (acc >= L.DT && n++ < 6) { keepSnap(prev, sim); sim.step(); acc -= L.DT; }
    if (acc > L.DT) { acc = 0; }
    events(sim); const y = sim.pos[1]; if (y < 4 && y > -4) { return; }
    const x = sim.pos[0] * S, z = sim.pos[2] * S; putSim(Math.abs(x) < 5000 ? x : place.home[0], Math.abs(z) < 1e6 ? z : place.home[1], place.yaw, teacher.good); sim.walk(0);
  }
  const FEET = [8, 11], KNEES = [7, 10], foot = [0, 0, 0];
  function duck() {   // the houses near the giant and between it and the camera bend down
    const F = W.U.uF.value, s = view, P = s.P; for (let i = 0; i < 2; i++) { const b = FEET[i], p = s.pt(b, 0, -L.ANK, .045, foot), k = KNEES[i] * 3; F[i].set(p[0] * S, p[2] * S, Math.max(0, p[1] * S), 13); F[3 + i].set(P[k] * S, P[k + 2] * S, Math.max(0, (P[k + 1] - .1) * S), 12); }
    F[2].set(P[0] * S, P[2] * S, Math.max(0, (P[1] - .12) * S), 26); if (st.scene !== 'teach' && T.phase !== 'crouch' && T.phase !== 'lift') { F[5].w = F[6].w = 0; return; }
    const x = sim.pos[0] * S, z = sim.pos[2] * S, dx = camP.x - x, dz = camP.z - z, l = Math.hypot(dx, dz) || 1; F[5].set(x + dx / l * 62, z + dz / l * 62, 0, 34); F[6].set(x + dx / l * 128, z + dz / l * 128, 0, 30);
  }
  const GRID = 5200 / 90;   // one square of the ground: it follows the camera square by square
  function tick(dt) {
    st.t += dt; lines(); act('tick', dt); physics(dt);
    if (sim && gv) { showSim(sim, prev, cl(acc / L.DT, 0, 1), gv); duck(); faceTick(dt, gv, sim); W.light(sim.pos[0] * S * .94 + camP.x * .02, sim.pos[2] * S); } else { for (const f of W.U.uF.value) { f.w = 0; } W.light(st.scene === 'wind' ? HOME[0] : -170, HOME[1]); }
    W.tick(dt); camera(dt); if (gv) { gv.G.updateMatrixWorld(); gv.shine(); }
    W.sky.position.set(camP.x, 0, camP.z); W.ground.position.set(Math.round(camP.x / GRID) * GRID, 0, Math.round(camP.z / GRID) * GRID); if (sim && st.t - savedAt > 15) { save(); }
  }
  function draw() { W.draw(); overlay(); chips(); }

  // ---------- pictures: finer when the phone has time to spare, simpler when it has not, none at all when nothing moves.
  // beat: the pace this phone gives its pictures when it has nothing to do (some never pass 30 a second, or not with little battery)
  const perf = { q: 1, avg: 17, work: 4, beat: 16.7, slow: 0, fine: 0, calm: 0, skip: 40, wait: 1500, crawl: 0, raisedAt: -1e9, top: 0, turn: false, from: null };
  function sizes() {
    VW = innerWidth; VH = innerHeight; wide = VW / VH > .9; const e = host.edges || {}, r = document.documentElement.style; for (const k of ['t', 'r', 'b', 'l']) { edge[k] = Number(e[k]) || 0; r.setProperty('--' + k, edge[k] + 'px'); }
    W.quality(perf.q, VW, VH); const d = Math.min(1.5, devicePixelRatio || 1); over.width = Math.round(VW * d); over.height = Math.round(VH * d); ox.setTransform(d, 0, 0, d, 0, 0); btnsH = $('btns').firstChild ? $('btns').offsetHeight : 0;
    for (const i of [0, 1]) { const h = homeGrip(i); if (grips[i] === null) { gripPos[i][0] = shown[i][0] = h[0]; gripPos[i][1] = shown[i][1] = h[1]; } }
  }
  function setBeat() {   // measured under the cover: a phone limited to 30 has no quick picture at all, any other has some
    if (beats.length > 7) { beats.sort((a, b) => a - b); perf.beat = cl(beats[Math.floor(beats.length * .1)], 8, 36); }
    beats.length = 0; perf.avg = perf.beat;
  }
  function hurdle(n, ms) { perf.skip = Math.max(perf.skip, n); perf.wait = ms; }   // the first pictures after a change say nothing, n of them or ms at most
  function change(q) { perf.q = q; perf.turn = true; perf.slow = perf.fine = perf.calm = perf.crawl = 0; perf.avg = perf.beat; hurdle(20, 1000); }
  function simpler() {
    const f = perf.from;
    if (perf.q < 3) {
      if (!f) { perf.from = { q: perf.q, avg: perf.avg }; }
      if (st.t - perf.raisedAt < 30) { perf.top = perf.q + 1; }
      change(perf.q + 1); return;
    }
    // no faster for being simpler: that is the phone's own pace, and the picture is as fine as before again
    perf.slow = 0; perf.from = null; if (f && perf.avg > f.avg * .85 && perf.avg < 45) { perf.beat = perf.avg; perf.top = Math.min(perf.top, f.q); change(f.q); }
  }
  function pace(ms, work) {
    if (perf.skip > 0) { perf.skip--; perf.wait -= ms; if (perf.wait < 0) { perf.skip = 0; } return; }
    if (ms <= 200) { perf.crawl = 0; } else if (++perf.crawl < 4) { return; }   // a single long pause says nothing; four in a row are a slow phone
    const m = Math.min(ms, 400), slow = Math.max(24, perf.beat * 1.42); perf.avg = mix(perf.avg, m, .05); perf.work = mix(perf.work, work, .05); if (perf.avg < perf.beat * .8) { perf.beat = Math.max(8, perf.avg); }
    if (perf.avg > slow) { perf.calm = perf.fine = 0; perf.slow += m; if (perf.slow > 1200) { simpler(); } return; }
    perf.slow = Math.max(0, perf.slow - m); perf.calm += m; if (perf.calm > 5000) { perf.from = null; }
    const easy = perf.avg < Math.max(18.5, perf.beat * 1.1) && perf.work < Math.max(7, perf.beat * .42); perf.fine = easy && perf.q > perf.top ? perf.fine + m : 0; if (perf.fine > 8000) { perf.raisedAt = st.t; change(perf.q - 1); }
  }
  let raf = 0, last = 0, rested = false, bad = 0, told = 0, etaT = 0;
  const stopFrames = () => { if (raf) { cancelAnimationFrame(raf); } raf = 0; };
  const quietNow = {   // when nothing moves and nothing is expected in a scene. q: seconds since the last touch
    pull: q => q > 20 && pull.t > 3, wind: q => q > 20 && !wind.born, come: () => T.phase === 'crouch' && T.t > 20, way: () => T.phase === 'rest' && T.t > 5.5,
    teach: q => (T.phase === 'down' && T.sit > 14 && q > 14 && !teacher.busy) || (T.phase === 'rest' && T.t > 5.5),
  };
  const still = () => !touch.size && !holdTo && !!quietNow[st.scene] && quietNow[st.scene](st.t - lastTouch);
  function watchEta() {   // the giant rests on its way and so does the page: it looks again when the journey ends
    clearTimeout(etaT); if (st.scene === 'way' && st.trip && !arrived()) { etaT = setTimeout(wakeUp, Math.min(2e9, st.trip.eta - Date.now() + 700)); }
  }
  function frame(now) {
    raf = 0; if (rested || sheetOn || freed) { return; }
    const ms = last ? now - last : 16.7, dt = Math.min(.05, ms / 1000), a = performance.now(); last = now; if (perf.turn) { perf.turn = false; W.quality(perf.q, VW, VH); }
    try { tick(dt); draw(); teacher.work(4); bad = 0; } catch (e) {   // one bad picture never freezes the page; five in a row close it
      if (!bad++) { wrong('frame', e); }
      if (bad > 4) { closing = true; host.fail('frame ' + (e && e.message)); return; }
    }
    pace(ms, performance.now() - a); if (still()) { halt(); save(); watchEta(); return; }
    if (!raf && !loading) { raf = requestAnimationFrame(frame); }
  }
  const wrong = (where, e) => { if (told++ < 5) { try { host.error(where, e); } catch (x) { /* an older host */ } } };
  addEventListener('error', e => wrong('page', e.error || e.message));
  const pauseShow = () => { stopFrames(); document.body.classList.add('gp-still'); if (ac && ac.state === 'running') { ac.suspend(); } };   // the picture, its small animations and the sound
  halt = () => { pauseShow(); teacher.pause(); };
  wakeUp = () => {
    if (raf || rested || sheetOn || freed || closing || loading || !place || !st.scene) { return; }
    clearTimeout(etaT); document.body.classList.remove('gp-still'); last = 0; T.wayAt = 0; hurdle(8, 500); if (ac && ac.state === 'suspended') { ac.resume(); }
    teacher.again(); raf = requestAnimationFrame(frame);
  };
  const goAway = () => { save(); halt(); }, isBack = () => { armLost(); comeBack(); };
  window.rest = on => { on = !!on; if (on === rested) { return; } rested = on; if (on) { goAway(); } else { isBack(); } };
  document.addEventListener('visibilitychange', () => { if (document.hidden) { goAway(); } else { isBack(); } });
  addEventListener('resize', () => { if (freed) { return; } sizes(); cut = true; if (place && st.scene && !sheetOn) { lastTouch = st.t; wakeUp(); } else if (place) { W.draw(); } });
  freeAll = () => {
    if (freed) { return; }
    freed = true; building++; making++; stopFrames(); clearTimeout(etaT); teacher.free(); if (ac) { try { ac.close(); } catch (e) { /* closed */ } ac = null; }
    try { if (gv) { gv.free(); } W.free(); } catch (e) { /* the context had gone */ }
  };
  addEventListener('pagehide', () => { if (!closing) { save(); } freeAll(); });
  // the system may take the picture's memory while the app is behind: three.js puts it back. If it does not come back, close
  let lostT = 0; const isLost = () => W.R.getContext().isContextLost();
  function armLost() { clearTimeout(lostT); if (freed || !isLost()) { return; } lostT = setTimeout(() => { if (!freed && !closing && !document.hidden && isLost()) { closing = true; host.fail('webgl lost'); } }, 6000); }
  $('gl').addEventListener('webglcontextlost', () => { if (freed) { return; } save(); halt(); armLost(); });
  $('gl').addEventListener('webglcontextrestored', () => { clearTimeout(lostT); if (freed) { return; } try { W.env(); if (place && st.scene) { W.draw(); } } catch (e) { wrong('restore', e); } wakeUp(); });

  // ---------- begin
  // a place that cannot be opened: out, with the host's message, never an endless «getting ready»
  addEventListener('unhandledrejection', e => { if (closing || !loading) { return; } closing = true; host.fail('open ' + ((e.reason && e.reason.message) || e.reason)); });
  const isOpen = () => !closing;
  async function newStreet() {
    const h = host.here; st.home = { id: h.id, name: h.name }; st.street = h.street || ''; await cover(true, t('wait')); await picture();
    const r = await build(X.pickG(h.B || [], h.block), 8, isOpen); if (!r || closing) { return; }
    if (r.few !== undefined) { ask(t('few', { c: h.name }), ['back', leave, 'gp-gold']); track('few', r.few); return; }
    Object.assign(st, { own: r.own, cuts: r.cut, line: r.line, mine: r.mine, mid: await build(X.middleG(h.B, r.own), 8) }); setStreet(); if (!await open(h.id, h.name, newStreet) || !await build(meshesG(), 8, isOpen)) { return; }
    $('more').hidden = true; go('pull', r.moved); streetCamera(0); reveal();
  }
  async function nameOf(id) {
    if (id === st.home.id) { return st.home.name; }
    const x = lastOf(st.log, q => q[1] === 'lcame'); if (id === st.at && x) { return x[2].c; }
    try { return (host.places().find(p => p.id === id) || {}).name || (await host.place(id)).name || id; } catch (e) { return id; }
  }
  async function tripNow() {   // the journey as the game has it, with the name of the city
    let r = null; try { r = host.tripNow(); } catch (e) { r = null; }
    if (!r) { return null; }
    const now = { at: r.at, eta: r.eta, km: r.km || 0 }; if (st.trip && st.trip.to === r.to) { return Object.assign(st.trip, now); }
    return { to: r.to, name: await nameOf(r.to), from: '', ...now };
  }
  async function resume() {
    if (st.as.includes(-1)) { if (!await open(st.home.id, st.home.name, resume) || !await build(meshesG(), 8, isOpen)) { return; } resumeWind(); reveal(); return; }
    if (!st.log.length) { noteBorn(); }   // closed between the last house and the first step. A save can bring only the last lines of the list
    st.trip = await tripNow(); if (closing) { return; }
    if (!st.trip) { await stay(); } else if (arrived()) { await arrive(); } else { await way(); }
  }
  async function stay() {   // where it was: at home or in the city it is visiting
    const at = st.at || st.home.id; if (!await open(at, await nameOf(at), stay) || !await newGiant()) { return; }
    putSim(place.home[0], place.home[1], place.yaw, teacher.good); startAlone(); tapeOff(); if (st.best >= 10 || st.indep >= .8) { T.said = true; notice('knows', null, 4); } else { sim.walk(0); sim.mode = 'sit'; T.phase = 'down'; T.sit = 1; }
    reveal();
  }
  const old = load(); if (old) { for (const k of KEYS) { if (old[k] !== undefined) { st[k] = old[k]; } } st.brain = old.brain; perf.q = cl(Math.trunc(Number(old.q) || 0), 0, 3); tempo.every = cl(+old.every || 1.6, .9, 2.4); }
  sizes(); track('page', old ? 1 : 0); if (old) { setStreet(); resume(); } else { newStreet(); }
})();
