// Sensor Lab, "Your body": steps, jumps, squats, a turn, and the phone laid down, picked up and in a pocket.
// The phone beeps when to move, so the test knows what should have been found. The finding is public/js/sense/body.js.
(function () {
  'use strict';

  // s: seconds. beats: [how many, ms between them, ms before the first]. quick: also in "Test my phone".
  // hidden: nobody sees the phone, and cloth or a table may touch it, so a cover takes the touches.
  var PLAN = [
    { id: 'still', s: 3, title: 'Stand still', how: 'Phone flat on your chest, screen outwards', quick: 2 },
    { id: 'steps', beats: [8, 600, 1200], title: 'Walk on the spot', how: 'Phone on your chest. One step on every beep, 8 steps', quick: true },
    { id: 'jumps', beats: [3, 2500, 1200], title: 'Jump', how: 'Phone on your chest. One jump on every beep, 3 jumps', quick: true },
    { id: 'squats', beats: [3, 3000, 1200], title: 'Bend your knees', how: 'Phone on your chest. Down and up again on every beep, 3 times' },
    { id: 'turn', s: 8, title: 'Turn around once', how: 'Phone on your chest. One whole turn on the spot, then stop' },
    { id: 'faceup', s: 5, title: 'Put the phone down', how: 'After the countdown: on a table, screen up. Let go of it until it beeps', hidden: true, quick: 5 },
    { id: 'facedown', s: 5, title: 'Turn it over', how: 'After the countdown: on the table, screen down. Let go of it until it beeps', hidden: true },
    { id: 'pickup', s: 4, title: 'Pick it up', how: 'Lay it on the table first. After the countdown: pick it up and hold it as if you’re reading', hidden: true, quick: 4 },
    { id: 'pocket', s: 6, title: 'Into your pocket', how: 'Put it in your pocket during the countdown and stand still. Take it out at the next beep', hidden: true },
  ];
  // What each step should give, and how much later than the beep it may come (part of the time between two beeps).
  var FINDS = { steps: 'step', jumps: 'jump', squats: 'squat', turn: 'turn' };
  var FROM = { jumps: -0.15, squats: -0.15 };
  var ASKED = { steps: 8, jumps: 3, squats: 3 };
  var LATE_MS = 1000;                                     // what belongs to the step before may still come this late
  // Did the person move at all? Taken from the raw readings and not from the kit, so that a kit that fails is still seen.
  // pull and shake in m/s2. A hand at rest shakes 0.25. No feet land without a push over 16. Guesses until people did it.
  var LANDING = 16, MOVED = 0.5, LET_GO = 0.2, FLAT = 0.94, TURNED = 45, TREMBLE = 0.2, TILTED = 0.99;
  var ON_FEET = ['still', 'steps', 'jumps', 'squats', 'turn'];

  var PICTURES = { still: '🧍', steps: '🚶', jumps: '🦘', squats: '🏋️', turn: '🔄', faceup: '📱', facedown: '🙃', pickup: '🤳', pocket: '👖' };

  function planFor(quick) {
    return PLAN.filter(function (p) { return !quick || p.quick; }).map(function (p) {
      var b = p.beats, s = b ? (b[2] + b[0] * b[1]) / 1000 : quick && p.quick !== true ? p.quick : p.s;
      return Object.assign({}, p, { s: s });
    });
  }

  /** How many beeps were answered by one event each. from: when each event happened, beeps and events in ms. */
  function matched(from, beeps, every, late) {
    return beeps.filter(function (b) { return from.some(function (t) { return t >= b + every * late && t < b + every * (1 + late); }); }).length;
  }
  function middle(list) { return list.length ? list.slice().sort(function (a, b) { return a - b; })[Math.floor(list.length / 2)] : null; }

  function pullOf(r) { return Math.hypot(r[5], r[6], r[7]); }
  /** Which way the pull goes, the mean of a stretch of readings, as a direction. */
  function wayOf(some) {
    var m = [5, 6, 7].map(function (k) { return some.reduce(function (a, r) { return a + r[k]; }, 0); }), l = Math.hypot(m[0], m[1], m[2]) || 1;
    return m.map(function (v) { return v / l; });
  }

  /** Degrees turned around the pull of the earth, straight from the gyro. */
  function turnedBy(some) {
    return Math.abs(some.slice(1).reduce(function (sum, r, i) {
      var l = pullOf(r) || 1;
      return sum + (r[5] * (r[8] || 0) + r[6] * (r[9] || 0) + r[7] * (r[10] || 0)) / l * (r[1] - some[i][1]) / 1000;
    }, 0));
  }

  /** On how many beeps the person really moved, from the raw rows. */
  function movedOn(d, rows) {
    return d.beeps.filter(function (b) {
      var from = b + d.every * (FROM[d.id] || 0);
      if (d.id === 'jumps') return rows.some(function (r) { return r[0] === 'm' && r[1] >= from && r[1] < from + d.every && pullOf(r) > LANDING; });
      var n = noise(rows, from, from + d.every);
      return n && n.shake > MOVED;
    }).length;
  }

  /** Was one of the other steps done? Only asked when nothing was found. True also means: cannot say it was not. */
  function wasDone(d, rows, last) {
    var end = noise(rows, d.to - 1000, d.to), some = rows.filter(function (r) { return r[0] === 'm' && r[1] >= d.from && r[1] < d.to; });
    if (!end || some.length < 20) return true;
    // A gyro that feels the hand tremble works, so then it was the person who did not turn.
    if (d.id === 'turn') return turnedBy(some) >= TURNED || noise(rows, d.from, d.to).spin < TREMBLE;
    var way = wayOf(some.slice(-10));
    if (d.id === 'faceup' || d.id === 'facedown') {
      // Lying on the side it already lay on before, or on the wrong one, is not what was asked either.
      return Math.abs(way[2]) > FLAT && end.shake < LET_GO && !(last && last.what === 'rest' && last.pose !== d.id);
    }
    var first = wayOf(some.slice(0, 10));                 // picked up: it lies another way than before
    return way[0] * first[0] + way[1] * first[1] + way[2] * first[2] < TILTED;
  }

  /**
   * What was found against what was asked.
   * done: [{ id, from, to, beeps: [ms] }], found: [{ what, t, from, ... }], heading: degrees turned in the turn step.
   * rows: the raw readings. stepsof, jumpsof and squatsof are how many the person did, undone names the steps nobody did.
   */
  function score(done, found, heading, rows) {
    var r = { falses: 0 }, wrong = {}, undone = [];
    var miss = function (what) { r.falses += 1; wrong[what] = (wrong[what] || 0) + 1; };
    done.forEach(function (d) {
      var mine = found.filter(function (f) { return f.t >= d.from && f.t < d.to; });
      var of = function (what) { return mine.filter(function (f) { return f.what === what; }); };
      if (d.id === 'steps') r.steps = of('step').reduce(function (a, f) { return a + f.add; }, 0);
      if (FROM[d.id] != null) {
        var all = of(FINDS[d.id]);
        r[d.id] = matched(all.map(function (f) { return f.from; }), d.beeps, d.every, FROM[d.id]);
        for (var i = r[d.id]; i < all.length; i++) miss(FINDS[d.id]);
      }
      if (d.id === 'turn') r.turn = Math.abs(Math.round(heading || 0));
      if (d.id === 'faceup' || d.id === 'facedown') r[d.id] = of('rest').some(function (f) { return f.pose === d.id; });
      var lay = found.filter(function (f) { return f.t < d.to && (f.what === 'rest' || f.what === 'pickup'); }).pop();
      if (d.id === 'pickup') {
        // Some take it up before they are told to.
        r.pickup = !!lay && lay.what === 'pickup';
        if (!lay) undone.push('pickup');                  // it never lay down, so there was nothing to pick up
      }
      if (rows && ASKED[d.id]) {
        r[d.id + 'of'] = Math.min(ASKED[d.id], Math.max(r[d.id], movedOn(d, rows)));
        if (r[d.id + 'of'] < ASKED[d.id] / 2) undone.push(d.id);
      }
      if (rows && (d.id === 'turn' ? r.turn < TURNED : r[d.id] === false && d.id !== 'pocket') && undone.indexOf(d.id) < 0 && !wasDone(d, rows, lay)) undone.push(d.id);
      if (d.id === 'pocket') {
        // Found in this step, or already believed before it (a phone picked up upright) and still so at its end.
        var last = found.filter(function (f) { return f.t < d.to && (f.what === 'pocket' || f.what === 'out'); }).pop();
        r.pocket = of('pocket').length > 0 || !!last && last.what === 'pocket';
      }
      // On their feet people do one thing at a time, so everything else that was found is false. The pocket is
      // counted apart: a phone against the chest is upright, exactly like one in a pocket. Nor does a last step or
      // squat that comes after the change count, or a step in the turn: people turn on their feet.
      if (ON_FEET.indexOf(d.id) >= 0) mine.forEach(function (f) {
        if (['step', 'jump', 'squat', 'turn', 'rest'].indexOf(f.what) >= 0 && f.what !== FINDS[d.id] && !(d.id === 'turn' && f.what === 'step')
          && !(f.from < d.from + LATE_MS && f.what === FINDS[before(d)])) miss(f.what);
      });
    });
    var air = found.filter(function (f) { return f.what === 'land'; }).map(function (f) { return f.air; });
    var late = found.filter(function (f) { return f.what === 'jump'; }).map(function (f) { return f.t - f.from; });
    if (air.length) r.air = middle(air);
    if (late.length) r.delay = Math.round(middle(late));
    if (undone.length) r.undone = undone.join(' ');
    return { result: r, wrong: wrong };
    function before(d) { var i = done.indexOf(d); return i > 0 ? done[i - 1].id : ''; }
  }

  function isUndone(r, k) { return (r.undone || '').split(' ').indexOf(k) >= 0; }
  /**
   * For each thing that was asked: 'all' found, 'done' when everything the person did was found, null when nobody did
   * it, or 'missed'. One step and 45 degrees are what people themselves get wrong.
   */
  function marks(r) {
    var out = [];
    var add = function (k, all, enough) { if (r[k] != null) out.push(isUndone(r, k) ? null : all ? 'all' : enough ? 'done' : 'missed'); };
    var did = function (k) { return r[k + 'of'] == null ? ASKED[k] : r[k + 'of']; };
    add('steps', Math.abs(r.steps - 8) <= 1, r.steps <= 9 && r.steps >= did('steps') - 1);
    add('jumps', r.jumps === 3, r.jumps >= did('jumps'));
    add('squats', r.squats === 3, r.squats >= did('squats'));
    add('turn', Math.abs(r.turn - 360) <= 45);
    ['faceup', 'facedown', 'pickup'].forEach(function (k) { add(k, r[k]); });
    return out;
  }
  // Good: everything done, nothing missed and nothing made up. With three jumps one miss is already every third, and a
  // game that does not see a jump feels broken. Usable: three of four right and at most two made up, so that a game may
  // use what worked and keep a button for the rest. The pocket never counts: it is a guess.
  // No: a movement that was done and never found at all, because "usable" would promise a game that nobody can play.
  // null: too little was done to tell, so do it again. But what already failed is still "no".
  // Without a gyro never better than usable: arm movements then count as steps and squats, and the quick test has none.
  function verdict(r) {
    if (!r) return 'no';
    if (r.error) return r.redo ? null : 'no';
    var all = marks(r), right = all.filter(Boolean).filter(function (m) { return m !== 'missed'; }).length, open = all.filter(function (m) { return !m; }).length;
    if (!all.length || r.falses > 2 || ['steps', 'jumps', 'squats'].some(function (k) { return r[k] === 0 && !isUndone(r, k); })) return 'no';
    if ((right + open) / all.length < 0.75) return 'no';
    if (['steps', 'jumps'].some(function (k) { return isUndone(r, k); }) || right / all.length < 0.75) return null;
    return all.every(function (m) { return m === 'all'; }) && !r.falses && r.gyro !== false ? 'good' : 'usable';
  }
  var NAMES = { steps: 'the steps', jumps: 'the jumps', squats: 'the squats', turn: 'the turn', faceup: 'putting it down', facedown: 'turning it over', pickup: 'picking it up' };
  function sum(r) {
    var out = [], lay = ['faceup', 'facedown', 'pickup'].filter(function (k) { return r[k] != null; });
    var few = function (k) { return !isUndone(r, k) && r[k + 'of'] < ASKED[k] ? ' (' + r[k + 'of'] + ' done)' : ''; };
    if (r.steps != null) out.push(r.steps + ' of 8 steps' + few('steps'));
    if (r.jumps != null) out.push(r.jumps + ' of 3 jumps' + few('jumps') + (r.air ? ' (' + r.air + ' ms in the air)' : ''));
    if (r.squats != null) out.push(r.squats + ' of 3 squats' + few('squats'));
    if (r.turn != null) out.push('turned ' + r.turn + '° of 360');
    if (lay.length) out.push('table ' + lay.filter(function (k) { return r[k]; }).length + ' of ' + lay.length);
    if (r.pocket != null) out.push(r.pocket ? 'pocket found' : 'pocket not found');
    out.push(r.falses + ' false');
    if (r.gyro === false) out.push('no gyro: arm movements may count as steps');
    if (r.undone) out.push('not seen being done: ' + r.undone.split(' ').map(function (k) { return NAMES[k]; }).join(', ') + (verdict(r) === null ? '. Try again' : ''));
    if (r.saved === false) out.push('not saved');
    return out.join(' · ');
  }

  /** How much the sensor shook in a step: the numbers that tell a table from a hand. */
  function noise(rows, from, to) {
    var some = rows.filter(function (r) { return r[0] === 'm' && r[1] >= from && r[1] < to; });
    if (some.length < 5) return null;
    var pull = some.map(pullOf), avg = function (l) { return l.reduce(function (a, b) { return a + b; }, 0) / l.length; }, m = avg(pull);
    return { pull: m, shake: Math.sqrt(avg(pull.map(function (v) { return (v - m) * (v - m); }))), spin: avg(some.map(function (r) { return Math.hypot(r[8] || 0, r[9] || 0, r[10] || 0); })), readings: some.length };
  }

  function beep(audio, hz, s) {
    var o = audio.createOscillator(), v = audio.createGain(), t = audio.currentTime;
    o.frequency.value = hz; v.gain.setValueAtTime(0.5, t); v.gain.exponentialRampToValueAtTime(0.001, t + s);
    o.connect(v).connect(audio.destination); o.start(t); o.stop(t + s + 0.02);
  }

  // A class and no inline style: the lab copies the attributes of this box into the next test's.
  var COVER = '<style>.sl-area.sl-body-cover{position:fixed;inset:0;z-index:9999;height:auto;border:0;border-radius:0;padding:32px;align-content:center;gap:48px;font-size:2.2rem;line-height:1.3;text-align:center}'
    + '.sl-body-stop{padding:18px 28px;border:2px solid #b6c4e6;border-radius:14px;background:none;color:#b6c4e6;font:inherit;font-size:1.2rem;touch-action:none}</style><div></div><button type="button" class="sl-body-stop">Hold to stop this test</button>';
  var HOLD_MS = 800;                                      // cloth and a table brush the glass: a short touch stops nothing

  async function run(lab) {
    try { await SH.sense.load('body'); } catch { lab.done({ error: 'the test could not be fetched' }); return; }
    var plan = planFor(lab.quick), rows = [], steps = [], done = [], found = [], start = performance.now(), at = function (t) { return t - start; };
    var now = function () { return at(performance.now()); }, one = null, held = null, flash = 0, shown = 0, got = 0, heading = 0;
    var body = SH.sense.body({ on: function (what, info) {
      found.push(Object.assign({ what: what }, info, { t: at(info.t), from: at(info.from) }));
      rows.push(['e', at(info.t), ['step', 'jump', 'land', 'squat', 'turn', 'rest', 'pickup', 'pocket', 'out'].indexOf(what), at(info.from), info.steps || info.air || info.depth || info.turns || 0]);
      if (one && FINDS[one.id] === what) got += info.add || 1;
      if (one && (what === 'rest' ? info.pose : what) === one.id) got = 1;
    } });
    var val = function (o, k) { return o && o[k] != null ? o[k] : null; };

    lab.say('The phone feels how you move. You start every step yourself, and it beeps when to move, so put the sound on. The movements are saved as numbers, without your name.', 'Start');
    await lab.go();
    var audio = lab.audio();
    try {
      lab.onOrient(function (e) { if (one) rows.push(['o', at(e.timeStamp), e.alpha, e.beta, e.gamma]); body.orient(e); });
      lab.onMotion(function (e) {
        var a = e.acceleration, g = e.accelerationIncludingGravity, w = e.rotationRate;
        if (one) rows.push(['m', at(e.timeStamp), val(a, 'x'), val(a, 'y'), val(a, 'z'), val(g, 'x'), val(g, 'y'), val(g, 'z'), val(w, 'alpha'), val(w, 'beta'), val(w, 'gamma')]);
        body.move(e);
      });
      lab.say('Waiting for the motion sensor …');
      for (var i = 0; i < 30 && !body.state().ready; i++) await lab.wait(100);
      if (!body.state().ready) { lab.done({ error: 'no motion sensor' }); return; }

      var full = !lab.quick, said = '';
      for (var n = 0; n < plan.length || full;) {
        var p = plan[n], pocket = p && p.id === 'pocket';
        if (!await lab.ready(p ? { n: n + 1, of: plan.length, picture: PICTURES[p.id], title: p.title, how: p.how, last: said, again: n > 0, count: pocket ? 6 : ON_FEET.indexOf(p.id) >= 0 ? 4 : 3 }
          : { picture: '🏁', title: 'That was all', last: said, again: true, button: 'Finish', count: 0 })) { n -= 1; done.pop(); said = ''; continue; }
        if (!p) break;
        heading = await step(p, n);
        said = p.id === 'still' || pocket ? '' : p.beats ? 'I felt ' + got + ' of ' + p.beats[0] : p.id === 'turn' ? 'I felt ' + Math.abs(Math.round(heading)) + '°' : got ? 'I felt it' : 'I did not feel it';
        n += 1;
      }
    } finally { lab.onMotion(null); lab.onOrient(null); lab.area(null); lab.big(null); }

    lab.say('Saving …');
    var out = score(done, found, heading, rows), quiet = {};
    done.forEach(function (d) { quiet[d.id] = noise(rows, d.id === 'turn' ? d.from : d.to - 1500, d.to); });
    var counts = {};
    found.forEach(function (f) { counts[f.what] = (counts[f.what] || 0) + 1; });
    // The pocket is only a guess, so how often it was wrong is worth knowing too.
    var inPocket = found.filter(function (f) { return f.what === 'pocket' && done.some(function (d) { return ON_FEET.indexOf(d.id) >= 0 && f.t >= d.from && f.t < d.to; }); }).length;
    var result = Object.assign(out.result, { gyro: body.state().gyro });
    result.saved = await lab.save({ result: result, facts: { wrong: out.wrong, found: counts, noise: quiet, pocketwrong: inPocket, quick: lab.quick }, steps: steps, rows: rows });
    lab.done(result);

    /** One step of the plan. Gives the degrees turned so far, or those of the turn when this was it. */
    async function step(p, n) {
      var from = now(), to = from + p.s * 1000, b = p.beats, beeps = [], mark = body.state().heading, words = p.title + '. ' + p.how;
      for (var i = 0; b && i < b[0]; i++) beeps.push(from + b[2] + i * b[1]);
      one = p; got = 0; held = null;
      steps.push({ id: p.id, from: from });
      done.push({ id: p.id, from: from, to: to, beeps: beeps, every: b && b[1] });
      lab.say(words);
      var cover = lab.area(p.hidden ? 'sl-body-cover' : null);
      if (p.hidden) {
        cover.innerHTML = COVER;
        cover.querySelector('div').textContent = words;
        cover.addEventListener('pointerdown', function (e) { e.preventDefault(); rows.push(['p', at(e.timeStamp)]); held = e.target.closest('.sl-body-stop') ? now() : null; });
        ['pointerup', 'pointercancel'].forEach(function (up) { cover.addEventListener(up, function () { held = null; }); });
      }
      beep(audio, 1320, 0.35);
      for (var k = 0; now() < to;) {
        if (k < beeps.length && now() >= beeps[k] - 8) { k += 1; flash = now(); beep(audio, 700, 0.15); rows.push(['b', now()]); }
        if (held != null && now() - held > HOLD_MS) lab.el('slTestNo').click();      // the next wait then throws
        show(p, n, k, b, mark);
        await lab.wait(Math.max(4, Math.min(50, (k < beeps.length ? beeps[k] : to) - now())));
      }
      one = null;
      lab.area(null); lab.big(null);
      beep(audio, 1320, 0.5);                               // over: the phone may be looked at again
      return p.id === 'turn' ? body.state().heading - mark : heading;
    }

    function show(p, n, k, b, mark) {
      if (now() - shown < 100) return;                      // ten pictures a second
      shown = now();
      var s = body.state(), beat = k > 0 && shown - flash < 250;
      lab.big(p.hidden ? null : beat ? '●' : b ? got + ' of ' + b[0] : p.id === 'turn' ? Math.abs(s.heading - mark) + '°' : '');
      lab.live({ text: p.title, how: p.how, kind: p.id, n: n + 1, of: plan.length, got: got, want: b ? b[0] : 0, beat: beat, z: s.height, air: s.air, head: p.id === 'turn' ? s.heading - mark : 0, steady: s.steady, tempo: s.tempo, rest: s.rest || '' });
    }
  }

  // The picture on the TV: a person of lines who does what the phone feels, or a table with the phone on it.
  var LINE = 'fill="none" stroke-linecap="round" stroke-linejoin="round"';
  function phoneAt(x, y, wide, high, back) { return '<rect x="' + (x - wide / 2) + '" y="' + (y - high / 2) + '" width="' + wide + '" height="' + high + '" rx="4" fill="' + (back ? '#475569' : '#facc15') + '" stroke="#fff" stroke-width="3"/>'; }
  /** The lines of the picture for one live message. */
  function drawing(t) {
    if (t.kind === 'faceup' || t.kind === 'facedown') {
      var lies = t.rest === 'faceup' || t.rest === 'facedown', y = lies ? 176 : 112;
      return '<path d="M50 192H350M90 192V290M310 192V290" stroke="#64748b" stroke-width="14" ' + LINE + '/>' + phoneAt(200, y, 120, 18, (lies ? t.rest : t.kind) === 'facedown')
        + (lies ? '' : '<path d="M200 132V158M190 149L200 160L210 149" stroke="#b6c4e6" stroke-width="6" ' + LINE + '/>')
        + '<text x="200" y="60" text-anchor="middle" font-size="30" font-weight="800" fill="#fff">' + (t.rest === 'faceup' ? 'Screen up' : t.rest === 'facedown' ? 'Screen down' : t.rest ? 'Not flat' : 'Not down yet') + '</text>';
    }
    // Seen from the front. The feet stay on the floor unless both are in the air; the knees take what the hips go down.
    var up = t.air ? 46 : 0, down = Math.max(0, Math.min(62, -(t.z || 0) * 170)) * (t.air ? 0 : 1), hip = 186 + down - up, neck = hip - 82, foot = 286 - up;
    var turn = (t.head || 0) * Math.PI / 180, wide = t.kind === 'turn' ? Math.cos(turn) : 1, x = function (v) { return Math.round(200 + v * wide); };
    var bend = 16 + down * 0.62, lift = t.kind === 'steps' && t.got ? 26 : 0, left = t.got % 2 ? lift : 0, right = t.got % 2 ? 0 : lift;
    var leg = function (side, raise) { return 'M' + x(side * 12) + ' ' + hip + 'L' + x(side * bend) + ' ' + ((hip + foot) / 2 - raise * 0.7) + 'L' + x(side * 24) + ' ' + (foot - raise); };
    return '<ellipse cx="200" cy="290" rx="' + (t.air ? 46 : 70) + '" ry="9" fill="#1e2f5c"/>'
      + (t.kind === 'turn' ? '<ellipse cx="200" cy="290" rx="130" ry="20" stroke="#33498a" stroke-width="5" fill="none"/><circle cx="' + Math.round(200 - 130 * Math.sin(turn)) + '" cy="' + Math.round(290 + 20 * Math.cos(turn)) + '" r="11" fill="#facc15"/>' : '')
      + '<path d="' + leg(-1, left) + leg(1, right) + 'M200 ' + hip + 'V' + neck + '" stroke="var(--c)" stroke-width="16" ' + LINE + '/>'
      + '<circle cx="200" cy="' + (neck - 26) + '" r="24" fill="var(--c)"/>'
      + '<path d="M200 ' + (neck + 8) + 'L' + x(-44) + ' ' + (neck + 38) + 'L' + x(-10) + ' ' + (neck + 42) + 'M200 ' + (neck + 8) + 'L' + x(44) + ' ' + (neck + 38) + 'L' + x(10) + ' ' + (neck + 42) + '" stroke="var(--c)" stroke-width="12" ' + LINE + '/>'
      + (t.kind === 'pocket' ? phoneAt(x(22), hip + 26, 18, 32, true) : wide > 0 ? phoneAt(200, neck + 38, 8 + 18 * wide, 44) : '');
  }
  /** The big word beside the picture. */
  function counted(t) {
    if (t.want) return t.got + ' of ' + t.want;
    if (t.kind === 'turn') return Math.abs(t.head || 0) + '°';
    if (t.kind === 'still') return Math.round((t.steady || 0) * 100) + '% steady';
    return t.got ? 'Found!' : '…';
  }
  function tvHtml() {
    return '<style>.sl-body-tv{display:grid;grid-template-columns:auto auto;align-items:center;gap:0 4vw}.sl-body-tv svg{height:56vh;aspect-ratio:4/3;background:#0b1530;border-radius:18px}'
      + '.sl-body-words{width:32vw;color:#fff}.sl-body-title{font-size:3rem;line-height:1.1;font-weight:800}.sl-body-how{font-size:1.7rem;margin:.5rem 0 1.5rem;color:#b6c4e6;font-weight:700}'
      + '.sl-body-count{font-size:3.6rem;font-weight:800;color:#facc15;white-space:nowrap}.sl-body-beat{width:56px;height:56px;border-radius:50%;background:#1e2f5c;margin-top:1rem}.sl-body-beat.on{background:#facc15}.sl-body-beat[hidden]{display:none}.sl-body-n{color:#b6c4e6;font-size:1.3rem;margin-top:1rem}'
      + '.sl-live-one:is(.sl-live-one+*,:has(+.sl-live-one)){.sl-body-tv{grid-template-columns:auto}svg{height:28vh}.sl-body-title{font-size:2.2rem}.sl-body-how{font-size:1.3rem;margin:.2rem 0 .5rem}.sl-body-count{font-size:2.8rem}.sl-body-beat{width:32px;height:32px;margin-top:.3rem}.sl-body-n{display:none}}</style>'
      + '<div class="sl-body-tv"><svg viewBox="0 0 400 310"></svg><div class="sl-body-words"><div class="sl-body-title"></div><div class="sl-body-how"></div><div class="sl-body-count"></div><div class="sl-body-beat" hidden></div><div class="sl-body-n"></div></div></div>';
  }
  function tv(box, t) {
    var put = function (cls, text) { box.querySelector('.sl-body-' + cls).textContent = text; };
    var moving = !!t.kind;
    if (!moving && t.text && PLAN.some(function (p) { return t.text === p.title + '. ' + p.how; })) return;     // the same words come again with the picture
    put('title', moving ? t.text : t.waits ? t.title : t.text === 'Saving …' ? 'Saving …' : 'Get ready');
    put('how', moving || t.waits ? t.how : '');
    put('count', moving ? counted(t) : t.count ? String(t.count) : t.waits ? 'Press I’m ready' : '');
    put('n', moving ? t.n + ' of ' + t.of : '');
    var dot = box.querySelector('.sl-body-beat');
    dot.hidden = !t.want; dot.classList.toggle('on', !!t.beat);
    box.querySelector('svg').innerHTML = drawing(moving ? t : { kind: 'still' });
  }

  var test = { id: 'body', name: 'Your body', icon: '🤸', quick: true, run: run, sum: sum, verdict: verdict, tvHtml: tvHtml, tv: tv,
    parts: { planFor: planFor, score: score, matched: matched, noise: noise, drawing: drawing, counted: counted } };
  if (typeof SH !== 'undefined' && SH.controlTests) SH.controlTests.labTest(test);
  if (typeof module !== 'undefined' && module.exports) module.exports = test;
})();
