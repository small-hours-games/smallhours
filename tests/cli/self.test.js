import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { main } from '../../cli/src/main.js';
import { isNewer, notice } from '../../cli/src/self.js';

let tmp, io, out, err, ran, installed;
const aur = version => async () => Response.json({ results: [{ Version: `${version}-1` }] });

beforeEach(async () => {
  tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'sh-cli-self-'));
  out = []; err = []; ran = []; installed = '0.1.1';
  io = {
    out: s => out.push(s), err: s => err.push(s), env: { SMALLHOURS_CONFIG_DIR: tmp }, version: '0.1.1',
    root: '/usr/lib/smallhours-dev', fetch: aur('0.10.0'), installedVersion: async () => installed,
    run: async (cmd, args) => { ran.push([cmd, ...args].join(' ')); installed = '0.10.0'; return 0; },
  };
});
afterEach(() => fs.rm(tmp, { recursive: true }));

describe('smallhours update', () => {
  it('compares versions as numbers', () => {
    expect([isNewer('0.10.0', '0.9.9'), isNewer('0.9.9', '0.10.0'), isNewer('1.0.0', '1.0.0')]).toEqual([true, false, false]);
  });

  it('installs the Arch package with yay, and says what it became', async () => {
    expect(await main(['update'], io)).toBe(0);
    expect(ran).toEqual(['yay -S smallhours-dev']);
    expect(out.at(-1)).toContain('0.1.1 → 0.10.0');
  });

  it('takes paru without yay, and explains itself without both', async () => {
    const run = io.run;
    io.run = async (cmd, args) => (cmd === 'yay' ? null : run(cmd, args));
    expect(await main(['update', '--yes'], io)).toBe(0);
    expect(ran).toEqual(['paru -S smallhours-dev --noconfirm']);
    installed = '0.1.1';
    io.run = async () => null;
    expect(await main(['update'], io)).toBe(1);
    expect(err.at(-1)).toContain('aur.archlinux.org');
  });

  it('never says updated when it is not', async () => {
    io.run = async () => 0;   // yay had nothing to do
    expect(await main(['update'], io)).toBe(1);
    io.run = async () => 1;   // stopped by the person
    expect(await main(['update'], io)).toBe(1);
    expect(out.join()).not.toContain('Updated');
  });

  it('changes nothing with --check, when it is the newest, or in a clone', async () => {
    expect(await main(['update', '--check'], io)).toBe(0);
    io.version = '0.10.0';
    expect(await main(['update'], io)).toBe(0);
    io.version = '0.1.1';
    io.root = path.resolve('cli');
    io.fetch = async () => Response.json([{ ref: 'refs/tags/cli-v0.9.0' }, { ref: 'refs/tags/cli-v0.10.0' }]);
    expect(await main(['update'], io)).toBe(1);
    expect(out.join('\n')).toMatch(/newest 0\.10\.0[^]*git -C/);
    expect(ran).toEqual([]);
  });

  it('never updates a server by accident', async () => {
    for (const argv of [['update', '--server-login', 'smallhours.se'], ['update', '--force'], ['update', 'servr']]) {
      expect(await main(argv, io)).toBe(2);
      expect(err.at(-1)).toContain('update server');
    }
    expect(ran).toEqual([]);
  });
});

describe('the note about a newer version', () => {
  const day = 24 * 60 * 60 * 1000;
  it('comes at most once a day', async () => {
    await notice(io, day * 10);
    await notice(io, day * 10 + 5);
    expect(err).toHaveLength(1);
    expect(err[0]).toContain('0.10.0 is out');
    await notice(io, day * 11 + 5);
    expect(err).toHaveLength(2);
  });

  it('is silent when switched off, offline or up to date', async () => {
    await notice({ ...io, env: { ...io.env, SMALLHOURS_NO_UPDATE_CHECK: '1' } });
    await notice({ ...io, fetch: async () => { throw new Error('offline'); } }, day);
    await notice({ ...io, version: '0.10.0' }, day * 3);
    expect(err).toEqual([]);
  });
});
