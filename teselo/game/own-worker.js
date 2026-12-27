/* Teselo 1.9.0 L6 F2 «Your own house, from a photograph»: it reads the photograph, here and nowhere else. A worker of its own: no network, no store,
 * no library. It knows nothing but pixels, and says nothing but a few values; when the page closes it ends, and the photograph with it.
 *   <- { k: 'open', file, most }   the photograph, at most `most` px on its longer side
 *   -> { k: 'pic', bmp, w, h, q, sure }   the small copy that the page shows, and where the four corners of the front may be (px, from above left, clockwise)
 *   <- { k: 'read', q }            the corners as the player left them
 *   -> { k: 'made', o }            the values of the house (read() below says which)
 *   -> { k: 'no', at }             it could not: at = 'open' | 'read' (never anything about the picture)
 * How: the front is straightened (384 x 512), its shade taken away, and everything that is not wall is looked at as a row of openings that repeats: the
 * comb of windows that fits it best says how many floors and columns there are. All the windows are put one over the other (the middle value of
 * each point), which takes away the noise, and in that one window the shutters, the balcony, the awning, the arch and the colours are looked for.
 * Everything has its certainty: below .5 it is not put. A wall, a cat or a dark room give a plain house of that colour.
 * The functions need no worker (node: module.exports): on a phone whose worker paints nothing own-house.js runs them on the page, in pieces. That is
 * what `steps` is for: the same two, as generators that stop every few hundredths of a second. The first message, { off: 1, bmp }, is a red point: off.js. */
(function (root) {
  'use strict';
  const W = 384, H = 512, ABOVE = 64;     // the straightened front, and a little of what is over it (the roof)
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const ramp = (v, a, b) => clamp((v - a) / (b - a), 0, 1);
  const median = (l) => { if (!l.length) return 0; const s = Float64Array.from(l).sort(); return s[s.length >> 1]; };

  // ================ colours ================
  const LIN = new Float32Array(256);
  for (let i = 0; i < 256; i++) { const c = i / 255; LIN[i] = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }
  const cube = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  function lab(r, g, b) {
    const R = LIN[clamp(Math.round(r), 0, 255)], G = LIN[clamp(Math.round(g), 0, 255)], B = LIN[clamp(Math.round(b), 0, 255)];
    const x = cube((0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.9505), y = cube(0.2126 * R + 0.7152 * G + 0.0722 * B), z = cube((0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.089);
    return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
  }
  function rgb(l) {
    const y = (l[0] + 16) / 116, un = (t) => (t > 0.2069 ? t * t * t : (t - 16 / 116) / 7.787), X = un(y + l[1] / 500) * 0.9505, Y = un(y), Z = un(y - l[2] / 200) * 1.089;
    return [3.2406 * X - 1.5372 * Y - 0.4986 * Z, -0.9689 * X + 1.8758 * Y + 0.0415 * Z, 0.0557 * X - 0.204 * Y + 1.057 * Z].map((c) => clamp(Math.round(255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.max(0, c) ** (1 / 2.4) - 0.055)), 0, 255));
  }
  const hex = (l) => '#' + rgb(l).map((v) => v.toString(16).padStart(2, '0')).join('');
  const chroma = (l) => Math.hypot(l[1], l[2]);
  const hueOf = (l) => (Math.atan2(l[2], l[1]) * 180 / Math.PI + 360) % 360;
  const far = (p, q) => Math.hypot((p[0] - q[0]) * 0.8, p[1] - q[1], p[2] - q[2]);
  const recolour = (l, L, C) => { const c = chroma(l) || 1; return [L, l[1] * C / c, l[2] * C / c]; };

  // ================ the front, straightened ================
  // the map from the unit square to the corners q = [[x, y] x 4], from above left and clockwise
  function square(q) {
    const [a, b, c, d] = q, dx1 = b[0] - c[0], dx2 = d[0] - c[0], dy1 = b[1] - c[1], dy2 = d[1] - c[1], sx = a[0] - b[0] + c[0] - d[0], sy = a[1] - b[1] + c[1] - d[1], den = dx1 * dy2 - dx2 * dy1 || 1e-9;
    const g = (sx * dy2 - dx2 * sy) / den, h = (dx1 * sy - sx * dy1) / den, m = [b[0] - a[0] + g * b[0], d[0] - a[0] + h * d[0], a[0], b[1] - a[1] + g * b[1], d[1] - a[1] + h * d[1], a[1], g, h];
    return (u, v) => { const w = m[6] * u + m[7] * v + 1; return [(m[0] * u + m[1] * v + m[2]) / w, (m[3] * u + m[4] * v + m[5]) / w]; };
  }
  // pic: { w, h, d: RGBA } -> Float32 Lab, W x (ABOVE + H), and which points are inside the photograph
  function* straighten(pic, q) {
    const map = square(q), n = W * (H + ABOVE), out = new Float32Array(n * 3), ok = new Uint8Array(n), { w, h, d } = pic, len = (p, r) => Math.hypot(p[0] - r[0], p[1] - r[1]);
    const k = clamp(Math.ceil(Math.max(len(q[0], q[1]) / W, len(q[0], q[3]) / H)), 1, 3);     // several looks at each point when the photograph is finer
    for (let y = 0; y < H + ABOVE; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (!x && !(y % 32)) yield;
      let hit = 0, r = 0, g = 0, b = 0;
      for (let m = 0; m < k * k; m++) {
        const p = map((x + (m % k + 0.5) / k) / W, (y - ABOVE + (Math.floor(m / k) + 0.5) / k) / H), X = p[0], Y = p[1];
        if (!(X >= 0 && Y >= 0 && X <= w - 1 && Y <= h - 1)) continue;
        hit++;
        if (k > 1) { const o = ((Y + 0.5 | 0) * w + (X + 0.5 | 0)) * 4; r += d[o]; g += d[o + 1]; b += d[o + 2]; continue; }
        const x0 = Math.min(w - 2, X | 0), y0 = Math.min(h - 2, Y | 0), fx = X - x0, fy = Y - y0, o = (y0 * w + x0) * 4, u = o + w * 4, p0 = (1 - fx) * (1 - fy), p1 = fx * (1 - fy), p2 = (1 - fx) * fy, p3 = fx * fy;
        r = d[o] * p0 + d[o + 4] * p1 + d[u] * p2 + d[u + 4] * p3; g = d[o + 1] * p0 + d[o + 5] * p1 + d[u + 1] * p2 + d[u + 5] * p3; b = d[o + 2] * p0 + d[o + 6] * p1 + d[u + 2] * p2 + d[u + 6] * p3;
      }
      if (!hit) continue;
      ok[i] = 1;
      const l = lab(r / hit, g / hit, b / hit);
      out[i * 3] = l[0]; out[i * 3 + 1] = l[1]; out[i * 3 + 2] = l[2];
    }
    return { lab: out.subarray(ABOVE * W * 3), ok: ok.subarray(ABOVE * W), over: out.subarray(0, ABOVE * W * 3), overOk: ok.subarray(0, ABOVE * W) };
  }

  // ================ where the four corners may be ================
  // the long straight lines with one colour on this side of them and another on that one, the same all along: the sky, the street, the house next door.
  // -> { q, sure: 0-1 for each side: above, right, below, left }; a side in doubt stays at 12 % of the picture
  const LINE = 0.52;
  function* cornersIn(pic) {
    const z = 200 / Math.max(pic.w, pic.h), w = Math.max(24, Math.round(pic.w * z)), h = Math.max(24, Math.round(pic.h * z)), F = new Float32Array(w * h * 3), R = 3;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let r = 0, g = 0, b = 0, n = 0;
      for (let v = 0; v < 3; v++) for (let u = 0; u < 3; u++) { const i = (Math.min(pic.h - 1, Math.floor((y + (v + 0.5) / 3) * pic.h / h)) * pic.w + Math.min(pic.w - 1, Math.floor((x + (u + 0.5) / 3) * pic.w / w))) * 4; r += pic.d[i]; g += pic.d[i + 1]; b += pic.d[i + 2]; n++; }
      const l = lab(r / n, g / n, b / n), i = (y * w + x) * 3;
      F[i] = l[0] * 0.8; F[i + 1] = l[1]; F[i + 2] = l[2];
    }
    // the step across each point, over a few points on both sides: along x and along y
    const step = (dx) => { const o = new Float32Array(w * h * 3), one = dx ? 1 : w; for (let y = dx ? 0 : R; y < (dx ? h : h - R); y++) for (let x = dx ? R : 0; x < (dx ? w - R : w); x++) for (let e = 0; e < 3; e++) { let s = 0; for (let k = 1; k <= R; k++) s += F[(y * w + x + k * one) * 3 + e] - F[(y * w + x - k * one) * 3 + e]; o[(y * w + x) * 3 + e] = s / R; } return o; };
    const SX = step(true), SY = step(false);
    // what has the colour of the wall: the front ends where there is much of it on one side of the line and little on the other
    const mid0 = [], isWall = new Uint8Array(w * h);
    for (let y = Math.round(h * 0.18); y < h * 0.8; y++) for (let x = Math.round(w * 0.18); x < w * 0.82; x++) { const i = (y * w + x) * 3; if (F[i] > 20) mid0.push([F[i] / 0.8, F[i + 1], F[i + 2], 1 / (1 + Math.hypot(SX[i], SY[i]) * 0.1)]); }
    const wall = (commonest(mid0, [9, 5, 5]) || { c: [70, 0, 0] }).c;
    for (let i = 0; i < w * h; i++) isWall[i] = Math.hypot((F[i * 3] - wall[0] * 0.8) * 0.6, F[i * 3 + 1] - wall[1], F[i * 3 + 2] - wall[2]) < 13 ? 1 : 0;
    const side = function* (S, flat, end) {          // flat: a line from left to right (above, below); end: the far one (right, below)
      const N = flat ? h : w, M = flat ? w : h, m0 = Math.round(M * 0.12), m1 = Math.round(M * 0.88);
      let best = { q: 0, a: 0.12, b: 0.12 };
      const sum = new Float32Array((N + 1) * M);      // how much wall from the edge of the picture to each point
      for (let m = 0; m < M; m++) for (let t = 0; t < N; t++) { const c = end ? N - 1 - t : t; sum[m * (N + 1) + t + 1] = sum[m * (N + 1) + t] + isWall[flat ? c * w + m : m * w + c]; }
      const deep = Math.round(N * 0.12);
      for (let a = R; a < N * 0.46; a += 1) { yield; for (let b = Math.max(R, a - N * 0.2); b < Math.min(N * 0.46, a + N * 0.2); b += 1) {
        let s0 = 0, s1 = 0, s2 = 0, all = 0, n = 0, inn = 0, out = 0;
        for (let m = m0; m < m1; m += 3) { const t = a + (b - a) * m / M, c = Math.round(end ? N - 1 - t : t), i = (flat ? c * w + m : m * w + c) * 3, x = S[i], y = S[i + 1], v = S[i + 2]; s0 += x; s1 += y; s2 += v; all += Math.sqrt(x * x + y * y + v * v); n++; const o = m * (N + 1), T = Math.round(t), near = Math.max(0, T - deep); inn += (sum[o + Math.min(N, T + deep)] - sum[o + T]) / deep; out += Math.max((sum[o + T] - sum[o + near]) / Math.max(1, T - near), sum[o + T] / Math.max(1, T)); }
        const jump = Math.sqrt(s0 * s0 + s1 * s1 + s2 * s2) / n, same = jump / (all / n || 1), q = (0.35 + 0.65 * ramp(jump, 4, 20) * ramp(same, 0.35, 0.8)) * ramp((inn - out) / n, 0.05, 0.6) - Math.abs(a - b) / N * 0.4;
        if (q > best.q) best = { q, a: a / N, b: b / N };
      } }
      return best.q > LINE ? best : { q: 0, a: 0.12, b: 0.12 };
    };
    const A = yield* side(SY, true, false), C = yield* side(SY, true, true), D = yield* side(SX, false, false), B = yield* side(SX, false, true);
    // two lines, each one by its place at the two ends of the picture -> where they cross
    const cross = (f, l, bottom, right) => { let x = right ? 1 - l.a : l.a, y = 0; for (let k = 0; k < 6; k++) { y = f.a + (f.b - f.a) * x; if (bottom) y = 1 - y; x = l.a + (l.b - l.a) * y; if (right) x = 1 - x; } return [clamp(x, 0.01, 0.99) * pic.w, clamp(y, 0.01, 0.99) * pic.h]; };
    return { q: [cross(A, D, false, false), cross(A, B, false, true), cross(C, B, true, true), cross(C, D, true, false)], sure: [A.q, B.q, C.q, D.q] };
  }

  // ================ the wall ================
  // the commonest colour of a list of points: the fullest box of Lab with its neighbours, and the middle of what is near it
  function commonest(l, wide) {
    const box = new Map(), S = wide || [7, 5, 5], key = (a, b, c) => ((a + 64) << 16) | ((b + 128) << 8) | (c + 128);
    for (const p of l) { const k = key(Math.round(p[0] / S[0]), Math.round(p[1] / S[1]), Math.round(p[2] / S[2])); box.set(k, (box.get(k) || 0) + (p[3] || 1)); }
    let best = 0, n = -1;
    for (const k of box.keys()) {
      const a = (k >> 16) - 64, b = ((k >> 8) & 255) - 128, c = (k & 255) - 128;
      let s = 0;
      for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (let m = -1; m < 2; m++) s += (box.get(key(a + i, b + j, c + m)) || 0) * (i || j || m ? 0.5 : 1);
      if (s > n) { n = s; best = [a * S[0], b * S[1], c * S[2]]; }
    }
    if (!best) return null;
    const near = l.filter((p) => Math.abs(p[0] - best[0]) < S[0] * 1.6 && Math.abs(p[1] - best[1]) < S[1] * 1.6 && Math.abs(p[2] - best[2]) < S[2] * 1.6);
    return { c: [0, 4, 5].map((i) => median(near.map((p) => (p[i] === undefined ? p[i - 3] : p[i])))), part: near.length / l.length };
  }
  // how rough each point is: what its light changes to the next ones
  function edges(F) {
    const ex = new Float32Array(W * H), ey = new Float32Array(W * H);
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x; ex[i] = Math.abs(F[(i + 1) * 3] - F[(i - 1) * 3]) / 2; ey[i] = Math.abs(F[(i + W) * 3] - F[(i - W) * 3]) / 2; }
    return { ex, ey };
  }
  function findWall(F, ok, E, more) {
    const l = [];
    for (let y = 6; y < H * 0.86; y += 3) for (let x = 6; x < W - 6; x += 3) {
      const i = y * W + x, a = F[i * 3 + 1], b = F[i * 3 + 2], c = Math.hypot(a, b), k = c > 1 ? 14 * Math.log(1 + c / 14) / c : 1;     // strong colours in sun and shade are one wall
      if (ok[i]) l.push([F[i * 3], a * k, b * k, 1 / (1 + (E.ex[i] + E.ey[i]) * 0.12) * (F[i * 3] < 22 ? 0.35 : 1) * (1 + c / 90), a, b]);
    }
    const m = commonest(l, [9, 5, 5]) || { c: [72, 2, 12], part: 0 };
    if (!more) return m;
    const all = [m];                          // the other colours that could be the wall
    for (let left = l; all.length < more;) {
      const c = all[all.length - 1].c;
      left = left.filter((p) => far([p[0], p[4], p[5]], c) > 20);
      const z = left.length > l.length * 0.12 ? commonest(left, [9, 5, 5]) : null;
      if (!z || z.part * left.length < l.length * 0.09) break;
      all.push({ c: z.c, part: z.part * left.length / l.length });
    }
    return all;
  }
  // leaves: green or yellow-green and rough. They are nobody's: neither wall nor window
  function leafless(F, ok) {
    const S = 8, nx = W / S, ny = H / S, o = Uint8Array.from(ok), g = new Uint8Array(nx * ny);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      let n = 0, rough = 0;
      for (let y = j * S; y < (j + 1) * S; y++) for (let x = i * S; x < (i + 1) * S - 1; x++) { const p = (y * W + x) * 3, a = F[p + 1], b = F[p + 2]; if (a < -3 && b > 8 && b > -a * 0.6) n++; rough += Math.abs(F[p + 3] - F[p]); }
      if (n > S * S * 0.42 && rough > S * S * 4.2) g[j * nx + i] = 1;
    }
    const seenAt = new Uint8Array(nx * ny);      // a tree is large; green shutters are not
    for (let k = 0; k < g.length; k++) {
      if (!g[k] || seenAt[k]) continue;
      const l = [k];
      seenAt[k] = 1;
      for (let q = 0; q < l.length; q++) for (const d of [-1, 1, -nx, nx]) { const m = l[q] + d; if (m >= 0 && m < g.length && g[m] && !seenAt[m] && (Math.abs(d) > 1 || Math.floor(m / nx) === Math.floor(l[q] / nx))) { seenAt[m] = 1; l.push(m); } }
      if (l.length < g.length * 0.03) for (const m of l) g[m] = 0;
    }
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      let n = 0;
      for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) if (g[clamp(j + a, 0, ny - 1) * nx + clamp(i + b, 0, nx - 1)]) n++;
      if (n >= 4) for (let y = j * S; y < (j + 1) * S; y++) for (let x = i * S; x < (i + 1) * S; x++) o[y * W + x] = 0;
    }
    return o;
  }
  // the shade: the light of the wall in blocks (only where there is wall), smoothed, taken from the picture
  function unshade(F, ok, wall) {
    const B = 32, nx = W / B, ny = H / B, g = new Float32Array(nx * ny).fill(Number.NaN);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const l = [];
      for (let y = j * B; y < (j + 1) * B; y += 2) for (let x = i * B; x < (i + 1) * B; x += 2) {
        const p = (y * W + x) * 3;
        if (ok[p / 3] && Math.hypot(F[p + 1] - wall[1], F[p + 2] - wall[2]) < 7 + chroma(wall) * 0.18 && Math.abs(F[p] - wall[0]) < 26 && F[p] > 18) l.push(F[p]);
      }
      if (l.length > B * B / 4 * 0.28) g[j * nx + i] = median(l) - wall[0];
    }
    for (let t = 0; t < 40; t++) {           // the blocks with no wall take what the ones round them have
      let holes = 0;
      const was = Float32Array.from(g);
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        if (!Number.isNaN(was[j * nx + i]) && t < 39) continue;
        let s = 0, n = 0;
        for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) { const y = j + a, x = i + b; if (y >= 0 && x >= 0 && y < ny && x < nx && !Number.isNaN(was[y * nx + x])) { s += was[y * nx + x]; n++; } }
        if (n) g[j * nx + i] = s / n; else holes++;
      }
      if (!holes && t < 38) t = 38;
    }
    if (Number.isNaN(g[0])) return;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const u = clamp(x / B - 0.5, 0, nx - 1.001), v = clamp(y / B - 0.5, 0, ny - 1.001), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, q = j * nx + i;
      F[(y * W + x) * 3] -= clamp((g[q] * (1 - a) + g[q + 1] * a) * (1 - b) + (g[q + nx] * (1 - a) + g[q + nx + 1] * a) * b, -24, 24) * 0.85;
    }
  }

  // ================ rows and columns: the comb that fits best ================
  const TUNE = { a: 0.35, b: 0.4, c: 0.05, d: 0.4, e: 0.7, f: 0.1 };
  const smooth = (l, r) => l.map((v, i) => { let s = 0, n = 0; for (let k = -r; k <= r; k++) if (l[i + k] !== undefined) { s += l[i + k]; n++; } return s / n; });
  // l: how much opening there is along an axis. -> { n, p: period, a: the middle of the first one, duty: the part of a period that is opening, fit: 0-1 }
  function* comb(l, most, ends, like, may) {
    const N = l.length, m = l.reduce((s, v) => s + v, 0) / N, v = Array.from(l, (x) => x - m), e = Math.sqrt(v.reduce((s, x) => s + x * x, 0)) || 1e-9, sum = new Float64Array(N + 1);
    for (let i = 0; i < N; i++) sum[i + 1] = sum[i] + v[i];
    const cut = (x) => { const c = clamp(x, 0, N), i = Math.min(N - 1, Math.floor(c)); return sum[i] + (c - i) * v[i]; };
    let best = { n: 0, fit: -1 };
    const each = [];
    for (let n = 1; n <= most; n++) {
      yield;
      let top = { n, fit: -1, raw: -1 };
      for (let s = 0; s <= 26; s++) {
        const p = N / (n - 0.25 + s * (ends / 26 + 0.25 / 26)), span = p * (n - 1);
        if (n > 1 && span > N * 0.985) continue;
        const more = (n > 1 ? TUNE.a * like(p) - TUNE.b * like(p / 2) : -TUNE.e * like.most) - (may ? may(p, n) : 0);
        if (more + 1 < top.fit) continue;
        for (const duty of n === 1 ? [0.14, 0.2, 0.3, 0.42, 0.55, 0.7] : [0.26, 0.36, 0.48, 0.6, 0.72]) {
          const w = p * duty, lo = w * 0.4, hi = N - span - w * 0.4;
          for (let k = 0; k <= 24; k++) {
            const a = lo + (hi - lo) * k / 24;
            if (hi < lo) break;
            let s1 = 0, on = 0, least = 1e9;
            for (let i = 0; i < n; i++) { const x = a + i * p, t = cut(x + w / 2) - cut(x - w / 2); s1 += t; least = Math.min(least, t); on += Math.min(N, x + w / 2) - Math.max(0, x - w / 2); }
            const r = on / N, raw = s1 / (e * Math.sqrt(N * r * (1 - r) || 1)), skew = Math.abs(a - (N - span - a)) / N;
            const fit = raw - skew * 0.12 + more - (n > 1 ? TUNE.c * clamp(TUNE.d - least * n / Math.max(1e-6, s1), 0, 1) : 0);    // a front is much the same on its two sides
            if (fit > top.fit) top = { n, p, a, duty, fit, raw };
          }
        }
      }
      each.push(top);
      if (top.fit > best.fit + 0.015) best = top;
    }
    return { ...best, each };
  }

  // ================ all the windows, one over the other ================
  const CX = 48, CY = 64;       // points of a cell
  // mids: the middles of the windows; cw x ch: how much round each one is looked at -> the middle value of every point: L, a, b, not wall
  function pile(F, D, mids, cw, ch) {
    const cells = [];
    for (const [mx, my] of mids) {
      const x0 = mx - cw / 2, y0 = my - ch / 2, c = new Float32Array(CX * CY * 4);
      for (let v = 0; v < CY; v++) for (let u = 0; u < CX; u++) {
        const x = Math.round(x0 + (u + 0.5) / CX * cw), y = Math.round(y0 + (v + 0.5) / CY * ch), q = (v * CX + u) * 4, p = y * W + x;
        if (x < 0 || y < 0 || x >= W || y >= H || D[p] < 0) { c[q + 3] = Number.NaN; continue; }
        c[q] = F[p * 3]; c[q + 1] = F[p * 3 + 1]; c[q + 2] = F[p * 3 + 2]; c[q + 3] = D[p];
      }
      cells.push(c);
    }
    const out = new Float32Array(CX * CY * 4), l = [];
    for (let q = 0; q < out.length; q += 4) for (let e = 0; e < 4; e++) { l.length = 0; for (const c of cells) if (!Number.isNaN(c[q + 3])) l.push(c[q + e]); out[q + e] = l.length ? median(l) : e === 3 ? 0 : out[q - 4 + e] || 0; }
    return out;
  }
  const at = (C, u, v) => { const q = (clamp(Math.round(v), 0, CY - 1) * CX + clamp(Math.round(u), 0, CX - 1)) * 4; return [C[q], C[q + 1], C[q + 2], C[q + 3]]; };
  function patch(C, u0, v0, u1, v1) { const l = []; for (let v = Math.round(v0); v < v1; v++) for (let u = Math.round(u0); u < u1; u++) if (u >= 0 && v >= 0 && u < CX && v < CY) l.push(at(C, u, v)); return l; }
  const mid = (l) => [0, 1, 2, 3].map((i) => median(l.map((p) => p[i])));
  const spread = (l, m) => (l.length ? median(l.map((p) => far(p, m))) : 99);
  const part = (l, f) => (l.length ? l.filter(f).length / l.length : 0);

  // ---------------- the one window ----------------
  // where it stands in its cell: from the middle outwards while there is something that is not wall
  function boxOf(C, wall, rough) {
    const d = (u, v) => { const p = at(C, u, v), q = ramp(far(p, wall), 9, 24); return rough ? Math.max(p[3] * 0.8, q) : q * 0.8 + p[3] * 0.2; };
    const col = (u, a, b) => { let s = 0, n = 0; for (let v = a; v < b; v++) { s += d(u, v); n++; } return s / n; }, row = (v, a, b) => { let s = 0, n = 0; for (let u = a; u < b; u++) { s += d(u, v); n++; } return s / n; };
    const go = (from, to, f) => { let k = from; const s = Math.sign(to - from); while (k !== to && (f(k + s) > 0.42 || (k + 2 * s !== to + s && f(k + 2 * s) > 0.5))) k += s; return k; };
    const cx = CX / 2, cy = CY / 2, B = { x0: go(cx, 0, (u) => col(u, cy - 9, cy + 9)), x1: go(cx, CX - 1, (u) => col(u, cy - 9, cy + 9)) + 1 };
    B.y0 = go(cy, 0, (v) => row(v, cx - 4, cx + 4)); B.y1 = go(cy, CY - 1, (v) => row(v, cx - 4, cx + 4)) + 1;
    B.d = d; B.w = B.x1 - B.x0; B.h = B.y1 - B.y0;
    return B;
  }
  // K: look(); ratio: metres across a point over metres down a point. -> what one window is like, each thing with its certainty
  function windowOf(K, ratio) {
    const { X, Y, boxes } = K.g, ww = X.p * X.duty, hh = Y.p * Y.duty, cw = clamp(ww * 2.3, 24, Math.max(X.n > 1 ? X.p * 1.1 : W, ww * 1.25)), ch = clamp(hh * 1.75, 24, Math.max(Y.n > 1 ? Y.p * 1.05 : H, hh * 1.2));
    const mids = [];
    if (boxes) { const l = boxes.some((b) => !b.door) ? boxes.filter((b) => !b.door) : boxes; for (const b of l) mids.push([b.x, b.y]); } else for (const y of Y.at) for (const x of X.at) mids.push([x, y]);
    const C = pile(K.F, K.D, mids, cw, ch), B = boxOf(C, K.wall, K.rough > 6.5), { x0, x1, y0, y1, w, h } = B, o = { C, B, cw, ch, wide: w / CX * cw * ratio, high: h / CY * ch, many: mids.length };
    const v0 = y0 + h * 0.2, v1 = y0 + h * 0.62, side = (a, b) => [patch(C, x0 + w * a, v0, x0 + w * b, v1), patch(C, x1 - w * b, v0, x1 - w * a, v1)];
    const core = patch(C, x0 + w * 0.36, v0, x1 - w * 0.36, v1), all = patch(C, x0 + w * 0.2, y0 + h * 0.15, x1 - w * 0.2, y1 - h * 0.15), dark = all.slice().sort((p, q) => p[0] - q[0]);
    o.core = mid(core); o.glass = mid(dark.slice(0, Math.max(3, dark.length * 0.35))); o.bright = mid(dark.slice(-Math.max(3, Math.round(dark.length * 0.15))));
    const [l, r] = side(0.05, 0.2), ml = mid(l), mr = mid(r), band = mid(l.concat(r));
    o.side = band; o.same = far(ml, mr); o.sideWall = far(band, K.wall); o.sideCore = far(band, o.core); o.sideRough = spread(l.concat(r), band);
    const [el, er] = side(0, 0.09); o.edge = mid(el.concat(er)); o.edgeWall = far(o.edge, K.wall);
    const [fl, fr] = side(0.14, 0.3); o.inner = mid(fl.concat(fr));
    // the arch: how much lower its corners begin than its middle, in parts of half its width
    const top = (u) => { for (let v = Math.max(0, y0 - 3); v < y1; v++) if (B.d(u, v) > 0.5) return v; return y1; };
    const c0 = Math.min(top(x0 + w * 0.42), top(x0 + w * 0.5), top(x0 + w * 0.58)), k0 = (top(x0 + w * 0.08) + top(x1 - 1 - w * 0.08)) / 2;
    o.arch = (k0 - c0) / CY * ch / Math.max(1, w / 2 / CX * cw * ratio);
    // the foot: is it wider than the window, how dark, how many bars
    const f0 = y0 + h * 0.66, f1 = y1 - h * 0.05, reach = (s) => { let u = s < 0 ? x0 : x1 - 1; for (; u > 0 && u < CX - 1; u += s) { let t = 0, n = 0; for (let v = Math.round(f0); v < f1; v++) { t += B.d(u + s, v); n++; } if (t / n < 0.45) break; } return u; };
    o.footWide = (reach(1) - reach(-1) + 1) / w; o.foot = mid(patch(C, x0 + w * 0.1, f0, x1 - w * 0.1, f1)); o.footMid = far(o.foot, o.core);
    // the bars of a railing: how much more the light jumps along the foot than along the middle, in the photograph itself
    let bars = 0, body = 0, nb = 0, nm = 0;
    const px = (u) => (u / CX - 0.5) * cw, py = (v) => (v / CY - 0.5) * ch;
    for (const [mx, my] of mids) for (const [a, b, foot] of [[y0 + h * 0.62, y1 - h * 0.08, 1], [y0 + h * 0.15, y0 + h * 0.5, 0]]) for (let y = Math.round(my + py(a)); y < my + py(b); y += 1) for (let x = Math.round(mx + px(x0 - w * 0.06)); x < mx + px(x1 + w * 0.06); x++) { if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1) continue; const p = (y * W + x) * 3, e = Math.abs(2 * K.F[p] - K.F[p - 3] - K.F[p + 3]); if (foot) { bars += e; nb++; } else { body += e; nm++; } }
    o.bars = bars / Math.max(1, nb); o.body = body / Math.max(1, nm);
    // what covers its upper part
    const cap = patch(C, x0 + w * 0.12, y0 + h * 0.06, x1 - w * 0.12, y0 + h * 0.34), low = patch(C, x0 + w * 0.25, y0 + h * 0.5, x1 - w * 0.25, y0 + h * 0.8);
    o.cap = mid(cap); o.capRough = spread(cap, o.cap); o.capLow = far(o.cap, mid(low)); o.capWall = far(o.cap, K.wall);
    const sill = patch(C, x0, y1 - h * 0.12, x1, Math.min(CY, y1 + h * 0.1)); o.green = part(sill, (p) => p[1] < -5 && p[2] > 6); o.red = part(sill, (p) => p[1] > 24);
    o.rough = spread(all, mid(all));
    return o;
  }
  // how the wall itself is: fine grain, colours in it, lines along and across
  function wallOf(K) {
    let n = 0, grain = 0, ab = 0, hx = 0, hy = 0, dark = 0;
    const { F, G, D } = K;
    for (let y = 4; y < H * 0.85; y += 1) for (let x = 4; x < W - 4; x += 2) {
      const p = y * W + x;
      if (D[p] < 0 || D[p] > 0.25) continue;
      n++; grain += Math.abs(F[p * 3] - G[p * 3]); ab += Math.hypot(F[p * 3 + 1] - G[p * 3 + 1], F[p * 3 + 2] - G[p * 3 + 2]);
      hx += Math.abs(F[(p + 1) * 3] - F[(p - 1) * 3]); hy += Math.abs(F[(p + W) * 3] - F[(p - W) * 3]);
      if (F[p * 3] < G[p * 3] - 14) dark++;
    }
    n = n || 1;
    return { n: n / (W * H * 0.42), grain: grain / n, ab: ab / n, hx: hx / n, hy: hy / n, dark: dark / n, hue: hueOf(K.wall), c: chroma(K.wall), L: K.wall[0] };
  }

  // ================ where the windows are ================
  // the picture softened over (2R + 1) points: tiles, bricks and beams melt into the one colour that the eye sees from afar
  function* soften(F, R) {
    const o = new Float32Array(F.length), t = new Float32Array(F.length), k = 1 / (R * 2 + 1);
    for (let e = 0; e < 3; e++) {
      yield;
      for (let y = 0; y < H; y++) { let s = 0; for (let x = -R; x <= R; x++) s += F[(y * W + clamp(x, 0, W - 1)) * 3 + e]; for (let x = 0; x < W; x++) { t[(y * W + x) * 3 + e] = s * k; s += F[(y * W + Math.min(W - 1, x + R + 1)) * 3 + e] - F[(y * W + Math.max(0, x - R)) * 3 + e]; } }
      for (let x = 0; x < W; x++) { let s = 0; for (let y = -R; y <= R; y++) s += t[(clamp(y, 0, H - 1) * W + x) * 3 + e]; for (let y = 0; y < H; y++) { o[(y * W + x) * 3 + e] = s * k; s += t[(Math.min(H - 1, y + R + 1) * W + x) * 3 + e] - t[(Math.max(0, y - R) * W + x) * 3 + e]; } }
    }
    return o;
  }
  // how much each point of the softened picture is not wall: 0-1
  function openness(G, ok, wall) {
    const n = W * H, D = new Float32Array(n), l = [];
    for (let i = 0; i < n; i++) D[i] = ok[i] ? far([G[i * 3], G[i * 3 + 1], G[i * 3 + 2]], wall) : -1;
    for (let i = 0; i < n; i += 7) if (D[i] >= 0 && D[i] < 16) l.push(D[i]);
    const rough = median(l), lo = clamp(rough * 1.6, 6, 13), hi = lo + 14;
    for (let i = 0; i < n; i++) D[i] = D[i] < 0 ? -1 : ramp(D[i], lo, hi);     // -1: not seen
    return { D, rough };
  }
  // how much the picture is like itself moved p points along an axis: -1 to 1 for each p. The windows repeat; the sky and a tree do not
  function again(G, down, part) {
    const S = 4, nx = W / S, ny = H / S, N = down ? ny : nx, M = down ? nx : Math.round(ny * part), f = new Float32Array(nx * ny * 3), o = new Float64Array(N);
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) for (let e = 0; e < 3; e++) f[(y * nx + x) * 3 + e] = G[((y * S + 2) * W + x * S + 2) * 3 + e] * (e ? 1 : 0.8);
    const i3 = (a, m) => (down ? a * nx + m : m * nx + a) * 3;
    for (let m = 0; m < M; m++) for (let e = 0; e < 3; e++) { let s = 0; for (let a = 0; a < N; a++) s += f[i3(a, m) + e]; s /= N; for (let a = 0; a < N; a++) f[i3(a, m) + e] = clamp(f[i3(a, m) + e] - s, -30, 30); }
    for (let p = 3; p < N * 0.72; p++) {
      let xy = 0, xx = 0, yy = 0;
      for (let m = 0; m < M; m++) for (let a = 0; a + p < N; a++) for (let e = 0; e < 3; e++) { const u = f[i3(a, m) + e], v = f[i3(a + p, m) + e]; xy += u * v; xx += u * u; yy += v * v; }
      o[p] = xy / Math.sqrt(xx * yy || 1);
    }
    // what counts is how far it rises again after its lowest: 0 to 1
    let low = 1;
    for (let p = 3; p < N * 0.72; p++) { low = Math.min(low, o[p]); o[p] = clamp((o[p] - low) * 1.6, 0, 1) * ramp(o[p], -0.35, 0.1); }
    const rise = (px) => { const q = px / S, i = Math.floor(q); return i + 1 < N * 0.72 ? o[i] * (1 - q + i) + o[i + 1] * (q - i) : 0; };
    rise.most = Math.max(...o.slice(3, Math.round(N * 0.6)));
    return rise;
  }
  // which places along an axis are inside an opening of the comb, and which between two: 1, 0, or -1 (its edges: nobody's)
  function teeth(c, N) {
    const o = new Int8Array(N), half = c.p * c.duty / 2;
    for (let i = 0; i < N; i++) {
      let d = 1e9;
      for (const m of c.at) d = Math.min(d, Math.abs(i - m));
      if (d < half * 0.8) o[i] = 1; else o[i] = d > half * 1.25 ? 0 : -1;
    }
    return o;
  }
  const STEP = 2;
  function across(D, rows) {           // along x: the openings of those rows less what is between the rows
    const o = [];
    for (let x = 0; x < W; x += STEP) { let a = 0, b = 0, n = 0, m = 0; for (let y = 0; y < H; y += 2) { const v = D[y * W + x], t = rows ? rows[y] : y > H * 0.06 && y < H * 0.82 ? 1 : -1; if (v < 0) continue; if (t === 1) { a += v; n++; } else if (!t) { b += v; m++; } } o.push((n ? a / n : 0) - (m ? 0.6 * b / m : 0)); }
    return o;
  }
  function down(D, cols) {
    const o = [];
    for (let y = 0; y < H; y += STEP) { let a = 0, b = 0, n = 0, m = 0; for (let x = 0; x < W; x += 2) { const v = D[y * W + x], t = cols ? cols[x] : 1; if (v < 0) continue; if (t === 1) { a += v; n++; } else if (!t) { b += v; m++; } } o.push((n ? a / n : 0) - (m ? 0.75 * b / m : 0)); }
    return o;
  }
  const scaled = (c) => ({ ...c, p: c.p * STEP, a: c.a * STEP, at: c.at.map((x) => x * STEP) });
  // the openings one by one, when they do not repeat evenly: the stretches that stand out -> as comb(), with their middles in `at`
  function stretches(l) {
    const N = l.length, s = Array.from(l).sort((a, b) => a - b), lo = s[Math.floor(N * 0.15)], hi = s[Math.floor(N * 0.88)], cut = lo + (hi - lo) * 0.5, L = [];
    if (hi - lo < 0.12) return null;
    for (let i = 0; i < N; i++) if (l[i] > cut) { const z = L[L.length - 1]; if (z && i - z[1] <= N * 0.022) z[1] = i; else L.push([i, i]); }
    const big = Math.max(...L.map((x) => x[1] - x[0] + 1)), ok = L.filter((x) => x[1] - x[0] + 1 > Math.max(N * 0.045, big * 0.34)), n = ok.length;
    if (n < 2 || n > 9) return null;
    const mids = ok.map((x) => (x[0] + x[1] + 1) / 2), wide = ok.map((x) => x[1] - x[0] + 1), gaps = mids.slice(1).map((m, i) => m - mids[i]), mean = (q) => q.reduce((a, b) => a + b, 0) / q.length;
    const odd = (q) => { const m = mean(q); return Math.sqrt(mean(q.map((v) => (v - m) ** 2))) / m; }, p = mean(gaps), rough = odd(wide) + odd(gaps);
    const inside = mean(Array.from(l).filter((v, i) => ok.some((x) => i >= x[0] && i <= x[1]))), out = mean(Array.from(l).filter((v, i) => !ok.some((x) => i >= x[0] && i <= x[1]))), clear = clamp((inside - out) / (hi - lo || 1), 0, 1);
    return { n, p, a: mids[0], duty: clamp(mean(wide) / p, 0.2, 0.85), at: mids, rough, clear, fit: clear * 1.05 - rough * 0.7 };
  }
  // the comb's middles, each one moved a little to where its own window is
  function settle(c, l) {
    const w = c.p * c.duty / 2, o = [];
    for (let k = 0; k < c.n; k++) {
      let best = -1e9, x = c.a + k * c.p;
      for (let d = -0.2; d <= 0.201; d += 0.02) { const m = c.a + (k + d) * c.p; let s = 0; for (let i = Math.max(0, Math.round(m - w)); i < Math.min(l.length, m + w); i++) s += l[i]; s -= Math.abs(d) * w * 0.7; if (s > best) { best = s; x = m; } }
      o.push(x);
    }
    return { ...c, at: o };
  }
  function* openings(l, most, ends, like, may) {
    const c = yield* comb(l, most, ends, like, may), t = stretches(l);
    const f = t && t.n <= most ? t.fit + TUNE.f * like(t.p) - TUNE.b * like(t.p / 2) - (may ? may(t.p, t.n) : 0) : -1;
    return f > c.fit ? { ...t, fit: f } : settle(c, l);
  }
  // the floors: the ground floor is often another thing, so the comb may stop above it
  function* floorsOf(l, like, may) {
    let best = null;
    const N = l.length;
    for (const [part, less] of [[1, 0], [0.9, 0.02], [0.8, 0.045], [0.7, 0.08], [0.6, 0.12]]) {
      const c = yield* openings(l.slice(0, Math.round(N * part)), 8, 1.4, like, may), f = c.fit - less;
      if (!best || f > best.f) best = { ...c, f, part };
    }
    return best;
  }
  // the openings as islands: what is not wall, its thin bridges cut, each piece that has the size and the shape of a window -> the rows and columns
  // they stand in, or null when most of what is not wall is something else
  function islands(D) {
    const S = 2, nx = W / S, ny = H / S, n = nx * ny, m = new Uint8Array(n);
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) if (D[(y * S) * W + x * S] > 0.5) m[y * nx + x] = 1;
    const grow = (a, keep, R) => {           // keep 1: a point stays only with all its neighbours; 0: it takes them
      const t = new Uint8Array(n), o = new Uint8Array(n);
      for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { let v = keep; for (let d = -R; d <= R; d++) { const q = a[y * nx + clamp(x + d, 0, nx - 1)]; if (q !== keep) { v = q; break; } } t[y * nx + x] = v; }
      for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { let v = keep; for (let d = -R; d <= R; d++) { const q = t[clamp(y + d, 0, ny - 1) * nx + x]; if (q !== keep) { v = q; break; } } o[y * nx + x] = v; }
      return o;
    };
    const a = grow(grow(m, 1, 2), 0, 2), id = new Int32Array(n), L = [];
    let all = 0;
    for (let k = 0; k < n; k++) {
      if (a[k]) all++;
      if (!a[k] || id[k]) continue;
      const b = { x0: nx, y0: ny, x1: 0, y1: 0, n: 0 }, l = [k];
      id[k] = L.length + 1;
      while (l.length) {
        const q = l.pop(), x = q % nx, y = (q - x) / nx;
        b.n++; b.x0 = Math.min(b.x0, x); b.x1 = Math.max(b.x1, x); b.y0 = Math.min(b.y0, y); b.y1 = Math.max(b.y1, y);
        for (const [c, d] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) { const u = x + c, v = y + d, z = v * nx + u; if (u >= 0 && v >= 0 && u < nx && v < ny && a[z] && !id[z]) { id[z] = L.length + 1; l.push(z); } }
      }
      L.push(b);
    }
    // the size of a window: not a speck, not a wall
    let ok = L.filter((b) => { const w = b.x1 - b.x0 + 1, h = b.y1 - b.y0 + 1; return w > nx * 0.035 && h > ny * 0.035 && w < nx * 0.55 && h < ny * 0.92 && b.n / (w * h) > 0.52 && (b.y0 > 0 || h < ny * 0.3) && w / h < 5; });
    const main = L.filter((b) => b.y0 > 0).sort((u, v) => v.n - u.n)[0], one = !!main && main.n > all * 0.55 && main.x1 - main.x0 < nx * 0.75 && main.x1 - main.x0 > nx * 0.12;   // a single large opening
    if (one) ok = [main];
    if (!ok.length) return null;
    const big = ok.map((b) => b.n).sort((u, v) => v - u)[Math.floor(ok.length * 0.3)];
    ok = ok.filter((b) => b.n > big * 0.22);
    const got = ok.reduce((t, b) => t + b.n, 0) / (all || 1);
    ok.sort((u, v) => u.y0 - v.y0);
    const rows = [];
    // a door reaches the ground and is taller than the windows beside it: it counts as a column, not as a window
    const highs = ok.map((b) => b.y1 - b.y0 + 1), least = Math.min(...highs);
    for (const b of ok) b.door = b.y1 > ny * 0.86 && b.y1 - b.y0 + 1 > least * 1.35;
    const panes = ok.some((b) => !b.door) ? ok.filter((b) => !b.door) : ok;
    for (const b of ok) {
      const row = rows.find((q) => { const o = Math.min(q.y1, b.y1) - Math.max(q.y0, b.y0); return o > 0.5 * Math.min(q.y1 - q.y0, b.y1 - b.y0); });
      if (row) { row.l.push(b); const m = row.l.some((q) => !q.door) ? row.l.filter((q) => !q.door) : row.l; row.y0 = median(m.map((q) => q.y0)); row.y1 = median(m.map((q) => q.y1)); } else rows.push({ y0: b.y0, y1: b.y1, l: [b] });
    }
    rows.sort((u, v) => u.y0 - v.y0);
    const wide = median(panes.map((b) => b.x1 - b.x0 + 1)), cols = [];
    for (const b of ok) { const c = (b.x0 + b.x1 + 1) / 2, k = cols.find((q) => Math.abs(q.c - c) < wide * 0.62); if (k) { k.l.push(c); k.c = median(k.l); } else cols.push({ c, l: [c] }); }
    const most = Math.max(...rows.map((q) => q.l.length)), nc = clamp(most, 1, 8), fill = ok.length / (rows.length * Math.max(most, 1));
    const full = rows.filter((q) => q.l.length === most), row = full[0], xs = row.l.map((b) => (b.x0 + b.x1 + 1)).sort((u, v) => u - v), ys = rows.map((q) => (q.y0 + q.y1 + 1));
    const px = most > 1 ? (xs[most - 1] - xs[0]) / (most - 1) : W, high = median(panes.map((b) => (b.y1 - b.y0 + 1) * 2)), py = rows.length > 1 ? (ys[ys.length - 1] - ys[0]) / (rows.length - 1) : Math.min(H, high * 1.9);
    const boxes = ok.map((b) => ({ door: b.door, x: b.x0 + b.x1 + 1, y: b.y0 + b.y1 + 1, w: (b.x1 - b.x0 + 1) * 2, h: (b.y1 - b.y0 + 1) * 2 }));
    const X = { n: nc, at: xs.slice(0, 8), p: px, a: xs[0], duty: clamp(wide * 2 / px, 0.1, 0.9), fit: got }, Y = { n: rows.length, at: ys, p: py, a: ys[0], duty: clamp(high / py, 0.1, 0.92), fit: got, part: 1 };
    return { X, Y, boxes, fill, got, one, sure: got * (0.45 + 0.55 * fill) * (ok.length > 1 ? 1 : 0.8) };
  }
  // both ways, and which one to believe
  function* grid(D, G, wide) {
    yield;
    const I = islands(D), C = yield* combs(D, G, wide), good = C.X.fit > 1.05 && C.Y.fit > 0.78, how = { q: Math.min(1.4, C.X.fit) + Math.min(1.2, C.Y.fit) + (I ? 0.9 * I.sure : 0) };
    if (I && I.Y.n < 9 && (I.fill > 0.62 || I.boxes.length < 6) && odd((I.X.n > 1 ? I.X.p : W * 0.8) * wide, I.Y.n > 1 ? I.Y.p : H * 0.9) < 0.25 && I.Y.p * I.Y.duty > H * (I.Y.n > 4 ? 0.075 : 0.05) && ((I.sure > 0.5 && (!good || I.fill > 0.85 || I.X.n === C.X.n && I.Y.n === C.Y.n)) || (I.fill === 1 && I.got > 0.35 && I.X.n === C.X.n && I.Y.n < C.Y.n) || I.one)) return { ...I, ...how, how: 'islands' };
    if (I && !good && C.X.n === 1 && I.X.n > 1 && I.sure > 0.25) return { ...I, ...how, how: 'islands' };
    return { ...C, ...how, I, how: 'combs' };
  }
  // houses are built to one measure: from a window to the next there is between half and one and a half times the height of a floor
  const odd = (across1, floor) => 0.55 * Math.max(0, Math.abs(Math.log(across1 / floor / 0.88)) - 0.5);
  function* combs(D, G, wide) {
    yield;
    const lx = again(G, false, 0.85), ly = again(G, true, 1), Lx = (p) => lx(p * STEP), Ly = (p) => ly(p * STEP);
    Lx.most = lx.most; Ly.most = ly.most;
    let X = scaled(yield* openings(smooth(across(D, null), 1), 8, 0.9, Lx)), Y = null;
    for (let t = 0, was = ''; t < 3; t++) {
      const now = X.at.join();
      if (now === was) break;
      was = now;
      { const px = (X.n > 1 ? X.p : W * 0.8) * wide; Y = scaled(yield* floorsOf(smooth(down(D, teeth(X, W)), 1), Ly, (p, n) => odd(px, n > 1 ? p * STEP : H * 0.9))); }
      { const py = Y.n > 1 ? Y.p : H * 0.9; X = scaled(yield* openings(smooth(across(D, teeth(Y, H)), 1), 8, 0.9, Lx, (p, n) => odd((n > 1 ? p * STEP : W * 0.9) * wide, py))); }
    }
    return { X, Y, lx: lx(X.p), ly: ly(Y.p) };
  }

  // the sky over a house whose corners were put too high: one colour, blue or very light, that comes down from above and is nowhere below. It is nobody's
  function skyless(F, ok) {
    const l = [];
    for (let y = 2; y < H * 0.05; y += 2) for (let x = 2; x < W; x += 3) { const i = y * W + x; if (ok[i]) l.push([F[i * 3], F[i * 3 + 1], F[i * 3 + 2]]); }
    const m = l.length > 300 ? commonest(l, [9, 6, 8]) : null, c = m && m.c;
    if (!c || m.part < 0.3 || !(c[2] < -8 || (c[0] > 88 && chroma(c) < 7))) return;
    const like = (i) => Math.hypot((F[i * 3] - c[0]) * 0.5, F[i * 3 + 1] - c[1], F[i * 3 + 2] - c[2]) < 13;
    let low = 0, n = 0;
    for (let y = Math.round(H * 0.45); y < H; y += 4) for (let x = 2; x < W; x += 4) { const i = y * W + x; if (ok[i]) { n++; if (like(i)) low++; } }
    if (low > n * 0.07) return;               // a blue or a white house: its wall goes down to the ground
    for (let x = 0; x < W; x++) for (let y = 0, miss = 0; y < H * 0.6 && miss < 5; y++) { const i = y * W + x; if (!ok[i] || like(i)) { ok[i] = 0; miss = 0; } else miss++; }
  }
  // everything up to the grid: { S, F: the straightened picture without its shade, G: softened, ok, wall, D, grid }
  function* look(pic, q) {
    const len = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), wide = clamp((len(q[0], q[1]) + len(q[3], q[2])) / (len(q[0], q[3]) + len(q[1], q[2]) || 1), 0.2, 6) * H / W, S = yield* straighten(pic, q), ok = leafless(S.lab, S.ok), raw = Float32Array.from(S.lab);
    skyless(raw, ok);
    yield;
    const calm = yield* soften(raw, 4), rims = edges(raw);
    yield;
    const l = findWall(calm, ok, rims, 3);
    let best = null;
    for (const c of l) {
      yield;
      const F = Float32Array.from(raw);
      unshade(F, ok, c.c);
      yield;
      const G = yield* soften(F, 4);
      yield;
      const o = openness(G, ok, c.c), g = yield* grid(o.D, G, wide), q2 = g.q + 0.9 * Math.min(0.5, c.part) + (c === l[0] ? 0.3 : 0) - 0.4 * ramp(l[0].c[0] - c.c[0], 8, 25);     // a wall is seldom darker than what it holds
      if (!best || q2 > best.q2) best = { S, F, G, ok, wall: c.c, part: c.part, D: o.D, rough: o.rough, g, q2, of: l.length, wide };
    }
    return best;
  }

  // the comb may have caught the wall between two windows: then what is between its teeth is darker and duller than what they hold. -> the same, moved
  function upright(K) {
    const { X, Y, boxes } = K.g;
    if (boxes || X.n < 2) return K;
    const l = [], m = [];
    for (const y of Y.at) for (let i = 0; i < X.n; i++) for (let v = -8; v <= 8; v += 4) for (let u = -4; u <= 4; u += 2) for (const [at0, o] of [[X.at[i], l], [X.at[i] + X.p / 2, m]]) { const x = Math.round(at0 + u), q = Math.round(y + v) * W + x; if (x >= 0 && x < W && q >= 0 && q < W * H) o.push([K.F[q * 3], K.F[q * 3 + 1], K.F[q * 3 + 2], 0]); }
    const a = mid(l), b = mid(m);
    if (!m.length || a[0] - b[0] < 12 || chroma(b) > chroma(a) + 3) return K;
    const xs = X.at.map((x) => x + X.p / 2).filter((x) => x < W - X.p * 0.2);
    if (X.at[0] - X.p / 2 > X.p * 0.2) xs.unshift(X.at[0] - X.p / 2);
    const wall = commonest(l, [9, 5, 5]).c;
    return { ...K, wall, D: openness(K.G, K.ok, wall).D, g: { ...K.g, X: { ...X, n: Math.min(8, xs.length), at: xs, a: xs[0], duty: clamp(1 - X.duty, 0.3, 0.7) } } };
  }

  // ================ the ground floor and what is over the front ================
  function groundOf(K, last, alone) {
    const y0 = Math.round(alone ? H * 0.2 : last), l = [], foot = [], o = {};
    for (let y = Math.round(H * 0.93); y < H - 6; y += 2) for (let x = 4; x < W - 4; x += 3) { const p = y * W + x; if (K.ok[p]) foot.push([K.F[p * 3], K.F[p * 3 + 1], K.F[p * 3 + 2]]); }
    const side = teeth(K.g.X, W);
    for (let y = y0; y < H * 0.9; y += 2) for (let x = 4; x < W - 4; x += 3) { const p = y * W + x; if (K.ok[p] && K.F[p * 3] > 20 && (K.g.X.n < 2 || side[x] === 0)) l.push([K.F[p * 3], K.F[p * 3 + 1], K.F[p * 3 + 2]]); }
    const c = commonest(l, [9, 5, 5]), f = commonest(foot, [9, 5, 5]);
    o.base = c && c.part > 0.22 ? c.c : K.wall; o.foot = f && f.part > 0.4 ? f.c : null;
    // the openings that reach the ground
    const D = K.D, open = new Float32Array(W), a = Math.round(H - (H - y0) * (alone ? 0.42 : 0.5)), b = Math.round(H - (H - y0) * 0.12);
    for (let x = 0; x < W; x++) { let t = 0, n = 0; for (let y = a; y < b; y += 2) if (D[y * W + x] >= 0) { t += D[y * W + x]; n++; } open[x] = n ? t / n : 0; }
    const runs = [];
    for (let x = 0; x < W; x++) if (open[x] > 0.6) { const z = runs[runs.length - 1]; if (z && x - z[1] < 8) z[1] = x; else runs.push([x, x]); }
    o.runs = runs.filter((r) => r[1] - r[0] > W * 0.045).map((r) => { const q = []; for (let y = a; y < b; y += 2) for (let x = Math.round(r[0] + (r[1] - r[0]) * 0.25); x < r[1] - (r[1] - r[0]) * 0.25; x += 2) { const p = (y * W + x) * 3; q.push([K.F[p], K.F[p + 1], K.F[p + 2]]); } const k = commonest(q, [12, 7, 7]); return { x: (r[0] + r[1]) / 2 / W, w: (r[1] - r[0]) / W, c: k ? k.c : [30, 5, 8], sure: k ? k.part : 0 }; });
    o.open = o.runs.reduce((t, r) => t + r.w, 0);
    // a band of strong colour over the shops: an awning or a sign
    let band = null;
    if (!alone) for (let y = y0; y < H * 0.93; y += 4) {
      const q = [];
      for (let x = 6; x < W - 6; x += 3) for (let k = 0; k < 8; k += 3) { const p = (y + k) * W + x; if (p < W * H && K.ok[p]) q.push([K.F[p * 3], K.F[p * 3 + 1], K.F[p * 3 + 2]]); }
      const strong = q.filter((c) => chroma(c) > 24 && far(c, K.wall) > 24 && c[0] > 22);
      if (strong.length > q.length * 0.34) { const m = commonest(strong, [14, 9, 9]); if (m && m.part * strong.length > q.length * 0.27 && (!band || m.part * strong.length / q.length > band.part)) band = { c: m.c, part: m.part * strong.length / q.length, y }; }
    }
    o.band = band;
    return o;
  }
  function roofOver(K) {
    const l = [], { over, overOk } = K.S;
    let sky = 0, n = 0;
    for (let y = 14; y < ABOVE - 6; y += 2) for (let x = 20; x < W - 20; x += 4) {
      const i = y * W + x;
      if (!overOk[i]) continue;
      const c = [over[i * 3], over[i * 3 + 1], over[i * 3 + 2]];
      n++;
      if (c[0] > 88 || c[2] < -9 && c[0] > 12 || c[0] > 72 && chroma(c) < 5) sky++; else l.push(c);
    }
    if (n < 60 || sky > n * 0.45) return null;
    const m = commonest(l, [12, 6, 6]);
    if (!m || m.part < 0.4) return null;
    if (far(m.c, K.wall) < 14 || (m.c[1] < -4 && m.c[2] > 6)) return null;     // more wall, or a tree
    return { c: m.c, sure: m.part * (1 - sky / n) };
  }
  // a line of another colour that runs along the front between two floors
  function bandOf(K) {
    const { X, Y } = K.g, cols = teeth(X, W), o = [];
    for (let i = 0; i + 1 < Y.n; i++) {
      let best = null;
      for (let y = Math.round(Y.at[i] + Y.p * 0.3); y < Y.at[i + 1] - Y.p * 0.3; y += 2) { const l = []; let n = 0; for (let x = 2; x < W; x += 3) { const p = y * W + x; if (cols[x] === 1 && X.n > 1) continue; n++; const c = [K.F[p * 3], K.F[p * 3 + 1], K.F[p * 3 + 2]]; if (far(c, K.wall) > 11) l.push(c); } if (n && (!best || l.length / n > best.part)) best = { part: l.length / n, c: l.length ? mid(l.map((c) => [...c, 0])) : K.wall }; }
      if (best) o.push(best);
    }
    if (!o.length) return null;
    return { part: median(o.map((b) => b.part)), c: mid(o.map((b) => [...b.c.slice(0, 3), 0])) };
  }

  // ================ the colours, brought to those of the game ================
  function light(K) {          // how much the photograph lacks of light
    const l = [];
    for (let i = 0; i < W * H; i += 11) if (K.ok[i]) l.push(K.F[i * 3]);
    l.sort((a, b) => a - b);
    return clamp(95 / Math.max(40, l[Math.floor(l.length * 0.975)] || 90), 1, 1.45);
  }
  // lo, hi: the lightness that the thing may have in the game; more: its colour made a little stronger, as everything there
  function game(c, k, lo, hi, more) {
    const L = clamp(c[0] * k, lo, hi), C = chroma(c), want = C < 4 ? C : clamp(C * k ** 0.6 * (more || 1.3) + 1, 0, 68);
    return hex(recolour(c, L, want));
  }

  // ================ the house ================
  // q: the four corners in px of pic. -> { tex, win, arch, bal, pots, roof, floors, cols, colM, panes, low, band, pil, wall, sur, frame, shut, awn, base, door, rail, low2, sure }
  function* readIn(pic, q) {
    const len = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), ratio = clamp((len(q[0], q[1]) + len(q[3], q[2])) / (len(q[0], q[3]) + len(q[1], q[2]) || 1), 0.2, 6), K = upright(yield* look(pic, q));
    yield;
    const { X, Y } = K.g, N = windowOf(K, ratio * H / W), Q = wallOf(K), k = light(K), sure = {};
    let cols = X.n, rows = Y.n;
    const trust = K.g.boxes ? clamp(K.g.I ? 1 : 0.9, 0, 1) : clamp((Math.min(X.fit, 1.2) + Math.min(Y.fit, 1)) / 2.2, 0, 1), doubt = trust < 0.5 || (X.n === 1 && !K.g.one && N.wide < W * ratio * H / W * 0.12);
    if (doubt) { cols = 3; rows = 3; }
    const step = rows > 1 && !doubt ? Y.p : Math.min(H, Y.p * Y.duty * 2.1), last = doubt ? H * 0.7 : Y.at[Y.n - 1] + step * 0.5, rest = (H - last) / step;
    const floors = doubt ? 3 : clamp(rows + (rest > 0.42 ? Math.max(1, Math.round(rest)) : 0), 1, 8), alone = floors === 1, own = floors > rows || doubt, g = groundOf(K, own ? last : Math.max(0, Y.at[rows - 1] - step * 0.4), alone), top = roofOver(K), band = doubt ? null : bandOf(K);
    sure.grid = trust;
    const o = { floors, cols, colM: clamp(ratio * floors * 3.4 / cols, 1.7, 5.3), sure, k };
    // ---- the wall
    const c = Q.c, h = Q.hue, red = h > 18 && h < 78 && c > 11, L = Q.L * k, wallC = K.wall;
    o.tex = 'plaster';
    if (Q.dark > 0.16 && Q.hx > Q.hy * 1.25 && Q.grain > 7 && Q.ab < Q.grain * 0.3 && c < 20) o.tex = 'timber';
    else if (Q.ab > 3.6 && Q.grain > 6 && c < 34 && Q.L > 45) o.tex = 'tiles';
    else if (red && Q.L < 74 && Q.grain > 3.1) o.tex = 'brick';
    else if (Q.grain > 5.2 && c < 26) o.tex = 'stone';
    const blue = part(all8(K), (p) => p[0] < 62 && p[2] < 2);
    if (K.g.X.duty * K.g.Y.duty > 0.42 && N.core[2] < 0 && blue > 0.5) o.tex = 'glass';
    o.wall = game(wallC, k, 44, 96, c > 40 ? 1.1 : 1.35);
    if (o.tex === 'timber') { const l = []; for (let i = 0; i < W * H; i += 5) if (K.D[i] >= 0 && K.D[i] < 0.3 && K.F[i * 3] > K.G[i * 3] + 6) l.push([K.F[i * 3], K.F[i * 3 + 1], K.F[i * 3 + 2]]); const m = commonest(l); if (m) o.wall = game(m.c, k, 72, 95, 1.3); }
    if (o.tex === 'tiles') { const l = [], d = []; for (let i = 0; i < W * H; i += 3) if (K.D[i] >= 0 && K.D[i] < 0.3) { const p = [K.F[i * 3], K.F[i * 3 + 1], K.F[i * 3 + 2]]; if (p[0] > K.G[i * 3] + 5) l.push(p); else if (p[0] < K.G[i * 3] - 6 || chroma(p) > 18) d.push(p); } const m = commonest(l), e = d.length ? mid(d.sort((a, b) => chroma(b) - chroma(a)).slice(0, Math.ceil(d.length * 0.3)).map((p) => [...p, 0])) : null; if (m) o.wall = game(m.c, k, 80, 96, 1); if (e) o.ink = game(e, 1, 34, 62, 1.6); }
    if (o.tex === 'timber') { const l = []; for (let i = 0; i < W * H; i += 5) if (K.D[i] >= 0 && K.D[i] < 0.3 && K.F[i * 3] < K.G[i * 3] - 12) l.push([K.F[i * 3], K.F[i * 3 + 1], K.F[i * 3 + 2]]); const m = commonest(l); o.ink = m ? game([m.c[0], m.c[1] + 2, m.c[2] + 3], k, 22, 46, 1.5) : '#6f4a30'; }
    // ---- the window
    const W0 = N.B.w / CX * N.cw / (W / cols), H0 = N.B.h / CY * N.ch / (H / floors);
    let inW = 1, inH = 1;
    const edgeOn = N.edgeWall > 11 && !doubt, coreDark = N.core[0] < N.side[0] - 6 || chroma(N.core) < chroma(N.side) - 6;
    // two bands of one colour on both sides, neither wall nor glass
    sure.shut = doubt ? 0 : clamp(ramp(N.sideWall, 9, 24) * ramp(N.sideCore, 7, 20) * ramp(26 - N.same, 0, 14) * ramp(22 - N.sideRough, 0, 10) * (chroma(N.side) > 9 || N.side[0] < 60 ? 1 : 0.45) * (coreDark ? 1 : 0.6) * ramp(N.B.w * N.cw / CX * ratio * H / W / (N.B.h * N.ch / CY), 0.42, 0.7), 0, 1);
    // closed: the whole opening is one colour that is not glass
    const closed = !doubt && N.rough < 9 && chroma(N.core) > 14 && N.sideWall > 12 && (N.core[2] > -8 || chroma(N.core) > 30) && N.capLow < 14;
    if (sure.shut > 0.5) { o.shut = game(N.side, k, 26, 92, 1.4); inW = 0.56; } else if (closed || (!doubt && chroma(N.inner) > 38 && N.sideWall > 20)) { o.shut = game(N.inner, k, 30, 88, 1.25); o.closed = 1; inW = 0.62; sure.shut = 0.7; }
    const sash = [N.bright, N.inner, N.edge].find((p) => p[0] > N.glass[0] + 20 && p[0] > 58), strong = [N.inner, N.side, N.edge].find((p) => chroma(p) > 20 && far(p, wallC) > 20);
    o.frame = strong ? game(strong, k, 30, 88, 1.25) : sash ? game(sash, k, 88, 98, 0.6) : game(N.glass[0] < 40 ? recolour(N.inner, 30, Math.max(8, chroma(N.inner))) : N.inner, k, 26, 60, 1.1);
    const rim = edgeOn && N.edge[0] > 50 ? N.edge : null;
    o.sur = rim ? game(rim, k, 62, 98, 1) : edgeOn && chroma(N.edge) > 18 ? game(N.edge, k, 34, 80, 1.2) : hex(recolour(wallC, clamp(L * 1.12 + 6, 60, 97), chroma(wallC) * 0.6));
    if (rim || (edgeOn && chroma(N.edge) > 18)) { o.rim = 1; if (!o.shut) inW = 0.84; inH = 0.92; }
    o.win = [clamp(W0 * inW, 0.2, 0.66) * 171, clamp(H0 * inH, 0.3, 0.8) * 256];
    if (doubt) o.win = [72, 132];
    sure.arch = doubt ? 0 : ramp(N.arch, 0.12, 0.4); o.arch = '';
    if (sure.arch > 0.5) o.arch = N.arch > 0.62 ? 'round' : 'flat';
    // ---- before the window
    const tall = N.high / Math.max(1, N.wide), dull = chroma(N.foot) < 22;
    sure.bal = doubt || alone ? 0 : clamp(ramp(N.footWide, 1.06, 1.35) * 0.6 + ramp(N.core[0] - N.foot[0], 2, 14) * (dull ? 0.4 : 0.1) + ramp(tall, 1.35, 2) * 0.32, 0, 1) * (N.foot[0] < 72 || N.footWide > 1.15 ? 1 : 0.4);
    if (N.footWide > 1.9) sure.bal *= 0.3;
    if (sure.bal > 0.5) { o.bal = N.foot[0] > 62 ? 'stone' : 'iron'; o.rail = N.foot[0] > 62 ? game(N.foot, k, 70, 95, 1) : '#3a3140'; o.win = [Math.max(o.win[0], 58), Math.max(o.win[1], 140)]; }
    sure.awn = doubt ? 0 : ramp(chroma(N.cap), 11, 20) * ramp(N.capLow, 12, 24) * ramp(N.capWall, 12, 22) * ramp(18 - N.capRough, 0, 8) * (o.shut ? 0.4 : 1) * (N.cap[0] > 26 ? 1 : 0);
    if (sure.awn > 0.5) { o.awn = game(N.cap, k, 38, 78, 1.35); o.shut = o.closed ? '' : o.shut; }
    sure.pots = doubt ? 0 : ramp(N.green, 0.12, 0.35); if (sure.pots > 0.5) o.pots = 2;
    // ---- what runs along
    if (band && band.part > 0.62) { o.band = 1; if (!o.rim && far(band.c, wallC) > 9 && band.c[0] > wallC[0] - 8) o.sur = game(band.c, k, 60, 98, 1); }
    // ---- below and above
    const base = !alone && far(g.base, wallC) > 13 ? g.base : null;
    o.base = base ? game(base, k, 40, 94, 1.2) : o.wall; o.foot = g.foot && far(g.foot, wallC) > 14 && far(g.foot, g.base) > 9 ? game(g.foot, k, 34, 86, 1.2) : '';
    const doors = g.runs.filter((r) => r.w < 0.3 && r.w > 0.05), wide = g.runs.find((r) => r.w >= 0.3);
    o.low = 'windows';
    if (own && !doubt && (g.open > 0.55 || wide)) o.low = 'shop'; else if (doors.length || doubt) o.low = 'door';
    const seen = K.g.boxes ? K.g.boxes.find((b) => b.door) : null, near = seen && doors.find((r) => Math.abs(r.x - seen.x / W) < 0.5 / cols);
    if (seen && o.low === 'windows') o.low = 'door';
    const d = near || (seen ? { x: seen.x / W, w: 0.1, c: commonest(ring(K, seen), [12, 7, 7]).c, sure: 1 } : null) || doors.slice().sort((a, b) => chroma(b.c) * b.sure - chroma(a.c) * a.sure)[0];
    o.door = d && (chroma(d.c) > 12 || d.c[0] > 60) ? game(d.c, k, 26, 90, 1.35) : o.shut || '#6f4a30';
    o.doorAt = d ? clamp(Math.floor(d.x * cols), 0, cols - 1) : Math.floor(cols / 2);
    sure.sign = g.band ? ramp(g.band.part, 0.2, 0.36) : 0; if (g.band && sure.sign > 0.5 && own) { o.sign = game(g.band.c, k, 36, 76, 1.25); if (g.open > 0.2) o.low = 'shop'; }
    if (top) { const w0 = chroma(top.c) > 6 && hueOf(top.c) < 88; o.roof = [w0 || top.c[0] > 58 ? 'tiles' : 'slate', w0 ? game(top.c, k, 42, 68, 1.4) : game(top.c, k, 36, 62, 1.2)]; sure.roof = top.sure; } else { o.roof = ['terrace', hex(recolour(wallC, clamp(L * 0.8 + 18, 60, 88), clamp(chroma(wallC) * 0.6 + 6, 6, 30)))]; sure.roof = 0; }
    if (root.TZ_OWN_DEBUG) o.debug = { bars: N.bars, body: N.body, footWide: N.footWide, foot: N.foot, core: N.core, tall, arch: N.arch };
    o.panes = N.wide / N.high > 1.15 ? 'two' : N.rough > 9 ? 'grid' : 'cross';
    return o;
  }
  function ring(K, b) { const l = [[50, 6, 10]]; for (let y = Math.round(b.y - H * 0.06); y < b.y + H * 0.08; y += 2) for (let x = Math.round(b.x - W * 0.02); x < b.x + W * 0.02; x += 2) { const p = (y * W + x) * 3; if (p >= 0 && p < W * H * 3) l.push([K.F[p], K.F[p + 1], K.F[p + 2]]); } return l; }
  function all8(K) { const l = []; for (let i = 0; i < W * H * 0.85; i += 97) l.push([K.G[i * 3], K.G[i * 3 + 1], K.G[i * 3 + 2]]); return l; }

  const through = (g) => {
    let r = g.next();
    while (!r.done) r = g.next();
    return r.value;
  };
  const read = (pic, q) => through(readIn(pic, q)), corners = (pic) => through(cornersIn(pic));
  root.TzOwnRead = { read, corners, steps: { open: cornersIn, read: readIn } };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.TzOwnRead;

  // ================ the worker ================
  if (typeof root.postMessage !== 'function' || typeof root.importScripts !== 'function') return;
  // the first answer: a red point, painted here. The page looks whether it arrives (off.js)
  let red = null;
  try {
    const c = new root.OffscreenCanvas(2, 2), t = c.getContext('2d');
    t.fillStyle = '#f00'; t.fillRect(0, 0, 2, 2);
    red = c.transferToImageBitmap();
  } catch (x) { /* a worker without a canvas: it says so */ }
  root.postMessage({ off: red ? 1 : 0, bmp: red }, red ? [red] : []);
  let pic = null;
  const small = async (file, most) => {     // never the whole photograph in memory: a phone's may have 50 megapixels
    let b = await root.createImageBitmap(file, { resizeWidth: most, resizeQuality: 'medium' });
    if (b.height > most) {
      const w = Math.max(16, Math.round(b.width * most / b.height)), c = new root.OffscreenCanvas(w, most);
      const t = c.getContext('2d');
      t.imageSmoothingQuality = 'high'; t.drawImage(b, 0, 0, w, most);
      b.close(); b = c.transferToImageBitmap();
    }
    return b;
  };
  root.onmessage = async (e) => {
    const m = e.data || {};
    try {
      if (m.k === 'open') {
        pic = null;
        const b = await small(m.file, clamp(m.most || 1024, 256, 2048)), c = new root.OffscreenCanvas(b.width, b.height), t = c.getContext('2d', { willReadFrequently: true });
        t.drawImage(b, 0, 0);
        pic = { w: b.width, h: b.height, d: t.getImageData(0, 0, b.width, b.height).data };
        const at = corners(pic);
        root.postMessage({ k: 'pic', bmp: b, w: pic.w, h: pic.h, q: at.q, sure: at.sure }, [b]);
      } else if (m.k === 'read' && pic) root.postMessage({ k: 'made', o: read(pic, m.q) });
    } catch (x) { root.postMessage({ k: 'no', at: m.k === 'open' ? 'open' : 'read' }); }     // no word of what happened: a message could name the file
  };
})(typeof self !== 'undefined' ? self : globalThis);
