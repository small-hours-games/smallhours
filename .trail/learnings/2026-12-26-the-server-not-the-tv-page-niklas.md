---
title: "The server, not the TV page, counts the minute after Home before it closes the room"
author: Niklas
date: 2026-12-26
branch: feat/characters
id: l-05d72dd9
scope: repo
status: active
src: agent
touches:
  - src/transport/ws-adapter.js
  - public/host.html
---

## Decided
When somebody presses Home on the TV remote, the page tells the server at once, and the server waits a minute and leaves the room on the TV's behalf. It works when Android has frozen the app, which a count inside the page can't.

## Tried and ruled out
A one-minute timer in the page: Android 14 freezes a hidden app at about the same time and its timers stop with it. The connection then looks open without anybody answering, the room outlives the TV, and server updates wait for it.

## Watch out
A frozen app does not answer a closing connection before it is shown again, so the server must not wait for that before it starts closing the room. The remote's Menu button never reaches a web page: Android's web engine keeps it, so the app has to pass it on.

In the code: `TV_HIDDEN` and close code 4005 in `src/transport/ws-adapter.js` (`tvHidden`), `public/host.html`, `SH.tvMenu` in `MainActivity.java`.
