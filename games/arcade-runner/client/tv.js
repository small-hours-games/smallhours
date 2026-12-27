// Midnight Runner on the TV: the runners, the camera, the calls, the sounds, and the way to the
// phones and the server. The race itself (road, obstacles, lives, points, AI) is in lib/race.js;
// the road, the city and everything pooled in lib/world.js; the runners' bodies in
// tv-lib/figures.js; the messages for the phones in tv-lib/wire.js.
//
// The TV runs the race and tells the server how it stands every two seconds (raceProgress) and how
// it ended (reportRaceEnd). A TV that is loaded again picks the race up from the last of those.
(function () {
  'use strict';

  const { createRace, tick: tickRace, command, zOf, rank, snapshot, restore, retire, LANE_W, T } = window.SH_RUNNER_RACE;
  const WIRE = window.SH_RUNNER_WIRE;
  const CAMERA = { y: 7.1, z: 10.6, fov: 58, lookY: 1.5, lookZ: -24 };
  // The winner in the middle with the next two beside: x, z of each place.
  const PODIUM = [[0, 0], [-2.4, -1], [2.4, -1.2]];
  const PODIUM_CAM = { x: 0.9, y: 3.3, z: 8.8, lookY: 3.1, fov: 46 };

  const CHECKPOINT_S = 2.0;     // how often the server hears how the race stands
  const RESULT_RETRY_S = 1.5;
  const RESUME_FROM_M = 30;     // a checkpoint this far in is worth picking up
  const STATE_S = 0.12;         // how often each phone's state is looked at
  // A quiet phone asks again after 2.5 s without a state (phone.js), so the idle one comes before that.
  const DC_IDLE_S = 1.0, WS_CHANGE_S = 0.5, WS_IDLE_S = 2.0;
  const WS_MAX_PER_S = 24;      // the server takes 30 messages a second from one page
  const STAGGER_MS = 250;       // between the first offers to the phones
  const REELS = 1.0;            // of the time nothing can hurt a runner: seen whole first, blinking after
  const RUN_OUT_S = 1.3;        // after the line they run on for a moment, then the three stand still
  const BOARD_S = 2.0;          // the results come this long after the end
  const FANFARE_MS = 900;
  const GOLD = '#facc15', SKY = '#38bdf8', ROSE = '#fb7185', GREEN = '#4ade80';
  const CONFETTI = [0x38bdf8, 0xa78bfa, 0xfb7185, 0xfacc15];
  const MILESTONE = { 25: trKey('Quarter way'), 50: trKey('Halfway!'), 75: trKey('Last quarter') };

  let sim = null;
  let lastMsg = null;
  let rafId = null;
  let threeApp = null;
  let resizeHandler = null;
  let timers = [];
  let wsSecond = 0, wsCount = 0;

  const own = (o, k) => (o && Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined);
  const isBotId = id => String(id).startsWith('bot_');

  function avatarFor(id, msg) {
    if (isBotId(id)) {
      return (typeof SH !== 'undefined' && SH.aiPersona && (SH.aiPersona(id) || {}).avatar) || '\u{1F916}';
    }
    return (state.playerAvatars || msg?.playerAvatars || {})[id] || '\u{26A1}';
  }

  function nameFor(id, msg) {
    if (isBotId(id)) {
      return (typeof SH !== 'undefined' && SH.aiPersona && (SH.aiPersona(id) || {}).name) || 'Cyber Bot';
    }
    return (state.playerNames || msg?.playerNames || {})[id] || tr('Runner');
  }

  // ---- Sound: every call goes through here, so a missing or broken sound never stops the race.
  const SND = { bot: false, pan: 0, combo: 0, high: false, index: 0 };
  function snd(name, arg) {
    const audio = window.SH_RUNNER_AUDIO, f = audio && audio[name];
    if (typeof f !== 'function') return;
    try { f.call(audio, arg); } catch { /* sound is never worth a stopped race */ }
  }
  /** Who makes the sound: AI runners are quiet, and a runner on the left sounds from the left. */
  function by(r) {
    SND.bot = !!r.isBot;
    SND.pan = Math.max(-1, Math.min(1, r.lane / 2));
    SND.combo = r.combo || 0;
    SND.high = false;
    SND.index = 0;
    return SND;
  }

  // ---- To the server and the phones
  /** Everything the TV sends is counted; states wait when the second is nearly full. */
  function wsSend(msg, isState) {
    const now = performance.now();
    if (now - wsSecond >= 1000) { wsSecond = now; wsCount = 0; }
    if (isState && wsCount >= WS_MAX_PER_S) return false;
    wsCount += 1;
    send(msg);
    return true;
  }

  const link = SH.tvLink({
    label: 'runner-input',
    onMessage(id, d) { if (d && d.cmd && link.accept(id, d.iid)) handleRunnerCmd(id, d.cmd); },
  });

  function handleRunnerCmd(playerId, cmd) {
    if (sim && sim.ticking && !sim.podium) command(sim.race, playerId, cmd);
  }

  const overWs = (id, payload) => ({ type: 'RTC_SIGNAL', toPlayerId: id, signal: { rnTv: payload } });

  /** Something that just happened to one runner. Small things go on the fast channel only. */
  function tell(r, kind, extra, fastOnly) {
    if (!sim || !r || !r.tx) return;
    const ev = WIRE.eventOf(sim.run, ++sim.evId, kind, extra);
    link.send(r.id, ev);
    if (!fastOnly) wsSend(overWs(r.id, ev), false);
  }

  function tellAll(kind, extra) {
    if (!sim || !sim.people.length) return;
    const ev = WIRE.eventOf(sim.run, ++sim.evId, kind, extra);
    for (const r of sim.people) {
      link.send(r.id, ev);
      wsSend(overWs(r.id, ev), false);
    }
  }

  /** How each person stands: on the fast channel whenever it changes, over the WebSocket seldom. */
  function sendStates() {
    const t = sim.clock, people = sim.people;
    for (let i = 0; i < people.length; i++) {
      const r = people[i], x = r.tx;
      WIRE.stateOf(sim.race, r, sim.run, ++x.v, x.cur);
      if ((x.dcAt < 0 || t - x.dcAt >= DC_IDLE_S || WIRE.fastChanged(x.cur, x.dc)) && link.send(r.id, x.cur)) {
        WIRE.copy(x.cur, x.dc);
        x.dcAt = t;
      }
      const due = x.wsAt < 0 || t - x.wsAt >= WS_IDLE_S || (t - x.wsAt >= WS_CHANGE_S && WIRE.slowChanged(x.cur, x.ws));
      if (due && wsSend(overWs(r.id, x.cur), true)) {
        WIRE.copy(x.cur, x.ws);
        x.wsAt = t;
      }
    }
  }

  /** A phone asks how it stands (it has just loaded, or heard nothing for a while): at once, on both lines. */
  function hello(r) {
    const x = r.tx;
    WIRE.stateOf(sim.race, r, sim.run, ++x.v, x.cur);
    if (link.send(r.id, x.cur)) { WIRE.copy(x.cur, x.dc); x.dcAt = sim.clock; }
    if (wsSend(overWs(r.id, x.cur), true)) { WIRE.copy(x.cur, x.ws); x.wsAt = sim.clock; }
  }

  function sendProgress() {
    sim.checkAt = sim.clock + CHECKPOINT_S;
    wsSend({ type: 'GAME_ACTION', action: { type: 'raceProgress', seq: ++sim.seq, distance: Math.round(sim.race.distance), ...snapshot(sim.race) } }, false);
  }

  /** The TV tells the server itself (manifest hostActions), and again until the finished state comes back. */
  function sendResult() {
    sim.resultAt = sim.clock + RESULT_RETRY_S;
    wsSend({ type: 'GAME_ACTION', action: { type: 'reportRaceEnd', ...sim.result } }, false);
  }

  function makeResult() {
    if (sim.result || sim.done) return;
    sim.result = snapshot(sim.race);
    sendResult();
  }

  // ---- The runners
  // The runner is the avatar the player picked, seen from behind: tails, wings, ears and spikes
  // are what tell the runners apart. AI runners are their own show robot, as in Tennis.
  const castOf = (players, msg) => players.map(id => ({
    avatar: avatarFor(id, msg),
    persona: isBotId(id) ? nameFor(id, msg) : null,
  }));

  /** A finished message may come without the players: then whoever it names. */
  function playersOf(msg) {
    if (Array.isArray(msg.players) && msg.players.length) return msg.players.slice();
    if (Array.isArray(msg.ranking) && msg.ranking.length) return msg.ranking.slice();
    if (msg.scores && typeof msg.scores === 'object') return Object.keys(msg.scores);
    return msg.winner != null ? [msg.winner] : [];
  }

  function buildRunner(THREE, scene, who, kind) {
    const color = SH.avatarMeta(who.avatar).rim;
    const body = window.SH_RUNNER_FIGURES.create(THREE, who, kind, color);
    const mark = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 3.2).rotateX(-Math.PI / 2), SH.toon.groundMark(THREE, color));
    mark.position.y = 0.05;
    mark.scale.set(0.8, 1, 0.8);
    mark.renderOrder = 5.5;
    const badge = threeApp.world.createBadge();
    scene.add(body.group, mark, badge.group);
    return {
      body, mark, badge, color, glow: 0, slot: -1,
      at: { x: 0, y: 0, z: 0, up: 0, vx: 0, pace: 0, rate: 1, mood: '', jumping: false, front: false },
    };
  }

  const SPOT = { x: 0, y: 0, z: 0 };
  function sparks(x, y, z, colorHex, count) {
    if (!threeApp) return;
    SPOT.x = x; SPOT.y = y; SPOT.z = z;
    threeApp.sparks.burst(SPOT, colorHex, count || 12, 8, 5, 12);
  }

  function initThreeScene(THREE, container, msg, first, cast, kinds, players) {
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
    scene.add(camera);            // the results board hangs on it

    const world = window.SH_RUNNER_WORLD.createRunnerWorld(THREE, { scene, renderer, laneW: LANE_W, camera });
    threeApp = {
      THREE, scene, camera, renderer, world, governor, lastDrawnAt: 0, shake: 0,
      base: new THREE.Vector3(0, CAMERA.y, CAMERA.z), look: new THREE.Vector3(0, CAMERA.lookY, CAMERA.lookZ),
      sparks: S.createSparkPool(THREE, scene, 96, new THREE.OctahedronGeometry(0.11, 0), { glow: true }),
    };

    const finished = msg.phase === 'finished';
    const lengthM = Number(first.lengthM || msg.lengthM) || 2400;
    const race = createRace(players, { on: onRace, length: lengthM });
    const seq = msg.progress && Number.isInteger(msg.progress.seq) ? msg.progress.seq : 0;
    sim = {
      race, runners: race.runners, list: race.list, people: [], players, lengthM, signRows: [],
      run: Math.random().toString(36).slice(2, 8).padEnd(6, '0'), seq, evId: 0,
      clock: 0, stateAt: 0, checkAt: 0, windAt: 0, noteN: -1, dz: 0, kick: 0,
      ticking: !finished, result: null, resultAt: 0, done: false, doneMsg: null,
      won: null, podium: false, podiumAt: 0, boardAt: 0, boarded: false, sang: false,
      confetti: 0, confettiAt: 0, warm: 2, warmAt: 0.5,
    };
    players.forEach((id, i) => {
      const r = race.runners[id], name = nameFor(id, msg);
      r.rig = buildRunner(THREE, scene, cast[i], kinds[i]);
      r.fall = r.sideX = r.backZ = r.stack = 0;
      // What this phone was last told, on each line; nothing for an AI runner.
      r.tx = r.isBot ? null : { v: 0, cur: {}, dc: {}, ws: {}, dcAt: -1, wsAt: -1 };
      r.rig.body.group.position.set(r.x, 0, 0);
      if (!r.isBot) sim.people.push(r);
      world.addName(id, name);
      sim.signRows.push({ id, name, face: SH.avatarDataUrl ? SH.avatarDataUrl(cast[i].avatar) : null, color: r.rig.color, out: false });
    });
    world.setPlayers(sim.signRows);
    window.__runner = { get sim() { return sim; }, get app() { return threeApp; } };

    // Compile every shader and send every picture to the chip now: the first gem, the finish gate
    // and the results must not make the race stutter. The winner's fine meshes are in that picture too.
    warmFrame(true);

    if (finished) {
      onFinished(msg);                            // loaded into a race that is already over
    } else if (msg.phase === 'playing' && msg.progress && msg.progress.distance >= RESUME_FROM_M) {
      restore(race, { distance: msg.progress.distance, scores: msg.scores, stats: msg.stats });
      applyForfeits(msg);
    } else {
      world.call(tr('Jump when you are ready!'), SKY, 60);
      applyForfeits(msg);
    }
    updateSigns();

    resizeHandler = () => {
      if (threeApp) S.fit(threeApp.renderer, threeApp.camera, container, threeApp.governor.pixels());
    };
    window.addEventListener('resize', resizeHandler);
  }

  /** One picture with everything in it that waits hidden. Nobody sees it: the real frame is drawn right after. */
  function warmFrame(compile) {
    const { renderer, scene, camera, world } = threeApp, list = sim.list;
    for (let i = 0; i < list.length; i++) list[i].rig.body.showAll(true);
    world.warm(true);
    if (compile) renderer.compile(scene, camera);
    renderer.render(scene, camera);
    world.warm(false);
    for (let i = 0; i < list.length; i++) list[i].rig.body.showAll(false);
  }

  /** What happens in the race, seen and heard, and told to the phones. */
  function onRace(what, r, it) {
    if (!threeApp || !sim) return;
    const world = threeApp.world;
    switch (what) {
      case 'spawn':
        it.mesh = world.take(it.type, it.idx);
        it.mesh.rotation.set(0, 0, 0);
        placeItem(it);
        break;
      case 'gone':
        if (it.mesh) { world.give(it.type, it.mesh); it.mesh = null; }
        break;
      case 'ready':
        snd('ready', by(r));
        sparks(r.x, 2, 0, 0x4ade80);
        updateSigns();
        break;
      case 'count':
        world.call(String(it), GOLD, 1, true);
        snd('count', it);
        tellAll('count', { n: it });
        updateSigns();
        break;
      case 'go':
        world.call(tr('Go!'), GREEN, 0.8, true);
        snd('go');
        tellAll('go');
        sim.kick = 0.4;
        sendProgress();
        break;
      case 'jump': snd('jump', by(r)); break;
      case 'lane': snd('lane', by(r)); break;
      case 'land': snd('land', by(r)); break;
      case 'blocked':
        r.rig.body.jolt(0.3, Math.sign(r.lane * LANE_W - r.x));
        snd('bump', by(r));
        tell(r, 'bump');
        break;
      case 'bump': {                               // r was shoved by `it`
        r.rig.body.jolt(0.55, Math.sign(r.x - it.x) || 1);
        const o = by(r);
        o.bot = r.isBot && it.isBot;               // heard when a person is in it
        snd('bump', o);
        sparks((r.x + it.x) / 2, r.y + 1.4, 0, 0xffffff);
        if (!it.isBot) world.pop(it.x, it.y + 3.6, 0.3, '+50', GOLD);
        tell(r, 'bump');
        tell(it, 'shove');
        break;
      }
      case 'bounce':
        snd('bounce', by(r));
        sparks(r.x, 0.6, 0, 0x4ade80);
        tell(r, 'bounce', undefined, true);
        break;
      case 'stumble':
        r.rig.body.jolt(0.6, 0);
        snd('stumble', by(r));
        tell(r, 'stumble');
        break;
      case 'hit':
        if (!r.isBot) threeApp.shake = 1;
        r.rig.body.jolt(1, 0);
        sparks(r.x, r.y + 0.9, 0, 0xfb7185);
        sparks(r.x + r.sideX, r.y + 3.2 + r.stack, 0.2, 0xff5f78, 4);   // a heart pops off the badge
        snd('hit', by(r));
        tell(r, 'hit');
        break;
      case 'down':
        r.fall = 0;
        if (!r.isBot) world.call(tr('is down'), ROSE, 0, false, r.id);
        snd('knockdown', by(r));
        tell(r, 'down', { n: 3 });
        break;
      case 'up':
        r.fall = 0;
        r.backZ = 9;                               // it runs back in from behind
        r.rig.body.rise();
        snd('respawn', by(r));
        tell(r, 'up');
        break;
      case 'gem': {
        sparks(r.x, r.y + 1.0, 0, 0x38bdf8, r.isBot ? 6 : 12);
        if (!r.isBot) world.pop(r.x + r.sideX, r.y + 3.5, 0.3, it && it.high ? '+100' : '+50', SKY);
        const o = by(r);
        o.high = !!(it && it.high);
        snd('gem', o);
        tell(r, 'gem', undefined, true);
        break;
      }
      case 'letter': {
        sparks(r.x, r.y + 1.1, 0, 0xfacc15);
        if (!r.isBot) world.pop(r.x + r.sideX, r.y + 3.5, 0.3, '+150', GOLD);
        const o = by(r);
        o.index = it.idx | 0;
        snd('letter', o);
        tell(r, 'letter', { idx: it.idx | 0 });
        break;
      }
      case 'word':
        sparks(r.x, r.y + 1.1, 0, 0xfacc15);
        sparks(r.x, r.y + 1.8, 0, 0xffffff);
        world.pop(r.x + r.sideX, r.y + 3.5, 0.3, '+650', GOLD);
        world.call(tr('spells HOURS!'), GOLD, 0, false, r.id);
        snd('wordComplete', by(r));
        tell(r, 'word');
        break;
      case 'powerEnd':
        snd('powerEnd', by(r));
        tell(r, 'powerEnd');
        break;
      case 'smash':
        sparks(it.x ?? it.lane * LANE_W, r.y + 0.8, -0.4, 0xff8a3c);
        if (!r.isBot) world.pop(r.x + r.sideX, r.y + 3.5, 0.3, '+25', '#ff8a3c');
        snd('smash', by(r));
        tell(r, 'smash', undefined, true);
        break;
      case 'milestone':
        world.call(tr(MILESTONE[it] || ''), SKY);
        snd('milestone');
        break;
      case 'sprint':
        world.call(tr('Final sprint!'), ROSE);
        snd('sprint');
        break;
      case 'finish': {
        world.call(tr('Finish!'), GOLD, 1.2, true);
        makeResult();
        let of = 0;
        for (let i = 0; i < sim.list.length; i++) if (sim.list[i].alive) of += 1;
        for (const p of sim.people) tell(p, 'finish', { place: p.place, of });
        celebrate(rank(sim.race), true);
        break;
      }
      case 'retire': {
        r.fall = 0;
        const row = sim.signRows[sim.list.indexOf(r)];
        if (row) row.out = true;
        world.setPlayers(sim.signRows);
        break;
      }
      case 'over':                                 // the finale ran out, or everybody left
        returnItems();
        sim.ticking = false;
        makeResult();
        if (!sim.won) celebrate(rank(sim.race), false);
        break;
    }
  }

  function placeItem(it) {
    const m = it.mesh;
    if (!m) return;
    m.visible = it.active;
    const z = zOf(sim.race, it);
    // A wall that is behind the runners would stand right in front of the camera: it sinks away.
    const y = it.type === 'barrel' ? 0.55 : it.type === 'wall' ? -Math.max(0, z - 0.8) * 1.6 : it.type === 'finish' ? 0 : it.y;
    m.position.set(it.x ?? it.lane * LANE_W, y, z);
    // And the finish gate lifts over the camera once the runners are through; its line stays on the road.
    if (it.type === 'finish') m.children[0].position.y = Math.max(0, z - 1) * 1.6;
  }

  function moveItems(dt) {
    const items = sim.race.items, t = sim.clock;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (!it.mesh) continue;
      placeItem(it);
      if (it.type === 'gem') it.mesh.rotation.y += dt * 2.6;
      else if (it.type === 'letter') it.mesh.rotation.y = Math.sin(t * 2.6 + it.id) * 0.5;   // it sways: a letter must never be read mirrored
      else if (it.rolls) it.mesh.rotation.x += dt * 16;
    }
  }

  function returnItems() {
    const items = sim.race.items, world = threeApp.world;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (it.mesh) { world.give(it.type, it.mesh); it.mesh = null; }
    }
  }

  // ---- The end
  function singFinish() {
    if (sim.sang) return;
    sim.sang = true;
    snd('wind', 0);
    snd('finish');
    timers.push(setTimeout(() => snd('fanfare'), FANFARE_MS));
    sim.confetti = 8;                              // 12 sparks every 0.3 s for 2.4 s
    sim.confettiAt = 0;
  }

  /** Out of the race: the TV took it out, or the server says so (a TV that was loaded after the end). */
  function gaveUp(r) {
    const gone = sim.doneMsg && sim.doneMsg.forfeited;
    return !r.alive || (Array.isArray(gone) && gone.includes(r.id)) || (sim.doneMsg && sim.doneMsg.surrenderedBy === r.id);
  }

  /** Once per race, from the race's own end or the server's, whichever comes first. order: ids, best first. */
  function celebrate(order, runOut) {
    if (!sim || sim.won) return;
    sim.won = order;
    for (let i = 0; i < order.length && i < PODIUM.length; i++) {
      const r = own(sim.runners, order[i]);
      if (r && (i === 0 || !gaveUp(r))) r.rig.slot = i;   // whoever gave up does not stand beside the winner
    }
    updateSigns(true);
    singFinish();
    sim.boardAt = sim.clock + BOARD_S;
    if (runOut && sim.ticking) sim.podiumAt = sim.clock + RUN_OUT_S;
    else stand();
  }

  /** The race is put away and the best three stand still, facing the camera. */
  function stand() {
    if (sim.podium) return;
    sim.podium = true;
    sim.ticking = false;
    returnItems();
    const world = threeApp.world, best = own(sim.runners, sim.won[0]);
    for (let i = 0; i < sim.list.length; i++) {
      const r = sim.list[i];
      r.flash = 0;
      if (r.rig.slot < 0) continue;
      r.rig.body.rise();
      r.rig.at.x = r.x + r.sideX;
      r.rig.at.z = r.backZ;
    }
    if (best) {
      best.rig.body.win();
      world.champion(best.id, PODIUM[0][0], 3.25, 0.6);
    } else {
      world.call(tr('Race over'), GOLD, 60);
    }
  }

  /** The server says the game is over. It may say so more than once. */
  function onFinished(msg) {
    if (!sim || sim.done) return;
    sim.done = true;                               // no more result retries
    sim.doneMsg = msg;
    // The server's numbers are the ones that count, also for a TV that was loaded after the end.
    for (let i = 0; i < sim.list.length; i++) {
      const r = sim.list[i], v = own(msg.scores, r.id);
      if (typeof v === 'number' && Number.isFinite(v)) r.score = v;
    }
    if (sim.won) updateSigns(true);
    if (!sim.won) celebrate(WIRE.orderFrom(msg, rank(sim.race)), false);
    // A race that ended at the line runs out by itself; one that the server ended stops here.
    if (sim.race.phase !== 'finale') stand();
    // Somebody gave up: the server ended it from its last checkpoint and sent the TV no numbers. The
    // board shows the TV's own, so each phone hears them once more and both screens say the same.
    if (!msg.scores && sim.clock > 0) for (let i = 0; i < sim.people.length; i++) hello(sim.people[i]);
  }

  /** Whoever left the room or gave up is taken out of the race at once. */
  function applyForfeits(msg) {
    const gone = msg.forfeited;
    if (!sim || !Array.isArray(gone)) return;
    for (let i = 0; i < gone.length; i++) {
      const r = own(sim.runners, gone[i]);
      if (r && r.alive) retire(sim.race, r.id);
    }
  }

  function showResults() {
    sim.boarded = true;
    const msg = sim.doneMsg || {}, rows = [];
    const num = (v, or) => (typeof v === 'number' && Number.isFinite(v) ? v : or);
    for (const id of sim.won) {
      const r = own(sim.runners, id);
      if (!r) continue;
      const st = own(msg.stats, id) || {};
      rows.push({
        id, name: nameFor(id, lastMsg), color: r.rig.color, bot: r.isBot, win: id === sim.won[0], out: gaveUp(r),
        score: num(own(msg.scores, id), Math.min(T.MAX_SCORE, Math.round(r.score))),
        gems: num(st.gems, r.gems), words: num(st.words, r.words), kos: num(st.kos, r.kos), best: num(st.best, r.best),
      });
    }
    threeApp.world.showBoard(rows, sim.people.length === 1 ? tr('You ran {n} m', { n: Math.round(Math.min(sim.lengthM, sim.race.distance)) }) : '');
  }

  // ---- One frame
  const running = () => sim.ticking && (sim.race.phase === 'run' || sim.race.phase === 'finale');
  /** 0 at the start, 1 at top speed. */
  const fast = () => Math.max(0, Math.min(1, (sim.race.speed - T.SPEED_MIN) / (T.SPEED_MAX - T.SPEED_MIN)));

  function stepSimulation(dt) {
    if (!sim || !threeApp) return;
    const race = sim.race;
    sim.clock += dt;

    if (sim.ticking) {
      tickRace(race, dt);                          // also through the finale: the road and what is on it move as one
      if (sim.ticking) moveItems(dt);
    }
    if (!sim) return;
    if (sim.ticking) sim.dz = race.dz;
    else sim.dz *= Math.max(0, 1 - dt * 3);

    if (race.phase === 'run' && sim.ticking && !sim.result && !sim.done && sim.clock >= sim.checkAt) sendProgress();
    if (sim.result && !sim.done && sim.clock >= sim.resultAt) sendResult();
    if (sim.won && !sim.podium && sim.clock >= sim.podiumAt) stand();
    if (sim.won && !sim.boarded && sim.clock >= sim.boardAt) showResults();
    if (sim.confetti > 0 && (sim.confettiAt -= dt) <= 0) {
      sim.confettiAt = 0.3;
      sim.confetti -= 1;
      sparks((Math.random() - 0.5) * 9, 4 + Math.random() * 2, -1 - Math.random() * 2, CONFETTI[sim.confetti % 4], 12);
    }

    threeApp.sparks.update(dt);
    threeApp.world.update(dt, sim.dz, sim.won || !running() ? 0 : fast() + 0.25);
    spreadInLanes(dt);
    for (let i = 0; i < sim.list.length; i++) animateRunner(sim.list[i], dt);
    moveCamera(dt);

    if (sim.clock >= sim.stateAt) {
      sim.stateAt = sim.clock + STATE_S;
      updateSigns();
      if (!sim.podium) glitter();
      sendStates();
    }
    if (sim.clock >= sim.windAt && !sim.won) {
      sim.windAt = sim.clock + 0.25;
      snd('wind', race.phase === 'run' ? fast() : 0);
    }

    // Pictures painted after the fonts came in go to the chip here, before the race, and not in it.
    if (sim.warm > 0 && (sim.warmAt -= dt) <= 0 && race.phase !== 'run') {
      sim.warm -= 1;
      sim.warmAt = 1.2;
      warmFrame(false);
    }

    const now = performance.now();
    threeApp.renderer.render(threeApp.scene, threeApp.camera);
    threeApp.governor.tick(now - threeApp.lastDrawnAt);
    threeApp.lastDrawnAt = now;
  }

  /** A runner in a Rush leaves gold behind. */
  function glitter() {
    const list = sim.list;
    for (let i = 0; i < list.length; i++) {
      const r = list[i];
      if (r.alive && r.down <= 0 && r.power > 0) sparks(r.x + r.sideX, r.y + 1.2, r.backZ + 0.4, 0xfacc15, 2);
    }
  }

  /** Runners may share a lane. Only the picture spreads them out; collisions still use the lane. */
  function spreadInLanes(dt) {
    const list = sim.list, ease = Math.min(1, dt * 9), slow = Math.min(1, dt * 3.2);
    for (let a = 0; a < list.length; a++) {
      const r = list[a];
      if (!r.alive || r.down > 0) continue;
      let i = 0, n = 0;
      for (let b = 0; b < list.length; b++) {
        const o = list[b];
        if (!o.alive || o.down > 0 || o.lane !== r.lane) continue;
        if (b < a) i += 1;
        n += 1;
      }
      r.sideX += ((i - (n - 1) / 2) * (n > 2 ? 0.62 : 0.95) - r.sideX) * ease;
      r.backZ += (i * 1.0 - r.backZ) * (r.backZ > 1.6 ? slow : ease);   // from far behind: it is seen running back in
      r.stack += (i * 0.95 - r.stack) * ease;   // a whole badge, with its combo and letter rows, clear of the one below
    }
  }

  function animateRunner(r, dt) {
    const { body, mark, badge, at } = r.rig;
    r.flash = Math.max(0, r.flash - dt * 4);
    body.flash(r.flash * 0.7);

    if (sim.podium) {                              // the best three stand still; the others are gone
      const slot = r.rig.slot;
      badge.group.visible = false;
      mark.visible = body.group.visible = slot >= 0;
      if (slot < 0) return;
      const ease = Math.min(1, dt * 5);
      at.x += (PODIUM[slot][0] - at.x) * ease;
      at.z += (PODIUM[slot][1] - at.z) * ease;
      at.y = at.up = at.vx = at.pace = 0;
      at.rate = 1;
      at.jumping = false;
      at.mood = slot === 0 ? 'win' : 'ready';
      at.front = slot > 0;
      body.move(dt, at);
      mark.position.set(at.x, 0.05, at.z);
      mark.material.uniforms.uLift.value = 0;
      return;
    }

    if (!r.alive || r.down > 0) {                  // knocked down, or out of the race for good
      r.fall += dt;
      mark.visible = badge.group.visible = false;
      body.fall(dt, r.fall, r.x + r.sideX, r.y, false);
      return;
    }

    // Whoever was hit is seen reeling first, and blinks after that for as long as nothing can hurt it.
    body.group.visible = r.invuln <= 0 || r.invuln > REELS || Math.floor(r.invuln * 14) % 2 === 0;
    mark.visible = badge.group.visible = true;
    const phase = sim.race.phase, moving = running(), px = r.x + r.sideX, pz = r.backZ;
    at.x = px; at.y = r.y; at.z = pz;
    at.up = Math.max(0, r.y - r.floor);
    at.vx = r.vx;
    at.jumping = r.jumping;
    at.pace = moving ? 1 : 0;
    at.rate = 0.75 + sim.race.speed * 0.022 * (moving ? 1 : 0.4);
    at.mood = phase === 'count' || (phase === 'ready' && r.ready) ? 'ready' : '';
    at.front = false;
    body.move(dt, at);

    // The ring under a runner: its own colour, gold and wide in a Rush, sky blue while the magnet pulls.
    const glow = r.power > 0 ? 2 : r.magnet ? 1 : 0;
    if (glow !== r.rig.glow) {
      r.rig.glow = glow;
      mark.material.uniforms.uSide.value.set(glow === 2 ? GOLD : glow === 1 ? SKY : r.rig.color);
    }
    const size = glow === 2 ? 1.12 : 0.8;
    mark.scale.x += (size - mark.scale.x) * Math.min(1, dt * 8);
    mark.scale.z = mark.scale.x;
    mark.position.set(px, r.floor + 0.05, pz);
    mark.material.uniforms.uLift.value = at.up;
    badge.group.position.set(px, r.y + 2.95 + r.stack, pz + 0.2);
    badge.set(r.lives, r.gems, r.letters, r.combo);
  }

  /** Behind the runners, drifting with the people in the race; wider at speed; round to the winners. */
  function moveCamera(dt) {
    const cam = threeApp.camera, base = threeApp.base, look = threeApp.look;
    // People first; AI runners only when no person is on the road. Whoever is down is not followed.
    let n = 0, mid = 0, up = 0;
    for (let pass = 0; pass < 2 && !n; pass++) {
      const list = pass ? sim.list : sim.people;
      for (let i = 0; i < list.length; i++) {
        const r = list[i];
        if (!r.alive || r.down > 0) continue;
        n += 1; mid += r.x; up += r.floor;
      }
    }
    if (n) { mid /= n; up /= n; }
    sim.kick = Math.max(0, sim.kick - dt);
    let x = mid * 0.3, y = CAMERA.y + up * 0.45, z = CAMERA.z, lx = mid * 0.18, ly = CAMERA.lookY, lz = CAMERA.lookZ;
    let fov = CAMERA.fov + fast() * 9 - sim.kick * 10;   // a squeeze of 4 degrees at "Go!"
    let ease = Math.min(1, dt * 3.2);
    if (sim.podium) {
      x = PODIUM_CAM.x; y = PODIUM_CAM.y; z = PODIUM_CAM.z;
      lx = 0; ly = PODIUM_CAM.lookY; lz = 0;
      fov = PODIUM_CAM.fov;
      ease = Math.min(1, dt * 2.8);
    }
    base.x += (x - base.x) * ease; base.y += (y - base.y) * ease; base.z += (z - base.z) * ease;
    look.x += (lx - look.x) * ease; look.y += (ly - look.y) * ease; look.z += (lz - look.z) * ease;
    threeApp.shake = Math.max(0, threeApp.shake - dt * 3);
    const k = threeApp.shake * threeApp.shake * 0.16, t = sim.clock;
    cam.position.set(base.x + Math.sin(t * 61) * k, base.y + Math.sin(t * 53) * k, base.z);
    cam.lookAt(look);
    if (Math.abs(cam.fov - fov) > 0.01) {
      cam.fov += (fov - cam.fov) * (sim.kick > 0 ? Math.min(1, dt * 12) : ease);
      cam.updateProjectionMatrix();
    }
  }

  /** The sign over the horizon: scores, places and the way to the line. Text is only made when it changes. */
  function updateSigns(last) {
    if (!sim || !threeApp || (sim.won && !last)) return;
    const world = threeApp.world, race = sim.race, list = sim.list;
    if (race.phase === 'ready' && !last) {
      for (let i = 0; i < list.length; i++) { world.setScore(i, list[i].ready ? tr('Ready!') : '...'); world.setPlace(i, 0); }
      const n = Math.max(0, Math.ceil(race.left));
      if (n !== sim.noteN) { sim.noteN = n; world.setNote(tr('Starts in {n} s', { n })); }
      return;
    }
    for (let i = 0; i < list.length; i++) {
      const r = list[i];
      world.setScore(i, Math.min(T.MAX_SCORE, Math.round(r.score)));
      world.setPlace(i, r.alive ? r.place : 0);
    }
    if (last) world.setNote(race.phase === 'finale' ? tr('Finish!') : tr('Race over'));
    else world.setSpeed(running() ? Math.round(race.speed * 4) : 0, Math.max(0, Math.round(race.length - race.distance)));
    world.setProgress(race.distance / race.length);
  }

  function startLoop() {
    if (rafId !== null) return;
    let lastT = performance.now();
    const frame = now => {
      const dt = Math.min(0.05, Math.max(0, (now - lastT) / 1000));
      lastT = now;
      rafId = requestAnimationFrame(frame);
      stepSimulation(dt);
    };
    rafId = requestAnimationFrame(frame);
  }

  function renderRunnerTv(msg) {
    lastMsg = msg;
    const content = document.getElementById('gameContent');
    if (!content) return;

    if (!content.querySelector('.rn-tv')) {
      content.innerHTML = `<div class="rn-tv"><div id="rnStage" class="rn-stage"></div><div class="rn-tv-note">${tr('Rolling out the night road…')}</div></div>`;

      const stage = document.getElementById('rnStage');
      const note = content.querySelector('.rn-tv-note');
      const loadThree = (typeof SH !== 'undefined' && SH.loadThree)
        ? SH.loadThree
        : () => (window.THREE ? Promise.resolve(window.THREE) : import('/vendor/three/three.module.min.js').then(m => (window.THREE = m)));
      // Who runs is what the first message says: a later one, such as the end after a surrender, may not name them.
      const figures = window.SH_RUNNER_FIGURES, players = playersOf(msg), cast = castOf(players, msg);
      figures.preload(cast);
      loadThree().then(async THREE => {
        const kinds = await figures.load(THREE, cast);
        if (document.getElementById('rnStage') !== stage || !lastMsg) return;     // everybody left while it loaded
        initThreeScene(THREE, stage, lastMsg, msg, cast, kinds, players);
        note?.remove();
        startLoop();
        // One offer at a time: four at once made the phones' first seconds stutter.
        sim.people.forEach((r, i) => timers.push(setTimeout(() => link.connect(r.id), i * STAGGER_MS)));
      }).catch(err => {
        console.error('[runner] the road could not be built', err);
        if (!note || document.getElementById('rnStage') !== stage) return;
        note.textContent = tr('Could not build the road. Go back to the lobby and try again.');
        note.classList.add('is-error');
        if (!note.parentNode) content.querySelector('.rn-tv')?.appendChild(note);
      });
      return;
    }

    if (!sim) return;                             // still loading: the newest message is used when it is ready
    if (msg.phase === 'finished') onFinished(msg);
    else if (msg.phase === 'playing') applyForfeits(msg);
  }

  function cleanupRunner() {
    if (rafId !== null) { cancelAnimationFrame(rafId); rafId = null; }
    if (resizeHandler) { window.removeEventListener('resize', resizeHandler); resizeHandler = null; }
    for (const t of timers) clearTimeout(t);
    timers = [];
    link.close();
    snd('stop');
    SH.stage3d.dispose(threeApp);
    threeApp?.world.dispose();
    for (const r of sim?.list || []) r.rig?.body.dispose();
    if (window.__runner) delete window.__runner;
    threeApp = null;
    sim = null;
    lastMsg = null;
    wsCount = 0;
  }

  SH.registerGame('runner', {
    figures: '3d',
    render: renderRunnerTv,
    onLeave: cleanupRunner,
    onMute(muted) { snd('setMuted', muted); },
    onRtcSignal(msg) {
      const fromId = msg.fromPlayerId;
      const sig = msg.signal;
      if (!fromId || !sig || !sim) return;
      // Only the people in this race: somebody who came in later watches, and gets no line.
      const r = own(sim.runners, fromId);
      if (!r || !r.tx) return;
      if (sig.rnCmd) { if (link.accept(fromId, sig.iid)) handleRunnerCmd(fromId, sig.rnCmd); return; }
      if (sig.rnHello) { hello(r); return; }
      link.signal(fromId, sig);
    },
    immersive: true,
    endMs: 10000,
    alwaysScoreboard: true,
    scoreboard(msg, { names }) {
      const scores = msg.scores || {}, gone = msg.forfeited || [];
      const points = id => {
        const v = own(scores, id), r = sim && own(sim.runners, id);
        return typeof v === 'number' ? v : r ? Math.min(T.MAX_SCORE, Math.round(r.score)) : 0;
      };
      const out = id => gone.includes(id) || own(msg.stats, id)?.alive === false || (sim ? own(sim.runners, id)?.alive === false : false);
      const known = msg.players || sim?.players || Object.keys(scores);
      const ids = Array.isArray(msg.ranking) && msg.ranking.length
        ? msg.ranking
        : known.slice().sort((a, b) => (out(a) - out(b)) || (points(b) - points(a)));
      const entries = ids.map((id, i) => ({
        id,
        name: names[id] || nameFor(id, msg),
        valueText: `${points(id)} p`,
        rank: i + 1,
        isOut: out(id),
      }));
      return { entries, roundLabel: tr('Night Race') };
    },
  });
})();
