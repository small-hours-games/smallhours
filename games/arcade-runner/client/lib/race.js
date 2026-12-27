// Midnight Runner: the race itself, without a picture. Who stands where, what the road brings,
// who hits what, what it is worth, how AI runners think, and when it starts and ends. tv.js draws it.
//
// The road is measured in metres from the start. An item lies `at` some metre; it reaches the
// runners when race.distance gets there. Heights are metres above the road. The race ends at a
// finish line `race.length` metres out; the highest score wins, and a runner who loses the last
// life is knocked down for a moment and comes back.
//
// The road is made of phrases (PHRASES below): hand-made patterns of 3 to 6 rows, with a quiet row between
// them. Whatever they bring, race.path is a lane that is clear for somebody who only steps aside, and it
// moves one lane a row at most. addRow() keeps that promise, not the author of a phrase.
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
  const TRAM = 16, TRAM_SPEED = 12, TRAM_WAKES = 90;
  const BEAM_Y = 1.3;         // the lower edge of a beam
  const TALL = 1.8, LOW = 0.9; // a runner on its feet, and in a slide
  const DIVE = -24;           // m/s: a slide in the air drops first
  const JET_Y = 4.6;          // it flies over everything there is
  const OVER_Y = 2.3;         // a pickup above a barrier: only a jump gets it clean
  const HEIGHT = { barrier: 1.1, slider: 1.1, barrel: 1.1, wall: 3.6, beam: 3.4, tram: 3.4 };
  const LENGTHS = { short: 1500, normal: 2400, long: 3600 };
  const POINTS = { metre: 2, gem: 50, high: 100, letter: 150, word: 500, heart: 100, shove: 50, smash: 25, near: 25 };
  const T = {
    KO_S: 2.5, BACK_LIVES: 2, BACK_SAFE_S: 2.0, HIT_SAFE_S: 1.4, STUMBLE_SAFE_S: 1.0, GRACE_M: 150,
    POWER_S: 6, COMBO_MAX: 20, COMBO_STEP: 0.1, FINALE_S: 4, RUN_IN_M: 60, TRAIL_PTS: 1500,
    MAGNET_X: 2.4, SPEED_MIN: 21, SPEED_MAX: 38, RAMP_FRAC: 0.8, READY_S: 15, COUNT_S: 3,
    RESUME_CLEAR_M: 45, MAX_SCORE: 99999,
    SLIDE_S: 0.7, SHIELD_SAFE_S: 1.0, JET_S: 4.5, JET_SAFE_S: 0.8, PULL_S: 7,
    NEAR_S: 1, NEAR_DODGE_S: 0.35, NEAR_Y: 0.6,
  };

  // --- The phrases
  // A row is five lanes from left to right:
  //   _ the clear way    . nothing    b barrier  B barrier with an arc of gems over it    n beam  N beam with gems under it
  //   w wall    W wall that the trampoline one row before throws you over    o barrel  O barrel that comes a little later
  //   s- a slider and the lane it slides to    j trampoline    t truck  T ramp and truck  C ramp and three trucks in a row
  //   | the track a tram comes down  M the tram itself    = still the truck of an earlier row
  // After it:  * a line of gems leads along the clear way to this row    + one gem on it
  // Level 1 is for everybody, 3 for the second half. in: the parts of the city it belongs to (m h k s, as in DISTRICTS).
  // Half of the time a phrase is laid as its own mirror image.
  const PHRASES = [
    // Barriers alone: the first thing anybody meets
    ['first steps', 1, 'mhks', '.b_..* .._b.+ b.._.* .b._.'],
    ['stairs', 1, 'mhks', '._b..* .b_.b+ ..b_.* ..._B'],
    ['two hops', 1, 'mhks', '.B_..* .._..+ .._B.*'],
    ['along the edge', 1, 'mhks', '_bB..* _..b.+ b_.b.*'],
    ['open side', 1, 'mhks', 'b.._b+ .b._B* ..b_.+'],
    // Night Market: vans to run on, awnings and washing lines to slide under
    ['the first van', 1, 'mk', 'T._b.* =._.b =b_..+ .._B.*'],
    ['between the vans', 1, 'mh', 't._.t* =b_.=+ .._b. b._B.*'],
    ['awnings', 1, 'm', '.N_n.* n._.n+ .n_N.*'],
    ['duck and hop', 2, 'ms', 'bN_.b* .B_nb+ N._bB*'],
    ['washing lines', 2, 'm', 'nb_Nb* .n_wb Nb._.* nw.b_'],
    ['market stalls', 2, 'm', 'wN_.w* tb_wb+ =._nB* b.b_w'],
    ['delivery', 2, 'mk', 'Tb_wb* =.b_w+ =B.b_* b.n._ .nb_T+'],
    // Harbour: containers to weave through, barrels, sliding crates
    ['bollards', 2, 'h', '.w_w.* w._.w+ .w_w.* B._.B'],
    ['container lane', 2, 'hk', 'w._.w* ww_B.+ .bw_w* b.w_w'],
    ['zigzag', 2, 'hks', '_wB.w* w_Bw.+ _w.wn* w_.bB'],
    ['the snake', 3, 'hk', 'w_wwB* ww_wB+ Bww_w* wB_ww+ w_wNw*'],
    ['loose barrels', 2, 'h', 'o._.b* .b_o.+ o._.O* .B_b.'],
    ['bowling', 3, 'h', 'bo_ob* o._wO+ .b_oB* wo_.o'],
    ['sliding crates', 2, 'h', 's-_b.* .b_s-+ s-_.B*'],
    ['the crate gate', 3, 'hk', 's-_s-* wB_nw+ s-_s-*'],
    // Skyway: trams, long roofs, gaps
    ['tram line', 2, 'k', '|._b.* |b_.B+ |.b_.* M.._b'],
    ['tram and beam', 3, 'k', '|N_wb* |._nB+ |wb_.* M.w_n'],
    ['the inside track', 3, 'k', '.b|_w* B.|_b+ b.|_n* .bM_w'],
    ['roof run', 2, 'k', 'C._b.* =._.n+ =b_.B* =.b_w =.n_.+'],
    ['girders', 2, 'k', 'nb_wb* .B_N. wB_bn* n.b_b'],
    ['sliding girders', 3, 'k', 's-_nw* Nw_s-+ bw._n* s-n_w'],
    // Sunrise Park: bounces and hurdles, big and open
    ['bounce', 1, 'hs', 'j._.b* =._B.+ =b_..*'],
    ['over the wall', 2, 'ks', 'j._bw* W._B. =n._.* b.w_b'],
    ['hurdles', 2, 's', 'BB_bb* .._.. bb_BB .._..* NN_nn'],
    ['ribbons', 2, 's', 'nN_bB* b.n_w+ .wB_n* bN_wb'],
    ['last rush', 3, 's', 'wB_ow* o.w_b Tw_Nb* =b_wo =wb_.*'],
  ];
  // One in each part of the city, always at the same share of the race: the moment one tells the others about.
  const SETS = [
    ['the delivery street', 0.17, 'T._.T* =N_n=+ =._.=* TN_nT+ =._.=* =._.='],
    ['the container maze', 0.40, 'Bw_wb* w_bwB ww_wB* Bbw_w wwb._* wBw_b'],
    ['two trams', 0.66, '|._.|* |B_B|+ |._.|* MN_NM+ .._..*'],
    ['the last party', 0.88, 'j._.j* W._.W =b_b=* BB_BB .._.. NN_NN* bB_Bb'],
  ];
  const DISTRICTS = [0, 0.27, 0.54, 0.80], PLACES = 'mhks';
  // From which metre each thing can turn up: easy first, one new thing at a time.
  const FROM = { b: 0, B: 0, T: 130, t: 130, C: 130, n: 200, N: 200, w: 320, W: 320, j: 420, o: 560, O: 560, s: 700, M: 700 };
  const LEVELS = [0, 0, 0.15, 0.48], POWER_FROM = 220;

  // No more of one thing than this at once: tv-lib/things.js has as many ready (its POOL), and makes none during a race.
  const MOST = { barrier: 16, truck: 18, ramp: 10, wall: 16, slider: 8, barrel: 12, trampoline: 8, gem: 44, letter: 5, beam: 10, tram: 4, power: 4, finish: 1 };

  const FULL_ROAD = 50;       // each thing is a draw call on the TV: with this many on the road no more gems are laid

  /** A phrase as stand() reads it. way: which of the five lanes is clear in each row. */
  function phrase(name, level, places, text) {
    const rows = text.split(' '), way = [], loot = [];
    let from = 0;
    for (let i = 0; i < rows.length; i++) {
      way.push(rows[i].indexOf('_'));
      loot.push(rows[i][5] || '');
      for (const c of rows[i]) from = Math.max(from, FROM[c] || 0);
    }
    return { name, level, places, rows, way, loot, from };
  }
  const PLAIN = PHRASES.map(p => phrase(...p));
  const PIECES = SETS.map(([name, share, text], i) => ({ ...phrase(name, 0, PLACES[i], text), share }));
  // Three kinds of AI runner. see: how many seconds ahead it looks; err: how often it misses at the
  // start; greed: how often it goes for something nice; hop: how often it jumps instead of stepping aside.
  const AI = [
    { see: 0.62, err: 0.06, greed: 0.5, hop: 0.45 },
    { see: 0.56, err: 0.08, greed: 0.8, hop: 0.6 },
    { see: 0.70, err: 0.11, greed: 0.4, hop: 0.3 },
  ];
  const AI_SLOPE = 0.0022, AI_MISS_MAX = 0.34, AI_BAND = 1200;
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
        alive: true, down: 0, power: 0, magnet: false, place: i + 1,
        // slide, jet, pull: seconds left. dive: it drops to the road to slide there. soft: it comes down from a flight.
        slide: 0, shield: false, jet: 0, pull: 0, dive: false, soft: false,
        // For close calls: where it was before the last step, when that was, what it only just cleared, the last one paid.
        leftX: 0, leftAt: -9, hair: 0, nearAt: -9, invuln: 0, flash: 0, bumped: 0,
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
      // The phrase being laid, its next row, whether it is mirrored, the last few, and which set pieces have been.
      now: null, line: 0, flip: false, lately: [-1, -1, -1, -1, -1], pieces: 0, quiet: 0, breaks: 0,
      out: Object.keys(MOST).reduce((all, type) => { all[type] = 0; return all; }, {}),   // how many of each are on the road
      soft: LANES.map(() => 0),                        // up to where a lane is a landing place
      airNext: 0, airEnd: 0,                           // the gems over the road for whoever flies
      gate: false, marks: 0, sorted: 0,
      best: 0, bestPerson: 0, people: false,
      rand: o.rand || Math.random, on: o.on || (() => {}),
    };
  }

  const zOf = (race, it) => race.distance - it.at;                       // > 0: it has reached the runners
  const xOf = it => (it.x ?? it.lane * LANE_W);
  const inLane = (it, x) => Math.abs(xOf(it) - x) < REACH;
  const isSolid = it => it.type === 'truck' || it.type === 'ramp' || it.type === 'tram';
  const topOf = it => (it.type === 'tram' ? HEIGHT.tram : ROOF);
  /** How high a truck, tram or ramp is where the runners are. */
  const heightNow = (race, it) => (it.type === 'ramp' ? ROOF * Math.max(0, Math.min(1, zOf(race, it) / it.len)) : topOf(it));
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
    if (race.out[type] >= MOST[type] || (type === 'gem' && race.items.length >= FULL_ROAD)) return null;
    race.out[type] += 1;
    const it = Object.assign({ id: ++race.ids, type, lane, at, len: 0, y: 0, active: true, met: 0 }, extra);
    if (type === 'gem' && it.high === undefined) it.high = it.y >= 2.5;
    race.items.push(it);
    race.on('spawn', null, it);
    return it;
  }

  const gem = (race, lane, at, y) => put(race, 'gem', lane, at, { y: y + 1 });
  const letter = (race, lane, at, y, idx) => put(race, 'letter', lane, at, { y, idx });

  /** Trucks in a row, often with a ramp up, and the better loot on the roofs. */
  function trucks(race, lane, at, ramp, n) {
    const limit = race.length - T.RUN_IN_M;
    let z = at, end = 0;
    if (at + TRUCK + (ramp ? RAMP : 0) > limit) return;
    if (ramp) { put(race, 'ramp', lane, z, { len: RAMP }); z += RAMP; }
    for (let i = 0; i < n; i++) {
      if (i && z + TRUCK > limit) break;
      put(race, 'truck', lane, z, { len: TRUCK });
      gem(race, lane, z + 4.5, ROOF);
      gem(race, lane, z + 10, ROOF);
      end = z + TRUCK;
      z = end + 5 + race.speed * 0.08;
    }
    race.busy[lane + 2] = end + Math.max(9, race.speed * 0.4);
    race.soft[lane + 2] = end + race.speed * 0.55;     // whoever drops off the roof lands before the next wall
  }

  /** Three gems along a jump over something low: from the start of a good jump to its landing. */
  function arc(race, lane, at) {
    const d = race.speed * 0.2;
    put(race, 'gem', lane, at - d, { y: 2 });
    put(race, 'gem', lane, at, { y: 2.8 });
    put(race, 'gem', lane, at + d, { y: 2 });
  }

  /** Would a tram that starts at `at` in this lane leave the clear way clear? It is driven here from its start until it
   *  has passed the runners. (The speed follows from the distance alone, so this is exactly what will happen.) */
  function tramFits(race, lane, at) {
    if (at + TRAM > race.length - T.RUN_IN_M || race.distance > at - TRAM_WAKES) return false;
    let d = at - TRAM_WAKES, z = at, from = 0;
    while (z + TRAM > d - 2) {
      d += speedAt(d, race.length) / 60;
      z -= TRAM_SPEED / 60;
      if (!from && z < d + 2) from = d;
    }
    // Between two rows a runner may be in the lane of either.
    const path = race.path, items = race.items;
    for (let i = 0; i < path.length; i++) {
      const a = i ? path[i - 1].at : -1e9, b = i + 1 < path.length ? path[i + 1].at : 1e9;
      if (path[i].lane === lane && a < d && b > from) return false;
    }
    // And it drives through nothing that stands there.
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (!it.active || it.y > 4 || it.at + it.len < z || it.at > at + TRAM) continue;
      if (it.lane === lane || (it.type === 'slider' && (it.from === lane || it.from + 1 === lane))) return false;
    }
    return true;
  }

  /** What the phrase says about one lane of a row. */
  function stand(race, c, lane, at, before, beside) {
    const i = lane + 2, speed = race.speed;
    if (c !== 'W' && race.busy[i] > at) return;
    if ((c === 'w' || c === 't' || c === 'n' || c === 'N') && race.soft[i] > at) return;
    switch (c) {
      case 'b': put(race, 'barrier', lane, at); break;
      case 'B': put(race, 'barrier', lane, at); arc(race, lane, at); break;
      case 'n': put(race, 'beam', lane, at); break;
      case 'N':
        put(race, 'beam', lane, at);
        for (let k = -1; k <= 1; k++) put(race, 'gem', lane, at + k * 3, { y: 0.75 });
        break;
      case 'w': case 'W': put(race, 'wall', lane, at); break;
      // A barrel comes early, so it must not be where the clear way was a moment ago.
      case 'o': case 'O': if (lane !== before) put(race, 'barrel', lane, at + (c === 'O' ? 6 : 0)); break;
      case 's': if (beside !== race.safe) put(race, 'slider', lane, at, { x: lane * LANE_W, from: Math.min(lane, beside) }); break;
      case 't': trucks(race, lane, at, false, 1); break;
      case 'T': trucks(race, lane, at, true, 1); break;
      case 'C': trucks(race, lane, at, true, 3); break;
      case 'M':
        if (!tramFits(race, lane, at)) break;
        put(race, 'tram', lane, at, { len: TRAM });
        race.busy[i] = at + TRAM + 9;
        break;
      case 'j':
        put(race, 'trampoline', lane, at);
        for (let k = 1; k <= 3; k++) {
          const t = k * 0.3;
          put(race, 'gem', lane, at + speed * t, { y: 1 + TRAMPOLINE * t - GRAVITY / 2 * t * t });
        }
        race.busy[i] = race.soft[i] = at + speed * 1.45;
        break;
    }
  }

  const partOf = share => (share >= DISTRICTS[3] ? 3 : share >= DISTRICTS[2] ? 2 : share >= DISTRICTS[1] ? 1 : 0);

  /** Which phrase is next: a set piece when it is due, else one that fits the place, the hour and where the clear way is. */
  function choose(race) {
    const at = race.nextRow, share = at / race.length, part = partOf(share), rnd = race.rand, piece = PIECES[part];
    race.line = 0;
    race.flip = rnd() < 0.5;
    if (share >= piece.share && at >= piece.from && !(race.pieces & (1 << part))) {
      race.pieces |= 1 << part;
      race.now = piece;
      return;
    }
    let sum = 0, pick = 0;
    for (let pass = 0; pass < 2; pass++) {
      if (pass) pick = rnd() * sum;
      for (let i = 0; i < PLAIN.length; i++) {
        const p = PLAIN[i];
        if (at < p.from || share < LEVELS[p.level] || race.lately.includes(i)) continue;
        if (p.level > 1 && !p.places.includes(PLACES[part])) continue;
        const way = race.flip ? 4 - p.way[0] : p.way[0];
        if (Math.abs(way - 2 - race.safe) > 2) continue;
        // Its own part of the city first; the easy ones become rare.
        const w = (p.places.length < 4 && p.places.includes(PLACES[part]) ? 3 : 1) * (p.level === 1 ? Math.max(0.3, 1.4 - share * 2.4) : 1.2);
        if (!pass) sum += w;
        else if ((pick -= w) <= 0) { race.now = p; race.lately.shift(); race.lately.push(i); return; }
      }
    }
    race.now = PLAIN[0];
  }

  /** The one the next power is for: whoever has the fewest points, a person before an AI runner. */
  function lastOne(race) {
    let last = null;
    for (let i = 0; i < race.list.length; i++) {
      const r = race.list[i];
      if (r.alive && (!last || (last.isBot && !r.isBot) || (last.isBot === r.isBot && r.score < last.score))) last = r;
    }
    return last;
  }

  /** A shield lasts until something hits it, so they pile up: there is a new one only when nobody carries one. */
  function shielded(race) {
    for (let i = 0; i < race.list.length; i++) if (race.list[i].shield) return true;
    return false;
  }

  /** A power on a quiet row, near whoever is last, and a better one the further behind that is. */
  function powerItem(race, at) {
    const last = lastOne(race), far = last && race.best - last.score > T.TRAIL_PTS, n = race.rand();
    const want = last ? last.lane : 0;
    let lane = Math.max(race.safe - 1, Math.min(race.safe + 1, want));
    if (Math.abs(lane) > 2 || race.busy[lane + 2] > at) lane = race.safe;
    let power = far ? (n < 0.6 ? 'jet' : n < 0.88 ? 'magnet' : 'shield') : n < 1 / 3 ? 'jet' : n < 2 / 3 ? 'magnet' : 'shield';
    if (power === 'shield' && shielded(race)) power = race.breaks & 1 ? 'jet' : 'magnet';
    // No flight that would still be in the air at the line
    if (power === 'jet' && at + race.speed * 6 > race.length) power = 'magnet';
    put(race, 'power', lane, at, { y: 1.25, power, high: true, to: null });
    return lane;
  }

  /** A lane for the letters O and R, over a barrier: as near the clear way as there is room. -9: none. */
  function letterLane(race, cells, flip, at) {
    let found = -9, best = 9;
    for (let i = 0; i < 5; i++) {
      const lane = i - 2, c = cells ? cells[flip ? 4 - i : i] : '.';
      if (lane === race.safe || race.busy[i] > at || !(c === '.' || c === 'b' || c === 'B' || c === 'n' || c === 'N' || c === 'w' || c === '_')) continue;
      const d = Math.abs(lane - race.safe) + (c === 'b' || c === 'B' ? 0 : 0.5);
      if (d < best) { best = d; found = lane; }
    }
    return found;
  }

  /** One row. The lane in race.path is always clear, and at most one step from the last one. */
  function addRow(race) {
    const at = race.nextRow, before = race.safe, n = ++race.rows, gap = 16 + (race.speed - T.SPEED_MIN) * 0.35;
    if (!race.now) {
      choose(race);
      // Late in the race one phrase now and then runs straight into the next.
      race.quiet = race.breaks && race.now.level && at > race.length * 0.6 && race.rand() < 0.3 ? 0 : 1;
    }
    const p = race.now, k = race.line, flip = race.flip, way = (flip ? 4 - p.way[k] : p.way[k]) - 2;
    const want = before + Math.sign(way - before);
    if (race.busy[want + 2] <= at) race.safe = want;
    const safe = race.safe;
    // Too far from where the phrase begins: one more quiet row.
    const quiet = race.quiet > 0 || (k === 0 && Math.abs(way - safe) > 0 && Math.abs(way - before) > 1);
    race.path.push({ at, lane: safe });
    if (race.path.length > 40) race.path.shift();
    race.nextRow += gap;

    // Every 8th row (5th in a sprint) carries the next letter of the word: H, U and S on the clear way,
    // O and R above a barrier beside it.
    const idx = n % (race.length <= LENGTHS.short ? 5 : 8) === 0 ? race.letter++ % WORD : -1;
    const cells = quiet ? null : p.rows[k];
    let taken = -9;
    if (idx >= 0) {
      if (idx & 1) taken = letterLane(race, cells, flip, at);
      if (taken > -9) { put(race, 'barrier', taken, at); letter(race, taken, at, OVER_Y, idx); }
      else letter(race, safe, at, 1.25, idx);
    }

    let loot = '*';
    if (quiet) {
      race.quiet = 0;
      race.breaks += 1;
      if (idx < 0 && at >= POWER_FROM && race.breaks % 3 === 0 && at < race.length - T.RUN_IN_M - 60) {
        if (powerItem(race, at) === safe) loot = '';
      } else if (idx >= 0) race.breaks -= race.breaks % 3 === 0 ? 1 : 0;    // a letter was in the way: the power comes next time
    } else {
      loot = p.loot[k];
      for (let i = 0; i < 5; i++) {
        const lane = i - 2, c = cells[flip ? 4 - i : i];
        if (lane === safe || lane === taken) continue;
        if (c === 's') {
          const right = (flip ? cells[4 - i - 1] : cells[i + 1]) === '-', other = right ? lane + 1 : lane - 1;
          if (other !== taken && race.busy[other + 2] <= at) stand(race, c, lane, at, before, other);
        } else stand(race, c, lane, at, before, 0);
      }
      if (++race.line >= p.rows.length) race.now = null;
    }
    // The gems lead the way: into the clear lane as soon as the last row is past.
    const onIt = idx >= 0 && taken === -9;
    if (loot === '*') {
      const free = race.busy[safe + 2] - Math.max(9, race.speed * 0.4);
      for (let i = quiet ? 2 : 1; i > 0; i--) { const z = at - gap * i / 3; if (race.rows > 1 && z > free + 1 && z > race.distance) gem(race, safe, z, 0); }
    }
    if (loot && !onIt) gem(race, safe, at, 0);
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

  /** Gems in the air for whoever flies, over the clear way: following them ends over a clear lane. */
  function airTrail(race) {
    const see = race.distance + VIEW, path = race.path;
    while (race.airNext < race.airEnd && race.airNext < see) {
      let lane = race.safe;
      for (let i = path.length - 1; i >= 0 && path[i].at >= race.airNext; i--) lane = path[i].lane;
      put(race, 'gem', lane, race.airNext, { y: JET_Y + 1, high: false });
      race.airNext += race.speed * 0.24;
    }
  }

  /** The magnet: what is about to pass beside it flies to the runner, unless somebody else is about to run into it. */
  function pullIn(race, dt) {
    const items = race.items, list = race.list, k = Math.min(1, dt * 16);
    let any = false;
    for (let i = 0; i < list.length; i++) if (list[i].magnet && list[i].alive && list[i].down <= 0) any = true;
    if (!any) return;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (!it.active || (it.type !== 'gem' && it.type !== 'letter')) continue;
      const z = zOf(race, it);
      if (z > TOUCH || z < -2 - race.speed * 0.2) continue;
      const x = xOf(it), home = it.lane * LANE_W;
      let to = null, near = T.MAGNET_X;
      for (let j = 0; j < list.length; j++) {
        const r = list[j];
        if (!r.alive || r.down > 0) continue;
        if (!r.magnet) { if (Math.abs(home - r.x) < REACH && Math.abs(r.y + 1 - it.y) <= 1.35) { to = null; break; } continue; }
        const d = Math.abs(x - r.x);
        if (d < near && Math.abs(r.y + 1 - it.y) <= highReach(r)) { near = d; to = r; }
      }
      if (!to) continue;
      it.x = x + (to.x - x) * k;
      it.y += (to.y + 1 - it.y) * k;
    }
  }

  /** The lane a runner can stand in right now without anything coming. */
  function clearLane(race) {
    for (let i = 0; i < race.path.length; i++) if (race.path[i].at > race.distance) return race.path[i].lane;
    return race.safe;
  }

  // --- Runners
  /** A magnet that was picked up also pulls things down from above a barrier. */
  const highReach = r => (r.pull > 0 ? 2.4 : 1.35);
  function wallBeside(race, r, lane) {
    if (r.y >= HEIGHT.tram - STEP || r.jet > 0) return false;
    const items = race.items;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (!it.active || (it.type !== 'truck' && it.type !== 'tram') || it.lane !== lane || r.y >= topOf(it) - STEP) continue;
      const z = zOf(race, it);
      if (z > -1 && z < it.len) return true;
    }
    return false;
  }

  const secondsTo = (race, it) => -(zOf(race, it) + (isSolid(it) ? 0 : TOUCH)) / (race.speed + (!it.rolls ? 0 : it.type === 'tram' ? TRAM_SPEED : BARREL_SPEED));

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
      const top = it.type === 'truck' || it.type === 'tram' ? topOf(it) - STEP : HEIGHT[it.type];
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
    r.leftX = r.x;
    r.leftAt = race.time;
    r.lane = lane;
    race.on('lane', r);
  }

  /** Down low for a moment; in the air it drops to the road first. */
  function slide(race, r) {
    if (r.jet > 0) return;
    r.wish = 0;
    if (r.late > 0 && r.vy <= 0) startSlide(race, r);
    else { r.dive = true; r.vy = Math.min(r.vy, DIVE); }
  }

  function startSlide(race, r) {
    const fresh = r.slide <= 0;
    r.slide = T.SLIDE_S;
    r.dive = false;
    if (fresh) race.on('slide', r);
  }

  function command(race, id, cmd) {
    const r = Object.prototype.hasOwnProperty.call(race.runners, id) ? race.runners[id] : null;
    if (!r || !r.alive || r.down > 0 || race.phase === 'over') return;
    if (cmd === 'left') step(race, r, -1);
    else if (cmd === 'right') step(race, r, 1);
    else if (cmd === 'slide') slide(race, r);
    else if (cmd === 'jump') {
      r.dive = false;
      r.wish = 0.14;           // a jump a moment too early still counts
      if (race.phase === 'ready' && !r.ready) { r.ready = true; race.on('ready', r); }
    }
  }

  /** True when the runner felt it. Early in the race it is only a stumble. */
  function hurt(race, r, it) {
    if (r.invuln > 0 || r.down > 0 || r.jet > 0 || r.soft) return false;
    r.flash = 1;
    if (race.distance < race.grace) {
      r.invuln = T.STUMBLE_SAFE_S;
      race.on('stumble', r, it);
      return true;
    }
    if (r.shield) {
      r.shield = false;
      r.invuln = T.SHIELD_SAFE_S;
      race.on('shieldBreak', r, it);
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
      r.wish = r.slide = r.pull = 0;
      r.dive = false;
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

  /** Over everything, up to the height of the gems up there. */
  function fly(race, r, dt) {
    const y = r.y;
    r.y += (JET_Y - r.y) * Math.min(1, dt * 6);
    r.vy = (r.y - y) / Math.max(dt, 0.001);
    r.jumping = r.soft = true;
    r.jet -= dt;
    if (r.jet > 0) return;
    r.jet = r.vy = 0;
    race.on('jetEnd', r);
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
      // Into the front of a truck or a tram: it costs a life, and throws the runner up on the roof.
      if (it.type !== 'ramp' && race.phase === 'run') {
        if (r.power > 0) { gain(r, POINTS.smash); race.on('smash', r, it); } else hurt(race, r, it);
        if (r.down > 0) return;
      }
      r.y = r.floor = top;
      r.vy = it.type === 'ramp' ? 0 : 5;
      if (r.vy) { r.slide = 0; r.dive = false; }
    }
    if (r.jet > 0) { fly(race, r, dt); return; }
    const grounded = r.vy <= 0 && r.y <= r.floor + STEP * (r.jumping ? 0 : 1) && r.floor >= r.y - 0.2;
    if (grounded) { r.y = r.floor; r.vy = 0; r.jumping = false; r.late = 0.1; }
    r.wish = Math.max(0, r.wish - dt);
    r.late = Math.max(0, r.late - dt);
    if (r.wish > 0 && r.late > 0 && r.vy <= 0) {
      r.wish = r.late = r.slide = 0;       // a jump ends a slide
      r.vy = JUMP;
      race.on('jump', r);
    }
    if (r.vy !== 0 || r.y > r.floor) {
      r.jumping = true;
      r.y += r.vy * dt - GRAVITY / 2 * dt * dt;
      r.vy -= GRAVITY * dt;
      if (r.vy <= 0 && r.y <= r.floor) { r.y = r.floor; r.vy = 0; r.jumping = false; }
    }
    if (r.slide > 0) r.slide = r.jumping && r.y > r.floor + STEP ? 0 : Math.max(0, r.slide - dt);
    if (r.jumping) return;
    if (r.soft) { r.soft = false; r.invuln = Math.max(r.invuln, T.JET_SAFE_S); }
    if (was) race.on('land', r);
    if (r.dive) startSlide(race, r);
  }

  /** An item is used up at the end of the frame, so that everyone who touched it in this frame counts. */
  function spend(race, it, how) {
    if (!it.end) race.spent.push(it);
    if (how > (it.end || 0)) it.end = how;
  }

  /** Does a pickup that lies in a lane touch this runner? */
  const touches = (r, it, dx, reach, high) => dx < reach && Math.abs(r.y + 1 - it.y) <= high;

  /** One shield is for one runner: of those who touch it in this frame, whoever has none and the fewest points. */
  function shieldFor(race, it, first) {
    let to = null;
    for (let i = 0; i < race.list.length; i++) {
      const r = race.list[i];
      if (!r.alive || r.down > 0 || r.shield || !touches(r, it, Math.abs(it.lane * LANE_W - r.x), REACH, highReach(r))) continue;
      if (!to || r.score < to.score) to = r;
    }
    return to || first;
  }

  /** A power. Whoever is far behind gets a shield on top of what it is, if nobody has one. */
  function empower(race, r, it) {
    const behind = r.score < race.best - T.TRAIL_PTS && !shielded(race);
    if (it.power === 'jet') {
      r.jet = T.JET_S;
      r.slide = r.wish = 0;
      r.dive = false;
      // Everybody who flies follows the same trail; it grows when a second one takes off.
      if (race.airNext < race.distance || race.airNext >= race.airEnd) race.airNext = race.distance + race.speed * 0.8;
      race.airEnd = Math.min(race.length - 10, race.distance + race.speed * (T.JET_S - 0.2));
    } else if (it.power === 'magnet') r.pull = T.PULL_S;
    else if (r.shield) gain(r, POINTS.high);          // one is enough
    if (it.power === 'shield' || behind) r.shield = true;
    race.on('power', r, it);
  }

  function take(race, r, it) {
    r.combo = Math.min(T.COMBO_MAX, r.combo + 1);
    if (r.combo > r.best) r.best = r.combo;
    if (it.power === 'shield' && !it.to) it.to = shieldFor(race, it, r);
    if (it.type === 'power' && (!it.to || it.to === r)) { empower(race, r, it); return; }
    const bit = it.type === 'letter' ? 1 << (it.idx % WORD) : 0;
    if (!bit || (r.letters & bit)) {                 // a letter the runner has already is worth a gem, somebody else's shield a high one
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
    const items = race.items, reach = r.magnet ? T.MAGNET_X : REACH, high = highReach(r);
    for (let i = 0; i < items.length; i++) {
      const it = items[i], type = it.type;
      if (!it.active || isSolid(it) || type === 'finish') continue;
      if (Math.abs(zOf(race, it)) > TOUCH) continue;
      // (What flies to a magnet is not for somebody else on its way: for them it is where it lay.)
      const dx = Math.abs(xOf(it) - r.x), top = HEIGHT[type];
      if (type === 'trampoline') {
        if (dx >= REACH || r.y > 0.7 || r.vy > 0) continue;
        r.vy = TRAMPOLINE;
        r.slide = 0;
        r.dive = false;
        r.y = Math.max(r.y, 0.3);
        r.jumping = true;
        race.on('bounce', r, it);
      } else if (top) {
        if (dx >= REACH || r.y >= top || it.end === 2) continue;       // 2: smashed in this frame
        if (type === 'beam' && r.y + (r.slide > 0 ? LOW : TALL) <= BEAM_Y) continue;
        if (r.power > 0) {
          spend(race, it, 2);
          gain(r, POINTS.smash);
          race.on('smash', r, it);
        } else if (hurt(race, r, it)) spend(race, it, 1);
      } else if (touches(r, it, r.magnet ? dx : Math.abs(it.lane * LANE_W - r.x), type === 'power' ? REACH : reach, high)) {
        spend(race, it, 1);
        take(race, r, it);
      }
    }
  }

  // --- Close calls
  function near(race, r, it) {
    r.hair = 0;
    if (race.time - r.nearAt < T.NEAR_S) return;
    r.nearAt = race.time;
    gain(r, POINTS.near);
    race.on('near', r, it);
  }

  /** Somebody stepped aside at the last moment, slid under a beam, or only just got over something. */
  function closeCalls(race) {
    const items = race.items, list = race.list;
    for (let i = 0; i < items.length; i++) {
      const it = items[i], top = it.type === 'truck' ? ROOF : HEIGHT[it.type];
      if (!top || !it.active || it.end || it.met === 2) continue;
      const z = zOf(race, it);
      if (z < -TOUCH) continue;
      const comes = !it.met, gone = z > TOUCH;
      if (!comes && !gone) continue;
      it.met = gone ? 2 : 1;
      for (let j = 0; j < list.length; j++) {
        const r = list[j];
        if (!r.alive || r.down > 0 || r.invuln > 0 || r.jet > 0 || r.soft || r.power > 0) continue;
        if (Math.abs(xOf(it) - r.x) >= REACH) {
          if (comes && r.y < top && race.time - r.leftAt < T.NEAR_DODGE_S && Math.abs(xOf(it) - r.leftX) < REACH
            && !(it.type === 'truck' && rampBefore(race, it))) near(race, r, it);
        } else if (it.type === 'beam' ? r.slide > 0 && r.y < BEAM_Y : !isSolid(it) && r.y >= top && r.y < top + T.NEAR_Y) r.hair = it.id;
        if (gone && r.hair === it.id) near(race, r, it);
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

  /** Is a lane good enough to go into for a prize? Yes when nothing comes, or something the runner would jump or slide past. */
  function daring(race, r, lane) {
    const danger = threat(race, r, lane, 0.95);
    if (!danger) return true;
    const it = danger.it;
    return danger.t > 0.42 && it.type !== 'wall' && it.type !== 'truck' && it.type !== 'tram' && (mind(race, r, it) & 2) > 0;
  }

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
      const it = danger.it, t = danger.t, m = mind(race, r, it), beam = it.type === 'beam';
      if ((m & 1) || (beam && r.slide > t)) return;
      const left = canStep(race, r, -1, 0.7), right = canStep(race, r, 1, 0.7);
      if (it.type !== 'wall' && it.type !== 'tram' && ((m & 2) || (!left && !right))) {
        if (t < (beam ? 0.22 : 0.4)) command(race, r.id, beam ? 'slide' : 'jump');
        return;
      }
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
    if (r.jet > 0) {                                 // up there: along the gems
      r.think = 0.12;
      for (let i = 0; i < items.length; i++) {
        const it = items[i], z = zOf(race, it);
        if (!it.active || it.type !== 'gem' || it.y < 4 || z > -1 || z < -race.speed * 0.4) continue;
        if (it.lane !== r.lane) step(race, r, Math.sign(it.lane - r.lane));
        return;
      }
      return;
    }
    r.think = 0.45;
    // Nothing in the way: go for something nice in the next lane.
    let nice = null;
    for (let i = 0; i < items.length && !nice; i++) {
      const it = items[i];
      if (!it.active || (it.type !== 'gem' && it.type !== 'letter' && it.type !== 'ramp' && it.type !== 'power' && it.type !== 'trampoline')) continue;
      if (Math.abs(it.lane - r.lane) !== 1 || it.y > 3) continue;
      const z = zOf(race, it);
      if (z < -race.speed * 0.3 && z > -race.speed * 0.9) nice = it;
    }
    if (nice && race.rand() < (nice.type === 'power' ? 0.9 : ai.greed) && !wallBeside(race, r, nice.lane) && daring(race, r, nice.lane)) step(race, r, nice.lane - r.lane);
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
    r.down = r.power = r.slide = r.jet = r.pull = 0;
    r.magnet = r.shield = r.dive = r.soft = false;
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
        shield: r.shield ? 1 : 0,
      };
    }
    return { scores, stats };
  }

  /** Pick a race up where the server last heard of it: same scores, a clear road, and a new countdown. */
  function restore(race, snap) {
    const s = snap || {}, scores = s.scores || {}, stats = s.stats || {};
    for (let i = 0; i < race.items.length; i++) race.on('gone', null, race.items[i]);
    race.items.length = race.spent.length = race.path.length = 0;
    for (const type in race.out) race.out[type] = 0;
    race.busy.fill(0);
    race.soft.fill(0);
    race.lately.fill(-1);
    race.now = null;
    race.line = race.quiet = race.breaks = race.airNext = race.airEnd = 0;
    race.distance = isNum(s.distance) ? Math.max(0, Math.min(race.length, s.distance)) : 0;
    race.speed = speedAt(race.distance, race.length);
    race.time = race.distance / 30;
    race.dz = 0;
    race.nextRow = race.distance + T.RESUME_CLEAR_M;
    race.gate = false;
    race.marks = 0;
    const share = race.distance / race.length;
    race.pieces = 0;                             // set pieces that would have been over by now
    for (let i = 0; i < PIECES.length; i++) if (share >= PIECES[i].share) race.pieces |= 1 << i;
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
      r.y = r.vy = r.vx = r.floor = r.down = r.power = r.bumped = r.wish = r.slide = r.jet = r.pull = 0;
      // Nobody could line up on the empty road: the first row after "Go" hurts no one. (The countdown uses up its own share.)
      r.invuln = T.COUNT_S + T.BACK_SAFE_S;
      r.shield = st.shield === 1;                // it has no time limit, so it is still there
      r.jumping = r.magnet = r.dive = r.soft = false;
      r.leftAt = r.nearAt = -9;
    }
    reorder(race);
    race.phase = 'count';
    race.count = T.COUNT_S;
    race.left = 0;
    race.on('count', null, T.COUNT_S);
  }

  // --- One frame
  /** Barrels roll, trams drive, sliders slide. */
  function shift(race, dt) {
    const items = race.items;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (it.type === 'barrel') {
        if (zOf(race, it) > -BARREL_WAKES) { it.rolls = true; it.at -= BARREL_SPEED * dt; }
      } else if (it.type === 'tram') {
        if (zOf(race, it) > -TRAM_WAKES) { it.rolls = true; it.at -= TRAM_SPEED * dt; }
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
      if (!it.active || zOf(race, it) > it.len + 12) { race.out[it.type] -= 1; race.on('gone', null, it); }
      else items[n++] = it;
    }
    items.length = n;
  }

  function timers(race, r, dt) {
    if (r.power > 0) {
      r.power -= dt;
      if (r.power <= 0) { r.power = 0; race.on('powerEnd', r); }
    }
    if (r.pull > 0) r.pull = Math.max(0, r.pull - dt);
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
    airTrail(race);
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
      r.magnet = r.power > 0 || r.pull > 0 || r.score < best - T.TRAIL_PTS;
      gain(r, race.dz * POINTS.metre * multOf(r));
      if (r.isBot) think(race, r, dt);
      move(race, r, dt);
    }
    pullIn(race, dt);
    // Those in a Rush first: what they smash hurts nobody in this frame.
    for (let i = 0; i < list.length; i++) { const r = list[i]; if (r.alive && r.down <= 0 && r.power > 0) meet(race, r); }
    for (let i = 0; i < list.length; i++) { const r = list[i]; if (r.alive && r.down <= 0 && r.power <= 0) meet(race, r); }
    closeCalls(race);
    sweep(race);
    race.sorted += dt;
    if (race.sorted >= 0.25) reorder(race);
    if (race.distance >= race.length) finish(race);
  }

  window.SH_RUNNER_RACE = {
    createRace, tick, command, raceOver, rank, snapshot, restore, retire, speedAt, multOf,
    LANES, LANE_W, ROOF, TRUCK, RAMP, TRAM, BEAM_Y, JET_Y, HEIGHT, LENGTHS, POINTS, T, zOf, PHRASES: PLAIN, PIECES, MOST, FULL_ROAD,
  };
})();
