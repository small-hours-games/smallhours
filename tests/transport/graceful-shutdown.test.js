// SIGTERM must close connected screens and phones and exit cleanly, in a real server process.
import { describe, it, expect, afterEach } from 'vitest';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import net from 'node:net';
import { fileURLToPath } from 'node:url';
import { WebSocket } from 'ws';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));

// Runs the real entry point with one room ready, and keeps the startup cache warm-up offline.
const BOOT = `
  globalThis.fetch = async () => { throw new Error('offline in tests'); };
  const { default: manager } = await import('./src/session/manager.js');
  console.log('ROOM=' + manager.createRoom().code + ';');
  await import('./src/server.js');
`;

async function freePort() {
  const probe = net.createServer();
  probe.listen(0);
  await once(probe, 'listening');
  const { port } = probe.address();
  await new Promise(resolve => probe.close(resolve));
  return port;
}

describe('Graceful shutdown', () => {
  let child, ws;

  afterEach(() => {
    ws?.terminate();
    child?.kill('SIGKILL');
  });

  it('tells a connected client, closes it and exits with code 0 on SIGTERM', async () => {
    const port = await freePort();
    child = spawn(process.execPath, ['--input-type=module', '-e', BOOT], {
      cwd: ROOT,
      env: { ...process.env, PORT: String(port) },
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    const exited = new Promise(resolve => child.on('exit', (code, signal) => resolve({ code, signal })));

    const room = await new Promise((resolve, reject) => {
      let out = '';
      child.on('error', reject);
      child.on('exit', code => reject(new Error(`server exited early with code ${code}`)));
      child.stdout.on('data', chunk => {
        out += chunk;
        const code = out.match(/ROOM=([^;]+);/)?.[1];
        if (code && out.includes('listening on port')) resolve(code);
      });
    });

    ws = new WebSocket(`ws://127.0.0.1:${port}/ws/host/${room}`);
    const got = [];
    const closed = new Promise(resolve => ws.on('close', code => resolve({ code, got: [...got] })));
    await new Promise((resolve, reject) => {
      ws.on('error', reject);
      ws.on('message', data => {
        const { type } = JSON.parse(data);
        got.push(type);
        if (type === 'DISPLAY_OK') resolve();
      });
    });

    const start = Date.now();
    child.kill('SIGTERM');

    expect(await exited).toEqual({ code: 0, signal: null });
    expect(Date.now() - start).toBeLessThan(5000);

    const end = await closed;
    expect(end.code).toBe(1001);
    expect(end.got).toContain('SERVER_RESTARTING');
  }, 20_000);
});
