---
title: "Phones are calibrated by measuring the phone itself, not by a list of models"
author: Niklas
date: 2026-12-28
branch: feat/phone-calibration
id: l-5aa0e564
scope: repo
status: active
src: agent
touches:
  - AGENTS.md
  - games/dev-sensor-lab/client/lib/controls.js
  - games/dev-sensor-lab/client/phone.js
  - games/dev-sensor-lab/client/style.css
  - games/dev-sensor-lab/client/tv.js
  - games/dev-sensor-lab/rules.js
  - package-lock.json
  - package.json
  - public/player.html
  - src/transport/http.js
---

## Decided
Every phone measures itself: the angle that browsers give is often smoothed, the gyro is direct, so comparing the two while the player swings tells how late and how weak the angle is. On Niklas's Galaxy S23 both agree (99 to 101 % of the speed, no delay), so the correction there must come out as none and the approved feel stays.

A Phone Check in Sensor Lab comes first and saves recordings, because real phones must confirm the idea before any game uses it. Niklas has no iPhone to test with for now (Dec 29).

## Tried and ruled out
A list of phone models: never complete, and browsers hide the model.
Believing that recognising strokes is the problem: Niklas's 108 strokes replayed as other phones are still read 97 to 100 % right at 30 readings a second. What changes is power (64 to 79 % with a smoothed angle) and timing (17 to 67 ms later).

## Watch out
The other phones are simulated from one phone's recordings, not measured.
A busy page hands over readings in bunches. Two readings at nearly the same time look like an impossible speed and spoiled the first version, though its tests passed: use the event's own time and never divide by a few milliseconds.

In the code: public/js/phone-ruler.js, RUN.phone in games/dev-sensor-lab/client/phone.js, src/transport/phone-check-routes.js, files in data/phone-checks/.
