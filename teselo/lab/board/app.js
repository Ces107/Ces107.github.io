// Copyright (c) 2026 Cesio (cesio.dev). All rights reserved.
// 1.5.1 lab / board: the frame: two pages, the way back, the words of the buttons.
(function () {
  'use strict';
  const B = window.LabBoard, T = B.T, K2 = window.LabBoardCountry, K3 = window.LabBoardOne;
  const $ = function (id) { return document.getElementById(id); };
  let page = '';

  function go(to) {
    if (to === page) return;
    if (page) (page === 'all' ? K2 : K3).hide();
    page = to;
    document.body.dataset.view = to === 'all' ? 'all' : 'wall';
    $('t-all').setAttribute('aria-pressed', String(to === 'all'));
    $('t-one').setAttribute('aria-pressed', String(to === 'one'));
    $('off').hidden = true;
    $('offsay').textContent = T(to === 'all' ? 'off' : 'offone');
    (to === 'all' ? K2 : K3).show();
    B.save('page', to);
  }

  document.documentElement.lang = B.lang;
  document.querySelectorAll('[data-t]').forEach(function (e) { e.textContent = T(e.dataset.t); });
  document.querySelectorAll('[data-l]').forEach(function (e) { e.setAttribute('aria-label', T(e.dataset.l)); });
  $('close').hidden = B.alone;
  $('close').addEventListener('click', B.close);
  $('back').addEventListener('click', K3.leave);
  window.goBack = function () { if (K3.playing()) K3.leave(); else B.close(); };   // Android back (game/ui.js): from a puzzle to the list
  $('next').addEventListener('click', function () { if (window.LabOffer) window.LabOffer.next(K3.leave); else K3.leave(); });
  $('again').addEventListener('click', K3.send);
  $('put').addEventListener('click', K2.put);
  $('retry').addEventListener('click', function () { (page === 'all' ? K2 : K3).retry(); });
  window.addEventListener('online', function () { if (!$('off').hidden) (page === 'all' ? K2.online : K3.retry)(); });
  $('t-all').addEventListener('click', function () { go('all'); });
  $('t-one').addEventListener('click', function () { go('one'); });
  $('retry').hidden = !B.online;
  go(location.hash === '#one' || (location.hash !== '#all' && B.load('page') === 'one') ? 'one' : 'all');
}());
