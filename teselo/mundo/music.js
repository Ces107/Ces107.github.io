/* Teselo 1.5.0 «Ciudad»: every city plays its own music (S15 owns this file; API: coord/v140/API.md).
 *
 * Like a lighthouse that tells ships its name by its own rhythm of flashes, each city tells the player where they are by
 * a theme composed from its own streets, the same on every phone:
 *   - the grid angle chooses the mode (axis-aligned grids sound major, a diagonal grid like the Eixample sounds lydian)
 *   - the density (buildings per hectare) sets the tempo
 *   - a walk through the blocks, row by row, gives the rhythm: each block's width and depth become two note lengths
 *     (blocks of equal size = an even pulse, an old town of odd blocks = a syncopated one)
 *   - the building heights become the melody's contour (taller blocks, higher notes); the block's cell shape bends it
 *   - the city id seeds the key, the chord progression and the accompaniment pattern
 * Form: A A' B A'' (16 bars), and A'' C C' B A'' for cities with 16+ blocks (32 bars). Soft voices only: a marimba or
 * kalimba lead (sine + its mallet partial), a round bass, offbeat dyads, noise-burst percussion. No pads, no saw leads.
 *
 * Layers: map = the calm theme. Duel = + percussion, tempo +10 %. The last 10 s = tight hi-hats + a rising line that
 * climbs with the clock. A line / combo = a short motif in the key. A won block = the city's fanfare (its theme's first 4
 * notes). The war report = a slow version. 22:00-07:00 = the night variant (slower, fewer voices). The music grows with
 * the player's share of the city: 30 % of its blocks adds a second voice, 60 % a bell, the whole city a soft shaker.
 *
 * Rules: plays only after a gesture (autoplay), on the game's shared AudioContext when the bridge gives it (no second
 * audio device), else its own; follows the game's sound + music switches and the music volume (bridge audio()); the
 * game's own track rests while the city's theme plays (bridge holdMusic); stops when the page hides and on close;
 * HQ `city.music` false = silent (the game's track plays as in 1.4.0), `city.musicVol` scales it (0-2). Without
 * audio() / holdMusic in the bridge the city stays silent (two tracks at once would clash); a plain browser plays.
 * Cost: a 40 ms timer schedules 160 ms ahead on the audio clock; at most CAP voices; 3-7 short-lived nodes a note.
 *
 *   M.music = { compose(id, C) -> theme, on(), play(id?), stop(), state(), mood(name, on), motif(n), fanfare(),
 *               VOICES, MIX ... }   offline listen-check: coord/v140/tools/s15-render.cjs (node, mirrors VOICES)
 */
(function () {
  'use strict';
  const root = typeof window === 'undefined' ? globalThis : window;

  // ---------------- the composer (pure: no M, no audio; node runs it too) ----------------
  const MODES = {
    ionian: [0, 2, 4, 5, 7, 9, 11],
    mixolydian: [0, 2, 4, 5, 7, 9, 10],
    penta: [0, 2, 4, 5, 7, 9, 11],      // major scale chords, the melody avoids degrees 4 and 7
    dorian: [0, 2, 3, 5, 7, 9, 10],
    lydian: [0, 2, 4, 6, 7, 9, 11],
  };
  // four-bar progressions as scale degrees (0 = I); [A options, B options]. Diatonic triads give each mode its colour:
  // mixolydian bVII (6), dorian IV major (3), lydian II major (1)
  const PROG = {
    ionian: [[[0, 4, 5, 3], [0, 3, 4, 0], [0, 5, 3, 4]], [[5, 3, 0, 4], [3, 4, 2, 5], [3, 0, 3, 4]]],
    mixolydian: [[[0, 6, 3, 0], [0, 3, 6, 0], [0, 6, 0, 3]], [[3, 6, 0, 4], [6, 3, 0, 0], [3, 3, 6, 6]]],
    penta: [[[0, 3, 0, 4], [0, 5, 3, 4], [0, 4, 3, 0]], [[5, 3, 0, 4], [3, 0, 5, 4]]],
    dorian: [[[0, 3, 0, 3], [0, 6, 3, 0], [0, 3, 6, 0]], [[2, 6, 3, 0], [6, 3, 2, 4], [2, 3, 6, 3]]],
    lydian: [[[0, 1, 0, 1], [0, 1, 4, 0], [0, 4, 1, 0]], [[5, 1, 0, 4], [4, 1, 0, 0], [5, 4, 1, 1]]],
  };
  // bass patterns per bar in eighths: [at, length, 'R' root | 'F' fifth | 'O' octave]
  const BASS = [
    [[0, 4, 'R'], [4, 4, 'F']],
    [[0, 3, 'R'], [3, 1, 'R'], [4, 2, 'F'], [6, 2, 'O']],
    [[0, 6, 'R'], [6, 2, 'F']],
    [[0, 2, 'R'], [2, 2, 'O'], [4, 2, 'F'], [6, 2, 'R']],
  ];
  const BASS_UP = { R: 0, F: 4, O: 7 };   // scale degrees above the chord root
  // offbeat dyads, in sixteenths of the bar
  const COMP = [[4, 12], [6, 14], [2, 6, 10, 14], [6, 10, 14]];
  const KEYS = [0, 2, 3, 5, 7, 8, 9, 10];   // C D Eb F G Ab A Bb

  function hash(s) {   // FNV-1a, 32 bits
    let h = 2166136261;
    for (const ch of String(s)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function rng(seed) {   // mulberry32
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const mod = (a, n) => ((a % n) + n) % n;
  function median(a) {
    if (!a.length) return 1;
    const s = [...a].sort((x, y) => x - y);
    return s[s.length >> 1] || 1;
  }

  // one block's numbers: size, centre, how tall its buildings stand, its cell shape
  function blockRow(k, B) {
    let hs = 0, hmax = 0, n = 0;
    for (const bi of k.b || []) {
      const h = B[bi] ? Number(B[bi].h) || 0 : -1;
      if (h < 0) continue;
      hs += h;
      n++;
      hmax = Math.max(hmax, h);
    }
    const x0 = Number(k.x0) || 0, x1 = Number(k.x1) || 0, y0 = Number(k.y0) || 0, y1 = Number(k.y1) || 0;
    return { w: Math.abs(x1 - x0) || 1, h: Math.abs(y1 - y0) || 1, x: (x0 + x1) / 2, y: (y0 + y1) / 2,
      hb: n ? hs / n + hmax * 0.25 + n * 0.05 : 0, n, nx: Number(k.nx) || 0, ny: Number(k.ny) || 0, rk: 0.5, row: 0 };
  }
  // the walk: rows of blocks from north to south, alternating west->east and east->west (a stroll, not a scan)
  function walk(rows, mh) {
    let ymin = Infinity;
    for (const r of rows) ymin = Math.min(ymin, r.y);
    for (const r of rows) r.row = Math.floor((r.y - ymin) / (mh * 1.1));
    rows.sort((a, b) => (a.row - b.row) || (a.row % 2 ? b.x - a.x : a.x - b.x));
  }
  // height rank 0..1 (ties share their middle rank)
  function rankHeights(rows) {
    const hbs = rows.map((r) => r.hb), n = rows.length;
    for (const r of rows) {
      let lo = 0, eq = 0;
      for (const v of hbs) {
        if (Math.abs(v - r.hb) <= 1e-6) eq++;
        else if (v < r.hb) lo++;
      }
      r.rk = n > 1 ? (lo + (eq - 1) / 2) / (n - 1) : 0.5;
    }
  }
  // buildings per hectare over the buildings' extent (one point each: cheap)
  function density(B) {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const b of B) {
      const p = b && b.p && b.p[0];
      if (!p) continue;
      x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]);
      y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]);
    }
    const ha = x1 > x0 && y1 > y0 ? (x1 - x0) * (y1 - y0) / 1e4 : 100;
    return B.length / Math.max(1, ha);
  }
  function material(C) {
    const B = (C && C.B) || [], all = (C && C.K) || [], given = B.filter((b) => !b || !b.more);   // the tune of a city is of its own file (houses.js adds houses)
    let K = all.filter((k) => k && k.pc && k.pc.length);
    if (K.length < 4) K = all.filter((k) => k && k.b && k.b.length);
    const rows = K.map((k) => blockRow(k, B));
    const mw = median(rows.map((r) => r.w)), mh = median(rows.map((r) => r.h));
    walk(rows, mh);
    rankHeights(rows);
    const ang = mod(Number(C && C.ang) || 0, 90);
    return { rows, mw, mh, dens: density(given), fold: Math.min(ang, 90 - ang), nb: given.length };
  }
  function modeOf(fold) {
    if (fold < 5) return 'ionian';
    if (fold < 12) return 'mixolydian';
    if (fold < 24) return 'penta';
    if (fold < 36) return 'dorian';
    return 'lydian';
  }
  // a length against the city's own median: equal blocks = quarters, small = eighths, big = dotted quarters / halves
  function dur8(x, med) {
    const r = x / med;
    if (r < 0.84) return 1;
    if (r < 1.16) return 2;
    if (r < 1.42) return 3;
    return 4;
  }
  // the chord tone nearest to deg (any octave; a tie goes up)
  function snap(deg, root) {
    let best = deg, bd = 99;
    for (const t of [root, root + 2, root + 4]) {
      for (let o = -14; o <= 14; o += 7) {
        const c = t + o, d = Math.abs(c - deg);
        if (d < bd || (d === bd && c > best)) { bd = d; best = c; }
      }
    }
    return best;
  }
  // the next melody degree: toward the block's height (first note) or bent by its cell shape (second note)
  function nextDeg(prev, b, s, pos, o, i) {
    let deg;
    if (s === 0) deg = prev + clamp(Math.round(b.rk * 7) - 1 + o.up - prev, -3, 3);
    else deg = prev + (clamp(b.nx - b.ny, -2, 2) || (i % 2 ? 1 : -1));
    if (pos % 4 === 0) deg = snap(deg, o.prog[pos >> 3]);
    const m7 = mod(deg, 7);
    if (o.mode === 'penta' && (m7 === 3 || m7 === 6)) deg += deg >= prev ? 1 : -1;
    deg = clamp(deg, -3, 8);
    if (Math.abs(deg - prev) > 5) deg = prev + Math.sign(deg - prev) * 5;
    return deg;
  }
  // the cadence: a long note on bar 4, the next phrase's pickup on its last quarter
  function cadence(notes, prev, o, R) {
    let cad = o.cad === 0 ? 0 : snap(4, o.prog[3]);
    while (cad - prev > 4) cad -= 7;
    while (prev - cad > 4) cad += 7;
    cad = clamp(cad, -3, 8);
    notes.push({ p: 24, d: o.pickup ? 6 : 8, deg: cad });
    if (o.pickup) notes.push({ p: 30, d: 2, deg: clamp(cad + (R() < 0.5 ? 1 : -1), -3, 8) });
    return cad;
  }
  // one phrase of 4 bars (32 eighths): notes [{p, d, deg}] from the walk starting at block `start`
  function phrase(mat, R, o) {
    const rows = mat.rows, n = rows.length, notes = [], end = 24;
    let pos = o.from || 0, i = o.start, prev = o.prev, guard = 0;
    while (pos < end && guard++ < 64) {
      const b = rows[mod(i, n)], lens = [dur8(b.w, mat.mw), dur8(b.h, mat.mh)];
      i++;
      for (let s = 0; s < 2 && pos < end; s++) {
        const d = Math.min(lens[s], end - pos);
        if (s === 1 && b.n === 0) { pos += d; continue; }   // a block without buildings: a rest
        prev = nextDeg(prev, b, s, pos, o, i);
        notes.push({ p: pos, d, deg: prev });
        pos += d;
      }
    }
    return { notes, prev: cadence(notes, prev, o, R) };
  }
  const lastDeg = (notes, before) => notes.filter((x) => x.p < before).slice(-1)[0].deg;
  const head = (notes, before) => notes.filter((x) => x.p < before);
  // the sections of the form, each {notes, prog}
  function sections(mat, R, mode, P) {
    const n = mat.rows.length, sec = [];
    const A = phrase(mat, R, { start: 0, prev: 2, up: 0, prog: P.a, cad: 4, pickup: true, mode }).notes;
    sec.push({ notes: A, prog: P.a });
    // A': its first two bars again, a new second half from further along the walk, home cadence
    const a2 = phrase(mat, R, { start: 7, prev: lastDeg(A, 16), up: 0, prog: P.home, cad: 0, pickup: true, mode, from: 16 });
    sec.push({ notes: [...head(A, 16), ...a2.notes], prog: P.home });
    const Bn = phrase(mat, R, { start: n >> 1, prev: a2.prev, up: 1, prog: P.b, cad: 4, pickup: true, mode }).notes;
    sec.push({ notes: Bn, prog: P.b });
    if (n >= 16) {
      sec.push({ notes: [...head(A, 24), { p: 24, d: 6, deg: 0 }, { p: 30, d: 2, deg: 1 }], prog: P.home });
      const c0 = Math.round(n / 3), Cn = phrase(mat, R, { start: c0, prev: 1, up: 0, prog: P.c, cad: 4, pickup: true, mode }).notes;
      sec.push({ notes: Cn, prog: P.c });
      const pc2 = [...P.c.slice(0, 3), 4];
      const c2 = phrase(mat, R, { start: c0 + 5, prev: lastDeg(Cn, 16), up: 0, prog: pc2, cad: 4, pickup: true, mode, from: 16 });
      sec.push({ notes: [...head(Cn, 16), ...c2.notes], prog: pc2 });
      sec.push({ notes: Bn, prog: P.b });
    }
    sec.push({ notes: [...head(A, 24), { p: 24, d: 8, deg: 0 }], prog: P.home });
    return sec;
  }
  // a degree -> midi above `base` in the scale
  const midiOf = (sc, deg, base) => base + 12 * Math.floor(deg / 7) + sc[mod(deg, 7)];
  function accentOf(p) {
    if (p % 8 === 0) return 1;
    return p % 2 === 0 ? 0.86 : 0.74;
  }
  // one bar's bass and dyads
  function barParts(th, ch, bar0, bp, cp) {
    const sc = th.scale;
    for (const q of bp) th.bass.push([bar0 + q[0] * 2, q[1] * 2, midiOf(sc, ch + BASS_UP[q[2]], th.bassBase), q[2] === 'R' ? 1 : 0.8]);
    // the dyad: the chord's third and fifth between 60 and 72
    let t3 = midiOf(sc, ch + 2, 48), t5 = midiOf(sc, ch + 4, 48);
    while (t3 < 60) t3 += 12;
    while (t5 <= t3) t5 += 12;
    for (const at of cp) th.comp.push([bar0 + at, 2, [t3, t5], at % 4 === 2 ? 0.8 : 1]);
  }
  // where each sixteenth's events start in a sorted list: events of step s = list[off[s]] .. list[off[s + 1] - 1]
  function offsets(list, steps) {
    const off = new Int32Array(steps + 1);
    let i = 0;
    for (let s = 0; s <= steps; s++) {
      while (i < list.length && list[i][0] < s) i++;
      off[s] = i;
    }
    return off;
  }

  // theme = { id, mode, key, tonic, bpm, bars, steps (16ths), lead [[step, len, midi, vel, degree]], bass / comp [[step,
  // len, midi | [midis], vel]], chords (a degree a bar), fan, at }
  function compose(id, C) {
    const mat = material(C), seed = hash(String(id) + ':' + mat.nb + ':' + mat.rows.length + ':' + Math.round(mat.fold * 10));
    const R = rng(seed), mode = modeOf(mat.fold), sc = MODES[mode];
    if (mat.rows.length < 4) {   // a tiny or broken city: a walk made from its seed (still the same on every phone)
      for (let k = mat.rows.length; k < 8; k++) mat.rows.push({ w: 0.7 + R() * 0.8, h: 0.7 + R() * 0.8, rk: R(), n: 1, nx: 7, ny: 6 + (k % 3) });
      mat.mw = 1;
      mat.mh = 1;
    }
    const key = KEYS[seed % KEYS.length], pa = PROG[mode][0], pb = PROG[mode][1];
    const a = pa[(seed >>> 3) % pa.length];
    const P = { a, home: [...a.slice(0, 3), 0], b: pb[(seed >>> 7) % pb.length], c: pa[((seed >>> 3) + 1) % pa.length] };
    const sec = sections(mat, R, mode, P);
    const th = { id: String(id), mode, key, scale: sc, seed, inst: (seed >>> 17) % 2 ? 'kal' : 'mar',
      tonic: 60 + key + (key < 2 ? 12 : 0),        // the lead's tonic: D4..C5
      bassBase: 45 + mod(key - 9, 12),              // the bass tonic: A2..G#3 (phone speakers: the octave partial carries it)
      // tempo: the density on a log scale (0.6 buildings / ha = 76 bpm .. 16 = 112), the seed adds -4..+4 so two cities
      // of the same density still differ
      bpm: Math.round(clamp(76 + 36 * clamp(Math.log(mat.dens / 0.6) / Math.log(16 / 0.6), 0, 1) + (seed % 9) - 4, 72, 116)),
      bars: sec.length * 4, steps: sec.length * 64, lead: [], bass: [], comp: [], chords: [], fan: null, at: null };
    const bp = BASS[(seed >>> 11) % BASS.length], cp = COMP[(seed >>> 13) % COMP.length];
    sec.forEach((s, si) => {
      const s0 = si * 64;
      for (const x of s.notes) th.lead.push([s0 + x.p * 2, x.d * 2, midiOf(sc, x.deg, th.tonic), accentOf(x.p), x.deg]);
      for (let b = 0; b < 4; b++) {
        th.chords.push(s.prog[b]);
        barParts(th, s.prog[b], s0 + b * 16, bp, cp);
      }
    });
    for (const l of [th.lead, th.bass, th.comp]) l.sort((x, y) => x[0] - y[0]);
    th.fan = th.lead.slice(0, 4).map((x) => [x[2], clamp(x[1] >> 1, 1, 4)]);   // [midi, length in fast 16ths]
    th.at = { lead: offsets(th.lead, th.steps), bass: offsets(th.bass, th.steps), comp: offsets(th.comp, th.steps) };
    return th;
  }

  // ---------------- voices as data (the player and the offline renderer read the same table) ----------------
  // each partial: w wave ('sine' | 'triangle' | 'noise'), r frequency ratio, g gain, a attack s, tau decay s,
  // sus sustain level (0 = a pluck that rings out), rel release tau after the note's length, f filter {t, hz, q},
  // sweep [from ratio, to ratio, secs]
  const VOICES = {
    mar: [{ w: 'sine', r: 1, g: 1, a: 0.004, tau: 0.32 }, { w: 'sine', r: 4, g: 0.22, a: 0.002, tau: 0.035 }, { w: 'sine', r: 10, g: 0.05, a: 0.001, tau: 0.012 }],
    kal: [{ w: 'sine', r: 1, g: 1, a: 0.003, tau: 0.42 }, { w: 'sine', r: 5.4, g: 0.16, a: 0.002, tau: 0.05 }, { w: 'sine', r: 2, g: 0.12, a: 0.004, tau: 0.2 }],
    bass: [{ w: 'triangle', r: 1, g: 1, a: 0.012, tau: 0.14, sus: 0.42, rel: 0.06 }, { w: 'sine', r: 2, g: 0.38, a: 0.01, tau: 0.12, sus: 0.3, rel: 0.05 }],
    dyad: [{ w: 'sine', r: 1, g: 1, a: 0.006, tau: 0.16 }, { w: 'sine', r: 3, g: 0.08, a: 0.003, tau: 0.03 }],
    kick: [{ w: 'sine', r: 1, g: 1, a: 0.002, tau: 0.09, sweep: [2.8, 1, 0.09] }],
    shaker: [{ w: 'noise', g: 1, a: 0.004, tau: 0.022, f: { t: 'highpass', hz: 6500, q: 0.7 } }],
    hat: [{ w: 'noise', g: 1, a: 0.001, tau: 0.011, f: { t: 'highpass', hz: 8500, q: 0.7 } }],
    rim: [{ w: 'noise', g: 1, a: 0.001, tau: 0.028, f: { t: 'bandpass', hz: 1900, q: 1.6 } }],
    bell: [{ w: 'sine', r: 1, g: 1, a: 0.002, tau: 0.5 }, { w: 'sine', r: 2.76, g: 0.3, a: 0.002, tau: 0.12 }, { w: 'sine', r: 5.4, g: 0.1, a: 0.001, tau: 0.04 }],
  };
  // the mix (linear gains on each voice before the master) and the master itself (offline: peaks -10 dBFS, RMS -27)
  const MIX = { master: 0.3, lead: 0.34, bass: 0.3, dyad: 0.075, kick: 0.3, shaker: 0.075, rim: 0.11, hat: 0.07, rise: 0.16, motif: 0.2, fan: 0.3, echo: 0.2, counter: 0.13, bell: 0.09 };
  const KICK_HZ = 55;
  const CAP = 26;
  function voiceEnd(v, len) {   // seconds the voice sounds for a note of `len` seconds
    let e = 0;
    for (const p of v) e = Math.max(e, p.sus ? len + 6 * (p.rel || 0.05) : p.a + 6 * p.tau);
    return e;
  }
  const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
  // the duel's percussion pattern for sixteenth b of the bar -> [[voice, gain]] (shared with the offline renderer)
  function percAt(b, seed) {
    const out = [];
    const kick = b === 0 || b === 8 || (b === 10 && seed % 3 === 0) || (b === 14 && seed % 3 === 1);
    if (kick) out.push(['kick', MIX.kick * (b === 0 ? 1 : 0.8)]);
    if (b % 2 === 0) out.push(['shaker', MIX.shaker * (b % 4 === 2 ? 1 : 0.6)]);
    if (b === 4 || b === 12) out.push(['rim', MIX.rim]);
    return out;
  }
  const PERC = [];   // percAt for every sixteenth and the 3 seed classes, made once
  for (let c = 0; c < 3; c++) { PERC.push([]); for (let b = 0; b < 16; b++) PERC[c].push(percAt(b, c)); }

  const API = { compose, material, modeOf, hash, VOICES, MIX, KICK_HZ, CAP, PERC, voiceEnd, mtof, MODES };
  if (typeof module === 'object' && module.exports) module.exports = API;
  const M = root.M;
  if (!M || !root.document) return;

  // ---------------- the player ----------------
  const T = (es, en, pt) => (M.T ? M.T(es, en, pt) : es);
  const MU = Object.assign(M.music || {}, API);
  M.music = MU;
  if (M.loaded) M.loaded.push('music');
  // sv.music = {heard: {cityId: 1}} (the «♪ city» line shows once per city)
  function svm() {
    const sv = M.sv || {};
    if (!sv.music || typeof sv.music !== 'object') sv.music = {};
    if (!sv.music.heard || typeof sv.music.heard !== 'object') sv.music.heard = {};
    return sv.music;
  }
  function quietly(fn) {   // a promise-returning audio call whose refusal is expected (a later touch tries again)
    try {
      const p = fn();
      if (p && p.catch) p.catch(() => null);
    } catch (e) {
      M.report('music', e);
    }
  }

  const LOOK = 0.16, TICK = 40, BASE = MIX.master;
  const NO_AUDIO = { music: false, vol: 0, ctx: null, ok: false }, PLAIN = { music: true, vol: 1, ctx: null, ok: true };
  let ac = null, own = false, out = null, comp = null, echoIn = null, noise = null;
  let theme = null, step = 0, nextT = 0, tk = 1, timer = 0, on = false, fails = 0, dead = false, held = false;
  let unlocked = false, waiting = false, fade = 0, lastAudio = null, audioAt = 0, isNight = night();
  const flags = { duel: false, tense: false, slow: false, over: false };
  let fanLeft = 0, lastCombo = 0, lastG = null, riseDeg = -1, duckUntil = 0, share = 0, shareT = 0;
  const ends = new Float64Array(CAP);

  function cfgOn() {
    const B = M.B;
    if (!B || !B.cfg) return true;
    try { return B.cfg('city.music', true) !== false; } catch (e) { M.report('music cfg', e); return true; }
  }
  function cfgVol() {
    const B = M.B;
    let v = 1;
    try { v = B && B.cfg ? Number(B.cfg('city.musicVol', 1)) : 1; } catch (e) { M.report('music cfg', e); v = 1; }
    return Number.isFinite(v) ? clamp(v, 0, 2) : 1;
  }
  // the game's switches -> {music, vol, ctx, ok}; a plain browser plays at full volume on its own context
  function readAudio() {
    const B = M.B;
    if (!B) return PLAIN;
    if (!B.audio || !B.holdMusic) return NO_AUDIO;
    try {
      const r = B.audio() || {};
      // hold false = the game's track cannot rest (an older music.js): the city stays silent rather than play over it
      return { music: r.music !== false, vol: clamp(Number(r.vol == null ? 1 : r.vol) || 0, 0, 1), ctx: r.ctx || null, ok: r.hold !== false };
    } catch (e) {
      M.report('music audio', e);
      return NO_AUDIO;
    }
  }
  function audio(now) {
    if (!lastAudio || now - audioAt >= 1000) { lastAudio = readAudio(); audioAt = now; }
    return lastAudio;
  }
  function want(now) {
    if (dead || !theme || !unlocked || document.hidden || !cfgOn()) return false;
    const a = audio(now);
    return a.ok && a.music && a.vol > 0;
  }
  function level(now) { return BASE * audio(now).vol * cfgVol(); }

  // the context: the game's shared one (already unlocked by the «Ciudad» tap), else our own made after a gesture
  function ensure(now) {
    if (ac && ac.state === 'closed') { ac = null; out = null; }
    if (ac) return true;
    let c = audio(now).ctx;
    own = !c;
    if (own) {
      const AC = root.AudioContext || root.webkitAudioContext;
      try { c = AC ? new AC() : null; } catch (e) { M.report('music ctx', e); c = null; }
    }
    if (!c) { dead = true; return false; }
    ac = c;
    build();
    return true;
  }
  function build() {
    comp = ac.createDynamicsCompressor();
    comp.threshold.value = -12; comp.knee.value = 8; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.2;
    out = ac.createGain();
    out.gain.value = 0;
    out.connect(comp);
    comp.connect(ac.destination);
    // the echo (a dotted eighth, a few repeats fading, dull): the lead and the motifs send into it
    echoIn = ac.createGain();
    echoIn.gain.value = MIX.echo;
    const dl = ac.createDelay(1.5), fb = ac.createGain(), lp = ac.createBiquadFilter();
    dl.delayTime.value = theme ? 0.75 * 60 / theme.bpm : 0.45;
    fb.gain.value = 0.3;
    lp.type = 'lowpass'; lp.frequency.value = 2400;
    echoIn.connect(dl); dl.connect(lp); lp.connect(fb); fb.connect(dl); lp.connect(out);
    echoIn.dl = dl;
    const sr = ac.sampleRate, len = Math.round(sr * 0.5), R = rng(12345);
    noise = ac.createBuffer(1, len, sr);
    const d = noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = R() * 2 - 1;
  }
  function unhook() {
    if (!out) return;
    try { comp.disconnect(); } catch (e) { M.report('music unhook', e); }
    if (own && ac && ac.close) quietly(() => ac.close());
    ac = null; out = null; comp = null; echoIn = null; noise = null;
  }

  // a free voice slot (low priority notes give way while the voices are nearly all taken)
  function room(t, endT, pri) {
    let busy = 0, slot = -1, oldest = Infinity, oi = 0;
    for (let i = 0; i < CAP; i++) {
      if (ends[i] <= t) {
        if (slot < 0) slot = i;
        continue;
      }
      busy++;
      if (ends[i] < oldest) { oldest = ends[i]; oi = i; }
    }
    if (!pri && (slot < 0 || busy > CAP - 6)) return false;
    ends[slot < 0 ? oi : slot] = endT;
    return true;
  }
  function source(p, t, f) {
    if (p.w === 'noise') {
      const s = ac.createBufferSource();
      s.buffer = noise;
      return s;
    }
    const s = ac.createOscillator();
    s.type = p.w;
    if (p.sweep) {
      s.frequency.setValueAtTime(f * p.sweep[0], t);
      s.frequency.exponentialRampToValueAtTime(f * p.sweep[1], t + p.sweep[2]);
    } else {
      s.frequency.value = f * p.r;
    }
    return s;
  }
  // one partial: source [-> filter] -> envelope -> the note's bus
  function partial(p, t, f, len, endT, bus) {
    const src = source(p, t, f), env = ac.createGain();
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(p.g, t + p.a);
    env.gain.setTargetAtTime(p.g * (p.sus || 0), t + p.a, p.tau);
    if (p.sus) env.gain.setTargetAtTime(0, t + len, p.rel || 0.05);
    let tail = src;
    if (p.f) {
      tail = ac.createBiquadFilter();
      tail.type = p.f.t; tail.frequency.value = p.f.hz; tail.Q.value = p.f.q;
      src.connect(tail);
    }
    tail.connect(env);
    env.connect(bus);
    if (p.w === 'noise') src.start(t, (t * 7.31) % 0.4);
    else src.start(t);
    src.stop(endT);   // a stopped source and its chain are collected by the browser
  }
  // one note of a voice at time t (ctx clock), frequency f, gain g, length len (s); send = also into the echo
  function note(name, t, f, g, len, pri, send) {
    const v = VOICES[name], endT = t + voiceEnd(v, len);
    if (!room(t, endT, pri)) return;
    const bus = ac.createGain();
    bus.gain.value = g;
    bus.connect(out);
    if (send) bus.connect(echoIn);
    for (const p of v) partial(p, t, f, len, endT, bus);
  }

  // ---------------- one sixteenth ----------------
  function stepLen() { return 60 / (theme.bpm * tk) / 4; }
  function tempoTarget() {
    let k = flags.duel ? 1.1 : 1;
    if (flags.slow) k *= 0.72;
    else if (isNight) k *= 0.84;
    return k;
  }
  function night() { const h = new Date().getHours(); return h >= 22 || h < 7; }
  function lead16(th, s, t, dt, quiet) {
    if (fanLeft > 0) { fanLeft--; return; }   // the fanfare holds the stage
    const A = th.at.lead, k = MIX.lead * (flags.duel ? 0.8 : 1) * (quiet ? 0.85 : 1);
    for (let i = A[s]; i < A[s + 1]; i++) {
      const e = th.lead[i];
      note(th.inst, t, mtof(e[2]), k * e[3], e[1] * dt, true, true);
      if (!quiet) grown(th, e, s, t, dt);
    }
  }
  // the city's music grows with the player's share of it: from 30 % of its blocks a second voice a third below on the
  // half bars, from 60 % a bell an octave up on each phrase's first note, the whole city = a soft shaker on the map too
  function grown(th, e, s, t, dt) {
    if (share >= 0.3 && s % 8 === 0) note(th.inst, t, mtof(midiOf(th.scale, e[4] - 2, th.tonic)), MIX.counter * e[3], Math.min(e[1], 8) * dt, false, false);
    if (share >= 0.6 && s % 64 === 0) note('bell', t, mtof(e[2] + 12), MIX.bell, dt * 4, false, true);
  }
  function bass16(th, s, t, dt, quiet) {
    const A = th.at.bass;
    if (quiet) {   // the night and the report: one long root a bar
      if (s % 16 === 0 && A[s] < A[s + 1]) note('bass', t, mtof(th.bass[A[s]][2]), MIX.bass * 0.8, 15 * dt, true, false);
      return;
    }
    for (let i = A[s]; i < A[s + 1]; i++) {
      const e = th.bass[i];
      note('bass', t, mtof(e[2]), MIX.bass * e[3], e[1] * dt * 0.92, true, false);
    }
  }
  function comp16(th, s, t, dt) {
    const A = th.at.comp;
    for (let i = A[s]; i < A[s + 1]; i++) {
      const e = th.comp[i];
      for (const m of e[2]) note('dyad', t, mtof(m), MIX.dyad * e[3], e[1] * dt, false, false);
    }
  }
  // the last 10 s: tight sixteenth hats + a line that climbs with the clock (one note a beat)
  function tense16(th, b, t, dt) {
    note('hat', t, 1, MIX.hat * (b % 4 === 0 ? 1 : 0.55), 0.03, true, false);
    if (b % 4 !== 0 || riseDeg < 0) return;
    const m = midiOf(th.scale, riseDeg, th.bassBase + 12);
    note(th.inst, t, mtof(m), MIX.rise * (0.6 + riseDeg * 0.05), dt * 3, true, false);
  }
  function play16(s, t) {
    const th = theme, dt = stepLen(), quiet = flags.slow || isNight, b = s % 16, fight = flags.duel && !flags.over;
    lead16(th, s, t, dt, quiet);
    bass16(th, s, t, dt, quiet);
    if (!quiet) comp16(th, s, t, dt);
    if (!quiet && !flags.duel && share >= 1 && b % 2 === 0) note('shaker', t, 1, MIX.shaker * (b % 4 === 2 ? 0.6 : 0.35), 0.05, false, false);
    if (fight) for (const q of PERC[th.seed % 3][b]) note(q[0], t, q[0] === 'kick' ? KICK_HZ : 1, q[1], 0.2, q[0] === 'kick', false);
    if (fight && flags.tense) tense16(th, b, t, dt);
  }

  // ---------------- the scheduler ----------------
  function schedule() {
    const ct = ac.currentTime, until = ct + LOOK;
    if (nextT < ct + 0.01) nextT = ct + 0.03;   // first step, or the timer slept (throttled): no burst of late notes
    for (let guard = 0; nextT < until && guard < 16; guard++) {
      play16(step, nextT);
      tk += (tempoTarget() - tk) * 0.08;
      nextT += stepLen();
      step = (step + 1) % theme.steps;
    }
  }
  function pump() {
    timer = 0;
    if (!on) return;
    timer = setTimeout(pump, TICK);
    try {
      const now = performance.now();
      if (!want(now)) { stop(); return; }
      if (ac.state !== 'running') { nextT = 0; return; }   // the system or an ad holds the context: wait
      poll();
      master(now);
      schedule();
      fails = 0;
    } catch (e) {
      M.report('music', e);
      fails++;
      if (fails >= 3) { dead = true; stop(); }
    }
  }
  // the master: the level, the fade-in, a dip under the end-of-duel stinger
  function master(now) {
    const duck = now < duckUntil, g = level(now) * (duck ? 0.35 : 1);
    if (Math.abs(g - fade) <= 0.002) return;
    out.gain.setTargetAtTime(g, ac.currentTime, duck ? 0.08 : 0.5);
    fade = g;
  }
  // what the duel is doing now (read from M.duel.G each tick: no hooks inside duel.js)
  function poll() {
    const D = M.duel, G = D && D.G, live = !!(G && M.scene === 'duel' && G.ready && !G.practice);
    if (G !== lastG) { lastG = G; lastCombo = 0; }
    flags.duel = live;
    const over = live && !!G.over;
    if (over && !flags.over) duckUntil = performance.now() + 1300;   // the game's win / fail stinger is heard alone
    flags.over = over;
    flags.tense = live && !over && G.time <= 10;
    riseDeg = flags.tense ? clamp(Math.floor((10 - G.time) * 0.9), 0, 9) : -1;
    const cb = live && G.combo ? G.combo[1] || 0 : 0;
    if (cb > lastCombo) motif(cb);
    lastCombo = cb;
  }

  // a line or a combo: a short arpeggio of the chord heard now, an octave up from a combo of 3
  function motif(cb) {
    if (!on || !ac || !theme) return;
    const th = theme, dt = stepLen(), t = Math.max(nextT, ac.currentTime + 0.02);
    const ch = th.chords[Math.floor(step / 16) % th.chords.length] || 0, k = Math.min(5, 1 + (cb || 1));
    const degs = [ch, ch + 2, ch + 4, ch + 7, ch + 9], up = cb >= 3 ? 12 : 0;
    for (let i = 0; i < k; i++) note(th.inst, t + i * dt, mtof(midiOf(th.scale, degs[i], th.tonic) + up), MIX.motif * (0.75 + i * 0.07), dt * 1.5, true, true);
  }
  // the city's fanfare: its theme's first four notes, a sixth below each, a tonic chord and a soft kick to end
  function fanfare() {
    if (!on || !ac || !theme) return;
    const th = theme, dt = 60 / (th.bpm * 1.15) / 4, last = th.fan.length - 1;
    let t = Math.max(nextT, ac.currentTime + 0.03), s = 0;
    th.fan.forEach((f, i) => {
      const len = (i === last ? 6 : f[1]) * dt;
      note(th.inst, t, mtof(f[0]), MIX.fan, len, true, true);
      note(th.inst, t, mtof(f[0] - 8 - (i % 2)), MIX.fan * 0.45, len, true, false);
      t += f[1] * dt;
      s += f[1];
    });
    for (const iv of [0, 4, 7]) note('dyad', t, mtof(th.tonic + iv), MIX.fan * 0.5, dt * 8, true, true);
    note('bass', t, mtof(th.bassBase), MIX.bass, dt * 8, true, false);
    note('kick', t, KICK_HZ, MIX.kick * 0.8, 0.2, true, false);
    fanLeft = Math.ceil((step + s + 8) / 16) * 16 - step;   // the melody rests while it sounds, back on a bar line
  }

  // ---------------- start / stop ----------------
  function hold(v) {
    if (held === v || !M.B || !M.B.holdMusic) return;
    held = v;
    try { M.B.holdMusic(v); } catch (e) { M.report('music hold', e); }
  }
  function start() {
    const now = performance.now();
    if (on || !want(now) || !ensure(now)) return;
    if (ac.state === 'suspended' && own) quietly(() => ac.resume());
    on = true;
    fade = 0;
    out.gain.cancelScheduledValues(ac.currentTime);
    out.gain.setValueAtTime(0, ac.currentTime);
    nextT = 0;
    hold(true);
    hello();
    pump();
  }
  function stop(keepHold) {
    if (timer) { clearTimeout(timer); timer = 0; }
    const was = on;
    on = false;
    if (was && out && ac && ac.state !== 'closed') {
      out.gain.cancelScheduledValues(ac.currentTime);
      out.gain.setTargetAtTime(0, ac.currentTime, 0.12);
      fade = 0;
    }
    if (own && ac && ac.state === 'running') setTimeout(() => { if (!on && ac && own && ac.suspend) quietly(() => ac.suspend()); }, 600);
    // the game's track comes back when the city's theme is switched off for good (not for a trip to the background)
    if (!keepHold && !document.hidden && (dead || !cfgOn() || !audio(performance.now()).music)) hold(false);
  }
  // «♪ <city>» the first time each city's theme plays
  function hello() {
    const ftue = M.ftue && M.ftue.step && M.ftue.step !== 'done';
    if (!on || !theme || ftue || svm().heard[theme.id]) return;
    svm().heard[theme.id] = 1;
    M.saveSoon();
    const name = M.cities && M.cities.name ? M.cities.name(theme.id) : theme.id;
    const show = () => { if (M.toast && M.scene !== 'duel') M.toast(T('Música de ' + name, name + ' music', 'Música de ' + name), 2200); };
    const el = M.$ && M.$('toast');
    setTimeout(show, el && el.classList.contains('mu-open') ? 2600 : 0);
    if (M.B && M.B.track) M.B.track('music', { city: theme.id, mode: theme.mode, bpm: theme.bpm });
  }
  const cache = {};
  function load(id) {
    if (!id || !M.C) return;
    if (!cache[id]) {
      try { cache[id] = compose(id, M.C); } catch (e) { M.report('music compose', e); return; }
    }
    const th = cache[id];
    if (theme === th) return;
    const was = on;
    if (was) stop(true);
    theme = th;
    step = 0; tk = 1; fanLeft = 0;
    if (echoIn && echoIn.dl) echoIn.dl.delayTime.value = 0.75 * 60 / th.bpm;
    setTimeout(start, was ? 400 : 0);
  }

  // the first gesture (autoplay policy); every later touch also wakes a context the system stopped
  function gesture() {
    if (!unlocked) {
      unlocked = true;
      if (waiting) return;
      waiting = true;
      // after the frame that shows the tap's result: opening an audio device can hold the main thread
      requestAnimationFrame(() => setTimeout(() => { waiting = false; start(); }, 0));
      return;
    }
    // a context the system stopped ('suspended', 'interrupted') wakes on a touch (the game's shared one too: its own
    // holds, an ad or a hidden page, take no touches)
    if (on && ac && ac.state !== 'running' && ac.state !== 'closed') quietly(() => ac.resume());
    if (!on) start();
  }
  for (const n of ['pointerup', 'touchend', 'keydown']) document.addEventListener(n, gesture, { capture: true, passive: true });

  function bye() { stop(true); hold(false); unhook(); }
  // the player's share of this city's playable blocks (the style hooks know the server's map too), counted after the
  // event that changed it (one count per burst)
  function recount() {
    shareT = 0;
    const play = M.play || [];
    let n = 0;
    for (const k of play) if (M.blockStyle(k).mine) n++;
    share = play.length ? n / play.length : 0;
  }
  function recountSoon() { if (!shareT) shareT = setTimeout(recount, 300); }
  for (const ev of ['city:loaded', 'block:won', 'block:lost', 'world:sync']) M.on(ev, recountSoon);
  M.on('city:loaded', (e) => load((e && e.id) || M.sv.city));
  M.on('boot', () => {
    // the game's shared context already runs (the «Ciudad» tap unlocked it): no gesture needed then
    const a = audio(performance.now());
    if (a.ctx && a.ctx.state === 'running') unlocked = true;
  });
  M.on('hide', () => stop(true));
  M.on('resume', () => { lastAudio = null; isNight = night(); start(); });
  M.on('ftue', (e) => { if (e && e.step === 'done') setTimeout(hello, 3000); });
  M.on('close', bye);
  root.addEventListener('pagehide', bye);
  M.on('duel:start', () => { lastCombo = 0; });
  // the fanfare plays as the won block's buildings rise over the city (sounds.js leaves its capture jingle to it)
  M.on('duel:done', (e) => { if (e && e.won) fanfare(); });
  M.on('sheet:open', (e) => { flags.slow = !!(e && e.opt && e.opt.cls === 'wo-sheet'); });   // the war report / season: slow
  M.on('sheet:close', () => { flags.slow = false; });
  M.on('tick:minute', () => { lastAudio = null; isNight = night(); if (!on) start(); });

  MU.on = () => on;
  MU.play = (id) => { if (id && id !== (theme && theme.id)) load(id); else start(); };
  MU.stop = () => stop();
  MU.motif = motif;
  MU.fanfare = fanfare;
  MU.mood = (name, v) => { if (name in flags) flags[name] = !!v; };
  MU.state = () => ({ on, dead, held, unlocked, own, ctx: ac ? ac.state : null, city: theme && theme.id, mode: theme && theme.mode,
    bpm: theme && Math.round(theme.bpm * tk), bars: theme && theme.bars, step, flags: { ...flags }, night: isNight, share, level: fade, txt: T('Música', 'Music') });
})();
