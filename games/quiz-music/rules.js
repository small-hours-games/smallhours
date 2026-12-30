// Small Hours - Music Quiz
// The quiz game with questions built from Deezer playlists. The players vote for categories
// (a playlist each, or Mix) and every chosen one gets an equal part of the questions. A
// question's wrong options come from the same playlist. Phases, scoring and views are the shared quiz engine's.
import { defaultSdk, quizEngine, PHASE_DURATIONS as QUIZ_DURATIONS, shareQuestions, takeTurns, chosenCategories } from '../_sdk/index.js';

let musicPlaylists = defaultSdk.content.musicPlaylists;
let fetchPlaylistTracks = defaultSdk.content.fetchPlaylistTracks;
let buildMusicQuestions = defaultSdk.content.buildMusicQuestions;
let warmQuizNarration = defaultSdk.content.warmQuizNarration;

export function configureRules(content = {}) {
  if (content.musicPlaylists) musicPlaylists = content.musicPlaylists;
  if (content.fetchPlaylistTracks) fetchPlaylistTracks = content.fetchPlaylistTracks;
  if (content.buildMusicQuestions) buildMusicQuestions = content.buildMusicQuestions;
  if (content.warmQuizNarration) warmQuizNarration = content.warmQuizNarration;
}

// Songs need longer than trivia to recognise; the 30 s clip runs on through the reveal
const PHASE_DURATIONS = { ...QUIZ_DURATIONS, question: 20000 };

/** The category that is not one playlist but all of them. Playlist ids are far larger. */
export const MIX_ID = 1;

/** One category's songs: new ones first, then those heard longest ago. Its genres take turns, in a new order every lap. */
function songSource(genres, usedIds, taken, rng, language) {
  let cycle = [], previous = null;
  const ask = (genre, except, offset) => buildMusicQuestions(genre.tracks, 1, {
    usedIds: except, category: genre.playlist.name, rng, offset, language,
  })[0];
  const keep = q => { if (q) taken.add(q.id); return q || null; };

  function fresh(offset) {
    for (let tries = 0; tries < 2 * genres.length; tries++) {
      if (!cycle.length) {
        cycle = [...genres];
        for (let i = cycle.length - 1; i > 0; i--) {
          const j = Math.floor(rng() * (i + 1));
          [cycle[i], cycle[j]] = [cycle[j], cycle[i]];
        }
        if (cycle.length > 1 && cycle[0] === previous) [cycle[0], cycle[1]] = [cycle[1], cycle[0]];
      }
      const genre = cycle.shift();
      const q = ask(genre, new Set([...usedIds, ...taken]), offset);
      if (q) { previous = genre; return keep(q); }
    }
    return null;
  }

  function heard(offset) {
    for (const id of usedIds) {
      const genre = !taken.has(id) && genres.find(g => g.tracks.some(t => 'dz_' + t.id === id));
      if (!genre) continue;
      const q = ask(genre, new Set(genre.tracks.map(t => 'dz_' + t.id).filter(other => other !== id)), offset);
      if (q) return keep(q);
    }
    return null;
  }

  return { fresh, heard, next: offset => fresh(offset) || heard(offset) };
}

export function buildMixedQuestions(genres, amount, usedIds, rng = Math.random, language = 'en') {
  const source = songSource(genres, usedIds, new Set(), rng, language);
  const questions = [];
  for (let q; questions.length < amount && (q = source.fresh(questions.length));) questions.push(q);
  return questions;
}

/** The lobby offers 5, 10 and 15, and an API start may ask for up to 50. Anything else a phone sends becomes the usual 10. */
const questionsWanted = n => (Number.isInteger(n) && n >= 1 && n <= 50 ? n : 10);

const musicQuiz = {
  ...quizEngine,

  /** For the category vote. */
  categories: async () => [...musicPlaylists().map(({ id, name }) => ({ id, name })), { id: MIX_ID, name: 'Mix' }],
  categoryShares: (ids, config = {}) => shareQuestions(ids, questionsWanted(config.questionCount)),

  async prepare(config, { usedQuestionIds }) {
    const amount = questionsWanted(config.questionCount);
    const { language = 'en' } = config;
    const playlists = musicPlaylists();
    const known = chosenCategories(config).filter(id => id === MIX_ID || playlists.some(p => p.id === id));
    const shares = shareQuestions(known.length ? known : [MIX_ID], amount);
    const inGame = id => shares.some(s => s.id === id);

    // Fresh tracks every game: Deezer preview URLs expire after ~30 minutes
    let error;
    const genres = [];
    const load = async wanted => {
      const results = await Promise.all(wanted.map(async playlist => ({ playlist, result: await fetchPlaylistTracks(playlist.id) })));
      for (const { playlist, result } of results) {
        if (!result.ok) error ||= result.error.message;
        else if (result.tracks.length >= 4) genres.push({ playlist, tracks: result.tracks });
      }
    };
    await load(playlists.filter(p => inGame(MIX_ID) || inGame(p.id)));
    // None of the chosen ones can be played: better other songs than no game.
    if (genres.length === 0 && !inGame(MIX_ID)) await load(playlists.filter(p => !inGame(p.id)));
    if (genres.length === 0) throw new Error(`Failed to load music: ${error || 'no playable songs'}`);

    const taken = new Set();
    const source = list => songSource(list, usedQuestionIds, taken, Math.random, language);
    const others = genres.filter(g => !inGame(g.playlist.id));
    const sources = new Map(shares.map(({ id }) => [id, source(id === MIX_ID ? (others.length ? others : genres) : genres.filter(g => g.playlist.id === id))]));
    // A category without songs left gives its turn to the others.
    const anything = source(genres);
    const selected = [];
    for (const id of takeTurns(shares)) {
      const q = sources.get(id).next(selected.length) || anything.next(selected.length);
      if (q) selected.push(q);
    }
    if (selected.length === 0) {
      throw new Error('No playable songs right now');
    }

    if (process.env.ELEVENLABS_API_KEY || process.env.GEMINI_API_KEY) {
      await Promise.race([
        warmQuizNarration(selected.slice(0, 1), { maxRetries: 0, language }),
        new Promise(resolve => setTimeout(resolve, 3500)),
      ]).catch(() => {});
    }
    warmQuizNarration(selected, { language }).catch(() => {});

    return {
      config: { ...config, questions: selected, questionCount: selected.length, questionDuration: PHASE_DURATIONS.question },
      trackIds: selected.map(q => q.id),
    };
  },
};

export { PHASE_DURATIONS };
export default musicQuiz;
