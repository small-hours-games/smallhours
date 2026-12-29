---
title: "A player's own racing car always keeps its detailed body, and both bodies of a car look the same from behind"
author: Niklas
date: 2026-12-29
branch: feat/sculta-racing
id: l-7aedc235
scope: repo
status: active
src: agent
touches:
  - AGENTS.md
  - games/arcade-racing/client/lib/cars.js
  - games/arcade-racing/models.test.js
  - package-lock.json
  - package.json
---

## Decided
In each player's picture one car gets the detailed body, and it is always that player's own car. The simple body of a car must have the same lights, number plate and exhausts at the back as the detailed one, because the other drivers' cars are drawn with it close by.

The owner saw the yellow car change from two round tail lights to one long light bar while driving. The detailed body went to whichever car was nearest the camera, so the player's own car lost it whenever somebody drove past: 4 changes in 50 seconds, and the wrong body for 48 % of the race.

## Tried and ruled out
- Giving the detailed body to the car nearest the camera. It keeps the triangles down, but the player's own car changes in the middle of the race.
- Raising the triangle limit for the simple cars to fit the yellow car's new back. Fewer corners on lamps and exhausts were enough.

## Watch out
A number plate needs something flat behind all four corners. The slanted underside of a bumper is never drawn, and a plate that reaches it disappears without an error. Three plates were missing that way.

In the code: `eachView`, `DRAW`, `DRESS` and `stick` in `games/arcade-racing/client/lib/cars.js`; tests in `games/arcade-racing/models.test.js`.
