// Small Hours - A game as one file
// <id>-<version>.json.gz: { format, id, version, folder, sdk, platform, files: { path: base64 } }.
// JSON and not tar: no dependency, and no links or other special entries to look out for.
// Used by scripts/game-package.mjs (makes them) and packages.js (installs them).

import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { gameFiles } from './loader.js';
import { isGameName } from './installed.js';
import { parseVersion, readGameInfo } from './manifest.js';

const FORMAT = 1;
export const MAX_PACKED = 8 * 1024 * 1024;
export const MAX_UNPACKED = 32 * 1024 * 1024;
const MAX_FILES = 1000;

export const packageName = (id, version) => `${id}-${version}.json.gz`;
export const releaseTag = (id, version) => `game-${id}-v${version}`;
export const sha256 = data => createHash('sha256').update(data).digest('hex');

/** A name for exactly these files. Unlike the package's own checksum it does not depend on the gzip version. */
export const contentOf = files => sha256(JSON.stringify(Object.keys(files).sort().map(path => [path, files[path]]))).slice(0, 16);

// Plain names only, so "..", "/x", "a//b", hidden files and backslashes cannot get in.
const PATH_PART = /^[A-Za-z0-9_@+-][A-Za-z0-9_@+.-]*$/;

function pathProblem(path, folder) {
  const parts = path.split('/');
  if (path.length > 200 || parts.length < 2 || !parts.every(p => PATH_PART.test(p) && p !== 'node_modules')) return 'has a file with an unsafe name';
  if (parts[0] !== folder && parts[0] !== '_sdk') return `has a file outside ${folder}/ and _sdk/`;
  return null;
}

/** Whether a game's own code imports games/_sdk, so that a change there changes the game. */
export async function usesSdk(gameDir) {
  for (const file of await gameFiles(gameDir)) {
    if (file.endsWith('.js') && /['"](?:\.\.\/)+_sdk\//.test(await readFile(file, 'utf8'))) return true;
  }
  return false;
}

/** Pack a game's folder. The same files always give the same bytes: { data, pack }. */
export async function packGame(gameDir) {
  const folder = basename(resolve(gameDir));
  const { id, version, sdk, platform } = readGameInfo(gameDir);
  const sdkDir = join(dirname(resolve(gameDir)), '_sdk');
  const files = {};
  for (const dir of existsSync(sdkDir) && await usesSdk(gameDir) ? [resolve(gameDir), sdkDir] : [resolve(gameDir)]) {
    for (const file of await gameFiles(dir)) {
      files[`${basename(dir)}/${relative(dir, file).split(sep).join('/')}`] = (await readFile(file)).toString('base64');
    }
  }
  const sorted = Object.fromEntries(Object.keys(files).sort().map(path => [path, files[path]]));
  const pack = { format: FORMAT, id, version, folder, sdk, platform, files: sorted };
  const data = gzipSync(JSON.stringify(pack), { level: 9 });
  data[9] = 255; // gzip notes the operating system here
  openPackage(data, { id, version }); // what a server would refuse is not worth releasing
  return { data, pack };
}

/** Read and check a package: the pack with its files as Buffers. Throws when anything is off. */
export function openPackage(data, { id, version }) {
  const refuse = why => { throw new Error(`the package ${why}`); };
  if (data.length > MAX_PACKED) refuse('is too big');
  let pack;
  try {
    pack = JSON.parse(gunzipSync(data, { maxOutputLength: MAX_UNPACKED }).toString('utf8'));
  } catch (err) {
    refuse(err.code === 'ERR_BUFFER_TOO_LARGE' ? 'is too big unpacked' : 'cannot be read');
  }
  if (pack?.format !== FORMAT) refuse('has a format this server does not know');
  if (!isGameName(pack.id) || !parseVersion(pack.version)) refuse('has no valid id and version');
  if (pack.id !== id || pack.version !== version) refuse(`is ${pack.id} ${pack.version}, not ${id} ${version}`);
  if (!isGameName(pack.folder)) refuse('has an unsafe folder name');
  if (!pack.files || typeof pack.files !== 'object' || Array.isArray(pack.files)) refuse('has no files');
  const paths = Object.keys(pack.files);
  if (paths.length > MAX_FILES) refuse('has too many files');
  const files = new Map();
  for (const path of paths) {
    const problem = pathProblem(path, pack.folder);
    if (problem) refuse(problem);
    const text = pack.files[path];
    const file = Buffer.from(typeof text === 'string' ? text : '', 'base64');
    if (typeof text !== 'string' || file.toString('base64') !== text) refuse('has a damaged file');
    files.set(path, file);
  }
  let info;
  try { info = JSON.parse(files.get(`${pack.folder}/game.json`)); } catch { refuse('has no readable game.json'); }
  if (!files.has(`${pack.folder}/index.js`)) refuse('has no index.js');
  if (info?.id !== id || info.version !== version) refuse('has a game.json of another game or version');
  return { ...pack, content: contentOf(pack.files), files };
}

/** Write an opened package's files under `root` (a new, empty folder). */
export async function writePackage(pack, root) {
  for (const [path, data] of pack.files) {
    const file = join(root, path);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, data, { flag: 'wx' });
  }
  await writeFile(join(root, 'package.json'), '{ "type": "module" }\n');
}
