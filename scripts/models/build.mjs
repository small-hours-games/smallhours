// Turns the Sculta scripts in this folder into one small file for the TV: `npm run models`.
// Sculta (https://github.com/wrong-nebula/sculta, MIT) only runs here, pinned; nothing of it reaches the server,
// the TV or a phone. `npm run models -- --look <folder>` also saves a picture of each model.
//
// The file, zipped: "SHM2", a checksum of the rest, the length of the list, the list (JSON: { name: { at, corners, faces, scale } }), and per
// model 14 rows of one byte per corner (x y z low, x y z high, normal x y z, kind, colour r g b as the screen shows it, darkness), each byte
// as the step from the one before, and the faces (16 bits: low bytes, then high): how far below the next new corner. Rows of steps zip far better.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { crc32, gzipSync } from 'node:zlib';

const SCULTA = 'sculta-3d@0.6.0', HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, '../../games/arcade-racing/client/models/racing.bin');
export const KINDS = ['paint', 'glow', 'dark', 'body', 'black', 'chrome', 'tail', 'head', 'glass', 'white', 'wall', 'roof'];
const kindOf = name => (name.startsWith('glow') ? 1 : Math.max(0, KINDS.indexOf(name)));
const look = process.argv.includes('--look') ? path.resolve(process.argv[process.argv.indexOf('--look') + 1]) : null;

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); };

/** Triangles of a .glb: { v: 3 points, n: 3 normals, kind, color }.  */
function readGlb(file) {
  const b = readFileSync(file), jsonLength = b.readUInt32LE(12), doc = JSON.parse(b.subarray(20, 20 + jsonLength)), bin = b.subarray(28 + jsonLength), tris = [];
  const read = i => {
    const a = doc.accessors[i], view = doc.bufferViews[a.bufferView], n = { SCALAR: 1, VEC3: 3 }[a.type], size = { 5123: 2, 5125: 4, 5126: 4 }[a.componentType];
    const from = (view.byteOffset || 0) + (a.byteOffset || 0), get = { 5123: 'readUInt16LE', 5125: 'readUInt32LE', 5126: 'readFloatLE' }[a.componentType], step = view.byteStride || n * size;
    return Array.from({ length: a.count }, (_, k) => Array.from({ length: n }, (_, j) => bin[get](from + k * step + j * size)));
  };
  for (const node of doc.nodes) {
    if (node.mesh === undefined) continue;
    if (node.matrix || node.children) throw new Error(`${file}: ${node.name} is placed in a way this script does not know`);
    // Parts of the same shape share one mesh, moved, turned and stretched.
    const by = node.translation || [0, 0, 0], big = node.scale || [1, 1, 1], q = node.rotation || [0, 0, 0, 1], flip = big[0] * big[1] * big[2] < 0;
    const spin = v => { const t = cross(q, v).map(c => c * 2), u = cross(q, t); return v.map((c, k) => c + q[3] * t[k] + u[k]); };
    for (const p of doc.meshes[node.mesh].primitives) {
      const m = doc.materials[p.material], at = read(p.attributes.POSITION).map(v => spin(v.map((c, k) => c * big[k])).map((c, k) => c + by[k])), nor = read(p.attributes.NORMAL).map(v => spin(v.map((c, k) => c / big[k]))), index = read(p.indices).flat();
      const color = m.pbrMetallicRoughness.baseColorFactor.slice(0, 3).map(v => Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)));
      for (let i = 0; i < index.length; i += 3) tris.push({ v: (flip ? [0, 2, 1] : [0, 1, 2]).map(k => at[index[i + k]]), n: (flip ? [0, 2, 1] : [0, 1, 2]).map(k => unit(nor[index[i + k]])), kind: kindOf(m.name), of: m.name, color });
    }
  }
  return tris.filter(t => { const f = cross(sub(t.v[1], t.v[0]), sub(t.v[2], t.v[0])); t.f = unit(f); return Math.hypot(...f) > 1e-7; });
}

/** Rays over the half ball around a normal, the same on every run. */
const RAYS = Array.from({ length: 48 }, (_, i) => { const z = (i + 0.5) / 48, a = i * 2.399963, r = Math.sqrt(1 - z * z); return [Math.cos(a) * r, Math.sin(a) * r, z]; });
/** The share of rays that get away from a point; far: what is further away than this does not count. */
function open(flat, from, n, far) {
  const u = unit(cross(Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], n)), w = cross(n, u);
  let free = 0, all = 0;
  for (const r of RAYS) {
    const d = [0, 1, 2].map(k => u[k] * r[0] + w[k] * r[1] + n[k] * r[2]);
    all += r[2];
    let hit = false;
    for (let i = 0; i < flat.length && !hit; i += 9) {       // written out: this runs a hundred million times
      const ax = flat[i + 3], ay = flat[i + 4], az = flat[i + 5], bx = flat[i + 6], by = flat[i + 7], bz = flat[i + 8];
      const px = d[1] * bz - d[2] * by, py = d[2] * bx - d[0] * bz, pz = d[0] * by - d[1] * bx, det = ax * px + ay * py + az * pz;
      if (det < 1e-10 && det > -1e-10) continue;
      const sx = from[0] - flat[i], sy = from[1] - flat[i + 1], sz = from[2] - flat[i + 2], a = (sx * px + sy * py + sz * pz) / det;
      if (a < 0 || a > 1) continue;
      const qx = sy * az - sz * ay, qy = sz * ax - sx * az, qz = sx * ay - sy * ax, b = (d[0] * qx + d[1] * qy + d[2] * qz) / det;
      if (b < 0 || a + b > 1) continue;
      const at = (bx * qx + by * qy + bz * qz) / det;
      hit = at > 0 && at < far;
    }
    if (!hit) free += r[2];
  }
  return free / all;
}

function bake(name, tris) {
  const car = name.startsWith('car-'), size = Math.max(...tris.flatMap(t => t.v.flat().map(Math.abs))), eps = size * 2e-4;
  // Nobody sees a face that no ray gets away from: where parts overlap.
  const inner = t => [t.v[0].map((_, k) => (t.v[0][k] + t.v[1][k] + t.v[2][k]) / 3), ...t.v.map((v, i) => v.map((c, k) => c * 0.86 + (t.v[(i + 1) % 3][k] + t.v[(i + 2) % 3][k]) * 0.07))];
  const flat = Float64Array.from(tris.flatMap(t => [...t.v[0], ...sub(t.v[1], t.v[0]), ...sub(t.v[2], t.v[0])]));
  const lift = (p, n) => p.map((c, k) => c + n[k] * eps);
  let kept = tris.filter(t => inner(t).some(p => open(flat, lift(p, t.f), t.f, Infinity) > 0.004));
  // Nor the underside of what stands on the ground.
  const floor = Math.min(...tris.flatMap(t => t.v.map(v => v[1]))) + size * 0.01;
  kept = kept.filter(t => t.f[1] > -0.9 || t.v.some(v => v[1] > floor));
  // Nor how thick a flat window or its frame is: from the road only its front counts. There are hundreds of them.
  const THIN = { frame: 0.17, shutter: 0.17, pane: 0.25, glow_window: 0.35 }, side = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  if (/^(villa|chalet)-/.test(name)) kept = kept.filter(({ v: [a, b, c], of }) => Math.min(side(a, b), side(b, c), side(c, a)) > (THIN[of] || 0));
  if (car) kept = kept.filter(t => t.f[1] > -0.7 || t.v.some(v => v[1] > 0.6));      // nobody sees a car from below
  const shade = car ? 0.5 : 0.68;       // how dark the darkest corner is
  const reach = car ? 0.3 : size * 0.12, corners = [], faces = [], seen = new Map(), walls = new Map();
  // A cut leaves long thin triangles, and a shadow per corner would show as streaks on a flat wall. So a wall has one shade.
  const wall = t => [...t.f.map(c => Math.round(c * 50)), Math.round(dot(t.f, t.v[0]) / size * 500), ...t.color].join();
  for (const t of kept) {
    const area = Math.hypot(...cross(sub(t.v[1], t.v[0]), sub(t.v[2], t.v[0]))), key = wall(t), w = walls.get(key) || { sum: 0, area: 0 };
    t.open = inner(t).slice(1).map(p => (t.kind === 1 || name.endsWith('-far') ? 1 : shade + (1 - shade) * open(flat, lift(p, t.f), t.f, reach)));
    w.sum += (t.open[0] + t.open[1] + t.open[2]) / 3 * area; w.area += area;
    walls.set(key, w);
  }
  for (const t of kept) {
    const f = t.v.map((v, i) => {
      const w = walls.get(wall(t)), light = w.sum / w.area;
      const key = [...v.map(c => Math.round(c / size * 32767)), ...t.n[i].map(c => Math.round(c * (car ? 60 : 20))), t.kind, ...t.color, Math.round(light * (car ? 40 : 12))].join();
      if (!seen.has(key)) { seen.set(key, corners.length); corners.push({ v, n: t.n[i], kind: t.kind, color: t.color, light }); }
      return seen.get(key);
    });
    if (new Set(f).size === 3) faces.push(f);
  }
  return { size, corners, faces, from: tris.length };
}

/** A corner as whole numbers. */
const whole = (c, size) => [...c.v.map(v => Math.round(v / size * 32767)), ...c.n.map(v => Math.round(v * 127)), c.kind, ...c.color, Math.round(c.light * 255)];

/** One script to one model: { name, bytes, about, said }. */
function build(file) {
  const dir = mkdtempSync(path.join(tmpdir(), 'sculta-'));
  try {
    const name = file.slice(0, -7), glb = path.join(dir, name + '.glb'), source = path.join(dir, file);
    writeFileSync(source, readFileSync(path.join(HERE, file), 'utf8'));
    const args = ['-y', SCULTA, 'eval', '--strict', '--scene', '--out', glb, ...(look ? ['--render', path.join(look, name + '.png'), '--view', 'quad', '--size', '1000'] : []), source];
    const said = execFileSync('npx', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    if (!/^OK/m.test(said)) throw new Error(`${file}:\n${said}`);
    const m = bake(name, readGlb(glb)), N = m.corners.length, F = m.faces.length * 3, bytes = Buffer.alloc((N * 14 + F * 2 + 3) & ~3);
    m.corners.forEach((c, i) => {
      const at = whole(c, m.size), before = i ? whole(m.corners[i - 1], m.size) : at.map(() => 0);
      at.forEach((v, k) => {
        const step = v - before[k];
        if (k < 3) { bytes[k * N + i] = step & 255; bytes[(k + 3) * N + i] = step >> 8 & 255; } else bytes[(k + 3) * N + i] = step & 255;
      });
    });
    let next = 0;
    m.faces.flat().forEach((v, i) => { const d = next - v & 65535; bytes[N * 14 + i] = d & 255; bytes[N * 14 + F + i] = d >> 8; if (v >= next) next = v + 1; });
    return { name, bytes, about: { corners: m.corners.length, faces: m.faces.length, scale: Number(m.size.toFixed(5)) }, said: `${name.padEnd(16)} ${m.faces.length} triangles (${m.from} before hidden ones went), ${m.corners.length} corners, ${(bytes.length / 1024).toFixed(1)} kB` };
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

if (!isMainThread) {
  parentPort.on('message', file => parentPort.postMessage(build(file)));
} else {
  // Several at a time, the slowest (the cars) first; the file has them by name, so it is the same on every run.
  if (look) mkdirSync(look, { recursive: true });
  const files = readdirSync(HERE).filter(f => /^[a-z].*\.sculta$/.test(f)).sort((a, b) => b.startsWith('car-') - a.startsWith('car-')), done = [];
  await Promise.all(Array.from({ length: Math.min(6, Math.max(1, availableParallelism() >> 1)) }, () => new Promise((ok, no) => {
    const w = new Worker(fileURLToPath(import.meta.url), { argv: process.argv.slice(2) }), next = () => { const f = files.shift(); if (f) w.postMessage(f); else { w.terminate(); ok(); } };
    w.on('message', r => { done.push(r); next(); }); w.on('error', no);
    next();
  })));
  const list = {}, chunks = [];
  let at = 0;
  for (const r of done.sort((a, b) => (a.name < b.name ? -1 : 1))) { list[r.name] = { at, ...r.about }; at += r.bytes.length; chunks.push(Buffer.from(r.bytes)); console.log(r.said); }
  pack(list, chunks);
}

function pack(list, chunks) {
  let head = JSON.stringify(list);
  head += ' '.repeat((4 - Buffer.byteLength(head) % 4) % 4);
  const size = Buffer.alloc(4); size.writeUInt32LE(head.length);
  const body = Buffer.concat([size, Buffer.from(head), ...chunks]), top = Buffer.alloc(8);
  top.write('SHM2'); top.writeUInt32LE(crc32(body), 4);
  mkdirSync(path.dirname(OUT), { recursive: true });
  const packed = gzipSync(Buffer.concat([top, body]), { level: 9 });
  writeFileSync(OUT, packed);
  console.log(`${path.relative(process.cwd(), OUT)}: ${(packed.length / 1024).toFixed(1)} kB (${((body.length + 8) / 1024).toFixed(1)} kB unpacked)`);
}
