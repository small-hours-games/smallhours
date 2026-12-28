// Draws the picture Facebook, Messenger and others show for a link to smallhours.se: web/public/site/images/share-en.jpg and share-sv.jpg.
//   PLAYWRIGHT=/path/to/a/folder/with/playwright-core node scripts/share-image.mjs
// Run it again when the logo, the game pictures or the texts change. 1200x630, with nothing important near the edges.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const { chromium } = createRequire(path.join(process.env.PLAYWRIGHT || ROOT, 'package.json'))('playwright-core');
const TYPES = { svg: 'image/svg+xml', webp: 'image/webp', png: 'image/png' };
const file = p => `data:${TYPES[p.split('.').pop()]};base64,${fs.readFileSync(path.join(ROOT, p)).toString('base64')}`;
const TILES = ['arcade-racing', 'quiz-trivia', 'arcade-tennis', 'card-palace'];
const WHO = ['fox', 'frog', 'unicorn', 'penguin', 'bot-nova'];
const TEXTS = {
  en: ['Party games', 'on your TV', 'Your phones are the controllers'],
  sv: ['Sällskapsspel', 'på TV:n', 'Mobilerna är handkontroller'],
};
const portrait = id => file(`public/characters/portraits/${id}.webp`);

const page = ([one, two, three]) => `<!doctype html><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Fredoka:wght@600;700&family=Plus+Jakarta+Sans:wght@600&display=swap" rel="stylesheet">
<style>
  * { box-sizing: border-box; margin: 0; }
  body { width: 1200px; height: 630px; overflow: hidden; background: #0b1530; color: #fff; position: relative; font-family: Fredoka; }
  .logo { position: absolute; left: 64px; top: 60px; width: 330px; }
  h1 { position: absolute; left: 64px; top: 196px; font-size: 80px; line-height: 1.02; font-weight: 700; letter-spacing: -.01em; white-space: nowrap; }
  h1 span { color: #facc15; }
  p { position: absolute; left: 64px; top: 384px; font: 600 27px/1.3 "Plus Jakarta Sans"; color: #c3cde3; white-space: nowrap; }
  .who { position: absolute; left: 64px; bottom: 60px; display: flex; gap: 14px; }
  .who img { width: 84px; height: 84px; border-radius: 50%; background: #13234a; border: 3px solid #34467a; }
  .tv { position: absolute; right: 52px; top: 128px; width: 560px; padding: 14px; border-radius: 26px; background: #050b1c; border: 2px solid #34467a; }
  .tv div { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; padding: 14px; border-radius: 16px; background: #13234a; }
  .tv img { width: 100%; aspect-ratio: 1.72; object-fit: cover; object-position: 68% 50%; border-radius: 12px; display: block; }
  .foot { position: absolute; right: 252px; top: 500px; width: 160px; height: 12px; border-radius: 6px; background: #34467a; }
</style>
<img class="logo" src="${file('public/images/smallhours-logo.svg')}">
<h1>${one}<br><span>${two}</span></h1><p>${three}</p>
<div class="who">${WHO.map(w => `<img src="${portrait(w)}">`).join('')}</div>
<div class="tv"><div>${TILES.map(t => `<img src="${file(`games/${t}/client/tile.svg`)}">`).join('')}</div></div><i class="foot"></i>`;

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || '/usr/bin/chromium' });
for (const [lang, texts] of Object.entries(TEXTS)) {
  const tab = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  await tab.setContent(page(texts), { waitUntil: 'networkidle' });
  await tab.evaluate(() => document.fonts.ready);
  await tab.screenshot({ path: path.join(ROOT, `web/public/site/images/share-${lang}.jpg`), type: 'jpeg', quality: 90 });
}
await browser.close();
