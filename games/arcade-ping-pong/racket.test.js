import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'fs';

const window = {};
// In the order the pages load them: by name.
const lib = new URL('./client/lib/', import.meta.url);
for (const f of readdirSync(lib).filter(n => n !== 'options.js').sort()) new Function('window', readFileSync(new URL(f, lib), 'utf8'))(window);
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
    // A stroke is read where it meets the ball, before the follow-through that rises most: so the share
    // of the swing that goes up counts here, and what the ball gets from it.
    const top = hardest('fh-topspin');
    expect(top.v[1] / top.speed).toBeGreaterThan(0.45);
    expect(B.shotFrom(top, { x: 0.1, y: 1, z: 1.5 }, 0.7).kind).toBe('topspin');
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

/**
 * The owner's own strokes, 59 takes: right hand, an Android phone, started from the reading position.
 * Glass side meets the ball = forehand, back of the phone = backhand.
 */
describe("the owner's strokes", () => {
  const recording = name => JSON.parse(readFileSync(new URL(`../../tests/frontend/fixtures/ping-pong-strokes/${name}.json`, import.meta.url)));
  const { aim, takes } = recording('right-android'), soft = recording('right-android-soft');
  const sideOf = kind => (kind.startsWith('bh') ? 'bh' : 'fh');

  /** Plays every take. slow: takes that many times longer; off: "straight ahead" is that many degrees wrong. */
  function replay({ left = false, slow = 1, off = 0 } = {}, { aim: ahead, takes: list } = { aim, takes }) {
    const m = left ? -1 : 1, out = [];
    let r = null, set = null;
    const pose = (a, b, c, t) => r.orient({ alpha: (360 + m * a) % 360, beta: b, gamma: m * c }, t);
    for (const { set: name, kind, rows, beat } of list) {
      if (name !== set) {                                      // the takes of a set follow each other
        set = name;
        r = R.createRacket({ left });
        const t0 = rows[0][1] / 1000 * slow - 1;
        for (let i = 0; i < 20; i++) pose(ahead.alpha + m * off, ahead.beta, ahead.gamma, t0 + i / 60);
        r.aim();
      }
      const read = [];
      let peak = 0, at = 0;                                    // the hardest turning is the hit
      for (const [type, ms, a, b, c, gx, gy, gz, ra, rb, rc] of rows) {
        const t = ms / 1000 * slow;
        if (type === 'o') { const s = pose(a, b, c, t); if (s) read.push({ ...s, t }); continue; }
        const turning = Math.hypot(ra, rb, rc), k = 1 / slow / slow;
        if (turning > peak && (list === takes || Math.abs(ms - beat) < 620)) { peak = turning; at = t; }
        r.move({
          acceleration: { x: m * a * k, y: b * k, z: c * k }, accelerationIncludingGravity: { x: m * gx, y: gy, z: gz },
          rotationRate: { alpha: ra / slow, beta: m * rb / slow, gamma: m * rc / slow },
        }, t);
      }
      const hit = kind === 'none' ? null : read.filter(s => s.t > at - 0.12 * slow && s.t < at + 0.2 * slow).sort((a, b) => b.speed - a.speed)[0];
      const shot = hit && B.shotFrom(hit, { x: 0.1, y: kind === 'smash' ? 1.25 : 1, z: 1.5 }, 0.7).kind;
      out.push({ kind, hit, shot, extra: read.length - (hit ? 1 : 0), late: hit ? hit.t - at : 0 });
    }
    return out;
  }

  // One false stroke is there every time: in take fh 1 the owner swings twice. At half speed there are two
  // more: a wind-up that the real stroke takes over, and a way back that comes only 1.5 s after the hit.
  it.each([
    ['as recorded', {}, 2],
    ['in the left hand', { left: true }, 2],
    ['at half speed', { slow: 2 }, 3],
    ['at half speed in the left hand', { left: true, slow: 2 }, 3],
    ['aimed 25 degrees to one side', { off: 25 }, 2],
    ['aimed 25 degrees to the other side', { off: -25 }, 2],
  ])('are read once, on the right side and in time: %s', (_, how, mostFalse) => {
    const all = replay(how), strokes = all.filter(t => t.kind !== 'none');
    for (const side of ['fh', 'bh']) {
      const mine = all.filter(t => [side, `${side}-top`].includes(t.kind));
      const right = mine.filter(t => t.hit?.side === side && ['drive', 'topspin'].includes(t.shot));
      expect(right.length / mine.length).toBeGreaterThanOrEqual(0.95);
      expect(mine.filter(t => t.shot === 'chop')).toHaveLength(0);
    }
    expect(all.filter(t => t.kind === 'smash').map(t => t.shot)).toEqual(Array(6).fill('smash'));
    expect(all.filter(t => t.kind === 'none').map(t => t.extra)).toEqual([0, 0, 0, 0, 0]);
    expect(all.reduce((n, t) => n + t.extra, 0)).toBeLessThanOrEqual(mostFalse);
    expect(strokes.reduce((sum, t) => sum + t.late, 0) / strokes.length).toBeLessThanOrEqual(0.05);
  });

  // Recorded at ease: some 60 % as fast as the first time, with the glass up, a drop of the arm before the
  // forehand and a quick way back after it. Before, 45 of these 54 were read right, with 18 false ones.
  // The brushed ones come out as drives: with the glass up nothing brushes over the ball.
  it.each([
    ['as recorded', {}, 1, 5],
    ['in the left hand', { left: true }, 1, 5],
    ['softer still', { slow: 1.5 }, 2, 3],
    ['aimed 25 degrees to one side', { off: 25 }, 1, 3],
  ])('are also read when played softly: %s', (_, how, mostLost, mostFalse) => {
    const all = replay(how, soft), strokes = all.filter(t => t.kind !== 'none' && t.kind !== 'serve');
    const lost = strokes.filter(t => t.hit?.side !== sideOf(t.kind) || !['drive', 'topspin', 'smash'].includes(t.shot));
    expect(lost.length).toBeLessThanOrEqual(mostLost);
    expect(all.filter(t => t.kind === 'serve' && t.hit)).toHaveLength(6);
    expect(all.filter(t => t.kind === 'smash').map(t => t.shot)).toEqual(Array(6).fill('smash'));
    expect(all.reduce((n, t) => n + t.extra, 0)).toBeLessThanOrEqual(mostFalse);
  });

  // Before, all 41 forehands went to the same side, most of them right into the corner.
  it.each([['right', false], ['left', true]])('forehands go to both sides of the table, not all across: %s hand', (_, left) => {
    const from = { x: 0.1, y: 1, z: 1.5 }, m = left ? -1 : 1;
    const xs = [...replay({ left }), ...replay({ left }, soft)].filter(t => t.kind.startsWith('fh') && t.hit?.side === 'fh').map(t => B.shotFrom({ ...t.hit, left }, from, 0.7).x * m);
    expect(xs.length).toBeGreaterThan(38);
    expect(xs.filter(x => x > 0.03).length).toBeGreaterThan(8);
    expect(xs.filter(x => x < -0.03).length).toBeGreaterThan(8);
    expect(Math.abs(xs.reduce((a, b) => a + b, 0) / xs.length)).toBeLessThan(0.12);
  });

  /** One stroke of a take as poses, the hit at time 0. */
  function clip({ rows }) {
    const hit = rows.filter(e => e[0] === 'm').reduce((a, e) => (Math.hypot(e[8], e[9], e[10]) > Math.hypot(a[8], a[9], a[10]) ? e : a))[1];
    const poses = rows.filter(e => e[0] === 'o').map(e => ({ t: (e[1] - hit) / 1000, q: R.fromAngles(e[2], e[3], e[4]) }));
    return t => {
      const i = poses.findIndex(p => p.t > t);
      if (i <= 0) return poses[i ? poses.length - 1 : 0].q;
      const a = poses[i - 1], b = poses[i];
      return R.mix(a.q, b.q, (t - a.t) / (b.t - a.t));
    };
  }
  /** The angles a browser would give for a pose. */
  function anglesOf(q) {
    const p = R.mul(R.about([1, 0, 0], Math.PI / 2), q), x = R.turn(p, [1, 0, 0]), y = R.turn(p, [0, 1, 0]), z = R.turn(p, [0, 0, 1]), D = 180 / Math.PI;
    return { alpha: Math.atan2(-y[0], y[1]) * D, beta: Math.asin(Math.max(-1, Math.min(1, y[2]))) * D, gamma: Math.atan2(-x[2], z[2]) * D };
  }
  /** Feeds pose(t) to a racket, with a gyro that feels the same turning. */
  function swing(pose, from, to) {
    const r = R.createRacket(), read = [];
    for (let i = 0; i < 20; i++) r.orient(aim, from - 1 + i / 60);
    r.aim();
    for (let t = from; t < to; t += 1 / 60) {
      const s = r.orient(anglesOf(pose(t)), t);
      if (s) read.push({ ...s, t });
      const rate = 2 * Math.acos(Math.min(1, Math.abs(R.mul(pose(t + 0.012), R.inv(pose(t - 0.004)))[3]))) / 0.016 * 180 / Math.PI;
      r.move({ rotationRate: { alpha: rate, beta: 0, gamma: 0 } }, t);
    }
    return read;
  }
  const clips = kind => takes.filter(t => t.kind === kind).map(clip);
  const ease = k => k * k * (3 - 2 * k);

  it.each([['fh', 'bh'], ['bh', 'fh']])('a soft stroke counts right after a hard one on the other side: %s, then %s', (first, then) => {
    const GAP = 1.35, SLOW = 4;                                // the usual time between two strokes in a rally
    const missed = [];
    clips(first).slice(0, 6).forEach((a, i) => clips(then).slice(0, 8).forEach((b, j) => {
      const start = GAP - 0.212 * SLOW;
      const read = swing(t => (t < 0.35 ? a(t) : t > start ? b((t - GAP) / SLOW) : R.mix(a(0.35), b(-0.212), ease((t - 0.35) / (start - 0.35)))), -0.7, GAP + 0.6);
      if (!read.some(s => s.side === sideOf(then) && Math.abs(s.t - GAP) < 0.5)) missed.push([i, j]);
    }));
    expect(missed).toEqual([]);
  });

  it('swinging straight back for another forehand is seldom taken for a backhand', () => {
    const HOW_LONG = 0.6, fakes = clips('fh').filter(a => {
      // From the end of the stroke the same way back to its start.
      const read = swing(t => (t < 0.2 ? a(t) : a(0.2 - 0.4 * ease(Math.min(1, (t - 0.2) / HOW_LONG)))), -0.7, 0.2 + HOW_LONG + 0.1);
      return read.some(s => s.t > 0.2 && s.side === 'bh');
    });
    expect(fakes.length).toBeLessThanOrEqual(4);               // of 13; all 13 before the racket looked at the face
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

  // Before: 4.1 degrees and 10.2 for the worst tenth with an even line, 6.5 and 14.8 with an uneven one.
  it.each([['an even line', 0, 0, 3, 9], ['an uneven line', 0.012, 0, 4.5, 12], ['an uneven line that loses every tenth', 0.012, 0.1, 5, 14]])('is where the hand is in real strokes, over %s', (_, jitter, loss, half, most) => {
    let seed = 5;
    const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    const deg = (a, b) => 2 * Math.acos(Math.min(1, Math.abs(R.mul(a, R.inv(b))[3]))) * 180 / Math.PI, sorted = l => l.sort((a, b) => a - b);
    const off = [], past = [];
    for (const name of ['right-android', 'right-android-soft']) {
      const { aim, takes } = JSON.parse(readFileSync(new URL(`../../tests/frontend/fixtures/ping-pong-strokes/${name}.json`, import.meta.url)));
      for (const set of new Set(takes.map(t => t.set))) {
        const r = R.createRacket(), f = R.createFollower(), poses = [];
        for (let i = 0; i < 8; i++) r.orient(aim, i / 60 - 10);
        r.aim();
        for (const [type, ms, a, b, c, gx, gy, gz, ra, rb, rc] of takes.filter(t => t.set === set).flatMap(t => t.rows)) {
          if (type === 'o') { r.orient({ alpha: a, beta: b, gamma: c }, ms / 1000); poses.push({ t: ms / 1000, q: r.q, p: r.p, v: r.v, w: r.w, speed: Math.hypot(...r.v) }); }
          else r.move({ acceleration: { x: a, y: b, z: c }, accelerationIncludingGravity: { x: gx, y: gy, z: gz }, rotationRate: { alpha: ra, beta: rb, gamma: rc } }, ms / 1000);
        }
        // The phone's clock is some other one than the TV's.
        const inbox = poses.filter(() => random() >= loss).map(p => ({ ...p, t: p.t + 777, at: p.t + 0.008 + random() * jitter })).sort((a, b) => a.at - b.at);
        let j = 1, fast = -9;
        for (let now = poses[0].t + 0.004; now < poses.at(-1).t; now += 1 / 60) {
          while (inbox.length && inbox[0].at <= now) { const m = inbox.shift(); f.push(m, m.at); }
          while (poses[j].t < now) j += 1;
          const a = poses[j - 1], b = poses[j], shown = f.at(now);
          if (!shown || now < poses[0].t + 0.3 || b.t - a.t > 0.06) continue;
          const e = deg(shown.q, R.mix(a.q, b.q, (now - a.t) / (b.t - a.t)));
          if (b.speed > 6) fast = now;
          if (b.speed > 4) off.push(e); else if (now - fast < 0.15) past.push(e);
        }
      }
    }
    sorted(off); sorted(past);
    expect(off.length).toBeGreaterThan(1000);
    expect(off[off.length >> 1]).toBeLessThan(half);
    expect(off[Math.floor(off.length * 0.9)]).toBeLessThan(most);
    expect(past[Math.floor(past.length * 0.9)]).toBeLessThan(7.5);   // a swing that ends does not shoot past
  });

  it('knows how old a pose is from the clock of the phone, not from when it came', () => {
    const f = R.createFollower(), w = [0, 0, 10], q = t => R.about([0, 0, 1], t * 10);
    const turned = s => 2 * Math.atan2(s.q[2], s.q[3]);
    for (let i = 0; i < 60; i++) { f.push({ q: q(i / 60), p: [0, 0, 0], w, t: 50 + i / 60 }, i / 60 + 0.01); f.at(i / 60 + 0.01); }
    f.push({ q: q(1), p: [0, 0, 0], w, t: 51 }, 1.035);         // held up on the way for 25 ms more
    const late = turned(f.at(1.035)) + Math.PI * 4;
    expect(Math.abs((10.33 - late + Math.PI) % (Math.PI * 2) - Math.PI)).toBeLessThan(0.08);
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
    // and goes by the new clock at once
    f.push({ q: [1, 0, 0, 0], p: [0, 0, 0], w: [10, 0, 0], t: 1.1 }, 1.1);
    f.at(1.09);
    const { q } = f.at(1.1);
    expect(2 * Math.acos(Math.min(1, Math.abs(q[0])))).toBeLessThan(0.12);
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
