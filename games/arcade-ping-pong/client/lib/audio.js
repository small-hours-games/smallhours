// Small Hours Ping Pong: the sound of celluloid on rubber and on wood. The phone plays its own
// racket's hits, the TV the table and the rival, so the sound comes from where the ball is.
(function () {
  'use strict';
  let ctx = null, muted = false, noise = null, hall = null;

  function wake() {
    if (muted) return null;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!ctx && Ctx) ctx = new Ctx({ latencyHint: 'interactive' });
    if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }

  function knock(f1, f2, dur, gain, click) {
    const c = wake();
    if (!c) return;
    const t = c.currentTime, o = c.createOscillator(), g = c.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(f1, t);
    o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(c.destination);
    o.start(t);
    o.stop(t + dur + 0.02);
    if (!click) return;
    if (!noise) {
      noise = c.createBuffer(1, c.sampleRate * 0.02, c.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3;
    }
    const n = c.createBufferSource(), ng = c.createGain();
    n.buffer = noise;
    ng.gain.value = gain * click;
    n.connect(ng).connect(c.destination);
    n.start(t);
  }

  function chord(notes, dur, gain, gap) {
    const c = wake();
    if (!c) return;
    notes.forEach((f, i) => {
      const t = c.currentTime + i * gap, o = c.createOscillator(), g = c.createGain();
      o.type = 'triangle';
      o.frequency.value = f;
      g.gain.setValueAtTime(gain, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(g).connect(c.destination);
      o.start(t);
      o.stop(t + dur + 0.02);
    });
  }

  window.SH_PONG_AUDIO = {
    wake,
    setMuted(m) { muted = !!m; },
    /** Ball on a racket. power 0..1 */
    tock(power, kind) {
      if (kind === 'edge') knock(1500, 700, 0.05, 0.35, 1.2);
      else knock(820 + power * 260, 430, 0.07, 0.5 + power * 0.4, 0.9);
    },
    table() { knock(1250, 900, 0.045, 0.22, 0.4); },
    toss() { knock(300, 520, 0.12, 0.08, 0); },
    net() { knock(190, 90, 0.12, 0.2, 0.5); },
    floor() { knock(900, 700, 0.04, 0.12, 0.2); },
    count(go) { chord(go ? [659, 988] : [440], 0.2, 0.12, 0); },
    /** Won or lost a point */
    point(won) { chord(won ? [523, 659, 784] : [330, 262], 0.22, 0.13, 0.07); },
    win() { chord([523, 659, 784, 1047, 1319], 0.4, 0.15, 0.1); },
    /** The hall: a wash of noise that swells and falls. v 0..1 */
    crowd(v) {
      const c = wake();
      if (!c) return;
      if (!hall) {
        hall = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
        const d = hall.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (0.75 + 0.25 * Math.sin(i / c.sampleRate * 23));
      }
      const src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime, long = 0.8 + v;
      src.buffer = hall;
      f.type = 'bandpass';
      f.frequency.value = 900 + v * 500;
      f.Q.value = 0.6;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.03 + v * 0.13, t + 0.18);
      g.gain.exponentialRampToValueAtTime(0.0001, t + long);
      src.connect(f).connect(g).connect(c.destination);
      src.start(t);
      src.stop(t + long + 0.05);
    },
  };
})();
