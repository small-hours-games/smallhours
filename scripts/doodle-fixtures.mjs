// Step 3 of training Doodle Dash's recogniser: test drawings for the game's tests,
// taken from the held-out start of each category (see doodle-prep.mjs).
//
//   node scripts/doodle-fixtures.mjs <data-dir>
//
// Writes games/party-doodle-dash/test-drawings.json:
//   picked: { word: [two drawings the model is sure about] }  for the rule tests
//   sample: [[word index, drawing], …]  five per word, not chosen, for the accuracy test
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { WORDS } from '../games/party-doodle-dash/words.js';
import { guess } from '../games/party-doodle-dash/model.js';
import { encode } from '../games/party-doodle-dash/rules.js';

const dir = process.argv[2];
if (!dir) { console.error('usage: node scripts/doodle-fixtures.mjs <data-dir>'); process.exit(1); }
const picked = {};
const sample = [];
for (let label = 0; label < WORDS.length; label++) {
  const word = WORDS[label];
  const lines = (await readFile(path.join(dir, 'raw', `${word}.ndjson`), 'utf8')).split('\n').slice(0, 700);
  picked[word] = [];
  let seen = 0;
  for (const line of lines) {
    let d;
    try { d = JSON.parse(line); } catch { continue; }
    if (!d.recognized || !d.drawing?.length) continue;
    if (++seen > 500) break; // the held-out part
    const strokes = d.drawing.map(([xs, ys]) => xs.flatMap((x, i) => [x, ys[i]]));
    if (seen > 100 && seen <= 105) sample.push([label, encode(strokes)]);
    if (picked[word].length < 2) {
      const [top] = guess(strokes, 1);
      if (top.word === word && top.chance > 0.9) picked[word].push(encode(strokes));
    }
  }
  if (picked[word].length < 2) console.warn(`only ${picked[word].length} sure drawings of ${word}`);
}
const file = new URL('../games/party-doodle-dash/test-drawings.json', import.meta.url);
await writeFile(file, JSON.stringify({ picked, sample }));
console.log(`wrote ${sample.length} sample drawings and ${Object.values(picked).flat().length} picked ones`);
