---
title: "One loading screen everywhere on the TV: the four cards as a moving fan, from the app's start into every game"
author: Niklas
date: 2026-12-27
branch: feat/swedish-card-action-games
id: l-9b297dd1
scope: repo
status: active
src: agent
touches:
  - AGENTS.md
  - android-tv/README.md
  - android-tv/build.sh
  - android-tv/src/se/aldervall/smallhours/tv/MainActivity.java
  - android-tv/tools/GenArt.java
  - games/README.md
  - games/arcade-ping-pong/client/style.css
  - games/arcade-ping-pong/client/tv.js
  - games/arcade-racing/client/lib/hud.js
  - games/arcade-racing/client/style.css
---

## Decided
- The owner disliked the white screen while the TV app starts, and wanted the blue screen with the cards moving like a fan, so people see that it is not stuck. The app, the entry page, the lobby and the four 3D games now show the same picture.
- The movement follows the clock, so one screen hands over to the next without a jump.
- The app keeps its own fan on top until the page says that it is drawn. The page's own cover is for TVs with an older app.
- While the server prepares a game it only shows after 0.4 seconds, so quick games do not flash.

## Tried and ruled out
- Leaving the lobby page's heavy scripts in the head: on a slowed computer the fan stood still for over 4 seconds between the two pages. After the cover instead: about 1 second.
- Android's own animators for the app's fan: they stand still on a TV whose animations are switched off. It is drawn by the clock.

## Watch out
- Only the cards' rotation moves. Anything that must be painted again would stop while a game builds its world.
- The shared SH object is made by game-api.js, which replaces one that is already there: load it before the loader.
- Checked on a slowed computer, not yet on a real TV.

In the code: public/js/card-loader.js, public/css/card-loader.css, android-tv/src/se/aldervall/smallhours/tv/CardFan.java and MainActivity.java (ready, cover, uncover), public/host.html (syncCover, uncover), public/tv.html.
