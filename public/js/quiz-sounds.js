// The quiz show's sounds on the TV speakers, made by scripts/quiz-sounds.py.
//
//   SH.quizSound('lock');     // never throws; an unknown name is silent
//   SH.quizSound.load();      // fetch the files now, so that the first sound is not late
//
// They go through `audio` in card-sounds.js: the same sound context, limiter and mute (host.html
// swaps audio.play for an empty function). A page without it, such as a phone, stays silent.
// The files are fetched when a quiz first asks, not on every TV page.
(function() {
  // [pitch, level] as in CARD_SOUNDS, and the least ms between two of the same: twenty players may answer at once.
  var SOUNDS = {
    lock: [0.05, 0.15, 120], tick: [0.01, 0.05, 200], pop: [0.12, 0.15, 90],
    points: [0, 0.05, 150], climb: [0, 0.05, 200], freeze: [0, 0.05, 200],
    drum: [0, 0.05, 500], wrong: [0, 0, 300], right: [0, 0, 500], streak: [0, 0, 500],
    final: [0, 0, 1000], podium: [0, 0, 300], winner: [0, 0, 1000],
  };
  var BIG = ['quiz:right', 'quiz:streak', 'quiz:final', 'quiz:winner'];   // not cut off for a small one, and at most once a second
  var LATE = 250;     // ms; a first sound that loads later than this is left out
  var TRIES = 3;      // per file
  var tried = {}, last = {};
  var pending = {};   // name -> promise, while its file is on the way

  function sounds() { return typeof audio === 'undefined' ? null : audio; }

  function fetchOne(a, name) {
    var key = 'quiz:' + name;
    if (a.buffers[key] || pending[name] || tried[name] >= TRIES) return;
    tried[name] = (tried[name] || 0) + 1;
    pending[name] = fetch('/quiz/sounds/' + name + '.wav')
      .then(function(res) { if (res.ok === false) throw new Error('no file'); return res.arrayBuffer(); })
      .then(function(buf) { return a.ctx.decodeAudioData(buf); })
      .then(function(decoded) { a.buffers[key] = decoded; })
      .catch(function() { /* the next request tries again */ })
      .then(function() { delete pending[name]; });
  }

  function load() {
    try {
      var a = sounds();
      if (!a) return;
      if (!a.ctx) a.init();     // first: init fetches every name in CARD_SOUNDS, and these are not cards
      Object.keys(SOUNDS).forEach(function(name) { CARD_SOUNDS['quiz:' + name] = SOUNDS[name]; });
      BIG.forEach(function(key) { if (CARD_SOUND_BIG.indexOf(key) < 0) CARD_SOUND_BIG.push(key); });
      Object.keys(SOUNDS).forEach(function(name) { fetchOne(a, name); });
    } catch (e) { /* no Web Audio */ }
  }

  function play(name) {
    try {
      var a = sounds();
      if (!a || !Object.prototype.hasOwnProperty.call(SOUNDS, name)) return;
      var now = Date.now(), key = 'quiz:' + name;
      if (now - last[name] < SOUNDS[name][2]) return;
      last[name] = now;
      if (a.buffers[key]) { a.play(key); return; }
      load();
      if (!pending[name]) return;
      // Only its own file: a slow one must not hold up another sound.
      pending[name].then(function() { if (Date.now() - now < LATE && a.buffers[key]) a.play(key); }).catch(function() {});
    } catch (e) { /* a sound never stops the game */ }
  }

  window.SH = window.SH || {};
  SH.quizSound = play;
  SH.quizSound.load = function() { load(); };
})();
