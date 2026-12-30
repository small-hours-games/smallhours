// Texas Hold'em: its settings in the lobby, for the phones and the TV (see SH.gameOptions in public/js/game-api.js).
(function () {
  const HANDS = [[5, trKey('Quick##cards')], [10, trKey('Normal')], [20, trKey('Long##cards')]];

  SH.gameOptions('card-texas-holdem', config => [{
    key: 'hands', title: tr('Hands##holdem'), value: HANDS.some(o => o[0] === config.hands) ? config.hands : 10,
    choices: HANDS.map(([n, note]) => ({ value: n, label: String(n), note: tr(note), short: tr('{n} hands##holdem', { n }) })),
  }]);
})();
