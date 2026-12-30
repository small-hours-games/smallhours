import rules from './rules.js';
import stats from './stats.js';

export default function defineGame() {
  return {
    ...rules,
    stats,
    id: 'arcade-racing',
    category: 'arcade',
    order: 7,
    label: 'Racing',
    icon: '🏎️',
    theme: { color: '#facc15' },
    hidden: true, // until the driving has been approved on real phones and the TV
    min: 1,
    max: 4,
    robots: true, // the TV drives the empty cars
    blurb: '1–4 players • Your phone is the steering wheel. Drift, boost and race on a split screen!',
    tagline: 'your phone is the wheel',
    taglineSv: 'mobilen är ratten',
    about: 'Hold your phone like a steering wheel, drift through corners and race up to three friends.',
    aboutSv: 'Håll mobilen som en ratt, sladda genom kurvorna och kör ikapp med upp till tre vänner.',
    music: false, // the engines are the music for now
    hasOptions: true,   // client/lib/options.js
    roundCountdown: false,
  };
}
Object.assign(defineGame, defineGame());
