import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';

const window = {};
new Function('window', readFileSync(new URL('./client/lib/race.js', import.meta.url), 'utf8'))(window);
const R = window.SH_RUNNER_RACE;
const DT = 1 / 60;

function seeded(n) { return () => { n = (n + 0x6d2b79f5) | 0; let t = Math.imul(n ^ (n >>> 15), 1 | n); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
/** A race that is already running on an empty road. */
function running(ids, items = [], seed = 1) {
  const log = [];
  const race = R.createRace(ids, { rand: seeded(seed), on: (name, r) => log.push(r ? `${name}:${r.id}` : name) });
  Object.assign(race, { phase: 'run', nextRow: 1e9 });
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

describe('the Runner road', () => {
  it('always has a way through, whatever it brings', () => {
    const met = new Set();
    for (let seed = 1; seed <= 25; seed++) {
      const race = R.createRace(['p1'], { rand: seeded(seed), on: (n, r, it) => { if (n === 'spawn') met.add(it.type); } });
      race.phase = 'run';
      const me = race.runners.p1;
      for (let t = 0; t < 110; t += DT) {
        const next = race.path.find(p => p.at > race.distance - 1.2);
        if (next && next.lane !== me.lane) R.command(race, 'p1', next.lane < me.lane ? 'left' : 'right');
        R.tick(race, DT);
        if (me.lives !== 3) expect.fail(`hit on the clear way: seed ${seed}, ${race.distance.toFixed(0)} m`);   // expect() on every step is slow
      }
    }
    expect([...met].sort()).toEqual(['barrel', 'barrier', 'gem', 'letter', 'ramp', 'slider', 'trampoline', 'truck', 'wall']);
  });

  it('starts with barriers only', () => {
    const race = R.createRace(['p1'], { rand: seeded(3) });
    race.phase = 'run';
    R.tick(race, DT);
    expect(new Set(race.items.map(i => i.type)).has('wall')).toBe(false);
    expect(race.items.every(i => i.at < 130 ? ['barrier', 'gem', 'letter'].includes(i.type) : true)).toBe(true);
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

describe('AI runners', () => {
  it('get far, and are beaten in the end', () => {
    const times = [];
    for (let seed = 1; seed <= 40; seed++) {
      const race = R.createRace(['bot_1'], { rand: seeded(seed) });
      race.phase = 'run';
      while (race.phase === 'run' && race.time < 400) R.tick(race, DT);
      times.push(race.time);
    }
    times.sort((a, b) => a - b);
    if (process.env.SHOW) console.log(times.map(t => t.toFixed(0)).join(' '));
    expect(times[20]).toBeGreaterThan(35);
    expect(times[20]).toBeLessThan(100);
    expect(times.at(-1)).toBeLessThan(200);
  });
});
