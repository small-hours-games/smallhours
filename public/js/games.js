// Game catalog helpers for the phone and the TV. The server writes the list itself
// (SH_GAMES) into the page, from the manifests in games/.

function shGame(type) {
  return SH_GAMES.find(g => g.type === type || (Array.isArray(g.aliases) && g.aliases.includes(type)))
    || { type: type, label: type, icon: '🎮', min: 1, max: 99, hasUi: false };
}

// The lobby's sections on the TV and the phones, by the category in each manifest. A game with another category
// (dev tools, for example) goes in "More games", so it always shows somewhere.
var SH_SECTIONS = [
  { id: 'quiz', title: 'Quiz games', hint: 'Answer on your phone', color: '#38bdf8' },
  { id: 'arcade', title: 'Action games', hint: 'Your phone is the controller', color: '#c084fc' },
  { id: 'party', title: 'Party games', hint: 'Talk, bluff and laugh', color: '#4ade80' },
  { id: 'card', title: 'Card games', hint: 'Your hand is on your phone', color: '#fb7185' },
  { id: 'more', title: 'More games', hint: '', color: '#facc15' },
];

/** Games grouped by section, in catalog order, without the empty sections. */
function shSections(games) {
  return SH_SECTIONS.map(s => Object.assign({}, s, {
    games: games.filter(g => (SH_SECTIONS.some(x => x.id === g.category) ? g.category : 'more') === s.id),
  })).filter(s => s.games.length);
}

/** "beat the pile", in the room's language. */
function shTagline(g) {
  return (SH.settings().language === 'sv' && g.taglineSv) || g.tagline;
}

/** "2–6 players, beat the pile" */
function shTileText(g) {
  if (!g.tagline) return g.blurb || '';
  return tr('{n} players, {what}', { n: g.min === g.max ? g.min : g.min + '–' + g.max, what: shTagline(g) });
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

// --- The lobby, drawn the same way on the TV and the phones ---
// Both pages load escapeHtml. The TV draws plain tiles; a phone passes `vote`, which makes each
// tile a button and marks the player's own pick. Styles: public/css/arcade-lobby.css.

// A topic's or genre's picture (public/images/categories/<slug>.svg) and its colour, dark enough for white text.
var SH_TOPICS = {
  'General Knowledge': { slug: 'general-knowledge', color: '#7c3aed' },
  'Geography': { slug: 'geography', color: '#0e7490' },
  'History': { slug: 'history', color: '#a16207' },
  'Science & Nature': { slug: 'science-nature', color: '#15803d' },
  'Sports': { slug: 'sports', color: '#c2410c' },
  'Film': { slug: 'film', color: '#be185d' },
  '80s Hits': { slug: '80s-hits', color: '#c026d3' },
  '90s Hits': { slug: '90s-hits', color: '#0f766e' },
  '00s Hits': { slug: '00s-hits', color: '#2563eb' },
  "Today's Top Hits": { slug: 'todays-top-hits', color: '#c2410c' },
  'Swedish Hits': { slug: 'swedish-hits', color: '#1d4ed8' },
  'Eurovision Winners': { slug: 'eurovision-winners', color: '#6d28d9' },
  'Rock Essentials': { slug: 'rock-essentials', color: '#b91c1c' },
  'Disco Super Hits': { slug: 'disco-super-hits', color: '#b45309' },
  'Mix': { slug: 'mix', color: '#15803d' },
};
// A category without a picture: its emoji, with dark words on one of these.
var SH_TOPIC_COLORS = ['#38bdf8', '#a78bfa', '#fb7185', '#facc15', '#34d399', '#fb923c', '#2dd4bf', '#f472b6'];

/** One game. t: type, tile (the game's action picture, which fills it) or art, label, text, color, count, leading, faces, and on a
    phone attrs (makes it a button) and mine. */
function shLobbyTile(t) {
  const color = /^#[0-9a-f]{6}$/i.test(t.color || '') ? ' style="--game-color:' + t.color + '"' : '';
  const tag = t.attrs ? 'button' : 'div';
  const flag = t.mine ? tr('✓ Your vote') : t.leading ? tr('Most picked') : '';
  // The simple board: the game's colour and its words, no picture and no icon.
  const plain = SH.settings().simpleTiles;
  return '<' + tag + ' class="lobby-game-option' + (plain ? ' is-plain' : t.tile ? ' has-picture' : '') + ((t.attrs ? t.mine : t.leading) ? ' is-selected' : '') + '" data-game="' + escapeHtml(t.type) + '"' +
    (t.attrs ? ' aria-pressed="' + !!t.mine + '" ' + t.attrs : '') + color + '>' +
    (plain ? '' : '<span class="tile-art" aria-hidden="true">' + (t.tile ? '<img src="' + escapeHtml(t.tile) + '" alt="">' : escapeHtml(t.art)) + '</span>') +
    '<span class="tile-text"><span class="lobby-game-name">' + escapeHtml(t.label) + '</span>' +
      (t.text ? '<span class="lobby-game-description">' + escapeHtml(t.text) + '</span>' : '') + '</span>' +
    '<span class="tile-votes">' + (t.faces || []).map(f => '<span class="tile-voter">' + escapeHtml(f) + '</span>').join('') +
      (t.count ? '<span class="lobby-vote-count">' + t.count + '</span>' : '') + '</span>' +
    (flag ? '<span class="lobby-leading-label">' + flag + '</span>' : '') + '</' + tag + '>';
}

/** The game vote, one cabinet per section. Tiles keep their place while votes come in, so nobody
    loses track of a game. o: suggestions ({ playerId: type }), players, leadingGame, only (a pot
    room's one game), and on a phone vote(game) -> { mine, blocker, text, attrs }. */
function shCabinets(o) {
  const voters = {}, faces = {};
  Object.entries(o.suggestions || {}).forEach(([id, g]) => { (voters[g] = voters[g] || []).push(id); });
  (o.players || []).forEach(p => { faces[p.playerId] = p.avatar; });
  const sections = shSections(SH_GAMES.filter(g => (g.hasUi || voters[g.type]) && (!o.only || g.type === o.only)));
  return {
    className: 'is-cabinets has-' + sections.length,
    html: sections.map(s => {
      const lit = s.games.some(g => g.type === o.leadingGame);
      const n = s.games.length;
      const size = n <= 2 ? 'is-big' : n === 3 ? 'is-roomy' : n > 12 ? 'is-dense is-double' : n > 6 ? 'is-dense' : '';
      return '<section class="cabinet ' + size + (lit ? ' is-lit' : '') + '" style="--sign:' + s.color + '">' +
        '<div class="cabinet-sign"><i class="cabinet-bulbs" aria-hidden="true"></i><h3>' + tr(s.title) + '</h3><p>' + tr(s.hint) + '</p></div>' +
        '<div class="cabinet-games">' + s.games.map(g => shLobbyTile(Object.assign({
          type: g.type, tile: g.tile, art: g.icon, label: g.label, text: shTileText(g), color: g.theme && g.theme.color,
          count: (voters[g.type] || []).length, leading: g.type === o.leadingGame,
          faces: (voters[g.type] || []).map(id => faces[id]).filter(Boolean).slice(0, n <= 2 ? 3 : 2),
        }, o.vote && o.vote(g)))).join('') + '</div></section>';
    }).join(''),
  };
}

/** The vote for quiz topics or music genres. Every category somebody chose is in the game, so
    none of them leads. o: topics, tallies ({ id: votes }), shares ({ id: questions }, only the
    categories in the game) and on a phone vote(topic) -> { mine, attrs }. Put it on the page with shDrawTopics. */
function shTopics(o) {
  const topics = o.topics || [], tallies = o.tallies || {}, shares = o.shares || {};
  const dealt = Object.keys(shares).length > 0;
  return {
    className: 'is-topics' + (topics.length > 9 ? ' is-many' : topics.length > 6 ? ' is-nine' : ''),
    html: topics.map((c, i) => {
      const votes = tallies[c.id] || 0;
      return shTopicTile(Object.assign({
        id: c.id, name: shCategoryLabel(c.name), place: i, votes, questions: shares[c.id] || 0,
        // Before the server has dealt the questions, a vote is enough.
        playing: dealt ? shares[c.id] > 0 : votes > 0,
      }, o.vote && o.vote(c)));
    }).join(''),
  };
}

/** One category. Lit (is-selected): in the game on the TV, your own vote on a phone; there the others' are is-playing. */
function shTopicTile(t) {
  const known = Object.prototype.hasOwnProperty.call(SH_TOPICS, t.name) ? SH_TOPICS[t.name] : null;
  const plain = SH.settings().simpleTiles;
  const name = tr(t.name);
  const tag = t.attrs ? 'button' : 'div';
  const lit = t.attrs ? t.mine : t.playing;
  const emoji = escapeHtml(shCategoryIcon(t.name));
  // The emoji stands behind the picture, and shows if the picture cannot be loaded.
  const art = plain ? '' : '<span class="tile-art" aria-hidden="true">' +
    (known ? '<img src="/images/categories/' + known.slug + '.svg" alt="" onerror="this.remove()">' : '') + '<span class="tile-emoji">' + emoji + '</span></span>';
  return '<' + tag + ' class="lobby-game-option topic-tile' + (plain ? ' is-plain' : '') + (known ? ' is-dark' : '') + (/\S{14}/.test(name) ? ' has-long-word' : '') + (t.playing ? ' is-playing' : '') + (lit ? ' is-selected' : '') + '"' +
    ' data-game="category" data-topic="' + escapeHtml(t.id) + '"' + (t.attrs ? ' type="button" aria-pressed="' + !!t.mine + '" ' + t.attrs : '') +
    ' style="--game-color:' + (known ? known.color : SH_TOPIC_COLORS[t.place % SH_TOPIC_COLORS.length]) + ';--i:' + t.place + '">' + art +
    '<span class="tile-text"><span class="lobby-game-name">' + escapeHtml(name) + '</span>' +
      '<span class="topic-votes">' + (!t.votes ? '' : t.votes === 1 ? tr('1 vote') : tr('{n} votes', { n: t.votes })) + '</span></span>' +
    '<span class="topic-share">' + (!t.questions ? '' : t.questions === 1 ? tr('1 question') : tr('{n} questions', { n: t.questions })) + '</span>' +
    '<span class="topic-mark">' + (!lit ? '' : t.attrs ? tr('✓ Your vote') : '<i aria-hidden="true">✓</i>') + '</span></' + tag + '>';
}

/** Draws shTopics in el and keeps the tiles that stand there. New tiles come in one after another
    and a tile pops when it is chosen; a tile that is only updated does neither again, and it keeps
    the thumb and the keyboard focus on it. base: classes el always has. */
function shDrawTopics(el, drawn, base) {
  const className = (base ? base + ' ' : '') + drawn.className;
  if (el.className !== className) el.className = className;
  const now = [...(el.children || [])];
  if (now.length && now[0].dataset.topic !== undefined) {
    if (el._topics === drawn.html) return;
    const box = document.createElement('template');
    box.innerHTML = drawn.html;
    const next = [...box.content.children];
    const same = (a, b) => a.tagName === b.tagName && a.dataset.topic === b.dataset.topic && a.children.length === b.children.length;
    if (now.length === next.length && now.every((tile, i) => same(tile, next[i]))) {
      now.forEach((tile, i) => {
        for (const { name, value } of next[i].attributes) if (tile.getAttribute(name) !== value) tile.setAttribute(name, value);
        [...tile.children].forEach((part, j) => {
          const fresh = next[i].children[j];
          if (!part.classList.contains('tile-art') && part.innerHTML !== fresh.innerHTML) part.innerHTML = fresh.innerHTML;
        });
      });
      el._topics = drawn.html;
      return;
    }
  }
  el._topics = drawn.html;
  el.innerHTML = drawn.html;
}

/** What the category vote gives so far: "80s Hits 5 · Rock Essentials 5", or '' before the first vote. */
function shCategorySplit(topics, shares) {
  return (topics || []).filter(c => (shares || {})[c.id]).sort((a, b) => shares[b.id] - shares[a.id])
    .map(c => tr(shCategoryLabel(c.name)) + ' ' + shares[c.id]).join(' · ');
}

/** The players, best score first. o: me (this phone's player id), mark(player) -> extra HTML on the face. */
function shSeats(players, o) {
  const opts = o || {};
  // Once the first vote is in, show who the room is waiting for.
  const waiting = players.some(p => p.voted);
  // Before anyone has scored, "0 pts" under every name is noise.
  const anyScore = players.some(p => (p.sessionScore || 0) > 0);
  return [...players].sort((a, b) => (b.sessionScore || 0) - (a.sessionScore || 0)).map((p, i) =>
    '<li class="lobby-seat' + (i === 0 && (p.sessionScore || 0) > 0 ? ' is-score-leader' : '') + (p.connected === false ? ' is-offline' : '') +
      (opts.me && p.playerId === opts.me ? ' is-me' : '') + '">' +
      '<span class="seat-face"><span class="lobby-avatar-glyph">' + escapeHtml(p.avatar || '🎮') + '</span>' +
        (p.voted ? '<span class="seat-voted">✓</span>' : waiting && p.connected !== false ? '<span class="seat-voted is-waiting" title="' + tr('Has not voted') + '">…</span>' : '') +
        (opts.mark ? opts.mark(p) : '') + '</span>' +
      '<b>' + escapeHtml(p.username || p.name) + '</b>' +
      (anyScore ? '<small>' + tr('{n} pts', { n: p.sessionScore || 0 }) + '</small>' : '') + '</li>');
}

// --- A game's settings, the same words on the phones and the TV ---

/** Every group of settings for this game now: the AI opponents (alone), then the game's own (SH.gameOptions).
    An older release of a game may still give finished HTML (lobbyOptions); that becomes { html }. */
function shOptionGroups(g, config, players) {
  const chosen = config || {}, groups = [];
  const fewest = Math.max(1, (g.min || 1) - 1);   // Hearts always needs three more (aiSeatCount in room.js)
  if (g.aiMax > fewest && players === 1) {
    const cast = typeof SH_AI !== 'undefined' ? SH_AI : [];
    const seats = Math.min(g.aiMax, Math.max(fewest, Number(chosen.bots) || fewest));
    groups.push({
      key: 'bots', title: tr('AI opponents'), value: seats,
      choices: Array.from({ length: g.aiMax - fewest + 1 }, (_, i) => i + fewest).map(n => ({
        value: n, label: String(n), note: cast.slice(0, n).map(p => p.avatar).join(''),
        short: n + ' AI',
      })),
    });
  }
  const own = SH.optionsOf([g.type].concat(g.aliases || []), chosen, { players });
  if (own.length) return groups.concat(own);
  const old = SH.game(g.type)?.lobbyOptions?.(chosen);
  return old ? groups.concat({ html: old }) : groups;
}

/** "City · Hard · Short" */
function shOptionSummary(groups) {
  return groups.map(o => (o.choices || []).find(c => c.value === o.value)).filter(Boolean).map(c => c.short || c.label).join(' · ');
}

/** The groups as buttons. Labels are the games' own words; picture is their own HTML. */
function shOptionsHtml(groups, readOnly) {
  return groups.map(o => {
    if (o.html) return '<div class="opt-old"' + (readOnly ? ' inert' : '') + '>' + o.html + '</div>';
    const pictures = o.choices.some(c => c.picture), n = o.choices.length;
    const columns = pictures ? (n === 3 ? 3 : 2) : n > 4 ? Math.ceil(n / 2) : n;
    return '<div class="opt" role="group" data-key="' + escapeHtml(o.key) + '" aria-label="' + escapeHtml(o.title) + '"><div class="opt-title">' + escapeHtml(o.title) + '</div>' +
      '<div class="opt-row" style="--n:' + columns + '">' + o.choices.map(c =>
        '<button type="button" class="opt-choice' + (c.picture ? ' has-picture' : '') + '" data-value="' + escapeHtml(JSON.stringify(c.value)) + '" aria-pressed="' + (c.value === o.value) + '"' + (readOnly ? ' disabled' : '') + '>' +
          (c.picture ? '<span class="opt-picture" aria-hidden="true">' + c.picture + '</span>' : '') +
          '<span class="opt-label">' + escapeHtml(c.label) + '</span>' + (c.note ? '<span class="opt-note">' + escapeHtml(c.note) + '</span>' : '') + '</button>').join('') +
      '</div>' + (o.note ? '<p class="opt-more">' + escapeHtml(o.note) + '</p>' : '') + '</div>';
  }).join('');
}
