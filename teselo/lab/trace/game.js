// Tu rastro: first the tiles of the road, then one tile a day. You can go back to any dot you have filled, as often as you like; the kiln, once a day.
(function () {
  'use strict';
  const Tr = window.Trace, O = window.LabOffer, K = window.LabKit, D = Tr.tiles, $ = (id) => document.getElementById(id), KEY = 'tz-trace', PAY = 20, PAY_ROAD = 5;
  let lab = null;
  try { lab = window.parent !== window && window.parent.TzLab ? window.parent.TzLab : null; } catch (_) { lab = null; }   // another origin: play alone
  const words = window.TraceWords(lab ? lab.lang : navigator.language), T = words.t, S = Tr.sound;
  try { if (lab && lab.muted) { S.on(!lab.muted()); } } catch (_) { /* the page around is leaving */ }
  document.documentElement.lang = words.lang; document.title = T('name');

  let mem = null;
  function load() {
    if (!mem) { try { mem = JSON.parse(localStorage.getItem(KEY)); } catch (_) { /* blocked or unreadable: starts empty */ } }
    if (!mem || typeof mem !== 'object') { mem = {}; }
    return mem;
  }
  function save(o) { mem = { ...load(), ...o }; try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch (_) { /* a full or blocked store: memory only */ } }
  // what goes with the player to a new phone, in the game's own save: the tiles of the road done and the last day finished
  const whole = (v, or) => (Number.isFinite(Number(v)) && v !== null ? Math.floor(Number(v)) : or);
  function kept() {
    let k = null;
    try { k = lab && lab.kept ? lab.kept('trace') : null; } catch (_) { /* the page around is leaving */ }
    return { road: whole(k && k.road, 0), last: whole(k && k.last, -1) };
  }
  const step = () => Math.max(0, Math.min(D.road.length, whole(load().road, 0)));
  const lastDay = () => Math.max(kept().last, -1, ...Object.keys(finished()).map(Number));
  function keep() {   // only when there is something new to tell
    const k = kept(), now = { road: step(), last: lastDay() };
    if (!lab || !lab.keep || (now.road <= k.road && now.last <= k.last)) { return; }
    try { lab.keep('trace', now); } catch (_) { /* the page around is leaving */ }
  }

  const cv = $('cv'), paint = Tr.paint(cv);
  const view = { finger: null, ghost: null, pick: false, hint: null, t: 0 };
  let W = null, tile = null, onRoad = false, look = null, lookTill = 0, mode = 'play', last = 0, near = -1, frame = 0, turn = 0, armed = null, ended = false, falls = 0;

  // ---- which tile ----
  function today() { const d = new Date(), f = D.from; return Math.max(0, Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(f[0], f[1] - 1, f[2])) / 864e5)); }
  function dayTile() { const n = today(); return { ...D.days[n % D.days.length], n }; }
  // the finished tiles, by day: with only the last one kept, the phone's date turned back and forth would pay a day again and send a
  // second road after the shorter one had been shown
  const KEPT = 30;
  function finished() { const all = load().fired; return all && typeof all === 'object' && !('run' in all) ? all : {}; }
  const fired = () => (onRoad ? null : finished()[tile.n] || null);
  function keepFired(n, o) {
    const all = { ...finished(), [n]: o };
    for (const old of Object.keys(all).map(Number).sort((a, b) => b - a).slice(KEPT)) { delete all[old]; }
    save({ fired: all });
  }

  function dot(i, at) {   // one tile of the road: filled, the one to draw, or still to come
    const li = document.createElement('li');
    if (i < at) { li.className = 'trace-on'; } else if (i === at) { li.className = 'trace-now'; }
    return li;
  }
  function open() {
    const at = step(); falls = 0;
    onRoad = at < D.road.length; tile = onRoad ? { ...D.road[at], n: 'r' + at } : dayTile();
    const dots = $('road'); dots.hidden = !onRoad; $('name').textContent = onRoad ? T('drawing', { n: String(at + 1), m: String(D.road.length) }) : T('name'); pill();
    dots.replaceChildren(...(onRoad ? D.road.map((_, i) => dot(i, at)) : []));
    start();
    if (fired()) { const w = Tr.replay(tile, fired().run); if (w) { W = w; paint.all(W); after(false); } return; }
    const d = load().draft;   // finished and not fired yet: it is still there
    if (!onRoad && d && d.n === tile.n) { const w = Tr.replay(tile, d.run); if (w && w.status === 'done') { W = w; mode = 'done'; paint.all(W); tileEnd(); } }
  }
  // what this drawing can still give, on the wood; nothing once it has given it
  function pill(got) {
    const n = onRoad ? PAY_ROAD : PAY, due = got > 0 || onRoad || tile.n > lastDay();
    $('prize').hidden = !due; $('prize').textContent = String(got > 0 ? got : n); $('prize').classList.toggle('lab-got', got > 0);
  }
  function start() {
    turn++; W = Tr.world(tile); mode = 'play'; armed = null; ended = false; Object.assign(view, { ghost: null, pick: false, hint: null, finger: null }); way.clear(); look = null;
    if (load().helped === tile.n) { view.hint = road(); }
    help(false); panel(false); paint.all(W); S.crackle(0);
    lesson(); wake();
  }
  // a road that is known to work, for the points drawn on the tile
  function road() { const w = Tr.replay(tile, '1.' + tile.n + '.' + tile.best); return w ? w.px.slice(w.F).map((x, i) => [x, w.py[w.F + i]]) : null; }
  // caught three times on this tile: the answer, for a video, where the name stands. A road drawn with it is not sent to the others (kiln)
  function help(on) {
    const t = tile, can = on && load().helped !== t.n && O.show($('path'), 'path', T('path'), () => {
      save({ helped: t.n }); if (tile === t && (mode === 'play' || mode === 'over')) { start(); }
    }, { start: () => S.stop(), end: () => { near = -1; } });   // no fire heard under the video
    if (!can) { O.hide($('path')); }
    $('name').hidden = !!can; $('road').hidden = !!can || !onRoad; if (can) { $('prize').hidden = true; } else if (mode === 'play') { pill(); }
  }
  function lesson() { const i = onRoad ? Number(tile.n.slice(1)) : 9; say(i < 3 ? T(['first', 'door', 'order'][i]) : ''); }
  function say(text) { const p = $('say'); if (text) { const s = document.createElement('span'); s.textContent = text; p.replaceChildren(s); } p.classList.toggle('trace-on', !!text); }
  function panel(on) { $('end').classList.toggle('trace-on', on); $('end').inert = !on; }

  // ---- the hand: the finger draws from anywhere (hand.js); a touch without moving is for the dots ----
  const way = Tr.way();
  Tr.thumb($('pad'), {
    first: () => { S.wake(); wake(); },
    down: (x, y) => {   // a finger resting on a dot: how far will the fire be when I get there?
      const p = cell(x, y), at = mode === 'play' ? W.marks.find((o) => Math.hypot(o.x - p[0], o.y - p[1]) < 13) : null;
      look = at && !at.taken ? [at.x * 64 + 32, at.y * 64 + 32] : null; lookTill = performance.now() + 1600;
      return !!(at && at.taken);
    },
    move: (dx, dy) => { if (mode === 'play') { look = null; way.add(W, dx * scale(), dy * scale()); wake(); } },
    up: () => { look = null; },
    tap: (x, y) => {
      if (mode === 'done' && ended) { panel(!$('end').classList.contains('trace-on')); return; }   // the panel steps aside: the tile is the prize
      if (mode !== 'play' && mode !== 'over') { return; }
      const p = cell(x, y); let to = null, far = mode === 'over' ? 26 : 12;
      for (const o of W.marks) { const d = Math.hypot(o.x - p[0], o.y - p[1]); if (o.taken && d < far) { far = d; to = o; } }
      if (!to) { return; }
      if (mode === 'play' && armed !== to) {   // while drawing, the first tap only asks
        armed = to; view.pick = true; say(T('sure')); setTimeout(() => { if (armed === to) { armed = null; if (mode === 'play') { view.pick = false; lesson(); } } }, 2500); return;
      }
      goBack(to.taken);
    },
  });
  // a px of the finger, in the drawing's units. A small phone has a narrow tile: there the finger counts as on one 300 px wide, or it would be too quick a hand
  const scale = () => Math.min(180 * 64 / 300, Math.abs(paint.toWorld(1000, 0)[0] - paint.toWorld(0, 0)[0]) / 1000);
  function cell(x, y) { const r = cv.getBoundingClientRect(), p = paint.toWorld(x - r.left, y - r.top); return [p[0] / 64, p[1] / 64]; }

  function goBack(order) {
    const ghost = W.back(order);
    if (!ghost) { return; }
    mode = 'play'; view.ghost = ghost.length > 6 ? ghost : view.ghost; view.pick = false; armed = null; look = null; near = -1;
    way.clear(); if (order) { say(''); } else { lesson(); }
    paint.all(W); wake();
  }
  function over() {   // caught, or shut in: the dots you filled are the way back
    mode = 'over'; armed = null; S.crackle(0); if (W.status === 'dead') { S.dead(); } else { S.stuck(); }
    way.clear();   // no dot yet: it starts again by itself, and a finger that stays down goes on
    look = null; view.finger = null; falls++; if (falls >= 3 && $('path').hidden) { help(true); }
    const mine = ++turn;
    if (W.taken) { view.pick = true; say(T('back')); } else { setTimeout(() => { if (turn === mine && mode === 'over') { goBack(0); } }, 1100); }
  }
  function done() {
    mode = 'done'; way.clear(); look = null; armed = null; view.pick = false; view.finger = null; view.ghost = null; S.crackle(0); S.done(Math.min(1, W.left / W.budget)); say(''); help(false);
    const mine = ++turn; setTimeout(() => { if (turn === mine) { onRoad ? roadEnd() : tileEnd(); } }, 700);
  }

  // ---- the end of a tile ----
  function show(o) {
    $('ribbon').textContent = o.ribbon || ''; K.count($('left'), W.left, (n) => T('score', { n: String(n) })); K.best($('record'), o.rec, words.i);
    const won = (n) => { $('won').hidden = !n; $('won').textContent = n ? T('coins', { n: String(n) }) : ''; };
    won(o.won); if (o.won) { pill(o.won); K.fly($('left'), $('prize')); } if (o.won && !onRoad) { O.twice($('twice'), (n) => { won(o.won + n); pill(o.won + n); }); } else { O.hide($('twice')); }
    $('main').textContent = o.main || ''; $('main').hidden = !o.main; $('main').onclick = o.go || null;
    $('small').textContent = o.small || ''; $('others').replaceChildren();
    $('retry').hidden = !o.retry; $('best').hidden = !o.best; $('send').hidden = !o.send;
    ended = true; panel(true);
  }
  const pay = (n) => { try { return lab && lab.coins ? Number(lab.coins(n)) || 0 : 0; } catch (_) { return 0; } };
  function roadEnd() {
    const i = Number(tile.n.slice(1)); let won = 0;
    if (i >= step()) { save({ road: i + 1 }); keep(); won = pay(PAY_ROAD); }
    K.mark('trace', {}); show({ ribbon: K.praise(words.i), main: T('next'), go: open, won, retry: true }); K.party($('ribbon'));
  }
  function tileEnd() {
    if (fired()) { O.done(); show({ main: replay(), go: anew, best: shorter() }); return; }   // already fired today: this one is only for playing
    save({ draft: { n: tile.n, run: Tr.encode(W) } });
    show({ main: T('finish'), go: kiln, small: T('once'), retry: true });   // the shorter road is only told after firing
  }
  const isToday = () => tile.n === today(), replay = () => T(isToday() ? 'again' : 'newone');   // left open past midnight, the button opens the new drawing and says so
  const anew = () => O.next(() => (isToday() ? start() : open()));
  const shorter = () => typeof tile.best === 'string' && tile.best.length < W.road;
  function kiln() {
    if (mode !== 'done' || fired()) { return; }
    mode = 'kiln'; ended = false; panel(false); view.hint = null; S.fire();
    const due = tile.n > lastDay();   // a day pays once, also after moving to a new phone
    keepFired(tile.n, { run: Tr.encode(W), left: W.left, helped: load().helped === tile.n }); keep(); O.done();
    const won = due ? pay(PAY) : 0, rec = K.mark('trace', { best: W.left }), mine = ++turn;
    paint.swarm(W, () => { if (turn === mine) { after(true, won, rec); K.party($('ribbon')); } });
  }
  function after(now, won, rec) {
    mode = 'done'; show({ ribbon: now ? K.praise(words.i) : '', rec: rec || { best: (K.record('trace') || {}).b }, won: won || 0, small: isToday() ? T('tomorrow') : '', main: replay(), go: anew, best: shorter(), send: !!((lab && lab.share) || navigator.share) });
    others(now); wake();
  }
  const me = () => { try { return String((lab.me && lab.me() || {}).id || ''); } catch (_) { return ''; } };
  function others(send) {   // the same tile, drawn by others. Each road is walked again here: one that cannot be walked is not shown
    if (!lab || !lab.call) { return; }
    const n = tile.n, f = fired(), mine = turn;
    if (!f) { return; }
    Promise.resolve().then(() => (!f.helped && (send || !f.sent) ? lab.call('POST', '/v1/lab/trace', { game: 'teselo', n, run: f.run, left: f.left, budget: W.budget }).then((r) => { if (r && r.ok) { const g = finished()[n]; if (g) { keepFired(n, { ...g, sent: true }); } } }) : null))
      .then(() => lab.call('GET', '/v1/lab/trace?game=teselo&n=' + n + '&player=' + encodeURIComponent(me()))).then((r) => {
        if (turn !== mine || !r || !Array.isArray(r.runs)) { return; }
        $('others').replaceChildren(...r.runs.slice(0, 3).map((o) => { const w = Tr.replay(tile, o.run); return w && w.status === 'done' ? small(w, o.name) : null; }).filter(Boolean));
      }).catch(() => { /* offline: only yours */ });
  }
  function small(w, name) {
    const f = document.createElement('figure'), c = document.createElement('canvas'), t = document.createElement('figcaption'), g = c.getContext('2d');
    c.width = 180; c.height = 320; g.fillStyle = '#f6f3ea'; g.fillRect(0, 0, 180, 320); g.lineWidth = 4; g.lineCap = g.lineJoin = 'round';
    for (const [a, b, colour] of [[0, w.flame, '#c58a2b'], [w.flame, w.count, '#1d4fa0']]) {
      g.strokeStyle = colour; g.beginPath();
      for (let i = Math.max(0, a - 1); i < b; i++) { g.lineTo(w.px[i] / 64, w.py[i] / 64); }
      g.stroke();
    }
    t.textContent = String(name || '').slice(0, 24); f.append(c, t); return f;
  }

  // ---- every frame, only while something moves ----
  function wake() { if (!frame) { last = 0; frame = requestAnimationFrame(tick); } }
  function tick(t) {
    const dt = last ? Math.min(50, t - last) : 16; last = t; view.t = t; frame = requestAnimationFrame(tick);
    const speed = mode === 'play' ? burning(t, dt) : 0;
    S.draw(speed); gap(); paint.draw(W, view); $('pad').classList.toggle('trace-off', mode !== 'play');
    if (mode === 'kiln' || (mode === 'done' && ended && !paint.busy())) { cancelAnimationFrame(frame); frame = 0; }   // the kiln draws itself; a finished tile is a still picture
  }
  let shown = -1;
  function gap() {   // the bar over the drawing: how far behind the fire is
    const v = W.budget ? Math.max(0, Math.min(1, W.left / W.budget)) : 0;
    if (Math.abs(v - shown) < 0.004) { return; }
    shown = v; $('gap').style.transform = 'scaleX(' + v.toFixed(3) + ')'; $('lead').classList.toggle('trace-hot', v < 0.3);
  }
  function burning(t, dt) {   // a frame of play: the drop follows the finger, the fire is heard, the tile may end. -> how fast the drop went
    let speed = 0;
    speed = follow(dt);
    view.finger = look && t < lookTill ? look : null;
    if (W.status === 'done') { done(); } else if (W.status !== 'play') { over(); } else {
      const danger = Math.max(0, 1 - W.left / 90), level = speed > 0 ? 0.15 + danger * 0.85 : danger * 0.35;
      if (Math.abs(level - near) > 0.03) { near = level; S.crackle(level); }
    }
    return speed;
  }
  let pace = 0;   // how fast the line goes, for the ear: it does not click between two steps
  function follow(dt) {
    const r = way.walk(W, dt);
    if (r.steps) { drawn(r); }
    pace += (Math.min(1, r.steps / dt * 1000 / 90) - pace) * (1 - Math.exp(-dt / 60));
    return pace > 0.02 ? 0.1 + 0.5 * pace : 0;
  }

  function drawn(r) {   // what the new steps change on the screen
    if (r.changed.length) { paint.changed(W, r.changed); }
    for (const o of r.marks) { S.mark(o, W.marks.length); say(''); }
    if (view.ghost && r.marks.length) { view.ghost = null; }
  }

  function fit() { const r = $('stage').getBoundingClientRect(); paint.fit(r.width, r.height); if (W && mode !== 'kiln') { paint.all(W); wake(); } }   // the kiln goes on at the new size
  $('close').hidden = !(lab && lab.close); $('close').setAttribute('aria-label', T('close'));
  $('close').addEventListener('click', () => { S.stop(); lab.close(); });
  $('again').setAttribute('aria-label', T('again'));
  $('again').addEventListener('click', () => { if (mode !== 'kiln') { start(); } });
  $('retry').textContent = T('again'); $('retry').addEventListener('click', start);
  $('best').textContent = T('best');
  $('best').addEventListener('click', () => {   // a road that is known to work, in charcoal points over yours
    const way = road();
    if (way) { view.hint = way; panel(false); wake(); const mine = turn; setTimeout(() => { if (turn === mine && mode === 'done') { panel(true); } }, 4500); }
  });
  $('send').textContent = T('send');
  $('send').hidden = true;
  $('send').addEventListener('click', () => {
    const text = T('shared', { n: String(W.left) });
    if (lab && lab.share) { lab.share(text); } else if (navigator.share) { navigator.share({ text }).catch(() => { /* closed without sending */ }); }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { cancelAnimationFrame(frame); frame = 0; S.stop(); return; }
    near = -1; wake(); if (!onRoad && tile.n !== today() && ((mode === 'play' && !W.road) || (mode === 'done' && fired()))) { open(); }   // past midnight, nothing begun: the new tile
  });
  setInterval(() => {   // midnight with the result on screen
    if (ended && !onRoad && fired() && !isToday()) { $('main').textContent = replay(); $('small').textContent = ''; }
  }, 3e4);
  window.addEventListener('resize', fit);
  if (window.ResizeObserver) { new ResizeObserver(fit).observe($('stage')); }   // the app tells the bare edges of the phone when it likes: the tile never stays under its sentence
  if (kept().road > step()) { save({ road: kept().road }); }
  keep(); fit(); open();
})();
