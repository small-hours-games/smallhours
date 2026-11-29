---
title: "Quiz pictures show the answer and only appear at the reveal, so there is no spoiler checking; questions are filtered and AI-reviewed once and cached"
author: Niklas
date: 2026-11-29
branch: dev
cost: { minutes: 17, tokens: 160700 }
id: l-a71e5fec
scope: repo
status: active
src: agent
touches:
  - package-lock.json
  - package.json
  - src/games/client.js
  - src/transport/http.js
  - tests/transport/game-plugins.test.js
  - games/arcade-tennis/client/lib/character.js
  - games/arcade-tennis/client/phone.js
  - games/arcade-tennis/client/style.css
  - games/arcade-tennis/client/tv.js
  - public/js/avatar-3d.js
---

## Decided
- The quiz picture is a picture of the correct answer and the engine sends it only in the reveal phase (like Music Quiz covers). While people answer there is no picture at all.
- Picture choice, best first: the Wikipedia title Gemini gives for the answer, the answer itself when it is a concrete name, then a subject named in the question. Numbers, years and phrases get no answer picture. No category fillers, and generic Wikipedia furniture (the "Wikipedia and Encyclopædia Britannica" image, logos, maintenance icons) is rejected: no picture beats a wrong one.
- Each question gets one batched Gemini review { ok, reason, answerTitle }, cached in data/question-extras.json with the picture. prepare enriches 4 spare questions and swaps out ones the review turned down, but never ends up short and never waits on a missing review.
- Weak questions are filtered as buckets are served (the files keep everything): answers over 30 characters, the answer appearing in the question, time-sensitive wording, near-duplicates.
- Music Quiz options compare lead artists ("Drake, Future" = "Drake") and drop whole-word look-alike titles; a title that names the artist is asked as an artist question.

## Tried and ruled out
- Pictures during the question with text-based spoiler checks (answer-vs-topic matching, flag heuristics): they still leaked visually (a gorilla for "Harambe was a…?", the cherry cake, the dab), and many pictures were fillers or unrelated (Mona Lisa for origami, the burning WTC for a game pistol).

## Watch out
- The old data/question-images.json is no longer read; entries in question-extras.json carry v: 1.
- Without GEMINI_API_KEY there is no review and pictures come from the answer/subject only; the startup warm-up only runs with a key and stops at the first failed batch.

In the code: src/games/quiz-engine.js (reveal-only image) and its copy in games/_sdk/index.js; enrichQuestionsWithImages, answerTitleCandidates, isGenericImageUrl, warmQuestionExtras in src/fetcher/cached-question-images.js; isPlayableQuestion, playableQuestions, allCachedQuestions in src/fetcher/cached-fetcher.js; SPARE_QUESTIONS in games/quiz-trivia/rules.js; mainArtist and distinctOthers in src/fetcher/deezer.js.
