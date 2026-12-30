#!/usr/bin/env node
// Release one game on its own. The server's side is src/games/packages.js.
//
//   node scripts/game-package.mjs pack <folder> [out dir]     games/<folder> as one file
//   node scripts/game-package.mjs changed <base> [head]       the games that differ between two commits
//   node scripts/game-package.mjs check <base>                fail when a changed game kept its version (pull requests)
//   node scripts/game-package.mjs release <main|dev> [base]   publish what changed (games.yml only: needs gh and a token)
//
// The working tree must be the newer commit for check and release.

import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isGameFile } from '../src/games/loader.js';
import { compareVersions, parseVersion, readGameInfo } from '../src/games/manifest.js';
import { contentOf, openPackage, packageName, packGame, releaseTag, sha256, usesSdk } from '../src/games/package-file.js';

const INDEX_TAG = 'games-index';
const KEEP_IN_INDEX = 20;

const run = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
const git = (...args) => run('git', args);
const gh = (...args) => run('gh', args);

/** A commit from outside: only a full hash or a plain ref name, never an option. */
function commitOf(ref) {
  if (!/^[A-Za-z0-9][\w./-]*$/.test(ref || '') || /^0+$/.test(ref)) return null;
  try { return git('rev-parse', '--verify', '--quiet', `${ref}^{commit}`).trim(); } catch { return null; }
}

const gameFolders = () => readdirSync('games').filter(f => !f.startsWith('_') && existsSync(join('games', f, 'game.json'))).sort();

/** What differs in games/ between two commits: { folders, sdk }. Tests do not count: they are not in a package. */
function changedFolders(base, head = 'HEAD') {
  const paths = git('diff', '--name-only', '--no-renames', '-z', base, head, '--', 'games/').split('\0').filter(Boolean)
    .map(path => path.split('/').slice(1))
    .filter(parts => parts.length > 1 && parts.every(isGameFile));
  const folders = new Set(paths.map(parts => parts[0]));
  return { folders: [...folders].filter(f => !f.startsWith('_')).sort(), sdk: folders.has('_sdk') };
}

/** The games to look at, with why: their own files, or games/_sdk when they import it. */
async function changedGames(base, head) {
  const { folders, sdk } = changedFolders(base, head);
  const out = [];
  for (const folder of gameFolders()) {
    if (folders.includes(folder)) out.push({ folder, why: `games/${folder} changed` });
    else if (sdk && await usesSdk(join('games', folder))) out.push({ folder, why: 'games/_sdk changed, and this game imports it' });
  }
  return out;
}

const oneLine = text => String(text).replace(/[\r\n%]+/g, ' ').trim();

function stop(problems) {
  for (const { folder, text } of problems) console.error(`::error file=games/${folder}/game.json::${oneLine(text)}`);
  if (problems.length) process.exit(1);
}

async function pack(folder, out = '.') {
  const { data, pack: p } = await packGame(join('games', folder));
  const file = join(out, packageName(p.id, p.version));
  await mkdir(out, { recursive: true });
  await writeFile(file, data);
  console.log(`${file}  ${data.length} bytes  sha256 ${sha256(data)}`);
}

/** For pull requests: every changed game has a higher version than on the base branch. */
async function check(baseRef) {
  const tip = commitOf(baseRef);
  if (!tip) throw new Error(`unknown commit: ${baseRef}`);
  const problems = [];
  for (const { folder, why } of await changedGames(git('merge-base', tip, 'HEAD').trim())) {
    const { version } = readGameInfo(join('games', folder));
    let before = null;
    try { before = JSON.parse(git('show', `${tip}:games/${folder}/game.json`)).version; } catch { /* a new game */ }
    console.log(`${folder}: base ${before || 'none'}, now ${version}`);
    if (!parseVersion(version)) problems.push({ folder, text: `${folder} has no valid version in game.json` });
    else if (before && compareVersions(version, before) <= 0) problems.push({ folder, text: `Raise "version" in games/${folder}/game.json above ${before}: ${why}` });
  }
  stop(problems);
}

// --- Releasing ---

/** The names of a release's files, or null when there is no such release. Any other failure stops the run. */
function assetsOf(repo, tag) {
  try {
    return JSON.parse(gh('release', 'view', tag, '--repo', repo, '--json', 'assets')).assets.map(a => a.name);
  } catch (err) {
    if (/release not found/i.test(String(err.stderr))) return null;
    throw new Error(`cannot read release ${tag}: ${err.stderr || err.message}`);
  }
}

function downloadAsset(repo, tag, name, dir) {
  gh('release', 'download', tag, '--repo', repo, '--pattern', name, '--dir', dir, '--clobber');
  return readFileSync(join(dir, name));
}

function readIndex(repo, channel, assets, dir) {
  // The upload deletes the old file first, so a run that broke there leaves only the .next copy.
  const name = [`${channel}.json`, `${channel}.next.json`].find(n => assets?.includes(n));
  if (!name) return { format: 1, channel, commit: null, games: {} };
  const index = JSON.parse(downloadAsset(repo, INDEX_TAG, name, dir).toString('utf8'));
  if (index.format !== 1) throw new Error(`${name} has an unknown format`);
  return index;
}

const isAncestor = (older, newer) => {
  try { git('merge-base', '--is-ancestor', older, newer); return true; } catch { return false; }
};

async function release(channel, before) {
  if (!['main', 'dev'].includes(channel)) throw new Error('the channel is main or dev');
  const repo = process.env.GITHUB_REPOSITORY;
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo || '')) throw new Error('GITHUB_REPOSITORY is not set');
  const head = commitOf('HEAD');
  const dir = mkdtempSync(join(tmpdir(), 'game-release-'));
  try {
    const assets = assetsOf(repo, INDEX_TAG);
    const index = readIndex(repo, channel, assets, dir);
    const other = readIndex(repo, channel === 'main' ? 'dev' : 'main', assets, dir);
    const last = commitOf(index.commit);
    if (last && last !== head && isAncestor(head, last)) return console.log('A newer commit is already released.');

    // Since the last release and not only since the last push: that one may have failed.
    const base = last || commitOf(before);
    const games = base ? await changedGames(base) : gameFolders().map(folder => ({ folder, why: 'first release' }));

    // Check them all before anything is published.
    const problems = [], ready = [];
    for (const { folder, why } of games) {
      const { data, pack: p } = await packGame(join('games', folder));
      const { id, version } = p;
      const content = contentOf(p.files);
      const known = index.games[id];
      const released = known?.versions[version] || other.games[id]?.versions[version];
      const refuse = text => problems.push({ folder, text: `${text} (${why}). Raise "version" in games/${folder}/game.json.` });
      if (channel === 'main' && parseVersion(version)[3]) refuse(`${id} ${version} is a test version, and main releases plain ones`);
      else if (known && compareVersions(version, known.latest) < 0) refuse(`${id} ${version} is older than ${known.latest}, which is already released`);
      else if (released && released.content !== content) refuse(`${id} ${version} is already released with different files`);
      else if (!known?.versions[version]) ready.push({ id, version, folder, data, content, released, sdk: p.sdk, platform: p.platform });
    }
    stop(problems);

    for (const game of ready) {
      const { id, version, folder, content, sdk, platform } = game;
      const tag = releaseTag(id, version), name = packageName(id, version);
      let entry = game.released;
      if (!entry) {
        let { data } = game;
        const there = assetsOf(repo, tag);
        if (there?.includes(name)) {
          // An earlier run got this far. Its bytes count, if they are the same game.
          data = downloadAsset(repo, tag, name, dir);
          if (openPackage(data, { id, version }).content !== content) stop([{ folder, text: `${tag} exists with different files. Raise "version" in games/${folder}/game.json.` }]);
        } else {
          const file = join(dir, name);
          await writeFile(file, data);
          if (there) gh('release', 'upload', tag, file, '--repo', repo);
          else gh('release', 'create', tag, file, '--repo', repo, '--target', head, '--title', `${id} ${version}`, '--notes', `Game package. Install it from /admin.`, '--latest=false', ...(parseVersion(version)[3] ? ['--prerelease'] : []));
        }
        entry = { folder, sha256: sha256(data), size: data.length, content, sdk, platform };
      }
      const known = index.games[id] ||= { latest: version, versions: {} };
      known.versions[version] = entry;
      const newest = Object.keys(known.versions).sort((a, b) => compareVersions(b, a)).slice(0, KEEP_IN_INDEX);
      known.latest = newest[0];
      known.versions = Object.fromEntries(newest.map(v => [v, known.versions[v]]));
      console.log(`${id} ${version} released`);
    }

    index.commit = head;
    const text = JSON.stringify(index, null, 1) + '\n';
    if (!assets) gh('release', 'create', INDEX_TAG, '--repo', repo, '--target', head, '--title', 'Game versions', '--notes', 'The lists of released game versions that the servers read. Do not edit by hand.', '--latest=false');
    for (const name of [`${channel}.next.json`, `${channel}.json`]) {
      await writeFile(join(dir, name), text);
      gh('release', 'upload', INDEX_TAG, join(dir, name), '--repo', repo, '--clobber');
    }
    console.log(ready.length ? `${ready.length} released` : 'Nothing new to release');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const COMMANDS = {
  pack,
  check,
  release,
  changed: async (base, head = 'HEAD') => {
    const from = commitOf(base), to = commitOf(head);
    if (!from || !to) throw new Error('unknown commit');
    for (const { folder, why } of await changedGames(from, to)) console.log(`${folder}\t${why}`);
  },
};

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [command, ...args] = process.argv.slice(2);
  if (!Object.hasOwn(COMMANDS, command || '') || !args.length) {
    console.error('Usage: node scripts/game-package.mjs pack <folder> [out dir] | changed <base> [head] | check <base> | release <main|dev> [base]');
    process.exit(2);
  }
  try {
    await COMMANDS[command](...args);
  } catch (err) {
    console.error(`::error::${oneLine(err.stderr || err.message)}`);
    process.exit(1);
  }
}
