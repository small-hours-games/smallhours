---
title: "A TV that has been on for days runs every 3D game at 49 fps: restart it before measuring"
author: Niklas
date: 2026-12-25
branch: feat/tennis-big-lift
id: l-3c7c5b35
scope: repo
status: active
src: agent
touches:
  - games/arcade-tennis/client/tv-lib/stage.js
  - package-lock.json
  - package.json
---

## Decided
- Tennis starts the one-player stadium at 1686x948 instead of full HD. Measured in turn on the TV: 59.7 and 60 fps, against 56 and 55. The other places keep full HD at about 60, and split screen gets 60 everywhere.
- Before blaming new code for a slow TV, measure Ping Pong the same way as a control.

## Tried and ruled out
- Looking for the cause in the new game or the site: after 7 days on, the TV gave 49 fps in every 3D game, also with the older page files that had run at 59, and with an almost empty scene. A flat colour on an empty page still got 60. After a restart Ping Pong was back at 59. Why the TV gets there is not known.
- Removing the stadium's light beams: helps a little, not needed.

## Watch out
- The first seconds after a match starts are the hardest, probably because the graphics chip has to speed up. Look at late frames per second, not only the average.
- Right after a restart the TV is slow for a minute.
- To compare two versions on the TV app, swap the page files while the page loads: the app refuses addresses that are not secure.

In the code: createFrameGovernor call in games/arcade-tennis/client/tv-lib/stage.js.
