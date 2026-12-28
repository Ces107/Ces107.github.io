/* Teselo 1.9.0 L9 F2 «Two phones, one street»: all that is seen. The same file in the app (game/duo-door.js opens it) and in the guest's page
 * (tools/web_city/dos.html, cesio.es/teselo/dos/), where nothing is installed. Rules: duo-rules.js. Thread and agreement: duo-table.js. Server: gamekit-api app/duo.py.
 *   TzDuo.open(o) -> d     o = {
 *     el         where it goes (it fills it)            lang, url (wss://...), art: the folder of the painted pictures ('mundo/' | 'app/')
 *     id, key    of a room: an id alone = a guest who has scanned it; both = a phone that comes back. Neither = a new room
 *     won        boards this phone has won (where a new room begins)         look()  its street, for the other one ([] = the street of nobody)
 *     hq         { lines, moves } in percent (HQ live.duo)                    face    0..5
 *     cue(name, a), buzz(kind)   sound and touch          track(k)            open | in | won | lost | pass | alone | share | store | away
 *     share(url) -> promise       link(id) -> url         store() -> { href, tap } for «Build my street» (the page only)
 *     prize(seed)                 a game has been won: the app raises the house in the player's street and answers with the line to show, or ''
 *     between() -> promise        what goes between two games (the host's ads)     close()  it has been closed
 *     awake(on)                   the screen must not go dark (native); without it the browser's own way }
 *   TzDuo.kept(id) -> { id, key, side, at, ... } a room this phone was in and can go back to, or null       TzDuo.forget()
 * Everything a finger can do waits for nobody: a play is on the board at once, and the other phone hears of it. */
(function (root) {
  'use strict';
  const R = root.TzDuoRules, N = R && R.N, KEY = 'tz_duo', GRACE = 60, WHO = ['marta', 'julian', 'wei', 'fatima', 'ramon', 'lucia'];
  const doc = root.document;
  const read = () => { try { return JSON.parse(root.localStorage.getItem(KEY) || 'null'); } catch (e) { return null; } };
  const write = (v) => { try { if (v) root.localStorage.setItem(KEY, JSON.stringify(v)); else root.localStorage.removeItem(KEY); } catch (e) { /* a phone that keeps nothing: it cannot come back */ } };
  function kept(id) {
    const k = read();
    return k && /^[2-9A-HJKMNP-Z]{10}$/.test(k.id) && typeof k.key === 'string' && k.until * 1000 > Date.now() + 20000 && (!id || k.id === id) ? k : null;
  }

  function open(o) {
    const E = root.TzEnds, lang = o.lang === 'es' || o.lang === 'pt' ? o.lang : 'en', T = (es, en, pt) => { if (lang === 'pt') return pt; return lang === 'es' ? es : en; };
    const still = !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches), cue = o.cue || (() => null), buzz = o.buzz || (() => null), track = o.track || (() => null);
    const el = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
    const button = (cls, text, fn) => { const b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', () => { cue('tap'); fn(b); }); return b; };
    const rand = () => { const a = new Uint32Array(1); root.crypto.getRandomValues(a); return a[0]; };
    const face = (n) => { const i = el('img', 'du-face'); i.alt = ''; i.draggable = false; i.src = o.art + 'art/street/nb-' + WHO[n % 6] + '.webp'; return i; };

    const W = el('div', 'du' + (still ? ' du-still' : '')), street = el('div', 'du-street'), hud = el('div', 'du-hud'), edge = el('div', 'du-edge'), stage = el('div', 'du-stage'), over = el('div', 'du-over'), card = el('div', 'du-card'), note = el('div', 'du-note'), beam = el('div', 'du-beam');
    W.setAttribute('role', 'dialog'); W.setAttribute('aria-label', T('Jugar los dos, ahora', 'Play together, right now', 'Jogar a dois, agora')); W.tabIndex = -1;
    card.hidden = note.hidden = hud.hidden = edge.hidden = true;
    W.append(street, stage, edge, hud, over, beam, note, card);
    o.el.append(W);

    let X = null, B = null, scene = null, board = null, side = o.id ? 1 : 0, mine = Number.isInteger(o.face) ? o.face : -1, theirs = -1, look = null, won = o.won || 0, b = 0, dead = false;
    let here = false, met = false, off = 0, offAt = 0, tick = 0, phase = 'door', passes = 0, moved = 0, taught = false, finals = 0, asked = 0, rows = [], lamp = null, awakeOn = false, chosen = false, joined = null;
    const now = () => (X && X.until ? X.now() : root.performance.now()), inner = () => (side === 0 ? 1 : -1);
    const later = (fn, ms) => E.after(null, () => { if (!dead) fn(); }, 'duo', ms);

    // ================ the street behind ================
    const hudEnd = () => (hud.hidden ? 0 : hud.getBoundingClientRect().bottom - W.getBoundingClientRect().top);
    function streets() {
      W.classList.toggle('du-side1', side === 1);
      if (scene) scene.stop();
      scene = root.TzDuoScene.mount(street, { side, now, slow: () => (X ? X.slow : 0), still, top: () => (W.classList.contains('du-end') ? 12 : hudEnd()) });
      if (look) scene.look(look);
    }
    function fit() {   // the boards stand on the bottom of the screen, the street has what is left over them
      if (dead) return;
      if (board && phase !== 'end') board.resize();
      const h = W.clientHeight;
      const over2 = phase === 'play' && board ? stage : card.hidden ? null : card, top = over2 ? over2.getBoundingClientRect().top - W.getBoundingClientRect().top : h;
      street.style.height = Math.round(top > 90 ? top + (over2 === card ? 34 : 14) : h) + 'px';
      if (scene) scene.size();
      place();
    }

    // ================ what is said, over everything, and goes away by itself ================
    let noteEnd = null;
    function say(text, ms, who, at) {
      if (noteEnd) noteEnd();
      note.replaceChildren(...(who === undefined ? [] : [face(who)]), el('span', '', text));
      note.className = 'du-note' + (at ? ' du-at ' + (side === 0 ? 'du-r' : 'du-l') : '');
      note.style.top = at ? Math.round(at) + 'px' : '';
      note.hidden = false;
      noteEnd = E.after(null, () => { noteEnd = null; note.hidden = true; }, 'duo', ms);
    }
    const hush = () => { if (noteEnd) { noteEnd(); noteEnd = null; } note.hidden = true; };

    // ================ the goal of both and the moves of both ================
    const H = { have: el('b', 'du-have'), of: el('span', 'du-of'), left: el('b', 'du-left'), bar: el('i', 'du-bar'), fill: el('i', 'du-fill'), me: el('span', 'du-me'), them: el('span', 'du-them') };
    (function () {
      const x = button('du-x', '', () => leave()), a = el('div', 'du-goal'), g = el('div', 'du-g'), m = el('div', 'du-m'), f = el('div', 'du-two');
      x.setAttribute('aria-label', T('Salir', 'Leave', 'Sair'));
      H.bar.append(H.fill);
      g.append(H.have, H.of); m.append(H.bar, H.left);
      a.append(g, m); f.append(H.me, H.them);
      hud.append(x, a, f);
    })();
    let shown = -1;
    function tell() {
      const G = B && B.game;
      if (!G) return;
      const n = Math.min(G.lines, G.goal);
      H.have.textContent = n + '/' + G.goal;
      H.of.textContent = T('filas y columnas', 'rows and columns', 'linhas e colunas');
      H.left.textContent = T(G.left === 1 ? '1 movimiento' : G.left + ' movimientos', G.left === 1 ? '1 move' : G.left + ' moves', G.left === 1 ? '1 jogada' : G.left + ' jogadas');
      H.fill.style.transform = 'scaleX(' + Math.max(0, Math.min(1, G.left / G.m)) + ')';
      H.bar.classList.toggle('du-few', G.left <= 5);
      if (shown >= 0 && n > shown && H.have.animate && !still) H.have.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.22)' }, { transform: 'scale(1)' }], { duration: 320, easing: 'ease-out' });
      shown = n;
      const w = !!G.sides[1 - side].tray[3];   // is there one of mine on their side still: the edge is a wall
      edge.classList.toggle('du-wall', w);
    }
    function people() {
      H.me.replaceChildren(face(Math.max(0, mine))); H.them.replaceChildren(face(theirs < 0 ? (Math.max(0, mine) + 1) % 6 : theirs));
      H.them.classList.toggle('du-gone', !here);
      if (lamp) lamp.replaceChildren(face(theirs < 0 ? (Math.max(0, mine) + 1) % 6 : theirs));
    }

    // ================ the board: the painter is the one of the page of a lost level (ask-board.js) ================
    // the piece that comes from the other phone waits on the side of the other phone: on the right one, the first place
    const real = (i) => (side === 0 ? i : (i + 3) % 4), seen = (i) => (side === 0 ? i : (i + 1) % 4);
    let holding = 0;   // a piece on its way in: its place is not painted yet
    function view() {
      const v = B.view();
      return { get board() { return v.board; }, get tray() { const t = v.tray, l = [0, 1, 2, 3].map((i) => t[real(i)] || null); if (holding) l[seen(3)] = null; return l; }, canPlace: (c, r, q) => v.canPlace(c, r, q), place: (i, r, c) => v.place(real(i), r, c) };
    }
    function boards() {
      if (!board) {
        board = root.TzAskBoard.mount(stage, { game: view(), slots: 4, reduced: still,
          height: () => W.clientHeight - Math.max(96, hudEnd() + 44) - bottom(),
          off: (i, d) => d === inner() && real(i) !== 3 && !!B.game && B.game.can(side).pass,
          onDrag: (i) => { edge.classList.toggle('du-open', i >= 0 && real(i) !== 3 && B.game.can(side).pass); },
          onOut: (i) => push(i),
          onBad: () => buzz('bad') });
        lamp = el('span', 'du-lamp'); stage.append(lamp);
      } else board.set(view());
      people(); fit();
    }
    const bottom = () => Number.parseFloat(root.getComputedStyle(W).paddingBottom) || 0;
    function place() {
      if (!board || !lamp) return;
      const s = board.slot(seen(3)), z = stage.getBoundingClientRect();
      lamp.style.transform = 'translate(' + (s.x - z.left + s.w / 2) + 'px,' + (s.y - z.top + s.h / 2) + 'px)';
      lamp.hidden = !!(B.game && B.game.sides[side].tray[3]);
    }
    function push(i) {
      const p = B.game.sides[side].tray[real(i)], out = p ? B.pass(real(i)) : null;
      if (!out) { buzz('bad'); return false; }
      passes++; taught = true; keepTaught(); track('pass');
      return true;
    }
    // it goes in from the edge to its place, in 220 ms
    function comes(p) {
      const at = board.slot(seen(3)), z = W.getBoundingClientRect(), ms = still ? 0 : 220, c = el('canvas', 'du-fly'), k = Math.min(3, root.devicePixelRatio || 1);
      cue('place', 5); buzz('land');
      if (!ms || !c.animate) { board.draw(); place(); return; }
      holding = 1; board.draw(); place(); lamp.hidden = true;
      c.width = at.w * k; c.height = at.h * k; c.style.width = at.w + 'px'; c.style.height = at.h + 'px'; c.style.left = (at.x - z.left) + 'px'; c.style.top = (at.y - z.top) + 'px';
      const g = c.getContext('2d'); g.scale(k, k);
      root.TzAskBoard.piece(g, p, at.w / 2, at.h / 2 - 2, at.w, at.h, k);
      W.append(c);
      const far = inner() * (at.w + 60);
      E.after(c.animate([{ transform: 'translateX(' + far + 'px) scale(1.25)' }, { transform: 'none' }], { duration: ms, easing: 'cubic-bezier(.2,.8,.3,1)' }), () => { c.remove(); holding = 0; if (!dead && board) { board.draw(); place(); } }, 'duo');
    }

    // ================ a line across, and the chance of one ================
    // a row the other one has just cleared is lit at my edge for as long as it can still be joined: nobody has to be told
    function echo(rs) {
      if (still && !rs.length) return;
      rs.forEach((r) => {
        const c = board.cell(r, side === 0 ? N - 1 : 0), z = W.getBoundingClientRect(), i = el('i', 'du-echo');
        i.style.top = (c.y - z.top - c.w / 2) + 'px'; i.style.height = c.w + 'px';
        W.append(i); rows.push(i);
        const gone = () => { i.remove(); rows = rows.filter((x) => x !== i); };
        if (i.animate) E.after(i.animate([{ opacity: 1 }, { opacity: 1, offset: 0.7 }, { opacity: 0 }], { duration: R.CROSS_MS, easing: 'linear' }), gone, 'duo'); else later(gone, R.CROSS_MS);
      });
    }
    function cross(list, w) {
      if (!list.length || !board) return;
      const t0 = w + Math.max(350, Math.min(900, X.slow * 3)), z = W.getBoundingClientRect();
      later(() => {
        cue('unlock'); buzz('win');
        list.forEach((r) => {
          const c = board.cell(r, 0), i = el('i', 'du-light'), wide = W.clientWidth;
          i.style.top = (c.y - z.top - c.w * 0.75) + 'px'; i.style.height = c.w * 1.5 + 'px';
          beam.append(i);
          // from the far end of the left phone to the far end of the right one: 0..2 phones in 900 ms, the same instant at the line between them
          const X0 = (q) => 'translateX(' + (q - side) * wide + 'px)';
          if (i.animate && !still) E.after(i.animate([{ transform: X0(-1), opacity: 1 }, { transform: X0(2.2), opacity: 1 }], { duration: 1150, easing: 'linear' }), () => i.remove(), 'duo');
          else later(() => i.remove(), 900);
        });
        if (++crossed === 2) say(T('¡Fila de lado a lado!', 'A line right across!', 'Linha de ponta a ponta!'), 2200);
      }, Math.max(0, t0 - now()));
    }
    let crossed = 0;

    // ================ one waits for the other ================
    function away(why) {   // 'mine': it is my own line that has fallen
      if (off || phase !== 'play') return;
      off = why === 'mine' ? 2 : 1; offAt = Date.now();
      if (board) board.block(true);
      hush(); if (joined) joined();
      const ring = el('span', 'du-ring'), who = face(theirs < 0 ? 1 : theirs), t = el('b', '', T('Esperando…', 'Waiting…', 'Esperando…'));
      ring.append(who); over.replaceChildren(ring, t); over.className = 'du-over du-in';
      ring.style.setProperty('--left', '1');
      root.clearInterval(tick);
      tick = root.setInterval(() => {
        const s = (Date.now() - offAt) / 1000;
        ring.style.setProperty('--left', String(Math.max(0, 1 - s / GRACE)));
        if (s >= GRACE) alone();
      }, 500);
      track('away');
    }
    function back() {
      if (!off) return;
      off = 0; root.clearInterval(tick);
      over.className = 'du-over'; edge.hidden = phase !== 'play';
      if (board && phase === 'play') board.block(false);
    }
    function alone() {
      back();
      if (phase !== 'play' || !B.game || B.game.ended()) return;
      B.stay(); people(); tell();
      if (B.game.cut) { const n = B.game.goal; edge.hidden = true; say(T('Sigues a solas: ahora bastan ' + n, 'On your own now: ' + n + ' is enough', 'Agora é só você: bastam ' + n), 4200); track('alone'); }
    }

    // ================ the first piece over the edge ================
    const keepTaught = () => { try { root.localStorage.setItem('tz_duo_t', '1'); } catch (e) { /* it is said again another day */ } };
    try { taught = !!root.localStorage.getItem('tz_duo_t'); } catch (e) { taught = false; }
    function teach() {
      const G = B.game;
      if (taught || !G || !here || !G.can(side).pass || !note.hidden) return;
      const A = G.sides[side], O = G.sides[1 - side], can = (S, p) => { for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) if (p.cells.every((q) => r + q[0] < N && c + q[1] < N && S.board[(r + q[0]) * N + c + q[1]] === -1)) return true; return false; };
      const l = [0, 1, 2].filter((i) => A.tray[i] && !A.tray[i].used), stuck = l.find((j) => !can(A, A.tray[j]) && can(O, A.tray[j])), i = stuck === undefined && moved > 3 ? l.find((j) => can(O, A.tray[j])) : stuck;
      if (i === undefined) return;
      taught = true;
      const s = board.slot(seen(i)), z = W.getBoundingClientRect(), h = el('i', 'du-hand'), x = s.x - z.left + s.w / 2, y = s.y - z.top + s.h / 2, to = (side === 0 ? W.clientWidth : 0) - x;
      say(T('Pásame esa pieza', 'Push it over here', 'Passe essa peça para cá'), 5200, theirs < 0 ? 1 : theirs, y - 96);
      h.style.left = x + 'px'; h.style.top = y + 'px'; W.append(h);
      if (h.animate && !still) E.after(h.animate([{ transform: 'none', opacity: 0 }, { transform: 'none', opacity: 1, offset: 0.15 }, { transform: 'translateX(' + to + 'px)', opacity: 1, offset: 0.75 }, { transform: 'translateX(' + to + 'px)', opacity: 0 }], { duration: 1700, iterations: 3, easing: 'ease-in-out' }), () => h.remove(), 'duo', 5100);
      else later(() => h.remove(), 5000);
      edge.classList.add('du-open'); later(() => edge.classList.remove('du-open'), 5200);
    }

    // ================ what happens at the table ================
    function heard(k, x) {
      if (dead) return;
      if (k === 'game') { begin(x); return; }
      if (k === 'mine' || k === 'theirs') {
        const G = B.game, r = x.rows || [];
        if (k === 'mine') { moved++; hush(); cue(r.length || (x.cols || []).length ? 'clear' : 'place', (r.length + (x.cols || []).length) || 3); buzz(r.length ? 'clear' : 'land'); } else if (r.length) { if (!(x.cross || []).length) echo(r); cue('soft'); }
        cross(x.cross || [], x.w);
        tell(); place(); save();
        if (k === 'mine') later(teach, 700);
        if (G && !G.ended()) stuck();
      } else if (k === 'sent') { cue('swoosh'); buzz('land'); tell(); place(); save(); } else if (k === 'came') { comes(x.piece || B.game.sides[side].tray[3]); tell(); save(); later(teach, 900); } else if (k === 'sync') { if (board) board.set(view()); tell(); place(); save(); if (phase === 'end' && !B.game.ended()) resume(); } else if (k === 'back') { arrive(); } else if (k === 'away') { gone(false); } else if (k === 'left') { gone(true); } else if (k === 'face') { theirs = x; if (x === mine && side === 1 && !chosen) { mine = (mine + 1) % 6; X.say({ t: 'face', f: mine }); } people(); } else if (k === 'look') { look = x; if (scene) scene.look(x); } else if (k === 'again') { if (side === 0) next(false); } else if (k === 'old') { bare(T('Actualiza Teselo para jugar los dos', 'Update Teselo to play together', 'Atualize o Teselo para jogar a dois')); } else if (k === 'end') end(x);
    }
    function stuck() {   // nothing of mine fits and nothing can go over: it is the other one's turn
      const c = B.game.can(side);
      if (!c.place && !c.pass && here && note.hidden) say(T('No te cabe nada: espera una pieza', 'Nothing fits: wait for a piece', 'Nada cabe: espere uma peça'), 2600);
    }
    function save() {
      if (!X || !X.key || !X.until) return;
      write({ id: X.id, key: X.key, until: X.until, side, face: mine, theirs, look, won, b, at: Date.now(), st: B && B.game ? B.state() : null, over: phase === 'end' });
    }
    function greet() { X.say({ t: 'face', f: Math.max(0, mine) }); if (side === 0 && look && look.length) X.say({ t: 'look', v: look }); }
    function arrive() {
      const first = !met;
      here = met = true; back(); greet(); people();
      if (side === 0 && !B.game) { b = Math.min(won, first ? 4 : 11); B.start(b, o.hq, rand()); }
      if (first) { cue('unlock'); track('in'); }
      if (phase === 'play' && B.game && !B.game.ended()) board.block(false);
    }
    function gone(bye) {
      here = false; people();
      if (phase === 'play') { if (bye) alone(); else away('theirs'); }
      if (phase === 'end') again();
    }

    // ================ a game begins ================
    function begin(G) {
      phase = 'play'; b = G.b; passes = 0; moved = 0; crossed = 0; holding = 0; finals++; asked = 0; shown = -1;
      rows.forEach((i) => i.remove()); rows = [];
      W.classList.remove('du-end', 'du-door'); W.classList.add('du-on');
      card.hidden = true; hud.hidden = false; edge.hidden = false; stage.hidden = false;
      edge.className = 'du-edge ' + (side === 0 ? 'du-r' : 'du-l');
      hush(); if (scene) scene.clean();
      tell(); boards(); board.block(false); save(); awake(true); people();
      const n = G.goal;
      if (G.spent || G.ended()) return;                       // it comes back to a game that was already going on
      if (finals === 1) { together(n); return; }
      say(T('Completen ' + n + ' filas y columnas entre los dos', 'Fill ' + n + ' rows and columns between you', 'Completem ' + n + ' linhas e colunas a dois'), 2600);
    }
    // the first time: the two phones side by side, light to light. It is over the street: the boards can be played already
    function together(n) {
      const c = el('div', 'du-join'), p = el('div', 'du-pair'), l = el('i'), r = el('i');
      p.append(l, r); c.append(p, el('b', '', T('Junten los dos por la luz', 'Put them side by side, light to light', 'Encoste os dois pela luz')), el('span', '', T('Completen ' + n + ' filas y columnas entre los dos', 'Fill ' + n + ' rows and columns between you', 'Completem ' + n + ' linhas e colunas a dois')));
      W.append(c); joined = () => { joined = null; c.remove(); };
      if (c.animate && !still) c.animate([{ opacity: 0, transform: 'translateY(-14px)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'ease-out' });
      const off2 = () => { if (!c.isConnected) return; if (!c.animate || still) { c.remove(); return; } E.after(c.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 240, fill: 'forwards' }), () => c.remove(), 'duo'); };
      W.addEventListener('pointerdown', () => later(off2, 900), { once: true, capture: true });
      later(off2, 7000);
    }

    // ================ the end of one ================
    function end(how) {
      if (phase === 'end') return;
      const G = B.game, at = Math.max(...G.sides.map((S) => (S.log.length ? R.read(S.log[S.log.length - 1]).w : 0)), now() - 1500) + 1800, my = finals;
      phase = 'end'; back(); hush(); board.block(true); track(how);
      if (joined) joined();
      rows.forEach((i) => i.remove()); rows = [];
      if (side === 0 && how === 'won') won = Math.max(won, G.b + 1);
      save();
      later(() => {
        if (my !== finals) return;
        if (how === 'won') victory(G, at); else fail(G);
      }, how === 'won' ? Math.max(0, at - now()) : 900);
    }
    function victory(G, at) {
      W.classList.add('du-end'); stage.hidden = true; edge.hidden = true; hud.hidden = true;
      street.style.height = Math.max(300, W.clientHeight - 196) + 'px';
      scene.size(); scene.house(G.s, at + 150);
      cue('fanfare'); buzz('win');
      const line = o.prize ? o.prize(G.s, side) : '', store = o.store && side === 1 ? o.store(G.s) : null;
      const h = el('h2', '', G.cut ? T('¡Lo lograste!', 'You did it!', 'Você conseguiu!') : T('¡Ganaron los dos!', 'You both won!', 'Vocês dois ganharam!'));
      const kids = [h];
      if (line) kids.push(el('p', '', line));
      if (store) { const a = el('a', 'du-go', T('Construir mi calle', 'Build my street', 'Construir minha rua')); a.href = store.href; a.addEventListener('click', () => { cue('tap'); store.tap(); }); kids.push(a, button('du-quiet', T('Otra vez', 'Again', 'De novo'), once)); } else kids.push(button('du-go', T('Otra vez', 'Again', 'De novo'), once));
      later(() => { if (phase === 'end') sheet(kids, 'du-low'); }, still ? 200 : 2300);
      if (side === 1 && !still) scene.pan(at + 6200);
    }
    function fail(G) {
      const h = el('h2', '', G.left > 0 ? T('No cabe ninguna pieza', 'No piece fits', 'Nenhuma peça cabe') : T('No quedan movimientos', 'No moves left', 'Não restam jogadas')), l = G.goal - G.lines;
      cue('lose');
      sheet([h, el('p', '', T(l === 1 ? 'Faltaba 1 línea' : 'Faltaban ' + l + ' líneas', l === 1 ? '1 line to go' : l + ' lines to go', l === 1 ? 'Faltava 1 linha' : 'Faltavam ' + l + ' linhas')), button('du-go', T('Otra vez', 'Again', 'De novo'), once)], 'du-low');
    }
    function resume() {   // the other one had played something this phone did not know: it is not over
      phase = 'play'; finals++; card.hidden = true;
      W.classList.remove('du-end'); hud.hidden = edge.hidden = stage.hidden = false; scene.clean(); boards(); board.block(false); tell();
    }
    function once(btn) {
      if (asked) return;
      asked = 1;
      if (side === 0) { next(true); return; }
      if (!here) { again(); return; }
      btn.textContent = T('Esperando…', 'Waiting…', 'Esperando…'); btn.classList.add('du-wait');
      X.say({ t: 'again', g: B.game.g });
      later(() => { if (phase === 'end' && here) { asked = 0; btn.textContent = T('Otra vez', 'Again', 'De novo'); btn.classList.remove('du-wait'); } }, 45000);
    }
    let going = false;
    function next(byMe) {
      if (going || phase !== 'end') return;
      going = true;
      const lost = B.over !== 'won', n = lost ? B.game.b : (B.game.b + 1) % R.BOARDS.length;
      E.wait(byMe && side === 0 && o.between ? o.between() : null, 120000, null, 'duo_between').catch(() => null).then(() => { going = false; if (dead) return; if (!here) { asked = 0; again(); return; } b = n; B.start(n, o.hq, rand()); });
    }
    function again() {   // the other one is not here any more: the door again, or home
      if (phase !== 'end' || !asked) return;
      asked = 0;
      if (side === 0) door(); else bare(T('La otra persona ha salido', 'The other person has left', 'A outra pessoa saiu'));
    }

    // ================ the doors ================
    function sheet(kids, cls) {
      card.className = 'du-card ' + (cls || ''); card.replaceChildren(...kids); card.hidden = false;
      if (card.animate && !still) card.animate([{ transform: cls === 'du-low' ? 'translateY(105%)' : 'translateY(18px)', opacity: cls === 'du-low' ? 1 : 0 }, { transform: 'none', opacity: 1 }], { duration: 260, easing: 'cubic-bezier(.2,.8,.3,1)' });
    }
    const shut = () => { const x = button('du-x', '', () => leave()); x.setAttribute('aria-label', T('Salir', 'Leave', 'Sair')); return x; };
    function faces(fn) {
      const row = el('div', 'du-who'), say = el('p', '', T('Elige tu cara', 'Choose your face', 'Escolha o seu rosto'));
      say.style.margin = '2px 0 4px';
      row.setAttribute('role', 'group'); row.setAttribute('aria-label', T('Tu cara', 'Your face', 'O seu rosto'));
      WHO.forEach((id, i) => { const f = button('', '', () => { mine = i; chosen = true; row.querySelectorAll('button').forEach((q, k) => q.setAttribute('aria-pressed', String(k === i))); people(); fn(); }); f.setAttribute('aria-pressed', String(i === mine)); f.setAttribute('aria-label', T('Cara', 'Face', 'Rosto') + ' ' + (i + 1)); f.append(face(i)); row.append(f); });
      return [say, row];
    }
    const picture = () => { const p = el('div', 'du-pair du-big'), l = el('i'), r = el('i'); p.setAttribute('aria-hidden', 'true'); p.append(l, r); return p; };
    const point = () => T('Tu amigo apunta aquí con la cámara y ya juega. No instala nada.', 'Your friend points a camera here and plays. Nothing to install.', 'Seu amigo aponta a câmera para cá e já joga. Não instala nada.');
    // the host's: the code the other one points at
    function door() {
      phase = 'door'; W.classList.remove('du-on', 'du-end'); W.classList.add('du-door');
      hud.hidden = edge.hidden = stage.hidden = true; hush(); back();
      const q = el('div', 'du-qr'), c = el('canvas'), send = button('du-go', T('Enviar enlace', 'Send a link', 'Enviar link'), () => { if (!X.id || !o.share) return; track('share'); E.share(Promise.resolve(o.share(o.link(X.id))), 'duo').catch(() => null); });
      c.setAttribute('role', 'img'); c.setAttribute('aria-label', 'QR'); q.append(c); door.c = c;
      send.disabled = true; door.send = send;
      sheet([shut(), el('h1', '', T('Jugar los dos, ahora', 'Play together, right now', 'Jogar a dois, agora')), q, el('p', '', point()), ...faces(() => { if (X && here) greet(); }), send]);
      code(); fit(); slow();
    }
    // a server that was asleep takes half a minute, and a phone may have no network: it is said, and it goes on trying
    function slow() {
      const p = card.querySelector('p');
      later(() => { if (phase === 'door' && p && p.isConnected && X && !X.until) p.textContent = T('Buscando conexión…', 'Looking for a connection…', 'Procurando conexão…'); }, 7000);
    }
    function code() {
      if (!door.c || !X || !X.until) return;
      const p = card.querySelector('p');
      if (p && phase === 'door') p.textContent = point();
      const size = (root.TzDuoQr ? 37 : 1) * 8;
      door.c.width = door.c.height = size;
      try { root.TzDuoQr.paint(door.c.getContext('2d'), o.link(X.id), size); door.c.parentNode.classList.add('du-there'); } catch (e) { door.c.parentNode.hidden = true; }
      door.send.disabled = false;
    }
    // the guest's: one touch (the browser gives its sound, the whole screen and a lit screen only after one)
    function hello() {
      phase = 'door'; W.classList.add('du-door');
      sheet([picture(), el('h1', '', T('Jugar los dos, ahora', 'Play together, right now', 'Jogar a dois, agora')), el('p', '', T('Un tablero en cada teléfono. Lo que no te cabe, pásalo al otro.', 'A board on each phone. What doesn’t fit yours, push to the other.', 'Um tabuleiro em cada celular. O que não cabe no seu, passe para o outro.')), ...faces(() => null), button('du-go', T('Jugar', 'Play', 'Jogar'), (x) => { x.classList.add('du-wait'); x.textContent = T('Un momento', 'One moment', 'Um momento'); if (o.full) o.full(); connect(); slow(); })]);
      fit();
    }
    function bare(words, fresh) {
      phase = 'bare'; if (X) X.close(false); hush(); back(); awake(false); write(null);
      hud.hidden = edge.hidden = stage.hidden = true; W.classList.add('du-door');
      const kids = [picture(), el('h1', '', words)], s = o.store ? o.store(0) : null;
      if (fresh) kids.push(button('du-go', T('Jugar los dos, ahora', 'Play together, right now', 'Jogar a dois, agora'), () => { side = 0; X = null; B = null; o.id = o.key = ''; met = here = false; finals = 0; streets(); door(); connect(); }));
      if (s) { const a = el('a', fresh ? 'du-quiet' : 'du-go', T('Construir mi calle', 'Build my street', 'Construir minha rua')); a.href = s.href; a.addEventListener('click', () => s.tap()); kids.push(a); } else kids.unshift(shut());
      sheet(kids); fit();
    }

    // ================ the thread ================
    function connect(k) {
      const ended = { off: T('Ahora mismo no se puede', 'Not possible right now', 'Agora não é possível'), busy: T('Hay demasiada gente. Prueba dentro de un rato.', 'Too many people right now. Try again in a while.', 'Há gente demais agora. Tente daqui a pouco.'), full: T('Ya están jugando dos', 'Two people are already playing', 'Já há duas pessoas jogando'),
        other: T('Sigues jugando en otra pantalla', 'You are playing on another screen', 'Você está jogando em outra tela') };
      X = root.TzDuoTable.thread({ url: o.url, id: k ? k.id : o.id, key: k ? k.key : '', later: (f, ms) => root.setTimeout(f, ms),
        on(m) {
          if (dead) return;
          if (m.t === 'room') {
            const was = side;
            side = m.seat;
            if (!B) table(k);
            if (was !== side || !scene) streets();
            save(); code();
          }
          if (B) B.hear(m);
          if (m.t === 'room' && m.there && !here) arrive();   // the other one was sitting already
        },
        state(s, why) {
          if (dead) return;
          if (s === 'off') { if (B) { here = false; people(); if (phase === 'play') away('mine'); } }
          if (s === 'over') bare(ended[why] || T('Esta invitación ya no sirve', 'This invitation no longer works', 'Este convite não funciona mais'), why === 'gone' || why === 'full' || why === 'bad');
        } });
      X.start();
    }
    function table(k) {
      B = root.TzDuoTable.table({ side, now, say: (m) => X.say(m), tell: heard });
      if (k && k.st) { met = true; theirs = Number.isInteger(k.theirs) ? k.theirs : -1; if (k.look) { look = k.look; if (scene) scene.look(look); } B.resume(k.st); finals = 1; if (phase === 'play' && !here) away('theirs'); }
    }

    // ================ the screen does not go dark, the page comes and goes ================
    let lock = null;
    function awake(on) {
      awakeOn = on;
      if (o.awake) { o.awake(on); return; }
      if (!on) { if (lock) { lock.release().catch(() => null); lock = null; } return; }
      if (lock || !root.navigator.wakeLock || doc.hidden) return;
      root.navigator.wakeLock.request('screen').then((l) => { if (dead || !awakeOn) { l.release().catch(() => null); return; } lock = l; l.addEventListener('release', () => { lock = null; }); }, () => null);
    }
    const front = () => { if (doc.hidden) { save(); return; } if (X) X.wake(); if (awakeOn) awake(true); };
    const online = () => { if (X) X.wake(); };
    let sized = 0;
    const size = () => { root.cancelAnimationFrame(sized); sized = root.requestAnimationFrame(() => { if (phase === 'end' && W.classList.contains('du-end')) { street.style.height = Math.max(300, W.clientHeight - 196) + 'px'; scene.size(); } else fit(); }); };
    const keys = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); leave(); } };   // Android's back
    doc.addEventListener('visibilitychange', front);
    root.addEventListener('online', online); root.addEventListener('pageshow', online); root.addEventListener('resize', size);
    doc.addEventListener('keydown', keys, true);

    // leaving in the middle of a game is asked once: the other one is left alone
    let sure = 0;
    function leave() {
      if (phase === 'play' && here && Date.now() - sure > 4000) { sure = Date.now(); say(T('Toca otra vez para salir', 'Touch again to leave', 'Toque de novo para sair'), 3200); return; }
      close(true);
    }
    function close(bye) {
      if (dead) return;
      if (X) X.close(bye);
      if (bye) write(null); else save();
      dead = true;
      if (noteEnd) noteEnd();
      root.clearInterval(tick); root.cancelAnimationFrame(sized);
      if (board) board.stop();
      if (scene) scene.stop();
      awake(false); if (lock) lock.release().catch(() => null);
      doc.removeEventListener('visibilitychange', front);
      root.removeEventListener('online', online); root.removeEventListener('pageshow', online); root.removeEventListener('resize', size);
      doc.removeEventListener('keydown', keys, true);
      W.remove();
      if (o.close) o.close();
    }

    if (mine < 0) mine = rand() % 6;
    if (o.look) look = o.look();
    const k = o.key ? { ...kept(o.id), id: o.id, key: o.key } : null;
    if (k && Number.isInteger(k.side)) side = k.side;
    streets(); people(); track('open');
    if (k) { won = k.won || won; mine = Number.isInteger(k.face) ? k.face : mine; if (k.st) { phase = 'play'; } else door(); connect(k); } else if (o.id) hello(); else { door(); connect(); }
    fit();
    return { close, back: leave, say: (m) => say(m, 2200), el: W, get table() { return B; }, get thread() { return X; }, get board() { return board; }, get scene() { return scene; }, get side() { return side; }, get phase() { return phase; } };
  }
  root.TzDuo = { open, kept, forget: () => write(null), WHO };
})(window);
