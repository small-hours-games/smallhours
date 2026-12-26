// Card sounds on the TV speakers. Plain browser script exposing the global `audio`.
//
//   audio.play('place');   // a name without a file is silent
//
// draw, place, deck_redraw and win are recordings; the rest is made by scripts/card-sounds.py.
// Mute lives in host.html: it swaps audio.play for an empty function and puts this one back.

// How much a sound may differ each time, so repeats do not sound like a machine:
// [pitch, level], 0.05 = up to 5 % either way. Sounds with a tune keep their pitch.
var CARD_SOUNDS = {
  draw: [0.05, 0.15], place: [0.05, 0.15], deck_redraw: [0.03, 0.1], win: [0, 0],
  deal: [0.07, 0.2], flip: [0.06, 0.15], shuffle: [0.03, 0.1],
  chip: [0.06, 0.2], chips: [0.05, 0.15], burn: [0.04, 0.1], knock: [0.03, 0.1],
  allin: [0, 0], bigwin: [0, 0], turn: [0, 0.1],
};
var CARD_SOUND_BIG = ['win', 'bigwin', 'allin', 'burn', 'knock'];   // never cut off for a small one

// Web Audio singleton — host display only (TV speakers)
var audio = {
  ctx: null,
  out: null,
  buffers: {},
  voices: [],        // what sounds now, oldest first
  last: {},          // name -> when it last started
  MOST: 6,           // sounds at once
  GAP: 0.03,         // s; the same sound again sooner than this is one sound, not two
  BIG_GAP: 1,        // s; the same for a big one: the moment and the ending may both ask for it
  init: function() {
    if (this.ctx) return;
    this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.out = this._limiter();
    var self = this;
    Object.keys(CARD_SOUNDS).forEach(function(name) { self._load(name); });
  },
  // Straight up to half of full scale, so one sound alone is untouched, then it bends and can
  // never clip. Not a DynamicsCompressor: that one lifts everything quiet by several dB.
  _limiter: function() {
    var curve = new Float32Array(2049);
    for (var i = 0; i < curve.length; i++) {
      var x = i / 1024 - 1, a = Math.abs(x);
      curve[i] = a <= 0.5 ? x : (x < 0 ? -1 : 1) * (0.5 + 0.4 * Math.tanh((a - 0.5) / 0.4));
    }
    var node = this.ctx.createWaveShaper();
    node.curve = curve;
    node.connect(this.ctx.destination);
    return node;
  },
  _load: function(name) {
    var self = this;
    fetch('/cards/sounds/' + name + '.wav')
      .then(function(res) { return res.arrayBuffer(); })
      .then(function(buf) { return self.ctx.decodeAudioData(buf); })
      .then(function(decoded) { self.buffers[name] = decoded; })
      .catch(function(e) { console.warn('Sound load failed:', name, e); });
  },
  // The story that host.html reads aloud, or the browser's own voice.
  _voiceOver: function() {
    if (typeof storyAudio !== 'undefined' && storyAudio && !storyAudio.paused && !storyAudio.ended) return true;
    return typeof speechSynthesis !== 'undefined' && !!speechSynthesis.speaking;
  },
  // Room for one more: the oldest small sound fades out. False when only big ones play.
  _room: function() {
    if (this.voices.length < this.MOST) return true;
    var old = this.voices.find(function(v) { return CARD_SOUND_BIG.indexOf(v.name) < 0; });
    if (!old) return false;
    this.voices.splice(this.voices.indexOf(old), 1);
    old.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.006);
    old.src.stop(this.ctx.currentTime + 0.04);
    return true;
  },
  play: function(name) {
    // The TV app needs no touch before sound, and often gets none: start here, or it stays silent.
    if (!this.ctx) { try { this.init(); } catch (e) { /* no Web Audio */ } }
    if (!this.ctx || !this.buffers[name]) return;
    // Asleep until somebody touches the page. Sounds started now would all come at once then.
    if (this.ctx.state === 'suspended') { this.ctx.resume().catch(function() {}); return; }
    var now = this.ctx.currentTime, self = this;
    if (now - this.last[name] < (CARD_SOUND_BIG.indexOf(name) < 0 ? this.GAP : this.BIG_GAP) || !this._room()) return;
    this.last[name] = now;
    var vary = CARD_SOUNDS[name] || [0, 0];
    var src = this.ctx.createBufferSource(), gain = this.ctx.createGain();
    var voice = { name: name, src: src, gain: gain };
    src.buffer = this.buffers[name];
    src.playbackRate.value = 1 + (Math.random() * 2 - 1) * vary[0];
    gain.gain.value = (1 + (Math.random() * 2 - 1) * vary[1]) * (this._voiceOver() ? 0.4 : 1);
    src.connect(gain);
    gain.connect(this.out);
    this.voices.push(voice);
    src.onended = function() {
      var i = self.voices.indexOf(voice);
      if (i >= 0) self.voices.splice(i, 1);
      gain.disconnect();
    };
    src.start(0);
  }
};
