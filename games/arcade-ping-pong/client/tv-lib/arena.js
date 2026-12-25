// Small Hours Ping Pong: the table and what is the same everywhere: net and soft spots.
// What stands around it is a place of its own (place-hall.js, place-rooftop.js, ...).
//
//   const arena = window.SH_PONG_ARENA.createArena(THREE, { scene, renderer, place: 'hall' });
//   arena.cheer(0..1 or more)  arena.spot(size, dark) -> mesh  arena.update(dt)
//   arena.watch(ball or null)  the table mirrors the ball and heads turn after it
//   arena.place  the id of the place that was built; arena.ambience  the name for the sound of it
//
// A place: window.SH_PONG_PLACES[id] = { label, ambience?, build(THREE, { scene, renderer }) -> {
//   update(dt, cheer 0..1), cheer(power), and if it likes:
//   watch(ball or null),
//   shine: { low, high, lamps, color },  what the table top mirrors: colours near the horizon and
//                                        higher up, and 0..1 of lamps in a row behind the far end
//   tableShadow: false } }               when it draws the shadow under the table itself
(function () {
  'use strict';

  const { TABLE } = window.SH_PONG_BALL;

  // The top is a mirror worked out by hand: sky, lamps, net and ball, for one texture read.
  const TOP_VERT = 'varying vec2 vUv; varying vec3 vW; void main(){ vUv = uv; vW = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
  const TOP_FRAG = `precision highp float;
    uniform sampler2D uMap; uniform vec3 uLow, uHigh, uLampColor, uBall; uniform vec2 uHalf; uniform float uLamps, uNet; varying vec2 vUv; varying vec3 vW;
    float line(float d, float w, float px){ float k = max(w, px * 0.6); return (1.0 - smoothstep(k - px * 0.5, k + px * 0.5, d)) * w / k; }
    void main(){
      vec3 c = texture2D(uMap, vUv).rgb;
      vec2 px = fwidth(vW.xz), edge = uHalf - abs(vW.xz);
      c = mix(c, vec3(0.97, 0.98, 1.0), max(max(line(edge.x, 0.02, px.x), line(edge.y, 0.02, px.y)), 0.85 * line(abs(vW.x), 0.0025, px.x)));
      vec3 v = normalize(vW - cameraPosition), r = vec3(v.x, -v.y, v.z);
      float f = 1.0 - r.y; f *= f; f = 0.05 + 0.6 * f * f;
      vec3 seen = mix(uLow, uHigh, smoothstep(0.12, 0.5, r.y));
      vec2 far = vec2(vW.x, 0.0) + r.xy * (8.5 - vW.z * sign(r.z)) / max(0.05, abs(r.z));
      float lamp = abs(fract(far.x / 1.7) - 0.5) * 1.7;
      seen += uLampColor * uLamps * (1.0 - smoothstep(0.05, 0.42, lamp)) * smoothstep(1.3, 2.6, far.y) * (1.0 - smoothstep(3.4, 5.4, far.y));
      float t = -vW.z / (abs(r.z) < 0.001 ? 0.001 : r.z), up = r.y * t;
      if (t > 0.0 && up < uNet && abs(vW.x + r.x * t) < uHalf.x + 0.15) { seen = mix(seen, vec3(0.62, 0.7, 0.95), up > uNet - 0.014 ? 0.6 : 0.25); f = max(f, 0.22); }
      vec3 b = uBall - vW; float along = dot(b, r);
      // Only near the table, or it looks like a second ball
      float ball = along > 0.0 ? 1.0 - smoothstep(0.016, 0.03, length(b - r * along)) : 0.0;
      gl_FragColor = vec4(mix(c, seen, f) + ball * 0.3 * (1.0 - smoothstep(0.08, 0.4, b.y)), 1.0);
    }`;

  function createArena(THREE, { scene, renderer, place }) {
    const S = SH.stage3d, FAN = S.FAN;
    const places = window.SH_PONG_PLACES, id = Object.prototype.hasOwnProperty.call(places, place) ? place : 'hall';
    const around = places[id].build(THREE, { scene, renderer });
    const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const away = new THREE.Vector3(0, -9, 0), mirrored = { value: new THREE.Vector3(0, -9, 0) };
    let excite = 0, cheer = 0;
    const picture = (w, h, draw) => { const t = S.canvasTexture(THREE, w, h, draw); t.anisotropy = aniso; return t; };
    const raw = c => new THREE.Color(c).convertLinearToSRGB();   // the top is painted in screen colours

    // --- The table top: blue under the lamps, a logo for each player. Its lines are drawn by the shader.
    const { halfW: W, halfL: L, top: TOP, net: NET } = TABLE, shine = { low: '#26356e', high: '#0d1330', lamps: 0, color: '#fff1d6', ...around.shine };
    const topTex = picture(1024, 1840, (ctx, art) => {
      ctx.fillStyle = '#17389a';
      ctx.fillRect(0, 0, 1024, 1840);
      for (const half of [0, Math.PI]) {
        ctx.save();
        ctx.translate(512, 920);
        ctx.rotate(half);
        FAN.forEach((f, n) => { ctx.save(); ctx.globalAlpha = 0.2; ctx.fillStyle = f; ctx.translate(262 + n * 52, 960); ctx.rotate(0.5); ctx.fillRect(0, -1300, 34, 1400); ctx.restore(); });
        ctx.restore();
      }
      // The lamps hang over the middle
      ctx.save();
      ctx.translate(512, 920);
      ctx.scale(1, 1.8);
      const g = ctx.createRadialGradient(0, 0, 40, 0, 0, 660);
      g.addColorStop(0, 'rgba(92, 150, 255, 0.42)');
      g.addColorStop(0.55, 'rgba(60, 110, 235, 0.16)');
      g.addColorStop(1, 'rgba(6, 12, 52, 0.42)');
      ctx.fillStyle = g;
      ctx.fillRect(-512, -512, 1024, 1024);
      ctx.restore();
      if (art.logo) for (const half of [0, Math.PI]) {
        ctx.save();
        ctx.translate(512, 920);
        ctx.rotate(half);
        ctx.globalAlpha = 0.92;
        ctx.drawImage(art.logo, -430, 640, 410, 165);       // tall, for it is read at a slant
        ctx.restore();
      }
    });
    topTex.colorSpace = THREE.NoColorSpace;
    const topMat = new THREE.ShaderMaterial({
      uniforms: { uMap: { value: topTex }, uLow: { value: raw(shine.low) }, uHigh: { value: raw(shine.high) }, uLampColor: { value: raw(shine.color) }, uLamps: { value: shine.lamps }, uBall: mirrored, uHalf: { value: new THREE.Vector2(W, L) }, uNet: { value: NET } },
      vertexShader: TOP_VERT.replace('vW = position;', `vW = position + vec3(0.0, ${TOP}, 0.0);`), fragmentShader: TOP_FRAG,
    });
    topMat.map = topTex;             // so that SH.stage3d.dispose frees it
    const slab = new THREE.Mesh(new THREE.PlaneGeometry(W * 2, L * 2).rotateX(-Math.PI / 2), topMat);
    slab.position.y = TOP;
    scene.add(slab);

    // --- Table body, legs and net posts, one mesh with its light worked out once
    const table = new THREE.Group(), lam = c => new THREE.MeshLambertMaterial({ color: c });
    const box = (w, h, d, mat, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); table.add(m); return m; };
    const slate = lam('#161b2c'), white = lam('#f8fafc');
    box(W * 2, 0.07, L * 2, slate, 0, TOP - 0.036, 0);
    box(W * 2 + 0.004, 0.012, L * 2 + 0.004, white, 0, TOP - 0.0075, 0);
    // Angled legs like a paint-splashed sculpture: one slanted frame under each half.
    const paints = FAN.map(lam), deep = lam('#7a0f24');
    for (const s of [-1, 1]) {
      const shape = new THREE.Shape([[-1.05, 0.69], [1.05, 0.69], [0.72, 0], [-0.72, 0]].map(p => new THREE.Vector2(p[0] * 0.66, p[1])));
      shape.holes.push(new THREE.Path([[-0.62, 0.52], [-0.44, 0.13], [0.44, 0.13], [0.62, 0.52]].map(p => new THREE.Vector2(p[0] * 0.66, p[1]))));
      const g = new THREE.ExtrudeGeometry(shape, { depth: 0.34, bevelEnabled: false });
      const leg = new THREE.Mesh(g, slate);
      leg.position.set(0, 0, s * 0.72 - 0.17);
      table.add(leg);
      // Card-coloured slashes across both slanted sides
      for (const e of [-1, 1]) paints.forEach((p, n) => {
        const b = box(0.012, 0.8, 0.055, n === 2 ? deep : p, e * 0.592, 0.345, s * 0.72 - 0.12 + n * 0.08);
        b.rotation.z = -e * 0.305;
      });
      const beam = box(0.16, 0.12, 0.9, slate, 0, 0.6, s * 0.36);
      beam.rotation.x = s * 0.1;
    }
    const plateTex = picture(512, 160, (ctx, art) => {
      ctx.fillStyle = '#0b1530';
      ctx.fillRect(0, 0, 512, 160);
      FAN.forEach((f, n) => { ctx.save(); ctx.fillStyle = f; ctx.translate(392 + n * 34, 175); ctx.rotate(0.4); ctx.fillRect(0, -220, 22, 260); ctx.restore(); });
      if (art.logo) ctx.drawImage(art.logo, 26, 42, 332, 76);
    });
    const plates = new THREE.BufferGeometry(), px = 0.415, corner = [];
    for (const s of [1, -1]) for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) corner.push([(u * 2 - 1) * px * s, 0.195 + v * 0.26, s * 0.9, u, v]);
    plates.setAttribute('position', new THREE.Float32BufferAttribute(corner.flatMap(c => c.slice(0, 3)), 3));
    plates.setAttribute('uv', new THREE.Float32BufferAttribute(corner.flatMap(c => c.slice(3)), 2));
    scene.add(new THREE.Mesh(plates, new THREE.MeshBasicMaterial({ map: plateTex, fog: false })));
    for (const s of [-1, 1]) { box(0.03, NET + 0.07, 0.05, slate, s * (W + 0.15), TOP + NET / 2 - 0.02, 0); box(0.15, 0.03, 0.05, slate, s * (W + 0.08), TOP - 0.03, 0); }
    box(W * 2 + 0.3, 0.013, 0.012, white, 0, TOP + NET, 0);
    const solid = SH.toon.merge(THREE, table, SH.toon.paintMaterial(THREE)).children[0];
    SH.toon.lightOnce(THREE, solid.geometry);
    solid.matrixAutoUpdate = false;
    scene.add(solid);

    // --- Net and shadows
    const netTex = picture(128, 32, ctx => {
      ctx.strokeStyle = 'rgba(214, 224, 255, 0.9)';
      ctx.lineWidth = 1.6;
      for (let x = 0; x <= 128; x += 8) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 32); ctx.stroke(); }
      for (let y = 0; y <= 32; y += 8) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(128, y); ctx.stroke(); }
    });
    netTex.wrapS = THREE.RepeatWrapping;
    netTex.repeat.set(7, 1);
    const net = new THREE.Mesh(new THREE.PlaneGeometry(W * 2 + 0.3, NET), new THREE.MeshBasicMaterial({ map: netTex, transparent: true, opacity: 0.75, side: THREE.DoubleSide, forceSinglePass: true, depthWrite: false, fog: false }));
    net.position.y = TOP + NET / 2;
    net.renderOrder = 4;
    scene.add(net);

    const blobTex = picture(64, 64, ctx => { const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, '#fff'); g.addColorStop(0.35, 'rgba(255,255,255,0.5)'); g.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64); });

    /** A soft dark spot lying flat: under a ball or a player. */
    function spot(size, dark) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: blobTex, color: 0, transparent: true, opacity: dark, depthWrite: false, fog: false }));
      m.renderOrder = 3;
      scene.add(m);
      return m;
    }
    if (around.tableShadow !== false) {
      const under = spot(1, 0.8);
      under.scale.set(2.9, 1, 4.9);
      under.position.y = 0.006;
      under.renderOrder = 1;
    }
    function watch(ball) {
      mirrored.value.copy(ball && ball.y > TOP ? ball : away);
      if (around.watch) around.watch(ball);
    }

    // The first picture is made behind the loading text, so everything is drawn in it once, also what is
    // hidden: a shader is finished by its first draw, and that must not come in the middle of a rally.
    const hidden = [], culled = [];
    scene.onBeforeRender = () => scene.traverse(o => {
      if (!o.visible) { hidden.push(o); o.visible = true; }
      if (!o.isMesh) return;
      if (o.frustumCulled) { culled.push(o); o.frustumCulled = false; }
      // Seen from both sides in one go: in two, three.js looks up the shader again each time.
      const m = o.material;
      if (m.transparent && m.side === THREE.DoubleSide && !m.forceSinglePass) { m.forceSinglePass = true; m.needsUpdate = true; }
    });
    scene.onAfterRender = () => {
      for (const o of hidden) o.visible = false;
      for (const o of culled) o.frustumCulled = true;
      hidden.length = culled.length = 0;
      scene.onBeforeRender = scene.onAfterRender = () => {};
    };

    return {
      spot,
      watch,
      place: id,
      ambience: places[id].ambience || id,
      /** 0..1: how much the crowd gets up. It settles by itself. */
      cheer(v) { excite = Math.max(excite, v); if (around.cheer) around.cheer(v); },
      update(dt) {
        excite = Math.max(0, excite - dt * 0.5);
        cheer += (Math.min(1, excite) - cheer) * Math.min(1, dt * 7);
        around.update(dt, cheer);
      },
    };
  }

  window.SH_PONG_ARENA = { createArena };
})();
