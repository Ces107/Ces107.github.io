/* Two things, on every page of the game, after ends.js:
 *
 * TzLayers (1.9.0 L10, contract C32): WHO HAS THE SCREEN. One list of what is open over the page, in the order it opened. It fills by itself: a pop-up of
 * the kit (.gk-ov), a page put in #app or in the body, the frame of the city or of a small game enter on opening and leave on closing.
 *   list() -> [{ id, el }], the last one on top    top() -> the last one, or null    close(id) -> bool
 *   enter(id, { el, close }) -> leave()            for one that wants to say how it is closed
 * Android's back closes what is on top: whoever listens for it by itself goes first, as always; when nobody took it, the close button of the one on top
 * is pressed (never the page that lies under it). What wants to open by itself asks first (firsts.js opens): with somebody there, it waits.
 *
 * TzAlive (1.9.0 L6 I1): THERE IS ALWAYS SOMETHING TO PRESS. The last net under every screen of the game: ends.js gives each wait its own end;
 * this one looks at the screen as the player does, and does not care why it stopped.
 * From 10 s after the start (L10 I1.5), every 4 s and 0.6 s after each touch, while the page is on the screen: is there anything here that answers a
 * finger? That is a button that is really on top at its own middle, something drawn as pressable, or a board with a piece that can be lifted
 * (o.ready). A touch asks two things only, what is under it and the last button that worked; every button is asked when that has failed twice
 * (L10 I2.7), a few milliseconds at a time. Until all of them have been asked no second counts (L10 I3: it went round thirty at a time, counted
 * meanwhile, and came up over an Inicio that was well). When there has been nothing for 12 s, or for 6 when the player has touched meanwhile, one
 * button comes up at the foot, «Seguir», and closes whatever is on top, one layer at a time, until something can be pressed:
 * the page's own steps (the popup that has its turn, the page of the street, the frame, Inicio), and in the end the page starts again (all is saved).
 * It looks away while TzEnds.busy() is declared, an ad or Google's form is up (o.covered), or nothing is painted yet; never for more than MOST
 * with the game in front. Once up it looks twice a second, and goes as soon as the screen answers again.
 * A page that says nothing gets the watcher of a small game by itself: its back, its close button, its frame.
 *   start({ where() -> the screen's name, covered() -> an ad or a form, ready() -> the board takes a piece, held() -> it should and does not,
 *           mend() for that, tick() at each look, steps and last: [fn -> false when it had nothing to do], mayTear(element) -> a layer made for
 *           one time only, which can be taken away, save() before the page starts again })
 *   press(root) -> the element that can be pressed now, or null (the chaos bot asks the same question)
 *   empty(name)   something was about to open with nothing in it and did not: counted
 * HQ live.alive.on (true), live.alive.after (12 s), live.alive.touched (6 s). Counted: `stuck` { k: 'screen:layer' | 'empty:<name>', n: seconds }. test/alive.test.js */
(function (root, make) {
  if (typeof module === 'object' && module.exports) { module.exports = make; return; }
  Object.assign(root, make(root));
})(typeof window !== 'undefined' ? window : globalThis, function (root) {
  'use strict';
  const FIRST = 10000, EACH = 4000, UP = 500, TOUCH = 600, STEP = 450, MOST = 120000, SLICE = 10, ID = 'tz-alive';
  const CAN = 'button, [role=button], a[href], input, select, textarea, summary, [data-gk-act], .gk-tb-it, .gk-rail-it';
  const LABEL = { es: 'Volver al juego', en: 'Back to the game', pt: 'Voltar ao jogo' };
  const doc = root.document;
  const now = () => (root.performance && root.performance.now ? root.performance.now() : Date.now());
  const safe = (f, d) => { try { return f ? f() : d; } catch (e) { return d; } };
  const host = () => safe(() => root.TzCity || (root.parent !== root && root.parent.TzCity), null) || null;
  const cfg = (k, d) => safe(() => { const H = host(); return H && H.cfg ? H.cfg('live.alive.' + k, d) : d; }, d);

  const word = (s) => String(s || '').toLowerCase().replace(/^(gk|tz|mu)[-_]/, '').replace(/[^a-z0-9_]/g, '').slice(0, 12);
  const nameOf = (e) => (e ? word(e.id) || word(e.classList && e.classList[0]) || word(e.tagName) : '') || 'none';

  // ================ who has the screen ================
  const FRAMES = { 'tz-city': 'city', 'tz-lab': 'games' }, OWN = '.panel, .gk-swx, #stage, #gk-splash, #' + ID, X = '[data-esc], .gk-x, .tz-po-x, .tz-hm-x, .tz-stv-x, .tz-shop-x';
  let open = [];   // { id, el, close }, in the order they opened
  const idOf = (e) => FRAMES[e.id] || word(e.id) || word([...(e.classList || [])].find((c) => !/^(gk-ov|gk-over|show|panel|sheet)$/.test(c))) || 'layer';
  function put(e) {   // it has just come: the last of the list
    if (!e || e.nodeType !== 1 || e.tagName === 'SCRIPT' || e.tagName === 'STYLE' || e.matches(OWN)) return;
    const was = open.find((x) => x.el === e);
    open = open.filter((x) => x.el !== e && x.el.isConnected);
    open.push(was || { id: '', el: e, close: null });
    if (root.setTimeout) root.setTimeout(void_, 1200, e, 1);
  }
  // a sheet with nothing in it: only its title and its way out. It is asked twice (what it shows may be on its way), counted, and closed
  function hollow(e) {
    if (e.tagName === 'IFRAME' || e.querySelector('canvas, video, iframe, input, textarea, [aria-busy]')) return false;
    if (typeof e.getAnimations !== 'function' || e.getAnimations({ subtree: true }).some((a) => a.playState === 'running')) return false;   // something moves: it is loading, or an old phone cannot say
    const HEAD = 'h1, h2, h3, .sheet-head, ' + X;
    if ([...e.querySelectorAll('button, a[href], [role=button], img, svg')].some((x) => !x.closest(HEAD) && x.getClientRects().length)) return false;
    const w = doc.createTreeWalker(e, 4);
    for (let t = w.nextNode(); t; t = w.nextNode()) if (t.data.trim() && !t.parentElement.closest(HEAD)) return false;
    return true;
  }
  function void_(e, again) {
    if (!e.querySelector || !safe(() => covers(e) && hollow(e), false)) return;
    if (again) { root.setTimeout(void_, 1200, e, 0); return; }
    const x = TzLayers.list().find((y) => y.el === e);
    if (x && e.querySelector('h1, h2, h3, ' + X)) { empty(x.id); TzLayers.close(x.id); }   // one with neither title nor way out is a scene
  }
  // on the screen, over most of it, and it takes the finger
  function covers(e) {
    if (!e.isConnected || e.classList.contains('gk-ovfade')) return false;
    const c = root.getComputedStyle(e), r = e.getBoundingClientRect();
    return c.display !== 'none' && c.visibility !== 'hidden' && c.pointerEvents !== 'none' && (c.position === 'fixed' || c.position === 'absolute') && Number(c.opacity) !== 0
      && Math.min(r.right, root.innerWidth) - Math.max(r.left, 0) > root.innerWidth * 0.8 && Math.min(r.bottom, root.innerHeight) - Math.max(r.top, 0) > root.innerHeight * 0.6;
  }
  const TzLayers = {
    list: () => open.filter((x) => safe(() => covers(x.el), false)).map((x) => ({ id: x.id || idOf(x.el), el: x.el, close: x.close })),
    top() { for (let i = open.length - 1; i >= 0; i--) { const x = open[i]; if (safe(() => covers(x.el), false)) return { id: x.id || idOf(x.el), el: x.el, close: x.close }; } return null; },
    enter(id, o) {
      put(o.el);
      const x = open.find((y) => y.el === o.el);
      if (x) { x.id = id; x.close = o.close || null; }
      return () => { open = open.filter((y) => y !== x); };
    },
    // somebody else, with a way out of its own, lies over the layer `el`: Android's back is theirs (the kit asks it before it closes its page)
    over(el) { const t = TzLayers.top(); return !!t && t.el !== el && !el.contains(t.el) && (!!t.close || !!t.el.querySelector(X)); },
    close(id) {
      const x = id === undefined ? TzLayers.top() : TzLayers.list().filter((y) => y.id === id).slice(-1)[0];   // (findLast is not in the oldest phones' web view)
      if (!x) return false;
      if (x.close) { x.close(); return true; }
      const b = [...x.el.querySelectorAll(X)].filter((y) => !y.disabled && y.getClientRects().length).slice(-1)[0];
      if (b) b.click();
      return !!b;
    }
  };
  if (doc && root.MutationObserver && doc.body) {
    const opts = { attributes: true, attributeOldValue: true, attributeFilter: ['class'] };
    // the kit keeps its overlay and shows it with a class: from there on it is the newest
    const kit = new root.MutationObserver((l) => { for (const m of l) if (/\bshow\b/.test(m.target.className) && !/\bshow\b/.test(m.oldValue || '')) put(m.target); });
    const into = (e) => { if (!e.classList) return; put(e); if (e.classList.contains('gk-ov')) kit.observe(e, opts); };
    const watch = new root.MutationObserver((l) => { for (const m of l) for (const e of m.addedNodes) { into(e); if (e.id === 'app') watch.observe(e, { childList: true }); } });
    watch.observe(doc.body, { childList: true });
    const app = doc.getElementById('app');
    if (app) { watch.observe(app, { childList: true }); for (const e of app.querySelectorAll(':scope > .gk-ov')) into(e); }
    // after everybody who listens at the window (they stop it when it is theirs), before the page under them
    doc.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      const t = TzLayers.top();
      if (!t || t.el.tagName === 'IFRAME' || !TzLayers.close(t.id)) return;   // a frame has its own way out; one without a close button is left to the page
      e.preventDefault(); e.stopImmediatePropagation();
    }, true);
  }

  // ---- is there something to press in this window?
  const off = (e) => e.disabled || e.getAttribute('aria-disabled') === 'true' || e.id === ID;
  // the element really there at the middle of the part of `e` that is on the screen
  function onTop(w, e) {
    const r = e.getBoundingClientRect(), x0 = Math.max(0, r.left), x1 = Math.min(w.innerWidth, r.right), y0 = Math.max(0, r.top), y1 = Math.min(w.innerHeight, r.bottom);
    if (x1 - x0 < 12 || y1 - y0 < 12) return false;
    const t = w.document.elementFromPoint((x0 + x1) / 2, (y0 + y1) / 2);
    return !!t && (t === e || e.contains(t));
  }
  const BY = [[0.5, 0.5], [0.5, 0.86], [0.5, 0.3], [0.9, 0.06], [0.1, 0.06]];   // the middle, the foot and the head of the screen
  let last = null, spot = null;   // the button found last time, and where the finger was: asked first
  const works = (w) => !!last && last.isConnected && last.ownerDocument === w.document && !off(last) && onTop(w, last);
  // what is drawn as pressable there, or a page inside this one that has something
  function under(w, x, y, all) {
    const t = w.document.elementFromPoint(x, y);
    if (!t || t.id === ID) return null;
    if (t.tagName === 'IFRAME') { const f = safe(() => t.contentWindow, null); return f ? safe(() => (all ? press(f) : quick(f)), null) : null; }
    const b = t.closest(CAN);
    return (b && !off(b)) || (!b && w.getComputedStyle(t).cursor === 'pointer') ? b || t : null;
  }
  // two or six questions. touch: only what is under the finger and the last one that worked
  function quick(w, touch, all) {
    if (!w.document || !w.document.elementFromPoint) return null;
    if (works(w)) return last;
    if (touch) return spot ? under(w, spot[0], spot[1], all) : null;
    for (const [u, v] of BY) { const e = under(w, w.innerWidth * u, w.innerHeight * v, all); if (e) return e; }
    return null;
  }
  // every button there is, the ones of what lies on top first
  function every(w) {
    const l = [...w.document.querySelectorAll(CAN)].filter((e) => !off(e) && e.getClientRects().length), t = w === root ? layer() : null;
    return t && t !== doc.body && t.contains ? [...l.filter((e) => t.contains(e)), ...l.filter((e) => !t.contains(e))] : l;
  }
  // -> an element, or null when there is none: all of them are asked
  function press(w) {
    w = w || root;
    const e = quick(w, false, true);
    if (e || !w.document || !w.document.querySelectorAll) return e;
    const b = every(w).find((x) => onTop(w, x));
    if (b) last = b;
    return b || null;
  }
  // the same, SLICE ms at a time
  let hunting = 0;
  function hunt(done) {
    root.clearTimeout(hunting);
    const q = quick(root, false, true);
    if (q) { done(q); return; }
    const l = every(root);
    let i = 0;
    const go1 = () => {
      hunting = 0;
      for (const t = now(); i < l.length;) {
        const e = l[i++];
        if (onTop(root, e)) { last = e; done(e); return; }
        if (now() - t > SLICE && i < l.length) { hunting = root.setTimeout(go1, 0); return; }
      }
      done(null);
    };
    go1();
  }
  // what lies on top in the middle: the outermost box over the page that fills the screen (for the report, and to take it away)
  function layer() {
    const b = doc.body, t = doc.elementFromPoint(root.innerWidth / 2, root.innerHeight / 2);
    let top = t;
    for (let e = t; e && e !== b && e !== doc.documentElement; e = e.parentElement) {
      const r = e.getBoundingClientRect();
      if (e.id !== 'app' && r.width * r.height > root.innerWidth * root.innerHeight * 0.6 && root.getComputedStyle(e).position === 'fixed') top = e;
    }
    return top;
  }

  // ---- the watch
  let O = null, quiet = 0, excused = 0, at = 0, T = 0, down = 0, btn = null, sawAt = 0, going = false, told = true, k = '', dead = 0, began = 0, miss = 0, poked = false, used = 12;
  // the page in front, by the outermost page's word (the focus is in one frame at a time). A phone that never says so: a quarter of the time counts
  const front = () => safe(() => root.top.document.hasFocus(), true) !== false;
  const splash = () => { const s = doc.getElementById('gk-splash'); return !!s && !s.classList.contains('out'); };
  const excuse = () => !!((root.TzEnds && !root.TzEnds.calm()) || splash() || safe(O.covered, false));
  function tell() {
    if (told) return;
    told = true;
    const H = host(), n = Math.round((now() - sawAt) / 1000);
    safe(() => H && H.track('stuck', { k, n: n + used }));
  }
  function note(what, secs) { const H = host(); safe(() => H && H.track('stuck', { k: what, n: secs })); }
  function empty(name) { note('empty:' + (word(name) || 'sheet'), 0); }
  function good() { quiet = 0; miss = 0; poked = false; if (btn && !going) hide(); }
  function reset() { dead = 0; good(); }
  const secs = (key, d) => Math.max(4, Number(cfg(key, d)) || d) * 1000;
  function look(touch) {
    root.clearTimeout(T);
    T = root.setTimeout(look, btn ? UP : EACH);
    const t = now(), dt = Math.min(EACH + 1000, t - at);
    at = t;
    if (doc.hidden || going || cfg('on', true) === false) { if (!going) reset(); return; }
    if (down && t - down < 20000) return;   // a finger is on the glass: it is doing something
    if (excuse()) {
      excused += front() ? dt : dt / 4;
      if (excused < MOST) { reset(); return; }   // an ad that says it is up for two minutes with the game in front is not up
    } else excused = 0;
    const lim = secs('after', 12);
    safe(O.tick);
    // the board is what is on top, it should take a piece and it does not (a button at a corner is no help): it is mended in place
    if (O.held && safe(O.held, false)) {
      dead += dt;
      if (dead >= lim) { dead = 0; note(word(safe(O.where, 'page')) + ':board', Math.round(lim / 1000)); safe(O.mend); }
    } else dead = 0;
    if (safe(O.ready, false) || quick(root, touch === true)) { good(); return; }
    if (!miss++) { quiet = 0; root.clearTimeout(T); T = root.setTimeout(look, TOUCH); return; }   // once more before all of them are asked
    hunt((e) => {
      if (e || !miss) { good(); return; }
      quiet += front() ? dt : dt / 4;
      const wait = (poked ? Math.min(lim, secs('touched', 6)) : lim) + ((layer() || {}).tagName === 'IFRAME' ? 5000 : 0);   // a page inside this one has a watcher of its own: it goes first
      if (quiet >= wait) { used = Math.round(wait / 1000); show(); } else if (wait - quiet < EACH) { root.clearTimeout(T); T = root.setTimeout(look, wait - quiet + 20); }
    });
  }
  function touched(up, e) {
    down = up ? 0 : now();
    if (!up || !O) return;
    if (e && e.clientX >= 0) spot = [e.clientX, e.clientY];
    if (miss) poked = true;   // they touched a screen that has nothing: 6 s, not 12
    root.clearTimeout(T); T = root.setTimeout(look, Math.max(TOUCH, began + FIRST - now()), true);
  }

  // ---- the button
  function show() {
    if (btn) return;
    const H = host(), lang = (H && H.lang) || String((doc.documentElement.lang || (root.navigator && root.navigator.language) || 'en')).slice(0, 2);
    k = (word(safe(O.where, 'page')) || 'page') + ':' + nameOf(layer()); told = false; sawAt = now();
    btn = doc.createElement('button');
    btn.id = ID; btn.type = 'button'; btn.textContent = LABEL[lang] || LABEL.en;
    btn.style.cssText = 'position:fixed;left:50%;bottom:calc(28px + max(var(--sab, 0px), env(safe-area-inset-bottom, 0px)));transform:translateX(-50%);z-index:2147483647;min-width:min(300px,80vw);height:62px;padding:0 34px 5px;border:0;'
      + 'border-radius:22px;font:700 25px/1 "GK Fredoka",Fredoka,system-ui,sans-serif;color:#fff;text-shadow:0 2px 0 #1f7428;pointer-events:auto;touch-action:manipulation;'
      + 'background:linear-gradient(#8ae56f,#4fc04a 52%,#3fae3d);box-shadow:0 6px 0 #1f7428,0 12px 22px rgba(20,40,30,.35),inset 0 3px 0 rgba(255,255,255,.55);';
    root.clearTimeout(T); T = root.setTimeout(look, UP);
    doc.documentElement.appendChild(btn);   // outside the body: nothing the page does to its own layers reaches it
    if (btn.animate && !safe(() => root.matchMedia('(prefers-reduced-motion: reduce)').matches, false)) btn.animate([{ opacity: 0, transform: 'translate(-50%, 40px)' }, { opacity: 1, transform: 'translate(-50%, 0)' }], { duration: 220, easing: 'ease-out' });
  }
  function hide() { tell(); if (btn) btn.remove(); btn = null; }

  // ---- its one job: a layer at a time, and a look after each
  function escape() {   // the phone's own back (teselo-native.js): every page of the game closes itself on it
    const e = new root.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    doc.dispatchEvent(e);
    return e.defaultPrevented;
  }
  function tear() {   // a layer that did not close itself
    const e = layer();
    if (!e || e === doc.body || e === doc.documentElement || e.tagName === 'IFRAME' || !O.mayTear || !O.mayTear(e)) return false;
    if (e.classList.contains('show')) e.classList.remove('show'); else e.remove();
    return true;
  }
  function again() { safe(O.save); root.location.reload(); }
  function go() {
    if (going) return;
    going = true;
    const list = [...(O.steps || []), escape, tear, ...(O.last || []), again];
    if (btn) { btn.style.visibility = 'hidden'; }
    let i = 0;
    const next = () => {
      const f = list[i++];
      if (!f) { going = false; reset(); return; }
      if (safe(f, false) === false) { next(); return; }
      root.setTimeout(() => {
        if (safe(O.ready, false) || safe(() => press(root), null)) { going = false; excused = 0; reset(); return; }
        next();
      }, STEP);
    };
    next();
  }

  // ---- a page that says nothing: a small game, or the giant
  const lab = () => safe(() => root.parent !== root && root.parent.TzLab, null);
  const PLAIN = {
    where: () => (/\/(\w+)\/(?:index\.html)?$/.exec(root.location.pathname) || [])[1] || 'page',
    steps: [
      () => { if (typeof root.goBack !== 'function') return false; root.goBack(); return true; },
      () => { const x = doc.getElementById('close') || doc.getElementById('x'); if (!x) return false; x.click(); return true; }
    ],
    last: [() => { const L = lab(); if (!L || !L.leave) return false; L.leave(); return true; }]
  };
  function start(o) {
    const first = !O;
    O = o || PLAIN;
    if (!first) return;
    at = began = now();
    T = root.setTimeout(look, FIRST);   // never during the start of the game: the first question lays the whole page out
  }
  if (doc && root.addEventListener) {
    const opt = { capture: true, passive: true }, mine = (e) => btn && e.target === btn;
    // before the game's own filters of taps (this file runs first): a tap on the button always counts
    root.addEventListener('pointerdown', (e) => { if (mine(e)) e.stopImmediatePropagation(); else touched(false); }, opt);
    root.addEventListener('pointerup', (e) => { if (mine(e)) { e.stopImmediatePropagation(); go(); } else touched(true, e); }, opt);
    root.addEventListener('pointercancel', () => touched(true), opt);
    root.addEventListener('click', (e) => { if (mine(e)) { e.stopImmediatePropagation(); go(); } }, true);
    doc.addEventListener('visibilitychange', () => { if (doc.hidden) tell(); });
    root.addEventListener('pagehide', tell);
    root.setTimeout(() => { if (!O) start(null); }, 3000);
  }
  return { TzLayers, TzAlive: { start, press, look, empty, state: () => ({ quiet, excused, up: !!btn, going, miss }) } };
});
