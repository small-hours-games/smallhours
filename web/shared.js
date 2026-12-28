// Files the website shares with the games. There is one copy, in the repo's public/ folder; the website
// serves them under /site/ and web/pack.mjs puts just these in its image, so the page looks right even
// while the game server restarts. .github/workflows/web.yml builds a new website when one of them changes.
export const SHARED = [
  'css/light-lobby.css',
  'js/build-info.js',
  'js/games.js',
  'js/scan-zoom.js',
  'js/tailwind-config.js',
  'images/smallhours-favicon.png',
  'images/smallhours-icon.png',
  'images/smallhours-icon.svg',
  'images/smallhours-logo.svg',
  'images/smallhours-mark.svg',
  ...['bot-brain', 'bot-glitch', 'bot-nova', 'bot-rocket', 'bot-sat', 'fox', 'frog', 'lion', 'octopus', 'panda', 'penguin', 'tiger', 'unicorn', 'whale']
    .map(who => `characters/portraits/${who}.webp`),
];
