import rules from './rules.js';
import stats from './stats.js';

// Bluff Quiz: write a false answer to an odd fact, then find the true one. Hidden until
// it has been tried with real people on dev.smallhours.se.
export default function defineGame() {
  return {
    ...rules,
    id: 'quiz-bluff',
    category: 'quiz',
    order: 3,
    label: 'Bluff Quiz',
    icon: '🤥',
    theme: { color: '#a78bfa' },
    hidden: true, // toggle on in /admin -> Lobby Visibility once tried
    min: 2,
    max: 12,
    blurb: '2–12 players • Make up a lie, then spot the truth',
    tagline: 'fool your friends with a lie',
    taglineSv: 'lura dina vänner med en lögn',
    about: 'Invent a false answer to an odd fact, then find the true one among everyone’s lies.',
    aboutSv: 'Hitta på ett falskt svar om ett udda faktum och hitta sedan det sanna bland allas lögner.',
    music: true,
    roundCountdown: false,
    hasOptions: true,
    stats,
  };
}
Object.assign(defineGame, defineGame());
