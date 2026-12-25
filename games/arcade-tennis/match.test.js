import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';

const window = {}, at = p => new URL(p, import.meta.url);
const load = p => new Function('window', readFileSync(at(p), 'utf8'))(window);
for (const f of ['1-racket', '2-ball', '3-match', 'rivals']) load(`./client/lib/${f}.js`);
const { createMatch } = window.SH_TENNIS_MATCH, { COURT } = window.SH_TENNIS_BALL, { LIST, pick, line } = window.SH_TENNIS_RIVALS;
const { createRacket } = window.SH_TENNIS_RACKET, NAMES = LIST.map(r => r.name);

/**
 * The owner's recorded strokes, read by the racket: { v, q, side, speed, kind, delay }. delay is how
 * long after the hardest turning the stroke came out, so a test can let that moment meet the ball.
 */
function recorded(name, left = false) {
  const tape = JSON.parse(readFileSync(at(`../../tests/frontend/fixtures/ping-pong-strokes/${name}.json`), 'utf8'));
  const flip = (a, b, g) => (left ? { alpha: (360 - a) % 360, beta: b, gamma: -g } : { alpha: a, beta: b, gamma: g }), m = left ? -1 : 1, out = [];
  for (const takes of Map.groupBy(tape.takes, t => t.set).values()) {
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
        if (rate > most && Math.abs(ms - t.beat) < 620) { most = rate; peak = now; }
        r.move({ acceleration: { x: e[0] * m, y: e[1], z: e[2] }, accelerationIncludingGravity: { x: e[3] * m, y: e[4], z: e[5] }, rotationRate: { alpha: e[6], beta: e[7] * m, gamma: e[8] * m } }, now);
      }
      const st = t.kind !== 'none' && got.find(g => Math.abs(g.now - peak) < 0.12);
      if (st) out.push({ ...st, kind: t.kind, delay: st.now - peak });
    }
  }
  return out;
}
const REAL = { hard: recorded('right-android'), soft: recorded('right-android-soft') };
const drives = list => list.filter(s => (s.side === 'fh' && s.kind.startsWith('fh')) || (s.side === 'bh' && s.kind.startsWith('bh')));

function seeded(seed) {
  let s = seed;
  return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const LIVE = [{ live: true, away: false }, { live: true, away: false }];
const STROKE = { v: [-4, 1, -9], q: [0, 0.97, 0, 0.24], speed: 9.9, side: 'fh' };

/** Plays until `until(match, events)` or `seconds` have passed. act(match) may swing. */
function run(match, seconds, { act = () => {}, poses = LIVE, until = () => false } = {}) {
  const seen = [];
  for (let i = 0; i < seconds * 60; i++) {
    act(match);
    const events = match.step(1 / 60, poses);
    seen.push(...events);
    if (until(match, events)) break;
  }
  return seen;
}
const of = (seen, type) => seen.filter(e => e.type === type), over = (_, ev) => ev.some(e => e.type === 'point');
function served(server = 0, options = {}, more = {}) {
  const m = createMatch({ random: seeded(5), ...options });
  m.serve(server, more);
  run(m, 1);
  m.lift(server);
  run(m, 0.78);
  m.stroke(server, STROKE);
  return m;
}
/** End 1 answers the serve with this stroke, its hardest turning `off` seconds from the best moment. */
function answer(st, off, options, more) {
  const m = served(0, options, more);
  let swung = false;
  const seen = run(m, 6, { until: over, act: () => { const g = m.meeting(); if (!swung && g && m.clock >= g.at + off + (st.delay || 0)) { swung = true; m.stroke(1, st); } } });
  return { seen, hit: of(seen, 'hit').find(e => e.by === 1), point: of(seen, 'point')[0], miss: of(seen, 'miss')[0], lands: of(seen, 'bounce').find(e => e.end === 0 && e.n === 1 && e.live) };
}

describe('the serve', () => {
  it('goes over the net into the box across, from both ends and both sides', () => {
    for (const server of [0, 1]) for (const side of ['right', 'left']) {
      const seen = run(served(server, {}, { side }), 1.5), hit = of(seen, 'hit')[0], down = of(seen, 'bounce')[0];
      expect(hit).toMatchObject({ by: server, kind: 'serve', serve: true, side });       // seen, though it came between two steps
      expect(down).toMatchObject({ in: true, serve: true, end: 1 - server });
      expect(down.x * (server ? -1 : 1) * (side === 'right' ? -1 : 1)).toBeGreaterThan(0);
      expect(Math.abs(down.z)).toBeLessThan(COURT.service);
    }
  });

  it('can be hit from 0.3 to 1.1 s after the toss, cleanest about 0.8 s after it', () => {
    const clean = [0.3, 0.5, 0.8, 1.1].map(wait => {
      const m = createMatch({ random: seeded(5) });
      m.serve(0);
      run(m, 1);
      m.lift(0);
      expect(m.phase).toBe('toss');
      run(m, wait);
      expect(m.ball.y).toBeGreaterThan(1.9);
      m.stroke(0, STROKE);
      return of(run(m, 0.1), 'hit')[0].clean;
    });
    expect(Math.max(...clean)).toBe(clean[2]);
    expect(clean[2]).toBeGreaterThan(0.9);
  });

  it('can be hit with just a clear swing, slower, but not with a twitch; after a toss a soft one is enough', () => {
    const m = createMatch({ random: seeded(5) });
    m.serve(0);
    run(m, 1);
    m.stroke(0, { ...STROKE, speed: 3 });
    expect(m.phase).toBe('serve');
    m.stroke(0, STROKE);
    expect(m.phase).toBe('rally');
    expect(of(run(m, 0.1), 'hit')[0].speed).toBeLessThan(of(run(served(), 0.1), 'hit')[0].speed - 10);
    const n = createMatch({ random: seeded(5) });
    n.serve(0);
    run(n, 1);
    n.lift(0);
    run(n, 0.7);
    n.stroke(0, { ...STROKE, speed: 2 });
    expect(n.phase).toBe('toss');
    n.stroke(0, { ...STROKE, speed: 2.6 });
    expect(n.phase).toBe('rally');
  });

  it('works with every real stroke, and nearly always goes in when the toss is hit in time', () => {
    let good = 0, all = 0;
    for (const st of [...REAL.hard, ...REAL.soft]) for (const wait of [0.6, 0.78, 0.95]) for (const side of ['right', 'left']) {
      const m = createMatch({ random: seeded(5) });
      m.serve(0, { side });
      run(m, 1);
      m.lift(0);
      run(m, wait);
      m.stroke(0, st);
      const seen = run(m, 1.5);
      expect(of(seen, 'hit')[0]).toMatchObject({ by: 0, serve: true, wing: st.side });
      all += 1;
      good += of(seen, 'fault').length ? 0 : 1;
    }
    expect(good / all).toBeGreaterThan(0.95);
  });

  it('takes the owner\u2019s whole recorded serves for what they are, not the racket going back before them', () => {
    for (const [name, least] of [['right-android', 0.6], ['right-android-soft', 0.3]]) {
      const tape = JSON.parse(readFileSync(at(`../../tests/frontend/fixtures/ping-pong-strokes/${name}.json`), 'utf8')), powers = [];
      for (const takes of Map.groupBy(tape.takes, t => t.set).values()) {
        const r = createRacket({}), from = takes[0].rows[0][1] / 1000 - 1;
        for (let i = 0; i < 20; i++) r.orient(tape.aim, from + i / 60);
        r.aim();
        for (const t of takes) {
          const rate = row => (row[0] === 'm' && Math.abs(row[1] - t.beat) < 620 ? Math.hypot(row[8], row[9], row[10]) : 0);
          const peak = t.rows.reduce((a, b) => (rate(b) > rate(a) ? b : a))[1] / 1000, m = createMatch({ random: seeded(5) }), hits = [];
          m.serve(0);
          run(m, 1);
          let clock = null;
          for (const [type, ms, ...e] of t.rows) {
            const now = ms / 1000;
            if (now >= peak - 0.8) {
              if (clock === null) { clock = now; m.lift(0); }
              for (; clock < now; clock += 1 / 120) hits.push(...of(m.step(1 / 120, LIVE), 'hit'));
            }
            if (type === 'o') { const st = r.orient({ alpha: e[0], beta: e[1], gamma: e[2] }, now); if (st && clock !== null && t.kind === 'serve') m.stroke(0, st); continue; }
            r.move({ acceleration: { x: e[0], y: e[1], z: e[2] }, accelerationIncludingGravity: { x: e[3], y: e[4], z: e[5] }, rotationRate: { alpha: e[6], beta: e[7], gamma: e[8] } }, now);
          }
          if (t.kind !== 'serve') continue;
          expect(hits[0]).toMatchObject({ by: 0, serve: true, wing: 'fh' });
          powers.push(hits[0].power);
        }
      }
      expect(powers).toHaveLength(6);
      expect(Math.min(...powers)).toBeGreaterThan(least);
      if (name === 'right-android') expect(powers[3]).toBeGreaterThan(0.8);      // the one with a soft backhand before it
    }
  });

  it('with a soft backhand still works, a moment later', () => {
    for (const tossed of [true, false]) {
      const m = createMatch({ random: seeded(5) });
      m.serve(0);
      run(m, 1);
      if (tossed) { m.lift(0); run(m, 1.1); }
      m.stroke(0, { v: [2, 1, -4], q: [0, 0.24, 0, 0.97], speed: 4.6, side: 'bh' });
      expect(of(run(m, 0.05), 'hit')).toHaveLength(0);
      const seen = run(m, 1.4);
      expect(of(seen, 'hit')[0]).toMatchObject({ serve: true, wing: 'bh' });
      expect(of(seen, 'dropped')).toHaveLength(0);
    }
  });

  it('waits for the ball to be up when a soft swing comes right after the toss, and a real one takes its place', () => {
    for (const real of [true, false]) {
      const m = createMatch({ random: seeded(5) });
      m.serve(0);
      run(m, 1);
      m.lift(0);
      run(m, 0.15);
      m.stroke(0, { ...STROKE, speed: 4.6 });
      expect(of(run(m, 0.6), 'hit')).toHaveLength(0);
      if (real) m.stroke(0, { ...STROKE, speed: 14 });
      const [hit] = of(run(m, 0.4), 'hit');
      if (real) expect(hit.power).toBeGreaterThan(0.8); else expect(hit.power).toBeLessThan(0.3);
    }
  });

  it('may fail when it is hit very hard and not in time, never when it is calm or the second one', () => {
    const faults = (speed, wait, second) => {
      let n = 0;
      for (let k = 0; k < 60; k++) {
        const m = createMatch({ random: seeded(k) });
        m.serve(0, { second });
        run(m, 1);
        m.lift(0);
        run(m, wait);
        m.stroke(0, { v: [-0.4 * speed, 0.1 * speed, -0.9 * speed], q: STROKE.q, speed, side: 'fh' });
        n += of(run(m, 1), 'fault').length;
      }
      return n / 60;
    };
    expect(faults(16, 0.5)).toBeGreaterThan(0.3);
    expect(faults(16, 0.5)).toBeLessThan(0.8);
    for (const quiet of [faults(16, 0.8), faults(9, 0.5), faults(16, 0.5, true)]) expect(quiet).toBe(0);
  });

  it('gives a missed toss back', () => {
    const m = createMatch({ random: seeded(5) });
    m.serve(0);
    run(m, 1);
    m.lift(0);
    expect(of(run(m, 2), 'dropped')).toHaveLength(1);
    expect(m.phase).toBe('serve');
  });

  it('after a fault there is a second one, and a second fault is a point', () => {
    const wild = m => { run(m, 1); m.lift(0); run(m, 1.33); m.stroke(0, { ...STROKE, speed: 18 }); return run(m, 5, { until: (_, ev) => ev.some(e => e.type === 'ready') }); };
    const m = createMatch({ random: seeded(5), bots: [false, true], level: 'hard' });
    m.serve(0);
    const first = wild(m);
    expect(of(first, 'fault')).toMatchObject([{ by: 0, second: false }]);
    expect(of(first, 'point')).toHaveLength(0);
    expect(of(first, 'ready')).toEqual([{ type: 'ready', second: true }]);
    // The computer's: with chance against it both are out.
    const bad = createMatch({ random: () => 0.001, bots: [true, false] });
    bad.serve(0, { second: true });
    const seen = run(bad, 8, { until: (_, ev) => ev.some(e => e.type === 'ready') });
    expect(of(seen, 'fault')).toMatchObject([{ by: 0, second: true }]);
    expect(of(seen, 'point')).toMatchObject([{ winner: 1, why: 'double' }]);
    expect(of(seen, 'ready')).toEqual([{ type: 'ready', second: false }]);
  });

  it('does not wait for ever: a toss is made for somebody who does not serve, and soon for a phone that is gone', () => {
    const m = createMatch({ random: seeded(5) }), hits = (_, ev) => ev.some(e => e.type === 'hit');
    m.serve(0);
    const seen = run(m, 40, { until: hits });
    expect([of(seen, 'toss').length, of(seen, 'dropped').length, of(seen, 'hit').length]).toEqual([2, 1, 1]);
    const n = createMatch({ random: seeded(5) });
    n.serve(0);
    expect(of(run(n, 5, { poses: [{ live: false, away: true }, LIVE[1]], until: hits }), 'hit')).toHaveLength(1);
  });

  it('waits while the only person is away, and goes on a moment after they are back', () => {
    const gone = [{ live: false, away: true }, LIVE[1]];
    for (const server of [0, 1]) {
      const m = createMatch({ random: seeded(5), bots: [false, true] });
      m.serve(server);
      expect(run(m, 60, { poses: gone })).toEqual([]);
      expect(m.phase).toBe('serve');
      if (server) { expect(of(run(m, 1.4), 'toss')).toHaveLength(0); expect(of(run(m, 3), 'hit').length).toBeGreaterThan(0); } else {
        run(m, 1);
        m.stroke(0, STROKE);
        expect(m.phase).toBe('rally');
      }
    }
    // Gone with the ball in the air: it comes down again and waits.
    const m = createMatch({ random: seeded(5), bots: [false, true] });
    m.serve(0);
    run(m, 1);
    m.lift(0);
    expect(of(run(m, 20, { poses: gone }), 'hit')).toHaveLength(0);
    // Two people: the other one waits three seconds, not longer.
    const two = createMatch({ random: seeded(5) }), away = { poses: [LIVE[0], gone[0]] };
    two.serve(0);
    run(two, 1.5, away);
    two.stroke(0, STROKE);
    expect(two.phase).toBe('serve');
    run(two, 1.6, away);
    two.stroke(0, STROKE);
    expect(two.phase).toBe('rally');
  });

  it('walks to its place after a warm-up instead of jumping there', () => {
    const m = createMatch({ random: seeded(5), bots: [false, true] });
    run(m, 5);
    Object.assign(m.ends[0], { x: -0.4, z: 12.5 });
    run(m, 0.5);
    m.serve(0);
    let most = 0;
    for (let i = 0; i < 90; i++) { const was = m.ends.map(e => [e.x, e.z]); m.step(1 / 60, LIVE); m.ends.forEach((e, k) => { most = Math.max(most, Math.hypot(e.x - was[k][0], e.z - was[k][1])); }); }
    expect(most).toBeLessThan(0.08);
    expect(m.ends[0].x).toBeCloseTo(1.1, 1);
  });

  it('is an ace when nobody touches it', () => {
    const point = of(run(served(), 5), 'point');
    expect(point).toHaveLength(1);
    expect(point[0]).toMatchObject({ winner: 0, why: 'ace' });
  });
});

describe('a stroke', () => {
  it('meets the ball with every real stroke, and up to 0.05 s off it nearly always lands in', () => {
    let lands = 0, all = 0;
    for (const list of Object.values(REAL)) for (const st of drives(list)) for (const off of [-0.05, 0, 0.05]) for (const side of ['right', 'left']) {
      const a = answer(st, off, {}, { side });
      expect(a.hit).toMatchObject({ by: 1, wing: st.side });
      all += 1;
      lands += a.lands && a.lands.in ? 1 : 0;
    }
    expect(all).toBeGreaterThan(400);
    expect(lands / all).toBeGreaterThan(0.95);
  });

  it('far too early or clearly too late is a miss, and the point says so', () => {
    for (const [off, why] of [[-0.45, 'early'], [-0.3, 'early'], [0.32, 'late']]) {
      const a = answer(STROKE, off);
      expect(a.hit).toBeUndefined();
      expect(a.miss).toMatchObject({ by: 1, why });
      expect(a.point).toMatchObject({ winner: 0, why: 'missed' });
      expect(Math.sign(a.point.off)).toBe(Math.sign(off));
    }
    for (const off of [-0.12, 0, 0.12]) expect(answer(STROKE, off).hit).toBeTruthy();
  });

  it('right after the serve does not count as an answer', () => {
    const m = served();
    run(m, 0.1);
    m.stroke(1, STROKE);
    expect(of(run(m, 5, { until: over }), 'hit').filter(e => e.by === 1)).toHaveLength(0);
  });

  it('sent early goes across, sent late down the line', () => {
    const [early, just, late] = [-0.08, 0.02, 0.12].map(off => answer(STROKE, off).lands.x);
    // End 1's forehand: across is to its left, which is the right of the picture.
    expect(early).toBeGreaterThan(just + 0.3);
    expect(just).toBeGreaterThan(late + 0.3);
  });

  it('with the wrong side of the racket floats short and to the middle, and a swipe has no wrong side', () => {
    const BACK = { v: [4, 1, -9], q: [0, 0.24, 0, 0.97], speed: 9.9, side: 'bh' };
    for (const side of ['right', 'left']) {
      const [good, bad] = [STROKE, BACK].map(st => answer(st, 0, {}, { side })).sort((a, b) => a.hit.wrong - b.hit.wrong);
      expect([good.hit.wrong, bad.hit.wrong]).toEqual([false, true]);
      expect(bad.lands.in).toBe(true);
      expect(bad.hit.speed).toBeLessThan(good.hit.speed - 15);
      expect(Math.abs(bad.lands.x)).toBeLessThan(2.4);
    }
    expect(answer({ ...STROKE, side: undefined, swipe: true }, 0).hit.wrong).toBe(false);
  });

  it('after an early swipe a good one still hits, but not one right after it', () => {
    const swipes = (...offs) => {
      const m = served(), left = [...offs], st = { ...STROKE, side: 'fh', swipe: true };
      return of(run(m, 6, { until: over, act: () => { const g = m.meeting(); if (g && left.length && m.clock >= g.at + left[0]) { left.shift(); m.stroke(1, st); } } }), 'hit').filter(e => e.by === 1).length;
    };
    expect(swipes(-0.45, 0)).toBe(1);
    expect(swipes(-0.3, -0.05)).toBe(0);
  });

  it('learns how late a player always is, and forgives more when swings come round by the server', () => {
    const clean = (late, relayed) => {
      const m = createMatch({ bots: [false, true], random: seeded(21), level: 'easy' }), seen = [];
      m.stroke(0, { ...STROKE, relayed });             // an earlier swing told which way they come
      let done = null;
      const act = () => { const g = m.phase === 'rally' && m.meeting(); if (g && g.end === 0 && g.at !== done && m.clock >= g.at + late) { done = g.at; m.stroke(0, { ...STROKE, relayed }); } };
      for (let k = 0; k < 12; k++) { m.serve(1); seen.push(...run(m, 60, { act, until: (_, ev) => ev.some(e => e.type === 'ready') })); }
      const mine = of(seen, 'hit').filter(e => e.by === 0).slice(8);
      return mine.reduce((a, e) => a + e.clean, 0) / mine.length;
    };
    expect(clean(0.04, false)).toBeGreaterThan(0.8);
    expect(clean(0.13, true)).toBeGreaterThan(0.7);
    expect(clean(0.13, true)).toBeGreaterThan(clean(0.13, false) + 0.1);
  });
});

/** A person with the owner's strokes, `sd` seconds off (normal scatter), against one rival, first to `need` games. */
function meets(name, { level = 'normal', seed = 1, sd = 0.065, pool = 'hard', still = false, fps = 60, need = 2, left = false, place, side: rule = need => need } = {}) {
  const swing = seeded(seed), m = createMatch({ bots: [false, true], random: seeded(seed * 31 + 5), level, rivals: [null, name], place });
  const seen = { score: [0, 0], games: [0, 0], open: 0, balls: 0, fastest: 0, jump: 0, gap: 0, hits: 0, volleys: 0, kinds: {}, serves: [], slips: 0, why: {}, minutes: 0 }, list = REAL[pool];
  const any = f => { const l = list.filter(f); return l[Math.floor(swing() * l.length)]; }, gauss = () => Math.sqrt(-2 * Math.log(1 - swing())) * Math.cos(2 * Math.PI * swing());
  let points = [0, 0], server = 0, second = false, next = null, forMeet = null, lift = 0, hit = 0;
  m.setLeft(0, left);
  const serve = () => {
    m.serve(server, { second, side: (points[0] + points[1]) % 2 ? 'left' : 'right', leads: [points[0] - points[1], points[1] - points[0]] });
    lift = hit = server || still ? 0 : m.clock + 1.3;
    if (hit) hit += 0.78 + gauss() * sd;
  };
  serve();
  for (let i = 0; i < fps * 60 * 20; i++) {
    if (lift && m.clock >= lift) { lift = 0; m.lift(0); }
    if (hit && m.clock >= hit) { hit = 0; m.stroke(0, any(s => s.kind === 'serve')); }
    const g = m.phase === 'rally' && m.meeting();
    if (g && g.end === 0 && g.at !== forMeet) {
      forMeet = g.at;
      const side = m.ends[0].side, use = rule(side), st = g.y > 1.9 ? any(s => s.kind === 'smash') : any(s => s.side === use && s.kind.startsWith(use));
      seen.balls += 1; seen.open += side === 'fh';
      if (!still) next = { st, at: g.at + st.delay + gauss() * sd };
    }
    if (next && m.clock >= next.at) { m.stroke(0, next.st); next = null; }
    const was = m.ends.map(e => [e.x, e.z]), events = m.step(1 / fps, LIVE);
    m.ends.forEach((e, k) => { seen.fastest = Math.max(seen.fastest, Math.hypot(e.x - was[k][0], e.z - was[k][1]) * fps); });
    for (const e of events) {
      if (e.type === 'hit' && e.by === 1) {
        if (e.serve) seen.serves.push(e.speed);
        else { seen.hits += 1; seen.volleys += e.volley ? 1 : 0; seen.kinds[e.kind] = (seen.kinds[e.kind] || 0) + 1; seen.gap = Math.max(seen.gap, Math.hypot(m.ball.x - m.ends[1].x, m.ball.z - m.ends[1].z)); }
      }
      if (e.type === 'point') {
        const w = e.winner;
        seen.score[w] += 1; points[w] += 1; seen.slips += e.slip ? 1 : 0; seen.why[(w ? 'person ' : 'rival ') + e.why] = (seen.why[(w ? 'person ' : 'rival ') + e.why] || 0) + 1;
        if (points[w] >= 4 && points[w] - points[1 - w] >= 2) { seen.games[w] += 1; points = [0, 0]; server = 1 - server; }
      }
      if (e.type === 'ready') {
        next = null;
        if (Math.max(...seen.games) >= need) return Object.assign(seen, { minutes: m.clock / 60 });
        second = e.second;
        serve();
      }
    }
  }
  return null;
}
const add = (list, f) => list.reduce((a, g) => a + f(g), 0);

describe('a match', () => {
  it('is easier on easy and harder on hard, with hard and with soft strokes, mostly forehands, and takes some minutes', () => {
    const range = { easy: [0.58, 0.72], normal: [0.45, 0.59], hard: [0.32, 0.46] };
    for (const [level, [least, most]] of Object.entries(range)) {
      const all = [];
      for (const pool of ['hard', 'soft']) for (const name of NAMES) for (let s = 1; s <= 6; s++) all.push(meets(name, { level, pool, seed: s * 7919, sd: [0.09, 0.04, 0.055, 0.075][s % 4] }));
      expect(all).not.toContain(null);                      // they all ended
      const share = add(all, g => g.score[0]) / add(all, g => g.score[0] + g.score[1]), minutes = all.map(g => g.minutes).sort((a, b) => a - b);
      expect(share, level).toBeGreaterThan(least);
      expect(share, level).toBeLessThan(most);
      expect(minutes[30]).toBeGreaterThan(2.4);
      expect(minutes[30]).toBeLessThan(5);
      expect(minutes[56]).toBeLessThan(9);
      const open = add(all, g => g.open) / add(all, g => g.balls);
      expect(open).toBeGreaterThan(0.64);
      expect(open).toBeLessThan(0.76);
    }
  }, 40000);

  it('is not won by somebody who only holds the phone', () => {
    for (const level of ['easy', 'normal']) for (const name of NAMES) for (let s = 1; s <= 5; s++) {
      const g = meets(name, { level, still: true, seed: s * 97 });
      expect(g.games[1]).toBe(2);
      expect(g.score[0]).toBeLessThan(g.score[1] / 2);
    }
  }, 20000);

  it('rewards good timing and punishes bad timing', () => {
    const share = sd => { const all = NAMES.flatMap(name => [1, 2, 3, 4].map(s => meets(name, { sd, seed: s * 131 }))); return add(all, g => g.score[0]) / add(all, g => g.score[0] + g.score[1]); };
    expect(share(0.03)).toBeGreaterThan(share(0.12) + 0.2);
  }, 20000);

  it('is much harder with the wrong side of the phone, and a little with always the same one', () => {
    const share = side => { const all = NAMES.flatMap(name => ['hard', 'soft'].flatMap(pool => [1, 2, 3, 4, 5, 6].map(s => meets(name, { side, pool, seed: s * 533 })))); return add(all, g => g.score[0]) / add(all, g => g.score[0] + g.score[1]); };
    const right = share(), wrong = share(s => (s === 'fh' ? 'bh' : 'fh'));
    expect(wrong).toBeLessThan(right - 0.1);
    expect(wrong).toBeGreaterThan(0.2);
    expect(share(() => 'fh')).toBeLessThan(right);
  }, 30000);

  it('has rivals that run, never jump from place to place, strike the ball at the racket, and play each in their own way', () => {
    const how = {};
    for (const name of NAMES) {
      const all = [1, 2, 3, 4, 5, 6].map(s => meets(name, { seed: s * 104729 })), hits = add(all, g => g.hits), kind = k => add(all, g => g.kinds[k] || 0) / hits;
      for (const g of all) { expect(g.fastest).toBeLessThan(7); expect(g.gap).toBeLessThan(2.7); }
      expect(add(all, g => g.slips)).toBeGreaterThan(8);         // it gives points away, and one can see why
      how[name] = { top: kind('topspin'), slice: kind('slice') + kind('drop'), volley: add(all, g => g.volleys) / hits, serve: Math.max(...all.flatMap(g => g.serves)) };
    }
    expect(how.Turbo.serve).toBeGreaterThan(how['Prof. Byte'].serve + 40);
    expect(how['Prof. Byte'].top).toBeGreaterThan(how.Turbo.top + 0.2);
    expect(how.Glitch.slice).toBeGreaterThan(how['Nova-7'].slice + 0.1);
    expect(how.Echo.volley).toBeGreaterThan(how['Nova-7'].volley + 0.05);
  }, 20000);

  it('is the same again with the same strokes and the same chance', () => {
    expect(meets('Echo', { seed: 11 })).toEqual(meets('Echo', { seed: 11 }));
  });

  it('is about the same on a slow TV and on every court', () => {
    const share = o => { const all = NAMES.flatMap(name => [1, 2, 3, 4, 5, 6].map(s => meets(name, { ...o, seed: s * 211 }))); return add(all, g => g.score[0]) / add(all, g => g.score[0] + g.score[1]); };
    const usual = share({});
    for (const o of [{ fps: 30 }, { place: 'seaside' }, { place: 'city' }]) expect(Math.abs(share(o) - usual)).toBeLessThan(0.14);
  }, 30000);

  it('gives a left-hander their balls to the other side', () => {
    const all = NAMES.flatMap(name => [1, 2, 3].map(s => meets(name, { left: true, seed: s * 17 })));
    const open = add(all, g => g.open) / add(all, g => g.balls);
    expect(open).toBeGreaterThan(0.62);
  }, 20000);

  it('between two rivals never stalls', () => {
    const m = createMatch({ bots: [true, true], random: seeded(3), rivals: ['Echo', 'Prof. Byte'] });
    let points = 0;
    m.serve(0);
    run(m, 1500, { until: (_, ev) => { for (const e of ev) { if (e.type === 'point') points += 1; if (e.type === 'ready') m.serve(points % 2, { second: e.second, side: points % 2 ? 'left' : 'right' }); } return points >= 40; } });
    expect(points).toBe(40);
  });

  it('takes a rival by name, by seat or as a character, and never fails for one it does not know', () => {
    expect(pick('Turbo')).toBe(pick('bot_4'));
    expect(pick(LIST[2])).toBe(LIST[2]);
    expect([pick(), pick('Somebody'), pick('bot_6')].map(r => r.name)).toEqual(['Nova-7', 'Nova-7', 'Nova-7']);
    for (const r of LIST) for (const when of ['hello', 'point', 'lost', 'rally', 'win', 'loss']) expect(line(r, when)).toMatch(/^.{3,26}$/);
    expect(createMatch({ bots: [false, true], level: 'nonsense', rivals: [null, 'Echo'] }).ends[1].rival.name).toBe('Echo');
  });
});

describe('which swing says why', () => {
  it('goes by the empty swing that came nearest to the ball, not by the way back after it', () => {
    const m = served(), at = [-0.5, 0.45];
    const seen = run(m, 6, { until: over, act: () => { const g = m.meeting(); if (g && at.length && m.clock >= g.at + at[0]) { at.shift(); m.stroke(1, STROKE); } } });
    const misses = of(seen, 'miss').map(e => e.off), [point] = of(seen, 'point');
    expect(misses.length).toBeGreaterThan(0);
    expect(Math.abs(point.off)).toBeCloseTo(Math.min(...misses.map(Math.abs)), 5);
  });
  it('forgets an empty swing once the ball was hit after all', () => {
    const m = served(), at = [-0.8, 0];
    let hit = false;
    run(m, 6, { until: () => hit, act: () => { const g = m.meeting(); if (g && at.length && m.clock >= g.at + at[0]) { at.shift(); m.stroke(1, STROKE); } hit = m.rally === 2; } });
    expect(hit).toBe(true);
    expect(m.ends[1].missed).toBe(null);
  });
});
