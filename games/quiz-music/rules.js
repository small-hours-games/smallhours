// Small Hours - Music Quiz
// The quiz game with questions built from Deezer playlists. Every question comes
// from a randomly picked genre (playlist); its wrong options come from the same
// genre. Phases, scoring and views are the shared quiz engine's.
import { defaultSdk, quizEngine, PHASE_DURATIONS as QUIZ_DURATIONS } from '../_sdk/index.js';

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

export function buildMixedQuestions(genres, amount, usedIds, rng = Math.random, language = 'en') {
  const taken = new Set(usedIds);
  const questions = [];
  let previous = null;
  while (questions.length < amount) {
    const cycle = [...genres];
    for (let i = cycle.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [cycle[i], cycle[j]] = [cycle[j], cycle[i]];
    }
    if (cycle.length > 1 && cycle[0] === previous) {
      [cycle[0], cycle[1]] = [cycle[1], cycle[0]];
    }
    let added = false;
    for (const genre of cycle) {
      if (questions.length >= amount) break;
      const [q] = buildMusicQuestions(genre.tracks, 1, {
        usedIds: taken, category: genre.playlist.name, rng, offset: questions.length, language,
      });
      if (!q) continue;
      taken.add(q.id);
      questions.push(q);
      previous = genre;
      added = true;
    }
    if (!added) break;
  }
  return questions;
}

/** The lobby offers 5, 10 and 15, and an API start may ask for up to 50. Anything else a phone sends becomes the usual 10. */
const questionsWanted = n => (Number.isInteger(n) && n >= 1 && n <= 50 ? n : 10);

const musicQuiz = {
  ...quizEngine,

  async prepare(config, { usedQuestionIds }) {
    const amount = questionsWanted(config.questionCount);
    const { language = 'en' } = config;

    // Fresh tracks every game: Deezer preview URLs expire after ~30 minutes
    const results = await Promise.all(musicPlaylists().map(async playlist => ({
      playlist,
      result: await fetchPlaylistTracks(playlist.id),
    })));
    const genres = results
      .filter(({ result }) => result.ok && result.tracks.length >= 4)
      .map(({ playlist, result }) => ({ playlist, tracks: result.tracks }));
    if (genres.length === 0) {
      const firstError = results.find(r => !r.result.ok)?.result.error.message || 'no playable songs';
      throw new Error(`Failed to load music: ${firstError}`);
    }

    const selected = buildMixedQuestions(genres, amount, usedQuestionIds, Math.random, language);
    const excluded = new Set([...usedQuestionIds, ...selected.map(q => q.id)]);
    for (const id of usedQuestionIds) {
      if (selected.length >= amount) break;
      if (selected.some(q => q.id === id)) continue;
      excluded.delete(id);
      const extra = buildMixedQuestions(genres, 1, excluded, Math.random, language);
      if (extra.length) {
        const genre = genres.find(g => g.tracks.some(t => 'dz_' + t.id === extra[0].id));
        const [question] = buildMusicQuestions(genre.tracks, 1, {
          usedIds: new Set(genre.tracks.filter(t => 'dz_' + t.id !== extra[0].id).map(t => 'dz_' + t.id)),
          category: genre.playlist.name,
          offset: selected.length,
          language,
        });
        selected.push(question);
        excluded.add(question.id);
      }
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
