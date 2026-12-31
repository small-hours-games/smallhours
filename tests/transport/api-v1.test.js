import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import express from 'express';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createApiKey, listApiKeys, revokeApiKey, verifyApiKey } from '../../src/auth/api-keys.js';
import { createServerUpdater } from '../../src/admin/server-update.js';
import { setupApiV1Routes } from '../../src/transport/api-v1.js';
import { setupAdminRoutes } from '../../src/transport/admin-routes.js';
import { RoomManager } from '../../src/session/manager.js';
import { unregisterDynamicGame, getGame } from '../../src/games/registry.js';

describe('/api/v1 and /admin HTTP integration', () => {
  let tmpDir;
  let keysFile;
  let customDir;
  let server;
  let baseUrl;
  let apiKey;
  let manager;
  let serverUpdater;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sh-api-v1-'));
    keysFile = path.join(tmpDir, 'api-keys.json');
    customDir = path.join(tmpDir, 'custom-games');
    const created = await createApiKey({ name: 'Integration Key' }, keysFile);
    apiKey = created.rawKey;

    manager = new RoomManager();
    const app = express();
    setupAdminRoutes(app);
    serverUpdater = createServerUpdater({
      dir: path.join(tmpDir, 'admin'),
      buildInfo: { version: '1.0.0', commit: 'a'.repeat(40) },
      fetchImpl: async url => (String(url).includes('/actions/')
        ? Response.json({ workflow_runs: [{ head_sha: 'b'.repeat(40), display_title: 'new' }] })
        : Response.json({ version: '1.1.0' })),
    });
    setupApiV1Routes(app, manager, { keysFile, customGamesDir: customDir, serverUpdater });
    await new Promise(resolve => {
      server = app.listen(0, () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });
  });

  afterEach(async () => {
    unregisterDynamicGame('api-eights');
    unregisterDynamicGame('api-quiz-1');
    manager.destroy();
    await new Promise(resolve => server.close(resolve));
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('protects /admin when OIDC is unconfigured and rejects unauthenticated /api/v1 calls', async () => {
    const adminRes = await fetch(`${baseUrl}/admin`);
    expect(adminRes.status).toBe(503);

    const apiRes = await fetch(`${baseUrl}/api/v1/games`);
    expect(apiRes.status).toBe(401);
  });

  it('tells a key holder who they are, without the key', async () => {
    const res = await fetch(`${baseUrl}/api/v1/me`, { headers: { Authorization: `Bearer ${apiKey}` } });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.key).toMatchObject({ name: 'Integration Key', prefix: apiKey.slice(0, 16) });
    expect(body.key.scopes).toContain('games:write');
    expect(JSON.stringify(body)).not.toContain(apiKey);
    expect(JSON.stringify(body)).not.toContain('keyHash');
    expect(typeof body.server.version).toBe('string');
    expect((await fetch(`${baseUrl}/api/v1/me`)).status).toBe(401);
  });

  it('only lets keys with the server:update permission see or request a server update', async () => {
    const res = await fetch(`${baseUrl}/api/v1/server/update`, { headers: { Authorization: `Bearer ${apiKey}` } });
    expect(res.status).toBe(403);
    expect((await res.json()).error).toMatch(/server:update/);
    expect((await fetch(`${baseUrl}/api/v1/server/update`, { method: 'POST', headers: { Authorization: `Bearer ${apiKey}` } })).status).toBe(403);
    await expect(fs.stat(path.join(tmpDir, 'admin', 'update-request.json'))).rejects.toThrow();

    const ops = await createApiKey({ name: 'Ops', scopes: ['server:update', 'bogus:scope'] }, keysFile);
    expect(ops.record.scopes).toEqual(['server:update']);
    const auth = { Authorization: `Bearer ${ops.rawKey}` };
    const st = await (await fetch(`${baseUrl}/api/v1/server/update`, { headers: auth })).json();
    expect(st).toMatchObject({ updateAvailable: true, rooms: 0, running: { version: '1.0.0' }, latest: { version: '1.1.0' } });
    const post = await fetch(`${baseUrl}/api/v1/server/update`, { method: 'POST', headers: auth });
    expect(post.status).toBe(202);
    const pending = JSON.parse(await fs.readFile(path.join(tmpDir, 'admin', 'update-request.json'), 'utf8'));
    expect(pending.by).toMatch(/^API key Ops \(sh_live_/);
  });

  it('keeps a key revoked when it is checked at the same time', async () => {
    const [{ id }] = await listApiKeys(keysFile);
    const check = () => Array.from({ length: 20 }, () => verifyApiKey(apiKey, keysFile));
    await Promise.all([...check(), revokeApiKey(id, keysFile), ...check()]);

    const [key] = await listApiKeys(keysFile);
    expect(key.revokedAt).toBeTruthy();
    expect(await verifyApiKey(apiKey, keysFile)).toBeNull();
  });

  it('keeps every new key when other keys are checked at the same time', async () => {
    const created = [];
    const checks = [];
    for (let i = 0; i < 10; i++) {
      checks.push(verifyApiKey(apiKey, keysFile));
      created.push(createApiKey({ name: `Key ${i}` }, keysFile));
      checks.push(verifyApiKey(apiKey, keysFile));
    }
    const newIds = (await Promise.all(created)).map(k => k.record.id);
    await Promise.all(checks);

    const ids = (await listApiKeys(keysFile)).map(k => k.id);
    expect(ids).toHaveLength(11);
    expect(ids).toEqual(expect.arrayContaining(newIds));
  });

  it('creates custom card and quiz games, deals shared cards, and cleans up', async () => {
    const auth = { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' };

    // 1. Create a card game
    const cardRes = await fetch(`${baseUrl}/api/v1/games`, {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({
        id: 'api-eights',
        kind: 'card-rules',
        label: 'API Eights',
        deal: { hand: 5 },
        rules: { playMatch: 'suitOrRank', wildRanks: [8] },
      }),
    });
    expect(cardRes.status).toBe(201);
    expect(getGame('api-eights')).toBeDefined();

    // 2. Create a custom quiz game
    const quizRes = await fetch(`${baseUrl}/api/v1/games`, {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({
        id: 'api-quiz-1',
        kind: 'quiz',
        label: 'API Trivia',
        questions: [
          { question: '2+2?', correctAnswer: '4', incorrectAnswers: ['3', '5', '6'] },
        ],
      }),
    });
    expect(quizRes.status).toBe(201);
    expect(getGame('api-quiz-1')).toBeDefined();

    // 3. Card primitives
    const deckRes = await fetch(`${baseUrl}/api/v1/cards/deck`, {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({ decks: 1, aceHigh: true }),
    });
    const deckData = await deckRes.json();
    expect(deckData.count).toBe(52);

    const dealRes = await fetch(`${baseUrl}/api/v1/cards/deal`, {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({ cards: deckData.cards, players: ['a', 'b'], count: 5 }),
    });
    const dealData = await dealRes.json();
    expect(dealData.hands.a).toHaveLength(5);
    expect(dealData.rest).toHaveLength(42);

    // 4. Delete custom game
    const delRes = await fetch(`${baseUrl}/api/v1/games/api-eights`, { method: 'DELETE', headers: auth });
    expect(delRes.status).toBe(200);
    expect(getGame('api-eights')).toBeUndefined();
  });
});
