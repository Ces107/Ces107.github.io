/* app.js : the days, the hours, the start, and the nights pulled with the finger */
(() => {
  'use strict';
  const $ = (i) => document.getElementById(i), T = JSON.parse($('conf').textContent), D = window.Draw, P = window.Plan, W = D.lang(T.lang), box = $('days'), root = document.documentElement;
  // ---- who comes, one word, never the address (the same count as /camino/)
  const U = new URLSearchParams(location.search), OURS = (() => { try { return location.hostname !== 'cesio.es' || localStorage.getItem('adivina:nosotros') === '1'; } catch (e) { return false; } })(), told = {};
  const SRC = (() => { const de = U.get('de'); if (['wa', 'fb', 'tt', 'ig', 'yt', 'g', 'press', 'link'].includes(de)) { return de; } let h = ''; try { h = new URL(document.referrer).hostname; } catch (e) { return 'direct'; } const w = [['fb', /(^|\.)(facebook\.com|fb\.me)$/], ['wa', /(^|\.)(whatsapp\.com|wa\.me)$/], ['ig', /(^|\.)instagram\.com$/], ['g', /(^|\.)google\.[a-z.]+$/]].find((x) => x[1].test(h)); return w ? w[0] : 'link'; })();
  function tell(ev, how) { if (OURS || told[ev]) { return; } told[ev] = 1; try { navigator.sendBeacon('https://gamekit-api.onrender.com/v1/city/web', new Blob([JSON.stringify({ ev, how, city: 'etapas', block: T.count, src: SRC })], { type: 'text/plain' })); } catch (e) { /* not counted */ } }
  const zone = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch (e) { return ''; } })(), shop = T.lang === 'es' ? 'es' : ({ London: 'co.uk', Dublin: 'co.uk', Berlin: 'de', Vienna: 'de', Zurich: 'de', Toronto: 'ca', Vancouver: 'ca', Halifax: 'ca', Winnipeg: 'ca', Edmonton: 'ca' }[zone.split('/')[1]] || (/^Australia/.test(zone) ? 'com.au' : 'com'));
  for (const a of document.querySelectorAll('[data-book]')) { const n = ((window.BOOKS || {})[a.dataset.book] || {})[T.lang]; if (!n) { a.remove(); continue; } a.querySelector('a').href = `https://www.amazon.${shop}/dp/${n}`; a.querySelector('a').addEventListener('click', () => tell('book', a.dataset.book.slice(0, 8))); a.hidden = false; if ('IntersectionObserver' in window) { new IntersectionObserver((l) => l.forEach((x) => { if (x.isIntersecting) { tell('shelf'); } }), { threshold: .5 }).observe(a); } }

  let R = null, p = [], st = { n: T.n, h: T.h, v: T.v, d: '', a: T.a };   // a = the stop where one starts, -1 = the page says it
  const E = () => R.S.length - 1, good = (s) => s.beds >= T.good, width = () => Math.min(1000, Math.max(300, box.clientWidth));
  const label = (s) => W.option(s.name, D.dist(s.left));
  function make() {   // from the days and the hours
    if (st.a < 0) { p = P.farthest(R, st.n, st.h, st.v, good) || P.farthest(R, st.n, st.h, st.v, () => true); }
    else { p = P.gentlest(R, st.a, Math.min(st.n, E() - st.a), st.v); }
    if (p) { st.n = p.length - 1; }
  }
  function show(focus) {
    box.innerHTML = D.list(R, p, st, width()); $('n').textContent = st.n; $('nw').textContent = W.days(st.n); $('h').textContent = D.time(st.h);
    const s = R.S[p[0]], far = P.longest(R, p, st.v); $('from').value = st.a < 0 ? '-1' : String(p[0]); $('start').textContent = s.name;
    $('sum').innerHTML = W.sum(D.dist(s.left), D.time(far)) + (s.left < 100 ? `. <b>${W.short}</b>` : '');
    if (st.d) { $('arrive').textContent = W.arrive(D.date(st.d, st.n - 1)); } $('arrive').hidden = !st.d;
    if (focus) { const e = box.querySelector(`[data-k="${focus}"] .land`); if (e) { e.focus({ preventScroll: true }); } } address();
  }
  // ---- the address holds the plan, so that it can be sent
  const code = () => 'plan=' + p.slice(0, -1).map((i) => Math.round(R.S[i].left * 10)).join('-') + `&h=${st.h}&v=${st.v}` + (st.d ? '&d=' + st.d : '') + (st.a < 0 ? '&auto' : '');
  let wait = 0; const address = () => { clearTimeout(wait); wait = setTimeout(() => { try { history.replaceState(null, '', location.pathname + location.search + '#' + code()); } catch (e) { /* too often */ } }, 250); };
  function read() {
    const q = new URLSearchParams(location.hash.slice(1)), l = (q.get('plan') || '').split('-').map(Number); if (!l.length || l.some((x) => !(x > 0))) { return false; }
    const near = (x) => R.S.reduce((b, s, i) => (!s.end && Math.abs(s.left * 10 - x) < Math.abs(R.S[b].left * 10 - x) ? i : b), 0), c = [...new Set(l.map(near))].sort((x, y) => x - y);
    const h = +q.get('h'), v = +q.get('v'), d = q.get('d'); st.h = h >= 2 && h <= 12 ? h : st.h; st.v = [3, 4, 5].includes(v) ? v : st.v; st.d = /^20\d\d-\d\d-\d\d$/.test(d || '') ? d : ''; p = [...c, E()]; st.a = q.has('auto') ? -1 : c[0]; st.n = p.length - 1; $('pace').value = st.v; $('day').value = st.d; return true;
  }
  // ---- the three figures of the sentence
  const again = () => { make(); show(); tell('play'); };
  function step(id, by) {
    if (id === 'n') { const max = Math.min(60, E() - (st.a < 0 ? 0 : st.a)); st.n = Math.min(max, Math.max(1, st.n + by)); if (st.a >= 0) { p = P.gentlest(R, st.a, st.n, st.v); st.h = Math.max(2, Math.ceil(P.longest(R, p, st.v) * 2 - .02) / 2); show(); tell('play'); return; } }
    else { st.h = Math.min(12, Math.max(2, st.h + by / 2)); if (st.a >= 0) { p = P.fewest(R, st.a, st.h, st.v); st.n = p.length - 1; show(); tell('play'); return; } }
    again();
  }
  document.querySelectorAll('[data-step]').forEach((b) => b.addEventListener('click', () => step(b.dataset.step, +b.dataset.by)));
  $('from').addEventListener('change', (e) => { st.a = +e.target.value; if (st.a < 0) { again(); } else { p = P.fewest(R, st.a, st.h, st.v); st.n = p.length - 1; show(); tell('play'); } });
  $('pace').addEventListener('change', (e) => { st.v = +e.target.value; if (st.a < 0) { again(); } else { p = P.fewest(R, st.a, st.h, st.v); st.n = p.length - 1; show(); } });
  $('day').addEventListener('change', (e) => { st.d = e.target.value; show(); });
  // ---- a night, pulled along the land: only that day and the next one change
  function move(k, j) { j = Math.max(p[k - 1] + 1, Math.min(p[k + 1] - 1, j)); if (j === p[k] || p[k + 1] - p[k - 1] < 2) { return false; } p[k] = j; return true; }
  let hold = null;
  const where = (x, r) => { const h = ((x - r.left) / r.width * r.w - 8) / (r.w - 16) * r.max, a = p[hold.k - 1]; let b = a + 1; for (let j = a + 1; j < p[hold.k + 1]; j++) { if (Math.abs(P.leg(R, a, j, st.v) - h) < Math.abs(P.leg(R, a, b, st.v) - h)) { b = j; } } return b; };
  function one(k, max) {   // the two days that change, without touching the element that holds the finger
    const w = width(), tmp = document.createElement('ol'); tmp.innerHTML = D.list(R, p, st, w); for (const i of [k, k + 1]) { const o = box.querySelector(`[data-k="${i}"]`), nw = tmp.querySelector(`[data-k="${i}"]`); if (!o || !nw) { continue; } if (i === k) { o.querySelector('.to').innerHTML = nw.querySelector('.to').innerHTML; o.querySelector('.fig').innerHTML = nw.querySelector('.fig').innerHTML; o.querySelector('.land').innerHTML = D.strip(R, p[k - 1], p[k], st.v, { w, max, cap: st.h, ghost: true, first: k === 1 }).svg; const y = o.querySelector('.why'); if (y) { y.remove(); } } else { o.innerHTML = nw.innerHTML; } }
  }
  box.addEventListener('pointerdown', (e) => { const l = e.target.closest('.land[role]'); if (!l || e.button) { return; } const k = +l.parentNode.dataset.k, r = l.getBoundingClientRect(); hold = { k, l, id: e.pointerId, x: e.clientX, r: { left: r.left, width: r.width, w: width(), max: Math.max(st.h + 2.2, P.longest(R, p, st.v) + .8) }, was: p[k], on: false, slip: 0 }; hold.slip = e.clientX - (r.left + (8 + P.leg(R, p[k - 1], p[k], st.v) / hold.r.max * (hold.r.w - 16)) * r.width / hold.r.w); if (Math.abs(hold.slip) > 40) { hold.slip = 0; } });
  addEventListener('pointermove', (e) => { if (!hold || e.pointerId !== hold.id) { return; } if (!hold.on) { if (Math.abs(e.clientX - hold.x) < 5) { return; } hold.on = true; hold.l.setPointerCapture(e.pointerId); root.classList.add('pull'); } if (move(hold.k, where(e.clientX - hold.slip, hold.r))) { one(hold.k, hold.r.max); } });
  function drop(e) { if (!hold || e.pointerId !== hold.id) { return; } const g = hold; root.classList.remove('pull'); if (e.type === 'pointerup' && !g.on) { move(g.k, where(e.clientX, g.r)); } hold = null; if (p[g.k] !== g.was) { if (st.a < 0) { st.a = p[0]; } show(g.k); tell('play'); } }
  addEventListener('pointerup', drop); addEventListener('pointercancel', drop);
  box.addEventListener('keydown', (e) => { const l = e.target.closest('.land[role]'), by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]; if (!l || !by) { return; } e.preventDefault(); const k = +l.parentNode.dataset.k; if (move(k, p[k] + by)) { if (st.a < 0) { st.a = p[0]; } show(k); tell('play'); } });
  // ---- paper and friends
  const url = () => location.origin + location.pathname + '#' + code(), sheet = () => { $('paper').innerHTML = D.paper(R, p, st, W.title(T.name, R.S[p[0]].name, st.n), location.host + location.pathname); };
  addEventListener('beforeprint', sheet); $('print').addEventListener('click', () => { tell('print'); sheet(); print(); });
  $('send').addEventListener('click', async () => { const t = D.text(R, p, st, T.name), u = url().replace('#', '?de=wa#'); tell('share'); try { if (navigator.share) { await navigator.share({ title: T.name, text: t, url: u }); return; } } catch (e) { if (e.name === 'AbortError') { return; } } try { await navigator.clipboard.writeText(t + '\n' + u); $('send').textContent = W.copied; } catch (e) { location.href = 'https://wa.me/?text=' + encodeURIComponent(t + '\n' + u); } });
  document.querySelectorAll('a[data-plan]').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); history.replaceState(null, '', a.getAttribute('href')); if (read()) { show(); tell('play'); $('tool').scrollIntoView(); } }));
  addEventListener('hashchange', () => { if (R && read()) { show(); } }); let w0 = 0; addEventListener('resize', () => { if (R && !hold && width() !== w0) { w0 = width(); show(); } });
  fetch(T.data).then((r) => r.json()).then((j) => {
    R = P.load(j); D.lang(T.lang, R); R.z0 = T.z0; w0 = width(); const f = $('from'); f.append(...R.S.slice(0, -1).map((s, i) => new Option(label(s), i))); if (T.fixed) { f.options[0].remove(); }
    if (!read()) { make(); } show(); root.classList.add('on'); tell('open');
  });
})();
