// The body and its brain. Runs unchanged in the page, in the Web Worker and in node.
// A tree of 12 rigid parts, 26 degrees of freedom, solved in reduced coordinates (composite inertia + sparse LTL factor),
// ground contact and joint motors solved implicitly. Units: a body 1.56 high, g = 9.81. A giant S times larger lives sqrt(S) times slower.
function SimLib() {
  'use strict';
  const N = 26, NB = 12, G = 9.81, DT = 1 / 200, KP = 26000, KD = 900;
  // part, parent, joint anchor in the parent, axes of its joints (0 x, 1 y, 2 z)
  const PARTS = [
    ['torso', -1, [0, 0, 0], []],
    ['head', 0, [0, .42, .01], [1, 0]],
    ['armUL', 0, [.225, .345, 0], [0, 2]], ['armLL', 2, [0, -.2, 0], [0]],
    ['armUR', 0, [-.225, .345, 0], [0, 2]], ['armLR', 4, [0, -.2, 0], [0]],
    ['legUL', 0, [.115, 0, 0], [1, 2, 0]], ['legLL', 6, [0, -.29, 0], [0]], ['footL', 7, [0, -.28, 0], [0, 2]],
    ['legUR', 0, [-.115, 0, 0], [1, 2, 0]], ['legLR', 9, [0, -.29, 0], [0]], ['footR', 10, [0, -.28, 0], [0, 2]],
  ];
  const PIDX = {}; PARTS.forEach((p, i) => PIDX[p[0]] = i);
  const HAND = [0, -.25, 0], ANK = .1, FOOT = { b: -.1, f: .19, w: .085 }, HIPH = .29 + .28 + ANK;
  // contact points: [part, x, y, z, radius]
  const CP = [];
  for (const f of [8, 11]) for (const z of [FOOT.b, FOOT.f]) for (const x of [-FOOT.w, FOOT.w]) CP.push([f, x, -ANK, z, 0]);
  for (const [z, y, x] of [[-.09, -.02, .1], [-.09, -.02, -.1], [-.15, .2, 0], [.15, .2, 0], [.08, -.04, 0], [0, .3, .2], [0, .3, -.2]]) CP.push([0, x, y, z, .06]);
  CP.push([1, 0, .2, -.02, .19], [1, 0, .2, .05, .18]);
  for (const a of [3, 5]) CP.push([a, 0, -.25, 0, .05], [a, 0, 0, 0, .05]);
  for (const k of [7, 10]) CP.push([k, 0, 0, .02, .07]);
  // dof layout: the parent dof, the axis, and the first and last dof of every part
  const D0 = [], D1 = [], AX = new Int8Array(N), LAM = new Int8Array(N), LAST = [5];
  for (let i = 0; i < 6; i++) LAM[i] = i - 1;
  const layTree = () => {
    let d = 6;
    for (let b = 0; b < NB; b++) {
      D0[b] = d;
      if (b) { let l = LAST[PARTS[b][1]]; for (const a of PARTS[b][3]) { LAM[d] = l; l = d; AX[d] = a; d++; } LAST[b] = l; }
      D1[b] = d;
    }
  };
  layTree();
  const NC = CP.length;
  // joint index names
  const J = { neckY: 6, neckP: 7, shLP: 8, shLR: 9, elL: 10, shRP: 11, shRR: 12, elR: 13, L: { y: 14, r: 15, p: 16, k: 17, ap: 18, ar: 19 }, R: { y: 20, r: 21, p: 22, k: 23, ap: 24, ar: 25 } };
  // what can be learned: name, clumsy start, size of one search step, min, max
  const TH = [
    ['T', .5, .05, .26, .9], ['A', .75, .1, .1, 1.3], ['E', .3, .08, -.1, .8], ['K', 1.0, .15, .3, 1.9], ['lean', .05, .04, -.12, .35],
    ['cd', 0, .15, -.6, 1.6], ['cv', 0, .08, -.2, .9], ['w', .05, .04, 0, .3], ['cdl', 0, .2, -.6, 1.8], ['cvl', 0, .1, -.2, 1.1],
    ['sk', .12, .05, 0, .5], ['push', .1, .08, -.2, .6], ['toe', -.1, .08, -.5, .3], ['tg', .7, .15, .3, 2.2], ['ap', 0, .15, -.5, 1.5],
    ['ar', 0, .15, -.5, 1.5], ['sway', 0, .04, -.25, .25], ['arm', .5, .15, 0, 1.4], ['dT', 0, .02, -.12, .12], ['dA', 0, .05, -.3, .3], ['dW', 0, .03, -.2, .2], ['kE', .12, .06, 0, .5], ['br', .25, .1, 0, .9]];
  // two directions in which walks were found on other bodies beforehand: a hint of where to look, not a walk
  const HINT = [[0.0204,-0.0246,-0.0697,0.1696,0.0043,-0.0309,0.0843,-0.0045,-0.04,0.0958,-0.0038,0.018,0.0041,0.2539,0.1498,-0.0129,-0.0059,-0.0279,0,0,0,-0.0132,0.0817],[0.0662,0.0285,-0.0163,0.0236,-0.0331,-0.0289,0.0376,-0.0037,-0.0327,0.006,-0.0224,-0.035,0.0124,0.0089,0.0635,-0.0658,0.0054,0.0243,0,0,0,0.0059,-0.0138]];
  const NP = TH.length, TI = {}; TH.forEach((t, i) => TI[t[0]] = i);
  const clumsy = () => TH.map(t => t[1]);
  const clampT = t => { for (let i = 0; i < NP; i++) { t[i] = Math.min(TH[i][4], Math.max(TH[i][3], t[i])); } return t; };

  // a plain body with the volumes of its parts, in case no houses are given
  const REF = { torso: .040, head: .030, armUL: .0032, armLL: .0036, legUL: .0080, legLL: .0072, footL: .0062 }, LUMPS = { torso: 6, head: 3 };
  const CEN = { torso: [0, .2, 0], head: [0, .19, .01], armU: [0, -.1, 0], armL: [0, -.13, 0], legU: [0, -.145, 0], legL: [0, -.14, 0], foot: [0, -.055, .045] };
  const cen = n => CEN[n] || CEN[n.slice(0, -1)];
  // lumps: [{part, m, c:[x,y,z], s:[sx,sy,sz]}] -> masses, centres and inertias, added up from every building
  function makeBody(lumps) {
    const m = new Float64Array(NB), c = new Float64Array(NB * 3), I = new Float64Array(NB * 6); let tot = 0; lumps.forEach(l => tot += l.m);
    const k = 75 / tot;
    for (const l of lumps) { const b = PIDX[l.part], w = l.m * k; m[b] += w; for (let i = 0; i < 3; i++) c[b * 3 + i] += w * l.c[i]; }
    for (let b = 0; b < NB; b++) for (let i = 0; i < 3; i++) c[b * 3 + i] /= m[b] || 1;
    for (const l of lumps) { const b = PIDX[l.part], w = l.m * k, x = l.c[0] - c[b * 3], y = l.c[1] - c[b * 3 + 1], z = l.c[2] - c[b * 3 + 2], [sx, sy, sz] = l.s, q = b * 6;
      I[q] += w * ((sy * sy + sz * sz) / 12 + y * y + z * z); I[q + 1] += w * ((sx * sx + sz * sz) / 12 + x * x + z * z); I[q + 2] += w * ((sx * sx + sy * sy) / 12 + x * x + y * y);
      I[q + 3] -= w * x * y; I[q + 4] -= w * x * z; I[q + 5] -= w * y * z; }
    for (let b = 0; b < NB; b++) for (let i = 0; i < 3; i++) I[b * 6 + i] += m[b] * .0006 + .002;
    return { m, c, I, tot };
  }
  function plainBody(rnd, spread = 0) {   // rnd: 0..1 generator. Used to prepare the starting point on many bodies
    const L = []; const f = () => spread ? Math.exp(spread * (rnd() * 2 - 1)) : 1;
    for (const p of PARTS) { const n = p[0], base = REF[n] || REF[n.slice(0, -1) + 'L'], c = cen(n), r = Math.cbrt(base);
      const k = LUMPS[n] || 2;
      for (let i = 0; i < k; i++) L.push({ part: n, m: base / k * f(), c: c.map((v, j) => v + (spread ? (rnd() - .5) * r * .35 : 0)), s: [r, r, r] }); }
    return makeBody(L);
  }

  // eslint-disable-next-line unicorn/consistent-function-scoping -- the worker runs the text of SimLib alone: all it uses is inside
  const cl = (x, a, b) => { if (x < a) { return a; } return x > b ? b : x; }, ss = x => { x = cl(x, 0, 1); return x * x * (3 - 2 * x); };
  // Nothing is created while a body moves: step() works on the arrays made here, and pt() / ptv() fill the array they are given
  class Sim {
    constructor(body, theta) {
      this.body = body; this.th = theta ? [...theta] : clumsy();
      this.q = new Float64Array(N); this.v = new Float64Array(N); this.pos = [0, HIPH, 0]; this.quat = [0, 0, 0, 1];
      this.R = new Float64Array(NB * 9); this.P = new Float64Array(NB * 3); // world pose of every part
      this.S = new Float64Array(N * 6); this.H = new Float64Array(N * N); this.rhs = new Float64Array(N);
      this.bv = new Float64Array(NB * 6); this.ba = new Float64Array(NB * 6); this.bf = new Float64Array(NB * 6); this.cI = new Float64Array(NB * 10);
      this.kp = new Float64Array(N); this.kd = new Float64Array(N); this.des = new Float64Array(N); this.tau = new Float64Array(N); this.lim = new Float64Array(N);
      this.fn = new Float64Array(CP.length); this.ct = new Float64Array(CP.length * 3); this.com = [0, 0, 0]; this.cv = [0, 0, 0];
      this.load = [0, 0]; this.mode = 'stand'; this.hold = { a: 0, up: [.5, .5], g: null, f: [0, 0, 0, 0, 0, 0], lead: .1 }; this.heading = 0; this.turn = 0;
      this.JJ = CP.map(() => [0, 1, 2].map(() => new Float64Array(N))); this.st = 0; this.ph = 0; this.sw = 0; this.look = [0, 0]; this.t = 0; this.steps = []; this.lastStrike = 0; this.pose = {}; this.reach = [0, 0]; this.go = 1; this.ev = []; this.wave = 0;
      this.aim = { yaw: 0, f: [0, 0], l: [0, 0], pitch: 0, roll: 0, dy: 0, wx: 0, wz: 0 };   // the attitude, written again every step
      this.p3 = [0, 0, 0]; this.w3 = [0, 0, 0]; this.f3 = [0, 0, 0]; this.led = [0, 0, 0, 0];
      this.nAct = 0; this.actI = new Int32Array(NC); this.actKD = new Float64Array(NC); this.actDep = new Float64Array(NC);
      this.fk();
    }
    reset(x = 0, z = 0, heading = 0) {
      this.wide = 0; this.split = [0, 0]; this.stop = false; this.go = 1; this.q.fill(0); this.v.fill(0); this.pos = [x, HIPH - .004, z]; this.heading = heading; this.quat = [0, Math.sin(heading / 2), 0, Math.cos(heading / 2)]; this.fn.fill(0); this.steps = []; this.hold.g = null; this.mode = 'stand'; this.ph = 0; this.sw = 0; this.modeT = 0;
      for (const s of [J.L, J.R]) { this.q[s.p] = -.06; this.q[s.k] = .12; this.q[s.ap] = -.06; }
      this.q[J.shLR] = .15; this.q[J.shRR] = -.15; this.fk(); let lo = 9;
      for (let i = 0; i < 8; i++) { lo = Math.min(lo, this.pt(CP[i][0], CP[i][1], CP[i][2], CP[i][3], this.p3)[1]); }
      this.pos[1] -= lo + .003; this.fk(); this.att = this.attitude(); return this; }
    // where a point of part b is in the world. o: the array to fill (a new one when none is given)
    pt(b, x, y, z, o = [0, 0, 0]) { const R = this.R, P = this.P, r = b * 9, p = b * 3; o[0] = P[p] + R[r] * x + R[r + 1] * y + R[r + 2] * z; o[1] = P[p + 1] + R[r + 3] * x + R[r + 4] * y + R[r + 5] * z; o[2] = P[p + 2] + R[r + 6] * x + R[r + 7] * y + R[r + 8] * z; return o; }
    fk() {
      const { R, P, S, q, quat, pos } = this, x = quat[0], y = quat[1], z = quat[2], w = quat[3];
      R[0] = 1 - 2 * (y * y + z * z); R[1] = 2 * (x * y - w * z); R[2] = 2 * (x * z + w * y); R[3] = 2 * (x * y + w * z); R[4] = 1 - 2 * (x * x + z * z); R[5] = 2 * (y * z - w * x); R[6] = 2 * (x * z - w * y); R[7] = 2 * (y * z + w * x); R[8] = 1 - 2 * (x * x + y * y);
      P[0] = pos[0]; P[1] = pos[1]; P[2] = pos[2];
      for (let b = 1; b < NB; b++) {
        const pb = PARTS[b][1], a = PARTS[b][2], r = pb * 9, k = b * 9, p = b * 3, o = pb * 3;
        const px = P[o] + R[r] * a[0] + R[r + 1] * a[1] + R[r + 2] * a[2], py = P[o + 1] + R[r + 3] * a[0] + R[r + 4] * a[1] + R[r + 5] * a[2], pz = P[o + 2] + R[r + 6] * a[0] + R[r + 7] * a[1] + R[r + 8] * a[2];
        P[p] = px; P[p + 1] = py; P[p + 2] = pz;
        for (let i = 0; i < 9; i++) R[k + i] = R[r + i];
        const ox = px - pos[0], oy = py - pos[1], oz = pz - pos[2];
        for (let d = D0[b]; d < D1[b]; d++) { const e = AX[d], s = d * 6, u = R[k + e], v = R[k + 3 + e], t = R[k + 6 + e];
          S[s] = u; S[s + 1] = v; S[s + 2] = t; S[s + 3] = oy * t - oz * v; S[s + 4] = oz * u - ox * t; S[s + 5] = ox * v - oy * u;
          const c = Math.cos(q[d]), n = Math.sin(q[d]), e1 = (e + 1) % 3, e2 = (e + 2) % 3;
          for (let i = 0; i < 9; i += 3) { const A = R[k + i + e1], B = R[k + i + e2]; R[k + i + e1] = A * c + B * n; R[k + i + e2] = B * c - A * n; } }
      }
    }
    force(b, p, f) {   // outside force f at world point p on part b
      const x = p[0] - this.pos[0], y = p[1] - this.pos[1], z = p[2] - this.pos[2], n0 = y * f[2] - z * f[1], n1 = z * f[0] - x * f[2], n2 = x * f[1] - y * f[0], S = this.S, r = this.rhs;
      for (let i = LAST[b]; i > 5; i = LAM[i]) { const s = i * 6; r[i] += S[s] * n0 + S[s + 1] * n1 + S[s + 2] * n2 + S[s + 3] * f[0] + S[s + 4] * f[1] + S[s + 5] * f[2]; }
      r[0] += n0; r[1] += n1; r[2] += n2; r[3] += f[0]; r[4] += f[1]; r[5] += f[2];
    }
    ptv(b, p, o = [0, 0, 0]) { const v = this.bv, k = b * 6, x = p[0] - this.pos[0], y = p[1] - this.pos[1], z = p[2] - this.pos[2]; o[0] = v[k + 3] + v[k + 1] * z - v[k + 2] * y; o[1] = v[k + 4] + v[k + 2] * x - v[k] * z; o[2] = v[k + 5] + v[k] * y - v[k + 1] * x; return o; }
    kin() {   // velocities, bias forces, composite inertia
      const { R, P, S, v, bv, ba, bf, cI, pos, body, com, cv } = this, { m, c, I } = body;
      bv.fill(0); ba.fill(0);
      for (let i = 0; i < 6; i++) bv[i] = v[i];
      ba[4] = G; let tm = 0, M0 = 0, M1 = 0, M2 = 0, C0 = 0, C1 = 0, C2 = 0;
      for (let b = 0; b < NB; b++) {
        const k = b * 6;
        if (b) { const p = PARTS[b][1] * 6; for (let i = 0; i < 6; i++) { bv[k + i] = bv[p + i]; ba[k + i] = ba[p + i]; }
          for (let d = D0[b]; d < D1[b]; d++) { const s = d * 6, u = v[d], wx = bv[k], wy = bv[k + 1], wz = bv[k + 2], x = bv[k + 3], y = bv[k + 4], z = bv[k + 5], a0 = S[s], a1 = S[s + 1], a2 = S[s + 2], s3 = S[s + 3], s4 = S[s + 4], s5 = S[s + 5];
            ba[k] += u * (wy * a2 - wz * a1); ba[k + 1] += u * (wz * a0 - wx * a2); ba[k + 2] += u * (wx * a1 - wy * a0);
            ba[k + 3] += u * (wy * s5 - wz * s4 + y * a2 - z * a1); ba[k + 4] += u * (wz * s3 - wx * s5 + z * a0 - x * a2); ba[k + 5] += u * (wx * s4 - wy * s3 + x * a1 - y * a0);
            for (let i = 0; i < 6; i++) bv[k + i] += S[s + i] * u; } }
        const r = b * 9, cx = c[b * 3], cy = c[b * 3 + 1], cz = c[b * 3 + 2], mb = m[b];
        const x = P[b * 3] - pos[0] + R[r] * cx + R[r + 1] * cy + R[r + 2] * cz, y = P[b * 3 + 1] - pos[1] + R[r + 3] * cx + R[r + 4] * cy + R[r + 5] * cz, z = P[b * 3 + 2] - pos[2] + R[r + 6] * cx + R[r + 7] * cy + R[r + 8] * cz;
        // world inertia about the common origin
        const q = b * 6, i0 = I[q], i1 = I[q + 1], i2 = I[q + 2], i3 = I[q + 3], i4 = I[q + 4], i5 = I[q + 5];
        const r0 = R[r], r1 = R[r + 1], r2 = R[r + 2], r3 = R[r + 3], r4 = R[r + 4], r5 = R[r + 5], r6 = R[r + 6], r7 = R[r + 7], r8 = R[r + 8];
        const a0 = r0 * i0 + r1 * i3 + r2 * i4, a1 = r0 * i3 + r1 * i1 + r2 * i5, a2 = r0 * i4 + r1 * i5 + r2 * i2, b0 = r3 * i0 + r4 * i3 + r5 * i4, b1 = r3 * i3 + r4 * i1 + r5 * i5, b2 = r3 * i4 + r4 * i5 + r5 * i2, c0 = r6 * i0 + r7 * i3 + r8 * i4, c1 = r6 * i3 + r7 * i1 + r8 * i5, c2 = r6 * i4 + r7 * i5 + r8 * i2;
        const Ixx = a0 * r0 + a1 * r1 + a2 * r2 + mb * (y * y + z * z), Iyy = b0 * r3 + b1 * r4 + b2 * r5 + mb * (x * x + z * z), Izz = c0 * r6 + c1 * r7 + c2 * r8 + mb * (x * x + y * y), Ixy = a0 * r3 + a1 * r4 + a2 * r5 - mb * x * y, Ixz = a0 * r6 + a1 * r7 + a2 * r8 - mb * x * z, Iyz = b0 * r6 + b1 * r7 + b2 * r8 - mb * y * z;
        const o = b * 10, hx = mb * x, hy = mb * y, hz = mb * z; cI[o] = mb; cI[o + 1] = hx; cI[o + 2] = hy; cI[o + 3] = hz; cI[o + 4] = Ixx; cI[o + 5] = Iyy; cI[o + 6] = Izz; cI[o + 7] = Ixy; cI[o + 8] = Ixz; cI[o + 9] = Iyz;
        const wx = bv[k], wy = bv[k + 1], wz = bv[k + 2], vx = bv[k + 3], vy = bv[k + 4], vz = bv[k + 5], e0 = ba[k], e1 = ba[k + 1], e2 = ba[k + 2], e3 = ba[k + 3], e4 = ba[k + 4], e5 = ba[k + 5];
        const m0 = Ixx * wx + Ixy * wy + Ixz * wz + hy * vz - hz * vy, m1 = Ixy * wx + Iyy * wy + Iyz * wz + hz * vx - hx * vz, m2 = Ixz * wx + Iyz * wy + Izz * wz + hx * vy - hy * vx, m3 = mb * vx + wy * hz - wz * hy, m4 = mb * vy + wz * hx - wx * hz, m5 = mb * vz + wx * hy - wy * hx;
        bf[k] = Ixx * e0 + Ixy * e1 + Ixz * e2 + hy * e5 - hz * e4 + wy * m2 - wz * m1 + vy * m5 - vz * m4; bf[k + 1] = Ixy * e0 + Iyy * e1 + Iyz * e2 + hz * e3 - hx * e5 + wz * m0 - wx * m2 + vz * m3 - vx * m5; bf[k + 2] = Ixz * e0 + Iyz * e1 + Izz * e2 + hx * e4 - hy * e3 + wx * m1 - wy * m0 + vx * m4 - vy * m3;
        bf[k + 3] = mb * e3 + e1 * hz - e2 * hy + wy * m5 - wz * m4; bf[k + 4] = mb * e4 + e2 * hx - e0 * hz + wz * m3 - wx * m5; bf[k + 5] = mb * e5 + e0 * hy - e1 * hx + wx * m4 - wy * m3;
        tm += mb; C0 += hx; C1 += hy; C2 += hz; M0 += m3; M1 += m4; M2 += m5;
      }
      com[0] = C0 / tm + pos[0]; com[1] = C1 / tm + pos[1]; com[2] = C2 / tm + pos[2]; cv[0] = M0 / tm; cv[1] = M1 / tm; cv[2] = M2 / tm;
    }
    step() {
      this.kin(); this.rhs.fill(0); this.kp.fill(0); this.kd.fill(0); this.tau.fill(0); this.control();
      this.mass(); this.motors(); this.ground(); this.solve(); this.press(); this.integrate();
      this.t += DT; this.fk();
    }
    mass() {   // the mass matrix
      const { S, H, rhs, bf, cI } = this; H.fill(0);
      for (let b = NB - 1; b > 0; b--) { const p = PARTS[b][1];
        for (let d = D1[b] - 1; d >= D0[b]; d--) { const s = d * 6, o = b * 10, a = S[s], e = S[s + 1], f = S[s + 2], x = S[s + 3], y = S[s + 4], z = S[s + 5], mb = cI[o], hx = cI[o + 1], hy = cI[o + 2], hz = cI[o + 3];
          const n0 = cI[o + 4] * a + cI[o + 7] * e + cI[o + 8] * f + hy * z - hz * y, n1 = cI[o + 7] * a + cI[o + 5] * e + cI[o + 9] * f + hz * x - hx * z, n2 = cI[o + 8] * a + cI[o + 9] * e + cI[o + 6] * f + hx * y - hy * x, f0 = mb * x + e * hz - f * hy, f1 = mb * y + f * hx - a * hz, f2 = mb * z + a * hy - e * hx;
          for (let j = d; j > 5; j = LAM[j]) { const t = j * 6; H[d * N + j] = S[t] * n0 + S[t + 1] * n1 + S[t + 2] * n2 + S[t + 3] * f0 + S[t + 4] * f1 + S[t + 5] * f2; }
          const w = d * N; H[w] = n0; H[w + 1] = n1; H[w + 2] = n2; H[w + 3] = f0; H[w + 4] = f1; H[w + 5] = f2;
          const k = b * 6; rhs[d] -= S[s] * bf[k] + S[s + 1] * bf[k + 1] + S[s + 2] * bf[k + 2] + S[s + 3] * bf[k + 3] + S[s + 4] * bf[k + 4] + S[s + 5] * bf[k + 5]; }
        for (let i = 0; i < 10; i++) cI[p * 10 + i] += cI[b * 10 + i];
        for (let i = 0; i < 6; i++) bf[p * 6 + i] += bf[b * 6 + i];
      }
      const mb = cI[0], hx = cI[1], hy = cI[2], hz = cI[3]; H[0] = cI[4]; H[N] = cI[7]; H[N + 1] = cI[5]; H[2 * N] = cI[8]; H[2 * N + 1] = cI[9]; H[2 * N + 2] = cI[6];
      H[3 * N + 1] = hz; H[3 * N + 2] = -hy; H[4 * N] = -hz; H[4 * N + 2] = hx; H[5 * N] = hy; H[5 * N + 1] = -hx; H[3 * N + 3] = mb; H[4 * N + 4] = mb; H[5 * N + 5] = mb;
      for (let i = 0; i < 6; i++) rhs[i] -= bf[i];
    }
    motors() {   // implicit, with the stops of the joints
      const { H, rhs, v, q, kp, kd, des, tau, lim } = this;
      for (let i = 6; i < N; i++) { const ii = i * N + i; let t = kp[i] * (des[i] - q[i] - DT * v[i]) - kd[i] * v[i]; if (Math.abs(t) > lim[i]) { t = Math.sign(t) * lim[i]; } else { H[ii] += DT * (kd[i] + DT * kp[i]); }
        const lo = LIM[i][0], hi = LIM[i][1]; if (q[i] < lo) { t += 900 * (lo - q[i]) - 20 * v[i]; H[ii] += DT * 20; } else if (q[i] > hi) { t += 900 * (hi - q[i]) - 20 * v[i]; H[ii] += DT * 20; }
        rhs[i] += t + tau[i]; H[ii] += .004; }
    }
    ground() {   // the points that touch it
      const { fn, p3: p, w3: w, actI, actKD, actDep, load } = this; let n = 0; load[0] = 0; load[1] = 0;
      for (let i = 0; i < NC; i++) { const c = CP[i], b = c[0]; this.pt(b, c[1], c[2], c[3], p); p[1] -= c[4]; if (p[1] > 0) { fn[i] = 0; continue; }
        this.ptv(b, p, w); const dep = -p[1], kD = KD * Math.min(1, dep / .002), vt = Math.hypot(w[0], w[2]), cT = Math.min(3000, .95 * Math.max(fn[i], 5) / (vt + .02)), gy = KP * DT + kD, J3 = this.jac(b, p, i);
        actI[n] = i; actKD[n] = kD; actDep[n] = dep; n++;
        this.contact(J3[0], -cT * w[0], DT * cT, LAST[b]); this.contact(J3[1], KP * dep - gy * w[1], DT * gy, LAST[b]); this.contact(J3[2], -cT * w[2], DT * cT, LAST[b]); }
      this.nAct = n;
    }
    contact(Je, f, A, last) { const { H, rhs } = this; for (let a = last; a >= 0; a = LAM[a]) { const ja = Je[a]; if (!ja) { continue; } rhs[a] += ja * f; const t = A * ja; for (let d = a; d >= 0; d = LAM[d]) H[a * N + d] += t * Je[d]; } }
    reduce(kk, k) { const H = this.H; for (let i = LAM[k]; i >= 0; i = LAM[i]) { const h = H[kk + i], ii = i * N; if (h) { for (let j = i; j >= 0; j = LAM[j]) H[ii + j] -= h * H[kk + j]; } } }
    solve() {   // factor and solve: rhs becomes the accelerations
      const { H, rhs } = this;
      for (let k = N - 1; k >= 0; k--) { const kk = k * N, l = Math.sqrt(H[kk + k]); H[kk + k] = l; for (let i = LAM[k]; i >= 0; i = LAM[i]) { H[kk + i] /= l; } this.reduce(kk, k); }
      for (let i = N - 1; i >= 0; i--) { const x = rhs[i] / H[i * N + i]; rhs[i] = x; for (let j = LAM[i]; j >= 0; j = LAM[j]) rhs[j] -= H[i * N + j] * x; }
      for (let i = 0; i < N; i++) { let x = rhs[i]; for (let j = LAM[i]; j >= 0; j = LAM[j]) { x -= H[i * N + j] * rhs[j]; } rhs[i] = x / H[i * N + i]; }
    }
    press() {   // how hard every point pressed: the grip of the next step, and the load on each foot
      const { fn, rhs, v, actI, actKD, actDep } = this;
      for (let k = 0; k < this.nAct; k++) { const i = actI[k], J1 = this.JJ[i][1], kD = actKD[k]; let a = 0, vn = 0; for (let d = LAST[CP[i][0]]; d >= 0; d = LAM[d]) { a += J1[d] * rhs[d]; vn += J1[d] * v[d]; } const f = Math.max(0, KP * actDep[k] - (KP * DT + kD) * (vn + DT * a)); fn[i] = .5 * fn[i] + .5 * f; if (i < 8) { this.load[i >> 2] += f; } }
    }
    integrate() {
      const { v, q, rhs, pos, quat } = this, cx = v[1] * v[5] - v[2] * v[4], cy = v[2] * v[3] - v[0] * v[5], cz = v[0] * v[4] - v[1] * v[3];
      for (let i = 0; i < N; i++) { v[i] += DT * rhs[i]; if (v[i] > 40) { v[i] = 40; } else if (v[i] < -40) { v[i] = -40; } }
      v[3] += DT * cx; v[4] += DT * cy; v[5] += DT * cz;
      for (let i = 6; i < N; i++) q[i] += DT * v[i];
      for (let i = 0; i < 3; i++) pos[i] += DT * v[3 + i];
      const x = quat[0], y = quat[1], z = quat[2], w = quat[3], h = DT / 2, a = v[0] * h, b = v[1] * h, c = v[2] * h;
      const n0 = x + a * w + b * z - c * y, n1 = y + b * w + c * x - a * z, n2 = z + c * w + a * y - b * x, n3 = w - a * x - b * y - c * z, l = Math.hypot(n0, n1, n2, n3);
      quat[0] = n0 / l; quat[1] = n1 / l; quat[2] = n2 / l; quat[3] = n3 / l;
    }
    jac(b, p, k) { const S = this.S, x = p[0] - this.pos[0], y = p[1] - this.pos[1], z = p[2] - this.pos[2], Q = this.JJ[k], A = Q[0], B = Q[1], C = Q[2]; A[0] = 0; B[1] = 0; C[2] = 0; A[4] = 0; A[5] = 0; B[3] = 0; B[5] = 0; C[3] = 0; C[4] = 0;
      for (let i = LAST[b]; i > 5; i = LAM[i]) { const s = i * 6; A[i] = S[s + 3] + S[s + 1] * z - S[s + 2] * y; B[i] = S[s + 4] + S[s + 2] * x - S[s] * z; C[i] = S[s + 5] + S[s] * y - S[s + 1] * x; }
      A[1] = z; A[2] = -y; A[3] = 1; B[0] = -z; B[2] = x; B[4] = 1; C[0] = y; C[1] = -x; C[5] = 1; return Q; }
    pd(i, d, p, k, l) { this.des[i] = d; this.kp[i] = p; this.kd[i] = k; this.lim[i] = l; }
    // the same object every time, filled again: read it, do not keep it
    attitude() { const R = this.R, a = this.aim, yaw = Math.atan2(R[2], R[8]), s = Math.sin(yaw), c = Math.cos(yaw); a.yaw = yaw; a.f[0] = s; a.f[1] = c; a.l[0] = c; a.l[1] = -s; a.pitch = Math.atan2(R[1] * s + R[7] * c, R[4]); a.roll = -Math.atan2(R[1] * c - R[7] * s, R[4]); return a; }
    control() {
      const { v, hold: ho } = this, a = this.attitude(); this.att = a; this.modeT = (this.modeT || 0) + DT; this.heading += this.turn * DT;
      const dy = this.heading - a.yaw; a.dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      a.wx = v[0] * a.l[0] + v[2] * a.l[1]; a.wz = v[0] * a.f[0] + v[2] * a.f[1];   // torso rates: pitch about the left axis, roll about the forward axis
      if (ho.a > 0) { this.hands(a); } else { ho.g = null; for (let i = 0; i < 6; i++) ho.f[i] *= .95; }
      if (this.help) this.support(a, this.help);
      this.arms(a);
      if (this.mode === 'sit') { this.sitting(); return; }
      const tg = this.th[13], KT = 420 * tg, DTq = 42 * Math.sqrt(tg);
      if (this.mode === 'stand') this.standing(a, KT, DTq); else this.walking(a, KT, DTq);
    }
    // hands held by the thumbs: soft springs to two points that go where they are led
    hands(a) {
      const { v, hold: ho, pos: T, p3: p, w3: w, f3: F } = this;
      if (!ho.g) { ho.g = this.led; ho.g[0] = T[0]; ho.g[1] = T[2]; ho.g[2] = 0; ho.g[3] = 0; }
      for (let i = 0; i < 2; i++) { const lead = ho.lead * a.f[i], e = T[i * 2] + lead - ho.g[i]; ho.g[2 + i] += DT * (e * 14 + (v[3 + i * 2] - ho.g[2 + i]) * 5); ho.g[i] += DT * ho.g[2 + i]; }
      for (let s = 0; s < 2; s++) { const b = s ? 5 : 3, sd = s ? -1 : 1, up = ho.up[s]; this.pt(b, HAND[0], HAND[1], HAND[2], p); this.ptv(b, p, w);
        const g0 = ho.g[0] + a.f[0] * .3 + a.l[0] * .3 * sd, g1 = .86 + .34 * up, g2 = ho.g[1] + a.f[1] * .3 + a.l[1] * .3 * sd, K = 900 * ho.a, D = 95 * ho.a;
        F[0] = K * (g0 - p[0]) + D * (ho.g[2] - w[0]); F[1] = K * (g1 - p[1]) - D * w[1]; F[2] = K * (g2 - p[2]) + D * (ho.g[3] - w[2]); const l = Math.hypot(F[0], F[1], F[2]), mx = 420 * ho.a + 20;
        if (l > mx) { for (let i = 0; i < 3; i++) F[i] *= mx / l; }
        this.force(b, p, F);
        for (let i = 0; i < 3; i++) ho.f[s * 3 + i] += .1 * (F[i] - ho.f[s * 3 + i]); }
    }
    support(a, h) {   // balance that is lent
      const { v, rhs } = this, n = h.k * (0 - a.pitch) - h.d * a.wx, r = h.k * (0 - a.roll) - h.d * a.wz; rhs[0] += n * a.l[0] + r * a.f[0]; rhs[2] += n * a.l[1] + r * a.f[1]; rhs[1] += h.k * .3 * a.dy - h.d * .5 * v[1];
      if (h.up) rhs[4] += h.up;
      if (h.br) { rhs[3] -= h.br * v[3]; rhs[5] -= h.br * v[5]; }
    }
    arms(a) {   // neck and arms
      const L = this.look, ho = this.hold, { wx, wz } = a; this.pd(6, cl(L[0], -1.1, 1.1), 30, 4, 90); this.pd(7, cl(L[1] - .4 * a.pitch, -.7, .8), 45, 5, 110);
      const armA = this.th[17], W = this.mode === 'walk', sg = this.sw ? -1 : 1, sph = Math.sin(Math.PI * cl(this.ph, 0, 1) - Math.PI / 2) * sg * (W ? 1 : 0);
      const flail = this.mode === 'sit' ? 0 : cl(Math.abs(wx) * .2 + Math.abs(wz) * .3 + Math.abs(a.roll) * 1.4, 0, .9), held = ho.a > .02 ? Math.min(1, ho.a * 3) : 0;
      for (let s = 0; s < 2; s++) { const sd = s ? -1 : 1, i = s ? 11 : 8, h = Math.max(this.reach[s], held), g = 1 - .8 * h, wav = s === 0 ? this.wave : 0;
        this.pd(i, -(.05 + 1.35 * h) + (1 - h) * armA * .45 * sph * sd - 2.3 * wav, 40 * g + 8, 5, 110); this.pd(i + 1, sd * (.2 + flail * (1 - h) + .1 * h + .35 * wav), 40 * g + 8, 5, 110); this.pd(i + 2, -(.25 + .25 * h + wav * (.4 + .5 * Math.sin(this.t * 7))), 26 * g + 6, 3, 80); }
    }
    sitting() { for (let i = 0; i < 2; i++) { const s = i ? J.R : J.L, sd = i ? -1 : 1; this.pd(s.y, 0, 60, 8, 150); this.pd(s.r, sd * .28, 90, 14, 200); this.pd(s.p, -1.45, 130, 22, 220); this.pd(s.k, .55, 90, 16, 180); this.pd(s.ap, -.1, 40, 5, 80); this.pd(s.ar, 0, 40, 5, 80); } }
    standing(a, KT, DTq) {   // on both feet
      const { q, com, cv, P } = this, c = this.pose.crouch || 0, bal = this.th[TI.ap], m0 = (P[24] + P[33]) / 2, m1 = (P[26] + P[35]) / 2;
      const dx = com[0] - m0, dz = com[2] - m1, d = dx * a.f[0] + dz * a.f[1] - .035, vf = cv[0] * a.f[0] + cv[2] * a.f[1], e = dx * a.l[0] + dz * a.l[1], vl = cv[0] * a.l[0] + cv[2] * a.l[1];
      const sp = this.split, sm = (sp[0] + sp[1]) / 2, kf = .25 + .75 * cl(bal / .5, 0, 1), hp = .06 + 1.0 * c, kn = .12 + 1.5 * c;
      const u = kf * (2.6 * d + .75 * vf), ul = kf * (1.4 * e + .5 * vl);
      for (let i = 0; i < 2; i++) { const s = i ? J.R : J.L, sd = i ? -1 : 1; this.pd(s.y, .0 + 0 * a.dy, 160, 16, 300); this.pd(s.r, sd * .03 + (this.wide || 0) * sd + ul, 420, 44, 500); this.pd(s.k, kn, 520, 48, 600); this.pd(s.ap, -(q[s.p] + q[s.k] + a.pitch) + cl(u, -.35, .35), 330, 30, 300); this.pd(s.ar, -(a.roll + q[s.r]) - cl(ul, -.3, .3), 200, 20, 220);
        this.tau[s.p] = -(KT * (.02 + .32 * c - a.pitch) - DTq * a.wx) * .5; this.pd(s.p, -hp + sp[i] - sm, 160 + 160 * Math.min(1, Math.abs(sp[0] - sp[1]) * 4), 20, 340); }
    }
    sat(i) { return cl(this.kp[i] * (this.des[i] - this.q[i]) - this.kd[i] * this.v[i], -this.lim[i], this.lim[i]); }
    // a rhythm, with balance feedback on where the free foot goes
    walking(a, KT, DTq) {
      const { q, th, com, cv } = this, { dy, wx, wz } = a, wy = this.v[1];
      this.go = cl(this.go + (this.stop ? -1.6 : 1.6) * DT, 0, 1);
      const T = Math.max(.2, th[0] + (this.sw ? -1 : 1) * th[18]), sw = this.sw ? J.R : J.L, st = this.sw ? J.L : J.R, sd = this.sw ? -1 : 1, sb = this.sw ? 8 : 11;
      this.ph += DT / T; const ph = this.ph, go = this.go;
      const ax = this.P[sb * 3], az = this.P[sb * 3 + 2], dx = com[0] - ax, dz = com[2] - az, d = dx * a.f[0] + dz * a.f[1], vf = cv[0] * a.f[0] + cv[2] * a.f[1], e = dx * a.l[0] + dz * a.l[1], vl = cv[0] * a.l[0] + cv[2] * a.l[1];
      const A = (.35 + .65 * go) * (th[1] + sd * th[19]), up = 1 - ss((ph - .45) / .35), flex = up * A + (1 - up) * th[2] * go + th[5] * d + (th[6] + (1 - go) * th[22]) * vf, lat = sd * (th[7] + .1 * (1 - go)) + th[20] + th[8] * e + th[9] * vl;
      const kn = up * (.35 + (th[3] - .35) * (.35 + .65 * go)) * ss(ph / .12 + .2) + (1 - up) * th[21];
      const hipT = -cl(flex, -.7, 1.5) - a.pitch, rolT = cl(lat, -.6, .6) - a.roll;
      this.pd(sw.p, hipT, 320, 26, 420); this.pd(sw.r, rolT, 320, 26, 420); this.pd(sw.y, 0, 90, 9, 160); this.pd(sw.k, kn, 200, 14, 300); this.pd(sw.ap, th[12] - (a.pitch + q[sw.p] + q[sw.k]) * .8, 70, 5, 110); this.pd(sw.ar, -(a.roll + q[sw.r]) * .8, 60, 4, 90);
      const w = cl(this.load[this.sw ? 0 : 1] / 250, 0, 1);
      this.tau[st.p] = cl(-(KT * (th[4] * (.3 + .7 * go) - a.pitch) - DTq * wx) - this.sat(sw.p), -520, 520) * w; this.tau[st.r] = cl(-(KT * (-sd * th[16] - a.roll) - DTq * wz) - this.sat(sw.r), -520, 520) * w;
      this.pd(st.p, q[st.p], 0, 3, 99); this.pd(st.r, q[st.r], 0, 3, 99); this.tau[st.y] = -cl(140 * dy - 16 * wy, -160, 160) * w; this.pd(st.y, 0, 20, 4, 200);
      this.pd(st.k, th[10] + .0, 420, 34, 600); this.pd(st.ap, -(a.pitch + q[st.p] + q[st.k]) * .55 + th[11] * ss((ph - .45) / .5) * go + th[14] * (d * .6 + vf * .15 - .06), 240, 18, 260); this.pd(st.ar, -(a.roll + q[st.r]) * .55 - 0 + th[15] * (e * .7 + vl * .2), 180, 14, 200);
      if ((ph > .62 && this.load[this.sw] > 60) || ph > 1.7) this.strike();
    }
    strike() { const b = this.sw ? 11 : 8, o = this.sw ? 8 : 11, a = this.att, dt = this.t - this.lastStrike; this.steps.push({ s: this.sw, t: dt, len: (this.P[b * 3] - this.P[o * 3]) * a.f[0] + (this.P[b * 3 + 2] - this.P[o * 3 + 2]) * a.f[1], wid: Math.abs((this.P[b * 3] - this.P[o * 3]) * a.l[0] + (this.P[b * 3 + 2] - this.P[o * 3 + 2]) * a.l[1]), lean: a.pitch, x: this.P[b * 3], z: this.P[b * 3 + 2] }); this.ev.push('step'); this.lastStrike = this.t; this.sw = this.sw ? 0 : 1; this.ph = 0; if (this.stop && this.capture(b, o)) { this.split = [this.q[J.L.p], this.q[J.R.p]]; this.wide = cl((this.q[J.L.r] - this.q[J.R.r]) / 2 - .03, -.05, .3); this.mode = 'stand'; this.modeT = 0; this.stop = false; } }
    // can this stride be stopped on two feet? the point where the fall would end must lie between them
    capture(b, o) { const a = this.att, w = .27, X = this.com[0] + w * this.cv[0], Z = this.com[2] + w * this.cv[2], P = this.P, u = k => (P[k * 3] - X) * a.f[0] + (P[k * 3 + 2] - Z) * a.f[1], v = k => (P[k * 3] - X) * a.l[0] + (P[k * 3 + 2] - Z) * a.l[1];
      return Math.max(u(b), u(o)) > -.07 && Math.min(u(b), u(o)) < .04 && Math.max(v(b), v(o)) > -.03 && Math.min(v(b), v(o)) < .03; }
    walk(side) { this.stop = false; if (this.mode !== 'walk') { this.mode = 'walk'; this.sw = side || 0; this.ph = 0; this.lastStrike = this.t; } }
    fallen() { return this.pos[1] < HIPH * .62 || Math.abs(this.att.pitch) > 1.0 || Math.abs(this.att.roll) > .9; }
    nudge(p) { if (p) { this.v[3] += p[0]; this.v[5] += p[1]; } }
    over(most) { const y = this.pos[1]; return this.fallen() || y >= 3 || Number.isNaN(y) || (most > 0 && this.steps.length >= most); }   // the end of a trial
  }
  // the stops of the joints, dof by dof
  const LIM = [[-9, 9], [-9, 9], [-9, 9], [-9, 9], [-9, 9], [-9, 9], [-1.3, 1.3], [-.8, .9],
    [-3.1, 1.2], [-.15, 2.6], [-2.3, .05], [-3.1, 1.2], [-2.6, .15], [-2.3, .05],
    [-.7, .7], [-.45, .9], [-2.1, .8], [-.02, 2.3], [-.8, .8], [-.45, .45], [-.7, .7], [-.9, .45], [-2.1, .8], [-.02, 2.3], [-.8, .8], [-.45, .45]];

  // The trials are generators: a worker runs one to its end, and a phone without workers does a little of it in every picture
  // eslint-disable-next-line unicorn/consistent-function-scoping -- the worker runs the text of SimLib alone: all it uses is inside
  const whole = g => { let r = g.next(); while (!r.done) { r = g.next(); } return r.value; };
  // one imagined trial: how well does this brain walk this body without help (or with help a)?
  function* trialG(body, th, o = {}) {
    const s = new Sim(body, th).reset(), n = (o.secs || 6) / DT, stopAt = o.stop ? Math.trunc(o.stop / DT) : -1; s.hold.a = o.help || 0; if (o.lead !== undefined) { s.hold.lead = o.lead; } if (o.sw) { s.sw = o.sw; }
    for (let i = 0; i < 40; i++) { s.step(); }
    s.mode = 'walk'; s.sw = o.first || 0; s.ph = 0; s.lastStrike = s.t; if (o.turn) { s.turn = o.turn; }
    let i = 0, lean = 0, drift = 0, yaw = 0;
    for (; i < n; i++) { if ((i & 15) === 15) { yield; } if (i === stopAt) { s.stop = true; } if (i === 440) { s.nudge(o.push); }
      s.step(); const k = s.att; lean += k.pitch; drift += Math.abs(k.roll); yaw += Math.abs(k.yaw - s.heading); if (s.over(o.steps)) break; }
    const alive = i / n, st = s.steps, m = Math.max(1, i);
    return { alive, t: i * DT, steps: st, lean: lean / m, roll: drift / m, yaw: yaw / m, dist: s.pos[2], dx: s.pos[0], sim: s, done: i >= n - 1 || (o.steps && st.length >= o.steps) };
  }
  const trial = (body, th, o) => whole(trialG(body, th, o));
  // the marks of one idea: walk straight, and walk with a nudge while turning
  function* examG(body, x, style, g, secs = 5) {
    const a = score(yield* trialG(body, x, { secs, first: g & 1 }), style); if (a < 4) return a * .5;
    return a * .5 + .5 * score(yield* trialG(body, x, { secs, first: 1 - (g & 1), push: [g & 2 ? .16 : -.16, .1], turn: g & 4 ? .2 : -.2 }), style);
  }
  // can it be let go? two walks of 24 s without help, nudged and turning to either side: it must not fall AND must walk the way it was shown
  function* readyG(body, x, style) { let n = 99, t = 9e9, lean = 0, T = 0, len = 0; for (const f of [0, 1]) { const r = yield* trialG(body, x, { secs: 24, first: f, push: [f ? .12 : -.12, 0], turn: f ? .22 : -.22 }), s = r.steps.slice(4); n = Math.min(n, r.steps.length); t = Math.min(t, r.done ? 24 : r.t); lean += r.lean / 2; T += mean(s, k => k.t) / 2; len += mean(s, k => k.len) / 2; }
    const own = style ? (1 - cl((Math.abs(T - style.T) - .035) / .15, 0, 1)) * (1 - cl((style.len * .72 - len) / .2, 0, 1)) * (1 - cl((Math.abs(lean - style.lean) - .06) / .3, 0, 1)) : 1; return { n, k: t / 24 * (.4 + .6 * own), lean, T, len, t }; }
  const exam = (...a) => whole(examG(...a)), ready = (...a) => whole(readyG(...a));
  // eslint-disable-next-line unicorn/consistent-function-scoping -- the worker runs the text of SimLib alone: all it uses is inside
  const mean = (a, f) => a.length ? a.reduce((x, y) => x + f(y), 0) / a.length : 0;
  // the mark a trial gets. style = what the thumbs showed: {T: step time, len: step length, lean}
  function score(r, style) {
    const s = r.steps.slice(2); let c = r.alive * 10 + Math.min(1, r.steps.length / 6) * 1.5;
    if (s.length <= 2) return c - 1;
    const T = mean(s, x => x.t), L = mean(s, x => x.len), sd = Math.sqrt(mean(s, x => (x.len - L) ** 2)), TL = mean(s.filter(x => !x.s), x => x.t), TR = mean(s.filter(x => x.s), x => x.t);
    const p = 7 * Math.abs(TL - TR) + 22 * Math.abs(T - style.T) + 12 * Math.abs(L - style.len) + 18 * Math.abs(r.lean - style.lean) + 14 * Math.max(0, .17 - mean(s, x => x.wid)) + Math.min(1.5, sd * 6) + r.roll * 3 + r.yaw * 1.5;
    c -= r.alive * .35 * p + r.alive ** 8 * .5 * p; if (L < .06) { c -= 1.5 * r.alive; }
    return c;
  }
  // the search: a population around the best idea so far, narrower as it succeeds (rank-mu covariance adaptation)
  class Search {
    constructor(mean0, o = {}) {
      this.m = [...mean0]; this.s = o.sigma || 1; this.n = o.pop || 14; this.rnd = o.rnd || Math.random; this.C = TH.map((t, i) => t[2] * (o.scale ? o.scale[i] : 1));
      this.D = o.dirs || HINT; this.pc = null; this.gen = 0; this.best = null; this.secs = 5; this.lr = o.lr || .6; }
    gauss() { let u = 0; while (!u) { u = this.rnd(); } return Math.sqrt(-2 * Math.log(u)) * Math.cos(6.2831853 * this.rnd()); }
    ask() {
      const out = [];
      for (let k = 0; k < this.n; k++) { const x = [...this.m]; if (k || !this.gen) { for (let i = 0; i < NP; i++) x[i] += this.s * this.C[i] * this.gauss(); }
        for (const d of this.D) { const g = this.s * this.gauss(); if (k) { for (let i = 0; i < NP; i++) x[i] += d[i] * g; } }
        out.push(clampT(x)); }
      return out; }
    tell(X, F) {
      const o = F.map((f, i) => [f, i]).sort((a, b) => b[0] - a[0]), mu = Math.ceil(this.n / 3), old = [...this.m], w = []; let W = 0;
      for (let i = 0; i < mu; i++) { w.push(Math.log(mu + .8) - Math.log(i + 1)); W += w[i]; }
      for (let j = 0; j < NP; j++) { let x = 0; for (let i = 0; i < mu; i++) { x += w[i] / W * X[o[i][1]][j]; } this.m[j] += this.lr * (x - this.m[j]); }
      for (let j = 0; j < NP; j++) { let va = 0; for (let i = 0; i < mu; i++) { va += w[i] / W * (X[o[i][1]][j] - old[j]) ** 2; } const c = Math.sqrt(va) / this.s; this.C[j] = this.C[j] * .8 + .2 * cl(c, TH[j][2] * .12, TH[j][2] * 2.5); }
      if (o[Math.floor(mu / 2)][0] > 7.5) { this.secs = Math.min(14, this.secs + 1.5); }
      this.widen(o[0][0]); this.gen++; if (!this.best || o[0][0] > this.best.f) { this.best = { f: o[0][0], x: [...X[o[0][1]]] }; }
      return o[0]; }
    widen(f0) {   // narrower steps while it does not improve, wide ones again when it is stuck far from the goal
      if (this.last !== undefined) { this.s = cl(this.s * (f0 > this.last + .05 ? 1.04 : .93), .18, 1.6); }
      if (f0 < 9 && this.s < .75) { this.s = 1.15; for (let j = 0; j < NP; j++) { this.C[j] = Math.max(this.C[j], TH[j][2] * .8); } }
      this.last = Math.max(f0, (this.last === undefined ? f0 : this.last) - .3); }
  }
  return { N, NB, DT, PARTS, PIDX, HAND, ANK, FOOT, HIPH, CP, J, TH, TI, NP, REF, cen, clumsy, clampT, makeBody, plainBody, Sim, trial, score, exam, ready, examG, readyG, Search, mean };
}
if (typeof module !== 'undefined') module.exports = SimLib;
