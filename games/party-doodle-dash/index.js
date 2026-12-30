import rules from './rules.js';
import stats from './stats.js';

// Doodle Dash: draw the word before the AI's time runs out. The recogniser is trained
// on the Quick, Draw! dataset (CC BY 4.0), see words.js and scripts/doodle-train.py.
// Hidden until it has been tried on real phones on dev.smallhours.se.
export default function defineGame() {
  return {
    ...rules,
    stats,
    id: 'doodle-dash',
    aliases: ['party-doodle-dash'],
    category: 'party',
    order: 13,
    label: 'Doodle Dash',
    icon: '✏️',
    theme: { color: '#fb923c' },
    hidden: true, // toggle on in /admin -> Lobby Visibility once tried on real phones
    min: 1,
    max: 8,
    blurb: '1–8 players • Draw the word before the AI runs out of patience',
    tagline: 'draw it so the AI gets it',
    taglineSv: 'rita så att AI:n förstår',
    about: 'Draw the word on your phone in 20 seconds. The sooner the AI gets it, the more you score.',
    aboutSv: 'Rita ordet på mobilen på 20 sekunder. Ju snabbare AI:n förstår, desto mer poäng får du.',
    music: true,
    roundCountdown: false,
    hasOptions: true,
  };
}
Object.assign(defineGame, defineGame());
