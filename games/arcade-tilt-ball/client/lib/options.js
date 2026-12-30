// Tilt-Ball Arena: its setting in the lobby, for the phones and the TV (see SH.gameOptions in public/js/game-api.js).
(function () {
  const ROUNDS = [1, 3, 5];

  SH.gameOptions('tilt-ball', config => [{
    key: 'maxRounds', title: tr('Rounds'), value: ROUNDS.includes(config.maxRounds) ? config.maxRounds : 3,
    choices: ROUNDS.map(n => ({ value: n, label: String(n), short: n > 1 ? tr('{n} rounds', { n }) : tr('1 round') })),
  }]);
})();
