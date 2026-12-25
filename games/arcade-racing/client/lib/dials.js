// Small Hours Racing: the parts of the TV's display that never stand still, the track map and the speed.
// They are drawn into the 3D picture, on top. As page elements each one became a layer of its own over the
// canvas, and blending those cost a TV about ten of its sixty frames a second with four players.
(function () {
  'use strict';

  const NAVY = 0x0b1530, PLATE = 0x1b2e5c, PANEL = 0x13234a, SKY = 0x38bdf8, YELLOW = 0xfacc15, ROSE = 0xfb7185, WHITE = 0xf8fafc;
  const ARC = 90, ROUND = 18, TAU = Math.PI * 2;

  /** Flat shapes in pixels (y up), one after the other in the same mesh: what is added later lies on top. */
  function sheet(THREE) {
    const at = [], color = [], index = [], C = new THREE.Color();
    const point = (x, y, c) => { C.setHex(c); at.push(x, y, 0); color.push(C.r, C.g, C.b); return at.length / 3 - 1; };
    return {
      at, color, index,
      /** A filled shape that bulges outwards everywhere. points: [[x, y], …] */
      fill(points, c) { const p = points.map(([x, y]) => point(x, y, c)); for (let i = 2; i < p.length; i++) index.push(p[0], p[i - 1], p[i]); },
      /** A line of the given width; closed joins its ends. */
      line(points, width, c, closed) {
        const n = points.length, rim = [];
        for (let i = 0; i < n; i++) {
          const a = points[closed ? (i + n - 1) % n : Math.max(0, i - 1)], b = points[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
          const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1, k = width / 2 / d;
          rim.push(point(points[i][0] - dy * k, points[i][1] + dx * k, c), point(points[i][0] + dy * k, points[i][1] - dx * k, c));
        }
        for (let i = 0; i < (closed ? n : n - 1); i++) { const a = i * 2, b = (i + 1) % n * 2; index.push(rim[a], rim[a + 1], rim[b], rim[b], rim[a + 1], rim[b + 1]); }
      },
      build(material) {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
        g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
        g.setIndex(index);
        const m = new THREE.Mesh(g, material);
        m.frustumCulled = false;
        return m;
      },
    };
  }
  const disc = (x, y, r, n = ROUND) => Array.from({ length: n }, (_, i) => [x + Math.cos(i / n * TAU) * r, y + Math.sin(i / n * TAU) * r]);
  function box(l, b, w, h, r) {
    const out = [];
    for (const [cx, cy, from] of [[l + w - r, b + h - r, 0], [l + r, b + h - r, 1], [l + r, b + r, 2], [l + w - r, b + r, 3]]) for (let i = 0; i <= 6; i++) {
      const t = (from + i / 6) * Math.PI / 2;
      out.push([cx + Math.cos(t) * r, cy + Math.sin(t) * r]);
    }
    return out;
  }
  const arc = (x, y, r) => Array.from({ length: ARC + 1 }, (_, i) => { const t = Math.PI * (1 - i / ARC); return [x + Math.cos(t) * r, y + Math.sin(t) * r]; });

  // The digits: one small picture with 0-9 and the unit, outlined once instead of on every change.
  const CELL_W = 48, CELL_H = 80, FONT = "'Fredoka', system-ui, sans-serif";
  function paintDigits(ctx) {
    ctx.clearRect(0, 0, 512, 128);
    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.lineJoin = 'round';
    const put = (text, x, y, size, edge) => {
      ctx.font = `700 ${size}px ${FONT}`;
      ctx.strokeStyle = '#0b1530'; ctx.lineWidth = edge; ctx.strokeText(text, x, y + 2); ctx.strokeText(text, x, y);
      ctx.fillStyle = '#ffffff'; ctx.fillText(text, x, y);
    };
    for (let d = 0; d < 10; d++) put(String(d), d * CELL_W + CELL_W / 2, 62, 64, 7);
    put('km/h', 64, 116, 30, 7);
  }

  /** Where things stand on a screen of w x h pixels, with the same sizes as the texts in style.css (--u). */
  function layout(w, h, n, areas) {
    const U = Math.min(h / 100, w * 0.005625);
    const dials = areas.map(([l, b, aw, ah]) => {
      const vw = aw * w, vh = ah * h, u = n === 1 ? Math.min(vh / 100, vw * 0.005625) : n === 2 ? Math.min(vh * 0.0098, vw * 0.011) : Math.min(vh * 0.0152, vw * 0.00855);
      const left = n > 1 && l === 0;
      return { u, x: l * w + (left ? 3 * u + 13.5 * u : vw - 3 * u - 13.5 * u), y: b * h + 10 * u - 3 * u };
    });
    const size = [0, 29, 28, 36, 27][n] * U;
    const map = n === 1 ? [w - 3 * U - size, h - 3 * U - size] : n === 2 ? [w / 2 - size / 2, h - size] : n === 3 ? [w / 2 + 3 + 2 * U, 1.5 * U] : [w / 2 - size / 2, h / 2 - size / 2];
    const rim = size * (n === 4 ? 0.11 : 0.05);
    return { U, dials, map: { x: map[0], y: map[1], size, inX: map[0] + rim, inTop: map[1] + size - rim, scale: (size - 2 * rim) / 100 } };
  }

  /** track: { points, start: [x, y, angle] } in the map's 100 x 100 box, y down. order: the cars, the ones on top last. */
  function create({ THREE, race, people, areas, track, order, paintOf, top }) {
    const n = people.length, scene = new THREE.Scene(), camera = new THREE.OrthographicCamera(0, 1, 1, 0, -1, 1);
    const material = new THREE.MeshBasicMaterial({ vertexColors: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false });
    const plain = [SKY, YELLOW].map(color => new THREE.MeshBasicMaterial({ color, depthTest: false, depthWrite: false, toneMapped: false, fog: false }));
    const goal = order.map(() => [50, 50]), spot = order.map(() => null), shown = people.map(() => 0);
    const picture = document.createElement('canvas');
    picture.width = 512; picture.height = 128;
    const digits = new THREE.CanvasTexture(picture), ink = new THREE.MeshBasicMaterial({ map: digits, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false });
    digits.colorSpace = THREE.SRGBColorSpace;
    const redraw = () => { paintDigits(picture.getContext('2d')); digits.needsUpdate = true; };
    redraw();
    document.fonts?.load?.(`700 64px 'Fredoka'`).then(redraw, () => {});
    const said = people.map(() => -1);
    let numbers = null, readAt = 0;
    let w = 0, h = 0, place = null, sweeps = [], dots = null, before = 0, old = [];

    function clear() { for (const m of old) { scene.remove(m); m.geometry.dispose(); } old = []; }
    const add = (m, k) => { m.renderOrder = k; scene.add(m); old.push(m); return m; };
    const toScreen = (x, y) => [place.map.inX + x * place.map.scale, place.map.inTop - y * place.map.scale];

    function build() {
      clear();
      place = layout(w, h, n, areas);
      camera.right = w; camera.top = h; camera.updateProjectionMatrix();
      const back = sheet(THREE), { map, U } = place, edge = 0.7 * U;
      if (n === 3) back.fill([[w / 2, 0], [w, 0], [w, h / 2], [w / 2, h / 2]], PANEL);
      if (n > 1) back.fill([[w / 2 - 3, 0], [w / 2 + 3, 0], [w / 2 + 3, h], [w / 2 - 3, h]], NAVY);
      if (n > 2) back.fill([[0, h / 2 - 3], [w, h / 2 - 3], [w, h / 2 + 3], [0, h / 2 + 3]], NAVY);
      const plate = (inset, r, c) => (n === 4
        ? back.fill(disc(map.x + map.size / 2, map.y + map.size / 2, map.size / 2 - inset, 48), c)
        : back.fill(box(map.x + inset, map.y + inset, map.size - inset * 2, map.size - inset * 2 + (n === 2 && !inset ? 4 * U : 0), r), c));
      plate(0, 3 * U, NAVY); plate(edge, 2.3 * U, PLATE);
      const line = track.points.map(p => toScreen(p[0], p[1]));
      back.line(line, 8.5 * map.scale, NAVY, true);
      back.line(line, 3.6 * map.scale, WHITE, true);
      const [sx, sy, tilt] = track.start, c = Math.cos(tilt) * 4.5, s = Math.sin(tilt) * 4.5;
      back.line([toScreen(sx - c, sy - s), toScreen(sx + c, sy + s)], 3 * map.scale, ROSE);
      const board = sheet(THREE);
      for (const d of place.dials) board.line(arc(d.x, d.y, 12.15 * d.u), 2.3 * d.u, NAVY);
      add(back.build(material), 1).name = 'map';
      add(board.build(material), 2).name = 'dials';
      sweeps = place.dials.map(d => { const one = sheet(THREE); one.line(arc(d.x, d.y, 12.15 * d.u), 1.22 * d.u, WHITE); return add(one.build(plain[0]), 3); });
      const all = sheet(THREE);
      for (const car of order) {
        const me = people.includes(car), r = (me ? 4.75 : 2.75) * map.scale;
        for (const [size, color] of me ? [[r + 0.25 * U, NAVY], [r, WHITE], [r - 0.3 * U, paintOf(car)]] : [[r, NAVY], [r - 0.2 * U, paintOf(car)]]) all.fill(disc(0, 0, size), color);
      }
      dots = add(all.build(material), 4);
      dots.geometry.attributes.position.setUsage(THREE.DynamicDrawUsage);
      dots.userData.flat = Float32Array.from(all.at);
      // Per player four squares: three digits and the unit.
      const g = new THREE.BufferGeometry(), index = [];
      for (let q = 0; q < people.length * 4; q++) index.push(q * 4, q * 4 + 2, q * 4 + 1, q * 4 + 1, q * 4 + 2, q * 4 + 3);
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(people.length * 48), 3).setUsage(THREE.DynamicDrawUsage));
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(people.length * 32), 2).setUsage(THREE.DynamicDrawUsage));
      g.setIndex(index);
      numbers = new THREE.Mesh(g, ink);
      numbers.frustumCulled = false;
      add(numbers, 5).name = 'speed';
      place.dials.forEach((d, i) => { said[i] = -1; square(i * 4 + 3, d.x, d.y - 2.3 * d.u, 128 * d.u / 10, 40 * d.u / 10, 0, 84, 128, 40); });
    }

    /** One letter's square: its middle and size on the screen, and its place in the picture of digits. */
    function square(q, x, y, sw, sh, px, py, pw, ph) {
      const p = numbers.geometry.attributes.position, t = numbers.geometry.attributes.uv;
      for (let k = 0; k < 4; k++) {
        const right = k & 1, up = k < 2;
        p.setXYZ(q * 4 + k, x + (right ? sw : -sw) / 2, y + (up ? sh : -sh) / 2, 0);
        t.setXY(q * 4 + k, (px + (right ? pw : 0)) / 512, 1 - (py + (up ? 0 : ph)) / 128);
      }
      p.needsUpdate = t.needsUpdate = true;
    }
    function write(i, kmh) {
      if (said[i] === kmh) return;
      said[i] = kmh;
      const d = place.dials[i], text = String(kmh), size = 9.6 * d.u / 64, step = 38 * size;
      for (let k = 0; k < 3; k++) {
        const c = text.charCodeAt(k) - 48, on = k < text.length;
        square(i * 4 + k, d.x + (k - (text.length - 1) / 2) * step, d.y + 3.9 * d.u, on ? CELL_W * size : 0, on ? CELL_H * size : 0, (on ? c : 0) * CELL_W, 0, CELL_W, CELL_H);
      }
    }

    return {
      scene, layout: () => place,
      /** Where a car's dot should be, in the map's 100 x 100 box. It glides there. */
      dot(i, x, y) { goal[i][0] = x; goal[i][1] = y; if (!spot[i]) spot[i] = [x, y]; },
      repaint() { w = 0; },
      /** Draws on top of the finished picture. on: { map, dials: [per player] } */
      draw(renderer, width, height, on) {
        if (!width || !height) return;
        if (width !== w || height !== h) { w = width; h = height; build(); }
        const now = performance.now(), ease = 1 - Math.exp(-Math.min(0.1, (now - before) / 1000) * 9);
        before = now;
        const p = dots.geometry.attributes.position, flat = dots.userData.flat;
        let v = 0;
        for (let i = 0; i < order.length; i++) {
          const s = spot[i] || (spot[i] = [50, 50]), many = (people.includes(order[i]) ? 3 : 2) * ROUND;
          s[0] += (goal[i][0] - s[0]) * ease; s[1] += (goal[i][1] - s[1]) * ease;
          const x = place.map.inX + s[0] * place.map.scale, y = place.map.inTop - s[1] * place.map.scale;
          for (const end = v + many; v < end; v++) { p.array[v * 3] = flat[v * 3] + x; p.array[v * 3 + 1] = flat[v * 3 + 1] + y; }
        }
        p.needsUpdate = true;
        const read = now - readAt > 200;                         // a number could not be read faster
        if (read) readAt = now;
        numbers.visible = on.dials.some(Boolean);
        for (let i = 0; i < people.length; i++) {
          const car = people[i], full = Math.min(1, Math.abs(car.u) * 3.6 / top), m = sweeps[i];
          shown[i] += (full - shown[i]) * ease;
          m.geometry.setDrawRange(0, Math.round(shown[i] * ARC) * 6);
          m.material = plain[car.boost > 0 ? 1 : 0];
          m.visible = on.dials[i];
          if (read || said[i] < 0) write(i, Math.min(999, Math.round(Math.abs(car.u) * 3.6)));
        }
        dots.visible = on.map;
        old[0].visible = on.map || n > 1;                        // it also has the lines between the pictures
        old[1].visible = on.dials.some(Boolean);
        renderer.setScissorTest(false);
        renderer.setViewport(0, 0, width, height);
        renderer.autoClear = false;
        renderer.render(scene, camera);
        renderer.autoClear = true;
      },
      close() { clear(); material.dispose(); ink.dispose(); digits.dispose(); plain.forEach(m => m.dispose()); },
    };
  }

  window.SH_RACE_DIALS = { create, layout };
})();
