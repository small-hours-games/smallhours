import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createHmac } from 'node:crypto';
import express from 'express';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

// Keep the real URL checks, but record webhook posts instead of sending them.
vi.mock('../../src/cards/webhook-guard.js', async (importOriginal) => ({
  ...(await importOriginal()),
  postJson: vi.fn(async () => null),
}));

import { postJson } from '../../src/cards/webhook-guard.js';
import { dispatchRemoteWebhook } from '../../src/cards/remote-runtime.js';
import { createApiKey } from '../../src/auth/api-keys.js';
import { getCustomGameSpec, loadCustomGames, saveCustomGame } from '../../src/games/custom-store.js';
import { setupApiV1Routes } from '../../src/transport/api-v1.js';

const SECRET = 'remote-test-signing-value';

describe('remote game webhook secret', () => {
  let tmpDir;
  let gamesDir;
  let server;
  let rawKey;

  beforeEach(async () => {
    postJson.mockClear();
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sh-remote-secret-'));
    gamesDir = path.join(tmpDir, 'custom');
    const keysFile = path.join(tmpDir, 'api-keys.json');
    ({ rawKey } = await createApiKey({ name: 'Reader', scopes: ['cards:read'] }, keysFile));
    const saved = await saveCustomGame({
      id: 'remote-secret-test',
      kind: 'card-remote',
      label: 'Remote secret test',
      webhookUrl: 'https://rules.example.com/hook',
      webhookSecret: SECRET,
    }, gamesDir);
    expect(saved.ok).toBe(true);

    const app = express();
    setupApiV1Routes(app, {}, { keysFile, customGamesDir: gamesDir });
    await new Promise(r => { server = app.listen(0, '127.0.0.1', r); });
  });

  afterEach(async () => {
    if (server) await new Promise(r => server.close(r));
    server = null;
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('is never returned when games are read', async () => {
    for (const route of ['/games', '/games/remote-secret-test']) {
      const res = await fetch(`http://127.0.0.1:${server.address().port}/api/v1${route}`, {
        headers: { authorization: `Bearer ${rawKey}` },
      });
      expect(res.status, route).toBe(200);
      const text = await res.text();
      expect(text, route).toContain('remote-secret-test');
      expect(text, route).not.toContain('webhookSecret');
      expect(text, route).not.toContain(SECRET);
    }
  });

  it('still signs webhook requests from the stored game', async () => {
    const payload = { event: 'test' };
    const signature = createHmac('sha256', SECRET).update(JSON.stringify(payload)).digest('hex');
    const [listed] = await loadCustomGames(gamesDir);
    const single = await getCustomGameSpec('remote-secret-test', gamesDir);
    for (const spec of [listed, single]) {
      await dispatchRemoteWebhook(spec, payload);
      expect(postJson.mock.lastCall[2]['X-SmallHours-Signature']).toBe(signature);
    }
    expect(postJson).toHaveBeenCalledTimes(2);
  });
});
