// After Hours Runner — the race itself: lanes, jumps, pickups, lives, camera and winner.
// The road, the city and the signs are in lib/world.js.
(function () {
  'use strict';

  const LANE_W = 2.2;
  const LANES = [-2, -1, 0, 1, 2];
  const WORD = ['H', 'O', 'U', 'R', 'S'];
  const RUNNER_SIZE = 1.32;
  const CAMERA = { y: 5.3, z: 8.4, fov: 58, lookY: 1.5, lookZ: -22 };

  let sim = null;
  let lastMsg = null;
  let rafId = null;
  let threeApp = null;
  let resizeHandler = null;

  function avatarFor(id, msg) {
    if (String(id).startsWith('bot_')) {
      return (typeof SH !== 'undefined' && SH.aiPersona && (SH.aiPersona(id) || {}).avatar) || '\u{1F916}';
    }
    return (state.playerAvatars || msg?.playerAvatars || {})[id] || '\u{26A1}';
  }

  function nameFor(id, msg) {
    if (String(id).startsWith('bot_')) {
      return (typeof SH !== 'undefined' && SH.aiPersona && (SH.aiPersona(id) || {}).name) || 'Cyber Bot';
    }
    return (state.playerNames || msg?.playerNames || {})[id] || 'Runner';
  }

  const link = SH.tvLink({
    label: 'runner-input',
    onMessage(id, d) { if (d.cmd && link.accept(id, d.iid)) handleRunnerCmd(id, d.cmd); },
  });

  function sendToPhone(playerId, payload) {
    return link.send(playerId, payload);
  }

  function handleRunnerCmd(playerId, cmd) {
    if (!sim || sim.finished) return;
    const r = sim.runners[playerId];
    if (!r || !r.alive) return;
    if (cmd === 'left') {
      if (r.lane > -2) { r.lane -= 1; window.SH_RUNNER_AUDIO?.lane(); }
    } else if (cmd === 'right') {
      if (r.lane < 2) { r.lane += 1; window.SH_RUNNER_AUDIO?.lane(); }
    } else if (cmd === 'jump') {
      if (!r.jumping) {
        r.jumping = true;
        r.vy = 11.2;
        window.SH_RUNNER_AUDIO?.jump();
      }
    }
  }

  // The runner is the avatar the player picked, seen from behind: tails, wings, ears and spikes
  // are what tell the runners apart. AI runners are their own show robot, as in Tennis.
  function buildRunner(THREE, scene, id, msg) {
    const avatar = avatarFor(id, msg);
    const persona = String(id).startsWith('bot_') ? nameFor(id, msg) : null;
    const rig = (persona && SH.aiRobotRig && SH.aiRobotRig(THREE, persona)) || SH.avatarRig(THREE, avatar, { smooth: true });
    const color = SH.avatarMeta(avatar).rim;
    const body = SH.toon.bake(THREE, rig, { material: SH.toon.material(THREE, { rim: color }) });
    const group = new THREE.Group();
    const turn = new THREE.Group();
    turn.rotation.y = Math.PI; // rigs face +z, the race goes toward -z
    turn.scale.setScalar(RUNNER_SIZE);
    turn.add(body.group);
    group.add(turn);
    const mark = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 3.2).rotateX(-Math.PI / 2), SH.toon.groundMark(THREE, color));
    mark.position.y = 0.05;
    mark.scale.set(0.8, 1, 0.8);
    mark.renderOrder = 5.5;
    const badge = threeApp.world.createBadge();
    scene.add(group, mark, badge.group);
    return { group, turn, body, mark, badge, color };
  }

  function spawnRunnerSparks(x, y, z, colorHex) {
    threeApp?.sparks.burst({ x, y, z }, colorHex, 12, 8, 5, 12);
  }

  function initThreeScene(THREE, container, msg) {
    const S = SH.stage3d;
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(CAMERA.fov, 16 / 9, 0.5, 260);
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    container.innerHTML = '';
    container.appendChild(renderer.domElement);
    const governor = S.createFrameGovernor(pixels => S.fit(renderer, camera, container, pixels));
    S.fit(renderer, camera, container, governor.pixels());
    // For the few plain materials; road, city and runners bring their own light.
    scene.add(new THREE.HemisphereLight(0xdbeafe, 0x3b3480, 2.2));

    const world = window.SH_RUNNER_WORLD.createRunnerWorld(THREE, { scene, renderer, laneW: LANE_W });
    threeApp = {
      THREE, scene, camera, renderer, world, governor, lastDrawnAt: 0, shake: 0,
      base: new THREE.Vector3(0, CAMERA.y, CAMERA.z), look: new THREE.Vector3(0, CAMERA.lookY, CAMERA.lookZ),
      sparks: S.createSparkPool(THREE, scene, 48, new THREE.OctahedronGeometry(0.11, 0), { glow: true }),
    };

    // Build Runners
    const players = msg.players || [];
    const startLanes = players.length === 1 ? [0] : players.length === 2 ? [-1, 1] : players.length === 3 ? [-2, 0, 2] : [-2, -1, 1, 2];
    const runners = {};
    players.forEach((id, idx) => {
      const rig = buildRunner(THREE, scene, id, msg);
      const lane = startLanes[idx % startLanes.length];
      rig.group.position.set(lane * LANE_W, 0, 0);
      scene.add(rig.group);
      runners[id] = {
        id,
        isBot: String(id).startsWith('bot_'),
        rig,
        lane,
        x: lane * LANE_W,
        y: 0,
        vy: 0,
        jumping: false,
        lives: 3,
        gems: 0,
        letters: 0,
        score: 0,
        alive: true,
        invuln: 0,
        fall: 0,
        sideX: 0,
        backZ: 0,
        stack: 0,
        vx: 0,
        flash: 0,
      };
    });

    sim = {
      speed: 21,
      distance: 0,
      spawnZ: -28,
      nextLetterIdx: 0,
      items: [],
      runners,
      elimOrder: [],
      finished: msg.phase === 'finished',
      hudTimer: 0,
      dz: 0,
    };
    updateSigns();
    // Compile every shader now: the first gem must not make the race stutter.
    renderer.compile(scene, camera);

    resizeHandler = () => {
      if (threeApp) S.fit(threeApp.renderer, threeApp.camera, container, threeApp.governor.pixels());
    };
    window.addEventListener('resize', resizeHandler);
  }

  function spawnRow(z) {
    if (!threeApp || !sim) return;

    // Pick 1–3 lanes for barriers, leaving at least 2 lanes clear
    const shuffled = [...LANES].sort(() => Math.random() - 0.5);
    const barrierCount = Math.min(3, 1 + Math.floor(sim.distance / 450));
    const blocked = new Set(shuffled.slice(0, barrierCount));

    for (const lane of blocked) {
      const mesh = threeApp.world.take('barrier');
      mesh.position.set(lane * LANE_W, 0, z);
      sim.items.push({ type: 'barrier', lane, z, mesh, active: true });
    }

    // Spawn a gem or H-O-U-R-S letter in an open lane
    const open = LANES.filter(l => !blocked.has(l));
    if (open.length) {
      const lane = open[Math.floor(Math.random() * open.length)];
      if (Math.random() < 0.24) {
        const idx = sim.nextLetterIdx % WORD.length;
        sim.nextLetterIdx += 1;
        const mesh = threeApp.world.take('letter', idx);
        mesh.position.set(lane * LANE_W, 1.25, z);
        sim.items.push({ type: 'letter', letterIdx: idx, lane, z, mesh, active: true });
      } else {
        const mesh = threeApp.world.take('gem');
        mesh.position.set(lane * LANE_W, 1.0, z);
        sim.items.push({ type: 'gem', lane, z, mesh, active: true });
      }
    }
  }

  const RESULT_RETRY_S = 1.5;

  function finishRace() {
    if (!sim || sim.finished || !lastMsg) return;
    sim.finished = true;
    const scores = {};
    const stats = {};
    for (const r of Object.values(sim.runners)) {
      scores[r.id] = Math.round(r.score);
      stats[r.id] = { lives: r.lives, gems: r.gems, letters: r.letters, alive: r.alive };
    }
    const ranked = Object.values(sim.runners).sort((a, b) => {
      if (a.alive !== b.alive) return a.alive ? -1 : 1;
      return b.score - a.score;
    });
    const winnerId = ranked[0]?.id || null;
    sim.result = { winnerId, scores, stats };
    sim.resultTries = 0;
    sendResult();
  }

  /** The result reaches the server through a phone, which may be asleep: try them in turn until it is in. */
  function sendResult() {
    const people = (lastMsg?.players || []).filter(id => !String(id).startsWith('bot_'));
    sim.resultTimer = RESULT_RETRY_S;
    if (!people.length) return;
    send({
      type: 'RTC_SIGNAL',
      toPlayerId: people[sim.resultTries++ % people.length],
      signal: { rnEnd: sim.result },
    });
  }

  /** Over with one runner left, or when every person is out: AI runners alone could go on for ever. */
  function raceOver(runners) {
    const alive = runners.filter(r => r.alive);
    const people = runners.filter(r => !r.isBot);
    if (people.length && !people.some(r => r.alive)) return true;
    return alive.length === 0 || (runners.length > 1 && alive.length === 1);
  }

  function stepSimulation(dt) {
    if (!sim || !threeApp) return;

    if (!sim.finished) {
      sim.speed = Math.min(38, 21 + sim.distance * 0.008);
      const dz = sim.speed * dt;
      sim.distance += dz;

      sim.dz = dz;

      // Spawn rows ahead
      while (sim.spawnZ > -95) {
        spawnRow(sim.spawnZ);
        sim.spawnZ -= 16;
      }
      sim.spawnZ += dz;

      // Move items toward players
      for (let i = sim.items.length - 1; i >= 0; i--) {
        const it = sim.items[i];
        it.z += dz;
        it.mesh.position.z = it.z;
        if (it.type === 'gem' || it.type === 'letter') it.mesh.rotation.y += dt * 2.6;
        if (it.z > 10 || !it.active) {
          threeApp.world.give(it.type, it.mesh);
          sim.items.splice(i, 1);
        }
      }

      // Update runners
      const allRunners = Object.values(sim.runners);
      for (const r of allRunners) {
        if (!r.alive) {
          continue;
        }
        r.score += dz * 2.2;
        if (r.invuln > 0) r.invuln = Math.max(0, r.invuln - dt);

        // AI steering
        if (r.isBot) {
          const hazard = sim.items.find(it => it.active && it.type === 'barrier' && it.lane === r.lane && it.z > -14 && it.z < -1.5);
          if (hazard) {
            const safe = LANES.filter(l => Math.abs(l - r.lane) === 1 && !sim.items.some(it => it.active && it.type === 'barrier' && it.lane === l && it.z > -15 && it.z < 1));
            if (safe.length) r.lane = safe[Math.floor(Math.random() * safe.length)];
            else if (!r.jumping) { r.jumping = true; r.vy = 11.2; }
          }
        }

        // Smooth lane X + jump Y
        const targetX = r.lane * LANE_W;
        const dx = targetX - r.x;
        const step = dx * Math.min(1, dt * 24);
        r.x += step;
        r.vx += (step / Math.max(dt, 0.001) / 14 - r.vx) * Math.min(1, dt * 16);
        if (r.jumping) {
          r.y += r.vy * dt;
          r.vy -= 29 * dt;
          if (r.y <= 0) { r.y = 0; r.vy = 0; r.jumping = false; }
        }

        // Collisions near z = 0
        for (const it of sim.items) {
          if (!it.active || Math.abs(it.z) > 1.05) continue;
          if (Math.abs(it.lane * LANE_W - r.x) > 0.95) continue;

          if (it.type === 'barrier') {
            if (r.y < 1.1 && r.invuln <= 0) {
              it.active = false;
              r.lives -= 1;
              r.invuln = 1.4;
              r.flash = 1;
              if (!r.isBot) threeApp.shake = 1;
              spawnRunnerSparks(r.x, r.y + 0.9, 0, 0xfb7185);
              window.SH_RUNNER_AUDIO?.hit();
              sendToPhone(r.id, { type: 'haptic', kind: 'hit' });
              if (r.lives <= 0) {
                r.alive = false;
                sim.elimOrder.push(r.id);
                threeApp.world.call(`${nameFor(r.id, lastMsg)} is out`, '#fb7185');
              }
            }
          } else if (it.type === 'gem') {
            it.active = false;
            r.gems += 1;
            r.score += 100;
            spawnRunnerSparks(r.x, r.y + 1.0, 0, 0x38bdf8);
            window.SH_RUNNER_AUDIO?.gem();
            sendToPhone(r.id, { type: 'haptic', kind: 'gem' });
          } else if (it.type === 'letter') {
            it.active = false;
            r.score += 250;
            spawnRunnerSparks(r.x, r.y + 1.1, 0, 0xfacc15);
            if (r.letters < WORD.length) r.letters += 1;
            if (r.letters >= WORD.length) {
              r.score += 1000;
              r.lives = Math.min(3, r.lives + 1);
              r.letters = 0;
              threeApp.world.call(`${nameFor(r.id, lastMsg)} spells HOURS! +1000`, '#facc15');
              window.SH_RUNNER_AUDIO?.wordComplete();
            } else {
              window.SH_RUNNER_AUDIO?.letter();
            }
            sendToPhone(r.id, { type: 'haptic', kind: 'letter' });
          }
        }
      }

      if (raceOver(allRunners)) finishRace();
    } else if (sim.result && !sim.won && (sim.resultTimer -= dt) <= 0) {
      sendResult();
    }

    if (sim.finished) sim.dz = Math.max(0, sim.dz - dt * 0.35 * Math.max(0.2, sim.dz)) * (sim.won ? Math.max(0, 1 - dt * 3) : 1);
    threeApp.sparks.update(dt);
    threeApp.world.update(dt, sim.dz, Math.max(0, Math.min(1, (sim.speed - 21) / 17)) * (sim.won ? 0 : 1) + (sim.won ? 0 : 0.25));
    spreadInLanes(dt);
    for (const r of Object.values(sim.runners)) animateRunner(r, dt);
    moveCamera(dt);

    sim.hudTimer += dt;
    if (sim.hudTimer >= 0.12) {
      sim.hudTimer = 0;
      updateSigns();
      for (const r of Object.values(sim.runners)) {
        if (!r.isBot) {
          sendToPhone(r.id, {
            type: 'hud',
            lives: r.lives,
            gems: r.gems,
            letters: r.letters,
            score: Math.round(r.score),
            alive: r.alive,
          });
        }
      }
    }

    const now = performance.now();
    threeApp.renderer.render(threeApp.scene, threeApp.camera);
    threeApp.governor.tick(now - threeApp.lastDrawnAt);
    threeApp.lastDrawnAt = now;
  }

  /** Runners may share a lane. Only the picture spreads them out; collisions still use the lane. */
  function spreadInLanes(dt) {
    const all = Object.values(sim.runners).filter(r => r.alive);
    for (const r of all) {
      const mates = all.filter(o => o.lane === r.lane), i = mates.indexOf(r), n = mates.length;
      const ease = Math.min(1, dt * 9);
      r.sideX += ((i - (n - 1) / 2) * (n > 2 ? 0.62 : 0.95) - r.sideX) * ease;
      r.backZ += (i * 1.0 - r.backZ) * ease;
      r.stack += (i * 0.62 - r.stack) * ease;
    }
  }

  function animateRunner(r, dt) {
    const rig = r.rig;
    const won = sim.won === r.id;
    r.flash = Math.max(0, r.flash - dt * 4);
    rig.body.material.uniforms.uFlash.value = r.flash * 0.7;
    if (!r.alive && !won) {
      // Tumbles and falls behind the race.
      r.fall += dt;
      const gone = r.fall > 0.9;
      rig.group.visible = !gone;
      rig.mark.visible = rig.badge.group.visible = false;
      if (gone) return;
      rig.group.position.set(r.x, Math.max(0, r.y) + Math.sin(Math.min(1, r.fall / 0.5) * Math.PI) * 1.1, r.fall * r.fall * 13);
      rig.group.rotation.set(r.fall * 8, 0, 0);
      return;
    }
    const over = !!sim.won;
    rig.group.visible = (!over || won) && (r.invuln <= 0 || over || Math.floor(r.invuln * 14) % 2 === 0);
    rig.mark.visible = !over || won;
    rig.badge.group.visible = !over;
    const pace = over ? 0 : 1;
    SH.toon.animate(rig.body, {
      dt, side: 0, ahead: pace, rate: 0.75 + sim.speed * 0.022, mood: won ? 'win' : '',
      air: r.jumping && !over ? Math.min(1, r.y * 1.6) : 0,
    });
    const px = won ? r.x : r.x + r.sideX, pz = won ? 0 : r.backZ;
    rig.group.position.set(px, won ? 0 : r.y, pz);
    rig.group.rotation.set(0, 0, won ? 0 : Math.max(-0.34, Math.min(0.34, -r.vx * 0.3)));
    // Turns into the lane change; the winner turns to the camera.
    const face = won ? 0 : Math.PI - Math.max(-0.5, Math.min(0.5, r.vx * 0.5));
    rig.turn.rotation.y += (face - rig.turn.rotation.y) * Math.min(1, dt * (won ? 5 : 18));
    rig.mark.position.x = px;
    rig.mark.position.z = pz;
    rig.mark.material.uniforms.uLift.value = r.y;
    rig.badge.group.position.set(px, r.y + 2.95 + r.stack, pz + 0.2);
    rig.badge.set(r.lives, r.gems, r.letters);
  }

  /** Behind the runners, drifting with the people in the race; wider at speed; round to the winner. */
  function moveCamera(dt) {
    const cam = threeApp.camera, base = threeApp.base, look = threeApp.look;
    const alive = Object.values(sim.runners).filter(r => r.alive);
    const people = alive.filter(r => !r.isBot);
    const group = people.length ? people : alive;
    const mid = group.length ? group.reduce((a, r) => a + r.x, 0) / group.length : 0;
    let x = mid * 0.3, y = CAMERA.y, z = CAMERA.z, lx = mid * 0.18, ly = CAMERA.lookY, lz = CAMERA.lookZ;
    let fov = CAMERA.fov + Math.max(0, Math.min(1, (sim.speed - 21) / 17)) * 9;
    let ease = Math.min(1, dt * 3.2);
    const best = sim.won && sim.runners[sim.won];
    if (best) {
      x = best.x + 1.5; y = 2.5; z = 6.6;
      lx = best.x; ly = 2.15; lz = 0;
      fov = 46;
      ease = Math.min(1, dt * 2.8);
    }
    base.x += (x - base.x) * ease; base.y += (y - base.y) * ease; base.z += (z - base.z) * ease;
    look.x += (lx - look.x) * ease; look.y += (ly - look.y) * ease; look.z += (lz - look.z) * ease;
    threeApp.shake = Math.max(0, threeApp.shake - dt * 3);
    const k = threeApp.shake * threeApp.shake * 0.16, t = performance.now() / 1000;
    cam.position.set(base.x + Math.sin(t * 61) * k, base.y + Math.sin(t * 53) * k, base.z);
    cam.lookAt(look);
    if (Math.abs(cam.fov - fov) > 0.01) {
      cam.fov += (fov - cam.fov) * ease;
      cam.updateProjectionMatrix();
    }
  }

  /** The sign over the horizon: names are repainted only when the order or the field changes. */
  function updateSigns() {
    if (!sim || !threeApp || sim.won) return;
    const world = threeApp.world;
    const all = Object.values(sim.runners);
    const lead = all.reduce((a, r) => (r.alive && (!a || r.score > a.score) ? r : a), null);
    world.setPlayers(all.map(r => ({
      id: r.id,
      name: nameFor(r.id, lastMsg),
      face: SH.avatarDataUrl ? SH.avatarDataUrl(avatarFor(r.id, lastMsg)) : null,
      color: r.rig.color,
      out: !r.alive,
      lead: all.length > 1 && r === lead,
    })));
    all.forEach((r, i) => world.setScore(i, Math.round(r.score)));
    world.setSpeed(Math.round(sim.speed * 4), Math.round(sim.distance));
  }

  function startLoop() {
    if (rafId !== null) return;
    let lastT = performance.now();
    const tick = now => {
      const dt = Math.min(0.05, (now - lastT) / 1000);
      lastT = now;
      stepSimulation(dt);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
  }

  function renderRunnerTv(msg) {
    lastMsg = msg;
    const content = document.getElementById('gameContent');
    if (!content) return;

    if (!content.querySelector('.rn-tv')) {
      content.innerHTML = '<div class="rn-tv"><div id="rnStage" class="rn-stage"></div></div>';

      const stage = document.getElementById('rnStage');
      const loadThree = (typeof SH !== 'undefined' && SH.loadThree)
        ? SH.loadThree
        : () => (window.THREE ? Promise.resolve(window.THREE) : import('/vendor/three/three.module.min.js').then(m => (window.THREE = m)));
      loadThree().then(THREE => {
        if (!document.getElementById('rnStage')) return;
        initThreeScene(THREE, stage, msg);
        startLoop();
        (msg.players || []).forEach(link.connect);
      }).catch(err => {
        if (stage) stage.innerHTML = `<div style="padding:24px;color:#fda4af;font-weight:700">Failed to load 3D track: ${escapeHtml(err?.message || String(err))}</div>`;
      });
    }

    if (sim && msg.phase === 'finished' && msg.winner && !sim.won) celebrate(msg.winner);
  }

  function celebrate(winnerId) {
    const best = sim.runners[winnerId];
    sim.finished = true;
    if (!best) return;
    sim.won = winnerId;
    best.y = 0;
    best.flash = 0;
    for (const it of sim.items) threeApp.world.give(it.type, it.mesh);
    sim.items = [];
    threeApp.world.champion(nameFor(winnerId, lastMsg), best.x);
    for (const c of [0xfacc15, 0x38bdf8, 0xfb7185]) spawnRunnerSparks(best.x, 2, 0, c);
  }

  function cleanupRunner() {
    if (rafId !== null) { cancelAnimationFrame(rafId); rafId = null; }
    if (resizeHandler) { window.removeEventListener('resize', resizeHandler); resizeHandler = null; }
    link.close();
    SH.stage3d.dispose(threeApp);
    threeApp?.world.dispose();
    threeApp = null;
    sim = null;
    lastMsg = null;
  }

  SH.runnerRaceOver = raceOver;

  SH.registerGame('runner', {
    render: renderRunnerTv,
    onLeave: cleanupRunner,
    onMute(muted) { window.SH_RUNNER_AUDIO?.setMuted(muted); },
    onRtcSignal(msg) {
      const fromId = msg.fromPlayerId;
      const sig = msg.signal;
      if (!fromId || !sig) return;
      if (sig.rnCmd) { if (link.accept(fromId, sig.iid)) handleRunnerCmd(fromId, sig.rnCmd); return; }
      link.signal(fromId, sig);
    },
    immersive: true,
    alwaysScoreboard: true,
    scoreboard(msg, { names }) {
      const scores = msg.scores || {};
      const out = id => msg.stats?.[id]?.alive === false;
      const ids = (msg.players || Object.keys(scores)).slice().sort((a, b) => (out(a) - out(b)) || ((scores[b] || 0) - (scores[a] || 0)));
      const entries = ids.map((id, i) => ({
        id,
        name: names[id] || nameFor(id, msg),
        valueText: `${scores[id] || 0} p`,
        rank: i + 1,
        isOut: out(id),
      }));
      return { entries, roundLabel: 'Night Race' };
    },
  });
})();
