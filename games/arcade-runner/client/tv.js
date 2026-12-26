// After Hours Runner on the TV: the runners, the camera, the calls and the way to the phones.
// The race itself (road, obstacles, lives, AI) is in lib/race.js; the road and city in lib/world.js;
// the runners' bodies and how they move in tv-lib/figures.js.
(function () {
  'use strict';

  const { createRace, tick, command, zOf, LANE_W } = window.SH_RUNNER_RACE;
  const CAMERA = { y: 7.1, z: 10.6, fov: 58, lookY: 1.5, lookZ: -24 };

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
    if (sim && !sim.finished) command(sim.race, playerId, cmd);
  }

  /** Something short every phone must hear, also one without a direct line. */
  function tellPhones(payload) {
    for (const r of Object.values(sim.runners)) {
      if (!r.isBot && !sendToPhone(r.id, payload)) send({ type: 'RTC_SIGNAL', toPlayerId: r.id, signal: { rnTv: payload } });
    }
  }

  // The runner is the avatar the player picked, seen from behind: tails, wings, ears and spikes
  // are what tell the runners apart. AI runners are their own show robot, as in Tennis.
  const castOf = msg => (msg.players || []).map(id => ({
    avatar: avatarFor(id, msg),
    persona: String(id).startsWith('bot_') ? nameFor(id, msg) : null,
  }));

  function buildRunner(THREE, scene, who, kind) {
    const color = SH.avatarMeta(who.avatar).rim;
    const body = window.SH_RUNNER_FIGURES.create(THREE, who, kind, color);
    const mark = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 3.2).rotateX(-Math.PI / 2), SH.toon.groundMark(THREE, color));
    mark.position.y = 0.05;
    mark.scale.set(0.8, 1, 0.8);
    mark.renderOrder = 5.5;
    const badge = threeApp.world.createBadge();
    scene.add(body.group, mark, badge.group);
    return { body, mark, badge, color, at: { x: 0, y: 0, z: 0, up: 0, vx: 0, pace: 0, rate: 1, mood: '', jumping: false } };
  }

  function spawnRunnerSparks(x, y, z, colorHex) {
    threeApp?.sparks.burst({ x, y, z }, colorHex, 12, 8, 5, 12);
  }

  function initThreeScene(THREE, container, msg, cast, kinds) {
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
    const race = createRace(players, { on: onRace });
    players.forEach((id, i) => {
      const r = race.runners[id];
      Object.assign(r, { rig: buildRunner(THREE, scene, cast[i], kinds[i]), fall: 0, sideX: 0, backZ: 0, stack: 0 });
      r.rig.body.group.position.set(r.x, 0, 0);
    });
    sim = { race, runners: race.runners, finished: msg.phase === 'finished', hudTimer: 0, dz: 0, lastDz: 1 };
    if (!sim.finished) world.call('Jump when you are ready!', '#38bdf8', 60);
    updateSigns();
    // Compile every shader now: the first gem must not make the race stutter.
    // And one picture with the winner's fine meshes in it: they are on the chip before they are needed.
    const bodies = Object.values(race.runners).map(r => r.rig.body);
    bodies.forEach(b => b.showAll(true));
    renderer.compile(scene, camera);
    renderer.render(scene, camera);
    bodies.forEach(b => b.showAll(false));

    resizeHandler = () => {
      if (threeApp) S.fit(threeApp.renderer, threeApp.camera, container, threeApp.governor.pixels());
    };
    window.addEventListener('resize', resizeHandler);
  }

  /** What happens in the race, seen and heard. */
  function onRace(what, r, it) {
    if (!threeApp) return;
    const audio = window.SH_RUNNER_AUDIO, world = threeApp.world;
    const buzz = kind => sendToPhone(r.id, { type: 'haptic', kind });
    switch (what) {
      case 'spawn':
        it.mesh = world.take(it.type, it.idx);
        it.mesh.rotation.set(0, 0, 0);
        placeItem(it);
        break;
      case 'gone': world.give(it.type, it.mesh); break;
      case 'ready':
        audio?.ready();
        spawnRunnerSparks(r.x, 2, 0, 0x4ade80);
        updateSigns();
        break;
      case 'count':
        world.call(String(it), '#facc15', 1, true);
        audio?.count();
        tellPhones({ type: 'race', phase: 'count', n: it });
        updateSigns();
        break;
      case 'go':
        world.call('Go!', '#4ade80', 0.8, true);
        audio?.go();
        tellPhones({ type: 'race', phase: 'go' });
        break;
      case 'jump': audio?.jump(); break;
      case 'lane': audio?.lane(); break;
      case 'blocked': r.rig.body.jolt(0.3, Math.sign(r.lane * LANE_W - r.x)); audio?.bump(); buzz('bump'); break;
      case 'bump':
        r.rig.body.jolt(0.55, Math.sign(r.x - it.x) || 1);
        audio?.bump();
        spawnRunnerSparks((r.x + it.x) / 2, r.y + 1.4, 0, 0xffffff);
        buzz('bump');
        break;
      case 'bounce':
        audio?.bounce();
        spawnRunnerSparks(r.x, 0.6, 0, 0x4ade80);
        buzz('letter');
        break;
      case 'hit':
        if (!r.isBot) threeApp.shake = 1;
        r.rig.body.jolt(1, 0);
        spawnRunnerSparks(r.x, r.y + 0.9, 0, 0xfb7185);
        audio?.hit();
        buzz('hit');
        break;
      case 'out': world.call(`${nameFor(r.id, lastMsg)} is out`, '#fb7185'); break;
      case 'gem':
        spawnRunnerSparks(r.x, r.y + 1.0, 0, 0x38bdf8);
        audio?.gem();
        buzz('gem');
        break;
      case 'letter':
      case 'word':
        spawnRunnerSparks(r.x, r.y + 1.1, 0, 0xfacc15);
        if (what === 'word') { world.call(`${nameFor(r.id, lastMsg)} spells HOURS! +1000`, '#facc15'); audio?.wordComplete(); } else audio?.letter();
        buzz('letter');
        break;
      case 'over': finishRace(); break;
    }
  }

  function placeItem(it) {
    const m = it.mesh;
    m.visible = it.active;
    const z = zOf(sim ? sim.race : { distance: 0 }, it);
    // A wall that is behind the runners would stand right in front of the camera: it sinks away.
    const y = it.type === 'barrel' ? 0.55 : it.type === 'wall' ? -Math.max(0, z - 0.8) * 1.6 : it.y;
    m.position.set(it.x ?? it.lane * LANE_W, y, z);
  }

  function moveItems(dt) {
    for (const it of sim.race.items) {
      placeItem(it);
      if (it.type === 'gem' || it.type === 'letter') it.mesh.rotation.y += dt * 2.6;
      else if (it.rolls) it.mesh.rotation.x += dt * 16;
    }
  }

  const RESULT_RETRY_S = 1.5;
  const REELS = 1.0;            // of the 1.4 s that nothing can hurt a runner

  function finishRace() {
    if (!sim || sim.finished || !lastMsg) return;
    sim.finished = true;
    sim.lastDz = sim.race.dz || 1;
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

  const racing = () => sim.race.phase === 'run' || sim.race.phase === 'over';
  /** 0 at the start, 1 at top speed. */
  const fast = () => Math.max(0, Math.min(1, (sim.race.speed - 21) / 17));

  function stepSimulation(dt) {
    if (!sim || !threeApp) return;

    if (!sim.finished) {
      tick(sim.race, dt);
      sim.dz = sim.race.dz;
      moveItems(dt);
    } else if (sim.result && !sim.won && (sim.resultTimer -= dt) <= 0) {
      sendResult();
    }

    if (sim.finished) sim.dz = Math.max(0, sim.dz - dt * 0.35 * Math.max(0.2, sim.dz)) * (sim.won ? Math.max(0, 1 - dt * 3) : 1);
    threeApp.sparks.update(dt);
    threeApp.world.update(dt, sim.dz, sim.won || !racing() ? 0 : fast() + 0.25);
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
            phase: sim.race.phase,
            ready: r.ready,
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
    const { body, mark, badge, at } = r.rig;
    const won = sim.won === r.id, over = !!sim.won;
    r.flash = Math.max(0, r.flash - dt * 4);
    body.flash(r.flash * 0.7);
    if (!r.alive && !won) {
      r.fall += dt;
      mark.visible = badge.group.visible = false;
      body.fall(dt, r.fall, r.x, r.y, !!sim.won);
      return;
    }
    // Whoever was hit is seen reeling first, and blinks after that for as long as nothing can hurt it.
    body.group.visible = (!over || won) && (r.invuln <= 0 || over || r.invuln > REELS || Math.floor(r.invuln * 14) % 2 === 0);
    mark.visible = !over || won;
    badge.group.visible = !over;
    if (over) {                                   // the winner steps to the middle of the lane
      r.sideX -= r.sideX * Math.min(1, dt * 5);
      r.backZ -= r.backZ * Math.min(1, dt * 5);
    }
    const phase = sim.race.phase, px = r.x + r.sideX, pz = r.backZ;
    at.x = px; at.y = won ? 0 : r.y; at.z = pz;
    at.up = Math.max(0, r.y - r.floor);
    at.vx = r.vx;
    at.jumping = r.jumping && !over;
    at.pace = over || !racing() ? 0 : sim.finished ? Math.min(1, sim.dz / sim.lastDz) : 1;
    at.rate = 0.75 + sim.race.speed * 0.022 * (racing() ? 1 : 0.4);
    at.mood = won ? 'win' : phase === 'count' || (phase === 'ready' && r.ready) ? 'ready' : '';
    body.move(dt, at);
    mark.position.set(px, (won ? 0 : r.floor) + 0.05, pz);
    mark.material.uniforms.uLift.value = at.up;
    badge.group.position.set(px, r.y + 2.95 + r.stack, pz + 0.2);
    badge.set(r.lives, r.gems, r.letters);
  }

  /** Behind the runners, drifting with the people in the race; wider at speed; round to the winner. */
  function moveCamera(dt) {
    const cam = threeApp.camera, base = threeApp.base, look = threeApp.look;
    const alive = Object.values(sim.runners).filter(r => r.alive);
    const people = alive.filter(r => !r.isBot);
    const group = people.length ? people : alive;
    const mid = group.length ? group.reduce((a, r) => a + r.x, 0) / group.length : 0;
    const up = group.length ? group.reduce((a, r) => a + r.floor, 0) / group.length : 0;
    let x = mid * 0.3, y = CAMERA.y + up * 0.45, z = CAMERA.z, lx = mid * 0.18, ly = CAMERA.lookY, lz = CAMERA.lookZ;
    let fov = CAMERA.fov + fast() * 9;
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
    if (sim.race.phase === 'ready') {
      all.forEach((r, i) => world.setScore(i, r.ready ? 'Ready!' : '...'));
      world.setNote(`Starts in ${Math.max(0, Math.ceil(sim.race.left))} s`);
      return;
    }
    all.forEach((r, i) => world.setScore(i, Math.round(r.score)));
    world.setSpeed(racing() ? Math.round(sim.race.speed * 4) : 0, Math.round(sim.race.distance));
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
      const figures = window.SH_RUNNER_FIGURES, cast = castOf(msg);
      figures.preload(cast);
      loadThree().then(async THREE => {
        const kinds = await figures.load(THREE, cast);
        if (document.getElementById('rnStage') !== stage || !lastMsg) return;     // everybody left while it loaded
        initThreeScene(THREE, stage, lastMsg, cast, kinds);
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
    best.y = best.floor = 0;
    best.flash = 0;
    best.rig.body.win();
    for (const it of sim.race.items) threeApp.world.give(it.type, it.mesh);
    sim.race.items = [];
    threeApp.world.champion(nameFor(winnerId, lastMsg), best.x);
    for (const c of [0xfacc15, 0x38bdf8, 0xfb7185]) spawnRunnerSparks(best.x, 2, 0, c);
  }

  function cleanupRunner() {
    if (rafId !== null) { cancelAnimationFrame(rafId); rafId = null; }
    if (resizeHandler) { window.removeEventListener('resize', resizeHandler); resizeHandler = null; }
    link.close();
    SH.stage3d.dispose(threeApp);
    threeApp?.world.dispose();
    for (const r of Object.values(sim?.runners || {})) r.rig.body.dispose();
    threeApp = null;
    sim = null;
    lastMsg = null;
  }

  SH.registerGame('runner', {
    figures: '3d',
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
