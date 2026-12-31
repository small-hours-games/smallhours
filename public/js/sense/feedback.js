// SH.sense.feedback: what a phone gives back to the hand, the ear and the eye. A game says what happened, and this
// picks vibration, sound and light by what works on this phone.
//
//   await SH.sense.load('feedback');
//   var fb = SH.sense.feedback();                 // make it when the game starts, not at the first hit
//   fb.hit(0.7);                                  // something was struck, 0..1 hard
//   fb.tick();                                    // a small step: a menu, a count
//   fb.win();  fb.warn();
//   fb.stop();                                    // always, when the game ends: it closes the sound
//   Every call returns what was used: { buzz: [ms, ...] or null, sound: true or false, light: true or false }.
//
//   Options, all of them may be left out:
//     buzz, sound, light: false       never use this one (true: always use it)
//     loud: 0.5                       0..1
//     audio: ctx                      a running AudioContext of the game; `stop` then leaves it open
//   fb.only('buzz' | 'sound' | 'light', 'hit', 0.7)   just one of them
//   SH.sense.feedback.remember({ buzz: true, from: 20, sound: false })   what the person noticed in the Sensor Lab, `from`
//                                 being the shortest buzz they felt, in ms. It stays in this browser and is used from then on
//
// Who does what: the motor always tries, because an unfelt buzz does no harm. Sound joins win and warn, and also takes
// over hit and tick on a phone without a motor (every iPhone) or where nobody felt it. A weak motor gets longer ticks
// and hits, up to 40 ms; where that is still too short to be felt, sound joins. Light joins where neither is
// known to work, and at hard hits and warnings. It never flashes more than twice a second (three is a risk for
// people with epilepsy). A small buzz never cuts off a bigger one, nor a soft
// hit a hard one: vibrate() on its own would.
//
// Falls back to: sound, then light. Do it in the handler of the event itself, not in the next frame. What must be exact
// (a rhythm) belongs to the picture and sound of the TV.
//
// PROVEN on real phones: nothing yet. The owner's Android phone takes vibrate() and says true, but its motion sensor
//   did not feel it, and nobody was asked. This page can not know if a buzz is felt: the browser says true also when
//   vibration is turned off in the phone.
// NOT PROVEN: which lengths are felt and told apart, and how late buzz and sound come (the Lab test asks the person).
//   The lengths below are those the games here already use. An iPhone has no vibrate(), and its ringer switch also
//   silences this sound. Not tested on iPhone.
(function () {
  'use strict';

  var KEY = 'sh_feedback';
  var RANK = { tick: 0, hit: 1, warn: 2, win: 3 };
  var STRETCH = 40;                                   // ms: a tick may get this long for a weak motor. Longer feels late
  var FLASH_GAP = 500;                                // ms between two flashes
  // Notes: [hz, from ms, for ms, how loud]. Not under 400 Hz, which a phone's speaker hardly gives. noise: the knock of a hit.
  var SOUNDS = {
    tick: { ms: 30, notes: [[1800, 0, 30, 0.35]], noise: 0 },
    hit: { ms: 120, notes: [[480, 0, 120, 0.5]], noise: 0.3 },
    warn: { ms: 340, notes: [[659, 0, 150, 0.5], [523, 180, 160, 0.5]], noise: 0 },
    win: { ms: 520, notes: [[523, 0, 130, 0.45], [659, 120, 130, 0.45], [784, 240, 280, 0.5]], noise: 0 },
  };
  var COLOURS = { tick: '#38bdf8', hit: '#ffffff', warn: '#fb7185', win: '#facc15' };

  function part(v) { return Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0.5)); }

  /** The vibration in ms: on, off, on ... Under about 10 ms a motor hardly starts. from: the shortest that was felt. */
  function buzzOf(kind, strength, from) {
    var least = Math.min(STRETCH, from || 0);
    if (kind === 'tick') return [Math.max(12, least)];
    if (kind === 'hit') return [Math.round(Math.max(15, least) + 45 * part(strength))];
    return kind === 'warn' ? [70, 60, 70] : [40, 60, 40, 60, 160];
  }
  function lasts(pattern) { return pattern.reduce(function (a, b) { return a + b; }, 0); }

  /** Is this very buzz felt? True, false, or undefined when nobody knows. */
  function felt(kind, strength, works) {
    if (works.buzz !== true) return works.buzz;
    var longest = Math.max.apply(null, buzzOf(kind, strength, works.from).filter(function (_ms, i) { return i % 2 === 0; }));
    return works.from ? longest >= works.from : longest >= STRETCH || undefined;
  }

  /**
   * What to use. has: what the phone can do, works: what the person noticed, as `remember` takes it (undefined when
   * nobody was asked), want: what the game says (true, false or undefined). has and want are { buzz, sound, light }.
   */
  function plan(kind, strength, has, works, want) {
    var may = function (k) { return !!has[k] && want[k] !== false; };
    var buzz = may('buzz') ? felt(kind, strength, works) : false;
    var big = kind === 'win' || kind === 'warn';
    var sound = may('sound') && (want.sound === true || big || buzz === false);
    var sure = buzz === true || (sound && works.sound === true);
    return { buzz: may('buzz'), sound: sound, light: may('light') && (want.light === true || kind === 'warn' || (kind === 'hit' && part(strength) >= 0.7) || !sure) };
  }

  /** Lets a buzz through unless a more important one is still going, or one of its own kind that lasts longer. */
  function gate() {
    var until = -1, rank = -1;
    return function (kind, ms, now) {
      if (now < until && (RANK[kind] < rank || (RANK[kind] === rank && now + ms < until))) return false;
      until = now + ms; rank = RANK[kind];
      return true;
    };
  }

  /** The sound itself, -1..1. It starts within a millisecond and ends in silence, so nothing clicks. */
  function samples(kind, rate) {
    var s = SOUNDS[kind], out = new Float32Array(Math.ceil(s.ms / 1000 * rate)), seed = 7;
    s.notes.forEach(function (n) {
      var from = Math.round(n[1] / 1000 * rate), long = n[2] / 1000;
      for (var i = 0; i < long * rate && from + i < out.length; i++) {
        var t = i / rate, rise = Math.min(1, t / 0.001), fall = Math.pow(1 - t / long, 2);
        out[from + i] += n[3] * rise * fall * (Math.sin(2 * Math.PI * n[0] * t) + 0.3 * Math.sin(4 * Math.PI * n[0] * t));
      }
    });
    for (var i = 0; s.noise && i < rate * 0.012; i++) {
      seed = (seed * 16807) % 2147483647;
      out[i] += s.noise * (seed / 1073741824 - 1) * (1 - i / (rate * 0.012)) * Math.min(1, i / rate / 0.001);
    }
    return out.map(function (v) { return Math.max(-1, Math.min(1, v)); });
  }

  // ---- Can the motion sensor feel the motor? ----
  // A motor shakes about 150 to 250 times a second and the sensor reads 60, so the shaking comes through folded, weak or
  // not at all. A steady buzz says little then. This one goes on and off in an order that no hand makes by accident,
  // and the readings are compared with exactly that order.
  var CODE = '1111100110100100001010111011000', CELL = 100;       // ms for each sign; 3.1 s in all
  var AROUND = 400;                                                 // ms
  // Three real phones that were swung without any buzz reach 3.9 at most, and made-up plain noise 4.8 once in 20,000
  // times. A motor so weak that it stays under this is called not felt: better than a buzz that was never there.
  var SHAKES = 5;

  /** The code for navigator.vibrate(). */
  function codePattern() {
    return CODE.match(/1+|0+/g).map(function (run) { return run.length * CELL; });
  }
  /**
   * rows: [[ms, x, y, z], ...], ms counted from the call to vibrate(). { score, late }: how clearly the readings follow
   * the code (over SHAKES is no accident), and how many ms after the call it fits best. Null with too few readings.
   */
  function shaken(rows) {
    var jerks = [];
    for (var i = 1; i < rows.length; i++) {
      var a = rows[i - 1], b = rows[i];
      if (b[0] > a[0] && b[0] - a[0] < 60) jerks.push([(a[0] + b[0]) / 2, Math.log(0.02 + Math.hypot(b[1] - a[1], b[2] - a[2], b[3] - a[3]))]);
    }
    // A swing gets rougher and calmer too, but slowly: only what differs from the readings around it counts.
    var level = jerks.map(function (j) { return j[1] - mean(jerks.filter(function (k) { return Math.abs(k[0] - j[0]) <= AROUND; }).map(function (k) { return k[1]; })); });
    var best = null;
    for (var late = 0; late <= 150; late += 10) {
      // One value for each sign of the code: readings next to each other are alike, so counting them all would be too sure.
      var cells = [], on = [], off = [];
      jerks.forEach(function (j, n) { var c = Math.floor((j[0] - late) / CELL); if (c >= 0 && c < CODE.length) (cells[c] = cells[c] || []).push(level[n]); });
      cells.forEach(function (list, c) { if (list.length > 2) (CODE[c] === '1' ? on : off).push(mean(list)); });
      if (on.length < 12 || off.length < 12) continue;
      var m = mean(on), n = mean(off), score = (m - n) / Math.sqrt(spread(on, m) / on.length + spread(off, n) / off.length + 1e-9);
      if (!best || score > best.score) best = { score: Math.round(score * 10) / 10, late: late };
    }
    return best;
  }
  function mean(list) { return list.reduce(function (a, b) { return a + b; }, 0) / list.length; }
  function spread(list, m) { return list.reduce(function (a, v) { return a + (v - m) * (v - m); }, 0) / (list.length - 1); }

  function recall() {
    try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; }     // no storage, or not ours
  }
  function remember(works) {
    var all = recall();
    ['buzz', 'sound'].forEach(function (k) { if (typeof works[k] === 'boolean') all[k] = works[k]; });
    if (typeof works.buzz === 'boolean') all.from = works.from > 0 ? works.from : undefined;      // never the one of an older answer
    try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* private window: it works without */ }
  }

  function make(opts) {
    var want = opts || {}, works = recall(), pass = gate(), Ctx = window.AudioContext || window.webkitAudioContext;
    var ctx = want.audio || null, mine = false, loaded = {}, glass = null, flashed = -FLASH_GAP, stopped = false;
    if (!ctx && Ctx && want.sound !== false) { try { ctx = new Ctx({ latencyHint: 'interactive' }); mine = true; } catch { ctx = null; } }
    var has = { buzz: typeof navigator.vibrate === 'function', sound: !!ctx, light: typeof document.body.animate === 'function' };
    // Made now, so that a hit only has to start it.
    if (ctx) Object.keys(SOUNDS).forEach(function (kind) {
      var data = samples(kind, ctx.sampleRate);
      loaded[kind] = ctx.createBuffer(1, data.length, ctx.sampleRate);
      loaded[kind].getChannelData(0).set(data);
    });
    // A browser starts sound only from a touch, and an iPhone stops it again after a call.
    var wake = function () { if (ctx && ctx.state !== 'running' && ctx.state !== 'closed') ctx.resume().catch(function () {}); };
    var WAKERS = ['pointerdown', 'pointerup'];
    WAKERS.forEach(function (n) { window.addEventListener(n, wake, true); });
    wake();

    var give = {
      buzz: function (kind, strength) {
        var pattern = buzzOf(kind, strength, works.from);
        if (!has.buzz || !pass(kind, lasts(pattern), performance.now())) return null;
        try { return navigator.vibrate(pattern) ? pattern : null; } catch { return null; }
      },
      sound: function (kind, strength) {
        if (!ctx || ctx.state !== 'running') return false;      // late is worse than never: do not queue it
        var s = ctx.createBufferSource(), v = ctx.createGain();
        v.gain.value = (want.loud == null ? 0.5 : part(want.loud)) * (kind === 'hit' ? 0.4 + 0.6 * part(strength) : 1);
        s.buffer = loaded[kind];
        s.connect(v).connect(ctx.destination);
        s.start();
        return true;
      },
      light: function (kind, strength) {
        var now = performance.now();
        if (!has.light || now - flashed < FLASH_GAP) return false;
        flashed = now;
        if (!glass) {
          glass = document.createElement('div');
          glass.style.cssText = 'position:fixed;inset:0;z-index:9999;pointer-events:none;opacity:0';
          document.body.appendChild(glass);
        }
        glass.style.background = COLOURS[kind];
        glass.animate([{ opacity: kind === 'hit' ? 0.3 + 0.5 * part(strength) : kind === 'tick' ? 0.25 : 0.7 }, { opacity: 0 }], { duration: kind === 'tick' ? 120 : 260, easing: 'ease-out' });
        return true;
      },
    };
    var use = function (kind, strength) {
      if (stopped) return { buzz: null, sound: false, light: false };
      var p = plan(kind, strength, { buzz: has.buzz, sound: !!ctx && ctx.state === 'running', light: has.light }, works, want);
      return { buzz: p.buzz ? give.buzz(kind, strength) : null, sound: p.sound && give.sound(kind, strength), light: p.light && give.light(kind, strength) };
    };

    return {
      has: has,
      hit: function (strength) { return use('hit', part(strength)); },
      tick: function () { return use('tick'); },
      win: function () { return use('win'); },
      warn: function () { return use('warn'); },
      only: function (what, kind, strength) { return stopped ? false : give[what](kind, strength); },
      stop: function () {
        if (stopped) return;
        stopped = true;
        WAKERS.forEach(function (n) { window.removeEventListener(n, wake, true); });
        if (has.buzz) try { navigator.vibrate(0); } catch { /* not allowed */ }
        if (glass) glass.remove();
        if (mine) ctx.close().catch(function () {});
      },
    };
  }

  Object.assign(make, { remember: remember, recall: recall, plan: plan, buzzOf: buzzOf, gate: gate, samples: samples, codePattern: codePattern, shaken: shaken, CODE: CODE, CELL: CELL, STRETCH: STRETCH, SHAKES: SHAKES });
  if (typeof SH !== 'undefined' && SH.sense) SH.sense.add('feedback', make);
  if (typeof module !== 'undefined' && module.exports) module.exports = make;
})();
