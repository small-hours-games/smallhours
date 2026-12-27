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
    blurb: '1–4 players • Run on truck roofs, dodge walls, bump rivals, spell H-O-U-R-S and cross the line with the most points',
    tagline: 'swipe to dodge, raise to jump',
    taglineSv: 'svep åt sidan, lyft för att hoppa',
    about: 'Swipe to change lanes, raise your phone to jump, and outscore your rivals on a night road.',
    aboutSv: 'Svep för att byta fil, lyft mobilen för att hoppa och ta fler poäng än rivalerna på en nattlig väg.',
    soloBlurb: 'Solo vs AI • Race the robots down the night road to the finish line',
    music: true,
    roundCountdown: false,
    // The TV runs the race, so only the TV may say how it stands and how it ended.
    hostActions: ['raceProgress', 'reportRaceEnd'],
    // The TV's race drives the AI runners; the engine's bot hook stays idle.
    ai: { default: 1, max: 3, choose: () => null },
  };
}
Object.assign(defineGame, defineGame());
