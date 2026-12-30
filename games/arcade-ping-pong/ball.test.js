import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'fs';

// What the owner's recorded strokes do to the ball, and where the racket is when it is struck.
const window = {};
const lib = new URL('./client/lib/', import.meta.url);
for (const f of readdirSync(lib).filter(n => n !== 'options.js').sort()) new Function('window', readFileSync(new URL(f, lib), 'utf8'))(window);
const { createRacket, turn } = window.SH_PONG_RACKET, B = window.SH_PONG_BALL, T = B.TABLE;
const { createMatch, UPRIGHT } = window.SH_PONG_MATCH;

const FILES = { hard: 'right-android', soft: 'right-android-soft', sit: 'right-android-chop-hold-sit-2026-12-30', third: 'right-android-third-2026-12-30' };
/** Every stroke of a recording with the poses around it: { v, q, side, speed, set, kind, delay, poses, rest }. */
function recorded(name) {
  const tape = JSON.parse(readFileSync(new URL(`../../tests/frontend/fixtures/ping-pong-strokes/${name}.json`, import.meta.url), 'utf8')), out = [];
  for (const takes of Map.groupBy(tape.takes, t => t.set).values()) {
    const r = createRacket(), from = takes[0].rows[0][1] / 1000 - 1;
    for (let i = 0; i < 20; i++) r.orient(tape.aim, from + i / 60);
    r.aim();
    const rest = { q: r.q, p: [0, 0, 0], v: [0, 0, 0], live: true };
    for (const t of takes) {
      const got = [], poses = [];
      let most = 0, peak = 0;
      for (const [type, ms, a, b, c, gx, gy, gz, ra, rb, rc] of t.rows) {
        const now = ms / 1000;
        if (type === 'o') {
          const st = r.orient({ alpha: a, beta: b, gamma: c }, now);
          if (st) got.push({ ...st, now });
          poses.push({ now, q: r.q, p: r.p, v: r.v, live: true });
          continue;
        }
        const rate = Math.hypot(ra, rb, rc);
        if (rate > most) { most = rate; peak = now; }
        r.move({ acceleration: { x: a, y: b, z: c }, accelerationIncludingGravity: { x: gx, y: gy, z: gz }, rotationRate: { alpha: ra, beta: rb, gamma: rc } }, now);
      }
      const st = got.find(g => Math.abs(g.now - peak) < 0.2);
      if (st) out.push({ ...st, set: t.set, kind: t.kind, delay: st.now - peak, poses, rest });
    }
  }
  return out;
}
const REC = Object.fromEntries(Object.entries(FILES).map(([k, f]) => [k, recorded(f)]));
const NORMAL = ['fh', 'bh', 'fh-top', 'bh-top'];
const normal = (list, side) => list.filter(s => NORMAL.includes(s.kind) && s.kind.startsWith(s.side) && (!side || s.side === side));
const quantile = (list, p) => list.slice().sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(p * list.length))];
const paceOf = s => Math.hypot(s.vx, s.vy, s.vz);

/** Flies a shot to its first bounce. over: how far the ball's underside cleared the net. */
function land(shot, from) {
  const b = { ...from, vx: shot.vx, vy: shot.vy, vz: shot.vz, spin: shot.spin };
  let over = -9;
  for (let i = 0; i < 900 && !(b.vy < 0 && b.y <= T.top + B.R); i++) {
    const { y, z } = b;
    B.fly(b, 1 / 240);
    if (z > 0 && b.z <= 0) over = y + (b.y - y) * z / (z - b.z) - T.top - T.net - B.R;
  }
  return { ...b, over };
}

describe('the flight', () => {
  it('stays straight over a bounce, whatever the spin', () => {
    for (const spin of [-1, -0.5, 0, 0.5, 1]) for (const vx of [0.4, 1.5, -1]) {
      const b = { x: 0, y: 1, z: -1, vx, vy: -1.5, vz: 4, spin };
      B.fly(b, 0.05);
      B.bounce(b);
      B.fly(b, 0.1);
      expect(Math.atan2(b.vx, b.vz)).toBeCloseTo(Math.atan2(vx, 4), 6);
      expect(b.x / (b.z + 1)).toBeCloseTo(vx / 4, 6);
    }
  });

  it('jumps on with topspin and stops with backspin, and keeps most of its spin', () => {
    const after = spin => { const b = { x: 0, y: 0.8, z: 0, vx: 0, vy: -2, vz: 4, spin }; B.bounce(b); return b; };
    expect(after(1).vz).toBeGreaterThan(4);
    expect(after(0).vz).toBeLessThan(4);
    expect(after(-1).vz).toBeLessThan(after(0).vz - 0.3);
    expect(after(1).spin).toBeGreaterThan(0.85);
  });

  it('is slowed by the air, and falls as fast as its match says', () => {
    const fly = g => { const b = { x: 0, y: 1, z: 0, vx: 0, vy: 0, vz: 6, spin: 0, g }; for (let i = 0; i < 60; i++) B.fly(b, 1 / 240); return b; };
    expect(fly().vz).toBeLessThan(5.8);
    expect(fly(6.8).y).toBeLessThan(fly().y - 0.03);
    expect(fly(B.GRAVITY)).toMatchObject({ y: fly().y });
    const of = level => createMatch({ level }).ball.g;
    expect([of('easy'), of('normal')]).toEqual([B.GRAVITY, B.GRAVITY]);
    expect(of('hard')).toBeGreaterThan(6);
  });
});

describe('a shot', () => {
  it.each(Object.keys(REC))('lands where it is aimed, over the net, from every normal stroke: %s', name => {
    for (const st of normal(REC[name])) for (const y of [0.95, 1.1, 1.3]) for (const g of [B.GRAVITY, 6.8]) {
      const from = { x: 0.3, y, z: 1.55, g }, shot = B.shotFrom(st, from, 0.7, 1.2), at = land(shot, from);
      expect(at.over).toBeGreaterThan(0);
      expect(B.overTable(at)).toBe(true);
      expect(Math.abs(at.x - shot.x)).toBeLessThan(0.05);
      expect(Math.abs(at.z - shot.z)).toBeLessThan(0.3);        // a closed face without spin comes down shorter, on purpose
    }
  });

  it('gets faster little by little, with the height of the ball and with the stroke', () => {
    const st = normal(REC.hard, 'fh').find(s => s.speed > 12);
    const at = (y, k = 1, haste = 1.3) => paceOf(B.shotFrom({ ...st, speed: st.speed * k, v: st.v.map(a => a * k) }, { x: 0, y, z: 1.55 }, 0.7, haste));
    for (const haste of [1, 1.3]) for (let y = 0.9; y < 1.4; y += 0.01) {
      expect(at(y + 0.01, 1, haste) - at(y, 1, haste)).toBeGreaterThan(-0.05);
      expect(at(y + 0.01, 1, haste) - at(y, 1, haste)).toBeLessThan(0.2);
    }
    for (let k = 0.3; k < 1.5; k += 0.02) expect(Math.abs(at(1.1, k + 0.02) - at(1.1, k))).toBeLessThan(0.35);
    const smash = speed => at(1.3, speed / st.speed, 1);
    expect(smash(19)).toBeGreaterThan(smash(16) + 1);
    expect(smash(16)).toBeGreaterThan(smash(13) + 1);
  });

  // A little is scatter: nobody swings the same twice. A lot is meant.
  it('goes to a corner from a stroke turned well off its usual line, and hardly to the side from one a little off', () => {
    for (const [name, list] of Object.entries(REC)) for (const side of ['fh', 'bh']) {
      const x = [];
      for (const st of normal(list, side)) {
        const { off } = B.shotFrom(st, { x: 0, y: 1, z: 1.55 }, 0.7), at = turned => B.shotFrom({ ...st, usual: off - turned }, { x: 0, y: 1, z: 1.55 }, 0.7).x;
        if (Math.abs(off) > 1) continue;
        x.push([at(0.17), at(0.7), -at(-0.7)]);
      }
      expect(x.length, name + side).toBeGreaterThan(3);
      for (const [little, right, left] of x) {
        expect(Math.abs(little)).toBeLessThan(0.12);
        expect(right).toBeGreaterThan(0.3);
        expect(left).toBeGreaterThan(0.3);
      }
    }
  });

  it('misses when a hard stroke is torn up, hacked down or turned right away from the table', () => {
    const from = { x: 0, y: 0.98, z: 1.55 }, lands = st => { const at = land(B.shotFrom(st, from, 0.7), from); return at.over > 0 && B.overTable(at); };
    const st = (x, y, z, speed) => ({ v: [x * speed, y * speed, z * speed], q: UPRIGHT, side: 'fh', speed });
    expect(lands(st(-0.6, 0, -0.8, 14))).toBe(true);
    expect(lands(st(-0.1, 0.99, -0.05, 14))).toBe(false);
    expect(lands(st(-0.05, -0.99, -0.05, 14))).toBe(false);
    expect(lands(st(1, 0, 0, 14))).toBe(false);
    expect(lands(st(1, 0, 0, 5))).toBe(true);
  });

  /** How many strokes of these kinds came out as one of these shots. */
  function share(list, kinds, shots) {
    const mine = list.filter(s => kinds.includes(s.kind) && s.kind.startsWith(s.side)), as = mine.filter(s => shots.includes(B.shotFrom(s, { x: 0, y: 1.05, z: 1.55 }, 0.7).kind));
    return as.length / mine.length;
  }
  it.each(Object.keys(REC))('is topspin from a brushing stroke, with the glass closed or open, and no chop from a normal one: %s', name => {
    expect(share(REC[name], ['fh-top', 'bh-top'], ['topspin'])).toBeGreaterThan(0.8);
    expect(share(REC[name], NORMAL, ['chop'])).toBe(0);
    const smashes = REC[name].filter(s => s.kind === 'smash' && s.speed > 9);   // softer: something else was read first
    for (const s of smashes) expect(B.shotFrom(s, { x: 0, y: 1.25, z: 1.55 }, 0.7).kind).toBe('smash');
  });
  /** What the phone sends for a finger that moved this far, px and ms: its own code, for a phone without motion. */
  function swipe(dx, dy, took, serving) {
    const code = readFileSync(new URL('./client/phone.js', import.meta.url), 'utf8').match(/ {2}function swipe\(dx, dy, took\) \{[\s\S]*?\n {2}\}/)[0];
    const { about, mul, fromAngles } = window.SH_PONG_RACKET;
    let sent;
    new Function('pp', 'state', 'clamp', 'SERVES', 'mul', 'about', 'fromAngles', 'tell', 'short', `${code}\nswipe(${dx}, ${dy}, ${took});`)(
      { game: { serverId: serving ? 'me' : 'you' }, rally: 0 }, { playerId: 'me' }, B.clamp, 3.6, mul, about, fromAngles, s => { sent = s; }, a => a);
    return sent;
  }
  it('is backspin from a finger that goes down the glass and topspin from one that goes up, in a serve too', () => {
    for (const far of [80, 150, 300]) for (const took of [80, 150, 300]) for (const side of [-0.5, 0, 0.5]) for (const y of [0.95, 1.1]) {
      const shot = (dy, from = { x: 0, y, z: 1.55 }) => B.shotFrom(swipe(side * far, dy * far, took), from, 0.7);
      expect(swipe(0, far, took).side).toBeUndefined();
      expect(shot(1).kind).toBe('chop');
      const least = 0.05;                                    // a hard one at a high ball is nearly a smash, with little spin
      expect(shot(1).spin).toBeLessThan(-least);
      expect(shot(-1).spin).toBeGreaterThan(least);
      const serve = dy => B.serveFrom(swipe(side * far, dy * far, took, true), { x: 0.3, y: 1, z: 1.6 }, 0.7);
      expect(serve(1).spin).toBeLessThan(-least);
      expect(serve(-1).spin).toBeGreaterThan(least);
    }
  });
  it('is a chop from most real chops', () => {
    // The others do not look like one: the phone went up, or level with the back to the table.
    expect(share(REC.sit, ['fh-chop'], ['chop'])).toBeGreaterThanOrEqual(0.5);
    expect(share(REC.sit, ['bh-chop'], ['chop'])).toBeGreaterThan(0.6);
  });
  it('from the same stroke is mirrored in the left hand', () => {
    for (const st of normal(REC.hard)) {
      const other = { ...st, left: true, v: [-st.v[0], st.v[1], st.v[2]], q: [st.q[0], -st.q[1], -st.q[2], st.q[3]] }, at = { x: 0, y: 1, z: 1.55 };
      expect(turn(other.q, [0, 0, 1])[0]).toBeCloseTo(-turn(st.q, [0, 0, 1])[0], 6);
      expect(B.shotFrom(other, at, 0.7).x).toBeCloseTo(-B.shotFrom(st, at, 0.7).x, 6);
    }
  });
});

describe('the racket at the hit', () => {
  function mixed(seed) {
    let s = seed;
    return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  /**
   * Points of a person against the computer, the phone moving as it was recorded, swings some 0.045 s off.
   * toss: seconds from the lift to the stroke, or null to serve without. Returns how far the blade was from the ball.
   */
  function play({ pool, level, seed, points = 40, toss = null }) {
    const r = mixed(seed), m = createMatch({ bots: [false, true], random: mixed(seed + 1), level }), up = { q: UPRIGHT, p: [0, 0, 0], v: [0, 0, 0], live: true };
    const any = side => { const p = normal(pool, side); return p[Math.floor(r() * p.length)]; };
    const off = { rally: [], serve: [], bot: [] };
    let next = null, tape = null, meet = null, n = 0;
    const pose = () => {
      const t = tape ? m.clock - tape.at : 9;
      return Math.abs(t) > 0.7 ? pool[0].rest : tape.st.poses.findLast(p => p.now - tape.st.now <= t) || tape.st.poses[0];
    };
    m.serve(0);
    for (let i = 0; i < 60 * 900 && n < points; i++) {
      if (m.phase === 'serve' && m.server === 0 && !next) next = tape = { st: any('fh'), lift: m.clock + 0.9, at: m.clock + 1 + (toss || 0) };
      if (next && next.lift && toss !== null && m.clock >= next.lift) { next.lift = 0; m.lift(0); }
      const g = m.phase === 'rally' && m.ball.vz > 0 && m.meeting();
      if (g && g.at !== meet) {
        meet = g.at;
        const st = any(g.x > window.SH_PONG_HAND.BODY_X ? 'fh' : 'bh');
        next = tape = { st, at: g.at + st.delay + Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r()) * 0.045 };
      }
      if (next && m.clock >= next.at) { m.stroke(0, next.st); next = null; }
      const b = { ...m.ball };
      for (const e of m.step(1 / 60, [pose(), up])) {
        if (e.type === 'ready') { n += 1; next = null; m.serve(n % 2); }
        if (e.type !== 'hit' || e.again || e.kind === 'block') continue;
        const s = e.by ? -1 : 1, { blade } = m.ends[e.by].hand;
        (e.by ? off.bot : e.kind === 'serve' ? off.serve : off.rally).push(Math.hypot(b.x * s - blade[0], b.y - blade[1], b.z * s - blade[2]));
      }
    }
    return off;
  }

  // Before, a late swing struck a ball that had flown past: 0.3 to 0.4 m from the blade at one hit in ten.
  it.each([['normal', 'hard'], ['normal', 'soft'], ['hard', 'hard'], ['hard', 'third']])('is at the ball, on %s with the %s strokes', (level, name) => {
    const { rally, bot } = play({ pool: REC[name], level, seed: 11 });
    expect(rally.length).toBeGreaterThan(80);
    expect(quantile(rally, 0.9)).toBeLessThan(0.14);
    expect(quantile(bot, 0.9)).toBeLessThan(0.16);
  });

  it.each([[null], [0.15], [0.5]])('is at the ball in a serve, struck %s s after the toss', toss => {
    const { serve } = play({ pool: REC.hard, level: 'normal', seed: 5, points: 30, toss });
    expect(serve.length).toBeGreaterThan(12);
    expect(quantile(serve, 0.9)).toBeLessThan(0.14);
  });

  it('is where the ball is when it is only held out, also while the phone moves a little', () => {
    const wave = m => ({ q: UPRIGHT, p: [0, 0, 0], v: [0.9 * Math.sin(m.clock * 5), 0, 0.9 * Math.cos(m.clock * 5)], live: true }), off = [];
    for (let seed = 1; seed <= 12; seed++) {
      const m = createMatch({ bots: [false, true], random: mixed(seed), level: seed % 2 ? 'hard' : 'normal' }), still = { q: UPRIGHT, p: [0, 0, 0], v: [0, 0, 0], live: true };
      m.serve(1);
      for (let i = 0; i < 60 * 60; i++) {
        const b = { ...m.ball };
        for (const e of m.step(1 / 60, [wave(m), still])) {
          if (e.type === 'ready') m.serve(1);
          if (e.type === 'hit' && e.by === 0 && e.kind === 'block') { const { blade } = m.ends[0].hand; off.push(Math.hypot(b.x - blade[0], b.y - blade[1], b.z - blade[2])); }
        }
      }
    }
    expect(off.length).toBeGreaterThan(40);
    expect(quantile(off, 0.99)).toBeLessThan(0.2);          // before: up to 0.53
  });
});

describe('the line of a player', () => {
  it('is found in the first strokes, and an aim that is held on purpose goes on working', () => {
    const { about, mul } = window.SH_PONG_RACKET, random = (s => () => (s = (s * 16807) % 2147483647) / 2147483647)(7);
    const still = { q: UPRIGHT, p: [0, 0, 0], v: [0, 0, -4], live: true };
    const aimed = (st, a) => { const q = about([0, 1, 0], a); return { ...st, q: mul(q, st.q), v: turn(q, st.v) }; };
    const first = [], tenth = [], plain = [];
    for (let run = 0; run < 80; run++) {
      const pool = REC[Object.keys(REC)[run % 4]], m = createMatch({ bots: [false, true], random, level: 'easy' });
      let meet = null, next = null, turnBy = 0;
      const n = { fh: 0, bh: 0 };
      m.serve(1);
      for (let i = 0; i < 60 * 240 && n.fh < 25; i++) {
        const g = m.phase === 'rally' && m.ball.vz > 0 && m.meeting();
        if (g && g.at !== meet) {
          meet = g.at;
          const side = g.x > window.SH_PONG_HAND.BODY_X ? 'fh' : 'bh', all = normal(pool, side), st = all[Math.floor(random() * all.length)];
          turnBy = n[side] >= 15 ? 0.35 : 0;                 // 20 degrees to the left
          next = { st: aimed(st, turnBy), at: g.at };
        }
        if (next && m.clock >= next.at) { m.stroke(0, next.st); next = null; }
        for (const e of m.step(1 / 60, [still, still])) {
          if (e.type === 'ready') m.serve(1);
          if (e.type !== 'hit' || e.by !== 0 || e.kind === 'block' || !e.wing) continue;
          const at = land(m.ball, m.ball).x, k = n[e.wing]++;
          if (k > 9 && k < 15) plain.push(at); else if (k >= 15 && k < 18) first.push(at); else if (k >= 22 && k < 25) tenth.push(at);
        }
      }
    }
    const left = list => list.filter(x => x < -0.12).length / list.length;
    expect(left(first)).toBeGreaterThan(left(plain) + 0.15);
    expect(left(tenth)).toBeGreaterThan(left(first) - 0.05);
  }, 20000);
});
