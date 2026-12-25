import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';

const window = {};
new Function('window', readFileSync(new URL('./client/lib/race.js', import.meta.url), 'utf8'))(window);
const over = list => window.SH_RUNNER_RACE.raceOver(list.map(([isBot, alive]) => ({ isBot, alive })));
const ME = false, AI = true;

describe('a Runner race is over', () => {
  it('when every person is out, however many AI runners are left', () => {
    expect(over([[ME, false], [AI, true], [AI, true], [AI, true]])).toBe(true);
    expect(over([[ME, false], [ME, false], [AI, true], [AI, true]])).toBe(true);
  });

  it('when one runner is left, or none', () => {
    expect(over([[ME, true], [AI, false]])).toBe(true);
    expect(over([[ME, true], [ME, false]])).toBe(true);
    expect(over([[ME, false]])).toBe(true);
  });

  it('but not while a person still has someone to race', () => {
    expect(over([[ME, true], [AI, true]])).toBe(false);
    expect(over([[ME, false], [ME, true], [AI, true]])).toBe(false);
    expect(over([[ME, true]])).toBe(false);
  });
});
