---
title: "Every playable character is sculpted offline and the game's rules never read its body"
author: Niklas
date: 2026-12-26
branch: feat/characters
id: l-25a7ba2c
scope: repo
status: active
src: agent
touches:
  - AGENTS.md
  - README.md
  - games/arcade-freeze/client/tv.js
  - games/arcade-ping-pong/client/tv-lib/figure.js
  - games/arcade-ping-pong/client/tv-lib/stage.js
  - games/arcade-ping-pong/client/tv-lib/sweater.js
  - games/arcade-ping-pong/client/tv.js
  - games/arcade-racing/client/lib/cars.js
  - games/arcade-racing/client/lib/hud.js
  - games/arcade-racing/client/style.css
---

## Decided
All 20 avatars and the five robots are sculpted from blended volumes by a script and stored as small files, with one skeleton, one skin shader and one animator shared by the four 3D games. Before, each animal was the same bowling-pin body with sticks for limbs. Sculpting offline keeps the TV's work small: one draw call per character, files fetched only for the avatars that play, nothing on phones.

What a character looks like never decides the play. The racket or the car leads and the body follows; reach and timing in Tennis stay on the old figures' measures. The driving, the stroke reading and Runner's race were not touched.

The old figures stay as the way out when a file is missing, late or damaged.

## Tried and ruled out
- Trusting that a character file which unpacks is whole: a few damaged bytes gave giant torn triangles across the screen, so each file has a checksum.
- Letting the arm simply reach for the racket: elbows jumped from side to side and wide bodies (whale, crab, panda) swallowed their arms. The arm now remembers its elbow side, turns at a limited speed, and the Ping Pong body steps back.
- Full shine on every pixel: about six times the work of the old skin, so TVs get a lighter build of the same shader.

## Watch out
- Speed on a real TV was not measured when this was saved. Look first at Tennis and Ping Pong with two views and at Runner's winner close-up.
- Arms of the whale and Turbo still sink into the body at times on Tennis backhands, and the longest reaches in Ping Pong stretch the arm.
- The deep duck pose is not good enough for a game yet.

In the code: `public/js/character-3d.js`, `public/js/character-skin.js`, `public/js/character-moves.js`, `public/js/character-arms.js`, `scripts/characters/build.mjs`, `games/arcade-tennis/client/tv-lib/player-figure.js`, and `npm run characters -- fox` to build one.
