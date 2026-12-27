// Copyright (c) 2026 Cesio (cesio.dev). All rights reserved.
// 1.5.1 lab / board, K2: one board for the whole country, 3 pieces a day each. Without a connection: a small board to practise.
(function (root) {
  'use strict';
  const B = root.LabBoard, L = root.LabBoardLogic, S = root.LabBoardStage, D = root.LabBoardData, T = B.T;
  const POLL = 6000, OWN = 10, NEAR = 4, PAY = 10, PAY_MAX = 10, DROP_MS = 320, SWEEP_MS = 620;
  const $ = function (id) { return document.getElementById(id); };
  let st = null, stage = null, items = [], timer = 0, sending = false, live = false, shown = false, mark = 0, markTimer = 0, gainTimer = 0;
  let joining = false, wanted = false, sent = 0;   // a connection being tried, asked for by the player, pieces sent
  let fresh = {}, sweeps = [], own = null, base = null;

  // ---- the board as the page draws it: grid = ids (0 free), st.board.who[id] = [name index, hue, mine]
  function side() { return st.board.side; }
  function hue(id) { const w = st.board.who[id]; return w ? w[1] : 0; }
  function isMine(id) { const w = st.board.who[id]; return !!w && !!w[2]; }
  function nameOf(id) { const w = st.board.who[id]; return (w && st.board.names[w[0]]) || T('someone'); }

  // while a piece is dragged the board does not change: it is drawn once on a canvas of its own and copied
  function back(g, v, now, ghost) {
    Object.keys(fresh).forEach(function (id) { if (now - fresh[id] >= DROP_MS) delete fresh[id]; });
    const moving = Object.keys(fresh).length > 0;
    if (!base || base.board !== st.board || base.mark !== mark || base.x !== v.x || base.s !== v.s || base.dpr !== v.dpr || base.wide !== g.canvas.width) still(g, v);
    if (moving || !base.g) squares(g, v, now, base.cnt);
    else {
      g.save();
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.drawImage(base.g.canvas, 0, 0);
      g.restore();
    }
    sweeps = sweeps.filter(function (w) { return sweep(g, v, w, now); });
    if (ghost) aim(g, v, ghost, base.cnt);
    return moving || sweeps.length > 0;
  }

  // base.g is null when the phone gives no second canvas: then every frame draws the squares
  function still(g, v) {
    const canvas = base ? base.canvas : document.createElement('canvas');
    base = { canvas: canvas, g: canvas.getContext('2d'), board: st.board, mark: mark, x: v.x, s: v.s, dpr: v.dpr, wide: g.canvas.width, cnt: L.counts(st.board.cells, side()) };
    if (!base.g) return;
    canvas.width = g.canvas.width;
    canvas.height = Math.ceil((v.y + v.s * side() + 22) * v.dpr);
    base.g.setTransform(v.dpr, 0, 0, v.dpr, 0, 0);
    squares(base.g, v, Infinity, base.cnt);
  }

  // `now` = Infinity: every piece at rest
  function squares(g, v, now, cnt) {
    const n = side(), cells = st.board.cells, s = v.s;
    root.LabKit.frame(g, v.x, v.y, s * n, s * n, 11);
    for (let k = 0; k < n * n; k++) if (!cells[k]) root.LabKit.well(g, v.x + (k % n) * s, v.y + Math.floor(k / n) * s, s);
    // a line that needs few squares glows: that is where the next piece is worth most
    g.fillStyle = 'rgba(255,191,58,0.5)';
    for (let i = 0; i < n; i++) {
      ['r', 'c'].forEach(function (kind) {
        if (n - cnt[kind][i] > NEAR) return;
        L.lineCells(kind, i, n).forEach(function (k) { if (!cells[k]) g.fillRect(v.x + (k % n) * s, v.y + Math.floor(k / n) * s, s, s); });
      });
    }
    for (let k = 0; k < n * n; k++) {
      if (!cells[k]) continue;
      const x = k % n, y = Math.floor(k / n), id = cells[k], f = fresh[id];
      let grow = 1;
      if (f) {
        const t = Math.min(1, (now - f) / DROP_MS);
        grow = 1 + 0.5 * (1 - t) * (1 - t);
      }
      const z = s * grow, o = (z - s) / 2;
      S.square(g, v.x + x * s - o, v.y + y * s - o, z, hue(id), function (dx, dy) {
        return x + dx >= 0 && x + dx < n && y + dy >= 0 && y + dy < n && cells[k + dx + dy * n] === id;
      });
    }
    ring(g, v, isMine, 'rgba(255,255,255,0.95)', 2);
    if (mark) ring(g, v, function (id) { return id === mark; }, '#fffbe0', 3);
  }

  // a border around the pieces that pass the test
  function ring(g, v, test, colour, wide) {
    const n = side(), cells = st.board.cells, s = v.s;
    const other = function (x, y, id) { return x < 0 || y < 0 || x >= n || y >= n || cells[y * n + x] !== id; };
    const edge = function (x0, y0, x1, y1) { g.moveTo(v.x + x0 * s, v.y + y0 * s); g.lineTo(v.x + x1 * s, v.y + y1 * s); };
    g.strokeStyle = colour;
    g.lineWidth = wide;
    g.beginPath();
    cells.forEach(function (id, k) {
      if (!id || !test(id)) return;
      const x = k % n, y = Math.floor(k / n);
      if (other(x, y - 1, id)) edge(x, y, x + 1, y);
      if (other(x, y + 1, id)) edge(x, y + 1, x + 1, y + 1);
      if (other(x - 1, y, id)) edge(x, y, x, y + 1);
      if (other(x + 1, y, id)) edge(x + 1, y, x + 1, y + 1);
    });
    g.stroke();
  }

  // where the held piece would land, and the rows and columns it would close
  function aim(g, v, ghost, cnt) {
    const n = side(), s = v.s, at = L.at(ghost.cells, ghost.at[0], ghost.at[1], n, n), r = {}, c = {};
    at.forEach(function (k) { r[Math.floor(k / n)] = (r[Math.floor(k / n)] || 0) + 1; c[k % n] = (c[k % n] || 0) + 1; });
    g.fillStyle = 'rgba(255,255,255,0.55)';
    Object.keys(r).forEach(function (i) { if (cnt.r[i] + r[i] === n) g.fillRect(v.x, v.y + i * s, s * n, s); });
    Object.keys(c).forEach(function (i) { if (cnt.c[i] + c[i] === n) g.fillRect(v.x + i * s, v.y, s, s * n); });
    g.globalAlpha = 0.45;
    S.piece(g, ghost.cells, v.x + ghost.at[0] * s, v.y + ghost.at[1] * s, s, ghost.hue);
    g.globalAlpha = 1;
  }

  // the closed line empties from one end to the other; -> true while it runs
  function sweep(g, v, w, now) {
    const n = side(), s = v.s, t = (now - w.from) / SWEEP_MS;
    if (t >= 1) return false;
    if (t < 0) return true;
    const cut = t * t * (3 - 2 * t) * n;
    w.cells.forEach(function (k, i) {
      const x = v.x + (k % n) * s, y = v.y + Math.floor(k / n) * s;
      if (i >= cut) S.square(g, x, y, s, w.hues[i], function () { return false; });
      else if (i > cut - 3) { g.fillStyle = 'rgba(255,255,255,' + (1 - (cut - i) / 3) + ')'; g.fillRect(x, y, s, s); }
    });
    return true;
  }

  // ---- news from the server (or from practice)
  function take(next, colour) {
    const old = st, now = root.performance.now();
    if (next.same && old) next = { ...old, same: true, mine: next.mine, day: next.day };
    st = next;
    if (shown && old && old.board !== st.board && old.where === st.where) news(old, colour, now);
    if (!items.length || handKey(old) !== handKey(st)) hand();
    if (stage) stage.draw();
    head();
  }

  function handKey(s) { return s ? s.day + JSON.stringify(s.mine) : ''; }

  function news(old, colour, now) {
    const had = {}, last = (old.lines[0] || { id: 0 }).id, n = side();
    old.board.cells.forEach(function (id) { had[id] = 1; });
    let name = '';
    Object.keys(st.board.who).forEach(function (id) {
      if (had[id]) return;
      if (!isMine(id)) { fresh[id] = now; name = nameOf(id); }
    });
    const closed = st.lines.filter(function (l) { return l.id > last; });
    closed.forEach(function (l, i) {
      const cells = L.lineCells(l.kind, l.i, n);
      sweeps.push({ from: now + i * 140, cells: cells, hues: cells.map(function (k) {
        const w = old.board.who[old.board.cells[k]];
        return w ? w[1] : colour || 0;
      }) });
    });
    if (closed.length) {
      if (live) say(T(closed.some(function (l) { return l.mine; }) ? 'mine1' : 'line'));
      B.sfx('clear');
    } else if (name && live) say(T('added', { who: name }));
  }

  // lines closed with my pieces since the last visit: said once, paid once
  function owed() {
    const n = L.owed(B.load('in'), st.in);
    if (B.load('in') === null || n) B.save('in', st.in);
    if (!n) return;
    const paid = B.coins(Math.min(n, PAY_MAX) * PAY);
    gain((n === 1 ? T('mine1') : T('mine', { n: n })) + (paid ? ': ' + B.coinsText(paid) : ''));
  }

  // style.css brings it in and fades it out before the 6 s are over
  function gain(text) {
    const box = $('gain');
    root.clearTimeout(gainTimer);
    box.hidden = true;
    box.textContent = text;
    void box.offsetWidth;   // a second one starts its own 6 s
    box.hidden = false;
    gainTimer = root.setTimeout(function () { box.hidden = true; }, 6000);
  }

  function hand() {
    items = st.mine.map(function (h, i) { return { cells: h.cells, hue: st.hue === undefined ? (i * 3 + 1) : st.hue, at: null, off: h.used, dot: h.dot, slot: h.slot }; });
    if (stage) stage.items(items);
    ask();
  }

  function waiting() { return items.find(function (it) { return it.at && !it.off; }); }

  function ask() {
    const it = waiting(), out = items.length > 0 && items.every(function (i) { return i.off; });
    items.forEach(function (i) { i.ask = i === it; });
    $('put').hidden = !it || sending;
    $('rest').hidden = !out;
  }

  function head() {
    $('where').textContent = T(live ? st.where : 'own');
    $('pays').textContent = T(live ? 'pays' : 'ownhow');
  }

  let sayTimer = 0;
  function say(text) {
    $('say').textContent = text;
    $('say').classList.add('bd-on');
    root.clearTimeout(sayTimer);
    sayTimer = root.setTimeout(unsay, 2600);
  }
  function unsay() { root.clearTimeout(sayTimer); $('say').classList.remove('bd-on'); }

  // ---- putting a piece
  function put() {
    const it = waiting();
    if (!it || sending) return;
    if (!live) { practise(it); return; }
    sending = true;
    sent++;
    it.fixed = true;
    ask();
    B.call('board/place', { day: st.day, slot: it.slot, x: it.at[0], y: it.at[1], dot: !!it.dot }).then(function (r) {
      sending = false;
      if (!r.mine) {
        it.fixed = false; it.at = null;
        ask();
        if (shown) { say(T('busy')); stage.draw(); }
        return;
      }
      const why = r.ok ? '' : r.why;
      if (!r.ok) { it.fixed = false; it.at = null; }
      take(r, it.hue);
      if (!shown) return;   // the other page is in front: show() tells and pays
      if (r.ok) {
        if (!r.closed) B.sfx('place');
        owedNow(r);
      } else {
        say(T(why === 'day' || why === 'look' || why === 'busy' ? why : 'taken'));
        B.sfx('bad');
      }
      ask();
    }, function () {
      // the piece may have arrived: the next answer tells (the server takes the same send twice as one)
      sending = false;
      it.fixed = false;
      ask();
      if (shown) { say(T('busy')); stage.draw(); }
    });
  }

  // the line I have just closed myself is paid at once
  function owedNow(r) {
    root.LabKit.mark('board', {});
    const n = L.owed(B.load('in'), r.in);
    B.save('in', r.in);
    const paid = B.coins(Math.min(n, PAY_MAX) * PAY);
    if (paid) { gain(B.coinsText(paid)); root.LabKit.party($('gain')); }
  }

  // ---- practice, on this phone only
  function deal() {
    return [0, 1, 2].map(function (slot) {
      let r = Math.random() * D.weights.reduce(function (a, b) { return a + b; }, 0), k = 0;
      while (k < D.weights.length - 1 && r >= D.weights[k]) { r -= D.weights[k]; k++; }
      return { slot: slot, used: false, dot: false, cells: D.deal[k] };
    });
  }

  // the first practice board is begun: two rows that the first two pieces of the hand can fill
  const BEGUN = ['aa......cc', 'aabb..ddcc', 'eeb...dfff'];
  function first() {
    const cells = new Array(OWN * (OWN - BEGUN.length)).fill(0), mine = deal();
    [...BEGUN.join('')].forEach(function (ch) { cells.push(ch === '.' ? 0 : 8 * (1 + 'abcdef'.indexOf(ch)) + 'abcdef'.indexOf(ch)); });
    mine[0].cells = [[0, 0], [1, 0], [2, 0]];
    mine[1].cells = [[0, 0], [1, 0], [0, 1], [1, 1]];
    return { cells: cells, n: BEGUN.length * 3, last: 0, lines: [], mine: mine };
  }

  function ownState(colour) {
    own.mine.forEach(function (h) { if (!h.used && !h.dot && !L.hasPlace(own.cells, h.cells, OWN)) { h.dot = true; h.cells = [[0, 0]]; } });
    const seen = {};
    own.cells.forEach(function (id) { if (id) seen[id] = [0, id % 8, 0]; });
    B.save('own', own);
    take({ ok: true, day: 'own', where: 'own', rev: own.n, mine: own.mine.map(function (h) { return { ...h }; }), in: 0,
      lines: own.lines.slice(-6).reverse(),
      board: { side: OWN, cells: [...own.cells], who: seen, names: [''] } }, colour);
  }

  function practise(it) {
    own.n++;
    const gone = L.drop(own.cells, it.cells, it.at[0], it.at[1], OWN, own.n * 8 + it.hue % 8);
    gone.forEach(function (l) { own.lines.push({ id: ++own.last, kind: l[0], i: l[1], mine: true }); });
    own.lines = own.lines.slice(-6);
    own.mine[it.slot].used = true;
    if (own.mine.every(function (h) { return h.used; })) own.mine = deal();
    if (!gone.length) B.sfx('place');
    ownState(it.hue);
  }

  function goOwn() {
    live = false;
    if (!own) {
      own = B.load('own');
      if (!own || !Array.isArray(own.cells) || own.cells.length !== OWN * OWN || !Array.isArray(own.mine)) {
        own = first();
      }
    }
    st = null;
    ownState();
    if (!shown) return;
    $('off').hidden = false;
    build();
  }

  // ---- the loop
  function read() {
    root.clearTimeout(timer);
    if (!shown) return;
    timer = root.setTimeout(read, POLL);
    if (document.hidden || sending || (stage && stage.busy())) return;
    if (!live) {
      if (st && B.online && !waiting()) connect();
      return;
    }
    const before = sent;
    B.call('board/state', st ? { rev: st.rev } : {}, true).then(function (r) {
      // an answer from before my last piece, or older than the board on the page, is not news
      if (sent !== before || !live || !shown || !r.ok || (r.where === st.where && r.rev < st.rev)) return;
      const it = waiting(), at = it && it.at, slot = it && it.slot;
      take(r);
      if (at && items[slot] && !items[slot].off && !items[slot].at && L.fits(st.board.cells, items[slot].cells, at[0], at[1], side(), side())) items[slot].at = at;
      if (at && waiting() && !L.fits(st.board.cells, waiting().cells, at[0], at[1], side(), side())) { waiting().at = null; say(T('taken')); }
      owed();
      ask();
      stage.draw();
    }, function () { /* the next round tries again */ });
  }

  function build() {
    if (stage) stage.stop();
    stage = null;
    const n = side();
    stage = new S.Stage($('cv'), {
      w: n, h: n, trayMax: 50, trayShare: 0.3, foot: 72, reach: 1.3, items: items,
      grid: function () { return st.board.cells; },
      back: back,
      onLift: function () { mark = 0; B.sfx('pick'); },
      onPut: function (i) {
        items.forEach(function (it, k) { if (k !== i && !it.off) it.at = null; });
        ask();
      },
      onTap: function (k) {
        mark = st.board.cells[k];
        root.clearTimeout(markTimer);
        if (mark && live) say(isMine(mark) ? T('yours') : T('whose', { who: nameOf(mark) }));
        markTimer = root.setTimeout(function () { mark = 0; if (stage) stage.draw(); }, 2400);
        stage.draw();
      }
    });
  }

  // the board on the page stays until the answer comes; a practice piece in the hand is not taken away unless the player asked
  function connect() {
    if (!B.online) {
      if (!st) goOwn();
      return;
    }
    if (joining) return;
    joining = true;
    B.call('board/state', {}, !!st && !wanted).then(function (r) {
      if (!r.ok) throw new Error(r.why);
      if (st && !wanted && (waiting() || (stage && stage.busy()))) return;
      live = true;
      if (stage) stage.stop();
      stage = null;
      st = null;
      items = [];
      fresh = {};
      sweeps = [];
      mark = 0;
      take(r);
      if (!shown) return;
      $('off').hidden = true;
      build();
      owed();
      ask();
    }).catch(function () {
      if (live) return;
      if (!st) goOwn();
      if (wanted && shown) say(T('busy'));
    }).then(function () { joining = false; wanted = false; });
  }

  root.LabBoardCountry = {
    show: function () {
      shown = true;
      if (!st) connect();
      else { $('off').hidden = live; build(); ask(); read(); }
      root.clearTimeout(timer);
      timer = root.setTimeout(read, POLL);
    },
    hide: function () {
      shown = false;
      root.clearTimeout(timer);
      unsay();
      if (stage) stage.stop();
      stage = null; base = null;
    },
    put: put, retry: function () { wanted = true; connect(); }, online: function () { if (st && !live) connect(); }
  };
}(window));
