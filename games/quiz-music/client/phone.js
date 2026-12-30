// Music Quiz is the quiz with audio clips: it uses the quiz's phone screen.
// While Quiz is hidden, the lobby's page has no such screen, and the page of a running game loads it after this file.
(function () {
  const borrow = () => {
    const quiz = SH.game('quiz');
    if (quiz) SH.registerGame('music-quiz', quiz);
    return !!quiz;
  };
  if (!borrow()) document.addEventListener('DOMContentLoaded', borrow);
})();
