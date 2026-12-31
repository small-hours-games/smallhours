// Sensor Lab, controls: the parts of the control tests that are plain maths, shared by phone and TV.
// They answer one question: which ways of using a phone are good enough to build a game on?
(function () {
  'use strict';

  var TESTS = [
    { id: 'phone', name: 'Phone Check', icon: '📐' },
    { id: 'delay', name: 'Delay', icon: '⏱️' },
    { id: 'point', name: 'Point at the TV', icon: '🎯' },
    { id: 'shake', name: 'Shake', icon: '🫨' },
    { id: 'draw', name: 'Draw', icon: '✏️' },
    { id: 'mic', name: 'Microphone', icon: '🎤' },
    { id: 'buzz', name: 'Vibration', icon: '📳' },
  ];
  // Where the targets are on the TV, 0..1 from the top left. The last one is hit blind: the dot is hidden.
  var TARGETS = [[0.2, 0.25], [0.8, 0.7], [0.75, 0.2], [0.25, 0.75], [0.5, 0.5]];
  var WIDE = 40, HIGH = 24;      // degrees of phone movement from edge to edge

  function short(deg) { var a = ((deg % 360) + 360) % 360; return a > 180 ? a - 360 : a; }

  /** Which way the top edge of the phone points: yaw to the left and pitch up, in degrees. */
  function aim(o) {
    var r = Math.PI / 180, a = (o.alpha || 0) * r, b = (o.beta || 0) * r;
    var x = -Math.sin(a) * Math.cos(b), y = Math.cos(a) * Math.cos(b), z = Math.sin(b);
    return { yaw: Math.atan2(-x, y) / r, pitch: Math.asin(Math.max(-1, Math.min(1, z))) / r };
  }
  /** The spot on the TV, 0..1, for an aim, when `centre` was the aim at the middle of the screen. */
  function spot(now, centre) {
    var x = 0.5 - short(now.yaw - centre.yaw) / WIDE, y = 0.5 - (now.pitch - centre.pitch) / HIGH;
    return { x: Math.max(0, Math.min(1, x)), y: Math.max(0, Math.min(1, y)) };
  }
  /** How far off a shot is, in percent of the width of the screen. */
  function missBy(p, target) { return 100 * Math.hypot(p.x - target[0], (p.y - target[1]) * 9 / 16); }

  /** Counts shakes, there and back being one. feed(acceleration without gravity, ms) returns the count. */
  function shakeCounter() {
    var last = null, at = -1000, turns = 0;
    return function (a, t) {
      var size = Math.hypot(a.x, a.y, a.z);
      if (size < 12 || t - at < 60) return Math.floor(turns / 2);
      if (!last || (a.x * last.x + a.y * last.y + a.z * last.z) / size < -0.3) {
        last = { x: a.x / size, y: a.y / size, z: a.z / size }; at = t; turns += 1;
      }
      return Math.floor(turns / 2);
    };
  }

  function sorted(list) { return list.slice().sort(function (a, b) { return a - b; }); }
  function median(list) { return list.length ? sorted(list)[Math.floor(list.length / 2)] : null; }
  function high(list) { return list.length ? sorted(list)[Math.min(list.length - 1, Math.floor(list.length * 0.9))] : null; }

  // The Phone Check: what to do, for how many seconds.
  var CHECK = [
    { id: 'still', s: 5, title: 'Hold still', how: 'Hold the phone as if you’re reading it' },
    { id: 'slow', s: 10, title: 'Turn it slowly', how: 'Left, right, up and down' },
    { id: 'soft', s: 12, title: 'Swing softly', how: 'Like a racket, about five times' },
    { id: 'hard', s: 12, title: 'Swing hard', how: 'About five times. Hold on tight!' },
  ];
  var VERDICTS = {
    good: 'Good to go: needs no correction', adjust: 'Playable: the games should correct for it',
    slow: 'Too few readings for swings', none: 'No motion sensor',
    stopped: 'The readings stopped halfway. Run it again, with this page open',
  };
  /** Did the readings stop for a while, or before the end? Then a result would leave out the swings that matter. ms. */
  function cutShort(rows, end) {
    var last = 0, most = 0;
    rows.forEach(function (r) { most = Math.max(most, r[1] - last); last = Math.max(last, r[1]); });
    return Math.max(most, end - last) > 1500;
  }
  /** The kind of phone and the browser. Nearly every browser also calls itself Chrome or Safari, so those come last. */
  var BROWSERS = [['Edge', /Edg(A|iOS)?\//], ['Samsung Internet', /SamsungBrowser/], ['Opera', /OPR\/|OPT\//], ['Firefox', /FxiOS|Firefox/], ['Chrome', /CriOS|Chrome/], ['Safari', /Safari/]];
  function phoneName(ua, app) {
    var ios = /iPhone OS (\d+)|CPU OS (\d+)/.exec(ua), android = /Android (\d+)(; K\))?/.exec(ua);
    var browser = BROWSERS.filter(function (b) { return b[1].test(ua); })[0];
    // "Android 10; K" is what these browsers say on every phone, whatever it runs.
    return (ios ? 'iPhone, iOS ' + (ios[1] || ios[2]) : android ? 'Android' + (android[2] ? '' : ' ' + android[1]) : 'computer') + ', ' + (browser ? browser[0] : 'browser') + (app ? ', installed app' : '');
  }
  function phoneSum(r) {
    var parts = [VERDICTS[r.verdict] || r.verdict, r.angles + ' readings a second'];
    if (!r.gyro) parts.push('no gyro');
    else if (r.share == null) parts.push('swing more, to compare the sensors');
    else parts.push('swings show ' + Math.round(r.share * 100) + '% of their speed, ' + Math.max(0, r.behind) + ' ms late');
    if (r.topped) parts.push('gyro stops at ' + r.fastest + '°/s');
    if (r.saved === false) parts.push('recording not saved');
    return parts.join(' · ');
  }

  /**
   * A test in a file of its own, client/lib/test-<nn>-<id>.js, loaded on the phone and the TV:
   *   { id, name, icon,       id: a to z only
   *     run: async lab => {}, on the phone; `lab` is made in phone.js (`labFor`): say, big, go, wait, area, audio,
   *                           microphone, onOrient, onMotion, onState, live, save, done
   *     sum(result),          one line for people
   *     verdict(result),      'good', 'usable' or 'no': may a game build on this on this phone?
   *                           null: nobody can tell, the person did not do it; shown as 'Try again'
   *     quick: true,          belongs in "Test my phone"; `run` then sees lab.quick and takes at most 20 s
   *     tvHtml(), tv(box, live) }   optional: its own picture on the TV. Without it the TV shows live.text and live.count
   */
  var OWN = {};
  function labTest(test) {
    if (!OWN[test.id]) TESTS.splice(Object.keys(OWN).length, 0, test);      // before the first simple tests, in the order of the files
    OWN[test.id] = test;
  }

  var WORDS = { good: 'Good', usable: 'Usable', no: 'No', again: 'Try again' };
  /** 'good', 'usable', 'no' or 'again' for a finished test that gives a verdict, otherwise null. */
  function verdict(id, r) {
    if (!r || !OWN[id] || !OWN[id].verdict) return null;
    var v = r.error ? null : OWN[id].verdict(r);
    return WORDS[v] ? v : 'again';
  }
  /** The tests of "Test my phone", in the order of the list. */
  function quickTests() { return TESTS.filter(function (t) { return t.quick; }).map(function (t) { return t.id; }); }

  /** One line for people about a finished test. */
  function sum(id, r) {
    if (!r) return '';
    if (r.error) return r.error;
    if (OWN[id]) return OWN[id].sum(r);
    if (id === 'phone') return phoneSum(r);
    if (id === 'delay') return r.median + ' ms there and back (slowest tenth ' + r.slow + ' ms), ' + r.lost + ' lost';
    if (id === 'point') return 'off by ' + r.miss + '% of the screen, blind ' + r.blind + '%, ' + r.seconds + ' s a target';
    if (id === 'shake') return r.count + ' of 10 counted, hardest ' + r.peak + ' m/s²';
    if (id === 'draw') return r.points + ' points in ' + r.strokes + ' lines, ' + r.rate + ' a second';
    if (id === 'mic') return 'quiet ' + r.quiet + ' dB, loud ' + r.loud + ' dB, allowed after ' + r.asked + ' s';
    if (id === 'buzz') return r.felt ? 'felt' : r.supported ? 'supported, but not felt' : 'not supported';
    return '';
  }

  var api = { TESTS: TESTS, OWN: OWN, labTest: labTest, WORDS: WORDS, verdict: verdict, quickTests: quickTests, CHECK: CHECK, cutShort: cutShort, phoneName: phoneName, TARGETS: TARGETS, aim: aim, spot: spot, missBy: missBy, shakeCounter: shakeCounter, median: median, high: high, sum: sum };
  if (typeof SH !== 'undefined') SH.controlTests = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
