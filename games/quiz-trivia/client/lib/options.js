// Quiz: its settings in the lobby, for the phones and the TV (see SH.gameOptions in public/js/game-api.js).
// Music Quiz has its own copy, because the pages do not get this file while Quiz is hidden.
(function () {
  const COUNTS = [[5, 2], [10, 4], [15, 6]];   // questions, and about how many minutes they take
  // Under the alias on purpose: quizzes made over the API borrow what is registered as 'quiz',
  // and their length is the author's.
  SH.gameOptions('quiz-trivia', config => [{
    key: 'questionCount', title: tr('Questions'), value: COUNTS.some(c => c[0] === config.questionCount) ? config.questionCount : 10,
    choices: COUNTS.map(([n, minutes]) => ({ value: n, label: String(n), note: tr('About {n} min', { n: minutes }), short: tr('{n} questions', { n }) })),
  }]);
})();
