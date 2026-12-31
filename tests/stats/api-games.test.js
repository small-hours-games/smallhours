// Games run over the developer API are recorded too, except in the sandbox, which has no room.
import { it, expect, beforeEach, afterEach } from 'vitest';
import express from 'express';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { once } from 'node:events';
import { createApiKey } from '../../src/auth/api-keys.js';
import { setupApiV1Routes } from '../../src/transport/api-v1.js';
import { RoomManager } from '../../src/session/manager.js';
import { recordTo } from '../../src/stats/recorder.js';

let dir, server, manager, key, records;
const post = async (address, body) => {
  const res = await fetch(`http://127.0.0.1:${server.address().port}/api/v1${address}`, { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  expect(res.status).toBe(200);
  return res.json();
};

beforeEach(async () => {
  records = [];
  recordTo(r => records.push(r));
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'stats-api-'));
  const keysFile = path.join(dir, 'keys.json');
  key = (await createApiKey({ name: 'Test', scopes: ['rooms:write', 'games:read'] }, keysFile)).rawKey;
  manager = new RoomManager();
  const app = express();
  setupApiV1Routes(app, manager, { keysFile, customGamesDir: path.join(dir, 'games') });
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
});
afterEach(async () => {
  recordTo(null);
  manager.destroy();
  server.closeAllConnections();
  await new Promise(resolve => server.close(resolve));
  await fs.rm(dir, { recursive: true, force: true });
});

it('a game started and played over the API gives one record', async () => {
  const room = manager.createRoom();
  const a = room.addPlayer('Ann').playerId, b = room.addPlayer('Bo').playerId;
  await post(`/rooms/${room.code}/start`, { gameType: 'pingpong', config: { place: 'beach' } });
  let end = null;
  for (let serial = 1; !end; serial++) ({ endResult: end } = await post(`/rooms/${room.code}/actions`, { action: { type: 'reportPoint', winnerId: b, serial } }));
  expect(end.winner).toBe(b);
  manager.removeRoom(room.code);
  expect(records).toMatchObject([{ end: 'finished', options: { place: 'beach' }, seats: [{ won: false, score: 0 }, { won: true, score: end.scores[b] }] }]);
  expect(JSON.stringify(records)).not.toContain(a);
});

it('the sandbox is not recorded', async () => {
  await post('/sandbox/start', { gameId: 'palace' });
  expect(records).toEqual([]);
});
