import rules from './rules.js';
import stats from './stats.js';

export default function defineGame() {
  return {
    ...rules,
    stats,
    id: 'tennis',
    aliases: ['arcade-tennis'],
    category: 'arcade',
    order: 9,
    label: 'Tennis',
    icon: '🎾',
    theme: { color: '#a3e635' },
    min: 2,
    max: 2,
    blurb: '1v1 • Your phone is the racket. Split screen: rally, lob and smash!',
    tagline: 'your phone is the racket',
    taglineSv: 'mobilen är racketen',
    about: 'Swing your phone to serve, lob and smash, against a friend or the computer.',
    aboutSv: 'Svinga mobilen för att serva, lobba och smasha, mot en vän eller datorn.',
    soloBlurb: 'Solo vs AI • Your phone is the racket!',
    music: true,
    hasOptions: true,   // client/lib/options.js
    roundCountdown: false,
    // The TV plays the AI player; the engine's bot hook stays idle.
    ai: { default: 1, max: 1, choose: () => null },
  };
}
Object.assign(defineGame, defineGame());
