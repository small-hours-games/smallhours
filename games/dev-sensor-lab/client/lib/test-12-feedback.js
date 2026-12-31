// Sensor Lab, "Feedback": what the phone gives back, and how long a finger takes to reach the picture on the TV.
// A page cannot know if a buzz was felt. So the person taps as soon as they notice anything, and buzzes of several
// lengths, sounds and flashes come in an order nobody knows. That gives what is noticed, what is imagined, and how late
// each comes next to the others. The way to the TV is timed with small messages, and by the phone's camera, which sees
// the TV's screen itself.
(function () {
  'use strict';

  var LONG = 40;                                  // ms: a buzz this long has to be felt. The kit makes its ticks this long if it must (STRETCH there)
  // none: nothing at all happens. Somebody who just taps along gives themselves away there.
  var CUES = { long: [['buzz', 10], ['buzz', 20], ['buzz', 40], ['buzz', 80], ['buzz', 10], ['buzz', 20], ['buzz', 40], ['buzz', 80], ['sound'], ['sound'], ['sound'], ['light'], ['light'], ['light'], ['none'], ['none'], ['none']],
    quick: [['buzz', 20], ['buzz', 40], ['buzz', 60], ['buzz', 80], ['sound'], ['sound'], ['light'], ['light'], ['none'], ['none'], ['none']] };
  var PAIRS = [[20, 40], [40, 20], [40, 80], [80, 40]];
  var ANSWER = { from: 100, to: 900 };            // ms after a cue. Nobody is faster than 100: that was a guess
  var DOUBLE = 300;                               // ms: a second tap this soon after an answer belongs to it
  var FALSE_TAPS = 2;                             // more, and nobody knows which taps were answers
  var LATE = 100;                                 // ms one way: a message that needs longer is felt as a hitch
  var PING_MS = 250, FLASHES = 8;
  var GRID = [8, 6];                              // the camera's picture is made this small at once
  // The same line as in public/js/input-link.js, so that the numbers are those of the games.
  var RTC = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };

  function middle(list) { return list.length ? list.slice().sort(function (a, b) { return a - b; })[Math.floor(list.length / 2)] : null; }
  function mean(list) { return list.length ? list.reduce(function (a, b) { return a + b; }, 0) / list.length : null; }
  function two(n) { return n == null ? null : Math.round(n * 100) / 100; }
  function whole(n) { return n == null ? null : Math.round(n); }
  function shuffled(list) {
    var out = list.slice();
    for (var i = out.length - 1; i > 0; i--) { var k = Math.floor(Math.random() * (i + 1)), v = out[i]; out[i] = out[k]; out[k] = v; }
    return out;
  }

  // ---- The maths ----
  /** Two of three is noticed. Less is luck. */
  function enough(n, of) { return of > 0 && n / of >= 0.66; }

  /**
   * cues: [{ kind, ms, at }], taps: [ms]. Which cue each tap answers; a tap that answers none was a false one.
   * { buzz: { asked, noticed, took }, sound, light, wrong, sure, works, shortest }
   */
  function score(cues, taps) {
    var free = taps.slice(), out = { buzz: null, sound: null, light: null };
    var answered = cues.map(function (c) {
      var i = free.findIndex(function (t) { return t - c.at >= ANSWER.from && t - c.at <= ANSWER.to; });
      if (c.kind === 'none' || i < 0) return { kind: c.kind, ms: c.ms, took: null };
      var tap = free.splice(i, 1)[0];
      if (free[i] - tap <= DOUBLE) free.splice(i, 1);
      return { kind: c.kind, ms: c.ms, took: tap - c.at };
    });
    Object.keys(out).forEach(function (kind) {
      var mine = answered.filter(function (a) { return a.kind === kind; }), got = mine.filter(function (a) { return a.took != null; });
      out[kind] = { asked: mine.length, noticed: got.length, took: middle(got.map(function (a) { return a.took; })) };
    });
    var buzzes = answered.filter(function (a) { return a.kind === 'buzz'; }), got = function (a) { return a.took != null; };
    var from = function (ms) { var list = buzzes.filter(function (a) { return a.ms >= ms; }); return enough(list.filter(got).length, list.length); };
    out.wrong = free.length;
    out.works = { buzz: from(LONG), sound: enough(out.sound.noticed, out.sound.asked) };
    // Whoever noticed one of the three was taking part, so what they missed was the phone. Who missed all of them, also
    // the flash that every phone can give, was not.
    out.sure = free.length <= FALSE_TAPS && (out.works.buzz || out.works.sound || enough(out.light.noticed, out.light.asked));
    // The shortest buzz that was felt every time, with two of three of all that are as long or longer. One missed long
    // buzz among felt shorter ones was the person, not the motor.
    out.shortest = buzzes.map(function (a) { return a.ms; }).sort(function (a, b) { return a - b; })
      .find(function (ms) { return from(ms) && buzzes.every(function (b) { return b.ms !== ms || got(b); }); }) || null;
    return out;
  }

  /**
   * pings: [{ line: 'fast' | 'relay', total, held, drawn }], the answers. sent: { fast, relay }, how many were sent.
   * One way for both lines, the TV page's own part, and for the better line how many were sent and came late or never.
   */
  function way(pings, sent) {
    var oneWay = function (line) { return pings.filter(function (p) { return p.line === line; }).map(function (p) { return Math.max(0, p.total - p.held) / 2; }); };
    var of = function (line) { var mine = oneWay(line); return mine.length < 3 ? null : middle(mine); };
    var out = { fast: of('fast'), relay: of('relay'), drawn: pings.length < 3 ? null : middle(pings.map(function (p) { return p.drawn; })) };
    var best = out.fast != null ? 'fast' : 'relay';
    out.sent = (sent && sent[best]) || 0;
    out.late = Math.max(0, out.sent - oneWay(best).filter(function (ms) { return ms <= LATE; }).length);
    return out;
  }

  /**
   * How long after each change was sent the camera saw it. frames: [[ms, brightness of every cell...]], changes: [[ms, 1 or 0]].
   * It finds the TV in the picture by itself: the cells that get brighter and darker the most. Null when it saw none.
   */
  function camera(frames, changes) {
    var SETTLED = 400;                             // ms: a new picture is there by then, on any TV
    var stateAt = function (t) {
      for (var i = changes.length - 1; i >= 0; i--) if (t >= changes[i][0]) return t - changes[i][0] >= SETTLED ? changes[i][1] : null;
      return null;
    };
    var on = [], off = [];
    frames.forEach(function (f) { var s = stateAt(f[0]); if (s != null) (s ? on : off).push(f); });
    if (on.length < 3 || off.length < 3) return null;
    var contrast = frames[0].slice(1).map(function (_v, i) { var at = function (f) { return f[i + 1]; }; return mean(on.map(at)) - mean(off.map(at)); });
    var most = Math.max.apply(null, contrast);
    if (most < 12) return null;
    var light = frames.map(function (f) { return [f[0], mean(f.slice(1).filter(function (_v, i) { return contrast[i] >= most * 0.6; }))]; });
    var times = [];
    changes.forEach(function (c, n) {
      var next = changes[n + 1] ? changes[n + 1][0] : Infinity, value = function (f) { return f[1]; };
      var before = mean(light.filter(function (f) { return f[0] <= c[0] && f[0] > c[0] - 150; }).map(value));
      var after = mean(light.filter(function (f) { return f[0] >= c[0] + SETTLED && f[0] <= next; }).map(value));
      if (before == null || after == null || (after - before) * (c[1] ? 1 : -1) < most * 0.4) return;
      var half = (before + after) / 2;
      for (var i = 1; i < light.length; i++) {
        var a = light[i - 1], b = light[i];
        if (b[0] <= c[0] || (b[1] - half) * (after - before) < 0) continue;
        var part = (half - a[1]) / (b[1] - a[1]);
        times.push(a[0] + (b[0] - a[0]) * Math.max(0, Math.min(1, Number.isFinite(part) ? part : 1)) - c[0]);
        return;
      }
    });
    return times.length < 3 ? null : { late: middle(times), seen: times.length, light: light };
  }

  /** What is kept of it all. Without `sure` it says to try again: that is about the person, not about the phone. */
  function outcome(d) {
    var got = d.got, w = d.way, seen = d.seen || {}, told = d.told || [], best = w.fast != null ? w.fast : w.relay;
    var r = {
      motor: d.motor, buzz: got.works.buzz, sound: got.works.sound,
      felt: got.buzz.noticed, buzzes: got.buzz.asked, shortest: got.shortest, heard: got.sound.noticed, sounds: got.sound.asked, seen: got.light.noticed, lights: got.light.asked, wrong: got.wrong,
      told: told.filter(function (t) { return t.right; }).length, pairs: told.length,
      fast: whole(w.fast), relay: whole(w.relay), drawn: whole(w.drawn), whole: best == null || w.drawn == null ? null : whole((d.touch || 0) + best + w.drawn),
      sent: w.sent, late: w.late,
      // Without the time a picture was taken there is only the time it reached the page, with the camera's own delay in it.
      picture: seen.captured ? whole(seen.late) : null, atmost: seen.captured ? null : whole(seen.late),
    };
    if (!got.sure) r.error = got.wrong > FALSE_TAPS ? 'Could not tell: ' + got.wrong + ' taps came when nothing happened. Try it again' : 'Could not tell: too little was noticed, even of the flashes. Try it again';
    return r;
  }
  function steady(r) { return !r.sent || r.late / r.sent <= 0.1; }

  // About 100 ms from a finger to a picture feels like one thing. The page only knows when its picture is ready. The
  // browser's last step and a TV in game mode need some 30 to 50 ms more: so 60 for the page. The camera sees all: 100.
  // Up to twice that is felt, but fine for a quiz or a menu. `atmost` has the camera's own delay in it, so it is shown
  // but not judged. More than one message in ten late or lost is a line that hitches: not good. `good` also needs the
  // motor, felt from 40 ms: the kit makes its shortest buzz that long, not longer. Only a buzz is felt without looking.
  // Sound alone is lost when several phones play in one room, and nobody looks at the phone.
  // Null when nobody can tell: the taps said nothing, or only the flashes were noticed. The volume or the phone's own
  // vibration setting may be off then, and vibrate() says true all the same.
  function verdict(r) {
    if (!r || r.error || !(r.buzz || r.sound)) return null;
    var quick = r.picture != null ? r.picture / 100 : r.whole != null ? r.whole / 60 : null;
    if (r.buzz && r.shortest && r.shortest <= LONG && quick != null && quick <= 1 && steady(r)) return 'good';
    return quick == null || quick <= 2 ? 'usable' : 'no';
  }
  function sum(r) {
    if (r.error) return r.error;
    var out = [r.motor ? r.felt + ' of ' + r.buzzes + ' buzzes felt' + (r.shortest ? ', from ' + r.shortest + ' ms' : '') : 'cannot vibrate',
      r.heard + ' of ' + r.sounds + ' sounds heard', r.seen + ' of ' + r.lights + ' flashes seen'];
    var check = [r.motor && !r.buzz ? 'vibration is on in the phone’s settings' : '', r.sound ? '' : 'the volume is up'].filter(Boolean);
    if (check.length) out.push('check that ' + check.join(' and ') + ', then test again');
    if (r.wrong) out.push(r.wrong + (r.wrong === 1 ? ' false tap' : ' false taps'));
    if (r.pairs) out.push('longer buzz known ' + r.told + ' of ' + r.pairs);
    out.push(r.whole != null ? 'finger to TV page ' + r.whole + ' ms' : 'way to the TV not measured');
    if (r.fast == null && r.relay != null) out.push('only over the server');
    if (!steady(r)) out.push('unsteady: ' + r.late + ' of ' + r.sent + ' messages late or lost');
    if (r.picture != null) out.push('TV picture seen after ' + r.picture + ' ms');
    if (r.atmost != null) out.push('TV picture seen within ' + r.atmost + ' ms, the camera’s own delay included');
    if (r.saved === false) out.push('not saved');
    return out.join(' · ');
  }

  // ---- The messages between the phone and the TV ----
  // They travel under a name of their own, `feedback`. The phone gets them with lab.onSignal. The TV's own handler only
  // knows sdp and candidates at the top level, so tvEnd takes ours out first.
  function shut(pc) { try { if (pc) pc.close(); } catch { /* closed already */ } }
  function read(text) { try { return JSON.parse(text) || {}; } catch { return {}; } }

  /** The phone's end. `both` times both lines, and `sent` counts those; `best` sends one message on the fastest
   * line. onPong gets each answer, `timed` when it came from `both`. */
  function phoneEnd(lab, onPong) {
    var pc = null, dc = null, sent = {}, timed = { fast: 0, relay: 0 }, n = 0, late = [];
    var pong = function (m) {
      var s = sent[m.n];
      if (!s || !Number.isFinite(m.held) || !Number.isFinite(m.drawn)) return;
      delete sent[m.n];
      onPong({ timed: s.timed, line: s.line, at: s.at, total: performance.now() - s.at, held: m.held, drawn: m.drawn });
    };
    var over = function (signal) { send({ type: 'RTC_SIGNAL', signal: { feedback: signal } }); };
    lab.onSignal(function (m) {
      if (m.n) { pong(m); return; }
      if (!pc) return;
      if (m.sdp) pc.setRemoteDescription(m.sdp).then(function () { late.splice(0).forEach(add); late = null; }).catch(function () {});
      else if (m.candidate) { if (late) late.push(m.candidate); else add(m.candidate); }
    });
    function add(c) { pc.addIceCandidate(c).catch(function () {}); }
    if (typeof RTCPeerConnection !== 'undefined') {
      pc = new RTCPeerConnection(RTC);
      dc = pc.createDataChannel('feedback', { ordered: false, maxRetransmits: 0 });
      dc.onmessage = function (e) { pong(read(e.data)); };
      pc.onicecandidate = function (e) { if (e.candidate) over({ candidate: e.candidate }); };
      pc.createOffer().then(function (o) { return pc.setLocalDescription(o); }).then(function () { over({ sdp: pc.localDescription }); }).catch(function () {});
    }
    var go = function (line, more, count) {
      var m = Object.assign({ n: ++n }, more);
      sent[n] = { line: line, at: performance.now(), timed: !!count };
      if (count) timed[line] += 1;
      if (line === 'fast') { try { dc.send(JSON.stringify(m)); } catch { delete sent[n]; } } else over(m);
      return performance.now();
    };
    var open = function () { return !!dc && dc.readyState === 'open'; };
    return {
      both: function () { if (open()) go('fast', null, true); go('relay', null, true); },
      sent: timed,
      /** On the fastest line there is. Returns when it left. */
      best: function (more) { return go(open() ? 'fast' : 'relay', more); },
      close: function () { lab.onSignal(null); shut(pc); },
    };
  }

  /** The TV's end, once for the page: answers when the picture that shows the message is on its way to the screen. */
  var ends = {};
  function tvEnd() {
    var game = SH.game('sensor-lab');
    if (!game || game.feedbackEnd) return;
    game.feedbackEnd = true;
    var was = game.onRtcSignal;
    game.onRtcSignal = function (msg) {
      var m = msg.signal && msg.signal.feedback, id = msg.fromPlayerId;
      if (!m) return was.call(game, msg);
      if (!id) return;
      if (m.n) { answer(m, function (r) { send({ type: 'RTC_SIGNAL', toPlayerId: id, signal: { feedback: r } }); }); return; }
      if (m.sdp) {
        if (typeof RTCPeerConnection === 'undefined') return;
        shut(ends[id] && ends[id].pc);
        var pc = new RTCPeerConnection(RTC), me = ends[id] = { pc: pc, late: [] };
        pc.onicecandidate = function (e) { if (e.candidate) send({ type: 'RTC_SIGNAL', toPlayerId: id, signal: { feedback: { candidate: e.candidate } } }); };
        pc.ondatachannel = function (e) {
          var dc = e.channel;
          dc.onmessage = function (ev) { answer(read(ev.data), function (r) { try { dc.send(JSON.stringify(r)); } catch { /* the phone is gone */ } }); };
          dc.onclose = function () { shut(pc); if (ends[id] === me) delete ends[id]; };
        };
        pc.setRemoteDescription(m.sdp).then(function () { me.late.splice(0).forEach(function (c) { pc.addIceCandidate(c).catch(function () {}); }); me.late = null; return pc.createAnswer(); })
          .then(function (a) { return pc.setLocalDescription(a); })
          .then(function () { send({ type: 'RTC_SIGNAL', toPlayerId: id, signal: { feedback: { sdp: pc.localDescription } } }); }).catch(function () {});
      } else if (m.candidate && ends[id]) {
        if (ends[id].late) ends[id].late.push(m.candidate); else ends[id].pc.addIceCandidate(m.candidate).catch(function () {});
      }
    };
  }
  function answer(m, reply) {
    var from = performance.now(), n = Number(m.n);
    var mine = Array.from(document.querySelectorAll('.sl-feedback-tv')).find(function (b) { return b.dataset.mark && b.dataset.mark === String(m.mark); });
    if (mine) mine.querySelector('.sl-feedback-flash').classList.toggle('sl-feedback-white', !!m.white);
    // The first frame draws the change. When the second begins, that picture has been handed to the screen.
    requestAnimationFrame(function () { requestAnimationFrame(function () { var ms = two(performance.now() - from); reply({ n: n, drawn: ms, held: ms }); }); });
  }

  // ---- The picture on the TV ----
  var STYLE = '<style>' +
    '.sl-feedback-tv{position:relative;width:100%;margin:10px auto 0;color:#fff;font-weight:800;container-type:inline-size}' +
    '.sl-feedback-say{font-size:2.4rem;line-height:1.2;min-height:2.4em;display:grid;place-items:center;text-align:center}' +
    '.sl-feedback-row{display:grid;grid-template-columns:repeat(3,1fr);gap:18px;margin:10px 0 22px}' +
    '.sl-feedback-row div{background:#13234a;border-radius:22px;padding:14px;text-align:center}' +
    '.sl-feedback-row b{display:block;font-size:3.6rem;line-height:1.15}.sl-feedback-row span{font-size:1.5rem;color:#b6c4e6}' +
    '.sl-feedback-way{font-size:1.6rem;display:flex;justify-content:space-between;align-items:baseline}.sl-feedback-way b{font-size:2.4rem;color:#facc15}' +
    '.sl-feedback-bar{display:flex;gap:4px;height:34px;margin:8px 0;border-radius:10px;overflow:hidden;background:#13234a}.sl-feedback-bar i{height:100%;width:0}' +
    '.sl-feedback-key{display:flex;gap:28px;font-size:1.4rem;color:#dbe4fb}.sl-feedback-key i{display:inline-block;width:20px;height:20px;border-radius:5px;margin-right:9px;vertical-align:-2px}' +
    '.sl-feedback-a{background:#a78bfa}.sl-feedback-b{background:#38bdf8}.sl-feedback-c{background:#4ade80}' +
    '@container (max-width:620px){.sl-feedback-say{font-size:1.7rem}.sl-feedback-row{gap:8px}.sl-feedback-row div{padding:8px}.sl-feedback-row b{font-size:2.1rem}.sl-feedback-row span,.sl-feedback-way,.sl-feedback-key{font-size:1.15rem}.sl-feedback-key{gap:12px}.sl-feedback-flash{font-size:1.7rem;text-align:center}}' +
    '.sl-feedback-flash{position:absolute;inset:-10px 0;border-radius:22px;background:#000;border:6px solid #38bdf8;display:grid;place-items:center;font-size:2.6rem}' +
    '.sl-feedback-flash[hidden]{display:none}.sl-feedback-flash.sl-feedback-white{background:#fff;color:#fff}</style>';
  var SCALE = 150;                                 // ms: the whole width of the bar
  function tvHtml() {
    var tile = function (id, icon, word) { return '<div data-is="' + id + '"><b>–</b><span>' + icon + ' ' + word + '</span></div>'; };
    var key = function (id, word) { return '<span><i class="sl-feedback-' + id + '"></i>' + word + ' <b data-ms="' + id + '">–</b></span>'; };
    return STYLE + '<div class="sl-feedback-tv"><div class="sl-feedback-say"></div>' +
      '<div class="sl-feedback-row">' + tile('buzz', '📳', 'felt') + tile('sound', '🔊', 'heard') + tile('light', '💡', 'seen') + '</div>' +
      '<div class="sl-feedback-way"><span>From the finger to the TV page</span><b>–</b></div>' +
      '<div class="sl-feedback-bar"><i class="sl-feedback-a"></i><i class="sl-feedback-b"></i><i class="sl-feedback-c"></i></div>' +
      '<div class="sl-feedback-key">' + key('a', 'phone') + key('b', 'Wi-Fi') + key('c', 'TV page') + '</div>' +
      '<div class="sl-feedback-flash" hidden>Point the phone’s camera here</div></div>';
  }
  function tv(box, live) {
    tvEnd();
    var all = box.querySelector('.sl-feedback-tv');
    if (!all) return;
    var put = function (el, text) { if (el.textContent !== text) el.textContent = text; };
    box.style.flex = '1 1 0'; box.style.minWidth = 0;       // several phones share the width
    if (live.mark) all.dataset.mark = live.mark;
    if (live.text != null) put(all.querySelector('.sl-feedback-say'), live.text);
    if (live.step == null) return;                 // words only: the numbers stay as they are
    ['buzz', 'sound', 'light'].forEach(function (k) { put(all.querySelector('[data-is="' + k + '"] b'), live[k + 'of'] ? live[k] + ' of ' + live[k + 'of'] : '–'); });
    var parts = { a: live.touch, b: live.line, c: live.drawn }, sumMs = 0, known = false;
    Object.keys(parts).forEach(function (k) {
      var v = parts[k];
      if (v != null) { sumMs += v; known = known || k !== 'a'; }
      put(all.querySelector('[data-ms="' + k + '"]'), v == null ? '–' : Math.round(v) + ' ms');
      all.querySelector('.sl-feedback-bar .sl-feedback-' + k).style.width = Math.min(100, (v || 0) / SCALE * 100) + '%';
    });
    put(all.querySelector('.sl-feedback-way b'), known ? Math.round(sumMs) + ' ms' : '–');
    var flash = all.querySelector('.sl-feedback-flash');
    flash.hidden = !live.look;
    put(flash, live.look === 1 ? 'Point the phone’s camera here' : '');
  }

  // ---- The test on the phone ----
  var BOX = '<style>.sl-area.sl-feedback-tap{border:4px solid #38bdf8;font-size:2.2rem;text-align:center}.sl-area.sl-feedback-tap:active{background:#13234a}' +
    '.sl-area.sl-feedback-two{grid-template-columns:1fr 1fr;gap:12px;border:0;background:none;place-items:stretch}.sl-feedback-two button{border-radius:18px;background:#1e2f5c;border:3px solid #38bdf8;color:#fff;font-size:1.8rem;font-weight:800}.sl-feedback-two button:disabled{opacity:.35}' +
    '.sl-area.sl-feedback-look{border-style:solid;overflow:hidden}.sl-feedback-look video{width:100%;height:100%;object-fit:cover;min-height:0}</style>';

  async function run(lab) {
    lab.say((lab.quick ? 'About 20 seconds' : 'About 45 seconds') + ': buzzes, sounds and flashes, and how fast the TV follows. Turn the phone’s sound on.' + (lab.quick ? '' : ' The camera comes last, and you may say no: no picture is saved or sent.'), 'Start');
    await lab.go();
    var audio = lab.audio();                       // now, in the tap: an iPhone allows it only here
    await SH.sense.load('feedback');
    var K = SH.sense.feedback, fb = K({ audio: audio }), now = function () { return performance.now(); }, zero = now();
    var rows = [], steps = [], pings = [], cues = [], taps = [], touches = [], stream = null, pinger = null;
    var shown = { step: 0, mark: Math.random().toString(36).slice(2, 10), buzz: 0, sound: 0, light: 0 };
    var keep = function (letter, t, more) { if (rows.length < 8000) rows.push([letter, two(t - zero)].concat(more.map(two))); };
    var show = function () { lab.live(Object.assign({}, shown), true); };
    var begin = function (id, text, button) { steps.push({ id: id, from: two(now() - zero) }); shown.step += 1; shown.text = text; lab.say(text, button); show(); };
    var line = phoneEnd(lab, function (p) {
      keep('p', p.at, [p.line === 'fast' ? 1 : 0, p.total, p.held, p.drawn]);
      if (p.timed) pings.push(p);                  // also one that comes when that step is over: late is what we ask
      var w = way(pings, line.sent);
      shown.line = whole(w.fast != null ? w.fast : w.relay); shown.drawn = whole(w.drawn);
    });

    try {
      // The line to the TV, while the phone's own sensor listens for its motor
      var shakes = [], from = 0, motor = fb.has.buzz;
      await lab.ready({ n: 1, of: 2, picture: '📳', title: 'Hold it still', how: 'Hold the phone still in your hand.' + (motor ? ' It buzzes in a strange rhythm' : '') });
      begin('hold', 'Hold the phone still in your hand' + (motor ? '. It buzzes in a strange rhythm' : ''));
      pinger = setInterval(line.both, PING_MS);
      await lab.wait(lab.quick ? 300 : 700);
      lab.onMotion(function (e) {
        var a = e.accelerationIncludingGravity || e.acceleration || {};
        if (a.x == null) return;
        shakes.push([e.timeStamp - from, a.x, a.y, a.z]);
        keep('m', e.timeStamp, [a.x, a.y, a.z]);
      });
      from = now();
      keep('v', from, [K.CELL]);                   // the code of the kit begins here
      var says = motor ? navigator.vibrate(K.codePattern()) : false;
      await lab.wait(K.CODE.length * K.CELL + 250);
      lab.onMotion(null);
      clearInterval(pinger);
      show();
      var sensor = K.shaken(shakes);

      // What the person notices
      await lab.ready({ n: 2, of: 2, picture: '💥', title: 'Be quick', how: 'The phone buzzes, beeps or flashes, a few times. Tap the box each time, as soon as you notice it' });
      begin('notice', 'Tap the box as soon as you feel, hear or see something');
      var box = lab.area('sl-feedback-tap');
      box.innerHTML = BOX + 'Tap here';
      box.addEventListener('pointerdown', function (e) { taps.push(e.timeStamp); touches.push(now() - e.timeStamp); keep('t', e.timeStamp, [now() - e.timeStamp]); });
      await lab.wait(lab.quick ? 1000 : 1500);
      var list = shuffled(CUES[lab.quick ? 'quick' : 'long']).filter(function (c) { return c[0] !== 'buzz' || motor; });
      for (var i = 0; i < list.length; i++) {
        var kind = list[i][0], cue = { kind: kind, ms: list[i][1] || 0, at: now() };
        if (kind === 'buzz') navigator.vibrate(cue.ms); else if (kind !== 'none') fb.only(kind, 'win', 1);
        cues.push(cue);
        keep(kind.charAt(0), cue.at, [cue.ms]);    // b, s, l, n
        await lab.wait(ANSWER.to + Math.random() * 450);
        var s = score(cues, taps);                 // told only now: the TV must not give it away
        ['buzz', 'sound', 'light'].forEach(function (k) { shown[k] = s[k].noticed; shown[k + 'of'] = s[k].asked; });
        if (touches.length) shown.touch = whole(middle(touches));
        show();
      }
      if (!taps.length) { lab.done({ error: 'Nobody tapped the box. Try it again' }); return; }      // says nothing about the phone
      var got = score(cues, taps);
      if (got.sure) K.remember({ buzz: motor ? got.works.buzz : undefined, from: got.shortest, sound: got.works.sound });

      // Which lengths can be told apart
      var told = [];
      if (!lab.quick && motor && got.works.buzz && got.sure) told = await compare();

      var seen = lab.quick || !got.sure ? { why: 'left out' } : await look();
      lab.say('Saving …');
      var w = way(pings, line.sent), touch = middle(touches);
      var behind = function (k) { return got[k].took == null || got.light.took == null ? null : whole(got[k].took - got.light.took); };
      var result = outcome({ got: got, way: w, touch: touch, seen: seen, told: told, motor: motor });
      var facts = {
        // sensor: did it feel the motor? null: the readings came too seldom or in bunches, so nobody knows.
        vibrateSays: says, sensor: sensor && sensor.score > K.SHAKES, sensorScore: sensor && sensor.score, sensorLate: sensor && sensor.late, touch: two(touch),
        took: { buzz: whole(got.buzz.took), sound: whole(got.sound.took), light: whole(got.light.took) }, buzzBehindLight: behind('buzz'), soundBehindLight: behind('sound'),
        audio: { base: two((audio.baseLatency || 0) * 1000), output: two((audio.outputLatency || 0) * 1000), state: audio.state },
        answers: { fast: pings.filter(function (p) { return p.line === 'fast'; }).length, relay: pings.filter(function (p) { return p.line === 'relay'; }).length },
        slowest: { fast: slow('fast'), relay: slow('relay') }, pairs: told, camera: seen,
      };
      result.saved = await lab.save({ result: result, facts: facts, steps: steps, rows: rows });
      lab.done(result);
    } finally {
      clearInterval(pinger);
      lab.onMotion(null);
      if (stream) stream.getTracks().forEach(function (t) { t.stop(); });
      line.close();
      fb.stop();
    }

    /** The slowest tenth of one line, one way. */
    function slow(name) {
      var list = pings.filter(function (p) { return p.line === name; }).map(function (p) { return (p.total - p.held) / 2; }).sort(function (a, b) { return a - b; });
      return list.length ? two(list[Math.floor(list.length * 0.9)]) : null;
    }

    async function compare() {
      lab.area(null);
      await lab.ready({ picture: '⚖️', title: 'Two buzzes', how: 'Feel both, then tap the one that was longer' });
      begin('compare', 'Two buzzes. Which one was longer?');
      var out = [], area = lab.area('sl-feedback-two'), picked = null;
      area.innerHTML = BOX + '<button type="button">First</button><button type="button">Second</button>';
      var buttons = Array.from(area.querySelectorAll('button'));
      buttons.forEach(function (b, n) { b.addEventListener('pointerdown', function () { picked = n; }); });
      var ready = function (yes) { buttons.forEach(function (b) { b.disabled = !yes; }); };
      var pairs = shuffled(PAIRS);
      for (var n = 0; n < pairs.length; n++) {
        ready(false);
        await lab.wait(500);
        var p = pairs[n], at = now();
        navigator.vibrate([p[0], 450, p[1]]);
        await lab.wait(p[0] + 450 + p[1] + 50);
        ready(true); picked = null;
        for (var end = now() + 8000; picked == null && now() < end;) await lab.wait(30);
        keep('w', at, [p[0], p[1], picked == null ? -1 : picked]);
        if (picked != null) out.push({ first: p[0], second: p[1], right: (p[1] > p[0]) === (picked === 1) });
      }
      return out;
    }

    /** The whole way, seen from outside: the TV goes white and black, and the phone's camera watches. */
    async function look() {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return { why: 'no camera' };
      lab.area(null);
      begin('camera', 'Last: hold the phone up so that its back camera sees the TV. No picture is kept.', 'Ready');
      await lab.go();
      var asked = navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 60 } } });
      // A camera that is allowed after the test was stopped is closed again at once.
      asked.then(function (s) { if (lab.stopped) s.getTracks().forEach(function (t) { t.stop(); }); else stream = s; }).catch(function () {});
      var refused = null, waited = asked.then(function () { return 'open'; }, function (err) { refused = err.name || 'error'; return 'no'; });
      var state = '';
      waited.then(function (s) { state = s; });
      for (var end = now() + 12000; !state && now() < end;) await lab.wait(50);
      if (state !== 'open') return { why: refused || 'no answer' };

      var video = document.createElement('video'), going = true, frames = [], changes = [], captured = true;
      try {
        video.muted = true; video.playsInline = true; video.srcObject = stream;
        var area = lab.area('sl-feedback-look');
        area.innerHTML = BOX;
        area.appendChild(video);
        await Promise.race([video.play(), lab.wait(3000)]);
        shown.look = 1;
        begin('aim', 'Hold the phone so that you see the blue frame on the TV here');
        await lab.wait(2500);
        var small = document.createElement('canvas'), pen;
        small.width = GRID[0]; small.height = GRID[1];
        pen = small.getContext('2d', { willReadFrequently: true });
        var one = function (t) {
          if (!going) return;
          pen.drawImage(video, 0, 0, GRID[0], GRID[1]);
          var d = pen.getImageData(0, 0, GRID[0], GRID[1]).data, f = [t];
          for (var k = 0; k < d.length; k += 4) f.push(0.3 * d[k] + 0.59 * d[k + 1] + 0.11 * d[k + 2]);
          frames.push(f);
        };
        var next = function (t, m) { if (!m || !m.captureTime) captured = false; one((m && m.captureTime) || t); if (going) again(); };
        var again = function () { if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(next); else requestAnimationFrame(next); };
        again();
        shown.look = 2;
        begin('flash', 'Keep it there. The TV goes white and black');
        await lab.wait(300);
        for (var n = 0; n < FLASHES; n++) {        // fewer than two flashes a second, for the eyes
          var white = n % 2 ? 0 : 1, at = line.best({ mark: shown.mark, white: white });
          changes.push([at, white]); keep('f', at, [white]);
          await lab.wait(600 + Math.random() * 200);
        }
        var c = camera(frames, changes);
        (c ? c.light : []).forEach(function (f) { keep('c', f[0], [f[1]]); });
        return { late: c && two(c.late), seen: c ? c.seen : 0, of: changes.length, frames: frames.length, captured: captured, why: c ? '' : 'the TV was not in the picture' };
      } catch (err) {
        if (lab.stopped) throw err;
        return { why: err.name || 'error' };
      } finally {
        going = false;
        shown.look = 0;
        stream.getTracks().forEach(function (t) { t.stop(); });
        video.srcObject = null;
        if (!lab.stopped) { lab.area(null); show(); }
      }
    }
  }

  var test = {
    id: 'feedback', name: 'Feedback', icon: '💥', quick: true, run: run, sum: sum, verdict: verdict, tvHtml: tvHtml, tv: tv,
    parts: { score: score, way: way, camera: camera, outcome: outcome, CUES: CUES },
  };
  if (typeof SH !== 'undefined' && SH.controlTests) SH.controlTests.labTest(test);
  if (typeof module !== 'undefined' && module.exports) module.exports = test;
})();
