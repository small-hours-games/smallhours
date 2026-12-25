import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'fs';

const window = {};
// In the order the pages load them: by name.
const lib = new URL('./client/lib/', import.meta.url);
for (const f of readdirSync(lib).sort()) new Function('window', readFileSync(new URL(f, lib), 'utf8'))(window);
const R = window.SH_PONG_RACKET, B = window.SH_PONG_BALL;
const near = (v, w, d = 2) => v.forEach((x, i) => expect(x).toBeCloseTo(w[i], d));

/** Real swings of an Android phone, recorded for Tennis. */
function strokesIn(name) {
  const { events } = JSON.parse(readFileSync(new URL(`../../tests/frontend/fixtures/tennis-swings/${name}.json`, import.meta.url)));
  const r = R.createRacket(), out = [];
  for (const [ms, kind, a, b, c] of events) {
    if (kind === 'o') { const s = r.orient({ alpha: a, beta: b, gamma: c }, ms / 1000); if (s) out.push({ ...s, ms }); }
    else r.move({ acceleration: { x: a, y: b, z: c } }, ms / 1000);
  }
  return out;
}
const hardest = name => strokesIn(name).reduce((a, s) => (!a || s.speed > a.speed ? s : a), null);

describe('the phone as a racket', () => {
  it('turns on the TV exactly as it turns in the hand', () => {
    const r = R.createRacket();
    r.orient({ alpha: 130, beta: 40, gamma: 0 }, 0);          // points at the TV, wherever north is
    r.aim();
    const tip = q => R.turn(q, [0, 1, 0]), screen = q => R.turn(q, [0, 0, 1]);
    near(tip(r.q), [0, Math.sin(40 * Math.PI / 180), -Math.cos(40 * Math.PI / 180)]);
    r.orient({ alpha: 130, beta: 90, gamma: 0 }, 0.1);        // upright: the screen looks back at the player
    near(tip(r.q), [0, 1, 0]);
    near(screen(r.q), [0, 0, 1]);
    r.orient({ alpha: 100, beta: 0, gamma: 0 }, 0.2);         // flat, turned 30 degrees to the right
    near(tip(r.q), [0.5, 0, -Math.cos(Math.PI / 6)]);
    r.orient({ alpha: 130, beta: 0, gamma: 90 }, 0.3);        // on its right edge: the screen looks right
    near(screen(r.q), [1, 0, 0]);
  });

  it('knows which rubber side meets the ball', () => {
    const upright = R.fromAngles(0, 90, 0);
    expect(R.faceOf(upright).side).toBe(-1);                  // the back looks at the TV
    expect(R.faceOf(R.mul(R.about([0, 1, 0], Math.PI), upright)).side).toBe(1);
  });

  it.each(['fh-soft', 'fh-drive', 'fh-hard', 'bh-drive', 'bh-topspin', 'fh-topspin', 'fh-slice', 'bh-slice', 'lob', 'smash'])('reads a real %s', name => {
    expect(hardest(name).speed).toBeGreaterThan(6);
  });

  it('reads which way real swings go', () => {
    expect(hardest('smash').v[1]).toBeLessThan(-10);
    expect(hardest('fh-slice').v[1]).toBeLessThan(-5);
    expect(hardest('bh-slice').v[1]).toBeLessThan(-5);
    expect(hardest('lob').v[1]).toBeGreaterThan(5);
    expect(hardest('fh-topspin').v[1]).toBeGreaterThan(5);
    expect(hardest('fh-drive').v[0]).toBeLessThan(-5);        // right-handed: across to the left
    expect(hardest('bh-drive').v[0]).toBeGreaterThan(5);
  });

  it('reads nothing from a phone that is held still', () => {
    expect(strokesIn('still')).toHaveLength(0);
  });

  it('feels the small lift that tosses a serve, and not a swing', () => {
    const r = R.createRacket();
    let lifts = 0;
    for (let i = 0; i < 60; i++) {
      const t = i / 60;
      r.orient({ alpha: 0, beta: 30, gamma: 0 }, t);
      const up = i > 20 && i < 32 ? 8 * Math.sin((i - 20) / 12 * 2 * Math.PI) : 0.01, b = 30 * Math.PI / 180;
      if (r.move({ acceleration: { x: 0, y: up * Math.sin(b), z: up * Math.cos(b) } }, t)) lifts += 1;
    }
    expect(lifts).toBe(1);
  });

  it('takes back a little drift at rest, but follows nobody who turns away', () => {
    const r = R.createRacket();
    const rest = (alpha, t0) => { for (let i = 0; i < 40; i++) { r.orient({ alpha, beta: 40, gamma: 0 }, t0 + i / 60); r.move({ acceleration: { x: 0.01, y: 0, z: 0 } }, t0 + i / 60); } };
    const off = () => Math.abs(R.headingOf(r.q)) * 180 / Math.PI;
    rest(0, 0); r.aim();
    rest(10, 1); r.straighten();
    expect(off()).toBeCloseTo(6, 0);
    rest(70, 2); const before = off(); r.straighten();
    expect(off()).toBeCloseTo(before, 1);
  });
});

describe('the racket on the TV', () => {
  /** A wrist turning back and forth, seen through a network that is 25 ms late and shakes. */
  function follow(jitter) {
    const f = R.createFollower(), pose = t => R.about([0, 0, 1], Math.sin(t * 6) * 0.8);
    const inbox = Array.from({ length: 240 }, (_, i) => ({ t: i / 60, at: i / 60 + 0.025 + (i * 7919 % 10) / 10 * jitter }));
    let worst = 0;
    for (let now = 0; now < 4; now += 1 / 60) {
      while (inbox.length && inbox[0].at <= now) { const m = inbox.shift(); f.push({ q: pose(m.t), p: [0, 0, 0], t: m.t }, now); }
      const shown = f.at(now);
      if (now > 1 && shown) worst = Math.max(worst, 2 * Math.acos(Math.min(1, Math.abs(R.mul(shown.q, R.inv(pose(now)))[3]))));
    }
    return worst / (6 * 0.8);                                  // seconds behind the hand at its fastest
  }
  it('is less than 0.05 s behind the hand', () => {
    expect(follow(0)).toBeLessThan(0.03);
    expect(follow(0.012)).toBeLessThan(0.05);
  });

  it('ignores a pose that was overtaken on the way', () => {
    const f = R.createFollower();
    f.push({ q: [0, 0, 0, 1], p: [0, 0, 0], t: 2 }, 0);
    f.push({ q: [1, 0, 0, 0], p: [0, 0, 0], t: 1 }, 0.01);
    expect(f.latest().t).toBe(2);
  });

  it('follows a phone again after it reloaded and its clock started over', () => {
    const f = R.createFollower();
    f.push({ q: [0, 0, 0, 1], p: [0, 0, 0], t: 300 }, 0);
    f.push({ q: [1, 0, 0, 0], p: [0, 0, 0], t: 1 }, 1);
    expect(f.latest().t).toBe(1);
  });
});

describe('the ball', () => {
  const from = { x: 0.1, y: 1.0, z: 1.5 };
  /** Flies a shot until its first bounce. */
  function land(shot, at = from) {
    const b = { ...at, vx: shot.vx, vy: shot.vy, vz: shot.vz, spin: shot.spin };
    let overNet = null;
    for (let i = 0; i < 900; i++) {
      const z = b.z;
      B.fly(b, 1 / 240);
      if (z > 0 && b.z <= 0) overNet = b.y - B.TABLE.top - B.TABLE.net;
      if (b.y <= B.TABLE.top + B.R) break;
    }
    return { ...b, overNet };
  }

  it.each(['fh-soft', 'fh-drive', 'fh-hard', 'bh-drive', 'bh-topspin', 'fh-topspin', 'fh-slice', 'bh-slice', 'lob', 'smash'])('from a real %s crosses the net and lands on the table', name => {
    const place = name === 'smash' ? { ...from, y: 1.25 } : from;      // nobody smashes a low ball
    const at = land(B.shotFrom(hardest(name), place, 0.7), place);
    expect(at.overNet).toBeGreaterThan(0);
    expect(B.overTable(at)).toBe(true);
    expect(at.z).toBeLessThan(0);
  });

  const upright = R.mul(R.about([0, 1, 0], Math.PI), R.fromAngles(0, 90, 0));   // the screen looks at the TV
  const hit = (v, pitch = 0, yaw = 0) => B.shotFrom({ v, q: R.mul(R.mul(R.about([0, 1, 0], -yaw), R.about([1, 0, 0], pitch)), upright) }, from, 0.7);

  it('goes where the face looks', () => {
    expect(hit([0, 0, -5], 0, 0.5).x).toBeGreaterThan(0.15);
    expect(hit([0, 0, -5], 0, -0.5).x).toBeLessThan(-0.15);
  });

  it('gets topspin from brushing up, backspin from brushing down, and speed from the swing', () => {
    expect(hit([0, 4, -4]).spin).toBeGreaterThan(0.3);
    expect(hit([0, -4, -4]).spin).toBeLessThan(-0.3);
    expect(-hit([0, 0, -9]).vz).toBeGreaterThan(-hit([0, 0, -3]).vz * 1.2);
  });

  it('without help, flies long from a face that is far too open', () => {
    const open = help => land(B.shotFrom({ v: [0, 0, -5], q: R.mul(R.about([1, 0, 0], 1.2), upright) }, from, help)).z;
    expect(open(0)).toBeLessThan(open(1) - 0.3);
  });

  it('jumps on a racket held flat, and slides off one held on end', () => {
    const drop = () => ({ x: 0, y: 1, z: 1.5, vx: 0, vy: -2, vz: 0, spin: 0 });
    const flat = drop(), side = drop(), tilted = drop();
    expect(B.tapUp(flat, R.fromAngles(0, 0, 0), 0)).toBe(true);
    expect(flat.vy).toBeGreaterThan(1.4);
    expect(B.tapUp(side, R.fromAngles(0, 90, 0), 0)).toBe(false);
    B.tapUp(tilted, R.fromAngles(0, 0, 20), 0);                 // tilted down to the right
    expect(tilted.vx).toBeGreaterThan(0.3);
  });
});

describe('trying the racket out', () => {
  const FLAT = R.fromAngles(0, 0, 0), UPRIGHT = R.mul(R.about([0, 1, 0], Math.PI), R.fromAngles(0, 90, 0));
  function run(q, seconds, onStep = () => {}) {
    const p = window.SH_PONG_PRACTICE.createPractice(), seen = [];
    for (let i = 0; i < seconds * 60; i++) {
      onStep(p, i / 60);
      seen.push(...p.step(1 / 60, { q, p: [0, 0, 0], v: [0, 0, 0] }));
    }
    return { p, count: type => seen.filter(e => e.type === type).length, seen };
  }

  it('keeps a ball jumping on a phone held flat', () => {
    expect(run(FLAT, 10).count('tap')).toBeGreaterThan(8);
  });

  it('sends balls over the net to a racket held up, one after the other', () => {
    const r = run(UPRIGHT, 12);
    expect(r.count('table')).toBeGreaterThan(2);
    expect(r.count('missed')).toBeGreaterThan(2);
    expect(r.count('tap')).toBe(0);
  });

  it('hits the ball back when the swing is in time, also a little early, and not when it is far away', () => {
    const swing = { v: [0, 1, -6], q: UPRIGHT, speed: 6.1 };
    const at = (from, to) => { let done = false; return run(UPRIGHT, 4, p => { if (!done && p.phase === 'feed' && p.ball.vz > 0 && p.ball.z > from && p.ball.z < to) { done = true; p.stroke(swing); } }); };
    expect(at(1.3, 1.6).count('hit')).toBe(1);
    expect(at(1.08, 1.2).count('hit')).toBe(1);
    expect(at(0.6, 0.8).count('hit')).toBe(0);         // still well out over the table
    expect(at(-1.2, -0.8).count('hit')).toBe(0);
  });

  it('lets the real swing take over from a wind-up that touched the ball first', () => {
    const small = { v: [2, -2, -1], q: UPRIGHT, speed: 3 }, real = { v: [0, 8, -8], q: UPRIGHT, speed: 11.3 };
    const swings = gap => { let t = 0, done = false; return run(UPRIGHT, 4, (p, now) => { if (!t && p.phase === 'feed' && p.ball.vz > 0 && p.ball.z > 1.3) { t = now; p.stroke(small); } else if (t && !done && now - t >= gap) { done = true; p.stroke(real); } }).seen.filter(e => e.type === 'hit'); };
    expect(swings(0.1).map(e => e.again)).toEqual([false, true]);
    expect(swings(0.1)[1].kind).toBe('topspin');
    expect(swings(0.4)).toHaveLength(1);
  });
});
