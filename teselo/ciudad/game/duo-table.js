/* Teselo 1.9.0 L9 F2 «two phones, one street»: the thread between the two phones, and the game that both keep whole. No page (duo.js draws it).
 *   TzDuoTable.thread({ url, id, key, WS, on(m), state(s, code) }) -> T     the socket of gamekit-api app/duo.py, which comes back by itself
 *     T.say(m)  T.now() = the room's clock in ms, the same in both phones  T.lag = ms a message takes to get there, T.slow = that of the slower phone  T.seat, T.id, T.key, T.until  T.wake()  T.close(bye)
 *     state: 'on' | 'off' (it is trying) | 'over' (code: why it will not try again: WHY)
 *   TzDuoTable.table({ side, now, say, tell }) -> B     what the two know of the game
 *     B.start(b, hq, seed)      a new game for both (the host only)      B.game  the game (TzDuoRules), or null before the first
 *     B.hear(m)                 what arrives from the other one and from the room       B.view()  the object of the board's painter
 *     B.pass(i)                 over the edge      B.stay()  the other does not come back: half of what was left, for one
 *     tell(kind, x): 'game' a new one · 'mine' / 'theirs' (res: a clear, x.i r c) · 'sent' / 'came' (a piece) · 'sync' the game has been put right · 'away' · 'back' · 'left' (for good)
 *                    · 'again' · 'face' · 'look' · 'old' (the other has another version of the rules) · 'end' ('won' | 'lost', once, when both know it)
 * NOBODY IS RIGHT ALONE: each phone sends its own plays with their number. A number that is missing, or a phone that comes back, and both send all they
 * know ('state'): the longer log of each side stays. Two logs that contradict each other (it takes a changed program): the host's stay. */
(function (root, make) {
  const D = make(typeof module === 'object' && module.exports ? require('./duo-rules.js') : root.TzDuoRules, root);
  if (typeof module === 'object' && module.exports) module.exports = D; else root.TzDuoTable = D;
})(typeof window !== 'undefined' ? window : globalThis, function (R, root) {
  'use strict';
  const WHY = { 4003: 'off', 4004: 'gone', 4009: 'full', 4010: 'other', 4013: 'busy', 4022: 'bad' };   // the rest (a restart, no network, silence): again
  const BEAT = 5000, OPEN_MS = 9000, FIRST = 5, WAITS = [300, 800, 1500, 2500, 3500];
  const median = (l) => { const s = [...l].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };

  // ================ the thread ================
  function thread(o) {
    const WS = o.WS || root.WebSocket, clock = o.clock || (() => root.performance.now()), later = o.later || ((f, ms) => root.setTimeout(f, ms)), never = o.never || ((t) => root.clearTimeout(t));
    const T = { id: o.id || '', key: o.key || '', seat: -1, until: 0, lag: 0, slow: 0, on: false };
    let ws = null, turn = 0, tries = 0, timer = 0, beat = 0, deaf = 0, over = false, off = 0, samples = [], sent = new Map(), n = 0, slow = 0;
    const tell = (s, code) => { T.on = s === 'on'; o.state(s, code || ''); };
    function drop() { never(beat); never(deaf); turn++; const w = ws; ws = null; if (w) { try { w.close(); } catch (e) { /* it was closed */ } } }
    function end(code) { if (over) return; over = true; never(timer); drop(); tell('over', code); }
    function lost(code) {
      if (over) return;
      drop();
      if (WHY[code]) { end(WHY[code]); return; }
      if (code === 4029 && ++slow > 3) { end('busy'); return; }
      tell('off');
      never(timer);
      timer = later(connect, WAITS[Math.min(tries++, WAITS.length - 1)] * (code === 4029 ? 4 : 1));
    }
    function ping() {
      if (!ws) return;
      const i = ++n;
      sent.set(i, clock());
      if (sent.size > 12) sent.delete(sent.keys().next().value);
      say({ t: 'time', i, l: Math.min(9999, Math.round(T.lag)) });
      never(beat);
      beat = later(ping, i < FIRST ? 250 : BEAT);
    }
    // what has not answered for three beats is not there, whatever the phone believes
    function alive() { never(deaf); deaf = later(() => lost(0), BEAT * 3); }
    function heard(m) {
      if (m.t === 'room') {
        if (!/^[2-9A-HJKMNP-Z]{10}$/.test(m.id) || (m.seat !== 0 && m.seat !== 1)) return;
        Object.assign(T, { id: m.id, key: String(m.key || ''), seat: m.seat, until: Number(m.until) || 0 });
        off = m.w - clock(); samples = []; n = 0; sent = new Map(); tries = 0;
        tell('on');
        ping();
      } else if (m.t === 'time') {
        const at = sent.get(m.i), t = clock();
        if (at === undefined) return;
        sent.delete(m.i);
        samples = [...samples, { lag: (t - at) / 2, off: m.w + (t - at) / 2 - t }].slice(-FIRST);
        T.lag = median(samples.map((x) => x.lag)); off = median(samples.map((x) => x.off)); T.slow = Math.max(T.lag, Number(m.l) || 0);
        return;
      }
      o.on(m);
    }
    function connect() {
      if (over) return;
      drop();
      const mine = turn, url = o.url + '/v1/duo/' + (T.id || 'new') + (T.key ? '?k=' + T.key : '');
      try { ws = new WS(url); } catch (e) { lost(0); return; }
      deaf = later(() => { if (mine === turn) lost(0); }, OPEN_MS);
      ws.onmessage = (e) => {
        if (mine !== turn) return;
        let m = null;
        try { m = JSON.parse(e.data); } catch (x) { m = null; }
        if (!m || typeof m.t !== 'string') return;
        alive(); heard(m);
      };
      ws.onclose = (e) => { if (mine === turn) lost(e && e.code); };
      ws.onerror = () => { /* onclose comes after it */ };
    }
    function say(m) { if (ws && ws.readyState === 1 && (T.on || m.t === 'time')) { try { ws.send(JSON.stringify(m)); return true; } catch (e) { return false; } } return false; }
    T.say = say;
    T.now = () => Math.max(0, clock() + off);
    // the page is in front again, or the phone has a network again: now, not when the next try was due
    T.wake = () => { if (over || (ws && T.on)) return; tries = 0; never(timer); connect(); };
    T.close = (bye) => { if (over) return; if (bye) say({ t: 'bye' }); over = true; never(timer); drop(); };
    T.start = connect;
    return T;
  }

  // ================ the game, kept by both ================
  const longer = (a, b) => { if (a.startsWith(b)) return a; return b.startsWith(a) ? b : null; };
  function table(o) {
    const me = o.side, ot = 1 - me, tell = o.tell;
    let G = null, known = 0, there = true, said = '', stuck = 0;
    const same = (s) => G && s.g === G.g && s.b === G.b && s.s === G.s && s.l === G.l && s.m === G.m;
    function state() { const [a, h] = G.logs(); return { t: 'state', v: R.V, g: G.g, b: G.b, l: G.l, m: G.m, s: G.s, a, h }; }
    const tellAll = () => { if (G) o.say(state()); };
    // the game is over for me when nothing that is still on its way can change it: the other has all my plays. Lost is not said
    // while the other is away: it may come back with the line that was missing
    function check() {
      if (!G) return;
      const e = G.ended();
      if (!e || said === e || said === 'won') return;
      if (e === 'lost' && !G.cut && (!there || known < G.sides[me].log.length)) return;
      said = e;
      o.say({ t: 'end', g: G.g, w: e === 'won' ? 1 : 0 });
      tell('end', e);
    }
    function take(x, how) { const cut = !!(G && G.cut); G = x; if (cut && !there) G.half(me); if (how === 'game') { said = ''; known = 0; } tell(how, G); check(); }
    function mine(res, i, r, c) { o.say({ t: 'move', n: res.n, p: i, r, c, w: res.w }); tell('mine', { ...res, i, r, c }); check(); }
    function play(m, op) {
      if (!G) { o.say({ t: 'again', g: 1 }); return; }
      const S = G.sides[ot], was = S.log.length;
      if (m.n < was) return;
      const res = m.n === was ? G.play(ot, op) : null;
      if (!res) { if (++stuck < 6) tellAll(); return; }   // one is missing, or it does not fit: both say all they know. Not for ever
      stuck = 0;
      o.say({ t: 'got', n: was + 1 });
      if (m.t === 'pass') tell('came', { ...res, i: m.p }); else tell('theirs', { ...res, i: m.p, r: m.r, c: m.c });
      check();
    }
    function catchUp(s) {
      if (s.v !== R.V) { tell('old', s.v < R.V ? 'them' : 'me'); return; }
      const its = { g: s.g, b: s.b, s: s.s, l: s.l, m: s.m };
      if (G && s.g < G.g) { tellAll(); return; }
      if (!same(s)) {
        if (G && s.g === G.g && me === 0) { tellAll(); return; }
        const x = R.load(its, s.a, s.h);
        if (x) { take(x, 'game'); known = 0; o.say({ t: 'got', n: x.sides[ot].log.length }); }
        return;
      }
      const [a, h] = G.logs(), A = longer(a, s.a), H = longer(h, s.h);
      if (A === null || H === null) {                             // they contradict each other
        if (me === 0) { if (++stuck < 6) tellAll(); return; }
        const x = R.load(its, s.a, s.h);
        if (x) take(x, 'sync');
        return;
      }
      known = (me === 0 ? s.a : s.h).length / 4;
      if (A !== a || H !== h) { const x = R.load(its, A, H); if (x) { stuck = 0; take(x, 'sync'); } }
      if (A !== s.a || H !== s.h) tellAll(); else o.say({ t: 'got', n: G.sides[ot].log.length });
      check();
    }
    const B = {
      get game() { return G; }, get there() { return there; }, get over() { return said; },
      start(b, hq, seed) { const x = R.make({ g: G ? Math.min(99, G.g + 1) : 1, b, s: seed >>> 0, ...R.cfg(b, hq) }); there = there || false; take(x, 'game'); tellAll(); },
      // a game kept by this phone from before (the page was closed): only when the other has none newer
      resume(s) { const x = s && s.v === R.V ? R.load({ g: s.g, b: s.b, s: s.s, l: s.l, m: s.m }, s.a, s.h) : null; if (x) take(x, 'game'); return !!x; },
      state: () => (G ? state() : null),
      view: () => G.view(me, { now: o.now, did: mine }),
      pass(i) {
        const r = G && G.pass(me, i, o.now());
        if (!r) return null;
        o.say({ t: 'pass', n: r.n, p: i, w: r.w });
        tell('sent', { ...r, i }); check();
        return r;
      },
      stay() { if (G && !there && !said) { G.half(me); tell('sync', G); check(); } },
      hear(m) {
        if (m.t === 'room' || m.t === 'in') {
          const is = m.t === 'in' || m.there;
          if (is && G && G.cut) G.whole();
          if (is !== there || m.t === 'in') { there = is; tell(is ? 'back' : 'away', false); }
          if (is) tellAll();
        } else if (m.t === 'out') { there = false; tell(m.bye ? 'left' : 'away', true); check(); }
        else if (m.t === 'move') play(m, R.code(m.p * 64 + m.r * 8 + m.c, m.w));
        else if (m.t === 'pass') play(m, R.code(256 + m.p, m.w));
        else if (m.t === 'got') { if (G) { known = Math.max(known, Math.min(m.n, G.sides[me].log.length)); check(); } }
        else if (m.t === 'state') catchUp(m);
        else if (m.t === 'again') tell('again', m.g);
        else if (m.t === 'face') tell('face', m.f);
        else if (m.t === 'look') tell('look', m.v);
      }
    };
    return B;
  }
  return { thread, table, WHY, median };
});
