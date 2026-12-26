---
title: "Turning a phone like a wheel is the gyro's gamma, not its alpha"
author: Niklas
date: 2026-12-26
branch: feat/characters
id: l-b6bf485b
scope: repo
status: active
src: agent
touches:
  - games/arcade-racing/client/lib/4-wheel.js
  - games/arcade-racing/client/lib/view.js
  - games/arcade-racing/wheel.test.js
---

## Decided
The racing wheel reads the turning speed around the axis out of the screen from `rotationRate.gamma`. Browsers name the three turning speeds alpha, beta, gamma for the axes x, y, z. The angles of `deviceorientation` use the same names in another order: there alpha is the z axis. Chrome's and Safari's source and the web standard agree, and two recordings from a real phone matched gamma and not alpha.

Half a turn of the phone gives about six tenths of the steering, because a nearly even curve asked for big arm movements in every corner. The car's own physics were not changed.

## Tried and ruled out
Reading alpha: the wheel then followed only the slow gravity angle, 130 to 430 milliseconds behind the hands, and tipping the phone steered the car. The owner felt it as a slow, delayed car, and an earlier round answered with sharper physics instead of finding this.

## Watch out
The test's made-up phone used the same wrong axis as the code, so the test for "no delay" passed. Feed sensor tests with what a real phone sends, or replay a recording.

In the code: `spin` and `curve` in `games/arcade-racing/client/lib/4-wheel.js`, `hold` in `games/arcade-racing/wheel.test.js`.
