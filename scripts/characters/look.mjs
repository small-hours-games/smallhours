// Looks at one species: sculpts it (nothing is written to public/) and draws a sheet with the game's own code.
//   node scripts/characters/look.mjs fox out.jpg             front, sides, back, as a shadow, far mesh, and how it moves
//   node scripts/characters/look.mjs fox out.jpg face        the face close up, from three sides, blinking, glad, sad
//   node scripts/characters/look.mjs fox out.jpg pose        every pose large
//   node scripts/characters/look.mjs fox,penguin,octopus out.jpg row      beside each other, from the front and from behind
//   ... tv         with the lighter skin a TV gets
//   ... saved      uses public/characters/<id>.bin instead of sculpting again
// Needs a headless Chromium of Playwright (~/.cache/ms-playwright) and playwright-core (npx playwright once).
import { createRequire } from 'node:module';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { make } from './build.mjs';

const [names, out, ...how] = process.argv.slice(2), PUBLIC = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../public');
if (!names || !out) { console.log('node scripts/characters/look.mjs <id,id> <out.jpg> [face|pose|row] [tv] [saved]'); process.exit(1); }
setTimeout(() => { console.log('took too long'); process.exit(1); }, 100000).unref();
const t0 = Date.now(), ids = names.split(','), files = {};
for (const id of ids) files[`/characters/${id}.bin`] = how.includes('saved') ? fs.readFileSync(path.join(PUBLIC, 'characters', id + '.bin')) : (await make(id, { log: console.log })).file;

const find = (dir, end) => (fs.existsSync(dir) ? fs.readdirSync(dir) : []).map(d => path.join(dir, d, end)).find(fs.existsSync);
const pw = find(path.join(os.homedir(), '.npm/_npx'), 'node_modules/playwright-core'), cache = path.join(os.homedir(), '.cache/ms-playwright');
const shell = fs.readdirSync(cache).filter(d => d.startsWith('chromium_headless_shell')).map(d => find(path.join(cache, d), 'chrome-headless-shell') || find(path.join(cache, d), 'headless_shell')).find(Boolean);
const { chromium } = createRequire(pw + '/')(pw);
const scripts = ['avatars', 'show-robots', 'avatar-3d', 'toon-3d', 'character-skin', 'character-3d', 'character-moves'].map(n => `<script src="/js/${n}.js"></script>`).join('');
const server = http.createServer((q, r) => {
  const p = q.url.split('?')[0];
  if (p === '/') { r.setHeader('content-type', 'text/html'); return r.end(`<body style="margin:0;background:#26314f"><script>var SH=${how.includes('tv')?'{stage3d:{lowPower:true}}':'{}'}</script>${scripts}<canvas id="c"></canvas>`); }
  try { const f = files[p] || fs.readFileSync(PUBLIC + p); r.setHeader('content-type', p.endsWith('js') ? 'text/javascript' : 'application/octet-stream'); r.end(f); } catch { r.statusCode = 404; r.end(); }
});
await new Promise(done => server.listen(0, '127.0.0.1', done));
const browser = await chromium.launch({ executablePath: shell, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage({ viewport: { width: 1680, height: 1000 } });
  page.on('pageerror', e => console.log('PAGE', e.message)); page.on('console', m => m.type() === 'error' && !/404/.test(m.text()) && console.log('PAGE', m.text().slice(0, 1500)));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.evaluate(draw, { ids, how: how.find(h => h !== 'saved' && h !== 'tv') || 'sheet' });
  await page.locator('#c').screenshot({ path: out, type: 'jpeg', quality: 90 });
} finally { await browser.close(); server.close(); }
console.log(out, ((Date.now() - t0) / 1000).toFixed(1) + ' s');

async function draw({ ids, how }) {
  const T = await import('/vendor/three/three.module.min.js'), canvas = document.getElementById('c'), R = new T.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  let seed = 7;
  Math.random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };       // the same picture each time
  const kinds = [];
  for (const id of ids) { const k = await SH.character.load(T, id); if (k.fallback) console.error('no file for ' + id); kinds.push(k); }
  const RIM = '#9ccfff', cam = new T.PerspectiveCamera(20, 1, 0.1, 60), tiles = [];
  /** kind, seconds of a pose, turned by degrees, and how the camera looks */
  const tile = (kind, o = {}) => tiles.push({ kind, ...o });
  const run = { ahead: 1 }, [A] = kinds;
  if (how === 'face') {
    const f = { near: 1, y: 1.28 };
    [[0], [35], [90], [150]].forEach(([turn]) => tile(A, { ...f, turn }));
    tile(A, { ...f, turn: 15, pose: { mood: 'win' }, t: 1.3 }); tile(A, { ...f, turn: 15, pose: { mood: 'lose' }, t: 2 }); tile(A, { ...f, turn: 15, pose: { mood: 'ready' }, t: 1 }); tile(A, { ...f, turn: 15, blink: true });
  } else if (how === 'pose') {
    tile(A, { turn: 30, pose: run, t: 1.0 }); tile(A, { turn: 90, pose: run, t: 1.13 }); tile(A, { turn: 205, pose: run, t: 1.2 }); tile(A, { turn: 20, pose: { side: 1 }, t: 1.1 });
    tile(A, { turn: 25, pose: { mood: 'win' }, t: 1.42 }); tile(A, { turn: 25, pose: { mood: 'lose' }, t: 2 }); tile(A, { turn: 25, pose: { mood: 'ready' }, t: 1 }); tile(A, { turn: 200, pose: { ahead: 1, air: 1 }, t: 1 });
  } else if (how === 'row') {
    for (const turn of [20, 200]) for (const k of kinds) tile(k, { turn });
  } else {
    tile(A, { turn: 0 }); tile(A, { turn: 35 }); tile(A, { turn: 90 }); tile(A, { turn: 180 }); tile(A, { turn: 0, shadow: 1 }); tile(A, { turn: 90, shadow: 1 }); tile(A, { turn: 180, shadow: 1, small: 1 });
    tile(A, { turn: 30, pose: run, t: 1.0 }); tile(A, { turn: 90, pose: run, t: 1.13 }); tile(A, { turn: 200, pose: run, t: 1.2 }); tile(A, { turn: 25, pose: { mood: 'win' }, t: 1.42 }); tile(A, { turn: 25, pose: { mood: 'lose' }, t: 2 }); tile(A, { turn: 25, pose: { mood: 'ready' }, t: 1 }); tile(A, { turn: 30, far: true });
  }
  const rows = how === 'row' && ids.length > 6 ? 4 : 2, cols = Math.ceil(tiles.length / rows), W = Math.min(1680, how === 'row' ? cols * 330 : 1680), H = Math.round(Math.min(1000, W / cols * rows * (how === 'face' ? 1.12 : 1.5)));
  R.setSize(W, H); R.setClearColor('#26314f'); R.setScissorTest(true); R.autoClear = false;
  const ground = new T.Mesh(new T.CircleGeometry(0.62, 40).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: '#1b2440' }));
  tiles.forEach((o, i) => {
    const w = W / cols, h = H / rows, x = (i % cols) * w, y = H - h * (Math.floor(i / cols) + 1), scene = new T.Scene(), c = o.kind.create({ rim: RIM, far: o.far });
    for (let t = 0; t < (o.t ?? 0.4); t += 1 / 60) c.animate({ dt: 1 / 60, gaze: o.pose ? undefined : { x: 0, y: 0 }, ...o.pose });
    if (!o.pose) { c.lids(o.blink ? -0.36 : 0.92, o.blink ? -0.36 : -1.4); c.look(0, 0); }
    if (o.shadow) c.mesh.material = new T.ShaderMaterial({ vertexShader: c.material.vertexShader, fragmentShader: 'void main(){ gl_FragColor = vec4(0.0,0.0,0.0,1.0); }', uniforms: c.material.uniforms });
    const turn = new T.Group(); turn.add(c.group); turn.rotation.y = o.turn * Math.PI / 180; scene.add(turn, ground);
    cam.aspect = w / h;
    const size = c.size.height, d = o.near ? 3.1 : o.small ? 24 : 6.7;
    cam.position.set(0, o.near ? o.y + 0.1 : 1.35, d); cam.lookAt(0, o.near ? o.y : size * 0.5 + 0.06, 0); cam.updateProjectionMatrix();
    R.setViewport(x, y, w, h); R.setScissor(x, y, w, h); R.clear(); R.render(scene, cam);
    if (i === 0) window.info = { calls: R.info.render.calls, tris: c.triangles };
  });
}
