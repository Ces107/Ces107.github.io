// Radio: the map. One finger moves it, two make it larger, a tap marks a country. The shade is the real night of this moment.
(function (root) {
  'use strict';
  const U = 1000, TAU = Math.PI * 2, RAD = Math.PI / 180, MOST = 40;
  let TOP = 56, FOOT = 216;   // the header and the band of words, measured in size()
  // the lands of an atlas: four soft colours, so that every country is told from the one beside it
  const LANDS = [['#aedd92', '#6d9d58'], ['#f4e6bd', '#bba571'], ['#f3c6a2', '#bd875f'], ['#cfbdea', '#9079b4']], INK = '#5c6b55', COLOUR = { pick: ['#ffbf3a', '#b87413'], right: ['#34b352', '#1d7a35'], wrong: ['#e0533d', '#a93422'] };
  // Miller's projection: the world is U wide, x to the right and y down
  const X = (lon) => (lon / 360 + 0.5) * U, Y = (lat) => -1.25 * Math.log(Math.tan(Math.PI / 4 + 0.4 * lat * RAD)) / TAU * U;
  const LON = (x) => ((x / U - 0.5) * 360), LAT = (y) => 2.5 * (Math.atan(Math.exp(-0.8 * y * TAU / U)) - Math.PI / 4) / RAD;
  const HIGH = Y(84), LOW = Y(-57), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), ease = (t) => t * t * (3 - 2 * t), turn = (x) => ((x % U) + U) % U;

  function build(data) {
    return Object.keys(data).map((id) => {
      const c = { id, land: LANDS[(id.charCodeAt(0) * 7 + id.charCodeAt(1) * 3) % LANDS.length], names: data[id], pts: [], box: null, fill: null, line: null, mid: null };
      let best = 0;
      const rings = data[id][3].split('|').map((s) => { const n = s.split(' ').map(Number), r = []; let x = 0, y = 0; for (let i = 0; i < n.length; i += 2) { x += n[i]; y += n[i + 1]; r.push([x / 10, y / 10]); } return r; });
      if (rings[0].length === 1) { c.mid = [X(rings[0][0][0]), Y(rings[0][0][1])]; c.box = [c.mid[0], c.mid[1], c.mid[0], c.mid[1]]; return c; }
      c.fill = new Path2D(); c.line = new Path2D(); c.box = [1e9, 1e9, -1e9, -1e9];
      for (const r of rings) {
        const p = r.map((q) => [X(q[0]), Y(q[1])]), b = [1e9, 1e9, -1e9, -1e9];
        p.forEach((q, i) => {
          if (i) { c.fill.lineTo(q[0], q[1]); } else { c.fill.moveTo(q[0], q[1]); }
          b[0] = Math.min(b[0], q[0]); b[1] = Math.min(b[1], q[1]); b[2] = Math.max(b[2], q[0]); b[3] = Math.max(b[3], q[1]); c.pts.push(q);
          const j = (i + 1) % p.length;   // no border along the edge of the map, where a country goes on at the other side
          if (Math.abs(r[i][0]) < 179.9 || Math.abs(r[j][0]) < 179.9) { c.line.moveTo(q[0], q[1]); c.line.lineTo(p[j][0], p[j][1]); }
        });
        c.fill.closePath();
        const size = (b[2] - b[0]) * (b[3] - b[1]);
        if (size > best) { best = size; c.mid = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]; c.main = Math.max(b[2] - b[0], b[3] - b[1]); }
        c.box = [Math.min(c.box[0], b[0]), Math.min(c.box[1], b[1]), Math.max(c.box[2], b[2]), Math.max(c.box[3], b[3])];
      }
      return c;
    });
  }

  root.RadioAtlas = function (cv, onTap) {
    const g = cv.getContext('2d'), all = build(root.RadioMap), still = root.matchMedia('(prefers-reduced-motion: reduce)');
    let w = 0, h = 0, d = 1, raf = 0, fly = null, glide = null, open = false;
    const view = { x: U / 2, y: 0, z: 1 }, marks = { colours: {}, from: null, to: null, dots: [], grow: 1 };
    const k = () => (w / U) * view.z, midY = () => TOP + 28 + (h - TOP - 28 - FOOT) / 2;
    const sx = (x) => w / 2 + (x - view.x) * k(), sy = (y) => midY() + (y - view.y) * k();

    function keep() {   // the map never leaves the screen
      view.z = clamp(view.z, 1, MOST); view.x = turn(view.x);
      const half = (h - TOP - 28 - FOOT) / 2 / k();
      view.y = LOW - HIGH <= half * 2 ? (LOW + HIGH) / 2 : clamp(view.y, HIGH + half, LOW - half);
    }
    function size() {
      d = Math.min(2, root.devicePixelRatio || 1); w = cv.clientWidth; h = cv.clientHeight;
      const head = document.querySelector('header'), low = document.querySelector('footer');
      if (head && low) { TOP = head.getBoundingClientRect().bottom; FOOT = low.offsetHeight; }
      cv.width = Math.round(w * d); cv.height = Math.round(h * d); keep(); wake();
    }
    function wake() { if (!raf) { raf = requestAnimationFrame(tick); } }
    function tick(now) {
      raf = 0;
      if (fly) {
        if (!fly.t0) { fly.t0 = now; }
        const t = clamp((now - fly.t0) / fly.ms, 0, 1), e = ease(t), a = fly.a, b = fly.b;
        view.z = a.z * Math.pow(b.z / a.z, e);
        const s = Math.abs(b.z - a.z) < 0.01 ? e : (1 / a.z - 1 / view.z) / (1 / a.z - 1 / b.z);   // the place under the view goes straight to the new one
        view.x = a.x + (b.x - a.x) * s; view.y = a.y + (b.y - a.y) * s; marks.grow = fly.grow ? e : 1;
        keep();
        if (t === 1) { fly = null; }
      } else if (glide) {
        const dt = Math.min(40, now - glide.t); glide.t = now;
        view.x -= glide.vx * dt / k(); view.y -= glide.vy * dt / k(); keep();
        const f = Math.pow(0.995, dt); glide.vx *= f; glide.vy *= f;
        if (Math.hypot(glide.vx, glide.vy) < 0.02) { glide = null; }
      }
      draw();
      if (fly || glide) { wake(); }
    }
    function go(x, y, z, ms, grow) {
      glide = null; const to = view.x + ((x - view.x + U * 1.5) % U + U) % U - U / 2;   // the short way round
      fly = { a: { ...view }, b: { x: to, y, z: clamp(z, 1, MOST) }, ms: still.matches ? 1 : ms, grow, t0: 0 }; if (grow) { marks.grow = 0; } wake();
    }

    // ---- the picture ----
    function night() {   // where the sun is below the horizon now
      const t = Date.now(), day = t / 864e5 - 10957.5, m = (357.53 + 0.98560028 * day) * RAD, l = (280.46 + 0.98564736 * day + 1.915 * Math.sin(m) + 0.02 * Math.sin(2 * m)) * RAD;
      const tilt = 23.44 * RAD, dec = Math.asin(Math.sin(tilt) * Math.sin(l)), ra = Math.atan2(Math.cos(tilt) * Math.sin(l), Math.cos(l));
      const noon = ra / RAD - (280.46061837 + 360.98564736629 * day), p = [], flat = dec < 0 ? -0.004 : 0.004, tan = Math.abs(Math.tan(dec)) < 0.004 ? flat : Math.tan(dec);
      for (let lon = -180; lon <= 180; lon += 3) { p.push([X(lon), Y(clamp(Math.atan(-Math.cos((lon - noon) * RAD) / tan) / RAD, -89, 89))]); }
      return { p, end: dec > 0 ? 9 * U : -9 * U };
    }
    function visible(ox, oy, s, seen) {   // the countries of one copy of the world that are on the screen
      for (const c of all) { const b = c.box; if (ox + b[2] * s > -8 && ox + b[0] * s < w + 8 && oy + b[3] * s > -8 && oy + b[1] * s < h - FOOT + 20) { seen.push([c, ox, oy]); } }
    }
    const colour = (c) => COLOUR[marks.colours[c.id]] || c.land;
    function shapes(seen, lip, s) {   // the lips first, then the lands over them
      const land = seen.filter((o) => o[0].fill);
      const put = (o, dy) => g.setTransform(d * s, 0, 0, d * s, d * o[1], d * (o[2] + dy));
      for (const o of land) { put(o, lip); g.fillStyle = colour(o[0])[1]; g.fill(o[0].fill, 'evenodd'); }
      g.lineJoin = 'round';
      for (const o of land) { put(o, 0); g.fillStyle = colour(o[0])[0]; g.fill(o[0].fill, 'evenodd'); g.strokeStyle = INK; g.lineWidth = clamp(view.z * 0.2, 0.4, 1.4) / s; g.stroke(o[0].line); }
      g.setTransform(d, 0, 0, d, 0, 0);
    }
    function speck([c, ox, oy], s) {   // a country too small to have a shape
      const own = marks.colours[c.id]; if (c.fill || (!own && view.z < 2.5)) { return; }
      const x = ox + c.mid[0] * s, y = oy + c.mid[1] * s, col = COLOUR[own] || c.land; dot(x, y + 1, 7, INK); dot(x, y, 5.5, col[0]);
    }
    function sea(s) {   // lit from above, with the lines of an atlas every 30 degrees
      const water = g.createLinearGradient(0, TOP, 0, h - FOOT); water.addColorStop(0, '#83d6e6'); water.addColorStop(1, '#3b98c2');
      g.fillStyle = water; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(255,255,255,.2)'; g.lineWidth = 1.5; g.beginPath();
      for (let lat = -60; lat <= 60; lat += 30) { const y = sy(Y(lat)); g.moveTo(0, y); g.lineTo(w, y); }
      const step = U / 12; for (let x = Math.ceil((view.x - w / 2 / s) / step) * step; sx(x) < w; x += step) { g.moveTo(sx(x), 0); g.lineTo(sx(x), h); }
      g.stroke();
    }
    function draw() {
      if (!w) { return; }
      const s = k(), lip = clamp(2 + view.z * 0.5, 2, 6), first = Math.floor((view.x - w / 2 / s) / U), last = Math.floor((view.x + w / 2 / s) / U), seen = [];
      g.setTransform(d, 0, 0, d, 0, 0); sea(s);
      for (let n = first; n <= last; n++) { visible(sx(n * U), sy(0), s, seen); }
      shapes(seen, lip, s);
      for (const o of seen) { speck(o, s); }
      const dark = night();
      g.fillStyle = 'rgba(20,34,84,.27)';
      for (let n = first; n <= last; n++) { g.beginPath(); for (const q of dark.p) { g.lineTo(sx(q[0] + n * U), sy(q[1])); } g.lineTo(sx((n + 1) * U), sy(dark.end)); g.lineTo(sx(n * U), sy(dark.end)); g.fill(); }
      pins();
    }
    function dot(x, y, r, c) { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); }
    function near(x) { return x + Math.round((view.x - x) / U) * U; }   // the copy of the world on the screen
    function pins() {
      for (const q of marks.dots) { const x = sx(near(q.x)), y = sy(q.y), c = q.right ? COLOUR.right : COLOUR.wrong; dot(x, y + 2, 8, '#17333e'); dot(x, y, 8, '#fffaf0'); dot(x, y, 5.5, c[0]); }
      const a = marks.from, b = marks.to; if (!a) { return; }
      const ax = near(a.x), x1 = sx(ax), y1 = sy(a.y);
      if (b) {
        const bx = ax + ((b.x - ax + U * 1.5) % U + U) % U - U / 2, x2 = sx(bx), y2 = sy(b.y), e = marks.grow;
        if (!b.same) {
          g.setLineDash([2, 9]); g.lineCap = 'round'; g.lineWidth = 5; g.strokeStyle = '#17333e'; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x1 + (x2 - x1) * e, y1 + (y2 - y1) * e); g.stroke();
          g.setLineDash([]); dot(x1, y1, 7, '#17333e'); dot(x1, y1, 4.5, '#ffbf3a');
        }
        if (!b.vague) {   // the pin stands where the station is
          const up = 24 * ease(clamp(e * 2.5 - 1.5, 0, 1)); if (up < 1) { return; }
          g.lineCap = 'round'; g.lineWidth = 4; g.strokeStyle = '#17333e'; g.beginPath(); g.moveTo(x2, y2); g.lineTo(x2, y2 - up); g.stroke();
          dot(x2, y2 - up, 10, '#17333e'); dot(x2, y2 - up, 7.5, '#e0533d'); dot(x2 - 2.4, y2 - up - 2.4, 2.2, '#fffaf0');
        }
      } else { dot(x1, y1, 7, '#17333e'); dot(x1, y1, 4.5, '#fffaf0'); }
    }

    // ---- which country is under the finger ----
    const gap = (q, x, y) => { const a = Math.abs(q[0] - x); return Math.hypot(Math.min(a, U - a), q[1] - y) * k(); };
    const inside = (c, x, y) => c.fill && x >= c.box[0] && x <= c.box[2] && y >= c.box[1] && y <= c.box[3] && g.isPointInPath(c.fill, x, y, 'evenodd');
    function under(x, y) {   // the shape the point is in, and the small country next to it (from near enough)
      let hit = null, small = null, far = 18;
      g.setTransform(1, 0, 0, 1, 0, 0);
      for (const c of all) {
        if (inside(c, x, y)) { hit = c; }
        if (view.z >= 2.5 && (!c.fill || c.main * k() < 22)) { const m = gap(c.mid, x, y); if (m < far) { far = m; small = c; } }
      }
      return { hit, small };
    }
    function closest(x, y) {   // the tap was in the sea: the nearest coast, if it is near
      let reach = 44, found = null;
      for (const c of all.filter((o) => o.fill || view.z >= 2.5)) {
        for (const q of c.fill ? c.pts : [c.mid]) { const m = gap(q, x, y); if (m < reach) { reach = m; found = { c, x: q[0], y: q[1] }; } }
      }
      return found;
    }
    function find(px, py) {
      const s = k(), x = turn(view.x + (px - w / 2) / s), y = view.y + (py - midY()) / s, { hit, small } = under(x, y);
      if (small && small !== hit && (!small.fill || !hit || hit.main * s >= 22)) { return { c: small, x: small.mid[0], y: small.mid[1] }; }
      return hit ? { c: hit, x, y } : closest(x, y);
    }

    // ---- the fingers ----
    const held = new Map(); let moved = false, spread = 0, track = [];
    const place = (e) => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const middle = () => { const p = [...held.values()]; return [p.reduce((a, q) => a + q[0], 0) / p.length, p.reduce((a, q) => a + q[1], 0) / p.length]; };
    const width = () => { const p = [...held.values()]; return p.length > 1 ? Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]) : 0; };
    function zoom(px, py, by) {
      const x = view.x + (px - w / 2) / k(), y = view.y + (py - midY()) / k(); view.z = clamp(view.z * by, 1, MOST);
      view.x = x - (px - w / 2) / k(); view.y = y - (py - midY()) / k(); keep(); wake();
    }
    let start = null;
    cv.addEventListener('pointerdown', (e) => {
      if (held.size > 1) { return; }
      if (!held.size) { moved = !!glide; start = place(e); track = []; }
      if (fly && !fly.grow) { fly = null; } glide = null;
      held.set(e.pointerId, place(e)); try { cv.setPointerCapture(e.pointerId); } catch (_) { /* the finger already left */ }
      if (held.size > 1) { moved = true; } spread = width();
    });
    cv.addEventListener('pointermove', (e) => {
      if (!held.has(e.pointerId)) { return; }
      const a = middle(); held.set(e.pointerId, place(e));
      if (!moved) { const q = held.get(e.pointerId); if (Math.hypot(q[0] - start[0], q[1] - start[1]) < 9) { held.set(e.pointerId, start); return; } moved = true; }
      if (fly) { fly = null; marks.grow = 1; }
      const b = middle(); view.x -= (b[0] - a[0]) / k(); view.y -= (b[1] - a[1]) / k(); keep();
      if (held.size > 1) { const n = width(); if (spread > 10 && n > 10) { zoom(b[0], b[1], n / spread); } spread = n; track = []; } else { track.push([e.timeStamp, b[0], b[1]]); if (track.length > 6) { track.shift(); } }
      wake();
    });
    function up(e) {
      if (!held.has(e.pointerId)) { return; }
      const q = held.get(e.pointerId); held.delete(e.pointerId); spread = width();
      if (held.size || e.type !== 'pointerup') { track = []; return; }
      if (!moved) { if (open) { const f = find(q[0], q[1]); if (f) { onTap(f); } } return; }
      const a = track[0], b = track[track.length - 1];
      if (a && b[0] - a[0] > 8 && e.timeStamp - b[0] < 60 && !still.matches) { const t = b[0] - a[0]; glide = { vx: (b[1] - a[1]) / t, vy: (b[2] - a[2]) / t, t: performance.now() }; wake(); }
    }
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    cv.addEventListener('wheel', (e) => { e.preventDefault(); fly = glide = null; marks.grow = 1; const p = place(e); zoom(p[0], p[1], Math.exp(-e.deltaY * 0.0015)); }, { passive: false });
    root.addEventListener('resize', size);
    setInterval(() => { if (!document.hidden) { wake(); } }, 60000);   // the night goes on
    view.x = X(-70); view.y = Y(18); view.z = 1.8;
    size();

    const by = new Map(all.map((c) => [c.id, c]));
    return {
      X, Y, LON, LAT,
      name: (id, i) => by.get(id).names[i],
      small: (id) => { const c = by.get(id); return !c.fill || c.main < 6; },
      tapping(on) { open = on; },
      mark(f) {   // one country, not said yet
        marks.colours = f ? { [f.c.id]: 'pick' } : {}; marks.from = f ? { x: f.x, y: f.y } : null; marks.to = null; marks.dots = [];
        if (f && view.z < 3) { go(f.x, f.y, 3.6, 420); } else { wake(); }
      },
      show(f, id, to, right) {   // the answer: the pin, and the line from where you tapped
        marks.colours = right ? { [id]: 'right' } : { [f.c.id]: 'wrong', [id]: 'right' };
        marks.to = { ...to, same: right };
        if (right) { go(to.x, to.y, Math.max(3.6, Math.min(view.z, 8)), 700, true); return; }
        const dx = ((to.x - f.x + U * 1.5) % U + U) % U - U / 2, wide = Math.abs(dx) * (w / U), tall = Math.abs(to.y - f.y) * (w / U), z = Math.min((w - 90) / Math.max(1, wide), (h - TOP - 28 - FOOT - 90) / Math.max(1, tall), 8);
        go(f.x + dx / 2, (f.y + to.y) / 2, z, 900, true);
      },
      zone(lon, lat) {   // the part of the world a place is in, never with the place in the middle
        const z = 5, off = () => (Math.random() - 0.5) * 0.5 * U / z;
        go(X(lon) + off(), Y(lat) + off(), z, 900);
      },
      // before a station: as large as the room lets it be, and it slides in from one side, so it is seen that it moves; at the end: the whole world
      world(dots) {
        marks.colours = {}; marks.from = marks.to = null; marks.dots = dots || [];
        const room = (h - TOP - 28 - FOOT) / ((LOW - HIGH) * w / U);
        if (dots && dots.length) {   // the five answers, as near as they let
          const x = dots.map((q) => q.x), y = dots.map((q) => q.y), a = Math.min(...x), b = Math.max(...x), c = Math.min(...y), e = Math.max(...y);
          go((a + b) / 2, (c + e) / 2, clamp(Math.min((w - 90) / Math.max(1, (b - a) * w / U), (h - TOP - 98 - FOOT) / Math.max(1, (e - c) * w / U)), 1, 2.2), 600);
        } else { go(X(15), Y(18), clamp(room * 0.9, 1, 2.2), 900); }
      },
    };
  };
})(window);
