// The contract between the phone/TV pages and the game plugins (games/<id>/client/).
// A plugin is a plain script that calls SH.registerGame(id, { ... }). It may use the
// page's globals: state, send, escapeHtml, showToast, and audio on the TV.
//
// Phone: section (element id), render(msg), and optionally onEnter(), reset(),
//        redraw() (after a resize, an error or a setting).
//
// Settings in the lobby: client/lib/options.js (loaded by both screens) calls
//   SH.gameOptions(id, (config, { players }) => [
//     { key: 'laps', title: 'Laps', value: 3, choices: [
//       { value: 1, label: '1 lap', note: 'Quick', picture: '<svg …>' }, … ] }, … ]);
// (with every text through tr) and the manifest says hasOptions: true, so the server gives a group time to choose.
//   value    what is chosen now: config[key], or the game's default when that is missing or wrong
//   note     a few words under the label; picture: HTML of a drawing; both optional
//   short    words for the one-line summary on the bar and the TV, when the label alone says too little there
// A group may have a note too: a line under its choices.
// Leave out a group that has no meaning for this number of players. The game's setup gets
// config[key] and must check it: a phone can send anything. AI opponents are added by the page.
//
// TV:    render(msg), and optionally onEnter(msg), onLeave(msg), onMute(muted),
//        scoreboard(msg, { names, ids, scores }) -> { entries?, roundLabel? },
//        alwaysScoreboard (show it even before the game has scores),
//        immersive (the game fills the whole TV: no top bar, side scoreboard or chat;
//        it must show scores, winner and calls inside its own picture, and it keeps
//        running for the 4 seconds after the end before onLeave is called),
//        endMs (another time than those 4 seconds before the lobby comes back),
//        figures ('3d': it plays with the players' characters, 'portraits': it shows their faces with SH.avatarSvg;
//        the TV fetches those files while the lobby counts down).
// Phone:  ownEnding (the game shows its own places and a way back to the lobby, so the page's
//        "Match Complete" sheet stays away).
var SH_PLUGINS = {};
var SH_OPTIONS = {};
var SH = {
  registerGame: function (id, plugin) {
    SH_PLUGINS[id] = plugin;
    if (typeof SH_DYNAMIC_ALIASES !== 'undefined' && Array.isArray(SH_DYNAMIC_ALIASES)) {
      SH_DYNAMIC_ALIASES.forEach(function (a) {
        if (a && a.base === id && a.id && !SH_PLUGINS[a.id]) SH_PLUGINS[a.id] = plugin;
      });
    }
  },
  // The address of a file in the game's client/ folder: SH.gameFile('arcade-racing', 'sounds/').
  // It names the version this page was made with, so an update cannot mix old code and new files.
  gameFile: function (id, path) {
    var release = typeof SH_RELEASES !== 'undefined' && SH_RELEASES[id];
    return '/games/' + id + '/' + (release ? release + '/' : '') + path;
  },
  aliasGame: function (id, baseId) { if (SH_PLUGINS[baseId]) SH_PLUGINS[id] = SH_PLUGINS[baseId]; },
  game: function (id) {
    if (SH_PLUGINS[id]) return SH_PLUGINS[id];
    if (typeof SH_DYNAMIC_ALIASES !== 'undefined' && Array.isArray(SH_DYNAMIC_ALIASES)) {
      for (var i = 0; i < SH_DYNAMIC_ALIASES.length; i++) {
        var a = SH_DYNAMIC_ALIASES[i];
        if (a && a.id === id && SH_PLUGINS[a.base]) return SH_PLUGINS[a.base];
      }
    }
    return null;
  },
  gameOptions: function (id, groups) { SH_OPTIONS[id] = groups; },
  /** The groups of settings a game offers now, or []. ids: the game's id and its aliases. */
  optionsOf: function (ids, config, about) {
    var id = ids.concat(typeof SH_DYNAMIC_ALIASES === 'undefined' ? [] : SH_DYNAMIC_ALIASES.filter(function (a) { return ids.indexOf(a.id) >= 0; }).map(function (a) { return a.base; }))
      .find(function (x) { return SH_OPTIONS[x]; });
    return id ? SH_OPTIONS[id](config || {}, about || { players: 1 }) : [];
  },
  eachGame: function (fn) { Object.keys(SH_PLUGINS).forEach(function (id) { fn(SH_PLUGINS[id], id); }); },
  fetchFigures: function (id, avatars) {
    var game = SH.game(id), want = game && game.figures;
    if (want === '3d' && SH.character) avatars.forEach(function (a) { SH.character.load(null, a); });
    if (want === 'portraits' && SH.avatarPortraits) SH.avatarPortraits(avatars);
  },
  // Set by the TV page: lower the game music while a voice speaks.
  duckMusic: function () {},
  // The character behind an AI seat (bot_1 …) from SH_AI (src/engine/bots/personas.js), or null.
  aiPersona: function (id) {
    var m = /^bot_(\d+)$/.exec(String(id || ''));
    if (!m || typeof SH_AI === 'undefined' || !SH_AI.length) return null;
    return SH_AI[(Number(m[1]) - 1) % SH_AI.length];
  },
};
