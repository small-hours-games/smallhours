import rules from './rules.js';

export default function defineGame() {
  return {
    ...rules,
    id: 'pingpong',
    aliases: ['arcade-ping-pong'],
    category: 'arcade',
    order: 11,
    label: 'Small Hours Ping Pong',
    icon: '🏓',
    theme: { color: '#fb7185' },
    min: 2,
    max: 2,
    hidden: true, // in development: turn it on in /admin
    blurb: '1v1 • Your phone is the racket. Split screen, first to 11!',
    soloBlurb: 'Solo vs AI • Your phone is the racket!',
    music: true,
    roundCountdown: false,
    // The TV plays the AI racket; the engine's bot hook stays idle.
    ai: { default: 1, max: 1, choose: () => null },
  };
}
Object.assign(defineGame, defineGame());
