// Turns a drawing into the 28×28 picture the recogniser looks at. Training
// (scripts/doodle-prep.mjs) and play both use this file, so the model is shown the
// same pixels in a game as it learned from.
//
// A drawing is a list of strokes; a stroke is a flat list [x0, y0, x1, y1, …].

export const SIZE = 28;
const BOX = 24;     // the drawing is fitted into the middle 24×24
const REACH = 1.3;  // how far from a line a pixel still gets ink

export function rasterize(strokes, out = new Float32Array(SIZE * SIZE)) {
  out.fill(0);
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const s of strokes) {
    for (let i = 0; i + 1 < s.length; i += 2) {
      if (s[i] < minX) minX = s[i];
      if (s[i] > maxX) maxX = s[i];
      if (s[i + 1] < minY) minY = s[i + 1];
      if (s[i + 1] > maxY) maxY = s[i + 1];
    }
  }
  if (minX === Infinity) return out;
  const span = Math.max(maxX - minX, maxY - minY, 1);
  const scale = (BOX - 1) / span;
  const offX = (SIZE - 1 - (maxX - minX) * scale) / 2 - minX * scale;
  const offY = (SIZE - 1 - (maxY - minY) * scale) / 2 - minY * scale;
  for (const s of strokes) {
    if (s.length < 2) continue;
    let ax = s[0] * scale + offX, ay = s[1] * scale + offY;
    if (s.length < 4) { ink(out, ax, ay, ax, ay); continue; }
    for (let i = 2; i + 1 < s.length; i += 2) {
      const bx = s[i] * scale + offX, by = s[i + 1] * scale + offY;
      ink(out, ax, ay, bx, by);
      ax = bx; ay = by;
    }
  }
  return out;
}

function ink(out, ax, ay, bx, by) {
  const x0 = Math.max(0, Math.floor(Math.min(ax, bx) - REACH));
  const x1 = Math.min(SIZE - 1, Math.ceil(Math.max(ax, bx) + REACH));
  const y0 = Math.max(0, Math.floor(Math.min(ay, by) - REACH));
  const y1 = Math.min(SIZE - 1, Math.ceil(Math.max(ay, by) + REACH));
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      let t = len2 ? ((x - ax) * dx + (y - ay) * dy) / len2 : 0;
      if (t < 0) t = 0; else if (t > 1) t = 1;
      const px = ax + t * dx - x, py = ay + t * dy - y;
      const v = REACH - Math.sqrt(px * px + py * py);
      if (v <= 0) continue;
      const i = y * SIZE + x;
      const w = v > 1 ? 1 : v;
      if (w > out[i]) out[i] = w;
    }
  }
}
