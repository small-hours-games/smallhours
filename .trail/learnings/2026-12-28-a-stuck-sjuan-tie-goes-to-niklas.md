---
title: "A stuck Sjuan tie goes to the first seat, and a quiz without questions stops with a message instead of ending quietly"
author: Niklas
date: 2026-12-28
branch: fix/issue-sweep
id: l-32e7e5e3
scope: repo
status: active
src: agent
touches:
  - ".github/workflows/cli-release.yml"
  - games/_sdk/index.js
  - games/card-gin-rummy/rules.js
  - games/card-gin-rummy/rules.test.js
  - games/card-hilow/rules.js
  - games/card-hilow/rules.test.js
  - games/card-sjuan/rules.js
  - games/card-sjuan/rules.test.js
  - games/card-uno/rules.js
  - games/card-uno/rules.test.js
---

## Decided
- When nobody can play in Sjuan and players hold equally few cards, the first seat wins. The TV says so in words, so the rules follow it.
- A quiz whose questions are missing breaks its timer step, and the room then stops the game, tells everybody that it hit a problem and goes back to the lobby. That is wanted: people see that something went wrong.
- Layoffs in Gin Rummy fill runs before sets, until no run can grow. A set has room for one card only, while a run may open for the next card.

## Tried and ruled out
- Giving the Sjuan tie to the player whose turn it is: an old comment said so, but the TV text did not. Two automatic fixes went opposite ways in one merge, each with its own test, and the build of main failed.
- Ending a quiz without questions as a normal finish: it hides the fault, and it was put in only one of the two copies of the quiz engine.

## Watch out
- Automatic fixes that are merged together need the whole test suite on the merged result; each one was only checked alone.
- Automatic reviews also report code that is already gone or a problem that cannot happen, so check each against main first.

In the code: maybeFinishStuck in games/card-sjuan/rules.js, sjEndState in games/card-sjuan/client/tv.js; timerExpired in games/_sdk/index.js and src/games/quiz-engine.js, schedulePhaseTimer in src/transport/ws-adapter.js; applyLayoffs in games/card-gin-rummy/rules.js.
