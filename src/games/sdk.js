// Small Hours - Platform SDK injected into game plugins
// Games export `export default function defineGame(sdk) { ... }` so they never need
// relative ../../src/ imports and can live in a separate `games` repository.

import { SUITS, createDeck, shuffle, deal } from '../cards/deck.js';
import { AI_PERSONAS, personaFor } from '../engine/bots/personas.js';
import { createGame, processAction, getView, checkEnd } from '../engine/engine.js';
import { fetchQuestions, fetchCategories, MAIN_CATEGORY_IDS } from '../fetcher/cached-fetcher.js';
import { warmQuizNarration } from '../fetcher/cached-narration.js';
import { enrichQuestionsWithImages } from '../fetcher/cached-question-images.js';
import { translateQuestions, questionsFor } from '../fetcher/question-translations.js';
import { musicPlaylists, fetchPlaylistTracks, buildMusicQuestions } from '../fetcher/deezer.js';
import { createQuizEngine, quizEngine, PHASE_DURATIONS, seededShuffle, easierFirst } from './quiz-engine.js';

/** The topics Quiz offers, in display order (music has its own Music Quiz game). */
async function quizCategories() {
  const result = await fetchCategories();
  if (!result.ok) throw new Error(result.error.message);
  return MAIN_CATEGORY_IDS.map(id => result.categories.find(c => c.id === id)).filter(Boolean);
}

export function createPlatformSdk(overrides = {}) {
  return Object.freeze({
    version: '1.1.0', // raise the minor when something is added, the major when something breaks
    cards: Object.freeze({
      SUITS,
      createDeck,
      shuffle,
      deal,
      ...(overrides.cards || {}),
    }),
    bots: Object.freeze({
      AI_PERSONAS,
      personaFor,
      ...(overrides.bots || {}),
    }),
    content: Object.freeze({
      quizCategories,
      fetchQuestions,
      warmQuizNarration,
      enrichQuestionsWithImages,
      translateQuestions,
      questionsFor,
      musicPlaylists,
      fetchPlaylistTracks,
      buildMusicQuestions,
      ...(overrides.content || {}),
    }),
    quiz: Object.freeze({
      createQuizEngine,
      quizEngine,
      PHASE_DURATIONS,
      seededShuffle,
      easierFirst,
      ...(overrides.quiz || {}),
    }),
    engine: Object.freeze({
      createGame,
      processAction,
      getView,
      checkEnd,
      ...(overrides.engine || {}),
    }),
  });
}

export const platformSdk = createPlatformSdk();
