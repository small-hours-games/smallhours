import rules from './rules.js';

export default function defineGame() {
  return {
    ...rules,
    id: 'stroke-lab',
    aliases: ['dev-stroke-lab'],
    category: 'dev',
    status: 'dev',
    order: 98,
    label: 'Stroke Lab',
    icon: '🏓',
    theme: { color: '#d92b3a' },
    hasUi: true,
    hidden: true, // Development game: toggle on/off in /admin -> Lobby Visibility
    min: 1,
    max: 4,
    blurb: 'Dev tool • Records real table tennis strokes, 3 minutes',
    tagline: 'record your strokes',
    taglineSv: 'spela in dina slag',
    music: false,
    roundCountdown: false,
  };
}
