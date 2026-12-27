import rules from './rules.js';

export default function defineGame() {
  return {
    ...rules,
    id: 'runner',
    aliases: ['arcade-runner'],
    category: 'arcade',
    order: 10,
    label: 'Midnight Runner',
    icon: '⚡',
    theme: { color: '#f472b6' },
    min: 1,
    max: 4,
    blurb: '1–4 players • Run on truck roofs, dodge walls, bump rivals & collect H-O-U-R-S!',
    tagline: 'swipe to dodge, raise to jump',
    soloBlurb: 'Solo vs AI • Race the synthwave cosmos and outlast the bots!',
    music: true,
    roundCountdown: false,
    // The TV runs the race, so only the TV may say how it ended.
    hostActions: ['reportRaceEnd'],
    // TV 60 FPS runner simulation drives AI rivals; engine bot hook stays idle.
    ai: { default: 1, max: 3, choose: () => null },
  };
}
Object.assign(defineGame, defineGame());
