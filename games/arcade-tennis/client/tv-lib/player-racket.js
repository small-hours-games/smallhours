// Small Hours Tennis: the racket, and the ribbon a fast one draws in the air.
//
//   racketParts(THREE, look, skin)      Group of opaque parts for the figure's one mesh: origin in the fist,
//                                       tip along +y, glass side +z. The fist that holds it is part of it; skin null: no fist.
//   const s = createStrings(THREE)      one see-through mesh, in the same space
//   const swing = createSwing(THREE, parent); swing(dt, pos, quat, scale, 'fh'|'bh', slow); swing.reset()
//                                       slow: metres a second that are no stroke yet
//
// The glass side has a red moon and red inside the frame, the back a black one: that tells which side is used.
(function () {
  'use strict';

  const HEAD_Y = 0.52, RX = 0.17, RY = 0.212, TIP_Y = HEAD_Y + RY + 0.02;
  const RED = '#e3182f', BLACK = '#15171d';

  // kin: looks with the same kin are too much alike from a sofa and never meet. No frame is ball yellow or red.
  const LOOKS = [
    { id: 'sky', kin: 'blue', frame: '#38bdf8', accent: '#f8fafc', grip: '#0b1530', shoe: '#f8fafc', trim: '#0284c7' },
    { id: 'coral', kin: 'warm', frame: '#ff8a4c', accent: '#fff3e0', grip: '#3b1604', shoe: '#fff7ed', trim: '#f97316' },
    { id: 'violet', kin: 'violet', frame: '#a78bfa', accent: '#f5f3ff', grip: '#2e1065', shoe: '#f5f3ff', trim: '#7c3aed' },
    { id: 'mint', kin: 'green', frame: '#34e39a', accent: '#052e2b', grip: '#0f5f4a', shoe: '#ecfdf5', trim: '#059669' },
    { id: 'pearl', kin: 'white', frame: '#f8fafc', accent: '#1e3a8a', grip: '#5b3420', shoe: '#e2e8f0', trim: '#1e3a8a' },
    { id: 'candy', kin: 'violet', frame: '#ff8ad8', accent: '#831843', grip: '#500b3a', shoe: '#fdf2f8', trim: '#db2777' },
  ];

  /** The same player gets the same look each time, unless somebody has it or one much like it. */
  function lookFor(playerId, taken) {
    const used = [...(taken || [])].map(t => (typeof t === 'string' ? LOOKS.find(l => l.id === t) : t)).filter(Boolean);
    let h = 2166136261;
    for (const c of String(playerId)) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
    h = (h ^ (h >>> 15)) >>> 0;
    const order = LOOKS.map((_, i) => LOOKS[(h + i) % LOOKS.length]);
    return order.find(l => !used.some(u => u.kin === l.kin)) || order.find(l => !used.includes(l)) || order[0];
  }

  /** A tube along points, a little deeper than it is wide, with its own colour. */
  function tube(THREE, points, r, deep, closed, coarse) {
    const path = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(p[0], p[1], 0)), !!closed);
    return new THREE.TubeGeometry(path, closed ? (coarse ? 20 : 36) : (coarse ? 4 : 8), r, coarse ? 5 : 8, !!closed).scale(1, 1, deep);
  }

  function racketParts(THREE, look, skin, coarse) {
    const g = new THREE.Group(), mats = {};
    const put = (geo, color, x, y, z) => {
      const m = new THREE.Mesh(geo, mats[color] || (mats[color] = new THREE.MeshLambertMaterial({ color })));
      m.position.set(x || 0, y || 0, z || 0);
      g.add(m);
      return m;
    };
    const ring = (rx, ry, n) => Array.from({ length: n }, (_, i) => { const a = i / n * Math.PI * 2; return [Math.sin(a) * rx, HEAD_Y - Math.cos(a) * ry]; });
    put(tube(THREE, ring(RX, RY, 14), 0.0165, 1.35, true, coarse), look.frame);
    // The top of the frame in the second colour, as the guard there is
    put(tube(THREE, [-1.0, -0.6, -0.2, 0.2, 0.6, 1.0].map(a => [Math.sin(a) * RX * 1.03, HEAD_Y + Math.cos(a) * RY * 1.03]), 0.0165, 1.2, false, coarse), look.accent);
    // A thin line inside the frame: red on the glass side, black on the back
    for (const [z, color] of [[0.0165, RED], [-0.0165, BLACK]]) put(tube(THREE, ring(RX - 0.013, RY - 0.013, 14), 0.0085, 0.7, true, true), color, 0, 0, z);
    for (const s of [-1, 1]) put(tube(THREE, [[s * 0.012, 0.13], [s * 0.022, 0.2], [s * 0.066, 0.275], [s * 0.112, 0.36]], 0.0145, 1.3, false, coarse), look.frame);
    const n = coarse ? 8 : 12;
    put(new THREE.CylinderGeometry(0.0235, 0.027, 0.27, n), look.grip, 0, 0.035).scale.z = 0.88;
    put(new THREE.CylinderGeometry(0.0275, 0.0255, 0.03, n), look.accent, 0, 0.165);
    put(new THREE.CylinderGeometry(0.029, 0.033, 0.03, n), look.accent, 0, -0.105);
    if (!skin) return g;
    // The fist: a palm on one side of the handle, fingers around it, the thumb across them
    const ball = (r, color, x, y, z, sx, sy, sz) => put(new THREE.SphereGeometry(r, coarse ? 8 : 14, coarse ? 6 : 10), color, x, y, z).scale.set(sx, sy, sz);
    ball(0.074, skin, 0.012, -0.005, 0, 0.92, 1.06, 0.95);
    if (!coarse) {
      for (let i = 0; i < 4; i++) put(new THREE.TorusGeometry(0.047, 0.0205, 6, 12, Math.PI * 1.5).rotateX(Math.PI / 2), skin, -0.012, -0.052 + i * 0.033, 0);
      const thumb = put(new THREE.CapsuleGeometry(0.02, 0.05, 3, 8), skin, -0.012, 0.062, 0.045);
      thumb.rotation.set(0.5, 0, 0.7);
    }
    return g;
  }

  const STRINGS_FRAG = `varying vec2 vP;
    float moon(vec2 p) { return smoothstep(0.075, 0.07, length(p)) * smoothstep(0.058, 0.063, length(p - vec2(0.034, 0.026))); }
    void main(){
      vec2 grid = vP / 0.0205, w = fwidth(grid), d = abs(fract(grid) - 0.5);
      // Close by they are strings, further off a light veil of the same strength.
      vec2 line = smoothstep(0.09 + w, vec2(0.09), 0.5 - d);
      float near = 1.0 - smoothstep(0.35, 0.8, max(w.x, w.y));
      float a = mix(0.3, max(line.x, line.y) * 0.85, near);
      float m = moon(vP), glass = gl_FrontFacing ? 1.0 : 0.0;
      vec3 side = mix(vec3(0.012, 0.013, 0.02), vec3(0.78, 0.012, 0.03), glass);
      vec3 c = mix(mix(vec3(0.95), vec3(1.0, 0.82, 0.82), glass), side, m);
      gl_FragColor = vec4(c, max(a, m * 0.92));
      #include <colorspace_fragment>
    }`;

  function createStrings(THREE) {
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
      vertexShader: `varying vec2 vP; void main(){ vP = position.xy - vec2(0.0, ${HEAD_Y}); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: STRINGS_FRAG,
    });
    const mesh = new THREE.Mesh(new THREE.CircleGeometry(1, 28).scale(RX - 0.008, RY - 0.008, 1).translate(0, HEAD_Y, 0), mat);
    mesh.renderOrder = 3;
    return mesh;
  }

  /**
   * The ribbon behind the head of a racket that turns fast: red for a forehand, white with a dark edge for
   * a backhand. Its points are used round and round; between two frames it follows the arc, for a TV draws
   * few frames in a stroke. It narrows towards its end like the tail of a comet.
   */
  function createSwing(THREE, parent) {
    const N = 41, STEPS = 5, LIFE_S = 0.2, INNER = HEAD_Y - 0.08, OUTER = TIP_Y;
    const pos = new Float32Array(N * 6), life = new Float32Array(N * 4), age = new Float32Array(N).fill(9), strength = new Float32Array(N), idx = [];
    for (let i = 1; i < N; i++) idx.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1);
    const geo = new THREE.BufferGeometry();
    const posAttr = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage), lifeAttr = new THREE.BufferAttribute(life, 2).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', posAttr);
    geo.setAttribute('life', lifeAttr);             // how old (0..1), how strong
    geo.setAttribute('rim', new THREE.BufferAttribute(Float32Array.from({ length: N * 2 }, (_, i) => 1 - i % 2), 1));
    geo.setIndex(idx);
    const color = new THREE.Color(), edge = new THREE.Color();
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, uniforms: { uColor: { value: color }, uEdge: { value: edge } },
      vertexShader: 'attribute vec2 life; attribute float rim; varying vec3 vL; void main(){ vL = vec3(life, rim); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform vec3 uColor, uEdge; varying vec3 vL;
        void main(){
          float old = vL.x, from = mix(0.5 - 0.5 * vL.y, 0.86, old * old), in01 = clamp((vL.z - from) / (1.0 - from), 0.0, 1.0);
          float line = smoothstep(0.88, 0.93, vL.z);
          float a = max(in01 * (0.35 + 0.45 * in01) * 0.8, line * min(0.9, vL.y * 1.5)) * (1.0 - old * old) * smoothstep(0.0, 0.12, old) * min(1.0, vL.y * 2.4);
          gl_FragColor = vec4(mix(uColor, uEdge, line), a);
          #include <colorspace_fragment>
        }`,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.visible = false;
    mesh.renderOrder = 4;
    parent.add(mesh);
    const wasQ = new THREE.Quaternion(), wasAt = new THREE.Vector3(), q = new THREE.Quaternion(), at = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
    let begun = false;
    function follow(dt, position, quat, scale, side, slow) {
      if (!(dt > 0)) return;
      if (!begun || dt > 0.25) { begun = true; age.fill(9); wasQ.copy(quat); wasAt.copy(position); }
      const fast = a.set(0, OUTER * scale, 0).applyQuaternion(quat).add(position).distanceTo(b.set(0, OUTER * scale, 0).applyQuaternion(wasQ).add(wasAt)) / dt;
      const now = Math.max(0, Math.min(1, (fast - slow) / 11));
      pos.copyWithin(STEPS * 6, 0);
      age.copyWithin(STEPS, 0);
      strength.copyWithin(STEPS, 0);
      let seen = false;
      for (let i = 0; i < N; i++) {
        if (i < STEPS) {
          const k = 1 - i / STEPS;
          q.slerpQuaternions(wasQ, quat, k);
          at.lerpVectors(wasAt, position, k);
          a.set(0, OUTER * scale, 0).applyQuaternion(q).add(at).toArray(pos, i * 6);
          b.set(0, INNER * scale, 0).applyQuaternion(q).add(at).toArray(pos, i * 6 + 3);
          age[i] = dt * (1 - k);
          strength[i] = now;
        } else age[i] += dt;
        const old = Math.min(1, age[i] / LIFE_S);
        life[i * 4] = life[i * 4 + 2] = old;
        life[i * 4 + 1] = life[i * 4 + 3] = strength[i];
        if (old < 1 && strength[i] > 0) seen = true;
      }
      wasQ.copy(quat);
      wasAt.copy(position);
      mesh.visible = seen;
      if (!seen) return;
      color.set(side !== 'bh' ? 0xff3b50 : 0xf4f7ff);
      edge.set(side !== 'bh' ? 0xffffff : 0x14161c);
      posAttr.needsUpdate = lifeAttr.needsUpdate = true;
    }
    follow.reset = () => { begun = false; mesh.visible = false; };
    follow.mesh = mesh;
    return follow;
  }

  window.SH_TENNIS_RACKET3D = { HEAD_Y, TIP_Y, RX, RY, LOOKS, lookFor, racketParts, createStrings, createSwing };
})();
