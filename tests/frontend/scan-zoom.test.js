import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../../public/js/scan-zoom.js', import.meta.url), 'utf8');

/** max: the camera's own zoom; null for a camera without one. */
function setup(max, { broken = false } = {}) {
  const video = { videoWidth: 1920, videoHeight: 1080, style: {} };
  let zoom = 1;
  const track = {
    getCapabilities: () => (max ? { zoom: { min: 1, max } } : {}),
    applyConstraints: async c => { if (broken) throw new Error('no'); zoom = c.advanced[0].zoom; },
    getSettings: () => ({ zoom }),
  };
  const context = { video };
  runInNewContext(source + '\nresult = createScanZoom(video);', context);
  context.result.use(track);
  return { video, scan: context.result, cameraZoom: () => zoom };
}

describe('scanner zoom', () => {
  it('uses the camera zoom when it reaches 3x', async () => {
    const t = setup(8);
    await t.scan.set(3);
    expect(t.cameraZoom()).toBe(3);
    expect(t.video.style.transform).toBe('');
    expect(t.scan.nextCrop()).toMatchObject({ w: 1920, h: 1080, full: true });
  });

  it('enlarges the middle when the camera has no zoom, or refuses it', async () => {
    for (const t of [setup(null), setup(8, { broken: true })]) {
      await t.scan.set(3);
      expect(t.video.style.transform).toBe('scale(3)');
      expect(t.scan.nextCrop()).toEqual({ x: 640, y: 360, w: 640, h: 360, full: false });
      // Now and then the whole picture, for a code that is too close.
      expect([t.scan.nextCrop(), t.scan.nextCrop()].map(c => c.full)).toEqual([false, true]);
    }
  });

  it('adds the missing part when the camera stops at 2x, and goes back to 1x', async () => {
    const t = setup(2);
    await t.scan.set(3);
    expect(t.cameraZoom()).toBe(2);
    expect(t.video.style.transform).toBe('scale(1.5)');
    await t.scan.set(1);
    expect(t.cameraZoom()).toBe(1);
    expect(t.video.style.transform).toBe('');
  });
});
