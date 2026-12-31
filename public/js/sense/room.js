// Small Hours - Sense: where the phone is in the room, in metres, with the camera (WebXR "immersive-ar").
//
//   await SH.sense.load('room');                      // before the button is shown: start() must follow a touch at once
//   if (await SH.sense.room.has()) ...                // does this phone have it at all?
//   var room = SH.sense.room({
//     root: box,                                      // an element with your texts and buttons: all the person sees of the page
//     onPlace: function (p) {}, onEnd: function (byPerson) {}, onReset: function () {},
//     onCrouch: function (down) {}, onSwing: function (s) {},       // s: { t, speed, right, up, ahead } (m/s)
//   });
//   button.onclick = async function () { if (!await room.start()) say(room.problem); };
//   room.centre();                                    // here is the middle, and the camera looks straight ahead
//                                                     // after onReset the map began anew: call centre() and stand() again
//   room.stand();                                     // this is how high the phone is when the person stands
//   room.now()   { t, tracked, fresh, right, up, ahead, yaw, pitch, speed, vel }
//                metres from the middle, degrees (yaw to the left, pitch up), metres a second. tracked: false means that
//                the phone has lost its place; the numbers are then the last known ones.
//   room.stop();                                      // the camera closes. Always call it when the game ends
//
// What the person notices: the phone asks for the camera, the camera picture fills the screen and the page is hidden.
// Only `root` is shown, over the picture, and it is hidden again afterwards. The back button ends it at any time
// (onEnd(true); a start() that gave false calls no onEnd), so a game must be able to go on without it. The picture never reaches this page: only numbers do.
// While it runs the page's own requestAnimationFrame may stand still; use onPlace or timers.
//
// Limits of the detectors. Crouching is "the phone went down": a lowered arm looks the same, so ask people to keep the
// phone in front of the chest. A swing blurs the camera picture; a game for swings should use the motion sensors: here a
// quick but gentle movement can count as a swing, and a very soft stroke can be missed (see FAST).
// Direction: when the camera looks steeply up or down, yaw goes on from how the phone was held before that. Turn it from
// upright to sideways while it looks at the floor, and yaw is wrong until the camera looks into the room again.
//
// AN EXTRA ONLY. It needs an Android phone with Google Play Services for AR, light, and free floor. Simpler controls to
// fall back to: `body` (steps, jumps and crouching with the motion sensors) or buttons for left, right and down.
//
// PROVEN: one real Android phone says that it has immersive-ar. The speed of a swing (FAST) comes from real recordings.
// NOT PROVEN on real phones: everything else, so that it starts, how often a place comes, how far it drifts, how late it
// is and what a swing does to it. The Lab test "Place in the room" measures these. iPhone: Safari has no WebXR.
(function () {
  'use strict';

  var DEG = 180 / Math.PI;
  var STEPS = 3;                        // places the speed is worked out from
  var AHEAD = 1.2;                      // the peaks of the softest recorded strokes need about this much room
  var GAP = 250;                        // ms: after a longer hole the old steps say nothing about the speed
  var DOWN = 0.35, UP = 0.2, HOLD = 200;   // metres under standing height; ms. Bending the knees a little is less
  // m/s, worked out from the acceleration in the recorded strokes of real phones, at 30 places a second. The softest of 254
  // strokes reached 2.98 (missed) and 3.03; people walk at 1.4. There is no clean line: of 32 takes in which the phone was
  // held or moved slowly, one slow movement reached 3.02 and counts as a swing; the others stayed under 2.8.
  var FAST = 3, SLOW = 1.5;
  var REST = 400;                       // ms: an arm that swings back at once has made one swing, not two

  function middle(list) { return list.slice().sort(function (a, b) { return a - b; })[Math.floor(list.length / 2)]; }

  /** A direction of the phone, [x, y, z], turned into the room by the quaternion q [x, y, z, w]. */
  function turned(q, v) {
    var x = q[1] * v[2] - q[2] * v[1], y = q[2] * v[0] - q[0] * v[2], z = q[0] * v[1] - q[1] * v[0];
    return [v[0] + 2 * (q[3] * x + q[1] * z - q[2] * y), v[1] + 2 * (q[3] * y + q[2] * x - q[0] * z), v[2] + 2 * (q[3] * z + q[0] * y - q[1] * x)];
  }
  /**
   * Where the camera looks: yaw to the left and pitch up, in degrees. Looking at the floor, the edge that was on top says
   * what is ahead: `roll` is how the phone was held before that (0: upright), and comes back for the next call.
   */
  function look(q, roll) {
    var f = turned(q, [0, 0, -1]), top = turned(q, [0, 1, 0]), side = turned(q, [1, 0, 0]), up = f[1], h = f;
    if (Math.abs(up) <= 0.85) roll = Math.atan2(side[1], top[1]);
    else {
      roll = roll || 0;
      h = top.map(function (v, i) { return (v * Math.cos(roll) + side[i] * Math.sin(roll)) * (up > 0 ? -1 : 1); });
    }
    return { yaw: Math.atan2(-h[0], -h[2]) * DEG, pitch: Math.asin(Math.max(-1, Math.min(1, up))) * DEG, roll: roll };
  }
  function short(deg) { var a = ((deg % 360) + 360) % 360; return a > 180 ? a - 360 : a; }
  function same(a, b) { return a.every(function (v, i) { return v === b[i]; }); }

  /**
   * From the raw places { t, p: [x, y, z], q } (p null when lost) to places around the middle. Pictures come more often
   * than places: a repeated one is not `fresh`, and does not count for the speed.
   */
  function follow() {
    var mid = null, last = null, way = null, steps = [], vel = [0, 0, 0], place = null, seen = false;
    function around(v) {                 // room axes to right, up, ahead
      var a = mid.yaw / DEG, c = Math.cos(a), s = Math.sin(a);
      return [v[0] * c - v[2] * s, v[1], -v[0] * s - v[2] * c];
    }
    function where() {
      var at = around(last.p.map(function (v, i) { return v - mid.p[i]; }));
      return { right: at[0], up: at[1], ahead: at[2], yaw: short(way.yaw - mid.yaw), pitch: way.pitch };
    }
    function centre() {
      if (!last) return false;
      mid = { p: last.p, yaw: way.yaw };
      if (place) place = Object.assign({}, place, where());        // now() is right at once
      return true;
    }
    /**
     * The middle one of the last steps, so that one jump of the map is no swing; but not much faster than all of them
     * together (AHEAD), because a phone may give even pictures uneven times, and then the short steps look fast.
     */
    function speedOf() {
      if (steps.length < STEPS) return [0, 0, 0];
      var v = [0, 1, 2].map(function (i) { return middle(steps.map(function (s) { return s.way[i] / s.ms * 1000; })); }), size = Math.hypot(v[0], v[1], v[2]);
      var all = [0, 1, 2].map(function (i) { return steps.reduce(function (n, s) { return n + s.way[i]; }, 0); });
      var most = Math.hypot(all[0], all[1], all[2]) / steps.reduce(function (n, s) { return n + s.ms; }, 0) * 1000 * AHEAD;
      return size > most ? v.map(function (x) { return x * most / size; }) : v;
    }
    function feed(raw) {
      if (!raw.p) {
        steps = []; vel = [0, 0, 0]; seen = false;
        place = Object.assign({ right: 0, up: 0, ahead: 0, yaw: 0, pitch: 0 }, place, { t: raw.t, tracked: false, fresh: false, speed: 0, vel: { right: 0, up: 0, ahead: 0 } });
        return place;
      }
      var fresh = !seen || !same(raw.p, last.p) || !same(raw.q, last.q);
      if (fresh) {
        if (!seen || raw.t - last.t > GAP) steps = [];
        else if (raw.t > last.t) steps.push({ ms: raw.t - last.t, way: raw.p.map(function (v, i) { return v - last.p[i]; }) });
        steps = steps.slice(-STEPS);
        vel = speedOf();
        last = raw; seen = true; way = look(raw.q, way && way.roll);
        if (!mid) centre();
      }
      var v = around(vel);
      place = Object.assign({ t: raw.t, tracked: true, fresh: fresh, speed: Math.hypot(vel[0], vel[1], vel[2]), vel: { right: v[0], up: v[1], ahead: v[2] } }, where());
      return place;
    }
    return { feed: feed, centre: centre, now: function () { return place; } };
  }

  /** Crouching and swings from places. on: { onCrouch(down), onSwing(s) }. */
  function moves(on) {
    var height = 0, down = false, since = null, best = null, ready = true, quiet = -Infinity;
    return {
      stand: function (up) { height = up; down = false; since = null; },
      moved: function (up) { height -= up; },          // the middle went up by this much
      feed: function (p) {
        if (!p.tracked) { since = null; best = null; ready = true; return; }
        var under = height - p.up;
        if (down) { if (under < UP) { down = false; since = null; if (on.onCrouch) on.onCrouch(false); } }
        else if (under < DOWN) since = null;
        else {
          if (since === null) since = p.t;
          if (p.t - since >= HOLD) { down = true; if (on.onCrouch) on.onCrouch(true); }
        }
        if (ready && p.t >= quiet && p.speed >= FAST && (!best || p.speed > best.speed)) best = { t: p.t, speed: p.speed, right: p.vel.right / p.speed, up: p.vel.up / p.speed, ahead: p.vel.ahead / p.speed };
        if (best && p.speed < best.speed * 0.7) { ready = false; quiet = p.t + REST; var s = best; best = null; if (on.onSwing) on.onSwing(s); }
        if (p.speed < SLOW) ready = true;
      },
    };
  }

  /** In words, why it did not start. A browser says "not supported" too when the person said no to AR. */
  function why(err) {
    return { NotAllowedError: 'the camera is not allowed', NotSupportedError: 'AR is not allowed or not installed', SecurityError: 'it needs a touch to start', InvalidStateError: 'AR is already open' }[err && err.name] || 'AR could not start';
  }

  function room(options) {
    var o = options || {}, way = follow(), hands = moves(o);
    var session = null, space = null, gl = null, opening = false, stopping = false, running = false;

    function frame(time, f) {
      if (!session || f.session !== session) return;
      session.requestAnimationFrame(frame);          // first, so that a mistake in a game does not stop the camera
      var pose = f.getViewerPose(space);
      gl.bindFramebuffer(gl.FRAMEBUFFER, session.renderState.baseLayer.framebuffer);
      gl.clearColor(0, 0, 0, 0);                     // nothing of our own: the camera picture shows through
      gl.clear(gl.COLOR_BUFFER_BIT);
      var raw = { t: time, p: null, q: null };
      if (pose && !pose.emulatedPosition) {          // emulated: the phone knows how it is turned and guesses where it is
        var p = pose.transform.position, q = pose.transform.orientation;
        raw.p = [p.x, p.y, p.z]; raw.q = [q.x, q.y, q.z, q.w];
      }
      var place = way.feed(raw);
      hands.feed(place);
      if (o.onPlace) o.onPlace(place, raw);
    }

    function closed() {
      var lose = gl && gl.getExtension && gl.getExtension('WEBGL_lose_context');
      if (lose) lose.loseContext();
      var ran = running;
      session = space = gl = null; running = false;
      if (o.root) o.root.hidden = true;
      if (ran && o.onEnd) o.onEnd(!stopping);        // before that, start() itself says why
    }

    var me = {
      problem: '', reason: '',                       // for people; the browser's own word for it
      /** True when the camera runs. The first place takes a little longer: wait for now().tracked. Call it in a touch. */
      start: async function () {
        if (session || opening) return !!session;
        function no(words, err) { me.problem = words; me.reason = (err && err.name) || ''; return false; }
        if (typeof navigator === 'undefined' || !navigator.xr) return no('this browser has no AR');
        opening = true; stopping = false; way = follow(); hands = moves(o); me.problem = me.reason = '';
        var s;
        if (o.root) o.root.hidden = false;
        try { s = await navigator.xr.requestSession('immersive-ar', o.root ? { requiredFeatures: ['dom-overlay'], domOverlay: { root: o.root } } : {}); }
        catch (err) { if (o.root) o.root.hidden = true; return no(why(err), err); }
        finally { opening = false; }
        session = s;
        s.addEventListener('end', closed);
        if (stopping) { s.end().catch(function () {}); return no('it was stopped'); }     // while the phone was still asking
        try {
          gl = document.createElement('canvas').getContext('webgl', { xrCompatible: true, alpha: true, antialias: false, depth: false });
          s.updateRenderState({ baseLayer: new XRWebGLLayer(s, gl) });
          var where = await Promise.race([s.requestReferenceSpace('local'), new Promise(function (ok) { s.addEventListener('end', ok); })]);
          if (session !== s) return no('it was closed');
          space = where;
          space.addEventListener('reset', function () { if (o.onReset) o.onReset(); });
          running = true;
          s.requestAnimationFrame(frame);
          return true;
        } catch (err) {
          if (session !== s) return no('it was closed');
          me.stop();
          return no(why(err), err);
        }
      },
      stop: function () { stopping = true; if (session) session.end().catch(function () {}); },
      now: function () { return way.now(); },
      centre: function () { var p = way.now(); if (!way.centre()) return false; hands.moved(p.up); return true; },
      stand: function () { var p = way.now(); if (p) hands.stand(p.up); },
    };
    return me;
  }
  room.has = async function () {
    try { return !!(typeof navigator !== 'undefined' && navigator.xr && await navigator.xr.isSessionSupported('immersive-ar')); } catch { return false; }
  };
  room.parts = { turned: turned, look: look, follow: follow, moves: moves, why: why, FAST: FAST, DOWN: DOWN };

  if (typeof SH !== 'undefined' && SH.sense) SH.sense.add('room', room);
  if (typeof module !== 'undefined' && module.exports) module.exports = room;
})();
