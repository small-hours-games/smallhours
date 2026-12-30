---
title: "A lone player gets no countdown, and a group gets longer when the game has settings"
author: Niklas
date: 2026-12-30
branch: feat/phone-lobby-setup
cost: { minutes: 7, tokens: 34407 }
id: l-24da284e
scope: repo
status: active
src: agent
touches:
  - games/arcade-tennis/client/lib/options.js
  - games/arcade-tennis/client/lib/texts-sv.js
  - games/arcade-tennis/client/phone.js
  - games/arcade-tennis/game.json
  - games/arcade-tennis/index.js
  - package-lock.json
  - package.json
  - public/css/arcade-lobby.css
  - public/css/light-lobby.css
  - public/css/player.css
---

## Decided
- After a vote the settings slide up from a bar fixed to the bottom of the phone. The bar always says who the room waits for and what to do next.
- Somebody alone presses Start; nothing counts down. A group gets 15 seconds instead of 5 when the winning game has settings, and a changed setting never leaves less than 10. The owner approved this plan on Dec 30.
- Each game describes its settings as data in one file that both the TV and the phones load. The pages draw them, so every game looks the same and the TV can show the choice on one line.

## Tried and ruled out
- Settings at the top of the game list (the old way): a player had just tapped a game further down, so the settings appeared about 460 px above the screen while a 5-second countdown was already running. They also pushed the tiles down under the thumb.
- Each game drawing its own buttons as finished HTML: the TV could not read them, and sizes and marking differed from game to game.

## Watch out
- Checked in a browser at three phone sizes, not yet on real phones.
- Music Quiz must have its own copy of the quiz settings, because a hidden Quiz sends no files. Quiz registers under its alias, or quizzes made over the API would show its length setting.
- A phone can send any value, so each game's rules must check it.

In the code: public/js/phone-lobby.js, SH.gameOptions in public/js/game-api.js, shOptionGroups in public/js/games.js, games/*/client/lib/options.js, hasOptions in the manifests, SETUP_MS and AFTER_CHANGE_MS in src/transport/auto-start.js.
