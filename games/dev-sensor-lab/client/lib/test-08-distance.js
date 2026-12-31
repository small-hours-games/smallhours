// Sensor Lab, "Distance by sound": the TV chirps, the phone listens, the person walks. Can a phone know how far from the TV
// it is, and on which side? The maths is in public/js/sense/distance.js, whose header says what is possible at all.
// The proof needs no measuring tape: walk away, come back to the same spot, and see whether the phone says the same spot.
(function () {
  'use strict';

  var SPOT = 1;                                          // metres from the TV where the person starts: one long step
  var PART = 2000;                                       // ms at the end of a step in which people stand still
  var STALE = 4000;                                      // ms without news from the phone after which the TV goes quiet
  // What to do, and for how many seconds: in the full test, and in the quick one.
  var STEPS = [
    { id: 'hold', s: 6, quick: 4, text: 'I hear it! Stand still. Remember where your feet are.' },
    { id: 'back', s: 6, quick: 5, text: 'Take two long steps straight back. Then stand still.' },
    { id: 'home', s: 6, quick: 5, text: 'Walk back to exactly where you started. Stand still.' },
    { id: 'left', s: 5, text: 'One long step to your left. Stand still.' },
    { id: 'right', s: 6, text: 'Two long steps to your right. Stand still.' },
    { id: 'turned', s: 5, text: 'Go back to the middle and turn your back to the TV.' },
    { id: 'again', s: 6, text: 'Turn round. Stand exactly where you started.' },
  ];

  var r1 = function (n) { return Math.round(n * 10) / 10; };
  function middle(list) { return list.length ? list.slice().sort(function (a, b) { return a - b; })[Math.floor(list.length / 2)] : null; }

  /**
   * What one kind of chirp was good for. looks: [{ ms, heard, metres, x, db, clear, age, jumps }], steps: [[id, ms], ...], end in ms.
   * home is the honest number: how many cm off the phone is when the person stands on the first spot again. again is the
   * same at the very end: a small hiccup in the sound counts as a step and not in jumps, and shows only here. -1: not heard.
   */
  function score(looks, steps, end) {
    var part = {}, out = { heard: 0 }, all = [];
    steps.forEach(function (s, i) {
      var until = steps[i + 1] ? steps[i + 1][1] : end, mine = looks.filter(function (h) { return h.ms >= s[1] && h.ms < until; });
      var last = mine.filter(function (h) { return h.heard && h.ms >= until - PART; });
      var mid = function (key) { return middle(last.map(function (h) { return h[key]; }).filter(function (v) { return v != null; })); };
      part[s[0]] = { share: mine.length ? mine.filter(function (h) { return h.heard; }).length / mine.length : 0, metres: mid('metres'), x: mid('x'), db: mid('db'), clear: mid('clear') };
      if (s[0] !== 'quiet' && s[0] !== 'find' && s[0] !== 'turned') all = all.concat(mine);
    });
    var good = all.filter(function (h) { return h.heard; }), p = function (id, key) { return part[id] ? part[id][key] : null; };
    if (all.length) out.heard = Math.round(100 * good.length / all.length);
    if (good.length) { out.age = Math.round(middle(good.map(function (h) { return h.age; }))); out.jumps = good[good.length - 1].jumps - good[0].jumps; }
    if (p('home', 'metres') != null) out.home = Math.round(100 * Math.abs(p('home', 'metres') - SPOT));
    if (part.again) out.again = p('again', 'metres') == null ? -1 : Math.round(100 * Math.abs(p('again', 'metres') - SPOT));
    if (p('back', 'metres') != null) out.back = r1(p('back', 'metres') - SPOT);
    if (p('back', 'db') != null && p('hold', 'db') != null) { out.fade = r1(p('hold', 'db') - p('back', 'db')); out.muddy = r1(p('hold', 'clear') - p('back', 'clear')); }
    if (part.left && part.right) out.sides = p('left', 'x') != null && p('right', 'x') != null && p('left', 'x') < -0.25 && p('right', 'x') > 0.25;
    if (part.turned) out.turned = Math.round(100 * part.turned.share);
    return out;
  }

  async function run(lab) {
    var ear = null, rows = [], steps = [], looks = { high: [], low: [] }, from = 0, n = 0, echoAt = { high: 0, low: 0 }, others = false, lately = [];
    var live = { play: false }, words = '';
    var ms = function () { return Math.round(performance.now() - from); };
    var push = function (now) { n += 1; lab.live(Object.assign({ text: words, n: n }, live), now); };
    var say = function (text) { words = text; lab.say(text); push(true); };
    var step = function (id) { steps.push([id, ms()]); };
    var share = function (band, id) { var s = steps.filter(function (q) { return q[0] === id; })[0], l = looks[band].filter(function (h) { return s && h.ms >= s[1]; }); return l.filter(function (h) { return h.heard; }).length; };

    function onHear(h) {
      var t = ms(), r = function (v, by) { return v == null ? null : Math.round(v * by) / by; }, letter = h.band === 'high' ? 'h' : 'l';
      looks[h.band].push({ ms: t, heard: h.heard, metres: h.metres, x: h.x, db: h.db, clear: h.clear, age: h.age, jumps: h.jumps });
      rows.push([letter, t, h.heard ? 1 : 0, r(h.over, 10), r(h.late, 100), r(h.side, 100), r(h.db, 10), r(h.clear, 10), r(h.metres, 100), r(h.x, 100), r(h.y, 100), h.jumps, r(h.age, 1)]);
      if (t - echoAt[h.band] >= 1000) {                  // the echoes of the room as 60 loudnesses, in six rows
        echoAt[h.band] = t;
        var echo = h.echo();
        for (var i = 0; i < 6; i++) rows.push([h.band === 'high' ? 'e' : 'f', t, i].concat(echo.slice(i * 10, i * 10 + 10)));
      }
      live[h.band] = Math.round(h.over);
      if (h.band !== live.band) return;
      live.heard = h.heard;
      if (h.heard && h.metres != null) {
        lately = lately.slice(-2).concat(h.x);           // the picture gets the middle of three: x leaps when a walk starts
        Object.assign(live, { metres: r1(h.metres), x: r(middle(lately), 100), y: r(h.y, 100) });
        lab.big(live.metres.toFixed(1) + ' m');
      }
      push();
    }
    /** Waits until one of the chirps was heard three times. */
    async function found(seconds) {
      for (var until = ms() + seconds * 1000; ms() < until;) {
        await lab.wait(100);
        if (share('high', 'find') >= 3) return 'high';
        if (share('low', 'find') >= 6) return 'low';     // twice as many, so that the high ones get their chance first
      }
      return null;
    }
    async function finish(result, facts) {
      live = { play: false };
      say('Saving …');
      result.saved = await lab.save({ result: result, steps: steps.map(function (s) { return { id: s[0], from: s[1] }; }), rows: rows, facts: facts });
      lab.done(result);
    }

    try {
      await SH.sense.load('distance');                   // before the tap: an iPhone starts sound only inside one
      lab.say('Can sound tell how far you are from the TV? The TV will chirp like a cricket. Turn its sound up to normal, and stand one long step in front of the middle of it. No sound is saved.', 'Start');
      await lab.go();
      from = performance.now();
      lab.onState(function (msg) { others = others || Object.keys(msg.tests || {}).some(function (id) { return id !== msg.playerId && msg.tests[id].id === 'distance' && msg.tests[id].play; }); });
      ear = SH.sense.distance({ audible: true, onHear: onHear });
      say('Opening the microphone …');
      // No button is shown, so go() only ends when the test is stopped: then the microphone closes at once, in finally.
      var mic = await Promise.race([ear.start(), lab.go()]);
      if (lab.stopped) return;
      if (!mic.ok) { await finish({ mic: false, why: mic.error }, {}); return; }

      live.band = 'high';
      step('quiet');
      say('Quiet, please: listening to the room …');
      await lab.wait(lab.quick ? 1000 : 1500);
      var falsely = others ? null : looks.high.concat(looks.low).filter(function (h) { return h.heard; }).length;

      step('find');
      live.play = true;
      say('Listening for the TV …');
      var asked = ms(), band = await found(lab.quick ? 4 : 5);
      if (!band && !lab.quick) { say('I can’t hear the TV. Turn its sound up!'); band = await found(5); }
      if (!band) { await finish({ mic: true, how: mic.how, heard: 0, falsely: falsely }, {}); return; }
      live.band = band;
      var foundAfter = ms() - asked, fit = null;

      for (var i = 0; i < STEPS.length; i++) {
        var s = STEPS[i], seconds = lab.quick ? s.quick : s.s;
        if (!seconds) continue;
        step(s.id);
        if (s.id === 'hold') ear.hold(SPOT);
        say(s.text);
        await lab.wait(seconds * 1000);
        if (s.id === 'hold') fit = ear.go();
      }
      var end = ms(), scores = { high: score(looks.high, steps, end), low: score(looks.low, steps, end) };
      // The high ones when they do: nobody wants to hear a game chirp.
      band = scores.high.heard >= 60 || scores.high.heard >= scores.low.heard ? 'high' : 'low';
      var best = fit && fit[band] || {};
      await finish(Object.assign({ mic: true, how: mic.how, band: band, high: scores.high.heard, low: scores.low.heard, falsely: falsely, found: foundAfter, drift: r1(best.drift || 0), still: r1(best.still || 0) }, scores[band]), { rate: mic.rate, high: scores.high, low: scores.low, fit: fit });
    } finally {
      lab.onState(null);
      if (ear) ear.stop();
      if (!lab.stopped) lab.big(null);
    }
  }

  var WHY = { silent: 'the microphone gives only silence: look at “Microphone access” in the phone’s quick settings', NotAllowedError: 'the microphone was not allowed', NotFoundError: 'no microphone', none: 'this browser has no microphone for pages' };
  function sum(r) {
    if (!r.mic) return (WHY[r.why] || 'the microphone did not open') + (r.saved === false ? ' · recording not saved' : '');
    if (!r.heard) return 'the microphone works, but the TV’s chirps were not heard: turn the TV’s sound up and try again';
    if (r.heard >= 60 && stood(r)) return (r.back < 0.6 ? 'no two steps back were noticed' : 'no walk back to the spot was noticed') + ': try again · chirps heard ' + r.heard + '% of the time' + (r.saved === false ? ' · recording not saved' : '');
    var parts = [(r.band === 'high' ? 'high' : 'only the audible') + ' chirps heard ' + r.heard + '% of the time'];
    parts.push(r.home == null ? 'no distance' : 'back on the spot off by ' + r.home + ' cm');
    if (r.back != null) parts.push('two steps back were ' + r.back + ' m');
    if (r.sides != null) parts.push(r.sides ? 'left and right correct' : 'left and right not found');
    if (r.turned != null) parts.push('with your back to the TV ' + r.turned + '%');
    if (r.again != null) parts.push(r.again < 0 ? 'the spot not found at the end' : 'at the end off by ' + r.again + ' cm' + (r.again > 40 ? ' (a hiccup in the sound, or not the same spot)' : ''));
    if (r.jumps) parts.push('the sound hiccuped ' + r.jumps + (r.jumps === 1 ? ' time' : ' times'));
    if (r.falsely) parts.push(r.falsely + (r.falsely === 1 ? ' false chirp' : ' false chirps') + ' in the quiet room');
    if (r.saved === false) parts.push('recording not saved');
    return parts.join(' · ');
  }
  /** They did not walk away, or stayed there. A phone that misses a whole walk looks the same, so nothing is known: do it again. */
  function stood(r) { return Math.abs(r.back) < 0.6 || r.home > 40 && Math.abs(r.home / 100 - r.back) < 0.3; }
  /**
   * A game would divide the floor into places of one step, about 70 cm. Good: off by 15 cm at most (people themselves come
   * back to a spot within about 10), so the place is nearly always right, with left and right too. Usable: off by 40 cm, half
   * a step, which still tells near from far. Two long steps are 1.4 to 2 m; far outside that the phone followed an echo.
   * One counted hiccup (over 1 m) is too many for good. A smaller one, such as a lost block of 128 samples (0.9 m), looks like
   * a step and moves the place for good; the last return to the first spot finds it, whatever moment it came before that. There
   * 40 cm is enough also for good: people come back less exactly after all that walking, and it is still far under one block.
   * The quick test ends on its only return, so it cannot find that one and is never good. Chirps that everybody hears are not either.
   * null: nothing is known about this phone, because the person said no to the microphone, did not walk, or the TV was silent
   * (any microphone that works hears the audible chirps of a TV with its sound on).
   */
  function verdict(r) {
    if (r.why === 'NotAllowedError' || (r.mic && !r.heard)) return null;
    if (r.error || !r.mic || r.heard < 60 || r.home == null || r.back == null) return 'no';
    if (stood(r)) return null;
    if (r.home > 40 || r.again > 40 || r.back < 0.6 || r.back > 3.2) return 'no';
    return r.band === 'high' && r.heard >= 90 && r.home <= 15 && r.again >= 0 && r.back >= 0.9 && r.back <= 2.6 && r.sides !== false && !r.jumps && !r.falsely ? 'good' : 'usable';
  }

  // ---- The TV: plays the chirps while a phone asks for them, and draws the room from above ----
  var asks = new Map(), sound = null, starting = false, clock = null;      // box -> { n, at }: one sound, for all phones that listen

  function script(src) { return new Promise(function (ok, no) { var s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = no; document.head.appendChild(s); }); }
  function wanted() {
    var yes = false;
    asks.forEach(function (a, box) { if (!box.isConnected) asks.delete(box); else if (a.play && Date.now() - a.at < STALE) yes = true; });
    return yes;
  }
  async function start() {
    starting = true;
    var ctx = null;
    try {
      if (!SH.sense) await script('/js/sense.js');       // the TV page does not have the loader
      await SH.sense.load('distance');
      if (wanted()) {
        ctx = new (window.AudioContext || window.webkitAudioContext)();
        ctx.resume().catch(function () {});
        sound = { ctx: ctx, chirps: SH.sense.distance.play(ctx, { audible: true }) };
      }
    } catch (err) { console.error('No chirps:', err); if (ctx) ctx.close().catch(function () {}); }
    starting = false;
  }
  /** Looks after the sound, also when no message comes any more. */
  function tend() {
    var on = wanted();
    if (on && !sound && !starting) start();
    if (!on && sound) { sound.chirps.stop(); sound.ctx.close().catch(function () {}); sound = null; }
    if ((on || sound || starting) && !clock) clock = setInterval(tend, 500);
    if (!on && !sound && !starting) { clearInterval(clock); clock = null; }
  }

  var STYLE = '<style>'
    + '.sl-live-distance{flex:1 1 0;min-width:0;max-width:1100px}'
    + '.sl-distance-tv{display:flex;flex-direction:column;gap:14px;color:#fff;container-type:inline-size}'
    + '.sl-distance-say{font-size:clamp(1.2rem,4cqw,2.3rem);line-height:1.2;font-weight:800;text-align:center;min-height:2.4em;display:grid;place-content:center}'
    + '.sl-distance-row{display:flex;flex-wrap:wrap;gap:20px 28px;justify-content:center;align-items:center}'
    + '.sl-distance-row svg{flex:1 1 300px;max-width:640px;min-width:0;border-radius:18px;background:#0b1530}'
    + '.sl-distance-side{flex:0 1 300px;display:grid;gap:10px;font-size:1.3rem;font-weight:700}'
    + '.sl-distance-num{font-size:4.6rem;line-height:1;font-weight:800;color:var(--c);white-space:nowrap}'
    + '.sl-distance-near{color:#4ade80;min-height:1.3em}'
    + '.sl-distance-bar{position:relative;height:26px;border-radius:13px;background:#13234a;overflow:hidden}'
    + '.sl-distance-bar i{position:absolute;inset:0;background:#64748b;transform-origin:0 50%;transform:scaleX(0);transition:transform .2s linear}'
    + '.sl-distance-bar.sl-distance-ok i{background:#4ade80}'
    + '.sl-distance-bar b{position:absolute;top:0;bottom:0;left:35%;width:3px;background:#fff}'
    + '@container (max-width:640px){.sl-distance-row{gap:10px}.sl-distance-row svg{flex:1 1 100%;max-width:340px}.sl-distance-side{gap:5px;font-size:1rem}.sl-distance-num{font-size:3rem}.sl-distance-bar{height:16px}}'
    + '</style>';
  var ME = 100;                                          // picture points a metre
  function tvHtml() {
    var rings = [1, 2, 3].map(function (m) { return '<circle cx="320" cy="34" r="' + m * ME + '" fill="none" stroke="#33498a" stroke-width="2"/><text x="' + (326 + 0.8 * m * ME) + '" y="' + (34 + 0.6 * m * ME) + '" fill="#b6c4e6" font-size="22">' + m + ' m</text>'; }).join('');
    var bar = function (band, name) { return '<div>' + name + '</div><div class="sl-distance-bar" data-band="' + band + '"><i></i><b></b></div>'; };
    return STYLE + '<div class="sl-distance-tv"><div class="sl-distance-say"></div><div class="sl-distance-row">'
      + '<svg viewBox="0 0 640 370">' + rings + '<rect x="262" y="14" width="116" height="20" rx="5" fill="#fff"/><text x="320" y="30" text-anchor="middle" font-size="17" font-weight="800" fill="#0b1530">TV</text>'
      + '<g class="sl-distance-dot" visibility="hidden"><circle r="22" fill="var(--c)" stroke="#fff" stroke-width="5"/></g></svg>'
      + '<div class="sl-distance-side"><div class="sl-distance-num">–</div><div class="sl-distance-near"></div>' + bar('high', 'High chirps') + bar('low', 'Chirps you hear') + '</div></div></div>';
  }
  function tv(box, live) {
    var q = function (c) { return box.querySelector('.sl-distance-' + c); };
    q('say').textContent = live.text || '';
    if (live.n == null) return;                          // only words
    var was = asks.get(box);
    if (!was || was.n !== live.n) asks.set(box, { n: live.n, at: Date.now(), play: !!live.play });
    tend();
    if (live.play && sound && sound.ctx.state !== 'running') q('say').textContent = 'This page may not play sound yet: click on it once';
    box.querySelectorAll('.sl-distance-bar').forEach(function (bar) {
      var over = live[bar.dataset.band] || 0;            // 14 dB is where a chirp counts: the white line, at 35% of 40 dB
      bar.firstChild.style.transform = 'scaleX(' + Math.max(0, Math.min(1, over / 40)) + ')';
      bar.classList.toggle('sl-distance-ok', over >= 14);
    });
    var known = live.metres != null, dot = q('dot'), near = q('near');
    if (known) { box.dataset.metres = live.metres; q('num').textContent = Number(live.metres).toFixed(1) + ' m'; } else delete box.dataset.metres;
    dot.setAttribute('visibility', known ? 'visible' : 'hidden');
    if (known) dot.setAttribute('transform', 'translate(' + Math.max(24, Math.min(616, 320 + live.x * ME)) + ' ' + Math.max(34, Math.min(344, 34 + live.y * ME)) + ')');
    dot.setAttribute('opacity', live.heard ? 1 : 0.4);
    var all = Array.prototype.slice.call(document.querySelectorAll('.sl-live-distance[data-metres]')).map(function (b) { return Number(b.dataset.metres); });
    var nearest = known && all.length > 1 && all.filter(function (m) { return m <= live.metres; }).length === 1;
    near.textContent = nearest ? 'Nearest to the TV' : '';
  }

  var test = { id: 'distance', name: 'Distance by sound', icon: '🦗', run: run, sum: sum, verdict: verdict, tvHtml: tvHtml, tv: tv, parts: { score: score, STEPS: STEPS, playing: function () { return sound; } } };
  if (typeof SH !== 'undefined' && SH.controlTests) SH.controlTests.labTest(test);
  if (typeof module !== 'undefined' && module.exports) module.exports = test;
})();
