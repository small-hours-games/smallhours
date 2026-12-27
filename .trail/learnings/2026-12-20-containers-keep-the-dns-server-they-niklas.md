---
title: "Containers keep the DNS server they were created with, so when Tailscale stops on the server every outside fetch fails until they are recreated"
author: Niklas
date: 2026-12-20
branch: feat/issue-163-radar-lab
cost: { minutes: 16, tokens: 80909 }
id: l-8336bf29
scope: repo
status: active
src: agent
touches:
  - src/transport/handlers/game.js
  - tests/integration/music-quiz.test.js
---

## Decided
When Music Quiz would not start (Dec 2026), the cause was not the game: both containers still had Tailscale's resolver in their resolv.conf after Tailscale stopped on the production server. Every outside request failed with "fetch failed" (getaddrinfo EAI_AGAIN): Deezer, the Discord webhook, trivia and Gemini. Recreating the containers fixed it. Failed game starts are now logged on the server so this shows up in docker logs.

## Tried and ruled out
Searching the server logs for music or Deezer errors: a failed start used to go only to the phone that pressed Start, so nothing was logged. Only the Discord "webhook error: fetch failed" lines hinted at it.

## Watch out
Containers on host networking copy the host's /etc/resolv.conf when they are created and do not follow later changes. The host itself resolves fine, so a curl from the host proves nothing; test from inside the container. Cached trivia hides the outage for the normal Quiz, so Music Quiz (which fetches Deezer on every start) is the first game to break.

In the code:
- check: ssh root@10.10.0.21 'docker exec small-hours grep nameserver /etc/resolv.conf' (a 100.100.100.100 entry means stale Tailscale DNS)
- test: docker exec small-hours node -e "fetch('https://api.deezer.com/playlist/867825522').then(r=>console.log(r.status))"
- fix: docker compose up -d --force-recreate in /opt/small-hours and /opt/smallhours-dev (check /health for open rooms first)
- the start error is logged as "[game] <type> failed to start in room <code>" from the catch block of handleStartMiniGame in src/transport/handlers/game.js
