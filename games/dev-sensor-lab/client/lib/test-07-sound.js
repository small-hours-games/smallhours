// Sensor Lab, "Sound": loudness, claps, blowing and humming, and which way of opening the microphone gives sound at all.
// The person is asked for a known number of claps and so on, so what is missed and what comes unasked can be counted.
(function () {
  'use strict';

  var CLAPS = 6, CLAPS_QUICK = 4, KNOCKS = 6, KNOCKS_QUICK = 4, BEAT_MS = 800, BEAT_QUICK = 700;
  var SOON = 150, LATE = 300;                            // ms from the touch until the sound is known, see `verdict`
  var OPENED = { raw: 'as asked', context: 'after a new start', processed: 'only with the phone’s own processing', other: 'only with another microphone' };
  var TRYING = { context: 'a new start', processed: 'the phone’s own processing', other: 'another microphone' };
  var WHY = { NotAllowedError: 'The microphone was not allowed', NotFoundError: 'No microphone found', none: 'This browser has no microphone for pages', silent: 'The microphone opens but gives no sound at all' };
  var LOST = 'The microphone stopped halfway. A call or another app may have taken it. Try again';

  function middle(list) { return list.length ? list.slice().sort(function (a, b) { return a - b; })[Math.floor(list.length / 2)] : null; }
  function part(list, p) { return list.length ? list.slice().sort(function (a, b) { return a - b; })[Math.floor(p * (list.length - 1))] : null; }

  /**
   * Which knock each sound belongs to: [[knock, sound], ...]. All knocks of a phone are heard equally late, so the one
   * delay that fits most of them is looked for, up to a second. The nearest sound would be the wrong one on a slow phone:
   * it belongs to the knock before. Empty when fewer than three fit, or when two delays fit equally well.
   */
  function pairs(knocks, hits) {
    var ways = [];
    knocks.forEach(function (k) {
      hits.forEach(function (h) {
        var lag = h.at - k, off = 0, fit = [];
        if (lag < -80 || lag > 1000) return;
        knocks.forEach(function (o) {
          var near = hits.reduce(function (a, b) { return Math.abs(b.at - o - lag) < Math.abs(a.at - o - lag) ? b : a; });
          if (Math.abs(near.at - o - lag) <= 35) { fit.push([o, near]); off += Math.abs(near.at - o - lag); }
        });
        ways.push({ lag: lag, fit: fit, off: off / fit.length });
      });
    });
    if (!ways.length) return [];
    ways.sort(function (a, b) { return b.fit.length - a.fit.length || a.off - b.off; });
    var best = ways[0], rival = ways.filter(function (w) { return Math.abs(w.lag - best.lag) > 70; })[0];
    return best.fit.length < Math.max(3, knocks.length / 2) || (rival && rival.fit.length === best.fit.length) ? [] : best.fit;
  }

  /**
   * Whether the person did what was asked, from the loudness alone: frames [db, 100 a second] and the level of the room.
   * bursts: how many times it got loud. long: ms of sound. Without this a person who did nothing would be a bad phone.
   */
  function bursts(list, room) {
    var n = 0, low = 99;
    list.forEach(function (db) { if (db < room + 12) low += 1; else { if (low >= 20) n += 1; low = 0; } });
    return n;
  }
  function long(list, room) { return 10 * list.filter(function (db) { return db > room + 8; }).length; }

  /** What came unasked. seen: [{ kind, step, ms }], c a clap, b a blow, t a tone; a tone counts when it gets to half a second. */
  function strays(seen) {
    var wrong = { c: ['quiet', 'talk', 'blow', 'rest', 'low', 'high'], b: ['quiet', 'talk', 'clap', 'knock', 'low', 'high'], t: ['quiet', 'talk', 'clap', 'knock', 'blow'] }, was = 0;
    return seen.filter(function (e) {
      if (!wrong[e.kind]) return false;
      var held = e.kind !== 't' || (e.ms >= 500 && was < 500);
      if (e.kind === 't') was = e.ms;
      return held && wrong[e.kind].indexOf(e.step) >= 0;
    }).length;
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
  // true: it works. false: the sound was there and was not understood. null: not known, because the sound was not there
  // (nobody clapped, or not as often as asked, or the phone filters it away: that cannot be told apart) or the person hummed unsteadily.
  function works(r) {
    var may = Math.floor(r.asked / 6), few = r.asked - may;
    var others = (r.claps < few && r.clapped < few && r.claps >= r.clapped - may) || (r.claps > r.asked && r.clapped > r.asked && Math.abs(r.claps - r.clapped) <= may);
    return {
      clap: r.asked > 0 && Math.abs(r.claps - r.asked) <= may ? true : others ? null : false,
      blow: r.puffs > 0 && r.blows >= r.puffs ? true : r.blows >= r.puffed ? null : false,
      hum: r.jumps ? false : r.steady == null ? (r.hummed ? false : null) : r.steady <= 50 && r.higher ? true : null,
    };
  }
  // A clap on the beat feels right up to about 150 ms, and over 300 ms even blowing feels broken: these are limits from
  // what other games need, not yet tried in one with sound. Without a measured delay it is never 'good'.
  function verdict(r) {
    if (!r || r.error) return 'no';
    var w = works(r), all = [w.clap, w.blow, w.hum], n = all.filter(function (v) { return v; }).length;
    if (r.behind != null && r.behind > LATE) return 'no';
    // Unasked: nothing at all may happen while somebody talks, but one in a whole test can be a cough.
    if (n === 3 && r.unasked <= 1 && r.talked && r.loud - r.quiet >= 15 && r.behind != null && r.behind <= SOON) return 'good';
    if (r.unasked > 3) return 'no';
    return n ? 'usable' : all.indexOf(null) >= 0 ? null : 'no';
  }
  function sum(r) {
    if (r.error) return r.error;
    var w = works(r), out = [r.claps + ' of ' + r.asked + ' claps' + (w.clap === null ? ' (' + (r.clapped || 'none') + ' reached the microphone)' : ''),
      r.blows + ' of ' + r.puffs + ' blows' + (w.blow === null ? ' (' + (r.puffed ? 'only ' + r.puffed : 'none') + ' reached the microphone)' : ''),
      r.steady == null ? (r.hummed ? 'humming not understood' : 'no humming heard') : 'tone within ' + r.steady + ' cents' + (r.higher ? '' : ', higher not heard') + (r.jumps ? ', octaves jump' : ''),
      r.unasked + ' false' + (r.talked ? '' : ' (no talking heard)'), 'room ' + r.quiet + ' dB, loud ' + r.loud + ' dB'];
    if (r.behind != null) out.push('a knock is known ' + r.behind + ' ms after the touch' + (r.behind > LATE ? ': too late for a game' : r.behind > SOON ? ': late for claps' : ''));
    else out.push('delay not measured: ' + (r.knocks >= 3 ? 'the knocks were not heard clearly' : 'too few knocks on the screen'));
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
    '.sl-area.sl-sound-box{padding:10px 14px;border-style:solid;font-size:1rem}.sl-area.sl-sound-knock{border:4px dashed #facc15}' +
    '.sl-sound-phone .sl-sound-say{min-height:3.4rem}.sl-sound-wait .sl-sound-wave,.sl-sound-wait .sl-sound-row{display:none}' +       // the first texts are long
    // Two to four phones on one TV: a narrow column each, with the tiles under each other. More phones: smaller still.
    '.sl-sound-narrow{--s:1.2}.sl-sound-narrow .sl-sound-say{font-size:1.6rem;min-height:4.8em}.sl-sound-narrow .sl-sound-say b{font-size:3rem}' +
    '.sl-sound-narrow .sl-sound-wave{height:80px}.sl-sound-narrow .sl-sound-row{grid-template-columns:1fr}' +
    '.sl-sound-narrow .sl-sound-row div{display:flex;justify-content:space-between;align-items:center;padding:4px 14px}' +
    '.sl-sound-tiny{--s:1}.sl-sound-tiny .sl-sound-say{font-size:1.1rem}.sl-sound-tiny .sl-sound-row span,.sl-sound-tiny .sl-sound-wave i:nth-child(n+19){display:none}.sl-sound-tiny .sl-sound-row div{justify-content:center}' +
    // A phone held sideways has room for one line: the word to act on, and the wave beside it.
    '@media (orientation:landscape) and (max-height:500px){.sl-sound-phone{flex-direction:row;align-items:center}.sl-sound-phone .sl-sound-say{min-width:9rem}.sl-sound-phone .sl-sound-wave{flex:1}.sl-sound-phone .sl-sound-row{display:none}}</style>';
  function picture(tv) {
    return STYLE + '<div class="sl-sound' + (tv ? ' sl-sound-tv sl-sound-wait' : ' sl-sound-phone') + '"><div class="sl-sound-say"><span></span><b></b></div>' +
      '<div class="sl-sound-wave">' + new Array(37).join('<i></i>') + '</div>' +
      '<div class="sl-sound-row"><div class="sl-sound-claps"><b>0</b><span>claps</span></div><div class="sl-sound-blow"><b>–</b><span>blowing</span></div><div class="sl-sound-note"><b>–</b><span>note</span></div></div></div>';
  }
  /** Draws one state: { loud, blow, note, claps, clap }. The wave moves one bar to the left each time. */
  function draw(box, s) {
    var wave = box.querySelector('.sl-sound-wave');
    if (!wave) return;
    var word = box.querySelector('.sl-sound-say b'), bar = wave.firstChild;
    if (word.textContent !== (s.big || '')) word.textContent = s.big || '';
    bar.style.height = Math.max(4, Math.round((s.loud || 0) * 100)) + '%';
    bar.className = s.clap ? 'sl-sound-clap' : s.blow ? 'sl-sound-air' : s.note ? 'sl-sound-tone' : '';
    wave.appendChild(bar);
    var set = function (name, text, on) { var one = box.querySelector('.sl-sound-' + name); one.classList.toggle('sl-sound-on', !!on); if (one.firstChild.textContent !== text) one.firstChild.textContent = text; };
    set('claps', String(s.claps || 0), s.clap);
    set('blow', s.blow ? Math.round(s.blow * 100) + '%' : '–', s.blow);
    set('note', s.note || '–', s.note);
  }

  async function run(lab) {
    lab.say((lab.quick ? 'One minute' : 'Two minutes') + ' with the microphone: clapping, blowing and humming. The sound stays on your phone. Only numbers are saved.', 'Start');
    await lab.go();
    lab.say('Opening the microphone …');
    await SH.sense.load('sound');
    var K = SH.sense.sound, now = function () { return performance.now(); }, zero = now();
    var asked = lab.quick ? CLAPS_QUICK : CLAPS;
    var two = function (n) { return Math.round(n * 100) / 100; };
    var rows = [], steps = [], seen = [], step = '', ear = null, box = null, timer = null, words = '';
    var shown = { claps: 0, loud: 0, blow: 0, note: '', clap: false, big: '' };
    var big = function (text) { shown.big = text == null ? '' : String(text); };          // drawn in the box, where a phone held sideways still shows it
    var keep = function (r) { if (rows.length < 8000) rows.push(r); };
    /** Remembers an event together with the step it came in. */
    var saw = function (kind, e) { seen.push(Object.assign({ kind: kind, step: step }, e)); };
    var from = function (kind, id) { return seen.filter(function (e) { return e.kind === kind && (!id || e.step === id); }); };
    var tell = function (text) { words = text; lab.say(text); };
    /** A card before each step. What the microphone hears meanwhile belongs to nothing. */
    var card = function (picture, title, how) { step = 'ready'; return Promise.race([lab.ready({ picture: picture, title: title, how: how, quiet: true, count: 2 }), lost]); };
    var begin = function (id, text) { step = id; steps.push({ id: id, from: two(now() - zero) }); tell(text); };

    var lose, lost = new Promise(function (_ok, no) { lose = no; });
    lost.catch(function () {});
    /** Waits, and stops the test when the microphone does. */
    var wait = function (ms) { return Promise.race([lab.wait(ms), lost]); };

    var on = {
      onLost: function (why) { lose(Object.assign(new Error(LOST), { lost: why })); },
      onTry: function (how) { tell('The microphone is silent. Trying ' + (TRYING[how] || 'another way') + ' … say “aaah”'); },
      onFrame: function (f) {
        shown.loud = Math.max(shown.loud, f.loud); shown.blow = f.blow;
        saw('f', { at: f.t, db: f.db });
        keep(['f', f.t - zero, f.db, f.low, f.high, f.top, f.clear, f.hz, f.floor].map(function (v) { return typeof v === 'number' ? two(v) : v; }));
      },
      onHit: function (h) { saw('h', { at: h.at, late: now() - h.at }); keep(['h', two(h.at - zero), two(h.db)]); },
      onClap: function (c) { saw('c', { at: c.at, late: now() - c.at }); if (!from('k').length) shown.claps += 1; shown.clap = true; keep(['c', two(c.at - zero), two(c.db)]); },
      onBlow: function (b) { if (b.on) saw('b', { at: b.at, late: now() - b.at }); keep(['b', two(b.at - zero), b.on ? 1 : 0]); },
      onHum: function (h) {
        shown.note = h && h.ms >= 150 ? K.noteName(h.note) : '';
        if (h) saw('t', { at: h.at, note: h.note, ms: h.ms });
      },
    };

    var facts = { switched: false };
    try {
      var got = await open();
      facts.tries = got.tries;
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

      await card('🤫', 'Be quiet', 'Say nothing for a moment. The phone listens to the room');
      begin('quiet', 'Be quiet for a moment …');
      await wait(lab.quick ? 1200 : 2500);
      await card('🗣️', 'Talk', 'Count out loud from one to ' + (lab.quick ? 'five' : 'ten') + ', in your normal voice');
      begin('talk', 'Now talk normally: count out loud from one to ' + (lab.quick ? 'five' : 'ten'));
      await wait(lab.quick ? 2500 : 5000);

      await card('👏', 'Clap', 'Put the phone down in front of you so that you see it. Clap once for each number');
      tell('Clap once for each number');
      await wait(800);
      begin('clap', 'Clap on each number');
      for (var i = 1; i <= asked; i++) { big(i); await wait(lab.quick ? BEAT_QUICK : BEAT_MS); }
      big(null);
      await wait(300);

      // The only way to know how late this phone hears: its own touch has a time, and the same finger makes the sound.
      var toKnock = lab.quick ? KNOCKS_QUICK : KNOCKS;
      await card('✊', 'Knock', 'Knock ' + toKnock + ' times on the box with your fingernail');
      begin('knock', 'Knock ' + toKnock + ' times on this box with your fingernail');
      box.classList.add('sl-sound-knock');
      box.onpointerdown = function (e) {
        var last = from('k').pop();
        if (last && e.timeStamp - last.at < 120) return;                   // two fingers, or the same one twice
        saw('k', { at: e.timeStamp }); keep(['k', two(e.timeStamp - zero)]);
      };
      for (var end = now() + 9000; now() < end && from('k').length < toKnock;) await wait(50);
      // A slow phone still has to hear the last one.
      if (from('k').length) for (end = now() + 1000; now() < end && pairs(from('k').map(function (k) { return k.at; }), from('h', 'knock')).length < toKnock;) await wait(50);
      box.onpointerdown = null; box.classList.remove('sl-sound-knock');

      var puffs = lab.quick ? 1 : 2;
      await card('🌬️', 'Blow', 'Hold the phone near your mouth. Blow at its bottom edge when it says BLOW');
      for (var p = 0; p < puffs; p++) {
        begin('blow', 'Blow, and keep on'); big('BLOW');
        await wait(lab.quick ? 1700 : 2000);
        begin('rest', 'Stop'); big(null);
        await wait(lab.quick ? 600 : 1000);
      }

      await card('🎵', 'Hum', 'Hum one long, deep tone: mmmm');
      begin('low', 'Hum one long, deep tone: mmmm');
      await wait(lab.quick ? 2000 : 3500);
      await card('🎶', 'Hum higher', 'One long tone again, higher this time');
      begin('high', 'And now a higher one');
      await wait(lab.quick ? 1700 : 3000);
      step = 'end';
      tell('Saving …');

      var loud = function (id) { return from('f', id).map(function (f) { return f.db; }); };
      var claps = from('c', 'clap'), blows = steps.filter(function (s) { return s.id === 'blow' && from('b').some(function (b) { var t = b.at + b.late - zero; return t >= s.from && t < s.from + 2400; }); }).length;
      var knocks = pairs(from('k').map(function (k) { return k.at; }), from('h', 'knock'));
      var beat = K.rhythm(claps.map(function (c) { return c.at; }));
      var tone = tones(from('t', 'low').filter(function (t) { return t.ms >= 150; }), from('t', 'high').filter(function (t) { return t.ms >= 150; }));
      var room = middle(loud('quiet')) || -120;
      var puffed = steps.filter(function (s) {
        return s.id === 'blow' && long(from('f').filter(function (f) { return f.at - zero >= s.from && f.at - zero < s.from + 2400; }).map(function (f) { return f.db; }), room) >= 500;
      }).length;
      var result = {
        how: got.how, quiet: Math.round(room), loud: Math.round(part(loud('clap').concat(loud('blow')), 0.98) || -120),
        claps: claps.length, asked: asked, blows: blows, puffs: puffs, steady: tone.steady, higher: tone.higher, jumps: Math.round(tone.jumps * 100),
        clapped: bursts(loud('clap'), room), puffed: puffed, hummed: long(loud('low'), room) >= 1000, talked: long(loud('talk'), room) >= 500,
        unasked: strays(seen), knocks: from('k').length,
        behind: knocks.length > 2 ? Math.round(middle(knocks.map(function (k) { return k[1].at + k[1].late - k[0]; }))) : null,
      };
      Object.assign(facts, {
        knocksHeard: knocks.length, soundAfterTouch: middle(knocks.map(function (k) { return k[1].at - k[0]; })),
        clapKnownAfter: middle(claps.map(function (c) { return c.late; })), blowKnownAfter: middle(from('b').map(function (b) { return b.late; })),
        talkLoud: part(loud('talk'), 0.9), clapLoud: part(loud('clap'), 0.98), blowLoud: middle(loud('blow')), humLoud: middle(loud('low')),
        beatGap: beat && beat.gap, beatOff: beat && beat.off,
      });
      result.saved = await lab.save({ result: result, facts: facts, steps: steps, rows: rows });
      lab.done(result);
    } catch (err) {
      if (!err || !err.lost) throw err;
      await lab.save({ result: { sound: false, why: 'lost' }, facts: Object.assign({ lost: err.lost }, facts), steps: steps, rows: rows });
      lab.done({ error: LOST });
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
      if (say.firstChild.textContent !== (live.text || '')) {
        var wide = box.clientWidth, all = box.querySelector('.sl-sound');           // changes only when somebody joins or leaves
        all.classList.toggle('sl-sound-narrow', wide < 700); all.classList.toggle('sl-sound-tiny', wide < 220);
        say.firstChild.textContent = live.text || '';
      }
      if (live.loud != null) { box.querySelector('.sl-sound').classList.remove('sl-sound-wait'); draw(box, live); }       // a new text comes alone, just before the numbers
    },
    parts: { pairs: pairs, bursts: bursts, strays: strays, tones: tones, works: works },
  };
  if (typeof SH !== 'undefined' && SH.controlTests) SH.controlTests.labTest(test);
  if (typeof module !== 'undefined' && module.exports) module.exports = test;
})();
