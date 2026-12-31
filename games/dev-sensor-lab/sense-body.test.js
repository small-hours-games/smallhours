import { describe, expect, it, vi } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';

const ROOT = new URL('../../', import.meta.url);
const load = f => { const m = { exports: {} }; new Function('module', 'SH', readFileSync(new URL(f, ROOT), 'utf8'))(m, undefined); return m.exports; };
const json = f => JSON.parse(readFileSync(new URL('tests/frontend/fixtures/' + f, ROOT), 'utf8'));
const makeBody = load('public/js/sense/body.js'), lab = load('games/dev-sensor-lab/client/lib/test-03-body.js'), C = load('games/dev-sensor-lab/client/lib/controls.js');
const { upOf, heightOf, poseOf } = makeBody.parts;

const motion = (t, g, w) => ({ timeStamp: t, accelerationIncludingGravity: { x: g[0], y: g[1], z: g[2] }, rotationRate: w && { alpha: w[0], beta: w[1], gamma: w[2] } });
function listener(opts = {}) {
  const found = [], body = makeBody({ on: (what, info) => found.push({ what, ...info }) });
  return { body, found, of: what => found.filter(f => f.what === what), ...opts };
}

// ---- Made-up movements. They show that the sums are right, not that a real body moves like this. ----
let seed = 7;
const noise = () => { seed = (seed * 16807) % 2147483647; return seed / 1073741823.5 - 1; };
/** Plays [seconds, { a: push up m/s2, yaw, pitch: degrees a second, hand: false on a table }] functions of time, as a phone at 60 readings a second. */
function act(parts, { beta = 85, angles = true, gyro = true, sign = 1, hz = 60, shakes = 0.25 } = {}) {
  const l = listener({ rows: [] });
  let t = 1000, alpha = 0;
  for (const [s, move = () => ({})] of parts) {
    for (let i = 0; i < Math.round(s * hz); i++, t += 1000 / hz) {
      const { a = 0, yaw = 0, pitch = 0, hand = true } = move(i / hz);
      alpha += yaw / hz; beta += pitch / hz;
      const up = upOf({ beta, gamma: 0 }), shake = hand ? shakes : 0.02, spin = hand ? 4 : 0.2;
      const tenth = v => Math.round(v * 10) / 10;                         // Chrome gives tenths
      const g = up.map(u => sign * tenth(u * (9.81 + a) + shake * noise())), w = gyro ? up.map((u, k) => tenth(u * yaw + (k === 0 ? pitch : 0) + spin * noise())) : null;
      l.rows.push(['m', t - 1000, null, null, null, ...g, ...(w || [null, null, null])]);
      l.body.move(motion(t, g, w));
      if (angles) l.body.orient({ timeStamp: t, alpha, beta, gamma: 0 });
    }
  }
  return l;
}
const still = [1.5];
const walk = (n, hz = 1.9) => [n / hz, t => ({ a: 3 * Math.sin(2 * Math.PI * hz * t) })];
// Down, push, 0.45 s in the air, a hard landing.
const JUMP = [[0.25, () => ({ a: -5 })], [0.25, () => ({ a: 13.8 })], [0.45, () => ({ a: -9.5 })], [0.07, () => ({ a: 22 })], [0.12, () => ({ a: 5.5 })], [0.9]];
const squat = (depth = 0.35, s = 1.4) => [s, t => ({ a: -depth / 2 * (2 * Math.PI / s) ** 2 * Math.cos(2 * Math.PI * t / s) })];
const round = (deg, s) => [s, t => ({ yaw: deg / s * (1 - Math.cos(2 * Math.PI * t / s)) })];

describe('the body, with made-up movements', () => {
  it('counts steps and their tempo, and not two or three wobbles', () => {
    const l = act([still, walk(12), [1.5]]);
    expect(Math.abs(l.body.state().steps - 12)).toBeLessThanOrEqual(1);
    expect(l.of('step')[3].tempo).toBeGreaterThan(105);
    expect(l.of('step')[3].tempo).toBeLessThan(125);
    expect(l.found.every(f => f.what === 'step' || f.what === 'pocket')).toBe(true);
    expect(act([still, walk(3), [1.5]]).of('step')).toHaveLength(0);
  });

  it('sees a jump while it is in the air, and its time and height at the landing', () => {
    const l = act([still, ...JUMP, ...JUMP, ...JUMP]);
    expect(l.of('jump')).toHaveLength(3);
    for (const j of l.of('jump')) { expect(j.t - j.from).toBeGreaterThanOrEqual(150); expect(j.t - j.from).toBeLessThan(190); }
    for (const j of l.of('land')) { expect(Math.abs(j.air - 450)).toBeLessThan(40); expect(Math.abs(j.height - heightOf(450))).toBeLessThan(0.05); }
    expect(l.of('squat')).toHaveLength(0);
    expect(l.of('step')).toHaveLength(0);
  });

  it('counts squats, with a rough depth', () => {
    const l = act([still, squat(), [0.8], squat(), [0.8], squat(0.25, 1.1), [0.8]]);
    expect(l.of('squat')).toHaveLength(3);
    expect(l.of('squat')[0].depth).toBeGreaterThan(0.2);
    expect(l.of('squat')[0].depth).toBeLessThan(0.42);
    expect(l.of('jump')).toHaveLength(0);
  });

  it('takes no jump for a squat as well, whatever the drift was', () => {
    // The dip before a jump looks like a squat that has just come up, until the feet have been off the floor for a while.
    let jumps = 0, squats = 0;
    for (const hz of [60, 47, 31]) for (const dip of [3, 4, 5]) for (const shakes of [0.25, 0.5]) for (const s of [0.25, 0.33, 0.4]) {
      const l = act([still, ...[1, 2, 3].flatMap(() => [[s, () => ({ a: -dip })], [s, () => ({ a: dip + 5 })], ...JUMP.slice(2)])], { hz, shakes });
      jumps += l.of('jump').length; squats += l.of('squat').length;
    }
    expect(jumps).toBeGreaterThan(100);
    expect(squats).toBe(0);
  });

  it('says when the knees began to bend, also when the height had drifted before', () => {
    // Twice the shake of the owner's phone, so that drift opens squats early. Each may be told up to 0.4 s late, never early.
    let seen = 0;
    for (let n = 0; n < 20; n++) {
      const l = act([[3.6], squat(), [0.8], squat(), [0.8]], { shakes: 0.5 });
      for (const f of l.of('squat')) {
        const off = Math.min(...[4600, 6800].map(b => f.from - b).filter(d => d > -1100).map(Math.abs));
        expect(off).toBeLessThan(400);
        expect(f.t - f.from).toBeCloseTo(f.ms, -1);
        seen += 1;
      }
    }
    expect(seen).toBeGreaterThan(30);
  });

  it('counts whole turns from the gyro, both ways, also with the phone lying flat in the hand', () => {
    const l = act([still, round(720, 4), [1]]);
    expect(l.of('turn').map(f => f.way)).toEqual([1, 1]);
    expect(Math.abs(l.body.state().heading - 720)).toBeLessThan(15);
    expect(act([still, round(-360, 2), [1]], { beta: 30 }).of('turn').map(f => f.way)).toEqual([-1]);
    expect(act([still, round(120, 1), round(-120, 1), round(120, 1)]).of('turn')).toHaveLength(0);
    expect(act([still, round(720, 4)], { gyro: false }).body.state()).toMatchObject({ turns: 0, gyro: false });
  });

  it('knows a phone on a table, which side is up, and when it is taken', () => {
    const down = [1, () => ({ pitch: -85 })], lies = [2, () => ({ hand: false })], over = [1, () => ({ pitch: 180 })];
    const l = act([still, down, lies, over, lies, [1, () => ({ pitch: -130 })]]);
    expect(l.found.filter(f => ['rest', 'pickup'].includes(f.what)).map(f => f.pose || f.what)).toEqual(['faceup', 'pickup', 'facedown', 'pickup']);
    expect(l.of('pickup').every(f => f.t - f.from < 200)).toBe(true);
    // In the hand it is never at rest, and a knock on the table takes nothing up.
    expect(act([[6]], { beta: 0 }).of('rest')).toHaveLength(0);
    const knock = act([lies, [0.03, () => ({ a: 6, hand: false })], lies], { beta: 0 });
    expect(knock.of('pickup')).toHaveLength(0);
  });

  it('turns the signs of an iPhone around', () => {
    const l = act([still, walk(12), [1.5], squat(), [0.8], ...JUMP], { sign: -1 });
    expect(Math.abs(l.body.state().steps - 12)).toBeLessThanOrEqual(1);
    expect(l.of('squat')).toHaveLength(1);
    expect(l.of('jump')).toHaveLength(1);
  });

  it('works without the angles: the gyro carries up along in a quick turn', () => {
    const lies = [2.5, () => ({ hand: false })];
    const tipped = act([still, [0.2, () => ({ pitch: 400 })]], { beta: 5, angles: false }).body.state().up;
    expect(tipped[1]).toBeGreaterThan(0.98);
    expect(act([still, ...JUMP], { angles: false }).of('jump')).toHaveLength(1);
    expect(act([lies], { beta: 180, angles: false }).body.state().rest).toBe('facedown');
  });

  it('takes no throw with a whirl for a jump', () => {
    const [down, push, air, ...rest] = JUMP;
    expect(act([still, down, push, [air[0], () => ({ a: -9.5, pitch: 700 })], ...rest]).of('jump')).toHaveLength(0);
  });

  it('says how still somebody stands', () => {
    const calm = act([[2]]).body.state(), sways = act([still, [1.5, t => ({ pitch: 40 * Math.sin(6 * t) })]]).body.state();
    expect(calm.wobble).toBeLessThan(6);
    expect(calm.steady).toBeGreaterThan(0.9);
    expect(sways.wobble).toBeGreaterThan(20);
    expect(sways.steady).toBeLessThan(0.5);
  });

  it('guesses a pocket when upright and untouched for a second', () => {
    const l = act([[2]]);
    expect(l.found.map(f => f.what)).toEqual(['pocket']);
    expect(l.found[0].t - l.found[0].from).toBeGreaterThanOrEqual(1000);
    l.body.touch();
    l.body.move(motion(3100, [0, 9.8, 0], [0, 0, 0]));
    expect(l.found.map(f => f.what)).toEqual(['pocket', 'out']);
    expect(l.body.state().pocket).toBe(false);
    expect(act([[3]], { beta: 40 }).of('pocket')).toHaveLength(0);
  });

  it('listens to the page by itself, and stops', () => {
    const page = new EventTarget(), l = listener();
    const event = (type, fields) => { const e = new Event(type); for (const [k, value] of Object.entries(fields)) Object.defineProperty(e, k, { value }); page.dispatchEvent(e); };
    const flat = t => { event('devicemotion', motion(t, [0, 0, 9.8], [0, 0, 0])); };
    vi.stubGlobal('window', page);
    try {
      l.body.listen();
      flat(1000);
      event('deviceorientation', { timeStamp: 1001, beta: 90, gamma: 0 });
      expect(l.body.state().up[1]).toBeCloseTo(1);                       // the angle was heard
      for (let t = 1016; t < 2500; t += 16) { event('devicemotion', motion(t, [0, 9.8, 0.01 * (t % 90)], [3, 3, 3])); event('deviceorientation', { timeStamp: t, beta: 90, gamma: 0 }); }
      expect(l.of('pocket')).toHaveLength(1);
      event('pointerdown', { timeStamp: 2496 });
      event('devicemotion', motion(2512, [0, 9.8, 0], [3, 3, 3]));
      expect(l.of('out')).toHaveLength(1);
      l.body.stop();
      const before = JSON.stringify(l.body.state());
      flat(2528); event('deviceorientation', { timeStamp: 2529, beta: 0, gamma: 0 }); flat(2544);
      expect(JSON.stringify(l.body.state())).toBe(before);
    } finally { vi.unstubAllGlobals(); }
  });

  it('takes readings that come in bunches, twice, with holes, or empty', () => {
    const l = listener();
    expect(l.body.move({ timeStamp: 1, accelerationIncludingGravity: null })).toBe(false);
    expect(l.body.move({ timeStamp: 1, accelerationIncludingGravity: { x: null } })).toBe(false);
    for (const t of [10, 10, 26, 26, 43, 5000, 5016]) l.body.move(motion(t, [0, 9.8, 0], [0, 0, 0]));
    expect(l.body.state().ready).toBe(true);
    expect(Object.values(l.body.state()).every(v => typeof v !== 'number' || Number.isFinite(v))).toBe(true);
    expect([poseOf([0, 0, 1]), poseOf([0, 0, -1]), poseOf([0, 1, 0])]).toEqual(['faceup', 'facedown', 'leaning']);
  });
});

describe('real recordings of other movements', () => {
  const play = rows => {
    const l = listener();
    for (const r of rows) {
      if (r[0] === 'o') l.body.orient({ timeStamp: r[1], alpha: r[2], beta: r[3], gamma: r[4] });
      else l.body.move(motion(r[1], r.slice(5, 8), r.slice(8, 11)));
    }
    return l.found.map(f => f.what).filter(w => !['pocket', 'out'].includes(w));      // the pocket is a guess, see the kit
  };

  it('24 seconds of racket swings on each of two phones give nothing', () => {
    for (const f of ['galaxy-s23', 'cheaper-samsung']) expect(play(json(`phone-checks/${f}.json`).rows)).toEqual([]);
  });

  it('286 takes of ping pong (12 minutes) give one false run of steps and nothing else', () => {
    // The limits for push, turning speed and air time were set on these takes, so this guards them; it is no proof.
    const all = readdirSync(new URL('tests/frontend/fixtures/ping-pong-strokes/', ROOT)).flatMap(f => json('ping-pong-strokes/' + f).takes.map(t => play(t.rows)));
    expect(all).toHaveLength(286);
    const wrong = all.filter(found => found.length);
    expect(wrong.length).toBeLessThanOrEqual(1);
    expect(wrong.flat().every(w => w === 'step')).toBe(true);
  });

  it('eleven tennis recordings, not used for any limit, give nothing', () => {
    // They hold the acceleration without gravity, so gravity is put back with the recorded angle.
    const dir = 'tennis-swings/', found = [];
    for (const f of readdirSync(new URL('tests/frontend/fixtures/' + dir, ROOT))) {
      const events = json(dir + f).events;
      let up = null;
      found.push(...play(events.flatMap(([t, kind, ...v]) => {
        if (kind === 'o') { up = upOf({ beta: v[1], gamma: v[2] }); return [['o', t, ...v]]; }
        return up && v[0] != null ? [['m', t, 0, 0, 0, ...up.map((u, i) => u * 9.81 + v[i]), ...v.slice(3)]] : [];
      })));
    }
    expect(found).toEqual([]);
  });
});

describe('the test in Sensor Lab', () => {
  const { planFor, score, matched, noise: shaking, drawing, counted } = lab.parts;
  const whole = { steps: 8, jumps: 3, squats: 3, turn: 352, faceup: true, facedown: true, pickup: true, pocket: false, falses: 0, air: 420 };

  it('moves for less than a minute, and for half of that in "Test my phone"', () => {
    const s = quick => planFor(quick).reduce((a, p) => a + p.s, 0);
    expect(s(false)).toBeLessThan(60);
    expect(s(true)).toBeLessThanOrEqual(30);
  });

  it('counts what was missed and what nobody did', () => {
    expect(matched([1100, 1200, 5100], [1000, 3000, 5000], 2000, -0.15)).toBe(2);
    const done = [{ id: 'still', from: 0, to: 3000, beeps: [] }, { id: 'steps', from: 3000, to: 9000, beeps: [] }, { id: 'jumps', from: 9000, to: 16000, beeps: [10000, 12000, 14000], every: 2000 }, { id: 'turn', from: 16000, to: 20000, beeps: [] }, { id: 'faceup', from: 20000, to: 24000, beeps: [] }];
    const at = (what, t, more) => ({ what, t: t + 160, from: t, ...more });
    const { result, wrong } = score(done, [at('squat', 1000), at('step', 5000, { add: 4 }), at('step', 5500, { add: 1 }), at('jump', 10300), at('land', 10700, { air: 400 }), at('jump', 11000), at('jump', 14300), at('rest', 22000, { pose: 'faceup' })], -371);
    expect(result).toEqual({ steps: 5, jumps: 2, turn: 371, faceup: true, falses: 2, air: 400, delay: 160 });
    expect(wrong).toEqual({ squat: 1, jump: 1 });
  });

  it('sees a pocket that was believed before its step began, and not one that ended', () => {
    const done = [{ id: 'pickup', from: 0, to: 2000, beeps: [] }, { id: 'pocket', from: 2000, to: 7000, beeps: [] }], at = (what, t) => ({ what, t, from: t });
    const pocket = found => score(done, found, 0).result.pocket;
    expect(pocket([at('pocket', 1990)])).toBe(true);
    expect(pocket([at('pocket', 3500), at('out', 6900)])).toBe(true);
    expect(pocket([at('pocket', 1500), at('out', 1900)])).toBe(false);
    expect(pocket([at('pocket', 1990), at('out', 2500)])).toBe(false);
    expect(pocket([])).toBe(false);
  });

  it('does not promise too much: no gyro is never good, a movement never found is no', () => {
    const quick = { steps: 8, jumps: 3, faceup: true, pickup: true, falses: 0 };
    expect(lab.verdict({ ...quick, gyro: true })).toBe('good');
    expect(lab.verdict({ ...quick, gyro: false })).toBe('usable');
    expect(lab.sum({ ...quick, gyro: false })).toContain('no gyro');
    for (const k of ['steps', 'jumps', 'squats']) expect(lab.verdict({ ...whole, [k]: 0 })).toBe('no');
    expect(lab.verdict({ ...whole, jumps: 2 })).toBe('usable');
  });

  // The whole plan, played by a pretend person who may leave things out, through the kit and the sums of the test.
  const hold = s => [s, () => ({})], lie = s => [s, () => ({ hand: false })], tip = (deg, s = 0.8) => [s, () => ({ pitch: deg / s })];
  const person = {
    still: [hold(3)],
    steps: [hold(1.2), [4.8, t => ({ a: 3 * Math.sin(2 * Math.PI * t / 0.6) })]],
    jumps: [hold(0.95), ...[0, 1, 2].flatMap(() => [...JUMP.slice(0, 5), hold(2.5 - 1.14)]), hold(0.25)],
    squats: [hold(1.2), ...[0, 1, 2].flatMap(() => [squat(), hold(1.6)])],
    turn: [hold(0.5), round(360, 3), hold(4.5)],
    faceup: [tip(-85), lie(4.2)], facedown: [tip(180), lie(4.2)], pickup: [tip(-130), hold(3.2)], pocket: [hold(6)],
  };
  const quickOnes = ['still', 'steps', 'jumps', 'faceup', 'pickup'];
  function perform(changes = {}, { deaf = false, only, ...how } = {}) {
    const plan = planFor(false).filter(p => !only || only.includes(p.id)), acts = { ...person, ...changes };
    const l = act(plan.flatMap(p => acts[p.id] || [hold(p.s)]), how);
    let from = 0;
    const done = plan.map(p => { const d = { id: p.id, from, to: from + p.s * 1000, beeps: [], every: p.beats?.[1] }; for (let i = 0; i < (p.beats?.[0] || 0); i++) d.beeps.push(from + p.beats[2] + i * d.every); from = d.to; return d; });
    const found = deaf ? [] : l.found.map(f => ({ ...f, t: f.t - 1000, from: f.from - 1000 }));
    const turn = done.find(d => d.id === 'turn'), way = f => l.of('turn').length * 360 && f;
    return score(done, found, turn ? (deaf ? 0 : way(360)) : 0, l.rows).result;
  }

  it('gives a person who does everything full marks', () => {
    const r = perform();
    expect(r).toMatchObject({ steps: 8, stepsof: 8, jumps: 3, jumpsof: 3, squats: 3, squatsof: 3, faceup: true, facedown: true, pickup: true, falses: 0 });
    expect(r.undone).toBeUndefined();
    expect(lab.verdict(r)).toBe('good');
  });

  it('never blames the phone for what nobody did', () => {
    const lazy = perform({ steps: null, jumps: null, squats: null, turn: null, faceup: null, facedown: null, pickup: null });
    expect(lazy.undone).toBe('steps jumps squats turn faceup facedown pickup');
    expect(lab.verdict(lazy)).toBe(null);
    expect(lab.sum(lazy)).toContain('Try again');
    for (const k of ['steps', 'jumps']) {
      const r = perform({ [k]: null });
      expect([r.undone, lab.verdict(r)]).toEqual([k, null]);
    }
    expect(lab.verdict(perform({ jumps: null }, { only: quickOnes }))).toBe(null);
    const upright = perform({ squats: null });                              // all the rest was right: enough to use, not to praise
    expect([upright.undone, lab.verdict(upright)]).toEqual(['squats', 'usable']);
    // Two jumps for three beeps: both were found, so the phone missed nothing.
    const two = perform({ jumps: [hold(0.95), ...[0, 1].flatMap(() => [...JUMP.slice(0, 5), hold(1.36)]), hold(2.75)] }, { only: quickOnes });
    expect(two).toMatchObject({ jumps: 2, jumpsof: 2 });
    expect(lab.verdict(two)).toBe('usable');
    expect(lab.sum(two)).toContain('2 of 3 jumps (2 done)');
  });

  it('knows a phone that was left lying, or laid on the wrong side', () => {
    expect(perform({ facedown: [lie(5)], pickup: [tip(50), hold(3.2)] }).undone).toBe('facedown');
    expect(perform({ faceup: [tip(95), lie(4.2)], facedown: [lie(5)] }).undone).toBe('faceup');
    expect(perform({ pickup: [lie(4)] }).undone).toBe('pickup');
  });

  it('does say no when a person did it and the kit found nothing', () => {
    const r = perform({}, { deaf: true });
    expect(r).toMatchObject({ steps: 0, stepsof: 8, jumps: 0, jumpsof: 3, squats: 0, squatsof: 3 });
    expect(r.undone || '').not.toMatch(/steps|jumps|squats|turn|faceup|facedown/);
    expect(lab.verdict(r)).toBe('no');
    expect(lab.verdict({ ...perform({ jumps: null }), falses: 3 })).toBe('no');
  });

  it('takes no late last step, and no feet that step in a turn, for something made up', () => {
    const done = [{ id: 'steps', from: 0, to: 6000, beeps: [] }, { id: 'jumps', from: 6000, to: 13000, beeps: [], every: 1900 }, { id: 'turn', from: 13000, to: 18000, beeps: [] }];
    const falses = (what, t) => score(done, [{ what, t: t + 90, from: t, add: 1 }], 360).result.falses;
    expect([falses('step', 6300), falses('step', 15000)]).toEqual([0, 0]);
    expect([falses('step', 9000), falses('squat', 6300), falses('squat', 15000)]).toEqual([1, 1, 1]);
  });

  it('puts no style on the box of the lab, which hands its attributes on to the next test, and can be stopped there', () => {
    const src = readFileSync(new URL('games/dev-sensor-lab/client/lib/test-03-body.js', ROOT), 'utf8');
    expect(src).not.toMatch(/cover\.style|cssText|setAttribute/);
    expect(src).toContain("lab.el('slTestNo').click()");
  });

  it('says good, usable or no, also without a sensor', () => {
    expect(lab.verdict(whole)).toBe('good');
    expect(lab.verdict({ ...whole, falses: 1 })).toBe('usable');
    expect(lab.verdict({ ...whole, jumps: 1, squats: 0 })).toBe('no');
    expect(lab.verdict({ steps: 7, jumps: 3, faceup: true, pickup: true, falses: 0 })).toBe('good');
    expect(lab.verdict({ error: 'no motion sensor' })).toBe('no');
    expect(lab.verdict(undefined)).toBe('no');
    C.labTest(lab);
    expect(C.sum('body', { ...whole, saved: true })).toBe('8 of 8 steps · 3 of 3 jumps (420 ms in the air) · 3 of 3 squats · turned 352° of 360 · table 3 of 3 · pocket not found · 0 false');
  });

  it('draws every step without the kit, and measures how much a hand shakes', () => {
    for (const p of planFor(false)) {
      const live = { kind: p.id, got: 1, want: p.beats ? p.beats[0] : 0, z: -0.3, head: 100, steady: 0.8, rest: '' };
      expect(drawing(live) + drawing({ ...live, air: true }) + drawing({ kind: p.id })).not.toMatch(/NaN|undefined/);
      expect(counted(live)).toBeTruthy();
    }
    expect(shaking([], 0, 10)).toBe(null);
    const rows = Array.from({ length: 10 }, (_, i) => ['m', i, 0, 0, 0, 0, 0, i % 2 ? 9.9 : 9.7, 3, 0, 4]);
    expect(shaking(rows, 0, 10)).toMatchObject({ readings: 10, spin: 5 });
    expect(shaking(rows, 0, 10).shake).toBeCloseTo(0.1);
  });
});
