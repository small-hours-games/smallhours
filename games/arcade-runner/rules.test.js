import { describe, it, expect } from 'vitest';
import rules, { TARGET_WORD, LENGTHS, MAX_SCORE, rankPlayers } from './rules.js';
import manifest from './index.js';

const { raceProgress, reportRaceEnd, timerExpired, forfeit } = rules.actions;
const start = (players = ['p1', 'p2'], config) => rules.setup({ players, config });
// The TV's actions arrive with playerId null (handleGameAction).
const tv = payload => ({ ...payload, playerId: null });
const FRESH = { lives: 3, gems: 0, letters: 0, words: 0, hits: 0, kos: 0, combo: 0, best: 0, shield: 0, alive: true };
const jsonSafe = state => expect(JSON.parse(JSON.stringify(state))).toEqual(state);

describe('runner: setup', () => {
  it('gives every runner 3 lives, empty stats and a score of 0', () => {
    const s = start(['p1', { id: 'p2' }, { playerId: 'bot_1' }]);
    expect(s).toEqual({
      phase: 'playing',
      players: ['p1', 'p2', 'bot_1'],
      scores: { p1: 0, p2: 0, bot_1: 0 },
      stats: { p1: FRESH, p2: FRESH, bot_1: FRESH },
      winner: null,
      length: 'normal',
      lengthM: 2400,
      raceSeconds: 80,
      progress: null,
      forfeited: [],
      reason: null,
      phaseDurations: { playing: 170000 },
    });
    jsonSafe(s);
  });

  it('takes the race length from the lobby option, and the watchdog follows it', () => {
    expect(start(['p1'], { length: 'short' })).toMatchObject({ length: 'short', lengthM: 1500, raceSeconds: 50, phaseDurations: { playing: 140000 } });
    expect(start(['p1'], { length: 'normal' })).toMatchObject({ length: 'normal', lengthM: 2400, raceSeconds: 80, phaseDurations: { playing: 170000 } });
    expect(start(['p1'], { length: 'long' })).toMatchObject({ length: 'long', lengthM: 3600, raceSeconds: 120, phaseDurations: { playing: 210000 } });
  });

  it('falls back to the normal length for anything it does not know', () => {
    for (const length of ['huge', 'toString', '__proto__', 'constructor', '', 3600, null, ['long'], { m: 1 }]) {
      expect(start(['p1'], { length })).toMatchObject({ length: 'normal', lengthM: 2400 });
    }
    expect(rules.setup({ players: ['p1'] }).length).toBe('normal');
    expect(rules.setup({ players: ['p1'], config: null }).length).toBe('normal');
    expect(rules.setup({ players: ['p1'], config: { bots: 2 } }).length).toBe('normal');
  });

  it('exports the shared numbers', () => {
    expect(TARGET_WORD).toEqual(['H', 'O', 'U', 'R', 'S']);
    expect(LENGTHS).toEqual({ short: { m: 1500, s: 50 }, normal: { m: 2400, s: 80 }, long: { m: 3600, s: 120 } });
    expect(MAX_SCORE).toBe(99999);
  });
});

describe('runner: reportRaceEnd', () => {
  it('records the scores and stats and finishes at the line', () => {
    const { state, events } = reportRaceEnd(start(), tv({
      scores: { p1: 420, p2: 890 },
      stats: {
        p1: { lives: 0, gems: 3, letters: 6, words: 0, hits: 4, kos: 1, combo: 2, best: 9, shield: 1 },
        p2: { lives: 2, gems: 6, letters: 31, words: 2, hits: 1, kos: 0, combo: 12, best: 20 },
      },
    }));
    expect(state.phase).toBe('finished');
    expect(state.reason).toBe('line');
    expect(state.winner).toBe('p2');
    expect(state.scores).toEqual({ p1: 420, p2: 890 });
    expect(state.stats.p1).toEqual({ lives: 0, gems: 3, letters: 6, words: 0, hits: 4, kos: 1, combo: 2, best: 9, shield: 1, alive: true });
    expect(state.stats.p2).toEqual({ lives: 2, gems: 6, letters: 31, words: 2, hits: 1, kos: 0, combo: 12, best: 20, shield: 0, alive: true });
    expect(events).toEqual([{ type: 'gameEnded', winnerId: 'p2' }]);
    jsonSafe(state);
  });

  it('finishes without throwing when scores and stats are no objects', () => {
    const odd = [null, undefined, [], [1, 2], 'x', 7, true, NaN, () => 1, new Map([['p1', 5]]), new Date()];
    for (const scores of odd) {
      for (const stats of odd) {
        const s0 = start();
        const { state, events } = reportRaceEnd(s0, tv({ scores, stats }));
        expect(state.phase).toBe('finished');
        expect(state.scores).toEqual({ p1: 0, p2: 0 });
        expect(state.stats).toEqual({ p1: FRESH, p2: FRESH });
        expect(state.winner).toBe('p1');
        expect(events).toEqual([{ type: 'gameEnded', winnerId: 'p1' }]);
        jsonSafe(state);
      }
    }
  });

  it('finishes when the payload has nothing in it, or is missing', () => {
    expect(reportRaceEnd(start(), {}).state.phase).toBe('finished');
    expect(reportRaceEnd(start(), tv({})).state.phase).toBe('finished');
    expect(reportRaceEnd(start(), undefined).state.phase).toBe('finished');
    expect(reportRaceEnd(start(), null).state.phase).toBe('finished');
  });

  it('refuses what is not a finite number and clamps the rest', () => {
    const base = raceProgress(start(), tv({ seq: 1, distance: 100, scores: { p1: 700 }, stats: { p1: { lives: 2, gems: 5, letters: 3, words: 1, hits: 2, kos: 1, combo: 4, best: 6, shield: 1 } } })).state;
    const kept = { lives: 2, gems: 5, letters: 3, words: 1, hits: 2, kos: 1, combo: 4, best: 6, shield: 1, alive: true };
    for (const bad of [NaN, Infinity, -Infinity, true, false, [5], '12', '', null, undefined, {}, () => 9]) {
      const stats = { p1: { lives: bad, gems: bad, letters: bad, words: bad, hits: bad, kos: bad, combo: bad, best: bad, shield: bad } };
      const { state } = reportRaceEnd(base, tv({ scores: { p1: bad }, stats }));
      expect(state.scores.p1).toBe(700);
      expect(state.stats.p1).toEqual(kept);
      jsonSafe(state);
    }
    const low = reportRaceEnd(base, tv({ scores: { p1: -50 }, stats: { p1: { lives: -1, gems: -3, letters: -1, words: -2, hits: -9, kos: -1, combo: -4, best: -1, shield: -1 } } })).state;
    expect(low.scores.p1).toBe(0);
    expect(low.stats.p1).toEqual({ lives: 0, gems: 0, letters: 0, words: 0, hits: 0, kos: 0, combo: 0, best: 0, shield: 0, alive: true });
    const high = reportRaceEnd(base, tv({ scores: { p1: 1e300 }, stats: { p1: { lives: 1e300, gems: 1e300, letters: 1e300, words: 1e300, hits: 1e300, kos: 1e300, combo: 1e300, best: 1e300, shield: 1e300 } } })).state;
    expect(high.scores.p1).toBe(MAX_SCORE);
    expect(high.stats.p1).toEqual({ lives: 3, gems: 999, letters: 31, words: 99, hits: 999, kos: 99, combo: 20, best: 20, shield: 1, alive: true });
    const rounded = reportRaceEnd(base, tv({ scores: { p1: 1234.6 }, stats: { p1: { gems: 7.4, combo: 3.5 } } })).state;
    expect(rounded.scores.p1).toBe(1235);
    expect(rounded.stats.p1).toMatchObject({ gems: 7, combo: 4, lives: 2, kos: 1 });
  });

  it('keeps a runner whose stats entry is not an object as it was', () => {
    for (const entry of [null, 'x', 5, [3, 9, 9], true]) {
      const { state } = reportRaceEnd(start(), tv({ scores: { p1: 10 }, stats: { p1: entry } }));
      expect(state.stats.p1).toEqual(FRESH);
      expect(state.scores.p1).toBe(10);
    }
  });

  it('ignores ids that are not in the race, and inherited keys', () => {
    const scores = JSON.parse('{"__proto__": 500, "constructor": 9, "ghost": 900, "p1": 10}');
    const stats = JSON.parse('{"__proto__": {"gems": 9}, "ghost": {"gems": 9}, "toString": {"gems": 9}}');
    const { state } = reportRaceEnd(start(), tv({ scores, stats }));
    expect(Object.keys(state.scores)).toEqual(['p1', 'p2']);
    expect(Object.keys(state.stats)).toEqual(['p1', 'p2']);
    expect(state.scores).toEqual({ p1: 10, p2: 0 });
    expect(state.stats.p2).toEqual(FRESH);
    expect({}.gems).toBeUndefined();
    expect(Object.getPrototypeOf(state.scores)).toBe(Object.prototype);

    // A score that is only inherited is not a report
    const inherited = Object.create({ p1: 800 });
    expect(reportRaceEnd(start(), tv({ scores: inherited })).state.scores.p1).toBe(0);
    // A runner whose id is a name every object has still gets only its own numbers
    const odd = reportRaceEnd(start(['constructor', 'p2']), tv({ scores: { p2: 5 }, stats: {} })).state;
    expect(odd.scores).toEqual({ constructor: 0, p2: 5 });
    expect(odd.stats.constructor).toEqual(FRESH);
  });

  it('does not let the TV say who is still in the race', () => {
    let s = start(['p1', 'p2', 'p3']);
    s = forfeit(s, { playerId: 'p2' }).state;
    s = reportRaceEnd(s, tv({ stats: { p1: { alive: 'false' }, p2: { alive: true }, p3: { alive: false } } })).state;
    expect(s.stats.p1.alive).toBe(true);
    expect(s.stats.p2.alive).toBe(false);
    expect(s.stats.p3.alive).toBe(true);
    expect(Object.keys(s.stats.p1)).toEqual(Object.keys(FRESH));
  });

  it('is a no-op the second time, and from a player', () => {
    const done = reportRaceEnd(start(), tv({ scores: { p1: 5, p2: 9 } })).state;
    const again = reportRaceEnd(done, tv({ scores: { p1: 999, p2: 0 } }));
    expect(again.state).toBe(done);
    expect(again.events).toEqual([]);

    const s0 = start();
    const forged = reportRaceEnd(s0, { playerId: 'p1', scores: { p1: 99999 } });
    expect(forged.state).toBe(s0);
    expect(forged.events).toEqual([]);
  });

  it('does not change the state it was given', () => {
    const s0 = start();
    const copy = JSON.parse(JSON.stringify(s0));
    reportRaceEnd(s0, tv({ scores: { p1: 5 }, stats: { p1: { gems: 4 } } }));
    raceProgress(s0, tv({ seq: 1, distance: 50, scores: { p1: 5 }, stats: { p1: { gems: 4 } } }));
    forfeit(s0, { playerId: 'p1' });
    timerExpired(s0, { phase: 'playing' });
    expect(s0).toEqual(copy);
  });
});

describe('runner: who wins', () => {
  const end = (players, scores, stats = {}, before = s => s) => reportRaceEnd(before(start(players)), tv({ scores, stats })).state;

  it('the top score, wherever it sits', () => {
    expect(end(['p1', 'p2', 'p3'], { p1: 100, p2: 300, p3: 200 }).winner).toBe('p2');
    expect(rankPlayers(end(['p1', 'p2', 'p3'], { p1: 100, p2: 300, p3: 200 }))).toEqual(['p2', 'p3', 'p1']);
  });

  it('a tie on score: fewer knock-downs', () => {
    const s = end(['p1', 'p2'], { p1: 500, p2: 500 }, { p1: { kos: 2, hits: 0, gems: 99 }, p2: { kos: 1, hits: 9, gems: 0 } });
    expect(s.winner).toBe('p2');
  });

  it('then fewer hits', () => {
    const s = end(['p1', 'p2'], { p1: 500, p2: 500 }, { p1: { kos: 1, hits: 4, gems: 99 }, p2: { kos: 1, hits: 3, gems: 0 } });
    expect(s.winner).toBe('p2');
  });

  it('then more gems', () => {
    const s = end(['p1', 'p2'], { p1: 500, p2: 500 }, { p1: { kos: 1, hits: 3, gems: 7 }, p2: { kos: 1, hits: 3, gems: 8 } });
    expect(s.winner).toBe('p2');
  });

  it('then the seat', () => {
    const s = end(['p1', 'p2', 'p3'], { p1: 500, p2: 500, p3: 500 }, { p1: { gems: 2 }, p2: { gems: 2 }, p3: { gems: 2 } });
    expect(s.winner).toBe('p1');
    expect(rules.endIf(s).ranking).toEqual(['p1', 'p2', 'p3']);
  });

  it('ignores a winnerId in the payload', () => {
    const s = reportRaceEnd(start(), tv({ winnerId: 'p1', winner: 'p1', scores: { p1: 420, p2: 890 } })).state;
    expect(s.winner).toBe('p2');
    expect(s).not.toHaveProperty('winnerId');
  });

  it('somebody who gave up does not win, even with the top score', () => {
    const s = end(['p1', 'p2', 'p3'], { p1: 99999, p2: 10, p3: 20 }, {}, s0 => forfeit(s0, { playerId: 'p1' }).state);
    expect(s.winner).toBe('p3');
    expect(rankPlayers(s)).toEqual(['p3', 'p2', 'p1']);
    expect(s.scores.p1).toBe(99999);
  });

  it('those who gave up are ranked among themselves by the same rule', () => {
    const s = end(['p1', 'p2', 'p3', 'p4'], { p1: 50, p2: 900, p3: 10, p4: 5 }, {}, s0 => forfeit(forfeit(s0, { playerId: 'p1' }).state, { playerId: 'p2' }).state);
    expect(rankPlayers(s)).toEqual(['p3', 'p4', 'p2', 'p1']);
  });

  it('when everybody gave up the best of them is named', () => {
    const s = end(['p1', 'p2'], { p1: 5, p2: 9 }, {}, s0 => forfeit(forfeit(s0, { playerId: 'p1' }).state, { playerId: 'p2' }).state);
    expect(s.winner).toBe('p2');
  });

  it('an AI runner can win, and its score is kept', () => {
    const s = end(['p1', 'bot_1'], { p1: 4000, bot_1: 9000 }, { bot_1: { gems: 40 } });
    expect(s.winner).toBe('bot_1');
    expect(s.scores.bot_1).toBe(9000);
    expect(rules.endIf(s).scores).toEqual({ p1: 4000, bot_1: 9000 });
  });

  it('a race without players has no winner', () => {
    const s = reportRaceEnd(start([]), tv({ scores: { p1: 5 } })).state;
    expect(s.winner).toBeNull();
    expect(s.phase).toBe('finished');
    expect(rankPlayers(s)).toEqual([]);
    expect(rankPlayers({})).toEqual([]);
    expect(rankPlayers(null)).toEqual([]);
  });
});

describe('runner: raceProgress', () => {
  it('stores the checkpoint and shows the scores in the view', () => {
    const { state, events } = raceProgress(start(), tv({ seq: 1, distance: 312, scores: { p1: 640, p2: 580 }, stats: { p1: { gems: 4, combo: 4, best: 4 } } }));
    expect(events).toEqual([]);
    expect(state.phase).toBe('playing');
    expect(state.progress).toEqual({ seq: 1, distance: 312 });
    const view = rules.view(state);
    expect(view.scores).toEqual({ p1: 640, p2: 580 });
    expect(view.stats.p1).toMatchObject({ gems: 4, combo: 4, best: 4, lives: 3 });
    expect(view.progress).toEqual({ seq: 1, distance: 312 });
    expect(view.ranking).toEqual(['p1', 'p2']);
    expect(rules.endIf(state)).toBeNull();
    jsonSafe(state);
  });

  it('ignores an equal or lower seq', () => {
    const s1 = raceProgress(start(), tv({ seq: 5, distance: 300, scores: { p1: 600 } })).state;
    for (const seq of [5, 4, 1, 0, -3]) {
      const out = raceProgress(s1, tv({ seq, distance: 900, scores: { p1: 9000 } }));
      expect(out.state).toBe(s1);
      expect(out.events).toEqual([]);
    }
    const s2 = raceProgress(s1, tv({ seq: 6, distance: 360, scores: { p1: 720 } })).state;
    expect(s2.progress).toEqual({ seq: 6, distance: 360 });
    expect(s2.scores.p1).toBe(720);
  });

  it('ignores a seq that is not a whole number, and seq 0 at the start', () => {
    const s0 = start();
    for (const seq of [undefined, null, '3', 1.5, NaN, Infinity, true, [2], {}, 0, -1]) {
      expect(raceProgress(s0, tv({ seq, distance: 10, scores: { p1: 50 } })).state).toBe(s0);
    }
    expect(raceProgress(s0, undefined).state).toBe(s0);
    expect(raceProgress(s0, null).state).toBe(s0);
  });

  it('is refused from a player', () => {
    const s0 = start();
    const out = raceProgress(s0, { playerId: 'p1', seq: 1, distance: 10, scores: { p1: 99999 } });
    expect(out.state).toBe(s0);
    expect(out.events).toEqual([]);
  });

  it('clamps the distance to the race, and keeps the last one when it is no number', () => {
    const s0 = start(['p1'], { length: 'short' });
    expect(raceProgress(s0, tv({ seq: 1, distance: -40 })).state.progress).toEqual({ seq: 1, distance: 0 });
    expect(raceProgress(s0, tv({ seq: 1, distance: 1e300 })).state.progress).toEqual({ seq: 1, distance: 1500 });
    for (const distance of [NaN, Infinity, '700', null, undefined, [700], true]) {
      expect(raceProgress(s0, tv({ seq: 1, distance })).state.progress).toEqual({ seq: 1, distance: 0 });
    }
    const s1 = raceProgress(s0, tv({ seq: 1, distance: 700 })).state;
    expect(raceProgress(s1, tv({ seq: 2, distance: 'far' })).state.progress).toEqual({ seq: 2, distance: 700 });
    expect(raceProgress(s1, tv({ seq: 2 })).state.progress).toEqual({ seq: 2, distance: 700 });
  });

  it('survives any scores and stats and stays JSON-safe', () => {
    let s = start();
    let seq = 0;
    for (const junk of [null, [], 'x', 5, { p1: NaN, p2: Infinity }, { p1: { lives: 1 } }, { p1: -1e300, p2: 1e300 }]) {
      s = raceProgress(s, tv({ seq: ++seq, distance: seq * 10, scores: junk, stats: junk })).state;
      jsonSafe(s);
      expect(s.phase).toBe('playing');
      expect(Object.keys(s.scores)).toEqual(['p1', 'p2']);
    }
    expect(s.progress.seq).toBe(7);
    expect(s.scores).toEqual({ p1: 0, p2: MAX_SCORE });
    expect(s.stats.p1).toEqual({ ...FRESH, lives: 1 });
  });

  it('is ignored once the race is finished', () => {
    const done = reportRaceEnd(start(), tv({ scores: { p1: 5 } })).state;
    const out = raceProgress(done, tv({ seq: 99, distance: 10, scores: { p2: 9000 } }));
    expect(out.state).toBe(done);
    expect(out.events).toEqual([]);
  });

  it('a later result overrules the checkpoint, and what it leaves out stays', () => {
    let s = raceProgress(start(), tv({ seq: 1, distance: 800, scores: { p1: 1500, p2: 1800 }, stats: { p2: { gems: 9 } } })).state;
    s = reportRaceEnd(s, tv({ scores: { p1: 2600 } })).state;
    expect(s.scores).toEqual({ p1: 2600, p2: 1800 });
    expect(s.stats.p2.gems).toBe(9);
    expect(s.winner).toBe('p1');
    expect(s.progress).toEqual({ seq: 1, distance: 800 });
  });
});

describe('runner: forfeit', () => {
  it('takes the runner out of the race and never ends it', () => {
    const s0 = start(['p1', 'p2', 'p3']);
    const { state, events } = forfeit(s0, { playerId: 'p2' });
    expect(state.forfeited).toEqual(['p2']);
    expect(state.stats.p2.alive).toBe(false);
    expect(state.stats.p1.alive).toBe(true);
    expect(events).toEqual([{ type: 'forfeit', playerId: 'p2' }]);
    expect(state.phase).toBe('playing');
    expect(rules.endIf(state)).toBeNull();
    expect(rules.view(state).forfeited).toEqual(['p2']);
    expect(rules.view(state).ranking).toEqual(['p1', 'p3', 'p2']);
    jsonSafe(state);

    const all = forfeit(forfeit(state, { playerId: 'p1' }).state, { playerId: 'p3' }).state;
    expect(all.forfeited).toEqual(['p2', 'p1', 'p3']);
    expect(all.phase).toBe('playing');
    expect(rules.endIf(all)).toBeNull();
  });

  it('ignores an unknown id, a second time, and a finished race', () => {
    const s0 = start();
    for (const playerId of ['ghost', undefined, null, '__proto__', 'constructor', 7, {}]) {
      const out = forfeit(s0, { playerId });
      expect(out.state).toBe(s0);
      expect(out.events).toEqual([]);
    }
    expect(forfeit(s0, undefined).state).toBe(s0);

    const once = forfeit(s0, { playerId: 'p1' }).state;
    const twice = forfeit(once, { playerId: 'p1' });
    expect(twice.state).toBe(once);
    expect(twice.events).toEqual([]);

    const done = reportRaceEnd(s0, tv({})).state;
    const late = forfeit(done, { playerId: 'p1' });
    expect(late.state).toBe(done);
    expect(late.events).toEqual([]);
  });

  it('stays out through later checkpoints', () => {
    let s = forfeit(start(['p1', 'p2', 'p3']), { playerId: 'p1' }).state;
    s = raceProgress(s, tv({ seq: 1, distance: 90, scores: { p1: 9000, p2: 100, p3: 50 }, stats: { p1: { alive: true, lives: 3 } } })).state;
    expect(s.stats.p1.alive).toBe(false);
    expect(s.forfeited).toEqual(['p1']);
    expect(rules.view(s).ranking).toEqual(['p2', 'p3', 'p1']);
  });
});

describe('runner: timerExpired (the TV is gone)', () => {
  it('finishes from the last checkpoint', () => {
    let s = raceProgress(start(), tv({ seq: 3, distance: 1200, scores: { p1: 2100, p2: 2600 }, stats: { p2: { gems: 12 } } })).state;
    const { state, events } = timerExpired(s, { phase: 'playing' });
    expect(state.phase).toBe('finished');
    expect(state.reason).toBe('timeout');
    expect(state.winner).toBe('p2');
    expect(state.scores).toEqual({ p1: 2100, p2: 2600 });
    expect(events).toEqual([{ type: 'gameEnded', winnerId: 'p2' }]);
    expect(rules.endIf(state)).toMatchObject({ winner: 'p2', reason: 'timeout', scores: { p1: 2100, p2: 2600 } });
    jsonSafe(state);
  });

  it('with no checkpoint everybody has 0 and the first seat wins', () => {
    const { state } = timerExpired(start(['p1', 'p2', 'bot_1']), { phase: 'playing' });
    expect(state.scores).toEqual({ p1: 0, p2: 0, bot_1: 0 });
    expect(state.winner).toBe('p1');
    expect(state.reason).toBe('timeout');
  });

  it('ignores another phase, no phase, and a finished race', () => {
    const s0 = start();
    for (const payload of [{ phase: 'finished' }, { phase: 'question' }, {}, undefined, null, { phase: null }]) {
      const out = timerExpired(s0, payload);
      expect(out.state).toBe(s0);
      expect(out.events).toEqual([]);
    }
    const done = reportRaceEnd(s0, tv({ scores: { p2: 5 } })).state;
    const out = timerExpired(done, { phase: 'playing' });
    expect(out.state).toBe(done);
    expect(done.reason).toBe('line');
  });
});

describe('runner: view and endIf', () => {
  const VIEW_KEYS = ['phase', 'players', 'scores', 'stats', 'winner', 'targetWord', 'length', 'lengthM', 'raceSeconds', 'progress', 'forfeited', 'ranking', 'reason'];
  const END_KEYS = ['winner', 'scores', 'stats', 'players', 'ranking', 'forfeited', 'lengthM', 'reason'];

  it('the view has exactly its keys, the same for everybody', () => {
    const s = start(['p1', 'p2'], { length: 'long' });
    const view = rules.view(s, 'p1');
    expect(Object.keys(view)).toEqual(VIEW_KEYS);
    expect(view.targetWord).toEqual(['H', 'O', 'U', 'R', 'S']);
    expect(view).toMatchObject({ phase: 'playing', players: ['p1', 'p2'], winner: null, length: 'long', lengthM: 3600, raceSeconds: 120, progress: null, forfeited: [], ranking: ['p1', 'p2'], reason: null });
    expect(view).not.toHaveProperty('phaseDurations');
    expect(rules.view(s, 'p2')).toEqual(view);
    expect(rules.view(s)).toEqual(view);
    expect(Object.keys(rules.view(reportRaceEnd(s, tv({})).state))).toEqual(VIEW_KEYS);
  });

  it('endIf is null while racing and has exactly its keys afterwards', () => {
    let s = start(['p1', 'p2', 'p3'], { length: 'short' });
    expect(rules.endIf(s)).toBeNull();
    s = forfeit(s, { playerId: 'p3' }).state;
    s = reportRaceEnd(s, tv({ scores: { p1: 420, p2: 890, p3: 5000 } })).state;
    const end = rules.endIf(s);
    expect(Object.keys(end)).toEqual(END_KEYS);
    expect(end).toEqual({
      winner: 'p2',
      scores: { p1: 420, p2: 890, p3: 5000 },
      stats: { p1: FRESH, p2: FRESH, p3: { ...FRESH, alive: false } },
      players: ['p1', 'p2', 'p3'],
      ranking: ['p2', 'p1', 'p3'],
      forfeited: ['p3'],
      lengthM: 1500,
      reason: 'line',
    });
  });
});

describe('runner: nothing a display can send breaks the state', () => {
  it('no action throws, and the state survives JSON, for any payload', () => {
    const junk = [
      undefined, null, 0, 1, -1, 1.5, NaN, Infinity, -Infinity, 1e300, true, false, '', 'x', '12',
      [], [5], {}, { p1: 1 }, { p1: NaN }, { p1: '9' }, { p1: [5] }, { p1: { lives: NaN, gems: '3', alive: 'false' } },
      { p1: null, p2: undefined }, JSON.parse('{"__proto__": {"lives": 9}}'), () => 1, Symbol('s'), 10n,
    ];
    for (const a of junk) {
      for (const b of junk) {
        let s = start(['p1', 'p2', 'bot_1']);
        for (const step of [
          st => raceProgress(st, { seq: a, distance: b, scores: a, stats: b, playerId: null }),
          st => raceProgress(st, { seq: 1, distance: a, scores: b, stats: a, playerId: null }),
          st => forfeit(st, { playerId: a }),
          st => timerExpired(st, { phase: a }),
          st => reportRaceEnd(st, { scores: a, stats: b, winnerId: a, playerId: null }),
          st => reportRaceEnd(st, { scores: b, stats: a, playerId: null }),
        ]) {
          const out = step(s);
          expect(Array.isArray(out.events)).toBe(true);
          s = out.state;
          jsonSafe(s);
          expect(() => rules.view(s)).not.toThrow();
          expect(() => rules.endIf(s)).not.toThrow();
        }
        expect(s.phase).toBe('finished');
        for (const id of s.players) {
          expect(s.scores[id]).toBeGreaterThanOrEqual(0);
          expect(s.scores[id]).toBeLessThanOrEqual(MAX_SCORE);
          expect(Number.isInteger(s.stats[id].lives)).toBe(true);
        }
      }
    }
  });
});

describe('runner: manifest', () => {
  const spec = manifest();

  it('keeps its id and label, has AI seats and is in the lobby', () => {
    expect(spec.id).toBe('runner');
    expect(spec.label).toBe('Midnight Runner');
    expect(spec.aliases).toEqual(['arcade-runner']);
    expect(spec.category).toBe('arcade');
    expect([spec.min, spec.max]).toEqual([1, 4]);
    expect(spec.ai).toMatchObject({ default: 1, max: 3 });
    expect(spec.ai.choose()).toBeNull();
    expect(spec.hidden).toBeFalsy();
    expect(spec.status).not.toBe('dev');
    expect(spec.music).toBe(true);
    expect(spec.roundCountdown).toBe(false);
    expect(spec.tagline).toBe('swipe to dodge, jump and slide');
  });

  it('lets only the TV report progress and the result', () => {
    expect(spec.hostActions).toEqual(['raceProgress', 'reportRaceEnd']);
    for (const name of spec.hostActions) expect(typeof spec.actions[name]).toBe('function');
    // The watchdog is in the state (phaseDurations), not in the manifest
    expect(spec.phases).toBeUndefined();
    expect(spec.endMs).toBeUndefined();
  });

  it('carries the rules and says what the race is about', () => {
    expect(Object.keys(spec.actions).sort()).toEqual(['forfeit', 'raceProgress', 'reportRaceEnd', 'timerExpired']);
    for (const fn of [spec.setup, spec.view, spec.endIf]) expect(typeof fn).toBe('function');
    expect(spec.blurb).toBe('1–4 players • Dodge, jump and slide from midnight to sunrise, fly, bump rivals, spell H-O-U-R-S and cross the line with the most points');
    expect(spec.soloBlurb).toBe('Solo vs AI • Race the robots through the city from midnight to sunrise');
    expect(manifest.id).toBe('runner');
    expect(manifest.hostActions).toEqual(['raceProgress', 'reportRaceEnd']);
  });
});
