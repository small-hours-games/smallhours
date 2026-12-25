// The live show in the TV lobby: when a song with a beat map starts, the lobby opens up around a
// full-screen 3D stage (lobby-stage.js), the cast performs to the beat and the words are shown
// as they are sung (lobby-lyrics.js). It ends when the song does, when the sound is muted, or
// when a game starts.
//
// Timing comes from public/shows/*.json (made by scripts/song-beatmap.py): the real time of
// every beat, because the song drifts from about 118 to 123 BPM. The clock is the audio itself.

var LOBBY_SHOWS = {
  // file name in music/lobby  ->  beat map, words, and the second the Board Crash starts
  'Looks-good-to-me-remix.mp3': { map: '/shows/looks-good-to-me.json', lyrics: '/shows/looks-good-to-me.lyrics.json', crashAt: 207 },
};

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
    t: t, i: i, phase: phase, beatLen: len, bar: bar, beatInBar: beatInBar,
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
 * the hit and out of the screen, then thrown back by the robots. from: { x, y } of the thrower.
 */
function crashCard(u, j, n, fall, from, stage) {
  var dir = j % 2 ? 1 : -1, t = u - (stage.CRASH.hit + (j % 6) * 0.05), back = u - stage.cardBack(j, n);
  if (t < 0 || back >= 0.55) return null;
  if (back < 0) {
    var y = -420 * t + 1300 * t * t;
    return y > fall ? { x: 0, y: fall, rot: 0, op: 0 } : { x: dir * (90 + 26 * (j % 5)) * t, y: y, rot: dir * (150 + 40 * (j % 4)) * t, op: 1 };
  }
  var k = back / 0.55, e = 1 + 2.70158 * Math.pow(k - 1, 3) + 1.70158 * Math.pow(k - 1, 2);
  return { x: from.x * (1 - e), y: from.y * (1 - e) - 60 * Math.sin(Math.PI * k), rot: dir * 25 * (1 - k), op: Math.min(1, k * 4) };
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
  var frame = { talk: {} }, bubbles = {}, spot = { x: 0, y: 0 }, thrower = { x: 0, y: 0 }, thrown = false, boardBox = null;

  var root = document.createElement('div');
  root.className = 'lobby-show';
  root.setAttribute('aria-hidden', 'true');
  var stageEl = document.createElement('div');
  stageEl.className = 'lobby-show-stage';
  root.append(stageEl);
  var lyricsEl = document.createElement('div');
  lyricsEl.className = 'lobby-lyrics';
  lyricsEl.setAttribute('aria-hidden', 'true');
  var talkEl = document.createElement('div');
  talkEl.className = 'lobby-show-talk';
  talkEl.setAttribute('aria-hidden', 'true');
  document.body.prepend(root);
  document.body.append(lyricsEl, talkEl);
  var lyrics = words.create(lyricsEl);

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
        return { map: r[0], lines: (r[1] && r[1].lines) || [], crashAt: show.crashAt };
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
      clock.reset();
      hint = -1; lastNow = 0;
      if (!raf) raf = requestAnimationFrame(tick);
      if (noStage || stage || !SH.loadThree || !SH.stage3d || !SH.toon) return;
      SH.loadThree().then(function (THREE) {
        if (mine !== turn || !running || stage) return;
        var made = stage = stageApi.create(THREE, stageEl);
        // Only a context the TV took away: closing a stage gives its own back, with the same event.
        made.renderer.domElement.addEventListener('webglcontextlost', function () { if (stage === made) { noStage = true; dropStage(); } });
        document.body.classList.add('lobby-live');           // the lobby makes room for the stage
        placeWords();
        if (opts.onStart) opts.onStart();
      }).catch(function (err) {
        // No 3D on this TV: the lobby stays as it is, with the words along the bottom.
        console.warn('[lobby-show] no 3D stage:', err && err.message);
        noStage = true;
        dropStage();
      });
    });
  }

  function dropStage() {
    if (stage) { var s = stage; stage = null; s.dispose(); }
    if (document.body.classList.contains('lobby-live')) {
      document.body.classList.remove('lobby-live', 'lobby-live-out', 'lobby-crash');
      if (opts.onStop) opts.onStop();
    }
  }
  function finish() {
    turn++;
    running = false; song = null; leaving = 0;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    lyrics.clear();
    talk([]);
    cardsHome();
    dropStage();
  }
  /** now: at once (a game starts); otherwise the stage fades out first. */
  function stop(now) {
    if (!running) return;
    if (now || !stage || !raf) { finish(); return; }
    if (!leaving) { leaving = performance.now(); document.body.classList.add('lobby-live-out'); lyrics.clear(); }
  }
  function check() {
    if (wanted()) { if (!running || leaving || name !== trackName()) { if (running) finish(); start(trackName()); } } else stop(document.body.classList.contains('in-game'));
  }

  function options() { return document.querySelectorAll('#hostVotes .lobby-game-option'); }
  // The board has two even rows, and the words stand just above it.
  function placeWords() {
    var n = options().length;
    document.documentElement.style.setProperty('--lobby-cols', n > 5 ? Math.ceil(n / 2) : Math.max(1, n));
    var board = document.querySelector('.vote-panel');
    if (board && stage) document.documentElement.style.setProperty('--lobby-shelf', Math.max(0, window.innerHeight - board.getBoundingClientRect().top) + 'px');
  }
  var watcher = typeof ResizeObserver === 'function' ? new ResizeObserver(placeWords) : null;
  if (watcher && document.querySelector('.vote-panel')) watcher.observe(document.querySelector('.vote-panel'));
  if (typeof MutationObserver === 'function' && document.getElementById('hostVotes')) new MutationObserver(placeWords).observe(document.getElementById('hostVotes'), { childList: true });
  window.addEventListener('resize', placeWords);
  var scale = 1;
  function cardsHome() {
    if (!thrown) return;
    thrown = false;
    boardBox = null;
    options().forEach(function (el) { el.style.transform = ''; el.style.opacity = ''; });
  }
  // The game cards fall off the board and come back; the list is drawn anew on every vote, so
  // they are looked up each frame, but only during these seconds.
  function crashBoard(u) {
    // Each card gets its own layer before it moves: repainting them all in every frame froze a TV for half a second.
    document.body.classList.toggle('lobby-crash', u != null && u > -4 && u < stageApi.CRASH.len && !reduced);
    if (u == null || u < stageApi.CRASH.hit || u > stageApi.CRASH.lastCard + 0.6 || reduced) { cardsHome(); return; }
    thrown = true;
    var list = options(), n = list.length;
    if (!boardBox || boardBox.length !== n) {
      scale = Number(getComputedStyle(document.documentElement).getPropertyValue('--host-scale')) || 1;
      boardBox = Array.prototype.map.call(list, function (el) { return { x: (el.offsetLeft + el.offsetWidth / 2) * scale, w: el.offsetWidth }; });
    }
    for (var j = 0; j < n; j++) {
      var who = j % 2 ? 'byte' : 'glitch', at = stage && stage.headOf(who, spot);
      thrower.x = at ? (at.x - window.innerWidth / 2) / scale * 0.8 : 0;
      thrower.y = -260;
      var c = crashCard(u, j, n, 700, thrower, stageApi);
      list[j].style.transform = c ? 'translate(' + c.x.toFixed(1) + 'px,' + c.y.toFixed(1) + 'px) rotate(' + c.rot.toFixed(1) + 'deg)' : '';
      list[j].style.opacity = c ? c.op.toFixed(2) : '';
    }
  }
  // Speech bubbles over the robots' heads, for what they say besides the song.
  function talk(lines) {
    var used = {};
    lines.forEach(function (line) {
      var at = stage && stage.headOf(line.who, spot);
      if (!at) return;
      used[line.who] = true;
      var b = bubbles[line.who];
      if (!b) { b = bubbles[line.who] = document.createElement('div'); b.className = 'lobby-show-bubble'; talkEl.append(b); }
      if (b.textContent !== line.text) b.textContent = line.text;
      b.style.transform = 'translate(' + at.x.toFixed(0) + 'px,' + (at.y - 10).toFixed(0) + 'px) translate(-50%, -100%)';
      b.classList.add('on');
    });
    Object.keys(bubbles).forEach(function (k) { if (!used[k]) bubbles[k].classList.remove('on'); });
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
    var line = leaving ? null : words.lineAt(song.lines, t);
    lyrics.update(line, t);
    if (stage) {
      var u = song.crashAt != null ? t - song.crashAt : null;
      if (u != null && (u < -stageApi.CRASH.pre || u >= stageApi.CRASH.len)) u = null;
      frame.talk = {};
      if (line) frame.talk[line.who] = true;
      var open = words.mouthAt(line, t);
      frame.mouth = line && (line.who === 'singer' || line.who === 'all') ? open : 0;
      frame.wordHit = open;
      frame.loc = loc; frame.ms = ms; frame.dt = Math.min(0.05, Math.max(0.001, ms / 1000)); frame.no = ++no;
      frame.reduced = reduced; frame.crashAt = leaving ? null : u;
      stage.render(frame);
      crashBoard(frame.crashAt);
      talk(frame.crashAt == null ? [] : LOBBY_CRASH_TALK.filter(function (l) { return u >= l.at && u < l.at + l.len; }));
    }
    raf = requestAnimationFrame(tick);
  }

  ['playing', 'pause', 'emptied'].forEach(function (e) { audio.addEventListener(e, check); });
  audio.addEventListener('ended', function () { stop(); });
  audio.addEventListener('seeked', function () { hint = -1; clock.reset(); });

  return {
    setMuted: function (value) { muted = !!value; check(); },
    stop: function () { stop(true); },
    state: function () { return { running: running, track: trackName(), stage: !!stage, pixels: stage ? stage.pixels() : 0, leaving: !!leaving }; },
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { songBeatIndex: songBeatIndex, songLocate: songLocate, LOBBY_SHOWS: LOBBY_SHOWS, LOBBY_CRASH_TALK: LOBBY_CRASH_TALK, createSongClock: createSongClock, crashCard: crashCard, createLobbyShow: createLobbyShow };
}
