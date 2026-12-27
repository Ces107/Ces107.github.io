// Tu rastro: the hand. The whole screen is the pad: the tip of the line does what the finger does, wherever the finger is, so it is
// steered from any corner with the thumb and nothing of the drawing has to be under it. A finger that stops, stops the line, and the fire
// with it; it can be lifted and put down somewhere else at any moment. There is no stick, no place to find and no speed to hold.
(function (root) {
  'use strict';
  // css px: how far a finger trembles without meaning it; how far it may slip on a dot and still be a tap. ms: the longest tap
  const STRING = 1.6, SLIP = 9, TAP = 600;
  // how many px the tip moves for each px of the finger: slowly, almost the same (fine work); quickly, twice (across the tile in one go)
  const FINE = 1.15, WIDE = 2, SLOW = 0.12, QUICK = 0.9;   // SLOW, QUICK: px a ms
  const gain = (v) => FINE + (WIDE - FINE) * Math.max(0, Math.min(1, (v - SLOW) / (QUICK - SLOW)));
  // the finger as a hand on a short string: the string takes the trembling out and rounds the line. -> what the tip is asked to move, [dx, dy]
  function string() {
    let x = 0, y = 0, tx = 0, ty = 0, t = 0, v = 0;
    return {
      put(nx, ny, at) { x = tx = nx; y = ty = ny; t = at; v = 0; },
      pull(nx, ny, at) {
        const ms = Math.max(1, Math.min(60, at - t)), now = Math.hypot(nx - tx, ny - ty) / ms;
        v += (now - v) * Math.min(1, ms / 40); t = at; tx = nx; ty = ny;
        const dx = nx - x, dy = ny - y, far = Math.hypot(dx, dy);
        if (far <= STRING) { return null; }
        const k = 1 - STRING / far, g = gain(v) * k;
        x += dx * k; y += dy * k;
        return [dx * g, dy * g];
      },
    };
  }
  // el = the whole page under its buttons. on.first() at a touch; on.down(x, y) -> true if there is something there to tap; on.tap(x, y);
  // on.move(dx, dy) in px; on.up()
  function thumb(el, on) {
    const S = { on: false }, s = string();
    let id = null, sx = 0, sy = 0, at = 0, tap = false, wait = false;
    function drop() { if (id === null) { return; } id = null; S.on = false; el.classList.remove('trace-on'); on.up(); }
    el.addEventListener('pointerdown', (e) => {
      if (id !== null) { return; }
      e.preventDefault(); id = e.pointerId; sx = e.clientX; sy = e.clientY; at = e.timeStamp; tap = true; S.on = true;
      try { el.setPointerCapture(id); } catch (_) { /* the pointer is already gone */ }
      s.put(sx, sy, at); on.first(); wait = on.down(sx, sy);
    });
    el.addEventListener('pointermove', (e) => {
      if (e.pointerId !== id) { return; }
      if (tap && Math.hypot(e.clientX - sx, e.clientY - sy) > SLIP) { tap = wait = false; el.classList.add('trace-on', 'trace-used'); }
      if (wait) { return; }   // on a dot: a tap until it slips, then all of it is told at once
      const all = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
      for (const p of all.length ? all : [e]) { const m = s.pull(p.clientX, p.clientY, p.timeStamp); if (m) { on.move(m[0], m[1]); } }
    });
    el.addEventListener('pointerup', (e) => { if (e.pointerId === id) { const yes = tap && e.timeStamp - at < TAP; drop(); if (yes) { on.tap(e.clientX, e.clientY); } } });
    for (const name of ['pointercancel', 'lostpointercapture']) { el.addEventListener(name, (e) => { if (e.pointerId === id) { drop(); } }); }
    root.addEventListener('blur', drop);
    document.addEventListener('visibilitychange', () => { if (document.hidden) { drop(); } });
    return S;
  }

  // the way the tip still has to go, in the drawing's own units (1/64 of a cell): the finger's own corners, one after another. It is walked fast
  // enough to be behind the finger by a tenth of a second at most. Against a line it slides, and what the finger asked for beyond it is kept
  // for KEEP cells: who turns a little before the gap goes in when the gap comes, and who turns back is answered at once
  const U = 64, KEEP = 9, FAR = 70, LEAST = 45, MOST = 260, BEHIND = 0.09;   // cells; cells; cells a second, twice; seconds
  function way() {
    let to = [], carry = 0;
    const last = (W) => (to.length ? to[to.length - 1] : [W.drop.x, W.drop.y]);
    function long(W) { let n = 0, x = W.drop.x, y = W.drop.y; for (const p of to) { n += Math.hypot(p[0] - x, p[1] - y); x = p[0]; y = p[1]; } return n / U; }
    function hold(W) {   // it cannot go on: only the last wish counts, and only its first cells
      const p = last(W), dx = p[0] - W.drop.x, dy = p[1] - W.drop.y, l = Math.hypot(dx, dy) / U, k = l > KEEP ? KEEP / l : 1;
      to = [[W.drop.x + dx * k, W.drop.y + dy * k]];
    }
    return {
      clear() { to = []; carry = 0; },
      get busy() { return to.length > 0; },
      add(W, dx, dy) {
        if (long(W) > FAR) { return; }
        const p = last(W);
        to.push([p[0] + dx, p[1] + dy]);
      },
      // ms of walking -> { steps, changed, marks } as in world.js aim()
      walk(W, ms) {
        const out = { steps: 0, changed: [], marks: [] };
        if (!to.length) { carry = 0; return out; }
        carry += Math.max(LEAST, Math.min(MOST, long(W) / BEHIND)) * ms / 1000;
        let n = Math.floor(carry);
        carry -= n;
        while (n > 0 && to.length && W.status === 'play') {
          const p = to[0], r = W.aim(Math.round(p[0]), Math.round(p[1]), n);
          n -= r.steps; out.steps += r.steps;
          for (const c of r.changed) { out.changed.push(c); }
          for (const m of r.marks) { out.marks.push(m); }
          const near = Math.hypot(p[0] - W.drop.x, p[1] - W.drop.y) <= U;
          if (near && to.length > 1) { to.shift(); } else if (near || !r.steps) {   // there with less than a step to go: kept for the next pull; or shut
            if (to.length > 1) { to.shift(); continue; }
            if (!near) { hold(W); }
            break;
          }
        }
        return out;
      },
      // is there a whole step left to take?
      due: (W) => to.length > 1 || (to.length === 1 && Math.hypot(to[0][0] - W.drop.x, to[0][1] - W.drop.y) > U),
    };
  }
  const api = { string, thumb, way, gain };
  if (typeof module === 'object' && module.exports) { module.exports = api; } else { Object.assign(root.Trace, api); }
})(typeof window === 'undefined' ? globalThis : window);
