import { describe, expect, it } from 'vitest';
import { runPhones } from '../../cli/src/phones.js';

/** A socket that plays the server's part: `script(msg, reply)` answers what a phone says. */
const socketWith = (script, all) => class {
  constructor(url) { this.url = url; this.readyState = 1; this.on = {}; this.said = []; all.push(this); queueMicrotask(() => this.on.open()); }
  addEventListener(what, fn) { this.on[what] = fn; }
  send(text) { const msg = JSON.parse(text); this.said.push(msg); script(msg, m => queueMicrotask(() => this.on.message({ data: JSON.stringify(m) })), this); }
  close() { this.readyState = 3; this.on.close?.(); }
};
const io = WebSocket => ({ out() {}, err() {}, WebSocket });

describe('pretend phones', () => {
  it('join, vote, choose a topic, start when alone, answer each question once and stop at the end', async () => {
    const all = [];
    const question = { type: 'GAME_STATE', phase: 'question', currentQuestion: 0, question: { answers: ['a', 'b'] } };
    const Socket = socketWith((msg, reply) => {
      if (msg.type === 'JOIN_LOBBY') { reply({ type: 'JOIN_OK', playerId: 'p1' }); }
      if (msg.type === 'SUGGEST_GAME') reply({ type: 'LOBBY_UPDATE', state: { availableCategories: [{ id: 9 }], vote: { voted: 1, total: 1 } } });
      if (msg.type === 'START_NOW') { reply(question); reply(question); }
      if (msg.type === 'GAME_ACTION') reply({ type: 'GAME_STATE', phase: 'finished', finalScores: { p1: 700 }, sessionPoints: { p1: 100 } });
    }, all);
    const result = await runPhones({ server: 'https://x.example', code: 'ABCD', game: 'quiz', count: 1, io: io(Socket) });
    expect(result).toEqual({ ended: true, answers: 1, players: [{ name: 'Test Ada', score: 700 }] });
    expect(all[0].url).toBe('wss://x.example/ws/player/ABCD');
    expect(all[0].said.map(m => m.type)).toEqual(['JOIN_LOBBY', 'SUGGEST_GAME', 'CATEGORY_VOTE', 'START_NOW', 'GAME_ACTION']);
    expect(all[0].said[1].gameType).toBe('quiz');
    expect(['a', 'b']).toContain(all[0].said[4].action.answerId);
  });

  it('leave when they are stopped, and say so when the room closes', async () => {
    const all = [], stop = new AbortController();
    const run = runPhones({ server: 'https://x.example', code: 'ABCD', game: 'quiz', count: 3, io: io(socketWith(() => {}, all)), signal: stop.signal });
    stop.abort();
    expect(await run).toMatchObject({ ended: false });
    expect(all.map(s => s.readyState)).toEqual([3, 3, 3]);
    const closing = runPhones({ server: 'https://x.example', code: 'ABCD', game: 'quiz', count: 2, io: io(socketWith((_m, _r, s) => s.close(), all)) });
    await expect(closing).rejects.toThrow(/closed/);
  });
});
