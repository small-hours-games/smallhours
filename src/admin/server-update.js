// "Update Server" for /admin. The app can't restart its own container (it has no Docker
// access, on purpose), so it only:
//  - compares its own commit with the newest image GitHub Actions built for its channel
//    (main -> production image, dev -> dev image), and
//  - leaves a request file in data/admin/ that the host's smallhours-auto-update service
//    picks up (a systemd path unit), and reads the status file that service writes back.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BUILD_INFO } from '../version.js';

export const DEFAULT_ADMIN_DIR = fileURLToPath(new URL('../../data/admin/', import.meta.url));
export const REQUEST_FILE = 'update-request.json';
export const STATUS_FILE = 'update-status.json';
const REPO = 'small-hours-games/smallhours';
// The :dev image is built from pushes to dev and to main, so its newest build counts whatever the branch.
const BUILDS = { main: 'docker.yml/runs?branch=main&', dev: 'docker-dev.yml/runs?' };

/** True when version a is lower than b. False when either is not a plain x.y.z. */
function isOlder(a, b) {
  const [x, y] = [a, b].map(v => /^(\d+)\.(\d+)\.(\d+)$/.exec(v || '')?.slice(1).map(Number));
  if (!x || !y) return false;
  const i = x.findIndex((n, k) => n !== y[k]);
  return i >= 0 && x[i] < y[i];
}

export function updateChannel(env = process.env) {
  const c = String(env.UPDATE_CHANNEL || env.BUILD_CHANNEL || 'main').trim();
  return c === 'dev' ? 'dev' : 'main';
}

export function createServerUpdater({
  dir = DEFAULT_ADMIN_DIR,
  buildInfo = BUILD_INFO,
  channel = updateChannel(),
  fetchImpl = (...a) => fetch(...a),
  now = () => Date.now(),
  cacheMs = 5 * 60 * 1000,
  token = process.env.GITHUB_TOKEN || '',
} = {}) {
  let cache = null;

  async function getJson(url) {
    const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'smallhours-server' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 8000);
    try {
      const res = await fetchImpl(url, { headers, signal: ctl.signal });
      if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
      return await res.json();
    } finally {
      clearTimeout(timer);
    }
  }

  /** The newest successful image build for this channel: { sha, version, title, builtAt, url }. */
  async function latest({ refresh = false } = {}) {
    if (!refresh && cache && now() - cache.at < cacheMs) return cache.value;
    let value;
    try {
      const runs = await getJson(`https://api.github.com/repos/${REPO}/actions/workflows/${BUILDS[channel]}status=success&per_page=1`);
      const run = runs.workflow_runs?.[0];
      if (!run) throw new Error('no successful image build found');
      let version = null;
      try {
        const pkg = await getJson(`https://raw.githubusercontent.com/${REPO}/${run.head_sha}/package.json`);
        version = typeof pkg.version === 'string' ? pkg.version : null;
      } catch { /* the version is a nicety; the commit decides */ }
      value = {
        sha: run.head_sha,
        version,
        title: String(run.display_title || run.head_commit?.message || '').split('\n')[0].slice(0, 120),
        builtAt: run.updated_at || null,
        url: run.html_url || null,
      };
    } catch (err) {
      value = { error: err.name === 'AbortError' ? 'GitHub did not answer in time' : err.message };
    }
    cache = { at: now(), value };
    return value;
  }

  async function readJson(file) {
    try { return JSON.parse(await fs.readFile(path.join(dir, file), 'utf8')); } catch { return null; }
  }

  /** activity: what a restart would interrupt, { rooms, players, games } from manager.stats(). */
  async function status({ rooms = 0, players = 0, games = 0, refresh = false } = {}) {
    const newest = await latest({ refresh });
    const running = { version: buildInfo.version, commit: buildInfo.commit, builtAt: buildInfo.builtAt };
    const updateAvailable = Boolean(newest.sha && running.commit && newest.sha !== running.commit && !isOlder(newest.version, running.version));
    return {
      channel,
      running,
      latest: newest,
      updateAvailable,
      rooms,
      players,
      games,
      pending: await readJson(REQUEST_FILE),
      host: await readJson(STATUS_FILE),
    };
  }

  /** Ask the host to update now. The host consumes (deletes) the file when it starts. */
  async function request({ by = 'admin' } = {}) {
    const req = { requestedAt: new Date(now()).toISOString(), by: String(by).slice(0, 120), force: true };
    await fs.mkdir(dir, { recursive: true });
    const file = path.join(dir, REQUEST_FILE);
    const tmp = `${file}.${process.pid}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(req, null, 2) + '\n');
    await fs.rename(tmp, file);
    return req;
  }

  return { latest, status, request, channel };
}

// One shared instance, so /admin and /api/v1 see the same cached GitHub answer.
let shared = null;
export function getServerUpdater() {
  if (!shared) shared = createServerUpdater();
  return shared;
}

/** What a restart would interrupt, as one sentence, or null when nobody is on the server. */
export function activityWarning({ rooms = 0, players = 0, games = 0 } = {}) {
  if (!rooms && !players) return null;
  const n = (k, one, many) => `${k} ${k === 1 ? one : many}`;
  const playing = games ? `, ${n(games, 'game', 'games')} in progress` : '';
  return `${n(players, 'player is', 'players are')} on this server (${n(rooms, 'room', 'rooms')}${playing}). `
    + 'Updating restarts the server: everyone is disconnected and running games end.';
}

export function activityFrom(manager) {
  const s = manager.stats();
  return { rooms: s.roomCount, players: s.playerCount, games: s.gameCount };
}
