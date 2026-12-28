// Pinta la calle: «Mis calles», every street painted so far, one picture each; the last one is the one being painted. A tap shows it whole
//   PaintAlbum.open({ names: i => word, streets: how many finished, painted: rows done of the next one, left, title, line(n), closed() })   .back() -> true if there was something to close
(function (root) {
  'use strict';
  const doc = root.document, $ = (id) => doc.getElementById(id), S = root.PaintStreet;
  let o = null, line = [], busy = false, watch = null, big = null;

  const DOTS = Math.min(2, root.devicePixelRatio || 1);
  // p: { w, h, top, foot }: its size, and the room of the street in it
  function picture(cv, { k, painted }, p, then) {
    const { w, h } = p, d = DOTS;
    cv.width = Math.round(w * d); cv.height = Math.round(h * d);
    const st = S.open(k, { z: (w / S.W) * d, z0: (w / S.W) * d, row: -1, told(all) { if (!all) { return; } st.paint(painted); if (cv.isConnected) { st.draw(cv.getContext('2d'), { w, h, d, r: S.ROWS - 1, t: 1, base: 0, zoom: 1, top: p.top, foot: p.foot }); } if (then) { then(st); } else { st.close(); } } });
    return st;
  }
  // one picture at a time, and only those on the screen
  function pump() {
    if (busy || !o) { return; }
    const x = line.shift();
    if (!x) { return; }
    busy = true;
    const cv = x.b.querySelector('canvas'), w = cv.clientWidth || 150;
    picture(cv, x, { w, h: w * 1.36, top: 8, foot: w * 1.36 - 12 }, (st) => { st.close(); x.b.done = true; busy = false; root.setTimeout(pump, 16); });
  }
  function photo(k, painted, words) {
    const b = doc.createElement('button'), c = doc.createElement('canvas'), n = doc.createElement('b');
    b.type = 'button'; b.className = 'photo'; c.width = 100; c.height = 136; n.textContent = words[0]; b.append(c, n);
    if (words[1]) { const s = doc.createElement('small'); s.textContent = words[1]; b.append(s); }
    b.addEventListener('click', () => whole(b.paint, words[0]));
    b.paint = { b, k, painted };
    return b;
  }
  function whole({ k, painted }, name) {
    const cv = $('big'), w = root.innerWidth, h = root.innerHeight, safe = $('bigname');
    cv.hidden = safe.hidden = false; safe.textContent = name; $('album').classList.add('one');
    if (big) { big.close(); }
    big = picture(cv, { k, painted }, { w, h, top: safe.offsetTop + safe.offsetHeight + 6, foot: h - 60 }, () => {});
  }
  function back() {
    if (!o) { return false; }
    if (!$('big').hidden) { $('big').hidden = $('bigname').hidden = true; $('album').classList.remove('one'); if (big) { big.close(); big = null; } $('big').width = 1; return true; }
    const end = o.closed;
    if (watch) { watch.disconnect(); }
    $('album').hidden = true; $('shelf').textContent = ''; line = []; busy = false; o = null;
    end();
    return true;
  }
  function open(opt) {
    o = opt; line = []; busy = false;
    $('count').textContent = o.title; $('album').hidden = false;
    const l = [];
    if (o.left > 0) { l.push(photo(o.streets, o.painted, [o.name(o.streets), o.line(o.left)])); }
    for (let k = o.streets - 1; k >= 0; k--) { l.push(photo(k, S.ROWS, [o.name(k), ''])); }
    $('shelf').append(...l); $('shelf').scrollTop = 0;
    watch = new root.IntersectionObserver((seen) => { for (const e of seen) { const b = e.target; if (e.isIntersecting && !b.done && !line.includes(b.paint)) { line.push(b.paint); } if (!e.isIntersecting) { line = line.filter((x) => x !== b.paint); } } pump(); }, { root: $('shelf'), rootMargin: '120px' });
    l.forEach((b) => watch.observe(b));
  }
  root.PaintAlbum = { open, back, get on() { return !!o; } };
}(window));
