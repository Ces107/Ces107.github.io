// Copyright (c) 2026 Cesio (cesio.dev). All rights reserved.
// 1.5.1 lab / board, K3: boards that can be filled in one way only; the first person's name stays. Without a connection: practice boards.
(function (root) {
  'use strict';
  const B = root.LabBoard, L = root.LabBoardLogic, S = root.LabBoardStage, D = root.LabBoardData, T = B.T, O = root.LabOffer;
  const PAY = 10, PAY_FIRST = 40, SVG = 'http://www.w3.org/2000/svg';
  const $ = function (id) { return document.getElementById(id); };
  let list = null, stage = null, now = null, shown = false, live = false, sending = false, turn = 0, asks = 0, later = '';

  function outline(shape, put, pieces) {
    const s = L.shape(shape), svg = document.createElementNS(SVG, 'svg');
    const grid = put && pieces ? L.solving(s, pieces, put, -1) : null;
    svg.setAttribute('viewBox', '0 0 ' + s.w + ' ' + s.h);
    svg.setAttribute('aria-hidden', 'true');
    s.on.forEach(function (v, k) {
      if (!v) return;
      const r = document.createElementNS(SVG, 'rect');
      r.setAttribute('x', String(k % s.w + 0.04));
      r.setAttribute('y', String(Math.floor(k / s.w) + 0.04));
      r.setAttribute('width', '0.92');
      r.setAttribute('height', '0.92');
      if (grid && grid[k] > 0) r.setAttribute('fill', S.HUES[(grid[k] - 1) % S.HUES.length]);
      svg.appendChild(r);
    });
    return svg;
  }

  function card(c) {
    const b = document.createElement('button'), done = c.nth ? B.load('put' + c.id) : null;
    b.type = 'button';
    b.className = 'bcard' + (c.nth ? ' mine' : '') + (c.open && !c.nth ? ' open' : '') +
      (live && !c.signed && !c.open && !list.left ? ' shut' : '');
    b.appendChild(outline(c.shape, done && done.put, done && done.pieces));
    b.setAttribute('aria-label', solver(c) + ', ' + T('count', { n: c.pieces }));
    b.addEventListener('click', function () { open(c); });
    return b;
  }

  // who has solved it: me, somebody before me or nobody
  function solver(c) {
    if (c.nth) return T('did');
    return c.signed ? T('of', { who: c.by || T('someone') }) : T('free');
  }

  function wall(id, cards) {
    const box = $(id);
    box.parentNode.hidden = !cards.length;
    box.textContent = '';
    cards.forEach(function (c) { box.appendChild(card(c)); });
  }

  function paint() {
    wall('w-today', list.today);
    wall('w-older', list.older);
    wall('w-mine', list.mine);
  }

  function ownCards() {
    return D.practice.map(function (text, i) {
      const s = L.shape(text), id = 'p' + i;
      return { id: id, shape: text.split(':')[0], pieces: s.pieces.length, signed: false, by: null, open: false, nth: B.load('put' + id) && B.load('put' + id).done ? 1 : 0, text: text };
    });
  }

  // asked = the player pressed «Reintentar»
  function load(asked) {
    if (!B.online) { alone(); return; }
    const mine = ++asks;
    B.call('one/list', {}, !!list && !asked).then(function (r) {
      if (mine !== asks) return;   // a newer list is on its way
      if (!r.ok) throw new Error(r.why);
      live = true;
      list = r;
      if (!shown) return;          // the other page is in front: show() does the rest
      $('off').hidden = true;
      if (now) {   // the line of «no connection» went: the board has more room
        if (stage) stage.relayout();
        return;
      }
      paint();
      [...r.today, ...r.older, ...r.mine].forEach(function (c) { const paid = settle(c); if (paid !== null) say(told(paid)); });
    }).catch(function () {
      if (mine !== asks || (list && live)) return;
      alone();
      if (asked && shown) say(T('busy'));
    });
  }

  // a board is marked before it is sent and paid when the server says it is solved, now or on another visit: once.
  // -> the coins it gave, null when there was nothing to pay
  function settle(c) {
    if (!c.nth || !B.load('sent' + c.id)) return null;
    B.save('sent' + c.id, 0);
    return B.coins(c.nth === 1 ? PAY_FIRST : PAY);
  }

  function told(paid) { return T('solved') + (paid ? ': ' + B.coinsText(paid) : ''); }

  function alone() {
    live = false;
    list = { today: ownCards(), older: [], mine: [], left: 0 };
    if (shown) { $('off').hidden = false; if (!now) paint(); }
  }

  function open(c) {
    if (sending) return;
    if (c.text) {
      const s = L.shape(c.text);
      play(c, [...s.pieces].map(function (ch) { return D.one[D.alphabet.indexOf(ch)]; }));
      return;
    }
    const mine = turn;
    sending = true;
    B.call('one/open', { id: c.id }).then(function (r) {
      if (mine !== turn) return;   // the player went to the other page
      sending = false;
      if (!r.ok) {
        say(T(['few', 'busy'].includes(r.why) ? r.why : 'none'));
        B.sfx('bad');
        return;
      }
      list.left = r.left;
      const paid = settle(r.one);
      play(r.one, r.one.pieces);
      if (paid !== null) end(r.one, paid);
    }, function () { if (mine === turn) { sending = false; say(T('busy')); } });
  }

  let sayTimer = 0;
  function say(text) {
    $('say').textContent = text;
    $('say').classList.add('bd-on');
    root.clearTimeout(sayTimer);
    sayTimer = root.setTimeout(unsay, 3200);
  }
  function unsay() { root.clearTimeout(sayTimer); $('say').classList.remove('bd-on'); }

  function play(c, pieces) {
    const shape = L.shape(c.shape), saved = B.load('put' + c.id);
    now = { card: c, pieces: pieces, shape: shape, practice: !!c.text };
    now.items = L.clean(shape, pieces, saved && saved.put).map(function (at, i) { return { cells: pieces[i], hue: i, at: at }; });
    document.body.dataset.view = 'play';
    $('whose').textContent = now.practice ? T('drill') : solver(c);
    $('worth').hidden = now.practice || !!c.nth; $('worth').textContent = String(c.signed ? PAY : PAY_FIRST); $('worth').classList.remove('lab-got');
    $('end').hidden = true;
    $('again').hidden = true;
    if (stage) stage.stop();
    stage = new S.Stage($('cv1'), {
      w: shape.w, h: shape.h, trayMax: 44, trayShare: 0.42, reach: 0.9, items: now.items,
      grid: function (skip) { return L.solving(shape, pieces, puts(), skip); },
      back: back,
      onLift: function () { B.sfx('pick'); },
      onPut: function (i) {
        $('again').hidden = true;   // a complete board goes by itself; one with a piece out has nothing to send
        B.save('put' + c.id, { put: puts(), pieces: pieces, done: !!(saved && saved.done) });
        if (now.items[i].at) B.sfx('place');
        if (L.done(shape, pieces, puts())) finish();
      }
    });
    // complete since another visit: solved, or it never got to the server and goes now
    if (L.done(shape, pieces, puts())) { if (c.nth) lock(); else finish(); }
  }

  function puts() { return now.items.map(function (it) { return it.at; }); }
  function lock() { now.items.forEach(function (it) { it.fixed = true; }); }

  function back(g, v, _t, ghost) {
    const s = v.s, w = now.shape.w;
    // the wooden frame follows the board's own outline: its lip, the wood, the surface, then the empty squares
    const K = root.LabKit, each = function (f) { now.shape.on.forEach(function (on, k) { if (on) f(v.x + (k % w) * s, v.y + Math.floor(k / w) * s); }); };
    [[K.WOOD_DARK, 10, 4], [K.WOOD, 10, 0], [K.BOARD, 2, 0]].forEach(function (c) {
      g.fillStyle = c[0];
      each(function (x, y) { K.box(g, x - c[1], y - c[1] + c[2], s + c[1] * 2, s + c[1] * 2, c[1]); g.fill(); });
    });
    each(function (x, y) { K.well(g, x, y, s); });
    if (ghost) {
      g.globalAlpha = 0.4;
      S.piece(g, ghost.cells, v.x + ghost.at[0] * s, v.y + ghost.at[1] * s, s, ghost.hue);
      g.globalAlpha = 1;
    }
    return false;
  }

  function finish() {
    const c = now.card, mine = now, put = puts();
    lock();
    if (mine.practice) {
      if (!c.nth) { c.nth = 1; tally(); }
      B.save('put' + c.id, { put: put, pieces: mine.pieces, done: true });
      end({}, 0);
      return;
    }
    if (!c.nth) B.save('sent' + c.id, 1);
    B.call('one/solve', { id: c.id, put: put }).then(function (r) {
      if (!r.ok) {
        if (now === mine) free(r.why === 'busy' || r.why === 'fast' ? 'busy' : 'wrong');
        return;
      }
      B.save('put' + c.id, { put: put, pieces: mine.pieces, done: true });
      if (!c.nth) tally();
      c.nth = r.nth;
      c.by = r.by;
      const paid = settle(c);
      if (now === mine) {
        end(c, paid);
        return;
      }
      if (paid !== null && shown) say(told(paid));
      else if (paid !== null) later = told(paid);
      if (shown && !now) load();
    }, function () { if (now === mine) free('busy'); });
  }

  // one more puzzle solved on this phone (the shelf of games tells how many)
  function tally() { const r = root.LabKit.record('board'); root.LabKit.mark('board', { best: ((r && r.b) || 0) + 1 }); }

  // not accepted (no signal): the pieces stay, moving any of them or the button sends it again
  function free(word) {
    now.items.forEach(function (it) { it.fixed = false; });
    say(T(word));
    $('again').hidden = false;
  }

  function end(c, paid) {
    B.sfx('win');
    $('again').hidden = true;
    if (!now.practice) { $('whose').textContent = solver(c); }
    $('verdict').textContent = T('solved');
    $('first').hidden = c.nth !== 1;
    $('paid').textContent = B.coinsText(paid);
    $('paid').hidden = !paid;
    if (O) { O.done(); if (paid) O.twice($('twice'), function (n) { $('paid').textContent = B.coinsText(paid + n); }); else O.hide($('twice')); }
    $('end').hidden = false;
    root.LabKit.party($('verdict'));
    if (paid) { $('worth').hidden = false; $('worth').textContent = String(paid); $('worth').classList.add('lab-got'); root.LabKit.fly($('paid'), $('worth')); }
  }

  function leave() {
    if (stage) stage.stop();
    stage = null;
    now = null;
    $('again').hidden = true;
    document.body.dataset.view = 'wall';
    paint();
    load();
  }

  root.LabBoardOne = {
    show: function () {
      shown = true;
      document.body.dataset.view = 'wall';
      $('off').hidden = live || !list;
      if (list) paint();
      load();
      if (later) { say(later); later = ''; }
    },
    hide: function () {
      shown = false;
      unsay();
      sending = false; turn++; now = null;
      if (stage) stage.stop();
      stage = null;
    },
    leave: leave, playing: function () { return !!now; }, send: function () { $('again').hidden = true; finish(); }, retry: function () { load(true); }
  };
}(window));
