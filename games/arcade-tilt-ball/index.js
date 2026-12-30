import rules from './rules.js';
import stats from './stats.js';

export default function defineGame() {
  return {
    ...rules,
    stats,
    id: 'tilt-ball',
    aliases: ['arcade-tilt-ball'],
    category: 'arcade',
    order: 8,
    label: 'Tilt-Ball Arena',
    icon: '🔮',
    theme: { color: '#c084fc' },
    min: 2,
    max: 8,
    blurb: '2–8 players • Tilt your phone to knock rivals off the shrinking arena!',
    tagline: 'tilt to knock rivals off',
    taglineSv: 'luta och knuffa ut de andra',
    about: 'Tilt your phone to roll your marble and knock the others off a shrinking arena.',
    aboutSv: 'Luta mobilen för att rulla din kula och knuffa ut de andra från en krympande arena.',
    soloBlurb: 'Solo vs AI • Knock the bots off the shrinking arena!',
    music: true,
    hasOptions: true,   // client/lib/options.js
    roundCountdown: false,
    // TV physics steers bot_N marbles at 60 FPS; engine bot hook stays idle.
    ai: { default: 3, max: 5, choose: () => null },
  };
}
Object.assign(defineGame, defineGame());
