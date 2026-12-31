// 1.5.1 nightly: today's game. Picks the day, shows it once by playing two moves, then hands it over. At midnight it is gone.
(function (root) {
  'use strict';
  const O = root.LabOffer, K = root.LabKit, E = root.NightlyEngine, D = root.NightlyDraw, $ = (id) => document.getElementById(id), KEY = 'tz-nightly', PAY = [10, 15, 25], BACK = 3;
  let lab = null;
  try { lab = root.parent !== root && root.parent.TzLab ? root.parent.TzLab : null; } catch (_) { lab = null; }   // another origin: play alone
  const T = root.NightlyWords(lab ? lab.lang : navigator.language), sfx = (n) => { if (lab && lab.sfx) { lab.sfx(n); } };
  const pad = (n) => String(n).padStart(2, '0'), dayKey = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const asked = lab ? null : new URLSearchParams(location.search).get('day');   // opened on its own: any day can be looked at
  const today = () => asked || dayKey(new Date());

  // the record: today's best (with its moves until the server has them), the half-played game, and which marks were paid on which day
  let mem = null;   // also in memory: with a blocked store a mark must still be paid only once
  function load() {
    if (!mem) { try { mem = JSON.parse(localStorage.getItem(KEY)); } catch (_) { /* blocked or unreadable: starts empty */ } }
    if (!mem || typeof mem !== 'object') { mem = {}; }
    if (!mem.paid || typeof mem.paid !== 'object') { mem.paid = {}; }   // an older record kept a number here
    return mem;
  }
  function save(m) { mem = m; try { localStorage.setItem(KEY, JSON.stringify(m)); } catch (_) { /* a full or blocked store: memory only */ } }
  function mine() {   // the same date with other rules (new days arrived) is another game: only the paid marks stay
    const m = load();
    return m.day === day.key && m.id === day.id ? m : { day: day.key, id: day.id, best: 0, had: 0, won: 0, top: [], sent: false, moves: [], seen: false, paid: m.paid, more: m.more };
  }

  let day, G, seed, s, board, log, stale = false, busy = false, demo = false, grab = null, picked = -1, timer = 0, over = false, run = 0, undone = false, lit = 0, said = 0, armed = 0, hold = 0, note = 0;

  const dayNo = (key, from) => Math.round((Date.parse(key) - Date.parse(from)) / 864e5);
  function pickDay(key) {   // this app's own days, then the ones the server sent; past both, an old one comes back (and is not ranked)
    const L = root.NIGHTLY, i = dayNo(key, L.from), n = L.days.length, more = load().more, j = more ? dayNo(key, more.from) : -1;
    if (L.days[i]) { return L.days[i]; }
    return more && more.days[j] ? more.days[j] : { ...L.days[((i % n) + n) % n], old: true };
  }
  function fetchDays(key) {   // near the end of its own days the app asks for the next ones
    const L = root.NIGHTLY, m = load(), have = m.more ? dayNo(m.more.from, L.from) + m.more.days.length : L.days.length;
    if (!lab || !lab.call || dayNo(key, L.from) < Math.max(L.days.length, have) - 5) { return; }
    Promise.resolve().then(() => lab.call('GET', '/v1/lab/nightly/days?since=' + key)).then((r) => {
      if (!r || !Array.isArray(r.days) || !r.days.length || (day.old && s.turn)) { return; }   // never another game under a half-played one
      save({ ...load(), more: { from: r.from, days: r.days } });
      if (day.old && day.key === key && !s.turn) { open(); }
    }).catch(() => { /* offline: tomorrow again */ });
  }

  // ---- rules: up to four pictures; touching one says it ----
  function parts() { const o = [['v', T.v(G)], ['m', T.m(G)]]; if (G.e !== 'clear') { o.push([G.e, T.e(G)]); } for (const w of G.w) { o.push([w, T.w(w)]); } return o; }
  function tell(i) {
    const o = parts(), b = $('rules').children;
    [...b].forEach((button, j) => button.classList.toggle('nt-on', j === i));
    $('say').textContent = o[i] ? o[i][1] : '';
  }
  function rules() {
    const box = $('rules'); box.classList.toggle('nt-many', parts().length > 2);
    box.replaceChildren(...parts().map(([what, text], i) => {
      const b = document.createElement('button'), c = document.createElement('canvas');
      b.type = 'button'; b.setAttribute('aria-label', text); b.append(c); b.addEventListener('click', () => { sfx('tap'); tell(i); });
      D.picture(c, G, seed, what, E.goldOf(G, s)); return b;
    }));
  }

  // ---- numbers ----
  const top = () => day.s[2] * 1.12, reached = (score) => day.s.filter((x) => score >= x).length;
  function numbers(score) {
    const got = reached(score);
    if (got > lit && !demo) { sfx('powerup'); }
    if (got > lit && !demo && s.turn) { K.party($('bar')); }
    lit = got;
    if (score > said && !demo) { K.pop($('score')); }
    said = score;
    $('score').textContent = score; $('goal').textContent = got < day.s.length ? T.ui('of', { n: day.s[got] }) : T.ui('points');
    $('fill').style.transform = 'scaleX(' + Math.min(1, score / top()) + ')';
    [...$('bar').getElementsByTagName('u')].forEach((u, i) => { u.style.left = (day.s[i] / top() * 100) + '%'; u.classList.toggle('nt-on', score >= day.s[i]); });
    $('times').textContent = E.has(G, 'streak') && s.streak ? '×' + Math.min(5, s.streak + 1) : '';
    $('left').textContent = s.left === 1 ? T.ui('move1') : T.ui('moves', { n: s.left });
  }
  function prize() {   // on the wood: the coins today's stars can still give
    const left = PAY.slice(mine().paid[day.key] || 0).reduce((x, y) => x + y, 0);
    $('prize').hidden = !left; $('prize').textContent = String(left);
  }
  function tray() {   // the tiles that come next (drop, push)
    const on = G.v === 'drop' || G.v === 'push', c = $('next');
    $('tray').hidden = !on;
    if (!on) { return; }
    const k = 2, tile = D.skin(G, seed, 44 * k), x = c.getContext('2d');
    c.width = 122 * k; c.height = 46 * k; c.style.width = '122px'; c.style.height = '46px';
    s.q.forEach((v, i) => { const z = (i ? 28 : 44) * k; x.globalAlpha = i ? 0.75 : 1; x.drawImage(tile(v), [0, 58, 94][i] * k, (46 * k - z) / 2, z, z); });
  }
  function view() { return { gold: E.goldOf(G, s) }; }

  // ---- which cells a move touches (shown under the finger) ----
  const LINE = [0, 1, 2, 3, 4, 5, 6, 7];
  const CELLS = {
    pop: (a) => E.flood(s.b, G.n, a, new Uint8Array(s.b.length)), paint: (a) => E.crossAt(G, a), pick: (a) => [a], drop: (a) => [a],
    turn: (a) => [a, a + 1, a + G.n, a + G.n + 1], swap: (a, d) => [a, a + (d ? G.n : 1)], skate: (a, d) => [a, E.glide(G, s.b, a, d)],
    slide: (a, d) => LINE.slice(0, G.n).map((j) => E.along(G.n, a, d, j)), push: (a, d) => LINE.slice(0, G.n).map((j) => E.along(G.n, a, d, j)),
  };
  const cells = (mv) => CELLS[G.v](mv >> 2, mv & 3);
  function mark(mv) {
    let c = mv >= 0 && E.legal(G, s, mv) ? cells(mv) : [];
    if (c.length && E.has(G, 'mirror')) { const o = E.flip(G, mv); if (E.legal(G, s, o)) { c = [...c, ...cells(o)]; } }
    board.marks = c; board.kick();
  }
  function finger(mv) {   // where a hand would press, and where it would drag to
    const a = mv >> 2, d = mv & 3, k = board.cell, mid = (i) => board.xy(i).map((x) => x + k / 2);
    if (G.v === 'turn') { const p = mid(a).map((x) => x + k / 2); return { from: p, to: p }; }
    if (G.v === 'push') { const p = mid(E.along(G.n, a, d, 0)), o = k / 2 + board.rim / 2; return { from: [p[0] - E.DX[d] * o, p[1] - E.DY[d] * o], to: [p[0] - E.DX[d] * o, p[1] - E.DY[d] * o] }; }
    if (G.v === 'slide') { const i = E.along(G.n, a, d, Math.trunc(G.n / 2) - 1), p = mid(i); return { from: p, to: [p[0] + E.DX[d] * k, p[1] + E.DY[d] * k] }; }
    const p = mid(a);
    return { from: p, to: G.v === 'swap' || G.v === 'skate' ? [p[0] + E.DX[d] * k, p[1] + E.DY[d] * k] : p };
  }
  function pointAt(mv) { board.hand = mv < 0 ? null : { ...finger(mv), t: performance.now() }; mark(mv); }

  // ---- a move ----
  function fire(mv, then) {
    const rec = { frames: [], hits: [] }, id = run;
    busy = true; picked = -1; board.hand = null; board.marks = []; board.ghost = [];
    const before = s.score, got = E.play(G, s, mv, rec);
    let shown = before;
    board.onframe = (f) => {
      if (f.why === 'hand') { sfx('place'); }
      for (const h of f.hits) { shown += h.pts; sfx(h.chain > 1 ? 'powerup' : 'clear'); }
      if (f.hits.length && !demo) { numbers(shown); }
    };
    board.run(rec.frames, () => { if (id === run) { settled(got, then); } });
  }
  function settled(got, then) {
    busy = false; if (stale) { setBoard(); }
    board.view = view(); board.floor = s.g; board.ghost = E.has(G, 'echo') && s.last >= 0 ? cells(s.last) : [];
    if (!demo) { numbers(s.score); bank(); }
    tray();
    if (E.has(G, 'gold') || !got) { const i = parts().findIndex((x) => x[0] === 'gold'); if (i >= 0) { D.picture($('rules').children[i].firstChild, G, seed, 'gold', E.goldOf(G, s)); } }
    board.kick();
    if (then) { then(); } else if (!E.moves(G, s).length) { finish(); }
  }
  function bank() {   // after every move: a mark is paid when it is reached, whatever happens to the game later
    if (demo || !s.turn) { return; }
    const m = mine();
    if (s.score > m.best) { m.best = s.score; m.top = day.old ? [] : [...log]; m.sent = false; }
    const was = { ...m.paid }, due = lab && lab.coins ? owed(m) : 0;
    save(m);
    if (!due) { return; }
    let real;
    try { real = lab.coins(due); } catch (_) { m.paid = was; save(m); return; }   // the game could not pay: still owed, the next move tries again
    m.won += Number.isFinite(real) ? real : due; save(m);   // it may answer with less
    K.fly($('bar'), $('prize')); prize();
  }
  function owed(m) {   // by day, so turning the phone's date back and forth pays nothing twice
    const days = Object.keys(m.paid).sort((a, b) => (a < b ? -1 : 1)), had = m.paid[day.key] || 0, now = reached(s.score);
    if (now <= had || (!had && days.length >= 60 && day.key < days[0])) { return 0; }
    m.paid[day.key] = now;
    if (!had && days.length >= 60) { delete m.paid[days[0]]; }
    return PAY.slice(had, now).reduce((x, y) => x + y, 0);
  }
  function best() {   // the move that pays most right now, for the hint
    let b = 0, m = -1;
    for (const mv of E.moves(G, s)) { const c = E.copy(s); c.r = Math.imul(c.r + 77, 1); const p = E.play(G, c, mv); if (p > b) { b = p; m = mv; } }
    return m;
  }

  // ---- fingers ----
  const TAP = { pop: 1, pick: 1, paint: 1, drop: 1, turn: 1 };
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  function spot(e) { const r = $('cv').getBoundingClientRect(); return [(e.clientX - r.left - board.rim) / board.cell, (e.clientY - r.top - board.rim) / board.cell]; }
  function tapMove(x, y) {
    if (G.v === 'turn') { return (clamp(Math.round(y) - 1, 0, G.n - 2) * G.n + clamp(Math.round(x) - 1, 0, G.n - 2)) * 4; }
    if (x < 0 || y < 0 || x >= G.n || y >= G.n) { return -1; }
    return (Math.trunc(y) * G.n + Math.trunc(x)) * 4;
  }
  function edgeMove(x, y) {
    const n = G.n, out = [[-x, 0, y], [-y, 1, x], [x - n, 2, y], [y - n, 3, x]].sort((a, b) => b[0] - a[0])[0];
    return out[0] > -0.02 && out[2] >= 0 && out[2] < n ? Math.trunc(out[2]) * 4 + out[1] : -1;
  }
  function heading(dx, dy) {   // 0 right, 1 down, 2 left, 3 up
    if (Math.abs(dx) > Math.abs(dy)) { return dx > 0 ? 0 : 2; }
    return dy > 0 ? 1 : 3;
  }
  function dragMove(x, y, dx, dy) {
    const d = heading(dx, dy), cx = clamp(Math.trunc(x), 0, G.n - 1), cy = clamp(Math.trunc(y), 0, G.n - 1);
    if (G.v === 'slide' || G.v === 'push') { return (d % 2 ? cx : cy) * 4 + d; }
    const a = cy * G.n + cx;
    if (G.v === 'swap' && d > 1) { const o = a + E.DX[d] + E.DY[d] * G.n; return cx + E.DX[d] < 0 || o < 0 ? -1 : o * 4 + d - 2; }
    return a * 4 + d;
  }
  function tryMove(mv) {
    clearTimeout(timer); board.hand = null;
    if (mv >= 0 && E.legal(G, s, mv)) { log.push(mv); keep(); tell(1); fire(mv); } else { board.marks = []; board.kick(); sfx('nope'); }
  }
  function keep() { save({ ...mine(), seen: true, moves: log }); }   // a phone call or a closed page never loses a game
  const coinsText = (n) => T.ui(n === 1 ? 'coin' : 'coins', { n });
  function secondTap(a) {   // swap also works with two taps
    const d = a - picked, side = Math.trunc(a / G.n) === Math.trunc(picked / G.n);
    let mv = -1;
    if (d === 1 && side) { mv = picked * 4; } else if (d === -1 && side) { mv = a * 4; } else if (d === G.n) { mv = picked * 4 + 1; } else if (d === -G.n) { mv = a * 4 + 1; }
    picked = -1; return mv;
  }
  function down(e) {
    calmDown();
    if (performance.now() < hold) { return; }   // the second tap of a double tap on the button that was here
    if (demo) { play(); return; }
    if (over) { return; }
    if (busy) { board.rush(); }
    if (busy || over) { return; }
    const [x, y] = spot(e);
    clearTimeout(timer); board.hand = null;
    grab = { x, y, id: e.pointerId, edge: G.v === 'push' ? edgeMove(x, y) : -1 };
    try { $('cv').setPointerCapture(e.pointerId); } catch (_) { /* a pointer that already ended */ }
    if (TAP[G.v]) { mark(tapMove(x, y)); } else if (grab.edge >= 0) { mark(grab.edge); } else if (G.v === 'swap' || G.v === 'skate') { const i = tapMove(x, y) >> 2; board.marks = i >= 0 && (s.b[i] & 15) ? [i] : []; board.kick(); }
  }
  function move(e) {
    if (!grab || e.pointerId !== grab.id) { return; }
    const [x, y] = spot(e), dx = x - grab.x, dy = y - grab.y;
    if (TAP[G.v]) { mark(tapMove(x, y)); return; }
    if (grab.edge >= 0) {   // from an arrow into the board: the tile goes in; sideways or out: nothing
      const d = grab.edge & 3, into = dx * E.DX[d] + dy * E.DY[d];
      if (into > 0.38 && into > Math.abs(dx * E.DY[d] + dy * E.DX[d])) { const mv = grab.edge; grab = null; tryMove(mv); }
      return;
    }
    if (Math.max(Math.abs(dx), Math.abs(dy)) > 0.38) { const g = grab; grab = null; tryMove(dragMove(g.x, g.y, dx, dy)); }
  }
  function up(e) {
    if (!grab || e.pointerId !== grab.id) { return; }
    const [x, y] = spot(e), g = grab;
    grab = null;
    if (TAP[G.v]) { tryMove(tapMove(x, y)); return; }
    if (g.edge >= 0) { if (edgeMove(x, y) === g.edge || Math.hypot(x - g.x, y - g.y) < 0.38) { tryMove(g.edge); } else { mark(-1); } return; }
    const i = tapMove(x, y) >> 2;
    if (G.v === 'swap' && i >= 0) { if (picked >= 0 && picked !== i) { tryMove(secondTap(i)); return; } picked = i; board.marks = [i]; board.kick(); return; }
    mark(-1);
  }

  // ---- demo, start, end ----
  function setBoard() {
    const st = $('stage'), box = Math.min(st.clientWidth, st.clientHeight, 460);
    if (board) { board.stop(); }
    stale = false; board = new D.Board($('cv'), G, seed, box); board.show(s, view());
  }
  function watch() {   // real moves on another board; every rule is said, the odd one while its move is being played
    demo = true; run++; hold = performance.now() + 400; s = E.start(G, day.d[0]); setBoard(); tray(); numbers(0); prize();
    $('watch').textContent = T.ui('watch'); $('watch').classList.add('nt-on');
    const list = day.d[1], id = run, said = parts().length;
    let i = 0, told = 0;
    const say = () => { if (told < said) { tell(told++); } };
    const step = () => {
      if (id !== run) { return; }
      if (i >= list.length) {
        const more = told < said;
        say(); timer = setTimeout(more ? step : play, more ? 1500 : 700); return;
      }
      const mv = list[i], after = () => { i++; timer = setTimeout(step, 750); };
      say(); pointAt(mv);
      timer = setTimeout(() => {
        if (id !== run) { return; }
        if (i === 0 || said - told >= list.length - i) { say(); }
        fire(mv, after);
      }, 1250);
    };
    timer = setTimeout(step, 350);
  }
  function play(back) {   // back: the moves of a game that was left half way
    if (!back) { undone = false; }
    clearTimeout(timer); calmDown(); run++; hold = performance.now() + 400; demo = false; over = false; busy = false; grab = null; picked = -1; log = [];
    s = E.start(G, seed);
    for (const mv of back || []) { if (!E.legal(G, s, mv)) { break; } E.play(G, s, mv); log.push(mv); }
    lit = reached(s.score);
    setBoard(); rules(); tray(); numbers(s.score); tell(0); prize();
    if (E.has(G, 'echo') && s.last >= 0) { board.ghost = cells(s.last); }
    $('end').hidden = true;
    const m = mine(), w = $('watch');
    if (!log.length) { m.had = m.best; }   // what this game has to beat
    save({ ...m, seen: true, moves: log }); bank();
    if (!E.moves(G, s).length) { finish(); return; }
    clearTimeout(note);   // started over at once: the older note must not hide this one early
    w.textContent = T.ui('yours'); w.classList.add('nt-on'); note = setTimeout(() => { if (!demo) { w.classList.remove('nt-on'); } }, 1100);
    timer = setTimeout(() => { if (!demo && !busy && !s.turn) { pointAt(best()); } }, m.best ? 9000 : 1600);
  }
  function finish() {
    over = true;
    const m = mine(), had = m.had, marks = reached(s.score), won = m.won;   // won: since the last end card, so a restarted game's coins show too
    save({ ...m, seen: true, moves: [], won: 0 });
    $('won').textContent = coinsText(won); $('won').hidden = !won;
    K.mark('nightly', {}); $('ribbon').textContent = marks ? K.praise(['es', 'en', 'pt'].indexOf(T.lang)) : '';
    $('stars').replaceChildren(...day.s.map((x) => { const i = document.createElement('i'); i.className = s.score >= x ? 'on' : ''; return i; }));
    K.count($('total'), s.score); $('unit').textContent = T.ui('points');
    const beaten = s.score > had ? T.ui('record') : T.ui('best', { n: m.best });
    $('best').textContent = had ? beaten : ''; $('best').classList.toggle('lab-new', had > 0 && s.score > had);   // the first game of the day has nothing to be compared with
    $('crowd').textContent = ''; $('replay').textContent = today() === day.key ? T.ui('again') : T.ui('next'); $('gone').textContent = today() === day.key ? T.ui('tomorrow') : '';
    sfx(marks ? 'win' : 'fail');
    const id = run;
    O.done(); O.twice($('twice'), (n) => { $('won').textContent = coinsText(won + n); $('won').hidden = false; });
    // the last moves again: what starting over and repeating the first ones would give, so the ranking stays fair. Once a game
    const can = !undone && log.length > BACK && today() === day.key && O.show($('undo'), 'undo', T.ui('undo', { n: BACK }), () => {
      if (id !== run || !over || day.key !== today()) { return; }
      undone = true; play(log.slice(0, -BACK));
    });
    if (!can) { O.hide($('undo')); }
    setTimeout(() => { if (id === run) { $('end').hidden = false; if (marks) { K.party($('ribbon')); } } }, 550);
    send(id);
  }
  // the best game's moves go to the server, which plays them again and answers the real place among today's players. After every game,
  // so the place is fresh; when it fails, again on the next opening
  function send(id) {
    const m = load(), { day: d, best: b, top: moves } = m;
    if (!lab || !lab.call || !moves || !moves.length) { return; }
    Promise.resolve().then(() => lab.call('POST', '/v1/lab/nightly', { game: 'teselo', day: d, moves })).then((r) => {
      if (!r || !r.ok) { return; }
      const now = load();
      if (now.day === d && now.best === b) { save({ ...now, sent: true }); }
      if (id === run && d === day.key && r.n > 1) { $('crowd').textContent = T.ui('crowd', { r: r.rank, n: r.n }); }
    }).catch(() => { /* offline: the next opening tries again */ });
  }
  const resend = () => { if (!load().sent) { send(-1); } };

  // ---- starting over asks for a second tap when there is something to lose ----
  function calmDown() {
    if (!armed) { return; }
    clearTimeout(armed); armed = 0; $('again').classList.remove('sure');
    if ($('say').textContent === T.ui('sure')) { tell(1); }
  }
  function restart() {
    if (!armed && !demo && !over && s.turn) {
      sfx('tap'); tell(-1); $('say').textContent = T.ui('sure'); $('again').classList.add('sure'); armed = setTimeout(calmDown, 2500); return;
    }
    calmDown(); sfx('tap'); bank(); resend();
    if (day.key === today()) { play(); } else { open(); }
  }
  function open() {
    const key = today(), d = pickDay(key);
    clearTimeout(timer); undone = false; busy = false; grab = null; $('end').hidden = true;
    resend();   // the last best, if the server never got it (yesterday's still counts)
    day = { ...d, key, id: JSON.stringify(d.g) }; G = d.g; seed = G.seed; s = E.start(G, seed);
    let own = '';
    try { own = root.parent.GamekitLang.own(); } catch (e) { own = ''; }   // opened alone
    $('date').textContent = new Date(key + 'T12:00:00').toLocaleDateString(own || T.lang, { day: 'numeric', month: 'long' });
    rules(); tray(); fetchDays(key);
    const m = mine();
    if (m.seen) { play(m.moves); } else { watch(); }
  }
  const cv = $('cv');
  cv.addEventListener('pointerdown', down); cv.addEventListener('pointermove', move); cv.addEventListener('pointerup', up);
  cv.addEventListener('pointercancel', () => { grab = null; if (board) { mark(-1); } });
  $('again').addEventListener('click', restart);
  $('replay').addEventListener('click', () => { sfx('tap'); O.next(() => { if (day.key === today()) { play(); } else { open(); } }); });
  $('close').hidden = !lab || !lab.close;   // opened on its own there is nowhere to go back to
  $('close').addEventListener('click', () => { bank(); resend(); lab.close(); });
  $('close').setAttribute('aria-label', T.ui('close')); $('again').setAttribute('aria-label', T.ui('again')); document.documentElement.lang = T.lang;
  addEventListener('pagehide', bank);   // closed while the last move was still being drawn
  addEventListener('resize', () => { if (busy) { stale = true; } else if (board) { setBoard(); } });
  // back on another day with nothing half played: the new day's game. A game that was begun stays
  document.addEventListener('visibilitychange', () => { if (!document.hidden && day.key !== today() && (demo || over || !s.turn)) { open(); } });
  setInterval(() => { if (!$('end').hidden && day.key !== today()) { $('replay').textContent = T.ui('next'); $('gone').textContent = ''; } }, 3e4);
  root.NightlyGame = { get state() { return { G, s, log, demo, busy, over, day, board }; }, finger, best };
  open();
})(window);
