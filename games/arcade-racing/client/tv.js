// Small Hours Racing on the TV: starts the race when the phones are held right, feeds it their wheel and
// pedals, shows a picture per person, and reports the finishing order through a phone.
(function () {
  'use strict';

  const { createTrack, MAPS } = window.SH_RACE_TRACK;
  const { createRace } = window.SH_RACE;
  const { loadView } = window.SH_RACE_VIEW;
  const audio = window.SH_RACE_AUDIO;
  const CARS = 6, WAIT_S = 25, RESEND_S = 1.2, CHOOSE_S = 6, RESULTS_S = 7, INFO_S = 0.5;
  const NAMES = ['Nova', 'Glitch', 'Byte', 'Turbo', 'Echo', 'Dash'];

  let app = null, last = null, raf = null, muted = false, report = null, clock = 0, counted = 9, infoAt = 0, hudAt = 0;
  let aiming = {}, aimed = {}, started = false;
  const tiers = new Map();              // the drift each player's phone was last told about

  const nameOf = id => (state.playerNames || {})[id] || last?.playerNames?.[id] || tr('Player');
  const num = (v, a, b) => (Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : 0);
  const link = SH.tvLink({ label: 'racing-input', onMessage: fromPhone });

  function fromPhone(id, d) {
    if (!d || d.type !== 'drive') return;
    if (d.a) aimed[id] = true;
    if (typeof d.k === 'string' && app && !started) pickCar(id, d.k);
    if (typeof d.c === 'string') aiming[id] = d.c;
    app?.race.drive(id, num(d.s, -1, 1), num(d.g, 0, 1), num(d.b, 0, 1), num(d.w, -12, 12));
    if (app && d.e) app.lag = Math.round(performance.now() - d.e);
  }
  function tell(id, payload, sure) {
    if (!link.send(id, payload) || sure) send({ type: 'RTC_SIGNAL', toPlayerId: id, signal: { rcOut: payload } });
  }

  /** Everybody gets their own car: people first, in the order they sit; the computer takes what is left. */
  function dealCars(cars) {
    const free = window.SH_RACE_CARS.LIST.map(c => c.id), looks = [];
    for (const c of [...cars.filter(x => !x.bot), ...cars.filter(x => x.bot)]) looks[c.index] = free.shift();
    return looks;
  }
  /** A player picks a car on the phone, until the start. Somebody else's stays theirs; a computer car swaps. */
  function pickCar(id, wish) {
    if (!app || started || !window.SH_RACE_CARS.LIST.some(c => c.id === wish)) return;
    const me = app.people.find(c => c.id === id), at = app.looks.indexOf(wish);
    if (!me || at === me.index || (at >= 0 && !app.race.cars[at].bot)) return;
    const old = app.looks[me.index];
    app.looks[me.index] = wish; app.view.setCar(me.index, wish);
    if (at >= 0) { app.looks[at] = old; app.view.setCar(at, old); }
    audio.start(app.people.map(c => c.index), app.race.cars.filter(c => c.bot).map(c => c.index), app.looks.map(engineOf), app.looks);
    app.hud.recolor?.();
  }
  const engineOf = id => window.SH_RACE_CARS.find(id).engine;

  function html(cls, parent, text) {
    const e = document.createElement('div');
    e.className = cls;
    if (text != null) e.textContent = text;
    parent.appendChild(e);
    return e;
  }
  const put = (e, v) => { if (e.textContent !== v) e.textContent = v; };
  const time = s => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;
  const PLACES = ['', trKey('1st place'), trKey('2nd place'), trKey('3rd place'), trKey('4th place'), trKey('5th place'), trKey('6th place'), trKey('7th place'), trKey('8th place')];

  async function init(THREE, box, loading) {
    loading.step(trKey('Drawing the map'), 0);
    await new Promise(done => requestAnimationFrame(() => setTimeout(done, 0)));      // let the loading picture show first
    if (!last) return false;
    await window.SH_RACE_MODELS?.load();
    if (!last) return false;
    const track = createTrack(MAPS[last.map] || MAPS.test), ids = last.players;
    const bots = Array.from({ length: Math.max(0, CARS - ids.length) }, (_, i) => ({ id: 'cpu' + i, bot: true, skill: 0.95 - i * 0.025 }));
    // The computer's cars start in front: there is somebody to catch from the first corner.
    const race = createRace(track, [...bots.reverse(), ...ids.map(id => ({ id }))], { laps: last.laps, seed: last.seed });
    const people = ids.map(id => race.cars.find(c => c.id === id));
    const looks = dealCars(race.cars), view = await loadView([THREE, box, race, people, last.map, looks], loading.step, () => box.isConnected && !!last);
    if (!view) return false;
    app = { race, view, people, looks };
    app.hud = window.SH_RACE_HUD.create({ THREE, box, race, people, areas: view.areas, nameOf, colorOf: c => window.SH_RACE_CARS.find(app.looks[c.index]).color });
    view.overlay = app.hud;
    app.fps = /[?&]fps=1\b/.test(location.search) ? html('rc-fps', box) : null;
    window.addEventListener('resize', view.resize);
    audio.setMuted(muted);
    audio.start(people.map(c => c.index), race.cars.filter(c => c.bot).map(c => c.index), looks.map(engineOf), looks);
    audio.ambience?.(MAPS[last.map] ? last.map : 'test');
    return true;
  }

  /** text: the English text; the HUD translates it and fills in the values. */
  function call(car, text, seconds, color, values) { app.hud.call(car, text, seconds, color, values); }

  function waiting() {
    const missing = app.people.filter(c => !aimed[c.id]);
    // Somebody whose phone is ready at once still gets a moment to choose a car.
    if ((!missing.length && clock > CHOOSE_S) || clock > WAIT_S) { started = true; return; }
    for (const c of app.people) call(c, aimed[c.id] ? (missing.length ? trKey('Waiting for {name}') : trKey('Pick your car on the phone')) : aiming[c.id] === 'left' ? trKey('Turn left as far as you like') : aiming[c.id] === 'right' ? trKey('Now turn right') : trKey('Hold your phone sideways'), 0.3, undefined, missing.length ? { name: nameOf(missing[0].id) } : undefined);
  }

  function happened(e) {
    const car = app.race.cars.find(c => c.id === e.id), mine = app.people.includes(car);
    app.view.event(e, car);
    app.hud.event?.(e, car);
    audio.event?.(e, car, mine);
    if (e.type === 'go') { for (const c of app.people) { call(c, trKey('GO!'), 0.9, '#facc15'); tell(c.id, { type: 'go' }); } }
    if (e.type === 'bump') { const other = app.race.cars.find(c => c.id === e.other); for (const c of [car, other]) if (app.people.includes(c)) { app.view.shake(c, e.power); tell(c.id, { type: 'hit', power: e.power }); } }
    if (!mine) return;
    if (e.type === 'wall' || e.type === 'land') { app.view.shake(car, e.power); tell(car.id, { type: 'hit', power: e.power }); }
    if (e.type === 'boost') { tell(car.id, { type: 'boost', tier: e.tier }); call(car, ['', trKey('Nice drift!'), trKey('Great drift!'), trKey('Super drift!')][e.tier], 0.9, '#67e8f9'); }
    if (e.type === 'lap') call(car, e.lap === app.race.laps ? trKey('Last lap!') : trKey('Lap {time}'), 1.6, '#facc15', { time: time(e.time) });
    if (e.type === 'finish') { call(car, PLACES[car.place], 999, '#facc15');}
    if (e.type === 'start' && e.quality) { const say = { perfect: trKey('Rocket start!'), good: trKey('Good start!'), early: trKey('Too early!') }[e.quality]; if (say) call(car, say, 1.1, e.quality === 'early' ? '#fb7185' : '#facc15'); }
    if (e.type === 'beam') { app.view.shake(car, 0.5); tell(car.id, { type: 'hit', power: 0.5 }); call(car, trKey('Beamed!'), 0.9, '#a78bfa'); }
  }

  function finished() {
    if (report || !app || last.phase !== 'playing') return;
    const { race, people } = app;
    if (!race.over) return;
    if (!people.every(c => c.finished)) app.hud.results?.();   // otherwise the HUD opens the board by itself, once the winner has been seen
    report = {
      places: Object.fromEntries(people.map(c => [c.id, c.place])),
      times: Object.fromEntries(people.filter(c => c.finished).map(c => [c.id, c.finished])),
      best: Object.fromEntries(people.filter(c => c.bestLap).map(c => [c.id, c.bestLap])),
      tries: 0, next: clock + RESULTS_S,
    };
  }
  function sendReport() {
    if (!report || clock < report.next || last.phase !== 'playing') return;
    const to = app.people[report.tries++ % app.people.length];
    report.next = clock + RESEND_S;
    send({ type: 'RTC_SIGNAL', toPlayerId: to.id, signal: { rcResult: { places: report.places, times: report.times, best: report.best } } });
  }

  function hud() {
    const { race, people } = app;
    app.hud.update();
    if (clock > infoAt) {
      infoAt = clock + INFO_S;
      for (const c of people) link.send(c.id, { type: 'state', pick: started ? 0 : 1, speed: Math.round(c.u * 3.6), car: app.looks[c.index], t: performance.now(), place: c.place, of: race.cars.length, lap: Math.min(race.laps, c.lap + 1), laps: race.laps });
    }
  }

  function frame(dt) {
    clock += dt;
    const { race, view, people } = app;
    if (!started) waiting();
    else {
      for (const e of race.advance(dt)) happened(e);
      if (race.phase === 'grid') {
        const n = Math.ceil(race.countdown);
        if (n < counted && n > 0) { counted = n; for (const c of people) call(c, String(n), 1.1); }
      }
      finished();
      sendReport();
    }
    people.forEach((c, i) => audio.engine(i, c, dt));
    for (const c of people) if (c.drift.tier !== (tiers.get(c) || 0)) { tiers.set(c, c.drift.tier); tell(c.id, { type: 'drift', tier: c.drift.tier }); }
    audio.near(race.cars, people);
    audio.update?.(dt, race, people);
    view.draw(dt);
    if (clock > hudAt) { hudAt = clock + 0.1; hud(); }
  }

  function startLoop() {
    let before = performance.now(), frames = 0, late = 0, mark = before;
    const tick = t => {
      raf = requestAnimationFrame(tick);
      const ms = Math.max(0, t - before);
      before = t;
      app.view.governor.tick(ms);
      frame(Math.min(0.1, ms / 1000));
      frames += 1;
      if (ms > 21) late += 1;
      if (t - mark > 1000) {
        app.rate = { fps: Math.round(frames * 1000 / (t - mark)), late, calls: app.view.renderer.info.render.calls, pixels: app.view.renderer.domElement.width + 'x' + app.view.renderer.domElement.height };
        if (app.fps) put(app.fps, `${app.rate.fps} fps, ${late} late, ${app.rate.pixels}, phone ${app.lag ?? '-'} ms there and back`);
        frames = late = 0; mark = t;
      }
    };
    raf = requestAnimationFrame(tick);
  }

  function render(msg) {
    const fresh = !last;
    last = msg;
    const content = document.getElementById('gameContent');
    if (!fresh || !content) return;
    content.innerHTML = '<div class="rc-tv" id="rcStage"></div>';
    const box = document.getElementById('rcStage');
    audio.load();
    window.SH_RACE_DRIVERS?.preload(last.players);
    const loading = SH.cardLoader(box, { title: MAPS[last.map]?.name || '', bar: true });
    for (const id of last.players) link.connect(id);          // the phones can be set up while the TV builds the map
    SH.loadThree().then(async THREE => {
      if (!box.isConnected || app || !await init(THREE, box, loading)) return;
      loading.done();
      startLoop();
      window.__race = app;                 // for the frame-rate measurements on the TV
    }).catch(err => { console.error('[racing]', err); loading.fail(trKey('The race could not be loaded. Go back to the lobby and start again.')); });
  }

  function leave() {
    if (raf !== null) cancelAnimationFrame(raf);
    link.close();
    audio.stop();
    app?.hud.close?.();
    window.SH_RACE_CARS.close?.();
    if (app) { window.removeEventListener('resize', app.view.resize); app.view.renderer.setScissorTest(false); SH.stage3d.dispose(app.view); }
    app = last = raf = report = null;
    window.__race = null;
    aimed = {};
    tiers.clear();
    aiming = {};
    started = false;
    clock = infoAt = hudAt = 0;
    counted = 9;
  }

  SH.registerGame('arcade-racing', {
    figures: '3d',
    render,
    onLeave: leave,
    onMute(m) { muted = m; audio.setMuted(m); },
    onRtcSignal(msg) {
      const id = msg.fromPlayerId, sig = msg.signal;
      if (!id || !sig) return;
      if (sig.rcIn) fromPhone(id, sig.rcIn);
      else link.signal(id, sig);
    },
    immersive: true,
    alwaysScoreboard: true,
    scoreboard(msg, { names }) {
      const ids = msg.players.slice().sort((a, b) => msg.scores[b] - msg.scores[a]);
      return { entries: ids.map((id, i) => ({ id, name: names[id] || nameOf(id), valueText: String(msg.scores[id]), rank: i + 1 })), roundLabel: tr('{n} laps', { n: msg.laps }) };
    },
  });
})();
