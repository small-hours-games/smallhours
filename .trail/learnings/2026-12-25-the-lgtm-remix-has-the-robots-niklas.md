---
title: "The LGTM remix has the robots dancing through the whole song, flowing at double time"
author: Niklas
date: 2026-12-25
branch: fix/small-show-stutter
id: l-f4aaa745
scope: repo
status: active
replaces: l-8e83d255
src: agent
touches:
  - AGENTS.md
  - package-lock.json
  - package.json
  - public/js/avatar-3d.js
  - public/js/lobby-show.js
  - public/js/lobby-stage.js
  - public/js/robot-dance.js
  - public/js/show-robots.js
  - public/js/toon-3d.js
  - public/shows/lgtm-remix.json
---

## Decided
The short remix shows three robots dancing next to the logo from the first beat to the last, instead of only at the drops. Where the bass is in they take a new pose on every half-beat; where it is out they groove at the back, and they still jump forward on the bass hit of each drop.

The motion never stops: one smooth curve passes every pose on its beat, and forearms and head trail a little behind. Their knees, feet and elbows bend. The games keep the lighter model without those joints, since they draw more robots and more scenery at once.

## Tried and ruled out
- One pose a beat, held until just before the next: exactly on the beat, but Niklas found it too slow and very static.
- Opening the bar around each drop: the lobby was laid out again right before the jump, which made the test TV stutter for about a second.
- One steady tempo for the whole song: it is half a second off by the end, so the beat is followed through the song.
- Putting this dance in the long remix. That was the wrong song: measure where the bass comes in before planning around a time.

## Watch out
A heel kicked straight back cannot be seen from the front. The robots turn to the side for it.

In the code: `flow` and `ROUTINE` in `public/js/robot-dance.js`, `bend` in `public/js/lobby-stage.js`, `joints` in `public/js/toon-3d.js`, `scripts/steady-beatmap.py`.
