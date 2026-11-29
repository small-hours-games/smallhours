---
title: "A quiz start must never run twice, and the quiz voice is only generated for the questions a game uses"
author: Niklas
date: 2026-11-29
branch: dev
cost: { minutes: 1, tokens: 4830 }
id: l-36ddd969
scope: repo
status: active
replaces: l-92c4a555
src: agent
touches:
  - src/session/room.js
  - src/transport/handlers/game.js
  - src/fetcher/cached-fetcher.js
  - src/games/quiz-engine.js
  - games/_sdk/index.js
  - src/fetcher/cached-narration.js
  - games/quiz-trivia/client/lib/quiz-narrator.js
---

## Decided
- While a game is being prepared, further starts are ignored, and so are starts once a game is running. Preparing a quiz can take up to 3.5 seconds while it waits for the first question's narration and nothing showed it, so a second tap on Start made a second game and reset the countdown to 5 on every screen.
- Quiz plays easy questions first, then medium, and hard only when nothing else is left.
- Narration is generated only for the questions a game uses, never for whole question buckets in the background: each difficulty bucket holds up to 50 questions, and bulk generation used up the Gemini quota and pushed the quiz onto the robotic fallback voice.

## Watch out
- The robotic fallback clip may only be used right after Gemini answered with a quota error; once saved it otherwise stays forever.
- A slow clip is replaced by the browser voice only when the browser has voices. Some TV WebViews have none, and there a late clip beats silence.

In the code: startingGame in src/session/room.js and src/transport/handlers/game.js (handleStartVotedGame, handleStartMiniGame); difficulty buckets in src/fetcher/cached-fetcher.js; easierFirst in src/games/quiz-engine.js and games/_sdk/index.js; getNarration and warmQuizNarration in src/fetcher/cached-narration.js; canUseBrowserVoice in games/quiz-trivia/client/lib/quiz-narrator.js.
