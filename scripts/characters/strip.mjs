// A film strip: eight moments of a move beside each other, one row per species and move, drawn with the game's own code.
//   node scripts/characters/strip.mjs fox,frog run,jump out.jpg          from public/characters (build first)
// Moves: idle walk run side start stop turn jump duck bump ready swing (a stick held where the yellow dot is) win0 win1 win2 lose0 lose1 lose2. far: the light mesh.
// The ground has a line every quarter of a metre and stays where it is: a foot that stands keeps its line.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const [names, moves, out, ...how] = process.argv.slice(2), PUBLIC = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../public');
if (!out) { console.log('node scripts/characters/strip.mjs <id,id> <move,move> <out.jpg> [far]'); process.exit(1); }
setTimeout(() => { console.log('took too long'); process.exit(1); }, 100000).unref();
const find = (dir, end) => (fs.existsSync(dir) ? fs.readdirSync(dir) : []).map(d => path.join(dir, d, end)).find(fs.existsSync);
const pw = find(path.join(os.homedir(), '.npm/_npx'), 'node_modules/playwright-core'), cache = path.join(os.homedir(), '.cache/ms-playwright');
const shell = fs.readdirSync(cache).filter(d => d.startsWith('chromium_headless_shell')).map(d => find(path.join(cache, d), 'chrome-headless-shell') || find(path.join(cache, d), 'headless_shell')).find(Boolean);
const { chromium } = createRequire(pw + '/')(pw);
const scripts = ['avatars', 'show-robots', 'avatar-3d', 'toon-3d', 'character-skin', 'character-3d', 'character-moves'].map(n => `<script src="/js/${n}.js"></script>`).join('');
const server = http.createServer((q, r) => {
  const p = q.url.split('?')[0];
  if (p === '/') { r.setHeader('content-type', 'text/html'); return r.end(`<body style="margin:0;background:#26314f"><script>var SH={}</script>${scripts}<canvas id="c"></canvas>`); }
  try { r.setHeader('content-type', p.endsWith('js') ? 'text/javascript' : 'application/octet-stream'); r.end(fs.readFileSync(PUBLIC + p)); } catch { r.statusCode = 404; r.end(); }
});
await new Promise(done => server.listen(0, '127.0.0.1', done));
const browser = await chromium.launch({ executablePath: shell, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  page.on('pageerror', e => console.log('PAGE', e.message)); page.on('console', m => m.type() === 'error' && !/404/.test(m.text()) && console.log('PAGE', m.text().slice(0, 1500)));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.evaluate(draw, { ids: names.split(','), moves: moves.split(','), far: how.includes('far') });
  await page.locator('#c').screenshot({ path: out, type: 'jpeg', quality: 88 });
} finally { await browser.close(); server.close(); }

async function draw({ ids, moves, far }) {
  const T = await import('/vendor/three/three.module.min.js'), R = new T.WebGLRenderer({ canvas: document.getElementById('c'), antialias: true, preserveDrawingBuffer: true });
  let seed = 7;
  Math.random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const FAST = { penguin: 1.7 };
  // before: seconds before the first picture; every: seconds between pictures; turn: how the camera sees it; at(t): speed along z and x, and the pose
  const MOVES = {
    idle: { before: 1, every: 1, turn: 25, at: () => ({}) }, walk: { before: 2, every: 0.08, turn: 80, at: () => ({ z: 0.9 }) }, run: { before: 2, every: 0.0555, turn: 80, at: v => ({ z: v }) }, side: { before: 1.5, every: 0.06, turn: 0, at: v => ({ x: v }) },
    start: { before: 0.5, every: 0.07, turn: 80, at: (v, t) => ({ z: t < 0 ? 0 : v * Math.min(1, t * 5) }) }, stop: { before: 1.5, every: 0.07, turn: 80, at: (v, t) => ({ z: t < 0.05 ? v : v * Math.max(0, 1 - (t - 0.05) * 6) }) },
    turn: { before: 1.5, every: 0.09, turn: 80, at: v => ({ z: v * 0.8, w: 1.8 }) },
    jump: { before: 1.2, every: 0.10, turn: 70, at: (v, t) => { const k = t / 0.55, y = k > 0 && k < 1 ? 4 * k * (1 - k) : 0; return { z: v, y: y * 0.75, pose: { air: y } }; } },
    duck: { before: 1.2, every: 0.09, turn: 70, at: (v, t) => ({ z: v, pose: { duck: t > 0.05 && t < 0.5 ? 1 : 0 } }) }, bump: { before: 1, every: 0.10, turn: 60, at: (v, t, first) => ({ pose: first ? { bump: 1, bumpZ: -1, bumpX: 0.3 } : {} }) },
    swing: { before: 1, every: 0.07, turn: 150, stick: true, at: (v, t) => ({ x: t < 0 ? 0 : 1.2, pose: { mood: 'ready', free: ['armR'], twist: t < 0 ? -0.5 : -0.5 + 1.2 * Math.min(1, t / 0.45) } }) },
    ready: { before: 1, every: 0.12, turn: 25, at: () => ({ pose: { mood: 'ready' } }) },
  };
  for (const i of [0, 1, 2]) { MOVES['win' + i] = { before: 0.75, every: 0.143, turn: 15, at: () => ({ pose: { mood: 'win', variant: i } }) }; MOVES['lose' + i] = { before: 0.5, every: 0.35, turn: 20, at: () => ({ pose: { mood: 'lose', variant: i } }) }; }
  const rows = [], N = 8, w = 200, h = 214;
  for (const id of ids) { const kind = await SH.character.load(T, id); if (kind.fallback) console.error('no file for ' + id); for (const m of moves) rows.push([kind, m]); }
  R.setSize(w * N, h * rows.length); R.setClearColor('#26314f'); R.setScissorTest(true);
  const lines = new Float32Array(81 * 6);
  for (let i = 0; i <= 80; i++) lines.set([-0.8, 0, (i - 40) / 4, 0.8, 0, (i - 40) / 4], i * 6);
  const grid = new T.LineSegments(new T.BufferGeometry().setAttribute('position', new T.BufferAttribute(lines, 3)), new T.LineBasicMaterial({ color: '#5b6da3' })), floor = new T.Mesh(new T.PlaneGeometry(1.6, 20).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: '#1b2440' }));
  floor.position.y = -0.01;
  const dot = new T.Mesh(new T.SphereGeometry(0.03), new T.MeshBasicMaterial({ color: '#ffe14a' })), stick = new T.Mesh(new T.CylinderGeometry(0.016, 0.016, 0.5).translate(0, 0.18, 0), new T.MeshBasicMaterial({ color: '#ffffff' }));
  const cam = new T.PerspectiveCamera(18.5, w / h, 0.1, 60);
  rows.forEach(([kind, name], row) => {
    const m = MOVES[name], c = kind.create({ rim: '#9ccfff', far }), scene = new T.Scene(), holder = new T.Group(), v = FAST[kind.id] || 3, dt = 1 / 60;
    holder.add(c.group); scene.add(holder, grid, floor);
    grid.rotation.y = floor.rotation.y = name === 'side' ? Math.PI / 2 : 0;
    let t = -m.before, shot = 0, first = true;
    while (shot < N) {
      const q = m.at(v, t, t >= 0 && first), a = holder.rotation.y;
      if (t >= 0) first = false;
      holder.position.x += ((q.x || 0) * Math.cos(a) + (q.z || 0) * Math.sin(a)) * dt; holder.position.z += ((q.z || 0) * Math.cos(a) - (q.x || 0) * Math.sin(a)) * dt; holder.position.y = q.y || 0; holder.rotation.y += (q.w || 0) * dt;
      c.animate({ dt, world: true, ...q.pose });
      if (m.stick) {
        const k = Math.max(0, Math.min(1, t / 0.45)), a = -0.9 + 2.6 * k;
        dot.position.set(0.12 + 0.62 * Math.cos(a), 0.78 + 0.35 * k, 0.12 + 0.45 * Math.sin(a + 0.7)); stick.position.copy(dot.position); stick.rotation.set(0.5, a, -1.1 + 0.8 * k);
        if (!dot.parent) c.group.add(dot, stick);
        c.hold('armR', dot.position, stick.quaternion); c.update();
      }
      t += dt;
      if (t < shot * m.every) continue;
      const x = holder.position.x, z = holder.position.z, k = -m.turn * Math.PI / 180, d = 6.6;
      cam.position.set(x + Math.sin(k) * -d * (name === 'side' ? 0 : 1), 1.75, z + Math.cos(k) * d); cam.lookAt(x, 0.95 + (q.y || 0) * 0.55, z);
      R.setViewport(shot * w, h * (rows.length - 1 - row), w, h); R.setScissor(shot * w, h * (rows.length - 1 - row), w, h); R.render(scene, cam);
      shot++;
    }
    dot.removeFromParent(); stick.removeFromParent(); c.dispose();
  });
}
