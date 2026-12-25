// Small Hours Ping Pong: the hall. A dark table on painted legs, a glossy red floor with the name in
// huge letters, banner walls, a dim crowd and the lamps above. The same from both ends.
// Made for an Android TV chip that draws it twice (split screen): what never moves is one mesh with
// its light worked out once, and there are no shadow maps.
(function () {
  'use strict';

  const { TABLE } = window.SH_PONG_BALL;
  const RED = '#c4122b', NIGHT = 0x080b1c;
  const WALL_X = 4.1, WALL_Z = 5.6, WALL_H = 0.82;

  function createArena(THREE, { scene, renderer }) {
    const S = SH.stage3d, rand = S.seeded(7), FAN = S.FAN || ['#38bdf8', '#a78bfa', '#fb7185', '#facc15'];
    const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const time = { value: 0 }, cheer = { value: 0 };
    let excite = 0;
    scene.background = new THREE.Color(NIGHT);
    scene.fog = new THREE.Fog(NIGHT, 9, 26);
    const picture = (w, h, draw) => { const t = S.canvasTexture(THREE, w, h, draw); t.anisotropy = aniso; return t; };

    // --- The floor: painted once, turned half around for the other end so both can read it.
    const FW = WALL_X * 2, FL = WALL_Z * 2;
    const floorTex = picture(1500, 2048, (ctx, art) => {
      const k = 1500 / FW, brush = S.seeded(3);
      ctx.save();
      ctx.scale(k, 2048 / FL);
      ctx.translate(FW / 2, FL / 2);
      ctx.fillStyle = RED;
      ctx.fillRect(-FW / 2, -FL / 2, FW, FL);
      for (const half of [0, Math.PI]) {
        ctx.save();
        ctx.rotate(half);
        // Broad brush strokes in darker and lighter red
        for (let i = 0; i < 26; i++) {
          ctx.save();
          ctx.translate((brush() - 0.5) * FW, -brush() * FL / 2);
          ctx.rotate(-0.35 + (brush() - 0.5) * 0.3);
          ctx.fillStyle = brush() < 0.6 ? 'rgba(70, 0, 22, 0.16)' : 'rgba(255, 92, 92, 0.12)';
          ctx.fillRect(-1.4, -0.12, 1.4 + brush() * 2.4, 0.08 + brush() * 0.3);
          ctx.restore();
        }
        // The name along the side of the table, drawn in lines
        ctx.save();
        ctx.translate(2.72, 0);
        ctx.rotate(Math.PI / 2);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineJoin = 'round';
        ctx.font = '700 1.75px Fredoka, system-ui, sans-serif';
        const wide = ctx.measureText('smallhours').width || 8;
        ctx.scale(10 / wide, 1.25);
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 0.15;
        ctx.strokeText('smallhours', 0, 0);
        ctx.strokeStyle = RED;
        ctx.lineWidth = 0.085;
        ctx.strokeText('smallhours', 0, 0);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
        ctx.lineWidth = 0.025;
        ctx.strokeText('smallhours', 0, 0);
        ctx.restore();
        ctx.restore();
      }
      ctx.restore();
      // Lamps above the table: bright in the middle, dark towards the walls
      const g = ctx.createRadialGradient(750, 1024, 200, 750, 1024, 1250);
      g.addColorStop(0, 'rgba(8, 11, 28, 0)');
      g.addColorStop(0.5, 'rgba(8, 11, 28, 0.18)');
      g.addColorStop(1, 'rgba(8, 11, 28, 0.78)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 1500, 2048);
      // The table's own soft shadow
      ctx.save();
      ctx.translate(750, 1024);
      ctx.scale(1, 1.75);
      const sh = ctx.createRadialGradient(0, 0, 30, 0, 0, 215);
      sh.addColorStop(0, 'rgba(10, 0, 12, 0.85)');
      sh.addColorStop(0.6, 'rgba(10, 0, 12, 0.5)');
      sh.addColorStop(1, 'rgba(10, 0, 12, 0)');
      ctx.fillStyle = sh;
      ctx.fillRect(-230, -230, 460, 460);
      ctx.restore();
    });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(FW, FL).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: floorTex, transparent: true, opacity: 0.84, fog: false }));
    floor.renderOrder = 1;
    scene.add(floor);

    // --- Banner walls: logo panels and card-coloured panels, all the way around.
    const PANEL = 2.05;
    const wallTex = picture(2048, 204, (ctx, art) => {
      const panels = ['#10131f', RED, '#10131f', '#1b2a63'];
      panels.forEach((c, i) => {
        ctx.fillStyle = c;
        ctx.fillRect(i * 512, 0, 512, 204);
        ctx.save();
        ctx.beginPath();
        ctx.rect(i * 512, 0, 512, 204);
        ctx.clip();
        ctx.globalAlpha = 0.2;
        FAN.forEach((f, n) => { ctx.fillStyle = f; ctx.save(); ctx.translate(i * 512 + 380 + n * 34, 230); ctx.rotate(0.45); ctx.fillRect(0, -300, 20, 320); ctx.restore(); });
        ctx.restore();
        if (art.logo) ctx.drawImage(art.logo, i * 512 + 62, 58, 388, 89);
      });
      S.drawFanStrip(ctx, 0, 190, 2048, 14, 4);
    });
    wallTex.wrapS = THREE.RepeatWrapping;
    const wallMat = new THREE.MeshBasicMaterial({ map: wallTex, fog: false });
    const walls = new THREE.Group();
    function wall(length, x, z, turn, from) {
      const g = new THREE.PlaneGeometry(length, WALL_H), uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setX(i, from + uv.getX(i) * length / PANEL / 4);
      const m = new THREE.Mesh(g, wallMat);
      m.position.set(x, WALL_H / 2, z);
      m.rotation.y = turn;
      walls.add(m);
    }
    // Four panels at each end, with the logo panels in the middle of the picture
    wall(FW, 0, -WALL_Z, 0, 0.125);
    wall(FW, 0, WALL_Z, Math.PI, 0.125);
    wall(FL, -WALL_X, 0, Math.PI / 2, 0);
    wall(FL, WALL_X, 0, -Math.PI / 2, 0);
    scene.add(walls);

    // --- The table top: slate, white lines, a logo for each player.
    const { halfW: W, halfL: L, top: TOP, net: NET } = TABLE;
    const topTex = picture(1024, 1840, (ctx, art) => {
      const g = ctx.createLinearGradient(0, 0, 0, 1840);
      g.addColorStop(0, '#20263a');
      g.addColorStop(0.5, '#2b3350');
      g.addColorStop(1, '#20263a');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 1024, 1840);
      for (const half of [0, Math.PI]) {
        ctx.save();
        ctx.translate(512, 920);
        ctx.rotate(half);
        FAN.forEach((f, n) => { ctx.save(); ctx.globalAlpha = 0.13; ctx.fillStyle = f; ctx.translate(250 + n * 52, 960); ctx.rotate(0.5); ctx.fillRect(0, -1300, 34, 1400); ctx.restore(); });
        if (art.logo) { ctx.globalAlpha = 0.9; ctx.drawImage(art.logo, -410, 640, 370, 150); }
        ctx.restore();
      }
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, 1024, 14); ctx.fillRect(0, 1826, 1024, 14);
      ctx.fillRect(0, 0, 14, 1840); ctx.fillRect(1010, 0, 14, 1840);
      ctx.fillRect(510, 0, 4, 1840);
    });
    const slab = new THREE.Mesh(new THREE.PlaneGeometry(W * 2, L * 2).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: topTex, fog: false }));
    slab.position.y = TOP;
    slab.renderOrder = 2;
    scene.add(slab);

    // --- Solid pieces, merged: table body and legs, net posts, stands, lamps.
    const set = new THREE.Group(), lam = c => new THREE.MeshLambertMaterial({ color: c }), lamp = c => new THREE.MeshBasicMaterial({ color: c });
    const box = (w, h, d, mat, x, y, z, group) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); (group || set).add(m); return m; };
    const table = new THREE.Group(), slate = lam('#161b2c'), white = lam('#f8fafc');
    set.add(table);
    box(W * 2, 0.07, L * 2, slate, 0, TOP - 0.036, 0, table);
    box(W * 2 + 0.004, 0.012, L * 2 + 0.004, white, 0, TOP - 0.008, 0, table);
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
        const b = box(0.012, 0.8, 0.055, n === 2 ? deep : p, e * 0.592, 0.345, s * 0.72 - 0.12 + n * 0.08, table);
        b.rotation.z = -e * 0.305;
      });
      const beam = box(0.16, 0.12, 0.9, slate, 0, 0.6, s * 0.36, table);
      beam.rotation.x = s * 0.1;
    }
    const plateTex = picture(512, 160, (ctx, art) => {
      ctx.fillStyle = '#0b1530';
      ctx.fillRect(0, 0, 512, 160);
      FAN.forEach((f, n) => { ctx.save(); ctx.fillStyle = f; ctx.translate(392 + n * 34, 175); ctx.rotate(0.4); ctx.fillRect(0, -220, 22, 260); ctx.restore(); });
      if (art.logo) ctx.drawImage(art.logo, 26, 42, 332, 76);
    });
    const plateMat = new THREE.MeshBasicMaterial({ map: plateTex, fog: false });
    for (const s of [-1, 1]) {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(0.83, 0.26), plateMat);
      p.position.set(0, 0.325, s * 0.9);
      if (s < 0) p.rotation.y = Math.PI;
      scene.add(p);
    }
    for (const s of [-1, 1]) { box(0.03, NET + 0.07, 0.05, slate, s * (W + 0.15), TOP + NET / 2 - 0.02, 0, table); box(0.15, 0.03, 0.05, slate, s * (W + 0.08), TOP - 0.03, 0, table); }
    box(W * 2 + 0.3, 0.013, 0.012, white, 0, TOP + NET, 0, table);

    const tierA = lam('#111733'), tierB = lam('#0c1126'), seats = [];
    function stand(length, x, z, nx, nz) {
      for (let r = 0; r < 4; r++) {
        const off = 0.55 + r * 0.72, h = 0.32 + r * 0.42, cx = x + nx * off, cz = z + nz * off;
        box(nx ? 0.72 : length, h, nx ? length : 0.72, r % 2 ? tierA : tierB, cx, h / 2, cz);
        for (let k = -length / 2 + 0.4; k < length / 2 - 0.3; k += 0.56) {
          if (rand() < 0.08) continue;
          const j = k + (rand() - 0.5) * 0.14;
          seats.push({ x: cx + (nz ? j : 0), y: h, z: cz + (nx ? j : 0), s: 1.3 + rand() * 0.28, turn: Math.atan2(-nx, -nz) });
        }
      }
    }
    stand(9.4, 0, -WALL_Z, 0, -1); stand(9.4, 0, WALL_Z, 0, 1);
    stand(10.4, -WALL_X, 0, -1, 0); stand(10.4, WALL_X, 0, 1, 0);

    // Lamps in a frame above the table
    const steel = lam('#2a3358'), light = lamp('#fff3da'), glows = [];
    for (const s of [-1, 1]) {
      box(0.1, 0.1, 9, steel, s * 2.5, 4.3, 0);
      box(5.1, 0.1, 0.1, steel, 0, 4.3, s * 4.3);
      for (const z of [-3.6, -1.2, 1.2, 3.6]) { box(0.3, 0.16, 0.6, steel, s * 2.5, 4.16, z); box(0.22, 0.03, 0.5, light, s * 2.5, 4.07, z); glows.push([s * 2.5, 4.02, z]); }
    }
    const paint = SH.toon.paintMaterial(THREE);
    const solid = SH.toon.merge(THREE, set, paint).children[0];
    SH.toon.lightOnce(THREE, solid.geometry);
    solid.matrixAutoUpdate = false;
    scene.add(solid);

    // --- The shine of the floor: walls and table once more, upside down below it.
    const mirror = new THREE.Group();
    walls.children.forEach(w => { const c = new THREE.Mesh(w.geometry, wallMat); c.position.copy(w.position); c.rotation.copy(w.rotation); mirror.add(c); });
    const twin = new THREE.Mesh(solid.geometry, paint);
    mirror.add(twin);
    mirror.scale.y = -1;
    scene.add(mirror);

    // --- Hanging banners at each end with the four cards of the logo
    const flagTex = picture(512, 512, (ctx, art) => {
      ctx.fillStyle = '#0b1530';
      ctx.fillRect(0, 0, 512, 512);
      ctx.fillStyle = RED;
      ctx.beginPath(); ctx.moveTo(0, 512); ctx.lineTo(512, 300); ctx.lineTo(512, 512); ctx.fill();
      if (art.mark) ctx.drawImage(art.mark, 76, 40, 360, 360 * (art.mark.height / art.mark.width || 1));
      S.drawFanStrip(ctx, 0, 488, 512, 24, 1);
    });
    const flagMat = new THREE.MeshBasicMaterial({ map: flagTex, fog: false });
    for (const s of [-1, 1]) for (const x of [-3.1, 0, 3.1]) {
      const f = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.7), flagMat);
      f.position.set(x, 3.55, s * (WALL_Z + 3.4));
      if (s > 0) f.rotation.y = Math.PI;
      scene.add(f);
    }

    // --- The crowd in the dark, one draw call, on its feet when a point is won.
    const fan = new THREE.Group(), torso = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.17, 0.5, 6, 1, true), lamp('#fff')), head = new THREE.Mesh(new THREE.SphereGeometry(0.115, 7, 5), lam('#fff'));
    torso.position.y = 0.25;
    head.position.y = 0.6;
    fan.add(torso, head);
    const crowdGeo = SH.toon.merge(THREE, fan, paint).children[0].geometry, n = seats.length;
    const shirt = new Float32Array(n * 3), skin = new Float32Array(n * 3), beat = new Float32Array(n);
    const crowd = new THREE.InstancedMesh(crowdGeo, new THREE.ShaderMaterial({
      uniforms: { uTime: time, uCheer: cheer },
      vertexShader: `attribute float glow; attribute vec3 aShirt, aSkin; attribute float aBeat; uniform float uTime, uCheer; varying mediump vec3 vC;
        void main(){
          vec3 p = position; float t = uTime * (5.0 + aBeat * 3.0) + aBeat * 40.0;
          p.y += abs(sin(t)) * (0.015 + 0.24 * uCheer) * step(0.05, p.y); p.x += sin(t * 0.5) * 0.03 * p.y;
          vec4 w = instanceMatrix * vec4(p, 1.0); vec3 nn = mat3(instanceMatrix) * normal;
          float lit = 0.1 + 0.16 * max(0.0, nn.y) + 0.34 * max(0.0, dot(nn, normalize(vec3(-w.x, 1.6, -w.z)))) + 0.12 * uCheer;
          vec3 c = mix(aSkin, aShirt, glow) * lit;
          c += vec3(0.9, 0.95, 1.0) * step(0.99 - 0.012 * uCheer, fract(sin(floor(uTime * 9.0) + aBeat * 917.0) * 437.5)) * uCheer * 1.6;
          vC = pow(c, vec3(0.4545)); gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: 'varying mediump vec3 vC; void main(){ gl_FragColor = vec4(vC, 1.0); }',
    }), n);
    const dummy = new THREE.Object3D(), col = new THREE.Color(), shirts = [...FAN, '#46507a', '#3a4468', '#5a3a4a', '#d8dcec'], skins = ['#f6cfa8', '#e0a47a', '#b97a50', '#7d4f35'];
    seats.forEach((f, i) => {
      dummy.position.set(f.x, f.y, f.z);
      dummy.rotation.y = f.turn;
      dummy.scale.setScalar(f.s);
      dummy.updateMatrix();
      crowd.setMatrixAt(i, dummy.matrix);
      col.set(shirts[Math.floor(rand() * shirts.length)]).toArray(shirt, i * 3);
      col.set(skins[Math.floor(rand() * 4)]).toArray(skin, i * 3);
      beat[i] = rand();
    });
    crowdGeo.setAttribute('aShirt', new THREE.InstancedBufferAttribute(shirt, 3));
    crowdGeo.setAttribute('aSkin', new THREE.InstancedBufferAttribute(skin, 3));
    crowdGeo.setAttribute('aBeat', new THREE.InstancedBufferAttribute(beat, 1));
    crowd.frustumCulled = false;
    scene.add(crowd);

    // --- Net, lamp glow, shadows, bounce rings
    const netTex = picture(128, 32, ctx => {
      ctx.strokeStyle = 'rgba(214, 224, 255, 0.9)';
      ctx.lineWidth = 1.6;
      for (let x = 0; x <= 128; x += 8) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 32); ctx.stroke(); }
      for (let y = 0; y <= 32; y += 8) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(128, y); ctx.stroke(); }
    });
    netTex.wrapS = THREE.RepeatWrapping;
    netTex.repeat.set(7, 1);
    const net = new THREE.Mesh(new THREE.PlaneGeometry(W * 2 + 0.3, NET), new THREE.MeshBasicMaterial({ map: netTex, transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false, fog: false }));
    net.position.y = TOP + NET / 2;
    net.renderOrder = 4;
    scene.add(net);

    const blobTex = picture(64, 64, ctx => { const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, '#fff'); g.addColorStop(0.35, 'rgba(255,255,255,0.5)'); g.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64); });
    const glowMat = new THREE.SpriteMaterial({ map: blobTex, color: '#ffe2b0', opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    for (const g of glows) { const s = new THREE.Sprite(glowMat); s.position.set(...g); s.scale.set(1.5, 0.8, 1); s.renderOrder = 6; scene.add(s); }

    /** A soft dark spot lying flat: under a ball or a player. */
    function spot(size, dark) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: blobTex, color: 0, transparent: true, opacity: dark, depthWrite: false, fog: false }));
      m.renderOrder = 3;
      scene.add(m);
      return m;
    }
    const FLAT = 'varying vec2 vP; void main(){ vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
    const rings = [0, 1, 2, 3].map(() => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.62).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT: { value: 1 }, uColor: { value: new THREE.Color('#ffffff') } },
        vertexShader: FLAT,
        fragmentShader: `uniform float uT; uniform vec3 uColor; varying vec2 vP;
          void main(){ float r = length(vP), w = abs(r - 0.03 - uT * 0.24); gl_FragColor = vec4(uColor, ((1.0 - smoothstep(0.004, 0.026, w)) + 0.5 * (1.0 - smoothstep(0.0, 0.16, r))) * (1.0 - uT));
          #include <colorspace_fragment>
          }`,
      }));
      m.renderOrder = 3;
      m.visible = false;
      scene.add(m);
      return m;
    });
    let nextRing = 0;

    // --- The ball's trail: warm for topspin, cool for backspin, and it curls with the spin.
    const N = 16, trailPos = new THREE.BufferAttribute(new Float32Array(N * 6), 3).setUsage(THREE.DynamicDrawUsage), along = new Float32Array(N * 4), idx = [];
    for (let i = 0; i < N; i++) { along.set([i / (N - 1), 0, i / (N - 1), 1], i * 4); if (i) idx.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1); }
    const trailGeo = new THREE.BufferGeometry();
    trailGeo.setAttribute('position', trailPos);
    trailGeo.setAttribute('uv', new THREE.BufferAttribute(along, 2));
    trailGeo.setIndex(idx);
    const trailMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uColor: { value: new THREE.Color('#ffffff') }, uSpin: { value: 0 }, uTime: time },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform vec3 uColor; uniform float uSpin, uTime; varying vec2 vUv;
        void main(){ float e = 1.0 - abs(vUv.y * 2.0 - 1.0), f = 1.0 - vUv.x;
        float twist = 0.65 + 0.35 * sin(vUv.x * 26.0 + vUv.y * 5.0 * sign(uSpin) - uTime * 40.0 * uSpin);
        gl_FragColor = vec4(uColor, f * f * e * mix(0.75, twist, min(1.0, abs(uSpin) * 1.6)));
        #include <colorspace_fragment>
        }`,
    });
    const trail = new THREE.Mesh(trailGeo, trailMat);
    trail.frustumCulled = false;
    trail.visible = false;
    trail.renderOrder = 5;
    scene.add(trail);
    const past = Array.from({ length: N }, () => new THREE.Vector3()), dir = new THREE.Vector3(), eye = new THREE.Vector3(), wide = new THREE.Vector3();

    return {
      spot,
      /** 0..1: how much the crowd gets up. It settles by itself. */
      cheer(v) { excite = Math.max(excite, v); },
      ring(x, z, color) {
        const m = rings[nextRing];
        nextRing = (nextRing + 1) % rings.length;
        m.position.set(x, TOP + 0.004, z);
        m.material.uniforms.uT.value = 0;
        m.material.uniforms.uColor.value.set(color);
        m.visible = true;
      },
      trailTo(on, ball, spin) {
        if (!on) { trail.visible = false; return; }
        if (!trail.visible) { for (const p of past) p.copy(ball); trail.visible = true; }
        for (let i = N - 1; i > 0; i--) past[i].copy(past[i - 1]);
        past[0].copy(ball);
        trailMat.uniforms.uSpin.value = spin;
        trailMat.uniforms.uColor.value.set(spin > 0.25 ? '#ff9d3c' : spin < -0.25 ? '#4cc9ff' : '#dfe7ff');
      },
      /** The ribbon turns its flat side to the eye that looks: once for each half of the screen. */
      faceTrail(from) {
        if (!trail.visible) return;
        for (let i = 0; i < N; i++) {
          const a = past[Math.max(0, i - 1)], b = past[Math.min(N - 1, i + 1)];
          wide.crossVectors(dir.subVectors(a, b), eye.subVectors(from, past[i])).normalize().multiplyScalar(0.03 * (1 - i / N));
          trailPos.setXYZ(i * 2, past[i].x + wide.x, past[i].y + wide.y, past[i].z + wide.z);
          trailPos.setXYZ(i * 2 + 1, past[i].x - wide.x, past[i].y - wide.y, past[i].z - wide.z);
        }
        trailPos.needsUpdate = true;
      },
      update(dt) {
        time.value += dt;
        excite = Math.max(0, excite - dt * 0.5);
        cheer.value += (Math.min(1, excite) - cheer.value) * Math.min(1, dt * 7);
        for (const m of rings) if (m.visible) { const u = m.material.uniforms.uT; u.value += dt / 0.45; if (u.value >= 1) m.visible = false; }
      },
    };
  }

  window.SH_PONG_ARENA = { createArena };
})();
