import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { PAGE, SCRIPT, TEST_PAGE, TEST_SCRIPT, swedishHome, swedishTest } from '../swedish.js';

const english = readFileSync('web/public/index.html', 'utf8');
const swedish = swedishHome(english);
const testEnglish = readFileSync('web/public/test.html', 'utf8');
const testSwedish = swedishTest(testEnglish);
const testFlowJs = readFileSync('web/public/site/js/test-flow.js', 'utf8');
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
      expect(page).toContain(`<meta property="og:image" content="https://smallhours.se/site/images/${picture}">`);
      expect(page).toContain(`<meta property="og:locale" content="${locale}">`);
      expect(existsSync(`web/public/site/images/${picture}`)).toBe(true);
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

  it('points beta guide links to the Swedish guide on /sv', () => {
    expect(english).toContain('href="/site/test"');
    expect(swedish).toContain('href="/site/sv/test"');
    expect(swedish).not.toContain('href="/site/test"');
  });
});

describe('the closed beta page in Swedish', () => {
  const TEST_SAME = new Set([
    'Small', 'hours', 'Smallhours', 'SV', '1', '2', '3', 'smallhours.se/tv',
    'På svenska', 'Sidan finns på svenska.', 'Visa på svenska', 'Stäng',
  ]);
  const testMarkup = testEnglish.replace(/<!--[\s\S]*?-->|<style\b[\s\S]*?<\/style>|<script\b[\s\S]*?<\/script>/g, '');

  it('has a translation for every text on the page', () => {
    const texts = [
      ...[...testMarkup.matchAll(/>([^<]+)</g)].map(m => squash(m[1])),
      ...[...testMarkup.matchAll(/\b(?:placeholder|aria-label|title)="([^"]+)"/g)].map(m => m[1]),
    ].filter(s => /\p{L}/u.test(s) && !TEST_SAME.has(s));
    expect(texts.length).toBeGreaterThan(25);
    expect([...new Set(texts)].filter(s => !TEST_PAGE[s])).toEqual([]);
  });

  it('keeps no translation of a text that is gone', () => {
    expect(Object.keys(TEST_PAGE).filter(s => !squash(testMarkup).includes(s))).toEqual([]);
  });

  it('has a translation for everything test-flow.js says, with the same values in it', () => {
    const said = [...testFlowJs.matchAll(/\bt\('([^']+)'/g)].map(m => m[1]);
    expect(said.length).toBeGreaterThan(2);
    expect(said.filter(s => !TEST_SCRIPT[s])).toEqual([]);
    expect(Object.keys(TEST_SCRIPT).filter(s => !said.includes(s))).toEqual([]);
    const values = s => (s.match(/\{\w+\}/g) || []).sort();
    for (const [from, to] of Object.entries(TEST_SCRIPT)) expect(values(to), from).toEqual(values(from));
  });

  it('is marked as Swedish, links back cleanly, and matches metadata', () => {
    expect(testSwedish).toContain('<html lang="sv">');
    expect(testSwedish).toContain('<a href="/site/test" hreflang="en" lang="en" aria-label="In English"');
    expect(testSwedish).toContain('<a href="/sv" class="flex');
    expect(testSwedish).toContain('<a href="/sv" class="underline hover:text-white">Start</a>');
    expect(testSwedish).toContain('var SH_TEST_TEXTS');
    expect(testEnglish).toContain('<a href="/site/sv/test" hreflang="sv"');

    for (const [page, address, picture, locale] of [
      [testEnglish, 'https://smallhours.se/site/test', 'share-en.jpg', 'en_US'],
      [testSwedish, 'https://smallhours.se/site/sv/test', 'share-sv.jpg', 'sv_SE'],
    ]) {
      expect(page).toContain(`<link rel="canonical" href="${address}">`);
      expect(page).toContain(`<meta property="og:url" content="${address}">`);
      expect(page).toContain(`<meta property="og:image" content="https://smallhours.se/site/images/${picture}">`);
      expect(page).toContain(`<meta property="og:locale" content="${locale}">`);
      const title = page.match(/<title>([^<]+)</)[1];
      expect(page).toContain(`<meta property="og:title" content="${title}">`);
    }
    const ids = html => [...html.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]);
    expect(ids(testSwedish)).toEqual(ids(testEnglish));
  });

  it('has all three Google Play links and no APK download link', () => {
    expect(testEnglish).toContain('https://groups.google.com/g/smallhours-tester');
    expect(testEnglish).toContain('https://play.google.com/apps/testing/se.aldervall.smallhours.tv');
    expect(testEnglish).toContain('https://play.google.com/store/apps/details?id=se.aldervall.smallhours.tv');
    expect(testEnglish).not.toContain('smallhours-tv.apk');
  });
});
