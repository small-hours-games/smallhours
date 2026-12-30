// Small Hours - Live development (npm run dev)
// Watches the games' folders and puts a saved change live with swapGame: the server, its rooms
// and all other games go on. A poll and not fs.watch, which on Node 22 loses a file after an
// editor has saved it by renaming, and never sees a replaced folder. Reading the times of all
// files takes about 2 ms.

import { readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { resolveGamesDirs } from './paths.js';
import { swapGame } from './registry.js';

const POLL_MS = 300;

async function stamp(dir) {
  let out = '';
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules' || entry.name.endsWith('.test.js')) continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) { out += await stamp(path); continue; }
    const { mtimeMs, size } = await stat(path);
    out += `${path}:${mtimeMs}:${size}\n`;
  }
  return out;
}

/** Folder -> what its files look like now. A change in _sdk counts as a change in every game. */
async function stamps(dirs) {
  const out = new Map();
  for (const dir of dirs) {
    const sdk = await stamp(join(dir, '_sdk')).catch(() => '');
    for (const entry of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
      if (!entry.isDirectory() || /^[_.]/.test(entry.name)) continue;
      const path = join(dir, entry.name);
      // A file that goes away while we look: the next round sees how it ended.
      const files = await stamp(path).catch(() => null);
      if (files?.includes(join(path, 'index.js') + ':')) out.set(path, files + sdk);
    }
  }
  return out;
}

/** Start watching. Returns { stop, ready }: `ready` resolves once the files as they are now are known. */
export function watchGames({ dirs = resolveGamesDirs(), swap = swapGame, pollMs = POLL_MS } = {}) {
  let live = null, last = null, timer = null, stopped = false;

  async function look() {
    const now = await stamps(dirs);
    if (!live) { live = new Map(now); last = now; return; }
    for (const [folder, files] of now) {
      // Two rounds the same: the editor, or a git checkout, has finished writing.
      if (files === live.get(folder) || files !== last.get(folder)) continue;
      live.set(folder, files);
      const result = await swap(folder);
      if (!result.ok) console.error(`[games] ${folder} stays as it was: ${result.error}`);
    }
    last = now;
  }

  async function round() {
    await look().catch(err => console.error('[games] could not look for changes:', err.message));
    if (stopped) return;
    timer = setTimeout(round, pollMs);
    timer.unref?.();
  }

  return { ready: round(), stop() { stopped = true; clearTimeout(timer); } };
}
