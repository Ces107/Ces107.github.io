// What is seen: the city, the houses, the giant's face, the open country, light, dust. Lengths are those of the stage
// (street.js: every giant is 113 x 1.56 high there, whatever its real size).
const makeWorld = (() => {
  'use strict';
  // ---------- outlines: lists of points [x, y] that go round, always the same way
  const long = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const clean = p => {   // without points that are almost the same
    const o = []; for (const q of p) { const l = o[o.length - 1]; if (!l || long(q, l) > .35) { o.push(q); } }
    while (o.length > 3 && long(o[0], o[o.length - 1]) < .35) { o.pop(); }
    let s = 0; for (let i = 0, j = o.length - 1; i < o.length; j = i++) { s += o[j][0] * o[i][1] - o[i][0] * o[j][1]; }
    if (s < 0) { o.reverse(); }
    return o; };
  const round = (p, r) => {
    const o = [], n = p.length;
    for (let i = 0; i < n; i++) { const a = p[(i + n - 1) % n], b = p[i], c = p[(i + 1) % n], la = long(a, b), lc = long(c, b), cr = ((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])) / (la * lc); if (cr < .3) { o.push(b); continue; }
      const k = Math.min(r, la * .35, lc * .35), A = [b[0] + (a[0] - b[0]) / la * k, b[1] + (a[1] - b[1]) / la * k], C = [b[0] + (c[0] - b[0]) / lc * k, b[1] + (c[1] - b[1]) / lc * k]; o.push(A, [A[0] * .25 + b[0] * .5 + C[0] * .25, A[1] * .25 + b[1] * .5 + C[1] * .25], C); }
    return o; };
  const normals = p => p.map((a, i) => { const q = p[(i + 1) % p.length], l = long(q, a) || 1; return [(q[1] - a[1]) / l, -(q[0] - a[0]) / l]; });
  const corners = (N, least) => N.map((c, i) => { const a = N[(i + N.length - 1) % N.length], k = Math.max(least, 1 + a[0] * c[0] + a[1] * c[1]); return [(a[0] + c[0]) / k, (a[1] + c[1]) / k]; });   // the way out at each corner
  const soft = N => N.map((c, i) => { const a = N[(i + N.length - 1) % N.length], x = a[0] + c[0], y = a[1] + c[1], l = Math.hypot(x, y); return a[0] * c[0] + a[1] * c[1] > .55 ? [x / l, y / l] : null; });   // corners so open that they look round
  const grow = (p, d) => { const M = corners(normals(p), .5); return p.map((q, i) => [q[0] + M[i][0] * d, q[1] + M[i][1] * d]); };
  const outline = r => { const p = []; for (let i = 1; i < r.length; i += 2) { p.push([r[i], r[i + 1]]); } return clean(p); };
  const inside = (p, x, y) => { let on = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const a = p[i], b = p[j]; if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) { on = !on; } } return on; };
  const ring = (x, z, r, k) => Array.from({ length: k }, (_, i) => { const a = -i / k * 6.2832; return [x + Math.cos(a) * r, z + Math.sin(a) * r]; }).reverse();
  const rect = (x, z, w, d) => [[x - w, z - d], [x + w, z - d], [x + w, z + d], [x - w, z + d]];
  // the middle of an outline, how far it reaches and how thick it is (half the side, for a square)
  function sizeOf(p) {
    let cx = 0, cy = 0, rad = 0, a = 0, l = 0; for (const q of p) { cx += q[0] / p.length; cy += q[1] / p.length; }
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) { rad = Math.max(rad, Math.hypot(p[i][0] - cx, p[i][1] - cy)); a += (p[j][0] * p[i][1] - p[i][0] * p[j][1]) / 2; l += long(p[i], p[j]); }
    return { cx, cy, rad, thick: 2 * Math.abs(a) / (l || 1) }; }
  // a place on a roof where a square of half side r fits. off: another one it must keep clear of
  const seat = (p, x, y, r, off) => [[x, y], [-x, y], [x, -y], [-x, -y], [0, 0]].find(q => (!off || long(q, off) > r * 1.5) && rect(q[0], q[1], r, r).every(c => inside(p, c[0], c[1])));
  // buildings that touch never have the same colour: how many colours further along to take
  function tints(n) {
    const last = [];
    return (s, c) => { const near = last.filter(q => Math.hypot(q.cx - s.cx, q.cy - s.cy) < q.rad + s.rad).map(q => q.c); let k = 0; while (k < n && near.includes((c + k) % n)) { k++; }
      last.push({ cx: s.cx, cy: s.cy, rad: s.rad, c: (c + k) % n }); if (last.length > 60) { last.shift(); }
      return k; }; }
  const chance = k => { const v = Math.sin(k * 127.1) * 43758.5453; return v - Math.floor(v); };
  // the rounded edge of a roof: a point of it and the way it faces. t: from 0, the wall, to a quarter turn, the roof
  const lip = (q, m, b, y, t) => [q[0] - m[0] * b * (1 - Math.cos(t)), y + b * Math.sin(t), q[1] - m[1] * b * (1 - Math.cos(t))];
  const tilt = (v, t) => [v[0] * Math.cos(t), Math.sin(t), v[2] * Math.cos(t)];
  const NONE = [0, 0, 0, 0], PLAIN = [NONE, NONE, NONE, NONE];

  // the windows of a wall, in the shader: a grid of frames and panes, some of them lit
  const windows = o => `#include <color_fragment>
        litW=0.; if(vW.z>0.){ float cs=vW.z; vec2 g=vec2(vW.x,vW.y-.6)/cs, c=fract(g), id=floor(g); vec2 fw=fwidth(g); float fade=1.-smoothstep(.22,.6,max(fw.x,fw.y));
          vec2 e=fw*.9+.015; vec2 a=smoothstep(vec2(.2,.2)-e,vec2(.2,.2)+e,c)*(1.-smoothstep(vec2(.8,.86)-e,vec2(.8,.86)+e,c)); vec2 b=smoothstep(vec2(.29,.28)-e,vec2(.29,.28)+e,c)*(1.-smoothstep(vec2(.71,.78)-e,vec2(.71,.78)+e,c));
          float frame=a.x*a.y, pane=b.x*b.y, on=step(1.-${o.lit || '.3'}-uNight*.3,h21(id+floor(vW.w+.5)*17.));
          vec3 base=diffuseColor.rgb; vec3 w=mix(base,${o.frame || 'vec3(1.,.97,.9)'},frame*${o.frameA || '.85'}); vec3 gl=mix(${o.pane || 'vec3(.10,.24,.30)'},vec3(1.,.74,.26),on); w=mix(w,gl,pane*${o.paneA || '.92'});
          diffuseColor.rgb=mix(mix(base,w,.33),w,fade); litW=pane*on*fade+(1.-fade)*.08*on; diffuseColor.rgb*=mix(.62,1.,smoothstep(0.,${o.dark || '5.'},vW.y)); }`;

  // ---------- the body: how big each house is drawn in its place
  // A house much bigger than its room is drawn smaller, so that it does not go through its neighbours, the other leg or the arm
  // below. Usual sizes stay as they are. Result, place by place: { part, c: centre, s: size, k: its scale }
  const longest = (q, r) => { const foot = q.part.startsWith('foot'), low = foot || q.part.startsWith('leg'); let k = low ? .225 / q.s[0] : 1; for (let e = 0; e < 3; e++) { k = Math.min(k, r[e] * (foot && e === 1 ? 2 : 1.4) / q.s[e]); } return k; };
  function squeeze(a, b) {   // two neighbours: the bigger one gives way when one is deep inside the other
    if (a.part !== b.part) { return; }
    let m = 0, deep = 9; for (let e = 0; e < 3; e++) { const g = (a.k * a.s[e] + b.k * b.s[e]) / 2 - Math.abs(a.c[e] - b.c[e]); if (g < deep) { deep = g; m = e; } }
    const more = deep - .34 * Math.min(a.k * a.s[m], b.k * b.s[m]), big = a.k * Math.cbrt(a.vol) > b.k * Math.cbrt(b.vol) ? a : b; if (more > 0) { big.k = Math.max(big.least, big.k - 1.2 * more / big.s[m]); } }
  function fit(Y, B) {
    const Z = B.place.map(q => { const least = q.slot === Y.HEART ? .85 : .7; return { part: q.part, c: [...q.c], s: q.s, vol: q.vol, least, k: Math.max(least, Math.min(1, longest(q, Y.SLOTS[q.slot][2]))) }; });
    for (let t = 0; t < 4; t++) { for (let i = 0; i < Z.length; i++) { for (let j = i + 1; j < Z.length; j++) { squeeze(Z[i], Z[j]); } } }
    return Z.map(z => { const s = z.s.map(v => v * z.k), c = z.c; if (z.part.startsWith('foot')) { c[1] = -.1 + s[1] / 2; } return { part: z.part, c, s, k: z.k }; }); }
  // the three axes of a house as it lies in its place, turned so that no house is seen upside down
  function axesOf(q, i) {
    const e = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], up = q.P.indexOf(1); for (let k = 0; k < 3; k++) { e[k][q.P[k]] = 1; }
    if (up !== 1) { let sg = i % 2 ? 1 : -1; if (up === 0) { sg = q.part.endsWith('R') ? -1 : 1; } e[up][1] = sg; }
    const det = e[0][0] * (e[1][1] * e[2][2] - e[1][2] * e[2][1]) - e[0][1] * (e[1][0] * e[2][2] - e[1][2] * e[2][0]) + e[0][2] * (e[1][0] * e[2][1] - e[1][1] * e[2][0]);
    if (det < 0) { const k = up === 0 ? 1 : 0; e[k] = e[k].map(v => -v); }
    if (up === 1 && q.c[2] < 0) { e[0] = e[0].map(v => -v); e[2] = e[2].map(v => -v); }
    return e; }
  // the free places of the body for small houses of other cities: part, axis and side of the body they stand against, where, and
  // the least height. The first ones are those that are seen from the front
  const SPOTS = [['torso', 1, 1, [-.2, 0, 0], .376], ['head', 1, 1, [.1, 0, .05]], ['armUL', 0, 1, [0, -.1, 0]], ['head', 1, 1, [-.1, 0, .05]], ['armUR', 0, -1, [0, -.1, 0]], ['armLL', 0, 1, [0, -.12, 0]], ['armLR', 0, -1, [0, -.12, 0]], ['head', 0, -1, [0, .17, -.02]],
    ['head', 1, 1, [.1, 0, -.07]], ['head', 1, 1, [-.1, 0, -.07]], ['torso', 2, -1, [.1, .05, 0]], ['torso', 2, -1, [-.1, .05, 0]], ['torso', 2, -1, [.08, .3, 0]], ['torso', 2, -1, [-.08, .3, 0]], ['head', 2, -1, [0, .19, 0]], ['head', 0, 1, [0, .2, -.02]]];
  // where the houses of a part end at that place. A place past their edge moves onto the nearest house
  function against(Z, [part, ax, side, where, least = -9]) {
    const at = [...where], u = (ax + 1) % 3, v = (ax + 2) % 3, all = Z.filter(z => z.part === part).map(z => ({ z, end: side * z.c[ax] + z.s[ax] / 2, gap: Math.max(Math.abs(at[u] - z.c[u]) - z.s[u] / 2, Math.abs(at[v] - z.c[v]) - z.s[v] / 2) }));
    const under = all.filter(o => o.gap < -.01); let end = Math.max(...under.map(o => o.end));
    if (!under.length) { const o = all.reduce((a, b) => (b.gap < a.gap ? b : a)); end = o.end; for (const e of [u, v]) { const m = Math.max(0, o.z.s[e] / 2 - .02); at[e] = Math.min(o.z.c[e] + m, Math.max(o.z.c[e] - m, at[e])); } }
    at[ax] = side * Math.max(end, least); return at; }

  function dropVisitor(g, slot) { const v = g && g.guests.get(slot); if (!v) { return; } v.geometry.dispose(); g.guests.delete(slot); g.stale.add(v.b); }

  return function world(THREE, canvas) {
    const V3 = THREE.Vector3, R = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFShadowMap; R.shadowMap.autoUpdate = false; R.outputColorSpace = THREE.SRGBColorSpace; R.toneMapping = THREE.NoToneMapping;
    const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(34, 1, 8, 4200), kept = [];   // kept: every material of the page, to free them at the end
    const U = { uF: { value: Array.from({ length: 7 }, () => new THREE.Vector4(0, 0, 999, 0)) }, uK: { value: 0 }, uO: { value: new V3() }, uNight: { value: 0 } };
    const hex = h => new THREE.Color(h);
    // one shader patch for everything: houses that duck, the curve of the land, chunky lit windows, shadows that fade out where their map ends
    const HEAD = `attribute vec4 aW; attribute vec4 aC; uniform vec4 uF[7]; uniform float uK; uniform vec3 uO; varying vec4 vW;
    float duckS(){ float s=1.; for(int i=0;i<7;i++){ vec4 f=uF[i]; if(f.w>0.){ float d=distance(aC.xy,f.xy)-aC.z-f.w; float e=smoothstep(-2.,20.,d); e=max(e,smoothstep(aC.w+2.,aC.w+44.,f.z)); s=min(s,e);} } return s; }`;
    const SHADOW = THREE.ShaderChunk.shadowmap_pars_fragment.replace('return mix( 1.0, shadow, shadowIntensity );', 'vec2 edgeC=abs(shadowCoord.xy-.5)*2.; return mix(1.,shadow,shadowIntensity*(1.-smoothstep(.78,.98,max(edgeC.x,edgeC.y))));');
    function patch(m, o = {}) {
      m.onBeforeCompile = sh => {
        Object.assign(sh.uniforms, U); const h = o.build ? HEAD : 'uniform float uK; uniform vec3 uO;';
        sh.vertexShader = h + '\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + (o.build ? 'vW=aW; if(aC.w>0.) transformed.y-=(1.-duckS())*(aC.w+.6);' : ''));
        if (o.depth) { return; }
        sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', 'vec4 wpC=modelMatrix*vec4(transformed,1.); vec2 ddC=wpC.xz-uO.xz; wpC.y-=uK*dot(ddC,ddC); vec4 mvPosition=viewMatrix*wpC; gl_Position=projectionMatrix*mvPosition;');
        sh.fragmentShader = sh.fragmentShader.replace('#include <shadowmap_pars_fragment>', SHADOW);
        if (!o.build) { return; }
        sh.fragmentShader = 'varying vec4 vW; uniform float uNight; float litW;\nfloat h21(vec2 p){ return fract(sin(dot(p,vec2(41.7,289.3)))*43758.5453); }\n' + sh.fragmentShader.replace('#include <color_fragment>', windows(o)).replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance+=vec3(1.,.62,.18)*litW*(.35+uNight*.75);');
      };
      m.customProgramCacheKey = () => JSON.stringify(o); kept.push(m); return m; }

    // ---------- the geometry of a real building: outline p (metres), chunky rounded edges, darker foot
    class Mesh3 {
      constructor() { this.p = []; this.n = []; this.c = []; this.w = []; this.k = []; this.i = []; this.ctr = NONE; }
      v(p, n, col, w = NONE) { this.p.push(p[0], p[1], p[2]); this.n.push(n[0], n[1], n[2]); this.c.push(col.r, col.g, col.b); this.w.push(w[0], w[1], w[2], w[3]); const k = this.ctr; this.k.push(k[0], k[1], k[2], k[3]); return this.p.length / 3 - 1; }
      // four corners: two below and two above, their normals, the colours below and above, what the windows need
      quad([a, b, c, d], N, [low, top], W = PLAIN) {
        const i = this.v(a, N[0], low, W[0]); this.v(b, N[1], low, W[1]); this.v(c, N[2], top, W[2]); this.v(d, N[3], top, W[3]); const n = N[0], u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
        if ((u[1] * w[2] - u[2] * w[1]) * n[0] + (u[2] * w[0] - u[0] * w[2]) * n[1] + (u[0] * w[1] - u[1] * w[0]) * n[2] > 0) { this.i.push(i, i + 1, i + 2, i, i + 2, i + 3); } else { this.i.push(i, i + 2, i + 1, i, i + 3, i + 2); } }
      cap(p, y, col, up = 1) {   // a flat lid; up = -1: a floor, seen from below
        const f = THREE.ShapeUtils.triangulateShape(p.map(q => new THREE.Vector2(q[0], q[1])), []), i0 = this.p.length / 3; for (const q of p) { this.v([q[0], y, q[1]], [0, up, 0], col); }
        for (const [a, b, c] of f) { const A = p[a], B = p[b], C = p[c], cr = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]); if (cr * up > 0) { this.i.push(i0 + a, i0 + c, i0 + b); } else { this.i.push(i0 + a, i0 + b, i0 + c); } } }
      box([x, y, z], [sx, sy, sz], col, col2 = col) { this.prism(rect(x, z, sx, sz), sy, { y0: y, bevel: Math.min(sx, sz, sy) * .3, wall: col, roof: col2, floor: 1 }); }
      wall(a, q, N, { y0 = 0, cell = 0, seed = 0, wall }, H) {   // one wall, with as many whole windows as it has room for
        const l = long(q, a), z = l > cell * .7 ? cell : 0, m = cell ? Math.max(1, Math.round(l / cell)) * cell : l, top = cell ? Math.max(1, Math.floor(H / cell)) * cell : H;
        this.quad([[a[0], y0, a[1]], [q[0], y0, q[1]], [q[0], y0 + H, q[1]], [a[0], y0 + H, a[1]]], [N[0], N[1], N[1], N[0]], [wall, wall], [[0, 0, z, seed], [m, 0, z, seed], [m, top, z, seed], [0, top, z, seed]]); }
      prism(p, h, o) {
        const n = p.length, b = o.bevel, seg = o.seg || 1, N = normals(p), M = corners(N, .35), SN = soft(N), H = h - b, y = (o.y0 || 0) + H;
        for (let i = 0; i < n; i++) {
          const j = (i + 1) % n, a = p[i], q = p[j]; if (long(q, a) < .02) { continue; }
          const s = SN[i] || N[i], r = SN[j] || N[i], S3 = [s[0], 0, s[1]], R3 = [r[0], 0, r[1]]; this.wall(a, q, [S3, R3], o, H);
          for (let k = 0; k < seg; k++) { const t0 = k / seg * Math.PI / 2, t1 = (k + 1) / seg * Math.PI / 2, g = t0 * .8 + .12; this.quad([lip(a, M[i], b, y, t0), lip(q, M[j], b, y, t0), lip(q, M[j], b, y, t1), lip(a, M[i], b, y, t1)], [tilt(S3, g), tilt(R3, g), tilt(R3, t1), tilt(S3, t1)], [o.wall, o.roof]); } }
        this.cap(p.map((q, i) => [q[0] - M[i][0] * b, q[1] - M[i][1] * b]), y + b, o.roof); if (o.floor) { this.cap(p, o.y0 || 0, o.wall, -1); } }
      geo() { const g = new THREE.BufferGeometry(), f = (a, k) => new THREE.Float32BufferAttribute(a, k); g.setAttribute('position', f(this.p, 3)); g.setAttribute('normal', f(this.n, 3)); g.setAttribute('color', f(this.c, 3)); g.setAttribute('aW', f(this.w, 4)); g.setAttribute('aC', f(this.k, 4)); g.setIndex(this.i); return g; } }
    const matCity = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .62, metalness: 0 }), { build: 1, lit: '(-.2)', frameA: '.0', paneA: '.5', pane: 'vec3(.30,.50,.54)', dark: '7.' });
    const matHouse = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .34, metalness: 0, envMapIntensity: .75 }), { build: 1, lit: '.34' });
    const depthCity = patch(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), { build: 1, depth: 1 });
    const matPlain = (c, o = {}) => patch(new THREE.MeshStandardMaterial({ color: c, roughness: .45, metalness: 0, ...o }), {});
    const CREAM = ['#fbf3e0', '#f3e7cf', '#efe0c4', '#e4ead9', '#d3e2da', '#f7ead2', '#cfe0dc'].map(hex), ROOF = ['#f6dcc0', '#f0c9a4', '#e9b98f', '#fbf0da', '#e3d3b4', '#c7dad4'].map(hex);
    const padMat = matPlain('#ffffff', { vertexColors: true, roughness: .95 }), bone = matPlain('#ffffff', { vertexColors: true, roughness: .75 });

    // ---------- the city
    // R: the buildings that stay, own: the places of the houses that left. A generator: the caller gives it a few milliseconds at a time
    function* city(R, own, mid, r) {
      const tiles = Array.from({ length: 9 }, () => new Mesh3()), pads = new Mesh3(), pc = hex('#b3cfae'), side = Math.max(120, r * 0.9), cell = (v) => Math.max(0, Math.min(2, Math.floor(v / side + 1.5))), tint = tints(CREAM.length);
      const pad = (p) => { try { pads.cap(grow(p, 3.2), .35, pc); } catch (e) { /* an outline that crosses itself: no pavement there */ } };
      let i = -1;
      for (const raw of R) {
        i++; const p = outline(raw); if (i % 12 === 11) { yield; }
        if (p.length < 3) { continue; }
        const z = sizeOf(p), h = Math.max(4, raw[0]), m = tiles[cell(z.cx - mid[0]) * 3 + cell(z.cy - mid[1])], s = (i * 7919) % 97, k = tint(z, s % 7); pad(p); m.ctr = [z.cx, z.cy, z.rad * .72, h];
        try { m.prism(p, h, { bevel: Math.min(1.1, z.thick * .3, h * .3), wall: CREAM[(s + k) % 7], roof: ROOF[(s * 3 + k) % 6], cell: 4.6, seed: s }); } catch (e) { /* the same: its walls stay, its roof does not */ }
      }
      for (const o of own) { pad(outline(o)); }
      const g = new THREE.Group(), b = new THREE.Mesh(pads.geo(), padMat); b.receiveShadow = true; b.frustumCulled = false; g.add(b); g.userData.tiles = [];
      for (const m of tiles) { yield; if (m.p.length) { const a = new THREE.Mesh(m.geo(), matCity); a.geometry.computeBoundingSphere(); a.geometry.boundingSphere.radius += 12; a.castShadow = a.receiveShadow = true; a.customDepthMaterial = depthCity; g.add(a); g.userData.tiles.push(a); } }
      return g; }
    // open country on the way between two cities: it repeats every 600, so it never ends
    const GREEN = ['#4ba35f', '#3a8f5c', '#64b364', '#e0b65a'].map(hex), FIELD = ['#97cb80', '#a9d28a', '#c9d987', '#e8d27c'].map(hex), TRUNK = hex('#8f4a2e');
    function thing(m, i, z0) {   // field, farm, hill or tree number i of a stretch that begins at z0
      const n = chance, z = z0 + n(i + 1) * 600, sd = i % 2 ? 1 : -1, x = sd * (74 + n(i + 71) ** 1.6 * 720), k = n(i + 143), s = .8 + n(i + 211) * .8;
      if (i < 12) { m.cap(rect(sd * (150 + n(i + 71) * 520), z, 60 + 50 * k, 34 + 40 * n(i + 9)), .3 + i * .01, FIELD[i % 4]); }
      else if (i < 17 && Math.abs(x) > 110) { m.prism(rect(x, z, 13 * s, 10 * s), 15 * s, { bevel: 1.4, wall: CREAM[i % 7], roof: ROOF[i % 6], cell: 4.6, seed: i }); }
      else if (i < 21) { m.prism(ring(sd * (560 + 260 * k), z, 90 + 60 * k, 12), 50 + 46 * k, { bevel: 44, seg: 3, wall: GREEN[1], roof: GREEN[i % 3] }); }
      else { m.prism(ring(x, z, 1.7 * s, 5), 8 * s, { bevel: .4, wall: TRUNK, roof: TRUNK }); m.prism(ring(x, z, 9 * s, 8), 24 * s, { y0: 6 * s, bevel: 7 * s, seg: 2, wall: GREEN[i % 4], roof: GREEN[(i + 1) % 4] }); } }
    function country() {
      const m = new Mesh3(), g = new THREE.Group(), road = hex('#566873'), dash = hex('#ffe9b8');
      for (let t = -3; t < 2; t++) { for (let i = 0; i < 52; i++) { thing(m, i, t * 600); } }
      for (let z = -1800; z < 1200; z += 40) { m.cap(rect(0, z + 20, 21, 20), .6, road); m.cap(rect(0, z + 20, 1.3, 9), .9, dash); }
      const a = new THREE.Mesh(m.geo(), matCity); a.castShadow = a.receiveShadow = true; a.frustumCulled = false; g.add(a); g.userData.tiles = []; return g; }

    // ---------- a house of the street, turned to its own axes, base at 0, centred. userData: its outline p, the way its door faces
    const PAL = ['#ffc02e', '#ff7650', '#2fb457', '#2f9df0', '#ff9a24', '#a46bf2', '#17b8a6', '#f4598a'], shade = (c, k) => hex(c).lerp(hex(k > 0 ? '#fff6dc' : '#3b2417'), Math.abs(k));
    function door(m, p, h) {   // on the longest wall
      let b = 0, k = 0; p.forEach((a, j) => { const l = long(p[(j + 1) % p.length], a); if (l > b) { b = l; k = j; } });
      const A = p[k], Q = p[(k + 1) % p.length], dx = (Q[0] - A[0]) / b, dy = (Q[1] - A[1]) / b, nx = dy, ny = -dx, X = (A[0] + Q[0]) / 2, Y = (A[1] + Q[1]) / 2, z = Math.min(1, b / 7);
      const leaf = (w, t, y, c) => { const x0 = X - dx * w, y0 = Y - dy * w, x1 = X + dx * w, y1 = Y + dy * w; m.prism(clean([[x0, y0], [x1, y1], [x1 + nx * t, y1 + ny * t], [x0 + nx * t, y0 + ny * t]]), y, { bevel: .25, wall: hex(c), roof: hex(c), floor: 1 }); };
      leaf(2.3 * z, .7, Math.min(5.4, h * .7), '#fff3d6'); leaf(1.5 * z, .95, Math.min(4.4, h * .58), '#8f4a2e'); return Math.atan2(nx, ny); }
    function house(h, i, colour) {
      const c = Math.cos(-h.t), s = Math.sin(-h.t), p = round(clean(h.p.map(q => { const x = q[0] - h.c[0], y = q[1] - h.c[1]; return [x * c - y * s, x * s + y * c]; })), 1.9), m = new Mesh3(), col = colour || PAL[(i * 5 + (i >> 3)) % 8], low = Math.min(h.w, h.d, h.h), k = Math.min(1, low / 9), cream = hex('#fff3d6');
      m.prism(p, h.h, { bevel: Math.min(1.7, low * .22), seg: 3, wall: hex(col), roof: shade(col, .32), cell: 5.3, seed: i + 1, floor: 1 });
      const a = seat(p, h.w * .22, -h.d * .18, 1.5 * k), b = seat(p, -h.w * .2, h.d * .12, 2.6 * k, a);   // the chimney and the room on the roof, never past its edge
      if (a) { m.box([a[0], h.h - .4, a[1]], [1.5 * k, 3.4 * k, 1.5 * k], shade(col, -.25), cream); }
      if (b) { m.box([b[0], h.h - .4, b[1]], [2.6 * k, 2.4 * k, 2.1 * k], cream, shade(col, .55)); }
      const way = door(m, p, h.h), mesh = new THREE.Mesh(m.geo(), matHouse); mesh.userData.p = p; mesh.userData.door = way; mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; return mesh; }

    // ---------- the holes left in the street: all of them in one piece, and each still appears when its house leaves. hole() gives a
    // light stand-in with nothing to draw: its `visible` puts the hole in the picture or takes it out, drop() takes it away for good
    const RIM = hex('#57402f'), EARTH = hex('#7c5a3e'), pits = { list: [], grown: false, stale: false, all: [], mesh: new THREE.Mesh(new THREE.BufferGeometry(), matPlain('#ffffff', { vertexColors: true, roughness: 1 })) };
    pits.mesh.receiveShadow = true; pits.mesh.frustumCulled = false; pits.mesh.visible = false; scene.add(pits.mesh);
    function hole(h) {
      const k = new THREE.Object3D(), pit = { p: clean(h.p), on: true, from: 0, to: 0 }; k.userData.pit = pit; pits.list.push(pit); pits.grown = true;
      Object.defineProperty(k, 'visible', { configurable: true, enumerable: true, get: () => pit.on, set: v => { if (pit.on !== !!v) { pit.on = !!v; pits.stale = true; } } }); return k; }
    function dig() {   // before each picture, and only when a hole is new, gone, shown or hidden
      if (pits.grown) { const m = new Mesh3(); for (const q of pits.list) { q.from = m.i.length; m.cap(grow(q.p, 1.1), .5, RIM); m.cap(grow(q.p, -.4), .72, EARTH); q.to = m.i.length; }
        pits.all = m.i; pits.mesh.geometry.dispose(); pits.mesh.geometry = m.geo(); }
      const ix = pits.mesh.geometry.index; let n = 0; for (const q of pits.list) { if (q.on) { for (let i = q.from; i < q.to; i++) { ix.array[n++] = pits.all[i]; } } }
      if (ix) { ix.needsUpdate = true; }
      pits.mesh.geometry.setDrawRange(0, n); pits.mesh.visible = n > 0; pits.grown = pits.stale = false; }

    // ---------- ground, sky, light
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(5200, 5200, 90, 90).rotateX(-Math.PI / 2), matPlain('#7fb887', { roughness: 1 })); ground.receiveShadow = true; ground.frustumCulled = false; scene.add(ground);
    const sky = new THREE.Mesh(new THREE.SphereGeometry(3600, 24, 24), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { a: { value: hex('#2f7f8f') }, b: { value: hex('#9fd0c4') }, c: { value: hex('#ffe2a8') }, s: { value: new V3(0, 0, 1) }, sc: { value: hex('#fff1c4') } }, vertexShader: 'varying vec3 d; void main(){ d=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'uniform vec3 a,b,c,s,sc; varying vec3 d; void main(){ vec3 n=normalize(d); float y=n.y; vec3 k=mix(c,b,smoothstep(-.02,.2,y)); k=mix(k,a,smoothstep(.16,.75,y)); float g=max(0.,dot(n,s)); k=mix(k,sc,pow(g,10.)*.5+pow(g,260.)*.9); gl_FragColor=vec4(k,1.); \n#include <colorspace_fragment>\n }' })); sky.frustumCulled = false; scene.add(sky);
    scene.fog = new THREE.Fog('#f3ecc9', 560, 1450);
    const SPAN = 330, sun = new THREE.DirectionalLight('#ffe2ac', 3.3), hemi = new THREE.HemisphereLight('#cfeef0', '#7a9c72', 1.25), fill = new THREE.DirectionalLight('#fff0d8', .9); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); Object.assign(sun.shadow.camera, { left: -SPAN, right: SPAN, top: SPAN, bottom: -SPAN, near: 10, far: 1700 }); sun.shadow.bias = -.0006; sun.shadow.normalBias = 1.1; scene.add(sun, sun.target, hemi, fill, fill.target);

    // ---------- how fine the picture is: 0 the finest .. 3. The step itself is never seen: the picture gets finer or simpler a little at a
    // time, and the edge of a shadow is as wide on the small map as on the big one. Shadows are painted every picture or every other one
    const FINE = [[2, 2048, 1], [1.5, 1024, 1], [1.15, 1024, 2], [.9, 1024, 2]], view = { w: 0, h: 0, ratio: 0, want: 1, wait: 0, every: 1, turn: 0 };
    const repaint = () => { if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } view.turn = 0; };
    const resize = r => { view.ratio = r; view.wait = 8; R.setDrawingBufferSize(view.w, view.h, r); };
    const quality = (q, w, h) => {
      const [d, s, e] = FINE[q]; view.every = e; view.want = Math.min(window.devicePixelRatio || 1, d); view.turn = 0; if (sun.shadow.mapSize.x !== s) { sun.shadow.mapSize.set(s, s); repaint(); }
      sun.shadow.radius = s / 1024; if (view.w === w && view.h === h) { return; }
      view.w = w; view.h = h; resize(view.want); cam.aspect = w / h; cam.updateProjectionMatrix(); };
    const draw = () => {
      if (view.ratio !== view.want && --view.wait <= 0) { const d = view.want - view.ratio; resize(Math.abs(d) < .13 ? view.want : view.ratio + Math.sign(d) * .12); }
      if (pits.grown || pits.stale) { dig(); }
      if (view.turn++ % view.every === 0) { R.shadowMap.needsUpdate = true; }
      R.render(scene, cam); };
    // the light the houses reflect. Called again when the graphics memory was lost and is back: this light and the shadows live only there
    let shine = null; const env = () => {
      const e = new THREE.Scene(), a = new THREE.Mesh(new THREE.SphereGeometry(50, 16, 16), new THREE.MeshBasicMaterial({ color: '#7db8bb', side: THREE.BackSide })), b = new THREE.Mesh(new THREE.PlaneGeometry(60, 26), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 4.2, 3) })), c = new THREE.Mesh(new THREE.CircleGeometry(50, 20), new THREE.MeshBasicMaterial({ color: '#2c5a6a' }));
      b.position.set(-18, 32, 26); b.lookAt(0, 0, 0); c.rotation.x = -Math.PI / 2; c.position.y = -14; e.add(a, b, c);
      const pm = new THREE.PMREMGenerator(R), old = shine; shine = pm.fromScene(e, .04); matHouse.envMap = shine.texture; pm.dispose(); for (const m of [a, b, c]) { m.geometry.dispose(); m.material.dispose(); }
      if (old) { old.dispose(); }
      repaint(); };
    env();
    const glowTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.35, 'rgba(255,255,255,.45)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); })();

    // ---------- the giant that is drawn: houses hung on twelve moving parts, the road as its backbone, a face
    // its paints are made once: a giant is built again on every journey, and nothing has to be prepared again for it
    const skin = { road: matPlain('#566873', { roughness: .75 }), dash: matPlain('#ffe9b8', { roughness: .8 }), gold: matPlain('#ffc53a', { roughness: .25, metalness: .1 }), white: matPlain('#fffdf6', { roughness: .18, emissive: hex('#5a5850') }), black: matPlain('#1d2b33', { roughness: .12 }), cheek: matPlain('#ff8f7a', { roughness: .6 }), cream: matPlain('#fff6e0', { roughness: .4 }), wood: matPlain('#8f4a2e'),
      spark: patch(new THREE.MeshBasicMaterial({ color: '#ffffff', fog: false })), pane: patch(new THREE.MeshBasicMaterial({ color: '#ffd65c', fog: false })), lamp: new THREE.SpriteMaterial({ map: glowTex, color: '#ffb22e', transparent: true, opacity: .55, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending, fog: false }) }; kept.push(skin.lamp);
    // how a house lies in place i of the body (q: Y.build().place[i]), as a turn inside its part
    const lie = (q, i, out = new THREE.Quaternion()) => { const [a, b, c] = axesOf(q, i); return out.setFromRotationMatrix(new THREE.Matrix4().set(...a, 0, ...b, 0, ...c, 0, 0, 0, 0, 1)); };
    function merge(list, walls) {   // list: { geometry, matrixWorld, material }; walls: with their windows and their own colours
      let nv = 0, ni = 0; for (const o of list) { nv += o.geometry.attributes.position.count; ni += o.geometry.index.count; }
      const p = new Float32Array(nv * 3), n = new Float32Array(nv * 3), c = new Float32Array(nv * 3), w = new Float32Array(nv * 4), ix = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni), v = new V3(), nm = new THREE.Matrix3(); let a = 0, b = 0;
      for (const o of list) {
        const { position: P, normal: N, color: C, aW } = o.geometry.attributes, I = o.geometry.index, M = o.matrixWorld; nm.getNormalMatrix(M);
        for (let i = 0; i < P.count; i++) { const k = (a + i) * 3; v.fromBufferAttribute(P, i).applyMatrix4(M).toArray(p, k); v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize().toArray(n, k); if (!walls) { o.material.color.toArray(c, k); } }
        if (walls) { c.set(C.array, a * 3); w.set(aW.array, a * 4); }
        for (let i = 0; i < I.count; i++) { ix[b + i] = I.getX(i) + a; }
        a += P.count; b += I.count; }
      const g = new THREE.BufferGeometry(), f = (k, arr, s) => g.setAttribute(k, new THREE.BufferAttribute(arr, s)); f('position', p, 3); f('normal', n, 3); f('color', c, 3); if (walls) { f('aW', w, 4); f('aC', new Float32Array(nv * 4), 4); }
      g.setIndex(new THREE.BufferAttribute(ix, 1)); return g; }
    // everything that moves together becomes one piece: some twenty pieces to draw and not eighty
    function weld(part, mats, to) {
      const l = []; part.traverse(o => { if (o.isMesh && mats.includes(o.material)) { l.push(o); } }); if (!l.length) { return null; }
      const one = new THREE.Mesh(merge(l, to === matHouse), to); one.castShadow = one.receiveShadow = true; one.frustumCulled = false; for (const o of l) { o.removeFromParent(); o.geometry.dispose(); }
      part.add(one); return one; }
    function roads(parts, S) {   // the road: it holds the parts together and shows at the joints
      const tube = (b, a, c, r) => {
        const A = new V3(...a).multiplyScalar(S), C = new V3(...c).multiplyScalar(S), l = A.distanceTo(C), m = new THREE.Mesh(new THREE.CapsuleGeometry(r * S, l, 6, 14), skin.road); m.position.copy(A).lerp(C, .5); m.quaternion.setFromUnitVectors(new V3(0, 1, 0), C.clone().sub(A).normalize()); parts[b].add(m);
        for (const at of [A, C]) { const d = new THREE.Mesh(new THREE.TorusGeometry(r * S * 1.02, .55, 6, 24), skin.dash); d.position.copy(at); d.quaternion.copy(m.quaternion).multiply(new THREE.Quaternion().setFromAxisAngle(new V3(1, 0, 0), Math.PI / 2)); parts[b].add(d); } };
      tube(0, [0, .02, 0], [0, .42, 0], .05); tube(0, [.2, .34, 0], [-.2, .34, 0], .036); tube(0, [.115, 0, 0], [-.115, 0, 0], .045); tube(1, [0, 0, 0], [0, .1, 0], .06);
      for (const [u, l] of [[2, 3], [4, 5]]) { tube(u, [0, 0, 0], [0, -.2, 0], .032); tube(l, [0, 0, 0], [0, -.22, 0], .03); }
      for (const [u, l, f] of [[6, 7, 8], [9, 10, 11]]) { tube(u, [0, 0, 0], [0, -.29, 0], .044); tube(l, [0, 0, 0], [0, -.28, 0], .04); tube(f, [0, 0, 0], [0, -.04, .05], .045); } }
    function eye(s, S) {
      const e = new THREE.Group(), r = .069 * S, w = new THREE.Mesh(new THREE.SphereGeometry(r, 28, 20), skin.white), pg = new THREE.Group(), pu = new THREE.Mesh(new THREE.SphereGeometry(r * .56, 24, 16), skin.black), hi = new THREE.Mesh(new THREE.SphereGeometry(r * .17, 10, 8), skin.spark);
      e.position.set(s * .086 * S, 0, 0); w.scale.set(1, 1.12, .55); w.castShadow = true; pu.scale.set(1, 1.12, .4); pu.position.z = r * .46; hi.position.set(-r * .2, r * .26, r * .7); pg.add(pu, hi);
      const lid = new THREE.Mesh(new THREE.SphereGeometry(r * 1.07, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2), skin.gold), rim = new THREE.Mesh(new THREE.TorusGeometry(r, r * .09, 8, 32), skin.black); lid.scale.set(1, 1.12, .62); rim.scale.set(1, 1.12, 1); e.add(w, pg, lid, rim); return { e, pg, lid, r }; }
    function faceOf(S, z) {
      const face = new THREE.Group(), eyes = [eye(1, S), eye(-1, S)]; face.position.set(0, .19 * S, (z + .004) * S); for (const o of eyes) { face.add(o.e); }
      for (const s of [1, -1]) { const c = new THREE.Mesh(new THREE.SphereGeometry(.03 * S, 16, 12), skin.cheek); c.scale.set(1.25, .8, .35); c.position.set(s * .15 * S, -.078 * S, -.002 * S); face.add(c); }
      const smile = new THREE.Mesh(new THREE.TorusGeometry(.044 * S, .0095 * S, 8, 24, Math.PI * .84), skin.black), oh = new THREE.Mesh(new THREE.SphereGeometry(.026 * S, 18, 12), skin.black); smile.rotation.z = Math.PI + Math.PI * .08; smile.position.set(0, -.066 * S, .01 * S); oh.scale.set(1, 1.1, .4); oh.position.set(0, -.1 * S, .008 * S); face.add(smile, oh); return { face, eyes, smile, oh }; }
    // the lit window of the player's own house, in the chest: in front of whatever house stands out there
    function windowOf(Z, at, S) {
      const o = Z[at], [x, y] = o.c, own = o.c[2] + o.s[2] / 2, over = z => z.part === o.part && Math.abs(z.c[0] - x) < z.s[0] / 2 + .04 && Math.abs(z.c[1] - y) < z.s[1] / 2 + .04, z = Math.min(own + .06, Math.max(own, ...Z.filter(over).map(q => q.c[2] + q.s[2] / 2)));
      const win = new THREE.Group(), wx = 12, wy = 12.5, fr = new Mesh3(); win.position.set(x * S, (y + .004) * S, z * S + .4); fr.box([0, 0, 0], [wx / 2 + 1.5, 1, wy / 2 + 1.5], hex('#fff6e0')); const frame = new THREE.Mesh(fr.geo().rotateX(Math.PI / 2), skin.cream), pane = new THREE.Mesh(new THREE.PlaneGeometry(wx, wy), skin.pane); pane.position.z = 1.25;
      const bar = (w, h) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, .9), skin.wood); b.position.z = 1.4; return b; }; win.add(frame, pane, bar(1.1, wy), bar(wx, 1.1)); return { win, pane }; }

    class Giant {
      constructor(L, Y, H, asg) {
        const B = Y.build(H, asg), S = B.S, G = new THREE.Group(), Z = fit(Y, B); Object.assign(this, { G, S, B, Z, L, Y, blink: 0, gaze: [0, 0], mood: 0, guests: new Map(), base: [], walls: [], stale: new Set(), gp: new V3(), gt: new V3() });
        this.parts = L.PARTS.map(() => { const g = new THREE.Group(); g.matrixAutoUpdate = false; G.add(g); return g; }); }
      // a little at a time: joining the houses of a part is the long piece of work. It enters the picture whole, at the end
      *make(H, meshes, mine, extra) {
        const { G, S, B, Z, L } = this;
        B.place.forEach((q, i) => { const g = new THREE.Group(), m = meshes[q.house], z = Z[i]; lie(q, i, g.quaternion); g.position.set(z.c[0] * S, z.c[1] * S, z.c[2] * S); m.position.set(0, -H[q.house].h / 2 * z.k, 0); m.quaternion.identity(); m.scale.setScalar(z.k); m.visible = true; g.add(m); this.parts[L.PIDX[q.part]].add(g); });
        roads(this.parts, S); this.hands = [3, 5].map(b => { const m = new THREE.Mesh(new THREE.SphereGeometry(.052 * S, 20, 16), skin.gold); m.position.set(0, -.265 * S, 0); m.castShadow = true; this.parts[b].add(m); return m; });
        Object.assign(this, faceOf(S, Math.max(0, ...Z.filter(z => z.part === 'head').map(z => z.c[2] + z.s[2] / 2)))); this.parts[1].add(this.face);
        const at = Math.max(0, B.place.findIndex(q => q.house === mine)); Object.assign(this, windowOf(Z, at, S)); this.parts[L.PIDX[B.place[at].part]].add(this.win); this.glow = new THREE.Sprite(skin.lamp); this.glow.scale.setScalar(62); yield;
        if (extra) { const m = extra.mesh; m.visible = true; m.quaternion.identity(); m.position.set(.2 * S, .4 * S, -.01 * S); this.parts[0].add(m); }
        G.updateMatrixWorld(true); for (const p of this.parts) { weld(p, [skin.road, skin.dash], bone); this.walls.push(weld(p, [matHouse], matHouse)); yield; }
        scene.add(G, this.glow); }
      set(L, s) { const { R, P } = s, { S, parts } = this; for (let b = 0; b < L.NB; b++) { const r = b * 9, p = b * 3; parts[b].matrix.set(R[r], R[r + 1], R[r + 2], P[p] * S, R[r + 3], R[r + 4], R[r + 5], P[p + 1] * S, R[r + 6], R[r + 7], R[r + 8], P[p + 2] * S, 0, 0, 0, 1); parts[b].matrixWorldNeedsUpdate = true; } if (this.stale.size) { this.knit(); } }
      // open 0..1, gaze -1..1, mood 1 happy .. -1 worried
      look(open, gx, gy, mood) { for (const e of this.eyes) { e.pg.position.set(gx * e.r * .34, gy * e.r * .36, 0); e.lid.rotation.x = -.95 + (1 - open) * 1.55 - Math.max(0, gy) * .1; } const h = Math.max(0, Math.min(1, mood * .5 + .5)); this.smile.scale.setScalar(.001 + h * 1.1); this.oh.scale.set(.001 + (1 - h), .001 + (1 - h) * 1.1, .4); }
      shine() { const { gp, gt } = this; gp.setFromMatrixPosition(this.win.matrixWorld); gt.copy(cam.position).sub(gp).normalize(); const dx = gp.x - U.uO.value.x, dz = gp.z - U.uO.value.z; gp.addScaledVector(gt, 12); gp.y -= U.uK.value * (dx * dx + dz * dz); this.glow.position.copy(gp); }
      knit() {   // the small houses of other cities become part of the piece they hang on: nothing more to draw
        for (const b of this.stale) { const m = this.walls[b], own = this.base[b], l = [...this.guests.values()].filter(v => v.b === b); if (m.geometry !== own) { m.geometry.dispose(); } m.geometry = l.length ? merge([{ geometry: own, matrixWorld: new THREE.Matrix4() }, ...l], true) : own; }
        this.stale.clear(); }
      free() { scene.remove(this.G); scene.remove(this.glow); this.G.traverse(o => { if (o.isMesh) { o.geometry.dispose(); } }); for (const v of this.guests.values()) { v.geometry.dispose(); } for (const g of this.base) { if (g) { g.dispose(); } } this.guests.clear(); this.stale.clear(); } }
    function* giantG(L, Y, H, meshes, asg, mine, extra) { const g = new Giant(L, Y, H, asg); yield; yield* g.make(H, meshes, mine, extra); return g; }
    const giant = (...a) => { const run = giantG(...a); let r = run.next(); while (!r.done) { r = run.next(); } return r.value; };   // the same, all at once
    // ---------- a small house of another city, on a free place of the body: slot 0 .. VISITORS - 1 (0 is the free shoulder, 8 to 15 are
    // behind). raw: [height, x, y, x, y ...] in any unit, or a house of Y.house(). All are drawn the same size. The same slot again:
    // the new house takes the place of the old one. Result: { part, m, c, s } as in Y.build().lumps, or null when nothing was hung
    const VISITORS = SPOTS.length, SMALL = 10.5, MOST = 12.5, MODEL = 18;
    function addVisitor(g, slot, raw, colour) {
      const spot = SPOTS[slot], h = raw && (raw.p ? raw : g.Y.house(raw)); if (!spot || !h || !h.vol) { return null; }
      const f = MODEL / Math.cbrt(h.vol), u = { p: h.p.map(q => [q[0] * f, q[1] * f]), c: [h.c[0] * f, h.c[1] * f], t: h.t, w: h.w * f, d: h.d * f, h: h.h * f }, k = Math.min(SMALL / MODEL, MOST / Math.max(u.w, u.d, u.h));
      const [part, ax, side] = spot, S = g.S, b = g.L.PIDX[part], at = against(g.Z, spot).map(v => v * S), m = house(u, slot, colour || PAL[(slot * 3 + 2) % 8]);
      let way = 0; if (ax === 0) { way = side * Math.PI / 2; } else if (ax === 2) { way = side > 0 ? 0 : Math.PI; }   // the door looks away from the body; on top, to the front
      const turn = way - m.userData.door, c = Math.cos(turn), s = Math.sin(turn), out = [0, 0, 0];
      if (ax === 1) { out[1] = -.6; } else {   // its back wall against the body
        let near = 1e9; for (const q of m.userData.p) { near = Math.min(near, side * (ax === 0 ? q[0] * c + q[1] * s : q[1] * c - q[0] * s)); }
        out[ax] = side * (-near * k - .6); out[1] -= u.h * k / 2; }
      dropVisitor(g, slot); if (!g.base[b]) { g.base[b] = g.walls[b].geometry; }
      const pos = new V3(at[0] + out[0], at[1] + out[1], at[2] + out[2]); g.guests.set(slot, { b, geometry: m.geometry, matrixWorld: new THREE.Matrix4().compose(pos, new THREE.Quaternion().setFromAxisAngle(new V3(0, 1, 0), turn), new V3(k, k, k)) }); g.stale.add(b);
      return { part, m: (MODEL * k) ** 3, c: [pos.x / S, (pos.y + u.h * k / 2) / S, pos.z / S], s: [u.w * k / S, u.h * k / S, u.d * k / S] }; }

    // ---------- the road pulled out of the ground, a soft ribbon through the points
    const strandMat = matPlain('#7c8f97', { roughness: .8, emissive: hex('#1e3038'), side: THREE.DoubleSide });
    const strand = (() => {
      const N = 150, M = 8, g = new THREE.BufferGeometry(), p = new Float32Array(N * M * 3), n = new Float32Array(N * M * 3), ix = []; for (let i = 0; i < N - 1; i++) { for (let j = 0; j < M; j++) { const a = i * M + j, b = i * M + (j + 1) % M; ix.push(a, b, a + M, b, b + M, a + M); } }
      g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(n, 3)); g.setIndex(ix); const m = new THREE.Mesh(g, strandMat); m.castShadow = true; m.frustumCulled = false; m.visible = false; scene.add(m);
      const c = new THREE.CatmullRomCurve3([], false, 'centripetal'), A = new V3(), Z = new V3(), T = new V3(), B = new V3(), Q = new V3(), up = new V3(0, 0, 1), cs = Array.from({ length: M }, (_, j) => Math.cos(j / M * 6.2832)), sn = Array.from({ length: M }, (_, j) => Math.sin(j / M * 6.2832));
      const slice = (i, w, t) => { for (let j = 0; j < M; j++) { const x = cs[j], y = sn[j], k = (i * M + j) * 3; p[k] = A.x + B.x * x * w + Q.x * y * t; p[k + 1] = A.y + B.y * x * w + Q.y * y * t; p[k + 2] = A.z + B.z * x * w + Q.z * y * t; n[k] = B.x * x * .3 + Q.x * y; n[k + 1] = B.y * x * .3 + Q.y * y; n[k + 2] = B.z * x * .3 + Q.z * y; } };
      return { mesh: m, set(pts, w = 3.6, t = .9) {
        c.points = pts; c.getPoint(0, A);
        for (let i = 0; i < N; i++) {
          if (i < N - 1) { c.getPoint((i + 1) / (N - 1), Z); T.subVectors(Z, A); if (T.lengthSq() < 1e-8) { T.set(0, 1, 0); } T.normalize(); }
          B.crossVectors(T, up); if (B.lengthSq() < .01) { B.set(1, 0, 0); }
          B.normalize(); Q.crossVectors(B, T).normalize(); slice(i, w, t); A.copy(Z); }
        g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = true; m.visible = true; } }; })();
    // ---------- dust
    const puffs = Array.from({ length: 54 }, () => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: '#ffeccb', transparent: true, opacity: 0, depthWrite: false })); s.visible = false; scene.add(s); return { s, t: 9, d: 1, v: new V3(), p: new V3(), k: 1 }; }); let pi = 0;
    const dust = (x, z, n, r, k = 1) => { for (let i = 0; i < n; i++) { pi = (pi + 1) % puffs.length; const q = puffs[pi], a = i / n * 6.283 + i * .7; q.t = 0; q.d = 1.5 + (i % 5) * .25; q.k = k; q.p.set(x + Math.cos(a) * r, 4, z + Math.sin(a) * r); q.v.set(Math.cos(a) * 26 * k, 7 + (i % 4) * 4, Math.sin(a) * 26 * k); q.s.visible = true; } };
    const tick = dt => { for (const q of puffs) { if (!q.s.visible) { continue; } q.t += dt; const u = q.t / q.d; if (u >= 1) { q.s.visible = false; continue; } const e = 1 - (1 - u) ** 3; q.s.position.set(q.p.x + q.v.x * e, q.p.y + q.v.y * e, q.p.z + q.v.z * e); q.s.scale.setScalar((18 + 46 * e) * q.k); q.s.material.opacity = .5 * (1 - u) ** 1.4 * Math.min(1, u * 9); } };

    // ---------- day and evening, the sun, from the stage to the screen
    // clouds far away, all round, three soft puffs each. They go with the sky, so they never come nearer
    const cloudMat = new THREE.SpriteMaterial({ map: glowTex, color: '#ffffff', transparent: true, opacity: .85, depthWrite: false, fog: false });
    for (let i = 0; i < 9; i++) {
      const a = i * .7 + (i % 3) * .16, y = 620 + (i * 37 % 5) * 150, k = .8 + (i * 3 % 4) * .18;
      for (const [dx, dy, big] of [[-.075, -20, .8], [0, 30, 1.15], [.08, -14, .9]]) { const c = new THREE.Sprite(cloudMat); c.position.set(Math.sin(a + dx * k) * 3000, y + dy * k, Math.cos(a + dx * k) * 3000); c.scale.set(620 * big * k, 300 * big * k, 1); sky.add(c); }
    }
    const mood = night => { U.uNight.value = night; const u = sky.material.uniforms, l = (a, b) => hex(a).lerp(hex(b), night); u.a.value = l('#3f9fd6', '#1d3f5c'); u.b.value = l('#a9ddee', '#3f7f92'); u.c.value = l('#ffeab8', '#ffb469'); cloudMat.opacity = .85 - night * .5; cloudMat.color = l('#ffffff', '#ffd2a0'); u.sc.value = l('#fff3cc', '#ffc27a'); scene.fog.color = l('#f3ecc9', '#c79a78'); sun.color = l('#ffdca0', '#ffb070'); sun.intensity = 3 - night * 1.5; hemi.intensity = 1.7 - night * .6; fill.intensity = .8 - night * .25; hemi.color = l('#dff4f0', '#7fa9c8'); };
    // the sun follows the giant by whole dots of the shadow map, counted across the light: so the edges of the shadows never tremble
    const sunDir = new V3(-.1, .44, .9).normalize(), across = new V3(0, 1, 0).cross(sunDir).normalize(), above = new V3().crossVectors(sunDir, across), DOT = 2 * SPAN / 1024; sky.material.uniforms.s.value.copy(sunDir);
    const light = (x, z) => {
      const t = sun.target.position, a = Math.round((x * across.x + z * across.z) / DOT) * DOT, b = Math.round((x * above.x + z * above.z) / DOT) * DOT, c = x * sunDir.x + z * sunDir.z; t.set(0, 0, 0).addScaledVector(across, a).addScaledVector(above, b).addScaledVector(sunDir, c);
      sun.position.copy(t).addScaledVector(sunDir, 800); fill.position.set(cam.position.x, 330, cam.position.z); fill.target.position.set(x, 0, z); };
    const pv = new V3(), proj = (v, W, H, o = [0, 0, 0]) => { const dx = v.x - U.uO.value.x, dz = v.z - U.uO.value.z; pv.set(v.x, v.y - U.uK.value * (dx * dx + dz * dz), v.z).project(cam); o[0] = (pv.x * .5 + .5) * W; o[1] = (-pv.y * .5 + .5) * H; o[2] = pv.z; return o; };

    // ---------- giving everything back
    const unpit = pit => { const i = pits.list.indexOf(pit); if (i >= 0) { pits.list.splice(i, 1); pits.grown = true; } };
    const drop = o => { if (!o) { return; } o.removeFromParent(); o.traverse(x => { if (x.userData.pit) { unpit(x.userData.pit); } if (x.geometry && !x.isSprite) { x.geometry.dispose(); } }); };   // all sprites share one geometry
    let gone = false; const free = () => {
      if (gone) { return; } gone = true;
      scene.traverse(o => { if (o.geometry) { o.geometry.dispose(); } if (o.material) { o.material.dispose(); } }); for (const m of kept) { m.dispose(); }
      sun.dispose(); if (shine) { shine.dispose(); }
      glowTex.dispose(); pits.list.length = 0; kept.length = 0; scene.clear(); R.dispose(); R.forceContextLoss(); };
    mood(0); return { THREE, R, scene, cam, U, env, city, country, house, hole, giant, giantG, fit, lie, VISITORS, addVisitor, dropVisitor, strand, dust, tick, mood, light, proj, quality, draw, drop, free, matPlain, glowTex, sky, ground, hex };
  };
})();
if (typeof module !== 'undefined') { module.exports = makeWorld; }
