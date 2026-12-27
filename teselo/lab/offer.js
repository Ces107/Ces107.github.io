// 1.6.1 lab: what every small game shares about ads. The rules are the game's (TzLab in game/ui.js); on its own a page has no offers.
//   show(button, kind, text, act, opt)  the button is there only when the offer can be had; act() runs when it is earned.
//                                       opt.start / opt.end: just before the ad and after it, earned or not
//   twice(button, paid)                 the same coins again, once: paid(n) = how many were given
//   done()                              a round is finished
//   next(fn)                            fn = the next round: an ad may come before it, only when a round was finished
(function () {
  'use strict';
  let L = null;
  try { L = window.parent !== window && window.parent.TzLab ? window.parent.TzLab : null; } catch (e) { L = null; }   // another origin: no offers
  const code = String((L && L.lang) || navigator.language || 'es').slice(0, 2), I = Math.max(0, ['es', 'en', 'pt'].indexOf(['es', 'pt'].includes(code) ? code : 'en'));
  const MORE = ['Ganar {n} monedas más', 'Get {n} more coins', 'Ganhar mais {n} moedas'], LONG = 90000;
  const ONE_MORE = ['Ganar 1 moneda más', 'Get 1 more coin', 'Ganhar mais 1 moeda'];
  let ended = false, waiting = false;
  const page = document.documentElement.classList;
  const ask = (f, d) => { try { return f(); } catch (e) { return d; } };   // the page around is leaving

  function put(b, how, text, go) {
    const from = performance.now() + 400;   // the second tap of a double one does not press what has just appeared
    b.classList.add('offer'); b.type = 'button'; b.hidden = !how; b.disabled = false;
    if (!how) { return false; }
    b.textContent = text + (how === 'ad' ? ' ▶' : '');   // «Sin esperas» pays at once: no video, no mark
    b.onclick = () => { if (b.disabled || performance.now() < from) { return; } b.disabled = true; go(); };
    return true;
  }
  function show(b, kind, text, act, opt) {
    const o = opt || {}, how = L && L.offer ? ask(() => L.offer(kind), '') : '';
    return put(b, how, text, () => {
      if (o.start && how === 'ad') { o.start(); }
      const back = (ok) => { b.disabled = false; if (ok) { b.hidden = true; } if (o.end && how === 'ad') { o.end(!!ok); } if (ok) { act(); } };
      try { L.rewarded(kind, back); } catch (e) { back(false); }
    });
  }
  function twice(b, paid) {
    const n = L && L.extra ? ask(() => L.extra(), 0) : 0, how = n > 0 ? ask(() => L.offer('x2'), '') : '';
    const back = (got) => { b.disabled = false; if (got > 0) { b.hidden = true; paid(got); } };
    return put(b, how, n === 1 ? ONE_MORE[I] : MORE[I].replace('{n}', n), () => {
      try { L.twice(back); } catch (e) { back(0); }
    });
  }
  function next(fn) {
    if (waiting) { return; }
    if (!ended || !L || !L.after) { ended = false; fn(); return; }
    ended = false; waiting = true; page.add('lab-wait');   // offer.css: seen to be working, and nothing else is started meanwhile
    let went = false;
    const go = () => { if (!went) { went = true; waiting = false; page.remove('lab-wait'); fn(); } };
    setTimeout(go, LONG);   // an ad that never says it has closed does not hold the player
    try { L.after().then(go, go); } catch (e) { go(); }
  }
  window.LabOffer = { show, twice, next, done() { ended = true; }, hide(b) { b.hidden = true; } };
}());
