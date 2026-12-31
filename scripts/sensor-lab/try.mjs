// Runs one Sensor Lab test in headless Chromium, with a TV page and a pretend phone, and prints what the phone says.
//   node scripts/sensor-lab/try.mjs <test id, or all> [--actor file.mjs] [--out folder] [--seconds 60] [--phones 1]
// The actor plays the person: it may export init(page) (runs in place of the default gentle movement) and
// tick({ page, cdp, text, box, n, seconds }), called about seven times a second with the words now on the phone.
// The big button is pressed by itself. --out gets phone.png, tv.png (half-way) and end.png, tv-end.png.
// A pretend phone proves that a test works, never that a sense works on a real one.
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { openRoom, startServer } from '../../cli/src/checkout.js';

const ROOT = path.resolve(import.meta.dirname, '../..'), argv = process.argv.slice(2);
const opt = (name, other) => { const i = argv.indexOf('--' + name); return i < 0 ? other : argv[i + 1]; };
const id = argv[0], out = opt('out'), limit = Number(opt('seconds', 60)), phones = Number(opt('phones', 1));
const find = (dir, tail) => readdirSync(dir).map(d => path.join(dir, d, tail)).find(p => existsSync(p));
const pw = path.dirname(find(path.join(os.homedir(), '.npm/_npx'), 'node_modules/playwright-core/package.json'));
const cache = path.join(os.homedir(), '.cache/ms-playwright');
const exe = readdirSync(cache).filter(d => d.startsWith('chromium_headless_shell')).flatMap(d => readdirSync(path.join(cache, d)).map(s => path.join(cache, d, s, 'chrome-headless-shell'))).find(p => existsSync(p));
const { chromium } = createRequire(path.join(pw, 'x.js'))(pw);
const actor = opt('actor') ? await import(pathToFileURL(path.resolve(opt('actor')))) : {};
const sleep = ms => new Promise(ok => setTimeout(ok, ms));
const io = { env: process.env, err() {}, sleep, fetch };
if (out) mkdirSync(out, { recursive: true });

const server = await startServer(ROOT, { game: 'sensor-lab', quiet: true, io });
const browser = await chromium.launch({ executablePath: exe, args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
let failed = false;
try {
  const code = await openRoom(server.url, io);
  const watch = (page, who) => page.on('pageerror', e => { failed = true; console.log(`ERROR on ${who}:`, String(e.stack).slice(0, 500)); });
  const tv = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  watch(tv, 'the TV');
  await tv.goto(`${server.url}/host/${code}?tv=1`);
  const people = [];
  for (let i = 0; i < phones; i++) {
    const cx = await browser.newContext({ viewport: { width: 412, height: 860 }, hasTouch: true, isMobile: true, permissions: ['microphone', 'camera'] });
    await cx.addInitScript(() => { try { localStorage.setItem('sh_avatar_seen', '1'); localStorage.setItem('sh_app_hint_closed', '1'); localStorage.setItem('sh_fullscreen', '0'); } catch { /* no storage */ } });
    const page = await cx.newPage();
    watch(page, `phone ${i + 1}`);
    await page.goto(`${server.url}/player/${code}?name=${['Ada', 'Bo', 'Cy', 'Di'][i] || 'P' + i}`);
    people.push({ page, cdp: await cx.newCDPSession(page), last: '', n: 0 });
  }
  await sleep(1000);
  for (const { page } of people) {
    if (actor.init) await actor.init(page);
    else await page.evaluate(() => setInterval(() => {
      const t = performance.now() / 300;
      window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: (t * 20) % 360, beta: 40 + 10 * Math.sin(t), gamma: 5 }));
      window.dispatchEvent(new DeviceMotionEvent('devicemotion', { acceleration: { x: 1, y: 0, z: 0 }, accelerationIncludingGravity: { x: 1, y: 3 + Math.random(), z: 9 }, rotationRate: { alpha: 1, beta: 2, gamma: 3 }, interval: 16 }));
    }, 16));
    await page.evaluate(() => send({ type: 'SUGGEST_GAME', gameType: 'sensor-lab' }));
  }
  await sleep(400);
  if (phones === 1) await people[0].page.evaluate(() => send({ type: 'START_NOW' }));
  for (const { page } of people) await page.waitForSelector('#sensorLabSection .sl-test-btn', { timeout: 20000 });
  await sleep(600);
  for (const { page } of people) await page.evaluate(t => t === 'all' ? slTestAll() : slTestStart(t), id);
  const from = Date.now();
  let shot = false;
  for (;;) {
    const seconds = (Date.now() - from) / 1000;
    let busy = false;
    for (const p of people) {
      if (!(await p.page.isVisible('#slTest')) && !(await p.page.evaluate(() => !document.getElementById('slTestStop').hidden))) continue;
      busy = true;
      const text = await p.page.isVisible('#slReady') ? 'CARD ' + await p.page.textContent('.sl-ready-title') + ' | ' + await p.page.textContent('.sl-ready-last') : await p.page.textContent('#slTestText');
      if (text !== p.last) { p.last = text; console.log(`${seconds.toFixed(1)}s phone ${people.indexOf(p) + 1}: ${text}`); }
      if (await p.page.isVisible('#slTestGo')) await p.page.click('#slTestGo', { timeout: 1000 }).catch(() => {});
      if (await p.page.isVisible('.sl-ready-go')) await p.page.click('.sl-ready-go', { timeout: 1000 }).catch(() => {});
      const area = p.page.locator('#slArea');
      const box = await area.isVisible() ? await area.boundingBox() : null;
      await actor.tick?.({ ...p, text, box, n: p.n++, seconds });
    }
    if (!busy) break;
    if (out && !shot && seconds > Number(opt('shot', 6))) { shot = true; await people[0].page.screenshot({ path: path.join(out, 'phone.png') }); await tv.screenshot({ path: path.join(out, 'tv.png') }); }
    if (seconds > limit) { failed = true; console.log(`Still running after ${limit} s: stopped.`); break; }
    await sleep(150);
  }
  await sleep(500);
  if (out) { await people[0].page.screenshot({ path: path.join(out, 'end.png') }); await tv.screenshot({ path: path.join(out, 'tv-end.png') }); }
  const results = await tv.evaluate(() => typeof slState === 'undefined' ? null : slState).catch(() => null);
  if (results) console.log(JSON.stringify(results));
  if (id !== 'all') for (const p of people) console.log('Result:', await p.page.evaluate(t => [...document.querySelectorAll('#slTests button')].find(b => b.outerHTML.includes(`'${t}'`))?.textContent.trim().replace(/\s+/g, ' ') || 'no button for this test', id));
} finally { await browser.close(); await server.stop(); }
process.exit(failed ? 1 : 0);
