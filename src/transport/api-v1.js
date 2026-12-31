// Small Hours - Versioned Developer Game API (/api/v1/*)
// Protected by API keys generated in /admin.

import express from 'express';
import { requireApiKey, requireScope } from '../auth/api-keys.js';
import { getServerUpdater, activityFrom, updateNow } from '../admin/server-update.js';
import { createDeck, deal, shuffle } from '../cards/deck.js';
import { createGame, processAction, getView, checkEnd } from '../engine/engine.js';
import {
  loadCustomGames,
  saveCustomGame,
  getCustomGameSpec,
  deleteCustomGame,
} from '../games/custom-store.js';
import {
  getGame,
  isBuiltInGame,
  listGames,
  registerDynamicGame,
  unregisterDynamicGame,
} from '../games/registry.js';
import { notifyRoomCreated } from '../notifications/discord.js';
import { BUILD_INFO } from '../version.js';
import { listPhoneChecks, readPhoneCheck } from './phone-check-routes.js';
import { passToStats } from './stats-routes.js';
import { gameStep, gameEnded } from '../stats/recorder.js';

// The webhook secret signs requests to an external game service, so reads never return it.
function withoutSecret({ webhookSecret, ...spec }) {
  return spec;
}

export function setupApiV1Routes(app, manager, { keysFile, customGamesDir, phoneChecksDir, serverUpdater = getServerUpdater() } = {}) {
  const router = express.Router();
  router.use(requireApiKey(keysFile));
  router.use(express.json({ limit: '1mb' }));

  // --- Games CRUD ---
  // Who am I: lets a client (the smallhours CLI) check a key and show its label. Never the key itself.
  router.get('/me', (req, res) => {
    const { id, name, prefix, scopes, createdAt, lastUsedAt } = req.apiKey;
    res.json({ key: { id, name, prefix, scopes, createdAt, lastUsedAt }, server: { version: BUILD_INFO.version, commit: BUILD_INFO.shortCommit || null } });
  });

  // Server version vs. the newest image on GitHub, and "update now" (smallhours update server).
  // Restarting a server is never a default permission: the key needs server:update.
  router.get('/server/update', requireScope('server:update'), async (req, res) => {
    res.json(await serverUpdater.status({ ...activityFrom(manager), refresh: req.query.refresh === '1' }));
  });

  router.post('/server/update', requireScope('server:update'), async (req, res) => {
    try {
      const by = `API key ${req.apiKey.name} (${req.apiKey.prefix})`;
      res.status(202).json({ ok: true, ...await updateNow(serverUpdater, manager, { by }) });
    } catch (err) {
      res.status(500).json({ error: `Could not request the update: ${err.message}` });
    }
  });

  // The same questions as the Statistics pages in /admin, read-only: summary, games, questions, computer, facts ...
  router.all('/stats/*path', requireScope('stats:read'), passToStats('/api/v1/stats/', '/v1/'));

  router.get('/games', async (_req, res) => {
    const custom = await loadCustomGames(customGamesDir);
    const games = listGames().map(g => ({
      id: g.id,
      kind: g.kind || 'built-in',
      label: g.label,
      icon: g.icon,
      min: g.min,
      max: g.max,
      hidden: Boolean(g.hidden),
      isCustom: Boolean(g.isCustom),
    }));
    res.json({ games, customSpecs: custom.map(withoutSecret) });
  });

  router.post('/games', requireScope('games:write'), async (req, res) => {
    const builtInIds = new Set(listGames().filter(g => !g.isCustom).map(g => g.id));
    const saved = await saveCustomGame(req.body, customGamesDir, { builtInIds });
    if (!saved.ok) return res.status(400).json({ error: saved.error });
    if (saved.spec.enabled) registerDynamicGame(saved.definition);
    else unregisterDynamicGame(saved.spec.id);
    res.status(201).json({ game: saved.spec });
  });

  router.get('/games/:id', async (req, res) => {
    const spec = await getCustomGameSpec(req.params.id, customGamesDir);
    if (spec) return res.json({ game: withoutSecret(spec) });
    const builtIn = getGame(req.params.id);
    if (builtIn) {
      return res.json({
        game: { id: builtIn.id, kind: builtIn.kind || 'built-in', label: builtIn.label, min: builtIn.min, max: builtIn.max },
      });
    }
    res.status(404).json({ error: 'Game not found' });
  });

  router.put('/games/:id', requireScope('games:write'), async (req, res) => {
    if (isBuiltInGame(req.params.id)) return res.status(400).json({ error: 'Cannot modify built-in game' });
    const builtInIds = new Set(listGames().filter(g => !g.isCustom).map(g => g.id));
    const saved = await saveCustomGame({ ...req.body, id: req.params.id }, customGamesDir, { builtInIds });
    if (!saved.ok) return res.status(400).json({ error: saved.error });
    if (saved.spec.enabled) registerDynamicGame(saved.definition);
    else unregisterDynamicGame(saved.spec.id);
    res.json({ game: saved.spec });
  });

  router.delete('/games/:id', requireScope('games:write'), async (req, res) => {
    if (isBuiltInGame(req.params.id)) return res.status(400).json({ error: 'Cannot delete built-in game' });
    const ok = await deleteCustomGame(req.params.id, customGamesDir);
    unregisterDynamicGame(req.params.id);
    if (!ok) return res.status(404).json({ error: 'Custom game not found' });
    res.json({ ok: true });
  });

  // --- Shared Card Primitives (same card logic as src/cards/deck.js) ---
  router.post('/cards/deck', requireScope('cards:read'), (req, res) => {
    const { decks = 1, aceHigh = false, opaqueIds = false } = req.body || {};
    const count = Math.min(6, Math.max(1, Number(decks) || 1));
    const deck = createDeck({ decks: count, aceHigh: Boolean(aceHigh), opaqueIds: Boolean(opaqueIds) });
    res.json({ count: deck.length, cards: deck });
  });

  router.post('/cards/deal', requireScope('cards:read'), (req, res) => {
    const { cards, players, count = 5, shuffleFirst = false } = req.body || {};
    if (!Array.isArray(players) || players.length === 0) {
      return res.status(400).json({ error: 'players[] is required' });
    }
    const source = Array.isArray(cards) ? (shuffleFirst ? shuffle(cards) : cards) : createDeck();
    const { hands, rest } = deal(source, players.map(String), Math.max(0, Number(count) || 0));
    res.json({ hands, rest });
  });

  // --- Recordings from the Phone Check in Sensor Lab (smallhours phone). No names, codes or addresses in them. ---
  router.get('/phone-checks', requireScope('rooms:write'), async (_req, res) => {
    res.json({ checks: await listPhoneChecks(phoneChecksDir) });
  });
  router.get('/phone-checks/:name', requireScope('rooms:write'), async (req, res) => {
    const check = await readPhoneCheck(req.params.name, phoneChecksDir);
    if (check) res.json(check); else res.status(404).json({ error: 'No such phone check' });
  });

  // --- Live Room & Game Control ---
  router.post('/rooms', requireScope('rooms:write'), (req, res) => {
    try {
      const room = manager.createRoom();
      // Developer tools create many test rooms: { notify: false } keeps them out of Discord.
      if (req.body?.notify !== false) notifyRoomCreated(room.code).catch(() => {});
      res.status(201).json({
        code: room.code,
        hostUrl: `/host/${room.code}`,
        playerUrl: `/player/${room.code}`,
      });
    } catch (err) {
      res.status(err.status || 500).json({ error: err.message });
    }
  });

  router.get('/rooms/:code', (req, res) => {
    const room = manager.getRoom(String(req.params.code).toUpperCase());
    if (!room) return res.status(404).json({ error: 'Room not found' });
    res.json({
      code: room.code,
      players: [...room.players].map(([id, p]) => ({ id, username: p.username, connected: p.connected })),
      bots: room.bots || [],
      scores: Object.fromEntries([...room.players].map(([id, p]) => [id, p.sessionScore])),
      hasActiveGame: Boolean(room.game),
      gameId: room.game?.definition?.id || null,
    });
  });

  router.post('/rooms/:code/start', requireScope('rooms:write'), async (req, res) => {
    const room = manager.getRoom(String(req.params.code).toUpperCase());
    if (!room) return res.status(404).json({ error: 'Room not found' });
    const { gameType, config = {} } = req.body || {};
    if (!gameType) return res.status(400).json({ error: 'gameType is required' });
    try {
      const game = await room.startGame(gameType, config);
      res.json({ ok: true, gameId: game.definition.id, state: getView(game, room.players.keys().next().value) });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  router.post('/rooms/:code/actions', requireScope('rooms:write'), (req, res) => {
    const room = manager.getRoom(String(req.params.code).toUpperCase());
    if (!room) return res.status(404).json({ error: 'Room not found' });
    if (!room.game) return res.status(400).json({ error: 'No active game in room' });
    const { action } = req.body || {};
    if (!action || !action.type) return res.status(400).json({ error: 'action.type is required' });
    const before = room.game.state;
    const { game, events } = processAction(room.game, action);
    room.game = game;
    gameStep(room, before, action, events);
    const endResult = checkEnd(game);
    if (endResult) gameEnded(room, 'finished', endResult);
    res.json({ ok: true, events, endResult });
  });

  // --- Stateless Card Engine Sandbox (run rules without a WebSocket room) ---
  router.post('/sandbox/start', (req, res) => {
    const { gameId, players = ['p1', 'p2'], config = {} } = req.body || {};
    const def = getGame(gameId);
    if (!def) return res.status(404).json({ error: 'Game not found' });
    const game = createGame(def, { players, config });
    res.json({ state: game.state, views: Object.fromEntries(players.map(id => [id, getView(game, id)])) });
  });

  app.use('/api/v1', router);
}
