import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';

const window = {};
new Function('window', readFileSync(new URL('./client/lib/race.js', import.meta.url), 'utf8'))(window);
const R = window.SH_RUNNER_RACE;
const DT = 1 / 60;
/** For tests that play many whole races: seconds alone, but past vitest's 5 s when the whole suite runs at once. */
const LONG = 60000;

function seeded(n) { return () => { n = (n + 0x6d2b79f5) | 0; let t = Math.imul(n ^ (n >>> 15), 1 | n); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
/** A race that is already running on an empty road with no end, where every hit counts from the start. */
function running(ids, items = [], seed = 1) {
  const log = [];
  const race = R.createRace(ids, { rand: seeded(seed), on: (name, r) => log.push(r ? `${name}:${r.id}` : name) });
  Object.assign(race, { phase: 'run', nextRow: 1e9, grace: 0, length: 1e9 });
  items.forEach((it, i) => race.items.push({ id: 1000 + i, len: 0, y: 0, active: true, ...it }));
  return { race, log, me: race.runners[ids[0]], run(s) { for (let t = 0; t < s; t += DT) R.tick(race, DT); } };
}

describe('the start of a Runner race', () => {
  const start = ids => { const log = []; const race = R.createRace(ids, { rand: seeded(1), on: (n, r, x) => log.push(n === 'count' ? x : n) }); return { race, log, run(s) { for (let t = 0; t < s; t += DT) R.tick(race, DT); } }; };

  it('waits for every person to jump, then counts 3, 2, 1, go', () => {
    const { race, log, run } = start(['p1', 'p2', 'bot_1']);
    run(3);
    R.command(race, 'p1', 'jump');
    run(3);
    expect(race.phase).toBe('ready');
    R.command(race, 'p2', 'jump');
    run(3.2);
    expect(race.phase).toBe('run');
    expect(log.filter(x => typeof x === 'number' || x === 'go')).toEqual([3, 2, 1, 'go']);
  });

  it('does not wait for ever for a phone that is asleep', () => {
    const { race, run } = start(['p1', 'p2']);
    R.command(race, 'p1', 'jump');
    run(14);
    expect(race.phase).toBe('ready');
    run(4.5);
    expect(race.phase).toBe('run');
  });

  it('stands still until then', () => {
    const { race, run } = start(['p1']);
    run(10);
    expect(race.distance).toBe(0);
    expect(race.items).toHaveLength(0);
  });
});

/** Keeps p1 on the clear way, as someone who reads the road perfectly would. */
function follow(race, late = 1.2) {
  const me = race.runners.p1;
  const next = race.path.find(p => p.at > race.distance - late);
  if (race.phase === 'run' && next && next.lane !== me.lane) R.command(race, 'p1', next.lane < me.lane ? 'left' : 'right');
}
const median = list => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
const TYPES = ['barrel', 'barrier', 'beam', 'finish', 'gem', 'letter', 'power', 'ramp', 'slider', 'tram', 'trampoline', 'truck', 'wall'];
const QUIET = ['barrier', 'gem', 'letter'];

describe('the Runner road', () => {
  it('always has a way through to the line, whatever it brings', () => {
    const met = new Set(), L = 3600;
    for (let seed = 1; seed <= 12; seed++) {
      let bad = '', line = 0;
      const race = R.createRace(['p1'], {
        rand: seeded(seed), length: L,
        on: (n, r, it) => {
          if (n === 'spawn') {
            met.add(it.type);
            if (it.at < 130 && !QUIET.includes(it.type)) bad = `${it.type} at ${it.at.toFixed(0)} m`;
            if (it.at >= L - 60 && it.type !== 'gem' && !(it.type === 'finish' && it.at === L)) bad = `${it.type} in the run-in`;
          }
          if (n === 'hit' || n === 'stumble' || n === 'smash' || n === 'down') bad = `${n} on the clear way at ${race.distance.toFixed(0)} m`;
          if (n === 'finish') line = race.time;
        },
      });
      race.phase = 'run';
      for (let i = 0; i < 60 * 200 && race.phase !== 'over'; i++) {
        follow(race);
        const before = race.distance;
        R.tick(race, DT);
        if (before >= 2880 && race.phase === 'run' && race.speed !== 38) bad = `speed ${race.speed} at ${before.toFixed(0)} m`;
        if (bad) expect.fail(`seed ${seed}: ${bad}`);   // expect() on every step is slow
      }
      expect(race.phase).toBe('over');
      expect(race.runners.p1.lives).toBe(3);
      expect(Math.abs(line - 119.4)).toBeLessThan(1);
    }
    expect([...met].sort()).toEqual(TYPES);
  }, LONG);

  // The promise the whole game rests on: nobody ever has to jump or slide. Powers are taken off the road, because
  // whoever flies cannot be hit; three seeds in four run at half the frame rate, and every third runner steps aside late.
  it.each([1500, 2400, 3600])('leaves the clear way clear in 200 races of %i m', length => {
    for (let seed = 1; seed <= 200; seed++) {
      let bad = '', before = null;
      const race = R.createRace(['p1'], {
        rand: seeded(seed * 31 + length), length, grace: 0,
        on: (n, r, it) => {
          if (n === 'spawn' && it.type === 'power') it.active = false;
          else if (n === 'hit' || n === 'smash' || n === 'blocked') bad = `${n} ${it ? it.type : ''} at ${race.distance.toFixed(0)} m`;
        },
      });
      race.phase = 'run';
      const dt = seed % 4 ? DT * 2 : DT, late = seed % 3 ? 1.2 : 6;
      while (race.phase === 'run') {
        follow(race, late);
        R.tick(race, dt);
        const last = race.path.at(-1);
        if (last !== before) { if (before && Math.abs(last.lane - before.lane) > 1) bad = `two lanes at ${last.at.toFixed(0)} m`; before = last; }
        if (bad) expect.fail(`seed ${seed}: ${bad}`);
      }
      expect(race.runners.p1.lives).toBe(3);
    }
  }, LONG * 3);

  it('is made of phrases that keep the rules by themselves', () => {
    expect(R.PHRASES.length).toBeGreaterThanOrEqual(20);
    expect(R.PIECES.map(p => p.places)).toEqual(['m', 'h', 'k', 's']);
    expect(new Set([...R.PHRASES, ...R.PIECES].map(p => p.name)).size).toBe(R.PHRASES.length + 4);
    for (const place of 'mhks') expect(R.PHRASES.filter(p => p.places.includes(place)).length, place).toBeGreaterThan(8);
    for (const p of [...R.PHRASES, ...R.PIECES]) {
      expect(p.rows.length, p.name).toBeGreaterThanOrEqual(3);
      expect(p.rows.length, p.name).toBeLessThanOrEqual(7);
      p.rows.forEach((row, i) => {
        expect(row, p.name).toMatch(/^[_.bBnNwWoOs\-jtTC|M=]{5}[*+]?$/);
        expect(row.split('_').length - 1, `${p.name}: one clear lane`).toBe(1);
        if (!i) return;
        expect(Math.abs(p.way[i] - p.way[i - 1]), `${p.name}: one step`).toBeLessThanOrEqual(1);
        expect('oO'.includes(row[p.way[i - 1]]), `${p.name}: a barrel comes where the way just was`).toBe(false);
      });
    }
  });

  it('brings every set piece once, in its own part of the city', () => {
    for (const length of [1500, 2400, 3600]) {
      for (let seed = 1; seed <= 10; seed++) {
        const seen = [];
        const race = R.createRace(['p1'], { rand: seeded(seed), length });
        race.phase = 'run';
        let last = null;
        while (race.phase === 'run') {
          follow(race);
          R.tick(race, DT * 2);
          if (race.now !== last) { last = race.now; if (last && last.level === 0) seen.push([last.places, race.nextRow / length]); }
        }
        expect(seen.map(x => x[0]).join('')).toBe('mhks');
        [[0, 0.27], [0.27, 0.54], [0.54, 0.80], [0.80, 1]].forEach(([from, to], i) => {
          expect(seen[i][1]).toBeGreaterThan(from);
          expect(seen[i][1]).toBeLessThan(to);
        });
      }
    }
  }, LONG);

  it('never has more on it than the TV has ready, and few enough things to draw', () => {
    const max = {};
    let all = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const race = R.createRace(['p1', 'bot_1', 'bot_2', 'bot_3'], { rand: seeded(seed), length: 3600 });
      race.phase = 'run';
      while (race.phase === 'run') {
        follow(race);
        R.tick(race, DT * 2);
        all = Math.max(all, race.items.length);
        for (const type in race.out) max[type] = Math.max(max[type] || 0, race.out[type]);
      }
      const now = {};
      for (const it of race.items) now[it.type] = (now[it.type] || 0) + 1;
      for (const type in race.out) expect(race.out[type], type).toBe(now[type] || 0);     // it counts right
    }
    for (const type in max) expect(max[type], type).toBeLessThanOrEqual(R.MOST[type]);
    expect(all).toBeLessThanOrEqual(R.FULL_ROAD + 10);
  }, LONG);

  it('sends a tram only where there is time to see it coming, and never into the run-in', () => {
    let trams = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const race = R.createRace(['p1'], {
        rand: seeded(seed), length: 2400,
        on: (n, r, it) => {
          if (n !== 'spawn' || it.type !== 'tram') return;
          trams += 1;
          expect(it.at - race.distance).toBeGreaterThanOrEqual(90);
          expect(it.at + it.len).toBeLessThanOrEqual(2400 - 60);
          expect([it.len, it.rolls]).toEqual([16, undefined]);
        },
      });
      race.phase = 'run';
      while (race.phase === 'run') {
        follow(race);
        R.tick(race, DT * 2);
        for (const it of race.items) {
          if (it.type !== 'tram' || !it.rolls) continue;
          if (race.distance > 2340) expect.fail('a tram in the run-in');
          // It drives through nothing.
          for (const q of race.items) if (q !== it && q.lane === it.lane && q.y < 4 && q.at + q.len > it.at && q.at < it.at + 16) expect.fail(`a tram through a ${q.type}, seed ${seed}`);
        }
      }
    }
    expect(trams).toBeGreaterThan(40);
  }, LONG);

  it('does not trust a phrase: no tram and no barrel where the clear way was while they came', () => {
    /** What a phrase that is made up here puts on the road, at 600 m or later. */
    const laid = (rows, from = 600) => {
      const road = [];
      const race = R.createRace(['p1'], { rand: () => 0.7, length: 2400, on: (n, r, it) => { if (n === 'spawn') road.push(it.type); } });
      Object.assign(race, { phase: 'run', distance: from, nextRow: from + 100, safe: 0, flip: false, quiet: 0, line: 0 });
      race.path.push({ at: from + 60, lane: 0 }, { at: from + 80, lane: 0 });
      race.now = { name: 'x', level: 1, places: 'mhks', rows, way: rows.map(r => r.indexOf('_')), loot: rows.map(() => ''), from: 0 };
      while (race.phase === 'run' && race.now && race.now.name === 'x') R.tick(race, DT);
      return road;
    };
    expect(laid(['|._..', '|._..', '|._..', 'M._..'])).toContain('tram');
    expect(laid(['.._..', '.._..', '.._..', '._M..'])).not.toContain('tram');      // it would meet them in the middle lane
    expect(laid(['b._..', 'b._..', 'b._..', 'M._..'])).not.toContain('tram');      // it would drive through the barriers
    expect(laid(['|._..', '|._..', '|._..', 'M._..'], 2170)).not.toContain('tram'); // too near the line
    expect(laid(['.._..', '._...', '_o...'])).not.toContain('barrel');
    expect(laid(['.._..', '._...', '_.o..'])).toContain('barrel');
  });

  it('is the same road for the same seed', () => {
    const lay = seed => {
      const road = [];
      const race = R.createRace(['p1', 'bot_1'], { rand: seeded(seed), length: 1500, on: (n, r, it) => { if (n === 'spawn') road.push(`${it.type} ${it.lane} ${it.at.toFixed(2)} ${it.power || ''}`); } });
      race.phase = 'run';
      while (race.phase === 'run') { follow(race); R.tick(race, DT); }
      return [road.join('|'), race.runners.bot_1.score];
    };
    expect(lay(5)).toEqual(lay(5));
    expect(lay(5)[0]).not.toBe(lay(6)[0]);
  });

  it('is as long as the race: a sprint and a classic end at their own line', () => {
    for (const [length, seconds] of [[1500, 49.8], [2400, 79.6]]) {
      const race = R.createRace(['p1'], { rand: seeded(4), length });
      race.phase = 'run';
      while (race.phase === 'run' && race.time < 300) { follow(race); R.tick(race, DT); }
      expect(race.phase).toBe('finale');
      expect(Math.abs(race.time - seconds)).toBeLessThan(1);
      expect(race.distance).toBeGreaterThanOrEqual(length);
    }
    expect(R.speedAt(0, 2400)).toBe(21);
    expect(R.speedAt(960, 2400)).toBeCloseTo(29.5);
    expect(R.speedAt(1920, 2400)).toBe(38);
    expect(R.speedAt(5000, 2400)).toBe(38);
  });

  it('starts with barriers only', () => {
    const race = R.createRace(['p1'], { rand: seeded(3) });
    race.phase = 'run';
    R.tick(race, DT);
    expect(new Set(race.items.map(i => i.type)).has('wall')).toBe(false);
    expect(race.items.every(i => i.at < 130 ? QUIET.includes(i.type) : true)).toBe(true);
  });

  it('hands out H, O, U, R, S in turn: every 8th row, every 5th in a sprint', () => {
    for (const [length, every] of [[2400, 8], [1500, 5]]) {
      const letters = [];
      const race = R.createRace(['p1'], { rand: seeded(7), length, on: (n, r, it) => { if (n === 'spawn' && it.type === 'letter') letters.push({ it: { ...it }, row: race.rows, clear: race.safe }); } });
      race.phase = 'run';
      while (race.phase === 'run') { follow(race); R.tick(race, DT); }
      expect(letters.length).toBeGreaterThan(8);
      letters.forEach((l, i) => {
        expect(l.it.idx).toBe(i % 5);
        expect(l.row).toBe((i + 1) * every);
        if (l.it.idx % 2 === 0) expect([l.it.lane, l.it.y]).toEqual([l.clear, 1.25]);
        else if (l.it.lane !== l.clear) expect(l.it.y).toBe(2.3);
      });
    }
  });

  it('calls the quarters and the final sprint once each', () => {
    const calls = [];
    const race = R.createRace(['p1'], { rand: seeded(2), length: 1500, on: (n, r, x) => { if (n === 'milestone') calls.push(x); if (n === 'sprint') calls.push(`sprint ${Math.round(race.distance)}`); } });
    race.phase = 'run';
    while (race.phase === 'run') { follow(race); R.tick(race, DT); }
    expect(calls).toEqual([25, 50, 75, 'sprint 1350']);
  });
});

describe('a runner', () => {
  it('jumps on a truck, runs along the roof and drops off the end unhurt', () => {
    const { race, me, run } = running(['p1'], [{ type: 'truck', lane: 0, at: 10, len: 14 }]);
    run(0.1);
    R.command(race, 'p1', 'jump');
    run(0.75);
    expect(me.y).toBe(R.ROOF);
    expect(me.jumping).toBe(false);
    run(1);
    expect(me.y).toBe(0);
    expect(me.lives).toBe(3);
  });

  it('runs up a ramp without jumping', () => {
    const { me, run } = running(['p1'], [{ type: 'ramp', lane: 0, at: 5, len: 5 }, { type: 'truck', lane: 0, at: 10, len: 14 }]);
    let last = 0, rise = 0;
    for (let i = 0; i < 60; i++) { run(DT / 2); rise = Math.max(rise, me.y - last); last = me.y; }
    expect(me.y).toBe(R.ROOF);
    expect(rise).toBeLessThan(0.3);
    expect(me.lives).toBe(3);
  });

  it('loses one life on the front of a truck and lands on its roof', () => {
    const { me, run } = running(['p1'], [{ type: 'truck', lane: 0, at: 10, len: 14 }]);
    run(0.65);
    expect(me.lives).toBe(2);
    expect(me.y).toBeGreaterThanOrEqual(R.ROOF);
    run(2);
    expect(me.lives).toBe(2);
  });

  it('cannot walk into the side of a truck', () => {
    const { race, me, log, run } = running(['p1'], [{ type: 'truck', lane: 1, at: 2, len: 14 }]);
    run(0.2);
    R.command(race, 'p1', 'right');
    expect(me.lane).toBe(0);
    expect(log).toContain('blocked:p1');
    run(0.2);
    expect(me.lives).toBe(3);
  });

  it.each([['barrier', 3], ['barrel', 3], ['wall', 2]])('that jumps at a %s has %i lives left', (type, lives) => {
    const { race, me, run } = running(['p1'], [{ type, lane: 0, at: 14 }]);
    run(type === 'barrel' ? 0.1 : 0.3);
    R.command(race, 'p1', 'jump');
    run(1.2);
    expect(me.lives).toBe(lives);
  });

  it('is thrown higher than a wall by a trampoline', () => {
    const { me, run } = running(['p1'], [{ type: 'trampoline', lane: 0, at: 5 }]);
    let top = 0;
    for (let i = 0; i < 80; i++) { run(DT / 2); top = Math.max(top, me.y); }
    expect(top).toBeGreaterThan(R.HEIGHT.wall);
    run(1);
    expect(me.y).toBe(0);
  });

  it('pushes a rival one lane over, but not off the road or into something', () => {
    const a = running(['p1', 'p2']);              // lanes -1 and 1
    R.command(a.race, 'p1', 'right');
    R.command(a.race, 'p1', 'right');
    expect([a.me.lane, a.race.runners.p2.lane]).toEqual([1, 2]);
    R.command(a.race, 'p1', 'right');
    expect([a.me.lane, a.race.runners.p2.lane]).toEqual([2, 2]);
    const b = running(['p1', 'p2'], [{ type: 'wall', lane: 2, at: 6 }]);
    R.command(b.race, 'p1', 'right');
    R.command(b.race, 'p1', 'right');
    expect(b.race.runners.p2.lane).toBe(1);
    b.run(1);
    expect(b.race.runners.p2.lives).toBe(3);
  });

  it('still jumps when the button comes a moment before landing', () => {
    const { race, me, log, run } = running(['p1']);
    R.command(race, 'p1', 'jump');
    run(0.76);
    R.command(race, 'p1', 'jump');
    run(0.3);
    expect(log.filter(x => x === 'jump:p1')).toHaveLength(2);
    expect(me.y).toBeGreaterThan(0.5);
  });
});

describe('a slide', () => {
  it('lasts 0.7 seconds and goes under a beam that hurts whoever stands', () => {
    const t = running(['p1'], [{ type: 'beam', lane: 0, at: 10 }]);
    t.run(0.3);
    R.command(t.race, 'p1', 'slide');
    expect(t.me.slide).toBe(0.7);
    t.run(0.3);
    expect([t.me.lives, t.log.filter(x => x === 'slide:p1').length]).toEqual([3, 1]);
    expect(t.me.slide).toBeGreaterThan(0.3);
    t.run(0.5);
    expect(t.me.slide).toBe(0);
    const up = running(['p1'], [{ type: 'beam', lane: 0, at: 10 }]);
    up.run(0.6);
    expect(up.me.lives).toBe(2);
    const jump = running(['p1'], [{ type: 'beam', lane: 0, at: 14 }]);
    jump.run(0.35);
    R.command(jump.race, 'p1', 'jump');
    jump.run(0.6);
    expect(jump.me.lives).toBe(2);                 // a beam is no hurdle
  });

  it('does not help against a barrier', () => {
    const { race, me, run } = running(['p1'], [{ type: 'barrier', lane: 0, at: 10 }]);
    run(0.3);
    R.command(race, 'p1', 'slide');
    run(0.4);
    expect(me.lives).toBe(2);
  });

  it('is a fast drop in the air, and then the slide', () => {
    const { race, me, log, run } = running(['p1']);
    run(0.1);
    R.command(race, 'p1', 'jump');
    run(0.4);
    expect(me.y).toBeGreaterThan(2);
    R.command(race, 'p1', 'slide');
    expect(me.slide).toBe(0);
    run(0.15);
    expect(me.y).toBe(0);
    expect(me.slide).toBeGreaterThan(0.5);
    expect(log.filter(x => x !== 'lane:p1')).toEqual(['jump:p1', 'land:p1', 'slide:p1']);
  });

  it('ends with a jump, and a jump on the way down calls it off', () => {
    const { race, me, log, run } = running(['p1']);
    run(0.1);
    R.command(race, 'p1', 'slide');
    run(0.1);
    R.command(race, 'p1', 'jump');
    run(0.05);
    expect(me.slide).toBe(0);
    expect(me.y).toBeGreaterThan(0.2);
    run(0.3);
    R.command(race, 'p1', 'slide');
    R.command(race, 'p1', 'jump');
    run(0.5);
    expect(log.filter(x => x === 'slide:p1')).toHaveLength(1);
  });

  it('before the start leaves nothing behind for the race', () => {
    const log = [];
    const race = R.createRace(['p1'], { rand: seeded(1), on: n => log.push(n) });
    R.command(race, 'p1', 'slide');
    R.tick(race, DT);
    expect(log).toEqual(['slide']);
    expect(race.runners.p1.ready).toBe(false);
    for (let t = 0; t < 1; t += DT) R.tick(race, DT);
    expect([race.runners.p1.slide, race.runners.p1.dive]).toEqual([0, false]);
  });
});

describe('a tram', () => {
  const tram = (lane, at) => [{ type: 'tram', lane, at, len: 16 }];

  it('comes towards the runners at 12 m/s with its lights on', () => {
    const { race, run } = running(['p1'], tram(1, 110));
    const it0 = race.items[0];
    run(0.5);
    expect([it0.rolls, it0.at]).toEqual([undefined, 110]);
    run(1.5);
    expect(it0.rolls).toBe(true);
    const at = it0.at;
    run(0.5);
    expect(at - it0.at).toBeGreaterThan(5.7);
    expect(at - it0.at).toBeLessThan(6.5);
  });

  it('costs a life in front and is a wall at the side', () => {
    const { me, run } = running(['p1'], tram(0, 60));
    run(2.2);
    expect([me.lives, me.hits]).toEqual([2, 1]);
    const side = running(['p1'], tram(1, 40));
    while (side.race.distance < side.race.items[0].at + 3) R.tick(side.race, DT);
    R.command(side.race, 'p1', 'right');
    expect(side.me.lane).toBe(0);
    expect(side.log).toContain('blocked:p1');
  });
});

describe('the powers', () => {
  const power = (what, at = 10) => ({ type: 'power', power: what, lane: 0, at, y: 1.25 });

  it('a shield takes one hit: no life, no combo lost, a second to get away', () => {
    const { race, me, log, run } = running(['p1'], [power('shield'), { type: 'wall', lane: 0, at: 20 }, { type: 'wall', lane: 0, at: 60 }]);
    run(0.6);
    expect(me.shield).toBe(true);
    while (me.shield && race.distance < 30) R.tick(race, DT);
    expect(log.filter(x => /power|shield|hit/.test(x))).toEqual(['power:p1', 'shieldBreak:p1']);
    expect([me.shield, me.lives, me.hits, me.combo]).toEqual([false, 3, 0, 1]);
    expect(me.invuln).toBeGreaterThan(0.9);
    run(3);
    expect([me.lives, me.hits]).toEqual([2, 1]);
  });

  it('a second shield is worth 100 points instead', () => {
    const { race, me, run } = running(['p1'], [power('shield')]);
    me.shield = true;
    run(1);
    expect(me.shield).toBe(true);
    expect(Math.abs(me.score - race.distance * 2 - 100)).toBeLessThan(3);
  });

  it('a jet flies over everything for 4.5 s, along gems laid in the air, and lands safely', () => {
    const things = ['wall', 'beam', 'barrier', 'wall', 'beam', 'wall'].map((type, i) => ({ type, lane: 0, at: 14 + i * 12 }));
    const { race, me, log, run } = running(['p1'], [power('jet'), { type: 'truck', lane: 0, at: 90, len: 14 }, ...things]);
    const air = [];
    race.on = (n, r, it) => { if (n === 'spawn') air.push({ ...it }); else if (r) log.push(n); };
    run(0.6);
    expect(me.jet).toBeGreaterThan(4);
    run(1);
    expect(me.y).toBeGreaterThan(4.4);
    expect(me.y).toBeLessThan(4.7);
    R.command(race, 'p1', 'slide');
    R.command(race, 'p1', 'jump');
    run(0.1);
    expect(me.y).toBeGreaterThan(4.4);              // nothing brings it down early
    while (me.jet > 0) R.tick(race, DT);
    expect(air.length).toBeGreaterThanOrEqual(12);
    expect(air.every(g => g.type === 'gem' && g.y > 5 && !g.high)).toBe(true);
    expect(me.gems).toBeGreaterThanOrEqual(12);
    race.items.push({ id: 7000, type: 'wall', lane: 0, at: race.distance + 13, len: 0, y: 0, active: true });
    while (me.y > 0) R.tick(race, DT);
    expect(me.invuln).toBeGreaterThan(0.75);
    run(0.6);
    expect([me.lives, me.hits]).toEqual([3, 0]);
    expect(log.filter(n => n === 'jetEnd' || n === 'land')).toEqual(['jetEnd', 'land']);
  });

  it('the gems in the air hang over the clear way', () => {
    let seen = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const race = R.createRace(['p1'], {
        rand: seeded(seed), length: 2400,
        on: (n, r, it) => {
          if (n !== 'spawn' || it.type !== 'gem' || it.y !== R.JET_Y + 1) return;
          seen += 1;
          const row = race.path.find(p => p.at >= it.at);
          expect(it.lane).toBe(row ? row.lane : race.safe);
        },
      });
      race.phase = 'run';
      while (race.distance < 600) { follow(race); R.tick(race, DT); }
      race.items.push({ id: 9000, type: 'power', power: 'jet', lane: race.runners.p1.lane, at: race.distance + 3, len: 0, y: 1.25, active: true });
      race.out.power += 1;
      while (race.distance < 800) { follow(race); R.tick(race, DT); }
      expect(race.runners.p1.hits).toBe(0);
    }
    expect(seen).toBeGreaterThan(100);
  });

  it('a magnet pulls for 7 seconds, from the lanes beside and from above', () => {
    const { race, me, run } = running(['p1'], [power('magnet'), { type: 'gem', lane: 1, at: 30, y: 1 }, { type: 'gem', lane: -1, at: 40, y: 2.8 }, { type: 'gem', lane: 2, at: 50, y: 1 }]);
    run(0.6);
    expect(me.pull).toBeGreaterThan(6.8);
    run(1.8);
    expect(me.gems).toBe(2);
    expect(me.magnet).toBe(true);
    run(5.4);
    expect([me.pull, me.magnet]).toEqual([0, false]);
    expect(race.distance).toBeGreaterThan(100);
  });

  it('a magnet takes nothing from somebody who is about to run into it', () => {
    const { race, me, run } = running(['p1', 'p2'], [{ type: 'gem', lane: 1, at: 20, y: 1 }]);
    R.command(race, 'p1', 'right');                 // lanes 0 and 1
    me.pull = 5;
    run(1.2);
    expect(race.runners.p2.gems).toBe(1);
  });

  it('whoever is far behind gets a shield on top', () => {
    const t = running(['p1', 'p2'], [power('magnet')]);
    t.me.lane = 0; t.me.x = 0;
    t.race.runners.p2.score = 4000;
    t.run(1);
    expect([t.me.pull > 0, t.me.shield]).toEqual([true, true]);
    const even = running(['p1', 'p2'], [power('magnet')]);
    even.me.lane = 0; even.me.x = 0;
    even.run(1);
    expect([even.me.pull > 0, even.me.shield]).toEqual([true, false]);
  });

  it('one shield is for one runner: whoever has the fewest points of those who touch it', () => {
    for (const poor of ['p1', 'p2', 'p3']) {
      const { race, log, run } = running(['p1', 'p2', 'p3'], [{ ...power('shield'), high: true }]);
      for (const r of race.list) Object.assign(r, { lane: 0, x: 0, score: r.id === poor ? 100 : 900 });
      const before = race.list.map(r => r.score);
      run(0.6);
      expect(race.list.filter(r => r.shield).map(r => r.id)).toEqual([poor]);
      expect(log.filter(x => /^power:/.test(x))).toEqual([`power:${poor}`]);
      expect(log.filter(x => /^gem:/.test(x))).toHaveLength(2);
      race.list.forEach((r, i) => expect(Math.abs(r.score - before[i] - race.distance * 2 - (r.id === poor ? 0 : 100))).toBeLessThan(6));
    }
  });

  it('no shield on top while somebody has one', () => {
    const t = running(['p1', 'p2'], [power('magnet')]);
    t.me.lane = 0; t.me.x = 0;
    Object.assign(t.race.runners.p2, { score: 4000, shield: true });
    t.run(1);
    expect([t.me.pull > 0, t.me.shield]).toEqual([true, false]);
  });

  it('are an even mix, and no new shield comes while somebody has one', () => {
    const mix = worn => {
      const n = { jet: 0, magnet: 0, shield: 0 };
      for (let seed = 1; seed <= 60; seed++) {
        const race = R.createRace(['p1', 'p2'], { rand: seeded(seed), length: 3600, on: (what, r, it) => { if (what === 'spawn' && it.type === 'power') { n[it.power] += 1; it.active = false; } } });
        race.phase = 'run';
        while (race.distance < 1500) { for (const r of race.list) Object.assign(r, { score: 0, shield: worn, invuln: 9 }); R.tick(race, DT * 3); }
      }
      const all = n.jet + n.magnet + n.shield;
      expect(all).toBeGreaterThan(100);
      return [n.jet / all, n.magnet / all, n.shield / all];
    };
    for (const share of mix(false)) expect(Math.abs(share - 1 / 3)).toBeLessThan(0.1);
    const [jet, magnet, shield] = mix(true);
    expect(shield).toBe(0);
    expect(Math.abs(jet - magnet)).toBeLessThan(0.2);
  }, LONG);

  it('three or four shields at the same time are rare', () => {
    let many = 0, all = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const race = R.createRace(['p1', 'bot_1', 'bot_2', 'bot_3'], { rand: seeded(seed), length: 2400 });
      race.phase = 'run';
      while (race.phase === 'run') { follow(race); R.tick(race, DT); all += 1; if (race.list.filter(r => r.shield).length > 2) many += 1; }
    }
    expect(many / all).toBeLessThan(0.02);          // it was 0.17 when shields came whatever anybody had
  }, LONG);

  it('come better and nearer for whoever is far behind', () => {
    const share = gap => {
      let jets = 0, all = 0;
      for (let seed = 1; seed <= 60; seed++) {
        const race = R.createRace(['p1', 'p2'], { rand: seeded(seed), length: 3600, on: (n, r, it) => { if (n === 'spawn' && it.type === 'power') { all += 1; if (it.power === 'jet') jets += 1; expect(Math.abs(it.lane - race.safe)).toBeLessThanOrEqual(1); it.active = false; } } });
        race.phase = 'run';
        while (race.distance < 1500) { race.runners.p1.score = 0; race.runners.p2.score = gap; R.tick(race, DT * 3); }
      }
      expect(all).toBeGreaterThan(100);
      return jets / all;
    };
    expect(share(5000)).toBeGreaterThan(share(500) + 0.15);
  }, LONG);

  it('are gone after a knock-down, a new start or leaving', () => {
    const { race, me } = running(['p1', 'p2', 'p3']);
    const give = r => Object.assign(r, { jet: 3, pull: 4, shield: true, slide: 0.5 });
    give(me);
    R.restore(race, { distance: 500, scores: {}, stats: {} });
    expect([me.jet, me.pull, me.shield, me.slide]).toEqual([0, 0, false, 0]);
    give(me);
    R.retire(race, 'p1');
    expect([me.jet, me.pull, me.shield, me.slide]).toEqual([0, 0, false, 0]);
  });
});

describe('a close call', () => {
  const near = t => t.log.filter(x => x === 'near:p1').length;

  it('is a step aside at the last moment, not one in good time', () => {
    const t = running(['p1'], [{ type: 'wall', lane: 0, at: 20 }]);
    while (t.race.distance < 15) R.tick(t.race, DT);
    R.command(t.race, 'p1', 'right');
    t.run(0.5);
    expect([near(t), t.me.lives]).toEqual([1, 3]);
    expect(Math.abs(t.me.score - t.race.distance * 2 - 25)).toBeLessThan(0.01);
    const early = running(['p1'], [{ type: 'wall', lane: 0, at: 20 }]);
    early.run(0.3);
    R.command(early.race, 'p1', 'right');
    early.run(1);
    expect(near(early)).toBe(0);
    const front = running(['p1'], [{ type: 'truck', lane: 0, at: 20, len: 14 }]);
    while (front.race.distance < 15) R.tick(front.race, DT);
    R.command(front.race, 'p1', 'left');
    front.run(0.5);
    expect(near(front)).toBe(1);
  });

  it('is a slide under a beam, and a jump that only just clears', () => {
    const beam = running(['p1'], [{ type: 'beam', lane: 0, at: 10 }]);
    beam.run(0.3);
    R.command(beam.race, 'p1', 'slide');
    beam.run(0.5);
    expect(near(beam)).toBe(1);
    const over = when => { const t = running(['p1'], [{ type: 'barrier', lane: 0, at: 21 }]); t.run(when); R.command(t.race, 'p1', 'jump'); t.run(1); expect(t.me.lives).toBe(3); return near(t); };
    expect(over(0.8)).toBe(1);
    expect(over(0.6)).toBe(0);
  });

  it('is not paid after a hit, nor twice within a second', () => {
    const hit = running(['p1'], [{ type: 'barrier', lane: 0, at: 10 }]);
    hit.run(1);
    expect([hit.me.lives, near(hit)]).toEqual([2, 0]);
    const t = running(['p1'], [0, 1, 2, 3, 4].map(i => ({ type: 'beam', lane: 0, at: 10 + i * 9 })));
    t.run(0.3);
    for (let i = 0; i < 5; i++) { R.command(t.race, 'p1', 'slide'); t.run(0.43); }
    expect(t.me.lives).toBe(3);
    expect(near(t)).toBe(2);
  });
});

describe('a knock-down', () => {
  it('comes with the third hit, costs 2.5 seconds and no more', () => {
    const { race, me, log, run } = running(['p1'], [{ type: 'barrier', lane: 0, at: 14 }, { type: 'barrier', lane: 0, at: 60 }, { type: 'barrier', lane: 0, at: 106 }, { type: 'barrier', lane: 0, at: 130 }, { type: 'gem', lane: 0, at: 125, y: 1 }]);
    race.path.push({ at: 1e6, lane: 2 });
    while (!me.down && race.time < 10) R.tick(race, DT);
    expect(log.filter(x => x.endsWith(':p1') && !x.startsWith('land'))).toEqual(['hit:p1', 'hit:p1', 'hit:p1', 'down:p1']);
    expect([me.lives, me.hits, me.kos, me.alive]).toEqual([0, 3, 1, true]);
    const score = me.score;
    R.command(race, 'p1', 'left');
    run(2.4);
    expect([me.score, me.hits, me.gems, me.lane]).toEqual([score, 3, 0, 0]);
    expect(log).not.toContain('up:p1');
    run(0.2);
    expect(log.filter(x => x === 'up:p1')).toHaveLength(1);
    expect([me.lives, me.lane, me.x, me.y, me.down]).toEqual([2, 2, 2 * R.LANE_W, 0, 0]);
    expect(me.invuln).toBeGreaterThan(1.7);
    expect(me.score).toBeGreaterThan(score);
    expect(race.phase).toBe('run');
    expect(R.raceOver(race.list)).toBe(false);
  });

  it('is only a stumble in the first metres of a race', () => {
    const log = [];
    const race = R.createRace(['p1'], { rand: seeded(1), on: (n, r) => log.push(n) });
    Object.assign(race, { phase: 'run', nextRow: 1e9 });
    race.items.push({ id: 1000, type: 'truck', lane: 0, at: 10, len: 14, y: 0, active: true });
    expect(race.grace).toBe(150);
    for (let t = 0; t < 0.65; t += DT) R.tick(race, DT);
    const me = race.runners.p1;
    expect([me.lives, me.hits]).toEqual([3, 0]);
    expect(log).toContain('stumble');
    expect(log).not.toContain('hit');
    expect(me.y).toBeGreaterThanOrEqual(R.ROOF);
    expect(me.invuln).toBeGreaterThan(0.8);
  });
});

describe('the finish line', () => {
  it('pays 100 a life, slows everyone down for 4 seconds and then it is over', () => {
    const log = [];
    const race = R.createRace(['p1', 'p2'], { rand: seeded(1), length: 300, grace: 0, on: n => log.push(n) });
    Object.assign(race, { phase: 'run', nextRow: 1e9 });
    race.items.push({ id: 1000, type: 'gem', lane: -1, at: 330, len: 0, y: 1, active: true }, { id: 1001, type: 'barrier', lane: -1, at: 345, len: 0, y: 0, active: true });
    const [me, you] = race.list;
    you.lives = 1;
    while (race.phase === 'run') R.tick(race, DT);
    expect(race.phase).toBe('finale');
    expect(race.left).toBe(4);
    expect(me.score).toBeCloseTo(race.distance * 2 + 300, 6);
    expect(you.score).toBeCloseTo(race.distance * 2 + 100, 6);
    expect(race.items.some(i => i.type === 'finish' && i.at === 300)).toBe(true);
    const score = me.score, speed = race.speed;
    for (let t = 0; t < 0.3; t += DT) R.tick(race, DT);
    R.command(race, 'p1', 'jump');
    for (let t = 0; t < 0.2; t += DT) R.tick(race, DT);
    expect(me.y).toBeGreaterThan(0.5);
    expect(race.speed).toBeLessThan(speed);
    for (let t = 0; t < 3.4; t += DT) R.tick(race, DT);
    expect(race.phase).toBe('finale');
    expect(race.distance).toBeGreaterThan(340);
    for (let t = 0; t < 0.2; t += DT) R.tick(race, DT);
    expect(race.phase).toBe('over');
    expect([me.score, me.gems, me.lives]).toEqual([score, 0, 3]);
    expect(log.filter(n => n === 'finish')).toHaveLength(1);
    expect(log.filter(n => n === 'over')).toHaveLength(1);
    expect(log.indexOf('finish')).toBeLessThan(log.indexOf('over'));
    R.command(race, 'p1', 'left');
    expect(me.lane).toBe(-1);
  });
});

describe('what the road gives and takes', () => {
  const together = items => { const t = running(['p1', 'p2'], items); const you = t.race.runners.p2; t.me.lane = you.lane = 0; t.me.x = you.x = 0; return { ...t, you }; };

  it('gives everyone who touches a gem the gem, and everyone who runs into a barrier the hit', () => {
    const { me, you, run } = together([{ type: 'gem', lane: 0, at: 10, y: 1 }, { type: 'barrier', lane: 0, at: 30 }]);
    run(2);
    expect([me.gems, you.gems]).toEqual([1, 1]);
    expect([me.lives, you.lives]).toEqual([2, 2]);
    expect([me.hits, you.hits]).toEqual([1, 1]);
  });

  it('spells the word from five different letters, in any order', () => {
    const at = i => 10 + i * 8;
    const { race, me, log } = running(['p1'], [2, 2, 4, 0, 3, 1].map((idx, i) => ({ type: 'letter', lane: 0, at: at(i), y: 1.25, idx })));
    me.lives = 2;
    let won = 0, power = 0;
    while (race.distance < 80) {
      const before = me.score, words = me.words;
      R.tick(race, DT);
      if (me.words > words) { won = me.score - before; power = me.power; }
      if (race.distance < at(5) - 3) expect(me.power).toBe(0);
    }
    expect(log.filter(x => /^(letter|gem|word)/.test(x))).toEqual(['letter:p1', 'gem:p1', 'letter:p1', 'letter:p1', 'letter:p1', 'word:p1']);
    expect([me.words, me.letters, me.gems, me.lives]).toEqual([1, 0, 1, 3]);
    expect(won).toBeGreaterThan(650);          // the fifth letter (150), the word (500) and a few centimetres
    expect(won).toBeLessThan(655);
    expect(power).toBe(6);
    expect(me.power).toBeLessThan(6);
  });

  it('keeps the letters as a mask', () => {
    const { me, run } = running(['p1'], [{ type: 'letter', lane: 0, at: 10, y: 1.25, idx: 0 }, { type: 'letter', lane: 0, at: 20, y: 1.25, idx: 2 }]);
    run(1.2);
    expect(me.letters).toBe(5);
  });

  it('lets a Rush smash what is in the way and pull in what is beside it, for 6 seconds', () => {
    const { race, me, log, run } = running(['p1', 'p2'], [{ type: 'barrier', lane: -1, at: 14 }, { type: 'gem', lane: 0, at: 20, y: 1 }, { type: 'truck', lane: -1, at: 40, len: 14 }]);
    me.power = 6;
    const you = race.runners.p2;
    you.lane = -1; you.x = me.x;
    run(1);
    expect([me.lives, me.hits, me.gems]).toEqual([3, 0, 1]);
    expect([you.lives, you.gems]).toEqual([3, 0]);            // the barrier was smashed before it could hurt
    expect(log.filter(x => x === 'smash:p1')).toHaveLength(1);
    expect(Math.abs(me.score - (race.distance * 2 * 2 + 25 + 50 + (race.distance - 20 + 1.05) * 2 * 2 * 0.1))).toBeLessThan(1);
    expect(R.multOf(me)).toBeCloseTo(2.2);
    run(1.2);                                                 // the truck front: free for the one in a Rush
    expect([me.lives, you.lives]).toEqual([3, 2]);
    expect(me.y).toBeGreaterThanOrEqual(R.ROOF);
    expect(log.filter(x => x === 'smash:p1')).toHaveLength(2);
    expect(log).not.toContain('powerEnd:p1');
    run(4);
    expect(log.filter(x => x === 'powerEnd:p1')).toHaveLength(1);
    expect([me.power, me.magnet]).toEqual([0, false]);
  });

  it('gives the gems beside them to a runner who is far behind', () => {
    const { race, me, run } = running(['p1', 'p2'], [{ type: 'gem', lane: 0, at: 12, y: 1 }]);
    race.runners.p2.score = 2000;
    run(1);
    expect([me.magnet, me.gems, race.runners.p2.magnet, race.runners.p2.gems]).toEqual([true, 1, false, 0]);
    const near = running(['p1', 'p2'], [{ type: 'gem', lane: 0, at: 12, y: 1 }]);
    near.race.runners.p2.score = 1400;
    near.run(1);
    expect([near.me.magnet, near.me.gems]).toEqual([false, 0]);
  });

  it('pays more for a high gem', () => {
    const { race, me, run } = running(['p1'], [{ type: 'gem', lane: 0, at: 10, y: 1 }]);
    run(1);
    const low = me.score - race.distance * 2 - (race.distance - 10 + 1.05) * 0.2;
    const b = running(['p1'], [{ type: 'gem', lane: 0, at: 10, y: 2.3, high: true }]);
    b.run(1);
    const high = b.me.score - b.race.distance * 2 - (b.race.distance - 10 + 1.05) * 0.2;
    expect(Math.abs(low - 50)).toBeLessThan(1);
    expect(Math.abs(high - 100)).toBeLessThan(1);
  });
});

describe('the combo', () => {
  it('grows with every pickup up to three times the distance points', () => {
    const { race, me, run } = running(['p1'], Array.from({ length: 23 }, (_, i) => ({ type: 'gem', lane: 0, at: 10 + i * 5, y: 1 })));
    run(3);
    expect(me.gems).toBe(11);
    expect(R.multOf(me)).toBeCloseTo(2.1);
    run(4);
    expect([me.gems, me.combo, me.best]).toEqual([23, 20, 20]);
    expect(R.multOf(me)).toBe(3);
    const before = me.score;
    R.tick(race, DT);
    expect(me.score - before).toBeCloseTo(race.dz * 2 * 3, 9);
    me.power = 1;
    expect(R.multOf(me)).toBe(6);
  });

  it('is lost with a hit and halved by a bump', () => {
    const { race, me, run } = running(['p1', 'p2'], [{ type: 'barrier', lane: -1, at: 14 }]);
    const you = race.runners.p2;
    me.combo = me.best = 9;
    you.combo = 7;
    run(1);
    expect([me.combo, me.best, me.lives]).toEqual([0, 9, 2]);
    R.command(race, 'p1', 'right');
    const before = me.score;
    R.command(race, 'p1', 'right');
    expect([me.lane, you.lane, you.combo]).toEqual([1, 2, 3]);
    expect(me.score - before).toBe(50);
  });
});

describe('a bump', () => {
  /** p1 and p2 side by side at top speed, with something coming in the lane p2 would be pushed into. */
  const fast = (type, ahead) => {
    const t = running(['p1', 'p2']);
    t.race.distance = 9e8;                       // past 80 % of the endless test road: 38 m/s
    t.race.items.push({ id: 2000, type, lane: 2, at: 9e8 + ahead, len: type === 'truck' ? 14 : 0, y: 0, active: true });
    R.tick(t.race, DT);
    R.command(t.race, 'p1', 'right');
    const before = t.me.score;
    R.command(t.race, 'p1', 'right');
    return { ...t, you: t.race.runners.p2, won: t.me.score - before };
  };

  it.each([['truck', 22], ['wall', 22], ['barrier', 25]])('is refused when a %s is %i m away at 38 m/s', (type, ahead) => {
    const { race, me, you, log, won } = fast(type, ahead);
    expect(race.speed).toBe(38);
    expect([me.lane, you.lane]).toEqual([1, 1]);
    expect(log).not.toContain('bump:p2');
    expect(won).toBe(0);
  });

  it.each([['truck', 32], ['wall', 32]])('goes through with a %s still %i m away, and pays the bumper 50', (type, ahead) => {
    const { me, you, log, won } = fast(type, ahead);
    expect([me.lane, you.lane]).toEqual([1, 2]);
    expect(log.filter(x => x === 'bump:p2')).toHaveLength(1);
    expect(won).toBe(50);
  });
});

describe('what the server and the TV keep of a race', () => {
  it('is a snapshot of whole numbers', () => {
    const { race, me, run } = running(['p1', 'bot_1'], [{ type: 'gem', lane: 0, at: 10, y: 1 }, { type: 'letter', lane: 0, at: 16, y: 1.25, idx: 2 }, { type: 'barrier', lane: 0, at: 30 }]);
    me.lane = 0;
    run(2.03);
    const snap = R.snapshot(race);
    expect(Object.keys(snap)).toEqual(['scores', 'stats']);
    expect(Object.keys(snap.scores)).toEqual(['p1', 'bot_1']);
    expect(snap.stats.p1).toEqual({ lives: 2, gems: 1, letters: 4, words: 0, hits: 1, kos: 0, combo: 0, best: 2, shield: 0 });
    expect(snap.scores.p1).toBe(Math.round(me.score));
    expect(Number.isInteger(me.score)).toBe(false);
    for (const id of ['p1', 'bot_1']) for (const v of [snap.scores[id], ...Object.values(snap.stats[id])]) expect(Number.isInteger(v)).toBe(true);
    expect(R.snapshot(race)).not.toBe(snap);
    expect(R.snapshot(race).stats.p1).not.toBe(snap.stats.p1);
    me.score = 1e9;
    expect(R.snapshot(race).scores.p1).toBe(99999);
    expect(JSON.parse(JSON.stringify(snap))).toEqual(snap);
  });

  it('can be picked up again: same numbers, 45 m of clear road, 3-2-1-go', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const log = [], spawned = [];
      let bad = '';
      const race = R.createRace(['p1', 'p2'], {
        rand: seeded(seed), length: 2400,
        on: (n, r, x) => {
          if (n === 'count' || n === 'milestone') log.push(x); else if (n === 'go' || n === 'sprint') log.push(n);
          if (n === 'spawn') spawned.push(x.at);
          if (r && r.id === 'p1' && (n === 'hit' || n === 'stumble')) bad = `${n} at ${race.distance.toFixed(0)} m`;
        },
      });
      const list = race.list, order = race.order;
      const saved = {
        distance: 1300,
        scores: { p1: 5210, p2: 6100, stranger: 9 },
        stats: { p1: { lives: 0, gems: 7, letters: 5, words: 1, hits: 2, kos: 1, combo: 4, best: 9, shield: 1 }, p2: { lives: 3, gems: 2 } },
      };
      R.restore(race, saved);
      expect([race.phase, race.count, race.distance, race.nextRow]).toEqual(['count', 3, 1300, 1345]);
      expect(race.speed).toBe(R.speedAt(1300, 2400));
      expect(race.time).toBeCloseTo(1300 / 30);
      expect([race.items.length, race.path.length]).toEqual([0, 0]);
      expect(R.snapshot(race).scores).toEqual({ p1: 5210, p2: 6100 });
      expect(R.snapshot(race).stats.p1).toEqual({ ...saved.stats.p1, lives: 2 });
      expect(R.snapshot(race).stats.p2).toEqual({ lives: 3, gems: 2, letters: 0, words: 0, hits: 0, kos: 0, combo: 0, best: 0, shield: 0 });
      expect(race.list.every(r => r.ready)).toBe(true);
      expect(race.order).toEqual(['p2', 'p1']);
      expect([race.runners.p2.place, race.runners.p1.place]).toEqual([1, 2]);
      for (let t = 0; t < 2.9; t += DT) R.tick(race, DT);
      expect([race.phase, race.distance]).toEqual(['count', 1300]);
      for (let i = 0; i < 60 * 120 && race.phase !== 'over'; i++) {
        follow(race);
        R.tick(race, DT);
        if (bad) expect.fail(`seed ${seed}: ${bad}`);
      }
      expect(race.phase).toBe('over');
      expect(log).toEqual([3, 2, 1, 'go', 75, 'sprint']);
      expect(Math.min(...spawned)).toBeGreaterThanOrEqual(1345);
      expect(race.runners.p1.hits).toBe(2);
      expect(race.list).toBe(list);
      expect(race.order).toBe(order);
    }
  }, LONG);

  it('keeps a shield when the TV reloads: it has no time limit', () => {
    const old = running(['p1', 'p2']);
    old.me.shield = true;
    const snap = JSON.parse(JSON.stringify(R.snapshot(old.race)));
    expect([snap.stats.p1.shield, snap.stats.p2.shield]).toEqual([1, 0]);
    const { race, me, run, log } = running(['p1', 'p2']);
    race.runners.p2.shield = true;                  // what the server says counts
    R.restore(race, { distance: 500, ...snap });
    expect([me.shield, race.runners.p2.shield]).toEqual([true, false]);
    race.nextRow = 1e9;
    me.invuln = 0;
    race.phase = 'run';
    race.items.push({ id: 1, type: 'wall', lane: me.lane, at: 510, len: 0, y: 0, active: true });
    run(0.6);
    expect(log.filter(x => /shield|hit/.test(x))).toEqual(['shieldBreak:p1']);
    expect([me.shield, me.lives]).toEqual([false, 3]);
  });

  it('hurts nobody with the first rows after it is picked up, wherever they stand', () => {
    // Nobody can line up during the countdown: the road is empty then, and 45 m is 1.2 s at top speed.
    const firstHits = unsafe => {
      let n = 0;
      for (let seed = 1; seed <= 12; seed++) {
        let far = false;
        const race = R.createRace(['p1', 'p2', 'p3'], {
          rand: seeded(seed), length: 2400,
          on: (what, r) => {
            if (what === 'go' && unsafe) for (const x of race.list) x.invuln = 0;
            if (r && !far && (what === 'hit' || what === 'stumble' || what === 'down')) n += 1;
          },
        });
        R.restore(race, { distance: 2000, scores: {}, stats: {} });
        expect(race.list.map(r => r.lane)).toEqual([-2, 0, 2]);     // they stand where they started
        for (let i = 0; i < 60 * 6 && race.distance < 2070; i++) R.tick(race, DT);
        far = true;
        expect(race.distance).toBeGreaterThanOrEqual(2070);
        if (!unsafe) expect(race.list.map(r => r.lives)).toEqual([3, 3, 3]);
      }
      return n;
    };
    expect(firstHits(true)).toBeGreaterThan(0);      // the road does put things in their way ...
    expect(firstHits(false)).toBe(0);                // ... and the safety of a come-back covers them
  });

  it('takes a runner who left out of the race at once', () => {
    const log = [];
    const race = R.createRace(['p1', 'p2', 'bot_1'], { rand: seeded(1), on: (n, r) => log.push(r ? `${n}:${r.id}` : n) });
    race.phase = 'run';
    race.runners.p1.score = 900;
    R.retire(race, 'nobody');
    R.retire(race, 'p1');
    expect(race.runners.p1.alive).toBe(false);
    expect(race.order.at(-1)).toBe('p1');
    expect(R.rank(race).at(-1)).toBe('p1');
    expect([race.phase, R.raceOver(race.list)]).toEqual(['run', false]);
    R.command(race, 'p1', 'left');
    expect(race.runners.p1.lane).toBe(-2);
    const score = race.runners.p1.score;
    for (let t = 0; t < 1; t += DT) R.tick(race, DT);
    expect(race.runners.p1.score).toBe(score);
    R.retire(race, 'p1');
    R.retire(race, 'p2');
    R.retire(race, 'p2');
    expect([race.phase, R.raceOver(race.list)]).toEqual(['over', true]);
    expect(log.filter(x => x.startsWith('retire'))).toEqual(['retire:p1', 'retire:p2']);
    expect(log.filter(x => x === 'over')).toHaveLength(1);
  });

  it('does not wait at the start for someone who left', () => {
    const race = R.createRace(['p1', 'p2', 'p3'], { rand: seeded(1) });
    R.command(race, 'p1', 'jump');
    R.command(race, 'p2', 'jump');
    R.retire(race, 'p3');
    for (let t = 0; t < 1.5; t += DT) R.tick(race, DT);
    expect(race.phase).toBe('count');
  });

  it('ranks by score, then knock-downs, hits, gems and seat, with those who left last', () => {
    const race = R.createRace(['a', 'b', 'c', 'd'], { rand: seeded(1) });
    const set = (id, score, kos, hits, gems) => Object.assign(race.runners[id], { score, kos, hits, gems });
    const all = (...rows) => rows.forEach(r => set(...r));
    all(['a', 100, 0, 0, 0], ['b', 300.4, 2, 5, 0], ['c', 200, 0, 0, 0], ['d', 299.6, 0, 0, 9]);
    expect(R.rank(race)).toEqual(['d', 'b', 'c', 'a']);              // 300 each: fewer knock-downs
    all(['a', 500, 1, 4, 0], ['b', 500, 1, 3, 0], ['c', 500, 1, 3, 2], ['d', 500, 1, 3, 2]);
    expect(R.rank(race)).toEqual(['c', 'd', 'b', 'a']);              // hits, then gems, then seat
    all(['a', 1e9, 0, 0, 0], ['b', 99999, 0, 0, 0]);
    expect(R.rank(race).slice(0, 2)).toEqual(['a', 'b']);            // both 99 999: seat
    race.runners.a.alive = false;
    expect(R.rank(race)).toEqual(['b', 'c', 'd', 'a']);
    const ids = R.rank(race);
    expect(R.rank(race)).not.toBe(ids);
    expect(ids).not.toBe(race.order);
  });

  it('keeps one list and one order for the whole race, and every runner knows its place', () => {
    const race = R.createRace(['p1', 'bot_1', 'bot_2'], { rand: seeded(5) });
    race.phase = 'run';
    const list = race.list, order = race.order;
    expect(list.map(r => r.id)).toEqual(['p1', 'bot_1', 'bot_2']);
    race.runners.bot_2.score = 4000;
    for (let i = 0; i < 600; i++) { follow(race); R.tick(race, DT); }
    expect(race.list).toBe(list);
    expect(race.order).toBe(order);
    expect(race.order[0]).toBe('bot_2');
    expect(race.order).toEqual(R.rank(race));
    expect(order.map(id => race.runners[id].place)).toEqual([1, 2, 3]);
  });

  it('exports what the TV needs', () => {
    expect(Object.keys(R).sort()).toEqual(['BEAM_Y', 'FULL_ROAD', 'HEIGHT', 'JET_Y', 'LANES', 'LANE_W', 'LENGTHS', 'MOST', 'PHRASES', 'PIECES', 'POINTS', 'RAMP', 'ROOF', 'T', 'TRAM', 'TRUCK', 'command', 'createRace', 'multOf', 'raceOver', 'rank', 'restore', 'retire', 'snapshot', 'speedAt', 'tick', 'zOf']);
    expect(R.LENGTHS).toEqual({ short: 1500, normal: 2400, long: 3600 });
    expect(R.POINTS).toEqual({ metre: 2, gem: 50, high: 100, letter: 150, word: 500, heart: 100, shove: 50, smash: 25, near: 25 });
    expect(R.T).toEqual({
      KO_S: 2.5, BACK_LIVES: 2, BACK_SAFE_S: 2.0, HIT_SAFE_S: 1.4, STUMBLE_SAFE_S: 1.0, GRACE_M: 150,
      POWER_S: 6, COMBO_MAX: 20, COMBO_STEP: 0.1, FINALE_S: 4, RUN_IN_M: 60, TRAIL_PTS: 1500,
      MAGNET_X: 2.4, SPEED_MIN: 21, SPEED_MAX: 38, RAMP_FRAC: 0.8, READY_S: 15, COUNT_S: 3,
      RESUME_CLEAR_M: 45, MAX_SCORE: 99999,
      SLIDE_S: 0.7, SHIELD_SAFE_S: 1.0, JET_S: 4.5, JET_SAFE_S: 0.8, PULL_S: 7,
      NEAR_S: 1, NEAR_DODGE_S: 0.35, NEAR_Y: 0.6,
    });
    const race = R.createRace(['p1']);
    expect([race.length, race.grace]).toEqual([2400, 150]);
    expect([R.createRace(['p1'], { length: 1500, grace: 0 }).length, R.createRace(['p1'], { length: 'x', grace: -1 }).grace]).toEqual([1500, 150]);
  });
});

describe('AI runners', () => {
  it('race a person to the line: knocked down now and then, never far off the pace', () => {
    const mine = [], theirs = [], downs = [];
    for (let seed = 1; seed <= 30; seed++) {
      let finished = 0;
      const race = R.createRace(['p1', 'bot_1', 'bot_2', 'bot_3'], { rand: seeded(seed), length: 2400, on: n => { if (n === 'finish') finished += 1; } });
      race.phase = 'run';
      for (let i = 0; i < 60 * 200 && race.phase !== 'over'; i++) { follow(race); R.tick(race, DT); }
      expect(finished).toBe(1);
      mine.push(race.runners.p1.score);
      for (const r of race.list) {
        expect(r.alive).toBe(true);
        if (!r.isBot) continue;
        theirs.push(r.score);
        downs.push(r.kos);
      }
    }
    if (process.env.SHOW) console.log(median(mine), median(theirs), median(downs), Math.max(...downs));
    expect(Math.max(...downs)).toBeLessThanOrEqual(8);
    expect(median(downs)).toBeGreaterThanOrEqual(0);
    expect(median(downs)).toBeLessThanOrEqual(4);
    expect(median(theirs)).toBeGreaterThan(median(mine) * 0.5);
    expect(median(theirs)).toBeLessThan(median(mine) * 1.3);
    expect(Math.min(...mine)).toBeGreaterThan(10000);
    expect(Math.max(...mine)).toBeLessThan(30000);
  }, LONG);

  it('jump, slide, take powers and close calls, and get hit a few times', () => {
    const n = {};
    let hits = 0, bots = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const race = R.createRace(['p1', 'bot_1', 'bot_2', 'bot_3'], { rand: seeded(seed), length: 2400, on: (what, r) => { if (r && r.isBot) n[what] = (n[what] || 0) + 1; } });
      race.phase = 'run';
      while (race.phase === 'run') { follow(race); R.tick(race, DT); }
      for (const r of race.list) if (r.isBot) { hits += r.hits; bots += 1; }
    }
    for (const what of ['jump', 'slide', 'power', 'near', 'bump', 'jetEnd']) expect(n[what] / bots, what).toBeGreaterThan(0.4);
    expect(hits / bots).toBeGreaterThan(1.5);
    expect(hits / bots).toBeLessThan(5);
  }, LONG);

  it('reach the line on their own too', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const race = R.createRace(['bot_1'], { rand: seeded(seed) });
      race.phase = 'run';
      while (race.phase === 'run' && race.time < 400) R.tick(race, DT);
      expect(race.phase).toBe('finale');
      expect(race.time).toBeLessThan(81);
    }
  }, LONG);

  it('come in three kinds and miss more when they lead the best person', () => {
    const race = R.createRace(['p1', 'bot_1', 'bot_2', 'bot_3', 'bot_4'], { rand: seeded(1) });
    const [, a, b, c, d] = race.list;
    expect([a.ai.see, b.ai.see, c.ai.see]).toEqual([0.62, 0.56, 0.70]);
    expect(d.ai).toBe(a.ai);
    expect(race.runners.p1.ai).toBe(null);
    const hits = lead => {
      let n = 0;
      for (let seed = 1; seed <= 30; seed++) {
        const r = R.createRace(['p1', 'bot_1'], { rand: seeded(seed), length: 2400, grace: 0 });
        r.phase = 'run';
        while (r.phase === 'run') { r.runners.bot_1.score = Math.max(0, r.runners.p1.score + lead); follow(r); R.tick(r, DT); }
        n += r.runners.bot_1.hits;
      }
      return n;
    };
    expect(hits(5000)).toBeGreaterThan(hits(-5000));
  }, LONG);
});
