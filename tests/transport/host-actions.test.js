// A game may name actions that only the shared screen reports (manifest hostActions).
// The runner's TV runs the race and reports how it ended.

import { describe, it, expect, vi } from 'vitest';
import { handleGameAction } from '../../src/transport/handlers/game.js';
import { createGame } from '../../src/engine/engine.js';
import defineRunner from '../../games/arcade-runner/index.js';
import palace from '../../games/card-palace/rules.js';

const HOST = { role: 'host', playerId: null };
const HOST_WS = { host: true };
const PHONE_WS = { phone: true };

function makeCtx() {
  const sent = [];
  return {
    sent,
    roomGameTypes: new Map([['ABCD', 'runner']]),
    send: (ws, msg) => sent.push({ ws, msg }),
    sendToPlayer: vi.fn(),
    broadcastToRoom: vi.fn(),
    cancelPhaseTimer: vi.fn(),
    cancelRoundCountdown: vi.fn(),
    cancelBotTurn: vi.fn(),
    schedulePhaseTimer: vi.fn(),
    scheduleBotTurn: vi.fn(),
    getPlayerNames: room => Object.fromEntries([...room.players].map(([id, p]) => [id, p.username])),
  };
}

function makeRoom(definition, ids = ['p1', 'p2']) {
  const players = new Map(ids.map(id => [id, { id, username: id.toUpperCase(), connected: true }]));
  return {
    code: 'ABCD',
    players,
    bots: [],
    game: createGame(definition, { players: ids, config: {} }),
    endGame: vi.fn(function () { this.game = null; }),
    awardScores: vi.fn(),
    getState: () => ({ code: 'ABCD', players: [...players.values()] }),
  };
}

const act = (ws, meta, room, action, ctx) => handleGameAction(ws, meta, room, { type: 'GAME_ACTION', action }, ctx);
const errors = (ctx, ws) => ctx.sent.filter(s => s.ws === ws && s.msg.type === 'ERROR').map(s => s.msg.message);
const END = { type: 'reportRaceEnd', winnerId: 'p2', scores: { p1: 400, p2: 900 }, stats: {} };

describe('host actions', () => {
  it('the runner names reportRaceEnd as one', () => {
    expect(defineRunner().hostActions).toEqual(['reportRaceEnd']);
  });

  it('the shared screen ends the race, with no phone in between', () => {
    const ctx = makeCtx();
    const room = makeRoom(defineRunner());
    act(HOST_WS, HOST, room, END, ctx);
    expect(errors(ctx, HOST_WS)).toEqual([]);
    expect(room.endGame).toHaveBeenCalled();
    expect(room.game).toBeNull();
  });

  it('a repeated report after the end is dropped quietly', () => {
    const ctx = makeCtx();
    const room = makeRoom(defineRunner());
    act(HOST_WS, HOST, room, END, ctx);
    act(HOST_WS, HOST, room, END, ctx);
    expect(ctx.sent).toEqual([]);
  });

  it('a phone cannot report the result, so it cannot forge a win', () => {
    const ctx = makeCtx();
    const room = makeRoom(defineRunner());
    act(PHONE_WS, { role: 'player', playerId: 'p1' }, room, { ...END, winnerId: 'p1' }, ctx);
    expect(errors(ctx, PHONE_WS)).toEqual(['Unknown action: reportRaceEnd']);
    expect(room.game.state.phase).toBe('playing');
  });

  it('the shared screen cannot send anything else, in any game', () => {
    const ctx = makeCtx();
    const runnerRoom = makeRoom(defineRunner());
    act(HOST_WS, HOST, runnerRoom, { type: 'timerExpired' }, ctx);
    const palaceRoom = makeRoom(palace);
    const before = palaceRoom.game.state;
    act(HOST_WS, HOST, palaceRoom, { type: 'reportRaceEnd', winnerId: 'p1' }, ctx);
    expect(errors(ctx, HOST_WS)).toEqual(['Displays cannot perform this action', 'Displays cannot perform this action']);
    expect(palaceRoom.game.state).toBe(before);
  });
});
