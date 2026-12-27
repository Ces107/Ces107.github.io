// Corta en dos: draw one cut along the grid; the two pieces come apart and one is laid on the other. The same = the tile repeats and covers the ground.
(function () {
  'use strict';
  const H = window.Halves, O = window.LabOffer, LEVELS = window.HalvesLevels, KEY = 'tz-halves', PAY = 5, $ = (id) => document.getElementById(id);
  let L = null;
  try { L = window.parent !== window && window.parent.TzLab ? window.parent.TzLab : null; } catch (e) { L = null; }   // another origin: on its own
  const code = String((L && L.lang) || navigator.language || 'es').slice(0, 2), I = Math.max(0, ['es', 'en', 'pt'].indexOf(['es', 'pt'].includes(code) ? code : 'en'));
  const W = {
    name: ['Corta en dos', 'Cut in two', 'Corte em dois'],
    draw: ['Corta la figura en dos piezas iguales', 'Cut the shape into two equal pieces', 'Corte a figura em duas peças iguais'],
    turned: ['Una pieza puede quedar girada o del revés', 'One piece may be turned or flipped over', 'Uma peça pode ficar girada ou virada'],
    no: ['Las dos piezas no son iguales', 'The two pieces are not equal', 'As duas peças não são iguais'],
    yes: ['¡Las dos piezas son iguales!', 'The two pieces are equal!', 'As duas peças são iguais!'],
    coins: ['+{n} monedas', '+{n} coins', '+{n} moedas'], coin: ['+1 moneda', '+1 coin', '+1 moeda'], level: ['Nivel {n} de {m}', 'Level {n} of {m}', 'Nível {n} de {m}'],
    next: ['Siguiente', 'Next', 'Próximo'], show: ['Ver la solución', 'See the answer', 'Ver a solução'],
    all: ['Has completado los {n} niveles', 'You have finished all {n} levels', 'Você completou os {n} níveis'], over: ['Volver al nivel 1', 'Back to level 1', 'Voltar ao nível 1'],
    start: ['Ver dónde empieza el corte', 'See where the cut starts', 'Ver onde começa o corte'],
    close: ['Volver', 'Back', 'Voltar']
  };
  const T = (k, n) => W[k][I].replace('{n}', n).replace('{m}', LEVELS.length);
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const sfx = (n, a) => { if (L && L.sfx) { L.sfx(n, a); } };
  document.documentElement.lang = ['es', 'en', 'pt'][I]; document.title = T('name');

  // ---- what is kept: the level, and the furthest one paid ----
  function load() {
    let a = null, b = null;
    try { a = JSON.parse(localStorage.getItem(KEY)); } catch (e) { a = null; }
    try { b = L && L.kept ? L.kept('halves') : null; } catch (e) { b = null; }
    const n = (o, k) => Math.max(0, Math.min(LEVELS.length, Math.floor(Number(o && o[k]) || 0)));
    const top = Math.max(n(a, 'top'), n(b, 'top'));
    return { top, at: a ? n(a, 'at') : top };
  }
  const mem = load();
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch (e) { /* a full or blocked store: this visit only */ }
    try { if (L && L.keep) { L.keep('halves', { top: mem.top }); } } catch (e) { /* the page around is leaving */ }
  }

  const cv = $('cv'), g = cv.getContext('2d'), TAU = Math.PI * 2;
  const BLUE = '#4a86e0', GOLD = '#ffbf3a', WHOLE = '#5fd0b3', KIT = window.LabKit;
  let F = null, path = [], mode = 'draw', t0 = 0, raf = 0, two = null, fails = 0, shown = false, w = 0, h = 0, s = 40, held = false, finger = null, guide = null;   // guide = the first half of the cut, once it has been shown
  const clamp = (v) => Math.max(0, Math.min(1, v)), ease = (v) => { const c = clamp(v); return c * c * (3 - 2 * c); };

  // ---- words and button ----
  function say(k, n) { $('say').textContent = k ? T(k, n) : ''; }
  function button(k, act, quiet) { const b = $('go'); b.classList.toggle('halves-off', !k); b.disabled = !k; if (k) { b.textContent = T(k); b.classList.toggle('quiet', !!quiet); b.onclick = act; } }

  function open() {
    document.body.classList.remove('full'); result(false);
    if (mem.at >= LEVELS.length) { end(); return; }
    F = H.figure(LEVELS[mem.at][0]); F.line = outline(F.cells); F.steps = H.floor(F.cells);
    fails = 0; shown = false; guide = null; O.hide($('twice')); again();
    $('level').textContent = T('level', mem.at + 1); pill(0); $('won').textContent = '';
  }
  const hint = () => { if (mem.at === 0) { return 'draw'; } return mem.at < 3 ? 'turned' : 'draw'; };
  function pill(got) { const b = $('prize'); b.hidden = !got && mem.at < mem.top; b.textContent = String(got || PAY); b.classList.toggle('lab-got', got > 0); }   // what this level still gives
  function result(on) { $('foot').classList.toggle('halves-won', on); $('ribbon').textContent = on ? KIT.praise(I) : ''; if (on) { KIT.party($('ribbon')); } }
  function again() { mode = 'draw'; path = []; two = null; held = false; say(hint()); button(fails >= 3 ? 'show' : '', answer, true); size(); draw(); offer(); show(); }
  const solution = () => LEVELS[mem.at][1].split(' ').map((c) => [Number(c[0]), Number(c[1])]);
  function offer() {
    const b = $('start'), n = mem.at;
    if (!fails || guide || !O.show(b, 'start', T('start'), () => { if (mode === 'draw' && mem.at === n) { const p = solution(); guide = p.slice(0, Math.max(2, Math.ceil(p.length / 2))); draw(); } })) { O.hide(b); return; }
    b.classList.toggle('halves-up', fails >= 3);   // over «Ver la solución»
    if (fails >= 3) { say(''); }   // it stands where the instruction was
  }
  function end() { mode = 'end'; F = null; O.hide($('start')); O.hide($('twice')); $('level').textContent = T('name'); say('all', LEVELS.length); $('won').textContent = ''; $('prize').hidden = true; result(true); button('over', () => { mem.at = 0; save(); open(); }); size(); draw(); }

  // ---- the outline of a group of cells, corners rounded ----
  function sides(cells) {   // round each cell the way of the clock, only the sides with nothing beyond
    const set = H.setOf(cells), from = new Map(), has = (x, y) => set.has(H.key(x, y));
    const add = (a, b, c, d) => { const k = a + ',' + b; if (!from.has(k)) { from.set(k, []); } from.get(k).push([c, d]); };
    for (const [x, y] of cells) {
      if (!has(x, y - 1)) { add(x, y, x + 1, y); } if (!has(x + 1, y)) { add(x + 1, y, x + 1, y + 1); }
      if (!has(x, y + 1)) { add(x + 1, y + 1, x, y + 1); } if (!has(x - 1, y)) { add(x, y + 1, x, y); }
    }
    return from;
  }
  function loop(from, k0) {   // one closed line from the corner k0, only its turning points; the sides walked are used up
    const pts = []; let p = k0.split(',').map(Number), d = null;
    for (;;) {
      const l = from.get(p.join(',')); if (!l || !l.length) { return pts; }
      let i = 0;   // where two corners of the piece touch, keep to the same cell
      if (l.length > 1 && d) { i = Math.max(0, l.findIndex((q) => q[0] - p[0] === -d[1] && q[1] - p[1] === d[0])); }
      const q = l.splice(i, 1)[0], e = [q[0] - p[0], q[1] - p[1]];
      if (!d || e[0] !== d[0] || e[1] !== d[1]) { pts.push(p); }
      d = e; p = q;
    }
  }
  function outline(cells) {
    const from = sides(cells), loops = [];
    for (const k0 of from.keys()) {
      while (from.get(k0).length) {
        const pts = loop(from, k0);
        if (pts.length > 3) { loops.push(pts); }
      }
    }
    return loops;
  }
  function trace(loops, r) {
    g.beginPath();
    for (const p of loops) {
      const n = p.length, a = p[n - 1], b = p[0]; g.moveTo((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
      for (let i = 0; i < n; i++) { const c = p[i], d = p[(i + 1) % n]; g.arcTo(c[0], c[1], (c[0] + d[0]) / 2, (c[1] + d[1]) / 2, r); }
      g.closePath();
    }
  }
  // a piece made of the game's own blocks. put(dy) sets the place
  function piece(cells, loops, colour, put, unit, lift) {
    if (lift) { g.save(); put(unit * (0.12 + lift * 0.3)); trace(loops, 0.2); g.fillStyle = 'rgba(10,24,30,.35)'; g.fill(); g.restore(); }
    g.save(); put(0); for (const c of cells) { KIT.tile(g, c[0], c[1], 1, colour, unit); } g.restore();
  }

  // ---- where things are ----
  let top = 56, low = 0;   // from the title to the words: the tile's own room
  const X = (x) => w / 2 + (x - F.w / 2) * s, Y = (y) => (top + low) / 2 + (y - F.h / 2) * s;
  const at = (dx, dy) => (lip) => { g.translate(X(0) + dx * s, Y(0) + dy * s + lip); g.scale(s, s); };
  function size() {
    const d = Math.min(2, window.devicePixelRatio || 1); w = $('stage').clientWidth; h = $('stage').clientHeight;
    top = document.querySelector('header').offsetTop + 60; low = document.querySelector('footer').offsetTop + 30;
    if (cv.width !== Math.round(w * d) || cv.height !== Math.round(h * d)) { cv.width = Math.round(w * d); cv.height = Math.round(h * d); }
    g.setTransform(d, 0, 0, d, 0, 0);
    if (F) { s = Math.max(20, Math.min(80, (w - 44) / (F.w > 5 ? F.w : F.w + 2), (low - top - 50) / (F.h + 2))); }   // one empty square round it; a wide figure needs the whole board
  }

  // ---- drawing the cut ----
  function gridAt(e) { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left - X(0)) / s, (e.clientY - r.top - Y(0)) / s]; }
  const SIDES = H.NEAR, next = (p) => SIDES.map((d) => [p[0] + d[0], p[1] + d[1]]).filter((q) => F.passes(p, q));
  const same = (p, q) => p[0] === q[0] && p[1] === q[1], dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
  function begin(e) {
    if (mode !== 'draw' || held) { return; }
    const f = gridAt(e); let best = null, far = 1.6;
    for (let x = 0; x <= F.w; x++) { for (let y = 0; y <= F.h; y++) { const d = dist([x, y], f); if (d < far && F.rim(x, y) && next([x, y]).length) { far = d; best = [x, y]; } } }
    if (!best) { return; }
    held = e.pointerId; try { cv.setPointerCapture(held); } catch (_) { /* the finger already left */ }
    path = [best]; finger = f; sfx('pick'); draw();
  }
  function toward(p) {   // the next corner of the cut on the way to the finger, or null; at the rim the cut is whole: only back
    const done = path.length > 1 && F.rim(p[0], p[1]);
    let to = null, near = dist(p, finger) - 0.12;
    for (const q of done ? [path[path.length - 2]] : next(p)) { const d = dist(q, finger); if (d < near) { near = d; to = q; } }
    return to;
  }
  function move(e) {
    if (e.pointerId !== held || mode !== 'draw') { return; }
    finger = gridAt(e); const n = path.length;
    for (let i = 0; i < 24; i++) {
      const to = toward(path[path.length - 1]);
      if (!to) { break; }
      const k = path.findIndex((q) => same(q, to));
      if (k >= 0) { path.length = k + 1; } else { path.push(to); }
    }
    if (path.length !== n) { sfx('tap'); }
    draw();
  }
  function up(e) {
    if (e.pointerId !== held) { return; }
    held = false; finger = null;
    const p = path[path.length - 1];
    if (mode === 'draw' && e.type === 'pointerup' && path.length > 1 && F.rim(p[0], p[1])) { cut(); } else if (mode === 'draw') { path = []; draw(); }
  }
  cv.addEventListener('pointerdown', begin); cv.addEventListener('pointermove', move); cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);

  // ---- the two pieces ----
  const middle = (c) => [c.reduce((a, p) => a + p[0], 0) / c.length + 0.5, c.reduce((a, p) => a + p[1], 0) / c.length + 0.5];
  function cut() {
    const p = H.split(F, path);
    if (p.length < 2) { path = []; draw(); return; }
    p.sort((a, b) => b.length - a.length);   // the small one is laid on the big one
    const [a, b] = p, m = H.match(a, b), o = H.OPS[m.op], flip = m.op >= 4, ma = middle(a), mb = middle(b), q = H.turn(o, mb[0] - 0.5, mb[1] - 0.5), v = [mb[0] - ma[0], mb[1] - ma[1]], l = Math.hypot(v[0], v[1]) || 1;
    two = {
      a, b, m, flip, ma, mb, la: outline(a), lb: outline(b), to: [q[0] + m.dx + 0.5, q[1] + m.dy + 0.5], angle: flip ? Math.atan2(-o[2], -o[0]) : Math.atan2(o[2], o[0]), way: [v[0] / l, v[1] / l],
      bare: [...a.filter((c) => !m.lie.some((r) => r[0] === c[0] && r[1] === c[1])), ...m.lie.filter((r) => !r[2])]
    };
    say(''); button(''); O.hide($('start')); sfx('snap'); go('part');
  }
  function answer() { if (mode !== 'draw') { return; } shown = true; held = false; path = solution(); cut(); }

  function go(m) { if (m === 'floor') { document.body.classList.add('full'); } mode = m; t0 = 0; if (!raf) { raf = requestAnimationFrame(tick); } }
  const TIME = still ? { part: 60, lay: 120, look: 1300, home: 60, floor: 60 } : { part: 380, lay: 850, look: 1100, home: 480, floor: 1500 };
  function tick(now) {
    raf = 0; if (!t0) { t0 = now; }
    if (now - t0 >= TIME[mode]) { after(); } else { draw(now - t0); }
    if (TIME[mode] && !raf) { raf = requestAnimationFrame(tick); }
  }
  function after() {
    if (mode === 'part') { go('lay'); draw(0); if (two.m.op) { sfx('rotate'); } }
    else if (mode === 'lay') {
      go('look'); draw(0);
      if (two.m.same) { sfx('place'); say('yes'); solved(); } else { sfx('nope'); say('no'); }
    } else if (mode === 'look') { go('home'); draw(0); }
    else if (mode === 'home') { if (two.m.same) { sfx('win'); go('floor'); draw(0); } else { fails++; again(); } }
    else if (mode === 'floor') { mode = 'won'; draw(); won(); }
  }
  let coins = 0;
  function solved() {   // kept at once: leaving during the last picture loses nothing
    const n = mem.at + 1; coins = 0;
    if (n > mem.top) { mem.top = n; if (!shown) { try { coins = L && L.coins ? Number(L.coins(PAY)) || 0 : 0; } catch (e) { coins = 0; } } }
    mem.at = n; save(); KIT.mark('halves', { best: mem.top });
  }
  function won() {
    say(''); result(true); const paid = coins === 1 ? 'coin' : 'coins'; $('won').textContent = coins ? T(paid, coins) : ''; if (coins) { pill(coins); KIT.fly($('won'), $('prize')); } button('next', () => O.next(open));
    O.done(); if (coins) { O.twice($('twice'), (n) => { $('won').textContent = T('coins', coins + n); pill(coins + n); }); }
  }

  // ---- the picture ----
  function moving(t, home) {   // the small piece on its way to the big one; home = and back
    const k = home ? 1 - ease(t) : ease(t), d = 0.35 * (1 - k) * (home ? 1 - clamp(t) : 1);
    const cx = two.mb[0] + two.way[0] * d + (two.to[0] - two.mb[0]) * k, cy = two.mb[1] + two.way[1] * d + (two.to[1] - two.mb[1]) * k - Math.sin(k * Math.PI) * 0.5;
    return [(lip) => { g.translate(X(cx), Y(cy) + lip); g.scale(s, s); g.rotate(two.angle * k); g.scale(two.flip ? 1 - 2 * k || 0.01 : 1, 1); g.translate(-two.mb[0], -two.mb[1]); }, Math.sin(k * Math.PI)];
  }
  function draw(ms) {
    g.clearRect(0, 0, w, h);
    if (!F) { return; }
    const t = TIME[mode] ? (ms || 0) / TIME[mode] : 1;
    if (mode === 'draw') { bench(); piece(F.cells, F.line, WHOLE, at(0, 0), s); corners(); if (guide) { lead(); } line(); return; }
    if (mode === 'floor' || mode === 'won') { ground(mode === 'won' ? 1 : t); return; }
    bench(); pieces(t);
  }
  function bench() {   // the game's board, under the figure: whole squares only
    const side = Math.max(0, Math.floor((Math.min(w - 40, 460) / s - F.w) / 2 + 0.01)), up = Math.max(1, Math.floor(((low - top - 44) / s - F.h) / 2 + 0.01)), nx = F.w + side * 2, ny = F.h + up * 2;
    KIT.frame(g, X(-side), Y(-up), nx * s, ny * s, 12);
    for (let y = 0; y < ny; y++) { for (let x = 0; x < nx; x++) { KIT.well(g, X(x - side), Y(y - up), s); } }
  }
  function corners() {   // where a cut can start
    if (path.length) { return; }
    for (let x = 0; x <= F.w; x++) { for (let y = 0; y <= F.h; y++) { if (F.rim(x, y) && next([x, y]).length) { g.fillStyle = 'rgba(20,50,60,.55)'; g.beginPath(); g.arc(X(x), Y(y) + 1, s * 0.11, 0, TAU); g.fill(); g.fillStyle = '#fffaf0'; g.beginPath(); g.arc(X(x), Y(y), s * 0.09, 0, TAU); g.fill(); } } }
  }
  // the first level is shown, not explained: a dot draws its cut four times, until the player starts
  let film = 0;
  function show() {
    cancelAnimationFrame(film); film = 0;
    if (mem.at || mem.top || fails) { return; }
    const way = solution(), legs = way.length - 1; let from = 0;
    const step = (now) => {
      film = 0; if (mode !== 'draw' || path.length || mem.at) { return; }
      if (!from) { from = now + 700; }
      const q = Math.max(0, now - from) / 2600, k = still ? legs : Math.min(1, (q % 1) / 0.75) * legs, n = Math.floor(k), a = way[n], b = way[Math.min(legs, n + 1)], p = [a[0] + (b[0] - a[0]) * (k - n), a[1] + (b[1] - a[1]) * (k - n)];
      draw(); if (q >= 4) { return; }
      g.lineCap = g.lineJoin = 'round'; for (const [c, wide] of [['#fffaf0', 0.24], ['#e0533d', 0.13]]) { g.strokeStyle = c; g.lineWidth = s * wide; g.beginPath(); way.slice(0, n + 1).forEach((o) => g.lineTo(X(o[0]), Y(o[1]))); g.lineTo(X(p[0]), Y(p[1])); g.stroke(); }
      g.fillStyle = '#fffaf0'; g.beginPath(); g.arc(X(p[0]), Y(p[1]), s * 0.26, 0, TAU); g.fill(); g.fillStyle = '#e0533d'; g.beginPath(); g.arc(X(p[0]), Y(p[1]), s * 0.17, 0, TAU); g.fill();
      if (!still) { film = requestAnimationFrame(step); }
    };
    film = requestAnimationFrame(step);
  }
  const off = (d) => at(two.way[0] * d, two.way[1] * d);
  function pieces(t) {   // the cut tile: the two come apart, the small one is laid on the big one, and goes back
    if (mode === 'part') { const d = 0.35 * ease(t); piece(two.a, two.la, BLUE, off(-d * 0.5), s); piece(two.b, two.lb, GOLD, off(d), s); return; }
    piece(two.a, two.la, BLUE, off(mode === 'lay' ? -0.175 * (1 - ease(t)) : 0), s);
    const [put, lift] = mode === 'look' ? moving(1) : moving(t, mode === 'home');
    piece(two.b, two.lb, GOLD, put, s, lift);
    if (mode === 'look' && !two.m.same) { leftOver(t); }
  }
  function leftOver(t) {   // the cells that are left over, crossed out
    g.globalAlpha = ease(t * 4) * (1 - ease((t - 0.85) / 0.15)); g.strokeStyle = '#c8301f'; g.lineWidth = s * 0.11; g.lineCap = 'round';
    for (const c of two.bare) { const x = X(c[0] + 0.5), y = Y(c[1] + 0.5), r = s * 0.2; g.beginPath(); g.moveTo(x - r, y - r); g.lineTo(x + r, y + r); g.moveTo(x + r, y - r); g.lineTo(x - r, y + r); g.stroke(); }
    g.globalAlpha = 1;
  }
  function lead() {   // where the cut starts, for who asked
    g.lineCap = g.lineJoin = 'round'; g.strokeStyle = '#2a58a6'; g.lineWidth = s * 0.1; g.setLineDash([s * 0.02, s * 0.2]); g.beginPath(); guide.forEach((q) => g.lineTo(X(q[0]), Y(q[1]))); g.stroke(); g.setLineDash([]);
    g.fillStyle = '#2a58a6'; g.beginPath(); g.arc(X(guide[0][0]), Y(guide[0][1]), s * 0.17, 0, TAU); g.fill();
  }
  function line() {
    if (!path.length) { return; }
    const p = path[path.length - 1], whole = path.length > 1 && F.rim(p[0], p[1]);
    g.lineCap = g.lineJoin = 'round';
    for (const [c, wide] of [['#fffaf0', 0.26], [whole ? '#c8301f' : '#e0533d', 0.15]]) { g.strokeStyle = c; g.lineWidth = s * wide; g.beginPath(); path.forEach((q) => g.lineTo(X(q[0]), Y(q[1]))); g.stroke(); }
    for (const q of [path[0], p]) { g.fillStyle = '#c8301f'; g.beginPath(); g.arc(X(q[0]), Y(q[1]), s * 0.17, 0, TAU); g.fill(); }
  }
  function ground(t) {   // the same tile again and again, from the middle out, and the view draws back
    const [u, v] = F.steps, full = s, cx = X(F.w / 2), cy = Y(F.h / 2), k = ease(t * 1.4), z = full + (Math.min(full, Math.max(15, full * 0.42)) - full) * k;
    const reach = Math.hypot(w, h) / z, N = Math.ceil(reach / Math.max(1, Math.min(u[0], v[1]))) + 2, list = [];
    for (let j = -Math.ceil(reach / v[1]) - 1; j <= Math.ceil(reach / v[1]) + 1; j++) {
      const base = Math.round((j * v[0]) / u[0]);   // each row keeps near the middle
      for (let i = -N; i <= N; i++) {
        const dx = i * u[0] + j * v[0] - base * u[0], dy = j * v[1], x = cx + dx * z, y = cy + dy * z, r = Math.max(F.w, F.h) * z;
        if (x > -r && x < w + r && y > -r && y < h + r) { list.push([dx, dy, Math.hypot(dx, dy)]); }
      }
    }
    list.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
    const far = Math.hypot(w, h) / 2 / (full * 0.42) + 4, now = t * 1.25 * far;
    for (const [dx, dy, r] of list) {
      const a = r === 0 ? 1 : clamp((now - r) / 3); if (!a) { continue; }
      g.globalAlpha = a;
      const put = (lip) => { g.translate(cx + (dx - F.w / 2) * z, cy + (dy - F.h / 2) * z + lip); g.scale(z, z); };
      piece(two.a, two.la, BLUE, put, z); piece(two.b, two.lb, GOLD, put, z);
    }
    g.globalAlpha = 1;
  }

  function out() { if (L && L.close) { L.close(); } else { history.back(); } }
  window.goBack = out;   // Android back (game/ui.js)
  $('close').setAttribute('aria-label', T('close')); $('close').addEventListener('click', out);
  window.addEventListener('resize', () => { size(); draw(TIME[mode] && t0 ? Math.min(TIME[mode], performance.now() - t0) : 0); });
  open();
})();
