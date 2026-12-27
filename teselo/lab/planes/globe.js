// «Aviones»: one globe seen from straight above. Very near it is the map of a city, far away it is the Earth, and there is nothing in between to swap.
(function () {
  'use strict';
  const LAND = window.PlanesLand, RAD = Math.PI / 180, KM = 6371;
  const SKY = ['#7cc6e2', '#d8f0ee'], SEA = ['#6fcbe0', '#3391bb'], GROUND = '#a0d484', FIELDS = ['#91c974', '#b0dc90'], BORDER = '#5f8f57', SHORE = '#fff3cf', INK = '#1c353f';
  const clamp = (v) => Math.max(0, Math.min(1, v));

  // a place as a point of the unit ball
  const vec = (lat, lon) => { const c = Math.cos(lat * RAD); return [c * Math.cos(lon * RAD), c * Math.sin(lon * RAD), Math.sin(lat * RAD)]; };
  const place = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [Math.asin(v[2] / l) / RAD, Math.atan2(v[1], v[0]) / RAD]; };
  // the place after so many km on a heading
  function ahead(lat, lon, way, km) {
    const d = km / KM, a = lat * RAD, w = way * RAD, s = Math.sin(a) * Math.cos(d) + Math.cos(a) * Math.sin(d) * Math.cos(w);
    return [Math.asin(s) / RAD, lon + Math.atan2(Math.sin(w) * Math.sin(d) * Math.cos(a), Math.cos(d) - Math.sin(a) * s) / RAD];
  }
  // the shortest way between two places, as points of the ball
  function arc(a, b) {
    const p = vec(a[0], a[1]), q = vec(b[0], b[1]), t = Math.acos(Math.max(-1, Math.min(1, p[0] * q[0] + p[1] * q[1] + p[2] * q[2]))), n = Math.max(2, Math.ceil(t / 0.025)), out = [];
    for (let i = 0; i <= n; i++) {
      const u = i / n, s = Math.sin(t) || 1, x = t < 1e-6 ? 1 - u : Math.sin((1 - u) * t) / s, y = t < 1e-6 ? u : Math.sin(u * t) / s;
      out.push([p[0] * x + q[0] * y, p[1] * x + q[1] * y, p[2] * x + q[2] * y]);
    }
    return out;
  }

  function rings(list, unit, lon0, lat0) {   // steps -> points of the ball
    return list.map((r) => {
      const out = new Float64Array(r.length / 2 * 3); let x = 0, y = 0;
      for (let i = 0; i < r.length; i += 2) { x += r[i]; y += r[i + 1]; out.set(vec(lat0 + y * unit, lon0 + x * unit), i / 2 * 3); }
      return out;
    });
  }
  // is a place inside a ring? (on the flat map of degrees: no ring of the land crosses its edge)
  function holds(p, lat, lon) {
    let inside = false;
    for (let i = 0, j = p.length - 3; i < p.length; j = i, i += 3) {
      const a = Math.asin(p[i + 2]) / RAD, b = Math.asin(p[j + 2]) / RAD;
      if ((a > lat) !== (b > lat)) { const x = Math.atan2(p[i + 1], p[i]) / RAD, y = Math.atan2(p[j + 1], p[j]) / RAD; if (lon < x + (y - x) * (lat - a) / (b - a)) { inside = !inside; } }
    }
    return inside;
  }
  // the borders and the names of the countries, from the map of the radio: a border is a side that two countries have in common
  let lines = null;
  const lands = [];
  function ringsOf(text) {   // the outlines of one country, in tenths of a degree: each point is written as a step from the one before
    const out = [];
    for (const ring of text.split('|')) {
      const n = ring.split(' ').map(Number), r = []; let x = 0, y = 0;
      for (let i = 0; i < n.length; i += 2) { x += n[i]; y += n[i + 1]; r.push([x, y]); }
      if (r.length > 2) { out.push(r); }
    }
    return out;
  }
  function boxOf(r) {   // -> [its area, the middle of it]
    const xs = r.map((p) => p[0]), ys = r.map((p) => p[1]), a = Math.min(...xs), b = Math.max(...xs), c = Math.min(...ys), d = Math.max(...ys);
    return [(b - a) * (d - c), [(c + d) / 20, (a + b) / 20]];
  }
  function borders() {
    if (lines) { return lines; }
    lines = [];
    const all = window.RadioMap || {}, sides = new Set(), list = [];
    for (const id of Object.keys(all)) {
      const rings = ringsOf(all[id][3]), big = rings.map(boxOf).sort((p, q) => q[0] - p[0])[0];   // its name stands on its largest part
      list.push(...rings);
      if (big) { lands.push({ v: vec(big[1][0], big[1][1]), names: all[id].slice(0, 3), size: Math.sqrt(big[0]) / 10 * 111 }); }
    }
    for (const r of list) {
      let open = null;
      r.forEach((p, i) => {
        const q = r[(i + 1) % r.length], back = q + '/' + p;
        if (!sides.has(back)) { sides.add(p + '/' + q); open = null; return; }
        if (!open) { open = [vec(p[1] / 10, p[0] / 10)]; lines.push(open); }
        open.push(vec(q[1] / 10, q[0] / 10));
      });
    }
    return lines;
  }
  // woods and fields, so that the ground is not one flat colour: only where they lie whole on land
  function fields(c, km) {
    const out = [[], []]; let s = 7;
    const dice = () => { s = (s * 16807) % 2147483647; return s / 2147483647; }, dry = (lat, lon) => c.reduce((a, p) => a !== holds(p, lat, lon), false);
    return (lat, lon) => {
      for (let i = 0; i < 90; i++) {
        const a = lat + (dice() - 0.5) * km / 27, o = lon + (dice() - 0.5) * km / 27 / Math.cos(lat * RAD), size = km * (0.035 + dice() * 0.06), p = [];
        for (let k = 0; k < 9; k++) { p.push(ahead(a, o, k * 40, size * (0.65 + dice() * 0.5))); }
        if (p.every((q) => dry(q[0], q[1]))) { const ring = new Float64Array(27); p.forEach((q, k) => ring.set(vec(q[0], q[1]), k * 3)); out[i % 2].push(ring); }
      }
      return out;
    };
  }
  let world = null; const near = {};
  function around(id) {
    if (!near[id]) {
      const [box, coast, towns] = LAND.near[id], lat = (box[1] + box[3]) / 2, lon = (box[0] + box[2]) / 2;
      near[id] = {
        lat, lon, shore: [], km: (box[3] - box[1]) / 2 * 111.2 / 2.1, land: rings(coast, 0.01, lon, lat), towns,
        box: rings([[0, 0, box[2] - box[0], 0, 0, box[3] - box[1], box[0] - box[2], 0]], 1, box[0], box[1])
      };
      const c = near[id]; c.shore = c.land.filter((p) => p.length > 180); c.fields = fields(c.land, c.km)(lat, lon);   // a small lake has no beach
    }
    return near[id];
  }

  // cam = {lat, lon, r}: the place in the middle and how many px the Earth's radius has; mid = where the middle is on the screen
  function view(g, w, h) {
    let e = null, n = null, u = null, r = 1, cx = 0, cy = 0;
    // has this ring any point on the side we see, and any behind?
    function sides(p) {
      let seen = false, hidden = false;
      for (let i = 0; i < p.length && !(seen && hidden); i += 3) { if (p[i] * u[0] + p[i + 1] * u[1] + p[i + 2] * u[2] > 0) { seen = true; } else { hidden = true; } }
      return { seen, hidden };
    }
    function rim(from, to) {   // along the edge of the Earth, the short way
      let d = to - from; if (d > Math.PI) { d -= 2 * Math.PI; } else if (d < -Math.PI) { d += 2 * Math.PI; }
      for (let k = 1, m = Math.ceil(Math.abs(d) / 0.06); k < m; k++) { const a = from + d * k / m; g.lineTo(cx + Math.cos(a) * r, cy - Math.sin(a) * r); }
    }
    function ring(p) {
      let was = null;
      for (let i = 0; i < p.length; i += 3) {
        let x = p[i] * e[0] + p[i + 1] * e[1], y = p[i] * n[0] + p[i + 1] * n[1] + p[i + 2] * n[2];
        if (p[i] * u[0] + p[i + 1] * u[1] + p[i + 2] * u[2] < 0) {   // behind the Earth: at its rim, and along it
          const to = Math.atan2(y, x);
          if (was !== null) { rim(was, to); }
          was = to; x = Math.cos(to); y = Math.sin(to);
        } else { was = null; }
        if (i) { g.lineTo(cx + x * r, cy - y * r); } else { g.moveTo(cx + x * r, cy - y * r); }
      }
      g.closePath();
    }
    const V = {
      look(cam, x, y) {
        const a = cam.lat * RAD, o = cam.lon * RAD, sa = Math.sin(a), ca = Math.cos(a), so = Math.sin(o), co = Math.cos(o);
        e = [-so, co, 0]; n = [-sa * co, -sa * so, ca]; u = [ca * co, ca * so, sa]; r = cam.r; cx = x; cy = y;
      },
      at(v) { return [cx + r * (v[0] * e[0] + v[1] * e[1]), cy - r * (v[0] * n[0] + v[1] * n[1] + v[2] * n[2]), v[0] * u[0] + v[1] * u[1] + v[2] * u[2]]; },
      put: (lat, lon) => V.at(vec(lat, lon)),
      fill(list, colour, shore) {   // shore: only the line along the coast, that wide
        const under = place([-u[0], -u[1], -u[2]]); let turned = false;
        g.beginPath();
        for (const p of list) {
          const side = sides(p);
          if (!side.seen) { continue; }
          if (side.hidden && holds(p, under[0], under[1])) { turned = !turned; }   // a land that also lies under our feet, on the far side: pressed on the rim it would fill the wrong side
          ring(p);
        }
        if (turned) { g.moveTo(cx + r, cy); g.arc(cx, cy, r, 0, Math.PI * 2); g.closePath(); }
        if (shore) { g.strokeStyle = colour; g.lineWidth = shore; g.lineJoin = 'round'; g.stroke(); return; }
        g.fillStyle = colour; g.fill('evenodd');
      },
      // detail = 0..1: how much of the fine map of the city `id` lies over the rough one of the world
      earth(id, detail, flat) {   // flat = this near, the sea of the whole Earth and the one of the fine map are one
        const sky = g.createLinearGradient(0, 0, 0, h), sea = g.createRadialGradient(cx - r * 0.35, cy - r * 0.4, 0, cx, cy, r);
        sky.addColorStop(0, SKY[0]); sky.addColorStop(1, SKY[1]); sea.addColorStop(0, SEA[0]); sea.addColorStop(1, SEA[1]);
        if (!world) { world = rings(LAND.world, 0.02, 0, 0); }
        const near = g.createLinearGradient(0, 0, w, h);   // the light comes from above on the left
        near.addColorStop(0, '#74d0e3'); near.addColorStop(1, '#3d9cc4');
        if (flat) { g.fillStyle = near; g.fillRect(0, 0, w, h); } else {
          g.fillStyle = sky; g.fillRect(0, 0, w, h);
          g.fillStyle = 'rgba(255,255,255,.45)'; g.beginPath(); g.arc(cx, cy, r + 9, 0, Math.PI * 2); g.fill();   // the air round the Earth
          g.fillStyle = sea; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill();
        }
        V.fill(world, GROUND);
        if (detail > 0) {
          const c = around(id); g.globalAlpha = detail;
          V.fill(c.box, flat ? near : sea); V.fill(c.shore, SHORE, 5); V.fill(c.land, GROUND); V.fill(c.fields[0], FIELDS[0]); V.fill(c.fields[1], FIELDS[1]); g.globalAlpha = 1;
        }
        V.borders();
      },
      borders() {
        g.beginPath();
        for (const l of borders()) {
          let pen = false;
          for (const v of l) {
            const p = V.at(v); if (p[2] < 0 || p[0] < -400 || p[0] > w + 400 || p[1] < -400 || p[1] > h + 400) { pen = false; continue; }
            if (pen) { g.lineTo(p[0], p[1]); } else { g.moveTo(p[0], p[1]); pen = true; }
          }
        }
        g.lineJoin = g.lineCap = 'round'; g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 4; g.stroke(); g.strokeStyle = BORDER; g.lineWidth = 1.5; g.setLineDash([6, 4]); g.stroke(); g.setLineDash([]);
      },
      // the countries large enough here for their name: [x, y, [es, en, pt]]
      names(top) { borders(); return lands.filter((c) => c.size / KM * r > 70).map((c) => { const p = V.at(c.v); return [p[0], p[1], c.names, p[2]]; }).filter((p) => p[3] > 0.2 && p[0] > 40 && p[0] < w - 40 && p[1] > top && p[1] < h); },
      line(points, upto, colour, width, dy) {   // upto = 0..1 of the way
        const last = clamp(upto) * (points.length - 1), k = Math.floor(last), f = last - k; let pen = false;
        g.beginPath();
        const go = (v) => { const p = V.at(v); if (p[2] < 0) { pen = false; return; } if (pen) { g.lineTo(p[0], p[1] + dy); } else { g.moveTo(p[0], p[1] + dy); pen = true; } };
        for (let i = 0; i <= k; i++) { go(points[i]); }
        if (f > 0) { const a = points[k], b = points[k + 1]; go([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]); }
        g.lineCap = g.lineJoin = 'round'; g.strokeStyle = colour; g.lineWidth = width; g.stroke();
      }
    };
    return V;
  }

  // the camera that shows all these points inside a width and a height
  function frame(points, w, h, most, least) {
    const a = points[0], b = points[points.length - 1]; let m = [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
    if (Math.hypot(m[0], m[1], m[2]) < 0.2) { m = points[points.length >> 1]; }
    let [lat, lon] = place(m), r = most;
    for (let turn = 0; turn < 2; turn++) {   // the second time from the middle of what the first one saw
      const V = view(null, 0, 0); V.look({ lat, lon, r: 1 }, 0, 0);
      let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
      for (const v of points) { const p = V.at(v); x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
      r = Math.min(most, w / Math.max(1e-6, x1 - x0), h / Math.max(1e-6, y1 - y0));
      if (!turn && x1 - x0 < 1.2 && y1 - y0 < 1.2) { const x = (x0 + x1) / 2, y = (y0 + y1) / 2, d = Math.hypot(x, y); if (d > 1e-6) { [lat, lon] = ahead(lat, lon, Math.atan2(x, -y) / RAD, Math.asin(Math.min(1, d)) * KM); } }
    }
    return { lat, lon, r: Math.max(least, r) };
  }

  // the way from one camera to another, u = 0..1: the size grows evenly and the place goes with it, so nothing swings
  function between(a, b, u) {
    const r = a.r * Math.pow(b.r / a.r, u), f = Math.abs(Math.log(b.r / a.r)) < 0.05 ? u : clamp((1 / r - 1 / a.r) / (1 / b.r - 1 / a.r));
    let d = (b.lon - a.lon) % 360; if (d > 180) { d -= 360; } else if (d < -180) { d += 360; }
    return { lat: a.lat + (b.lat - a.lat) * f, lon: a.lon + d * f, r };
  }

  // an airliner from above, nose up, 2 long
  const HALF = [[0.1, -0.78], [0.115, -0.3], [0.97, 0.3], [0.97, 0.44], [0.115, 0.16], [0.085, 0.6], [0.38, 0.84], [0.38, 0.95], [0, 0.86]];
  function body(g, x, y, size, angle) {
    g.save(); g.translate(x, y); g.rotate(angle); g.scale(size, size); g.beginPath(); g.moveTo(0, -1); g.quadraticCurveTo(0.09, -0.96, 0.1, -0.78);
    for (let i = 1; i < HALF.length; i++) { g.lineTo(HALF[i][0], HALF[i][1]); }
    for (let i = HALF.length - 2; i >= 0; i--) { g.lineTo(-HALF[i][0], HALF[i][1]); }
    g.quadraticCurveTo(-0.09, -0.96, 0, -1); g.closePath(); g.restore();
  }
  // seen from above: its shadow on the ground, a dark edge, the white body, engines, and wing tips and tail in its colour
  function plane(g, x, y, size, angle, colour, tips) {
    body(g, x + size * 0.32, y + size * 0.5, size * 0.9, angle); g.fillStyle = 'rgba(12,45,60,.28)'; g.fill();
    body(g, x, y, size, angle); g.lineJoin = 'round'; g.lineWidth = Math.max(3, size * 0.2); g.strokeStyle = INK; g.stroke();
    g.fillStyle = colour; g.fill();
    g.save(); g.translate(x, y); g.rotate(angle); g.scale(size, size);
    for (const s of [-1, 1]) {
      g.fillStyle = INK; g.fillRect(s * 0.42 - 0.055, -0.16, 0.11, 0.24);
      g.fillStyle = tips; g.beginPath(); g.moveTo(s * 0.72, 0.105); g.lineTo(s * 0.97, 0.3); g.lineTo(s * 0.97, 0.44); g.lineTo(s * 0.72, 0.361); g.closePath(); g.fill();
      g.beginPath(); g.moveTo(s * 0.08, 0.62); g.lineTo(s * 0.38, 0.84); g.lineTo(s * 0.38, 0.95); g.lineTo(0, 0.86); g.lineTo(0, 0.55); g.closePath(); g.fill();
    }
    g.fillStyle = INK; g.fillRect(-0.055, -0.84, 0.11, 0.09);
    g.restore();
  }

  window.PlanesGlobe = { vec, ahead, arc, around, view, frame, between, plane, clamp, KM };
}());
