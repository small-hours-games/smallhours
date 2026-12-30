// Small Hours - What tells the test server (dev.smallhours.se) from the real one: a DEV tag beside the logo,
// an orange line or stripe, an own tab icon and title, and no search engines. The game server and the website
// both send their pages through here. On production every page goes out exactly as it is in the repo.

import fs from 'node:fs';

export const isDevChannel = (env = process.env) => env.BUILD_CHANNEL === 'dev';

const ICON = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#fb923c"/><text x="32" y="42" font-family="system-ui,sans-serif" font-size="27" font-weight="800" text-anchor="middle" fill="#2a1202">DEV</text></svg>')}`;

// The TV and the phones have no room for a stripe: games measure the whole screen. They get a line over the
// top edge, which goes away while a game fills the TV, because anything over its picture costs frames there.
const STYLE = `<style>
.sh-dev-tag{display:inline-block;flex:none;margin-left:6px;padding:3px 7px;border-radius:6px;background:#fb923c;color:#2a1202;font:800 12px/1.1 system-ui,sans-serif;letter-spacing:0;text-align:center;text-shadow:none;vertical-align:middle;white-space:nowrap}
.sh-dev-tag small{display:block;font-size:9px;font-weight:700}
.sh-dev-stripe{padding:5px 16px;background:#fb923c;color:#2a1202;font:700 13px/1.4 system-ui,sans-serif;text-align:center}
.sh-dev-line{position:fixed;inset:0 0 auto;height:4px;z-index:2147483000;background:#fb923c;pointer-events:none}
body.host-screen .sh-dev-tag{margin-left:12px;padding:5px 11px;font-size:20px}
body.host-screen .sh-dev-tag small{font-size:12px}
body.game-immersive .sh-dev-line{display:none}
</style>`;

const STRIPE = {
  en: 'DEV server · for testing, not the real Smallhours',
  sv: 'DEV-server · för test, inte det riktiga Smallhours',
};

/** The page as the test server shows it. `line`: a thin line in place of the stripe (TV and phones). */
export function devLook(html, { version = '', line = false } = {}) {
  const lang = /<html[^>]*\blang="sv"/.test(html) ? 'sv' : 'en';
  const tag = `<span class="sh-dev-tag" title="Test server">DEV${line ? `<small>${version}</small>` : ''}</span>`;
  const top = line ? '<div class="sh-dev-line" aria-hidden="true"></div>' : `<div class="sh-dev-stripe">${STRIPE[lang]}${version && ` · v${version}`}</div>`;
  return html
    .replace(/<title>(?!DEV)/, '<title>DEV · ')
    .replace(/<link rel="(?:icon|apple-touch-icon)"[^>]*>\s*/g, '')
    .replace('</head>', () => `<meta name="robots" content="noindex">\n<link rel="icon" type="image/svg+xml" href="${ICON}">\n${STYLE}\n</head>`)
    .replace(/<body\b[^>]*>/, body => `${body}\n${top}`)
    .replace(/<img class="(?:brand-logo|brand-symbol|mark)"[^>]*>|<img src="\/site\/images\/smallhours-logo\.svg"[^>]*>|Small<span style="color:#facc15">hours<\/span>|Small Hours Admin(?=<\/a>)/g, logo => logo + tag);
}

/** Send a page from the disk; on the test server with its DEV look. */
export function sendPage(res, file, { version, status = 200, line = false, options = {}, onError } = {}) {
  res.status(status);
  if (!isDevChannel()) return onError ? res.sendFile(file, options, onError) : res.sendFile(file, options);
  return fs.promises.readFile(file, 'utf8').then(
    html => res.set('Cache-Control', 'no-cache').type('html').send(devLook(html, { version, line })),
    err => { if (onError) onError(err); else res.status(404).type('text').send('Not found'); },
  );
}
