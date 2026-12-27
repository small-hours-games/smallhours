// Midnight Runner: where the camera is.
//   ready, count   it glides past the faces, round and up over the runners to behind them, and creeps closer until "Go!"
//   run            low and close behind; it swings along with the people in the race, sinks and widens with the speed
//   finish         down beside the runners while they run out, as if time went slower
//   podium         the best three, slowly from side to side
// Whoever holds a phone must see all five lanes and what comes: every effect here is small, soft and short.
// Nothing is made in update().
(function () {
  'use strict';
  // slow: at the start of the race; quick: at top speed
  const RUN = { y: 6.15, z: 9.6, fov: 57, quickY: -0.45, quickZ: -0.4, quickFov: 9, lookY: 0.9, lookZ: -23 };
  const MARK = { y: 5.0, z: 8.7, fov: 49, lookY: 1.5, lookZ: -14 };          // the last second before "Go!"
  const PODIUM = { x: 0.9, y: 3.3, z: 8.8, lookY: 3.1, fov: 46 };
  const CEILING = 8.3;          // nothing hangs lower than 9.5 m over the road
  const OPEN_S = 3.6;           // from the first picture; the shortest way to "Go!" takes 4.2 s
  // The opening: second, place, where it looks, fov. First the face of whoever holds a phone (x counts from there), then all of
  // them, then up and over. It looks down on them, for the city ends 14 m behind their backs: the upper edge must stay under that.
  const OPENING = [
    [0.0, 1.4, 3.8, -4.1, 0.0, 1.20, 0.2, 31],
    [0.7, 0.9, 4.2, -4.8, 0.0, 1.05, 0.1, 31],
    [1.55, 1.0, 6.6, -8.9, 0.0, 0.40, -1.0, 37],
    [2.45, 5.2, 7.9, -1.2, 0.5, 0.9, -1.2, 55],
    [2.95, 3.1, 7.3, 6.0, 0.3, 1.2, -7.0, 58],
    [3.6, 0.0, RUN.y, RUN.z, 0.0, RUN.lookY, RUN.lookZ, RUN.fov],
  ];

  function create(THREE, camera) {
    const base = new THREE.Vector3(0, RUN.y, RUN.z), look = new THREE.Vector3(0, RUN.lookY, RUN.lookZ), key = new Float32Array(7);
    const punch = [0, 0], dip = [0, 0], sway = [0, 0];                         // springs: value, speed
    let fov = RUN.fov, shake = 0, lead = 0, wasMid = 0, open = 0, opened = false, begun = false, side = 1, finaleAt = 0, podiumAt = 0, spread = 0;

    function spring(x, dt, stiff, damp) {
      for (let t = dt; t > 1e-6; t -= 0.012) { const h = t < 0.012 ? t : 0.012; x[1] += (-x[0] * stiff - x[1] * damp) * h; x[0] += x[1] * h; }
      return x[0];
    }
    /** A smooth way through the places of the opening (Catmull-Rom, for times that are not evenly spread). */
    function opening(t) {
      let i = 0;
      while (i < OPENING.length - 2 && t > OPENING[i + 1][0]) i++;
      const a = OPENING[i], b = OPENING[i + 1], p = OPENING[i ? i - 1 : 0], n = OPENING[i + 2] || b, d = b[0] - a[0], u = Math.min(1, (t - a[0]) / d), u2 = u * u, u3 = u2 * u;
      for (let k = 0; k < 7; k++) {
        const ma = i ? (b[k + 1] - p[k + 1]) / (b[0] - p[0]) * d : (b[k + 1] - a[k + 1]) * 0.8, mb = n === b ? 0 : (n[k + 1] - a[k + 1]) / (n[0] - a[0]) * d;
        key[k] = (2 * u3 - 3 * u2 + 1) * a[k + 1] + (u3 - 2 * u2 + u) * ma + (3 * u2 - 2 * u3) * b[k + 1] + (u3 - u2) * mb;
      }
    }

    return {
      CAMERA: RUN,
      on(what, r) {
        const mine = r && !r.isBot;
        if (what === 'go') punch[1] += 62;
        else if (what === 'finish') punch[1] -= 26;
        else if (!mine) return;
        else if (what === 'hit') { shake = 1; punch[1] -= 22; }
        else if (what === 'down') { shake = 1; dip[1] -= 2.2; }
        else if (what === 'word') punch[1] += 48;
        else if (what === 'power') punch[1] += 22;
        else if (what === 'smash') shake = Math.max(shake, 0.6);
        else if (what === 'shieldBreak' || what === 'stumble') shake = Math.max(shake, 0.7);
        else if (what === 'land') dip[1] -= 1.5;
        else if (what === 'slide') dip[1] -= 3.4;
        else if (what === 'bounce') dip[1] += 2.4;
      },
      /** fast 0..1: how close to top speed. sim.podium: the race is put away and the best three stand still. */
      update(dt, sim, fast) {
        const race = sim.race, phase = race.phase, all = sim.list;
        // People first; AI runners only when no person is on the road. Whoever is down is not followed.
        let n = 0, mid = 0, up = 0, rush = 0, back = 0;
        for (let pass = 0; pass < 2 && !n; pass++) {
          const list = pass ? all : sim.people;
          for (let i = 0; i < list.length; i++) {
            const r = list[i];
            if (!r.alive || r.down > 0) continue;
            n += 1; mid += r.x;
            // Up with whoever is on a roof or flies, and a little with a high leap
            up += r.floor * 0.42 + (r.jet > 0 ? r.y * 0.40 : Math.max(0, r.y - r.floor) * 0.10);
            if (r.power > 0) rush = 1;
          }
        }
        for (let i = 0; i < all.length; i++) {
          const r = all[i];
          if (!r.alive || r.down > 0) continue;
          if (r.backZ < 4) back = Math.max(back, r.backZ);
        }
        if (n) { mid /= n; up /= n; }
        spread += (Math.max(0, back - 0.7) * 0.75 - spread) * Math.min(1, dt * 2);          // several in one lane stand behind each other: room for the last one

        // Into a new lane: the look goes ahead, the camera follows, and the horizon tips a little
        const speed = dt > 0 ? Math.max(-14, Math.min(14, (mid - wasMid) / dt)) : 0;
        wasMid = mid;
        lead += (speed - lead) * Math.min(1, dt * 7);
        if (Math.abs(speed) > 4) sway[1] += speed * dt * 0.09;

        const few = 1 / Math.max(1, sim.people.length);
        let x = mid * (0.26 + 0.12 * few), y = RUN.y + fast * RUN.quickY + up, z = RUN.z + fast * RUN.quickZ + spread, lx = mid * (0.16 + 0.12 * few) + lead * 0.10, ly = RUN.lookY + up * 0.55, lz = RUN.lookZ;
        let want = RUN.fov + fast * RUN.quickFov + rush * 4, ease = Math.min(1, dt * 3.4), roll = 0;

        if (sim.podium) {
          podiumAt += dt;
          const a = Math.sin(podiumAt * 0.32) * 0.26 * Math.min(1, podiumAt / 3) * side;
          x = PODIUM.x * Math.cos(a) + Math.sin(a) * PODIUM.z; z = PODIUM.z * Math.cos(a); y = PODIUM.y;
          lx = 0; ly = PODIUM.lookY; lz = 0; want = PODIUM.fov; ease = Math.min(1, dt * 2.9);
        } else if (phase === 'finale' && sim.won) {
          if (!finaleAt) side = mid > 0.5 ? -1 : 1;
          finaleAt += dt;
          x = mid * 0.4 + side * (2.4 + finaleAt * 0.9); y = 2.5; z = 7.6 + spread; lx = mid * 0.8; ly = 1.75; lz = -3; want = 47; ease = Math.min(1, dt * 2.7);
          roll = -side * 0.03 * Math.min(1, finaleAt);
        } else if (phase === 'ready' || phase === 'count') {
          if (!begun) { begun = true; opened = race.distance > 1 || sim.clock > 1; }       // a race picked up again starts behind them
          if (!opened) {
            open += dt;
            opening(open);
            const near = 1 - Math.min(1, Math.max(0, open - 0.7) / 0.85), hero = mid * near * near * (3 - 2 * near);
            x = key[0] + hero; y = key[1]; z = key[2]; lx = key[3] + hero; ly = key[4]; lz = key[5]; want = key[6]; ease = 1;
            roll = Math.sin(Math.min(1, open / OPEN_S) * Math.PI) * 0.035;
            if (open >= OPEN_S) opened = true;
          } else if (phase === 'count' && race.count < 1.9) {
            x = mid * 0.2; y = MARK.y; z = MARK.z; ly = MARK.lookY; lz = MARK.lookZ; want = MARK.fov; ease = Math.min(1, dt * 2.0);
          }
        }

        base.x += (x - base.x) * ease; base.y += (y - base.y) * ease; base.z += (z - base.z) * ease;
        look.x += (lx - look.x) * ease; look.y += (ly - look.y) * ease; look.z += (lz - look.z) * ease;
        fov += (want - fov) * ease;
        shake = Math.max(0, shake - dt * 3.2);
        const k = shake * shake * 0.11, t = sim.clock, d = Math.max(-0.45, Math.min(0.4, spring(dip, dt, 70, 11))), p = Math.max(-5, Math.min(8, spring(punch, dt, 34, 8)));
        const tilt = Math.max(-0.035, Math.min(0.035, spring(sway, dt, 40, 9)));
        camera.position.set(base.x + Math.sin(t * 57) * k, Math.min(CEILING, base.y + d) + Math.sin(t * 49) * k, base.z);
        camera.lookAt(look);
        camera.rotateZ(roll - tilt);
        const f = fov + p;
        if (Math.abs(camera.fov - f) > 0.01) { camera.fov = f; camera.updateProjectionMatrix(); }
      },
    };
  }
  window.SH_RUNNER_VIEW = { create };
})();
