import rules, { PHASE_DURATIONS, configureRules } from './rules.js';
import stats from './stats.js';

export default function defineGame(sdk) {
  if (sdk?.content) configureRules(sdk.content);
  return {
    ...rules,
    id: 'music-quiz',
    aliases: ['quiz-music'],
    category: 'quiz',
    categoryVote: true,
    screensFrom: ['quiz'],   // client/ only registers the quiz's screens
    potEligible: true,
    order: 2,
    label: 'Music Quiz',
    icon: '🎵',
    theme: { color: '#a78bfa' },
    min: 1,
    max: 20,
    blurb: 'Audio trivia • Hear the track & guess the hit',
    tagline: 'hear the track, guess the hit',
    taglineSv: 'hör låten, gissa hiten',
    about: 'Vote for the music you like, hear a short clip and pick the right answer.',
    aboutSv: 'Rösta på musiken du gillar, hör ett kort klipp och välj rätt svar.',
    phases: PHASE_DURATIONS,
    stats,
    hasOptions: true,
    privateKeys: ['hasAnswered', 'selectedAnswer', 'eliminatedAnswers'],
  };
}
