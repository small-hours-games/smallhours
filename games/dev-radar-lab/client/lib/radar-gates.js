// Radar Lab go/no-go gates (issue #163). A source passes only if all three hold:
//   1. rate:       RTT >= 10 echoes/s with < 5 % lost, or TV RSSI >= 2 new values/s
//   2. separation: median raw motion energy while walking >= 3x empty and >= 2x
//                  empty-with-streaming (another device playing video)
//   3. quiet:      <= 1 false MOTION/ACTIVE entry per 10 min while the room is empty
// Raw energy is the RMS of the detrended signal (RavenScope's "energy" before the
// noise-floor squash), so the ratio is the separation RavenScope quotes (~5x).

var RadarGates = (function () {
  'use strict';

  const GATES = {
    rttRateHz: 10, rttMaxLossPct: 5, rssiRateHz: 2,
    walkOverEmpty: 3, walkOverStream: 2, maxFalsePer10Min: 1,
    minSegmentSec: 60,
  };

  function median(values) {
    if (!values || !values.length) return null;
    const s = values.slice().sort((a, b) => a - b);
    const mid = s.length >> 1;
    return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
  }

  // Ratio of medians. RSSI comes in whole dB, so a calm baseline can be exactly 0 and
  // any blip would look like a huge ratio: floor the baseline at the DSP's own noise
  // floor (0.3 dB, RavenScope's minimum), which is what "quiet" means to the detector.
  const BASELINE_FLOOR = 0.3;
  function ratio(a, b) {
    if (a == null || b == null) return null;
    return a / Math.max(b, BASELINE_FLOOR);
  }

  // source: { kind: 'rtt'|'rssi', rateHz, lossPct, segs: { label: { raw: [], seconds, falseMotion } } }
  function evaluate(source, opts) {
    const g = Object.assign({}, GATES, opts);
    const seg = label => source.segs[label] || { raw: [], seconds: 0, falseMotion: 0 };
    const empty = seg('empty');
    const walk = seg('walk');
    const stream = seg('stream');
    const med = {};
    for (const label of Object.keys(source.segs)) med[label] = median(source.segs[label].raw);

    const rate = source.kind === 'rssi'
      ? { ok: source.rateHz >= g.rssiRateHz, text: `${source.rateHz.toFixed(2)} new/s (≥ ${g.rssiRateHz})` }
      : {
        ok: source.rateHz >= g.rttRateHz && source.lossPct < g.rttMaxLossPct,
        text: `${source.rateHz.toFixed(1)}/s, ${source.lossPct.toFixed(1)} % lost`,
      };

    const enough = s => s.seconds >= g.minSegmentSec;
    const walkEmpty = ratio(med.walk, med.empty);
    const walkStream = ratio(med.walk, med.stream);
    const sep = { walkEmpty, walkStream, ok: null };
    if (!enough(empty) || !enough(walk)) sep.ok = null;
    else if (walkEmpty < g.walkOverEmpty) sep.ok = false;
    else if (!enough(stream)) sep.ok = null;
    else sep.ok = walkStream >= g.walkOverStream;

    const per10 = empty.seconds > 0 ? empty.falseMotion / (empty.seconds / 600) : null;
    const quiet = { per10, ok: enough(empty) ? per10 <= g.maxFalsePer10Min : null };

    const parts = [rate.ok, sep.ok, quiet.ok];
    const verdict = parts.includes(false) ? 'FAIL' : parts.includes(null) ? 'NEED DATA' : 'PASS';
    return { verdict, rate, sep, quiet, med };
  }

  return { GATES, BASELINE_FLOOR, median, ratio, evaluate };
})();
