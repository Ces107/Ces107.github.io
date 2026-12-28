(() => {
  'use strict';
  const $ = (id) => document.getElementById(id), NS = 'http://www.w3.org/2000/svg';
  // who comes: one word, never the address. Our own browsers open ?nosotros=1 once and stop counting on all of cesio.es
  const U = new URLSearchParams(location.search), KEY = 'adivina:nosotros'; try { const q = U.get('nosotros'); if (q !== null) { localStorage.setItem(KEY, q === '0' ? '0' : '1'); } } catch (e) { /* closed store */ }
  const OURS = (() => { try { return location.hostname !== 'cesio.es' || localStorage.getItem(KEY) === '1'; } catch (e) { return false; } })();
  const SRC = (() => {
    const de = U.get('de'), r = document.referrer; if (['wa', 'fb', 'tt', 'ig', 'yt', 'g', 'press', 'link'].includes(de)) { return de; } let h = ''; try { h = new URL(r).hostname; } catch (e) { return 'direct'; }
    return h === 'cesio.es' ? 'link' : /(^|\.)(facebook\.com|fb\.me)$/.test(h) ? 'fb' : /(^|\.)(whatsapp\.com|wa\.me)$/.test(h) ? 'wa' : /(^|\.)tiktok\.com$/.test(h) ? 'tt' : /(^|\.)instagram\.com$/.test(h) ? 'ig' : /(^|\.)(youtube\.com|youtu\.be)$/.test(h) ? 'yt' : /(^|\.)google\.[a-z.]+$/.test(h) ? 'g' : 'link';
  })(), told = {};
  function tell(ev, how) { if (OURS || told[ev + how]) { return; } told[ev + how] = 1; try { navigator.sendBeacon('https://gamekit-api.onrender.com/v1/city/web', new Blob([JSON.stringify({ ev, city: 'jubilacion', block: -1, src: SRC, how })], { type: 'text/plain' })); } catch (e) { /* not counted */ } }

  // ---- hours: t goes from 0 to 143, five minutes each. The day starts at 4:00; before that it is the afternoon
  const day = (t) => (t + 96) % 144, hhmm = (t) => (Math.floor(t / 12) || 12) + ':' + String(t % 12 * 5).padStart(2, '0');
  const part = (t) => (t < 12 ? ' del mediodía' : t < 48 ? ' de la tarde' : ' de la mañana'), say = (t) => (t >= 12 && t < 24 ? 'a la ' : 'a las ') + hhmm(t) + part(t);
  const clean = (s, n) => String(s).replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n), low = (s) => s.toLocaleLowerCase('es');

  // ---- the link carries everything: a word that tells one farewell from another, the name, and each clock: [name, hour, three letters for who signs, how many times]
  const b64 = (s) => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const un64 = (s) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)));
  const pack = (g) => '1' + b64([g.id, g.p, ...g.l.map(([n, t, w, r]) => t.toString(36).padStart(2, '0') + w + Math.min(r, 35).toString(36) + n)].join('\t'));
  function unpack(h) {
    try {
      const m = /^#?1([\w-]{6,6000})/.exec(h); if (!m) { return null; } const a = un64(m[1]).split('\t'); if (!/^[a-z0-9]{4,8}$/.test(a[0])) { return null; }
      return { id: a[0], p: clean(a[1] || '', 24), l: a.slice(2, 82).filter((x) => /^[0-9a-z]{6}./.test(x)).map((x) => [clean(x.slice(6), 18), parseInt(x.slice(0, 2), 36), x.slice(2, 5), parseInt(x[5], 36)]).filter(([n, t]) => n && t < 144) };
    } catch (e) { return null; }
  }
  // ---- what this phone remembers
  const read = () => { try { return JSON.parse(localStorage.getItem('jubilacion') || '{}') || {}; } catch (e) { return {}; } }, rnd = (n) => Math.random().toString(36).slice(2, 2 + n).padEnd(n, '0');
  // mine: who signed in this phone (it may go round the table); out: clocks taken away, by person and turn
  const fresh = () => ({ id: rnd(6), p: '', l: [], me: '', mine: [], out: [] }); let G = fresh(), t = 78, real = -1, monday = false, moved = false;
  function join(g) { // the clocks of another link come in: of each person the newest one stays, and what was taken away does not return
    let n = 0; for (const c of g.l) { const i = G.l.findIndex((x) => x[2] === c[2]); if (G.out.includes(c[2] + c[3]) || (i >= 0 && G.l[i][3] >= c[3])) { continue; } if (i >= 0) { G.l[i] = c; } else { G.l.push(c); } n++; } if (g.p && !G.p) { G.p = g.p; } return n;
  }
  // links of the group open in new tabs: what the other tabs have stored comes in before anything is written
  function sync() { const o = read()[G.id]; if (!o) { return; } G.out = [...new Set([...G.out, ...(o.out || [])])]; G.mine = [...new Set([...G.mine, ...(o.mine || [])])]; G.l = G.l.filter((c) => !G.out.includes(c[2] + c[3])); join(o); if (!G.me) { G.me = o.me || ''; } }
  const last = (all) => Object.keys(all).sort((a, b) => all[b].at - all[a].at);
  function keep() { sync(); const all = read(); all[G.id] = { ...G, at: Date.now() }; last(all).slice(12).forEach((x) => delete all[x]); try { localStorage.setItem('jubilacion', JSON.stringify(all)); } catch (e) { /* it stays in the link */ } }
  function enter(g) { G = { ...fresh(), ...(read()[g.id] || {}), id: g.id }; const n = join(g); if (g.p) { G.p = g.p; } keep(); return n; }

  // ---- drawing
  function hands(hh, mh, v) { hh.setAttribute('transform', `rotate(${v * 2.5})`); mh.setAttribute('transform', `rotate(${v % 12 * 30})`); }
  const mix = (a, b, u) => 'rgb(' + a.map((x, i) => Math.round(x + (b[i] - x) * u)).join() + ')';
  const HINT = matchMedia('(pointer: fine)').matches ? 'Gira las agujas con el ratón' : 'Gira las agujas con el dedo';
  function show() {
    hands($('hh'), $('mh'), t); $('hour').textContent = moved || (!monday && G.l.some((c) => G.mine.includes(c[2]) && c[0] === G.me)) ? say(t).replace(/^a/, 'A') : HINT; const d = $('dial'); d.setAttribute('aria-valuenow', day(t)); d.setAttribute('aria-valuetext', say(t));
    document.documentElement.style.setProperty('--wall', mix([206, 172, 92], [233, 190, 88], Math.min(1, Math.max(0, (day(t) - 18) / 34)))); const up = day(t) >= 66; $('cat').toggleAttribute('hidden', !up); $('asleep').toggleAttribute('hidden', up);
  }
  function mini(n, h, cls, own) {
    const c = document.createElement(n ? 'button' : 'div'); c.className = 'c' + (cls || ''); const s = document.createElementNS(NS, 'svg'); s.setAttribute('viewBox', '-13.6 -19.6 27.2 36'); s.setAttribute('aria-hidden', 'true'); const u = document.createElementNS(NS, 'use'); u.setAttribute('href', '#r'); [['x', -13.6], ['y', -19.6], ['width', 27.2], ['height', 36]].forEach(([k, v]) => u.setAttribute(k, v)); s.append(u);
    if (n) { const l = [['M0 0V-5.6', 1.5], ['M0 0V-8.6', 1]].map(([q, w]) => { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', q); p.setAttribute('stroke', '#1c3f96'); p.setAttribute('stroke-width', w); s.append(p); return p; }); hands(l[0], l[1], h); }
    const b = document.createElement('b'); b.textContent = n; c.append(s, b); if (n) { c.type = 'button'; const e = document.createElement('span'); e.textContent = hhmm(h); c.append(e); c.setAttribute('aria-label', `${n}, ${say(h)}`); c.onclick = () => { if (e.className) { G.out.push(own[2] + own[3]); keep(); sheet(); return; } e.className = 'q'; e.textContent = '¿Quitar?'; setTimeout(() => { e.className = ''; e.textContent = hhmm(h); }, 3500); }; } return c;
  }
  function sheet() {
    const p = G.p; $('st').textContent = p ? `¿A qué hora se va a levantar ${p} el primer lunes?` : '¿A qué hora se va a levantar el primer lunes?'; const g = $('grid'), l = G.l.slice().sort((a, b) => day(a[1]) - day(b[1])); g.textContent = '';
    const best = real < 0 || !l.length ? -1 : Math.min(...l.map((x) => Math.abs(day(x[1]) - day(real)))); l.forEach((x) => g.append(mini(x[0], x[1], Math.abs(day(x[1]) - day(real)) === best ? ' win' : '', x)));
    const many = l.length > 20, full = many ? 36 : 20; for (let i = l.length; i < full; i++) { g.append(mini('', 0, ' fill')); } g.classList.toggle('many', many); g.classList.toggle('none', !l.length); $('new').hidden = $('real').hidden = !l.length; $('table').classList.toggle('has', !!l.length);
    document.querySelector('#dsheet summary').textContent = l.length ? `Los relojes del grupo: ${l.length}` : 'Los relojes del grupo'; if (document.activeElement !== $('who')) { $('who').value = p; } wall();
  }
  function note(s, b, f) { const e = $('say'); e.textContent = s; if (b) { const x = document.createElement('button'); x.type = 'button'; x.textContent = b; x.onclick = f; e.append(' ', x); } }

  // ---- turning the hands: the long one where the long one is, the short one everywhere else
  let grab = null; const D = $('dial');
  const where = (e) => { const r = D.getBoundingClientRect(), x = e.clientX - r.left - r.width / 2, y = e.clientY - r.top - r.height / 2; return { a: (Math.atan2(x, -y) * 180 / Math.PI + 360) % 360, r: Math.hypot(x, y) / (r.width / 2) }; }, turn = (a) => (a % 360 + 540) % 360 - 180;
  function move(e) { const { a } = where(e); if (grab === 'm') { const u = Math.round(turn(a - t % 12 * 30) / 30); t = (t + u + 144) % 144; } else { t = Math.round(a / 2.5 / 3) * 3 % 144; } show(); }
  D.addEventListener('pointerdown', (e) => { const w = where(e); if (w.r > 1.02) { return; } moved = true; grab = w.r > .34 && Math.abs(turn(w.a - t % 12 * 30)) < 22 && !(w.r < .52 && Math.abs(turn(w.a - t * 2.5)) < 22) ? 'm' : 'h'; try { D.setPointerCapture(e.pointerId); } catch (x) { /* old browser */ } if (grab === 'h') { move(e); } e.preventDefault(); D.focus({ preventScroll: true }); });
  D.addEventListener('pointermove', (e) => { if (grab) { move(e); } }); ['pointerup', 'pointercancel'].forEach((n) => D.addEventListener(n, () => { grab = null; }));
  D.addEventListener('keydown', (e) => { const s = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 12, PageDown: -12 }[e.key]; if (s) { moved = true; t = (t + s + 144) % 144; show(); e.preventDefault(); } });

  // ---- sending
  async function pass(text, done) {
    if (navigator.share && matchMedia('(pointer: coarse)').matches) { try { await navigator.share({ text }); done(''); return; } catch (e) { if (e && e.name === 'AbortError') { return; } } }
    try { await navigator.clipboard.writeText(text); done('Copiado. Pégalo en el grupo.'); } catch (e) { window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank', 'noopener'); done(''); }
  }
  const url = () => 'https://cesio.es/jubilacion/?de=wa#' + pack(G);
  function sign(who) { // who: the person of a clock that is already there and says «soy yo»
    const p = clean($('who').value, 24), me = clean($('me').value, 18); if (!p) { note('Falta el nombre de quien se jubila, arriba.'); $('who').focus(); return; } if (!me) { note('Falta tu firma.'); $('me').focus(); return; } if (!moved && !G.l.some((c) => G.mine.includes(c[2]))) { note('Falta tu hora. Gira las agujas del reloj.'); return; }
    sync(); const old = G.l.find((c) => (who ? c[2] === who : low(c[0]) === low(me))); if (old && !who && !G.mine.includes(old[2])) { note(`Ya hay una firma de ${old[0]}. Si eres otra persona, añade tu apellido o una inicial.`, 'Soy yo, cambio mi hora', () => sign(old[2])); return; }
    const w = old ? old[2] : rnd(3), n = old ? old[3] + (old[1] !== t || old[0] !== me ? 1 : 0) : 0; G.p = p; G.me = me; G.l = G.l.filter((c) => c[2] !== w); G.l.push([me, t, w, n]); if (!G.mine.includes(w)) { G.mine.push(w); } keep(); sheet(); try { history.replaceState(null, '', '#' + pack(G)); } catch (e) { /* the address stays */ } tell('play', 'sign');
    pass(`${me} cree que el primer lunes sin trabajar ${p} se va a levantar ${say(t)}. ¿Y tú? Pon tu hora y firma:\n${url()}`, (s) => { tell('share'); note((s ? s + ' ' : '') + 'Cuando los demás contesten, toca sus enlaces y verás todos los relojes juntos.', 'Ver los relojes', open_); });
  }
  // on Monday the big button stops signing and says who was nearest
  function turnMonday(on) { monday = on; moved = false; real = -1; show(); $('sign').style.display = on ? 'none' : ''; $('send').textContent = on ? 'Ver quién gana' : 'Mandar al grupo'; sheet(); if (on) { note(`Pon el reloj a la hora a la que se ha levantado ${G.p || 'hoy'}.`, 'Volver', () => turnMonday(false)); scrollTo({ top: 0, behavior: 'smooth' }); } else { note(''); } }
  function winner() {
    if (!moved) { note('Pon primero el reloj a la hora a la que se ha levantado.', 'Volver', () => turnMonday(false)); return; } sync(); real = t; sheet();
    const w = [...document.querySelectorAll('.win b')].map((x) => x.textContent), s = w.length > 1 ? w.slice(0, -1).join(', ') + ' y ' + w[w.length - 1] : w[0], x = `${G.p || 'Quien se jubila'} se ha levantado ${say(t)}. ${w.length > 1 ? 'Ganan' : 'Gana'} ${s}.`; note(x, 'Mandarlo al grupo', () => pass(x, (q) => note(x + (q ? ' ' + q : ''), 'Volver', () => turnMonday(false))));
  }
  $('send').onclick = () => (monday ? winner() : sign()); $('real').onclick = () => turnMonday(true);
  function open_() { $('dsheet').open = true; $('dsheet').scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  $('who').oninput = () => { G.p = clean($('who').value, 24); sheet(); }; $('who').onkeydown = $('me').onkeydown = (e) => { if (e.key === 'Enter') { e.target.blur(); } };
  $('print').onclick = () => { tell('print'); print(); }; addEventListener('beforeprint', () => { $('dsheet').open = true; });
  // on a wide screen the sheet hangs on the wall beside the table, always open
  const wide = matchMedia('(min-width: 1180px)'), wall = () => { $('dsheet').open = wide.matches || $('dsheet').open; document.querySelector('main').style.minHeight = wide.matches ? $('dsheet').offsetHeight + 170 + 'px' : ''; }; wide.addEventListener('change', () => { $('dsheet').open = wide.matches; wall(); }); $('dsheet').addEventListener('toggle', wall); $('blank').onclick = $('card').onclick = () => tell('print');
  $('new').onclick = () => { if (monday) { turnMonday(false); } G = fresh(); t = 78; moved = false; $('me').value = $('who').value = ''; try { history.replaceState(null, '', location.pathname); } catch (e) { /* same page */ } show(); sheet(); note(FIRST); scrollTo({ top: 0, behavior: 'smooth' }); }; const FIRST = $('say').textContent;
  $('paste').oninput = () => { let n = 0, k = 0; for (const m of $('paste').value.matchAll(/jubilacion\/[^\s#]*#(1[\w-]+)/g)) { const g = unpack(m[1]); if (g) { k++; if (!G.l.length && g.id !== G.id) { enter(g); n += g.l.length; } else if (g.id === G.id) { n += join(g); } } } if (k) { keep(); sheet(); $('paste').value = ''; } $('how').textContent = k ? (n === 1 ? 'Ha llegado un reloj nuevo.' : n ? `Han llegado ${n} relojes nuevos.` : 'Esos relojes ya estaban en la hoja, o son de otra despedida.') : 'Ahí no hay ningún enlace de esta página.'; };

  // ---- the sentences: the gaps are drawn, and a touch copies
  document.querySelectorAll('.f li').forEach((li) => { const s = li.textContent, b = document.createElement('button'); b.type = 'button'; s.split('___').forEach((q, i) => { if (i) { const g = document.createElement('i'); g.setAttribute('aria-label', 'hueco'); b.append(g); } b.append(q); }); const k = document.createElement('span'); k.className = 'ok'; k.setAttribute('role', 'status'); b.append(k); li.textContent = ''; li.append(b); b.onclick = async () => { try { await navigator.clipboard.writeText(s.trim().replace(/___/g, '…')); k.textContent = 'Copiada'; tell('play', 'phrase'); } catch (e) { k.textContent = 'No se ha podido copiar. Mantén el dedo encima para seleccionarla.'; } setTimeout(() => { k.textContent = ''; }, 1800); }; });

  // ---- arriving
  function arrive() {
    const g = unpack(location.hash); let n = 0; if (g) { n = enter(g); } else { const all = read(), k = last(all)[0]; if (k) { G = { ...fresh(), ...all[k] }; } }
    const mine = G.l.find((c) => G.mine.includes(c[2]) && c[0] === G.me); t = mine ? mine[1] : 78; $('me').value = G.me; show(); sheet(); const others = G.l.filter((c) => c !== mine).map(([a]) => a);
    if (others.length) { const s = others.length > 3 ? `Ya han firmado ${others.slice(-2).join(', ')} y ${others.length - 2} más.` : `Ya ${others.length > 1 ? 'han' : 'ha'} firmado ${others.length > 1 ? others.slice(0, -1).join(', ') + ' y ' + others[others.length - 1] : others[0]}.`; note(s + (G.me ? '' : ' Pon tu hora y firma.'), 'Ver los relojes', open_); }
    else if (G.l.length && !g) { note(`Aquí sigue la despedida de ${G.p}.`, 'Empezar otra', $('new').onclick); }
    return n;
  }
  const back = () => { if (document.visibilityState === 'visible') { sync(); sheet(); } }; addEventListener('storage', back); document.addEventListener('visibilitychange', back); addEventListener('hashchange', arrive); arrive();
  // the hands move once by themselves, ten minutes and back, so that the finger knows
  if (!moved && $('hour').textContent === HINT && !matchMedia('(prefers-reduced-motion: reduce)').matches) { setTimeout(() => { const t0 = performance.now(), from = t; (function step(now) { if (moved || t !== from) { return; } const u = Math.min(1, Math.max(0, now - t0) / 1000); hands($('hh'), $('mh'), from + 2 * Math.sin(Math.PI * u) ** 2); if (u < 1) { requestAnimationFrame(step); } })(t0); }, 700); }
  const book = (window.BOOKS || {}).jubilacion; if (book) { const a = $('book').firstChild; a.href = book; a.onclick = () => tell('book'); $('book').hidden = false; } tell('open');
  // who comes from a search asked for the words of the card: that drawer opens and is the first thing on the screen
  if (!location.search && !location.hash && /^https?:\/\/([a-z]+\.)*(google|bing|duckduckgo|ecosia|yahoo|qwant)\.[a-z.]+\//.test(document.referrer)) { const d = $('dcard'); d.open = true; requestAnimationFrame(() => d.scrollIntoView()); }
  window.JUB = { pack, unpack, say, get G() { return G; }, get t() { return t; }, set(v) { moved = true; t = v; show(); } };
})();
