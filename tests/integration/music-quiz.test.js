// Integration test: Music Quiz (its own game, mixed Deezer genres) and the trimmed
// quiz category vote.

import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../src/fetcher/deezer.js', async (importOriginal) => ({
  ...(await importOriginal()),
  fetchPlaylistTracks: vi.fn(),
}));
vi.mock('../../src/fetcher/cached-fetcher.js', async (importOriginal) => ({
  MAIN_CATEGORY_IDS: (await importOriginal()).MAIN_CATEGORY_IDS,
  fetchQuestions: vi.fn(),
  fetchCategories: vi.fn(),
}));

import { fetchPlaylistTracks, musicPlaylists } from '../../src/fetcher/deezer.js';
import { fetchQuestions, fetchCategories, MAIN_CATEGORY_IDS } from '../../src/fetcher/cached-fetcher.js';
import { buildMixedQuestions, MIX_ID } from '../../games/quiz-music/rules.js';
import { Room } from '../../src/session/room.js';
import { processAction, getView } from '../../src/engine/engine.js';
import { openCategoryVote } from '../../src/transport/handlers/vote.js';
import { startVotedGame } from '../../src/transport/handlers/game.js';

// 12 tracks per playlist, ids unique across playlists
function tracksFor(playlistId) {
  return Array.from({ length: 12 }, (_, i) => ({
    id: playlistId * 100 + i, title: `Song ${playlistId}-${i}`, artist: `Artist ${playlistId}-${i}`, album: '',
    cover: `cover${i}.jpg`, preview: `https://cdnt-preview.dzcdn.net/${playlistId}-${i}.mp3`, rank: 1000 - i,
  }));
}

function makeCtx() {
  const sent = [];
  return {
    sent,
    send: (_ws, msg) => sent.push(msg),
    broadcastToRoom: (_code, msg) => sent.push(msg),
    sendToPlayer: () => {},
    roomGameTypes: new Map(),
    schedulePhaseTimer: () => {},
    getPlayerNames: () => ({}),
  };
}

const ALL_CATEGORIES = Array.from({ length: 24 }, (_, i) => ({ id: 9 + i, name: 'Category ' + (9 + i) }));
const Q = (id) => ({ id, question: id + '?', correct_answer: 'A', incorrect_answers: ['B', 'C', 'D'], category: 'General', difficulty: 'easy' });

describe('Quiz category vote', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fetchCategories.mockResolvedValue({ ok: true, categories: ALL_CATEGORIES });
  });

  it('offers only the main categories, in order', async () => {
    const room = new Room('CATS');
    room.addPlayer('Alice');
    await openCategoryVote(room, 'quiz', makeCtx());
    expect(room.availableCategories.map(c => c.id)).toEqual(MAIN_CATEGORY_IDS);
    expect(MAIN_CATEGORY_IDS.length).toBeGreaterThanOrEqual(5);
    expect(MAIN_CATEGORY_IDS.length).toBeLessThanOrEqual(6);
    expect(MAIN_CATEGORY_IDS).not.toContain(12); // music lives in the Music Quiz
  });
});

describe('Quiz never starts empty', () => {
  beforeEach(() => vi.clearAllMocks());

  it('repeats questions once a room has played the whole cached pool', async () => {
    const pool = [Q('a'), Q('b'), Q('c')];
    fetchQuestions.mockResolvedValue({ ok: true, questions: pool });
    const room = new Room('REPT');
    room.addPlayer('Alice');
    for (const q of pool) room.usedQuestionIds.add(q.id);
    await room.startGame('quiz', { categoryId: 9, questionCount: 3 });
    expect(room.game.state.questions.map(q => q.id)).toEqual(['a', 'b', 'c']);
  });

  it('prefers unplayed questions before repeating', async () => {
    fetchQuestions.mockResolvedValue({ ok: true, questions: [Q('a'), Q('b'), Q('c'), Q('d')] });
    const room = new Room('PREF');
    room.addPlayer('Alice');
    room.usedQuestionIds.add('a');
    room.usedQuestionIds.add('b');
    await room.startGame('quiz', { categoryId: 9, questionCount: 3 });
    expect(room.game.state.questions.slice(0, 2).map(q => q.id).sort()).toEqual(['c', 'd']);
    expect(room.game.state.questions[2].id).toBe('a');
  });
});

describe('Music Quiz', () => {
  let room, alice;

  beforeEach(() => {
    vi.clearAllMocks();
    fetchPlaylistTracks.mockImplementation(async id => ({ ok: true, title: 'Deezer ' + id, tracks: tracksFor(id) }));
    room = new Room('MUSC');
    alice = room.addPlayer('Alice').playerId;
    room.addPlayer('Bob');
  });

  it('opens its own category vote: every playlist and Mix', async () => {
    room.suggestGame(alice, 'music-quiz');
    await startVotedGame(room, makeCtx());
    expect(room.game).toBeNull();
    expect(room.votingActive).toBe(true);
    expect(room.availableCategories.map(c => c.name)).toEqual([...musicPlaylists().map(p => p.name), 'Mix']);
    expect(fetchCategories).not.toHaveBeenCalled();
  });

  /** Alice votes for one category and Bob for another; the names of the questions' categories. */
  async function play(...picks) {
    room.suggestGame(alice, 'music-quiz');
    await startVotedGame(room, makeCtx());
    picks.forEach((id, i) => room.categoryVotes.set([...room.players.keys()][i], id));
    const ctx = makeCtx();
    await startVotedGame(room, ctx);
    expect(ctx.sent.find(m => m.type === 'ERROR')).toBeUndefined();
    return room.game.state.questions.map(q => q.category);
  }
  const [eighties, nineties] = musicPlaylists();
  const count = (list, name) => list.filter(n => n === name).length;

  it('shares the questions equally between two categories, which take turns', async () => {
    const names = await play(eighties.id, nineties.id);
    expect(count(names, eighties.name)).toBe(5);
    expect(count(names, nineties.name)).toBe(5);
    for (let i = 1; i < names.length; i++) expect(names[i]).not.toBe(names[i - 1]);
    // Only what was chosen is fetched, and artist and title questions still alternate.
    expect(fetchPlaylistTracks.mock.calls.map(c => c[0]).sort()).toEqual([eighties.id, nineties.id].sort());
    expect(room.game.state.questions.map(q => q.question === 'Who is the artist?')).toEqual(Array.from({ length: 10 }, (_, i) => i % 2 === 0));
  });

  it('plays only the one category everybody chose', async () => {
    expect(new Set(await play(nineties.id, nineties.id))).toEqual(new Set([nineties.name]));
  });

  it('counts Mix as one category, filled with the ones nobody chose', async () => {
    const names = await play(eighties.id, MIX_ID);
    expect(count(names, eighties.name)).toBe(5);
    expect(new Set(names.filter(n => n !== eighties.name)).size).toBe(5);
  });

  it('gives the part of a category that cannot be loaded to the others', async () => {
    fetchPlaylistTracks.mockImplementation(async id => (id === eighties.id
      ? { ok: false, error: { message: 'gone' } } : { ok: true, tracks: tracksFor(id) }));
    expect(await play(eighties.id, nineties.id)).toEqual(Array(10).fill(nineties.name));
  });

  it('plays other songs when no chosen category can be loaded', async () => {
    fetchPlaylistTracks.mockImplementation(async id => (id === eighties.id
      ? { ok: false, error: { message: 'gone' } } : { ok: true, tracks: tracksFor(id) }));
    const names = await play(eighties.id, eighties.id);
    expect(names).toHaveLength(10);
    expect(names).not.toContain(eighties.name);
  });

  it('repeats the songs heard longest ago rather than leaving the chosen category', async () => {
    for (const t of tracksFor(eighties.id)) room.usedQuestionIds.add('dz_' + t.id);
    await play(eighties.id, nineties.id);
    const mine = room.game.state.questions.filter(q => q.category === eighties.name).map(q => q.id);
    expect(mine).toEqual(tracksFor(eighties.id).slice(0, 5).map(t => 'dz_' + t.id));
  });

  it('has the vote in a pot room too, and shares the plain ten questions', async () => {
    const ids = [...room.players.keys(), room.addPlayer('Cia').playerId, room.addPlayer('Dan').playerId];
    const watcher = room.addPlayer('Eve').playerId;   // has not paid: watches
    room.pot = { gameType: 'music-quiz', status: 'collecting', stake: 20, bankPct: 5, entries: new Map(ids.map(id => [id, { paid: true }])) };
    await openCategoryVote(room, 'music-quiz', makeCtx());
    ids.forEach((id, i) => room.categoryVotes.set(id, i < 3 ? eighties.id : nineties.id));
    room.categoryVotes.set(watcher, MIX_ID);
    expect(room.getState().categoryShares).toEqual({ [eighties.id]: 5, [nineties.id]: 5 });
    const { questions, classic } = (await room.startGame('music-quiz', { categories: room.chosenCategories() })).state;
    expect(classic).toBe(true);
    expect(count(questions.map(q => q.category), eighties.name)).toBe(5);
  });

  it('ignores categories a phone slips into the settings', async () => {
    room.gameOptions.set('music-quiz', { categories: [nineties.id], categoryId: nineties.id });
    expect(new Set(await play(eighties.id, eighties.id))).toEqual(new Set([eighties.name]));
  });

  it('picks a random genre for every question, never the same twice in a row', async () => {
    await room.startGame('music-quiz', {});
    const { questions } = room.game.state;
    const genreNames = musicPlaylists().map(p => p.name);
    expect(questions.every(q => genreNames.includes(q.category))).toBe(true);
    for (let i = 1; i < questions.length; i++) expect(questions[i].category).not.toBe(questions[i - 1].category);
    expect(new Set(questions.map(q => q.category)).size).toBeGreaterThan(2);
    expect(new Set(questions.map(q => q.id)).size).toBe(questions.length);
    expect(questions.map(q => q.question)).toEqual(Array.from({ length: 10 }, (_, i) => (i % 2 ? "What's the song called?" : 'Who is the artist?')));
  });

  it('deals the number the lobby chose, and 10 when it is nonsense or the room is a pot', async () => {
    const start = async (config, pot = false) => {
      const chosen = new Room('MANY');
      const id = chosen.addPlayer('Alice').playerId;
      chosen.suggestGame(id, 'music-quiz');
      if (pot) chosen.pot = { entries: new Map([[id, { paid: true }]]) };
      chosen.setGameOptions(id, 'music-quiz', config);
      const { questions } = (await chosen.startGame('music-quiz', { ...chosen.gameOptions.get('music-quiz') })).state;
      expect(new Set(questions.map(q => q.id)).size).toBe(questions.length);
      return questions.length;
    };
    for (const n of [5, 10, 15]) expect(await start({ questionCount: n })).toBe(n);
    for (const odd of [0, -5, 1e9, 7.5, '15', null]) expect(await start({ questionCount: odd })).toBe(10);
    expect(await start({ questionCount: 5 }, true)).toBe(10);
  });

  it('wrong options come from the same genre as the song', async () => {
    await room.startGame('music-quiz', {});
    for (const q of room.game.state.questions) {
      const playlist = musicPlaylists().find(p => p.name === q.category);
      const genreValues = tracksFor(playlist.id).flatMap(t => [t.artist, t.title]);
      for (const option of q.incorrect_answers) expect(genreValues).toContain(option);
    }
  });

  it('hides the song until reveal, but always exposes the clip and genre', async () => {
    await room.startGame('music-quiz', { questionCount: 4 });
    let game = processAction(room.game, { type: 'timerExpired', phase: 'countdown' }).game;
    const q = getView(game, alice).question;
    expect(q.media).toEqual({ preview: expect.stringContaining('dzcdn.net') });
    expect(q.category).toBeTruthy();

    game = processAction(game, { type: 'timerExpired', phase: 'question' }).game;
    const revealed = getView(game, alice).question.media;
    expect(revealed).toEqual(expect.objectContaining({ cover: expect.any(String), artist: expect.any(String), title: expect.any(String) }));
  });

  it('plays on when some genres fail to load', async () => {
    const [ok] = musicPlaylists();
    fetchPlaylistTracks.mockImplementation(async id => (id === ok.id
      ? { ok: true, title: 'x', tracks: tracksFor(id) }
      : { ok: false, error: { code: 'RATE_LIMITED', message: 'Deezer rate limit hit' } }));
    await room.startGame('music-quiz', { questionCount: 5 });
    expect(room.game.state.questions.every(q => q.category === ok.name)).toBe(true);
  });

  it('fails clearly when Deezer is unavailable', async () => {
    fetchPlaylistTracks.mockResolvedValue({ ok: false, error: { code: 'NETWORK_ERROR', message: 'offline' } });
    await expect(room.startGame('music-quiz', {})).rejects.toThrow(/Failed to load music: offline/);
  });

  it('logs a failed start on the server as well as telling the phone', async () => {
    fetchPlaylistTracks.mockResolvedValue({ ok: false, error: { code: 'NETWORK_ERROR', message: 'fetch failed' } });
    room.suggestGame(alice, 'music-quiz');
    await startVotedGame(room, makeCtx());
    room.categoryVotes.set(alice, MIX_ID);
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    const ctx = makeCtx();
    await startVotedGame(room, ctx);
    expect(ctx.sent.find(m => m.type === 'ERROR').message).toMatch(/Failed to load music: fetch failed/);
    expect(logged).toHaveBeenCalledWith(expect.stringContaining(`music-quiz failed to start in room ${room.code}`), expect.stringMatching(/fetch failed/));
    expect(room.startingGame).toBe(false);
    logged.mockRestore();
  });
});

describe('buildMixedQuestions', () => {
  it('stops short instead of looping when songs run out', () => {
    const genres = [{ playlist: { name: 'Tiny' }, tracks: tracksFor(1).slice(0, 5) }];
    const qs = buildMixedQuestions(genres, 10, new Set());
    expect(qs.length).toBeLessThanOrEqual(5);
    expect(new Set(qs.map(q => q.id)).size).toBe(qs.length);
  });
});


describe('Question rotation', () => {
  beforeEach(() => vi.clearAllMocks());

  it('moves replayed trivia to the back of the room history', async () => {
    fetchQuestions.mockResolvedValue({ ok: true, questions: ['a', 'b', 'c', 'd'].map(Q) });
    const room = new Room('ROTA');
    room.addPlayer('Alice');
    for (const id of ['a', 'b', 'c', 'd']) room.usedQuestionIds.add(id);
    await room.startGame('quiz', { questionCount: 2 });
    expect(room.game.state.questions.map(q => q.id)).toEqual(['a', 'b']);
    await room.startGame('quiz', { questionCount: 2 });
    expect(room.game.state.questions.map(q => q.id)).toEqual(['c', 'd']);
  });

  it('balances all available genres across a round', () => {
    const genres = [1, 2, 3].map(id => ({ playlist: { name: String(id) }, tracks: tracksFor(id) }));
    const questions = buildMixedQuestions(genres, 12, new Set());
    for (const category of ['1', '2', '3']) {
      expect(questions.filter(q => q.category === category)).toHaveLength(4);
    }
  });

  it('keeps the last fresh song when topping up an almost exhausted music pool', async () => {
    fetchPlaylistTracks.mockImplementation(async id => ({ ok: true, tracks: tracksFor(id) }));
    const room = new Room('LAST');
    room.addPlayer('Alice');
    const all = musicPlaylists().flatMap(p => tracksFor(p.id));
    for (const track of all.slice(0, -1)) room.usedQuestionIds.add('dz_' + track.id);
    await room.startGame('music-quiz', { questionCount: 5 });
    const ids = room.game.state.questions.map(q => q.id);
    expect(ids[0]).toBe('dz_' + all.at(-1).id);
    expect(new Set(ids).size).toBe(5);
    expect(ids.slice(1)).toEqual(all.slice(0, 4).map(t => 'dz_' + t.id));
  });
});
