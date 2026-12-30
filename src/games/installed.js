// Small Hours - Which version of a game runs after a start
// Released versions live in data/games/<id>/<version>/<folder>/ with their _sdk beside it.
// state.json says what the admin wants: { games: { <id>: { pinned, versions: { <version>:
// { folder, installedAt, activatedAt, activating } }, failed: { <version>: { error, server } } } } }.
// Only packages.js writes it. The registry reads it here, before there is a server.

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { BUILD_INFO } from '../version.js';
import { buildOf, checkLoads, importGame } from './loader.js';
import { compareVersions, parseVersion } from './manifest.js';
import { platformSdk } from './sdk.js';

export const STATE_FILE = 'state.json';
export const STOPPED = 'the server stopped while it was switching to this version';

/** Safe as a folder name and as an object key: "card-palace", "quiz". */
export const isGameName = name => typeof name === 'string' && name.length <= 64 && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(name);

/** state.json, or an empty one. Throws when it cannot be read, so that nobody overwrites the pins in it. */
export async function readState(dir) {
  let text;
  try {
    text = await readFile(join(dir, STATE_FILE), 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') return { games: {} };
    throw err;
  }
  const state = JSON.parse(text);
  if (!state?.games || typeof state.games !== 'object') throw new Error(`${STATE_FILE} has no games`);
  return state;
}

export const versionDir = (dir, id, version, folder) => join(dir, id, version, folder);

/**
 * The versions of one game that can run, best first: [{ version, folder, bundled }]. That is the
 * pin, then what is older than it, then the rest; without a pin the newest first.
 */
export function runOrder(entry = {}, bundledVersion = null) {
  const list = Object.entries(entry.versions || {})
    .filter(([version, v]) => parseVersion(version) && isGameName(v?.folder) && !v.activating
      && (version === entry.pinned || entry.failed?.[version]?.server !== BUILD_INFO.version))
    .map(([version, v]) => ({ version, folder: v.folder, bundled: false }));
  if (bundledVersion) list.push({ version: bundledVersion, bundled: true });
  const { pinned } = entry;
  // A pin means exactly that copy; otherwise the server's own copy wins a tie.
  const rank = c => (!pinned ? 0 : c.version === pinned ? (c.bundled ? 1 : 0) : compareVersions(c.version, pinned) < 0 ? 2 : 3);
  return list.sort((a, b) => rank(a) - rank(b) || compareVersions(b.version, a.version) || b.bundled - a.bundled);
}

function nameTaken(game, games) {
  const names = [game.id, ...game.aliases];
  const other = [...games.values()].find(g => g.id !== game.id && [g.id, ...g.aliases].some(n => names.includes(n)));
  return other ? `it uses a name that belongs to "${other.id}"` : null;
}

/** The installed versions to run in place of `bundled` (id -> game): { games, problems }. */
export async function loadInstalled(bundled, dir, sdk = platformSdk) {
  const problems = [];
  const live = new Map(bundled);
  let state;
  try {
    state = await readState(dir);
  } catch (err) {
    console.error(`[games] cannot read ${join(dir, STATE_FILE)}, using the server's own games:`, err.message);
    return { games: [], problems };
  }
  const games = [];
  for (const [id, entry] of Object.entries(state.games)) {
    if (!isGameName(id)) continue;
    for (const [version, v] of Object.entries(entry.versions || {})) {
      if (v?.activating) problems.push({ id, version, error: STOPPED });
    }
    for (const choice of runOrder(entry, bundled.get(id)?.version)) {
      if (choice.bundled) break;
      try {
        const source = versionDir(dir, id, choice.version, choice.folder);
        // In a worker first: a game that hangs must not keep the server from starting.
        await checkLoads(source);
        const game = await importGame(source, sdk);
        const problem = game.id !== id || game.version !== choice.version ? 'the files are of another game or version' : nameTaken(game, live);
        if (problem) throw new Error(problem);
        game.build = await buildOf(source);
        live.set(id, game);
        games.push(game);
        break;
      } catch (err) {
        console.error(`[games] ${id} ${choice.version} did not start:`, err.message);
        problems.push({ id, version: choice.version, error: err.message });
      }
    }
  }
  return { games, problems };
}
