// Small Hours Tennis: the sculpted characters (public/js/character-3d.js) as tennis players. Where the racket goes and
// when is decided in players.js on bones that nobody sees, measured for the old figures (STANDS): a stroke is the same
// for every body. Here the character follows it. The fist closes round the handle wherever that is, the shoulders
// turn and lean with the stroke, and the whole body steps or jumps after a ball its own arm is too short for. Legs,
// face, ears and tail are the character's own (character-moves.js).
//
//   const body = createFigure(THREE, kind, { look, far })     kind: from SH.character.load, not a fallback
//     .size, .bones        the bones players.js moves, as buildBody() has them      .group, .mesh, .material   what is seen
//     .follow(dt, f)       after the bones: the character goes along. f: { me, hand, racket, off, shoulder, ball, mood,
//                          swing, wants }. Cheering and sad it holds the racket its own way: then f.racket is changed.
//     .detail(camera)      before a picture: the light mesh where the figure is small in it      .warm(near)   for the first picture
//     .lift                how high it is off the ground      .short   how much is missing between hand and handle, metres
// Racket, sweatbands and shoes are part of the one mesh: a figure is one draw call, and one more for the strings.
(function () {
  'use strict';

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mix = (a, b, k) => a + (b - a) * k;
  const smooth = (v, a, b) => { const k = clamp((v - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };

  // The bodies the strokes were made for, in metres, as measured from the old figures (players.test.js compares them;
  // far: what differs in the light one). big: how large the character is drawn beside them:
  // wide ones a little less, for the own player must not hide more of the court than it did.
  const USUAL = { shoulderX: 0.305746, shoulderY: 1.24, hipX: 0.135, hipY: 0.64, thigh: 0.3069, shin: 0.3069, upper: 0.31, fore: 0.31, ankle: 0.082, wide: 0.275746, deep: 0.28, headR: 0.34, head: [0, 1, 0], big: 1.2, far: { shoulderX: 0.31, wide: 0.28 } };
  const BIRD = { shoulderY: 1.18, hipY: 0.58, thigh: 0.2915, shin: 0.2915, ankle: 0.05, big: 1.1 };
  const STANDS = {
    penguin: BIRD, parrot: BIRD, unicorn: { big: 1.14 }, lion: { big: 1.1 }, panda: { big: 1.08 }, bear: { big: 1.08 }, koala: { big: 1.12 }, butterfly: { big: 1.12 },
    octopus: { shoulderX: 0.32, shoulderY: 0.92, hipX: 0.17, hipY: 0.86, thigh: 0.4279, shin: 0.4279, upper: 0.35, fore: 0.35, wide: 0.27, deep: 0.36, headR: 0.42, head: [0, 0.32, 0], big: 1.06, far: {} },
    whale: { shoulderX: 0.4, wide: 0.416938, deep: 0.408599, head: [0, 0.78, 0], big: 1.1, far: { wide: 0.42, deep: 0.4116 } },
    crab: { shoulderX: 0.5, shoulderY: 1, hipX: 0.24, hipY: 0.66, thigh: 0.3179, shin: 0.3179, wide: 0.56, deep: 0.397084, headR: 0.3, head: [0, 0.2, 0], big: 1.12, far: { deep: 0.4 } },
    flamingo: { shoulderX: 0.298031, shoulderY: 1.06, hipY: 0.8, thigh: 0.3949, shin: 0.3949, wide: 0.27, deep: 0.335039, headR: 0.22, head: [0, 0.82, 0], big: 1.06, far: { shoulderX: 0.3, deep: 0.3375 } },
    hedgehog: { shoulderX: 0.4, wide: 0.416938, deep: 0.408599, far: { wide: 0.42, deep: 0.4116 } },
    'nova-7': { shoulderX: 0.247788, shoulderY: 0.772254, hipX: 0.096362, hipY: 0.386806, thigh: 0.159798, shin: 0.17235, upper: 0.233105, fore: 0.266895, ankle: 0.056423, wide: 0.24, deep: 0.3, headR: 0.351762, head: [0, 0.64528, 0], big: 1, far: { upper: 0.23421, fore: 0.26579 } },
    glitch: { shoulderX: 0.343396, shoulderY: 0.843618, hipX: 0.132075, hipY: 0.456196, thigh: 0.186419, shin: 0.199089, upper: 0.225491, fore: 0.274509, ankle: 0.073177, wide: 0.291887, deep: 0.3, headR: 0.4, head: [0, 0.343396, 0], big: 1.08, far: { upper: 0.226087, fore: 0.273913 } },
    'prof-byte': { shoulderX: 0.34781, shoulderY: 0.973942, hipX: 0.155915, hipY: 0.566165, thigh: 0.228191, shin: 0.228191, upper: 0.225338, fore: 0.274662, ankle: 0.110413, wide: 0.295639, deep: 0.3, headR: 0.4, head: [0, 0.629657, 0], big: 1.12, far: { upper: 0.228722, fore: 0.271278 } },
    turbo: { shoulderX: 0.330523, shoulderY: 1.10236, hipX: 0.159359, hipY: 0.571162, thigh: 0.226524, shin: 0.249293, upper: 0.259764, fore: 0.263271, ankle: 0.098987, wide: 0.280944, deep: 0.3, headR: 0.24, head: [0, 0.625632, -0.330523], big: 1.05, far: { fore: 0.261358 } },
    echo: { shoulderX: 0.31, wide: 0.28, deep: 0.24, big: 1.12, far: {} },
  };
  // Paws get tennis shoes; claws, hooves, boots and webbed feet are nicer as they are.
  const SHOES = new Set(['fox', 'panda', 'lion', 'tiger', 'koala', 'bear', 'hedgehog', 'otter']);

  function standOf(THREE, id, far) {
    const s = { ...USUAL, ...STANDS[id] };
    if (far) Object.assign(s, s.far);
    s.head = new THREE.Vector3(...s.head);
    return s;
  }

  const kindOf = name => SH.characterSkin.KINDS.findIndex(k => k[0] === name);

  /** Corners and triangles that are added to a character: every corner with its colour, its skin and its bones. */
  function pile(THREE) {
    const P = [], N = [], C = [], K = [], S = [], I = [], color = new THREE.Color();
    const rgb = hex => { color.set(hex).convertLinearToSRGB(); return [Math.round(color.r * 255), Math.round(color.g * 255), Math.round(color.b * 255)]; };
    return {
      P, N, C, K, S, I,
      get count() { return P.length / 3; },
      corner(p, c, kind, s) { P.push(p[0], p[1], p[2]); N.push(0, 0, 0); C.push(...c, 255); K.push(kind); S.push(s[0], s[1], s[2], 0); return P.length / 3 - 1; },
      rgb,
      /** Rings of n corners each: walls between them. Rings that share a place but not a colour come twice. */
      wall(a, b, n) { for (let i = 0; i < n; i++) { const j = (i + 1) % n; I.push(a + i, a + j, b + i, b + i, a + j, b + j); } },
      /** Normals of the corners from `from` on, from the triangles; same: rings that lie on each other look the same way. */
      normals(from, first, same) {
        for (let t = first; t < I.length; t += 3) {
          const [a, b, c] = [I[t] * 3, I[t + 1] * 3, I[t + 2] * 3], ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
          const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
          for (const o of [a, b, c]) { N[o] += x; N[o + 1] += y; N[o + 2] += z; }
        }
        for (const [a, b, n] of same || []) for (let i = 0; i < n * 3; i++) { const v = N[a * 3 + i] + N[b * 3 + i]; N[a * 3 + i] = N[b * 3 + i] = v; }
        for (let o = from * 3; o < N.length; o += 3) { const l = Math.hypot(N[o], N[o + 1], N[o + 2]) || 1; N[o] /= l; N[o + 1] /= l; N[o + 2] /= l; }
      },
    };
  }

  /** The character's own mesh with racket, sweatbands and shoes on it. */
  function dress(THREE, fig, look, far, racketBone) {
    const base = fig.mesh.geometry, A = base.attributes, n0 = A.position.count, names = Object.keys(fig.bones), rest = fig.rest, add = pile(THREE), gone = new Uint8Array(n0), moved = A.position.array.slice();
    const pos = A.position.array, skin = A.skin.array, at = i => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]], robot = !SHOES.has(fig.id) && ['nova-7', 'glitch', 'prof-byte', 'turbo', 'echo'].includes(fig.id);
    const share = (i, bone) => (skin[i * 4] === bone ? skin[i * 4 + 2] : 0) + (skin[i * 4 + 1] === bone ? 255 - skin[i * 4 + 2] : 0);
    const frame = add.rgb(look.frame), accent = add.rgb(look.accent), shoe = add.rgb(look.shoe), trim = add.rgb(look.trim), cloth = kindOf('knit');

    if (!robot) for (const s of ['L', 'R']) band(s);
    if (SHOES.has(fig.id)) for (const s of ['L', 'R']) sneaker(s);
    racket();

    /** A sweatband that lies on the forearm as thick as it is there, just above the hand. */
    function band(s) {
      const E = rest['elbow' + s], H = rest['hand' + s], up = new THREE.Vector3().subVectors(E, H), long = up.length(), n = far ? 9 : 14;
      up.normalize();
      const u = new THREE.Vector3(0, 0, 1).addScaledVector(up, -up.z).normalize(), v = new THREE.Vector3().crossVectors(up, u), low = long * 0.12, high = low + 0.052, p = new THREE.Vector3(), ring = [];
      const elbow = names.indexOf('elbow' + s), hand = names.indexOf('hand' + s), arm = names.indexOf('arm' + s);
      for (let i = 0; i < n0; i++) {
        if (share(i, elbow) + share(i, hand) + share(i, arm) < 200) continue;
        p.fromArray(pos, i * 3).sub(H);
        const h = p.dot(up);
        if (h > low - 0.025 && h < high + 0.025) ring.push([p.dot(u), p.dot(v), h, i]);
      }
      if (ring.length < 6) return;
      const cx = ring.reduce((a, r) => a + r[0], 0) / ring.length, cy = ring.reduce((a, r) => a + r[1], 0) / ring.length, from = add.count, first = add.I.length;
      const thick = Array.from({ length: n }, (_, k) => { const a = k / n * Math.PI * 2, c = Math.cos(a), d = Math.sin(a); return Math.min(0.12, Math.max(...ring.map(r => (r[0] - cx) * c + (r[1] - cy) * d))); });
      // Four rings: it bulges, and its edges go into the fur.
      const rows = [[low - 0.004, -0.006], [low + 0.005, 0.011], [(low + high) / 2, 0.015], [high - 0.005, 0.011], [high + 0.004, -0.006]];
      for (const [h, out] of rows) for (let k = 0; k < n; k++) {
        const a = k / n * Math.PI * 2, r = thick[k] + out, x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
        let near = 0, best = 9;
        for (const q of ring) { const d = (q[0] - x) ** 2 + (q[1] - y) ** 2 + (q[2] - h) ** 2; if (d < best) { best = d; near = q[3]; } }
        p.copy(H).addScaledVector(u, x).addScaledVector(v, y).addScaledVector(up, h);
        add.corner(p.toArray(), frame, cloth, [skin[near * 4], skin[near * 4 + 1], skin[near * 4 + 2]]);
      }
      for (let r = 1; r < rows.length; r++) add.wall(from + (r - 1) * n, from + r * n, n);
      facing(from, first, (x, y, z) => { p.set(x, y, z).sub(H); const h = p.dot(up); return p.addScaledVector(up, -h).addScaledVector(u, -cx).addScaledVector(v, -cy); });
    }

    /** Turns the triangles outwards if they are not, then gives them their light. */
    function facing(from, first, outOf, same) {
      add.normals(from, first, same);
      let sum = 0;
      for (let i = from; i < add.count; i++) { const o = outOf(add.P[i * 3], add.P[i * 3 + 1], add.P[i * 3 + 2]); sum += o.x * add.N[i * 3] + o.y * add.N[i * 3 + 1] + o.z * add.N[i * 3 + 2]; }
      if (sum > 0) return;
      for (let t = first; t < add.I.length; t += 3) { const x = add.I[t + 1]; add.I[t + 1] = add.I[t + 2]; add.I[t + 2] = x; }
      for (let i = from * 3; i < add.N.length; i++) add.N[i] = -add.N[i];
    }

    /** A tennis shoe as large as the foot: the paw in it is left out. */
    function sneaker(s) {
      const foot = names.indexOf('foot' + s), F = rest['foot' + s], n = far ? 12 : 20, box = [9, -9, 9, -9], leg = [9, -9, 9, -9], collar = F.y + 0.012;
      for (let i = 0; i < n0; i++) {
        const [x, y, z] = at(i);
        if (share(i, foot) > 128 && y < F.y * 0.8) { box[0] = Math.min(box[0], x); box[1] = Math.max(box[1], x); box[2] = Math.min(box[2], z); box[3] = Math.max(box[3], z); }
        if (Math.abs(y - collar) < 0.02 && Math.abs(x - F.x) < 0.13 && Math.abs(z - F.z) < 0.16) { leg[0] = Math.min(leg[0], x); leg[1] = Math.max(leg[1], x); leg[2] = Math.min(leg[2], z); leg[3] = Math.max(leg[3], z); }
      }
      const mx = (box[0] + box[1]) / 2, mz = (box[2] + box[3]) / 2, w = Math.max(0.062, (box[1] - box[0]) / 2) + 0.006, l = Math.max(0.1, (box[3] - box[2]) / 2) + 0.01;
      const lx = (leg[0] + leg[1]) / 2, lz = (leg[2] + leg[3]) / 2, lw = (leg[1] - leg[0]) / 2 + 0.010, ll = (leg[3] - leg[2]) / 2 + 0.012, top = collar + 0.012, knee = names.indexOf('knee' + s), rubber = kindOf('rubber'), leather = kindOf('plain');
      // What is left of the leg ends inside the shoe, thinner than its opening
      for (let i = 0; i < n0; i++) {
        if (share(i, foot) + share(i, knee) < 128 || pos[i * 3 + 1] > collar - 0.004) continue;
        gone[i] = 1;
        moved[i * 3] = lx + clamp(pos[i * 3] - lx, -lw * 0.62, lw * 0.62); moved[i * 3 + 1] = Math.max(pos[i * 3 + 1], collar - 0.03); moved[i * 3 + 2] = lz + clamp(pos[i * 3 + 2] - lz, -ll * 0.62, ll * 0.62);
      }
      // height, how far on the way from the sole's outline to the ankle's, how large, colour
      const rows = [
        [0.000, 0, 0.93, trim, rubber], [0.007, 0, 1.02, trim, rubber], [0.024, 0, 1.03, trim, rubber],
        [0.024, 0, 1.03, shoe, rubber], [0.034, 0, 1.02, shoe, rubber],
        [0.034, 0, 0.985, shoe, leather], [mix(0.034, top, 0.30), 0.03, 0.985, shoe, leather], [mix(0.034, top, 0.55), 0.20, 0.96, shoe, leather], [mix(0.034, top, 0.78), 0.62, 0.95, shoe, leather],
        [mix(0.034, top, 0.78), 0.62, 0.95, frame, cloth], [top - 0.004, 0.96, 1.02, frame, cloth], [top + 0.004, 1, 0.98, frame, cloth], [top - 0.012, 1, 0.82, frame, cloth],
      ];
      const from = add.count, first = add.I.length;
      for (const [y, k, size, c, kind] of rows) {
        const x0 = mix(mx, lx, k), z0 = mix(mz, lz, k), a0 = mix(w, lw, k) * size, b0 = mix(l, ll, k) * size;
        for (let i = 0; i < n; i++) {
          const a = i / n * Math.PI * 2, c1 = Math.cos(a), s1 = Math.sin(a), toe = s1 > 0 ? 1 + 0.06 * (1 - k) : 1 - 0.10 * (1 - k);       // broader before, narrow at the heel
          const x = x0 + Math.sign(c1) * Math.pow(Math.abs(c1), 0.82) * a0 * toe, z = z0 + Math.sign(s1) * Math.pow(Math.abs(s1), 0.88) * b0, front = Math.max(0, (z - F.z) / (mz + l - F.z));
          add.corner([x, y + (y < 0.03 && y > 0 ? 0.010 * front * front : 0), z], c, kind, [foot, foot, 255]);
        }
      }
      for (let r = 1; r < rows.length; r++) if (rows[r][0] !== rows[r - 1][0] || rows[r][2] !== rows[r - 1][2]) add.wall(from + (r - 1) * n, from + r * n, n);
      const o = new THREE.Vector3(), rings = rows.map((_, r) => from + r * n);
      facing(from, first, (x, y, z) => o.set(x - mx, y - 0.05, z - mz), [[rings[2], rings[3], n], [rings[8], rings[9], n]]);
      if (far) return;
      // Laces: three short bars over the instep
      for (let k = 0; k < 3; k++) {
        const g = new THREE.BoxGeometry(w * (0.62 - k * 0.05), 0.010, 0.012), kk = 0.30 + k * 0.2, z = mix(mz + l * 0.42, lz + ll * 1.02, k / 2.2), y = mix(0.034, top, mix(0.60, 0.97, k / 2.2)) - 0.001;
        g.rotateX(0.55).translate(mix(mx, lx, kk), y, z);
        put(g, trim, cloth, foot);
      }
    }

    /** Any geometry of three.js on one bone. */
    function put(g, c, kind, bone) {
      const from = add.count, p = g.attributes.position, m = g.attributes.normal;
      for (let i = 0; i < p.count; i++) {
        add.corner([p.getX(i), p.getY(i), p.getZ(i)], c, kind, [bone, bone, 255]);
        add.N[(from + i) * 3] = m.getX(i); add.N[(from + i) * 3 + 1] = m.getY(i); add.N[(from + i) * 3 + 2] = m.getZ(i);
      }
      for (let i = 0; i < g.index.count; i++) add.I.push(from + g.index.array[i]);
      g.dispose();
    }

    /** The same racket as ever, without the old fist. */
    function racket() {
      const g = window.SH_TENNIS_RACKET3D.racketParts(THREE, look, null, far);
      const paint = kindOf('paint'), dull = kindOf('rubber');
      for (const m of [...g.children]) {
        m.updateMatrix();
        const hex = '#' + m.material.color.getHexString();
        put(m.geometry.applyMatrix4(m.matrix), add.rgb(m.material.color), hex === look.frame || hex === look.accent ? paint : dull, racketBone);
        m.material.dispose();
      }
    }

    // --- Both together
    const n = n0 + add.count, g = new THREE.BufferGeometry(), extra = SH.characterSkin.kinds(add.K);
    const join = (Type, a, b, size) => { const out = new Type(n * size); out.set(a); out.set(b, n0 * size); return out; };
    const normal = new Int8Array(add.count * 4);
    for (let i = 0; i < add.count; i++) for (let k = 0; k < 3; k++) normal[i * 4 + k] = Math.round(add.N[i * 3 + k] * 127);
    const bones = join(Uint8Array, skin, add.S, 4), limb = names.map(x => /^(arm|elbow|hand|fingers|leg|knee|foot|shoulder|side)/.test(x));
    for (let i = 0; i < n; i++) bones[i * 4 + 3] = [0, 1].some(k => { const b = bones[i * 4 + k]; return b === racketBone || limb[b]; }) ? 0 : 255;      // the trunk opens around a ball behind it
    g.setAttribute('position', new THREE.BufferAttribute(join(Float32Array, moved, add.P, 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(join(Int8Array, A.normal.array, normal, 4), 4, true));
    g.setAttribute('tint', new THREE.BufferAttribute(join(Uint8Array, A.tint.array, add.C, 4), 4, true));
    g.setAttribute('skin', new THREE.BufferAttribute(bones, 4));
    g.setAttribute('matA', new THREE.BufferAttribute(join(Uint8Array, A.matA.array, extra.matA, 4), 4, true));
    g.setAttribute('matB', new THREE.BufferAttribute(join(Uint8Array, A.matB.array, extra.matB, 4), 4, true));
    const old = base.index.array, keep = [];
    for (let t = 0; t < old.length; t += 3) if (!(gone[old[t]] && gone[old[t + 1]] && gone[old[t + 2]])) keep.push(old[t], old[t + 1], old[t + 2]);
    const index = new Uint16Array(keep.length + add.I.length);
    index.set(keep);
    for (let i = 0; i < add.I.length; i++) index[keep.length + i] = add.I[i] + n0;
    g.setIndex(new THREE.BufferAttribute(index, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 2.3);          // it moves, and the racket goes far
    return g;
  }

  /** A soft hole around a ball that is behind the body: a raster, for a see-through body would show its insides. */
  const openAround = THREE => ({
    vertex: { declare: 'varying mediump float vTrunk;', main: '  vTrunk = skin.w / 255.0;' },
    fragment: { declare: 'uniform highp vec4 uHole; varying mediump float vTrunk;', main: `
        if (uHole.w > 0.01) {
          highp vec2 g = mod(floor(gl_FragCoord.xy), 4.0), h = mod(g, 2.0), f = floor(g * 0.5);
          highp float bayer = (4.0 * mod(3.0 * h.x + 2.0 * h.y, 4.0) + mod(3.0 * f.x + 2.0 * f.y, 4.0) + 0.5) / 16.0;
          if (bayer < uHole.w * vTrunk * (1.0 - smoothstep(0.35, 1.0, distance(gl_FragCoord.xy, uHole.xy) / uHole.z))) discard;
        }` },
    uniforms: { uHole: { value: new THREE.Vector4(0, 0, 1, 0) } },
  });

  function createFigure(THREE, kind, { look, far }) {
    const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion(), M = () => new THREE.Matrix4();
    const c = kind.create({ rim: look.frame === '#f8fafc' ? '#9ccfff' : look.frame, more: openAround(THREE) }), lite = kind.create({ far: true }), slot = Object.keys(c.bones).length, rows = c.material.uniforms.uBones.value;
    const arms = SH.characterArm(THREE, c), helper = SH.characterArm(THREE, c), size = standOf(THREE, c.id, far), meshes = [dress(THREE, c, look, false, slot), dress(THREE, lite, look, true, slot)], K = size.big, group = c.group;
    lite.dispose();
    c.mesh.geometry = meshes[far ? 1 : 0];
    group.scale.setScalar(K);
    group.rotation.y = Math.PI;                                // characters look along +z, a player looks at the net

    const TURNS = 0.92 * Math.min(1, 0.27 / Math.abs(c.rest.armR.x));          // wide shoulders turn less, or the hand would be at the shoulder
    const LONG = (c.length.armR + c.length.elbowR) * K, LEGS = c.length.legR + c.length.kneeR, FIST = c.grip ? Math.hypot(...c.grip.at) * K : 0.07, OLD = size.upper + size.fore;
    const bones = window.SH_TENNIS_BODY.BONES.map(M), turnBack = Q().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -Math.PI), UP = new THREE.Vector3(0, 1, 0);
    const pose = { dt: 0, world: true, mood: 'ready', twist: 0, watch: null, air: 0, crouch: 0, variant: undefined, free: null }, FREE = { R: ['armR'], L: ['armL'] }, NONE = [];
    const own = { x: 0, z: 0, lift: 0, lean: 0, tilt: 0, sink: 0, grab: 0, serve: 0, off: 0, back: 0, wild: 0, glad: false };
    const from = { x: 0, y: 0, z: 0 }, grip = V(), a = V(), b = V(), d = V(), pole = V(), q = Q(), q0 = Q(), hq = [Q(), Q(), Q()], gq = [Q(), Q(), Q()], m = M(), inv = M(), opts = { want: pole, stretch: 2.5, shoulder: 0.11 }, soft = { pole, want: pole, stretch: 1.12, shoulder: 0.05 }, tight = { want: pole, stretch: 1.6, shoulder: 0.1 };
    const ARMS = Object.fromEntries(['L', 'R'].map(s => [s, [c.bones['arm' + s], c.bones['elbow' + s], c.bones['hand' + s]]]));
    let begun = false, moods = 0, moodWas = '';

    /** From the player's space to the character's own and back. */
    const inwards = v => v.sub(group.position).applyQuaternion(turnBack).divideScalar(K);
    const outwards = v => v.multiplyScalar(K).applyQuaternion(group.quaternion).add(group.position);
    const keep = (list, s) => { for (let i = 0; i < 3; i++) list[i].copy(ARMS[s][i].quaternion); };

    function follow(dt, f) {
      const { me, hand, swing, wants } = f, mood = own.glad && !swing && f.mood !== 'win' && c.life.hipsY > 0.02 ? 'win' : f.mood, R = hand > 0 ? 'L' : 'R', L = hand > 0 ? 'R' : 'L', side = hand > 0 ? -1 : 1, wild = mood === 'win' || mood === 'lose';       // a player's right is the character's left, for it looks the other way
      const ease = rate => (begun ? 1 - Math.exp(-dt * rate) : 1);
      own.glad = mood === 'win';                             // a jump for joy is finished before anything else
      if (mood !== moodWas) { moodWas = mood; moods++; }
      own.wild = begun ? clamp(own.wild + (wild ? dt / 0.35 : -dt / (swing ? 0.03 : 0.3)), 0, 1) : wild ? 1 : 0;
      grip.setFromMatrixPosition(f.racket.matrix);
      q.setFromRotationMatrix(f.racket.matrix);

      // --- The body goes where its arm is long enough: up first, then to the side
      const reach = (LONG + FIST * 0.8) * 1.02, high = grip.y - from.y;
      const need = Math.max(0, high - reach * 0.96), lift = wild ? 0 : Math.max(me.hop, swing ? Math.min(need, 0.38) + clamp(need - 0.38, 0, 0.3) * 0.6 : 0);
      own.lift += (lift - own.lift) * ease(lift > own.lift ? 26 : 15);
      if (own.lift < 0.004) own.lift = 0;
      let sx = me.shiftX * hand, sz = me.shiftZ;
      if (swing || wants.prep > 0.3) {
        const dy = high - own.lift, most = Math.sqrt(Math.max(0.03, reach * reach - dy * dy)), dx = grip.x - sx - from.x, dz = grip.z - sz - from.z, far1 = Math.hypot(dx, dz), more = clamp(far1 - most, 0, 0.45);
        sx += dx / (far1 || 1) * more; sz += dz / (far1 || 1) * more;
      }
      own.x += (sx - own.x) * ease(16); own.z += (sz - own.z) * ease(16);
      group.position.set(own.x, own.lift, own.z + own.back);

      // --- What it does by itself: legs, weight, face, tail
      pose.dt = dt;
      pose.mood = wild ? mood : 'ready';
      pose.variant = mood === 'lose' ? (moods >> 1) % 2 * 2 : undefined;           // hands before the face would mean a racket through the head
      pose.twist = -wants.turn * hand * TURNS;
      pose.watch = f.ball;
      pose.air = clamp(own.lift / 0.42, 0, 1);
      own.sink += (wants.sink - own.sink) * ease(20);
      pose.crouch = clamp(own.sink / K, -0.01, LEGS * 0.34);
      pose.free = own.wild > 0 ? NONE : FREE[R];
      if (!begun) { c.cut(); arms.cut(); helper.cut(); own.back = 0; }
      c.loosen('arm' + R); c.loosen('arm' + L);              // their own length again: a hand that is asked for later must not still be far out
      SH.characterMoves.animate(c, pose);

      c.fist(R, 0.6);                                        // glad hands open: not this one

      // --- Shoulders lean and tilt with the stroke, the head stays upright
      own.lean += (wants.lean - own.lean) * ease(20); own.tilt += (wants.tilt - own.tilt) * ease(20);
      const lean = own.lean * (1 - own.wild), tilt = own.tilt * hand * (1 - own.wild), B = c.bones;
      B.spine.rotation.x += lean * 0.5; B.chest.rotation.x += lean * 0.5; B.head.rotation.x -= lean * 0.6;
      B.spine.rotation.z += tilt * 0.6; B.chest.rotation.z += tilt * 0.7; B.head.rotation.z -= tilt * 0.8;

      // --- Glad or sad it holds the racket as its own arm goes
      if (own.wild > 0 && c.grip) {
        const g = c.grip.at;
        a.set(g[0] * (R === 'R' ? 1 : -1), g[1], g[2]).applyMatrix4(c.where('hand' + R, m));
        if (own.wild < 1) grip.lerp(outwards(a), smooth(own.wild, 0, 1)); else grip.copy(outwards(a));
        q.premultiply(q1.setFromAxisAngle(UP, c.bones.hips.rotation.y * own.wild));       // it goes round with a turn in the air
        f.racket.matrix.makeRotationFromQuaternion(q).setPosition(grip);
      }

      // --- The racket goes where the stroke has it: a round body or head that is in its way gives way
      arms.look();
      let inWay = own.wild > 0.5 ? -9 : -0.3;
      for (let i = 0; i < 4 && own.wild <= 0.5; i++) inWay = Math.max(inWay, arms.before(inwards(b.copy(UP).applyQuaternion(q).multiplyScalar(i * 0.21).add(grip))) + 0.04);
      if (inWay > -9) inWay = Math.max(inWay, arms.cramped('arm' + R, inwards(b.copy(grip))));
      if (inWay > -9 && begun) inWay = Math.max(inWay, arms.far < 1.45 ? arms.sunk - 0.02 : -9);
      const room = clamp(own.back + inWay * K, 0, 0.34);
      own.back += (room - own.back) * ease(room > own.back ? 26 : 4);
      group.position.z = own.z + own.back;

      // --- The racket hand
      const s0 = a.setFromMatrixPosition(c.where('arm' + R, m));
      from.x = -s0.x * K; from.y = s0.y * K; from.z = -s0.z * K;             // the shoulder, seen from where the figure stands
      const up = smooth(grip.y - own.lift - from.y, -0.1, 0.3), yaw = pose.twist * 0.8;
      pole.set(side * mix(0.6, 1, up), mix(-0.8, -0.1, up), mix(-0.55, -0.35, up)).applyAxisAngle(UP, yaw);
      q0.copy(turnBack).multiply(q);
      body.short = arms.hold(dt, 'arm' + R, inwards(b.copy(grip)), q0, opts) * K;
      body.long = b.copy(grip).sub(group.position).distanceTo(d.set(from.x, from.y, from.z)) / (LONG + FIST);

      // --- The other hand: at the throat while waiting, on the handle of a two-handed backhand, with the ball before a serve
      const holdsBall = mood === 'serve' ? 1 : 0, busy = wild ? 0 : swing || mood ? 1 : Math.max(me.hold, me.two);
      own.off += (busy - own.off) * ease(swing ? 24 : 12);
      own.serve += (holdsBall - own.serve) * ease(holdsBall ? 9 : 16);
      if (own.off > 0.01) {
        const grab = clamp(Math.max(me.two, me.hold * (1 - me.two)), 0, 1), s = 'arm' + L, w = own.off;
        keep(hq, L);
        // As far from this shoulder as the old hand was from the old one, for this arm's length; a ball exactly where it is
        b.setFromMatrixPosition(c.where(s, m));
        outwards(b);
        d.copy(f.off).sub(f.shoulder).multiplyScalar(LONG / OLD).add(b).lerp(f.off, own.serve);
        d.x -= hand * 0.15 * smooth(d.y - b.y, 0.05, 0.3);          // a raised arm goes past a big head, not through it
        pole.set(-side * 0.6, -0.8, -0.5).applyAxisAngle(UP, yaw);
        if (grab < 0.99) {
          inwards(d).z += clamp(arms.before(d) + 0.07, 0, 0.45) * (1 - own.serve);        // before the belly, not in it
          c.reach(s, d, soft); keep(gq, L);
        }
        if (grab > 0.01) {
          d.copy(UP).applyQuaternion(q).multiplyScalar(me.two > 0.5 ? 0.118 : 0.225).add(grip);
          helper.hold(dt, s, inwards(d), q0, me.two > 0.5 ? tight : soft);
          if (grab < 0.99) for (let i = 0; i < 3; i++) ARMS[L][i].quaternion.slerpQuaternions(gq[i], q1.copy(ARMS[L][i].quaternion), grab);
        }
        if (w < 0.99) for (let i = 0; i < 3; i++) ARMS[L][i].quaternion.slerpQuaternions(hq[i], q1.copy(ARMS[L][i].quaternion), w);
        c.fist(L, mix(own.serve * -0.1, 0.6, grab) * w);
      }
      // No joint of it snaps, however the hand's way changes in the middle of a stroke
      for (let i = 0; i < 3; i++) {
        const joint = ARMS[L][i].quaternion;
        if (begun && armWas === L) joint.copy(lq[i].rotateTowards(joint, dt * 20));
        lq[i].copy(joint);
      }
      armWas = L;
      c.update();

      // --- The racket as one more bone
      group.updateMatrix();
      const e = m.multiplyMatrices(inv.copy(group.matrix).invert(), f.racket.matrix).elements;
      for (let y = 0; y < 3; y++) for (let x = 0; x < 4; x++) rows[slot * 12 + y * 4 + x] = e[x * 4 + y];
      body.lift = own.lift + (wild && c.life ? Math.max(0, c.life.hipsY) * K : 0);
      begun = true;
    }
    const q1 = Q(), lq = [Q(), Q(), Q()];
    let armWas = '';

    const eye = V();
    const body = {
      size, bones, group, mesh: c.mesh, material: c.material, loose: [], character: c, lift: 0, short: 0, long: 0, triangles: meshes[far ? 1 : 0].index.count / 3,
      follow,
      cut() { begun = own.glad = false; },
      detail(camera) {
        const part = 0.9 * K * group.parent.scale.x / (eye.setFromMatrixPosition(camera.matrixWorld).distanceTo(group.getWorldPosition(a)) * Math.tan(camera.fov * Math.PI / 360));
        body.warm(part > (c.mesh.geometry === meshes[0] ? 0.17 : 0.20));
      },
      warm(near) { c.mesh.geometry = meshes[near ? 0 : 1]; },
      dispose() { for (const g of meshes) g.dispose(); c.dispose(); },
    };
    return body;
  }

  window.SH_TENNIS_FIGURE = { createFigure, standOf };
})();
