---
title: Midnight Runner is checked with pictures from every part of the race and a frame count on the real TV
author: Niklas
date: 2026-12-27
branch: feat/runner-remake
id: l-2ea645ed
scope: repo
status: active
src: agent
touches:
  - AGENTS.md
  - games/arcade-runner/index.js
  - scripts/runner/look.mjs
  - scripts/runner/tv.mjs
  - games/arcade-runner/client/tv.js
  - games/arcade-runner/client/tv-lib/hud.js
---

## Decided
- The race starts a little softer than full HD on a TV. On the owner's TV the second half of a race then ran at 60 frames a second without one late frame; at full HD about one frame in thirty came late from the skyway on.
- All words on the TV go through one place that translates them. The rest of the game passes the English words, because some of them also decide what is shown (the two milestone calls that stay silent, the countdown pictures).
- The world is built in small steps with the shared card animation over it. Built in one go it froze the TV for 9 seconds the first time and 4.6 seconds later on.

## Tried and ruled out
- Opening a page from the laptop directly in the TV app: the app refuses addresses that are not secure. Instead the debugger answers the requests for the dev site with the laptop's files, so nothing has to be deployed to be measured.
- Judging speed from the number of draw calls alone: it was a third of the old game's and frames still came late at full HD, because the pixels cost.

## Watch out
- A single picture can show a road without runners: they blink while nothing can hurt them, also after a TV was reloaded. Take several before calling it a bug.
- The front page has a length limit for a game's text, in both languages.

In the code: scripts/runner/look.mjs, scripts/runner/tv.mjs, games/arcade-runner/client/tv.js (createFrameGovernor, initThreeScene), games/arcade-runner/client/tv-lib/hud.js (say, call), games/arcade-runner/index.js (about, aboutSv).
