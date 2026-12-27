// Midnight Runner: where the camera is.
//   ready          low in front of all runners, who have turned round to it; the street and the start gate behind them
//   count          they turn to the road, and it rises straight up to where the race is seen from. It is there by "2"
//                  (it always looks along the road: the city is only built to be seen that way)
//   run            low and close behind; it swings along with the people in the race, sinks and widens with the speed
//   finish         down beside the runners while they run out, as if time went slower
//   podium         the runners on their steps, slowly from side to side
// Whoever holds a phone must see all five lanes and what comes: every effect here is small, soft and short.
// Nothing is made in update().
(function () {
  'use strict';
  // slow: at the start of the race; quick: at top speed
  const RUN = { y: 6.15, z: 9.6, fov: 57, quickY: -0.45, quickZ: -0.4, quickFov: 9, lookY: 0.9, lookZ: -23 };
  const MARK = { y: 5.0, z: 8.7, fov: 49, lookY: 1.5, lookZ: -14 };          // the last second before "Go!"
  const PODIUM = { x: 0.9, y: 3.0, z: 10.6, lookX: 0, lookY: 3.0, fov: 46 };
  const PODIUM4 = { ...PODIUM, x: 1.5, z: 11.6, lookX: 0.8, lookY: 3.2 };           // a fourth stands beside the steps
  const CEILING = 8.3;          // nothing hangs lower than 9.5 m over the road
  // Before the start: how far from the runners at least, and how much of the road's width each side of them needs
  const WAIT = { y: 1.75, z: 7.8, fov: 38, lookY: 1.9, lookZ: -14, side: 1.75, nearer: 1.5 };
  const RISE_S = 1.05;          // from the faces to behind the runners

  function create(THREE, camera) {
    const base = new THREE.Vector3(0, RUN.y, RUN.z), look = new THREE.Vector3(0, RUN.lookY, RUN.lookZ);
    const punch = [0, 0], dip = [0, 0], sway = [0, 0];                         // springs: value, speed
    let fov = RUN.fov, shake = 0, lead = 0, wasMid = 0, waited = 0, rise = 0, begun = false, resumed = false, wx = 0, wz = 0, side = 1, finaleAt = 0, podiumAt = 0, spread = 0;

    function spring(x, dt, stiff, damp) {
      for (let t = dt; t > 1e-6; t -= 0.012) { const h = t < 0.012 ? t : 0.012; x[1] += (-x[0] * stiff - x[1] * damp) * h; x[0] += x[1] * h; }
      return x[0];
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
          const P = sim.standing > 3 ? PODIUM4 : PODIUM;
          x = P.x * Math.cos(a) + Math.sin(a) * P.z; z = P.z * Math.cos(a); y = P.y;
          lx = P.lookX; ly = P.lookY; lz = 0; want = P.fov; ease = Math.min(1, dt * 2.9);
        } else if (phase === 'finale' && sim.won) {
          if (!finaleAt) side = mid > 0.5 ? -1 : 1;
          finaleAt += dt;
          x = mid * 0.4 + side * (2.4 + finaleAt * 0.9); y = 2.5; z = 7.6 + spread; lx = mid * 0.8; ly = 1.75; lz = -3; want = 47; ease = Math.min(1, dt * 2.7);
          roll = -side * 0.03 * Math.min(1, finaleAt);
        } else if (phase === 'ready' || phase === 'count') {
          if (!begun) { begun = true; resumed = race.distance > 1 || sim.clock > 1; }       // a race picked up again starts behind them
          if (!resumed) {
            if (phase === 'ready') {
              // Everybody is in the picture, from the first moment and as long as it lasts, whichever lanes they stand in
              let lo = 9, hi = -9;
              for (let i = 0; i < all.length; i++) if (all[i].alive) { lo = Math.min(lo, all[i].x); hi = Math.max(hi, all[i].x); }
              if (lo > hi) lo = hi = 0;
              const half = Math.tan(WAIT.fov * Math.PI / 360) * camera.aspect, far = Math.max(WAIT.z, ((hi - lo) / 2 + WAIT.side) / half + 0.6), k = waited ? Math.min(1, dt * 4) : 1;
              wx += ((lo + hi) / 2 - wx) * k; wz += (far - wz) * k;
              waited += dt;
            } else rise += dt;
            const near = Math.exp(-waited * 0.9) * WAIT.nearer, drift = Math.sin(waited * 0.35) * 0.55, u = Math.min(1, rise / RISE_S), k = u * u * (3 - 2 * u);
            // It starts a little further away and glides in; then it goes slowly from side to side
            const X = wx + drift, Z = wz + near;
            x = X + (mid * 0.2 - X) * k; y = WAIT.y + (MARK.y - WAIT.y) * k; z = Z + (MARK.z - Z) * k;
            lx = wx + drift * 0.3; lx += (mid * 0.14 - lx) * k; ly = WAIT.lookY + (MARK.lookY - WAIT.lookY) * k; lz = WAIT.lookZ; want = WAIT.fov + (MARK.fov - WAIT.fov) * k; ease = 1;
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
