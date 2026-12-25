// The words of a lobby song on the TV: one line at a time in a fixed place, each word lighting
// up as it is sung. The words and their times are in public/shows/*.lyrics.json, made from a
// word-level transcription of the song's separated vocals.
// A line: { who, words: [[second, 'word'], ...], end }. who: 'singer', a robot, or 'all'.
(function () {
  'use strict';

  var LEAD = 0.25;   // a line appears just before its first word, so people can read along
  var NAMES = { nova: 'Nova-7', glitch: 'Glitch', byte: 'Prof. Byte', turbo: 'Turbo', all: 'Everybody' };

  /** The line to show at song second t, or null. Lines are in order and never overlap. */
  function lineAt(lines, t) {
    var lo = 0, hi = lines.length - 1, found = -1;
    while (lo <= hi) {
      var mid = (lo + hi) >> 1;
      if (lines[mid].words[0][0] - LEAD <= t) { found = mid; lo = mid + 1; } else hi = mid - 1;
    }
    return found >= 0 && t < lines[found].end ? lines[found] : null;
  }

  /** How many words of the line have begun. */
  function wordsSung(line, t) {
    var n = 0;
    while (n < line.words.length && line.words[n][0] <= t) n += 1;
    return n;
  }

  /**
   * How open the mouth is (0..1) at t: open on every word, nearly shut between them, and shut
   * when nothing is sung. Long words are held and close slowly.
   */
  function mouthAt(line, t) {
    if (!line) return 0;
    var n = wordsSung(line, t);
    if (!n || t >= line.end) return 0;
    var from = line.words[n - 1][0], next = n < line.words.length ? line.words[n][0] : line.end;
    var len = Math.max(0.08, next - from), k = (t - from) / len;
    var beats = Math.max(1, Math.round(line.words[n - 1][1].replace(/[^a-z0-9]/gi, '').length / 4));
    var syllable = (k * beats) % 1;
    return Math.max(0.12, Math.min(1, 0.25 + 0.75 * Math.sin(Math.PI * Math.pow(syllable, 0.6)))) * (k > 0.92 && n === line.words.length ? 0.4 : 1);
  }

  /** Draws the line into el. The page only changes when a line or a word does. */
  function createLyrics(el) {
    var shown = null, lit = -1, spans = [];
    var who = document.createElement('span'), words = document.createElement('span');
    who.className = 'lyrics-who';
    words.className = 'lyrics-words';
    el.append(who, words);
    return {
      update: function (line, t) {
        if (line !== shown) {
          shown = line;
          lit = -1;
          el.classList.toggle('on', !!line);
          if (!line) return;
          el.dataset.who = line.who;
          who.textContent = NAMES[line.who] || '';
          words.textContent = '';
          spans = line.words.map(function (w, i) {
            var s = document.createElement('span');
            s.textContent = w[1];
            if (i) words.append(' ');
            words.append(s);
            return s;
          });
        }
        if (!line) return;
        var n = wordsSung(line, t);
        if (n === lit) return;
        for (var i = 0; i < spans.length; i++) spans[i].className = i < n - 1 ? 'sung' : i === n - 1 ? 'now' : '';
        lit = n;
      },
      clear: function () { this.update(null, 0); },
    };
  }

  var api = { lineAt: lineAt, wordsSung: wordsSung, mouthAt: mouthAt, create: createLyrics, NAMES: NAMES, LEAD: LEAD };
  if (typeof SH !== 'undefined') SH.lobbyLyrics = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
