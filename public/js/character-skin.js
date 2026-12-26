// The skin of the characters (character-3d.js): one shader for fur, wet skin, feathers, shell, cloth, paint, metal,
// lamps and eyes, with bones. All characters share the program; each has its own uniforms.
//
//   SH.characterSkin.material(THREE, { rim, bones })   the same uSun, uRim and uFlash as SH.toon.material
//                                                      more: what one game adds to the shader, see extend()
//   SH.characterSkin.prepare()                         paints the relief picture ahead of time, in the lobby
//   SH.characterSkin.KINDS                             what makes fur fur: change a kind here and every character has it
//
// The light is that of the TV games: a warm key, violet shade, a rim in the player's colour. On top of it: skin that
// glows where light turns to shade, crease shadow baked per corner, relief (strands, feathers, stitches, pores, weave,
// rings) from ONE read of a small picture made here, and eyes whose iris, pupil, lids and glints are drawn per pixel,
// sharp at any size. No loops; all colours in half precision.
(function () {
  'use strict';

  var MAX_BONES = 32, PI = Math.PI;
  function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }

  // gloss: how bright the shine is; sharp: how small; fuzz: light in the edge of fur; grain: how deep its relief is;
  // which: layer of the picture (0 strands, 1 feathers, 2 knit, 3 pores, 4 weave, 5 rings and scratches);
  // warm: colour where light turns; glow: a lamp; mirror: how much of the sky it shows
  var KINDS = [
    ['plain',   { gloss: 0.10, sharp: 0.45, fuzz: 0.12, grain: 0.10, which: 3, warm: 0.45, glow: 0, mirror: 0 }],
    ['fur',     { gloss: 0.05, sharp: 0.10, fuzz: 0.75, grain: 0.90, which: 0, warm: 0.60, glow: 0, mirror: 0 }],
    ['wet',     { gloss: 0.62, sharp: 0.93, fuzz: 0.06, grain: 0.16, which: 3, warm: 0.70, glow: 0, mirror: 0.16 }],
    ['feather', { gloss: 0.12, sharp: 0.40, fuzz: 0.40, grain: 0.42, which: 1, warm: 0.45, glow: 0, mirror: 0.02 }],
    ['shell',   { gloss: 0.55, sharp: 0.72, fuzz: 0.04, grain: 0.42, which: 5, warm: 0.40, glow: 0, mirror: 0.16 }],
    ['cloth',   { gloss: 0.03, sharp: 0.10, fuzz: 0.30, grain: 0.45, which: 4, warm: 0.30, glow: 0, mirror: 0 }],
    ['knit',    { gloss: 0.02, sharp: 0.10, fuzz: 0.50, grain: 0.95, which: 2, warm: 0.35, glow: 0, mirror: 0 }],
    ['paint',   { gloss: 0.80, sharp: 0.92, fuzz: 0.00, grain: 0.03, which: 3, warm: 0.15, glow: 0, mirror: 0.26 }],
    ['metal',   { gloss: 0.80, sharp: 0.62, fuzz: 0.00, grain: 0.22, which: 5, warm: 0.00, glow: 0, mirror: 0.78 }],
    ['glass',   { gloss: 1.00, sharp: 0.97, fuzz: 0.00, grain: 0.00, which: 3, warm: 0.90, glow: 0, mirror: 0.45 }],
    ['glow',    { gloss: 0.00, sharp: 0.50, fuzz: 0.00, grain: 0.00, which: 3, warm: 0.00, glow: 1, mirror: 0 }],
    ['horn',    { gloss: 0.38, sharp: 0.62, fuzz: 0.04, grain: 0.30, which: 5, warm: 0.55, glow: 0, mirror: 0.06 }],
    ['mouth',   { gloss: 0.34, sharp: 0.78, fuzz: 0.00, grain: 0.10, which: 3, warm: 0.50, glow: 0, mirror: 0 }],
    ['rubber',  { gloss: 0.18, sharp: 0.40, fuzz: 0.05, grain: 0.18, which: 3, warm: 0.25, glow: 0, mirror: 0 }],
    ['eye',     { gloss: 0.06, sharp: 0.98, fuzz: 0.00, grain: 0.00, which: 3, warm: 0.20, glow: 0, mirror: 0.08 }],
  ];

  // Where the bones bring a corner (wp, in the world) and its normal (N).
  var BONES = [
    '  int a = int(skin.x) * 3, b = int(skin.y) * 3;',
    '  float w = skin.z / 255.0;',
    '  vec4 a0 = uBones[a], a1 = uBones[a + 1], a2 = uBones[a + 2], b0 = uBones[b], b1 = uBones[b + 1], b2 = uBones[b + 2];',
    // Two bones pull a bent joint thin: it swells again by how far they are turned from each other.
    '  float bend = 1.0 - 0.3333 * (dot(a0.xyz, b0.xyz) + dot(a1.xyz, b1.xyz) + dot(a2.xyz, b2.xyz));',
    '  vec3 p0 = position.xyz + normal * clamp(bend, 0.0, 1.0) * w * (1.0 - w) * 0.11;',
    '  a0 = mix(b0, a0, w); a1 = mix(b1, a1, w); a2 = mix(b2, a2, w);',
    '  vec4 p = vec4(p0, 1.0);',
    '  vec4 wp = modelMatrix * vec4(dot(a0, p), dot(a1, p), dot(a2, p), 1.0);',
    '  mat3 M = mat3(modelMatrix);',
    '  vec3 N = M * vec3(dot(a0.xyz, normal), dot(a1.xyz, normal), dot(a2.xyz, normal));',
  ].join('\n');

  var VERT = [
    'attribute vec4 tint; attribute vec4 skin; attribute vec4 matA; attribute vec4 matB;',
    'uniform vec4 uBones[' + MAX_BONES * 3 + ']; uniform highp vec3 uSun;',
    'varying mediump vec4 vTint; varying mediump vec3 vN; varying vec3 vV; varying vec3 vAt; varying mediump vec3 vRest; varying mediump vec3 vSun; varying mediump vec4 vA; varying mediump vec4 vB;',
    '#include <fog_pars_vertex>',
    'void main() {',
    BONES,
    '  vN = N;',
    // The sun as the skin sees it, before the bones moved it: relief from the picture then costs one dot product.
    '  vec3 sun = uSun * M;',
    '  vSun = a0.xyz * sun.x + a1.xyz * sun.y + a2.xyz * sun.z;',
    '  vV = cameraPosition - wp.xyz;',
    '  vAt = position.xyz; vRest = normal; vA = matA; vB = matB;',
    '  vTint = tint;',
    '  if (matB.w < 0.5) vTint.rgb = pow(tint.rgb, vec3(2.2));',
    '  vec4 mvPosition = viewMatrix * wp;',
    '  gl_Position = projectionMatrix * mvPosition;',
    '  #include <fog_vertex>',
    '}',
  ].join('\n');

  var EYE = [
    // The eye: e runs from -1 to 1 over what can be seen of it, q from the middle of the iris. Sets the colour;
    // returns how much of it is eye, not lid. streak: the threads of the iris, from the same one read of the picture.
    'float eye(inout vec3 tint, vec2 e, vec2 q, float side, float streak) {',
    '  float aa = clamp(fwidth(e.y) * 1.2, 0.004, 0.5), out1 = e.x * side, R = uEye.x;',
    '  float r = length(q), iris = 1.0 - smoothstep(R - aa, R + aa, r);',
    '  float pr = uEye.y * uLook.z, slit = length(q * vec2(uEye.z, 1.0));',
    '  float ball = dot(e, e);',
    '  vec3 white = mix(vec3(0.95, 0.96, 1.0), vec3(0.52, 0.53, 0.78), smoothstep(0.25, 1.3, ball) * 0.85);',
    '  float k = clamp(0.5 - q.y / R * 0.62, 0.0, 1.0), out2 = r / R;',                        // light gathers low in the iris
    '  vec3 c = mix(uIris * 0.40, uIris * 1.60 + 0.06, k * k) * (1.0 + streak * 1.5 * out2) * mix(1.0, 0.30, smoothstep(0.76, 1.0, out2));',
    '  c += uIris * 0.55 * smoothstep(pr + 0.16, pr, slit) * k;',                               // a lighter ring round the pupil
    '  c = mix(c, vec3(0.012, 0.010, 0.022), 1.0 - smoothstep(pr - aa, pr + aa, slit));',
    '  c = mix(white, c, iris);',
    '  vec2 g = q / R;',
    '  float g1 = smoothstep(0.27 + aa * 2.0, 0.27 - aa, length(g - vec2(-0.30, 0.42))), g2 = smoothstep(0.13 + aa * 2.0, 0.13 - aa, length(g - vec2(0.34, -0.40)));',
    '  c = mix(c, vec3(1.0), max(g1, g2 * 0.7));',
    '  float arch = 1.0 - 0.30 * e.x * e.x;',
    '  float top = uLid.x * arch + uLid.z * out1, low = uLid.y * arch + uLid.w * out1;',
    '  float lid = max(smoothstep(-aa, aa, e.y - top), smoothstep(-aa, aa, low - e.y));',
    '  c *= mix(0.40, 1.0, smoothstep(0.02, 0.38, top - e.y));',                               // the lid's shadow on the eye
    '  c += 0.30 * smoothstep(0.075, 0.03, abs(e.y - max(low, -0.93 * arch) - 0.05));',        // the wet line along the lower lid
    '  float lash = 1.0 - smoothstep(0.045, 0.045 + aa * 2.0, abs(e.y - top - 0.03));',
    '  vec3 skin = uLidColor * (0.94 + 0.12 * e.y);',
    '  tint = mix(c, mix(skin, min(uLidColor * 0.14, vec3(0.035)), lash), lid);',
    '  return 1.0 - lid;',
    '}',
  ].join('\n');

  // Half precision is enough for colours and twice as quick on a TV; places and the shine need more.
  var FRAG = [
    'precision mediump float; precision mediump sampler2DArray;',
    'uniform highp vec3 uSun; uniform vec3 uRim; uniform float uFlash; uniform sampler2DArray uGrain;',
    'uniform vec4 uLook; uniform vec4 uLid; uniform vec4 uEye; uniform vec3 uIris; uniform vec3 uLidColor;',
    'varying mediump vec4 vTint; varying mediump vec3 vN; varying highp vec3 vV; varying highp vec3 vAt; varying mediump vec3 vRest; varying mediump vec3 vSun; varying mediump vec4 vA; varying mediump vec4 vB;',
    '#include <fog_pars_fragment>',
    EYE,
    'void main() {',
    '  highp vec3 hn = normalize(vN), hv = normalize(vV);',
    '  vec3 n = hn, v = hv, tint = vTint.rgb;',
    // The picture is laid on from the side the skin faces: strands run down the body.
    '  vec3 m = abs(vRest);',
    '  highp vec2 uv = vAt.xy; vec2 sun = vSun.xy;',
    '  if (m.y > 0.8) { uv = vAt.xz; sun = vSun.xz; } else if (m.x > m.z) { uv = vAt.zy; sun = vSun.zy; }',
    '  bool lens = vB.w > 0.5; vec2 e = vec2(0.0), q = vec2(1.0); float side = tint.b * 2.0 - 1.0;',
    '  if (lens) { e = (tint.rg * 255.0 - 128.0) / 100.0; q = e - uLook.xy + vec2(uLook.w * side, 0.0); q.x *= uEye.w; uv = q * inversesqrt(dot(q, q) + 0.0001) * 0.14; }',
    '  vec4 pic = texture(uGrain, vec3(uv * 2.2, vB.x * 6.375)) - 0.5;',
    '  float isEye = 0.0, wet = vA.x;',
    '  if (lens) { isEye = eye(tint, e, q, side, pic.r); wet *= isEye; }',
    // Where the side changes the picture fades: no seam.
    '  float depth = vA.w * clamp(min(abs(m.y - 0.8), m.y > 0.8 ? 1.0 : abs(m.x - m.z)) * 9.0, 0.0, 1.0);',
    '  float grain = pic.r * depth, bump = dot(pic.gb, sun) * depth;',
    // Skin that looks away from the eye and is seen all the same lies in a fold (a bent hip): no light in its edge there.
    '  float ao = vTint.a, facing = dot(n, v), nv = max(facing, 0.0), edge = (1.0 - nv) * clamp(1.0 + facing * 5.0, 0.0, 1.0), edge2 = edge * edge;',
    '  float d = dot(n, vec3(uSun)) + bump * 0.55 - (1.0 - ao) * 0.35;',
    '  float a = smoothstep(-0.16, 0.26, d), lit = a * 0.66 + smoothstep(0.36, 0.78, d) * 0.22;',
    '  vec3 light = mix(vec3(0.33, 0.31, 0.60), vec3(1.02, 0.97, 0.88), lit);',
    '  light += vec3(0.10, 0.12, 0.21) * (n.y * 0.5 + 0.5);',
    '  light += vec3(0.13, 0.07, 0.10) * max(-n.y, 0.0);',
    '  light *= mix(vec3(0.34, 0.27, 0.48), vec3(1.0), ao);',
    '  light += vec3(0.30, 0.10, 0.03) * (vB.y * a * (1.0 - a) * 2.4);',                        // blood under the skin where light turns
    '  light = mix(light, max(light, vec3(0.62, 0.62, 0.80)), isEye);',
    '  vec3 c = tint * light * (1.0 + grain * 0.42 + pic.a * depth * 0.20);',
    // Light caught in the tips of the fur, more of it when the sun is behind.
    '  c += (tint * 0.60 + 0.09) * (vA.z * edge2 * (0.30 + 0.60 * lit + 0.55 * max(-dot(v, vec3(uSun)), 0.0)) * (1.0 + grain * 1.4) * ao);',
    '  highp float nh = max(dot(hn, normalize(uSun + hv)) + bump * 0.10, 0.0), s = mix(0.72, 0.995, vA.y);',
    '  float shine = smoothstep(s - (1.0 - s) * 0.9, s + (1.0 - s) * 0.5, nh);',
    '  float broad = nh * nh; broad *= broad;',
    '  shine += 0.30 * vA.x * broad * broad;',
    // A sky to mirror: a dark ground, a bright horizon, night above with a row of lamps.
    '  if (vB.z > 0.03) {',
    '  float up = 2.0 * nv * n.y - v.y + bump * 0.5;',
    '  vec3 sky = mix(vec3(0.09, 0.07, 0.17), mix(vec3(0.78, 0.84, 1.0), vec3(0.26, 0.30, 0.56), smoothstep(0.02, 0.62, up)), smoothstep(-0.16, 0.06, up));',
    '  sky += 0.55 * smoothstep(0.10, 0.04, abs(up - 0.70));',
    '  c = mix(c, sky * mix(vec3(0.9), tint * 1.7, vB.z), vB.z * (0.35 + 0.65 * edge2) * (0.45 + 0.55 * ao));',
    '  }',
    '  c += vec3(0.95, 0.93, 0.88) * (wet * shine * (0.35 + 0.65 * lit) * (0.5 + 0.5 * ao));',
    '  float rim = smoothstep(0.54, 0.92, edge + grain * 0.30) * (0.30 + 0.70 * smoothstep(-0.4, 0.6, n.y)) * mix(0.35, 1.0, ao);',
    '  c += uRim * (rim * 0.74 * (1.0 - isEye * 0.7));',
    '  c = mix(c, tint * (1.62 - 0.55 * edge) + 0.05 * nv, step(0.995, vB.z)) + vec3(uFlash);',
    '  gl_FragColor = vec4(c, 1.0);',
    '  #include <fog_fragment>',
    '  #include <colorspace_fragment>',
    '}',
  ].join('\n');

  // The same skin for a TV, where the pixels cost and the corners do not (measured: with the shader above, characters took
  // 5 to 8 frames a second in Tennis, Ping Pong and Racing). Light, rim, fur light and mirror are worked out per corner and handed
  // over as two colours: what the skin's own colour is multiplied by (vMul) and what is added (vAdd). Per pixel are
  // left the relief, the edge of the shine and the eyes. Change the look in both.
  var VERT_TV = [
    'attribute vec4 tint; attribute vec4 skin; attribute vec4 matA; attribute vec4 matB;',
    'uniform vec4 uBones[' + MAX_BONES * 3 + ']; uniform highp vec3 uSun; uniform mediump vec3 uRim; uniform mediump float uFlash;',
    'varying mediump vec4 vTint; varying mediump vec3 vMul; varying mediump vec3 vAdd; varying highp vec3 vPic; varying mediump vec2 vSun; varying mediump vec4 vShine;',
    '#ifdef SEES',
    'varying highp vec3 vV;',
    '#endif',
    '#include <fog_pars_vertex>',
    'void main() {',
    BONES,
    '  vec3 n = normalize(N), away = cameraPosition - wp.xyz, v = normalize(away), sun = uSun * M, m = abs(normal);',
    '#ifdef SEES',
    '  vV = away;',
    '#endif',
    '  sun = a0.xyz * sun.x + a1.xyz * sun.y + a2.xyz * sun.z;',
    '  bool lens = matB.w > 0.5, lamp = matB.z > 0.995;',
    '  vec3 own = lens ? tint.rgb : pow(tint.rgb, vec3(2.2));',
    '  vec2 uv = position.xy; vSun = sun.xy;',
    '  if (m.y > 0.8) { uv = position.xz; vSun = sun.xz; } else if (m.x > m.z) { uv = position.zy; vSun = sun.zy; }',
    '  vPic = vec3(uv * 2.2, matB.x * 6.375);',
    '  float depth = matA.w * clamp(min(abs(m.y - 0.8), m.y > 0.8 ? 1.0 : abs(m.x - m.z)) * 9.0, 0.0, 1.0);',
    '  float ao = tint.a, facing = dot(n, v), nv = max(facing, 0.0), edge = (1.0 - nv) * clamp(1.0 + facing * 5.0, 0.0, 1.0), edge2 = edge * edge;',
    '  float d = dot(n, uSun) - (1.0 - ao) * 0.35, turned = smoothstep(-0.16, 0.26, d), lit = turned * 0.66 + smoothstep(0.36, 0.78, d) * 0.22;',
    '  vec3 light = mix(vec3(0.33, 0.31, 0.60), vec3(1.02, 0.97, 0.88), lit) + vec3(0.10, 0.12, 0.21) * (n.y * 0.5 + 0.5) + vec3(0.13, 0.07, 0.10) * max(-n.y, 0.0);',
    '  light = light * mix(vec3(0.34, 0.27, 0.48), vec3(1.0), ao) + vec3(0.30, 0.10, 0.03) * (matB.y * turned * (1.0 - turned) * 2.4);',
    '  float fuzz = matA.z * edge2 * (0.30 + 0.60 * lit + 0.55 * max(-dot(v, uSun), 0.0)) * ao;',
    '  vec3 mul = light + 0.60 * fuzz, add = vec3(0.09 * fuzz);',
    '  if (matB.z > 0.03) {',
    '    float up = 2.0 * nv * n.y - v.y, k = matB.z * (0.35 + 0.65 * edge2) * (0.45 + 0.55 * ao);',
    '    vec3 sky = mix(vec3(0.09, 0.07, 0.17), mix(vec3(0.78, 0.84, 1.0), vec3(0.26, 0.30, 0.56), smoothstep(0.02, 0.62, up)), smoothstep(-0.16, 0.06, up));',
    '    mul = mul * (1.0 - k) + sky * (1.7 * matB.z * k); add = add * (1.0 - k) + sky * (0.9 * (1.0 - matB.z) * k);',
    '  }',
    '  float rim = smoothstep(0.54, 0.92, edge) * (0.30 + 0.70 * smoothstep(-0.4, 0.6, n.y)) * mix(0.35, 1.0, ao);',
    '  add += uRim * (rim * 0.74 * (lens ? 0.3 : 1.0));',
    '  if (lamp) { mul = vec3(1.62 - 0.55 * edge); add = vec3(0.05 * nv); }',
    '  vMul = mul; vAdd = add + vec3(uFlash); vTint = vec4(own, lamp ? 0.0 : depth);',
    // The shine: how near this corner is to it, 0..1 from its edge to its middle; how bright; is this an eye, and which.
    '  float s = mix(0.72, 0.995, matA.y), low = s - (1.0 - s) * 0.9;',
    '  vShine = vec4((dot(n, normalize(uSun + v)) - low) / (1.4 * (1.0 - s)), lamp ? 0.0 : matA.x * (0.35 + 0.65 * lit) * (0.5 + 0.5 * ao), matB.w, 0.1 / (1.4 * (1.0 - s)));',
    '  vec4 mvPosition = viewMatrix * wp;',
    '  gl_Position = projectionMatrix * mvPosition;',
    '  #include <fog_vertex>',
    '}',
  ].join('\n');

  var FRAG_TV = [
    'precision mediump float; precision mediump sampler2DArray;',
    'uniform sampler2DArray uGrain; uniform vec4 uLook; uniform vec4 uLid; uniform vec4 uEye; uniform vec3 uIris; uniform vec3 uLidColor;',
    'varying mediump vec4 vTint; varying mediump vec3 vMul; varying mediump vec3 vAdd; varying highp vec3 vPic; varying mediump vec2 vSun; varying mediump vec4 vShine;',
    '#ifdef SEES',
    'varying highp vec3 vV;',
    '#endif',
    '#include <fog_pars_fragment>',
    EYE,
    'void main() {',
    '  vec4 pic = texture(uGrain, vPic) - 0.5;',
    '  float bump = dot(pic.gb, vSun) * vTint.a, wet = vShine.y;',
    '  vec3 tint = vTint.rgb, mul = vMul;',
    '  if (vShine.z > 0.5) {',
    '    float side = tint.b * 2.0 - 1.0; vec2 e = (tint.rg * 255.0 - 128.0) / 100.0, q = e - uLook.xy + vec2(uLook.w * side, 0.0); q.x *= uEye.w;',
    '    float isEye = eye(tint, e, q, side, 0.0);',
    '    mul = mix(mul, max(mul, vec3(0.62, 0.62, 0.80)), isEye); wet *= isEye;',
    '  }',
    '  vec3 c = tint * mul * (1.0 + (pic.r * 0.42 + pic.a * 0.20) * vTint.a + bump * 0.8) + vAdd;',
    '  float k = clamp(vShine.x + bump * vShine.w, 0.0, 1.0);',
    '  c += vec3(0.95, 0.93, 0.88) * (wet * k * k * (3.0 - 2.0 * k));',
    '  gl_FragColor = vec4(c, 1.0);',
    '  #include <fog_fragment>',
    '  #include <colorspace_fragment>',
    '}',
  ].join('\n');

  /**
   * A game's own lines: { vertex: { declare, main }, fragment: { declare, main }, uniforms }. main runs first. There: uBones,
   * skin.w (free, 0..255) in the corner; vV (camera minus the place in the world, highp) and gl_FragCoord in the pixel.
   */
  function extend(source, lines) {
    return lines ? source.replace('void main() {', function () { return (lines.declare || '') + '\nvoid main() {\n' + (lines.main || ''); }) : source;
  }

  function hash(x, y, s) {
    var h = Math.imul(x + s * 131, 374761393) + Math.imul(y + s * 17, 668265263);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  /** Soft noise that repeats: nx by ny bumps over the picture. */
  function noise(u, v, nx, ny, s) {
    var x = u * nx, y = v * ny, i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j;
    a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b);
    var h = function (p, q) { return hash((p % nx + nx) % nx, (q % ny + ny) % ny, s); };
    return (h(i, j) * (1 - a) + h(i + 1, j) * a) * (1 - b) + (h(i, j + 1) * (1 - a) + h(i + 1, j + 1) * a) * b;
  }

  // One layer per surface. Each says how high it is at u, v (0..1, it repeats).
  var LAYERS = [
    function (u, v) {                                        // strands of fur, in locks
      var lean = (noise(u, v, 4, 3, 1) - 0.5) * 0.10;
      return 0.5 + (noise(u + lean + 1, v, 44, 7, 2) - 0.5) * 1.0 + (noise(u + lean + 1, v, 15, 5, 4) - 0.5) * 0.85;
    },
    function (u, v) {                                        // feathers like roof tiles, with a shaft
      var row = v * 10 + (noise(u, v, 7, 7, 12) - 0.5) * 0.9, r = Math.floor(row), x = u * 12 + (((r % 2) + 2) % 2) * 0.5 + (noise(u, v, 6, 6, 13) - 0.5) * 0.7, cx = x - Math.floor(x) - 0.5, cy = row - r, round = 1 - Math.hypot(cx * 1.9, (1 - cy) * 0.9);
      return 0.5 + (Math.max(0, Math.min(1, round * 1.5)) - 0.55) * (0.15 + 0.75 * noise(u, v, 4, 4, 14)) + 0.5 * (noise(u, v, 40, 10, 5) - 0.5);
    },
    function (u, v) {                                        // knitted stitches
      var x = u * 24, col = x - Math.floor(x), up = v * 24 + Math.abs(col - 0.5) * 1.1, st = up - Math.floor(up);
      return 0.14 + 0.76 * Math.min(1, Math.sin(PI * st) * 0.85 + 0.15) * Math.min(1, Math.sin(PI * col) * 1.6);
    },
    function (u, v) { return 0.5 + (noise(u, v, 11, 11, 6) - 0.5) * 0.7 + (noise(u, v, 26, 26, 7) - 0.5) * 0.6; },              // soft bumps
    function (u, v) {                                        // woven cloth: over and under
      var x = u * 20, y = v * 20, i = Math.floor(x), j = Math.floor(y), over = (i + j) % 2;
      return 0.25 + 0.5 * Math.sin(PI * (over ? x - i : y - j)) + 0.12 * (noise(u, v, 9, 9, 8) - 0.5);
    },
    function (u, v) { return 0.5 + (noise(u, v, 3, 34, 9) - 0.5) * 0.55 + (noise(u, v, 5, 60, 10) - 0.5) * 0.35 + (noise(u, v, 6, 6, 11) - 0.5) * 0.3; },       // rings of growth, brushed metal
  ];

  // Per layer r: height, g and b: which way it slopes, a: lighter and darker places. Painted in strips of a few
  // rows, so that prepare() can do it in the lobby without a stutter; what is left when the first figure is made is done then.
  var N = 128, ROWS = 4, STRIPS = N / ROWS, data = null, high = null, strip = 0, waits = false, ALL = LAYERS.length * 2 * STRIPS;
  function paintStrip() {
    if (!data) { data = new Uint8Array(N * N * 4 * LAYERS.length); high = new Float32Array(N * N); }
    var l = Math.floor(strip / (2 * STRIPS)), part = strip % (2 * STRIPS), from = part % STRIPS * ROWS, y, x, o = (l * N + from) * N * 4;
    strip++;
    if (part < STRIPS) { for (y = from; y < from + ROWS; y++) for (x = 0; x < N; x++) high[y * N + x] = LAYERS[l](x / N, y / N); return; }
    for (y = from; y < from + ROWS; y++) for (x = 0; x < N; x++, o += 4) {
        var right = high[y * N + (x + 1) % N], left = high[y * N + (x + N - 1) % N], above = high[(y + 1) % N * N + x], below = high[(y + N - 1) % N * N + x];
        data[o] = 255 * clamp01(high[y * N + x]);
        data[o + 1] = 255 * clamp01(0.5 + (left - right) * 0.8);
        data[o + 2] = 255 * clamp01(0.5 + (below - above) * 0.8);
        data[o + 3] = 255 * noise(x / N, y / N, 3, 3, 20 + l);
    }
  }
  /** Paints the picture ahead of time, a little whenever the page has nothing to do. */
  function prepare() {
    if (waits || strip >= ALL) return;
    waits = true;
    var idle = typeof requestIdleCallback === 'function';
    (idle ? requestIdleCallback : setTimeout)(function (time) {
      waits = false;
      do { if (strip < ALL) paintStrip(); } while (idle && strip < ALL && time.timeRemaining() > 4);
      prepare();
    }, idle ? { timeout: 200 } : 16);
  }
  function grainPicture(THREE) {
    while (strip < ALL) paintStrip();
    var tex = new THREE.DataArrayTexture(data, N, N, LAYERS.length);
    tex.format = THREE.RGBAFormat;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.needsUpdate = true;
    return tex;
  }

  // One picture for every character on the page. When the last material of a game goes, the chip's copy goes too
  // (and with it three's hold on the old renderer); the next game uploads it again.
  var grain = null, users = 0;

  function material(THREE, o) {
    if (!grain) grain = grainPicture(THREE);
    o = o || {};
    var more = o.more || {}, tv = SH.stage3d && SH.stage3d.lowPower, defines = tv ? { LITE: 1 } : {};
    if (more.fragment && /\bvV\b/.test(more.fragment.main)) defines.SEES = 1;
    var m = new THREE.ShaderMaterial({
      vertexShader: extend(tv ? VERT_TV : VERT, more.vertex), fragmentShader: extend(tv ? FRAG_TV : FRAG, more.fragment), fog: true, defines: defines,
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
        uSun: { value: new THREE.Vector3(0.62, 0.7, 0.35).normalize() },
        uRim: { value: new THREE.Color(o.rim || '#9ccfff') },
        uFlash: { value: 0 },
        uLook: { value: new THREE.Vector4(0, 0, 1, 0.1) },     // where the iris is; how wide the pupil; how far both eyes turn to the nose
        uLid: { value: new THREE.Vector4(1.4, -1.4, 0, 0) },   // upper and lower lid, and how they slant outwards
        uEye: { value: new THREE.Vector4(0.56, 0.3, 1, 1) },   // iris, pupil, slit, how wide the eye is for its height
        uIris: { value: new THREE.Color(o.iris || '#3b2412') },
        uLidColor: { value: new THREE.Color(o.lid || '#888888') },
      }]),
    });
    m.uniforms.uBones = { value: o.bones || new Float32Array(MAX_BONES * 12) };
    m.uniforms.uGrain = { value: grain };
    Object.assign(m.uniforms, more.uniforms);
    users += 1;
    m.addEventListener('dispose', function gone() { m.removeEventListener('dispose', gone); users -= 1; if (users <= 0) { users = 0; grain.dispose(); } });
    return m;
  }

  /** matA and matB (bytes) for a list of kinds, one per corner. */
  function kinds(list) {
    var A = new Uint8Array(list.length * 4), B = new Uint8Array(list.length * 4);
    var table = KINDS.map(function (k) {
      var p = k[1], b = function (v) { return Math.round(255 * v); };
      return [b(p.gloss), b(p.sharp), b(p.fuzz), b(p.grain), Math.round(p.which * 40), b(p.warm), p.glow ? 255 : Math.min(250, b(p.mirror)), k[0] === 'eye' ? 255 : 0];
    });
    for (var i = 0; i < list.length; i++) {
      var t = table[list[i]] || table[0];
      for (var c = 0; c < 4; c++) { A[i * 4 + c] = t[c]; B[i * 4 + c] = t[4 + c]; }
    }
    return { matA: A, matB: B };
  }

  if (typeof SH !== 'undefined') SH.characterSkin = { material: material, prepare: prepare, kinds: kinds, KINDS: KINDS, MAX_BONES: MAX_BONES };
})();
