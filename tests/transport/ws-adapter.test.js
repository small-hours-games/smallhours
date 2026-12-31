// Unit tests for src/transport/ws-adapter.js
// Covers: message dispatch, rate limiting, reconnection grace period.
// WebSocket layer is fully mocked — no real HTTP server.

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// -----------------------------------------------------------------------
// Mock 'ws' module BEFORE importing the adapter
// -----------------------------------------------------------------------

// We need a controllable fake WebSocketServer.
// The adapter calls: new WebSocketServer({ server }), wss.on('connection', ...), wss.on('close', ...)
// and individual ws objects need: ws.readyState, ws.OPEN, ws.send(), ws.ping(), ws.terminate(),
// ws.on('message',...), ws.on('close',...), ws.on('pong',...), ws.on('error',...)

function makeFakeWs(roomCode = 'TEST', role = 'player') {
  const listeners = {};
  const sent = [];
  const ws = {
    readyState: 1, // OPEN
    OPEN: 1,
    send: vi.fn((data) => sent.push(JSON.parse(data))),
    ping: vi.fn(),
    terminate: vi.fn(),
    close: vi.fn(),
    _sent: sent,
    on(event, handler) {
      listeners[event] = handler;
      return this;
    },
    emit(event, ...args) {
      if (listeners[event]) listeners[event](...args);
    },
    // Simulate a URL for the adapter's URL parsing
    _url: `/ws/${role}/${roomCode}`,
    _host: 'localhost',
  };
  return ws;
}

function makeFakeReq(url, host = 'localhost') {
  return {
    url,
    headers: { host },
  };
}

// Shared fake WebSocketServer
let wssListeners = {};
const fakeWss = {
  on(event, handler) {
    wssListeners[event] = handler;
    return this;
  },
  emit(event, ...args) {
    if (wssListeners[event]) wssListeners[event](...args);
  },
};

vi.mock('ws', () => ({
  WebSocketServer: vi.fn(function () { return fakeWss; }),
}));

// Mock fetchers (quiz.js imports cached-fetcher, ws-adapter imports cached-fetcher too)
vi.mock('../../src/fetcher/cached-fetcher.js', () => ({
  MAIN_CATEGORY_IDS: [9],
  fetchQuestions: vi.fn(),
  fetchCategories: vi.fn().mockResolvedValue({
    ok: true,
    categories: [{ id: 9, name: 'General Knowledge' }],
  }),
}));

vi.mock('../../src/fetcher/deezer.js', async (importOriginal) => ({
  ...(await importOriginal()),
  fetchPlaylistTracks: vi.fn(async (id) => ({
    ok: true, title: 'Playlist ' + id,
    tracks: Array.from({ length: 12 }, (_, i) => ({
      id: id * 100 + i, title: 'Song ' + id + '-' + i, artist: 'Artist ' + id + '-' + i,
      album: '', cover: 'c.jpg', preview: 'https://cdnt-preview.dzcdn.net/' + i + '.mp3', rank: 100 - i,
    })),
  })),
}));

// -----------------------------------------------------------------------
// Now import the module under test
// -----------------------------------------------------------------------
import { setupWebSocket } from '../../src/transport/ws-adapter.js';
import { RoomManager } from '../../src/session/manager.js';
import { fetchQuestions } from '../../src/fetcher/cached-fetcher.js';

// -----------------------------------------------------------------------
// Test helpers
// -----------------------------------------------------------------------
function makeEnv(options) {
  // Reset the WSS listener registry each time
  wssListeners = {};

  const manager = new RoomManager();
  const room = manager.createRoom();
  const fakeServer = {}; // adapter just passes this to new WebSocketServer({ server })

  const { wss, broadcastToRoom, sendToPlayer } = setupWebSocket(fakeServer, manager, options);

  return { manager, room, wss: fakeWss, broadcastToRoom, sendToPlayer };
}

/** Simulate a connection + JOIN_LOBBY for a player. Returns { ws, meta-like info }. */
function connectPlayer(env, username, roomCode) {
  const { room } = env;
  const code = roomCode || room.code;
  const ws = makeFakeWs(code, 'player');
  const req = makeFakeReq(`/ws/player/${code}`, 'localhost');
  fakeWss.emit('connection', ws, req);

  // Send JOIN_LOBBY
  ws.emit('message', JSON.stringify({ type: 'JOIN_LOBBY', username }));
  return ws;
}

/** Everyone votes for a game (and a quiz's first category) and its countdown runs out. Needs fake timers. */
async function startByVote(env, players, gameType, config = {}) {
  env.room.gameOptions.set(gameType, config);
  // Alone: Start. A group: the countdown, which is longer for a game with settings.
  const startOrWait = async () => {
    players[0].emit('message', JSON.stringify({ type: 'START_NOW' }));
    const { autoStart } = env.room;
    await vi.advanceTimersByTimeAsync(autoStart ? autoStart.endsAt - Date.now() : 0);
  };
  for (const ws of players) ws.emit('message', JSON.stringify({ type: 'SUGGEST_GAME', gameType }));
  await startOrWait();
  if (!env.room.votingActive) return;
  const [{ id: categoryId }] = env.room.availableCategories;
  for (const ws of players) ws.emit('message', JSON.stringify({ type: 'CATEGORY_VOTE', categoryId }));
  await startOrWait();
}

/** Grab the playerId from the JOIN_OK response. */
function getPlayerId(ws) {
  const joinOk = ws._sent.find(m => m.type === 'JOIN_OK');
  return joinOk ? joinOk.playerId : null;
}

/** Grab the reconnectToken from the JOIN_OK response. */
function getReconnectToken(ws) {
  const joinOk = ws._sent.find(m => m.type === 'JOIN_OK');
  return joinOk ? joinOk.reconnectToken : null;
}

/** Reconnect an existing player by passing its reconnectToken. */
function reconnectPlayer(env, reconnectToken, roomCode) {
  const code = roomCode || env.room.code;
  const ws = makeFakeWs(code, 'player');
  const req = makeFakeReq(`/ws/player/${code}`, 'localhost');
  fakeWss.emit('connection', ws, req);
  ws.emit('message', JSON.stringify({ type: 'JOIN_LOBBY', username: 'Alice', reconnectToken }));
  return ws;
}

// -----------------------------------------------------------------------
// Connection handling
// -----------------------------------------------------------------------
describe('ws-adapter - connection handling', () => {
  let env;
  afterEach(() => env.manager.destroy());

  it('sends LOBBY_UPDATE on connect', () => {
    env = makeEnv();
    const ws = makeFakeWs(env.room.code, 'player');
    fakeWss.emit('connection', ws, makeFakeReq(`/ws/player/${env.room.code}`));
    const lobbyUpdate = ws._sent.find(m => m.type === 'LOBBY_UPDATE');
    expect(lobbyUpdate).toBeDefined();
  });

  it('sends DISPLAY_OK + LOBBY_UPDATE for host role', () => {
    env = makeEnv();
    const ws = makeFakeWs(env.room.code, 'host');
    fakeWss.emit('connection', ws, makeFakeReq(`/ws/host/${env.room.code}`));
    expect(ws._sent.find(m => m.type === 'DISPLAY_OK')).toBeDefined();
    expect(ws._sent.find(m => m.type === 'LOBBY_UPDATE')).toBeDefined();
  });

  it('closes connection for invalid path', () => {
    env = makeEnv();
    const ws = makeFakeWs('', 'player');
    fakeWss.emit('connection', ws, makeFakeReq('/invalid'));
    expect(ws.close).toHaveBeenCalled();
  });

  it('closes connection for invalid role', () => {
    env = makeEnv();
    const ws = makeFakeWs(env.room.code, 'spectator');
    fakeWss.emit('connection', ws, makeFakeReq(`/ws/spectator/${env.room.code}`));
    expect(ws.close).toHaveBeenCalled();
  });

  it('closes connection when room not found', () => {
    env = makeEnv();
    const ws = makeFakeWs('ZZZZ', 'player');
    fakeWss.emit('connection', ws, makeFakeReq('/ws/player/ZZZZ'));
    expect(ws.close).toHaveBeenCalled();
    const errMsg = ws._sent.find(m => m.type === 'ERROR');
    expect(errMsg).toBeDefined();
    expect(errMsg.message).toMatch(/Room not found/i);
  });
});

// -----------------------------------------------------------------------
// JOIN_LOBBY
// -----------------------------------------------------------------------
describe('ws-adapter - JOIN_LOBBY', () => {
  let env;
  afterEach(() => env.manager.destroy());

  it('sends JOIN_OK with playerId and avatar', () => {
    env = makeEnv();
    const ws = connectPlayer(env, 'Alice');
    const joinOk = ws._sent.find(m => m.type === 'JOIN_OK');
    expect(joinOk).toBeDefined();
    expect(joinOk.playerId).toBeTruthy();
    expect(joinOk.avatar).toBeTruthy();
  });

  it('adds player to room', () => {
    env = makeEnv();
    connectPlayer(env, 'Alice');
    expect(env.room.players.size).toBe(1);
  });

  it('returns ERROR if username is missing', () => {
    env = makeEnv();
    const ws = makeFakeWs(env.room.code, 'player');
    fakeWss.emit('connection', ws, makeFakeReq(`/ws/player/${env.room.code}`));
    ws.emit('message', JSON.stringify({ type: 'JOIN_LOBBY' }));
    const err = ws._sent.find(m => m.type === 'ERROR');
    expect(err).toBeDefined();
    expect(err.message).toMatch(/username required/i);
  });

  it('reconnects existing player by reconnectToken (not username)', () => {
    env = makeEnv();
    const ws1 = connectPlayer(env, 'Alice');
    const playerId1 = getPlayerId(ws1);
    const token = getReconnectToken(ws1);

    // Simulate disconnect
    ws1.emit('close');

    // Reconnect with the unguessable token on a new socket
    const ws2 = reconnectPlayer(env, token);
    const playerId2 = getPlayerId(ws2);

    expect(playerId2).toBe(playerId1);
    expect(env.room.players.size).toBe(1);
  });

  it('keeps the refreshed connection when the previous socket closes late', () => {
    env = makeEnv();
    const ws1 = connectPlayer(env, 'Alice');
    const playerId = getPlayerId(ws1);
    const ws2 = reconnectPlayer(env, getReconnectToken(ws1));
    ws1.emit('close');
    expect(getPlayerId(ws2)).toBe(playerId);
    expect(env.room.players.size).toBe(1);
    expect(env.room.players.get(playerId).connected).toBe(true);
    expect(env.room.players.has(playerId)).toBe(true);
  });

  it('does NOT hijack another player via matching username', () => {
    env = makeEnv();
    const ws1 = connectPlayer(env, 'Alice');
    const playerId1 = getPlayerId(ws1);
    ws1.emit('close');

    // A different socket claiming the same username but no token = new player
    const ws2 = connectPlayer(env, 'Alice');
    const playerId2 = getPlayerId(ws2);

    expect(playerId2).not.toBe(playerId1);
    expect(env.room.players.size).toBe(2);
  });

  it('broadcasts LOBBY_UPDATE to room after join', () => {
    env = makeEnv();
    // Connect a host first so we can observe broadcasts
    const hostWs = makeFakeWs(env.room.code, 'host');
    fakeWss.emit('connection', hostWs, makeFakeReq(`/ws/host/${env.room.code}`));
    const sentBefore = hostWs._sent.length;

    connectPlayer(env, 'Alice');

    const updates = hostWs._sent.slice(sentBefore).filter(m => m.type === 'LOBBY_UPDATE');
    expect(updates.length).toBeGreaterThan(0);
  });
});

// -----------------------------------------------------------------------
// SET_READY
// -----------------------------------------------------------------------
describe('ws-adapter - SET_READY', () => {
  let env;
  afterEach(() => env.manager.destroy());

  it('updates player ready state', () => {
    env = makeEnv();
    const ws = connectPlayer(env, 'Alice');
    const playerId = getPlayerId(ws);
    ws.emit('message', JSON.stringify({ type: 'SET_READY', ready: true }));
    expect(env.room.players.get(playerId).ready).toBe(true);
  });

  it('returns ERROR if not yet joined', () => {
    env = makeEnv();
    const ws = makeFakeWs(env.room.code, 'player');
    fakeWss.emit('connection', ws, makeFakeReq(`/ws/player/${env.room.code}`));
    ws.emit('message', JSON.stringify({ type: 'SET_READY', ready: true }));
    const err = ws._sent.find(m => m.type === 'ERROR' && /not joined/i.test(m.message));
    expect(err).toBeDefined();
  });
});

// -----------------------------------------------------------------------
// SUGGEST_GAME
// -----------------------------------------------------------------------
describe('ws-adapter - SUGGEST_GAME', () => {
  let env;
  afterEach(() => env.manager.destroy());

  it('records game suggestion', () => {
    env = makeEnv();
    const ws = connectPlayer(env, 'Alice');
    const playerId = getPlayerId(ws);
    ws.emit('message', JSON.stringify({ type: 'SUGGEST_GAME', gameType: 'uno' }));
    expect(env.room.gameSuggestions.get(playerId)).toBe('uno');
  });

  it('returns ERROR if gameType missing', () => {
    env = makeEnv();
    const ws = connectPlayer(env, 'Alice');
    ws.emit('message', JSON.stringify({ type: 'SUGGEST_GAME' }));
    const err = ws._sent.find(m => m.type === 'ERROR' && /gameType required/i.test(m.message));
    expect(err).toBeDefined();
  });
});

// -----------------------------------------------------------------------
// Message dispatch — unknown type
// -----------------------------------------------------------------------
describe('ws-adapter - message dispatch', () => {
  let env;
  afterEach(() => env.manager.destroy());

  it('returns ERROR for unknown message type', () => {
    env = makeEnv();
    const ws = connectPlayer(env, 'Alice');
    ws.emit('message', JSON.stringify({ type: 'TOTALLY_UNKNOWN' }));
    const err = ws._sent.find(m => m.type === 'ERROR' && /unknown message type/i.test(m.message));
    expect(err).toBeDefined();
  });

  it('returns ERROR for invalid JSON', () => {
    env = makeEnv();
    const ws = makeFakeWs(env.room.code, 'player');
    fakeWss.emit('connection', ws, makeFakeReq(`/ws/player/${env.room.code}`));
    ws.emit('message', 'not-valid-json{{{');
    const err = ws._sent.find(m => m.type === 'ERROR' && /invalid json/i.test(m.message));
    expect(err).toBeDefined();
  });

  it('returns ERROR for message missing type', () => {
    env = makeEnv();
    const ws = makeFakeWs(env.room.code, 'player');
    fakeWss.emit('connection', ws, makeFakeReq(`/ws/player/${env.room.code}`));
    ws.emit('message', JSON.stringify({ data: 'no type here' }));
    const err = ws._sent.find(m => m.type === 'ERROR' && /missing message type/i.test(m.message));
    expect(err).toBeDefined();
  });
});

// -----------------------------------------------------------------------
// Rate limiting
// -----------------------------------------------------------------------
describe('ws-adapter - rate limiting', () => {
  let env;
  afterEach(() => {
    vi.useRealTimers();
    env.manager.destroy();
  });

  it('allows up to RATE_LIMIT_MAX (30) messages per second', () => {
    vi.useFakeTimers();
    env = makeEnv();
    const ws = connectPlayer(env, 'Alice');

    let errors = 0;
    // Send 35 messages — first 30 should pass, rest should be rate-limited
    for (let i = 0; i < 35; i++) {
      ws.emit('message', JSON.stringify({ type: 'SUGGEST_GAME', gameType: 'uno' }));
    }
    errors = ws._sent.filter(m => m.type === 'ERROR' && /rate limit/i.test(m.message)).length;
    expect(errors).toBeGreaterThan(0);
  });

  it('rate limit resets after the window expires', () => {
    vi.useFakeTimers();
    env = makeEnv();
    const ws = connectPlayer(env, 'Alice');

    // Saturate the rate limit
    for (let i = 0; i < 31; i++) {
      ws.emit('message', JSON.stringify({ type: 'SUGGEST_GAME', gameType: 'uno' }));
    }
    const errsBefore = ws._sent.filter(m => m.type === 'ERROR' && /rate limit/i.test(m.message)).length;
    expect(errsBefore).toBeGreaterThan(0);

    // Advance past the 1-second window
    vi.advanceTimersByTime(1100);

    // Should now accept messages again — send one more
    ws.emit('message', JSON.stringify({ type: 'SUGGEST_GAME', gameType: 'uno' }));
    const errsAfter = ws._sent.filter(m => m.type === 'ERROR' && /rate limit/i.test(m.message)).length;
    // No new rate-limit errors were added after the window reset
    expect(errsAfter).toBe(errsBefore);
  });

  it('chat rate limit restricts to CHAT_RATE_MAX (3) per 5 seconds', () => {
    vi.useFakeTimers();
    env = makeEnv();
    const ws = connectPlayer(env, 'Alice');

    // Send 5 chat messages in a row — 4th and 5th should be rate-limited
    for (let i = 0; i < 5; i++) {
      ws.emit('message', JSON.stringify({ type: 'CHAT_MESSAGE', text: `msg ${i}` }));
    }
    const chatErrors = ws._sent.filter(
      m => m.type === 'ERROR' && /chat rate limit/i.test(m.message)
    ).length;
    expect(chatErrors).toBeGreaterThan(0);
  });
});

// -----------------------------------------------------------------------
// Reconnection grace period
// -----------------------------------------------------------------------
describe('ws-adapter - reconnection grace period', () => {
  let env;
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    env.manager.destroy();
  });

  it('player marked as disconnected immediately on close, not removed', () => {
    env = makeEnv();
    const ws = connectPlayer(env, 'Alice');
    const playerId = getPlayerId(ws);
    ws.emit('close');

    const player = env.room.players.get(playerId);
    expect(player).toBeDefined();
    expect(player.connected).toBe(false);
  });

  it('player still in room during 30-second grace window', () => {
    env = makeEnv();
    const ws = connectPlayer(env, 'Alice');
    const playerId = getPlayerId(ws);
    ws.emit('close');

    vi.advanceTimersByTime(15_000); // half the grace period
    expect(env.room.players.has(playerId)).toBe(true);
  });

  it('player removed after 30-second grace period expires', () => {
    env = makeEnv();
    const ws = connectPlayer(env, 'Alice');
    const playerId = getPlayerId(ws);
    ws.emit('close');

    vi.advanceTimersByTime(31_000); // past the grace period
    expect(env.room.players.has(playerId)).toBe(false);
  });

  it('reconnect before grace period cancels removal', () => {
    env = makeEnv();
    const ws1 = connectPlayer(env, 'Alice');
    const playerId = getPlayerId(ws1);
    const token = getReconnectToken(ws1);
    ws1.emit('close');

    // Reconnect within the 30-second window using the reconnect token
    vi.advanceTimersByTime(15_000);
    reconnectPlayer(env, token);

    // Advance past the original grace period deadline
    vi.advanceTimersByTime(20_000);

    // Player should still be in the room (grace timer was cancelled)
    expect(env.room.players.has(playerId)).toBe(true);
    expect(env.room.players.get(playerId).connected).toBe(true);
  });

  it('broadcasts LOBBY_UPDATE when player disconnects', () => {
    env = makeEnv();
    // Connect a second player to observe broadcast
    const ws1 = connectPlayer(env, 'Alice');
    const ws2 = connectPlayer(env, 'Bob');
    const sentBefore = ws2._sent.length;

    ws1.emit('close');

    const updates = ws2._sent.slice(sentBefore).filter(m => m.type === 'LOBBY_UPDATE');
    expect(updates.length).toBeGreaterThan(0);
  });

  it('broadcasts LOBBY_UPDATE when player is removed after grace period', () => {
    env = makeEnv();
    const ws1 = connectPlayer(env, 'Alice');
    const ws2 = connectPlayer(env, 'Bob');
    ws1.emit('close');

    const sentBefore = ws2._sent.length;
    vi.advanceTimersByTime(31_000);

    const updates = ws2._sent.slice(sentBefore).filter(m => m.type === 'LOBBY_UPDATE');
    expect(updates.length).toBeGreaterThan(0);
  });
});

// -----------------------------------------------------------------------
// GAME_ACTION dispatch
// -----------------------------------------------------------------------
describe('ws-adapter - GAME_ACTION', () => {
  let env;
  afterEach(() => env.manager.destroy());

  it('returns ERROR when no game is running', () => {
    env = makeEnv();
    const ws = connectPlayer(env, 'Alice');
    ws.emit('message', JSON.stringify({
      type: 'GAME_ACTION',
      action: { type: 'increment' },
    }));
    const err = ws._sent.find(m => m.type === 'ERROR' && /no game running/i.test(m.message));
    expect(err).toBeDefined();
  });

  it('returns ERROR when action type is missing', () => {
    env = makeEnv();
    const ws = connectPlayer(env, 'Alice');
    ws.emit('message', JSON.stringify({
      type: 'GAME_ACTION',
      action: {},
    }));
    const err = ws._sent.find(m => m.type === 'ERROR');
    expect(err).toBeDefined();
  });

  it('processes a valid game action and sends GAME_STATE', async () => {
    env = makeEnv();
    const ws = connectPlayer(env, 'Alice');
    connectPlayer(env, 'Bob');

    // Start hilow directly on the room
    await env.room.startGame('hilow', {});

    // Send a move (whoever may guess, the update still reaches the sender)
    ws.emit('message', JSON.stringify({
      type: 'GAME_ACTION',
      action: { type: 'guess', direction: 'higher' },
    }));

    const gameStates = ws._sent.filter(m => m.type === 'GAME_STATE');
    expect(gameStates.length).toBeGreaterThan(0);
  });
});

// -----------------------------------------------------------------------
// Phase timers (quiz): each phase lasts its full duration, the next phase is
// scheduled automatically, and the game ends on its last timer.
// -----------------------------------------------------------------------
describe('ws-adapter - quiz phase timers', () => {
  let env;
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    env.manager.destroy();
    vi.useRealTimers();
  });

  const Q = (id) => ({ id, question: id + '?', correct_answer: 'A', incorrect_answers: ['B', 'C', 'D'], category: 'Test', difficulty: 'easy' });
  const phaseOf = (ws) => ws._sent.filter(m => m.type === 'GAME_STATE').at(-1)?.phase;

  it('never starts twice while a quiz is being prepared', async () => {
    let answer;
    fetchQuestions.mockImplementation(() => new Promise(resolve => { answer = resolve; }));
    env = makeEnv();
    const ws = connectPlayer(env, 'Alice');
    await startByVote(env, [ws], 'quiz', { questionCount: 1 });
    expect(env.room.startingGame).toBe(true);
    expect(ws._sent.at(-1).state).toMatchObject({ starting: true, countdown: null });

    ws.emit('message', JSON.stringify({ type: 'SUGGEST_GAME', gameType: 'gin-rummy' }));
    ws.emit('message', JSON.stringify({ type: 'START_NOW' }));
    connectPlayer(env, 'Bob');
    await vi.advanceTimersByTimeAsync(35_000);
    answer({ ok: true, questions: [Q('q1')] });
    await vi.advanceTimersByTimeAsync(0);
    expect(ws._sent.filter(m => m.type === 'MINI_GAME_STARTING')).toHaveLength(1);
    expect(env.room.gameType).toBe('quiz');
    expect(env.room.startingGame).toBe(false);
  });

  it('tells everyone when a start fails, and waits for new votes instead of retrying', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    fetchQuestions.mockResolvedValue({ ok: false, error: { message: 'down' } });
    env = makeEnv();
    const a = connectPlayer(env, 'Alice');
    const b = connectPlayer(env, 'Bob');
    await startByVote(env, [a, b], 'quiz', { questionCount: 1 });
    for (const ws of [a, b]) expect(ws._sent.filter(m => m.startFailed)).toHaveLength(1);
    expect(a._sent.at(-1).state).toMatchObject({ starting: false, countdown: null, vote: { voted: 0, total: 2 } });

    fetchQuestions.mockClear();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(fetchQuestions).not.toHaveBeenCalled();

    fetchQuestions.mockResolvedValue({ ok: true, questions: [Q('q1')] });
    await startByVote(env, [a, b], 'quiz', { questionCount: 1 });
    expect(a._sent.filter(m => m.type === 'MINI_GAME_STARTING')).toHaveLength(1);
    logged.mockRestore();
  });

  it('does not let a phone cut a phase short', async () => {
    fetchQuestions.mockResolvedValue({ ok: true, questions: [Q('q1')] });
    env = makeEnv();
    const ws = connectPlayer(env, 'Alice');
    await startByVote(env, [ws], 'quiz', { questionCount: 1 });
    ws.emit('message', JSON.stringify({ type: 'GAME_ACTION', action: { type: 'timerExpired', phase: 'countdown' } }));
    expect(env.room.game.state.phase).toBe('countdown');
  });

  it('runs a quiz to the end on timers alone', async () => {
    fetchQuestions.mockResolvedValue({ ok: true, questions: [Q('q1'), Q('q2')] });
    env = makeEnv();
    const ws = connectPlayer(env, 'Alice');
    await startByVote(env, [ws], 'quiz', { questionCount: 2 });
    await vi.advanceTimersByTimeAsync(0);
    expect(phaseOf(ws)).toBe('countdown');

    // Countdown must last its full 3 s (regression: timers once fired after 0 ms)
    await vi.advanceTimersByTimeAsync(4999);
    expect(phaseOf(ws)).toBe('countdown');
    await vi.advanceTimersByTimeAsync(1);
    expect(phaseOf(ws)).toBe('question');
    ws.emit('message', JSON.stringify({ type: 'GAME_ACTION', action: { type: 'answer', answerId: 'A' } }));

    // Everyone (Alice) has answered: a second later comes the reveal, not after the full 15 s
    expect(phaseOf(ws)).toBe('locked');
    await vi.advanceTimersByTimeAsync(999);
    expect(phaseOf(ws)).toBe('locked');
    await vi.advanceTimersByTimeAsync(1);
    expect(phaseOf(ws)).toBe('reveal');
    await vi.advanceTimersByTimeAsync(7500);
    expect(phaseOf(ws)).toBe('between');
    await vi.advanceTimersByTimeAsync(5000);
    expect(phaseOf(ws)).toBe('question');
    expect(ws._sent.filter(m => m.type === 'GAME_STATE').at(-1).currentQuestion).toBe(1);

    // Last reveal ends the game and returns the room to the lobby
    await vi.advanceTimersByTimeAsync(15000 + 7500);
    expect(phaseOf(ws)).toBe('finished');
    expect(env.room.game).toBeNull();
    const lobby = ws._sent.filter(m => m.type === 'LOBBY_UPDATE').at(-1);
    expect(lobby.state.gameRunning).toBe(false);
    expect(lobby.state.players[0].sessionScore).toBeGreaterThan(0);
  });
});

describe('ws-adapter - broken timer step', () => {
  let env;
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    env.manager.destroy();
    vi.useRealTimers();
  });

  it('stops the game and returns to the lobby instead of freezing', async () => {
    fetchQuestions.mockResolvedValue({ ok: true, questions: [{ id: 'q1', question: '?', correct_answer: 'A', incorrect_answers: ['B', 'C', 'D'], category: 'T', difficulty: 'easy' }] });
    env = makeEnv();
    const ws = connectPlayer(env, 'Alice');
    await startByVote(env, [ws], 'quiz', { questionCount: 1 });
    await vi.advanceTimersByTimeAsync(5000); // -> question
    // Corrupt the state so the question timer throws (as an empty quiz used to)
    env.room.game = { ...env.room.game, state: { ...env.room.game.state, questions: [] } };
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    await vi.advanceTimersByTimeAsync(15000);

    expect(env.room.game).toBeNull();
    expect(ws._sent.some(m => m.type === 'ERROR' && /stopped/.test(m.message))).toBe(true);
    expect(ws._sent.filter(m => m.type === 'LOBBY_UPDATE').at(-1).state.gameRunning).toBe(false);
    errorSpy.mockRestore();
  });
});

describe('ws-adapter - countdown timing', () => {
  let env;
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    env.manager.destroy();
    vi.useRealTimers();
  });

  const lastState = (ws) => ws._sent.filter(m => m.type === 'GAME_STATE').at(-1);

  it('Music Quiz questions last 20 s and every state carries the time left', async () => {
    env = makeEnv();
    const ws = connectPlayer(env, 'Alice');
    const slow = connectPlayer(env, 'Bob');   // never answers, so the full clock runs
    await startByVote(env, [ws, slow], 'music-quiz', { questionCount: 2 });
    await vi.advanceTimersByTimeAsync(0);
    expect(lastState(ws)).toMatchObject({ phase: 'countdown', timeLeft: 5, timeTotal: 5 });

    await vi.advanceTimersByTimeAsync(5000);
    expect(lastState(ws)).toMatchObject({ phase: 'question', timeLeft: 20, timeTotal: 20 });

    // Answering after 10 s: the update carries ~10 s left (the timer is not restarted)
    await vi.advanceTimersByTimeAsync(10000);
    const q = lastState(ws).question;
    ws.emit('message', JSON.stringify({ type: 'GAME_ACTION', action: { type: 'answer', answerId: q.answers[0] } }));
    expect(lastState(ws)).toMatchObject({ phase: 'question', timeLeft: 10, timeTotal: 20 });

    await vi.advanceTimersByTimeAsync(9900);
    expect(lastState(ws).phase).toBe('question');
    await vi.advanceTimersByTimeAsync(100);
    expect(lastState(ws)).toMatchObject({ phase: 'reveal', timeLeft: 7.5, timeTotal: 7.5 });
  });

  it('trivia questions keep 15 s', async () => {
    fetchQuestions.mockResolvedValue({ ok: true, questions: [{ id: 'q1', question: '?', correct_answer: 'A', incorrect_answers: ['B', 'C', 'D'], category: 'T', difficulty: 'easy' }] });
    env = makeEnv();
    const ws = connectPlayer(env, 'Alice');
    await startByVote(env, [ws], 'quiz', { questionCount: 1 });
    await vi.advanceTimersByTimeAsync(5000);
    expect(lastState(ws)).toMatchObject({ phase: 'question', timeLeft: 15, timeTotal: 15 });
  });
});

// -----------------------------------------------------------------------
// AI seats (solo card games)
// -----------------------------------------------------------------------
import { nextBotAction } from '../../src/engine/bots/index.js';

describe('ws-adapter - AI opponents for a lone player', () => {
  let env;
  afterEach(() => { vi.useRealTimers(); env.manager.destroy(); });

  it('plays Gin Rummy against one AI seat to the end and scores only the person', async () => {
    vi.useFakeTimers();
    env = makeEnv();
    const ws = connectPlayer(env, 'Alice');
    const me = getPlayerId(ws);
    await startByVote(env, [ws], 'gin-rummy', { targetScore: 40 });
    return vi.waitFor(() => expect(env.room.game).not.toBeNull()).then(() => {
      const start = ws._sent.find(m => m.type === 'GAME_STATE');
      expect(start.playerNames.bot_1).toBe('Nova-7');
      expect(env.room.game.state.players).toEqual([me, 'bot_1']);

      // Alice plays like the bot would; the AI seat moves on its own timer.
      for (let step = 0; step < 5000 && env.room.game; step++) {
        const s = env.room.game.state;
        const mine = nextBotAction('gin-rummy', s, [me]);
        if (mine) {
          const { playerId, ...action } = mine;
          ws.emit('message', JSON.stringify({ type: 'GAME_ACTION', action }));
        } else if (s.phase === 'scoring') {
          ws.emit('message', JSON.stringify({ type: 'GAME_ACTION', action: { type: 'nextHand' } }));
        } else {
          vi.advanceTimersByTime(1200);
        }
      }
      expect(env.room.game).toBeNull();
      expect(env.room.bots).toEqual([]);
      const lobby = ws._sent.filter(m => m.type === 'LOBBY_UPDATE').at(-1).state;
      expect(lobby.players.map(p => p.playerId)).toEqual([me]);
      expect(lobby.players[0].sessionScore).toBeGreaterThanOrEqual(0);
    });
  });

  it('offers Palace with 1-4 AI seats to one player and stops the AI on surrender', async () => {
    vi.useFakeTimers();
    env = makeEnv();
    const ws = connectPlayer(env, 'Alice');
    expect(env.room.availableGames().find(g => g.type === 'card-palace')?.vsAi).toBe(true);
    await startByVote(env, [ws], 'shithead', { bots: 9 });
    await vi.waitFor(() => expect(env.room.game).not.toBeNull());
    expect(env.room.bots.map(b => b.playerId)).toEqual(['bot_1', 'bot_2', 'bot_3', 'bot_4']);

    ws.emit('message', JSON.stringify({ type: 'SURRENDER' }));
    expect(env.room.game).toBeNull();
    const count = ws._sent.length;
    vi.advanceTimersByTime(5000);
    expect(ws._sent.length).toBe(count);
  });

  it('adds no AI seats once a second person is in the room', async () => {
    vi.useFakeTimers();
    env = makeEnv();
    const a = connectPlayer(env, 'Alice');
    const b = connectPlayer(env, 'Bob');
    await startByVote(env, [a, b], 'shithead', { bots: 2 });
    await vi.waitFor(() => expect(env.room.game).not.toBeNull());
    expect(env.room.bots).toEqual([]);
    expect(env.room.game.state.players).toHaveLength(2);
  });

  it('emits a 3-second ROUND_COUNTDOWN on start for non-quiz games and pauses bots until it ends', async () => {
    vi.useFakeTimers();
    env = makeEnv();
    const ws = connectPlayer(env, 'Alice');
    await startByVote(env, [ws], 'shithead', { bots: 1 });
    await vi.waitFor(() => expect(env.room.game).not.toBeNull());

    const startCd = ws._sent.find(m => m.type === 'ROUND_COUNTDOWN');
    expect(startCd).toMatchObject({ type: 'ROUND_COUNTDOWN', seconds: 3, round: 1, gameType: 'shithead' });

    // Bot swap must wait until the 3-second countdown finishes.
    vi.advanceTimersByTime(2500);
    expect(ws._sent.some(m => m.type === 'ROUND_COUNTDOWN_END')).toBe(false);
    expect(env.room.game.state.swapConfirmed.bot_1).toBe(false);

    vi.advanceTimersByTime(600);
    expect(ws._sent.some(m => m.type === 'ROUND_COUNTDOWN_END')).toBe(true);
    vi.advanceTimersByTime(3000);
    expect(env.room.game.state.swapConfirmed.bot_1).toBe(true);
  });

  it('does not emit ROUND_COUNTDOWN for quiz (which has its own countdown phase)', async () => {
    vi.useFakeTimers();
    fetchQuestions.mockResolvedValue({ ok: true, questions: [{ id: 'q1', question: '?', correct_answer: 'A', incorrect_answers: ['B', 'C', 'D'], category: 'T', difficulty: 'easy' }] });
    env = makeEnv();
    const ws = connectPlayer(env, 'Alice');
    await startByVote(env, [ws], 'quiz', { questionCount: 1 });
    await vi.waitFor(() => expect(env.room.game).not.toBeNull());
    expect(ws._sent.some(m => m.type === 'ROUND_COUNTDOWN')).toBe(false);
  });

  it('does not emit ROUND_COUNTDOWN for blackjack or texas-holdem on start or new hand', async () => {
    vi.useFakeTimers();
    env = makeEnv();
    const a = connectPlayer(env, 'Alice');
    const b = connectPlayer(env, 'Bob');

    await startByVote(env, [a, b], 'blackjack');
    await vi.advanceTimersByTimeAsync(50);
    expect(env.room.game).not.toBeNull();
    expect(a._sent.some(m => m.type === 'ROUND_COUNTDOWN')).toBe(false);

    // Advance blackjack from settled -> round 2
    env.room.game.state = { ...env.room.game.state, phase: 'settled', round: 1, maxRounds: 5 };
    a._sent.length = 0;
    a.emit('message', JSON.stringify({ type: 'GAME_ACTION', action: { type: 'nextRound' } }));
    expect(env.room.game.state.round).toBe(2);
    expect(a._sent.some(m => m.type === 'ROUND_COUNTDOWN')).toBe(false);

    // Switch to texas-holdem and advance from showdown -> hand 2
    env.room.endGame();
    a._sent.length = 0;
    await startByVote(env, [a, b], 'texas-holdem');
    await vi.advanceTimersByTimeAsync(50);
    expect(env.room.game).not.toBeNull();
    expect(a._sent.some(m => m.type === 'ROUND_COUNTDOWN')).toBe(false);

    env.room.game.state = { ...env.room.game.state, phase: 'showdown', handNumber: 1, maxHands: 5 };
    a._sent.length = 0;
    b.emit('message', JSON.stringify({ type: 'GAME_ACTION', action: { type: 'nextHand' } }));
    expect(env.room.game.state.handNumber).toBe(2);
    expect(a._sent.some(m => m.type === 'ROUND_COUNTDOWN')).toBe(false);
  });

  it('Blackjack and Hold\'em go on by themselves 30 seconds after a round', async () => {
    vi.useFakeTimers();
    env = makeEnv();
    const a = connectPlayer(env, 'Alice');
    const b = connectPlayer(env, 'Bob');
    for (const [game, phase, counter, ready] of [['blackjack', 'settled', 'round', 'readyNextRound'], ['texas-holdem', 'showdown', 'handNumber', 'readyNextHand']]) {
      await startByVote(env, [a, b], game);
      env.room.game.state = { ...env.room.game.state, phase, [counter]: 1 };
      a.emit('message', JSON.stringify({ type: 'GAME_ACTION', action: { type: ready } }));   // Bob is idle
      expect(a._sent.filter(m => m.type === 'GAME_STATE').at(-1).timeLeft).toBe(30);
      await vi.advanceTimersByTimeAsync(29_999);
      expect(env.room.game.state[counter]).toBe(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(env.room.game.state[counter]).toBe(2);
      env.room.endGame();
    }
  });

  it('lets the one who is left start when the other player dropped off', async () => {
    vi.useFakeTimers();
    env = makeEnv();
    const a = connectPlayer(env, 'Alice');
    const b = connectPlayer(env, 'Bob');
    a.emit('message', JSON.stringify({ type: 'SUGGEST_GAME', gameType: 'shithead' }));
    expect(a._sent.at(-1).state.countdown).toBeNull();
    b.emit('close');
    expect(a._sent.at(-1).state).toMatchObject({ countdown: null, vote: { voted: 1, total: 1 } });
    a.emit('message', JSON.stringify({ type: 'START_NOW' }));
    await vi.advanceTimersByTimeAsync(0);
    expect(env.room.game).not.toBeNull();
  });

  it('deals the next Gin Rummy hand without a countdown', async () => {
    vi.useFakeTimers();
    env = makeEnv();
    const a = connectPlayer(env, 'Alice');
    const b = connectPlayer(env, 'Bob');
    const p1 = getPlayerId(a);
    const p2 = getPlayerId(b);
    await startByVote(env, [a, b], 'gin-rummy', { targetScore: 100 });
    await vi.waitFor(() => expect(env.room.game).not.toBeNull());
    vi.advanceTimersByTime(3000);

    // Put game into scoring and trigger nextHand
    env.room.game = {
      ...env.room.game,
      state: {
        ...env.room.game.state,
        phase: 'scoring',
        handNumber: 1,
        handResult: { winner: p1, type: 'knock', points: 10 },
        cumulative: { [p1]: 10, [p2]: 0 },
        boxes: { [p1]: 1, [p2]: 0 },
      },
    };
    a._sent.length = 0;
    a.emit('message', JSON.stringify({ type: 'GAME_ACTION', action: { type: 'nextHand' } }));
    expect(env.room.game.state.handNumber).toBe(2);
    expect(a._sent.some(m => m.type === 'ROUND_COUNTDOWN')).toBe(false); // the TV sweeps the table and deals itself
  });

  it('allows a joined player to change their nickname via SET_USERNAME', () => {
    env = makeEnv();
    const a = connectPlayer(env, 'Alice');
    const b = connectPlayer(env, 'Bob');
    a._sent.length = 0;
    b._sent.length = 0;

    a.emit('message', JSON.stringify({ type: 'SET_USERNAME', username: '  <b>Ali</b>ce2  ' }));
    expect(a._sent.find(m => m.type === 'USERNAME_OK')).toMatchObject({ type: 'USERNAME_OK', username: 'Alice2' });
    const lobby = b._sent.find(m => m.type === 'LOBBY_UPDATE');
    expect(lobby.state.players.find(p => p.username === 'Alice2')).toBeTruthy();

    a._sent.length = 0;
    a.emit('message', JSON.stringify({ type: 'SET_USERNAME', username: '   ' }));
    expect(a._sent.find(m => m.type === 'ERROR')).toMatchObject({ type: 'ERROR', message: 'Nickname cannot be empty' });
  });

  it('ends solo + AI game on SURRENDER and lets the player immediately start a new game', async () => {
    vi.useFakeTimers();
    env = makeEnv();
    const host = makeFakeWs();
    env.wss.emit('connection', host, makeFakeReq(`/ws/host/${env.room.code}`));
    const a = connectPlayer(env, 'Alice');

    await startByVote(env, [a], 'shithead', { bots: 2 });
    await vi.advanceTimersByTimeAsync(3500);
    expect(env.room.game).not.toBeNull();
    expect(env.room.bots.length).toBe(2);

    a._sent.length = 0;
    host._sent.length = 0;
    a.emit('message', JSON.stringify({ type: 'SURRENDER' }));

    expect(env.room.game).toBeNull();
    expect(env.room.bots).toEqual([]);
    expect(a._sent.some(m => m.type === 'SURRENDER_LOBBY')).toBe(true);
    expect(host._sent.some(m => m.type === 'SURRENDER_LOBBY')).toBe(true);
    expect(a._sent.some(m => m.type === 'LOBBY_UPDATE')).toBe(true);

    // Player can immediately choose and start a new game in the lobby
    a.emit('message', JSON.stringify({ type: 'SUGGEST_GAME', gameType: 'gin-rummy' }));
    a.emit('message', JSON.stringify({ type: 'START_NOW' }));
    await vi.advanceTimersByTimeAsync(50);
    expect(env.room.game).not.toBeNull();
    expect(env.room.gameType).toBe('gin-rummy');
  });

  it('ends the game automatically when the last active human disconnects leaving only AI (even if another surrendered)', async () => {
    vi.useFakeTimers();
    env = makeEnv();
    const host = makeFakeWs();
    env.wss.emit('connection', host, makeFakeReq(`/ws/host/${env.room.code}`));
    const a = connectPlayer(env, 'Alice');
    const b = connectPlayer(env, 'Bob');

    // Start a game with 2 humans; force a bot seat to simulate mixed human+AI field
    await startByVote(env, [a, b], 'shithead');
    await vi.advanceTimersByTimeAsync(50);
    env.room.bots = [{ playerId: 'bot_1', username: 'Bot 1', avatar: '🤖' }];

    // Alice surrenders and returns to lobby while Bob is still playing
    a.emit('message', JSON.stringify({ type: 'SURRENDER' }));
    expect(env.room.game).not.toBeNull();
    expect(env.room.surrendered.size).toBe(1);

    // Bob disconnects; after short grace period only AI + surrendered Alice remain -> game ends
    host._sent.length = 0;
    a._sent.length = 0;
    b.emit('close');
    await vi.advanceTimersByTimeAsync(5500);

    expect(env.room.game).toBeNull();
    expect(env.room.bots).toEqual([]);
    expect(host._sent.some(m => m.type === 'SURRENDER_LOBBY')).toBe(true);
    expect(a._sent.some(m => m.type === 'SURRENDER_LOBBY')).toBe(true);
  });
});

// -----------------------------------------------------------------------
// The TV closes the room
// -----------------------------------------------------------------------
describe('ws-adapter - the last TV leaving closes the room', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  function connectTv(env) {
    const ws = makeFakeWs(env.room.code, 'host');
    fakeWss.emit('connection', ws, makeFakeReq(`/ws/host/${env.room.code}`));
    return ws;
  }
  const isOpen = env => env.manager.getRoom(env.room.code) === env.room;
  const types = ws => ws._sent.map(m => m.type);

  it('warns the phones, then ends the game and disconnects them', async () => {
    const env = makeEnv();
    const tv = connectTv(env);
    const phones = [connectPlayer(env, 'Ada'), connectPlayer(env, 'Bo')];
    await startByVote(env, phones, 'shithead');
    expect(env.room.game).toBeTruthy();

    tv.emit('close');
    await vi.advanceTimersByTimeAsync(5_000);
    expect(phones.every(ws => ws._sent.some(m => m.type === 'TV_GONE' && m.closesIn === 15))).toBe(true);
    await vi.advanceTimersByTimeAsync(14_000);
    expect(isOpen(env)).toBe(true);
    await vi.advanceTimersByTimeAsync(1_500);
    expect(isOpen(env)).toBe(false);
    expect(env.room.game).toBeNull();
    for (const ws of phones) expect(ws.close).toHaveBeenCalledWith(4004, 'The TV closed the room');
  });

  it('lets the TV end a Runner race itself, and refuses the same report from a phone', async () => {
    const env = makeEnv();
    const tv = connectTv(env);
    const phones = [connectPlayer(env, 'Ada'), connectPlayer(env, 'Bo')];
    await startByVote(env, phones, 'runner');
    expect(env.room.game.state.phase).toBe('playing');
    const ids = phones.map(getPlayerId);
    const report = winnerId => JSON.stringify({ type: 'GAME_ACTION', action: { type: 'reportRaceEnd', winnerId, scores: { [ids[0]]: 300, [ids[1]]: 900 }, stats: {} } });

    phones[0].emit('message', report(ids[0]));
    expect(env.room.game.state.phase).toBe('playing');
    expect(phones[0]._sent.at(-1)).toMatchObject({ type: 'ERROR', message: 'Unknown action: reportRaceEnd' });

    tv.emit('message', report(ids[1]));
    expect(env.room.game).toBeNull();
    const over = phones[1]._sent.filter(m => m.type === 'GAME_STATE' || m.type === 'GAME_OVER').at(-1);
    expect(over.winner).toBe(ids[1]);
    tv.emit('message', report(ids[1]));
    expect(types(tv).filter(t => t === 'ERROR')).toEqual([]);
  });

  it('ends a Runner race nobody reported, from the last checkpoint, after race time + 90 s', async () => {
    const env = makeEnv();
    const tv = connectTv(env);
    const phones = [connectPlayer(env, 'Ada'), connectPlayer(env, 'Bo')];
    await startByVote(env, phones, 'runner');
    const ids = phones.map(getPlayerId);
    expect(env.room.game.state.phaseDurations).toEqual({ playing: 170_000 });

    // The TV's checkpoints do not push the deadline forward
    await vi.advanceTimersByTimeAsync(100_000);
    tv.emit('message', JSON.stringify({ type: 'GAME_ACTION', action: { type: 'raceProgress', seq: 1, distance: 900, scores: { [ids[0]]: 300, [ids[1]]: 900 }, stats: {} } }));
    expect(env.room.game.state.progress).toEqual({ seq: 1, distance: 900 });
    expect(phones[0]._sent.at(-1)).toMatchObject({ type: 'GAME_STATE', phase: 'playing', scores: { [ids[1]]: 900 } });
    await vi.advanceTimersByTimeAsync(69_000);
    expect(env.room.game.state.phase).toBe('playing');

    await vi.advanceTimersByTimeAsync(1_000);
    expect(env.room.game).toBeNull();
    for (const phone of phones) {
      const over = phone._sent.filter(m => m.type === 'GAME_STATE').at(-1);
      expect(over).toMatchObject({ phase: 'finished', winner: ids[1], reason: 'timeout', ranking: [ids[1], ids[0]] });
    }
    expect(tv._sent.filter(m => m.type === 'GAME_STATE').at(-1)).toMatchObject({ phase: 'finished', winner: ids[1], reason: 'timeout' });
    expect(types(tv).filter(t => t === 'ERROR')).toEqual([]);
  });

  it('leaves no Runner timer behind once the TV has reported the result', async () => {
    const env = makeEnv();
    const tv = connectTv(env);
    const phones = [connectPlayer(env, 'Ada'), connectPlayer(env, 'Bo')];
    await startByVote(env, phones, 'runner');
    const ids = phones.map(getPlayerId);
    await vi.advanceTimersByTimeAsync(80_000);
    tv.emit('message', JSON.stringify({ type: 'GAME_ACTION', action: { type: 'reportRaceEnd', scores: { [ids[0]]: 4200, [ids[1]]: 3100 }, stats: {} } }));
    expect(env.room.game).toBeNull();
    expect(phones[1]._sent.filter(m => m.type === 'GAME_STATE').at(-1)).toMatchObject({ phase: 'finished', winner: ids[0], reason: 'line' });

    const sentBefore = [tv, ...phones].map(ws => ws._sent.length);
    await vi.advanceTimersByTimeAsync(200_000);
    expect(env.room.game).toBeNull();
    for (const ws of [tv, ...phones]) {
      expect(ws._sent.filter(m => m.type === 'GAME_STATE' && m.reason === 'timeout')).toEqual([]);
      expect(types(ws)).not.toContain('ERROR');
    }
    expect([tv, ...phones].map(ws => ws._sent.filter(m => m.type === 'GAME_STATE').length))
      .toEqual([tv, ...phones].map((ws, i) => ws._sent.slice(0, sentBefore[i]).filter(m => m.type === 'GAME_STATE').length));
  });

  it('keeps the room when the TV comes back in time, and counts from zero the next time', async () => {
    const env = makeEnv();
    const phone = connectPlayer(env, 'Ada');
    connectTv(env).emit('close');
    await vi.advanceTimersByTimeAsync(15_000);
    const back = connectTv(env);
    expect(types(phone)).toContain('TV_BACK');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(isOpen(env)).toBe(true);
    back.emit('close');
    await vi.advanceTimersByTimeAsync(15_000);
    expect(isOpen(env)).toBe(true);
    await vi.advanceTimersByTimeAsync(6_000);
    expect(isOpen(env)).toBe(false);
  });

  it('says nothing to the phones about a quick refresh', async () => {
    const env = makeEnv();
    const phone = connectPlayer(env, 'Ada');
    connectTv(env).emit('close');
    await vi.advanceTimersByTimeAsync(3_000);
    connectTv(env);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(isOpen(env)).toBe(true);
    expect(types(phone)).not.toContain('TV_GONE');
    expect(types(phone)).not.toContain('TV_BACK');
  });

  it('leaves for a TV that went Home, even when its app is frozen and never answers', async () => {
    const env = makeEnv();
    const phone = connectPlayer(env, 'Ada');
    const tv = connectTv(env);
    const hide = hidden => tv.emit('message', JSON.stringify({ type: 'TV_HIDDEN', hidden }));
    hide(true);
    await vi.advanceTimersByTimeAsync(50_000);
    hide(false);
    tv.emit('pong');
    await vi.advanceTimersByTimeAsync(25_000);
    expect(isOpen(env)).toBe(true);
    expect(tv.close).not.toHaveBeenCalled();

    hide(true);
    await vi.advanceTimersByTimeAsync(59_000);
    expect(tv.close).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2_000);
    expect(tv.close).toHaveBeenCalledWith(4005, expect.any(String));
    await vi.advanceTimersByTimeAsync(20_000);
    expect(isOpen(env)).toBe(false);
    expect(phone.close).toHaveBeenCalledWith(4004, 'The TV closed the room');
  });

  it('keeps the room for a TV that comes back from Home late, and ignores a phone that says it is hidden', async () => {
    const env = makeEnv();
    const phone = connectPlayer(env, 'Ada');
    const tv = connectTv(env);
    phone.emit('message', JSON.stringify({ type: 'TV_HIDDEN', hidden: true }));
    tv.emit('message', JSON.stringify({ type: 'TV_HIDDEN', hidden: true }));
    await vi.advanceTimersByTimeAsync(70_000);
    connectTv(env);
    tv.emit('close');   // the old connection ends only now
    await vi.advanceTimersByTimeAsync(40_000);
    expect(isOpen(env)).toBe(true);
    expect(phone.close).not.toHaveBeenCalled();
  });

  it('keeps a room with a second TV, a pot room, and a room that never had a TV', async () => {
    const second = makeEnv();
    const tv = connectTv(second);
    connectTv(second);
    const phone = connectPlayer(second, 'Ada');
    tv.emit('close');
    await vi.advanceTimersByTimeAsync(30_000);
    expect(isOpen(second)).toBe(true);
    expect(types(phone)).not.toContain('TV_GONE');

    const pot = makeEnv();
    const potTv = connectTv(pot);
    pot.room.pot = {};
    potTv.emit('close');
    await vi.advanceTimersByTimeAsync(30_000);
    expect(isOpen(pot)).toBe(true);

    const none = makeEnv();
    connectPlayer(none, 'Ada').emit('close');
    connectPlayer(none, 'Bo');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(isOpen(none)).toBe(true);
  });
});

// -----------------------------------------------------------------------
// A new version of a game while a room plays the old one
// -----------------------------------------------------------------------
import { registerDynamicGame, unregisterDynamicGame } from '../../src/games/registry.js';

describe('ws-adapter - a game that changes while it is played', () => {
  let env;
  afterEach(() => { unregisterDynamicGame('changing'); vi.useRealTimers(); env.manager.destroy(); });

  const version = (extra) => ({
    id: 'changing', label: 'Changing', min: 1, max: 4, hasUi: true, roundCountdown: false,
    setup: ({ players }) => ({ phase: 'first', players, moves: [] }),
    actions: {
      timerExpired: s => ({ state: { ...s, phase: 'second' }, events: [] }),
      move: (s, { playerId, by }) => ({ state: { ...s, moves: [...s.moves, [playerId, by]] }, events: [] }),
    },
    view: s => s, endIf: () => null, ...extra,
  });
  const bot = by => (s, id) => (s.moves.length < 2 ? { type: 'move', by } : null);

  it('keeps its own timers and AI, also when the game is gone from the catalog', async () => {
    vi.useFakeTimers();
    env = makeEnv();
    registerDynamicGame(version({ phases: { first: 5000 }, ai: { default: 1, max: 1, choose: bot('old'), delay: () => 1000 } }));
    const ws = connectPlayer(env, 'Alice');
    await startByVote(env, [ws], 'changing');
    await vi.waitFor(() => expect(env.room.game).not.toBeNull());

    registerDynamicGame(version({ phases: {}, ai: { default: 1, max: 1, choose: bot('new') } }));
    await vi.advanceTimersByTimeAsync(1500);
    unregisterDynamicGame('changing');
    await vi.advanceTimersByTimeAsync(4000);

    expect(env.room.game.state.moves).toEqual([['bot_1', 'old'], ['bot_1', 'old']]);
    expect(env.room.game.state.phase).toBe('second');
  });

  it('starts again on the new version when a developer asks for it on the TV, and never otherwise', async () => {
    vi.useFakeTimers();
    for (const live of [false, true]) {
      env = makeEnv({ live });
      registerDynamicGame(version({ marker: 'old' }));
      const ws = connectPlayer(env, 'Alice');
      const tv = makeFakeWs(env.room.code, 'host');
      fakeWss.emit('connection', tv, makeFakeReq(`/ws/host/${env.room.code}`));
      await startByVote(env, [ws], 'changing', { size: 3 });
      await vi.waitFor(() => expect(env.room.game).not.toBeNull());
      registerDynamicGame(version({ marker: 'new' }));
      ws.emit('message', JSON.stringify({ type: 'DEV_RESTART_GAME' }));
      await vi.advanceTimersByTimeAsync(10);
      expect(env.room.game.definition.marker).toBe('old');
      tv.emit('message', JSON.stringify({ type: 'DEV_RESTART_GAME' }));
      await vi.advanceTimersByTimeAsync(10);
      expect(env.room.game.definition.marker).toBe(live ? 'new' : 'old');
      expect(env.room.gameConfig).toMatchObject({ size: 3 });
      if (!live) env.manager.destroy();
    }
  });

  it('lets the AI move for a pretend phone on a development server, and never otherwise', async () => {
    vi.useFakeTimers();
    for (const live of [false, true]) {
      env = makeEnv({ live });
      registerDynamicGame(version({ ai: { default: 1, max: 1, choose: (s, id) => (id.startsWith('bot_') ? null : { type: 'move', by: 'auto' }) } }));
      const ws = connectPlayer(env, 'Alice');
      const tv = makeFakeWs(env.room.code, 'host');
      fakeWss.emit('connection', tv, makeFakeReq(`/ws/host/${env.room.code}`));
      await startByVote(env, [ws], 'changing');
      await vi.waitFor(() => expect(env.room.game).not.toBeNull());
      tv.emit('message', JSON.stringify({ type: 'DEV_AUTO_MOVE' }));
      expect(env.room.game.state.moves).toEqual([]);
      ws.emit('message', JSON.stringify({ type: 'DEV_AUTO_MOVE' }));
      expect(env.room.game.state.moves).toHaveLength(live ? 1 : 0);
      if (!live) env.manager.destroy();
    }
  });

  it('tells a page its version when it joins, when the catalog changes and before a game starts', async () => {
    vi.useFakeTimers();
    env = makeEnv();
    const ws = connectPlayer(env, 'Alice');
    const screens = () => ws._sent.filter(m => m.type === 'SCREENS');
    expect(screens()).toEqual([{ type: 'SCREENS', page: expect.stringMatching(/^[0-9a-f]{12}$/), game: null }]);

    registerDynamicGame(version({}));
    expect(screens()).toHaveLength(2);
    expect(screens()[1].page).not.toBe(screens()[0].page);

    await startByVote(env, [ws], 'shithead', { bots: 1 });
    await vi.waitFor(() => expect(env.room.game).not.toBeNull());
    const types = ws._sent.map(m => m.type);
    expect(types.lastIndexOf('SCREENS')).toBeLessThan(types.indexOf('MINI_GAME_STARTING'));
    expect(screens().at(-1).game).toEqual({ id: env.room.game.id, releases: { 'card-palace': expect.stringMatching(/^\d+\.\d+\.\d+-[0-9a-f]{10}$/) } });
  });
});
