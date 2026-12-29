import { describe, it, expect, afterEach } from 'vitest';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import net from 'node:net';
import { fileURLToPath } from 'node:url';

const SERVER = fileURLToPath(new URL('../../src/server.js', import.meta.url));

// Preloaded into the child: the startup question fetches must not reach the network.
const NO_FETCH = 'globalThis.fetch = () => new Promise(() => {});';

// Preloaded into the child: the first listen fails as it does on a host without IPv6.
const NO_IPV6 = `
  import net from 'node:net';
  const listen = net.Server.prototype.listen;
  net.Server.prototype.listen = function (...args) {
    if (args[1] === '0.0.0.0') return listen.apply(this, args);
    process.nextTick(() => this.emit('error', Object.assign(new Error('no IPv6'), { code: 'EAFNOSUPPORT' })));
    return this;
  };
`;

describe('server startup: listen errors', () => {
  let child;
  let blocker;

  afterEach(() => {
    child?.kill('SIGKILL');
    blocker?.close();
    child = undefined;
    blocker = undefined;
  });

  async function occupyPort() {
    blocker = net.createServer();
    blocker.listen(0);
    await once(blocker, 'listening');
    return blocker.address().port;
  }

  function startServer(port, preload = '') {
    const url = `data:text/javascript,${encodeURIComponent(preload + NO_FETCH)}`;
    child = spawn(process.execPath, ['--import', url, SERVER], {
      env: { ...process.env, PORT: String(port) },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const result = { output: '' };
    child.stdout.on('data', chunk => { result.output += chunk; });
    child.stderr.on('data', chunk => { result.output += chunk; });
    return result;
  }

  it('exits with a non-zero code when the port is in use', async () => {
    const port = await occupyPort();
    const result = startServer(port);
    const [code] = await once(child, 'close');
    expect(code).toBe(1);
    expect(result.output).toContain('EADDRINUSE');
  }, 15_000);

  it('falls back to IPv4 when IPv6 is not available', async () => {
    const port = await occupyPort();
    blocker.close();
    await once(blocker, 'close');
    blocker = undefined;

    const result = startServer(port, NO_IPV6);
    await expect.poll(() => result.output, { timeout: 10_000 })
      .toContain(`listening on port ${port}`);
    expect(child.exitCode).toBe(null);
  }, 15_000);
});
