// Teselo 1.6.1 «Regala una manzana»: a paid present (Play product block_gift, consumable). The player picks a block of the
// city, writes who it is for and a short dedication, sees the certificate and pays; the picture can be shared for ever and
// this phone's map shows a tag on the block. Drawing and file sharing: share.js (M.share.draw, M.share.send).
// PRIVACY: names and dedications live only in this phone's localStorage 'tz_city_gifts'. NOT in M.sv: core.js keep() copies sv
// into the game's save, and that one goes to the server. Nothing typed here is ever passed to track() or the bridge.
// PAYMENT: an order (a copy of the draft) is stored before the billing sheet; ui.js writes a paid credit into the game's
// save as the purchase lands (now, later or at the next start); claim() turns a credit + an order into a gift, stores it, and
// only then drops the credit. The app may die at any point: the next start goes on from there.
(function () {
  'use strict';
  const M = window.M;
  if (!M) return;
  M.loaded.push('gift');
  const T = M.T, KEY = 'tz_city_gifts', NAME_MAX = 18, SAY_MAX = 40, DAY = 864e5;
  const esc = M.esc, D = () => (M.share && M.share.draw) || null;
  const cityName = () => (M.cities && M.cities.name ? M.cities.name(M.sv.city) : M.sv.city);
  const ftueDone = () => !M.ftue || M.ftue.step === 'done';
  const closeWord = () => T('Cerrar', 'Close', 'Fechar');
  function track(step, k) {
    if (M.B && M.B.track) { try { M.B.track('city_' + step, { k: 'gift:' + k, n: 0, city: M.sv.city || '' }); } catch (e) { M.report('gift track', e); } }
  }

  // ---------------- what this phone keeps ----------------
  const arr = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);
  function load() {
    let j = null;
    try { j = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { j = null; }   // nothing yet, or broken
    const o = j && typeof j === 'object' ? j : {};
    return { draft: o.draft && typeof o.draft === 'object' ? o.draft : { to: '', say: '', i: -1, city: '' },
      seen: Number(o.seen) || 0, nb: Array.isArray(o.nb) ? o.nb.map(String) : [], orders: arr(o.orders).filter((x) => Date.now() - x.at < (x.pend ? 7 : 30) * DAY), list: arr(o.list) };
  }
  const S = load();
  function store() {
    try { localStorage.setItem(KEY, JSON.stringify(S)); return true; } catch (e) { M.report('gift save', e); return false; }
  }
  const clean = (s, n) => [...String(s || '').replace(/\s+/g, ' ')].slice(0, n).join('');

  // ---------------- the store ----------------
  function shop() {
    const none = { ok: false, price: '' };
    try {
      const B = M.B;
      if (!B || !B.giftShop || !B.giftBuy || !D() || (B.cfg && B.cfg('city.gift.on', true) === false)) return none;
      return B.giftShop();
    } catch (e) { M.report('gift shop', e); return none; }
  }
  const credits = () => { try { return M.B && M.B.giftPaid ? M.B.giftPaid() : []; } catch (e) { M.report('gift paid', e); return []; } };
  function orderOf(oid) {   // -1 = none on this phone
    const at = S.orders.findIndex((o) => o.oid === oid);
    if (at >= 0) return at;
    for (let i = S.orders.length - 1; i >= 0; i--) if (S.orders[i].pend) return i;   // the latest one still waiting
    return S.orders.length - 1;
  }
  // a paid credit meets its order: the one just paid, else one with a payment that was pending, else the last one written
  function claim(oid) {
    let made = null;
    for (const id of credits()) {
      if (S.list.some((g) => g.pay === id)) { M.B.giftDone(id); continue; }   // the app died between the two writes
      const at = orderOf(oid);
      if (at < 0) break;   // paid with no order here (another phone): the form offers it as already paid
      const o = S.orders[at], draft = S.draft;
      S.orders.splice(at, 1);
      const g = { ...o, pay: id, pend: 0 };
      S.list.push(g);
      S.draft = { to: '', say: '', i: -1, city: '' };
      if (!store()) { S.list.pop(); S.orders.splice(at, 0, o); S.draft = draft; noRoom(); break; }
      M.B.giftDone(id);
      if (!made || g.oid === oid) made = g;
    }
    if (made) { hereOf = ''; M.kick(); }
    return made;
  }
  const noRoom = () => M.toast(T('No queda espacio en el móvil para guardar el regalo', 'No space left on this phone to save the gift', 'Sem espaço no celular para salvar o presente'), 3500);
  function claimSoon() {
    const g = claim('');
    if (g) { track('offer', 'late'); whenFree(() => openGift(g)); }
  }
  function whenFree(fn, n) {
    const tries = n || 0;
    if (tries > 400) return;
    if (!M.sheetOpen() && M.scene === 'map' && !picking) { fn(); return; }
    setTimeout(() => whenFree(fn, tries + 1), 1500);
  }

  // ---------------- the block, copied: the certificate stays as it was bought, in any city ----------------
  const r1 = (v) => Math.round(v * 10) / 10;
  function snap(k) {
    const cx = (k.x0 + k.x1) / 2, cy = (k.y0 + k.y1) / 2, far = Math.max(k.x1 - k.x0, k.y1 - k.y0) * 1.7, near = [], own = [];
    for (const b of M.order || []) {
      if (!b.p || !b.m) continue;
      const q = { p: b.p.map((p) => [r1(p[0] - cx), r1(p[1] - cy)]), h: r1(b.h || 6), m: [r1(b.m[0] - cx), r1(b.m[1] - cy)] };
      if (b.k === k) own.push({ ...q, k: 'me', c: b.c0 || b.c || '#2f6f9f' });
      else {
        const d = Math.hypot(q.m[0], q.m[1]);
        if (d < far) near.push([d, { ...q, k: 'near' }]);
      }
    }
    near.sort((a, b) => a[0] - b[0]);
    return [...own, ...near.slice(0, 60).map((x) => x[1])];
  }
  function placeOf(k) {
    const c = window['CITY_STREETS'], l = c && c[M.sv.city];
    return (k.names && k.names[0]) || (l && l[k.i]) || '';
  }
  const isWinter = (d) => d.getMonth() === 11 || (d.getMonth() === 0 && d.getDate() <= 6);
  function record(k, to, say) {
    const now = new Date();
    return { oid: now.getTime().toString(36) + Math.random().toString(36).slice(2, 7), at: now.getTime(), city: M.sv.city, i: k.i, cname: cityName(), place: placeOf(k),
      to, say, win: isWinter(now) ? 1 : 0, b: snap(k) };
  }
  const blockNo = (g) => T('Manzana ', 'Block ', 'Quarteirão ') + (g.i + 1);
  const whereOf = (g) => (g.place || blockNo(g)) + ', ' + g.cname;
  function dateOf(g) {
    let loc = 'es';
    if (M.PT) loc = 'pt-BR'; else if (M.EN) loc = 'en';
    try { return new Date(g.at).toLocaleDateString(loc, { day: 'numeric', month: 'long', year: 'numeric' }); } catch (e) { return new Date(g.at).toISOString().slice(0, 10); }
  }

  // ---------------- the certificate, 1080 x 1350 ----------------
  const W = 1080, H = 1350;
  const PAPER = { sky0: '#2aa39a', sky1: '#14616f', paper: '#fbf5e8', land: '#d3e8df', near: '#b4cec7' };
  const WINTER = { sky0: '#2b5c86', sky1: '#173553', paper: '#fbfaf5', land: '#e6eff4', near: '#c0d2dd' };
  // one line that always fits whole: a paid name is never cut
  function line(g, s, y, size, col, max) {
    D().text(g, s, W / 2, -500, { size, col, align: 'center' });   // sets the font: measured below
    const w = g.measureText(s).width;
    D().text(g, s, W / 2, y, { size: w > max ? Math.floor(size * max / w) : size, col, align: 'center' });
  }
  function flake(g, x, y, r) {
    g.beginPath();
    for (let a = 0; a < 6; a++) {
      const c = Math.cos(a * Math.PI / 3), s = Math.sin(a * Math.PI / 3), t = r * 0.6, u = r * 0.28;
      g.moveTo(x, y); g.lineTo(x + c * r, y + s * r);
      for (const e of [-1, 1]) {
        g.moveTo(x + c * t, y + s * t);
        g.lineTo(x + c * t + Math.cos(a * Math.PI / 3 + e * 0.8) * u, y + s * t + Math.sin(a * Math.PI / 3 + e * 0.8) * u);
      }
    }
    g.lineCap = 'round'; g.lineWidth = Math.max(2, r * 0.11); g.stroke();
  }
  function snow(g, x, y, w, h) {
    g.fillStyle = 'rgba(255,255,255,.92)';
    for (let i = 0; i < 70; i++) {
      g.beginPath();
      g.arc(x + ((i * 0.618034) % 1) * w, y + ((i * 0.754878) % 1) * h, 3 + (i % 4) * 1.5, 0, 7);
      g.fill();
    }
  }
  // a frame of tiles around the paper
  function frame(g, C) {
    const s = 45, nx = W / s, ny = H / s, V = D().VIVID;
    const lg = g.createLinearGradient(0, 0, 0, H);
    lg.addColorStop(0, C.sky0); lg.addColorStop(1, C.sky1);
    g.fillStyle = lg; g.fillRect(0, 0, W, H);
    for (let i = 0; i < nx; i++) {
      for (let j = 0; j < ny; j++) {
        if (i && j && i < nx - 1 && j < ny - 1) continue;
        D().tile(g, i * s + 2, j * s + 2, s - 4, V[(i * 3 + j * 5) % V.length]);
      }
    }
    g.fillStyle = C.paper; D().rr(g, 58, 58, W - 116, H - 116, 30); g.fill();
  }
  async function draw(o) {
    const X = D(), C = o.win ? WINTER : PAPER, cv = X.canvas(W, H), g = cv.getContext('2d'), ink = '#24393d', py = o.say ? 366 : 306, ph = 936 - py;
    await X.fontReady();
    frame(g, C);
    if (o.win) { g.strokeStyle = '#8fb6cf'; flake(g, 124, 124, 34); flake(g, W - 124, 124, 34); }
    line(g, T('Esta manzana de casas de ' + o.cname + ' es para', 'This block in ' + o.cname + ' is for', 'Este quarteirão em ' + o.cname + ' é para'), 124, 42, ink, 720);
    line(g, o.to || T('Nombre', 'Name', 'Nome'), 218, 124, o.win ? '#1f4f7a' : '#17695a', 880);
    if (o.say) line(g, o.say, 320, 48, ink, 880);
    g.save();
    X.rr(g, 90, py, 900, ph, 36); g.fillStyle = C.land; g.fill(); g.clip();
    const own = o.b.filter((b) => b.k === 'me');
    const style = (k) => (k === 'me' ? { mine: true, col: null, base: C.near, h: 1 } : { mine: false, col: null, base: C.near, h: 0.3 });
    if (own.length) X.drawCity(g, o.b, { x: 130, y: py + 40, w: 820, h: ph - 80 }, { r: 0.62, t: 0.8, style, fit: own, pad: 0.84 });
    if (o.win) snow(g, 90, py, 900, ph);
    X.credit(g, 114, py + ph - 26);
    g.restore();
    g.strokeStyle = '#ffffff'; g.lineWidth = 8; X.rr(g, 90, py, 900, ph, 36); g.stroke();
    line(g, o.place || blockNo(o), 986, 56, ink, 880);
    line(g, (o.place ? blockNo(o) + ', ' : '') + o.cname, 1042, 36, ink, 880);
    line(g, dateOf(o), 1088, 34, '#4d6165', 880);
    g.fillStyle = C.sky1; X.rr(g, 90, 1118, 900, 130, 30); g.fill();
    X.brand(g, W, 1116);
    line(g, T('Regalo dentro del juego Teselo. No da ningún derecho sobre el lugar real.', 'A gift inside the Teselo game. It gives no rights over the real place.', 'Presente dentro do jogo Teselo. Não dá nenhum direito sobre o lugar real.'), 1270, 25, ink, 900);
    if (o.mark) mark(g);
    return cv;
  }
  // before it is paid: the words «Vista previa» across it
  function mark(g) {
    g.save();
    g.translate(W / 2, H / 2); g.rotate(-0.5); g.globalAlpha = 0.5;
    for (const y of [-380, 0, 380]) D().text(g, T('Vista previa', 'Preview', 'Prévia'), 0, y, { size: 150, col: '#ffffff', align: 'center', edge: '#24393d', edgeW: 6 });
    g.restore();
  }
  function show(box, cv) {
    let pv = box.querySelector('canvas');
    if (!pv) {
      pv = document.createElement('canvas');
      pv.width = 540; pv.height = 675; pv.className = 'sh-cv';
      box.appendChild(pv);
    }
    pv.getContext('2d').drawImage(cv, 0, 0, 540, 675);
  }

  // ---------------- choosing the block on the map ----------------
  let picking = null;
  function blockAt(X, Y) {
    const a = M.net && M.net.pick(X, Y);
    if (a) return a;
    const [x, y] = M.inv(X, Y + 4);
    let best = null, bd = 1e9;
    for (const k of M.play) {
      if (x < k.x0 - 8 || x > k.x1 + 8 || y < k.y0 - 8 || y > k.y1 + 8) continue;
      const d = Math.hypot((k.x0 + k.x1) / 2 - x, (k.y0 + k.y1) / 2 - y);
      if (d < bd) { bd = d; best = k; }
    }
    return best;
  }
  // the map's own scene moves the map; only a plain tap is taken from it (no duel, no block sheet)
  // words + then: another module asks for a block the same way (giant.js)
  function pick(words, then) {
    if (picking || !M.C) return;
    if (M.scene !== 'map') { M.toast(T('Abre el mapa para elegir la manzana', 'Open the map to choose the block', 'Abra o mapa para escolher o quarteirão'), 2400); return; }
    const sc = M.scenes.map, old = { down: sc.down, move: sc.move, up: sc.up, back: sc.back }, t = { n: 0, x: 0, y: 0, far: true };
    const bar = document.createElement('div'), b = document.createElement('button'), s = document.createElement('span');
    bar.className = 'gi-bar'; bar.setAttribute('role', 'status');
    s.textContent = words || T('Toca la manzana de casas que quieres regalar', 'Tap the city block you want to give', 'Toque no quarteirão que quer dar');
    b.type = 'button'; b.textContent = T('Cancelar', 'Cancel', 'Cancelar');
    bar.append(s, b);
    M.$('ui').appendChild(bar);
    document.body.classList.add('gi-fade');
    requestAnimationFrame(() => { if (picking === end) document.body.classList.add('gi-pick'); });
    const end = () => {
      if (picking !== end) return;
      picking = null;
      Object.assign(sc, old);
      if (!old.back) delete sc.back;
      document.body.classList.remove('gi-pick');
      setTimeout(() => { if (!picking) document.body.classList.remove('gi-fade'); }, 220);
      bar.remove();
    };
    picking = end;
    b.addEventListener('click', (e) => { e.stopPropagation(); M.sfx('tap'); end(); });
    sc.down = (e) => {
      if (e.isPrimary) { t.n = 0; t.x = e.clientX; t.y = e.clientY; t.far = false; }
      if (++t.n > 1) t.far = true;
      old.down.call(sc, e);
    };
    sc.move = (e) => {
      if (Math.hypot(e.clientX - t.x, e.clientY - t.y) > 8) t.far = true;
      old.move.call(sc, e);
    };
    sc.up = (e) => {
      if (t.far) { old.up.call(sc, e); return; }
      sc.cancel(e);
      const k = blockAt(e.clientX, e.clientY);
      if (!k) return;
      end();
      M.sfx('pick');
      (then || form)(k);
    };
    sc.back = () => { end(); return true; };
  }

  // ---------------- the form: who, a few words, the picture, the price ----------------
  let buying = false;
  function spare() { return S.orders.some((o) => o.pend) ? 0 : credits().filter((id) => !S.list.some((g) => g.pay === id)).length; }
  function form(k) {
    const st = shop(), paid = spare() > 0;
    if (!k || (!st.ok && !paid)) return;
    const dr = S.draft;
    dr.i = k.i; dr.city = M.sv.city;
    const pay = paid ? T('Crear el regalo ya pagado', 'Make the gift you already paid for', 'Criar o presente já pago') : '<span>' + T('Comprar el regalo', 'Buy the gift', 'Comprar o presente') + '</span><span>' + esc(st.price) + '</span>';
    const base = record(k, '', '');
    const field = (id, label, max, v) => '<label class="gi-f"><span>' + label + '</span><input type="text" data-gi="' + id + '" maxlength="' + max + '" autocomplete="off" spellcheck="false" enterkeyhint="done" value="' + esc(v) + '"></label>';
    const d = M.sheet('<div class="gi"><h2 class="v151-hd"><span>' + T('Regala esta manzana de casas', 'Give this city block as a gift', 'Dê este quarteirão de presente') + '<small>' + esc(whereOf(base)) + '</small></span></h2><div class="sh-prev"></div>' +
      field('to', T('Para quién es', 'Who it is for', 'Para quem é'), NAME_MAX, dr.to) + field('say', T('Dedicatoria (opcional)', 'Message (optional)', 'Dedicatória (opcional)'), SAY_MAX, dr.say) +
      '<p class="gi-s">' + T('Recibes esta imagen para enviarla. Es un regalo dentro del juego Teselo y no da ningún derecho sobre el lugar real. El nombre y la dedicatoria se guardan solo en este móvil.',
        'You get this picture to send. It is a gift inside the Teselo game and gives no rights over the real place. The name and the message are kept only on this phone.',
        'Você recebe esta imagem para enviar. É um presente dentro do jogo Teselo e não dá nenhum direito sobre o lugar real. O nome e a dedicatória ficam só neste celular.') + '</p></div>',
    [[pay, 'g', () => { buy(d, k); }, true], [T('Elegir otra manzana', 'Choose another block', 'Escolher outro quarteirão'), 'w', () => pick()], [closeWord(), 'w']], { cls: 'gi-sheet' });
    if (!d) return;
    track('offer', 'form');
    let seq = 0, timer = 0;
    const box = d.querySelector('.sh-prev');
    const paint = async () => {
      const my = ++seq;
      try {
        const cv = await draw({ ...base, to: dr.to.trim(), say: dr.say.trim(), mark: true });
        if (my === seq && box.isConnected) show(box, cv);
      } catch (e) { M.report('gift preview', e); }
    };
    for (const inp of d.querySelectorAll('input[data-gi]')) {
      const id = inp.dataset.gi;
      inp.addEventListener('input', () => {
        S.draft[id] = clean(inp.value, id === 'to' ? NAME_MAX : SAY_MAX);
        dr[id] = S.draft[id];
        clearTimeout(timer);
        timer = setTimeout(() => { store(); paint(); }, 300);
      });
      inp.addEventListener('change', store);
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); inp.blur(); } });
    }
    paint();
  }
  function askName(d) {
    const inp = d && d.querySelector('input[data-gi="to"]');
    if (inp) inp.focus();
    M.toast(T('Escribe para quién es el regalo', 'Write who the gift is for', 'Escreva para quem é o presente'), 2400);
  }
  function waits(o) {   // the store took the order, the money comes later (cash, a slow card)
    track('offer', 'pend');
    o.pend = 1;
    S.draft = { to: '', say: '', i: -1, city: '' };
    store();
    M.closeSheet();
    M.toast(T('Pago pendiente. Cuando se complete, toca en el mapa este sitio para ver el regalo: ', 'Payment pending. Once it completes, tap this place on the map to see the gift: ', 'Pagamento pendente. Quando for concluído, toque neste lugar no mapa para ver o presente: ') + whereOf(o), 5000);
  }
  async function buy(d, k) {
    if (buying) return;
    const to = clean(S.draft.to, NAME_MAX).trim(), say = clean(S.draft.say, SAY_MAX).trim();
    if (!to) { askName(d); return; }
    const o = record(k, to, say), free = spare() > 0;
    S.orders.push(o);
    if (!store()) { S.orders.pop(); noRoom(); return; }   // nothing is charged that could not be kept
    if (free) { bought(claim(o.oid)); return; }
    buying = true;
    const btn = d && d.querySelector(':scope > button.mu-g');
    if (btn) btn.disabled = true;
    track('click', 'buy');
    let r = null;
    try { r = await M.B.giftBuy(); } catch (e) { M.report('gift buy', e); }
    buying = false;
    if (btn) btn.disabled = false;
    if (r && r.ok) { track('offer', 'paid'); bought(claim(o.oid)); return; }
    if (r && r.pending) { waits(o); return; }
    const why = r && r.why === 'cancel' ? 'no' : 'fail';
    track('click', why);
    S.orders = S.orders.filter((x) => x !== o);   // the draft stays: nothing is typed twice
    store();
    if (why === 'fail') M.toast(T('El pago no se ha completado', 'The payment did not go through', 'O pagamento não foi concluído'), 3000);
  }
  function bought(g) {
    if (!g) return;
    if (M.sheetOpen()) M.closeSheet();
    whenFree(() => { M.sfx('win'); openGift(g); });
  }

  // ---------------- a gift that is paid ----------------
  async function openGift(g) {
    let cv = null;
    const d = M.sheet('<div class="gi"><h2>' + esc(T('Regalo para ', 'Gift for ', 'Presente para ') + g.to) + '</h2><div class="sh-prev"></div><p class="gi-s">' +
      T('Este regalo se guarda solo en este móvil. Guarda la imagen para no perderla.', 'This gift is kept only on this phone. Save the picture so you do not lose it.', 'Este presente fica só neste celular. Salve a imagem para não perdê-la.') + '</p></div>',
    [[T('Enviar o guardar la imagen', 'Send or save the picture', 'Enviar ou salvar a imagem'), 'g', () => { if (cv) send(g, cv); }, true], [closeWord(), 'w']], { cls: 'gi-sheet gi-done' });
    if (d) cv = await D().fill(d, d.querySelector('.sh-prev'), () => draw(g), (c) => c, 'gift picture');
  }
  let sending = false;
  async function send(g, cv) {
    if (sending) return;
    sending = true;
    const txt = T('Una manzana de casas de ' + g.cname + ' para ' + g.to + ', regalo del juego Teselo.', 'A block in ' + g.cname + ' for ' + g.to + ', a gift from the Teselo game.', 'Um quarteirão em ' + g.cname + ' para ' + g.to + ', presente do jogo Teselo.');
    try { await M.share.send(cv, 'image/png', 'teselo-regalo-' + g.oid + '.png', D().withLinks(txt, null, 'city_gift'), 'gift', { whole: true }); } catch (e) { M.report('gift send', e); } finally { sending = false; }
  }
  const giftRow = (g, i) => '<button type="button" class="gi-row" data-gift="' + i + '"><span><b>' + esc(g.to) + '</b><small>' + esc(whereOf(g)) + '</small></span><small>' + esc(dateOf(g)) + '</small></button>';
  function list() {
    const pend = S.orders.filter((o) => o.pend);
    const wait = (o) => '<div class="gi-row gi-wait"><span><b>' + esc(o.to) + '</b><small>' + esc(whereOf(o)) + '</small></span><small>' + T('Pago pendiente', 'Payment pending', 'Pagamento pendente') + '</small></div>';
    const d = M.sheet('<div class="gi"><h2><img src="art/city/gift.webp" alt="">' + T('Mis regalos', 'My gifts', 'Meus presentes') + '</h2>' + pend.map(wait).join('') + S.list.map(giftRow).reverse().join('') + '</div>',
      [shop().ok || spare() ? [T('Hacer otro regalo', 'Make another gift', 'Dar outro presente'), 'g', () => fresh()] : null, [closeWord(), 'w']], { cls: 'gi-sheet' });
    if (!d) return;
    for (const b of d.querySelectorAll('[data-gift]')) {
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        M.sfx('tap');
        M.closeSheet();
        openGift(S.list[Number(b.dataset.gift)]);
      });
    }
  }
  // a new one: back to the draft that was being written in this city, else choose on the map
  function fresh() {
    const dr = S.draft, k = dr.to && dr.city === M.sv.city && dr.i >= 0 && M.play.find((x) => x.i === dr.i);
    if (k) form(k); else pick();
  }
  function open() {
    track('click', 'more');
    if (S.list.length || S.orders.some((o) => o.pend)) list(); else fresh();
  }

  // ---------------- where it is offered: any block's sheet (meta.js) and «Más» ----------------
  // had: only a gift this block already has (a block with an offer or a boss of its own does not sell one)
  function button(k, had) {
    if (!k || !ftueDone()) return null;
    const g = mine(k.i);
    if (g) return [esc(T('Ver el regalo para ', 'See the gift for ', 'Ver o presente para ') + g.to), 'w', () => { openGift(g); }];
    const o = S.orders.find((x) => x.pend && x.city === M.sv.city && x.i === k.i);
    if (o) return [esc(T('Regalo para ' + o.to + ': pago pendiente', 'Gift for ' + o.to + ': payment pending', 'Presente para ' + o.to + ': pagamento pendente')), 'w', list];
    if (had || !shop().ok) return null;
    return [T('Regalar esta manzana de casas', 'Give this city block as a gift', 'Dar este quarteirão de presente'), 'w', () => { track('click', 'block'); form(k); }];
  }
  M.on('sheet:open', (e) => {
    if (!e || !e.opt || e.opt.cls !== 'v151-moresheet') return;
    if (!ftueDone() || !(shop().ok || spare() || S.list.length || S.orders.some((o) => o.pend))) return;
    Promise.resolve().then(() => {   // after look.js has wired its own tiles (each of those opens a rail button)
      const box = document.querySelector('#sheet .v151-tiles');
      if (!box || box.querySelector('.gi-tile')) return;
      const b = document.createElement('button'), im = document.createElement('img'), s = document.createElement('span'), has = S.list.length > 0 || S.orders.some((o) => o.pend);
      b.type = 'button'; b.className = 'v151-tile gi-tile';
      im.src = 'art/city/gift.webp'; im.alt = ''; im.draggable = false;
      s.textContent = has ? T('Mis regalos', 'My gifts', 'Meus presentes') : T('Hacer un regalo', 'Make a gift', 'Dar um presente');
      b.append(im, s);
      b.addEventListener('click', (ev) => { ev.stopPropagation(); M.sfx('tap'); M.closeSheet(); open(); });
      box.appendChild(b);
    });
  });

  /* once, from the first of December to the sixth of January: the gift is shown to a player with a block of their own, on a quiet
     map, on that block, with its picture. It is never shown again, bought or not (HQ city.gift.promo) */
  const BARRIO = /^g19\d{8}$/;   // a neighbourhood of a full city (gamekit-api app/neighbours.py): the street of the player has just come here
  // the first time in it nothing is offered: they see their new place
  function newHere() {
    const c = (M.sv && M.sv.city) || '';
    if (!BARRIO.test(c) || S.nb.includes(c)) return false;
    S.nb = [...S.nb, c].slice(-40);
    store();
    return true;
  }
  let played = false;   // a duel in this visit: the card waits for the next one
  function promo() {
    if (played || S.seen || S.list.length || S.orders.length || !isWinter(new Date()) || !ftueDone() || !M.play || !M.own || !shop().ok) return;
    if (M.B.cfg && M.B.cfg('city.gift.promo', true) === false) return;
    const l = M.play.filter((k) => M.own(k));
    if (!l.length || newHere()) return;
    S.seen = 1;
    if (!store()) return;
    const k = l.find((x) => x.lm) || l[0], base = record(k, '', '');
    const d = M.sheet('<div class="gi"><h2>' + T('Regala una manzana de casas de ', 'Give a city block in ', 'Dê de presente um quarteirão de ') + esc(base.cname) + '</h2><div class="sh-prev"></div><p class="gi-s">' +
      T('Escribe un nombre y recibes esta imagen para enviarla. Cuesta ', 'Write a name and you get this picture to send. It costs ', 'Escreva um nome e você recebe esta imagem para enviar. Custa ') + esc(shop().price) + '</p></div>',
    [[T('Escribir el nombre', 'Write the name', 'Escrever o nome'), 'g', () => { track('click', 'promo'); form(k); }], [T('Ahora no', 'Not now', 'Agora não'), 'w']], { cls: 'gi-sheet' });
    if (!d) return;
    track('offer', 'promo');
    const box = d.querySelector('.sh-prev');
    draw({ ...base, mark: true }).then((cv) => { if (box.isConnected) show(box, cv); }, (e) => M.report('gift promo', e));
  }

  // ---------------- the tag on this phone's map ----------------
  let here = [], hereOf = '';
  function tags() {
    if (hereOf === M.sv.city + S.list.length && here.of === M.C) return here;
    hereOf = M.sv.city + S.list.length;
    const by = new Map();
    for (const g of S.list) if (g.city === M.sv.city) by.set(g.i, g);   // the latest of a block
    here = [];
    here.of = M.C;
    for (const [i, g] of by) {
      const k = (M.C.K || [])[i], to = [...g.to];
      if (k) here.push({ g, k, s: to.length > 12 ? to.slice(0, 11).join('') + '…' : g.to });
    }
    return here;
  }
  function mine(i) {
    const t = M.C && tags().find((x) => x.k.i === i);
    return t ? t.g : null;
  }
  function gem(g, x, y, s) {
    g.fillStyle = '#17695a'; g.fillRect(x, y + s * 0.3, s, s * 0.7);
    g.fillStyle = '#2a9d84'; g.fillRect(x - s * 0.08, y + s * 0.14, s * 1.16, s * 0.3);
    g.fillStyle = '#ffbf3a'; g.fillRect(x + s * 0.39, y + s * 0.14, s * 0.22, s * 0.86);
    g.beginPath(); g.arc(x + s * 0.32, y + s * 0.06, s * 0.15, 0, 7); g.arc(x + s * 0.68, y + s * 0.06, s * 0.15, 0, 7); g.fill();
  }
  function layer(g) {
    if (!S.list.length || !M.C || !(M.scene === 'map' || (M.scene === 'sheet' && M.under === 'map'))) return;   // nothing moves: no return value
    g.save();
    g.font = '13px "GK Fredoka", system-ui, sans-serif'; g.textAlign = 'left'; g.textBaseline = 'middle';
    for (const t of tags()) {
      const p = M.P((t.k.x0 + t.k.x1) / 2, (t.k.y0 + t.k.y1) / 2, 0);
      if (p[0] < -80 || p[0] > M.W + 80 || p[1] < -30 || p[1] > M.H + 30) continue;
      const word = (t.k.x1 - t.k.x0) * M.cam.z > 46, w = word ? 32 + g.measureText(t.s).width : 24, x = p[0] - w / 2, y = p[1] + 2;
      g.fillStyle = 'rgba(20,34,40,.35)'; D().rr(g, x, y + 3, w, 24, 8); g.fill();
      g.fillStyle = '#fffaf0'; D().rr(g, x, y, w, 24, 8); g.fill();
      gem(g, x + 6, y + 6, 12);
      if (word) { g.fillStyle = '#24211d'; g.fillText(t.s, x + 24, y + 13); }
    }
    g.restore();
  }
  if (M.layers && Array.isArray(M.layers.over)) M.layers.over.push(layer);

  const css = document.createElement('style');
  css.textContent = `
.gi-f { display: block; margin: 8px 0 0; }
.gi-f span { display: block; margin: 0 2px 3px; font-size: var(--mu-f-s); color: var(--mu-title); }
.gi-f input { width: 100%; box-sizing: border-box; min-height: 48px; padding: 8px 14px; border: 2px solid #d9bf87; border-radius: 16px; background: var(--mu-white); color: var(--mu-ink); font: inherit; font-size: var(--mu-f); user-select: text; -webkit-user-select: text; }
.gi-f input { scroll-margin: 40px 0 150px; }   /* clear of the buttons with the keyboard open */
.gi-f input:focus { outline: none; border-color: var(--mu-edge); }
.gi .sh-prev { aspect-ratio: auto; min-height: clamp(150px, calc(60vh - 234px), 420px); }   /* the name to write is in sight under the picture on a short phone too */
.gi .sh-cv { max-height: clamp(150px, calc(60vh - 234px), 420px); }
.gi-done .gi .sh-prev { min-height: 54vh; }
.gi-done .gi .sh-cv { max-height: 54vh; }
.mu-ui .mu-sheet-in p.gi-s { font-size: 0.875rem; line-height: 1.3; color: var(--mu-mute); text-align: center; }
.mu-ui .mu-sheet-in .gi-row { display: flex; justify-content: space-between; align-items: center; gap: 10px; width: 100%; box-sizing: border-box; min-height: 62px; margin: 8px 0 0; padding: 8px 14px 10px; border-radius: 18px; background: linear-gradient(#fffdf6, #fdf4dd); box-shadow: inset 0 0 0 2px #ecd9ad, 0 3px 0 #ecd9ad; color: var(--mu-ink); font-size: var(--mu-f-s); text-align: left; }
.gi-row > span { min-width: 0; }
.gi-row b, .gi h2 { overflow-wrap: anywhere; }
.gi-row b { display: block; font-weight: 600; font-size: var(--mu-f); }
.gi-row small { font-size: 0.875rem; color: var(--mu-mute); }
.gi-row > small { flex: none; max-width: 38%; text-align: right; }
.gi-bar { position: fixed; z-index: var(--mu-z-toast); left: 0; right: 0; top: calc(var(--mu-t) + 4px); width: fit-content; max-width: calc(100% - 32px); box-sizing: border-box; margin: 0 auto; display: flex; align-items: center; gap: 12px; padding: 8px 8px 10px 16px; border-radius: 20px; background: linear-gradient(var(--mu-panel1), var(--mu-panel2)); color: var(--mu-brown); font-family: var(--mu-fd); font-size: var(--mu-f-s); line-height: 1.2; box-shadow: 0 0 0 3px var(--mu-edge), 0 4px 0 3px var(--mu-edge-d); animation: gi-in .2s ease-out; }
.gi-bar button { flex: none; min-height: 44px; padding: 0 14px 4px; border-radius: 14px; background: linear-gradient(#fffdf6, #f8ecd0); box-shadow: inset 0 0 0 2px #e2c78d, inset 0 -4px 0 #dcbf82; color: var(--mu-brown); font-family: var(--mu-fd); font-size: var(--mu-f-s); }
@keyframes gi-in { from { opacity: 0; transform: translateY(-8px); } }
.gi-fade .mu-ui .mu-onmap:not(.mu-osm), .gi-fade .mu-ui .mu-x, .gi-fade .mu-ui .mu-coins { transition: opacity .18s ease-out; }
.gi-pick .mu-ui .mu-onmap:not(.mu-osm), .gi-pick .mu-ui .mu-onmap:not(.mu-osm) *, .gi-pick .fi-nx, .gi-pick .mu-ui .mu-coins, .gi-pick .mu-ui .mu-x { opacity: 0 !important; pointer-events: none !important; }
@media (prefers-reduced-motion: reduce) { .gi-bar { animation: none; } }
`;
  document.head.appendChild(css);

  M.on('scene', (e) => { if (picking && e && e.to !== 'map') picking(); });
  M.on('city:loaded', () => { if (picking) picking(); });
  M.on('gift:paid', () => { if (!buying) claimSoon(); });   // ui.js: a payment that landed on its own
  M.on('duel:start', () => { played = true; });
  M.on('boot', () => { setTimeout(claimSoon, 1500); setTimeout(() => whenFree(promo), 9000); });
  M.gift = { open, button, pick, list: () => S.list.length };
})();
