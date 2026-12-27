// The page: one cat, six tiles, twenty turns. Rules and guess are in cat.js.
//   a tile shows the points it gives
//   what the cat has learnt stays in this phone (localStorage tzPredict; tzPredictPaid = the coins of the day; tzPredictGame = the game
//   left half way); nothing is sent anywhere
(function () {
  'use strict';
  const C = window.TzCat, O = window.LabOffer, K = window.LabKit, $ = (id) => document.getElementById(id);
  let L = null;                                             // the game around, when there is one
  try { L = window.parent !== window && window.parent.TzLab ? window.parent.TzLab : null; } catch (_e) { L = null; }
  const LANG = String((L && L.lang) || navigator.language || 'es').slice(0, 2);
  const TX = {
    es: { rule: 'El gato intenta adivinar qué ficha vas a tocar. Si falla, ganas puntos.', first: 'Toca una ficha',
      won: (n) => `El gato ha fallado: ganas ${n}`, zero: 'El gato ha fallado, pero esa ficha tenía 0 puntos', lost: 'El gato ha acertado: no ganas puntos',
      one: 'punto', many: 'puntos', coin: 'moneda', coins: 'monedas', tile: 'Ficha', empty: 'Ver una ficha sin gato', safe: 'El gato no está en la ficha con borde verde', again: 'Jugar otra vez', share: 'Compartir', copied: 'Copiado', close: 'Volver',
      msg: (n) => `He conseguido ${n} en el juego del gato de Teselo. El gato intenta adivinar qué ficha vas a tocar.` },
    en: { rule: 'The cat tries to guess which tile you will tap. If it is wrong, you earn points.', first: 'Tap a tile',
      won: (n) => `The cat guessed wrong: you earn ${n}`, zero: 'The cat guessed wrong, but that tile had 0 points', lost: 'The cat guessed right: you earn no points',
      one: 'point', many: 'points', coin: 'coin', coins: 'coins', tile: 'Tile', empty: 'See a tile without the cat', safe: 'The cat is not under the tile with the green border', again: 'Play again', share: 'Share', copied: 'Copied', close: 'Back',
      msg: (n) => `I got ${n} in the cat game in Teselo. The cat tries to guess which tile you will tap.` },
    pt: { rule: 'O gato tenta adivinhar qual peça você vai tocar. Se ele errar, você ganha pontos.', first: 'Toque em uma peça',
      won: (n) => `O gato errou: você ganha ${n}`, zero: 'O gato errou, mas essa peça tinha 0 pontos', lost: 'O gato acertou: você não ganha pontos',
      one: 'ponto', many: 'pontos', coin: 'moeda', coins: 'moedas', tile: 'Peça', empty: 'Ver uma peça sem o gato', safe: 'O gato não está na peça com borda verde', again: 'Jogar de novo', share: 'Compartilhar', copied: 'Copiado', close: 'Voltar',
      msg: (n) => `Fiz ${n} no jogo do gato do Teselo. O gato tenta adivinhar qual peça você vai tocar.` },
  };
  const STEP = { es: 'Ronda {n} de {m}', en: 'Round {n} of {m}', pt: 'Rodada {n} de {m}' };
  const T = TX[LANG] || (LANG === 'es' ? TX.es : TX.en);
  const NAME = ['El gato', 'The cat', 'O gato'];
  const I = Math.max(0, ['es', 'en', 'pt'].indexOf(TX[LANG] ? LANG : 'en')), MARK = ['es', 'en', 'pt'][I];
  const unit = (n) => (n === 1 ? T.one : T.many), points = (n) => `${n} ${unit(n)}`;
  const coinText = (n) => `+${n} ${n === 1 ? T.coin : T.coins}`;
  const KEY = 'tzPredict', PAID = 'tzPredictPaid', GAME = 'tzPredictGame', CALM = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const rnd = () => crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296;
  const sfx = (n) => { try { if (L && L.sfx) L.sfx(n); } catch (_e) { /* the sound is not worth a stop */ } };
  const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
  const move = (el, frames, ms, easing) => el.animate(frames, { duration: CALM ? 1 : ms, easing: easing || 'cubic-bezier(.2,.9,.3,1)' });

  // ---------- what the cat remembers ----------
  const read = (key) => { try { return localStorage.getItem(key); } catch (_e) { return null; } };
  const write = (key, v) => { try { localStorage.setItem(key, JSON.stringify(v)); } catch (_e) { /* it forgets when closed */ } };
  const keep = () => write(KEY, mem);
  const mem = C.restore(read(KEY));
  let G = null, busy = true, ready = 0;
  // a game closed half way goes on where it was
  const keepGame = () => write(GAME, G.over() ? null : { ages: G.st.ages, sum: G.st.sum, log: G.st.log });
  function savedGame() {
    try { return JSON.parse(read(GAME)); } catch (_e) { return null; }
  }

  // ---------- board ----------
  const cells = Array.from({ length: C.N }, (_, i) => {
    const cell = document.createElement('div'), cat = new Image(92, 92), b = document.createElement('button'), n = document.createElement('b');
    cell.className = 'pz-cell'; cat.alt = ''; cat.src = '../art/cat.webp'; cat.className = 'pz-in';
    b.className = 'pz-tile'; b.type = 'button'; b.append(n);
    b.addEventListener('click', () => { take(i); });
    cell.append(cat, b); $('board').append(cell);
    return { cat, b, n };
  });
  function paint() {
    G.st.ages.forEach((a, i) => {
      const v = C.coins(a), c = cells[i];
      c.b.dataset.v = v;                                    // its colour
      c.n.textContent = v;
      c.b.setAttribute('aria-label', `${T.tile} ${i + 1}: ${points(v)}`);
    });
    $('sum').textContent = points(G.st.sum);
    $('step').textContent = STEP[MARK].replace('{n}', Math.min(C.TURNS, G.st.turn + 1)).replace('{m}', C.TURNS);
  }
  function deal() {
    G.guess();
    paint();
    mood($('face'), '');
    busy = false;
    offer();
  }
  // caught three times in this game: for a video, the richest tile the cat is not under now (it hides before the tap, so it is true). Once a game
  let helped = false;
  function offer() {
    const g = G, turn = g.st.turn, can = !helped && g.st.log.filter((l) => !l.won).length >= 3 && O.show($('empty'), 'empty', T.empty, () => {
      if (G !== g || busy || g.over() || g.st.turn !== turn) return;
      let best = -1;
      g.st.ages.forEach((a, i) => { if (i !== g.st.cat && (best < 0 || a > g.st.ages[best])) best = i; });
      helped = true;
      cells[best].b.classList.add('pz-safe');
      $('say').textContent = T.safe;
    });
    if (!can) O.hide($('empty'));
  }
  const centre = (r, s) => `translate(${r.left + r.width / 2 - 20}px, ${r.top + r.height / 2 - 20}px) scale(${s})`;
  function fly(from, text) {
    const a = from.getBoundingClientRect(), z = $('sum').getBoundingClientRect(), el = document.createElement('span');
    el.className = 'pz-fly'; el.textContent = text; document.body.append(el);
    if (CALM) {                                             // no flight: it shows over the tile and fades
      el.style.transform = centre(a, 1.5);
      window.TzEnds.after(el.animate([{ opacity: 0 }, { opacity: 1, offset: 0.2 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }], 650), () => el.remove(), 'predict');
      return;
    }
    window.TzEnds.after(move(el, [{ transform: centre(a, 0.7) }, { transform: centre(a, 1.5), offset: 0.3 }, { transform: centre(z, 0.8) }], 620, 'ease-in-out'), () => el.remove(), 'predict');
  }
  const mark = (l) => (l.won ? 'pz-y' : 'pz-n');             // the dash of a turn: got away, caught
  function told(r) {
    if (!r.won) return T.lost;
    return r.got ? T.won(points(r.got)) : T.zero;
  }
  function sound(r, from) {
    if (!r.won) { sfx('fail'); return; }
    if (!r.got) return;
    sfx('pick');
    fly(from, `+${r.got}`);
  }
  const mood = (img, m) => { img.dataset.mood = m; };         // one cat, three ways of holding its head (predict.css)
  // the taken tile goes and the cat's lifts. They stay so until the next turn paints them: `held` is cancelled then
  let held = [];
  const hold = (el, frames, time, easing) => { held.push(el.animate(frames, { duration: time, easing: easing || 'cubic-bezier(.2,.9,.3,1)', fill: 'forwards' })); };
  function lift(mine, its, ms) {
    if (CALM) {                                             // no movement: both fade, and the cat is seen the whole wait
      for (const el of new Set([mine.b, its.b])) hold(el, [{ opacity: 1 }, { opacity: 0 }], 150, 'linear');
      return;
    }
    hold(mine.b, [{ transform: 'none' }, { transform: 'scale(0)' }, { transform: 'scale(0)' }], 760);
    if (its !== mine) hold(its.b, [{ transform: 'none' }, { transform: 'translateY(-78%) rotate(-7deg)', offset: 0.35 }, { transform: 'translateY(-78%) rotate(-7deg)', offset: 0.8 }, { transform: 'none' }], ms - 40);
  }
  // the new tile grows over the cat, which is hidden once it is covered (the next move does it itself if it comes sooner)
  function drop(mine, its) {
    if (CALM) for (const el of new Set([mine.b, its.b])) el.animate([{ opacity: 0 }, { opacity: 1 }], 150);
    else move(mine.b, [{ transform: 'scale(0.4)' }, { transform: 'none' }], 180);
    setTimeout(() => { if (!held.length) its.cat.style.visibility = 'hidden'; }, 220);
  }
  async function take(i) {
    if (busy || !G || G.over() || performance.now() < ready) return;
    busy = true;
    $('empty').disabled = true;                             // it keeps its room, so the board does not move at every tap
    for (const c of cells) c.b.classList.remove('pz-safe');
    const was = G.st.cat, r = G.move(i), ms = r.won ? 720 : 900;
    keep();
    keepGame();
    if (G.over()) settle();                                 // paid now: the page may be closed before the number is shown
    $('turns').children[G.st.turn - 1].className = mark(r);
    const mine = cells[i], its = cells[was];
    for (const c of cells) c.cat.style.visibility = c === its ? 'visible' : 'hidden';
    mood($('face'), r.won && r.got ? 'sad' : 'glad');
    if (r.got) { setTimeout(() => K.pop($('sum')), CALM ? 0 : 600); }
    $('say').textContent = told(r);
    sound(r, mine.b);
    lift(mine, its, ms);
    move(its.cat, [{ transform: 'translate(-50%, -30%) scale(0.3)' }, { transform: 'translate(-50%, -50%) scale(1.12)', offset: 0.5 }, { transform: 'translate(-50%, -50%)' }], 300);
    await wait(ms);
    for (const a of held) a.cancel();
    held = [];
    if (G.over()) finish(); else { deal(); drop(mine, its); }
  }

  // ---------- the end ----------
  let score = 0, won = 0, record = null, paidHere = null;                 // paidHere: the day's coins also in memory, for a phone that stores nothing
  // pays what the day still owes for this number and says how much was really paid: coins(n) may answer with less than n
  function collect() {
    if (!L || !L.coins) return 0;
    let paid = paidHere;
    if (!paid) { try { paid = JSON.parse(read(PAID)); } catch (_e) { /* unreadable: nothing paid today */ } }
    const d = new Date(), o = C.owed(paid, `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`, score);
    if (!o.pay) return 0;
    try {
      const real = L.coins(o.pay);
      paidHere = o.paid; write(PAID, o.paid);
      return Number.isFinite(real) ? real : o.pay;
    } catch (_e) { /* the game around is leaving: nothing was paid */ }
    return 0;
  }
  function settle() { score = C.score(G.st.sum); won = collect(); record = K.mark('predict', { best: G.st.sum }); }
  function finish() {
    $('number').textContent = G.st.sum; $('unit').textContent = unit(G.st.sum);
    mood($('endface'), score > 100 ? 'sad' : 'glad');
    $('ribbon').textContent = score > 100 ? K.praise(I) : '';
    K.best($('best'), record, I);
    $('won').hidden = won <= 0;
    $('won').lastElementChild.textContent = coinText(won);
    $('share').textContent = T.share; $('top').textContent = NAME[I];
    O.done();
    O.twice($('twice'), (n) => { $('won').hidden = false; $('won').lastElementChild.textContent = coinText(won + n); });
    $('game').hidden = true; $('end').hidden = false;
    sfx(score > 100 ? 'win' : 'snap');
    move($('number'), [{ transform: 'scale(0.6)', opacity: 0 }, { transform: 'none', opacity: 1 }], 320);
    if (score > 100) { K.party($('ribbon')); }
    $('again').focus({ preventScroll: true });
  }
  // saved = the game left half way, if there is one
  function start(saved) {
    busy = true; helped = false; G = C.game(mem, rnd, saved);
    ready = performance.now() + 400;                        // the second tap of a double tap on «Jugar otra vez» is not a move
    $('turns').textContent = '';
    $('turns').append(...Array.from({ length: C.TURNS }, (_, i) => { const li = document.createElement('li'); if (G.st.log[i]) { li.className = mark(G.st.log[i]); } return li; }));
    $('end').hidden = true; $('game').hidden = false;
    $('rule').textContent = T.rule; $('say').textContent = T.first;
    deal();
  }
  async function copy(text) {
    // eslint-disable-next-line compat/compat -- where there is no clipboard it throws here, and the old way below is used
    try { await navigator.clipboard.writeText(text); return true; } catch (_e) { /* older phones and plain pages */ }
    const a = document.createElement('textarea');
    a.value = text; document.body.append(a); a.select();
    const ok = document.execCommand('copy');
    a.remove();
    return ok;
  }
  async function share() {
    const text = T.msg(points(G.st.sum));
    if (L && L.share) { L.share(text); return; }
    if (navigator.share) { try { await navigator.share({ text }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    if (await copy(text)) $('share').textContent = T.copied;
  }

  $('again').addEventListener('click', () => { O.next(() => { start(null); }); });
  $('share').addEventListener('click', share);
  if (L && L.close) { $('close').hidden = false; $('close').addEventListener('click', () => { L.close(); }); }

  document.documentElement.lang = TX[LANG] ? LANG : 'en';
  $('again').textContent = T.again; $('close').setAttribute('aria-label', T.close);
  start(savedGame());
  if (!K.record('predict')) { K.nudge($('board'), true); }
})();
