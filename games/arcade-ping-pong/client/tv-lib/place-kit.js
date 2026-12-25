// Small Hours Ping Pong: building blocks for the open-air places (place-rooftop.js, place-beach.js).
// Everything that stands still is one mesh with its light worked out once; signs, lamp glows and
// people are one draw call each. Colours go straight to the screen (sRGB), which is the cheapest.
//
//   const kit = SH_PONG_PLACE_KIT.create(THREE, scene)     kit.time, kit.cheer: shared uniforms
//   const m = kit.solid(light)                             light(normal, position) -> [r, g, b]
//   m.at(x, y, z, turn, size); m.box(...); m.tube(...); m.add(geometry, colour, x, y, z, opts); m.build()
//   kit.sky(draw), kit.signs(picture, list), kit.glows(list), kit.people(list, look)
//
// Order of drawing: BACK things (sky, sea, city) come first, far to near, and never touch the depth
// buffer, so they may be as far away as they like. Then the floor, then everything else.
(function () {
  'use strict';

  const BACK = { sky: -30, far: -20, below: -15, floor: -10 };
  // Pulls a far point in front of the camera's end of sight
  const NEAR = 'gl_Position.z = min(gl_Position.z, gl_Position.w * 0.9999);';
  const SWAY = 'p.xz += vec2(sin(uTime * 1.15 + aSway.y), cos(uTime * 0.9 + aSway.y) * 0.5) * aSway.x;';

  function create(THREE, scene) {
    const time = { value: 0 }, cheer = { value: 0 }, eyes = { value: new THREE.Vector3(0, 1, 0) };
    let excite = 0, gaze = null;

    const still = o => { o.matrixAutoUpdate = false; o.updateMatrix(); o.frustumCulled = false; scene.add(o); return o; };
    const floats = (list, n) => new THREE.Float32BufferAttribute(list, n);

    function picture(w, h, draw) {
      const t = SH.stage3d.canvasTexture(THREE, w, h, draw);
      t.anisotropy = 4;
      return t;
    }
    /** The same, for shaders that pass colours straight on. One per draw function; goes away with its material. */
    const painted = new Map();
    function rawPicture(w, h, draw, mat) {
      const t = painted.get(draw) || picture(w, h, draw);
      painted.set(draw, t);
      t.colorSpace = THREE.NoColorSpace;
      mat.uniforms.uMap = { value: t };
      mat.addEventListener('dispose', () => t.dispose());
      return t;
    }

    /** Collects shapes into one mesh. opts: { r: [x, y, z] turn (z first, y last), s: [x, y, z] size, glow, sway: number or f(point) } */
    function solid(light) {
      const pos = [], tint = [], swayed = [], idx = [], geos = [];
      const base = new THREE.Matrix4(), local = new THREE.Matrix4(), full = new THREE.Matrix4(), nm = new THREE.Matrix3();
      const p = new THREE.Vector3(), n = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), c = new THREE.Color(), own = new THREE.Vector3();
      let phase = 0;
      const m = {
        at(x, y, z, turn, size) {
          base.compose(p.set(x || 0, y || 0, z || 0), q.setFromEuler(e.set(0, turn || 0, 0)), s.setScalar(size || 1));
          phase = (x || 0) * 1.7 + (z || 0) * 0.9;
          return m;
        },
        add(geo, color, x, y, z, o) {
          o = o || {};
          const r = o.r || [0, 0, 0], k = o.s || [1, 1, 1], from = pos.length / 3, P = geo.attributes.position, N = geo.attributes.normal;
          local.compose(p.set(x || 0, y || 0, z || 0), q.setFromEuler(e.set(r[0], r[1], r[2], 'YXZ')), s.set(k[0], k[1], k[2]));
          full.multiplyMatrices(base, local);
          nm.getNormalMatrix(full);
          for (let i = 0; i < P.count; i++) {
            own.fromBufferAttribute(P, i).applyMatrix4(local);
            p.fromBufferAttribute(P, i).applyMatrix4(full);
            n.fromBufferAttribute(N, i).applyMatrix3(nm).normalize();
            pos.push(p.x, p.y, p.z);
            c.set(color);
            if (!o.glow) { const l = light(n, p); c.setRGB(c.r * l[0], c.g * l[1], c.b * l[2]); }
            c.convertLinearToSRGB();
            tint.push(c.r, c.g, c.b);
            swayed.push(typeof o.sway === 'function' ? o.sway(own) : o.sway || 0, phase);
          }
          const I = geo.index, count = I ? I.count : P.count;
          for (let i = 0; i < count; i++) idx.push(from + (I ? I.getX(i) : i));
          geos.push(geo);
          return m;
        },
        /** y is the underside. */
        box: (x, y, z, w, h, d, color, o) => m.add(new THREE.BoxGeometry(w, h, d), color, x, y + h / 2, z, o),
        tube: (x, y, z, r0, r1, h, color, sides, o) => m.add(new THREE.CylinderGeometry(r1, r0, h, sides || 7, 1, !!(o && o.open)), color, x, y + h / 2, z, o),
        ball: (x, y, z, r, color, o) => m.add(new THREE.IcosahedronGeometry(r, 1), color, x, y, z, o),
        /** back: far scenery, drawn in the order it was added (far things first). below: it stands lower than the floor. */
        build(back, below) {
          const g = new THREE.BufferGeometry();
          g.setAttribute('position', floats(pos, 3));
          g.setAttribute('tint', floats(tint, 3));
          g.setAttribute('aSway', floats(swayed, 2));
          g.setIndex(idx);
          geos.forEach(x => x.dispose());
          const mesh = still(new THREE.Mesh(g, new THREE.ShaderMaterial({
            uniforms: { uTime: time }, depthTest: !back, depthWrite: !back,
            vertexShader: `attribute vec3 tint; attribute vec2 aSway; uniform float uTime; varying mediump vec3 vC;
              void main(){ vC = tint; vec3 p = position; ${SWAY} gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); ${back ? NEAR : ''} }`,
            fragmentShader: 'varying mediump vec3 vC; void main(){ gl_FragColor = vec4(vC, 1.0); }',
          })));
          if (back || below) mesh.renderOrder = back ? BACK.far : BACK.below;
          return mesh;
        },
      };
      return m;
    }

    /**
     * The sky all the way round, painted by draw(ctx, w, h, xOf, yOf): xOf(turn) gives the column for a
     * direction (0 is straight ahead of the first player, + to their right), yOf(degrees) the row.
     */
    function sky(draw) {
      const LOW = -14, HIGH = 50, w = 2048, h = 512, rings = [LOW, 0, 8, 20, HIGH, 90], pos = [], uv = [], idx = [], N = 32;
      rings.forEach((deg, k) => {
        for (let i = 0; i <= N; i++) {
          const a = (i / N - 0.5) * Math.PI * 2, u = deg * Math.PI / 180;
          pos.push(Math.sin(a) * Math.cos(u) * 50, Math.sin(u) * 50, -Math.cos(a) * Math.cos(u) * 50);
          uv.push(i / N, Math.min(0.998, (deg - LOW) / (HIGH - LOW)));
          if (k && i) { const o = k * (N + 1) + i; idx.push(o - N - 2, o - N - 1, o, o - N - 2, o, o - 1); }
        }
      });
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', floats(pos, 3));
      g.setAttribute('uv', floats(uv, 2));
      g.setIndex(idx);
      const mat = new THREE.ShaderMaterial({
        uniforms: {}, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
        vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); ${NEAR} }`,
        fragmentShader: 'uniform sampler2D uMap; varying vec2 vUv; void main(){ gl_FragColor = vec4(texture2D(uMap, vUv).rgb, 1.0); }',
      });
      const t = rawPicture(w, h, ctx => draw(ctx, w, h, a => (a / (Math.PI * 2) + 0.5) * w, deg => h * (1 - (deg - LOW) / (HIGH - LOW))), mat);
      t.wrapS = THREE.RepeatWrapping;
      const mesh = still(new THREE.Mesh(g, mat));
      mesh.renderOrder = BACK.sky;
      return mesh;
    }

    /**
     * Pictures in the world, all from one sheet of w x h. draw(ctx, art) paints it; each entry of list is
     * { from: [x, y, w, h] on the sheet, at: [x, y, z], size: [w, h], turn, lean, sway, hum: 0..1, light }.
     * y is the middle. light: how bright, below zero for a mirror image that only adds light. hum: a neon sign that breathes slowly and lights up when people cheer.
     */
    function signs(w, h, draw, list, back) {
      const pos = [], uv = [], live = [], idx = [], v = new THREE.Vector3(), e = new THREE.Euler();
      list.forEach((s, k) => {
        [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([i, j]) => {
          v.set(i * s.size[0] / 2, j * s.size[1] / 2, 0).applyEuler(e.set(s.lean || 0, s.turn || 0, 0, 'YXZ'));
          pos.push(s.at[0] + v.x, s.at[1] + v.y, s.at[2] + v.z);
          uv.push((s.from[0] + (i + 1) / 2 * s.from[2]) / w, 1 - (s.from[1] + (1 - j) / 2 * s.from[3]) / h);
          // Cloth is held on its left side, by the pole
          live.push(s.sway && i > 0 ? s.sway : 0, k * 1.9, s.hum || 0, s.light == null ? 1 : s.light);
        });
        idx.push(k * 4, k * 4 + 1, k * 4 + 2, k * 4, k * 4 + 2, k * 4 + 3);
      });
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', floats(pos, 3));
      g.setAttribute('uv', floats(uv, 2));
      g.setAttribute('aLive', floats(live, 4));
      g.setIndex(idx);
      const mat = new THREE.ShaderMaterial({
        uniforms: { uTime: time, uCheer: cheer }, transparent: !back, premultipliedAlpha: true, depthWrite: false, depthTest: !back,
        blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
        vertexShader: `attribute vec4 aLive; uniform float uTime, uCheer; varying vec2 vUv; varying mediump float vL;
          void main(){ vUv = uv; vec3 p = position; vec2 aSway = aLive.xy; ${SWAY}
            vL = aLive.w * (1.0 + aLive.z * (0.1 * sin(uTime * 1.7 + aLive.y) - 0.06 + 0.3 * uCheer));
            gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); ${back ? NEAR : ''} }`,
        fragmentShader: 'uniform sampler2D uMap; varying vec2 vUv; varying mediump float vL; void main(){ vec4 c = texture2D(uMap, vUv); gl_FragColor = vec4(c.rgb * abs(vL), vL < 0.0 ? 0.0 : c.a); }',
      });
      rawPicture(w, h, draw, mat).premultiplyAlpha = true;
      const mesh = still(new THREE.Mesh(g, mat));
      mesh.renderOrder = back ? BACK.far + 1 : 1;
      return mesh;
    }

    /** Soft lights that always face the eye: { at, size, tall, color, power }. More of them glow in a cheer. */
    function glows(list) {
      const pos = [], corner = [], tint = [], idx = [], c = new THREE.Color();
      list.forEach((s, k) => {
        c.set(s.color).convertLinearToSRGB();
        [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([i, j]) => {
          pos.push(...s.at);
          corner.push(i, j, s.size, s.size * (s.tall || 1));
          tint.push(c.r * s.power, c.g * s.power, c.b * s.power, k * 2.4);
        });
        idx.push(k * 4, k * 4 + 1, k * 4 + 2, k * 4, k * 4 + 2, k * 4 + 3);
      });
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', floats(pos, 3));
      g.setAttribute('aCorner', floats(corner, 4));
      g.setAttribute('aTint', floats(tint, 4));
      g.setIndex(idx);
      const mesh = still(new THREE.Mesh(g, new THREE.ShaderMaterial({
        uniforms: { uTime: time, uCheer: cheer }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        vertexShader: `attribute vec4 aCorner, aTint; uniform float uTime, uCheer; varying mediump vec2 vP; varying mediump vec3 vC;
          void main(){ vP = aCorner.xy; vC = aTint.rgb * (0.94 + 0.06 * sin(uTime * 2.0 + aTint.w) + uCheer * (0.3 + 0.25 * sin(uTime * 9.0 - aTint.w)));
            vec4 mv = viewMatrix * vec4(position, 1.0); mv.xy += aCorner.xy * aCorner.zw * 0.5; gl_Position = projectionMatrix * mv; }`,
        fragmentShader: 'varying mediump vec2 vP; varying mediump vec3 vC; void main(){ mediump float a = max(0.0, 1.0 - dot(vP, vP)); gl_FragColor = vec4(vC * a * a * a, 1.0); }',
      })));
      mesh.renderOrder = 1;
      return mesh;
    }

    /**
     * People who watch: { at: [x, y, z], turn, sit, size }, y is what they stand or sit on. One draw call.
     * They shift their weight and follow the ball; in a cheer they jump and throw up their arms.
     * look: { shirts, lit, shade } colours of the light that falls on them from the table, and of the rest.
     */
    function people(list, look) {
      const pos = [], nor = [], part = [], idx = [], HIP = 0.62;
      const SKIN = 0, SHIRT = 1, LEGS = 2, HAIR = 3, DARK = 4;
      const put = (geo, what, x, y, z, arm, s) => {
        const from = pos.length / 3, P = geo.attributes.position, N = geo.attributes.normal, k = s || [1, 1, 1];
        for (let i = 0; i < P.count; i++) { pos.push(P.getX(i) * k[0] + x, P.getY(i) * k[1] + y, P.getZ(i) * k[2] + z); nor.push(N.getX(i), N.getY(i), N.getZ(i)); part.push(what, arm || 0); }
        const I = geo.index, n = I ? I.count : P.count;
        for (let i = 0; i < n; i++) idx.push(from + (I ? I.getX(i) : i));
        geo.dispose();
      };
      const tube = (r0, r1, h, n) => new THREE.CylinderGeometry(r1, r0, h, n || 6, 2, false);
      for (const s of [-1, 1]) {
        put(new THREE.CylinderGeometry(0.075, 0.06, HIP, 6, 5), LEGS, s * 0.09, HIP / 2, 0);
        put(tube(0.05, 0.055, 0.46, 5), SKIN, s * 0.235, HIP + 0.27, 0, s);
        put(tube(0.066, 0.07, 0.2, 5), SHIRT, s * 0.23, HIP + 0.42, 0, s);
        put(new THREE.SphereGeometry(0.021, 6, 4), DARK, s * 0.06, HIP + 0.765, 0.15, 0, [1, 1.35, 0.6]);
      }
      put(tube(0.165, 0.19, 0.46, 8), SHIRT, 0, HIP + 0.24, 0, 0, [1, 1, 0.72]);
      put(new THREE.SphereGeometry(0.19, 8, 3, 0, Math.PI * 2, 0, Math.PI / 2), SHIRT, 0, HIP + 0.46, 0, 0, [1, 0.45, 0.72]);
      put(new THREE.SphereGeometry(0.165, 9, 7), SKIN, 0, HIP + 0.77, 0);
      put(new THREE.SphereGeometry(0.183, 9, 5, 0, Math.PI * 2, 0, Math.PI * 0.56).rotateX(-0.42), HAIR, 0, HIP + 0.8, -0.022);
      put(new THREE.TorusGeometry(0.034, 0.009, 3, 6, Math.PI).rotateX(Math.PI), DARK, 0, HIP + 0.712, 0.15, 2);
      const g = new THREE.BufferGeometry(), n = list.length, rand = SH.stage3d.seeded(23), pick = a => a[Math.floor(rand() * a.length)];
      g.setAttribute('position', floats(pos, 3));
      g.setAttribute('normal', floats(nor, 3));
      g.setAttribute('aPart', floats(part, 2));
      g.setIndex(idx);
      const shirt = [], skin = [], hair = [], legs = [], more = [], c = new THREE.Color(), d = new THREE.Object3D();
      const rgb = (to, hex) => { c.set(hex).convertLinearToSRGB(); to.push(c.r, c.g, c.b); };
      const mesh = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({
        uniforms: { uTime: time, uCheer: cheer, uWatch: eyes, uLit: { value: new THREE.Vector3(...look.lit) }, uShade: { value: new THREE.Vector3(...look.shade) } },
        vertexShader: `attribute vec2 aPart; attribute vec3 aShirt, aSkin, aHair, aLegs; attribute vec2 aMore; uniform float uTime, uCheer; uniform vec3 uLit, uShade, uWatch; varying mediump vec3 vC;
          void main(){
            vec3 p = position, n = normal; float sit = aMore.x, t = uTime * (5.5 + aMore.y * 2.5) + aMore.y * 40.0;
            if (aPart.x > 1.5 && aPart.x < 2.5) { float down = ${HIP.toFixed(2)} - p.y, fold = min(down, 0.34) * sit; p.z += fold; p.y += fold; }
            if (p.y > 1.18 && abs(aPart.y) != 1.0) {
              if (aPart.y > 1.5) p.y -= (1.335 - p.y) * uCheer * 1.1;      // a smile that opens
              // Heads follow the ball, as far as a neck turns
              vec3 to = uWatch - instanceMatrix[3].xyz; vec2 l = vec2(dot(to, instanceMatrix[0].xyz), max(0.0, dot(to, instanceMatrix[2].xyz))); l = normalize(l + vec2(0.0, 0.4));
              p.xz = vec2(p.x * l.y + p.z * l.x, p.z * l.y - p.x * l.x); n.xz = vec2(n.x * l.y + n.z * l.x, n.z * l.y - n.x * l.x);
            }
            if (abs(aPart.y) == 1.0) {
              // Hands on the knees or at the sides, up in the air in a cheer
              float a = aPart.y * (0.12 + uCheer * (2.45 + 0.3 * sin(t * 1.7))), f = -(0.25 + sit * 0.45) * (1.0 - uCheer);
              vec3 o = vec3(aPart.y * 0.19, ${(HIP + 0.47).toFixed(2)}, 0.0), q = p - o;
              q.yz = mat2(cos(f), sin(f), -sin(f), cos(f)) * q.yz;
              q.xy = mat2(cos(a), sin(a), -sin(a), cos(a)) * q.xy; n.xy = mat2(cos(a), sin(a), -sin(a), cos(a)) * n.xy; p = o + q;
            }
            p.x += sin(t * 0.17) * 0.035 * p.y; p.y -= sit * ${HIP.toFixed(2)};
            p.y += abs(sin(t)) * 0.17 * uCheer * (1.0 - 0.75 * sit);
            vec3 nn = mat3(instanceMatrix) * n;
            vec3 c = aPart.x < 0.5 ? aSkin : aPart.x < 1.5 ? aShirt : aPart.x < 2.5 ? aLegs : aPart.x < 3.5 ? aHair : vec3(0.08, 0.07, 0.12);
            vC = c * mix(uShade, uLit, smoothstep(-0.25, 0.75, dot(normalize(nn), normalize(vec3(-instanceMatrix[3].x, 5.0, -instanceMatrix[3].z)))));
            gl_Position = projectionMatrix * viewMatrix * (instanceMatrix * vec4(p, 1.0)); }`,
        fragmentShader: 'varying mediump vec3 vC; void main(){ gl_FragColor = vec4(vC, 1.0); }',
      }), n);
      list.forEach((f, i) => {
        d.position.set(...f.at);
        d.rotation.y = f.turn;
        d.scale.setScalar((f.size || 1.12) * (0.94 + rand() * 0.12));
        d.updateMatrix();
        mesh.setMatrixAt(i, d.matrix);
        rgb(shirt, f.shirt || pick(look.shirts));
        rgb(skin, ['#f3c79f', '#a86c46', '#e3ac82', '#c98b60', '#7d4f35'][i % 5]);
        rgb(hair, pick(['#2a1c1a', '#5a3522', '#b9843f', '#7a2f24', '#1c1b28']));
        rgb(legs, pick(['#2c3a66', '#3b3350', '#4d5a78', '#6a4c3c']));
        more.push(f.sit ? 1 : 0, rand());
      });
      [['aShirt', shirt, 3], ['aSkin', skin, 3], ['aHair', hair, 3], ['aLegs', legs, 3], ['aMore', more, 2]].forEach(([name, a, k]) => g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(a), k)));
      return still(mesh);
    }

    /** The ground to play on. draw(ctx, art) paints in metres, the middle of the table at 0, 0. soft: it has see-through edges. */
    function floor(w, l, pixels, draw, soft) {
      const tex = picture(Math.round(w * pixels), Math.round(l * pixels), (ctx, art) => {
        ctx.save();
        ctx.scale(pixels, pixels);
        ctx.translate(w / 2, l / 2);
        draw(ctx, art);
        // The table's own soft shadow
        ctx.scale(1, 1.75);
        const g = ctx.createRadialGradient(0, 0, 0.15, 0, 0, 1.18);
        g.addColorStop(0, 'rgba(6, 4, 20, 0.85)');
        g.addColorStop(0.6, 'rgba(6, 4, 20, 0.5)');
        g.addColorStop(1, 'rgba(6, 4, 20, 0)');
        ctx.fillStyle = g;
        ctx.fillRect(-1.3, -1.3, 2.6, 2.6);
        ctx.restore();
      });
      tex.anisotropy = 8;
      // It leaves no trace in the depth buffer: reflections lie below it and are still seen.
      const mesh = still(new THREE.Mesh(new THREE.PlaneGeometry(w, l).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: tex, fog: false, depthWrite: false })));
      // Blended, yet drawn with the solid things and in this order
      if (soft) mesh.material.blending = THREE.CustomBlending;
      mesh.renderOrder = BACK.floor;
      return mesh;
    }

    return {
      time, cheer, still, floats, rawPicture, solid, sky, signs, glows, people, floor,
      /** What a place gives back; more(dt) moves its own things, extra: shine and the like for arena.js. */
      place: (more, extra) => ({
        ...extra,
        /** The people look at the ball, or at the table while there is none. */
        watch(ball) { gaze = ball || null; },
        cheer(power) { excite = Math.max(excite, power); },
        update(dt, level) {
          time.value += dt;
          excite = Math.max(0, excite - dt * 0.5);
          cheer.value += (Math.min(1, Math.max(excite, level || 0)) - cheer.value) * Math.min(1, dt * 7);
          const ease = Math.min(1, dt * 6);
          eyes.value.x += ((gaze ? gaze.x : 0) - eyes.value.x) * ease;
          eyes.value.z += ((gaze ? gaze.z : 0) - eyes.value.z) * ease;
          if (more) more(dt);
        },
      }),
    };
  }

  window.SH_PONG_PLACE_KIT = { create, BACK, NEAR };
})();
