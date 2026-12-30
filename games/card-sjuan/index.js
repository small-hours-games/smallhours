import rules, { configureRules } from './rules.js';
import { chooseSjuanAction, configureBot } from './bot.js';
import stats from './stats.js';

export default function defineGame(sdk) {
  if (sdk?.cards) configureRules(sdk.cards);
  if (sdk?.bots) configureBot(sdk.bots);
  return {
    ...rules,
    id: 'card-sjuan',
    aliases: ['sjuan'],
    category: 'card',
    order: 5,
    label: 'Sjuan',
    icon: '7️⃣',
    theme: { color: '#fb923c' },
    min: 2,
    max: 8,
    blurb: '2–8 players • Build from the sevens, be first out!',
    tagline: 'build from the sevens',
    taglineSv: 'bygg från sjuorna',
    about: 'Build each suit up or down from the seven. Empty your hand first to win.',
    aboutSv: 'Bygg varje färg uppåt och nedåt från sjuan. Den som först tömmer handen vinner.',
    // round counts moves here: a countdown before each would cover the table after every card.
    roundCountdown: false,
    soloBlurb: 'Solo vs AI • Build from the sevens, beat the bots!',
    music: true,
    ai: { default: 2, max: 4, choose: chooseSjuanAction },
    stats,
  };
}
