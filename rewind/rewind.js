/* Rewind: a few dots grow for three steps into a pattern; the player gets the pattern and finds the dots.
   The rule: in every step, a blank square with exactly one coloured square at its four sides becomes coloured. */
(() => {
  'use strict';
  const T = JSON.parse(document.getElementById('words').textContent), $ = (i) => document.getElementById(i), stage = $('stage'), cv = $('board'), g = cv.getContext('2d');
  const CALM = matchMedia('(prefers-reduced-motion: reduce)').matches, STEPS = 3, FAR = 44, BEAT = 430;
  const PAPER = [247, 247, 245], NIGHT = [27, 27, 33], BLANK = '#e9e9e6', SMOKE = '#4a4a52', FLAME = '#ff7a1a', RED = '#c41e3a';
  // the sky of each weekday, from the middle out, in the colours that salts give to fireworks: calcium, strontium, sodium, barium, copper, strontium with copper, and iron for Sunday
  const SKY = ['#ffe0bd #ffb15c #ff7a1a #d9560b #7a3210 #55555f #fff3e6', '#ffd0c2 #ff7d66 #f0413a #c41e3a #7d1433 #55555f #fff1ec', '#fff3b0 #ffe14d #ffc20f #d99400 #7d5200 #55555f #fffbe6', '#e4ffc4 #a8ee6b #4fcf63 #159a5b #0d5a43 #55555f #f3ffe9', '#c9f3ff #6fd6ff #2a9df4 #2466d1 #1f3a86 #55555f #eef9ff', '#ffd6f1 #ff8fd0 #e44bab #ad2389 #601a5c #55555f #fff0fa', '#ffe9a8 #ffbe46 #ff7a1a #e2442b #c41e3a #6e1f42 #fff4d6'].map((s) => s.split(' '));

  // ---- days, by the clock of the player
  const FIRST = Date.UTC(2026, 11, 1), DAYS = window.REWIND_DAYS.split(' '), ROUND = DAYS.length - DAYS.length % 7;
  const code = (t) => new Date(t).toISOString().slice(0, 10), utc = (d) => Date.parse(d + 'T00:00:00Z');
  const today = () => { const d = new Date(), t = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()); return code(Math.max(FIRST, t)); };
  const index = (d) => Math.round((utc(d) - FIRST) / 864e5);
  const read = (s) => { const v = [...s].map((c) => parseInt(c, 36)), dots = []; for (let i = 1; i < v.length; i += 2) dots.push([v[i], v[i + 1]]); return { n: v[0], dots }; };
  const puzzle = (d) => { const i = index(d); return { day: d, ...read(DAYS[i < DAYS.length ? i : i % ROUND]) }; };
  const say = (d, o) => new Date(utc(d)).toLocaleDateString(T.locale, { timeZone: 'UTC', ...o }), long = (d) => say(d, { weekday: 'long', day: 'numeric', month: 'long' });
  const sky = (d) => SKY[(new Date(utc(d)).getUTCDay() + 6) % 7];
  const monday = (d) => utc(d) - ((new Date(utc(d)).getUTCDay() + 6) % 7) * 864e5;

  // ---- what is kept, in this browser only
  const KEY = 'rewind:v1'; let S = { days: {}, taught: 0 }; try { S = Object.assign(S, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { /* nothing kept */ }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* private window */ } };
  const row = (d) => S.days[d] || (S.days[d] = { tries: 0, sec: 0 });
  const inARow = () => { let n = 0, t = utc(today()); const ok = (x) => { const r = S.days[code(x)]; return r && r.on === code(x); }; if (!ok(t)) t -= 864e5; while (ok(t)) { n++; t -= 864e5; } return n; };

  // ---- counting: one word for what happened, never who; our own browsers opened ?nosotros=1 once and are not counted
  const U = new URLSearchParams(location.search), OURS = (() => { try { const v = U.get('nosotros'); if (v !== null) localStorage.setItem('adivina:nosotros', v === '0' ? '0' : '1'); return location.hostname !== 'cesio.es' || localStorage.getItem('adivina:nosotros') === '1'; } catch (e) { return location.hostname !== 'cesio.es'; } })();
  const SRC = (() => { const de = U.get('de'); if (['wa', 'fb', 'tt', 'ig', 'yt', 'g', 'press', 'link'].includes(de)) return de; let h = ''; try { h = new URL(document.referrer).hostname; } catch (e) { return 'direct'; } return h === 'cesio.es' ? 'site' : /(^|\.)google\./.test(h) ? 'g' : 'link'; })(), told = {};
  const tell = (ev, how) => { const k = ev + (how || ''); if (OURS || told[k]) return; told[k] = 1; try { navigator.sendBeacon('https://gamekit-api.onrender.com/v1/city/web', new Blob([JSON.stringify({ ev, how, city: 'rewind', block: T.locale === 'es-ES' ? 1 : 0, src: SRC })], { type: 'text/plain' })); } catch (e) { /* not counted */ } };

  // ---- growth: for every square of a field, the step in which it was coloured (-1: never)
  function ages(dots, steps, n) {
    const m = steps + 1, W = n + 2 * m, a = new Int16Array(W * W).fill(-1); for (const [x, y] of dots) a[(y + m) * W + x + m] = 0;
    for (let s = 1; s <= steps; s++) { const born = []; for (let y = 1; y < W - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x; if (a[i] < 0 && (a[i - 1] >= 0) + (a[i + 1] >= 0) + (a[i - W] >= 0) + (a[i + W] >= 0) === 1) born.push(i); } for (const i of born) a[i] = s; }
    return { a, W, m, at: (x, y) => { const p = x + m, q = y + m; return p < 0 || q < 0 || p >= W || q >= W ? -1 : a[q * W + p]; } };
  }

  // ---- what is on the stage
  let P, goal, dots, marks, fixed, mode = 'edit', run = null, fire = null, lesson = 0, fails = 0, from = 0, cur = null, w = 0, h = 0, cell = 30, ox = 0, oy = 0, night = 0, frame = 0;
  const has = (l, x, y) => l.some((d) => d[0] === x && d[1] === y), drop = (l, x, y) => l.filter((d) => d[0] !== x || d[1] !== y), sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
  const mix = (a, b, t) => `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join()})`, ease = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : 1 - (1 - t) ** 3);

  function fit() {
    const r = stage.getBoundingClientRect(), d = Math.min(3, devicePixelRatio || 1); w = r.width; h = r.height; cv.width = Math.round(w * d); cv.height = Math.round(h * d); g.setTransform(d, 0, 0, d, 0, 0);
    const top = $('top').offsetHeight, low = 176, free = h - top - low; cell = Math.max(18, Math.min(56, Math.floor(Math.min((w - 12) / (P.n + .3), free / P.n)))); ox = Math.round((w - cell * P.n) / 2); oy = Math.round(top + (free - cell * P.n) / 2); draw();
  }
  const box = (x, y, s, k, r) => { const q = s * k; g.beginPath(); g.roundRect(x + (s - q) / 2, y + (s - q) / 2, q, q, r * k); g.fill(); };

  function draw() {
    g.fillStyle = mix(PAPER, NIGHT, night); g.fillRect(0, 0, w, h); if (fire) { shell(g, fire, w / 2, fire.cy, fire.cell, fire.t); return; }
    const gap = cell > 26 ? 2 : 1.5, s = cell - gap, r = Math.max(2, cell * .13);
    for (let y = 0; y < P.n; y++) for (let x = 0; x < P.n; x++) {
      const X = ox + x * cell + gap / 2, Y = oy + y * cell + gap / 2, lit = goal.at(x, y) >= 0; g.fillStyle = lit ? SMOKE : BLANK; box(X, Y, s, 1, r);
      if (!run && has(marks, x, y)) { g.strokeStyle = lit ? '#fff' : SMOKE; g.lineWidth = Math.max(1.5, cell * .07); g.beginPath(); const a = s * .34, b = s * .66; g.moveTo(X + a, Y + a); g.lineTo(X + b, Y + b); g.moveTo(X + b, Y + a); g.lineTo(X + a, Y + b); g.stroke(); }
    }
    if (run) { const { f, t } = run, m = STEPS + 1; for (let y = -m; y < P.n + m; y++) for (let x = -m; x < P.n + m; x++) {
      const a = f.at(x, y); if (a < 1 || t <= a - 1) continue; const k = CALM ? 1 : ease((t - a + 1) / .75), X = ox + x * cell + gap / 2, Y = oy + y * cell + gap / 2;
      if (goal.at(x, y) >= 0) { g.fillStyle = FLAME; box(X, Y, s, k, r); } else { g.strokeStyle = RED; g.lineWidth = Math.max(2, cell * .1); const q = (s - g.lineWidth) * k; g.beginPath(); g.roundRect(X + (s - q) / 2, Y + (s - q) / 2, q, q, r); g.stroke(); }
    } }
    for (const [x, y] of dots) { const X = ox + x * cell + gap / 2, Y = oy + y * cell + gap / 2; g.fillStyle = RED; box(X, Y, s, 1, r); g.fillStyle = '#fff'; g.beginPath(); g.arc(X + s / 2, Y + s / 2, s * .2, 0, 7); g.fill(); }
    const here = hint(); if (here) { const [x, y] = here, k = CALM ? .5 : (performance.now() % 1500) / 1500; g.strokeStyle = `rgba(196,30,58,${1 - k * .8})`; g.lineWidth = 3; g.beginPath(); g.arc(ox + (x + .5) * cell, oy + (y + .5) * cell, cell * (.35 + k * .75), 0, 7); g.stroke(); }
    if (cur && document.activeElement === cv && cv.matches(':focus-visible')) { g.strokeStyle = RED; g.lineWidth = 3; g.strokeRect(ox + cur[0] * cell, oy + cur[1] * cell, cell, cell); }
  }
  // the same pattern, going on: the given one stays white, every step after it has its colour
  function shell(c, f, cx, cy, s, t, hide) {
    const { a, W, m } = f.f, ramp = sky(f.day), mid = m + f.n / 2;
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) { const v = a[y * W + x]; if (v < 0 || v > t + .999) continue; const k = v <= STEPS ? 1 : ease(t - v + 1), q = s * .9 * k; c.fillStyle = v === 0 && !hide ? RED : v <= STEPS ? '#fff' : ramp[Math.floor((v - STEPS - 1) / 4) % ramp.length]; c.fillRect(cx + (x - mid) * s + (s - q) / 2, cy + (y - mid) * s + (s - q) / 2, q, q); }
  }
  const animate = (ms, f) => new Promise((ok) => { if (CALM) { f(1); draw(); ok(); return; } const t0 = performance.now(), id = ++frame; const go = (now) => { if (id !== frame) { ok(false); return; } const t = Math.min(1, Math.max(0, (now - t0) / ms)); f(t); draw(); if (t < 1) requestAnimationFrame(go); else ok(true); }; requestAnimationFrame(go); });
  // the first practice board shows where to touch; the second does after two wrong tries
  const hint = () => (lesson && mode === 'edit' && (lesson === 1 || fails > 1) ? P.dots.find((d) => !has(dots, ...d)) : null);
  const pulse = () => { if (!hint()) return; draw(); if (!CALM) requestAnimationFrame(pulse); };

  // ---- a board
  const L = [{ n: 7, dots: [[3, 3]] }, { n: 9, dots: [[3, 3], [5, 4]] }];
  function open(p, step = 0) {
    frame++; P = p; lesson = step; fails = 0; goal = ages(P.dots, STEPS, P.n); const r = !step && S.days[P.day] || {}; dots = r.dots || []; marks = r.marks || []; fixed = r.fixed || []; run = fire = null; night = 0; mode = 'edit'; from = 0; cur = null;
    document.body.classList.remove('night'); $('end').hidden = true; $('play').hidden = false; $('date').textContent = step ? '' : long(P.day); $('now').hidden = step > 0 || P.day === today(); $('past').hidden = step > 0;
    if (r.on) { dots = P.dots; fit(); burst(true); return; }
    fit(); paint(); if (step === 1) pulse();
  }
  function paint(text) {
    const left = P.dots.length - dots.length, n = P.dots.length, go = $('go'); $('line').textContent = text || (lesson === 1 ? T.first : n === 1 ? T.one : T.many.replace('#', n));
    $('count').innerHTML = P.dots.map((_, i) => `<i${i < dots.length ? ' class="on"' : ''}></i>`).join('');
    go.hidden = lesson > 0; go.disabled = mode === 'run' || (mode === 'edit' && left > 0); go.className = mode === 'held' ? 'back' : ''; go.lastElementChild.textContent = mode === 'held' ? T.rewind : T.play;
    const r = S.days[P.day]; $('show').hidden = lesson > 0 || mode !== 'edit' || !r || r.tries < 3;
  }
  const keep = () => { if (lesson) return; Object.assign(row(P.day), { dots, marks, fixed }); save(); };
  function touch(x, y) {
    if (!$('old').hidden) { $('old').hidden = true; history.replaceState(null, '', location.pathname + location.search); fit(); return; }
    if (mode === 'held') { back(); return; } if (mode !== 'edit' || x < 0 || y < 0 || x >= P.n || y >= P.n) return; if (!from) { from = performance.now(); if (!lesson) tell('play'); }
    if (has(fixed, x, y)) return;
    if (has(dots, x, y)) { dots = drop(dots, x, y); if (!lesson) marks = [...marks, [x, y]]; } else if (has(marks, x, y)) marks = drop(marks, x, y); else if (goal.at(x, y) < 0) return; else if (dots.length < P.dots.length) dots = [...dots, [x, y]]; else marks = [...marks, [x, y]];
    keep(); paint(); draw(); if (lesson && dots.length === P.dots.length) play();
  }

  // ---- forwards, to see what the dots make; and back
  async function play() {
    if (mode !== 'edit' || dots.length < P.dots.length) return; mode = 'run'; clock(); const f = ages(dots, STEPS, P.n); let miss = 0, over = 0; for (let y = -STEPS - 1; y <= P.n + STEPS; y++) for (let x = -STEPS - 1; x <= P.n + STEPS; x++) { const a = goal.at(x, y) >= 0, b = f.at(x, y) >= 0; if (a && !b) miss++; if (b && !a) over++; }
    if (!lesson) { row(P.day).tries++; keep(); } run = { f, t: 0 }; paint(lesson ? ' ' : ''); const p = P; await animate(BEAT * STEPS, (t) => { run.t = t * STEPS; }); if (P !== p) return;
    if (miss || over) { mode = 'held'; paint([miss && (miss === 1 ? T.miss1 : T.miss.replace('#', miss)), over && (over === 1 ? T.over1 : T.over.replace('#', over))].filter(Boolean).join(', ')); if (lesson) { fails++; await sleep(1700); if (P === p && mode === 'held') back(); } return; }
    if (lesson) { await sleep(650); if (P !== p) return; if (lesson < L.length) open(L[lesson], lesson + 1); else { S.taught = 1; save(); tell('learned'); open(puzzle(asked()), 0); } return; }
    const r = row(P.day); r.on = today(); delete r.marks; save(); tell('win', r.shown ? 'help' : String(Math.min(9, r.tries))); await sleep(CALM ? 0 : 420); if (P === p) burst(false);
  }
  async function back() { if (mode !== 'held') return; mode = 'run'; paint(); const p = P; await animate(520, (t) => { run.t = STEPS * (1 - t); }); if (P !== p) return; run = null; mode = 'edit'; if (lesson) dots = []; paint(); draw(); pulse(); }
  function clock() { if (from && !lesson) row(P.day).sec += Math.round((performance.now() - from) / 1000); from = performance.now(); }

  // ---- the end: the pattern does not stop where it was given
  async function burst(still) {
    mode = 'won'; const end = $('end'); $('play').hidden = true; document.body.classList.add('night'); results(); end.hidden = false; end.classList.toggle('soon', !still);
    const f = ages(P.dots, FAR, P.n), low = end.offsetHeight, room = h - low, small = Math.max(3, Math.min(w * 1.3, room * 1.25) / (2 * FAR)), y0 = oy + cell * P.n / 2, y1 = Math.max(room / 2 + 14, room * .53), p = P; run = null;
    fire = { f, n: P.n, day: P.day, t: still ? FAR : STEPS, cell: still ? small : cell, cy: still ? y1 : y0 }; if (still) { night = 1; draw(); return; }
    await animate(5200, (t) => { night = Math.min(1, t * 6); const k = t < .5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2; fire.t = STEPS + (FAR - STEPS) * t; fire.cell = cell * (small / cell) ** k; fire.cy = y0 + (y1 - y0) * k; }); if (P === p) end.classList.remove('soon');
  }
  function results() {
    const r = row(P.day), n = inARow(), m = Math.floor(r.sec / 60), s = r.sec % 60; $('time').style.color = sky(P.day)[1]; $('send').style.background = sky(P.day)[2]; $('how').textContent = (r.tries === 1 ? T.won1 : T.won.replace('#', r.tries)) + (r.shown ? ' · ' + (r.shown === 1 ? T.shown1 : T.shown.replace('#', r.shown)) : '');
    $('time').textContent = [m ? `${m} min ${s} s` : `${s} s`, n > 1 && P.day === today() ? T.row.replace('#', n) : ''].filter(Boolean).join(' · '); $('next').textContent = P.day === today() ? T.tomorrow : '';
  }

  // ---- the picture to send: today's pattern in white with everything it goes on to be. The dots are not told.
  function poster() {
    const c = document.createElement('canvas'), q = c.getContext('2d'), r = row(P.day); c.width = 1080; c.height = 1350; q.fillStyle = `rgb(${NIGHT})`; q.fillRect(0, 0, 1080, 1350); shell(q, { f: ages(P.dots, FAR, P.n), n: P.n, day: P.day }, 540, 560, 13, FAR, true);
    q.fillStyle = `rgb(${NIGHT})`; q.fillRect(0, 1120, 1080, 230); q.fillStyle = '#fff'; q.font = '64px RewindMono'; q.textBaseline = 'alphabetic'; q.fillText(T.name.toUpperCase(), 60, 1215); q.font = '500 38px RewindText'; q.fillText(long(P.day).replace(/^./, (x) => x.toUpperCase()), 60, 1272); q.fillStyle = sky(P.day)[1]; q.fillText($('how').textContent, 60, 1322); q.textAlign = 'right'; q.fillText(T.site, 1020, 1322); return c;
  }
  async function send() {
    tell('share'); const url = `https://${T.site}/?de=link#${P.day}`, text = T.sent.replace('#', long(P.day)), b = await new Promise((r) => { poster().toBlob(r, 'image/png'); }), f = new File([b], `${T.name.toLowerCase()}-${P.day}.png`, { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [f] }) && matchMedia('(pointer: coarse)').matches) { try { await navigator.share({ files: [f], text: text + ' ' + url }); } catch (e) { /* closed without sending */ } return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); try { await navigator.clipboard.writeText(text + ' ' + url); $('send').textContent = T.copied; } catch (e) { $('send').textContent = T.saved; }
  }

  // ---- past days: every day is the picture of its pattern
  let shownTo = null;
  function thumb(d) { const p = puzzle(d), f = ages(p.dots, STEPS, p.n), c = document.createElement('canvas'), q = c.getContext('2d'), done = (S.days[d] || {}).on, o = Math.floor((13 - p.n) / 2); c.width = c.height = 13; q.fillStyle = done ? `rgb(${NIGHT})` : '#fff'; q.fillRect(0, 0, 13, 13); q.fillStyle = done ? sky(d)[2] : SMOKE; for (let y = 0; y < p.n; y++) for (let x = 0; x < p.n; x++) if (f.at(x, y) >= 0) q.fillRect(x + o, y + o, 1, 1); return c; }
  const PRINTER = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M7 9V3h10v6M7 17H4v-7h16v7h-3M7 14h10v7H7z"/></svg>';
  function month(y, m) {
    const s = document.createElement('section'), h2 = document.createElement('h2'), t = today(), grid = document.createElement('div'); h2.textContent = say(code(Date.UTC(y, m, 1)), { month: 'long', year: 'numeric' }); grid.className = 'grid'; s.append(h2, grid);
    for (let u = monday(code(Date.UTC(y, m, 1))); u < Date.UTC(y, m + 1, 1); u += 7 * 864e5) {
      let any = null; for (let i = 0; i < 7; i++) { const d = code(u + i * 864e5), here = +d.slice(5, 7) === m + 1 && u + i * 864e5 >= FIRST && d <= t; if (!here) { grid.append(document.createElement('span')); continue; } any = any || d; const b = document.createElement('button'); b.type = 'button'; b.append(thumb(d)); b.setAttribute('aria-label', long(d) + ((S.days[d] || {}).on ? ', ' + T.solved : '')); if (d === t) b.className = 'today'; b.onclick = () => { $('days').close(); go(d); }; grid.append(b); }
      if (any) { const b = document.createElement('button'); b.type = 'button'; b.className = 'print'; b.innerHTML = PRINTER; b.title = T.print; b.setAttribute('aria-label', T.print + ', ' + long(any)); b.onclick = () => sheet(any); grid.append(b); } else grid.append(document.createElement('span'));
    } return s;
  }
  function older() { const f = new Date(FIRST), s = shownTo; if (!s || s[0] * 12 + s[1] < f.getUTCFullYear() * 12 + f.getUTCMonth()) return false; $('months').append(month(...s)); shownTo = s[1] ? [s[0], s[1] - 1] : [s[0] - 1, 11]; return true; }
  function past() { tell('past'); const t = new Date(utc(today())); $('months').textContent = ''; shownTo = [t.getUTCFullYear(), t.getUTCMonth()]; older(); older(); $('days').showModal(); $('days').scrollTop = 0; }

  // ---- a week on paper: seven patterns, how they grow, and the answers on a second sheet
  const svg = (p, f, o = {}) => { let s = ''; for (let y = 0; y < p.n; y++) for (let x = 0; x < p.n; x++) { const a = f.at(x, y), lit = a >= 0 && a <= (o.t ?? STEPS); s += `<rect x="${x}" y="${y}" width="1" height="1" fill="${lit ? (o.dots && !a ? '#000' : '#c9c9c9') : '#fff'}"/>`; } return `<svg viewBox="-.05 -.05 ${p.n + .1} ${p.n + .1}"><g stroke="#777" stroke-width=".04">${s}</g></svg>`; };
  function sheet(d) {
    tell('print'); const u = monday(d), l = Array.from({ length: 7 }, (_, i) => code(Math.max(FIRST, u) === u || u + i * 864e5 >= FIRST ? u + i * 864e5 : 0)).filter((x) => x > '2000').map((x) => { const p = puzzle(x); return { x, p, f: ages(p.dots, STEPS, p.n) }; });
    const e = { n: 7, dots: [[3, 3]] }, ef = ages(e.dots, STEPS, 7), e2 = { n: 5, dots: [[1, 2], [3, 2]] }, e2f = ages(e2.dots, STEPS, 5);
    $('sheet').innerHTML = `<div class="page"><h2>${T.name.toUpperCase()}</h2><p class="when">${long(l[0].x)} – ${long(l[l.length - 1].x)} · ${T.site}</p><div class="eight"><figure class="rule"><div>${[0, 1, 2, 3].map((t) => svg(e, ef, { t, dots: true })).join('')}</div><p>${T.paper1}</p><div class="two">${[0, 1].map((t) => svg(e2, e2f, { t, dots: true })).join('')}<p>${T.paper2}</p></div><p>${T.paper3}</p></figure>${l.map((q) => `<figure><figcaption>${say(q.x, { weekday: 'long' })} · ${T.ndots.replace('#', q.p.dots.length)}</figcaption>${svg(q.p, q.f)}</figure>`).join('')}</div></div><div class="page key"><h2>${T.answers}</h2><div class="small">${l.map((q) => `<figure><figcaption>${say(q.x, { weekday: 'long' })}</figcaption>${svg(q.p, q.f, { dots: true })}</figure>`).join('')}</div></div>`;
    if ($('days').open) $('days').close(); print();
  }

  // ---- hands
  let down = null; const at = (e) => { const r = cv.getBoundingClientRect(); return [Math.floor((e.clientX - r.left - ox) / cell), Math.floor((e.clientY - r.top - oy) / cell)]; };
  cv.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; }); cv.addEventListener('pointercancel', () => { down = null; }); cv.addEventListener('pointerup', (e) => { if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 14) return; down = null; touch(...at(e)); });
  cv.addEventListener('keydown', (e) => { const m = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (mode === 'won') return; const mid = P.n >> 1; if (m) { e.preventDefault(); cur = cur ? cur.map((v, i) => Math.max(0, Math.min(P.n - 1, v + m[i]))) : [mid, mid]; draw(); } else if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (cur) touch(...cur); } });
  cv.addEventListener('blur', () => draw());
  // a link of the Rewind of before 29 December opened a pattern drawn by a player; those had another rule and cannot be played here
  const OLD = /^#p[2-9][0-9a-f]{72}$/i; $('old').hidden = !OLD.test(location.hash);
  const asked = () => { const d = location.hash.slice(1); return /^\d{4}-\d\d-\d\d$/.test(d) && utc(d) >= FIRST && d <= today() ? d : today(); };
  function go(d) { if (mode === 'edit' && P && P.day) clock(); const h2 = d === today() ? '' : '#' + d; if (location.hash !== h2) history.replaceState(null, '', location.pathname + location.search + h2); open(puzzle(d)); scrollTo(0, 0); }
  $('go').onclick = () => (mode === 'held' ? back() : play()); $('past').onclick = $('past2').onclick = past; $('now').onclick = () => go(today()); $('close').onclick = () => $('days').close(); $('send').onclick = send; $('again').onclick = () => { fire = null; night = 0; burst(false); }; $('week').onclick = () => sheet(P.day); $('teach').onclick = () => { scrollTo(0, 0); open(L[0], 1); };
  $('show').onclick = () => { const need = P.dots.find((d) => !has(dots, ...d) || !has(fixed, ...d)); if (!need) return; if (!has(dots, ...need) && dots.length === P.dots.length) { const bad = dots.find((d) => !has(P.dots, ...d)); dots = drop(dots, ...bad); } dots = has(dots, ...need) ? dots : [...dots, need]; marks = drop(marks, ...need); fixed = [...fixed, need]; const r = row(P.day); r.shown = (r.shown || 0) + 1; r.tries = Math.max(r.tries, 3); keep(); tell('help'); paint(); draw(); };
  $('days').addEventListener('scroll', () => { const e = $('days'); if (e.scrollTop + e.clientHeight > e.scrollHeight - 300) older(); }); $('days').addEventListener('click', (e) => { if (e.target === $('days')) $('days').close(); });
  const zone = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) { return ''; } })(), shop = T.shop || (/London|Dublin/.test(zone) ? 'co.uk' : /Berlin|Vienna|Zurich/.test(zone) ? 'de' : /Madrid|Canary/.test(zone) ? 'es' : /Toronto|Vancouver|Halifax|Winnipeg|Edmonton/.test(zone) ? 'ca' : /^Australia/.test(zone) ? 'com.au' : 'com');
  $('book').href = `https://www.amazon.${shop}/dp/${T.book}`; $('book').addEventListener('click', () => tell('book'));
  let seen = today(); document.addEventListener('visibilitychange', () => { if (document.hidden) { if (mode === 'edit' && P.day) { clock(); save(); from = 0; } return; } if (seen !== today()) { const was = P.day === seen; seen = today(); if (was && !lesson) go(seen); } });
  addEventListener('hashchange', () => { $('old').hidden = !OLD.test(location.hash); if (!lesson && $('old').hidden) go(asked()); else fit(); }); let wide = 0; new ResizeObserver(() => { if (!P) return; const r = stage.getBoundingClientRect(), k = r.width * 1e4 + r.height; if (k === wide) return; wide = k; if (mode === 'won') { frame++; fit(); burst(true); } else fit(); }).observe(stage);
  if (document.fonts) document.fonts.load('64px RewindMono').catch(() => {}); tell('open'); if (inARow() > 0) tell('back', String(Math.min(9, inARow())));
  if (S.taught) open(puzzle(asked())); else open(L[0], 1);
})();
