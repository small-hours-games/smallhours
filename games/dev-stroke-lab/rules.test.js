import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import defineGame from './index.js';

const game = defineGame();
const start = () => game.setup({ players: ['a', 'b'] });
const act = (s, type, payload) => game.actions[type](s, { playerId: 'a', ...payload }).state;
const take = (n, more) => ({ set: 'fh', n, kind: 'fh', beat: 1400, rows: [['o', 16.123, 1, 2, 3], ['m', 17, 1, 2, 3, 4, 5, 6, 7, 8, 9]], ...more });

describe('stroke lab', () => {
  it('stays out of the lobby until an admin turns it on', () => expect(game.hidden).toBe(true));

  it('keeps strokes, and shows them whole only on the TV and only when the player is done', () => {
    let s = act(start(), 'about', { hand: 'left', phone: 'iphone', aim: { alpha: 10, beta: 45, gamma: 0 } });
    s = act(act(s, 'take', take(0)), 'take', take(1));
    expect(game.view(s).counts.a.sets).toEqual({ fh: 2 });
    expect(game.hostView(s).recordings).toEqual({});
    s = act(s, 'done');
    expect(game.view(s).recordings).toBeUndefined();
    expect(game.hostView(s).recordings.a).toMatchObject({ hand: 'left', phone: 'iphone', aim: { beta: 45 } });
    expect(game.hostView(s).recordings.a.takes[0].rows).toEqual([['o', 16.12, 1, 2, 3], ['m', 17, 1, 2, 3, 4, 5, 6, 7, 8, 9]]);
  });

  it('does a set again from its first stroke, and keeps the other sets', () => {
    let s = act(act(start(), 'take', take(0)), 'take', take(1));
    s = act(s, 'take', take(0, { set: 'bh', kind: 'bh' }));
    s = act(s, 'take', take(0));
    expect(game.view(s).counts.a.sets).toEqual({ bh: 1, fh: 1 });
  });

  it('counts a set done again from nothing, and keeps the old strokes until the first new one', () => {
    let s = act(act(start(), 'take', take(0)), 'take', take(1));
    s = act(s, 'now', { set: 'fh', running: true });
    expect(game.view(s).counts.a.now.n).toBe(0);
    expect(game.view(s).counts.a.sets.fh).toBe(0);
    expect(s.people.a.takes).toHaveLength(2);
    s = act(s, 'take', take(0));
    expect(game.view(s).counts.a.now.n).toBe(1);
    expect(game.view(s).counts.a.sets.fh).toBe(1);
    expect(s.people.a.takes).toHaveLength(1);
  });

  it('refuses nonsense and has a limit', () => {
    let s = start();
    expect(act(s, 'take', take(0, { rows: 'x' }))).toBe(s);
    expect(act(s, 'take', take(0, { set: '<b>' }))).toBe(s);
    expect(act(s, 'take', { ...take(0), playerId: 'nobody' })).toBe(s);
    s = act(s, 'take', take(0, { rows: [...Array(900).fill(['o', NaN, 'x', 1e12]), 5] }));
    expect(s.people.a.takes[0].rows).toHaveLength(700);
    expect(s.people.a.takes[0].rows[0]).toEqual(['o', 0, 0, 1e7]);
    for (let i = 1; i < 250; i++) s = act(s, 'take', take(i));
    expect(s.people.a.takes).toHaveLength(140);
  });

  it('asks for sets the rules can store', () => {
    const window = {};
    new Function('window', readFileSync(new URL('./client/lib/sets.js', import.meta.url), 'utf8'))(window);
    for (const { id, strokes } of window.SH_STROKE_SETS) for (const kind of [id, ...strokes]) expect(kind).toMatch(/^[a-z-]{1,20}$/);
    expect(window.SH_STROKE_SETS.flatMap(s => s.strokes).length).toBeLessThan(140);
    for (const { cues, strokes } of window.SH_STROKE_SETS) if (cues) expect(cues).toHaveLength(strokes.length);
    expect(window.SH_STROKE_SETS.filter(s => s.last)).toHaveLength(1);
  });
});
