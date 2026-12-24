---
title: "A quiz without Google's voice usually means the account is out of credit; answer order is random per game"
author: Niklas
date: 2026-12-24
branch: feat/quiz-upgrade
id: l-ebb8e29d
scope: repo
status: active
src: agent
touches:
  - AGENTS.md
  - games/_sdk/index.js
  - games/quiz-trivia/client/lib/quiz-narrator.js
  - games/quiz-trivia/client/phone.html
  - games/quiz-trivia/client/phone.js
  - games/quiz-trivia/client/tv.js
  - games/quiz-trivia/rules.test.js
  - public/admin.html
  - public/css/host.css
  - public/css/player.css
---

## Decided
- "Out of prepaid credit" (HTTP 402) is treated like "over the limit" (429): the basic Google voice reads until there is credit again. All of Google's voices share one account, so trying the next one does not help. The admin page shows the voice in use, because nobody noticed when it stopped.
- The right answer's place comes from a shuffled bag with twice as many places as questions. A bag of exactly one round of A-D would let players work out the fourth answer by counting.
- Questions played in any room count as seen for a month, not for ever: otherwise the easy ones run out for good and new groups only get hard ones.
- Points stay hidden until the reveal. A phone is told what its own answer is worth if it is right, which says nothing about whether it is.

## Tried and ruled out
- Asking Open Trivia DB for 50 questions until it runs dry: it refuses a batch larger than what is left, so the batch size has to step down (50, 25, 10, 5).

## Watch out
- The question number used to be the shuffle seed, so the right answers were A D A B A D A B C D in every game.
- Custom quizzes made through the API crashed at the first question because saved specs use other field names than the engine; no test played one.
- The quiz engine exists in two copies that must change together.

In the code: src/fetcher/cached-narration.js (getVoiceStatus), src/fetcher/question-harvest.js, src/fetcher/question-history.js, dealAnswerOrders and answerPoints in src/games/quiz-engine.js and games/_sdk/index.js, src/games/quiz-custom.js.
