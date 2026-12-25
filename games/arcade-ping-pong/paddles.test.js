import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';

const window = {};
for (const f of ['lib/1-racket', 'lib/2-ball', 'lib/3-hand', 'tv-lib/paddles']) new Function('window', readFileSync(new URL(`./client/${f}.js`, import.meta.url), 'utf8'))(window);
const { LOOKS, lookFor } = window.SH_PONG_PADDLES;
const ids = Array.from({ length: 400 }, (_, i) => `player_${(i * 7919).toString(36)}`);

describe('Ping Pong paddles', () => {
  it('gives a player the same look each time', () => {
    for (const id of ids) expect(lookFor(id)).toBe(lookFor(id, []));
  });
  it('uses every look', () => {
    expect(new Set(ids.map(id => lookFor(id).id)).size).toBe(LOOKS.length);
  });
  it('never gives two players looks that are easily mixed up', () => {
    for (const id of [...ids, 'bot_1']) for (const other of LOOKS) {
      expect(lookFor(id, [other]).kin).not.toBe(other.kin);
      expect(lookFor(id, new Set([other.id])).kin).not.toBe(other.kin);
    }
  });
  it('still has a different look when all kinds are taken', () => {
    const taken = [];
    for (let i = 0; i < LOOKS.length; i++) taken.push(lookFor(`p${i}`, taken));
    expect(new Set(taken).size).toBe(LOOKS.length);
  });
});
