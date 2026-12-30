// Gin Rummy: its settings in the lobby, for the phones and the TV (see SH.gameOptions in public/js/game-api.js).
(function () {
  const TARGETS = [[50, trKey('Quick##cards')], [100, trKey('Normal')], [150, trKey('Long##cards')]];
  const LIMITS = [0, 20, 10];

  SH.gameOptions('card-gin-rummy', config => [
    {
      key: 'targetScore', title: tr('First to'), value: TARGETS.some(t => t[0] === config.targetScore) ? config.targetScore : 100,
      choices: TARGETS.map(([n, note]) => ({ value: n, label: tr('{n} points', { n }), note: tr(note), short: tr('First to {n}', { n }) })),
    },
    {
      key: 'handTimeLimitSec', title: tr('Time limit between hands'), value: LIMITS.includes(config.handTimeLimitSec) ? config.handTimeLimitSec : 0,
      choices: LIMITS.map(n => (n
        ? { value: n, label: tr('{n} sec', { n }), note: tr('Goes on by itself'), short: tr('{n} sec between hands', { n }) }
        : { value: 0, label: tr('No limit'), note: tr('Tap for next hand'), short: tr('No time limit') })),
    },
  ]);
})();
