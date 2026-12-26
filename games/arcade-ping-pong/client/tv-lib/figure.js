// Small Hours Ping Pong: the player behind a racket, as a sculpted character (public/js/character-3d.js).
//
//   const f = SH_PONG_FIGURE.createFigure(THREE, kind, { color, left });    kind: from SH.character.load
//   parent.add(f.group)                     the root of its end: everything here is seen from that end
//   f.step(dt, r, mood, ball)               every frame, after the racket has its place. r: { at, q, body, twist, blade },
//                                           ball: a Vector3 in the world, or null when there is nothing to look at
//   f.setLeft(left)   f.cut()               the hand that holds the racket; the picture jumps
//   f.detail(near)                          the fine mesh or the light one
//   f.group.position.x, .z                  where it stands
//
// The racket is the game's: nothing here moves it. The fist goes to the handle, elbow and shoulder follow, and the
// body does what it can to make that easy: it steps after the racket, leans, bends its knees and turns.
//
// Nobody may lose sight of the ball behind the rival's arm: seen from the other end, the figure leaves out the few
// pixels between the eye and a ball in front of its body. Racket, net and table hide the ball as they always did.
(function () {
  'use strict';

  const { BODY_X, BLADE_UP } = window.SH_PONG_HAND;
  const GRIP_UP = 0.062;                    // where on the handle the fist closes, from the racket's origin
  const NEAREST = 1.74, FARTHEST = 2.42, HOME_Z = 2.2;   // how close to the table a body may come (its end is at 1.37)
  const LEAD = 0.03;                        // seconds between looks ahead
  const MOST_BACK = 0.34, LAST_Z = 2.78;     // how much further it goes for a racket in its face, and where that ends
  const BALL_R = 0.025;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const toward = (dt, rate) => 1 - Math.exp(-dt * rate);

  const WAY = {
    declare: 'uniform highp vec4 uClear; uniform highp float uSide;',
    main: ['  if (uClear.w > 0.0 && cameraPosition.z * uSide < 0.0) {',
      '    highp vec3 toBall = uClear.xyz - cameraPosition, ray = -normalize(vV);',
      '    if (length(cross(toBall, ray)) < uClear.w && length(vV) < dot(toBall, ray)) discard;',
      '  }'].join('\n'),
  };
  function createFigure(THREE, kind, { color, left = false }) {
    const way = new THREE.Vector4(), side = { value: 1 };                 // the ball in the world and its radius (0: no ball); which end this is
    const c = kind.create({ rim: color, more: { fragment: WAY, uniforms: { uClear: { value: way }, uSide: side } } }), group = new THREE.Group(), V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
    // The table hides everybody up to 0.76: the short ones are made a little taller, so that chest and arms are seen over it.
    const size = Math.min(clamp(0.98 / c.rest.armR.y, 1.04, 1.18), Math.max(1, 1.7 / c.size.wide));
    // Table tennis is played on small side steps with the chest to the table, and the joy must not tear at the racket.
    c.moves = { ...c.moves, turn: Math.min(c.moves.turn ?? 0.85, 0.45), jump: Math.min(c.moves.jump ?? 0.36, 0.2) };
    const lite = kind.create({ far: true }), meshes = [c.mesh.geometry, lite.mesh.geometry];                       // the kind's own, shared by all its figures
    lite.dispose();
    group.add(c.group);
    group.scale.setScalar(size);
    group.rotation.y = Math.PI;                          // a player looks at the table; seen from its own end that is -z
    const arms = SH.characterArm(THREE, c), hold = { want: V(), shoulder: 0.13 }, probe = V(), before = V(), speed = V();
    const round = new THREE.Quaternion(0, -1, 0, 0), grip = V(), blade = V(), held = Q(), at = V(), up = V(), was = V(), wrist = V(), palm = Q(), shoulder = new THREE.Matrix4(), hand = new THREE.Matrix4();
    const kept = [Q(), Q(), Q()], pose = { dt: 0, world: true, mood: '', twist: 0, crouch: 0, free: [''], watch: null }, opts = { pole: V(), turn: palm, stretch: 1.25 };
    let joys = 0, back = 0, limb = '', other = '', sign = 1, bones = null, fresh = true, hz = 1.72, x = 0, z = HOME_Z, aside = 0, leanX = 0, leanZ = 0, low = 0, offer = 0, seen = false;

    function setLeft(l) {
      const now = l ? 'armR' : 'armL', S = l ? 'L' : 'R';  // it looks at us: its armL is on the player's right
      if (now === limb) return;
      if (limb) { c.loosen(limb); c.loosen(other); }
      limb = pose.free[0] = now;
      other = l ? 'armL' : 'armR';
      sign = l ? -1 : 1;
      bones = [c.bones[other], c.bones['elbow' + S], c.bones['hand' + S]];
      openPalm(S === 'R' ? 1 : -1);
    }
    /** How the free hand is turned to carry a ball: the palm up, the fingers forward and a little inwards. */
    function openPalm(k) {
      const g = c.grip, frame = (y, w) => { const a = V().copy(y).normalize(), b = V().copy(w).addScaledVector(a, -w.dot(a)).normalize(); return Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(V().crossVectors(a, b), a, b)); };
      if (!g) return;
      const fingers = V().fromArray(g.fingers), inner = V().crossVectors(fingers, V().fromArray(g.thumb));
      fingers.x *= k; inner.x *= k;
      palm.copy(frame(V().set(-0.35 * k, 0.1, 1), V().set(0, 1, 0))).multiply(frame(fingers, inner).invert());
      opts.pole.set(0.45 * k, -1, -0.35);
    }

    const arm = c.length.armR + c.length.elbowR, wide = Math.abs(c.rest.armR.x) * size, fist = c.grip ? Math.hypot(...c.grip.at) : 0.05;
    const easy = (arm * 0.86 + fist) * size;             // an arm this far out is still a little bent
    /** How far chest and face stick out at the height where a racket is held: that much room the blade needs. */
    const clear = (() => {
      const p = c.mesh.geometry.attributes.position, low1 = 0.8 / size, high = 1.35 / size;
      let front = 0;
      for (let i = 0; i < p.count; i++) if (p.getZ(i) > front && Math.abs(p.getX(i)) < 0.32 && p.getY(i) > low1 && p.getY(i) < high) front = p.getZ(i);
      return clamp(front * size + 0.08, 0.3, 0.52);
    })();
    const turns = 0.85 * Math.min(1, 0.24 / Math.abs(c.rest.armR.x));      // wide shoulders turn less, or the hand is at the shoulder
    /** From this end's space to the figure's own. */
    const inside = p => p.set((group.position.x - p.x) / size, p.y / size, (group.position.z - p.z) / size);

    let r0 = null;
    function step(dt, r, mood, ball) {
      r0 = r;
      held.fromArray(r.q);
      grip.set(0, GRIP_UP, 0).applyQuaternion(held);
      grip.x += r.at[0]; grip.y += r.at[1]; grip.z += r.at[2];

      blade.set(0, BLADE_UP, 0).applyQuaternion(held);
      blade.z += r.at[2];

      // --- Where it stands: beside the racket and an arm behind it. Slower than a swing, so that swings stay swings.
      hz += (grip.z - hz) * (fresh ? 1 : toward(dt, 3.2));
      const out = (grip.x - r.body) * sign, most = wide + easy * 0.72, least = -wide * 0.3, over = out > most ? out - most : out < least ? out - least : 0;
      const goal = over * sign * 0.8 * (1 - offer) + (at.x + sign * 0.12 - r.body) * offer;                      // a server has the ball before its free shoulder
      const lunge = clamp((arms.far - 1.1) * 14, 0, 6);     // the arm is at its end: the feet hurry
      aside += (goal - aside) * (fresh ? 1 : toward(dt, 9 + lunge));
      const stand = clamp(hz + Math.max(0.22 + easy * 0.42, clear), NEAREST, FARTHEST), late = Math.max(NEAREST, grip.z + Math.max(easy * 0.9, clear + 0.02)), close = Math.max(grip.z, blade.z) + clear;     // a ball far out: a lunge
      z += (stand - z) * (fresh ? 1 : toward(dt, 6));
      if (z > late) z += (late - z) * toward(dt, 13 + lunge);
      else if (z < close) z += (Math.min(close, FARTHEST + 0.15) - z) * toward(dt, 12);          // never the racket in its own face
      x = r.body + aside;
      group.position.set(x, 0, z + back);
      if (fresh) { c.cut(); arms.cut(); before.copy(grip); fresh = false; }
      if (dt > 0) speed.copy(grip).sub(before).divideScalar(dt).clampLength(0, 8);
      before.copy(grip);

      side.value = group.parent && group.parent.rotation.y ? -1 : 1;
      if (ball) way.set(ball.x, ball.y, ball.z, ball.z * side.value < Math.max(z, 2.3) ? BALL_R * 1.2 : 0); else way.w = 0;

      low += (clamp((0.74 - grip.y) * 0.45, 0, 0.17) - low) * toward(dt, 9);
      pose.dt = dt;
      if (mood === 'win' || pose.mood !== 'win' || c.bones.hips.position.y < c.rest.hips.y + 0.03) { if (mood === 'win' && pose.mood !== 'win') joys++; pose.mood = mood; }    // what goes up comes down first
      pose.variant = pose.mood === 'win' ? 1 + joys % 2 : undefined;      // fists or a dance: nobody turns or jumps round a racket that hangs in its place
      pose.crouch = low;
      pose.twist = clamp(r.twist * 1.3 + r.blade * 0.15, -turns, turns);
      pose.watch = pose.mood === 'ready' ? ball : null;       // a point is over: now it looks round
      SH.characterMoves.animate(c, pose);

      // --- A long way out: the body leans after the racket and the free arm goes the other way
      inside(probe.copy(grip));
      const e = c.where(limb, shoulder).elements, dx = probe.x - e[12], dy = probe.y - e[13], dz = probe.z - e[14], far = Math.hypot(dx, dy, dz) || 1, pull = clamp((far - easy / size * 0.92) * 1.7, 0, 0.55) / far * (1 - clamp(dy * 2.5, 0, 0.8)), k = toward(dt, 18);
      leanX += (dx * pull - leanX) * k;
      leanZ += (dz * pull - leanZ) * k;
      const { spine, chest, neck, head } = c.bones, S = -sign;                              // the free arm's side
      spine.rotation.z -= leanX * 0.6; spine.rotation.x += leanZ * 0.6;
      chest.rotation.z -= leanX * 0.4; chest.rotation.x += leanZ * 0.4;
      neck.rotation.z += leanX * 0.5; neck.rotation.x -= leanZ * 0.4;
      head.rotation.z += leanX * 0.3; head.rotation.x -= leanZ * 0.3;
      const reaches = Math.min(1, Math.abs(leanX) * 2.6), coil = clamp(-r.twist * sign * 1.4, 0, 1);
      bones[0].rotation.z += -S * (reaches * 0.55 + coil * 0.12);
      bones[0].rotation.x -= coil * 0.35;                // wound up, the free hand points at the ball

      makeRoom(dt);
      carry(dt, ball);
      held.premultiply(round);
      // The elbow hangs out and down; behind or low it goes further out, so that it never has to cross under the hand
      inside(grip);
      hold.want.set(-sign * 1, -0.7, -0.35);
      c.loosen(limb);
      arms.hold(dt, limb, grip, held, hold);
      c.update();
    }

    /** The racket goes where it goes: a body that is in its way steps back at once, and comes again slowly. */
    function makeRoom(dt) {
      arms.look();
      let need = arms.far < 1.3 ? arms.sunk - 0.03 : -9;
      for (let i = 0; i < 12; i++) {                                 // the racket's three places now, and where they are going to be
        const up = i % 3, later = (i - up) / 3 * LEAD;
        probe.set(0, up * 0.11 + GRIP_UP, 0).applyQuaternion(held);
        probe.x += r0.at[0]; probe.y += r0.at[1]; probe.z += r0.at[2];
        inside(probe.addScaledVector(speed, later));
        need = Math.max(need, arms.before(probe) + 0.03);
        if (!up) need = Math.max(need, arms.cramped(limb, probe));
      }
      const goal = clamp(back + need * size, 0, Math.min(MOST_BACK, LAST_Z - z)), go = clamp((goal - back) * toward(dt, goal > back ? 24 : 3.5), -dt, dt * 3.4);
      back += go;
      group.position.z += go;
    }

    /** Before a serve the ball lies in the free hand; the hand goes a little way up with the toss. */
    function carry(dt, ball) {
      let want = 0;
      if (ball) {
        const s = group.parent && group.parent.rotation.y ? -1 : 1, bx = ball.x * s, bz = ball.z * s;
        const still = seen && dt > 0 && Math.hypot(bx - was.x, ball.y - was.y, bz - was.z) < 0.25 * dt + 0.012;
        const mine = bz > 1.45 && bz < 1.75 && Math.abs(bx - x) < 0.75 && ball.y > 0.9 && ball.y < 1.2;
        if (mine && still) { want = 1; at.set(bx, ball.y, bz); } else if (offer > 0.5 && mine && ball.y > was.y) { want = 1; at.y = Math.min(ball.y, at.y + dt * 1.2); }
        was.set(bx, ball.y, bz);
      }
      seen = !!ball;
      if (dt > 0.2) offer = want; else offer += (want - offer) * toward(dt, want ? 9 : 5);
      if (offer < 0.02) { if (offer) { offer = 0; c.loosen(other); } return; }
      const [a, b, h] = bones, w = offer * offer * (3 - 2 * offer), g = c.grip;
      if (!g) return;
      bones.forEach((o, i) => kept[i].copy(o.quaternion));
      inside(wrist.copy(at));
      wrist.y -= BALL_R + 0.006;
      up.set(g.at[0] * (other === 'armR' ? 1 : -1), g.at[1], g.at[2]).applyQuaternion(palm);
      wrist.sub(up);
      opts.stretch = 1 + 0.4 * w;
      c.reach(other, wrist, opts);
      a.quaternion.copy(kept[0].slerp(a.quaternion, w));
      b.quaternion.copy(kept[1].slerp(b.quaternion, w));
      h.quaternion.copy(kept[2].slerp(h.quaternion, w));
      c.fist(other.slice(-1), -0.35 * w);
    }

    setLeft(left);
    x = left ? -BODY_X : BODY_X;
    return { group, character: c, step, setLeft, detail(near) { c.mesh.geometry = meshes[near ? 0 : 1]; }, cut() { fresh = true; seen = false; }, reachOf: () => ({ easy, clear }) };
  }

  window.SH_PONG_FIGURE = { createFigure };
})();
