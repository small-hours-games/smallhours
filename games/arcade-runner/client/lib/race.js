// After Hours Runner: the race itself, without a picture. Who stands where, what the road brings,
// who hits what, how AI runners think, and when it starts and ends. tv.js draws it.
//
// The road is measured in metres from the start. An item lies `at` some metre; it reaches the
// runners when race.distance gets there. Heights are metres above the road.
(function () {
  'use strict';

  const LANES = [-2, -1, 0, 1, 2];
  const LANE_W = 2.2;
  const WORD = 5;             // letters in H-O-U-R-S
  const GRAVITY = 29;
  const JUMP = 12;            // m/s: 2.5 m high, 0.83 s in the air
  const TRAMPOLINE = 17.5;    // 5.3 m high, 1.2 s in the air
  const ROOF = 2;             // a truck's roof
  const STEP = 0.45;          // a runner who is this close to an edge still gets up on it
  const TRUCK = 14, RAMP = 5;
  const VIEW = 100;           // metres of road that exist ahead of the runners
  const TOUCH = 1.05;         // half the depth of something small
  const READY_S = 15, COUNT_S = 3;
  const BARREL_SPEED = 8, BARREL_WAKES = 40;
  // From which metre each thing can turn up: easy first, one new thing at a time.
  const FROM = { barrier: 0, truck: 130, wall: 320, trampoline: 460, barrel: 620, slider: 820 };
  const HEIGHT = { barrier: 1.1, slider: 1.1, barrel: 1.1, wall: 3.6 };

  function createRace(ids, opts) {
    const o = opts || {};
    const spread = [[], [0], [-1, 1], [-2, 0, 2], [-2, -1, 1, 2]][ids.length] || LANES;
    const runners = {};
    ids.forEach((id, i) => {
      const lane = spread[i % spread.length], isBot = String(id).startsWith('bot_');
      runners[id] = {
        id, isBot, lane, x: lane * LANE_W, y: 0, vy: 0, vx: 0, floor: 0, jumping: false, late: 0, wish: 0,
        lives: 3, gems: 0, letters: 0, score: 0, alive: true, invuln: 0, flash: 0, bumped: 0,
        ready: isBot, think: 0, minds: new Map(),
      };
    });
    return {
      phase: 'ready', left: READY_S, age: 0, count: 0,
      speed: 21, distance: 0, time: 0, dz: 0,
      runners, items: [], nextRow: 34, safe: 0, path: [], busy: LANES.map(() => 0), letter: 0, ids: 0,
      rand: o.rand || Math.random, on: o.on || (() => {}),
    };
  }

  const all = race => Object.values(race.runners);
  const zOf = (race, it) => race.distance - it.at;                       // > 0: it has reached the runners
  const inLane = (it, x) => Math.abs((it.x ?? it.lane * LANE_W) - x) < 0.95;
  const isSolid = it => it.type === 'truck' || it.type === 'ramp';
  /** How high a truck or ramp is where the runners are. */
  const heightNow = (race, it) => (it.type === 'ramp' ? ROOF * Math.max(0, Math.min(1, zOf(race, it) / it.len)) : ROOF);
  const under = (race, it) => { const z = zOf(race, it); return z >= 0 && z <= it.len; };

  // --- The road ahead
  function put(race, type, lane, at, extra) {
    const it = Object.assign({ id: ++race.ids, type, lane, at, len: 0, y: 0, active: true }, extra);
    race.items.push(it);
    race.on('spawn', null, it);
    return it;
  }

  function pickup(race, lane, at, y) {
    if (race.rand() < 0.24) put(race, 'letter', lane, at, { y: y + 1.25, idx: race.letter++ % WORD });
    else put(race, 'gem', lane, at, { y: y + 1 });
  }

  /** One to three trucks in a row, often with a ramp up, and the better loot on the roofs. */
  function trucks(race, lane, at) {
    let z = at;
    const n = 1 + Math.floor(race.rand() * Math.min(3, 1 + at / 500));
    if (race.rand() < 0.6) { put(race, 'ramp', lane, z, { len: RAMP }); z += RAMP; }
    for (let i = 0; i < n; i++) {
      put(race, 'truck', lane, z, { len: TRUCK });
      pickup(race, lane, z + 4.5, ROOF);
      pickup(race, lane, z + 10, ROOF);
      z += TRUCK + (i < n - 1 ? 5 + race.speed * 0.08 : 0);
    }
    race.busy[lane + 2] = z + 9;
  }

  /** One row. The lane in race.path is always clear, and at most one step from the last one. */
  function addRow(race) {
    const at = race.nextRow, r = race.rand, before = race.safe;
    const free = l => race.busy[l + 2] <= at;
    const ways = [before - 1, before, before + 1].filter(l => Math.abs(l) <= 2 && free(l));
    race.safe = ways[Math.floor(r() * ways.length)];
    race.path.push({ at, lane: race.safe });
    if (race.path.length > 40) race.path.shift();

    const open = LANES.filter(l => l !== race.safe && free(l)).sort(() => r() - 0.5);
    let want = Math.min(3, 1 + Math.floor(at / 400) + (r() < 0.35 ? 1 : 0));
    while (want-- > 0 && open.length) {
      const lane = open.pop();
      const roofs = race.busy.filter(b => b > at).length;
      const kinds = Object.keys(FROM).filter(k => at >= FROM[k]
        && ((k !== 'truck' && k !== 'trampoline') || roofs < 2)
        // A barrel comes early, so it must not be where the clear way was a moment ago.
        && (k !== 'barrel' || lane !== before)
        && (k !== 'slider' || open.includes(lane + 1)));
      const kind = kinds[Math.floor(r() * kinds.length)];
      if (kind === 'truck') trucks(race, lane, at);
      else if (kind === 'trampoline') {
        put(race, kind, lane, at);
        for (const t of [0.3, 0.6, 0.9]) put(race, 'gem', lane, at + race.speed * t, { y: 1 + TRAMPOLINE * t - GRAVITY / 2 * t * t });
        race.busy[lane + 2] = at + race.speed * 1.3;
      } else if (kind === 'slider') {
        open.splice(open.indexOf(lane + 1), 1);
        put(race, kind, lane, at, { x: lane * LANE_W, from: lane });
      } else put(race, kind, lane, at);
    }
    // Something to run for on the road
    const lane = r() < 0.4 || !open.length ? race.safe : open[0];
    pickup(race, lane, at, 0);
    race.nextRow += 16 + (race.speed - 21) * 0.35;
  }

  // --- Runners
  const wallBeside = (race, r, lane) => race.items.some(it => it.active && it.type === 'truck' && it.lane === lane
    && zOf(race, it) > -1 && zOf(race, it) < it.len && r.y < ROOF - STEP);

  function dangerSoon(race, lane, y, metres) {
    return race.items.some(it => it.active && HEIGHT[it.type] && inLane(it, lane * LANE_W)
      && zOf(race, it) > -metres && zOf(race, it) < TOUCH && y < HEIGHT[it.type]);
  }

  function step(race, r, dir) {
    const lane = r.lane + dir;
    if (Math.abs(lane) > 2) return;
    if (wallBeside(race, r, lane)) { r.x += dir * 0.35; race.on('blocked', r); return; }
    // Someone is there: push them on, if there is room and nothing right in front of them.
    const other = all(race).find(q => q !== r && q.alive && q.lane === lane && Math.abs(q.y - r.y) < 1.2);
    const next = lane + dir;
    if (other && race.phase === 'run' && other.bumped <= 0 && Math.abs(next) <= 2
      && !all(race).some(q => q.alive && q.lane === next) && !wallBeside(race, other, next) && !dangerSoon(race, next, 0, 9)) {
      other.lane = next;
      other.bumped = 0.6;
      race.on('bump', other, r);
    }
    r.lane = lane;
    race.on('lane', r);
  }

  function command(race, id, cmd) {
    const r = race.runners[id];
    if (!r || !r.alive || race.phase === 'over') return;
    if (cmd === 'left') step(race, r, -1);
    else if (cmd === 'right') step(race, r, 1);
    else if (cmd === 'jump') {
      r.wish = 0.14;           // a jump a moment too early still counts
      if (race.phase === 'ready' && !r.ready) { r.ready = true; race.on('ready', r); }
    }
  }

  function hurt(race, r, it) {
    if (r.invuln > 0) return;
    r.lives -= 1;
    r.invuln = 1.4;
    r.flash = 1;
    race.on('hit', r, it);
    if (r.lives <= 0) { r.alive = false; race.on('out', r); }
  }

  function move(race, r, dt) {
    const dx = r.lane * LANE_W - r.x, side = dx * Math.min(1, dt * 24);
    r.x += side;
    r.vx += (side / Math.max(dt, 0.001) / 14 - r.vx) * Math.min(1, dt * 16);
    r.invuln = Math.max(0, r.invuln - dt);
    r.bumped = Math.max(0, r.bumped - dt);

    // What is under the feet: the highest thing low enough to stand on
    r.floor = 0;
    for (const it of race.items) {
      if (!it.active || !isSolid(it) || !under(race, it) || !inLane(it, r.x)) continue;
      const top = heightNow(race, it);
      if (r.y >= top - STEP) { r.floor = Math.max(r.floor, top); continue; }
      // Into the front of a truck: it costs a life, and throws the runner up on the roof.
      if (it.type === 'truck') hurt(race, r, it);
      if (!r.alive) return;
      r.y = r.floor = top;
      r.vy = it.type === 'truck' ? 5 : 0;
    }
    const grounded = r.vy <= 0 && r.y <= r.floor + STEP * (r.jumping ? 0 : 1) && r.floor >= r.y - 0.2;
    if (grounded) { r.y = r.floor; r.vy = 0; r.jumping = false; r.late = 0.1; }
    r.wish = Math.max(0, r.wish - dt);
    r.late = Math.max(0, r.late - dt);
    if (r.wish > 0 && r.late > 0 && r.vy <= 0) {
      r.wish = r.late = 0;
      r.vy = JUMP;
      race.on('jump', r);
    }
    if (r.vy !== 0 || r.y > r.floor) {
      r.jumping = true;
      r.y += r.vy * dt - GRAVITY / 2 * dt * dt;
      r.vy -= GRAVITY * dt;
      if (r.vy <= 0 && r.y <= r.floor) { r.y = r.floor; r.vy = 0; r.jumping = false; }
    }
  }

  function meet(race, r) {
    for (const it of race.items) {
      if (!it.active || isSolid(it) || Math.abs(zOf(race, it)) > TOUCH || !inLane(it, r.x)) continue;
      if (it.type === 'trampoline') {
        if (r.y > 0.7 || r.vy > 0) continue;
        r.vy = TRAMPOLINE;
        r.y = Math.max(r.y, 0.3);
        r.jumping = true;
        race.on('bounce', r, it);
      } else if (HEIGHT[it.type]) {
        if (r.y >= HEIGHT[it.type] || r.invuln > 0) continue;
        it.active = false;
        hurt(race, r, it);
        if (!r.alive) return;
      } else {
        if (Math.abs(r.y + 1 - it.y) > 1.35) continue;
        it.active = false;
        if (it.type === 'gem') { r.gems += 1; r.score += 100; race.on('gem', r, it); continue; }
        r.score += 250;
        r.letters += 1;
        if (r.letters >= WORD) {
          r.letters = 0;
          r.score += 1000;
          r.lives = Math.min(3, r.lives + 1);
          race.on('word', r, it);
        } else race.on('letter', r, it);
      }
    }
  }

  // --- AI runners
  const secondsTo = (race, it) => -(zOf(race, it) + (isSolid(it) ? 0 : TOUCH)) / (race.speed + (it.rolls ? BARREL_SPEED : 0));

  /** The first thing in a lane that would hurt within `s` seconds, or null. */
  function threat(race, r, lane, s) {
    let first = null, when = s;
    for (const it of race.items) {
      const top = it.type === 'truck' ? ROOF - STEP : HEIGHT[it.type];
      if (!top || !it.active || r.y >= top) continue;
      if (it.type === 'slider' ? (it.from !== lane && it.from + 1 !== lane) : it.lane !== lane) continue;
      if (it.type === 'truck' && race.items.some(q => q.type === 'ramp' && q.lane === lane && Math.abs(q.at + q.len - it.at) < 0.1)) continue;
      const t = secondsTo(race, it);
      if (t < when && zOf(race, it) < (it.len || TOUCH)) { when = t; first = it; }
    }
    return first && { it: first, t: when };
  }

  function think(race, r, dt) {
    r.think -= dt;
    // The longer the race, the more they miss. Each thing on the road is judged once.
    const mind = it => {
      let m = r.minds.get(it.id);
      if (!m) {
        m = { misses: race.rand() < Math.min(0.5, 0.02 + race.time * 0.0026), jumps: race.rand() < 0.45 };
        r.minds.set(it.id, m);
        if (r.minds.size > 60) r.minds.delete(r.minds.keys().next().value);
      }
      return m;
    };
    if (r.floor >= ROOF - 0.01 && !r.jumping) {      // at the end of a roof with another one after it
      const here = race.items.find(it => it.type === 'truck' && it.lane === r.lane && under(race, it));
      const end = here && here.at + here.len;
      const next = here && race.items.find(it => it.type === 'truck' && it.lane === r.lane && it.at > end && it.at < end + 12);
      if (next && end - race.distance < race.speed * 0.1 && !mind(next).misses) { command(race, r.id, 'jump'); return; }
    }
    const danger = threat(race, r, r.lane, 0.62);
    if (danger) {
      const m = mind(danger.it);
      if (m.misses) return;
      const sides = [-1, 1].filter(d => Math.abs(r.lane + d) <= 2 && !wallBeside(race, r, r.lane + d) && !threat(race, r, r.lane + d, 0.7));
      if (danger.it.type !== 'wall' && (m.jumps || !sides.length)) { if (danger.t < 0.4) command(race, r.id, 'jump'); return; }
      if (sides.length && r.think <= 0) { r.think = 0.16; step(race, r, sides[Math.floor(race.rand() * sides.length)]); }
      return;
    }
    if (r.think > 0) return;
    r.think = 0.45;
    // Nothing in the way: go for something nice in the next lane.
    const nice = race.items.find(it => it.active && (it.type === 'gem' || it.type === 'letter' || it.type === 'ramp') && Math.abs(it.lane - r.lane) === 1
      && it.y < 2 && zOf(race, it) < -race.speed * 0.3 && zOf(race, it) > -race.speed * 0.9);
    if (nice && race.rand() < 0.5 && !wallBeside(race, r, nice.lane) && !threat(race, r, nice.lane, 0.9)) step(race, r, nice.lane - r.lane);
  }

  /** Over with one runner left, or when every person is out: AI runners alone could go on for ever. */
  function raceOver(runners) {
    const alive = runners.filter(r => r.alive);
    const people = runners.filter(r => !r.isBot);
    if (people.length && !people.some(r => r.alive)) return true;
    return alive.length === 0 || (runners.length > 1 && alive.length === 1);
  }

  function tick(race, dt) {
    race.dz = 0;
    if (race.phase === 'over') return;
    const field = all(race);
    race.age += dt;
    if (race.phase === 'ready') {
      race.left -= dt;
      if (race.age > 1.2 && (race.left <= 0 || field.every(r => r.ready))) { race.phase = 'count'; race.count = COUNT_S; race.on('count', null, COUNT_S); }
    } else if (race.phase === 'count') {
      const was = Math.ceil(race.count);
      race.count -= dt;
      if (race.count <= 0) { race.phase = 'run'; race.on('go'); } else if (Math.ceil(race.count) < was) race.on('count', null, Math.ceil(race.count));
    }
    if (race.phase !== 'run') { for (const r of field) move(race, r, dt); return; }

    race.time += dt;
    race.speed = Math.min(38, 21 + race.distance * 0.008);
    race.dz = race.speed * dt;
    race.distance += race.dz;
    while (race.nextRow < race.distance + VIEW) addRow(race);
    for (let i = race.items.length - 1; i >= 0; i--) {
      const it = race.items[i];
      if (it.type === 'barrel' && zOf(race, it) > -BARREL_WAKES) { it.rolls = true; it.at -= BARREL_SPEED * dt; }
      if (it.type === 'slider') it.x = (it.from + 0.5 - 0.5 * Math.cos(race.time * 2.4 + it.id)) * LANE_W;
      if (!it.active || zOf(race, it) > it.len + 12) { race.items.splice(i, 1); race.on('gone', null, it); }
    }
    for (const r of field) {
      if (!r.alive) continue;
      r.score += race.dz * 2.2;
      if (r.isBot) think(race, r, dt);
      move(race, r, dt);
      if (r.alive) meet(race, r);
    }
    if (raceOver(field)) { race.phase = 'over'; race.on('over'); }
  }

  window.SH_RUNNER_RACE = { createRace, tick, command, raceOver, LANES, LANE_W, ROOF, TRUCK, RAMP, HEIGHT, zOf };
})();
