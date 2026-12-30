// Photographs Midnight Runner: the TV's own code in a headless Chromium, on a clock of its own, so that the
// same moment can be drawn again and again.
//   node scripts/runner/look.mjs out/ --at 5,300,900          pictures at these metres (out/m0005.jpg ...)
//   ... --at ready,count,finish,podium,board                  or at these moments
//   ... --people 1 --bots 3    who runs (a person here is steered along the clear lane)
//   ... --seed 3               another road      --size 1920x1080      --length 1500
//   ... --do "SH_X.y()"        runs this in the page before each picture (sim = the race, app = the stage)
//   ... --burst 6 --every 0.1  six pictures, 0.1 s apart, from each place, on one sheet
//   ... --tv                   the lighter shaders a TV gets
//   ... --lang sv              the texts in Swedish
//   ... --serve 3977           no pictures: the race runs by itself in real time on this port, and window.report() in the page
//                              says how many frames came late in each part of it (scripts/runner/tv.mjs opens it on a real TV)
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
const page0 = `<!doctype html><meta charset="utf-8"><link href="https://fonts.googleapis.com/css2?family=Fredoka:wght@500;600;700&family=Barlow+Condensed:wght@700;800&display=swap" rel="stylesheet"><link rel="stylesheet" href="/css/card-loader.css"><link rel="stylesheet" href="/game/style.css"><style>body{margin:0;background:#000}#gameContent{width:${W}px;height:${H}px}</style>
<div id="gameContent"></div><script>var SH_AI = ${JSON.stringify(publicPersonas())};
var state = { playerNames: { p1: 'Niklas', p2: 'Maja', p3: 'Olle', p4: 'Sam' }, playerAvatars: { p1: '🦊', p2: '🐧', p3: '🐸', p4: '🦁' } }, sent = [];
function send(m) { sent.push(m); }
${argv.includes('--serve') ? '' : `(() => {                                   // the page's clock and its frames are ours
  let now = 1000, frames = []; const real = performance.now.bind(performance);
  let seed = ${Number(opt('seed', 1)) * 7919 + 13};
  Math.random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  performance.now = () => now; window.realNow = real;
  window.requestAnimationFrame = f => { frames.push(f); return frames.length; }; window.cancelAnimationFrame = () => {};
  window.frame = dt => { now += dt * 1000; const f = frames; frames = []; for (const x of f) x(now); };
})();`}
</script>${['game-api.js', 'i18n.js', 'card-loader.js'].map(f => '/js/' + f).concat(shared.filter(f => !/\/(i18n|game-api|card-loader)\.js$/.test(f)), list('lib'), list('tv-lib'), `<LANG>`, '/game/tv.js').map(s => s === '<LANG>' ? `<script>SH.applySettings({ language: '${opt('lang', 'en')}' })</script>` : `<script src="${s}"></script>`).join('')}${argv.includes('--serve') ? `<script>(${live.toString()})()</script>` : ''}`;

const TYPES = { js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', html: 'text/html', png: 'image/png', webp: 'image/webp', woff2: 'font/woff2' };
const server = http.createServer((q, r) => {
  const p = decodeURIComponent(q.url.split('?')[0]);
  r.setHeader('content-type', TYPES[p.split('.').pop()] || (p === '/' ? 'text/html' : 'application/octet-stream'));
  if (p === '/') return r.end(page0);
  const file = p.startsWith('/game/') ? path.join(CLIENT, p.slice(6)) : p.startsWith('/games/runner/') ? path.join(CLIENT, p.slice(14)) : path.join(PUBLIC, p);
  try { r.end(fs.readFileSync(file)); } catch { r.statusCode = 404; r.end(); }
});
await new Promise(done => server.listen(Number(opt('serve', 0)), '127.0.0.1', done));

// The race by itself, in real time, for a real screen.
if (argv.includes('--serve')) {
  console.log(`http://localhost:${server.address().port}/?tv=1`);
  await new Promise(() => {});
}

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
        for (let t = 1 / 60; t < step - 1e-6; t += 1 / 60) go();   // the last frame of the step is the drawn one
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

/** Runs in the page: a race that steers itself, and a note of every frame. ?pixels= holds the resolution, ?length= ?people= ?bots=, ?from= metres to begin at */
function live() {
  const q = new URLSearchParams(location.search), n = (k, or) => Number(q.get(k) || or), notes = [];
  document.getElementById('gameContent').style.cssText = 'width:100vw;height:100vh';
  if (q.get('pixels')) SH.stage3d.createFrameGovernor = () => ({ pixels: () => n('pixels'), tick() {} });
  const players = Array.from({ length: n('people', 1) }, (_, i) => 'p' + (i + 1)).concat(Array.from({ length: n('bots', 3) }, (_, i) => 'bot_' + (i + 1)));
  const t0 = performance.now(), took = {};
  const time = (o, k, name) => { const f = o && o[k]; if (f) o[k] = function (...a) { const t = performance.now(), r = f.apply(this, a); took[name] = Math.round((took[name] || 0) + performance.now() - t); return r; }; };
  for (const k of Object.keys(window)) if (k.startsWith('SH_RUNNER_') && window[k] && k !== 'SH_RUNNER_RACE') { time(window[k], 'create', k.slice(10)); time(window[k], 'createRunnerWorld', 'whole world'); }
  for (const [k, d] of Object.entries(window.SH_RUNNER_DISTRICTS)) time(d, 'build', k);
  SH.loadThree().then(THREE => {             // the first pictures: what goes to the graphics chip
    const P = WebGLRenderingContext.prototype, G = WebGL2RenderingContext.prototype;
    for (const c of [P, G]) for (const k of ['linkProgram', 'getProgramParameter', 'getProgramInfoLog', 'getShaderInfoLog', 'texImage2D', 'texSubImage2D', 'generateMipmap', 'bufferData', 'drawElements', 'readPixels']) time(c, k, 'gl.' + k);
  });
  SH.game('runner').render({ type: 'GAME_STATE', game: 'runner', phase: 'playing', players, scores: {}, lengthM: n('length', 1500), ...(q.get('from') && { progress: { distance: n('from'), seq: 1 } }) });
  const race = window.SH_RUNNER_RACE;
  let last = 0, built = 0; const stops = [];   // the longest stops while it loads
  const step = now => {
    requestAnimationFrame(step);
    const s = window.__runner && window.__runner.sim;
    if (s) {
      if (!built) built = now - t0;
      const r0 = s.race;
      if (r0.phase === 'ready') for (const p of s.people) if (!p.ready && s.clock > 3) race.command(r0, p.id, 'jump');
      if (r0.phase === 'run') for (const p of s.people) {
        const next = r0.path.find(k => k.at > r0.distance - 1), d = next && p.down <= 0 ? next.lane - p.lane : 0;
        if (d && Math.random() < 0.15) race.command(r0, p.id, d < 0 ? 'left' : 'right');
      }
      if (last) notes.push(now - last, r0.phase === 'run' ? r0.distance : r0.phase === 'finale' || r0.phase === 'over' ? 1e6 : -1);
    }
    if (!s && last && now - last > 100) stops.push(Math.round(now - last));
    last = now;
  };
  requestAnimationFrame(step);
  window.report = () => {
    const parts = new Map(), c = window.__runner.app.renderer.domElement;
    for (let i = 0; i < notes.length; i += 2) {
      const m = notes[i + 1], k = m < 0 ? 'start' : m >= 1e6 ? 'end' : 'm' + Math.floor(m / 150) * 150;
      const p = parts.get(k) || parts.set(k, { n: 0, ms: 0, late: 0, worst: 0 }).get(k);
      p.n += 1; p.ms += notes[i]; p.worst = Math.max(p.worst, notes[i]);
      if (notes[i] > 21) p.late += 1;
    }
    return { size: c.width + 'x' + c.height, builtMs: Math.round(built), stops: stops.join(' '), took, phase: window.__runner.sim.race.phase, podium: window.__runner.sim.podium, parts: [...parts].map(([k, p]) => `${k}: ${(1000 * p.n / p.ms).toFixed(1)} fps, late ${p.late}/${p.n}, worst ${Math.round(p.worst)} ms`) };
  };
}
