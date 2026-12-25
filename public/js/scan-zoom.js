// Zoom for the QR scanner on the front page. The camera's own zoom does as much as it can;
// the rest is done by enlarging the middle of the picture, so every phone gets the full zoom.
function createScanZoom(video) {
  let track = null;
  let digital = 1;
  let turn = 0;
  let frame = 0;

  /** What the camera itself can do of this zoom. 1 when it has no zoom. */
  async function cameraZoom(zoom) {
    try {
      const range = track.getCapabilities().zoom;
      if (!range || !(range.max > 1)) return 1;
      const value = Math.min(range.max, Math.max(range.min || 1, zoom));
      await track.applyConstraints({ advanced: [{ zoom: value }] });
      return track.getSettings().zoom || 1;
    } catch {
      return 1;
    }
  }

  return {
    use(newTrack) { track = newTrack; },

    async set(zoom) {
      const mine = ++turn;
      const camera = await cameraZoom(zoom);
      if (mine !== turn) return;   // a later tap won
      digital = Math.max(1, zoom / camera);
      if (digital < 1.05) digital = 1;
      video.style.transform = digital === 1 ? '' : `scale(${digital})`;
    },

    /**
     * The part of the picture to read now: the enlarged middle, and every third time the whole
     * picture, so a code that is too close for the zoom is still found.
     */
    nextCrop() {
      const W = video.videoWidth, H = video.videoHeight;
      frame += 1;
      if (digital === 1 || frame % 3 === 0) return { x: 0, y: 0, w: W, h: H, full: true };
      const w = Math.round(W / digital), h = Math.round(H / digital);
      return { x: Math.round((W - w) / 2), y: Math.round((H - h) / 2), w, h, full: false };
    },
  };
}
