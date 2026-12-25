// Small Hours Racing: an engine from a recording. Four short loops of one car, each at its own steady
// note, are blended as the revs rise and played a little faster or slower in between, so there are no steps.
(function () {
  'use strict';
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const TOP = [0, 13, 23, 34, 46, 64];        // m/s where each gear ends
  const IDLE = 0.06;

  /** Which loops sound at these revs (0..1), how loud, and how fast each is played. */
  function mix(loops, rev) {
    const lo = loops[0].f * 0.92, hi = loops[loops.length - 1].f * 1.18, note = lo * (hi / lo) ** clamp(rev, 0, 1);
    let i = 0;
    while (i < loops.length - 2 && note > loops[i + 1].f) i++;
    const t = clamp(Math.log(note / loops[i].f) / Math.log(loops[i + 1].f / loops[i].f), 0, 1);
    return {
      note,
      gains: loops.map((_, k) => (k === i ? Math.cos(t * Math.PI / 2) : k === i + 1 ? Math.sin(t * Math.PI / 2) : 0)),
      rates: loops.map(l => note / l.f),
    };
  }

  /** Five gears: the note climbs, drops and climbs again. Standing still, the throttle revs it freely. */
  function createGearbox() {
    const g = { gear: 1, rev: IDLE };
    g.update = (car, dt) => {
      const u = Math.abs(car.u);
      if (u > TOP[g.gear] * 0.98 && g.gear < 5) g.gear++;
      else if (g.gear > 1 && u < TOP[g.gear - 1] * 0.8) g.gear--;
      const from = g.gear > 1 ? TOP[g.gear - 1] * 0.45 : 0;
      let want = clamp((u - from) / (TOP[g.gear] - from), 0, 1) * 0.92 + IDLE;
      if (u < 5) want = Math.max(want, IDLE + car.throttle * 0.86 * (1 - u / 5));
      if (car.boost > 0) want += 0.05;
      want = clamp(want, IDLE, 1);
      // An engine picks up fast, falls slower, and is pulled down quickly by the next gear.
      const speed = want > g.rev ? 7 : u < 5 ? 3.2 : 9;
      const step = clamp((want - g.rev) * (1 - Math.exp(-dt * speed)), -dt * 4, dt * 4);
      g.rev += step;
      return g.rev;
    };
    return g;
  }

  /** spec: { loops: [{ start, length, f }] } in seconds and hertz. */
  function createEngine(ctx, buffer, spec, out) {
    const tone = ctx.createBiquadFilter(), loud = ctx.createGain();
    tone.type = 'lowpass'; tone.Q.value = 0.5; tone.frequency.value = 900;
    loud.gain.value = 0;
    tone.connect(loud).connect(out);
    const parts = spec.loops.map(l => {
      const s = ctx.createBufferSource(), g = ctx.createGain();
      s.buffer = buffer; s.loop = true; s.loopStart = l.start; s.loopEnd = l.start + l.length;
      g.gain.value = 0;
      s.connect(g).connect(tone);
      s.start(0, l.start);
      return { s, g };
    });
    return {
      set(rev, throttle, volume) {
        const t = ctx.currentTime, m = mix(spec.loops, rev), alive = 1 + Math.sin(t * 23) * 0.004 + Math.sin(t * 9.1) * 0.005;
        parts.forEach((p, i) => {
          p.g.gain.setTargetAtTime(m.gains[i], t, 0.025);
          p.s.playbackRate.setTargetAtTime(m.rates[i] * alive, t, 0.02);
        });
        tone.frequency.setTargetAtTime(700 + rev * 1300 + throttle * 7000, t, 0.05);
        loud.gain.setTargetAtTime(volume * (0.4 + throttle * 0.6) * (0.72 + rev * 0.28), t, 0.05);
      },
      stop() { for (const { s } of parts) s.stop(); loud.disconnect(); },
    };
  }

  window.SH_RACE_ENGINE = { mix, createGearbox, createEngine, IDLE };
})();
