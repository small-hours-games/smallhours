// Portraits of the characters: head and shoulders with the game's own shader, on nothing (see-through),
// for the places that show a player's face without 3D (SH.avatarSvg in public/js/avatars.js puts them on a disc).
//   node scripts/characters/portraits.mjs                    every avatar and robot -> public/characters/portraits/<id>.webp
//   node scripts/characters/portraits.mjs fox,crab           only these
//   node scripts/characters/portraits.mjs fox,crab out.jpg   nothing is saved: a sheet to look at, large and as small as in the games
// Run it again for a species whose .bin has changed. Needs what look.mjs needs: Playwright's headless Chromium and playwright-core.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AVATAR_POOL } from '../../src/session/room.js';
import { AI_PERSONAS } from '../../src/engine/bots/personas.js';

const SIZE = 192, MOST = 14000;                                 // pixels, bytes
const PUBLIC = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../public'), DIR = path.join(PUBLIC, 'characters/portraits');

// What the usual picture (the whole head, a little of the shoulders) does not suit. turn: degrees to the viewer's right.
// zoom: larger is closer. up: metres the camera moves. open: the jaw, radians. lids: how open the eyes are.
const USUAL = { turn: 27, tilt: 3, zoom: 1, up: 0, open: 0.1, lids: 0.82 };
const OWN = {
  lion: { zoom: 1.06, up: 0.02 }, koala: { zoom: 1.1 }, unicorn: { zoom: 1.08, turn: 32 }, parrot: { zoom: 1.1, turn: 34 }, elf: { zoom: 1.06 },
  panda: { lids: 0.6 }, dolphin: { turn: 46 }, flamingo: { turn: 38 }, dino: { turn: 34 },
  octopus: { zoom: 0.7, turn: 18, up: -0.13 }, crab: { zoom: 0.74, turn: 16 }, butterfly: { zoom: 0.86, turn: 20 }, whale: { turn: 22 },
  'bot-nova': { zoom: 0.86, up: -0.08 }, 'bot-glitch': { zoom: 0.9, up: -0.04 }, 'bot-rocket': { zoom: 0.92 }, 'bot-sat': { zoom: 0.92, up: -0.03 },
};

const [names, sheet] = process.argv.slice(2);
setTimeout(() => { console.log('took too long'); process.exit(1); }, 110000).unref();
const find = (dir, end) => (fs.existsSync(dir) ? fs.readdirSync(dir) : []).map(d => path.join(dir, d, end)).find(fs.existsSync);
const pw = find(path.join(os.homedir(), '.npm/_npx'), 'node_modules/playwright-core'), cache = path.join(os.homedir(), '.cache/ms-playwright');
const shell = fs.readdirSync(cache).filter(d => d.startsWith('chromium_headless_shell')).map(d => find(path.join(cache, d), 'chrome-headless-shell') || find(path.join(cache, d), 'headless_shell')).find(Boolean);
const { chromium } = createRequire(pw + '/')(pw);
const scripts = ['avatars', 'show-robots', 'avatar-3d', 'toon-3d', 'character-skin', 'character-moves', 'character-3d'].map(n => `<script src="/js/${n}.js"></script>`).join('');
const server = http.createServer((q, r) => {
  const p = q.url.split('?')[0];
  if (p === '/') { r.setHeader('content-type', 'text/html'); return r.end(`<body style="margin:0;background:#0b1530"><script>var SH={}</script>${scripts}<canvas id="c"></canvas>`); }
  try { const f = fs.readFileSync(PUBLIC + p); r.setHeader('content-type', p.endsWith('js') ? 'text/javascript' : 'application/octet-stream'); r.end(f); } catch { r.statusCode = 404; r.end(); }
});
await new Promise(done => server.listen(0, '127.0.0.1', done));
const browser = await chromium.launch({ executablePath: shell, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
  page.on('pageerror', e => console.log('PAGE', e.message)); page.on('console', m => m.type() === 'error' && !/404/.test(m.text()) && console.log('PAGE', m.text().slice(0, 1500)));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  const all = await page.evaluate(list => list.map(a => SH.avatarMeta(a).id), [...AVATAR_POOL, ...AI_PERSONAS.map(p => p.avatar)]);
  const ids = names && names !== 'all' ? names.split(',') : all, made = {};
  if (ids.some(id => !all.includes(id))) throw new Error('unknown: ' + ids.filter(id => !all.includes(id)) + '; there are ' + all);
  const discs = await page.evaluate(() => Object.fromEntries(SH.avatarKeys.map(a => [SH.avatarMeta(a).id, SH.avatarMeta(a).disc])));
  await page.evaluate(studio, { SIZE, MOST });
  for (const id of ids) {
    const url = made[id] = await page.evaluate(([id, o]) => window.portrait(id, o), [id, { ...USUAL, ...OWN[id] }]);
    const bytes = Buffer.from(url.split(',')[1], 'base64');
    if (!sheet) { fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(path.join(DIR, id + '.webp'), bytes); console.log(id, bytes.length); }
  }
  if (sheet) {
    await page.setContent(`<body style="margin:0;padding:12px;width:1376px;background:#0b1530;display:flex;flex-wrap:wrap;gap:12px;align-items:end;box-sizing:border-box">${ids.map(id => [192, 48, 24].map(n => `<img src="${made[id]}" width="${n}" height="${n}" style="background:radial-gradient(circle at 50% 53.9%, ${discs[id]} ${n * 0.45}px, #0000 ${n * 0.453}px)">`).join('')).join('')}`);
    await page.screenshot({ path: sheet, type: 'jpeg', quality: 92, fullPage: true });
  }
} finally { await browser.close(); server.close(); }

// In the page.
async function studio({ SIZE, MOST }) {
  const T = await import('/vendor/three/three.module.min.js'), BIG = SIZE * 4;
  const R = new T.WebGLRenderer({ canvas: document.getElementById('c'), antialias: true, alpha: true, preserveDrawingBuffer: true });
  let seed = 7;
  Math.random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };       // the same picture each time
  R.setPixelRatio(1); R.setSize(BIG, BIG); R.setClearColor(0, 0);
  const canvas = n => Object.assign(document.createElement('canvas'), { width: n, height: n });

  /** Where the head is at rest, with ears, horn and crest, but not with a pony tail. */
  function headBox(c) {
    const inHead = {}, names = Object.keys(c.bones), box = new T.Box3(), v = new T.Vector3();
    names.forEach(n => { let b = n; while (b && b !== 'head' && !/^tail/.test(b)) b = c.from[b]; inHead[n] = b === 'head'; });
    const pos = c.mesh.geometry.attributes.position, skin = c.mesh.geometry.attributes.skin;
    for (let i = 0; i < pos.count; i++) {
      const [a, b, w] = [skin.getX(i), skin.getY(i), skin.getZ(i) / 255];
      if (inHead[names[w > 0.5 ? a : b]] && inHead[names[w > 0.5 ? b : a]] | Math.abs(w - 0.5) > 0.3) box.expandByPoint(v.fromBufferAttribute(pos, i));
    }
    return box;
  }

  window.portrait = async (id, o) => {
    seed = 7;
    const kind = await SH.character.load(T, id);
    if (kind.fallback) throw new Error('no file for ' + id);
    const meta = SH.avatarMeta(SH.avatarKeys.find(a => SH.avatarMeta(a).id === id)), c = kind.create({ rim: meta.rim }), scene = new T.Scene(), turn = new T.Group();
    for (let t = 0; t < 0.5; t += 1 / 60) c.animate({ dt: 1 / 60, gaze: { x: 0, y: 0 }, face: 'glad' });
    c.lids(o.lids, -0.86); c.look(-0.12 * Math.sign(o.turn), 0.02, 0.06);                        // the eyes come back towards the viewer
    if (c.bones.jaw) c.bones.jaw.rotation.x = o.open;
    if (c.bones.tail1 && c.from.tail1 !== 'head') c.bones.tail1.scale.setScalar(0.001);          // its tip peeps out behind a shoulder and looks like dirt
    c.update();
    c.material.uniforms.uSun.value.set(-0.42, 0.62, 0.66).normalize();
    turn.add(c.group); turn.rotation.set(o.tilt * Math.PI / 180, o.turn * Math.PI / 180, 0); scene.add(turn);
    const box = headBox(c), size = box.getSize(new T.Vector3()), mid = box.getCenter(new T.Vector3()).applyEuler(turn.rotation), a = Math.abs(o.turn) * Math.PI / 180;
    const wide = Math.max(size.y * 1.22, size.x * Math.cos(a) + size.z * Math.sin(a) * 0.8) / o.zoom, cam = new T.PerspectiveCamera(16, 1, 0.1, 60), far = wide / 2 / Math.tan(8 * Math.PI / 180);
    const x = mid.x, y = mid.y - size.y * 0.09 + o.up;
    cam.position.set(x, y + far * 0.05, mid.z + far); cam.lookAt(x, y, mid.z);
    R.render(scene, cam);
    // Smaller step by step (soft edges). At the bottom it is cut round, as the disc it stands in (inside() in avatars.js); from
    // there the cut runs straight on up to the sides, so that ears and wings reach out of the disc without a step.
    let from = R.domElement;
    for (let n = BIG / 2; n >= SIZE; n /= 2) { const to = canvas(n), g = to.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(from, 0, 0, n, n); from = to; }
    const g = from.getContext('2d'), k = SIZE / 128;
    g.globalCompositeOperation = 'destination-in'; g.scale(k, k); g.beginPath(); g.moveTo(0, 0); g.lineTo(128, 0); g.lineTo(128, 62.5); g.arc(64, 69, 58, 0.349, Math.PI - 0.349); g.lineTo(0, 62.5); g.fill();
    c.dispose();
    let url, q = 0.9;
    do { url = from.toDataURL('image/webp', q); q -= 0.05; } while (url.length * 0.75 > MOST && q > 0.4);
    return url;
  };
}
