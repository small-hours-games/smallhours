// The AI cast at the shared TV table (public/js/card-table.js): each robot arrives (SH.aiStage),
// sits down on its own seat and speaks beside its name, never over cards, piles or the rule.
(function (root) {
  'use strict';

  function persona(id) { return SH.aiPersona ? SH.aiPersona(id) : null; }

  /** t: { air, seat(id), order(), over(), face(id) } */
  function robots(t) {
    var timers = [], said = {};
    function after(ms, fn) { timers.push(setTimeout(function () { if (!t.over()) fn(); }, ms)); }

    /** The face on a seat: an emoji, or the robot itself. */
    function sit(s) {
      var p = persona(s.id);
      if (!p || typeof aiRobot !== 'function') {
        var f = t.face(s.id);
        if (s.shown !== f) { s.shown = f; s.face.textContent = f; }
        return;
      }
      // A robot has one body. While it makes its entrance (SH.aiStage.intro) the seat waits for it.
      if (!s.rig) s.rig = aiRobot(p.name, p.entrance || 'boot');
      s.av.classList.add('is-robot');
      var body = s.rig.el;
      if (body.parentNode !== s.face && !(body.isConnected && body.closest('.ai-intro'))) { s.face.textContent = ''; s.face.appendChild(body); }
      s.rig.pose(s.pose || { mood: 'calm' });
    }

    /** They come in one after the other, say hello and sit down. */
    function intro() {
      var bots = t.order().filter(persona);
      if (!SH.aiStage || !bots.length) return;
      SH.aiStage.intro(bots);
      bots.forEach(function (id, i) {
        var hello = persona(id).hello || [];
        // Its body is in the entrance now; the empty chair shows its face until it sits down.
        after(400 + i * 850, function () { var s = t.seat(id); if (s && s.rig && !s.face.contains(s.rig.el)) s.face.textContent = t.face(id); });
        after(1200 + i * 850, function () { speak(id, hello[i % hello.length], 3200); });
        after(4700 + i * 850, function () { if (t.seat(id)) sit(t.seat(id)); });
      });
    }

    /** One line in a bubble on the outer side of the name: above it, or below for seats at the bottom. */
    function speak(id, line, ms) {
      var s = t.seat(id);
      if (!s || !line || t.over()) return;
      if (said[id]) said[id].remove();
      var el = document.createElement('div'), up = s.at && s.at.up, mirror = s.at && s.at.mirror;
      var a = t.air.getBoundingClientRect(), r = s.who.getBoundingClientRect();
      el.className = 'ct-bubble ' + (up ? 'is-up' : 'is-low') + (mirror ? ' is-mirror' : '') + (line.length > 40 ? ' is-long' : '');
      el.textContent = line;
      if (mirror) el.style.right = (a.right - r.right) + 'px'; else el.style.left = (r.left - a.left) + 'px';
      if (up) el.style.bottom = (a.bottom - r.top) + 'px'; else el.style.top = (r.bottom - a.top) + 'px';
      t.air.appendChild(el);
      said[id] = el;
      if (el.animate && !tcReducedMotion()) {
        el.animate([{ opacity: 0, transform: 'translateY(' + (up ? 30 : -30) + '%) scale(.8)' }, { opacity: 1, transform: 'none' }], { duration: 240, easing: 'cubic-bezier(.2, .9, .3, 1.3)' });
      }
      timers.push(setTimeout(function () { el.remove(); if (said[id] === el) delete said[id]; }, ms || 2600));
    }

    /** What a robot says about something ('burn', 'pickup' ...); game picks its lines for one game. */
    function quip(id, what, seed, game) {
      var q = (persona(id) || {}).quips;
      var lines = q && ((game && q[game] && q[game][what]) || q[what]);
      if (Array.isArray(lines) && lines.length) speak(id, lines[Math.abs(Number(seed) || 0) % lines.length]);
    }

    function stop() { timers.splice(0).forEach(clearTimeout); Object.keys(said).forEach(function (k) { said[k].remove(); delete said[k]; }); }

    return { sit: sit, intro: intro, speak: speak, quip: quip, stop: stop };
  }

  root.SH = root.SH || {};
  root.SH.cardTableRobots = robots;
})(typeof window !== 'undefined' ? window : globalThis);
