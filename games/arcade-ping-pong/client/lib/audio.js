// Small Hours Ping Pong: the sound of celluloid on rubber and on wood. The phone plays its own
// racket's hits, the TV the table and the rival, so the sound comes from where the ball is.
(function () {
  'use strict';
  let ctx = null, muted = false, noise = null;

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
  };
})();
