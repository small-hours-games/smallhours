// The ruler is tried on real recordings of one Android phone (Galaxy S23), and on the same
// recordings changed to what other phones would have sent. Those changes are guesses, not measured phones.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const window = {};
new Function('window', readFileSync(new URL('../../public/js/phone-ruler.js', import.meta.url), 'utf8'))(window);
new Function('window', readFileSync(new URL('../../games/arcade-ping-pong/client/lib/1-racket.js', import.meta.url), 'utf8'))(window);
const { fromAngles, mul, about, turn } = window.SH_PONG_RACKET;
const recording = name => JSON.parse(readFileSync(new URL(`./fixtures/ping-pong-strokes/${name}.json`, import.meta.url))).takes.filter(t => t.kind !== 'none').slice(0, 14);

/** Room space back to the browser's three angles. */
function toAngles(q) {
  const lay = mul(about([1, 0, 0], Math.PI / 2), q), x = turn(lay, [1, 0, 0]), y = turn(lay, [0, 1, 0]), z = turn(lay, [0, 0, 1]), d = 180 / Math.PI;
  return { alpha: Math.atan2(-y[0], y[1]) * d, beta: Math.asin(Math.max(-1, Math.min(1, y[2]))) * d, gamma: Math.atan2(-x[2], z[2]) * d };
}
function mix(a, b, k) {
  const s = a.reduce((n, v, i) => n + v * b[i], 0) < 0 ? -1 : 1, q = a.map((v, i) => v + (b[i] * s - v) * k), n = Math.hypot(...q);
  return q.map(v => v / n);
}

/** smooth: ms the angle is smoothed over; top: limit of the gyro; every: ms between two readings; units: of the gyro; bunch: every so many ms the page is busy, and readings arrive together. */
function measure(name, { smooth = 0, top = 1e9, every = 0, ios = false, gyro = true, units = 1, bunch = 0 } = {}) {
  const ruler = window.SH.phoneRuler(), s = ios ? -1 : 1;
  let q = null, was = 0, at = 0, lastO = -1e9, lastM = -1e9;
  recording(name).forEach((take, n) => {
    for (const [kind, ms, ...v] of take.rows) {
      const t = n * 10000 + ms - take.rows[0][1];
      if (kind === 'o') {
        const now = fromAngles(...v);
        q = q && smooth && t - was < 500 ? mix(q, now, 1 - Math.exp(-(t - was) / smooth)) : now;
        was = t;
        if (t - lastO < every - 2) continue;
        lastO = t;
        const heard = bunch && t % bunch < 60 ? t - t % bunch + 60 + (t % bunch) / 100 : t;
        ruler.orient(smooth ? toAngles(q) : { alpha: v[0], beta: v[1], gamma: v[2] }, heard / 1000);
      } else {
        if (t - lastM < every - 2) continue;
        lastM = t;
        const [ax, ay, az, gx, gy, gz, ...w] = v, [alpha, beta, gamma] = w.map(x => Math.max(-top, Math.min(top, x)) * units);
        ruler.move({ acceleration: { x: s * ax, y: s * ay, z: s * az }, accelerationIncludingGravity: { x: s * gx, y: s * gy, z: s * gz }, rotationRate: gyro ? { alpha, beta, gamma } : null }, t / 1000);
      }
      at = t;
    }
  });
  expect(at).toBeGreaterThan(0);
  return ruler.result();
}

describe('the phone ruler', () => {
  it.each(['right-android', 'right-android-soft'])('finds nothing to correct on the phone the games were made with: %s', name => {
    const r = measure(name);
    expect(r).toMatchObject({ verdict: 'good', gyro: true, linear: true, flipped: false, topped: false });
    expect(r.share).toBeGreaterThan(0.96);
    expect(r.share).toBeLessThan(1.04);
    expect(Math.abs(r.behind)).toBeLessThanOrEqual(16);
    expect(r.angles).toBeGreaterThan(45);
  });

  it('is not fooled when readings arrive in bunches, or by one impossible jump', () => {
    expect(measure('right-android', { bunch: 700 })).toMatchObject({ verdict: 'good' });
  });

  it('measures how late and how weak a smoothed angle is', () => {
    const none = measure('right-android'), some = measure('right-android', { smooth: 60 }), much = measure('right-android', { smooth: 100 });
    expect(some.verdict).toBe('adjust');
    expect(some.behind - none.behind).toBeGreaterThan(25);
    expect(much.behind).toBeGreaterThan(some.behind);
    expect(some.share).toBeLessThan(0.92);
    expect(much.share).toBeLessThan(some.share);
  });

  it('sees a gyro that stops at its limit', () => {
    expect(measure('right-android', { top: 500 })).toMatchObject({ topped: true, fastest: 500, verdict: 'adjust' });
  });

  it('knows an iPhone by its signs, a phone without a gyro, and one that is too slow', () => {
    expect(measure('right-android', { ios: true })).toMatchObject({ flipped: true, verdict: 'good' });
    expect(measure('right-android', { gyro: false })).toMatchObject({ gyro: false, behind: null, share: null, verdict: 'adjust' });
    expect(measure('right-android', { every: 60 })).toMatchObject({ verdict: 'slow' });
  });

  it('sees a gyro that counts in other units', () => {
    const r = measure('right-android', { units: Math.PI / 180 });
    expect(r.share).toBeGreaterThan(50);
    expect(r.verdict).toBe('adjust');
  });

  it('says nothing about a phone that sent nothing, and is not sure without swings', () => {
    const ruler = window.SH.phoneRuler();
    expect(ruler.result()).toBe(null);
    ruler.orient({ alpha: null, beta: null, gamma: null }, 0);
    expect(ruler.result()).toBe(null);
    for (let i = 0; i < 120; i++) { ruler.orient({ alpha: 0, beta: 40, gamma: 0 }, i / 60); ruler.move({ rotationRate: { alpha: 0.1, beta: 0, gamma: 0 } }, i / 60); }
    expect(ruler.result()).toMatchObject({ behind: null, share: null, trembles: 0 });
  });

  // Phone Checks of two real phones, December 2026: the soft and the hard swings.
  it.each([['galaxy-s23', false], ['cheaper-samsung', true]])('measures a real phone: %s, gyro at its limit: %s', (name, topped) => {
    const ruler = window.SH.phoneRuler();
    for (const [kind, ms, ...v] of JSON.parse(readFileSync(new URL(`./fixtures/phone-checks/${name}.json`, import.meta.url))).rows) {
      if (kind === 'o') ruler.orient({ alpha: v[0], beta: v[1], gamma: v[2] }, ms / 1000);
      else ruler.move({ acceleration: { x: v[0], y: v[1], z: v[2] }, accelerationIncludingGravity: { x: v[3], y: v[4], z: v[5] }, rotationRate: { alpha: v[6], beta: v[7], gamma: v[8] } }, ms / 1000);
    }
    const r = ruler.result();
    expect(r).toMatchObject({ topped, flipped: false, verdict: topped ? 'adjust' : 'good' });
    expect(r.share).toBeGreaterThan(0.97);
    expect(r.share).toBeLessThan(1.03);
    expect(Math.abs(r.behind)).toBeLessThanOrEqual(12);
    if (topped) expect(r.fastest).toBe(1147); else expect(r.fastest).toBeGreaterThan(1500);
  });
});
