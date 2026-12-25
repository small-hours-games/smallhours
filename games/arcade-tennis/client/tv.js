// Small Hours Tennis — TV 3D Court, Physics, AI & WebRTC Host
(function () {
  'use strict';

  const COURT_W = 8.23; // Singles width
  const COURT_L = 23.77;
  const HALF_W = COURT_W / 2;
  const HALF_L = COURT_L / 2;
  const NET_H = 0.94;
  const GRAVITY = -19.5;
  // The ball never moves further than this in one step, so a slow TV plays the same shot as a fast one.
  const PHYSICS_STEP_S = 1 / 60;
  // Spin bends the flight: topspin pulls the ball down, slice holds it up a little.
  const SPIN_GRAVITY = 7.5;
  const SHOT_TYPES = ['topspin', 'slice', 'lob', 'smash', 'flat'];
  // The serve toss floats like a real one: a person needs ~0.8 s from toss to hit (measured
  // with Swing Lab), and at full gravity the ball had already dropped out of reach by 0.68 s.
  const TOSS_START_Y = 1.5;
  const TOSS_VY = 6.0;
  const TOSS_GRAVITY = -11.5;
  const SERVE_MIN_Y = 0.9;
  const SERVE_MAX_Y = 3.8;
  const SERVE_SWEET = [1.9, 3.0];
  const QUICK_SERVE_SPEED = 1.15; // a swing this hard while waiting to serve tosses and hits at once

  /** Ball height t seconds into the serve toss (pure, for tests). */
  function tossHeight(t) {
    return TOSS_START_Y + TOSS_VY * t + 0.5 * TOSS_GRAVITY * t * t;
  }

  function clampN(v, min, max, fallback = 0) {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
  }

  /**
   * Which wing a player must use for a ball at ballX. The near player faces -z, so their right
   * (a right-hander's forehand) is +x; the far player faces +z, so theirs is -x.
   */
  function wingFor(actor, ballX) {
    const rel = (ballX - actor.pos.x) * (actor.isNear ? 1 : -1);
    return (rel >= 0) !== !!actor.left ? 'forehand' : 'backhand';
  }

  /**
   * Launch velocity and spin for a rally shot. Pure: reads plain numbers only, so it is unit
   * tested without a 3D scene. shot = { speed, shotType, aimX, lift, spin, side }.
   */
  function shotVelocity({ shot, ballPos, isNear, isSweet, wingOk = true }) {
    const dirZ = isNear ? -1 : 1;
    const speed = clampN(shot.speed, 0.6, 1.85, 1.1);
    let type = SHOT_TYPES.includes(shot.shotType) ? shot.shotType : 'topspin';
    if (type === 'smash' && ballPos.y <= 1.35) type = 'flat'; // nothing to smash down on
    const lift = clampN(shot.lift, -1, 1, 0);
    let spin = clampN(shot.spin, -1, 1, type === 'topspin' ? 0.45 : type === 'slice' ? -0.45 : 0);
    let aimX = clampN(shot.aimX, -1, 1, 0);
    let pace = (isSweet && wingOk ? 22 : 17.5) * speed;
    // How deep past the net the ball should land (metres), before mistakes.
    const power = (speed - 0.6) / 1.25; // 0 soft … 1 full swing
    let depth = 6.5 + power * 3.5;
    if (type === 'lob') { pace *= 0.74; depth = 8.5 + power * 2 + Math.max(0, lift); spin = Math.max(spin, 0.15); }
    else if (type === 'smash') { pace *= 1.3; depth = 5.5 + power * 3; spin = 0; }
    else if (type === 'slice') { pace *= 0.88; depth = 6 + power * 3; spin = Math.min(spin, -0.2); }
    else if (type === 'flat') { pace *= 1.08; depth = 7 + power * 3.5; spin *= 0.3; }
    else spin = Math.max(spin, 0.25); // topspin

    // A clean hit is placed; a mishit sprays: too hard flies long, too soft drops short.
    if (!isSweet) depth += (speed - 1.15) * 4.5;
    if (!wingOk) { pace *= 0.8; aimX *= 0.6; depth -= 1.5; }

    // Solve the arc that lands at that depth under gravity plus spin (closed form, no search).
    const g = GRAVITY - spin * SPIN_GRAVITY;
    const landY = 0.18;
    const toTarget = Math.max(2, Math.abs(dirZ * depth - ballPos.z));
    const t = toTarget / pace;
    let vy = (landY - ballPos.y - 0.5 * g * t * t) / t;
    if (isSweet && wingOk) {
      // A clean hit always clears the net, even if that carries it a little deeper.
      const tNet = Math.abs(ballPos.z) / pace;
      if (tNet > 0) vy = Math.max(vy, (NET_H + 0.25 - ballPos.y - 0.5 * g * tNet * tNet) / tNet);
    }

    const targetX = Math.max(-HALF_W + 0.5, Math.min(HALF_W - 0.5, aimX * (HALF_W - 0.6)));
    const vx = (targetX - ballPos.x) / Math.max(0.35, t);
    return { vx, vy, vz: dirZ * pace, spin, type };
  }

  /**
   * Serve launch into the diagonal service box (net to service line, 6.4 m). A clean serve is
   * placed and clears the net; a mistimed one sprays long when hit hard and into the net when soft.
   */
  function serveVelocity({ shot, ballPos, isNear, serverX, isSweet }) {
    const dirZ = isNear ? -1 : 1;
    const speed = clampN(shot.speed, 0.6, 1.85, 1.1);
    const pace = (isSweet ? 27 : 21) * speed;
    const power = (speed - 0.6) / 1.25;
    let depth = 3.5 + power * 2.1; // metres past the net, inside the 6.4 m service line
    if (!isSweet) depth += (speed - 1.15) * 5;
    // Harder serves carry more topspin, which brings a fast ball down into the box.
    const spin = 0.2 + power * 0.6;
    const g = GRAVITY - spin * SPIN_GRAVITY;
    const t = Math.max(2, Math.abs(dirZ * depth - ballPos.z)) / pace;
    let vy = (0.18 - ballPos.y - 0.5 * g * t * t) / t;
    if (isSweet) {
      const tNet = Math.abs(ballPos.z) / pace;
      vy = Math.max(vy, (NET_H + 0.2 - ballPos.y - 0.5 * g * tNet * tNet) / tNet);
    }
    // Cross-court: the box diagonally opposite, nudged by the aim.
    const targetX = (serverX > 0 ? -1 : 1) * HALF_W * 0.5 + clampN(shot.aimX, -1, 1, 0) * 1.2;
    const vx = (targetX - ballPos.x) / t;
    return { vx, vy, vz: dirZ * pace, spin };
  }

  /** How likely the AI is to miss this ball: 8 % on an easy ball, up to about 45 % on a hard, spun one. */
  function botMissChance(ball) {
    const pace = Math.abs(ball.vel.z);
    return 0.08 + 0.25 * Math.max(0, Math.min(1, (pace - 20) / 22)) + 0.12 * Math.min(1, Math.abs(ball.spin || 0));
  }

  /** One flight step with spin. Mutates the plain {pos, vel, spin} vectors-as-objects. */
  function stepBall(ball, dt) {
    ball.vel.y += (GRAVITY - (ball.spin || 0) * SPIN_GRAVITY) * dt;
    ball.pos.x += ball.vel.x * dt;
    ball.pos.y += ball.vel.y * dt;
    ball.pos.z += ball.vel.z * dt;
  }

  /** Bounce off the court: topspin kicks up and forward, slice skids low, spin then fades. */
  function bounceBall(ball) {
    const spin = ball.spin || 0;
    ball.vel.y = -ball.vel.y * (0.74 + spin * 0.1);
    ball.vel.z *= 1 + spin * 0.12;
    ball.spin = spin * 0.85;
  }

  window.SH_TENNIS_PHYSICS = { wingFor, shotVelocity, serveVelocity, botMissChance, tossHeight, SERVE_MIN_Y, SERVE_MAX_Y, SERVE_SWEET, stepBall, bounceBall, physicsSteps, GRAVITY, HALF_L, HALF_W };

  /** +1 when the racket is on the player's +x side of the court, -1 when on the other. */
  const racketSide = a => (a.isNear ? 1 : -1) * (a.left ? -1 : 1);

  /** The figure is built with the racket in its left hand; a right-hander is its mirror image. */
  const mirror = left => (left ? 1 : -1);

  let wait = null;       // who is still getting ready, before the first serve
  let sim = null;
  let lastMsg = null;
  let rafId = null;
  let threeApp = null;
  let resizeHandler = null;
  const RING_S = 0.5;

  function avatarFor(id, msg) {
    if (String(id).startsWith('bot_')) {
      return (typeof SH !== 'undefined' && SH.aiPersona && (SH.aiPersona(id) || {}).avatar) || '\u{1F916}';
    }
    return (state.playerAvatars || msg?.playerAvatars || {})[id] || '\u{1F3BE}';
  }

  function nameFor(id, msg) {
    if (String(id).startsWith('bot_')) {
      return (typeof SH !== 'undefined' && SH.aiPersona && (SH.aiPersona(id) || {}).name) || 'Club AI';
    }
    return (state.playerNames || msg?.playerNames || {})[id] || 'Player';
  }

  const link = SH.tvLink({
    label: 'tennis-input',
    onMessage(id, d) {
      if (d.type === 'swing') { if (link.accept(id, d.iid)) handlePlayerSwing(id, d); }
      else if (d.type === 'toss') { if (link.accept(id, d.iid)) handlePlayerToss(id); }
      else if (d.type === 'racket' && sim) {
        const p = sim.actors[id];
        if (!p) return;
        p.aimBias = clampN(d.aim, -1, 1);
        p.liveRacket = {
          yaw: clampN(d.yaw, -1, 1),
          pitch: clampN(d.pitch, -1, 1),
          roll: clampN(d.roll, -1, 1),
          faceUp: clampN(d.faceUp, -1, 1, 1),
          at: performance.now(),
        };
      } else if (d.type === 'aim' && sim) {
        const p = sim.actors[id];
        if (p) p.aimBias = clampN(d.aim, -1, 1);
      }
    },
  });

  function sendToPhone(playerId, payload) {
    return link.send(playerId, payload);
  }

  function reportPointToServer(winnerId, call) {
    if (!sim || !lastMsg) return;
    sim.pointSerial += 1;
    const humanId = (lastMsg.players || []).find(id => !String(id).startsWith('bot_'));
    if (humanId) {
      send({
        type: 'RTC_SIGNAL',
        toPlayerId: humanId,
        signal: { tnPoint: { winnerId, call, serial: sim.pointSerial } },
      });
    }
  }

  function handlePlayerToss(playerId) {
    if (!sim || sim.phase !== 'serve_wait') return;
    if (sim.serverId !== playerId) return;
    startServeToss();
  }

  function handlePlayerSwing(playerId, data) {
    if (!sim || sim.finished) return;
    const actor = sim.actors[playerId];
    if (!actor) return;

    const speed = Math.max(0.60, Math.min(1.85, Number(data.speed) || 1.15));
    const shotType = SHOT_TYPES.includes(data.shotType) ? data.shotType : 'topspin';
    const aimX = Math.max(-1, Math.min(1, Number(data.dirX ?? actor.aimBias ?? 0)));
    const side = data.side === 'forehand' || data.side === 'backhand' ? data.side : null;
    const lift = data.lift == null ? null : clampN(data.lift, -1, 1);
    const spin = data.spin == null ? null : clampN(data.spin, -1, 1);

    actor.char.swingDuration = Math.max(0.16, Math.min(0.52, 0.36 / speed));
    actor.char.swingSpeed = speed;
    actor.char.swingTimer = actor.char.swingDuration;
    actor.char.swingSide = side || (sim.ball.active ? wingFor(actor, sim.ball.pos.x) : 'forehand');
    actor.swingWindow = 0.32;
    actor.pendingShot = { speed, shotType, aimX, side, lift, spin };

    if (sim.phase === 'serve_wait' && sim.serverId === playerId) {
      startServeToss();
      // A hard swing without a toss first is a quick serve: toss and hit in one go (not a power serve).
      if (!actor.isBot && speed >= QUICK_SERVE_SPEED) {
        sim.ball.pos.y = SERVE_SWEET[0] - 0.2;
        attemptServeHit(actor, actor.pendingShot);
      }
      return;
    }

    if (sim.phase === 'serve_toss' && sim.serverId === playerId) {
      attemptServeHit(actor, actor.pendingShot);
      return;
    }

    if (sim.phase === 'rally') {
      tryHitBall(actor, actor.pendingShot);
    }
  }

  function startServeToss() {
    if (!sim || sim.phase !== 'serve_wait') return;
    const srv = sim.actors[sim.serverId];
    if (!srv) return;
    sim.phase = 'serve_toss';
    sim.ball.pos.set(srv.pos.x + racketSide(srv) * 0.32, TOSS_START_Y, srv.pos.z + (srv.isNear ? -0.4 : 0.4));
    sim.ball.vel.set(0, TOSS_VY, 0);
    sim.ball.active = true;
    window.SH_TENNIS_AUDIO?.toss();
    showCallout('SWING TO SERVE!', '');
  }

  function attemptServeHit(actor, shot) {
    if (!sim || sim.phase !== 'serve_toss') return;
    const h = sim.ball.pos.y;
    if (h < SERVE_MIN_Y || h > SERVE_MAX_Y) return;
    const isSweet = h >= SERVE_SWEET[0] && h <= SERVE_SWEET[1];
    const v = serveVelocity({ shot, ballPos: sim.ball.pos, isNear: actor.isNear, serverX: actor.pos.x, isSweet });
    const power = Math.abs(v.vz);

    sim.ball.vel.set(v.vx, v.vy, v.vz);
    sim.ball.spin = v.spin;
    sim.ball.lastHitter = actor.id;
    sim.ball.shotSerial = (sim.ball.shotSerial || 0) + 1;
    sim.ballHist.count = 0;
    sim.ball.bounces = 0;
    sim.phase = 'rally';
    window.SH_TENNIS_AUDIO?.[isSweet ? 'smash' : 'hit'](shot.speed);
    spawnImpactSparks(sim.ball.pos, isSweet ? 0xfacc15 : 0x38bdf8);
    sendToPhone(actor.id, { type: 'haptic', kind: isSweet ? 'perfect' : 'hit' });
    if (threeApp) { threeApp.arena.hotTrail(isSweet); if (isSweet) threeApp.punch = 0.8; }
    showCallout(isSweet ? 'POWER SERVE!' : 'SERVE', `${Math.round(power * 6.2)} KM/H`);
  }

  function tryHitBall(actor, shot) {
    if (!sim || sim.phase !== 'rally') return false;
    if (sim.ball.lastHitter === actor.id) return false;
    const reach = p => Math.hypot(p.x - actor.pos.x, p.z - actor.pos.z) <= 2.75 && p.y <= 3.4;
    let late = false;
    if (!reach(sim.ball.pos)) {
      // A phone swing reaches the TV a little after the real contact (sensing + network), so a
      // person may still hit a ball that was in reach during the last ~0.2 s. Bots don't need it.
      if (actor.isBot || !ballWasInReach(reach)) return false;
      late = true;
    }
    const dist = Math.hypot(sim.ball.pos.x - actor.pos.x, sim.ball.pos.z - actor.pos.z);

    const needed = wingFor(actor, sim.ball.pos.x);
    // Only an explicit wrong wing counts against the player; no side reported means "the right one".
    // A smash is overhead, where the screen faces down whatever the wing, so it is never "wrong".
    const wingOk = !shot.side || shot.shotType === 'smash' || shot.side === needed || Math.abs(sim.ball.pos.x - actor.pos.x) < 0.35;
    const isSweet = !late && wingOk && dist < 1.55 && sim.ball.pos.y >= 0.55 && sim.ball.pos.y <= 1.85;
    const v = shotVelocity({ shot, ballPos: sim.ball.pos, isNear: actor.isNear, isSweet, wingOk });

    sim.ball.vel.set(v.vx, v.vy, v.vz);
    sim.ball.spin = v.spin;
    sim.ball.lastHitter = actor.id;
    sim.ball.shotSerial = (sim.ball.shotSerial || 0) + 1;
    sim.ballHist.count = 0;
    sim.ball.bounces = 0;
    actor.swingWindow = 0;

    window.SH_TENNIS_AUDIO?.[v.type === 'smash' ? 'smash' : 'hit'](shot.speed);
    spawnImpactSparks(sim.ball.pos, isSweet ? 0xfacc15 : 0x38bdf8);
    sendToPhone(actor.id, { type: 'haptic', kind: isSweet ? 'perfect' : wingOk ? 'hit' : 'fault' });

    if (threeApp) {
      threeApp.arena.hotTrail(v.type === 'smash' || (isSweet && shot.speed > 1.4));
      if (v.type === 'smash') { threeApp.punch = 1; threeApp.arena.cheer(0.45); }
    }
    const kmh = Math.round(Math.hypot(v.vx, v.vz) * 6.4);
    const wing = (shot.side || needed).toUpperCase();
    const label = !wingOk || late ? `LATE ${wing}` : `${isSweet ? 'PERFECT ' : ''}${v.type.toUpperCase()} ${wing}`;
    showCallout(label, `${kmh} KM/H`, isSweet ? '#facc15' : !wingOk || late ? '#fb7185' : '#7dd3fc');
    return true;
  }

  const LATE_REACH_S = 0.2;  // how long after the ball left reach a swing still counts
  const BALL_HISTORY = 32;   // physics steps, enough for LATE_REACH_S on a 144 Hz screen

  function rememberBall() {
    const h = sim.ballHist;
    const slot = h.items[h.next];
    slot.t = sim.clock;
    slot.x = sim.ball.pos.x; slot.y = sim.ball.pos.y; slot.z = sim.ball.pos.z;
    h.next = (h.next + 1) % BALL_HISTORY;
    h.count = Math.min(BALL_HISTORY, h.count + 1);
  }

  function ballWasInReach(reach) {
    const h = sim.ballHist;
    for (let i = 0; i < h.count; i++) if (sim.clock - h.items[i].t <= LATE_REACH_S && reach(h.items[i])) return true;
    return false;
  }

  function awardPoint(winnerId, call) {
    if (!sim || sim.phase === 'point_pause' || sim.finished) return;
    sim.phase = 'point_pause';
    sim.pauseTimer = 1.65;
    window.SH_TENNIS_AUDIO?.[call === 'OUT!' ? 'out' : 'point']();
    const winner = sim.actors[winnerId];
    showCallout(call, `Point ${nameFor(winnerId, lastMsg)}`, call === 'WINNER!' ? '#facc15' : '#fb7185', true);
    if (threeApp) threeApp.arena.cheer(call === 'WINNER!' ? 1 : 0.65);
    for (const a of Object.values(sim.actors)) a.mood = a === winner ? 'win' : 'lose';
    for (const id of Object.keys(sim.actors)) {
      sendToPhone(id, { type: 'haptic', kind: id === winnerId ? 'perfect' : 'fault' });
    }
    reportPointToServer(winnerId, call);
  }

  // Calls appear in lights in front of the crowd (lib/arena.js), not in a box over the picture.
  function showCallout(grade, detail, color, big) {
    threeApp?.arena.call(grade, detail, color, big);
  }

  function spawnImpactSparks(pos, colorHex) {
    if (!threeApp) return;
    threeApp.sparks.burst(pos, colorHex, 12, 8, 5, 9.8);
  }

  function resetForNextPoint(msg) {
    if (!sim) return;
    const p1 = msg.players[0];
    const p2 = msg.players[1];
    sim.serverId = msg.serverId || p1;
    const serveSide = (sim.pointSerial % 2 === 0) ? 1.5 : -1.5;

    if (sim.actors[p1]) {
      sim.actors[p1].pos.set(sim.serverId === p1 ? serveSide : 0, 0, HALF_L + 0.6);
      sim.actors[p1].targetX = sim.actors[p1].pos.x;
    }
    if (sim.actors[p2]) {
      sim.actors[p2].pos.set(sim.serverId === p2 ? -serveSide : 0, 0, -HALF_L - 0.6);
      sim.actors[p2].targetX = sim.actors[p2].pos.x;
    }

    sim.ball.active = false;
    sim.ball.bounces = 0;
    sim.ball.spin = 0;
    sim.ball.lastHitter = null;
    sim.ballHist.count = 0;
    const srv = sim.actors[sim.serverId];
    if (srv) {
      sim.ball.pos.set(srv.pos.x + racketSide(srv) * 0.35, 1.15, srv.pos.z + (srv.isNear ? -0.35 : 0.35));
    }
    sim.phase = 'serve_wait';
    sim.aiServeDelay = 1.05;
    for (const a of Object.values(sim.actors)) a.mood = 'ready';
  }

  function spawnBounceRing(x, z, inBounds) {
    if (!threeApp) return;
    const ring = threeApp.rings[threeApp.nextRing];
    threeApp.nextRing = (threeApp.nextRing + 1) % threeApp.rings.length;
    ring.x = x; ring.z = z; ring.good = inBounds; ring.life = RING_S;
  }

  // Seen from the sideline, high enough to read the depth of the court, with the scoreboard still in view.
  const CAMERA = { x: HALF_W + 18.4, y: 11, fov: 43, lookX: 0, lookY: 3.45 };

  function initThreeScene(THREE, container, msg) {
    const S = SH.stage3d;
    const scene = new THREE.Scene();
    // Courtside, low enough to feel the pace, with the whole court and the scoreboard in view.
    const camera = new THREE.PerspectiveCamera(CAMERA.fov, 16 / 9, 0.5, 160);
    camera.position.set(CAMERA.x, CAMERA.y, 0);

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    container.innerHTML = '';
    container.appendChild(renderer.domElement);
    const governor = S.createFrameGovernor(pixels => S.fit(renderer, camera, container, pixels));
    S.fit(renderer, camera, container, governor.pixels());

    // For the few plain materials; the court, crowd and players bring their own light.
    scene.add(new THREE.HemisphereLight(0xdbeafe, 0x3b3480, 2.2));

    const arena = window.SH_TENNIS_ARENA.createTennisArena(THREE, { scene, renderer, halfW: HALF_W, halfL: HALF_L, netH: NET_H });

    const ballMesh = new THREE.Mesh(new THREE.SphereGeometry(0.2, 20, 16), new THREE.MeshLambertMaterial({ color: 0xdfff00, emissive: 0x8fae00, emissiveIntensity: 0.9 }));
    scene.add(ballMesh);

    // Sparks come from a fixed pool: no allocation during a rally.
    const sparks = S.createSparkPool(THREE, scene, 36, new THREE.SphereGeometry(0.06, 6, 6), { glow: true });

    // Build Small Hours 3D Characters from lobby avatars
    const actors = {};
    const players = msg.players || [];
    players.forEach((id, idx) => {
      const isNear = idx === 0;
      const char = window.SH_TENNIS_CHAR.createTennisCharacter(THREE, {
        avatar: avatarFor(id, msg),
        isNear,
        persona: String(id).startsWith('bot_') ? nameFor(id, msg) : null,
      });
      char.root.rotation.y = isNear ? Math.PI : 0;
      char.root.scale.x = mirror(false);
      scene.add(char.root);
      actors[id] = {
        id,
        isNear,
        isBot: String(id).startsWith('bot_'),
        char,
        pos: new THREE.Vector3(0, 0, isNear ? HALF_L + 0.6 : -HALF_L - 0.6),
        targetX: 0,
        aimBias: 0,
        swingWindow: 0,
        pendingShot: null,
        mood: 'ready',
        vx: 0,
      };
    });

    threeApp = {
      THREE, scene, camera, renderer, arena, governor, ballMesh, sparks,
      rings: Array.from({ length: 3 }, () => ({ x: 0, z: 0, good: true, life: 0, full: RING_S })), nextRing: 0,
      base: camera.position.clone(), look: new THREE.Vector3(CAMERA.lookX, CAMERA.lookY, 0), punch: 0, lastDrawnAt: 0,
    };
    sim = {
      phase: 'serve_wait',
      serverId: msg.serverId || players[0],
      pointSerial: msg.pointSerial || 0,
      pauseTimer: 0,
      aiServeDelay: 1.0,
      finished: msg.phase === 'finished',
      actors,
      ball: { pos: new THREE.Vector3(0, 1.2, HALF_L), vel: new THREE.Vector3(), spin: 0, active: false, bounces: 0, lastHitter: null },
      ballHist: { items: Array.from({ length: BALL_HISTORY }, () => ({ t: 0, x: 0, y: 0, z: 0 })), next: 0, count: 0 },
      clock: 0, // seconds of rally physics
    };
    resetForNextPoint(msg);
    updateScoreboard(msg);
    if (!sim.finished) {
      sim.phase = 'get_ready';                      // nobody serves yet
      wait = SH.waitForReady({
        box: container,
        players: players.map(id => ({ id, name: nameFor(id, msg), face: SH.avatarDataUrl ? SH.avatarDataUrl(avatarFor(id, msg)) : null })),
        limitS: sim.pointSerial > 0 ? 5 : undefined, // the TV was reloaded in the middle of a match
        onReady(id, r) {
          const actor = sim?.actors[id];
          if (!actor) return;
          actor.left = r.left;
          actor.char.root.scale.x = mirror(r.left);
        },
        onStart() {
          if (!sim || sim.phase !== 'get_ready') return;
          resetForNextPoint(lastMsg || msg);
          showCallout('PLAY!', '', '#facc15', true);
        },
      });
    }
    // Compile every shader now: the first rally must not wait for the first shot name or streak.
    renderer.compile(scene, camera);

    resizeHandler = () => {
      if (!threeApp) return;
      S.fit(threeApp.renderer, threeApp.camera, container, threeApp.governor.pixels());
    };
    window.addEventListener('resize', resizeHandler);
  }

  /** Equal physics steps for one frame: 1 at 60 fps and above, 2 at 30 fps (pure, for tests). */
  function physicsSteps(dt) {
    return Math.max(1, Math.ceil(dt / PHYSICS_STEP_S - 0.1));
  }

  /** One physics step of a rally: flight, net, bounce, and swings made just before the ball came. */
  function stepRally(dt, p1, p2) {
    const prevZ = sim.ball.pos.z;
    stepBall(sim.ball, dt);
    sim.clock += dt;
    rememberBall();

    // Net collision
    if ((prevZ < 0 && sim.ball.pos.z >= 0) || (prevZ > 0 && sim.ball.pos.z <= 0)) {
      if (sim.ball.pos.y < NET_H + 0.12) {
        window.SH_TENNIS_AUDIO?.net();
        const winnerId = sim.ball.lastHitter === p1?.id ? p2?.id : p1?.id;
        if (winnerId) awardPoint(winnerId, 'NET!');
      }
    }

    // Ground bounce
    if (sim.ball.pos.y <= 0.18 && sim.ball.vel.y < 0) {
      sim.ball.pos.y = 0.18;
      bounceBall(sim.ball);
      sim.ball.bounces += 1;
      window.SH_TENNIS_AUDIO?.bounce();

      const inBounds = Math.abs(sim.ball.pos.x) <= HALF_W + 0.18 && Math.abs(sim.ball.pos.z) <= HALF_L + 0.18;
      spawnBounceRing(sim.ball.pos.x, sim.ball.pos.z, inBounds);
      if (sim.ball.bounces === 1 && !inBounds) {
        const winnerId = sim.ball.lastHitter === p1?.id ? p2?.id : p1?.id;
        if (winnerId) awardPoint(winnerId, 'OUT!');
      } else if (sim.ball.bounces >= 2) {
        const winnerId = sim.ball.lastHitter || p1?.id;
        if (winnerId) awardPoint(winnerId, 'WINNER!');
      }
    }

    // Check early swing window if player swung slightly before ball arrived
    for (const actor of Object.values(sim.actors)) {
      if (actor.swingWindow > 0) {
        actor.swingWindow -= dt;
        if (actor.pendingShot && tryHitBall(actor, actor.pendingShot)) {
          actor.pendingShot = null;
        }
      }
    }
  }

  function stepSimulation(dt) {
    if (!sim || !threeApp) return;
    const pIds = Object.keys(sim.actors);
    const p1 = sim.actors[pIds[0]];
    const p2 = sim.actors[pIds[1]];

    threeApp.sparks.update(dt);

    for (const r of threeApp.rings) if (r.life > 0) r.life -= dt;

    if (sim.phase === 'point_pause') {
      sim.pauseTimer -= dt;
      if (sim.pauseTimer <= 0 && !sim.finished && lastMsg) {
        resetForNextPoint(lastMsg);
      }
    }

    // AI & Player movement toward ball
    for (const actor of Object.values(sim.actors)) {
      if (actor.char.swingTimer > 0) {
        actor.char.swingTimer = Math.max(0, actor.char.swingTimer - dt);
        const t = 1 - actor.char.swingTimer / actor.char.swingDuration;
        const speedAmp = 1.45 + ((actor.char.swingSpeed || 1.1) - 0.6) * 0.72;
        const swingArc = Math.sin(t * Math.PI) * speedAmp;
        actor.char.armPivot.rotation.y = actor.char.swingSide === 'backhand' ? -swingArc : swingArc;
        actor.char.armPivot.rotation.x = -0.5 - Math.sin(t * Math.PI) * 0.75;
        const dir = actor.char.swingSide === 'backhand' ? -1 : 1;
        actor.twist = dir * Math.sin(t * Math.PI * 1.35 - 0.6) * 0.6;
        actor.char.setStreak(t, dir, Math.min(1, (actor.char.swingSpeed || 1.1) * 0.75));
        if (actor.char.racketGroup) actor.char.racketGroup.rotation.z *= 0.85;
      } else if (actor.liveRacket && (performance.now() - actor.liveRacket.at) < 450) {
        // 1:1 live phone racket orientation tracking between swings
        const lr = actor.liveRacket;
        // In a mirrored figure a turn to the left has to be made to the right.
        const hand = mirror(actor.left);
        const targetY = hand * (lr.yaw * 0.9 - lr.roll * 0.55) * 1.15;
        const targetX = -0.35 + lr.pitch * 0.85;
        // Screen down (backhand grip) turns the racket face over.
        const targetZ = -hand * lr.roll * 0.95 + (lr.faceUp < -0.25 ? Math.PI : 0);
        const blend = Math.min(1, dt * 22);
        actor.char.armPivot.rotation.y += (targetY - actor.char.armPivot.rotation.y) * blend;
        actor.char.armPivot.rotation.x += (targetX - actor.char.armPivot.rotation.x) * blend;
        if (actor.char.racketGroup) {
          actor.char.racketGroup.rotation.z += (targetZ - actor.char.racketGroup.rotation.z) * blend;
        }
      } else {
        actor.char.armPivot.rotation.y *= 0.85;
        actor.char.armPivot.rotation.x *= 0.85;
        if (actor.char.racketGroup) actor.char.racketGroup.rotation.z *= 0.85;
      }

      if (actor.char.swingTimer <= 0) { actor.twist = 0; actor.char.setStreak(0, 1, 0); }

      if (sim.phase === 'rally') {
        const ballHeadingHere = actor.isNear ? sim.ball.vel.z > 0 : sim.ball.vel.z < 0;
        if (ballHeadingHere) {
          actor.targetX = Math.max(-HALF_W + 0.3, Math.min(HALF_W - 0.3, sim.ball.pos.x));
        } else {
          actor.targetX = 0;
        }
      }
      const moveSpeed = actor.isBot ? 6.4 : 7.8;
      const diffX = actor.targetX - actor.pos.x;
      const step = Math.sign(diffX) * Math.min(Math.abs(diffX), moveSpeed * dt);
      actor.pos.x += step;
      actor.char.root.position.copy(actor.pos);
      // The far player faces the other way, so their own left and right are swapped.
      const own = (actor.isNear ? -1 : 1) * mirror(actor.left);
      actor.vx += (step / Math.max(dt, 0.001) / moveSpeed - actor.vx) * Math.min(1, dt * 14);
      const toBallX = sim.ball.pos.x - actor.pos.x, toBallZ = Math.abs(sim.ball.pos.z - actor.pos.z) + 1.5;
      SH.toon.animate(actor.char.body, {
        dt, side: actor.vx * own, ahead: 0, twist: actor.twist,
        mood: actor.mood === 'ready' && Math.abs(actor.vx) > 0.1 ? '' : actor.mood,
        lookY: Math.max(-0.8, Math.min(0.8, Math.atan2(toBallX * own, toBallZ))),
        lookX: Math.max(-0.5, Math.min(0.3, -Math.atan2(sim.ball.pos.y - 2.2, toBallZ))),
      });
      actor.lift = actor.char.body.group.position.y;
      if (sim.phase === 'over' && actor.mood === 'win') {
        // Turns to the camera, racket in the air.
        const at = winnerView(actor), root = actor.char.root, turn = Math.min(1, dt * 5);
        let by = Math.atan2(at.x - actor.pos.x, at.z - actor.pos.z) - root.rotation.y;
        by = Math.atan2(Math.sin(by), Math.cos(by));
        root.rotation.y += by * turn;
        const arm = actor.char.armPivot.rotation;
        arm.x += (-2.2 - arm.x) * turn;
        arm.y += (0.35 - arm.y) * turn;
        arm.z = Math.sin(performance.now() / 110) * 0.18;
      }

      // AI serve & return
      if (actor.isBot && !sim.finished) {
        if (sim.phase === 'serve_wait' && sim.serverId === actor.id) {
          sim.aiServeDelay -= dt;
          if (sim.aiServeDelay <= 0) startServeToss();
        } else if (sim.phase === 'serve_toss' && sim.serverId === actor.id && sim.ball.vel.y < 0 && sim.ball.pos.y <= 2.6) {
          handlePlayerSwing(actor.id, { speed: 1.1, shotType: 'topspin', dirX: (Math.random() - 0.5) * 0.8 });
        } else if (sim.phase === 'rally' && sim.ball.lastHitter !== actor.id) {
          // Once per incoming shot the AI decides whether it gets to it: fast and heavily spun
          // balls are missed more often, so a good human shot can win the point outright.
          if (actor.readSerial !== sim.ball.shotSerial) {
            actor.readSerial = sim.ball.shotSerial;
            actor.willMiss = Math.random() < botMissChance(sim.ball);
          }
          const dz = Math.abs(sim.ball.pos.z - actor.pos.z);
          if (dz < 1.9 && sim.ball.bounces <= 1 && !actor.willMiss) {
            const h = sim.ball.pos.y;
            const r = Math.random();
            const shotType = h > 1.6 ? (r > 0.5 ? 'smash' : 'lob')
              : h < 0.7 ? (r > 0.45 ? 'slice' : 'topspin')
                : (r > 0.85 ? 'lob' : r > 0.6 ? 'flat' : r > 0.4 ? 'slice' : 'topspin');
            handlePlayerSwing(actor.id, {
              speed: 1.0 + Math.random() * 0.2,
              shotType,
              side: wingFor(actor, sim.ball.pos.x),
              lift: shotType === 'lob' ? 0.9 : shotType === 'slice' ? -0.4 : (Math.random() - 0.3) * 0.6,
              dirX: (Math.random() - 0.5) * 1.4,
            });
          }
        }
      }
    }

    // Ball physics
    if (sim.phase === 'serve_toss') {
      sim.ball.vel.y += TOSS_GRAVITY * dt;
      sim.ball.pos.addScaledVector(sim.ball.vel, dt);
      if (sim.ball.pos.y <= 0.18) {
        // Missed the toss: say so instead of silently starting over.
        showCallout('TOSS AGAIN', 'Swing while the ball is up');
        sendToPhone(sim.serverId, { type: 'haptic', kind: 'fault' });
        sim.phase = 'serve_wait';
        resetForNextPoint(lastMsg || { players: pIds, serverId: sim.serverId, pointSerial: sim.pointSerial });
      }
    } else if (sim.phase === 'rally') {
      const steps = physicsSteps(dt);
      for (let i = 0; i < steps && sim.phase === 'rally'; i++) stepRally(dt / steps, p1, p2);
    }

    threeApp.ballMesh.position.copy(sim.ball.pos);
    moveCamera(dt, p1, p2);
    const inPlay = sim.phase === 'rally' || sim.phase === 'serve_toss';
    threeApp.arena.update(dt, {
      players: threeApp.actorList || (threeApp.actorList = Object.values(sim.actors)),
      ball: sim.ball.pos, rings: threeApp.rings, trail: inPlay, camera: threeApp.camera,
    });

    const now = performance.now();
    threeApp.renderer.render(threeApp.scene, threeApp.camera);
    threeApp.governor.tick(now - threeApp.lastDrawnAt);
    threeApp.lastDrawnAt = now;
  }

  function winnerView(actor) {
    return { x: actor.pos.x + 7.2, y: 2.9, z: actor.pos.z - Math.sign(actor.pos.z) * 5.2 };
  }

  /** Follows the rally along the court, leans in on a smash, and goes to the winner at the end. */
  function moveCamera(dt, p1, p2) {
    const cam = threeApp.camera, base = threeApp.base, look = threeApp.look;
    threeApp.punch = Math.max(0, threeApp.punch - dt * 1.9);
    const winner = sim.finished && lastMsg?.winner ? sim.actors[lastMsg.winner] : null;
    let x = CAMERA.x, y = CAMERA.y, z = sim.ball.pos.z * 0.12, lx = CAMERA.lookX, ly = CAMERA.lookY, lz = sim.ball.pos.z * 0.1;
    let ease = Math.min(1, dt * 5);
    if (winner) {
      ({ x, y, z } = winnerView(winner));
      lx = winner.pos.x; ly = 2.5; lz = winner.pos.z;
      ease = Math.min(1, dt * 2.6);
    }
    base.x += (x - base.x) * ease;
    base.y += (y - base.y) * ease;
    base.z += (z - base.z) * ease;
    look.x += (lx - look.x) * ease;
    look.y += (ly - look.y) * ease;
    look.z += (lz - look.z) * ease;
    // The push-in is added on top of the eased path, so it comes at once and fades smoothly.
    cam.position.copy(base).lerp(look, threeApp.punch * threeApp.punch * 0.09);
    cam.lookAt(look);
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

  /** What the stadium board shows; the arena repaints it only when something changed. */
  function updateScoreboard(msg) {
    if (!threeApp) return;
    threeApp.arena.setScore({
      players: msg.players.map((id, i) => ({
        id,
        name: nameFor(id, msg),
        face: SH.avatarDataUrl ? SH.avatarDataUrl(avatarFor(id, msg)) : null,
        color: i === 0 ? '#38bdf8' : '#fb7185',
        points: String(msg.pointLabels?.[id] || '0'),
        games: msg.games?.[id] || 0,
        serving: msg.serverId === id,
        winner: msg.phase === 'finished' && msg.winner === id,
      })),
    });
  }

  function renderTennisTv(msg) {
    lastMsg = msg;
    const content = document.getElementById('gameContent');
    if (!content) return;

    if (!content.querySelector('.tn-tv')) {
      content.innerHTML = '<div class="tn-tv"><div id="tnStage" class="tn-stage"></div></div>';

      const stage = document.getElementById('tnStage');
      const loadThree = (typeof SH !== 'undefined' && SH.loadThree)
        ? SH.loadThree
        : () => (window.THREE ? Promise.resolve(window.THREE) : import('/vendor/three/three.module.min.js').then(m => (window.THREE = m)));
      loadThree().then(THREE => {
        if (!document.getElementById('tnStage')) return;
        initThreeScene(THREE, stage, msg);
        startLoop();
        (msg.players || []).forEach(link.connect);
      }).catch(err => {
        if (stage) stage.innerHTML = `<div style="padding:24px;color:#fda4af;font-weight:700">Failed to load 3D court: ${escapeHtml(err?.message || String(err))}</div>`;
      });
    }

    if (sim) {
      const justFinished = msg.phase === 'finished' && !sim.finished;
      sim.finished = msg.phase === 'finished';
      if (justFinished) {
        window.SH_TENNIS_AUDIO?.gameWin();
        for (const a of Object.values(sim.actors)) a.mood = a.id === msg.winner ? 'win' : 'lose';
        sim.phase = 'over'; // no more serves or rallies; only the celebration runs
        const best = sim.actors[msg.winner];
        if (threeApp && best) {
          const at = winnerView(best);
          threeApp.arena.champion(nameFor(best.id, msg), best.pos, at);
          threeApp.arena.cheer(3);
          threeApp.ballMesh.visible = false;
        }
      }
    }
    updateScoreboard(msg);
  }

  function cleanupTennis() {
    if (rafId !== null) { cancelAnimationFrame(rafId); rafId = null; }
    if (resizeHandler) { window.removeEventListener('resize', resizeHandler); resizeHandler = null; }
    link.close();
    wait?.close();
    wait = null;
    SH.stage3d.dispose(threeApp);
    threeApp?.arena.dispose();
    threeApp = null;
    sim = null;
    lastMsg = null;
  }

  SH.registerGame('tennis', {
    render: renderTennisTv,
    onLeave: cleanupTennis,
    onMute(muted) { window.SH_TENNIS_AUDIO?.setMuted(muted); },
    onRtcSignal(msg) {
      const fromId = msg.fromPlayerId;
      const sig = msg.signal;
      if (!fromId || !sig || (sig.getReady && !wait) || wait?.signal(fromId, sig)) return;
      if (sig.tnSwing) { if (link.accept(fromId, sig.iid)) handlePlayerSwing(fromId, sig.tnSwing); return; }
      if (sig.tnToss) { if (link.accept(fromId, sig.iid)) handlePlayerToss(fromId); return; }
      link.signal(fromId, sig);
    },
    immersive: true,
    alwaysScoreboard: true,
    scoreboard(msg, { names }) {
      const games = msg.games || {};
      const ids = (msg.players || Object.keys(msg.scores || {})).slice().sort((a, b) => (games[b] || 0) - (games[a] || 0));
      const entries = ids.map((id, i) => ({
        id,
        name: names[id] || nameFor(id, msg),
        valueText: `${games[id] || 0} G · ${msg.pointLabels?.[id] || '0'}`,
        rank: i + 1,
      }));
      return { entries, roundLabel: `Best of ${msg.bestOf || 3}` };
    },
  });
})();
