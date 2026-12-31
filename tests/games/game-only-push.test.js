// A push that only changes a game is released by games.yml and must not restart the server.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const listOf = (text, key) => text.match(new RegExp(`${key}:\\n((?: +[-#] .*\\n)+)`))[1].trim().split(/\n\s*/).filter(l => l[0] === '-').map(l => l.slice(2));

describe('a push with only games', () => {
  it('builds no server image, and is released by its own workflow', () => {
    for (const file of ['docker.yml', 'docker-dev.yml']) {
      expect(listOf(read(`.github/workflows/${file}`), 'paths-ignore')).toEqual(['web/**', '.github/workflows/web.yml', 'stats/**', '.github/workflows/stats.yml', 'games/**', '.trail/**']);
    }
    expect(listOf(read('.github/workflows/games.yml'), 'paths')).toEqual(expect.arrayContaining(['games/**', 'src/games/**', 'tests/games/**']));
  });

  it('is checked for new versions before it is merged, on both branches that release games', () => {
    expect(read('.github/workflows/version-check.yml')).toContain('  pull_request:\n    branches: [main, dev]\n');
    expect(read('.github/workflows/games.yml')).toContain('  push:\n    branches: [main, dev]\n');
  });

  it('needs a new server version only when a server is built', () => {
    const own = new RegExp(read('.github/workflows/version-check.yml').match(/own='(.*)'/)[1]);
    for (const path of ['games/card-sjuan/rules.js', 'web/site.js', '.github/workflows/web.yml', 'stats/server.js', '.github/workflows/stats.yml', '.trail/learnings/x.md']) expect(own.test(path), path).toBe(true);
    for (const path of ['src/games/sdk.js', 'src/stats/record.js', 'package.json', 'public/js/games.js', '.github/workflows/games.yml']) expect(own.test(path), path).toBe(false);
  });
});

describe('the versions to choose from in /admin', () => {
  const source = read('public/js/admin.js').match(/^function versionChoices[\s\S]*?^}/m)[0];
  const versionChoices = new Function(`${source}; return versionChoices;`)();
  const released = (...versions) => versions.map(version => ({ version, misfit: null }));

  it('marks only the newest version, which is used without a pin', () => {
    const back = versionChoices({ active: '1.0.0', pinned: '1.0.0', installed: ['1.0.0', '1.0.1'], bundled: '1.0.1', available: released('1.0.2', '1.0.1', '1.0.0'), newer: '1.0.2' });
    expect(back.map(c => [c.version, Boolean(c.newest)])).toEqual([['1.0.2', true], ['1.0.1', false]]);
    const older = versionChoices({ active: '1.0.2', installed: ['1.0.1'], bundled: '1.0.2', available: released('1.0.2', '1.0.1'), newer: null });
    expect(older.map(c => [c.version, Boolean(c.newest)])).toEqual([['1.0.1', false]]);
  });
});
