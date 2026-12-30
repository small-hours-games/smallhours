---
title: "A merge to main also replaces what runs on the test environment, so check the version there before you judge or test anything"
author: Niklas
date: 2026-12-30
branch: feat/ping-pong-feel
id: l-736694f2
scope: repo
status: active
src: agent
touches:
  - ".github/workflows/docker-dev.yml"
---

## Decided
- The dev image is built from pushes to dev and from pushes to main, and the last build wins. On 2026-12-30 the new Ping Pong was live on dev for about an hour; then an automatic fix merged to main put the old one back as soon as the rooms closed.
- Before somebody tries a change on dev, and again before their opinion is used, compare the commit on dev with the one that was pushed. To put a change back: merge main into its branch and push to dev again.

## Tried and ruled out
- Trusting that dev still runs what was pushed there: Trail AI merges to main at any hour.

## Watch out
- An open room holds the update back, so the version changes only after people stop playing.
- Whether main should go on building the dev image at all is not decided; Niklas has not been asked yet.

In the code: `.github/workflows/docker-dev.yml` (branches: [main, dev], tag dev); `curl -s https://dev.smallhours.se/health` shows the commit; `journalctl -u smallhours-auto-update-dev` on the server shows when it changed.
