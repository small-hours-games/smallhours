// Sculpts the characters: scripts/characters/<id>.mjs -> public/characters/<id>.bin
//   node scripts/characters/build.mjs fox penguin     these; without names: all of them
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Sculpt } from './lib.mjs';
import { build } from './mesh.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url)), OUT = path.join(HERE, '../../public/characters');
const TOOLS = ['build', 'lib', 'mesh', 'look', 'strip', 'portraits'];
export const species = () => fs.readdirSync(HERE).filter(f => f.endsWith('.mjs')).map(f => f.slice(0, -4)).filter(n => !TOOLS.includes(n)).sort();

export async function make(id, opts) {
  const { default: sculpt } = await import(pathToFileURL(path.join(HERE, id + '.mjs')).href), c = new Sculpt(id);
  sculpt(c);
  return build(c, opts);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  fs.mkdirSync(OUT, { recursive: true });
  for (const id of process.argv.slice(2).length ? process.argv.slice(2) : species()) {
    const { file } = await make(id, { log: console.log });
    fs.writeFileSync(path.join(OUT, id + '.bin'), file);
  }
}
