// Doodle Dash: its settings in the lobby, for the phones and the TV (see SH.gameOptions in public/js/game-api.js).
(function () {
  const ROUNDS = [4, 6, 8], SECONDS = [15, 20, 30];
  SH.gameOptions('doodle-dash', config => [
    {
      key: 'rounds', title: tr('Rounds'), value: ROUNDS.includes(config.rounds) ? config.rounds : 6,
      choices: ROUNDS.map(n => ({ value: n, label: String(n), short: tr('{n} rounds', { n }) })),
    },
    {
      key: 'seconds', title: tr('Time for each drawing'), value: SECONDS.includes(config.seconds) ? config.seconds : 20,
      choices: SECONDS.map(n => ({ value: n, label: tr('{n} s', { n }), short: tr('{n} s to draw', { n }) })),
    },
  ]);
})();
