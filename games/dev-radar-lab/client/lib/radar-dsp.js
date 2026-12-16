// Radar Lab DSP: a JavaScript port of the RSSI motion pipeline in RavenScope
// (https://github.com/tmanish/raven-scope, MIT licence, (c) tmanish).
//
//   sample -> Hampel despike -> EMA baseline / detrend -> windowed RMS
//          -> coherence gate (per link) -> fuse (strongest reliable link)
//          -> hysteretic EMPTY / STILL / MOTION / ACTIVE + robust z-score anomaly
//
// RavenScope counts its windows in samples at a fixed 0.4 s interval. Here every
// window is given in seconds and turned into samples from the link's own rate, so
// a 30 Hz RTT link and a 5 Hz RSSI link both get RavenScope's time constants.
// Fusion, the state machine and the anomaly detector run on RavenScope's 0.4 s tick.
//
// Plain script (no DOM, no modules): loaded on the TV page as a global and run in
// a vm context by the tests.

var RadarDsp = (function () {
  'use strict';

  const TICK_S = 0.4; // RavenScope's sample interval; the room tick runs at this rate

  const DEFAULTS = {
    hampelSec: 7 * TICK_S,      // Hampel window: 7 samples at 0.4 s
    hampelK: 3,
    baselineTauSec: TICK_S / 0.02, // EMA alpha 0.02 per 0.4 s sample = 20 s time constant
    motionSec: 16 * TICK_S,     // RMS window: 16 samples at 0.4 s
    minFloor: 0.3,              // dB (or pseudo-dB)
    maxFloor: 8,                // a noisier link is unreliable
  };

  const STATE = {
    stillEnter: 0.10,
    motionEnter: 0.28,
    activeEnter: 0.62,
    hysteresis: 0.06,
    debounce: 3,     // ticks
    emptyHoldSec: 6,
  };

  const ANOMALY = { windowTicks: 240, k: 4, debounce: 3, cooldownTicks: 30 };

  const ORDER = { EMPTY: 0, STILL: 1, MOTION: 2, ACTIVE: 3 };

  function median(values) {
    const s = values.slice().sort((a, b) => a - b);
    const n = s.length;
    if (!n) return 0;
    const mid = n >> 1;
    return n % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
  }

  function samplesFor(sec, rateHz, min) {
    return Math.max(min, Math.round(sec * rateHz));
  }

  // RTT in ms -> pseudo-dBm, exactly as RavenScope's ping backend does it, so the
  // RSSI thresholds apply unchanged (4 ms of RTT = 1 pseudo-dB, capped at 200 ms).
  function rttToPseudoDb(rttMs) {
    return -50 - Math.min(Math.max(rttMs, 0), 200) / 4;
  }

  function createHampel(window, k) {
    const size = Math.max(3, window | 1); // odd
    const buf = [];
    return {
      size,
      push(x) {
        buf.push(x);
        if (buf.length > size) buf.shift();
        if (buf.length < 3) return x;
        const med = median(buf);
        const mad = median(buf.map(v => Math.abs(v - med))) * 1.4826 + 1e-9;
        return Math.abs(x - med) > k * mad ? med : x;
      },
    };
  }

  // One radio link (one access point, or one phone<->TV path).
  function createLink(id, opts) {
    const o = Object.assign({}, DEFAULTS, opts);
    const rate = o.rateHz || 1 / TICK_S;
    const hampel = createHampel(samplesFor(o.hampelSec, rate, 3), o.hampelK);
    const alpha = 1 - Math.exp(-1 / (o.baselineTauSec * rate));
    const motionN = samplesFor(o.motionSec, rate, 4);
    const detrended = [];
    let sumSq = 0;
    const cal = [];
    const calMax = samplesFor(256 * TICK_S, rate, 32);
    let init = false;
    let noiseFloor = 0;

    const stats = {
      id, rateHz: rate, last: 0, baseline: 0, rawEnergy: 0,
      energy: 0, coherence: 0, samples: 0, reliable: false,
    };

    function push(value, calibrating) {
      stats.last = value;
      stats.samples += 1;
      const clean = hampel.push(value);
      if (!init) { stats.baseline = clean; init = true; }
      else stats.baseline = (1 - alpha) * stats.baseline + alpha * clean;

      const residual = clean - stats.baseline;
      detrended.push(residual);
      sumSq += residual * residual;
      if (detrended.length > motionN) {
        const old = detrended.shift();
        sumSq -= old * old;
      }
      const rms = detrended.length >= 4
        ? Math.sqrt(Math.max(0, sumSq) / detrended.length)
        : Math.abs(residual);
      stats.rawEnergy = rms;

      if (calibrating) {
        cal.push(rms);
        if (cal.length > calMax) cal.shift();
        noiseFloor = median(cal);
      }

      const floor = Math.max(noiseFloor, o.minFloor);
      const excess = Math.max(0, rms - floor);
      stats.energy = 1 - Math.exp(-excess / (1.5 * floor));
      stats.coherence = Math.min(1, excess / (3 * floor));
      stats.reliable = stats.samples > 8 && floor < o.maxFloor;
      return stats;
    }

    function finalizeCalibration() {
      if (!cal.length) return;
      const vals = cal.slice().sort((a, b) => a - b);
      noiseFloor = Math.max(vals[Math.min(vals.length - 1, Math.floor(0.75 * vals.length))], o.minFloor);
    }

    return {
      id, stats, push, finalizeCalibration,
      get noiseFloor() { return noiseFloor; },
      windows: { hampel: hampel.size, motion: motionN, alpha },
    };
  }

  // Robust-ish z-score of the fused energy against its recent history, with
  // debounce and cooldown so one spike is not an alarm.
  function createAnomaly(opts) {
    const o = Object.assign({}, ANOMALY, opts);
    const buf = [];
    let sum = 0;
    let sumSq = 0;
    let hot = 0;
    let cool = 0;
    return {
      push(energy) {
        if (cool > 0) cool -= 1;
        let z = 0;
        const n = buf.length;
        if (n >= 20) {
          const m = sum / n;
          const sd = Math.sqrt(Math.max(0, (sumSq - n * m * m) / (n - 1)));
          if (sd > 1e-6) z = (energy - m) / sd;
        }
        buf.push(energy);
        sum += energy;
        sumSq += energy * energy;
        if (buf.length > o.windowTicks) {
          const old = buf.shift();
          sum -= old;
          sumSq -= old * old;
        }
        let anomaly = false;
        if (z >= o.k && cool === 0) {
          hot += 1;
          if (hot >= o.debounce) {
            anomaly = true;
            hot = 0;
            cool = o.cooldownTicks;
          }
        } else {
          hot = Math.max(0, hot - 1);
        }
        return { z, anomaly };
      },
    };
  }

  function createRoomState(opts) {
    const c = Object.assign({}, STATE, opts);
    let state = 'EMPTY';
    let since = 0;
    let pending = null;
    let pendingCount = 0;
    let belowSince = null;

    function level(e) {
      if (e >= c.activeEnter) return 'ACTIVE';
      if (e >= c.motionEnter) return 'MOTION';
      if (e >= c.stillEnter) return 'STILL';
      return 'EMPTY';
    }

    // Leave the current level only when energy falls below that level's own enter
    // threshold minus the band. (RavenScope compares against the *lower* level's
    // threshold, and EMPTY's is 0, so it can never return to EMPTY; fixed here.)
    function target(e) {
      const t = level(e);
      if (ORDER[t] >= ORDER[state]) return t;
      const enter = { ACTIVE: c.activeEnter, MOTION: c.motionEnter, STILL: c.stillEnter };
      return e < enter[state] - c.hysteresis ? t : state;
    }

    return {
      get state() { return state; },
      get since() { return since; },
      update(energy, nowSec) {
        let t = target(energy);
        if (t === 'EMPTY' && state !== 'EMPTY') {
          if (belowSince === null) belowSince = nowSec;
          if (nowSec - belowSince < c.emptyHoldSec) t = 'STILL';
        } else {
          belowSince = null;
        }
        if (t === state) {
          pending = null;
          pendingCount = 0;
          return { state, transition: null };
        }
        if (t === pending) pendingCount += 1;
        else { pending = t; pendingCount = 1; }
        if (pendingCount >= c.debounce) {
          const prev = state;
          state = t;
          since = nowSec;
          pending = null;
          pendingCount = 0;
          return { state, transition: prev + '->' + state };
        }
        return { state, transition: null };
      },
    };
  }

  // The strongest reliable link drives the room (RavenScope fuse_energy).
  function fuse(links) {
    const eligible = links.filter(s => s.samples >= 5);
    if (!eligible.length) return { energy: 0, raw: 0, reliable: 0 };
    const reliable = eligible.filter(s => s.reliable);
    const pool = reliable.length ? reliable : eligible;
    return {
      energy: Math.max(...pool.map(s => s.energy)),
      raw: Math.max(...pool.map(s => s.rawEnergy || 0)),
      reliable: links.filter(s => s.reliable).length,
    };
  }

  // A room: many links, one 0.4 s tick for fusion, state and anomaly.
  // `calibrateSec` of quiet at the start sets each link's noise floor.
  function createRadar(opts) {
    const o = Object.assign({ calibrateSec: 30 }, opts);
    const links = new Map();
    const room = createRoomState(o.state);
    const anomaly = createAnomaly(o.anomaly);
    let startSec = null;
    let calibrated = false;

    function calibrating(nowSec) {
      return startSec === null || nowSec - startSec < o.calibrateSec;
    }

    return {
      links,
      addLink(id, linkOpts) {
        if (!links.has(id)) links.set(id, createLink(id, linkOpts));
        return links.get(id);
      },
      removeLink(id) { links.delete(id); },
      push(id, value, nowSec) {
        if (startSec === null) startSec = nowSec;
        const link = links.get(id);
        if (link) link.push(value, calibrating(nowSec));
      },
      recalibrate(nowSec) {
        startSec = nowSec;
        calibrated = false;
        for (const [id, link] of links) links.set(id, createLink(id, { rateHz: link.stats.rateHz }));
      },
      // Call every TICK_S seconds.
      tick(nowSec) {
        if (startSec === null) startSec = nowSec;
        const cal = calibrating(nowSec);
        if (!cal && !calibrated) {
          calibrated = true;
          for (const link of links.values()) link.finalizeCalibration();
        }
        const stats = [...links.values()].map(l => l.stats);
        const fused = fuse(stats);
        const a = anomaly.push(fused.energy);
        const r = room.update(fused.energy, nowSec);
        return {
          t: nowSec,
          energy: fused.energy,
          raw: fused.raw,
          reliable: fused.reliable,
          state: r.state,
          transition: r.transition,
          z: a.z,
          anomaly: a.anomaly,
          calibrating: cal,
          calibrateLeft: cal ? Math.max(0, o.calibrateSec - (nowSec - startSec)) : 0,
        };
      },
    };
  }

  return {
    TICK_S, DEFAULTS, STATE, ANOMALY,
    median, rttToPseudoDb, createHampel, createLink, createAnomaly, createRoomState, fuse, createRadar,
  };
})();
