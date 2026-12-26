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
    end.innerHTML = '<div class="ct-halo"></div>' + (d.id ? '<div class="ct-winner"><div class="ct-crown">' + CROWN + '</div><div class="ct-av"><span class="ct-face"></span></div></div>' : '') +
      '<h1>' + esc(d.title) + '</h1><ol>' + (d.places || []).map(function (p) { return person(p, ''); }).join('') + (d.last ? person(d.last, 'is-last') : '') + '</ol>';
    t.fit(end.querySelector('h1'), d.title, 20);
    if (d.id) {
      var f = end.querySelector('.ct-face');
      if (t.rig) { f.parentNode.classList.add('is-robot'); f.appendChild(t.rig.el); t.rig.pose({ mood: 'calm', arm: 1, boost: 1 }); } else f.textContent = face(d.id);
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
      go.run(li, [{ opacity: 0, transform: 'translateY(60%)' }, { opacity: 1, transform: 'none' }], { duration: 320, delay: 420 + i * 90, easing: 'ease-out', fill: 'backwards' });
    });
    if (d.id) go.later(560, function () { go.sparks(end.querySelector('.ct-winner').getBoundingClientRect(), 20, 'suit'); });
  }

  root.SH = root.SH || {};
  root.SH.cardTableEnd = finish;
})(typeof window !== 'undefined' ? window : globalThis);
