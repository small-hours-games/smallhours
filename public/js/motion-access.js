// Motion sensors for a phone controller, without an "enable" button. Most phones deliver sensor
// data at once, and data arriving is the proof that counts: browsers answer the permission call in
// different ways (Chrome may say 'prompt'). An iPhone asks its owner only during a touch, so when
// there is no data yet, the first touch anywhere asks.
//
// const motion = SH.motionAccess({ onReady(), onState(state) });   state: 'on' | 'touch' | 'denied'
// motion.start();   // as often as you like, from render()
// motion.stop();    // from reset()
(function () {
  'use strict';

  var granted = false;   // holds until the page is reloaded
  var DATA_WAIT_MS = 700;   // sensor data needs a moment to start; only then is a touch worth asking for
  var MAX_TOUCH_ASKS = 3;   // a prompt that keeps being dismissed must not come back on every touch

  function permissionKinds() {
    return [
      typeof DeviceMotionEvent === 'undefined' ? null : DeviceMotionEvent,
      typeof DeviceOrientationEvent === 'undefined' ? null : DeviceOrientationEvent,
    ].filter(function (k) { return k && typeof k.requestPermission === 'function'; });
  }

  /** Asks for both sensors in the same breath: a second await would fall outside the touch. */
  function ask(kinds) {
    return Promise.all(kinds.map(function (k) {
      // Refusing even to ask (no touch yet) rejects; the owner's own no resolves to 'denied'.
      try { return k.requestPermission().catch(function () { return 'touch'; }); } catch { return Promise.resolve('touch'); }
    })).then(function (answers) {
      if (answers.indexOf('granted') >= 0) return 'on';
      return answers.indexOf('denied') >= 0 ? 'denied' : 'touch';
    });
  }

  function hasData(e) {
    var a = e.accelerationIncludingGravity || e.acceleration;
    return (a && a.x != null) || e.beta != null || e.gamma != null;
  }

  SH.motionAccess = function (opts) {
    var running = false, asking = false, state = null, touchAsks = 0, hintTimer = null;

    function each(target, types, fn, on, capture) {
      types.forEach(function (type) { target[on ? 'addEventListener' : 'removeEventListener'](type, fn, capture); });
    }
    function watchTouch(on) { each(document, ['touchend', 'click'], onTouch, on, true); }
    function watchData(on) { each(window, ['devicemotion', 'deviceorientation'], onData, on, false); }

    function settle(next) {
      if (!running || state === 'on' || next === state) return;
      state = next;
      watchTouch(next === 'touch');
      clearTimeout(hintTimer);
      if (next === 'on') { granted = true; watchData(false); }
      if (next === 'touch') hintTimer = setTimeout(function () { if (opts.onState) opts.onState('touch'); }, DATA_WAIT_MS);
      else if (opts.onState) opts.onState(next);
      if (next === 'on') opts.onReady();
    }

    function onData(e) { if (hasData(e)) settle('on'); }

    function request(kinds) {
      if (asking) return;
      asking = true;
      ask(kinds).then(function (answer) { asking = false; settle(answer); });
    }

    function onTouch() {
      if (touchAsks >= MAX_TOUCH_ASKS) { watchTouch(false); return; }
      if (asking) return;
      touchAsks += 1;
      request(permissionKinds());
    }

    return {
      start: function () {
        if (running) return;
        running = true;
        var kinds = permissionKinds();
        if (granted || !kinds.length) { settle('on'); return; }
        watchData(true);
        request(kinds);
      },
      stop: function () {
        running = false;
        state = null;
        touchAsks = 0;
        clearTimeout(hintTimer);
        watchTouch(false);
        watchData(false);
      },
    };
  };
})();
