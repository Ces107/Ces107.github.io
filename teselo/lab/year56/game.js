// España en 1956: twelve pieces of today's photo go on the photo of 1956, taken from the same spot. Then a finger compares both.
// Or any town: its list is on the phone; today's map is moved by hand. Both photos come from our server (gamekit-api app/lab_year56.py), which has them
// from the Instituto Geográfico Nacional: the phone says the town's place in the list and how many squares away, and speaks to nobody else.
(function () {
  'use strict';
  const D = window.Year56, O = window.LabOffer, K = window.LabKit, KEY = 'tz-year56', COLS = 3, ROWS = 4, N = 12, FLAT = 9, $ = (id) => document.getElementById(id);
  let L = null;
  try { L = window.parent !== window && window.parent.TzLab ? window.parent.TzLab : null; } catch (e) { L = null; }   // another origin: on its own
  const code = String((L && L.lang) || navigator.language || 'es').slice(0, 2), I = Math.max(0, ['es', 'en', 'pt'].indexOf(['es', 'pt'].includes(code) ? code : 'en')), T = window.Year56Words(I);
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches, sfx = (n) => { if (L && L.sfx) { L.sfx(n); } };
  document.documentElement.lang = ['es', 'en', 'pt'][I]; document.title = T('title'); { const by = document.createElement('span'); by.textContent = T('by'); $('by').append(by); }

  // ---- kept: how many places are done and, on this phone, the photo half done ----
  const count = (o) => Math.max(0, Math.min(D.places.length, Math.floor(Number(o && o.done) || 0)));
  let done = 0, half = null;   // half = { at: which place, placed: [squares], misses }
  try { const o = JSON.parse(localStorage.getItem(KEY)); done = count(o); half = (o && o.half) || null; } catch (e) { /* blocked or unreadable: starts empty */ }
  try { if (L && L.kept) { done = Math.max(done, count(L.kept('year56'))); } } catch (e) { /* the page around is leaving */ }
  function store() { try { localStorage.setItem(KEY, JSON.stringify(half ? { done, half } : { done })); } catch (e) { /* a full or blocked store: this visit only */ } }
  function save() {
    store();
    try { if (L && L.keep) { L.keep('year56', { done }); } } catch (e) { /* the page around is leaving */ }
  }

  const cv = $('cv'), g = cv.getContext('2d');
  let mode = 'load', turn = 0, w = 0, h = 0, B = { x: 0, y: 0, w: 0, h: 0 }, unit = 0;
  let held = false, old = null, now = null, placed = new Set(), queue = [], hand = [], misses = 0, wrong = {}, own = false, fly = null, drag = null, wipe = 0, wiping = 0, appear = new Map(), raf = 0;
  let film = 0, slip = null;   // film: since when the first piece shows where it goes; slip: the square just missed
  let marked = false;   // the offer of this photo is used
  const ease = (v) => { const c = Math.max(0, Math.min(1, v)); return c * c * (3 - 2 * c); };

  // ---- the words and the buttons ----
  const say = (k, n) => { $('say').textContent = k ? T(k, n) : ''; };
  function foot(main, go, more, act, won) {
    O.hide($('places')); O.hide($('twice'));
    $('ribbon').textContent = ''; $('clean').hidden = true; $('won').classList.toggle('lab-coins', !!won);
    $('foot').classList.toggle('year56-on', !!main); $('foot').inert = !main;
    if (!main) { return; }
    $('won').textContent = won ? T('coins', won) : ''; $('go').textContent = T(main); $('go').onclick = go;
    $('more').hidden = !more; if (more) { $('more').textContent = T(more); $('more').onclick = act; }
  }

  const worth = () => Math.max(3, 10 - misses);   // what this photo gives now: every slip takes one coin away
  function bar(got) {   // on the wood: which place of the list this is, and its coins
    const at = Math.min(done + (got === undefined ? 1 : 0), D.places.length);
    $('step').textContent = own || mode === 'end' ? '' : T('step', at, D.places.length);
    $('prize').hidden = own || mode === 'end' || got === 0; $('prize').textContent = String(got || worth()); $('prize').classList.toggle('lab-got', got > 0);
  }

  // ---- pictures ----
  function fetched(src, read) {   // one try, 10 s at most; 16 s for those of a town, which our server may have to ask for
    return new Promise((yes, no) => {
      const im = new Image();
      const end = (ok) => {
        clearTimeout(late); im.onload = im.onerror = null;
        if (ok) { yes(im); } else { im.src = ''; no(new Error('photo')); }
      };
      const late = setTimeout(end, read ? 16000 : 10000, false);
      if (read) { im.crossOrigin = 'anonymous'; }
      im.onload = () => end(true); im.onerror = () => end(false); im.src = src;
    });
  }
  const pause = (ms) => new Promise((yes) => { setTimeout(yes, ms); });
  function picture(src, read, tries) {
    return fetched(src, read).catch((e) => {
      if (tries <= 1) { throw e; }
      return pause(700).then(() => picture(src, read, tries - 1));
    });
  }
  // how much a square of a picture varies: the sea and a bare field cannot be told apart, so they come already placed
  function spread(im, x, y, sw, sh) {
    const c = document.createElement('canvas'); c.width = c.height = 40; const q = c.getContext('2d', { willReadFrequently: true });
    q.drawImage(im, x, y, sw, sh, 0, 0, 40, 40);
    const d = q.getImageData(0, 0, 40, 40).data; let s = 0, t = 0;
    for (let i = 0; i < d.length; i += 4) { const v = 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2]; s += v; t += v * v; }
    const n = d.length / 4; return { mean: s / n, dev: Math.sqrt(Math.max(0, t / n - (s / n) ** 2)) };
  }

  // ---- a place of the list ----
  function open() {
    own = false; const mine = ++turn;
    if (done >= D.places.length) { mode = 'end'; old = now = null; $('name').textContent = T('title'); say(''); foot('find', search); $('say').textContent = ''; $('won').textContent = T('all', D.places.length); bar(); draw(); return; }
    const p = D.places[done], from = done < D.inside ? 'p/' : D.far;
    misses = 0; $('name').textContent = p[1]; loading(); bar();
    Promise.all([picture(from + p[0] + '-a.webp', false, 2), picture(from + p[0] + '-b.webp', false, 2)]).then(([a, b]) => { if (turn === mine) { old = a; now = b; play(p[2], half && half.at === done ? half : null); } }, () => { if (turn === mine) { failed(open); } });
  }
  function loading(hold) {   // the last picture stays until the next one comes, or for half a second; hold = the map stays all the wait
    mode = 'load'; held = !!hold; drag = fly = null; wiping = 0; foot(''); say(''); const mine = turn;
    setTimeout(() => { if (mode === 'load' && turn === mine) { if (!hold) { old = now = null; draw(); } say('load'); } }, 500);
  }
  function failed(again) { mode = 'load'; held = false; old = now = null; say(''); foot('retry', again); $('won').textContent = T('fail'); draw(); }

  function play(flat, back) {   // back: what was left half done of this photo
    const was = back && Array.isArray(back.placed) ? back.placed.filter((i) => Number.isInteger(i) && i >= 0 && i < N) : [];
    mode = 'play'; placed = new Set([...flat, ...was]); misses = back ? Math.max(0, Math.floor(Number(back.misses) || 0)) : 0; wrong = {}; marked = false; fly = drag = null; appear = new Map();
    queue = Array.from({ length: N }, (_, i) => i).filter((i) => !placed.has(i));
    for (let i = queue.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)), t = queue[i]; queue[i] = queue[j]; queue[j] = t; }
    hand = [0, 1, 2].map(() => (queue.length ? queue.shift() : null));
    foot(''); say(own || done > 1 ? '' : 'first'); size(); bar(); film = !own && done === 0 && !was.length && !still ? performance.now() + 700 : 0; draw(); if (film) { wake(); }
    if (hand[0] === null) { finish(); }
  }
  function halfway() { if (!own) { half = { at: done, placed: [...placed], misses }; store(); } }   // after each piece and each slip
  function finish() {
    mode = 'done'; let won = 0; O.done();
    if (!own) {   // only a place of the list pays, once; every slip takes one coin away
      done++; half = null; save(); K.mark('year56', { best: done });
      try { won = L && L.coins ? Number(L.coins(worth())) || 0 : 0; } catch (e) { won = 0; }
    }
    sfx('win'); show(won);
  }
  function show(won) {
    mode = 'done'; say(''); wipe = 0; wiping = still ? 0 : performance.now(); if (still) { wipe = 0.5; }
    size();
    if (own) { foot('other', () => O.next(search)); } else { foot('next', () => O.next(open), 'find', search, won); }
    if (won && O.twice($('twice'), (n) => { $('won').textContent = T('coins', won + n); bar(won + n); })) { $('more').hidden = true; }   // the search is also at the top
    if (!own && !won) { $('won').textContent = ''; }
    $('ribbon').textContent = K.praise(I); $('clean').hidden = false; $('clean').textContent = misses ? T('slips', misses) : T('clean'); $('clean').classList.toggle('lab-new', !misses);
    bar(won || 0); K.party($('ribbon')); if (won) { K.fly($('won'), $('prize')); }
    wake();
  }

  // after two slips: where the pieces in the tray go, for a video. Once a photo
  function offer() {
    const mine = turn;
    if (marked || misses < 2 || !$('places').hidden) { return; }
    if (O.show($('places'), 'places', T('places'), () => {
      if (turn !== mine || mode !== 'play') { return; }
      marked = true; for (const id of hand) { if (id !== null) { wrong[id] = 2; } } say('marked'); draw();
    })) { say(''); }
  }

  // ---- any town ----
  const R = 6378137, Z = 16, TILE = 256, SPAN = 1300, STEP = 325;   // metres across the photo, and from one photo of 1956 to the next (the same as in app/lab_year56.py)
  let map = null; const tiles = new Map(), KEEP = 200;
  const merc = (lat, lon) => [lon * Math.PI / 180 * R, Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)) * R];
  const PER = 2 * Math.PI * R / (TILE * 2 ** Z);          // metres of the map in a pixel of a tile
  // the address of a photo at our server; without the game around, or its server, there is none and it fails as a photo that does not come
  const ours = (path) => { try { const o = window.parent.Teselo.P.online; if (o && o.enabled && o.address) { return o.address('/v1/lab/year56/' + path + '.jpg'); } } catch (e) { /* no game around */ } return 'data:,'; };
  const NOW = (x, y) => ours('now/' + map.n + '/' + (x - map.tx) + '/' + (y - map.ty));
  const OLD = () => ours('old/' + map.n + '/' + steps().join('/'));
  let busy = 0; const waiting = [];                        // four squares of the map at a time
  // waits: picture() has an end of its own (16 s a try), and each end lets the next one go
  const inLine = (f) => new Promise((yes, no) => {
    const go = () => { busy++; f().then(yes, no).then(() => { busy--; if (waiting.length) { waiting.pop()(); } }); };   // the last asked first: it is where the finger is now
    if (busy < 4) { go(); } else { waiting.push(go); }
  });
  let tall = 0;
  function shut(then) {   // the page is measured again only when the keyboard has gone
    let did = false; $('q').blur();
    const go = () => { if (did) { return; } did = true; window.removeEventListener('resize', back); $('search').hidden = true; size(); draw(); if (then) { then(); } };
    const back = () => { if (window.innerHeight >= tall - 60) { go(); } };
    if (window.innerHeight >= tall - 60) { go(); } else { window.addEventListener('resize', back); setTimeout(go, 450); }
  }
  function search() {
    if ($('search').hidden) { tall = window.innerHeight; }
    $('search').hidden = false; $('q').value = ''; $('q').focus(); list('');
    // waits: nobody; the towns appear when the file is there, and the box can be closed or typed in meanwhile
    if (!window.Year56Towns) { const s = document.createElement('script'); s.src = 'towns.js'; s.onload = () => list($('q').value); document.head.append(s); }
  }
  const plain = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  function row(t) {
    const li = document.createElement('li'), bt = document.createElement('button'), sm = document.createElement('small');
    bt.type = 'button'; sm.textContent = window.Year56Towns.provinces[t[1]] || ''; bt.append(t[0], sm); bt.addEventListener('click', () => { shut(() => town(t)); });
    li.append(bt); return li;
  }
  function list(text) {
    const q = plain(text), all = window.Year56Towns ? window.Year56Towns.list : [], a = [], b = [];
    if (all.length && !all[0].key) { for (const t of all) { t.key = plain(t[0]); } all.forEach((t, n) => { t.n = n; }); }
    for (const t of all) { if (a.length >= 40) { break; } if (t.key.startsWith(q)) { a.push(t); } else if (q.length > 1 && b.length < 40 && t.key.includes(q)) { b.push(t); } }
    const rows = [...a, ...b].slice(0, 40).map((t) => row(t));
    if (!rows.length && all.length) { const li = document.createElement('li'); li.className = 'year56-none'; li.textContent = T('none'); rows.push(li); }
    $('list').replaceChildren(...rows); $('list').scrollTop = 0;
  }
  function town(t) {
    turn++; own = true; mode = 'map'; old = now = null; drag = fly = null; tiles.clear();
    const [x, y] = merc(t[2] / 1e4, t[3] / 1e4); map = { x, y, span: SPAN / Math.cos(t[2] / 1e4 * Math.PI / 180), name: t[0], from: [x, y], n: t.n, step: STEP / Math.cos(t[2] / 1e4 * Math.PI / 180), tx: Math.floor((x + RIM) / (PER * TILE)), ty: Math.floor((RIM - y) / (PER * TILE)) };
    $('name').textContent = t[0]; bar(); say(''); foot('old', past); size(); $('won').textContent = T('move'); draw();
  }
  const box = () => [map.x - map.span / 2, map.y - map.span * 2 / 3, map.x + map.span / 2, map.y + map.span * 2 / 3];
  const RIM = Math.PI * R;
  function near(b) {   // the tiles that touch a box of the map
    const s = PER * TILE, out = [];
    for (let x = Math.floor((b[0] + RIM) / s); x <= Math.floor((b[2] + RIM) / s); x++) { for (let y = Math.floor((RIM - b[3]) / s); y <= Math.floor((RIM - b[1]) / s); y++) { out.push([x, y, x * s - RIM, RIM - y * s, s]); } }
    return out;
  }
  function tile(x, y) {
    const k = x + ',' + y; let t = tiles.get(k);
    if (!t) { t = { im: null }; tiles.set(k, t); if (tiles.size > KEEP) { tiles.delete(tiles.keys().next().value); } t.wait = inLine(() => picture(NOW(x, y), true, 3)).then((im) => { t.im = im; if (mode === 'map') { if ($('won').textContent === T('fail')) { $('won').textContent = T('move'); } draw(); } return im; }); t.wait.catch(() => { if (tiles.get(k) === t) { tiles.delete(k); } if (mode === 'map' && ![...tiles.values()].some((q) => q.im)) { $('won').textContent = T('fail'); } }); }
    return t;
  }
  // the squares of a town's photo that cannot be told apart: they come already placed
  const flatOf = (c) => Array.from({ length: N }, (_, i) => i).filter((i) => spread(c, i % COLS * 240, Math.floor(i / COLS) * 240, 240, 240).dev < FLAT);
  function toMap() { mode = 'map'; foot('old', past); }   // the map again, with the way to ask once more
  function compose(b, wanted, parts) {   // today's photo of the same box, put together from the map's tiles
    const c = document.createElement('canvas'), q = c.getContext('2d'), z = 720 / map.span; c.width = 720; c.height = 960;
    wanted.forEach(([, , mx, my, s], i) => { q.drawImage(parts[i], Math.floor((mx - b[0]) * z), Math.floor((b[3] - my) * z), Math.ceil(s * z) + 1, Math.ceil(s * z) + 1); });
    return c;
  }
  function arrived(b, wanted, a, parts) {   // the photo of 1956 and today's tiles are here
    const all = spread(a, 0, 0, a.width, a.height);
    if (all.dev < 4 || all.mean > 250) { toMap(); $('won').textContent = T('blank'); draw(); return; }
    const c = compose(b, wanted, parts);
    old = a; now = c; mode = 'done'; say(''); wipe = 0; wiping = still ? 0 : performance.now(); if (still) { wipe = 0.5; }
    size(); foot('play', () => { play(flatOf(c)); }, 'other', search); $('won').textContent = ''; wake();
  }
  // the photo of 1956 nearest to where the map is: its middle is a whole number of steps from the town
  const steps = () => [0, 1].map((k) => Math.round(([map.x, map.y][k] - map.from[k]) / map.step));
  function past() {
    steps().forEach((v, k) => { map[k ? 'y' : 'x'] = map.from[k] + v * map.step; });
    const b = box(), mine = ++turn, wanted = near(b), name = map.name; loading(true); $('name').textContent = name;
    Promise.all([picture(OLD(), true, 2), ...wanted.map(([x, y]) => tile(x, y).wait)]).then(([a, ...parts]) => {
      if (turn === mine) { arrived(b, wanted, a, parts); }
    }, () => { if (turn === mine) { toMap(); $('won').textContent = T('fail'); draw(); } });
  }

  // ---- the finger ----
  const at = (e) => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const slot = (i) => { const c = unit, gap = (B.w - 3 * c) / 2; return [B.x + i * (c + gap), B.y + B.h + 24]; };
  cv.addEventListener('pointerdown', (e) => {
    if (drag) { return; }
    film = 0;
    const p = at(e);
    if (mode === 'play') {
      const i = [0, 1, 2].find((k) => { const s = slot(k); return hand[k] !== null && !(fly && fly.i === k) && p[0] > s[0] - 6 && p[0] < s[0] + unit + 6 && p[1] > s[1] - 10 && p[1] < s[1] + unit + 14; });
      if (i === undefined) { return; }
      drag = { id: e.pointerId, i, p, from: p, up: e.pointerType === 'mouse' ? 0 : unit * 0.55 }; sfx('pick');
    } else if (mode === 'done') { drag = { id: e.pointerId, wipe: true }; wiping = 0; wipe = Math.max(0, Math.min(1, (p[0] - B.x) / B.w)); say(''); }
    else if (mode === 'map') { drag = { id: e.pointerId, map: [map.x, map.y], p }; }
    else { return; }
    try { cv.setPointerCapture(e.pointerId); } catch (_) { /* the finger already left */ }
    draw();
  });
  cv.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) { return; }
    const p = at(e);
    if (drag.wipe) { wipe = Math.max(0, Math.min(1, (p[0] - B.x) / B.w)); }
    else if (drag.map) { const z = map.span / B.w, far = 12000; map.x = Math.max(map.from[0] - far, Math.min(map.from[0] + far, drag.map[0] - (p[0] - drag.p[0]) * z)); map.y = Math.max(map.from[1] - far, Math.min(map.from[1] + far, drag.map[1] + (p[1] - drag.p[1]) * z)); }
    else { drag.p = p; }
    draw();
  });
  function lift(e) {
    if (!drag || e.pointerId !== drag.id) { return; }
    const d = drag; drag = null;
    if (d.i === undefined || mode !== 'play') { draw(); return; }
    const x = d.p[0], y = d.p[1] - d.up, c = Math.floor((x - B.x) / (B.w / COLS)), r = Math.floor((y - B.y) / (B.h / ROWS)), id = hand[d.i], moved = Math.hypot(d.p[0] - d.from[0], d.p[1] - d.from[1]) > 14, on = moved && c >= 0 && c < COLS && r >= 0 && r < ROWS && e.type === 'pointerup', to = r * COLS + c;
    if (on && to === id) {
      placed.add(id); appear.set(id, { t: performance.now(), x: x - unit / 2, y: y - unit / 2 }); hand[d.i] = queue.length ? queue.shift() : null; sfx('place'); say(''); halfway();
      if (placed.size === N) { const mine = turn; setTimeout(() => { if (turn === mine && mode === 'play') { finish(); } }, still ? 0 : 450); }
      wake(); return;
    }
    if (on && !placed.has(to)) { misses++; wrong[id] = (wrong[id] || 0) + 1; sfx('nope'); slip = { to, t: performance.now() }; if (!own) { bar(); K.pop($('prize')); } halfway(); offer(); }
    fly = { i: d.i, x: x - unit / 2, y: y - unit / 2, t: performance.now() }; wake();
  }
  cv.addEventListener('pointerup', lift); cv.addEventListener('pointercancel', lift);

  // ---- the picture ----
  function size() {
    const d = Math.min(2.5, window.devicePixelRatio || 1); w = $('stage').clientWidth; h = $('stage').clientHeight;
    if (cv.width !== Math.round(w * d) || cv.height !== Math.round(h * d)) { cv.width = Math.round(w * d); cv.height = Math.round(h * d); }
    g.setTransform(d, 0, 0, d, 0, 0); g.imageSmoothingQuality = 'high';
    // the photo has the same place while playing, comparing and on the map, so nothing jumps between them
    const room = h - 208, bw = Math.floor(Math.min(w - 42, 460, room * 3 / 4) / 3) * 3; unit = Math.min(bw * 0.32, 110, h - 24 - 58 - 15 - bw * 4 / 3);
    B = { w: bw, h: bw * 4 / 3, x: Math.round((w - bw) / 2), y: 15 + Math.max(0, Math.round((room - bw * 4 / 3) / 2)) };
  }
  const cellOf = (id) => [B.x + id % COLS * B.w / COLS, B.y + Math.floor(id / COLS) * B.h / ROWS, B.w / COLS, B.h / ROWS];
  function part(id, x, y, a, b) { const sw = now.width / COLS, sh = now.height / ROWS; g.drawImage(now, id % COLS * sw, Math.floor(id / COLS) * sh, sw, sh, x, y, a, b); }
  function loose(id, x, y, c) {   // a print with its white edge and its shade
    const rect = (a, b, e, f, r, colour) => { g.fillStyle = colour; K.box(g, a, b, e, f, r); g.fill(); };
    rect(x - 1, y + 3, c + 8, c + 8, 8, 'rgba(50,30,10,.35)'); rect(x - 4, y - 4, c + 8, c + 11, 7, '#b98f55'); rect(x - 4, y - 4, c + 8, c + 8, 7, '#fffaf0'); part(id, x, y, c, c);
  }
  function label(text, x, y, right) {
    g.font = '600 17px "GK Fredoka", system-ui, sans-serif'; const a = g.measureText(text).width + 18, l = right ? x - a : x;
    g.fillStyle = '#17333e'; g.fillRect(l, y, a, 30); g.fillStyle = '#fffaf0'; g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillText(text, l + 9, y + 16);
  }
  function draw() {
    g.clearRect(0, 0, w, h);
    if (mode === 'end') { return; }
    K.frame(g, B.x, B.y, B.w, B.h, 11);
    g.fillStyle = '#1b3139'; g.fillRect(B.x, B.y, B.w, B.h);
    if (mode === 'map' || (mode === 'load' && held)) { drawMap(); return; }
    if (!old || !now) { return; }
    if (mode === 'done' || mode === 'load') { compare(); return; }
    drawPlay(performance.now());
  }
  const up = () => (drag && drag.i !== undefined ? drag.i : -1);   // the piece of the tray under the finger
  function drawPlay(t) {   // the old photo, the pieces on it, the tray and the piece in the hand
    g.drawImage(old, B.x, B.y, B.w, B.h);
    for (const id of placed) { drawPlaced(id, t); }
    g.strokeStyle = 'rgba(255,250,240,.55)'; g.lineWidth = 1.5; g.beginPath();
    for (let i = 1; i < COLS; i++) { g.moveTo(B.x + i * B.w / COLS, B.y); g.lineTo(B.x + i * B.w / COLS, B.y + B.h); }
    for (let i = 1; i < ROWS; i++) { g.moveTo(B.x, B.y + i * B.h / ROWS); g.lineTo(B.x + B.w, B.y + i * B.h / ROWS); }
    g.stroke();
    hand.forEach((id, i) => { if (id !== null && i !== up() && !(fly && fly.i === i)) { const s = slot(i); loose(id, s[0], s[1], unit); } });
    if (fly && hand[fly.i] !== null) { const s = slot(fly.i), k = ease((t - fly.t) / 220); loose(hand[fly.i], fly.x + (s[0] - fly.x) * k, fly.y + (s[1] - fly.y) * k, unit); }
    if (slip && t - slip.t < 420) { g.globalAlpha = 1 - (t - slip.t) / 420; ring(slip.to, '#e0533d'); g.globalAlpha = 1; }
    if (film && hand[0] !== null && up() < 0) { lead(hand[0], t); }
    if (up() >= 0) { drawHeld(hand[up()]); }
  }
  function drawPlaced(id, t) {
    const [x, y, a, b] = cellOf(id), p = still ? null : appear.get(id), k = p ? ease((t - p.t) / 220) : 1;   // from the finger into its square
    if (p) { part(id, p.x + (x - p.x) * k, p.y + (y - p.y) * k, unit + (a - unit) * k, unit + (b - unit) * k); g.globalAlpha = 1 - k * 0.6; ring(id, '#ffc53a'); g.globalAlpha = 1; } else { part(id, x, y, a, b); }
  }
  function lead(id, t) {   // the first photo of all: its first piece goes to its square by itself, twice, and comes back
    const q = (t - film) / 1700; if (q < 0) { return; }
    if (q >= 2) { film = 0; return; }
    const s = slot(0), [x, y, a, b] = cellOf(id), k = ease((q % 1) / 0.6), c = unit; ring(id, '#ffbf3a');
    g.globalAlpha = 0.85 * (1 - ease((q % 1 - 0.85) / 0.15)); loose(id, s[0] + (x + (a - c) / 2 - s[0]) * k, s[1] + (y + (b - c) / 2 - s[1]) * k, c); g.globalAlpha = 1;
  }
  function ring(q, colour) { const [a, b, m, n] = cellOf(q); g.strokeStyle = colour; g.lineWidth = 4; g.strokeRect(a + 2, b + 2, m - 4, n - 4); }
  function drawHeld(id) {
    const x = drag.p[0], y = drag.p[1] - drag.up, c = Math.floor((x - B.x) / (B.w / COLS)), r = Math.floor((y - B.y) / (B.h / ROWS));
    if (wrong[id] >= 2) { ring(id, '#ffbf3a'); }          // twice wrong: its place is marked
    if (c >= 0 && c < COLS && r >= 0 && r < ROWS && !placed.has(r * COLS + c)) { ring(r * COLS + c, '#fffaf0'); }
    loose(id, x - unit / 2, y - unit / 2, unit);
  }
  function compare() {
    const x = B.x + B.w * wipe;
    g.drawImage(now, B.x, B.y, B.w, B.h);
    if (wipe > 0) { g.save(); g.beginPath(); g.rect(B.x, B.y, B.w * wipe, B.h); g.clip(); g.drawImage(old, B.x, B.y, B.w, B.h); g.restore(); }
    if (wipe > 0.2) { label('1956', B.x + 8, B.y + 8); }
    if (wipe < 0.8) { label(T('now'), B.x + B.w - 8, B.y + 8, true); }
    if (wipe > 0 && wipe < 1) {
      g.fillStyle = '#fffaf0'; g.fillRect(x - 2, B.y, 4, B.h); const y = B.y + B.h * 0.55; g.beginPath(); g.arc(x, y, 19, 0, 7); g.fill();
      g.strokeStyle = '#2c5a6a'; g.lineWidth = 3; g.lineCap = g.lineJoin = 'round'; g.beginPath(); g.moveTo(x - 5, y - 6); g.lineTo(x - 11, y); g.lineTo(x - 5, y + 6); g.moveTo(x + 5, y - 6); g.lineTo(x + 11, y); g.lineTo(x + 5, y + 6); g.stroke();
    }
  }
  function drawMap() {
    const b = box(), z = B.w / map.span; g.save(); g.beginPath(); g.rect(B.x, B.y, B.w, B.h); g.clip();
    for (const [x, y, mx, my, s] of near(b)) { const t = tile(x, y); if (t.im) { g.drawImage(t.im, B.x + (mx - b[0]) * z, B.y + (b[3] - my) * z, s * z + 0.6, s * z + 0.6); } }
    g.restore();
  }
  function wake() { if (!raf) { raf = requestAnimationFrame(tick); } }
  function tick(t) {
    raf = 0; let go = false;
    if (fly) { if (t - fly.t >= 220) { fly = null; } else { go = true; } }
    if (film || (slip && t - slip.t < 420)) { go = true; }
    for (const [id, a] of appear) { if (t - a.t < 240) { go = true; } else { appear.delete(id); } }
    if (wiping && mode === 'done') {                       // the past passes over the photo once and rests in the middle
      const s = (t - wiping - 350) / 1900; go = s < 1.6; wipe = s < 1 ? ease(s) : 1 - 0.5 * ease((s - 1) / 0.6);
      if (!go) { wiping = 0; wipe = 0.5; }
    }
    draw(); if (go) { wake(); }
  }

  // ---- around ----
  function out() {
    if (!$('search').hidden) { shut(); return; }
    if (own) { open(); return; }                            // from a town back to the places
    if (L && L.close) { L.close(); } else { history.back(); }
  }
  window.goBack = out;   // Android back (game/ui.js)
  $('close').addEventListener('click', out); $('back').addEventListener('click', out); $('find').addEventListener('click', search);
  for (const id of ['close', 'back']) { $(id).setAttribute('aria-label', T('close')); }
  $('find').setAttribute('aria-label', T('find')); $('q').placeholder = T('find'); $('q').setAttribute('aria-label', T('find'));
  $('q').addEventListener('input', () => list($('q').value));
  window.addEventListener('resize', () => { if ($('search').hidden) { size(); draw(); } });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { draw(); } });
  size(); open();
})();
