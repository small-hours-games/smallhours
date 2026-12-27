// Small Hours Ping Pong: every word and number on the TV, drawn inside the 3D picture. As page elements
// over the canvas they cost a TV about ten of its sixty frames a second.
//
//   const board = SH_PONG_BOARD.createBoard(THREE, { views, names, colors, box, faces });
//     views   how many people look (1 or 2), or which end each view belongs to, left to right, such as [1]
//     names, colors   per end (0 and 1); box: the element around the canvas; faces: picture addresses, optional
//   i is always the end, also when the computer plays there: what is said to an end without a view is dropped.
//   board.score(i, n)   board.serving(i or null)   board.matchPoint(i or null)
//   board.note(i, text, seconds)      quiet line at the bottom; '' takes it away; no seconds: it stays
//   board.tip(i, text, off, seconds)  yellow words in the note's place for a moment. off: how many seconds the swing was too early
//                                     (below 0) or too late; with it comes the timing bar
//   board.shout(i, text, detail, color, seconds)   the big words. '' takes them away
//   board.low(on)                     the big words stand near the bottom, where they cover nobody's face
//   board.count(n)                    3, 2, 1 for everybody; 0 takes it away
//   board.rally(n)                    each hit. Seen from 5; it also moves the big words out of the way of play
//   board.update(dt)                  once a frame, in real time also while the match runs in slow motion
//   board.render(renderer, viewIndex, x, y, w, h)   after each view. All is drawn in one go after the last
//                                     one, or at once for a view as wide as the whole picture (replay, intro)
//   board.warm(renderer)              behind the warm-up text: shader and pictures go to the chip beforehand
//   board.resize(w, h)                the box in CSS pixels; board.dispose()
//
// Sizes are shares of the picture's height. What repeats (digits, "Serve") lies in one picture that is painted
// once, so a new score or a longer rally uploads nothing. Free text has one small picture per place, and at
// most one of them is painted in a frame, a little after what it speaks of: the frame of a hit has enough to do.
(function () {
  'use strict';

  const NAVY = '#0b1530', PALE = '#dfe8fb', TRACK = '#3d5a9e', EDGE = '#4a68ad', WHITE = '#f8fafc', YELLOW = '#facc15', GREEN = '#4ade80';
  const FONT = "'Fredoka', system-ui, sans-serif", SHARPEST = 900, SHEET = 1024;
  const HALF = 0.55, PLATE_H = 0.112, TOP = 0.975, DISC = 0.094, RALLY_FROM = 5;
  const NOTE = 0.052, TIP = 0.068, SHOUT = 0.15, DETAIL = 0.056, COUNT = 0.27;       // letters
  const TRACK_W = 0.36, TRACK_H = 0.032, TRACK_S = 0.2, IN_TIME_S = 0.045;           // the bar: 0.2 s to each side
  const QUADS = 22;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const out = t => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
  const swell = t => (t >= 1 ? 1 : 1 + Math.sin(t * Math.PI) * 0.28);

  function pill(ctx, x, y, w, h, r, color) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    ctx.fillStyle = color;
    ctx.fill();
  }
  /** A navy plate with a lighter edge, or it would melt into a dark hall. */
  function plate(ctx, x, y, w, h, r, edge) {
    pill(ctx, x, y, w, h, r, EDGE);
    pill(ctx, x + edge, y + edge, w - edge * 2, h - edge * 2, r.map ? r.map(v => Math.max(0, v - edge)) : r - edge, NAVY);
  }
  const font = (ctx, weight, px) => { ctx.font = `${weight} ${px}px ${FONT}`; };

  /** The text in one line, or in two of about the same length when one is too wide. */
  function wrap(ctx, text, room, two) {
    if (!two || ctx.measureText(text).width <= room) return [text];
    const words = text.split(' ');
    let best = [text], least = Infinity;
    for (let k = 1; k < words.length; k++) {
      const lines = [words.slice(0, k).join(' '), words.slice(k).join(' ')], wide = Math.max(...lines.map(l => ctx.measureText(l).width));
      if (wide < least) { least = wide; best = lines; }
    }
    return best;
  }

  function createBoard(THREE, { views = 1, names = ['', ''], colors = ['#fb7185', '#38bdf8'], box, faces = [] }) {
    const seats = Array.isArray(views) ? views : Array.from({ length: views }, (_, i) => i);
    const scene = new THREE.Scene(), camera = new THREE.OrthographicCamera(0, 1, 1, 0, -1, 1);
    const scores = [0, 0], popped = [9, 9], tagged = [0, 0];
    let server = null, ahead = null, hits = 0, heard = 0, closing = false, low = false, beat = 9, lift = 0;          // lift: how far the rally tab is out
    let W = 0, H = 0, wide = 1, split = false, whole = false, T = 720, stale = true, gone = false;
    let sheet = null, cells = {}, frameSize = new THREE.Vector4();

    // Pictures hold colours times their opacity, so no dark edge shows around bright shapes.
    const vertexShader = 'attribute vec4 tint; varying vec2 vUv; varying vec4 vTint; void main(){ vUv = uv; vTint = tint; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
    const fragmentShader = 'precision mediump float; uniform sampler2D map; uniform float seen; varying vec2 vUv; varying vec4 vTint; void main(){ gl_FragColor = texture2D(map, vUv) * vTint * seen; }';
    const ink = () => new THREE.ShaderMaterial({
      uniforms: { map: { value: null }, seen: { value: 1 } }, vertexShader, fragmentShader, transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    function squares(n, order) {
      const g = new THREE.BufferGeometry(), index = [];
      for (let q = 0; q < n * 4; q += 4) index.push(q, q + 2, q + 1, q + 1, q + 2, q + 3);
      for (const [name, size] of [['position', 3], ['uv', 2], ['tint', 4]]) g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(n * 4 * size), size).setUsage(THREE.DynamicDrawUsage));
      g.setIndex(index);
      const m = new THREE.Mesh(g, ink());
      m.frustumCulled = false;
      m.renderOrder = order;
      scene.add(m);
      return m;
    }
    function canvas(w, h) {
      const c = document.createElement('canvas');
      c.width = Math.max(2, Math.ceil(w));
      c.height = Math.max(2, Math.ceil(h));
      const tex = new THREE.CanvasTexture(c);
      tex.premultiplyAlpha = true;
      tex.generateMipmaps = false;
      tex.minFilter = tex.magFilter = THREE.LinearFilter;
      tex.colorSpace = THREE.NoColorSpace;                     // drawn as painted: the shader changes nothing
      // Kept in ordinary memory: reading a canvas back from the chip stalls a TV.
      return { ctx: c.getContext('2d', { willReadFrequently: true }), w: c.width, h: c.height, tex };
    }

    // --- What is painted once: plate with names, digits, tags, the timing bar
    const pictures = [0, 1].map(i => {
      if (!faces[i]) return null;
      const img = new Image();
      img.onload = () => { if (!gone) paintSheet(); };
      img.src = faces[i];
      return img;
    });

    function paintSheet() {
      if (!sheet || gone) return;
      const { ctx, w, h } = sheet, px = v => Math.round(v * T);
      ctx.clearRect(0, 0, w, h);
      ctx.textBaseline = 'middle';
      cells = {};
      let x = 2, y = 2, tall = 0;
      const cell = (name, cw, ch, draw) => {
        cw = px(cw); ch = px(ch);
        if (x + cw + 2 > w) { x = 2; y += tall + 4; tall = 0; }
        ctx.save();
        ctx.translate(x, y);
        draw(cw, ch);
        ctx.restore();
        cells[name] = [x / w, 1 - (y + ch) / h, (x + cw) / w, 1 - y / h];
        x += cw + 4;
        tall = Math.max(tall, ch);
      };
      const word = (text, at, mid, size, color, align) => { font(ctx, 700, size); ctx.textAlign = align || 'center'; ctx.fillStyle = color; ctx.fillText(text, at, mid); };
      cell('plate', HALF * 2, PLATE_H, (cw, ch) => {
        const r = ch * 0.42, line = px(0.01);
        ctx.beginPath(); ctx.roundRect(0, 0, cw, ch, r); ctx.clip();
        for (const i of [0, 1]) {
          ctx.fillStyle = NAVY; ctx.fillRect(i * cw / 2, 0, cw / 2, ch);
          ctx.fillStyle = colors[i]; ctx.fillRect(i * cw / 2, ch - line, cw / 2, line);
          const s = i ? -1 : 1, mid = (ch - line) / 2 + 1, start = i ? cw : 0, size = px(0.068), img = pictures[i], has = img && img.complete && img.naturalWidth;
          if (has) {                                             // on a pale disc: a dark face would melt into the plate
            const at = start + s * px(0.058), r = px(0.041);
            pill(ctx, at - r, mid - r, r * 2, r * 2, r, PALE);
            ctx.drawImage(img, at - size / 2, mid - size / 2, size, size);
          }
          const from = px(has ? 0.112 : 0.034), room = cw / 2 - from - px(DISC + 0.03);
          let name = String(names[i] || ''), letters = px(0.05);
          font(ctx, 600, letters);
          const full = ctx.measureText(name).width;
          if (full > room) { letters = Math.max(px(0.04), Math.floor(letters * room / full)); font(ctx, 600, letters); }
          if (ctx.measureText(name).width > room) { const all = Array.from(name); while (all.length > 1 && ctx.measureText(all.join('') + '\u2026').width > room) all.pop(); name = all.join('').trimEnd() + '\u2026'; }
          ctx.textAlign = i ? 'right' : 'left';
          ctx.fillStyle = WHITE;
          ctx.fillText(name, start + s * from, mid + letters * 0.04);
        }
        ctx.beginPath(); ctx.rect(0, 0, cw, ch - line); ctx.clip();
        ctx.beginPath(); ctx.roundRect(0, 0, cw, ch, r); ctx.strokeStyle = EDGE; ctx.lineWidth = px(0.009); ctx.stroke();
      });
      for (let d = 0; d < 10; d++) cell('d' + d, 0.056, 0.084, (cw, ch) => word(String(d), cw / 2, ch * 0.54, px(0.088), '#fff'));
      cell('disc', DISC, DISC, (cw, ch) => pill(ctx, 1, 1, cw - 2, ch - 2, cw / 2, '#fff'));
      cell('flat', 0.012, 0.012, (cw, ch) => { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cw, ch); });
      const tab = (name, cw, color, draw) => cell(name, cw, 0.07, (a, b) => { const r = [0, 0, b * 0.36, b * 0.36]; if (color === NAVY) plate(ctx, 0, 0, a, b, r, px(0.0045)); else pill(ctx, 0, 0, a, b, r, color); draw(a, b); });
      tab('serve', 0.16, YELLOW, (a, b) => word(tr('Serve##pingpong'), a / 2, b * 0.54, px(0.048), NAVY));
      tab('match', 0.3, YELLOW, (a, b) => word(tr('Match point'), a / 2, b * 0.54, px(0.048), NAVY));
      tab('rally', 0.235, NAVY, (a, b) => word(tr('Rally##tab'), px(0.022), b * 0.54, px(0.048), WHITE, 'left'));
      cell('track', TRACK_W, TRACK_H, (a, b) => {
        pill(ctx, 0, b * 0.14, a, b * 0.72, b * 0.36, TRACK);
        const good = a * IN_TIME_S / TRACK_S;
        pill(ctx, a / 2 - good / 2, 0, good, b, b * 0.2, GREEN);
      });
      cell('ball', 0.05, 0.05, a => { pill(ctx, 1, 1, a - 2, a - 2, a / 2, NAVY); pill(ctx, a * 0.13, a * 0.13, a * 0.74, a * 0.74, a / 2, '#fff'); });
      sheet.tex.needsUpdate = true;
      stale = true;
    }

    // --- The three places for free text of each view
    function createPlace(order, look) {
      const mesh = squares(1, order), g = mesh.geometry, m = { mesh, text: '', detail: '', color: WHITE, off: null, age: 0, until: 0, dirty: false, wait: 0, pic: null };
      mesh.visible = false;
      g.attributes.uv.array.set([0, 1, 1, 1, 0, 0, 1, 0]);
      g.attributes.position.array.set([-0.5, 0.5, 0, 0.5, 0.5, 0, -0.5, -0.5, 0, 0.5, -0.5, 0]);
      g.attributes.tint.array.fill(1);
      m.fit = room => {
        const size = look.size(room);
        m.pic?.tex.dispose();
        m.pic = canvas(size[0] * T * look.sharp, size[1] * T * look.sharp);
        m.size = size;
        mesh.material.uniforms.map.value = m.pic.tex;
        m.dirty = !!m.text;
        mesh.visible = false;
      };
      m.paint = () => {
        const { ctx, tex } = m.pic, w = m.pic.w / look.sharp, h = m.pic.h / look.sharp;
        ctx.setTransform(look.sharp, 0, 0, look.sharp, 0, 0);
        ctx.clearRect(0, 0, w, h);
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
        look.paint(ctx, w, h, m);
        tex.needsUpdate = true;
        m.dirty = false;
        m.age = 0;
        mesh.visible = true;
      };
      m.say = (text, seconds) => { m.text = text; m.until = seconds || Infinity; m.dirty = !!text; m.wait = look.after; if (!text) m.until = Math.min(m.until, m.age); };
      return m;
    }
    /** Sets the font so that the lines fit, and gives them back. */
    function setLines(ctx, text, weight, size, room, two) {
      font(ctx, weight, size);
      const lines = wrap(ctx, text, room, two), longest = Math.max(...lines.map(l => ctx.measureText(l).width));
      const px = longest > room ? size * room / longest : size;
      font(ctx, weight, px);
      return { lines, px, width: Math.min(room, longest) };
    }
    // sharp: pixels for each one of the screen. Big letters need fewer, and a big picture takes a TV long to send
    // to the chip. after: how many frames later it is painted.
    const LOOK = {
      note: {
        sharp: 0.8, after: 5,
        size: room => { const long = room >= 1.12; return [Math.min(room, 1.15), long ? 0.086 : 0.148]; },
        paint(ctx, w, h, m) {
          const pad = 0.03 * T, { lines, px, width } = setLines(ctx, m.text, 600, NOTE * T, w - pad * 2, m.size[1] > 0.1), tall = (lines.length * 1.14 + 0.5) * px;
          plate(ctx, (w - width) / 2 - pad, h - tall, width + pad * 2, tall, Math.min(tall / 2, 0.034 * T), 0.0045 * T);
          ctx.fillStyle = WHITE;
          lines.forEach((l, k) => ctx.fillText(l, w / 2, h - tall + (0.25 + 0.6 + k * 1.14) * px));
        },
      },
      tip: {
        sharp: 0.8, after: 4,
        size: room => [Math.min(room, 0.8), 0.15],
        paint(ctx, w, h, m) {
          const pad = 0.034 * T, bar = m.off !== null, { width } = setLines(ctx, m.text, 700, TIP * T, w - pad * 2, false);
          const inner = bar ? Math.max(width, TRACK_W * T + 0.02 * T) : width, tall = bar ? h : 0.096 * T;
          plate(ctx, (w - inner) / 2 - pad, h - tall, inner + pad * 2, tall, 0.034 * T, 0.0045 * T);
          ctx.fillStyle = YELLOW;
          ctx.fillText(m.text, w / 2, h - tall + 0.05 * T, w - pad * 2);
        },
      },
      shout: {
        sharp: 0.6, after: 2,
        size: room => [Math.min(room, 1.25), 0.29],
        paint(ctx, w, h, m) {
          const big = m.big ? COUNT : SHOUT, room = w - 0.05 * T, line = (text, weight, size, mid, edge, color) => {
            setLines(ctx, text, weight, size * T, room - edge * T, false);
            ctx.strokeStyle = NAVY; ctx.lineWidth = edge * T; ctx.strokeText(text, w / 2, mid * T);
            ctx.fillStyle = color; ctx.fillText(text, w / 2, mid * T);
          };
          line(m.text, 700, big, m.big ? 0.152 : m.detail ? 0.1 : 0.145, 0.026, m.color);
          if (m.detail) line(m.detail, 600, DETAIL, 0.23, 0.018, WHITE);
        },
      },
    };
    const mine = seats.map(end => ({ end, x: 0.5, y0: 0, note: createPlace(1, LOOK.note), tip: createPlace(2, LOOK.tip), shout: createPlace(4, LOOK.shout) }));
    const places = mine.flatMap(v => [v.shout, v.tip, v.note]);         // the most urgent is painted first
    const viewOf = i => mine.find(v => v.end === i);
    const small = squares(QUADS, 3), P = small.geometry.attributes.position, U = small.geometry.attributes.uv, C = small.geometry.attributes.tint;
    const TINT = { white: [1, 1, 1], navy: [11 / 255, 21 / 255, 48 / 255], yellow: [250 / 255, 204 / 255, 21 / 255] };
    let used = 0;

    function put(name, x, y, w, h, tint = TINT.white, seen = 1) {
      const c = cells[name], q = used++ * 4;
      for (let k = 0; k < 4; k++) {
        const right = k & 1, up = k < 2;
        P.setXYZ(q + k, x + (right ? w : -w) / 2, y + (up ? h : -h) / 2, 0);
        U.setXY(q + k, right ? c[2] : c[0], up ? c[3] : c[1]);
        C.setXYZW(q + k, tint[0] * seen, tint[1] * seen, tint[2] * seen, seen);
      }
    }
    function number(n, x, y, size, tint) {
      const two = n > 9, step = 0.048 * size;
      for (let k = n > 99 ? 2 : two ? 1 : 0, left = 0; k >= 0; k--, left++) put(DIGIT[Math.floor(n / (k === 2 ? 100 : k === 1 ? 10 : 1)) % 10], x + (left - (n > 99 ? 1 : two ? 0.5 : 0)) * step, y, 0.056 * size, 0.084 * size, tint);
    }
    const DIGIT = Array.from({ length: 10 }, (_, d) => 'd' + d);

    /** The squares of the still picture, laid out again when something of them moved or changed. */
    function lay() {
      used = 0;
      const k = Math.min(1, (wide - 0.06) / (HALF * 2)), mid = wide / 2, top = TOP, low = top - PLATE_H * k;
      if (split && !whole) put('flat', mid, 0.5, 0.008, 1, TINT.navy);
      for (let i = 0; i < 2; i++) if (tagged[i] > 0) put(ahead === i ? 'match' : 'serve', mid + (i ? 1 : -1) * 0.3 * k, low + (0.035 - 0.068 * out(tagged[i])) * k, (ahead === i ? 0.3 : 0.16) * k, 0.07 * k);
      if (lift > 0) {
        const y = low + (0.035 - 0.068 * out(lift)) * k, hot = hits >= 10 ? TINT.yellow : TINT.white;
        put('rally', mid, y, 0.235 * k, 0.07 * k);
        number(Math.min(999, hits), mid + 0.069 * k, y, 0.66 * k * swell(beat / 0.3), hot);
      }
      put('plate', mid, top - PLATE_H * k / 2, HALF * 2 * k, PLATE_H * k);
      for (let i = 0; i < 2; i++) {
        const x = mid + (i ? 1 : -1) * (DISC / 2 + 0.01) * k, y = top - (PLATE_H - 0.01) / 2 * k, s = k * swell(popped[i] / 0.45);
        put('disc', x, y, DISC * s, DISC * s, server === i ? TINT.yellow : TINT.white);
        number(Math.min(99, scores[i]), x, y, (scores[i] > 9 ? 0.74 : 0.94) * s, TINT.navy);
      }
      for (const v of mine) {
        const t = v.tip;
        if (!t.mesh.visible || t.off === null || (whole && v !== mine[0])) continue;
        const seen = t.mesh.material.uniforms.seen.value, y = t.mesh.position.y - 0.045, x = whole ? mid : v.x;
        put('track', x, y, TRACK_W, TRACK_H, TINT.white, seen);
        put('ball', x + clamp(t.off / TRACK_S, -1, 1) * out((t.age - 0.08) / 0.28) * (TRACK_W / 2 - 0.012), y, 0.05, 0.05, TINT.white, seen);
      }
      small.geometry.setDrawRange(0, used * 6);
      P.needsUpdate = U.needsUpdate = C.needsUpdate = true;
      stale = false;
    }

    function placeTexts() {
      const mid = wide / 2;
      for (const v of mine) {
        const x = whole ? mid : v.x, { note, tip, shout } = v;
        note.mesh.position.set(x, 0.03 + note.size[1] / 2, 0);
        tip.mesh.position.set(x, 0.03 + tip.size[1] / 2, 0);
        shout.mesh.position.set(x, low ? 0.17 : 0.46, 0);
        for (const p of [tip, note, shout]) {
          const leaving = Math.max(0, p.age - p.until), up = out(p.age / 0.2);
          p.mesh.material.uniforms.seen.value = clamp(p.age / 0.09, 0, 1) * clamp(1 - leaving / 0.18, 0, 1);
          const s = p === shout ? 0.7 + 0.3 * up + Math.sin(clamp(p.age / 0.26, 0, 1) * Math.PI) * 0.09 : p === tip ? 0.9 + 0.1 * up : 1;
          p.mesh.scale.set(p.size[0] * s, p.size[1] * s, 1);
        }
        // The tip takes the note's place: higher up it would hide a low ball at the table's edge.
        if (tip.mesh.visible) note.mesh.material.uniforms.seen.value *= 1 - tip.mesh.material.uniforms.seen.value;
      }
    }

    function build() {
      gone = false;
      split = seats.length > 1;
      wide = W / H;
      camera.right = wide;
      camera.updateProjectionMatrix();
      T = clamp(Math.round(H * Math.min(2, window.devicePixelRatio || 1)), 480, SHARPEST);
      sheet?.tex.dispose();
      sheet = canvas(SHEET, T * 0.42);
      small.material.uniforms.map.value = sheet.tex;
      paintSheet();
      mine.forEach((v, k) => {
        const room = wide / mine.length;
        v.x = room * (k + 0.5);
        for (const p of [v.note, v.tip, v.shout]) p.fit(room - 0.05);
      });
      placeTexts();
    }

    const api = {
      scene, camera,
      score(i, n) { if (scores[i] === n) return; if (n > scores[i]) popped[i] = 0; scores[i] = n; stale = true; },
      serving(i) { if (server === i) return; server = i; stale = true; },
      matchPoint(i) { const now = i === undefined ? null : i; if (now === ahead) return; ahead = now; if (now !== null) tagged[now] = 0.01; stale = true; },
      note(i, text, seconds) { const p = viewOf(i)?.note; if (p && p.said !== text) { p.said = text; p.say(text, seconds); } else if (p && text) p.until = seconds ? p.age + seconds : Infinity; },
      tip(i, text, off, seconds) { const p = viewOf(i)?.tip; if (!p) return; if (text) p.off = Number.isFinite(off) ? off : null; p.say(text, seconds || 1.8); },
      shout(i, text, detail, color, seconds) {
        const p = viewOf(i)?.shout;
        if (!p) return;
        const tip = viewOf(i).tip;
        if (text && tip.text === text && tip.off === null) tip.say('');       // never the same words twice
        if (text) { p.big = false; p.detail = detail || ''; p.color = color || WHITE; }
        p.say(text, seconds || 1.5);
      },
      low(on) { low = !!on; },
      count(n) { for (const v of mine) { const p = v.shout; if (n) { p.big = true; p.detail = ''; p.color = WHITE; } p.say(n ? String(n) : '', 0.8); } },
      rally(n) {
        if (n === heard) return;
        if (n > heard) for (const v of mine) if (v.shout.text) v.shout.say('');
        heard = n;
        closing = n < RALLY_FROM;                                // on its way out the tab keeps the last number
        if (!closing) { hits = n; beat = 0; }
        stale = true;
      },
      update(dt) {
        if (!sheet) return;
        let next = null;
        for (const p of places) if (p.dirty && --p.wait <= 0 && !next) next = p;
        for (const p of places) if (p.mesh.visible) {
          p.age += dt;
          if (p.age > p.until + 0.18) { p.mesh.visible = false; if (!p.dirty) p.text = p.said = ''; stale = true; }
        }
        if (next) next.paint();
        for (let i = 0; i < 2; i++) {
          if (popped[i] < 0.45) { popped[i] += dt; stale = true; }
          const goal = server === i || ahead === i ? 1 : 0, was = tagged[i];
          tagged[i] = clamp(was + (goal ? dt : -dt) / 0.25, 0, 1);
          if (tagged[i] !== was) stale = true;
        }
        if (beat < 0.3) { beat += dt; stale = true; }
        const was = lift;
        lift = clamp(lift + (hits >= RALLY_FROM && !closing ? dt : -dt) / 0.25, 0, 1);
        if (lift !== was) stale = true;
        placeTexts();
      },
      render(renderer, viewIndex, x, y, w, h) {
        if (!sheet || !W) return;
        const all = split && w >= W * 0.9;
        if (split && !all && viewIndex < seats.length - 1) return;
        if (all !== whole) { whole = all; stale = true; placeTexts(); }
        for (let k = 1; k < mine.length; k++) for (const p of [mine[k].note, mine[k].tip, mine[k].shout]) p.mesh.material.visible = !whole;
        if (stale || mine.some(v => v.tip.mesh.visible && v.tip.off !== null)) lay();
        const cut = renderer.getScissorTest(), clear = renderer.autoClear;
        renderer.getViewport(frameSize);
        renderer.setScissorTest(false);
        renderer.setViewport(0, 0, W, H);
        renderer.autoClear = false;
        renderer.render(scene, camera);
        renderer.autoClear = clear;
        renderer.setViewport(frameSize);
        renderer.setScissorTest(cut);
      },
      warm(renderer) {
        renderer.compile(scene, camera);
        renderer.initTexture(sheet.tex);
        for (const p of places) p.mesh.visible = true;
        renderer.render(scene, camera);                          // the first draw finishes shader and pictures
        for (const p of places) p.mesh.visible = false;
      },
      resize(w, h) {
        if (!w || !h || (w === W && h === H)) return;            // the frame governor calls often with the same size
        W = w;
        H = h;
        build();
      },
      dispose() {
        gone = true;
        sheet?.tex.dispose();
        for (const p of places) { p.pic?.tex.dispose(); p.mesh.geometry.dispose(); p.mesh.material.dispose(); }
        small.geometry.dispose();
        small.material.dispose();
        sheet = null;
      },
    };
    api.resize(box?.clientWidth || 1280, box?.clientHeight || 720);
    // The page's font may come later than the match.
    const load = document.fonts?.load;
    if (load) Promise.all([600, 700].map(k => document.fonts.load(`${k} 40px Fredoka`))).then(() => { if (gone) return; paintSheet(); for (const p of places) p.dirty = !!p.text && p.mesh.visible || p.dirty; }, () => {});
    return api;
  }

  window.SH_PONG_BOARD = { createBoard };
})();
