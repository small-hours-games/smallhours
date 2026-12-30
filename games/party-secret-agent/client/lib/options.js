// Secret Agent: its settings in the lobby, for the phones and the TV (see SH.gameOptions in public/js/game-api.js).
(function () {
  const ROUNDS = [2, 3, 5];
  SH.gameOptions('party-secret-agent', config => [{
    key: 'rounds', title: tr('Rounds'), value: ROUNDS.includes(config.rounds) ? config.rounds : 3,
    choices: ROUNDS.map(n => ({ value: n, label: String(n), short: tr('{n} rounds', { n }) })),
  }]);
})();
