// Midnight Runner: the district "sunrise", the end of the night. An avenue of blossoming trees through a park, then the
// stands along the last stretch, and behind the line the plaza where the best three stand in front of the camera.
//
// Three stretches, so that what is far behind or ahead is not sent to the chip:
//   avenue  from the skyway to 156 m before the line; repeats every 132 m
//   stands  the last 156 m; made once
//   plaza   from the line on; made once. The podium stands 33 m after the line and looks down it.
// Everything that moves (crowd, flags, petals, balloons, water) is moved by one vertex shader, MOVE below: a corner's
// uv.x is its phase, and uv.y is what it does (the whole part) and how much of it (the rest).
(function () {
  'use strict';

  const STANDS = 156, BEHIND = 156;            // metres before and after the line that are made once
  const ONCE = 660;                            // a loop so long that nothing in it is seen twice
  const BACK = 46;                             // what is made once stays this far behind the runners: a whole stand is one row
  const PETALS = 170;
  const GRASS = '#9bdc62', SHADOW = '#4a9a63', SAND = '#efd2a4', STONE = '#e9d8d6', TRUNK = '#7d4b45', HEDGE = '#3f9159';
  const ROSE = { low: '#dd6289', mid: ['#f68fab', '#fba2b8', '#f998b2'], top: '#ffd0d8', bits: ['#ffe3e6', '#ffc3cf', '#fff1ee'] };
  const WHITE = { low: '#d59bb6', mid: ['#f6d3da', '#fbe0e0', '#f3c9d6'], top: '#fffaf0', bits: ['#ffffff', '#fff3df', '#ffd9df'] };
  const GREEN = { low: '#2f7a55', mid: ['#4a9d5a', '#5cab5c', '#54a262'], top: '#b9d86c', bits: ['#cfe37c', '#9ccc66', '#e3e98c'] };
  // What a corner can do (the whole part of uv.y).
  const CROWD = 0, FLAG = 1, PETAL = 2, BALLOON = 3, WATER = 4, BIRD = 5;

  const MOVE = `
    attribute vec3 tint; attribute float glow, row; uniform float uLen, uLine, uFront; uniform vec2 uSpan; varying mediump vec3 vC; varying mediump vec4 vF;
    void main(){
      float kind = floor(uv.y), a = fract(uv.y), ph = uv.x, light = 1.0, z, h;
      vec3 p = position;
      if (kind > 1.5 && kind < 2.5) {              // a petal: falls and sways, over and over
        float t = uTime * (0.75 + 0.4 * fract(ph * 7.31));
        z = 9.0 - mod(9.0 - row - uAt - uTime * 0.8, 72.0);
        vec3 c = vec3(floor(p.x / 100.0) * 0.1, floor(p.y / 100.0) * 0.1, 0.0); vec3 o = vec3(mod(p.xy, 100.0) - 50.0, position.z - row);
        o *= 1.0 - smoothstep(1.0, 5.0, z); float s = sin(uTime * 3.0 + ph), q = cos(uTime * 3.0 + ph);
        p.x = c.x + o.x + sin(t * 1.7 + ph) * 0.8; p.y = mod(c.y - t * 1.5, 11.5) + 0.05 + o.y * q; z += o.y * s; light = 0.92 + 0.16 * q;
      } else if (kind > 2.5 && kind < 3.5) {       // a balloon: so far away that it hardly comes closer
        z = position.z + (uAt - uLine) * 0.13; p.y += sin(uTime * 0.5 + ph) * 0.7; p.x += sin(uTime * 0.23 + ph) * 0.8;
      } else if (kind > 4.5) {                     // a white bird on its round
        float r = uTime * 0.35 + ph; z = position.z + (uAt - uLine) * 0.13 + sin(r) * 9.0; p.x += cos(r) * 16.0; p.y += a * sin(uTime * 8.0 + ph * 5.0) * 1.1;
      } else {
        z = loopZ(row, uLen, uFront) + position.z - row;
        if (kind < 0.5) {                          // the crowd: hops, and a wave that runs along the stand
          float w = pow(max(0.0, sin(uTime * 1.9 + position.z * 0.075)), 6.0);
          p.y += a * (abs(sin(uTime * 4.6 + ph)) * 0.42 + w * 0.65); p.x += a * a * sin(uTime * 6.0 + ph * 3.0) * 0.16;
          light = 1.0 + 0.12 * w;
        } else if (kind < 1.5) {                   // cloth: held at a = 0
          float s = uTime * 5.0 + ph - a * 6.0; z += sin(s) * a * 0.55; p.y += sin(s * 0.7 + 1.0) * a * 0.16; light = 1.0 + 0.2 * cos(s) * min(1.0, a * 2.0);
        } else light = 0.8 + 0.35 * sin(uTime * 2.2 + ph);
      }
      // Only between the metres of this stretch: the avenue's people do not stand on the skyway
      float at = uAt - (kind < 1.5 || kind == 4.0 ? loopZ(row, uLen, uFront) : z);
      if (kind != 3.0 && kind != 5.0 && (at < uSpan.x || at >= uSpan.y)) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); vC = vec3(0.0); vF = vec4(0.0); return; }
      h = haze(z) * (1.0 - 0.45 * glow); if (kind > 2.5 && kind != 4.0) h = min(h, 0.3 + 0.0022 * max(0.0, -z - 60.0));
      vC = tint * mix(uAmb, vec3(uLamp), glow) * light * (1.0 - h); vF = vec4(uFog * h, 1.0 - h);
      gl_Position = projectionMatrix * viewMatrix * vec4(bend(vec3(p.xy, z)), 1.0);
    }`;
  const MOVE_COLOR = 'varying mediump vec3 vC; varying mediump vec4 vF; void main(){ gl_FragColor = vec4(vC + vF.rgb, 1.0); }';

  function build(THREE, kit, span) {
    const { HALF, LOOP, FAN, BRAND } = kit, LINE = kit.length, rand = kit.rand(7), edge = HALF + 0.6;
    const pick = list => list[Math.floor(rand() * list.length)], range = (a, b) => a + rand() * (b - a);
    const m4 = new THREE.Matrix4(), e = new THREE.Euler(), q = new THREE.Quaternion(), one = new THREE.Vector3(), at = new THREE.Vector3();

    // --- One small picture for the whole park: the upper half blossom, the lower half lawn, and one white spot for whatever
    // has no pattern. Everything else that has a colour gets it from its corners
    const leaves = kit.paint(512, 512, ctx => {
      const r = kit.rand(3), blob = (x, y, f) => { for (const dx of [-512, 0, 512]) f(x + dx, y); };
      ctx.fillStyle = '#d3c0cc'; ctx.fillRect(0, 0, 512, 256);
      for (let i = 0; i < 430; i++) {
        const x = r() * 512, y = r() * 276 - 10, d = 10 + r() * 9, t = r() * 6, l = Math.round(214 + 41 * Math.min(1, i / 300) - r() * 14);
        blob(x, y, (cx, cy) => {
          for (let j = 0; j < 5; j++) {
            const k = t + j * 1.257, px = cx + Math.cos(k) * d * 0.55, py = cy + Math.sin(k) * d * 0.55, g = ctx.createRadialGradient(cx, cy, d * 0.1, px, py, d * 0.55);
            g.addColorStop(0, `rgb(${l - 14},${l - 48},${l - 36})`); g.addColorStop(0.55, `rgb(${l},${l - 8},${l - 4})`); g.addColorStop(1, `rgb(${Math.min(255, l + 8)},${l},${l})`);
            ctx.fillStyle = g; ctx.beginPath(); ctx.arc(px, py, d * 0.44, 0, 6.3); ctx.fill();
          }
        });
      }
      ctx.save(); ctx.beginPath(); ctx.rect(0, 256, 512, 256); ctx.clip();
      ctx.fillStyle = '#ececec'; ctx.fillRect(0, 256, 512, 256);
      for (let i = 0; i < 900; i++) {
        const x = r() * 512, y = 256 + r() * 256, h = 8 + r() * 13, dark = r() < 0.5;
        ctx.fillStyle = dark ? 'rgba(170,195,175,.55)' : 'rgba(255,255,235,.75)';
        blob(x, y, (cx, cy) => { ctx.beginPath(); ctx.moveTo(cx - 2.6, cy); ctx.lineTo(cx + (r() - 0.5) * 7, cy - h); ctx.lineTo(cx + 2.6, cy); ctx.fill(); });
      }
      ctx.restore();
      ctx.fillStyle = '#ffffff'; ctx.fillRect(250, 122, 12, 12);
    }, true);
    leaves.wrapS = leaves.wrapT = THREE.RepeatWrapping;
    const PLAIN = [0.5, 0.75, 0.5, 0.75];

    // --- The kit's shape, and beside it bodies that bring a colour for every corner. Those (crowns, crowd, lawn: most of the
    // park) go straight into the lists below: through the kit's add they took twice as long
    function shape(leafy) {
      const s = kit.shape(), add = s.add, quads = s.quads, setRow = s.row, geometry = s.geometry, count = s.count, own = { pos: [], paint: [], row: [], uv: [], idx: [] };
      let row = 0;
      s.own = own;
      s.row = z => { row = z; return setRow(z); };
      s.add = (g, m, color, o) => add(g, m, color, leafy && !(o && o.uv) ? { ...o, uv: PLAIN } : o);
      s.quads = (list, color, o) => quads(list, color, leafy && !(o && o.uv) ? { ...o, uv: PLAIN } : o);
      s.count = () => count() + own.idx.length / 3;
      s.painted = (pos, paint, idx, uv) => {
        const first = own.pos.length / 3, n = pos.length / 3;
        for (let i = 0; i < pos.length; i++) { own.pos.push(pos[i]); own.paint.push(paint[i]); }
        for (let i = 0; i < n; i++) { own.row.push(row); if (uv) own.uv.push(uv[i * 2], uv[i * 2 + 1]); else own.uv.push(PLAIN[0], PLAIN[1]); }
        for (let i = 0; i < idx.length; i++) own.idx.push(first + idx[i]);
      };
      s.geometry = () => {
        const g = geometry(), first = g.attributes.position.count, n = own.row.length, all = new Uint32Array(g.index.count + own.idx.length);
        const join = (name, size, more) => { const a = new Float32Array((first + n) * size); a.set(g.attributes[name].array); if (more) a.set(more, first * size); g.setAttribute(name, new THREE.BufferAttribute(a, size)); };
        join('position', 3, own.pos); join('tint', 3, own.paint); join('glow', 1); join('row', 1, own.row); join('uv', 2, own.uv);
        all.set(g.index.array);
        for (let i = 0, k = g.index.count; i < own.idx.length; i++) all[k + i] = first + own.idx[i];
        g.setIndex(new THREE.BufferAttribute(all, 1));
        return g;
      };
      return s;
    }
    /** pos, colors: flat lists; index: corners of the triangles; uv: what the corners do, or where they are in the picture. */
    function patch(s, pos, colors, index, uv, o) {
      if (colors) return s.painted(pos, colors, index, uv);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setIndex(index);
      g.computeVertexNormals();
      s.add(g, null, o.color, o);
      g.dispose();
    }

    // --- Ground: lawn that rises to low hills, with bands of sun lying across it
    const COLS = [edge, 7.7, 11.2, 14.6, 18, 26, 36, 50, 68, 92];
    const wave = (a, len) => Math.sin(a / len * Math.PI * 2);
    const lift = (x, z, len) => x < 15 ? 0 : (0.5 + 0.5 * wave(z, len / 2) * wave(x + z * 0.3, 60)) * Math.min(1, (x - 15) / 26) * 2.2 + Math.max(0, x - 40) * 0.13;
    const flatPond = (k, x, m) => k > 0 && x > 15 && x < 46 && m > 52 && m < 92;
    const col = {};
    const rgb = hex => { if (!col[hex]) { const v = kit.srgb(hex); col[hex] = [v.r, v.g, v.b]; } return col[hex]; };
    const mixed = (a, b, k, l) => [0, 1, 2].map(i => (a[i] + (b[i] - a[i]) * k) * (l || 1));
    function ground(s, from, to, len, o = {}) {
      const step = 6, G = rgb(GRASS), D = rgb('#7cc95e'), SUN = rgb('#f6f08a'), HILL = rgb('#bfcf78');
      for (let m = from; m < to; m += step) {
        s.row(-m);
        for (const k of [-1, 1]) for (let i = 0; i < COLS.length - 1; i++) {
          if (o.skip && o.skip(k, i, m)) continue;
          const pos = [], paint = [], uv = [], stripe = Math.round(m / step) % 2, path = i === 2 && !o.lawn, verge = i === 0;
          for (const [x, z] of [[COLS[i], -m], [COLS[i + 1], -m], [COLS[i], -m - step], [COLS[i + 1], -m - step]]) {
            const pond = o.pond && flatPond(k, x, -z % len);
            pos.push(k * x, pond ? 0 : lift(x, -z * k, len), z);
            const sun = Math.max(0, wave(z * 2 + x * 1.4, len / 2)) ** 2;
            let v = mixed(stripe ? D : G, SUN, i === 1 && !o.lawn ? (stripe === (k > 0 ? 0 : 1) ? 0.6 : 0.1) : 0.6 * sun, 0.98);
            if (x > 40) v = mixed(v, HILL, 0.5);
            if (path) v = mixed(rgb(SAND), rgb('#ffe9bd'), sun);
            if (verge) v = mixed(rgb('#93d466'), rgb('#7fc35e'), stripe);
            paint.push(...v);
            if (path) uv.push(0.5, 0.75); else uv.push(x / 7 + k * 0.3, z === -m ? 0.02 : 0.48);
          }
          patch(s, pos, paint, k > 0 ? [0, 1, 2, 2, 1, 3] : [0, 2, 1, 2, 3, 1], uv);
        }
      }
    }
    /** A flat disc on the ground, stretched: a shadow, a flower bed. ends: colour in the middle and at the rim. */
    function disc(s, x, y, z, rx, rz, mid, rim, sides = 10, up = 0, turn = 0) {
      const pos = [x, y + up, z], paint = [...rgb(mid)], idx = [];
      for (let i = 0; i < sides; i++) {
        const a = i / sides * Math.PI * 2, u = Math.cos(a) * rx, w = Math.sin(a) * rz;
        pos.push(x + u * Math.cos(turn) - w * Math.sin(turn), y, z + u * Math.sin(turn) + w * Math.cos(turn));
        paint.push(...rgb(rim || mid));
        idx.push(0, 1 + (i + 1) % sides, 1 + i);
      }
      patch(s, pos, paint, idx);
    }

    // --- Trees. The sun stands low ahead, so their shadows lie towards the camera
    const ico = kit.own(new THREE.IcosahedronGeometry(1, 1)), ICO = ico.attributes.position;
    const put = (g, x, y, z, rx, ry, rz, turn) => m4.compose(at.set(x, y, z), q.setFromEuler(e.set(0, turn || 0, 0)), one.set(rx, ry, rz));
    /** Blossom that catches the light: single petals sitting on the crown, added to pos and paint. */
    function bits(out, x, y, z, r, n, colors) {
      const pos = [], paint = [], idx = [];
      for (let i = 0; i < n; i++) {
        const a = range(0, Math.PI * 2), u = range(-0.35, 1), w = Math.sqrt(1 - u * u), nx = Math.cos(a) * w, nz = Math.sin(a) * w, d = r * range(0.9, 1.04), b = range(0.025, 0.045), c = rgb(pick(colors)), t = range(0, 6);
        const px = x + nx * d, py = y + u * d * 0.86, pz = z + nz * d, k = idx.length;
        // two directions along the crown's skin
        const ax = -Math.sin(a), az = Math.cos(a), bx = -nx * u, by = w, bz = -nz * u;
        for (let j = 0; j < 3; j++) { const f = t + j * 2.094, cu = Math.cos(f) * b, su = Math.sin(f) * b; pos.push(px + ax * cu + bx * su, py + by * su, pz + az * cu + bz * su); paint.push(...c); idx.push(k + j); }
      }
      for (let i = 0; i < idx.length; i += 3) {      // towards the outside
        const g = i * 3, ux = pos[g + 3] - pos[g], uy = pos[g + 4] - pos[g + 1], uz = pos[g + 5] - pos[g + 2], vx = pos[g + 6] - pos[g], vy = pos[g + 7] - pos[g + 1], vz = pos[g + 8] - pos[g + 2];
        const out = (uy * vz - uz * vy) * (pos[g] - x) + (uz * vx - ux * vz) * (pos[g + 1] - y) + (ux * vy - uy * vx) * (pos[g + 2] - z);
        if (out < 0) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; }
      }
      for (const i of idx) { out.pos.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); out.paint.push(paint[i * 3], paint[i * 3 + 1], paint[i * 3 + 2]); out.uv.push(0.5, 0.75); }
    }
    /** A crown of round clouds of blossom. Light and shade follow the whole crown: deep between the clouds, pale on top. */
    function makeCrown(C, n, sparkle) {
      const r = 1, pos = [], paint = [], uv = [], out = { pos, paint, uv };
      const list = [[0, r * 0.12, 0, r * 0.72]], start = range(0, 6), low = rgb(C.low), mid = rgb(pick(C.mid)), top = rgb(C.top);
      for (let i = 0; i < n; i++) {
        const a = start + i / n * Math.PI * 2, down = i % 2;
        list.push([Math.cos(a) * r * 0.64, r * (down ? -0.24 : 0.1), Math.sin(a) * r * 0.64, r * (down ? 0.42 : 0.5) * range(0.92, 1.1)]);
      }
      if (n > 2) list.push([r * range(-0.25, 0.25), r * 0.62, r * range(-0.2, 0.2), r * 0.48], [r * range(-0.5, 0.5), r * 0.42, r * range(0.2, 0.5), r * 0.36]);
      for (const b of list) {
        const turn = range(0, 6), cs = Math.cos(turn), sn = Math.sin(turn), u0 = rand(), wraps = b[3] > 0.45 ? 2 : 1;
        for (let i = 0; i < ICO.count; i += 3) {
          const p = [], open = [1, 1, 1];              // open: 0 where a corner sits in the fold to another cloud
          for (let j = 0; j < 3; j++) { const nx = ICO.getX(i + j) * cs - ICO.getZ(i + j) * sn, ny = ICO.getY(i + j), nz = ICO.getX(i + j) * sn + ICO.getZ(i + j) * cs; p.push([b[0] + nx * b[3], b[1] + ny * b[3] * 0.88, b[2] + nz * b[3], nx, ny, nz]); }
          let hidden = false;
          for (const c of list) if (c !== b) {
            const d = p.map(q => Math.hypot(q[0] - c[0], (q[1] - c[1]) / 0.88, q[2] - c[2]) / c[3]);
            if (d[0] < 0.93 && d[1] < 0.93 && d[2] < 0.93) hidden = true;
            for (let j = 0; j < 3; j++) open[j] = Math.min(open[j], Math.max(0, (d[j] - 0.92) * 2.1));
          }
          if (hidden) continue;                        // inside another cloud: never seen
          // The picture goes round the cloud without a seam; the poles take the direction of their neighbours
          const pole = p.map(q => Math.abs(q[4]) > 0.99), first = Math.atan2(p[pole[0] ? 1 : 0][5], p[pole[0] ? 1 : 0][3]);
          const turnOf = p.map((q, j) => { if (pole[j]) return null; let a = Math.atan2(q[5], q[3]); while (a - first > Math.PI) a -= 2 * Math.PI; while (first - a > Math.PI) a += 2 * Math.PI; return a; });
          for (let j = 0; j < 3; j++) {
            const q = p[j], a = turnOf[j] ?? (turnOf[(j + 1) % 3] + turnOf[(j + 2) % 3]) / 2;
            const h = 0.5 + 0.32 * q[4] + 0.32 * q[1] / r, k = Math.max(0, Math.min(1, h)) * (0.5 + 0.5 * open[j]);
            pos.push(q[0], q[1], q[2]);
            paint.push(...(k < 0.5 ? mixed(low, mid, k * 2) : mixed(mid, top, k * 2 - 1)));
            uv.push(u0 + a / 6.28319 * wraps, 0.75 + 0.235 * q[4]);
          }
        }
        if (sparkle) bits(out, b[0], b[1], b[2], b[3], sparkle, C.bits);
      }
      out.idx = pos.map((_, i) => i).slice(0, pos.length / 3);
      return out;
    }
    // Three crowns of every kind are worked out; a tree gets one of them, turned round: working out every tree took too long.
    const crowns = new Map();
    function crown(s, x, y, z, r, C, n, sparkle) {
      const key = C.low + n + (sparkle ? 'b' : '');
      if (!crowns.has(key)) crowns.set(key, []);
      const kinds = crowns.get(key), i = Math.floor(rand() * 3), k = kinds[i] || (kinds[i] = makeCrown(C, n, sparkle)), turn = range(0, 6.283), cs = Math.cos(turn) * r, sn = Math.sin(turn) * r, pos = new Array(k.pos.length);
      for (let j = 0; j < pos.length; j += 3) { pos[j] = x + k.pos[j] * cs - k.pos[j + 2] * sn; pos[j + 1] = y + k.pos[j + 1] * r; pos[j + 2] = z + k.pos[j] * sn + k.pos[j + 2] * cs; }
      patch(s, pos, k.paint, k.idx, k.uv);
    }
    function bigTree(s, x, z, h, r, C, o = {}) {
      const lean = -Math.sign(x) * 0.5;       // a little over the road
      s.place(new THREE.CylinderGeometry(0.24, 0.5, h, 7, 1, true).translate(0, h / 2, 0), x, 0, z, TRUNK, { roll: -lean * 0.16, shade: 0.5, top: '#a5685a' });
      for (const k of [-1, 1]) s.place(new THREE.CylinderGeometry(0.1, 0.2, r * 1.1, 5, 1, true).translate(0, r * 0.55, 0), x + lean * 0.6, h * 0.72, z, TRUNK, { roll: k * 0.75, tilt: k * 0.3 });
      crown(s, x + lean, h + r * 0.42, z, r, C, o.n ?? 4, o.bits ?? 4);
      if (o.shadow !== false) disc(s, x + Math.sign(x) * 0.1, 0.05, z + 4.4, 1.75, 5.6, SHADOW, '#63b562', 10);
      // Petals on the grass around the foot
      for (let i = 0; i < 9; i++) { const px = x + range(-1.7, 1.6), pz = z + range(-3, 5), w = range(0.1, 0.2); s.quad([[px - w, 0.08, pz], [px, 0.08, pz + w], [px, 0.08, pz - w], [px + w, 0.08, pz]], pick(C.bits), { flat: true }); }
    }
    const smallTree = (s, x, y, z, h, r, C, n = 2) => {
      s.cyl(0.3, 0.2, h, x, y, z, TRUNK, { sides: 5, open: true });
      crown(s, x, y + h + r * 0.35, z, r, C, n, 0);
    };

    // --- What stands in the park
    /** A flower bed: a stone edge and low cushions of flowers. */
    function bed(s, x, z, rx, rz, colors, n = 8) {
      disc(s, x, 0.06, z, rx + 0.18, rz + 0.18, STONE, '#dccbd0', 12);
      disc(s, x, 0.1, z, rx, rz, '#5aa85a', '#4a9a58', 12, 0.05);
      for (let i = 0; i < 3; i++) cushion(s, x + (i - 1) * rx * 0.16, z + (rx > rz ? 0 : (i - 1) * rz * 0.58), rx * (rx > rz ? 0.94 : 0.86), rz * (rx > rz ? 0.9 : 0.42), 0.42 + 0.12 * (i % 2), colors[i], x + (rx > rz ? (i - 1) * rx * 0.6 : 0), n);
    }
    function cushion(s, x, z, rx, rz, h, color, mx, count) {
      const C = rgb(color), pos = [], paint = [], idx = [];
      if (rx > rz) { x = mx; rx *= 0.4; }
      disc(s, x, 0.1, z, rx, rz, '#6fbf5c', '#4a9a58', 8, h * 0.6);
      for (let i = 0; i < count; i++) {             // flowers: a cup of petals open to the sky, bright inside
        const a = i * 2.4, d = Math.sqrt((i + 0.5) / count) * 0.92, px = x + Math.cos(a) * d * rx, pz = z + Math.sin(a) * d * rz, py = 0.12 + h * 0.6 * (1 - d) + range(0.12, 0.24), w = range(0.21, 0.3), n = pos.length / 3, t = range(0, 6);
        pos.push(px, py - 0.05, pz); paint.push(...mixed(C, rgb('#ffd34d'), 0.6));
        for (let j = 0; j < 5; j++) { const b = t + j * 1.2566; pos.push(px + Math.cos(b) * w, py + 0.05 - Math.sin(b) * w * 0.62, pz + Math.sin(b) * w * 0.8); paint.push(...mixed(C, [1, 1, 1], j % 2 ? 0.25 : 0)); idx.push(n, n + 1 + (j + 1) % 5, n + 1 + j); }
      }
      patch(s, pos, paint, idx);
    }
    const hedge = (s, x, z, w, d, h = 1.1) => s.box(w, h, d, x, 0, z, HEDGE, { top: '#8cc763', shade: 0.45 });
    function lamp(s, x, z) {
      s.cyl(0.13, 0.07, 3.5, x, 0, z, '#3d4a78', { sides: 6, open: true });
      s.cyl(0.26, 0.16, 0.4, x, 0, z, '#33406c', { sides: 6 });
      s.cyl(0.2, 0.32, 0.55, x, 3.45, z, '#fff0c2', { glow: 1, sides: 6 });
      s.cyl(0.4, 0.05, 0.28, x, 3.98, z, '#3d4a78', { sides: 6 });
    }
    function bench(s, x, z, turn) {
      const f = (w, h, d, dx, y, dz, c, top) => { const sn = Math.sin(turn), cs = Math.cos(turn); s.box(w, h, d, x + dx * cs + dz * sn, y, z - dx * sn + dz * cs, c, { turn, top }); };
      for (let i = 0; i < 3; i++) f(2, 0.08, 0.17, 0, 0.5, -0.2 + i * 0.21, '#c77b4a', '#f0ad70');
      for (let i = 0; i < 2; i++) f(2, 0.2, 0.07, 0, 0.76 + i * 0.26, -0.36, '#c77b4a', '#f0ad70');
      for (const k of [-1, 1]) f(0.1, 1.1, 0.12, k * 0.86, 0, -0.42, '#33406c'), f(0.1, 0.5, 0.5, k * 0.86, 0, -0.1, '#33406c');
    }
    /** A round stall with a striped roof; what it sells stands on top, big enough to read at speed. */
    function kiosk(s, x, z, color, sells) {
      const R = 1.75, N = 12;
      disc(s, x, 0.05, z, 3, 3, SAND, '#d9b98d', 12);
      s.cyl(R, R, 1.15, x, 0, z, color, { sides: N, open: true, top: '#ffffff', shade: 0.2 });
      s.cyl(R + 0.2, R + 0.2, 0.14, x, 1.15, z, '#fff3e0', { sides: N });
      s.cyl(R * 0.72, R * 0.72, 1.45, x, 1.2, z, '#ffd58a', { sides: 8, open: true, glow: 0.9 });
      for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283; s.cyl(0.07, 0.07, 1.4, x + Math.cos(a) * R, 1.2, z + Math.sin(a) * R, '#fff6ea', { sides: 4, open: true }); }
      for (let i = 0; i < N; i++) {
        const a = i / N * 6.283, b = (i + 1) / N * 6.283, p = (t, r, y) => [x + Math.cos(t) * r, y, z + Math.sin(t) * r], cc = i % 2 ? '#fff6ea' : color;
        s.quad([p(b, 2.45, 2.55), p(a, 2.45, 2.55), p(b, 0.25, 3.7), p(a, 0.25, 3.7)], cc, { shade: 0.1 });
        s.quad([p(b, 2.5, 2.25), p(a, 2.5, 2.25), p(b, 2.45, 2.55), p(a, 2.45, 2.55)], cc, { shade: 0.1 });
      }
      if (sells === 'ice') {
        s.place(new THREE.ConeGeometry(0.55, 1.7, 8).rotateX(Math.PI), x, 4.4, z, '#e09a4f', { roll: 0.16 });
        s.ball(0.62, x - 0.15, 5.4, z, '#ffb3c7', { top: '#ffe0e6' }); s.ball(0.5, x - 0.25, 6.05, z, '#fff3dc'); s.ball(0.15, x - 0.3, 6.6, z, '#ef4a63', { detail: 0 });
      } else if (sells === 'donut') {
        s.place(new THREE.TorusGeometry(0.72, 0.36, 7, 14), x, 4.75, z, '#ff9dbb', { top: '#ffd3de', shade: 0.15 });
        for (let i = 0; i < 9; i++) { const a = i * 0.698; s.box(0.09, 0.22, 0.09, x + Math.cos(a) * 0.72, 4.65 + Math.sin(a) * 0.72, z + 0.34, pick(FAN), { flat: true, roll: a }); }
      } else {
        s.cyl(0.5, 0.68, 1.15, x, 3.85, z, '#ffffff', { sides: 10, top: '#ffffff' }); s.cyl(0.62, 0.64, 0.34, x, 4.25, z, BRAND.sky, { sides: 10, open: true });
        s.place(new THREE.TorusGeometry(0.3, 0.09, 5, 8), x + 0.75, 4.45, z, '#ffffff');
        s.cyl(0.58, 0.58, 0.05, x, 5, z, '#8a5340', { sides: 10 });
      }
    }
    function bandstand(s, x, z) {
      const N = 8, p = (i, r, y) => { const a = (i + 0.5) / N * 6.283; return [x + Math.cos(a) * r, y, z + Math.sin(a) * r]; };
      s.cyl(4, 3.8, 0.5, x, 0, z, '#d8c3cf', { sides: N, top: '#ffeadb' }); s.cyl(3.5, 3.4, 0.35, x, 0.5, z, '#e6d3da', { sides: N, top: '#fff0df' });
      for (let i = 0; i < N; i++) { const c = p(i, 3, 0.8); s.cyl(0.13, 0.13, 3.1, c[0], c[1], c[2], '#fffaf2', { sides: 5, open: true }); s.ball(0.16, c[0], 3.75, c[2], '#ffe9a8', { glow: 1, detail: 0 }); }
      s.cyl(3.6, 3.6, 0.35, x, 3.9, z, '#fff3e4', { sides: N });
      s.cyl(3.7, 1.9, 1.3, x, 4.25, z, '#5b8fe0', { sides: N, open: true, top: '#9cc6ff', shade: 0.1 }); s.cyl(1.9, 0.3, 1, x, 5.55, z, '#6fa3ec', { sides: N, open: true, top: '#c3deff', shade: 0.1 });
      s.ball(0.3, x, 6.8, z, BRAND.yellow, { detail: 1 });
    }
    /** The crescent moon of the logo, in gold on a plinth. */
    function moon(s, x, y, z, r, turn) {
      const N = 12, pos = [], idx = [], out = [];
      for (let i = 0; i <= N; i++) {
        const a = 0.55 + i / N * (Math.PI * 2 - 1.75), t = Math.sin(i / N * Math.PI) * 0.62 * r, cx = Math.cos(a), cy = Math.sin(a);
        out.push([cx * r, cy * r, cx * (r - t), cy * (r - t)]);
      }
      const cs = Math.cos(turn), sn = Math.sin(turn);
      for (const w of [0.28, -0.28]) for (const o of out) for (const j of [0, 2]) pos.push(x + o[j] * cs + w * sn, y + o[j + 1], z - o[j] * sn + w * cs);
      const B = (N + 1) * 2;
      for (let i = 0; i < N; i++) {
        const a = i * 2;
        idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3, B + a, B + a + 1, B + a + 2, B + a + 1, B + a + 3, B + a + 2);
        idx.push(a, B + a, a + 2, a + 2, B + a, B + a + 2, a + 1, a + 3, B + a + 1, a + 3, B + a + 3, B + a + 1);
      }
      patch(s, pos, null, idx, null, { color: '#f6b52c', top: '#ffe27a', shade: 0.1 });
    }
    function pond(s, w, x, z) {
      const N = 18, rim = (i, k) => { const a = i / N * 6.283; return [x + Math.cos(a) * 11.5 * k * (1 + 0.1 * Math.sin(a * 3)), z + Math.sin(a) * 13 * k * (1 + 0.08 * Math.cos(a * 2))]; };
      const pos = [x, 0.09, z], paint = [...rgb('#ffd3a6')], idx = [];
      for (const [k, c] of [[0.6, '#f7a9ae'], [1, '#7fa6d8']]) for (let i = 0; i < N; i++) { const p = rim(i, k); pos.push(p[0], 0.09, p[1]); paint.push(...rgb(c)); }
      for (let i = 0; i < N; i++) { const j = (i + 1) % N; idx.push(0, 1 + j, 1 + i, 1 + i, 1 + j, 1 + N + i, 1 + N + i, 1 + j, 1 + N + j); }
      patch(s, pos, paint, idx);
      for (let i = 0; i < N; i++) { const a = rim(i, 1), b = rim(i + 1, 1), c = rim(i, 1.07), d = rim(i + 1, 1.07); s.quad([[c[0], 0.2, c[1]], [a[0], 0.24, a[1]], [d[0], 0.2, d[1]], [b[0], 0.24, b[1]]], i % 2 ? '#ead9d0' : '#d9c3c4', { flat: true }); }
      for (let i = 0; i < 22; i++) {                 // light on the water, moving
        const a = range(0, 6.283), d = Math.sqrt(rand()) * 0.85, px = x + Math.cos(a) * 11 * d, pz = z + Math.sin(a) * 12 * d, l = range(0.5, 1.5), h = 0.07, ph = range(0, 6);
        w.quad([[px - l, 0.13, pz], [px, 0.13, pz + h * 2], [px, 0.13, pz - h * 2], [px + l, 0.13, pz]], '#fff2cf', { flat: true, uv: [ph, WATER, ph, WATER] });
      }
      // The bridge: a high arch across the far half
      const B = 9, arc = t => 0.35 + Math.sin(t * Math.PI) * 2.7, bz = z - 3.5;
      for (let i = 0; i < B; i++) {
        const a = i / B, b = (i + 1) / B, xa = x - 12.6 + a * 25.2, xb = x - 12.6 + b * 25.2, ya = arc(a), yb = arc(b);
        s.quad([[xa, ya, bz + 1.1], [xb, yb, bz + 1.1], [xa, ya, bz - 1.1], [xb, yb, bz - 1.1]], '#e9b98c');
        for (const k of [1.12, -1.12]) {
          s.quad([[xa, ya - 0.42, bz + k], [xb, yb - 0.42, bz + k], [xa, ya + 0.1, bz + k], [xb, yb + 0.1, bz + k]], '#e5506e', { both: true, shade: 0 });
          s.quad([[xa, ya + 0.85, bz + k], [xb, yb + 0.85, bz + k], [xa, ya + 1.04, bz + k], [xb, yb + 1.04, bz + k]], '#ff7f93', { both: true, shade: 0 });
          s.box(0.14, 0.95, 0.12, xa, ya, bz + k, '#e5506e', { top: '#ffd9a0' });
        }
      }
      for (const [dx, dz, t] of [[-6.5, 5, 0.5], [-4.6, 6.4, 0.2], [2, 3.5, -0.4]]) {      // swans
        const sx = x + dx, sz = z + dz;
        s.place(new THREE.IcosahedronGeometry(0.5, 1).scale(0.75, 0.55, 1.15), sx, 0.42, sz, '#ffffff', { turn: t, shade: 0.2 });
        s.place(new THREE.CylinderGeometry(0.08, 0.12, 0.85, 5).translate(0, 0.42, 0), sx + Math.sin(t) * 0.45, 0.5, sz + Math.cos(t) * 0.45, '#ffffff', { turn: t, tilt: 0.12 });
        s.box(0.17, 0.16, 0.36, sx + Math.sin(t) * 0.65, 1.28, sz + Math.cos(t) * 0.65, '#ffffff', { turn: t }); s.box(0.1, 0.08, 0.2, sx + Math.sin(t) * 0.9, 1.29, sz + Math.cos(t) * 0.9, '#ff8a3c', { turn: t });
      }
      for (let i = 0; i < 9; i++) { const a = range(0, 6.283); disc(s, x + Math.cos(a) * range(7, 9.6), 0.12, z + Math.sin(a) * range(7, 10.5), 0.55, 0.45, '#6fb866', '#4b9a5a', 7); }
      for (let i = 0; i < 7; i++) { const p = rim(range(0, N), 1.08), g = range(0.5, 0.9); s.place(new THREE.IcosahedronGeometry(g, 0).scale(1.2, 0.6, 1), p[0], 0.15, p[1], '#c9b5bd', { turn: rand() * 6, top: '#f3e2da' }); }
    }

    // --- People, flags, balloons: the moving mesh
    const SHIRTS = ['#38bdf8', '#a78bfa', '#fb7185', '#facc15', '#ffffff', '#4ade80', '#ff9f5a', '#f472b6', '#5b7cf0'], SKIN = ['#f6c7a0', '#e2a578', '#b97850', '#8a5638', '#ffdcbf'], HAIR = ['#3a2a35', '#6b4030', '#d99a4a', '#2b3157', '#c2523f', '#f1d9a8'];
    // A person is put together once per look and side, and then only moved, coloured and made bigger: eight hundred of them
    // would take too long. Sides that no camera on the road can see are left out, half of every round body.
    const SHIRT = 0, FACE = 1, TOP = 2, HAT = 3, INK = 4, LEGS = 5, MOUTH = 6, LOOKS = 8, folk = new Map();
    const HATS = [...FAN, '#ffffff', '#ff9f5a'], TROUSERS = ['#39406a', '#4a5a94', '#6b4a5a', '#d8c8b0'];
    function makePerson(k, fine, no) {
      const look = 0.5 + 0.7 * ((no * 0.37) % 1), fx = -k * Math.cos(look), fz = Math.sin(look), sx = -fz, sz = fx, out = { pos: [], slot: [], light: [], sway: [], idx: [], sx, sz };
      const EYES = [[-k * 0.95, 0.25, 0.2], [-k * 0.6, 0.2, 0.77], [-k * 0.2, 0.15, 0.97], [-k * 0.6, 0.6, 0.5]];
      const world = p => [sx * p[0] + fx * p[2], p[1], sz * p[0] + fz * p[2]];
      const LOW = CROWD + 0.45, up = no % 4 !== 3, dressed = no % 3;                 // 0: hair, 1: a hat, 2: a cap or a bun
      /** One triangle or square: corners [aside, up, ahead], n: which way each looks. */
      const face = (ps, ns, slot, sway = LOW, l = 1, keep) => {
        const w = ns.map(world);
        if (!keep && !EYES.some(v => w.some(n => n[0] * v[0] + n[1] * v[1] + n[2] * v[2] > 0.05))) return;
        const first = out.pos.length / 3;
        ps.forEach((p, i) => { const q = world(p), n = w[i], d = Math.max(0, n[0] * -0.42 + n[1] * 0.72 + n[2] * 0.55); out.pos.push(...q); out.slot.push(slot); out.light.push(l * (0.72 + 0.32 * d + 0.08 * n[1])); out.sway.push(Array.isArray(sway) ? sway[i] : sway); });
        out.idx.push(first, first + 1, first + 2); if (ps.length > 3) out.idx.push(first + 2, first + 1, first + 3);
      };
      /** Rings one over the other: [height, half width, half depth, how far ahead]. slotOf(ring, ahead 1 .. behind -1) */
      const rings = (list, n, slotOf, tilt = 0.2) => {
        const at = (r, i) => { const a = (i + 0.5) / n * 6.2832; return [Math.sin(a) * r[1], r[0], Math.cos(a) * r[2] + (r[3] || 0)]; };
        const nor = (r, i, y) => { const a = (i + 0.5) / n * 6.2832, c = Math.sqrt(1 - y * y); return [Math.sin(a) * c, y, Math.cos(a) * c]; };
        for (let j = 0; j < list.length - 1; j++) for (let i = 0; i < n; i++) {
          const p = list[j], q = list[j + 1], y0 = p[4] ?? tilt, y1 = q[4] ?? tilt, a = [at(p, i), at(p, i + 1), at(q, i), at(q, i + 1)], m = [nor(p, i, y0), nor(p, i + 1, y0), nor(q, i, y1), nor(q, i + 1, y1)], slot = slotOf(j, Math.cos((i + 1) / n * 6.2832));
          if (q[1] < 0.02) face(a.slice(0, 3), m.slice(0, 3), slot); else if (p[1] < 0.02) face([a[0], a[3], a[2]], [m[0], m[3], m[2]], slot); else face(a, m, slot);
        }
      };
      if (fine) {
        rings([[0, 0.2, 0.18], [0.36, 0.25, 0.2]], 6, () => LEGS, 0);
        rings([[0.34, 0.3, 0.25, 0, 0], [0.72, 0.31, 0.25, 0, 0.05], [0.98, 0.27, 0.2, 0, 0.6], [1.12, 0.1, 0.1, 0, 0.8]], 6, j => (j === 1 && no % 4 === 1 ? HAT : SHIRT));
        const C = 1.42, r = 0.31, ball = [[-1, 0], [-0.62, 0.78], [-0.05, 1], [0.42, 0.9], [0.8, 0.6], [1, 0]].map(([y, w]) => [C + y * r, w * r, w * r, 0, y]);
        rings(ball, 7, (j, ahead) => (j >= 3 || (ahead < 0.2 && j >= 1) ? TOP : FACE));
        const dot = (x, y, w, h, slot, l) => face([[x, y - h, 0], [x + w, y, 0], [x - w, y, 0], [x, y + h, 0]].map(([u, v]) => [u, v, Math.sqrt(Math.max(0, 0.325 * 0.325 - u * u - (v - C) * (v - C)))]), Array(4).fill([0, 0, 1]), slot, LOW, l, true);
        for (const e of [-1, 1]) dot(e * 0.105, C + 0.03, 0.035, 0.062, INK, 1);
        dot(0, C - 0.125, 0.1, 0.045, MOUTH, 1);
        if (dressed === 1) { rings([[1.55, 0.44, 0.44, 0, 0.7], [1.6, 0.27, 0.27, 0, 0.7], [1.8, 0.22, 0.22, 0, 0.3], [1.83, 0, 0, 0, 1]], 7, () => HAT); }
        else if (dressed === 2) { if (no % 2) { rings([[1.52, 0.33, 0.33, 0, 0.1], [1.7, 0.25, 0.25, 0, 0.5], [1.79, 0, 0, 0, 1]], 7, () => HAT); face([[-0.2, 1.53, 0.28], [0.2, 1.53, 0.28], [-0.14, 1.53, 0.54], [0.14, 1.53, 0.54]], Array(4).fill([0, 1, 0]), HAT, LOW, 0.9, true); } else rings([[1.68, 0.05, 0.05, 0, -0.5], [1.8, 0.14, 0.14, 0, 0], [1.93, 0, 0, 0, 1]], 5, () => TOP); }
      } else {
        rings([[0, 0.24, 0.2, 0, 0], [0.92, 0.29, 0.22, 0, 0.1], [1.12, 0.1, 0.1, 0, 0.8]], 5, () => SHIRT);
        rings([[1.12, 0.12, 0.12, 0, -0.8], [1.32, 0.29, 0.29, 0, -0.1], [1.57, 0.27, 0.27, 0, 0.5], [1.75, 0, 0, 0, 1]], 6, (j, ahead) => (j === 2 || ahead < -0.2 ? (dressed === 1 ? HAT : TOP) : FACE));
        for (const e of [-1, 1]) face([[e * 0.1 - 0.045, 1.42, 0.3], [e * 0.1 + 0.045, 1.42, 0.3], [e * 0.1, 1.51, 0.3]], Array(3).fill([0, 0, 1]), INK, LOW, 1, true);
      }
      for (const e of [-1, 1]) {                     // arms: up in the air, or down
        const h = up ? 0.68 + 0.2 * ((no * 0.29 + (e > 0 ? 0.4 : 0)) % 1) : -0.42, o = up ? 0.46 + 0.14 * ((no * 0.43) % 1) : 0.4, A = [e * 0.24, 0.93, 0], B = [e * o, 0.93 + h, 0.12], M = [0, 1, 2].map(i => A[i] + (B[i] - A[i]) * 0.8), t = 0.085, S = [LOW, LOW, 0.85, 0.85];
        const sq = (p, q, w, d) => [[p[0] - w, p[1], p[2] + d], [p[0] + w, p[1] + (up ? -0.03 : 0), p[2] + d], [q[0] - w * 0.8, q[1], q[2] + d], [q[0] + w * 0.8, q[1], q[2] + d]];
        face(sq(A, M, t, 0.08), Array(4).fill([0, 0.1, 1]), SHIRT, S, 1, true);
        if (fine) {                                  // the arm's other side, and a round hand
          const q = [[A[0] + e * t, A[1], 0.08], [A[0] + e * t, A[1], -0.08], [M[0] + e * t * 0.8, M[1], M[2] + 0.08], [M[0] + e * t * 0.8, M[1], M[2] - 0.08]]; face(q, Array(4).fill([e, 0, 0]), SHIRT, S);
          const g = 0.1, H = [[-g, 0, 0], [0, -g, 0], [0, 0, g], [g, 0, 0], [0, g, 0]].map(v => [B[0] + v[0], B[1] + v[1], B[2] + v[2]]);
          for (const [a, b, c] of [[0, 1, 2], [1, 3, 2], [3, 4, 2], [4, 0, 2]]) face([H[a], H[b], H[c]], [[0, 0, 1], [0, 0, 1], [0, 0.3, 1]], FACE, 0.95, 1, true);
        } else face(sq(M, B, t, 0.08), Array(4).fill([0, 0.2, 1]), FACE, [0.85, 0.85, 0.95, 0.95], 1, true);
      }
      out.up = up;
      return out;
    }
    /** One of the crowd. Looks to the road (-k) and a little back towards the runners. fine: seen from near, with a face. */
    function person(w, x, y, z, k, scale, fine) {
      const no = Math.floor(rand() * LOOKS * 3), key = `${k}${fine}${no}`, ph = range(0, 6.283);
      let t = folk.get(key); if (!t) folk.set(key, t = makePerson(k, fine, no));
      const shirt = pick(SHIRTS), colors = [shirt, pick(SKIN), pick(HAIR), pick(HATS.filter(c => c !== shirt)), '#3a2036', pick(TROUSERS), '#9c2f45'].map(rgb), n = t.slot.length, pos = new Array(n * 3), paint = new Array(n * 3), u = new Array(n * 2);
      for (let i = 0; i < n; i++) {
        const c = colors[t.slot[i]], l = t.light[i];
        pos[i * 3] = x + t.pos[i * 3] * scale; pos[i * 3 + 1] = y + t.pos[i * 3 + 1] * scale; pos[i * 3 + 2] = z + t.pos[i * 3 + 2] * scale;
        paint[i * 3] = c[0] * l; paint[i * 3 + 1] = c[1] * l; paint[i * 3 + 2] = c[2] * l; u[i * 2] = ph; u[i * 2 + 1] = t.sway[i];
      }
      patch(w, pos, paint, t.idx, u);
      if (t.up && rand() < 0.2) {                    // a little flag in the hand
        const { sx, sz } = t, c = rgb(pick(FAN)), h = y + 1.6 * scale, X = x + sx * 0.5, Z = z + sz * 0.5;
        patch(w, [X, h, Z, X, h + 0.75, Z, X + sx * 0.85, h + 0.72, Z + sz * 0.85, X + sx * 0.85, h + 0.25, Z + sz * 0.85], [...c, ...c, ...c, ...c], [0, 1, 2, 0, 2, 3], [ph, 0.95, ph, 0.95, ph, 0.98, ph, 0.98]);
      }
    }
    /** A tall flag: pole into the still mesh, cloth into the moving one. */
    function flag(s, w, x, z, h, color, second, k = Math.sign(x)) {
      s.cyl(0.1, 0.06, h, x, 0, z, '#f4eaf0', { sides: 5, open: true }); s.ball(0.17, x, h + 0.1, z, BRAND.yellow, { detail: 0 });
      const N = 5, W = 2.1, H = 3.3, pos = [], paint = [], u = [], idx = [], ph = range(0, 6), A = rgb(color), C = rgb(second);
      for (let i = 0; i <= N; i++) {
        const a = i / N, x0 = x + k * a * W, cut = H * (0.12 + 0.3 * a);
        for (const [y, c] of [[h - 0.1 - 0.1 * a, A], [h - H * 0.45 + cut * 0.15, A], [h - H * 0.45 + cut * 0.15, C], [h - H + cut, C]]) { pos.push(x0, y, z); paint.push(...c); u.push(ph, FLAG + a * 0.98); }
        if (i) { const b = i * 4; for (const j of [0, 2]) idx.push(b - 4 + j, b + j, b - 3 + j, b - 3 + j, b + j, b + 1 + j); }
      }
      patch(w, pos, paint, idx, u);
    }
    /** Little pennants on a line across the road; its lowest point stays above everybody. */
    function bunting(s, w, z, y, wide) {
      const N = 18, sag = t => y + 1.7 * (2 * t - 1) ** 2, pos = [], paint = [], u = [], idx = [];
      for (let i = 0; i < N; i++) {
        const a = i / N, b = (i + 1) / N, xa = (a * 2 - 1) * wide, xb = (b * 2 - 1) * wide, n = pos.length / 3, c = rgb(FAN[i % 4]), ph = i * 0.7;
        pos.push(xa + 0.1, sag(a), z, xb - 0.1, sag(b), z, (xa + xb) / 2, (sag(a) + sag(b)) / 2 - 1.15, z);
        paint.push(...mixed(c, [1, 1, 1], 0.12), ...mixed(c, [1, 1, 1], 0.12), ...c); u.push(ph, FLAG, ph, FLAG, ph, FLAG + 0.5); idx.push(n, n + 1, n + 2);
        s.quad([[xa, sag(a) - 0.03, z], [xb, sag(b) - 0.03, z], [xa, sag(a) + 0.05, z], [xb, sag(b) + 0.05, z]], '#fff4e2', { flat: true, both: true });
      }
      patch(w, pos, paint, idx, u);
      for (const k of [-1, 1]) { s.cyl(0.14, 0.09, y + 1.9, k * wide, 0, z, '#f4eaf0', { sides: 6, open: true }); s.ball(0.24, k * wide, y + 2, z, BRAND.yellow, { detail: 0 }); }
    }
    function balloon(w, x, y, z, r, colors, basket = '#a8643c') {
      const ph = range(0, 6), uv = [ph, BALLOON, ph, BALLOON], N = 14, prof = [[0.12, -1.22], [0.42, -0.92], [0.78, -0.45], [0.98, 0.05], [0.95, 0.42], [0.72, 0.78], [0.38, 0.98], [0.01, 1.05]];
      for (let i = 0; i < N; i++) {
        const a = i / N * 6.283, b = (i + 1) / N * 6.283, pos = [], idx = [], paint = [], u = [], c = rgb(colors[i % colors.length]);
        prof.forEach(([pr, py], j) => {
          for (const t of [a, b]) {
            pos.push(x + Math.cos(t) * pr * r, y + py * r, z + Math.sin(t) * pr * r);
            // Bright towards the sun at one side, a soft violet shade underneath
            const l = 0.8 + 0.2 * Math.max(-1, Math.cos(t + 2.2)) + 0.16 * py;
            paint.push(...mixed(c, rgb('#7a5fae'), Math.max(0, 0.32 - 0.36 * l), Math.min(1.1, l))); u.push(ph, BALLOON);
          }
          if (j) { const k = j * 2; idx.push(k - 2, k, k - 1, k - 1, k, k + 1); }
        });
        patch(w, pos, paint, idx, u);
      }
      w.box(r * 0.3, r * 0.24, r * 0.3, x, y - r * 1.75, z, basket, { uv, top: '#e0a06a' });
      for (const k of [-1, 1]) for (const j of [-1, 1]) w.quad([[x + k * r * 0.14, y - r * 1.52, z + j * r * 0.14], [x + k * r * 0.16, y - r * 1.52, z + j * r * 0.14], [x + k * r * 0.12, y - r * 1.2, z + j * r * 0.1], [x + k * r * 0.14, y - r * 1.2, z + j * r * 0.1]], '#6b4a5a', { flat: true, both: true, uv });
    }

    const meshes = [];                         // [mesh, from]
    const lenOf = v => ({ value: v });
    /** Trees, lawn and all that stands still. The kit's own picture shader would make every white petal a lamp. */
    function park(s, from, to, len) {
      const m = kit.scenery(s.geometry(), { loop: len, front: len === ONCE ? BACK : kit.FRONT, span: [from, to], map: leaves });
      m.material.fragmentShader = 'uniform sampler2D map; varying vec2 vUv; varying mediump vec3 vC; varying mediump vec4 vF; void main(){ gl_FragColor = vec4(vC * texture2D(map, vUv).rgb + vF.rgb, 1.0); }';
      // The first tree's shadow lies towards us: it ends where the park does, and does not hang in the air over the city
      if (from === span[0]) m.material.vertexShader = m.material.vertexShader.replace('paint(z);', 'if (position.y < 0.6) z = min(z, uAt - uSpan.x); paint(z);');
      meshes.push([m, from]);
      return m;
    }
    function moving(s, from, to, len, all) {
      const m = kit.scenery(s.geometry(), { loop: len, front: len === ONCE ? BACK : kit.FRONT, span: [from, to], all });
      m.material.dispose();
      m.material = kit.mat(MOVE, MOVE_COLOR, { uniforms: { uLen: lenOf(len), uFront: lenOf(len === ONCE ? BACK : kit.FRONT), uLine: lenOf(LINE + 33), uSpan: lenOf(new THREE.Vector2(from, to)) }, opts: { side: THREE.DoubleSide } });
      meshes.push([m, from]);
      return m;
    }

    // ===== The avenue
    const s = shape(true), w = shape(), aveEnd = LINE - STANDS;
    ground(s, 0, LOOP, LOOP, { pond: true });
    const BEDS = [['#ff6f91', '#ffffff', '#ff9db4'], ['#a78bfa', '#ffffff', '#c9b6ff'], ['#ffd84d', '#fff6d6', '#ffab5c'], ['#58b8ff', '#ffffff', '#9ad7ff']];
    for (let i = 0; i < LOOP / 12; i++) for (const k of [-1, 1]) {
      const m = i * 12 + (k > 0 ? 6 : 0), z = -m, C = (i + (k > 0 ? 1 : 0)) % 3 === 2 ? WHITE : ROSE;
      s.row(z);
      const h = range(5.2, 6.2);
      bigTree(s, k * range(9.3, 9.8), z - 4, h, range(3.5, 4.1), C, { n: i % 2 ? 4 : 3 });
      bed(s, k * 9.5, z - 9.7, 0.95, 1.7, BEDS[(i + (k > 0 ? 2 : 0)) % 4]);
      if (i % 2) bench(s, k * 11.9, z - 9.6, k > 0 ? -Math.PI / 2 : Math.PI / 2); else lamp(s, k * 11.4, z - 9.6);
      const wet = k > 0 && m > 44 && m < 90;
      if (!wet) {
        if (i % 3 !== 1) hedge(s, k * 15.4, z - 4.5, 0.9, 7);
        const x = range(19, 23), zz = z - range(3, 8);
        if (i % 3 !== 0) smallTree(s, k * x, lift(x, -zz * k, LOOP) - 0.2, zz, 3.2, range(2.6, 3.4), pick([GREEN, WHITE, ROSE]));
      }
      const fx = range(33, 40), fz = z - range(2, 9);                    // the wood behind the lawn
      if (i % 3 !== 2 || wet) smallTree(s, k * (wet ? 50 : fx), lift(wet ? 50 : fx, -fz * k, LOOP) - 0.3, fz, 3.6, range(4, 5.4), i % 4 === 1 ? ROSE : GREEN, 1);
    }
    s.row(-15); kiosk(s, 18.3, -21, BRAND.rose, 'ice');
    s.row(-104); kiosk(s, 18.3, -110, BRAND.sky, 'coffee');
    s.row(-62); kiosk(s, -18.3, -68, BRAND.violet, 'donut');
    s.row(-26); bandstand(s, -23, -32);
    s.row(-92); disc(s, -21, 0.05, -98, 4.4, 4.4, SAND, '#d9b98d', 14); s.cyl(1.5, 1.2, 1.3, -21, 0, -98, '#dcc9d2', { sides: 8, top: '#fff2e4' }); moon(s, -21, 3.6, -98, 2.2, 0.5); bed(s, -21, -94, 3, 1.1, BEDS[2]);
    s.row(-72); w.row(-72); pond(s, w, 29.5, -71);
    for (let i = 0; i < 16; i++) { const k = i % 2 ? 1 : -1, m = i * 8.2 + 3; w.row(-m); person(w, k * range(12.2, 14), 0, -m - 2, k, 1.12, true); }
    park(s, span[0], aveEnd, LOOP);
    moving(w, span[0], aveEnd, LOOP);

    // ===== In the air: petals, balloons, birds. All the way
    const air = shape();
    for (let i = 0; i < PETALS; i++) {
      // The shader takes the middle of a petal out of the hundreds of its corners (see PETAL there)
      const x = Math.round(range(-17, 17) * 10) * 100 + 50, y = Math.round(range(0, 11.5) * 10) * 100 + 50, z = -range(0, 72), b = range(0.07, 0.13), ph = range(0, 6), c = rgb(pick(i % 3 ? ROSE.bits : WHITE.bits));
      air.row(z);
      patch(air, [x - b, y, z, x, y - b * 1.5, z, x, y + b * 1.5, z, x + b, y, z], [...c, ...c, ...c, ...c], [0, 1, 2, 2, 1, 3], Array.from({ length: 8 }, (_, j) => j % 2 ? PETAL : ph));
    }
    air.row(0);
    balloon(air, -36, 24, -68, 6.2, [BRAND.rose, '#fff1e2']);
    balloon(air, 39, 25, -76, 6.6, [BRAND.sky, '#fff1e2', BRAND.sky, BRAND.yellow]);
    balloon(air, 25, 14, -96, 5, [BRAND.violet, '#ffe2ea']);
    balloon(air, -60, 15, -100, 5.4, [BRAND.yellow, '#ff9f6a']);
    balloon(air, -25, 33, -118, 5, ['#ffffff', BRAND.sky, BRAND.rose, BRAND.yellow]);
    balloon(air, 68, 34, -112, 5.6, [BRAND.rose, BRAND.violet]);
    for (let i = 0; i < 7; i++) {
      const x = 19 + i * 2.4, y = 20 + Math.abs(i - 3) * 0.9, z = -52 - i, ph = i * 0.1, c = rgb('#ffffff'), d = rgb('#ffe3d0'), b = BIRD, f = BIRD + 0.95;
      patch(air, [x, y, z + 0.35, x, y, z - 0.45, x - 1, y + 0.1, z - 0.2, x + 1, y + 0.1, z - 0.2], [...c, ...c, ...d, ...d], [0, 1, 2, 0, 3, 1], [ph, b, ph, b, ph, f, ph, f]);
    }
    moving(air, span[0], LINE + BEHIND + 200, ONCE, true);      // these go their own way, wherever their row is

    // ===== The last stretch and the plaza
    let winner = null, face = null, behind = '#fff6e6', paintWords = null;
    const signs = shape(), words = kit.paint(1024, 512, (ctx, art) => { paintWords = () => paintSigns(ctx, art); paintWords(); });
    function paintSigns(ctx, art) {
      const S = SH.stage3d;
      // 0: a long banner (1024 x 104)
      const g = ctx.createLinearGradient(0, 0, 1024, 0);
      g.addColorStop(0, '#2b2a72'); g.addColorStop(0.5, '#6d3f9c'); g.addColorStop(1, '#2b2a72');
      ctx.fillStyle = g; ctx.fillRect(0, 0, 1024, 104);
      S.drawFanStrip(ctx, 0, 0, 1024, 9, 6); S.drawFanStrip(ctx, 0, 95, 1024, 9, 6);
      if (art.logo) { const h = 58, wd = h * art.logo.width / art.logo.height; for (const x of [170, 854]) ctx.drawImage(art.logo, x - wd / 2, 23, wd, h); }
      ctx.fillStyle = '#fff3d6'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = '700 50px Fredoka, system-ui, sans-serif'; ctx.fillText(tr('SUNRISE PARK'), 512, 54);
      // 1: the big screen (640 x 384 at 0, 112)
      ctx.save(); ctx.translate(0, 112);
      const sky = ctx.createLinearGradient(0, 0, 0, 384);
      sky.addColorStop(0, '#2b2a72'); sky.addColorStop(0.55, '#c2568f'); sky.addColorStop(1, '#ffb27a');
      ctx.fillStyle = sky; ctx.fillRect(0, 0, 640, 384);
      ctx.beginPath(); ctx.rect(0, 0, 640, 384); ctx.clip();
      ctx.save(); ctx.translate(320, 250); ctx.fillStyle = 'rgba(255,240,200,.2)';
      for (let i = 0; i < 16; i++) { ctx.rotate(Math.PI / 8); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(560, -50); ctx.lineTo(560, 50); ctx.fill(); }
      ctx.restore();
      if (winner) {
        ctx.fillStyle = winner.color; ctx.beginPath(); ctx.arc(320, 168, 128, 0, 6.3); ctx.fill();
        ctx.save(); ctx.fillStyle = behind; ctx.beginPath(); ctx.arc(320, 168, 114, 0, 6.3); ctx.fill(); ctx.clip();
        if (face) ctx.drawImage(face, 206, 54, 228, 228);
        ctx.restore();
        ctx.fillStyle = '#0b1530'; ctx.fillRect(0, 298, 640, 86);
        ctx.fillStyle = '#facc15'; let px = 60; do { ctx.font = `700 ${px}px Fredoka, system-ui, sans-serif`; px -= 4; } while (ctx.measureText(winner.name).width > 600 && px > 20);
        ctx.fillText(winner.name, 320, 344);
      } else {
        ctx.fillStyle = '#ffe9a8'; ctx.beginPath(); ctx.arc(320, 250, 92, 0, 6.3); ctx.fill();
        if (art.mark) { const h = 190, wd = h * art.mark.width / art.mark.height; ctx.drawImage(art.mark, 320 - wd / 2, 62, wd, h); }
        ctx.fillStyle = '#0b1530'; ctx.fillRect(0, 298, 640, 86);
        ctx.fillStyle = '#fff3d6'; ctx.font = '700 58px Fredoka, system-ui, sans-serif'; ctx.fillText(tr('GOOD MORNING!'), 320, 344);
      }
      ctx.restore();
    }
    const uvOf = (x, y, wd, h) => [(x + 1) / 1024, 1 - (y + h - 1) / 512, (x + wd - 1) / 1024, 1 - (y + 1) / 512];
    const BANNER = uvOf(0, 0, 1024, 104), SCREEN = uvOf(0, 112, 640, 384);

    /** One stand: steps with people, a banner along its foot. m: metre of its near end; k: side; x0: its front. */
    function stand(s, w, k, m, len, x0, rows, roof, close, near = 2) {
      const RISE = 0.78, DEEP = 1.15, FOOT = 1.35, z0 = -m, z1 = -m - len, X = i => k * (x0 + i * DEEP);
      s.row(z0); w.row(z0); signs.row(z0);
      for (let i = 0; i < rows; i++) {
        const y = FOOT + i * RISE, c = i % 2 ? '#5a63a8' : '#6d74bb', a = k > 0 ? z0 : z1, b = k > 0 ? z1 : z0;
        s.quad([[X(i), y, a], [X(i + 1), y, a], [X(i), y, b], [X(i + 1), y, b]], c, { flat: true });
        s.quad([[X(i), i ? y - RISE : 0, b], [X(i), i ? y - RISE : 0, a], [X(i), y, b], [X(i), y, a]], i ? '#474f92' : '#39407c', { flat: true });
      }
      const top = FOOT + (rows - 1) * RISE;
      for (const [z, n] of [[z0, 1], [z1, -1]]) for (let i = 0; i < rows; i++) {     // the ends of the steps
        const y = FOOT + i * RISE, p = [[X(i), 0, z], [X(i + 1), 0, z], [X(i), y, z], [X(i + 1), y, z]];
        s.quad(n * k > 0 ? p : [p[1], p[0], p[3], p[2]], i % 2 ? '#7d78c8' : '#8f86d6', { shade: 0.25 });
      }
      s.box(0.12, 1.1, len, X(rows), top, (z0 + z1) / 2, '#f4eaf0');
      const f = k * (x0 - 0.06), n = Math.max(1, Math.round(len / 13));
      for (let i = 0; i < n; i++) {
        const a = z0 - len * i / n, b = z0 - len * (i + 1) / n;
        signs.quad(k > 0 ? [[f, 0.1, b], [f, 0.1, a], [f, 1.32, b], [f, 1.32, a]] : [[f, 0.1, a], [f, 0.1, b], [f, 1.32, a], [f, 1.32, b]], '#ffffff', { flat: true, uv: BANNER });
      }
      s.box(0.16, 0.12, len, k * (x0 - 0.03), 1.32, (z0 + z1) / 2, BRAND.yellow, { flat: true });
      const gap = close ? 1.36 : 1.5, seats = Math.floor(len / gap);
      for (let i = 0; i < rows; i++) for (let j = 0; j < seats; j++) if (rand() < 0.93) person(w, X(i + 0.5), FOOT + i * RISE, z0 - 0.7 - j * gap - (i % 2) * 0.5, k, range(1.05, 1.24), i < near);
      if (roof) {
        const y0 = top + 3.6, bays = Math.round(len / 2.2);
        for (let i = 0; i <= 3; i++) s.cyl(0.13, 0.13, y0 + 0.4, X(rows) + k * 0.2, 0, z0 - len * i / 3, '#f4eaf0', { sides: 5, open: true });
        for (let i = 0; i < bays; i++) {
          const a = z0 - len * i / bays, b = z0 - len * (i + 1) / bays, xf = X(1.2), xm = X(3), xb = X(rows + 0.4), c = i % 2 ? '#fff4e6' : roof, p = (x, y, z) => [x, y, z];
          s.quad([p(xf, y0 + 1.2, a), p(xm, y0 + 0.95, a), p(xf, y0 + 1.2, b), p(xm, y0 + 0.95, b)], c, { both: true, flat: true });
          s.quad([p(xm, y0 + 0.95, a), p(xb, y0 + 0.1, a), p(xm, y0 + 0.95, b), p(xb, y0 + 0.1, b)], c, { both: true, flat: true });
          s.quad([p(xf, y0 + 0.65, a), p(xf, y0 + 0.65, b), p(xf, y0 + 1.2, a), p(xf, y0 + 1.2, b)], c, { both: true, flat: true });
        }
      }
    }

    const a = shape(true), aw = shape(), A0 = LINE - STANDS;
    ground(a, A0, LINE, LOOP, { lawn: true });
    for (const k of [-1, 1]) {
      stand(a, aw, k, A0 + 34, 30, 9, 4, k > 0 ? BRAND.rose : BRAND.sky);
      stand(a, aw, k, A0 + 78, 30, 9, 4, null);
      stand(a, aw, k, A0 + 120, 30, 9, 4, k > 0 ? BRAND.violet : BRAND.yellow);
      for (const m of [4, 16, 28, 71, 113]) {
        a.row(-A0 - m + 4); bigTree(a, k * 10, -A0 - m, 5.8, 3.8, m % 2 ? WHITE : ROSE, { bits: 3, n: 3 });
      }
      for (const m of [10, 22, 66.5, 75.5, 109.5, 118, 153]) { a.row(-A0 - m); aw.row(-A0 - m); const i = Math.floor(rand() * 4); flag(a, aw, k * 8.3, -A0 - m, 7.4, FAN[i], '#fff4e6'); }
      for (let m = 6; m < STANDS; m += 17) { a.row(-A0 - m + 5); const x = range(21, 27); smallTree(a, k * x, lift(x, m, LOOP) - 0.3, -A0 - m, 4, range(3.4, 4.4), pick([GREEN, ROSE, WHITE]), 1); }
    }
    for (const m of [30, 115]) { a.row(-A0 - m); aw.row(-A0 - m); bunting(a, aw, -A0 - m, 10.9, 8.4); }
    park(a, A0, LINE, ONCE);
    moving(aw, A0, LINE, ONCE);

    // The plaza. P: where the three stand. What is seen from there: |x| up to 0.75 of the distance
    const b = shape(true), bw = shape(), P = LINE + 33;
    ground(b, LINE, LINE + BEHIND, LOOP, { lawn: true, skip: (k, i, m) => i < 3 && m < LINE + 54 });
    for (let m = LINE; m < LINE + 54; m += 6) for (const k of [-1, 1]) {          // paving in place of the grass
      b.row(-m);
      for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) {
        const x0 = edge + (18 - edge) * i / 4, x1 = edge + (18 - edge) * (i + 1) / 4, z0 = -m - j * 2, l = [k * (k > 0 ? x0 : x1), k * (k > 0 ? x1 : x0)];
        b.quad([[l[0], 0.02, z0], [l[1], 0.02, z0], [l[0], 0.02, z0 - 2], [l[1], 0.02, z0 - 2]], (i + j + m / 6) % 2 ? '#e9cdbb' : '#f6e0c8', { flat: true });
      }
    }
    // A round mosaic in the road under the winners: the sun in the brand's colours
    b.row(-P);
    const RINGS = [[0, 2.2, ['#ffe49a', '#ffd878']], [2.2, 2.55, ['#fff7ea']], [2.55, 5, ['#f7b0a8', '#fbc7b0']], [5, 5.35, ['#fff7ea']], [5.35, 8.4, ['#8f83d6', '#a594e4']], [8.4, 8.8, ['#fff7ea']], [8.8, 11, ['#5f86cf', '#6f9ade']]];
    for (const [r0, r1, colors] of RINGS) for (let i = 0; i < 32; i++) {
      const t0 = i / 32 * 6.2832, t1 = (i + 1) / 32 * 6.2832, lim = HALF + 0.08, p = (r, t) => { const x = Math.cos(t) * r; return [Math.max(-lim, Math.min(lim, x)), 0.03, -P + Math.sin(t) * r]; };
      const v = [p(r1, t1), p(r1, t0), p(r0, t1), p(r0, t0)];
      if (v.every(o => o[0] === v[0][0])) continue;
      b.quad(v, colors[i % colors.length], { flat: true });
    }
    for (const k of [-1, 1]) {
      stand(b, bw, k, P + 13, 30, 11.5, 5, null, true);
      stand(b, bw, k, LINE + 4, 22, 11.5, 4, null, false, 1);
      for (const [x, d, h, r, C] of [[9.8, 50, 6, 4.2, ROSE], [10, 62, 6, 4.2, WHITE], [9.8, 74, 6, 4.2, ROSE], [10, 86, 6, 4.4, WHITE], [10, 99, 6, 4.4, ROSE]]) {
        b.row(-P - d + 5); bigTree(b, k * x, -P - d, h, r, C, { bits: d < 60 ? 6 : 0, n: d < 60 ? 5 : 3, shadow: d > 45 });
      }
      for (const [x, d, r, C] of [[20.5, 14, 4.4, WHITE], [22, 24, 5, ROSE], [21.5, 35, 4.8, WHITE], [22, 47, 5.2, ROSE], [30, 30, 6, GREEN], [33, 46, 6.4, GREEN], [31, 62, 6, ROSE], [42, 58, 7, GREEN], [50, 76, 7, GREEN], [24, 72, 5.4, WHITE], [36, 84, 6.6, GREEN]]) {
        b.row(-P - d + 6); smallTree(b, k * x, lift(x, 0, LOOP) - 0.4, -P - d, k < 0 && d < 30 ? 2.4 : 5, r, C);
      }
      for (const [x, d] of [...(k > 0 ? [[8.1, 11.6]] : []), [8.1, 21], [8.1, 31], [8.1, 44.5]]) { b.row(-P - d); bw.row(-P - d); flag(b, bw, k * x, -P - d, 7.6, FAN[(d | 0) % 4], '#fff4e6'); }
      for (const d of [4.5, 16, 26, 36]) { b.row(-P - d + 3); bed(b, k * 8.4, -P - d, 0.95, 2.1, BEDS[(d | 0) % 4], d < 30 ? 18 : 8); }
    }
    // The big screen, turned to the winners
    const screen = (k, x, d, y, wd, h, turn) => {
      const z = -P - d, cs = Math.cos(turn), sn = Math.sin(turn), p = (u, v, o) => [x + u * cs + o * sn, y + v, z - u * sn + o * cs];
      b.row(z); signs.row(z);
      for (const u of [-0.32, 0.32]) b.cyl(0.4, 0.34, y + 1, x + u * wd * cs, 0, z - u * wd * sn - 0.4, '#4a5290', { sides: 6, open: true });
      b.place(new THREE.BoxGeometry(wd + 0.9, h + 0.9, 0.6).translate(0, h / 2, 0), x, y, z, '#28306a', { turn, top: '#5a63a8' });
      signs.quad([p(-wd / 2, 0, 0.36), p(wd / 2, 0, 0.36), p(-wd / 2, h, 0.36), p(wd / 2, h, 0.36)], '#ffffff', { glow: 1, uv: SCREEN });
    };
    screen(-1, -24, 31, 10.4, 11, 6.6, 0.4);
    park(b, LINE, LINE + BEHIND, ONCE);
    moving(bw, LINE, LINE + BEHIND, ONCE);
    kit.scenery(signs.geometry(), { loop: ONCE, front: BACK, span: [A0, LINE + BEHIND], map: words });

    return {
      /** Every frame near here. When the race is over the big screen shows who won it. Nobody races now, so this one picture may be painted. */
      update(dt, sim) {
        // The kit shows a stretch 152 m ahead; after 122 m the haze has all of it, so it waits a little longer.
        const see = kit.U.uAt.value + 122;
        for (let i = 0; i < meshes.length; i++) if (meshes[i][1] > see) meshes[i][0].visible = false;
        if (winner || !sim.podium || !sim.won) return;
        const row = sim.signRows.find(r => r.id === sim.won[0]);
        if (!row) return;
        winner = row;
        const show = img => { face = img || null; paintWords(); words.needsUpdate = true; };
        // The sculpted portrait, as the results have it; the drawn badge only when there is none
        const S = SH.stage3d, drawn = () => (row.face ? S.image(row.face).then(show, () => show()) : show());
        const key = row.avatar || (SH.avatarKeys || []).find(k => SH.avatarDataUrl && SH.avatarDataUrl(k) === row.face), meta = key && SH.avatarMeta ? SH.avatarMeta(key) : null;
        if (meta && meta.disc) S.image(`/characters/portraits/${meta.id}.webp`).then(img => { if (img) { behind = meta.disc; show(img); } else drawn(); }, drawn); else drawn();
      },
    };
  }
  window.SH_RUNNER_DISTRICTS.sunrise = { build };
})();
