import { describe, it, expect, afterEach, vi } from 'vitest';
// Imported before any variable is set, as in server.js, where .env is loaded after the imports.
import { notifyRoomCreated } from '../src/notifications/discord.js';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('discord room notification', () => {
  it('uses settings that are set after the module is imported', async () => {
    const fetchMock = vi.fn(async () => ({ ok: true, status: 204 }));
    vi.stubGlobal('fetch', fetchMock);
    vi.stubEnv('DISCORD_WEBHOOK_URL', 'https://discord.example.com/hook');
    vi.stubEnv('DOMAIN', 'games.example.com');

    await notifyRoomCreated('ABCD');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe('https://discord.example.com/hook');
    expect(options.method).toBe('POST');
    expect(JSON.parse(options.body).content).toContain('https://games.example.com/player/ABCD');
  });

  it('does not call fetch when DISCORD_WEBHOOK_URL is unset', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    vi.stubEnv('DISCORD_WEBHOOK_URL', undefined);

    await notifyRoomCreated('ABCD');

    expect(fetchMock).not.toHaveBeenCalled();
  });
});
