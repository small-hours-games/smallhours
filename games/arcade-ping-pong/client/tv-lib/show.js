// Small Hours Ping Pong: the show round the match. A slow-motion replay of the best moments, a flight
// over the arena into each player's own view, and an ending round the winner.
//
//   const show = SH_PONG_SHOW.createShow(THREE, { views, scene });
//     views   as for the board: how many people look, or which end each view belongs to, such as [1]
//   In a match, every frame, after match.step():
//     for each event e:  show.mark(e)                 the match's own events, before record()
//     show.record(dt, state)      state: { ball: { x, y, z, spin }, shown, rackets: [{ at, q, body, twist }, ...] }
//                                 ball in the world; at, q, body (the figure's x) and twist seen from its own end
//   show.rallyStarts()            with match.serve(), also under a replay: a toss or a hit marked then ends it
//   show.rallyEnds(winner, length)   with the point, but not the last one of the match: there the ending
//                                 comes. Go on recording: the ball still falls
//   show.wantsReplay()            true from 0.9 s after a point that is worth it, until the next rally starts
//   show.replay(dt, apply, cameras) -> false when over.   show.skip() ends it, and the flight, at once
//     apply(state): the same fields, plus dt (how much of the match passed, for effects), speed, and
//     marks: the events that happen in this frame. The object is used again, so do not keep it.
//   show.intro(dt, cameras) -> false when over
//   show.ending(dt, winner, cameras) -> true in the frames when confetti should go up. It goes on until the
//                                 game is left.
//
// Replay, flight and ending come AFTER the frame has put everything, cameras too, where it belongs in the
// match: they move it only for this picture, so when they are over there is nothing to put back. cameras:
// one per view, each a child of its player's root (turned round for end 1).
//
// Nothing here may make anybody dizzy: the horizon stays level, a camera moves slowly or not at all, and
// from one place to another there is a cut behind a wipe, never a fast ride. All buffers have a fixed size.
(function () {
  'use strict';

  const { TABLE } = window.SH_PONG_BALL;
  const { BLADE_UP } = window.SH_PONG_HAND;
  const N = 1800, W = 23, MARKS = 160, HITS = 6;       // 30 s at 60 frames a second, and numbers for each
  const LONG = 8, EVERY = 4, SETTLE_S = 0.9;
  const SHUT_S = 0.24, OPEN_S = 0.26, PLAY_S = 3.4;    // with both wipes no more than 4 s
  const SLOW = 0.2, SLOW_TWO = 0.28, NEAR_S = 0.2;     // this slow at the racket, for one shot and for two, and how long around it
  const FLIGHT_S = 2.8, LAST_S = 1.2, LAYERS = 1 << 1 | 1 << 2;      // the layers of the two figures
  const FAN = [0x38bdf8, 0xa78bfa, 0xfb7185, 0xfacc15];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const smooth = t => { t = clamp(t, 0, 1); return t * t * t * (t * (t * 6 - 15) + 10); };
  const sign = end => (end === 1 ? -1 : 1);

  function createShow(THREE, { views = 1, scene } = {}) {
    const seats = Array.isArray(views) ? views : Array.from({ length: views }, (_, i) => i);
    const calm = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    const data = new Float32Array(N * W), times = new Float64Array(N);
    // How far beside the body each player holds the racket. Filmed from that side the body hides neither it nor the table.
    const beside = [0.3, 0.3];
    const markAt = new Int32Array(MARKS), markOf = new Array(MARKS).fill(null);
    let n = 0, clock = 0, first = 0, marks = 0, marksFrom = 0, over = null, since = EVERY - 1, wanted = false;

    // --- Recording
    function record(dt, s) {
      clock += dt;
      if (mode === 'replay') return;
      const i = n % N, o = i * W, was = ((n + N - 1) % N) * W, b = s.ball;
      times[i] = clock;
      data[o] = b.x; data[o + 1] = b.y; data[o + 2] = b.z; data[o + 3] = b.spin || 0; data[o + 4] = s.shown === false ? 0 : 1;
      for (let k = 0; k < 2; k++) {
        const r = s.rackets[k], p = o + 5 + k * 9, w = was + 5 + k * 9;
        for (let a = 0; a < 3; a++) data[p + a] = r.at[a];
        // A turn and its opposite numbers mean the same: always the one nearer to the last, so they can be mixed.
        const flip = n && r.q[0] * data[w + 3] + r.q[1] * data[w + 4] + r.q[2] * data[w + 5] + r.q[3] * data[w + 6] < 0 ? -1 : 1;
        for (let a = 0; a < 4; a++) data[p + 3 + a] = r.q[a] * flip;
        data[p + 7] = r.body || 0;
        data[p + 8] = r.twist || 0;
        beside[k] += (r.at[0] - data[p + 7] - beside[k]) * Math.min(1, dt * 0.5);
      }
      n += 1;
    }
    function mark(e) {
      if (mode === 'replay') {
        if (e.type !== 'toss' && e.type !== 'hit') return;
        stop();                                  // somebody serves: that is what counts now
      }
      if (e.type === 'hit' && e.again) {         // the real swing after a wind-up that touched the ball: one stroke
        const m = hitBefore(marks);
        if (m >= 0) markOf[m % MARKS] = e;
        return;
      }
      markAt[marks % MARKS] = n;
      markOf[marks % MARKS] = e;
      marks += 1;
    }
    const timeOf = i => times[((i % N) + N) % N];

    // --- Reading: the state between two pictures
    const state = { ball: { x: 0, y: 0, z: 0, spin: 0 }, shown: true, rackets: [0, 1].map(() => ({ at: [0, 0, 0], q: [0, 0, 0, 1], body: 0, twist: 0 })), marks: [], dt: 0, speed: 1 };
    let cursor = 0, turned = false, filmFrom = 0, filmMarks = 0;       // the next rally may start under a replay
    /** The ball between picture i and i + 1. Where it was struck or bounced, both straight ways meet in a corner. */
    function ballAt(i, t) {
      const a = ((i - 1 + N) % N) * W, b = (i % N) * W, c = ((i + 1) % N) * W, d = ((i + 2) % N) * W;
      const h = Math.max(1e-4, timeOf(i + 1) - timeOf(i)), ha = Math.max(1e-4, timeOf(i) - timeOf(i - 1)), hd = Math.max(1e-4, timeOf(i + 2) - timeOf(i + 1)), x = clamp(t - timeOf(i), 0, h);
      let vv = 0, gap = 0;
      for (let k = 0; k < 3; k++) {
        const v0 = (data[b + k] - data[a + k]) / ha, v1 = (data[d + k] - data[c + k]) / hd, dv = v0 - v1;
        vv += dv * dv;
        gap -= (data[b + k] - data[c + k] + v1 * h) * dv;
      }
      const corner = vv > 0.81 ? clamp(gap / vv, 0, h) : -1, ball = state.ball;
      turned = corner >= 0 && x >= corner;
      const go = k => (corner < 0 ? data[b + k] + (data[c + k] - data[b + k]) * x / h : x < corner ? data[b + k] + (data[b + k] - data[a + k]) / ha * x : data[c + k] - (data[d + k] - data[c + k]) / hd * (h - x));
      ball.x = go(0); ball.y = go(1); ball.z = go(2);
      ball.spin = data[(turned ? c : b) + 3];
      state.shown = data[b + 4] > 0;
    }
    function racketsAt(i, t) {
      const h = Math.max(1e-4, timeOf(i + 1) - timeOf(i)), x = clamp((t - timeOf(i)) / h, 0, 1), x2 = x * x, x3 = x2 * x;
      const A = ((i - 1 + N) % N) * W, B = (i % N) * W, C = ((i + 1) % N) * W, D = ((i + 2) % N) * W;
      for (let k = 0; k < 2; k++) {
        const r = state.rackets[k], p = 5 + k * 9, q = r.q;
        // A curve through four pictures: a swing drawn with straight pieces would jerk in slow motion.
        const mix = j => 0.5 * (2 * data[B + j] + (data[C + j] - data[A + j]) * x + (2 * data[A + j] - 5 * data[B + j] + 4 * data[C + j] - data[D + j]) * x2 + (3 * (data[B + j] - data[C + j]) + data[D + j] - data[A + j]) * x3);
        for (let a = 0; a < 3; a++) r.at[a] = mix(p + a);
        for (let a = 0; a < 4; a++) q[a] = mix(p + 3 + a);
        const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
        for (let a = 0; a < 4; a++) q[a] /= l;
        r.body = mix(p + 7);
        r.twist = mix(p + 8);
      }
    }
    /** Where the middle of the blade is, from the hand. */
    function blade(q, out) {
      out[0] = 2 * (q[0] * q[1] - q[2] * q[3]) * BLADE_UP;
      out[1] = (1 - 2 * (q[0] * q[0] + q[2] * q[2])) * BLADE_UP;
      out[2] = 2 * (q[1] * q[2] + q[0] * q[3]) * BLADE_UP;
      return out;
    }

    // --- What to show: at most two shots, each round one hit
    const shots = [0, 1].map(() => ({ from: 0, to: 0, hit: 0, by: 0, last: false, long: 0 }));
    const hits = Array.from({ length: HITS }, () => ({ t: 0, by: 0, off: [0, 0, 0] })), arm = [0, 0, 0];
    let used = 0, held = 0, base = 0.6, slowest = SLOW, shot = 0, t = 0, shown = 0, nextMark = 0;
    const isHit = m => markOf[m % MARKS] && markOf[m % MARKS].type === 'hit';
    const oldest = () => Math.max(mode === 'replay' ? filmMarks : marksFrom, marks - MARKS);
    function hitBefore(m, by) {
      for (m -= 1; m >= oldest(); m--) if (isHit(m) && (by === undefined || markOf[m % MARKS].by === by)) return m;
      return -1;
    }
    /** How much there is to see in a stroke. */
    function worth(e) {
      return (e.pace || 0) + Math.abs(e.spin || 0) * 1.5 + (e.kind === 'smash' ? 3 : 0) + (e.stretch ? 1.5 : 0) + (e.kind === 'edge' || e.kind === 'block' ? -2 : 0) + (e.wing ? 0.7 : 0) + (e.clean > 0.9 ? 0.5 : 0);
    }
    const speedAt = (s, at) => { const k = clamp(1 - Math.abs(at - s.hit - 0.03) / NEAR_S, 0, 1), e = k * k * (3 - 2 * k); return base + (slowest - base) * e; };
    function lengthOf(s) {
      let sum = 0;
      for (let at = s.from; at < s.to; at += 0.005) sum += 0.005 / speedAt(s, at);
      return sum;
    }
    function aim(s, m, from, to, last) {
      const e = markOf[m % MARKS], i = markAt[m % MARKS];
      s.hit = timeOf(i);
      s.by = e.by;
      s.from = Math.max(from, timeOf(Math.max(first, n - N + 4)));
      s.to = Math.min(to, timeOf(n - 3));
      s.last = last;
    }
    function plan() {
      const end = hitBefore(marks), e = markOf[end % MARKS], closing = timeOf(over.at);
      // The last stroke, or if that one failed the one before, which was too good for it
      const key = e.by === over.winner ? end : Math.max(hitBefore(end, over.winner), 0) || end, at = timeOf(markAt[key % MARKS]);
      const good = key >= oldest() && isHit(key) ? key : end;
      let best = -1, most = -1;
      if (over.length >= LONG && good === end) for (let m = oldest(); m < good - 1; m++) {
        if (!isHit(m) || timeOf(markAt[m % MARKS]) > at - 0.9 || markAt[m % MARKS] < n - N + 60) continue;
        const v = worth(markOf[m % MARKS]);
        if (v > most) { most = v; best = m; }
      }
      used = 0;
      const g = timeOf(markAt[good % MARKS]), done = Math.min(closing + 0.12, timeOf(markAt[end % MARKS]) + 0.95);
      if (good === end) {
        // It ended with a stroke nobody got: the best one before it, then that one
        if (best >= 0) { const b = timeOf(markAt[best % MARKS]); aim(shots[used++], best, b - 0.17, b + 0.22, false); }
        aim(shots[used++], good, g - 0.2, done, true);
      } else {
        // It ended with a mistake: the stroke that forced it, then from the other place what came of it
        aim(shots[used++], good, g - 0.2, g + 0.24, false);
        aim(shots[used++], good, g + 0.24, done, true);
        shots[1].hit = -9;
      }
      slowest = used > 1 ? SLOW_TWO : SLOW;
      for (base = 0.45; base < 1.2; base += 0.05) {
        let sum = 0;
        for (let k = 0; k < used; k++) sum += shots[k].long = lengthOf(shots[k]);
        if (sum <= PLAY_S) break;
      }
      // In the match a racket may miss the ball it strikes by a hand, which nobody sees at full speed.
      held = 0;
      for (let k = 0; k < used; k++) for (let m = oldest(); m < marks && held < HITS; m++) {
        const when = isHit(m) ? timeOf(markAt[m % MARKS]) : -1;
        if (when < shots[k].from || when > shots[k].to) continue;
        const h = hits[held++], by = markOf[m % MARKS].by, r = state.rackets[by], i = markAt[m % MARKS] - 1, z = sign(by);
        h.t = cornerOf(i);
        h.by = by;
        ballAt(i, h.t);
        racketsAt(i, h.t);
        blade(r.q, arm);
        h.off[0] = clamp(state.ball.x * z - r.at[0] - arm[0], -0.4, 0.4);
        h.off[1] = clamp(state.ball.y - r.at[1] - arm[1], -0.4, 0.4);
        h.off[2] = clamp(state.ball.z * z + 0.03 - r.at[2] - arm[2], -0.5, 0.5);
      }
    }
    /** When between two pictures the ball turned round. */
    function cornerOf(i) {
      const from = timeOf(i), h = timeOf(i + 1) - from;
      for (let k = 0; k <= 8; k++) { ballAt(i, from + h * k / 8); if (turned) return from + h * k / 8; }
      return from + h;
    }
    function seek(at) {
      cursor = Math.max(filmFrom, n - N + 2);
      while (cursor < n - 3 && timeOf(cursor + 1) <= at) cursor += 1;
      nextMark = oldest();
      while (nextMark < marks && markAt[nextMark % MARKS] <= cursor) nextMark += 1;
    }
    function read(at) {
      while (cursor < n - 3 && timeOf(cursor + 1) <= at) cursor += 1;
      racketsAt(cursor, at);
      ballAt(cursor, at);
      for (let k = 0; k < held; k++) {
        const h = hits[k], near = smooth(1 - Math.abs(at - h.t) / 0.24), r = state.rackets[h.by];
        for (let a = 0; a < 3; a++) r.at[a] += h.off[a] * near;
      }
      state.marks.length = 0;
      while (nextMark < marks && (markAt[nextMark % MARKS] <= cursor || (turned && markAt[nextMark % MARKS] === cursor + 1))) state.marks.push(markOf[nextMark++ % MARKS]);
    }

    // --- Cameras. Every place is seen from the end the view belongs to.
    const eye = new THREE.Vector3(), at = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), turn = new THREE.Matrix4(), look = new THREE.Quaternion();
    const kept = seats.map(() => ({ fov: 45, mask: 1, taken: false }));
    let lent = null;
    function take(cameras) {
      lent = cameras;
      cameras.forEach((c, i) => {
        const k = kept[i];
        if (!k.taken) { k.taken = true; k.fov = c.fov; k.mask = c.layers.mask; }
        c.layers.mask = k.mask | LAYERS;       // here you see yourself too
      });
    }
    function giveBack() {
      if (lent) lent.forEach((c, i) => {
        const k = kept[i];
        if (!k.taken) return;
        k.taken = false;
        c.layers.mask = k.mask;
        if (c.fov !== k.fov) { c.fov = k.fov; c.updateProjectionMatrix(); }
      });
      lent = null;
    }
    function point(c, fov) {
      c.position.copy(eye);
      c.quaternion.setFromRotationMatrix(turn.lookAt(eye, at, up));
      if (c.fov !== fov) { c.fov = fov; c.updateProjectionMatrix(); }
    }
    const between = (v, ax, ay, az, bx, by, bz, k) => v.set(ax + (bx - ax) * k, ay + (by - ay) * k, az + (bz - az) * k);
    const sideOf = end => (beside[end] < 0 ? -1 : 1);
    function film(cameras, s, k) {
      if (calm) k = 0.5;
      cameras.forEach((c, i) => {
        const mine = seats[i] === s.by, tall = c.aspect < 1.2, e = sideOf(s.by);
        if (!s.last) {
          // The stroke itself, from the front, across the net: past the free arm, where the racket stands clear
          // of the body. The other half of the screen sees it from the racket's side.
          const w = mine ? 1 : -1, x = seats.length === 1 || mine ? -e : e * 0.9;      // in the hitter's own space
          between(eye, w * x * 1.7, 1.42, w * -0.7, w * x * 1.5, 1.38, w * -0.45, k);
          at.set(w * e * 0.14, 1.1, w * 1.95);
          point(c, tall ? 56 : 42);
        } else {
          // The end of the rally, from beside your own place: where the ball goes and who does not get it
          const x = sideOf(seats[i]) * (tall ? 1.4 : 2.1);
          between(eye, x, 2.0, tall ? 4.5 : 4.25, x * 0.93, 1.93, tall ? 4.3 : 4.0, k);
          at.set(x * 0.06, 0.98, tall ? 0 : 0.35);
          point(c, tall ? 54 : 42);
        }
      });
    }

    // --- Drawn over the picture: the wipe that hides a cut, and the sign. Both in the shape of the screen itself.
    const glass = { depthTest: false, depthWrite: false, transparent: true };
    const wipe = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.ShaderMaterial({
      ...glass, blending: THREE.NoBlending, side: THREE.DoubleSide, uniforms: { uAt: { value: 0 } },
      vertexShader: 'attribute vec3 ink; uniform float uAt; varying mediump vec3 vInk; void main(){ vInk = ink; gl_Position = vec4(position.x + position.y * 0.3 + uAt * 4.6, position.y, 0.0, 1.0); }',
      fragmentShader: 'varying mediump vec3 vInk; void main(){ gl_FragColor = vec4(vInk, 1.0); }',
    }));
    {
      // Navy, wide enough for the whole picture, and the four cards' colours before and behind it
      const pos = [], ink = [], strip = (a, b, hex) => { for (const [x, y] of [[a, -1], [b, -1], [b, 1], [a, -1], [b, 1], [a, 1]]) { pos.push(x, y, 0); ink.push((hex >> 16 & 255) / 255, (hex >> 8 & 255) / 255, (hex & 255) / 255); } };
      strip(-1.36, 1.36, 0x0b1530);
      FAN.forEach((c, k) => { strip(1.36 + k * 0.14, 1.5 + k * 0.14, c); strip(-1.5 - k * 0.14, -1.36 - k * 0.14, c); });
      wipe.geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      wipe.geometry.setAttribute('ink', new THREE.Float32BufferAttribute(ink, 3));
    }
    const paper = document.createElement('canvas');
    paper.width = 768;
    paper.height = 192;
    const print = new THREE.CanvasTexture(paper);
    print.colorSpace = THREE.NoColorSpace;
    function paint() {
      const x = paper.getContext('2d'), font = s => `${s}px 'Fredoka', system-ui, sans-serif`;
      x.clearRect(0, 0, 768, 192);
      x.fillStyle = '#4a68ad'; x.beginPath(); x.roundRect(0, 0, 768, 192, 56); x.fill();
      x.fillStyle = '#0b1530'; x.beginPath(); x.roundRect(5, 5, 758, 182, 51); x.fill();
      x.fillStyle = '#facc15';
      for (const k of [0, 1]) { x.beginPath(); x.moveTo(102 + k * 52, 50); x.lineTo(102 + k * 52, 142); x.lineTo(48 + k * 52, 96); x.fill(); }
      x.textBaseline = 'middle';
      x.fillStyle = '#f8fafc'; x.font = `700 ${font(82)}`; x.fillText(tr('Replay'), 196, 68);
      x.fillStyle = '#c9d2f5'; x.font = `600 ${font(56)}`; x.fillText(tr('Swing to skip it'), 196, 140);
      print.needsUpdate = true;
    }
    paint();
    if (document.fonts && document.fonts.load) document.fonts.load("700 82px 'Fredoka'").then(paint, () => {});
    const label = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
      ...glass, uniforms: { map: { value: print } },
      // Sizes are shares of the picture's height; how wide that is stands in the camera's own numbers.
      vertexShader: 'varying mediump vec2 vUv; void main(){ vUv = uv; float w = projectionMatrix[0][0] / projectionMatrix[1][1], k = w > 0.8 ? 0.72 : 1.0; gl_Position = vec4(-1.0 + (0.1 + (position.x + 0.5) * 1.12 * k) * w, -0.9 + (position.y + 0.5) * 0.28 * k, 0.0, 1.0); }',
      fragmentShader: 'precision mediump float; uniform sampler2D map; varying mediump vec2 vUv; void main(){ gl_FragColor = texture2D(map, vUv); }',
    }));
    label.material.map = print;            // so that SH.stage3d.dispose frees it
    [wipe, label].forEach((m, k) => { m.frustumCulled = false; m.renderOrder = 1000 - k; m.visible = false; if (scene) scene.add(m); });
    const cover = k => { wipe.visible = k > 0 && k < 1; wipe.material.uniforms.uAt.value = k - 0.5; };

    // --- The cup, for the ending
    const cup = new THREE.Mesh(cupShape(THREE), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }));
    cup.visible = false;
    if (scene) scene.add(cup);

    // --- The course of things
    let mode = null, stage = '', clockIn = 0, waves = 0, flown = calm;
    function replay(dt, apply, cameras) {
      if (mode !== 'replay') {
        if (!wanted) return false;            // never asked for, or skipped
        mode = 'replay';
        stage = 'shut';
        clockIn = 0;
        wanted = false;
        since = 0;
        filmFrom = first;
        filmMarks = marksFrom;
        plan();
      }
      clockIn += dt;
      if (stage === 'shut') {
        cover(clockIn / SHUT_S / 2);
        if (clockIn < SHUT_S) return true;
        stage = 'play';
        clockIn = shot = shown = 0;
        t = shots[0].from;
        seek(t);
        take(cameras);
      } else if (stage === 'play') {
        const s = shots[shot];
        // A step of the match is short here, and at the ball shorter still: the speed changes on the way.
        let left = dt;
        while (left > 1e-6) { const h = Math.min(left, 1 / 120); t += h * speedAt(s, t); left -= h; }
        shown += dt;
        if (t >= s.to) {
          if (shot + 1 < used) { shot += 1; shown = 0; if (shots[shot].from !== s.to) { t = shots[shot].from; seek(t); } } else { stage = 'open'; clockIn = 0; giveBack(); }
        }
      }
      if (stage === 'play') {
        const s = shots[shot], final = shot === used - 1 ? s.long - shown : 9;
        cover(final < SHUT_S ? (1 - final / SHUT_S) / 2 : clockIn < OPEN_S ? 0.5 + clockIn / OPEN_S / 2 : 0);
        label.visible = true;
        const was = state.now || t;
        read(t);
        state.now = t;
        state.dt = clamp(t - was, 0, 0.05);
        state.speed = speedAt(s, t);
        apply(state);
        film(cameras, s, shown / Math.max(0.1, s.long));
        return true;
      }
      label.visible = false;
      cover(0.5 + clockIn / OPEN_S / 2);
      if (clockIn < OPEN_S) return true;
      stop();
      return false;
    }
    function stop() {
      giveBack();
      mode = null;
      state.now = 0;
      label.visible = cup.visible = false;
      cover(0);
    }

    const from = new THREE.Vector3();
    /** From high above the side of the hall round behind the table and down to where the match is seen from. */
    function intro(dt, cameras) {
      if (flown) return false;
      if (mode !== 'intro') { mode = 'intro'; clockIn = 0; }
      clockIn += Math.min(dt, 1 / 30);             // a slow frame while things load must not become a leap
      if (clockIn >= FLIGHT_S) { flown = true; stop(); return false; }
      const u = clockIn / FLIGHT_S, k = u * u * (3 - 2 * u), l = 1 - k;
      cameras.forEach((c, i) => {
        const s = i ? 1 : -1;
        from.copy(c.position);
        look.copy(c.quaternion);                   // home, which breathes with the racket meanwhile
        eye.set(s * 3.0, 3.2, 3.4).multiplyScalar(l * l).addScaledVector(at.set(s * 1.7, 2.9, 5.0), 2 * k * l).addScaledVector(from, k * k);
        at.set(0, 0.85, -0.4);
        c.position.copy(eye);
        c.quaternion.setFromRotationMatrix(turn.lookAt(eye, at, up)).slerp(look, k * k);
      });
      return true;
    }

    /** Round the winner, slowly, for as long as the picture stays. */
    function ending(dt, winner, cameras) {
      if (mode !== 'ending') { if (mode) stop(); mode = 'ending'; stage = 'wait'; clockIn = waves = 0; }
      clockIn += dt;
      if (stage === 'wait') {
        cover((clockIn - LAST_S) / SHUT_S / 2);
        if (clockIn < LAST_S + SHUT_S) return false;
        stage = 'round';
        clockIn = 0;
        take(cameras);
        cup.position.set(sign(winner) * 0.42, TABLE.top, sign(winner) * 1.2);
        cup.visible = true;
      }
      cover(clockIn < OPEN_S ? 0.5 + clockIn / OPEN_S / 2 : 0);
      const near = calm ? 1 : smooth(clockIn / 5), grow = clamp((clockIn - 0.5) / 0.5, 0, 1);
      cup.scale.setScalar(Math.max(0.001, grow * (1 + Math.sin(grow * Math.PI) * 0.22)));
      cup.rotation.y = 0.5 + clockIn * 0.35;
      const stands = n ? data[((n - 1) % N) * W + 12 + winner * 9] : 0;
      cameras.forEach((c, i) => {
        // Seen from the other end, the winner's side is turned round.
        const s = seats[i] === winner ? 1 : -1, tall = c.aspect < 1.2, a = (i ? -1 : 1) * 0.42 * (calm ? 1 : Math.cos(clockIn * 0.28)), far = (tall ? 4.3 : 4.0) - near * (tall ? 0.8 : 0.9);
        eye.set(s * (stands * 0.6 + Math.sin(a) * far), 2.2 - near * 0.45, s * (2.2 - Math.cos(a) * far));
        at.set(s * stands * 0.8, tall ? 1.2 : 1.03, s * 2.2);
        point(c, tall ? 54 : 44);
      });
      if (clockIn < 0.2 + waves * (waves < 3 ? 1.2 : 3)) return false;
      waves += 1;
      return true;
    }

    return {
      record,
      mark,
      rallyStarts() { first = n; marksFrom = marks; over = null; wanted = false; },
      rallyEnds(winner, length) {
        over = { winner, length, at: Math.max(0, n - 1), clock };
        since += 1;
        const m = hitBefore(marks), hit = m >= 0 ? markOf[m % MARKS] : null;
        const smash = m >= 0 && hit.by === winner && (hit.kind === 'smash' || hit.shot === 'smash');
        wanted = m >= 0 && since >= EVERY && (length >= LONG || smash);
      },
      wantsReplay: () => wanted && !mode && clock - over.clock >= SETTLE_S,
      replay,
      skip() {
        if (mode === 'ending' || !mode) return;
        if (mode === 'intro') flown = true;
        stop();
      },
      intro,
      ending,
    };
  }

  /** A gold cup on a dark foot, 0.36 high, in one piece. Its shine is painted on, so it glows in every place. */
  function cupShape(THREE) {
    const pos = [], ink = [], c = new THREE.Color(), deep = new THREE.Color(0xa85c08), mid = new THREE.Color(0xf5b020), light = new THREE.Color(0xfff0b0);
    const add = (geo, base) => {
      const g = geo.toNonIndexed(), p = g.attributes.position, m = g.attributes.normal;
      for (let i = 0; i < p.count; i++) {
        pos.push(p.getX(i), p.getY(i), p.getZ(i));
        const shine = 0.45 + 0.38 * Math.sin(Math.atan2(m.getX(i), m.getZ(i)) * 3) + 0.3 * m.getY(i);
        if (base) c.setHex(base).multiplyScalar(0.7 + 0.6 * shine);
        else if (shine < 0.45) c.lerpColors(deep, mid, clamp(shine / 0.45, 0, 1));
        else c.lerpColors(mid, light, clamp((shine - 0.45) / 0.5, 0, 1));
        ink.push(c.r, c.g, c.b);
      }
    };
    const lathe = (list, n) => new THREE.LatheGeometry(list.map(p => new THREE.Vector2(p[0], p[1])), n);
    add(lathe([[0, 0], [0.085, 0], [0.085, 0.055], [0.07, 0.062], [0, 0.062]], 20), 0x26387c);
    add(lathe([[0.062, 0.062], [0.05, 0.078], [0.018, 0.095], [0.014, 0.135], [0.026, 0.148], [0.016, 0.16], [0.05, 0.18], [0.088, 0.225], [0.103, 0.29], [0.108, 0.35], [0.117, 0.358], [0.108, 0.362], [0.096, 0.35], [0.085, 0.25], [0, 0.2]], 24));
    for (const s of [-1, 1]) add(new THREE.TorusGeometry(0.052, 0.0095, 6, 14, Math.PI * 1.25).rotateZ(-Math.PI * 0.62).translate(0.098, 0.275, 0).rotateY(s < 0 ? Math.PI : 0));
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(ink, 3));
    return g;
  }

  window.SH_PONG_SHOW = { createShow };
})();
