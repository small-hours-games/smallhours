// Small Hours Racing: models made with Sculta (scripts/models/, `npm run models`). One small file, fetched before the
// race is built. Without it, or when it is damaged or late, get() gives null and everything is drawn as before.
(function () {
  'use strict';
  const FILE = window.SH?.gameFile?.('arcade-racing', 'models/racing.bin') || '/games/arcade-racing/models/racing.bin', WAIT_MS = 5000;
  // ?models=old on the TV page shows the race without them, to compare.
  const off = /[?&]models=old\b/.test(window.location?.search || '');
  // What a corner is made of; the same list as in scripts/models/build.mjs.
  const KINDS = ['paint', 'glow', 'dark', 'body', 'black', 'chrome', 'tail', 'head', 'glass', 'white', 'wall', 'roof'];
  let models = null, loading = null;

  function crc32(bytes, from) {
    let c = -1;
    for (let i = from; i < bytes.length; i++) { c ^= bytes[i]; for (let k = 0; k < 8; k++) c = c & 1 ? c >>> 1 ^ 0xEDB88320 : c >>> 1; }
    return ~c >>> 0;
  }

  /** { name: { corners: [{ p, n, kind, glow, color, light }], faces: [corner, corner, corner, ...] } }. kind: see KINDS in scripts/models/build.mjs. */
  function read(buffer) {
    const bytes = new Uint8Array(buffer), v = new DataView(buffer);
    if (String.fromCharCode(...bytes.subarray(0, 4)) !== 'SHM2' || v.getUint32(4, true) !== crc32(bytes, 8)) throw new Error('damaged models');
    const size = v.getUint32(8, true), list = JSON.parse(new TextDecoder().decode(bytes.subarray(12, 12 + size))), out = {};
    for (const [name, m] of Object.entries(list)) {
      const from = 12 + size + m.at, corners = [], faces = [], N = m.corners, F = m.faces * 3, now = new Int16Array(3), rest = new Uint8Array(8);
      for (let i = 0; i < m.corners; i++) {
        // Every number is a step from the corner before (they wrap around).
        for (let k = 0; k < 3; k++) now[k] += bytes[from + k * N + i] | bytes[from + (k + 3) * N + i] << 8;
        for (let k = 0; k < 8; k++) rest[k] += bytes[from + (k + 6) * N + i];
        const n = [0, 1, 2].map(k => (rest[k] << 24 >> 24) / 127), l = Math.hypot(...n) || 1;
        corners.push({ p: [0, 1, 2].map(k => now[k] / 32767 * m.scale), n: n.map(k => k / l), kind: rest[3], glow: rest[3] === 1, color: [4, 5, 6].map(k => rest[k] / 255), light: rest[7] / 255 });
      }
      for (let i = 0, next = 0, o = from + N * 14; i < F; i++) { const f = next - (bytes[o + i] | bytes[o + F + i] << 8) & 65535; faces.push(f); if (f >= next) next = f + 1; }
      out[name] = { corners, faces };
    }
    return out;
  }

  const unzip = stream => new Response(stream.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();

  function load() {
    if (off || models) return Promise.resolve();
    loading ||= fetch(FILE, { cache: 'no-cache' }).then(r => { if (!r.ok) throw new Error('no models: ' + r.status); return unzip(r.body); }).then(b => { models = read(b); })
      .catch(err => { console.warn('[racing]', err.message); loading = null; });
    return Promise.race([loading, new Promise(done => setTimeout(done, WAIT_MS))]);
  }

  window.SH_RACE_MODELS = { KINDS, load, read, get: name => models?.[name] || null, use: list => { models = list; } };
})();
