// Sensor Lab, "Tilt and turn": the phone as a steering wheel, tilted two ways, and turned like a dial.
// The TV moves a yellow mark along a path, the person follows it, and the difference is measured in degrees
// and milliseconds. It also asks which of the browser's sensors is the better source, and looks for jumps.
(function () {
  'use strict';

  var HOLD = 'Hold the phone sideways in front of you with both hands, like a steering wheel. Keep it still …';
  // s: seconds, quick: seconds in "Test my phone" (0 is left out), set: getting ready, centre: a new middle position.
  // The wheel needs one too: the kit's own first middle is often taken while the person is still reading.
  var PARTS = [
    { id: 'wheel', s: 10, quick: 6.5, picture: '🚗', title: 'Steer', set: 'Look at the TV. Hold the wheel straight, then follow the yellow mark', now: 'Steer! Follow the yellow mark', centre: true },
    { id: 'tilt', s: 10, quick: 6.5, picture: '🔮', title: 'Tilt', set: 'Look at the TV. Tilt left, right, away from you and towards you, and keep your ball on the yellow one', now: 'Tilt! Keep your ball on the yellow one' },
    { id: 'dial', s: 8, quick: 0, picture: '🎛️', title: 'Turn a dial', set: 'Look at the TV. Hold the phone flat, screen up, and turn it like a dial after the yellow mark', now: 'Turn it flat, like a dial. Follow the yellow mark', centre: true },
    { id: 'nod', s: 5, quick: 0, picture: '🪞', title: 'Nod', set: 'Hold it sideways, straight up like a mirror. Tip it towards you and away again, a few times', now: 'Tip it towards you and away again, a few times', centre: true },
  ];
  var SET_MS = 2000, QUICK_SET_MS = 1400, REST_MS = 3000, QUICK_REST_MS = 2000;
  var SETTLE_MS = 1200;            // finding the mark at the start is not following it
  var JUMP = 6;                    // degrees more between two readings than the phone can have turned
  var FASTEST = 800;               // degrees a second: nobody turns a phone faster while following a mark
  var GYRO_MS = 200;               // an angle may come this much later than the gyro that explains it
  var FIELD = 28;                  // degrees from the middle to the edge of the tilt picture
  var MAX_ROWS = 12000;             // what the server keeps

  var r1 = function (n) { return Math.round(n * 10) / 10; }, r2 = function (n) { return Math.round(n * 100) / 100; };
  function wave(t, size, hz, from) { return size * Math.sin(2 * Math.PI * hz * t + (from || 0)); }

  /** Where the mark is, in degrees, `ms` into a part: [turn] or [right, forward]. The TV and the phone both work it out. */
  function path(part, ms) {
    var t = Math.max(0, ms) / 1000, soft = Math.min(1, t / 1.5);
    if (part === 'wheel') return [soft * (wave(t, 32, 0.16) + wave(t, 14, 0.37, 1)), 0];
    if (part === 'tilt') return [soft * (wave(t, 13, 0.17) + wave(t, 6, 0.39, 2)), soft * (wave(t, 11, 0.13, 1.5) + wave(t, 5, 0.33))];
    if (part === 'dial') return [soft * (wave(t, 70, 0.1) + wave(t, 20, 0.27)), 0];
    return [0, 0];
  }

  function middle(list) { return list.length ? list.slice().sort(function (a, b) { return a - b; })[Math.floor(list.length / 2)] : null; }
  function rate(times) { return times.length > 2 && times[times.length - 1] > times[0] ? r1((times.length - 1) / (times[times.length - 1] - times[0]) * 1000) : 0; }
  /** The fine trembling in a signal, in its own units: what is left when position and even movement are taken away. */
  function tremble(list) {
    var sum = 0;
    for (var i = 2; i < list.length; i++) sum += Math.pow(list[i] - 2 * list[i - 1] + list[i - 2], 2);
    return list.length > 10 ? r2(Math.sqrt(sum / (list.length - 2) / 6)) : null;
  }

  /**
   * Counts jumps of the control. The angles cannot be their own witness: when they leap, the phone seems to have turned.
   * So the gyro says how far it can have turned, and without a gyro what a hand can do. There and back is one jump.
   */
  function jumpCounter() {
    var spins = [], was = null, last = -1e9, j = { count: 0, worst: 0 };
    j.gyro = function (w, ms) {
      if (!w || w.alpha == null || w.gamma == null) return;
      spins.push([ms, Math.hypot(w.alpha, w.beta || 0, w.gamma)]);
      while (spins[0][0] < ms - 2 * GYRO_MS) spins.shift();
    };
    /** raw: the control without smoothing, { turn, right, forward }. */
    j.angle = function (raw, ms) {
      var now = [raw.turn, raw.right, raw.forward], before = was;
      was = { at: ms, v: now };
      if (!before) return;
      var near = spins.filter(function (g) { return g[0] >= before.at - GYRO_MS; });
      var speed = near.reduce(function (most, g) { return Math.max(most, g[1]); }, near.length ? 0 : FASTEST);
      var step = Math.max.apply(null, now.map(function (v, i) { return Math.abs(v - before.v[i]); }));
      var more = step - Math.min(FASTEST, speed) * (ms - before.at) / 1000;
      j.worst = Math.max(j.worst, more);
      if (more <= JUMP) return;
      if (ms - last > 250) j.count += 1;
      last = ms;
    };
    /** After a new middle the numbers start again. */
    j.again = function () { was = null; };
    return j;
  }

  /** How well the hand followed: rows are [ms into the part, target x, target y, hand x, hand y]. */
  function followed(follow, id, rows) {
    var kept = rows.filter(function (r) { return r[0] >= SETTLE_MS; });
    var one = function (i) {
      return follow(rows.map(function (r) { return [r[0], r[1 + i]]; }), kept.map(function (r) { return [r[0], r[3 + i]]; }), -100, 700, 10);
    };
    var a = one(0), b = id === 'tilt' ? one(1) : null;
    if (!a || (id === 'tilt' && !b)) return null;
    if (!b) return { lag: Math.round(a.lag), agree: r2(a.agree), error: r1(a.error), off: r1(a.off) };
    return { lag: Math.round((a.lag + b.lag) / 2), agree: r2(Math.min(a.agree, b.agree)), error: r1(Math.hypot(a.error, b.error)), off: r1(Math.hypot(a.off, b.off)) };
  }

  /** Turning speeds [ms, degrees a second] from poses [ms, pose], whatever each source calls north. */
  function speeds(turned, poses) {
    var out = [], a = poses[0];
    poses.forEach(function (b) {
      if (b[0] - a[0] < 12) return;             // readings in a bunch
      if (b[0] - a[0] < 150) { var w = turned(a[1], b[1]); out.push([(a[0] + b[0]) / 2, Math.hypot(w[0], w[1], w[2]) / (b[0] - a[0]) * 1000]); }
      a = b;
    });
    return out;
  }

  // May a game be steered with this? Following a moving mark is harder than most games ask for, and part of the lag
  // is the person and the TV. 5 degrees is a tenth of a steering wheel with full lock at 50, 4 a seventh of the tilt
  // field: a wide road or a big ball. 250 ms is what following with the eyes, the network and a TV usually cost together,
  // so more than that is a delay one feels. Smoothing may add one reading (17 ms). A jump throws a car off the road.
  // wheel, tilt and dial are without the delay, because the delay is judged by itself.
  // The dial has nothing but the sensor's own north to hold on to, so it is the one that drifts. 8 degrees is a tenth
  // of its path and a quarter of a step on a dial with twelve. A bad dial still leaves a wheel and a tilt: 'usable'.
  // First guesses: real recordings must confirm them.
  var DIAL_GOOD = 8, FOLLOWED = 0.7;
  /**
   * Why this run says nothing about the phone, or null. Then there is no verdict: the phone gets no "no" for a mark that
   * nobody followed. What the phone did wrong itself, few readings or jumps, comes first and does count.
   */
  function untold(r) {
    if (r.silent > 5) return 'the readings stopped halfway: keep this page open and try again';     // more than half a second
    return r.rate >= 25 && !(r.jumps > 2) && !(r.agree >= FOLLOWED) ? 'the mark was not followed: try again' : null;
  }
  function verdict(r) {
    if (!r || r.error || !r.rate) return 'no';
    var good = !r.dialmissed && (r.dial == null || r.dial <= DIAL_GOOD) && r.rate >= 45 && !r.jumps && r.adds <= 20 && r.wheel <= 5 && r.tilt <= 4 && r.lag <= 250 && r.agree >= 0.9;
    if (good) return 'good';
    return r.rate >= 25 && r.jumps <= 2 && r.wheel <= 10 && r.tilt <= 8 && r.lag <= 450 && r.agree >= FOLLOWED ? 'usable' : 'no';
  }
  function sum(r) {
    if (r.error) return r.error;
    if (r.agree < FOLLOWED) return r.rate + ' readings a second · ' + r.jumps + ' jumps · the mark was not followed';
    var out = ['without the delay the wheel is off by ' + r.wheel + '°, the tilt by ' + r.tilt + '°' +
      (r.dialmissed ? ', the dial was not followed' : r.dial == null ? '' : ', the dial by ' + r.dial + '°' + (r.dial > DIAL_GOOD ? ' (too much)' : ''))];
    out.push(r.lag + ' ms behind the mark' + (r.wheeloff == null ? '' : ', and with that the wheel is off by ' + r.wheeloff + '°'));
    out.push(r.jumps ? r.jumps + (r.jumps === 1 ? ' jump' : ' jumps') : 'no jumps');
    if (r.saved === false) out.push('not saved');
    return out.join(' · ');
  }

  /** One of the browser's newer sensors, kept beside the usual events. Empty when it is missing or refused. */
  function newer(name) {
    var s = null, out = { list: [], problem: typeof window[name] === 'function' ? null : 'missing', stop: function () { try { if (s) s.stop(); } catch { /* it never started */ } } };
    if (out.problem) return out;
    try {
      s = new window[name]({ frequency: 60 });
      s.onreading = function () { var v = s.quaternion || [s.x, s.y, s.z]; if (v[0] != null) out.list.push({ t: s.timestamp || performance.now(), now: performance.now(), v: Array.prototype.slice.call(v) }); };
      s.onerror = function (e) { out.problem = (e.error && e.error.name) || 'error'; };
      s.start();
    } catch (err) { out.problem = err.name || 'error'; }
    return out;
  }

  /** The usual angle beside a newer sensor: rate, age on arrival, trembling at rest, and which one is behind. */
  function compare(tilt, events, other, restEnd) {
    var P = tilt.parts, asPose = function (list) { return list.map(function (r) { return [r.now, r.q]; }); };
    var calm = function (list) {
      var ups = list.filter(function (r) { return r.now < restEnd; }).map(function (r) { return P.upOf(r.q); });
      var all = [0, 1].map(function (i) { return tremble(ups.map(function (u) { return u[i] * 57.3; })); });
      return all[0] == null ? null : r2(Math.hypot(all[0], all[1]));
    };
    var facts = function (list) { return { rate: rate(list.map(function (r) { return r.now; })), age: list.length ? r1(middle(list.map(function (r) { return r.now - r.t; }))) : null, trembles: calm(list) }; };
    var out = { deviceorientation: facts(events) };
    if (other.problem || !other.list.length) out.RelativeOrientationSensor = { problem: other.problem || 'silent' };
    else {
      var theirs = other.list.map(function (r) { return { t: r.t, now: r.now, q: r.v }; });
      out.RelativeOrientationSensor = facts(theirs);
      var both = tilt.follow(speeds(P.turned, asPose(theirs)), speeds(P.turned, asPose(events)), -100, 100, 2);
      if (both && both.agree > 0.85) { out.behind = both.lag; out.agree = r2(both.agree); }    // ms the usual angle comes later
    }
    return out;
  }

  async function run(lab) {
    lab.say('Follow a mark on the TV by turning and tilting the phone. About ' + (lab.quick ? 20 : 45) + ' seconds.', 'Start');
    await lab.go();
    var sense = await SH.sense.load('tilt'), kit = sense.tilt, P = kit.parts, tilt = kit();
    var from = performance.now(), rows = [], doing = false, steps = [], events = [], times = [], moves = 0, raws = [], smooths = [];
    var was = null, jumps = jumpCounter(), silent = 0, flips = 0, wraps = 0, following = false;      // jumps count while a mark is followed, not while the grip changes
    var step = function (id) { steps.push({ id: id, from: Math.round(performance.now() - from) }); };
    var middleHere = function () { tilt.centre(); jumps.again(); };

    lab.onOrient(function (e) {
      if (e.beta == null || e.gamma == null) return;
      var t = e.timeStamp, now = performance.now(), q = P.poseOf(e);
      tilt.orient(e, t); times.push(t);
      events.push({ t: t, now: now, q: q });
      if (doing) rows.push(['o', t - from, e.alpha, e.beta, e.gamma, now - t]);
      var c = tilt.now(t), raw = tilt.raw;
      if (!c.ready) return;
      raws.push([t, raw.turn, raw.right, raw.forward]); smooths.push([t, c.turn, c.right, c.forward]);
      if (following) jumps.angle(raw, t);
      if (was) {                    // what the control has to survive: the browser's own angles leaping while the phone hardly turned
        var w = P.turned(was.q, q), leap = Math.abs(e.alpha - was.alpha);
        if (leap > 300) wraps += 1;
        else if (Math.hypot(w[0], w[1], w[2]) < 45 && (leap > 90 || Math.abs(e.gamma - was.gamma) > 90)) flips += 1;
      }
      was = { q: q, alpha: e.alpha, gamma: e.gamma };
    });
    lab.onMotion(function (e) {
      tilt.move(e, e.timeStamp); jumps.gyro(e.rotationRate, e.timeStamp); moves += 1;
      var g = e.accelerationIncludingGravity || {}, w = e.rotationRate || {};
      if (doing) rows.push(['m', e.timeStamp - from, g.x, g.y, g.z, w.alpha, w.beta, w.gamma]);
    });
    var pose = newer('RelativeOrientationSensor'), gravity = newer('GravitySensor'), compared = null;
    var facts = { follow: {} };
    try {
      await lab.ready({ picture: '🎡', title: 'Hold it like a steering wheel', how: 'Sideways in front of you, with both hands. Look at the TV and keep it still' });
      doing = true; raws.length = smooths.length = 0;
      lab.say(HOLD);
      step('still');
      await lab.wait(lab.quick ? QUICK_REST_MS : REST_MS);
      if (!times.length) { lab.done({ error: 'no motion sensor, or it was not allowed' }); return; }
      facts.itself = tilt.now().ready;                        // did it find the middle without help?
      if (!facts.itself) middleHere();
      var restEnd = performance.now();
      facts.rest = { raw: tremble(raws.map(function (r) { return r[2]; })), smooth: tremble(smooths.map(function (r) { return r[2]; })) };

      for (var i = 0; i < PARTS.length; i++) {
        var part = PARTS[i], ms = (lab.quick ? part.quick : part.s) * 1000;
        if (!ms) continue;
        doing = false;
        await lab.ready({ n: i + 1, of: PARTS.length, picture: part.picture, title: part.title, how: part.set });
        doing = true;
        lab.say(part.set);
        await lab.wait(lab.quick ? QUICK_SET_MS : SET_MS);
        if (part.centre) middleHere();
        step(part.id);
        lab.say(part.now);
        var begin = performance.now(), seen = [];
        jumps.again(); following = true;
        for (;;) {
          var at = performance.now() - begin;
          if (at >= ms) break;
          var c = tilt.now(), goal = path(part.id, at), two = part.id === 'tilt' || part.id === 'nod';
          if (!c.live && part.id !== 'nod') silent += 1;
          var hand = two ? [c.right, c.forward] : [c.turn, 0], speed = two ? [c.speed.right, c.speed.forward] : [c.speed.turn, 0];
          seen.push([at, goal[0], goal[1], hand[0], hand[1]]);
          rows.push(['t', begin + at - from, i, goal[0], goal[1], hand[0], hand[1]]);
          lab.live({ text: part.now, part: part.id, at: at, x: hand[0], y: hand[1], sx: speed[0], sy: speed[1], left: Math.ceil((ms - at) / 1000) }, true);
          lab.big(Math.ceil((ms - at) / 1000));
          await lab.wait(100);
        }
        following = false;
        lab.big(null);
        if (part.id !== 'nod') facts.follow[part.id] = followed(kit.follow, part.id, seen);
        if (!compared) {                                      // the newer sensors only help to compare: off again
          pose.stop(); gravity.stop();
          compared = compare(kit, events, pose, restEnd);
          compared.GravitySensor = gravity.problem ? { problem: gravity.problem } : { rate: rate(gravity.list.map(function (r) { return r.now; })), age: gravity.list.length ? r1(middle(gravity.list.map(function (r) { return r.now - r.t; }))) : null };
          pose.list.forEach(function (r) { rows.push(['q', r.t - from].concat(r.v.map(function (v) { return v * 1000; }), r.now - r.t)); });
          gravity.list.forEach(function (r) { rows.push(['g', r.t - from].concat(r.v, r.now - r.t)); });
        }
      }
    } finally { pose.stop(); gravity.stop(); lab.onOrient(null); lab.onMotion(null); lab.big(null); }

    lab.say('Saving …');
    var f = facts.follow, dialled = f.dial && f.dial.agree >= FOLLOWED, all = [f.wheel, f.tilt].concat(dialled ? f.dial : []).filter(Boolean);
    var added = [1, 2, 3].map(function (k) { return kit.follow(raws.map(function (r) { return [r[0], r[k]]; }), smooths.map(function (r) { return [r[0], r[k]]; }), -60, 120, 2); }).filter(Boolean);
    Object.assign(facts, { sources: compared, motion: r1(moves / (performance.now() - from) * 1000), flips: flips, wraps: wraps, worst: r1(jumps.worst) });
    var result = {
      rate: rate(times), trembles: facts.rest.smooth, adds: added.length ? Math.max(0, middle(added.map(function (a) { return a.lag; }))) : 0,
      wheel: f.wheel ? f.wheel.error : 99, tilt: f.tilt ? f.tilt.error : 99, lag: all.length ? middle(all.map(function (a) { return a.lag; })) : 999,
      agree: f.wheel && f.tilt ? Math.min.apply(null, all.map(function (a) { return a.agree; })) : 0,
      flips: flips + wraps, jumps: jumps.count, silent: silent,
    };
    if (f.wheel) result.wheeloff = f.wheel.off;
    // A dial that does not look like the mark's path: the person or the phone, nobody can tell. Never 'good', and no number.
    if (dialled) result.dial = f.dial.error; else if (!lab.quick) result.dialmissed = true;
    if (compared && compared.behind != null) result.behind = compared.behind;
    var why = untold(result);
    if (why) result.error = why; else result.verdict = verdict(result);
    rows.sort(function (a, b) { return a[1] - b[1]; });
    result.saved = await lab.save({ result: result, facts: facts, steps: steps, rows: rows.slice(0, MAX_ROWS) });
    lab.done(result);
  }

  // ---- The picture on the TV: degrees are drawn as they are, so the wheel on the TV stands like the phone ----
  function tvHtml() {
    var ticks = '';
    for (var a = -90; a <= 90; a += 15) ticks += '<line x1="0" y1="-88" x2="0" y2="' + (a % 45 ? -83 : -78) + '" transform="rotate(' + a + ')"/>';
    return '<style>.sl-tilt{display:flex;flex-direction:column;align-items:center;gap:6px;width:min(100%,86vw)}' +
      '.sl-tilt-text{font-size:clamp(1.3rem,3.6vh,2.4rem);font-weight:800;color:#fff;text-align:center;line-height:1.2;min-height:2.4em;max-width:24em;display:grid;place-items:center}' +
      '.sl-tilt svg{height:min(50vh,40vw);width:auto;overflow:visible}.sl-tilt [data-of]{display:none}' +
      '.sl-tilt[data-part=wheel] [data-of~=wheel],.sl-tilt[data-part=dial] [data-of~=dial],.sl-tilt[data-part=tilt] [data-of~=tilt],.sl-tilt[data-part=nod] [data-of~=nod],.sl-tilt[data-part=""] [data-of~=rest]{display:inline}</style>' +
      '<div class="sl-tilt" data-part=""><div class="sl-tilt-text"></div><svg viewBox="-104 -104 208 208" aria-hidden="true">' +
      '<g data-of="wheel dial"><circle r="88" fill="#13234a" stroke="#33498a" stroke-width="4"/><g stroke="#b6c4e6" stroke-width="2.5">' + ticks + '</g>' +
      '<g class="sl-tilt-goal"><path d="M0-76L13-52H-13Z" fill="#facc15"/><path d="M0-102L11-90H-11Z" fill="#facc15" transform="rotate(180 0 -95)"/></g></g>' +
      '<g data-of="wheel"><g class="sl-tilt-hand" fill="none" stroke="var(--c)" stroke-width="9" stroke-linecap="round"><circle r="42"/><path d="M-42 0H42M0 0V42"/><path d="M0-42V-50" stroke="#fff"/></g></g>' +
      '<g data-of="dial"><g class="sl-tilt-hand"><circle r="46" fill="var(--c)"/><path d="M0-46V-14" stroke="#0f172a" stroke-width="9" stroke-linecap="round"/></g></g>' +
      '<g data-of="tilt"><rect x="-100" y="-100" width="200" height="200" rx="22" fill="#13234a" stroke="#33498a" stroke-width="4"/><path d="M-100 0H100M0-100V100" stroke="#33498a" stroke-width="2"/>' +
      '<circle class="sl-tilt-spot" r="19" fill="none" stroke="#facc15" stroke-width="7"/><circle class="sl-tilt-ball" r="12" fill="var(--c)" stroke="#fff" stroke-width="3"/></g>' +
      '<g data-of="nod"><path d="M-70 62H70" stroke="#33498a" stroke-width="5" stroke-linecap="round"/><g class="sl-tilt-nod"><rect x="-7" y="-80" width="14" height="140" rx="6" fill="#0b1530" stroke="var(--c)" stroke-width="5"/></g></g>' +
      '<g data-of="rest"><rect x="-84" y="-44" width="168" height="88" rx="15" fill="#13234a" stroke="var(--c)" stroke-width="6"/><path d="M-22-9V9M22-9V9" stroke="#facc15" stroke-width="8" stroke-linecap="round"/></g>' +
      '</svg></div>';
  }

  var scenes = typeof WeakMap === 'undefined' ? null : new WeakMap();
  /** Messages come ten times a second. The mark follows the same path by the TV's own clock, the hand glides between them. */
  function tv(box, live) {
    var s = scenes.get(box), now = performance.now(), one = box.querySelector('.sl-tilt');
    if (!one) return;
    if (!s) { s = { part: '', x: 0, y: 0 }; scenes.set(box, s); }
    var part = live.part || '';
    one.querySelector('.sl-tilt-text').textContent = live.text || '';
    if (part !== s.part) { s.part = part; s.ahead = -Infinity; s.x = live.x || 0; s.y = live.y || 0; one.dataset.part = part; }
    if (!part) return;
    s.ahead = Math.max(s.ahead, live.at - now);        // the message that was quickest here has the best clock
    s.live = live; s.got = now;
    if (!s.going) { s.going = true; s.drawn = now; requestAnimationFrame(function () { draw(box, one, s); }); }
  }
  function draw(box, one, s) {
    if (!box.isConnected || !s.part) { s.going = false; return; }
    var now = performance.now(), age = Math.min(150, now - s.got) / 1000, k = 1 - Math.exp(-(now - s.drawn) / 40), goal = path(s.part, now + s.ahead);
    s.drawn = now;
    s.x += (s.live.x + (s.live.sx || 0) * age - s.x) * k;
    s.y += (s.live.y + (s.live.sy || 0) * age - s.y) * k;
    var put = function (cls, how) { one.querySelectorAll(cls).forEach(function (n) { n.setAttribute('transform', how); }); };
    var place = function (x, y) { var c = function (v) { return Math.max(-88, Math.min(88, v / FIELD * 100)).toFixed(1); }; return 'translate(' + c(x) + ' ' + c(-y) + ')'; };
    if (s.part === 'tilt') { put('.sl-tilt-spot', place(goal[0], goal[1])); put('.sl-tilt-ball', place(s.x, s.y)); }
    else if (s.part === 'nod') put('.sl-tilt-nod', 'rotate(' + s.y.toFixed(1) + ' 0 60)');
    else { put('.sl-tilt-goal', 'rotate(' + goal[0].toFixed(1) + ')'); put('.sl-tilt-hand', 'rotate(' + s.x.toFixed(1) + ')'); }
    requestAnimationFrame(function () { draw(box, one, s); });
  }

  var test = { id: 'tilt', name: 'Tilt and turn', icon: '🎡', quick: true, run: run, sum: sum, verdict: verdict, tvHtml: tvHtml, tv: tv, parts: { path: path, followed: followed, jumpCounter: jumpCounter, untold: untold, tremble: tremble, compare: compare, PARTS: PARTS } };
  if (typeof SH !== 'undefined' && SH.controlTests) SH.controlTests.labTest(test);
  if (typeof module !== 'undefined' && module.exports) module.exports = test;
})();
