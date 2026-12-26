// The recogniser: a small CNN run in plain JS, no library. The weights come from
// scripts/doodle-train.py (model-weights.js); the layers here must match its Net:
// three 3×3 convolutions (padding 1), each with ReLU and a 2×2 max pool, then two
// dense layers. One drawing takes a few milliseconds.
import { LABELS, LAYERS } from './model-weights.js';
import { rasterize, SIZE } from './raster.js';

let net = null;

function load() {
  net = {};
  for (const layer of LAYERS) {
    const bytes = Buffer.from(layer.w, 'base64');
    const q = new Int8Array(bytes.buffer, bytes.byteOffset, bytes.length);
    const w = new Float32Array(q.length);
    for (let i = 0; i < q.length; i++) w[i] = q[i] * layer.scale;
    net[layer.name] = { w, b: Float32Array.from(layer.b), shape: layer.shape };
  }
}

// 3×3 convolution with padding 1, then ReLU. `input` is [channels][size][size], flat.
function conv(input, size, { w, b, shape }) {
  const [outC, inC] = shape;
  const out = new Float32Array(outC * size * size);
  for (let o = 0; o < outC; o++) {
    const plane = o * size * size;
    for (let c = 0; c < inC; c++) {
      const src = c * size * size;
      const k = (o * inC + c) * 9;
      for (let ky = 0; ky < 3; ky++) {
        for (let kx = 0; kx < 3; kx++) {
          const weight = w[k + ky * 3 + kx];
          if (weight === 0) continue;
          const y0 = Math.max(0, 1 - ky), y1 = Math.min(size, size + 1 - ky);
          const x0 = Math.max(0, 1 - kx), x1 = Math.min(size, size + 1 - kx);
          for (let y = y0; y < y1; y++) {
            const from = src + (y + ky - 1) * size + kx - 1;
            const to = plane + y * size;
            for (let x = x0; x < x1; x++) out[to + x] += weight * input[from + x];
          }
        }
      }
    }
    for (let i = plane; i < plane + size * size; i++) {
      const v = out[i] + b[o];
      out[i] = v > 0 ? v : 0;
    }
  }
  return out;
}

function pool(input, channels, size) {
  const half = size >> 1;
  const out = new Float32Array(channels * half * half);
  for (let c = 0; c < channels; c++) {
    for (let y = 0; y < half; y++) {
      for (let x = 0; x < half; x++) {
        const i = c * size * size + y * 2 * size + x * 2;
        out[c * half * half + y * half + x] = Math.max(input[i], input[i + 1], input[i + size], input[i + size + 1]);
      }
    }
  }
  return out;
}

function dense(input, { w, b, shape }, relu) {
  const [outN, inN] = shape;
  const out = new Float32Array(outN);
  for (let o = 0; o < outN; o++) {
    let sum = b[o];
    const row = o * inN;
    for (let i = 0; i < inN; i++) sum += w[row + i] * input[i];
    out[o] = relu && sum < 0 ? 0 : sum;
  }
  return out;
}

/** The chance of each word for a 28×28 picture (values 0–1). */
export function classify(pixels) {
  if (!net) load();
  let x = pool(conv(pixels, 28, net.c1), 16, 28);
  x = pool(conv(x, 14, net.c2), 32, 14);
  x = pool(conv(x, 7, net.c3), 64, 7);
  const logits = dense(dense(x, net.d1, true), net.d2, false);
  let max = -Infinity;
  for (const v of logits) if (v > max) max = v;
  let sum = 0;
  for (let i = 0; i < logits.length; i++) { logits[i] = Math.exp(logits[i] - max); sum += logits[i]; }
  for (let i = 0; i < logits.length; i++) logits[i] /= sum;
  return logits;
}

const scratch = new Float32Array(SIZE * SIZE);

/** What the AI thinks a drawing is: its best guesses, most likely first. */
export function guess(strokes, count = 3) {
  const p = classify(rasterize(strokes, scratch));
  return Array.from(p, (chance, i) => ({ word: LABELS[i], chance }))
    .sort((a, b) => b.chance - a.chance)
    .slice(0, count);
}

export { LABELS };
