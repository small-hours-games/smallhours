// Sensor Lab, "Touch": how many fingers, and are taps, swipes, two thumbs and drawing good enough for a game?
// The kit is public/js/sense/touch.js. It covers the whole screen while it runs: in the probe of 2026-12-31 fingers
// had to fit in a box of less than half the screen, within 4.5 seconds and right after another task. That code does
// count five fingers in a browser, and the phone said it can feel 5 (maxTouchPoints), so the person or the small box is
// the likely reason. This test gives more time, asks again, and says why it saw only one.
(function () {
  'use strict';

  var COLOURS = ['#facc15', '#38bdf8', '#fb7185', '#4ade80', '#c084fc', '#fb923c', '#2dd4bf', '#f472b6', '#a3e635', '#93c5fd'];
  var SPOTS = [[0.25, 0.42], [0.76, 0.8], [0.72, 0.38], [0.3, 0.74]];
  var ARROWS = ['right', 'up', 'left', 'down', 'left', 'right'];
  var WAY = { right: 0, down: 90, left: 180, up: 270 };
  var FIT = { scale: 1.6, turn: 45 };                     // what two fingers must make of the square
  var REACT = 200;                                        // ms: nobody answers sooner, so that finger was late for the one before
  var BOTH = 95;                                          // percent of the time that two thumbs on the glass must be felt
  var LIVE_MS = 100, HIT = 60;                            // pixels: about a finger's width from the middle still hits a button
  var MOVES = 6500;                                       // rows of movement; the file holds 8000 in all
  // What was asked, as a number in the recording ('s' rows), and what the kit made of it ('g' rows).
  var ASK = { tap: 1, swipe: 2, hold: 3, twice: 4, pair: 5, thumbs: 6, draw: 7, edge: 8 };
  var SAW = { Tap: 1, DoubleTap: 2, Hold: 3, Swipe: 4, Throw: 5 };

  function middle(list) { return list.length ? list.slice().sort(function (a, b) { return a - b; })[Math.floor(list.length / 2)] : null; }
  var r1 = function (n) { return n == null ? null : Math.round(n * 10) / 10; };

  /** Points a second while the finger moved: a pause of 100 ms or more is no movement. */
  function rate(times) {
    var n = 0, ms = 0;
    for (var i = 1; i < times.length; i++) { var gap = times[i] - times[i - 1]; if (gap > 0 && gap < 100) { n++; ms += gap; } }
    return n > 5 ? r1(n / ms * 1000) : 0;
  }
  /** Where the finger really was at a time, between two points of its track [{ x, y, t }]. */
  function placeAt(track, t) {
    for (var i = 1; i < track.length; i++) {
      var a = track[i - 1], b = track[i];
      if (a.t <= t && t <= b.t && b.t - a.t < 60) { var k = b.t > a.t ? (t - a.t) / (b.t - a.t) : 1; return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k }; }
    }
    return null;
  }
  /** How far off guesses about the future were, in pixels: the browser's, the kit's, and drawing the last point as it is. */
  function guesses(track, list) {
    var off = { browser: [], own: [], none: [] };
    list.forEach(function (g) {
      var real = placeAt(track, g.t);
      if (real) Object.keys(off).forEach(function (k) { off[k].push(Math.hypot(g[k].x - real.x, g[k].y - real.y)); });
    });
    return { browser: r1(middle(off.browser)), own: r1(middle(off.own)), none: r1(middle(off.none)), n: off.none.length };
  }
  /** Why were there not two fingers? */
  function why(f) {
    if (f.most >= 2) return '';
    if (f.lost) return 'the phone took fingers away';
    if (f.beside) return 'fingers landed beside the box';
    if (!f.most) return 'no finger was felt';
    return f.touches >= 2 ? 'the phone says it can feel ' + f.touches + ', so probably only one was put down' : f.touches === 1 ? 'the phone says it feels only one' : 'one was put down, or the screen feels only one';
  }
  /** Which side of the screen a finger came in from, if it did. */
  function sideOf(x, dir, wide, edge) { return x < edge && dir === 'right' ? 'left' : x > wide - edge && dir === 'left' ? 'right' : ''; }
  /** What is known about swipes from the sides: 'free' only when both were seen to work. */
  function edges(seen, taken) { return taken ? 'taken' : seen.left && seen.right ? 'free' : seen.left ? 'left' : seen.right ? 'right' : ''; }
  var EDGES = { taken: 'the phone takes swipes from the side', free: 'swipes from both sides work', left: 'swipes from the left side work, right not seen', right: 'swipes from the right side work, left not seen' };

  /**
   * Two thumbs that should stay down. blinks: gone for a moment in the same place, which no person does. share: percent
   * of the looks with both felt; a longer gap may be the person or the phone, but no game can call that a kept thumb.
   */
  function thumbWatch() {
    var last = null, looks = 0, both = 0;
    var w = { blinks: 0, share: 0 };
    w.finger = function (f, what) {
      if (what === 'up') last = f;
      if (what === 'down' && last && looks && f.from - last.at < 90 && Math.hypot(f.x - last.x, f.y - last.y) < 40) w.blinks++;
    };
    w.look = function (left, right) { looks++; if (left && right) both++; w.share = r1(both / looks * 100); };
    return w;
  }

  function sum(r) {
    if (r.error) return r.error;
    var out = [r.fingers + (r.fingers === 1 ? ' finger' : ' fingers') + (r.why ? ' (' + r.why + ')' : ''), r.taps + ' of ' + r.tapsof + ' taps' + (r.off == null ? '' : ', ' + Math.round(r.off) + ' px off'), r.swipes + ' of ' + r.swipesof + ' swipes'];
    if (r.slips) out.push(r.slips + ' misread');
    if (r.late) out.push(r.late + ' asked again');
    out.push(r.lost == null ? 'two thumbs not seen' : r.lost ? r.lost + (r.lost === 1 ? ' thumb lost' : ' thumbs lost') : r.both >= BOTH ? 'no thumb lost' : 'both thumbs felt only ' + Math.round(r.both) + '% of the time');
    if (r.delay != null) out.push(Math.round(r.delay) + ' ms to the page');
    if (r.points) out.push(Math.round(r.points) + ' points a second');
    if (r.hold === false) out.push('hold not seen');
    if (r.double === false) out.push('double tap not seen');
    if (r.pinch === false) out.push('pinch and turn not done');
    if (EDGES[r.edges]) out.push(EDGES[r.edges]);
    if (r.size) out.push('finger size');
    if (r.force) out.push('pressure');
    if (r.saved === false) out.push('not saved');
    return out.join(' · ');
  }

  /** One kind of task: one slip is the person's; three, or fewer than half right, and people blame the game. */
  function grade(right, of) {
    if (!of || right / of < 0.5 || of - right > 2) return 0;
    return of - right <= 1 ? 2 : 1;
  }
  /**
   * good: at most one slip in the taps and one in the swipes (by luck a swipe is right 1 time in 4), two fingers and no
   * thumb lost, since one lost thumb in a few seconds ruins a game with a stick. Both thumbs felt 95% of the time: the
   * rest is room for one late look. At most two pictures of a 60 Hz screen (34 ms) from the glass to the page.
   * The same slips count in the quick test. A task nobody touched the screen for is asked again, so being late is no slip.
   */
  function verdict(r) {
    if (!r || r.error || !r.fingers) return 'no';
    var least = Math.min(grade(r.taps, r.tapsof), grade(r.swipes, r.swipesof));
    if (!least) return 'no';
    return least === 2 && r.fingers >= 2 && r.lost === 0 && r.both >= BOTH && r.delay != null && r.delay <= 34 ? 'good' : 'usable';
  }

  // ---- The picture: the same on the phone and the TV, from the same few numbers and words ----
  // dots "id x y;…" and tail "x y;…" in thousandths of the box.
  function pack(list) { return list.map(function (p) { return p.map(Math.round).join(' '); }).join(';'); }
  function unpack(text) { return text ? text.split(';').map(function (p) { return p.split(' ').map(Number); }) : []; }

  function paint(cv, v) {
    var c = cv.getContext('2d'), w = cv.width, h = cv.height, u = Math.min(w, h / 2) / 100;      // u: one hundredth of the width, less on a phone held sideways
    c.clearRect(0, 0, w, h);
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineCap = c.lineJoin = 'round';
    var ring = function (x, y, r, colour, fill) { c.beginPath(); c.arc(x, y, r, 0, 7); if (fill) { c.fillStyle = colour; c.fill(); } else { c.strokeStyle = colour; c.lineWidth = 1.4 * u; c.stroke(); } };
    var words = function (text, x, y, size, colour) { c.font = '800 ' + size * u + 'px system-ui, sans-serif'; c.fillStyle = colour; c.fillText(text, x, y); };
    var mood = v.mood === 'yes' ? '#4ade80' : v.mood === 'no' ? '#fb7185' : '#facc15', mid = 0.58 * h;
    if (v.kind === 'count') words(String(v.count || 0), w / 2, 0.33 * h, 44, '#ffffff');
    if (v.kind === 'tap') { ring(v.tx * w, v.ty * h, 9 * u, mood, true); ring(v.tx * w, v.ty * h, 13 * u, mood); }
    if (v.kind === 'hold' || v.kind === 'twice') { ring(w / 2, mid, 21 * u, mood, true); words(v.kind === 'hold' ? 'HOLD' : '2 ×', w / 2, mid, v.kind === 'hold' ? 12 : 16, '#0b1530'); }
    if (v.kind === 'swipe' || v.kind === 'edge') {
      var from = v.kind === 'edge';
      [from ? (v.dir === 'left' ? [0.17, 0] : [0.83, 180]) : [0.5, WAY[v.dir]]].forEach(function (a) {
        c.save(); c.translate(a[0] * w, mid); c.rotate(a[1] * Math.PI / 180); c.scale(from ? 0.42 : 1, from ? 0.42 : 1);
        c.strokeStyle = mood; c.lineWidth = 9 * u; c.beginPath(); c.moveTo(-26 * u, 0); c.lineTo(26 * u, 0); c.moveTo(6 * u, -20 * u); c.lineTo(26 * u, 0); c.lineTo(6 * u, 20 * u); c.stroke(); c.restore();
      });
    }
    if (v.kind === 'pair') [[FIT.scale, FIT.turn, mood, 1.4], [v.scale || 1, v.turn || 0, '#38bdf8', 3]].forEach(function (q) {
      var half = 15 * u * q[0];
      c.save(); c.translate(w / 2, mid); c.rotate(q[1] * Math.PI / 180); c.strokeStyle = q[2]; c.lineWidth = q[3] * u; c.strokeRect(-half, -half, 2 * half, 2 * half);
      c.beginPath(); c.moveTo(0, -half); c.lineTo(0, -half - 6 * u); c.stroke(); c.restore();
    });
    if (v.kind === 'thumbs') {
      c.fillStyle = 'rgba(56,189,248,0.1)'; c.fillRect(0, 0, w / 2 - u, h); c.fillRect(w / 2 + u, 0, w / 2, h);
      [[0.25, v.lx, v.ly, v.left], [0.75, v.rx, v.ry, v.right]].forEach(function (s) {
        var x = s[0] * w, on = s[3] ? '#4ade80' : '#64748b';
        ring(x, 0.36 * h, 14 * u, on); ring(x + (s[1] || 0) * 14 * u, 0.36 * h - (s[2] || 0) * 14 * u, 6 * u, on, true);
      });
    }
    var tail = unpack(v.tail);
    if (tail.length > 1) {
      c.strokeStyle = '#facc15'; c.lineWidth = 2.4 * u; c.beginPath();
      tail.forEach(function (p) { c.lineTo(p[0] / 1000 * w, p[1] / 1000 * h); });
      c.stroke();
    }
    unpack(v.dots).forEach(function (d) {
      var x = d[1] / 1000 * w, y = d[2] / 1000 * h, colour = COLOURS[d[0] % 10];
      ring(x, y, 11 * u, colour);                          // wide, so that it shows around the finger
      ring(x, y, 6 * u, colour, true); words(String(d[0] + 1), x, y, 8, '#0b1530');
    });
  }

  var ALONE = '.sl-live-touch:first-child:nth-last-child(2)';
  var STYLE = '<style>'
    + '.sl-touch-box{position:fixed;inset:0;z-index:60;height:auto;border:0;border-radius:0;display:block;overflow:hidden;font-size:1rem}'
    + '.sl-touch-box canvas{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}'
    + '.sl-touch-ask{position:absolute;left:20px;right:20px;top:max(76px,8dvh);text-align:center;font-size:1.6rem;line-height:1.25;pointer-events:none;margin:0}'
    + '.sl-touch-stop{position:absolute;top:max(14px,env(safe-area-inset-top));right:14px;min-height:44px;padding:0 18px;border-radius:22px;background:#1e2f5c;border:1px solid #33498a;color:#fff;font-size:1rem;font-weight:700}'
    + '@media (orientation:landscape){.sl-touch-ask{top:16px;left:110px;right:110px;font-size:1.4rem}}'
    // Several phones at once: narrow columns, the picture above the words. One phone alone gets the whole TV.
    // (The last child of the stage is the layer of another test, so alone means second from the end.)
    + '.sl-live-touch{flex:1 1 0;min-width:0;max-width:340px}'
    + '.sl-touch-tv{display:grid;justify-items:center;gap:1.2vh;margin-top:1vh}'
    + '.sl-touch-tv canvas{height:35vh;aspect-ratio:1/2;border-radius:2vh;background:#0b1530;border:.6vh solid #64748b}'
    + '.sl-touch-tv.sl-touch-wide canvas{height:auto;width:100%;aspect-ratio:2/1}'
    + '.sl-touch-side{width:100%;display:grid;gap:.6vh;color:#fff;text-align:center}'
    + '.sl-touch-say{font-size:2.9vh;line-height:1.2;font-weight:800;min-height:10.5vh}'
    + '.sl-touch-num{font-size:6vh;line-height:1;font-weight:800;color:#facc15}.sl-touch-num small{font-size:2.9vh;color:#fff;margin-left:.6vw}'
    + '.sl-touch-list{font-size:2.6vh;line-height:1.2;font-weight:700;color:#b6c4e6;display:grid;gap:.3vh}'
    + '.sl-touch-list div:nth-last-child(n+4){display:none}'
    + '.sl-live-one:first-child:nth-last-child(n+6) .sl-touch-list,.sl-live-one:first-child:nth-last-child(n+6)~.sl-live-touch .sl-touch-list{display:none}'
    + '.sl-live-one:first-child:nth-last-child(n+6) canvas,.sl-live-one:first-child:nth-last-child(n+6)~.sl-live-touch canvas{height:auto;width:100%;max-width:16vh}'
    + ALONE + '{flex:0 1 auto;max-width:none}'
    + ALONE + ' .sl-touch-tv{display:flex;gap:3vw;align-items:center;justify-content:center;margin-top:1.5vh}'
    + ALONE + ' canvas{height:57vh;border-radius:3vh}'
    + ALONE + ' .sl-touch-wide canvas{height:auto;width:46vw}'
    + ALONE + ' .sl-touch-side{width:25vw;gap:1.2vh;text-align:left}'
    + ALONE + ' .sl-touch-say{font-size:3.6vh;line-height:1.25;min-height:13.5vh}'
    + ALONE + ' .sl-touch-num{font-size:11vh}' + ALONE + ' .sl-touch-num small{font-size:3.4vh;margin-left:1vw}'
    + ALONE + ' .sl-touch-list{font-size:2.8vh;line-height:1.25;gap:.4vh}' + ALONE + ' .sl-touch-list div{display:block}'
    + '</style>';

  function tvHtml() {
    return STYLE + '<div class="sl-touch-tv"><canvas width="430" height="860"></canvas><div class="sl-touch-side"><div class="sl-touch-say"></div><div class="sl-touch-num"></div><div class="sl-touch-list"></div></div></div>';
  }
  function tv(box, live) {
    if (live.text) box.querySelector('.sl-touch-say').textContent = live.text;
    if (live.kind == null) return;                         // only new words: the picture stays
    var n = live.now || 0, num = box.querySelector('.sl-touch-num'), list = box.querySelector('.sl-touch-list');
    num.textContent = n;
    var small = document.createElement('small');
    small.textContent = n === 1 ? 'finger' : 'fingers';
    num.appendChild(small);
    if (list.dataset.is !== live.score) {
      list.dataset.is = live.score || '';
      list.textContent = '';
      (live.score || '').split(';').filter(Boolean).forEach(function (line) { var d = document.createElement('div'); d.textContent = line; list.appendChild(d); });
    }
    var cv = box.querySelector('canvas'), wide = !!live.wide;
    if (wide !== cv.width > cv.height) { cv.width = wide ? 860 : 430; cv.height = wide ? 430 : 860; cv.parentElement.classList.toggle('sl-touch-wide', wide); }
    paint(cv, live);
  }

  // ---- The test on the phone ----
  var CARDS = {
    fingers: { picture: '🖐️', title: 'Five fingers', how: 'Put down all five fingers of one hand at the same time, and keep them there' },
    taps: { picture: '👆', title: 'Tap', how: 'Tap each yellow dot' },
    swipes: { picture: '👉', title: 'Swipe', how: 'Swipe the way each arrow points' },
    hold: { picture: '👇', title: 'Press and hold', how: 'Press the circle and keep your finger there' },
    twice: { picture: '✌️', title: 'Double tap', how: 'Tap the circle twice, quickly' },
    pair: { picture: '🤏', title: 'Stretch and turn', how: 'Two fingers on the blue square: stretch and turn it until it fits' },
    thumbs: { picture: '👍', title: 'Two thumbs', how: 'Hold the phone with both hands. Both thumbs down, draw circles with both and do not lift them' },
    draw: { picture: '✏️', title: 'Draw', how: 'Draw fast circles with one finger' },
    edge: { picture: '↔️' },
  };
  async function run(lab) {
    if (!navigator.maxTouchPoints && !('ontouchstart' in window)) { lab.done({ error: 'this screen does not feel fingers' }); return; }
    lab.say('Touch: about ' + (lab.quick ? 'half a minute' : 'one minute') + '. You start every step yourself. Only where and when you touched is saved.', 'Start');
    await lab.go();
    await window.SH.sense.load('touch');
    var kit = window.SH.sense.touch;

    var box = lab.area('sl-touch-box'), w = 1, h = 1;
    box.innerHTML = STYLE + '<canvas></canvas><p class="sl-touch-ask"></p><button type="button" class="sl-touch-stop">Stop</button>';
    var cv = box.querySelector('canvas'), ask = box.querySelector('.sl-touch-ask');
    box.querySelector('.sl-touch-stop').onclick = function () { window.slTestNo(); };

    var from = performance.now(), rows = [], steps = [], moves = 0, ages = [], score = [], frame = 0, sent = 0, slips = 0, late = 0, lastDown = 0;
    var facts = { most: 0, touches: navigator.maxTouchPoints || 0, fullscreen: !!document.fullscreenElement };
    var v = { kind: 'count' }, on = {}, stepAt = 0, track = null, ahead = [], tail = [];
    var clock = function () { return performance.now() - from; };
    function row(kind, t, more) { rows.push([kind, r1(t)].concat(more.map(r1))); }
    function asked(what, a, b) { row('s', clock(), [ASK[what], a || 0, b || 0]); }

    function finger(f, what) {
      var age = performance.now() - f.at;
      if (what === 'down' || what === 'move') ages.push(age);
      if (what === 'down') lastDown = f.from;
      if (what === 'move') {
        if (moves < MOVES) f.fresh.forEach(function (p) { moves++; row('m', p.t - from, [f.id, p.x, p.y, age]); });
        if (track && f.from >= stepAt && f === (track.finger = track.finger || f)) { track.push.apply(track, f.fresh); f.fresh.forEach(function (p) { tail.push([p.x / w * 1000, p.y / h * 1000]); }); tail = tail.slice(-25); }
      } else row(what === 'down' ? 'd' : what === 'up' ? 'u' : 'c', f.at - from, [f.id, f.x, f.y, f.edge ? 1 : 0, f.size || 0, f.force || 0]);
      facts.most = Math.max(facts.most, touch.fingers().length);
      if (on.Finger) on.Finger(f, what);
    }
    var hear = { onFinger: finger };
    Object.keys(SAW).forEach(function (name) {
      hear['on' + name] = function (g) {
        row('g', clock(), [SAW[name], g.finger, name === 'Swipe' ? WAY[g.dir] : name === 'Throw' ? g.angle : g.x, g.speed == null ? g.y : g.speed]);
        if (performance.now() - g.ms < stepAt) return;     // it began before this was asked
        if (on[name]) on[name](g); else if ((on.wrong || []).indexOf(name) >= 0) slips++;
      };
    });
    hear.onPair = function (p) { if (on.Pair) on.Pair(p); };
    hear.onPairEnd = function (p) { if (on.PairEnd) on.PairEnd(p); };
    var touch = kit(box, hear), pad = touch.pad();

    function draw() {
      frame = requestAnimationFrame(draw);
      var down = touch.fingers(), t = performance.now();
      v.count = v.now = down.length; v.wide = w > h;
      if (score.length) score[0] = 'Fingers at once: ' + facts.most;
      v.dots = pack(down.map(function (f) { return [f.id, f.x / w * 1000, f.y / h * 1000]; }));
      v.tail = track ? pack(tail) : '';
      if (track && down[0] && down[0].ahead && down[0].ahead.t > down[0].at && ahead.last !== down[0].ahead) {
        var f = down[0], g = ahead.last = f.ahead, own = kit.ahead(f.points, g.t - f.at);
        ahead.push({ t: g.t, browser: g, own: own, none: { x: f.x, y: f.y } });
        row('a', clock(), [g.t - from, g.x, g.y, own.x, own.y]);
      }
      paint(cv, v);
      if (t - sent >= LIVE_MS) { sent = t; lab.live(Object.assign({ text: ask.textContent, score: score.join(';') }, v), true); }
    }
    /** Waits until something is so, or the time is up; true when it became so. */
    async function until(ms, so) {
      for (var end = performance.now() + ms; performance.now() < end;) { if (so()) return true; await lab.wait(25); }
      return so();
    }
    function say(text) { ask.textContent = text; lab.say(text); sent = 0; }
    async function step(id, text, view, hears) {
      on = {};
      if (touch.fingers().length) {                        // what is still down belongs to the step before
        v = { kind: 'lift' }; say('Lift your fingers');
        await until(1500, function () { return !touch.fingers().length; });
      }
      if (ask.textContent !== text) ask.textContent = '';
      await lab.ready(Object.assign({ title: text, how: '', count: 0 }, CARDS[id], id === 'edge' ? { title: text } : {}));
      stepAt = performance.now();
      steps.push({ id: id, from: Math.round(clock()) });
      v = view; on = hears; say(text);
    }
    /**
     * Asks a list one by one; one(item) shows it and gives true when it was done right. An item for which no finger came
     * down at all says nothing about the phone, so it is asked once more.
     */
    async function askAll(list, one) {
      var right = 0, missed = [];
      async function ask1(item) {
        stepAt = performance.now() + REACT;
        var ok = await one(item), came = lastDown >= stepAt;
        if (ok) right++;
        await mark(ok);
        return ok || came;
      }
      for (var i = 0; i < list.length; i++) if (!await ask1(list[i])) missed.push(list[i]);
      for (; missed.length; late++) await ask1(missed.shift());
      return right;
    }
    async function mark(good) { v.mood = good ? 'yes' : 'no'; await lab.wait(lab.quick ? 150 : 220); }

    // An entry in the history catches Back, so that the room stays. After a Back there is a new one at once: many people
    // swipe twice. A phone may still jump over an entry that was made without a touch, so nothing asks for a second swipe.
    var popped = 0, pushed = false;
    function catchBack() { history.pushState({ touchTest: true }, ''); pushed = true; }
    function onPop() { popped++; pushed = false; catchBack(); }
    function size() { w = box.clientWidth || 1; h = box.clientHeight || 1; var d = Math.min(2, window.devicePixelRatio || 1); cv.width = w * d; cv.height = h * d; }
    window.addEventListener('resize', size);
    var result = {};
    try {
      size(); draw();

      // How many fingers
      var since = 0, was = 0;
      await step('fingers', 'Put down all five fingers of one hand, and keep them there', { kind: 'count' }, {});
      var steady = function (ms) { return function () { var n = touch.fingers().length; if (n !== was) { was = n; since = performance.now(); } return n >= 2 && performance.now() - since > (n >= 5 ? 500 : ms); }; };
      if (!await until(8000, steady(1800))) {
        facts.again = true;
        say(facts.most < 2 ? 'I feel ' + (facts.most ? 'only one finger' : 'no finger') + '. Put both thumbs on the screen' : 'Put down as many as you can, and hold them there');
        await until(6000, steady(700));
      }
      facts.first = facts.most;                            // the steps after this may still show more
      score.push('Fingers at once: ' + facts.most);

      // Taps
      var off = [], hits = 0, spots = lab.quick ? SPOTS.slice(0, 3) : SPOTS, hit = null;
      await step('taps', 'Tap each yellow dot', { kind: 'tap', tx: spots[0][0], ty: spots[0][1] }, { Tap: function (g) { hit = hit || g; }, wrong: ['Hold', 'Swipe', 'Throw'] });
      hits = await askAll(spots, async function (spot) {
        hit = null; v.mood = ''; v.tx = spot[0]; v.ty = spot[1];
        asked('tap', v.tx * w, v.ty * h);
        await until(3500, function () { return hit; });
        var miss = hit ? Math.hypot(hit.x - v.tx * w, hit.y - v.ty * h) : 1e3;
        if (miss <= HIT) off.push(miss);
        return miss <= HIT;
      });
      score.push('Taps: ' + hits + ' of ' + spots.length);

      // Swipes
      var right = 0, wrong = 0, lead = [], speeds = [], got = null, seen = 0, arrows = lab.quick ? ARROWS.slice(0, 4) : ARROWS;
      await step('swipes', 'Swipe the way the arrow points', { kind: 'swipe', dir: arrows[0] }, {
        Swipe: function (g) { got = got || g; seen = performance.now(); }, wrong: ['Hold'],
        Finger: function (f, what) { if (what === 'up' && f.swiped && seen) { lead.push(performance.now() - seen); seen = 0; } },
        Throw: function (g) { speeds.push(g.speed); },
      });
      right = await askAll(arrows, async function (dir) {
        got = null; v.mood = ''; v.dir = dir;
        asked('swipe', WAY[dir]);
        await until(3500, function () { return got; });
        if (got && got.dir !== dir) wrong++;
        return !!got && got.dir === dir;
      });
      score.push('Swipes: ' + right + ' of ' + arrows.length);

      if (!lab.quick) {
        // Hold, double tap
        var held = false, twice = false;
        await step('hold', 'Press the circle and hold it', { kind: 'hold' }, { Hold: function () { held = true; }, wrong: ['Swipe', 'DoubleTap'] });
        asked('hold');
        await until(6000, function () { return held; });
        await mark(held);
        await step('twice', 'Lift. Now tap the circle twice, quickly', { kind: 'twice' }, { DoubleTap: function () { twice = true; }, wrong: ['Hold', 'Swipe'] });
        asked('twice');
        await until(6000, function () { return twice; });
        await mark(twice);
        score.push('Hold: ' + (held ? 'yes' : 'no') + '. Double tap: ' + (twice ? 'yes' : 'no'));

        // Pinch and turn; letting go and taking hold again goes on from there
        var base = { scale: 1, turn: 0 }, pairAt = performance.now();
        var fits = function () { return Math.abs(v.scale / FIT.scale - 1) < 0.14 && Math.abs(v.turn - FIT.turn) < 9; };
        await step('pair', 'Two fingers: stretch and turn the blue square until it fits', { kind: 'pair', scale: 1, turn: 0 }, {
          Pair: function (p) { v.scale = base.scale * p.scale; v.turn = base.turn + p.turn; }, PairEnd: function () { base = { scale: v.scale, turn: v.turn }; },
        });
        asked('pair', FIT.scale, FIT.turn);
        var pinch = await until(15000, fits);
        facts.pair = { scale: v.scale, turn: v.turn, ms: Math.round(performance.now() - pairAt) };
        await mark(pinch);
        score.push('Pinch and turn: ' + (pinch ? 'yes' : 'no'));
      }

      // Two thumbs. A thumb is lost when the phone takes it, or when it is gone for a moment in the same place.
      var lost = null, watch = thumbWatch(), taken = touch.lost;
      await step('thumbs', 'Both thumbs down. Draw circles with both, and do not lift them', { kind: 'thumbs' }, { Finger: watch.finger });
      asked('thumbs');
      if (await until(6000, function () { return pad.left.held && pad.right.held; })) {
        await until(lab.quick ? 2300 : 3500, function () {
          watch.look(pad.left.held, pad.right.held);
          Object.assign(v, { left: pad.left.held, right: pad.right.held, lx: pad.left.x, ly: pad.left.y, rx: pad.right.x, ry: pad.right.y });
          return false;
        });
        lost = watch.blinks + touch.lost - taken;
        facts.thumbs = { blinks: watch.blinks, taken: touch.lost - taken };
      }
      facts.lost = touch.lost;                             // before the edges, where the phone may take one by right
      score.push(lost == null ? 'Two thumbs: not seen' : 'Both thumbs felt: ' + Math.round(watch.share) + '%');

      if (!lab.quick) {
        // Drawing
        await step('draw', 'Draw fast circles with one finger', { kind: 'draw' }, {});
        track = []; tail = [];
        asked('draw');
        if (await until(6000, function () { return track.length; })) await lab.wait(2300);
        facts.guess = guesses(track, ahead);
        result.points = rate(track.map(function (p) { return p.t; }));
        track = null;
        score.push('Points a second: ' + Math.round(result.points));

        // From the sides, one at a time. When the phone takes the first as Back, the second is not asked for.
        var sides = { left: false, right: false }, gone = function () { return popped || touch.lost > taken; };
        taken = touch.lost;
        window.addEventListener('popstate', onPop);
        catchBack();
        for (var side of ['left', 'right']) {
          await step('edge', 'Slide one finger in from the ' + side + ' side of the phone', { kind: 'edge', dir: side }, {
            Swipe: function (g) {
              var f = touch.fingers().filter(function (x) { return x.id === g.finger; })[0], from = f && sideOf(f.fromX, g.dir, w, kit.EDGE);
              if (from) { sides[from] = true; if (from === side) v.mood = 'yes'; }
            },
          });
          asked('edge', side === 'left' ? 1 : 2);
          await until(6000, function () { return gone() || sides[side]; });
          await until(gone() ? 1500 : 300, function () { return popped; });      // Back comes after the finger was taken
          if (gone()) break;
        }
        if (gone()) { on = {}; v = { kind: 'lift' }; say('Your phone took that swipe for itself. Lift your finger'); await lab.wait(1200); }
        facts.edge = { left: sides.left, right: sides.right, back: popped, taken: touch.lost - taken };
        result.edges = edges(sides, gone());
        Object.assign(result, { hold: held, double: twice, pinch: pinch });
      }

      say('Saving …');
      Object.assign(facts, { beside: touch.beside, lead: r1(middle(lead)), throwing: r1(middle(speeds)), wrong: wrong, width: w, height: h });
      Object.assign(result, {
        fingers: facts.most, why: why(facts), taps: hits, tapsof: spots.length, off: r1(middle(off)), swipes: right, swipesof: arrows.length,
        slips: slips, late: late, lost: lost, both: watch.share, delay: r1(middle(ages)), size: touch.has.size, force: touch.has.force,
      });
    } finally {
      cancelAnimationFrame(frame);
      touch.stop();
      window.removeEventListener('resize', size);
      window.removeEventListener('popstate', onPop);
      if (pushed) history.back();
      if (!lab.stopped) lab.area(null);
    }
    result.saved = await lab.save({ result: result, facts: facts, steps: steps, rows: rows });
    lab.done(result);
  }

  var test = { id: 'touch', name: 'Touch', icon: '🖐️', quick: true, run: run, sum: sum, verdict: verdict, tvHtml: tvHtml, tv: tv, parts: { rate: rate, placeAt: placeAt, guesses: guesses, why: why, sideOf: sideOf, edges: edges, thumbWatch: thumbWatch, pack: pack, unpack: unpack } };
  if (typeof SH !== 'undefined' && SH.controlTests) SH.controlTests.labTest(test);
  if (typeof module !== 'undefined' && module.exports) module.exports = test;
})();
