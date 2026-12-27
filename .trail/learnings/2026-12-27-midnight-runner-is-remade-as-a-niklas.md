---
title: "Midnight Runner is remade as a race from midnight to sunrise, because the neon grid look felt old"
author: Niklas
date: 2026-12-27
branch: feat/runner-remake
id: l-0b04688e
scope: repo
status: active
src: agent
touches:
  - games/arcade-runner/client/tv-lib/0-kit.js
  - scripts/runner/look.mjs
---

## Decided
- The owner was not happy with the earlier improvement: the game still looked old. The cause seen in pictures: an empty neon grid, flat boxes with a window texture, bare signposts, and nothing that changes from start to finish.
- The race now goes from 00:00 to sunrise through four districts (night market, harbour, skyway, sunrise park). Things are painted in good light, and one shared hour colours everything.
- The TV picture is split into parts that do not know each other, so several people or agents can rebuild them at the same time.

## Tried and ruled out
- Keeping the standings as a sign out in the world: buildings beside the road covered it in the first pictures. They are to hang in front of the camera instead.

## Watch out
- Work in progress when this was saved: the districts, models, effects and new moves were still being built, and nothing had been measured on a real TV.
- The picture script replaces the page's animation frames, so a wait that polls on frames never ends; poll on an interval.
- Without a charset and the list of AI names the script's page shows the old fallback figures, which looks like a fault in the game.

In the code: games/arcade-runner/client/tv-lib/0-kit.js (light, haze, hour, model workshop; its header is the manual), world.js in the same folder, scripts/runner/look.mjs (`--at 60,900,podium`).
