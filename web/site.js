// Small Hours - The website's own addresses: /, /sv, /privacy, /site/test, /site/sv/test, /robots.txt, /sitemap.xml and /site/*.
// web/server.js serves them on smallhours.se, where the proxy sends these addresses to the website and all
// others to the game server. The game server uses the same router when this folder is there (npm start).
// A new address here also needs a rule in the proxy: see AGENTS.md > Deployment.

import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { getBuildInfo } from '../src/version.js';
import { devLook, isDevChannel, sendPage } from '../src/dev-look.js';
import { SHARED } from './shared.js';
import { swedishHome, swedishTest } from './swedish.js';

const WEB = path.dirname(fileURLToPath(import.meta.url));
const PAGES = path.join(WEB, 'public');
const GAME_PUBLIC = path.join(WEB, '../public');
const SITE = 'https://smallhours.se';
// Opening /tv makes a room, so search engines stay out of it.
const CLOSED = ['/tv', '/host/', '/player/', '/pot/', '/admin', '/dashboard'];

export const WEB_BUILD = getBuildInfo({ root: WEB });

// `no-cache` makes browsers and Cloudflare ask again, so a changed file is seen at once.
const fresh = res => res.setHeader('Cache-Control', 'no-cache');

export function siteRouter() {
  const site = express.Router();
  const page = file => (_req, res) => { fresh(res); sendPage(res, path.join(PAGES, file), { options: { cacheControl: false } }); };

  site.get('/', page('index.html'));
  site.get('/privacy', page('privacy.html'));   // Google Play links to it, and the TV app reads it
  site.get('/sv', async (_req, res) => {
    const html = await fs.promises.readFile(path.join(PAGES, 'index.html'), 'utf8');
    fresh(res);
    const page = swedishHome(html);
    res.type('html').send(isDevChannel() ? devLook(page) : page);
  });

  // Dev stays out of the search results altogether.
  site.get('/robots.txt', (_req, res) => {
    res.type('text/plain').send(process.env.BUILD_CHANNEL === 'dev'
      ? 'User-agent: *\nDisallow: /\n'
      : `User-agent: *\n${CLOSED.map(p => `Disallow: ${p}\n`).join('')}\nSitemap: ${SITE}/sitemap.xml\n`);
  });
  site.get('/sitemap.xml', (_req, res) => {
    const languages = `<xhtml:link rel="alternate" hreflang="en" href="${SITE}/"/><xhtml:link rel="alternate" hreflang="sv" href="${SITE}/sv"/>`;
    res.type('application/xml').send('<?xml version="1.0" encoding="UTF-8"?>\n'
      + '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n'
      + `<url><loc>${SITE}/</loc>${languages}</url>\n<url><loc>${SITE}/sv</loc>${languages}</url>\n<url><loc>${SITE}/privacy</loc></url>\n</urlset>\n`);
  });

  site.get('/site/version.json', (_req, res) => { fresh(res); res.json(WEB_BUILD); });
  site.get(SHARED.map(file => `/site/${file}`), (req, res) => {
    fresh(res);
    res.sendFile(path.join(GAME_PUBLIC, req.path.slice('/site/'.length)), { cacheControl: false });
  });
  site.get('/site/test', page('test.html'));
  site.get('/site/sv/test', async (_req, res) => {
    const html = await fs.promises.readFile(path.join(PAGES, 'test.html'), 'utf8');
    fresh(res);
    const translated = swedishTest(html);
    res.type('html').send(isDevChannel() ? devLook(translated) : translated);
  });
  site.use('/site', express.static(path.join(PAGES, 'site'), { index: false, cacheControl: false, setHeaders: fresh }));
  return site;
}
