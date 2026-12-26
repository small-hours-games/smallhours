// The AI cast at the shared TV table (public/js/card-table.js), the same in every card game.
//
//   t.robots()                        they arrive and say hello (once, after the deal)
//   t.robotsReact(kind, id, game)     tell them what happened; id is who did it (a person or a robot,
//                                     or a list), game picks the lines: 'palace' 'gin' 'holdem' 'sjuan'
//
// Call it for every move, guarded: t.robotsReact?.('raise', id, 'holdem'). It decides itself who is
// glad or sad, who speaks and how often, so games need no random numbers and no timers.
//   kinds  win out gin knock undercut blackjack burn allin     big: the others notice it too
//          lose bust pickup blind stuck                        sad for the one it happened to
//          raise call check fold play pass draw drawDiscard    small: a line now and then, a poker face
// Whose turn it is comes from the table itself (cast.turn). Lines are in ai-stage.js. Robots only
// get to know what is public, and a line never says anything about a hand.
//
// Drawing a robot is dear on a TV: its parts change only when its mood does. Leaning and hopping
// move the finished picture, once, and then it stands still.
(function (root) {
  'use strict';

  var GLAD = { win: 1, out: 1, gin: 1, knock: 1, undercut: 1, blackjack: 1, burn: 1 };
  var SAD = { lose: 1, bust: 1, pickup: 1, blind: 1, stuck: 1 };
  var BIG = { win: 1, out: 1, gin: 1, knock: 1, undercut: 1, blackjack: 1, burn: 1, allin: 1 };
  var BEATEN = { win: 1, gin: 1, knock: 1 };              // sad for the others
  var SAME = { allIn: 'allin', 'blind-miss': 'blind', bigwin: 'win', 'all-in': 'allin', bet: 'raise' };
  var THINK_MS = 1900;                                    // longer than a usual move: no sign that only blinks
  var QUIET = { table: 6500, self: 13000, big: 1800 };    // the least time between two lines
  var CHANCE = 0.45;                                      // how often a small thing gets a line

  function persona(id) { return SH.aiPersona ? SH.aiPersona(id) : null; }
  function now() { return Date.now(); }

  /** t: { air, seat(id), order(), over(), face(id) } */
  function robots(t) {
    var timers = [], bubbles = {}, sign = null, turnId = null, thinking = 0;
    var spoke = {}, lastAt = -1e9, game = null, check = 0;

    function after(ms, fn) {
      var job = setTimeout(function () { timers.splice(timers.indexOf(job), 1); if (!t.over()) fn(); }, ms);
      timers.push(job);
      return job;
    }
    function drop(job) { var at = timers.indexOf(job); if (at >= 0) timers.splice(at, 1); clearTimeout(job); }
    function cast() { return t.order().filter(persona); }

    /* ---------- The body ---------- */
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
      if (body.parentNode !== s.face && !(body.isConnected && body.closest('.ai-intro'))) {
        s.face.textContent = '';
        s.face.appendChild(body);
        // A layer that stays, as for the cards: coming and going makes the TV redraw what is near.
        body.style.willChange = 'transform';
        body.style.transformOrigin = '50% 92%';
        body.style.transition = tcReducedMotion() ? 'none' : 'transform 0.32s ease-out';
      }
      draw(s);
      if (!check && Object.keys(bubbles).some(function (k) { return !bubbles[k].el.hidden; })) check = after(120, clear);
    }
    /** A hand can grow while a robot speaks: a bubble that is in the way then goes. */
    function clear() {
      check = 0;
      Object.keys(bubbles).forEach(function (k) {
        var el = bubbles[k].el, b = el.getBoundingClientRect();
        if (!el.hidden && taken(el, true).some(function (r) { return b.right > r.left + 1 && b.left < r.right - 1 && b.bottom > r.top + 1 && b.top < r.bottom - 1; })) el.hidden = true;
      });
    }
    function draw(s) {
      if (!s.rig) return;
      s.rig.pose(Object.assign({ mood: 'calm' }, s.pose, s.feel));
      if (s.face.contains(s.rig.el)) s.rig.el.style.transform = lean(s);
    }
    /** Towards the one whose turn it is; on its own turn down to its cards. */
    function lean(s) {
      var who = turnId && t.seat(turnId);
      if (!who || !who.at || !s.at) return 'none';
      if (who === s) return 'translateY(3%) rotate(' + (s.at.mirror ? -5 : 5) + 'deg)';
      var dx = who.at.x - s.at.x;
      return Math.abs(dx) < 60 ? 'none' : 'rotate(' + (dx > 0 ? 8 : -8) + 'deg)';
    }
    /** One hop or one sigh, and it is still again. */
    function move(s, glad) {
      var el = s.rig && s.rig.el;
      if (!el || !el.animate || tcReducedMotion() || !s.face.contains(el)) return;
      var base = lean(s), at = base === 'none' ? '' : ' ' + base;
      el.animate(glad ? [
        { transform: base }, { transform: 'translateY(-16%) scale(.97, 1.05)' + at, offset: 0.35 },
        { transform: 'scale(1.05, .93)' + at, offset: 0.7 }, { transform: base },
      ] : [
        { transform: base }, { transform: 'scale(1.03, .88)' + at, offset: 0.4 }, { transform: base },
      ], { duration: glad ? 460 : 700, easing: 'ease-out' });
    }
    function feel(id, glad, ms) {
      var s = t.seat(id);
      if (!s || !s.rig) return;
      s.feel = glad ? { mood: 'calm', arm: 1, boost: 1 } : { mood: 'worried', arm: 0, boost: 0.1 };
      draw(s);
      move(s, glad);
      if (s.calm) drop(s.calm);
      s.calm = after(ms || 2400, function () { s.feel = null; s.calm = 0; draw(s); });
    }

    /* ---------- Whose turn it is ---------- */
    function turn(id) {
      turnId = id;
      drop(thinking);
      hush();
      cast().forEach(function (b) { var s = t.seat(b); if (s) draw(s); });
      if (id && persona(id)) thinking = after(THINK_MS, function () { think(id); });
    }
    /** Three dots by the name. One sign for the table: only one can think at a time. */
    function think(id) {
      var s = t.seat(id);
      if (!s || (bubbles[id] && !bubbles[id].el.hidden)) return;
      if (!sign) { sign = document.createElement('div'); sign.setAttribute('data-think', ''); t.air.appendChild(sign); }
      sign.textContent = '\u2022 \u2022 \u2022';
      put(sign, s, '');
    }
    function hush() { if (sign) sign.hidden = true; }

    /* ---------- Words ---------- */
    /** What a bubble may never lie on: cards, names, faces, words, and other bubbles. lying: not those in the air. */
    function taken(own, lying) {
      var list = [];
      function add(el) {
        if (lying && el.getAnimations && el.getAnimations().length) return;   // still in the air
        var r = el.getBoundingClientRect(); if (r.width && r.height) list.push(r);
      }
      t.order().forEach(function (id) {
        var s = t.seat(id);
        if (!s) return;
        add(s.who); add(s.av); add(s.marks);
        // The cards themselves: a fan is wider than its box.
        Object.keys(s.groups).forEach(function (k) { Array.prototype.forEach.call(s.groups[k].children, add); });
        if (s.note.firstChild) add(s.note);
      });
      t.air.parentNode.querySelectorAll('.ct-line span, .ct-clock.is-on, .ct-rule.is-on, .ct-mid .ct-card, .ct-bed, .ct-move, .ct-label, .ct-logo').forEach(add);
      Object.keys(bubbles).forEach(function (k) { if (bubbles[k].el !== own) add(bubbles[k].el); });
      return list;
    }
    /**
     * Put a bubble on the outer side of the name, or at the end of that row (is-side) where a
     * hand or another seat is too near. False, and hidden, when neither is free: then the robot only moves.
     */
    function put(el, s, more) {
      var up = !!(s.at && s.at.up), mirror = !!(s.at && s.at.mirror);
      var cls = 'ct-bubble ' + (up ? 'is-up' : 'is-low') + (mirror ? ' is-mirror' : '') + more;
      el.className = cls;
      el.hidden = false;
      el.style.margin = '0';
      var a = t.air.getBoundingClientRect(), who = s.who.getBoundingClientRect(), av = s.av.getBoundingClientRect();
      var gap = a.height * 0.011, w, h, list = taken(el);
      function inWay(x, y) {
        return list.filter(function (r) { return x + w > r.left && x < r.right && y + h > r.top && y < r.bottom; })[0];
      }
      var x, y, y0, r, i, free;
      function outside() {
        w = el.offsetWidth; h = el.offsetHeight;
        x = mirror ? av.left - gap / 2 - w : av.right + gap / 2;   // beside the head, over the name
        x = Math.max(a.left + gap, Math.min(a.right - gap - w, x));
        y = y0 = up ? who.top - gap - h : who.bottom + gap;
        // A hand held beside the name sticks up a little: go just past it.
        for (i = 0; (r = inWay(x, y)) && i < 6 && Math.abs(y - y0) < h; i++) y = up ? r.top - h - 2 : r.bottom + 2;
        return !r && y >= a.top + gap / 3 && y + h <= a.bottom - gap / 3;
      }
      free = outside();
      if (!free && !more) { el.className = cls + ' is-long'; free = outside(); }   // smaller letters
      if (!free) {
        el.className = cls + ' is-side';
        w = el.offsetWidth; h = el.offsetHeight;
        var x0 = x = mirror ? who.left - gap * 1.6 - w : who.right + gap * 1.6;
        y = who.top + (who.height - h) / 2;
        for (i = 0; (r = inWay(x, y)) && i < 16 && Math.abs(x - x0) < s.el.offsetWidth; i++) x = mirror ? r.left - gap * 1.6 - w : r.right + gap * 1.6;
        // A long line there would end beside somebody else.
        free = !r && x >= a.left && x + w <= a.right && w < a.width * 0.17;
      }
      el.hidden = !free;
      if (!free) return false;
      el.style.left = (x - a.left).toFixed(1) + 'px';
      el.style.top = (y - a.top).toFixed(1) + 'px';
      if (el.animate && !tcReducedMotion()) {
        el.animate([{ opacity: 0, transform: 'scale(.8)' }, { opacity: 1, transform: 'none' }], { duration: 240, easing: 'cubic-bezier(.2, .9, .3, 1.3)' });
      }
      return true;
    }
    /** One line beside the name of a robot. Its bubble is kept and used again. */
    function speak(id, line, ms) {
      var s = t.seat(id);
      if (!s || !line || t.over()) return false;
      if (id === turnId) { drop(thinking); hush(); }
      var b = bubbles[id];
      if (!b) { b = bubbles[id] = { el: document.createElement('div'), end: 0 }; t.air.appendChild(b.el); }
      drop(b.end);
      b.el.textContent = line;
      if (!put(b.el, s, line.length > 40 ? ' is-long' : '')) return false;
      b.end = after(ms || 2600, function () { b.el.hidden = true; });
      spoke[id] = lastAt = now();
      return true;
    }
    function line(id, kind) { return SH.aiStage && SH.aiStage.line ? SH.aiStage.line(id, game, kind) : null; }
    /** A line about something; another one when the first is too long for its place. */
    function say(id, kind, ms) { return speak(id, line(id, kind), ms) || speak(id, line(id, kind), ms); }
    function quiet(id, big) {
      var since = now() - lastAt;
      return big ? since < QUIET.big : since < QUIET.table || now() - (spoke[id] || -1e9) < QUIET.self;
    }

    /** Something happened. See the top of the file. */
    function react(kind, id, g) {
      kind = SAME[kind] || kind;
      if (g) game = g;
      if (t.over()) return;
      var who = [].concat(id == null ? [] : id), big = !!BIG[kind], bots = cast();
      var mine = who.filter(persona), others = bots.filter(function (b) { return who.indexOf(b) < 0; });
      mine.forEach(function (b) { if (GLAD[kind] || SAD[kind]) feel(b, !!GLAD[kind]); });
      if (BEATEN[kind]) others.forEach(function (b) { feel(b, false, 1800); });
      // One voice at a time: the one it happened to, or a robot that saw a person do it.
      var voice = mine.length ? mine[0] : big && others.length ? others[Math.floor(Math.random() * others.length)] : null;
      if (!voice || quiet(voice, big && mine.length) || (!big && !SAD[kind] && Math.random() > CHANCE)) return;
      lastAt = now();
      after(kind === 'burn' ? 900 : 350, function () {   // the big word over the table comes first
        say(voice, mine.length ? kind : 'see-' + kind);
      });
    }
    /** The older way to ask for a line; react() also moves the robot. */
    function quip(id, what, seed, g) {
      if (g) game = g;
      if (persona(id) && !quiet(id, true)) say(id, SAME[what] || what);
    }

    /** They come in one after the other, say hello and sit down. */
    function intro() {
      var bots = cast();
      if (!SH.aiStage || !bots.length) return;
      SH.aiStage.intro(bots, { light: true });
      bots.forEach(function (id, i) {
        // Its body is in the entrance now; the empty chair shows its face until it sits down.
        after(400 + i * 850, function () { var s = t.seat(id); if (s && s.rig && !s.face.contains(s.rig.el)) s.face.textContent = t.face(id); });
        after(1200 + i * 850, function () { say(id, 'hello', 2600); });
        after(4700 + i * 850, function () { var s = t.seat(id); if (s) { sit(s); move(s, true); } });
      });
    }

    function stop() {
      timers.splice(0).forEach(clearTimeout);
      Object.keys(bubbles).forEach(function (k) { bubbles[k].el.remove(); delete bubbles[k]; });
      if (sign) { sign.remove(); sign = null; }
      // The winner's body goes on to the ending: upright and without our movement.
      cast().forEach(function (id) {
        var s = t.seat(id), st = s && s.rig && s.rig.el.style;
        if (st) st.transform = st.transition = st.willChange = st.transformOrigin = '';
      });
    }

    return { sit: sit, intro: intro, speak: speak, quip: quip, react: react, turn: turn, stop: stop };
  }

  root.SH = root.SH || {};
  root.SH.cardTableRobots = robots;
})(typeof window !== 'undefined' ? window : globalThis);
