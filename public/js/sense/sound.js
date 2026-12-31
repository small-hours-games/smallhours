// SH.sense.sound: the microphone as a control. Loudness, blowing, claps, humming, and how steady a rhythm is.
//
//   await SH.sense.load('sound');
//   var ear = SH.sense.sound({
//     onHit:  function (h) {},   // any sudden sound, about 15 ms after it: { at, db }. Quick, but a cough is one too
//     onClap: function (c) {},   // the same sound when it also died away at once, 50 to 170 ms after it: { at, db, count }
//     onBlow: function (b) {},   // { on: true, at, strength } after 0.3 s of it, { on: false, at, ms } when it stops
//     onHum:  function (h) {},   // 100 times a second while a tone is held: { at, hz, note, cents, ms }; null when it ends
//     onFrame: function (f) {},  // 100 times a second: { t, db, loud (0..1), blow (0..1), hz, clear, ... }
//     onTry:  function (how) {}, // a silent microphone: which other way is tried now, see TRIES
//     onLost: function (why) {}, // it gave sound and stopped, some 6 s ago: 'ended', 'muted' (a call), 'suspended', 'silent'
//   });
//   var r = await ear.start();   // from a tap. { ok: true, how, tries } or { ok: false, error, tries }
//   ear.stop();                  // always: it closes the microphone
//   SH.sense.sound.noteName(69) -> 'A4';   SH.sense.sound.rhythm([times]) -> { gap, bpm, off }
//
// `at` and `t` are on the clock of performance.now(), counted in samples, so a busy page does not move them. They are
// late by what the phone itself needs to hand the sound over (some 10 to 60 ms), which no page can know. A game that
// needs the beat measures it once, as the Lab test does: tap the screen and see how much later the tap is heard.
// A tone counts from 80 to 1000 Hz; a higher one, such as most whistling, is no note. Talking also has tones, so a game
// that wants humming asks for `ms` of 500 or more.
// Nothing leaves the phone and no sound is kept: only the last 50 ms are in memory.
//
// error: 'NotAllowedError' (they said no), 'NotFoundError', 'silent' (it opens, but gives only zeros or the last bit of
// noise, see DEAD), 'none', 'stopped'.
// "silent" was the answer of the owner's Android phone. The likely causes are the switch "Microphone access" in the
// phone's quick settings, which gives a page zeros and no error, and phones whose unprocessed input is dead. `start`
// therefore listens for real samples and tries the other ways in TRIES. Ask people to look at the switch after that.
//
// It costs about 35 ms of work for each second of sound on a laptop; on a phone that is not measured.
//
// Falls back to: a tap for a clap, holding a finger down for blowing, sliding a finger up and down for humming.
//
// PROVEN on real phones: nothing yet. Tuned and tried on real recordings from other microphones, with a quiet room added:
//   claps    103 of the 106 sudden sounds in clips of clapping counted (ESC-50); reading aloud (LibriSpeech) sets off 5 a
//            minute, coughs 10. Knocks and clicks of a keyboard are claps to it as well.
//   blowing  found in 10 of 11 recordings of people blowing; reading aloud sets off 1.5 a minute, loud breathing 12, wind and rain 0 to 2
//   humming  98 % of the time within 50 cents of the pitch written down for 40 singers (vocadito), 0.7 % an octave off, 50 ms late;
//            reading aloud holds a tone for half a second once in two minutes
//   These are the recordings the limits were chosen on, so a new room will do somewhat worse.
//   music    five of the repo's own tracks set off 0.7 to 2.7 false blows a minute at -35 dB, up to 5 at -25 dB, none at -45 dB,
//            and no false claps. A game with blowing needs the TV's music low, or `on` only while it asks for blowing.
//   A deep noise that starts and stays (a fan, a lorry) is a blow to it, for 8 s at most. In a room that is noisy all the
//   time (-35 dB) only blowing 14 dB louder than that is found.
// NOT PROVEN: all of it through a phone's microphone, claps with the TV's music on, every delay, and which of the TRIES
//   gives sound on a phone that was silent. Not tested on iPhone.
(function () {
  'use strict';

  var HOP_MS = 10;
  var LOWEST = 80, HIGHEST = 1000;                       // Hz of a tone
  var NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  var dB = function (power) { return power > 1e-12 ? 10 * Math.log10(power) : -120; };
  var middle = function (list) { return list.slice().sort(function (a, b) { return a - b; })[Math.floor(list.length / 2)]; };
  var clamp = function (v) { return Math.max(0, Math.min(1, v)); };

  function noteOf(hz) { return 69 + 12 * Math.log2(hz / 440); }
  function noteName(note) { var n = Math.round(note); return NOTES[((n % 12) + 12) % 12] + (Math.floor(n / 12) - 1); }

  /** A second order filter, 'low' or 'high' pass. */
  function filter(kind, hz, rate) {
    var w = 2 * Math.PI * Math.min(hz, rate * 0.45) / rate, c = Math.cos(w), a = Math.sin(w) / Math.SQRT2, n = 1 + a;
    var b1 = (kind === 'low' ? 1 - c : -1 - c) / n, b0 = Math.abs(b1) / 2, a1 = -2 * c / n, a2 = (1 - a) / n;
    var x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    return function (x) {
      var y = b0 * (x + x2) + b1 * x1 - a1 * y1 - a2 * y2;
      x2 = x1; x1 = x; y2 = y1; y1 = y;
      return y;
    };
  }

  /** The tone in a piece of sound (YIN): { hz, clear }. clear is 0..1, how much each wave looks like the one before. */
  function pitch(x, rate) {
    var most = Math.floor(rate / LOWEST) + 1, least = Math.floor(rate / HIGHEST), size = x.length - most - 1;
    var d = new Float32Array(most + 2), sum = 0, best = 0, tau, i;
    d[0] = 1;
    for (tau = 1; tau <= most + 1; tau++) {
      var s = 0;
      for (i = 0; i < size; i += 2) { var v = x[i] - x[i + tau]; s += v * v; }
      sum += s;
      d[tau] = sum > 0 ? s * tau / sum : 1;
    }
    // The first clear dip, not the deepest one: the deepest may be two waves long, an octave too low.
    // It is looked for above HIGHEST too, or a whistle would come out as a note an octave or two too low.
    for (tau = 2; tau <= most; tau++) {
      if (d[tau] < 0.15) { while (tau < most && d[tau + 1] < d[tau]) tau++; best = tau; break; }
      if (tau >= least && (!best || d[tau] < d[best])) best = tau;
    }
    var l = d[best - 1], r = d[best + 1], bend = l + r - 2 * d[best];
    var exact = best + (bend > 0 ? Math.max(-0.5, Math.min(0.5, (l - r) / (2 * bend))) : 0);
    return { hz: rate / exact, clear: clamp(1 - d[best]) };
  }

  /**
   * Sound in, ten milliseconds at a time out: { t, db, low, high, top, clear, hz }.
   * db: loudness, 0 is as loud as it goes. low, high, top: the loudness under 300 Hz, over 1500 Hz and over 5000 Hz.
   */
  function measure(rate, onFrame) {
    var hop = Math.round(rate * HOP_MS / 1000), step = Math.max(1, Math.round(rate / 12000)), slow = rate / step;
    var low = filter('low', 300, rate), high = filter('high', 1500, rate), top = filter('high', 5000, rate);
    var soft = filter('low', 1500, rate), softer = filter('low', 1500, rate), rumble = filter('high', 70, rate);
    var long = Math.ceil(slow * 0.05), ring = new Float32Array(long), tone = new Float32Array(long), put = 0, n = 0, skip = 0, e = [0, 0, 0, 0];
    return function (chunk, end) {
      for (var i = 0; i < chunk.length; i++) {
        var x = chunk[i], a = low(x), b = high(x), c = top(x), s = rumble(softer(soft(x)));
        e[0] += x * x; e[1] += a * a; e[2] += b * b; e[3] += c * c;
        if (++skip >= step) { skip = 0; ring[put] = s; put = (put + 1) % long; }
        if (++n < hop) continue;
        tone.set(ring.subarray(put)); tone.set(ring.subarray(0, put), long - put);
        var db = dB(e[0] / hop), p = db > -66 ? pitch(tone, slow) : { hz: 0, clear: 0 };
        onFrame({ t: end - (chunk.length - 1 - i) / rate * 1000, db: db, low: dB(e[1] / hop), high: dB(e[2] / hop), top: dB(e[3] / hop), clear: p.clear, hz: p.hz });
        n = 0; e = [0, 0, 0, 0];
      }
    };
  }

  // CLAP: dB over the room, dB up within 20 ms, loud enough, dB down again within `by` ms, and nothing with a tone in it.
  var CLAP = { over: 15, jump: 14, least: -40, fall: 8, by: 160, again: 120, tone: 0.7, bright: -10 };
  // BLOW: 300 ms of loud sound without a break or a tone, mostly deep. An "s" is only high, a vowel has a tone.
  // At 200 ms reading aloud set it off four times as often. Nobody blows for `most` ms: then it is a noise that stays.
  var BLOW = { over: 14, least: -40, tone: 0.8, middle: 0.55, deep: -12, frames: 30, enough: 27, stop: 12, most: 8000 };
  var HUM = { over: 8, least: -62, clear: 0.8, frames: 5, near: 1.5 };           // near: semitones it may glide in 50 ms

  /**
   * Frames in (from `measure`, or from a recording), events out. Adds loud, blow and floor to each frame.
   * The floor is the room: it follows a quieter moment at once and a louder one slowly.
   */
  function judge(on) {
    on = on || {};
    var floor = null, last = [], hit = null, hitAt = -1e9, count = 0;
    var windy = [], blowing = 0, blown = -1e9, tones = [], hum = null, gone = 0;

    function claps(f) {
      var before = last.slice(0, -1), quiet = before.slice(-5, -1).map(function (o) { return o.high; });
      if (hit) {
        hit.high = Math.max(hit.high, f.high); hit.db = Math.max(hit.db, f.db);
        hit.fell = hit.high - f.high >= CLAP.fall ? hit.fell + 1 : 0;
        if (f.t - hit.at > CLAP.by || (f.clear > CLAP.tone && f.db > hit.db - 20)) hit = null;
        else if (hit.fell >= 2 && f.t - hit.at > 45) {
          if (hit.high - hit.db > CLAP.bright) { count += 1; if (on.onClap) on.onClap({ at: hit.at, db: hit.db, count: count, known: f.t }); }
          hit = null;
        }
      } else if (quiet.length >= 3 && !blowing && f.t - blown > 200 && f.t - hitAt > CLAP.again && f.high > CLAP.least && f.high - floor > CLAP.over
        && f.high - Math.max.apply(null, quiet) > CLAP.jump) {
        var spoken = before.some(function (o) { return o.clear > CLAP.tone && o.db > floor + 12; });
        hitAt = f.t;
        if (!spoken) hit = { at: f.t - HOP_MS / 2, db: f.db, high: f.high, fell: 0 };
        if (on.onHit) on.onHit({ at: f.t - HOP_MS / 2, db: f.db, known: f.t });
      }
    }

    function blow(f) {
      windy.push(f); if (windy.length > BLOW.frames) windy.shift();
      var loud = windy.filter(function (o) { return o.db - floor > BLOW.over && o.db > BLOW.least; }).length;
      var tones = loud < BLOW.enough && !blowing ? 0 : windy.filter(function (o) { return o.clear > BLOW.tone; }).length;
      var strength = clamp((f.db - floor - 10) / 40);
      if (!blowing && loud >= BLOW.enough && tones <= 1 && middle(windy.map(function (o) { return o.clear; })) < BLOW.middle
        && middle(windy.map(function (o) { return o.low - o.db; })) > BLOW.deep) {
        blowing = windy[0].t; if (on.onBlow) on.onBlow({ on: true, at: blowing, strength: strength, known: f.t });
      } else if (blowing && (loud <= BLOW.stop || tones > 6 || f.t - blowing > BLOW.most)) {
        if (f.t - blowing > BLOW.most) floor = middle(windy.map(function (o) { return o.db; }));
        if (on.onBlow) on.onBlow({ on: false, at: f.t, ms: f.t - blowing }); blowing = 0; blown = f.t;
      }
      f.blow = blowing ? strength : 0;
    }

    function hums(f) {
      var ok = f.db - floor > HUM.over && f.db > HUM.least && f.clear > HUM.clear && f.hz >= LOWEST && f.hz <= HIGHEST;
      if (ok) { tones.push(noteOf(f.hz)); if (tones.length > HUM.frames) tones.shift(); }
      var note = tones.length === HUM.frames ? middle(tones) : null;
      var calm = note != null && tones.filter(function (n) { return Math.abs(n - note) < HUM.near; }).length >= HUM.frames - 1;
      if (ok && calm) {
        gone = 0;
        // A tone does not jump by an octave from one moment to the next; the ear for it does. It must insist.
        if (hum && Math.abs(Math.abs(note - hum.note) - 12) < 1 && ++hum.odd < 12) note = hum.note;
        else if (hum) hum.odd = 0;
        if (!hum) hum = { from: f.t, steady: note, since: f.t, odd: 0 };
        hum.note = note;
        if (Math.abs(note - hum.steady) > 0.8) { hum.steady = note; hum.since = f.t; }
        hum.steady += (note - hum.steady) * 0.05;
        if (on.onHum) on.onHum({ at: f.t, hz: 440 * Math.pow(2, (note - 69) / 12), note: note, cents: Math.round(100 * (note - Math.round(note))), ms: f.t - hum.since });
      } else if (hum && ++gone > 6) { hum = null; tones = []; gone = 0; if (on.onHum) on.onHum(null); }
      else if (!ok && !hum) tones = [];
    }

    return function (f) {
      if (floor == null) floor = Math.max(-90, f.db);
      floor = f.db < floor ? Math.max(-90, floor + (f.db - floor) * 0.2) : floor + 0.02;      // 2 dB a second up
      last.push(f); if (last.length > 9) last.shift();
      f.floor = floor;
      f.loud = clamp((f.db - floor - 6) / Math.max(20, -12 - floor));
      claps(f); blow(f); hums(f);
      if (on.onFrame) on.onFrame(f);
      return f;
    };
  }

  /** How steady a rhythm is, from the times (ms) of its beats: gap in ms, beats a minute, and how far off the middle beat is. */
  function rhythm(times) {
    if (times.length < 3) return null;
    var gap = middle(times.slice(1).map(function (t, i) { return t - times[i]; }));
    if (!(gap > 0)) return null;
    var at = times.map(function (t) { return Math.round((t - times[0]) / gap); });         // a missed beat leaves a hole
    var n = at.length, mx = at.reduce(sum) / n, my = times.reduce(sum) / n, up = 0, down = 0;
    at.forEach(function (x, i) { up += (x - mx) * (times[i] - my); down += (x - mx) * (x - mx); });
    gap = up / down;
    return { gap: gap, bpm: 60000 / gap, off: middle(times.map(function (t, i) { return Math.abs(t - my - gap * (at[i] - mx)); })) };
  }
  function sum(a, b) { return a + b; }

  /** Sample counts to page time. A chunk can come late but never early, so the least delay seen is the true one. */
  function clock(rate) {
    var least = Infinity;
    return function (samples, now) {
      var t = samples / rate * 1000;
      least = Math.min(least + 0.002, now - t);           // the two clocks drift a little
      return t + least;
    };
  }

  // ---- The microphone itself ----
  // Each way in turn, until one gives sound. The first is what suits a control: no processing, so that a clap
  // is not taken for noise and blowing is not filtered away.
  var TRIES = ['raw', 'context', 'processed', 'other'];
  var RAW = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };
  var COOKED = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
  var LISTEN_MS = 1200, LOST_MS = 5000;                  // lost: longer than a pause, some phones turn a quiet room into zeros
  // A dead input may give the last bit of a 16-bit sample as noise. The quietest real room is far louder than 4 of those.
  var DEAD = 4 / 32768;
  var WORKLET = 'registerProcessor("sh-ear",class extends AudioWorkletProcessor{constructor(){super();this.b=new Float32Array(512);this.n=0}' +
    'process(i){const c=i[0][0];for(let k=0;k<128;k++){this.b[this.n++]=c?c[k]:0;if(this.n===512){this.port.postMessage({s:currentFrame+k+1,b:this.b});this.n=0}}return true}})';
  var good = null;                                       // the way that worked last on this page

  /** Hands over the sound of a stream in chunks. It ends in the loudspeaker at volume 0: what leads nowhere may never run. */
  async function pull(ctx, stream, onChunk) {
    var src = ctx.createMediaStreamSource(stream), mute = ctx.createGain(), node = null;
    mute.gain.value = 0; mute.connect(ctx.destination);
    if (ctx.audioWorklet && typeof AudioWorkletNode !== 'undefined') {
      var url = URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' }));
      try {
        await ctx.audioWorklet.addModule(url);
        node = new AudioWorkletNode(ctx, 'sh-ear', { channelCount: 1, channelCountMode: 'explicit' });
        node.port.onmessage = function (e) { onChunk(e.data.b, e.data.s); };
      } catch { node = null; } finally { URL.revokeObjectURL(url); }
    }
    if (!node) {
      var seen = 0;
      node = ctx.createScriptProcessor(512, 1, 1);
      node.onaudioprocess = function (e) { var b = e.inputBuffer.getChannelData(0); seen += b.length; onChunk(new Float32Array(b), seen); };
    }
    src.connect(node); node.connect(mute);
    return function () { src.disconnect(); node.disconnect(); mute.disconnect(); if (node.port) node.port.onmessage = null; else node.onaudioprocess = null; };
  }

  function make(on) {
    on = on || {};
    var ctx = null, stream = null, unplug = null, stopped = false, feed = null;
    var heard = { chunks: 0, peak: 0, at: 0 }, watch = null;
    var sleep = function (ms) { return new Promise(function (ok) { setTimeout(ok, ms); }); };

    function newContext() { closeContext(); ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' }); return Promise.race([ctx.resume().catch(function () {}), sleep(500)]); }
    function closeContext() { if (unplug) unplug(); unplug = null; if (ctx) ctx.close().catch(function () {}); ctx = null; }
    function closeStream() { if (stream) stream.getTracks().forEach(function (t) { t.stop(); }); stream = null; }
    function stop() { stopped = true; clearInterval(watch); closeStream(); closeContext(); }
    async function open(audio) { closeStream(); stream = await navigator.mediaDevices.getUserMedia({ audio: audio }); if (stopped) closeStream(); }

    /** Plugs the open microphone in and waits for a sample that is more than a dead input gives. */
    async function listen(how) {
      if (stopped || !stream) return null;
      var time = clock(ctx.sampleRate), judged = judge(on), began = ctx.currentTime, from = performance.now();
      var frames = measure(ctx.sampleRate, judged);
      heard = { chunks: 0, peak: 0, at: from };
      feed = function (chunk, samples) {
        var most = 0;
        for (var i = 0; i < chunk.length; i++) most = Math.max(most, Math.abs(chunk[i]));
        heard.chunks += 1; heard.peak = Math.max(heard.peak, most);
        if (most > DEAD || how === 'processed') heard.at = performance.now();     // its noise filter may give zeros for minutes
        if (heard.peak > DEAD) frames(chunk, time(samples, performance.now()));      // the zeros before the first sound are not the room
      };
      var plug = await pull(ctx, stream, function (b, s) { if (feed) feed(b, s); });
      if (stopped) { plug(); return null; }
      unplug = plug;
      while (!stopped && performance.now() - from < LISTEN_MS && heard.peak <= DEAD) await sleep(40);
      if (stopped) return null;
      var track = stream.getAudioTracks()[0], set = track.getSettings ? track.getSettings() : {};
      return {
        how: how, sound: heard.peak > DEAD, ms: Math.round(performance.now() - from), chunks: heard.chunks, peak: Math.round(dB(heard.peak * heard.peak)),
        state: ctx.state, clock: Math.round((ctx.currentTime - began) * 1000), rate: ctx.sampleRate, muted: !!track.muted, live: track.readyState === 'live',
        echo: !!set.echoCancellation, noise: !!set.noiseSuppression, gain: !!set.autoGainControl, delay: Math.round((set.latency || 0) * 1000),
      };
    }

    /** Tells once when the sound stops coming. Two looks in a row, because a busy page may get its sound late. */
    function guard() {
      var late = 0;
      watch = setInterval(function () {
        var track = stream && stream.getAudioTracks()[0];
        var why = !track || track.readyState === 'ended' ? 'ended' : track.muted ? 'muted' : ctx.state !== 'running' ? 'suspended' : 'silent';
        late = why === 'ended' || performance.now() - heard.at > LOST_MS ? late + 1 : 0;
        if (late < 2) return;
        clearInterval(watch);
        if (on.onLost) on.onLost(why);
      }, 400);
    }

    async function start() {
      var tries = [], mine = null, others = [];
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !(window.AudioContext || window.webkitAudioContext)) return { ok: false, error: 'none', tries: tries };
      /** One way in; true when it gives sound. */
      async function attempt(how, setUp) {
        if (stopped) return false;
        if (tries.length && on.onTry) on.onTry(how);
        try {
          await setUp();
          var r = await listen(how);
          if (r) tries.push(r);
          return !!r && r.sound;
        } catch (err) {
          tries.push({ how: how, sound: false, error: err.name || 'error' });
          if (err.name === 'NotAllowedError') throw err;
          return false;
        }
      }
      var ways = {
        raw: function () { return attempt('raw', async function () { var ready = newContext(); await open(RAW); await ready; }); },   // made in the tap: an iPhone wants that
        context: function () { return stream ? attempt('context', newContext) : false; },                                            // the same microphone, a context made after the permission
        processed: function () { return attempt('processed', async function () { if (unplug) unplug(); unplug = null; var ready = newContext(); await open(COOKED); await ready; }); },
        other: async function () {
          mine = stream && stream.getAudioTracks()[0].getSettings ? stream.getAudioTracks()[0].getSettings().deviceId : null;
          if (navigator.mediaDevices.enumerateDevices) others = (await navigator.mediaDevices.enumerateDevices().catch(function () { return []; })).filter(function (d) { return d.kind === 'audioinput' && d.deviceId && d.deviceId !== mine && d.deviceId !== 'default'; }).slice(0, 3);
          for (var i = 0; i < others.length; i++) {
            var pick = Object.assign({ deviceId: { exact: others[i].deviceId } }, RAW);
            if (await attempt('other', async function () { var ready = newContext(); await open(pick); await ready; })) return true;
          }
          return false;
        },
      };
      try {
        var order = good === 'processed' ? ['processed', 'raw', 'context', 'other'] : TRIES;
        for (var i = 0; i < order.length && !stopped; i++) {
          if (await ways[order[i]]()) { good = order[i]; guard(); return { ok: true, how: good, tries: tries }; }
        }
      } catch (err) { stop(); return { ok: false, error: err.name || 'error', tries: tries }; }
      if (stopped) return { ok: false, error: 'stopped', tries: tries };
      stop();
      var last = tries.filter(function (t) { return t.error; });
      return { ok: false, error: last.length === tries.length && last.length ? last[0].error : 'silent', tries: tries };
    }

    return { start: start, stop: stop };
  }

  Object.assign(make, { TRIES: TRIES, measure: measure, judge: judge, pitch: pitch, rhythm: rhythm, clock: clock, noteOf: noteOf, noteName: noteName });
  if (typeof SH !== 'undefined' && SH.sense) SH.sense.add('sound', make);
  if (typeof module !== 'undefined' && module.exports) module.exports = make;
})();
