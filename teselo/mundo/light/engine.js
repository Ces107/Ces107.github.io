// Teselo 1.9.0 «Ciudad», the city in real light: WebGL2, our own code, no library. It draws the ground, the houses and what stands in the streets on a canvas
// UNDER core.js's: the same camera to the pixel (P(x, y, h): parallel, turned, tilted), so flags, coins and effects stay where they are. One sun or moon with
// real shadows, the light of the sky, darker where the houses close in, windows and lamps at night. Nothing is drawn while nothing changes.
// Who gets it: a strong phone, HQ city.light / city.glPct / city.glGpu (city.gl belongs to the engine of before 1.9.0 and is not read here). It is made a few milliseconds at a time while the painted map shows, then takes its place in
// 200 ms. A phone that draws it slowly keeps the painted map for two weeks; one that loses its graphics twice in a week, for good (sv.gl).
// M.light = { on, more, start(), stop(why), draw(now), still() -> its canvas with the picture in it, redress(), old }.
// sky.js: the hour; face.js: the pictures; city.js: the shapes; walk.js: down in the street. The weight: coord/v190/loops/L2-E5.md.
(function () {
  'use strict';
  const M = window.M;
  if (!M) return;
  const LT = M.light = M.light || {};
  const SHADOW = 2048, CELLS = 1024, HMAP = 512, BLUR = 256, MARKS = 1024, PX = 1.6e6;   // PX: the most pixels of its canvas

  // ================================================================ the shaders ================================
  const HEAD = '#version 300 es\nprecision highp float;precision highp int;precision highp sampler2D;precision highp sampler2DArray;precision highp sampler2DShadow;\n';
  const HOUSE = `uniform sampler2D uHouse;
  vec4 hs(int i, int k){ int n = i * 8 + k; return texelFetch(uHouse, ivec2(n & 1023, n >> 10), 0); }
  float lift(float zf, float zo, vec4 h){ return zf * h.x + zo * (zf > .5 ? clamp(h.x / 2.2, 0., 1.) : 1.); }
  `;
  const VS_SOLID = HEAD + `layout(location=0) in vec4 a0; layout(location=1) in vec4 a1; layout(location=2) in vec3 a2;
  uniform mat4 uVP; ` + HOUSE + `
  out vec3 vP; out vec3 vN; out vec2 vU; out float vZ; flat out int vI; flat out int vK;
  void main(){ int i = int(a1.z + .5); vec4 h = hs(i, 0); float z = lift(a0.z, a0.w, h);
    vP = vec3(a0.xy, z); vN = a2; vU = a1.xy; vZ = z; vI = i; vK = int(a1.w + .5); gl_Position = h.x < .05 ? vec4(2., 2., 2., 1.) : uVP * vec4(vP, 1.); }`;
  const VS_PROP = HEAD + `layout(location=0) in vec3 a0; layout(location=1) in vec3 a1; layout(location=2) in vec4 a2;
  layout(location=3) in vec4 i0; layout(location=4) in vec4 i1; layout(location=5) in vec2 i2; uniform mat4 uVP; ` + HOUSE + `
  out vec3 vP; out vec3 vN; out vec3 vO; out vec4 vC; flat out vec3 vT; flat out float vS;
  void main(){ float c = cos(i2.x), s = sin(i2.x), k = i0.w; vec3 q = a0 * k, n = a1; q.xy = vec2(q.x * c - q.y * s, q.x * s + q.y * c); n.xy = vec2(n.x * c - n.y * s, n.x * s + n.y * c);
    float z = i0.z; if (i1.w >= 0.) { vec4 h = hs(int(i1.w + .5), 0); float up = clamp((h.x - 1.) / 3., 0., 1.); q *= up; z = h.x + z * up; }
    vP = vec3(i0.xy + q.xy, z + q.z); vN = n; vO = a0; vC = a2; vT = i1.rgb; vS = i2.y; gl_Position = uVP * vec4(vP, 1.); }`;
  // down in the street (light/life.js): a standing cut-out that turns to the eye (or lies on a wall), and the soft shadow at its feet
  const VS_CARD = HEAD + `layout(location=0) in vec4 i0; layout(location=1) in vec4 i1; layout(location=2) in vec4 i2; uniform mat4 uVP; uniform vec3 uE; uniform float uFoot; out vec3 vP; out vec3 vU; out float vG; out float vF;
  void main(){ vF = clamp((distance(uE.xy, i0.xy) - i2.w) / 1.6, 0., 1.); vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1); vec2 n = dot(i1.zw, i1.zw) > .1 ? i1.zw : normalize(uE.xy - i0.xy), r = vec2(-n.y, n.x); float x = q.x - .5; vG = i2.y;
    if (uFoot > .5) { vP = vec3(i0.xy + r * x * 2. * i2.z + n * (q.y - .5) * 1.3 * i2.z, .035); vU = vec3(q, 0.); } else { vP = vec3(i0.xy + r * x * i0.w, i0.z + q.y * i1.x); vU = vec3(i2.x > .5 ? 1. - q.x : q.x, 1. - q.y, i1.y); }
    gl_Position = uVP * vec4(vP, 1.); }`;
  const FS_NONE = HEAD + 'void main(){}';
  const VS_FULL = HEAD + 'out vec2 vU; void main(){ vec2 p = vec2(gl_VertexID & 1, gl_VertexID >> 1); vU = p; gl_Position = vec4(p * 2. - 1., 1., 1.); }';
  // the light, the same for everything
  const LIGHT = `uniform vec3 uAwake, uDir, uKey, uUp, uSide, uLow, uGlow, uSunSide, uFar, uZen, uHor, uLampC, uEye, uFwd, uAt; uniform float uWin, uNight, uMist, uSoft, uExp, uSnow, uWet, uReach, uNear, uSat, uAl; uniform vec3 uBack; uniform int uTaps; uniform mat3 uEraM; uniform vec4 uEraK; uniform vec3 uEra;
  uniform sampler2D uGrain; uniform mat4 uSM; uniform sampler2DShadow uShadow; uniform sampler2D uHigh, uLamp; uniform vec4 uBox;
  vec2 onMap(vec2 p){ return (p - uBox.xy) / (uBox.zw - uBox.xy); }
  const vec2 PD[12] = vec2[12](vec2(-.326,-.406),vec2(-.840,-.074),vec2(-.696,.457),vec2(-.203,.621),vec2(.962,-.195),vec2(.473,-.480),vec2(.519,.767),vec2(.185,-.893),vec2(.507,.064),vec2(.896,.412),vec2(-.322,-.933),vec2(-.792,-.598));
  float hash(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float noise(vec2 p){ return texture(uGrain, p / 256.).r; }
  vec3 look(vec3 p){ return uEye.z > 0. ? normalize(p - uEye) : uFwd; }
  const vec3 LUM = vec3(.2126, .7152, .0722);
  float sunOn(vec3 p, vec3 n){
    float nl = dot(n, uDir); if (nl <= 0.) return 0.;
    vec4 q = uSM * vec4(p + n * (.16 + .34 * (1. - nl)), 1.); q.xyz = q.xyz * .5 + .5;
    if (q.x < 0. || q.y < 0. || q.x > 1. || q.y > 1.) return 1.;
    float a = hash(gl_FragCoord.xy) * 6.2832, c = cos(a), s = sin(a), v = 0.; mat2 m = mat2(c, s, -s, c);
    for (int i = 0; i < uTaps; i++) v += texture(uShadow, vec3(q.xy + m * PD[i] * uSoft, q.z - .0004));
    return v / float(uTaps); }
  float open(vec3 p, vec3 n){
    vec2 h = texture(uHigh, onMap(p.xy + n.xy * 3.)).rg * 90.;
    return (1. - .52 * clamp((h.r - p.z) / 11., 0., 1.)) * (1. - .42 * clamp((h.g - p.z) / 17., 0., 1.)); }
  vec3 lampAt(vec3 p, vec3 n){ return uLampC * dot(texture(uLamp, onMap(p.xy + n.xy * 1.4)).rg, vec2(1., uAwake.z)) * exp(-max(0., p.z - .6) / 3.6) * (n.z > .5 ? 1. : .85); }
  vec3 sky(vec3 d){ vec3 c = mix(uHor, uZen, pow(clamp(d.z, 0., 1.), .55)); return c + uGlow * 1.6 * pow(max(0., dot(d, uSunSide)), 3.); }
  vec3 lit(vec3 col, vec3 p, vec3 n, float ao){
    float s = max(0., dot(n, uDir)), sh = s > 0. ? sunOn(p, n) : 0., o = open(p, n) * ao;
    vec3 a = n.z > 0. ? mix(uSide, uUp, n.z) : mix(uSide, uLow, -n.z);
    a += uLow * .5 * (1. - abs(n.z)) + uGlow * max(0., dot(n, uSunSide)) * (1. - .5 * n.z);
    return col * (uKey * s * sh + a * o + lampAt(p, n)); }
  // the street's time (light/era.js): one matrix over the colours; contrast and how dark the corners are. uEra = the time before, the time now, how far between
  vec3 tint(vec3 c){ vec2 d = gl_FragCoord.xy * uEraK.zw - .5; return clamp((pow(max(vec3(0.), uEraM * c), vec3(1. / 2.2)) - .5) * uEraK.x + .5, 0., 1.) * (1. - uEraK.y * smoothstep(.12, .62, dot(d, d) * 1.3)); }
  float cob(vec2 p){ vec2 q = p * vec2(3.2, 5.2); q.x += .5 * mod(floor(q.y), 2.); vec2 f = abs(fract(q) - .5), w = fwidth(q); float far = clamp(max(w.x, w.y) * 1.6, 0., 1.); return mix(1. - .34 * smoothstep(.36, .5, max(f.x, f.y)) + .22 * (hash(floor(q)) - .5), 1., far); }
  // what the roads are made of: 0 asphalt, 1 cobbles, 2 patched asphalt, 3 grass
  vec3 tarOf(float e, vec2 p, float fine, float dust){ vec3 t = vec3(.225, .222, .27) * (.92 + .1 * fine + .05 * dust);
    if (e > 2.5) return mix(vec3(.16, .36, .19), vec3(.26, .47, .23), noise(p * .11)) * (.86 + .2 * noise(p * 1.7));
    if (e > 1.5) { vec2 c = floor(p / 3.7); return t * (hash(c + 3.) > .86 && fract(p.x / 3.7) > .12 && fract(p.y / 3.7) > .3 ? .74 : 1.06); }
    return e > .5 ? vec3(.40, .355, .31) * (.88 + .2 * fine) * cob(p) : t; }
  vec3 tarNow(vec2 p, float fine, float dust){ vec3 b = tarOf(uEra.y, p, fine, dust); return uEra.z < 1. ? mix(tarOf(uEra.x, p, fine, dust), b, uEra.z) : b; }
  float ages(float e){ return (abs(uEra.x - e) < .5 ? 1. - uEra.z : 0.) + (abs(uEra.y - e) < .5 ? uEra.z : 0.); }
  vec3 last(vec3 c, vec3 p){
    vec3 q = p - uAt; float d = dot(q, uFwd), f = uReach > 0. ? smoothstep(.35, 1., d / uReach) * uMist : 1. - exp(-max(0., d) * uMist * .004);
    c = mix(c, uFar, clamp(f, 0., .9)); c *= uExp;
    c *= .72; c = clamp((c * (2.51 * c + .03)) / (c * (2.43 * c + .59) + .14), 0., 1.); float l = dot(c, vec3(.2126, .7152, .0722)); c = max(vec3(0.), mix(vec3(l), c, uSat));
    return mix(uBack, tint(c), uAl); }
  `;
  // down in the street a house nearer than four metres goes, a grain at a time
  const NEAR = `
#ifdef WALK
  { float d = distance(vP, uEye); if (d < 4.6 && hash(gl_FragCoord.xy) > smoothstep(2.2, 4.6, d)) discard; }
#endif
  `;
  const FS_SOLID = HEAD + LIGHT + HOUSE + `in vec3 vP; in vec3 vN; in vec2 vU; in float vZ; flat in int vI; flat in int vK; out vec4 o;
  uniform sampler2DArray uWallC, uWallM, uRoofC, uRoofM, uBaseC; uniform float uTile, uOwn;
  vec3 warm(float h){ return h < .55 ? vec3(1., .57, .17) : h < .86 ? vec3(1., .70, .32) : vec3(1., .42, .12); }
  // a roof's pattern: from the map a breath of it, near the street whole
  vec3 cover(vec2 u, float l, vec3 tint){ vec3 t = texture(uRoofC, vec3(u, l)).rgb, a = textureLod(uRoofC, vec3(u, l), 8.).rgb; float m = texture(uRoofM, vec3(u, l)).r; t = mix(a, t, mix(.2, .8, uNear)); t *= t; t = mix(t, t * tint, m); return max(mix(t, vec3(dot(t, LUM)), .1 + .32 * uNight), vec3(.035)); }
  void main(){ ` + NEAR + `
    vec3 n = normalize(vN); vec4 h0 = hs(vI, 0), h1 = hs(vI, 1), h2 = hs(vI, 2), h3 = hs(vI, 3), h4 = hs(vI, 4); float seed = h0.z; vec3 view = look(vP); bool dressed = h3.w > .5; float mine = step(2.5, h0.w), up3 = max(uAwake.x, .35 * mine);
    vec3 c, e = vec3(0.); float ao = 1.;
    vec3 roof = mix(h4.rgb, mix(h2.rgb, h4.rgb, .25 * h4.a), uOwn);   // from far whose it is; near, its own tone under a wash of that colour
    if (vK == 0) {
      float len = vU.y, H = h0.x, cols = max(1., floor(len / 2.75 + .5)), rows = max(1., floor(H / 3.35 + .35)), plain = len < 2.1 || H < 1.2 ? 1. : 0.;
      float fu = vU.x / len * cols, fv = vP.z / H * rows; vec2 dx = vec2(dFdx(fu) / 3., dFdx(fv)), dy = vec2(dFdy(fu) / 3., dFdy(fv));
      float off = floor(hash(vec2(seed, 3.)) * 3.), low = fv < 1. && rows > 1.5 && plain < .5 ? 1. : 0.;
      vec3 t = low > .5 ? vec3((fu + off) / 3., -fv, h3.y) : vec3((fu + off) / 3., -(fv + floor(hash(vec2(seed, 5.)) * 2.)) / 2., h3.x);
      if (plain > .5) t.xy = vec2(.005, -fv / 2.);
      vec2 k = vec2(1., low > .5 ? 1. : .5);
      vec4 tx, m = vec4(0.); if (dressed && low > .5) tx = textureGrad(uBaseC, vec3(t.xy, h3.z), dx, dy); else { tx = textureGrad(uWallC, t, dx * k, dy * k); m = textureGrad(uWallM, t, dx * k, dy * k); } m.g *= 1. - plain;
      c = tx.rgb * tx.rgb; c *= dressed ? h1.rgb : mix(vec3(1.), h1.rgb * 1.04, m.r);
      vec2 cell = vec2(floor(fu), floor(fv)); float hh = hash(cell + vec2(seed * 7.3, seed * 1.7 + float(vI) * 3.1)), on = hh < h1.a * uWin * up3 ? 1. : 0.;
      float tilt = hash(cell + seed) - .5; vec3 r = reflect(view, normalize(n + vec3(tilt * .16, tilt * .12, tilt * .10)));
      // one window in twelve has its blind down, some of the way
      float bl = hash(cell * 2.3 + vec2(seed * .37, float(vI) * 1.9)), slat = low < .5 && bl < .083 ? step(1. - (.5 + 5.6 * bl), fract(fv) * 1.25 - .16) : 0.;
      if (slat > .5) { c = mix(c, mix(vec3(.80, .74, .62), h1.rgb, .25) * (.86 + .14 * step(.3, fract(vP.z * 9.)) * uNear), m.g * .92); m.g *= .1; }
      float glass = m.g; vec3 mirror = sky(vec3(r.xy, abs(r.z) + .05));
      c = mix(c, c * (dressed ? .8 : .42), glass);
      float up = fract(fv); vec3 w = warm(hash(cell * 1.7 + seed)) * (.55 + .75 * smoothstep(.95, .15, up)) * (.62 + .6 * hash(cell + 9.));
      e = glass * on * w * 1.35 * mix(.7, 1., uNight) * (.6 + tx.rgb * .8);
      float sp = pow(max(0., dot(r, uDir)), 46.); e += glass * (1. - on * .8) * (mirror * .24 + uKey * sp * .9 * sunOn(vP, n));
      ao = 1. - .3 * smoothstep(1.5, .1, H - vP.z) - .24 * smoothstep(2.4, 0., vP.z);
      e += c * vec3(1., .62, .28) * .05 * uWin * up3 * h1.a * (1. - glass);
      e += mine * uWin * (1. - glass) * c * vec3(1., .66, .34) * (.55 * exp(-vP.z / 3.2) + .34 * exp(-(H - vP.z) / 1.5));   // the player's houses: a warm light at their foot and under their eaves
    } else if (vK == 5) {
      float len = vU.y, cols = max(1., floor(len / 3.1 + .5)), fu = vU.x / len * cols, up = clamp((vP.z - h0.x) / 2.9, 0., 1.), x = abs(fract(fu) - .5), w = fwidth(fu), fr = clamp((.34 - x) / w + .5, 0., 1.) * step(.1, up) * step(up, .8), gl = clamp((.29 - x) / w + .5, 0., 1.) * clamp((x - .02) / w + .5, 0., 1.) * step(.14, up) * step(up, .76);
      c = mix(vec3(.93, .88, .79), h1.rgb, .22); c = mix(c, vec3(.96, .92, .86), fr); float hh = hash(vec2(floor(fu), seed * 3.7 + 11.)), on = hh < h1.a * uWin * up3 ? 1. : 0.;
      vec3 r = reflect(view, n); e = gl * (on * warm(hash(vec2(floor(fu), seed))) * 1.1 + (1. - on) * sky(vec3(r.xy, abs(r.z))) * .25); c = mix(c, vec3(.07, .12, .2), gl); if (len < 2.) { e = vec3(0.); }
      ao = 1. - .3 * smoothstep(.75, 1., up) - .2 * smoothstep(.3, 0., up);
    } else if (vK == 1) {
      c = cover(vU / uTile, h2.a, roof);
      if (h2.a > .5 && h2.a < 1.5) { vec3 r = reflect(view, n); e += pow(max(0., dot(r, uDir)), 22.) * uKey * .16 * sunOn(vP, n) + sky(vec3(r.xy, abs(r.z))) * .035; }
      c = mix(c, vec3(.86, .90, .96), uSnow * .72);
    } else if (vK == 2) {
      float ti = h2.a > .5 && h2.a < 1.5 ? 1. : 2.; c = cover(vP.xy / (ti < 1.5 ? 9. : 6.), ti, roof); if (ti > 1.5) c = mix(c, c * vec3(1.02, .93, .84) + .05, .35); c = mix(c, vec3(.86, .90, .96), uSnow * .8);
    } else if (vK == 6) {   // light/tower.js: the crown of gold of a tower of Infinito
      float rib = vU.y < 8. ? smoothstep(.10, .2, abs(fract(vU.x / 1.6) - .5)) : 1.; c = mix(vec3(.98, .62, .16), vec3(1., .80, .30), rib);
      vec3 r = reflect(view, n); e = c * vec3(1., .72, .34) * uWin * (.35 + 1.1 * rib) * (.45 + .55 * mine) + pow(max(0., dot(r, uDir)), 18.) * uKey * .5 * sunOn(vP, n) + sky(vec3(r.xy, abs(r.z))) * .10;
    } else {
      vec3 w = h1.rgb; if (dressed) { vec3 a = textureLod(uWallC, vec3(.5, .5, h3.x), 9.).rgb; w *= a * a; }
      c = vK == 3 ? mix(vec3(.90, .84, .74), w, .34) : w;
      // the edge of a roof in its owner's colour; of the player's, along the outline of the block, a thin white line, lit at night
      if (vK == 3 && vU.x > .5 && vU.y > -.5) { c = mix(c, h4.rgb * 1.1, h4.a * .9); float f = max(fwidth(vU.y), .02), l = mine * step(1.5, vU.x) * clamp((.5 - vU.y) / f + .5, 0., 1.) * .8; c = mix(c, vec3(.95, .92, .85), l); e += l * vec3(.95, .79, .53) * .55 * uWin + mine * h4.rgb * .1 * uWin; }
      if (vN.z > .5) c = mix(c, vec3(.9, .93, .98), uSnow * .8); }
    o = vec4(last(lit(c, vP, n, ao) + e, vP), 1.); }`;
  const FS_PROP = HEAD + LIGHT + `in vec3 vP; in vec3 vN; in vec3 vO; in vec4 vC; flat in vec3 vT; flat in float vS; out vec4 o;
  void main(){ ` + NEAR + `vec3 n = normalize(vN), c = vC.rgb, e = vec3(0.); int k = int(vC.a + .5); float ao = 1.;
    if (k == 1) c *= vT;
    else if (k == 2) { e = c * mix(.12, 3.0, uWin); c *= .8; }
    else if (k == 3) { vec3 q = floor(vO * 3.1 + vS * 7.); float a = hash(q.xy + q.z * 17.13), b = hash(q.yz + q.x * 5.7); n = normalize(n + (vec3(a, b, hash(q.xz)) - .5) * .62); c = vT * (.80 + .42 * a) * mix(.62, 1.16, smoothstep(-.7, .8, n.z)); if (vS > .8 && b > .93) c = vec3(.95, .36, .04); c = mix(c, vec3(.88, .92, .98), uSnow * smoothstep(.1, .6, n.z)); }
    else if (k == 4) { vec3 r = reflect(look(vP), n); e = sky(vec3(r.xy, abs(r.z))) * .4 + uKey * pow(max(0., dot(r, uDir)), 30.) * .5; }
    else if (k == 5) { e = vT * mix(.25, 3.2, uWin); c = vT * .6; }
    if (k == 3) { float s = dot(n, uDir) * .62 + .38; vec3 a = mix(uSide, uUp, max(0., n.z)) + uLow * .6 * max(0., -n.z) + uGlow * max(0., dot(n, uSunSide)); float w = s > 0. ? sunOn(vP + uDir * .6, uDir) : 0.; o = vec4(last(c * (uKey * max(0., s) * mix(.18, 1., w) + a * open(vP, vec3(0., 0., 1.)) + lampAt(vP, vec3(0., 0., 1.))), vP), 1.); return; }
    o = vec4(last(lit(c, vP, n, ao) + e, vP), 1.); }`;
  const VS_GROUND = HEAD + 'uniform mat4 uVP; uniform vec4 uBig; out vec3 vP; void main(){ vec2 p = vec2(gl_VertexID & 1, gl_VertexID >> 1); vP = vec3(mix(uBig.xy, uBig.zw, p), 0.); gl_Position = uVP * vec4(vP, 1.); }';
  const FS_GROUND = HEAD + LIGHT + `in vec3 vP; out vec4 o; uniform sampler2D uOne, uTwo, uMarks; uniform float uMarksOn, uDrawn; uniform vec4 uFlat, uWide;
  float edge(float d){ return clamp(.5 - d / max(fwidth(d), .02), 0., 1.); }
  float line(float x, float w){ float f = fwidth(x), d = abs(fract(x - .5) - .5); return clamp(1. - (d - w) / max(f, .001), 0., 1.) * clamp(1.4 - f * 5., 0., 1.); }
  void main(){ vec2 u = onMap(vP.xy), k = clamp(u, 0., 1.); vec4 a = (texture(uOne, k) - .5) * 32.; vec2 v = (vP.xy - uWide.xy) / (uWide.zw - uWide.xy); vec3 b = (texture(uTwo, clamp(v, 0., 1.)).rgb - .5) * 32.; vec2 p = vP.xy;
    float hull = a.r, foot = a.g, road = a.b, green = a.a, water = b.r, square = b.g, big = noise(p * .045), fine = noise(p * .9), dust = noise(p * 4.);
    // paving: warm stone, a joint every metre and a half
    vec3 pave = vec3(.62, .54, .43) * (.93 + .1 * fine); pave *= 1. - .13 * max(line(p.x / 1.6, .03), line(p.y / 1.6, .03));
    vec3 sq = vec3(.68, .50, .37) * (.92 + .1 * fine); sq *= 1. - .16 * max(line((p.x + p.y) / 3.4, .025), line((p.x - p.y) / 3.4, .025));
    vec3 grass = mix(vec3(.150, .305, .115), vec3(.255, .415, .150), big) * (.86 + .26 * noise(p * 1.7)) * (.94 + .12 * dust);
    // a yard, or ground that nobody has drawn: trodden earth and old slabs, never a lawn
    float slab = smoothstep(.46, .56, noise(p * .021 + 9.)); vec3 yard = mix(vec3(.47, .405, .315), vec3(.58, .51, .41), big) * (.86 + .22 * noise(p * 1.7)) * (.95 + .1 * dust);
    yard = mix(yard, vec3(.55, .50, .43) * (.92 + .12 * fine) * (1. - .16 * max(line(p.x / 2.7, .025), line(p.y / 2.7, .025))), slab); if (uDrawn < .5) yard = mix(grass, vec3(.29, .43, .19), .3);
    vec3 tar = tarNow(p, fine, dust); tar = mix(tar, vec3(.10, .11, .16), uWet * .55);
    vec3 c = mix(pave, sq, edge(square));
    float bare = max(max(4.6 - road, 7.5 - hull), max(3. - square, 3. - water)); if (uDrawn < .5) green = min(green, bare); else c = mix(c, yard, edge(max(bare, 1.2 - foot)) * .9);   // a plot with nothing in the data
    float g = edge(max(green, 1.2 - foot)); c = mix(c, grass, g); c = mix(c, c * .72, g * edge(abs(green + .25) - .22));
    float yd = edge(hull + 5.4) * edge(3. - foot); c = mix(c, yard, yd); c = mix(c, vec3(.70, .63, .52), edge(abs(max(hull + 5.4, 3. - foot)) - .3) * step(hull, 0.));
    c = mix(c, vec3(.80, .67, .43) * (.93 + .1 * fine) * (.95 + .1 * dust), edge(b.b) * step(1.2, foot));   // a beach
    float wt = edge(water); vec3 r = reflect(look(vP), normalize(vec3((noise(p * .33) - .5) * .12, (noise(p * .33 + 40.) - .5) * .12, 1.))); vec3 sea = vec3(.05, .24, .33); float bridge = edge(road - 2.6);
    c = mix(c, vec3(.72, .66, .55), edge(abs(water) - .55) * (1. - bridge));
    c = mix(c, sea, wt * (1. - bridge));
    if (vP.x > uFlat.x && vP.y > uFlat.y && vP.x < uFlat.z && vP.y < uFlat.w) road = 16.;   // drawn as strips there (light/life.js)
    c = mix(c, vec3(.74, .69, .60), edge(road - .42)); c = mix(c, tar, edge(road));
    c = mix(c, tar * 1.25, edge(road) * edge(-road - 2.3) * .28 * (1. - ages(3.)));
    c = mix(c, vec3(.88, .91, .97), uSnow * (.86 - .5 * edge(road)));
    float ao = (1. - .42 * exp(-max(0., foot) / 1.5)) * (1. - .16 * exp(-max(0., foot) / 5.)) * (1. - .3 * edge(road) * smoothstep(-1., 0., road));
    vec3 l = lit(c, vP, vec3(0., 0., 1.), ao);
    l = mix(l, c * uUp + sky(vec3(r.xy, abs(r.z))) * .5 + uKey * pow(max(0., dot(r, uDir)), 60.), wt * (1. - bridge));
    l += edge(road) * uWet * sky(vec3(0., 0., .4)) * .14;
    l += ages(3.) * edge(abs(road + .35) - .16) * vec3(.62, .95, 1.) * mix(.35, 1.9, uWin);   // 2125: the light is in the kerb
    vec2 z = mix(u, v, max(wt, edge(b.b)));   // the ground ends with the city, the sea and its beach further on
    l = mix(l, uFar, smoothstep(.0, .1, max(max(-z.x, z.x - 1.), max(-z.y, z.y - 1.))) * .9);
    if (uMarksOn > .5) { vec4 d = texture(uMarks, u); if (d.a > .003) { vec3 t = d.rgb / d.a; l = mix(l, t * t * mix(1.05, .5, uNight), d.a); } }   // the marks of the 2D layers: districts, lights between blocks
    o = vec4(last(l, vP), 1.); }`;
  const FS_CARD = HEAD + LIGHT + `in vec3 vP; in vec3 vU; in float vG; in float vF; out vec4 o; uniform sampler2DArray uTex; uniform float uFoot;
  void main(){ if (uFoot > .5) { vec2 q = vU.xy * 2. - 1.; o = vec4(.06, .05, .13, .42 * vF * smoothstep(1., .1, dot(q, q))); return; }
    vec4 t = texture(uTex, vU); float a = clamp((t.a - .5) / max(fwidth(t.a), .06) + .5, 0., 1.) * vF; if (a < .1) discard; vec3 c = t.rgb * t.rgb; float s = sunOn(vP + uDir * .5, uDir);
    vec3 l = c * (uKey * .5 * s + mix(uSide, uUp, .55) + lampAt(vP, vec3(0.)) * .9 + uGlow * .4) + c * uWin * (.16 + .55 * vG); o = vec4(last(l, vP), a); }`;
  // its asphalt and its kerbs: a1 = metres from the middle, half the width, -, 1 asphalt 0 kerb
  const FS_ROAD = HEAD + LIGHT + `in vec3 vP; in vec4 vC; out vec4 o; void main(){ float fine = noise(vP.xy * .9), e = vC.y - abs(vC.x); vec3 c = vec3(.74, .69, .60) * (.94 + .1 * fine);
    if (vC.a > .5) { c = tarNow(vP.xy, fine, noise(vP.xy * 4.)); c = mix(c, vec3(.10, .11, .16), uWet * .55) * (1. - .28 * smoothstep(.9, 0., e)); c = mix(c, c * 1.25, smoothstep(2.2, 2.4, e) * .28); }
    else c *= 1. - .1 * step(.93, fract((vP.x + vP.y) * .55));
    c = mix(c, vec3(.88, .91, .97), uSnow * (.86 - .5 * vC.a)); vec3 l = lit(c, vP, vec3(0., 0., 1.), 1.) + vC.a * uWet * sky(vec3(0., 0., .4)) * .14; float lw = max(fwidth(vC.x), .01); if (vC.a > .5) l += ages(3.) * (clamp((.07 - abs(vC.x)) / lw + .5, 0., 1.) + clamp((.09 - abs(e - .22)) / lw + .5, 0., 1.)) * vec3(.62, .95, 1.) * mix(.5, 2.2, uWin); o = vec4(last(l, vP), 1.); }`;
  const VS_MARK = HEAD + 'layout(location=0) in vec3 a0; layout(location=1) in vec4 a1; uniform mat4 uVP; out vec3 vP; out vec4 vC; void main(){ vP = vec3(a0.xy, .02); vC = a1; gl_Position = uVP * vec4(a0.xy, a0.z, 1.); }';
  const FS_MARK = HEAD + LIGHT + 'in vec3 vP; in vec4 vC; out vec4 o; void main(){ vec3 c = vC.rgb; float g = step(1.5, vC.a); o = vec4(last(lit(c, vP, vec3(0., 0., 1.), 1.) + c * g * mix(.16, .62, uNight), vP), vC.a - g * 2. + g * 0.); }';
  // the player's shops: the window, the awning that comes out of the wall, the round sign
  const VS_SHOP = HEAD + `layout(location=0) in vec3 a0; layout(location=1) in vec3 a1; layout(location=2) in vec4 a2; layout(location=3) in float a3; uniform mat4 uVP; ` + HOUSE + `
  out vec3 vP; out vec3 vN; out vec3 vU; out float vG; void main(){ float up = clamp(hs(int(a3 + .5), 0).x / 3., 0., 1.); vP = vec3(a0.xy, a0.z * up); vN = a1; vU = a2.xyz; vG = a2.w; gl_Position = uVP * vec4(vP, 1.); }`;
  const FS_SHOP = HEAD + LIGHT + `in vec3 vP; in vec3 vN; in vec3 vU; in float vG; out vec4 o; uniform sampler2DArray uShop;
  void main(){ vec4 t = texture(uShop, vU); if (t.a < .5) discard; vec3 c = t.rgb / t.a; c *= c; vec3 n = normalize(vN); if (dot(n, look(vP)) > 0.) n = -n; float s = smoothstep(.25, .6, dot(c, LUM)); bool win = mod(vG + .5, 2.) > 1.;   // vG: + 1 the window, + 2 a shop that shuts late
    o = vec4(last(lit(c, vP, n, win ? .8 : 1.) + c * uWin * (vG > 1.5 ? uAwake.z : uAwake.y) * (win ? s * vec3(1.5, 1.15, .7) : vec3(.34, .27, .18)), vP), 1.); }`;
  // the sky, seen only from the street
  const FS_SKY = HEAD + LIGHT + `in vec2 vU; out vec4 o; uniform vec3 uRx, uRy;
  void main(){ vec3 d = normalize(uFwd + uRx * (vU.x * 2. - 1.) + uRy * (vU.y * 2. - 1.)); vec3 c = sky(d); float up = max(d.z, .02); vec2 p = d.xy / up; float w = noise(p * 9. + 7.) * .6 + noise(p * 21.) * .4;
    c = mix(c, uUp * 1.5 + uGlow, smoothstep(.55, .85, w) * smoothstep(.03, .3, d.z) * .5); c += uKey * smoothstep(.9994, .9997, dot(d, uDir)) * 2.; c = mix(uFar, c, smoothstep(-.02, .16, d.z)); c *= uExp * .72;
    c = clamp((c * (2.51 * c + .03)) / (c * (2.43 * c + .59) + .14), 0., 1.); o = vec4(tint(c), 1.); }`;
  const FS_HIGH = HEAD + 'in float vZ; out vec4 o; void main(){ o = vec4(vZ / 90., 0., 0., 1.); }';
  const FS_BLUR = HEAD + `uniform sampler2D uTex; uniform vec2 uStep; in vec2 vU; out vec4 o;
  void main(){ vec2 s = vec2(0.); float n = 0.; for (int i = 0; i < 40; i++) { float r = sqrt((float(i) + .5) / 40.), a = float(i) * 2.39996, w = exp(-r * r * 1.6); vec2 d = vec2(cos(a), sin(a)) * r;
    s += w * vec2(textureLod(uTex, vU + d * uStep * 11., 1.).r, textureLod(uTex, vU + d * uStep * 34., 3.).r); n += w; } o = vec4(s / n, 0., 1.); }`;

  // ================================================================ the context ================================
  const E = LT.E = { gl: null, cv: null, P: {}, T: {}, C: null, sh: null, ver: 0, n: { calls: 0, tri: 0 } };
  const C2 = LT.city;
  const lin = (c) => LT.sky.linOf(c), noop = () => null;
  // a program on its way: its shaders are compiled beside us (KHR_parallel_shader_compile); ready() says when it may be asked for
  function begin(vs, fs, name) {
    const gl = E.gl, p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); gl.attachShader(p, h); }
    gl.linkProgram(p);
    return { p, name, u: null };
  }
  const isReady = (q) => !E.par || E.gl.isContextLost() || E.gl.getProgramParameter(q.p, E.par.COMPLETION_STATUS_KHR);
  function finish(q) {
    const gl = E.gl, p = q.p;
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      if (gl.isContextLost()) throw new Error('light: lost');
      throw new Error('light ' + q.name + ': ' + (gl.getAttachedShaders(p) || []).map((h) => gl.getShaderInfoLog(h)).join(' ') + gl.getProgramInfoLog(p));
    }
    q.u = {};
    for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0; i < n; i++) { const a = gl.getActiveUniform(p, i); q.u[a.name.replace('[0]', '')] = gl.getUniformLocation(p, a.name); }
    gl.useProgram(p);
    for (const n of Object.keys(UNIT)) if (q.u[n]) gl.uniform1i(q.u[n], UNIT[n]);
  }
  // the number of the texture unit of each picture (15: the one they are filled on)
  const UNIT = { uHouse: 0, uShadow: 1, uHigh: 2, uLamp: 3, uWallC: 4, uWallM: 5, uRoofC: 6, uRoofM: 7, uOne: 8, uTwo: 9, uTex: 10, uBaseC: 11, uMarks: 12, uGrain: 13, uShop: 14 };
  function texture(w, h, inner, format, type, data, o) {
    const gl = E.gl, t = gl.createTexture(), q = o || {};
    gl.activeTexture(gl.TEXTURE0 + 15); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, inner, w, h, 0, format, type, data || null);
    const f = q.near ? gl.NEAREST : gl.LINEAR, wrap = q.wrap ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, q.mips ? gl.LINEAR_MIPMAP_LINEAR : f);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    return t;
  }
  // a stack of n pictures of one size, with their smaller copies
  function stack(w, h, n, inner, clamp) {
    const gl = E.gl, t = gl.createTexture(), an = gl.getExtension('EXT_texture_filter_anisotropic'), A = gl.TEXTURE_2D_ARRAY;
    gl.activeTexture(gl.TEXTURE0 + 15); gl.bindTexture(A, t);
    gl.texStorage3D(A, Math.floor(Math.log2(Math.max(w, h))) + 1, inner, w, h, n);
    gl.texParameteri(A, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(A, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    if (clamp) { gl.texParameteri(A, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(A, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); }
    if (an) gl.texParameterf(A, an.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    return t;
  }
  function put(tex, i, w, h, im, format) {
    const gl = E.gl, A = gl.TEXTURE_2D_ARRAY;
    gl.activeTexture(gl.TEXTURE0 + 15); gl.bindTexture(A, tex);
    gl.texSubImage3D(A, 0, 0, 0, i, w, h, 1, format || gl.RGBA, gl.UNSIGNED_BYTE, im);
  }
  function mips(tex) { const gl = E.gl; gl.activeTexture(gl.TEXTURE0 + 15); gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); }
  function frameTo(tex, attach) {
    const gl = E.gl, f = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, attach, gl.TEXTURE_2D, tex, 0);
    if (attach === gl.DEPTH_ATTACHMENT) { gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return f;
  }
  function open() {
    const cv = document.createElement('canvas');
    const gl = cv.getContext('webgl2', { antialias: true, alpha: false, depth: true, stencil: false, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: true });
    if (!gl) return false;
    Object.assign(E, { cv, gl, P: {}, T: {}, C: null, sh: null, last: null, slots: null, houseKey: '', par: gl.getExtension('KHR_parallel_shader_compile') });
    cv.className = 'mu-light'; cv.setAttribute('aria-hidden', 'true'); cv.style.visibility = 'hidden';
    cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (E.cv === cv) lost(); });
    document.body.insertBefore(cv, M.cv);
    return true;
  }
  // everything goes back to the phone
  function free() {
    clearTimeout(E.freeT);
    const gl = E.gl, cv = E.cv, x = gl && gl.getExtension('WEBGL_lose_context');
    Object.assign(E, { ready: false, progs: false, gl: null, cv: null, P: {}, T: {}, C: null, sh: null, solid: null, batches: [], moving: null, bulbs: null, wires: null, roads: null, cards: null, flat: null, marks: null, rings: null, shops: null, houses: null, house: null, last: null, slots: null, pl: null, gr: null });
    inCity.length = 0;
    if (x && !gl.isContextLost()) x.loseContext();
    if (cv) { cv.width = cv.height = 0; cv.remove(); }
  }
  function* programs() {
    // one at a time, and a painted frame between two: some phones do nothing else while a program is made (Mali: «not responding»), and fourteen at once were one long stop
    const P = E.P, W = (s) => s.replace(HEAD, HEAD + '#define WALK\n');
    const l = [['solid', VS_SOLID, FS_SOLID, 'houses'], ['prop', VS_PROP, FS_PROP, 'things'], ['ground', VS_GROUND, FS_GROUND, 'ground'], ['mark', VS_MARK, FS_MARK, 'marks'],
      ['solidZ', VS_SOLID, FS_NONE, 'houses z'], ['propZ', VS_PROP, FS_NONE, 'things z'], ['high', VS_SOLID, FS_HIGH, 'heights'], ['blur', VS_FULL, FS_BLUR, 'blur'], ['shop', VS_SHOP, FS_SHOP, 'shops']];
    if (LT.walk && LT.walk.may()) l.push(['solidW', VS_SOLID, W(FS_SOLID), 'houses w'], ['propW', VS_PROP, W(FS_PROP), 'things w'], ['sky', VS_FULL, FS_SKY, 'sky'], ['card', VS_CARD, FS_CARD, 'people'], ['road', VS_MARK, FS_ROAD, 'roads']);
    for (const [k, vs, fs, name] of l) {
      const q = begin(vs, fs, name);
      while (!isReady(q)) yield 40;
      finish(q);
      P[k] = q;
      yield 24;
    }
    E.progs = true;
  }
  function* pictures() {
    const gl = E.gl, T = E.T, F = LT.face;
    T.shadow = texture(SHADOW, SHADOW, gl.DEPTH_COMPONENT16, gl.DEPTH_COMPONENT, gl.UNSIGNED_SHORT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    E.shF = frameTo(T.shadow, gl.DEPTH_ATTACHMENT);
    T.high0 = texture(HMAP, HMAP, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, null, { mips: true }); E.hiF = frameTo(T.high0, gl.COLOR_ATTACHMENT0);
    const rb = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, rb); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, HMAP, HMAP); gl.bindFramebuffer(gl.FRAMEBUFFER, E.hiF); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    T.high = texture(BLUR, BLUR, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, null); E.blF = frameTo(T.high, gl.COLOR_ATTACHMENT0);
    const grain = new Uint8Array(65536);
    for (let i = 0; i < 65536; i++) grain[i] = F.rnd(i, 7) * 255;
    T.grain = texture(256, 256, gl.R8, gl.RED, gl.UNSIGNED_BYTE, grain, { mips: true, wrap: true }); gl.generateMipmap(gl.TEXTURE_2D);
    T.marks = texture(1, 1, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    T.lamp = texture(1, 1, gl.R8, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array(1));
    yield;
    T.roofC = stack(F.R, F.R, F.ROOFS, gl.RGBA8); T.roofM = stack(F.R, F.R, F.ROOFS, gl.RG8);
    for (let i = 0; i < F.ROOFS; i++) { const [c, m] = F.roof(i); put(T.roofC, i, F.R, F.R, c); put(T.roofM, i, F.R, F.R, m, gl.RG); yield; }
    mips(T.roofC); mips(T.roofM);
    yield;
  }

  // ================================================================ the façades ================================
  /* the first layers of the wall's stack are ours (houses nobody has dressed) and their ground floor; then one for each façade in use: the player's
     own (b.face, mundo/shops.js) and those of the city (TzFacades.def). A second stack has their ground floors */
  const FA = window.TzFacades, OURS = () => LT.face.WALLS + 1;
  const facesOn = () => { try { return !!FA && FA.on(); } catch (e) { return false; } };   // the game's page gives no answer: our own walls
  const small = (src) => { const n = LT.face.S / 2, c = document.createElement('canvas'), g = c.getContext('2d'); c.width = c.height = n; g.drawImage(src, 0, 0, n, n); return c; };
  function greened(src) {   // only the lit panes -> green where there is glass
    const c = small(src), g = c.getContext('2d');
    g.globalCompositeOperation = 'source-in'; g.fillStyle = '#0f0'; g.fillRect(0, 0, c.width, c.height);
    g.globalCompositeOperation = 'destination-over'; g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height);
    return c;
  }
  const idOf = (b) => Math.trunc(Math.abs(b.m[0] * 7.3 + b.m[1] * 13.1)) + b.p.length;   // the number the painted map knows it by (scape.js): the same façade on both
  function faceOf(o, own) {
    const k = o.b.k, kind = own.kind[k.i];
    if (!facesOn() || !(kind > 1 || k.lm)) return '';
    return ((kind === 3 || o.b.k.worn) && o.b.face) || FA.def((M.city && M.city.id) || (M.sv && M.sv.city) || '', idOf(o.b));
  }
  function* walls(ids) {
    const gl = E.gl, T = E.T, F = LT.face, S = F.S, H = S / 2, n = OURS(), room = Math.max(6, ids.length + 2);
    for (const q of ['wallC', 'wallM', 'baseC']) if (T[q]) gl.deleteTexture(T[q]);
    T.wallC = stack(S, S, n + room, gl.RGBA8); T.wallM = stack(H, H, n + room, gl.RG8); T.baseC = stack(S, S / 4, room, gl.RGBA8);
    E.slots = new Map(); E.room = room;
    for (let i = 0; i < n; i++) { const [c, m] = i < F.WALLS ? F.wall(i) : F.ground(0); yield; put(T.wallC, i, S, S, c); yield; put(T.wallM, i, H, H, small(m), gl.RG); yield; }
    for (const id of ids) yield* slot(id);
    mips(T.wallC); yield; mips(T.wallM); mips(T.baseC);
  }
  function* slot(id) {
    const i = E.slots.has(id) ? E.slots.get(id) : E.slots.size, S = LT.face.S, T = E.T;
    E.slots.set(id, i);
    put(T.wallC, OURS() + i, S, S, FA.tile(id, 0, undefined, { px: S, lit: 'none' })); yield; put(T.wallM, OURS() + i, S / 2, S / 2, greened(FA.mask(id)), E.gl.RG); yield; put(T.baseC, i, S, S / 4, FA.strip(id, 0, { px: S })); yield;
  }
  const idsNow = (own) => [...new Set([...E.houses.map((o) => faceOf(o, own)).filter(Boolean), ...(LT.tower ? LT.tower.faces() : [])])];
  // a façade chosen since, or a painted picture that has come: on the wall now
  function moreWalls(own) {
    const ids = idsNow(own), fresh = E.facesOld ? ids : ids.filter((id) => !E.slots.has(id));
    E.facesOld = false;
    if (!fresh.length) return;
    if (E.slots.size + ids.filter((id) => !E.slots.has(id)).length > E.room) { for (const x of walls(ids)) noop(x); return; }
    for (const id of fresh) for (const x of slot(id)) noop(x);
    mips(E.T.wallC); mips(E.T.wallM); mips(E.T.baseC);
  }

  // ================================================================ the city's things on the graphics side ==============
  function buffer(kind, data, use) { const gl = E.gl, b = gl.createBuffer(); gl.bindBuffer(kind, b); gl.bufferData(kind, data, use || gl.STATIC_DRAW); return b; }
  const inCity = [];           // what belongs to one city, to give back when it changes
  function boxOf(C) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const k of C.K) { x0 = Math.min(x0, k.x0); y0 = Math.min(y0, k.y0); x1 = Math.max(x1, k.x1); y1 = Math.max(y1, k.y1); }
    const s = Math.max(x1 - x0, y1 - y0) / 2 + 95, x = (x0 + x1) / 2, y = (y0 + y1) / 2;   // a square
    return [x - s, y - s, x + s, y + s];
  }
  function* city() {
    const gl = E.gl, C = M.C, cc = (M.cities.get && M.cities.get(M.sv.city) || {}).cc || M.cc, w = M.look.where && M.look.where(), warm = !!w && Math.abs(w[0]) < 39.7;
    E.box = boxOf(C);
    const H = yield* C2.houses(C, cc);
    E.houses = H.list; E.cells = H.cells;
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    const vb = buffer(gl.ARRAY_BUFFER, H.vert), st = C2.F * 4;
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, st, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, st, 16); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 3, gl.BYTE, true, st, 32);
    const ib = buffer(gl.ELEMENT_ARRAY_BUFFER, H.idx);
    gl.bindVertexArray(null);
    E.solid = { vao, n: H.idx.length, full: H.full };
    E.rows = Math.max(1, Math.ceil((H.list.length + (LT.tower ? LT.tower.room(H.list.length) : 0)) * 8 / 1024)); E.house = new Float32Array(1024 * E.rows * 4);
    E.T.house = texture(1024, E.rows, gl.RGBA32F, gl.RGBA, gl.FLOAT, E.house, { near: true });
    inCity.push(['deleteBuffer', vb], ['deleteBuffer', ib], ['deleteVertexArray', vao], ['deleteTexture', E.T.house]);
    yield;
    const hulls = C.K.map((k) => { const h = M.look.hullOf(k.i), o = []; for (let i = 0; i < h.length; i += 2) o.push([h[i], h[i + 1]]); return o; });
    const gr = yield* C2.ground(C, E.box, CELLS, hulls);
    E.hulls = hulls; E.box = gr.box; E.wide = gr.wide; E.hasG = gr.hasG;
    E.T.one = texture(gr.n, gr.H, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gr.one); yield;
    E.T.two = texture(gr.half, gr.H2, gl.RGB8, gl.RGB, gl.UNSIGNED_BYTE, gr.two);
    inCity.push(['deleteTexture', E.T.one], ['deleteTexture', E.T.two]);
    const items = M.props && M.props.items ? M.props.items() : null, pl = yield* C2.place(C, gr, items, warm);
    E.pl = pl;
    E.marks = marks(pl.marks); inCity.push(['deleteBuffer', E.marks.b], ['deleteVertexArray', E.marks.vao]);
    yield;
    yield* things(pl);
    E.houseKey = ''; E.sh = null; E.C = C; E.fresh = born(C);
    yield;
    yield* walls(idsNow(M.look.owners()));
  }
  function drop() {
    if (LT.tower) LT.tower.drop(E.gl);
    for (const [f, x] of inCity.splice(0)) E.gl[f](x);
    for (const n of ['bulbs', 'wires']) if (E[n]) { E.gl.deleteBuffer(E[n].ib); E[n] = null; }
    for (const n of ['rings', 'shops']) if (E[n]) { E.gl.deleteBuffer(E[n].b); E.gl.deleteVertexArray(E[n].vao); E[n] = null; }
    E.C = null;
  }
  function ribbon(out, p, q, z, col) {   // a strip between two rings of the same number of corners
    for (let i = 0; i < p.length; i++) { const j = (i + 1) % p.length; for (const v of [p[i], p[j], q[j], p[i], q[j], q[i]]) out.push(v[0], v[1], z, ...col); }
  }
  // the white marks on the roads, near ones together: the same cells as the houses
  function marks(list) {
    const o = [], cells = [], id = (m) => Math.floor(m[1] / C2.CELL) * 4096 + Math.floor(m[0] / C2.CELL);
    let c = null;
    for (const m of [...list].sort((a, b) => id(a) - id(b))) {
      const [x, y, ux, uy, l, w] = m, at = (a, b) => [x + ux * a - uy * b, y + uy * a + ux * b], q = [at(-l, -w), at(l, -w), at(l, w), at(-l, w)];
      if (!c || c.id !== id(m)) { c = { id: id(m), from: o.length / 7, n: 0, x0: x, y0: y, x1: x, y1: y, h: 0 }; cells.push(c); }
      c.x0 = Math.min(c.x0, x - 2); c.x1 = Math.max(c.x1, x + 2); c.y0 = Math.min(c.y0, y - 2); c.y1 = Math.max(c.y1, y + 2); c.n += 6;
      for (const i of [0, 1, 2, 0, 2, 3]) o.push(q[i][0], q[i][1], 0.03, 0.95, 0.95, 0.96, 0.86);
    }
    return { ...strip(new Float32Array(o)), cells };
  }
  function strip(data) {
    const gl = E.gl, vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    const b = buffer(gl.ARRAY_BUFFER, data);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 28, 12);
    gl.bindVertexArray(null);
    return { vao, b, n: data.length / 7 };
  }

  // ---------------- many of the same thing: x, y, z, size | colour, house or -1 | turn, seed ----------------
  /* [near, far, from the whole city: their shapes, the least points of a metre at which it is drawn on the map, how many metres away in the street,
     throws a shadow]. Only what is in view goes to the graphics chip */
  const KIND = {
    oak: ['oak', 'oak1', 'tree2', 0, 380, 1], ash: ['ash', 'ash1', 'tree2', 0, 380, 1], cypress: ['cypress1', 'cypress1', 'cypress1', 0, 380, 1], palm: ['palm', 'palm1', 'palm1', 0, 380, 1], bush: ['bush', 'bush1', 'bush1', 1.7, 130, 0],
    lamp: ['lamp', 'lamp', 'lamp', 1.7, 150, 0], car: ['car', 'car1', 'car2', 0, 220, 1], fountain: ['fountain', 'fountain', 'fountain', 0, 300, 1], kiosk: ['kiosk', 'kiosk', 'kiosk', 0, 300, 1],
    chimney: ['chimney', 'chimney', 'chimney', 2.2, 90, 1], ac: ['ac', 'ac', 'ac', 3, 60, 0], hatch: ['hatch', 'hatch', 'hatch', 2.6, 90, 1], sky: ['sky', 'sky', 'sky', 3, 60, 0], tank: ['tank', 'tank', 'tank', 2.6, 90, 1],
    sun: ['sun', 'sun', 'sun', 1.7, 90, 0], garden: ['garden', 'garden', 'garden', 1.7, 90, 1], pool: ['pool', 'pool', 'pool', 1.4, 90, 0], bulb: ['bulb1', 'bulb', 'bulb', 0, 140, 0], wire: ['wire', 'wire', 'wire', 9, 90, 0],
  };
  const NEARZ = 5, WHOLEZ = 1.7, NEARM = 45;
  const GREENS = ['#4f8f52', '#639f55', '#44875f', '#74a152', '#5a9558', '#83a65a'], PAINT = ['#d8695a', '#f4efe6', '#5b88c0', '#e6b957', '#5aa890', '#5a5f74', '#c9d2de'], XMAS = ['#ff4a3e', '#ffc93c', '#4fd46a', '#5cb4ff', '#fff0c4'];
  function shapeOf(name) {
    const V = E.vaos || (E.vaos = {});
    if (V[name] && V.gl === E.gl) return V[name];
    if (V.gl !== E.gl) E.vaos = { gl: E.gl };
    const gl = E.gl, mesh = LT.meshes()[name], vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    buffer(gl.ARRAY_BUFFER, mesh);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 40, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 40, 12); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 40, 24);
    for (const l of [3, 4, 5]) { gl.enableVertexAttribArray(l); gl.vertexAttribDivisor(l, 1); }
    gl.bindVertexArray(null);
    return (E.vaos[name] = { vao, n: mesh.length / 10 });
  }
  function batch(name, rows) {
    const gl = E.gl, data = rows instanceof Float32Array ? rows : new Float32Array(rows.flat()), ib = gl.createBuffer();
    return { name, ib, k: data.length / 10, data, vis: new Float32Array(data.length), n: [0, 0], lod: 0 };
  }
  function* things(pl) {
    const by = {}, add = (n, x, y, z, s, col, house, turn, seed) => { (by[n] = by[n] || []).push([x, y, z, s, ...lin(col), house, turn, seed]); }, r = LT.face.rnd;
    for (const [x, y, s, kind, seed] of pl.trees) add(kind, x, y, 0, s, GREENS[Math.floor(r(seed, 8) * 6)], -1, r(seed, 9) * 6.28, r(seed, 10));
    for (const [x, y] of pl.lamps) add('lamp', x, y, 0, 1, '#ffffff', -1, 0, 0);
    for (const [x, y, ux, uy, c] of pl.cars) add('car', x, y, 0, 1, PAINT[c], -1, Math.atan2(uy, ux), 0);
    for (const [x, y, n] of pl.things) add(n, x, y, 0, 1, '#ffffff', -1, 0.4, 0);
    yield;
    // on the roofs: five things at most, a chimney on the tiles
    const SC = M.scape, SIZE = [['garden', 3.9], ['sun', 2.6], ['hatch', 2], ['tank', 1.7], ['ac', 1.3], ['sky', 1.6]];
    for (const [at, o] of E.houses.entries()) {
      if (at % 40 === 39) yield;
      const p = o.inn || o.p, ring = p.concat([p[0]]), pc = !!o.b.k.pc, want = o.m2 > 240 ? Math.min(5, 1 + Math.floor(o.m2 / 260)) : 1, got = [];
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, bl = 0, turn = 0;
      p.forEach((q, i) => { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); const n = p[(i + 1) % p.length], l = Math.hypot(n[0] - q[0], n[1] - q[1]); if (l > bl) { bl = l; turn = Math.atan2(n[1] - q[1], n[0] - q[0]); } });
      for (let t = 0; t < 14 + want * 4 && got.length < want; t++) {
        const x = x0 + (x1 - x0) * r(o.seed, t * 2), y = y0 + (y1 - y0) * r(o.seed, t * 2 + 1);
        if (!SC.inside(ring, x, y)) continue;
        const room = Math.min(SC.edgeDist(ring, x, y) - 0.2, ...got.map((g) => Math.hypot(g[0] - x, g[1] - y) - g[2])), fits = SIZE.filter((q) => q[1] <= room && !got.some((g) => g[3] === q[0]) && (pc || q[0] !== 'garden'));
        if (!fits.length) continue;
        const q = fits[Math.floor(r(o.seed, t + 90) * Math.min(3, fits.length))];
        got.push([x, y, q[1], q[0]]);
        add(q[0], x, y, o.deck, 1, ['#d8695a', '#4a9c86', '#e6b957', '#5b8fcb'][o.seed % 4], o.i, turn, r(o.seed, 7));
      }
      if (o.tiled && o.m2 > 60) {
        const i = o.seed % o.p.length, a = o.p[i], b = o.p[(i + 1) % o.p.length], m = [(a[0] * 0.62 + b[0] * 0.38), (a[1] * 0.62 + b[1] * 0.38)], c = [(x0 + x1) / 2, (y0 + y1) / 2], l = Math.hypot(c[0] - m[0], c[1] - m[1]) || 1, d = Math.min(2.4, l * 0.4), x = m[0] + (c[0] - m[0]) / l * d, y = m[1] + (c[1] - m[1]) / l * d;
        if (SC.inside(o.p.concat([o.p[0]]), x, y)) add('chimney', x, y, 1.5, 1, '#ffffff', o.i, turn, 0);
      }
    }
    E.batches = Object.keys(by).map((n) => batch(n, by[n]));
    E.moving = null; E.carsVer = 0;
    for (const b of E.batches) inCity.push(['deleteBuffer', b.ib]);
    for (const l of Object.values(KIND)) for (const n of l.slice(0, 3)) shapeOf(n);
  }
  // the cars that drive (props.js: its list): where they are now
  function drive() {
    const it = M.props && M.props.items ? M.props.items() : null, l = it && it.cars ? it.cars.filter((c) => !c.man) : [], night = LT.night || 0, out = [], eye = LT.walk && LT.walk.on ? LT.walk.view().eye : null;   // none drives into the eye
    for (const c of l) { const s = c.a * (c.night ? 1 : 1 - night); const d = eye ? Math.hypot(c.x - eye[0], c.y - eye[1]) : 99, z = s * clamp01((d - 11) / 7); if (z > 0.05) out.push(c.x, c.y, 0, z, ...(c.lin || (c.lin = lin(PAINT[c.col % PAINT.length]))), -1, Math.atan2(c.uy, c.ux), 0); }
    if (!E.moving) { E.moving = batch('car', []); inCity.push(['deleteBuffer', E.moving.ib]); }
    E.moving.data = new Float32Array(out); E.moving.k = out.length / 10; E.moving.plain = true;   // no shadow of theirs: the shadow picture would be drawn again at every step
    if (E.moving.vis.length < out.length) E.moving.vis = new Float32Array(out.length);
    if (LT.era) LT.era.drive(performance.now());
    if (LT.square) LT.square.drive(performance.now());
    if (LT.roofs) LT.roofs.drive(performance.now());
    E.carsVer++;
  }
  function own2(name, rows) { if (E[name]) E.gl.deleteBuffer(E[name].ib); E[name] = rows.length ? batch(name === 'wires' ? 'wire' : 'bulb', rows) : null; }
  // the coloured bulbs of the season (look.js M.season) along my roofs: only my houses, so they are made again when a block changes hands
  function bulbs(own) {
    const rows = [], wires = [];
    if (M.season && M.season()) for (const o of E.houses) {
      if (own.kind[o.b.k.i] !== 3) continue;
      const p = C2.move(o.p, o.p.map(() => -0.74), C2.area(o.p) > 0 ? 1 : -1) || o.p;
      for (let i = 0; i < p.length; i++) {
        const a = p[i], b = p[(i + 1) % p.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.floor(l / 2.1);
        for (let j = 0; j < n && rows.length < 3000; j++) { const u = (j + 0.5) / n; rows.push([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, -0.72, 1.25, ...lin(XMAS[(j + i) % 5]), o.i, 0, 0]); }
        if (n) wires.push([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, -0.45, l, 0.02, 0.02, 0.03, o.i, Math.atan2(b[1] - a[1], b[0] - a[0]), 0]);
      }
    }
    own2('bulbs', rows); own2('wires', wires);
  }

  // ---------------- the player's shops ----------------
  /* one picture for each front: below, the window as the street page paints it (game/shopfronts.js); above, the awning's cloth and the round sign */
  const SW = 512, SH = 256;
  // sign: the words the player wrote on it (shopfronts.js): their board takes the place of most of the awning's cloth, which repeats itself
  function shopPic(id, h, sign) {
    const Z = window.TzShops, x = Z.info(id), c = document.createElement('canvas'), g = c.getContext('2d'), col = x.col;
    c.width = SW; c.height = SH;
    Z.front(g, { a: [0, SH], z: [SW, SH], h, sun: true }, id, { out: 0, im: null, sign: 0 });
    g.clearRect(0, 0, SW, 76);
    g.save();
    if (sign) g.scale(CLOTH / 400, 1);
    if (id === 'cine') {
      g.fillStyle = col[0]; g.fillRect(0, 2, 400, 70); g.fillStyle = col[1]; g.fillRect(0, 62, 400, 10);
      for (let i = 0; i < 16; i++) { g.beginPath(); g.arc(12.5 + i * 25, 30, 7, 0, 7); g.fill(); }
    } else {
      const n = 11, k = 400 / n;
      for (let i = 0; i < n; i++) { g.fillStyle = col[i % 2]; g.fillRect(i * k, 2, k + 0.5, 56); g.beginPath(); g.arc((i + 0.5) * k, 57, k / 2, 0, Math.PI); g.fill(); }
      g.fillStyle = 'rgba(255,255,255,.25)'; g.fillRect(0, 2, 400, 12);
    }
    g.restore();
    if (sign) Z.board(g, (CLOTH + 412) / 2, 38, 400 - CLOTH, 68, sign, { full: true });
    const im = Z.pic(id, () => { E.shopsOld = true; M.kick(); }), X = 456;
    for (const [r, f] of [[37, '#c97f1e'], [33, '#fff9ea']]) { g.fillStyle = f; g.beginPath(); g.arc(X, 38, r, 0, 7); g.fill(); }
    if (im) g.drawImage(im, X - 28, 10, 56, 56);
    return c;
  }
  function shops() {
    const gl = E.gl, Z = window.TzShops, out = [], pics = new Map();
    E.shopsOld = false;
    if (E.shops) { gl.deleteBuffer(E.shops.b); gl.deleteVertexArray(E.shops.vao); E.shops = null; }
    E.fronts = [];
    if (E.T.shop) { gl.deleteTexture(E.T.shop); E.T.shop = null; }
    if (!Z || !Z.info) return;
    for (const o of [...E.houses].sort((p, q) => Number(M.own(q.b.k)) - Number(M.own(p.b.k)))) {   // mine first: there is room for twenty different fronts
      const b = o.b;
      if (!b.shop || !(M.own(b.k) || b.k.worn) || !Z.info(b.shop)) continue;
      const w = wallOf(o);
      if (!w) continue;
      const wide = Math.min(w.l - 0.3, 13), h = Math.min(3.3, wide * 0.62, b.h * 0.8), px = Math.min(170, Math.round(SW * h / wide / 12) * 12), sign = b.sign && Z.read ? Z.read(b.sign) : null, key = b.shop + px + (sign ? b.sign : '');
      if (!pics.has(key)) { if (pics.size >= 20) continue; pics.set(key, shopPic(b.shop, px, sign)); }
      front(out, o, w, wide, h, px, [...pics.keys()].indexOf(key), sign);
      E.fronts.push({ o, k: b.k, id: b.shop, x: w.x, y: w.y, n: w.n, wide });
    }
    if (!out.length) return;
    E.T.shop = stack(SW, SH, pics.size, gl.RGBA8, true);
    [...pics.values()].forEach((c, i) => put(E.T.shop, i, SW, SH, c)); mips(E.T.shop);
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    const vb = buffer(gl.ARRAY_BUFFER, new Float32Array(out));
    [[0, 3, 0], [1, 3, 12], [2, 4, 24], [3, 1, 40]].forEach(([l, n, at]) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, 44, at); });
    gl.bindVertexArray(null);
    E.shops = { vao, b: vb, n: out.length / 11 };
  }
  // the wall of its shop (shops.js: b.shopWall), else the longest one -> its middle, its length, along it, out of it
  function wallOf(o) {
    const p = o.p, sg = C2.area(p) > 0 ? 1 : -1, q = o.b.p, i0 = o.b.shopWall;
    let best = null;
    for (let i = 0; i < p.length; i++) {
      const a = p[i], z = p[(i + 1) % p.length], l = Math.hypot(z[0] - a[0], z[1] - a[1]), its = i0 >= 0 && q[i0] && q[i0 + 1] && Math.hypot(q[i0][0] - a[0], q[i0][1] - a[1]) + Math.hypot(q[i0 + 1][0] - z[0], q[i0 + 1][1] - z[1]) < 0.1;
      if (l > 2.4 && (its || !best || (!best.its && l > best.l))) best = { its, l, x: (a[0] + z[0]) / 2, y: (a[1] + z[1]) / 2, u: [(z[0] - a[0]) / l, (z[1] - a[1]) / l], n: [(z[1] - a[1]) / l * sg, -(z[0] - a[0]) / l * sg] };
    }
    return best;
  }
  const LATE = new Set(['quiosco', 'farmacia', 'cine']);   // open until one, the others until ten (clock.js)
  const CLOTH = 146;   // px of the picture the awning has when there is a written board beside it
  function front(out, o, w, wide, h, px, layer, sign) {
    // left to right as one who stands before it reads
    const late = LATE.has(o.b.shop) ? 2 : 0, s = w.u[0] * w.n[1] - w.u[1] * w.n[0] > 0 ? 1 : -1, at = (a, d, z) => [w.x + w.u[0] * a * s + w.n[0] * d, w.y + w.u[1] * a * s + w.n[1] * d, z], W = wide / 2;
    const quad = (l, uv, n, kind) => { for (const i of [0, 1, 2, 0, 2, 3]) out.push(...l[i], ...n, uv[i][0] / SW, uv[i][1] / SH, layer, kind + late, o.i); }, box = (x0, y0, x1, y1) => [[x0, y1], [x1, y1], [x1, y0], [x0, y0]];
    const N = [w.n[0], w.n[1], 0], up = h * 1.1, d = 1.25, c = h * 1.1 + 0.95;
    quad([at(-W, 0.07, 0), at(W, 0.07, 0), at(W, 0.07, h), at(-W, 0.07, h)], box(0, SH - px, SW, SH), N, 1);
    const low = o.b.shop === 'cine' ? [at(-W, 0.5, h * 0.72), at(W, 0.5, h * 0.72), at(W, 0.4, h * 1.3), at(-W, 0.4, h * 1.3)] : [at(-W - 0.1, d, h * 0.7), at(W + 0.1, d, h * 0.7), at(W, 0.08, up), at(-W, 0.08, up)];
    quad(low, box(1, 1, sign ? CLOTH - 1 : 399, 74), [w.n[0] * 0.6, w.n[1] * 0.6, 0.8], 0);
    if (sign) {   // the board with the words, as long as the front lets it
      const bw = Math.min(W * 0.96, 2.9), bh = bw * 72 / (404 - CLOTH), z = up + bh + 0.08;
      quad([at(-bw, 0.22, z - bh), at(bw, 0.22, z - bh), at(bw, 0.22, z + bh), at(-bw, 0.22, z + bh)], box(CLOTH + 4, 2, 408, 74), N, 0);
    } else quad([at(-0.78, 0.2, c - 0.78), at(0.78, 0.2, c - 0.78), at(0.78, 0.2, c + 0.78), at(-0.78, 0.2, c + 0.78)], box(419, 1, 493, 75), N, 0);
    const e = Math.max(-W, -W + 0.2);   // and one more that stands out from the wall, for who comes along the street
    quad([at(e, 0.15, c - 0.6), at(e, 1.35, c - 0.6), at(e, 1.35, c + 0.6), at(e, 0.15, c + 0.6)], box(419, 1, 493, 75), [w.u[0], w.u[1], 0], 0);
  }

  // ---------------- whose each house is, its colours, its height now ----------------
  const IDLE_W = ['#eddcbc', '#e8d1ab', '#f1e5cd', '#e4cba2', '#ecd7b6', '#efe0c6'], IDLE_R = ['#c98260', '#c07859', '#cf9070', '#b9705a', '#c78867', '#c98a74'];
  const mixH = (a, b, u) => M.look.mix(a, b, u), WASH = ['#ffffff', '#fff4dc', '#ffe9c9'];
  const wash = (col, k) => lin(col).map((v) => Math.pow(1 - k + k * Math.pow(v, 1 / 2.2), 2.2));   // the painted map multiplies the picture by it
  const ROW = 32;   // numbers of a house in E.house: x height, there, seed, kind | wall, share of lit windows | the roof's own tone, its picture | wall picture, ground, base, dressed | whose it is: colour, how much
  // the shades of a roof, two houses that touch never have the same (city.js o.tone)
  const TONE = [['#ffffff', 0], ['#4a3550', 0.17], ['#fff6e6', 0.24], ['#ffbf86', 0.24], ['#7f93b8', 0.2], ['#7a3a30', 0.2]];
  function dress(o, own) {
    const i = o.i * ROW, H = E.house, k = o.b.k, kind = own.kind[k.i], seed = o.seed, day = o.b.c0 || o.b.c, id = faceOf(o, own), WALLS = LT.face.WALLS;
    let wall, roof, near = '', layer = 0, lit = 0.16, w, dressed = 0, wl = Math.floor(LT.face.rnd(seed, 41) * WALLS) % WALLS, base = 0;
    if (id) {
      const hue = (kind === 3 && !own.col[k.i] ? day : own.col[k.i]) || idOf(o.b) % 3, r = FA.roofOf(id), str = typeof hue === 'string', t = str ? hue : FA.info(id).wall[hue], n = str ? 0.35 : 0.5;
      w = str || hue ? wash(t, n) : [1, 1, 1]; roof = kind === 3 && str ? mixH(mixH(t, r.col, 0.22), '#ffffff', 0.12) : str ? mixH(r.col, t, 0.3) : r.col;   // mine: the player's own colour first
      near = r.col;
      dressed = 1; wl = OURS() + E.slots.get(id); base = E.slots.get(id); layer = r.kind === 'slate' ? 1 : roofsOn() ? 0 : kind === 3 ? 1 : r.kind === 'tiles' ? 0 : 2; lit = kind === 3 ? 0.8 : 0.24;
    } else {
      if (kind === 3) { wall = day || '#2cb597'; roof = mixH(wall, '#ffffff', 0.08); layer = 1; lit = 0.8; }
      else if (kind === 2) { const c = own.col[k.i] || '#dcd5c7'; wall = [mixH(c, '#ffffff', 0.1), mixH(c, '#ffffff', 0.24), mixH(c, '#2b2457', 0.1)][seed % 3]; roof = mixH(c, '#ffffff', 0.12); lit = 0.24; }
      else if (k.pc) { const boss = own.col[k.i] === '#ffc53a' || k.lm; wall = boss ? '#ffcf5c' : mixH('#fff6e6', day || '#ffffff', 0.1); roof = boss ? '#f0b545' : mixH('#f4e4cd', day || '#ffffff', 0.34); lit = boss ? 0.4 : 0.2; }
      else { wall = IDLE_W[seed % 6]; roof = IDLE_R[(seed >> 2) % 6]; }
      w = lin(mixH(wall, WASH[(seed >> 3) % 3], kind === 3 ? 0 : 0.12));
    }
    if (kind === 3 && o.b.home) lit = 1;   // the player lives in it: a furnished house has every window lit (game/rooms.js)
    // by night theirs shine among the others: warmer, and the houses of the rest a step down
    const late = 1 - M.look.th.d, to = kind === 3 ? ['#ffd58a', 0.2 * late, 1 + 1.7 * late] : ['#383242', kind === 2 ? 0.4 * late : 0, 1], lum = (c) => lin(mixH(c, to[0], to[1])).map((v) => v * to[2]);
    if (kind === 2) lit *= 1 - 0.6 * late;
    const r = lum(mixH(near || roof, ...TONE[o.tone || 0])), f = lum(roof);
    H[i + 1] = 1; H[i + 2] = seed % 997; H[i + 3] = kind;
    H[i + 4] = w[0]; H[i + 5] = w[1]; H[i + 6] = w[2]; H[i + 7] = lit;
    H[i + 8] = r[0]; H[i + 9] = r[1]; H[i + 10] = r[2]; H[i + 11] = layer;
    H[i + 16] = f[0]; H[i + 17] = f[1]; H[i + 18] = f[2]; H[i + 19] = kind > 1 ? 1 : 0;
    H[i + 12] = wl; H[i + 13] = WALLS; H[i + 14] = base; H[i + 15] = dressed;
  }
  const roofsOn = () => cfg('city.light.roofs', true) !== false;
  /* my blocks that this phone has not shown yet in this city (a level finished one): they come out of the ground when the city appears */
  function born(C) {
    const s = mem(), l = C.K.filter((k) => k.pc && M.own(k)).map((k) => k.i), had = s.own && s.own[M.sv.city];
    s.own = { ...s.own, [M.sv.city]: l }; M.saveSoon();
    return new Set(had ? l.filter((i) => !had.includes(i)) : []);
  }
  const GROW = 900, out3 = (u) => 1 - Math.pow(1 - u, 3);
  // -> did a height or a colour change
  function readHouses(now) {
    const own = M.look.owners(), hs = M.look.heights(), key = own.kind.join('') + own.col.join('');
    let moved = false, grow = false;
    if (key !== E.houseKey || E.dirty || E.facesOld) {
      if (key !== E.houseKey && E.houseKey) born(E.C);
      E.houseKey = key; E.dirty = false;
      moreWalls(own);
      for (const o of E.houses) dress(o, own);
      bulbs(own); rings(own); shops(); lampLight(own); E.gather = null; E.oldMarks = true; moved = true;
    } else if (E.shopsOld) { shops(); moved = true; }
    for (const o of E.houses) {
      const k = o.b.k, i = o.i * ROW, hid = M.cur === k && !M.rising(), f = hs[k.i], up = M.rising(k), full = o.b.h * (up ? M.riseOf(o.b, f) : f) + (o.seed % 5) * 0.07;
      let h = full;
      if (hid) { h = 0; o.to = full; o.t0 = 0; } else if (up || o.to === undefined) {
        if (o.to === undefined && E.fresh && E.fresh.has(k.i)) { o.t0 = now + 500 + (o.seed % 7) * 60; o.fr = 0.06; o.to = full; h = 0.06; grow = true; } else { o.to = full; o.t0 = 0; }
      } else {
        if (Math.abs(full - o.to) > 0.02) { o.fr = E.house[i] || 0.06; o.to = full; o.t0 = now; }
        if (o.t0) { const u = Math.max(0, (now - o.t0) / GROW); if (u >= 1) o.t0 = 0; else { h = o.fr + (o.to - o.fr) * out3(u); grow = true; } }
      }
      if (Math.abs(h - E.house[i]) > 0.004) { E.house[i] = h; moved = true; }
    }
    const tw = LT.tower ? LT.tower.read(E, OURS(), now) : 0;   // 0 as it was, 1 changed, 2 still going up
    if (tw) { moved = true; grow = grow || tw > 1; }
    if (moved) { const gl = E.gl; gl.activeTexture(gl.TEXTURE0 + 15); gl.bindTexture(gl.TEXTURE_2D, E.T.house); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 1024, E.rows, gl.RGBA, gl.FLOAT, E.house); E.ver++; E.highOld = true; }
    E.growing = grow || M.rising();
    return moved;
  }
  // whose the pavement is: mine wide, white and bright, another player's a line in their colour, one to win a gold line
  function rings(own) {
    if (E.rings) { E.gl.deleteBuffer(E.rings.b); E.gl.deleteVertexArray(E.rings.vao); }
    const o = [];
    for (const k of E.C.K) {
      const h = E.hulls[k.i], kind = own.kind[k.i];
      if (!k.pc || !h || h.length < 3) continue;
      const sg = C2.area(h) > 0 ? 1 : -1, at = (d) => C2.move(h, h.map(() => -d), sg), mine = kind === 3, a = at(mine ? 2 : 2.5), b = at(mine ? 4.1 : kind === 1 ? 2.95 : 3.1), c = lin(mine ? '#ffffff' : kind === 2 ? own.col[k.i] : '#e9b04a');
      if (a && b) ribbon(o, a, b, 0.05, [...c, mine ? 2.98 : kind === 1 ? 0.8 : 0.92]);
      if (kind > 1) { const e = at(0.1); if (a && e) ribbon(o, e, a, 0.04, [...c, mine ? 0.5 : 0.3]); }
    }
    E.rings = strip(new Float32Array(o));
  }
  // the light of the lamps, of my houses and of the shop windows on the ground, seen from above
  function lampLight(own) {
    const gl = E.gl, n = 512, c = document.createElement('canvas'), b = E.box, k = n / (b[2] - b[0]), dot = document.createElement('canvas');
    c.width = n; c.height = Math.round((b[3] - b[1]) * k); dot.width = dot.height = 32;
    // red: the lamps of the street. Green: what falls out of the shops, gone when they shut (uAwake.z)
    dot.width = 64;
    const d = dot.getContext('2d'), g = c.getContext('2d');
    ['255,0,0', '0,255,0'].forEach((k1, i) => { const q = d.createRadialGradient(16 + i * 32, 16, 0, 16 + i * 32, 16, 16); q.addColorStop(0, 'rgba(' + k1 + ',1)'); q.addColorStop(0.35, 'rgba(' + k1 + ',.42)'); q.addColorStop(1, 'rgba(' + k1 + ',0)'); d.fillStyle = q; d.fillRect(i * 32, 0, 32, 32); });
    const spot = (x, y, r, a, shop) => { g.globalAlpha = a; g.drawImage(dot, shop ? 32 : 0, 0, 32, 32, (x - r - b[0]) * k, (y - r - b[1]) * k, 2 * r * k, 2 * r * k); };
    g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height); g.globalCompositeOperation = 'lighter';
    for (const [x, y] of E.pl.lamps) spot(x, y, 12.5, 0.8);
    for (const q of LT.square ? LT.square.spots() : []) spot(...q);   // light/square.js
    for (const [x, y, t] of E.pl.things) if (t === 'kiosk') spot(x, y, 9, 0.7);
    for (const f of E.fronts || []) spot(f.x + f.n[0] * 2, f.y + f.n[1] * 2, 8, 0.9, f.id !== 'quiosco');
    for (const k1 of E.C.K) if (own.kind[k1.i] === 3) for (const h of [E.hulls[k1.i]]) for (let i = 0; i < h.length; i++) { const p = h[i], z = h[(i + 1) % h.length], m = Math.max(1, Math.round(Math.hypot(z[0] - p[0], z[1] - p[1]) / 7)); for (let j = 0; j < m; j++) spot(p[0] + (z[0] - p[0]) * j / m, p[1] + (z[1] - p[1]) * j / m, 7.5, 0.42); }
    gl.deleteTexture(E.T.lamp);
    E.T.lamp = texture(1, 1, gl.RG8, gl.RG, gl.UNSIGNED_BYTE, new Uint8Array(2));
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, gl.RG, gl.UNSIGNED_BYTE, c);
  }
  /* what the 2D layers paint on the ground (districts, the team's blocks, the lights between two blocks of mine): once, seen from above, on a picture
     that lies on the ground here. The layers ask M.Pin where a point is: for this moment, in that picture */
  function ground2d(now) {
    const b = E.box, Z = 1.3, c = E.mcv || (E.mcv = document.createElement('canvas')), g = c.getContext('2d'), k = MARKS / (b[2] - b[0]), W = M.W, H = M.H, z = M.cam.z, pr = M.proj, still = M.still;
    c.width = c.height = MARKS;
    g.setTransform(k / Z, 0, 0, k * (b[2] - b[0]) / (b[3] - b[1]) / Z, 0, 0);
    const Pin = (x, y, h, o) => { o[0] = (x - b[0]) * Z; o[1] = (y - b[1]) * Z; return o; };
    M.proj = { P: (x, y) => Pin(x, y, 0, [0, 0]), Pin, inv: (X, Y) => [X / Z + b[0], Y / Z + b[1]] }; M.W = (b[2] - b[0]) * Z; M.H = (b[3] - b[1]) * Z; M.cam.z = Z; M.still = true;
    try {
      for (const f of M.layers.under) if (!f.own3d && f !== M.look.under) f(g, now);
      if (M.look.rings) M.look.rings(g);
    } catch (e) { M.report('light marks', e); } finally { M.proj = pr; M.W = W; M.H = H; M.cam.z = z; M.still = still; }
    const gl = E.gl;
    gl.activeTexture(gl.TEXTURE0 + 15); gl.bindTexture(gl.TEXTURE_2D, E.T.marks); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, c); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    E.oldMarks = false; E.marksAt = now; E.marksOn = 1; E.marksVer = (E.marksVer || 0) + 1;
  }

  // ================================================================ the frame ==================================
  // a view that is parallel: screen px as core.js counts them (Pin) -> clip space. Column after column
  function mapView(cam, W, H) {
    const c = Math.cos(cam.r), s = Math.sin(cam.r), ct = Math.cos(cam.t), st = Math.sin(cam.t), a = 2 * cam.z / W, b = -2 * cam.z / H, R = 1 / 2600;
    const m = [a * c, b * s * ct, -s * st * R, 0, -a * s, b * c * ct, -c * st * R, 0, 0, -b * st, -ct * R, 0, 0, 0, 0, 1];
    for (let i = 0; i < 3; i++) m[12 + i] = -(m[i] * cam.x + m[4 + i] * cam.y);
    m[13] += 1 - 2 * cam.cy;
    return { m: new Float32Array(m), eye: [0, 0, -1], fwd: [-s * st, -c * st, -ct], at: [cam.x, cam.y, 0], z: cam.z };
  }
  // an eye somewhere: q = { x, y, z, r, t, f (px), cy }
  function eyeView(q, W, H) {
    const c = Math.cos(q.r), s = Math.sin(q.r), ct = Math.cos(q.t), st = Math.sin(q.t), R = [c, -s, 0], U = [-s * ct, -c * ct, st], F = [-s * st, -c * st, -ct], a = 2 * q.f / W, b = 2 * q.f / H, e = 1 - 2 * q.cy, n = q.near || 0.6, z = q.far || 5200, A = (z + n) / (z - n), B = -2 * z * n / (z - n), eye = [q.x, q.y, q.z], m = new Float32Array(16);
    for (let i = 0; i < 3; i++) { m[i * 4] = a * R[i]; m[i * 4 + 1] = b * U[i] + e * F[i]; m[i * 4 + 2] = A * F[i]; m[i * 4 + 3] = F[i]; }
    for (let j = 0; j < 4; j++) m[12 + j] = -(m[j] * eye[0] + m[4 + j] * eye[1] + m[8 + j] * eye[2]);
    m[14] += B;
    return { m, eye, fwd: F, at: eye, walk: true, rx: R.map((v) => v / a), ry: U.map((v) => v / b), z: 99 };
  }
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], norm = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };
  function spread(pts, r, u) {
    let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9;
    for (const p of pts) { const a = dot(p, r), b = dot(p, u); a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b); }
    return [a0, b0, a1, b1];
  }
  // the light's own view over the points that are on screen and some way round them; it moves in whole cells, so the shadows' edges do not crawl
  function sunView(dir, pts) {
    const f = norm(dir), r = norm(cross([0, 0, 1], f)), u = cross(f, r), [a0, b0, a1, b1] = spread(pts, r, u);
    const w = Math.pow(1.25, Math.ceil(Math.log(Math.max(a1 - a0, b1 - b0) * 1.3) / Math.log(1.25))), cell = w / SHADOW * 16, x = Math.round((a0 + a1) / 2 / cell) * cell, y = Math.round((b0 + b1) / 2 / cell) * cell, k = 2 / w, d = 1 / 1700, o = dot(f, [E.box[0] / 2 + E.box[2] / 2, E.box[1] / 2 + E.box[3] / 2, 0]);
    return { m: new Float32Array([r[0] * k, u[0] * k, -f[0] * d, 0, r[1] * k, u[1] * k, -f[1] * d, 0, r[2] * k, u[2] * k, -f[2] * d, 0, -x * k, -y * k, o * d, 1]), w, box: [x - w / 2, y - w / 2, x + w / 2, y + w / 2], r, u, dir: f, ver: E.ver };
  }
  // the shadows there are will do: the sun has not moved two degrees, the view lies inside them, no house has grown, they are not far too coarse
  function shadowsFit(dir, pts, fine) {
    const s = E.sh;
    if (!s || s.ver !== E.ver || dot(s.dir, norm(dir)) < 0.99939) return false;
    const [a0, b0, a1, b1] = spread(pts, s.r, s.u);
    return a0 >= s.box[0] && b0 >= s.box[1] && a1 <= s.box[2] && b1 <= s.box[3] && !(fine && s.w > Math.max(a1 - a0, b1 - b0) * 2.4);
  }
  function onScreen() {
    const o = [];
    for (const [X, Y] of [[0, 0], [M.W, 0], [0, M.H], [M.W, M.H]]) { const p = M.inv(X, Y); for (const z of [0, 45]) { const q = z ? M.inv(X, Y + z * Math.sin(M.cam.t) * M.cam.z) : p; o.push([q[0], q[1], z]); } }
    const b = E.box;   // no more than the city
    return o.map((p) => [Math.max(b[0] - 60, Math.min(b[2] + 60, p[0])), Math.max(b[1] - 60, Math.min(b[3] + 60, p[1])), p[2]]);
  }
  // is any of this box in the view m? (all its corners beyond one side of the picture: no)
  function sees(m, c) {
    let l = 0, r = 0, b = 0, t = 0, back = 0;
    for (let i = 0; i < 8; i++) {
      const x = i & 1 ? c.x1 : c.x0, y = i & 2 ? c.y1 : c.y0, z = i & 4 ? c.h : 0, X = m[0] * x + m[4] * y + m[8] * z + m[12], Y = m[1] * x + m[5] * y + m[9] * z + m[13], w = m[3] * x + m[7] * y + m[11] * z + m[15];
      if (X < -w) l++; if (X > w) r++; if (Y < -w) b++; if (Y > w) t++; if (w <= 0) back++;
    }
    return l < 8 && r < 8 && b < 8 && t < 8 && back < 8;
  }
  // the cells in view as few runs as can be: f(first, how many)
  function runs(cells, m, f, low) {
    let from = 0, n = 0;
    for (const c of cells) {
      if (!sees(m, c)) continue;
      const a = low ? c.lf : c.from, k = low ? c.ln : c.n;
      if (n && from + n === a) { n += k; continue; }
      if (n) f(from, n);
      from = a; n = k;
    }
    if (n) f(from, n);
  }
  function count(tri) { E.n.calls++; E.n.tri += tri; }
  function use(q, view) { const gl = E.gl; gl.useProgram(q.p); gl.uniformMatrix4fv(q.u.uVP, false, view); return q.u; }
  // low: from the whole city, without cornices and parapets (they are thinner than a point there)
  function solids(m, low) { const gl = E.gl, at = low ? E.solid.full : 0; gl.bindVertexArray(E.solid.vao); runs(E.cells, m, (a, n) => { gl.drawElements(gl.TRIANGLES, n, gl.UNSIGNED_INT, (at + a) * 4); count(n / 3); }, low); if (LT.tower) LT.tower.draw(E, count); }
  /* the things of the batch b in the view m, a quarter of the picture round it too -> b.vis on the chip: b.n = [near ones, far ones].
     far = metres away at which it is no longer drawn (in the street) */
  function pick(b, m, side, near, far) {
    const sh = share(b), part = typeof sh === 'function' ? sh : null;
    if (b.vis.length < b.data.length) b.vis = new Float32Array(b.data.length);
    const d = b.data, v = b.vis, sx = 9 * Math.hypot(m[0], m[4], m[8]), sy = (b.data[7] >= 0 ? 48 : 12) * Math.hypot(m[1], m[5], m[9]);
    let n = 0, a = 0;
    for (let pass = near ? 0 : 1; pass < 2; pass++) {
      for (let i = 0; i < d.length; i += 10) {
        const x = d[i], y = d[i + 1], w = m[3] * x + m[7] * y + m[15];
        if (w < -9 || (far && w > far) || (near && (w < near) !== (pass === 0))) continue;
        const X = m[0] * x + m[4] * y + m[12], Y = m[1] * x + m[5] * y + m[13], q = Math.max(w, 1) * side;
        if (X > q + sx || X < -q - sx || Y > q + sy || Y < -q - sy) continue;
        const size = part ? part(i / 10) : 1;
        if (size < 0.02) continue;
        for (let j = 0; j < 10; j++) v[n * 10 + j] = d[i + j];
        if (part) v[n * 10 + 3] *= size;
        n++;
      }
      if (pass === 0) a = n;
    }
    b.n[0] = a; b.n[1] = n - a;
    const gl = E.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, b.ib); gl.bufferData(gl.ARRAY_BUFFER, v.subarray(0, n * 10), gl.DYNAMIC_DRAW);
  }
  /* LT.extra: more batches (light/era.js and whoever comes): f() -> [batch ...], their kinds in LT.gpu.KIND, their shapes in LT.meshes().
     LT.era.of(b): 1 all of them, 0 none, f(i) = how large the i-th is now (a time comes and goes) */
  LT.extra = LT.extra || [];
  const share = (b) => (LT.era ? LT.era.of(b) : 1), extra = () => LT.extra.flatMap((f) => f());
  const everything = () => [...E.batches, E.moving, E.bulbs, E.wires, ...extra()].filter((b) => b && b.k && share(b) !== 0);
  function shown(b, view) { const k = KIND[b.name]; return view.walk || view.z >= k[3]; }
  // view.extra: how far away the eye still is on its way down (light/walk.js)
  function seek(b, view) { const w = view.walk, x = view.extra || 0; pick(b, view.m, 1.28, w && x < 60 ? NEARM + x : 0, w ? KIND[b.name][4] + x : 0); }
  function gather(view) {
    for (const b of everything()) if (shown(b, view)) { seek(b, view); b.lod = view.walk || view.z < NEARZ ? (view.z < WHOLEZ ? 2 : 1) : 0; }
    E.gather = { z: view.z, walk: !!view.walk, m: view.m, carsVer: E.carsVer, r: M.cam.r, t: M.cam.t, x: M.cam.x, y: M.cam.y, at: view.eye };
  }
  // what was gathered still covers the view
  function gathered(view) {
    const g = E.gather;
    if (!g || g.walk !== !!view.walk) return false;
    if (view.walk) return Math.hypot(g.at[0] - view.eye[0], g.at[1] - view.eye[1]) < 2 && Math.abs(g.r2 - view.fwd[0]) + Math.abs(g.r3 - view.fwd[1]) < 0.12 && Math.abs(g.at[2] - view.eye[2]) < 1.5;
    if (g.z < WHOLEZ !== view.z < WHOLEZ || g.z >= NEARZ !== view.z >= NEARZ || Math.abs(g.r - M.cam.r) + Math.abs(g.t - M.cam.t) > 0.03 || view.z < g.z * 0.93 || E.batches.some((b) => shown(b, g) !== shown(b, view))) return false;
    return Math.hypot(M.cam.x - g.x, M.cam.y - g.y) * view.z < Math.min(M.W, M.H * Math.cos(M.cam.t)) * 0.09;
  }
  function some(b, shape, first, n) {
    if (!n) return;
    const gl = E.gl, s = shapeOf(shape), at = first * 40;
    gl.bindVertexArray(s.vao); gl.bindBuffer(gl.ARRAY_BUFFER, b.ib);
    gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 40, at); gl.vertexAttribPointer(4, 4, gl.FLOAT, false, 40, at + 16); gl.vertexAttribPointer(5, 2, gl.FLOAT, false, 40, at + 32);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, s.n, n); count(s.n / 3 * n);
  }
  function drawThings(view) { for (const b of everything()) if (shown(b, view)) { const k = KIND[b.name]; some(b, k[0], 0, b.n[0]); some(b, view.walk && b.name === 'bulb' ? k[0] : k[b.lod], b.n[0], b.n[1]); } }
  function shadows(sv, view) {
    const gl = E.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, E.shF); gl.viewport(0, 0, SHADOW, SHADOW); gl.depthMask(true); gl.enable(gl.DEPTH_TEST); gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.6, 3); gl.disable(gl.CULL_FACE);
    use(E.P.solidZ, sv.m); solids(sv.m, !view.walk && view.z < WHOLEZ);
    use(E.P.propZ, sv.m);
    for (const b of [...E.batches, ...extra()]) if (b.k && !b.plain && share(b) !== 0 && KIND[b.name][5] && shown(b, view) && !(b.name === 'car' && view.z < WHOLEZ)) { pick(b, sv.m, 1.02, 0, 0); some(b, KIND[b.name][view.z < WHOLEZ ? 2 : 1], 0, b.n[1]); }
    E.gather = null;   // the same buffers: what the view needs goes there again
    gl.disable(gl.POLYGON_OFFSET_FILL); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  // how high the city stands round each point: seen from above, then spread over 11 and over 34 metres or so
  function heights() {
    const gl = E.gl, b = E.box, kx = 2 / (b[2] - b[0]), ky = 2 / (b[3] - b[1]), m = new Float32Array([kx, 0, 0, 0, 0, ky, 0, 0, 0, 0, -1 / 480, 0, -(b[0] + b[2]) / 2 * kx, -(b[1] + b[3]) / 2 * ky, 0, 1]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, E.hiF); gl.viewport(0, 0, HMAP, HMAP); gl.clearColor(0, 0, 0, 1); gl.disable(gl.CULL_FACE); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    use(E.P.high, m); solids(m, true);
    gl.activeTexture(gl.TEXTURE0 + UNIT.uTex); gl.bindTexture(gl.TEXTURE_2D, E.T.high0); gl.generateMipmap(gl.TEXTURE_2D);
    gl.bindFramebuffer(gl.FRAMEBUFFER, E.blF); gl.viewport(0, 0, BLUR, BLUR); gl.disable(gl.DEPTH_TEST);
    gl.useProgram(E.P.blur.p); gl.uniform2f(E.P.blur.u.uStep, 1 / (b[2] - b[0]), 1 / (b[3] - b[1])); gl.bindVertexArray(none()); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.enable(gl.DEPTH_TEST); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    E.highOld = false;
  }
  function none() { if (E.noneOf !== E.gl) { E.noneOf = E.gl; E.none = E.gl.createVertexArray(); } return E.none; }
  function binds() {
    const gl = E.gl, T = E.T;
    for (const [u, t, k] of [['uHouse', T.house, 0], ['uShadow', T.shadow, 0], ['uHigh', T.high, 0], ['uLamp', T.lamp, 0], ['uWallC', T.wallC, 1], ['uWallM', T.wallM, 1], ['uRoofC', T.roofC, 1], ['uRoofM', T.roofM, 1], ['uOne', T.one, 0], ['uTwo', T.two, 0], ['uBaseC', T.baseC, 1], ['uMarks', T.marks, 0], ['uGrain', T.grain, 0], ['uShop', T.shop, 1]]) if (t) { gl.activeTexture(gl.TEXTURE0 + UNIT[u]); gl.bindTexture(k ? gl.TEXTURE_2D_ARRAY : gl.TEXTURE_2D, t); }
  }
  const ERA0 = { m: new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]), k: 1, dark: 0, was: 0, id: 0, u: 1, lamp: [2.3, 1.32, 0.56] };
  const clamp01 = (v) => Math.min(1, Math.max(0, v));
  function lights(q, h, view, sv, fine) {
    const gl = E.gl, u = q.u, v3 = (n, a) => { if (u[n]) gl.uniform3f(u[n], a[0], a[1], a[2]); }, f1 = (n, a) => { if (u[n]) gl.uniform1f(u[n], a); };
    v3('uDir', h.dir); v3('uAwake', h.up3); v3('uKey', h.key); v3('uUp', h.up); v3('uSide', h.side); v3('uLow', h.low); v3('uGlow', h.glow); v3('uSunSide', h.sunSide); v3('uFar', h.far); v3('uZen', h.zen); v3('uHor', h.hor);
    v3('uLampC', (LT.era ? LT.era.now().lamp : ERA0.lamp).map((v) => v * h.win * (0.3 + 0.7 * h.n))); v3('uEye', view.eye); v3('uFwd', view.fwd); v3('uAt', view.at); v3('uBack', E.back || [0, 0, 0]);
    f1('uWin', h.win); f1('uNight', h.n); f1('uMist', h.mist); f1('uSoft', 0.62 / sv.w); f1('uExp', 1.12 + 0.1 * h.n - 0.14 * h.g); f1('uSnow', h.snow); f1('uWet', h.wet); f1('uReach', view.reach || 0); f1('uTile', 4.4);
    f1('uNear', view.walk ? 1 : LT.sky.smooth((view.z - 3.2) / 9)); f1('uSat', h.sat); f1('uAl', view.al === undefined ? 1 : view.al); f1('uMarksOn', E.marksOn && !view.walk ? 1 : 0);
    f1('uOwn', roofsOn() ? view.walk ? 1 : LT.sky.smooth((view.z - 1.15) / 0.95) : 0); f1('uDrawn', E.hasG ? 1 : 0);
    const era = LT.era ? LT.era.now() : ERA0;
    if (u.uEraM) gl.uniformMatrix3fv(u.uEraM, false, era.m);
    if (u.uEraK) gl.uniform4f(u.uEraK, era.k, era.dark, 1 / E.cv.width, 1 / E.cv.height);
    if (u.uEra) gl.uniform3f(u.uEra, era.was, era.id, era.u);
    if (u.uTaps) gl.uniform1i(u.uTaps, fine ? 12 : 5);
    if (u.uSM) gl.uniformMatrix4fv(u.uSM, false, sv.m);
    if (u.uBox) gl.uniform4f(u.uBox, ...E.box);
    if (u.uWide) gl.uniform4f(u.uWide, ...(E.wide || E.box));
  }
  function sized() {
    const q = Math.min(2, window.devicePixelRatio || 1, Math.sqrt((E.px || PX * (mem().px || 1)) / (M.W * M.H))), W = Math.round(M.W * q), H = Math.round(M.H * q);
    if (E.cv.width !== W || E.cv.height !== H) { E.cv.width = W; E.cv.height = H; }
  }
  function paint(view, h, fine) {
    const gl = E.gl, P = E.P, W = !!view.walk && !!P.solidW;
    E.n = { calls: 0, tri: 0 };
    sized();
    binds();
    if (E.highOld && !(E.growing && E.high)) { heights(); E.high = true; }
    const pts = view.pts || onScreen();
    if (!shadowsFit(h.dir, pts, fine)) { E.sh = sunView(h.dir, pts); shadows(E.sh, view); }
    if (E.gather ? E.gather.carsVer !== E.carsVer && gathered(view) : false) { for (const b of everything()) if ((b === E.moving || b.moves) && shown(b, view)) seek(b, view); E.gather.carsVer = E.carsVer; }
    if (!gathered(view)) { gather(view); E.gather.r2 = view.fwd[0]; E.gather.r3 = view.fwd[1]; }
    const sv = E.sh, n = E.n;
    gl.viewport(0, 0, E.cv.width, E.cv.height); gl.clearColor(...h.far.map((v) => Math.pow(v, 1 / 2.2)), 1); gl.depthMask(true); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.BLEND); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const pass = (q) => { const u = use(q, view.m); lights(q, h, view, sv, fine); return u; };
    gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); gl.frontFace(gl.CW);   // y goes down the map
    pass(W ? P.solidW : P.solid); solids(view.m, !view.walk && view.z < WHOLEZ);
    gl.disable(gl.CULL_FACE);
    pass(W ? P.propW : P.prop); drawThings(view);
    if (E.shops && E.T.shop) { pass(P.shop); gl.bindVertexArray(E.shops.vao); gl.drawArrays(gl.TRIANGLES, 0, E.shops.n); count(E.shops.n / 3); }
    const u = pass(P.ground), b = E.box, e = 2500; if (u.uFlat) gl.uniform4f(u.uFlat, ...(view.walk && E.flat ? E.flat : [0, 0, 0, 0])); gl.uniform4f(u.uBig, b[0] - e, b[1] - e, b[2] + e, b[3] + e); gl.bindVertexArray(none()); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); count(2);
    if (view.walk && P.sky) { gl.depthFunc(gl.LEQUAL); gl.useProgram(P.sky.p); lights(P.sky, h, view, sv, fine); gl.uniform3fv(P.sky.u.uRx, view.rx); gl.uniform3fv(P.sky.u.uRy, view.ry); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); count(2); }
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-1, -2);
    if (LT.square) LT.square.plate(pass, count);   // light/square.js: the ground of the player's square
    if (view.walk && E.roads && P.road) { pass(P.road); gl.bindVertexArray(E.roads.vao); gl.drawArrays(gl.TRIANGLES, 0, E.roads.n); count(E.roads.n / 3); }
    pass(P.mark);
    if (view.z >= WHOLEZ && E.marks.n && !(LT.era && LT.era.noLines())) { gl.bindVertexArray(E.marks.vao); runs(E.marks.cells, view.m, (a, k) => { gl.drawArrays(gl.TRIANGLES, a, k); count(k / 3); }); }
    if (E.rings && E.rings.n && !(view.walk && view.extra < 60)) {   // whose the pavement is: from above, not under your feet
      gl.bindVertexArray(E.rings.vao); gl.drawArrays(gl.TRIANGLES, 0, E.rings.n); count(E.rings.n / 3); }
    gl.disable(gl.POLYGON_OFFSET_FILL);
    if (view.walk && E.cards && E.cards.n && P.card) cards(pass, view);
    gl.disable(gl.BLEND); gl.depthMask(true); gl.bindVertexArray(null);
    n.all = Math.round(n.tri);
  }
  // people, neighbours, goods: their shadows, then the cut-outs from far to near (soft edges)
  function cards(pass, view) {
    const gl = E.gl, k = E.cards, u = pass(E.P.card);
    if (E.cardOf !== gl) { E.cardOf = gl; E.cardV = gl.createVertexArray(); }
    gl.bindVertexArray(E.cardV); gl.bindBuffer(gl.ARRAY_BUFFER, k.b);
    for (let i = 0; i < 3; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 48, i * 16); gl.vertexAttribDivisor(i, 1); }
    gl.activeTexture(gl.TEXTURE0 + UNIT.uTex); gl.bindTexture(gl.TEXTURE_2D_ARRAY, k.tex); gl.uniform3f(u.uE, ...view.eye);
    gl.uniform1f(u.uFoot, 1); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, k.n); count(2 * k.n);
    gl.depthMask(true); gl.uniform1f(u.uFoot, 0); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, k.n); count(2 * k.n);
  }
  // down over a duel's block the city goes, as on the painted map
  const fadeOf = () => (M.cur && !M.rising() ? Math.min(1, Math.sin(M.cam.t) / Math.sin(0.92) * 1.2) : 1);
  function rgbOf(c) { return lin(c).map((v) => Math.pow(v, 1 / 2.2)); }
  function mapFrame() { const v = mapView(M.cam, M.W, M.H); v.reach = M.H / M.cam.z / Math.max(0.35, Math.cos(M.cam.t)) * 0.9; v.al = fadeOf(); return v; }

  // ================================================================ when it draws ===============================
  const viewNow = (now) => (LT.walk && LT.walk.on ? LT.walk.view(now) : mapFrame());
  function sameView(m) { const l = E.last; if (!l) return false; for (let i = 0; i < 16; i++) if (Math.abs(l[i] - m[i]) > 1e-7) return false; return true; }
  // one step of the picture: nothing at all when nothing has changed. LT.more: another frame is due
  LT.draw = (now) => {
    LT.more = false;
    if (!LT.on || !E.gl || E.gl.isContextLost()) return;
    if (E.C !== M.C) { stop('city'); return; }
    const era = !!(LT.era && LT.era.step(now)), life = !!(LT.walk && LT.walk.on && LT.walk.step(now));
    const h = LT.sky.hour(), drove = M.props && M.props.step ? M.props.step(now) : false;
    LT.night = h.n;
    if (drove || E.carsVer === 0) drive();
    readHouses(now);
    if (LT.old) { E.oldMarks = true; LT.old = false; }
    const view = viewNow(now), key = [h.key2, view.al, M.W, M.H, E.ver, E.marksVer, M.bg].join(), turned = !sameView(view.m);
    watch(now, turned);
    const changed = turned || life || era || key !== E.key || E.growing || E.carsVer !== E.carsSeen;
    if (!changed) {
      if (E.fine && !(E.oldMarks && now - (E.marksAt || -1e9) > 3000)) return;   // at rest: not one frame
      if (now - E.at < 140) { LT.more = true; return; }
      if (E.oldMarks && !view.walk && now - (E.marksAt || -1e9) > 3000) ground2d(now);
      E.fine = true;
    } else { E.at = now; E.fine = false; LT.more = true; }
    E.last = view.m; E.carsSeen = E.carsVer; E.back = rgbOf(M.bg);
    paint(view, h, E.fine);
    E.key = [h.key2, view.al, M.W, M.H, E.ver, E.marksVer, M.bg].join();
  };
  // its canvas with this moment's picture in it: read it before the turn ends (core.js: the picture of the last visit, the fade between two scenes)
  LT.still = () => {
    if (!LT.on || !E.gl || E.gl.isContextLost() || E.C !== M.C) return null;
    const v = viewNow(performance.now());
    E.back = rgbOf(M.bg); E.last = null;
    paint(v, LT.sky.hour(), true);
    return E.cv;
  };
  // the whole city on a canvas of its own (core.js keepPic): p = core's wholeCity(), px = its points at most. What is on the screen is drawn again in the same turn
  LT.whole = (p, px) => {
    if (!LT.on || !E.gl || E.gl.isContextLost() || E.C !== M.C || (LT.walk && LT.walk.on)) return null;
    const W = M.W, H = M.H, c = { ...M.cam }, out = document.createElement('canvas');
    try {
      M.W = p.w; M.H = p.h; Object.assign(M.cam, p.cam); M.cam.cy = (p.H * p.cam.cy + p.my) / p.h; E.px = px;
      const v = mapFrame();
      v.reach = p.H / p.cam.z / Math.max(0.35, Math.cos(p.cam.t)) * 0.9; E.back = rgbOf(M.bg);
      paint(v, LT.sky.hour(), true);
      out.width = E.cv.width; out.height = E.cv.height; out.getContext('2d').drawImage(E.cv, 0, 0);
    } finally { M.W = W; M.H = H; Object.assign(M.cam, c); E.px = 0; E.last = null; E.sh = null; E.key = ''; }
    LT.draw(performance.now());
    return out;
  };
  LT.redress = () => { E.dirty = true; };   // shops.js: a façade, a colour or a shop is another one
  if (FA && FA.ready) FA.ready(() => { E.facesOld = true; if (LT.on) M.kick(); });

  // ================================================================ who gets it =================================
  const DAY = 864e5, mem = () => { if (!M.sv.gl || typeof M.sv.gl !== 'object') M.sv.gl = {}; return M.sv.gl; };
  const cfg = (k, d) => { try { return M.B && M.B.cfg ? M.B.cfg(k, d) : d; } catch (e) { return d; } };   // no config: as shipped
  // most of the game's freezes (ANR) happen inside the graphics driver of PowerVR, small Mali and old Adreno chips
  function strong(name) {
    const n = String(name || ''), num = (re) => { const m = n.match(re); return m ? Number(m[1]) : 0; };
    if (/adreno/i.test(n)) { const a = num(/adreno\D*(\d{3})/i); return a >= 620 && a !== 702; }
    if (/immortalis|xclipse/i.test(n)) return true;
    if (/mali/i.test(n)) { const g = num(/mali-g(\d+)/i); return (g >= 68 && g < 100) || g >= 610; }
    if (/powervr/i.test(n)) return /DXT/.test(n);
    return !/android/i.test(navigator.userAgent);   // a computer, an iPhone; a chip nobody knows keeps the painted map
  }
  function chip() { try { return String(JSON.parse(localStorage.getItem('gamekit.quality.gpu') || '{}').r || ''); } catch (e) { return ''; } }   // the game asked at launch (gamekit's quality.js)
  // '' = this phone gets it, else why not
  function why() {
    const s = mem(), pct = Number(cfg('city.glPct', 100));
    if (cfg('city.light', true) === false) return 'hq';
    if (M.old || M.body !== 'strong') return 'body';
    if (typeof window.WebGL2RenderingContext !== 'function') return 'webgl2';
    if (s.out) return 'lost for good';
    if (E.lostHere) return 'lost';
    if (s.slow && Date.now() - s.slow < 14 * DAY) return 'slow';
    if (Number.isFinite(pct) && pct < 100) { if (!(s.roll >= 0 && s.roll < 100)) { s.roll = Math.floor(Math.random() * 100); M.saveSoon(); } if (s.roll >= pct) return 'share'; }
    return cfg('city.glGpu', true) !== false && !strong(chip()) ? 'chip' : '';
  }
  LT.why = why; LT.strong = strong;
  // the moving map's own frames, the first ten left out: the usual one (the median, so that a hiccup counts for nothing) over 24 ms and
  // the light is drawn with fewer pixels, measured again; still over 30 ms, and this phone goes back to the painted map for two weeks
  function watch(now, turned) {
    const d = now - (E.seenAt || 0), both = turned && E.turned;
    E.seenAt = now; E.turned = turned;
    if (E.timed || !both || d > 250 || (LT.walk && LT.walk.on && !LT.walk.settled())) return;   // on the way down the street's pictures are being painted: no measure of the phone
    const W = E.w60 || (E.w60 = []), s = mem();
    W.push(d);
    if (W.length < 70) return;
    const ms = W.splice(0).slice(10).sort((a, b) => a - b)[30];
    if (ms > 24 && !s.px) { s.px = 0.55; M.save(); return; }
    E.timed = true;
    if (ms > 30) { s.slow = Date.now(); s.px = 0; M.save(); stop('slow'); }
  }
  function lost() {
    const s = mem(), l = (Array.isArray(s.lost) ? s.lost : []).filter((t) => Date.now() - t < 7 * DAY), was = LT.on;
    if (was && !document.hidden) { l.push(Date.now()); s.lost = l; if (l.length > 1) s.out = 1; E.lostHere = true; M.save(); }   // away from the app Android takes it back when it likes: that does not count
    stop('lost');
  }

  // ================================================================ made a little at a time =====================
  let job = null, pumpT = 0, startT = 0;
  function* make() {
    if (E.gl && !E.ready) free();   // cut short while it was being made
    if (!E.gl && !open()) return;
    if (!E.ready) { yield* programs(); yield* pictures(); E.ready = true; }
    drop();
    yield* city();
    readHouses(performance.now()); yield;
    drive(); binds(); heights(); E.high = true; yield;
    const h = LT.sky.hour(), pts = onScreen();
    E.sh = sunView(h.dir, pts); shadows(E.sh, mapFrame()); yield;
    ground2d(performance.now()); yield;
    E.back = rgbOf(M.bg); paint(mapFrame(), h, true);
    yield 60;
  }
  // L10 I6: not there in time (core.js lightBy, HQ city.light.wait), it does not come in during this visit: the light never changes under a player who is
  // looking at the city. Its programs are still made, for this phone keeps them and the next visit has it at once
  const late = () => !LT.on && performance.now() > (M.lightBy ? M.lightBy() : Infinity);
  function pump() {
    pumpT = 0;
    if (!job) return;
    if (E.progs && late()) { job = null; LT.off = 'late'; free(); M.kick(); return; }
    let wait = 8;
    if (document.hidden || !M.calm() || (M.painting && M.painting())) wait = 60;   // only while the map lies still: never against a finger, a duel or a flight
    else {
      const t0 = performance.now();
      try {
        while (performance.now() - t0 < 8) {
          const r = job.next();
          if (r.done) { job = null; if (E.gl && E.C === M.C) show(); return; }
          if (r.value) { wait = r.value; break; }
        }
      } catch (e) { job = null; M.report('light make', e); E.lostHere = true; free(); M.kick(); return; }
    }
    pumpT = setTimeout(pump, wait);
  }
  // the light city takes the painted one's place: 200 ms, both in the same spot
  function show() {
    M.lightOn();
    LT.on = true; E.at = 0; E.key = ''; E.fine = false; E.last = null; E.carsVer = 0;
    const now = performance.now();
    for (const o of E.houses) if (E.fresh.has(o.b.k.i)) { o.fr = 0.06; o.t0 = now + 350 + (o.seed % 7) * 60; }   // built by levels since the last visit: they grow now
    E.cv.style.visibility = '';
    M.kick();
  }
  LT.start = () => {
    clearTimeout(startT); clearTimeout(E.freeT); startT = 0;
    if (LT.on || job || !M.C || late() || why()) return;
    job = make();
    pumpT = setTimeout(pump, 30);
  };
  function stop(reason) {
    const was = LT.on;
    LT.on = false; LT.more = false; LT.off = reason;
    job = null; clearTimeout(pumpT); clearTimeout(startT); clearTimeout(E.freeT);
    if (LT.walk && LT.walk.on) LT.walk.end();
    if (!E.gl) return;
    const now = reason === 'lost' || reason === 'rest' || !was;
    if (was) M.mapBack(!now);         // the painted map: at once, or when its first picture is whole
    if (reason === 'city') { if (E.cv) E.cv.style.visibility = 'hidden'; return; }   // another city: what is not the city's stays
    if (now) free(); else E.freeT = setTimeout(free, 1700);
  }
  LT.stop = stop;
  const soon = (ms) => { clearTimeout(startT); startT = setTimeout(() => { startT = 0; M.whenSeen(LT.start); }, ms); };
  LT.coming = () => (!!job || !!startT) && !late() && !why();
  M.on('city:leave', () => { if (LT.on || job) stop('city'); });
  M.on('city:loaded', () => { E.lostHere = false; soon(400); });
  M.on('rest', () => { if (E.gl) stop('rest'); });
  M.on('resume', (e) => { E.last = null; E.key = ''; if (e && !e.boot && !LT.on) soon(900); });
  // coord/v190/loops/tools-e5/gate.py: all of it at once, whatever the phone
  LT.trial = () => {
    if (!LT.on) { clearTimeout(pumpT); const t = performance.now(), g = job || make(); job = null; while (!g.next().done); if (!E.gl) return 'no WebGL2'; show(); E.madeMs = Math.round(performance.now() - t); }
    E.key = ''; LT.draw(performance.now()); const move = E.n; E.at = -1e9; LT.draw(performance.now());
    return JSON.stringify({ ms: E.madeMs, err: E.gl.getError(), houses: E.houses.length, tri: move, rest: E.n, trees: E.pl.trees.length, lamps: E.pl.lamps.length, cars: E.pl.cars.length, faces: [...E.slots.keys()], shops: (E.fronts || []).length, cells: E.cells.length, G: E.hasG });
  };
  LT.eyeView = eyeView; LT.mapFrame = mapFrame; LT.gpu = { KIND, buffer, put, mips, strip, batch, begin, finish, flat: VS_MARK, lit: HEAD + LIGHT, stack: (w, h, n, clamp) => stack(w, h, n, E.gl.RGBA8, clamp) }; LT.wallOf = wallOf;
  if (Array.isArray(M.loaded)) M.loaded.push('light');
})();
