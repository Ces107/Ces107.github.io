/* Teselo 1.9.0 «Ciudad»: going down to your street. From one of the player's own blocks (its button in the block's sheet, meta.js) the camera
 * comes down like a kite landing, 1.4 s, and stands at the kerb before the player's houses, turned a little to their shops. The finger pulls the street towards you or
 * away (it keeps its weight and slows down by itself), sideways it turns your head up to 40 degrees. The way goes along the real
 * streets (C.G) from this block to the player's nearest ones; a block alone, or a town whose streets nobody drew: once round it.
 * A tap on a shop of yours opens it (the street page of the game), a tap on a neighbour greets. Back, or its button: up again, over the place
 * where you stood.  Who lives there: light/life.js. The picture is light/engine.js's; without it (a normal or light phone) the button opens the painted street page. HQ: city.walk */
(function () {
  'use strict';
  const M = window.M, LT = M && M.light;
  if (!LT || !LT.E) return;
  const E = LT.E, C2 = LT.city, T = M.T || ((es) => es);
  const EYE = 3.3, UP = 5 * Math.PI / 180, TILT = Math.PI / 2 + UP, D1 = 50, TURN = 13 * Math.PI / 180, D0 = 2500, HEAD = 40 * Math.PI / 180, STEP = 2;
  const cfg = () => { try { return !(M.B && M.B.cfg && M.B.cfg('city.walk', true) === false); } catch (e) { return true; } };
  const still = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const W = LT.walk = { on: false, may: cfg };
  let P = [], loop = false, s = 0, v = 0, yaw = 0, dir = 1, fly = null, pan = null, last = 0, k0 = null, until = 0, men = [], btn = null, cam = null, view = null, poll = 0;

  // ---------------- the way ----------------
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  function mine(k) {   // this block and then, each time, the nearest one left
    const l = M.play.filter((x) => x !== k && M.own(x)), out = [k];
    while (l.length && out.length < 7) {
      const at = M.mid(out[out.length - 1]);
      l.sort((a, b) => dist(M.mid(a), at) - dist(M.mid(b), at));
      if (dist(M.mid(l[0]), at) > 650) break;
      out.push(l.shift());
    }
    return out;
  }
  // the streets round those blocks as points at most 12 m apart, each with the ones it leads to
  function streets(list) {
    const G = M.C.G, N = [], cell = new Map(), m = 90;
    if (!G || !G.r) return N;
    const x0 = Math.min(...list.map((k) => k.x0)) - m, x1 = Math.max(...list.map((k) => k.x1)) + m, y0 = Math.min(...list.map((k) => k.y0)) - m, y1 = Math.max(...list.map((k) => k.y1)) + m;
    const link = (a, b, c) => { const d = dist(a.p, b.p) + c; a.to.push([b, d]); b.to.push([a, d]); };
    for (const [n, r] of G.r.entries()) {
      if (r[0] < 4) continue;
      const l = C2.ringOf(r, 2);
      let was = null;
      for (let i = 0; i < l.length; i++) {
        const a = l[Math.max(0, i - 1)], b = l[i], steps = i ? Math.max(1, Math.ceil(dist(a, b) / 12)) : 1;
        for (let j = 1; j <= steps; j++) {
          const p = [a[0] + (b[0] - a[0]) * j / steps, a[1] + (b[1] - a[1]) * j / steps];
          if (p[0] < x0 || p[0] > x1 || p[1] < y0 || p[1] > y1) { was = null; continue; }
          const q = { p, n, w: r[0], to: [], d: 1e9, from: null };
          if (was) link(was, q, 0);
          was = q;
          const cx = Math.floor(p[0] / 8), cy = Math.floor(p[1] / 8);
          for (let u = -1; u < 2; u++) for (let o = -1; o < 2; o++) for (const z of cell.get((cy + o) * 65536 + cx + u) || []) if (z.n !== n && dist(z.p, p) < 7) link(z, q, 3);
          const key = cy * 65536 + cx;
          if (!cell.has(key)) cell.set(key, []);
          cell.get(key).push(q);
          N.push(q);
        }
      }
    }
    return N;
  }
  const hull = (k) => E.hulls[k.i] || [];
  function toHull(h, p) {
    let d = 1e9;
    for (let i = 0; i < h.length; i++) {
      const a = h[i], b = h[(i + 1) % h.length], dx = b[0] - a[0], dy = b[1] - a[1], u = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
      d = Math.min(d, Math.hypot(a[0] + dx * u - p[0], a[1] + dy * u - p[1]));
    }
    return d;
  }
  // the point of the street before a block: near its houses, on the wider street of two
  function door(N, k) {
    let best = null, bd = 45;
    for (const q of N) { const d = toHull(hull(k), q.p) - Math.min(6, q.w * 0.4); if (d < bd) { bd = d; best = q; } }
    return best;
  }
  function between(N, a, b) {
    for (const q of N) { q.d = 1e9; q.from = null; }
    const open = new Set([a]);
    a.d = 0;
    while (open.size) {
      let c = null;
      for (const q of open) if (!c || q.d < c.d) c = q;
      if (c === b) break;
      open.delete(c);
      for (const [z, d] of c.to) if (c.d + d < z.d) { z.d = c.d + d; z.from = c; open.add(z); }
    }
    if (b.d > 1500) return null;
    const out = [];
    for (let q = b; q; q = q.from) out.unshift(q.p);
    return out;
  }
  function even(l, closed) {   // a point every two metres
    const o = [l[0]], src = closed ? [...l, l[0]] : l;
    let left = STEP;
    for (let i = 1; i < src.length; i++) {
      const a = src[i - 1], b = src[i], d = dist(a, b);
      let at = left;
      for (; at < d; at += STEP) o.push([a[0] + (b[0] - a[0]) * at / d, a[1] + (b[1] - a[1]) * at / d]);
      left = at - d;
    }
    return o;
  }
  // round corners: each point the middle of the ones five metres before and after it, twice
  function round(l, closed) {
    const n = l.length;
    for (let t = 0; t < 2; t++) l = l.map((p, i) => {
      const w = closed ? 3 : Math.min(3, i, n - 1 - i);
      let x = 0, y = 0;
      for (let j = -w; j <= w; j++) { const q = l[(i + j + n) % n]; x += q[0]; y += q[1]; }
      return [x / (2 * w + 1), y / (2 * w + 1)];
    });
    return l;
  }
  function way(k) {
    const list = mine(k), N = list.length > 1 ? streets(list) : [], out = [];
    let at = N.length ? door(N, k) : null;
    if (at) {
      out.push(at.p);
      for (const x of list.slice(1)) {
        const to = door(N, x), l = to && between(N, at, to);
        if (l) { out.push(...l.slice(1)); at = to; }
      }
    }
    let len = 0;
    for (let i = 1; i < out.length; i++) len += dist(out[i - 1], out[i]);
    loop = len < 70;
    if (!loop) return round(even(out, false), false);
    const h = hull(k), r = C2.move(h, h.map(() => -6), C2.area(h) > 0 ? 1 : -1) || h;
    return round(even(r, true), true);
  }
  const wrap = (i) => { const n = P.length; return loop ? ((i % n) + n) % n : Math.max(0, Math.min(n - 1, i)); };
  /* the player's side of the way: at each point on which hand their houses are (1 right, -1 left, between them where it changes), how wide the
     street is and how far the houses stand from its middle; Q = where one walks, just off the kerb */
  let Q = [], H = null;
  function sides(k) {
    const l = mine(k).map(hull).filter((h) => h.length > 2), n = P.length, dirOf = (i) => { const a = P[wrap(i - 2)], b = P[wrap(i + 2)], d = dist(a, b) || 1; return [(b[0] - a[0]) / d, (b[1] - a[1]) / d]; }, U = P.map((p, i) => dirOf(i));
    const S = (M.C.G && !loop ? M.C.G.r : []).filter((r) => r[0] >= 4).map((r) => ({ w: r[0] / 2, p: C2.ringOf(r, 2) })).filter((s) => s.p.some((q) => P.some((p, i) => i % 12 === 0 && dist(p, q) < 160)));
    const line = (s, p) => { let d = 1e9; for (let i = 1; i < s.p.length; i++) { const a = s.p[i - 1], b = s.p[i], dx = b[0] - a[0], dy = b[1] - a[1], u = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1))); d = Math.min(d, Math.hypot(a[0] + dx * u - p[0], a[1] + dy * u - p[1])); } return d; };
    const near = (p) => Math.min(...l.map((h) => toHull(h, p))), side = [], half = [], wall = [];
    let was = 0;
    P.forEach((p, i) => {
      const u = U[i], r = near([p[0] - u[1] * 5, p[1] + u[0] * 5]), z = near([p[0] + u[1] * 5, p[1] - u[0] * 5]);
      if (Math.min(r, z) < 26 && Math.abs(r - z) > 1.5 && !(was && Math.abs(r - z) < 7 && Math.min(r, z) < 14)) was = r < z ? 1 : -1;   // houses of mine on both hands: stay on this one
      side.push(was); wall.push(Math.min(18, near(p)));
      let w = loop ? 1.5 : 3;
      if (!loop && i % 3 === 0) { let bd = 4; for (const s of S) { const d = line(s, p); if (d < bd) { bd = d; w = s.w; } } } else if (i) w = half[i - 1];
      half.push(w);
    });
    const first = side.find((v) => v) || 1, soft = (a, m) => a.map((v, i) => { let t = 0; for (let j = -m; j <= m; j++) t += a[wrap(i + j)]; return t / (2 * m + 1); });
    H = { side: soft(side.map((v) => v || first), 9), half: soft(half, 4), wall: soft(wall, 3), U };
    Q = round(P.map((p, i) => spot(i, Math.max(0, H.half[i] - 1.7))), loop);
  }
  // o metres from the middle towards the player's houses (minus: the other way), at the point i of the way
  function spot(i, o) { const j = Math.floor(i), t = i - j, a = P[wrap(j)], b = P[wrap(j + 1)], u = H.U[wrap(j)], s = H.side[wrap(j)] * o; return [a[0] + (b[0] - a[0]) * t - u[1] * s, a[1] + (b[1] - a[1]) * t + u[0] * s]; }
  function place(at) {
    const i = Math.floor(at / STEP), u = at / STEP - i, a = Q[wrap(i)], b = Q[wrap(i + 1)];
    return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
  }
  function facing(at) { const a = place(at - 5), b = place(at + 7), d = dist(a, b) || 1; return [(b[0] - a[0]) / d * dir, (b[1] - a[1]) / d * dir]; }
  const end = () => (P.length - 1) * STEP;

  // ---------------- the neighbours at their doors ----------------
  const up = (n) => { try { return window.parent !== window ? window.parent[n] : null; } catch (e) { return null; } };
  const recs = () => { const S = up('TzStreet'); try { return S ? S.state().L.filter((e) => e.c === M.sv.city) : []; } catch (e) { return []; } };
  W.rec = (k) => recs().find((e) => e.b === k.i) || null;
  function people() {
    const S = up('TzStreet'), out = [];
    let who = [];
    try { who = S ? (S.state().nb || {}).who || [] : []; } catch (e) { who = []; }
    men = out;
    // the free doors of a block, the nearest to the way first; q: metres along the wall from its middle
    const doors = (k, q) => E.houses.filter((o) => o.b.k === k).map((o) => LT.wallOf(o)).filter(Boolean).map((w) => {
      const x = w.x + w.n[0] * 1.7 + w.u[0] * q, y = w.y + w.n[1] * 1.7 + w.u[1] * q;
      return { d: Math.min(...Q.filter((p, j) => j % 4 === 0).map((p) => Math.hypot(p[0] - x, p[1] - y))), x, y, n: w.n, wx: w.x + w.n[0] * 0.16 - w.u[0] * 2, wy: w.y + w.n[1] * 0.16 - w.u[1] * 2 };
    }).filter((p) => p.d <= 45 && !out.some((m) => Math.hypot(m.x - p.x, m.y - p.y) < 4)).sort((a, b) => a.d - b.d);
    // the people born in the street, whoever the day is about first, three a block (1.9.0 L9 F1: game/life.js); then the neighbours
    const F = up('TzLife');
    for (const e of recs()) {
      const k = M.C.K[e.b];
      let l = [];
      try { l = F && k && M.own(k) ? F.at(e).filter((r) => r.age > 0 && F.face(r.id)).sort((a, b) => b.score - a.score).slice(0, 3) : []; } catch (x) { l = []; }
      for (const r of l) { const p = doors(k, -3)[0]; if (p && out.length < 9) out.push({ x: p.x, y: p.y, n: p.n, id: r.id, life: r, pic: F.face(r.id).replace(/^.*\/|\.webp$/g, '') }); }
    }
    for (const [i, id] of who) {
      const e = recs().find((x) => x.i === i), k = e && M.C.K[e.b], p = k && M.own(k) ? doors(k, 3)[0] : null;
      if (!p) continue;
      const win = id === 'twins';
      out.push({ x: win ? p.wx : p.x, y: win ? p.wy : p.y, n: p.n, id, win });
    }
  }
  function greet(id) {
    const N = up('TzNeighbours');
    if (!N) return;
    const a = N.now(), L = M.lang || 'es', name = N.rules.nameOf(id, M.cc || 'ES', L);
    if (a && a.who === id && a.say) { if (!N.open || !N.open()) M.toast(a.name + ': ' + a.say.join(''), 5200); return; }
    M.toast(id === 'twins' ? T('¡Hola! Somos ' + name + '.', 'Hi! We are ' + name + '.', 'Oi! Somos ' + name + '.') : T('¡Hola! Soy ' + name + '.', 'Hi! I am ' + name + '.', 'Oi! Eu sou ' + name + '.'), 3000);
  }
  // the game's street page over the city; when it closes, what was chosen there is on the houses
  W.page = (e) => {
    const S = up('TzShopStreet');
    if (!S || S.open(e || null) === false) return false;
    clearInterval(poll);
    let seen = false, n = 0;
    poll = setInterval(() => {
      let there = false;
      try { there = !!window.parent.document.querySelector('.tz-stv'); } catch (x) { there = false; }
      if (there) seen = true;
      if (seen ? there : ++n < 20) return;
      clearInterval(poll);
      if (M.shops) M.shops.read();
    }, 300);
    return true;
  };

  // ---------------- down, along, up ----------------
  const ease = (u) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2), mix = (a, b, u) => a + (b - a) * u;
  const turnTo = (a, b) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a));
  // e: 0 = the map as it was, 1 = in the street
  function eye(e) {
    const p = place(s), h = facing(s), r1 = Math.atan2(-h[0], -h[1]), tx = p[0] + h[0] * D1 * Math.cos(UP), ty = p[1] + h[1] * D1 * Math.cos(UP), tz = EYE + D1 * Math.sin(UP);
    const c = M.cam, f1 = 0.95 * Math.sqrt(M.W * M.H), z1 = f1 / D1, D = D0 * Math.pow(D1 / D0, e), z = c.z * Math.pow(z1 / c.z, e), off = (1 - e) * c.z / z, sway = Math.sin(e * Math.PI * 2) * (1 - e) * 0.07;
    const x = tx + (c.x - tx) * off, y = ty + (c.y - ty) * off, r = mix(c.r, turnTo(c.r, r1), e) + (e < 1 ? sway : 0), t = mix(c.t, TILT, e * e * (3 - 2 * e)), cy = mix(c.cy, 0.5, e), st = Math.sin(t), F = [-Math.sin(r) * st, -Math.cos(r) * st, -Math.cos(t)];
    // the last stretch: the head turns to the player's houses, on the spot
    const l = Math.max(0, (e - 0.72) / 0.28), turn = (yaw - TURN * H.side[wrap(Math.round(s / STEP))]) * l * l * (3 - 2 * l);
    const q = LT.eyeView({ x: x - F[0] * D, y: y - F[1] * D, z: Math.max(2, tz * e - F[2] * D), r: r + turn, t, f: z * D, cy, near: Math.max(0.4, (D - 60) * 0.45), far: D + 2700 }, M.W, M.H), far = Math.max(0, D - D1), R = Math.min(85 + far * 0.4, 0.75 * Math.max(M.W, M.H / 0.6) / z + 60);
    q.extra = far; q.at = q.eye.map((o, i) => o + F[i] * far);
    q.pts = [[-R, -R], [R, -R], [-R, R], [R, R]].flatMap(([a, b]) => [[x + a, y + b, 0], [x + a, y + b, 45]]);
    return q;
  }
  // -> did somebody in the street move
  W.step = (now) => {
    const dt = Math.min(50, Math.max(0, now - last));
    last = now;
    if (fly) {
      const u = Math.min(1, (now - fly.t0) / fly.ms), e = ease(u);
      view = eye(fly.up ? 1 - e : e);
      life(dt, now);
      if (u < 1) return false;
      const was = fly;
      fly = null;
      if (was.up) { W.end(); return false; }
      if (!still) v = 0.011 * dir;   // a few steps by itself: it can be walked
    }
    if (!pan) {
      s += v * dt; v *= Math.exp(-dt / 420);
      if (Math.abs(v) < 0.0004) v = 0; else yaw *= Math.exp(-dt * Math.abs(v) * 0.16);   // walking on, the head comes back to the street
    }
    if (loop) { const n = P.length * STEP; if (s < 0) s += n; if (s >= n) s -= n; } else if (s < 0 || s > end()) { s = Math.max(0, Math.min(end(), s)); v = 0; }
    view = eye(1);
    return life(dt, now);
  };
  const life = (dt, now) => LT.life.step(dt, !still && now < until, view.eye);
  W.settled = () => !fly && !LT.life.busy();
  W.view = () => view || eye(1);
  // from the block k down to its street -> false: not here (the sheet's button opens the painted street then)
  W.start = (k) => {
    if (W.on || !LT.on || !E.P.solidW || M.scene !== 'map' || M.cur) return false;
    P = way(k); k0 = k;
    if (P.length < 8) return false;
    sides(k);
    // before its houses, where the street ahead is straight; a loop: also on the side that looks at the map's viewer
    s = 0; dir = 1;
    let bd = 1e9;
    for (let i = 0, n = loop ? P.length : Math.min(P.length * 0.6, 130); i < n; i += 2) {
      const a = facing(i * STEP), b = facing(i * STEP + 28), d = (1 - a[0] * b[0] - a[1] * b[1]) * 60 + Math.min(30, toHull(hull(k), P[i])) - ((E.fronts || []).some((q) => { const o = spot(i, H.half[i]), t = (q.x - o[0]) * a[0] + (q.y - o[1]) * a[1]; return t > 8 && t < 24 && dist(o, [q.x, q.y]) < 27; }) ? 26 : 0) + (loop ? -(P[i][0] + P[i][1]) * 0.05 : i * 0.05);
      if (d < bd) { bd = d; s = i * STEP; }
    }
    v = yaw = 0; pan = null; last = performance.now();
    fly = { t0: last, ms: still ? 1 : 1400, up: false };
    view = eye(0);
    W.on = true; until = last + 20000;
    const N = up('TzNew'); if (N) N.count('walk', 'used');
    people();
    LT.life.start({ P, step: STEP, side: H.side, half: H.half, wall: H.wall, spot, fronts: (E.fronts || []).filter((q) => P.some((p, i) => i % 4 === 0 && dist(p, [q.x, q.y]) < 28)) }, men);
    document.body.classList.add('mu-s-walk');
    button();
    M.go('walk');
    M.kick();
    plane();
    return true;
  };
  W.up = () => {
    if (!W.on || (fly && fly.up)) return;
    const p = place(s);
    M.cam.x = p[0]; M.cam.y = p[1];   // up over the place where you stood
    fly = { t0: performance.now(), ms: still ? 1 : 1100, up: true };
    pan = null; v = 0;
    if (btn) btn.classList.remove('mu-open');
    if (cam) cam.classList.remove('mu-open');
    M.kick();
  };
  // 1.9.0 L8 I4: the airliner that is over this city now, once a walk, along its own heading (game/places.js: nobody is made up)
  let skyT = 0, skyOff = null;
  function plane() {
    clearTimeout(skyT); if (skyOff) skyOff(); skyOff = null;
    skyT = setTimeout(() => {
      const X = up('TzPlaces');
      if (!W.on || fly || !X || !X.sky) return;
      try {
        skyOff = X.sky(document.body, M.sv.city, { w: M.W, top: 70, foot: Math.max(150, M.H * 0.3), z: 5, flat: 0.45,
          dir: (trk) => { const a = facing(s), c = Math.cos(yaw), n = Math.sin(yaw), f = [a[0] * c - a[1] * n, a[0] * n + a[1] * c], x = -f[1] * Math.sin(trk * Math.PI / 180) - f[0] * Math.cos(trk * Math.PI / 180), d = Math.hypot(x, 0.14); return [x / d || 1, -0.14 / d]; } });
      } catch (e) { M.report('walk plane', e); }
    }, 2600);
  }
  W.end = () => {
    if (!W.on) return;
    clearTimeout(skyT); if (skyOff) skyOff(); skyOff = null;
    W.on = false; fly = pan = view = null; men = [];
    document.body.classList.remove('mu-s-walk');
    if (btn) btn.classList.remove('mu-open');
    if (cam) cam.classList.remove('mu-open');
    LT.life.end();
    E.gather = null; E.last = null;
    M.go('map');
    M.kick();
  };
  function button() {
    if (!btn) {
      btn = document.createElement('button');
      btn.type = 'button'; btn.className = 'mu-btn mu-walk-up';
      btn.addEventListener('click', W.up);
      document.getElementById('ui').append(btn);
      try { document.fonts.load('400 22px "GK Fredoka"').catch(() => {}); } catch (e) { /* old WebView */ }
    }
    btn.textContent = T('Volver al mapa', 'Back to the map', 'Voltar ao mapa');
    // 1.9.0 L9 F3: this street through the camera, where the player is (the page is the game's: game/here.js)
    const X = up('TzHere'), here = !!X && !!k0 && X.can(W.rec(k0));
    if (here && !cam) {
      cam = document.createElement('button');
      cam.type = 'button'; cam.className = 'mu-walk-cam';
      cam.innerHTML = '<svg viewBox="0 0 32 32" aria-hidden="true"><path fill="#4a2c17" d="M11.5 6h9l2 3.5H27a3 3 0 0 1 3 3V24a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3V12.500a3 3 0 0 1 3-3h4.500z"/><circle cx="16" cy="17.500" r="6.500" fill="#fffdf4"/><circle cx="16" cy="17.500" r="3.800" fill="#e0704f"/></svg>';
      cam.addEventListener('click', () => { const Y = up('TzHere'), e = k0 && W.rec(k0); if (!W.on || fly || !Y || !e) return; v = 0; Y.open(e); });
      document.getElementById('ui').append(cam);
    }
    if (cam) { cam.hidden = !here; cam.setAttribute('aria-label', T('Ver mi calle aquí', 'See my street here', 'Ver minha rua aqui')); }
    requestAnimationFrame(() => { btn.classList.add('mu-open'); if (cam) cam.classList.add('mu-open'); });
  }
  /* the button of one of my blocks (meta.js) -> [label, class, what it does] or null */
  W.button = (k) => {
    if (!cfg() || !k || !M.own(k)) return null;
    const e = W.rec(k), light = LT.on && !!E.P.solidW;
    if (!light && !(e && up('TzShopStreet'))) return null;
    const N = up('TzNew'); if (N && light) N.count('walk', 'met');
    return [T('Bajar a la calle', 'Go down to the street', 'Descer até a rua'), '', () => { if (!W.start(k)) W.page(e); }];
  };
  // what is under the finger: a shop front, a neighbour
  function hit(X, Y) {
    const m = view.m, px = (x, y, z) => { const w = m[3] * x + m[7] * y + m[11] * z + m[15]; return w < 1 ? null : [((m[0] * x + m[4] * y + m[8] * z + m[12]) / w + 1) * M.W / 2, (1 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / w) * M.H / 2, w]; };
    let best = null;
    const look = (x, y, z, size, f) => { const p = px(x, y, z); if (!p || p[2] > 75) return; const r = Math.max(30, size * M.W * 0.75 / p[2]); if (Math.hypot(p[0] - X, p[1] - Y) < r && (!best || p[2] < best.w)) best = { w: p[2], f }; };
    for (const q of E.fronts || []) if ((view.eye[0] - q.x) * q.n[0] + (view.eye[1] - q.y) * q.n[1] > 0) look(q.x, q.y, 2.2, 4, () => { const e = W.rec(q.k); if (e) W.page(e); });
    for (const q of men) look(q.x, q.y, q.win ? 7.2 : 1.1, 1.8, () => (q.life ? up('TzLife').open(q.id) : greet(q.id)));
    return best && best.f;
  }
  M.scenes.walk = {
    bare: true,
    step: () => W.on && (!!fly || !!v || LT.life.busy() || (!still && performance.now() < until)),   // people walk for twenty seconds after the last touch, as the cars do
    draw: () => false,
    down(e) { until = performance.now() + 20000; if (fly || pan) return; pan = { id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, far: false, t: performance.now(), v: 0 }; v = 0; },
    move(e) {
      if (!pan || e.pointerId !== pan.id) return;
      if (!pan.far && Math.hypot(e.clientX - pan.x0, e.clientY - pan.y0) < 8) return;
      const now = performance.now(), dy = pan.far ? e.clientY - pan.y : 0, dx = pan.far ? e.clientX - pan.x : 0, go = dy * 62 / M.H * dir, dt = Math.max(4, now - pan.t);
      pan.far = true; pan.x = e.clientX; pan.y = e.clientY; pan.t = now;
      s += go; pan.v = pan.v * 0.6 + go / dt * 0.4;
      yaw = Math.max(-HEAD, Math.min(HEAD, yaw + dx * 1.5 / M.W));
      M.kick();
    },
    up(e) {
      if (!pan || e.pointerId !== pan.id) return;
      const q = pan;
      pan = null; until = performance.now() + 20000;
      if (q.far) { v = performance.now() - q.t < 90 ? Math.max(-0.045, Math.min(0.045, q.v)) : 0; M.kick(); return; }
      const f = hit(e.clientX, e.clientY);
      if (f) { if (M.sfx) M.sfx('tap'); f(); }
    },
    cancel() { pan = null; M.kick(); },
    wheel(e) { if (!fly) { v = Math.max(-0.05, Math.min(0.05, v - Math.sign(e.deltaY) * 0.014 * dir)); M.kick(); } },
    back() { W.up(); return true; },
  };
  W.to = (n) => { const q = men[n]; if (!q) return false; let bd = 1e9; Q.forEach((p, i) => { const d = Math.abs(dist(p, [q.x, q.y]) - (q.win ? 14 : 9)); if (d < bd && (q.x - p[0]) * facing(i * STEP)[0] + (q.y - p[1]) * facing(i * STEP)[1] > 0) { bd = d; s = i * STEP; } }); v = 0; until = performance.now() + 2e4; M.kick(); return q.id + (q.win ? ' window' : ' door'); };   // gate.py
  W.state = () => ({ on: W.on, s, len: end(), loop, men: men.length, block: k0 && k0.i });
  M.loaded.push('walk');
})();
