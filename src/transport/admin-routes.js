// Small Hours - /admin Portal & OIDC Routes

import { BUILD_INFO } from '../version.js';
import { sendPage } from '../dev-look.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import defaultManager from '../session/manager.js';
import { parseUserAgent } from './device-info.js';
import {
  isOidcConfigured,
  getAdminSession,
  requireAdminSession,
  buildLoginRedirect,
  handleOidcCallback,
  getCallbackReturnTo,
  clearAdminCookies,
} from '../auth/oidc.js';
import { getVoiceStatus, testVoice } from '../fetcher/cached-narration.js';
import { createApiKey, listApiKeys, revokeApiKey } from '../auth/api-keys.js';
import {
  loadCustomGames,
  saveCustomGame,
  deleteCustomGame,
  getCustomGameSpec,
} from '../games/custom-store.js';
import {
  isBuiltInGame,
  getGame,
  registerDynamicGame,
  unregisterDynamicGame,
  listGames,
  bumpCatalogVersion,
} from '../games/registry.js';
import { isGameVisibleInLobby, isGameDefaultHidden, setGameLobbyVisibility } from '../games/visibility.js';
import { resolveGamesDirs } from '../games/paths.js';
import { parsePotConfig, makePotRoom, potAdminState, getPotGames } from '../pot/pot-room.js';
import { mountPotActions } from './pot-routes.js';
import { rateLimit } from './rate-limit.js';
import { setupStatsRoutes } from './stats-routes.js';
import { getPotStore } from '../pot/store.js';
import { DEFAULT_BANK_PCT, MIN_POT_PLAYERS } from '../pot/payout.js';
import { defaultLobbyMusicStore, defaultGameMusicManager } from '../music/lobby-store.js';
import { defaultLobbyIdleStore } from '../music/lobby-idle.js';
import { getGamePackages } from '../games/packages.js';
import { getServerUpdater, activityFrom, updateNow } from '../admin/server-update.js';

const PUBLIC_DIR = fileURLToPath(new URL('../../public', import.meta.url));

/** The pages of /admin, as in public/js/admin/. Everything else under /admin/ is not a page (api, login, stats-ui). */
export const ADMIN_PAGES = new Set(['overview', 'rooms', 'games', 'music', 'quiz', 'statistics', 'pots', 'developers', 'server']);

/** Where to go after the login: the admin page that was asked for, never another site or another part of this one. */
export function adminAddress(next) {
  try {
    const url = new URL(String(next || ''), 'http://here');
    const page = url.pathname.split('/')[2];
    const known = url.pathname === '/dashboard' || url.pathname === '/admin' || (url.pathname.startsWith('/admin/') && ADMIN_PAGES.has(page));
    if (url.origin === 'http://here' && known) return url.pathname + url.search;
  } catch { /* not an address */ }
  return '/admin';
}

function unconfiguredHtml() {
  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Small Hours Admin — OIDC Setup</title>
<style>body{font-family:system-ui,sans-serif;background:#0f172a;color:#e2e8f0;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px}
.card{max-width:520px;background:#1e293b;border:1px solid #334155;border-radius:16px;padding:28px}
code{background:#0f172a;padding:2px 6px;border-radius:6px;font-size:13px;color:#38bdf8}
h1{margin-top:0;font-size:20px}</style></head>
<body><div class="card">
<h1>OIDC Login Not Configured</h1>
<p>Set <code>OIDC_ISSUER</code> and <code>OIDC_CLIENT_ID</code> (plus optional <code>OIDC_CLIENT_SECRET</code>, <code>OIDC_ALLOWED_EMAILS</code>, and <code>ADMIN_SESSION_SECRET</code>) in <code>.env</code> to enable <code>/admin</code>.</p>
<p style="opacity:.75;font-size:13px">Redirect URI: <code>/admin/callback</code></p>
</div></body></html>`;
}

function buildTablesSnapshot(manager) {
  const now = Date.now();
  const tables = [];
  let activeGameCount = 0;
  let lobbyCount = 0;
  let humanPlayerCount = 0;
  let connectedPlayerCount = 0;
  let botCount = 0;
  let hostDisplayCount = 0;
  let observerCount = 0;

  for (const [code, room] of manager.rooms) {
    const conns = manager.wsControls?.getRoomConnections?.(code) || { hosts: [], observers: [] };
    const gameEntry = room.game?.definition || null;
    const gameState = room.game?.state || null;
    const status = room.game ? 'in_game' : room.votingActive ? 'voting' : 'lobby';

    if (room.game) activeGameCount += 1;
    else lobbyCount += 1;

    const players = [];
    for (const [playerId, p] of room.players) {
      humanPlayerCount += 1;
      if (p.connected) connectedPlayerCount += 1;
      players.push({
        playerId,
        username: p.username,
        avatar: p.avatar,
        connected: Boolean(p.connected),
        ready: Boolean(p.ready),
        sessionScore: Number(p.sessionScore || 0),
        lastSeen: p.lastSeen || room.lastActivity,
        device: p.device || parseUserAgent(''),
      });
    }

    players.sort((a, b) => {
      if (a.connected !== b.connected) return a.connected ? -1 : 1;
      return a.username.localeCompare(b.username);
    });

    const bots = (room.bots || []).map(b => ({
      playerId: b.playerId,
      username: b.username,
      avatar: b.avatar,
    }));
    botCount += bots.length;

    const hosts = conns.hosts || [];
    hostDisplayCount += hosts.length;

    const observers = conns.observers?.length
      ? conns.observers
      : [...(room.observers?.entries() || [])].map(([observerId, o]) => ({
        observerId,
        username: o.username,
        connectedAt: o.lastSeen || null,
        device: parseUserAgent(''),
      }));
    observerCount += Math.max(observers.length, room.observers?.size || 0);

    tables.push({
      code,
      createdAt: room.createdAt,
      lastActivity: room.lastActivity,
      idleMs: Math.max(0, now - (room.lastActivity || now)),
      language: room.language || 'en',
      status,
      game: room.game
        ? {
          type: room.gameType || 'unknown',
          label: gameEntry?.label || room.gameType || 'Game',
          icon: gameEntry?.icon || '🎮',
          phase: gameState?.phase || null,
          round: Number.isFinite(gameState?.round) ? gameState.round : null,
        }
        : null,
      hosts,
      players,
      bots,
      observers,
    });
  }

  tables.sort((a, b) => {
    if ((a.status === 'in_game') !== (b.status === 'in_game')) {
      return a.status === 'in_game' ? -1 : 1;
    }
    return (b.lastActivity || 0) - (a.lastActivity || 0);
  });

  return {
    summary: {
      tableCount: tables.length,
      activeGameCount,
      lobbyCount,
      humanPlayerCount,
      connectedPlayerCount,
      botCount,
      hostDisplayCount,
      observerCount,
    },
    tables,
    generatedAt: now,
  };
}

export function setupAdminRoutes(app, manager = defaultManager, { lobbyMusicStore = defaultLobbyMusicStore, gameMusicManager = defaultGameMusicManager, lobbyIdleStore = defaultLobbyIdleStore, serverUpdater = getServerUpdater(), gamePackages = getGamePackages(), visibilityFile } = {}) {
  setupStatsRoutes(app);   // first: no page address below may catch these
  const pageLimiter = rateLimit({ windowMs: 60 * 1000, max: 60 });
  const loginLimiter = rateLimit({ windowMs: 60 * 1000, max: 30 });

  // One page for the whole admin area; public/js/admin/shell.js shows what the address asks for.
  app.get([...ADMIN_PAGES].flatMap(id => [`/admin/${id}`, `/admin/${id}/*rest`]).concat('/admin'), pageLimiter, (req, res) => {
    if (!getAdminSession(req)) {
      if (!isOidcConfigured()) return res.status(503).type('html').send(unconfiguredHtml());
      return res.redirect(`/admin/login?next=${encodeURIComponent(req.originalUrl)}`);
    }
    sendPage(res, path.join(PUBLIC_DIR, 'admin.html'), { version: BUILD_INFO.version });
  });
  // Where the live rooms were before they moved into /admin
  app.get('/dashboard', (_req, res) => res.redirect('/admin/rooms'));

  app.get('/admin/login', loginLimiter, async (req, res) => {
    if (!isOidcConfigured()) {
      return res.status(503).type('html').send(unconfiguredHtml());
    }
    try {
      const target = await buildLoginRedirect(req, res, { returnTo: adminAddress(req.query?.next) });
      res.redirect(target);
    } catch (err) {
      res.status(502).type('text').send(`OIDC login error: ${err.message}`);
    }
  });

  app.get('/admin/callback', loginLimiter, async (req, res) => {
    if (!isOidcConfigured()) {
      return res.status(503).send('OIDC is not configured');
    }
    try {
      await handleOidcCallback(req, res);
      res.redirect(getCallbackReturnTo(req, '/admin'));
    } catch (err) {
      // Text, never HTML: the message can come from the address (error_description).
      res.status(403).type('text').send(`OIDC callback rejected: ${err.message}`);
    }
  });

  app.post('/admin/logout', (req, res) => {
    clearAdminCookies(req, res);
    res.json({ ok: true });
  });

  app.get('/admin/api/me', requireAdminSession, (req, res) => {
    res.json({ user: req.adminUser, oidcConfigured: isOidcConfigured() });
  });

  app.get('/admin/api/tables', requireAdminSession, (_req, res) => {
    res.json(buildTablesSnapshot(manager));
  });

  app.post('/admin/api/tables/:code/close', requireAdminSession, (req, res) => {
    const code = String(req.params.code || '').toUpperCase();
    if (manager.wsControls?.closeRoom) {
      const result = manager.wsControls.closeRoom(code);
      if (!result.ok) return res.status(result.status || 404).json({ error: result.error });
      return res.json(result);
    }
    const room = manager.getRoom(code);
    if (!room) return res.status(404).json({ error: 'Table not found' });
    room.endGame?.();
    manager.removeRoom(code);
    res.json({ ok: true, code });
  });

  app.post('/admin/api/tables/:code/players/:playerId/kick', requireAdminSession, (req, res) => {
    const code = String(req.params.code || '').toUpperCase();
    const playerId = String(req.params.playerId || '');
    if (manager.wsControls?.kickPlayer) {
      const result = manager.wsControls.kickPlayer(code, playerId);
      if (!result.ok) return res.status(result.status || 404).json({ error: result.error });
      return res.json(result);
    }
    const room = manager.getRoom(code);
    if (!room) return res.status(404).json({ error: 'Table not found' });
    const player = room.players.get(playerId);
    if (!player) return res.status(404).json({ error: 'Player not found' });
    const username = player.username;
    room.removePlayer(playerId);
    res.json({ ok: true, code, playerId, username });
  });

  app.get('/admin/api/keys', requireAdminSession, async (_req, res) => {
    const keys = await listApiKeys();
    res.json({ keys });
  });

  app.post('/admin/api/keys', requireAdminSession, express.json(), async (req, res) => {
    const { name, scopes } = req.body || {};
    const { record, rawKey } = await createApiKey({
      name,
      scopes,
      ownerSub: req.adminUser.sub,
      ownerEmail: req.adminUser.email,
    });
    res.status(201).json({ key: record, secret: rawKey });
  });

  app.delete('/admin/api/keys/:id', requireAdminSession, async (req, res) => {
    const revoked = await revokeApiKey(req.params.id);
    if (!revoked) return res.status(404).json({ error: 'API key not found' });
    res.json({ key: revoked });
  });

  app.get('/admin/api/games', requireAdminSession, async (_req, res) => {
    const custom = (await loadCustomGames()).map(spec => {
      const live = getGame(spec.id);
      return {
        ...spec,
        visibleInLobby: live ? isGameVisibleInLobby(live) : false,
      };
    });
    const builtIn = listGames().filter(g => !g.isCustom).map(g => ({
      id: g.id,
      label: g.label,
      version: g.version,
      icon: g.icon,
      category: g.category || 'party',
      folder: g.folder || g.id,
      aliases: g.aliases || [],
      status: g.status || (g.category === 'dev' ? 'dev' : g.hidden ? 'no-ui' : 'ready'),
      min: g.min,
      max: g.max,
      builtIn: true,
      defaultHidden: isGameDefaultHidden(g),
      visibleInLobby: isGameVisibleInLobby(g),
    }));
    res.json({ custom, builtIn, gamesDirs: resolveGamesDirs() });
  });

  app.patch('/admin/api/lobby-visibility/:id', requireAdminSession, express.json(), async (req, res) => {
    const game = getGame(req.params.id);
    if (!game) return res.status(404).json({ error: 'Game not found' });
    const visible = req.body?.visible === null ? null : Boolean(req.body?.visible);
    await setGameLobbyVisibility(game.id, visible, visibilityFile, { aliases: game.aliases || [] });
    bumpCatalogVersion();
    res.json({ id: game.id, visibleInLobby: isGameVisibleInLobby(game) });
  });

  // Released game versions. A request names a game and a version, never an address.
  app.get('/admin/api/game-versions', requireAdminSession, async (req, res) => {
    try {
      res.json(await gamePackages.list({ refresh: req.query.refresh === '1' }));
    } catch (err) {
      res.status(500).json({ error: `Cannot read the installed games: ${err.message}` });
    }
  });
  const changeVersion = change => async (req, res) => {
    try {
      const result = await change(String(req.params.id), String(req.body?.version || ''));
      res.status(result.ok ? 200 : 409).json(result);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  };
  app.post('/admin/api/game-versions/:id/install', requireAdminSession, express.json(), changeVersion((id, version) => gamePackages.install(id, version)));
  app.put('/admin/api/game-versions/:id/pin', requireAdminSession, express.json(), changeVersion((id, version) => gamePackages.pin(id, version)));
  app.delete('/admin/api/game-versions/:id/pin', requireAdminSession, changeVersion(id => gamePackages.unpin(id)));

  app.post('/admin/api/games', requireAdminSession, express.json(), async (req, res) => {
    const builtInIds = new Set(listGames().filter(g => !g.isCustom).map(g => g.id));
    const saved = await saveCustomGame(req.body, undefined, { builtInIds });
    if (!saved.ok) return res.status(400).json({ error: saved.error });
    if (saved.spec.enabled) registerDynamicGame(saved.definition);
    else unregisterDynamicGame(saved.spec.id);
    res.status(201).json({ game: saved.spec });
  });

  app.patch('/admin/api/games/:id', requireAdminSession, express.json(), async (req, res) => {
    const existing = await getCustomGameSpec(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Custom game not found' });
    const merged = { ...existing, ...req.body, id: existing.id };
    const builtInIds = new Set(listGames().filter(g => !g.isCustom).map(g => g.id));
    const saved = await saveCustomGame(merged, undefined, { builtInIds });
    if (!saved.ok) return res.status(400).json({ error: saved.error });
    if (saved.spec.enabled) registerDynamicGame(saved.definition);
    else unregisterDynamicGame(saved.spec.id);
    res.json({ game: saved.spec });
  });

  app.delete('/admin/api/games/:id', requireAdminSession, async (req, res) => {
    if (isBuiltInGame(req.params.id)) return res.status(400).json({ error: 'Cannot delete built-in game' });
    const removed = await deleteCustomGame(req.params.id);
    unregisterDynamicGame(req.params.id);
    if (!removed) return res.status(404).json({ error: 'Custom game not found' });
    res.json({ ok: true });
  });

  // --- Pot rooms: play for money (see src/pot/). Full Swish numbers only leave the server here. ---


  app.get('/admin/api/pots', requireAdminSession, (_req, res) => {
    try {
      const rooms = [...manager.rooms.values()].filter(r => r.pot).map(r => potAdminState(r));
      res.json({
        rooms,
        history: getPotStore().listPots(20),
        defaults: { payee: process.env.POT_SWISH_NUMBER || '', bankPct: DEFAULT_BANK_PCT, games: getPotGames(), minPlayers: MIN_POT_PLAYERS },
      });
    } catch (err) {
      res.status(500).json({ error: `Pot store: ${err.message}` });
    }
  });

  app.post('/admin/api/pots', requireAdminSession, express.json(), (req, res) => {
    const parsed = parsePotConfig(req.body || {});
    if (!parsed.ok) return res.status(400).json({ error: parsed.error });
    let room;
    try {
      room = manager.createRoom();
    } catch (err) {
      return res.status(err.status || 500).json({ error: err.message });
    }
    try {
      makePotRoom(room, parsed.config, { createdBy: req.adminUser?.email || req.adminUser?.sub });
    } catch (err) {
      manager.removeRoom(room.code);
      return res.status(500).json({ error: `Pot store: ${err.message}` });
    }
    res.status(201).json({ code: room.code, hostUrl: `/host/${room.code}`, pot: potAdminState(room) });
  });

  mountPotActions(app, '/admin/api/pots', { manager, auth: () => true, before: [requireAdminSession] });

  // --- Lobby music playlist, reordering, chunked uploads, and live TV broadcast ---

  const broadcastLobbyMusic = (tracks, { restart = false } = {}) => {
    const activeUrls = tracks.filter(t => t.enabled).map(t => t.url);
    return manager.wsControls?.broadcastHosts?.({
      type: 'LOBBY_MUSIC_UPDATED',
      tracks: activeUrls,
      restart: Boolean(restart),
    }) || 0;
  };

  // Empty-lobby etiquette: lower the lobby music after N quiet minutes (off by default)
  // Server version vs. the newest image built on GitHub, and the "Update Server" request.
  app.get('/admin/api/update', requireAdminSession, async (req, res) => {
    res.json(await serverUpdater.status({ ...activityFrom(manager), refresh: req.query.refresh === '1' }));
  });

  app.post('/admin/api/update', requireAdminSession, async (req, res) => {
    const u = req.adminUser || {};
    const by = u.email || u.name || u.sub || 'admin';
    try {
      res.status(202).json({ ok: true, ...await updateNow(serverUpdater, manager, { by }) });
    } catch (err) {
      res.status(500).json({ error: `Could not request the update: ${err.message}` });
    }
  });

  // The quiz narrator: which voice is working, and a button to try it now.
  app.get('/admin/api/voice', requireAdminSession, (_req, res) => res.json(getVoiceStatus()));
  app.post('/admin/api/voice/test', requireAdminSession, async (_req, res) => {
    try {
      res.json(await testVoice());
    } catch (err) {
      console.warn('[admin] voice test failed:', err.message);
      res.status(500).json({ error: 'The voice test failed' });
    }
  });

  app.get('/admin/api/lobby-idle', requireAdminSession, (_req, res) => res.json(lobbyIdleStore.get()));

  app.put('/admin/api/lobby-idle', requireAdminSession, express.json(), async (req, res) => {
    try {
      const idle = await lobbyIdleStore.set(req.body || {});
      manager.wsControls?.broadcastHosts?.({ type: 'LOBBY_IDLE_UPDATED', idle });
      res.json(idle);
    } catch (err) {
      res.status(500).json({ error: err.message || 'Could not save' });
    }
  });

  app.get('/admin/api/lobby-music', requireAdminSession, async (_req, res) => {
    try {
      const tracks = await lobbyMusicStore.listTracks();
      res.json({ tracks, activeCount: tracks.filter(t => t.enabled).length });
    } catch (err) {
      res.status(500).json({ error: err.message || 'Could not load lobby music' });
    }
  });

  app.put('/admin/api/lobby-music', requireAdminSession, express.json(), async (req, res) => {
    if (!Array.isArray(req.body?.tracks)) {
      return res.status(400).json({ error: 'tracks array is required' });
    }
    try {
      const tracks = await lobbyMusicStore.saveConfig(req.body.tracks);
      broadcastLobbyMusic(tracks, { restart: false });
      res.json({ tracks, activeCount: tracks.filter(t => t.enabled).length });
    } catch (err) {
      res.status(500).json({ error: err.message || 'Could not save lobby music' });
    }
  });

  app.post('/admin/api/lobby-music/uploads', requireAdminSession, express.json(), async (req, res) => {
    try {
      const result = await lobbyMusicStore.startUpload(req.body || {});
      if (!result.ok) return res.status(result.status || 400).json({ error: result.error });
      res.status(201).json({ uploadId: result.uploadId, chunkSize: result.chunkSize });
    } catch (err) {
      res.status(500).json({ error: err.message || 'Could not start upload' });
    }
  });

  const UPLOAD_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  app.put(
    '/admin/api/lobby-music/uploads/:uploadId',
    requireAdminSession,
    express.raw({ type: () => true, limit: '4mb' }),
    async (req, res) => {
      try {
        const uploadId = String(req.params.uploadId || '');
        if (!UPLOAD_ID_RE.test(uploadId)) {
          return res.status(404).json({ error: 'Upload session not found or expired' });
        }
        if (!Buffer.isBuffer(req.body)) {
          return res.status(400).json({ error: 'Binary audio chunk required' });
        }
        const offsetHeader = req.get('X-Chunk-Offset');
        const offset = typeof offsetHeader === 'string' && offsetHeader.trim() !== '' ? Number(offsetHeader) : NaN;
        const result = await lobbyMusicStore.appendUploadChunk(uploadId, offset, req.body);
        if (!result.ok) return res.status(result.status || 400).json({ error: result.error });
        res.json({ receivedBytes: result.receivedBytes });
      } catch (err) {
        res.status(500).json({ error: err.message || 'Could not append upload chunk' });
      }
    }
  );

  app.post('/admin/api/lobby-music/uploads/:uploadId/finish', requireAdminSession, async (req, res) => {
    try {
      const uploadId = String(req.params.uploadId || '');
      if (!UPLOAD_ID_RE.test(uploadId)) {
        return res.status(404).json({ error: 'Upload session not found or expired' });
      }
      const result = await lobbyMusicStore.finishUpload(uploadId);
      if (!result.ok) return res.status(result.status || 400).json({ error: result.error });
      broadcastLobbyMusic(result.tracks, { restart: false });
      res.status(201).json({
        track: result.track,
        tracks: result.tracks,
        activeCount: result.tracks.filter(t => t.enabled).length,
        xingNormalized: result.xingNormalized,
        xingWarning: result.xingWarning,
      });
    } catch (err) {
      res.status(500).json({ error: err.message || 'Could not finalize upload' });
    }
  });

  app.delete('/admin/api/lobby-music/uploads/:uploadId', requireAdminSession, async (req, res) => {
    try {
      const uploadId = String(req.params.uploadId || '');
      if (!UPLOAD_ID_RE.test(uploadId)) {
        return res.json({ ok: true });
      }
      await lobbyMusicStore.abortUpload(uploadId);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err.message || 'Could not abort upload' });
    }
  });

  app.post('/admin/api/lobby-music/restart', requireAdminSession, async (_req, res) => {
    try {
      const tracks = await lobbyMusicStore.listTracks();
      const notifiedHosts = broadcastLobbyMusic(tracks, { restart: true });
      res.json({ ok: true, notifiedHosts });
    } catch (err) {
      res.status(500).json({ error: err.message || 'Could not restart lobby music' });
    }
  });

  app.delete('/admin/api/lobby-music/:id', requireAdminSession, async (req, res) => {
    try {
      const result = await lobbyMusicStore.deleteUpload(req.params.id);
      if (!result.ok) return res.status(result.status || 400).json({ error: result.error });
      broadcastLobbyMusic(result.tracks, { restart: false });
      res.json({
        ok: true,
        tracks: result.tracks,
        activeCount: result.tracks.filter(t => t.enabled).length,
      });
    } catch (err) {
      res.status(500).json({ error: err.message || 'Could not delete track' });
    }
  });

  // --- Per-game music playlists, existing-song assignment, chunked uploads, and live TV sync ---

  function resolveGameMusicTarget(rawScope) {
    const clean = String(rawScope || '').trim();
    if (!clean || clean === '_default' || clean === 'default' || clean === 'quiz-card') {
      const store = gameMusicManager.getStore('_default');
      return { scope: '_default', label: 'Default / Shared (Quiz & Cards)', icon: '🎵', game: null, store };
    }
    const game = getGame(clean);
    if (!game) return null;
    const store = gameMusicManager.getStore(game.id, game);
    if (!store) return null;
    return {
      scope: game.id,
      label: game.label || game.id,
      icon: game.icon || '🎮',
      aliases: game.aliases || [],
      game,
      store,
    };
  }

  async function buildGameMusicOverview(selectedScope = '_default') {
    const allGames = listGames();
    const scopes = [
      {
        scope: '_default',
        label: 'Default / Shared (All Games)',
        icon: '🎵',
        category: 'shared',
        musicEnabled: true,
      },
      ...allGames.map(g => ({
        scope: g.id,
        label: g.label || g.id,
        icon: g.icon || '🎮',
        category: g.category || 'party',
        aliases: g.aliases || [],
        musicEnabled: Boolean(g.music),   // as the TV decides it
      })),
    ];

    for (const item of scopes) {
      const gameEntry = item.scope === '_default' ? null : getGame(item.scope);
      const store = gameMusicManager.getStore(item.scope, gameEntry);
      const tracks = store ? await store.listTracks() : [];
      const activeCount = tracks.filter(t => t.enabled).length;
      item.trackCount = tracks.length;
      item.activeCount = activeCount;
      item.usingDefault = item.scope !== '_default' && activeCount === 0;
    }

    const target = resolveGameMusicTarget(selectedScope) || resolveGameMusicTarget('_default');
    const tracks = target?.store ? await target.store.listTracks() : [];
    const effective = await gameMusicManager.getPlaylistForGame(target.scope, target.game);
    const library = (await gameMusicManager.listLibraryTracks(allGames)).map(({ filePath, ...pub }) => pub);

    return {
      selectedScope: target.scope,
      selectedLabel: target.label,
      selectedIcon: target.icon,
      usingDefault: effective.usingDefault,
      effectiveTracks: effective.tracks,
      tracks,
      activeCount: tracks.filter(t => t.enabled).length,
      scopes,
      library,
    };
  }

  async function broadcastGameMusic(target, { restart = false } = {}) {
    if (!target) return 0;
    const effective = await gameMusicManager.getPlaylistForGame(target.scope, target.game);
    return manager.wsControls?.broadcastHosts?.({
      type: 'GAME_MUSIC_UPDATED',
      scope: target.scope,
      aliases: target.aliases || [],
      usingDefault: effective.usingDefault,
      tracks: effective.tracks,
      restart: Boolean(restart),
    }) || 0;
  }

  app.get('/admin/api/game-music', requireAdminSession, async (req, res) => {
    try {
      const requested = typeof req.query?.scope === 'string' ? req.query.scope : '_default';
      if (requested && requested !== '_default' && !resolveGameMusicTarget(requested)) {
        return res.status(404).json({ error: 'Game not found' });
      }
      res.json(await buildGameMusicOverview(requested));
    } catch (err) {
      res.status(500).json({ error: err.message || 'Could not load game music' });
    }
  });

  app.put('/admin/api/game-music/:scope', requireAdminSession, express.json(), async (req, res) => {
    const target = resolveGameMusicTarget(req.params.scope);
    if (!target) return res.status(404).json({ error: 'Game not found' });
    if (!Array.isArray(req.body?.tracks)) {
      return res.status(400).json({ error: 'tracks array is required' });
    }
    try {
      await target.store.saveConfig(req.body.tracks);
      await broadcastGameMusic(target, { restart: false });
      res.json(await buildGameMusicOverview(target.scope));
    } catch (err) {
      res.status(500).json({ error: err.message || 'Could not save game music' });
    }
  });

  app.post('/admin/api/game-music/:scope/apply', requireAdminSession, express.json(), async (req, res) => {
    const target = resolveGameMusicTarget(req.params.scope);
    if (!target) return res.status(404).json({ error: 'Game not found' });
    const { sourceScope, trackId, position = 'end' } = req.body || {};
    if (!sourceScope || !trackId) {
      return res.status(400).json({ error: 'sourceScope and trackId are required' });
    }
    try {
      const result = await gameMusicManager.applyExistingTrack({
        targetScope: target.scope,
        targetGame: target.game,
        sourceScope: String(sourceScope),
        trackId: String(trackId),
        position: position === 'first' ? 'first' : 'end',
        games: listGames(),
      });
      if (!result.ok) return res.status(result.status || 400).json({ error: result.error });
      await broadcastGameMusic(target, { restart: false });
      const overview = await buildGameMusicOverview(target.scope);
      res.status(201).json({ ...overview, appliedTrack: result.track });
    } catch (err) {
      res.status(500).json({ error: err.message || 'Could not apply song to game' });
    }
  });

  app.post('/admin/api/game-music/:scope/uploads', requireAdminSession, express.json(), async (req, res) => {
    const target = resolveGameMusicTarget(req.params.scope);
    if (!target) return res.status(404).json({ error: 'Game not found' });
    try {
      const result = await target.store.startUpload(req.body || {});
      if (!result.ok) return res.status(result.status || 400).json({ error: result.error });
      res.status(201).json({ uploadId: result.uploadId, chunkSize: result.chunkSize, scope: target.scope });
    } catch (err) {
      res.status(500).json({ error: err.message || 'Could not start upload' });
    }
  });

  app.put(
    '/admin/api/game-music/:scope/uploads/:uploadId',
    requireAdminSession,
    express.raw({ type: () => true, limit: '4mb' }),
    async (req, res) => {
      const target = resolveGameMusicTarget(req.params.scope);
      if (!target) return res.status(404).json({ error: 'Game not found' });
      try {
        const uploadId = String(req.params.uploadId || '');
        if (!UPLOAD_ID_RE.test(uploadId)) {
          return res.status(404).json({ error: 'Upload session not found or expired' });
        }
        if (!Buffer.isBuffer(req.body)) {
          return res.status(400).json({ error: 'Binary audio chunk required' });
        }
        const offsetHeader = req.get('X-Chunk-Offset');
        const offset = typeof offsetHeader === 'string' && offsetHeader.trim() !== '' ? Number(offsetHeader) : NaN;
        const result = await target.store.appendUploadChunk(uploadId, offset, req.body);
        if (!result.ok) return res.status(result.status || 400).json({ error: result.error });
        res.json({ receivedBytes: result.receivedBytes });
      } catch (err) {
        res.status(500).json({ error: err.message || 'Could not append upload chunk' });
      }
    }
  );

  app.post('/admin/api/game-music/:scope/uploads/:uploadId/finish', requireAdminSession, async (req, res) => {
    const target = resolveGameMusicTarget(req.params.scope);
    if (!target) return res.status(404).json({ error: 'Game not found' });
    try {
      const uploadId = String(req.params.uploadId || '');
      if (!UPLOAD_ID_RE.test(uploadId)) {
        return res.status(404).json({ error: 'Upload session not found or expired' });
      }
      const result = await target.store.finishUpload(uploadId);
      if (!result.ok) return res.status(result.status || 400).json({ error: result.error });
      await broadcastGameMusic(target, { restart: false });
      const overview = await buildGameMusicOverview(target.scope);
      res.status(201).json({
        ...overview,
        track: result.track,
        xingNormalized: result.xingNormalized,
        xingWarning: result.xingWarning,
      });
    } catch (err) {
      res.status(500).json({ error: err.message || 'Could not finalize upload' });
    }
  });

  app.delete('/admin/api/game-music/:scope/uploads/:uploadId', requireAdminSession, async (req, res) => {
    const target = resolveGameMusicTarget(req.params.scope);
    if (!target) return res.status(404).json({ error: 'Game not found' });
    try {
      const uploadId = String(req.params.uploadId || '');
      if (!UPLOAD_ID_RE.test(uploadId)) {
        return res.json({ ok: true });
      }
      await target.store.abortUpload(uploadId);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err.message || 'Could not abort upload' });
    }
  });

  app.post('/admin/api/game-music/:scope/restart', requireAdminSession, async (req, res) => {
    const target = resolveGameMusicTarget(req.params.scope);
    if (!target) return res.status(404).json({ error: 'Game not found' });
    try {
      const notifiedHosts = await broadcastGameMusic(target, { restart: true });
      res.json({ ok: true, notifiedHosts, scope: target.scope });
    } catch (err) {
      res.status(500).json({ error: err.message || 'Could not restart game music' });
    }
  });

  app.delete('/admin/api/game-music/:scope/:id', requireAdminSession, async (req, res) => {
    const target = resolveGameMusicTarget(req.params.scope);
    if (!target) return res.status(404).json({ error: 'Game not found' });
    try {
      const result = await target.store.deleteUpload(req.params.id);
      if (!result.ok) return res.status(result.status || 400).json({ error: result.error });
      await broadcastGameMusic(target, { restart: false });
      res.json({
        ok: true,
        ...(await buildGameMusicOverview(target.scope)),
      });
    } catch (err) {
      res.status(500).json({ error: err.message || 'Could not delete track' });
    }
  });
}
