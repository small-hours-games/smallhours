import rules, { configureRules } from './rules.js';
import { choosePalaceAction, configureBot } from './bot.js';

// Let a card finish its flight to the pile on the TV (tcFlightMs, at most ~0.5 s) and the
// table read it before the next bot move.
const AFTER_FLIGHT_MS = 1_000;
const FLIGHT_EVENTS = new Set(['play', 'burn', 'blind-miss']);
const afterFlight = state => (FLIGHT_EVENTS.has(state.lastEvent?.kind) ? AFTER_FLIGHT_MS : undefined);

export default function defineGame(sdk) {
  if (sdk?.cards) configureRules(sdk.cards);
  if (sdk?.bots) configureBot(sdk.bots);
  return {
    ...rules,
    id: 'card-palace',
    aliases: ['shithead', 'palace'],
    category: 'card',
    order: 3,
    label: 'Palace',
    icon: '👑',
    theme: { color: '#facc15' },
    min: 2,
    max: 6,
    blurb: '2–6 players • Beat the pile, don’t be last!',
    tagline: 'beat the pile',
    soloBlurb: 'Solo vs AI • Beat the bots, don’t be last!',
    music: true,
    ai: { default: 2, max: 4, cardsPerSeat: 9, choose: choosePalaceAction, delay: afterFlight },
    privateKeys: ['swapConfirmed'],
  };
}
