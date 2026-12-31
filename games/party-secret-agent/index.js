import rules from './rules.js';
import stats from './stats.js';

// Secret Agent: everyone sees the same word on their phone, except one. Hidden until
// it has been tried with real people on dev.smallhours.se.
export default function defineGame() {
  return {
    ...rules,
    stats,
    id: 'party-secret-agent',
    category: 'party',
    order: 12,
    label: 'Secret Agent',
    icon: '🕵️',
    theme: { color: '#fb7185' },
    hidden: true, // toggle on in /admin -> Lobby Visibility once tried
    min: 3,
    max: 12,
    blurb: '3–12 players • Everyone knows the word, except one. Find the agent!',
    tagline: 'find the one who is bluffing',
    taglineSv: 'hitta den som bluffar',
    about: 'Everyone gets the secret word except one. Give clues, then vote for who is bluffing.',
    aboutSv: 'Alla utom en får det hemliga ordet. Ge ledtrådar och rösta sedan på den som bluffar.',
    music: true,
    roundCountdown: false,
    hasOptions: true,
  };
}
Object.assign(defineGame, defineGame());
