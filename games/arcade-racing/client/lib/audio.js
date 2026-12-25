// Small Hours Racing: engines, tyres, wind and bumps. The engines are recordings (engine.js); until they are
// loaded, or without them, an engine made of oscillators plays. The computer's cars are heard when near.
(function () {
  'use strict';
  let ctx = null, muted = false, out = null, noise = null, voices = [], others = [], clips = null, loading = null, heardAt = 0;
  const CLIPS = '/games/arcade-racing/sounds/';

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

  /** The recorded engines: [{ spec, buffer }]. An empty list when there are none. */
  function load() {
    if (loading || !wake()) return loading;
    loading = fetch(CLIPS + 'engines.json').then(r => (r.ok ? r.json() : [])).then(list => Promise.all(list.map(async spec => {
      const r = await fetch(CLIPS + spec.file);
      return { spec, buffer: await ctx.decodeAudioData(await r.arrayBuffer()) };
    }))).catch(() => []).then(list => { clips = list; return list; });
    return loading;
  }

  /** The made-up engine makes way for the recorded one. */
  function record(v) {
    if (v.engine || !clips || !clips.length) return;
    v.engine = window.SH_RACE_ENGINE.createEngine(ctx, clips[v.car % clips.length].buffer, clips[v.car % clips.length].spec, v.pan);
    for (const { o } of v.osc) o.stop();
    v.osc = [];
    v.g.disconnect();
  }

  /** cars: the index of each player's car; bots: those of the computer's. Every car has its own engine. */
  function start(cars, bots, engines) {
    stop();
    if (!wake()) return;
    load();
    const count = cars.length;
    others = (bots || []).map(car => ({ car, clip: engines?.[car] ?? car, box: window.SH_RACE_ENGINE.createGearbox(), engine: null }));
    for (let i = 0; i < count; i++) {
      const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain(), g = ctx.createGain(), low = ctx.createBiquadFilter();
      if (pan.pan) pan.pan.value = count > 1 ? (i % 2 ? 0.5 : -0.5) : 0;
      low.type = 'lowpass'; low.Q.value = 1.2;
      g.gain.value = 0;
      const osc = [['sawtooth', 1], ['square', 0.5], ['sawtooth', 1.005]].map(([type, mul]) => { const o = ctx.createOscillator(); o.type = type; o.connect(low); o.start(); return { o, mul }; });
      low.connect(g).connect(pan).connect(out);
      const tyres = hiss('bandpass', 1150, 5), wind = hiss('lowpass', 600, 0.5);
      for (const h of [tyres, wind]) { h.s.connect(h.f).connect(h.g).connect(pan); h.s.start(); }
      voices.push({ car: engines?.[cars[i]] ?? cars[i], osc, low, g, tyres, wind, pan, engine: null, box: window.SH_RACE_ENGINE.createGearbox() });
    }
  }

  /** Once a frame per person. */
  function engine(i, car, dt) {
    const v = voices[i];
    if (!v || !ctx) return;
    const t = ctx.currentTime, share = [1, 1, 0.68, 0.56, 0.48][voices.length] || 0.48, rev = v.box.update(car, dt);
    record(v);
    if (v.engine) v.engine.set(rev, car.throttle, 0.8 * share);
    else {
      for (const { o, mul } of v.osc) o.frequency.setTargetAtTime((62 + rev * 130) * mul, t, 0.02);
      v.low.frequency.setTargetAtTime(400 + rev * 760 + car.throttle * 1500, t, 0.03);
      v.g.gain.setTargetAtTime((0.035 + car.throttle * 0.055 + (car.boost > 0 ? 0.03 : 0)) * share, t, 0.04);
    }
    const slide = car.air ? 0 : Math.max(...car.wheels.map(w => (w.surface === 'grass' ? 0 : w.slide)));
    v.tyres.g.gain.setTargetAtTime(slide * slide * 0.2 * share, t, 0.05);
    v.tyres.f.frequency.setTargetAtTime(850 + car.speed() * 14, t, 0.05);
    v.wind.g.gain.setTargetAtTime(Math.min(0.11, car.speed() ** 2 * 0.00003 + (car.wheels.some(w => w.surface === 'grass') ? car.speed() * 0.004 : 0)) * share, t, 0.08);
  }

  /** The computer's cars: the closer to somebody's car, the louder. Ten times a second is enough. */
  function near(cars, people) {
    if (!ctx || !clips || !clips.length || ctx.currentTime < heardAt) return;
    const dt = Math.min(0.3, ctx.currentTime - heardAt + 0.1);
    heardAt = ctx.currentTime + 0.1;
    for (const o of others) {
      const car = cars[o.car], clip = clips[o.clip % clips.length];
      let d = 99;
      for (const p of people) d = Math.min(d, Math.hypot(p.x - car.x, p.z - car.z));
      if (!o.engine && d < 40) o.engine = window.SH_RACE_ENGINE.createEngine(ctx, clip.buffer, clip.spec, out);
      const rev = o.box.update(car, dt);
      if (o.engine) o.engine.set(rev, car.throttle, 0.3 * Math.max(0, 1 - d / 40) ** 2 / Math.sqrt(people.length));
    }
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
    for (const o of others) o.engine?.stop();
    others = [];
    heardAt = 0;
    for (const v of voices) { v.engine?.stop(); for (const { o } of v.osc) o.stop(); v.tyres.s.stop(); v.wind.s.stop(); v.pan.disconnect(); }
    voices = [];
  }
  function setMuted(m) { muted = m; if (out) out.gain.value = m ? 0 : 1; }

  window.SH_RACE_AUDIO = { load, start, near, engine, thud, beep, boost, stop, setMuted, wake };
})();
