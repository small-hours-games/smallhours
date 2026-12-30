import rules, { PHASE_DURATIONS, configureRules } from './rules.js';

export default function defineGame(sdk) {
  if (sdk?.content) configureRules(sdk.content);
  return {
    ...rules,
    id: 'music-quiz',
    aliases: ['quiz-music'],
    category: 'quiz',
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
    about: 'Hear a short clip from a song and pick the right answer on your phone.',
    aboutSv: 'Hör ett kort klipp ur en låt och välj rätt svar på mobilen.',
    phases: PHASE_DURATIONS,
    hasOptions: true,
    privateKeys: ['hasAnswered', 'selectedAnswer', 'eliminatedAnswers'],
  };
}
