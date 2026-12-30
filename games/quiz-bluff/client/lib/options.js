// Bluff Quiz: its settings in the lobby, for the phones and the TV (see SH.gameOptions in public/js/game-api.js).
(function () {
  const ROUNDS = [3, 5, 8];
  SH.gameOptions('quiz-bluff', config => [{
    key: 'rounds', title: tr('Rounds'), value: ROUNDS.includes(config.rounds) ? config.rounds : 5,
    choices: ROUNDS.map(n => ({ value: n, label: String(n), short: tr('{n} rounds', { n }) })),
  }]);
})();
