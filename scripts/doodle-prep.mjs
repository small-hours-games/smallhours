// Step 1 of training Doodle Dash's recogniser: download drawings from the
// Quick, Draw! dataset (CC BY 4.0) and rasterise them with the game's own
// rasteriser. Step 2 is scripts/doodle-train.py.
//
//   node scripts/doodle-prep.mjs <data-dir> [drawings-per-word=8000]
//
// Writes <data-dir>/raw/<word>.ndjson (the start of each category's file),
// <data-dir>/train.u8 + train.labels and <data-dir>/test.u8 + test.labels
// (28×28 bytes per drawing, one label byte each), and labels.json.
import { mkdir, writeFile, readFile, stat } from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import path from 'node:path';
import { WORDS } from '../games/party-doodle-dash/words.js';
import { rasterize, SIZE } from '../games/party-doodle-dash/raster.js';

const dir = process.argv[2];
const perWord = Number(process.argv[3]) || 8000;
const TEST_PER_WORD = 500;
if (!dir) { console.error('usage: node scripts/doodle-prep.mjs <data-dir> [per-word]'); process.exit(1); }
const BASE = 'https://storage.googleapis.com/quickdraw_dataset/full/simplified/';
const BYTES = perWord * 900; // a simplified drawing is about 500 bytes; the rest are spare

let seed = 12345;
function rand() { // the same samples every run
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
}

async function download(word) {
  const file = path.join(dir, 'raw', `${word}.ndjson`);
  // A smaller file may come from a run with fewer drawings per word: fetch it again.
  try { if ((await stat(file)).size >= BYTES) return file; } catch { /* not there yet */ }
  const res = await fetch(BASE + encodeURIComponent(word) + '.ndjson', { headers: { Range: `bytes=0-${BYTES}` } });
  if (!res.ok) throw new Error(`${word}: HTTP ${res.status}`);
  await writeFile(file, Buffer.from(await res.arrayBuffer()));
  return file;
}

// The dataset's stroke [[x…], [y…]] as the game's [x0, y0, x1, y1, …].
function toStrokes(drawing) {
  return drawing.map(([xs, ys]) => {
    const s = [];
    for (let i = 0; i < xs.length; i++) s.push(xs[i], ys[i]);
    return s;
  });
}

// The drawing as it looked part of the way through, as the game sees it live.
function prefix(strokes, fraction) {
  const total = strokes.reduce((n, s) => n + s.length / 2, 0);
  let left = Math.max(2, Math.round(total * fraction));
  const out = [];
  for (const s of strokes) {
    if (left <= 0) break;
    const take = Math.min(left, s.length / 2);
    out.push(s.slice(0, take * 2));
    left -= take;
  }
  return out;
}

await mkdir(path.join(dir, 'raw'), { recursive: true });
const queue = WORDS.map((w, i) => [w, i]);
const files = new Array(WORDS.length);
await Promise.all(Array.from({ length: 6 }, async () => {
  for (let job = queue.shift(); job; job = queue.shift()) {
    files[job[1]] = await download(job[0]);
    process.stdout.write('.');
  }
}));
console.log('\ndownloaded');

const out = {
  train: [createWriteStream(path.join(dir, 'train.u8')), createWriteStream(path.join(dir, 'train.labels'))],
  test: [createWriteStream(path.join(dir, 'test.u8')), createWriteStream(path.join(dir, 'test.labels'))],
  partial: [createWriteStream(path.join(dir, 'partial.u8')), createWriteStream(path.join(dir, 'partial.labels'))],
};
const px = new Float32Array(SIZE * SIZE);
function emit(set, strokes, label) {
  rasterize(strokes, px);
  const bytes = Buffer.alloc(SIZE * SIZE);
  for (let i = 0; i < px.length; i++) bytes[i] = Math.round(px[i] * 255);
  out[set][0].write(bytes);
  out[set][1].write(Buffer.from([label]));
}

const counts = [];
for (let label = 0; label < WORDS.length; label++) {
  const lines = (await readFile(files[label], 'utf8')).split('\n');
  lines.pop(); // the download stops mid-line
  let n = 0;
  for (const line of lines) {
    if (n >= perWord) break;
    let d;
    try { d = JSON.parse(line); } catch { continue; }
    if (!d.recognized || !d.drawing?.length) continue;
    const strokes = toStrokes(d.drawing);
    if (n < TEST_PER_WORD) {
      // Held out: the finished drawing, and the same drawing half done.
      emit('test', strokes, label);
      emit('partial', prefix(strokes, 0.5), label);
    } else {
      // Half the training drawings are unfinished, because the game guesses while you draw.
      emit('train', rand() < 0.5 ? strokes : prefix(strokes, 0.3 + 0.7 * rand()), label);
    }
    n++;
  }
  counts.push(n);
}
await Promise.all(Object.values(out).flat().map(s => new Promise(r => s.end(r))));
await writeFile(path.join(dir, 'labels.json'), JSON.stringify(WORDS));
console.log(`drawings per word: min ${Math.min(...counts)}, max ${Math.max(...counts)}`);
