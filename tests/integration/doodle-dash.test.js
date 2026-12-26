import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { Room } from '../../src/session/room.js';
import { getGame, publicGames } from '../../src/games/registry.js';
import { applyGameAction } from '../../src/transport/handlers/game.js';
import { decode } from '../../games/party-doodle-dash/rules.js';

const { picked } = JSON.parse(readFileSync(new URL('../../games/party-doodle-dash/test-drawings.json', import.meta.url), 'utf8'));

// A room with two phones and a TV, and everything the server would send them.
async function setup() {
  const room = new Room('DOOD');
  const a = room.addPlayer('Anna').playerId;
  const b = room.addPlayer('Bo').playerId;
  await room.startGame('doodle-dash', { rounds: 2, words: ['ladder', 'star'] });
  const sent = { tv: [], [a]: [], [b]: [] };
  const ctx = {
    broadcastToRoom: (code, msg, opts) => { if (opts?.hostsOnly) sent.tv.push(msg); },
    sendToPlayer: (id, msg) => sent[id]?.push(msg),
    roomGameTypes: new Map([[room.code, 'doodle-dash']]),
    schedulePhaseTimer() {},
    cancelPhaseTimer() {},
    getPlayerNames: () => ({ [a]: 'Anna', [b]: 'Bo' }),
    playerSockets: new Map(),
    graceTimers: new Map(),
    send() {},
  };
  const timer = phase => applyGameAction(room, { type: 'timerExpired', phase }, ctx);
  const draw = (id, text) => {
    for (const points of decode(text)) applyGameAction(room, { type: 'stroke', playerId: id, points, start: true }, ctx);
  };
  return { room, a, b, sent, ctx, timer, draw };
}

describe('Doodle Dash in a room', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(2_000_000); });
  afterEach(() => { vi.useRealTimers(); });

  it('is registered under its id and folder name, and hidden from the lobby for now', () => {
    expect(getGame('doodle-dash')?.label).toBe('Doodle Dash');
    expect(getGame('party-doodle-dash')?.id).toBe('doodle-dash');
    expect(publicGames().map(g => g.type)).not.toContain('doodle-dash');
  });

  it('plays a whole game: drawings reach the TV, scores reach the scoreboard, the room returns to the lobby', async () => {
    const { room, a, b, sent, timer, draw } = await setup();
    timer('word');
    vi.advanceTimersByTime(4000);
    draw(a, picked.ladder[0]);

    const tv = sent.tv.at(-1);
    expect(tv.phase).toBe('draw');
    expect(tv.word).toBe('ladder');
    // The AI may call it before the last stroke; the drawing is locked from then on
    expect(tv.drawings[a].length).toBeGreaterThan(8);
    expect(picked.ladder[0].startsWith(tv.drawings[a])).toBe(true);
    expect(tv.drawings[b]).toBe('');
    expect(tv.solved[a].points).toBeGreaterThan(700);
    expect(tv.playerNames).toEqual({ [a]: 'Anna', [b]: 'Bo' });
    // A phone gets its own drawing, never the others'
    const bo = sent[b].at(-1);
    expect(bo.myDrawing).toBe('');
    expect(bo.drawings).toBeUndefined();
    expect(JSON.stringify(bo)).not.toContain(tv.drawings[a]);
    expect(sent[a].at(-1).myDrawing).toBe(tv.drawings[a]);

    timer('draw');
    timer('reveal');
    expect(sent.tv.at(-1)).toMatchObject({ phase: 'word', round: 2, word: 'star' });
    timer('word');
    draw(b, picked.star[0]);
    draw(a, picked.star[1]);
    expect(sent.tv.at(-1).phase).toBe('reveal'); // both recognised: no need to wait for the clock
    timer('reveal');

    const end = sent.tv.at(-1);
    expect(end.phase).toBe('finished');
    expect(end.winner).toBe(a);
    expect(Object.keys(end.scores).sort()).toEqual([a, b].sort());
    expect(end.scores[a]).toBeGreaterThan(end.scores[b]);
    expect(end.sessionPoints[a]).toBeGreaterThan(0);
    expect(room.game).toBeNull();
  });
});
