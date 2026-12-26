import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { classify, guess, LABELS } from './model.js';
import { STATS } from './model-weights.js';
import { rasterize } from './raster.js';
import { decode } from './rules.js';
import { WORDS } from './words.js';

const read = name => JSON.parse(readFileSync(new URL(name, import.meta.url), 'utf8'));

describe('doodle dash recogniser', () => {
  it('was trained on the game\'s word list', () => {
    expect(LABELS).toEqual(WORDS);
  });

  it('gives the same answers in JS as the trained model did in PyTorch', () => {
    for (const check of read('./model-checks.json')) {
      const bytes = Buffer.from(check.px, 'base64');
      const p = classify(Float32Array.from(bytes, v => v / 255));
      const top = p.indexOf(Math.max(...p));
      expect(top).toBe(check.top);
      expect(p[top]).toBeCloseTo(check.p, 2);
    }
  });

  it('recognises held-out drawings well enough to play', () => {
    const { sample } = read('./test-drawings.json');
    let right = 0;
    for (const [label, text] of sample) {
      if (guess(decode(text), 1)[0].word === WORDS[label]) right++;
    }
    expect(sample.length).toBeGreaterThanOrEqual(500);
    expect(right / sample.length).toBeGreaterThan(0.8);
    expect(STATS.finished).toBeGreaterThan(0.8);
  }, 60_000); // 540 guesses: a few seconds alone, more when the whole suite runs

  it('is fast enough to guess after every stroke', () => {
    const strokes = decode(read('./test-drawings.json').sample[0][1]);
    guess(strokes); // load the weights
    const t = performance.now();
    for (let i = 0; i < 50; i++) guess(strokes);
    expect((performance.now() - t) / 50).toBeLessThan(60); // about 6 ms alone; the margin is for a busy machine
  });

  it('draws nothing for an empty drawing and one dot for a single point', () => {
    expect(rasterize([]).some(v => v > 0)).toBe(false);
    const dot = rasterize([[200, 40]]);
    expect(dot[13 * 28 + 13] + dot[14 * 28 + 14]).toBeGreaterThan(0);
  });
});
