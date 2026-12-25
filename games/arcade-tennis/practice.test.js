// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const window = {};
for (const f of ['1-racket', '2-ball', '3-match', '4-practice']) new Function('window', readFileSync(new URL(`./client/lib/${f}.js`, import.meta.url), 'utf8'))(window);
const { createPractice } = window.SH_TENNIS_PRACTICE;

/** One swing for each ball. swing(p) says with which side, or null. */
function warmUp(seconds, swing, { off = 0, left = false } = {}) {
  const p = createPractice(), seen = [];
  p.setLeft(left);
  let swung = false;
  for (let i = 0; i < seconds * 60; i++) {
    if (p.phase !== 'feed') swung = false;
    if (p.phase === 'serve') p.lift();
    if (p.phase === 'toss' && p.ball.vy < -0.5) p.stroke({ v: [0, 0, -8], q: [0, 1, 0, 0], speed: 8, side: 'fh' });
    const side = !swung && p.meet && p.clock >= p.meet.at + off ? swing(p) : null;
    if (side) { swung = true; p.stroke({ v: [side === 'fh' ? -4 : 4, 1, -8], q: side === 'fh' ? [0, 0.97, 0, 0.24] : [0, 0.24, 0, 0.97], speed: 9, side }); }
    seen.push(...p.step(1 / 60));
  }
  return { p, seen, hits: seen.filter(e => e.type === 'hit') };
}

describe('the warm-up', () => {
  it('teaches a forehand, a backhand and a serve, in this order, in about ten seconds', () => {
    for (const left of [false, true]) {
      const { p, hits } = warmUp(11, s => s.lesson, { left });
      expect(hits.slice(0, 3).map(e => (e.serve ? 'serve' : e.wing))).toEqual(['fh', 'bh', 'serve']);
      expect(p.learned).toBe(true);
      expect(hits[0].clean).toBeGreaterThan(0.9);
    }
  });

  it('sends the ball to the side of the lesson, for both hands, where the player can reach it', () => {
    for (const left of [false, true]) {
      const h = left ? -1 : 1, p = createPractice(), seen = new Set();
      p.setLeft(left);
      for (let i = 0; i < 60 * 25; i++) {
        p.step(1 / 60);
        if (!p.meet || Math.abs(p.clock - p.meet.at) > 0.01) continue;
        const out = (p.ball.x - p.x) * h * (p.lesson === 'fh' ? 1 : -1);
        expect(out).toBeGreaterThan(0.4);
        expect(out).toBeLessThan(1.3);
        expect(p.ball.y).toBeGreaterThan(0.7);
        expect(p.ball.y).toBeLessThan(1.4);
        seen.add(p.lesson);
      }
      expect(seen.size).toBe(2);
    }
  });

  it('is not over while only one side of the racket is used, and says that it was the other one', () => {
    const { p, hits } = warmUp(25, () => 'fh');
    expect(p.learned).toBe(false);
    expect(hits.some(e => e.wrong)).toBe(true);
  });

  it('does not take the racket going back for the serve', () => {
    const p = createPractice();
    let tossed = null, hit = null;
    for (let i = 0; i < 60 * 60 && !hit; i++) {
      if (p.phase === 'serve') p.lift();
      if (p.phase === 'toss' && tossed === null) tossed = p.clock;
      if (tossed !== null) {
        const t = p.clock - tossed;
        if (Math.abs(t - 0.5) < 0.009) p.stroke({ v: [1, 0, -4], q: [0, 0, 0, 1], speed: 4.4, side: 'bh' });
        if (Math.abs(t - 0.75) < 0.009) p.stroke({ v: [-4, 0, -14], q: [0, 1, 0, 0], speed: 15, side: 'fh' });
      }
      hit = p.step(1 / 60).find(e => e.serve);
    }
    expect(hit).toMatchObject({ wing: 'fh' });
    expect(hit.power).toBeGreaterThan(0.8);
  });

  it('tells how much too early or late a swing was, and nothing when there was none', () => {
    const early = warmUp(5, s => s.lesson, { off: -0.35 }).seen.find(e => e.type === 'miss');
    expect(early.off).toBeLessThan(-0.3);
    expect(warmUp(5, s => s.lesson, { off: 0.3 }).seen.find(e => e.type === 'miss').off).toBeGreaterThan(0.2);
    expect(warmUp(5, () => null).seen.some(e => e.type === 'miss')).toBe(false);
  });
});
