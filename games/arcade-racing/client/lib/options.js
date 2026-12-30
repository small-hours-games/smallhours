// Racing: its settings in the lobby, for the phones and the TV (see SH.gameOptions in public/js/game-api.js).
(function () {
  // The maps of MAPS in rules.js; their pictures are drawn from the roads themselves (dash.js).
  const MAPS = [['coast', trKey('Sunny Coast')], ['city', trKey('Midnight City')], ['snow', trKey('Snowy Peak')], ['random', trKey('Surprise')]];
  const LAPS = [1, 3, 5];
  const picture = id => (window.SH_RACE_DASH && window.SH_RACE_TRACK ? window.SH_RACE_DASH.mapPicture(id, window.SH_RACE_TRACK.MAPS[id]) : '');

  SH.gameOptions('arcade-racing', config => [
    {
      key: 'map', title: tr('Map##racing'), value: MAPS.some(m => m[0] === config.map) ? config.map : 'coast',
      choices: MAPS.map(([value, label]) => ({ value, label: tr(label), picture: picture(value) })),
    },
    {
      key: 'laps', title: tr('Laps'), value: LAPS.includes(config.laps) ? config.laps : 3,
      choices: LAPS.map(n => ({ value: n, label: n > 1 ? tr('{n} laps', { n }) : tr('1 lap') })),
    },
  ]);
})();
