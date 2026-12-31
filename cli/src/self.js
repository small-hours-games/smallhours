// The CLI's own version: is there a newer one, and installing it.
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { configPath } from './config.js';

const PACKAGE = 'smallhours-dev';   // in the AUR
const REPO = 'small-hours-games/smallhours';
const DAY = 24 * 60 * 60 * 1000;

const numbers = v => String(v).split('.').map(n => parseInt(n, 10) || 0);
export function isNewer(a, b) {
  const [x, y] = [numbers(a), numbers(b)];
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
}

/** How this copy was installed: 'pacman' (the AUR package), 'git' (a clone) or 'copy'. */
export function installedBy(root) {
  if (root.startsWith(`/usr/lib/${PACKAGE}`)) return 'pacman';
  return existsSync(path.join(root, '..', '.git')) ? 'git' : 'copy';
}

/** The newest version this copy can get: from the AUR for the package, else the newest release tag. */
export async function newestVersion(io, timeoutMs = 10_000) {
  const aur = installedBy(io.root) === 'pacman';
  const url = aur ? `https://aur.archlinux.org/rpc/v5/info?arg[]=${PACKAGE}` : `https://api.github.com/repos/${REPO}/git/matching-refs/tags/cli-v`;
  const where = aur ? 'the AUR' : 'GitHub';
  let data;
  try {
    const res = await io.fetch(url, { headers: { 'User-Agent': 'smallhours-cli' }, signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) throw new Error(`it answered ${res.status}`);
    data = await res.json();
  } catch (err) {
    throw new Error(`could not ask ${where} for the newest version (${err.cause?.code || err.message})`);
  }
  const versions = aur ? (data.results || []).map(p => p.Version.replace(/-[^-]*$/, '')) : data.map(t => t.ref.replace('refs/tags/cli-v', ''));
  const newest = versions.filter(v => /^\d+\.\d+\.\d+$/.test(v)).sort((a, b) => (isNewer(a, b) ? -1 : 1))[0];
  if (!newest) throw new Error(`${where} lists no version of the CLI`);
  return newest;
}

/** smallhours update: the CLI itself. */
export async function updateSelf(flags, io) {
  const newest = await newestVersion(io);
  io.out(`smallhours ${io.version}, newest ${newest}`);
  if (!isNewer(newest, io.version)) { io.out('You have the newest version.'); return 0; }
  if (flags.check) { io.out('Install it with: smallhours update'); return 0; }
  const by = installedBy(io.root);
  if (by === 'git') { io.out(`This copy is a git clone. Update it with: git -C ${path.dirname(io.root)} pull`); return 1; }
  if (by === 'copy') { io.out(`Download it from https://github.com/${REPO}/releases/tag/cli-v${newest} and unpack it over ${io.root}`); return 1; }
  const args = ['-S', PACKAGE, ...(flags.yes ? ['--noconfirm'] : [])];
  for (const helper of ['yay', 'paru']) {
    io.out(`Running: ${helper} ${args.join(' ')}\n`);
    const code = await io.run(helper, args);
    if (code === null) continue;   // not installed
    const now = await io.installedVersion();
    if (code === 0 && !isNewer(newest, now)) { io.out(`\nUpdated: smallhours ${io.version} → ${now}.`); return 0; }
    io.err(`\nNot updated: ${helper} ${code ? `stopped with code ${code}` : 'did not install the new version'}. You still have ${now}.`);
    return 1;
  }
  io.err(`Found neither yay nor paru. Build it by hand: https://aur.archlinux.org/packages/${PACKAGE}`);
  return 1;
}

/** At most once a day, after a command: say that a newer CLI exists. Never fails and never waits long. */
export async function notice(io, now = Date.now()) {
  if (io.env.SMALLHOURS_NO_UPDATE_CHECK || io.env.CI) return;
  const file = path.join(path.dirname(configPath(io.env)), 'update-check.json');
  let seen = null;
  try { seen = JSON.parse(await fs.readFile(file, 'utf8')); } catch { /* first time */ }
  if (seen && now - seen.at < DAY && now >= seen.at) return;
  let newest = null;
  try { newest = await newestVersion(io, 1500); } catch { /* offline: try again tomorrow */ }
  try {
    await fs.mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
    await fs.writeFile(file, JSON.stringify({ at: now }));
  } catch { /* a read-only home */ }
  if (newest && isNewer(newest, io.version)) io.err(`\nsmallhours ${newest} is out (you have ${io.version}). Install it with: smallhours update`);
}
