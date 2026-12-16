// Freeze motion meter: turns phone acceleration (m/s², gravity removed) into
//   energy()  0..1 dance energy, a smoothed RMS (about 6 m/s² of shaking = 1)
//   moved()   true once a freeze is broken: RMS over the last 250 ms above the
//             threshold, with at least 3 samples above it (one jolt is not a move),
//             for 2 checks in a row, after a grace time to react
// The same ideas as the Radar Lab DSP (EMA + windowed RMS + hysteresis), on the one
// signal that reliably sees a person move: the phone in their hand.
// Thresholds are first guesses; tune them from real phones (Sensor Lab traces).

var FreezeMotion = (function () {
  'use strict';

  const DEFAULTS = {
    windowMs: 250,
    moveThreshold: 1.2, // m/s² RMS; a phone held still in a hand sits well under 0.3
    sustain: 2,         // consecutive checks above the threshold
    minHot: 3,          // samples above the threshold in the window: one jolt is not a move
    graceMs: 700,       // reaction time after FREEZE! appears
    fullDance: 6,       // m/s² RMS that counts as full energy
    emaMs: 600,
  };

  function createMeter(opts) {
    const o = Object.assign({}, DEFAULTS, opts);
    const samples = []; // [t, magSq, hot]
    let sumSq = 0;
    let hot = 0;
    const thrSq = o.moveThreshold * o.moveThreshold;
    let ema = 0;
    let lastT = null;
    let freezeAt = null;
    let over = 0;
    let broken = false;

    function trim(t) {
      while (samples.length && t - samples[0][0] > o.windowMs) {
        const old = samples.shift();
        sumSq -= old[1];
        hot -= old[2];
      }
    }

    return {
      push(x, y, z, t) {
        const m = (x || 0) ** 2 + (y || 0) ** 2 + (z || 0) ** 2;
        const h = m > thrSq ? 1 : 0;
        samples.push([t, m, h]);
        sumSq += m;
        hot += h;
        trim(t);
        const rms = Math.sqrt(Math.max(0, sumSq) / samples.length);
        const dt = lastT === null ? 0 : Math.max(0, t - lastT);
        lastT = t;
        const a = 1 - Math.exp(-dt / o.emaMs);
        ema += a * (rms - ema);
      },
      rms(t) {
        if (t !== undefined) trim(t);
        return samples.length ? Math.sqrt(Math.max(0, sumSq) / samples.length) : 0;
      },
      energy() { return Math.max(0, Math.min(1, ema / o.fullDance)); },
      startFreeze(t) { freezeAt = t; over = 0; broken = false; },
      stopFreeze() { freezeAt = null; over = 0; },
      // Call about every 100 ms during a freeze; true exactly once when it breaks.
      moved(t) {
        if (freezeAt === null || broken || t - freezeAt < o.graceMs) return false;
        over = this.rms(t) > o.moveThreshold && hot >= o.minHot ? over + 1 : 0;
        if (over >= o.sustain) { broken = true; return true; }
        return false;
      },
      // A touch on the pad during a freeze counts as moving (players without sensors).
      touched(t) {
        if (freezeAt === null || broken || t - freezeAt < o.graceMs) return false;
        broken = true;
        return true;
      },
      get options() { return o; },
    };
  }

  return { DEFAULTS, createMeter };
})();
