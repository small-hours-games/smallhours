import rules from './rules.js';

export default function defineGame() {
  return {
    ...rules,
    id: 'arcade-racing',
    category: 'arcade',
    order: 7,
    label: 'Small Hours Racing',
    icon: '🏎️',
    theme: { color: '#facc15' },
    hidden: true, // until the driving has been approved on real phones and the TV
    min: 1,
    max: 4,
    blurb: '1–4 players • Your phone is the steering wheel. Drift, boost and race on a split screen!',
    tagline: 'your phone is the wheel',
    music: false, // the engines are the music for now
    roundCountdown: false,
  };
}
Object.assign(defineGame, defineGame());
