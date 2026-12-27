// Midnight Runner: the race itself, without a picture. Who stands where, what the road brings,
// who hits what, what it is worth, how AI runners think, and when it starts and ends. tv.js draws it.
//
// The road is measured in metres from the start. An item lies `at` some metre; it reaches the
// runners when race.distance gets there. Heights are metres above the road. The race ends at a
// finish line `race.length` metres out; the highest score wins, and a runner who loses the last
// life is knocked down for a moment and comes back.
//
// Nothing here draws, reads the page or keeps time by itself: tick(race, dt) is the only clock, and
// with the same `rand` the same race comes out. A frame makes no new objects; a new row of road and
// an event may.
(function () {
  'use strict';

  const LANES = [-2, -1, 0, 1, 2];
  const LANE_W = 2.2;
  const WORD = 5, FULL = 31;  // letters in H-O-U-R-S, and the mask that has them all
  const GRAVITY = 29;
  const JUMP = 12;            // m/s: 2.5 m high, 0.83 s in the air
  const TRAMPOLINE = 17.5;    // 5.3 m high, 1.2 s in the air
  const ROOF = 2;             // a truck's roof
  const STEP = 0.45;          // a runner who is this close to an edge still gets up on it
  const TRUCK = 14, RAMP = 5;
  const VIEW = 100;           // metres of road that exist ahead of the runners
  const TOUCH = 1.05;         // half the depth of something small
  const REACH = 0.95;         // how far to the side a runner touches things
  const BARREL_SPEED = 8, BARREL_WAKES = 40;
  const OVER_Y = 2.3;         // a pickup above a barrier: only a jump gets it clean
  // From which metre each thing can turn up: easy first, one new thing at a time.
  const FROM = { barrier: 0, truck: 130, wall: 320, trampoline: 460, barrel: 620, slider: 820 };
  const KINDS = Object.keys(FROM);
  const PIECES_FROM = 600, PIECES_BEFORE_END = 200;
  const HEIGHT = { barrier: 1.1, slider: 1.1, barrel: 1.1, wall: 3.6 };
  const LENGTHS = { short: 1500, normal: 2400, long: 3600 };
  const POINTS = { metre: 2, gem: 50, high: 100, letter: 150, word: 500, heart: 100, shove: 50, smash: 25 };
  const T = {
    KO_S: 2.5, BACK_LIVES: 2, BACK_SAFE_S: 2.0, HIT_SAFE_S: 1.4, STUMBLE_SAFE_S: 1.0, GRACE_M: 150,
    POWER_S: 6, COMBO_MAX: 20, COMBO_STEP: 0.1, FINALE_S: 4, RUN_IN_M: 60, TRAIL_PTS: 1500,
    MAGNET_X: 2.4, SPEED_MIN: 21, SPEED_MAX: 38, RAMP_FRAC: 0.8, READY_S: 15, COUNT_S: 3,
    RESUME_CLEAR_M: 45, MAX_SCORE: 99999,
  };
  // Three kinds of AI runner. see: how many seconds ahead it looks; err: how often it misses at the
  // start; greed: how often it goes for something nice; hop: how often it jumps instead of stepping aside.
  const AI = [
    { see: 0.62, err: 0.03, greed: 0.5, hop: 0.45 },
    { see: 0.56, err: 0.05, greed: 0.8, hop: 0.6 },
    { see: 0.70, err: 0.08, greed: 0.3, hop: 0.3 },
  ];
  const AI_SLOPE = 0.0012, AI_MISS_MAX = 0.25, AI_BAND = 1200;
  const MINDS = 256;          // an AI runner remembers what it made of the last items, by item id

  const speedAt = (distance, length) => T.SPEED_MIN + (T.SPEED_MAX - T.SPEED_MIN)
    * Math.min(1, Math.max(0, distance) / (T.RAMP_FRAC * (length > 0 ? length : LENGTHS.normal)));
  const multOf = r => (1 + r.combo * T.COMBO_STEP) * (r.power > 0 ? 2 : 1);
  const points = r => Math.min(T.MAX_SCORE, Math.round(r.score));
  const gain = (r, n) => { r.score = Math.min(T.MAX_SCORE, r.score + n); };
  const whole = (v, max) => Math.max(0, Math.min(max, Math.round(v)));
  const isNum = v => typeof v === 'number' && Number.isFinite(v);

  function createRace(ids, opts) {
    const o = opts || {};
    const spread = [[], [0], [-1, 1], [-2, 0, 2], [-2, -1, 1, 2]][ids.length] || LANES;
    const runners = {}, list = [], order = [];
    let bots = 0;
    ids.forEach((id, i) => {
      const lane = spread[i % spread.length], isBot = String(id).startsWith('bot_');
      const r = {
        id, isBot, seat: i, lane, x: lane * LANE_W, y: 0, vy: 0, vx: 0, floor: 0, jumping: false, late: 0, wish: 0,
        lives: 3, gems: 0, letters: 0, words: 0, hits: 0, kos: 0, combo: 0, best: 0, score: 0,
        alive: true, down: 0, power: 0, magnet: false, place: i + 1, invuln: 0, flash: 0, bumped: 0,
        ready: isBot, think: 0,
        ai: isBot ? AI[bots++ % AI.length] : null,
        mindIds: isBot ? new Int32Array(MINDS) : null, minds: isBot ? new Uint8Array(MINDS) : null,
      };
      runners[id] = r;
      list.push(r);
      order.push(id);
    });
    return {
      phase: 'ready', left: T.READY_S, age: 0, count: 0,
      speed: T.SPEED_MIN, distance: 0, time: 0, dz: 0,
      length: isNum(o.length) && o.length > 0 ? o.length : LENGTHS.normal,
      grace: isNum(o.grace) && o.grace >= 0 ? o.grace : T.GRACE_M,
      runners, list, order, items: [], spent: [], path: [], safe: 0,
      nextRow: 34, rows: 0, busy: LANES.map(() => 0), letter: 0, ids: 0,
      slalom: 0, rest: false, keep: false, gate: false, marks: 0, sorted: 0,
      best: 0, bestPerson: 0, people: false,
      rand: o.rand || Math.random, on: o.on || (() => {}),
    };
  }

  const zOf = (race, it) => race.distance - it.at;                       // > 0: it has reached the runners
  const xOf = it => (it.x ?? it.lane * LANE_W);
  const inLane = (it, x) => Math.abs(xOf(it) - x) < REACH;
  const isSolid = it => it.type === 'truck' || it.type === 'ramp';
  /** How high a truck or ramp is where the runners are. */
  const heightNow = (race, it) => (it.type === 'ramp' ? ROOF * Math.max(0, Math.min(1, zOf(race, it) / it.len)) : ROOF);
  const under = (race, it) => { const z = zOf(race, it); return z >= 0 && z <= it.len; };

  // --- Who is ahead
  /** The rank rule: still racing first, then score, fewer knock-downs, fewer hits, more gems, seat. */
  function ahead(a, b) {
    if (a.alive !== b.alive) return a.alive;
    const pa = points(a), pb = points(b);
    if (pa !== pb) return pa > pb;
    if (a.kos !== b.kos) return a.kos < b.kos;
    if (a.hits !== b.hits) return a.hits < b.hits;
    if (a.gems !== b.gems) return a.gems > b.gems;
    return a.seat < b.seat;
  }

  function sortIds(race, ids) {
    const rs = race.runners;
    for (let i = 1; i < ids.length; i++) {
      const id = ids[i];
      let j = i - 1;
      while (j >= 0 && ahead(rs[id], rs[ids[j]])) { ids[j + 1] = ids[j]; j--; }
      ids[j + 1] = id;
    }
    return ids;
  }

  function reorder(race) {
    const order = sortIds(race, race.order);
    for (let i = 0; i < order.length; i++) race.runners[order[i]].place = i + 1;
    race.sorted = 0;
  }

  function rank(race) {
    const ids = [];
    for (let i = 0; i < race.list.length; i++) ids.push(race.list[i].id);
    return sortIds(race, ids);
  }

  // --- The road ahead
  function put(race, type, lane, at, extra) {
    const it = Object.assign({ id: ++race.ids, type, lane, at, len: 0, y: 0, active: true }, extra);
    if (type === 'gem' && it.y >= 2.5) it.high = true;
    race.items.push(it);
    race.on('spawn', null, it);
    return it;
  }

  const gem = (race, lane, at, y) => put(race, 'gem', lane, at, { y: y + 1 });
  const letter = (race, lane, at, y, idx) => put(race, 'letter', lane, at, { y, idx });

  /** Trucks in a row, often with a ramp up, and the better loot on the roofs. */
  function trucks(race, lane, at, convoy) {
    const limit = race.length - T.RUN_IN_M;
    const n = convoy ? 2 : 1 + Math.floor(race.rand() * Math.min(at >= 1500 ? 4 : 3, 1 + at / 500));
    let z = at, end = at;
    if (convoy || race.rand() < 0.6) { put(race, 'ramp', lane, z, { len: RAMP }); z += RAMP; }
    for (let i = 0; i < n; i++) {
      if (i && z + TRUCK > limit) break;
      put(race, 'truck', lane, z, { len: TRUCK });
      gem(race, lane, z + 4.5, ROOF);
      gem(race, lane, z + 10, ROOF);
      end = z + TRUCK;
      z = end + 5 + race.speed * 0.08;
    }
    race.busy[lane + 2] = end + 9;
  }

  function roofsAt(race, at) {
    let n = 0;
    for (let i = 0; i < race.busy.length; i++) if (race.busy[i] > at) n++;
    return n;
  }

  /** Something low with a prize above it: a letter (idx 0..4), a gem that counts as a high one (-1), or nothing. */
  function prizeOver(race, lane, at, idx) {
    put(race, 'barrier', lane, at);
    if (idx >= 0) letter(race, lane, at, OVER_Y, idx);
    else if (idx === -1) put(race, 'gem', lane, at, { y: OVER_Y, high: true });
  }

  /** Walls everywhere but the clear lane and one more, where a jump over a barrier pays. */
  function slalomRow(race, at, open, idx) {
    const odd = idx >= 0 && (idx & 1) === 1;
    if (open.length) prizeOver(race, open.pop(), at, idx < 0 || odd ? idx : -2);
    else if (odd) letter(race, race.safe, at, 1.25, idx);
    while (open.length) put(race, 'wall', open.pop(), at);
    if (idx >= 0 && !odd) letter(race, race.safe, at, 1.25, idx);
  }

  /** One row. The lane in race.path is always clear, and at most one step from the last one. */
  function addRow(race) {
    const at = race.nextRow, rnd = race.rand, before = race.safe, busy = race.busy;
    const n = ++race.rows;
    if (!race.keep) {
      let ways = 0;
      for (let l = before - 1; l <= before + 1; l++) if (Math.abs(l) <= 2 && busy[l + 2] <= at) ways++;
      let pick = Math.floor(rnd() * ways);
      for (let l = before - 1; l <= before + 1; l++) {
        if (Math.abs(l) <= 2 && busy[l + 2] <= at && pick-- === 0) { race.safe = l; break; }
      }
    }
    race.keep = false;
    const safe = race.safe;
    race.path.push({ at, lane: safe });
    if (race.path.length > 40) race.path.shift();

    const open = [];
    for (let i = 0; i < LANES.length; i++) if (LANES[i] !== safe && busy[i] <= at) open.push(LANES[i]);
    for (let i = open.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1)), t = open[i];
      open[i] = open[j]; open[j] = t;
    }
    // Every 8th row (5th in a sprint) carries the next letter of the word: H, U and S on the clear way,
    // O and R above a barrier somewhere else.
    const idx = n % (race.length <= LENGTHS.short ? 5 : 8) === 0 ? race.letter++ % WORD : -1;
    const odd = idx >= 0 && (idx & 1) === 1;
    race.nextRow += 16 + (race.speed - T.SPEED_MIN) * 0.35;

    if (race.slalom > 0) {
      if (--race.slalom === 0) race.rest = true;
      slalomRow(race, at, open, idx);
      return;
    }
    if (race.rest) {                               // a breather after a set piece
      race.rest = false;
      if (idx < 0) { gem(race, safe, at, 0); while (open.length) gem(race, open.pop(), at, 0); }
      else if (odd && open.length) prizeOver(race, open.pop(), at, idx);
      else letter(race, safe, at, 1.25, idx);
      return;
    }
    if (idx < 0 && n % 4 === 0 && at >= PIECES_FROM && at < race.length - PIECES_BEFORE_END) {
      let piece = Math.floor(rnd() * 3);
      if (piece === 0) { race.slalom = 2; slalomRow(race, at, open, idx); return; }
      if (piece === 1 && (open.length < 2 || roofsAt(race, at) > 1)) piece = 2;
      if (piece === 1) {                           // a convoy: two lanes of trucks to run along
        trucks(race, open.pop(), at, true);
        trucks(race, open.pop(), at, true);
      } else {                                     // a volley: barrels one after the other
        let k = 0;
        for (let i = open.length - 1; i >= 0 && k < 3; i--) {
          if (open[i] !== before) put(race, 'barrel', open[i], at + 6 * k++);
        }
        race.keep = true;                          // the last barrel arrives where the next row begins
      }
      race.rest = true;
      gem(race, safe, at, 0);
      return;
    }

    if (odd) {
      if (open.length) prizeOver(race, open.pop(), at, idx);
      else letter(race, safe, at, 1.25, idx);
    }
    let want = Math.min(3, 1 + Math.floor(at / 400) + (rnd() < 0.35 ? 1 : 0));
    while (want-- > 0 && open.length) {
      const lane = open.pop();
      const roofs = roofsAt(race, at);
      const left = open.indexOf(lane - 1), right = open.indexOf(lane + 1);
      let kinds = 0, kind = '';
      for (let pass = 0, pick = 0; pass < 2; pass++) {
        for (let i = 0, seen = 0; i < KINDS.length; i++) {
          const k = KINDS[i];
          if (at < FROM[k]) continue;
          if ((k === 'truck' || k === 'trampoline') && roofs >= 2) continue;
          if (k === 'truck' && at + RAMP + TRUCK > race.length - T.RUN_IN_M) continue;
          // A barrel comes early, so it must not be where the clear way was a moment ago.
          if (k === 'barrel' && lane === before) continue;
          if (k === 'slider' && left < 0 && right < 0) continue;
          if (pass === 0) kinds++;
          else if (seen++ === pick) { kind = k; break; }
        }
        if (pass === 0) pick = Math.floor(rnd() * kinds);
      }
      if (kind === 'truck') trucks(race, lane, at, false);
      else if (kind === 'trampoline') {
        put(race, kind, lane, at);
        for (let i = 1; i <= 3; i++) {
          const t = i * 0.3;
          put(race, 'gem', lane, at + race.speed * t, { y: 1 + TRAMPOLINE * t - GRAVITY / 2 * t * t });
        }
        busy[lane + 2] = at + race.speed * 1.3;
      } else if (kind === 'slider') {
        // It slides between its own lane and a neighbour, on either side.
        const other = left >= 0 && (right < 0 || rnd() < 0.5) ? lane - 1 : lane + 1;
        open.splice(open.indexOf(other), 1);
        put(race, kind, lane, at, { x: lane * LANE_W, from: Math.min(lane, other) });
      } else if (kind) put(race, kind, lane, at);
    }
    // Something to run for on the road
    if (idx < 0) gem(race, rnd() < 0.4 || !open.length ? safe : open[0], at, 0);
    else if (!odd) letter(race, safe, at, 1.25, idx);
  }

  /** The road that exists: rows up to the run-in, then gems only, then the line. */
  function road(race) {
    const end = race.length - T.RUN_IN_M, see = race.distance + VIEW;
    while (race.nextRow < see && race.nextRow < race.length) {
      if (race.nextRow < end) {
        addRow(race);
        if (race.nextRow > end) race.nextRow = end;
      } else {
        const at = race.nextRow;
        for (let l = race.safe - 1; l <= race.safe + 1; l++) if (Math.abs(l) <= 2) gem(race, l, at, 0);
        race.nextRow += 12;
      }
    }
    if (!race.gate && race.length < see) { race.gate = true; put(race, 'finish', 0, race.length); }
  }

  /** The lane a runner can stand in right now without anything coming. */
  function clearLane(race) {
    for (let i = 0; i < race.path.length; i++) if (race.path[i].at > race.distance) return race.path[i].lane;
    return race.safe;
  }

  // --- Runners
  function wallBeside(race, r, lane) {
    if (r.y >= ROOF - STEP) return false;
    const items = race.items;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (!it.active || it.type !== 'truck' || it.lane !== lane) continue;
      const z = zOf(race, it);
      if (z > -1 && z < it.len) return true;
    }
    return false;
  }

  const secondsTo = (race, it) => -(zOf(race, it) + (isSolid(it) ? 0 : TOUCH)) / (race.speed + (it.rolls ? BARREL_SPEED : 0));

  function rampBefore(race, truck) {
    const items = race.items;
    for (let i = 0; i < items.length; i++) {
      const q = items[i];
      if (q.type === 'ramp' && q.lane === truck.lane && Math.abs(q.at + q.len - truck.at) < 0.1) return true;
    }
    return false;
  }

  const THREAT = { it: null, t: 0 };
  /** The first thing in a lane that would hurt within `s` seconds, or null. The answer is one shared
   *  object: read it before asking again. */
  function threat(race, r, lane, s) {
    const items = race.items;
    let first = null, when = s;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const top = it.type === 'truck' ? ROOF - STEP : HEIGHT[it.type];
      if (!top || !it.active || r.y >= top) continue;
      if (it.type === 'slider' ? (it.from !== lane && it.from + 1 !== lane) : it.lane !== lane) continue;
      if (zOf(race, it) >= (it.len || TOUCH)) continue;
      const t = secondsTo(race, it);
      if (t >= when) continue;
      if (it.type === 'truck' && rampBefore(race, it)) continue;
      when = t;
      first = it;
    }
    if (!first) return null;
    THREAT.it = first;
    THREAT.t = when;
    return THREAT;
  }

  function step(race, r, dir) {
    const lane = r.lane + dir;
    if (Math.abs(lane) > 2) return;
    if (wallBeside(race, r, lane)) { r.x += dir * 0.35; race.on('blocked', r); return; }
    if (race.phase === 'run') {
      // Someone is there: push them on, if there is room and nothing is about to arrive in that lane.
      const next = lane + dir, list = race.list;
      let other = null, taken = false;
      for (let i = 0; i < list.length; i++) {
        const q = list[i];
        if (q === r || !q.alive || q.down > 0) continue;
        if (q.lane === next) taken = true;
        else if (!other && q.lane === lane && Math.abs(q.y - r.y) < 1.2) other = q;
      }
      if (other && other.bumped <= 0 && Math.abs(next) <= 2 && !taken
        && !wallBeside(race, other, next) && !threat(race, other, next, 0.7)) {
        other.lane = next;
        other.bumped = 0.6;
        other.combo = other.combo >> 1;
        gain(r, POINTS.shove);
        race.on('bump', other, r);
      }
    }
    r.lane = lane;
    race.on('lane', r);
  }

  function command(race, id, cmd) {
    const r = Object.prototype.hasOwnProperty.call(race.runners, id) ? race.runners[id] : null;
    if (!r || !r.alive || r.down > 0 || race.phase === 'over') return;
    if (cmd === 'left') step(race, r, -1);
    else if (cmd === 'right') step(race, r, 1);
    else if (cmd === 'jump') {
      r.wish = 0.14;           // a jump a moment too early still counts
      if (race.phase === 'ready' && !r.ready) { r.ready = true; race.on('ready', r); }
    }
  }

  /** True when the runner felt it. Early in the race it is only a stumble. */
  function hurt(race, r, it) {
    if (r.invuln > 0 || r.down > 0) return false;
    r.flash = 1;
    if (race.distance < race.grace) {
      r.invuln = T.STUMBLE_SAFE_S;
      race.on('stumble', r, it);
      return true;
    }
    r.lives -= 1;
    r.hits += 1;
    r.combo = 0;
    r.invuln = T.HIT_SAFE_S;
    race.on('hit', r, it);
    if (r.lives <= 0) {
      r.lives = 0;
      r.down = T.KO_S;
      r.kos += 1;
      r.wish = 0;
      race.on('down', r, it);
    }
    return true;
  }

  function getUp(race, r) {
    r.down = 0;
    r.lives = T.BACK_LIVES;
    r.invuln = T.BACK_SAFE_S;
    r.lane = clearLane(race);
    r.x = r.lane * LANE_W;
    r.y = r.vy = r.vx = r.floor = r.bumped = 0;
    r.jumping = false;
    race.on('up', r);
  }

  function move(race, r, dt) {
    const dx = r.lane * LANE_W - r.x, side = dx * Math.min(1, dt * 24);
    r.x += side;
    r.vx += (side / Math.max(dt, 0.001) / 14 - r.vx) * Math.min(1, dt * 16);
    r.invuln = Math.max(0, r.invuln - dt);
    r.bumped = Math.max(0, r.bumped - dt);
    const was = r.jumping, items = race.items;

    // What is under the feet: the highest thing low enough to stand on
    r.floor = 0;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (!it.active || !isSolid(it) || !under(race, it) || !inLane(it, r.x)) continue;
      const top = heightNow(race, it);
      if (r.y >= top - STEP) { if (top > r.floor) r.floor = top; continue; }
      // Into the front of a truck: it costs a life, and throws the runner up on the roof.
      if (it.type === 'truck' && race.phase === 'run') {
        if (r.power > 0) { gain(r, POINTS.smash); race.on('smash', r, it); } else hurt(race, r, it);
        if (r.down > 0) return;
      }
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
    if (was && !r.jumping) race.on('land', r);
  }

  /** An item is used up at the end of the frame, so that everyone who touched it in this frame counts. */
  function spend(race, it, how) {
    if (!it.end) race.spent.push(it);
    if (how > (it.end || 0)) it.end = how;
  }

  function take(race, r, it) {
    r.combo = Math.min(T.COMBO_MAX, r.combo + 1);
    if (r.combo > r.best) r.best = r.combo;
    const bit = it.type === 'letter' ? 1 << (it.idx % WORD) : 0;
    if (!bit || (r.letters & bit)) {                 // a letter the runner has already is worth a gem
      r.gems += 1;
      gain(r, it.high ? POINTS.high : POINTS.gem);
      race.on('gem', r, it);
      return;
    }
    r.letters |= bit;
    gain(r, POINTS.letter);
    if (r.letters !== FULL) { race.on('letter', r, it); return; }
    r.letters = 0;
    r.words += 1;
    gain(r, POINTS.word);
    r.lives = Math.min(3, r.lives + 1);
    r.power = T.POWER_S;
    r.magnet = true;
    race.on('word', r, it);
  }

  function meet(race, r) {
    const items = race.items, reach = r.magnet ? T.MAGNET_X : REACH;
    for (let i = 0; i < items.length; i++) {
      const it = items[i], type = it.type;
      if (!it.active || type === 'truck' || type === 'ramp' || type === 'finish') continue;
      if (Math.abs(zOf(race, it)) > TOUCH) continue;
      const dx = Math.abs(xOf(it) - r.x), top = HEIGHT[type];
      if (type === 'trampoline') {
        if (dx >= REACH || r.y > 0.7 || r.vy > 0) continue;
        r.vy = TRAMPOLINE;
        r.y = Math.max(r.y, 0.3);
        r.jumping = true;
        race.on('bounce', r, it);
      } else if (top) {
        if (dx >= REACH || r.y >= top || it.end === 2) continue;       // 2: smashed in this frame
        if (r.power > 0) {
          spend(race, it, 2);
          gain(r, POINTS.smash);
          race.on('smash', r, it);
        } else if (hurt(race, r, it)) spend(race, it, 1);
      } else if (dx < reach && Math.abs(r.y + 1 - it.y) <= 1.35) {
        spend(race, it, 1);
        take(race, r, it);
      }
    }
  }

  // --- AI runners
  /** What an AI runner makes of one thing on the road, decided once: 1 = it misses it, 2 = it would jump. */
  function mind(race, r, it) {
    const k = it.id & (MINDS - 1);
    if (r.mindIds[k] !== it.id) {
      r.mindIds[k] = it.id;
      // They miss more the longer the race lasts, more when they lead the best person, less when they trail.
      const lead = r.score - race.bestPerson;
      const band = !race.people ? 1 : lead > AI_BAND ? 1.6 : lead < -AI_BAND ? 0.6 : 1;
      const miss = Math.min(AI_MISS_MAX, (r.ai.err + race.time * AI_SLOPE) * band);
      r.minds[k] = (race.rand() < miss ? 1 : 0) | (race.rand() < r.ai.hop ? 2 : 0);
    }
    return r.minds[k];
  }

  const canStep = (race, r, dir, s) => Math.abs(r.lane + dir) <= 2 && !wallBeside(race, r, r.lane + dir) && !threat(race, r, r.lane + dir, s);

  function think(race, r, dt) {
    r.think -= dt;
    const items = race.items, ai = r.ai;
    if (r.floor >= ROOF - 0.01 && !r.jumping) {      // at the end of a roof with another one after it
      let here = null, next = null;
      for (let i = 0; i < items.length && !here; i++) {
        const it = items[i];
        if (it.type === 'truck' && it.lane === r.lane && under(race, it)) here = it;
      }
      if (here) {
        const end = here.at + here.len;
        for (let i = 0; i < items.length && !next; i++) {
          const it = items[i];
          if (it.type === 'truck' && it.lane === r.lane && it.at > end && it.at < end + 12) next = it;
        }
        if (next && end - race.distance < race.speed * 0.1 && !(mind(race, r, next) & 1)) { command(race, r.id, 'jump'); return; }
      }
    }
    const danger = threat(race, r, r.lane, ai.see);
    if (danger) {
      const it = danger.it, t = danger.t, m = mind(race, r, it);
      if (m & 1) return;
      const left = canStep(race, r, -1, 0.7), right = canStep(race, r, 1, 0.7);
      if (it.type !== 'wall' && ((m & 2) || (!left && !right))) { if (t < 0.4) command(race, r.id, 'jump'); return; }
      if (r.think > 0) return;
      let dir = left && right ? (race.rand() < 0.5 ? -1 : 1) : left ? -1 : right ? 1 : 0;
      if (!dir) {
        // Walls on both sides too: head for the nearest lane that is open, through the one beside it.
        for (let d = -1; d <= 1 && !dir; d += 2) {
          if (Math.abs(r.lane + 2 * d) <= 2 && !wallBeside(race, r, r.lane + d) && !threat(race, r, r.lane + 2 * d, ai.see + 0.2)) dir = d;
        }
      }
      if (dir) { r.think = 0.16; step(race, r, dir); }
      return;
    }
    if (r.think > 0) return;
    r.think = 0.45;
    // Nothing in the way: go for something nice in the next lane.
    let nice = null;
    for (let i = 0; i < items.length && !nice; i++) {
      const it = items[i];
      if (!it.active || (it.type !== 'gem' && it.type !== 'letter' && it.type !== 'ramp')) continue;
      if (Math.abs(it.lane - r.lane) !== 1 || it.y >= 2) continue;
      const z = zOf(race, it);
      if (z < -race.speed * 0.3 && z > -race.speed * 0.9) nice = it;
    }
    if (nice && race.rand() < ai.greed && !wallBeside(race, r, nice.lane) && !threat(race, r, nice.lane, 0.9)) step(race, r, nice.lane - r.lane);
  }

  /** Over with one runner left in the race, or when every person has left it: AI runners alone could
   *  go on for ever. `alive` means "still in the race": a knock-down does not clear it, retire() does. */
  function raceOver(runners) {
    const alive = runners.filter(r => r.alive);
    const people = runners.filter(r => !r.isBot);
    if (people.length && !people.some(r => r.alive)) return true;
    return alive.length === 0 || (runners.length > 1 && alive.length === 1);
  }

  /** Someone left the room or gave up: out of the race at once, and last in the ranking. */
  function retire(race, id) {
    const r = Object.prototype.hasOwnProperty.call(race.runners, id) ? race.runners[id] : null;
    if (!r || !r.alive) return;
    r.alive = false;
    r.down = r.power = 0;
    r.magnet = false;
    race.on('retire', r);
    reorder(race);
    if (race.phase !== 'over' && raceOver(race.list)) { race.phase = 'over'; race.on('over'); }
  }

  /** What the server keeps: whole numbers only. */
  function snapshot(race) {
    const scores = {}, stats = {};
    for (let i = 0; i < race.list.length; i++) {
      const r = race.list[i];
      scores[r.id] = points(r);
      stats[r.id] = {
        lives: whole(r.lives, 3), gems: whole(r.gems, 999), letters: whole(r.letters, FULL), words: whole(r.words, 99),
        hits: whole(r.hits, 999), kos: whole(r.kos, 99), combo: whole(r.combo, T.COMBO_MAX), best: whole(r.best, T.COMBO_MAX),
      };
    }
    return { scores, stats };
  }

  /** Pick a race up where the server last heard of it: same scores, a clear road, and a new countdown. */
  function restore(race, snap) {
    const s = snap || {}, scores = s.scores || {}, stats = s.stats || {};
    for (let i = 0; i < race.items.length; i++) race.on('gone', null, race.items[i]);
    race.items.length = race.spent.length = race.path.length = 0;
    race.busy.fill(0);
    race.distance = isNum(s.distance) ? Math.max(0, Math.min(race.length, s.distance)) : 0;
    race.speed = speedAt(race.distance, race.length);
    race.time = race.distance / 30;
    race.dz = 0;
    race.nextRow = race.distance + T.RESUME_CLEAR_M;
    race.slalom = 0;
    race.rest = race.keep = race.gate = false;
    race.marks = 0;
    const share = race.distance / race.length;
    if (share >= 0.25) race.marks |= 1;
    if (share >= 0.5) race.marks |= 2;
    if (share >= 0.75) race.marks |= 4;
    if (share >= 0.9) race.marks |= 8;
    for (let i = 0; i < race.list.length; i++) {
      const r = race.list[i], st = stats[r.id] || {};
      if (isNum(scores[r.id])) r.score = whole(scores[r.id], T.MAX_SCORE);
      if (isNum(st.lives)) r.lives = whole(st.lives, 3) || T.BACK_LIVES;
      if (isNum(st.gems)) r.gems = whole(st.gems, 999);
      if (isNum(st.letters)) r.letters = whole(st.letters, FULL - 1);
      if (isNum(st.words)) r.words = whole(st.words, 99);
      if (isNum(st.hits)) r.hits = whole(st.hits, 999);
      if (isNum(st.kos)) r.kos = whole(st.kos, 99);
      if (isNum(st.combo)) r.combo = whole(st.combo, T.COMBO_MAX);
      if (isNum(st.best)) r.best = Math.max(r.combo, whole(st.best, T.COMBO_MAX));
      r.ready = true;
      r.x = r.lane * LANE_W;
      r.y = r.vy = r.vx = r.floor = r.down = r.power = r.bumped = r.wish = 0;
      // Nobody could line up on the empty road: the first row after "Go" hurts no one. (The countdown uses up its own share.)
      r.invuln = T.COUNT_S + T.BACK_SAFE_S;
      r.jumping = r.magnet = false;
    }
    reorder(race);
    race.phase = 'count';
    race.count = T.COUNT_S;
    race.left = 0;
    race.on('count', null, T.COUNT_S);
  }

  // --- One frame
  /** Barrels roll, sliders slide. */
  function shift(race, dt) {
    const items = race.items;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (it.type === 'barrel') {
        if (zOf(race, it) > -BARREL_WAKES) { it.rolls = true; it.at -= BARREL_SPEED * dt; }
      } else if (it.type === 'slider') it.x = (it.from + 0.5 - 0.5 * Math.cos(race.time * 2.4 + it.id)) * LANE_W;
    }
  }

  /** What was used up in this frame goes, and what is well behind the runners. */
  function sweep(race) {
    const items = race.items, spent = race.spent;
    for (let i = 0; i < spent.length; i++) spent[i].active = false;
    spent.length = 0;
    let n = 0;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (!it.active || zOf(race, it) > it.len + 12) race.on('gone', null, it);
      else items[n++] = it;
    }
    items.length = n;
  }

  function timers(race, r, dt) {
    if (r.power > 0) {
      r.power -= dt;
      if (r.power <= 0) { r.power = 0; race.on('powerEnd', r); }
    }
    if (r.down <= 0) return false;
    r.down -= dt;
    if (r.down <= 0) getUp(race, r);
    return true;
  }

  function finish(race) {
    const list = race.list;
    for (let i = 0; i < list.length; i++) {
      const r = list[i];
      if (r.alive && r.down <= 0) gain(r, POINTS.heart * r.lives);
    }
    race.phase = 'finale';
    race.left = T.FINALE_S;
    reorder(race);
    race.on('finish');
  }

  /** After the line: the road slows down, runners may still move, and nothing counts any more. */
  function finale(race, dt) {
    const list = race.list;
    race.speed = Math.max(6, race.speed * Math.exp(-0.9 * dt));
    race.dz = race.speed * dt;
    race.distance += race.dz;
    shift(race, dt);
    for (let i = 0; i < list.length; i++) {
      const r = list[i];
      if (r.alive && !timers(race, r, dt)) move(race, r, dt);
    }
    sweep(race);
    race.left -= dt;
    if (race.left <= 0) { race.left = 0; race.phase = 'over'; race.on('over'); }
  }

  function tick(race, dt) {
    race.dz = 0;
    if (race.phase === 'over') return;
    const list = race.list;
    race.age += dt;
    if (race.phase === 'ready') {
      race.left -= dt;
      let all = true;
      for (let i = 0; i < list.length; i++) if (list[i].alive && !list[i].ready) all = false;
      if (race.age > 1.2 && (race.left <= 0 || all)) { race.phase = 'count'; race.count = T.COUNT_S; race.on('count', null, T.COUNT_S); }
    } else if (race.phase === 'count') {
      const was = Math.ceil(race.count);
      race.count -= dt;
      if (race.count <= 0) { race.phase = 'run'; race.on('go'); } else if (Math.ceil(race.count) < was) race.on('count', null, Math.ceil(race.count));
    }
    if (race.phase === 'finale') { finale(race, dt); return; }
    if (race.phase !== 'run') {
      for (let i = 0; i < list.length; i++) if (list[i].alive) move(race, list[i], dt);
      return;
    }

    race.time += dt;
    race.speed = speedAt(race.distance, race.length);
    race.dz = race.speed * dt;
    race.distance += race.dz;
    const share = race.distance / race.length;
    if (share >= 0.25 && !(race.marks & 1)) { race.marks |= 1; race.on('milestone', null, 25); }
    if (share >= 0.5 && !(race.marks & 2)) { race.marks |= 2; race.on('milestone', null, 50); }
    if (share >= 0.75 && !(race.marks & 4)) { race.marks |= 4; race.on('milestone', null, 75); }
    if (share >= 0.9 && !(race.marks & 8)) { race.marks |= 8; race.on('sprint'); }
    road(race);
    shift(race, dt);

    let best = 0, bestPerson = 0, people = false;
    for (let i = 0; i < list.length; i++) {
      const r = list[i];
      if (!r.alive) continue;
      if (r.score > best) best = r.score;
      if (!r.isBot) { people = true; if (r.score > bestPerson) bestPerson = r.score; }
    }
    race.best = best;
    race.bestPerson = bestPerson;
    race.people = people;
    for (let i = 0; i < list.length; i++) {
      const r = list[i];
      if (!r.alive) continue;
      if (timers(race, r, dt)) { r.magnet = false; continue; }
      // Rush pulls things in from the lanes beside, and so does being far behind.
      r.magnet = r.power > 0 || r.score < best - T.TRAIL_PTS;
      gain(r, race.dz * POINTS.metre * multOf(r));
      if (r.isBot) think(race, r, dt);
      move(race, r, dt);
    }
    // Those in a Rush first: what they smash hurts nobody in this frame.
    for (let i = 0; i < list.length; i++) { const r = list[i]; if (r.alive && r.down <= 0 && r.power > 0) meet(race, r); }
    for (let i = 0; i < list.length; i++) { const r = list[i]; if (r.alive && r.down <= 0 && r.power <= 0) meet(race, r); }
    sweep(race);
    race.sorted += dt;
    if (race.sorted >= 0.25) reorder(race);
    if (race.distance >= race.length) finish(race);
  }

  window.SH_RUNNER_RACE = {
    createRace, tick, command, raceOver, rank, snapshot, restore, retire, speedAt, multOf,
    LANES, LANE_W, ROOF, TRUCK, RAMP, HEIGHT, LENGTHS, POINTS, T, zOf,
  };
})();
