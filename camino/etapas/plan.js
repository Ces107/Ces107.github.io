/* plan.js : where to sleep. The same code draws the page when it is built (node) and in the reader's phone. */
(function (root, make) { if (typeof module === 'object') { module.exports = make(); } else { root.Plan = make(); } })(this, () => {
  'use strict';
  const sum = (a) => { let s = 0; return a.map((v) => (s += v)); };
  /* route: { tot, z, u, d (steps every 100 m), stops [[name, km, beds, height, off]] } -> with the end of the way as the last stop */
  function load(r) {
    const z = sum(r.z), u = sum(r.u), d = sum(r.d), n = z.length, at = (A, km) => { const f = Math.min(n - 1, Math.max(0, km * 10)), i = Math.min(n - 2, Math.floor(f)), e = i === n - 2 ? Math.min(1, (km - i / 10) / Math.max(.001, r.tot - i / 10)) : f - i; return A[i] + (A[i + 1] - A[i]) * e; };
    const S = [...r.stops.map(([name, km, beds, h, off]) => ({ name, km, beds, h, off: off || 0 })), { name: 'Santiago de Compostela', km: r.tot, beds: 0, h: z[n - 1], off: 0, end: true }];
    S.forEach((s, i) => { s.i = i; s.u = at(u, s.km); s.d = at(d, s.km); s.left = r.tot - s.km; }); return { tot: r.tot, z, u, d, n, S, at };
  }
  /* the time rule of the MIDE: hours for the flat and hours for the slopes; the larger, and half of the smaller */
  const hours = (km, up, down, v) => { const a = km / v, b = up / 400 + down / 600; return Math.max(a, b) + Math.min(a, b) / 2; };
  const leg = (R, i, j, v) => { const a = R.S[i], b = R.S[j]; return hours(b.km - a.km, b.u - a.u, b.d - a.d, v); };
  const few = (s) => (s.end ? 0 : [0, 3, 1.5, .7, .3][s.beds] || 0);   // between two nights that are nearly the same, the place with more beds

  /* the days from stop a to the end, exactly n of them, none over the cap unless there is no bed before; null if it cannot be */
  function days(R, a, n, v, cap) {
    const S = R.S, E = S.length - 1, m = E - a; if (n < 1 || n > m) { return null; }
    let best = new Float64Array(m + 1).fill(Infinity); best[0] = 0; const from = [];
    for (let k = 1; k <= n; k++) {
      const nx = new Float64Array(m + 1).fill(Infinity), f = new Int16Array(m + 1).fill(-1);
      for (let j = k; j <= m; j++) { if (k === n && j !== m || k < n && j === m) { continue; } for (let i = j - 1; i >= k - 1; i--) { const t = leg(R, a + i, a + j, v); if (t > cap + 1e-9 && i < j - 1) { break; } const c = best[i] + t * t + few(S[a + j]); if (c < nx[j]) { nx[j] = c; f[j] = i; } } }
      best = nx; from.push(f);
    }
    if (!isFinite(best[m])) { return null; } const out = [E]; let j = m; for (let k = n - 1; k >= 0; k--) { j = from[k][j]; out.unshift(a + j); } return out;
  }
  const longest = (R, p, v) => Math.max(...p.slice(1).map((j, k) => leg(R, p[k], j, v)));
  /* the start is known: how few days at h hours a day */
  function fewest(R, a, h, v) { let i = a, n = 0; const E = R.S.length - 1; while (i < E) { let j = i + 1; while (j < E && leg(R, i, j + 1, v) <= h + 1e-9) { j++; } i = j; n++; } return days(R, a, n, v, h); }
  /* the start and the days are known: the shortest longest day, in quarters of an hour */
  function gentlest(R, a, n, v) { let lo = 0, hi = 4 * 80; if (!days(R, a, n, v, 80)) { return null; } while (hi - lo > 1) { const c = (lo + hi) >> 1; if (days(R, a, n, v, c / 4)) { hi = c; } else { lo = c; } } return days(R, a, n, v, hi / 4); }
  /* the days and the hours are known: the farthest start that has where to choose a bed */
  function farthest(R, n, h, v, good) {
    const E = R.S.length - 1; let last = null;
    for (let a = 0; a < E; a++) { if (E - a < n) { break; } if (!(a === 0 || good(R.S[a]))) { continue; } const f = days(R, a, n, v, h); if (f) { last = f; break; } }
    return last;
  }
  return { load, hours, leg, days, fewest, gentlest, farthest, longest };
});
