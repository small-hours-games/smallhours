// Small Hours - The website on its own (image smallhours-web). No rooms, no secrets, no stored data.

import express from 'express';
import { siteRouter, WEB_BUILD } from './site.js';

const PORT = Number(process.env.PORT || 3000);
const app = express();
app.disable('x-powered-by');

// No `rooms` here: the updater on the server then knows that it never has to wait for players.
app.get('/health', (_req, res) => res.json({
  status: 'ok', version: WEB_BUILD.version, commit: WEB_BUILD.commit, builtAt: WEB_BUILD.builtAt, uptime: process.uptime(),
}));
app.use(siteRouter());
app.use((_req, res) => res.status(404).type('text/plain').send('Not part of the website. Games and rooms are on the game server.\n'));

const server = app.listen(PORT, err => {
  if (err) throw err;
  console.log(`Smallhours website v${WEB_BUILD.version} on port ${server.address().port}`);
});
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
    server.closeIdleConnections();
    setTimeout(() => process.exit(0), 3000).unref();
  });
}
