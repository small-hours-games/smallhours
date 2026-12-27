// "Get ready": the short step before a game that is steered by how the phone is held. The player
// faces the TV and holds the phone as if reading it, and a second of stillness tells the game where
// straight ahead is and what this person's normal angle is. Which hand a phone is in cannot be
// felt, so that is asked, and remembered on the phone. Nobody gets stuck: it ends by itself, and a
// phone without motion skips it.
//
// Phone: const ready = SH.getReady({ hand: true, onReady({ how, left, orient }) });
//          how: 'still' | 'time' (best guess) | 'none' (no motion: play by touch)
//          orient: { alpha, beta, gamma } of the reading position, or null
//        ready.start()        // from render() while playing, as often as you like
//        ready.motion(state)  // what SH.motionAccess reports
//        ready.signal(sig)    // from onRtcSignal(): true when it was for us
//        ready.again()        // the "Centre again" button
//        ready.stop()         // when the game is over, and from reset()
// TV:    const wait = SH.waitForReady({ box, players: [{ id, name, face }], limitS, onReady(id, { left }), onStart() });
//        wait.signal(id, sig); wait.waiting(); wait.close();   // box: null shows nothing
(function () {
  'use strict';

  var RAD = Math.PI / 180;
  var STILL_MS = 1000;           // held still this long
  var FIRST_MS = 2600;           // the first time on this phone: time to read, and to pick a hand
  var STEADY_DEG = 7;            // a hand always trembles a little
  var NO_SENSOR_MS = 1500, PHONE_LIMIT_MS = 13000;
  var TV_LIMIT_S = 15, SEEN_MS = 700;
  var HAND_KEY = 'sh-hand';
  var HINTS = {
    still: trKey('Hold still for a moment'),
    moving: trKey('Hold still for a moment'),
    flat: trKey('Lift it up, as if you\u2019re reading it'),
    sideways: trKey('Turn the phone upright'),
    touch: trKey('Touch the screen once to turn on motion'),
    wait: trKey('Looking for the motion sensor'),
  };

  /** Is this how somebody reads their phone? 'still' (fine), 'flat' or 'sideways'. Lying on a sofa is fine too. */
  function judge(o) {
    var b = (o.beta || 0) * RAD, g = (o.gamma || 0) * RAD;
    if (Math.abs(Math.cos(b) * Math.sin(g)) > 0.65) return 'sideways';
    return Math.sin(b) < 0.2 ? 'flat' : 'still';
  }

  function quat(o) {
    var a = (o.alpha || 0) * RAD / 2, b = (o.beta || 0) * RAD / 2, g = (o.gamma || 0) * RAD / 2;
    var ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), cg = Math.cos(g), sg = Math.sin(g);
    return [ca * sb * cg - sa * cb * sg, ca * cb * sg + sa * sb * cg, ca * sb * sg + sa * cb * cg, ca * cb * cg - sa * sb * sg];
  }
  /** Degrees between two ways of holding the phone. */
  function between(p, q) {
    var d = Math.abs(p[0] * q[0] + p[1] * q[1] + p[2] * q[2] + p[3] * q[3]);
    return 2 * Math.acos(Math.min(1, d)) / RAD;
  }

  /** Watches one phone. feed(orient, ms) with each reading, at(ms) gives { state, progress 0..1, orient }. */
  function createSteady(needMs) {
    var anchor = null, since = 0, last = null, state = 'wait';
    return {
      feed: function (o, now) {
        var q = quat(o), pose = judge(o);
        last = { alpha: o.alpha || 0, beta: o.beta || 0, gamma: o.gamma || 0 };
        if (pose !== 'still') { anchor = null; state = pose; return; }
        if (!anchor || between(anchor, q) > STEADY_DEG) { state = anchor ? 'moving' : 'still'; anchor = q; since = now; } else if (now - since > 250) state = 'still';
      },
      // A phone that lies in a stand sends nothing new, so time counts here and not in feed().
      at: function (now) { return { state: state, progress: anchor ? Math.min(1, (now - since) / needMs) : 0, orient: last }; },
      restart: function (now, ms) { since = now; if (ms) needMs = ms; },
    };
  }

  function savedHand() { try { return localStorage.getItem(HAND_KEY); } catch (e) { return null; } }
  function saveHand(h) { try { localStorage.setItem(HAND_KEY, h); } catch (e) { /* private window */ } }

  function make(tag, cls, parent, text) {
    var e = document.createElement(tag);
    e.className = cls;
    if (text != null) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  }

  // --- The phone's screen
  var RING = 2 * Math.PI * 88;
  function createScreen(withHand, onHand) {
    if (!document.body || !document.createElement) return null;
    var root = make('div', 'gr-screen', document.body), pick = null;
    root.setAttribute('role', 'status');
    make('h2', 'gr-title', root, tr('Face the TV and hold your phone as if you\u2019re reading it'));
    var dial = make('div', 'gr-dial', root);
    dial.innerHTML = '<svg viewBox="0 0 200 200" aria-hidden="true"><circle class="gr-track" cx="100" cy="100" r="88"/><circle class="gr-ring" cx="100" cy="100" r="88"/>' +
      '<g class="gr-phone"><rect x="68" y="44" width="64" height="112" rx="12"/><path d="M80 72h40M80 88h40M80 104h26"/></g><path class="gr-tick" d="M66 102l24 24 46-52"/></svg>';
    var ring = dial.querySelector('.gr-ring'), hint = make('div', 'gr-hint', root, '');
    ring.style.strokeDasharray = RING;
    if (withHand) {
      pick = make('div', 'gr-hands', root);
      pick.setAttribute('role', 'group');
      pick.setAttribute('aria-label', tr('Which hand do you play with?'));
      [['left', tr('Left hand')], ['right', tr('Right hand')]].forEach(function (h) {
        var b = make('button', 'gr-hand', pick, h[1]);
        b.type = 'button';
        b.dataset.hand = h[0];
        b.addEventListener('click', function () { onHand(h[0]); });
      });
    }
    return {
      show: function (step, hand, done) {
        ring.style.strokeDashoffset = RING * (1 - (done ? 1 : step.progress));
        var text = tr(done ? 'Ready!' : HINTS[step.state]);
        if (hint.textContent !== text) hint.textContent = text;
        root.classList.toggle('is-ready', !!done);
        if (pick) Array.prototype.forEach.call(pick.children, function (b) { b.setAttribute('aria-pressed', String(b.dataset.hand === hand)); });
      },
      remove: function () { root.remove(); },
    };
  }

  SH.getReady = function (opts) {
    var hand = opts.hand && savedHand() === 'left' ? 'left' : 'right';
    var running = false, open = false, done = null, access = 'on', steady = null, screen = null;
    var timer = null, closing = null, openedAt = 0, onSince = 0, heard = false;

    function tellTv() { send({ type: 'RTC_SIGNAL', signal: { getReady: { ready: true, left: hand === 'left' } } }); }
    function onOrient(e) {
      if (e.beta == null && e.gamma == null) return;
      var now = performance.now();
      heard = true;
      access = 'on';
      if (!open) {                                   // motion was allowed after all: this player gets the step now
        if (done && done.how === 'none') begin();
        else return;
      }
      steady.feed(e, now);
      tick();
    }
    function begin(ms) {
      var now = performance.now();
      open = true;
      openedAt = onSince = now;
      heard = false;
      steady = createSteady(ms || (opts.hand && !savedHand() ? FIRST_MS : STILL_MS));
      if (screen) screen.remove();
      screen = createScreen(opts.hand, pickHand);
      clearInterval(timer);
      timer = setInterval(tick, 50);
      tick();
    }
    function pickHand(h) {
      hand = h;
      saveHand(h);
      if (open) { steady.restart(performance.now(), STILL_MS); tick(); }
    }
    function tick() {
      if (!open) return;
      var now = performance.now(), step = steady.at(now);
      if (access === 'touch' && !heard) step.state = 'touch';
      if (step.progress >= 1) { finish('still', step.orient); return; }
      if (access === 'denied' || (access === 'on' && !heard && now - onSince > NO_SENSOR_MS)) { finish('none', null); return; }
      if (now - openedAt > PHONE_LIMIT_MS) { finish(heard ? 'time' : 'none', step.orient); return; }
      if (screen) screen.show(step, hand, false);
    }
    function finish(how, orient) {
      open = false;
      clearInterval(timer);
      if (opts.hand && how === 'still') saveHand(hand);
      done = { how: how, left: hand === 'left', orient: orient };
      if (how !== 'none' && navigator.vibrate) { try { navigator.vibrate(30); } catch (e) { /* not allowed */ } }
      var mine = screen;
      screen = null;
      if (mine) {
        if (how === 'none') mine.remove();
        else { mine.show({ progress: 1 }, hand, true); closing = setTimeout(mine.remove, 450); }
      }
      opts.onReady(done);
      tellTv();
    }

    return {
      start: function () {
        if (running) return;
        running = true;
        window.addEventListener('deviceorientation', onOrient);
        begin();
      },
      motion: function (state) {
        if (state === 'on' && access !== 'on') onSince = performance.now();
        access = state;
        tick();
      },
      /** With a hand to choose there is a little more time, for a player who wants the other one. */
      again: function () { if (running && !open) begin(opts.hand ? FIRST_MS : STILL_MS); },
      isOpen: function () { return open; },
      /** The TV asks who is ready: it has just loaded, or loaded again. */
      signal: function (sig) {
        if (!sig || !sig.getReady) return false;
        if (running && done) tellTv();
        return true;
      },
      stop: function () {
        if (!running) return;
        running = open = false;
        done = null;
        clearInterval(timer);
        clearTimeout(closing);
        window.removeEventListener('deviceorientation', onOrient);
        var old = document.querySelectorAll ? document.querySelectorAll('.gr-screen') : [];
        Array.prototype.forEach.call(old, function (e) { e.remove(); });
        screen = null;
      },
    };
  };

  // --- The TV: who is ready
  SH.waitForReady = function (opts) {
    var people = opts.players.filter(function (p) { return String(p.id).indexOf('bot_') !== 0; });
    var ready = {}, waiting = true, limit = null, seen = null, root = null, rows = {};

    if (opts.box) {
      root = make('div', 'gr-tv', opts.box);
      make('div', 'gr-tv-title', root, tr('Hold your phone as if you\u2019re reading it'));
      var list = make('div', 'gr-tv-list', root);
      opts.players.forEach(function (p) {
        var row = rows[p.id] = make('div', 'gr-tv-row', list);
        if (p.face) { var img = make('img', 'gr-tv-face', row); img.alt = ''; img.src = p.face; }
        make('span', 'gr-tv-name', row, p.name);
        row.state = make('span', 'gr-tv-state', row, '');
        paint(p.id);
      });
    }
    function paint(id) {
      var row = rows[id], ok = ready[id] || String(id).indexOf('bot_') === 0;
      if (!row) return;
      row.classList.toggle('is-ready', !!ok);
      row.state.textContent = tr(ok ? 'Ready' : 'Getting ready');
    }
    function start() {
      if (!waiting) return;
      waiting = false;
      clearTimeout(limit);
      clearTimeout(seen);
      if (root) root.remove();
      opts.onStart();
    }
    limit = setTimeout(start, (opts.limitS || TV_LIMIT_S) * 1000);
    people.forEach(function (p) { send({ type: 'RTC_SIGNAL', toPlayerId: p.id, signal: { getReady: 'who' } }); });

    return {
      waiting: function () { return waiting; },
      signal: function (id, sig) {
        if (!sig || !sig.getReady) return false;
        if (!people.some(function (p) { return p.id === id; })) return true;
        ready[id] = true;
        paint(id);
        opts.onReady(id, { left: !!sig.getReady.left });
        if (waiting && !seen && people.every(function (p) { return ready[p.id]; })) seen = setTimeout(start, SEEN_MS);
        return true;
      },
      close: function () {
        waiting = false;
        clearTimeout(limit);
        clearTimeout(seen);
        if (root) root.remove();
      },
    };
  };

  SH.getReady.judge = judge;
  SH.getReady.createSteady = createSteady;
})();
