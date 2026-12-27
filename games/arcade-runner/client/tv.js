// Midnight Runner on the TV: the runners, the camera, the calls, the sounds, and the way to the
// phones and the server. The race itself (road, obstacles, lives, points, AI) is in lib/race.js; the
// picture is put together in tv-lib/world.js from the files beside it; the runners' bodies are in
// tv-lib/figures.js, what they stand on at the end in tv-lib/podium.js, the camera in tv-lib/view.js, the messages for the phones in tv-lib/wire.js.
//
// The TV runs the race and tells the server how it stands every two seconds (raceProgress) and how
// it ended (reportRaceEnd). A TV that is loaded again picks the race up from the last of those.
(function () {
  'use strict';

  const { createRace, tick: tickRace, command, zOf, rank, snapshot, restore, retire, LANE_W, T } = window.SH_RUNNER_RACE;
  const WIRE = window.SH_RUNNER_WIRE;

  const CHECKPOINT_S = 2.0;     // how often the server hears how the race stands
  const RESULT_RETRY_S = 1.5;
  const RESUME_FROM_M = 30;     // a checkpoint this far in is worth picking up
  const STATE_S = 0.12;         // how often each phone's state is looked at
  // A quiet phone asks again after 2.5 s without a state (phone.js), so the idle one comes before that.
  const DC_IDLE_S = 1.0, WS_CHANGE_S = 0.5, WS_IDLE_S = 2.0;
  const WS_MAX_PER_S = 24;      // the server takes 30 messages a second from one page
  const STAGGER_MS = 250;       // between the first offers to the phones
  const REELS = 1.0;            // of the time nothing can hurt a runner: seen whole first, blinking after
  const RUN_OUT_S = 1.3;        // after the line they run on for a moment, then they climb the steps
  const BOARD_S = 2.0;          // the results come this long after the end
  const FANFARE_MS = 900;
  const TURN_S = 0.13;          // when the count begins they turn to the road one after the other, this far apart
  const DROP_M = 6.5;           // whoever comes back drops in from this high, out of the top of the picture
  const SIGN_AFTER_S = 0.55;    // the sign that counts a knocked-down runner back in comes when the fall has been seen
  const GOLD = '#facc15', SKY = '#38bdf8', ROSE = '#fb7185', GREEN = '#4ade80';
  const MILESTONE = { 25: 'Quarter way', 50: 'Halfway!', 75: 'Last quarter' };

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
    return (state.playerNames || msg?.playerNames || {})[id] || 'Runner';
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

  function buildRunner(THREE, scene, who, kind, isBot) {
    const color = SH.avatarMeta(who.avatar).rim;
    const body = window.SH_RUNNER_FIGURES.create(THREE, who, kind, color);
    const mark = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 3.2).rotateX(-Math.PI / 2), SH.toon.groundMark(THREE, color));
    mark.position.y = 0.05;
    mark.scale.set(0.8, 1, 0.8);
    mark.renderOrder = 5.5;
    const badge = threeApp.hud.createBadge();
    scene.add(body.group, mark, badge.group);
    // Only people look for themselves on the road; an AI runner is simply back.
    const sign = isBot ? null : window.SH_RUNNER_PODIUM.comeback(THREE, SH.avatarDataUrl ? SH.avatarDataUrl(who.avatar) : null, color);
    if (sign) scene.add(sign.mesh);
    threeApp.bodies.push(body);
    return {
      body, mark, badge, sign, color, slot: -1, fromX: 0, fromY: 0, fromZ: 0, landed: false, drop: 0, dropV: 0, backX: 0, backLane: 0,
      at: { x: 0, y: 0, z: 0, up: 0, vx: 0, pace: 0, rate: 1, mood: '', jumping: false, front: false, greet: false, sorry: false },
    };
  }

  /** Three seconds of a race that nobody sees: the browser reads and compiles that code now, and not in the frame of "Go!". */
  function rehearse(players, length) {
    const race = createRace(players, { on() {}, length });
    race.phase = 'run';
    for (let i = 0; i < 90; i++) tickRace(race, 1 / 30);
  }

  /** Lets the page draw, and hear the server, between two parts of the work. */
  const breath = () => new Promise(go => setTimeout(go, 0));

  /** Builds the stage part by part. False when everybody left meanwhile: cleanupRunner() has put it away then. */
  async function initThreeScene(THREE, container, first, cast, kinds, players, progress) {
    const S = SH.stage3d;
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(58, 16 / 9, 0.5, 260);
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    container.innerHTML = '';
    container.appendChild(renderer.domElement);
    const governor = S.createFrameGovernor(pixels => S.fit(renderer, camera, container, pixels), 1);
    S.fit(renderer, camera, container, governor.pixels());
    // For the few plain materials; road, city and runners bring their own light.
    scene.add(new THREE.HemisphereLight(0xdbeafe, 0x3b3480, 2.2));
    scene.add(camera);            // the results board hangs on it

    const lengthM = Number(first.lengthM || lastMsg.lengthM) || 2400;
    const app = threeApp = { THREE, scene, camera, renderer, world: null, hud: null, view: window.SH_RUNNER_VIEW.create(THREE, camera), governor, lastDrawnAt: 0, bodies: [], podium: null };
    const W = window.SH_RUNNER_WORLD, parts = W.steps(THREE, { scene, renderer, camera, laneW: LANE_W, length: lengthM }), many = W.STEPS + players.length + 7;
    let done = 0;
    const pause = async () => { progress(Math.min(0.99, ++done / many)); await breath(); return threeApp === app; };
    for (let s = parts.next(); ; s = parts.next()) {
      if (s.done) { app.world = s.value; app.hud = app.world.hud; break; }
      if (!await pause()) { parts.return(); return false; }
    }
    const rigs = [];
    app.podium = window.SH_RUNNER_PODIUM.create(THREE, app.world.kit);
    for (let i = 0; i < players.length; i++) {
      if (!await pause()) return false;
      rigs.push(buildRunner(THREE, scene, cast[i], kinds[i], isBotId(players[i])));
    }
    if (!await pause()) return false;
    rehearse(players, lengthM);
    if (!await pause()) return false;
    const world = app.world;
    // Compile every shader and send every picture to the chip now: the first gem, the finish gate and the
    // podium must not make the race stutter. The shaders are made beside the page where the chip can do that.
    showHidden(rigs, true);
    if (renderer.compileAsync) await renderer.compileAsync(scene, camera); else renderer.compile(scene, camera);
    if (threeApp !== app) return false;
    // Then a few things at a time: all geometry and pictures in one frame froze the page.
    const waiting = scene.children.filter(o => o.visible && o !== camera && !o.isLight), some = Math.ceil(waiting.length / 4);
    for (const o of waiting) o.visible = false;
    for (let i = 0; i < waiting.length; i += some) {
      for (let k = i; k < i + some && k < waiting.length; k++) waiting[k].visible = true;
      renderer.render(scene, camera);
      for (let k = i; k < i + some && k < waiting.length; k++) waiting[k].visible = false;
      if (!await pause()) return false;
    }
    for (const o of waiting) o.visible = true;
    showHidden(rigs, false);

    // The newest message counts: a surrender may have come while this was built.
    const msg = lastMsg;
    const finished = msg.phase === 'finished';
    const race = createRace(players, { on: onRace, length: lengthM });
    const seq = msg.progress && Number.isInteger(msg.progress.seq) ? msg.progress.seq : 0;
    sim = {
      race, runners: race.runners, list: race.list, people: [], players, lengthM, signRows: [],
      run: Math.random().toString(36).slice(2, 8).padEnd(6, '0'), seq, evId: 0,
      clock: 0, stateAt: 0, checkAt: 0, windAt: 0, noteN: -1, dz: 0,
      ticking: !finished, result: null, resultAt: 0, done: false, doneMsg: null,
      won: null, podium: false, podiumAt: 0, standAt: 0, standing: 0, boardAt: 0, boarded: false, sang: false,
      warm: 2, warmAt: 0.5,
    };
    players.forEach((id, i) => {
      const r = race.runners[id], name = nameFor(id, msg);
      r.rig = rigs[i];
      r.fall = r.sideX = r.backZ = 0;
      // What this phone was last told, on each line; nothing for an AI runner.
      r.tx = r.isBot ? null : { v: 0, cur: {}, dc: {}, ws: {}, dcAt: -1, wsAt: -1 };
      r.rig.body.group.position.set(r.x, 0, 0);
      if (!r.isBot) sim.people.push(r);
      world.hud.addName(id, name);
      sim.signRows.push({ id, name, face: SH.avatarDataUrl ? SH.avatarDataUrl(cast[i].avatar) : null, color: r.rig.color, out: false });
    });
    world.hud.setPlayers(sim.signRows);
    window.__runner = { get sim() { return sim; }, get app() { return threeApp; } };

    if (finished) {
      onFinished(msg);                            // loaded into a race that is already over
    } else if (msg.phase === 'playing' && msg.progress && msg.progress.distance >= RESUME_FROM_M) {
      restore(race, { distance: msg.progress.distance, scores: msg.scores, stats: msg.stats });
      world.jump(race.distance);
      applyForfeits(msg);
    } else {
      world.hud.call('Jump when you are ready!', SKY, 60);
      applyForfeits(msg);
    }
    updateSigns();

    resizeHandler = () => {
      if (threeApp) S.fit(threeApp.renderer, threeApp.camera, container, threeApp.governor.pixels());
    };
    window.addEventListener('resize', resizeHandler);
    resizeHandler();
    return true;
  }

  /** Everything that waits hidden is shown, or put back out of sight. */
  function showHidden(rigs, on) {
    for (const g of rigs) { g.body.showAll(on); if (g.sign) g.sign.mesh.visible = on; }
    threeApp.podium.warm(on);
    threeApp.world.warm(on);
  }

  /** One picture with everything in it that waits hidden. Nobody sees it: the real frame is drawn right after. */
  function warmFrame() {
    const { renderer, scene, camera } = threeApp, rigs = sim.list.map(r => r.rig);
    showHidden(rigs, true);
    renderer.render(scene, camera);
    showHidden(rigs, false);
  }

  /** What happens in the race: first the picture (every part of it hears everything), then the sound and the phones. */
  function onRace(what, r, it) {
    if (!threeApp || !sim) return;
    const { world, hud, view } = threeApp, things = world.things, body = r && r.rig && r.rig.body;
    if (what === 'spawn') { it.mesh = things.take(it); things.place(it, zOf(sim.race, it), sim.clock, 0); return; }
    if (what === 'gone') { if (it.mesh) { things.give(it.type, it.mesh); it.mesh = null; } return; }
    world.on(what, r, it);
    view.on(what, r, it);
    if (body && body.on) body.on(what, it);
    switch (what) {
      case 'ready': snd('ready', by(r)); updateSigns(); break;
      case 'count':
        hud.call(String(it), GOLD, 1, true);
        snd('count', it);
        tellAll('count', { n: it });
        updateSigns();
        break;
      case 'go':
        hud.call('Go!', GREEN, 0.8, true);
        timers.push(setTimeout(() => snd('go'), 0));   // right after this frame, which has the whole road to lay
        tellAll('go');
        sim.checkAt = sim.clock + 0.25;            // the first checkpoint can wait: this frame has enough to do
        break;
      case 'jump': case 'lane': case 'land': case 'slide': snd(what, by(r)); break;
      case 'near': snd('near', by(r)); tell(r, 'near', undefined, true); break;
      case 'blocked':
        body.jolt(0.3, Math.sign(r.lane * LANE_W - r.x));
        snd('bump', by(r));
        tell(r, 'bump');
        break;
      case 'bump': {                               // r was shoved by `it`
        body.jolt(0.55, Math.sign(r.x - it.x) || 1);
        const o = by(r);
        o.bot = r.isBot && it.isBot;               // heard when a person is in it
        snd('bump', o);
        tell(r, 'bump');
        tell(it, 'shove');
        break;
      }
      case 'bounce': snd('bounce', by(r)); tell(r, 'bounce', undefined, true); break;
      case 'stumble': body.jolt(0.6, 0); snd('stumble', by(r)); tell(r, 'stumble'); break;
      case 'shieldBreak': body.jolt(0.5, 0); snd('shieldBreak', by(r)); tell(r, 'shieldBreak'); break;
      case 'hit': body.jolt(1, 0); snd('hit', by(r)); tell(r, 'hit'); break;
      case 'down':
        r.fall = 0;
        if (!r.isBot) hud.call('is down', ROSE, 0, false, r.id);
        snd('knockdown', by(r));
        tell(r, 'down', { n: 3 });
        break;
      case 'up':
        r.fall = 0;
        r.sideX = r.backZ = 0;
        r.rig.drop = DROP_M;                       // from above, onto the spot its sign has shown
        r.rig.dropV = 0;
        if (r.rig.sign) r.rig.sign.hide();
        body.rise();
        snd('respawn', by(r));
        tell(r, 'up');
        break;
      case 'gem': {
        const o = by(r);
        o.high = !!(it && it.high);
        snd('gem', o);
        tell(r, 'gem', undefined, true);
        break;
      }
      case 'letter': {
        const o = by(r);
        o.index = it.idx | 0;
        snd('letter', o);
        tell(r, 'letter', { idx: it.idx | 0 });
        break;
      }
      case 'word':
        hud.call('spells HOURS!', GOLD, 0, false, r.id);
        snd('wordComplete', by(r));
        tell(r, 'word');
        break;
      case 'power': { const o = by(r); o.what = it.power; snd('power', o); } tell(r, 'power', { what: it.power }); break;
      case 'jetEnd': snd('jetEnd', by(r)); break;
      case 'powerEnd': snd('powerEnd', by(r)); tell(r, 'powerEnd'); break;
      case 'smash': snd('smash', by(r)); tell(r, 'smash', undefined, true); break;
      case 'milestone': hud.call(MILESTONE[it] || '', SKY); snd('milestone'); break;
      case 'sprint': hud.call('Final sprint!', ROSE); snd('sprint'); break;
      case 'finish': {
        hud.call('Finish!', GOLD, 1.2, true);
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
        hud.setPlayers(sim.signRows);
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

  function moveItems(dt) {
    const items = sim.race.items, things = threeApp.world.things;
    for (let i = 0; i < items.length; i++) if (items[i].mesh) things.place(items[i], zOf(sim.race, items[i]), sim.clock, dt);
  }

  function returnItems() {
    const items = sim.race.items, things = threeApp.world.things;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (it.mesh) { things.give(it.type, it.mesh); it.mesh = null; }
    }
  }

  // ---- The end
  function singFinish() {
    if (sim.sang) return;
    sim.sang = true;
    snd('wind', 0);
    snd('jet', 0);
    snd('finish');
    timers.push(setTimeout(() => snd('fanfare'), FANFARE_MS));
    threeApp.world.fx.celebrate(sim);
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
    for (let i = 0; i < order.length && i < window.SH_RUNNER_PODIUM.SPOTS.length; i++) {
      const r = own(sim.runners, order[i]);
      if (r && (i === 0 || !gaveUp(r))) r.rig.slot = i;   // whoever gave up does not stand beside the winner
    }
    updateSigns(true);
    singFinish();
    sim.boardAt = sim.clock + BOARD_S;
    if (runOut && sim.ticking) sim.podiumAt = sim.clock + RUN_OUT_S;
    else stand();
  }

  /** The race is put away; the best three climb the steps, and a fourth stands beside them and claps. */
  function stand() {
    if (sim.podium) return;
    sim.podium = true;
    sim.ticking = false;
    returnItems();
    sim.standAt = sim.clock;
    const hud = threeApp.hud, best = own(sim.runners, sim.won[0]), SPOTS = threeApp.podium.SPOTS;
    for (let i = 0; i < sim.list.length; i++) {
      const r = sim.list[i];
      const g = r.rig, seen = r.alive && r.down <= 0;
      r.flash = r.down = 0;                        // nobody lies on the road any more, also not in the standings
      if (g.sign) g.sign.hide();
      if (g.slot < 0) continue;
      sim.standing = Math.max(sim.standing, g.slot + 1);
      g.body.rise();
      // From where it was seen last; whoever lay on the road jumps in beside its own step
      g.fromX = seen ? r.x + r.sideX : SPOTS[g.slot][0] * 1.4;
      g.fromY = seen ? r.y + g.drop : 0;
      g.fromZ = seen ? r.backZ : 1.5;
      g.drop = 0;
      g.landed = false;
      g.mark.scale.set(0.8, 1, 0.8);
    }
    threeApp.podium.show(Math.min(3, sim.standing));
    if (best) {
      best.rig.body.win();
      hud.champion(best.id);
    } else {
      hud.call('Race over', GOLD, 60);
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
    // Whoever gave up is out in the standings too: the race itself never heard of it when the server ended it.
    for (let i = 0; i < sim.list.length; i++) if (gaveUp(sim.list[i])) sim.signRows[i].out = true;
    threeApp.hud.setPlayers(sim.signRows);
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
    threeApp.hud.showBoard(rows, sim.people.length === 1 ? `You ran ${Math.round(Math.min(sim.lengthM, sim.race.distance))} m` : '');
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
    threeApp.world.update(dt, sim.dz, sim);
    spreadInLanes(dt);
    if (sim.podium) threeApp.podium.update(sim.clock - sim.standAt);
    for (let i = 0; i < sim.list.length; i++) animateRunner(sim.list[i], dt);
    threeApp.view.update(dt, sim, sim.won || !running() ? 0 : fast());

    if (sim.clock >= sim.stateAt) {
      sim.stateAt = sim.clock + STATE_S;
      updateSigns();
      sendStates();
    }
    if (sim.clock >= sim.windAt && !sim.won) {
      sim.windAt = sim.clock + 0.25;
      snd('wind', race.phase === 'run' ? fast() : 0);
      let flying = 0;
      for (let i = 0; i < sim.list.length; i++) if (sim.list[i].jet > 0 && sim.list[i].alive) flying = 1;
      snd('jet', flying);
    }

    // Pictures painted after the fonts came in go to the chip here, before the race, and not in it.
    if (sim.warm > 0 && (sim.warmAt -= dt) <= 0 && race.phase !== 'run') {
      sim.warm -= 1;
      sim.warmAt = 1.2;
      warmFrame();
    }

    const now = performance.now();
    threeApp.renderer.render(threeApp.scene, threeApp.camera);
    threeApp.governor.tick(now - threeApp.lastDrawnAt);
    threeApp.lastDrawnAt = now;
  }

  /** Runners may share a lane. Only the picture spreads them out; collisions still use the lane. A person keeps the
   *  place where things are met, near the camera, and the AI runners go ahead of it and to the sides: nobody who holds
   *  a phone has a robot's back in front of the own one. */
  function spreadInLanes(dt) {
    const list = sim.list, ease = Math.min(1, dt * 9);
    for (let a = 0; a < list.length; a++) {
      const r = list[a];
      if (!r.alive || r.down > 0) continue;
      let i = 0, people = 0, bots = 0;             // i: how many of its own kind have a seat before it
      for (let b = 0; b < list.length; b++) {
        const o = list[b];
        // A person whose sign counts it back in has its place already
        if (!o.alive || (o.down > 0 ? !o.rig.sign || !o.rig.sign.mesh.visible || o.rig.backLane !== r.lane : o.lane !== r.lane)) continue;
        if (o.isBot) bots += 1; else people += 1;
        if (b < a && o.isBot === r.isBot) i += 1;
      }
      let x, z;
      if (!r.isBot || !people) {
        const n = r.isBot ? bots : people;
        x = (i - (n - 1) / 2) * (n > 2 ? 0.62 : 0.95);
        z = i;
        if (!r.isBot && bots === 1 && n === 1) x = -ASIDE[0] * 0.35;
      } else {
        x = ASIDE[i % 3] * (bots === 1 ? 0.75 : 1);
        z = -1.1 - i * 0.9;
      }
      r.sideX += (x - r.sideX) * ease;
      r.backZ += (z - r.backZ) * ease;
    }
  }
  const ASIDE = [0.95, -0.95, 0];                  // where the AI runners go in a person's lane

  /** The lane in which a knocked-down runner will be back: what race.js will find clear in `left` seconds. */
  function backLane(race, left) {
    const at = race.distance + race.speed * left;
    for (let i = 0; i < race.path.length; i++) if (race.path[i].at > at) return race.path[i].lane;
    return race.safe;
  }

  function animateRunner(r, dt) {
    const { body, mark, badge, at, color, sign } = r.rig;
    r.flash = Math.max(0, r.flash - dt * 4);
    body.flash(r.flash * 0.7);

    if (sim.podium) {                              // up on the steps in one leap each; whoever gave up is gone
      const g = r.rig, slot = g.slot;
      badge.group.visible = false;
      mark.visible = body.group.visible = slot >= 0;
      if (slot < 0) return;
      const to = threeApp.podium.SPOTS[slot], k = Math.max(0, Math.min(1, (sim.clock - sim.standAt - 0.12 - slot * 0.09) / 0.62)), glide = k * k * (3 - 2 * k);
      at.x = g.fromX + (to[0] - g.fromX) * glide;
      at.z = g.fromZ + (to[2] - g.fromZ) * glide;
      at.y = g.fromY + (to[1] - g.fromY) * k + Math.sin(k * Math.PI) * 1.5;
      if (k === 1 && !g.landed) { g.landed = true; body.on('land'); }
      at.up = at.vx = at.pace = at.slide = at.jet = at.vy = at.power = 0;
      at.rate = 1;
      at.jumping = at.greet = false;
      at.mood = slot === 0 ? 'win' : 'ready';
      at.front = slot > 0;
      at.sorry = slot === 2;
      body.move(dt, at);
      mark.position.set(at.x, k === 1 ? to[1] + 0.03 : 0.05, at.z);
      mark.material.uniforms.uSide.value.set(color);
      mark.material.uniforms.uLift.value = 0;
      return;
    }

    if (!r.alive || r.down > 0) {                  // knocked down, or out of the race for good
      r.fall += dt;
      badge.group.visible = mark.visible = false;
      body.fall(dt, r.fall, r.x + r.sideX, r.y, false);
      if (!sign) return;
      if (!r.alive || r.fall < SIGN_AFTER_S || !running()) { sign.hide(); return; }
      // Where to look: its face, its ring and the seconds, on the lane where it will be back
      r.rig.backLane = backLane(sim.race, r.down);
      const x = r.rig.backLane * LANE_W;
      if (!sign.mesh.visible) r.rig.backX = x;
      r.rig.backX += (x - r.rig.backX) * Math.min(1, dt * 10);
      sign.set(r.rig.backX, 0, 0.4, r.down, r.fall - SIGN_AFTER_S);
      mark.visible = true;
      mark.position.set(r.rig.backX, 0.05, 0);
      mark.material.uniforms.uLift.value = 3;
      return;
    }

    // Whoever was hit is seen reeling first, and blinks after that for as long as nothing can hurt it.
    body.group.visible = r.invuln <= 0 || r.invuln > REELS || Math.floor(r.invuln * 14) % 2 === 0;
    mark.visible = badge.group.visible = true;
    const g = r.rig, race = sim.race, phase = race.phase, moving = running(), px = r.x + r.sideX, pz = r.backZ;
    if (g.drop > 0) {                              // back in the race: it falls in from above
      g.dropV += 34 * dt;
      g.drop -= g.dropV * dt;
      if (g.drop <= 0) { g.drop = 0; body.on('land'); threeApp.world.fx.on('land', r); }
    }
    at.x = px; at.y = r.y + g.drop; at.z = pz;
    at.up = Math.max(0, at.y - r.floor);
    at.vx = r.vx;
    at.jumping = r.jumping || g.drop > 0;
    at.slide = r.slide || 0;                      // seconds left of a slide under something
    at.jet = r.jet || 0;                          // seconds left in the air on a jet pack
    at.vy = g.drop > 0 ? -g.dropV : r.vy; at.power = r.power;
    at.pace = moving ? 1 : 0;
    at.rate = 0.75 + race.speed * 0.022 * (moving ? 1 : 0.4);
    at.mood = phase === 'count' || (phase === 'ready' && r.ready) ? 'ready' : '';
    at.front = at.sorry = false;
    // They wait with their faces to the camera, and turn to the road one after the other
    at.greet = phase === 'ready' || (phase === 'count' && race.distance < 1 && T.COUNT_S - race.count < TURN_S * (r.seat + 0.5));
    body.move(dt, at);

    // The ring under a runner is always its own colour, for that is how people find themselves; wider in a Rush.
    mark.scale.x += ((r.power > 0 ? 1.12 : 0.8) - mark.scale.x) * Math.min(1, dt * 8);
    mark.scale.z = mark.scale.x;
    mark.position.set(px, r.floor + 0.05, pz);
    mark.material.uniforms.uLift.value = at.up;
    badge.group.position.set(px, at.y + 2.95, pz + 0.2);
    badge.set(r.lives, r.gems, r.letters, r.combo);
  }

  /** The sign over the horizon: scores, places and the way to the line. Text is only made when it changes. */
  function updateSigns(last) {
    if (!sim || !threeApp || (sim.won && !last)) return;
    const world = threeApp.hud, race = sim.race, list = sim.list;
    if (race.phase === 'ready' && !last) {
      for (let i = 0; i < list.length; i++) { world.setScore(i, list[i].ready ? 'Ready!' : '...'); world.setPlace(i, 0); }
      const n = Math.max(0, Math.ceil(race.left));
      if (n !== sim.noteN) { sim.noteN = n; world.setNote(`Starts in ${n} s`); }
      return;
    }
    for (let i = 0; i < list.length; i++) {
      const r = list[i];
      world.setScore(i, Math.min(T.MAX_SCORE, Math.round(r.score)));
      // At the end the order is the one that was settled: somebody who gave up may have been ahead in the race
      const at = last && sim.won ? sim.won.indexOf(r.id) + 1 : r.place;
      world.setPlace(i, r.alive && !sim.signRows[i].out ? at : 0);
    }
    if (last) world.setNote(race.phase === 'finale' ? 'Finish!' : 'Race over');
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
      content.innerHTML = '<div class="rn-tv"><div id="rnStage" class="rn-stage"></div><div class="rn-tv-note">Rolling out the night road…</div></div>';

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
        const built = await initThreeScene(THREE, stage, msg, cast, kinds, players, share => { if (note) note.textContent = `Rolling out the night road… ${Math.round(share * 100)} %`; });
        if (!built) return;
        note?.remove();
        startLoop();
        // One offer at a time: four at once made the phones' first seconds stutter.
        sim.people.forEach((r, i) => timers.push(setTimeout(() => link.connect(r.id), i * STAGGER_MS)));
      }).catch(err => {
        console.error('[runner] the road could not be built', err);
        if (!note || document.getElementById('rnStage') !== stage) return;
        note.textContent = 'Could not build the road. Go back to the lobby and try again.';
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
    threeApp?.world?.dispose();                    // not there yet when everybody left while it was built
    for (const body of threeApp?.bodies || []) body.dispose();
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
      return { entries, roundLabel: 'Night Race' };
    },
  });
})();
