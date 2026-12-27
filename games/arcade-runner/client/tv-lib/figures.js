// Midnight Runner: the runners as people see them. The race (lib/race.js) says where a runner is and what
// happens to it; here that becomes a body that runs, jumps, reels and falls. Nothing here is read by the race.
//
//   const kinds = await SH_RUNNER_FIGURES.load(THREE, runners)     runners: [{ avatar, persona }], persona: a robot's name
//   const f = SH_RUNNER_FIGURES.create(THREE, runner, kind, rim)   f.group stands on the road, looks along -z
//   f.move(dt, m)     every frame; see move() below
//   f.jolt(how, side) something hits it: how hard 0..1, and which way it is thrown (-1 left, 1 right, 0 back)
//   f.fall(dt, t, x, y, soon)  knocked down or out of the race: head over heels towards the camera
//   f.rise()          back on its feet after a fall; the next move() puts it where the race says
//   f.flash(v)  f.win()  f.dispose()
//
// The characters are public/js/character-3d.js: the light mesh in the race, seen from behind and small, and the
// fine one for the winner, who fills half the picture. Without a character's file: the round figure from avatar-3d.js.
(function () {
  'use strict';

  const OLD_SIZE = 1.32;
  const TALL = 2.55, WIDE = 2.1;  // metres: as tall as the road's things ask for, and never wider than a lane
  const LEAP = 2.3;             // a jump this high above the road counts as the top of one, metres
  const HIPS = 0.95;            // it tumbles round its middle, not round its feet

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const who = o => o.persona || o.avatar;

  /** Fetch only: needs no THREE yet, so it can run while that loads. */
  function preload(list) { if (SH.character) for (const o of list) SH.character.load(null, who(o)); }

  function load(THREE, list) {
    return Promise.all(list.map(o => (SH.character ? SH.character.load(THREE, who(o)) : null)));
  }

  function oldBody(THREE, o, rim) {
    const rig = (o.persona && SH.aiRobotRig && SH.aiRobotRig(THREE, o.persona)) || SH.avatarRig(THREE, o.avatar, { smooth: true });
    return SH.toon.bake(THREE, rig, { material: SH.toon.material(THREE, { rim }) });
  }

  /** Seen from behind and above, small steps drown in the body: here everybody lifts the feet and swings the arms more. */
  function figure(kind, rim, far) {
    const c = kind.create({ rim, far }), usual = SH.characterMoves.USUAL, n = Object.assign({}, usual, c.moves);
    c.moves = Object.assign({}, c.moves, { lift: n.lift * 1.35, stride: n.stride * 1.12, arms: n.arms * 1.15, lean: n.lean * 0.7, bounce: n.bounce * 1.3 });
    return c;
  }
  const sizeOf = c => Math.min(clamp(TALL / c.size.height, 1.36, 1.52), WIDE / c.size.wide);

  function create(THREE, o, kind, rim) {
    const group = new THREE.Group(), turn = new THREE.Group();
    turn.rotation.y = Math.PI;             // characters face +z, the race goes toward -z
    group.add(turn);
    const fresh = !!kind && !kind.fallback;
    const old = fresh ? null : oldBody(THREE, o, rim);
    const far = fresh ? figure(kind, rim, true) : null, near = fresh ? figure(kind, rim, false) : null;
    turn.scale.setScalar(fresh ? sizeOf(far) : OLD_SIZE);
    turn.add(fresh ? far.group : old.group);
    if (near) { turn.add(near.group); near.group.visible = false; }

    // One pose for all frames: nothing is made while it runs.
    const pose = { dt: 0, side: 0, ahead: 0, rate: 1, mood: '', air: 0, crouch: 0, lookY: 0, bump: 0, bumpX: 0, bumpZ: 0, world: false };
    let body = far, air = 0, jolt = 0, joltX = 0, fallen = 0;

    return {
      group, fresh,

      jolt(how, side) { jolt = Math.max(jolt, how); joltX = side || 0; },
      flash(v) { if (fresh) body.flash(v); else old.material.uniforms.uFlash.value = v; },

      /**
       * m.x, y, z: where it stands; m.up: metres above what is under it; m.vx: speed to the side (race.js)
       * m.pace 0..1: standing to running; m.rate: speed of the steps; m.mood: 'ready' | 'win' | ''; m.jumping
       * m.front: it stands facing the camera, as the runners beside the winner do
       */
      move(dt, m) {
        const won = m.mood === 'win', front = won || !!m.front, aside = front ? 0 : m.vx;
        group.position.set(m.x, m.y, m.z);
        if (!fresh) {
          SH.toon.animate(old, { dt, side: 0, ahead: won ? 0 : 1, rate: m.rate, mood: won ? 'win' : '', air: m.jumping ? Math.min(1, m.up * 1.6) : 0 });
          group.rotation.set(0, 0, clamp(-aside * 0.3, -0.34, 0.34));
          const face = front ? 0 : Math.PI - clamp(aside * 0.5, -0.5, 0.5);
          turn.rotation.y += (face - turn.rotation.y) * Math.min(1, dt * (front ? 5 : 18));
          return;
        }
        // The road falls away under a runner who leaves a roof: into the air quickly, never in one frame.
        const high = m.jumping ? clamp(m.up / LEAP, 0, 1) : 0;
        air = high > air ? Math.min(high, air + dt * 7) : high;
        // Into the next lane: head and hips turn there, the body leans in, the feet follow.
        group.rotation.set(0, 0, clamp(-aside * 0.16, -0.2, 0.2));
        const face = front ? 0 : Math.PI - clamp(aside * 0.3, -0.34, 0.34);
        turn.rotation.y += (face - turn.rotation.y) * Math.min(1, dt * (front ? 5 : 16));
        pose.dt = dt;
        pose.side = clamp(-aside * 0.35, -0.6, 0.6);
        pose.ahead = m.pace;
        pose.crouch = -0.035 * m.pace;       // long legs
        pose.rate = m.rate;
        pose.air = air;
        pose.mood = m.mood;
        pose.lookY = clamp(-aside * 0.4, -0.7, 0.7);
        pose.world = won;                    // it turns round to the camera on its own feet
        pose.bump = jolt; pose.bumpX = -joltX; pose.bumpZ = joltX ? 0 : -1;
        jolt = 0;
        body.animate(pose);
      },

      /** Knocked down, or out of the race: head over heels, and gone behind the camera. t: seconds since;
       *  soon: the camera is already on its way to the winner and must not meet it. */
      fall(dt, t, x, y, soon) {
        const gone = t > (soon ? 0.45 : 0.9);
        group.visible = !gone;
        if (gone) return;
        const mid = fresh ? HIPS : 0;
        turn.position.y = -mid;
        group.position.set(x, Math.max(0, y) + mid + Math.sin(Math.min(1, t / 0.5) * Math.PI) * 1.1, t * t * 13);
        group.rotation.set(t * 8, 0, 0);
        if (fresh) {
          pose.dt = dt; pose.side = 0; pose.ahead = 0; pose.crouch = 0; pose.mood = ''; pose.lookY = 0; pose.world = false;
          pose.air = Math.min(0.8, t * 6);
          pose.bump = fallen ? 0 : 1; pose.bumpX = 0; pose.bumpZ = -1;
          fallen = 1;
          body.animate(pose);
        }
      },

      /** Back on its feet: everything fall() turned and moved is put back, and it can be seen again. */
      rise() {
        turn.position.y = 0;
        group.rotation.set(0, 0, 0);
        group.visible = true;
        fallen = 0;
        air = 0;
      },

      /** The camera comes close: from now on the fine mesh, already in the middle of the same step. */
      win() {
        if (!fresh || body === near) return;
        near.animate(pose);
        near.life.phase = far.life.phase;
        pose.dt = 1 / 30; pose.bump = 0;
        for (let i = 0; i < 12; i++) near.animate(pose);
        far.group.visible = false;
        near.group.visible = true;
        near.flash(0);
        body = near;
      },

      /** All meshes at once, for the frame that takes them to the graphics chip before the race. */
      showAll(on) { if (near && body === far) near.group.visible = on; },
      dispose() { if (fresh) { far.dispose(); near.dispose(); } },
    };
  }

  window.SH_RUNNER_FIGURES = { preload, load, create };
})();
