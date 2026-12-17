import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createServerUpdater, updateChannel, REQUEST_FILE, STATUS_FILE } from '../../src/admin/server-update.js';

const RUNNING = 'a'.repeat(40);
const NEWER = 'b'.repeat(40);

export function fakeGithub({ sha = NEWER, version = '9.9.9', fail = false } = {}) {
  const calls = [];
  const fetchImpl = async url => {
    calls.push(String(url));
    if (fail) return new Response('rate limited', { status: 403 });
    if (String(url).includes('/actions/workflows/')) {
      return Response.json({ workflow_runs: [{ head_sha: sha, display_title: 'feat: shiny\nbody', updated_at: '2026-12-17T01:00:00Z', html_url: 'https://github.com/x/runs/1' }] });
    }
    if (new URL(url).hostname === 'raw.githubusercontent.com') return Response.json({ version });
    return new Response('nope', { status: 404 });
  };
  return { fetchImpl, calls };
}

describe('server updater', () => {
  let dir;
  beforeEach(async () => { dir = await fs.mkdtemp(path.join(os.tmpdir(), 'sh-update-')); });
  afterEach(() => fs.rm(dir, { recursive: true, force: true }));

  it('picks the channel from the image, with an override', () => {
    expect(updateChannel({})).toBe('main');
    expect(updateChannel({ BUILD_CHANNEL: 'dev' })).toBe('dev');
    expect(updateChannel({ BUILD_CHANNEL: 'dev', UPDATE_CHANNEL: 'main' })).toBe('main');
    expect(updateChannel({ BUILD_CHANNEL: 'weird' })).toBe('main');
  });

  it('reports an update when GitHub built a newer commit for its channel, and caches the answer', async () => {
    const gh = fakeGithub();
    let t = 0;
    const u = createServerUpdater({ dir, channel: 'dev', buildInfo: { version: '1.0.0', commit: RUNNING }, fetchImpl: gh.fetchImpl, now: () => t });
    const st = await u.status({ rooms: 2 });
    expect(st).toMatchObject({
      channel: 'dev', rooms: 2, updateAvailable: true, pending: null, host: null,
      running: { version: '1.0.0', commit: RUNNING },
      latest: { sha: NEWER, version: '9.9.9', title: 'feat: shiny' },
    });
    expect(gh.calls[0]).toContain('/workflows/docker-dev.yml/runs?branch=dev&status=success');
    await u.status();
    expect(gh.calls).toHaveLength(2);
    t = 6 * 60 * 1000;
    await u.status();
    expect(gh.calls).toHaveLength(4);
    await u.status({ refresh: true });
    expect(gh.calls).toHaveLength(6);
  });

  it('is up to date when GitHub has the same commit, and survives GitHub failing', async () => {
    const same = createServerUpdater({ dir, buildInfo: { version: '1', commit: NEWER }, fetchImpl: fakeGithub().fetchImpl });
    expect((await same.status()).updateAvailable).toBe(false);
    const down = createServerUpdater({ dir, buildInfo: { version: '1', commit: RUNNING }, fetchImpl: fakeGithub({ fail: true }).fetchImpl });
    const st = await down.status();
    expect(st.updateAvailable).toBe(false);
    expect(st.latest.error).toMatch(/403/);
  });

  it('writes the update request for the host and reads the host status back', async () => {
    const u = createServerUpdater({ dir, buildInfo: { version: '1', commit: RUNNING }, fetchImpl: fakeGithub().fetchImpl, now: () => Date.parse('2026-12-17T02:00:00Z') });
    const req = await u.request({ by: 'ada@example.com' });
    expect(req).toEqual({ requestedAt: '2026-12-17T02:00:00.000Z', by: 'ada@example.com', force: true });
    expect(JSON.parse(await fs.readFile(path.join(dir, REQUEST_FILE), 'utf8'))).toEqual(req);
    await fs.writeFile(path.join(dir, STATUS_FILE), JSON.stringify({ state: 'updated', message: 'small-hours is healthy', at: '2026-12-17T02:01:00Z' }));
    const st = await u.status();
    expect(st.pending).toEqual(req);
    expect(st.host).toMatchObject({ state: 'updated' });
  });
});
