// Music Quiz: its settings in the lobby, for the phones and the TV (see SH.gameOptions in public/js/game-api.js).
// Nothing from the quiz's own files here: the pages do not get those while Quiz is hidden.
(function () {
  const COUNTS = [[5, 2], [10, 5], [15, 7]];   // questions, and about how many minutes they take
  SH.gameOptions('music-quiz', config => [{
    key: 'questionCount', title: tr('Questions'), value: COUNTS.some(c => c[0] === config.questionCount) ? config.questionCount : 10,
    choices: COUNTS.map(([n, minutes]) => ({ value: n, label: String(n), note: tr('About {n} min', { n: minutes }), short: tr('{n} questions', { n }) })),
  }]);
})();
