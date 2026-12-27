// The ending of every card game on the TV (public/js/card-table.js): the winner in the middle with
// a crown, and everybody else's place under it. It shows for the four seconds before the lobby.
(function (root) {
  'use strict';

  var CROWN = '<svg viewBox="0 0 120 80" aria-hidden="true"><path d="M12 66 4 20l28 20L60 4l28 36 28-20-8 46z" fill="#facc15" stroke="#7a5a05" stroke-width="3" stroke-linejoin="round"/><path d="M14 68h92v9H14z" fill="#eab308" stroke="#7a5a05" stroke-width="3"/><circle cx="60" cy="46" r="7" fill="#e8364f"/><circle cx="32" cy="52" r="5" fill="#38bdf8"/><circle cx="88" cy="52" r="5" fill="#a78bfa"/></svg>';
  function finish(t, d) {
    var go = t.go, face = t.face, name = t.name, esc = tcEscape;
    var end = document.createElement('div');
    end.className = 'ct-end';
    t.el.appendChild(end);
    var person = function (p, cls) {
      return '<li class="' + cls + '"><i>' + esc(face(p.id)) + '</i><b>' + esc(name(p.id)) + '</b><span>' + esc(p.label) + '</span></li>';
    };
    // From six places on they stand in two rows, so every name and number has room.
    var all = (d.places || []).map(function (p) { return person(p, ''); }).concat(d.last ? person(d.last, 'is-last') : []);
    var half = all.length > 5 ? Math.ceil(all.length / 2) : all.length, rows = [all.slice(0, half), all.slice(half)].filter(function (r) { return r.length; });
    end.innerHTML = '<div class="ct-halo"></div>' + (d.id ? '<div class="ct-winner"><div class="ct-crown">' + CROWN + '</div><div class="ct-av"><span class="ct-face"></span></div></div>' : '') +
      '<h1>' + esc(d.title) + '</h1>' + (d.note ? '<p>' + esc(d.note) + '</p>' : '') +
      rows.map(function (r) { return '<ol>' + r.join('') + '</ol>'; }).join('');
    end.classList.toggle('is-two', rows.length > 1);
    t.fit(end.querySelector('h1'), d.title, 20);
    if (d.id) {
      var f = end.querySelector('.ct-face');
      if (t.rig) { f.parentNode.classList.add('is-robot'); end.querySelector('.ct-winner').classList.add('has-robot'); f.appendChild(t.rig.el); t.rig.pose({ mood: 'calm', arm: 1, boost: 1 }); } else f.textContent = face(d.id);
    }
    if (go.still()) return;
    var ease = 'cubic-bezier(.2, 1.3, .4, 1)';
    go.run(end.querySelector('.ct-halo'), [{ opacity: 0, transform: 'scale(.4)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 700, easing: 'ease-out', fill: 'backwards' });
    if (d.id) {
      go.run(end.querySelector('.ct-winner'), [{ opacity: 0, transform: 'translateY(30%) scale(.4)' }, { opacity: 1, transform: 'none' }], { duration: 520, easing: ease, fill: 'backwards' });
      go.run(end.querySelector('.ct-crown'), [{ opacity: 0, transform: 'translateY(-260%) rotate(-24deg)' }, { opacity: 1, transform: 'none' }], { duration: 560, delay: 380, easing: ease, fill: 'backwards' });
    }
    go.run(end.querySelector('h1'), [{ opacity: 0, transform: 'scale(.7)' }, { opacity: 1, transform: 'none' }], { duration: 380, delay: 200, easing: ease, fill: 'backwards' });
    end.querySelectorAll('li').forEach(function (li, i) {
      go.run(li, [{ opacity: 0, transform: 'translateY(60%)' }, { opacity: 1, transform: 'none' }], { duration: 320, delay: 420 + i * Math.min(90, 420 / all.length), easing: 'ease-out', fill: 'backwards' });
    });
    if (d.id) go.later(560, function () { go.sparks(end.querySelector('.ct-winner').getBoundingClientRect(), 20, 'suit'); });
  }

  /* ---------- Big moments: a word, a ring of light and a sound, over in 1.4 seconds ---------- */
  var KINDS = {
    burn: { word: trKey('Burned!'), sound: 'burn', bits: 'ember', n: 12 },
    gin: { word: trKey('Gin!'), sound: 'bigwin', bits: 'suit', n: 14 },
    knock: { word: trKey('Knock!'), sound: 'knock', twice: true },
    blackjack: { word: trKey('Blackjack!'), sound: 'bigwin', bits: 'suit', n: 10 },
    allin: { word: trKey('All in!'), sound: 'allin', bits: 'chip', n: 10 },
    bust: { word: trKey('Bust'), sound: 'place' },
    win: { word: trKey('Wins!'), sound: 'win', bits: 'suit', n: 12 },
  };
  /** t: { air, go, unit() }. Returns moment(kind, text, rect, small). At most three at once; their elements are used again. */
  function moments(t) {
    var all = [], go = t.go;
    return function (kind, text, rect, small) {
      var k = KINDS[kind] || KINDS.win, u = t.unit(), a = t.air.getBoundingClientRect();
      if (typeof audio !== 'undefined' && audio.play) audio.play(k.sound);
      var el = all.find(function (e) { return e.hidden; }) || (all.length < 3 ? null : all[0]), ring, word;
      if (!el) {
        el = document.createElement('div');
        el.innerHTML = '<i class="ct-ring"></i><b class="ct-word"></b>';
        t.air.appendChild(el);
      } else all.splice(all.indexOf(el), 1);
      all.push(el);   // the oldest is first
      ring = el.firstChild; word = el.lastChild;
      function still() { [ring, word].forEach(function (x) { if (x.getAnimations) x.getAnimations().forEach(function (y) { y.cancel(); }); }); }
      still();
      var turn = el._turn = (el._turn || 0) + 1;
      el.hidden = false;
      el.className = 'ct-moment is-' + (KINDS[kind] ? kind : 'win') + (small ? ' is-small' : '');
      word.textContent = text || tr(k.word);
      // Beside the edge the word moves in, so it is never cut off.
      var half = word.offsetWidth / 2 + 24 * u, x = rect.left + rect.width / 2 - a.left, y = rect.top + rect.height / 2 - a.top;
      el.style.left = Math.max(half, Math.min(a.width - half, x)).toFixed(0) + 'px';
      el.style.top = y.toFixed(0) + 'px';
      var gone = function () { if (el._turn === turn) { el.hidden = true; still(); } }, at = 'translate(-50%, -50%) ', quiet = go.still();
      ring.hidden = quiet;
      go.run(word, quiet ? [{ transform: at, opacity: 1 }, { transform: at, opacity: 1, offset: 0.9 }, { transform: at, opacity: 0 }] : [
        { transform: at + 'scale(.4) rotate(-7deg)', opacity: 0 },
        { transform: at + 'scale(1.12) rotate(-3deg)', opacity: 1, offset: 0.13 },
        { transform: at + 'scale(1) rotate(-3deg)', opacity: 1, offset: 0.21 },
        { transform: at + 'scale(1) rotate(-3deg)', opacity: 1, offset: 0.84 },
        { transform: at + (kind === 'bust' ? 'translateY(60%) scale(.9) rotate(6deg)' : 'scale(1.12) rotate(-3deg)'), opacity: 0 },
      ], { duration: 1400, fill: 'both', done: gone });
      if (quiet) return 1400;
      go.run(ring, [{ transform: at + 'scale(.2)', opacity: 1 }, { transform: at + 'scale(1)', opacity: 0 }],
        { duration: k.twice ? 300 : 620, iterations: k.twice ? 2 : 1, easing: 'cubic-bezier(.1, .6, .4, 1)', fill: 'both' });
      if (k.bits) go.sparks(rect, k.n, k.bits, small ? 0.5 : 0.75);
      return 1400;
    };
  }

  root.SH = root.SH || {};
  root.SH.cardTableMoments = moments;
  root.SH.cardTableEnd = finish;
})(typeof window !== 'undefined' ? window : globalThis);
