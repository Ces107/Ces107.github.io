// Teselo 1.5.0 «Ciudad» sharing (S10): pictures a player wants to send.
//   «Mi ciudad»   a 1080x1350 PNG: the city from above in Teselo colours (the map's own block styles: my blocks in their
//                 trencadís, other players' in theirs, grey for nobody's), my flags, the city's emblem, «12 manzanas ·
//                 30 plantas · 3º en València», my robot's face, the Teselo mark. Offered when the player passes 3, 8, 15,
//                 25, 40 or 60 blocks in a city (one offer a day at most), and by M.share.posterButton() in any sheet.
//   capture card  a 1080x1080 PNG after a won block: the block big among its neighbours, its real name, the score, the dare.
//                 M.share.winButton(k) on the win sheet (duel.js).
//   night fight   an animated GIF of a robot-against-robot night fight (robot.js replay data), encoded with the game's
//                 own GIF maker (gamekit meta/replay.js GamekitReplay.encode). M.share.replayButton(o) on the replay sheet.
// The pictures are drawn on a canvas of the game's page (same origin: its «GK Fredoka» font) and shared as files through
// the game's Capacitor Share + Filesystem (as replay.js does); a browser gets navigator.share with the file, else a
// download. The text: one plain line, the challenge link of my tallest block (?city=&block=, S2/S1) and the Play link.
// API: coord/v140/API.md · journal coord/v140/S10-share.md
(function () {
  'use strict';
  const M = window.M;
  if (!M) return;
  M.loaded.push('share');
  const T = M.T, sv = M.sv;
  if (!sv.share || typeof sv.share !== 'object') sv.share = {};
  const S = sv.share;
  if (!S.at || typeof S.at !== 'object') S.at = {};   // {city: the highest milestone already offered}

  const PLAY = 'https://play.google.com/store/apps/details?id=io.github.ces107.teselo';
  const WEB = 'https://cesio.es/teselo/';
  const FONT = '"GK Fredoka", "Fredoka", ui-rounded, "SF Pro Rounded", Nunito, "Segoe UI", system-ui, sans-serif';
  const C = { bg0: '#1c2627', bg1: '#24393d', panel: '#142022', rim: '#2f4a4f', cream: '#f3efe7', ink: '#1d2b2e', white: '#ffffff',
    gold: '#ffd257', pill: '#202124', mute: '#9fb3b4', me: '#3f8fc9', grey: '#56676a', empty: '#121a1b',
    sky0: '#2aa39a', sky1: '#14616f', land: '#d3e8df', free: '#b4cec7', other: '#8fa9a8' };   // R3: the cards by day (a dark one is lost in a chat)
  const VIVID = ['#1fa99a', '#5590f0', '#eb9600', '#ef7444', '#9873ee', '#ec5a92', '#5aae3c'];   // the game's tile colours
  const MILESTONES = [8, 15, 25, 40, 60];

  // ---------------- the game's page (same origin) ----------------
  function host() {
    try {
      const p = window.parent;
      if (p && p !== window && p.document && p.document.body) return p;
    } catch (e) { /* another origin: this page */ }
    return window;
  }
  function canvas(w, h) {
    const c = host().document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  }
  const wait = (ms) => new Promise((ok) => { setTimeout(ok, ms); });
  function fontReady() {
    const f = host().document.fonts;
    if (!f || !f.load) return Promise.resolve();
    return Promise.race([f.load('400 80px "GK Fredoka"').catch(() => null), wait(700)]);
  }
  const IMGS = new Map();
  // an art sticker (art/...webp, relative to this page), or null when it does not load in 2.5 s
  function img(src) {
    return new Promise((ok) => {
      let im = IMGS.get(src);
      if (!im) {
        im = new Image();
        im.decoding = 'async';
        IMGS.set(src, im);
        im.src = src;
      }
      if (im.complete) { ok(im.naturalWidth ? im : null); return; }
      const done = () => ok(im.naturalWidth ? im : null);
      im.addEventListener('load', done, { once: true });
      im.addEventListener('error', () => ok(null), { once: true });
      setTimeout(done, 2500);
    });
  }

  // ---------------- drawing helpers ----------------
  function rr(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r);
    g.lineTo(x + w, y + h - r); g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    g.lineTo(x + r, y + h); g.quadraticCurveTo(x, y + h, x, y + h - r);
    g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y);
    g.closePath();
  }
  // one line of text that fits max px (the font shrinks to 60 % at most, then the text is cut with «…»)
  function text(g, s, x, y, o) {
    let size = o.size, str = String(s);
    g.font = size + 'px ' + FONT;
    while (o.max && g.measureText(str).width > o.max && size > o.size * 0.6) { size -= 2; g.font = size + 'px ' + FONT; }
    while (o.max && str.length > 3 && g.measureText(str).width > o.max) str = str.slice(0, -2) + '…';
    g.textAlign = o.align || 'left'; g.textBaseline = 'middle';
    if (o.edge) { g.lineJoin = 'round'; g.lineWidth = o.edgeW || size * 0.16; g.strokeStyle = o.edge; g.strokeText(str, x, y); }
    g.fillStyle = o.col || C.white;
    g.fillText(str, x, y);
    return g.measureText(str).width;
  }
  function shade(col, f) { return M.shade ? M.shade(col, f) : col; }
  function tile(g, x, y, s, col) {
    g.fillStyle = shade(col, 0.78); rr(g, x, y, s, s, s * 0.2); g.fill();
    g.fillStyle = col; rr(g, x, y, s, s - s * 0.12, s * 0.2); g.fill();
    g.fillStyle = 'rgba(255,255,255,.35)'; rr(g, x + s * 0.18, y + s * 0.1, s * 0.64, s * 0.14, s * 0.07); g.fill();
  }
  function daylight(g, w, h) {
    const lg = g.createLinearGradient(0, 0, 0, h);
    lg.addColorStop(0, C.sky0); lg.addColorStop(1, C.sky1);
    g.fillStyle = lg; g.fillRect(0, 0, w, h);
  }
  // the brand's blocky T (five tiles across, three down) + «Teselo» + the Play pill; a band of height 130 at y
  // x: T 180-310, «Teselo» 332-~580 (74 px), the pill 610-910
  function brand(g, w, y) {
    const s = 26, x0 = w / 2 - 360;
    for (let i = 0; i < 5; i++) tile(g, x0 + i * s, y + 14, s - 2, VIVID[(i + 5) % 7]);
    for (let j = 1; j <= 3; j++) tile(g, x0 + 2 * s, y + 14 + j * s, s - 2, VIVID[(j + 3) % 7]);
    text(g, 'Teselo', x0 + 5 * s + 22, y + 66, { size: 74, col: C.cream, edge: C.ink, edgeW: 10, max: 260 });
    g.fillStyle = C.white; rr(g, w / 2 + 70, y + 30, 300, 70, 35); g.fill();
    text(g, T('Gratis en Google Play', 'Free on Google Play', 'Grátis no Google Play'), w / 2 + 220, y + 66, { size: 28, col: C.ink, align: 'center', max: 270 });
  }

  // ---------------- the city as the map draws it, from a fixed camera ----------------
  function styleOf(k) {
    const st = M.blockStyle ? M.blockStyle(k) : { mine: !!M.own(k), col: null, base: C.grey, h: 1 };
    return { mine: st.mine, col: st.col, base: st.base || C.grey, h: Number(st.h) || 0.22 };
  }
  // the cards' colours by day: mine as the map paints them, everyone else's quiet (held ones darker), nobody's pale
  function dayStyle(k) {
    const st = styleOf(k);
    if (st.mine) return { ...st, h: Math.max(1, st.h) };
    const held = !!st.col || !!(M.blockStyle && M.blockStyle(k).owner);
    return { mine: false, col: held ? C.other : C.free, base: C.free, h: Math.max(0.3, Math.min(0.6, st.h)) };
  }
  function colourOf(b, st) {
    if (st.col) return st.col;
    if (st.mine && b.c) return lively(b.c);
    return st.base;
  }
  // the map's tile colours are soft for hours of play; on a picture seen for a second in a chat they need more colour
  const LIV = new Map();
  function lively(hex) {
    if (!/^#[0-9a-f]{6}$/i.test(hex)) return hex;
    let out = LIV.get(hex);
    if (!out) {
      const v = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)), m = (Math.max(...v) + Math.min(...v)) / 2;
      out = '#' + v.map((x) => Math.max(0, Math.min(255, Math.round(m + 14 + (x - m) * 1.55))).toString(16).padStart(2, '0')).join('');
      LIV.set(hex, out);
    }
    return out;
  }
  // list: buildings ({p, h, k, m, c}); box {x, y, w, h}; o {r, t, style(k), fit: the buildings the
  // camera frames (all of them), pad} -> the projection used (flags)
  function drawCity(g, list, box, o) {
    const c = Math.cos(o.r), s = Math.sin(o.r), ct = Math.cos(o.t), sn = Math.sin(o.t), sty = new Map();
    for (const b of list) if (!sty.has(b.k)) sty.set(b.k, (o.style || styleOf)(b.k));
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const b of o.fit && o.fit.length ? o.fit : list) {
      const hh = b.h * sty.get(b.k).h * sn;
      for (const p of b.p) {
        const u = p[0] * c - p[1] * s, v = (p[0] * s + p[1] * c) * ct;
        u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v - hh); v1 = Math.max(v1, v);
      }
    }
    const z = Math.min(box.w / Math.max(1, u1 - u0), box.h / Math.max(1, v1 - v0)) * (o.pad || 0.94);
    const ox = box.x + (box.w - (u1 - u0) * z) / 2, oy = box.y + (box.h - (v1 - v0) * z) / 2;
    const P = (x, y, h) => [ox + (x * c - y * s - u0) * z, oy + ((x * s + y * c) * ct - h * sn - v0) * z];
    const order = [...list].sort((a, b) => (a.m[0] * s + a.m[1] * c) - (b.m[0] * s + b.m[1] * c));
    for (const b of order) building(g, b, sty.get(b.k), P);
    return { P, z, sty };
  }
  // the walls that face the camera, far to near: [corner, next corner] (a courtyard's back walls hid the front ones)
  function wallsOf(base) {
    let area = 0;
    const out = [];
    for (let i = 1; i < base.length; i++) area += base[i - 1][0] * base[i][1] - base[i][0] * base[i - 1][1];
    for (let i = 1; i < base.length; i++) if ((base[i - 1][0] - base[i][0]) * area > 0) out.push([i - 1, i]);
    return out.sort((a, b) => base[a[0]][1] + base[a[1]][1] - base[b[0]][1] - base[b[1]][1]);
  }
  function quad(g, a, b, c, d) { g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.lineTo(c[0], c[1]); g.lineTo(d[0], d[1]); g.fill(); }
  // rows of windows on a wall of one of my buildings, when the picture is close enough to see them
  function windows(g, a, b, up) {
    const w = Math.hypot(b[0] - a[0], b[1] - a[1]), cols = Math.min(14, Math.floor(w / 26)), rows = Math.min(9, Math.floor(up / 30));
    if (cols < 1 || rows < 1) return;
    g.fillStyle = 'rgba(255,244,205,.62)';
    const at = (u, v) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u - up * v];
    for (let i = 0; i < cols; i++) {
      for (let j = 0; j < rows; j++) {
        const u = (i + 0.28) / cols, v = (j + 0.3) / rows, du = 0.44 / cols, dv = 0.46 / rows;
        quad(g, at(u, v), at(u + du, v), at(u + du, v + dv), at(u, v + dv));
      }
    }
  }
  function building(g, b, st, P) {
    const col = colourOf(b, st), h = b.h * st.h, n = b.p.length;
    const base = b.p.map((p) => P(p[0], p[1], 0)), top = b.p.map((p) => P(p[0], p[1], h)), up = base[0][1] - top[0][1];
    if (st.mine) {   // the shadow on the street
      g.fillStyle = 'rgba(20,60,60,.2)';
      g.beginPath();
      base.forEach((q, i) => (i ? g.lineTo(q[0] + up * 0.42, q[1] + up * 0.12) : g.moveTo(q[0] + up * 0.42, q[1] + up * 0.12)));
      g.fill();
    }
    for (const [i, j] of wallsOf(base)) {
      const lx = b.p[j][0] - b.p[i][0], ly = b.p[j][1] - b.p[i][1];
      g.fillStyle = shade(col, 0.52 + 0.26 * Math.abs(lx) / (Math.hypot(lx, ly) || 1));
      quad(g, base[i], base[j], top[j], top[i]);
      if (st.mine) windows(g, base[i], base[j], up);
    }
    g.fillStyle = col; g.strokeStyle = shade(col, 0.72); g.lineWidth = 1.2;
    g.beginPath(); g.moveTo(top[0][0], top[0][1]);
    for (let i = 1; i < n; i++) g.lineTo(top[i][0], top[i][1]);
    g.fill(); g.stroke();
  }
  // the map data's credit, on the picture itself (it leaves the game without the map screen's line)
  function credit(g, x, y) { text(g, '© OpenStreetMap', x, y, { size: 22, col: '#2f4a4f', edge: C.land, edgeW: 6 }); }
  function blockTop(k, sty) {
    let h = 0;
    for (const i of k.b || []) { const b = M.C.B[i]; if (b && b.p) h = Math.max(h, b.h); }
    return h * ((sty.get(k) || { h: 1 }).h);
  }
  // a pennant in my colour on each of my blocks (back to front)
  function flags(g, ks, cam, col) {
    const c = Math.cos(0.62), s = Math.sin(0.62);
    const list = [...ks].sort((a, b) => (mid(a)[0] * s + mid(a)[1] * c) - (mid(b)[0] * s + mid(b)[1] * c));
    const L = Math.max(34, Math.min(70, cam.z * 22));
    for (const k of list) {
      const m = mid(k), q = cam.P(m[0], m[1], blockTop(k, cam.sty));
      g.strokeStyle = C.white; g.lineWidth = Math.max(2.5, L * 0.07); g.lineCap = 'round';
      g.beginPath(); g.moveTo(q[0], q[1]); g.lineTo(q[0], q[1] - L); g.stroke();
      g.fillStyle = col; g.strokeStyle = C.white; g.lineWidth = Math.max(2, L * 0.05);
      g.beginPath(); g.moveTo(q[0], q[1] - L); g.lineTo(q[0] + L * 0.62, q[1] - L * 0.82); g.lineTo(q[0], q[1] - L * 0.62); g.closePath(); g.fill(); g.stroke();
    }
  }
  const mid = (k) => (M.mid ? M.mid(k) : [(k.x0 + k.x1) / 2, (k.y0 + k.y1) / 2]);

  // ---------------- what the player has ----------------
  function floorsOf(k) {
    try { return M.meta && M.meta.floors ? Number(M.meta.floors(k)) || 0 : 0; } catch (e) { return 0; }
  }
  function stats() {
    let n = 0, fl = 0, best = null, bestF = -1;
    const ks = [];
    for (const k of M.play || []) {
      if (!M.own(k)) continue;
      n++; ks.push(k);
      const f = floorsOf(k);
      fl += f;
      if (f > bestF) { bestF = f; best = k; }
    }
    const me = M.world && M.world.me, rank = me && me.rank > 0 ? Math.trunc(me.rank) : 0;
    return { n, fl, rank, best, ks };
  }
  const cityName = () => (M.cities && M.cities.name ? M.cities.name(sv.city) : sv.city);
  const myColor = () => { try { return (M.world && M.world.color && M.world.color()) || C.me; } catch (e) { return C.me; } };
  function face() {
    let r = null;
    try { r = M.robot && M.robot.me ? M.robot.me() : null; } catch (e) { r = null; }
    const f = M.look && M.look.faceOf ? M.look.faceOf(r) : 'calm';
    return { src: 'art/robots/' + f + '.webp', lvl: r && r.lvl ? Math.trunc(r.lvl) : 1 };
  }
  // es, en, pt; singular then plural
  const WORDS = { block: ['manzana', 'manzanas', 'block', 'blocks', 'quarteirão', 'quarteirões'], floor: ['planta', 'plantas', 'floor', 'floors', 'andar', 'andares'] };
  const count = (n, w) => { const x = WORDS[w], j = n === 1 ? 0 : 1; return n + ' ' + T(x[j], x[2 + j], x[4 + j]); };
  function numbersLine(st) {
    let s = count(st.n, 'block') + (st.fl ? ', ' + count(st.fl, 'floor') : '');
    if (st.rank) s += ', ' + T(st.rank + 'º en ' + cityName(), '#' + st.rank + ' in ' + cityName(), st.rank + 'º em ' + cityName());
    return s;
  }
  const blockName = (k) => (k.names && k.names[0]) || T('Manzana ', 'Block ', 'Quarteirão ') + (k.i + 1);
  const dareUrl = (k) => WEB + 'r/' + (/^[a-z]+$/.test(sv.city) ? sv.city + '/' : '') + '?city=' + encodeURIComponent(sv.city) + '&block=' + k.i;
  const playUrl = (src) => PLAY + '&referrer=utm_source%3D' + src;
  function portal() {
    const Sh = host().GamekitShare;   // gamekit meta/share.js: 'native' | 'web' | 'portal' (no store links there)
    return !!(Sh && typeof Sh.target === 'function' && Sh.target() === 'portal');
  }
  function withLinks(line, k, src) {
    if (portal()) return line;
    return line + (k ? '\n' + dareUrl(k) : '') + '\n' + playUrl(src);
  }

  // ---------------- «Mi ciudad» ----------------
  // what the poster's camera frames: my blocks where most of them are (the 70 % closest to their middle),
  // so a few far ones do not make all of them small
  function framed(all, own) {
    if (!own.size) return all;
    const ks = [...own], med = (j) => { const v = ks.map((k) => mid(k)[j]).sort((a, b) => a - b); return v[v.length >> 1]; };
    const x = med(0), y = med(1), far = (k) => Math.hypot(mid(k)[0] - x, mid(k)[1] - y);
    ks.sort((a, b) => far(a) - far(b));
    const keep = new Set(ks.slice(0, Math.max(1, Math.round(ks.length * 0.7))));
    return all.filter((b) => keep.has(b.k));
  }
  async function poster() {
    const W = 1080, H = 1350, st = stats(), cv = canvas(W, H), g = cv.getContext('2d'), ev = M.cal ? M.cal.now() : null;
    const [emb, fc, evArt] = await Promise.all([img((M.look && M.look.emblemUrl && M.look.emblemUrl(sv.city)) || 'art/emblem/' + sv.city + '.webp'), img(face().src), ev ? img(ev.art) : null, fontReady()]);
    daylight(g, W, H);
    g.fillStyle = C.land; rr(g, 40, 250, W - 80, 760, 44); g.fill();
    if (M.C) {
      const all = M.order || [], own = new Set(st.ks);
      g.save(); rr(g, 40, 250, W - 80, 760, 44); g.clip();
      const cam = drawCity(g, all, { x: 70, y: 330, w: W - 140, h: 640 }, { r: 0.62, t: 0.7, style: dayStyle, fit: framed(all, own), pad: 0.9 });
      flags(g, st.ks, cam, myColor());
      credit(g, 66, 984);
      g.restore();
    }
    g.strokeStyle = C.white; g.lineWidth = 8; rr(g, 40, 250, W - 80, 760, 44); g.stroke();
    if (emb) g.drawImage(emb, 34, 18, 236, 236);
    const nick = M.me ? (M.me() || {}).nick : '';
    text(g, cityName(), 290, nick ? 108 : 135, { size: 92, col: C.cream, edge: C.ink, edgeW: 14, max: W - 330 - (evArt ? 150 : 0) });
    if (nick) text(g, T('de ', 'by ', 'de ') + nick, 292, 190, { size: 46, col: C.gold, edge: C.ink, edgeW: 9, max: W - 340 });
    if (evArt) { g.drawImage(evArt, W - 175, 40, 140, 140); text(g, ev.name, W - 105, 200, { size: 28, col: C.white, align: 'center', edge: C.ink, edgeW: 7, max: 200 }); }
    g.fillStyle = C.cream; rr(g, 40, 1040, W - 80, 120, 60); g.fill();
    text(g, numbersLine(st), W / 2 - (fc ? 70 : 0), 1101, { size: 50, col: C.ink, align: 'center', max: W - (fc ? 360 : 140) });   // clear of the face (x >= 830)
    if (fc) {
      g.drawImage(fc, W - 250, 960, 210, 210);
      text(g, T('Mi robot, nivel ', 'My robot, level ', 'Meu robô, nível ') + face().lvl, W - 60, 1187, { size: 30, col: C.white, align: 'right', edge: C.ink, edgeW: 7 });
    }
    brand(g, W, 1205);
    return { cv, st };
  }
  function posterText(st) {
    const city = cityName();
    const rk = st.rank ? T(', ' + st.rank + 'º de la ciudad', ', #' + st.rank + ' in town', ', ' + st.rank + 'º da cidade') : '';
    const has = count(st.n, 'block') + (st.fl ? T(' y ', ' and ', ' e ') + count(st.fl, 'floor') : '');
    const line = T('Mi ' + city + ' en Teselo: ' + has + rk + '. ¿Me quitas una?',
      'My ' + city + ' in Teselo: ' + has + rk + '. Can you take one?',
      'Minha ' + city + ' no Teselo: ' + has + rk + '. Consegue tirar um de mim?');
    return withLinks(line, st.best, 'city_poster');
  }
  let busy = false;
  async function sharePoster() {
    if (busy) return 'busy';
    busy = true;
    try {
      const p = await poster();
      return await send(p.cv, 'image/png', 'teselo-' + sv.city + '.png', posterText(p.st), 'poster');
    } catch (e) { M.report('share:poster', e); return 'failed'; } finally { busy = false; }
  }
  // the preview sheet: the poster small, «Compartir» / «Ahora no»
  async function openPoster() {
    if (!M.C || !stats().n) { M.toast(T('Gana una manzana primero', 'Win a block first', 'Ganhe um quarteirão primeiro'), 2000); return; }
    let p = null;
    const name = 'teselo-' + sv.city + '.png';
    const d = M.sheet('<div class="sh"><h2>' + M.esc(T('Tu ciudad: ' + cityName(), 'Your city: ' + cityName(), 'Sua cidade: ' + cityName())) + '</h2><div class="sh-prev"></div></div>', [
      [T('Compartir', 'Share', 'Compartilhar'), 'g', () => { if (p) send(p.cv, 'image/png', name, posterText(p.st), 'poster'); }],
      [T('Ahora no', 'Not now', 'Agora não'), 'w'],
    ], { cls: 'sh-sheet' });
    if (!d) return;
    p = await fill(d, d.querySelector('.sh-prev'), poster, (q) => q.cv, 'share:poster');
  }
  // the sheet is up at once: a pale sheet of the picture's own size until it is drawn, and its green button rests meanwhile.
  // -> what make() gave, or null: then the sheet closes and says so (only if it is still the one on the screen)
  async function fill(d, box, make, cvOf, where) {
    const w = 540, h = 675, pv = document.createElement('canvas'), g = pv.getContext('2d'), btn = d.querySelector(':scope > button.mu-g');
    pv.width = w; pv.height = h; pv.className = 'sh-cv';
    g.fillStyle = C.land; g.fillRect(0, 0, w, h);
    text(g, T('Preparando la imagen…', 'Getting the picture ready…', 'Preparando a imagem…'), w / 2, h / 2, { size: 34, col: C.ink, align: 'center', max: w - 60 });
    box.appendChild(pv);
    if (btn) btn.disabled = true;
    try {
      const made = await make();
      g.drawImage(cvOf(made), 0, 0, w, h);
      if (btn) btn.disabled = false;
      return made;
    } catch (e) {
      M.report(where, e);
      if (box.isConnected && M.sheetOpen()) {
        M.closeSheet();
        M.toast(T('No se ha podido preparar la imagen. Prueba otra vez.', 'The picture could not be prepared. Try again.', 'Não foi possível preparar a imagem. Tente de novo.'), 3000);
      }
      return null;
    }
  }
  // after the sheets that are open or waiting (the report, the build sheet ...), on the map. Ten minutes at most, then no()
  function whenFree(fn, no, n) {
    const tries = n || 0;
    if (tries > 400) { no(); return; }
    if (!M.sheetOpen() && M.scene === 'map') { fn(); return; }
    setTimeout(() => whenFree(fn, no, tries + 1), 1500);
  }
  function posterButton() {
    return M.C && stats().n ? [T('Compartir mi ciudad', 'Share my city', 'Compartilhar minha cidade'), 'w', () => { openPoster(); }] : null;
  }
  // the milestones: 3, 8, 15 ... blocks in this city; one offer a day, never in the first-time tour
  // the milestone this city has reached and nobody has been shown yet, 0 = none
  function due() {
    const n = stats().n;
    let got = 0;
    for (const m of MILESTONES) if (n >= m) got = m;
    return (S.at[sv.city] || 0) >= got || S.day === M.today() ? 0 : got;
  }
  // it counts as offered when it is on the screen, not before: a player who goes straight to the next duel gets it afterwards
  let offering = false;
  function milestone() {
    if ((sv.ftue && sv.ftue.step && sv.ftue.step !== 'done') || offering || !due()) return;
    const city = sv.city, no = () => { offering = false; };
    offering = true;
    setTimeout(() => whenFree(() => {
      no();
      const got = sv.city === city ? due() : 0;   // in another city by now: this one asks again after its next won duel
      if (!got) return;
      S.at[city] = got; S.day = M.today();
      M.saveSoon();
      openPoster();
    }, no), 1400);
  }

  // ---------------- the capture card ----------------
  const pre = { k: -1, me: 0, rv: 0, ftue: false };
  M.on('duel:start', (e) => {
    if (!e || !e.k) return;
    pre.k = e.k.i; pre.ftue = !!(e.opp && e.opp.ftue); pre.me = 0; pre.rv = 0;
  });
  M.on('duel:end', (e) => { if (e && e.k && e.k.i === pre.k && e.won) { pre.me = Math.trunc(e.me) || 0; pre.rv = Math.trunc(e.rv) || 0; } });
  M.on('duel:done', (e) => { if (e && e.won) milestone(); });
  // the score of the duel that won it: two tiles, mine and the rival's
  function scoreTiles(g, W, y) {
    const mine = VIVID[0], w = 190, h = 104;
    [[W / 2 - w - 34, mine, pre.me], [W / 2 + 34, C.grey, pre.rv]].forEach(([x, col, n]) => {
      g.fillStyle = shade(col, 0.72); rr(g, x, y + 8, w, h, 26); g.fill();
      g.fillStyle = col; rr(g, x, y, w, h, 26); g.fill();
      text(g, n, x + w / 2, y + h / 2 + 3, { size: 76, col: C.white, align: 'center', edge: shade(col, 0.55), edgeW: 9 });
    });
    g.fillStyle = C.white; rr(g, W / 2 - 16, y + h / 2 - 5, 32, 10, 5); g.fill();
  }
  async function card(k) {
    const W = 1080, H = 1080, cv = canvas(W, H), g = cv.getContext('2d'), all = M.order || [], scored = pre.k === k.i && pre.me + pre.rv > 0;
    const only = (x) => (x === k ? dayStyle(x) : { mine: false, col: M.own(x) ? C.other : C.free, base: C.free, h: 0.3 });   // the won block alone in colour
    await fontReady();
    daylight(g, W, H);
    text(g, blockName(k), W / 2, 80, { size: 78, col: C.white, edge: C.ink, edgeW: 14, align: 'center', max: W - 80 });
    text(g, cityName(), W / 2, 156, { size: 44, col: C.gold, edge: C.ink, edgeW: 9, align: 'center', max: W - 120 });
    g.fillStyle = C.land; rr(g, 40, 205, W - 80, 640, 44); g.fill();
    g.save(); rr(g, 40, 205, W - 80, 640, 44); g.clip();
    const cam = drawCity(g, all, { x: 90, y: 300, w: W - 180, h: scored ? 400 : 500 }, { r: 0.62, t: 0.8, style: only, fit: all.filter((b) => b.k === k), pad: 0.86 });
    flags(g, [k], cam, myColor());
    credit(g, 66, 820);
    g.restore();
    g.strokeStyle = C.white; g.lineWidth = 8; rr(g, 40, 205, W - 80, 640, 44); g.stroke();
    if (scored) scoreTiles(g, W, 726);
    text(g, T('¿Me la quitas?', 'Can you take it from me?', 'Consegue tirar de mim?'), W / 2, 902, { size: 62, col: C.white, align: 'center', edge: C.ink, edgeW: 12, max: W - 120 });
    brand(g, W, 940);
    return cv;
  }
  async function shareCard(k) {
    if (busy) return 'busy';
    busy = true;
    try {
      const cv = await card(k);
      const line = T('Me he quedado ' + blockName(k) + ' en ' + cityName() + '. ¿Me la quitas en Teselo?',
        'I took ' + blockName(k) + ' in ' + cityName() + '. Can you take it from me in Teselo?',
        'Conquistei ' + blockName(k) + ' em ' + cityName() + '. Consegue tirar de mim no Teselo?');
      return await send(cv, 'image/png', 'teselo-' + sv.city + '-' + k.i + '.png', withLinks(line, k, 'city_card'), 'card');
    } catch (e) { M.report('share:card', e); return 'failed'; } finally { busy = false; }
  }
  // duel.js win sheet: [label, cls, fn, keepOpen] (the sheet stays: «Seguir» still takes the player on)
  function winButton(k) {
    if (!k || pre.ftue || !M.own(k)) return null;
    return [T('Compartir', 'Share', 'Compartilhar'), 'mu-w sh-btn', () => { shareCard(k); }, true];
  }

  // ---------------- the night fight as a GIF ----------------
  const GW = 360, GH = 470;
  function rgb(h) {
    const v = Number.parseInt(String(h).replace('#', ''), 16) || 0;
    return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
  }
  const mix = (a, b, t) => [0, 1, 2].map((i) => Math.round(a[i] + (b[i] - a[i]) * t));
  function gifPalette(a, b) {
    const base = [C.bg0, C.empty, a, b, C.gold, C.white, C.cream, C.ink, C.pill, C.panel, ...VIVID].map(rgb), out = [...base];
    for (const v of VIVID) { out.push(rgb(shade(v, 0.78))); }
    const pairs = [[C.white, C.bg0], [C.cream, C.ink], [C.white, C.ink], [C.gold, C.bg0], [a, C.empty], [b, C.empty], [C.cream, C.bg0], [C.ink, C.bg0]];
    for (const [p, q] of pairs) for (const t of [0.25, 0.5, 0.75]) out.push(mix(rgb(p), rgb(q), t));
    return out.slice(0, 256);
  }
  function gifBoard(g, o, sides, bank) {
    const nx = o.nx, ny = o.ny, s = Math.min((GW - 40) / nx, 300 / ny), x0 = (GW - nx * s) / 2, y0 = 100 + (300 - ny * s) / 2;
    g.fillStyle = C.bg0; g.fillRect(0, 0, GW, GH);
    text(g, o.title, GW / 2, 30, { size: 24, col: C.cream, align: 'center', max: GW - 30 });
    g.fillStyle = o.a.color; g.fillRect(20, 62, 16, 16);
    text(g, o.a.nick, 44, 71, { size: 19, col: C.white, max: GW / 2 - 60 });
    g.fillStyle = o.b.color; g.fillRect(GW - 36, 62, 16, 16);
    text(g, o.b.nick, GW - 44, 71, { size: 19, col: C.white, align: 'right', max: GW / 2 - 60 });
    let a = bank[1], b = bank[2];
    o.cells.forEach((c, z) => {
      const sd = sides[z];
      g.fillStyle = [C.empty, o.a.color, o.b.color][sd] || C.empty;
      g.fillRect(x0 + c[0] * s + 1.5, y0 + c[1] * s + 1.5, s - 3, s - 3);
      if (o.gold[z]) { g.fillStyle = C.gold; g.beginPath(); g.arc(x0 + (c[0] + 0.5) * s, y0 + (c[1] + 0.5) * s, s * 0.18, 0, 7); g.fill(); }
      const v = o.gold[z] ? 3 : 1;
      if (sd === 1) a += v;
      else if (sd === 2) b += v;
    });
    text(g, a + ' – ' + b, GW / 2, 432, { size: 34, col: C.gold, align: 'center' });
  }
  function gifCard(g) {
    g.fillStyle = C.bg0; g.fillRect(0, 0, GW, GH);
    for (let i = 0; i < 5; i++) tile(g, GW / 2 - 75 + i * 30, 120, 28, VIVID[(i + 5) % 7]);
    for (let j = 1; j <= 3; j++) tile(g, GW / 2 - 15, 120 + j * 30, 28, VIVID[(j + 3) % 7]);
    text(g, 'Teselo', GW / 2, 290, { size: 56, col: C.cream, align: 'center' });
    g.fillStyle = C.pill; rr(g, 40, 340, GW - 80, 56, 28); g.fill();
    text(g, T('Gratis en Google Play', 'Free on Google Play', 'Grátis no Google Play'), GW / 2, 369, { size: 22, col: C.white, align: 'center', max: GW - 110 });
  }
  // o = robot.js replay data {cells, log: [tenths, square, side, ...], gold: [squares], a, b: {nick, color}, title}
  const okColour = (x, d) => (x && /^#[0-9a-f]{6}$/i.test(x.color || '') ? x.color : d);
  const side = (x, d) => ({ nick: (x && x.nick) || '', color: okColour(x, d) });
  function gifInput(o) {
    const q = { cells: o.cells, log: o.log, title: o.title || T('La pelea de esta noche', "Tonight's fight", 'A luta desta noite'), a: side(o.a, '#3f8fc9'), b: side(o.b, '#8d887a'),
      nx: Math.max(...o.cells.map((c) => c[0])) + 1, ny: Math.max(...o.cells.map((c) => c[1])) + 1, gold: new Uint8Array(o.cells.length) };
    for (const z of o.gold || []) if (z >= 0 && z < o.cells.length) q.gold[z] = 1;
    return q;
  }
  // apply the log up to the fight's tenth t, from entry k; -> the next entry
  function advance(log, k0, t, sides, bank) {
    let k = k0;
    while (k + 2 < log.length && log[k] <= t) {
      const z = log[k + 1];
      if (z >= 0 && z < sides.length) sides[z] = log[k + 2];
      else if (z === -1 || z === -2) bank[-z] = Number(log[k + 2]) || 0;
      k += 3;
    }
    return k;
  }
  async function gif(o) {
    const R = host().GamekitReplay;
    if (!R || !R.encode || !R.quantise) throw new Error('no gif maker');
    await fontReady();
    const q = gifInput(o);
    const pal = gifPalette(q.a.color, q.b.color), cache = new Map(), frames = [], cv = canvas(GW, GH), g = cv.getContext('2d');
    const sides = new Uint8Array(o.cells.length), bank = [0, 0, 0], log = o.log, last = log.length >= 3 ? log[log.length - 3] : 0, N = 24;
    let k = 0;
    const grab = (delay) => frames.push({ px: R.quantise(g.getImageData(0, 0, GW, GH).data, pal, cache), delay });
    for (let f = 0; f <= N; f++) {
      k = advance(log, k, (last * f) / N, sides, bank);
      gifBoard(g, q, sides, bank);
      grab(f === N ? 160 : 14);
      await wait(0);
    }
    gifCard(g);
    grab(170);
    return R.encode({ width: GW, height: GH, palette: pal, frames });
  }
  async function shareGif(o) {
    if (busy) return 'busy';
    busy = true;
    try {
      const bytes = await gif(o);
      const line = T('La pelea de mi robot esta noche en ' + cityName() + ', en Teselo.', "My robot's fight tonight in " + cityName() + ', in Teselo.', 'A luta do meu robô esta noite em ' + cityName() + ', no Teselo.');
      return await send(bytes, 'image/gif', 'teselo-noche.gif', withLinks(line, null, 'city_night'), 'gif');
    } catch (e) { M.report('share:gif', e); return 'failed'; } finally { busy = false; }
  }
  function replayButton(o) {
    if (!o || !Array.isArray(o.cells) || !o.cells.length || !Array.isArray(o.log)) return null;
    const R = host().GamekitReplay;
    return R && R.encode ? [T('Compartir', 'Share', 'Compartilhar'), 'mu-w sh-btn', () => { shareGif(o); }, true] : null;
  }

  // ---------------- sending a file ----------------
  function b64Of(data, mime) {
    if (typeof data.toDataURL === 'function') return data.toDataURL(mime).split(',')[1];
    let s = '';
    for (let i = 0; i < data.length; i += 0x8000) s += String.fromCodePoint(...data.subarray(i, i + 0x8000));
    return host().btoa(s);
  }
  const isCancel = (e) => (e && e.name === 'AbortError') || /cancel/i.test(String((e && (e.message || e.errorMessage)) || e || ''));
  function plugins() {
    const cap = host().Capacitor;
    if (!cap || !cap.Plugins || (typeof cap.isNativePlatform === 'function' && !cap.isNativePlatform())) return null;
    return cap.Plugins;
  }
  async function nativeSend(pl, data, mime, name, txt, whole) {
    const Sh = pl.Share, FS = pl.Filesystem;
    if (FS && typeof FS.writeFile === 'function') {
      try {
        const w = await window.TzEnds.wait(FS.writeFile({ path: name, data: b64Of(data, mime), directory: 'CACHE' }), 10000, () => { throw new Error('file late'); }, 'share_file');
        await window.TzEnds.share(Sh.share({ title: 'Teselo', text: txt, files: [w.uri], dialogTitle: 'Teselo' }), 'city_share');
        return 'shared';
      } catch (e) {
        if (isCancel(e)) return 'shared';
        M.report('share:file', e);
      }
    }
    if (whole) return 'failed';
    try { await window.TzEnds.share(Sh.share({ title: 'Teselo', text: txt, dialogTitle: 'Teselo' }), 'city_share'); return 'text'; } catch (e) { return isCancel(e) ? 'text' : 'failed'; }
  }
  function blobOf(data, mime) {
    if (typeof data.toBlob === 'function') return window.TzEnds.blob(data, mime);
    return Promise.resolve(new (host().Blob)([data], { type: mime }));
  }
  function download(blob, name) {
    const H = host(), url = H.URL.createObjectURL(blob), a = H.document.createElement('a');
    a.href = url; a.download = name; a.rel = 'noopener';
    H.document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => H.URL.revokeObjectURL(url), 30000);
    return 'saved';
  }
  async function webSend(data, mime, name, txt) {
    const H = host(), nav = H.navigator, blob = await blobOf(data, mime);
    if (!blob) return 'failed';
    let file = null;
    try { file = new H.File([blob], name, { type: mime }); } catch (e) { file = null; }
    const can = file && nav && typeof nav.share === 'function' && typeof nav.canShare === 'function' && nav.canShare({ files: [file] });
    if (!can) return download(blob, name);
    try { await window.TzEnds.share(nav.share({ files: [file], text: txt, title: 'Teselo' }), 'city_share'); return 'shared'; } catch (e) { return isCancel(e) ? 'shared' : download(blob, name); }
  }
  const SAID = {
    failed: () => T('No se pudo compartir', 'Could not share', 'Não foi possível compartilhar'),
    picture: () => T('No se ha podido enviar la imagen. Prueba otra vez.', 'The picture could not be sent. Try again.', 'Não foi possível enviar a imagem. Tente de novo.'),
    text: () => T('No se ha podido añadir la imagen al mensaje, solo el texto', 'The picture could not be added to the message, only the text', 'Não foi possível adicionar a imagem à mensagem, só o texto'),
    saved: () => T('Imagen guardada', 'Picture saved', 'Imagem salva'),
  };
  // opt.whole: the picture or nothing, never the text alone (a paid gift); opt.quiet: the caller tells the player.
  // -> 'shared' | 'text' | 'saved' | 'failed'
  async function send(data, mime, name, txt, kind, opt) {
    const o = opt || {};
    let how = 'failed';
    try {
      const pl = plugins();
      how = pl && pl.Share && typeof pl.Share.share === 'function' ? await nativeSend(pl, data, mime, name, txt, !!o.whole) : await webSend(data, mime, name, txt);
    } catch (e) { M.report('share:send', e); }
    const said = SAID[how === 'failed' && o.whole ? 'picture' : how];
    if (said && !o.quiet) M.toast(said(), how === 'saved' ? 2000 : 3000);
    if (M.B && M.B.track) M.B.track('share', { k: kind + ':' + how, city: sv.city || '' });
    return how;
  }

  M.share = { poster, card, gif, send, openPoster, sharePoster, shareCard, shareGif, posterButton, winButton, replayButton, stats, MILESTONES,
    draw: { canvas, fontReady, rr, text, tile, brand, drawCity, credit, withLinks, portal, fill, VIVID } };   // gift.js draws its certificate with these
})();
