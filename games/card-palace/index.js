import rules, { configureRules } from './rules.js';
import { choosePalaceAction, configureBot } from './bot.js';
import stats from './stats.js';

// Let the TV finish showing a move, and the table read it, before the next bot move. A card flies
// at most ~0.5 s; a burn, or a blind card that sends the pile to the hand, takes ~1.3 s.
const SHOW_MS = { play: 1_000, burn: 1_500, 'blind-miss': 1_600 };
const afterFlight = state => SHOW_MS[state.lastEvent?.kind];

export default function defineGame(sdk) {
  if (sdk?.cards) configureRules(sdk.cards);
  if (sdk?.bots) configureBot(sdk.bots);
  return {
    ...rules,
    id: 'card-palace',
    aliases: ['shithead', 'palace'],
    category: 'card',
    hasOptions: true,
    order: 3,
    label: 'Palace',
    icon: '👑',
    theme: { color: '#facc15' },
    min: 2,
    max: 6,
    blurb: '2–6 players • Beat the pile, don’t be last!',
    tagline: 'beat the pile',
    taglineSv: 'bli av med korten först',
    about: 'Match or beat the top card, empty your hand, and don’t be the last one holding cards.',
    aboutSv: 'Matcha eller slå det översta kortet, töm handen och bli inte sist kvar med kort.',
    soloBlurb: 'Solo vs AI • Beat the bots, don’t be last!',
    music: true,
    ai: { default: 2, max: 4, cardsPerSeat: 9, choose: choosePalaceAction, delay: afterFlight },
    stats,
  };
}
