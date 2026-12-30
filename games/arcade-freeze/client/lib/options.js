// Freeze: its setting in the lobby, for the phones and the TV (see SH.gameOptions in public/js/game-api.js).
(function () {
  // Rounds, and about how many minutes they take (rules.js draws the length of each).
  const ROUNDS = [[4, '1'], [6, '1½'], [10, '2½']];

  SH.gameOptions('freeze', config => [{
    key: 'rounds', title: tr('Rounds'), value: ROUNDS.some(r => r[0] === config.rounds) ? config.rounds : 6,
    choices: ROUNDS.map(([n, m]) => ({ value: n, label: String(n), note: tr('About {n} min', { n: m }), short: tr('{n} rounds', { n }) })),
  }]);
})();
