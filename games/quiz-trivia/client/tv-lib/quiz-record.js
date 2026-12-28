// The record of Music Quiz on the TV: it turns while the song plays. At the reveal a sleeve slides over it, and
// the cover, the title and the artist are uncovered together with the right answer.
// It fills the element it is put in, wide or tall.
//   var record = SH.quizRecord();  slot.appendChild(record.el);  record.sync(msg) on every message;  record.destroy();
// Styles: the second block of public/css/quiz-ending.css.
(function (root) {
  'use strict';
  var SH = root.SH = root.SH || {};
  var OPEN_AT = 1400;   // ms into the reveal: when the right answer lights up
  var NOTE = '<svg viewBox="0 0 40 48" aria-hidden="true"><path d="M14 6 37 1v31a8 7 0 1 1-5-6.5V11l-13 3v24a8 7 0 1 1-5-6.5z" fill="#a78bfa"/></svg>';

  SH.quizRecord = function () {
    function make(tag, cls, parent) {
      var e = document.createElement(tag);
      e.className = cls;
      if (parent) parent.appendChild(e);
      return e;
    }
    function write(node, text) { if (node.textContent !== text) node.textContent = text; }

    var el = make('div', 'qr'), all = make('div', 'qr-all', el);
    var art = make('div', 'qr-art', all);
    make('div', 'qr-vinyl', make('div', 'qr-disc', art));
    var sleeve = make('div', 'qr-sleeve', art);
    sleeve.innerHTML = NOTE;
    var words = make('div', 'qr-text', all);
    var before = make('div', 'qr-before', words);
    var label = make('div', 'qr-label', before), genre = make('div', 'qr-genre', before), bars = make('div', 'qr-bars', before);
    for (var i = 0; i < 4; i++) make('i', '', bars);
    var after = make('div', 'qr-after', words);
    var title = make('div', 'qr-title', after), artist = make('div', 'qr-artist', after);

    var id = null, seen = false, revealed = false, timer = null, img = null;
    var set = function (cls, on) { el.classList.toggle(cls, !!on); };

    function reset(q) {
      clearTimeout(timer);
      id = q.id;
      seen = revealed = false;
      ['is-live', 'has-sleeve', 'is-open', 'has-cover'].forEach(function (c) { set(c, false); });
      write(title, '');
      write(artist, '');
      if (img) { img.onload = img.onerror = null; img.remove(); }
      img = null;
    }

    function cover(url) {
      if (!url) return;
      var mine = img = make('img', '', sleeve);
      mine.alt = '';
      // Without the picture the sleeve keeps its note.
      mine.onload = function () { if (img === mine) set('has-cover', true); };
      mine.onerror = function () { if (img === mine) { set('has-cover', false); mine.remove(); img = null; } };
      mine.src = url;
    }

    return {
      el: el,
      sync: function (msg) {
        var q = msg && msg.question, phase = msg && msg.phase;
        var asking = phase === 'question' || phase === 'locked';
        if (!q || !(asking || phase === 'reveal')) { set('is-playing', false); return; }
        if (q.id !== id || (asking && revealed)) reset(q);
        write(label, q.category ? tr('Genre') : '');
        write(genre, q.category ? tr(q.category) : tr('Song playing'));
        genre.classList.toggle('is-long', /\S{13}/.test(genre.textContent));
        set('is-playing', asking);
        if (asking) { seen = true; return; }
        if (revealed) return;
        revealed = true;
        var media = q.media || {};
        if (!media.title && !media.artist) return;
        var past = msg.timeTotal > 0 && msg.timeLeft >= 0 ? (msg.timeTotal - msg.timeLeft) * 1000 : 0;
        var wait = seen ? Math.max(0, OPEN_AT - past) : 0;
        var open = function () {
          write(title, media.title || '');
          title.classList.toggle('is-long', (media.title || '').length > 30);
          write(artist, media.artist || '');
          set('is-open', true);
        };
        set('is-live', wait > 0);
        set('has-sleeve', true);
        cover(media.cover);
        if (wait > 0) timer = setTimeout(open, wait); else open();
      },
      destroy: function () {
        clearTimeout(timer);
        if (img) img.onload = img.onerror = null;
        set('is-playing', false);
        el.remove();
      },
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);
