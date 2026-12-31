// Sensor Lab, "Hand gestures": swing, flick, throw, shake and taps on the back, each asked for with a beep, so that
// the test knows what should come: it counts what was missed, mixed up or never asked for. See /js/sense/gesture.js.
(function () {
  'use strict';

  var TYPES = ['swing', 'throw', 'flick', 'shake', 'tap', 'double'], DIRS = ['left', 'right', 'up', 'down', 'over', 'under'];
  var LEAD = 1700, EARLY = 150, REST = 300;                 // ms: to read a step; a hand may be a little early; after the last cue
  // One beep for every `cues`; `gap` ms until the next. A cue with no name asks for nothing.
  var STEPS = [
    { id: 'swing', gap: 1500, cues: ['left', 'right', 'left', 'right'], quick: 2, how: 'Make room and hold on tight. At each beep: one hard swing, like a racket, the way the arrow points' },
    { id: 'flick', gap: 1300, cues: ['left', 'right', 'up', 'down'], quick: 2, how: 'Small flicks with your wrist only, the way the arrow points, and back' },
    { id: 'throw', gap: 1600, cues: ['under', 'under'], quick: 0, how: 'Pretend to roll a ball to the TV, underarm. Do not let go of the phone!' },
    { id: 'shake', gap: 4000, cues: [''], quick: 1, asked: 10, how: 'At the beep: shake the phone 10 times. There and back is one' },
    { id: 'tap', gap: 900, cues: ['', '', '', '', ''], quick: 3, how: 'Hold the phone in one hand. At each beep: one tap on its back' },
    { id: 'double', gap: 1300, cues: ['', '', ''], quick: 0, how: 'Now two quick taps on the back at each beep' },
    { id: 'none', gap: 4500, cues: [''], quick: 0, how: 'Walk a few steps and move the phone to your other hand. Nothing should happen' },
  ];
  var ARROWS = { left: '⬅️', right: '➡️', up: '⬆️', down: '⬇️', over: '⤵️', under: '⤴️' };
  var PICTURES = { swing: '🎾', throw: '🎳', flick: '🤏', shake: '🫨', tap: '👆', double: '✌️', none: '🚶' };
  var NAMES = { swing: 'Swing', throw: 'Throw', flick: 'Flick', shake: 'Shake', tap: 'Tap', double: 'Two taps', none: 'Just walk' };
  function words(type, dir) { return NAMES[type] + (dir === 'over' || dir === 'under' ? ' ' + dir + 'arm' : dir ? ' ' + dir : ''); }

  function planOf(quick) {
    return STEPS.map(function (s) { return Object.assign({}, s, { cues: quick ? s.cues.slice(0, s.quick) : s.cues }); }).filter(function (s) { return s.cues.length; });
  }
  function seconds(plan, lead) { return plan.reduce(function (n, s) { return n + lead + s.gap * s.cues.length + REST; }, 0) / 1000; }

  /**
   * What came of what was asked. cues: [{ type, dir, from, to, asked }], found: gestures with `t` and `late` (ms until told).
   * For each cue the first right gesture counts; another kind instead is a mix-up; all others are extra.
   */
  function score(cues, found) {
    var out = { of: {}, hit: {}, ways: {}, count: 0, mixed: 0, extra: 0, late: {} }, used = [];
    cues.forEach(function (c) {
      if (c.type === 'none') return;
      out.of[c.type] = (out.of[c.type] || 0) + 1;
      var here = found.filter(function (g) { return g.t >= c.from - EARLY && g.t < c.to - EARLY && used.indexOf(g) < 0; });
      var right = here.filter(function (g) { return g.type === c.type; }), g = right[0] || here[0];
      if (!g) return;
      used.push(g);
      if (!right[0]) { out.mixed += 1; return; }
      out.hit[c.type] = (out.hit[c.type] || 0) + 1;
      if (!c.dir || g.dir === c.dir) out.ways[c.type] = (out.ways[c.type] || 0) + 1;
      if (c.asked) out.count = right.reduce(function (n, s) { return n + s.count; }, 0);   // a short stop makes two shakes of one
      else (out.late[c.type] = out.late[c.type] || []).push(g.late);
      if (c.asked) right.slice(1).forEach(function (s) { used.push(s); });
    });
    out.extra = found.length - used.length;
    return out;
  }
  function middle(list) { return list.length ? list.slice().sort(function (a, b) { return a - b; })[Math.floor(list.length / 2)] : 0; }

  /** Flat numbers with plain names: swing, swingof, swingway ... for each kind that was asked for. */
  function resultOf(s) {
    var r = {};
    Object.keys(s.of).forEach(function (k) {
      if (k === 'shake') { r.shake = s.count; r.shakeof = 10; return; }
      r[k] = s.hit[k] || 0; r[k + 'of'] = s.of[k];
      if (k === 'swing' || k === 'flick') r[k + 'way'] = s.ways[k] || 0;
    });
    r.mixed = s.mixed; r.extra = s.extra;
    r.delay = Math.round(middle(s.late.swing || [])); r.flickdelay = Math.round(middle(s.late.flick || []));   // taps wait for a second one on purpose
    return r;
  }

  function sum(r) {
    if (r.error) return r.error;
    var way = function (k) { return r[k + 'way'] < r[k] ? ' (' + r[k + 'way'] + ' the right way)' : ''; };
    var out = ['swings ' + r.swing + ' of ' + r.swingof + way('swing'), 'flicks ' + r.flick + ' of ' + r.flickof + way('flick')];
    if (r.throwof) out.push('throws ' + r.throw + ' of ' + r.throwof);
    out.push(r.shake + ' of ' + r.shakeof + ' shakes', 'taps ' + r.tap + ' of ' + r.tapof);
    if (r.doubleof) out.push('two taps ' + r.double + ' of ' + r.doubleof);
    if (r.mixed) out.push(r.mixed + ' mixed up');
    if (r.extra) out.push(r.extra + ' not asked for');
    out.push('swings told after ' + r.delay + ' ms, flicks ' + r.flickdelay);
    if (!r.gyro) out.push('no gyro');
    if (r.saved === false) out.push('not saved');
    return out.join(' · ');
  }

  // Good: every kind may be used. Of 3 tries or more one may fail, by a miss or by the wrong way: that is a person's
  // mistake, two are the phone's. Of 2 tries (the quick run) none may, because half is no better than luck. A swing must
  // be told within 200 ms, or it feels late, a flick, which waits on purpose, within 600. And hardly anything may happen
  // by itself: once in 20 s.
  // Usable: the two big ones, swing and shake, work (3 of 4 swings, the right way; the count within 3) within 600 ms, soon
  // enough for bowling but not for a racket, and with one false gesture in 9 s at most. Ask for the rest on the glass.
  function verdict(r) {
    if (r.error || !r.gyro) return 'no';
    var enough = function (k) { var of = r[k + 'of'] || 0, may = of >= 3 ? 1 : 0; return Math.min(r[k] || 0, r[k + 'way'] === undefined ? of : r[k + 'way']) >= of - may; };
    var off = Math.abs(r.shake - r.shakeof), odd = r.mixed + r.extra;
    if (!r.swingof || !enough('swing') || off > 3 || r.delay > 600 || odd > (r.quick ? 2 : 5)) return 'no';
    return ['flick', 'throw', 'tap', 'double'].every(enough) && off <= 2 && r.delay <= 200 && r.flickdelay <= 600 && odd <= (r.quick ? 1 : 2) ? 'good' : 'usable';
  }

  function beep(lab, hz) {
    try {
      var ctx = lab.audio(), o = ctx.createOscillator(), v = ctx.createGain(), t = ctx.currentTime;
      o.frequency.value = hz; v.gain.setValueAtTime(0.35, t); v.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
      o.connect(v).connect(ctx.destination); o.start(t); o.stop(t + 0.16);
    } catch { /* without sound the arrow still shows it */ }
  }
  var two = function (v) { return v == null ? null : Math.round(v * 100) / 100; };

  async function run(lab) {
    var plan = planOf(lab.quick), lead = lab.quick ? 1300 : LEAD;
    lab.say('Swing, flick, shake and tap the phone: ' + Math.round(seconds(plan, lead)) + ' seconds. Turn the sound up, make room around you and hold on tight. The movements are saved, without your name.', 'Start');
    await lab.go();
    var gestures = (await window.SH.sense.load('gesture')).gesture;

    var from = performance.now(), rows = [], steps = [], cues = [], found = [], motions = 0, gyro = false;
    var show = { cue: '', want: '', last: '', n: 0, trail: '', speed: 0, step: 0, steps: plan.length }, sentAt = 0;
    var at = function (t) { return Math.round((t - from) * 10) / 10; };
    var box = lab.area('sl-gesture-area');
    box.innerHTML = '<style>.sl-gesture-area{align-content:center;gap:10px;text-align:center}.sl-gesture-cue{font-size:5.5rem;line-height:1.1}.sl-gesture-want{font-size:1.7rem}.sl-gesture-last{font-size:1.2rem;color:#4ade80;min-height:1.5em}</style><div class="sl-gesture-cue"></div><div class="sl-gesture-want"></div><div class="sl-gesture-last"></div>';
    var part = function (name, text) { box.querySelector('.sl-gesture-' + name).textContent = text; };

    var hand = gestures({ listen: false, onGesture: function (g) {
      g.late = performance.now() - g.t;
      found.push(Object.assign({}, g, { t: at(g.t) }));
      rows.push(['g', at(g.t), TYPES.indexOf(g.type), DIRS.indexOf(g.dir), g.strength, at(g.at), g.speed || 0, g.count || 0, g.tempo || 0]);
      show.last = words(g.type, g.dir) + (g.count ? ', ' + g.count + ' times' : '');
      show.kind = g.type; show.dir = g.dir || ''; show.strength = g.strength; show.n += 1;
      show.trail = show.trail.split('|').filter(Boolean).concat(show.last).slice(-5).join('|');
      part('last', '✓ ' + show.last);
    } });
    var touched = function (e) { hand.touched(e.timeStamp); };
    window.addEventListener('pointerdown', touched, true);
    window.addEventListener('pointerup', touched, true);
    lab.onOrient(function (e) { hand.angle(e); rows.push(['o', at(e.timeStamp), two(e.alpha), two(e.beta), two(e.gamma)]); });
    lab.onMotion(function (e) {
      var a = e.acceleration || {}, g = e.accelerationIncludingGravity || {}, w = e.rotationRate || {};
      motions += 1; gyro = gyro || w.alpha != null;
      rows.push(['m', at(e.timeStamp)].concat([a.x, a.y, a.z, g.x, g.y, g.z, w.alpha, w.beta, w.gamma].map(two)));
      hand.feed(e);
      show.speed = Math.max(show.speed, Math.round(Math.hypot(w.alpha || 0, w.beta || 0, w.gamma || 0)));
      if (performance.now() - sentAt < 100) return;         // ten pictures a second
      sentAt = performance.now();
      lab.live(show, true);
      show.speed = 0;
    });

    try {
      for (var i = 0; i < plan.length; i++) {
        var s = plan[i];
        steps.push({ id: s.id, from: at(performance.now()) });
        Object.assign(show, { step: i + 1, cue: PICTURES[s.id], want: 'Get ready' });
        part('cue', PICTURES[s.id]); part('want', 'Get ready'); part('last', '');
        lab.say(s.how);
        await lab.wait(lead);
        if (!motions) { lab.done({ error: 'no motion sensor' }); return; }
        for (var c = 0; c < s.cues.length; c++) {
          var dir = s.cues[c], t = at(performance.now());
          cues.push({ type: s.id, dir: dir, from: t, to: t + s.gap, asked: s.asked });
          rows.push(['c', t, TYPES.indexOf(s.id), DIRS.indexOf(dir)]);
          show.cue = ARROWS[dir] || PICTURES[s.id];
          show.want = words(s.id, dir) + (s.asked ? ' ' + s.asked + ' times' : s.cues[1] === s.cues[0] ? ': ' + (c + 1) + ' of ' + s.cues.length : '');
          part('cue', show.cue); part('want', show.want);
          beep(lab, dir === 'right' || dir === 'up' ? 1100 : 800);
          await lab.wait(s.gap);
        }
        cues[cues.length - 1].to += REST;
        await lab.wait(REST);
      }
    } finally {
      lab.onMotion(null); lab.onOrient(null);
      hand.stop();
      window.removeEventListener('pointerdown', touched, true);
      window.removeEventListener('pointerup', touched, true);
    }
    lab.say('Saving …');
    var scored = score(cues, found), result = resultOf(scored);
    result.gyro = gyro; result.quick = lab.quick;
    result.saved = await lab.save({ result: result, steps: steps, rows: rows.slice(0, 8000), facts: { types: TYPES, dirs: DIRS, rate: two(motions / (performance.now() - from) * 1000), found: found.length } });
    lab.done(result);
  }

  // ---- The TV: what is asked, a phone that does what was felt, and the last five gestures ----
  function tvHtml() {
    return '<style>.sl-live-gesture{width:min(100%,1000px)}.sl-gesture-text{font-size:1.7rem;font-weight:700;color:#fff;text-align:center;min-height:2.6em;line-height:1.3;margin:6px 0 10px}' +
      '.sl-gesture-row{display:grid;grid-template-columns:1fr 1fr;gap:20px}.sl-gesture-card{height:36vh;border-radius:24px;background:#0b1530;border:2px solid #33498a;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;color:#fff;font-size:2rem;font-weight:800;overflow:hidden}' +
      '.sl-gesture-arrow{font-size:6.5rem;line-height:1.1}.sl-gesture-phone{width:12vh;height:21vh;border-radius:16px;border:6px solid #e2e8f0;background:var(--c)}.sl-gesture-felt{color:#4ade80;min-height:1.3em}' +
      '.sl-gesture-bar{height:16px;border-radius:8px;background:#1e2f5c;margin:16px 0;overflow:hidden}.sl-gesture-bar i{display:block;height:100%;width:100%;background:var(--c);transform:scaleX(0);transform-origin:left;transition:transform .1s linear}' +
      '.sl-gesture-trail{display:flex;flex-wrap:wrap;gap:10px;justify-content:center;min-height:2.6rem}.sl-gesture-trail span{font-size:1.3rem;font-weight:700;color:#fff;background:#1e2f5c;border-radius:12px;padding:6px 14px}</style>' +
      '<div class="sl-gesture-text"></div><div class="sl-gesture-row"><div class="sl-gesture-card"><div class="sl-gesture-arrow"></div><div class="sl-gesture-asked"></div></div>' +
      '<div class="sl-gesture-card"><div class="sl-gesture-phone"></div><div class="sl-gesture-felt"></div></div></div><div class="sl-gesture-bar"><i></i></div><div class="sl-gesture-trail"></div>';
  }
  /** Where the phone in the picture goes for a gesture, and back again. */
  function moveOf(kind, dir) {
    var x = dir === 'left' ? -1 : dir === 'right' ? 1 : 0, y = dir === 'up' || dir === 'under' ? -1 : dir === 'down' || dir === 'over' ? 1 : 0;
    if (kind === 'shake') return ['translateX(-30px)', 'translateX(30px)', 'translateX(-30px)', 'translateX(30px)'];
    if (kind === 'tap') return ['scale(0.82)'];
    if (kind === 'double') return ['scale(0.82)', 'scale(1)', 'scale(0.82)'];
    var far = kind === 'flick' ? 40 : 130;
    return ['translate(' + x * far + 'px,' + y * far * 0.4 + 'px) rotate(' + (x * far / 3 || y * 12) + 'deg)'];
  }
  /** Not every message has every field: what is missing stays as it was. */
  function tv(box, t) {
    var set = function (name, v) { if (v !== undefined) box.querySelector('.sl-gesture-' + name).textContent = v; };
    set('text', t.text); set('arrow', t.cue); set('asked', t.want); set('felt', t.last);
    if (t.speed !== undefined) box.querySelector('.sl-gesture-bar i').style.transform = 'scaleX(' + Math.min(1, t.speed / 1800) + ')';
    if (t.n === undefined || String(t.n) === box.dataset.n) return;
    box.dataset.n = t.n;
    var trail = box.querySelector('.sl-gesture-trail');
    trail.textContent = '';
    (t.trail || '').split('|').filter(Boolean).forEach(function (w) { var chip = document.createElement('span'); chip.textContent = w; trail.appendChild(chip); });
    if (t.n) box.querySelector('.sl-gesture-phone').animate([{ transform: 'none' }].concat(moveOf(t.kind, t.dir).map(function (m) { return { transform: m }; }), { transform: 'none' }), { duration: 500, easing: 'ease-out' });
  }

  var test = { id: 'gesture', name: 'Hand gestures', icon: '👋', quick: true, run: run, sum: sum, verdict: verdict, tvHtml: tvHtml, tv: tv, parts: { planOf: planOf, seconds: seconds, score: score, resultOf: resultOf, moveOf: moveOf, words: words, LEAD: LEAD } };
  if (typeof SH !== 'undefined' && SH.controlTests) SH.controlTests.labTest(test);
  if (typeof module !== 'undefined' && module.exports) module.exports = test;
})();
