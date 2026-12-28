import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { PAGE, SCRIPT, swedishHome } from '../../src/home/swedish.js';
import { listGames } from '../../src/games/registry.js';

const english = readFileSync('public/index.html', 'utf8');
const swedish = swedishHome(english);
// Names, codes and addresses that are the same in both languages.
const SAME = new Set(['Small', 'hours', 'Smallhours', 'TV', 'SV', 'Quiz', 'Music Quiz', 'Palace', 'Texas Hold’em', 'Mormor', 'Alex', '7X95',
  'smallhours.se/tv', 'Downloader', 'smallhours.se/download/', 'smallhours-tv.apk', '1x', '3x', 'På svenska',
  'Sidan finns på svenska.', 'Visa på svenska', 'Stäng']);   // the hint for a Swedish browser on the English page
const markup = english.replace(/<!--[\s\S]*?-->|<style\b[\s\S]*?<\/style>|<script\b[\s\S]*?<\/script>/g, '');
const squash = s => s.replace(/\s+/g, ' ').trim();

describe('the front page in Swedish', () => {
  it('has a translation for every text on the page', () => {
    const texts = [
      ...[...markup.matchAll(/>([^<]+)</g)].map(m => squash(m[1])),
      ...[...markup.matchAll(/\b(?:placeholder|aria-label|title)="([^"]+)"/g)].map(m => m[1]),
    ].filter(s => /\p{L}/u.test(s) && !SAME.has(s));
    expect(texts.length).toBeGreaterThan(100);
    expect([...new Set(texts)].filter(s => !PAGE[s])).toEqual([]);
  });

  it('keeps no translation of a text that is gone', () => {
    expect(Object.keys(PAGE).filter(s => !squash(markup).includes(s))).toEqual([]);
  });

  it('has a translation for everything its script says, with the same values in it', () => {
    const said = [...english.matchAll(/\bt\('([^']+)'/g)].map(m => m[1]);
    expect(said.length).toBeGreaterThan(12);
    expect(said.filter(s => !SCRIPT[s])).toEqual([]);
    const values = s => (s.match(/\{\w+\}/g) || []).sort();
    for (const [from, to] of Object.entries(SCRIPT)) expect(values(to), from).toEqual(values(from));
  });

  it('is marked as Swedish and links to the English page, and the other way round', () => {
    expect(swedish).toContain('<html lang="sv">');
    expect(swedish).toContain('<a href="/" hreflang="en" lang="en" aria-label="In English"');
    expect(swedish).toContain('<a href="/sv" class="flex');
    expect(swedish).toContain('var SH_HOME_TEXTS');
    expect(english).toContain('<a href="/sv" hreflang="sv"');
  });

  it('gives a shared link and search engines its own address, picture and language', () => {
    for (const [page, address, picture, locale] of [[english, 'https://smallhours.se/', 'share-en.jpg', 'en_US'], [swedish, 'https://smallhours.se/sv', 'share-sv.jpg', 'sv_SE']]) {
      expect(page).toContain(`<link rel="canonical" href="${address}">`);
      expect(page).toContain(`<meta property="og:url" content="${address}">`);
      expect(page).toContain(`<meta property="og:image" content="https://smallhours.se/images/${picture}">`);
      expect(page).toContain(`<meta property="og:locale" content="${locale}">`);
      expect(existsSync(`public/images/${picture}`)).toBe(true);
      const title = page.match(/<title>([^<]+)</)[1];
      expect(page).toContain(`<meta property="og:title" content="${title}">`);
    }
    expect(swedish).toContain('<meta property="og:title" content="Smallhours – sällskapsspel');
  });

  it('leaves the page itself as it was: same ids, links and script', () => {
    const ids = html => [...html.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]);
    expect(ids(swedish)).toEqual(ids(english));
    const script = html => html.slice(html.indexOf('let joinCode'));
    expect(script(swedish)).toBe(script(english));
  });

  it('has a short, calm Swedish text for every game with a lobby picture', () => {
    for (const g of listGames().filter(x => x.hasLobbyTile)) {
      expect(g.aboutSv, g.id).toBeTruthy();
      expect(g.aboutSv.length, g.id).toBeLessThanOrEqual(100);
      expect(g.aboutSv, g.id).not.toContain('!');
    }
  });
});
