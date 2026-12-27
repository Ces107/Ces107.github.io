// Teselo 1.5.0 «Ciudad» teams and friends in the city (S12). Server: gamekit-api/app/city_team.py (its docstring has every
// route). The game's real teams («Equipos», app/teams.py) and accepted friends play the city together: only real players
// count (CPU teammates never hold a block), guardians are never anyone's ally. Offline-first: the last view of each city
// stays in sv.team.views; every call may fail and the city plays on.
//   M.team.view()          the last server view of this city (or null)
//   M.team.ally(k)         'team' | 'friend' | '' for the holder of block k (never me)
//   M.team.rentMult(i)     1 + cfg.rent when block i's district is held whole by my team with a teammate in it (S3's rent)
//   M.team.reportLine()    safe markup for the morning report (S2), '' without a team or friends
//   M.team.open()          the team sheet;  M.team.invite() shares «play with me» on a free block next to mine
// events: 'team:sync' {city} after a fresh view
(function () {
  'use strict';
  const M = window.M;
  if (!M) return;
  M.loaded.push('team');
  const T = M.T, esc = M.esc, sv = M.sv;
  const S = { views: {}, geo: {}, resq: [], seenR: 0, toasted: [], ...sv.team };
  sv.team = S;

  const cfg = { rent: 0.15, poll: 120000 };
  // the team emblem colours of the game's Equipo screen (gamekit shell/team-ui.js EMB_COL)
  const EMB_COL = ['#e5484d', '#f08c2b', '#e8b925', '#3bb273', '#2fa3c7', '#3d6fe0', '#8a5cf0', '#d6479b'];
  const PH = {
    vamos: ['¡Vamos!', "Let's go!"], animo: ['¡Ánimo!', 'Keep going!'], gracias: ['¡Gracias!', 'Thanks!'], genial: ['¡Genial!', 'Great!'],
    bien: ['¡Bien hecho!', 'Well done!'], casi: ['¡Casi!', 'So close!'], hola: ['¡Hola!', 'Hi!'], ayuda: ['¿Ayuda?', 'Help?'],
    cofre: ['¡Cofre!', 'Chest!'], perdon: ['Perdón', 'Sorry'], noches: ['Buenas noches', 'Good night'], dias: ['Buenos días', 'Good morning'],
  };
  const WEB = 'https://cesio.es/teselo/';   // S2's challenge link: S1 opens ?city=&block= as {kind: 'duel', city, block}
  const MAX_VIEWS = 3, RESCUE_MS = 18 * 60000;
  let view = null, busy = false, lastAt = 0, teamCol = '', teamOf = {}, friendPk = {}, matePk = {}, rallyAt = {};
  let DH = [], dhKey = '', owned = [], near = [], btn = null;

  // ---------------- small helpers ----------------
  const int = (v) => Math.trunc(+v || 0);
  const online = () => !!(M.B && M.B.call);
  const city = () => sv.city;
  const colOf = (t) => EMB_COL[((t && t.emblem && t.emblem.color) || 0) % EMB_COL.length];
  const blockAt = (i) => { const k = M.C && M.C.K[i]; return k && k.pc ? k : null; };
  const blockName = (k) => (k && k.names && k.names[0]) || T('Manzana ', 'Block ') + ((k ? k.i : 0) + 1);
  const nameOf = (x) => x.name || blockName(blockAt(x.block));
  const cityName = (id) => (M.cities && M.cities.name ? M.cities.name(id) : id);
  const ownerOf = (i) => (M.world && M.world.owners ? M.world.owners[i] : null) || null;
  const mineAt = (i) => { const r = M.own && blockAt(i) ? M.own(blockAt(i)) : null; return !!(r && r.on); };
  const phrase = (v) => { const id = String(v || '').slice(2), w = PH[id]; return w ? T(w[0], w[1]) : ''; };
  function track(name, p) { if (M.B && M.B.track) M.B.track(name, p || {}); }

  // ---------------- the view of this city ----------------
  function keepViews() {
    const ids = Object.keys(S.views).sort((a, b) => (S.views[b].got || 0) - (S.views[a].got || 0));
    for (const id of ids.slice(MAX_VIEWS)) if (id !== city()) delete S.views[id];
  }
  function use(id) {
    view = S.views[id] || null;
    teamOf = {}; friendPk = {}; matePk = {}; rallyAt = {};
    if (!view) { teamCol = ''; owned = []; paintBtn(); return; }
    for (const b of Object.keys(view.blocks || {})) teamOf[b] = view.blocks[b];
    for (const f of view.friends || []) friendPk[f.pk] = f.nick;
    if (view.team) for (const m of view.team.members || []) if (!m.me) matePk[m.pk] = m.nick;
    for (const r of view.rallies || []) if (!r.mine) rallyAt[r.block] = r;
    teamCol = view.team ? colOf(view.team) : '';
    owned = [];
    paintBtn();
  }
  function sync(force) {
    if (busy || !online() || !city() || (!force && Date.now() - lastAt < cfg.poll)) return;
    busy = true;
    lastAt = Date.now();
    const id = city();
    M.call('GET', '/v1/city/team', { city: id }).then((j) => {
      busy = false;
      if (id !== city()) sync(true);   // the city changed meanwhile
      if (!j || j.city !== id) { loaded(); return; }
      j.got = Date.now();
      S.views[id] = j;
      keepViews();
      if (id === city()) use(id);
      fresh(j);
      M.saveSoon();
      M.kick();
      loaded();
      M.emit('team:sync', { city: id });
    }, () => { busy = false; if (id !== city()) sync(true); else loaded(); });
  }
  function fresh(j) {
    intro(j);
    claim(j);
    sendGeo(j);
    retryRescues();
    newRallies(j);
  }

  function friendsWord(n) {
    if (n > 1) return T(n + ' amigos tuyos juegan aquí', n + ' friends of yours play here');
    return T('Un amigo tuyo juega aquí', 'A friend of yours plays here');
  }
  // the first time my team (2+ of us) or a friend plays this city: say so once, after the first duel
  function intro(j) {
    const id = j.city, mates = j.team ? j.team.here : 0, fr = (j.friends || []).length;
    S.intro = S.intro || {};
    if (S.intro[id] || (M.ftue && M.ftue.step !== 'done') || (mates < 2 && !fr)) return;
    S.intro[id] = 1;
    const who = mates >= 2 ? T(esc(j.team.name) + ': ' + mates + ' jugadores con manzanas aquí', esc(j.team.name) + ': ' + mates + ' players with blocks here', esc(j.team.name) + ': ' + mates + ' jogadores com quarteirões aqui') : friendsWord(fr);
    M.sheet('<div class="tm-head">' + dot(j.team ? colOf(j.team) : '#8d887a') + '<h2>' + esc(cityName(id)) + '</h2></div><p>' + who + '</p><p class="tm-sub">' +
      T('Si tu equipo gana un barrio entero, da más alquiler.',
        'If your team wins a whole district, it pays more rent.', 'Se sua equipe ganhar um bairro inteiro, ele dá mais aluguel.') + '</p>',
    [[T('Ver equipo', 'See team'), 'g', open], [T('Vale', 'OK'), 'w']], { queue: true, cls: 'tm-sheet' });
  }

  // ---------------- rewards: the server pays each log row once (POST claim), the phone grants what it answered ----------------
  const LOG_TXT = {
    help: (x) => T('Has recuperado ' + esc(nameOf(x)) + ' para ' + esc(x.nick), 'You won back ' + esc(nameOf(x)) + ' for ' + esc(x.nick)),
    saved: (x) => T(esc(x.nick) + ' ha recuperado ' + esc(nameOf(x)) + ' para ti', esc(x.nick) + ' won back ' + esc(nameOf(x)) + ' for you'),
    war: (x) => T('Tu equipo ha quedado en el puesto ' + x.rank, 'Your team finished in place ' + x.rank, 'Sua equipe ficou na posição ' + x.rank),
    boost: (x) => T('Has ayudado a defender ' + esc(nameOf(x)), 'You helped defend ' + esc(nameOf(x)), 'Você ajudou a defender ' + esc(nameOf(x))),
    boosted: (x) => T(esc(x.nick) + ' te ayuda a defender ' + esc(nameOf(x)) + ' esta noche', esc(x.nick) + ' helps you defend ' + esc(nameOf(x)) + ' tonight', esc(x.nick) + ' ajuda você a defender ' + esc(nameOf(x)) + ' esta noite'),
  };
  let asking = false;
  function claim(j) {
    const due = (j.log || []).filter((x) => !x.paid && x.coins > 0).map((x) => x.id);
    for (const x of j.log || []) if (x.kind === 'boosted' && !S.toasted.includes(x.id)) note(x);
    // S.asked: rows asked for whose answer never came; the server says those again (its own `paid` is already 1)
    const again = Array.isArray(S.asked) ? S.asked.slice(0, 20) : [], ids = [...new Set([...again, ...due])].slice(0, 40);
    if (!ids.length || !online() || asking) return;
    S.asked = ids; asking = true; M.saveSoon();
    M.call('POST', '/v1/city/team/claim', { ids, again }).then((r) => {
      asking = false;
      if (!r) return;
      S.asked = []; M.saveSoon();
      if (!r.coins) return;
      M.grant(int(r.coins), 'team');
      const got = (j.log || []).filter((x) => (r.ids || []).includes(x.id));
      for (const x of got) x.paid = 1;
      const first = got[0];
      M.toast((first && LOG_TXT[first.kind] ? textOf(first) + '. ' : '') + '+' + int(r.coins) + T(' monedas', ' coins', ' moedas'), 3200);
      if (M.sfx) M.sfx('coin');
      M.saveSoon();
    }, () => { asking = false; });
  }
  // toasts are plain text: the markup helpers above escape for sheets, so strip back to text here
  function textOf(x) { const d = document.createElement('div'); d.innerHTML = LOG_TXT[x.kind](x); return d.textContent; }   // eslint-disable-line no-unsanitized/property -- esc()'d
  function note(x) {
    S.toasted.push(x.id);
    if (S.toasted.length > 60) S.toasted.splice(0, S.toasted.length - 60);
    M.toast(textOf(x), 2800);
  }
  function newRallies(j) {
    let top = S.seenR;
    for (const r of j.rallies || []) {
      if (r.mine || r.id <= S.seenR) continue;
      top = Math.max(top, r.id);
      if (M.ftue && M.ftue.step !== 'done') continue;
      M.toast(T(r.nick + ' necesita ayuda en ' + nameOf(r), r.nick + ' needs help at ' + nameOf(r)), 3200);
    }
    S.seenR = top;
  }

  // ---------------- the city's geometry for the server (neighbours + S3's districts), once per city ----------------
  const gapOf = (a, b) => Math.max(a.x0 - b.x1, b.x0 - a.x1, a.y0 - b.y1, b.y0 - a.y1);   // = meta.js (nbGap 30 m)
  function neighbours() {
    const p = M.play || [], out = [];
    for (let a = 0; a < p.length; a++) {
      for (let b = a + 1; b < p.length && out.length < 2400; b++) if (gapOf(p[a], p[b]) <= 30) out.push([p[a].i, p[b].i]);
    }
    return out;
  }
  function districts() {
    try { return M.meta && M.meta.districts ? M.meta.districts() : []; } catch (e) { M.report('team:districts', e); return []; }
  }
  function sendGeo(j) {
    const id = city(), ds = districts();
    if (j.geo || !ds.length || S.geo[id] === M.today() || !online()) return;
    S.geo[id] = M.today();
    M.call('POST', '/v1/city/team/geo', { city: id, nb: neighbours(), dist: ds.map((d) => d.ks) }).catch(() => { S.geo[id] = ''; });
  }

  // ---------------- territory: districts held whole by one team (any team: its colour and name on the map) ----------------
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  function half(p, out) {
    for (const q of p) {
      while (out.length >= 2 && cross(out[out.length - 2], out[out.length - 1], q) <= 0) out.pop();
      out.push(q);
    }
    out.pop();
  }
  function hull(ps) {
    const p = [...ps].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    if (p.length < 3) return p;
    const lo = [], up = [];
    half(p, lo);
    half([...p].reverse(), up);
    return [...lo, ...up];
  }
  function shapes() {
    const ds = districts(), key = city() + ':' + ds.length;
    if (key === dhKey) return DH;
    dhKey = key;
    DH = ds.map((d) => {
      const pts = [], c = [0, 0], pad = 9;
      for (const i of d.ks) {
        const k = blockAt(i);
        if (!k) continue;
        pts.push([k.x0 - pad, k.y0 - pad], [k.x1 + pad, k.y0 - pad], [k.x1 + pad, k.y1 + pad], [k.x0 - pad, k.y1 + pad]);
        c[0] += (k.x0 + k.x1) / 2 / d.ks.length; c[1] += (k.y0 + k.y1) / 2 / d.ks.length;
      }
      return { id: d.id, ks: d.ks, hull: hull(pts), c, name: d.name || '' };
    });
    owned = [];
    return DH;
  }
  // the team of block i now: the server's map, corrected by what happened on this phone since (mine won / lost)
  function teamAt(i) {
    if (mineAt(i)) return view && view.team ? view.team.id : null;
    const o = ownerOf(i);
    if (!o) return null;
    const t = teamOf[i];
    return t === undefined ? null : t;
  }
  function holder(d) {
    const t0 = teamAt(d.ks[0]);
    if (t0 === null || t0 === undefined) return null;
    for (const i of d.ks) if (teamAt(i) !== t0) return null;
    return t0;
  }
  function ownedNow() {
    if (owned.length || !view) return owned;
    owned = [];
    near = [];
    for (const d of shapes()) {
      const t = holder(d);
      if (t !== null) owned.push({ d, t, info: (view.teams || {})[t] || { name: '' } });
      else nearly(d);
    }
    near.sort((a, b) => a.miss.length - b.miss.length || b.d.ks.length - a.d.ks.length);
    if (!owned.length) owned.push(null);   // computed, none: a marker so the frame does not redo it
    return owned;
  }
  // the team's next district: my team holds at least half of it and 1-2 blocks are missing (the team sheet's target)
  function nearly(d) {
    const me = view.team ? view.team.id : null;
    if (me === null || d.ks.length < 3) return;
    const miss = d.ks.filter((i) => teamAt(i) !== me);
    if (miss.length && miss.length <= 2 && miss.length * 2 <= d.ks.length) near.push({ d, miss });
  }
  function target() { ownedNow(); return near[0] || null; }
  const dirty = () => { owned = []; M.kick(); };
  function rentMult(i) {
    if (!view || !view.team) return 1;
    for (const o of ownedNow()) {
      if (!o || o.t !== view.team.id || !o.d.ks.includes(i)) continue;
      return o.d.ks.some((j) => !mineAt(j)) ? 1 + cfg.rent : 1;   // all mine: S3's own whole-district bonus, not this one
    }
    return 1;
  }

  // ---------------- the map ----------------
  const PT = [0, 0], PU = [0, 0];
  const onMap = () => M.scene === 'map' || (M.scene === 'sheet' && M.under === 'map');
  function path(g, pts) {
    g.beginPath();
    let first = true;
    for (const q of pts) {
      M.Pin(q[0], q[1], 0, PT);
      if (first) g.moveTo(PT[0], PT[1]);
      else g.lineTo(PT[0], PT[1]);
      first = false;
    }
    g.closePath();
  }
  function rect(g, k) {
    g.beginPath();
    M.Pin(k.x0, k.y0, 0, PT); g.moveTo(PT[0], PT[1]);
    M.Pin(k.x1, k.y0, 0, PT); g.lineTo(PT[0], PT[1]);
    M.Pin(k.x1, k.y1, 0, PT); g.lineTo(PT[0], PT[1]);
    M.Pin(k.x0, k.y1, 0, PT); g.lineTo(PT[0], PT[1]);
    g.closePath();
  }
  function under(g) {
    if (!view || !M.Pin || !onMap()) return;
    g.save();
    g.lineJoin = 'round';
    for (const o of ownedNow()) {
      if (!o || o.d.hull.length < 3) continue;
      const col = colOf(o.info);
      path(g, o.d.hull);
      g.globalAlpha = 0.16; g.fillStyle = col; g.fill();
      g.globalAlpha = 0.95; g.strokeStyle = col; g.lineWidth = 4; g.stroke();
    }
    if (teamCol) { mateBlocks(g); targetBlocks(g); }
    g.restore();
  }
  // the blocks missing from the team's next district: dashed in the team's colour
  const DASH = [8, 6], SOLID = [];
  function targetBlocks(g) {
    const t = near[0];
    if (!t) return;
    g.globalAlpha = 0.95; g.strokeStyle = teamCol; g.lineWidth = 3; g.setLineDash(DASH);
    for (const i of t.miss) { const k = blockAt(i); if (k) { rect(g, k); g.stroke(); } }
    g.setLineDash(SOLID);
  }
  // my teammates' blocks: a ring on the ground in the team's colour
  function mateBlocks(g) {
    g.globalAlpha = 0.85; g.strokeStyle = teamCol; g.lineWidth = 2.5;
    for (const k of M.play || []) {
      const o = ownerOf(k.i);
      if (o && !o.mine && matePk[o.pk] !== undefined) { rect(g, k); g.stroke(); }
    }
  }
  function pill(g, x, y, w, h) {
    const r = h / 2;
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }
  let tFade = null;
  function nameTag(g, o, clear) {   // a team's name under the district it holds
    M.Pin(o.d.c[0], o.d.c[1], 0, PT);
    const w = Math.min(180, g.measureText(o.info.name).width + 18), y = PT[1] + 14, key = o.d.id === undefined ? o.info.name : o.d.id;
    const on = clear(PT[0] - w / 2, PT[1]) && clear(PT[0] + w / 2, PT[1]) && clear(PT[0], PT[1] + 36), a = tFade ? tFade.at(key, on) : Number(on);
    if (a <= 0) return;
    g.globalAlpha = 0.95 * a; g.fillStyle = colOf(o.info);
    pill(g, PT[0] - w / 2, y, w, 22); g.fill();
    g.fillStyle = '#ffffff';
    g.fillText(o.info.name, PT[0], y + 12, w - 10);
  }
  function labels(g) {
    if (!view || !M.Pin || !onMap()) return false;
    if (!tFade && M.look && M.look.fader) tFade = M.look.fader();
    if (tFade) tFade.begin();
    g.save();
    const font = (M.look && M.look.font) || 'sans-serif', clear = (M.look && M.look.clear) || (() => true);
    g.font = '400 13px ' + font;
    g.textBaseline = 'middle';
    g.textAlign = 'center';
    for (const o of ownedNow()) if (o && o.info.name) nameTag(g, o, clear);
    faces(g);
    sos(g);
    g.restore();
    return !!tFade && tFade.more();
  }
  // my friends' blocks: their robot's face over the block (look.js's stickers; nothing until the file loaded)
  function faces(g) {
    if (!M.look || !M.look.img || !M.look.faceOf) return;
    g.globalAlpha = 1;
    for (const k of M.play || []) {
      const o = ownerOf(k.i);
      if (!o || o.mine || friendPk[o.pk] === undefined) continue;
      const im = M.look.img('robots/' + M.look.faceOf(o.robot));
      if (!im) continue;
      M.Pin((k.x0 + k.x1) / 2, (k.y0 + k.y1) / 2, 0, PU);
      if (M.look.clear && !M.look.clear(PU[0], PU[1])) continue;
      g.drawImage(im, PU[0] - 15, PU[1] - 36, 30, 30);
    }
  }
  // a teammate's or friend's open call for help: a red ring with «!» on the block
  function sos(g) {
    for (const b of Object.keys(rallyAt)) {
      const k = blockAt(int(b));
      if (!k || mineAt(k.i)) continue;
      M.Pin((k.x0 + k.x1) / 2, (k.y0 + k.y1) / 2, 0, PU);
      if (M.look && M.look.clear && !M.look.clear(PU[0], PU[1] - 20)) continue;
      g.globalAlpha = 1;
      g.fillStyle = '#e0533d';
      g.beginPath(); g.arc(PU[0], PU[1] - 20, 11, 0, 6.2832); g.fill();
      g.lineWidth = 2.5; g.strokeStyle = '#ffffff'; g.stroke();
      g.fillStyle = '#ffffff';
      g.font = '400 15px ' + ((M.look && M.look.font) || 'sans-serif');
      g.fillText('!', PU[0], PU[1] - 19);
    }
  }
  if (M.layers) {
    if (Array.isArray(M.layers.under)) M.layers.under.push(under);
    if (Array.isArray(M.layers.map)) M.layers.map.push(labels);
  }

  // ---------------- who holds a block: me, an ally (team / friend) or anyone else ----------------
  function ally(k) {
    const o = k && ownerOf(k.i);
    if (!o || o.mine || mineAt(k.i)) return '';
    if (matePk[o.pk] !== undefined) return 'team';
    if (friendPk[o.pk] !== undefined) return 'friend';
    return '';
  }
  // a tap on an ally's block: no friendly fire with a teammate; a friend can be challenged
  M.on('block:tap', (e) => {
    if (!e || e.handled || !e.k) return;
    const a = ally(e.k);
    if (!a) return;
    e.handled = true;
    allySheet(e.k, ownerOf(e.k.i), a);
  });
  function rallyOf(o) { return (view && view.rallies || []).find((r) => !r.mine && r.pk === o.pk) || null; }
  function allySheet(k, o, a) {
    const boosted = view && view.boosts && view.boosts[k.i];
    const tname = view.team ? ': ' + esc(view.team.name) : '';
    const who = a === 'team' ? T('De tu equipo', 'Your team') + tname : T('Tu amigo', 'Your friend');
    const rb = o.robot || {}, x = M.meta && M.meta.theirs ? M.meta.theirs(k, { floors: int(o.floors), color: o.color, lvl: rb.lvl || 1, face: M.look && M.look.faceOf ? 'robots/' + M.look.faceOf(rb) : '' }, esc(o.nick) + ' · ' + who) : null;
    const html = (x ? x.html : '<div class="tm-head"><i class="tm-dot" style="background:' + esc(o.color) + '"></i><h2>' + esc(o.nick) + '</h2></div><p>' + esc(blockName(k)) + '</p><p class="tm-sub">' + who + '</p>') +
      (boosted ? '<p class="tm-sub">' + T('Esta noche ayuda a defenderla ' + esc(boosted), esc(boosted) + ' helps defend it tonight', 'Esta noite ' + esc(boosted) + ' ajuda a defendê-lo') + '</p>' : '');
    const bt = [];
    const r = rallyOf(o);
    if (r) bt.push([T('Ayudar en ', 'Help at ', 'Ajudar em ') + esc(nameOf(r)), 'g', () => help(r)]);
    if (a === 'friend') bt.push([T('Retar', 'Challenge'), 'g', () => M.duelAt(k)]);
    if (!boosted) bt.push([T('Ayudar a defenderla esta noche', 'Help defend it tonight', 'Ajudar a defendê-lo esta noite'), '', () => boost(k)]);
    bt.push([T('Vale', 'OK'), 'w']);
    const d = M.sheet(html, bt, { cls: 'tm-sheet' });
    if (x && d) x.paint(d);
  }

  // ---------------- rally: ask, help, rescue ----------------
  function ask(x, b) {
    if (!online()) { b.disabled = false; M.toast(NO_NET(), 2000); return; }
    M.call('POST', '/v1/city/team/rally', { city: city(), block: x.block, name: nameOf(x) }).then((r) => {
      if (r && r.ok === false) { M.toast(T('Ya has pedido ayuda 3 veces hoy', 'You asked for help 3 times today'), 2600); return; }
      M.toast(T('Tu equipo verá que pides ayuda', 'Your team will see that you need help', 'Sua equipe verá que você pede ajuda'), 2400);
      track('team_rally', { city: city() });
      sync(true);
    }, (err) => { b.disabled = false; M.toast(noAnswer(err) ? NO_NET() : T('No se ha podido pedir ayuda', 'Could not ask for help', 'Não foi possível pedir ajuda'), 2200); });
  }
  function help(r) {
    const k = blockAt(r.block);
    if (!k) return;
    const o = ownerOf(k.i);
    if ((o && o.mine) || mineAt(k.i)) { M.toast(T('Esta manzana ya es tuya', 'This block is already yours', 'Este quarteirão já é seu'), 2000); return; }
    track('team_help', { city: city() });
    M.fly(M.boardCam(k), () => M.duelAt(k), 500);
  }
  // after a won claim on a rally block: tell the server (it checks I hold it now); kept a while if offline
  M.on('world:claim', (e) => {
    const k = e && e.k, r = k ? rallyAt[k.i] : null;
    if (!r || !e.owner || !e.owner.mine) return;
    S.resq.push({ city: city(), block: k.i, at: Date.now() });
    retryRescues();
  });
  function retryRescues() {
    S.resq = S.resq.filter((x) => Date.now() - x.at < RESCUE_MS);
    if (!online()) return;
    for (const x of S.resq.splice(0)) {
      M.call('POST', '/v1/city/team/rescue', { city: x.city, block: x.block }).then((r) => {
        if (r && r.ok) { delete rallyAt[x.block]; sync(true); }
      }, (err) => { if (!err || !err.status || err.status >= 500) S.resq.push(x); });
    }
  }
  const NO_NET = () => T('Sin conexión', 'No connection', 'Sem conexão');
  const noAnswer = (err) => !err || !err.status;   // nothing came back: no network, not a «no» from the server
  function say(rid, p, b) {
    const no = (err) => { b.disabled = false; M.toast(noAnswer(err) ? NO_NET() : T('No se ha podido enviar el mensaje', 'The message could not be sent', 'Não foi possível enviar a mensagem'), 2200); };
    if (!online()) { no(null); return; }
    M.call('POST', '/v1/city/team/say', { rally: rid, p }).then(() => {
      M.toast(T('Mensaje enviado: ', 'Message sent: ', 'Mensagem enviada: ') + phrase('p:' + p), 1800);
      sync(true);
    }, no);
  }
  function boost(k) {
    if (!online()) { M.toast(T('Sin conexión', 'No connection'), 2000); return; }
    M.call('POST', '/v1/city/team/boost', { city: city(), block: k.i }).then((r) => {
      if (r && r.ok === false) { M.toast(T('Hoy ya has ayudado a defender 3 manzanas', 'You already helped defend 3 blocks today', 'Hoje você já ajudou a defender 3 quarteirões'), 2400); return; }
      M.toast(T('Su manzana estará mejor defendida esta noche', 'Their block is better defended tonight', 'O quarteirão dele estará mais bem defendido esta noite'), 2600);
      track('team_boost', { city: city() });
      sync(true);
    }, (err) => M.toast(noAnswer(err) ? NO_NET() : T('No se ha podido ayudar', 'Could not help', 'Não foi possível ajudar'), 2000));
  }

  // ---------------- invite a friend to my city (S2's challenge link: a free block next to mine) ----------------
  function shareApi() {
    if (M.B && M.B.share) return { share: (o) => M.B.share(o.text) };
    try { return window.parent && window.parent !== window ? window.parent.GamekitShare || null : window.GamekitShare || null; } catch (e) { return null; }
  }
  function freeNearMe() {
    const mine = (M.play || []).filter((k) => mineAt(k.i));
    let best = null, bd = 1e18;
    for (const k of M.freeBlocks ? M.freeBlocks() : []) {
      for (const m of mine) {
        const d = gapOf(k, m);
        if (d < bd) { bd = d; best = k; }
      }
    }
    if (best) return best;
    const c = M.ctr || [0, 0];
    return M.nearestFree ? M.nearestFree(c[0], c[1]) : null;
  }
  function invite() {
    const S2 = shareApi(), k = freeNearMe();
    if (!S2 || !k) { M.toast(T('No se puede compartir aquí', 'Sharing is not available here'), 2200); return; }
    const where = cityName(city()), what = blockName(k);
    const line = T('Juega conmigo en ' + where + ': ' + what + ' está libre, al lado de la mía. ¿La ganas en Teselo?',
      'Play with me in ' + where + ': ' + what + ' is free, next to mine. Can you win it in Teselo?');
    const url = WEB + 'r/' + (/^[a-z]+$/.test(city()) ? city() + '/' : '') + '?city=' + encodeURIComponent(city()) + '&block=' + k.i;
    Promise.resolve(S2.share({ text: line + '\n' + url, toast: (m) => M.toast(m, 2200), copied: T('Enlace copiado', 'Link copied') }))
      .catch((e) => M.report('team:share', e));
    track('team_invite', { city: city() });
  }

  // ---------------- the team sheet ----------------
  function dot(c) { return '<i class="tm-dot" style="background:' + esc(c || '#8d887a') + '"></i>'; }
  function chips(id, ids) {
    return '<span class="tm-chips">' + ids.map((p) => '<button type="button" class="tm-chip" data-say="' + p + '" data-r="' + int(id) + '">' + phrase('p:' + p) + '</button>').join('') + '</span>';
  }
  function says(r) { return (r.says || []).slice(-3).map((s) => '<small>' + esc(s.nick) + ': ' + phrase(s.v) + '</small>').join(' '); }
  function rallyRows() {
    const rs = (view.rallies || []).map((r) => r.mine
      ? '<li>' + dot(r.color) + '<span>' + T('Has pedido ayuda en ', 'You asked for help at ') + esc(nameOf(r)) + ' ' + says(r) + '</span></li>'
      : '<li class="tm-sos">' + dot(r.color) + '<span><b>' + T(esc(r.nick) + ' necesita ayuda en ' + esc(nameOf(r)), esc(r.nick) + ' needs help at ' + esc(nameOf(r))) + '</b> <small>' +
        T('la tiene ', 'held by ') + esc(r.by) + '</small> ' + says(r) + '</span><button type="button" class="tm-go" data-help="' + int(r.id) + '">' + T('Ayudar', 'Help') + '</button>' + chips(r.id, ['vamos', 'animo']) + '</li>');
    const sv2 = (view.saved || []).slice(0, 4).map((r) => '<li>' + dot(r.color) + '<span>' + T(esc(r.helper) + ' recuperó ' + esc(nameOf(r)) + ' para ' + esc(r.nick), esc(r.helper) + ' won back ' + esc(nameOf(r)) + ' for ' + esc(r.nick)) + ' ' + says(r) + '</span>' +
      (r.mine ? chips(r.id, ['gracias', 'genial']) : '') + '</li>');
    const ls = (view.lost || []).map((x) => '<li>' + dot('#e0533d') + '<span>' + T(esc(x.by) + ' te quitó ' + esc(nameOf(x)), esc(x.by) + ' took ' + esc(nameOf(x)) + ' from you', esc(x.by) + ' tirou ' + esc(nameOf(x)) + ' de você') + '</span><button type="button" class="tm-go" data-ask="' + int(x.block) + '">' + T('Pedir ayuda', 'Ask for help') + '</button></li>');
    const all = [...rs, ...ls, ...sv2];
    return all.length ? '<ul class="tm-list">' + all.join('') + '</ul>' : '';
  }
  function targetRow() {
    const t = view.team ? target() : null;
    if (!t) return '';
    const nm = t.d.name ? esc(t.d.name) : T('un barrio', 'a district');
    return '<div class="tm-rep">' + dot(teamCol) + '<span>' + (t.miss.length > 1 ? T('A tu equipo le faltan ' + t.miss.length + ' manzanas en ' + nm, 'Your team needs ' + t.miss.length + ' more blocks in ' + nm, 'Faltam ' + t.miss.length + ' quarteirões para sua equipe em ' + nm)
      : T('A tu equipo le falta 1 manzana en ' + nm, 'Your team needs 1 more block in ' + nm, 'Falta 1 quarteirão para sua equipe em ' + nm)) + '</span><button type="button" class="tm-go" data-goal="' + int(t.miss[0]) + '">' + T('Ir', 'Go') + '</button></div>';
  }
  function memberRows() {
    const t = view.team;
    if (!t) return '';
    const mem = (t.members || []).filter((m) => m.blocks || m.me).slice(0, 12);
    return '<p class="tm-h3">' + T('Manzanas de tu equipo en esta ciudad', 'Blocks of your team in this city', 'Quarteirões da sua equipe nesta cidade') + '</p><ul class="tm-list">' + mem.map((m) => '<li>' + dot(m.color) + '<span>' + esc(m.nick) + (m.me ? T(' (tú)', ' (you)', ' (você)') : '') + '</span><b>' + m.blocks + '</b></li>').join('') + '</ul>';
  }
  function friendRows() {
    const fs = view.friends || [];
    if (!fs.length) return '';
    return '<p class="tm-h3">' + T('Manzanas de tus amigos aquí', 'Blocks of your friends here', 'Quarteirões dos seus amigos aqui') + '</p><ul class="tm-list">' + fs.slice(0, 8).map((f) => '<li>' + dot(f.color) + '<span>' + esc(f.nick) + '</span><b>' + f.blocks.length + '</b><button type="button" class="tm-go" data-fly="' + int(f.blocks[0]) + '">' + T('Ver', 'See') + '</button></li>').join('') + '</ul>';
  }
  function chestLine(w, mine) {
    const sc = mine ? mine.score : 0, next = (w.chest || []).find((s) => sc < s[0]);
    if (!next) return '<p class="tm-sub">' + T('Cofre del equipo: completo', 'Team chest: full') + '</p>';
    const pc = Math.round(Math.min(1, sc / next[0]) * 100);
    return '<div class="tm-bar"><i style="width:' + pc + '%"></i><span>' + T('Cofre del equipo: ' + sc + ' de ' + next[0] + ' puntos', 'Team chest: ' + sc + ' of ' + next[0] + ' points', 'Baú da equipe: ' + sc + ' de ' + next[0] + ' pontos') + '</span><b>+' + next[1] + '</b></div>';
  }
  function distWord(n) {
    if (!n) return '';
    return T(' y ', ' and ', ' e ') + n + (n > 1 ? T(' barrios', ' districts') : T(' barrio', ' district'));
  }
  // the teams holding most of all the cities together (the server's real members only)
  function worldRows(w) {
    const me = view.team ? view.team.id : null, ws = (w.world || []).slice(0, 5);
    if (!ws.length) return '';
    return '<p class="tm-h3">' + T('En todas las ciudades', 'All cities') + '</p><ul class="tm-list tm-rank">' + ws.map((s) => '<li class="' + (s.id === me ? 'tm-me' : '') + '"><b>' + s.rank + '</b>' + dot(colOf(s)) +
      '<span>' + esc(s.name) + ' <small>' + s.cities + T(' ciudades', ' cities') + '</small></span><b>' + s.score + '</b></li>').join('') + '</ul>';
  }
  function warRows() {
    const w = view.war;
    if (!w) return '';
    const mine = w.mine, me = view.team ? view.team.id : null;
    const rows = (w.top || []).map((s) => '<li class="' + (s.id === me ? 'tm-me' : '') + '"><b>' + (s.rank || '–') + '</b>' + dot(colOf(s)) + '<span>' + esc(s.name) + ' <small>' + s.blocks + T(' manzanas', ' blocks', ' quarteirões') + distWord(s.dists) + '</small></span><b>' + s.score + '</b></li>');
    const need = mine && !mine.rank ? '<p class="tm-sub">' + T('Tu equipo necesita 2 jugadores con manzanas aquí para tener puntos.', 'Your team needs 2 players with blocks here to get points.', 'Sua equipe precisa de 2 jogadores com quarteirões aqui para ter pontos.') + '</p>' : '';
    const ends = new Date(w.ends).toLocaleDateString(M.lang, { weekday: 'long' });
    const pz = (w.prizes || []).map((n, i) => '<span class="wo-top' + (i + 1) + '"><i>' + (i + 1) + '</i><b>+' + n + ' <i class="me-c"></i></b></span>').join('');
    return '<p class="tm-h3">' + T('La guerra de equipos acaba el ', 'The team war ends on ', 'Guerra de equipes até ') + esc(ends) + '</p>' + (rows.length ? '<ul class="tm-list tm-rank">' + rows.join('') + '</ul>' : '<p class="tm-sub">' + T('Ningún equipo tiene manzanas aquí todavía.', 'No team holds blocks here yet.') + '</p>') +
      need + (view.team ? chestLine(w, mine) : '') + '<div class="wo-prizes">' + pz + '</div>' + worldRows(w) + '<div class="v151-chips"><span class="v151-chip">' + T('Manzana', 'Block', 'Quarteirão') + ' <em>+1' + T(' punto', ' point', ' ponto') + '</em></span><span class="v151-chip">' + T('Planta', 'Floor', 'Andar') + ' <em>+1' + T(' punto', ' point', ' ponto') + '</em></span><span class="v151-chip">' + T('Barrio', 'District', 'Bairro') + ' <em>+' + int(w.dpts || 3) + T(' puntos', ' points', ' pontos') + '</em></span></div>';
  }
  function joinRows() {
    const js = view.join || [];
    if (!js.length && !view.team && M.B && M.B.teamOpen && !M.B.teamOpen()) {   // the tab on Inicio still has its lock: do not send him there
      return '<p class="tm-sub">' + T('Podrás unirte a un equipo más adelante, al pasar niveles en Aventura.', 'You can join a team later on, as you pass Adventure levels.', 'Você vai poder entrar numa equipe mais para a frente, passando níveis na Aventura.') + '</p>';
    }
    if (!js.length) return view.team ? '' : '<p class="tm-sub">' + T('Únete a un equipo desde Equipo, en Inicio: aquí jugaréis juntos.', 'Join a team from Team on the home screen: here you play together.') + '</p>';
    return '<p class="tm-h3">' + T('Equipos que juegan aquí', 'Teams playing here') + '</p><ul class="tm-list">' + js.map((t) => '<li>' + dot(colOf(t)) + '<span>' + esc(t.name) + ' <small>' + t.here + T(' jugadores aquí', ' players here', ' jogadores aqui') + '</small></span><button type="button" class="tm-go" data-join="' + int(t.id) + '">' + T('Unirme', 'Join') + '</button></li>').join('') + '</ul>';
  }
  function head() {
    const t = view.team;
    if (!t) return '<h2><img src="art/city/team.webp" alt="">' + T('Equipo', 'Team') + '</h2>';
    return '<div class="tm-head">' + dot(colOf(t)) + '<h2>' + esc(t.name) + '</h2></div><p class="tm-sub">' + t.here + T(' jugadores con manzanas en ', ' players with blocks in ', ' jogadores com quarteirões em ') + esc(cityName(city())) + '</p>' + nightLine();
  }
  const nightWords = (n) => T('Anoche: ganadas ' + n.won + ', defendidas ' + n.held + ', perdidas ' + n.lost, 'Last night: ' + n.won + ' won, ' + n.held + ' defended, ' + n.lost + ' lost',
    'Ontem à noite: ganhos ' + n.won + ', defendidos ' + n.held + ', perdidos ' + n.lost);
  const nightBox = (cls, v, one, many) => '<span class="' + cls + '">' + v + '<small>' + (v === 1 ? one : many) + '</small></span>';
  function nightLine() {
    const n = view.night;
    if (!n || !(n.won + n.held + n.lost)) return '';
    return '<p class="tm-h3">' + T('Manzanas de anoche', 'Blocks last night', 'Quarteirões de ontem à noite') + '</p><div class="wo-tally">' + nightBox('wo-good', n.won, T('ganada', 'won', 'ganho'), T('ganadas', 'won', 'ganhos')) +
      nightBox('wo-good', n.held, T('defendida', 'defended', 'defendido'), T('defendidas', 'defended', 'defendidos')) + nightBox('wo-bad', n.lost, T('perdida', 'lost', 'perdido'), T('perdidas', 'lost', 'perdidos')) + '</div>';
  }
  // opened before this city's team is here: it says it is loading, then becomes the team's sheet or says there is no connection
  let waitP = null;
  const OFF = () => T('No hay conexión a internet.', 'There is no internet connection.', 'Não há conexão com a internet.');
  function openEmpty() {
    sync(true);
    // without a connection: why, what the team is good for, try again
    const d = M.sheet('<h2>' + T('Equipo', 'Team') + '</h2><div class="sk-why"><img src="art/city/team.webp" alt=""><p class="tm-wait">' + (busy ? T('Cargando tu equipo…', 'Loading your team…', 'Carregando sua equipe…') : OFF()) + '</p><p class="tm-sub">' +
      T('Tu equipo puede recuperar las manzanas que te quiten. Un barrio entero de tu equipo da más alquiler.', 'Your team can win back the blocks others take from you. A whole district held by your team pays more rent.', 'Sua equipe pode recuperar os quarteirões que tirarem de você. Um bairro inteiro da sua equipe dá mais aluguel.') + '</p></div>',
    [[T('Reintentar', 'Try again', 'Tentar de novo'), 'g', () => open(), true], [T('Invitar a un amigo', 'Invite a friend', 'Convidar um amigo'), '', invite], [T('Vale', 'OK'), 'w']], { cls: 'tm-sheet' });
    waitP = d && busy ? d.querySelector('.tm-wait') : null;
  }
  function loaded() {   // the answer came, or it never will
    if (busy) return;   // that was the city before: this one's is on its way
    const p = waitP;
    waitP = null;
    if (!p || !p.isConnected || !M.sheetOpen()) return;   // closed, or another sheet took its place
    if (view) open(); else p.textContent = OFF();
  }
  function open() {
    if (!view) { openEmpty(); return; }
    const html = head() + targetRow() + rallyRows() + memberRows() + friendRows() + warRows() + joinRows();
    const d = M.sheet(html, [[T('Invitar a un amigo', 'Invite a friend', 'Convidar um amigo'), 'g', invite], [T('Vale', 'OK'), 'w']], { cls: 'tm-sheet' });
    if (d) wire(d);
    if (M.look && M.look.badge) M.look.badge('team', 0);
    sync(false);
  }
  const rallyById = (id) => (view.rallies || []).find((x) => x.id === id);
  const lostAt = (i) => (view.lost || []).find((y) => y.block === i);
  function onHelp(ev) {
    ev.stopPropagation();
    const r = rallyById(int(ev.currentTarget.dataset.help));
    M.closeSheet();
    if (r) help(r);
  }
  function onAsk(ev) {
    ev.stopPropagation();
    const b = ev.currentTarget, x = lostAt(int(b.dataset.ask));
    b.disabled = true;
    if (x) ask(x, b);
  }
  function onGoal(ev) {
    ev.stopPropagation();
    const k = blockAt(int(ev.currentTarget.dataset.goal));
    M.closeSheet();
    if (k) M.fly(M.boardCam(k), () => M.tapBlock(k), 500);
  }
  function wire(d) {
    d.querySelectorAll('[data-help]').forEach((b) => b.addEventListener('click', onHelp));
    d.querySelectorAll('[data-ask]').forEach((b) => b.addEventListener('click', onAsk));
    d.querySelectorAll('[data-say]').forEach((b) => b.addEventListener('click', (ev) => { ev.stopPropagation(); b.disabled = true; say(int(b.dataset.r), b.dataset.say, b); }));
    d.querySelectorAll('[data-fly]').forEach((b) => b.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const k = blockAt(int(b.dataset.fly));
      M.closeSheet();
      if (k) M.fly({ x: M.mid(k)[0], y: M.mid(k)[1] });
    }));
    d.querySelectorAll('[data-goal]').forEach((b) => b.addEventListener('click', onGoal));
    d.querySelectorAll('[data-join]').forEach((b) => b.addEventListener('click', (ev) => { ev.stopPropagation(); joinAsk(int(b.dataset.join)); }));
  }
  function joinAsk(id) {
    const t = (view.join || []).find((x) => x.id === id);
    if (!t) return;
    const leave = view.team ? T('Dejas ' + esc(view.team.name) + '. ', 'You leave ' + esc(view.team.name) + '. ') : '';
    M.sheet('<h2>' + esc(t.name) + '</h2><p>' + leave + T('Tus manzanas sumarán para este equipo.', 'Your blocks will count for this team.') + '</p>',
      [[T('Unirme', 'Join'), 'g', () => join(id)], [T('Ahora no', 'Not now'), 'w']]);
  }
  function join(id) {
    M.call('POST', '/v1/city/team/join', { team: id }).then(() => {
      M.toast(T('Ya estás en el equipo', 'You are in the team'), 2400);
      track('team_join', { city: city() });
      sync(true);
    }, (err) => M.toast(noAnswer(err) ? NO_NET() : T('No se ha podido: el equipo puede estar lleno', 'Could not join: the team may be full'), 2600));
  }

  // ---------------- the morning report line (S2's report sheet) ----------------
  function reportLine() {
    if (!view || (!view.team && !(view.rallies || []).length)) return '';
    const n = view.night, r = (view.rallies || []).find((x) => !x.mine);
    const night = view.team && n ? T('Tu equipo. ', 'Your team. ', 'Sua equipe. ') + nightWords(n) : '';
    const sosTxt = r ? T(esc(r.nick) + ' necesita ayuda en ' + esc(nameOf(r)), esc(r.nick) + ' needs help at ' + esc(nameOf(r))) : '';
    const lost = (view.lost || []).length ? T('Tu equipo puede recuperar tus manzanas perdidas', 'Your team can win back the blocks you lost', 'Sua equipe pode recuperar os quarteirões que você perdeu') : '';
    const say = sosTxt || lost || night;   // one thing in the news, the most urgent; the team's panel has the rest
    if (!say) return '';
    return '<div class="tm-rep">' + dot(teamCol || '#8d887a') + '<span>' + say + '</span><button type="button" class="tm-go" data-team="1">' + T('Equipo', 'Team') + '</button></div>';
  }
  M.on('sheet:open', (e) => {
    const d = M.$('sheet') && M.$('sheet').firstElementChild;
    if (!d || !e || !e.opt || e.opt.cls !== 'wo-sheet') return;
    if (!d.querySelector('.tm-rep')) {
      const line = reportLine(), h = d.querySelector('.sk-sub') || d.querySelector('.sk-h') || d.querySelector('h2');
      if (line && h) h.insertAdjacentHTML('afterend', line);   // eslint-disable-line no-unsanitized/method -- reportLine() esc()'s every name
    }
    const b = d.querySelector('.tm-rep [data-team]');
    if (b) b.addEventListener('click', (ev) => { ev.stopPropagation(); M.closeSheet(); setTimeout(open, 200); });
  });

  // ---------------- the rail button ----------------
  const ICON = '<svg viewBox="0 0 24 24"><circle cx="8" cy="7.5" r="3.3"/><circle cx="16.5" cy="8.5" r="2.8"/><path d="M1.8 19.2c0-3.6 2.8-6.3 6.2-6.3s6.2 2.7 6.2 6.3v1H1.8z"/><path d="M15.4 20.2v-1c0-1.9-.7-3.6-1.9-4.9.9-.6 1.9-.9 3-.9 2.9 0 5.2 2.3 5.2 5.4v1.4z"/></svg>';
  function mount() {
    if (btn) return;
    if (M.look && M.look.btn && M.look.ICON) {
      M.look.ICON.team = ICON;
      btn = M.look.btn({ name: 'team', icon: 'team', es: 'Equipo', en: 'Team', order: 4, tap: open });   // its sticker: look.js ART_OF.team
    } else {
      btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mu-p mu-onmap tm-btn';
      btn.innerHTML = ICON + '<b class="tm-n"></b>';   // eslint-disable-line no-unsanitized/property -- a constant icon
      btn.addEventListener('click', (ev) => { ev.stopPropagation(); M.sfx('tap'); open(); });
      const ui = M.$('ui');
      if (ui) ui.appendChild(btn);
    }
    paintBtn();
  }
  function paintBtn() {
    if (!btn) return;
    const n = view ? (view.rallies || []).filter((r) => !r.mine).length + (view.lost || []).length : 0;
    if (M.look && M.look.badge) M.look.badge('team', n);
    else {
      const b = btn.querySelector('.tm-n');
      if (b) b.textContent = n ? String(n) : '';
      btn.classList.toggle('tm-has', n > 0);
    }
    if (teamCol) btn.style.setProperty('--tm-col', teamCol);
  }

  // ---------------- when ----------------
  M.on('boot', () => {
    if (M.B && M.B.cfg) Object.assign(cfg, M.B.cfg('city.team', cfg));
    mount();
  });
  M.on('city:loaded', (e) => { use(e.id); dhKey = ''; sync(true); });
  M.on('resume', () => sync(true));
  M.on('tick:minute', () => sync(false));
  M.on('world:sync', dirty);
  M.on('block:won', dirty);
  M.on('block:lost', () => { dirty(); lastAt = 0; });   // the next minute's sync brings «Pedir ayuda» for it
  // the war hour (21-22 h, x2): the team's next district in one line
  M.on('war', (e) => {
    const t = e && e.on && view && view.team ? target() : null;
    if (!t) return;
    const nm = t.d.name || T('el barrio', 'the district');
    M.toast((t.miss.length > 1 ? T('A tu equipo le faltan ' + t.miss.length + ' manzanas en ' + nm, 'Your team needs ' + t.miss.length + ' more blocks in ' + nm, 'Faltam ' + t.miss.length + ' quarteirões para sua equipe em ' + nm)
      : T('A tu equipo le falta 1 manzana en ' + nm, 'Your team needs 1 more block in ' + nm, 'Falta 1 quarteirão para sua equipe em ' + nm)), 3600);
  });
  M.on('meta:district', dirty);
  function openSoon() { sync(true); setTimeout(() => M.whenMap(open), 900); }
  M.on('link', (e) => {
    if (!e || !/^city_(rally|saved|teamwar)$/.test(e.kind)) return;
    if (e.city && e.city !== city() && M.cities && M.cities.has && M.cities.has(e.city)) M.whenMap(() => M.cities.load(e.city, openSoon));
    else M.whenMap(openSoon);
  });

  M.team = { view: () => view, ally, rentMult, reportLine, open, invite, target, sync: () => sync(true), cfg };
})();
