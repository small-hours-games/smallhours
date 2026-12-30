import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'fs';
import { POINTS_TO_WIN, serverIndexFor } from './rules.js';

const window = {};
const lib = new URL('./client/lib/', import.meta.url);
for (const f of readdirSync(lib).filter(n => n !== 'options.js').sort()) new Function('window', readFileSync(new URL(f, lib), 'utf8'))(window);
const { createMatch, UPRIGHT } = window.SH_PONG_MATCH;
const { createRacket } = window.SH_PONG_RACKET;
const { createPractice } = window.SH_PONG_PRACTICE;

/**
 * The owner's recorded strokes, read by the racket: { v, q, side, speed, kind, delay }. delay is how
 * long after the hardest turning the stroke came out, so a test can let that moment meet the ball.
 */
function recorded(left = false, name = 'right-android') {
  const tape = JSON.parse(readFileSync(new URL(`../../tests/frontend/fixtures/ping-pong-strokes/${name}.json`, import.meta.url), 'utf8'));
  const flip = (a, b, g) => (left ? { alpha: (360 - a) % 360, beta: b, gamma: -g } : { alpha: a, beta: b, gamma: g }), m = left ? -1 : 1;
  const out = [], sets = Map.groupBy(tape.takes, t => t.set);
  for (const takes of sets.values()) {
    const r = createRacket({ left }), from = takes[0].rows[0][1] / 1000 - 1;
    for (let i = 0; i < 20; i++) r.orient(flip(tape.aim.alpha, tape.aim.beta, tape.aim.gamma), from + i / 60);
    r.aim();
    for (const t of takes) {
      const got = [];
      let most = 0, peak = 0;
      for (const [type, ms, ...e] of t.rows) {
        const now = ms / 1000;
        if (type === 'o') { const st = r.orient(flip(...e), now); if (st) got.push({ ...st, now }); continue; }
        const rate = Math.hypot(e[6], e[7], e[8]);
        if (rate > most) { most = rate; peak = now; }
        r.move({ acceleration: { x: e[0] * m, y: e[1], z: e[2] }, accelerationIncludingGravity: { x: e[3] * m, y: e[4], z: e[5] }, rotationRate: { alpha: e[6], beta: e[7] * m, gamma: e[8] * m } }, now);
      }
      const st = got.find(g => Math.abs(g.now - peak) < 0.2);
      if (st) out.push({ ...st, kind: t.kind, delay: st.now - peak });
    }
  }
  return out;
}
const REAL = recorded(), SOFT = recorded(false, 'right-android-soft');
const strokesOf = (side, list = REAL) => list.filter(s => s.side === side && s.kind.startsWith(side));

function seeded(seed) {
  let s = seed;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}
const pose = live => ({ q: UPRIGHT, p: [0, 0, 0], v: [0, 0, 0], live });
/** A phone that is being swung: the match need not wait for one that is still. */
const STILL = pose(true), swung = { ...pose(true), v: [0, 0, -4] };
const STROKE = { v: [0, 2, -5], q: UPRIGHT, speed: 5.4 };

/** Plays until `until(match, events)` or `seconds` have passed. act(match) may swing. */
function run(match, seconds, { act = () => {}, live = true, until = () => false } = {}) {
  const seen = [];
  for (let i = 0; i < seconds * 60; i++) {
    act(match);
    const events = match.step(1 / 60, [pose(live), pose(live)]);
    seen.push(...events);
    if (until(match, events)) break;
  }
  return seen;
}
const of = (seen, type) => seen.filter(e => e.type === type);

describe('a point', () => {
  it('starts with a serve that lands on both halves, whoever serves', () => {
    for (const server of [0, 1]) {
      const m = createMatch({ random: seeded(5) });
      m.serve(server);
      run(m, 1);
      m.lift(server);
      expect(m.phase).toBe('toss');
      run(m, 0.6);
      m.stroke(server, STROKE);
      const seen = run(m, 2);
      expect(of(seen, 'hit')[0]).toMatchObject({ by: server, kind: 'serve' });   // seen, though it came between two steps
      expect(of(seen, 'table').slice(0, 2).map(e => e.side)).toEqual([server, 1 - server]);
      expect(of(seen, 'net')).toHaveLength(0);
    }
  });

  it('can be served with just a clear swing, but not with a twitch', () => {
    const m = createMatch({ random: seeded(5) });
    m.serve(0);
    run(m, 1);
    m.stroke(0, { ...STROKE, speed: 3 });
    expect(m.phase).toBe('serve');
    m.stroke(0, STROKE);
    run(m, 0.12);                    // the racket first comes to the ball
    expect(m.phase).toBe('rally');
  });

  it('after a toss a soft stroke serves, a small move does not', () => {
    const m = createMatch({ random: seeded(5) });
    m.serve(0);
    run(m, 1);
    m.lift(0);
    run(m, 0.3);
    m.stroke(0, { ...STROKE, speed: 2 });
    expect(m.phase).toBe('toss');
    m.stroke(0, { ...STROKE, speed: 2.6 });
    run(m, 0.12);
    expect(m.phase).toBe('rally');
  });

  it('is served by a real stroke right after a toss, and right after one that came down', () => {
    for (const wait of [0.05, 0.3, 1]) {
      for (const st of REAL) {
        const m = createMatch({ random: seeded(5) });
        m.serve(0);
        run(m, 1);
        m.lift(0);
        run(m, wait);
        m.stroke(0, st);
        const hit = of(run(m, 0.15), 'hit')[0];
        expect(hit).toMatchObject({ by: 0, kind: 'serve', wing: st.side });
      }
    }
  });

  it('gives a missed toss back', () => {
    const m = createMatch({ random: seeded(5) });
    m.serve(0);
    run(m, 1);
    m.lift(0);
    expect(of(run(m, 2), 'dropped')).toHaveLength(1);
    expect(m.phase).toBe('serve');
  });

  it('does not wait for ever for somebody who does not serve', () => {
    const m = createMatch({ random: seeded(5) });
    m.serve(0);
    const seen = run(m, 32, { until: (_, ev) => ev.some(e => e.type === 'hit') });
    expect([of(seen, 'toss').length, of(seen, 'dropped').length, of(seen, 'hit').length]).toEqual([2, 1, 1]);
    // A toss of their own that came down is no sign of that.
    const n = createMatch({ random: seeded(5) });
    n.serve(0);
    for (let k = 0; k < 4; k++) { run(n, 1); n.lift(0); expect(of(run(n, 2), 'hit')).toHaveLength(0); }
  });

  it('serves soon for a phone that is gone', () => {
    const m = createMatch({ random: seeded(5) }), away = { ...pose(false), away: true }, seen = [];
    m.serve(0);
    for (let i = 0; i < 4 * 60; i++) seen.push(...m.step(1 / 60, [away, pose(true)]));
    expect(of(seen, 'hit')[0]).toMatchObject({ by: 0 });
  });

  it('is an ace when nobody is there to answer', () => {
    const m = createMatch({ random: seeded(5) });
    m.serve(0);
    run(m, 1);
    m.stroke(0, STROKE);
    const point = of(run(m, 5, { live: false }), 'point');
    expect(point).toHaveLength(1);
    expect(point[0]).toMatchObject({ winner: 0, why: 'ace' });
  });

  it('goes on when both swing in time, and the one who stops loses it', () => {
    const m = createMatch({ random: seeded(9) });
    let done = null;
    m.serve(0);
    run(m, 1);
    m.stroke(0, STROKE);
    const act = () => {
      const g = m.meeting();
      if (g && g.at !== done && m.clock >= g.at - 0.02 && m.rally < 6) { done = g.at; m.stroke(m.ball.vz > 0 ? 0 : 1, STROKE); }
    };
    const seen = run(m, 20, { act, live: false, until: (_, ev) => ev.some(e => e.type === 'point') });
    const hits = of(seen, 'hit');
    expect(hits.length).toBeGreaterThanOrEqual(4);
    expect(of(seen, 'point')[0].winner).toBe(hits.at(-1).by);
  });

  it('learns how late a player always is, and forgives more when swings come round by the server', () => {
    const clean = (late, relayed) => {
      const m = createMatch({ bots: [false, true], random: seeded(21) }), seen = [];
      m.stroke(0, { ...STROKE, relayed });             // an earlier swing told which way they come
      let done = null;
      const act = () => {
        const g = m.meeting();
        if (m.phase === 'rally' && g && m.ball.vz > 0 && g.at !== done && m.clock >= g.at + late) { done = g.at; m.stroke(0, { ...STROKE, relayed }); }
      };
      for (let k = 0; k < 12; k++) { m.serve(1); seen.push(...run(m, 25, { act, until: (_, ev) => ev.some(e => e.type === 'ready') })); }
      const mine = of(seen, 'hit').filter(e => e.by === 0 && e.kind !== 'block').slice(8);
      return mine.reduce((a, e) => a + e.clean, 0) / mine.length;
    };
    expect(clean(0.1, true)).toBeGreaterThan(0.6);
    expect(clean(0.1, true)).toBeGreaterThan(clean(0, true) - 0.25);
    expect(clean(0.04, false)).toBeGreaterThan(0.6);
    expect(clean(0.13, true)).toBeGreaterThan(0.6);
    expect(clean(0.11, false)).toBeLessThan(clean(0.11, true) - 0.2);
  });

  it('learns the delay of forehands and backhands apart, and the quicker side gets no less time', () => {
    const m = createMatch({ bots: [false, true], random: seeded(21) }), late = { fh: -0.03, bh: 0.05 };
    let done = null, side = 'bh', last = null;
    const act = () => {
      const g = m.meeting();
      if (m.phase !== 'rally' || !g || m.ball.vz < 0) return;
      if (g.at !== done && g.at !== last) { last = g.at; side = side === 'fh' ? 'bh' : 'fh'; }
      if (g.at !== done && m.clock >= g.at + late[side]) { done = g.at; m.stroke(0, { ...STROKE, side }); }
    };
    for (let k = 0; k < 14; k++) { m.serve(1); run(m, 25, { act, until: (_, ev) => ev.some(e => e.type === 'ready') }); }
    expect(m.lag(0, 'fh')).toBeLessThan(0);
    expect(m.lag(0, 'bh')).toBeGreaterThan(0.03);
    // A forehand that for once comes as late as a backhand still hits.
    m.serve(1);
    let swung = false;
    const seen = run(m, 6, { act: () => { const g = m.meeting(); if (!swung && g && m.phase === 'rally' && m.ball.vz > 0 && m.clock >= g.at + 0.1) { swung = true; m.stroke(0, { ...STROKE, side: 'fh' }); } }, until: (_, ev) => ev.some(e => e.type === 'hit' && e.by === 0) });
    expect(of(seen, 'hit').at(-1)).toMatchObject({ by: 0, wing: 'fh' });
  });

  it('strikes the ball at the racket, and misses when the swing comes before it', () => {
    const swingAt = off => {
      const m = createMatch({ random: seeded(9) });
      m.serve(0);
      run(m, 1);
      m.stroke(0, STROKE);
      let swung = false, z = null;
      const act = () => { const g = m.meeting(); if (!swung && g && m.clock >= g.at + off) { swung = true; m.stroke(1, STROKE); } };
      const seen = run(m, 3, { act, live: false, until: (_, ev) => { if (z === null && ev.some(e => e.type === 'hit' && e.by === 1)) z = -m.ball.z; return ev.some(e => e.type === 'point'); } });
      return { z, early: of(seen, 'early').length };
    };
    for (const off of [-0.34, -0.25, -0.17]) expect(swingAt(off)).toEqual({ z: null, early: 1 });
    for (const off of [-0.08, 0, 0.08]) {
      const s = swingAt(off);
      expect(s.early).toBe(0);
      expect(s.z).toBeGreaterThan(1.1);          // the end of the table is at 1.37; one step has passed since
    }
  });

  /** End 1 answers a serve with this stroke, its hardest turning `off` seconds from the best moment. */
  function answer(st, off) {
    const m = createMatch({ random: seeded(9) });
    m.serve(0);
    run(m, 1);
    m.stroke(0, STROKE);
    let swung = false;
    const act = () => { const g = m.meeting(); if (!swung && g && m.clock >= g.at + off + st.delay) { swung = true; m.stroke(1, st); } };
    const seen = run(m, 3, { act, live: false, until: (_, ev) => ev.some(e => e.type === 'point') });
    return { hit: of(seen, 'hit').find(e => e.by === 1), early: of(seen, 'early').length, over: of(seen, 'table').some((e, k) => k > 1 && e.side === 0) };
  }

  it('is answered by every real stroke, forehand and backhand, up to 0.05 s off', () => {
    expect(strokesOf('fh').length).toBeGreaterThan(18);
    expect(strokesOf('bh').length).toBeGreaterThan(18);
    for (const st of [...strokesOf('fh'), ...strokesOf('bh')]) {
      for (const off of [-0.05, 0, 0.05]) {
        const a = answer(st, off);
        expect(a.early).toBe(0);
        expect(a.hit).toMatchObject({ wing: st.side });
        expect(a.hit.kind).not.toBe('edge');
        expect(a.over).toBe(true);
      }
    }
  });

  it('goes on after two frames at the same moment, wherever the ball is', () => {
    for (let zero = 0; zero < 150; zero += 3) {
      const m = createMatch({ bots: [false, true], random: seeded(4) });
      m.serve(zero % 2);
      for (let i = 0; i < 200; i++) {
        if (m.phase === 'serve' && m.server === 0 && i === 40) m.stroke(0, STROKE);
        m.step(i === zero ? 0 : 1 / 60, [swung, STILL]);
        for (const e of m.ends) expect([...e.hand.blade, e.hand.reach(), m.ball.x].every(Number.isFinite)).toBe(true);
      }
    }
  });

  it('is not won by swinging far too early', () => {
    const m = createMatch({ random: seeded(9) });
    m.serve(0);
    run(m, 1);
    m.stroke(0, STROKE);
    run(m, 0.1);
    m.stroke(1, STROKE);
    expect(of(run(m, 4, { live: false }), 'hit')).toHaveLength(0);
  });
});

describe('a match', () => {
  /** A person whose swings are off by up to `late` seconds; null only holds the racket out. */
  function whole(seed, late, level) {
    const random = seeded(seed), m = createMatch({ bots: [false, true], random, level }), score = [0, 0];
    let planned = null, forMeet = null;
    m.serve(0);
    for (let i = 0; i < 60 * 60 * 20; i++) {
      if (m.phase === 'serve' && m.server === 0) m.stroke(0, STROKE);
      const g = m.phase === 'rally' && m.ball.vz > 0 && m.meeting();
      if (g && g.at !== forMeet && late !== null) { forMeet = g.at; planned = g.at + (random() - 0.5) * 2 * late; }
      if (planned !== null && m.clock >= planned) { planned = null; m.stroke(0, { v: [(random() - 0.5) * 4, random() * 4 - 1, -5], q: UPRIGHT, speed: 3 + random() * 5 }); }
      for (const e of m.step(1 / 60, [late === null ? STILL : swung, STILL])) {
        if (e.type === 'point') score[e.winner] += 1;
        if (e.type === 'ready') {
          const [a, b] = score;
          if (Math.max(a, b) >= POINTS_TO_WIN && Math.abs(a - b) >= 2) return { score, minutes: i / 3600 };
          m.serve(serverIndexFor(0, a, b), [a - b, b - a]);
        }
      }
    }
    return null;
  }

  it('against the AI always comes to an end, a good player wins and holding still does not', () => {
    const good = [], still = [];
    for (let s = 1; s <= 12; s++) { good.push(whole(s * 7919, 0.06)); still.push(whole(s * 7919, null)); }
    for (const g of [...good, ...still]) { expect(g).not.toBeNull(); expect(g.minutes).toBeLessThan(12); }
    expect(good.filter(g => g.score[0] > g.score[1]).length).toBeGreaterThan(8);
    expect(still.filter(g => g.score[0] > g.score[1]).length).toBeLessThan(3);
    const easy = [1, 2, 3, 4, 5, 6, 7, 8].map(s => whole(s * 7919, null, 'easy'));
    expect(easy.filter(g => g.score[0] > g.score[1]).length).toBeLessThan(2);
  });

  /** Real strokes of one side against the AI, the hardest turning up to `late` seconds off. */
  function withReal(seed, pool, late) {
    const random = seeded(seed), m = createMatch({ bots: [false, true], random }), score = [0, 0];
    let next = null, forMeet = null, early = 0;
    const any = () => pool[Math.floor(random() * pool.length)];
    m.serve(0);
    for (let i = 0; i < 60 * 60 * 12; i++) {
      if (m.phase === 'serve' && m.server === 0) m.stroke(0, any());
      const g = m.phase === 'rally' && m.ball.vz > 0 && m.meeting();
      if (g && g.at !== forMeet) { forMeet = g.at; const st = any(); next = { st, at: g.at + st.delay + (random() - 0.5) * 2 * late }; }
      if (next && m.clock >= next.at) { m.stroke(0, next.st); next = null; }
      for (const e of m.step(1 / 60, [swung, STILL])) {
        if (e.type === 'early') early += 1;
        if (e.type === 'point') score[e.winner] += 1;
        if (e.type === 'ready') {
          const [a, b] = score;
          if (Math.max(a, b) >= POINTS_TO_WIN && Math.abs(a - b) >= 2) return { score, early };
          m.serve(serverIndexFor(0, a, b), [a - b, b - a]);
        }
      }
    }
    return null;
  }

  it('is won as often with forehands as with backhands, in time or a little off', () => {
    const share = side => {
      let mine = 0, all = 0, won = 0, early = 0;
      for (let s = 1; s <= 12; s++) {
        const g = withReal(s * 7919, strokesOf(side), 0.06);
        expect(g).not.toBeNull();                       // it ended
        mine += g.score[0]; all += g.score[0] + g.score[1]; early += g.early; won += g.score[0] > g.score[1];
      }
      expect(won).toBeGreaterThan(8);
      expect(early / all).toBeLessThan(0.03);
      return mine / all;
    };
    expect(Math.abs(share('fh') - share('bh'))).toBeLessThan(0.12);
  });

  it('between two AI rackets never stalls', () => {
    const random = seeded(3), m = createMatch({ bots: [true, true], random });
    let points = 0;
    m.serve(0);
    run(m, 600, { until: (_, ev) => { for (const e of ev) if (e.type === 'ready') { points += 1; m.serve(points % 2); } return points >= 40; } });
    expect(points).toBe(40);
  });

  /** A person with real strokes, `sd` seconds off (normal scatter), against one rival. */
  function meets(name, level, seed, sd, list = REAL) {
    const random = seeded(seed), swing = mixed(seed + 7), m = createMatch({ bots: [false, true], random, level, rivals: [null, name] });
    const score = [0, 0], seen = { score, mine: 0, balls: 0, fastest: 0, gap: 0, stretched: 0, hits: 0, kinds: {}, slips: 0, minutes: 0 };
    const any = side => { const pool = strokesOf(side, list); return pool[Math.floor(swing() * pool.length)]; };
    let next = null, forMeet = null, was = null;
    m.serve(0);
    for (let i = 0; i < 60 * 60 * 15; i++) {
      if (m.phase === 'serve' && m.server === 0) m.stroke(0, any('fh'));
      const g = m.phase === 'rally' && m.ball.vz > 0 && m.meeting();
      if (g && g.at !== forMeet) {
        forMeet = g.at;
        const open = g.x > window.SH_PONG_HAND.BODY_X, st = any(open ? 'fh' : 'bh');
        seen.balls += 1; seen.mine += open;
        next = { st, at: g.at + st.delay + Math.sqrt(-2 * Math.log(1 - swing())) * Math.cos(2 * Math.PI * swing()) * sd };
      }
      if (next && m.clock >= next.at) { m.stroke(0, next.st); next = null; }
      const events = m.step(1 / 60, [swung, STILL]), h = m.ends[1].hand;
      if (was) seen.fastest = Math.max(seen.fastest, Math.hypot(...h.at.map((v, k) => v - was[k])) * 60);
      was = h.at.slice();
      for (const e of events) {
        if (e.type === 'hit' && e.by === 1 && e.kind !== 'serve') {
          seen.hits += 1; seen.stretched += e.stretch ? 1 : 0; seen.kinds[e.kind] = (seen.kinds[e.kind] || 0) + 1;
          seen.gap = Math.max(seen.gap, Math.hypot(h.blade[0] + m.ball.x, h.blade[1] - m.ball.y));
        }
        if (e.type === 'point') { score[e.winner] += 1; seen.slips += e.slip ? 1 : 0; }
        if (e.type === 'ready') {
          const [a, b] = score;
          if (Math.max(a, b) >= POINTS_TO_WIN && Math.abs(a - b) >= 2) return Object.assign(seen, { minutes: i / 3600 });
          m.serve(serverIndexFor(0, a, b), [a - b, b - a]);
        }
      }
    }
    return null;
  }
  /** Better scattered than seeded(), whose numbers follow each other. */
  function mixed(seed) {
    let s = seed;
    return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  const NAMES = window.SH_PONG_RIVALS.LIST.map(r => r.name);

  it('is easier on easy and harder on hard, against all rivals alike, and takes some minutes', () => {
    const share = { easy: 0, normal: 0, hard: 0 };
    for (const level of Object.keys(share)) {
      let mine = 0, all = 0, open = 0, balls = 0;
      for (const name of NAMES) for (let s = 1; s <= 4; s++) {
        const g = meets(name, level, s * 7919, [0.04, 0.055, 0.075, 0.09][s - 1]);
        expect(g).not.toBeNull();
        expect(g.minutes).toBeGreaterThan(1);
        expect(g.minutes).toBeLessThan(7);
        mine += g.score[0]; all += g.score[0] + g.score[1]; open += g.mine; balls += g.balls;
      }
      share[level] = mine / all;
      expect(open / balls).toBeGreaterThan(0.64);          // about 70 % to the forehand
      expect(open / balls).toBeLessThan(0.76);
    }
    expect(share.easy).toBeGreaterThan(0.6);
    expect(share.easy).toBeLessThan(0.74);
    expect(share.normal).toBeGreaterThan(0.46);
    expect(share.normal).toBeLessThan(0.6);
    expect(share.hard).toBeGreaterThan(0.3);
    expect(share.hard).toBeLessThan(0.45);
  }, 20000);

  it('is won by soft strokes too, a little less often', () => {
    for (const [level, least, most] of [['easy', 0.44, 0.64], ['normal', 0.4, 0.6], ['hard', 0.2, 0.4]]) {
      let mine = 0, all = 0;
      for (const name of NAMES) for (let s = 1; s <= 4; s++) {
        const g = meets(name, level, s * 7919, [0.055, 0.075][s % 2], SOFT);
        expect(g).not.toBeNull();
        mine += g.score[0]; all += g.score[0] + g.score[1];
      }
      expect(mine / all).toBeGreaterThan(least);
      expect(mine / all).toBeLessThan(most);
    }
  }, 20000);

  it('is won by good timing: mostly when it is exact, about every other point when it is poor', () => {
    const share = sd => {
      let mine = 0, all = 0;
      for (const name of NAMES) for (let s = 1; s <= 3; s++) { const g = meets(name, 'normal', s * 6007, sd); mine += g.score[0]; all += g.score[0] + g.score[1]; }
      return mine / all;
    };
    const exact = share(0.02), usual = share(0.045), poor = share(0.07);
    expect(exact).toBeGreaterThan(0.72);
    expect(usual).toBeGreaterThan(0.5);
    expect(usual).toBeLessThan(0.68);
    expect(poor).toBeGreaterThan(0.38);
    expect(poor).toBeLessThan(0.58);
  }, 20000);

  it('has rivals that run to the ball, strike it with the racket and play each in their own way', () => {
    const of = {};
    for (const name of NAMES) {
      const all = [1, 2, 3, 4].map(s => meets(name, 'normal', s * 104729, 0.065)), sum = k => all.reduce((a, g) => a + (typeof k === 'string' ? g[k] : k(g)), 0);
      for (const g of all) { expect(g.fastest).toBeLessThan(8); expect(g.gap).toBeLessThan(0.3); }
      expect(sum('slips')).toBeGreaterThan(8);               // it gives points away, and one can see why
      of[name] = { spun: sum(g => (g.kinds.topspin || 0) + (g.kinds.chop || 0)) / sum('hits'), chop: sum(g => g.kinds.chop || 0) / sum('hits') };
    }
    expect(of.Glitch.spun).toBeGreaterThan(of['Nova-7'].spun + 0.2);
    expect(of['Prof. Byte'].chop).toBeGreaterThan(of.Turbo.chop + 0.2);
  }, 20000);

  it('is played safely on easy when a hit is a little off, with the same timing', () => {
    // Every real stroke 0.12 s before its best moment, the seventh ball of a rally.
    const early = level => {
      let over = 0, hits = 0;
      for (const seed of [31, 77, 123]) for (const [k, st] of REAL.entries()) {
        const m = createMatch({ random: seeded(k * seed), level });
        m.serve(0);
        run(m, 1);
        m.stroke(0, STROKE);
        m.rally = 6;
        let swung = false;
        const act = () => { const g = m.meeting(); if (!swung && g && m.clock >= g.at - 0.12 + st.delay) { swung = true; m.stroke(1, st); } };
        const seen = run(m, 3, { act, live: false, until: (_, ev) => ev.some(e => e.type === 'point') });
        hits += of(seen, 'hit').some(e => e.by === 1) ? 1 : 0;
        over += of(seen, 'table').some((e, n) => n > 1 && e.side === 0) ? 1 : 0;
      }
      return { over, hits };
    };
    const easy = early('easy'), normal = early('normal');
    expect(easy.hits).toBe(normal.hits);
    expect(easy.over).toBe(easy.hits);
    expect(normal.over).toBeLessThan(normal.hits);
  });

  it('takes a rival by name, by seat or as a character, and never fails for one it does not know', () => {
    const { pick, line, LIST } = window.SH_PONG_RIVALS;
    expect(pick('Turbo')).toBe(pick('bot_4'));
    expect(pick(LIST[2])).toBe(LIST[2]);
    expect([pick(), pick('Somebody'), pick('bot_6')].map(r => r.name)).toEqual(['Nova-7', 'Nova-7', 'Nova-7']);
    for (const r of LIST) for (const when of ['hello', 'point', 'lost', 'rally', 'win', 'loss']) expect(line(r, when)).toMatch(/^.{3,26}$/);
    expect(createMatch({ bots: [false, true], level: 'nonsense', rivals: [null, 'Echo'] }).ends[1].rival.name).toBe('Echo');
  });

  it('keeps a left-hander\'s racket on the left while it waits', () => {
    const m = createMatch({ bots: [false, false], random: seeded(3) });
    m.ends[0].hand.setLeft(true);
    for (let i = 0; i < 120; i++) m.step(1 / 60, [pose(true), pose(true)]);
    expect(m.ends[0].hand.blade[0]).toBeLessThan(-0.08);
    expect(m.ends[1].hand.blade[0]).toBeGreaterThan(0.08);
  });

  it('has the rival wait nearer the middle for a left-hander, on easy only', () => {
    const waits = (level, left) => {
      const m = createMatch({ bots: [false, true], level, random: seeded(3) });
      m.ends[0].hand.setLeft(left);
      let sum = 0;
      for (let i = 0; i < 600; i++) { m.step(1 / 60, [pose(true), pose(true)]); if (i >= 300) sum += m.ends[1].hand.reach() / 300; }
      return sum;
    };
    expect(waits('easy', true)).toBeLessThan(0.08);
    for (const [level, left] of [['easy', false], ['normal', true], ['hard', true]]) expect(waits(level, left)).toBeGreaterThan(0.15);
  });
});

describe('the practice', () => {
  /** Hits every ball with the next stroke of the list. Returns where the balls came and what was hit. */
  function warmUp(left, seconds = 40) {
    const p = createPractice(), pool = recorded(left), strokes = [strokesOf('fh', pool), strokesOf('bh', pool)], came = [], hits = [];
    p.hand.setLeft(left);
    let swung = false;
    for (let i = 0; i < seconds * 60; i++) {
      if (p.phase !== 'feed') swung = false;
      else if (!swung && p.ball.vz > 0 && p.ball.z > 1.45) { swung = true; came.push(p.ball.x); p.stroke(strokes[came.length % 2][came.length]); }
      hits.push(...of(p.step(1 / 60, pose(true)), 'hit'));
    }
    return { came, hits };
  }

  it.each([[false, 1], [true, -1]])('gives balls to the forehand and the backhand in turns, left hand: %s', (left, out) => {
    const { came, hits } = warmUp(left);
    expect(came.length).toBeGreaterThan(6);
    came.forEach((x, k) => expect(x * out * (k % 2 ? -1 : 1)).toBeGreaterThan(0.2));
    expect(hits).toHaveLength(came.length);
    expect(new Set(hits.map(e => e.wing))).toEqual(new Set(['fh', 'bh']));
  });

  it('sends balls over the net to a phone held as in reading, and lets one jump on a flat phone', () => {
    const { fromAngles } = window.SH_PONG_RACKET, phase = beta => {
      const p = createPractice();
      for (let i = 0; i < 60; i++) p.step(1 / 60, { ...pose(true), q: fromAngles(0, beta, 0) });
      return p.phase;
    };
    expect(phase(37)).toBe('feed');
    expect(phase(10)).toBe('jump');
  });
});
