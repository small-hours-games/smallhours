// Everything that moves on the shared TV table (public/js/card-table.js). Only transform and
// opacity, each move once. The card itself flies (not a copy), so it lands exactly where it stays.
(function (root) {
  'use strict';

  /** createCardTableMotion(air): air is the layer above the table for chips, shouts and sparks. */
  function create(air) {
    var running = [], timers = [], still = tcReducedMotion;

    function run(el, frames, o) {
      if (!el.animate) return null;
      var a = el.animate(frames, o);
      running.push(a);
      a.onfinish = a.oncancel = function () {
        var at = running.indexOf(a);
        if (at >= 0) running.splice(at, 1);
        if (o.done) o.done();
      };
      return a;
    }
    /** Do something when a flight of ms has landed. Counted from the next frame, as animations are. */
    function later(ms, fn) {
      var job = {};
      timers.push(job);
      job.frame = requestAnimationFrame(function () {
        job.time = setTimeout(function () {
          var at = timers.indexOf(job);
          if (at >= 0) timers.splice(at, 1);
          fn();
        }, ms);
      });
    }
    /** A new move came while the last one was still going: bring it to its end now. */
    function hurry() {
      timers.splice(0).forEach(function (job) { cancelAnimationFrame(job.frame); clearTimeout(job.time); });
      running.slice().forEach(end);
    }
    function end(a) { try { a.finish(); } catch (e) { a.cancel(); } }
    /** How a card lies, as a transform, once anything that still moves it is done. */
    function lies(el) {
      if (el.getAnimations) el.getAnimations().forEach(end);
      var tf = getComputedStyle(el).transform;
      return tf === 'none' ? '' : tf;
    }
    /** The seat a card belongs to rises above the middle while the card is on its way. */
    function lift(el, ms) {
      var seat = el.closest('.ct-seat');
      [seat, seat && seat.parentNode].forEach(function (box) {
        if (!box) return;
        box.classList.add('is-lifted');
        clearTimeout(box._lift);
        box._lift = setTimeout(function () { box.classList.remove('is-lifted'); }, ms + 60);
      });
    }

    /**
     * A card on the table comes flying from a rect to where it lies. o: ms, delay, spin,
     * flip (it shows its back until half way), arc (how much it grows in the air).
     * Returns when it has landed, in ms from now.
     */
    function fly(el, from, o) {
      o = o || {};
      var ms = o.ms || TC_DRAW_MS, delay = o.delay || 0;
      if (!el || !from || !from.width || still() || !el.animate) return 0;
      var base = lies(el), to = el.getBoundingClientRect(), w = el.offsetWidth;
      if (!w) return 0;
      var dx = from.left + from.width / 2 - (to.left + to.width / 2), dy = from.top + from.height / 2 - (to.top + to.height / 2);
      var k = (o.fromW || Math.min(from.width, w * 1.6)) / w;
      var start = 'translate(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px) ' + base + ' rotate(' + (o.spin || 0).toFixed(0) + 'deg) scale(' + k.toFixed(3) + ')';
      var mid = 'translate(' + (dx * 0.3).toFixed(1) + 'px,' + (dy * 0.3).toFixed(1) + 'px) ' + base + ' rotate(' + ((o.spin || 0) * 0.3).toFixed(0) + 'deg) scale(' + (o.arc || 1.12) + ')';
      run(el, [
        { transform: start, opacity: delay ? 0 : 1, offset: 0, easing: 'cubic-bezier(.35, 0, .6, 1)' },
        { transform: start, opacity: 1, offset: 0.02, easing: 'cubic-bezier(.35, 0, .6, 1)' },
        { transform: mid, offset: 0.55, easing: 'cubic-bezier(.2, .4, .3, 1)' },
        { transform: base || 'none', offset: 1 },
      ], { duration: ms, delay: delay, fill: 'backwards' });
      if (o.flip) {
        var back = document.createElement('div');
        back.className = 'ct-flip';
        back.innerHTML = renderTableCard(null, { facedown: true, dataId: '' });
        el.appendChild(back);
        run(back, [{ opacity: 1 }, { opacity: 1, offset: 0.5 }, { opacity: 0, offset: 0.52 }, { opacity: 0 }],
          { duration: ms, delay: delay, fill: 'both', done: function () { back.remove(); } });
        var inner = el.firstElementChild;
        [inner, back].forEach(function (x) {
          run(x, [{ transform: 'scaleX(1)', offset: 0.25 }, { transform: 'scaleX(.04)', offset: 0.51 }, { transform: 'scaleX(1)', offset: 0.77 }], { duration: ms, delay: delay });
        });
      }
      lift(el, ms + delay);
      return ms + delay;
    }

    /** Cards leave the place where they lie for a rect, and are gone. */
    function leave(els, to, o) {
      o = o || {};
      var ms = o.ms || TC_DRAW_MS;
      if (still()) return 0;
      els.forEach(function (el, i) {
        var base = lies(el), a = el.getBoundingClientRect();
        var dx = to.left + to.width / 2 - (a.left + a.width / 2), dy = to.top + to.height / 2 - (a.top + a.height / 2);
        run(el, [
          { transform: base || 'none', opacity: 1 },
          { transform: 'translate(' + (dx * 0.9).toFixed(0) + 'px,' + (dy * 0.9).toFixed(0) + 'px) ' + base + ' scale(.6)', opacity: 1, offset: 0.88 },
          { transform: 'translate(' + dx.toFixed(0) + 'px,' + dy.toFixed(0) + 'px) ' + base + ' scale(.5)', opacity: 0 },
        ], { duration: ms, delay: i * 45, easing: 'cubic-bezier(.5, 0, .3, 1)', fill: 'both' });
        if (!i) lift(el, ms + els.length * 45);
      });
      return ms + (els.length - 1) * 45;
    }

    /** The pile burns: it flares, shrinks and is gone, with sparks. */
    function burn(place, els) {
      if (still()) return 0;
      var glow = document.createElement('div');
      glow.className = 'ct-fire';
      place.appendChild(glow);
      run(glow, [{ transform: 'scale(.3)', opacity: 0 }, { transform: 'scale(1)', opacity: 1, offset: 0.35 }, { transform: 'scale(1.5)', opacity: 0 }],
        { duration: 760, easing: 'ease-out', fill: 'both', done: function () { glow.remove(); } });
      els.forEach(function (el, i) {
        var base = lies(el);
        run(el, [
          { transform: base || 'none', opacity: 1 },
          { transform: 'scale(1.12) ' + base, opacity: 1, offset: 0.3 },
          { transform: 'translate(' + ((i % 2 ? 1 : -1) * (30 + i * 14)) + 'px,-60px) ' + base + ' rotate(' + ((i % 2 ? 1 : -1) * 50) + 'deg) scale(.2)', opacity: 0 },
        ], { duration: 620, delay: i * 20, easing: 'ease-in', fill: 'both' });
      });
      sparks(place.getBoundingClientRect(), 12, 'ember');
      return 680;
    }

    function box(rect, cls) {
      var el = document.createElement('div'), a = air.getBoundingClientRect();
      el.className = cls;
      el.style.left = (rect.left + rect.width / 2 - a.left) + 'px';
      el.style.top = (rect.top + rect.height / 2 - a.top) + 'px';
      air.appendChild(el);
      return el;
    }

    /** Small things flying apart: 'ember', or 'suit' (the deck's own suits, for the winner). */
    function sparks(rect, n, kind) {
      if (still()) return;
      var suits = 'hsdc', far = air.offsetWidth * (kind === 'suit' ? 0.42 : 0.13);
      for (var i = 0; i < n; i++) (function (i) {
        var el = box(rect, 'ct-spark ct-spark-' + kind + ' is-' + suits[i % 4]);
        if (kind === 'suit') el.innerHTML = tcSuitSvg(suits[i % 4]);
        var a = (i + Math.random() * 0.6) / n * Math.PI * 2, d = far * (0.55 + Math.random() * 0.45);
        var x = Math.cos(a) * d, y = Math.sin(a) * d * (kind === 'suit' ? 0.6 : 1);
        run(el, [
          { transform: 'translate(-50%,-50%) scale(.3)', opacity: 1 },
          { transform: 'translate(-50%,-50%) translate(' + x.toFixed(0) + 'px,' + y.toFixed(0) + 'px) rotate(' + (i * 47 % 360) + 'deg) scale(1)', opacity: 1, offset: 0.55 },
          { transform: 'translate(-50%,-50%) translate(' + (x * 1.1).toFixed(0) + 'px,' + (y + far * 0.35).toFixed(0) + 'px) rotate(' + (i * 47 % 360 + 120) + 'deg) scale(.8)', opacity: 0 },
        ], { duration: kind === 'suit' ? 2200 : 700, easing: 'cubic-bezier(.1, .7, .4, 1)', fill: 'both', done: function () { el.remove(); } });
      })(i);
    }

    /** Chips slide from one rect to another, one after the other. Returns when the last is there. */
    function chips(from, to, n) {
      n = Math.max(1, Math.min(8, n || 4));
      if (still() || !from || !to) return 0;
      for (var i = 0; i < n; i++) (function (i) {
        var el = box(to, 'ct-chip is-fly');
        var dx = from.left + from.width / 2 - to.left - to.width / 2, dy = from.top + from.height / 2 - to.top - to.height / 2;
        run(el, [
          { transform: 'translate(-50%,-50%) translate(' + dx.toFixed(0) + 'px,' + dy.toFixed(0) + 'px)', opacity: 1 },
          { transform: 'translate(-50%,-50%) translate(' + (i * 5 - n * 2.5) + 'px,' + (-i * 4) + 'px)', opacity: 1, offset: 0.9 },
          { transform: 'translate(-50%,-50%) translate(' + (i * 5 - n * 2.5) + 'px,' + (-i * 4) + 'px)', opacity: 0 },
        ], { duration: 520, delay: i * 55, easing: 'cubic-bezier(.3, 0, .2, 1)', fill: 'both', done: function () { el.remove(); } });
      })(i);
      return 520 + n * 55;
    }

    /** One big word over the table, and it is gone again: "Burned!", "All in!", "Gin!". */
    function shout(rect, text, kind) {
      air.querySelectorAll('.ct-shout').forEach(function (e) { e.remove(); });
      var el = box(rect, 'ct-shout' + (kind ? ' is-' + kind : ''));
      el.textContent = text;
      var at = 'translate(-50%,-50%) ';
      run(el, still() ? [{ transform: at, opacity: 1 }, { transform: at, opacity: 1, offset: 0.9 }, { transform: at, opacity: 0 }] : [
        { transform: at + 'scale(.4) rotate(-7deg)', opacity: 0 },
        { transform: at + 'scale(1.1) rotate(-3deg)', opacity: 1, offset: 0.14 },
        { transform: at + 'scale(1) rotate(-3deg)', opacity: 1, offset: 0.22 },
        { transform: at + 'scale(1) rotate(-3deg)', opacity: 1, offset: 0.8 },
        { transform: at + 'scale(1.15) rotate(-3deg)', opacity: 0 },
      ], { duration: 1500, fill: 'both', done: function () { el.remove(); } });
    }

    return { run: run, later: later, hurry: hurry, fly: fly, leave: leave, burn: burn, sparks: sparks, chips: chips, shout: shout, still: still };
  }

  root.SH = root.SH || {};
  root.SH.cardTableMotion = create;
})(typeof window !== 'undefined' ? window : globalThis);
