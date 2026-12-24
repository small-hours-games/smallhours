// Small Hours Tennis: the night stadium around the court, filling the whole TV.
// Everything the players need to know is part of the place: the score on a stadium board above
// the far stand, calls in lights in front of the crowd.
// On an Android TV the cost is the pixels, not the triangles: one full-screen shader with noise,
// exp() and a texture took 20 ms a frame (measured). So whatever covers much of the picture (floor,
// sky) gets its colour per vertex, and per-pixel work stays inside small shapes: lines, shadows,
// rings, and the strip of floor where the LED boards are reflected.
(function () {
  'use strict';

  const FOG = 0x0d1640;
  const FAR_BOARD_X = 4.6;   // LED boards stand this far outside the sideline
  const BOARD_H = 1.25;

  function createTennisArena(THREE, { scene, renderer, halfW, halfL, netH }) {
    const S = SH.stage3d;
    const aniso = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    const rand = S.seeded(11);
    const toon = SH.toon.material(THREE, { rim: '#5b7cff' });
    const owned = []; // textures held only by shader uniforms; stage3d.dispose does not see them
    const time = { value: 0 };
    const cheer = { value: 0 };
    const scroll = { value: 0 };

    scene.background = new THREE.Color(FOG);
    scene.fog = new THREE.Fog(FOG, 34, 95);

    // --- LED adverts: also what the court reflects.
    const ledTex = S.canvasTexture(THREE, 2048, 128, (ctx, art) => {
      const panels = ['#0b1530', '#1d2f7a', '#0b1530', '#4a2a8f'];
      panels.forEach((c, i) => { ctx.fillStyle = c; ctx.fillRect(i * 512, 0, 512, 128); });
      S.drawFanStrip(ctx, 0, 0, 2048, 7, 4);
      S.drawFanStrip(ctx, 0, 121, 2048, 7, 4);
      if (!art.logo) return;
      for (let i = 0; i < 4; i++) ctx.drawImage(art.logo, i * 512 + 86, 26, 340, 78);
    });
    ledTex.wrapS = THREE.RepeatWrapping;
    ledTex.anisotropy = aniso;
    owned.push(ledTex);
    const ledX = -(halfW + FAR_BOARD_X);
    const ledMat = new THREE.ShaderMaterial({
      uniforms: { map: { value: ledTex }, uScroll: scroll, uCheer: cheer },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform sampler2D map; uniform float uScroll, uCheer; varying vec2 vUv;
        void main(){ gl_FragColor = vec4(texture2D(map, vec2(vUv.x + uScroll, vUv.y)).rgb * (1.15 + 0.5 * uCheer), 1.0);
        #include <colorspace_fragment>
        }`,
    });
    function led(len, x, z, turn, repeat) {
      const g = new THREE.PlaneGeometry(len, BOARD_H);
      const uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * repeat);
      const m = new THREE.Mesh(g, ledMat);
      m.position.set(x, BOARD_H / 2, z);
      m.rotation.y = turn;
      scene.add(m);
    }
    led(33, ledX, 0, Math.PI / 2, 33 / 20);
    led(13.6, -2.4, halfL + 4.9, Math.PI, 13.6 / 20);
    led(13.6, -2.4, -(halfL + 4.9), 0, 13.6 / 20);

    // --- The floor: coloured per vertex, drawn after everything that can cover it.
    const V3 = c => new THREE.Color(c);
    const fogC = V3(FOG), tmpC = new THREE.Color();
    const floorMat = new THREE.ShaderMaterial({
      // tint is already sRGB, so a pixel costs nothing but its interpolation
      vertexShader: 'attribute vec3 tint; varying mediump vec3 vC; void main(){ vC = tint; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying mediump vec3 vC; void main(){ gl_FragColor = vec4(vC, 1.0); }',
    });
    function floor(x0, x1, z0, z1, nx, nz, color, y) {
      const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0, nx, nz).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, y, (z0 + z1) / 2);
      const at = g.attributes.position, tint = new Float32Array(at.count * 3), base = V3(color);
      for (let i = 0; i < at.count; i++) {
        // Floodlight pools: bright in the middle of each half, falling off to the stands.
        const x = at.getX(i), z = at.getZ(i), qx = x * 0.085, qz = (Math.abs(z) - 6) * 0.075;
        tmpC.copy(base).multiplyScalar(0.62 + 0.62 * Math.exp(-qx * qx - qz * qz));
        tmpC.lerp(fogC, Math.max(0, Math.min(1, (Math.hypot(x - 22, z) - 34) / 61)));
        tmpC.convertLinearToSRGB().toArray(tint, i * 3);
      }
      g.setAttribute('tint', new THREE.BufferAttribute(tint, 3));
      const m = new THREE.Mesh(g, floorMat);
      m.renderOrder = 4 - y;
      scene.add(m);
    }
    const SX0 = -(halfW + 4.45), SX1 = halfW + 8.5, SZ = halfL + 4.75;
    floor(-halfW, halfW, -halfL, halfL, 10, 28, '#1a7fe0', 0);
    floor(SX0, SX1, -SZ, SZ, 16, 28, '#3f2fa6', -0.02);
    floor(-31, 31, -42, 42, 12, 16, '#0c1540', -0.04);

    // Everything painted on the floor lies flat, see-through and in a fixed order.
    function decal(geometry, material, order) {
      material.transparent = true;
      material.depthWrite = false;
      const m = new THREE.Mesh(geometry, material);
      m.renderOrder = 5 + order * 0.1;
      m.position.y = 0.01 + order * 0.004;
      m.frustumCulled = false;
      scene.add(m);
      return m;
    }
    const FLAT = 'varying vec2 vP; void main(){ vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
    const flat = (w, d) => new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2);

    // The glossy floor mirrors the LED boards. Seen from the camera's height the picture ends
    // within a few metres of the boards, so only that strip is drawn.
    const REFL = 5.8;
    const mirror = decal(flat(REFL, 33), new THREE.ShaderMaterial({
      blending: THREE.AdditiveBlending,
      uniforms: { uLed: { value: ledTex }, uScroll: scroll, uCheer: cheer, uLedX: { value: ledX }, uLedH: { value: BOARD_H } },
      vertexShader: 'varying vec3 vW; void main(){ vW = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0); }',
      fragmentShader: `uniform sampler2D uLed; uniform float uScroll, uCheer, uLedX, uLedH; varying vec3 vW;
        void main(){ vec3 r = vW - cameraPosition; float t = (uLedX - vW.x) / r.x; float hy = -r.y * t / uLedH;
        vec3 led = texture2D(uLed, vec2(0.825 - (vW.z + r.z * t) / 20.0 + uScroll, clamp(hy, 0.02, 0.98)), 1.5).rgb;
        gl_FragColor = vec4(led, smoothstep(1.25, 0.75, hy) * (0.3 + 0.3 * uCheer));
        #include <colorspace_fragment>
        }`,
    }), 0);
    mirror.position.x = ledX + REFL / 2 + 0.05;

    // Lines, a little wider than real so they stay clean from the sofa, with a soft glow beside them.
    const LINE_W = 0.055, GLOW_W = 0.42, lineP = [], lineQ = [], lineI = [];
    function line(x0, z0, x1, z1) {
      const alongX = z0 === z1, n = lineP.length / 3, e = LINE_W;
      for (const [end, side] of [[0, -1], [0, 1], [1, -1], [1, 1]]) {
        const x = alongX ? (end ? x1 + e : x0 - e) : x0 + side * GLOW_W;
        const z = alongX ? z0 + side * GLOW_W : (end ? z1 + e : z0 - e);
        lineP.push(x, 0, z);
        lineQ.push(side * GLOW_W);
      }
      lineI.push(n, n + 1, n + 2, n + 2, n + 1, n + 3);
    }
    line(-halfW, -halfL, halfW, -halfL); line(-halfW, halfL, halfW, halfL);
    line(-halfW, -halfL, -halfW, halfL); line(halfW, -halfL, halfW, halfL);
    line(-halfW, -6.4, halfW, -6.4); line(-halfW, 6.4, halfW, 6.4); line(0, -6.4, 0, 6.4);
    const lineG = new THREE.BufferGeometry();
    lineG.setAttribute('position', new THREE.Float32BufferAttribute(lineP, 3));
    lineG.setAttribute('across', new THREE.Float32BufferAttribute(lineQ, 1));
    lineG.setIndex(lineI);
    decal(lineG, new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      vertexShader: 'attribute float across; varying float vA; void main(){ vA = across; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying float vA; void main(){ float d = abs(vA), aa = fwidth(vA) * 0.75;
        float core = 1.0 - smoothstep(${LINE_W} - aa, ${LINE_W} + aa, d), g = max(0.0, 1.0 - d / ${GLOW_W});
        gl_FragColor = vec4(mix(vec3(0.35, 0.62, 1.0), vec3(1.0), core), max(core, g * g * 0.2));
        #include <colorspace_fragment>
        }`,
    }), 1);

    // Shadow and side ring under each player
    const under = ['#38bdf8', '#fb7185'].map(color => decal(flat(3.2, 3.2), new THREE.ShaderMaterial({
      uniforms: { uSide: { value: V3(color) }, uLift: { value: 0 } },
      vertexShader: FLAT,
      fragmentShader: `uniform vec3 uSide; uniform float uLift; varying vec2 vP;
        void main(){ float r = length(vP), e = max(0.0, 1.0 - dot(vP * vec2(1.0, 1.25), vP * vec2(1.0, 1.25)));
        float ring = abs(r - 1.0), aa = fwidth(r), line = 1.0 - smoothstep(0.03, 0.03 + aa * 2.0, ring);
        float glow = max(0.0, 1.0 - ring * 2.4); glow *= glow * 0.35;
        float sh = e * e * 0.62 / (1.0 + uLift * 1.2), lit = max(line * 0.9, glow);
        gl_FragColor = vec4(mix(vec3(0.004, 0.006, 0.03), uSide * 1.2, lit / max(0.001, lit + sh * (1.0 - lit))), lit + sh * (1.0 - lit));
        #include <colorspace_fragment>
        }`,
    }), 2));
    const ballShade = decal(flat(1, 1), new THREE.ShaderMaterial({
      uniforms: { uA: { value: 0 } },
      vertexShader: FLAT,
      fragmentShader: 'uniform float uA; varying vec2 vP; void main(){ gl_FragColor = vec4(0.0, 0.005, 0.03, uA * smoothstep(0.5, 0.2, length(vP))); }',
    }), 3);
    const bounce = [0, 1, 2].map(() => decal(flat(3, 3), new THREE.ShaderMaterial({
      blending: THREE.AdditiveBlending,
      uniforms: { uT: { value: 1 }, uColor: { value: V3('#ffd21a') } },
      vertexShader: FLAT,
      fragmentShader: `uniform float uT; uniform vec3 uColor; varying vec2 vP;
        void main(){ float w = abs(length(vP) - 0.2 - uT * 1.15); gl_FragColor = vec4(uColor * 1.3, (1.0 - smoothstep(0.03, 0.12, w)) * (1.0 - uT));
        #include <colorspace_fragment>
        }`,
    }), 4));
    const GOOD = V3('#ffd21a'), BAD = V3('#ff4d5e');

    // --- Solid set pieces, merged into one mesh: tiers, board legs, posts, umpire's chair, masts.
    const set = new THREE.Group();
    const lam = color => new THREE.MeshLambertMaterial({ color });
    const lamp = color => new THREE.MeshBasicMaterial({ color });
    const mats = { tier: lam('#1a2558'), wall: lam('#121b45'), steel: lam('#2a376f'), dark: lam('#0c1436'), white: lam('#f8fafc'), sun: lamp('#facc15'), sky: lamp('#38bdf8'), lit: lamp('#eef6ff') };
    function box(w, h, d, mat, x, y, z) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      set.add(m);
      return m;
    }
    const seats = [];
    const TIER = 1.02, RISE = 0.66;
    function stand(len, rows, x, z, nx, nz) {
      for (let r = 0; r < rows; r++) {
        const off = r * TIER, h = 1.15 + r * RISE;
        const cx = x - nx * (off + TIER / 2), cz = z - nz * (off + TIER / 2);
        box(nx ? TIER : len, h, nx ? len : TIER, r % 2 ? mats.tier : mats.wall, cx, h / 2, cz);
        for (let k = -len / 2 + 0.6; k < len / 2 - 0.4; k += 0.98) {
          if (rand() < 0.07) continue; // an empty seat
          const j = k + (rand() - 0.5) * 0.25;
          seats.push({ x: cx + (nz ? j : 0), y: h, z: cz + (nx ? j : 0), s: 0.92 + rand() * 0.22, turn: Math.atan2(nx, nz) });
        }
      }
    }
    stand(46, 8, ledX - 0.5, 0, 1, 0);
    stand(15, 8, -3.2, halfL + 5.6, 0, -1);
    stand(15, 8, -3.2, -(halfL + 5.6), 0, 1);
    box(0.3, 1.3, 33.4, mats.dark, ledX - 0.18, 0.65, 0);

    // Net posts, tape and centre strap
    for (const s of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, netH + 0.14, 12), mats.steel);
      post.position.set(s * (halfW + 0.6), (netH + 0.14) / 2, 0);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 10), mats.sky);
      cap.position.set(s * (halfW + 0.6), netH + 0.16, 0);
      set.add(post, cap);
    }
    box(halfW * 2 + 1.2, 0.09, 0.08, mats.white, 0, netH, 0);
    box(0.13, netH, 0.07, mats.white, 0, netH / 2, 0);

    // Umpire's chair on the far side
    const ux = -(halfW + 1.9);
    box(0.09, 1.75, 0.09, mats.steel, ux - 0.35, 0.87, -0.35); box(0.09, 1.75, 0.09, mats.steel, ux - 0.35, 0.87, 0.35);
    box(0.09, 1.75, 0.09, mats.steel, ux + 0.35, 0.87, -0.35); box(0.09, 1.75, 0.09, mats.steel, ux + 0.35, 0.87, 0.35);
    box(0.95, 0.12, 0.95, mats.sun, ux, 1.78, 0); box(0.12, 0.9, 0.95, mats.steel, ux - 0.42, 2.25, 0);
    const ump = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.34, 6, 14), mats.white);
    ump.position.set(ux, 2.25, 0);
    const umpHead = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 12), lam('#f2b98f'));
    umpHead.position.set(ux, 2.88, 0);
    const umpCap = new THREE.Mesh(new THREE.SphereGeometry(0.26, 16, 6, 0, Math.PI * 2, 0, Math.PI / 2), lam('#7c5cff'));
    umpCap.position.set(ux, 2.92, 0);
    set.add(ump, umpHead, umpCap);

    // Scoreboard frame and legs
    const SB = { x: ledX - 9.4, y: 10.05, w: 17.2, h: 4.84 };
    box(0.5, SB.h + 0.7, SB.w + 0.7, mats.dark, SB.x - 0.32, SB.y, 0);
    box(0.52, 0.12, SB.w + 0.9, mats.sun, SB.x - 0.3, SB.y + SB.h / 2 + 0.4, 0);
    for (const s of [-1, 1]) box(0.5, 9, 0.5, mats.steel, SB.x - 0.5, 4.5, s * 6.4);

    // Floodlight masts at the far corners
    const lamps = [];
    for (const s of [-1, 1]) {
      const mx = ledX - 7.5, mz = s * 19.5;
      box(0.45, 12, 0.45, mats.steel, mx, 6, mz);
      const head = box(0.4, 2.1, 3.6, mats.dark, mx, 12.6, mz);
      head.rotation.z = -0.25;
      for (let a = 0; a < 2; a++) for (let b = 0; b < 4; b++) box(0.2, 0.62, 0.62, mats.lit, mx + 0.26 + a * 0.18, 12.15 + a * 0.85, mz - 1.28 + b * 0.85);
      lamps.push(new THREE.Vector3(mx + 0.9, 12.6, mz));
    }
    // Nothing here moves, so its light is worked out once, per vertex.
    const solid = SH.toon.merge(THREE, set, floorMat).children[0];
    SH.toon.lightOnce(THREE, solid.geometry);
    solid.renderOrder = 2; // after the players and the crowd that stand in front of it
    solid.matrixAutoUpdate = false;
    scene.add(solid);

    // --- The crowd: real little figures that bounce when the point is good. One draw call.
    function fanGeometry(body, head) {
      const fan = new THREE.Group();
      const torso = new THREE.Mesh(body, lamp('#ffffff')); // glow 1 marks the shirt, 0 the skin
      torso.position.y = 0.31;
      const face = new THREE.Mesh(head, lam('#ffffff'));
      face.position.y = 0.8;
      fan.add(torso, face);
      return SH.toon.merge(THREE, fan, toon).children[0].geometry;
    }
    const shirts = ['#38bdf8', '#a78bfa', '#fb7185', '#facc15', '#3b4f9e', '#33448c', '#4a5fb5', '#2c3b7c', '#56409c'];
    const skins = ['#f6cfa8', '#e0a47a', '#b97a50', '#7d4f35'];
    const aShirt = new Float32Array(seats.length * 3), aSkin = new Float32Array(seats.length * 3), aBeat = new Float32Array(seats.length);
    const crowd = new THREE.InstancedMesh(fanGeometry(new THREE.CylinderGeometry(0.17, 0.27, 0.62, 6, 1, true), new THREE.SphereGeometry(0.21, 7, 5)), new THREE.ShaderMaterial({
      uniforms: { uTime: time, uCheer: cheer, uFog: { value: V3(FOG) } },
      vertexShader: `
        attribute float glow; attribute vec3 aShirt, aSkin; attribute float aBeat; uniform float uTime, uCheer;
        varying mediump vec3 vC;
        void main(){
          vec3 p = position; float t = uTime * (5.0 + aBeat * 3.0) + aBeat * 40.0;
          float up = abs(sin(t)) * (0.05 + 0.5 * uCheer) + max(0.0, sin(uTime * 0.7 + aBeat * 60.0) - 0.9) * 1.6;
          p.y += up * step(0.25, p.y + glow); p.x += sin(t * 0.5) * 0.05 * p.y;
          vec4 w = instanceMatrix * vec4(p, 1.0);
          vec3 n = mat3(instanceMatrix) * normal;
          // Lit from the court side and from above.
          float lit = 0.36 + 0.4 * max(0.0, n.y) + 0.34 * max(0.0, dot(n, normalize(vec3(-w.x, 3.0, -w.z * 0.3))));
          vec3 c = mix(aSkin, aShirt, glow) * lit;
          // Camera flashes when something happens.
          c += vec3(0.9, 0.95, 1.0) * step(0.985 - 0.02 * uCheer, fract(sin(floor(uTime * 9.0) + aBeat * 917.0) * 437.5)) * uCheer * 2.0;
          vC = pow(c, vec3(0.4545));
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: 'varying mediump vec3 vC; void main(){ gl_FragColor = vec4(vC, 1.0); }',
    }), seats.length);
    const dummy = new THREE.Object3D(), col = new THREE.Color();
    seats.forEach((f, i) => {
      dummy.position.set(f.x, f.y, f.z);
      dummy.rotation.set(0, f.turn, 0);
      dummy.scale.setScalar(f.s);
      dummy.updateMatrix();
      crowd.setMatrixAt(i, dummy.matrix);
      const bright = rand() < 0.34;
      col.set(shirts[Math.floor(rand() * 4) + (bright ? 0 : 4 + Math.floor(rand() * 1.3))] || shirts[5]).toArray(aShirt, i * 3);
      col.set(skins[Math.floor(rand() * skins.length)]).toArray(aSkin, i * 3);
      aBeat[i] = rand();
    });
    crowd.geometry.setAttribute('aShirt', new THREE.InstancedBufferAttribute(aShirt, 3));
    crowd.geometry.setAttribute('aSkin', new THREE.InstancedBufferAttribute(aSkin, 3));
    crowd.geometry.setAttribute('aBeat', new THREE.InstancedBufferAttribute(aBeat, 1));
    crowd.frustumCulled = false;
    crowd.renderOrder = 1;
    scene.add(crowd);

    // The row in front of the camera: dark shapes edged by the floodlights. It gives the picture
    // depth and makes the sofa feel like a seat in the stadium.
    const ROW = 9;
    const front = new THREE.InstancedMesh(fanGeometry(new THREE.CapsuleGeometry(0.3, 0.3, 3, 14), new THREE.SphereGeometry(0.21, 20, 12)), new THREE.ShaderMaterial({
      uniforms: { uTime: time, uCheer: cheer },
      vertexShader: `
        uniform float uTime, uCheer; varying vec3 vN, vV;
        void main(){
          float id = instanceMatrix[3].z; vec4 w = instanceMatrix * vec4(position, 1.0);
          w.y += abs(sin(uTime * 6.0 + id * 3.0)) * 0.3 * uCheer + sin(uTime * 1.3 + id * 5.0) * 0.015;
          vN = mat3(instanceMatrix) * normal; vV = cameraPosition - w.xyz;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: `varying vec3 vN, vV;
        void main(){ vec3 n = normalize(vN); float rim = 1.0 - max(0.0, dot(n, normalize(vV)));
        gl_FragColor = vec4(vec3(0.007, 0.012, 0.05) + vec3(0.22, 0.34, 0.95) * smoothstep(0.55, 1.0, rim) * smoothstep(-0.2, 0.9, n.y) * 0.75, 1.0);
        #include <colorspace_fragment>
        }`,
    }), ROW);
    for (let i = 0; i < ROW; i++) {
      dummy.position.set(17.6 + rand() * 0.3, 5.3 + rand() * 0.28, (i - (ROW - 1) / 2) * 1.12 + (rand() - 0.5) * 0.3);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(1.75);
      dummy.updateMatrix();
      front.setMatrixAt(i, dummy.matrix);
    }
    front.frustumCulled = false;
    front.renderOrder = -1;
    scene.add(front);

    // --- Sky: gradient per vertex, stars as points, moon and skyline as small pictures.
    const skyG = new THREE.SphereGeometry(110, 24, 40, 0, Math.PI * 2, 0, Math.PI * 0.56);
    const skyAt = skyG.attributes.position, skyTint = new Float32Array(skyAt.count * 3);
    const low = new THREE.Color().setRGB(0.17, 0.065, 0.3), high = new THREE.Color().setRGB(0.008, 0.018, 0.075);
    for (let i = 0; i < skyAt.count; i++) {
      const el = skyAt.getY(i) / 110, t = Math.max(0, Math.min(1, (el + 0.02) / 0.34)), warm = Math.exp(-Math.max(el, 0) * 17) * 0.55;
      tmpC.copy(low).lerp(high, t * t * (3 - 2 * t));
      tmpC.r += 0.32 * warm; tmpC.g += 0.09 * warm; tmpC.b += 0.2 * warm;
      tmpC.convertLinearToSRGB().toArray(skyTint, i * 3);
    }
    skyG.setAttribute('tint', new THREE.BufferAttribute(skyTint, 3));
    const skyMat = floorMat.clone();
    skyMat.side = THREE.BackSide;
    const sky = new THREE.Mesh(skyG, skyMat);
    sky.renderOrder = 4.5;
    sky.frustumCulled = false;
    scene.add(sky);

    const onSky = (az, el, r) => new THREE.Vector3(-Math.cos(az) * Math.cos(el) * r, Math.sin(el) * r, Math.sin(az) * Math.cos(el) * r);
    const STARS = 420, starP = new Float32Array(STARS * 3), starS = new Float32Array(STARS);
    for (let i = 0; i < STARS; i++) {
      onSky((rand() - 0.5) * 3.8, 0.05 + rand() * 0.5, 107).toArray(starP, i * 3);
      starS[i] = rand();
    }
    const starG = new THREE.BufferGeometry();
    starG.setAttribute('position', new THREE.BufferAttribute(starP, 3));
    starG.setAttribute('seed', new THREE.BufferAttribute(starS, 1));
    const px = { value: 1 };
    const stars = new THREE.Points(starG, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uTime: time, uPx: px },
      vertexShader: 'attribute float seed; uniform float uTime, uPx; varying float vA; void main(){ vA = 0.45 + 0.4 * sin(uTime * 1.7 + seed * 90.0); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_PointSize = uPx * (3.0 + 3.6 * seed * seed); }',
      fragmentShader: 'varying float vA; void main(){ gl_FragColor = vec4(0.9, 0.94, 1.0, vA * smoothstep(0.5, 0.2, length(gl_PointCoord - 0.5))); }',
    }));
    stars.renderOrder = 4.6;
    stars.frustumCulled = false;
    scene.add(stars);

    const moonTex = S.canvasTexture(THREE, 256, 256, ctx => S.drawMoon(ctx, 128, 128, 92, '#ffd84a'));
    const moon = new THREE.Mesh(new THREE.PlaneGeometry(11.5, 11.5), new THREE.MeshBasicMaterial({ map: moonTex, transparent: true, depthWrite: false, fog: false }));
    moon.position.copy(onSky(0.43, 0.115, 105));
    moon.lookAt(0, 7, 0);
    moon.renderOrder = 4.7;
    scene.add(moon);

    const cityTex = S.canvasTexture(THREE, 1024, 128, ctx => {
      const pick = S.seeded(5);
      for (let x = 0; x < 1024;) {
        const w = 26 + Math.floor(pick() * 34), h = 18 + pick() * pick() * 104;
        ctx.fillStyle = '#10183f';
        ctx.fillRect(x, 128 - h, w - 3, h);
        for (let wx = x + 5; wx < x + w - 9; wx += 8) for (let wy = 134 - h; wy < 122; wy += 9) {
          if (pick() < 0.7) continue;
          ctx.fillStyle = pick() < 0.6 ? '#b98a3c' : '#5f82c4';
          ctx.fillRect(wx, wy, 4, 4);
        }
        x += w;
      }
    });
    cityTex.wrapS = THREE.RepeatWrapping;
    cityTex.repeat.set(7, 1);
    const city = new THREE.Mesh(new THREE.CylinderGeometry(104, 104, 13, 40, 1, true), new THREE.MeshBasicMaterial({ map: cityTex, transparent: true, depthWrite: false, fog: false, side: THREE.BackSide }));
    city.position.y = 4;
    city.renderOrder = 4.8;
    scene.add(city);
    // The dark town below the skyline, so no sky shows under it from the high camera.
    const town = new THREE.Mesh(new THREE.CylinderGeometry(103, 103, 40, 40, 1, true), new THREE.MeshBasicMaterial({ color: '#10183f', fog: false, side: THREE.BackSide }));
    town.position.y = -22.3;
    town.renderOrder = 4.4;
    scene.add(town);

    // --- Net: a fine weave. Alpha comes from a mipmapped texture, so it fades instead of flickering.
    const netTex = S.canvasTexture(THREE, 128, 64, ctx => {
      ctx.strokeStyle = 'rgba(226, 236, 255, 0.85)';
      ctx.lineWidth = 2;
      for (let x = 0; x <= 128; x += 8) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 64); ctx.stroke(); }
      for (let y = 0; y <= 64; y += 8) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(128, y); ctx.stroke(); }
    });
    netTex.wrapS = netTex.wrapT = THREE.RepeatWrapping;
    netTex.repeat.set(9, 2);
    netTex.anisotropy = aniso;
    const net = new THREE.Mesh(new THREE.PlaneGeometry(halfW * 2 + 1.2, netH), new THREE.MeshBasicMaterial({ map: netTex, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false }));
    net.position.y = netH / 2;
    scene.add(net);

    // --- Painted glow around the lamps: the look of bloom without a second pass.
    const glowTex = S.canvasTexture(THREE, 128, 128, ctx => {
      const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 64);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.18, 'rgba(210,228,255,0.55)');
      g.addColorStop(0.5, 'rgba(130,165,255,0.14)');
      g.addColorStop(1, 'rgba(90,120,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 128, 128);
    });
    const glowMat = new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    for (const at of lamps) {
      const s = new THREE.Sprite(glowMat);
      s.position.copy(at);
      s.scale.set(11, 9, 1);
      s.renderOrder = 6;
      scene.add(s);
    }

    // --- Scoreboard: painted only when the score changes.
    const paint = { data: null, faces: {} };
    const W = 1024, H = 288;
    const boardTex = S.canvasTexture(THREE, W, H, ctx => drawBoard(ctx));
    boardTex.anisotropy = aniso;
    const boardMesh = new THREE.Mesh(new THREE.PlaneGeometry(SB.w, SB.h), new THREE.MeshBasicMaterial({ map: boardTex, fog: false }));
    boardMesh.position.set(SB.x + 0.02, SB.y, 0);
    boardMesh.rotation.y = Math.PI / 2;
    scene.add(boardMesh);

    function fitText(ctx, text, max) {
      if (ctx.measureText(text).width <= max) return text;
      let t = text;
      while (t.length > 1 && ctx.measureText(t + '…').width > max) t = t.slice(0, -1);
      return t + '…';
    }
    function drawBoard(ctx) {
      ctx.fillStyle = '#0a1233';
      ctx.fillRect(0, 0, W, H);
      const d = paint && paint.data;
      if (!d) return;
      ctx.textBaseline = 'middle';
      const winner = d.players.find(p => p.winner);
      if (winner) {
        ctx.fillStyle = winner.color;
        ctx.fillRect(0, 0, W, H);
        if (paint.faces[winner.id]) ctx.drawImage(paint.faces[winner.id], 34, 34, 220, 220);
        ctx.fillStyle = '#0a1233';
        ctx.textAlign = 'left';
        ctx.font = '700 104px Fredoka, system-ui, sans-serif';
        ctx.fillText(fitText(ctx, winner.name, 720), 286, 106);
        ctx.font = '600 66px Fredoka, system-ui, sans-serif';
        ctx.fillText('wins the match', 288, 204);
        return;
      }
      ctx.font = '600 27px Fredoka, system-ui, sans-serif';
      ctx.fillStyle = '#9fb0e6';
      ctx.textAlign = 'center';
      ctx.fillText('Games', 712, 24);
      ctx.fillText('Points', 900, 24);
      d.players.forEach((p, i) => {
        const y = 44 + i * 122;
        ctx.fillStyle = '#15225a';
        ctx.fillRect(14, y, W - 28, 112);
        ctx.fillStyle = p.color;
        ctx.fillRect(14, y, 12, 112);
        if (paint.faces[p.id]) ctx.drawImage(paint.faces[p.id], 42, y + 8, 96, 96);
        ctx.textAlign = 'left';
        ctx.fillStyle = '#ffffff';
        ctx.font = '700 66px Fredoka, system-ui, sans-serif';
        ctx.fillText(fitText(ctx, p.name, p.serving ? 400 : 470), 158, y + 59);
        if (p.serving) {
          ctx.fillStyle = '#dfff00';
          ctx.beginPath();
          ctx.arc(624, y + 56, 17, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.textAlign = 'center';
        ctx.fillStyle = '#ffffff';
        ctx.font = '700 74px Fredoka, system-ui, sans-serif';
        ctx.fillText(String(p.games), 712, y + 60);
        ctx.fillStyle = '#facc15';
        ctx.fillRect(790, y + 8, 212, 96);
        ctx.fillStyle = '#0a1233';
        ctx.font = '700 86px Fredoka, system-ui, sans-serif';
        ctx.fillText(p.points, 896, y + 61);
      });
    }
    function repaint() {
      drawBoard(boardTex.image.getContext('2d'));
      boardTex.needsUpdate = true;
    }
    function setScore(data) {
      const key = JSON.stringify(data);
      if (key === paint.key) return false;
      paint.key = key;
      paint.data = data;
      for (const p of data.players) {
        if (p.face && !(p.id in paint.faces)) {
          paint.faces[p.id] = null;
          S.image(p.face).then(img => { paint.faces[p.id] = img; repaint(); });
        }
      }
      repaint();
      return true;
    }

    // --- Calls ("Perfect topspin", "Out!") in lights in front of the far stand.
    const big = SH.toon.textSign(THREE, 34), small = SH.toon.textSign(THREE, 24);
    const signs = new THREE.Group();
    signs.position.set(ledX + 0.7, 5.0, 0);
    signs.rotation.y = Math.PI / 2;
    signs.add(big.mesh, small.mesh);
    big.mesh.renderOrder = small.mesh.renderOrder = 7;
    small.mesh.position.set(0, -1.35, 0);
    small.mesh.scale.setScalar(1.05);
    signs.visible = false;
    scene.add(signs);
    let callLeft = 0, callAge = 0, callScale = 1;
    function call(text, detail, color, large) {
      big.set(text, color || '#facc15');
      small.set(detail || '', '#ffffff');
      callScale = Math.min(large ? 2.5 : 1.35, 21 / Math.max(1, big.width));
      small.mesh.position.y = -callScale * 0.5 - 0.65;
      callLeft = 1.4;
      callAge = 0;
      signs.visible = true;
    }

    /** The match is over: the winner's name in lights above them, facing the camera. */
    function champion(name, pos, from) {
      call(`${name} wins!`, '', '#facc15', true);
      callLeft = 60;
      ballShade.visible = false;
      callScale = Math.min(1.1, 7.5 / Math.max(1, big.width));
      signs.position.set(pos.x, 4.75, pos.z);
      signs.rotation.y = Math.atan2(from.x - pos.x, from.z - pos.z);
    }

    // --- Ball trail: one ribbon that follows the flight.
    const N = 14;
    const trailPos = new THREE.BufferAttribute(new Float32Array(N * 6), 3).setUsage(THREE.DynamicDrawUsage);
    const trailGeo = new THREE.BufferGeometry();
    const along = new Float32Array(N * 4), tIdx = [];
    for (let i = 0; i < N; i++) {
      along.set([i / (N - 1), 0, i / (N - 1), 1], i * 4);
      if (i) tIdx.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1);
    }
    trailGeo.setAttribute('position', trailPos);
    trailGeo.setAttribute('uv', new THREE.BufferAttribute(along, 2));
    trailGeo.setIndex(tIdx);
    const trailMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      uniforms: { uColor: { value: V3('#dfff00') } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform vec3 uColor; varying vec2 vUv; void main(){ float e = 1.0 - abs(vUv.y * 2.0 - 1.0); gl_FragColor = vec4(uColor, (1.0 - vUv.x) * (1.0 - vUv.x) * e * 0.85);\n#include <colorspace_fragment>\n}',
    });
    const trail = new THREE.Mesh(trailGeo, trailMat);
    trail.frustumCulled = false;
    trail.visible = false;
    scene.add(trail);
    const past = Array.from({ length: N }, () => new THREE.Vector3());
    const dir = new THREE.Vector3(), eye = new THREE.Vector3(), wide = new THREE.Vector3();
    function moveTrail(on, ball, camera) {
      if (!on) { trail.visible = false; return; }
      if (!trail.visible) { for (const p of past) p.copy(ball); trail.visible = true; }
      for (let i = N - 1; i > 0; i--) past[i].copy(past[i - 1]);
      past[0].copy(ball);
      for (let i = 0; i < N; i++) {
        const a = past[Math.max(0, i - 1)], b = past[Math.min(N - 1, i + 1)];
        wide.crossVectors(dir.subVectors(a, b), eye.subVectors(camera.position, past[i])).normalize().multiplyScalar(0.19 * (1 - i / N));
        trailPos.setXYZ(i * 2, past[i].x + wide.x, past[i].y + wide.y, past[i].z + wide.z);
        trailPos.setXYZ(i * 2 + 1, past[i].x - wide.x, past[i].y - wide.y, past[i].z - wide.z);
      }
      trailPos.needsUpdate = true;
    }

    let excite = 0;
    return {
      setScore,
      call,
      champion,
      /** 0..1: how much the crowd gets up. It settles by itself. */
      cheer(v) { excite = Math.max(excite, v); },
      hotTrail(hot) { trailMat.uniforms.uColor.value.set(hot ? '#ff9d2e' : '#dfff00'); },
      update(dt, info) {
        time.value += dt;
        excite = Math.max(0, excite - dt * 0.55);
        cheer.value += (Math.min(1, excite) - cheer.value) * Math.min(1, dt * 8);
        scroll.value = (scroll.value + dt * 0.012) % 1;
        info.players.forEach((a, i) => {
          under[i].position.x = a.pos.x;
          under[i].position.z = a.pos.z;
          under[i].material.uniforms.uLift.value = a.lift || 0;
        });
        ballShade.position.x = info.ball.x;
        ballShade.position.z = info.ball.z;
        ballShade.scale.setScalar(0.5 + info.ball.y * 0.11);
        ballShade.material.uniforms.uA.value = 0.7 / (1 + info.ball.y * 0.35);
        info.rings.forEach((r, i) => {
          bounce[i].visible = r.life > 0;
          if (!bounce[i].visible) return;
          bounce[i].position.x = r.x;
          bounce[i].position.z = r.z;
          bounce[i].material.uniforms.uT.value = 1 - r.life / r.full;
          bounce[i].material.uniforms.uColor.value.copy(r.good ? GOOD : BAD);
        });
        px.value = renderer.domElement.height / 1080;
        moveTrail(info.trail, info.ball, info.camera);
        if (callLeft > 0) {
          callLeft -= dt;
          callAge += dt;
          // Pops in with a small overshoot, then fades out.
          const k = Math.min(1, callAge / 0.2), pop = k < 1 ? 1 + Math.sin(k * Math.PI) * 0.22 - (1 - k) * 0.6 : 1;
          big.mesh.scale.setScalar(callScale * pop);
          const a = Math.min(1, callLeft / 0.25);
          big.alpha(a);
          small.alpha(a);
          if (callLeft <= 0) signs.visible = false;
        }
      },
      dispose() { for (const t of owned) t.dispose(); toon.dispose(); },
    };
  }

  window.SH_TENNIS_ARENA = { createTennisArena };
})();
