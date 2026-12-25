// "Update Server" closes every room and kicks everyone, over real HTTP and WebSockets.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import express from 'express';
import http from 'node:http';
import { WebSocket } from 'ws';
import { setupAdminRoutes } from '../../src/transport/admin-routes.js';
import { setupWebSocket } from '../../src/transport/ws-adapter.js';
import { RoomManager } from '../../src/session/manager.js';
import { setSessionCookie } from '../../src/auth/oidc.js';

describe('Update Server closes all rooms', () => {
  const savedEnv = { ...process.env };
  let server, manager, wss, base, cookie, requests, fail;
  const sockets = [];

  beforeEach(async () => {
    process.env.ADMIN_SESSION_SECRET = 'test-secret-test-secret-test-secret';
    requests = [];
    fail = false;
    manager = new RoomManager();
    const app = express();
    const serverUpdater = {
      request: async req => { if (fail) throw new Error('disk full'); requests.push(req); return req; },
      gaveUp: async () => false,
    };
    setupAdminRoutes(app, manager, { serverUpdater });
    server = http.createServer(app);
    ({ wss } = setupWebSocket(server, manager));
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    base = `127.0.0.1:${server.address().port}`;
    const set = [];
    setSessionCookie({ headers: {} }, { append: (_k, v) => set.push(v), setHeader: (_k, v) => set.push(v) }, { sub: 'ada', email: 'ada@example.com' });
    cookie = String(set.flat()[0]).split(';')[0];
  });

  afterEach(async () => {
    for (const ws of sockets.splice(0)) ws.terminate();
    manager.destroy();
    wss.close();
    await new Promise(resolve => server.close(resolve));
    process.env = { ...savedEnv };
  });

  /** A screen or phone; `closed` resolves with the close code and what it was told. */
  async function connect(role, code, username) {
    const ws = new WebSocket(`ws://${base}/ws/${role}/${code}`);
    sockets.push(ws);
    const got = [];
    const closed = new Promise(resolve => ws.on('close', c => resolve({ code: c, got })));
    await new Promise((resolve, reject) => {
      ws.on('error', reject);
      ws.on('message', d => {
        const msg = JSON.parse(d);
        got.push(msg);
        if (msg.type === (username ? 'JOIN_OK' : 'DISPLAY_OK')) resolve();
      });
      if (username) ws.on('open', () => ws.send(JSON.stringify({ type: 'JOIN_LOBBY', username })));
    });
    return { closed };
  }

  const update = (headers = { cookie }) => fetch(`http://${base}/admin/api/update`, { method: 'POST', headers });

  it('kicks the players and TVs of every room, and refuses new rooms until the restart', async () => {
    const a = manager.createRoom();
    const b = manager.createRoom();
    const all = await Promise.all([
      connect('host', a.code), connect('player', a.code, 'Ada'),
      connect('host', b.code), connect('player', b.code, 'Bo'), connect('player', b.code, 'Cy'),
    ]);

    const res = await update();
    expect(res.status).toBe(202);
    expect(await res.json()).toMatchObject({ ok: true, closed: { rooms: 2, players: 3 } });
    expect(requests).toEqual([{ by: 'ada@example.com' }]);

    for (const { code, got } of await Promise.all(all.map(c => c.closed))) {
      expect(code).toBe(4004);   // the pages leave the room on this code instead of reconnecting
      expect(got.at(-1)).toMatchObject({ type: 'ERROR', roomClosed: true, message: 'The server is updating' });
    }
    expect(manager.stats()).toEqual({ roomCount: 0, playerCount: 0, gameCount: 0 });
    expect(() => manager.createRoom()).toThrow(/updating/);
  });

  it('closes nothing when the request could not be written, or without an admin session', async () => {
    manager.createRoom();
    fail = true;
    expect((await update()).status).toBe(500);
    expect((await update({})).status).toBe(401);
    expect(manager.rooms.size).toBe(1);
    expect(() => manager.createRoom()).not.toThrow();
  });
});
