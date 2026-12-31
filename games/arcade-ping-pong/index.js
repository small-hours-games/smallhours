import rules from './rules.js';
import stats from './stats.js';

export default function defineGame() {
  return {
    ...rules,
    stats,
    id: 'pingpong',
    aliases: ['arcade-ping-pong'],
    category: 'arcade',
    order: 11,
    label: 'Ping Pong',
    icon: '🏓',
    theme: { color: '#ff5c4d' },
    min: 2,
    max: 2,
    blurb: '1v1 • Your phone is the racket. Split screen, first to 11!',
    tagline: 'your phone is the racket',
    taglineSv: 'mobilen är racketen',
    about: 'Your phone is the racket. Swing it to play a friend or the computer, first to 11.',
    aboutSv: 'Mobilen är racketen. Svinga den mot en vän eller datorn, först till 11.',
    soloBlurb: 'Solo vs AI • Your phone is the racket!',
    music: true,
    hasOptions: true,   // client/lib/options.js
    roundCountdown: false,
    // The TV plays the AI racket; the engine's bot hook stays idle.
    ai: { default: 1, max: 1, choose: () => null },
  };
}
Object.assign(defineGame, defineGame());
