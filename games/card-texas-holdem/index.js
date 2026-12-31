import rules, { configureRules } from './rules.js';
import { chooseHoldemAction, configureBot } from './bot.js';
import stats from './stats.js';

// The TV shows a new hand being dealt, or bets going to the pot and new cards, before the next AI move.
const showMs = state => {
  if (Object.values(state.acted || {}).some(Boolean)) return undefined;
  return state.board?.length ? 2_300 : 2_600;
};

export default function defineGame(sdk) {
  if (sdk?.cards) configureRules(sdk.cards);
  if (sdk?.bots) configureBot(sdk.bots);
  return {
    ...rules,
    id: 'card-texas-holdem',
    aliases: ['texas-holdem'],
    category: 'card',
    hasOptions: true,
    order: 7,
    label: "Texas Hold'em",
    icon: '🤠',
    theme: { color: '#2dd4bf' },
    min: 2,
    max: 8,
    blurb: '2–8 players • No-Limit Hold’em on the TV, hole cards on your phone!',
    tagline: 'bluff your friends',
    taglineSv: 'bluffa dina vänner',
    about: 'Your cards stay on your phone while the bets and shared cards play out on the TV.',
    aboutSv: 'Dina kort stannar på mobilen medan insatserna och de gemensamma korten visas på TV:n.',
    soloBlurb: 'Solo vs AI • Play No-Limit Hold’em against the bots!',
    music: true,
    roundCountdown: false,
    phases: { showdown: 30_000 },
    ai: { default: 3, max: 5, choose: chooseHoldemAction, delay: showMs },
    privateKeys: ['myHand', 'myToCall', 'myMinRaiseTo', 'myMaxBetTo', 'myCanCheck'],
    stats,
  };
}
