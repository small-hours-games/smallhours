# Games

Every folder here is one game. The server finds them at startup, so adding a game means adding a folder and nothing else. Folders starting with `_` are skipped.

## Add a card game

1. Copy `_template/` to `games/<id>/`, and set `id` in `index.js` and `game.json` to that same name. Rename the screen's ids and functions (`ex...`) so they do not clash with another game.
2. Change the rules in `rules.js`, and keep its test passing.
3. Change the screens in `client/`. The TV is the shared table `SH.cardTable` (guide at the top of `public/js/card-table.js`), the phone the shared card phone (guide at the top of `public/css/card-phone.css`); cards and gestures come from `public/js/table-cards.js`.
4. Run `npm run dev`. The game is in the lobby, and every file you save in its folder goes live within a second or two: the rooms stay open, idle screens fetch it by themselves, and "Restart game" on the TV page (or R) starts a running game again on the new version. A file with a mistake is named in the terminal and the last good version stays.

Set `hidden: true` while a game has no screens.

## Release a change to one game

Raise `version` in its `game.json` and push. Leave `package.json` alone: without other changes the server is then not rebuilt or restarted. After a change in `_sdk/`, do so for every game that imports it: `node scripts/game-package.mjs changed origin/main` lists them. GitHub then publishes the game on its own, and `/admin` > Game Versions installs it without a restart (on dev it installs by itself). See "Game versions" in `AGENTS.md`.

## What is in a game folder

| File | What it does |
| --- | --- |
| `game.json` | `id`, `version` (raise it with every change, or the release of the game fails), and what it needs: `sdk` (`src/games/sdk.js`) and `platform` (the server's version, for page helpers in `public/`). A game that does not fit is skipped before its code runs |
| `index.js` | The manifest: name, players, and the options below |
| `rules.js` | `setup`, `actions`, `view`, `endIf`. Use `src/cards/deck.js` for cards |
| `bot.js` | Optional AI: `(state, botId) -> action or null` |
| `client/phone.js`, `client/phone.html` | The phone screen |
| `client/tv.js` | The TV screen. A game that builds something first (a 3D world) shows `SH.cardLoader` meanwhile: `public/js/card-loader.js` |
| `client/style.css`, `client/lib/*.js` | Optional styles and helpers, loaded by both screens |
| `client/tv-lib/*.js` | Optional helpers only the TV needs. Every phone loads the scripts of every game, so put 3D scenes and other big TV parts here |
| `client/tile.svg` | Optional action picture for the game's tile in the lobby (the `icon` emoji on the game's `theme.color` without it). A 400×200 scene that shows the game being played, with the action right of the middle: the tile cuts it to its own shape and puts the name beside or under it. No fonts or outside files; the name is not part of the picture. |

Settings for the lobby (length, level, map) go in `client/lib/options.js`, with `hasOptions: true` in the manifest: see `SH.gameOptions` in `public/js/game-api.js` and `arcade-tennis` as the example.

Manifest options: `order`, `title`, `icon`, `blurb`, `tagline` (a few words for the TV lobby, after the player count), `taglineSv` (the same in Swedish; a test asks for it), `about` (one or two plain sentences for the front page, at most 95 characters, no exclamation marks), `aboutSv` (the same in Swedish, for `/sv`), `soloBlurb`, `hidden`, `music`, `phases` (timed phases), `story` (intro on the TV), `privateKeys`, `robots: true` (the TV always fills the empty places with robots, so the front page says one person can play; Racing), and `ai: { default, max, cardsPerSeat, choose, delay }`.

The screens register themselves with `SH.registerGame`; `public/js/game-api.js` lists the hooks. Do not edit `host.html` or `player.html` for one game: if a game needs something new, add it to the shell as something every game can use. A game simulated on the TV gets its phone input over `SH.phoneLink` / `SH.tvLink` (`public/js/input-link.js`). A game that uses the phone's motion sensors starts them with `SH.motionAccess` (`public/js/motion-access.js`) and shows no permission button.

Fields in a view named `my*`, plus `isMyTurn` and the manifest's `privateKeys`, never reach the TV.

Doodle Dash's recogniser was trained on [the Quick, Draw! dataset](https://quickdraw.withgoogle.com/data), which Google shares under CC BY 4.0. Only the trained weights and a few hundred test drawings are in this repo.

To refuse a move, return `{ state, events: [{ type: 'error', message }] }`. The player who made it sees the message as a toast.
