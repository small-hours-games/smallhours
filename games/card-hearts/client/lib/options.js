// Hearts: its settings in the lobby, for the phones and the TV (see SH.gameOptions in public/js/game-api.js).
(function () {
  const TARGETS = [[50, trKey('Quick##cards')], [100, trKey('A full game')]];

  SH.gameOptions('card-hearts', config => [{
    key: 'target', title: tr('The game ends at'), value: config.target === 100 ? 100 : 50,
    choices: TARGETS.map(([n, note]) => ({ value: n, label: tr('{n} bad points', { n }), note: tr(note), short: tr('Playing to {n}', { n }) })),
    note: tr('Teams: the 1st and 3rd to join against the 2nd and 4th.'),
  }]);
})();
