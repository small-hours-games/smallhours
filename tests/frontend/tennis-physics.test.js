// The ball of Small Hours Tennis (client/lib/2-ball.js): every kind of shot, the serve and the bounce.
// How a phone's swing is read is in games/arcade-tennis/racket.test.js, the match in match.test.js.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const window = {};
const lib = new URL('../../games/arcade-tennis/client/lib/', import.meta.url);
const load = url => new Function('window', readFileSync(url, 'utf8'))(window);
load(new URL('1-racket.js', lib));
load(new URL('2-ball.js', lib));
const { COURT, R, netAt, fly, bounce, shotFrom, serveFrom } = window.SH_TENNIS_BALL;
const { about } = window.SH_TENNIS_RACKET;

/** A plain stroke: how fast, how much of it goes up, the glass or the back to the ball. */
function swing(speed, rise, side = 'fh', across = 0.5) {
  const wing = side === 'fh' ? 1 : -1, level = Math.sqrt(Math.max(0, 1 - rise * rise)), x = -wing * across * level;
  return { side, speed, v: [x * speed, rise * speed, -Math.sqrt(Math.max(0, level * level - x * x)) * speed], q: about([0, 1, 0], side === 'fh' ? Math.PI + 0.5 : -0.5) };
}
/** Flies until the first bounce: how high over the net, how high at most, where it lands, how it jumps off. */
function flight(shot, from, { dt = 1 / 240, surface = 'hard' } = {}) {
  const b = { ...from, vx: shot.vx, vy: shot.vy, vz: shot.vz, spin: shot.spin }, from0 = Math.sign(from.z);
  let peak = b.y, over = null;
  for (let i = 0; i < 4000 && (b.y > R || b.vy > 0); i++) {
    const was = b.z, y = b.y;
    fly(b, dt);
    peak = Math.max(peak, b.y);
    if (was * from0 > 0 && b.z * from0 <= 0) over = Math.min(y, b.y) - R - netAt(b.x);
  }
  const x = b.x, z = b.z, down = -b.vy, along = Math.hypot(b.vx, b.vz);
  bounce(b, surface);
  return { over, peak, x, z, up: b.vy / down, on: Math.hypot(b.vx, b.vz) / along };
}
const FROM = { x: 0.6, y: 1, z: 12.4 };
const KINDS = { flat: 0.05, topspin: 0.5, slice: -0.5 };

describe('a tennis shot', () => {
  it('of every kind clears the net and lands in, soft or hard, from both ends and both wings', () => {
    for (const [kind, rise] of Object.entries(KINDS)) for (const speed of [7.5, 10, 13, 17]) for (const side of ['fh', 'bh']) for (const end of [0, 1]) for (const x of [-3.5, 0, 3.5]) for (const y of [0.5, 1, 1.5]) {
      const from = { x, y, z: end ? -12.4 : 12.4 }, shot = shotFrom(swing(speed, rise, side), from, { end }), f = flight(shot, from), what = `${kind} ${speed} ${side} end ${end}, from ${x}, ${y}`;
      expect(shot.kind, what).toBe(kind);
      expect(f.over, what).toBeGreaterThan(0.05);
      expect(f.z * (end ? 1 : -1), what).toBeGreaterThan(5);
      expect(Math.abs(f.z), what).toBeLessThan(COURT.halfL);
      expect(Math.abs(f.x), what).toBeLessThan(COURT.halfW);
      expect(f.x, what).toBeCloseTo(shot.x, 0);
    }
  });

  it('a lob climbs far higher than a drive and still lands in, a soft cut under the ball is a drop shot', () => {
    const lob = shotFrom(swing(7, 0.9), FROM), drop = shotFrom(swing(5, -0.5), { ...FROM, z: 9 }), flat = flight(shotFrom(swing(12, 0.05), FROM), FROM);
    expect([lob.kind, drop.kind]).toEqual(['lob', 'drop']);
    const high = flight(lob, FROM), short = flight(drop, { ...FROM, z: 9 });
    expect(high.peak).toBeGreaterThan(flat.peak + 3);
    expect(high.z).toBeGreaterThan(-COURT.halfL);
    expect(short.over).toBeGreaterThan(0);
    expect(short.z).toBeGreaterThan(-5);
  });

  it('hit down on a high ball is a smash, on a low one it is a slice', () => {
    const down = swing(15, -0.7), high = { x: 0, y: 2.3, z: 8 }, smash = shotFrom(down, high);
    expect(smash.kind).toBe('smash');
    expect(smash.vz).toBeLessThan(-26);
    expect(flight(smash, high).over).toBeGreaterThan(0);
    expect(shotFrom(down, FROM).kind).toBe('slice');
  });

  it('is faster the faster the swing', () => {
    const pace = [5, 9, 13, 17].map(s => -shotFrom(swing(s, 0.05), FROM).vz);
    expect(pace).toEqual([...pace].sort((a, b) => a - b));
    expect(pace[3]).toBeGreaterThan(pace[0] + 7);
  });

  it('topspin kicks up, slice stays low and skids, clay is slow and high, the city court fast and low', () => {
    const jump = (rise, surface) => flight(shotFrom(swing(13, rise), FROM), FROM, { surface });
    const [top, flat, slice] = [0.6, 0.05, -0.6].map(r => jump(r, 'hard'));
    expect(top.up).toBeGreaterThan(flat.up);
    expect(slice.up).toBeLessThan(flat.up - 0.1);
    expect(slice.on).toBeGreaterThan(flat.on);
    const [clay, hard, fast] = ['clay', 'hard', 'fast'].map(s => jump(0.05, s));
    expect(clay.up).toBeGreaterThan(hard.up);
    expect(hard.up).toBeGreaterThan(fast.up);
    expect(clay.on).toBeLessThan(hard.on);
    expect(hard.on).toBeLessThan(fast.on);
  });

  it('goes across when it is early and down the line when it is late, for both wings and both hands', () => {
    for (const side of ['fh', 'bh']) for (const hand of [1, -1]) {
      const st = swing(12, 0.05, side), mine = hand === 1 ? st : { ...st, v: [-st.v[0], st.v[1], st.v[2]], q: about([0, 1, 0], side === 'fh' ? Math.PI - 0.5 : 0.5) };
      const x = [-0.4, 0, 0.4].map(timing => shotFrom(mine, { ...FROM, x: 0 }, { timing, hand }).x * (side === 'fh' ? -1 : 1) * hand);
      expect(x[0]).toBeGreaterThan(x[1] + 0.8);
      expect(x[1]).toBeGreaterThan(x[2] + 0.8);
    }
  });

  it('fails in a way one can understand when the timing is bad: early wide or long, late short or into the net', () => {
    const at = (speed, timing, help) => flight(shotFrom(swing(speed, 0.05), FROM, { timing, help }), FROM);
    const early = at(16, -1, 0.3), late = at(8, 1, 0.3);
    expect(Math.abs(early.x) > COURT.halfW || early.z < -COURT.halfL).toBe(true);
    expect(late.over).toBeLessThan(0);
    // A little off is only another direction, and what happens is no accident.
    for (const t of [-0.45, 0.45]) expect(at(12, t, 0.5).over).toBeGreaterThan(0);
    expect(at(16, -1, 0.3)).toEqual(early);
  });
});

describe('a tennis serve', () => {
  const inBox = (f, box) => f.z < 0 && f.z > -COURT.service && f.x * (box === 'right' ? -1 : 1) > 0 && Math.abs(f.x) < COURT.halfW;

  it('hit cleanly lands in the box across at any speed, from both sides, first and second', () => {
    for (const speed of [4, 8, 12, 17]) for (const y of [1.75, 2.4, 2.95]) for (const box of ['right', 'left']) for (const second of [false, true]) for (const across of [0, 0.5, 0.9]) for (const side of ['fh', 'bh']) {
      const from = { x: box === 'right' ? 1.1 : -1.1, y, z: 11.8 }, f = flight(serveFrom(swing(speed, 0.1, side, across), from, { box, second }), from), what = `${speed} from ${y}, ${box}`;
      expect(f.over, what).toBeGreaterThan(0.04);
      expect(inBox(f, box), what).toBe(true);
    }
  });

  it('is a fault when it is hit hard and badly timed, and the second one is safer', () => {
    const from = { x: 1.1, y: 2.4, z: 11.8 }, st = swing(17, 0.05), good = o => { const f = flight(serveFrom(st, from, { help: 0.5, ...o }), from); return f.over > 0 && inBox(f, 'right'); };
    expect(good({ timing: 0 })).toBe(true);
    expect(good({ timing: 0.95 })).toBe(false);
    const safe = second => [-1, -0.9, -0.8, -0.7, 0.7, 0.8, 0.9, 1].filter(timing => good({ timing, second })).length;
    expect(safe(true)).toBeGreaterThan(safe(false));
  });
});

describe('slow and fast TVs', () => {
  it('fly the same ball', () => {
    const shot = shotFrom(swing(13, 0.5), FROM), at = fps => { const b = { ...FROM, ...shot, x: FROM.x, z: FROM.z }; for (let i = 0; i < fps; i++) fly(b, 1 / fps); return [b.x, b.y, b.z]; };
    for (const fps of [20, 30, 144]) at(fps).forEach((v, i) => expect(v).toBeCloseTo(at(60)[i], 6));
  });
});
