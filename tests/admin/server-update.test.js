import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createServerUpdater, updateChannel, updateNow, REQUEST_FILE, STATUS_FILE } from '../../src/admin/server-update.js';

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
    expect(gh.calls[0]).toContain('/workflows/docker-dev.yml/runs?status=success');
    await u.status();
    expect(gh.calls).toHaveLength(2);
    t = 6 * 60 * 1000;
    await u.status();
    expect(gh.calls).toHaveLength(4);
    await u.status({ refresh: true });
    expect(gh.calls).toHaveLength(6);
  });

  it('never offers an older version as an update', async () => {
    const offers = async (running, newest) => (await createServerUpdater({ dir, buildInfo: { version: running, commit: RUNNING }, fetchImpl: fakeGithub({ version: newest }).fetchImpl }).status()).updateAvailable;
    expect(await offers('2.62.0', '2.61.0')).toBe(false);
    expect(await offers('2.9.0', '2.10.0')).toBe(true);
    expect(await offers('2.62.0', '2.62.0')).toBe(true);   // same version, another commit
  });

  it('looks at main builds only for production, and both images know which one they are', async () => {
    const gh = fakeGithub();
    await createServerUpdater({ dir, channel: 'main', buildInfo: { version: '1.0.0', commit: RUNNING }, fetchImpl: gh.fetchImpl }).status();
    expect(gh.calls[0]).toContain('/workflows/docker.yml/runs?branch=main&status=success');
    for (const [file, channel] of [['Dockerfile', 'main'], ['Dockerfile.dev', 'dev']]) {
      const text = await fs.readFile(new URL(`../../${file}`, import.meta.url), 'utf8');
      expect(text).toMatch(new RegExp(`^ARG BUILD_CHANNEL=${channel}\\nENV BUILD_CHANNEL=\\$BUILD_CHANNEL$`, 'm'));
    }
  });

  it('is up to date when GitHub has the same commit, and survives GitHub failing', async () => {
    const same = createServerUpdater({ dir, buildInfo: { version: '1', commit: NEWER }, fetchImpl: fakeGithub().fetchImpl });
    expect((await same.status()).updateAvailable).toBe(false);
    const down = createServerUpdater({ dir, buildInfo: { version: '1', commit: RUNNING }, fetchImpl: fakeGithub({ fail: true }).fetchImpl });
    const st = await down.status();
    expect(st.updateAvailable).toBe(false);
    expect(st.latest.error).toMatch(/403/);
  });

  it('knows when the host failed or never picked the request up', async () => {
    let t = Date.parse('2026-12-17T02:00:00.900Z');
    const u = createServerUpdater({ dir, buildInfo: { version: '1', commit: RUNNING }, fetchImpl: fakeGithub().fetchImpl, now: () => t });
    const host = (state, at) => fs.writeFile(path.join(dir, STATUS_FILE), JSON.stringify({ state, at }));
    await host('failed', '2026-12-17T01:00:00Z');   // an older failure says nothing
    const req = await u.request();
    expect(await u.gaveUp(req)).toBe(false);
    t += 5 * 60 * 1000;
    expect(await u.gaveUp(req)).toBe(true);         // still lying there
    await fs.rm(path.join(dir, REQUEST_FILE));
    expect(await u.gaveUp(req)).toBe(false);        // picked up: a slow download
    await host('failed', '2026-12-17T02:00:00Z');
    expect(await u.gaveUp(req)).toBe(true);
  });

  it('lets rooms open again when the update failed', async () => {
    const pauses = [];
    await updateNow({ request: async () => ({}), gaveUp: async () => true }, { pauseNewRooms: ms => pauses.push(ms) }, { checkMs: 5 });
    await vi.waitFor(() => expect(pauses).toEqual([10 * 60 * 1000, 0]));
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
