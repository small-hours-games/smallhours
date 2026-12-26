// Small Hours Tennis: the body of a player as ONE mesh with bones, so a figure costs one draw call
// (and one more for the strings). The avatars of SH.avatarRig have stubs for arms and legs, too short to
// swing or to run with: they get new ones here, in their own colours, with elbows, knees and tennis shoes.
// The robots of SH.aiRobotRig keep theirs. Only for who has no sculpted character (player-figure.js).
//
//   const body = buildBody(THREE, { avatar, robot, look, coarse })
//     .mesh, .material   the figure; .material.uniforms.uBones are the bones' matrices in the mesh's own space
//     .loose[bone]       Object3D for see-through parts (or undefined); the caller copies the bone's matrix
//     .bones             the same matrices, one per name in BONES (player-figure.js has them without a picture)
//     .size              where shoulders, hips and joints are, how long the limbs, how thick the body
// The space is the player's own: feet on y = 0, looking at the net (-z), x to the right.
(function () {
  'use strict';

  const BONES = ['torso', 'head', 'eyes', 'upperR', 'foreR', 'upperL', 'foreL', 'thighR', 'shinR', 'footR', 'thighL', 'shinL', 'footL', 'racket'];
  const B = Object.fromEntries(BONES.map((n, i) => [n, i]));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  /** THREE with rounder shapes made of fewer pieces: the robots are built for close-ups in the lobby. */
  function coarser(THREE, k) {
    const less = (n, usual, least) => Math.max(least, Math.round((n ?? usual) * k));
    return {
      ...THREE,
      SphereGeometry: function (r, w, h, ...more) { return new THREE.SphereGeometry(r, less(w, 32, 7), less(h, 16, 5), ...more); },
      CylinderGeometry: function (a, b, h, n, ...more) { return new THREE.CylinderGeometry(a, b, h, less(n, 32, 7), ...more); },
      CapsuleGeometry: function (r, l, c, n) { return new THREE.CapsuleGeometry(r, l, less(c, 4, 2), less(n, 8, 7)); },
      TorusGeometry: function (r, t, a, b, ...more) { return new THREE.TorusGeometry(r, t, less(a, 12, 5), less(b, 48, 10), ...more); },
      ExtrudeGeometry: function (shape, o) { return new THREE.ExtrudeGeometry(shape, { ...o, curveSegments: Math.min(o.curveSegments ?? 12, 3), bevelSegments: Math.min(o.bevelSegments ?? 3, k < 0.5 ? 1 : 2) }); },
    };
  }

  /** The game's toon light, with bones in front of it and a soft hole around a ball that is behind the body: a raster, for a see-through body would show its insides. */
  function boneMaterial(THREE, rim) {
    const mat = SH.toon.material(THREE, { rim });
    mat.vertexShader = mat.vertexShader
      .replace('void main() {', `attribute float bone; uniform mat4 uBones[${BONES.length}]; varying float vTrunk;\nvoid main() {\n  vTrunk = bone < 2.5 ? 1.0 : 0.0;      // the racket and the arms stay whole\n  mat4 bm = uBones[int(bone + 0.5)];`)
      .replace('modelMatrix * vec4(position, 1.0)', 'modelMatrix * (bm * vec4(position, 1.0))')
      .replace('mat3(modelMatrix) * normal', 'mat3(modelMatrix) * (mat3(bm) * normal)');
    mat.fragmentShader = mat.fragmentShader
      .replace('void main() {', `uniform vec4 uHole; varying float vTrunk;
        void main() {
          if (uHole.w > 0.01) {
            vec2 g = mod(floor(gl_FragCoord.xy), 4.0), h = mod(g, 2.0), f = floor(g * 0.5);
            float bayer = (4.0 * mod(3.0 * h.x + 2.0 * h.y, 4.0) + mod(3.0 * f.x + 2.0 * f.y, 4.0) + 0.5) / 16.0;
            if (bayer < uHole.w * vTrunk * (1.0 - smoothstep(0.35, 1.0, distance(gl_FragCoord.xy, uHole.xy) / uHole.z))) discard;
          }`);
    mat.uniforms.uBones = { value: BONES.map(() => new THREE.Matrix4()) };
    mat.uniforms.uHole = { value: new THREE.Vector4(0, 0, 1, 0) };      // the ball on the screen: x, y, radius in pixels, how open
    return mat;
  }

  /** A limb from the origin down, thick at the top and thinner below, round at both ends. */
  function limb(THREE, r0, r1, len, coarse) {
    const p = [], n = coarse ? 2 : 4;
    for (let i = 0; i <= n; i++) { const a = i / n * Math.PI / 2; p.push(new THREE.Vector2(Math.max(1e-4, Math.sin(a) * r1), -len - Math.cos(a) * r1)); }
    for (let i = 0; i <= n; i++) { const a = i / n * Math.PI / 2; p.push(new THREE.Vector2(Math.max(1e-4, Math.cos(a) * r0), Math.sin(a) * r0)); }
    return new THREE.LatheGeometry(p, coarse ? 7 : 12);
  }

  /** The way a bone is drawn: its length along -y, and `back` tells which way +z looks. */
  function frame(THREE, out, from, to, back) {
    const y = new THREE.Vector3().subVectors(from, to).normalize(), z = new THREE.Vector3().copy(back).addScaledVector(y, -back.dot(y)).normalize();
    return out.makeBasis(new THREE.Vector3().crossVectors(y, z), y, z).setPosition(from);
  }

  function buildBody(THREE, { avatar, robot, look, coarse }) {
    const size0 = {}, isRobot = !!(robot && SH.aiRobotRig), rig = (isRobot && SH.aiRobotRig(coarser(THREE, coarse ? 0.4 : 0.6), robot)) || SH.avatarRig(THREE, avatar, { smooth: !coarse });
    // It looks at the net, so its armL is on the right.
    const src = new THREE.Group();
    src.add(rig.group);
    rig.group.rotation.y = Math.PI;
    src.updateMatrixWorld(true);
    const parts = BONES.map(() => []), rest = BONES.map(() => new THREE.Matrix4()), back = new THREE.Vector3(0, 0, 1);
    const posOf = o => new THREE.Vector3().setFromMatrixPosition(o.matrixWorld), box = o => new THREE.Box3().setFromObject(o, true);
    const size = rig.robotKind ? robotParts() : avatarParts();
    racket();
    const under = new Map();                                 // which bone a part of the rig belongs to
    if (size.own) for (const [bone, o] of Object.entries(size.own)) under.set(o, B[bone]);
    under.set(rig.head, B.head);
    src.traverse(o => {
      if (!o.isMesh || parts.some(l => l.includes(o))) return;
      let bone = B.torso;
      for (let x = o; x && x !== src; x = x.parent) {
        if (!x.visible) return;
        if (under.has(x)) { bone = under.get(x); break; }
      }
      parts[o.userData.eye ? B.eyes : bone].push(o);
    });
    rest[B.torso].makeTranslation(0, size.hip0, 0);
    rest[B.head].makeTranslation(0, posOf(rig.head).y, posOf(rig.head).z);
    if (parts[B.eyes].length) {
      const all = new THREE.Box3();
      parts[B.eyes].forEach(o => all.union(box(o)));
      size.eyes = all.getCenter(new THREE.Vector3()).sub(posOf(rig.head));
      rest[B.eyes].makeTranslation(...all.getCenter(new THREE.Vector3()).toArray());
    }
    size.head = posOf(rig.head).sub(new THREE.Vector3(0, size.hip0, 0));

    const made = join(THREE, parts, rest, boneMaterial(THREE, rig.meta && rig.meta.rim));
    src.traverse(o => { if (o.isMesh && !made.kept.has(o.geometry)) o.geometry.dispose(); });
    return { ...made, size, meta: rig.meta };

    function paintable(o) { const mt = [].concat(o.material)[0]; return !mt.transparent && !mt.map; }

    /** A part drawn for this figure, in the space of its bone. */
    function add(bone, geo, color, m) {
      const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color }));
      if (m) mesh.applyMatrix4(m);
      mesh.userData.inBone = true;
      parts[B[bone]].push(mesh);
      return mesh;
    }

    function shoe(side, leg) {
      const o = 'foot' + side;
      const upper = add(o, new THREE.CapsuleGeometry(0.076, 0.13, coarse ? 2 : 5, coarse ? 8 : 14).rotateX(Math.PI / 2), look.shoe);
      upper.scale.set(1.02, 0.95, 1);
      upper.position.set(0, -0.022, -0.05);
      const sole = add(o, new THREE.CapsuleGeometry(0.086, 0.14, 2, coarse ? 8 : 14).rotateX(Math.PI / 2), look.trim);
      sole.scale.set(1, 0.32, 1);
      sole.position.set(0, -0.066, -0.052);
      add(o, new THREE.CylinderGeometry(leg + 0.012, leg + 0.016, 0.05, coarse ? 8 : 12), '#f8fafc').position.y = 0.045;
    }

    function avatarParts() {
      const id = rig.meta.id, first = o => { let c = null; o && o.traverse(m => { if (!c && m.isMesh) c = m.material.color; }); return '#' + (c || new THREE.Color(rig.meta.rim)).getHexString(); };
      const skin = first(rig.armL), legSkin = first(rig.legL), web = id === 'penguin' || id === 'parrot', thin = id === 'flamingo', soft = id === 'octopus', crab = id === 'crab';
      const flat = web || thin || id === 'dolphin' || id === 'whale';
      for (const o of [rig.armL, rig.armR, rig.legL, rig.legR]) if (o) o.visible = false;
      if (web) for (const o of rig.group.children) if (o.isMesh && o.geometry.type === 'CylinderGeometry' && o.position.y < 0.3) o.visible = false;
      // The octopus is a head with legs: two of its arms play, two run, the others hang from under the head
      if (soft) for (const o of rig.group.children) if (o.isMesh && o.geometry.type === 'CapsuleGeometry') o.visible = false;
      const wide = rig.body ? box(rig.body) : null, half = wide ? wide.max.x : 0.27;
      const hip0 = thin ? 0.8 : soft ? 0.86 : 0.42, lift = thin || soft ? 0 : web ? 0.16 : crab ? 0.24 : 0.22, hipY = hip0 + lift;
      const ankle = web ? 0.05 : 0.082, legR = thin ? 0.042 : web ? 0.05 : soft ? 0.088 : 0.092, leg = (hipY - ankle) * 1.1, arm = soft ? 0.7 : 0.62;
      const armR = thin ? 0.05 : 0.068, shoulderY = (soft ? 0.92 : rig.shoulderY + 0.04) + lift;
      for (const s of ['R', 'L']) {
        for (const [bone, r0, r1, len, color] of [['upper', armR * 1.12, armR * 0.92, arm * 0.5, skin], ['fore', armR * 0.95, armR * 0.78, arm * 0.5, skin], ['thigh', legR * 1.16, legR * 0.88, leg * 0.5, legSkin], ['shin', legR * 0.9, legR * 0.68, leg * 0.5, legSkin]]) {
          const g = limb(THREE, r0, r1, len, coarse);
          if (flat && (bone === 'upper' || bone === 'fore')) g.scale(0.72, 1, 1.35);
          add(bone + s, g, color);
        }
        // A sweatband says tennis, and in the player's colour it also says who it is
        add('fore' + s, new THREE.CylinderGeometry(armR * 1.02, armR * 0.98, 0.07, coarse ? 8 : 12), look.frame).position.y = -arm * 0.5 + 0.075;
        if (web) {
          for (const a of [-0.42, 0, 0.42]) { const toe = add('foot' + s, new THREE.CapsuleGeometry(0.036, 0.15, 2, 8).rotateX(Math.PI / 2), legSkin); toe.scale.y = 0.75; toe.position.set(-Math.sin(a) * 0.09, -0.024, -0.075); toe.rotation.y = a; }
        } else shoe(s, legR * 0.68);
      }
      if (crab) for (const [x, y, z, k] of [[0.055, -0.035, 0, 1.15], [-0.055, -0.03, 0, 0.85]]) { const c = add('foreL', new THREE.ConeGeometry(0.075 * k, 0.22 * k, 8), first(rig.body)); c.position.set(x, -arm * 0.5 - 0.1 + y, z); c.rotation.z = Math.PI + (x > 0 ? -0.25 : 0.25); }
      add('foreL', new THREE.SphereGeometry(armR * 1.18, coarse ? 8 : 12, coarse ? 6 : 9), skin).position.y = -arm * 0.5 - 0.03;
      if (soft) for (const [x, z, a] of [[-0.24, 0.16, -0.5], [0.24, 0.16, 0.5], [0, 0.26, 0]]) {
        const t = add('torso', limb(THREE, 0.095, 0.05, 0.3, coarse), skin);
        t.position.set(x, 0.0, z);
        t.rotation.set(-0.7, 0, a);
      }
      size0.skin = skin;
      return Object.assign(size0, {
        hip0, hipY, hipX: soft ? 0.17 : crab ? 0.24 : 0.135, thigh: leg * 0.5, shin: leg * 0.5, ankle,
        shoulderX: crab ? 0.5 : soft ? 0.32 : Math.min(half + 0.03, 0.4), shoulderY, upper: arm * 0.5, fore: arm * 0.5,
        wide: crab ? 0.56 : clamp(half, 0.27, 0.44), deep: wide ? clamp(wide.max.z, 0.24, 0.42) : 0.36, headR: rig.body && !crab && id !== 'bot-rocket' ? (thin ? 0.22 : 0.34) : soft ? 0.42 : 0.3, web,
      });
    }

    function robotParts() {
      const j = rig.joints || {}, own = {};
      const far = (o, from) => {                             // the hand: where the arm ends, seen from the elbow
        const at = new THREE.Vector3(), p = new THREE.Vector3();
        let n = 0, most = 0;
        const each = fn => o.traverse(m => { if (m.isMesh && m.visible) for (let i = 0, a = m.geometry.attributes.position; i < a.count; i += 3) fn(p.fromBufferAttribute(a, i).applyMatrix4(m.matrixWorld)); });
        each(q => { most = Math.max(most, q.distanceTo(from)); });
        each(q => { if (q.distanceTo(from) > most * 0.72) { at.add(q); n++; } });
        return at.divideScalar(n || 1);
      };
      if (j.handR) for (const o of [...j.handR.children]) if (!o.isMesh) o.visible = false;       // Prof. Byte leaves his glass on the bench
      // Turbo brings the shadow it has in the show; here the court gives everybody one.
      rig.group.traverse(o => { if (o.isMesh && !paintable(o) && box(o).max.y < 0.08) o.visible = false; });
      const out = {};
      for (const [s, r] of [['R', 'L'], ['L', 'R']]) {       // own right is the rig's left
        const S = posOf(rig['arm' + r]), E = posOf(j['elbow' + r]), H = far(j['elbow' + r], E), L = posOf(rig['leg' + r]), K = posOf(j['knee' + r]), F = posOf(j['foot' + r]);
        own['upper' + s] = rig['arm' + r]; own['fore' + s] = j['elbow' + r];
        own['thigh' + s] = rig['leg' + r]; own['shin' + s] = j['knee' + r]; own['foot' + s] = j['foot' + r];
        frame(THREE, rest[B['upper' + s]], S, E, back);
        frame(THREE, rest[B['fore' + s]], E, H, back);
        // The show robots have short arms: too short to swing past their own box of a body
        const longer = Math.max(1, 0.5 / (S.distanceTo(E) + E.distanceTo(H)));
        for (const n of ['upper', 'fore']) rest[B[n + s]].scale(new THREE.Vector3(1, 1 / longer, 1));
        frame(THREE, rest[B['thigh' + s]], L, K, back);
        frame(THREE, rest[B['shin' + s]], K, F, back);
        rest[B['foot' + s]].makeTranslation(F.x, F.y, F.z);
        if (s === 'R') Object.assign(out, { hip0: L.y, hipY: L.y, hipX: Math.abs(L.x), thigh: L.distanceTo(K), shin: K.distanceTo(F), ankle: F.y, shoulderX: Math.abs(S.x), shoulderY: S.y, upper: S.distanceTo(E) * longer, fore: E.distanceTo(H) * longer });
      }
      const head = box(rig.head);
      return Object.assign(size0, out, { own, robot: true, skin: '#' + new THREE.Color(rig.meta.rim).getHexString(), wide: clamp(out.shoulderX * 0.85, 0.24, 0.42), deep: 0.3, headR: clamp((head.max.x - head.min.x) / 2, 0.24, 0.4) });
    }

    function racket() {
      const g = window.SH_TENNIS_RACKET3D.racketParts(THREE, look, size.skin, coarse);
      for (const m of [...g.children]) { m.userData.inBone = true; parts[B.racket].push(m); }
    }
  }


  /** Every bone's parts as one geometry with the bone's number per vertex. */
  function join(THREE, parts, rest, material) {
    const geos = [], loose = [], kept = new Set();
    parts.forEach((list, bone) => {
      if (!list.length) return;
      const g = new THREE.Group(), inv = new THREE.Matrix4().copy(rest[bone]).invert();
      for (const o of list) {
        const m = new THREE.Mesh(o.geometry, o.material);
        m.matrixAutoUpdate = false;
        if (o.userData.inBone) { o.updateMatrix(); m.matrix.copy(o.matrix); } else m.matrix.multiplyMatrices(inv, o.matrixWorld);
        g.add(m);
      }
      const baked = SH.toon.merge(THREE, g, material);
      for (const m of [...baked.children]) {
        if (m.material === material) { geos.push([m.geometry, bone]); continue; }
        if (!loose[bone]) { loose[bone] = new THREE.Group(); loose[bone].matrixAutoUpdate = false; }
        kept.add(m.geometry);
        loose[bone].add(m);
      }
    });
    const nv = geos.reduce((n, [g]) => n + g.attributes.position.count, 0), ni = geos.reduce((n, [g]) => n + g.index.count, 0);
    const out = new THREE.BufferGeometry(), idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni), number = new Float32Array(nv);
    for (const [name, n] of [['position', 3], ['normal', 3], ['tint', 3], ['glow', 1]]) {
      const all = new Float32Array(nv * n);
      let at = 0;
      for (const [g] of geos) { all.set(g.attributes[name].array, at); at += g.attributes[name].array.length; }
      out.setAttribute(name, new THREE.BufferAttribute(all, n));
    }
    let v = 0, k = 0;
    for (const [g, bone] of geos) {
      number.fill(bone, v, v + g.attributes.position.count);
      for (let i = 0; i < g.index.count; i++) idx[k++] = g.index.array[i] + v;
      v += g.attributes.position.count;
      g.dispose();
    }
    out.setAttribute('bone', new THREE.BufferAttribute(number, 1));
    out.setIndex(new THREE.BufferAttribute(idx, 1));
    out.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 2.1);      // it moves: big enough for every stroke
    return { mesh: new THREE.Mesh(out, material), material, bones: material.uniforms.uBones.value, loose, kept, triangles: ni / 3 };
  }

  window.SH_TENNIS_BODY = { BONES, B, buildBody };
})();
