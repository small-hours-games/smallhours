// One record of every game, whichever way it ends: real rooms, handlers and games behind fake sockets.
import v8 from 'node:v8';
import vm from 'node:vm';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

let connection;
vi.mock('ws', () => ({
  WebSocketServer: vi.fn(function () { return { on(event, fn) { if (event === 'connection') connection = fn; return this; } }; }),
}));

import { setupWebSocket } from '../../src/transport/ws-adapter.js';
import { RoomManager } from '../../src/session/manager.js';
import { getGame, listGames } from '../../src/games/registry.js';
import { chosenOptions } from '../../src/stats/options.js';
import { usableStats } from '../../src/games/manifest.js';
import { catalogOf } from '../../src/stats/index.js';
import { recordTo, gameEnded } from '../../src/stats/recorder.js';
import { checkRecord } from '../../src/stats/record.js';
import { makePotRoom, attachPotPlayer, registerSwish, setPotPaid } from '../../src/pot/pot-room.js';
import { PotStore, setPotStore } from '../../src/pot/store.js';

const NAME = 'Xylofonia';
let env, records, touched;

function connect(role, code = env.room.code) {
  const listeners = {};
  const ws = { readyState: 1, OPEN: 1, sent: [], ping() {}, terminate() {}, send: d => ws.sent.push(JSON.parse(d)), close() { ws.readyState = 3; listeners.close?.(); }, on(e, fn) { listeners[e] = fn; return ws; } };
  connection(ws, { url: `/ws/${role}/${code}`, headers: { host: 'localhost' } });
  ws.say = msg => listeners.message(JSON.stringify(msg));
  return ws;
}
function join(username) {
  const ws = connect('player');
  ws.say({ type: 'JOIN_LOBBY', username });
  ws.id = ws.sent.find(m => m.type === 'JOIN_OK').playerId;
  ws.act = (type, more) => ws.say({ type: 'GAME_ACTION', action: { type, ...more } });
  return ws;
}
const people = n => Array.from({ length: n }, (_, i) => join(`${NAME}${i}`));
/** Vote and wait for the countdown, as people do. */
async function play(game, phones, options = {}) {
  for (const p of phones) p.say({ type: 'SUGGEST_GAME', gameType: game });
  phones[0].say({ type: 'SET_GAME_OPTIONS', gameType: game, config: options });
  phones[0].say({ type: 'START_NOW' });
  await vi.advanceTimersByTimeAsync(env.room.autoStart ? env.room.autoStart.endsAt - Date.now() : 0);
  expect(env.room.game?.definition.id).toBe(getGame(game).id);
}
const questions = n => Array.from({ length: n }, (_, i) => ({ id: `q${i}`, question: `Q${i}?`, correct_answer: 'a', incorrect_answers: ['b', 'c', 'd'], category: 'Science', difficulty: 'easy' }));
/** A quiz without the internet. */
async function quiz(n = 1) {
  const entry = getGame('quiz');
  change(entry, 'prepare', async config => ({ config: { ...config, questions: questions(n) } }));
  await env.room.startGame('quiz', {});
}
/** Change a loaded game for one test. */
function change(game, key, value) {
  touched.push([game, key, game[key]]);
  game[key] = value;
}
const only = () => {
  expect(records).toHaveLength(1);
  expect(checkRecord(records[0])).toBeNull();
  return records[0];
};
const outcome = seats => seats.map(s => [s.robot, s.place, s.won, s.left]);

beforeEach(() => {
  vi.useFakeTimers();
  records = [];
  touched = [];
  recordTo(r => records.push(r));
  const manager = new RoomManager();
  const controls = setupWebSocket({}, manager);
  env = { manager, room: manager.createRoom(), controls };
});
afterEach(() => {
  recordTo(null);
  env.manager.destroy();
  for (const [game, key, value] of touched.reverse()) game[key] = value;
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('every way a game can end gives one record', () => {
  it('played to the end, against a robot', async () => {
    const [p] = people(1);
    await play('tennis', [p], { level: 'hard', length: 'short' });
    await vi.advanceTimersByTimeAsync(60_000);
    for (let serial = 1; serial <= 4; serial++) p.act('reportPoint', { winnerId: 'bot_1', serial });
    expect(env.room.game).toBeNull();
    const rival = only().seats[1].robot;
    expect(['Nova-7', 'Glitch', 'Prof. Byte', 'Turbo', 'Echo']).toContain(rival);
    expect(records[0]).toMatchObject({ game: 'tennis', gameVersion: getGame('tennis').version, end: 'finished', level: 'hard', pot: false, options: { level: 'hard', length: 'short', place: 'surprise' }, language: 'en' });
    expect(records[0].ms).toBeGreaterThanOrEqual(60_000);
    expect(outcome(records[0].seats)).toEqual([[null, 2, false, false], [rival, 1, true, false]]);
    env.controls.closeRoom(env.room.code);
    only();
  });

  it('the opponent the game drew itself is the one in the record', async () => {
    const [p] = people(1);
    await play('tennis', [p]);
    const { rival } = env.room.game.state;
    p.say({ type: 'SURRENDER' });
    expect(only().seats[1].robot).toBe(rival);
  });

  it('a surrender against robots', async () => {
    const [p] = people(1);
    await play('palace', [p]);
    p.say({ type: 'SURRENDER' });
    expect(only().end).toBe('gave-up');
    expect(outcome(records[0].seats)).toEqual([[null, null, false, true], ['Nova-7', null, null, false], ['Glitch', null, null, false]]);
  });

  it('a surrender between two: the other has won', async () => {
    const [a, b] = people(2);
    await play('gin-rummy', [a, b]);
    b.say({ type: 'SURRENDER' });
    expect(only()).toMatchObject({ end: 'gave-up', level: null });
    expect(outcome(records[0].seats)).toEqual([[null, 1, true, false], [null, 2, false, true]]);
  });

  it('one of three gives up, closes the page, and the game goes on to its end', async () => {
    const [a, b, c] = people(3);
    const tv = connect('host');
    await play('runner', [a, b, c]);
    a.say({ type: 'SURRENDER' });
    a.close();
    await vi.advanceTimersByTimeAsync(31_000);
    expect(records).toEqual([]);
    tv.say({ type: 'GAME_ACTION', action: { type: 'reportRaceEnd', winnerId: c.id, scores: { [b.id]: 10, [c.id]: 30 }, stats: {} } });
    expect(only().end).toBe('finished');
    expect(outcome(records[0].seats)).toEqual([[null, 3, false, true], [null, 2, false, false], [null, 1, true, false]]);
  });

  it('a phone that is gone for too long loses the match, also when it was ahead', async () => {
    const [a, b] = people(2);
    await play('pingpong', [a, b]);
    a.act('reportPoint', { winnerId: b.id, serial: 1 });
    b.close();
    await vi.advanceTimersByTimeAsync(31_000);
    expect(only().end).toBe('gave-up');
    expect(records[0].seats).toMatchObject([{ place: 1, won: true, left: false, score: 0 }, { place: 2, won: false, left: true, score: 1 }]);
  });

  it('the TV remote', async () => {
    const [p] = people(1);
    const tv = connect('host');
    await play('palace', [p]);
    tv.say({ type: 'END_GAME' });
    expect(only().end).toBe('stopped');
    expect(outcome(records[0].seats)[0]).toEqual([null, null, null, false]);
  });

  it.each([
    ['everybody is gone', async ([a, b]) => { a.close(); b.close(); await vi.advanceTimersByTimeAsync(31_000); }, 'left', true],
    ['the TV is gone', async (_, tv) => { tv.close(); await vi.advanceTimersByTimeAsync(21_000); }, 'left', false],
    ['an admin closes the room', async () => { env.controls.closeRoom(env.room.code); }, 'left', false],
    ['an admin removes everybody', async ([a, b]) => { env.controls.kickPlayer(env.room.code, a.id); env.controls.kickPlayer(env.room.code, b.id); }, 'left', true],
    ['the server is updated', async () => { env.controls.closeAllRooms('The server is updating'); }, 'restart', false],
    ['the server stops', async () => { gameEnded(env.room, 'restart'); }, 'restart', false],
    ['the room is removed without a goodbye', async () => { env.manager.removeRoom(env.room.code); }, 'left', false],
  ])('%s', async (_name, leave, end, left) => {
    const phones = people(2);
    const tv = connect('host');
    // Gin Rummy has no forfeit action, so it waits for whoever is gone.
    await play('gin-rummy', phones);
    await leave(phones, tv);
    expect(only().end).toBe(end);
    expect(outcome(records[0].seats)).toEqual([[null, null, null, left], [null, null, null, left]]);
    env.controls.closeRoom(env.room.code);
    env.manager.removeRoom(env.room.code);
    expect(records).toHaveLength(1);
  });

  it('a room nobody has used for hours', async () => {
    const phones = people(2);
    await play('gin-rummy', phones);
    env.manager.hasActiveSockets = () => false;
    env.room.lastActivity = Date.now() - 5 * 3600_000;
    env.manager.cleanup();
    expect(only().end).toBe('left');
  });

  it('a rule that throws on a timer', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const [p] = people(1);
    await quiz();
    env.room.endGame();
    records.length = 0;
    const entry = getGame('quiz');
    change(entry, 'actions', { ...entry.actions, timerExpired() { throw new Error('broken'); } });
    change(entry, 'categoryVote', false);
    await play('quiz', [p]);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(env.room.game).toBeNull();
    expect(only().end).toBe('error');
  });

  it('a game whose first picture throws', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const phones = people(2);
    change(getGame('gin-rummy'), 'view', () => { throw new Error('broken'); });
    await play('gin-rummy', phones);
    expect(only().end).toBe('error');
  });

  it('a game started on top of another', async () => {
    people(2);
    await env.room.startGame('gin-rummy');
    await env.room.startGame('gin-rummy');
    expect(only().end).toBe('stopped');
  });

  it('a quiz that was ready after its room had closed is no game', async () => {
    people(1);
    const starting = quiz();
    env.manager.removeRoom(env.room.code);
    await starting;
    env.room.endGame();
    expect(records).toEqual([]);
  });
});

describe('who played, and how it went', () => {
  const finish = (ids, result) => gameEnded(env.room, 'finished', { ...result, scores: result.scores && Object.fromEntries(ids.map((id, i) => [id, result.scores[i]])) });

  it('shares places, and names every winner when the game names none', async () => {
    const ids = people(4).map(p => p.id);
    await env.room.startGame('hearts');
    finish(ids, { winner: null, scores: [0, 1, 0, 1] });
    expect(outcome(only().seats)).toEqual([[null, 3, false, false], [null, 1, true, false], [null, 3, false, false], [null, 1, true, false]]);
  });

  it('nobody has won when all are equal', async () => {
    const ids = people(2).map(p => p.id);
    await env.room.startGame('freeze');
    finish(ids, { winner: null, scores: [3, 3] });
    expect(outcome(only().seats)).toEqual([[null, 1, null, false], [null, 1, null, false]]);
  });

  it('has no places without a winner or scores', async () => {
    people(2);
    await env.room.startGame('freeze');
    gameEnded(env.room, 'finished', { winner: null, scores: {} });
    expect(outcome(only().seats).map(s => s.slice(1, 3))).toEqual([[null, null], [null, null]]);
  });

  it('counts who joined during a quiz and answered, not who only watched', async () => {
    const [a] = people(1);
    await quiz();
    const [late] = people(2);
    env.room.game = { ...env.room.game, state: { ...env.room.game.state, phase: 'question', questionStartTime: Date.now() } };
    late.act('answer', { answerId: 'a' });
    gameEnded(env.room, 'finished', { winner: late.id, scores: { [a.id]: 0, [late.id]: 900 } });
    expect(only().seats).toMatchObject([{ score: 0, place: 2, won: false }, { score: 900, place: 1, won: true }]);
  });

  it('somebody alone in a quiz has neither won nor lost', async () => {
    const [a] = people(1);
    await quiz();
    finish([a.id], { winner: a.id, scores: [900] });
    expect(outcome(only().seats)).toEqual([[null, 1, null, false]]);
  });

  it('a pot game says so, without amounts, and leaves out who has not paid', async () => {
    setPotStore(PotStore.open({ file: ':memory:' }));
    makePotRoom(env.room, { stake: 137, bankPct: 5, gameType: 'quiz', payee: '1231234567' });
    const phones = people(5);
    phones.slice(0, 4).forEach((p, i) => {
      attachPotPlayer(env.room, p.id, null);
      expect(registerSwish(env.room, p.id, `key-key-key-key-${i}`, `07012345${60 + i}`)).toMatchObject({ ok: true });
      setPotPaid(env.room, p.id, true);
    });
    await quiz();
    env.controls.closeRoom(env.room.code);
    expect(only()).toMatchObject({ pot: true, end: 'left' });
    expect(records[0].seats).toHaveLength(4);
    expect(JSON.stringify({ ...records[0], id: '', startedAt: '', ms: 0 })).not.toMatch(/137|0701|123123/);
    setPotStore(null);
  });
});

describe('nothing personal gets in', () => {
  it('no name, id, avatar, chat, room code or text sent as an option', async () => {
    const [p] = people(1);
    const tv = connect('host');
    p.say({ type: 'CHAT', message: 'hemligt meddelande', text: 'hemligt meddelande' });
    // `level` and `place` are real settings, but these are not their choices.
    await play('tennis', [p], { level: 'xylofonia', place: 'hall', length: 'long', nickname: 'xylofonia', phone: 46701234567, categories: ['xylofonia'], bots: 1 });
    p.act('xylofonia', { text: 'hemligt' });
    tv.say({ type: 'END_GAME' });
    const { options } = only();
    expect(options).toEqual({ length: 'long' });
    const text = JSON.stringify({ ...records[0], id: '' });
    const { avatar } = env.room.players.get(p.id);
    for (const secret of [/xylofonia/i, /hemligt/, /player_/, /bot_/, /46701/, env.room.code, avatar, p.id]) expect(text).not.toMatch(secret);
  });

  it('keeps the number settings of a card game, and only its own choices', async () => {
    const phones = people(2);
    await play('gin-rummy', phones, { targetScore: 50, handTimeLimitSec: 7 });
    env.room.endGame();
    expect(only().options).toEqual({ targetScore: 50 });
  });
});

it('the settings of every game can be read', () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const games = listGames().filter(g => g.hasOptions);
  expect(games.length).toBeGreaterThan(10);
  for (const g of games) expect(Object.keys(chosenOptions(g, {}, 1)), g.id).not.toHaveLength(0);
  expect(chosenOptions(getGame('runner'), { length: 'long' }, 2)).toEqual({ length: 'long' });
  expect(warn).not.toHaveBeenCalled();
});

describe("the game's own numbers", () => {
  const FACTS = {
    steps: { label: 'Steps', kind: 'number' }, ended: { label: 'Ended by', kind: 'choice' }, close: { label: 'Close', kind: 'yesno' },
    drawn: { label: 'Cards', kind: 'number', of: 'seat' }, best: { label: 'Best', kind: 'number', of: 'seat' },
  };
  const deepFreeze = o => {
    if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); Object.values(o).forEach(deepFreeze); }
    return o;
  };
  const withStats = stats => change(getGame('gin-rummy'), 'stats', { facts: FACTS, ...stats });

  it('follow sees every step and collect turns it into facts; bad values go one by one', async () => {
    const seen = [];
    let asked;
    withStats({
      follow(memo = { n: 0 }, step) {
        deepFreeze(step.before); deepFreeze(step.after);
        seen.push([step.action.type, step.action.playerId, step.at, 'moveId' in step.action, Array.isArray(step.events)]);
        return { n: memo.n + 1 };
      },
      collect(state, memo, how) {
        asked = [state === env.room.game.state, how];
        const [a, b] = state.players;
        return {
          facts: { steps: memo.n, ended: `${a} won`, close: 'yes', other: 1, drawn: 3 }, level: 'hard',
          seats: { [a]: { drawn: 4, best: NaN, steps: 1 }, [b]: 'nothing' },
          questions: [
            { key: 'k1', text: 'Which?', topic: null, difficulty: 'easy', right: 'This', answers: [{ choice: 'This', right: true, ms: 1200.4 }], missed: 1 },
            { key: '', text: 'No key', answers: [], missed: 0 },
            { key: 'k2', right: a, answers: [], missed: 0 },
          ],
        };
      },
    });
    const phones = people(2);
    await play('gin-rummy', phones);
    phones[0].act('declineUpcard', { moveId: 'm1' });
    phones[1].act('declineUpcard');
    phones[0].act('nonsense');
    const at = Date.now();
    env.room.endGame();
    expect(seen).toEqual([['declineUpcard', phones[0].id, at, false, true], ['declineUpcard', phones[1].id, at, false, true], ['nonsense', phones[0].id, at, false, true]]);
    expect(asked).toEqual([true, { end: 'left', result: null }]);
    expect(only()).toMatchObject({ facts: { steps: 3 }, level: null, seats: [{ facts: { drawn: 4 } }, { facts: {} }] });
    expect(Object.keys(records[0].facts)).toEqual(['steps']);
    expect(records[0].questions).toEqual([{ key: 'k1', text: 'Which?', topic: null, difficulty: 'easy', right: 'This', answers: [{ choice: 'This', right: true, ms: 1200 }], missed: 1 }]);
  });

  it('keeps only the keys of questions somebody made over the API', async () => {
    withStats({ collect: () => ({ questions: [{ key: 'own_q1', text: 'Private?', topic: 'Us', difficulty: 'easy', right: 'Yes', answers: [{ choice: 'Yes', right: true, ms: 5 }], missed: 0 }] }) });
    change(getGame('gin-rummy'), 'isCustom', true);
    people(2);
    await env.room.startGame('gin-rummy');
    env.room.endGame();
    expect(only().questions).toEqual([{ key: 'own_q1', text: null, topic: null, difficulty: null, right: null, answers: [{ choice: null, right: true, ms: 5 }], missed: 0 }]);
  });

  it('a hook that throws costs the numbers, not the game or its record', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const collect = vi.fn(), follow = vi.fn(() => { throw new Error('oops'); });
    withStats({ follow, collect });
    const phones = people(2);
    await play('gin-rummy', phones);
    const before = env.room.game.state;
    phones[0].act('declineUpcard');
    phones[1].act('declineUpcard');
    expect(env.room.game.state).not.toBe(before);
    env.room.endGame();
    expect(follow).toHaveBeenCalledTimes(1);
    expect(collect).not.toHaveBeenCalled();
    expect(only().facts).toEqual({});
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('a slow hook is named once', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    let now = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => (now += 9));
    withStats({ follow: () => 1 });
    const phones = people(2);
    await play('gin-rummy', phones);
    for (let i = 0; i < 5; i++) phones[0].act('nonsense');
    expect(warn.mock.calls.filter(c => /took 9.0 ms/.test(c[0]))).toHaveLength(1);
  });

  it('a wrong declaration is ignored when the game loads', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const stats = { facts: FACTS, collect: () => ({}) };
    expect(usableStats({ id: 'x', stats })).toBe(stats);
    expect(usableStats({ id: 'x' })).toBeUndefined();
    expect(warn).not.toHaveBeenCalled();
    for (const bad of [7, { facts: { a: { label: 'A', kind: 'text' } } }, { facts: {}, follow: 'yes' }]) expect(usableStats({ id: 'x', stats: bad })).toBeUndefined();
    expect(warn).toHaveBeenCalledTimes(3);
  });

  it('thousands of steps leave nothing behind but the memo', async () => {
    v8.setFlagsFromString('--expose-gc');
    const gc = vm.runInNewContext('gc'), refs = [];
    withStats({ follow: (memo = 0, { action }) => { if (refs.length < 50) refs.push(new WeakRef(action)); return memo + 1; }, collect: (_s, memo) => ({ facts: { steps: memo } }) });
    people(2);
    const { applyGameAction } = await import('../../src/transport/handlers/game.js');
    await env.room.startGame('gin-rummy');
    const quiet = { broadcastToRoom() {}, sendToPlayer() {}, roomGameTypes: new Map(), schedulePhaseTimer() {}, getPlayerNames: () => ({}) };
    for (let i = 0; i < 5000; i++) applyGameAction(env.room, { type: 'nonsense', playerId: 'x', n: i }, quiet);
    await vi.advanceTimersByTimeAsync(1);   // a WeakRef holds on until the current job is done
    gc();
    expect(refs.filter(r => r.deref())).toHaveLength(0);
    env.room.endGame();
    expect(only().facts).toEqual({ steps: 5000 });
  });
});

describe('what the first review found', () => {
  it('a phone that sleeps when its game is won has not given up', async () => {
    const [p] = people(1);
    await play('shithead', [p]);
    p.close();
    gameEnded(env.room, 'finished', { winner: p.id, scores: { [p.id]: 2 } });
    expect(only().seats[0]).toMatchObject({ robot: null, won: true, left: false });
  });

  it('a quiz with equal points has shared places, and no winner when all are equal', async () => {
    const [a, b, c] = people(3);
    const end = scores => { gameEnded(env.room, 'finished', { winner: a.id, scores }); return records.at(-1).seats.map(s => [s.place, s.won]); };
    await quiz();
    expect(end({ [a.id]: 0, [b.id]: 0, [c.id]: 0 })).toEqual([[1, null], [1, null], [1, null]]);
    env.room.endGame();
    await quiz();
    expect(end({ [a.id]: 900, [b.id]: 900, [c.id]: 100 })).toEqual([[1, true], [1, true], [3, false]]);
  });

  it("somebody's own game is counted without its name", async () => {
    people(2);
    change(getGame('quiz'), 'isCustom', true);
    change(getGame('quiz'), 'kind', 'quiz');
    await quiz();
    env.room.endGame();
    expect(only().game).toBe('own-quiz');
    const list = catalogOf([{ id: 'annas-40th', label: 'Anna 40', kind: 'quiz', isCustom: true, theme: { color: 'anna' } }]);
    expect(list).toEqual({ 'own-quiz': { label: 'Own quizzes', category: 'quiz', color: null, facts: {} } });
  });

  it('a hook that answers with a promise is switched off', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const follow = vi.fn(async () => { throw new Error('late'); });
    change(getGame('sjuan'), 'stats', { facts: {}, follow });
    const [p] = people(1);
    await play('sjuan', [p]);
    await vi.advanceTimersByTimeAsync(20_000);
    for (let i = 0; i < 3; i++) p.act('draw');
    env.room.endGame();
    only();
    expect(follow).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls.flat().join()).toContain('promise');
  });
});
