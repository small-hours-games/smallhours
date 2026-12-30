// @vitest-environment node
import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

let pong;
beforeAll(() => {
  const window = {};
  for (const file of ['1-racket', '2-ball', '3-hand', '4-practice']) vm.runInNewContext(readFileSync(new URL(`./client/lib/${file}.js`, import.meta.url), 'utf8'), { window });
  pong = window;
});

/** Plays the warm-up. swing(p) may give a stroke while a ball is on its way; one for each ball. */
function warmUp(seconds, swing) {
  const p = pong.SH_PONG_PRACTICE.createPractice(), { mul, about, fromAngles } = pong.SH_PONG_RACKET;
  const q = mul(about([0, 1, 0], Math.PI), fromAngles(0, 90, 0)), seen = [];
  let swung = false;
  for (let i = 0; i < seconds * 60; i++) {
    if (p.phase !== 'feed') swung = false;
    const side = !swung && p.phase === 'feed' && p.ball.vz > 0 ? swing(p) : null;
    if (side) { swung = true; p.stroke({ v: [0, 1, -6], q, speed: 6.1, side }); }
    seen.push(...p.step(1 / 60, { q, p: [0, 0, 0], v: [0, 0, 0] }));
  }
  return { p, seen };
}

describe('learning both sides in the warm-up', () => {
  it('is done after one ball to each side, each hit with its own side of the racket', () => {
    const { p, seen } = warmUp(9, s => (s.ball.z > 1.45 ? s.lesson : null));
    expect(p.learned).toBe(true);
    expect(seen.filter(e => e.type === 'hit').slice(0, 2).map(e => e.wing)).toEqual(['fh', 'bh']);
  });

  it('goes on after two frames at the same moment, while the ball is at the racket', () => {
    const p = pong.SH_PONG_PRACTICE.createPractice(), pose = { q: pong.SH_PONG_RACKET.fromAngles(0, 90, 0), p: [0, 0, 0], v: [0, 0, 0] };
    let zeros = 0;
    for (let i = 0; i < 600; i++) {
      const at = p.phase === 'feed' && p.ball.z > 1.5;
      zeros += at ? 1 : 0;
      p.step(at && zeros % 2 ? 0 : 1 / 60, pose);
      expect(p.hand.blade.every(Number.isFinite)).toBe(true);
    }
    expect(zeros).toBeGreaterThan(2);
  });

  it('is not done as long as only one side of the racket was used', () => {
    expect(warmUp(15, s => (s.ball.z > 1.45 ? 'fh' : null)).p.learned).toBe(false);
  });

  it('tells how much too early a missed swing was, and nothing when there was none', () => {
    const early = warmUp(4, s => (s.ball.z > 0.4 ? 'fh' : null)).seen.find(e => e.type === 'missed');
    expect(early.off).toBeLessThan(-0.15);
    expect(warmUp(4, () => null).seen.find(e => e.type === 'missed').off).toBeNull();
  });
});
