// Empty-lobby etiquette (issue #163): when nothing happens in a TV lobby for a while,
// the TV lowers its lobby music, and brings it back on the next join, vote or chat.
// Off by default; toggled in /admin, saved in data/admin/lobby-idle.json.

import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const DEFAULT_IDLE = { enabled: false, minutes: 10 };
const DEFAULT_FILE = fileURLToPath(new URL('../../data/admin/lobby-idle.json', import.meta.url));

export function normalizeIdle(raw) {
  const minutes = Number(raw?.minutes);
  return {
    enabled: raw?.enabled === true,
    minutes: Number.isInteger(minutes) && minutes >= 1 && minutes <= 120 ? minutes : DEFAULT_IDLE.minutes,
  };
}

export function createLobbyIdleStore({ file = DEFAULT_FILE } = {}) {
  let config;
  try {
    config = normalizeIdle(JSON.parse(fs.readFileSync(file, 'utf8')));
  } catch {
    config = { ...DEFAULT_IDLE };
  }
  return {
    get() { return { ...config }; },
    async set(raw) {
      const next = normalizeIdle({ ...config, ...raw });
      await fsp.mkdir(path.dirname(file), { recursive: true });
      const tmp = `${file}.${process.pid}.tmp`;
      await fsp.writeFile(tmp, JSON.stringify(next, null, 2));
      await fsp.rename(tmp, file);
      config = next;
      return { ...config };
    },
  };
}

export const defaultLobbyIdleStore = createLobbyIdleStore();
