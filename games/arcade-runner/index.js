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
    blurb: '1–4 players • Dodge, jump and slide from midnight to sunrise, fly, bump rivals, spell H-O-U-R-S and cross the line with the most points',
    tagline: 'swipe to dodge, jump and slide',
    taglineSv: 'svep för att väja, hoppa och glida',
    about: 'Swipe to change lanes, jump and slide, grab a jet pack, and outscore your rivals on a run through the city from midnight to sunrise.',
    aboutSv: 'Svep för att byta fil, hoppa och glida, ta en jetpack och samla fler poäng än rivalerna på ett lopp genom staden från midnatt till soluppgång.',
    soloBlurb: 'Solo vs AI • Race the robots through the city from midnight to sunrise',
    music: true,
    roundCountdown: false,
    // The TV runs the race, so only the TV may say how it stands and how it ended.
    hostActions: ['raceProgress', 'reportRaceEnd'],
    // The TV's race drives the AI runners; the engine's bot hook stays idle.
    ai: { default: 1, max: 3, choose: () => null },
  };
}
Object.assign(defineGame, defineGame());
