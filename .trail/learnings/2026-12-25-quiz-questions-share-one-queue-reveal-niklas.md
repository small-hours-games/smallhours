---
title: "Quiz questions share one queue, reveal pictures must fit the question, and a silent quiz means no Google credit"
author: Niklas
date: 2026-12-25
branch: feat/quiz-upgrade
id: l-fd66ae3a
scope: repo
status: active
replaces: l-ebb8e29d
src: agent
touches:
  - AGENTS.md
  - games/_sdk/index.js
  - games/quiz-trivia/client/tv.js
  - games/quiz-trivia/rules.js
  - public/css/host.css
  - src/fetcher/cached-question-images.js
  - src/fetcher/question-history.js
  - src/games/quiz-engine.js
  - src/session/room.js
  - tests/fetcher/cached-question-images.test.js
---

## Decided
- A shown question goes to the back of one queue shared by all rooms and comes again only when every other one in its topic has had a turn, hard ones included. Niklas asked for this; it replaces "easy ones again before new hard ones".
- A reveal picture must share its meaning with the question, or be found by searching with the question's words; otherwise no picture. It gets a caption when it is not simply the answer.
- Out of Google credit (402) uses the basic voice like over the limit (429), and the admin page shows the voice in use.
- The right answer's place is drawn from a bag twice as big as needed, so nobody can count their way to it.

## Tried and ruled out
- Forgetting played questions after a month: that is not a queue.
- Accepting an article on one shared word anywhere in its introduction: bowling's "turkey" got the flag and the star sign Cancer got a tumour.

## Watch out
- Open Trivia DB refuses a batch larger than what is left, so step the size down.
- The quiz engine exists in two copies that must change together.

In the code: src/fetcher/question-history.js, releaseUnshownQuestions in src/session/room.js, articleFitsQuestion and searchAnswerPicture in src/fetcher/cached-question-images.js, src/fetcher/question-harvest.js, src/fetcher/cached-narration.js, dealAnswerOrders in src/games/quiz-engine.js and games/_sdk/index.js.
