// Game catalog helpers for the phone and the TV. The server writes the list itself
// (SH_GAMES) into the page, from the manifests in games/.

function shGame(type) {
  return SH_GAMES.find(g => g.type === type || (Array.isArray(g.aliases) && g.aliases.includes(type)))
    || { type: type, label: type, icon: '🎮', min: 1, max: 99, hasUi: false };
}

// The TV lobby's sections, by the category in each manifest. A game with another category
// (dev tools, for example) goes in "More games", so it always shows somewhere.
var SH_SECTIONS = [
  { id: 'quiz', title: 'Quiz games', hint: 'Answer on your phone', color: '#38bdf8' },
  { id: 'card', title: 'Card games', hint: 'Your hand is on your phone', color: '#fb7185' },
  { id: 'arcade', title: 'Action games', hint: 'Your phone is the controller', color: '#c084fc' },
  { id: 'more', title: 'More games', hint: '', color: '#facc15' },
];

/** Games grouped by section, in catalog order, without the empty sections. */
function shSections(games) {
  return SH_SECTIONS.map(s => Object.assign({}, s, {
    games: games.filter(g => (SH_SECTIONS.some(x => x.id === g.category) ? g.category : 'more') === s.id),
  })).filter(s => s.games.length);
}

/** "2–6 players, beat the pile" */
function shTileText(g) {
  if (!g.tagline) return g.blurb || '';
  return (g.min === g.max ? g.min : g.min + '–' + g.max) + ' players, ' + g.tagline;
}

// Emoji for an OpenTrivia category name (featured: Music, Geography).
function shCategoryIcon(name) {
  var n = (name || '').toLowerCase();
  var table = [
    // Most specific first: "Cartoon" contains "art", "Musicals" contains "music".
    ['musical', '🎭'], ['music', '🎵'], ['anime', '🍥'], ['cartoon', '🍿'], ['geograph', '🌍'],
    ['computer', '💻'], ['gadget', '📱'], ['math', '➗'], ['nature', '🌿'], ['science', '🔬'],
    ['history', '🏛️'], ['sport', '⚽'], ['film', '🎬'], ['television', '📺'], ['book', '📚'],
    ['video game', '🕹️'], ['board game', '♟️'], ['anim', '🐾'], ['vehicle', '🚗'], ['art', '🎨'],
    ['celebr', '🌟'], ['mytholog', '⚡'], ['politic', '🗳️'], ['comic', '💥'], ['general', '💡'],
  ];
  for (var i = 0; i < table.length; i++) if (n.indexOf(table[i][0]) !== -1) return table[i][1];
  return '❓';
}

// "Entertainment: Music" -> "Music"
function shCategoryLabel(name) {
  return String(name || '').replace(/^(Entertainment|Science):\s*/, '');
}
