import rules, { configureRules } from './rules.js';
import { chooseGinAction } from './bot.js';
import stats from './stats.js';

export default function defineGame(sdk) {
  if (sdk?.cards) configureRules(sdk.cards);
  return {
    ...rules,
    id: 'card-gin-rummy',
    aliases: ['gin-rummy'],
    category: 'card',
    hasOptions: true,
    roundUnit: 'Hand',
    order: 4,
    label: 'Gin Rummy',
    icon: '♠️',
    theme: { color: '#fb7185' },
    min: 2,
    max: 2,
    blurb: '2 players • Build sets & runs, knock low!',
    tagline: 'build sets and runs',
    taglineSv: 'samla par och stegar',
    about: 'Collect sets and runs, then knock before your opponent does. A calm duel for two.',
    aboutSv: 'Samla grupper och stegar och knacka före din motståndare. En lugn duell för två.',
    soloBlurb: 'Solo vs AI • Knock before Nova-7 does!',
    music: true,
    // The TV gathers and deals the cards itself: a countdown would cover just that, and it
    // came only when somebody tapped, not when the time between hands ran out.
    roundCountdown: false,
    ai: {
      default: 1, max: 1, choose: chooseGinAction,
      // A new hand is dealt on the TV first; every other move takes the usual pause.
      delay: s => (s.phase === 'first_turn' && !s.lastEvent ? 4600 : undefined),
    },
    privateKeys: ['canKnock', 'lastDrawnCardId'],
    stats,
  };
}
