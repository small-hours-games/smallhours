// Small Hours Tennis: the night stadium around the court, filling the whole TV.
// Everything the players need to know is part of the place: the score on a stadium board above
// the far stand, calls in lights in front of the crowd. The court is one shader (surface, lines,
// player shadows, bounce rings and the reflection of the LED boards), so the floor, which covers
// most of the picture, is drawn once and not in layers.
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

    // --- The court.
    const V3 = c => new THREE.Color(c);
    const courtU = {
      uTime: time, uCheer: cheer, uScroll: scroll,
      uLed: { value: ledTex },
      uHalf: { value: new THREE.Vector2(halfW, halfL) },
      uCourt: { value: V3('#1a7fe0') }, uSurround: { value: V3('#3f2fa6') }, uFloor: { value: V3('#0c1540') }, uFog: { value: V3(FOG) },
      uLedX: { value: ledX }, uLedH: { value: BOARD_H },
      uP: { value: [new THREE.Vector3(), new THREE.Vector3()] },      // x, z, height above ground
      uSide: { value: [V3('#38bdf8'), V3('#fb7185')] },
      uBall: { value: new THREE.Vector4(0, 0, 0, 0) },                // x, y, z, shown
      uRing: { value: [0, 1, 2].map(() => new THREE.Vector4(0, 0, 1, 0)) }, // x, z, progress, in/out
    };
    const court = new THREE.Mesh(new THREE.PlaneGeometry(62, 84).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      uniforms: courtU,
      vertexShader: 'varying vec3 vW; void main(){ vW = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0); }',
      fragmentShader: `
        uniform float uTime, uCheer, uScroll, uLedX, uLedH; uniform sampler2D uLed; uniform vec2 uHalf;
        uniform vec3 uCourt, uSurround, uFloor, uFog; uniform vec3 uP[2]; uniform vec3 uSide[2]; uniform vec4 uBall; uniform vec4 uRing[3];
        varying vec3 vW;
        float inside(vec2 p, vec2 h, float aa){ vec2 d = abs(p) - h; return 1.0 - smoothstep(-aa, aa, max(d.x, d.y)); }
        void main(){
          vec2 p = vW.xz; float aa = max(fwidth(p.x), fwidth(p.y)) * 0.75;
          vec3 toEye = cameraPosition - vW; float dist = length(toEye); vec3 v = toEye / dist;
          float inCourt = inside(p, uHalf, aa);
          float inSurround = inside(p, uHalf + vec2(p.x > 0.0 ? 8.5 : 4.45, 4.75), aa);
          vec3 c = mix(uFloor, uSurround, inSurround); c = mix(c, uCourt, inCourt);
          // Floodlight pools: bright in the middle of each half, falling off to the stands.
          vec2 q = vec2(p.x * 0.085, (abs(p.y) - 6.0) * 0.075);
          c *= 0.62 + 0.62 * exp(-dot(q, q));
          // Lines, a little wider than real so they stay clean on a sofa-distance TV, with a soft glow.
          vec2 a = abs(p); float hw = 0.055;
          float d = abs(max(a.x - uHalf.x, a.y - uHalf.y));
          if (a.x < uHalf.x && a.y < uHalf.y) { d = min(d, abs(a.y - 6.4)); if (a.y < 6.4) d = min(d, a.x); }
          float line = 1.0 - smoothstep(hw - aa, hw + aa, d);
          c = mix(c, vec3(0.93, 0.97, 1.0) * 1.08, line);
          c += vec3(0.22, 0.42, 0.75) * exp(-d * 7.0) * 0.2 * inSurround;
          // The glossy floor mirrors the LED boards on the far side.
          vec3 r = reflect(-v, vec3(0.0, 1.0, 0.0));
          float t = (uLedX - vW.x) / min(r.x, -0.001); float hy = r.y * t;
          float hit = smoothstep(uLedH * 1.25, uLedH * 0.75, hy) * step(0.0, t);
          vec3 led = texture2D(uLed, vec2(0.5 - (vW.z + r.z * t) / 20.0 + 0.325 + uScroll, clamp(hy / uLedH, 0.02, 0.98)), 2.5).rgb;
          float gloss = mix(0.34, 0.2, inCourt) * (1.0 - line) * (1.0 + uCheer);
          c += led * hit * gloss * exp(-t * 0.07);
          // Shadows and side rings under the players.
          for (int i = 0; i < 2; i++) {
            vec2 o = p - uP[i].xy; float k = 1.0 / (1.0 + uP[i].z * 1.2);
            float sh = exp(-dot(o * vec2(1.5, 1.9), o * vec2(1.5, 1.9)) * 1.5) * 0.62 * k;
            c *= 1.0 - sh;
            float ring = abs(length(o) - 1.0);
            c += uSide[i] * ((1.0 - smoothstep(0.03, 0.03 + aa * 2.0, ring)) * 0.8 + exp(-ring * 9.0) * 0.28);
          }
          vec2 bo = p - uBall.xz; float br = 0.2 + uBall.y * 0.045;
          c *= 1.0 - uBall.w * 0.7 / (1.0 + uBall.y * 0.35) * (1.0 - smoothstep(br * 0.55, br * 1.25, length(bo)));
          for (int i = 0; i < 3; i++) {
            float pr = uRing[i].z; if (pr >= 1.0) continue;
            float w = abs(length(p - uRing[i].xy) - (0.2 + pr * 1.15));
            c += mix(vec3(1.0, 0.18, 0.24), vec3(1.0, 0.8, 0.1), uRing[i].w) * (1.0 - smoothstep(0.03, 0.12, w)) * (1.0 - pr) * 1.3;
          }
          c = mix(c, uFog, smoothstep(34.0, 95.0, dist));
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
        }`,
    }));
    scene.add(court);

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
    const solid = SH.toon.merge(THREE, set, toon);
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
    const crowd = new THREE.InstancedMesh(fanGeometry(new THREE.CylinderGeometry(0.17, 0.27, 0.62, 6, 1, true), new THREE.IcosahedronGeometry(0.21, 1)), new THREE.ShaderMaterial({
      uniforms: { uTime: time, uCheer: cheer, uFog: { value: V3(FOG) } },
      vertexShader: `
        attribute float glow; attribute vec3 aShirt, aSkin; attribute float aBeat; uniform float uTime, uCheer;
        varying vec3 vC;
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
          vC = c;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: 'varying vec3 vC; void main(){ gl_FragColor = vec4(vC, 1.0);\n#include <colorspace_fragment>\n}',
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
    scene.add(crowd);

    // The row in front of the camera: dark shapes edged by the floodlights. It gives the picture
    // depth and makes the sofa feel like a seat in the stadium.
    const ROW = 9;
    const front = new THREE.InstancedMesh(fanGeometry(new THREE.CapsuleGeometry(0.3, 0.3, 6, 20), new THREE.SphereGeometry(0.21, 24, 18)), new THREE.ShaderMaterial({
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
      dummy.position.set(17.6 + rand() * 0.3, 2.5 + rand() * 0.28, (i - (ROW - 1) / 2) * 1.12 + (rand() - 0.5) * 0.3);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(1.75);
      dummy.updateMatrix();
      front.setMatrixAt(i, dummy.matrix);
    }
    front.frustumCulled = false;
    scene.add(front);

    // --- Sky: a night city, stars and the moon from the logo. Drawn last, only where nothing covers it.
    const sky = new THREE.Mesh(new THREE.SphereGeometry(110, 32, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, uniforms: { uTime: time },
      vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }',
      fragmentShader: `uniform float uTime; varying vec3 vD;
        float h1(float n){ return fract(sin(n * 127.1) * 43758.5453); }
        float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        void main(){
          vec3 d = normalize(vD); float az = atan(d.z, -d.x), el = d.y;
          vec3 c = mix(vec3(0.17, 0.065, 0.3), vec3(0.008, 0.018, 0.075), smoothstep(-0.02, 0.32, el));
          c += vec3(0.32, 0.09, 0.2) * exp(-max(el, 0.0) * 17.0) * 0.55;
          vec2 g = vec2(az, el) * 95.0; vec2 id = floor(g); float r = h2(id);
          vec2 o = fract(g) - 0.5 - (vec2(h2(id + 3.1), h2(id + 7.7)) - 0.5) * 0.6;
          c += vec3(0.8, 0.88, 1.0) * step(0.93, r) * smoothstep(0.16, 0.02, length(o)) * (0.55 + 0.45 * sin(uTime * 1.7 + r * 90.0)) * smoothstep(0.03, 0.12, el);
          vec2 m = vec2(az - 0.43, el - 0.155); float md = length(m), bite = length(m - vec2(0.018, 0.014));
          float moon = smoothstep(0.0375, 0.036, md) * smoothstep(0.0305, 0.032, bite);
          c = mix(c, vec3(1.0, 0.72, 0.1), moon) + vec3(0.5, 0.33, 0.08) * exp(-md * 17.0) * 0.32;
          float b = floor(az * 26.0); float top = 0.012 + 0.075 * h1(b) * h1(b + 9.0);
          if (el < top) { vec2 w = vec2(az * 26.0 * 5.0, el * 210.0); vec2 wi = floor(w), wf = fract(w);
            float on = step(0.72, h2(wi)) * step(0.25, wf.x) * step(wf.x, 0.75) * step(0.3, wf.y) * step(wf.y, 0.75);
            c = vec3(0.012, 0.018, 0.07) + mix(vec3(0.9, 0.6, 0.2), vec3(0.35, 0.6, 1.0), h2(wi + 5.0)) * on * 0.42; }
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
        }`,
    }));
    sky.renderOrder = 5;
    sky.frustumCulled = false;
    scene.add(sky);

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
      get calling() { return callLeft > 0; },
      /** 0..1: how much the crowd gets up. It settles by itself. */
      cheer(v) { excite = Math.max(excite, v); },
      hotTrail(hot) { trailMat.uniforms.uColor.value.set(hot ? '#ff9d2e' : '#dfff00'); },
      update(dt, info) {
        time.value += dt;
        excite = Math.max(0, excite - dt * 0.55);
        cheer.value += (Math.min(1, excite) - cheer.value) * Math.min(1, dt * 8);
        scroll.value = (scroll.value + dt * 0.012) % 1;
        info.players.forEach((a, i) => courtU.uP.value[i].set(a.pos.x, a.pos.z, a.lift || 0));
        courtU.uBall.value.set(info.ball.x, info.ball.y, info.ball.z, 1);
        info.rings.forEach((r, i) => courtU.uRing.value[i].set(r.x, r.z, r.life > 0 ? 1 - r.life / r.full : 1, r.good ? 1 : 0));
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
