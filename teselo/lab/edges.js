// 1.6.1: the screen's edges (the camera's hole, the bottom bar) as the game around told them (game/ui.js edgeNow): a page in a
// frame reads 0. Loaded in the head, so the first picture already stands in its place
(function () {
  'use strict';
  try {
    const e = window.parent !== window && window.parent.TzLab && window.parent.TzLab.edge, st = document.documentElement.style;
    if (e) for (const k of Object.keys(e)) st.setProperty('--' + k, e[k]);
  } catch (e) { /* opened on its own: the page's own edges */ }
}());
