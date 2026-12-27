---
title: "Each game carries its own Swedish texts, and turns read as \"Kim spelar\""
author: Niklas
date: 2026-12-27
branch: feat/swedish-card-action-games
id: l-fda745fd
scope: repo
status: active
src: agent
touches:
  - public/js/i18n.js
  - public/js/lang-sv.js
  - tests/frontend/i18n.test.js
  - tests/frontend/page-context.js
---

## Decided
- A game's Swedish must be in the shared dictionary or in that game's own file. A hidden game's files are not sent to the pages, so a text found only in another game's file shows in English for real players.
- A turn reads "Kim spelar", not "Kims tur": it avoids the Swedish genitive for names ending in s, and the name stays first, which the TV needs to shorten long names.
- Small tool buttons on the phone need very short words: "Båge" and "Lika" fit at 360 px, "Solfjäder" and "Grupper" ran into the next button.

## Tried and ruled out
- Checking all games against all texts together: it passed while four texts were missing for a game on its own.
- Relying on the scan of scripts alone: it missed words written by stylesheets and refusals that come from the rules on the server.

## Watch out
- The translation script must load before every script that has texts. The shared card kit marks texts while it loads, so the old order would have broken both pages, although most tests only showed it as a missing helper in their sandbox.
- Switching on hidden games locally makes two game-list tests fail; put the setting back before running the suite.

In the code: public/js/i18n.js, public/js/lang-sv.js, games/<game>/client/lib/texts-sv.js, tests/frontend/i18n.test.js, tests/frontend/page-context.js, data/admin/lobby-visibility.json.
