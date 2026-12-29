---
title: "No motion game corrects for the phone yet, and the S23 is never made weaker to even things out"
author: Niklas
date: 2026-12-29
branch: feat/phone-calibration
id: l-65810f2e
scope: repo
status: active
src: agent
touches:
  - tests/frontend/phone-ruler.test.js
  - public/js/phone-ruler.js
---

## Decided
No motion game corrects for the phone yet, and the Galaxy S23 is never made weaker to even things out. Weaker phones are lifted to its level or left alone. Niklas agreed on Dec 29 after Phone Checks of the S23 and a cheaper Samsung: both give about 60 readings a second, an angle 4 ms behind the gyro and 100 % of the speed, and the cheaper one gave the same in Edge as in the installed web app. A correction waits for a real phone that needs it.

## Tried and ruled out
Filling in the top of a swing where the cheaper phone's gyro stops (1147 degrees a second around one axis). On S23 strokes with that limit put on them, the swings over it kept 94 % of their speed at the median and 83 % in the worst tenth; filling in won back only about 2 points.
Capping the S23 at the same limit: fairer between two players, but it changes the feel Niklas has approved.

## Watch out
Only two phones, both Samsung. No iPhone, no other make and no old phone has been measured.
On one run the readings stopped at 25.7 of 39 seconds for an unknown reason, and the check called it good. It now asks for a new run.
Browsers built on Chrome say Android 10 on every phone.

In the code: public/js/phone-ruler.js, tests/frontend/fixtures/phone-checks/.
