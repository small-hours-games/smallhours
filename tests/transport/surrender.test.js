import { describe, it, expect, vi } from 'vitest';
import { handleSurrender, handleGameAction, handleEndGame } from '../../src/transport/handlers/game.js';
import shithead from '../../games/card-palace/rules.js';
import blackjack from '../../games/card-blackjack/rules.js';
import defineRunner from '../../games/arcade-runner/index.js';
import { createGame } from '../../src/engine/engine.js';
import { quizEngine } from '../../src/games/quiz-engine.js';

function makeMockCtx() {
  const broadcasts = [];
  const sent = [];
  const roomGameTypes = new Map([['ABCD', 'shithead']]);
  return {
    broadcasts,
    sent,
    roomGameTypes,
    send: (_ws, msg) => sent.push(msg),
    sendToPlayer: (id, msg) => sent.push({ to: id, ...msg }),
    broadcastToRoom: (_code, msg) => broadcasts.push(msg),
    cancelPhaseTimer: vi.fn(),
    cancelRoundCountdown: vi.fn(),
    cancelBotTurn: vi.fn(),
    schedulePhaseTimer: vi.fn(),
    scheduleBotTurn: vi.fn(),
    getPlayerNames: room => Object.fromEntries([...room.players.values()].map(p => [p.id, p.username])),
  };
}

function makeRoom(playerList, bots = []) {
  const players = new Map(playerList.map(p => [p.id, { ...p, connected: true }]));
  return {
    code: 'ABCD',
    players,
    bots,
    game: {
      id: 'g1',
      state: { phase: 'play' },
      definition: { view: (_s, id) => ({ phase: 'play', playerId: id }) },
    },
    endGame: vi.fn(function () { this.game = null; }),
    awardScores: vi.fn(),
    getState: () => ({ code: 'ABCD', players: [...players.values()] }),
  };
}

describe('handleSurrender', () => {
  it('returns solo + AI-bot games straight to the lobby', () => {
    const ctx = makeMockCtx();
    const room = makeRoom([{ id: 'p1', username: 'Alice' }], ['bot_1', 'bot_2']);

    handleSurrender({}, { playerId: 'p1' }, room, {}, ctx);

    expect(room.endGame).toHaveBeenCalledTimes(1);
    expect(ctx.cancelPhaseTimer).toHaveBeenCalledWith('ABCD');
    expect(ctx.cancelBotTurn).toHaveBeenCalledWith('ABCD');
    expect(ctx.broadcasts.some(m => m.type === 'SURRENDER_LOBBY' && m.playerId === 'p1')).toBe(true);
    expect(ctx.broadcasts.some(m => m.type === 'LOBBY_UPDATE')).toBe(true);
  });

  it('awards win to the remaining player in a 1v1 human game', () => {
    const ctx = makeMockCtx();
    const room = makeRoom([
      { id: 'p1', username: 'Alice' },
      { id: 'p2', username: 'Bob' },
    ]);

    handleSurrender({}, { playerId: 'p1' }, room, {}, ctx);

    expect(room.endGame).toHaveBeenCalledTimes(1);
    const hostEnd = ctx.broadcasts.find(m => m.type === 'GAME_STATE' && m.phase === 'finished');
    expect(hostEnd.winner).toBe('p2');
    expect(hostEnd.surrenderedBy).toBe('p1');
    // The phones must hear that it is over, though the game's own state still says 'play'
    const phones = ctx.sent.filter(m => m.type === 'GAME_STATE');
    expect(phones.map(m => [m.to, m.phase, m.winner])).toEqual([['p1', 'finished', 'p2'], ['p2', 'finished', 'p2']]);
  });

  it('scores a 1v1 surrender: nothing for the one who gave up, a win for the other', () => {
    const ctx = makeMockCtx();
    const room = makeRoom([
      { id: 'p1', username: 'Alice' },
      { id: 'p2', username: 'Bob' },
    ]);

    handleSurrender({}, { playerId: 'p1' }, room, {}, ctx);

    expect(room.awardScores).toHaveBeenCalledTimes(1);
    expect(room.awardScores).toHaveBeenCalledWith({ p1: 0, p2: 100 });
    const hostEnd = ctx.broadcasts.find(m => m.type === 'GAME_STATE' && m.phase === 'finished');
    expect(hostEnd.sessionPoints).toEqual({ p1: 0, p2: 100 });
    // The next game starts with nobody marked as having given up
    expect(room.surrendered.size).toBe(0);
  });

  it('broadcasts PLAYER_SURRENDERED in 3+ player games until 1 human remains', () => {
    const ctx = makeMockCtx();
    const room = makeRoom([
      { id: 'p1', username: 'Alice' },
      { id: 'p2', username: 'Bob' },
      { id: 'p3', username: 'Cy' },
    ]);

    handleSurrender({}, { playerId: 'p1' }, room, {}, ctx);
    expect(room.endGame).not.toHaveBeenCalled();
    expect(ctx.broadcasts.some(m => m.type === 'PLAYER_SURRENDERED' && m.playerId === 'p1')).toBe(true);

    handleSurrender({}, { playerId: 'p2' }, room, {}, ctx);
    expect(room.endGame).toHaveBeenCalledTimes(1);
    const hostEnd = ctx.broadcasts.find(m => m.type === 'GAME_STATE' && m.phase === 'finished');
    expect(hostEnd.winner).toBe('p3');
  });

  it('does not count somebody who joined during the game: the last seated player wins', () => {
    const ctx = makeMockCtx();
    const room = makeRoom([
      { id: 'p1', username: 'Alice' },
      { id: 'p2', username: 'Bob' },
      { id: 'late', username: 'Watching' },
    ]);
    room.game.state.players = ['p1', 'p2'];

    handleSurrender({}, { playerId: 'p1' }, room, {}, ctx);

    expect(room.endGame).toHaveBeenCalledTimes(1);
    expect(ctx.broadcasts.find(m => m.type === 'GAME_STATE' && m.phase === 'finished').winner).toBe('p2');
  });

  it('dispatches engine forfeit when a turn-holding human surrenders in 3-player Palace', () => {
    const ctx = makeMockCtx();
    const room = makeRoom([
      { id: 'p1', username: 'Alice' },
      { id: 'p2', username: 'Bob' },
      { id: 'p3', username: 'Cy' },
    ]);
    let game = createGame(shithead, { players: ['p1', 'p2', 'p3'], config: {} });
    game = { ...game, state: { ...game.state, phase: 'play', currentPlayerIndex: 0 } };
    room.game = game;

    handleSurrender({}, { playerId: 'p1' }, room, {}, ctx);

    expect(room.game.state.surrendered?.p1).toBe(true);
    expect(room.game.state.players[room.game.state.currentPlayerIndex]).toBe('p2');
  });

  it('tells the quiz who gave up, also when the third person joined later and is not in its scores', () => {
    const ctx = makeMockCtx();
    const room = makeRoom([{ id: 'p1', username: 'Alice' }, { id: 'p2', username: 'Bob' }, { id: 'late', username: 'Cy' }]);
    const questions = [{ id: 'q', question: '?', correct_answer: 'a', incorrect_answers: ['b', 'c', 'd'] }];
    room.game = createGame(quizEngine, { players: ['p1', 'p2'], config: { questions } });

    handleSurrender({}, { playerId: 'p1' }, room, {}, ctx);

    expect(room.game.state.out).toEqual({ p1: true });
  });

  it('takes somebody who gives up out of a 3-player Runner race, and they cannot win it', () => {
    const ctx = makeMockCtx();
    ctx.roomGameTypes.set('ABCD', 'runner');
    const room = makeRoom([
      { id: 'p1', username: 'Alice' },
      { id: 'p2', username: 'Bob' },
      { id: 'p3', username: 'Cy' },
    ]);
    room.game = createGame(defineRunner(), { players: ['p1', 'p2', 'p3'], config: {} });

    handleSurrender({}, { playerId: 'p1' }, room, {}, ctx);

    expect(room.endGame).not.toHaveBeenCalled();
    expect(room.game.state.phase).toBe('playing');
    expect(room.game.state.forfeited).toEqual(['p1']);
    expect(room.game.state.stats.p1.alive).toBe(false);
    // The TV hears it in the next state, and takes the runner off the road
    const tvState = ctx.broadcasts.filter(m => m.type === 'GAME_STATE').at(-1);
    expect(tvState.forfeited).toEqual(['p1']);
    expect(tvState.events).toEqual([{ type: 'forfeit', playerId: 'p1' }]);
    // Giving up twice changes nothing
    const before = room.game.state;
    handleSurrender({}, { playerId: 'p1' }, room, {}, ctx);
    expect(room.game.state).toBe(before);

    // The TV reports the end and gives the one who left the top score
    handleGameAction({}, { role: 'host', playerId: null }, room, {
      action: { type: 'reportRaceEnd', winnerId: 'p1', scores: { p1: 99999, p2: 1200, p3: 3400 }, stats: { p1: { alive: true } } },
    }, ctx);

    expect(room.endGame).toHaveBeenCalledTimes(1);
    const hostEnd = ctx.broadcasts.find(m => m.type === 'GAME_STATE' && m.phase === 'finished');
    expect(hostEnd.winner).toBe('p3');
    expect(hostEnd.ranking).toEqual(['p3', 'p2', 'p1']);
    expect(hostEnd.forfeited).toEqual(['p1']);
    expect(hostEnd.stats.p1.alive).toBe(false);
    expect(room.awardScores).toHaveBeenCalledWith({ p1: 0, p2: 60, p3: 100 });
    expect(room.surrendered.size).toBe(0);
  });

  it('a Runner race with two people ends when one gives up, and the other wins', () => {
    const ctx = makeMockCtx();
    ctx.roomGameTypes.set('ABCD', 'runner');
    const room = makeRoom([
      { id: 'p1', username: 'Alice' },
      { id: 'p2', username: 'Bob' },
    ]);
    room.game = createGame(defineRunner(), { players: ['p1', 'p2'], config: {} });

    handleSurrender({}, { playerId: 'p2' }, room, {}, ctx);

    expect(room.endGame).toHaveBeenCalledTimes(1);
    const hostEnd = ctx.broadcasts.find(m => m.type === 'GAME_STATE' && m.phase === 'finished');
    expect(hostEnd).toMatchObject({ winner: 'p1', surrenderedBy: 'p2', sessionPoints: { p1: 100, p2: 0 } });
    // Ended from outside: the display gets no scores, stats or ranking with it
    expect(hostEnd).not.toHaveProperty('ranking');
    const phone = ctx.sent.filter(m => m.type === 'GAME_STATE' && m.to === 'p2').at(-1);
    expect(phone).toMatchObject({ phase: 'finished', winner: 'p1', surrenderedBy: 'p2', players: ['p1', 'p2'] });
  });

  it('requires consensus readyNextRound on Blackjack before advancing', () => {
    const ctx = makeMockCtx();
    ctx.roomGameTypes.set('ABCD', 'blackjack');
    const room = makeRoom([
      { id: 'p1', username: 'Alice' },
      { id: 'p2', username: 'Bob' },
    ]);
    room.game = createGame(blackjack, { players: ['p1', 'p2'], config: {} });
    room.game.state = { ...room.game.state, phase: 'settled' };

    handleGameAction({}, { playerId: 'p2' }, room, { action: { type: 'readyNextRound' } }, ctx);
    expect(room.game.state.round).toBe(1);
    expect(room.game.state.nextReady?.p2).toBe(true);

    handleGameAction({}, { playerId: 'p1' }, room, { action: { type: 'readyNextRound' } }, ctx);
    expect(room.game.state.round).toBe(2);
  });
});

describe('handleEndGame (the TV remote)', () => {
  const start = () => ({ ctx: makeMockCtx(), room: makeRoom([{ id: 'p1', username: 'Alice' }, { id: 'p2', username: 'Bo' }]) });

  it('sends everyone back to the lobby without points', () => {
    const { ctx, room } = start();
    handleEndGame({}, { role: 'host' }, room, {}, ctx);
    expect(room.endGame).toHaveBeenCalledTimes(1);
    expect(room.awardScores).not.toHaveBeenCalled();
    expect(ctx.broadcasts.some(m => m.type === 'SURRENDER_LOBBY' && m.byTv)).toBe(true);
  });

  it('is refused from a phone, and in a pot room', () => {
    const { ctx, room } = start();
    handleEndGame({}, { role: 'player', playerId: 'p1' }, room, {}, ctx);
    room.pot = { gameType: 'quiz' };
    handleEndGame({}, { role: 'host' }, room, {}, ctx);
    expect(room.endGame).not.toHaveBeenCalled();
    expect(ctx.sent.filter(m => m.type === 'ERROR')).toHaveLength(2);
  });
});
