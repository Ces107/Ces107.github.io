// The learning, away from the picture: it tries many ways of walking in workers and keeps what works. Where workers are not
// allowed, work(ms) does a little of it in each picture. pause() stops everything and again() goes on with the same round.
function makeTeacher(SimLib, L, hints) {
  'use strict';
  const COUNT = Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 2) - 2)), near = (v) => Math.round(v * 1e5) / 1e5;
  const CODE = 'const L=(' + SimLib.toString() + ')();onmessage=(e)=>{const d=e.data;if(d.t==="exam")postMessage({t:"exam",job:d.job,ix:d.ix,F:d.X.map((x)=>L.exam(d.body,x,d.style,d.g,d.secs))});else postMessage(Object.assign({t:"check",job:d.job},L.ready(d.body,d.th,d.style)));};';
  // open: what this round has asked and nobody has answered yet
  let ws = [], url = '', dead = '', S = null, body = null, style = null, busy = false, job = 0, X = null, F = null, open = [], told = null, queue = [], run = null;
  // 1.9.0 L6: a worker that never answers is a broken one (no round takes this long, not even on a weak phone)
  let deaf = null;
  function watch() {
    if (deaf) { deaf(); deaf = null; }
    if (busy && ws.length && globalThis.TzEnds) { deaf = globalThis.TzEnds.clock(30000, () => { deaf = null; broken(); }, 'giant'); }
  }
  function broken() {   // from now on work() does it, from where it was
    if (dead) { return; }
    dead = 'a worker broke'; pause(); again();
  }
  function hire() {
    if (dead || ws.length) { return; }
    try {
      url = url || URL.createObjectURL(new Blob([CODE], { type: 'text/javascript' }));
      // waits: watch() above: 30 s without an answer and work() does it
      for (let i = 0; i < COUNT; i++) { const w = new Worker(url); w.onmessage = (e) => got(e.data); w.onerror = broken; ws.push(w); }
    } catch (e) { dead = 'no workers: ' + e; fire(); }   // no workers on this phone: work() does it
  }
  const fire = () => { for (const w of ws) { w.terminate(); } ws = []; };
  const give = (m, i) => { if (ws.length) { ws[i % ws.length].postMessage(m); } else { queue.push(m); } };
  const ask = (list) => { open = list; list.forEach(give); watch(); };
  function got(d) {
    if (!busy || d.job !== job) { return; }
    if (d.t === 'exam') {
      d.ix.forEach((k, i) => { F[k] = d.F[i]; });
      open = open.filter((m) => m.ix[0] !== d.ix[0]);
      if (!open.length) { S.tell(X, F); ask([{ t: 'check', job, body, th: S.m, style }]); } else { watch(); }
      return;
    }
    busy = false; open = []; api.gens++; watch();
    if (d.k >= api.goodK - 0.02) { api.good = [...S.m]; api.goodK = d.k; }
    if (told) { told(d); }
  }
  function* doing(m) {
    if (m.t === 'exam') { const out = []; for (const x of m.X) { out.push(yield* L.examG(m.body, x, m.style, m.g, m.secs)); } return { t: 'exam', job: m.job, ix: m.ix, F: out }; }
    return { t: 'check', job: m.job, ...(yield* L.readyG(m.body, m.th, m.style)) };
  }
  function pause() { fire(); queue = []; run = null; watch(); }
  function again() { if (busy && open.length && !ws.length && !queue.length && !run) { hire(); open.forEach(give); watch(); } }
  function stop() { job++; busy = false; open = []; pause(); }
  const api = {
    gens: 0, good: null, goodK: 0, limit: 45,
    get busy() { return busy; }, get S() { return S; }, stop, pause, again,
    start(b, brain) {
      stop(); body = b; S = new L.Search(brain ? brain.m : L.clumsy(), { pop: 12 });
      const old = brain || {};
      if (old.C) { S.C = [...old.C]; S.s = old.s; S.secs = old.secs; S.gen = old.gen; }
      api.good = [...(old.good || S.m)]; api.goodK = old.goodK || 0; api.gens = old.gen || 0; api.limit = old.limit || 45;
    },
    setBody(b) { stop(); body = b; api.goodK *= 0.5; api.limit = Math.max(api.limit, (S ? S.gen : 0) + 20); },
    gen(how, cb) {   // one round of tries, then the best is examined
      if (busy || !S || S.gen > api.limit) { return false; }
      hire(); busy = true; job++; style = how; told = cb; X = S.ask(); F = new Array(X.length).fill(0);
      if (S.gen > 1 && S.gen < 5 && api.goodK < 0.8) { hints.slice(0, 2).forEach((h, i) => { X[X.length - 1 - i] = L.clampT([...h]); }); }   // walks of another body, tried like any other
      const k = Math.max(1, ws.length), list = [];
      for (let i = 0; i < k; i++) {
        const ix = X.map((_, j) => j).filter((j) => j % k === i);
        if (ix.length) { list.push({ t: 'exam', job, ix, X: ix.map((j) => X[j]), body, style, g: S.gen, secs: S.secs }); }
      }
      ask(list);
      return true;
    },
    work(ms) {
      if (!run && !queue.length) { return; }
      const end = performance.now() + ms;
      do {
        if (!run) { const m = queue.shift(); if (!m) { return; } run = doing(m); }
        const r = run.next(); if (r.done) { run = null; got(r.value); }
      } while (performance.now() < end);
    },
    brain() { return S && { good: api.good.map(near), goodK: near(api.goodK), m: S.m.map(near), C: S.C.map(near), s: near(S.s), secs: S.secs, gen: S.gen, limit: api.limit }; },
    free() { stop(); if (url) { URL.revokeObjectURL(url); } url = ''; dead = 'freed'; S = null; },
  };
  return api;
}
if (typeof module !== 'undefined') { module.exports = makeTeacher; }
