// Photographs Midnight Runner: the TV's own code in a headless Chromium, on a clock of its own, so that the
// same moment can be drawn again and again.
//   node scripts/runner/look.mjs out/ --at 5,300,900          pictures at these metres (out/m0005.jpg ...)
//   ... --at ready,count,finish,podium,board                  or at these moments
//   ... --people 1 --bots 3    who runs (a person here is steered along the clear lane)
//   ... --seed 3               another road      --size 1920x1080      --length 1500
//   ... --do "SH_X.y()"        runs this in the page before each picture (sim = the race, app = the stage)
//   ... --burst 6 --every 0.1  six pictures, 0.1 s apart, from each place, on one sheet
//   ... --tv                   the lighter shaders a TV gets
// It prints draw calls, triangles and textures for every picture, and every error in the page.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..'), PUBLIC = path.join(ROOT, 'public'), CLIENT = path.join(ROOT, 'games/arcade-runner/client');
const argv = process.argv.slice(2), opt = (n, or) => { const i = argv.indexOf('--' + n); return i < 0 ? or : argv[i + 1]; };
const out = argv[0];
if (!out || out.startsWith('--')) { console.log('node scripts/runner/look.mjs <folder> --at 5,300,900 (see the top of the file)'); process.exit(1); }
fs.mkdirSync(out, { recursive: true });
const [W, H] = opt('size', '1920x1080').split('x').map(Number), places = opt('at', '5,300,900,1600').split(',');
const people = Number(opt('people', 1)), bots = Number(opt('bots', 3)), burst = Number(opt('burst', 1)), every = Number(opt('every', 0.1));

const list = d => { const dir = path.join(CLIENT, d); return fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => f.endsWith('.js')).sort().map(f => `/game/${d}/${f}`) : []; };
const shared = ['game-api', 'input-link', 'avatars', 'avatar-3d', 'stage-3d', 'toon-3d', 'character-skin', 'character-moves', 'character-3d', 'character-arms', 'ai-robots', 'show-robots'].map(n => `/js/${n}.js`);
const { publicPersonas } = await import('../../src/engine/bots/personas.js');
const page0 = `<!doctype html><meta charset="utf-8"><link href="https://fonts.googleapis.com/css2?family=Fredoka:wght@500;600;700&family=Barlow+Condensed:wght@700;800&display=swap" rel="stylesheet"><link rel="stylesheet" href="/game/style.css"><style>body{margin:0;background:#000}#gameContent{width:${W}px;height:${H}px}</style>
<div id="gameContent"></div><script>var SH_AI = ${JSON.stringify(publicPersonas())};
var state = { playerNames: { p1: 'Niklas', p2: 'Maja', p3: 'Olle', p4: 'Sam' }, playerAvatars: { p1: '🦊', p2: '🐧', p3: '🐸', p4: '🦁' } }, sent = [];
function send(m) { sent.push(m); }
(() => {                                   // the page's clock and its frames are ours
  let now = 1000, frames = []; const real = performance.now.bind(performance);
  let seed = ${Number(opt('seed', 1)) * 7919 + 13};
  Math.random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  performance.now = () => now; window.realNow = real;
  window.requestAnimationFrame = f => { frames.push(f); return frames.length; }; window.cancelAnimationFrame = () => {};
  window.frame = dt => { now += dt * 1000; const f = frames; frames = []; for (const x of f) x(now); };
})();
</script>${[...shared, ...list('lib'), ...list('tv-lib'), '/game/tv.js'].map(s => `<script src="${s}"></script>`).join('')}`;

const TYPES = { js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', html: 'text/html', png: 'image/png', webp: 'image/webp', woff2: 'font/woff2' };
const server = http.createServer((q, r) => {
  const p = decodeURIComponent(q.url.split('?')[0]);
  r.setHeader('content-type', TYPES[p.split('.').pop()] || (p === '/' ? 'text/html' : 'application/octet-stream'));
  if (p === '/') return r.end(page0);
  const file = p.startsWith('/game/') ? path.join(CLIENT, p.slice(6)) : p.startsWith('/games/runner/') ? path.join(CLIENT, p.slice(14)) : path.join(PUBLIC, p);
  try { r.end(fs.readFileSync(file)); } catch { r.statusCode = 404; r.end(); }
});
await new Promise(done => server.listen(0, '127.0.0.1', done));

const find = (dir, end) => (fs.existsSync(dir) ? fs.readdirSync(dir) : []).map(d => path.join(dir, d, end)).find(fs.existsSync);
const { chromium } = createRequire(find(path.join(os.homedir(), '.npm/_npx'), 'node_modules/playwright-core') + '/')(find(path.join(os.homedir(), '.npm/_npx'), 'node_modules/playwright-core'));
const cache = path.join(os.homedir(), '.cache/ms-playwright');
const shell = fs.readdirSync(cache).filter(d => d.startsWith('chromium_headless_shell')).map(d => find(path.join(cache, d), 'chrome-headless-shell') || find(path.join(cache, d), 'headless_shell')).find(Boolean);
const browser = await chromium.launch({ executablePath: shell, args: ['--no-sandbox', ...(process.env.LOOK_GPU ? ['--use-angle=gl-egl', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'])] });
let failed = false;
try {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.on('pageerror', e => { failed = true; console.log('PAGE', e.stack || e.message); });
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') { if (!/404|GPU stall|GL Driver Message/.test(m.text())) { console.log('PAGE', m.text().slice(0, 1500)); if (m.type() === 'error') failed = true; } } });
  await page.goto(`http://127.0.0.1:${server.address().port}/${argv.includes('--tv') ? '?tv=1' : ''}`);
  await page.evaluate(({ people, bots, length }) => {
    const players = [...Array(people)].map((_, i) => 'p' + (i + 1)).concat([...Array(bots)].map((_, i) => 'bot_' + (i + 1)));
    const scores = {}; for (const p of players) scores[p] = 0;
    window.msg = { type: 'GAME_STATE', game: 'runner', phase: 'playing', players, scores, lengthM: length };
    SH.game('runner').render(window.msg);
  }, { people, bots, length: Number(opt('length', 2400)) });
  await page.waitForFunction(() => window.__runner && window.__runner.sim, null, { timeout: 20000, polling: 100 });
  await page.waitForTimeout(600);           // fonts and pictures on signs
  await page.evaluate(() => {
    const app = __runner.app, R = app.renderer, draw = R.render.bind(R);
    window.sim = __runner.sim; window.app = app; window.drawing = false;
    R.render = (...a) => { if (window.drawing) draw(...a); };
    const race = window.SH_RUNNER_RACE;
    // One frame; people are steered along the clear way, and jump now and then.
    window.go = (dt = 1 / 60) => {
      const s = __runner.sim, r0 = s.race;
      if (r0.phase === 'ready') for (const p of s.people) if (!p.ready) race.command(r0, p.id, 'jump');
      if (r0.phase === 'run') s.people.forEach((p, i) => {
        const next = r0.path.find(q => q.at > r0.distance - 1); if (!next || p.down > 0) return;
        const d = next.lane - p.lane; if (d && !(Math.floor(r0.time * 60) % 7)) race.command(r0, p.id, d < 0 ? 'left' : 'right');
        if (Math.floor(r0.time * 60 + i * 50) % 190 === 0) race.command(r0, p.id, 'jump');
      });
      frame(dt);
    };
  });
  for (const place of places) {
    const t0 = Date.now(), info = await page.evaluate(({ place, extra }) => {
      const n = Number(place), s = () => __runner.sim;
      const there = { ready: () => s().clock > 0.8, count: () => s().race.phase === 'count' && s().race.count < 1.6, finish: () => s().race.phase === 'finale', podium: () => s().podium && s().clock > s().podiumAt + 1.6, board: () => s().boarded && s().clock > s().boardAt + 1.2 }[place] || (() => s().race.distance >= n);
      window.drawing = false;
      for (let i = 0; i < 40000 && !there(); i++) go();
      if (extra) (0, eval)(extra);
    }, { place, extra: opt('do', '') });
    const name = Number.isFinite(Number(place)) ? 'm' + String(place).padStart(4, '0') : place, shots = [];
    for (let i = 0; i < burst; i++) {
      const got = await page.evaluate(({ step }) => {
        window.drawing = false;
        for (let t = 0; t < step - 1e-6; t += 1 / 60) go();
        const app = __runner.app, R = app.renderer;
        window.drawing = true;
        R.info.autoReset = false; R.info.reset();
        go();
        const i = { calls: R.info.render.calls, tris: R.info.render.triangles, textures: R.info.memory.textures, geometries: R.info.memory.geometries, m: Math.round(__runner.sim.race.distance), phase: __runner.sim.race.phase };
        const url = R.domElement.toDataURL('image/jpeg', 0.9);
        window.drawing = false;
        return { i, url };
      }, { step: i ? every : 0 });
      shots.push(got.url);
      if (!i || i === burst - 1) console.log(name, JSON.stringify(got.i), `${Date.now() - t0} ms`);
    }
    const file = path.join(out, name + '.jpg');
    if (burst === 1) fs.writeFileSync(file, Buffer.from(shots[0].split(',')[1], 'base64'));
    else {
      const url = await page.evaluate(async shots => {
        const imgs = await Promise.all(shots.map(s => new Promise(ok => { const i = new Image(); i.onload = () => ok(i); i.src = s; })));
        const cols = Math.min(3, imgs.length), w = Math.round(1920 / cols), h = Math.round(w * imgs[0].height / imgs[0].width), c = document.createElement('canvas');
        c.width = w * cols; c.height = h * Math.ceil(imgs.length / cols);
        imgs.forEach((im, i) => c.getContext('2d').drawImage(im, (i % cols) * w, Math.floor(i / cols) * h, w, h));
        return c.toDataURL('image/jpeg', 0.9);
      }, shots);
      fs.writeFileSync(file, Buffer.from(url.split(',')[1], 'base64'));
    }
  }
} catch (e) { failed = true; console.log('FAILED', e.message); } finally { await browser.close(); server.close(); }
process.exit(failed ? 1 : 0);
