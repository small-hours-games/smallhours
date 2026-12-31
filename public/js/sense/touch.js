// Small Hours - Touch: up to ten fingers on one box, and what they mean.
//
//   await SH.sense.load('touch');
//   var touch = SH.sense.touch(box, {
//     onSwipe: function (s) {},     // while the finger still moves: { dir: 'left'|'right'|'up'|'down', angle, speed, x, y, ms, finger }
//     onThrow: function (s) {},     // when it lets go: { vx, vy, speed, angle, ... }; speed 0 when it stopped first
//     onTap, onDoubleTap, onHold,   // { x, y, ms, finger }. A double tap is also two taps: onTap never waits
//     onPair: function (p) {},      // two fingers: { scale, turn, dx, dy, x, y }, all since the second came down; onPairEnd
//     onFinger: function (f, what) {},  // every finger: 'down', 'move', 'up', or 'lost' (the phone took it)
//   });
//   touch.fingers()                 // those down now: { id, x, y, points, fresh, ahead, edge, ... }
//   var pad = touch.pad();          // two thumbs: pad.left and pad.right are { held, x, y, size }, x and y -1..1, y up
//   var pad = touch.pad({ one: true });   // the whole box is one stick: pad.left
//   touch.has.size, touch.has.force // true once this phone is seen to measure them; then finger.size and finger.force
//   touch.lost                      // how many fingers the phone took away
//   touch.stop();
//
// Places are CSS pixels from the top left corner of the box, speeds pixels a second, angles degrees: 0 is right, 90 is
// up. `turn` is clockwise. finger.id is the lowest free number from 0 and stays until that finger is lifted.
// For drawing: finger.fresh holds every point since the last 'move' (the measured phone gives 120 a second and 60
// events), and finger.ahead where the browser thinks the finger is going: draw it, but never keep it.
//
// The pad: a thumb that has pushed its stick keeps it until it is lifted, also while it holds still. Only a finger that
// never moved since it came down (a resting palm, or a thumb that waits in the middle) gives the stick to another one
// that slides on the same half. A palm that slid first keeps the stick: the pad cannot tell it from a thumb.
//
// Three things a game must do itself:
//   - Give it a box that fills the screen. Fingers that land beside the box are not counted, and there the page's own
//     gestures may start, which takes the others away too. touch.beside is the most seen there at once.
//   - Put nothing important within EDGE pixels of the screen's sides and bottom: the phone keeps those for Back and Home.
//   - Not ask for a slow, tiny drag: the browser keeps back the first 10 to 15 pixels while it could still be a tap.
//
// Falls back to: big buttons (onTap). No finger size or pressure on the phone measured so far, so never need them.
//
// PROVEN on a real Android phone (2026-12-31): 120 points a second in 60 events; size and pressure are not measured.
// NOT PROVEN: everything else. More than one finger, the swipe and throw limits, the thumb pad, and which edge swipes
// the phone takes have only been tried with made-up fingers. Not tested on iPhone (which reports at most 5 fingers).
(function () {
  'use strict';

  var MOST = 10;
  var SLOP = 12;                           // pixels: less is a finger that stands still
  var TAP_MS = 280, AGAIN_MS = 320, AGAIN_PX = 48, HOLD_MS = 450;
  var SWIPE_PX = 36, SWIPE_MS = 350, SWIPE_SPEED = 250;
  var SPAN_MS = 70, REST_MS = 50;          // speed is measured over this long; a finger silent for this long has stopped
  var KEEP = 24;                           // points kept per finger: 200 ms at 120 a second
  var EDGE = 30;                           // Android's Back gesture starts about this near the side
  var KINDS = 4;                           // a phone that always says the same size or pressure measures none

  var DEG = 180 / Math.PI;
  function angleOf(dx, dy) { return Math.atan2(-dy, dx) * DEG || 0; }
  function dirOf(dx, dy) { return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up'; }

  /** Speed at the newest point: the best straight line through the last SPAN_MS. One bad point hardly matters. */
  function speedOf(points) {
    var last = points[points.length - 1], n = 0, t = 0, x = 0, y = 0, tt = 0, tx = 0, ty = 0;
    for (var i = points.length - 1; i >= 0 && last.t - points[i].t <= SPAN_MS; i--) {
      var p = points[i], pt = p.t - last.t, px = p.x - last.x, py = p.y - last.y;
      n++; t += pt; x += px; y += py; tt += pt * pt; tx += pt * px; ty += pt * py;
    }
    var under = n * tt - t * t;
    if (n < 2 || under < 1) return { vx: 0, vy: 0 };
    return { vx: (n * tx - t * x) / under * 1000, vy: (n * ty - t * y) / under * 1000 };
  }
  /** Where the finger will be `ms` after its newest point, if it goes straight on. */
  function ahead(points, ms) {
    var v = speedOf(points), p = points[points.length - 1];
    return { x: p.x + v.vx * ms / 1000, y: p.y + v.vy * ms / 1000 };
  }

  /** Does the phone measure this at all? feed(value) returns true from the moment it has said enough different things. */
  function honest() {
    var seen = [];
    return function (v) {
      if (seen.length < KINDS && Number.isFinite(v) && v > 0) { v = Math.round(v * 50) / 50; if (seen.indexOf(v) < 0) seen.push(v); }
      return seen.length >= KINDS;
    };
  }

  /**
   * Fingers in, meanings out: emit(name, what, more). Knows no page, only numbers.
   * key: any name for a finger that is down, such as its pointerId. o.pair: two fingers belong together, so they
   * are not two swipes.
   */
  function reader(o, emit) {
    var down = [], lastTap = null, pair = null;
    var find = function (key) { return down.filter(function (f) { return f.key === key; })[0]; };
    function about(f, more) { return Object.assign({ x: f.x, y: f.y, ms: f.at - f.from, finger: f.id }, more); }

    function pairNow(start) {
      var a = down[0], b = down[1], dx = b.x - a.x, dy = b.y - a.y, angle = Math.atan2(dy, dx) * DEG;
      var x = (a.x + b.x) / 2, y = (a.y + b.y) / 2, far = Math.max(20, Math.hypot(dx, dy));
      if (start) { pair = { a: a, b: b, far: far, angle: angle, x0: x, y0: y, turn: 0, scale: 1 }; a.paired = b.paired = true; }
      pair.turn += ((angle - pair.angle + 540) % 360) - 180;      // the short way round, so that it can go on past a whole turn
      pair.angle = angle; pair.scale = far / pair.far; pair.x = x; pair.y = y;
    }
    function pairFacts() { return { scale: pair.scale, turn: pair.turn, dx: pair.x - pair.x0, dy: pair.y - pair.y0, x: pair.x, y: pair.y }; }

    function add(key, p, more) {
      if (find(key)) end(key, p.t, 'lost');                       // it came down twice, so its end was never told
      if (down.length >= MOST) return null;
      var id = 0;
      while (down.some(function (f) { return f.id === id; })) id++;
      var f = Object.assign({ key: key, id: id, x: p.x, y: p.y, fromX: p.x, fromY: p.y, from: p.t, at: p.t, points: [p], fresh: [p], moved: false }, more);
      down.push(f);
      emit('Finger', f, 'down');
      if (o.pair && !pair && down.length === 2) pairNow(true);
      return f;
    }
    /** All its new points in one call. A point that was told before (raw and ordinary events tell the same) is left out. */
    function move(key, list, more) {
      var f = find(key);
      if (!f) return;
      Object.assign(f, more);
      f.fresh = list.filter(function (p) { var is = p.t > f.at; if (is) { f.at = p.t; f.points.push(p); } return is; });
      if (!f.fresh.length) {
        var same = list[list.length - 1], end = f.points[f.points.length - 1];      // some browsers give one bunch one time: the last place counts
        if (!same || same.t !== end.t || (same.x === end.x && same.y === end.y)) return;
        f.points[f.points.length - 1] = same; f.fresh = [same];
      }
      if (f.points.length > KEEP) f.points.splice(0, f.points.length - KEEP);
      f.x = f.points[f.points.length - 1].x; f.y = f.points[f.points.length - 1].y;
      var dx = f.x - f.fromX, dy = f.y - f.fromY, far = Math.hypot(dx, dy);
      if (far > SLOP) f.moved = true;
      emit('Finger', f, 'move');
      if (pair && (f === pair.a || f === pair.b)) { pairNow(false); emit('Pair', pairFacts()); }
      if (!f.swiped && !f.held && !f.paired && far >= SWIPE_PX && f.at - f.from <= SWIPE_MS) {
        var v = speedOf(f.points), speed = Math.hypot(v.vx, v.vy);
        if (speed >= SWIPE_SPEED) { f.swiped = true; emit('Swipe', about(f, { dir: dirOf(dx, dy), angle: angleOf(dx, dy), speed: speed })); }
      }
    }
    function end(key, t, how) {
      var f = find(key);
      if (!f) return;
      down.splice(down.indexOf(f), 1);
      var still = t - f.at, was = f.at;
      f.at = Math.max(t, f.at);
      emit('Finger', f, how || 'up');
      if (pair && (f === pair.a || f === pair.b)) {
        emit('PairEnd', pairFacts());
        pair = null;
        if (down.length >= 2) pairNow(true);
      }
      if (how === 'lost' || f.paired) return;
      if (f.moved) {
        var v = still > REST_MS ? { vx: 0, vy: 0 } : speedOf(f.points);
        emit('Throw', about(f, { vx: v.vx, vy: v.vy, speed: Math.hypot(v.vx, v.vy), angle: angleOf(v.vx, v.vy), moving: was - f.from }));
      } else if (!f.held && f.at - f.from <= TAP_MS) {
        emit('Tap', about(f));
        if (lastTap && f.from - lastTap.t <= AGAIN_MS && Math.hypot(f.x - lastTap.x, f.y - lastTap.y) <= AGAIN_PX) { lastTap = null; emit('DoubleTap', about(f)); }
        else lastTap = { t: f.at, x: f.x, y: f.y };
      }
    }
    /** A finger that does nothing sends nothing, so somebody must look at the clock HOLD_MS after it came. */
    function tick(t) {
      down.forEach(function (f) {
        if (f.held || f.moved || f.paired || t - f.from < HOLD_MS) return;
        f.held = true;
        emit('Hold', { x: f.x, y: f.y, ms: t - f.from, finger: f.id });
      });
    }
    return {
      down: add, move: move, tick: tick,
      up: function (key, t) { end(key, t, 'up'); },
      lose: function (key, t) { end(key, t, 'lost'); },
      fingers: function () { return down.slice(); },
    };
  }

  /** A stick that is wherever the thumb lands. Past its edge it follows, so turning back works at once. */
  function stick(o) {
    var R = (o && o.radius) || 56, DEAD = 0.12, cx = 0, cy = 0;
    var s = { held: false, x: 0, y: 0, size: 0, angle: 0, cx: 0, cy: 0 };
    s.down = function (p) { cx = p.x; cy = p.y; s.held = true; s.move(p); };
    s.move = function (p) {
      var dx = p.x - cx, dy = p.y - cy, far = Math.hypot(dx, dy);
      if (far > R) { cx = p.x - dx / far * R; cy = p.y - dy / far * R; far = R; dx = p.x - cx; dy = p.y - cy; }
      s.size = Math.max(0, (far / R - DEAD) / (1 - DEAD));
      s.x = far ? dx / far * s.size : 0; s.y = far ? -dy / far * s.size || 0 : 0;
      s.angle = s.size ? angleOf(dx, dy) : s.angle;               // the last way it pointed stays
      s.cx = cx; s.cy = cy;
    };
    s.up = function () { s.held = false; s.x = s.y = s.size = 0; };
    return s;
  }

  /**
   * Two sticks that never lose a thumb. A finger belongs to the half it landed on until it is lifted, however far it
   * slides. More fingers on the same half wait: they take over when the first is lifted, or when they move and the
   * first never has (then that was a palm). A thumb that once pushed the stick may hold it still for as long as it likes.
   */
  function pad(o) {
    var sticks = { left: stick(o), right: stick(o) }, crew = { left: [], right: [] };
    function spot(f) { return { x: f.x, y: f.y }; }
    function feed(f, what) {
      var side = ['left', 'right'].filter(function (s) { return crew[s].some(function (c) { return c.id === f.id; }); })[0];
      if (what === 'down') {
        side = o.one || f.x < o.width() / 2 ? 'left' : 'right';
        crew[side].push({ id: f.id, at: spot(f), last: spot(f), used: false });
        if (crew[side].length === 1) sticks[side].down(f);
        return;
      }
      if (!side) return;
      var list = crew[side], i = list.findIndex(function (c) { return c.id === f.id; }), me = list[i], first = list[0];
      if (what === 'move') {
        me.last = spot(f);
        if (Math.hypot(f.x - me.at.x, f.y - me.at.y) > SLOP) me.used = true;
        if (i > 0 && me.used && !first.used) { list.splice(i, 1); list.unshift(me); sticks[side].down(me.at); i = 0; }
        if (i === 0) sticks[side].move(f);
        return;
      }
      list.splice(i, 1);
      if (i > 0) return;
      sticks[side].up();
      if (list.length) sticks[side].down(list[0].last);
    }
    return { left: sticks.left, right: sticks.right, feed: feed };
  }

  /** The kit on a page. See the top of this file. */
  function make(box, o) {
    o = o || {};
    var pads = [], undo = [], size = honest(), force = honest(), rect = null, over = false, holds = new Set();
    var touch = { has: { size: false, force: false }, lost: 0, beside: 0 };
    var read = reader({ pair: !!(o.onPair || o.onPairEnd) }, function (name, what, more) {
      if (name === 'Finger') { if (more === 'lost') touch.lost++; pads.forEach(function (p) { p.feed(what, more); }); }
      if (o['on' + name]) o['on' + name](what, more);
    });
    function on(target, name, fn, how) { target.addEventListener(name, fn, how); undo.push(function () { target.removeEventListener(name, fn, how); }); }
    // The finger's own time: a busy page hands touches over late. Some old browsers count from 1970.
    function at(e) { var now = performance.now(); return e.timeStamp > 0 && Math.abs(now - e.timeStamp) < 10000 ? e.timeStamp : now; }
    function point(e) { return { x: e.clientX - rect.left, y: e.clientY - rect.top, t: at(e) }; }
    function onButton(e) { return e.target.closest && e.target.closest('button, a, input'); }
    function feel(e) {
      if (e.pointerType !== 'touch') return {};
      touch.has.size = size(e.width); touch.has.force = force(e.pressure);
      return { size: touch.has.size ? Math.max(e.width, e.height) : null, force: touch.has.force ? e.pressure : null };
    }
    function moved(e) {
      if (!rect) return;
      var list = e.getCoalescedEvents ? e.getCoalescedEvents() : [], more = feel(e), next = e.type === 'pointermove' && e.getPredictedEvents ? e.getPredictedEvents() : [];
      if (!list.length) list = [e];
      if (e.type === 'pointermove') more.ahead = next.length ? point(next[next.length - 1]) : null;
      read.move(e.pointerId, list.map(point), more);
    }
    function loseAll() { read.fingers().forEach(function (f) { read.lose(f.key, performance.now()); }); }

    // Without these the browser scrolls, zooms, selects or opens a menu, and takes the fingers away for it.
    var style = { touchAction: 'none', userSelect: 'none', webkitUserSelect: 'none', webkitTouchCallout: 'none', overscrollBehavior: 'none' }, before = {};
    Object.keys(style).forEach(function (k) { before[k] = box.style[k]; box.style[k] = style[k]; });
    undo.push(function () { Object.keys(before).forEach(function (k) { box.style[k] = before[k] || ''; }); });
    var stop = function (e) { if (e.cancelable && !onButton(e)) e.preventDefault(); };
    ['contextmenu', 'gesturestart', 'dragstart'].forEach(function (n) { on(box, n, stop); });
    on(box, 'touchmove', stop, { passive: false });
    on(box, 'touchstart', stop, { passive: false });
    on(window, 'touchstart', function (e) {
      touch.beside = Math.max(touch.beside, Array.prototype.filter.call(e.touches, function (t) { return !box.contains(t.target); }).length);
    }, { passive: true });

    on(box, 'pointerdown', function (e) {
      if (onButton(e) || (e.pointerType === 'mouse' && e.button)) return;
      rect = box.getBoundingClientRect();
      // Without this a finger on a child is gone when the game redraws that child.
      try { box.setPointerCapture(e.pointerId); } catch { /* lifted already */ }
      var near = Math.min(e.clientX, innerWidth - e.clientX, innerHeight - e.clientY) < EDGE;
      read.down(e.pointerId, point(e), Object.assign({ edge: near }, feel(e)));
      var hold = setTimeout(function () { holds.delete(hold); read.tick(performance.now()); }, HOLD_MS + 5);
      holds.add(hold);
    });
    undo.push(function () { holds.forEach(clearTimeout); });
    on(box, 'pointermove', moved);
    on(box, 'pointerrawupdate', moved);    // where it exists it comes before the frame, so up to 16 ms sooner
    on(box, 'pointerup', function (e) { read.up(e.pointerId, at(e)); });
    on(box, 'pointercancel', function (e) { read.lose(e.pointerId, at(e)); });
    // Should the end of a touch ever go missing, no thumb stays stuck: no finger on the glass is none here either.
    ['touchend', 'touchcancel'].forEach(function (n) { on(window, n, function (e) { if (!e.touches.length) loseAll(); }); });
    on(window, 'blur', loseAll);
    on(document, 'visibilitychange', function () { if (document.hidden) loseAll(); });

    touch.fingers = read.fingers;
    touch.pad = function (how) {
      var p = pad(Object.assign({ width: function () { return rect ? rect.width : innerWidth; } }, how));
      pads.push(p);
      return p;
    };
    touch.stop = function () { if (over) return; over = true; undo.forEach(function (fn) { fn(); }); };
    return touch;
  }

  var parts = { reader: reader, pad: pad, stick: stick, speedOf: speedOf, ahead: ahead, honest: honest, dirOf: dirOf, EDGE: EDGE };
  Object.assign(make, parts);
  if (typeof SH !== 'undefined' && SH.sense) SH.sense.add('touch', make);
  if (typeof module !== 'undefined' && module.exports) module.exports = Object.assign({ make: make }, parts);
})();
