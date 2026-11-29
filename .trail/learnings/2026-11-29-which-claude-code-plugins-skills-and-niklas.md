---
title: "Which Claude Code plugins, skills and tools work for Small Hours, and how to use them here"
author: Niklas
date: 2026-11-29
branch: dev
cost: { minutes: 9, tokens: 25438 }
id: l-ad501b93
scope: repo
status: active
src: agent
touches:
  - package-lock.json
  - package.json
  - public/js/topbar-show.js
  - AGENTS.md
---

## Decided
- Playwright (MCP plugin) is the tool for visual checks, game flows and performance on TV and phone pages. Patterns that worked: separate browser contexts per player; addInitScript to count WebGL draw calls or capture the lobby Audio element; a CDP session for Performance.getMetrics and Tracing (category disabled-by-default-devtools.timeline.invalidationTracking names what dirtied layout); CPU throttled 4x and ?tv=1 to approximate a TV; drive phones with real DOM sensor events (DeviceMotionEvent / DeviceOrientationEvent). Output goes to .playwright-mcp/ (gitignored); file writes are only allowed under /opt/small-hours.
- Figma (MCP plugin): the lobby lives in the Figma file "Small Hours – TV Lobby". Capture live pages with generate_figma_design by injecting capture.js through Playwright, so no source edits are needed.
- Trail: trail ask/grep/skeleton/callers before reading code; trail note and trail check per change; trail workspace add uploads committed learnings to the hub (workspace small-hours on trail.aldervall.se).
- performance-optimization skill (installed globally with skillfish): its measure → diagnose → fix → verify loop fits; its pnpm/React/R3F commands and referenced sibling skills do not exist here.
- zbarimg decodes QR codes from screenshots (used to prove the lobby QR still scans).
- Phones with real sensors: use https://dev.smallhours.se (HTTPS, own data). A local server needs an HTTPS proxy for motion sensors.

## Tried and ruled out
- The web3d-integration-patterns skill (claudedesignskills): written for React/R3F/GSAP/Motion sites, assumes a build step, and points at references/scripts/assets that are not in the repo.
- Saving the same learning both through the hub MCP (save_learning) and via trail note: the CLI sync uploads it again and the hub ends up with duplicates. Use trail note for repo learnings.
- commit-commands (/commit, /commit-push-pr) does not know this repo's rule that every push raises the version; bump it yourself.

## Watch out
- MCP plugins started with npx (Playwright) fail with "recent failure cached" when npx is broken; after fixing it, reconnect with /mcp instead of waiting 15 minutes.
- Figma's HTML capture ignores CSS zoom, so TV-mode lobby captures come out cropped; the account has a View seat on the Starter plan, which still allowed creating draft files.
- Single Playwright performance samples of the lobby show swing by up to 20 points; compare several samples per variant.
- Installed but not yet used here: frontend-design, hookify, context7, playground, skill-creator, code-simplifier, responsive-check, game-trend-skills, meshy-3d.

In the code: .playwright-mcp/*.js (local measurement and flow scripts, gitignored), .gitignore (.playwright-mcp/), AGENTS.md (dev.smallhours.se test environment).
