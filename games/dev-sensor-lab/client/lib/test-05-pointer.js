// Sensor Lab, "Laser pointer": how well can people point at the TV with the top edge of the phone?
// Two taps in the corners teach it where the TV is. Then rings to hit with the dot (how close, how fast), a wave of the
// phone, and the two corners once more without the dot: that shows what is left of the calibration, so the drift.
(function () {
  'use strict';

  var CORNERS = [[0.12, 0.15], [0.88, 0.85]];
  var RINGS = [[0.72, 0.3], [0.25, 0.6], [0.5, 0.2], [0.8, 0.75], [0.15, 0.3], [0.6, 0.55], [0.3, 0.82], [0.5, 0.5]];
  var QUICK_RINGS = 4, HIT = 5;                  // a ring is hit within this many percent of the width: its radius
  var ENOUGH = 4, FEW = 3;                       // rings needed for 'good', and for any judgement at all
  var TIME = { long: 72000, quick: 45000 };     // ms from Start, only so that a phone laid aside comes to an end
  var RING_MS = 12000, CORNER_MS = 40000;         // for one ring; without a tap it counts as missed
  var LIVE = 100;
  var ROW_GAP = 13;                              // ms: a faster sensor is thinned out, or the server refuses the recording

  function r1(n) { return Math.round(n * 10) / 10; }
  function r2(n) { return n == null ? null : Math.round(n * 100) / 100; }
  function mean(list) { return list.reduce(function (a, b) { return a + b; }, 0) / list.length; }
  function middle(list) { return list.length ? list.slice().sort(function (a, b) { return a - b; })[Math.floor((list.length - 1) / 2)] : null; }
  /**
   * How far a shot is from its ring, in percent of the width of the picture. Beside the picture counts in full, not from
   * the edge; past 100 is only "somewhere else", so that one stray tap does not drown the others.
   */
  function missBy(p, ring) {
    var x = p.wallX == null ? p.x : p.wallX, y = p.wallY == null ? p.y : p.wallY;
    return Math.min(100, 100 * Math.hypot(x - ring[0], (y - ring[1]) * 9 / 16));
  }
  /** How much the dot trembles: the usual distance of [x, y] points from their own middle, in percent of the width. */
  function tremble(points) {
    if (points.length < 5) return null;
    var x = mean(points.map(function (p) { return p[0]; })), y = mean(points.map(function (p) { return p[1]; }));
    return 100 * Math.sqrt(mean(points.map(function (p) { return Math.pow(p[0] - x, 2) + Math.pow((p[1] - y) * 9 / 16, 2); })));
  }
  /**
   * The same two corners, pointed at without a dot before and after: [{ yaw, pitch }, ...] each, `ms` in between.
   * Sideways holds the drift and how exactly the person repeats himself. Up and down cannot drift (gravity), so it
   * holds only the second, and so does what the two corners differ by sideways. That makes three measures of how much
   * one repeat spreads; `unsure` is the 95% margin they give for the mean of two (Student's t for three: 3.18), so that
   * a phone without drift shows more than `unsure` in one test of twenty. Both in degrees a minute. Taken for granted:
   * people repeat themselves as well sideways as up and down.
   */
  function driftOf(before, after, ms) {
    var side = after.map(function (a, i) { return a.yaw - before[i].yaw; }), up = after.map(function (a, i) { return a.pitch - before[i].pitch; });
    var spread = Math.sqrt((up[0] * up[0] + up[1] * up[1] + Math.pow(side[0] - side[1], 2) / 2) / 3);
    return { drift: mean(side) / ms * 60000, unsure: 3.18 * spread / Math.SQRT2 / ms * 60000 };
  }

  /** What is worth telling from the shots [{ miss, tap, ms }] (null for a ring nobody shot at). */
  function score(shots) {
    var made = shots.filter(Boolean);
    if (!made.length) return { of: shots.length, hits: 0 };
    return {
      of: shots.length, hits: made.filter(function (s) { return s.miss <= HIT; }).length,
      miss: r1(mean(made.map(function (s) { return s.miss; }))), tap: r1(mean(made.map(function (s) { return s.tap; }))), seconds: r1(middle(made.map(function (s) { return s.ms; })) / 1000),
    };
  }

  async function run(lab) {
    var from, rows = [], steps = [], last = null, picture = { step: 'wait' }, text = '', drawnAt = 0, late = [], trail = [], angles = 0, firstAt = 0, lastAt = 0;
    var kept = { o: -1e9, m: -1e9 };              // when the last row of each kind was
    var tap = null;                              // the waiting target's own answer to a tap
    function show(now) {
      var t = performance.now();
      if (!now && t - drawnAt < LIVE) return;
      drawnAt = t;
      var at = picture.dot && p ? p.at() : null;
      lab.live(Object.assign({ text: text }, picture, at ? { x: at.x, y: at.y, on: at.on } : {}), true);
    }
    function keep(kind, t, values) {
      if (t - kept[kind] < ROW_GAP) return;
      kept[kind] = t;
      rows.push([kind, r2(t - from)].concat(values.map(r2)));
    }
    function say(words, go) { text = words; lab.say(words, go); show(true); }
    var p = null, plain = null;
    say('Your phone becomes a laser pointer. Hold it like a remote control: its top edge points at the TV. Look at the TV, not at the phone.', 'Start');
    await lab.go();
    try {
      await SH.sense.load('pointer');
      p = SH.sense.pointer(); plain = SH.sense.pointer({ fix: false });
      from = performance.now();
      lab.onOrient(function (e) {
        if (e.alpha == null || e.beta == null) return;
        var t = e.timeStamp;
        last = e; angles += 1; firstAt = firstAt || t; lastAt = t;
        late.push(performance.now() - t);
        keep('o', t, [e.alpha, e.beta, e.gamma]);
        p.orient(e); plain.orient(e);
        var at = p.at();
        if (at) { trail.push([t, at.wallX, at.wallY]); if (trail.length > 60) trail.shift(); }
        show(false);
      });
      lab.onMotion(function (e) {
        var a = e.acceleration || {}, g = e.accelerationIncludingGravity || {}, w = e.rotationRate || {};
        keep('m', e.timeStamp, [a.x, a.y, a.z, g.x, g.y, g.z, w.alpha, w.beta, w.gamma]);
      });
      say('Looking for the motion sensor. If the phone asks, allow it …');
      for (var i = 0; i < 100 && !last; i++) await lab.wait(100);
      if (!last) { lab.done({ error: 'no motion sensor, or it is not allowed' }); return; }

      from = performance.now(); rows = [];
      var end = from + (lab.quick ? TIME.quick : TIME.long);
      var pad = lab.area('sl-pointer-pad');
      pad.textContent = 'TAP';
      pad.addEventListener('pointerdown', function (e) { e.preventDefault(); if (tap) tap(e.timeStamp); });
      /** The time of the next tap, or null when it takes too long. */
      var next = async function (ms) {
        var left = Math.min(ms, end - performance.now());
        if (left <= 0) return null;
        try { return await Promise.race([new Promise(function (ok) { tap = ok; }), lab.wait(left).then(function () { return null; })]); } finally { tap = null; }
      };
      var aimed = function (kind, ring, t, at) { rows.push(['t', r2(t - from), kind, ring[0] * 100, ring[1] * 100, at ? r2(at.wallX * 100) : null, at ? r2(at.wallY * 100) : null]); };
      var step = function (id) { steps.push({ id: id, from: Math.round(performance.now() - from) }); };
      /** Where the phone itself pointed just before a tap, in degrees: the marks of a pointer without corrections. */
      var ray = function (t) {
        var o = rows.filter(function (r) { return r[0] === 'o' && r[1] <= t - from - 80 && r[1] >= t - from - 280; });
        if (!o.length) o = rows.filter(function (r) { return r[0] === 'o'; }).slice(-1);
        var yaw = o.map(function (r) { return sideways(r[2], r[3]); });
        return { yaw: yaw[0] + mean(yaw.map(function (y) { return turn(y - yaw[0]); })), pitch: mean(o.map(function (r) { return upwards(r[3]); })) };
      };

      // The two corners, at most twice
      var before = [], beforeAt = 0, good = false;
      step('corners');
      for (var again = 0; again < 2 && !good; again++) {
        p.forget(); plain.forget(); before = [];
        for (var c = 0; c < 2; c++) {
          picture = { step: 'aim', rx: CORNERS[c][0], ry: CORNERS[c][1] };
          say((again ? 'That did not fit. Once more: p' : 'P') + 'oint at the ring ' + (c ? 'at the bottom right' : 'at the top left') + ', then tap.');
          var t = await next(CORNER_MS);
          if (t === null) { lab.done({ error: 'no tap in the corner' }); return; }
          p.mark(CORNERS[c][0], CORNERS[c][1], t); good = plain.mark(CORNERS[c][0], CORNERS[c][1], t);
          before.push(ray(t)); aimed(0, CORNERS[c], t, null); beforeAt = t;
          await lab.wait(250);
        }
      }

      // The rings, with the dot
      var rings = lab.quick ? RINGS.slice(0, QUICK_RINGS) : RINGS, shots = [], shakes = [];
      step('rings');
      // Enough rings come before the corners at the end, for which the last five seconds are kept otherwise.
      for (var n = 0; n < rings.length && end - performance.now() > (n < ENOUGH ? 1500 : 5000); n++) {
        picture = { step: 'ring', dot: true, rx: rings[n][0], ry: rings[n][1], n: n + 1, of: rings.length, hits: score(shots).hits };
        say('Put the dot in the ring, then tap.');
        var shownAt = performance.now(), hit = await next(RING_MS);
        if (hit === null && performance.now() >= end) break;      // the test ran out of time, not the person
        if (hit === null) { shots.push(null); continue; }
        var at = p.shot(hit), there = p.at(), miss = missBy(at, rings[n]);
        shots.push({ miss: miss, tap: missBy(there, rings[n]), ms: hit - shownAt });
        aimed(1, rings[n], hit, at);
        shakes.push(tremble(trail.filter(function (q) { return q[0] > hit - 450 && q[0] <= hit - 80; }).map(function (q) { return [q[1], q[2]]; })));
        picture = Object.assign({}, picture, { sx: at.x, sy: at.y, good: miss <= HIT, hits: score(shots).hits });
        if (miss <= HIT && navigator.vibrate) navigator.vibrate(25);
        show(true);
        await lab.wait(300);
      }

      // Movement is what makes an angle slide away, so there has to be some before the corners come back
      if (!lab.quick && end - performance.now() > 9000) {
        step('wave');
        picture = { step: 'wave' };
        say('Wave the phone around for three seconds. Hold on tight!');
        await lab.wait(3200);
      }

      // The corners again, without the dot
      var after = [], blind = [], old = [], afterAt = 0;
      step('blind');
      for (var k = 0; k < 2 && end - performance.now() > 1500; k++) {
        picture = { step: 'blind', rx: CORNERS[k][0], ry: CORNERS[k][1] };
        say('Now without the dot: point at the ring ' + (k ? 'at the bottom right' : 'at the top left') + ', then tap.');
        var shot = await next(CORNER_MS);
        if (shot === null) break;
        var where = p.shot(shot);
        blind.push(missBy(where, CORNERS[k])); old.push(missBy(plain.shot(shot), CORNERS[k]));
        after.push(ray(shot)); aimed(2, CORNERS[k], shot, where); afterAt = shot;
        picture = Object.assign({}, picture, { sx: where.x, sy: where.y, good: blind[k] <= HIT });
        show(true);
        await lab.wait(300);
      }
      lab.area(null);
      picture = { step: 'wait' };
      say('Saving …');

      var result = score(shots), steadyIn = shakes.filter(function (s) { return s !== null; });
      if (steadyIn.length) result.tremble = Math.round(100 * middle(steadyIn)) / 100;
      result.planned = rings.length;
      result.fit = good;
      result.wide = r1(plain.wide());
      result.rate = lastAt > firstAt ? r1((angles - 1) / (lastAt - firstAt) * 1000) : 0;
      result.late = r1(middle(late));
      if (after.length === 2) {
        after.forEach(function (a, j) { a.yaw = before[j].yaw + turn(a.yaw - before[j].yaw); });
        var d = driftOf(before, after, afterAt - beforeAt);
        Object.assign(result, { blind: r1(mean(blind)), plain: r1(mean(old)), drift: r1(d.drift), unsure: r1(d.unsure), apart: r1((afterAt - beforeAt) / 1000) });
      }
      result.saved = await lab.save({ result: result, steps: steps, rows: rows, facts: { corners: { before: before, after: after }, shots: shots, blind: blind, plain: old } });
      lab.done(result);
    } finally {
      lab.onOrient(null); lab.onMotion(null);
      tap = null;
      if (!lab.stopped) lab.area(null);
    }
  }

  var RAD = Math.PI / 180;
  function turn(deg) { var a = ((deg % 360) + 360) % 360; return a > 180 ? a - 360 : a; }
  // The top edge of the phone in the room, as in the kit, which need not be there when a recording is read.
  function sideways(alpha, beta) { return Math.atan2(Math.sin(alpha * RAD) * Math.cos(beta * RAD), Math.cos(alpha * RAD) * Math.cos(beta * RAD)) / RAD; }
  function upwards(beta) { return Math.asin(Math.max(-1, Math.min(1, Math.sin(beta * RAD)))) / RAD; }

  function sum(r) {
    if (r.miss == null) return 'no ring was hit';
    return (r.of < FEW ? 'too few rings in the time, do it again: ' : '') + r.hits + ' of ' + r.of + ' rings, off by ' + r.miss + '% of the screen, ' + r.seconds + ' s a ring'
      + (r.blind == null ? '' : ' · without the dot off by ' + r.blind + '%, ' + (Math.abs(r.drift) > r.unsure ? 'drift ' + Math.abs(r.drift) : 'no clear drift: ' + Math.abs(r.drift)) + '° a minute (± ' + r.unsure + ')') + (r.saved === false ? ' · recording not saved' : '');
  }
  /**
   * With the dot, because games will show one. The ring is 10% of the width across: 12 cm on a 55 inch TV, a big button.
   * Shots scatter around the ring, and with a mean miss of 3% about 9 of 10 land in it: good, when it also takes under
   * 2 s. With 6% it is 4 of 10, and a button has to be twice as big: usable, in under 3.5 s. A button of 6 cm needs a
   * mean miss of 1.5%, whatever is said here. Under 30 readings a second the dot stutters, over 100 ms late it swims.
   * One or two rings are luck, so 'good' takes four and three is the least to judge by.
   * Drift: with a dot people steer against it, so only what is surely there counts (more than `unsure`). Over 10 degrees
   * a minute the middle is a third of the TV off after a minute, which no game that hides the dot or lets the phone rest
   * survives: at most usable. The same for 20% off without the dot, about 6 degrees, more than an unsteady hand. Over
   * 30 degrees a minute it is a whole TV: no.
   */
  function verdict(r) {
    if (r.error || r.miss == null || !(r.of >= FEW)) return 'no';
    var part = r.hits / r.of, slide = Math.abs(r.drift || 0) - (r.unsure || 0);
    if (r.miss > 6 || part < 0.5 || r.seconds > 3.5 || r.rate < 20 || r.late > 200 || slide > 30) return 'no';
    var good = r.of >= ENOUGH && r.miss <= 3 && part >= 0.8 && r.seconds <= 2 && r.rate >= 30 && r.fit;
    return good && !(r.late > 100 || r.blind > 20 || slide > 10) ? 'good' : 'usable';
  }

  // The picture on the TV fills the whole screen, so that percent of the picture is percent of the TV, and people who do
  // this test at the same time share it, each with an own colour. They get the same rings, so that phones can be compared;
  // a ring is then cut in pieces, and everybody has other pieces of the circle, so that all colours are seen. Next to somebody with another test it is a small box,
  // and then `wide` in the result is small too. The layers only move with transform, which a TV does cheaply.
  var STYLE = '<style>'
    + '.sl-live-pointer{flex:1 1 0;min-width:0;max-width:calc((72vh - 60px)*16/9)}'
    + '.sl-pointer-tv{position:relative;aspect-ratio:16/9;width:100%;border-radius:18px;background:#0b1530;overflow:hidden;container-type:inline-size}'
    + '.sl-pointer-full{position:fixed;inset:0;z-index:60;aspect-ratio:auto;border-radius:0}.sl-pointer-over{background:none}'
    + '.sl-pointer-tv>div{position:absolute;inset:0}.sl-pointer-tv>div[hidden]{display:none}'
    + '.sl-pointer-tv i{position:absolute;left:0;top:0;border-radius:50%;transform:translate(-50%,-50%);aspect-ratio:1;box-sizing:border-box}'
    + '.sl-pointer-ring i{width:10%;border:.5cqw solid var(--c)}.sl-pointer-ring i+i{width:1.2%;border:0;background:var(--c)}'
    + '.sl-pointer-dot{transition:transform .1s linear}.sl-pointer-dot i{width:2.8%;background:var(--c);border:.3cqw solid #fff}'
    + '.sl-pointer-shot i{width:2.2%;border:.4cqw solid #fb7185}.sl-pointer-shot.sl-pointer-good i{border-color:#4ade80;background:#4ade80}'
    + '.sl-pointer-tv>.sl-pointer-text{inset:auto 2% auto 2%;font-size:2.4cqw;line-height:1.2;font-weight:800;text-align:center;color:#fff}'
    + '.sl-pointer-tv>.sl-pointer-text b{color:var(--c)}'
    + '.sl-pointer-tv>.sl-pointer-mid{inset:0 12%;display:grid;place-content:center;font-size:4cqw}'
    + '</style>';
  function tvHtml() {
    return STYLE + '<div class="sl-pointer-tv"><div class="sl-pointer-ring" hidden><i></i><i></i></div>'
      + '<div class="sl-pointer-shot" hidden><i></i></div><div class="sl-pointer-dot" hidden><i></i></div><div class="sl-pointer-text"></div></div>';
  }
  function put(layer, x, y) {
    layer.hidden = x == null;
    if (x != null) layer.style.transform = 'translate(' + (x * 100).toFixed(2) + '%,' + (y * 100).toFixed(2) + '%)';
  }
  function tv(box, live) {
    var words = box.querySelector('.sl-pointer-text');
    if (!live.step) { if (!words.textContent) words.textContent = live.text || ''; return; }      // only new words: they come again with the picture
    var i = Number(box.dataset.i) || 0, tests = box.parentNode ? Array.prototype.slice.call(box.parentNode.querySelectorAll('.sl-live-one')) : [];
    var full = tests.every(function (t) { return t.classList.contains('sl-live-pointer'); }), alone = tests.length < 2;
    var frame = box.querySelector('.sl-pointer-tv'), shot = box.querySelector('.sl-pointer-shot'), mid = !live.rx && alone;
    frame.classList.toggle('sl-pointer-full', full);
    frame.classList.toggle('sl-pointer-over', full && i > 0);
    // One person's words are at the top; more people get a line each, at the top and at the bottom in turn.
    words.classList.toggle('sl-pointer-mid', mid);
    var row = 2 + (full ? Math.floor(i / 2) * 6 : 0) + '%';
    words.style.top = mid || (full && i % 2) ? '' : row;
    words.style.bottom = !mid && full && i % 2 ? row : '';
    words.textContent = (live.text || '') + (live.of ? ' ' + live.hits + ' hit, ' + live.n + ' of ' + live.of : '');
    if (full && !alone) words.prepend(Object.assign(document.createElement('b'), { textContent: box.querySelector('.sl-live-head').textContent + ': ' }));
    var ring = box.querySelector('.sl-pointer-ring'), part = 120 / tests.length;
    var pieces = full && !alone ? 'repeating-conic-gradient(from ' + i * part + 'deg,#000 0 ' + part + 'deg,transparent 0 120deg)' : '';
    ring.querySelectorAll('i').forEach(function (e) { e.style.webkitMaskImage = e.style.maskImage = pieces; });
    put(ring, live.rx, live.ry);
    put(box.querySelector('.sl-pointer-dot'), live.x, live.y);
    put(shot, live.sx, live.sy);
    shot.classList.toggle('sl-pointer-good', !!live.good);
  }

  var test = { id: 'pointer', name: 'Laser pointer', icon: '🔦', quick: true, run: run, sum: sum, verdict: verdict, tvHtml: tvHtml, tv: tv, parts: { missBy: missBy, tremble: tremble, driftOf: driftOf, score: score, sideways: sideways } };
  if (typeof SH !== 'undefined' && SH.controlTests) SH.controlTests.labTest(test);
  if (typeof module !== 'undefined' && module.exports) module.exports = test;
})();
