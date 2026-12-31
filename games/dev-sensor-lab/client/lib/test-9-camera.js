// Sensor Lab, "Camera": is the camera good enough to be a sensor? Look around with it (the picture against the gyro), cover
// the lens like a button, show it something red, aim at rings on the TV like taking a photo, and wave at the front camera.
// The player sees the live picture on his own phone. No picture is kept or sent, only the numbers worked out from it.
(function () {
  'use strict';

  // How long each part takes, ms. Together at most about 43 s, quick 20 s
  var LONG = { look: 6000, covers: 4, red: 5000, aim: 10000, of: 3, waves: 4 }, QUICK = { look: 3000, covers: 2, red: 0, aim: 5000, of: 1, waves: 2 };
  var EVERY = 1850, READ = 1300;                                  // one cover or wave, and the time to read what to do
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
  function missBy(p, target) { return 100 * Math.hypot(p.x - target[0], (p.y - target[1]) * 9 / 16); }
  var WHY = { NotAllowedError: 'the camera was not allowed', NotFoundError: 'no camera found', NotReadableError: 'another app is using the camera' };

  async function run(lab) {
    var plan = lab.quick ? QUICK : LONG, rows = [], steps = [], from = 0, cam = null, words = '', picture = {}, drawnAt = 0;
    var frames = [], covered = [], waved = [], red = null, at = { x: 0, y: 0 }, step = '';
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

    say('The camera as a sensor. The phone asks if it may use it. You see the picture here on your phone only: no picture is saved or sent, just numbers.', 'Start');
    await lab.go();
    try {
      await SH.sense.load('camera');
      var codes = {}; codes[CODE_TEXT] = CODE_AT;
      cam = SH.sense.camera({
        use: ['move', 'cover'], spots: SPOTS, codes: codes,
        onCover: function (down, ms) { if (down) covered.push(ms); note(down ? 2 : 3, ms); picture.dark = down; if (step === 'cover' && down) picture.n = Math.min(picture.of, (picture.n || 0) + 1); show(true); },
        onWave: function (way, ms) { waved.push({ way: way, ms: ms }); note(4, ms, way === 'right' ? 1 : -1); picture.way = way; picture.n = (picture.n || 0) + 1; show(true); },
        onColour: function (_name, ms) { red = ms; note(5, ms); },
        onPicture: function (c) {
          frames.push({ step: step, t: c.ms, work: c.work, late: c.late });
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
        if (from) rows.push(['m', e.timeStamp - from, g.x, g.y, g.z, w.alpha, w.beta, w.gamma]);
      });
      say('Opening the camera on the back. Allow it if the phone asks.');
      var openFrom = performance.now(), wrong = await open('back');
      if (wrong) { lab.done({ error: wrong }); return; }
      var opened = performance.now() - openFrom;
      from = performance.now(); rows = [];
      var end = from + (lab.quick ? 19500 : 43000);

      begin('look');
      say('Hold the phone upright. Look around slowly with it: left, right, up and down');
      await lab.wait(500 + plan.look);
      var gyro = cam.gyro();

      // The hand is still now: how far the held picture slides tells later what the gyro alone would have drifted ('a' rows)
      cam.hold();
      begin('cover', { n: 0, of: plan.covers });
      say('Hold it still. At every NOW, cover the camera on the back with a finger and let go');
      var covers = await asking(plan.covers, function () { picture.now = true; show(true); });

      if (plan.red) {
        begin('red', { share: 0 });
        say('Show the camera something red, close by');
        cam.use(['move', 'cover', 'colour']); cam.want('red');
        for (var w = 0; w < plan.red && red === null; w += 100) await lab.wait(100);
        if (red !== null) { picture.good = true; show(true); await lab.wait(500); }
      }

      // Aim at the TV like taking a photo: the cross on the phone shows the truth, the rings say where that is
      begin('aim');
      cam.use(['mark', 'code', 'cover']);
      cam.expose(-1);
      var tap = null, shots = [], box = document.getElementById('slArea'), last = null, aimEnd = Math.min(performance.now() + plan.aim, end - 1500 - READ - plan.waves * EVERY);
      box.addEventListener('pointerdown', function (e) { e.preventDefault(); if (tap) tap(e.timeStamp); });
      for (var i = 0; i < plan.of && performance.now() < aimEnd; i++) {
        picture = { tx: TARGETS[i][0], ty: TARGETS[i][1], n: i + 1, of: plan.of };
        say('Like taking a photo of the TV: put the yellow circle on the ' + (i ? 'next ' : '') + 'target, then tap');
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

      var c = pair(covers, covered, 1500), right = waves.map(function (t, i) { return pair([t], waved.filter(function (v) { return v.way === (i % 2 ? 'left' : 'right'); }).map(function (v) { return v.ms; }), 1700); });
      var backs = frames.filter(function (f) { return f.step !== 'wave' && f.step !== 'done'; }), looks = backs.filter(function (f) { return f.step === 'look'; }), aims = backs.filter(function (f) { return f.step === 'aim'; });
      var fronts = frames.filter(function (f) { return f.step === 'wave'; }).slice(3), hits = right.filter(function (p) { return p.hits; }), of = function (key) { return shots.map(function (s) { return s[key]; }).filter(function (v) { return v !== null; }); };
      var result = {
        rate: rate(looks), front: rate(fronts), opened: Math.round(opened), work: r1(part(looks.map(function (f) { return f.work; }), 0.5) || 0), aimwork: r1(part(aims.map(function (f) { return f.work; }), 0.5) || 0),
        late: Math.round(part(looks.map(function (f) { return f.late; }), 0.5) || 0),
        cover: c.hits, covers: covers.length, falses: c.falses, wave: hits.length, waves: waves.length, wrong: waved.length - hits.length,
        rings: of('mark').length, codes: of('code').length, of: plan.of,
      };
      if (c.waits.length) result.answer = Math.round(part(c.waits, 0.5));
      if (gyro) Object.assign(result, { move: Math.round(gyro.agree * 100) / 100, behind: gyro.lag, scale: Math.round(gyro.scale * 100) / 100 });
      if (result.rings) result.off = r1(mean(of('mark')));
      if (result.codes) result.codeoff = r1(mean(of('code')));
      if (plan.red) result.red = red !== null;
      result.saved = await lab.save({ result: result, steps: steps, rows: rows, facts: { gyro: gyro, shots: shots, answers: c.waits, reader: cam.reader, front: front || 'ok', slow: part(looks.map(function (f) { return f.work; }), 0.9) } });
      lab.done(result);
    } finally {
      lab.onMotion(null);
      if (cam) cam.stop();
      if (!lab.stopped) { lab.big(null); lab.area(null); }
    }
  }
  function rate(list) { return list.length > 2 ? r1((list.length - 1) / (list[list.length - 1].t - list[0].t) * 1000) : 0; }

  function sum(r) {
    var out = [r.rate + ' pictures a second, ' + r.work + ' ms work each, ' + r.late + ' ms old'];
    out.push(r.move == null ? 'turning not compared' : 'follows the gyro ' + Math.round(r.move * 100) + '%');
    out.push('lens covered ' + r.cover + ' of ' + r.covers + (r.falses ? ', ' + r.falses + ' false' : ''));
    out.push('waves ' + r.wave + ' of ' + r.waves + (r.wrong > 0 ? ', ' + r.wrong + ' wrong' : ''));
    if (r.red != null) out.push(r.red ? 'red found' : 'red not found');
    out.push(r.off == null ? 'TV not found' : 'TV found, off by ' + r.off + '%');
    if (r.saved === false) out.push('not saved');
    return out.join(' · ');
  }
  /**
   * The work has to fit beside a game: at 24 pictures a second there are 42 ms for each, and half of that is the most that
   * leaves room for the page (good); at 33 ms two of three screen updates are missed, so more is a no. Under 20 pictures a
   * second a quick wave falls between them. Following the gyro for 90% is close enough to correct its drift, 80% shows only
   * the direction. A button must always answer, and never by itself. 4% of a 55 inch TV is a button of 10 cm.
   * One kind that works is worth a game, so 'usable' asks for the lens or the movement, not for everything.
   */
  function verdict(r) {
    if (r.error || !r.rate) return 'no';
    var button = r.covers > 0 && r.cover / r.covers >= 0.75 && r.falses <= 1, all = r.covers > 0 && r.cover === r.covers && !r.falses;
    if (r.rate >= 20 && r.work <= 20 && r.late <= 120 && r.move >= 0.9 && all && r.waves > 0 && r.wave / r.waves >= 0.75 && r.off != null && r.off <= 4) return 'good';
    return r.rate >= 15 && r.work <= 33 && (button || r.move >= 0.8) ? 'usable' : 'no';
  }

  // The picture on the TV. While people aim it fills the whole screen, so that percent of it are percent of the TV; next to
  // somebody with another test it stays a box, and then the rings are small. Everything moves with transform only.
  var STYLE = '<style>'
    + '.sl-live-camera{flex:1 1 0;min-width:0;max-width:calc((72vh - 60px)*16/9)}'
    + '.sl-camera-tv{position:relative;aspect-ratio:16/9;width:100%;border-radius:18px;background:#0b1530;overflow:hidden;container-type:inline-size;color:#fff;font-weight:800}'
    + '.sl-camera-full{position:fixed;inset:0;z-index:60;aspect-ratio:auto;border-radius:0;background:#04070f}'
    + '.sl-camera-tv [hidden]{display:none!important}'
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
    + '.sl-camera-aim .sl-camera-target{width:4.4cqw;aspect-ratio:1;border-radius:50%;border:.7cqw solid #facc15;background:radial-gradient(circle,#facc15 0 18%,transparent 20%)}'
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
      + '<div class="sl-camera-text"></div></div>';
  }
  function put(dot, x, y) { dot.hidden = x == null; if (x != null) { dot.style.left = percent(x); dot.style.top = percent(y); } }
  function tv(box, live) {
    var frame = box.querySelector('.sl-camera-tv'), find = function (cls) { return frame.querySelector('.sl-camera-' + cls); }, step = live.step || '';
    var words = live.text || '';
    if (live.step === undefined) { find('text').textContent = words; return; }     // only new words: the picture follows at once
    var tests = box.parentNode ? Array.prototype.slice.call(box.parentNode.querySelectorAll('.sl-live-one')) : [], full = step === 'aim' && tests.every(function (t) { return t.classList.contains('sl-live-camera'); });
    frame.classList.toggle('sl-camera-full', full);
    frame.querySelectorAll('[data-step]').forEach(function (e) { e.hidden = e.dataset.step !== step; });
    if (full && tests.length > 1) words = box.querySelector('.sl-live-head').textContent + ': ' + words;
    find('text').textContent = words;
    if (step === 'look') find('dots').style.transform = 'translate(' + (-(live.x || 0) * 0.26).toFixed(1) + 'cqw,' + (-(live.y || 0) * 0.26).toFixed(1) + 'cqw)';
    if (step === 'cover') { find('lens').classList.toggle('sl-camera-dark', !!live.dark); find('lens').textContent = live.now && !live.dark ? 'NOW' : live.n + '/' + live.of; }
    if (step === 'red') { find('red').querySelector('i').style.transform = 'scaleY(' + (live.good ? 1 : live.share || 0) + ')'; find('red').querySelector('b').textContent = live.good ? '✓' : ''; }
    if (step === 'wave') {
      find('wave').querySelector('span').style.transform = 'translateX(' + (live.way === 'right' ? 18 : live.way === 'left' ? -18 : 0) + 'cqw)';
      find('wave').querySelector('b').textContent = live.now ? (live.ask === 'left' ? '← NOW' : 'NOW →') : live.n + ' seen';
    }
    if (step === 'aim') { put(find('target'), live.tx, live.ty); put(find('shot'), live.sx, live.sy); find('shot').classList.toggle('sl-camera-good', !!live.good); }
  }

  var test = { id: 'camera', name: 'Camera', icon: '📷', quick: true, run: run, sum: sum, verdict: verdict, tvHtml: tvHtml, tv: tv, parts: { pair: pair, missBy: missBy, CODE: CODE } };
  if (typeof SH !== 'undefined' && SH.controlTests) SH.controlTests.labTest(test);
  if (typeof module !== 'undefined' && module.exports) module.exports = test;
})();
