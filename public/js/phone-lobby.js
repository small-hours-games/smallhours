// The phone's lobby bar and setup sheet.
// The bar is fixed to the bottom of the lobby and the category vote, so everyone always sees what
// happens next: who the room waits for, which game leads, how long until it starts. The sheet
// slides up from behind it with the leading game's settings; its voters change them, the others
// read them. What a game offers comes from SH.gameOptions (js/game-api.js), drawn by
// shOptionsHtml in js/games.js. Uses the page's state, send, tr, escapeHtml, isSectionActive.

// --- What the bar says (pure: takes the page's state, gives the words) ---

function lobbyConnected(s) { return s.players.filter(p => p.connected !== false); }

/** "Anna and Bo", "Anna, Bo and 3 more": who has not voted yet. */
function lobbyMissing(s) {
  const names = lobbyConnected(s).filter(p => !p.voted && p.playerId !== s.playerId && (!s.pot || s.pot.players?.[p.playerId]?.paid))
    .map(p => p.username);
  if (names.length === 0) return '';
  if (names.length === 1) return names[0];
  if (names.length === 2) return tr('{a} and {b}', { a: names[0], b: names[1] });
  return tr('{names} and {n} more', { names: names.slice(0, 2).join(', '), n: names.length - 2 });
}

/** The game the bar is about, or null. */
function lobbyLeader(s) {
  const type = s.pot ? s.pot.gameType : s.leadingGame;
  return type ? shGame(type) : null;
}

/** Plain text, not HTML: { kicker, title, note, counting, start, ready }. start: the big button's words, or ''.
    topics: a button to the category vote. s.browsing: that vote is open, but this phone looks at the games. */
function lobbyBarWords(s) {
  const { voted, total } = s.vote || { voted: 0, total: 0 };
  const me = s.players.find(p => p.playerId === s.playerId);
  const mine = (s.gameSuggestions || {})[s.playerId];
  const leader = lobbyLeader(s);
  // One category gives the game its name in the headline; several share it, so they are listed below.
  const split = s.votingActive ? shCategorySplit(s.availableCategories, s.categoryShares) : '';
  const only = s.votingActive ? (s.availableCategories || []).filter(c => (s.categoryShares || {})[c.id]) : [];
  const pick = only.length === 1 ? tr(shCategoryLabel(only[0].name)) : leader ? leader.label : s.votingActive ? tr('The quiz') : '';
  const mixed = only.length > 1 ? split : '';
  const out = { kicker: '', title: '', note: '', counting: false, start: '', ready: false, topics: false };
  const potReady = !!s.pot && !s.votingActive;

  if (s.starting) return { ...out, title: tr('Starting…'), note: tr('Getting everything ready.') };
  if (potReady) out.ready = true;
  const other = mine && leader && !s.pot && shGame(mine).type !== leader.type ? tr('You voted for {mine}.', { mine: shGame(mine).label }) : '';
  if (s.votingActive && s.browsing) out.topics = true;

  if (s.countdown) {
    const { mode, tie } = s.countdown;
    out.counting = true;
    out.kicker = tie ? tr('A tie, drawn at random') : tr(potReady ? '{n} of {total} ready' : '{n} of {total} voted', { n: voted, total });
    if (other && mode === 'majority') out.kicker += ' · ' + other;
    out.title = tr('{game} starts in', { game: pick });
    out.note = mode === 'majority' ? (me?.voted ? tr('Still time for {names} to vote.', { names: lobbyMissing(s) })
      : s.votingActive ? tr('You can still vote: tap a category.') : tr('You can still vote: tap a game.'))
      : other || mixed || (potReady ? tr('Everyone has tapped Ready.') : tr('Everyone has voted.'));
    return out;
  }

  if (out.topics) {
    return { ...out, title: tr('The categories are open'), kicker: tr('{n} of {total} voted', { n: voted, total }),
      note: other ? other + ' ' + tr('It needs more votes than the quiz.') : s.pot ? tr('Tap a category: your vote means you are ready.') : tr('Pick a category, or vote for another game.') };
  }

  if (total === 1 && !s.pot) {   // alone: nobody to wait for, nothing counts down
    if (!me?.voted) return { ...out, title: s.votingActive ? tr('Pick a category') : tr('Pick a game'), note: s.votingActive ? tr('Tap the one you want.') : tr('Tap a game to set it up.') };
    const topics = !s.votingActive && leader?.categoryVote;
    return { ...out, title: pick, note: topics ? tr('Next you pick a category.') : tr('Press Start when you are ready.'), start: topics ? tr('Pick a category') : tr('Start') };
  }

  out.title = tr(potReady ? '{n} of {total} ready' : '{n} of {total} voted', { n: voted, total });
  if (leader && !s.votingActive && !s.pot) {
    out.kicker = mine && shGame(mine).type !== leader.type ? tr('{game} leads. You voted for {mine}.', { game: leader.label, mine: shGame(mine).label })
      : tr('{game} leads', { game: leader.label });
  } else if (voted && !s.votingActive && !s.pot) out.kicker = tr('A tie so far');
  const missing = lobbyMissing(s);
  out.note = me?.voted ? (missing ? tr('Waiting for {names}.', { names: missing }) : s.pot ? tr('At least {n} players must have paid in.', { n: s.pot.minPlayers }) : tr('The game starts when everyone is ready.'))
    : potReady ? tr('Tap Ready when you want to start.')
    : s.votingActive ? tr('Tap a category: your vote means you are ready.') : tr('Tap a game: your vote means you are ready.');
  return out;
}

/** The leading game's settings as groups (see SH.gameOptions), or [] when there is nothing to choose now. */
function lobbyGroups(s) {
  const leader = lobbyLeader(s);
  if (!leader || s.pot || s.votingActive || s.starting) return [];
  return shOptionGroups(leader, s.gameOptions, lobbyConnected(s).length);
}

/** May this phone change them? Only those who voted for the game (the server checks too). */
function lobbyMaySet(s) {
  const mine = (s.gameSuggestions || {})[s.playerId];
  return !!mine && !!s.leadingGame && shGame(mine).type === shGame(s.leadingGame).type;
}

// --- Drawing ---

function countdownNow() {
  return state.countdownEndsAt == null ? null : Math.max(0, Math.ceil((state.countdownEndsAt - performance.now()) / 1000));
}
setInterval(() => {
  const n = countdownNow();
  if (n != null) document.querySelectorAll('.vote-countdown-num').forEach(el => { if (el.textContent !== String(n)) el.textContent = n; });
}, 200);

function lobbyBarHtml(s, open) {
  const w = lobbyBarWords(s), leader = lobbyLeader(s), groups = lobbyGroups(s);
  const me = s.players.find(p => p.playerId === s.playerId);
  const summary = shOptionSummary(groups);
  let buttons = '';
  if (groups.length) {
    buttons += '<button type="button" class="bar-setup" onclick="toggleSetup()" aria-expanded="' + !!open + '" aria-controls="setupSheet">' +
      '<i class="fa-solid fa-sliders" aria-hidden="true"></i><span><b>' + (lobbyMaySet(s) ? tr('Settings##game') : tr('See settings')) + '</b>' +
      (summary ? '<small>' + escapeHtml(summary) + '</small>' : '') + '</span><i class="fa-solid fa-chevron-' + (open ? 'down' : 'up') + '" aria-hidden="true"></i></button>';
  }
  if (w.start) buttons += '<button type="button" class="bar-go" onclick="startNow()"><i class="fa-solid fa-play" aria-hidden="true"></i> ' + w.start + '</button>';
  if (w.topics) buttons += '<button type="button" class="bar-go" onclick="showSection(\'categorySection\')">' + tr('Pick a category') + '</button>';
  if (w.ready) buttons += '<button type="button" class="bar-go' + (me?.ready ? ' is-done' : '') + '" onclick="toggleReady()" aria-pressed="' + !!me?.ready + '">' + (me?.ready ? tr('✓ Ready (tap to undo)') : tr('Ready')) + '</button>';
  const face = leader && !s.starting ? '<span class="bar-icon" aria-hidden="true">' + escapeHtml(leader.icon) + '</span>' : '';
  return '<div class="bar-line">' + face + '<div class="bar-words" role="status">' +
      (w.kicker ? '<div class="bar-kicker">' + escapeHtml(w.kicker) + '</div>' : '') +
      '<div class="bar-title">' + escapeHtml(w.title) + '</div><div class="bar-note">' + escapeHtml(w.note) + '</div></div>' +
      (w.counting ? '<b class="vote-countdown-num bar-count">' + countdownNow() + '</b>' : '') + '</div>' +
    (buttons ? '<div class="bar-buttons">' + buttons + '</div>' : '');
}

function setupSheetHtml(s) {
  const leader = lobbyLeader(s), may = lobbyMaySet(s);
  const alone = lobbyConnected(s).length === 1;
  return '<div class="setup-head">' +
      (leader.tile && !SH.settings().simpleTiles ? '<img src="' + escapeHtml(leader.tile) + '" alt="">' : '') +
      '<div class="setup-head-words"><h2 id="setupTitle">' + escapeHtml(leader.label) + '</h2><p>' +
        (!may ? tr('Only those who voted for this game can change it.') : alone ? tr('Choose how you want to play.') : tr('Everyone who voted for this game can change it.')) + '</p></div>' +
      '<button type="button" class="avatar-sheet-close" onclick="closeSetup()" aria-label="' + tr('Close settings') + '">✕</button></div>' +
    '<div class="setup-options">' + shOptionsHtml(lobbyGroups(s), !may) + '</div>' +
    (may ? '<button type="button" class="setup-change" onclick="changeGame()"><i class="fa-solid fa-arrow-left" aria-hidden="true"></i> ' + tr('Change game') + '</button>' : '');
}

/** What lies behind the open sheet cannot be reached with the keyboard or a screen reader. */
function setBehindInert(on) {
  document.querySelectorAll('header, main').forEach(el => { el.inert = on; });
}

let setupGame = null;     // the game whose settings are open
let setupWanted = null;   // just voted for: open its settings when the server has counted the vote

/** Write HTML only when it changed, and keep the keyboard's place in it. */
function barWrite(el, html) {
  if (el._html === html) return;
  const at = el.contains(document.activeElement) ? document.activeElement : null;
  const again = at && (at.dataset.value !== undefined ? '[data-key="' + at.closest('[data-key]').dataset.key + '"] [data-value=\'' + at.dataset.value + '\']' : at.className && '.' + at.className.split(' ')[0]);
  el._html = html;
  el.innerHTML = html;
  if (again) el.querySelector(again)?.focus();
}

function renderLobbyBar() {
  const bar = document.getElementById('lobbyBar'), sheet = document.getElementById('setupSheet');
  const me = state.players?.find(p => p.playerId === state.playerId);
  const potBusy = state.pot && !(state.pot.status === 'collecting' && state.pot.players?.[state.playerId]?.paid);
  const show = !!me && !!state.vote && !potBusy && !state.gameType && (isSectionActive('lobbySection') || isSectionActive('categorySection'));
  state.browsing = isSectionActive('lobbySection');
  document.body.classList.toggle('has-lobby-bar', show);
  bar.hidden = !show;

  const mine = (state.gameSuggestions || {})[state.playerId];
  if (setupWanted && mine === setupWanted) {
    if (show && lobbyMaySet(state) && lobbyGroups(state).length) openSetup();
    setupWanted = null;
  }
  // The lead changed hands, or the game is starting: these settings are no longer the ones that count.
  if (setupGame && (!show || setupGame !== state.leadingGame || !lobbyGroups(state).length)) closeSetup();
  if (!show) return;
  if (setupGame) barWrite(sheet.querySelector('.setup-panel'), setupSheetHtml(state));
  barWrite(bar, lobbyBarHtml(state, !!setupGame));
  const height = bar.offsetHeight + 'px', root = document.documentElement;
  if (root.style.getPropertyValue('--bar-h') !== height) root.style.setProperty('--bar-h', height);
}

function openSetup() {
  setupGame = state.leadingGame;
  const sheet = document.getElementById('setupSheet');
  barWrite(sheet.querySelector('.setup-panel'), setupSheetHtml(state));
  sheet.querySelector('.setup-panel').scrollTop = 0;
  sheet.hidden = false;
  document.body.classList.add('has-setup');
  setBehindInert(true);
  sheet.querySelector('.setup-panel').focus({ preventScroll: true });
  requestAnimationFrame(() => { if (setupGame) sheet.classList.add('is-open'); });
}

function closeSetup() {
  setupGame = null;
  const sheet = document.getElementById('setupSheet');
  const inside = sheet.contains(document.activeElement);
  setBehindInert(false);
  document.body.classList.remove('has-setup');
  sheet.classList.remove('is-open');
  sheet.hidden = true;
  renderLobbyBar();
  if (inside) document.querySelector('#lobbyBar .bar-setup')?.focus({ preventScroll: true });
}

function toggleSetup() {
  if (setupGame) return closeSetup();
  openSetup();
  renderLobbyBar();
}

document.addEventListener('keydown', e => { if (e.key === 'Escape' && setupGame) closeSetup(); });
window.addEventListener('resize', () => renderLobbyBar());
document.addEventListener('click', e => {
  const choice = e.target.closest?.('#setupSheet .opt-choice');
  if (choice && !choice.disabled) setGameOption({ [choice.closest('[data-key]').dataset.key]: JSON.parse(choice.dataset.value) });
});

// --- What the buttons do ---

function suggestGame(game) {
  const mine = (state.gameSuggestions || {})[state.playerId];
  setupWanted = mine === game ? null : game;
  send({ type: 'SUGGEST_GAME', gameType: mine === game ? null : game });   // a second tap takes the vote back
}

/** Back to the list, without a vote: that also stops a countdown. */
function changeGame() {
  send({ type: 'SUGGEST_GAME', gameType: null });
  closeSetup();
}

// Settings are shared: the server keeps them and shows them to everyone.
function setGameOption(patch) {
  state.gameOptions = { ...state.gameOptions, ...patch };
  send({ type: 'SET_GAME_OPTIONS', gameType: state.leadingGame, config: state.gameOptions });
  renderLobbyBar();   // at once under the thumb; the server's answer follows
}

function startNow() {
  send({ type: 'START_NOW' });
}

function toggleReady() {
  const me = state.players.find(p => p.playerId === state.playerId);
  send({ type: 'SET_READY', ready: !me?.ready });
}
