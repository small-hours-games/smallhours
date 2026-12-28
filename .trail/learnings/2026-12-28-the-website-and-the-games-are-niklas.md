---
title: "The website and the games are two images behind one address, split by a path rule in the proxy"
author: Niklas
date: 2026-12-28
branch: feat/swedish-card-action-games
id: l-aa7949c5
scope: repo
status: active
src: agent
touches:
  - ".dockerignore"
  - ".github/workflows/docker-dev.yml"
  - ".github/workflows/docker.yml"
  - ".github/workflows/version-check.yml"
  - AGENTS.md
  - README.md
  - docker-compose.dev.yml
  - docker-compose.yml
  - package-lock.json
  - package.json
---

## Decided
The website (front page, Swedish page, privacy policy) is its own image with its own version, so a changed word goes live while people play. Before, every website change built a new game server and had to wait for empty rooms or close them. Both stay on the same address, because room links, QR codes, the saved name and pot-room keys on the phones depend on it. The owner chose path rules in the Pangolin proxy and one shared repo.

## Tried and ruled out
Letting the website container pass everything else on to the games: each website update would cut the live connections of the rooms. Letting the game server fetch the website's pages: the website would be gone whenever the games restart. A separate repo: logos, characters and small scripts would exist twice.

## Watch out
The page may only load its own files from its own folder of addresses, or it breaks while the games restart. A new website address needs a place in the proxy rule. The updater on the server restarts at once when the health answer has no "rooms", so the website must never report any.

In the code: web/site.js, web/shared.js, web/server.js, .github/workflows/web.yml, AGENTS.md > Deployment.
