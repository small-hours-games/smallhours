// Everything that moves on the shared TV table (public/js/card-table.js). Only transform and
// opacity, each move once. The card itself flies (not a copy), so it lands exactly where it stays.
(function (root) {
  'use strict';

  /** createCardTableMotion(air): air is the layer above the table for chips, big words and sparks. */
  function create(air) {
    var running = [], timers = [], blank = [], filling = 0, still = tcReducedMotion;

    function run(el, frames, o) {
      if (!el.animate) return null;
      var a = el.animate(frames, o), open = true;
      running.push(a);
      a.onfinish = a.oncancel = function () {
        var at = running.indexOf(a);
        if (at >= 0) running.splice(at, 1);
        if (open && o.done) o.done();
        open = false;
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
      blank.splice(0).forEach(function (job) { fill(job.el); });
      timers.splice(0).forEach(function (job) { cancelAnimationFrame(job.frame); clearTimeout(job.time); });
      running.slice().forEach(end);
    }
    function end(a) { try { a.finish(); } catch (e) { a.cancel(); } }
    /** A card made without its picture gets it now. */
    function fill(el) { if (el._fill) el._fill(); }
    /** Cards that wait for their turn to fly get their pictures one a frame: many at once stop a TV. */
    function fillNext() {
      var job = blank.shift();
      if (job) { fill(job.el); if (job.then) job.then(performance.now() - job.at); }
      filling = blank.length ? requestAnimationFrame(fillNext) : 0;
    }
    /** How a card lies, as a transform, once anything that still moves it is done. */
    function lies(el) {
      fill(el);
      if (el.getAnimations) el.getAnimations().forEach(function (a) { end(a); a.cancel(); });   // cancel: one that ended may still hold the card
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

    /** Where cards lie, read for all of them before any starts to move: mixing the two is slow. */
    function measure(els) {
      els.forEach(function (el) { if (el.getAnimations) el.getAnimations().forEach(function (a) { end(a); a.cancel(); }); });
      return els.map(function (el) {
        var tf = getComputedStyle(el).transform;
        return { base: tf === 'none' ? '' : tf, to: el.getBoundingClientRect(), w: el.offsetWidth };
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
      if (!el) return 0;
      if (!from || !from.width || still() || !el.animate) { fill(el); return 0; }
      var is = o.is || measure([el])[0], base = is.base, to = is.to, w = is.w;
      if (!w) { fill(el); return 0; }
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
      if (el._fill && delay > 40) {
        blank.push({ el: el, at: performance.now(), then: o.flip ? turnOver : null });
        if (!filling) filling = requestAnimationFrame(fillNext);
      } else { fill(el); if (o.flip) turnOver(0); }
      lift(el, ms + delay);
      return ms + delay;
      /** late: ms since the flight was started. */
      function turnOver(late) {
        var back = cover(el), wait = delay - late;
        run(back, [{ opacity: 1 }, { opacity: 1, offset: 0.5 }, { opacity: 0, offset: 0.52 }, { opacity: 0 }],
          { duration: ms, delay: wait, fill: 'both', done: function () { back.remove(); } });
        var inner = el.firstElementChild;
        [inner, back].forEach(function (x) {
          run(x, [{ transform: 'scaleX(1)', offset: 0.25 }, { transform: 'scaleX(.04)', offset: 0.51 }, { transform: 'scaleX(1)', offset: 0.77 }], { duration: ms, delay: wait });
        });
      }
    }

    /**
     * Cards that lie there turn from their back to their face, one after the other. o: ms (one
     * card), gap (between two), delay, from (a rect: they all come from there first, face down),
     * each(i): when card i shows its face. Returns when the last one lies open, in ms from now.
     */
    function flip(els, o) {
      o = o || {};
      els = els.filter(function (el) { return el && (!el._look || el._look.indexOf('up') === 0); });
      if (!els.length || still() || !els[0].animate) return 0;
      var ms = o.ms || 460, gap = o.gap == null ? 260 : o.gap, come = 0, wait = o.delay || 0;
      els.forEach(fill);
      var is = measure(els);
      if (o.from) els.forEach(function (el, i) { come = Math.max(come, fly(el, o.from, { is: is[i], delay: wait + 1 + i * 90, ms: 380, arc: 1.05 })); });
      var start = Math.max(come + (come ? 120 : 0), wait), lead = 0;
      els.forEach(function (el, i) {
        var back = cover(el), face = el.firstElementChild, at = start + i * gap, all = at + ms, half = (at + ms * 0.45) / all;
        lead = Math.max(lead, all);
        // One animation from now to the end, so the back is there from the first frame on.
        run(back, [{ transform: 'none', opacity: 1, offset: 0 }, { transform: 'none', opacity: 1, offset: at / all, easing: 'ease-in' }, { transform: 'translateY(-7%) scale(.03, 1.08)', opacity: 1, offset: half }, { transform: 'scale(.03, 1)', opacity: 0, offset: Math.min(1, half + 0.001) }, { transform: 'scale(.03, 1)', opacity: 0, offset: 1 }],
          { duration: all, fill: 'both', done: function () { back.remove(); } });
        run(face, [{ transform: 'scale(.03, 1)', opacity: 0, offset: 0 }, { transform: 'scale(.03, 1)', opacity: 0, offset: Math.max(0, half - 0.001) }, { transform: 'translateY(-7%) scale(.03, 1.08)', opacity: 1, offset: half, easing: 'cubic-bezier(.2, .9, .3, 1)' }, { transform: 'none', opacity: 1, offset: 1 }], { duration: all });
        if (o.each) later(at + ms * 0.45, function () { o.each(i); });
      });
      return lead;
    }
    /** A back on top of a card, until it has been turned. */
    function cover(el) {
      var back = document.createElement('div');
      back.className = 'ct-flip';
      back.innerHTML = renderTableCard(null, { facedown: true, dataId: '' });
      el.appendChild(back);
      return back;
    }

    /**
     * Cards leave the table for good: they move to the air layer, so the groups they lay in can
     * show the next cards at once, and are removed when they arrive. Returns ms.
     */
    function collect(els, to, o) {
      o = o || {};
      if (!els.length) return 0;
      if (still() || !to || !els[0].animate) { els.forEach(function (el) { el.remove(); }); return 0; }
      var gap = Math.min(o.gap == null ? 40 : o.gap, 700 / els.length), ms = o.ms || 420, a = air.getBoundingClientRect();
      els.forEach(fill);
      var seen = measure(els).map(function (m, i) { var r = m.to; return { el: els[i], tf: m.base, w: m.w, x: r.left + r.width / 2 - a.left, y: r.top + r.height / 2 - a.top }; });
      var tx = to.left + to.width / 2 - a.left, ty = to.top + to.height / 2 - a.top;
      seen.forEach(function (s, i) {
        var m = /matrix\(([^)]+)\)/.exec(s.tf), v = m ? m[1].split(',').map(Number) : [1, 0], turn = Math.atan2(v[1], v[0]) * 180 / Math.PI;
        var h = s.w * 1.42, k = Math.min(1, Math.max(0.4, (to.width || s.w) / s.w)), st = s.el.style;
        st.setProperty('--tc-w', s.w + 'px');
        st.transform = at(s.x, s.y, turn, 1);
        st.zIndex = i + 1;   // as they lie: the top one leaves first
        s.el._gone = true;
        if (!s.w) { s.el.remove(); return; }
        air.appendChild(s.el);
        run(s.el, [
          { transform: at(s.x, s.y, turn, 1), opacity: 1 },
          { transform: at(tx, ty, 0, k), opacity: 1, offset: 0.9 },
          { transform: at(tx, ty, 0, k), opacity: 0 },
        ], { duration: ms, delay: (els.length - 1 - i) * gap, easing: 'cubic-bezier(.5, 0, .25, 1)', fill: 'both', done: function () { s.el.remove(); } });
        function at(x, y, r, k) { return 'translate(' + (x - s.w / 2).toFixed(1) + 'px,' + (y - h / 2).toFixed(1) + 'px) rotate(' + r.toFixed(1) + 'deg) scale(' + k.toFixed(3) + ')'; }
      });
      return ms + (els.length - 1) * gap;
    }

    /** Cards leave the place where they lie for a rect, and are gone. */
    function leave(els, to, o) {
      o = o || {};
      var ms = o.ms || TC_DRAW_MS;
      if (still()) return 0;
      els.forEach(function (el, i) {
        el._gone = true;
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
        el._gone = true;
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

    /** Small things flying apart: 'ember', 'chip', or 'suit' (the deck's own suits, for the winner). */
    function sparks(rect, n, kind, reach) {
      if (still()) return;
      var suits = 'hsdc', far = air.offsetWidth * (kind === 'suit' ? 0.42 : 0.13) * (reach || 1);
      for (var i = 0; i < n; i++) (function (i) {
        var el = box(rect, 'ct-spark ct-spark-' + kind + ' is-' + suits[i % 4]);
        if (kind === 'suit') el.innerHTML = tcSuitSvg(suits[i % 4]);
        var a = (i + Math.random() * 0.6) / n * Math.PI * 2, d = far * (0.55 + Math.random() * 0.45);
        var x = Math.cos(a) * d, y = Math.sin(a) * d * (kind === 'suit' ? 0.6 : 1);
        run(el, [
          { transform: 'translate(-50%,-50%) scale(.3)', opacity: 1 },
          { transform: 'translate(-50%,-50%) translate(' + x.toFixed(0) + 'px,' + y.toFixed(0) + 'px) rotate(' + (i * 47 % 360) + 'deg) scale(1)', opacity: 1, offset: 0.55 },
          { transform: 'translate(-50%,-50%) translate(' + (x * 1.1).toFixed(0) + 'px,' + (y + far * 0.35).toFixed(0) + 'px) rotate(' + (i * 47 % 360 + 120) + 'deg) scale(.8)', opacity: 0 },
        ], { duration: kind !== 'suit' ? 700 : reach ? 1300 : 2200, easing: 'cubic-bezier(.1, .7, .4, 1)', fill: 'both', done: function () { el.remove(); } });
      })(i);
    }

    /**
     * Chips slide from one rect to another, one after the other: a list of { from, to, n, amount
     * (how many and which colours), most }. Returns when the last is there. The flying chips are
     * used again, and unseen ones stay drawn (card-table.css): layers that come and go stop a TV.
     */
    var pool = [];
    function chips(list) {
      list = list.filter(function (x) { return x.from && x.to; });
      if (still() || !list.length) return 0;
      var a = air.getBoundingClientRect(), long = 0;   // read once, before anything is written
      list.forEach(function (x) {
        var kinds = x.amount ? SH.cardTableCards.chipsFor(x.amount) : null, n = Math.max(1, Math.min(x.most || 8, x.n || (kinds ? kinds.length : 4)));
        var gap = Math.min(55, 220 / n), left = x.to.left + x.to.width / 2, top = x.to.top + x.to.height / 2;
        var dx = x.from.left + x.from.width / 2 - left, dy = x.from.top + x.from.height / 2 - top;
        for (var i = 0; i < n; i++) one(i);
        long = Math.max(long, 520 + n * gap);
        function one(i) {
          var el = pool.pop(), at = 'translate(-50%,-50%) translate(' + (i * 5 - n * 2.5).toFixed(0) + 'px,' + (-i * 4) + 'px)';
          if (!el) { el = document.createElement('div'); el.className = 'ct-chip is-fly'; air.appendChild(el); }
          el.style.left = (left - a.left) + 'px';
          el.style.top = (top - a.top) + 'px';
          if (kinds) el.style.setProperty('--chip', SH.cardTableCards.chipColor(kinds[i % kinds.length])); else el.style.removeProperty('--chip');
          run(el, [
            { transform: 'translate(-50%,-50%) translate(' + dx.toFixed(0) + 'px,' + dy.toFixed(0) + 'px)', opacity: 1 },
            { transform: at, opacity: 1, offset: 0.9 },
            { transform: at, opacity: 0.002 },
          ], { duration: 520, delay: i * gap, easing: 'cubic-bezier(.3, 0, .2, 1)', fill: 'both', done: function () { el.getAnimations().forEach(function (y) { y.cancel(); }); pool.push(el); } });
        }
      });
      return long;
    }

    return { run: run, measure: measure, later: later, hurry: hurry, fly: fly, flip: flip, collect: collect, leave: leave, burn: burn, sparks: sparks, chips: chips, box: box, still: still };
  }

  root.SH = root.SH || {};
  root.SH.cardTableMotion = create;
})(typeof window !== 'undefined' ? window : globalThis);
