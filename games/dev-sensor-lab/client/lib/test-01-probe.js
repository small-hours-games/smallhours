// Sensor Lab, "What can it do?": what this phone's browser offers a game, tried and not only asked.
// Every test in a file of its own registers like this (see `labTest` in controls.js for what `run` gets).
(function () {
  'use strict';

  var r1 = function (n) { return Math.round(n * 10) / 10; };
  /** How many a second, from the times (ms) at which they came. Bunches count as they are: many at once is still many. */
  function rate(times) { return times.length > 2 && times[times.length - 1] > times[0] ? r1((times.length - 1) / (times[times.length - 1] - times[0]) * 1000) : 0; }
  function span(list) { return list.length ? { least: r1(Math.min.apply(null, list)), most: r1(Math.max.apply(null, list)), kinds: new Set(list.map(r1)).size } : null; }
  /** The middle loudness (dB) around a tone in a spectrum of `size` points. */
  function levelAt(spectrum, hz, sampleRate) {
    var i = Math.round(hz / (sampleRate / 2) * spectrum.length), best = -200;
    for (var k = Math.max(0, i - 3); k <= Math.min(spectrum.length - 1, i + 3); k++) best = Math.max(best, spectrum[k]);
    return r1(best);
  }
  /** Is a finger's size or pressure really measured? A phone that always says the same tells nothing. */
  function real(range) { return !!range && range.kinds >= 4; }

  function has(path) { return path.split('.').reduce(function (o, k) { return o == null ? undefined : o[k]; }, window) != null; }
  var ASKED = {
    motion: 'DeviceMotionEvent', orientation: 'DeviceOrientationEvent', rawTouch: 'onpointerrawupdate', coalesced: 'PointerEvent.prototype.getCoalescedEvents',
    predicted: 'PointerEvent.prototype.getPredictedEvents', vibrate: 'navigator.vibrate', wakeLock: 'navigator.wakeLock', camera: 'navigator.mediaDevices.getUserMedia',
    barcode: 'BarcodeDetector', face: 'FaceDetector', videoFrames: 'HTMLVideoElement.prototype.requestVideoFrameCallback', trackProcessor: 'MediaStreamTrackProcessor',
    worklet: 'AudioWorkletNode', gpu: 'navigator.gpu', xr: 'navigator.xr', offscreen: 'OffscreenCanvas', worker: 'Worker', fullscreen: 'Element.prototype.requestFullscreen',
    lockTurn: 'screen.orientation.lock', speech: 'webkitSpeechRecognition', battery: 'navigator.getBattery', ambientLight: 'AmbientLightSensor', posture: 'navigator.devicePosture',
  };
  var SENSORS = ['Accelerometer', 'LinearAccelerationSensor', 'GravitySensor', 'Gyroscope', 'RelativeOrientationSensor', 'AbsoluteOrientationSensor', 'Magnetometer', 'AmbientLightSensor'];
  var TONES = [1000, 14000, 16000, 17000, 18000, 19000, 20000];

  function sum(r) {
    var out = [r.motion + ' movements a second', r.fingers + (r.fingers === 1 ? ' finger' : ' fingers'), r.touch + ' touch points a second'];
    if (r.size) out.push('finger size');
    if (r.force) out.push('pressure');
    out.push(r.buzz ? 'vibrates' : 'no vibration measured');
    out.push(r.mic ? 'microphone up to ' + r.high + ' kHz' : 'no microphone');
    out.push(r.back || r.front ? 'camera ' + Math.max(r.back || 0, r.front || 0) + ' pictures a second' : 'no camera');
    out.push(r.ar ? 'AR' : 'no AR');
    if (r.saved === false) out.push('not saved');
    return out.join(' · ');
  }

  async function run(lab) {
    var facts = { has: {}, screen: {}, sensors: {}, touch: {}, sound: {}, camera: {} };
    var wait = lab.wait, now = function () { return performance.now(); };
    lab.say('About one minute: what can this phone do? It tries the movement sensors, your fingers, vibration, microphone and camera. The phone asks before it uses the last two, and you may say no. No sound or picture is saved or sent.', 'Start');
    await lab.go();
    var audio = lab.audio();

    // What the browser says it has
    Object.keys(ASKED).forEach(function (k) { facts.has[k] = has(ASKED[k]); });
    facts.has.ar = has('navigator.xr') ? await navigator.xr.isSessionSupported('immersive-ar').catch(function () { return false; }) : false;
    facts.has.permissionAsk = has('DeviceMotionEvent.requestPermission');
    facts.screen = { width: screen.width, height: screen.height, dpr: r1(devicePixelRatio || 1), cores: navigator.hardwareConcurrency || 0, memory: navigator.deviceMemory || 0, touches: navigator.maxTouchPoints || 0 };

    // Movement: how many readings each kind gives, all while the phone moves a little
    lab.say('Move the phone around slowly until I say stop');
    var frames = [], go = true;
    requestAnimationFrame(function step(t) { frames.push(t); if (go) requestAnimationFrame(step); });
    var angles = [], motions = [], own = [], gravity = false, gyro = false;
    lab.onOrient(function (e) { angles.push(e.timeStamp); });
    lab.onMotion(function (e) { motions.push(e.timeStamp); own.push(e.interval); gravity = gravity || !!(e.accelerationIncludingGravity && e.accelerationIncludingGravity.x != null); gyro = gyro || !!(e.rotationRate && e.rotationRate.alpha != null); });
    await wait(2500);
    lab.onOrient(null); lab.onMotion(null); go = false;
    facts.sensors.deviceorientation = { rate: rate(angles) };
    facts.sensors.devicemotion = { rate: rate(motions), says: own.length ? r1(own[0]) : 0, gravity: gravity, gyro: gyro };
    facts.screen.rate = rate(frames);
    for (var i = 0; i < SENSORS.length; i++) facts.sensors[SENSORS[i]] = await tryOut(SENSORS[i], wait);
    facts.sensors.deviceorientationabsolute = await listen('deviceorientationabsolute', wait);

    // Vibration, felt by the phone's own sensor
    lab.say('Hold the phone still in your hand');
    await wait(1200);
    var calm = [], shaken = [], into = calm;
    lab.onMotion(function (e) { var a = e.accelerationIncludingGravity || e.acceleration || {}; into.push(Math.hypot(a.x || 0, a.y || 0, a.z || 0)); });
    await wait(700);
    into = shaken;
    facts.has.vibrated = has('navigator.vibrate') ? navigator.vibrate(600) : false;
    await wait(700);
    lab.onMotion(null);
    facts.sensors.vibration = { calm: rough(calm), shaken: rough(shaken) };
    var buzz = rough(shaken) > 0.15 && rough(shaken) > 2.5 * rough(calm);

    // Touch
    var touch = await fingers(lab);
    facts.touch = touch;

    // Sound: does the microphone hear the high tones the phone itself plays?
    lab.say('Now the microphone. Turn the phone’s sound up halfway; it plays short high tones.', 'Continue');
    await lab.go();
    facts.sound = await hear(lab, audio);

    // Camera
    lab.say('Last: the cameras, front and back. No picture is saved or sent.', 'Continue');
    await lab.go();
    lab.say('Trying the cameras …');
    facts.camera.back = await look('environment', wait);
    if (!facts.camera.back.error || facts.camera.back.error !== 'NotAllowedError') facts.camera.front = await look('user', wait);
    if (has('navigator.mediaDevices.enumerateDevices')) facts.camera.count = (await navigator.mediaDevices.enumerateDevices().catch(function () { return []; })).filter(function (d) { return d.kind === 'videoinput'; }).length;

    lab.say('Saving …');
    var heard = (facts.sound.tones || []).filter(function (t) { return t.over >= 12; }).map(function (t) { return t.hz; });
    var result = {
      motion: facts.sensors.devicemotion.rate, screen: facts.screen.rate, fingers: touch.most, touch: touch.points, size: real(touch.size), force: real(touch.force), buzz: buzz,
      mic: !!facts.sound.sampleRate, high: heard.length ? Math.max.apply(null, heard) / 1000 : 0,
      back: (facts.camera.back || {}).rate || 0, front: (facts.camera.front || {}).rate || 0, ar: facts.has.ar,
    };
    result.saved = await lab.save({ result: result, facts: facts });
    lab.done(result);
  }

  function rough(list) {
    if (list.length < 5) return 0;
    var mid = list.reduce(function (a, b) { return a + b; }) / list.length;
    return Math.round(100 * Math.sqrt(list.reduce(function (a, v) { return a + (v - mid) * (v - mid); }, 0) / list.length)) / 100;
  }

  /** One of the browser's newer sensors: how many readings a second when asked for 200, or why not. */
  async function tryOut(name, wait) {
    if (typeof window[name] !== 'function') return { there: false };
    var s, times = [], problem = null;
    try {
      s = new window[name]({ frequency: 200 });
      s.onreading = function () { times.push(s.timestamp || performance.now()); };
      s.onerror = function (e) { problem = (e.error && e.error.name) || 'error'; };
      s.start();
    } catch (err) { return { there: true, error: err.name }; }
    await wait(900);
    try { s.stop(); } catch { /* it never started */ }
    return problem ? { there: true, error: problem } : { there: true, rate: rate(times) };
  }
  async function listen(event, wait) {
    var times = [], on = function (e) { if (e.alpha != null) times.push(e.timeStamp); };
    window.addEventListener(event, on);
    await wait(600);
    window.removeEventListener(event, on);
    return { rate: rate(times) };
  }

  async function fingers(lab) {
    var box = lab.area('sl-touch'), out = {}, events = [], raw = [], points = 0, sizes = [], forces = [], most = 0, first = 0, last = 0;
    var down = new Set();
    box.addEventListener('pointerdown', function (e) { down.add(e.pointerId); most = Math.max(most, down.size); try { box.setPointerCapture(e.pointerId); } catch { /* gone already */ } box.textContent = String(down.size); });
    ['pointerup', 'pointercancel'].forEach(function (n) { box.addEventListener(n, function (e) { down.delete(e.pointerId); }); });
    box.addEventListener('pointermove', function (e) {
      events.push(e.timeStamp); first = first || e.timeStamp; last = e.timeStamp;
      points += e.getCoalescedEvents ? Math.max(1, e.getCoalescedEvents().length) : 1;
    });
    box.addEventListener('pointerrawupdate', function (e) { raw.push(e.timeStamp); });
    ['touchstart', 'touchmove'].forEach(function (n) { box.addEventListener(n, function (e) {
      e.preventDefault();
      for (var i = 0; i < e.touches.length; i++) { sizes.push(e.touches[i].radiusX || 0); forces.push(e.touches[i].force || 0); }
    }, { passive: false }); });
    lab.say('Draw fast circles in the box with one finger');
    await lab.wait(4000);
    out.events = rate(events); out.raw = rate(raw); out.points = last > first ? r1(points / (last - first) * 1000) : 0;
    lab.say('Press with the tip of your finger, then with your whole thumb');
    sizes = []; forces = [];
    await lab.wait(4500);
    out.size = span(sizes); out.force = span(forces);
    lab.say('Put down as many fingers as you can');
    most = 0;
    await lab.wait(4500);
    out.most = most;
    lab.area(null);
    return out;
  }

  async function hear(lab, audio) {
    var stream;
    try { stream = await lab.microphone(); } catch (err) { return { error: err.name || 'error' }; }
    var out = { sampleRate: audio.sampleRate, base: Math.round((audio.baseLatency || 0) * 1000), output: Math.round((audio.outputLatency || 0) * 1000) };
    out.state = audio.state; out.muted = !!stream.getAudioTracks()[0].muted;      // a silent microphone: was anything running at all?
    var set = stream.getAudioTracks()[0].getSettings ? stream.getAudioTracks()[0].getSettings() : {};
    out.echo = !!set.echoCancellation; out.noise = !!set.noiseSuppression; out.gain = !!set.autoGainControl; out.latency = Math.round((set.latency || 0) * 1000);
    var ear = audio.createAnalyser(), src = audio.createMediaStreamSource(stream), f = new Float32Array(2048);
    ear.fftSize = 4096; ear.smoothingTimeConstant = 0;
    src.connect(ear);
    var most = async function (ms, hz) {                 // the loudest of several looks
      var best = -200;
      for (var t = 0; t < ms; t += 50) { await lab.wait(50); ear.getFloatFrequencyData(f); best = Math.max(best, levelAt(f, hz, audio.sampleRate)); }
      return best;
    };
    lab.say('Listening. Hold the phone still …');
    out.tones = [];
    for (var i = 0; i < TONES.length; i++) {
      if (TONES[i] > audio.sampleRate / 2 - 500) continue;
      var before = await most(200, TONES[i]);
      var o = audio.createOscillator(), v = audio.createGain(), t = audio.currentTime;
      o.frequency.value = TONES[i];
      v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(0.5, t + 0.02); v.gain.setValueAtTime(0.5, t + 0.3); v.gain.linearRampToValueAtTime(0, t + 0.33);
      o.connect(v).connect(audio.destination); o.start(t); o.stop(t + 0.35);
      var after = await most(500, TONES[i]);
      out.tones.push({ hz: TONES[i], quiet: before, tone: after, over: r1(after - before) });
      await lab.wait(120);
    }
    src.disconnect();
    return out;
  }

  /** One camera: size, pictures a second, and what can be set. Only counts pictures, never keeps one. */
  async function look(side, wait) {
    var stream;
    var from = performance.now();
    var open = function (facing) { return navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 60 } } }); };
    try { stream = await open({ exact: side }).catch(function (err) { if (err.name !== 'OverconstrainedError') throw err; return open(side); }); }   // some do not say which side they are on
    catch (err) { return { error: err.name || 'error' }; }
    var track = stream.getVideoTracks()[0], video = document.createElement('video'), times = [], going = true;
    video.muted = true; video.playsInline = true; video.srcObject = stream;
    var out = { ms: Math.round(performance.now() - from) };
    try {
      await video.play();
      if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(function next(t, m) { times.push(m.captureTime || t); if (going) video.requestVideoFrameCallback(next); });
      await wait(1800);
      var s = track.getSettings ? track.getSettings() : {}, c = track.getCapabilities ? track.getCapabilities() : {};
      Object.assign(out, { rate: rate(times), width: s.width || video.videoWidth, height: s.height || video.videoHeight, torch: !!c.torch, zoom: c.zoom ? c.zoom.max : 0, fastest: c.frameRate ? r1(c.frameRate.max) : 0, exposure: !!c.exposureTime });
    } catch (err) { out.error = err.name || 'error'; }
    finally { going = false; stream.getTracks().forEach(function (t) { t.stop(); }); video.srcObject = null; }
    return out;
  }

  var test = { id: 'probe', name: 'What can it do?', icon: '🔎', run: run, sum: sum, parts: { rate: rate, span: span, levelAt: levelAt, real: real, rough: rough } };
  if (typeof SH !== 'undefined' && SH.controlTests) SH.controlTests.labTest(test);
  if (typeof module !== 'undefined' && module.exports) module.exports = test;
})();
