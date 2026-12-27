// A game may name actions that only the shared screen reports (manifest hostActions).
// The runner's TV runs the race and reports how it stands (raceProgress) and how it ended.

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
const PROGRESS = { type: 'raceProgress', seq: 1, distance: 240, scores: { p1: 480, p2: 530 }, stats: {} };
const END = { type: 'reportRaceEnd', winnerId: 'p2', scores: { p1: 400, p2: 900 }, stats: {} };

describe('host actions', () => {
  it('the runner names its checkpoint and its result', () => {
    expect(defineRunner().hostActions).toEqual(['raceProgress', 'reportRaceEnd']);
  });

  it('the shared screen sends checkpoints, and everybody gets the live scores', () => {
    const ctx = makeCtx();
    const room = makeRoom(defineRunner());
    act(HOST_WS, HOST, room, PROGRESS, ctx);
    expect(errors(ctx, HOST_WS)).toEqual([]);
    expect(room.game.state.phase).toBe('playing');
    expect(room.game.state.progress).toEqual({ seq: 1, distance: 240 });
    expect(room.game.state.scores).toEqual({ p1: 480, p2: 530 });
    expect(room.endGame).not.toHaveBeenCalled();
    const phones = ctx.sendToPlayer.mock.calls.map(([id, msg]) => [id, msg.type, msg.scores.p2, msg.progress.seq]);
    expect(phones).toEqual([['p1', 'GAME_STATE', 530, 1], ['p2', 'GAME_STATE', 530, 1]]);
    const [, toHosts, opts] = ctx.broadcastToRoom.mock.calls.at(-1);
    expect(opts).toEqual({ hostsOnly: true });
    expect(toHosts).toMatchObject({ type: 'GAME_STATE', phase: 'playing', scores: { p1: 480, p2: 530 }, progress: { seq: 1, distance: 240 } });

    // An old or repeated checkpoint changes nothing
    const before = room.game.state;
    act(HOST_WS, HOST, room, { ...PROGRESS, scores: { p1: 9, p2: 9 } }, ctx);
    expect(room.game.state).toBe(before);
  });

  it('a checkpoint that claims to come from a player is still the display\'s', () => {
    const ctx = makeCtx();
    const room = makeRoom(defineRunner());
    act(HOST_WS, HOST, room, { ...PROGRESS, playerId: 'p1', moveId: 'm1' }, ctx);
    expect(room.game.state.progress).toEqual({ seq: 1, distance: 240 });
  });

  it('a phone cannot send a checkpoint', () => {
    const ctx = makeCtx();
    const room = makeRoom(defineRunner());
    const before = room.game.state;
    act(PHONE_WS, { role: 'player', playerId: 'p1' }, room, { ...PROGRESS, scores: { p1: 99999 } }, ctx);
    expect(errors(ctx, PHONE_WS)).toEqual(['Unknown action: raceProgress']);
    expect(room.game.state).toBe(before);
    expect(room.game.state.progress).toBeNull();
  });

  it('a malformed report ends the race without throwing', () => {
    const ctx = makeCtx();
    const room = makeRoom(defineRunner());
    expect(() => act(HOST_WS, HOST, room, { type: 'reportRaceEnd', scores: null, stats: 'x' }, ctx)).not.toThrow();
    expect(errors(ctx, HOST_WS)).toEqual([]);
    expect(room.endGame).toHaveBeenCalled();
    expect(room.game).toBeNull();
    expect(room.awardScores).toHaveBeenCalledTimes(1);
  });

  it('a malformed checkpoint leaves the race running', () => {
    const ctx = makeCtx();
    const room = makeRoom(defineRunner());
    for (const action of [
      { type: 'raceProgress' },
      { type: 'raceProgress', seq: 'x', distance: null, scores: null, stats: 'x' },
      { type: 'raceProgress', seq: 1, distance: 'far', scores: [9, 9], stats: { p1: null, p2: [1] } },
    ]) {
      expect(() => act(HOST_WS, HOST, room, action, ctx)).not.toThrow();
    }
    expect(errors(ctx, HOST_WS)).toEqual([]);
    expect(room.game.state.phase).toBe('playing');
    expect(room.game.state.progress).toEqual({ seq: 1, distance: 0 });
    expect(room.game.state.scores).toEqual({ p1: 0, p2: 0 });
  });

  it('the result goes to the displays with stats, players and the ranking, worked out by the server', () => {
    const ctx = makeCtx();
    const room = makeRoom(defineRunner());
    act(HOST_WS, HOST, room, PROGRESS, ctx);
    // The display names p1 as the winner; the scores say p2
    act(HOST_WS, HOST, room, { ...END, winnerId: 'p1', stats: { p2: { gems: 14, words: 1, best: 12 } } }, ctx);
    const finished = ctx.broadcastToRoom.mock.calls.map(c => c[1]).filter(m => m.type === 'GAME_STATE' && m.phase === 'finished' && m.sessionPoints).at(-1);
    expect(finished).toMatchObject({
      winner: 'p2',
      scores: { p1: 400, p2: 900 },
      players: ['p1', 'p2'],
      ranking: ['p2', 'p1'],
      forfeited: [],
      lengthM: 2400,
      reason: 'line',
      playerNames: { p1: 'P1', p2: 'P2' },
    });
    expect(finished.stats.p2).toMatchObject({ gems: 14, words: 1, best: 12, alive: true });
    expect(finished.stats.p1).toMatchObject({ lives: 3, gems: 0 });
    expect(finished).not.toHaveProperty('winnerId');
    // A phone gets the view and the result
    const phone = ctx.sendToPlayer.mock.calls.filter(([id, msg]) => id === 'p1' && msg.sessionPoints).at(-1)[1];
    expect(phone).toMatchObject({ phase: 'finished', winner: 'p2', ranking: ['p2', 'p1'], targetWord: ['H', 'O', 'U', 'R', 'S'], progress: { seq: 1, distance: 240 } });
  });

  it('the race length chosen in the lobby reaches the state', () => {
    const room = makeRoom(defineRunner());
    room.game = createGame(defineRunner(), { players: ['p1', 'p2'], config: { length: 'long' } });
    expect(room.game.state).toMatchObject({ length: 'long', lengthM: 3600, phaseDurations: { playing: 210000 } });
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
