---
title: "The TV's own WiFi signal did sense people walking in one test, while phone ping timing did not"
author: Niklas
date: 2026-12-25
branch: feat/issue-163-radar-lab
cost: { minutes: 32, tokens: 199564 }
id: l-802b4036
scope: repo
status: active
src: agent
touches:
  - games/dev-radar-lab/client/tv.js
---

## Decided
- One guided run on a real Android TV (Dec 25, one person, one room) contradicts the Dec 16 expectation that the TV's signal strength would fail. A simple rule, signal varying by 2 dB or more within 10 s, reported movement 96 % and 89 % of the time in two walks, 65 % while dancing, and 0 % in the empty, still and streaming steps (no false alarms in 14.7 quiet minutes).
- It is promising, not proven. Repeat on another day with the TV or router path changed and someone moving in the next room before building on it.
- If it holds, use it only for slow, optional room effects (lobby visuals, hype meter). Fast games such as Freeze stay on the phone's motion sensor.

## Tried and ruled out
- Ping timing between TV and phones: both links ran at 30 pings/s with almost no loss, but timing looked the same in an empty room and while walking.
- Polling the TV signal faster over adb: this TV has no such command. Android gives a new value every 3 s.

## Watch out
- The lab's own gates still fail the TV signal: about 0.3 new values/s against 2/s, and its complex detector gave 2 false alarms per 10 min against 1. The simple rule did better.
- It cannot tell an empty room from someone sitting still, count people or tell who moved.
- The result may be flattering if the walking often crossed the line between TV and router.
- A phone that joins the lab mid-game loses its link at every label change, so have all phones in before it starts.
- Keep the computer that sets the labels awake: it slept twice, and the labels had to be rebuilt from the run log.

In the code: games/dev-radar-lab/client/tv.js (render drops peers missing from msg.players), client/lib/radar-gates.js; results on issue #163; raw data and analysis in data/radar-lab/ (gitignored, on one laptop only).
