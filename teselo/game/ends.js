/* TzEnds (1.9.0 L6 I1, contract C12): NOTHING WAITS FOR EVER. Every wait of the game (an animation, a file, a video, a share, the phone's store,
 * the network) goes through here and has an end of its own, whether or not the thing it waits for ever answers. Loaded on every page right
 * after fingers.js. No text, no picture: it only answers.
 *   after(a, fn, k, ms)     fn once: when animation `a` finishes, is cancelled, or 400 ms after its own length (or after `ms`), whichever is first.
 *                           -> stop(): fn will not be called any more (for a cancel() of one's own)
 *   anim(a, ms, k)          the same as a promise
 *   wait(p, ms, instead, k) the promise, or `instead` (a value, or a function that gives it) when the time is over. A rejection goes through.
 *                           From 3 s up (files, pictures, the store) the time in which the page was stuck does not count (paced)
 *   clock(ms, fn, k)        fn after ms WITH THE PAGE ON THE SCREEN (time in the background does not count) -> stop()
 *   lock(ms, k)             a `busy` that frees itself: { take() -> false when it is taken, free(), on }
 *   share(p, k)             Android's share sheet: p, or one second after the page is back in front, or 60 s if it was never covered (then: false).
 *                           A rejection goes through (cancelled, or it could not be)
 *   inFront(ms, fn, k)      as clock(), and what lies over the page (an ad, Google's sheet) does not count either -> stop()
 *   video(p, k, instead)    an answer that comes after a video: p, or `instead` after 90 s in front. (gamekit ads.js rewardedTap has it already)
 *   file(src, ms, k)        a script: loaded, or a rejection (error, or 12 s)
 *   image(src, ms, k)       a picture, or null (error, or 10 s) · text64(blob)  its base64
 *   blob(canvas, type, q, o)  a canvas as a file. The phone does not answer in 2.5 s, or says null: the page makes the same file itself, at once.
 *                           Not even that (the canvas is lost, or too large): null. o = { less: true } the caller can use a smaller one: then three
 *                           quarters of its size is tried first; o.k says which it was, 1 or 0.75. (In `ends`, k: blob = the phone was silent)
 *   store(name, ver, up, k) indexedDB: the database, or a rejection (error, blocked, or 3 s)
 *   busy(k, ms) -> free()   «this has its own clock» (a clearing, the end of a level, a flight, a film): alive.js looks away until free() or ms
 *   calm() -> bool          nothing declared with busy() is running
 * k = the name of the place, a-z0-9_ up to 16. Each time a CLOCK had to end something it is counted: P.track('ends', { k }).
 * New code: never `.onfinish =`, `indexedDB.open` or a promise that only an event resolves (products/tools/quality/waits.mjs refuses them).
 * test/ends.test.js */
(function (root, make) {
  const E = make(root);
  if (typeof module === 'object' && module.exports) module.exports = E; else root.TzEnds = E;
})(typeof window !== 'undefined' ? window : globalThis, function (root) {
  'use strict';
  const LATE = 400, GRACE = 250, MOST = 10000, SAY = 30;
  const doc = () => root.document || null;
  const hidden = () => { const d = doc(); return !!(d && d.hidden); };
  const now = () => (root.performance && root.performance.now ? root.performance.now() : Date.now());
  const later = (fn, ms) => root.setTimeout(fn, ms), never = (t) => root.clearTimeout(t);
  const hear = (o, type, fn) => { if (o && o.addEventListener) o.addEventListener(type, fn); };
  const deaf = (o, type, fn) => { if (o && o.removeEventListener) o.removeEventListener(type, fn); };

  let said = 0;
  // a clock ended something at k. The page's own game, or the one it is a frame of. At most 30 a session
  function say(k) {
    if (said >= SAY) return;
    said++;
    const p = { k: String(k || 'other').toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 16) || 'other' };
    try {
      const own = root.TzCity && root.TzCity.track ? root.TzCity : root.parent && root.parent !== root && root.parent.TzCity;
      if (own && own.track) own.track('ends', p);
    } catch (e) { /* another origin, or the game not up yet: nobody to tell */ }
  }

  // ---- the clock that does not run in the background
  function clock(ms, fn, k) {
    let left = Math.max(0, Number(ms) || 0), from = 0, t = 0, over = false;
    const d = doc();
    function stop() { if (over) return; over = true; never(t); deaf(d, 'visibilitychange', turn); }
    function run() { from = now(); t = later(() => { stop(); if (k) say(k); fn(); }, left); }
    function turn() {
      if (over) return;
      if (hidden()) { if (t) { never(t); t = 0; left = Math.max(0, left - (now() - from)); } } else if (!t) run();
    }
    hear(d, 'visibilitychange', turn);
    if (!hidden()) run();
    return stop;
  }

  // a long one, half a second at a time: when the page was stuck (a slow phone's start, for ten seconds) that time counts as one step, and
  // what had arrived meanwhile is heard before the clock says it never came
  function paced(ms, fn, k) {
    let left = ms, stop = null;
    const end = () => { say(k); fn(); };
    const next = () => { left -= 500; (left > 0 ? step : end)(); };
    const step = () => { stop = clock(Math.min(500, left), next); };
    step();
    return () => stop();
  }

  // ---- animations
  function length(a, ms) {
    if (ms > 0) return ms;
    let n = 0;
    try { n = Number(a.effect.getComputedTiming().endTime) / (Math.abs(a.playbackRate) || 1); } catch (e) { n = NaN; }
    return n >= 0 && n < Infinity ? n : MOST;   // one that repeats for ever, or that cannot say: ten seconds
  }
  function after(a, fn, k, ms) {
    let over = false, t = 0;
    const end = (e) => { if (over) return; over = true; never(t); fn(e); };
    if (!a) { t = later(end, ms > 0 ? ms : 0); return () => { over = true; never(t); }; }
    a.onfinish = end;
    a.oncancel = end;
    // the clock, and then a moment for the frame that was late (after a freeze the timers go first): only then is it a fault
    t = later(() => { t = later(() => { if (!hidden()) say(k || 'anim'); end(); }, GRACE); }, length(a, ms) + LATE - GRACE);
    return () => { over = true; never(t); };
  }
  const anim = (a, ms, k) => new Promise((ok) => { after(a, ok, k, ms); });

  // ---- promises
  const given = (instead) => (typeof instead === 'function' ? instead() : instead);
  function wait(p, ms, instead, k) {
    return new Promise((ok, no) => {
      const stop = (ms >= 3000 ? paced : clock)(ms, () => { try { ok(given(instead)); } catch (e) { no(e); } }, k || 'wait');
      Promise.resolve(p).then((v) => { stop(); ok(v); }, (e) => { stop(); no(e); });
    });
  }
  function lock(ms, k) {
    let stop = null;
    const free = () => { if (stop) { stop(); stop = null; } };
    return {
      take() { if (stop) return false; stop = clock(ms, () => { stop = null; }, k || 'lock'); return true; },
      free,
      get on() { return !!stop; }
    };
  }
  // the page went behind something (hidden, or without the focus: a sheet over it) and is in front again
  const front = () => { const d = doc(); return !hidden() && !(d && d.hasFocus && !d.hasFocus()); };
  function share(p, k) {
    return new Promise((ok, no) => {
      const d = doc(), kinds = [[d, 'visibilitychange'], [root, 'blur'], [root, 'focus']];
      let away = !front(), back = null, cap = null;
      const end = (v, e) => { if (back) back(); if (cap) cap(); for (const [o, t] of kinds) deaf(o, t, turn); if (e) no(e); else ok(v); };
      function turn() {
        if (!front()) { away = true; if (back) { back(); back = null; } } else if (away && !back) back = clock(1000, () => end(false), k || 'share');
      }
      for (const [o, t] of kinds) hear(o, t, turn);
      cap = inFront(60000, () => end(false), k || 'share');   // (the sheet that is up takes the focus: that time does not count)
      Promise.resolve(p).then((v) => end(v === undefined ? true : v), (e) => { end(false, e || new Error('share')); });
    });
  }
  // fn after ms with the page IN FRONT: an ad or one of Google's sheets over it takes the focus and stops this clock. (A phone that never
  // says it has the focus: four times as long, not for ever)
  function inFront(ms, fn, k) {
    let left = ms, stop = null;
    const tick = () => { left -= front() ? 1000 : 250; if (left > 0) { stop = clock(1000, tick); return; } stop = null; if (k) say(k); fn(); };
    stop = clock(1000, tick);
    return () => { left = Infinity; if (stop) stop(); };
  }
  function video(p, k, instead) {
    return new Promise((ok, no) => {
      const stop = inFront(90000, () => { try { ok(given(instead)); } catch (e) { no(e); } }, k || 'video');
      Promise.resolve(p).then((v) => { stop(); ok(v); }, (e) => { stop(); no(e); });
    });
  }
  function file(src, ms, k) {
    const s = doc().createElement('script');
    s.async = true;
    return wait(new Promise((ok, no) => { s.onload = () => { s.remove(); ok(s); }; s.onerror = () => { s.remove(); no(new Error('no ' + src)); }; s.src = src; doc().head.appendChild(s); }),
      ms || 12000, () => { s.remove(); throw new Error('late ' + src); }, k || 'file');
  }
  function image(src, ms, k) {
    const im = new root.Image();
    return wait(new Promise((ok) => { im.onload = () => ok(im.naturalWidth === 0 ? null : im); im.onerror = () => ok(null); im.src = src; }), ms || 10000, null, k || 'image');
  }
  // the page's own way, while everything waits: the picture as text, and the text as a file
  function byHand(c, type, q) {
    let m = null;
    try { m = /^data:([^;,]+);base64,(.+)$/.exec(c.toDataURL(type, q)); } catch (e) { if (root.console && root.console.warn) root.console.warn('blob', e); }   // it holds a picture that may not be read
    return m ? new root.Blob([Uint8Array.from(root.atob(m[2]), (x) => x.codePointAt(0))], { type: m[1] }) : null;   // «data:,»: too large, or lost
  }
  function smaller(c, k) {
    const d = doc().createElement('canvas');
    d.width = Math.max(1, Math.round(c.width * k)); d.height = Math.max(1, Math.round(c.height * k));
    const g = d.getContext('2d');
    if (g) { g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, d.width, d.height); }
    return d;
  }
  function byLess(c, type, q, o) {
    const d = smaller(c, 0.75), n = byHand(d, type, q);
    d.width = d.height = 1;
    if (n) o.k = 0.75;
    return n;
  }
  function blob(c, type, q, o) {
    const t = type || 'image/png';
    if (o) o.k = 1;
    return wait(new Promise((ok) => { c.toBlob(ok, t, q); }).catch(() => null), 2500, null, 'blob').then((b) => {
      const g = c.getContext ? c.getContext('2d') : null;
      if (g && g.isContextLost && g.isContextLost()) return null;   // the phone has thrown away what was on it: a file of it would be a blank page
      const f = b || byHand(c, t, q);
      return f || !(o && o.less) ? f : byLess(c, t, q, o);
    });
  }
  const text64 = (b) => wait(new Promise((ok, no) => {
    const r = new root.FileReader();
    r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = () => no(r.error || new Error('unread')); r.readAsDataURL(b);
  }), 8000, () => { throw new Error('unread'); }, 'blob');
  function store(name, ver, up, k) {
    let q = null, gone = false;
    const p = new Promise((ok, no) => {
      q = root.indexedDB.open(name, ver);   // (a phone without it throws: a rejection)
      q.onupgradeneeded = (e) => up(q.result, e);
      q.onsuccess = () => {
        const db = q.result;
        if (gone) { db.close(); return; }   // too late: nobody is waiting, and an open one would block the next
        ok(db);
      };
      q.onerror = () => no(q.error || new Error('store'));
      q.onblocked = () => no(new Error('store blocked'));
    });
    return wait(p, 3000, () => { throw new Error('store late'); }, k || 'store').catch((e) => { gone = true; throw e; });
  }

  // ---- «this has its own clock»
  const own = new Set();
  function busy(k, ms) {
    const me = { k: String(k) };
    own.add(me);
    const stop = clock(Math.min(180000, ms > 0 ? ms : MOST), () => own.delete(me));
    return () => { own.delete(me); stop(); };
  }
  return { after, anim, wait, clock, inFront, lock, share, video, file, image, blob, text64, store, busy, say, calm: () => !own.size, doing: () => [...own].map((x) => x.k) };
});
