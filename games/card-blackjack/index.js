import rules, { configureRules } from './rules.js';
import stats from './stats.js';

export default function defineGame(sdk) {
  if (sdk?.cards) configureRules(sdk.cards);
  return {
    ...rules,
    id: 'card-blackjack',
    aliases: ['blackjack'],
    category: 'card',
    hasOptions: true,
    order: 6,
    label: 'Blackjack',
    icon: '🃏',
    theme: { color: '#34d399' },
    min: 1,
    max: 8,
    blurb: '1–8 players • Beat the dealer to 21 without busting!',
    tagline: 'beat the dealer',
    taglineSv: 'slå dealern',
    about: 'Bet chips and get closer to 21 than the dealer. Split pairs or double down.',
    aboutSv: 'Satsa marker och kom närmare 21 än dealern. Dela par eller dubbla insatsen.',
    soloBlurb: 'Solo vs Dealer • Bet chips, hit, stand or double down!',
    music: true,
    roundCountdown: false,
    phases: { settled: 30_000 },
    privateKeys: ['mySeat', 'myCanDouble', 'myCanSplit'],
    stats,
  };
}
