import rules, { PHASE_DURATIONS, configureRules } from './rules.js';
import stats from './stats.js';

export default function defineGame(sdk) {
  if (sdk?.content) configureRules(sdk.content);
  return {
    ...rules,
    id: 'quiz',
    aliases: ['quiz-trivia'],
    category: 'quiz',
    categoryVote: true,
    potEligible: true,
    order: 1,
    label: 'Quiz',
    title: 'Quiz Time',
    icon: '🎯',
    theme: { color: '#38bdf8' },
    min: 1,
    max: 20,
    blurb: 'Trivia challenge • Pick a topic & race the clock',
    tagline: 'pick a topic and race the clock',
    taglineSv: 'välj ämne och tävla mot klockan',
    about: 'Vote for a topic, answer on your phone, and hear a host read the questions aloud.',
    aboutSv: 'Rösta på ett ämne, svara på mobilen och hör en programledare läsa frågorna högt.',
    music: true,
    phases: PHASE_DURATIONS,
    stats,
    hasOptions: true,
    privateKeys: ['hasAnswered', 'selectedAnswer', 'eliminatedAnswers'],
  };
}
