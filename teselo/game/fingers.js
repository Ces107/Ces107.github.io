/* TzFingers (1.9.0): which fingers are really on the glass, for every page of the game (Inicio, levels, the city, the small games).
 * Why: César, 23 Dec 2026: in a battle his piece stayed held with no finger on the phone, and nothing but the robot's button let it go.
 * Whatever holds something waits for the 'pointerup' of its own finger; a phone does not always send it (a sheet, an ad or the system took
 * the touch, the element went away), and from then on every new touch was "a second finger" and ignored.
 * The rule kept here: A FINGER THAT IS NOT ON THE GLASS HOLDS NOTHING. When one is gone without its end being told, the element where it went
 * down gets a 'pointercancel' with its id, exactly as if the browser had sent it: every hand already knows how to let go on that event.
 * A finger is known to be gone when:
 *   1. a primary pointer of its kind goes down (by definition the first of a new touch: no other is on the glass);
 *   2. the browser says no touch is left (touchend / touchcancel with an empty list), or a touch starts alone;
 *   3. the page is hidden or loses the focus;   4. a mouse moves with no button pressed;
 *   5. its end was sent to another element than the one it went down on.
 * Loaded before any other script of the page: its listeners run first. test/fingers.test.js */
(function (root, make) {
  const F = make(root);
  if (typeof module === 'object' && module.exports) module.exports = F; else root.TzFingers = F;
})(typeof window !== 'undefined' ? window : globalThis, function (root) {
  'use strict';
  const on = new Map();   // pointerId -> { el, type }
  let healed = 0;
  function end(id) {
    const f = on.get(id);
    if (!f) return;
    on.delete(id);
    healed++;
    let e;
    try { e = new root.PointerEvent('pointercancel', { pointerId: id, pointerType: f.type, isPrimary: f.first, bubbles: true, cancelable: false }); } catch (x) { return; }
    e.tzLost = true;
    try { f.el.dispatchEvent(e); } catch (x) { /* its element is gone, and with it what it held */ }
  }
  const endAll = (keep) => { for (const id of [...on.keys()]) if (!keep || keep(id, on.get(id))) end(id); };
  function down(e) {
    if (on.has(e.pointerId)) end(e.pointerId);
    if (e.isPrimary) endAll((id, f) => f.type === e.pointerType);
    on.set(e.pointerId, { el: e.target, type: e.pointerType, first: !!e.isPrimary });
  }
  function up(e) {
    const f = on.get(e.pointerId);
    if (!f || e.tzLost) return;
    const path = e.composedPath ? e.composedPath() : [e.target];
    if (path.includes(f.el)) { on.delete(e.pointerId); return; }   // told where it should be
    const id = e.pointerId;
    root.setTimeout(() => { if (on.get(id) === f) end(id); }, 0);   // after the real event has been heard by whoever listens higher up
  }
  function touches(e) {
    const n = e.touches ? e.touches.length : 1;
    if (e.type === 'touchstart' ? n !== 1 : n) return;
    const last = [...on.keys()].pop(), then = [...on].filter(([id, f]) => f.type === 'touch' && !(e.type === 'touchstart' && id === last));
    root.setTimeout(() => { for (const [id, f] of then) if (on.get(id) === f) end(id); }, 60);   // its own 'pointerup' comes first when it comes
  }
  if (root.addEventListener && root.PointerEvent) {
    const opt = { capture: true, passive: true };
    root.addEventListener('pointerdown', down, opt);
    root.addEventListener('pointerup', up, opt);
    root.addEventListener('pointercancel', up, opt);
    for (const k of ['touchstart', 'touchend', 'touchcancel']) root.addEventListener(k, touches, opt);
    root.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && !e.buttons && on.has(e.pointerId)) end(e.pointerId); }, opt);
    root.addEventListener('blur', () => endAll());
    root.addEventListener('pagehide', () => endAll());
    root.document.addEventListener('visibilitychange', () => { if (root.document.hidden) endAll(); });
  }
  return { has: (id) => on.has(id), count: () => on.size, healed: () => healed, endAll: () => endAll() };
});
