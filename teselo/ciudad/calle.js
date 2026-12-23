// Teselo 1.9.0: the streets of the game on its web page, painted by the game's own files (game/ and app/ beside this one, products/tools/web_city.py).
//   WebCalle.blocks(host, list, at)   the blocks in a row that slides, each in its real place; list = [{ c: city, b: block, n: houses, f, d, r, who }]
//                                     -> Promise<the shown() of the row: { name(i) the street's name, at() the one on screen, on(fn) }>
// who = 'abba' (a block built by two): the houses standing and who raised each one.
(function () {
  'use strict';
  const FILES = ['app/houses.js', 'game/facades.js', 'game/roofs.js', 'game/shopfronts.js', 'game/street.js', 'game/street-scene.js'];
  window.TZ_MUNDO = 'app/';   // where the game's files find the cities from this page
  let ready = null;
  function script(src) {
    return new Promise((ok, no) => {
      const s = document.createElement('script');
      s.src = src; s.onload = ok; s.onerror = () => no(new Error('no ' + src));
      document.head.appendChild(s);
    });
  }
  function load() {
    if (!ready) ready = FILES.reduce((p, f) => p.then(() => script(f)), Promise.resolve()).then(shops);
    return ready;
  }
  let again = null;   // paints the row again: a picture has come
  function shops() {
    const S = window.TzStreet, Z = window.TzShops;
    if (!S || !Z) throw new Error('no street');
    S.add('shops', { paint(g, v, o) {
      if (!o.whole || !o.e) return;
      const at = v.shopAt || (v.shopAt = Z.spots(v.bs)), d = o.e.d || {};
      at.forEach((s, i) => { if (s && d[i]) Z.front(g, s, d[i], { im: Z.pic(d[i], () => { if (again) again(); }), sign: 10 }); });
    } });
    if (window.TzFacades && window.TzFacades.ready) window.TzFacades.ready(() => { if (again) again(); });
  }
  function canvas(w, h) {
    const c = document.createElement('canvas'), r = Math.min(3, window.devicePixelRatio || 1), g = c.getContext('2d');
    c.width = Math.round(w * r); c.height = Math.round(h * r); c.className = 'c-pic';
    g.setTransform(r, 0, 0, r, 0, 0);
    return { c, g };
  }
  function paint(box, x) {
    const S = window.TzStreet, Sc = window.TzScene, w = box.clientWidth, h = box.clientHeight;
    if (!w || !h) return;
    const f = Sc.frame(S.rules.view, x.g, w, h, 16, h - 16), hour = new Date().getHours(), back = canvas(w, h), mid = canvas(w, h), fore = canvas(w, h), two = x.e.who !== undefined;
    f.hour = hour; f.light = Sc.light({ at: Date.now(), hour });   // the hour of whoever looks
    Sc.ground(back.g, f, x.near); Sc.houses(back.g, f, x.near, false);
    x.draw = () => {
      const g = mid.g;
      g.clearRect(0, 0, w, h);
      Sc.over(g, f, (t, at) => { t.save(); t.translate(f.ox, f.oy); t.scale(f.k, f.k); S.rules.paint(t, f.v, two ? x.e.who.length : x.e.n, !two || x.e.who.length >= x.e.n, x.e, at, true); t.restore(); });
      if (window.TzRoofs && f.light && x.e.r) { g.save(); g.translate(f.ox, f.oy); g.scale(f.k, f.k); window.TzRoofs.lights(g, f.v, x.e, f.light.k, f.light.hour); g.restore(); }
    };
    x.draw();
    Sc.houses(fore.g, f, x.near, true);
    box.replaceChildren(back.c, mid.c, fore.c);
  }
  function blocks(host, list, at) {
    return load().then(() => {
      const S = window.TzStreet, row = document.createElement('div'), told = [];
      row.className = 'c-row';
      host.replaceChildren(row);
      const all = list.map((x) => { const box = document.createElement('div'); box.className = 'c-s'; row.append(box); return { box, name: '', e: { s: '', i: 0, l: 0, t: 1, f: {}, d: {}, out: 1, ...x } }; });
      const now = () => Math.max(0, Math.min(all.length - 1, Math.round(row.scrollLeft / Math.max(1, row.clientWidth))));
      const tell = () => { for (const fn of told) fn(now()); };
      let last = -1;
      row.addEventListener('scroll', () => { if (now() !== last) { last = now(); tell(); } }, { passive: true });
      row.scrollLeft = at * row.clientWidth;
      again = () => { for (const x of all) if (x.draw) x.draw(); };
      window.addEventListener('resize', () => { for (const x of all) if (x.g) paint(x.box, x); });
      const one = (x) => S.data(x.e.c).then((d) => {
        x.g = S.rules.shapes(d.C, x.e.b, x.e.n);
        if (!x.g) throw new Error('no block');
        x.near = window.TzScene.around(d.C, x.e.b, 190, d.G); x.name = d.names[x.e.b] || '';
        paint(x.box, x); tell();
      });
      const first = all[at] || all[0], rest = all.filter((x) => x !== first);
      return one(first).then(() => { rest.reduce((p, x) => p.then(() => one(x).catch(() => null)), Promise.resolve()); return { at: now, name: (i) => all[i].name, on: (fn) => { told.push(fn); fn(now()); } }; });
    });
  }
  window.WebCalle = { blocks };
})();
