---
title: "The big lobby show moves without stops: a pose every half-beat in the drops, and the robots bend their limbs"
author: Niklas
date: 2026-12-25
branch: feat/big-show-joints
id: l-09e6b9a3
scope: repo
status: active
src: agent
touches:
  - AGENTS.md
  - package-lock.json
  - package.json
  - public/css/lobby-show.css
  - public/js/lobby-show.js
  - public/js/lobby-singer.js
  - public/js/lobby-stage.js
  - public/js/show-robots.js
  - public/js/toon-3d.js
  - tests/frontend/lobby-show.test.js
---

## Decided
The singer no longer holds her poses. One smooth curve passes every pose on its beat, forearms, wrists and head trail a little behind, and in the drops there is one more pose on each half-beat. The quiet parts stay at one pose a beat, so the drops still stand out. Both dances keep their moves, order and endings.

The four robots have knees, feet and elbows here too. They still copy her half a beat late, now with bent arms and legs. Prof. Byte's glass stays level whatever its arm does.

The show is built in small steps while the bar is shut, and the bar then opens in one layout with a slide.

## Tried and ruled out
- Holding each pose for almost half a beat, as decided earlier: exactly on the beat, but Niklas found it static.
- Nova-7 moving in visible steps: next to flowing dancers it looked like stutter.
- Building everything at once as the song starts, and letting the bar grow bit by bit: 1.25 seconds of standstill and another second of late frames on the test TV.
- Keeping the robots their size and place on the screen in close-ups: they were carried along with the camera and floated on the bar's edge. They stay on their spots on the floor and the camera does the rest.

## Watch out
Next to a jump, a flip or a riser there is no pose to swing through; the curve must stop at them, or she drifts into the jump early.

In the code: `keyAt`, `flow` and `between` in `public/js/lobby-singer.js`, `limbs` and `follow` in `public/js/lobby-stage.js`, `prepare` in `public/js/lobby-show.js`.
