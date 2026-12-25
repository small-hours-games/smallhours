// The live show in the TV lobby: when a song with a beat map starts, the top bar opens up into a
// 3D stage (lobby-stage.js), the singer and the robots perform to the beat and the words are shown
// in bubbles on whoever sings them (lobby-lyrics.js). The lobby below stays as it is. It ends when the song does, when the sound is muted, or
// when a game starts.
//
// Timing comes from public/shows/*.json (made by scripts/song-beatmap.py): the real time of
// every beat, because the song drifts from about 118 to 123 BPM. The clock is the audio itself.

var LOBBY_SHOWS = {
  // file name in music/lobby  ->  beat map, words, and the second the Board Crash starts
  'Looks-good-to-me-remix.mp3': { map: '/shows/looks-good-to-me.json', lyrics: '/shows/looks-good-to-me.lyrics.json', crashAt: 207 },
  // Only the robots, dancing next to the logo (robot-dance.js).
  'LGTM-remix.mp3': { map: '/shows/lgtm-remix.json' },
};

// Turbo's picture: pixels, and how high it is in the page before scaling (CSS px).
var ROCKET = { w: 336, h: 420, css: 210 };

// What the robots say in the Board Crash that is not in the song. at: seconds after its cue.
var LOBBY_CRASH_TALK = [
  { who: 'glitch', at: 11.4, len: 1.7, text: 'R-r-rebuilding… 40%!' },
  { who: 'byte', at: 13.3, len: 2.2, text: 'Ah, a fascinating stacking problem.' },
];

/** Index of the beat at or before t (−1 before the first beat). Pure; for tests. */
function songBeatIndex(beats, t, hint) {
  var n = beats.length;
  var i = hint != null && hint >= -1 && hint < n ? hint : -1;
  // Usually a step or two from last frame; fall back to a binary search on seeks.
  if (i >= -1 && i < n && (i < 0 || beats[i] <= t) && (i + 1 >= n || beats[i + 1] > t)) return i;
  if (i + 1 < n && beats[i + 1] <= t && (i + 2 >= n || beats[i + 2] > t)) return i + 1;
  var lo = 0, hi = n - 1;
  if (t < beats[0]) return -1;
  while (lo < hi) {
    var mid = (lo + hi + 1) >> 1;
    if (beats[mid] <= t) lo = mid; else hi = mid - 1;
  }
  return lo;
}

/**
 * Where the song is at time t: beat, phase within it, bar, section kind and energy,
 * and the show phase (intro / fall / dance / outro). Pure; for tests.
 */
function songLocate(map, t, hint) {
  var beats = map.beats;
  var n = beats.length;
  var i = songBeatIndex(beats, t, hint);
  var start = i < 0 ? 0 : beats[i];
  var next = i + 1 < n ? beats[i + 1] : start + (n > 1 ? beats[n - 1] - beats[n - 2] : 0.5);
  if (i < 0) { next = beats[0]; start = next - (beats[1] - beats[0]); }
  var len = Math.max(0.05, next - start);
  var phase = Math.max(0, Math.min(0.9999, (t - start) / len));
  var rel = i - (map.firstBar || 0);
  var bar = Math.floor(rel / 4);
  var beatInBar = ((rel % 4) + 4) % 4;
  var kind = map.bars.charAt(bar) || 'b';
  var nextKind = map.bars.charAt(bar + 1) || '';
  var energy = (Number(map.energy.charAt(bar)) || 0) / 9;
  var fallStart = beats[Math.max(0, map.dropBeat - 1)];
  // How hard this beat hits (0-1), measured from the song: kick and snare on the beat,
  // hi-hat on the off-beat. Maps without them count every beat as a full hit.
  var dig = function (str, k, dflt) { var c = str ? str.charAt(k) : ''; return c ? Number(c) / 9 : dflt; };
  var igniteTime = map.igniteTime != null ? map.igniteTime : map.dropTime;
  var lastBeat = beats[n - 1];
  var stage = t < fallStart ? 'intro' : t < map.dropTime ? 'fall' : t < lastBeat ? 'dance' : 'outro';
  return {
    t: t, i: i, phase: phase, beatLen: len, bar: bar, beatInBar: beatInBar, bars: map.bars,
    landBar: Math.floor((map.dropBeat - (map.firstBar || 0)) / 4),
    kind: kind, nextKind: nextKind, energy: energy, stage: stage,
    // The last bar before a drop (and before her landing) builds up to it.
    riser: kind !== 'd' && (nextKind === 'd' || bar + 1 === Math.floor((map.dropBeat - (map.firstBar || 0)) / 4)),
    // A drop that follows a quieter bar opens with a spin.
    sectionStart: kind === 'd' && bar > 0 && map.bars.charAt(bar - 1) !== 'd' && beatInBar === 0 &&
      bar !== Math.floor((map.dropBeat - (map.firstBar || 0)) / 4),
    sinceDrop: t - map.dropTime,
    kick: dig(map.kick, i, 1), snare: dig(map.snare, i, 0.5), offbeat: dig(map.offbeat, i, 0.5),
    nextKick: dig(map.kick, i + 1, 1),
    // The fire stays dark until the big drop.
    ignited: t >= igniteTime, sinceIgnite: t - igniteTime,
    fallProgress: stage === 'fall' ? (t - fallStart) / Math.max(0.05, map.dropTime - fallStart) : stage === 'intro' ? 0 : 1,
  };
}

/**
 * A steady song clock. audio.currentTime moves in steps on many TVs; this one runs on the
 * frame clock and is pulled gently toward it. delay: seconds the TV's sound lags the picture.
 */
function createSongClock(audio) {
  var last = -1, lastAt = 0, base = 0, baseAt = 0;
  return {
    reset: function () { last = -1; baseAt = 0; },
    now: function (now, delay) {
      var ct = audio.currentTime, rate = audio.paused ? 0 : audio.playbackRate || 1;
      if (ct !== last) { last = ct; lastAt = now; }
      var measured = ct + Math.min(0.3, (now - lastAt) / 1000) * rate;
      var predicted = base + (now - baseAt) / 1000 * rate;
      base = !baseAt || Math.abs(measured - predicted) > 0.08 ? measured : predicted + (measured - predicted) * 0.06;
      baseAt = now;
      return base - delay;
    },
  };
}

/**
 * Where game card j of n is during the crash, in px from its own place: knocked off the board at
 * by Turbo as it ploughs past, out of the screen, then thrown back by the robots. from: { x, y } of the thrower.
 */
function crashCard(u, j, n, fall, from, stage) {
  var dir = j % 2 ? 1 : -1, t = u - stage.cardHit(j, n), back = u - stage.cardBack(j, n);
  if (t < 0 || back >= 0.55) return null;
  if (back < 0) {
    var y = -520 * t + 1500 * t * t;
    return y > fall ? { x: 0, y: fall, rot: 0, op: 0 } : { x: dir * (260 + 60 * (j % 3)) * t, y: y, rot: dir * (170 + 50 * (j % 4)) * t, op: 1 };
  }
  var k = back / 0.55, e = 1 + 2.70158 * Math.pow(k - 1, 3) + 1.70158 * Math.pow(k - 1, 2);
  return { x: from.x * (1 - e), y: from.y * (1 - e) - 60 * Math.sin(Math.PI * k), rot: dir * 25 * (1 - k), op: Math.min(1, k * 4) };
}

/**
 * Turbo's flight over the page in the crash: out of the bar, a loop down the right side, and nose
 * first through the game board; it lies there smoking and then sputters home. Pure; for tests.
 * box: { sx, sy, size (Turbo in the bar), w, h (the screen), cx, top, bottom (the board) }, in px.
 * Returns { x, y, size, rot (degrees, 0 nose up), burn 0..1, smoke 0..1 }, or null when it is on stage.
 */
function rocketAt(u, box, stage) {
  var C = stage.CRASH, big = Math.min(box.h * 0.31, (box.bottom - box.top) * 0.5), low = box.bottom - big * 0.42, end = C.hit + C.through;
  if (u < C.off || u >= C.home) return null;
  if (u >= end) {
    // Upside down at the bottom of the board, rocking, then home in an arc.
    var v = u - end, rest = { x: box.cx + box.w * 0.03, y: low - Math.abs(Math.sin(Math.min(1, v / 0.9) * Math.PI * 2)) * 50 * Math.max(0, 1 - v / 0.9), rot: 205 - 9 * Math.sin(v * 5) * Math.exp(-v * 0.8), size: big };
    var k = Math.max(0, (u - (C.home - 1.4)) / 1.4), e = k * k * (3 - 2 * k);
    return {
      x: rest.x + (box.sx - rest.x) * e + 14 * Math.sin(u * 31) * Math.sin(Math.PI * k), y: rest.y + (box.sy - rest.y) * e, size: rest.size + (box.size - rest.size) * e,
      rot: rest.rot + (360 - rest.rot) * Math.min(1, e * 1.6), burn: k > 0 && k < 0.95 ? 0.45 + 0.4 * Math.abs(Math.sin(u * 23)) : 0, smoke: k > 0 ? 1 : 0.5,
    };
  }
  var keys = [[C.off, box.sx, box.sy, box.size], [-0.9, box.sx + 20, box.sy - box.size * 0.3, box.size * 1.1], [-0.45, box.w * 0.82, box.h * 0.36, big * 0.75], [-0.1, box.w * 0.84, box.h * 0.7, big * 0.95],
    [0.2, box.w * 0.7, box.h * 0.66, big], [0.55, box.cx + box.w * 0.05, box.sy + 20, big * 0.9], [C.hit, box.cx, box.top + 10, big], [end, box.cx + box.w * 0.03, low, big]];
  function at(t, dim) {
    var i = 0;
    while (i < keys.length - 2 && t >= keys[i + 1][0]) i += 1;
    var a = keys[i], b = keys[i + 1], span = b[0] - a[0], q = Math.min(1, Math.max(0, (t - a[0]) / span));
    function slope(n) { var p = keys[Math.max(0, n - 1)], m = keys[Math.min(keys.length - 1, n + 1)]; return (m[dim] - p[dim]) / (m[0] - p[0]); }
    var q2 = q * q, q3 = q2 * q;
    return (2 * q3 - 3 * q2 + 1) * a[dim] + (q3 - 2 * q2 + q) * span * slope(i) + (3 * q2 - 2 * q3) * b[dim] + (q3 - q2) * span * slope(i + 1);
  }
  var x = at(u, 1), y = at(u, 2), was = Math.max(C.off, u - 0.03), next = was + 0.03;
  var heading = Math.atan2(at(next, 1) - at(was, 1), at(was, 2) - at(next, 2)) * 180 / Math.PI;
  if (heading < 0) heading += 360;
  return { x: x, y: y, size: at(u, 3), rot: heading * Math.min(1, (u - C.off) / 0.3), burn: 0.8 + 0.2 * Math.sin(u * 40), smoke: 1 };
}

/**
 * opts: audio, delayMs() (how much later the TV's sound is), onStart/onStop, shows, fetch.
 * Returns { setMuted(bool), stop(now), state() }.
 */
function createLobbyShow(opts) {
  var audio = opts.audio, shows = opts.shows || LOBBY_SHOWS;
  var doFetch = opts.fetch || (typeof fetch === 'function' ? fetch.bind(window) : null);
  var stageApi = SH.lobbyStage, words = SH.lobbyLyrics;
  var reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var clock = createSongClock(audio);
  var data = {}, song = null, name = '', running = false, muted = false, turn = 0;
  var stage = null, noStage = false, raf = 0, lastNow = 0, no = 0, hint = -1, leaving = 0;
  var frame = { talk: {} }, lips = {}, spot = { x: 0, y: 0 }, thrower = { x: 0, y: 0 }, thrown = false, boardBox = null;

  var root = document.createElement('div');
  root.className = 'lobby-show';
  root.setAttribute('aria-hidden', 'true');
  var stageEl = document.createElement('div');
  stageEl.className = 'lobby-show-stage';
  root.append(stageEl);
  var lyricsEl = document.createElement('div');
  lyricsEl.className = 'lobby-lyrics';
  lyricsEl.setAttribute('aria-hidden', 'true');
  (document.querySelector('.studio-header') || document.body).prepend(root);
  document.body.append(lyricsEl);
  var lyrics = words.create(lyricsEl);
  function piece(cls, tag) { var e = document.createElement(tag || 'div'); e.className = cls; return e; }
  // Turbo as a picture that can leave the bar, its flame, and the smoke it trails.
  var flight = piece('lobby-flight'), rocket = piece('lobby-rocket'), picture = piece('lobby-rocket-body', 'canvas'), flame = piece('lobby-rocket-flame'), puffs = [];
  picture.width = ROCKET.w; picture.height = ROCKET.h;
  flight.setAttribute('aria-hidden', 'true');
  for (var pf = 0; pf < 9; pf++) { puffs.push({ el: piece('lobby-puff'), age: 9, x: 0, y: 0, size: 1 }); flight.append(puffs[pf].el); }
  rocket.append(flame, picture);
  flight.append(rocket);

  function trackName() {
    var src = audio.currentSrc || audio.getAttribute('src') || '';
    try { src = decodeURIComponent(src.split('?')[0]); } catch (_) { /* keep raw */ }
    return src.slice(src.lastIndexOf('/') + 1);
  }
  function getJson(url) { return url ? doFetch(url).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }) : Promise.resolve(null); }
  function load(file) {
    var show = shows[file];
    if (!data[file]) {
      data[file] = Promise.all([getJson(show.map), getJson(show.lyrics)]).then(function (r) {
        if (!r[0] || !r[0].beats || r[0].beats.length < 9) { delete data[file]; return null; }
        return { map: r[0], lines: (r[1] && r[1].lines) || [], mouth: (r[1] && r[1].mouth) || null, crashAt: show.crashAt };
      });
    }
    return data[file];
  }
  function wanted() { return !audio.paused && !muted && !!shows[trackName()] && !document.body.classList.contains('in-game'); }

  function start(file) {
    var mine = ++turn;
    running = true;
    name = file;
    leaving = 0;
    load(file).then(function (loaded) {
      if (mine !== turn) return;
      if (!loaded || !wanted()) { running = false; return; }
      song = loaded;
      document.body.classList.add('lobby-duel-rest');      // no new card duel (mascot-duel.js)
      clock.reset();
      hint = -1; lastNow = 0;
      if (!raf) raf = requestAnimationFrame(tick);
      if (noStage || stage || !SH.loadThree || !SH.stage3d || !SH.toon) return;
      Promise.all([SH.loadThree(), duelOver()]).then(function (got) {
        var THREE = got[0];
        if (mine !== turn || !running || stage) return;
        var small = !!song.map.drops, made = stage = stageApi.create(THREE, stageEl, small ? { dance: song.map } : { map: song.map });
        // Only a context the TV took away: closing a stage gives its own back, with the same event.
        made.renderer.domElement.addEventListener('webglcontextlost', function () { if (stage === made) { noStage = true; dropStage(); } });
        prepare(made, small);
      }).catch(function (err) {
        // No 3D on this TV: the lobby stays as it is, with the words along the bottom.
        console.warn('[lobby-show] no 3D stage:', err && err.message);
        noStage = true;
        dropStage();
      });
    });
  }

  // The small show: a lower bar, with the robots next to the logo. It opens for the first drop, and the
  // time until then is used to get everything ready bit by bit. Opening only moves layers that are
  // already there (lobby-show.css): laying the lobby out again cost a TV half a second of late frames.
  var OPEN = 0.4, ready = false, open = false;
  /** Each step stops the page for a moment, which nobody sees in a lobby at rest: a card duel plays on first. */
  function duelOver() {
    return new Promise(function (done) {
      (function look() {
        var left = song ? firstDrop() - clock.now(performance.now(), 0) : 0;
        var duel = document.querySelector('.mascot-duel-stage');
        if (left < 6 || !duel || !duel.classList.contains('is-active')) done(); else setTimeout(look, 250);
      })();
    });
  }
  function firstDrop() { return song.map.drops ? song.map.drops[0].jump : song.map.dropTime; }
  function prepare(made, small) {
    var steps = (made.steps || []).slice();
    if (small) { document.body.classList.add('lobby-small-ready'); measure(); }
    else steps.push(function () { made.portrait('turbo', picture); });
    (function next() {
      if (stage !== made) return;
      if (!steps.length) { ready = true; if (!small) openBig(); return; }
      // A breath in between, so that the lobby keeps moving; not when the drop is near or gone.
      var hurry = clock.now(performance.now(), 0) > firstDrop() - 5;
      Promise.resolve(steps.shift()()).then(function () { setTimeout(next, hurry ? 0 : 200); }).catch(function (err) {
        console.warn('[lobby-show] no 3D stage:', err && err.message);
        if (stage === made) { noStage = true; dropStage(); }
      });
    })();
  }
  function openBig() {
    document.body.append(flight);
    document.body.classList.add('lobby-live');           // the bar opens up
    if (opts.onStart) opts.onStart();
  }
  /** What the slide needs to know: where the logo ends, and how much the lobby shrinks to make room. */
  function measure() {
    var logo = document.querySelector('.studio-header .brand-logo'), view = document.getElementById('lobbyView'), bar = root.getBoundingClientRect();
    frame.logo = logo && bar.width ? (logo.getBoundingClientRect().right - bar.left) / bar.width : 0;
    var high = view ? view.offsetHeight * (Number(getComputedStyle(document.documentElement).getPropertyValue('--host-scale')) || 1) : 0;
    if (high) document.body.style.setProperty('--small-scale', (1 - Math.max(0, bar.height - 64) / high).toFixed(4));
  }
  window.addEventListener('resize', function () { if (document.body.classList.contains('lobby-small-ready')) measure(); });
  function openSmall() { open = true; document.body.classList.add('lobby-live-small'); }
  function show(loc, ms) {
    frame.talk = {}; frame.mouth = frame.wide = frame.wordHit = 0; frame.crashAt = null;
    frame.loc = loc; frame.ms = ms; frame.dt = Math.min(0.05, Math.max(0.001, ms / 1000)); frame.no = ++no; frame.reduced = reduced;
    stage.render(frame);
  }
  function dropStage() {
    ready = open = false;
    document.body.classList.remove('lobby-live-small', 'lobby-small-ready', 'lobby-duel-rest');
    land();
    if (flight.remove) flight.remove();
    lyricsEl.style.transform = lyricsEl.style.width = '';
    placed = null;
    if (stage) { var s = stage; stage = null; s.dispose(); }
    document.body.classList.remove('lobby-live-out');
    if (document.body.classList.contains('lobby-live')) {
      document.body.classList.remove('lobby-live', 'lobby-crash');
      if (opts.onStop) opts.onStop();
    }
  }
  function finish() {
    turn++;
    running = false; song = null; leaving = 0;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    lyrics.clear();
    cardsHome();
    dropStage();
  }
  /** now: at once (a game starts); otherwise the stage fades out first. */
  function stop(now) {
    if (!running) return;
    if (now || !stage || !raf) { finish(); return; }
    if (!leaving) { leaving = performance.now(); document.body.classList.remove('lobby-live-small'); document.body.classList.add('lobby-live-out'); lyrics.clear(); }
  }
  function check() {
    if (wanted()) { if (!running || leaving || name !== trackName()) { if (running) finish(); start(trackName()); } } else stop(document.body.classList.contains('in-game'));
  }

  function options() { return document.querySelectorAll('#hostVotes .lobby-game-option'); }
  var scale = 1, panel = null;
  function cardsHome() {
    if (!thrown) return;
    thrown = false;
    boardBox = null;
    options().forEach(function (el) { el.style.transform = ''; el.style.opacity = ''; });
    if (panel) panel.style.transform = '';
  }
  // The game cards fall off the board and come back; the list is drawn anew on every vote, so
  // they are looked up each frame, but only during these seconds.
  function crashBoard(u) {
    // Each card gets its own layer before it moves: repainting them all in every frame froze a TV for half a second.
    document.body.classList.toggle('lobby-crash', u != null && u > -4 && u < stageApi.CRASH.len && !reduced);
    if (u == null || u < stageApi.CRASH.hit || u > stageApi.CRASH.lastCard + 0.6 || reduced) { cardsHome(); return; }
    thrown = true;
    var list = options(), n = list.length, shake = Math.max(0, 1 - (u - stageApi.CRASH.hit) / 0.9);
    panel = document.querySelector('.vote-panel');
    if (panel) panel.style.transform = shake ? 'translate(' + (9 * shake * Math.sin(u * 61)).toFixed(1) + 'px,' + (7 * shake * Math.sin(u * 47)).toFixed(1) + 'px)' : '';
    if (!boardBox || boardBox.length !== n) {
      scale = Number(getComputedStyle(document.documentElement).getPropertyValue('--host-scale')) || 1;
      boardBox = Array.prototype.map.call(list, function (el) { return el.getBoundingClientRect().top / scale; });
    }
    for (var j = 0; j < n; j++) {
      var who = j % 2 ? 'byte' : 'glitch', at = stage && stage.headOf(who, spot);
      thrower.x = at ? (at.x - window.innerWidth / 2) / scale * 0.8 : 0;
      thrower.y = 40 - boardBox[j];     // from the robots in the bar, however far down the board the card is
      var c = crashCard(u, j, n, 700, thrower, stageApi);
      list[j].style.transform = c ? 'translate(' + c.x.toFixed(1) + 'px,' + c.y.toFixed(1) + 'px) rotate(' + c.rot.toFixed(1) + 'deg)' : '';
      list[j].style.opacity = c ? c.op.toFixed(2) : '';
    }
  }
  // Turbo over the page. Only transform and opacity change, on pieces that have their own layers.
  var flying = null, lastPuff = 0;
  function land() {
    flying = null;
    flight.classList.remove('on');
    puffs.forEach(function (p) { p.age = 9; p.el.style.opacity = 0; });
  }
  function fly(u, dt) {
    var C = stageApi.CRASH;
    if (u == null || reduced || u < C.off || u > C.home + 1) { if (flying) land(); return; }
    if (!flying) {
      var board = document.querySelector('.vote-panel'), at = stage.headOf('turbo', spot);
      if (!board || !at) return;
      var b = board.getBoundingClientRect(), size = 2.1 * stageApi.CAST.turbo.size * at.m;
      flying = { sx: at.x, sy: at.y + 0.5 * stageApi.CAST.turbo.size * at.m, size: size, w: window.innerWidth, h: window.innerHeight, cx: (b.left + b.right) / 2, top: b.top, bottom: b.bottom };
      flight.classList.add('on');
      lastPuff = u;
    }
    var r = flying.now = rocketAt(u, flying, stageApi);
    rocket.style.opacity = r ? 1 : 0;
    if (r) {
      rocket.style.transform = 'translate(' + r.x.toFixed(1) + 'px,' + r.y.toFixed(1) + 'px) rotate(' + r.rot.toFixed(1) + 'deg) scale(' + (r.size / ROCKET.css).toFixed(3) + ')';
      flame.style.transform = 'scale(' + (0.7 + 0.3 * r.burn).toFixed(2) + ',' + r.burn.toFixed(2) + ')';
      if (u - lastPuff > (r.burn ? 0.07 : 0.32) && r.smoke) {
        lastPuff = u;
        var p = puffs.reduce(function (a, c) { return c.age > a.age ? c : a; }), a = r.rot * Math.PI / 180, tail = r.burn ? r.size * 0.45 : 0;
        p.age = 0; p.x = r.x - Math.sin(a) * tail; p.y = r.y + Math.cos(a) * tail; p.size = r.size / 150;
      }
    }
    puffs.forEach(function (p) {
      if (p.age > 1) { if (p.age < 9) { p.age = 9; p.el.style.opacity = 0; } return; }
      p.age += dt * 1.25;
      p.el.style.opacity = Math.max(0, 0.75 * (1 - p.age)).toFixed(2);
      p.el.style.transform = 'translate(' + p.x.toFixed(0) + 'px,' + (p.y - 34 * p.age).toFixed(0) + 'px) scale(' + (p.size * (0.5 + 1.1 * p.age)).toFixed(2) + ')';
    });
  }

  // The words hang on whoever sings: beside the singer's mouth, over a robot's head. The bubble
  // goes along sideways but not up and down, so it can be read while she jumps.
  var placed = null, room = null;
  function hang(line, dt) {
    if (!line) { placed = null; return; }
    var solo = line.who === 'singer' || line.who === 'all', her = stage.headOf('singer', spot), herX = her.x, herR = her.r, x, y, tail;
    if (!placed || placed.line !== line) {
      lyricsEl.classList.toggle('over', !solo);
      // A line that breaks leaves its box as wide as it may be: pull it in to the words.
      lyricsEl.style.width = '';
      lyricsEl.style.width = Math.ceil(lyrics.words.getBoundingClientRect().width + 29) + 'px';
      placed = { line: line, w: lyricsEl.offsetWidth, h: lyricsEl.offsetHeight, x: null, tail: null };
      if (!room || room.w !== window.innerWidth) room = { w: window.innerWidth, bar: (document.querySelector('.studio-header') || lyricsEl).getBoundingClientRect().height };
    }
    if (line.who === 'turbo' && flying && flying.now) {       // it talks from wherever it has crashed
      x = flying.now.x - placed.w / 2; tail = placed.w / 2;
      y = flying.now.y - flying.now.size * 0.5 - placed.h;
    } else if (solo) {
      x = herX + herR + 16;
      y = Math.max(5, room.bar * 0.36 - placed.h / 2);
      tail = room.bar * 0.36 - y;
    } else {
      var at = stage.headOf(line.who, spot), left = at.x < herX;
      tail = at.x;
      x = at.x - placed.w / 2;
      x = left ? Math.min(x, room.w / 2 - 128 - placed.w) : Math.max(x, room.w / 2 + 128);
      y = Math.max(5, at.y - at.r * 1.5 - placed.h);
      tail = Math.max(20, Math.min(placed.w - 20, tail - x));
    }
    placed.x = placed.x == null ? x : placed.x + (x - placed.x) * Math.min(1, dt * 9);
    lyricsEl.style.transform = 'translate(' + placed.x.toFixed(1) + 'px,' + y.toFixed(1) + 'px)';
    if (placed.tail == null || Math.abs(tail - placed.tail) > 4) {
      placed.tail = tail;
      lyrics.tail.style.transform = (solo ? 'translate(-6px,' + (tail - 7).toFixed(0) + 'px)' : 'translate(' + (tail - 7).toFixed(0) + 'px,' + (placed.h - 8) + 'px)') + ' rotate(45deg)';
    }
  }

  // What the robots say between the sung lines of the crash, as lines of their own.
  function asides(of) {
    return of.asides || (of.asides = LOBBY_CRASH_TALK.map(function (l) {
      var from = of.crashAt + l.at, parts = l.text.split(' ');
      return { who: l.who, words: parts.map(function (w, i) { return [from + i * 0.6 * l.len / parts.length, w]; }), end: from + l.len };
    }));
  }

  function tick(now) {
    raf = 0;
    if (!running || !song) return;
    if (document.body.classList.contains('in-game')) { finish(); return; }
    if (leaving && now - leaving > 700) { finish(); return; }
    var ms = lastNow ? now - lastNow : 16.7;
    lastNow = now;
    var t = clock.now(now, opts.delayMs ? opts.delayMs() / 1000 : 0);
    var loc = songLocate(song.map, t, hint);
    hint = loc.i;
    if (song.map.drops) {
      if (stage && ready) {
        if (!open && !leaving && t >= song.map.drops[0].jump - OPEN) openSmall();
        if (open) show(loc, ms);
      }
      raf = requestAnimationFrame(tick);
      return;
    }
    var u = song.crashAt != null ? t - song.crashAt : null;
    if (u != null && (u < -stageApi.CRASH.pre || u >= stageApi.CRASH.len)) u = null;
    var line = leaving ? null : words.lineAt(song.lines, t) || (u != null && stage && ready && !reduced ? words.lineAt(asides(song), t) : null);
    lyrics.update(line, t);
    if (stage && ready) {
      frame.talk = {};
      if (line) frame.talk[line.who] = true;
      words.lipsAt(line, t, song.mouth, lips);
      frame.mouth = line && (line.who === 'singer' || line.who === 'all') ? lips.open : 0;
      frame.wide = lips.wide;
      frame.wordHit = lips.open;
      frame.loc = loc; frame.ms = ms; frame.dt = Math.min(0.05, Math.max(0.001, ms / 1000)); frame.no = ++no;
      frame.reduced = reduced; frame.crashAt = leaving ? null : u;
      stage.render(frame);
      hang(line, frame.dt);
      fly(frame.crashAt, frame.dt);
      crashBoard(frame.crashAt);
    }
    raf = requestAnimationFrame(tick);
  }

  ['playing', 'pause', 'emptied'].forEach(function (e) { audio.addEventListener(e, check); });
  audio.addEventListener('ended', function () { stop(); });
  audio.addEventListener('seeked', function () { hint = -1; clock.reset(); });

  return {
    setMuted: function (value) { muted = !!value; check(); },
    stop: function () { stop(true); },
    state: function () { return { running: running, track: trackName(), stage: !!stage, open: open, pixels: stage ? stage.pixels() : 0, leaving: !!leaving }; },
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { songBeatIndex: songBeatIndex, songLocate: songLocate, LOBBY_SHOWS: LOBBY_SHOWS, LOBBY_CRASH_TALK: LOBBY_CRASH_TALK, createSongClock: createSongClock, crashCard: crashCard, rocketAt: rocketAt, createLobbyShow: createLobbyShow };
}
