// Small Hours - Released game versions: install, pin and roll back without a restart
// A game is released on its own (.github/workflows/games.yml) as one file in a GitHub release of
// this repo. The channel's index (main.json or dev.json) lists the versions with their checksums.
// Callers name only a game and a version; where to download from is decided here. What runs after
// a restart is decided in installed.js.
// Known limit: the checksum comes from the same place as the package. There is no signature yet.

import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { join, sep } from 'node:path';
import { updateChannel } from '../admin/server-update.js';
import { BUILD_INFO } from '../version.js';
import { isGameName, readState, runOrder, STATE_FILE, versionDir } from './installed.js';
import { compareVersions, gameInfoProblem, parseVersion } from './manifest.js';
import { MAX_PACKED, openPackage, packageName, packGame, releaseTag, sha256, writePackage } from './package-file.js';
import { resolvePackagesDir } from './paths.js';
import { getBundledGame, getGame, getStartProblems, listGames, loadedVersions, swapGame } from './registry.js';
import { platformSdk } from './sdk.js';

const RELEASES = 'https://github.com/small-hours-games/smallhours/releases/download';
const INDEX_TAG = 'games-index';
const MAX_INDEX = 4 * 1024 * 1024;
const CHECK_MS = 5 * 60 * 1000;
const KEEP_OLD = 2;
const HERE = { sdk: platformSdk.version, platform: BUILD_INFO.version };

/** Whether new versions install by themselves: on the dev channel, unless GAMES_AUTO_INSTALL says 0 or 1. */
export function autoInstall(env = process.env) {
  const set = String(env.GAMES_AUTO_INSTALL || '').trim();
  return set ? /^(1|true|yes)$/i.test(set) : updateChannel(env) === 'dev';
}

export function createGamePackages({
  dir = resolvePackagesDir(),
  channel = updateChannel(),
  auto = autoInstall(),
  fetchImpl = (...a) => fetch(...a),
  releases = RELEASES,
  swap = swapGame,
  now = () => Date.now(),
} = {}) {
  let cache = null;

  // --- GitHub ---

  async function download(path, max, timeoutMs) {
    const res = await fetchImpl(`${releases}/${path}`, { headers: { 'User-Agent': 'smallhours-server' }, signal: AbortSignal.timeout(timeoutMs) });
    if (res.status === 404) throw new Error('not found on GitHub');
    if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
    const parts = [];
    let size = 0;
    for await (const part of res.body) {
      size += part.length;
      if (size > max) throw new Error('the download is too big');
      parts.push(part);
    }
    return Buffer.concat(parts);
  }

  /** What is released for this channel: { games: { id: { versions } }, at, error }. Keeps the last good answer. */
  async function releasedGames({ refresh = false } = {}) {
    if (!refresh && cache && now() - cache.at < CHECK_MS) return cache;
    try {
      const index = JSON.parse((await download(`${INDEX_TAG}/${channel}.json`, MAX_INDEX, 10_000)).toString('utf8'));
      if (index?.format !== 1 || !index.games || typeof index.games !== 'object') throw new Error('the list of games has an unknown format');
      cache = { games: index.games, at: now(), error: null };
    } catch (err) {
      const error = err.name === 'TimeoutError' ? 'GitHub did not answer in time' : err.message;
      cache = { games: cache?.games || {}, at: now(), error };
    }
    return cache;
  }

  /** The released versions of one game, newest first; `misfit` says why one cannot run here. */
  function versionsOf(released, id) {
    const versions = isGameName(id) && Object.hasOwn(released.games, id) ? released.games[id]?.versions : null;
    return Object.entries(versions || {})
      .filter(([version, v]) => parseVersion(version) && isGameName(v?.folder) && /^[0-9a-f]{64}$/.test(v.sha256))
      .map(([version, v]) => ({ ...v, version, misfit: gameInfoProblem({ version, sdk: v.sdk, platform: v.platform }, HERE) }))
      .sort((a, b) => compareVersions(b.version, a.version));
  }

  // --- The files in data/games ---

  // One change at a time, each on what the one before it wrote.
  let queue = Promise.resolve();
  function oneAtATime(work) {
    const run = queue.then(async () => work(await readState(dir)));
    queue = run.catch(() => {});
    return run;
  }

  async function save(state) {
    await mkdir(dir, { recursive: true });
    const tmp = join(dir, `${STATE_FILE}.${process.pid}.tmp`);
    await writeFile(tmp, JSON.stringify(state, null, 2) + '\n');
    await rename(tmp, join(dir, STATE_FILE));
  }

  function entryOf(state, id) {
    const entry = Object.hasOwn(state.games, id) ? state.games[id] : (state.games[id] = {});
    entry.versions ||= {};
    entry.failed ||= {};
    return entry;
  }

  const isInstalled = (entry, id, version) => Object.hasOwn(entry.versions, version)
    && existsSync(join(versionDir(dir, id, version, entry.versions[version].folder), 'index.js'));

  /** Unpack to a folder nobody reads, then give it its name: half a game never has that name. */
  async function store(state, id, version, data) {
    const pack = openPackage(data, { id, version });
    await mkdir(join(dir, id), { recursive: true });
    for (const name of await readdir(dir)) if (name.startsWith('.new-')) await rm(join(dir, name), { recursive: true, force: true });
    const fresh = await mkdtemp(join(dir, '.new-'));
    try {
      await writePackage(pack, fresh);
      await rm(join(dir, id, version), { recursive: true, force: true });
      await rename(fresh, join(dir, id, version));
    } finally {
      await rm(fresh, { recursive: true, force: true });
    }
    entryOf(state, id).versions[version] = { folder: pack.folder, installedAt: new Date(now()).toISOString() };
    await save(state);
  }

  // A version loaded at startup is served from here, not from a copy.
  const inUse = (id, version) => loadedVersions(id).some(g => g.sourceDir.startsWith(join(dir, id, version) + sep));

  async function forget(entry, id, version) {
    if (inUse(id, version)) return;
    await rm(join(dir, id, version), { recursive: true, force: true });
    delete entry.versions[version];
  }

  /** Keep what runs, what is pinned, and the two versions used last before it. */
  async function prune(entry, id) {
    const active = getGame(id)?.version;
    const old = Object.keys(entry.versions).filter(v => v !== active && v !== entry.pinned);
    const used = v => entry.versions[v].activatedAt || entry.versions[v].installedAt || '';
    old.sort((a, b) => used(b).localeCompare(used(a)) || compareVersions(b, a));
    for (const version of old.slice(KEEP_OLD)) await forget(entry, id, version);
    for (const version of Object.keys(entry.failed)) if (compareVersions(version, active) < 0) delete entry.failed[version];
  }

  // --- Switching ---

  /** Make one version live. "activating" is on disk meanwhile: a version that stops the server is skipped at the next start. */
  async function activate(state, id, { version, bundled }, { pinned = false } = {}) {
    const entry = entryOf(state, id);
    const record = bundled ? null : entry.versions[version];
    const stoppedBefore = record?.activating;
    if (record) {
      record.activating = true;
      await save(state);
    }
    const result = await swap(bundled ? getBundledGame(id).sourceDir : versionDir(dir, id, version, record.folder));
    if (record && !(result.busy && stoppedBefore)) delete record.activating;
    if (result.ok) {
      if (record) record.activatedAt = new Date(now()).toISOString();
      entry.pinned = pinned ? version : undefined;
      delete entry.failed[version];
      await prune(entry, id);
    } else if (!result.busy) {
      entry.failed[version] = { error: result.error, at: new Date(now()).toISOString(), server: BUILD_INFO.version };
    }
    await save(state);
    return result;
  }

  const answer = (id, version, result) => (result.ok
    ? { ok: true, id, version, changed: result.changed }
    : { ok: false, id, version, error: result.error, ...(result.busy ? { busy: true } : {}) });

  async function installNow(state, id, version) {
    const entry = entryOf(state, id);
    const bundled = getBundledGame(id)?.version === version;
    const had = bundled || isInstalled(entry, id, version);
    if (!had) {
      let found = versionsOf(await releasedGames(), id).find(v => v.version === version);
      if (!found) found = versionsOf(await releasedGames({ refresh: true }), id).find(v => v.version === version);
      if (!found) throw new Error(cache.error ? `Cannot read the list of games: ${cache.error}` : `${id} ${version} is not released`);
      if (found.misfit) throw new Error(`${id} ${version} ${found.misfit}`);
      const data = await download(`${releaseTag(id, version)}/${packageName(id, version)}`, MAX_PACKED, 60_000);
      if (sha256(data) !== found.sha256) throw new Error('the download does not match its checksum');
      await store(state, id, version, data);
    }
    // An older version only stays after a restart when it is pinned.
    const newest = runOrder({ ...entry, pinned: undefined }, getBundledGame(id)?.version)[0];
    const pinned = Boolean(newest) && compareVersions(newest.version, version) > 0;
    const result = await activate(state, id, { version, bundled }, { pinned });
    // Refused only for now: keep it, it takes over at the next check or restart.
    if (!result.ok && !result.busy && !had) {
      await forget(entry, id, version);
      await save(state);
    }
    return answer(id, version, result);
  }

  function checked(id, version) {
    if (!isGameName(id)) throw new Error('Unknown game');
    if (!parseVersion(version)) throw new Error('Not a version');
  }

  /** Download (when needed) and switch to a released version. Takes away a pin, unless the version is an older one. */
  async function install(id, version) {
    checked(id, version);
    return oneAtATime(state => installNow(state, id, version));
  }

  /** Switch to an installed version or the server's own copy, and stay on it. */
  async function pin(id, version) {
    checked(id, version);
    return oneAtATime(async state => {
      const entry = entryOf(state, id);
      const own = getBundledGame(id);
      const bundled = own?.version === version;
      if (!isInstalled(entry, id, version)) {
        if (!bundled) throw new Error(`${id} ${version} is not installed`);
        // The next server update brings another copy, so the pinned one is kept with the rest.
        await store(state, id, version, (await packGame(own.sourceDir)).data);
      }
      return answer(id, version, await activate(state, id, { version, bundled }, { pinned: true }));
    });
  }

  /** Back to the newest version that works here. */
  async function unpin(id) {
    if (!isGameName(id)) throw new Error('Unknown game');
    return oneAtATime(async state => {
      const entry = entryOf(state, id);
      const current = getGame(id);
      let result = { ok: false, error: 'There is no version to go to' };
      for (const choice of runOrder({ ...entry, pinned: undefined }, getBundledGame(id)?.version)) {
        if (choice.version === current?.version) {
          entry.pinned = undefined;
          await save(state);
          return { ok: true, id, version: choice.version, changed: false };
        }
        result = answer(id, choice.version, await activate(state, id, choice));
        if (result.ok || result.busy) break;
      }
      return result;
    });
  }

  // --- For /admin ---

  async function list({ refresh = false } = {}) {
    const released = await releasedGames({ refresh });
    const state = await readState(dir);
    const live = listGames().filter(g => !g.isCustom);
    const ids = new Set([...live.map(g => g.id), ...Object.keys(state.games), ...Object.keys(released.games)].filter(isGameName));
    const games = [...ids].map(id => {
      const game = getGame(id);
      const entry = Object.hasOwn(state.games, id) ? state.games[id] : {};
      const available = versionsOf(released, id);
      const active = game && !game.isCustom && game.id === id ? game.version : null;
      const problems = new Map(getStartProblems().filter(p => p.id === id && entry.versions?.[p.version]).map(p => [p.version, p.error]));
      for (const [version, f] of Object.entries(entry.failed || {})) problems.set(version, f.error);
      problems.delete(active);
      const newer = available.find(v => !v.misfit && !problems.has(v.version) && (!active || compareVersions(v.version, active) > 0));
      return {
        id,
        label: game?.label || id,
        icon: game?.icon || '',
        active,
        pinned: entry.pinned || null,
        bundled: getBundledGame(id)?.version || null,
        installed: Object.keys(entry.versions || {}).sort((a, b) => compareVersions(b, a)),
        available: available.map(({ version, size, misfit }) => ({ version, size, misfit })),
        newer: newer?.version || null,
        problems: [...problems].map(([version, error]) => ({ version, error })),
        inMemory: game ? loadedVersions(id).length : 0,
      };
    });
    return { channel, auto, checkedAt: new Date(released.at).toISOString(), error: released.error, games };
  }

  // --- Automatic installs ---

  /** Install what is new for every game that is not pinned. A version that failed here is not tried again. */
  async function installNew() {
    const released = await releasedGames({ refresh: true });
    const done = [];
    if (released.error) console.warn('[games] cannot read the list of released games:', released.error);
    for (const id of Object.keys(released.games)) {
      try {
        const result = await oneAtATime(async state => {
          const entry = Object.hasOwn(state.games, id) ? state.games[id] : {};
          if (entry.pinned) return null;
          const best = versionsOf(released, id).find(({ version, misfit }) => !misfit
            && !entry.versions?.[version]?.activating && entry.failed?.[version]?.server !== BUILD_INFO.version);
          const active = getGame(id)?.version;
          if (!best || (active && compareVersions(best.version, active) <= 0)) return null;
          return installNow(state, id, best.version);
        });
        if (!result) continue;
        done.push(result);
        if (!result.ok) console.warn(`[games] ${id} ${result.version} was not installed:`, result.error);
      } catch (err) {
        console.warn(`[games] ${id} was not installed:`, err.message);
      }
    }
    return done;
  }

  /** Look for new versions now and every five minutes, where that is wanted. Returns a stop function. */
  function start({ everyMs = CHECK_MS } = {}) {
    if (!auto) return () => {};
    let busy = false;
    const check = async () => {
      if (busy) return;
      busy = true;
      try { await installNew(); } catch (err) { console.warn('[games] looking for new versions failed:', err.message); }
      busy = false;
    };
    check();
    const timer = setInterval(check, everyMs);
    timer.unref();
    return () => clearInterval(timer);
  }

  return { list, install, pin, unpin, installNew, start, channel, auto };
}

// One shared instance: /admin and the automatic installs must not work on the files at the same time.
let shared = null;
export function getGamePackages() {
  if (!shared) shared = createGamePackages();
  return shared;
}
