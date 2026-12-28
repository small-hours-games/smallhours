// Copies the shared files the website needs out of public/: node web/pack.mjs <folder>. Used by web/Dockerfile.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SHARED } from './shared.js';

const from = path.join(path.dirname(fileURLToPath(import.meta.url)), '../public');
const to = path.resolve(process.argv[2]);
for (const file of SHARED) {
  fs.mkdirSync(path.dirname(path.join(to, file)), { recursive: true });
  fs.copyFileSync(path.join(from, file), path.join(to, file));
}
console.log(`${SHARED.length} shared files`);
