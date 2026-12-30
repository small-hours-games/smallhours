// Midnight Runner: its setting in the lobby, for the phones and the TV (see SH.gameOptions in public/js/game-api.js).
(function () {
  // The metres and seconds are those of LENGTHS in rules.js.
  const LENGTHS = [['short', trKey('Sprint##runner'), '1500 m · 50 s'], ['normal', trKey('Classic##runner'), '2400 m · 80 s'], ['long', trKey('Marathon'), '3600 m · 2 min']];

  SH.gameOptions('runner', config => [{
    key: 'length', title: tr('Race length'), value: LENGTHS.some(o => o[0] === config.length) ? config.length : 'normal',
    choices: LENGTHS.map(([value, label, note]) => ({ value, label: tr(label), note })),
  }]);
})();
