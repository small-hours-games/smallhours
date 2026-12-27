// Small Hours Tennis: what show.js brings with it: the wipe that hides a cut, the sign and the score card drawn
// on the glass, and the cup.
//
//   const p = SH_TENNIS_SHOW_PROPS.createProps(THREE, { scene, names, colors, faces });
//   p.wipe(k)             0..1: shut at 0.5, away at 0 and 1
//   p.sign(on)            'Replay'
//   p.paint({ title, games: [a, b] | null })    writes the card (a picture goes to the chip: do it behind a wipe)
//   p.card(k)             0 away .. 1 there, sliding in from below
//   p.trophy              the cup on its stand, 1.5 m high
//   p.paper(seconds or false, x, z)            confetti
//   p.over(cameras, joined)     which cameras look now; joined: together they show one wide picture
(function () {
  'use strict';

  const FAN = [0x38bdf8, 0xa78bfa, 0xfb7185, 0xfacc15];
  const NAVY = '#0b1530', EDGE = '#4a68ad', WHITE = '#f8fafc', PALE = '#c9d2f5', YELLOW = '#facc15';
  const PAPERS = 110;
  const CARD_W = 1280, CARD_H = 300;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const font = (weight, size) => `${weight} ${size}px 'Fredoka', system-ui, sans-serif`;

  function createProps(THREE, { scene, names = ['', ''], colors = ['#38bdf8', '#fb7185'], faces = [] }) {
    // Everything here is measured in the whole picture, also when two cameras draw a half of it each.
    let looking = [], one = false;
    const uPart = { value: new THREE.Vector3(1, 0, 1.78) };                    // parts, this one's middle, width by height
    const glass = { depthTest: false, depthWrite: false };
    const PART = 'uniform vec3 uPart; vec4 glass(float x, float y){ return vec4(x * uPart.x - uPart.y, y, 0.0, 1.0); }';
    function onGlass(mesh, order) {
      mesh.frustumCulled = false;
      mesh.renderOrder = order;
      mesh.visible = false;
      mesh.onBeforeRender = (renderer, s, camera) => {
        // A camera that is not one of them shows the whole picture by itself.
        const i = looking.indexOf(camera), parts = one && i >= 0 ? looking.length : 1, p = camera.projectionMatrix.elements;
        uPart.value.set(parts, parts > 1 ? 2 * i - (parts - 1) : 0, p[5] / p[0] * parts);
        mesh.material.uniformsNeedUpdate = true;
      };
      if (scene) scene.add(mesh);
      return mesh;
    }

    // --- The wipe
    const shutter = onGlass(new THREE.Mesh(new THREE.BufferGeometry(), new THREE.ShaderMaterial({
      ...glass, transparent: true, blending: THREE.NoBlending, side: THREE.DoubleSide, uniforms: { uAt: { value: 0 }, uPart },
      vertexShader: `attribute vec3 ink; uniform float uAt; varying mediump vec3 vInk; ${PART} void main(){ vInk = ink; gl_Position = glass(position.x + position.y * 0.3 + uAt * 4.6, position.y); }`,
      fragmentShader: 'varying mediump vec3 vInk; void main(){ gl_FragColor = vec4(vInk, 1.0); }',
    })), 1002);
    {
      // Navy, wide enough for the whole picture, and the four cards' colours before and behind it
      const pos = [], ink = [], strip = (a, b, hex) => { for (const [x, y] of [[a, -1], [b, -1], [b, 1], [a, -1], [b, 1], [a, 1]]) { pos.push(x, y, 0); ink.push((hex >> 16 & 255) / 255, (hex >> 8 & 255) / 255, (hex & 255) / 255); } };
      strip(-1.36, 1.36, 0x0b1530);
      FAN.forEach((c, k) => { strip(1.36 + k * 0.14, 1.5 + k * 0.14, c); strip(-1.5 - k * 0.14, -1.36 - k * 0.14, c); });
      shutter.geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      shutter.geometry.setAttribute('ink', new THREE.Float32BufferAttribute(ink, 3));
    }

    // --- Two pieces of paper
    /** box: left, bottom, width, height in shares of half the picture's height; fromLeft: else in the middle. */
    function paper(w, h, order, fromLeft, box) {
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const map = new THREE.CanvasTexture(canvas);
      map.colorSpace = THREE.NoColorSpace;
      map.anisotropy = 4;
      const mesh = onGlass(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
        ...glass, transparent: true, uniforms: { map: { value: map }, uBox: { value: new THREE.Vector4(...box) }, uIn: { value: 1 }, uPart },
        vertexShader: `uniform vec4 uBox; uniform float uIn; varying mediump vec2 vUv; ${PART} void main(){ vUv = uv; gl_Position = glass(${fromLeft ? '-1.0 + (uBox.x + uv.x * uBox.z) / uPart.z' : '(uv.x - 0.5) * uBox.z / uPart.z'}, uBox.y + uv.y * uBox.w - (1.0 - uIn) * (uBox.w + 0.3)); }`,
        fragmentShader: 'precision mediump float; uniform sampler2D map; varying mediump vec2 vUv; void main(){ gl_FragColor = texture2D(map, vUv); }',
      })), order);
      mesh.material.map = map;                                                 // so that SH.stage3d.dispose frees it
      return { mesh, map, x: canvas.getContext('2d') };
    }
    const plate = (x, w, h, r) => { x.clearRect(0, 0, w, h); x.fillStyle = EDGE; x.beginPath(); x.roundRect(0, 0, w, h, r); x.fill(); x.fillStyle = NAVY; x.beginPath(); x.roundRect(6, 6, w - 12, h - 12, r - 6); x.fill(); x.textBaseline = 'middle'; };

    const sign = paper(768, 192, 1000, true, [0.1, -0.9, 1.0, 0.25]);
    function paintSign() {
      const x = sign.x;
      plate(x, 768, 192, 56);
      x.fillStyle = YELLOW;
      for (const k of [0, 1]) { x.beginPath(); x.moveTo(102 + k * 52, 50); x.lineTo(102 + k * 52, 142); x.lineTo(48 + k * 52, 96); x.fill(); }
      x.fillStyle = WHITE; x.font = font(700, 82); x.fillText(tr('Replay'), 196, 68);
      x.fillStyle = PALE; x.font = font(600, 56); x.fillText(tr('Swing to skip it'), 196, 140);
      sign.map.needsUpdate = true;
    }

    const card = paper(CARD_W, CARD_H, 1000, false, [0, -0.86, 2.05, 0.48]);
    let words = { title: '', games: null };
    const pics = [0, 1].map(i => {
      if (!faces[i] || typeof Image === 'undefined') return null;
      const im = new Image();
      im.onload = () => { im.ready = true; paintCard(); };
      im.src = faces[i];
      return im;
    });
    /** Text that gets smaller, and at last shorter, until it fits. */
    function fit(x, text, weight, size, room) {
      for (; size >= 40; size -= 2) { x.font = font(weight, size); if (x.measureText(text).width <= room) return text; }
      let t = [...text];
      while (t.length > 1 && x.measureText(t.join('') + '…').width > room) t.pop();
      return t.length < [...text].length ? t.join('') + '…' : text;
    }
    function paintCard() {
      const x = card.x, mid = CARD_W / 2, y = 190;
      plate(x, CARD_W, CARD_H, 64);
      x.textAlign = 'center';
      x.fillStyle = YELLOW;
      x.fillText(fit(x, words.title || '', 700, 62, CARD_W - 200), mid, 62);
      [0, 1].forEach(i => {
        const s = i ? 1 : -1, cx = mid + s * 524;
        x.fillStyle = colors[i] || '#38bdf8';
        x.beginPath(); x.arc(cx, y, 72, 0, 7); x.fill();
        x.fillStyle = '#e8eefc';
        x.beginPath(); x.arc(cx, y, 63, 0, 7); x.fill();
        if (pics[i] && pics[i].ready) { x.save(); x.beginPath(); x.arc(cx, y, 63, 0, 7); x.clip(); x.drawImage(pics[i], cx - 58, y - 58, 116, 116); x.restore(); }
      });
      // Both names in the same size: nobody is written smaller than the other
      const inner = words.games ? 140 : 70, room = 524 - 82 - inner, texts = [0, 1].map(i => String(names[i] || ''));
      let size = 66;
      for (; size > 40; size -= 2) { x.font = font(600, size); if (texts.every(t => x.measureText(t).width <= room)) break; }
      x.fillStyle = WHITE;
      texts.forEach((t, i) => x.fillText(fit(x, t, 600, size, room), mid + (i ? 1 : -1) * (inner + room / 2), y + 4));
      if (words.games) {
        x.fillStyle = WHITE; x.font = font(700, 138);
        [0, 1].forEach(i => x.fillText(String(words.games[i]), mid + (i ? 86 : -86), y + 8));
        x.fillStyle = EDGE; x.beginPath(); x.roundRect(mid - 20, y - 6, 40, 12, 6); x.fill();
      } else { x.fillStyle = PALE; x.font = font(600, 60); x.fillText(tr('vs'), mid, y + 2); }
      card.map.needsUpdate = true;
    }
    paintSign();
    if (document.fonts && document.fonts.load) Promise.all([document.fonts.load("700 82px 'Fredoka'"), document.fonts.load("600 56px 'Fredoka'")]).then(() => { paintSign(); paintCard(); }, () => {});

    // --- The cup
    const trophy = new THREE.Mesh(cupShape(THREE), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }));
    const shade = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5).rotateX(-Math.PI / 2).translate(0, 0.012, 0), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      vertexShader: 'varying mediump vec2 vUv; void main(){ vUv = uv - 0.5; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying mediump vec2 vUv; void main(){ gl_FragColor = vec4(0.03, 0.03, 0.14, 0.62 * (1.0 - smoothstep(0.2, 0.5, length(vUv)))); }',
    }));
    trophy.add(shade);
    trophy.visible = false;
    if (scene) scene.add(trophy);

    // --- Paper that keeps falling round the winner: one draw call, moved by the shader alone
    const uTime = { value: 0 }, rain = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.ShaderMaterial({
      side: THREE.DoubleSide, uniforms: { uTime },
      vertexShader: `attribute vec3 ink; attribute vec4 seed; uniform float uTime; varying mediump vec3 vInk;
        void main(){
          float t = uTime * (0.75 + seed.w * 0.5) - seed.y * 6.0, turn = t * (1.6 + seed.w * 2.0) + seed.w * 40.0, y = 5.2 - mod(max(t, 0.0), 6.0);
          vec3 p = vec3(position.x * cos(turn), position.y * (0.35 + 0.65 * abs(cos(turn * 0.7))), position.x * sin(turn));
          p += vec3((seed.x - 0.5) * 8.0 + sin(t * 1.3 + seed.w * 9.0) * 0.25, y, (seed.z - 0.5) * 6.0);
          vInk = ink * (0.82 + 0.18 * cos(turn));
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: 'varying mediump vec3 vInk; void main(){ gl_FragColor = vec4(vInk, 1.0); }',
    }));
    {
      const pos = [], ink = [], seed = [], index = [];
      for (let i = 0; i < PAPERS; i++) {
        const hex = FAN[i % 4], own = [0, 1, 2, 3].map(k => (Math.sin((i + 1) * (12.9898 + k * 37.7)) * 43758.5453 % 1 + 1) % 1);
        for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { pos.push(x * 0.045, y * 0.065, 0); ink.push((hex >> 16 & 255) / 255, (hex >> 8 & 255) / 255, (hex & 255) / 255); seed.push(...own); }
        index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
      }
      rain.geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      rain.geometry.setAttribute('ink', new THREE.Float32BufferAttribute(ink, 3));
      rain.geometry.setAttribute('seed', new THREE.Float32BufferAttribute(seed, 4));
      rain.geometry.setIndex(index);
      rain.frustumCulled = false;
      rain.visible = false;
      if (scene) scene.add(rain);
    }

    return {
      trophy,
      /** Seconds since it began, and the place it falls on; false: none. */
      paper(t, x, z) { rain.visible = t !== false; if (rain.visible) { uTime.value = t; rain.position.set(x, 0, z); } },
      wipe(k) { shutter.visible = k > 0 && k < 1; shutter.material.uniforms.uAt.value = k - 0.5; },
      sign(on) { sign.mesh.visible = !!on; },
      paint(next) { words = next; paintCard(); },
      card(k) { card.mesh.visible = k > 0; card.mesh.material.uniforms.uIn.value = clamp(k, 0, 1); },
      over(cameras, joined) { looking = cameras; one = !!joined; },
    };
  }

  /** A gold cup on a dark stand, in one piece. Its shine is painted on, so it glows in every place. */
  function cupShape(THREE) {
    const pos = [], ink = [], c = new THREE.Color(), deep = new THREE.Color(0xa85c08), mid = new THREE.Color(0xf5b020), light = new THREE.Color(0xfff0b0);
    const add = (geo, base) => {
      const g = geo.index ? geo.toNonIndexed() : geo, p = g.attributes.position, m = g.attributes.normal;
      for (let i = 0; i < p.count; i++) {
        pos.push(p.getX(i), p.getY(i), p.getZ(i));
        const shine = 0.45 + 0.38 * Math.sin(Math.atan2(m.getX(i), m.getZ(i)) * 3) + 0.3 * m.getY(i);
        if (base) c.setHex(base).multiplyScalar(0.7 + 0.6 * shine);
        else if (shine < 0.45) c.lerpColors(deep, mid, clamp(shine / 0.45, 0, 1));
        else c.lerpColors(mid, light, clamp((shine - 0.45) / 0.5, 0, 1));
        ink.push(c.r, c.g, c.b);
      }
    };
    const K = 2.1, UP = 0.72;                                                  // how big the cup is, and how high it stands
    const lathe = (list, n) => new THREE.LatheGeometry(list.map(p => new THREE.Vector2(p[0], p[1])), n), cup = g => g.scale(K, K, K).translate(0, UP, 0);
    add(new THREE.CylinderGeometry(0.27, 0.31, UP - 0.05, 8, 1).translate(0, (UP - 0.05) / 2, 0), 0x26387c);
    add(new THREE.CylinderGeometry(0.33, 0.33, 0.05, 8, 1).translate(0, UP - 0.025, 0));
    add(new THREE.CylinderGeometry(0.36, 0.36, 0.05, 8, 1).translate(0, 0.025, 0));
    add(cup(lathe([[0, 0], [0.085, 0], [0.085, 0.045], [0.07, 0.055], [0, 0.055]], 20)), 0x26387c);
    add(cup(lathe([[0.062, 0.055], [0.05, 0.078], [0.018, 0.095], [0.014, 0.135], [0.026, 0.148], [0.016, 0.16], [0.05, 0.18], [0.088, 0.225], [0.103, 0.29], [0.108, 0.35], [0.117, 0.358], [0.108, 0.362], [0.096, 0.35], [0.085, 0.25], [0, 0.2]], 28)));
    for (const s of [-1, 1]) add(cup(new THREE.TorusGeometry(0.052, 0.0095, 6, 14, Math.PI * 1.25).rotateZ(-Math.PI * 0.62).translate(0.098, 0.275, 0).rotateY(s < 0 ? Math.PI : 0)));
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(ink, 3));
    return g;
  }

  window.SH_TENNIS_SHOW_PROPS = { createProps };
})();
