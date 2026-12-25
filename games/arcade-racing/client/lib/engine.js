// Small Hours Racing: an engine from a recording. Four short loops of one car, each at its own steady
// note, are blended as the revs rise and played a little faster or slower in between, so there are no steps.
(function () {
  'use strict';
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const TOP = [0, 13, 23, 34, 46, 64];        // m/s where each gear ends
  const IDLE = 0.06, CUT_S = 0.085;           // how long the power is off in a gear change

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

  /**
   * Five gears: the note climbs, drops and climbs again. Standing still, the throttle revs it freely.
   * After each update: cut = the power is off for a gear change, shifted = 1 or -1 in the moment the gear
   * changed, pops = 0..1 when the driver lifted off a hot engine (it crackles), once.
   */
  function createGearbox() {
    const g = { gear: 1, rev: IDLE, cut: false, shifted: 0, pops: 0 };
    let off = 0, hot = 0;
    g.update = (car, dt) => {
      const u = Math.abs(car.u), was = g.gear;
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
      g.shifted = g.gear - was;
      off = g.shifted > 0 && car.throttle > 0.3 ? CUT_S : Math.max(0, off - dt);
      g.cut = off > 0;
      // Hard work at high revs heats it; lifting off then burns what is left in the exhaust.
      g.pops = 0;
      if (car.throttle > 0.6) hot = clamp(hot + (g.rev > 0.55 ? dt * 1.6 : -dt * 0.4), 0, 1);
      else if (car.throttle < 0.25) { if (hot > 0.35) g.pops = hot; hot = 0; }
      return g.rev;
    };
    return g;
  }

  /**
   * spec: { loops: [{ start, length, f }] } in seconds and hertz.
   * Only the loops that are heard run (two of the four); the others start when their turn comes, at volume 0.
   */
  function createEngine(ctx, buffer, spec, out) {
    const tone = ctx.createBiquadFilter(), loud = ctx.createGain();
    tone.type = 'lowpass'; tone.Q.value = 0.5; tone.frequency.value = 900;
    loud.gain.value = 0;
    tone.connect(loud).connect(out);
    const parts = spec.loops.map(() => ({ s: null, g: null, heard: 0 }));
    let heard = 0;
    function begin(p, l, rate) {
      p.s = ctx.createBufferSource(); p.g = ctx.createGain();
      p.s.buffer = buffer; p.s.loop = true; p.s.loopStart = l.start; p.s.loopEnd = l.start + l.length;
      p.s.playbackRate.value = rate;
      p.g.gain.value = 0;
      p.s.connect(p.g).connect(tone);
      p.s.start(0, l.start);
    }
    function end(p, when) {
      if (!p.s) return;
      const g = p.g;
      p.s.onended = () => g.disconnect();
      p.s.stop(when);
      p.s = p.g = null;
    }
    return {
      /** cut: the power is off for a moment, as between two gears. */
      set(rev, throttle, volume, cut) {
        const t = ctx.currentTime, m = mix(spec.loops, rev), alive = 1 + Math.sin(t * 23) * 0.004 + Math.sin(t * 9.1) * 0.005;
        if (volume > 0.0005) heard = t;
        const far = t - heard > 0.5;
        parts.forEach((p, i) => {
          if (m.gains[i] > 0.0005 && !far) { p.heard = t; if (!p.s) begin(p, spec.loops[i], m.rates[i] * alive); }
          if (!p.s) return;
          if (far || t - p.heard > 0.3) { end(p, t); return; }
          p.g.gain.setTargetAtTime(m.gains[i], t, 0.025);
          p.s.playbackRate.setTargetAtTime(m.rates[i] * alive, t, 0.02);
        });
        tone.frequency.setTargetAtTime((700 + rev * 1300 + throttle * 7000) * (cut ? 0.45 : 1), t, cut ? 0.015 : 0.05);
        loud.gain.setTargetAtTime(volume * (0.4 + throttle * 0.6) * (0.72 + rev * 0.28) * (cut ? 0.32 : 1), t, cut ? 0.012 : 0.05);
      },
      running: () => parts.filter(p => p.s).length,
      stop() {
        const t = ctx.currentTime;
        loud.gain.cancelScheduledValues(t); loud.gain.setTargetAtTime(0, t, 0.012);
        for (const p of parts) end(p, t + 0.09);
        setTimeout(() => loud.disconnect(), 250);
      },
    };
  }

  window.SH_RACE_ENGINE = { mix, createGearbox, createEngine, IDLE };
})();
