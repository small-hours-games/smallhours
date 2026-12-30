import { describe, it, expect } from 'vitest';
import defineGame from './index.js';
import { CHOICES, isCaught } from './rules.js';
import { TOPICS } from './words.js';
import { TOPICS_SV } from './words-sv.js';
import { defaultSdk, createTestGame, act, viewFor, isOver, manifestProblem } from '../_sdk/index.js';

const manifest = defineGame(defaultSdk);
const IDS = ['a', 'b', 'c', 'd'];
const tick = game => act(game, 'timerExpired', undefined, { phase: game.state.phase }).game;
const start = (players = IDS, config = {}) => createTestGame(manifest, players, { seed: 7, rounds: 2, ...config });
const until = (game, phase) => { let g = game; while (g.state.phase !== phase) g = tick(g); return g; };
const secret = game => game.state.schedule[game.state.round - 1];
const vote = (game, pairs) => pairs.reduce((g, [from, target]) => act(g, 'vote', from, { target }).game, game);
/** Everyone but the agent votes for them; the agent votes for someone else. */
function catchAgent(game) {
  const { agent } = secret(game);
  return vote(game, IDS.map(id => [id, id === agent ? IDS.find(x => x !== agent) : agent]));
}

describe('secret agent', () => {
  it('has a valid, hidden manifest and words without doubles', () => {
    expect(manifestProblem(manifest, 'party-secret-agent')).toBeNull();
    expect(manifest.hidden).toBe(true);
    expect(Object.keys(TOPICS_SV)).toHaveLength(Object.keys(TOPICS).length);
    for (const words of [...Object.values(TOPICS), ...Object.values(TOPICS_SV)]) {
      expect(words.length).toBeGreaterThanOrEqual(CHOICES);
      expect(new Set(words).size).toBe(words.length);
    }
  });

  it('takes the number of rounds from the lobby, and 3 when it is nonsense', () => {
    const rounds = value => createTestGame(manifest, IDS, { rounds: value }).state;
    for (const n of [2, 3, 5]) expect(rounds(n)).toMatchObject({ rounds: n, schedule: { length: n } });
    for (const odd of [undefined, null, 0, -3, 1e9, 2.5, '5', [], {}]) expect(rounds(odd).rounds).toBe(3);
  });

  it('gives the word to everyone but the agent', () => {
    const g = start();
    const { agent, word, topic } = secret(g);
    for (const id of IDS) {
      expect(viewFor(g, id)).toMatchObject({ topic, myRole: id === agent ? 'agent' : 'insider', myWord: id === agent ? null : word });
    }
    expect(viewFor(g, 'late')).toMatchObject({ myRole: 'watcher', myWord: null });
  });

  it('never shows the word or the agent on the TV or to others before the vote is over', () => {
    let g = start();
    const { agent, word } = secret(g);
    while (g.state.phase !== 'reveal') {
      const phase = g.state.phase;
      for (const seen of [manifest.hostView(g.state), viewFor(g, 'late'), viewFor(g, agent)]) {
        expect(JSON.stringify(seen), phase).not.toContain(word);
        expect(seen.agent, phase).toBeUndefined();
        expect(seen.votes, phase).toBeUndefined();
      }
      const { events, game } = act(g, 'timerExpired', undefined, { phase });
      expect(events).toEqual([]);
      g = game;
    }
    expect(manifest.hostView(g.state)).toMatchObject({ agent, word });
  });

  it('lets each player give a clue in turn, each with a clock of its own', () => {
    let g = tick(start());
    const { order } = secret(g);
    order.forEach((id, turn) => {
      expect(viewFor(g, id)).toMatchObject({ phase: 'clue', speaker: id, turn });
      expect(g.state.phaseDurations[g.state.phase]).toBeGreaterThan(0);
      const other = order[(turn + 1) % order.length];
      expect(act(g, 'done', other).game.state.turn).toBe(turn);
      g = act(g, 'done', id).game;
    });
    expect(g.state.phase).toBe('talk');
  });

  it('refuses a vote for yourself or a stranger, and lets you change your mind', () => {
    const g = until(start(), 'vote');
    expect(act(g, 'vote', 'a', { target: 'a' }).events[0].type).toBe('error');
    expect(act(g, 'vote', 'a', { target: 'zed' }).events[0].type).toBe('error');
    const changed = vote(g, [['a', 'b'], ['a', 'c']]);
    expect(changed.state.votes).toEqual({ a: 'c' });
    expect(manifest.hostView(changed.state).voted).toEqual(['a']);
  });

  it('catches the agent only when they alone got the most votes', () => {
    expect(isCaught({ a: 'x', b: 'x', c: 'y' }, 'x')).toBe(true);
    expect(isCaught({ a: 'x', b: 'y' }, 'x')).toBe(false);
    expect(isCaught({ a: 'y', b: 'y', c: 'x' }, 'x')).toBe(false);
    expect(isCaught({}, 'x')).toBe(false);
  });

  it('gives a caught agent one guess', () => {
    const g = catchAgent(until(start(), 'vote'));
    const { agent, word, choices } = secret(g);
    expect(g.state.phase).toBe('guess');
    expect(manifest.hostView(g.state)).toMatchObject({ agent, choices });
    expect(manifest.hostView(g.state).word).toBeUndefined();
    const other = IDS.find(id => id !== agent);
    expect(act(g, 'guess', other, { word }).game.state.phase).toBe('guess');
    const right = act(g, 'guess', agent, { word }).game.state;
    expect(right).toMatchObject({ phase: 'reveal', guess: word });
    expect(right.scores[agent]).toBe(2);
    expect(right.scores[other]).toBe(2);
    const wrong = act(g, 'guess', agent, { word: choices.find(w => w !== word) }).game.state;
    expect(wrong.scores[agent]).toBe(0);
    expect(tick(g).state).toMatchObject({ phase: 'reveal', guess: null });
  });

  it('rewards an agent who gets away, and those who saw through it anyway', () => {
    const g = until(start(), 'vote');
    const { agent } = secret(g);
    const [spotter, wrong] = IDS.filter(id => id !== agent);
    const s = tick(vote(g, [[spotter, agent], [wrong, spotter]])).state;
    expect(s).toMatchObject({ phase: 'reveal', caught: false });
    expect(s.gained).toMatchObject({ [agent]: 3, [spotter]: 1, [wrong]: 0 });
  });

  it('runs every round on the clock alone, with a new topic, and ends with the scores', () => {
    let g = start();
    const first = secret(g).topic;
    g = tick(until(g, 'reveal'));
    expect(g.state).toMatchObject({ round: 2, phase: 'peek', votes: {} });
    expect(secret(g).topic).not.toBe(first);
    expect(isOver(g)).toBeNull();
    g = tick(until(g, 'reveal'));
    expect(isOver(g).scores).toEqual(g.state.scores);
  });
});
