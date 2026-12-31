---
title: "Sensor Lab measures each phone sense with its own test, and a sense is ready only when a real phone's recording proves it"
author: Niklas
date: 2026-12-31
branch: feat/sensor-lab-2
id: l-43130e66
scope: repo
status: active
src: agent
touches:
  - AGENTS.md
  - games/dev-sensor-lab/client/lib/controls.js
  - games/dev-sensor-lab/client/lib/test-01-probe.js
  - games/dev-sensor-lab/client/lib/test-02-gesture.js
  - games/dev-sensor-lab/client/lib/test-03-body.js
  - games/dev-sensor-lab/client/lib/test-04-tilt.js
  - games/dev-sensor-lab/client/lib/test-05-pointer.js
  - games/dev-sensor-lab/client/lib/test-06-touch.js
  - games/dev-sensor-lab/client/lib/test-07-sound.js
  - games/dev-sensor-lab/client/lib/test-08-distance.js
---

## Decided
Every sense is a kit file for games plus one Lab test file, so many people or agents can work at once. A verdict is good, usable, no, or "try again" when the person did not do the task: the phone is never blamed for that.
The probe of a real Android phone came first: 60 motion readings a second (the newer sensor interfaces give no more), 120 touch points a second, cameras at 24 and 30 pictures a second, AR yes.
In the code: `public/js/sense.js`, `games/dev-sensor-lab/client/lib/controls.js` (`labTest`), `games/dev-sensor-lab/client/lib/test-01-probe.js`.
## Tried and ruled out
Finger size and pressure: the phone always gives the same value. Faster sensor interfaces: they are capped at 60 a second too.
## Watch out
All kit thresholds except racket swings come from made-up signals. The microphone gave pure silence and vibration was not felt by the motion sensor on that phone; the causes were not known when this was written.
