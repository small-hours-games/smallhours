// Small Hours - Server Entry Point
// Starts the HTTP server with WebSocket support.

import express from 'express';
import http from 'http';
import fs from 'fs';
import manager from './session/manager.js';
import { setupRoutes } from './transport/http.js';
import { setupWebSocket } from './transport/ws-adapter.js';
import { prewarmCache, allCachedQuestions } from './fetcher/cached-fetcher.js';
import { startQuestionHarvest } from './fetcher/question-harvest.js';
import { warmQuestionExtras } from './fetcher/cached-question-images.js';
import { LIVE_GAMES } from './games/paths.js';
import { watchGames } from './games/live.js';
import { defaultLobbyMusicStore } from './music/lobby-store.js';
import { getGamePackages } from './games/packages.js';
import { startStats } from './stats/index.js';
import { gameEnded } from './stats/recorder.js';

// Load .env if present (Node >=20.6 built-in; no dependency needed).
// Populates process.env with keys like GEMINI_API_KEY, DOMAIN, DISCORD_WEBHOOK_URL.
if (fs.existsSync('.env') && typeof process.loadEnvFile === 'function') {
  try { process.loadEnvFile('.env'); } catch { /* ignore malformed .env */ }
}

const stats = startStats();   // after .env: null without STATS_URL

const PORT = parseInt(process.env.PORT, 10) || 3000;

const app = express();
app.set('trust proxy', 1);
app.use(express.json());

const server = http.createServer(app);

// Set up HTTP routes
setupRoutes(app, manager);

// Set up WebSocket handling
const { wss, broadcastToRoom, hasActiveSockets } = setupWebSocket(server, manager);

// Tell the manager how to check for active sockets (avoids cleaning up rooms with connected displays)
manager.hasActiveSockets = (code) => hasActiveSockets(code);

// Start listening (dual-stack IPv4+IPv6 by default; fall back to IPv4 if IPv6 is disabled)
let started = false;
const onListening = () => {
  started = true;
  console.log(`Small Hours server listening on port ${PORT}`);
  console.log(`  Local:   http://localhost:${PORT}`);
  if (LIVE_GAMES) watchGames();
  console.log(`  Health:  http://localhost:${PORT}/health`);
};
// ws repeats HTTP server errors on wss, where an unhandled one would throw before
// the handler below runs.
wss.on('error', () => {});
let triedIPv4 = false;
server.on('error', (err) => {
  if (server.listening) {
    // Already serving (e.g. a failed accept): keep the rooms alive.
    console.error('[server] error:', err);
    return;
  }
  if (!triedIPv4 && (err.code === 'EAFNOSUPPORT' || err.code === 'EADDRNOTAVAIL')) {
    triedIPv4 = true;
    server.listen(PORT, '0.0.0.0', onListening);
    return;
  }
  console.error('[fatal] server error:', err);
  process.exit(1);
});
server.listen(PORT, onListening);

// Fill the question buckets, then review them and find their reveal pictures in the
// background (spaced Gemini batches), so most quiz games start with everything cached.
prewarmCache()
  .then(() => allCachedQuestions())
  .then(questions => warmQuestionExtras(questions))
  .then(n => { if (n) console.log(`[quiz] reviewed ${n} cached questions`); })
  .catch(err => console.warn('[prewarm] startup cache warm failed:', err.message))
  // Then fetch the rest of each topic, a few seconds between requests, and review what is new.
  .then(() => startQuestionHarvest(async () => warmQuestionExtras(await allCachedQuestions())));
defaultLobbyMusicStore.cleanupStaleUploads().catch(() => {});
// Released game versions install by themselves on the dev channel; elsewhere this does nothing.
if (!LIVE_GAMES) getGamePackages().start();

// Graceful shutdown
function shutdown(signal) {
  console.log(`\n${signal} received. Shutting down gracefully...`);

  // Notify all rooms
  for (const [code, room] of manager.rooms) {
    gameEnded(room, 'restart');
    broadcastToRoom(code, { type: 'SERVER_RESTARTING' });
  }
  const statsSent = stats?.close();   // at most 2 of the 5 seconds below

  // wss.close only stops new connections, so close the connected clients too.
  // Otherwise server.close would wait for their sockets until the timeout.
  for (const client of wss.clients) client.close(1001);
  wss.close(() => {
    console.log('WebSocket server closed');
  });

  // Close HTTP server
  server.close(async () => {
    console.log('HTTP server closed');
    manager.destroy();
    await statsSent;
    process.exit(0);
  });

  // Force exit after 5 seconds if graceful shutdown stalls
  setTimeout(() => {
    console.error('Forced shutdown after timeout');
    process.exit(1);
  }, 5000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

// Crash resilience: a throw inside an async timer/WebSocket callback (e.g. the
// phase-timer game-end path) must not terminate the whole server and drop all
// rooms. Log and keep the process alive. Before the server is listening there is
// nothing to keep alive (e.g. the port is taken), so exit and let it be restarted.
process.on('uncaughtException', (err) => {
  console.error('[fatal] uncaughtException:', err);
  if (!started) process.exit(1);
});
process.on('unhandledRejection', (reason) => {
  console.error('[fatal] unhandledRejection:', reason);
});
