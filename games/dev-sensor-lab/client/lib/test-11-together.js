// Sensor Lab, "Phones together": two phones at once. They find each other, agree on a common clock and then do the
// same steps at the same moments: hold still, shake and tap in one beat, bump, pour a ball over, and swipe across.
// Because both know what is asked and when, a missed bump and one nobody made are counted. See /js/sense/together.js.
(function () {
  'use strict';

  // s: seconds, quick: seconds in the short version (0: left out). lead: ms to read, then `times` cues, `gap` ms apart.
  var STEPS = [
    { id: 'still', s: 4.5, quick: 2.5, lead: 1500, icon: '🧊', name: 'Still', how: 'Hold your phone quite still, both of you' },
    { id: 'shake', s: 6, quick: 0, lead: 1500, gap: 600, icon: '🫨', name: 'Shake', how: 'Do not touch each other. Shake back and forth, once for every flash' },
    { id: 'bump', s: 10.5, quick: 6, lead: 2500, gap: 2000, icon: '💥', name: 'Bump', how: 'Hold on tight. At each BUMP, knock your phones together gently, edge to edge' },
    { id: 'beat', s: 6, quick: 4, lead: 1500, gap: 600, icon: '🥁', name: 'Tap', how: 'Tap the box in time with the flashes, both of you' },
    { id: 'pour', s: 9, quick: 4, lead: 0, asked: 2, icon: '⚽', name: 'Pour', how: '' },
    { id: 'swipe', s: 9, quick: 0, lead: 4000, turn: 2500, icon: '👉', name: 'Swipe', how: 'Lay the phones side by side on the table, long sides together' },
  ];
  var CHIPS = [['⏱️', 'Clock']].concat(STEPS.map(function (s) { return [s.icon, s.name]; }));
  var COUNT_IN = 1500, SETTLE = 900, ALONE = 10000, OPEN = 25000, LOST = 4000;   // ms
  var EARLY = 500, LATE = 1200;                                                   // a bump this much before or after its cue is meant
  var TITLE = 'Phones together';

  /** The steps with their begin and end in ms, and the moments something is asked. */
  function planOf(quick) {
    var t = 0;                                               // poured there and back; only there in the short version
    return STEPS.filter(function (s) { return !quick || s.quick; }).map(function (s) {
      var long = (quick ? s.quick : s.s) * 1000, from = t, cues = [];
      t += long;
      for (var c = from + (s.lead || 0); s.gap && c <= t - Math.min(s.gap, 1000); c += s.gap) cues.push(c);
      for (var k = from + (s.lead || 0); s.turn && k < t; k += s.turn) cues.push(k);
      return Object.assign({}, s, { from: from, to: t, cues: cues, asked: s.asked && quick ? 1 : s.asked });
    });
  }
  function stepAt(plan, t) { return plan.filter(function (s) { return t >= s.from && t < s.to; })[0] || null; }
  /** [0, 2, 5] -> '0-2': phones go in twos, and one may be left over. */
  function pairUp(list) {
    var out = [];
    for (var i = 0; i + 1 < list.length; i += 2) out.push(list[i] + '-' + list[i + 1]);
    return out.join(',');
  }
  /** Who is with number i? { mate, first }, or null. */
  function mateOf(pairs, i) {
    var mine = String(pairs || '').split(',').map(function (p) { return p.split('-').map(Number); }).filter(function (p) { return p.length === 2 && p.indexOf(i) >= 0; })[0];
    return mine ? { mate: mine[0] === i ? mine[1] : mine[0], first: mine[0] === i } : null;
  }
  /** times and cues in ms since the beginning. Hits, and bumps while the phones should not touch. */
  function score(plan, times) {
    var step = plan.filter(function (s) { return s.id === 'bump'; })[0], left = times.slice(), hits = 0;
    step.cues.forEach(function (c) {
      var i = left.findIndex(function (t) { return t >= c - EARLY && t < c + LATE; });
      if (i >= 0) { left.splice(i, 1); hits += 1; }
    });
    // Twice at one cue is no mistake of the phones, and phones that lie side by side do touch.
    var wrong = left.filter(function (t) { var s = stepAt(plan, t); return s && s !== step && s.id !== 'swipe' && t > 0 && !(t >= step.to && t < step.to + 300); });
    return { hits: hits, of: step.cues.length, wrong: wrong.length };
  }
  function middle(list) { return list.length ? list.slice().sort(function (a, b) { return a - b; })[Math.floor(list.length / 2)] : null; }
  var r1 = function (v) { return v == null ? null : Math.round(v * 10) / 10; }, two = function (v) { return v == null ? null : Math.round(v * 100) / 100; };

  /** At how many cues was this phone moved? rows: [ms, x, y, z] of the acceleration. A calm hand stays under 1.1 m/s2. */
  function moved(plan, rows) {
    return plan.filter(function (s) { return s.id === 'bump'; })[0].cues.filter(function (c) {
      var near = rows.filter(function (r) { return r[0] >= c - EARLY && r[0] < c + LATE; });
      var mid = [1, 2, 3].map(function (k) { return near.reduce(function (n, r) { return n + r[k]; }, 0) / near.length; });
      return near.some(function (r) { return Math.hypot(r[1] - mid[0], r[2] - mid[1], r[3] - mid[2]) > 1.5; });
    }).length;
  }

  /** Bumps, and when some are missing, which of the two phones did not feel them. */
  function bumpLine(r) {
    var line = 'bumps ' + r.bumps + ' of ' + r.bumpsof;
    if (r.other) return line + ' (the other phone has no motion sensor, this one felt ' + r.felt + ')';
    if (r.bumps < r.bumpsof && !r.felt && !r.theirs) line += ' (neither phone felt a knock: try a little harder)';
    else if (r.bumps < r.bumpsof) line += ' (this phone felt ' + r.felt + ', the other ' + r.theirs + ')' + (r.felt < r.theirs && r.moved < r.bumpsof / 2 ? ', this phone was hardly moved' : '');
    return line + (r.wrongbumps ? ', ' + r.wrongbumps + ' not asked for' : '');
  }
  function sum(r) {
    if (r.error) return r.error;
    if (r.alone) return 'Needs a second phone: start this test on two phones at once';
    var out = r.motion ? [] : [r.why === 'notallowed' ? 'this phone did not allow motion, so no bumps or shaking' : 'this phone gives no motion, so no bumps or shaking'];
    out.push('clocks agree within ' + r.clock + ' ms' + (r.clock <= 60 ? '' : r.why === 'clock' ? ': this phone’s connection is uneven' : ': the other phone’s connection is uneven'));
    if (r.motion) out.push(bumpLine(r));
    if (r.apart != null) out.push('felt ' + r.apart + ' ms apart, told after ' + r.told + ' ms');
    out.push(r.beat == null ? 'too few taps to compare' : 'tapping alike ' + r.beat + '%');
    if (r.shake != null) out.push('shaking alike ' + r.shake + '%');
    out.push(r.why === 'noangles' ? 'this phone gives no angles, so no pouring' : 'poured ' + r.pours + ' of ' + r.poursof);
    if (r.swipesof) out.push('swiped over ' + r.swipes + ' of ' + r.swipesof);
    if (r.motion && !r.other) out.push(r.still ? 'still together' : r.calm ? 'this phone was still, the other was not' : 'this phone was not held still');
    if (r.back) out.push('the phone took a swipe as Back');
    if (r.saved === false) out.push('not saved');
    return out.join(' · ');
  }

  // The bump is what only two phones can do, so it decides. Good: at most a quarter of them missed (of two: none), none by
  // itself (a game gives something away at a bump), clocks within 20 ms, far less than the 70 ms two knocks may be apart, no
  // swipe taken as Back, and at most one of the other things not shown. Usable: half of the bumps, or without them at least
  // two of the others: a game then builds on those and has buttons for the rest. Over 60 ms of clock error nothing that asks
  // "at once?" can be trusted, and two bumps nobody was asked for are too many for any game.
  // null: not known. Nobody else was there, the fault is the other phone's, or the two people did not do it. This phone gets
  // a 'no' for its own faults only: no motion, an uneven connection, or knocks missed that the other phone felt while this
  // one was moved as well.
  function verdict(r) {
    if (r.error || r.alone) return null;
    if (!r.motion) return r.why === 'notallowed' ? null : 'no';
    if (!(r.clock <= 60)) return r.why === 'clock' ? 'no' : null;
    if (r.wrongbumps > 1) return 'no';
    var half = r.bumpsof / 2, most = r.swipesof ? 4 : 3;
    var others = [r.beat >= 50, r.pours >= r.poursof, !!r.still].concat(r.swipesof ? [r.swipes >= r.swipesof] : []).filter(Boolean).length;
    if (r.bumps >= r.bumpsof - Math.floor(r.bumpsof / 4) && !r.wrongbumps && r.clock <= 20 && others >= most - 1 && !r.back && !r.why) return 'good';
    if (r.bumps >= half || others >= 2) return 'usable';
    if (r.theirs < half) return null;
    return r.felt >= half || r.moved >= half ? 'no' : null;               // both felt them, but never at one time: the stamps do not agree
  }

  /** No readings: because the person said no to them, or never answered? Without a touch, a browser that still has to ask says no. */
  async function refused(lab) {
    if (typeof DeviceMotionEvent === 'undefined' || typeof DeviceMotionEvent.requestPermission !== 'function') return false;
    return await Promise.race([DeviceMotionEvent.requestPermission().catch(function () { return 'denied'; }), lab.wait(1000)]) !== 'granted';
  }

  async function run(lab) {
    var plan = planOf(lab.quick), end = plan[plan.length - 1].to, me = state.playerId;
    lab.say('For two people with a phone each. Open this test on both phones, then press Start on both. It takes ' + Math.round(end / 1000) + ' seconds. The movements are saved, without your name.', 'Start');
    await lab.go();
    var kit = (await window.SH.sense.load('together')).together;

    var from = performance.now(), rows = [], events = [], steps = [], notes = {}, players = [me], heardAt = 0;
    var bumped = [], told = [], apart = [], pours = 0, swipes = 0, still = 0, calm = 0, alike = {}, motions = 0, angles = 0, pushes = [], side = '', facing = false, otherMoves = true;
    var pair = null, mate = null, begin = 0, step = null, frame = 0, popped = 0, pushed = 0;
    var view = { stage: 'seek', step: -1, cue: '🔎', text: 'Looking for the other phone …', ball: false, hits: 0, crossed: 0, chips: '', moves: false };
    var at = function (t) { return Math.round((t - from) * 10) / 10; };
    // u cue, p bump, w pour, x swipe, f finger
    var log = function (kind, t, more) { events.push([kind, at(t)].concat(more || [])); };
    var here = function (common) { return common - us.clock.offset; };            // common time back to this phone's own

    var box = lab.area('sl-together-area');
    box.innerHTML = '<style>.sl-together-area{align-content:center;gap:8px;text-align:center;padding:10px}.sl-together-area.is-wide{width:100vw;margin-left:calc(50% - 50vw);border-radius:0;border-width:2px 0}.sl-together-area.is-on{background:#facc15;color:#0f172a}.sl-together-cue{font-size:5.5rem;line-height:1.1}.sl-together-want{font-size:1.7rem;line-height:1.25}.sl-together-last{font-size:1.15rem;color:#4ade80;min-height:1.5em}.is-on .sl-together-last{color:#14532d}</style><div class="sl-together-cue"></div><div class="sl-together-want"></div><div class="sl-together-last"></div>';
    var part = function (name, text) { var el = box.querySelector('.sl-together-' + name); if (el.textContent !== text) el.textContent = text; };
    var news = function (text) { part('last', text); };
    var say = function (text) { if (text !== view.text) { view.text = text; lab.say(text); } };

    var us = kit({
      me: me, listen: false, shakes: true,
      // sensorUpdate comes back stamped with the server's own time
      ask: function (n) { send({ type: 'GAME_ACTION', action: { type: 'sensorUpdate', seq: n, clientTs: Date.now(), permission: 'granted' } }); },
      post: function (note) { lab.live(Object.assign(note, view), true); },
      onBump: function (b) {
        var now = us.now();
        bumped.push(b.t - begin); apart.push(b.apart); told.push(now - b.t);
        log('p', here(b.t), [two(b.apart), b.strength]);
        view.hits += 1;
        news('💥 Bump! ' + Math.round(b.apart) + ' ms apart');
      },
      onPour: function (p) {
        log('w', here(p.t), [p.from === me ? 1 : 0, p.to ? 1 : 0, Math.round(p.ms)]);
        if (!step || step.id !== 'pour') return;
        if (p.from !== holder || pours >= step.asked) return;                   // no ball in that phone
        if (!p.to) { news('💦 Spilled: the other phone was not flat'); return; }
        pours += 1; holder = p.to;
        view.ball = holder === me;
        news(view.ball ? '⚽ Caught!' : '⚽ It went over');
      },
      onSwipe: function (s) {
        log('x', here(s.t), [s.from === me ? 1 : 0, Math.round(s.ms), two(s.shift)]);
        if (!step || step.id !== 'swipe') return;
        var turn = turnOf(s.t - begin);
        if (s.from !== giver(turn) || crossed[turn]) return;
        crossed[turn] = true; swipes += 1; view.crossed += 1;
        facing = s.facing;
        side = s.from === me || s.facing ? s.edge : { left: 'right', right: 'left', up: 'down', down: 'up' }[s.edge];
        news('👉 It went over. The other phone is ' + ({ left: 'on your left', right: 'on your right', up: 'above yours', down: 'below yours' })[side]);
      },
    });
    var crossed = {}, holder = null;
    function turnOf(t) { return step.cues.filter(function (c) { return t >= c - 300; }).length - 1; }
    function giver(turn) { return (turn % 2 === 0) === pair.first ? me : mate; }

    lab.onState(function (msg) {
      players = msg.players || players;
      var mine = msg.sensors && msg.sensors[me];
      if (mine) us.answer(mine.seq, mine.serverTs);
      notes = {};
      Object.keys(msg.tests || {}).forEach(function (id) { if (id !== me && msg.tests[id].id === 'together') notes[id] = msg.tests[id]; });
      if (mate && notes[mate] && notes[mate].now && notes[mate].now !== heardAt) { heardAt = notes[mate].now; us.hear(mate, notes[mate]); }
    });
    lab.onOrient(function (e) { if (e.beta != null) angles += 1; us.angle(e); rows.push(['o', at(e.timeStamp), two(e.alpha), two(e.beta), two(e.gamma)]); });
    lab.onMotion(function (e) {
      var a = e.acceleration || {}, g = e.accelerationIncludingGravity || {}, w = e.rotationRate || {};
      if (a.x != null || g.x != null) { motions += 1; view.moves = motions > 5; var p = a.x != null ? a : g; pushes.push([e.timeStamp, p.x, p.y || 0, p.z || 0]); }
      rows.push(['m', at(e.timeStamp)].concat([a.x, a.y, a.z, g.x, g.y, g.z, w.alpha, w.beta, w.gamma].map(two)));
      us.feed(e);
    });
    var touch = function (e) {
      if (!step) return;
      if (step.id === 'beat') { if (e.type === 'pointerdown') us.beat(e.timeStamp); else return; }
      else us.touch(e);
      log('f', e.timeStamp, [['pointerdown', 'pointermove', 'pointerup', 'pointercancel'].indexOf(e.type), Math.round(e.clientX), Math.round(e.clientY)]);
    };
    ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'].forEach(function (n) { box.addEventListener(n, touch); });
    // Android takes a swipe from the side as Back. Entries in the history catch that, so the room stays. Each Back uses one up,
    // so there are always two: Chrome may skip an entry that was made without a touch since the last one.
    var catchBack = function () { while (pushed < 2) history.pushState({ togetherTest: pushed += 1 }, ''); };
    var onPop = function (e) { popped += 1; pushed = (e.state && e.state.togetherTest) || 0; catchBack(); };

    /** Waits for another phone that also pressed Start. The first of them in the room's list says who is with whom and when. */
    async function meet() {
      var since = performance.now(), sure = since, was = '', begun = {};
      for (;;) {
        await lab.wait(80);
        var now = performance.now(), i = players.indexOf(me);
        var call = Object.keys(notes).map(function (id) { return notes[id]; }).filter(function (n) { return Number(n.begin) > us.now() - 1000 && mateOf(n.pairs, i); })[0];
        if (call) return call;
        var ready = players.filter(function (id) { return id === me || (notes[id] && notes[id].stage === 'seek'); }).map(function (id) { return players.indexOf(id); }), key = ready.join();
        if (key !== was) { was = key; sure = now; }
        if (ready.length > 1 && ready[0] === i && now - sure > SETTLE && us.clock.result().ready) return { begin: String(Math.round(us.now() + COUNT_IN)), pairs: pairUp(ready) };
        Object.keys(notes).forEach(function (id) { if (notes[id].stage) begun[id] = notes[id].stage; });   // a new text comes without it
        var open = Object.keys(notes).some(function (id) { return !begun[id]; }), busy = Object.keys(notes).some(function (id) { return begun[id] === 'run'; });
        if (now - since > 4000 && ready.length < 2) say(busy && !open ? 'The others have begun, two and two. You need a partner as well' : open ? 'The other phone has the test open. Press Start there too' : 'Now start “' + TITLE + '” on a second phone');
        if (now - since > (open || ready.length > 1 ? OPEN : ALONE)) return null;
      }
    }

    function chips() {
      var has = function (id) { return plan.some(function (s) { return s.id === id; }); }, b = score(plan, bumped), part = function (v) { return v == null ? '–' : Math.round(v * 100) + '%'; };
      return ['±' + Math.round(both()) + ' ms', still ? (still / 1000).toFixed(1) + ' s' : '–', part(alike.shake), b.hits + ' of ' + b.of, part(alike.beat),
        pours + ' of ' + stepOf('pour').asked, has('swipe') ? swipes + ' of ' + stepOf('swipe').cues.length : '–'].join('|');
    }
    function stepOf(id) { return plan.filter(function (s) { return s.id === id; })[0]; }
    function both() { return (us.clock.limit || 0) + (Number((notes[mate] || {}).limit) || lastLimit); }
    var lastLimit = 0;

    /** What to do now, from the common clock alone: both phones show it at the same moment. */
    function draw() {
      frame = requestAnimationFrame(draw);
      if (!pair) { part('cue', '🔎'); part('want', view.want = 'Looking for the other phone'); return; }
      var t = us.now() - begin, s = step, on = false, cue = '', want = '';
      if (!s) { cue = t < 0 ? '🤝' : '✅'; want = t < 0 ? 'Found each other!' : 'Done'; }
      else {
        var n = s.cues.filter(function (c) { return t >= c; }).length, last = s.cues[n - 1];
        cue = s.icon;
        if (s.id === 'still') want = still && us.stillFor() ? 'Still together' : 'Hold still';
        else if (s.id === 'bump') { on = n > 0 && t - last < 500; want = on ? 'BUMP!' : n < s.cues.length ? 'Ready … ' + (n + 1) + ' of ' + s.cues.length : 'Well done'; }
        else if (s.id === 'shake' || s.id === 'beat') { on = n > 0 && t - last < 160; want = n ? s.name + '!' : 'Get ready'; }
        else if (s.id === 'pour') { want = pours >= s.asked ? 'Well done' : view.ball ? 'Pour it over' : 'Hold it flat'; cue = view.ball ? '⚽' : '🖐️'; }
        else if (s.id === 'swipe') { var go = n > 0; cue = !go ? '📱📱' : giver(n - 1) === me ? '👉' : '👀'; want = !go ? 'Side by side' : giver(n - 1) === me ? 'Swipe onto the other phone' : 'The other phone swipes to you'; }
      }
      part('cue', cue); part('want', want);
      box.classList.toggle('is-on', on);
      view.cue = cue; view.want = want;
    }

    var result = { alone: true };
    try {
      lab.say(view.text);
      draw();
      var call = await meet();
      if (!us.clock.result().answers) { lab.done({ error: 'no answer from the server: no common clock' }); return; }
      if (!call) { lab.done(result); return; }
      pair = mateOf(call.pairs, players.indexOf(me));
      mate = players[pair.mate]; begin = Number(call.begin);
      Object.assign(view, { stage: 'run', begin: call.begin, pairs: call.pairs });
      say('Found each other! Here we go …');
      var seen = performance.now(), was = 0;

      for (;;) {
        await lab.wait(40);
        var now = performance.now(), t = us.now() - begin, s = stepAt(plan, t);
        if (heardAt !== was) { was = heardAt; seen = now; }
        if (now - seen > LOST) { lab.done({ error: 'the other phone stopped' }); return; }
        if (notes[mate]) { lastLimit = Number(notes[mate].limit) || lastLimit; if (notes[mate].moves !== undefined) otherMoves = notes[mate].moves; }
        if (s !== step) {
          step = s;
          if (s) {
            steps.push({ id: s.id, from: at(here(begin + s.from)) });
            s.cues.forEach(function (c, i) { log('u', here(begin + c), [STEPS.findIndex(function (x) { return x.id === s.id; }), i]); });
            news(''); view.step = STEPS.findIndex(function (x) { return x.id === s.id; });
            if (s.how) say(s.how);
            if (s.id === 'pour') holder = pair.first ? me : mate;
            view.ball = s.id === 'pour' && pair.first;
            if (s.id === 'swipe') {
              box.classList.add('is-wide');
              window.addEventListener('popstate', onPop);
              catchBack();
            }
          }
        }
        if (s) {
          if (s.id === 'still') { still = Math.max(still, Math.min(us.stillFor(), t - s.from)); calm = Math.max(calm, Math.min(us.stillFor(me), t - s.from)); }
          if (s.id === 'shake' || s.id === 'beat') { var same = us.alike(me, mate, begin + s.from + s.lead - 300); alike[s.id] = same.beats < 4 ? null : same.score; }
          if (s.id === 'pour') {
            say(pours >= s.asked ? 'Well done!' : view.ball ? 'You have the ball. Tip your phone forward, over its top edge, and pour it into the other phone'
              : 'Hold your phone flat like a tray, right under the other one, and catch the ball');
          }
          if (s.id === 'swipe' && t >= s.cues[0]) say(giver(turnOf(t)) === me ? 'Your turn: swipe in one go from your screen onto the other phone' : 'Now the other one swipes from their screen onto yours');
        }
        view.chips = chips();
        if (t >= end + 300) break;
      }

      var b = score(plan, bumped), clock = us.clock.result(), off = us.alike(me, mate, begin).off;
      var felt = function (id) { return score(plan, us.rows(id, 'knocks').map(function (k) { return k[0] - begin; })).hits; };
      // For tuning, in this phone's own time: k and b my knocks and beats, n and c those of the other phone.
      [[me, 'knocks', 'k'], [me, 'beats', 'b'], [mate, 'knocks', 'n'], [mate, 'beats', 'c']].forEach(function (x) { us.rows(x[0], x[1]).forEach(function (r) { log(x[2], here(r[0]), r.slice(1)); }); });
      result = {
        clock: r1(both()), bumps: b.hits, bumpsof: b.of, wrongbumps: b.wrong, felt: felt(me), theirs: felt(mate),
        moved: moved(plan, pushes.map(function (p) { return [us.at(p[0]) - begin, p[1], p[2], p[3]]; })), apart: r1(middle(apart)), told: Math.round(middle(told) || 0),
        beat: alike.beat == null ? null : Math.round(100 * alike.beat), shake: alike.shake == null ? null : Math.round(100 * alike.shake), pours: pours, poursof: stepOf('pour').asked,
        swipes: swipes, swipesof: stepOf('swipe') ? stepOf('swipe').cues.length : 0, back: popped > 0, still: still >= 1000, calm: calm >= 1000, motion: motions > 5,
      };
      ['shake', 'apart', 'beat'].forEach(function (k) { if (result[k] == null) delete result[k]; });
      var why = motions <= 5 ? (await refused(lab) ? 'notallowed' : 'nomotion') : clock.limit > 30 ? 'clock' : angles <= 5 ? 'noangles' : '';
      if (why) result.why = why;
      if (!otherMoves) result.other = 'nomotion';
      var facts = { first: pair.first, limit: two(clock.limit), drift: two(clock.drift), answers: clock.answers, trip: r1(clock.trip), side: side, facing: facing, calmms: Math.round(calm), stillms: Math.round(still), beatoff: r1(off), back: popped, rate: r1(motions / (performance.now() - from) * 1000), width: window.innerWidth, height: window.innerHeight };
    } finally {
      cancelAnimationFrame(frame);
      us.stop();
      lab.onMotion(null); lab.onOrient(null); lab.onState(null);
      window.removeEventListener('popstate', onPop);
      if (pushed) history.go(-pushed);
      if (!lab.stopped) lab.area(null);
    }
    lab.say('Saving …');
    result.saved = await lab.save({ result: result, facts: facts, steps: steps, rows: events.slice(0, 2500).concat(rows).slice(0, 8000) });
    lab.done(result);
  }

  // ---- The TV: each phone with what it has to do, the ball in the one that holds it, and how it goes ----
  function tvHtml() {
    return '<style>.sl-live-together{width:min(100%,600px);flex:1 1 0;min-width:0}.sl-together-text{font-size:1.55rem;font-weight:700;color:#fff;text-align:center;height:3.9em;line-height:1.3;margin:2px 0 6px;overflow:hidden}' +
      '.sl-together-stage{height:26vh;border-radius:24px;background:#0b1530;border:2px solid #33498a;display:flex;align-items:center;justify-content:center;gap:26px;overflow:hidden}' +
      '.sl-together-phone{flex:none;width:12vh;height:21vh;border-radius:18px;border:6px solid #e2e8f0;background:var(--c);display:grid;place-items:center;font-size:3rem;line-height:1}.sl-together-phone.is-pair{font-size:1.9rem}' +
      '.sl-together-say{font-size:2.1rem;font-weight:800;color:#fff;max-width:8.5em;line-height:1.2}' +
      '.sl-together-chips{display:flex;flex-wrap:wrap;gap:8px;justify-content:center;margin-top:12px}.sl-together-chips span{font-size:1.2rem;font-weight:700;color:#fff;background:#1e2f5c;border:2px solid transparent;border-radius:12px;padding:5px 12px;white-space:nowrap}.sl-together-chips .is-now{border-color:var(--c)}</style>' +
      '<div class="sl-together-text"></div><div class="sl-together-stage"><div class="sl-together-phone"></div><div class="sl-together-say"></div></div><div class="sl-together-chips"></div>';
  }
  /** Not every message has every field: what is missing stays as it was. */
  function tv(box, t) {
    var set = function (name, v) { if (v !== undefined) box.querySelector('.sl-together-' + name).textContent = v; };
    var phone = box.querySelector('.sl-together-phone'), toOther = Number(box.dataset.i) % 2 ? -1 : 1;     // the other phone is on the TV's other half
    set('text', t.text); set('phone', t.cue); set('say', t.want);
    if (t.cue !== undefined) phone.classList.toggle('is-pair', t.cue === '📱📱');
    if (t.hits !== undefined) {
      var hits = t.hits + '/' + t.crossed;
      if (box.dataset.hits && box.dataset.hits !== hits && (t.hits || t.crossed)) phone.animate([{ transform: 'none' }, { transform: 'translateX(' + toOther * 70 + 'px)' }, { transform: 'none' }], { duration: 350, easing: 'ease-in-out' });
      box.dataset.hits = hits;
    }
    if (!t.chips) return;
    var row = box.querySelector('.sl-together-chips');
    row.textContent = '';
    t.chips.split('|').forEach(function (v, i) {
      if (!CHIPS[i]) return;
      var chip = document.createElement('span');
      chip.textContent = CHIPS[i][0] + ' ' + CHIPS[i][1] + ' ' + v;
      if (i === t.step + 1) chip.className = 'is-now';
      row.appendChild(chip);
    });
  }

  // Not marked quick: somebody alone who tests a phone could not do it. `run` still knows lab.quick.
  var test = { id: 'together', name: TITLE, icon: '🤝', run: run, sum: sum, verdict: verdict, tvHtml: tvHtml, tv: tv, parts: { planOf: planOf, stepAt: stepAt, pairUp: pairUp, mateOf: mateOf, score: score, moved: moved } };
  if (typeof SH !== 'undefined' && SH.controlTests) SH.controlTests.labTest(test);
  if (typeof module !== 'undefined' && module.exports) module.exports = test;
})();
