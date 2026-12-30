// Small Hours - The phone and TV parts of each game plugin, written into the pages.
// A game may ship client/lib/*.js (both screens), client/tv-lib/*.js (the TV only), client/phone.js, client/tv.js, client/phone.html
// (its phone section) and client/style.css inside its own sourceDir. All of them are optional.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { gameBase, getCatalogVersion, getGame, listGames, publicGames, releaseOf } from './registry.js';
import { isGameVisibleInLobby } from './visibility.js';
import { publicPersonas } from '../engine/bots/personas.js';
import { API_CARD_CLIENT_DIR, DEFAULT_GAMES_DIR, LIVE_GAMES } from './paths.js';
import { BUILD_INFO } from '../version.js';

export const GAMES_DIR = DEFAULT_GAMES_DIR;
const ASSET_VERSION = encodeURIComponent(BUILD_INFO.shortCommit || BUILD_INFO.version || 'dev');

export function clientDirForGame(gameOrId) {
  if (!gameOrId) return null;
  if (gameOrId === '_api-card') return API_CARD_CLIENT_DIR;
  const game = typeof gameOrId === 'string' ? getGame(gameOrId) : gameOrId;
  if (game?.sourceDir) return join(game.sourceDir, 'client');
  const fallbackFolder = typeof gameOrId === 'string' ? gameOrId : game?.folder || game?.id;
  return fallbackFolder ? join(DEFAULT_GAMES_DIR, fallbackFolder, 'client') : null;
}

const fragmentCache = new Map();

function pageVersionOf(games) {
  const parts = [ASSET_VERSION, publicGames(games), games.map(g => [g.id, releaseOf(g)])];
  return createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0, 12);
}

let currentPage = null;

/** What a page opened in the lobby now would have as SH_PAGE. A page with another one is out of date. */
export function pageVersion() {
  const version = getCatalogVersion();
  if (currentPage?.version !== version) {
    currentPage = { version, page: pageVersionOf(listGames().filter(g => isGameVisibleInLobby(g))) };
  }
  return currentPage.page;
}

function scriptsFor(gameOrId, screen) {
  const id = typeof gameOrId === 'string' ? gameOrId : gameOrId.id;
  const dir = clientDirForGame(gameOrId);
  if (!dir || !existsSync(dir)) return [];
  // Every phone loads the parts of every game, so what only the TV draws stays off the phone page.
  const lib = (screen === 'tv' ? ['lib', 'tv-lib'] : ['lib']).flatMap(folder => (existsSync(join(dir, folder))
    ? readdirSync(join(dir, folder)).filter(f => f.endsWith('.js')).sort().map(f => `${folder}/${f}`)
    : []));
  // A game with a release has it in its address; the rest are renewed with the server.
  const release = typeof gameOrId === 'object' && releaseOf(gameOrId);
  const [base, query] = release ? [gameBase(gameOrId), ''] : [`/games/${id}/`, `?v=${ASSET_VERSION}`];
  return [...lib, `${screen}.js`].filter(f => existsSync(join(dir, f))).map(f => base + f + query);
}

/**
 * `pinned`: the games a room is playing right now. A page opened in the middle of a game gets
 * those versions, whatever the catalog offers by then.
 */
function getPageFragments(screen, pinned = []) {
  const version = getCatalogVersion();
  const visible = listGames().filter(g => isGameVisibleInLobby(g));
  const usual = pinned.every(p => visible.includes(p));
  const cached = fragmentCache.get(screen);
  if (usual && cached && cached.version === version) return cached;

  const games = visible.map(g => pinned.find(p => p.id === g.id) || g);
  games.push(...pinned.filter(p => !games.includes(p)));
  const customAliases = games
    .filter(g => g.isCustom && (g.kind === 'card-rules' || g.kind === 'card-remote' || g.kind === 'quiz'))
    .map(g => ({ id: g.id, base: g.kind === 'quiz' ? 'quiz' : '_api-card' }));
  // Register both canonical ID and any legacy aliases (e.g. 'card-palace' <-> 'shithead')
  // so client plugins calling SH.registerGame with either name work seamlessly.
  const builtInAliases = games.flatMap(g =>
    (g.aliases || []).flatMap(alias => [
      { id: alias, base: g.id },
      { id: g.id, base: alias },
    ])
  );
  const dynamicAliases = [...customAliases, ...builtInAliases];

  const catalog = '<script>var SH_GAMES = ' + JSON.stringify(publicGames(games)).replace(/</g, '\\u003c') + ';' +
    'var SH_AI = ' + JSON.stringify(publicPersonas()).replace(/</g, '\\u003c') + ';' +
    'var SH_DYNAMIC_ALIASES = ' + JSON.stringify(dynamicAliases).replace(/</g, '\\u003c') + ';' +
    'var SH_RELEASES = ' + JSON.stringify(Object.fromEntries(games.filter(releaseOf).map(g => [g.id, releaseOf(g)]))) + ';' +
    'var SH_PAGE = ' + JSON.stringify(pageVersionOf(games)) + ';</script>';
  const styles = games
    .filter(g => {
      const dir = clientDirForGame(g);
      return dir && existsSync(join(dir, 'style.css'));
    })
    .map(g => `<link rel="stylesheet" href="${gameBase(g)}style.css${releaseOf(g) ? '' : `?v=${ASSET_VERSION}`}">`).join('\n  ');
  const apiCardScripts = scriptsFor('_api-card', screen);
  const scripts = [...new Set([...games.flatMap(g => scriptsFor(g, screen)), ...apiCardScripts])]
    .map(src => `<script src="${src}"></script>`).join('\n  ')
    + (LIVE_GAMES && screen === 'tv' ? '\n  <script src="/js/live-dev.js"></script>' : '');
  const apiCardSection = screen === 'phone' && existsSync(join(API_CARD_CLIENT_DIR, 'phone.html'))
    ? [readFileSync(join(API_CARD_CLIENT_DIR, 'phone.html'), 'utf8')]
    : [];
  const sections = screen === 'phone'
    ? [
      ...games
        .map(g => {
          const dir = clientDirForGame(g);
          return dir ? join(dir, 'phone.html') : null;
        })
        .filter(f => f && existsSync(f))
        .map(f => readFileSync(f, 'utf8')),
      ...apiCardSection,
    ].join('\n')
    : '';

  const entry = { version, catalog, styles, sections, scripts };
  if (usual) fragmentCache.set(screen, entry);
  return entry;
}

/** Fill in the plugin markers of host.html ('tv') or player.html ('phone'). */
export function renderGamePage(html, screen, pinned) {
  const { catalog, styles, sections, scripts } = getPageFragments(screen, pinned);
  return html
    .replace(/(<(?:script|link)\b[^>]*?\b(?:src|href)=")(\/(?:js|css)\/[^"?#]+)(")/g, (_, pre, url, post) => `${pre}${url}?v=${ASSET_VERSION}${post}`)
    .replace('<!-- game-catalog -->', () => catalog)
    .replace('<!-- game-styles -->', () => styles)
    .replace('<!-- game-sections -->', () => sections)
    .replace('<!-- game-scripts -->', () => scripts);
}
