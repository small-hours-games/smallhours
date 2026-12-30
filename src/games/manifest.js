// Small Hours - What a game says about itself
// The checks on a game's manifest (index.js) and on its game.json: { id, version, sdk, platform }.
// game.json is plain data, so a game that does not fit this server is refused before its code runs.
// No imports from the registry here: the load check runs this in a worker.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkFacts } from '../stats/record.js';

export const CATEGORY_PREFIXES = new Set([
  'card',
  'quiz',
  'arcade',
  'motion',
  'board',
  'party',
  'word',
  'dev',
]);

export function inferCategoryFromFolder(folder = '') {
  const idx = String(folder).indexOf('-');
  if (idx <= 0) return 'party';
  const prefix = folder.slice(0, idx);
  return CATEGORY_PREFIXES.has(prefix) ? prefix : 'party';
}

function folderMatchesManifest(game, folder) {
  if (!folder) return true;
  if (game.id === folder) return true;
  const idx = folder.indexOf('-');
  if (idx > 0) {
    const prefix = folder.slice(0, idx);
    const rest = folder.slice(idx + 1);
    if (CATEGORY_PREFIXES.has(prefix) && rest === game.id) return true;
  }
  if (Array.isArray(game.aliases) && game.aliases.includes(folder)) return true;
  return false;
}

/** Why a manifest cannot be used, or null when it is fine. */
export function manifestProblem(game, folder) {
  if (!game || typeof game !== 'object') return 'index.js has no default export';
  if (!game.id || typeof game.id !== 'string') return 'id is missing';
  if (!folderMatchesManifest(game, folder)) return `id "${game.id}" does not match the folder`;
  for (const fn of ['setup', 'view', 'endIf']) {
    if (typeof game[fn] !== 'function') return `${fn}() is missing`;
  }
  if (!game.actions || typeof game.actions !== 'object') return 'actions are missing';
  if (!game.label) return 'label is missing';
  if (!Number.isInteger(game.min) || !Number.isInteger(game.max) || game.min > game.max) return 'min/max players are invalid';
  return null;
}

/** A game's own statistics (docs/statistics.md), or undefined. A mistake in them costs the numbers, not the game. */
export function usableStats({ id, stats }) {
  if (stats === undefined || stats === null) return undefined;
  const wrong = typeof stats !== 'object' ? 'stats is not an object'
    : checkFacts(stats.facts ?? {}) || ['follow', 'collect'].filter(fn => stats[fn] !== undefined && typeof stats[fn] !== 'function').map(fn => `stats.${fn} is not a function`)[0];
  if (!wrong) return stats;
  console.warn(`[games] ${id} plays without its own statistics: ${wrong}`);
  return undefined;
}

const VERSION_RE = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z]+(?:[.-][0-9A-Za-z]+)*))?$/;

/** [major, minor, patch, prerelease] of "1.4.0" or "1.4.0-dev.12"; null when it is not a version. */
export function parseVersion(text) {
  const m = VERSION_RE.exec(String(text ?? ''));
  return m ? [Number(m[1]), Number(m[2]), Number(m[3]), m[4] || ''] : null;
}

/** Below 0 when a is older than b, above 0 when newer. 1.4.0-dev.2 comes before 1.4.0. */
export function compareVersions(a, b) {
  const x = parseVersion(a), y = parseVersion(b);
  if (!x || !y) return x ? 1 : y ? -1 : 0;
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i];
  if (x[3] === y[3]) return 0;
  if (!x[3] || !y[3]) return x[3] ? -1 : 1;
  const p = x[3].split('.'), q = y[3].split('.');
  for (let i = 0; i < Math.max(p.length, q.length); i++) {
    if (p[i] === q[i]) continue;
    if (p[i] === undefined || q[i] === undefined) return p[i] === undefined ? -1 : 1;
    const m = /^\d+$/.test(p[i]), n = /^\d+$/.test(q[i]);
    if (m && n) return Number(p[i]) - Number(q[i]);
    if (m !== n) return m ? -1 : 1;
    return p[i] < q[i] ? -1 : 1;
  }
  return 0;
}

const RANGE_RE = /^(\^|>=)?\s*(\d+)(?:\.(\d+))?(?:\.(\d+))?$/;

/** Whether a version is inside "^1.2", ">=2.119.0" or an exact "1.2.3"; null for an unreadable range. */
export function versionFits(version, range) {
  const m = RANGE_RE.exec(String(range ?? '').trim());
  if (!m || !parseVersion(version)) return null;
  const low = `${m[2]}.${m[3] || 0}.${m[4] || 0}`;
  if (m[1] === '>=') return compareVersions(version, low) >= 0;
  if (!m[1]) return compareVersions(version, low) === 0;
  const [major, minor] = parseVersion(version);
  // As in npm: before 1.0 a new minor may break things.
  return compareVersions(version, low) >= 0 && major === Number(m[2]) && (major > 0 || minor === Number(m[3] || 0));
}

/** Read a folder's game.json. A game without one (made before versions) counts as 0.0.0. */
export function readGameInfo(dir) {
  let text;
  try {
    text = readFileSync(join(dir, 'game.json'), 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') return { version: '0.0.0' };
    throw err;
  }
  try {
    return JSON.parse(text);
  } catch (err) {
    throw new Error(`game.json cannot be read: ${err.message}`);
  }
}

/** Why a game.json keeps the game off this server, or null when it fits. */
export function gameInfoProblem(info, { sdk, platform }) {
  if (!info || typeof info !== 'object' || Array.isArray(info)) return 'game.json is not an object';
  if (!parseVersion(info.version)) return 'game.json has no valid version (such as 1.0.0)';
  for (const [name, range, has] of [['SDK', info.sdk, sdk], ['server', info.platform, platform]]) {
    if (range === undefined) continue;
    const fits = versionFits(has, range);
    if (fits === null && parseVersion(has)) return `game.json has an unreadable ${name} version: ${range}`;
    if (fits === false) return `needs ${name} ${range}, this is ${has}`;
  }
  return null;
}
