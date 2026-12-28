// Pinta la calle: the shelf with the jars as it is seen. The game (game.js) has the state and changes it at each tap; this one shows it, late if it must, never the other way round.
//   PaintRun     one clock for everything that moves: add({ ms, step(k), end() }), flush() = all of it at its end now
//   PaintStage   layout, set, select, move, back, shake, drag, hit ... (below)
(function (root) {
  'use strict';
  const TAU = Math.PI * 2, { PAINT, shade, fall } = root.PaintStreet, K = root.LabKit, Sound = root.PaintSound;
  const clamp = (v) => Math.max(0, Math.min(1, v)), ease = (v) => v * v * (3 - 2 * v), out = (v) => 1 - (1 - v) * (1 - v) * (1 - v), over = (v) => 1 + 2.6 * Math.pow(v - 1, 3) + 1.6 * Math.pow(v - 1, 2);

  // ---------------- the clock ----------------
  const tasks = new Set(), views = [];
  let frame = 0;
  function tick(now) {
    frame = 0;
    for (const t of tasks) {   // (one that is added now has its turn now; one that is taken out has none)
      if (!t.from) { t.from = now - (t.ahead || 0); }
      const k = clamp((now - t.from) / t.ms);
      t.step(k);
      if (k >= 1) { tasks.delete(t); if (t.end) { t.end(); } }
    }
    for (const v of views) { v(now); }
    if (tasks.size && !frame) { frame = root.requestAnimationFrame(tick); }
  }
  const wake = () => { if (!frame) { frame = root.requestAnimationFrame(tick); } };
  function add(t) { t.ms = Math.max(1, t.ms); tasks.add(t); wake(); return t; }
  function flush(kind) {   // everything (or everything of one kind) at its end, and what that starts too
    for (let guard = 0; guard < 400; guard++) {
      const l = [...tasks].filter((t) => !kind || t.kind === kind);
      if (!l.length) { break; }
      for (const t of l) { if (tasks.delete(t)) { t.step(1); if (t.end) { t.end(); } } }
    }
    wake();
  }
  root.PaintRun = { add, wake, flush, drop: (t) => tasks.delete(t), busy: () => tasks.size > 0, view: (f) => views.push(f), ease, out, clamp };

  // ---------------- the shelf ----------------
  // init(canvas of the jars that move, canvas of the shelf, canvas of the jars that rest, { buzz(kind), shut(move), landed(move) })
  let cv = null, bench = null, low = null, told = {}, g = null, under = null, box = null;   // box = where g has something
  let W = 0, H = 0, D = 1, J = null, pots = [], sel = -1, queue = [], dirty = true, rows = [], area = null, places = [], start = 0;
  function init(jars, shelfOf, resting, o) { cv = jars; bench = shelfOf; low = resting; told = o; g = cv.getContext('2d'); under = low.getContext('2d'); }
  function wipe() {   // nothing on either canvas
    for (const c of [g, under]) { c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, cv.width, cv.height); c.setTransform(D, 0, 0, D, 0, 0); }
    box = null; for (const q of pots) { q.down = false; }
  }
  const redraw = () => { dirty = true; wake(); };

  // where each jar stands: as large as they fit, in one, two or three rows
  function plan(n, a) {
    const room = a.w - 28, bar = 20;
    let best = null;
    for (let r = 1; r <= 3; r++) {
      const per = Math.ceil(n / r), pitch = room / per, w = Math.min(74, Math.max(46, pitch - 9)), sky = r === 3 ? a.low3 : a.low;
      if (pitch < 50 || (r > 1 && n < 6)) { continue; }
      const h = Math.min(w * 2.35, (a.bottom - a.top - sky - bar) / r - 17), size = Math.min(w, h / 1.55);
      if (!best || size * (r === 3 ? 0.82 : 1) > best.size) { best = { r, per, w: Math.round(Math.min(w, h / 1.5)), h: Math.round(h), size }; }
    }
    return best;
  }
  function layout(n, a) {   // -> the height where the shelf begins
    area = a; W = a.w; H = a.h; D = a.d;
    const p = plan(n, a), step = p.h + 17, top = a.bottom - p.r * step - 8;
    J = root.PaintJars.shape(p.w, p.h, D);
    rows = [];
    const list = [];
    for (let r = 0, i = 0; r < p.r; r++) {
      const c = Math.floor(n / p.r) + (r < n % p.r ? 1 : 0), pitch = Math.min((a.w - 28) / Math.max(c, p.per - (p.per > c ? 1 : 0)), p.w + 40), y = top + 12 + (r + 1) * step - 13;
      rows.push(y);
      for (let k = 0; k < c; k++, i++) { list.push([a.w / 2 + (k - (c - 1) / 2) * pitch, y]); }
    }
    if (cv.width !== Math.round(W * D) || cv.height !== Math.round(H * D)) { cv.width = Math.round(W * D); cv.height = Math.round(H * D); }
    if (low.width !== cv.width || low.height !== cv.height) { low.width = cv.width; low.height = cv.height; }
    wipe(); shelf(top);
    pots.forEach((q, i) => { if (list[i]) { q.sx = list[i][0]; q.sy = list[i][1]; if (!q.busy) { q.x = q.sx; q.y = q.sy - q.lift * up(); } q.stale = true; } });
    places = list; start = top;
    redraw();
    return top;
  }
  const up = () => Math.max(11, J.h * 0.13);
  // the wooden shelf the jars stand on: the frame of the game's board, its deep teal, and a plank for each row
  function shelf(top) {
    bench.width = Math.round(W * D); bench.height = Math.round(H * D);
    const b = bench.getContext('2d'); b.setTransform(D, 0, 0, D, 0, 0);
    const edge = 9;
    b.fillStyle = 'rgba(30,20,20,.28)'; b.fillRect(0, top - 7, W, 8);
    b.fillStyle = fall(b, 0, top, 0, H, ['#c99559', '#b8864c', '#93622f']); b.fillRect(0, top - 2, W, H - top + 2);
    b.strokeStyle = 'rgba(90,50,16,.2)'; b.lineWidth = 1; b.beginPath(); for (let y = top + 6; y < H; y += 11) { b.moveTo(0, y); b.bezierCurveTo(W * 0.3, y - 3, W * 0.6, y + 4, W, y); } b.stroke();
    b.fillStyle = 'rgba(255,240,205,.55)'; b.fillRect(0, top - 2, W, 1.6); b.fillStyle = 'rgba(70,36,8,.55)'; b.fillRect(0, top + 5.4, W, 1.6);
    const y1 = rows[rows.length - 1] + 4, h = y1 - top - 7;
    b.fillStyle = 'rgba(60,30,5,.6)'; K.box(b, edge - 2, top + 5, W - edge * 2 + 4, h + 6, 13); b.fill();
    b.fillStyle = fall(b, 0, top, 0, y1, ['#1f4b5b', '#2a5b6c', '#2f6374']); K.box(b, edge, top + 7, W - edge * 2, h, 11); b.fill();
    b.save(); K.box(b, edge, top + 7, W - edge * 2, h, 11); b.clip();
    b.fillStyle = fall(b, 0, top + 7, 0, top + 24, ['rgba(4,18,26,.5)', 'rgba(4,18,26,0)']); b.fillRect(0, top + 7, W, 17);
    b.fillStyle = fall(b, edge, 0, W - edge, 0, ['rgba(4,18,26,.34)', 'rgba(4,18,26,0)', 'rgba(4,18,26,0)', 'rgba(4,18,26,.34)']); b.fillRect(0, top, W, h + 10);
    for (const y of rows) {
      const light = b.createRadialGradient(W / 2, y - J.h * 0.4, 0, W / 2, y - J.h * 0.4, W * 0.62); light.addColorStop(0, 'rgba(150,220,230,.17)'); light.addColorStop(1, 'rgba(150,220,230,0)'); b.fillStyle = light; b.fillRect(0, y - J.h - 14, W, J.h + 14);
      b.fillStyle = fall(b, 0, y - 6, 0, y + 9, ['#dcae72', '#c08a4c', '#8a5829']); b.fillRect(0, y - 5, W, 11);
      b.fillStyle = 'rgba(255,238,200,.5)'; b.fillRect(0, y - 5, W, 1.4); b.fillStyle = 'rgba(60,30,8,.5)'; b.fillRect(0, y + 5, W, 1.6);
      b.fillStyle = fall(b, 0, y + 6, 0, y + 20, ['rgba(4,18,26,.45)', 'rgba(4,18,26,0)']); b.fillRect(0, y + 6.4, W, 14);
    }
    b.restore();
  }

  // ---- the jars
  const parts = (j) => { const l = []; for (const c of j) { if (l.length && l[l.length - 1][0] === c) { l[l.length - 1][1]++; } else { l.push([c, 1]); } } return l; };
  const sum = (l) => l.reduce((a, p) => a + p[1], 0);
  function pot(j, wrap, i) {
    const at = places[i], shut = j.length === 4 && j.every((c) => c === j[0]);
    return { parts: parts(j), wrap, x: at[0], y: at[1], sx: at[0], sy: at[1], lift: 0, tilt: 0, lid: shut ? 1 : -1, label: shut ? 1 : 0, glow: 0, busy: false, stale: true, pic: null };
  }
  function set(jars, covered) { queue = []; sel = -1; wipe(); pots = jars.map((j, i) => pot(j, covered[i] || 0, i)); redraw(); }
  function join(jars) { pots.push(pot(jars[jars.length - 1], 0, pots.length)); const q = pots[pots.length - 1]; q.fade = 0; add({ kind: 'jar', ms: 320, step(k) { q.fade = k; q.y = q.sy - (1 - over(k)) * 40; redraw(); }, end() { q.fade = undefined; q.y = q.sy; } }); }

  function rest(q, i) {   // a jar goes to where it should be: down, or lifted if it is the chosen one
    const to = sel === i ? 1 : 0, from = q.lift, x0 = q.x, y0 = q.y;
    if (q.busy) { return; }
    if (q.move) { tasks.delete(q.move); q.move = null; }
    if (from === to && Math.abs(q.x - q.sx) < 0.5 && Math.abs(q.y - (q.sy - to * up())) < 0.5) { return; }
    q.move = add({ kind: 'jar', ms: to ? 110 : 90, step(k) { const e = to ? over(k) : out(k); q.lift = from + (to - from) * e; q.x = x0 + (q.sx - x0) * out(k); q.y = y0 + (q.sy - to * up() - y0) * e; redraw(); }, end() { q.move = null; q.lift = to; } });
  }
  function select(i) { const was = sel; sel = i; if (was >= 0 && pots[was]) { rest(pots[was], was); } if (i >= 0) { rest(pots[i], i); } }

  // ---- a pour
  const waits = (m) => queue.some((x) => x !== m && x.at < m.at && !x.gone && [m.a, m.b].some((i) => i === x.a || i === x.b));
  function pump() {
    for (const m of queue) { if (!m.on && !pots[m.a].busy && !pots[m.b].busy && !waits(m)) { m.on = true; go(m); } }
    queue = queue.filter((m) => !m.gone);
  }
  const copy = (l) => l.map((p) => [...p]), topped = (l, n) => { const c = copy(l); c[c.length - 1][1] += n; return c; }, some = (l) => l.filter((p) => p[1] > 0.01);
  let count = 0;
  // m: { a, b, n, id, shut: the jar b is full of one paint now, wrap: what is still in paper in a afterwards }
  function move(m) { count++; m.at = count; queue.push(m); m.fast = pots[m.a].busy || pots[m.b].busy || waits(m) ? 2 : 1; pump(); }
  function go(m) {
    const a = pots[m.a], b = pots[m.b], s = m.fast, v0 = sum(a.parts), side = turn(a, b), A0 = J.angle(v0);
    if (a.move) { tasks.delete(a.move); a.move = null; }
    if (b.move) { tasks.delete(b.move); b.move = null; }
    a.busy = b.busy = true; b.y = b.sy; b.x = b.sx; b.lift = 0;
    const gap = Math.max(9, J.h * 0.1), lx = b.sx - side * J.w * 0.07, ly = b.sy - J.h - gap;
    const x0 = a.x + J.lip[0] * side, y0 = a.y + J.lip[1], cx = (x0 + lx) / 2, cy = Math.min(y0, ly) - J.h * 0.26 - 6;
    const place = (k, tilt) => { const u = 1 - k, x = u * u * x0 + 2 * u * k * cx + k * k * lx, y = u * u * y0 + 2 * u * k * cy + k * k * ly, p = J.pose(x, y, tilt, side); a.x = p[0]; a.y = p[1]; a.tilt = tilt * side; };
    a.live = true; b.live = true;
    const base = copy(a.parts), into = copy(b.parts), full = sum(into), ms = (70 + 90 * m.n) / s;
    if (!into.length || into[into.length - 1][0] !== m.id) { into.push([m.id, 0]); }
    const units = (q, r) => { a.parts = topped(base, -m.n * q); b.parts = topped(into, m.n * r); };   // q of it has left, r has arrived
    add({ kind: 'jar', ms: 190 / s, step(k) { const e = ease(k); place(e, A0 * ease(clamp((k - 0.12) / 0.88))); redraw(); }, end() {
      Sound.pour(full, full + m.n, ms / 1000); if (told.buzz) { told.buzz('tick'); }
      const p0 = J.pose(lx, ly, A0, side); a.x = p0[0]; a.y = p0[1];
      const flow = { head: 0, tail: 0, side, lx, ly, id: m.id, b, w: 1, beat: 0 };
      b.flow = flow;
      add({ kind: 'jar', ms: ms + 60 / s, step(k) {
        const t = k * (ms + 60 / s), q = clamp(t / ms), r = clamp((t - 45 / s) / ms), tilt = J.angle(v0 - m.n * ease(q) * 0.5 - m.n * q * 0.5), p = J.pose(lx, ly, tilt, side);
        a.x = p[0]; a.y = p[1]; a.tilt = tilt * side; units(ease(q) * 0.5 + q * 0.5, r);
        flow.head = clamp(t / (60 / s)); flow.tail = clamp((t - ms + 12 / s) / (66 / s)); flow.w = 0.72 + 0.28 * Math.min(1, m.n / 2) * Math.sin(Math.min(1, q * 3) * Math.PI / 2); flow.beat = t / 60;
        b.wave = Math.min(2.6, J.w * 0.045) * Math.min(1, r * 5); b.beat = t / 42;
        a.film = [m.id, 1, v0 - m.n * q, v0]; redraw();
      }, end() { b.flow = null; units(1, 1); a.parts = some(a.parts); landed(m, a, b, s); home(m, a, s); } });
    } });
  }
  const turn = (a, b) => {   // from which side: the shorter way, unless the jar would leave the screen
    const reach = J.h * 0.92, dir = a.x <= b.sx ? 1 : -1;
    if (dir > 0 && b.sx - reach < -J.h * 0.1) { return -1; }
    if (dir < 0 && b.sx + reach > W + J.h * 0.1) { return 1; }
    return dir;
  };
  function landed(m, a, b, s) {
    b.busy = false; m.gone = true; b.stale = true;
    const w0 = b.wave || 0, beat = b.beat || 0, was = b.calm;
    if (was) { tasks.delete(was); }
    b.calm = add({ kind: 'jar', ms: 320, step(k) { b.wave = w0 * (1 - k) * (1 - k); b.beat = beat + k * 9; b.live = true; redraw(); }, end() { b.wave = 0; b.calm = null; b.stale = true; b.live = b.busy; } });
    if (m.shut) { shut(b, m, s); }
    rest(b, m.b);
    if (told.landed) { told.landed(m); }
    pump();
  }
  function home(m, a, s) {
    const x0 = a.x, y0 = a.y, t0 = a.tilt, film = a.film, to = () => (sel === m.a ? 1 : 0), end = to();
    a.lift = end;
    add({ kind: 'jar', ms: 160 / s, step(k) { const e = ease(k); a.tilt = t0 * (1 - out(k)); a.x = x0 + (a.sx - x0) * e; a.y = y0 + (a.sy - end * up() - y0) * e - Math.sin(e * Math.PI) * J.h * 0.1; redraw(); }, end() {
      a.tilt = 0; a.busy = false; a.x = a.sx; a.y = a.sy - end * up(); a.stale = true;
      if (!sel || sel !== m.a) { if (told.buzz) { told.buzz('tick'); } Sound.put(); }
      rest(a, m.a); pump();
    } });
    if (film) { add({ kind: 'film', ms: 420, step(k) { if (!a.busy || a.film === film) { a.film = k < 1 ? [film[0], 1 - k, film[2], film[3]] : null; a.live = a.busy || k < 1; a.stale = true; redraw(); } }, end() { a.film = null; a.live = a.busy; a.stale = true; } }); }
    if (m.wrap !== undefined && m.wrap < a.wrap) { const w0 = a.wrap; add({ kind: 'jar', ms: 240 / s, step(k) { a.wrap = w0 + (m.wrap - w0) * ease(k); a.stale = true; redraw(); } }); }
  }
  function shut(b, m, s) {   // full of one paint: the lid, the knock, one gleam, and its label
    b.lid = 0;
    add({ kind: 'jar', ms: 210 / s, step(k) { b.lid = k * k; b.live = true; redraw(); }, end() {
      b.lid = 1; Sound.knock(); if (told.buzz) { told.buzz('light'); } if (told.shut) { told.shut(m); }
      add({ kind: 'film', ms: 460, step(k) { b.glow = k < 1 ? k + 0.001 : 0; b.label = Math.min(1, k * 2.4); b.y = b.sy + Math.sin(Math.min(1, k * 3) * Math.PI) * 2; b.live = true; redraw(); }, end() { b.glow = 0; b.label = 1; b.live = b.busy; b.stale = true; b.y = b.sy; } });
    } });
  }

  // ---- other movements
  function shake(i) { const q = pots[i]; if (!q || q.busy) { return; } add({ kind: 'jar', ms: 230, step(k) { q.x = q.sx + Math.sin(k * Math.PI * 5) * 4 * (1 - k); redraw(); }, end() { q.x = q.sx; } }); }
  function between(was, next, e) {
    const l = [];
    for (let n = 0; n < Math.max(was.length, next.length); n++) {
      const p = was[n] || [0, 0], r = next[n] || [0, 0];
      if (p[0] === r[0]) { l.push([p[0], p[1] + (r[1] - p[1]) * e]); } else { l.push([p[0], p[1] * (1 - e)], [r[0], r[1] * e]); }
    }
    return some(l);
  }
  function back(jars, covered) {   // to another state at once (undo, again): the paint goes down and up by itself
    flush('jar'); flush('film'); queue = []; sel = -1;
    jars.forEach((j, i) => {
      const q = pots[i], now = JSON.stringify(q.parts), next = parts(j), shutNow = j.length === 4 && next.length === 1;
      q.wrap = covered[i] || 0; rest(q, i);
      if (now === JSON.stringify(next)) { q.stale = true; return; }
      const was = q.parts, lid0 = q.lid;
      add({ kind: 'jar', ms: 190, step(k) {
        const e = ease(k);
        q.parts = between(was, next, e); if (lid0 >= 0 && !shutNow) { q.lid = 1 - e; q.label = 1 - e; } q.live = true; redraw();
      }, end() { q.parts = next; q.lid = shutNow ? 1 : -1; q.label = shutNow ? 1 : 0; q.live = false; q.stale = true; redraw(); } });
    });
  }
  function hit(x, y) {   // the jar under the finger, with room round it
    let at = -1, near = Infinity;
    pots.forEach((q, i) => { const dx = Math.abs(x - q.sx), dy = y < q.sy ? Math.max(0, q.sy - J.h - y) : y - q.sy; if (dx < Math.max(24, J.w / 2 + 8) && dy < 16) { const d = dx + dy * 2; if (d < near) { near = d; at = i; } } });
    return at;
  }
  function drag(i, dx, dy) { const q = pots[i]; if (q.busy) { return; } if (q.move) { tasks.delete(q.move); q.move = null; } q.lift = 1; q.x = q.sx + dx; q.y = q.sy - up() + dy; q.held = true; redraw(); }
  function drop(i) { const q = pots[i]; q.held = false; rest(q, i); }
  let breath = null;
  function nudge(i) {   // the jar to touch first breathes
    if (breath) { tasks.delete(breath.t); breath.q.grow = 0; breath = null; redraw(); }
    if (i < 0 || !pots[i]) { return; }
    const q = pots[i], t = add({ kind: 'breath', ms: 3e4, step(k) { q.grow = Math.max(0, Math.sin(k * 33 * Math.PI)) * 0.07; redraw(); }, end() { q.grow = 0; } });
    breath = { q, t };
  }

  // ---- the picture
  function still(q) {
    const w = J.w + J.pad * 2, h = J.h + J.over + 8;
    if (!q.pic || q.pic.width !== Math.ceil(w * D) || q.pic.height !== Math.ceil(h * D)) { q.pic = root.document.createElement('canvas'); q.pic.width = Math.ceil(w * D); q.pic.height = Math.ceil(h * D); q.stale = true; }
    if (q.stale) { const c = q.pic.getContext('2d'); c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, q.pic.width, q.pic.height); c.setTransform(D, 0, 0, D, 0, 0); J.draw(c, { ...q, x: J.pad + J.w / 2, y: J.over + J.h, tilt: 0, wave: 0 }); q.stale = false; }
    return q.pic;
  }
  function stream(c, f, top, low) {   // a band of paint that falls: thick at the lip, thin below
    const y0 = f.ly + (low - f.ly) * f.tail, y1 = f.ly + (low - f.ly) * f.head * f.head;
    if (y1 - y0 < 1) { return; }
    const x1 = f.b.sx + f.side * J.w * 0.02, bend = (y) => { const k = clamp((y - f.ly) / (low - f.ly || 1)); return f.lx + (x1 - f.lx) * Math.sqrt(k); }, wide = (y) => J.w * (0.2 - 0.09 * clamp((y - f.ly) / (low - f.ly || 1))) * f.w;
    const l = [], r = [];
    for (let i = 0; i <= 8; i++) { const y = y0 + ((y1 - y0) * i) / 8, x = bend(y), q = wide(y) / 2 * (1 + Math.sin(f.beat + i) * 0.07); l.push([x - q, y]); r.unshift([x + q, y]); }
    c.save(); if (top !== null) { c.beginPath(); c.rect(-9999, -9999, 19998, 9999 + top); c.clip(); }
    c.beginPath(); for (const p of [...l, ...r]) { c.lineTo(p[0], p[1]); } c.closePath(); c.fillStyle = PAINT[f.id]; c.fill();
    c.beginPath(); c.arc(bend(y1), y1, wide(y1) / 2, 0, TAU); c.fill(); if (f.tail === 0) { c.beginPath(); c.arc(f.lx, y0, wide(y0) / 2, 0, TAU); c.fill(); }
    c.strokeStyle = 'rgba(255,255,255,.45)'; c.lineWidth = Math.max(1, J.w * 0.026); c.lineCap = 'round'; c.beginPath(); for (const p of l) { c.lineTo(p[0] + wide(p[1]) * 0.3, p[1]); } c.stroke();
    c.restore();
  }
  function splash(c, f, x, y) {   // rings and drops where it lands
    if (f.head < 1) { return; }
    const k = f.beat * 0.42, p = 1 - f.tail;
    c.strokeStyle = shade(PAINT[f.id], 0.5); c.lineWidth = 1.2; for (let i = 0; i < 2; i++) { const q = (k + i * 0.5) % 1; c.globalAlpha = (1 - q) * 0.8 * p; c.beginPath(); c.ellipse(x, y, J.w * (0.08 + q * 0.26), J.w * (0.02 + q * 0.06), 0, 0, TAU); c.stroke(); }
    c.globalAlpha = p; c.fillStyle = PAINT[f.id]; for (let i = 0; i < 4; i++) { const q = (k * 1.3 + i * 0.27) % 1, dir = i % 2 ? 1 : -1; c.beginPath(); c.arc(x + dir * J.w * (0.06 + 0.24 * q) * (0.7 + 0.1 * i), y - Math.sin(q * Math.PI) * J.h * (0.07 + 0.025 * i), Math.max(0.9, J.w * 0.03 * (1 - q * 0.5)), 0, TAU); c.fill(); }
    c.globalAlpha = 1;
  }
  function live(q) {
    const f = q.flow;
    if (!f) { J.draw(g, q); return; }
    const low = q.sy + J.level(Math.max(0.05, sum(q.parts)));
    stream(g, f, q.sy - J.h + 2, low);
    J.draw(g, { ...q, stream(c) { c.save(); c.translate(-q.x, -q.y); stream(c, f, null, low); splash(c, f, q.sx, low); c.restore(); } });
  }
  function shadow(c, q) { const k = clamp((q.sy - q.y) / (up() * 3)); c.globalAlpha = 0.42 * (1 - k * 0.6); c.fillStyle = '#04121a'; c.beginPath(); c.ellipse(q.sx + 2, q.sy + 1, J.w * (0.52 - k * 0.1), J.w * 0.075, 0, 0, TAU); c.fill(); c.globalAlpha = 1; }
  // a jar that stands in its place is painted once, on a canvas under the one of the jars that move: a frame costs what moves and no more
  const rests = (q, i) => !(q.live || q.flow || q.tilt || q.busy || q.held || q.grow || q.lift || i === sel || q.fade !== undefined) && q.x === q.sx && q.y === q.sy;
  function settle(q, now) {
    if (now ? q.down && !q.stale : !q.down) { return; }
    const w = J.w + J.pad * 2, h = J.h + J.over + 8, half = J.w / 2 + 4;
    under.clearRect(q.sx - half, q.sy - J.over - J.h, half * 2, h);
    q.down = now;
    if (now) { shadow(under, q); under.drawImage(still(q), q.sx - w / 2, q.sy - J.over - J.h, w, h); }
  }
  function draw() {
    if (!dirty || !J) { return; }
    dirty = false;
    const up1 = [], late = [], reach = J.h + J.w;
    pots.forEach((q, i) => { const now = rests(q, i); settle(q, now); if (!now) { (q.held || (q.busy && !q.flow) || q.lift > 0 ? late : up1).push(q); } });
    if (box) { g.clearRect(box[0], box[1], box[2] - box[0], box[3] - box[1]); box = null; }
    const all = [...up1, ...late];
    if (!all.length) { return; }
    const xs = all.flatMap((q) => [q.x, q.sx]), ys = all.flatMap((q) => [q.y, q.sy]);
    box = [Math.min(...xs) - reach, Math.min(...ys) - reach * 1.15, Math.max(...xs) + reach, Math.max(...ys) + reach];
    for (const q of all) { if (!q.busy || q.flow) { shadow(g, q); } }
    for (const q of all) { one(q); }
  }
  function one(q) {
    if (q.live || q.flow || q.tilt) { live(q); return; }
    const c = still(q), w = J.w + J.pad * 2, h = J.h + J.over + 8, k = 1 + (q.grow || 0);
    if (q.fade !== undefined) { g.globalAlpha = q.fade; }
    g.drawImage(c, q.x - (w / 2) * k, q.y - (J.over + J.h) * k, w * k, h * k); g.globalAlpha = 1;
  }
  root.PaintRun.view(draw);
  root.PaintStage = { init, layout, set, join, select, move, shake, back, hit, drag, drop, nudge, redraw, idle: () => !queue.length && !pots.some((q) => q.busy), flush() { flush('jar'); flush('film'); },
    get sel() { return sel; }, get top() { return start; }, get jar() { return J; }, get pots() { return pots; }, get area() { return area; } };
}(window));
