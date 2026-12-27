// @ts-check
/* gamekit language (0.10.3 I18N): the one place that decides es / en. Platform layer, no game code.
 * Default = the device language (navigator.language: the Android WebView follows the phone's language): Spanish for es-*,
 * English for everything else. The player may choose in Ajustes (shell/lang-ui.js): the choice lives under one
 * localStorage key, outside the save, because it must be known before the save exists. When the choice differs from the
 * device, navigator.language / languages answer with the choice, so every reader of the browser language (shell,
 * platform, push, notify, pets, bosses, adapt-ui) follows without a change of its own. Without a choice nothing is
 * touched. A game that pins its language (Atascazo, Hilvana) passes opts.lang and never offers the row.
 * GamekitLang: get() -> 'es' | 'en' in use, device() -> the device's, chosen() -> '' | 'es' | 'en' | 'pt', set(l) -> saved
 * ('' = back to the device). The texts are built once at start, so a change needs a restart (the row reloads).
 * 0.10.4 counts with units (never "1 días", "1 days", "1 partidas"), one rule for Spanish and English: the singular for exactly
 * 1 (and -1), the plural for everything else ("0 días", "1,5 días", "2 days", "1.000 jugadores": a number already formatted
 * for display is read as shown, so a thousand never passes for one). Every game and the shell use these two:
 *   GamekitLang.pl(n, one, many) -> one | many
 *   GamekitLang.fmt(text, vals)  -> text with each {key:one|many} replaced by the form vals[key] asks for, then each {key} by
 *                                   vals[key]: fmt('{n} {n:día|días}', { n: 1 }) = '1 día'; a form may hold {key}s of its own:
 *                                   fmt('{n:Tu próxima partida|Tus próximas {n} partidas}', { n: 3 }). A form has no other braces
 *                                   and no |. A key missing from vals stays as it is (a caller may fill it later).
 * 1.5.0 PT (Brazil / Portugal): Portuguese is a third language laid OVER Spanish, so nothing that knows only es / en changes.
 *   A pt-* device (or the Ajustes choice 'pt') reads Spanish everywhere (get() / device() answer 'es'; navigator.language
 *   answers 'es-<the device's region>' so the country stays BR / PT), and every table that passes through tx() / tr() reads
 *   Portuguese where a dictionary has the Spanish text: a string with no Portuguese yet stays Spanish, never blank or a key.
 *     code() / deviceCode() -> 'es' | 'en' | 'pt'   what the player reads / the device's own
 *     isPt()                -> true while Portuguese is in use
 *     addPt({ 'texto es': 'texto pt', ... })      dictionaries (game-blocks/src/lang/pt*.js), keyed by the exact Spanish, or a
 *                                                 function that returns one; kept unread until Portuguese is in use
 *     tr(es)                -> the Portuguese of that Spanish text (exact, then trimmed), else es itself
 *     tx(table)             -> the table itself (not Portuguese), or a cached deep copy with every string through tr()
 *                              (arrays and plain objects copied, functions wrapped so a returned string goes through tr())
 *     over(TX)              -> a module's { es, en } table whose es side reads through tx() from then on (one line per module)
 *     pick(es, en, pt?)     -> en for English; pt (or tr(es)) for Portuguese; es otherwise
 *     watch(win)            -> the safety net under tx / over: in Portuguese only, every text node, aria-label, placeholder,
 *                              title and alt of that window's page, and its canvas text, goes through tr() before it is painted
 *                              (one MutationObserver; same-origin iframes such as the city are followed when they load)
 *     use(l)                -> a page that knows its language (the city on the web, ?lang=pt) sets it without storing a choice
 *     keep(name) / names(j) -> what people typed (nicknames, team names) reads as it was typed: 'Luna' stays Luna, also inside
 *                              'Robot de Luna'. names(j) takes them from a server answer (meta/online.js). In the page the
 *                              net leaves alone what is marked translate="no" or sits in a name's own element (NAME_EL)
 *   A dictionary key with counts ('{n} {n:día|días}') also gives the finished texts ('{} día', '{} días'), and one with HTML
 *   also gives its pieces, so the net knows them once a module has filled them in.
 *   pl / fmt: Portuguese counts follow the same rule (1 = singular: "1 dia", "0 dias", "2 dias").
 */
(/** @param {any} root */ function (root) {
  'use strict';
  const KEY = 'gk.lang';
  const nav = root.navigator || null;
  let raw = '';
  try { raw = String((nav && nav.language) || ''); } catch (e) { /* node */ }
  const rawEs = /^es/i.test(raw);
  let devCode = 'en';
  if (rawEs) devCode = 'es';
  else if (/^pt/i.test(raw)) devCode = 'pt';
  const device = devCode === 'en' ? 'en' : 'es';   // 1.5.0 PT: a Portuguese device reads Spanish wherever there is no Portuguese
  const region = (raw.split(/[-_]/)[1] || '').replace(/[^A-Za-z]/g, '').slice(0, 2).toUpperCase();

  function chosen() {
    try { const v = root.localStorage.getItem(KEY); return v === 'es' || v === 'en' || v === 'pt' ? v : ''; } catch (e) { return ''; }
  }
  function set(l) {
    try { if (l === 'es' || l === 'en' || l === 'pt') root.localStorage.setItem(KEY, l); else root.localStorage.removeItem(KEY); } catch (e) { return ''; }
    return chosen();
  }
  let forced = '';
  function code() { return forced || chosen() || devCode; }
  function get() { return code() === 'en' ? 'en' : 'es'; }
  // a number, or the number as shown ("1", "+1", "1.000", "1,5"): only a plain 1 is singular ("1.000" is a thousand, not one)
  function pl(n, one, many) { return (typeof n === 'number' ? Math.abs(n) === 1 : /^\s*[+-]?1\s*$/.test(String(n))) ? one : many; }
  const GROUP = /\{(\w+):((?:[^{}|]|\{\w+\})*)\|((?:[^{}|]|\{\w+\})*)\}/g;   // {n:día|días}
  function fmt(text, vals) {
    const v = vals || {}, has = function (k) { return Object.prototype.hasOwnProperty.call(v, k); };
    return tr(String(text == null ? '' : text))   // 1.5.0 PT: a template read straight from an { es, en } table
      .replace(GROUP, function (all, k, one, many) { return has(k) ? pl(v[k], one, many) : all; })
      .replace(/\{(\w+)\}/g, function (all, k) { return has(k) ? String(v[k]) : all; });
  }

  // ---- 1.5.0 PT: the Portuguese layer over Spanish ----
  const PT = Object.create(null);
  let ptOn = null, ver = 0;   // ptOn: decided on first use; ver: grows with each dictionary (a copy made before it is made again)
  function isPt() {
    if (ptOn === null) { ptOn = code() === 'pt'; }
    return ptOn;
  }
  // a key with {} holes is a pattern for text built with + ('Llevas {} días seguidos.' -> 'Há {} dias seguidos.'): each
  // hole takes any text, which goes through tr() itself ('Manzana 12' -> 'Quarteirão 12'); the value says {} (in order) or
  // {1}..{9}. The longest patterns are tried first; results are cached (the same toast / label every frame costs one lookup)
  const TPL_ANY = [], TPL_BY = new Map();   // TPL_BY: one whole word of the pattern -> its patterns; TPL_ANY: the ones with none
  const PT_OUT = new Set();   // the Portuguese sides: a piece already translated
  let memo = new Map();
  const tplSeen = new Set();
  const late = [];   // dictionaries given while Portuguese is not in use: read only if it ever is (es / en players pay nothing)
  const reEsc = function (s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); };
  const NBSP = /\u00a0/g;
  const TAG = /<[^<>]+>/;
  const letters = function (s) { return (s.match(/[A-Za-zÀ-ÿ]/g) || []).length; };
  function addTpl(k, v) {
    const parts = k.split('{}'), fixed = parts.join('');
    if (fixed.replace(/\s/g, '').length < 3 || tplSeen.has(k)) return false;   // '{} de {}' would match everything
    tplSeen.add(k);
    // key: the longest fixed piece, looked for before the regex runs (a miss costs one includes()); re is made on first use
    const t = { parts: parts, re: null, out: v, w: fixed.length, key: parts.reduce(function (a, b) { return b.length > a.length ? b : a; }, '') };
    const w = anchor(parts), l = w ? TPL_BY.get(w) : TPL_ANY;
    if (l) l.push(t); else TPL_BY.set(w, [t]);
    return true;
  }
  // the longest word every match must hold whole: not one that touches a hole ('le falta{} ' also matches 'le faltan ')
  const WORD = /[0-9A-Za-z\u00c0-\u00ff]+/g;
  function anchor(parts) {
    let best = '';
    parts.forEach(function (p, i) {
      p.replace(WORD, function (w, at) {
        const open = (at === 0 && i > 0) || (at + w.length === p.length && i < parts.length - 1);
        if (!open && w.length > best.length) best = w;
        return w;
      });
    });
    return best;
  }
  // '{n} {n:día|días}' -> '{} día' and '{} días' (each count takes its two forms); {name} holes become {} in the order of the Spanish
  function forms(k, v) {
    const keys = [], seenK = {};
    k.replace(/\{(\w+):/g, function (all, x) { if (!seenK[x]) { seenK[x] = 1; keys.push(x); } return all; });
    if (keys.length > 4) return [];
    const out = [];
    for (let bits = 0; bits < 1 << keys.length; bits++) {
      const one = function (t) {
        return t.replace(GROUP, function (all, x, a, b) {
          const i = keys.indexOf(x);
          if (i < 0) return all;
          return (bits >> i) & 1 ? b : a;
        });
      };
      const at = {}, order = [];
      const kk = one(k).replace(/\{(\w+)\}/g, function (all, x) {
        order.push(x);
        if (!at[x]) at[x] = order.length;
        return '{}';
      });
      let ok = order.length < 10 && !/\{\w/.test(kk);
      const vv = one(v).replace(/\{(\w+)\}/g, function (all, x) {
        if (!at[x]) ok = false;
        return '{' + at[x] + '}';
      });
      if (ok) out.push([kk, vv]);
    }
    return out;
  }
  function addForm(k, v) {
    if (k.includes('{}')) {
      if (letters(k) > 2) addTpl(k, v);
    } else if (PT[k] === undefined) PT[k] = v;
  }
  function addPiece(p, q) {
    const fresh = p && q && letters(p) > 2 && PT[p] === undefined;
    if (fresh && p.includes('{')) addOne(p, q);
    else if (fresh) PT[p] = q;
  }
  function addOne(k, v) {
    if (/\{\w/.test(k)) forms(k, v).forEach(function (f) { addForm(f[0], f[1]); });
    const a = k.split(TAG), b = v.split(TAG);
    if (a.length > 1 && a.length === b.length) a.forEach(function (x, i) { addPiece(x.trim(), b[i].trim()); });
  }
  function addPt(dict) {
    if (!isPt()) { late.push(dict); return 0; }
    if (typeof dict === 'function') dict = dict();   // a dictionary worth building only when it is used
    if (!dict || typeof dict !== 'object') return 0;
    let n = 0;
    const more = [];
    Object.keys(dict).forEach(function (k) {
      const v = dict[k];
      if (typeof v !== 'string' || !v) return;
      k = k.replace(NBSP, ' ');   // «{n}&nbsp;veces» in a table and '{n} veces' in the dictionary are one text
      if (k.includes('{}')) { if (addTpl(k, v)) n++; } else { PT[k] = v; PT_OUT.add(v); n++; if (/\{\w|</.test(k)) more.push(k); }
    });
    more.forEach(function (k) { addOne(k, PT[k]); });   // the finished texts
    if (n) { ver++; memo = new Map(); }
    return n;
  }
  function fill(t, m, depth) {
    let i = 0;
    return t.out.replace(/\{(\d?)\}/g, function (all, d) {
      const c = m[d ? +d : ++i];
      return c == null ? all : trAt(c, depth + 1);
    });
  }
  // a short pattern ('{} manzanas') that would leave a whole Spanish phrase in its hole ('cuando defiende tus') is no match:
  // a line reads in one language
  function words(s) { return (s.match(/(^|\s)[a-zà-ÿ]+(?=\s|$)/g) || []).length; }   // lower-case ones: names do not count
  function halfway(m, depth) {
    for (let i = 1; i < m.length; i++) if (words(m[i]) > 2 && !isPtText(m[i]) && trAt(m[i], depth + 1) === m[i]) return true;
    return false;
  }
  // the patterns that share their word with this text, the longest first
  function near(s) {
    const out = [], had = new Set(), take = function (t) { if (t.w < s.length && s.includes(t.key)) out.push(t); };
    TPL_ANY.forEach(take);
    (s.match(WORD) || []).forEach(function (w) {
      const l = had.has(w) ? null : TPL_BY.get(w);
      had.add(w);
      if (l) l.forEach(take);
    });
    return out.sort(function (a, b) { return b.w - a.w; });
  }
  function byTpl(s, depth) {
    for (const t of near(s)) {
      if (!t.re) t.re = new RegExp('^' + t.parts.map(reEsc).join('([\\s\\S]+?)') + '$');
      const m = t.re.exec(s);
      if (m && !(t.w < 14 && halfway(m, depth))) return fill(t, m, depth);
    }
    return null;
  }
  const PT_WORDS = new Set(['um', 'uma', 'você', 'seu', 'sua', 'seus', 'suas', 'com', 'em', 'do', 'dos', 'das', 'ao']);   // none is Spanish
  function isPtText(t) { return /[ãõç]/.test(t) || t.split(' ').some(function (w) { return PT_WORDS.has(w); }); }   // a piece translated already
  // «Rayo: Limpia la fila», «Mural · El Huerto»: two known texts joined by a separator, each one by itself. A piece that is a
  // whole phrase with no Portuguese keeps the line in Spanish
  function joined(s, depth) {
    const p = s.split(/( · |: |\. |º | \+ | (?=\d+\/\d+$))/);
    if (p.length < 3 || p.length > 9) return null;
    let hit = false;
    for (let i = 0; i < p.length; i += 2) {
      const t = trAt(p[i], depth + 1);
      if (t !== p[i]) { p[i] = t; hit = true; } else if (PT_OUT.has(t)) hit = true; else if (words(t) > 2 && !isPtText(t)) return null;
    }
    return hit ? p.join('') : null;
  }
  // «NIVEL» (a toUpperCase() of a known text): the known text's Portuguese, in capitals too
  function capitals(s) {
    if (s.length < 4 || s !== s.toUpperCase()) return null;
    const hit = PT[s[0] + s.slice(1).toLowerCase()];
    return hit === undefined ? null : hit.toUpperCase();
  }
  // what is known without any work: a name (inside a sentence), an exact entry, a text met before; null = not known
  function known(s, depth) {
    if (depth && NAMES.has(s)) return s;
    const hit = PT[s];
    if (hit !== undefined) return hit;
    if (depth === 0 && memo.has(s)) return memo.get(s);
    return PT_OUT.has(s) ? s : null;
  }
  // «+1 Deshacer»: a count before a known text
  function counted(s) {
    const m = /^([+×-]?\d+ )(.+)$/.exec(s), hit = m ? PT[m[2]] : undefined;
    return hit === undefined ? null : m[1] + hit;
  }
  function trAt(s, depth) {
    if (s.includes('\u00a0') && PT[s] === undefined) s = s.replace(NBSP, ' ');
    const hit = known(s, depth);
    if (hit !== null) return hit;
    const t = s.trim();
    if (!t) return s;
    if (t !== s) { const at = s.indexOf(t); return s.slice(0, at) + trAt(t, depth) + s.slice(at + t.length); }
    if (depth > 3 || !/[A-Za-zÀ-ÿ]{2}/.test(s)) return s;
    let r = byTpl(s, depth);
    if (r === null) r = joined(s, depth);
    if (r === null) r = capitals(s) || counted(s);
    const out = r === null ? s : r;
    if (memo.size > 4000) memo = new Map();
    if (depth === 0) { memo.set(s, out); if (!memo.has(out)) memo.set(out, out); }   // the net meets the result again: done already
    return out;
  }
  // ---- names people typed ----
  const NAMES = new Set();   // only the ones a dictionary would change ('Luna' -> 'Lua'): a few, so the rest costs nothing
  function keep(n) {
    if (typeof n !== 'string' || !n || !isPt() || NAMES.has(n) || NAMES.size > 2000) return;
    if (trAt(n, 1) !== n) { NAMES.add(n); memo = new Map(); }
  }
  const NAME_KEY = { nick: 1, nickname: 1, by: 1, helper: 1 }, PERSON = ['pk', 'members', 'emblem', 'wins', 'cos', 'rank'];
  function namesIn(o, depth) {
    if (!o || typeof o !== 'object' || depth > 7) return;
    if (Array.isArray(o)) { o.forEach(function (x) { namesIn(x, depth + 1); }); return; }
    Object.keys(o).forEach(function (k) {
      const v = o[k];
      if (typeof v !== 'string') namesIn(v, depth + 1);
      else if (NAME_KEY[k] || (k === 'name' && PERSON.some(function (p) { return o[p] !== undefined; }))) keep(v);
    });
  }
  // names(answer): every nickname and team name of a server answer (the answer itself comes back)
  function names(j) {
    if (isPt()) { try { namesIn(j, 0); } catch (e) { /* the answer is not touched */ } }
    return j;
  }
  function tr(s) {
    if (typeof s !== 'string' || !s || !isPt()) return s;
    try { return trAt(s, 0); } catch (e) { return s; }
  }
  const seen = typeof WeakMap === 'function' ? new WeakMap() : null;
  function plain(o) { const p = Object.getPrototypeOf(o); return Array.isArray(o) || p === Object.prototype || p === null; }
  function wrap(f) { return function () { const r = f.apply(this, arguments); return typeof r === 'string' ? tr(r) : r; }; }
  function deep(o, depth) {
    if (typeof o === 'string') return tr(o);
    if (typeof o === 'function') return wrap(o);
    if (!o || typeof o !== 'object' || depth > 8 || !plain(o)) return o;
    const was = seen && seen.get(o);
    if (was && was.v === ver) return was.out;
    if (was) keepWrites(o, was);
    const out = Array.isArray(o) ? [] : {};
    const now = { v: ver, out: out, was: {} };
    if (seen) seen.set(o, now);
    Object.keys(o).forEach(function (k) { out[k] = now.was[k] = deep(o[k], depth + 1); });
    return out;
  }
  // a module that adds to its table after over() («TX.es.slots.mu = 'Música'») wrote on the copy: a dictionary that loads later
  // makes a new copy, so what was written goes back to the source first
  function keepWrites(o, old) {
    Object.keys(old.out).forEach(function (k) { if (old.out[k] !== old.was[k]) o[k] = old.out[k]; });
  }
  function tx(table) {
    if (!table || typeof table !== 'object' || !isPt()) return table;
    try { return deep(table, 0); } catch (e) { return table; }
  }
  // over(TX): a module's { es, en } table answers TX.es in Portuguese from now on (a getter over tx(): whatever way the
  // module reads it, TX[lang], TX.es or T === TX.es, it gets the same translated copy). Nothing happens unless Portuguese is in use
  function over(table) {
    if (!table || typeof table !== 'object' || !table.es || typeof table.es !== 'object' || !isPt()) return table;
    try {
      let orig = table.es;
      Object.defineProperty(table, 'es', { configurable: true, enumerable: true,
        get: function () { return tx(orig); }, set: function (v) { orig = v; } });
    } catch (e) { /* a frozen table stays Spanish */ }
    return table;
  }
  function pick(es, en, pt) {
    const c = code();
    if (c === 'en') return en;
    if (c === 'pt') return typeof pt === 'string' && pt ? pt : tr(es);
    return es;
  }

  // ---- the net: what reaches the page without passing through tx / over / T (texts joined with +, static HTML, canvas) ----
  const ATTR = ['aria-label', 'placeholder', 'title', 'alt'];
  const RAW = /^(SCRIPT|STYLE|TEXTAREA|NOSCRIPT)$/;
  // where a player's or a team's name is written (the texts beside it come translated from their tables)
  const NAME_EL = '[translate="no"], .notranslate, .gk-cnm, .gk-cpl, .gk-nmt, .gk-nm, .gk-pnm, .gk-ptm-nm, .gk-psh-tn, .gk-trhdr-n, .gk-trri > b, .gk-trrk > em, .gk-rt-who > b, .gk-profchip b, ' +
    '.wo-head > h2, .wo-rank > span, .tm-head > h2, .tm-list li > span, .mo-top b';
  function isName(el) { return !!(el && el.closest && el.closest(NAME_EL)); }
  function netText(n) {
    const p = n.parentNode;
    if (p && RAW.test(p.nodeName)) return;
    const s = n.nodeValue, t = tr(s);
    if (t !== s && !isName(p)) n.nodeValue = t;
  }
  function netAttr(el, k) {
    const s = el.getAttribute(k);
    if (!s) return;
    const t = tr(s);
    if (t !== s) el.setAttribute(k, t);
  }
  function netFrame(f) {
    const go = function () { try { if (f.contentWindow && f.contentWindow.document) watch(f.contentWindow); } catch (e) { /* another origin (an ad): not ours */ } };
    f.addEventListener('load', go);
    go();
  }
  function netEl(el) {
    for (const k of ATTR) netAttr(el, k);
    if (el.nodeName === 'IFRAME') netFrame(el);
  }
  function netTree(n, doc) {
    if (n.nodeType === 3) { netText(n); return; }
    if (n.nodeType !== 1 || RAW.test(n.nodeName)) return;
    netEl(n);
    const w = doc.createTreeWalker(n, 5);   // elements + text
    while (w.nextNode()) { if (w.currentNode.nodeType === 3) netText(w.currentNode); else netEl(w.currentNode); }
  }
  function netCanvas(win) {
    const C = win.CanvasRenderingContext2D, proto = C && C.prototype;
    if (!proto) return;
    ['fillText', 'strokeText', 'measureText'].forEach(function (m) {
      const f = proto[m];
      if (typeof f !== 'function') return;
      proto[m] = function (s) {
        if (typeof s === 'string' && s.length > 1 && !NAMES.has(s)) { const t = tr(s); if (t !== s) arguments[0] = t; }
        return f.apply(this, arguments);
      };
    });
  }
  function watch(win) {
    if (!isPt() || !win || !win.document || !win.MutationObserver) return false;
    const doc = win.document;
    if (!doc.documentElement || doc.gkPtNet) return !!doc.gkPtNet;
    doc.gkPtNet = true;
    try {
      const mo = new win.MutationObserver(function (list) {
        for (const r of list) {
          if (r.type === 'characterData') netText(r.target);
          else if (r.type === 'attributes') netAttr(r.target, r.attributeName);
          else r.addedNodes.forEach(function (n) { netTree(n, doc); });
        }
        mo.takeRecords();   // our own writes
      });
      mo.observe(doc.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTR });
      netTree(doc.documentElement, doc);
      mo.takeRecords();
      netCanvas(win);
    } catch (e) {
      doc.gkPtNet = false;   // the page stays as the tables give it
      if (root.console) root.console.warn('gamekit lang: ' + e);
    }
    return doc.gkPtNet;
  }
  function use(l) {
    if (l !== 'es' && l !== 'en' && l !== 'pt') return code();
    forced = l; ptOn = null; memo = new Map();
    if (isPt()) { late.splice(0).forEach(addPt); watch(root); }
    return code();
  }

  const Lang = { get: get, device: function () { return device; }, chosen: chosen, set: set, KEY: KEY, pl: pl, fmt: fmt,
    code: code, deviceCode: function () { return devCode; }, isPt: isPt, addPt: addPt, tr: tr, tx: tx, over: over, pick: pick, PT: PT,
    watch: watch, use: use, keep: keep, names: names };
  // what every reader of navigator.language must see (they only know "es-* = Spanish, else English"): the language in
  // use, Portuguese read as Spanish. A Portuguese phone keeps its region ('es-BR': the country stays BR). '' = untouched
  function navWant() {
    const base = get();
    if (base === 'en') return rawEs ? 'en-US' : '';
    if (rawEs) return '';
    if (devCode !== 'pt') return 'es-ES';
    return region ? 'es-' + region : 'es';
  }
  function follow() {
    const want = navWant();
    if (!want || !nav) return;
    try {
      Object.defineProperty(nav, 'language', { get: function () { return want; }, configurable: true });
      Object.defineProperty(nav, 'languages', { get: function () { return [want]; }, configurable: true });
    } catch (e) { /* a browser that seals navigator keeps the device language */ }
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = Lang;
  else {
    root.GamekitLang = Lang;
    (root.GK_PT || []).splice(0).forEach(function (f) { f.call(root); });   // 1.9.0 L10 I1: the words of words-pt.js, read before this file and only in Portuguese (build.py)
    follow();
    watch(root);
  }
})(this);
