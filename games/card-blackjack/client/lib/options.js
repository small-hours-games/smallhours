// Blackjack: its settings in the lobby, for the phones and the TV (see SH.gameOptions in public/js/game-api.js).
(function () {
  const ROUNDS = [[3, trKey('Quick##cards')], [5, trKey('Normal')], [10, trKey('Long##cards')]];

  SH.gameOptions('card-blackjack', config => [{
    key: 'rounds', title: tr('Rounds##blackjack'), value: ROUNDS.some(o => o[0] === config.rounds) ? config.rounds : 5,
    choices: ROUNDS.map(([n, note]) => ({ value: n, label: String(n), note: tr(note), short: tr('{n} rounds##blackjack', { n }) })),
  }]);
})();
