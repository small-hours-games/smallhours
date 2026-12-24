import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const src = readFileSync(new URL('../../public/js/stage-3d.js', import.meta.url), 'utf8');

function governor(search) {
  const context = { SH: {}, location: { search }, navigator: { userAgent: '' }, URLSearchParams, devicePixelRatio: 2 };
  context.window = context;
  runInNewContext(src, context);
  const steps = [];
  const g = context.SH.stage3d.createFrameGovernor(px => steps.push(px));
  return { g, steps, play: (n, ms) => { for (let i = 0; i < n; i++) g.tick(ms); } };
}

describe('SH.stage3d frame governor', () => {
  it('keeps 1080p on a TV that keeps up, and forgives the slow first seconds', () => {
    const { g, steps, play } = governor('?tv=1');
    play(240, 40);
    play(2000, 16.7);
    expect(steps).toEqual([]);
    expect(g.pixels()).toBe(2.08e6);
  });

  it('steps down when frames keep missing the refresh, but never below 1 megapixel', () => {
    const { g, steps, play } = governor('?tv=1');
    play(5000, 33);
    expect(steps).toEqual([1.6e6, 1.25e6, 1.0e6]);
    expect(g.pixels()).toBe(1.0e6);
  });

  it('ignores a single hiccup and leaves computers alone', () => {
    const tv = governor('?tv=1');
    tv.play(240, 16.7);
    tv.play(8, 33);
    tv.play(400, 16.7);
    expect(tv.steps).toEqual([]);
    const pc = governor('');
    pc.play(5000, 33);
    expect(pc.steps).toEqual([]);
  });
});
