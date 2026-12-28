---
title: "A quiz ending must wait for the second end message, because the first has no awards"
author: Niklas
date: 2026-12-28
branch: feat/quiz-show
id: l-fa1a78cc
scope: repo
status: active
src: agent
touches:
  - AGENTS.md
  - games/_sdk/index.js
  - games/quiz-bluff/client/lib/texts-sv.js
  - games/quiz-bluff/client/phone.html
  - games/quiz-bluff/client/phone.js
  - games/quiz-bluff/client/style.css
  - games/quiz-bluff/client/tv.js
  - games/quiz-bluff/index.js
  - games/quiz-bluff/rules.js
  - games/quiz-bluff/rules.test.js
---

## Decided
The TV waits up to 1.5 seconds for the end message that carries the awards and results, and shows the ending without them only if it never comes. The server sends the end twice: first the normal game state, which already says "finished", then the final result. The new quiz ending drew the first and ignored the second as a repeat, so no awards were shown, and a lone player never saw how many answers were right.

## Tried and ruled out
Trusting the screen tests: they sent one combined end message, so they passed. The fault was only seen in a whole game with the real server.

## Watch out
A test script that starts several rooms at once is refused by the flood protection and gets no room code. The phones then hang on "Invalid Room", which looks like a broken join. Check the answer to the room request and space the starts out.

In the code: `finished()` and `RESULT_WAIT_MS` in `games/quiz-trivia/client/tv.js`, the same wait in `games/quiz-bluff/client/tv.js`; the second message is sent from `src/transport/handlers/game.js`; the test is "waits for the message with the awards" in `tests/frontend/quiz-display.test.js`.
