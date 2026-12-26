// Google Play's pictures from the brand art: node android-tv/store/make-graphics.mjs (needs Chromium).
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const here = import.meta.dirname;
const svg = name => 'data:image/svg+xml;base64,' + readFileSync(path.join(here, '../../public/images', name)).toString('base64');
const out = path.join(here, 'graphics');
const tmp = mkdtempSync(path.join(tmpdir(), 'sh-store-'));
mkdirSync(out, { recursive: true });

const LINE = 'Your phones are the controllers';
const wide = (logo, size) => `<img src="${svg('smallhours-logo.svg')}" style="width:${logo}px"><p style="font-size:${size}px">${LINE}</p>`;
const pictures = [
  { file: 'icon-512.png', w: 512, h: 512, body: `<img src="${svg('smallhours-mark.svg')}" style="width:400px;height:400px">` },
  { file: 'tv-banner-1280x720.png', w: 1280, h: 720, body: wide(900, 46) },
  { file: 'feature-1024x500.png', w: 1024, h: 500, body: wide(700, 36) },
];
for (const { file, w, h, body } of pictures) {
  const page = path.join(tmp, 'page.html');
  writeFileSync(page, `<!DOCTYPE html><meta charset="utf-8"><style>
    body { margin: 0; width: ${w}px; height: ${h}px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 28px;
      background: radial-gradient(circle at 50% 40%, #1d3268, #0b1530 75%); }
    p { margin: 0; color: #facc15; font-family: Fredoka, 'Plus Jakarta Sans', system-ui, sans-serif; font-weight: 600; }
  </style>${body}`);
  execFileSync(process.env.CHROMIUM || 'chromium', ['--headless', '--hide-scrollbars', `--user-data-dir=${tmp}/profile`,
    `--window-size=${w},${h}`, `--screenshot=${path.join(out, file)}`, 'file://' + page], { stdio: 'ignore' });
  console.log(file);
}
rmSync(tmp, { recursive: true, force: true });
