// Small Hours - HTTP Routes
// Express routes for health, room management, and static file serving.

import { setupSwishRoutes } from './swish-routes.js';
import { setupPotRoutes } from './pot-routes.js';
import { setupPhoneCheckRoutes } from './phone-check-routes.js';
import { cooldown, clientIp } from './rate-limit.js';
import { fileURLToPath, pathToFileURL } from 'url';
import path from 'path';
import fs from 'fs';
import express from 'express';
import { notifyRoomCreated } from '../notifications/discord.js';
import { gameStories, getGame, getGameRelease, isRelease, publicGames } from '../games/registry.js';
import { clientDirForGame, renderGamePage } from '../games/client.js';
import { API_CARD_CLIENT_DIR } from '../games/paths.js';
import { BUILD_INFO } from '../version.js';
import { devLook, isDevChannel, sendPage } from '../dev-look.js';
import { setupAdminRoutes } from './admin-routes.js';
import { setupApiV1Routes } from './api-v1.js';
import { defaultLobbyMusicStore, defaultGameMusicManager } from '../music/lobby-store.js';
import { defaultLobbyIdleStore } from '../music/lobby-idle.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_DIR = path.resolve(__dirname, '../../public');
const MUSIC_DIR = path.resolve(__dirname, '../../music');
// The website (/, /sv, /privacy ...) is its own image, smallhours-web. With its folder here, this server shows it too.
const WEBSITE = path.resolve(__dirname, '../../web/site.js');
const website = fs.existsSync(WEBSITE) ? (await import(pathToFileURL(WEBSITE).href)).siteRouter() : null;
const AUDIO_DIR = path.resolve(__dirname, '../../data/audio');

// Room-flood protection
const MAX_ROOMS = 200;
const ROOM_CREATE_MIN_INTERVAL_MS = 200;
const roomCreateCooldown = cooldown({ intervalMs: ROOM_CREATE_MIN_INTERVAL_MS });

/**
 * Set up HTTP routes on the Express app.
 *
 * @param {import('express').Application} app
 * @param {import('../session/manager.js').RoomManager} manager
 */
const staticAssetHeaders = {
  setHeaders(res, filePath) {
    // Proxies such as Cloudflare rewrite Express's default `public, max-age=0` into a multi-hour
    // browser TTL on .js/.css; `no-cache` forces ETag revalidation when URLs lack a query version.
    if (/\.(?:js|css|html)$/i.test(filePath)) {
      res.setHeader('Cache-Control', 'no-cache');
    }
  },
};

async function servePage(res, file, room) {
  try {
    const html = await fs.promises.readFile(path.join(PUBLIC_DIR, file), 'utf8');
    res.setHeader('Cache-Control', 'no-cache');
    const page = renderGamePage(html, file === 'host.html' ? 'tv' : 'phone', room?.game ? room.screens : undefined);
    res.type('html').send(isDevChannel() ? devLook(page, { version: BUILD_INFO.version, line: true }) : page);
  } catch {
    res.status(404).json({ error: 'Not found' });
  }
}

export function setupRoutes(app, manager, { lobbyMusicStore = defaultLobbyMusicStore, gameMusicManager = defaultGameMusicManager, lobbyIdleStore = defaultLobbyIdleStore } = {}) {
  // Whether the TV lowers its lobby music in an empty lobby (set in /admin)
  app.get('/api/lobby-idle', (_req, res) => res.json(lobbyIdleStore.get()));
  // Each folder in music/ is one playlist; lobby and per-game music support admin ordering and uploads.
  app.get('/api/lobby-music', async (_req, res) => {
    try {
      const tracks = await lobbyMusicStore.getActiveUrls();
      res.json({ tracks });
    } catch {
      res.status(500).json({ error: 'Could not load music' });
    }
  });
  app.get('/api/game-music', async (req, res) => {
    try {
      const rawGame = typeof req.query?.game === 'string' ? req.query.game.trim() : '';
      const gameEntry = rawGame && rawGame !== '_default' && rawGame !== 'default' && rawGame !== 'quiz-card'
        ? getGame(rawGame)
        : null;
      const scope = gameEntry ? gameEntry.id : '_default';
      const result = await gameMusicManager.getPlaylistForGame(scope, gameEntry);
      res.json({ tracks: result.tracks, scope: result.scope, usingDefault: result.usingDefault });
    } catch {
      res.status(500).json({ error: 'Could not load music' });
    }
  });
  app.use('/music/lobby/uploads', express.static(lobbyMusicStore.uploadsDir, { index: false, dotfiles: 'deny' }));
  app.use('/music/games/uploads/:scope', (req, res, next) => {
    const rawScope = String(req.params.scope || '').trim();
    const isDefault = rawScope === '_default';
    const gameEntry = !isDefault && rawScope ? getGame(rawScope) : null;
    if (!isDefault && !gameEntry) return res.status(404).json({ error: 'Not found' });
    const store = gameMusicManager.getStore(isDefault ? '_default' : gameEntry.id, gameEntry);
    if (!store) return res.status(404).json({ error: 'Not found' });
    return express.static(store.uploadsDir, { index: false, dotfiles: 'deny' })(req, res, next);
  });
  app.use('/music', express.static(MUSIC_DIR, { index: false, dotfiles: 'deny' }));

  // Health check
  app.get('/health', (_req, res) => {
    const { roomCount, playerCount } = manager.stats();
    res.json({
      status: 'ok',
      version: BUILD_INFO.version,
      commit: BUILD_INFO.commit,
      builtAt: BUILD_INFO.builtAt,
      uptime: process.uptime(),
      rooms: roomCount,
      players: playerCount,
    });
  });

  // Running build, shown on the front page
  app.get('/api/version', (_req, res) => {
    res.json(BUILD_INFO);
  });

  // List rooms — expose counts only, never room codes, to avoid room-code
  // enumeration of live rooms.
  app.get('/api/rooms', (_req, res) => {
    res.json({
      count: manager.rooms.size,
      players: manager.stats().playerCount,
    });
  });

  // Create room
  app.post('/api/rooms', (req, res) => {
    // Basic flood protection: cap total rooms and rate-limit creation.
    if (manager.rooms.size >= MAX_ROOMS) {
      res.status(503).json({ error: 'Server at room capacity' });
      return;
    }
    const ip = clientIp(req);
    if (roomCreateCooldown.waiting(ip)) {
      res.status(429).json({ error: 'Too many rooms created, slow down' });
      return;
    }
    roomCreateCooldown.start(ip);
    try {
      const room = manager.createRoom();
      res.status(201).json({ code: room.code });
      notifyRoomCreated(room.code).catch(() => {});
    } catch (err) {
      // An error with a status is written for people (the server is updating); others stay in the log.
      if (!err.status) console.error('[rooms] could not create a room:', err);
      res.status(err.status || 500).json({ error: err.status ? err.message : 'Could not create a room. Try again.' });
    }
  });

  // Only client/ is public: a game's rules stay on the server.
  // Resolve dynamically via getGame() so category-prefixed folders (e.g. card-palace/),
  // aliases (e.g. /games/shithead/*), and external GAMES_DIR paths all work seamlessly.
  app.use('/games/_api-card', express.static(API_CARD_CLIENT_DIR, { index: false, ...staticAssetHeaders }));
  // /games/<id>/<version>-<build>/...: those files and no others, so a browser may keep them.
  app.use('/games/:gameId/:release', (req, res, next) => {
    if (!isRelease(req.params.release)) return next();
    const pinned = getGameRelease(req.params.gameId, req.params.release);
    // Not loaded (the server restarted since): the current files are the best there is.
    const game = pinned || getGame(req.params.gameId);
    if (!game) return next();
    // Files that can still be edited under this address (a checkout) are not kept.
    const fixed = pinned && (BUILD_INFO.builtAt || pinned.sourceDir !== pinned.originDir);
    const options = fixed ? { immutable: true, maxAge: '1y' } : { setHeaders: res => res.setHeader('Cache-Control', 'no-cache') };
    return express.static(clientDirForGame(game), { index: false, ...options })(req, res, next);
  });
  app.use('/games/:gameId', (req, res, next) => {
    const game = getGame(req.params.gameId);
    if (!game) return next();
    const dir = clientDirForGame(game);
    if (!dir) return next();
    return express.static(dir, { index: false, ...staticAssetHeaders })(req, res, next);
  });

  setupAdminRoutes(app, manager, { lobbyMusicStore, gameMusicManager });
  setupSwishRoutes(app, manager);
  setupPotRoutes(app, manager);
  setupPhoneCheckRoutes(app, manager);
  setupApiV1Routes(app, manager);

  app.get('/api/games', (_req, res) => {
    res.json({ games: publicGames() });
  });

  // Game narration stories (for host story overlay + TTS)
  app.get('/api/stories', (_req, res) => {
    res.json({ stories: gameStories() });
  });

  // Generic TTS endpoint: text -> audio URL (ElevenLabs for prepared quiz lines, else Gemini)
  app.post('/api/tts', express.json(), async (req, res) => {
    const text = (req.body && req.body.text || '').toString().slice(0, 500);
    if (!text) {
      res.status(400).json({ error: 'text required' });
      return;
    }
    const { getNarration } = await import('../fetcher/cached-narration.js');
    const style = req.body.style === 'game-show' || req.body.style === 'game-show-reveal'
      ? req.body.style
      : undefined;
    const result = await getNarration(text, {
      voice: req.body.voice || undefined,
      style,
      language: req.body.language === 'sv' ? 'sv' : undefined,   // for the basic voice; the others hear it from the text
    });
    if (!result.ok) {
      res.status(502).json({ error: result.error.message });
      return;
    }
    res.json({ url: `/api/audio/tts/${result.id}`, cached: result.cached });
  });

  // Serve generated TTS audio (tts_<id>.wav, or tts_<id>.mp3 from ElevenLabs and the fallback voice)
  app.get('/api/audio/tts/:id', async (req, res) => {
    const { id } = req.params;
    // Guard against path traversal: id must be a plain base64url/hex slug.
    if (!/^[a-zA-Z0-9_-]+$/.test(id)) {
      res.status(400).json({ error: 'Invalid id' });
      return;
    }
    const candidates = [
      { file: path.join(AUDIO_DIR, `tts_${id}.wav`), type: 'audio/wav' },
      { file: path.join(AUDIO_DIR, `tts_${id}.mp3`), type: 'audio/mpeg' },
    ];
    for (const candidate of candidates) {
      try {
        await fs.promises.access(candidate.file);
        res.setHeader('Content-Type', candidate.type);
        res.sendFile(candidate.file);
        return;
      } catch { /* try next candidate */ }
    }
    res.status(404).json({ error: 'Audio not found' });
  });

  // Static files from public/
  app.use(express.static(PUBLIC_DIR, staticAssetHeaders));

  if (website) app.use(website);
  // Old addresses of the pictures in shared links
  app.get(/^\/images\/share-(en|sv)\.jpg$/, (req, res) => res.redirect(301, `/site/images/share-${req.params[0]}.jpg`));

  // An address without its room code: the front page has the box to type it in.
  app.get(['/player', '/host', '/pot', '/index.html'], (_req, res) => res.redirect('/'));

  // Route /host/:code to host.html, /player/:code to player.html
  app.use((req, res) => {
    if (req.path.startsWith('/api/') || req.path.startsWith('/ws/') || req.path.startsWith('/download/') || req.path.startsWith('/music/') || req.path.startsWith('/admin/api/')) {
      res.status(404).json({ error: 'Not found' });
      return;
    }

    // The proxy only sends the exact addresses to the website.
    if (/^\/(sv|privacy)(\/|\.html)$/.test(req.path)) {
      res.redirect(req.path.replace(/(\/|\.html)$/, ''));
      return;
    }

    let file = null;
    if (req.path.startsWith('/host/')) file = 'host.html';
    else if (req.path.startsWith('/player/')) file = 'player.html';
    else if (req.path === '/tv' || req.path === '/tv/') file = 'tv.html'; // Android TV app entry
    else if (/^\/pot\/[A-Z0-9]{4}\/?$/i.test(req.path)) file = 'pot-host.html'; // a pot room's host controls

    if (!file) {
      res.set('Cache-Control', 'no-cache');
      sendPage(res, path.join(PUBLIC_DIR, '404.html'), { version: BUILD_INFO.version, status: 404 });
      return;
    }

    if (file === 'host.html' || file === 'player.html') {
      servePage(res, file, manager.getRoom?.(req.path.split('/')[2]?.toUpperCase()));
      return;
    }

    sendPage(res, path.join(PUBLIC_DIR, file), {
      version: BUILD_INFO.version,
      line: file === 'tv.html',
      onError: (err) => { if (err) res.status(404).json({ error: 'Not found' }); },
    });
  });
}
