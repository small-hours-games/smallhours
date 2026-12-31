// Sensor Lab, "Place in the room": does the phone know where it is, in metres, with its camera (WebXR AR)?
// The edge of a table is the ruler: the phone touches it, goes for a walk, crouches and swings, and touches it again.
// What the phone then says it moved is drift. Touching the edge twice without a walk shows how exactly a hand can do it.
(function () {
  'use strict';

  var TIME = { long: 40000, quick: 19000 };      // ms from the moment the camera runs; what is not done by then is left out
  var LAST = 9000;                               // kept for the walk back to the table
  var LIVE = 100, MAX_ROWS = 7900, MAX_MOTIONS = 4800;      // a quick motion sensor must leave room for the places
  var CROUCHES = 2, SWINGS = 3;
  var TAP = [500, 100];                          // ms before a tap: a finger on its way down already moves the phone
  var AGO = { from: -60, to: 1000, step: 5 };    // ms: how late a place may be against the gyro
  var FIT = 0.7;                                 // under this the turning of the places is not that of the phone
  var HOLE = 250;                                // ms without a new place, though the phone never said it was lost: frozen
  var MOVED = 20;                                // degrees in all: a hand that looks around turns the phone far more, one that rests less
  var AWAY = 1.2, WALKED = 1, STAYED = 600;     // metres: how far to go, and how far it must have been, for STAYED ms, to count as a walk

  function r1(n) { return Math.round(n * 10) / 10; }
  function r2(n) { return n == null ? null : Math.round(n * 100) / 100; }
  function middle(list) { return list.length ? list.slice().sort(function (a, b) { return a - b; })[Math.floor(list.length / 2)] : null; }
  function mean(list) { return list.reduce(function (a, b) { return a + b; }, 0) / list.length; }
  function apart(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); }

  // Rows: ['x', ms, x, y, z (cm, the room's own axes, y up), qx, qy, qz, qw (times 1000)] for every new place,
  // ['l', ms, 1 or 0] when the place is lost and found again, ['m', ms, acceleration x y z, turning x y z].
  function places(rows) { return rows.filter(function (r) { return r[0] === 'x'; }); }

  /** Where the phone was just before a tap (cm), and how much it trembled there (mm). Null without a place. */
  function mark(rows, t) {
    var near = places(rows).filter(function (r) { return r[1] >= t - TAP[0] && r[1] <= t - TAP[1]; });
    if (near.length < 3) return null;
    var at = [2, 3, 4].map(function (i) { return middle(near.map(function (r) { return r[i]; })); });
    return { at: at, tremble: r1(10 * Math.sqrt(mean(near.map(function (r) { return Math.pow(apart(r.slice(2, 5), at), 2); })))) };
  }

  /** Lost places between two times: how often, and the share of the time. */
  function lost(rows, from, to) {
    var since = null, times = 0, ms = 0;
    rows.forEach(function (r) {
      if (r[0] !== 'l' || r[1] > to) return;
      if (r[2]) { if (since === null) since = Math.max(from, r[1]); }
      else if (since !== null) { if (r[1] > from) { ms += r[1] - since; times += 1; } since = null; }
    });
    if (since !== null) { ms += to - since; times += 1; }
    return { times: times, share: to > from ? ms / (to - from) : 0 };
  }

  /** The share of the time in holes without a new place, though the phone did not say that it was lost. */
  function frozen(rows, from, to) {
    var ms = 0, before = from;
    places(rows).map(function (r) { return r[1]; }).filter(function (t) { return t > from && t < to; }).concat(to).forEach(function (t) {
      var hole = (t - before) * (1 - lost(rows, before, t).share);
      if (hole >= HOLE) ms += hole;
      before = t;
    });
    return to > from ? ms / (to - from) : 0;
  }

  /** How far (cm, over the floor) the phone went from a spot and stayed for a moment: a swing at the table is no walk. */
  function farFrom(rows, at) {
    var p = places(rows).map(function (r) { return [r[1], Math.hypot(r[2] - at[0], r[4] - at[2])]; }), far = 0;
    for (var i = 0; i < p.length; i++) {
      var least = p[i][1], j = i;
      while (j < p.length && p[j][0] - p[i][0] < STAYED && least > far) { least = Math.min(least, p[j][1]); j++; }
      if (j < p.length && least > far) far = least;
    }
    return far;
  }

  /** Steps of more than 3 cm that stand out from the ones around them: the phone corrected its map, nobody moved like that. */
  function jumps(rows) {
    var p = places(rows), found = [], speed = function (i) { return apart(p[i].slice(2, 5), p[i - 1].slice(2, 5)) / Math.max(1, p[i][1] - p[i - 1][1]); };
    for (var i = 2; i < p.length - 1; i++) {
      if (p[i + 1][1] - p[i - 2][1] > 300) continue;                                  // it was lost in between
      var step = apart(p[i].slice(2, 5), p[i - 1].slice(2, 5));
      // Longer and faster than its neighbours: a skipped picture only makes a step longer, an uneven clock only faster.
      var beside = Math.max(apart(p[i - 1].slice(2, 5), p[i - 2].slice(2, 5)), apart(p[i + 1].slice(2, 5), p[i].slice(2, 5)));
      if (step > 3 && step > 4 * beside && speed(i) > 4 * Math.max(speed(i - 1), speed(i + 1))) found.push({ t: p[i][1], cm: r1(step) });
    }
    return found;
  }

  /**
   * How late the places are: the turning speed they show, moved in time until it fits the gyro best. `fit` is how well
   * (1 is the same). Null when the phone turned too little to tell. How the two sensors' axes lie does not matter.
   */
  function behind(rows) {
    var p = places(rows), gyro = rows.filter(function (r) { return r[0] === 'm' && r[5] != null; }).map(function (r) { return [r[1], Math.hypot(r[5], r[6], r[7])]; });
    if (p.length < 30 || gyro.length < 60) return null;
    var sums = [0];                                                                   // degrees turned since the start
    for (var i = 1; i < gyro.length; i++) sums.push(sums[i - 1] + (gyro[i][1] + gyro[i - 1][1]) / 2 * (gyro[i][0] - gyro[i - 1][0]) / 1000);
    function until(t) {                          // the pieces are asked for in order of time
      while (k < gyro.length - 1 && gyro[k][0] < t) k++;
      while (k > 1 && gyro[k - 1][0] > t) k--;
      return sums[k - 1] + (sums[k] - sums[k - 1]) * (t - gyro[k - 1][0]) / Math.max(1, gyro[k][0] - gyro[k - 1][0]);
    }
    var k = 1, pieces = [];
    for (i = 1; i < p.length; i++) {
      var a = p[i - 1], b = p[i], ms = b[1] - a[1];
      if (ms < 5 || ms > 120 || a[1] - AGO.to < gyro[0][0] || b[1] - AGO.from > gyro[gyro.length - 1][0]) continue;
      var dot = Math.abs(a[5] * b[5] + a[6] * b[6] + a[7] * b[7] + a[8] * b[8]) / (Math.hypot(a[5], a[6], a[7], a[8]) * Math.hypot(b[5], b[6], b[7], b[8]));
      pieces.push([a[1], b[1], 2 * Math.acos(Math.min(1, dot)) * 180 / Math.PI / ms * 1000]);
    }
    if (pieces.length < 30) return null;
    function alike(a, b) {                       // 1: the same but for size, 0: nothing to do with each other
      var ma = mean(a), mb = mean(b), dot = function (x, mx, y, my) { return mean(x.map(function (v, j) { return (v - mx) * (y[j] - my); })); };
      return dot(a, ma, b, mb) / Math.sqrt(dot(a, ma, a, ma) * dot(b, mb, b, mb) || 1);
    }
    var seen = pieces.map(function (q) { return q[2]; }), mid = mean(seen);
    if (Math.sqrt(mean(seen.map(function (v) { return (v - mid) * (v - mid); }))) < 10) return null;
    var best = { ms: 0, fit: -1 };
    for (var late = AGO.from; late <= AGO.to; late += AGO.step) {
      var other = pieces.map(function (q) { return (until(q[1] - late) - until(q[0] - late)) / (q[1] - q[0]) * 1000; });
      var fit = alike(seen, other);
      if (fit > best.fit) best = { ms: late, fit: fit, other: other };
    }
    if (!best.other) return null;
    // One in fifty may be odd: a single turn of the map weighs more than seconds of real turning.
    var off = seen.map(function (v, j) { return Math.abs(v - best.other[j]); }), most = off.slice().sort(function (x, y) { return x - y; })[Math.floor(off.length * 0.98)];
    var kept = function (_v, j) { return off[j] <= most; };
    best.fit = alike(seen.filter(kept), best.other.filter(kept));
    return { ms: best.ms, fit: r2(best.fit) };
  }

  /** Degrees the phone turned, from its gyro. Null without one. */
  function turnedBy(rows) {
    var g = rows.filter(function (r) { return r[0] === 'm' && r[5] != null; });
    return g.length < 2 ? null : g.slice(1).reduce(function (sum, r, i) { return sum + Math.hypot(r[5], r[6], r[7]) * (r[1] - g[i][1]) / 1000; }, 0);
  }

  /** What was asked [{ kind, from, to }] against what the kit called out [{ kind, t }]. Each call answers one question. */
  function score(asked, called) {
    var used = [], right = asked.filter(function (a) {
      var i = called.findIndex(function (c, j) { return !used[j] && c.kind === a.kind && c.t >= a.from && c.t <= a.to; });
      if (i >= 0) used[i] = true;
      return i >= 0;
    }).length;
    return { asked: asked.length, right: right, extra: called.length - right };
  }

  /** Everything measured, from the rows. taps: { first, again, back, covered } in ms, those that happened. */
  function measure(rows, taps, end) {
    var p = places(rows), out = {}, first = taps.first != null ? mark(rows, taps.first) : null;
    // The cover step at the end loses the place on purpose, so everything before it is counted apart.
    var from = p.length ? p[0][1] : 0, to = taps.back != null ? taps.back : end, gone = lost(rows, from, to);
    var known = p.length ? (to - from) * (1 - gone.share) : 0, skips = jumps(rows).filter(function (j) { return j.t <= to; });
    out.rate = known > 0 ? r1(p.filter(function (r) { return r[1] > from && r[1] <= to; }).length / known * 1000) : 0;
    out.lost = r1(gone.share * 100); out.losses = gone.times;
    out.frozen = p.length ? r1(frozen(rows, from, to) * 100) : 0;
    out.jumps = skips.length; out.jump = Math.max.apply(null, [0].concat(skips.map(function (j) { return j.cm; })));
    out.far = first ? r1(farFrom(rows, first.at) / 100) : 0;
    // Somebody pressed HERE, and the phone had no place to give
    out.nowhere = (taps.first != null && !first) || (taps.back != null && !mark(rows, taps.back));
    if (first) {
      out.tremble = first.tremble;
      [['again', 'unsure'], ['back', 'drift']].forEach(function (k) { var m = taps[k[0]] != null && mark(rows, taps[k[0]]); if (m) out[k[1]] = r1(apart(m.at, first.at)); });
      var before = taps.back != null && mark(rows, taps.back), after = taps.covered != null && mark(rows, taps.covered);
      if (before && after) out.slip = r1(apart(before.at, after.at));
      if (before && taps.covered != null) out.refound = !!after;
    }
    var late = behind(rows);
    if (late) out.fit = late.fit;
    if (late && late.fit >= FIT) out.behind = late.ms;
    return out;
  }

  var LEFT = new Error('the camera was closed');
  var AREA = '<style>.sl-room-box{position:fixed;inset:0;z-index:9999;display:flex;flex-direction:column;justify-content:space-between;padding:max(16px,env(safe-area-inset-top)) 16px max(24px,env(safe-area-inset-bottom));touch-action:none;user-select:none;-webkit-user-select:none;color:#fff;font-weight:800;text-align:center}.sl-room-box[hidden]{display:none}'
    + '.sl-room-say{margin:0;padding:16px 18px;border-radius:18px;background:rgba(11,21,48,.88);font-size:1.6rem;line-height:1.25}.sl-room-say small{display:block;margin-top:8px;font-size:1rem;color:#7dd3fc;min-height:1.3em}'
    + '.sl-room-keys{display:grid;gap:12px}.sl-room-tap{min-height:120px;border:0;border-radius:18px;background:#facc15;color:#0f172a;font:inherit;font-size:2rem}.sl-room-tap[hidden]{display:none}.sl-room-end{min-height:52px;border-radius:14px;border:1px solid #64748b;background:rgba(11,21,48,.88);color:#fff;font:inherit;font-size:1.05rem}</style>'
    + '<p class="sl-room-say"><span></span><small></small></p><div class="sl-room-keys"><button type="button" class="sl-room-tap" hidden>HERE</button><button type="button" class="sl-room-end">Stop and close the camera</button></div>';

  async function run(lab) {
    var rows = [], steps = [], taps = {}, asked = [], called = [], heard = false, from = 0, motions = 0;
    var facts = { hidden: 0, resets: 0, page: 0, pictures: 0 }, picture = { step: 'wait' }, text = '', drawnAt = 0, isLost = null, foundAt = null, tap = null, room = null, box = null, paging = true, wentBack = false;
    lab.say('Looking what this phone can do …');
    await SH.sense.load('room');
    if (!await SH.sense.room.has()) { lab.done({ error: 'this phone or browser has no AR' }); return; }
    var start = 'The phone finds its place in the room with its camera. You need two metres of free floor and a table. The phone asks for the camera; no picture is saved or sent.';
    lab.say(start, 'Start');
    await lab.go();                              // the camera must be asked for right after this touch

    var leave, left = new Promise(function (_ok, no) { leave = function () { no(LEFT); }; });
    left.catch(function () {});
    var now = function () { return performance.now() - from; };
    var wait = function (ms) { return Promise.race([lab.wait(ms), left]); };
    function show(at_once) {
      var t = performance.now(), p = room.now();
      if (!at_once && t - drawnAt < LIVE) return;
      drawnAt = t;
      if (box) box.querySelector('small').textContent = !p ? 'Looking around …' : !p.tracked ? 'Lost! Point the camera at the room' : !taps.first ? 'It knows where it is' : Math.hypot(p.right, p.ahead).toFixed(2) + ' m away, ' + (p.up < 0 ? '−' : '+') + Math.abs(p.up).toFixed(2) + ' m high';
      lab.live(Object.assign({ text: text }, picture, p ? { right: p.right, ahead: p.ahead, up: p.up, yaw: p.yaw, on: p.tracked } : { on: false }), true);
    }
    function say(words) { text = words; if (box) box.querySelector('span').textContent = words; lab.say(words); show(true); }
    function step(id, more) { steps.push({ id: id, from: Math.round(now()) }); picture = Object.assign({ step: id }, more); if (navigator.vibrate) navigator.vibrate(30); }
    function put(row) { if (rows.length < MAX_ROWS) rows.push(row); }
    /** The time (ms) of the next tap on HERE, or null when it takes too long. */
    async function here(ms) {
      var key = box.querySelector('.sl-room-tap');
      key.hidden = false;
      try { return await Promise.race([new Promise(function (ok) { tap = ok; }), wait(ms).then(function () { return null; })]); } finally { tap = null; key.hidden = true; }
    }
    async function until(done, ms) { for (var t = 0; t < ms && !done(); t += 100) await wait(100); return done(); }
    function call(kind) { if (heard) called.push({ kind: kind, t: now() }); }
    function away() { var p = room.now(); return p && p.tracked ? Math.hypot(p.right, p.ahead) : 0; }
    function onHidden() { if (document.hidden) facts.hidden += 1; }

    box = document.createElement('div');
    box.className = 'sl-room-box'; box.hidden = true; box.innerHTML = AREA;
    document.body.appendChild(box);
    box.querySelector('.sl-room-tap').addEventListener('pointerdown', function (e) { e.preventDefault(); if (tap) tap(e.timeStamp - from); });
    box.querySelector('.sl-room-end').addEventListener('click', function () { if (room) room.stop(); });
    document.addEventListener('visibilitychange', onHidden);

    var result = {}, saved = false, trouble = null;
    async function finish() {
      var end = now();
      var all = score(asked, called);
      Object.assign(result, measure(rows, taps, end), { ask: r1(facts.ask / 1000), left: !!trouble });
      if (foundAt !== null) result.find = r1(foundAt / 1000);
      if (all.asked) Object.assign(result, { asked: all.asked, right: all.right, extra: all.extra });
      facts.motion = r1(motions / Math.max(1, end) * 1000); facts.pagerate = r1(facts.page / Math.max(1, end) * 1000);
      facts.behind = behind(rows); facts.jumps = jumps(rows).slice(0, 20); facts.called = called; facts.asked = asked; facts.taps = taps;
      saved = true;
      result.saved = await lab.save({ result: result, steps: steps, rows: rows, facts: facts });
    }
    try {
      room = SH.sense.room({
        root: box,
        onPlace: function (p, raw) {
          var t = p.t - from;
          facts.pictures += 1;                   // they tell whether AR froze, or gave the same place again and again
          if (!p.tracked !== isLost) { isLost = !p.tracked; put(['l', r1(t), isLost ? 1 : 0]); }
          if (p.fresh) put(['x', r1(t)].concat(raw.p.map(function (v) { return r2(v * 100); }), raw.q.map(function (v) { return r2(v * 1000); })));
          if (p.tracked && foundAt === null) foundAt = t;
          show(false);
        },
        onEnd: function (byPerson) { wentBack = byPerson; leave(); },
        onReset: function () { facts.resets += 1; },
        onCrouch: function (down) { if (down) call('crouch'); },
        onSwing: function () { call('swing'); },
      });
      from = performance.now();
      var open = await Promise.race([room.start(), left, lab.wait(40000).then(function () { return null; })]);
      if (!open) {
        // Said no, did not answer or closed it: that says nothing about the phone. The browser cannot tell a no from "not installed".
        lab.done(open === null ? { error: 'the question about the camera was not answered', redo: true } : { error: room.problem, redo: room.problem !== 'AR could not start' });
        return;
      }
      facts.ask = Math.round(performance.now() - from);          // with the question to the person in it, the first time
      from = performance.now();
      requestAnimationFrame(function count() { facts.page += 1; if (paging) requestAnimationFrame(count); });
      lab.onMotion(function (e) {
        var a = e.acceleration || {}, w = e.rotationRate || {};
        motions += 1;
        if (motions <= MAX_MOTIONS) put(['m', r1(e.timeStamp - from), r2(a.x), r2(a.y), r2(a.z), r2(w.alpha), r2(w.beta), r2(w.gamma)]);
      });
      var end = lab.quick ? TIME.quick : TIME.long, spare = function () { return end - LAST - now(); };

      step('find');
      say('Move the phone slowly from side to side. Point it at the floor and the furniture.');
      if (!await until(function () { return foundAt !== null; }, lab.quick ? 6000 : 9000)) {
        var moved = turnedBy(rows);              // without being moved no phone can find its place
        result.redo = moved !== null && moved < MOVED;
        result.error = result.redo ? 'the phone was held still while it looked for its place: try again' : 'it did not find its place in the room';
        await finish(); lab.done(result); return; }
      await wait(1000);                          // the map is still thin

      step('first');
      say('Put the bottom edge of the phone on a table edge, with the camera looking into the room. Then press HERE.');
      taps.first = await here(lab.quick ? 6000 : 9000);
      if (taps.first === null) { result.error = 'nobody pressed HERE'; result.redo = true; await finish(); lab.done(result); return; }
      room.centre();
      if (!lab.quick) {
        step('again');
        say('Lift it, and put it back on the very same spot, the same way. Then press HERE.');
        var twice = await here(6000);
        if (twice !== null) taps.again = twice;
      }

      heard = true;
      step('walk');
      say('Take two big steps away from the table. Hold the phone in front of your chest.');
      var gone = function () { return away() > AWAY; };
      if (!await until(gone, Math.max(1000, Math.min(5000, spare() + 3000))) && spare() > 0) {
        say('Further away from the table!');
        await until(gone, Math.min(4000, spare() + 1000));
      }

      say('Stand still …');                      // a walk only counts when the phone was kept there
      await wait(1000);
      if (!lab.quick) {
        room.stand();
        for (var c = 0; c < CROUCHES && spare() > 6000; c++) {
          step('crouch', { n: c + 1 });
          say('Crouch!');
          asked.push({ kind: 'crouch', from: Math.round(now()), to: Math.round(now()) + 2300 });
          await wait(1900);
          step('up');
          say('Stand up');
          await wait(1300);
        }
        for (var s = 0; s < SWINGS && spare() > 1500; s++) {
          step('swing', { n: s + 1 });
          say((s ? 'Again' : 'Swing the phone like a racket. Hold on tight') + '! ' + (s + 1));
          asked.push({ kind: 'swing', from: Math.round(now()), to: Math.round(now()) + (s ? 1500 : 2200) });
          await wait(s ? 1500 : 2200);
        }
      }
      heard = false;                             // putting the phone on the table looks like crouching

      step('back');
      say('Walk back. Put the phone on the same spot of the table, the same way. Then press HERE.');
      var home = await here(Math.max(5000, end - now()));
      if (home !== null) taps.back = home;

      if (home !== null && !lab.quick && end - now() > 4000) {
        step('cover');
        say('Leave it there and cover the camera with a finger.');
        await wait(2000);
        say('Take the finger away. Keep the phone where it is.');
        await wait(2000);
        taps.covered = now();
      }

      picture = { step: 'done' };
      say('Saving …');
      await finish();
      if (!lab.quick && !result.error) {
        // After the save, in case a phone takes "back" for the page as well
        step('leave');
        say('Last: go back with the phone’s own back button or swipe.');
        result.back = await wait(6000).then(function () { return false; }, function (err) { if (err !== LEFT) throw err; return wentBack; });
      }
      lab.done(result);
    } catch (err) {
      if (err !== LEFT || lab.stopped) throw err;
      trouble = err;
      if (!saved) await finish();
      lab.done(result);
    } finally {
      paging = false;
      lab.onMotion(null);
      document.removeEventListener('visibilitychange', onHidden);
      if (room) room.stop();
      box.remove();
    }
  }

  /** Straight after the first touch the hand was already this far off: then a large drift may be the hand's as well. */
  function sloppy(r) { return r.drift > 30 && r.unsure > 10; }
  function sum(r) {
    var gone = 'lost ' + r.lost + '%' + (r.losses > 1 ? ' (' + r.losses + ' times)' : '') + (r.frozen ? ' · frozen ' + r.frozen + '%' : '');
    if (r.nowhere && !r.left) return 'the phone did not know its place at the table · ' + gone;
    if (r.left) return 'closed before the end: try again';
    if (r.drift == null) return 'nobody pressed HERE after the walk back: try again · ' + gone;
    return (sloppy(r) ? 'the phone was not put back on the same spot, try again: ' : '') + (r.far >= WALKED ? 'off by ' + r.drift + ' cm after a walk to ' + r.far + ' m away' : 'no walk seen, at most ' + r.far + ' m from the table, so the drift is not known: try again')
      + (r.unsure == null ? '' : ' (the hand alone ' + r.unsure + ' cm)') + ' · ' + r.rate + ' places a second'
      + (r.behind != null ? ', ' + r.behind + ' ms late' : r.fit != null ? ', turning unlike the phone itself' : ', delay not known') + ' · ' + gone
      + (r.jumps ? ' · ' + r.jumps + (r.jumps > 1 ? ' jumps' : ' jump') + ' of up to ' + r.jump + ' cm' : '')
      + (r.refound === false ? ' · did not find its place again after the camera was covered' : r.slip == null ? '' : ' · off by ' + r.slip + ' cm after the camera was covered')
      + ' · found in ' + r.find + ' s'
      + (r.asked ? ' · ' + r.right + ' of ' + r.asked + ' moves seen, ' + r.extra + ' false' : '') + (r.back ? ' · the back button works' : '') + (r.saved === false ? ' · recording not saved' : '');
  }
  /**
   * A game would ask people to stand in spots about 60 cm wide, one step apart. Good is a drift of at most 10 cm, so that
   * nobody outside a spot counts as inside; usable is 30 cm, half a spot: then only big spots work. Under 25 places a
   * second, or more than 120 ms late, a figure on the TV visibly trails after the person; 15 and 250 ms still do for
   * "are you there yet?". Being lost or frozen for more than 2% of the time, or a wait of over 5 s at the start,
   * interrupts a game. So does every single loss and every jump of the map: good is one in ten seconds (4 in this test),
   * usable one in three (12). A jump may be as large as the drift. A delay that is not known, because the phone turned too
   * little, never gives "good"; turning that does not fit the phone's own gyro at any delay up to a second gives "no".
   * A covered camera may cost the place: then a game can ask people to stand in the middle again, but that is not "good".
   * Crouching and swings: one of five may go wrong. Moves that were not seen may not have been made, so they alone never
   * give "no"; more than three that nobody asked for do.
   * null: not known, do it again. The person closed it, did not walk, did not press HERE or put the phone elsewhere. But
   * what already failed by then (rate, delay, lost, frozen, jumps) is still "no".
   */
  function verdict(r) {
    if (r.redo || r.left) return null;
    if (r.error || r.nowhere) return 'no';
    var away = r.lost + r.frozen, breaks = r.losses + r.jumps, late = r.behind == null ? r.fit == null : r.behind <= 250;
    if (!(r.rate >= 15 && r.jump <= 30 && late && away <= 15 && breaks <= 12) || r.extra > 3) return 'no';
    if (r.drift == null || !(r.far >= WALKED) || sloppy(r)) return null;
    if (r.drift > 30) return 'no';
    var wrong = r.asked ? (r.asked - r.right + r.extra) / r.asked : 0, covered = r.refound !== false && !(r.slip > 10);     // not measured in the short version
    return r.drift <= 10 && r.jump <= 10 && covered && r.rate >= 25 && r.behind != null && r.behind <= 120 && away <= 2 && breaks <= 4 && r.find <= 5 && wrong <= 0.2 ? 'good' : 'usable';
  }

  // On the TV: the floor from above, one square a metre, with the table at the bottom; beside it how high the phone is.
  var STYLE = '<style>.sl-live-room{flex:1 1 0;min-width:0;max-width:1100px;color:#fff}.sl-room-tv{display:grid;grid-template-columns:minmax(0,1.5fr) minmax(0,1fr);gap:28px;align-items:center;margin-top:8px}'
    + '.sl-room-floor{width:100%;height:58vh;border-radius:18px;background:#0b1530}.sl-room-tv text{fill:#b6c4e6;font-size:.2px;font-weight:700}'
    + '.sl-room-text{font-size:2.1rem;line-height:1.2;font-weight:800;min-height:7.2em}.sl-room-num{font-size:4.6rem;line-height:1.05;font-weight:800;font-variant-numeric:tabular-nums;white-space:nowrap}.sl-room-num small{display:block;font-size:1.4rem;color:#b6c4e6}'
    + '.sl-room-dot{transition:transform .1s linear}.sl-room-off{opacity:.3}</style>';
  function tvHtml() {
    var grid = '';
    for (var x = -2; x <= 2; x++) grid += 'M' + x + ' -4V1';
    for (var y = -3; y <= 0; y++) grid += 'M-3 ' + y + 'H3';
    return STYLE + '<div class="sl-room-tv"><svg class="sl-room-floor" viewBox="-2.5 -3.6 5.7 4.3"><path d="' + grid + '" stroke="#33498a" stroke-width=".02"/>'
      + '<rect x="-.7" y=".08" width="1.4" height=".4" rx=".06" fill="#33498a"/><text x="0" y=".35" text-anchor="middle">table</text><text x="-2.42" y="-3.07">3 m</text><text x="-2.42" y="-2.07">2 m</text><text x="-2.42" y="-1.07">1 m</text>'
      + '<polyline class="sl-room-trail" fill="none" stroke="var(--c)" stroke-width=".05" stroke-linejoin="round" opacity=".55"/>'
      + '<g class="sl-room-dot" style="display:none"><path d="M0 0L-.28 -.6A.66 .66 0 0 1 .28 -.6Z" fill="#fff" opacity=".35"/><circle r=".17" fill="var(--c)" stroke="#fff" stroke-width=".05"/></g>'
      + '<path d="M2.85 -3.3V.3" stroke="#33498a" stroke-width=".1" stroke-linecap="round"/><g class="sl-room-high"><circle cx="2.85" r=".14" fill="var(--c)" stroke="#fff" stroke-width=".05"/></g><text x="2.62" y="-1.43" text-anchor="end">height</text></svg>'
      + '<div><div class="sl-room-text"></div><div class="sl-room-num"></div></div></div>';
  }
  function within(v, low, high) { return Math.max(low, Math.min(high, v)); }
  function tv(box, live) {
    var words = box.querySelector('.sl-room-text');
    words.textContent = live.text || '';
    if (!live.step) return;                      // only new words: they come again with the picture
    var dot = box.querySelector('.sl-room-dot'), line = box.querySelector('.sl-room-trail'), num = box.querySelector('.sl-room-num');
    dot.style.display = live.right == null ? 'none' : '';
    dot.classList.toggle('sl-room-off', !live.on);
    if (live.right == null) { num.textContent = ''; return; }
    var x = within(live.right, -2.3, 2.3), y = within(-live.ahead, -3.4, 0.5);
    dot.style.transform = 'translate(' + x + 'px,' + y + 'px) rotate(' + -live.yaw + 'deg)';
    box.querySelector('.sl-room-high').style.transform = 'translateY(' + (-1.5 - within(live.up, -1, 1) * 1.6) + 'px)';
    var early = live.step === 'find' || live.step === 'first';      // the table is not the middle yet
    var trail = early ? [] : (line.getAttribute('points') || '').split(' ').filter(Boolean).slice(-119);
    if (live.on && !early) trail.push(x.toFixed(2) + ',' + y.toFixed(2));
    line.setAttribute('points', trail.join(' '));
    num.innerHTML = live.on && early ? '' : live.on ? Math.hypot(live.right, live.ahead).toFixed(2) + ' m<small>from the table</small>' : 'Lost<small>looking for its place</small>';
  }

  // Not in "Test my phone" (quick: true): it opens the camera, needs free floor, and is only ever an extra in a game.
  var test = { id: 'room', name: 'Place in the room', icon: '🧭', run: run, sum: sum, verdict: verdict, tvHtml: tvHtml, tv: tv, parts: { mark: mark, lost: lost, frozen: frozen, jumps: jumps, behind: behind, score: score, measure: measure, turnedBy: turnedBy } };
  if (typeof SH !== 'undefined' && SH.controlTests) SH.controlTests.labTest(test);
  if (typeof module !== 'undefined' && module.exports) module.exports = test;
})();
