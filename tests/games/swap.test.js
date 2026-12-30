import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { existsSync } from 'node:fs';
import { cp, mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setGameStore, checkLoads } from '../../src/games/loader.js';
import { createGame, getView, processAction } from '../../src/engine/engine.js';

// A folder of its own for the games, so the repo's games are not touched. Inside the project:
// the test runner cannot import modules from outside it.
let root, games, registry, client;
const file = (folder, name) => join(games, folder, name);
const rules = word => `export const word = '${word}';\n`;
const index = (id, extra = '') => `import { word } from './rules.js';
export default function defineGame(sdk) {
  return { id: '${id}', aliases: ['old-${id}'], label: word, min: 1, max: 4,
    setup: () => ({ n: 0 }), actions: { say: s => ({ state: { n: s.n + 1 }, events: [{ type: word }] }) },
    view: s => ({ word, n: s.n }), endIf: () => null, ${extra} };
}
`;
async function write(folder, { id = folder, word = 'one', version = '1.0.0', extra = '', info = {} } = {}) {
  await mkdir(join(games, folder, 'client'), { recursive: true });
  await writeFile(file(folder, 'game.json'), JSON.stringify({ id, version, ...info }));
  await writeFile(file(folder, 'rules.js'), rules(word));
  await writeFile(file(folder, 'index.js'), index(id, extra));
  await writeFile(file(folder, 'client/tv.js'), `// ${word}`);
}
const copies = async () => (await readdir(join(root, 'store'))).length;

beforeAll(async () => {
  await mkdir(join(process.cwd(), 'tmp'), { recursive: true });
  root = await mkdtemp(join(process.cwd(), 'tmp', 'sh-swap-'));
  games = join(root, 'games');
  await mkdir(join(root, 'store'));
  await mkdir(games);
  await cp(join(process.cwd(), 'games', '_sdk'), join(games, '_sdk'), { recursive: true });
  setGameStore(join(root, 'store'));
  await write('party-a');
  await write('party-b');
  process.env.GAMES_DIR = games;
  registry = await import('../../src/games/registry.js');
  client = await import('../../src/games/client.js');
});
afterAll(async () => {
  delete process.env.GAMES_DIR;
  setGameStore(null);
  await rm(root, { recursive: true, force: true });
});

describe('swapping one game', () => {
  it('does nothing when the files are the same', async () => {
    expect(await registry.swapGame(join(games, 'party-a'))).toMatchObject({ ok: true, changed: false });
    expect(await copies()).toBe(0);
  });

  it('puts the new version live, also for a file index.js imports, and leaves a running game alone', async () => {
    const before = registry.getGame('party-a'), other = registry.getGame('party-b');
    const catalog = registry.getCatalogVersion();
    let running = createGame(before, { players: ['p'], config: {} });
    await write('party-a', { word: 'two', version: '1.1.0' });

    const seen = [];
    const off = registry.onGameSwapped((next, previous) => seen.push([previous.version, next.version]));
    expect(await registry.swapGame(join(games, 'party-a'))).toMatchObject({ ok: true, changed: true });
    off();

    const now = registry.getGame('old-party-a');
    expect(now).toMatchObject({ label: 'two', version: '1.1.0', folder: 'party-a' });
    expect(getView(createGame(now, { players: ['p'] }), 'p').word).toBe('two');
    const moved = processAction(running, { type: 'say', playerId: 'p' });
    expect(moved.events).toEqual([{ type: 'one' }]);
    expect(getView(moved.game, 'p')).toEqual({ word: 'one', n: 1 });
    expect(registry.getGame('party-b')).toBe(other);
    expect(registry.getCatalogVersion()).toBe(catalog + 1);
    expect(seen).toEqual([['1.0.0', '1.1.0']]);
    // The screens are a copy as well: later edits do not reach them.
    await writeFile(file('party-a', 'client/tv.js'), '// three');
    expect(await readFile(join(now.sourceDir, 'client/tv.js'), 'utf8')).toBe('// two');
  });

  it('gives a page opened in the middle of a game the version of that game', async () => {
    const old = registry.getGame('party-a');
    const page = pinned => client.renderGamePage('<!-- game-catalog --><!-- game-scripts -->', 'tv', pinned);
    const before = client.pageVersion();
    expect(page()).toContain(`var SH_PAGE = "${before}"`);
    await write('party-a', { word: 'paged', version: '1.1.5' });
    await registry.swapGame(join(games, 'party-a'));
    const now = registry.getGame('party-a');

    expect(client.pageVersion()).not.toBe(before);
    expect(page()).toContain(registry.gameBase(now) + 'tv.js');
    expect(page([old])).toContain(registry.gameBase(old) + 'tv.js');
    expect(page([old])).not.toContain(registry.gameBase(now));
    expect(page([old])).toContain(`"party-a":"${registry.releaseOf(old)}"`);
    expect(page([old])).not.toContain(`var SH_PAGE = "${client.pageVersion()}"`);
    expect(page([now])).toBe(page());
    expect(registry.getGameRelease('old-party-a', registry.releaseOf(old))).toBe(old);
    expect(registry.getGameRelease('party-a', '9.9.9-' + old.build)).toBeUndefined();
  });

  it('keeps the files of an old version while a room plays it, and only a few others', async () => {
    const playing = registry.getGame('party-a');
    const off = registry.addVersionUser(() => [playing]);
    for (let i = 0; i < 6; i++) {
      await write('party-a', { word: 'w' + i, version: `1.1.${10 + i}` });
      expect((await registry.swapGame(join(games, 'party-a'))).ok).toBe(true);
    }
    expect(existsSync(join(playing.sourceDir, 'client/tv.js'))).toBe(true);
    expect(await copies()).toBeLessThanOrEqual(5);   // the live one, the one played, three more
    off();
  });

  it('goes back to a version it already has without loading it again', async () => {
    await write('party-a', { word: 'two', version: '1.1.0' });
    await registry.swapGame(join(games, 'party-a'));
    const two = registry.getGame('party-a');
    await write('party-a', { word: 'three', version: '1.2.0' });
    await registry.swapGame(join(games, 'party-a'));
    const count = registry.loadedVersionCount('party-a');
    await write('party-a', { word: 'two', version: '1.1.0' });
    await registry.swapGame(join(games, 'party-a'));
    expect(registry.getGame('party-a')).toBe(two);
    expect(registry.loadedVersionCount('party-a')).toBe(count);
    expect(registry.getGameBuild('party-a', two.build)).toBe(two);
  });

  it('keeps the version that runs when the new one is broken, and takes it once it is repaired', async () => {
    const good = registry.getGame('party-a'), kept = await copies();
    const broken = {
      'a syntax error': () => writeFile(file('party-a', 'rules.js'), 'export const word = ;'),
      'a half-saved file': () => writeFile(file('party-a', 'rules.js'), ''),
      'a missing function': () => writeFile(file('party-a', 'index.js'), "export default { id: 'party-a', label: 'x', min: 1, max: 2 };"),
      'another id': () => write('party-a', { id: 'party-z' }),
      'a game for a newer server': () => write('party-a', { info: { platform: '>=999.0.0' } }),
      'a lost alias': () => write('party-a', { extra: 'aliases: [],' }),
      'an alias of another game': () => write('party-a', { extra: "aliases: ['old-party-a', 'old-party-b']," }),
    };
    for (const [what, damage] of Object.entries(broken)) {
      await write('party-a');
      await damage();
      const result = await registry.swapGame(join(games, 'party-a'));
      expect(result, what).toMatchObject({ ok: false, error: expect.any(String) });
      expect(registry.getGame('party-a'), what).toBe(good);
    }
    expect(await copies()).toBe(kept);
    await write('party-a', { word: 'fixed', version: '1.3.0' });
    expect(await registry.swapGame(join(games, 'party-a'))).toMatchObject({ ok: true, changed: true });
    expect(registry.getGame('party-a').label).toBe('fixed');
  });

  it('asks the guards first', async () => {
    const off = registry.addSwapGuard(next => (next.version === '2.0.0' ? 'not now' : null));
    await write('party-b', { word: 'late', version: '2.0.0' });
    expect(await registry.swapGame(join(games, 'party-b'))).toEqual({ ok: false, busy: true, error: 'not now' });
    off();
    expect((await registry.swapGame(join(games, 'party-b'))).ok).toBe(true);
  });

  it('adds a new game, and handles two swaps at once one after the other', async () => {
    await write('party-c');
    const both = await Promise.all([registry.swapGame(join(games, 'party-c')), registry.swapGame(join(games, 'party-c'))]);
    expect(both.map(r => r.changed)).toEqual([true, false]);
    expect(registry.isBuiltInGame('party-c')).toBe(true);
  });

  it('notices a saved file, and only swaps the game it belongs to', async () => {
    const { watchGames } = await import('../../src/games/live.js');
    const swapped = [];
    const watcher = watchGames({ dirs: [games], pollMs: 20, swap: async folder => { swapped.push(folder); return registry.swapGame(folder); } });
    try {
      await watcher.ready;
      const other = registry.getGame('party-b');
      await write('party-a', { word: 'saved', version: '3.0.0' });
      await expect.poll(() => registry.getGame('party-a').label, { timeout: 4000 }).toBe('saved');
      // As many editors save: a new file is renamed over the old one. Twice, because fs.watch would miss the second.
      for (const word of ['renamed', 'again']) {
        await writeFile(file('party-a', 'rules.tmp'), rules(word));
        await rename(file('party-a', 'rules.tmp'), file('party-a', 'rules.js'));
        await expect.poll(() => registry.getGame('party-a').label, { timeout: 4000 }).toBe(word);
      }
      expect(registry.getGame('party-b')).toBe(other);
      expect(new Set(swapped)).toEqual(new Set([join(games, 'party-a')]));
    } finally {
      watcher.stop();
    }
  });

  it('stops a game that never finishes loading', async () => {
    await write('party-loop');
    await writeFile(file('party-loop', 'rules.js'), rules('x') + 'while (true) {}');
    await expect(checkLoads(join(games, 'party-loop'), { timeoutMs: 500 })).rejects.toThrow('did not load within');
    await writeFile(file('party-loop', 'rules.js'), rules('x') + 'await new Promise(() => {});');
    await expect(checkLoads(join(games, 'party-loop'), { timeoutMs: 3000 })).rejects.toThrow('stopped before it had loaded');
  });
});

it('every game in the repo loads in the worker', async () => {
  const dir = join(process.cwd(), 'games');
  const folders = (await readdir(dir)).filter(f => !f.startsWith('_') && existsSync(join(dir, f, 'game.json')));
  await Promise.all(folders.map(f => checkLoads(join(dir, f))));
});
