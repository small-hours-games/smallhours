---
title: "LGTM remix gets a small dance show at the drop, timed from the song's own kicks"
author: Niklas
date: 2026-12-25
branch: feat/lgtm-robot-dance
id: l-8e83d255
scope: repo
status: active
src: agent
touches:
  - AGENTS.md
  - package-lock.json
  - package.json
  - public/css/lobby-show.css
  - public/host.html
  - public/js/admin.js
  - public/js/lobby-show.js
  - public/js/lobby-stage.js
  - src/music/lobby-store.js
  - tests/frontend/lobby-show.test.js
---

## Decided
There are two remixes in the lobby. The long one has the big show with the singer. The short one drops at 17 seconds and gets a small show: the bar opens a little and three robots dance next to the logo, then it closes. They come back at the second drop.

They jump on the first bass hit (16.94 s), which comes just before the first full beat (17.34 s), and land on that beat. All three move exactly alike; the usual twitches and delays of each robot are left out, because tight timing was the point.

The 3D stage is built when the song starts and kept hidden, so nothing heavy happens at the drop.

## Tried and ruled out
- Putting the dance in the opening of the long remix. That was the wrong song: ask which file is meant, or measure where the bass comes in, before planning around a time.
- Opening again at 92 seconds, after the quiet break. The bass is not back until 94.3 seconds.
- Confetti in front of the robots: it hid the jump.

## Watch out
- A heel kicked straight back cannot be seen from the front. The robots turn to the side for it.

In the code: `public/js/robot-dance.js`, `rounds` in `public/shows/lgtm-remix.json`, `scripts/steady-beatmap.py`, `curtain` in `public/js/lobby-show.js`.
