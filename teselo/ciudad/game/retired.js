/* TzRetired (1.9.0 L7, contract C19): HAS SOMETHING LEFT THE GAME? Asked in ONE place by whoever paints a door, a dot, a line of a result or a reminder.
 *   TzRetired.has('city')    the second game inside «Ciudad»: missions, pass, album, daily chest, achievements, team sheet and shop of the city
 *   TzRetired.has('events')  the events against invented rivals (copa, pique, comunidad, compis, criba, torneos, contrarreloj, duelos, pleno)
 *   TzRetired.has('worlds')  the card «¡Mundo nuevo!» and the names of the worlds
 *   TzRetired.all()          { city, events, worlds } as they are now
 * HQ live.retired.<id>, all three true since 24 December (coord/v190/loops/L7-build.md); false opens it again. Closed is not erased (C16): the saves stay, what was won stays, what was half way is paid once.
 * Loaded on Inicio's page and in the city's (which asks the game it is a frame of, so both always answer the same). Never throws: anything that
 * is missing or is not true / false = the default. An id nobody knows = false. test/retired.test.js */
(function (root, make) {
  const R = make(root);
  if (typeof module === 'object' && module.exports) module.exports = R; else root.TzRetired = R;
})(typeof window !== 'undefined' ? window : globalThis, function (root) {
  'use strict';
  const DEF = { city: true, events: true, worlds: true };
  const known = (id) => Object.prototype.hasOwnProperty.call(DEF, id);
  // the game: this page's, or the one this page is a frame of
  function game() {
    try { return root.TzCity || (root.parent && root.parent !== root && root.parent.TzCity) || null; } catch (e) { return null; }   // a page around ours that cannot be read
  }
  function has(id) {
    if (!known(id)) return false;
    try {
      const C = game(), P = root.Teselo && root.Teselo.P, v = C && C.cfg ? C.cfg('live.retired.' + id, DEF[id]) : (((P && P.cfg && P.cfg.live) || {}).retired || {})[id];
      return typeof v === 'boolean' ? v : DEF[id];
    } catch (e) { return DEF[id]; }   // no game yet, or an answer that cannot be read: as shipped
  }
  return { has, all: () => Object.fromEntries(Object.keys(DEF).map((id) => [id, has(id)])), DEF };
});
