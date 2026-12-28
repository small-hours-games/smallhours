---
title: "Quiz points got streaks, a double last question and a Freeze that works, but pot rooms keep the plain rules"
author: Niklas
date: 2026-12-28
branch: feat/quiz-show
id: l-f2fe4f4b
scope: repo
status: active
src: agent
touches:
  - src/games/quiz-engine.js
  - games/_sdk/index.js
  - src/session/room.js
  - src/transport/ws-adapter.js
  - tests/games/quiz-engine-copies.test.js
  - games/quiz-trivia/show.test.js
---

## Decided
- When every player has answered, the question locks for one second and then the answer is shown. A phone that is only away still means the full clock; a player who gave up is not waited for.
- The bonus starts at the third right answer in a row (100, then 200, then 300 for each later one) and is never doubled. The last question counts double only in quizzes of three questions or more.
- Pot rooms are played for money, so they keep the old points and the full clock, without Freeze. Niklas saw this as the default in the plan and started the plan without changing it.
- The two copies of the quiz engine now have the same text, and a test fails when they differ.

## Tried and ruled out
- Shortening the running question's timer instead of adding a phase: the server deliberately leaves a running timer alone while the phase stays the same.

## Watch out
- Freeze used to be spent without doing anything, because it was sent along with the answer, when the clock no longer mattered. It has to be its own action, sent before the answer.
- Every screen must treat the locked second as part of the question.
- Running several test suites at once makes the heavy simulation tests of other games time out.

In the code: phase `locked`, `classic`, `useFreeze`, `forfeit`, `streakBonus` in src/games/quiz-engine.js and games/_sdk/index.js; `classic` is set in src/session/room.js; schedulePhaseTimer in src/transport/ws-adapter.js; tests/games/quiz-engine-copies.test.js, games/quiz-trivia/show.test.js.
