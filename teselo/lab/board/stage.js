// Copyright (c) 2026 Cesio (cesio.dev). All rights reserved.
// 1.5.1 lab / board: one canvas with a board above and a tray of pieces under it; pieces are dragged from one to the other.
// It draws only when something moves.
(function (root) {
  'use strict';
  const L = root.LabBoardLogic;
  const HUES = ['#2a9d84', '#e0533d', '#ffbf3a', '#4a7fd6', '#9a5bd0', '#34b352', '#f0803c', '#d9568f', '#3bb3cf', '#a8713f', '#7c8c2c', '#5b5fc7'];
  const INK = '#33302b', KIT = root.LabKit;

  // one square: the game's own block
  function square(g, x, y, s, hue) { KIT.tile(g, x, y, s, HUES[hue % HUES.length]); }

  function inside(cells, x, y) { return cells.some(function (q) { return q[0] === x && q[1] === y; }); }

  // the four sides of a square: [neighbour dx, dy, line from x, y, line to x, y]
  const EDGES = [[0, -1, 0, 0, 1, 0], [0, 1, 0, 1, 1, 1], [-1, 0, 0, 0, 0, 1], [1, 0, 1, 0, 1, 1]];

  function piece(g, cells, x, y, s, hue) {
    cells.forEach(function (p) {
      square(g, x + p[0] * s, y + p[1] * s, s, hue);
    });
  }

  /* o = {w, h, trayMax, trayShare, reach, items: [{cells, hue, at: null | [x, y], off}], grid(skip) -> flat grid (non-zero = taken),
          back(g, view, now) draws the board and returns true while it moves, onPut(i), onTap(square index)} */
  function Stage(canvas, o) {
    const g = canvas.getContext('2d'), v = { s: 1, x: 0, y: 0, w: 0, h: 0, dpr: 1 };
    const pos = [];                 // where each piece is drawn now: {x, y, s}
    let drag = null, tray = null, shelf = null, size = 1, asked = 0, dead = false, down = null;

    function layout() {
      const box = canvas.parentNode.getBoundingClientRect(), dpr = Math.min(2.5, root.devicePixelRatio || 1);
      v.w = box.width; v.h = box.height; v.dpr = dpr;
      canvas.width = Math.round(v.w * dpr); canvas.height = Math.round(v.h * dpr);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const pad = 18, side = 24, foot = o.foot || 0, room = v.h * (1 - Math.max(o.trayShare, foot ? Math.min(0.4, 156 / v.h) : 0));
      v.s = Math.min((v.w - 2 * side) / o.w, (room - 2 * pad) / o.h, 56);
      v.x = (v.w - v.s * o.w) / 2;
      v.y = pad;
      const top = v.y + v.s * o.h + pad, high = v.h - top - 12 - foot;
      const cells = o.items.map(function (it) { return it.cells; });
      for (size = Math.min(o.trayMax, v.s * 2.4); size > 9; size -= 1) {
        tray = L.tray(cells, (v.w - 2 * side - 8) / size);
        if (tray.h * size <= high - 8 && tray.w * size <= v.w - 2 * side - 8) break;
      }
      tray.one = tray.at.every(function (p) { return !p[1]; });
      tray.x = (v.w - tray.w * size) / 2;
      tray.y = top + Math.max(0, (high - tray.h * size) / 2);
      shelf = [side - 8, top - 6, v.w - 2 * side + 16, high + 12];
    }

    function home(i) {
      const it = o.items[i];
      if (it.at) return { x: v.x + it.at[0] * v.s, y: v.y + it.at[1] * v.s, s: v.s };
      const low = tray.one ? (tray.h - L.size(it.cells)[1]) / 2 : 0;   // in one row, each piece in the middle of the shelf
      return { x: tray.x + tray.at[i][0] * size, y: tray.y + (tray.at[i][1] + low) * size, s: size };
    }

    function held() {
      const n = L.size(o.items[drag.i].cells);
      return { x: drag.x - n[0] * v.s / 2, y: drag.y - drag.lift - n[1] * v.s / 2, s: v.s };
    }

    function aim() {
      const p = held();
      drag.to = L.snap(o.grid(drag.i), o.items[drag.i].cells, (p.x - v.x) / v.s, (p.y - v.y) / v.s, o.w, o.h, o.reach);
    }

    function frame(now) {
      asked = 0;
      if (dead) return;
      let moving = false;
      g.clearRect(0, 0, v.w, v.h);
      if (o.items.some(function (it) { return !it.off; })) rest();
      if (o.back(g, v, now, drag && drag.to ? { cells: o.items[drag.i].cells, at: drag.to, hue: o.items[drag.i].hue } : null)) moving = true;
      const order = o.items.map(function (_it, i) { return i; });
      if (drag) { order.splice(order.indexOf(drag.i), 1); order.push(drag.i); }
      order.forEach(function (i) { if (glide(i)) moving = true; });
      if (moving) draw();
    }

    // the shelf the pieces of the hand lie on
    function rest() {
      const q = shelf, face = g.createLinearGradient(0, q[1], 0, q[1] + q[3]);
      face.addColorStop(0, '#2f6070'); face.addColorStop(1, '#214856');
      [[4, KIT.WOOD_DARK, 3], [0, KIT.WOOD, 3], [0, face, 0]].forEach(function (c) { g.fillStyle = c[1]; KIT.box(g, q[0] - c[2], q[1] - c[2] + c[0], q[2] + c[2] * 2, q[3] + c[2] * 2, 18 + c[2]); g.fill(); });
    }

    // one piece goes a step towards its place and is drawn; -> true while it is still on the way
    function glide(i) {
      const it = o.items[i], lifted = !!drag && drag.i === i;
      if (it.off) { pos[i] = null; return false; }
      const to = lifted ? held() : home(i), p = pos[i] || (pos[i] = to), k = lifted ? 0.55 : 0.34;
      ['x', 'y', 's'].forEach(function (f) { p[f] += (to[f] - p[f]) * k; });
      const moving = Math.abs(p.x - to.x) + Math.abs(p.y - to.y) + Math.abs(p.s - to.s) > 0.4;
      if (!moving) pos[i] = { x: to.x, y: to.y, s: to.s };
      if (lifted) shadow(it.cells, p);
      piece(g, it.cells, p.x, p.y, p.s, it.hue);
      if (it.ask) outline(it, p);
      return moving;
    }

    function shadow(cells, p) {
      g.globalAlpha = 0.22;
      g.fillStyle = INK;
      cells.forEach(function (c) { g.fillRect(p.x + c[0] * p.s + 3, p.y + c[1] * p.s + 7, p.s, p.s); });
      g.globalAlpha = 1;
    }

    // the piece that waits for the «put it here» button
    function outline(it, p) {
      g.strokeStyle = '#fff';
      g.lineWidth = 2.5;
      g.beginPath();
      it.cells.forEach(function (c) {
        const x = p.x + c[0] * p.s, y = p.y + c[1] * p.s;
        for (const e of EDGES) {
          if (inside(it.cells, c[0] + e[0], c[1] + e[1])) continue;
          g.moveTo(x + e[2] * p.s, y + e[3] * p.s);
          g.lineTo(x + e[4] * p.s, y + e[5] * p.s);
        }
      });
      g.stroke();
    }

    function draw() { if (!asked && !dead) asked = root.requestAnimationFrame(frame); }

    function point(e) {
      const b = canvas.getBoundingClientRect();
      return [e.clientX - b.left, e.clientY - b.top];
    }

    // the piece under the finger; in the tray the whole box of the piece counts, with a margin
    function find(x, y) {
      let best = -1, d0 = Infinity;
      o.items.forEach(function (it, i) {
        if (it.off || it.fixed) return;
        const p = home(i), n = L.size(it.cells);
        if (it.at) {
          if (inside(it.cells, Math.floor((x - p.x) / p.s), Math.floor((y - p.y) / p.s))) { best = i; d0 = -1; }
          return;
        }
        const mx = Math.max(8, (48 - n[0] * p.s) / 2), my = Math.max(8, (48 - n[1] * p.s) / 2);
        if (x < p.x - mx || y < p.y - my || x > p.x + n[0] * p.s + mx || y > p.y + n[1] * p.s + my) return;
        const d = Math.hypot(x - p.x - n[0] * p.s / 2, y - p.y - n[1] * p.s / 2);
        if (d < d0) { best = i; d0 = d; }
      });
      return best;
    }

    function press(e) {
      if (drag || (e.button || 0) > 0) return;
      const p = point(e), i = find(p[0], p[1]);
      down = { x: p[0], y: p[1], id: e.pointerId };
      if (i < 0) return;
      const n = L.size(o.items[i].cells);
      drag = { i: i, x: p[0], y: p[1], id: e.pointerId, lift: e.pointerType === 'mouse' ? 0 : Math.max(48, n[1] * v.s / 2 + 34), to: null, from: o.items[i].at };
      if (o.items[i].at) drag.lift = Math.min(drag.lift, 48);
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* a finger already gone */ }
      if (o.onLift) o.onLift(i);
      aim();
      draw();
    }

    function move(e) {
      if (!drag || e.pointerId !== drag.id) return;
      const p = point(e);
      drag.x = p[0]; drag.y = p[1];
      aim();
      draw();
    }

    function up(e) {
      const p = point(e), tap = down && down.id === e.pointerId && Math.hypot(p[0] - down.x, p[1] - down.y) < 9;
      if (!drag) {
        const x = Math.floor((p[0] - v.x) / v.s), y = Math.floor((p[1] - v.y) / v.s);
        if (tap && o.onTap && x >= 0 && y >= 0 && x < o.w && y < o.h) o.onTap(y * o.w + x);
        down = null;
        return;
      }
      if (e.pointerId !== drag.id) return;
      const d = drag;
      drag = null; down = null;
      // a tap on a piece that is on the board takes it back to the tray; a cancelled touch changes nothing
      let to = tap ? null : d.to;
      if (e.type === 'pointercancel') to = d.from;
      o.items[d.i].at = to;
      o.onPut(d.i);
      draw();
    }

    function again() { if (!dead) { layout(); draw(); } }
    canvas.addEventListener('pointerdown', press);
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    root.addEventListener('resize', again);
    layout();
    draw();
    return {
      draw: draw, relayout: again, view: v, home: home, busy: function () { return !!drag; },
      items: function (list) {
        o.items = list;
        if (drag && (!list[drag.i] || list[drag.i].off)) { drag = null; down = null; }   // the held piece was used meanwhile
        pos.length = 0;
        layout();
        draw();
      },
      stop: function () {
        dead = true;
        canvas.removeEventListener('pointerdown', press);
        canvas.removeEventListener('pointermove', move);
        canvas.removeEventListener('pointerup', up);
        canvas.removeEventListener('pointercancel', up);
        root.removeEventListener('resize', again);
      }
    };
  }

  root.LabBoardStage = { Stage: Stage, square: square, piece: piece, HUES: HUES, INK: INK };
}(window));
