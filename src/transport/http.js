// Small Hours - HTTP Routes
// Express routes for health, room management, and static file serving.

import { setupSwishRoutes } from './swish-routes.js';
import { setupPotRoutes } from './pot-routes.js';
import { fileURLToPath } from 'url';
import path from 'path';
import fs from 'fs';
import express from 'express';
import { notifyRoomCreated } from '../notifications/discord.js';
import { gameStories, getGame, publicGames } from '../games/registry.js';
import { clientDirForGame, renderGamePage } from '../games/client.js';
import { API_CARD_CLIENT_DIR } from '../games/paths.js';
import { BUILD_INFO } from '../version.js';
import { swedishHome } from '../home/swedish.js';
import { setupAdminRoutes } from './admin-routes.js';
import { setupApiV1Routes } from './api-v1.js';
import { defaultLobbyMusicStore, defaultGameMusicManager } from '../music/lobby-store.js';
import { defaultLobbyIdleStore } from '../music/lobby-idle.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_DIR = path.resolve(__dirname, '../../public');
const MUSIC_DIR = path.resolve(__dirname, '../../music');
const SITE = 'https://smallhours.se';
const AUDIO_DIR = path.resolve(__dirname, '../../data/audio');

// Room-flood protection
const MAX_ROOMS = 200;
const ROOM_CREATE_MIN_INTERVAL_MS = 200;
const roomCreateByIp = new Map();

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

async function servePage(res, file) {
  try {
    const html = await fs.promises.readFile(path.join(PUBLIC_DIR, file), 'utf8');
    res.setHeader('Cache-Control', 'no-cache');
    res.type('html').send(renderGamePage(html, file === 'host.html' ? 'tv' : 'phone'));
  } catch {
    res.status(404).json({ error: 'Not found' });
  }
}

async function serveSwedishHome(res) {
  try {
    const html = await fs.promises.readFile(path.join(PUBLIC_DIR, 'index.html'), 'utf8');
    res.setHeader('Cache-Control', 'no-cache');
    res.type('html').send(swedishHome(html));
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
  function getClientIp(req) {
    const raw = req.ip || req.headers['x-forwarded-for']?.toString().split(',')[0]?.trim() || req.socket?.remoteAddress || 'unknown';
    return String(raw).replace(/^::ffff:/, '');
  }

  app.post('/api/rooms', (req, res) => {
    // Basic flood protection: cap total rooms and rate-limit creation.
    if (manager.rooms.size >= MAX_ROOMS) {
      res.status(503).json({ error: 'Server at room capacity' });
      return;
    }
    const clientIp = getClientIp(req);
    const now = Date.now();
    const lastAt = roomCreateByIp.get(clientIp) || 0;
    if (now - lastAt < ROOM_CREATE_MIN_INTERVAL_MS) {
      res.status(429).json({ error: 'Too many rooms created, slow down' });
      return;
    }
    if (roomCreateByIp.size > 1000) roomCreateByIp.clear();
    roomCreateByIp.set(clientIp, now);
    try {
      const room = manager.createRoom();
      res.status(201).json({ code: room.code });
      notifyRoomCreated(room.code).catch(() => {});
    } catch (err) {
      res.status(err.status || 500).json({ error: err.message });
    }
  });

  // Only client/ is public: a game's rules stay on the server.
  // Resolve dynamically via getGame() so category-prefixed folders (e.g. card-palace/),
  // aliases (e.g. /games/shithead/*), and external GAMES_DIR paths all work seamlessly.
  app.use('/games/_api-card', express.static(API_CARD_CLIENT_DIR, { index: false, ...staticAssetHeaders }));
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

  // The front page in Swedish
  app.get('/sv', (_req, res) => serveSwedishHome(res));

  // For search engines. Opening /tv makes a room, so they stay out of it; dev stays out of the results altogether.
  app.get('/robots.txt', (_req, res) => {
    res.type('text/plain').send(process.env.BUILD_CHANNEL === 'dev'
      ? 'User-agent: *\nDisallow: /\n'
      : `User-agent: *\n${['/tv', '/host/', '/player/', '/pot/', '/admin', '/dashboard'].map(p => `Disallow: ${p}\n`).join('')}\nSitemap: ${SITE}/sitemap.xml\n`);
  });
  app.get('/sitemap.xml', (_req, res) => {
    const languages = `<xhtml:link rel="alternate" hreflang="en" href="${SITE}/"/><xhtml:link rel="alternate" hreflang="sv" href="${SITE}/sv"/>`;
    res.type('application/xml').send('<?xml version="1.0" encoding="UTF-8"?>\n'
      + '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n'
      + `<url><loc>${SITE}/</loc>${languages}</url>\n<url><loc>${SITE}/sv</loc>${languages}</url>\n<url><loc>${SITE}/privacy</loc></url>\n</urlset>\n`);
  });

  // An address without its room code: the front page has the box to type it in.
  app.get(['/player', '/host', '/pot'], (_req, res) => res.redirect('/'));

  // Route /host/:code to host.html, /player/:code to player.html
  app.use((req, res) => {
    if (req.path.startsWith('/api/') || req.path.startsWith('/ws/') || req.path.startsWith('/download/') || req.path.startsWith('/music/') || req.path.startsWith('/admin/api/')) {
      res.status(404).json({ error: 'Not found' });
      return;
    }

    let file = null;
    if (req.path.startsWith('/host/')) file = 'host.html';
    else if (req.path.startsWith('/player/')) file = 'player.html';
    else if (req.path === '/tv' || req.path === '/tv/') file = 'tv.html'; // Android TV app entry
    else if (/^\/privacy\/?$/.test(req.path)) file = 'privacy.html'; // linked from the front page and Google Play
    else if (/^\/pot\/[A-Z0-9]{4}\/?$/i.test(req.path)) file = 'pot-host.html'; // a pot room's host controls

    if (!file) {
      res.status(404).set('Cache-Control', 'no-cache').sendFile(path.join(PUBLIC_DIR, '404.html'));
      return;
    }

    if (file === 'host.html' || file === 'player.html') {
      servePage(res, file);
      return;
    }

    res.sendFile(path.join(PUBLIC_DIR, file), (err) => {
      if (err) {
        res.status(404).json({ error: 'Not found' });
      }
    });
  });
}
