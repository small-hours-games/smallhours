// Small Hours - Game plugins
// Discovers game plugins across configured GAMES_DIR directories (default ./games).
// Supports both factory plugins `export default function defineGame(sdk) { ... }`
// and plain manifest objects, category-prefixed folders (e.g. `card-palace/`),
// and backward-compatible ID `aliases` (e.g. `aliases: ['shithead']`).

import { existsSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { loadCustomGames, buildCustomGameDefinition } from './custom-store.js';
import { isGameVisibleInLobby, isGameDefaultHidden, getVisibilityOverride } from './visibility.js';
import { DEFAULT_GAMES_DIR, LIVE_GAMES, resolveGamesDirs, resolvePackagesDir } from './paths.js';
import { loadInstalled } from './installed.js';
import { platformSdk } from './sdk.js';
import { BUILD_INFO } from '../version.js';
import { CATEGORY_PREFIXES, inferCategoryFromFolder, manifestProblem, parseVersion, readGameInfo, usableStats } from './manifest.js';
import { buildOf, checkLoads, copyGame, importGame, removeCopy } from './loader.js';

export { CATEGORY_PREFIXES, inferCategoryFromFolder, manifestProblem };

/**
 * Load every game from one or more directories.
 * `dir` may be a single directory path or an array of directory paths.
 * Returns a Map of canonical game.id -> manifest.
 */
export async function loadGames(dir = resolveGamesDirs(), { sdk = platformSdk, copy = LIVE_GAMES } = {}) {
  const dirs = Array.isArray(dir) ? dir : [dir || DEFAULT_GAMES_DIR];
  const games = new Map();
  const seenAliases = new Map();

  for (const rawDir of dirs) {
    const baseDir = resolve(rawDir);
    let entries = [];
    try {
      entries = await readdir(baseDir, { withFileTypes: true });
    } catch (err) {
      console.error('[games] cannot read', baseDir, err.message);
      continue;
    }
    const hasPrefix = name => {
      const idx = name.indexOf('-');
      return idx > 0 && CATEGORY_PREFIXES.has(name.slice(0, idx));
    };
    entries.sort((a, b) => (hasPrefix(b.name) - hasPrefix(a.name)) || a.name.localeCompare(b.name));

    for (const entry of entries) {
      if (!entry.isDirectory() || entry.name.startsWith('_') || entry.name.startsWith('.')) continue;
      // If a category-prefixed folder (e.g. card-palace) already registered this legacy
      // folder name as an alias or id, silently skip the superseded legacy folder.
      if (games.has(entry.name) || seenAliases.has(entry.name)) continue;
      const sourceDir = join(baseDir, entry.name);
      try {
        // With files that are being edited, a copy keeps the screens of this version as they are now.
        const from = copy && existsSync(join(sourceDir, 'index.js')) ? (await copyGame(sourceDir)).dir : sourceDir;
        const game = await importGame(from, sdk);
        game.originDir = sourceDir;
        const { id, aliases } = game;
        if (games.has(id) || seenAliases.has(id)) {
          console.error(`[games] skipping ${entry.name}: duplicate id "${id}"`);
          continue;
        }
        game.build = await buildOf(from);
        games.set(game.id, game);
        for (const alias of aliases) {
          if (!games.has(alias) && !seenAliases.has(alias)) {
            seenAliases.set(alias, game.id);
          }
        }
      } catch (err) {
        console.error(`[games] skipping ${entry.name}:`, err.message);
      }
    }
  }
  return games;
}

const GAMES = new Map();
const ALIAS_TO_ID = new Map();
const BUILTIN_IDS = new Set();
// id -> the copy that came with the server. It stays the fallback when a released version runs.
const BUNDLED = new Map();
let startProblems = [];
let catalogVersion = 0;
const catalogListeners = new Set();

function catalogChanged() {
  catalogVersion += 1;
  for (const listener of catalogListeners) {
    try { listener(); } catch (err) { console.error('[games] after a catalog change:', err); }
  }
}

/** listener() runs when a game was added, removed, replaced, shown or hidden. Returns its own remover. */
export function onCatalogChanged(listener) {
  catalogListeners.add(listener);
  return () => catalogListeners.delete(listener);
}

function rebuildAliasMap() {
  ALIAS_TO_ID.clear();
  for (const game of GAMES.values()) {
    if (Array.isArray(game.aliases)) {
      for (const alias of game.aliases) {
        if (alias && !GAMES.has(alias) && !ALIAS_TO_ID.has(alias)) {
          ALIAS_TO_ID.set(alias, game.id);
        }
      }
    }
  }
}

export async function reloadGames(dir = resolveGamesDirs(), { packagesDir = resolvePackagesDir() } = {}) {
  // Read everything first: the catalog is then replaced in one go, never half empty.
  const bundled = await loadGames(dir);
  // In live development the files being edited are what runs, not a release.
  const installed = LIVE_GAMES ? { games: [], problems: [] } : await loadInstalled(bundled, packagesDir);
  const custom = await loadCustomGames();
  GAMES.clear();
  BUILTIN_IDS.clear();
  BUNDLED.clear();
  startProblems = installed.problems;
  // Installed last: rememberVersion makes the last one of a game the live one.
  for (const game of [...bundled.values(), ...installed.games]) {
    BUILTIN_IDS.add(game.id);
    rememberVersion({ ...game, originDir: game.originDir || game.sourceDir });
  }
  for (const id of bundled.keys()) BUNDLED.set(id, VERSIONS.get(id).get(bundled.get(id).build));
  rebuildAliasMap();

  for (const spec of custom) {
    if (spec.enabled && !BUILTIN_IDS.has(spec.id) && !ALIAS_TO_ID.has(spec.id)) {
      GAMES.set(spec.id, { ...buildCustomGameDefinition(spec), isCustom: true });
    }
  }
  catalogChanged();
  return GAMES;
}

// --- One game at a time ---

// id -> build -> game: every version this process has loaded. Their code stays in memory until
// a restart (Node never forgets a module), so going back to one costs nothing.
const VERSIONS = new Map();
const swapGuards = new Set();
const swapListeners = new Set();
let swapQueue = Promise.resolve();

function rememberVersion(game) {
  game.stats = usableStats(game);
  if (!VERSIONS.has(game.id)) VERSIONS.set(game.id, new Map());
  VERSIONS.get(game.id).set(game.build, game);
  GAMES.set(game.id, game);
}

/** One loaded version of a game, also after it was replaced: a room may still be playing it. */
export function getGameBuild(id, build) {
  return VERSIONS.get(resolveGameId(id))?.get(build);
}

/** Version and files in one name, "1.2.0-3f9ab0c1d2": the same name is always the same game. */
export function releaseOf(game) {
  return game?.build ? `${game.version}-${game.build}` : null;
}

/** Whether an address part looks like a releaseOf name. It comes from anybody, so: short, and no pattern that can run slow. */
export function isRelease(text) {
  return text.length <= 100 && /^-[0-9a-f]{10}$/.test(text.slice(-11)) && parseVersion(text.slice(0, -11)) !== null;
}

/** The address of a game's client files. */
export function gameBase(game) {
  const release = releaseOf(game);
  return `/games/${game.id}/${release ? release + '/' : ''}`;
}

/** The game behind an address from gameBase, also when a newer one is live; undefined when it is not loaded. */
export function getGameRelease(id, release) {
  const game = getGameBuild(id, String(release).slice(-10));
  return game && releaseOf(game) === release ? game : undefined;
}

/** The games whose screens this one draws with, in loading order: those it borrows from (`screensFrom`), then itself. */
export function screensOf(game) {
  return [...(game.screensFrom || []).map(getGame), game].filter(g => g?.build);
}

// Who still plays an old version. Its files stay on disk as long as somebody does.
const versionUsers = new Set();
const KEEP_OLD_COPIES = 3;

/** user() lists the games in use, so their files are kept. Returns its own remover. */
export function addVersionUser(user) {
  versionUsers.add(user);
  return () => versionUsers.delete(user);
}

async function dropOldCopies(id) {
  const used = new Set([...versionUsers].flatMap(user => [...user()]));
  const old = [...VERSIONS.get(id).values()].filter(g => g !== GAMES.get(id) && g !== BUNDLED.get(id) && g.sourceDir !== g.originDir && !used.has(g));
  for (const game of old.slice(0, -KEEP_OLD_COPIES)) {
    VERSIONS.get(id).delete(game.build);
    await removeCopy(game.sourceDir);
  }
}

/** The copy of a game that came with the server, whichever version runs now. */
export function getBundledGame(id) {
  return BUNDLED.get(id);
}

/** Installed versions that were passed over at startup: [{ id, version, error }]. */
export function getStartProblems() {
  return startProblems;
}

/** Every version of a game in memory. */
export function loadedVersions(id) {
  return [...(VERSIONS.get(resolveGameId(id))?.values() || [])];
}

/** How many versions of a game are in memory. */
export function loadedVersionCount(id) {
  return VERSIONS.get(resolveGameId(id))?.size || 0;
}

/** guard(next, current) returns why a swap may not happen now, or null. Returns its own remover. */
export function addSwapGuard(guard) {
  swapGuards.add(guard);
  return () => swapGuards.delete(guard);
}

/** listener(next, previous) runs after a swap; previous is null for a new game. Returns its own remover. */
export function onGameSwapped(listener) {
  swapListeners.add(listener);
  return () => swapListeners.delete(listener);
}

function swapProblem(next, current) {
  const taken = [next.id, ...next.aliases].find(name => {
    const owner = resolveGameId(name);
    return owner && owner !== current?.id;
  });
  if (taken) return `"${taken}" already belongs to another game`;
  if (!current) return null;
  if (!BUILTIN_IDS.has(current.id)) return `"${current.id}" already belongs to a custom game`;
  // Saved links, pot rooms and the settings in /admin may use the old names.
  const dropped = current.aliases.find(alias => !next.aliases.includes(alias));
  if (dropped) return `the alias "${dropped}" is gone; keep it, because links and settings may use it`;
  return null;
}

async function swapNow(sourceDir, { sdk = platformSdk } = {}) {
  const origin = resolve(sourceDir);
  const { dir, build } = await copyGame(origin);
  let used = false;
  try {
    const info = readGameInfo(dir);
    const known = VERSIONS.get(info.id)?.get(build);
    let next = known;
    if (!next) {
      await checkLoads(dir);
      next = { ...await importGame(dir, sdk), build, originDir: origin };
    }
    const current = GAMES.get(next.id) || null;
    if (current?.build === build) return { ok: true, changed: false, game: current };
    const problem = swapProblem(next, current);
    if (problem) throw new Error(problem);
    for (const guard of current ? swapGuards : []) {
      const reason = guard(next, current);
      // Nothing wrong with the version itself: it may be tried again later.
      if (reason) return { ok: false, busy: true, error: reason };
    }

    // No await from here on: nobody sees the catalog without this game.
    used = !known;
    rememberVersion(next);
    BUILTIN_IDS.add(next.id);
    rebuildAliasMap();
    catalogChanged();
    for (const listener of swapListeners) {
      try { listener(next, current); } catch (err) { console.error('[games] after a swap:', err); }
    }
    await dropOldCopies(next.id).catch(err => console.error('[games] could not delete old copies:', err.message));
    console.log(`[games] ${next.id} ${current ? `${current.version} (${current.build}) -> ` : ''}${next.version} (${build})`);
    return { ok: true, changed: true, game: next, previous: current };
  } finally {
    if (!used) await removeCopy(dir).catch(() => {});
  }
}

/**
 * Put the game in this folder live, in place of the version that runs now (or as a new game),
 * without touching any other. New games start on it; running ones keep theirs. When anything is
 * wrong with it the old version stays: { ok: false, error }, with busy: true when only a guard said
 * no. One swap at a time.
 */
export function swapGame(sourceDir, options) {
  const run = swapQueue.then(() => swapNow(sourceDir, options)).catch(err => ({ ok: false, error: err.message }));
  swapQueue = run;
  return run;
}

await reloadGames();

export function getCatalogVersion() {
  return catalogVersion;
}

export function bumpCatalogVersion() {
  catalogChanged();
  return catalogVersion;
}

/** Resolve a canonical game ID or legacy alias to the canonical game ID (or null). */
export function resolveGameId(id) {
  const key = String(id || '').trim();
  if (!key) return null;
  if (GAMES.has(key)) return key;
  return ALIAS_TO_ID.get(key) || null;
}

export function isBuiltInGame(id) {
  const resolved = resolveGameId(id);
  return resolved ? BUILTIN_IDS.has(resolved) : false;
}

export function registerDynamicGame(game) {
  if (!game || !game.id || BUILTIN_IDS.has(game.id) || ALIAS_TO_ID.has(game.id)) return false;
  GAMES.set(game.id, { ...game, stats: usableStats(game), isCustom: true });
  catalogChanged();
  return true;
}

export function unregisterDynamicGame(id) {
  if (BUILTIN_IDS.has(id)) return false;
  const deleted = GAMES.delete(id);
  if (deleted) catalogChanged();
  return deleted;
}

export function getGame(id) {
  const resolved = resolveGameId(id);
  return resolved ? GAMES.get(resolved) : undefined;
}

/** All loaded games, in catalog order. */
export function listGames() {
  return [...GAMES.values()].sort((a, b) => (a.order ?? 999) - (b.order ?? 999) || a.id.localeCompare(b.id));
}

/** Games eligible for Swish pot rooms (`potEligible: true`), falling back to quiz/music-quiz. */
export function potGameIds(games = listGames()) {
  const eligible = games.filter(g => g.potEligible).map(g => g.id);
  return eligible.length > 0 ? eligible : ['quiz', 'music-quiz'];
}

/** The games people can pick, in the shape the phone and TV use. */
export function publicGames(games = listGames()) {
  return games.filter(g => isGameVisibleInLobby(g)).map(g => ({
    type: g.id,
    label: g.label,
    ...(g.title ? { title: g.title } : {}),
    ...(g.category ? { category: g.category } : {}),
    ...(g.folder ? { folder: g.folder } : {}),
    ...(g.aliases?.length ? { aliases: g.aliases } : {}),
    ...(g.roundUnit ? { roundUnit: g.roundUnit } : {}),
    ...(g.theme ? { theme: g.theme } : {}),
    ...(g.music ? { music: true } : {}),
    ...(g.potEligible ? { potEligible: true } : {}),
    ...(g.categoryVote ? { categoryVote: true } : {}),
    icon: g.icon,
    min: g.min,
    max: g.max,
    hasUi: g.hasUi !== undefined ? Boolean(g.hasUi) : (!isGameDefaultHidden(g) || Boolean(g.hasClientFiles) || getVisibilityOverride(g) === true),
    blurb: g.blurb,
    ...(g.tagline ? { tagline: g.tagline } : {}),
    ...(g.taglineSv ? { taglineSv: g.taglineSv } : {}),
    ...(g.about ? { about: g.about } : {}),
    ...(g.aboutSv ? { aboutSv: g.aboutSv } : {}),
    // The release in the address: a TV or phone that kept an older picture asks for the new one.
    ...(g.hasLobbyTile ? { tile: `${gameBase(g)}tile.svg` } : {}),
    ...(g.soloBlurb ? { soloBlurb: g.soloBlurb } : {}),
    ...(g.ai ? { aiMax: g.ai.max } : {}),
    ...(g.robots ? { robots: true } : {}),   // the TV fills the empty places itself; nothing to choose in the lobby
  }));
}

/** Intro stories by game id (plus aliases), for the TV's story overlay. */
export function gameStories() {
  const out = {};
  for (const g of listGames()) {
    if (!g.story) continue;
    out[g.id] = g.story;
    for (const alias of g.aliases || []) out[alias] = g.story;
  }
  return out;
}
