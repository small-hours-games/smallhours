// scripts/game-package.mjs in a small git repo of its own, with a stand-in for GitHub's `gh`.
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { spawnSync, execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { openPackage, sha256 } from '../../src/games/package-file.js';

vi.setConfig({ testTimeout: 60_000 });
const SCRIPT = join(process.cwd(), 'scripts', 'game-package.mjs');
// Releases are folders. Like the real one: "create" and "upload" refuse what exists already.
const GH = `#!/usr/bin/env node
const fs = require('fs'), path = require('path');
const [, , , what, tag, ...rest] = process.argv;
const root = process.env.FAKE_GH, dir = path.join(root, tag);
const fail = text => { console.error(text); process.exit(1); };
const opt = name => rest[rest.indexOf(name) + 1];
fs.appendFileSync(path.join(root, 'log'), JSON.stringify(process.argv.slice(2)) + '\\n');
if (process.env.FAKE_GH_DOWN) fail('HTTP 502');
const files = []; for (const a of rest) { if (a.startsWith('--')) break; files.push(a); }
const put = () => files.forEach(f => {
  const to = path.join(dir, path.basename(f));
  if (fs.existsSync(to) && !rest.includes('--clobber')) fail('asset exists');
  fs.copyFileSync(f, to);
});
if (what === 'create') { if (fs.existsSync(dir)) fail('already exists'); fs.mkdirSync(dir); put(); }
else if (!fs.existsSync(dir)) fail('release not found');
else if (what === 'view') console.log(JSON.stringify({ assets: fs.readdirSync(dir).map(name => ({ name })) }));
else if (what === 'upload') put();
else if (what === 'download') fs.copyFileSync(path.join(dir, opt('--pattern')), path.join(opt('--dir'), opt('--pattern')));
`;

let root, repo, hub, env;
const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...args], { cwd: repo, encoding: 'utf8', env }).trim();
const run = (args, extra = {}) => {
  const r = spawnSync(process.execPath, [SCRIPT, ...args], { cwd: repo, encoding: 'utf8', env: { ...env, ...extra } });
  return { code: r.status, text: r.stdout + r.stderr };
};
function game(folder, version, { word = 'one', sdk = false } = {}) {
  const dir = join(repo, 'games', folder);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'game.json'), JSON.stringify({ id: folder, version, sdk: '^1.0.0', platform: '>=2.0.0' }));
  writeFileSync(join(dir, 'index.js'), `${sdk ? "import '../_sdk/index.js';\n" : ''}export default '${word}';\n`);
}
const sdk = word => { mkdirSync(join(repo, 'games/_sdk'), { recursive: true }); writeFileSync(join(repo, 'games/_sdk/index.js'), `export default '${word}';\n`); };
const commit = () => { git('add', '-A'); git('commit', '-qm', 'x'); return git('rev-parse', 'HEAD'); };
const index = (channel = 'main') => JSON.parse(readFileSync(join(hub, 'games-index', `${channel}.json`), 'utf8'));
const tags = () => readdirSync(hub).filter(f => f.startsWith('game-')).sort();
const calls = () => readFileSync(join(hub, 'log'), 'utf8').trim().split('\n').map(line => JSON.parse(line));

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'sh-release-'));
  repo = join(root, 'repo'); hub = join(root, 'hub');
  for (const dir of [repo, hub, join(root, 'bin')]) mkdirSync(dir);
  writeFileSync(join(root, 'bin', 'gh'), GH);
  chmodSync(join(root, 'bin', 'gh'), 0o755);
  env = { ...process.env, PATH: join(root, 'bin') + delimiter + process.env.PATH, FAKE_GH: hub, GITHUB_REPOSITORY: 'a/b' };
  for (const name of Object.keys(env)) if (name.startsWith('GIT_')) delete env[name];
  git('init', '-q', '-b', 'main');
});
afterAll(() => rmSync(root, { recursive: true, force: true }));

describe('releasing games', () => {
  let first, second;
  it('publishes the games that changed, never as "latest", and lists them', () => {
    sdk('one'); game('card-a', '1.0.0', { sdk: true }); game('card-b', '1.0.0'); game('card-old', '1.0.0');
    first = commit();
    game('card-a', '1.1.0', { sdk: true, word: 'two' }); game('card-b', '1.0.1', { word: 'two' });
    writeFileSync(join(repo, 'games/card-old/rules.test.js'), '');   // a test alone is no new version
    second = commit();
    expect(run(['changed', first])).toMatchObject({ code: 0, text: 'card-a\tgames/card-a changed\ncard-b\tgames/card-b changed\n' });
    expect(run(['release', 'main', first])).toMatchObject({ code: 0 });
    expect(tags()).toEqual(['game-card-a-v1.1.0', 'game-card-b-v1.0.1']);
    expect(index()).toMatchObject({ format: 1, channel: 'main', commit: second, games: { 'card-a': { latest: '1.1.0' }, 'card-b': { latest: '1.0.1' } } });
    const entry = index().games['card-a'].versions['1.1.0'];
    const data = readFileSync(join(hub, 'game-card-a-v1.1.0', 'card-a-1.1.0.json.gz'));
    expect(entry).toMatchObject({ folder: 'card-a', sha256: sha256(data), size: data.length, sdk: '^1.0.0', platform: '>=2.0.0' });
    expect(openPackage(data, { id: 'card-a', version: '1.1.0' }).content).toBe(entry.content);
    const made = calls().filter(c => c[1] === 'create');
    expect(made).toHaveLength(3);
    for (const c of made) expect(c).toContain('--latest=false');
  });

  it('does nothing twice, and nothing for an older commit', () => {
    expect(run(['release', 'main', first]).text).toContain('Nothing new');
    git('checkout', '-q', first);
    expect(run(['release', 'main', first]).text).toContain('newer commit');
    git('checkout', '-q', 'main');
    expect(index().commit).toBe(second);
  });

  it('publishes nothing when one game kept its version, and names the games an _sdk change touches', () => {
    sdk('two'); game('card-b', '1.0.2', { word: 'three' });
    commit();
    const r = run(['release', 'main', second]);
    expect(r.code).toBe(1);
    expect(r.text).toContain('file=games/card-a/game.json::card-a 1.1.0 is already released with different files (games/_sdk changed, and this game imports it)');
    expect(r.text).not.toContain('card-old');
    expect(tags()).toHaveLength(2);
    expect(index().commit).toBe(second);
    expect(run(['check', second])).toMatchObject({ code: 1, text: expect.stringContaining('above 1.1.0') });
  });

  it('then makes up for it with the next push, whatever that push says it starts from', () => {
    const before = git('rev-parse', 'HEAD');
    game('card-a', '1.1.1', { sdk: true, word: 'two' });
    const head = commit();
    expect(run(['check', second])).toMatchObject({ code: 0 });
    expect(run(['release', 'main', before])).toMatchObject({ code: 0 });
    expect(tags()).toEqual(expect.arrayContaining(['game-card-a-v1.1.1', 'game-card-b-v1.0.2']));
    expect(index().commit).toBe(head);
    expect(Object.keys(index().games['card-a'].versions)).toEqual(['1.1.1', '1.1.0']);
  });

  it('keeps dev and main apart, and shares a release with the same files', () => {
    game('card-b', '1.1.0-dev.1', { word: 'four' });
    const dev = commit();
    expect(run(['release', 'main', dev]).text).toContain('test version');
    expect(run(['release', 'dev', git('rev-parse', 'HEAD~1')])).toMatchObject({ code: 0 });
    expect(calls().find(c => c[2] === 'game-card-b-v1.1.0-dev.1' && c[1] === 'create')).toContain('--prerelease');
    game('card-b', '1.1.0', { word: 'four' });
    commit();
    expect(run(['release', 'dev', dev])).toMatchObject({ code: 0 });
    const made = tags().length;
    expect(run(['release', 'main', dev])).toMatchObject({ code: 0 });
    expect(tags()).toHaveLength(made);
    expect(index('main').games['card-b']).toMatchObject({ latest: '1.1.0' });
    expect(index('main').games['card-b'].versions['1.1.0']).toEqual(index('dev').games['card-b'].versions['1.1.0']);
    expect(index('main').games['card-b'].versions['1.1.0-dev.1']).toBeUndefined();
  });

  it('goes on after a run that stopped halfway', () => {
    game('card-b', '1.2.0', { word: 'five' });
    commit();
    const old = readFileSync(join(hub, 'games-index', 'main.json'));
    expect(run(['release', 'main', first])).toMatchObject({ code: 0 });
    const bytes = readFileSync(join(hub, 'game-card-b-v1.2.0', 'card-b-1.2.0.json.gz'));
    // The release was made, the index not yet.
    writeFileSync(join(hub, 'games-index', 'main.json'), old);
    expect(run(['release', 'main', first])).toMatchObject({ code: 0 });
    expect(index().games['card-b'].versions['1.2.0'].sha256).toBe(sha256(bytes));
    // The index was deleted for its upload, which then failed.
    rmSync(join(hub, 'games-index', 'main.json'));
    expect(run(['release', 'main', first]).text).toContain('Nothing new');
    expect(index().games['card-a'].latest).toBe('1.1.1');
  });

  it('stops when GitHub cannot be read, instead of starting an empty list', () => {
    const before = index();
    expect(run(['release', 'main', first], { FAKE_GH_DOWN: '1' })).toMatchObject({ code: 1, text: expect.stringContaining('502') });
    expect(index()).toEqual(before);
    expect(run(['release', 'main; rm -rf /', first]).code).toBe(1);
    expect(run(['changed', '--output=x']).code).toBe(1);
    expect(existsSync(join(repo, 'x'))).toBe(false);
  });
});
