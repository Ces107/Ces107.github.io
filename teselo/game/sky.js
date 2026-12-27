/* Teselo 1.9.0 L8 F2: fireworks by themselves, over whatever is on the screen (their painter: fireworks.js TzFire).
 *   window.TzSky(host, { ms: 12000, top, low: the band of px where they open, r: how large, every: ms between two, z, floor: px from the top where they fade away (nothing is
 *     painted under it), done() }) -> stop()
 * Soft light on a clear canvas that takes no touch: never a flash. It ends by its own clock, also with the page behind. With reduced motion: a still picture. */
(function (root) {
  'use strict';
  const doc = root.document;
  root.TzSky = function (host, o) {
    const Z = root.TzFire, x = o || {}, w = host ? host.clientWidth : 0, h = host ? Math.min(host.clientHeight, x.floor || 1e5) : 0;
    if (!Z || !w || !h) return () => {};
    const c = doc.createElement('canvas'), g = c.getContext('2d'), Q = root.GamekitQuality, weak = !!(Q && Q.body && Q.body() === 'light');
    if (!g) return () => {};
    const k = Math.min(root.devicePixelRatio || 1, weak ? 1 : 1.25, Math.sqrt(1300000 / (w * h))), t0 = root.performance.now(), ms = x.ms || 12000, hues = Object.keys(Z.PALE);
    const top = x.top || h * 0.1, low = x.low || h * 0.4, R = x.r || Math.min(150, w * 0.3), calm = !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches);
    c.width = Math.round(w * k); c.height = Math.round(h * k); g.setTransform(c.width / w, 0, 0, c.height / h, 0, 0);
    c.setAttribute('aria-hidden', 'true');
    c.style.cssText = 'position:absolute;inset:0;z-index:' + (x.z || 1)
      + ';width:100%;height:' + (x.floor ? h + 'px' : '100%') + ';pointer-events:none' + (x.floor ? ';-webkit-mask-image:linear-gradient(#000 82%,transparent);mask-image:linear-gradient(#000 82%,transparent)' : '');
    host.append(c);
    let l = [], n = 0, next = t0, raf = 0, shut = false, end = 0;
    const stop = () => { if (shut) { return; } shut = true; root.cancelAnimationFrame(raf); clearTimeout(end); c.width = c.height = 0; c.remove(); if (x.done) x.done(); };
    end = setTimeout(stop, calm ? Math.min(ms, 8000) : ms + 3800);
    const one = (t) => {
      const b = Z.shell(w * (0.12 + Z.rnd(n * 7 + 1) * 0.76), top + (low - top) * Z.rnd(n * 7 + 2), R * (0.7 + Z.rnd(n * 7 + 3) * 0.4), Z.KINDS[n % Z.KINDS.length], hues[(n * 5 + 1) % hues.length], n * 37 + 11, weak ? 0.4 : 0.7);
      b.y0 = x.floor ? Math.min(h, low + 110) : Math.max(low + 60, h * 0.55); b.t = t + Z.RISE * 1000; l.push(b); n++;
    };
    if (calm) { for (let i = 0; i < 4; i++) { one(0); Z.burst(g, l[i], 0.6); } return stop; }
    const frame = (t) => {
      if (shut) return;
      if (t > next && t - t0 < ms) { one(t); next = t + (x.every || 620); }
      g.clearRect(0, 0, w, h);
      l = l.filter((b) => t - b.t < b.life * 1000);
      for (const b of l) { const s = (t - b.t) / 1000; if (s >= 0) Z.burst(g, b, s); else Z.rocket(g, b, s + Z.RISE); }
      if (!l.length && t - t0 > ms) { stop(); return; }
      raf = root.requestAnimationFrame(frame);
    };
    raf = root.requestAnimationFrame(frame);
    return stop;
  };
})(window);
