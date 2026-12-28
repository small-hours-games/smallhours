---
title: The full quiz standings come only at halftime and before the last question
author: Niklas
date: 2026-12-28
branch: feat/quiz-show
id: l-6694e997
scope: repo
status: active
src: agent
touches:
  - AGENTS.md
  - games/_sdk/index.js
  - games/quiz-trivia/client/lib/quiz-narrator.js
  - games/quiz-trivia/client/lib/texts-sv.js
  - games/quiz-trivia/client/phone.js
  - games/quiz-trivia/client/tv.js
  - games/quiz-trivia/show.test.js
  - package-lock.json
  - package.json
  - public/css/quiz-stage.css
---

## Decided
Niklas found the leaderboard after every question slowed the quiz down. Now the next question follows the answer at once, and a strip slides in over the top for the last 2.5 seconds with the top three and one piece of news. The full standings stay for halftime (6 questions or more) and before the last question, so that they are an event.

## Tried and ruled out
All players in a small list at the top: with 12 players it cannot be read from the sofa. Removing the full standings completely: the moment before the double last question needs them.

## Watch out
Without a pause between two questions, a late reaction tap on the phone could land on an answer button, so the phone ignores taps for the first 0.4 seconds. The host names a new leader only once the strip is in the picture.

In the code: `straightOn` in the quiz engine's view, `newsOf` in games/quiz-trivia/client/tv.js, `STRIP_MS` there and `STRIP_SEC` in quiz-narrator.js must agree.
