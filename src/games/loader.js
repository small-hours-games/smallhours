// Small Hours - Loading one game's code
// Node keeps every module it has imported, by path. So a new version of a game is copied to a
// folder of its own and imported from there: old and new then run side by side, and a room can
// finish on the version it started with. The copy holds the screens too, and its own _sdk.

import { createHash } from 'node:crypto';
import { existsSync, rmSync } from 'node:fs';
import { cp, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Worker } from 'node:worker_threads';
import { BUILD_INFO } from '../version.js';
import { gameInfoProblem, inferCategoryFromFolder, manifestProblem, readGameInfo } from './manifest.js';

const LOAD_CHECK_MS = 10_000;

export const isGameFile = name => !name.startsWith('.') && name !== 'node_modules' && !name.endsWith('.test.js');

/** Every file of a game that belongs to it at run time, as sorted paths: tests are left out. */
export async function gameFiles(dir) {
  const files = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (!isGameFile(entry.name)) continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...await gameFiles(path));
    else files.push(path);
  }
  return files.sort();
}

/** A short name for exactly these files: the game's folder and the _sdk beside it, tests left out. */
export async function buildOf(sourceDir) {
  const hash = createHash('sha256');
  const sdkDir = join(dirname(sourceDir), '_sdk');
  for (const dir of existsSync(sdkDir) ? [sourceDir, sdkDir] : [sourceDir]) {
    for (const file of await gameFiles(dir)) {
      const data = await readFile(file);
      hash.update(`${basename(dir)}/${relative(dir, file)}\0${data.length}\0`).update(data);
    }
  }
  return hash.digest('hex').slice(0, 10);
}

/** Import a game from its folder and check it. Throws with the reason when it cannot be used. */
export async function importGame(sourceDir, sdk) {
  const folder = basename(sourceDir);
  const info = readGameInfo(sourceDir);
  const misfit = gameInfoProblem(info, { sdk: sdk.version, platform: BUILD_INFO.version });
  if (misfit) throw new Error(misfit);
  const { default: exported } = await import(pathToFileURL(join(sourceDir, 'index.js')).href);
  const raw = typeof exported === 'function' ? await exported(sdk) : exported;
  const problem = manifestProblem(raw, folder)
    || (info.id !== undefined && info.id !== raw.id ? `game.json says id "${info.id}", index.js says "${raw.id}"` : null);
  if (problem) throw new Error(problem);
  return {
    ...raw,
    version: info.version,
    aliases: Array.isArray(raw.aliases)
      ? [...new Set(raw.aliases.map(a => String(a || '').trim()).filter(a => a && a !== raw.id))]
      : [],
    category: raw.category || inferCategoryFromFolder(folder),
    folder,
    sourceDir,
    hasClientFiles: existsSync(join(sourceDir, 'client', 'tv.js')) || existsSync(join(sourceDir, 'client', 'phone.js')),
    hasLobbyTile: existsSync(join(sourceDir, 'client', 'tile.svg')),
  };
}

let storeDir = null;

async function store() {
  if (storeDir) return storeDir;
  storeDir = await mkdtemp(join(tmpdir(), 'small-hours-games-'));
  process.once('exit', () => rmSync(storeDir, { recursive: true, force: true }));
  return storeDir;
}

/** Where copies go. For tests: the test runner cannot import from outside the project. */
export function setGameStore(dir) {
  storeDir = dir;
}

/**
 * Copy a game as it is now to a new folder: { dir, build }. Always a new one, because Node also
 * remembers a failed import and would fail again at the same path after the file is repaired.
 */
export async function copyGame(sourceDir) {
  const root = await mkdtemp(join(await store(), basename(sourceDir) + '-'));
  const dir = join(root, basename(sourceDir));
  const options = { recursive: true, dereference: true, filter: src => src === sourceDir || isGameFile(basename(src)) };
  await cp(sourceDir, dir, options);
  const sdkDir = join(dirname(sourceDir), '_sdk');
  if (existsSync(sdkDir)) await cp(sdkDir, join(root, '_sdk'), { recursive: true, dereference: true });
  await writeFile(join(root, 'package.json'), '{ "type": "module" }\n');
  return { dir, build: await buildOf(dir) };
}

/** Delete a copy made by copyGame. */
export async function removeCopy(dir) {
  if (storeDir && dirname(dirname(dir)) === storeDir) await rm(dirname(dir), { recursive: true, force: true });
}

/**
 * Load a game in a worker first: a syntax error, a throw or an endless loop at load then stops
 * the worker and not the server with everybody's rooms in it.
 */
export function checkLoads(sourceDir, { timeoutMs = LOAD_CHECK_MS } = {}) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./load-check.js', import.meta.url), { workerData: { sourceDir }, execArgv: [] });
    let settled = false;
    const finish = (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      worker.terminate().finally(() => (err ? reject(err) : resolve()));
    };
    const timer = setTimeout(() => finish(new Error(`did not load within ${timeoutMs / 1000} seconds`)), timeoutMs);
    worker.on('message', ({ error }) => finish(error ? new Error(error) : null));
    worker.on('error', err => finish(err instanceof Error ? err : new Error(String(err))));
    worker.on('exit', () => finish(new Error('stopped before it had loaded')));
  });
}
