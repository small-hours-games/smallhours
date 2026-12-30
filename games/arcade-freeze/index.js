import rules from './rules.js';
import stats from './stats.js';

// Freeze (issue #163, the phone-motion pivot): dance while the music plays, freeze
// when it stops. Hidden until it has been tried on real phones on dev.smallhours.se.
export default function defineGame() {
  return {
    ...rules,
    stats,
    id: 'freeze',
    aliases: ['arcade-freeze'],
    category: 'arcade',
    order: 9,
    label: 'Freeze!',
    icon: '🧊',
    theme: { color: '#38bdf8' },
    hidden: true, // toggle on in /admin -> Lobby Visibility once tried on real phones
    min: 1,
    max: 8,
    blurb: '1–8 players • Dance with your phone, freeze when the music stops!',
    tagline: 'dance, then hold still',
    taglineSv: 'dansa och stå sedan blickstilla',
    about: 'Dance with your phone while the music plays, then hold still when it stops.',
    aboutSv: 'Dansa med mobilen medan musiken spelar och stå still när den tystnar.',
    music: true,
    hasOptions: true,   // client/lib/options.js
    roundCountdown: false,
  };
}
Object.assign(defineGame, defineGame());
