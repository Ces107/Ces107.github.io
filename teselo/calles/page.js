// The pages of the streets (products/tools/web_streets.py): the finger on the photograph, the points of a city's map.
// Without this file the page says the same: the two pictures one under the other, and the picture of the day.
// What goes out: four counts without a place or a name (open, play = the finger on the photograph, share, install). No cookie, nothing kept.
(function () {
  'use strict';
  var d = document, API = 'https://gamekit-api.onrender.com', told = {};
  // our own browsers are not counted: ?nosotros=1 once on any page of cesio.es, ?nosotros=0 undoes it; nor is a page on any other host
  var ours = false;
  try { var q = (/[?&]nosotros=([^&]*)/.exec(location.search) || [])[1]; if (q !== undefined) localStorage.setItem('adivina:nosotros', q === '0' ? '0' : '1'); } catch (e) { /* closed store */ }
  try { ours = location.hostname !== 'cesio.es' || localStorage.getItem('adivina:nosotros') === '1'; } catch (e) { /* not known: counted */ }
  function count(ev) {
    if (told[ev] || ours) return;
    told[ev] = 1;
    try { navigator.sendBeacon(API + '/v1/city/web', new Blob([JSON.stringify({ ev: ev, city: 'streets', block: -1 })], { type: 'text/plain' })); } catch (e) { /* not counted */ }
  }
  count('open');

  var two = d.querySelector('.two'), finger = two && two.querySelector('input'), tags = two && two.querySelectorAll('.tag');
  if (finger) finger.addEventListener('input', function () { two.style.setProperty('--x', finger.value + '%'); tags[0].classList.toggle('off', finger.value < 20); tags[1].classList.toggle('off', finger.value > 80); count('play'); });

  // the photograph of 1956 that has not come 20 seconds after it was looked for: today's half alone, as when it fails (lost and came are in the page)
  var old = two && two.querySelector('.old');
  if (old && window.IntersectionObserver) new IntersectionObserver(function (l, o) {
    if (!l[0].isIntersecting) return;
    o.disconnect();
    setTimeout(function () { if (!(old.complete && old.naturalWidth)) window.lost(old); }, 20000);
  }).observe(two);

  var go = d.querySelector('.go'), android = /Android/i.test(navigator.userAgent || '');
  if (go) {
    if (!android) go.href = go.dataset.web;     // the store is of Android phones: elsewhere the page of the game
    go.addEventListener('click', function () { count('install'); });
  }

  var send = d.querySelector('.send');
  if (send && navigator.share) {
    send.hidden = false;
    send.addEventListener('click', function () { navigator.share({ title: d.title, url: location.href.split(/[?#]/)[0] }).then(function () { count('share'); }, function () { /* closed */ }); });
  }

  // the map of a city: a touch on a point says which street it is; the name is the way in
  var pick = d.querySelector('.pick'), on = null;
  if (pick) [].forEach.call(d.querySelectorAll('.map a'), function (a) {
    a.addEventListener('click', function (e) {
      if (on === a) return;
      e.preventDefault();
      if (on) on.classList.remove('on');
      on = a; a.classList.add('on');
      var b = d.createElement('b'), l = d.createElement('a');
      b.textContent = a.dataset.n; l.href = a.getAttribute('href'); l.textContent = pick.dataset.go;
      pick.replaceChildren(b, d.createElement('br'), a.dataset.w, d.createElement('br'), l);
    });
  });
})();
