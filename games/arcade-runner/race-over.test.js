import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'fs';

// The TV script is a plain browser script: run it with just enough of a page to register itself.
const SH = { registerGame: vi.fn(), createTvInputLink: () => ({}), inputLinkTv: () => ({}) };
const window = { SH };
const src = readFileSync(new URL('./client/tv.js', import.meta.url), 'utf8');
new Function('window', 'SH', 'document', 'state', 'send', src)(window, new Proxy(SH, { get: (t, k) => t[k] ?? (() => ({})) }), {}, {}, () => {});
const over = list => SH.runnerRaceOver(list.map(([isBot, alive]) => ({ isBot, alive })));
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
