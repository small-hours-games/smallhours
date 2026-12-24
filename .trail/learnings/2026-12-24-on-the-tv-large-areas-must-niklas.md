---
title: "On the TV, large areas must be coloured cheaply; panel blur is what made the games stutter"
author: Niklas
date: 2026-12-24
branch: feat/immersive-arcade
id: l-7dc3aac9
scope: repo
status: active
src: agent
touches:
  - games/arcade-tennis/client/lib/arena.js
  - games/arcade-tennis/client/tv.js
  - public/js/avatar-3d.js
  - public/js/stage-3d.js
  - public/js/toon-3d.js
---

## Decided
Full-screen 3D games on the TV colour anything that covers much of the picture (floor, sky, stands) per vertex, once. Per-pixel shaders are kept for small things: characters, lines, shadows, a narrow reflection strip. With that, the new Tennis holds 59.7-59.8 fps at full 1080p with antialiasing on the test TV.

## Tried and ruled out
- One shader for the whole court and one for the sky: 22.7 fps at 1080p. Each took roughly half of the frame time.
- The character shader on the stands: 4-5 ms, although the stands have few triangles.
- Blaming triangles or draw calls: crowd and characters alone ran at 60 fps.
- The old page's stutter came from blur behind panels: turning off only the blur took old Tennis from 48 to 59 fps (one 16 s run each).

## Watch out
- A laptop shows 60 fps for all of this. Measure on the TV, hiding one part at a time.
- Debugger screenshots of the TV app are blank for the 3D picture; use adb screencap.
- Measure at a fixed resolution: the game lowers its own resolution when it is slow, which hides the cost.

In the code: `games/arcade-tennis/client/lib/arena.js`, `lightOnce` in `public/js/toon-3d.js`, `createFrameGovernor` in `public/js/stage-3d.js`, `backdrop-filter` in `public/css/`.
