// The way into the small games: nine covers, the first as wide as the page. A tap opens the game in this same frame.
// Under each name: this player's best (LabKit.record, kept by each game on this phone), or what a first round can give.
// TzLab.close() (game/ui.js) knows where it was called from: in a game it comes back here, here it goes to Inicio.
(function () {
  'use strict';
  let L = null;                                             // the game around, when there is one
  try { L = window.parent !== window && window.parent.TzLab ? window.parent.TzLab : null; } catch (e) { L = null; }   // another origin: on its own
  const code = String((L && L.lang) || navigator.language || 'es').slice(0, 2), I = Math.max(0, ['es', 'en', 'pt'].indexOf(['es', 'pt'].includes(code) ? code : 'en'));
  const $ = (id) => document.getElementById(id), K = window.LabKit;
  const W = {
    title: ['Juegos', 'Games', 'Jogos'], back: ['Volver', 'Back', 'Voltar'], fresh: ['Nuevo', 'New', 'Novo'], done: ['Has jugado hoy', 'Played today', 'Você jogou hoje'],
    best: ['Mejor: {n}', 'Best: {n}', 'Melhor: {n}'], level: ['Nivel {n}', 'Level {n}', 'Nível {n}'], drawing: ['Dibujo {n} de {m}', 'Drawing {n} of {m}', 'Desenho {n} de {m}'],
    solved: ['{n} resueltos', '{n} solved', '{n} resolvidos'], solved1: ['1 resuelto', '1 solved', '1 resolvido'],
    place: ['{n} lugares', '{n} places', '{n} lugares'], place1: ['1 lugar', '1 place', '1 lugar'],
    houses: ['Faltan {n} casas', '{n} houses left', 'Faltam {n} casas'], houses1: ['Falta 1 casa', '1 house left', 'Falta 1 casa'],
    prize: ['Hasta {n} monedas', 'Up to {n} coins', 'Até {n} moedas'], days: ['{n} días seguidos', '{n} days in a row', '{n} dias seguidos']
  };
  const T = (k, n, m) => W[k][I].replace('{n}', n).replace('{m}', m);
  const old = (key) => { try { return JSON.parse(localStorage.getItem(key) || 'null') || {}; } catch (e) { return {}; } };   // a game played before there were records
  const whole = (v) => Math.max(0, Math.floor(Number(v)) || 0);
  const best = (r) => (r && typeof r.b === 'number' ? T('best', r.b) : '');
  const of = (n) => (r) => (r && typeof r.b === 'number' ? T('best', r.b + '/' + n) : '');
  const ROAD = 6;   // the first drawings of the trail, before the one of each day
  function trail(r) {
    const o = old('tz-trace'), at = whole(o.road);
    if (r && typeof r.b === 'number') { return T('best', r.b); }
    return at && at < ROAD ? T('drawing', at + 1, ROAD) : '';
  }
  const solved = (r) => { const n = r && whole(r.b); return n ? (n === 1 ? T('solved1') : T('solved', n)) : ''; };
  const cut = () => { const n = whole(old('tz-halves').top); return n ? T('level', n + 1) : ''; };
  // the scores of two days are of two different games: only today's best is told
  const todays = () => { const o = old('tz-nightly'), n = new Date(), p = (v) => String(v).padStart(2, '0'); return o.best && o.day === n.getFullYear() + '-' + p(n.getMonth() + 1) + '-' + p(n.getDate()) ? T('best', whole(o.best)) : ''; };
  const photo = () => { const n = whole(old('tz-year56').done); if (n === 1) { return T('place1'); } return n ? T('place', n) : ''; };
  // the street being painted, once it has been begun
  const bare = () => { const o = old('tz-paint'), n = whole(o.left); if (!n || (whole(o.level) < 2 && !(o.past && o.past.length))) { return ''; } return n === 1 ? T('houses1') : T('houses', n); };
  // the words are the games' own; line = what this player has done there; pays = the most a round gives
  const GAMES = [
    { id: 'paint', name: ['Pinta la calle', 'Paint the street', 'Pinte a rua'], line: bare, pays: 25, wide: true },
    { id: 'trace', name: ['Tu rastro', 'Your trail', 'Seu rastro'], line: trail, pays: 20, daily: () => whole(old('tz-trace').road) >= ROAD },
    { id: 'year56', name: ['España en 1956', 'Spain in 1956', 'Espanha em 1956'], line: photo, pays: 10 },
    { id: 'planes', name: ['Aviones', 'Planes', 'Aviões'], line: of(5), pays: 25 },
    { id: 'radio', name: ['Radio', 'Radio', 'Rádio'], line: of(25), pays: 25 },
    { id: 'halves', name: ['Corta en dos', 'Cut in two', 'Corte em dois'], line: cut, pays: 5 },
    { id: 'nightly', name: ['Juego de hoy', 'Today’s game', 'Jogo de hoje'], line: todays, pays: 50, daily: () => true },
    { id: 'predict', name: ['El gato', 'The cat', 'O gato'], line: best, pays: 10 },
    { id: 'board', name: ['Entre todos', 'Shared board', 'Entre todos'], line: solved, pays: 40 }
  ];
  const on = (id) => { try { return !L || !L.on || L.on(id); } catch (e) { return true; } };
  let gone = false;
  function play(id) {
    if (gone) { return; }
    gone = true;
    if (L && L.sfx) { L.sfx('tap'); }
    document.body.classList.add('go');
    setTimeout(() => { if (L) { location.replace(id + '/index.html'); } else { location.href = id + '/index.html'; } }, 150);
  }
  const begun = GAMES.some((x) => K.record(x.id) || x.line(null));   // for who has played none yet they are all new: no need to say it nine times
  const make = (tag, cls, text) => { const e = document.createElement(tag); if (cls) { e.className = cls; } if (text) { e.textContent = text; } return e; };
  function corner(r, line, daily) {   // new, or played today
    const today = r && r.d === K.today();
    if (!today) { return !begun || ((r || line) && !daily) ? null : make('em', '', T('fresh')); }
    const e = make('em', 'done'); e.setAttribute('role', 'img'); e.setAttribute('aria-label', T('done')); e.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 13l5 5 9-11"/></svg>';
    return e;
  }
  function cover(x, i) {
    const b = make('button', 'g'), art = make('i'), r = K.record(x.id), line = x.line(r), c = corner(r, line, !!x.daily && x.daily());
    b.type = 'button'; if (x.wide) { b.className = 'g wide'; } b.style.setProperty('--i', i); art.style.setProperty('--art', 'url("art/cover-' + x.id + '.webp")');
    b.append(art, make('b', '', x.name[I]), make('small', line ? '' : 'prize', line || T('prize', x.pays)));
    if (c) { b.append(c); }
    if (r && r.s > 1 && r.d >= K.today() - 1) { const u = make('u', '', String(r.s)); u.setAttribute('role', 'img'); u.setAttribute('aria-label', T('days', r.s)); b.append(u); }
    b.addEventListener('click', () => play(x.id));
    return b;
  }
  $('games').classList.toggle('lead', on('paint'));
  const shown = GAMES.filter((x) => on(x.id));
  $('games').append(...shown.map(cover));
  // 1.11.0: the page is seen whole or not at all: first its paper, then every card at once with its picture and its letters. Until then the game keeps
  // Inicio in front (TzLab.whole); WHOLE ms at most, then with what there is
  const WHOLE = 4000, picture = (u) => { const m = new Image(); m.src = u; return m.decode ? m.decode().catch(() => null) : null; };
  function allIn() { document.body.classList.remove('wait'); if (L && L.whole) { L.whole(window); } }
  window.TzEnds.wait(Promise.all([picture('art/paper.webp'), ...shown.map((x) => picture('art/cover-' + x.id + '.webp')),
    document.fonts && document.fonts.load ? document.fonts.load('600 20px "GK Fredoka"').catch(() => null) : null]), WHOLE, null, 'lab_whole').then(allIn, allIn);

  function out() { if (L && L.close) { L.close(); } else { history.back(); } }
  window.goBack = out;   // Android back (game/ui.js)
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); out(); } });
  document.documentElement.lang = ['es', 'en', 'pt'][I];
  $('htitle').textContent = T('title');
  $('close').setAttribute('aria-label', T('back'));
  $('close').addEventListener('click', () => { if (L && L.sfx) { L.sfx('tap'); } out(); });
}());
