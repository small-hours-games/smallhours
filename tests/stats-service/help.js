// A running stats service on a store in memory (or a file), for the tests in this folder.
import { createStatsServer } from '../../stats/server.js';
import { StatsStore } from '../../stats/store.js';

export const TOKEN = 'a secret for tests';
export const NOW = Date.parse('2026-12-31T12:00:00Z');

export async function startService({ file = ':memory:', now = NOW, port = 0, ...options } = {}) {
  const clock = { now };
  const store = StatsStore.open(file, { now: () => clock.now });
  const server = createStatsServer({ store, token: TOKEN, ...options });
  await new Promise(done => server.listen(port, '127.0.0.1', done));
  const url = `http://127.0.0.1:${server.address().port}`;

  const call = (address, { headers, ...init } = {}) => fetch(url + address, { ...init, headers: { Authorization: `Bearer ${TOKEN}`, ...headers } });
  /** The JSON of an answer; anything but 200 is a failed test. */
  const get = async address => {
    const res = await call(address);
    const body = await res.json();
    if (res.status !== 200) throw new Error(`${address}: ${res.status} ${body.error}`);
    return body;
  };
  const post = async records => (await call('/v1/records', { method: 'POST', body: JSON.stringify({ records }) })).json();
  const stop = async () => {
    server.closeAllConnections();
    await new Promise(done => server.close(done));
    store.close();
  };
  return { store, url, port: server.address().port, clock, call, get, post, stop };
}
