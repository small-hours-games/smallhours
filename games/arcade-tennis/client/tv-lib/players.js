// Small Hours Tennis: the players. What they do and when; the body is in player-figure.js (or player-body.js), how limbs reach and
// feet step in player-limbs.js, the racket in player-racket.js and the strokes as numbers in player-moves.js.
//
//   const p = SH_TENNIS_PLAYERS.createPlayer(THREE, { avatar, robot, look, far, end, left, size, kind })
//     robot   a name for SH.aiRobotRig, or null; look: from lookFor(id, [looks others have])
//     far     fewer triangles; end: 0 near, 1 far (default: far ? 1 : 0); size: scale of the figure
//     kind    from SH.character.load: the sculpted character; without it, or with a fallback, the figure of player-body.js
//   scene.add(p.root)                     root stays at the origin; the figure moves inside it
//   p.update(dt, { x, z, pose, swing, ballAt, mood, side })      once a frame, everything from the match as it is:
//     x, z, ballAt {x,y,z}|null           metres on the court. The speed is measured from x and z.
//     pose { q } | null                   how the phone is held, in the player's own space; null: a computer
//     swing null | { wing: 'fh'|'bh'|'serve', kind, t, power, ball }   t 0..1, the ball is met at HIT; 0..1 takes
//                                         DURATION seconds. A computer's stroke is known before: t = HIT + (clock -
//                                         plan.at) / DURATION, from t = 0. A person's comes at the hit: start at
//                                         t = 0.3 with ball {x,y,z}, where it was hit (the arm is nearly there).
//                                         Without ball the strings go where ballAt is heading.
//     mood    '' | 'serve' (ball in hand) | 'toss' (ball in the air) | 'win' | 'lose'
//     side    'fh'|'bh', the wing the ball will need, if the match knows; else guessed from the ball
//   p.racket        Object3D: origin in the fist, tip +y, glass side +z
//   p.sweet(v)      the middle of the strings in the world; p.tossHand(v): where the ball is held before a serve
//   p.setLeft(on)   p.split()  a split step now (it comes by itself when the ball turns)   p.cut()  the picture jumps
//   p.detail(camera) before each picture: the light mesh where the figure is small; p.warm(near); p.dispose()
//   p.height        of the figure, for name tags and shadows; p.lift: how high it is off the ground now
(function () {
  'use strict';

  const { HIT, blank, at: moveAt, isOver } = window.SH_TENNIS_MOVES;
  const { HEAD_Y, createStrings, createSwing, LOOKS, lookFor } = window.SH_TENNIS_RACKET3D;
  const { B, buildBody } = window.SH_TENNIS_BODY, { createFeet, createReach } = window.SH_TENNIS_LIMBS;
  const DURATION = 0.72;
  const LOWEST_TIP = -0.2;             // a phone that hangs down must not turn the racket upside down
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mix = (a, b, k) => a + (b - a) * k;
  const smooth = (v, a, b) => { const k = clamp((v - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };

  // Poses without a stroke: [hand, tip, glass], in the units of player-moves.js
  const READY = [[0.46, -0.42, -0.86], [-0.42, 0.88, -0.30], [0.30, 0.30, 0.92]];
  const SERVE = [[0.36, -0.40, -0.92], [-0.30, 0.42, -0.86], [-0.80, 0.30, 0.42]];
  const WIN = [[0.86, 0.98, -0.20], [0.16, 0.98, -0.05], [0.1, 0.0, 1]];
  const SERVE_WIND = { wing: 'serve', power: 0.6 }, WINDS = { fh: { wing: 'fh', kind: 'flat', power: 0.6 }, bh: { wing: 'bh', kind: 'flat', power: 0.6 } };
  const OFF_SAD = [-0.62, -0.98, -0.30], OFF_REST = [-0.62, -0.42, -0.62];
  const LOSE = [[0.72, -0.98, -0.34], [0.30, -0.14, -0.94], [-0.5, 0.86, -0.1]];

  function createPlayer(THREE, { avatar, robot, look, far = false, end = far ? 1 : 0, left = false, size: scale = far ? 1.35 : 1, kind = null } = {}) {
    const V = (x, y, z) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion();
    const wear = (typeof look === 'string' ? LOOKS.find(l => l.id === look) : look) || LOOKS[0];
    const body = kind && !kind.fallback && window.SH.characterArm ? window.SH_TENNIS_FIGURE.createFigure(THREE, kind, { look: wear, far }) : buildBody(THREE, { avatar, robot, look: wear, coarse: far }), S = body.size, bones = body.bones;
    const root = new THREE.Group(), figure = new THREE.Group(), racket = new THREE.Group(), strings = createStrings(THREE);
    if (end === 1) root.rotation.y = Math.PI;
    figure.scale.setScalar(scale);
    racket.matrixAutoUpdate = false;
    racket.add(strings);
    figure.add(body.group || body.mesh, racket);
    body.loose.forEach(o => o && figure.add(o));
    root.add(figure);
    const ribbon = createSwing(THREE, root);

    const ARM = S.upper + S.fore, LEG = S.thigh + S.shin, WIDER = S.shoulderX - 0.3, RISE = S.shoulderY - S.hipY;
    let hand = left ? -1 : 1, clock = Math.random() * 5, blinkIn = 2, begun = false;
    const me = { x: 0, z: 0, vx: 0, vz: 0, turn: 0, lean: 0, tilt: 0, sink: 0, hop: 0, hips: 0, shiftX: 0, shiftZ: 0, y: S.hipY, headYaw: 0, headUp: 0, run: 0, two: 0, hold: 0 };
    const walk = createFeet(S, scale), feet = walk.list, { limb, keepOut, fend, trunk } = createReach(THREE, body), { pelvis, chest, head: headAt } = trunk;
    const ball = { on: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, w: V() }, meet = V();
    let hasMeet = false, splitAt = -9, landAt = -9, swingWas = null, swingFrom = 0, tWas = 0, rate = 1 / DURATION, moodWas = '', moodAt = 0;
    // The racket hand as shown, and what it is mixed from when something new begins
    const now = { at: V(), q: Q(), off: V() }, from = { at: V(), q: Q(), off: V(), k: 1, dur: 0.25 };
    const want = { at: V(), q: Q(), off: V() }, m = blank(), wind = blank();
    let source = '';

    // Scratch
    const a = V(), b = V(), c = V(), d = V(), e = V(), f = V(), x = V(), y = V(), z = V(), q1 = Q(), m1 = new THREE.Matrix4(), rot = new THREE.Matrix4(), euler = new THREE.Euler(0, 0, 0, 'ZXY');
    const torso = new THREE.Matrix4(), shoulderR = V(), shoulderL = V();

    const mirrorQ = (out, q) => out.set(q[0], q[1] * hand, q[2] * hand, q[3]);

    /** A racket that points along tip with its glass side towards glass, as nearly as possible. */
    function lookOf(out, tip, glass) {
      y.set(tip[0], tip[1], tip[2]).normalize();
      z.set(glass[0], glass[1], glass[2]);
      z.addScaledVector(y, -z.dot(y));
      if (z.lengthSq() < 1e-4) z.set(0.01, 0, 1).addScaledVector(y, -y.z);
      z.normalize();
      return out.setFromRotationMatrix(m1.makeBasis(x.crossVectors(y, z), y, z));
    }
    /** From the middle of the shoulders in arm lengths to metres; a wide body needs its hands further out. */
    const place = (out, p, s) => out.set(p[0] * ARM + clamp(p[0] * 2, -1, 1) * Math.max(0, WIDER) * s, p[1] * ARM, p[2] * ARM);
    const pose = (out, [at, tip, glass]) => { place(out.at, at, 1); lookOf(out.q, tip, glass); };

    // --- What the ball does: how it moves, when it will be here, when the rival has hit it
    const coming = { in: 9, x: 0, y: 1 };
    function watch(dt, p) {
      const was = ball.vz;
      if (!p) { ball.on = false; coming.in = 9; return; }
      const s = end === 1 ? -1 : 1, bx = p.x * s * hand, bz = p.z * s;
      if (ball.on && dt > 0) {
        const vx = (bx - ball.x) / dt, vy = (p.y - ball.y) / dt, vz = (bz - ball.z) / dt;
        if (Math.hypot(vx, vz) > 90) ball.vx = ball.vy = ball.vz = 0;               // it was put somewhere else
        else { ball.vx = vx; ball.vy = vy; ball.vz = vz; }
        if (was < -3 && ball.vz > 3 && bz < -2) splitAt = clock;                      // the rival hits: a small jump
      }
      ball.on = true;
      ball.x = bx; ball.y = p.y; ball.z = bz;
      ball.w.set(p.x, p.y, p.z);
      const gap = me.z - 0.35 - bz;
      coming.in = ball.vz > 3 && gap > -0.3 ? gap / ball.vz : 9;
      coming.x = (bx + ball.vx * Math.min(coming.in, 1.2) - me.x) / scale;
      coming.y = p.y;
    }

    /** Moves the stroke so that the strings meet the ball; what the arm cannot reach the body leans and steps for. */
    function meetBall(sw, g) {
      const over = isOver(sw), w = sw.t < HIT ? smooth(sw.t, swingFrom - 0.02, HIT - 0.03) : 1 - smooth(sw.t, HIT + 0.03, HIT + 0.3);
      // Where the strings would be at the hit without this
      moveAt(wind, sw, HIT);
      const drop = over ? 0 : clamp((S.shoulderY - 0.36 - meet.y) * 1.1, -0.95, 0.42);     // a low ball: tip down, knees bent
      wind.tip[1] -= drop;
      lookOf(q1, wind.tip, wind.glass);
      place(e, wind.hand, 1);
      const low = over ? 0 : clamp((0.8 - meet.y) * 0.5, 0, 0.25), side = sw.wing === 'bh' && !over ? -1 : 1;
      f.set(0, HEAD_Y, 0).applyQuaternion(q1).add(e);
      f.y += S.shoulderY - wind.sink - low + (over ? wind.hop : 0);
      c.subVectors(meet, f);
      // The first bit comes from the arm, the rest from the legs
      const far1 = clamp(c.x, -0.95, 0.95), arm = side * clamp(far1 * side, -0.1, 0.28);      // too close: the body gives way
      g.shiftX = clamp((far1 - arm) * 0.95, -0.62, 0.62) * w;
      g.w = sw.t < HIT ? smooth(sw.t, HIT - 0.24, HIT - 0.01) : 1 - smooth(sw.t, HIT + 0.02, HIT + 0.26);
      g.shiftZ = clamp(c.z * 0.4, -0.25, 0.2) * w;
      g.lunge = far1 * side > 0.2 ? clamp(far1 * 0.75, -0.55, 0.55) * smooth(w, 0, 0.6) : 0;
      g.tilt += clamp(far1 * 0.38, -0.32, 0.32) * w;
      g.sink += low * w + Math.abs(g.lunge) * 0.18;
      want.at.x += (clamp(c.x, -1.2, 1.2) - g.shiftX / Math.max(w, 0.01)) * w;
      want.at.y += clamp(c.y, -0.75, 0.75) * w;
      want.at.z += (clamp(c.z, -0.6, 0.5) - g.shiftZ / Math.max(w, 0.01)) * w;
      if (drop) {
        m.tip[1] -= drop * w;
        lookOf(want.q, m.tip, m.glass);
      }
    }

    // --- Where the racket wants to be
    function live(out, o) {
      if (!o.pose || !o.pose.q) { pose(out, READY); out.at.y += Math.sin(clock * 5.2) * 0.012; out.at.x += Math.sin(clock * 2.6) * 0.015; return; }
      mirrorQ(out.q, o.pose.q).normalize();
      y.set(0, 1, 0).applyQuaternion(out.q);
      if (y.y < LOWEST_TIP + 0.25) {                         // turn it up again by the shortest way, softly at first
        const up = LOWEST_TIP + 0.25 * Math.exp((y.y - LOWEST_TIP - 0.25) / 0.6), h = Math.hypot(y.x, y.z), flat = Math.sqrt(1 - up * up);
        if (h < 0.35) { const k = 1 - h / 0.35; y.x += 0.5 * k; y.z -= 0.9 * k; }
        const n = Math.hypot(y.x, y.z);
        a.set(0, 1, 0).applyQuaternion(out.q);
        b.set(y.x / n * flat, up, y.z / n * flat);
        out.q.premultiply(q1.setFromUnitVectors(a, b));
        y.copy(b);
      }
      // The hand goes along with the racket: out to the side it points at, back when it points back.
      const back = Math.max(0, y.z);
      out.at.set((0.82 + 0.30 * y.x + 0.25 * back) * ARM + Math.max(0, WIDER), (-0.40 - 0.10 * y.y) * ARM, (-0.78 + 0.85 * back) * ARM);
      if (o.pose.p) out.at.addScaledVector(a.set(o.pose.p[0] * hand, o.pose.p[1], o.pose.p[2]), 0.5);
    }

    const spot = [0, 0, 0], free3 = (px, py, pz) => { spot[0] = px; spot[1] = py; spot[2] = pz; };
    function begin(name, dur) {
      if (source === name) return;
      from.at.copy(now.at); from.q.copy(now.q); from.off.copy(now.off);
      from.k = source ? 0 : 1; from.dur = dur;
      source = name;
    }

    function update(dt, o) {
      dt = clamp(dt || 0, 0, 0.1);
      clock += dt;
      const s = end === 1 ? -1 : 1, X = o.x * s * hand, Zed = o.z * s, mood = o.mood || '', swing = o.swing || null;
      const jump = !begun || Math.hypot(X - me.x, Zed - me.z) > Math.max(0.6, dt * 16);
      if (jump) {
        me.vx = me.vz = 0;
        walk.put(X, Zed);
        ribbon.reset();
      } else if (dt > 0) {
        const k = 1 - Math.exp(-dt * 16), ax = (X - me.x) / dt, az = (Zed - me.z) / dt;
        me.vx += (ax - me.vx) * k; me.vz += (az - me.vz) * k;
      }
      me.x = X; me.z = Zed;
      watch(dt, o.ballAt);
      if (mood !== moodWas) { moodWas = mood; moodAt = clock; }
      const v = Math.hypot(me.vx, me.vz), calm = 1 - smooth(v, 0.6, 3), ease = rateOf => (begun ? 1 - Math.exp(-dt * rateOf) : 1);

      // --- The stroke, or what comes before it
      let turn = 0, lean = 0.1, tilt = 0, sink = 0.05, hop = 0, two = 0, wide = 0.03, hips = 0;
      g.shiftX = g.shiftZ = g.lunge = g.tilt = g.sink = g.w = 0;
      const wing = o.side || (coming.x > 0 ? 'fh' : 'bh'), prep = swing || mood ? 0 : 1 - smooth(coming.in, 0.3, 0.95);
      if (swing) {
        const fresh = swingWas !== swing.wing + swing.kind || swing.t < tWas - 0.05;
        if (fresh) {
          source = source === 'swing' ? 'again' : source;
          swingFrom = swing.t; hasMeet = false;
          begin('swing', Math.max(0.034, Math.min(0.16, (HIT - swing.t) * DURATION)));
          swingWas = swing.wing + swing.kind;
        } else if (dt > 0 && swing.t > tWas) rate = clamp((swing.t - tWas) / dt, 0.05, 4);
        tWas = swing.t;
        moveAt(m, swing, swing.t);
        place(want.at, m.hand, 1); place(want.off, m.off, -1);
        lookOf(want.q, m.tip, m.glass);
        ({ turn, lean, tilt, sink, hop, two } = m);
        // The strings go through the ball: until then where it will be, afterwards where it was
        if (swing.ball) {
          const w = end === 1 ? -1 : 1;
          meet.set((swing.ball.x * w * hand - me.x) / scale, swing.ball.y / scale, (swing.ball.z * w - me.z) / scale);
          hasMeet = Math.hypot(meet.x, meet.z) < 2.4;
        } else if (ball.on && swing.t <= HIT + 0.02) {
          const to = Math.max(0, HIT - swing.t) / rate;
          c.set((ball.x + ball.vx * to - me.x) / scale, (ball.y + ball.vy * to) / scale, (ball.z + ball.vz * to - me.z) / scale);
          if (c.y > 0 && Math.hypot(c.x, c.z) < 2.4) { if (hasMeet) meet.lerp(c, ease(40)); else meet.copy(c); hasMeet = true; }
        }
        if (hasMeet) { meetBall(swing, g); tilt += g.tilt; sink += g.sink; }
      } else {
        swingWas = null; tWas = 0; hasMeet = false;
        if (mood === 'win') {
          begin('win', 0.3);
          pose(want, WIN);
          const beat = clock - moodAt, up = Math.abs(Math.sin(beat * 6.6));
          hop = up * 0.2; sink = 0.09 * (1 - up); lean = -0.08; turn = Math.sin(beat * 3.3) * 0.25;
          want.at.y += Math.sin(beat * 13.2) * 0.05;
          free3(-0.92, 0.72 + 0.3 * Math.sin(beat * 13.2), -0.35); place(want.off, spot, -1);
        } else if (mood === 'lose') {
          begin('lose', 0.5);
          pose(want, LOSE);
          lean = 0.3 + Math.sin(clock * 1.8) * 0.02; sink = 0.06; tilt = 0.05;
          place(want.off, OFF_SAD, -1);
        } else if (mood === 'serve' || mood === 'toss') {
          if (o.pose) { begin('live', 0.22); live(want, o); } else if (mood === 'serve') { begin('serve', 0.35); pose(want, SERVE); } else {
            begin('toss', 0.4);
            moveAt(m, SERVE_WIND, 0);
            place(want.at, m.hand, 1); lookOf(want.q, m.tip, m.glass);
          }
          // Sideways to the net, the ball in the other hand; then that arm goes up after it.
          const up = mood === 'toss' ? smooth(clock - moodAt, 0, 0.3) : 0;
          turn = mix(0.55, 0.85, up); lean = mix(0.12, -0.14, up); sink = mix(0.04, 0.13, up); tilt = -0.1 * up; wide = 0.08;
          free3(mix(-0.34, -0.42, up), mix(-0.42, 1.14, up), mix(-0.95, -0.42, up) - 0.25 * Math.sin(Math.PI * up));
          place(want.off, spot, -1);
        } else {
          begin('live', 0.24);
          live(want, o);
          y.set(0, 1, 0).applyQuaternion(want.q);
          if (o.pose) turn = clamp(0.28 * y.x + 0.55 * Math.max(0, y.z) * Math.sign(y.x + 0.2), -0.6, 0.6);
          place(want.off, OFF_REST, -1);
          if (prep > 0) {
            const over = coming.y > 2.6 && coming.in < 0.6;
            moveAt(wind, over ? SERVE_WIND : WINDS[wing], 0);
            turn = mix(turn, wind.turn, prep * (o.pose ? 0.5 : 1));
            tilt += wind.tilt * prep; sink += 0.04 * prep; wide += 0.05 * prep;
            if (!o.pose) {
              place(a, wind.hand, 1); want.at.lerp(a, prep);
              want.q.slerp(lookOf(q1, wind.tip, wind.glass), prep);
              place(a, wind.off, -1); want.off.lerp(a, prep);
              two = wind.two * prep;
            }
          }
        }
      }

      wants.turn = turn; wants.lean = lean - 0.1; wants.tilt = tilt; wants.sink = sink - 0.05; wants.prep = prep;

      // --- Running: hips into the run, shoulders less, the free arm pumps
      const heading = me.vz < 0.5 ? Math.atan2(me.vx, Math.max(0.6, -me.vz)) : Math.atan2(me.vx, 0.6 + me.vz * 0.4), into = smooth(v, 1.6, 4.5) * (swing ? 0.35 : 1);
      hips = turn * 0.5 * (1 - into) + heading * 0.8 * into;
      if (!swing) turn = mix(turn, turn * 0.6 + heading * 0.42, into);
      lean += 0.14 * into;
      tilt += clamp(me.vx * 0.032, -0.2, 0.2) * (swing ? 0.5 : 1);
      const stride = (feet[0].x - feet[1].x) * Math.sin(heading) - (feet[0].z - feet[1].z) * Math.cos(heading);
      if (!swing && into > 0) {
        const pump = clamp(stride / scale * 1.4, -1, 1) * into;
        if (!mood) { free3(-0.72, -0.42 + 0.22 * Math.abs(pump), -0.25 - 0.62 * pump); place(a, spot, -1); want.off.lerp(a, into); }
        if (!o.pose) want.at.z += pump * 0.12;
        turn -= pump * 0.16;
      }

      // --- Split step, and the knees after any landing
      const sp = clock - splitAt;
      if (sp < 0.24 && !swing) hop += Math.sin(Math.PI * sp / 0.24) * 0.075;
      if (sp >= 0.24 && sp < 0.6 && !swing) { sink += 0.09 * (1 - smooth(sp, 0.24, 0.6)); }
      if (sp < 0.7) wide += 0.09 * smooth(sp, 0, 0.12);
      if (me.hop > 0.05 && hop < 0.01) landAt = clock;
      const la = clock - landAt;
      if (la < 0.3) sink += 0.07 * (1 - la / 0.3);

      const soft = ease(swing ? 26 : 13);
      me.turn += (turn - me.turn) * soft; me.lean += (lean - me.lean) * soft; me.tilt += (tilt - me.tilt) * soft;
      me.sink += (sink - me.sink) * soft; me.hop += (hop - me.hop) * ease(30); me.hips += (hips - me.hips) * ease(14);
      me.shiftX += (g.shiftX - me.shiftX) * ease(18); me.shiftZ += (g.shiftZ - me.shiftZ) * ease(18); me.two += (two - me.two) * ease(22);
      walk.step(dt, me, wide, g.lunge);

      // --- Hips: over the feet, as low as the longer leg asks for
      const breath = Math.sin(clock * 2.3) * 0.006 * calm;
      let top = S.hipY - me.sink + breath + 0.02 * into;
      for (const ft of feet) {
        const dx = (ft.x - me.x) / scale - me.shiftX - ft.side * S.hipX * Math.cos(me.hips), dz = (ft.z - me.z) / scale - me.shiftZ - ft.side * S.hipX * Math.sin(me.hips);
        if (ft.s >= 1) top = Math.min(top, S.ankle + Math.sqrt(Math.max(0.06, LEG * LEG * 1.02 - dx * dx - dz * dz)));
      }
      me.y += (top - me.y) * ease(24);
      const air = Math.max(0, me.hop);
      pelvis.set(me.shiftX, me.y + air, me.shiftZ);
      euler.set(-me.lean, -me.turn, -me.tilt);
      rot.makeRotationFromEuler(euler);
      torso.copy(rot).setPosition(pelvis);
      chest.set(0, RISE, 0).applyMatrix4(torso);
      shoulderR.set(S.shoulderX, RISE, 0).applyMatrix4(torso);
      shoulderL.set(-S.shoulderX, RISE, 0).applyMatrix4(torso);
      headAt.copy(S.head).applyMatrix4(torso);

      // --- The racket hand
      from.k = Math.min(1, from.k + dt / from.dur);
      const k = smooth(from.k, 0, 1);
      now.at.lerpVectors(from.at, want.at, k);
      now.q.slerpQuaternions(from.q, want.q, k);
      now.off.lerpVectors(from.off, want.off, k);
      const grip = gripAt.copy(now.at).add(chest);
      if (g.w > 0) grip.lerp(a.set(0, -HEAD_Y, 0).applyQuaternion(now.q).add(meet), g.w);      // the last bit, exactly
      keepOut(grip, now.q);
      a.subVectors(grip, shoulderR);
      const reach = ARM * (1.06 + 0.2 * g.w);                    // rubber for the one picture in which it counts
      if (a.length() > reach) { grip.copy(shoulderR).addScaledVector(a.normalize(), reach); keepOut(grip, now.q); }
      const high = smooth(grip.y - shoulderR.y, -0.1, 0.35);
      pole.set(mix(0.55, 0.9, high), mix(-0.8, 0.05, high), mix(0.5, 0.45, high)).applyMatrix4(rotOnly(torso));
      const held = gripAt.copy(limb(B.upperR, B.foreR, shoulderR, grip, S.upper, S.fore, pole, 1.27));
      bones[B.racket].makeRotationFromQuaternion(now.q).setPosition(held);

      // --- The other hand: on the handle of a two-handed backhand, at the throat while waiting, or its own way
      y.set(0, 1, 0).applyQuaternion(now.q);
      other.copy(now.off).add(chest);
      if (Math.abs(g.shiftX) > 0.3) me.two *= 0.7;             // a real stretch is one-handed
      if (me.two > 0.01) other.lerp(a.copy(held).addScaledVector(y, 0.115), me.two);
      a.copy(held).addScaledVector(y, 0.235);
      const canHold = !swing && !mood && prep < 0.3 && a.distanceTo(shoulderL) < ARM * 1.02 && a.z < -0.2 ? 1 - into : 0;
      me.hold += (canHold - me.hold) * ease(9);
      if (me.hold > 0.01) other.lerp(a, me.hold);
      fend(other);
      pole.set(-0.6, -0.8, 0.45).applyMatrix4(rotOnly(torso));
      handL.copy(limb(B.upperL, B.foreL, shoulderL, other, S.upper, S.fore, pole, 1.1));

      // --- Legs
      for (const ft of feet) {
        const R = ft.side > 0, cos = Math.cos(me.hips), sin = Math.sin(me.hips), tuck = air * 0.35;
        hip.set(ft.side * S.hipX * cos, 0, ft.side * S.hipX * sin).add(pelvis);
        ankle.set((ft.x - me.x) / scale, S.ankle + ft.y / scale + air + tuck * (R ? 0.2 : 1), (ft.z - me.z) / scale + tuck * (R ? 0 : 0.8));
        const yaw = ft.yaw * 0.6 + me.hips * 0.4 + ft.side * 0.16;
        pole.set(Math.sin(yaw), 0.05, -Math.cos(yaw));
        ankle.copy(limb(R ? B.thighR : B.thighL, R ? B.shinR : B.shinL, hip, ankle, S.thigh, S.shin, pole, 1.12));
        euler.set(ft.pitch - air * 1.6, -ft.yaw - ft.side * 0.16, 0, 'YXZ');
        bones[R ? B.footR : B.footL].makeRotationFromEuler(euler).setPosition(ankle);
        euler.order = 'ZXY';
      }

      // --- Head: the eyes on the ball
      let yaw = me.turn * 0.25, up = -0.04;
      if (mood === 'lose') up = -0.5; else if (mood === 'win') up = 0.2;
      else if (ball.on) {
        a.set((ball.x - me.x) / scale, ball.y / scale, (ball.z - me.z) / scale).sub(headAt);
        if (a.z < 0.6 || a.length() < 3) { yaw = Math.atan2(a.x, Math.max(0.25, -a.z)); up = Math.atan2(a.y, Math.hypot(a.x, a.z)); }
      }
      me.headYaw += (clamp(yaw, me.turn - 1.25, me.turn + 1.25) - me.headYaw) * ease(12);
      me.headUp += (clamp(up, -0.6, 0.75) - me.headUp) * ease(12);
      euler.set(me.headUp - me.lean * 0.3, -clamp(me.headYaw, -1.35, 1.35), -me.tilt * 0.4, 'YXZ');
      bones[B.head].makeRotationFromEuler(euler).setPosition(headAt);
      euler.order = 'ZXY';
      blinkIn -= dt;
      if (blinkIn < -0.12) blinkIn = 1.8 + Math.random() * 3.2;
      if (S.eyes) bones[B.eyes].copy(bones[B.head]).multiply(m1.makeScale(1, blinkIn < 0 ? 0.12 : mood === 'lose' ? 0.6 : 1, 1).setPosition(S.eyes));
      // A little squash on landing and stretch in the air reads as weight.
      const st = clamp(1 + air * 0.25 - (me.sink - 0.05) * 0.35, 0.93, 1.06);
      bones[B.torso].copy(torso).scale(d.set(1 / Math.sqrt(st), st, 1 / Math.sqrt(st)));

      // --- To the picture
      figure.position.set(me.x * hand, 0, me.z);
      if (hand < 0) for (const bm of bones) { const n = bm.elements; n[1] = -n[1]; n[2] = -n[2]; n[4] = -n[4]; n[8] = -n[8]; n[12] = -n[12]; }
      racket.matrix.copy(bones[B.racket]);
      racket.matrixWorldNeedsUpdate = true;
      for (let i = 0; i < body.loose.length; i++) if (body.loose[i]) { body.loose[i].matrix.copy(bones[i]); body.loose[i].matrixWorldNeedsUpdate = true; }
      if (body.follow) {
        seen.ball = ball.on ? ball.w : null; seen.mood = mood; seen.swing = swing; seen.hand = hand;
        seen.off.copy(handL); seen.shoulder.copy(shoulderL);
        if (hand < 0) { seen.off.x = -seen.off.x; seen.shoulder.x = -seen.shoulder.x; }
        body.follow(dt, seen);
      }
      a.setFromMatrixPosition(racket.matrix).multiplyScalar(scale).add(figure.position);
      ribbon(dt, a, q1.setFromRotationMatrix(racket.matrix), scale, swing ? swing.wing : 'fh', swing ? 3.5 : 8);
      if (!swing && from.k >= 1) ribbon.mesh.visible = false;
      player.lift = (body.follow ? body.lift : air) * scale;
      begun = true;
    }
    const g = { shiftX: 0, shiftZ: 0, lunge: 0, tilt: 0, sink: 0, w: 0 }, gripAt = V(), pole = V(), other = V(), handL = V(), hip = V(), ankle = V(), turned = new THREE.Matrix4();
    const wants = { turn: 0, lean: 0, tilt: 0, sink: 0, prep: 0 }, seen = { me, racket, wants, off: V(), shoulder: V(), ball: null, mood: '', swing: null, hand: 1 };       // for a sculpted character
    const rotOnly = t => turned.copy(t).setPosition(0, 0, 0);

    /** The own player never hides the ball: where the ball is behind the body, the body opens around it. */
    const eye = V(), port = new THREE.Vector4(), hole = body.material.uniforms.uHole.value;
    body.mesh.onBeforeRender = (renderer, scene, camera) => {
      hole.w = 0;
      eye.setFromMatrixPosition(camera.matrixWorld);
      figure.getWorldPosition(d);
      const bx = ball.w.x - eye.x, bz = ball.w.z - eye.z, u = ((d.x - eye.x) * bx + (d.z - eye.z) * bz) / (bx * bx + bz * bz || 1), near = eye.distanceTo(d);
      if (ball.on && near < 9 && u > 0 && u < 1) {
        a.copy(ball.w).project(camera);
        renderer.getCurrentViewport(port);
        hole.set(port.x + (a.x + 1) / 2 * port.z, port.y + (a.y + 1) / 2 * port.w, 0.31 * scale * camera.projectionMatrix.elements[5] / near * port.w / 2, 0.85 * smooth(1 - u, 0.02, 0.1));
      }
      body.material.uniformsNeedUpdate = true;
    };

    const player = {
      root, figure, racket, look: wear, body, lift: 0,
      height: (S.hipY + S.head.y + S.headR) * scale,
      triangles: body.triangles,
      update,
      setLeft(on) { const h = on ? -1 : 1; if (h !== hand) { hand = h; begun = false; source = ''; if (body.cut) body.cut(); } },
      split() { splitAt = clock; },
      cut() { begun = false; ribbon.reset(); if (body.cut) body.cut(); },
      detail(camera) { if (body.detail) body.detail(camera); },
      warm(near) { if (body.warm) body.warm(near); },
      dispose() { if (body.dispose) body.dispose(); },
      sweet: out => { figure.updateWorldMatrix(true, true); return out.set(0, HEAD_Y, 0).applyMatrix4(racket.matrixWorld); },
      tossHand: out => { figure.updateWorldMatrix(true, false); return out.set(handL.x * hand, handL.y + 0.09, handL.z).applyMatrix4(figure.matrixWorld); },
      state: { me, feet, pelvis, chest, headAt, size: S },    // for tests
    };
    return player;
  }

  window.SH_TENNIS_PLAYERS = { createPlayer, lookFor, LOOKS, HIT, DURATION };
})();
