// Sensor Lab, "Camera": is the camera good enough to be a sensor? Look around with it (the picture against the gyro), cover
// the lens like a button, show it something red, aim at rings on the TV like taking a photo, and wave at the front camera.
// The player sees the live picture on his own phone. No picture is kept or sent, only the numbers worked out from it.
(function () {
  'use strict';

  // How long each part takes, ms. Together at most about 48 s, quick 20 s
  var LONG = { look: 6000, covers: 4, red: 9000, aim: 40000, of: 3, waves: 4 }, QUICK = { look: 3000, covers: 2, red: 0, aim: 15000, of: 1, waves: 2 };
  var EVERY = 2200, READ = 800;                                   // one cover or wave, and the time to read what to do
  var LIVE = 100;
  // What the TV shows while people aim: rings with their middles here, a QR code in the middle, and one target at a time.
  var SPOTS = [[0.2, 0.2], [0.8, 0.2], [0.8, 0.8], [0.2, 0.8]], TARGETS = [[0.33, 0.55], [0.67, 0.45], [0.5, 0.85]];
  var RING = 0.15, CODE_TEXT = 'SH-TV', CODE_HIGH = 0.26;         // of the height of the TV; the code without its white edge
  var CODE = ['#######..#....#######', '#.....#.##.##.#.....#', '#.###.#....#..#.###.#', '#.###.#....##.#.###.#', '#.###.#.#.###.#.###.#', '#.....#...##..#.....#',
    '#######.#.#.#.#######', '.........#...........', '#.#.#.#..##.#...#..#.', '.#..#..##.##.#.#..#..', '###..#####.#.###...#.', '##.###...#####.####.#', '####.####..#.###...#.',
    '........#.....#....#.', '#######...#.#...#.##.', '#.....#..#....#...###', '#.###.#.#.#.#.#.##..#', '#.###.#...##.#.#.###.', '#.###.#.####.###..#.#', '#.....#....###.###.##', '#######.#.##.###..#.#'];
  var CODE_AT = (function () { var y = CODE_HIGH / 2, x = y * 9 / 16; return [[0.5 - x, 0.5 - y], [0.5 + x, 0.5 - y], [0.5 + x, 0.5 + y], [0.5 - x, 0.5 + y]]; })();

  function r1(n) { return Math.round(n * 10) / 10; }
  function part(list, share) { return list.length ? list.slice().sort(function (a, b) { return a - b; })[Math.floor((list.length - 1) * share)] : null; }
  function mean(list) { return list.length ? list.reduce(function (a, b) { return a + b; }, 0) / list.length : null; }
  /** Each time asked takes the first time seen within `most` ms after it. What is left over was seen without being asked. */
  function pair(asked, seen, most) {
    var left = seen.slice(), waits = [];
    asked.forEach(function (a) { var i = left.findIndex(function (s) { return s > a && s < a + most; }); if (i >= 0) waits.push(left.splice(i, 1)[0] - a); });
    return { hits: waits.length, falses: left.length, waits: waits };
  }
  /**
   * How often the person did what was asked, as far as the camera can tell: something happened in the picture within `most` ms.
   * Without this a phone would be blamed for a NOW that nobody answered. A miss with nothing in the picture can still be
   * a finger on another lens, so the line for people says what was not seen.
   */
  function tries(asked, frames, most, happened) {
    return asked.map(function (a) { return frames.filter(function (f) { return f.t > a && f.t < a + most && happened(f); }).length >= 2; });
  }
  /** The numbers for sum() and verdict(), from what was asked and what was seen. All times are on one clock, ms. */
  function measure(d) {
    var of = function (step) { return d.frames.filter(function (f) { return f.step === step; }); }, half = function (list, key) { return part(list.map(function (f) { return f[key]; }), 0.5); };
    var looks = of('look'), covers = of('cover'), aims = of('aim'), fronts = of('wave').slice(3), out = {};
    // Lens. In the red step a thing is held close to the lens on purpose: a press there says nothing.
    var c = pair(d.covers, d.covered.filter(function (p) { return p.step !== 'red'; }).map(function (p) { return p.ms; }), 1500);
    var calm = covers.filter(function (f) { return f.t < d.covers[0]; }), light = half(calm, 'light'), detail = half(calm, 'detail');
    var over = tries(d.covers, covers, 1500, function (f) { return f.light < 0.6 * light || f.detail < 0.5 * detail; });
    out.cover = c.hits; out.covers = d.covers.length; out.falses = c.falses;
    out.covertry = d.covers.filter(function (a, i) { return over[i] || d.covered.some(function (p) { return p.ms > a && p.ms < a + 1500; }); }).length;
    // Waves. The hand has to come back: a wave the other way after the right one is no mistake. Before the first NOW people get ready.
    var waved = d.waved.filter(function (w) { return w.ms > d.waves[0]; }), right = 0, back = 0, moved = tries(d.waves, fronts, 1700, function (f) { return f.stir > 0.06; }), tried = 0;
    d.waves.forEach(function (a, i) {
      var mine = waved.filter(function (w) { return w.ms > a && w.ms < a + EVERY; }), way = i % 2 ? 'left' : 'right', hit = mine.findIndex(function (w) { return w.way === way; });
      if (hit >= 0) { right += 1; if (mine[hit + 1] && mine[hit + 1].way !== way) back += 1; }
      if (mine.length || moved[i]) tried += 1;
    });
    out.wave = right; out.waves = d.waves.length; out.wavetry = tried; out.wrong = waved.length - right - back;
    // Pictures. When the gyro could be compared, the whole delay is known, also in a browser that does not say when a picture was taken.
    out.rate = rate(looks); out.front = rate(fronts); out.work = r1(half(looks, 'work') || 0);
    if (aims.length) out.aimwork = r1(half(aims, 'work'));
    var ready = half(looks, 'ready'), timed = looks.length > 0 && looks.every(function (f) { return f.timed; });
    if (d.gyro) { out.move = Math.round(d.gyro.agree * 100) / 100; out.late = Math.round(ready + Math.max(0, d.gyro.lag)); }      // a gyro may be late as well
    else if (timed) out.late = Math.round(ready);
    if (d.angle != null) out.turned = d.angle >= 40;
    // The TV: only a tap says that the person was aiming; `seen` is in how many of the pictures the rings were found
    var marks = d.shots.map(function (s) { return s.mark; }).filter(function (v) { return v !== null; });
    out.taps = d.shots.length; out.of = d.of; out.rings = marks.length;
    if (aims.length) out.seen = Math.round(100 * aims.filter(function (f) { return f.rings; }).length / aims.length);
    if (marks.length) out.off = r1(mean(marks));
    if (d.red != null) out.red = d.red;
    return { result: out, waits: c.waits, timed: timed };
  }
  function missBy(p, target) { return 100 * Math.hypot(p.x - target[0], (p.y - target[1]) * 9 / 16); }
  var WHY = { NotAllowedError: 'the camera was not allowed', NotFoundError: 'no camera found', NotReadableError: 'another app is using the camera' };

  async function run(lab) {
    var plan = lab.quick ? QUICK : LONG, rows = [], steps = [], from = 0, cam = null, words = '', picture = {}, drawnAt = 0;
    var frames = [], covered = [], waved = [], red = null, at = { x: 0, y: 0 }, step = '', angle = null, turnAt = 0;
    function show(now) {
      var t = performance.now();
      if (!now && t - drawnAt < LIVE) return;
      drawnAt = t;
      lab.live(Object.assign({ text: words, step: step }, picture), true);
    }
    function say(text, go) { words = text; lab.say(text, go); show(true); }
    function begin(id, more) { step = id; picture = more || {}; steps.push({ id: id, from: Math.round(performance.now() - from) }); }
    function note(kind, t) { rows.push(['t', t - from, kind].concat(Array.prototype.slice.call(arguments, 2))); }

    async function open(side) {
      try {
        await Promise.race([cam.start(side), lab.wait(25000).then(function () { throw new Error('the camera did not start'); })]);
      } catch (err) { if (lab.stopped) throw err; return WHY[err.name] || err.message || 'the camera did not start'; }
      var box = lab.area('sl-camera-view'), video = cam.video();
      box.style.position = 'relative'; box.style.overflow = 'hidden';
      video.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;object-fit:cover' + (side === 'front' ? ';transform:scaleX(-1)' : '');
      var cross = document.createElement('div');
      cross.style.cssText = 'position:absolute;left:50%;top:50%;width:56px;height:56px;margin:-28px;box-sizing:border-box;border-radius:50%;border:3px solid #facc15;box-shadow:0 0 0 2px #0b1530;background:radial-gradient(circle,#facc15 0 3px,transparent 4px)';
      cross.hidden = side === 'front';
      box.append(video, cross);
      video.play().catch(function () {});                         // some browsers pause it when it comes into the page
      return null;
    }
    /** Says NOW n times and remembers when. */
    async function asking(n, each) {
      var asked = [];
      await lab.wait(READ);
      for (var i = 0; i < n; i++) {
        each(i);
        lab.big('NOW');
        asked.push(performance.now()); note(1, asked[i], i);
        await lab.wait(900);
        lab.big(null);
        picture.now = false; show(true);
        await lab.wait(EVERY - 900);
      }
      return asked;
    }

    /** A card before each step: what the camera sees meanwhile belongs to nothing. */
    async function card(icon, title, how) { step = 'wait'; await lab.ready({ picture: icon, title: title, how: how }); }

    say('The camera as a sensor. The phone asks if it may use it. You see the picture here on your phone only: no picture is saved or sent, just numbers.', 'Start');
    await lab.go();
    try {
      await SH.sense.load('camera');
      var codes = {}; codes[CODE_TEXT] = CODE_AT;
      cam = SH.sense.camera({
        use: ['move', 'cover'], spots: SPOTS, codes: codes,
        onCover: function (down, ms) { if (down) covered.push({ ms: ms, step: step }); note(down ? 2 : 3, ms); picture.dark = down; if (step === 'cover' && down) picture.n = Math.min(picture.of, (picture.n || 0) + 1); show(true); },
        onWave: function (way, ms) { waved.push({ way: way, ms: ms }); note(4, ms, way === 'right' ? 1 : -1); picture.way = way; picture.n = (picture.n || 0) + 1; show(true); },
        onColour: function (_name, ms) { red = ms; note(5, ms); },
        onPicture: function (c) {
          if (step === 'wait') return;
          frames.push({ step: step, t: c.ms, work: c.work, ready: performance.now() - c.ms, timed: c.late !== null, light: c.light, detail: c.detail, stir: c.stir, rings: !!c.point });
          rows.push(['f', c.ms - from, c.x, c.y, c.turn, c.sure, c.light, c.detail, c.red, c.stir, c.stirAt, c.colours && c.colours.red, c.late, c.work]);
          if (step === 'cover' && c.away) rows.push(['a', c.ms - from, c.away.x, c.away.y, c.away.turn, c.away.sure]);
          if (step === 'aim') rows.push(['k', c.ms - from, c.rings, c.point && c.point.x * 100, c.point && c.point.y * 100, c.point && c.point.seen, c.code && c.code.x * 100, c.code && c.code.y * 100, c.code && c.code.work]);
          if (step === 'look' && c.sure > 0.3) { at.x = Math.max(-60, Math.min(60, at.x - c.x)); at.y = Math.max(-60, Math.min(60, at.y - c.y)); picture.x = at.x; picture.y = at.y; }
          if (step === 'red') picture.share = Math.min(1, c.colours.red / 0.12);
          if (step === 'aim') picture.seen = c.point ? c.point.seen : 0;
          show(false);
        },
      });
      lab.onMotion(function (e) {
        cam.motion(e);
        var g = e.accelerationIncludingGravity || {}, w = e.rotationRate || {};
        if (step === 'look' && w.alpha != null) {
          angle = (angle || 0) + Math.hypot(w.alpha, w.beta) * Math.min(100, turnAt ? e.timeStamp - turnAt : 0) / 1000;      // degrees in all
          turnAt = e.timeStamp;
        }
        if (from && step !== 'wait') rows.push(['m', e.timeStamp - from, g.x, g.y, g.z, w.alpha, w.beta, w.gamma]);
      });
      say('Opening the camera on the back. Allow it if the phone asks.');
      var openFrom = performance.now(), wrong = await open('back');
      if (wrong) { lab.done({ error: wrong }); return; }
      var opened = performance.now() - openFrom;
      from = performance.now(); rows = [];

      await card('👀', 'Look around', 'Hold the phone upright and look around slowly with it: left, right, up and down');
      begin('look');
      say('Hold the phone upright. Look around slowly with it: left, right, up and down');
      await lab.wait(500 + plan.look);
      var gyro = cam.gyro();

      // The hand is still now: how far the held picture slides tells later what the gyro alone would have drifted ('a' rows)
      await card('🙈', 'Cover the camera', 'Hold the phone still. At every NOW, cover the camera on the back with a finger and let go');
      cam.hold();
      begin('cover', { n: 0, of: plan.covers });
      say('Hold it still. At every NOW, cover the camera on the back with a finger and let go');
      var covers = await asking(plan.covers, function () { picture.now = true; show(true); });

      if (plan.red) {
        await card('🟥', 'Something red', 'Find something red. Hold it a hand’s width in front of the camera on the back');
        begin('red', { share: 0 });
        say('Show the camera something red, a hand’s width in front of it');
        cam.use(['move', 'cover', 'colour']); cam.want('red');
        for (var w = 0; w < plan.red && red === null; w += 100) await lab.wait(100);
        if (red !== null) { picture.good = true; show(true); await lab.wait(500); }
      }

      // Aim at the TV like taking a photo: the cross on the phone shows the truth, the rings say where that is
      await card('🎯', 'Aim at the TV', 'Like taking a photo of the TV: put the yellow circle on the target, then tap');
      begin('aim');
      cam.use(['mark', 'code', 'cover']);
      cam.expose(-1);
      var tap = null, shots = [], box = document.getElementById('slArea'), last = null, aimEnd = performance.now() + plan.aim;
      box.addEventListener('pointerdown', function (e) { e.preventDefault(); if (tap) tap(e.timeStamp); });
      for (var i = 0; i < plan.of && performance.now() < aimEnd; i++) {
        picture = { tx: TARGETS[i][0], ty: TARGETS[i][1], n: i + 1, of: plan.of };
        say('Like taking a photo of the TV: put the yellow circle on your ' + (i ? 'next ' : '') + 'target, then tap');
        var hit = await Promise.race([new Promise(function (ok) { tap = ok; }), lab.wait(aimEnd - performance.now()).then(function () { return null; })]);
        tap = null;
        if (hit === null) break;
        last = cam.now() || {};
        var shot = { mark: last.point ? missBy(last.point, TARGETS[i]) : null, code: last.code ? missBy(last.code, TARGETS[i]) : null };
        shots.push(shot);
        note(6, hit, i, shot.mark, shot.code);
        Object.assign(picture, last.point ? { sx: last.point.x, sy: last.point.y } : {}, { good: shot.mark !== null && shot.mark < 4 });
        show(true);
        await lab.wait(450);
      }

      await card('👋', 'Wave', 'Hold the phone still. At every NOW, wave your other hand past the screen, the way it says');
      begin('wave', { n: 0, of: plan.waves });
      say('Now the front camera. Hold the phone still …');
      cam.use(['wave']);
      var front = await open('front'), waves = [];
      if (!front) {
        say('Hold the phone still. At every NOW, wave your other hand past the screen, the way it says');
        waves = await asking(plan.waves, function (i) { picture.now = true; picture.way = null; picture.ask = i % 2 ? 'left' : 'right'; say('Wave your hand once, to the ' + picture.ask); });
      }
      cam.stop();
      lab.area(null);
      begin('done');
      say('Saving …');

      var got = measure({ frames: frames, covers: covers, covered: covered, waves: waves, waved: waved, gyro: gyro, angle: angle, shots: shots, of: plan.of, red: plan.red ? red !== null : null }), result = got.result;
      var codeOff = shots.map(function (s) { return s.code; }).filter(function (v) { return v !== null; });
      // timed: this browser says when a picture was taken. ready: how long after that (or after it reached the page) it was worked out
      result.saved = await lab.save({ result: result, steps: steps, rows: rows, facts: {
        gyro: gyro, angle: angle, timed: got.timed, ready: part(frames.filter(function (f) { return f.step === 'look'; }).map(function (f) { return f.ready; }), 0.5), opened: opened,
        shots: shots, codeoff: mean(codeOff), answers: got.waits, reader: cam.reader, front: front || 'ok', slow: part(frames.filter(function (f) { return f.step === 'look'; }).map(function (f) { return f.work; }), 0.9),
      } });
      lab.done(result);
    } finally {
      lab.onMotion(null);
      if (cam) cam.stop();
      if (!lab.stopped) { lab.big(null); lab.area(null); }
    }
  }
  function rate(list) { return list.length > 2 ? r1((list.length - 1) / (list[list.length - 1].t - list[0].t) * 1000) : 0; }

  function sum(r) {
    if (r.error) return r.error;
    var out = [r.rate + ' pictures a second, ' + r.work + ' ms work each' + (r.late == null ? '' : ', ' + r.late + ' ms late')], wavetry = r.waves - r.wavetry, covertry = r.covers - r.covertry;
    if (verdict(r) === null) out.unshift('too little was done to judge, try again');
    out.push(r.move != null ? 'follows the gyro ' + Math.round(r.move * 100) + '%' : r.turned == null ? 'no gyro to compare with' : r.turned ? 'too little in the picture to follow' : 'the phone was not turned');
    out.push((r.covertry ? 'lens covered ' + r.cover + ' of ' + r.covertry : 'no finger seen on this lens') + (r.covertry && covertry ? ' (' + covertry + ' without a finger)' : '') + (r.falses ? ', ' + r.falses + ' false' : ''));
    out.push(!r.waves ? 'front camera did not open' : (r.wavetry ? 'waves ' + r.wave + ' of ' + r.wavetry : 'no hand seen') + (r.wavetry && wavetry ? ' (' + wavetry + ' without a hand)' : '') + (r.wrong > 0 ? ', ' + r.wrong + ' wrong' : '') + (r.front < 20 ? ', only ' + r.front + ' pictures a second' : ''));
    if (r.red != null) out.push(r.red ? 'red found' : 'no red seen');
    out.push((r.taps ? (r.rings ? 'TV found at ' + r.rings + ' of ' + r.taps + (r.taps === 1 ? ' tap' : ' taps') + ', off by ' + r.off + '%' : 'TV not found') : r.seen ? 'TV seen, but nobody tapped' : 'nobody aimed at the TV') + (r.aimwork == null ? '' : ', ' + r.aimwork + ' ms work each'));
    if (r.saved === false) out.push('not saved');
    return out.join(' · ');
  }
  /**
   * The work has to fit beside a game: at 24 pictures a second there are 42 ms for each, and half of that is the most that
   * leaves room for the page (good); at 33 ms two of three screen updates are missed, so more is a no. The rings on the TV are
   * the heavy part and count the same, but a game can do without them: too slow there is 'usable'. Under 20 pictures a second a
   * quick wave falls between them. Following the gyro for 90% is close enough to correct its drift, 80% shows only
   * the direction. A button must always answer, and never by itself. 4% of a 55 inch TV is a button of 10 cm.
   * One kind that works is worth a game, so 'usable' asks for the lens or the movement, not for everything.
   * 'good' needs all of it done and right: what nobody did is not proven. Only what was tried can give a 'no'; when neither
   * the lens nor the movement works and one of them was not tried, the answer is null: not known.
   */
  function verdict(r) {
    if (!r || r.error || !r.rate || r.rate < 15 || r.work > 33) return 'no';
    var button = r.covertry >= 2 && r.cover / r.covertry >= 0.75 && r.falses <= 1, moves = r.move >= 0.8;
    if (!button && !moves) return (r.falses > 1 || r.covertry >= 2) && r.turned !== false ? 'no' : null;
    var lens = r.covertry >= r.covers - (r.covers > 2 ? 1 : 0) && r.cover === r.covertry && !r.falses;
    var hand = r.front >= 20 && r.wavetry >= r.waves - (r.waves > 2 ? 1 : 0) && r.wave / r.wavetry >= 0.75 && !r.wrong;
    var aim = r.taps >= Math.min(2, r.of) && r.rings === r.taps && r.off <= 4 && r.aimwork <= 20;
    return button && r.rate >= 20 && r.work <= 20 && r.late <= 120 && r.move >= 0.9 && lens && hand && aim && r.red !== false ? 'good' : 'usable';
  }

  // The picture on the TV. While people aim it fills the whole screen, so that percent of it are percent of the TV; next to
  // somebody with another test it stays a box, and then the rings are small. People who aim at the same time share one screen:
  // the pictures lie on top of each other, only the lowest has the rings, and everybody has a target in his own colour. Everything moves with transform only.
  var STYLE = '<style>'
    + '.sl-live-camera{flex:1 1 0;min-width:0;max-width:calc((72vh - 60px)*16/9)}'
    + '.sl-camera-tv{position:relative;aspect-ratio:16/9;width:100%;border-radius:18px;background:#0b1530;overflow:hidden;container-type:inline-size;color:#fff;font-weight:800}'
    + '.sl-camera-full{position:fixed;inset:0;z-index:60;aspect-ratio:auto;border-radius:0;background:#04070f}'
    + '.sl-camera-tv [hidden]{display:none!important}.sl-camera-over{background:none}.sl-camera-over svg{display:none}'
    + '.sl-camera-text{position:absolute;left:4%;right:4%;top:4%;font-size:3.4cqw;line-height:1.2;text-align:center}'
    + '.sl-camera-full .sl-camera-text{top:2.5%;font-size:2.2cqw}'
    + '.sl-camera-mid{position:absolute;left:0;right:0;top:27%;bottom:5%;display:grid;place-items:center;overflow:hidden}'
    + '.sl-camera-dots{position:absolute;inset:-60%;background:radial-gradient(circle,#38bdf8 0 .5cqw,transparent .55cqw) 0 0/6cqw 6cqw;transition:transform .1s linear}'
    + '.sl-camera-eye{position:relative;width:26cqw;aspect-ratio:3/4;border:.8cqw solid var(--c);border-radius:2cqw;box-shadow:0 0 0 60cqw #0b1530d9}'
    + '.sl-camera-lens{width:25cqw;aspect-ratio:1;border-radius:50%;border:1.2cqw solid var(--c);display:grid;place-items:center;font-size:6cqw;background:radial-gradient(circle at 38% 32%,#dbeafe 0 7%,#2563eb 9%,#12306e 60%)}'
    + '.sl-camera-lens.sl-camera-dark{background:#020409}'
    + '.sl-camera-red{width:27cqw;aspect-ratio:1;border-radius:50%;border:1cqw solid #ef4444;display:grid;place-items:center;overflow:hidden;position:relative;font-size:6cqw}'
    + '.sl-camera-red i{position:absolute;inset:0;background:#ef4444;transform-origin:bottom}.sl-camera-red b{position:relative}'
    + '.sl-camera-wave{display:grid;justify-items:center;font-size:5cqw;gap:1cqw}.sl-camera-wave span{font-size:13cqw;line-height:1;transition:transform .35s ease-out}'
    + '.sl-camera-aim svg,.sl-camera-aim i{position:absolute;transform:translate(-50%,-50%)}'
    + '.sl-camera-aim .sl-camera-target{width:4.4cqw;aspect-ratio:1;border-radius:50%;border:.7cqw solid var(--t,#facc15);background:radial-gradient(circle,var(--t,#facc15) 0 .5cqw,transparent .55cqw)}'
    + '.sl-camera-names{position:absolute;left:4%;right:4%;bottom:1.5%;display:flex;justify-content:center;gap:2cqw;font-size:2cqw;white-space:nowrap}'
    + '.sl-camera-aim .sl-camera-shot{width:1.8cqw;aspect-ratio:1;border-radius:50%;background:#fb7185;border:.3cqw solid #fff}.sl-camera-aim .sl-camera-shot.sl-camera-good{background:#4ade80}'
    + '</style>';
  function percent(n) { return (n * 100).toFixed(2) + '%'; }
  function tvHtml() {
    // The ring of public/js/sense/camera.js: its dark edge is 9 wide, the white ring 7
    var ring = '<circle r="4.5" fill="#000"/><circle r="3" fill="none" stroke="#fff"/><circle r="1" fill="#fff"/>', dots = '';
    CODE.forEach(function (row, y) { row.split('').forEach(function (c, x) { if (c === '#') dots += 'M' + x + ' ' + y + 'h1v1h-1z'; }); });
    return STYLE + '<div class="sl-camera-tv">'
      + '<div class="sl-camera-mid" data-step="look" hidden><div class="sl-camera-dots"></div><div class="sl-camera-eye"></div></div>'
      + '<div class="sl-camera-mid" data-step="cover" hidden><div class="sl-camera-lens"></div></div>'
      + '<div class="sl-camera-mid" data-step="red" hidden><div class="sl-camera-red"><i></i><b></b></div></div>'
      + '<div class="sl-camera-mid" data-step="wave" hidden><div class="sl-camera-wave"><span>👋</span><b></b></div></div>'
      + '<div class="sl-camera-aim" data-step="aim" hidden>'
      + SPOTS.map(function (s) { return '<svg viewBox="-4.5 -4.5 9 9" style="left:' + percent(s[0]) + ';top:' + percent(s[1]) + ';height:' + percent(RING * 9 / 7) + '">' + ring + '</svg>'; }).join('')
      + '<svg viewBox="-3 -3 27 27" shape-rendering="crispEdges" style="left:50%;top:50%;height:' + percent(CODE_HIGH * 27 / 21) + '"><path fill="#cbd5e1" d="M-3-3h27v27h-27z"/><path d="' + dots + '"/></svg>'
      + '<i class="sl-camera-target"></i><i class="sl-camera-shot"></i></div>'
      + '<div class="sl-camera-text"></div><div class="sl-camera-names"></div></div>';
  }
  function put(dot, x, y) { dot.hidden = x == null; if (x != null) { dot.style.left = percent(x); dot.style.top = percent(y); } }
  /** Everybody who aims now, on one screen. All of them are set each time, because the lowest one may just have finished. */
  function share(tests) {
    var frames = tests.map(function (t) { return t.querySelector('.sl-camera-full'); }), aiming = tests.filter(function (_t, i) { return frames[i]; });
    aiming.forEach(function (t, i) {
      var frame = t.querySelector('.sl-camera-full'), text = frame.querySelector('.sl-camera-text'), names = frame.querySelector('.sl-camera-names'), target = frame.querySelector('.sl-camera-target'), many = aiming.length > 1;
      frame.classList.toggle('sl-camera-over', i > 0);
      // The targets are the same for all, so that phones can be compared: then they lie around each other
      target.style.width = many ? 3.6 + 2.2 * i + 'cqw' : '';
      if (many) target.style.setProperty('--t', 'var(--c)'); else target.style.removeProperty('--t');
      names.textContent = '';
      if (!many) return;
      if (i) { text.textContent = ''; return; }
      text.textContent = 'Like taking a photo: put the yellow circle on the target in your colour, then tap';
      aiming.forEach(function (o) {
        var name = document.createElement('b');
        name.textContent = o.querySelector('.sl-live-head').textContent.trim();
        name.style.color = getComputedStyle(o).getPropertyValue('--c');
        names.appendChild(name);
      });
    });
  }
  function tv(box, live) {
    var frame = box.querySelector('.sl-camera-tv'), find = function (cls) { return frame.querySelector('.sl-camera-' + cls); }, step = live.step || '';
    var words = live.text || '';
    if (live.step === undefined) { if (!frame.classList.contains('sl-camera-full')) find('text').textContent = words; return; }     // only new words: the picture follows at once
    var tests = box.parentNode ? Array.prototype.slice.call(box.parentNode.querySelectorAll('.sl-live-one')) : [], full = step === 'aim' && tests.every(function (t) { return t.classList.contains('sl-live-camera'); });
    frame.classList.toggle('sl-camera-full', full);
    if (!full) { frame.classList.remove('sl-camera-over'); find('names').textContent = ''; }
    frame.querySelectorAll('[data-step]').forEach(function (e) { e.hidden = e.dataset.step !== step; });
    find('text').textContent = words;
    share(tests);
    if (step === 'look') find('dots').style.transform = 'translate(' + (-(live.x || 0) * 0.26).toFixed(1) + 'cqw,' + (-(live.y || 0) * 0.26).toFixed(1) + 'cqw)';
    if (step === 'cover') { find('lens').classList.toggle('sl-camera-dark', !!live.dark); find('lens').textContent = live.now && !live.dark ? 'NOW' : live.n + '/' + live.of; }
    if (step === 'red') { find('red').querySelector('i').style.transform = 'scaleY(' + (live.good ? 1 : live.share || 0) + ')'; find('red').querySelector('b').textContent = live.good ? '✓' : ''; }
    if (step === 'wave') {
      find('wave').querySelector('span').style.transform = 'translateX(' + (live.way === 'right' ? 18 : live.way === 'left' ? -18 : 0) + 'cqw)';
      find('wave').querySelector('b').textContent = live.now ? (live.ask === 'left' ? '← NOW' : 'NOW →') : live.n + ' seen';
    }
    if (step === 'aim') { put(find('target'), live.tx, live.ty); put(find('shot'), live.sx, live.sy); find('shot').classList.toggle('sl-camera-good', !!live.good); }
  }

  var test = { id: 'camera', name: 'Camera', icon: '📷', quick: true, run: run, sum: sum, verdict: verdict, tvHtml: tvHtml, tv: tv, parts: { pair: pair, measure: measure, missBy: missBy, CODE: CODE } };
  if (typeof SH !== 'undefined' && SH.controlTests) SH.controlTests.labTest(test);
  if (typeof module !== 'undefined' && module.exports) module.exports = test;
})();
