// The look shared by the immersive TV games (Tennis, Runner): one toon shader, characters baked
// into a few moving parts, and how those characters move.
//
// SH.toon.material(THREE)            soft two-step light, coloured rim, painted glow; colours per vertex
// SH.toon.bake(THREE, rig)           a rig from avatar-3d.js (about 40 meshes) as 6-7 moving parts
// SH.toon.merge(THREE, root)         every opaque mesh under root as one mesh
// SH.toon.lightOnce(THREE, geo)      the same light worked out once, for scenery that never moves
// SH.toon.animate(body, pose)        run, ready, win, lose and blink
// SH.toon.textSign(THREE, max)       changing text in the world without uploading a texture
//
// Built for an Android TV chip: no post-processing, no shadow maps, no per-frame allocation.
(function () {
  'use strict';

  var VERT = [
    'attribute vec3 tint;',
    'attribute float glow;',
    'varying vec3 vTint; varying vec3 vN; varying vec3 vV; varying float vGlow;',
    '#include <fog_pars_vertex>',
    'void main() {',
    '  vTint = tint; vGlow = glow;',
    '  vec4 wp = modelMatrix * vec4(position, 1.0);',
    '  vN = mat3(modelMatrix) * normal;',
    '  vV = cameraPosition - wp.xyz;',
    '  vec4 mvPosition = viewMatrix * wp;',
    '  gl_Position = projectionMatrix * mvPosition;',
    '  #include <fog_vertex>',
    '}',
  ].join('\n');

  var FRAG = [
    'uniform vec3 uSun; uniform vec3 uRim; uniform float uFlash;',
    'varying vec3 vTint; varying vec3 vN; varying vec3 vV; varying float vGlow;',
    '#include <fog_pars_fragment>',
    'void main() {',
    '  vec3 n = normalize(vN); vec3 v = normalize(vV);',
    '  float d = dot(n, uSun);',
    '  float lit = smoothstep(-0.12, 0.16, d) * 0.62 + smoothstep(0.42, 0.72, d) * 0.22;',
    // Shade is violet-blue, never black: it is a night game under floodlights.
    '  vec3 light = mix(vec3(0.34, 0.33, 0.62), vec3(1.0, 0.97, 0.9), lit) + vec3(0.1, 0.12, 0.2) * (n.y * 0.5 + 0.5);',
    '  float rim = 1.0 - max(dot(n, v), 0.0);',
    '  rim = smoothstep(0.62, 0.9, rim) * (0.35 + 0.65 * smoothstep(-0.4, 0.6, n.y));',
    '  float spec = smoothstep(0.955, 0.985, dot(n, normalize(uSun + v)));',
    '  vec3 c = vTint * light + uRim * rim * 0.75 + vec3(0.13) * spec;',
    '  c = mix(c, vTint * 1.35, vGlow) + vec3(uFlash);',
    '  gl_FragColor = vec4(c, 1.0);',
    '  #include <fog_fragment>',
    '  #include <colorspace_fragment>',
    '}',
  ].join('\n');

  function material(THREE, opts) {
    var o = opts || {};
    return new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      fog: true,
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
        uSun: { value: new THREE.Vector3(0.62, 0.7, 0.35).normalize() },
        uRim: { value: new THREE.Color(o.rim || '#9ccfff') },
        uFlash: { value: 0 },
      }]),
    });
  }

  function shown(o, root) {
    for (var x = o; x && x !== root.parent; x = x.parent) if (!x.visible) return false;
    return true;
  }

  function firstMaterial(mesh) { return Array.isArray(mesh.material) ? mesh.material[0] : mesh.material; }

  // Textured and see-through meshes keep their own material; everything else is painted per vertex.
  function paintable(mesh) {
    var m = firstMaterial(mesh);
    return !!m && !m.map && !m.transparent && !!m.color;
  }

  /** One geometry from many meshes, in the space given by `toLocal`. Colour and glow go per vertex. */
  function mergeMeshes(THREE, meshes, toLocal) {
    var nv = 0, ni = 0;
    meshes.forEach(function (mesh) {
      var g = mesh.geometry, n = g.attributes.position.count;
      var twice = firstMaterial(mesh).side === THREE.DoubleSide ? 2 : 1;
      nv += n * twice;
      ni += (g.index ? g.index.count : n) * twice;
    });
    var pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), tint = new Float32Array(nv * 3), glow = new Float32Array(nv);
    var idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
    var v = 0, k = 0;
    var m4 = new THREE.Matrix4(), nm = new THREE.Matrix3(), p = new THREE.Vector3(), q = new THREE.Vector3();
    meshes.forEach(function (mesh) {
      var g = mesh.geometry, mat = firstMaterial(mesh);
      if (!g.attributes.normal) g.computeVertexNormals();
      m4.multiplyMatrices(toLocal, mesh.matrixWorld);
      nm.getNormalMatrix(m4);
      var mirrored = m4.determinant() < 0;
      var col = mat.color, lamp = mat.isMeshBasicMaterial ? 1 : 0;
      if (mat.emissive && mat.emissive.r + mat.emissive.g + mat.emissive.b > 0.25) { lamp = 1; col = mat.emissive; }
      for (var pass = 0; pass < (mat.side === THREE.DoubleSide ? 2 : 1); pass++) {
        var n = g.attributes.position.count, base = v, flip = mirrored !== (pass === 1);
        for (var i = 0; i < n; i++, v++) {
          p.fromBufferAttribute(g.attributes.position, i).applyMatrix4(m4);
          q.fromBufferAttribute(g.attributes.normal, i).applyMatrix3(nm).normalize();
          if (pass) q.negate();
          pos[v * 3] = p.x; pos[v * 3 + 1] = p.y; pos[v * 3 + 2] = p.z;
          nor[v * 3] = q.x; nor[v * 3 + 1] = q.y; nor[v * 3 + 2] = q.z;
          tint[v * 3] = col.r; tint[v * 3 + 1] = col.g; tint[v * 3 + 2] = col.b;
          glow[v] = lamp;
        }
        var count = g.index ? g.index.count : n;
        for (var t = 0; t + 2 < count; t += 3) {
          var a = g.index ? g.index.getX(t) : t, b = g.index ? g.index.getX(t + 1) : t + 1, c = g.index ? g.index.getX(t + 2) : t + 2;
          idx[k++] = base + a;
          idx[k++] = base + (flip ? c : b);
          idx[k++] = base + (flip ? b : c);
        }
      }
    });
    var out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    out.setAttribute('tint', new THREE.BufferAttribute(tint, 3));
    out.setAttribute('glow', new THREE.BufferAttribute(glow, 1));
    out.setIndex(new THREE.BufferAttribute(idx, 1));
    return out;
  }

  /** Merge every shown opaque mesh under root into one; see-through ones move along unchanged. */
  function merge(THREE, root, mat) {
    root.updateMatrixWorld(true);
    var inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
    var solid = [], rest = [];
    root.traverse(function (o) { if (o.isMesh && shown(o, root)) (paintable(o) ? solid : rest).push(o); });
    var out = new THREE.Group();
    if (solid.length) out.add(new THREE.Mesh(mergeMeshes(THREE, solid, inv), mat));
    rest.forEach(function (o) { out.add(looseCopy(THREE, o, inv)); });
    return out;
  }

  /** For things that never move: put the toon light into the vertex colours (sRGB), for a plain material. */
  function lightOnce(THREE, geometry) {
    var tint = geometry.attributes.tint, nor = geometry.attributes.normal, glow = geometry.attributes.glow;
    var sun = new THREE.Vector3(0.62, 0.7, 0.35).normalize(), n = new THREE.Vector3(), c = new THREE.Color();
    var step = THREE.MathUtils.smoothstep, mix = THREE.MathUtils.lerp;
    for (var i = 0; i < tint.count; i++) {
      n.fromBufferAttribute(nor, i);
      c.fromBufferAttribute(tint, i);
      var d = n.dot(sun), lit = step(d, -0.12, 0.16) * 0.62 + step(d, 0.42, 0.72) * 0.22, up = n.y * 0.5 + 0.5;
      if (glow.getX(i) > 0.5) c.multiplyScalar(1.35);
      else {
        c.r *= mix(0.34, 1, lit) + 0.1 * up;
        c.g *= mix(0.33, 0.97, lit) + 0.12 * up;
        c.b *= mix(0.62, 0.9, lit) + 0.2 * up;
      }
      c.convertLinearToSRGB();
      tint.setXYZ(i, c.r, c.g, c.b);
    }
    tint.needsUpdate = true;
  }

  function looseCopy(THREE, mesh, toLocal) {
    var copy = new THREE.Mesh(mesh.geometry, mesh.material);
    copy.matrixAutoUpdate = false;
    copy.matrix.multiplyMatrices(toLocal, mesh.matrixWorld);
    return copy;
  }

  /**
   * A character as few moving parts: torso (with head, eyes and arms on it) and two legs.
   * Arms and legs turn at the shoulder and hip, whatever the original part's centre was.
   */
  function bake(THREE, rig, opts) {
    var src = rig.group;
    var mat = (opts && opts.material) || material(THREE, { rim: rig.meta && rig.meta.rim });
    src.updateMatrixWorld(true);
    var inv = new THREE.Matrix4().copy(src.matrixWorld).invert();
    var names = ['head', 'legL', 'legR', 'armL', 'armR'];
    // opts.joints: knees, feet and elbows stay parts of their own (six more draws), where the rig has them.
    var bends = opts && opts.joints && rig.joints ? { kneeL: 'legL', kneeR: 'legR', footL: 'kneeL', footR: 'kneeR', elbowL: 'armL', elbowR: 'armR', handR: 'elbowR' } : {};
    Object.keys(bends).forEach(function (n) { if (!rig.joints[n]) delete bends[n]; });
    if (Object.keys(bends).length) { rig = Object.assign({}, rig, rig.joints); names = names.concat(Object.keys(bends)); }
    var buckets = { torso: [], eyes: [] };
    names.forEach(function (n) { buckets[n] = []; });

    src.traverse(function (o) {
      if (!o.isMesh || !shown(o, src)) return;
      if (o.userData.eye) { buckets.eyes.push(o); return; }
      for (var x = o; x && x !== src; x = x.parent) {
        for (var i = 0; i < names.length; i++) if (rig[names[i]] === x) { buckets[names[i]].push(o); return; }
      }
      buckets.torso.push(o);
    });

    var box = new THREE.Box3(), one = new THREE.Box3(), m4 = new THREE.Matrix4();
    function boundsOf(list) {
      box.makeEmpty();
      list.forEach(function (o) {
        if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
        box.union(one.copy(o.geometry.boundingBox).applyMatrix4(m4.multiplyMatrices(inv, o.matrixWorld)));
      });
      return box;
    }
    function pivotOf(name, list) {
      var at = new THREE.Vector3();
      if (name === 'torso' || !list.length) return at;
      if (name === 'eyes') return boundsOf(list).getCenter(at);
      if (name === 'head' || !rig[name].isMesh) return at.setFromMatrixPosition(rig[name].matrixWorld).applyMatrix4(inv);
      var b = boundsOf(list);
      b.getCenter(at);
      at.y = b.max.y - Math.min(0.06, (b.max.y - b.min.y) * 0.25);
      return at;
    }

    var group = new THREE.Group();
    var parts = {}, pivots = {};
    function build(name, parent, parentPivot) {
      var list = buckets[name];
      var pivot = pivots[name] = pivotOf(name, list);
      var g = parts[name] = new THREE.Group();
      g.position.copy(pivot).sub(parentPivot);
      parent.add(g);
      var toPart = new THREE.Matrix4().makeTranslation(-pivot.x, -pivot.y, -pivot.z).multiply(inv);
      var solid = list.filter(paintable);
      if (solid.length) g.add(new THREE.Mesh(mergeMeshes(THREE, solid, toPart), mat));
      list.forEach(function (o) { if (!paintable(o)) g.add(looseCopy(THREE, o, toPart)); });
      return g;
    }
    var zero = new THREE.Vector3();
    build('torso', group, zero);
    build('head', parts.torso, zero);
    build('eyes', parts.head, pivots.head);
    build('armL', parts.torso, zero);
    build('armR', parts.torso, zero);
    build('legL', group, zero);
    build('legR', group, zero);
    Object.keys(bends).forEach(function (n) { build(n, parts[bends[n]], pivots[bends[n]]); });

    return {
      group: group, torso: parts.torso, head: parts.head, eyes: parts.eyes,
      armL: parts.armL, armR: parts.armR, legL: parts.legL, legR: parts.legR,
      kneeL: parts.kneeL, kneeR: parts.kneeR, footL: parts.footL, footR: parts.footR, elbowL: parts.elbowL, elbowR: parts.elbowR, handR: parts.handR,
      material: mat, meta: rig.meta, shoulderY: rig.shoulderY,
      phase: 0, clock: Math.random() * 4, blinkIn: 1 + Math.random() * 3, mix: { run: 0, mood: 0 },
    };
  }

  /**
   * Move a baked character. pose: { dt, side, ahead, mood, twist, lookY, lookX }
   *   side/ahead: speed along the character's own x and z, about -1..1
   *   rate: speed of the steps (1 is normal); air: 0..1, legs tucked and arms up in a jump
   *   mood: 'ready' | 'win' | 'lose' | '' ; twist: turn of the upper body (a swing)
   */
  function animate(b, pose) {
    var dt = pose.dt, mood = pose.mood || '';
    var side = pose.side || 0, ahead = pose.ahead || 0;
    var amount = Math.min(1, Math.abs(side) + Math.abs(ahead));
    var ease = Math.min(1, dt * 12);
    b.clock += dt;
    b.mix.run += (amount - b.mix.run) * ease;
    b.mix.mood += ((mood === 'win' || mood === 'lose' ? 1 : 0) - b.mix.mood) * Math.min(1, dt * 6);
    var run = b.mix.run, party = mood === 'win' ? b.mix.mood : 0, sad = mood === 'lose' ? b.mix.mood : 0;
    b.phase += dt * (9 + 7 * amount) * (run > 0.05 ? pose.rate || 1 : 0);
    var s = Math.sin(b.phase), t = b.clock;

    b.legL.rotation.x = s * 0.95 * ahead * run;
    b.legR.rotation.x = -s * 0.95 * ahead * run;
    b.legL.rotation.z = s * 0.62 * side * run - 0.07;
    b.legR.rotation.z = -s * 0.62 * side * run + 0.07;

    var hop = Math.abs(Math.sin(t * 7)) * 0.42 * party;
    var bounce = Math.abs(s) * 0.09 * run + (mood === 'ready' ? Math.abs(Math.sin(t * 5.2)) * 0.035 : 0);
    var breath = Math.sin(t * 2.4) * 0.012;
    b.group.position.y = hop + bounce;
    // A little squash on landing and stretch in the air reads as weight.
    var stretch = 1 + breath + (hop - 0.16 * party) * 0.16 + (bounce - 0.045 * run) * 0.5;
    b.torso.scale.set(1 / Math.sqrt(stretch), stretch, 1 / Math.sqrt(stretch));
    b.torso.rotation.z += ((-side * 0.2 * run) - b.torso.rotation.z) * ease;
    b.torso.rotation.x += ((0.16 * Math.abs(ahead) * run + (mood === 'ready' ? 0.1 : 0) + 0.26 * sad) - b.torso.rotation.x) * ease;
    b.torso.rotation.y += ((pose.twist || 0) - b.torso.rotation.y) * Math.min(1, dt * 26);

    b.armL.rotation.x = -s * 0.8 * ahead * run - 0.12 * (1 - run);
    b.armR.rotation.x = s * 0.8 * ahead * run - 0.12 * (1 - run);
    b.armL.rotation.z = -0.16 - 0.35 * Math.abs(side) * run - 2.45 * party + Math.sin(t * 14) * 0.2 * party;
    b.armR.rotation.z = 0.16 + 0.35 * Math.abs(side) * run + 2.45 * party - Math.sin(t * 14) * 0.2 * party;

    if (pose.air) {
      var k = pose.air;
      b.legL.rotation.x += (-0.95 - b.legL.rotation.x) * k;
      b.legR.rotation.x += (0.7 - b.legR.rotation.x) * k;
      b.armL.rotation.z -= 1.3 * k;
      b.armR.rotation.z += 1.3 * k;
    }

    b.head.rotation.x += ((pose.lookX || 0) + 0.55 * sad - 0.2 * party - b.head.rotation.x) * ease;
    b.head.rotation.y += ((pose.lookY || 0) - b.torso.rotation.y * 0.6 - b.head.rotation.y) * ease;
    b.head.rotation.z = Math.sin(t * 7) * 0.12 * party;

    b.blinkIn -= dt;
    if (b.blinkIn < -0.13) b.blinkIn = 1.6 + Math.random() * 3.4;
    b.eyes.scale.y = b.blinkIn < 0 ? 0.12 : 1 - 0.35 * sad;
  }

  /** Vertex colours (`tint`, sRGB) straight to the screen: the cheapest way to fill large areas. */
  function paintMaterial(THREE, opts) {
    return new THREE.ShaderMaterial(Object.assign({
      vertexShader: 'attribute vec3 tint; varying mediump vec3 vC; void main(){ vC = tint; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying mediump vec3 vC; void main(){ gl_FragColor = vec4(vC, 1.0); }',
    }, opts || {}));
  }

  /** Shadow and coloured ring under a player, for a flat 3.2 x 3.2 plane; uLift is the height above ground. */
  function groundMark(THREE, color) {
    return new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uSide: { value: new THREE.Color(color) }, uLift: { value: 0 } },
      vertexShader: 'varying vec2 vP; void main(){ vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: [
        'uniform vec3 uSide; uniform float uLift; varying vec2 vP;',
        'void main(){ float r = length(vP), e = max(0.0, 1.0 - dot(vP * vec2(1.0, 1.25), vP * vec2(1.0, 1.25)));',
        'float ring = abs(r - 1.0), aa = fwidth(r), line = 1.0 - smoothstep(0.03, 0.03 + aa * 2.0, ring);',
        'float glow = max(0.0, 1.0 - ring * 2.4); glow *= glow * 0.35;',
        'float sh = e * e * 0.62 / (1.0 + uLift * 1.2), lit = max(line * 0.9, glow);',
        'gl_FragColor = vec4(mix(vec3(0.004, 0.006, 0.03), uSide * 1.2, lit / max(0.001, lit + sh * (1.0 - lit))), lit + sh * (1.0 - lit));',
        '#include <colorspace_fragment>',
        '}',
      ].join('\n'),
    });
  }

  /** Night gradient per vertex, and twinkling stars as points. Colours are linear rgb arrays. */
  function nightSky(THREE, scene, o) {
    var geo = new THREE.SphereGeometry(110, 24, 40, 0, Math.PI * 2, 0, Math.PI * 0.56);
    var at = geo.attributes.position, tint = new Float32Array(at.count * 3), i;
    var low = new THREE.Color().setRGB(o.low[0], o.low[1], o.low[2]), high = new THREE.Color().setRGB(o.high[0], o.high[1], o.high[2]), c = new THREE.Color();
    for (i = 0; i < at.count; i++) {
      var el = at.getY(i) / 110, warm = Math.exp(-Math.max(el, 0) * 17) * 0.55;
      c.copy(low).lerp(high, THREE.MathUtils.smoothstep(el, -0.02, 0.32));
      c.r += o.warm[0] * warm; c.g += o.warm[1] * warm; c.b += o.warm[2] * warm;
      c.convertLinearToSRGB().toArray(tint, i * 3);
    }
    geo.setAttribute('tint', new THREE.BufferAttribute(tint, 3));
    var sky = new THREE.Mesh(geo, paintMaterial(THREE, { side: THREE.BackSide, depthWrite: false }));
    sky.renderOrder = 4.5;
    sky.frustumCulled = false;
    scene.add(sky);

    var N = 420, rand = SH.stage3d.seeded(23), pos = new Float32Array(N * 3), seed = new Float32Array(N), turn = o.turn || 0;
    for (i = 0; i < N; i++) {
      var az = (rand() - 0.5) * 3.8 + turn, e = 0.05 + rand() * 0.5;
      pos.set([-Math.cos(az) * Math.cos(e) * 107, Math.sin(e) * 107, Math.sin(az) * Math.cos(e) * 107], i * 3);
      seed[i] = rand();
    }
    var sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    sg.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
    var stars = new THREE.Points(sg, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uTime: o.time, uPx: o.px },
      vertexShader: 'attribute float seed; uniform float uTime, uPx; varying float vA; void main(){ vA = 0.45 + 0.4 * sin(uTime * 1.7 + seed * 90.0); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_PointSize = uPx * (3.0 + 3.6 * seed * seed); }',
      fragmentShader: 'varying float vA; void main(){ gl_FragColor = vec4(0.9, 0.94, 1.0, vA * smoothstep(0.5, 0.2, length(gl_PointCoord - 0.5))); }',
    }));
    stars.renderOrder = 4.6;
    stars.frustumCulled = false;
    scene.add(stars);
    return sky;
  }

  // --- Text in the world: one atlas painted at the start, then only a few vertices per change.
  var GLYPHS = ' ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!?/+-.,:';
  var COLS = 12, CELL_W = 80, CELL_H = 104;

  function textSign(THREE, max) {
    var S = SH.stage3d;
    var rows = Math.ceil(GLYPHS.length / COLS), w = COLS * CELL_W, h = rows * CELL_H;
    var adv = [];
    var tex = S.canvasTexture(THREE, w, h, function (ctx) {
      ctx.font = '700 78px Fredoka, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      for (var i = 0; i < GLYPHS.length; i++) {
        var x = (i % COLS + 0.5) * CELL_W, y = (Math.floor(i / COLS) + 0.54) * CELL_H;
        // Red is the letter, alpha is letter plus outline.
        ctx.strokeStyle = '#000'; ctx.lineWidth = 13; ctx.strokeText(GLYPHS[i], x, y);
        ctx.fillStyle = '#f00'; ctx.fillText(GLYPHS[i], x, y);
        adv[i] = GLYPHS[i] === ' ' ? 26 : Math.min(CELL_W, ctx.measureText(GLYPHS[i]).width + 5);
      }
    });
    tex.colorSpace = THREE.NoColorSpace;
    var pos = new THREE.BufferAttribute(new Float32Array(max * 12), 3).setUsage(THREE.DynamicDrawUsage);
    var uv = new THREE.BufferAttribute(new Float32Array(max * 8), 2).setUsage(THREE.DynamicDrawUsage);
    var idx = new Uint16Array(max * 6);
    for (var q = 0; q < max; q++) idx.set([q * 4, q * 4 + 1, q * 4 + 2, q * 4 + 2, q * 4 + 1, q * 4 + 3], q * 6);
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', pos);
    geo.setAttribute('uv', uv);
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.setDrawRange(0, 0);
    var mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { map: { value: tex }, uColor: { value: new THREE.Color('#ffffff') }, uAlpha: { value: 1 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform sampler2D map; uniform vec3 uColor; uniform float uAlpha; varying vec2 vUv; void main(){ vec4 t = texture2D(map, vUv);' +
        ' gl_FragColor = vec4(mix(vec3(0.004, 0.008, 0.03), uColor, t.r), t.a * uAlpha);\n#include <colorspace_fragment>\n}',
    });
    mat.map = tex; // stage3d.dispose frees material.map
    var mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    return {
      mesh: mesh,
      width: 0,
      /** Text one unit high, centred on the mesh origin, facing +z. Unknown letters are skipped. */
      set: function (text, color) {
        var str = String(text).toUpperCase(), list = [], total = 0, i;
        for (i = 0; i < str.length && list.length < max; i++) {
          var g = GLYPHS.indexOf(str[i]);
          if (g >= 0) { list.push(g); total += adv[g]; }
        }
        var x = -total / 2;
        for (i = 0; i < list.length; i++) {
          var n = list[i], a = adv[n], c = n % COLS, r = Math.floor(n / COLS);
          var x0 = (x + a / 2 - CELL_W / 2) / CELL_H, x1 = x0 + CELL_W / CELL_H;
          var u0 = c / COLS, u1 = (c + 1) / COLS, v1 = 1 - r / rows, v0 = 1 - (r + 1) / rows;
          pos.setXYZ(i * 4, x0, -0.5, i * 0.001); pos.setXYZ(i * 4 + 1, x1, -0.5, i * 0.001);
          pos.setXYZ(i * 4 + 2, x0, 0.5, i * 0.001); pos.setXYZ(i * 4 + 3, x1, 0.5, i * 0.001);
          uv.setXY(i * 4, u0, v0); uv.setXY(i * 4 + 1, u1, v0); uv.setXY(i * 4 + 2, u0, v1); uv.setXY(i * 4 + 3, u1, v1);
          x += a;
        }
        this.width = total / CELL_H;
        geo.setDrawRange(0, list.length * 6);
        pos.needsUpdate = true;
        uv.needsUpdate = true;
        if (color) mat.uniforms.uColor.value.set(color);
      },
      alpha: function (v) { mat.uniforms.uAlpha.value = v; mesh.visible = v > 0.01; },
    };
  }

  if (typeof SH !== 'undefined') {
    SH.toon = { material: material, bake: bake, merge: merge, lightOnce: lightOnce, animate: animate, textSign: textSign,
      paintMaterial: paintMaterial, groundMark: groundMark, nightSky: nightSky };
  }
})();
