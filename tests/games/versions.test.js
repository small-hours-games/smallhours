import { describe, it, expect } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { compareVersions, gameInfoProblem, parseVersion, versionFits } from '../../src/games/manifest.js';
import { getGame, listGames } from '../../src/games/registry.js';
import { platformSdk } from '../../src/games/sdk.js';
import { defaultSdk } from '../../games/_sdk/index.js';

describe('version numbers', () => {
  it('sort, with a prerelease before its release', () => {
    const sorted = ['1.0.0-dev.2', '1.0.0-dev.10', '1.0.0', '1.0.1', '1.2.0', '1.10.0', '2.0.0'];
    expect([...sorted].reverse().sort(compareVersions)).toEqual(sorted);
    expect(parseVersion('1.0')).toBeNull();
    expect(parseVersion('../1.0.0')).toBeNull();
  });

  it('fit a range or not', () => {
    expect(versionFits('1.4.2', '^1.2')).toBe(true);
    expect(versionFits('1.1.9', '^1.2')).toBe(false);
    expect(versionFits('2.0.0', '^1.2')).toBe(false);
    expect(versionFits('0.3.0', '^0.2.0')).toBe(false);
    expect(versionFits('2.119.0', '>=2.119.0')).toBe(true);
    expect(versionFits('2.118.9', '>=2.119.0')).toBe(false);
    expect(versionFits('1.0.0', '1.0.0')).toBe(true);
    expect(versionFits('1.0.0', 'latest')).toBeNull();
  });
});

describe('game.json', () => {
  const here = { sdk: '1.0.0', platform: '2.119.0' };
  it('refuses a game that needs something else', () => {
    expect(gameInfoProblem({ version: '1.0.0', sdk: '^1.0', platform: '>=2.119.0' }, here)).toBeNull();
    expect(gameInfoProblem({ version: '1.0.0', sdk: '^2.0' }, here)).toBe('needs SDK ^2.0, this is 1.0.0');
    expect(gameInfoProblem({ version: '1.0.0', platform: '>=3.0.0' }, here)).toBe('needs server >=3.0.0, this is 2.119.0');
    expect(gameInfoProblem({ version: 'new' }, here)).toMatch(/no valid version/);
    expect(gameInfoProblem({ version: '1.0.0', sdk: 'any' }, here)).toMatch(/unreadable SDK version/);
  });

  it('is in every game, names it right, and lets it load', () => {
    const root = new URL('../../games/', import.meta.url);
    const folders = readdirSync(root).filter(f => existsSync(new URL(f + '/index.js', root)) && f !== '_sdk');
    expect(folders.length).toBeGreaterThan(20);
    for (const folder of folders) {
      const info = JSON.parse(readFileSync(new URL(folder + '/game.json', root), 'utf8'));
      if (folder === '_template') continue;
      expect(getGame(info.id), folder).toMatchObject({ folder, version: info.version });
    }
    expect(listGames().filter(g => !g.isCustom)).toHaveLength(folders.length - 1);
  });

  it('counts on the same SDK version in both copies', () => {
    expect(defaultSdk.version).toBe(platformSdk.version);
  });
});

describe('the version in an address', () => {
  it('knows a release name, and answers at once on a long made-up one', async () => {
    const { isRelease } = await import('../../src/games/registry.js');
    for (const good of ['1.0.0-3f9ab0c1d2', '1.4.0-dev.12-3f9ab0c1d2']) expect(isRelease(good)).toBe(true);
    for (const bad of ['', 'lib', '1.0.0', 'x-3f9ab0c1d2', '1.0.0-3F9AB0C1D2', `9.9.9${'0'.repeat(200)}-3f9ab0c1d2`]) expect(isRelease(bad)).toBe(false);
    const start = performance.now();
    for (let i = 0; i < 1000; i++) isRelease(`9.9.9${'0'.repeat(15_000)}`);
    expect(performance.now() - start).toBeLessThan(200);
  });
});
