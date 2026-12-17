import { describe, it, expect } from 'vitest';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createLobbyIdleStore, normalizeIdle, DEFAULT_IDLE } from '../../src/music/lobby-idle.js';

describe('lobby idle store', () => {
  it('is off by default and persists a change', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'sh-idle-'));
    const file = path.join(dir, 'admin', 'lobby-idle.json');
    const store = createLobbyIdleStore({ file });
    expect(store.get()).toEqual(DEFAULT_IDLE);
    expect(await store.set({ enabled: true, minutes: 5 })).toEqual({ enabled: true, minutes: 5 });
    expect(createLobbyIdleStore({ file }).get()).toEqual({ enabled: true, minutes: 5 });
    await fs.rm(dir, { recursive: true, force: true });
  });

  it('rejects junk', () => {
    expect(normalizeIdle({ enabled: 'yes', minutes: 0 })).toEqual({ enabled: false, minutes: 10 });
    expect(normalizeIdle({ enabled: true, minutes: 500 })).toEqual({ enabled: true, minutes: 10 });
    expect(normalizeIdle(null)).toEqual(DEFAULT_IDLE);
  });
});
