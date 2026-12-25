// Small Hours Racing: engines, tyres and bumps, made with oscillators and noise. One engine per person
// playing; the computer's cars are heard only as a bump.
(function () {
  'use strict';
  let ctx = null, muted = false, out = null, noise = null, voices = [];

  function wake() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!ctx && Ctx) {
      ctx = new Ctx({ latencyHint: 'interactive' });
      out = ctx.createGain();
      out.gain.value = muted ? 0 : 1;
      const limit = ctx.createDynamicsCompressor();
      out.connect(limit).connect(ctx.destination);
      noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }

  function hiss(type, freq, q) {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noise; s.loop = true;
    f.type = type; f.frequency.value = freq; f.Q.value = q;
    g.gain.value = 0;
    return { s, f, g };
  }

  function start(count) {
    stop();
    if (!wake()) return;
    for (let i = 0; i < count; i++) {
      const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain(), g = ctx.createGain(), low = ctx.createBiquadFilter();
      if (pan.pan) pan.pan.value = count > 1 ? (i % 2 ? 0.5 : -0.5) : 0;
      low.type = 'lowpass'; low.Q.value = 1.2;
      g.gain.value = 0;
      const osc = [['sawtooth', 1], ['square', 0.5], ['sawtooth', 1.005]].map(([type, mul]) => { const o = ctx.createOscillator(); o.type = type; o.connect(low); o.start(); return { o, mul }; });
      low.connect(g).connect(pan).connect(out);
      const tyres = hiss('bandpass', 1150, 5), wind = hiss('lowpass', 600, 0.5);
      for (const h of [tyres, wind]) { h.s.connect(h.f).connect(h.g).connect(pan); h.s.start(); }
      voices.push({ osc, low, g, tyres, wind, pan, gear: 1, rev: 0.2 });
    }
  }

  /** Once a frame per person. Five gears, so the note climbs, drops and climbs again. */
  function engine(i, car) {
    const v = voices[i];
    if (!v || !ctx) return;
    const t = ctx.currentTime, TOP = [0, 13, 23, 34, 46, 64], share = voices.length > 1 ? 0.6 : 1;
    if (car.u > TOP[v.gear] * 0.98 && v.gear < 5) v.gear++;
    else if (v.gear > 1 && car.u < TOP[v.gear - 1] * 0.8) v.gear--;
    const from = v.gear > 1 ? TOP[v.gear - 1] * 0.55 : 0, rev = 0.2 + 0.8 * Math.max(0, Math.min(1, (Math.abs(car.u) - from) / (TOP[v.gear] - from)));
    v.rev += (Math.max(rev, car.u < 2 ? 0.2 + car.throttle * 0.6 : 0) - v.rev) * 0.25;
    const f = 42 + v.rev * 150;
    for (const { o, mul } of v.osc) o.frequency.setTargetAtTime(f * mul, t, 0.02);
    v.low.frequency.setTargetAtTime(260 + v.rev * 900 + car.throttle * 1500, t, 0.03);
    v.g.gain.setTargetAtTime((0.035 + car.throttle * 0.055 + (car.boost > 0 ? 0.03 : 0)) * share, t, 0.04);
    const slide = car.air ? 0 : Math.max(...car.wheels.map(w => (w.surface === 'grass' ? 0 : w.slide)));
    v.tyres.g.gain.setTargetAtTime(slide * slide * 0.2 * share, t, 0.05);
    v.tyres.f.frequency.setTargetAtTime(850 + car.speed() * 14, t, 0.05);
    v.wind.g.gain.setTargetAtTime(Math.min(0.11, car.speed() ** 2 * 0.00003 + (car.wheels.some(w => w.surface === 'grass') ? car.speed() * 0.004 : 0)) * share, t, 0.08);
  }

  function thud(power) {
    if (!wake()) return;
    const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain(), h = hiss('lowpass', 1400, 0.4);
    o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(38, t + 0.2);
    g.gain.setValueAtTime(0.1 + power * 0.4, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    h.g.gain.setValueAtTime(0.08 + power * 0.3, t); h.g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    o.connect(g).connect(out); h.s.connect(h.f).connect(h.g).connect(out);
    o.start(t); o.stop(t + 0.3); h.s.start(t); h.s.stop(t + 0.2);
  }

  function beep(f, dur) {
    if (!wake()) return;
    const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'square'; o.frequency.value = f;
    g.gain.setValueAtTime(0.09, t); g.gain.setValueAtTime(0.09, t + dur * 0.7); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(out); o.start(t); o.stop(t + dur + 0.02);
  }

  function boost(tier) {
    if (!wake()) return;
    const t = ctx.currentTime, h = hiss('bandpass', 500, 0.8), long = 0.4 + tier * 0.3;
    h.f.frequency.setValueAtTime(500, t); h.f.frequency.exponentialRampToValueAtTime(3200, t + 0.25);
    h.g.gain.setValueAtTime(0.32, t); h.g.gain.exponentialRampToValueAtTime(0.001, t + long);
    h.s.connect(h.f).connect(h.g).connect(out); h.s.start(t); h.s.stop(t + long);
  }

  function stop() {
    for (const v of voices) { for (const { o } of v.osc) o.stop(); v.tyres.s.stop(); v.wind.s.stop(); v.pan.disconnect(); }
    voices = [];
  }
  function setMuted(m) { muted = m; if (out) out.gain.value = m ? 0 : 1; }

  window.SH_RACE_AUDIO = { start, engine, thud, beep, boost, stop, setMuted, wake };
})();
