// The game repo on this computer: finding it, its games, and running its server.
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';

const readJson = file => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return null; } };

/** The checkout that `dir` is in. */
export function findCheckout(dir) {
  for (let at = path.resolve(dir); ; at = path.dirname(at)) {
    if (readJson(path.join(at, 'package.json'))?.name === 'small-hours' && existsSync(path.join(at, 'games/_template'))) return at;
    if (at === path.dirname(at)) throw new Error('run this inside a clone of small-hours-games/smallhours');
  }
}

export function listFolders(root) {
  return readdirSync(path.join(root, 'games'))
    .filter(f => !/^[._]/.test(f) && existsSync(path.join(root, 'games', f, 'index.js')))
    .map(folder => { const info = readJson(path.join(root, 'games', folder, 'game.json')) || {}; return { folder, id: info.id || folder, version: info.version || '0.0.0' }; });
}

/** A game by its id, its folder, or either without the category: palace and ping-pong work too. */
export function findFolder(root, wanted) {
  const w = String(wanted).toLowerCase().replace(/^games\//, '').replace(/\/$/, ''), list = listFolders(root);
  const bare = name => name.replace(/^[a-z]+-/, '');
  for (const is of [g => g.id === w || g.folder === w, g => bare(g.folder) === w || bare(g.id) === w]) {
    const found = list.filter(is);
    if (found.length === 1) return found[0];
  }
  throw new Error(`no game "${wanted}" in ${path.join(root, 'games')}. There are: ${list.map(g => g.folder).join(', ')}`);
}

/** The game the command is about: its name, or the folder one stands in. */
export function gameHere(root, wanted, cwd) {
  if (wanted) return findFolder(root, wanted);
  const [top, folder] = path.relative(root, cwd).split(path.sep);
  return top === 'games' && folder && !folder.startsWith('_') ? findFolder(root, folder) : null;
}

const freePort = () => new Promise((resolve, reject) => {
  const s = net.createServer();
  s.on('error', reject);
  s.listen(0, () => { const { port } = s.address(); s.close(() => resolve(port)); });
});

/**
 * Starts the checkout's own server with live reload: { url, port, stop, exited }.
 * It never posts to Discord or the statistics. `quiet`: a measurement, so no paid voices either,
 * and its output is only shown when it fails.
 */
export async function startServer(root, { game, port, quiet, io }) {
  if (!existsSync(path.join(root, 'node_modules/express'))) throw new Error(`install the packages first: npm ci (in ${root})`);
  const at = port || await freePort();
  // Set and empty: the server's .env does not fill in what is there already.
  const env = { ...io.env, PORT: String(at), DISCORD_WEBHOOK_URL: '', STATS_URL: '', GAMES_SHOW: game || '',
    ...(quiet ? { GEMINI_API_KEY: '', ELEVENLABS_API_KEY: '' } : {}) };
  const args = quiet ? ['src/server.js', '--live-games'] : ['--watch-path=src', 'src/server.js', '--live-games'];
  // Its own process group: Ctrl+C reaches the CLI first, which then stops the phones and the server in order.
  const child = spawn(process.execPath, args, { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  let said = '', gone = false, leaving = false;
  for (const out of [child.stdout, child.stderr]) {
    out.on('data', d => { said = (said + d).slice(-4000); if (!quiet && !leaving) io.err(String(d).trimEnd()); });
  }
  const exited = new Promise(resolve => {
    child.on('error', err => { gone = true; said += err.message; resolve(); });
    child.on('exit', () => { gone = true; resolve(); });
  });
  const kill = signal => { try { process.kill(-child.pid, signal); } catch { /* it is gone */ } };
  const onExit = () => kill('SIGKILL');
  process.once('exit', onExit);
  const stop = async () => {
    process.off('exit', onExit);
    leaving = true;
    if (gone) return;
    kill('SIGTERM');
    await Promise.race([exited, io.sleep(6000)]);
    if (!gone) kill('SIGKILL');
  };
  const url = `http://127.0.0.1:${at}`;
  for (let i = 0; i < 150; i++) {
    if (gone) break;
    try { if ((await fetch(`${url}/health`)).ok && !gone) return { url, port: at, stop, exited }; } catch { /* not yet */ }
    await io.sleep(200);
  }
  await stop();
  throw new Error(`the server did not start:\n${said.trim()}`);
}

/** A new room on a local server. It allows one every few seconds. */
export async function openRoom(url, io) {
  for (let i = 0; ; i++) {
    const res = await fetch(`${url}/api/rooms`, { method: 'POST' });
    const data = await res.json();
    if (res.ok) return data.code;
    if (res.status !== 429 || i > 20) throw new Error(`no room: ${data.error}`);
    await io.sleep(1000);
  }
}
