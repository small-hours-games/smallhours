// Keeps an open TV or phone page in step with the games on the server, without anybody pressing
// refresh. The server says which page it would send now (SCREENS); this page knows its own version
// (SH_PAGE, and SH_RELEASES per game). When they differ the page reloads, but only while nothing
// goes on: `idle()` decides. One case cannot wait: a game starts whose screens this page has in
// another version, or not at all. Then it reloads at once and comes back into that game.
//
// const pageVersion = SH.pageVersion({ idle: () => !state.gameType });
// pageVersion.note(msg);    // the SCREENS message
// pageVersion.check();      // something ended: is now a good time?
SH.pageVersion = function (opts) {
  'use strict';
  var RETRY_MS = 3000, SPREAD_MS = 1500;
  var KEY = 'sh_reloaded_for';
  var stale = false, timer = null, leaving = false;
  var reload = opts.reload || function () { location.reload(); };

  function leave() {
    if (leaving) return;
    leaving = true;
    if (opts.before) opts.before();
    reload();
  }

  function plan(ms) {
    if (timer || leaving) return;
    timer = setTimeout(function () {
      timer = null;
      if (!stale) return;
      if (opts.idle()) leave(); else plan(RETRY_MS);
    }, ms);
  }

  // Not all at once: a room full of phones would ask for everything in the same moment.
  function check() { if (stale) plan(Math.random() * SPREAD_MS); }

  function fits(releases) {
    var mine = typeof SH_RELEASES === 'undefined' ? {} : SH_RELEASES;
    return Object.keys(releases || {}).every(function (id) { return mine[id] === releases[id]; });
  }

  /** Once per game: a page that still does not fit after a reload must not go on reloading. */
  function firstTimeFor(gameId) {
    try {
      if (sessionStorage.getItem(KEY) === gameId) return false;
      sessionStorage.setItem(KEY, gameId);
      return true;
    } catch (e) { return false; }
  }

  function note(msg) {
    stale = typeof SH_PAGE !== 'undefined' && !!msg.page && msg.page !== SH_PAGE;
    if (msg.game && !fits(msg.game.releases) && firstTimeFor(msg.game.id)) leave();
    else check();
  }

  return { note: note, check: check };
};

/** Is nothing going on in this room? A vote counts: a page that is away for a second would change it. */
SH.lobbyIsIdle = function (lobby) {
  return !!lobby && !lobby.gameRunning && !lobby.starting && !lobby.votingActive && !lobby.countdown &&
    !lobby.pot && !Object.keys(lobby.gameSuggestions || {}).length;
};
