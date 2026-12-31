// The sort button of API-created card games, cut out of the phone script and run with node:vm.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { runInNewContext } from './page-context.js';

const PHONE = readFileSync(new URL('../../src/games/api-card-client/phone.js', import.meta.url), 'utf8');

function fn(source, name) {
  const start = source.indexOf('    function ' + name + '(');
  if (start === -1) throw new Error('missing ' + name);
  const end = source.indexOf('\n    }\n', start);
  return source.slice(start, end + 7);
}

describe('API card game sort button', () => {
  it('switches only between rank and suit, never custom', () => {
    const context = { state: {} };
    runInNewContext(fn(PHONE, 'acCycleSort'), context);
    const seen = [];
    for (let i = 0; i < 6; i++) {
      context.acCycleSort();
      seen.push(context.state.acSortMode);
    }
    expect(seen).not.toContain('custom');
    expect(seen).toEqual(['suit', 'rank', 'suit', 'rank', 'suit', 'rank']);
  });
});
