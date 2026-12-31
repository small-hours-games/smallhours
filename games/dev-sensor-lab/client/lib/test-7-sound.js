// Sensor Lab, "Sound": loudness, claps, blowing and humming, and which way of opening the microphone gives sound at all.
// The person is asked for a known number of claps and so on, so what is missed and what comes unasked can be counted.
(function () {
  'use strict';

  var CLAPS = 6, CLAPS_QUICK = 4, KNOCKS = 6, BEAT_MS = 800;
  var OPENED = { raw: 'as asked', context: 'after a new start', processed: 'only with the phone’s own processing', other: 'only with another microphone' };
  var TRYING = { context: 'a new start', processed: 'the phone’s own processing', other: 'another microphone' };
  var WHY = { NotAllowedError: 'The microphone was not allowed', NotFoundError: 'No microphone found', none: 'This browser has no microphone for pages', silent: 'The microphone opens but gives no sound at all' };

  function middle(list) { return list.length ? list.slice().sort(function (a, b) { return a - b; })[Math.floor(list.length / 2)] : null; }
  function part(list, p) { return list.length ? list.slice().sort(function (a, b) { return a - b; })[Math.floor(p * (list.length - 1))] : null; }

  /** Which knock each sound belongs to: [[knock, sound], ...]. A sound is heard after the touch, or a little before it. */
  function pairs(knocks, hits) {
    var free = hits.slice(), out = [];
    knocks.forEach(function (k) {
      var i = free.findIndex(function (h) { return h.at - k > -80 && h.at - k < 350; });
      if (i >= 0) out.push([k, free.splice(i, 1)[0]]);
    });
    return out;
  }

  /** What the two tones say. frames: [{ at, note }] of each. spread: how far the middle 80 % reaches, in cents. */
  function tones(low, high) {
    var a = low.map(function (h) { return h.note; }), b = high.map(function (h) { return h.note; });
    if (a.length < 50) return { steady: null, jumps: 0, higher: false };
    var note = middle(a);
    return {
      steady: Math.round(100 * (part(a, 0.9) - part(a, 0.1)) / 2),
      jumps: a.filter(function (n) { return Math.abs(Math.abs(n - note) - 12) < 1; }).length / a.length,
      higher: b.length >= 30 && middle(b) > note + 0.7,
    };
  }

  // A game that counts claps can live with one wrong in six, not with two: then every third round feels unfair.
  // Blowing is held, so each one asked for has to work. Within 50 cents a tone is on the right note of the scale.
  function works(r) {
    return {
      clap: r.asked > 0 && Math.abs(r.claps - r.asked) <= Math.floor(r.asked / 6),
      blow: r.puffs > 0 && r.blows >= r.puffs,
      hum: r.steady != null && r.steady <= 50 && r.higher && !r.jumps,
    };
  }
  function verdict(r) {
    if (!r || r.error) return 'no';
    var w = works(r), n = w.clap + w.blow + w.hum;
    // Unasked: nothing at all may happen while somebody talks, but one in a whole test can be a cough.
    if (n === 3 && r.unasked <= 1 && r.loud - r.quiet >= 15) return 'good';
    return n >= 1 && r.unasked <= 3 ? 'usable' : 'no';
  }
  function sum(r) {
    if (r.error) return r.error;
    var out = [r.claps + ' of ' + r.asked + ' claps', r.blows + ' of ' + r.puffs + ' blows',
      r.steady == null ? 'no tone heard' : 'tone within ' + r.steady + ' cents' + (r.higher ? '' : ', higher not heard') + (r.jumps ? ', octaves jump' : ''),
      r.unasked + ' false', 'room ' + r.quiet + ' dB, loud ' + r.loud + ' dB'];
    if (r.behind != null) out.push('a knock is known ' + r.behind + ' ms after the touch');
    if (r.how !== 'raw') out.push('microphone works ' + (OPENED[r.how] || r.how));
    if (r.saved === false) out.push('not saved');
    return out.join(' · ');
  }

  // ---- The picture, the same on the phone and the TV ----
  var STYLE = '<style>' +
    '.sl-sound{--s:1;width:100%;display:flex;flex-direction:column;gap:calc(14px*var(--s));color:#fff;font-weight:800;pointer-events:none}' +
    '.sl-live-sound{flex:1;min-width:0;max-width:1100px}.sl-sound-tv{--s:1.7;margin-top:14px}' +
    '.sl-sound-say{font-size:2.5rem;line-height:1.2;text-align:center;min-height:2.4em;display:grid;place-items:center;align-content:center}.sl-sound-say b{color:#facc15;font-size:3.4rem;line-height:1}' +
    '.sl-sound-wave{display:flex;align-items:center;gap:calc(3px*var(--s));height:calc(84px*var(--s));padding:calc(8px*var(--s));border-radius:calc(14px*var(--s));background:#0b1530}' +
    '.sl-sound-wave i{flex:1;min-height:4px;height:4%;border-radius:99px;background:#38bdf8}' +
    '.sl-sound-wave i.sl-sound-air{background:#4ade80}.sl-sound-wave i.sl-sound-tone{background:#facc15}.sl-sound-wave i.sl-sound-clap{background:#fb7185}' +
    '.sl-sound-row{display:grid;grid-template-columns:repeat(3,1fr);gap:calc(10px*var(--s))}' +
    '.sl-sound-row div{padding:calc(8px*var(--s));border-radius:calc(14px*var(--s));background:#13234a;border:3px solid transparent;text-align:center}' +
    '.sl-sound-row div.sl-sound-on{border-color:currentColor}' +
    '.sl-sound-row b{display:block;font-size:calc(30px*var(--s));line-height:1.15;color:#fff}.sl-sound-row span{font-size:calc(14px*var(--s))}' +
    '.sl-sound-claps{color:#fb7185}.sl-sound-blow{color:#4ade80}.sl-sound-note{color:#facc15}' +
    '.sl-area.sl-sound-box{padding:14px;border-style:solid;font-size:1rem}.sl-area.sl-sound-knock{border:4px dashed #facc15}</style>';
  function picture(tv) {
    return STYLE + '<div class="sl-sound' + (tv ? ' sl-sound-tv' : '') + '">' + (tv ? '<div class="sl-sound-say"><span></span><b></b></div>' : '') +
      '<div class="sl-sound-wave">' + new Array(37).join('<i></i>') + '</div>' +
      '<div class="sl-sound-row"><div class="sl-sound-claps"><b>0</b><span>claps</span></div><div class="sl-sound-blow"><b>–</b><span>blowing</span></div><div class="sl-sound-note"><b>–</b><span>note</span></div></div></div>';
  }
  /** Draws one state: { loud, blow, note, claps, clap }. The wave moves one bar to the left each time. */
  function draw(box, s) {
    var wave = box.querySelector('.sl-sound-wave');
    if (!wave) return;
    var bar = wave.firstChild;
    bar.style.height = Math.max(4, Math.round((s.loud || 0) * 100)) + '%';
    bar.className = s.clap ? 'sl-sound-clap' : s.blow ? 'sl-sound-air' : s.note ? 'sl-sound-tone' : '';
    wave.appendChild(bar);
    var set = function (name, text, on) { var one = box.querySelector('.sl-sound-' + name); one.classList.toggle('sl-sound-on', !!on); if (one.firstChild.textContent !== text) one.firstChild.textContent = text; };
    set('claps', String(s.claps || 0), s.clap);
    set('blow', s.blow ? Math.round(s.blow * 100) + '%' : '–', s.blow);
    set('note', s.note || '–', s.note);
  }

  async function run(lab) {
    lab.say((lab.quick ? 'About 20 seconds' : 'About 45 seconds') + ' with the microphone: clapping, blowing and humming. The sound stays on your phone. Only numbers are saved.', 'Start');
    await lab.go();
    lab.say('Opening the microphone …');
    await SH.sense.load('sound');
    var K = SH.sense.sound, now = function () { return performance.now(); }, zero = now();
    var asked = lab.quick ? CLAPS_QUICK : CLAPS;
    var two = function (n) { return Math.round(n * 100) / 100; };
    var rows = [], steps = [], seen = [], step = '', ear = null, box = null, timer = null, words = '';
    var shown = { claps: 0, loud: 0, blow: 0, note: '', clap: false, big: '' };
    var big = function (text) { shown.big = text == null ? '' : String(text); lab.big(text); };
    var keep = function (r) { if (rows.length < 8000) rows.push(r); };
    /** Remembers an event together with the step it came in. */
    var saw = function (kind, e) { seen.push(Object.assign({ kind: kind, step: step }, e)); };
    var from = function (kind, id) { return seen.filter(function (e) { return e.kind === kind && (!id || e.step === id); }); };
    var tell = function (text) { words = text; lab.say(text); };
    var begin = function (id, text) { step = id; steps.push({ id: id, from: two(now() - zero) }); tell(text); };

    var on = {
      onTry: function (how) { tell('The microphone is silent. Trying ' + (TRYING[how] || 'another way') + ' … say “aaah”'); },
      onFrame: function (f) {
        shown.loud = Math.max(shown.loud, f.loud); shown.blow = f.blow;
        saw('f', { db: f.db });
        keep(['f', f.t - zero, f.db, f.low, f.high, f.top, f.clear, f.hz, f.floor].map(function (v) { return typeof v === 'number' ? two(v) : v; }));
      },
      onHit: function (h) { saw('h', { at: h.at, late: now() - h.at }); keep(['h', two(h.at - zero), two(h.db)]); },
      onClap: function (c) { saw('c', { at: c.at, late: now() - c.at }); shown.claps = from('c').length; shown.clap = true; keep(['c', two(c.at - zero), two(c.db)]); },
      onBlow: function (b) { if (b.on) saw('b', { at: b.at, late: now() - b.at }); keep(['b', two(b.at - zero), b.on ? 1 : 0]); },
      onHum: function (h) {
        shown.note = h && h.ms >= 150 ? K.noteName(h.note) : '';
        if (h) saw('t', { at: h.at, note: h.note, ms: h.ms });
      },
    };

    try {
      var got = await open(), facts = { tries: got.tries, switched: false };
      if (!got.ok && got.error === 'silent') {
        // On Android the likely reason, and only the person can see it. The second round tells whether it was.
        lab.say('Your microphone opens but gives no sound. Swipe down from the top of the screen and see if “Mic access” is off there. Turn it on and press the button.', 'Try again');
        await lab.go();
        lab.say('Opening the microphone again … say “aaah”');
        got = await open();
        facts.again = got.tries; facts.switched = got.ok;
      }
      if (!got.ok) {
        var none = { error: WHY[got.error] || 'The microphone could not be opened' };
        await lab.save({ result: { sound: false, why: got.error }, facts: facts, steps: steps, rows: [] });
        lab.done(none);
        return;
      }

      box = lab.area('sl-sound-box');
      box.innerHTML = picture(false);
      timer = setInterval(function () {
        draw(box, shown);
        lab.live({ text: words, loud: two(shown.loud), blow: two(shown.blow), note: shown.note, claps: shown.claps, clap: shown.clap, big: shown.big });
        shown.loud = 0; shown.clap = false;
      }, 100);

      begin('quiet', 'Be quiet for a moment …');
      await lab.wait(lab.quick ? 1500 : 2500);
      begin('talk', 'Now talk normally: count out loud from one to ' + (lab.quick ? 'five' : 'ten'));
      await lab.wait(lab.quick ? 2800 : 5000);

      begin('ready', 'Put the phone down in front of you. Clap once for each number');
      await lab.wait(lab.quick ? 1700 : 2800);
      begin('clap', 'Clap on each number');
      for (var i = 1; i <= asked; i++) { big(i); await lab.wait(BEAT_MS); }
      big(null);
      await lab.wait(300);

      if (!lab.quick) {
        begin('knock', 'Knock ' + KNOCKS + ' times on the box below with your fingernail');
        box.classList.add('sl-sound-knock');
        box.onpointerdown = function (e) { saw('k', { at: e.timeStamp }); keep(['k', two(e.timeStamp - zero)]); };
        for (var end = now() + 6000; now() < end && from('k').length < KNOCKS;) await lab.wait(100);
        await lab.wait(400);
        box.onpointerdown = null; box.classList.remove('sl-sound-knock');
      }

      var puffs = lab.quick ? 1 : 2;
      begin('ready', 'Pick the phone up. Blow at its bottom edge when it says BLOW');
      await lab.wait(1800);
      for (var p = 0; p < puffs; p++) {
        begin('blow', 'Blow, and keep on'); big('BLOW');
        await lab.wait(2000);
        begin('rest', 'Stop'); big(null);
        await lab.wait(1000);
      }

      begin('low', 'Hum one long, deep tone: mmmm');
      await lab.wait(lab.quick ? 2300 : 3500);
      begin('high', 'And now a higher one');
      await lab.wait(lab.quick ? 2000 : 3000);
      step = 'end';
      tell('Saving …');

      var loud = function (id) { return from('f', id).map(function (f) { return f.db; }); };
      // A tone held for half a second is a hum; talking hardly ever does that. It counts once each time it gets there.
      var held = from('t', 'talk').filter(function (t, n, all) { return t.ms >= 500 && (!n || all[n - 1].ms < 500); }).length;
      var claps = from('c', 'clap'), blows = steps.filter(function (s, n) { return s.id === 'blow' && from('b').some(function (b) { var t = b.at + b.late - zero; return t >= s.from && t < s.from + 2400; }); }).length;
      var knocks = pairs(from('k').map(function (k) { return k.at; }), from('h', 'knock'));
      var beat = K.rhythm(claps.map(function (c) { return c.at; }));
      var tone = tones(from('t', 'low').filter(function (t) { return t.ms >= 150; }), from('t', 'high').filter(function (t) { return t.ms >= 150; }));
      var result = {
        how: got.how, quiet: Math.round(middle(loud('quiet')) || -120), loud: Math.round(part(loud('clap').concat(loud('blow')), 0.98) || -120),
        claps: claps.length, asked: asked, blows: blows, puffs: puffs, steady: tone.steady, higher: tone.higher, jumps: Math.round(tone.jumps * 100),
        unasked: ['quiet', 'talk'].reduce(function (n, id) { return n + from('c', id).length + from('b', id).length; }, held) + from('b', 'clap').length + from('c', 'low').length + from('c', 'high').length,
        behind: knocks.length > 2 ? Math.round(middle(knocks.map(function (k) { return k[1].at + k[1].late - k[0]; }))) : null,
      };
      Object.assign(facts, {
        knocks: from('k').length, knocksHeard: knocks.length, soundAfterTouch: middle(knocks.map(function (k) { return k[1].at - k[0]; })),
        clapKnownAfter: middle(claps.map(function (c) { return c.late; })), blowKnownAfter: middle(from('b').map(function (b) { return b.late; })),
        talkLoud: part(loud('talk'), 0.9), clapLoud: part(loud('clap'), 0.98), blowLoud: middle(loud('blow')), humLoud: middle(loud('low')),
        beatGap: beat && beat.gap, beatOff: beat && beat.off,
      });
      result.saved = await lab.save({ result: result, facts: facts, steps: steps, rows: rows });
      lab.done(result);
    } finally {
      clearInterval(timer);
      if (ear) ear.stop();
    }

    /** Opens the microphone. Stopping the test ends the wait, also while the phone still shows its question. */
    async function open() {
      if (ear) ear.stop();
      ear = K(on);
      var ready = false, opening = ear.start().then(function (r) { ready = true; return r; });
      while (!ready) await lab.wait(50);
      return opening;
    }
  }

  var test = {
    id: 'sound', name: 'Sound', icon: '👏', quick: true, run: run, sum: sum, verdict: verdict,
    tvHtml: function () { return picture(true); },
    tv: function (box, live) {
      var say = box.querySelector('.sl-sound-say');
      say.firstChild.textContent = live.text || ''; say.lastChild.textContent = live.big || '';
      if (live.loud != null) draw(box, live);       // a new text comes alone, just before the numbers
    },
    parts: { pairs: pairs, tones: tones, works: works },
  };
  if (typeof SH !== 'undefined' && SH.controlTests) SH.controlTests.labTest(test);
  if (typeof module !== 'undefined' && module.exports) module.exports = test;
})();
