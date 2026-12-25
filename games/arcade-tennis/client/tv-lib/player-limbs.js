// Small Hours Tennis: arms, legs and feet of a player. How they reach, how they step, and what keeps the
// racket out of the body. All in the player's own space (x right, y up, the net at -z).
//
//   const feet = createFeet(size, scale)        .list of two { side, x, z, yaw, y, pitch, s }, .put(x, z), .step(dt, me, wide, lunge)
//   const reach = createReach(THREE, body)      .limb(upper, lower, from, to, l1, l2, pole, most) -> where it ends
//     .keepOut(at, q)  moves a racket held at `at` out of the body      .fend(p)  the same for the free hand
//     .trunk { pelvis, chest, head }            set these first, every frame
(function () {
  'use strict';

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mix = (a, b, k) => a + (b - a) * k;
  const smooth = (v, a, b) => { const k = clamp((v - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };

  function createFeet(S, scale) {
    const LEG = S.thigh + S.shin;
    const feet = [1, -1].map(side => ({ side, x: 0, z: 0, yaw: 0, y: 0, s: 1, dur: 0.2, x0: 0, z0: 0, yaw0: 0, pitch: 0 }));
    // --- Feet: each stands still on the court until the body has gone too far, then it steps to where it will be needed
    const across = [feet[1], feet[0]];
    function step(dt, me, wide, lunge) {
      const v = Math.hypot(me.vx, me.vz), fast = clamp(v / 6, 0, 1), stance = mix(0.2, 0.11, fast), swingS = mix(0.19, 0.25, fast);
      const cos = Math.cos(me.hips), sin = Math.sin(me.hips), side = (S.hipX + 0.06 + wide) * scale * (1 - 0.45 * fast);
      feet.forEach((ft, i) => {
        // Beside the hips, which turn with the stroke; feet in the court's own metres
        const reach = lunge * ft.side > 0 ? lunge * scale : 0, hx = me.x + side * ft.side * cos + reach, hz = me.z + side * ft.side * sin - Math.abs(reach) * 0.2;
        if (ft.s >= 1) {
          const ex = ft.x - hx, ez = ft.z - hz, off = Math.hypot(ex, ez), late = v > 0.3 ? -(ex * me.vx + ez * me.vz) / v : 0;
          const o = across[i], free = o.s >= 1 || o.s > mix(0.95, 0.5, fast), mostBehind = o.s < 1 || off >= Math.hypot(o.x - me.x - side * o.side * cos, o.z - me.z - side * o.side * sin) * 0.98;
          if ((off > mix(0.1, 0.16, fast) * scale && (v < 0.3 || late > v * stance * 0.5 || late < -0.45) && free && mostBehind) || off > LEG * scale * 0.95) {
            ft.s = 0; ft.dur = swingS; ft.x0 = ft.x; ft.z0 = ft.z; ft.yaw0 = ft.yaw;
          }
        }
        if (ft.s < 1) {
          ft.s = Math.min(1, ft.s + dt / ft.dur);
          const left = (1 - ft.s) * ft.dur + stance * 0.5, k = smooth(ft.s, 0.04, 0.96);
          ft.x = mix(ft.x0, hx + me.vx * left, k);
          ft.z = mix(ft.z0, hz + me.vz * left, k);
          ft.yaw = mix(ft.yaw0, me.hips, k);
          ft.y = Math.sin(Math.PI * Math.min(1, ft.s * 1.02)) * (0.05 + 0.03 * v) * (1 + 0.5 * fast * Math.cos(Math.PI * ft.s));
          ft.pitch = Math.sin(Math.PI * 2 * ft.s) * (-0.25 - 0.55 * fast);
          if (ft.s >= 1) { ft.y = 0; ft.pitch = 0; }
        }
      });
    }

    function put(x, z) {
      for (const ft of feet) { ft.x = x + ft.side * (S.hipX + 0.06) * scale; ft.z = z; ft.s = 1; ft.y = 0; ft.yaw = 0; ft.pitch = 0; }
    }
    return { list: feet, put, step };
  }

  function createReach(THREE, body) {
    const { HEAD_Y, TIP_Y, RX } = window.SH_TENNIS_RACKET3D, { B } = window.SH_TENNIS_BODY;     // not at load: files come in name order
    const S = body.size, bones = body.material.uniforms.uBones.value, RISE = S.shoulderY - S.hipY;
    const V = () => new THREE.Vector3(), a = V(), b = V(), c = V(), d = V(), e = V(), f = V(), x = V(), y = V(), z = V(), elbow = V();
    const pelvis = V(), chest = V(), headAt = V();
    /** Two bones from p to t, bending towards pole; writes both and returns where they end. */
    function limb(up, low, p, t, l1, l2, pole, most) {
      a.subVectors(t, p);
      let len = a.length();
      const full = l1 + l2, k = Math.min(most, Math.max(1, len / (full * 0.999)));       // a little rubber, no gaps
      l1 *= k; l2 *= k;
      len = clamp(len, Math.abs(l1 - l2) + 0.02, (l1 + l2) * 0.999);
      a.normalize();
      const along = (l1 * l1 - l2 * l2 + len * len) / (2 * len), out = Math.sqrt(Math.max(0, l1 * l1 - along * along));
      b.copy(pole).addScaledVector(a, -pole.dot(a));
      if (b.lengthSq() < 1e-5) b.set(0.3, -0.2, 1);
      b.normalize();
      elbow.copy(p).addScaledVector(a, along).addScaledVector(b, out);
      c.copy(p).addScaledVector(a, len);
      bone(up, p, elbow, b, k);
      bone(low, elbow, c, b, k);
      return c;
    }
    const legs = new Set([B.thighR, B.shinR, B.thighL, B.shinL]);
    function bone(i, p, to, bend, k) {
      y.subVectors(p, to).normalize();
      z.copy(bend).multiplyScalar(legs.has(i) ? -1 : 1);     // an elbow bends to the back, a knee to the front
      z.addScaledVector(y, -z.dot(y)).normalize();
      bones[i].makeBasis(x.crossVectors(y, z), y, z).scale(d.set(1, k, 1)).setPosition(p);
    }

    /** Keeps the racket out of the body: every part of it that is inside pushes the hand away. */
    const SPOTS = [[0, 0], [0, 0.22], [0, HEAD_Y], [RX, HEAD_Y], [-RX, HEAD_Y], [0, HEAD_Y - 0.14], [0, TIP_Y]];
    function keepOut(at, q) {
      for (let round = 0; round < 5; round++) {
        let worst = 0;
        for (const [sx, sy] of SPOTS) {
          e.set(sx, sy, 0).applyQuaternion(q).add(at);
          // The trunk is an upright oval, the head a ball
          const up = e.y - pelvis.y, k = clamp(up / RISE, 0, 1);
          if (up > -0.3 && up < RISE + 0.12) {
            const px = e.x - mix(pelvis.x, chest.x, k), pz = e.z - mix(pelvis.z, chest.z, k), r = Math.hypot(px, pz) || 0.01;
            const room = Math.hypot(S.wide * px / r, S.deep * pz / r) + 0.05;
            if (room - r > worst) { worst = room - r; f.set(px / r, 0, pz / r); }
          }
          const hx = e.x - headAt.x, hy = e.y - headAt.y, hz = e.z - headAt.z, r = Math.hypot(hx, hy, hz) || 0.01, in1 = S.headR + 0.05 - r;
          if (in1 > worst) { worst = in1; f.set(hx / r, hy / r * 0.4, hz / r); }
        }
        if (worst < 0.004) return;
        // Pushed forward or outward: never through the body to the other side
        if (f.z > -0.2 && at.z < 0) f.z -= 0.6;
        at.addScaledVector(f.normalize(), worst * 1.05);
      }
    }

    /** The free hand goes round the body too. */
    function fend(p) {
      const px = p.x - chest.x, pz = p.z - chest.z, r = Math.hypot(px, pz) || 0.01, room = Math.hypot(S.wide * px / r, S.deep * pz / r) + 0.07;
      if (r < room && p.y < chest.y + 0.1) { p.x += px / r * (room - r); p.z += pz / r * (room - r); }
    }

    return { limb, keepOut, fend, trunk: { pelvis, chest, head: headAt } };
  }

  window.SH_TENNIS_LIMBS = { createFeet, createReach };
})();
