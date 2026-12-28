import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import express from 'express';
import http from 'http';
import { setupRoutes } from '../../src/transport/http.js';

// Every request comes from its own address (behind a trusted proxy), so the pause between rooms never answers first.
describe('POST /api/rooms when a room cannot be made', () => {
  let server, base, createRoom, n = 0;
  beforeAll(async () => {
    const app = express();
    app.set('trust proxy', true);
    setupRoutes(app, { rooms: new Map(), stats: () => ({ roomCount: 0, playerCount: 0 }), getRoom: () => null, createRoom: () => createRoom() });
    server = http.createServer(app).listen(0, '127.0.0.1');
    await new Promise(r => server.on('listening', r));
    base = `http://127.0.0.1:${server.address().port}`;
  });
  afterAll(() => server.close());
  const post = () => fetch(base + '/api/rooms', { method: 'POST', headers: { 'x-forwarded-for': `10.0.0.${++n}` } });

  it('keeps the inner error in the log', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    createRoom = () => { throw new Error('ENOENT /app/data/secret'); };
    const res = await post();
    expect(res.status).toBe(500);
    expect((await res.json()).error).toBe('Could not create a room. Try again.');
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });

  it('still says that the server is updating', async () => {
    createRoom = () => { throw Object.assign(new Error('The server is updating. Try again in a minute.'), { status: 503 }); };
    const res = await post();
    expect(res.status).toBe(503);
    expect((await res.json()).error).toMatch(/updating/);
  });
});
