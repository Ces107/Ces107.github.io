// Pinta la calle: pour paint from jar to jar until each holds one colour; every full jar paints its house, and six levels are one street of one city.
// The state changes at the tap (jars, past, mem); stage.js and street.js show it as soon as they can. Kept on the phone at every move (tz-paint)
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id), V = window.PaintLevels, S = window.PaintStreet, J = window.PaintJars, R = window.PaintRun, O = window.LabOffer, K = window.LabKit, Sound = window.PaintSound;
  let L = null;
  try { L = window.parent !== window && window.parent.TzLab ? window.parent.TzLab : null; } catch (e) { L = null; }   // another origin: on its own
  const code = String((L && L.lang) || navigator.language || 'es').slice(0, 2), I = Math.max(0, ['es', 'en', 'pt'].indexOf(['es', 'pt'].includes(code) ? code : 'en'));
  const W = {
    name: ['Pinta la calle', 'Paint the street', 'Pinte a rua'], level: ['Nivel {n}', 'Level {n}', 'Nível {n}'], next: ['Jugar el nivel {n}', 'Play level {n}', 'Jogar o nível {n}'], mine: ['Mis calles', 'My streets', 'Minhas ruas'],
    left: ['Faltan {n} casas', '{n} houses left', 'Faltam {n} casas'], left1: ['Falta 1 casa', '1 house left', 'Falta 1 casa'], close: ['Volver', 'Back', 'Voltar'],
    undo: ['Deshacer', 'Undo', 'Desfazer'], again: ['Empezar otra vez', 'Start again', 'Começar de novo'], more: ['Un tarro más', 'One more jar', 'Mais um pote'],
    undos: ['Deshacer 5 veces más', 'Undo 5 more times', 'Desfazer mais 5 vezes'], jar: ['Añadir un tarro vacío', 'Add an empty jar', 'Adicionar um pote vazio']
  };
  const T = (k, n) => W[k][I].replace('{n}', n), houses = (n) => (n === 1 ? T('left1') : T('left', n));
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const KEY = 'tz-paint', UNDOS = 5, PAST = 40, PAY = 3, PAY_STREET = 25, ROWS = S.ROWS;
  const sfx = (n) => { try { if (L && L.sfx) { L.sfx(n); } } catch (e) { /* the page around is leaving */ } };
  const muted = () => { try { return !!(L && L.muted && L.muted()); } catch (e) { return false; } };
  // the game's own touch, that knows whether the player wants it; alone, the phone's
  function buzz(kind) { try { const F = L && window.parent.GamekitFx; if (F && F.haptic) { F.haptic(kind); } else if (!L && navigator.vibrate) { navigator.vibrate(8); } } catch (e) { /* no touch on this phone */ } }

  // ---------------- what is kept ----------------
  // { level, jars, covered, past, undos, extra, tries, left }: the level being played as it was left. For another phone: the level only
  function load() {
    let a = null, b = null;
    try { a = JSON.parse(localStorage.getItem(KEY)); } catch (e) { a = null; }
    try { b = L && L.kept ? L.kept('paint') : null; } catch (e) { b = null; }
    const n = (o) => Math.max(1, Math.min(1e6, Math.floor(Number(o && o.level)) || 1)), at = Math.max(n(a), n(b));
    return a && typeof a === 'object' && n(a) === at ? { ...a, level: at } : { level: at };
  }
  const mem = load();
  if (!L) { const q = /[?&]level=(\d+)/.exec(location.search); if (q) { mem.level = Number(q[1]); mem.jars = null; } }   // opened by itself: for looking at a level
  function save(far) {
    try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch (e) { /* a full or blocked store: this visit only */ }
    try { if (far && L && L.keep) { L.keep('paint', { level: mem.level, streets: Math.floor((mem.level - 1) / ROWS) }); } } catch (e) { /* the page around is leaving */ }
  }

  // ---------------- the level ----------------
  const street = $('street'), pen = street.getContext('2d');
  let lv = null, k = 0, r = 0, ST = null, phase = 'play', seen = new Map(), next = null;
  const stage = window.PaintStage;
  const levelAt = (n) => (next && next.n === n ? next : V.level(n));
  const units = (jars) => jars.flat().sort((a, b) => a - b).join('.');
  const whole = (jars, covered) => Array.isArray(jars) && jars.length <= 15 && Array.isArray(covered) && jars.every((j) => Array.isArray(j) && j.length <= 4) && units(jars) === units(lv.jars);
  function open(how) {   // how: '' = first picture, 'on' = the next level of the same street, 'new' = another street
    const n = mem.level; lv = levelAt(n);
    if (!whole(mem.jars, mem.covered)) { Object.assign(mem, { jars: lv.jars.map((j) => [...j]), covered: [...lv.covered], past: [], undos: UNDOS, extra: false, tries: 0 }); }
    if (!Array.isArray(mem.past)) { mem.past = []; }
    const k1 = Math.floor((n - 1) / ROWS); r = (n - 1) % ROWS;
    if (how === 'new' || (how && still)) { keep(); }
    if (!ST || k1 !== k) { if (ST) { ST.close(); } k = k1; ST = null; S.forget([k, k + 1]); }
    mem.left = S.left(k, n) - painted().length;
    phase = 'play'; seen = new Map(); going.length = 0; people.length = 0;
    $('level').textContent = T('level', n); $('mine').hidden = n < 2;
    $('city').classList.remove('on'); $('after').hidden = true; $('work').classList.remove('down'); $('work').inert = false;
    O.hide($('offer')); O.hide($('twice'));
    if (!ST) { ST = S.open(k, { z: 1, z0: 1, row: r, told: (all) => { if (all) { ST.build(arrived); } } }); view.show = 0; ST.paint(r); }
    size(); stage.set(mem.jars, mem.covered); painted().forEach((i) => ST.done(r, i)); buttons(); save();
    if (how === 'on' && !still) { camera(1, 0, 620); } else { view.t = 0; if (how === 'on') { requestAnimationFrame(cross); } }
    see(); hint(); later();
  }
  const painted = () => lv.colours.map((id, i) => i).filter((i) => mem.jars.some((j) => V.full(j) && j[0] === lv.colours[i]));
  // from one picture to another with no cut: the old one stays on top until the new one is ready, and goes slowly
  let old = null;
  function keep() {
    if (old) { old.remove(); }
    old = document.createElement('canvas'); old.className = 'old'; old.width = street.width; old.height = street.height; old.getContext('2d').drawImage(street, 0, 0); street.after(old);
    const me = old; setTimeout(() => { if (old === me) { cross(); } }, 1500);   // pictures that are late do not hold it
  }
  function cross() {
    if (!old) { return; }
    const me = old; old = null; me.classList.add('gone'); setTimeout(() => me.remove(), 420);
  }
  // in the pauses: the rest of the street, the next level, the next street's pictures
  let idle = 0, touched = 0;
  function later() {
    clearTimeout(idle);
    const at = r, list = [() => Sound.ahead(), () => ST.ahead(at), () => { next = V.level(mem.level + 1); }, () => { if (r > 1) { S.ask(k + 1); } }, ...ST.rows.map((x) => () => ST.ready(x))], me = ST;
    const step = () => { if (me !== ST || !list.length) { return; } if (view.show === 1 && !R.busy() && performance.now() - touched > 260) { list.shift()(); } idle = setTimeout(step, 90); };
    idle = setTimeout(step, 500);
  }

  // ---------------- where things are ----------------
  const view = { w: 0, h: 0, d: 1, r: 0, t: 0, base: 0, zoom: 1, top: 0, foot: 0, show: 0, going: [], more };
  const going = view.going, people = [];
  function size() {
    const w = innerWidth, h = innerHeight, d = Math.min(2, window.devicePixelRatio || 1), top = document.querySelector('header').offsetTop + 60;
    if (street.width !== Math.round(w * d) || street.height !== Math.round(h * d)) { street.width = Math.round(w * d); street.height = Math.round(h * d); }
    const n = mem.jars.length, shelf = stage.layout(n, { w, h, d, top, bottom: $('tools').offsetTop - 2, low: Math.max(196, h * 0.27), low3: Math.max(146, h * 0.2) });
    const row = ST.rows[r], wide = W0(row), band = shelf - top;
    view.zoom = Math.max(0.6, Math.min(2.4, (w - 8) / (wide + (wide < 300 ? 40 : 4)), (band - 22) / (row.high - 6)));
    Object.assign(view, { w, h, d, r, base: shelf - S.PAVE * view.zoom - 1, top: top + 8, foot: $('tools').offsetTop - 132 });
    ST.size({ z: view.zoom * d, z0: (w / S.W) * d, row: r });
    look = true;
  }
  const W0 = (row) => row.houses.reduce((a, h) => a + h.w, 0);
  let look = true;
  const see = () => { look = true; R.wake(); };
  const bits = new Set();   // houses that have changed and nothing else has
  R.view(() => {
    if (!ST || (!look && !bits.size)) { return; }
    view.only = look ? null : [...bits]; look = false; bits.clear(); ST.draw(pen, view); view.only = null;
  });
  function arrived() { R.add({ kind: 'show', ms: still ? 1 : 260, step(q) { view.show = q; look = true; } }); cross(); }   // the houses are ready
  function camera(a, b, ms, then) { R.add({ kind: 'camera', ms, step(q) { view.t = a + (b - a) * R.ease(q); look = true; }, end: then }); }

  // ---- the signs on the houses still bare, and the people of a finished row, in the units of the row
  function more(g, u) {
    const row = ST.rows[r];
    if (view.t < 1) {
      g.save(); g.globalAlpha = 1 - view.t;
      row.houses.forEach((h, i) => {
        const on = going.find((x) => x.i === i), big = 1 + (h.paint === lit.id ? 0.32 * lit.k : 0);
        if (row.on.has(i) || (view.only && !view.only.some((x) => Math.abs(x - i) < 2))) { return; }
        if (on) { g.globalAlpha = (1 - view.t) * R.clamp(2 - on.p * 4); }   // it stays until the brush is on its way
        sign(g, h, Math.min(h.w / 2 - 2.5 / u, Math.max(10.5 / u, Math.min(U * 0.44, 17 / u))) * big, 1 / u); g.globalAlpha = 1 - view.t;
      });
      g.restore();
    }
    for (const p of people) { person(g, p); }
  }
  const U = S.U, TAU = Math.PI * 2;
  const lit = { id: 0, k: 0 };   // the paint in the hand: its house is seen at once
  function sign(g, h, q, px) {   // a round plate on the wall, above where the jars go when they pour: which paint this house gets
    const x = h.x + h.w / 2, y = -h.h * 0.6;
    g.fillStyle = 'rgba(30,20,20,.35)'; g.beginPath(); g.arc(x, y + 1.6 * px, q + px, 0, TAU); g.fill();
    g.fillStyle = '#fffaf0'; g.beginPath(); g.arc(x, y, q + px, 0, TAU); g.fill(); g.strokeStyle = 'rgba(66,38,26,.8)'; g.lineWidth = px; g.stroke();
    g.fillStyle = S.PAINT[h.paint]; g.beginPath(); g.arc(x, y, q - 0.8 * px, 0, TAU); g.fill();
    J.mark(g, h.paint, x, y, q * 0.62, 0.95);
  }
  const SKIN = ['#f6c9a0', '#c98a5a', '#ffd9b8', '#8f5a38'], HAIR = ['#4a2b1a', '#1f1a1c', '#b5651d', '#e0b04a', '#d9d4cf'], SHIRT = ['#e23c36', '#2e6be4', '#ffcf2b', '#2f9b46', '#8a49d2', '#ff8a1c', '#fffaf0'];
  function person(g, p) {   // p: x, y (the sill, or the ground), up 0..1, arm, looks, feet
    const s = p.s;
    g.save();
    if (!p.feet) { g.beginPath(); g.rect(p.x - 12, p.y - 20, 24, 20); g.clip(); }
    g.translate(p.x, p.y + (1 - p.up) * 14 * s); g.scale(s, s); g.lineWidth = 0.9; g.strokeStyle = 'rgba(66,38,26,.9)'; g.lineJoin = g.lineCap = 'round';
    if (p.feet) { g.fillStyle = '#4a5a78'; g.beginPath(); g.rect(-2.7, -5, 2.4, 5); g.rect(0.3, -5, 2.4, 5); g.fill(); g.stroke(); g.translate(0, -4.4); }
    g.lineWidth = 3.1; for (const a of [-1, 1]) { g.strokeStyle = 'rgba(66,38,26,.9)'; g.beginPath(); g.moveTo(a * 3, -5.5); g.quadraticCurveTo(a * 6.6, -6 - p.arm * 3, a * (6 + p.arm), -8 - p.arm * 6); g.stroke(); g.strokeStyle = SHIRT[p.shirt]; g.lineWidth = 2; g.stroke(); g.lineWidth = 3.1; }
    g.lineWidth = 0.9; g.strokeStyle = 'rgba(66,38,26,.9)'; g.fillStyle = SHIRT[p.shirt]; g.beginPath(); g.moveTo(-4, 0.6); g.lineTo(-3.8, -4.6); g.quadraticCurveTo(0, -8, 3.8, -4.6); g.lineTo(4, 0.6); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = HAIR[p.hair]; g.beginPath(); g.arc(0, -10.6, 4.1, 0, TAU); g.fill(); g.stroke();
    g.fillStyle = SKIN[p.skin]; g.beginPath(); g.ellipse(0, -9.7, 3.3, 3.4, 0, 0, TAU); g.fill();
    g.fillStyle = '#3a2418'; g.beginPath(); g.arc(-1.2, -10, 0.5, 0, TAU); g.arc(1.2, -10, 0.5, 0, TAU); g.fill(); g.strokeStyle = '#7a2f20'; g.lineWidth = 0.7; g.beginPath(); g.arc(0, -9.2, 1.5, 0.25, Math.PI - 0.25); g.stroke();
    g.restore();
  }
  function crowd() {   // some at the windows, some in front of the doors
    const d = V.dice(lv.n * 7 + 1), row = ST.rows[r];
    row.houses.forEach((h, i) => {
      const f = d(h.floors), c = d(h.cols), one = (x, y, feet, wait) => ({ x, y, feet, wait, s: feet ? 1.05 : 0.86, up: 0, arm: 0, skin: d(4), hair: d(5), shirt: d(7) });
      people.push(one(h.x + (c + 0.5) * U, -h.h + (f + 0.8) * S.FLOOR * U, false, d(5) * 0.06));
      if (i % 2 === (lv.n & 1) || row.houses.length < 4) { people.push(one(h.x + h.w * (h.cols > 1 ? 0.76 : 0.5), 4.5, true, 0.12 + d(5) * 0.07)); }
    });
    R.add({ kind: 'crowd', ms: 2600, step(q) { const t = q * 2.6; for (const p of people) { const a = R.clamp((t - p.wait) / 0.24); p.up = a < 1 ? R.out(a) : 1; p.arm = 0.5 + 0.5 * Math.sin((t - p.wait) * 11); if (p.feet) { p.up += Math.abs(Math.sin((t - p.wait) * 6)) * 0.3 * R.clamp((2.5 - t) * 3); } } look = true; } });
  }

  // ---------------- the brush ----------------
  function paintHouse(m) {
    const i = lv.colours.indexOf(m.id), row = ST.rows[r], me = { i, p: 0 }, ms = (still ? 220 : 620 + row.houses[i].floors * 70) / (m.fast > 1 ? 1.5 : 1);
    going.push(me); see(); Sound.brush(ms / 1000, 5);
    me.t = R.add({ kind: 'brush', ms, step(q) { me.p = q; bits.add(i); }, end() { going.splice(going.indexOf(me), 1); ST.done(r, i); Sound.star(row.on.size - 1); see(); check(); } });
  }
  function unpaint() {   // after an undo or a new start: only the houses whose jar is still full stay painted
    const l = painted();
    for (const x of going.filter((y) => !l.includes(y.i))) { R.drop(x.t); going.splice(going.indexOf(x), 1); }
    for (const i of ST.rows[r].on) { if (!l.includes(i)) { ST.undo(r, i); } }
    mem.left = S.left(k, mem.level) - l.length; see();
  }

  // ---------------- playing ----------------
  let sel = -1;
  function choose(i) {
    sel = i; stage.select(i);
    const id = i < 0 ? 0 : V.top(mem.jars[i]);
    if (id && id !== lit.id) { const h = lv.colours.indexOf(lit.id); if (h >= 0) { bits.add(h); } lit.id = id; lit.k = 0; }   // the one before goes out
    const from = lit.k, to = id ? 1 : 0;
    R.add({ kind: 'lit', ms: still ? 1 : 130, step(q) { if (sel === i) { lit.k = from + (to - from) * q; const h = lv.colours.indexOf(lit.id); if (h >= 0) { bits.add(h); } } } });
  }
  const alike = (jars) => jars.map((j) => j.join('.')).sort().join('/');
  const useful = (jars) => jars.some((a, i) => jars.some((b, j) => V.can(jars, i, j) && (b.length || V.run(a) < a.length)));
  function tap(i) {
    O.hide($('offer'));
    const j = mem.jars[i], can = j.length && !V.full(j);
    if (sel < 0) { if (can) { choose(i); Sound.lift(); buzz('tick'); } hint(); return true; }
    if (i === sel) { return false; }   // down again, when the finger leaves it (or it is dragged)
    if (V.can(mem.jars, sel, i)) { pour(sel, i); return true; }
    stage.shake(sel); Sound.no();
    if (can) { choose(i); Sound.lift(); }
    return true;
  }
  function pour(a, b) {
    const id = V.top(mem.jars[a]);
    mem.past.push(mem.jars.map((j) => [...j])); if (mem.past.length > PAST) { mem.past.shift(); }
    const n = V.pour(mem.jars, a, b), from = mem.jars[a];
    if (mem.covered[a] && from.length <= mem.covered[a]) { mem.covered[a] = from.length - V.run(from); }   // its paper opens: the colour on top is seen
    const shut = V.full(mem.jars[b]);
    choose(-1);
    if (shut) { mem.left--; }
    stage.move({ a, b, n, id, shut, wrap: mem.covered[a] || 0 });
    if (V.won(mem.jars)) { won(); return; }
    const s = alike(mem.jars), times = (seen.get(s) || 0) + 1; seen.set(s, times);
    if (!useful(mem.jars) || times >= 3) { ways(); }
    buttons(); save(); hint();
  }
  function ways() { for (const id of ['undo', 'again', 'more']) { const b = $(id); K.nudge(b, false); void b.offsetWidth; K.nudge(b, !b.classList.contains('off')); } }   // nothing useful is left: what can be done breathes
  function hint() { const first = sel < 0 ? 0 : 1 - sel; stage.nudge(mem.level === 1 && phase === 'play' ? first : -1); }
  const offered = (kind) => { try { return L && L.offer ? L.offer(kind) : ''; } catch (e) { return ''; } };
  function badge(b, text, paid) { const i = b.querySelector('i'); i.textContent = text; i.classList.toggle('paid', paid); }
  function buttons() {
    const u = $('undo'), m = $('more'), free = mem.tries >= 2, undo5 = !!offered('undo') || free, jar1 = offered('jar'), none = mem.undos < 1;
    if (none) { badge(u, undo5 ? '+5' : '', true); } else { badge(u, String(mem.undos), false); }
    u.classList.toggle('off', !mem.past.length || (none && !undo5));
    badge(m, !mem.extra && jar1 === 'ad' ? '▶' : '', true); m.classList.toggle('off', !!mem.extra || !(jar1 || free));
  }
  // a help that is paid with a video: the button that says so comes up first. Where there are no videos it is free after two new starts
  function help(kind, words, act) {
    const n = mem.level, go = () => { if (mem.level === n && phase === 'play') { act(); buttons(); save(); } };
    if (O.show($('offer'), kind, T(words), go)) { return; }
    if (mem.tries >= 2) { go(); } else { K.nudge($('again'), false); void $('again').offsetWidth; K.nudge($('again'), true); }
  }
  function undo() {
    if (phase !== 'play' || !mem.past.length) { return; }
    if (mem.undos < 1) { help('undo', 'undos', () => { mem.undos = UNDOS; }); return; }
    mem.undos--; mem.jars = mem.past.pop(); sel = -1; O.hide($('offer'));
    stage.back(mem.jars, mem.covered); unpaint(); Sound.put(); buttons(); save(); hint();
  }
  function again() {
    if (phase !== 'play') { return; }
    O.hide($('offer'));
    if (!mem.past.length) { return; }
    const extra = mem.jars.length - lv.jars.length;
    mem.jars = lv.jars.map((j) => [...j]); for (let i = 0; i < extra; i++) { mem.jars.push([]); }
    mem.past = []; mem.tries++; seen = new Map(); sel = -1;
    stage.back(mem.jars, mem.covered); unpaint(); Sound.put(); buttons(); save(); hint();
  }
  function jar() {
    if (phase !== 'play' || mem.extra) { return; }
    help('jar', 'jar', () => {
      stage.flush(); mem.extra = true; mem.jars.push([]); mem.covered.push(0); for (const p of mem.past) { p.push([]); }
      size(); stage.join(mem.jars); seen = new Map(); Sound.put(); see();
    });
  }

  // ---------------- won ----------------
  let pay = 0, over = false;   // over = with this level the street is finished
  function won() {   // kept at once: leaving during the picture loses nothing
    phase = 'ending'; over = r === ROWS - 1; pay = 0; O.hide($('offer')); stage.nudge(-1);
    const n = mem.level; Object.keys(mem).forEach((x) => delete mem[x]); Object.assign(mem, { level: n + 1, jars: null });
    try { if (L && L.coins) { pay = Number(L.coins(PAY)) || 0; if (over) { pay += Number(L.coins(PAY_STREET)) || 0; } } } catch (e) { pay = 0; }
    K.mark('paint', { best: n }); mem.left = S.left(Math.floor(n / ROWS), n + 1); save(true);
  }
  function check() { if (phase === 'ending' && !going.length && stage.idle() && ST.rows[r].on.size === lv.colours.length) { party(); } }
  function party() {
    if (over && pay) { view.foot -= 52; }   // room for one more button
    phase = 'won'; sfx('win'); buzz('success'); crowd();
    $('city').textContent = ST.s.names[I]; $('work').inert = true;
    $('spark').style.top = Math.round(view.base - 40) + 'px'; K.party($('spark'));
    const wait = still ? 1 : 420;
    R.add({ kind: 'camera', ms: wait, step() {}, end() { $('work').classList.add('down'); $('city').classList.add('on'); if (still) { keep(); view.t = 1; see(); requestAnimationFrame(cross); foot(); return; } camera(0, 1, 860, foot); } });
  }
  function foot() {
    if (phase !== 'won' || !$('after').hidden) { return; }
    $('after').hidden = false; $('won').textContent = pay ? '+' + pay : ''; $('left').textContent = over ? '' : houses(mem.left);
    $('go').textContent = T('next', mem.level); K.pop($('go')); O.done();
    if (over && pay) { O.twice($('twice'), (n) => { $('won').textContent = '+' + (pay + n); K.pop($('won')); }); }
  }
  function on() { if (phase !== 'won') { return; } phase = 'away'; sfx('tap'); O.next(() => { R.flush('camera'); R.flush('crowd'); open(over ? 'new' : 'on'); }); }
  function hurry() {   // a tap on the picture goes straight on
    if (phase === 'ending') { for (let i = 0; i < 6 && phase === 'ending'; i++) { stage.flush(); R.flush('brush'); } }
    if (phase === 'won' && $('after').hidden) { $('work').classList.add('down'); $('city').classList.add('on'); R.flush('camera'); foot(); }
  }

  // ---------------- the fingers ----------------
  let hold = null;   // { id, i, x, y, far, down }
  const cv = $('cv');
  cv.addEventListener('pointerdown', (e) => {
    touched = performance.now();
    if (phase !== 'play') { if (phase === 'ending') { hurry(); } return; }
    const i = stage.hit(e.clientX, e.clientY);
    if (i < 0) { if (sel >= 0) { choose(-1); Sound.put(); hint(); } return; }
    const took = tap(i);
    if (phase === 'play' && sel === i) { hold = { id: e.pointerId, i, x: e.clientX, y: e.clientY, far: false, down: !took }; try { cv.setPointerCapture(e.pointerId); } catch (_) { /* the finger already left */ } }
  });
  cv.addEventListener('pointermove', (e) => {
    if (!hold || e.pointerId !== hold.id || sel !== hold.i) { return; }
    const dx = e.clientX - hold.x, dy = e.clientY - hold.y;
    if (!hold.far && Math.hypot(dx, dy) < 14) { return; }
    hold.far = true; stage.drag(hold.i, dx, dy);
  });
  function lift(e) {
    if (!hold || e.pointerId !== hold.id) { return; }
    const h = hold; hold = null;
    if (sel !== h.i) { return; }
    if (h.far) {
      const i = e.type === 'pointerup' ? stage.hit(e.clientX, e.clientY + stage.jar.h * 0.1) : -1; stage.pots[h.i].held = false;
      if (i >= 0 && i !== h.i && V.can(mem.jars, h.i, i)) { pour(h.i, i); } else { choose(-1); stage.drop(h.i); Sound.put(); hint(); }
    } else if (h.down) { choose(-1); Sound.put(); hint(); }
  }
  cv.addEventListener('pointerup', lift); cv.addEventListener('pointercancel', lift);
  street.addEventListener('pointerdown', () => { if (phase === 'won') { if ($('after').hidden) { hurry(); } else { on(); } } });

  // ---------------- the way in and out ----------------
  function out() { if (window.PaintAlbum.back()) { return; } if (L && L.close) { L.close(); } else { history.back(); } }
  window.goBack = out;   // Android back (game/ui.js)
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); out(); } });
  function mine() {
    const n = mem.level, done = Math.floor((n - 1) / ROWS);
    sfx('tap'); window.PaintAlbum.open({ streets: done, painted: (n - 1) % ROWS, left: S.left(done, n), title: T('mine'), name: (i) => S.of(i).names[I], line: houses, closed() { S.forget([k, k + 1]); see(); } });
  }
  document.documentElement.lang = ['es', 'en', 'pt'][I]; document.title = T('name');
  for (const [id, w, f] of [['close', 'close', out], ['back', 'close', out], ['mine', 'mine', mine], ['undo', 'undo', undo], ['again', 'again', again], ['more', 'more', jar]]) { $(id).setAttribute('aria-label', T(w)); $(id).addEventListener('click', f); }
  cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', T('name'));
  $('go').addEventListener('click', on);
  Sound.init(muted);
  stage.init(cv, $('bench'), $('rest'), { buzz, shut: paintHouse, landed: check });
  let turned = 0;
  window.addEventListener('resize', () => { cancelAnimationFrame(turned); turned = requestAnimationFrame(() => { if (phase === 'play') { size(); } else { const { t } = view; stage.flush(); if (mem.jars) { size(); } view.t = t; } see(); }); });
  open('');
  window.PaintGame = { get mem() { return mem; }, get phase() { return phase; }, get level() { return lv; }, get still() { return stage.idle() && !R.busy(); }, tap, stage, view, ends: hurry };   // for the tests
}());
