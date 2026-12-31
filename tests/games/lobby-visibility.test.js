import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import express from 'express';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  getLobbyVisibilityOverrides,
  isGameVisibleInLobby,
  setGameLobbyVisibility,
  resetVisibilityCacheForTest,
} from '../../src/games/visibility.js';
import { publicGames, getGame } from '../../src/games/registry.js';
import { renderGamePage } from '../../src/games/client.js';
import { Room } from '../../src/session/room.js';
import { setupAdminRoutes } from '../../src/transport/admin-routes.js';
import { setSessionCookie } from '../../src/auth/oidc.js';

describe('Lobby game visibility overrides', () => {
  let tmpDir;
  let visFile;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sh-vis-'));
    visFile = path.join(tmpDir, 'lobby-visibility.json');
    resetVisibilityCacheForTest({});
  });

  afterEach(async () => {
    resetVisibilityCacheForTest({});
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('hides a built-in game from publicGames() while keeping getGame() intact', async () => {
    expect(publicGames().some(g => g.type === 'quiz')).toBe(true);
    await setGameLobbyVisibility('quiz', false, visFile);
    expect(publicGames().some(g => g.type === 'quiz')).toBe(false);
    expect(getGame('quiz')).toBeDefined();

    await setGameLobbyVisibility('quiz', null, visFile);
    expect(publicGames().some(g => g.type === 'quiz')).toBe(true);
    expect(isGameVisibleInLobby({ id: 'hilow', hidden: true })).toBe(false);
    // smallhours dev and bench show the one game they are about, on a development server only
    expect(isGameVisibleInLobby({ id: 'hilow', hidden: true }, {}, { GAMES_SHOW: 'hilow' }, true)).toBe(true);
    expect(isGameVisibleInLobby({ id: 'uno', hidden: true }, {}, { GAMES_SHOW: 'hilow' }, true)).toBe(false);
    expect(isGameVisibleInLobby({ id: 'hilow', hidden: true }, {}, { GAMES_SHOW: 'hilow' }, false)).toBe(false);

    const room = new Room('TEST');
    room.addPlayer('P1');
    expect(room.availableGames().some(g => g.type === 'sensor-lab')).toBe(false);
    await setGameLobbyVisibility('sensor-lab', true, visFile);
    expect(room.availableGames().some(g => g.type === 'sensor-lab')).toBe(true);
  });

  it('keeps the old overrides in memory when the file cannot be written', async () => {
    resetVisibilityCacheForTest({ shithead: false });
    const blocker = path.join(tmpDir, 'not-a-folder');
    await fs.writeFile(blocker, '');
    await expect(
      setGameLobbyVisibility('card-palace', true, path.join(blocker, 'lobby-visibility.json'), ['shithead'])
    ).rejects.toThrow();
    expect(getLobbyVisibilityOverrides()).toEqual({ shithead: false });

    // A failed write does not block the next one
    await setGameLobbyVisibility('quiz', false, visFile);
    expect(getLobbyVisibilityOverrides()).toEqual({ shithead: false, quiz: false });
  });

  it('keeps both changes when two are saved at the same time', async () => {
    await Promise.all([
      setGameLobbyVisibility('quiz', false, visFile),
      setGameLobbyVisibility('sensor-lab', true, visFile),
    ]);
    const expected = { quiz: false, 'sensor-lab': true };
    expect(getLobbyVisibilityOverrides()).toEqual(expected);
    expect(JSON.parse(await fs.readFile(visFile, 'utf8')).overrides).toEqual(expected);
  });

  it('applies admin guardrail for dev-* / status:dev / GAMES_DEFAULT_HIDDEN and honors legacy alias keys in lobby-visibility.json', async () => {
    // Saved override under legacy ID ('shithead') applies to renamed game ('card-palace' with alias 'shithead')
    resetVisibilityCacheForTest({ shithead: false });
    expect(publicGames().some(g => g.type === 'card-palace')).toBe(false);

    // Updating via canonical ID clears old alias keys
    await setGameLobbyVisibility('card-palace', true, visFile, ['shithead', 'palace']);
    expect(publicGames().some(g => g.type === 'card-palace')).toBe(true);
    const saved = JSON.parse(await fs.readFile(visFile, 'utf8'));
    expect(saved.overrides['card-palace']).toBe(true);
    expect(saved.overrides.shithead).toBeUndefined();

    // dev-status or dev-* folder games default to hidden unless explicitly enabled in /admin
    const devGame = { id: 'dev-prototype', folder: 'dev-prototype', status: 'dev' };
    expect(isGameVisibleInLobby(devGame)).toBe(false);
    await setGameLobbyVisibility('dev-prototype', true, visFile);
    expect(isGameVisibleInLobby(devGame)).toBe(true);

    // GAMES_DEFAULT_HIDDEN=1 hides any unapproved game until explicitly enabled in /admin
    const prevEnv = process.env.GAMES_DEFAULT_HIDDEN;
    process.env.GAMES_DEFAULT_HIDDEN = '1';
    try {
      resetVisibilityCacheForTest({});
      expect(isGameVisibleInLobby({ id: 'card-new', hidden: false })).toBe(false);
      resetVisibilityCacheForTest({ 'card-new': true });
      expect(isGameVisibleInLobby({ id: 'card-new', hidden: false })).toBe(true);
    } finally {
      if (prevEnv === undefined) delete process.env.GAMES_DEFAULT_HIDDEN;
      else process.env.GAMES_DEFAULT_HIDDEN = prevEnv;
    }
  });

  it('exposes PATCH /admin/api/lobby-visibility/:id behind admin session auth', async () => {
    const app = express();
    setupAdminRoutes(app, undefined, { visibilityFile: visFile });
    let server;
    const baseUrl = await new Promise(resolve => {
      server = app.listen(0, () => resolve(`http://127.0.0.1:${server.address().port}`));
    });
    try {
      const unauth = await fetch(`${baseUrl}/admin/api/lobby-visibility/quiz`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ visible: false }),
      });
      expect(unauth.status).toBe(401);

      // Fill renderGamePage()'s fragmentCache while quiz is still visible.
      const tpl = '<!-- game-catalog --><!-- game-styles --><!-- game-sections --><!-- game-scripts -->';
      expect(renderGamePage(tpl, 'phone')).toContain('"type":"quiz"');

      const cookies = [];
      setSessionCookie({ headers: {}, secure: false }, { append: (_k, v) => cookies.push(v) }, { sub: 'u1', email: 'a@b.se' });
      const cookie = cookies[0].split(';')[0];
      const authRes = await fetch(`${baseUrl}/admin/api/lobby-visibility/quiz`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ visible: false }),
      });
      expect(authRes.status).toBe(200);
      const data = await authRes.json();
      expect(data.visibleInLobby).toBe(false);

      // Toggling visibility must invalidate renderGamePage()'s fragmentCache immediately.
      expect(renderGamePage(tpl, 'phone')).not.toContain('"type":"quiz"');
    } finally {
      await setGameLobbyVisibility('quiz', null, visFile);
      await new Promise(resolve => server.close(resolve));
    }
  });
});
