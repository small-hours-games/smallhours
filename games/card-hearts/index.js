import rules, { configureRules } from './rules.js';
import { chooseHeartsAction, configureBot } from './bot.js';
import stats from './stats.js';

// A full trick stays on the table long enough to be read before the next AI move.
const showTime = state => (state.lastEvent?.kind === 'trick' ? 2_600 : 1_000);

export default function defineGame(sdk) {
  if (sdk?.cards) configureRules(sdk.cards);
  if (sdk?.bots) configureBot(sdk.bots);
  return {
    ...rules,
    id: 'card-hearts',
    aliases: ['hearts'],
    category: 'card',
    hasOptions: true,
    order: 6,
    label: 'Hearts',
    icon: '♥️',
    theme: { color: '#f43f5e' },
    hidden: true, // toggle on in /admin -> Lobby Visibility once tried on real phones
    min: 4,
    max: 4,
    blurb: '4 players, 2 teams • Dodge the hearts and the queen of spades!',
    tagline: 'two teams, dodge the hearts',
    taglineSv: 'två lag, akta er för hjärter',
    about: 'Four players in two teams. Avoid the hearts and the queen of spades.',
    aboutSv: 'Fyra spelare i två lag. Undvik hjärter och spader dam.',
    soloBlurb: 'Solo with AI • A robot partner against two robots',
    music: true,
    ai: { default: 3, max: 3, cardsPerSeat: 13, choose: chooseHeartsAction, delay: showTime },
    stats,
  };
}
Object.assign(defineGame, defineGame());
