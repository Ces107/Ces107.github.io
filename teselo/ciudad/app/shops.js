// Teselo 1.9.0 «Ciudad»: the blocks my levels built, in the colours they have on Inicio, and the shops the player opened on the ground floors of their own blocks (game/street-shops.js), painted by the
// game's own painter (game/shopfronts.js) as each house is painted. A block lost in a duel shows none: it belongs to its winner.
(function () {
  'use strict';
  const M = window.M, Z = window.TzShops;
  if (!M || !Z) return;
  M.loaded.push('shops');
  const LEAST = 10;   // px: a shop front narrower than this on the screen is not painted
  const edge = (a, z, x, y) => { const dx = z[0] - a[0], dy = z[1] - a[1], u = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(a[0] + dx * u - x, a[1] + dy * u - y); };
  // the wall of the outline p nearest to a point -> [metres, its number]
  function wallBy(p, x, y) {
    let best = [1e9, 0];
    for (let i = 0; i < p.length - 1; i++) { const d = edge(p[i], p[i + 1], x, y); if (d < best[0]) best = [d, i]; }
    return best;
  }
  // what the player put on the roofs of the block k (game/roofs.js): b.roof = [x, y, turn, scale, id], metres. M.roofsVer: another one, for the city in real light
  M.roofsVer = 0;
  function roofs(l, all) {
    for (const r of all || []) {
      const in1 = (b) => M.scape && M.scape.inside && M.scape.inside(b.p, r[0], r[1]), far = (b) => Math.hypot(b.m[0] - r[0], b.m[1] - r[1]);
      const free = l.filter((b) => !b.roof), at = free.find(in1) || free.sort((u, v) => far(u) - far(v))[0];
      if (at) at.roof = r;
    }
    M.roofsVer++;
  }
  // the houses of the block k wear the colours of the player's picture (the levels joined some and cut others), and its shops
  // theirs: another player's block, which keeps its owner's colour
  function dress(k, q, theirs) {
    const l = (k.b || []).map((i) => M.C.B[i]).filter((b) => b && b.m && b.p);
    for (const b of l) {
      delete b.shop;
      delete b.sign;
      delete b.face;
      delete b.roof;
      delete b.home;
      let bd = 1e9, col = -1;
      for (const [n0, [c, ...polys]] of q.walls.entries()) {
        for (const f of polys) {
          let x = 0, y = 0;
          const n = f.length / 2;
          for (let i = 0; i < n; i++) { x += f[i * 2] / n; y += f[i * 2 + 1] / n; }
          const d = Math.hypot(b.m[0] - x, b.m[1] - y);
          if (d < bd) { bd = d; col = c; b.face = (q.faces || [])[n0]; b.home = (q.rooms || [])[n0] || 0; }
        }
      }
      if (!theirs && M.COL[col]) b.c = M.COL[col];
    }
    for (const [x, y, id, sign] of q.shops) {   // sign: the words the player wrote on it, on this phone only
      const at = l.filter((b) => !b.shop).map((b) => [...wallBy(b.p, x, y), b]).sort((u, v) => u[0] - v[0])[0];
      if (at) { at[2].shop = id; at[2].shopWall = at[1]; at[2].sign = sign || ''; }
      Z.pic(id, M.kick);
    }
    roofs(l, q.roofs);
  }
  function read(e) {
    if (!M.B || !M.B.blocks) return;
    const C = M.C;
    Promise.resolve(M.B.blocks(e.id)).then((all) => {
      if (M.C !== C) return;               // another city meanwhile
      const l = Object.keys(all).filter((i) => C.K[i]);
      for (const i of l) dress(C.K[i], all[i]);
      if (l.length && M.look && M.look.retheme) M.look.retheme();   // the hour's light on the new colours
      if (M.light && M.light.redress) M.light.redress();            // the city in real light: the same façades and shops
      M.kick();
    }).catch((x) => M.report('shops', x));
  }
  function front(g, b, s, t) {
    if (!b || !b.shop || !s || !t || !(M.own(b.k) || b.k.worn) || (M.scape && M.scape.flat() < 0.5)) return;
    const up = s[0][1] - t[0][1], out = s.slice(0, -1), w = Z.wall(out, up, (i) => i !== b.shopWall) || Z.wall(out, up, b.pw ? (i) => b.pw[i + 1] : null);   // its own wall; turned away: the longest free one
    if (!w || w.z[0] - w.a[0] < LEAST) return;
    Z.front(g, w, b.shop, { im: Z.pic(b.shop, M.kick), name: b.sign && Z.read ? Z.read(b.sign) : null, sign: w.h < 5 ? 0 : Math.max(12, Math.min(26, w.h * 1.3)) });
  }
  // the other players' built blocks: what their owners chose comes with the map (owners[i].st, .h, .look); k.worn = what the block wears now
  function theirs() {
    const C = M.C, all = (M.world && M.world.owners) || {}, now = {}, ask = {};
    if (!C || !M.B || !M.B.others) return;
    for (const i of Object.keys(all)) { const o = all[i]; if (o && o.st && !o.mine && o.look && o.h && C.K[i] && !M.own(C.K[i])) now[i] = o.h + JSON.stringify(o.look); }
    let news = false;
    for (const [i, k] of C.K.entries()) {
      if (!k.worn || now[i] === k.worn) continue;
      for (const n of k.b || []) { const b = C.B[n]; if (b) { delete b.shop; delete b.sign; delete b.face; delete b.roof; } }   // changed hands, or its look
      k.worn = ''; news = true; M.roofsVer++;
    }
    for (const i of Object.keys(now)) if (!C.K[i].worn) ask[i] = { h: all[i].h, look: all[i].look };
    const l = Object.keys(ask).length ? M.B.others(C, M.sv.city, ask) : {};
    for (const i of Object.keys(l)) { dress(C.K[i], l[i], true); C.K[i].worn = now[i]; news = true; }
    if (!news) return;
    if (M.look && M.look.retheme) M.look.retheme();
    if (M.light && M.light.redress) M.light.redress();
    M.kick();
  }
  const seeTheirs = () => { try { theirs(); } catch (x) { M.report('shops others', x); } };
  M.on('world:sync', () => setTimeout(seeTheirs, 400));   // after the map has painted the new owners
  const base = M.bldAfter;
  M.bldAfter = (g, b, s, t) => { if (base) base(g, b, s, t); front(g, b, s, t); };
  // a painted façade has come: the houses are painted again with it
  if (window.TzFacades && window.TzFacades.ready) window.TzFacades.ready(() => { if (M.look && M.look.retheme) M.look.retheme(); M.kick(); });
  if (Z.waiting) Z.waiting(() => { if (M.light && M.light.redress) M.light.redress(); M.kick(); });   // the letters of the signs have come
  M.on('city:loaded', read);
  M.shops = { read: () => { if (M.sv.city) read({ id: M.sv.city }); } };   // back from the street page: what was chosen there
})();
