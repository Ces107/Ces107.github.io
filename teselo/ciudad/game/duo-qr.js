/* Teselo 1.9.0 L9 F2: a QR code painted by the game itself (no service, no picture). One size is enough for its only address
 * (https://cesio.es/teselo/dos/#XXXXXXXXXX): version 3 with correction M, 29 modules a side, at most 42 bytes. ISO/IEC 18004.
 *   TzDuoQr.cells(text) -> 29 rows of 29 true/false      TzDuoQr.paint(g, text, size)  dark on white, with its quiet border      node test/duo-190.test.js */
(function (root) {
  'use strict';
  const S = 29, DATA = 44, EC = 26, MOST = 42;
  // the arithmetic of the correction: powers of 2 in GF(256), 0x11d
  const EXP = [], LOG = [];
  for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x > 255) x ^= 0x11d; }
  const mul = (a, b) => (a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0);
  function correction(data) {
    let gen = [1];
    for (let i = 0; i < EC; i++) { const n = Array(gen.length + 1).fill(0); gen.forEach((v, j) => { n[j] ^= v; n[j + 1] ^= mul(v, EXP[i]); }); gen = n; }
    const r = [...data, ...Array(EC).fill(0)];
    for (let i = 0; i < data.length; i++) { const f = r[i]; if (f) gen.forEach((v, j) => { r[i + j] ^= mul(v, f); }); }
    return r.slice(data.length);
  }
  function words(text) {
    const b = [...text].map((c) => c.codePointAt(0));
    if (b.length > MOST || b.some((c) => c > 126 || c < 32)) throw new Error('not for this size');
    let bits = '0100' + b.length.toString(2).padStart(8, '0') + b.map((c) => c.toString(2).padStart(8, '0')).join('') + '0000';
    bits = bits.slice(0, DATA * 8);
    while (bits.length % 8) bits += '0';
    const d = bits.match(/.{8}/g).map((x) => Number.parseInt(x, 2));
    for (let i = 0; d.length < DATA; i++) d.push(i % 2 ? 0x11 : 0xec);
    return [...d, ...correction(d)];
  }
  const MASK = [(r, c) => (r + c) % 2 === 0, (r) => r % 2 === 0, (r, c) => c % 3 === 0, (r, c) => (r + c) % 3 === 0, (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
    (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0, (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0, (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0];
  // what is always there: the three eyes, the small one, the dotted lines. null: a place for the data
  function frame() {
    const m = Array.from({ length: S }, () => Array(S).fill(null));
    const eye = (r0, c0) => { for (let r = -1; r < 8; r++) for (let c = -1; c < 8; c++) if (m[r0 + r] && r0 + r < S && c0 + c >= 0 && c0 + c < S) m[r0 + r][c0 + c] = r >= 0 && r < 7 && c >= 0 && c < 7 && (r % 6 === 0 || c % 6 === 0 || (r > 1 && r < 5 && c > 1 && c < 5)); };
    eye(0, 0); eye(0, S - 7); eye(S - 7, 0);
    for (let r = -2; r < 3; r++) for (let c = -2; c < 3; c++) m[22 + r][22 + c] = Math.max(Math.abs(r), Math.abs(c)) !== 1;
    for (let i = 8; i < S - 8; i++) m[6][i] = m[i][6] = i % 2 === 0;
    for (let i = 0; i < 9; i++) { if (m[8][i] === null) m[8][i] = false; if (m[i][8] === null) m[i][8] = false; }
    for (let i = 0; i < 8; i++) { m[8][S - 1 - i] = false; m[S - 1 - i][8] = false; }
    m[S - 8][8] = true;
    return m;
  }
  function sign(m, mask) {   // which mask and which correction, twice (M = 00)
    let v = mask << 10;
    for (let i = 14; i >= 10; i--) if ((v >> i) & 1) v ^= 0x537 << (i - 10);
    const f = ((mask << 10) | v) ^ 0x5412, bit = (i) => ((f >> i) & 1) === 1;
    for (let i = 0; i < 6; i++) { m[i][8] = bit(i); m[8][S - 1 - i] = bit(i); m[8][5 - i] = bit(9 + i); m[S - 1 - 5 + i][8] = bit(9 + i); }
    m[7][8] = bit(6); m[8][8] = bit(7); m[8][7] = bit(8);
    m[8][S - 7] = bit(6); m[8][S - 8] = bit(7); m[S - 7][8] = bit(8);
  }
  function faults(m) {
    let n = 0, dark = 0;
    const line = (at) => {
      for (let i = 0, run = 0, was = null; i < S; i++) { const v = at(i); if (v === was) { run++; if (run === 5) n += 3; else if (run > 5) n++; } else { run = 1; was = v; } }
      const s = Array.from({ length: S }, (_, i) => (at(i) ? 1 : 0)).join('');
      for (const p of ['10111010000', '00001011101']) for (let i = s.indexOf(p); i >= 0; i = s.indexOf(p, i + 1)) n += 40;
    };
    for (let k = 0; k < S; k++) { line((i) => m[k][i]); line((i) => m[i][k]); }
    for (let r = 0; r < S; r++) for (let c = 0; c < S; c++) { if (m[r][c]) dark++; if (r && c && m[r][c] === m[r - 1][c] && m[r][c] === m[r][c - 1] && m[r][c] === m[r - 1][c - 1]) n += 3; }
    return n + 10 * Math.floor(Math.abs(dark / S / S - 0.5) * 20);
  }
  function cells(text) {
    const bits = words(text).map((w) => w.toString(2).padStart(8, '0')).join(''), free = frame();
    let best = null, low = Infinity;
    MASK.forEach((f, k) => {
      const m = free.map((r) => [...r]);
      let i = 0, up = true;
      for (let c = S - 1; c > 0; c -= 2) {
        if (c === 6) c--;
        for (let j = 0; j < S; j++) { const r = up ? S - 1 - j : j; for (const q of [c, c - 1]) if (free[r][q] === null) m[r][q] = (bits[i++] === '1') !== f(r, q); }
        up = !up;
      }
      sign(m, k);
      const n = faults(m);
      if (n < low) { low = n; best = m; }
    });
    return best;
  }
  function paint(g, text, size) {
    const m = cells(text), k = Math.floor(size / (S + 8)), o = Math.floor((size - k * S) / 2);
    g.fillStyle = '#fff'; g.fillRect(0, 0, size, size);
    g.fillStyle = '#2b1a0c';
    m.forEach((r, y) => r.forEach((v, x) => { if (v) g.fillRect(o + x * k, o + y * k, k, k); }));
  }
  const A = { cells, paint, MOST };
  if (typeof module !== 'undefined' && module.exports) module.exports = A; else root.TzDuoQr = A;
})(typeof window !== 'undefined' ? window : globalThis);
