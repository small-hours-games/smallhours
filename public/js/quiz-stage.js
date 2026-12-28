// SH.quizStage: the TV studio of the quiz games (Quiz, Music Quiz, Bluff Quiz). It fills the screen and
// keeps its elements between messages: call the functions with every state, only what is new moves.
// Look in public/css/quiz-stage.css. Sizes are in u: one pixel of a 1600x900 screen.
//
//   var s = SH.quizStage(document.getElementById('gameContent'), { colour: '#38bdf8', kind: 'quiz' });
//   s.scene('countdown'|'question'|'reveal'|'standings'|'end')   shows the parts of that scene; stops s.later timers
//   s.head({ left, right, hot })            small texts at the top (hot: a yellow label); s.status(text) stands in the clock's place
//   s.clock(timeLeft, timeTotal)            seconds; call it with every message. null hides it
//   s.title(text, { small })                the question, as large as it fits
//   s.media(el | null)                      beside the title: a box of 520 (music: 740) x the title's height; el fills it (100 %)
//   s.cards([{ key, label, shape, colour, text }])   2 to 13; without a colour a night-blue card. [] or null: none
//   s.cardState(key, 'normal'|'wrong'|'right'|'hidden')
//   s.land(key, ids, { points: { id: n }, fastest: id, note })   portraits fly from the podiums to the card
//   s.people([{ id, name, avatarHtml, score, place, streak, out }])   podiums; a score that grew counts up
//   s.locked(ids), s.badge(id, kind), s.gain({ id: n }), s.react(id, emoji)   on the podiums
//   s.strip({ top: [{ name, avatarHtml, score, place }], news } | null)   the news in one line, over the top of the picture
//   s.standings(rows | null)                rows climb from `was` to `place` after CLIMB_MS
//   s.solo({ name, avatarHtml, score, points, facts: [{ value, label }] } | null)   the same for one player
//   s.countdown(timeLeft, { title, lines }), s.big(text, sub), s.later(ms, fn), s.stageEl, s.destroy()
//
// locked, land, gain, people, strip, standings and solo take { quiet: true } as last argument: the end state at once,
// for a page that loads in the middle of a phase.
// Silent, except the clock: SH.quizSound('tick') in each of its last five seconds.
(function () {
  'use strict';
  if (typeof SH === 'undefined') return;

  var CLIMB_MS = 900, BIG_MS = 1600, W = 1600, H = 900, SIDE = 40;

  /* ---------- Pure pieces, tested in Node ---------- */

  /** How many lines `text` takes when a line holds `per` characters. */
  function linesOf(text, per) {
    var lines = 1, at = 0;
    String(text).split(/\s+/).forEach(function (word) {
      var len = word.length;
      if (at && at + 1 + len > per) { lines++; at = 0; }
      if (len > per) { lines += Math.ceil(len / per) - 1; at = len % per; } else at += (at ? 1 : 0) + len;
    });
    return lines;
  }
  /** The largest of `sizes` (falling) at which the text fits a box of w x h. */
  function textSize(text, w, h, sizes, lead) {
    for (var i = 0; i < sizes.length; i++) {
      if (linesOf(text, Math.max(1, Math.floor(w / (sizes[i] * 0.56)))) * sizes[i] * (lead || 1.18) <= h) return sizes[i];
    }
    return sizes[sizes.length - 1];
  }
  var TITLE = [76, 66, 58, 52, 46, 41, 37, 33, 30, 27, 24], ANSWER = [44, 40, 36, 32, 29, 26, 23, 21, 19, 17];

  /** Podiums for n people: one row to 10, then two rows of small ones. */
  function podiums(n) {
    var rows = n > 10 ? 2 : 1, per = Math.max(1, Math.ceil(n / rows)), gap = rows === 2 ? 8 : 12;
    var w = Math.min(rows === 2 ? 190 : 230, Math.floor((W - 2 * SIDE + gap) / per) - gap);
    return { rows: rows, per: per, gap: gap, w: w, h: rows === 2 ? 76 : 188, face: rows === 2 ? 46 : Math.min(108, w - 40), zone: rows === 2 ? 160 : 188 };
  }
  /** Where the title, the cards and the podiums are, for so many cards and people. */
  function plan(cards, people) {
    var foot = podiums(people), rowsFor = cards <= 4 ? Math.ceil(cards / 2) : cards <= 6 ? 3 : Math.ceil(cards / 3);
    var cols = cards <= 6 ? 2 : 3;
    var size = rowsFor <= 2 ? { h: 124, gap: 42, face: 58 } : rowsFor === 3 ? { h: 92, gap: 32, face: 46 } : rowsFor === 4 ? { h: 74, gap: 26, face: 38 } : { h: 62, gap: 22, face: 34 };
    var bottom = H - 22, top = 104, footTop = bottom - foot.zone;
    var cardsH = cards ? rowsFor * (size.h + size.gap) : 0, cardsTop = footTop - 12 - cardsH;
    return {
      foot: foot, footTop: footTop, cols: cols, rows: rowsFor, card: { w: Math.floor((W - 2 * SIDE - 24 * (cols - 1)) / cols), h: size.h, gap: size.gap, face: size.face },
      cardsTop: cardsTop, title: { top: top, h: (cards ? cardsTop - 18 : footTop - 40) - top },
    };
  }
  /** One column to 8 rows, then two. */
  function table(n) {
    var cols = n > 8 ? 2 : 1, per = Math.ceil(n / cols), h = Math.min(cols === 1 ? 96 : 84, Math.floor(740 / per));
    return { cols: cols, per: per, w: cols === 1 ? 1160 : 748, h: h, top: 110 + Math.max(0, (740 - per * h) / 2) };
  }
  function slotAt(t, i) {
    var col = Math.floor(i / t.per);
    return { x: (W - t.cols * t.w - (t.cols - 1) * 24) / 2 + col * (t.w + 24), y: t.top + (i % t.per) * t.h };
  }
  /** The order of the rows by a field; equal ones keep the order they came in. */
  function slots(rows, field) {
    var out = {};
    rows.map(function (r, i) { return { id: r.id, v: r[field] == null ? r.place : r[field], i: i }; })
      .sort(function (a, b) { return a.v - b.v || a.i - b.i; }).forEach(function (r, i) { out[r.id] = i; });
    return out;
  }

  var SHAPES = { triangle: 'M50 8 96 90 4 90Z', diamond: 'M50 2 98 50 50 98 2 50Z', circle: 'M50 4a46 46 0 1 0 .01 0Z', square: 'M8 8H92V92H8Z' };
  var ANSWERS = [
    { label: 'A', shape: 'triangle', colour: '#fb7185' }, { label: 'B', shape: 'diamond', colour: '#38bdf8' },
    { label: 'C', shape: 'circle', colour: '#34d399' }, { label: 'D', shape: 'square', colour: '#facc15' },
  ];
  var BADGES = { double: '×2', fifty: '½', freeze: '❄' };

  /* ---------- Small helpers ---------- */
  function node(cls, parent, tag) {
    var n = document.createElement(tag || 'div');
    n.className = cls;
    if (parent) parent.appendChild(n);
    return n;
  }
  function text(n, s) { s = s == null ? '' : String(s); if (n._text !== s) { n._text = s; n.textContent = s; } }
  function face(n, html) { html = html || ''; if (n._html !== html) { n._html = html; n.innerHTML = html; } }
  function css(n, key, v) { var had = n._css || (n._css = {}); if (had[key] !== v) { had[key] = v; n.style.setProperty(key, v); } }
  // Rounded down: three cards rounded up do not fit in their row.
  function u(v) { return 'calc(' + (Math.floor(v * 10 + 1e-6) / 10) + ' * var(--u))'; }
  function still() { return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches; }
  /** Play a CSS animation class once, also when it has just played. */
  function play(n, cls) { n.classList.remove(cls); void n.offsetWidth; n.classList.add(cls); }
  function number(n) { return String(Math.round(Number(n) || 0)); }
  function signed(n) { return (n > 0 ? '+' : n < 0 ? '−' : '') + number(Math.abs(n)); }

  function quizStage(root, opts) {
    opts = opts || {};
    if (root._quizStage) {
      if (root._quizStage.el.parentNode === root) return root._quizStage;
      root._quizStage.destroy();   // the page emptied the game area
    }
    var el = node('qs is-' + (opts.kind || 'quiz'), root);
    el.style.setProperty('--c', opts.colour || '#38bdf8');
    node('qs-ground', el);
    var room = node('qs-room', el);

    var head = node('qs-head', room);
    var side = node('qs-side', head), left = node('qs-left', side), hot = node('qs-hot', side), mid = node('qs-mid', head), right = node('qs-right', head);
    var clockEl = node('qs-clock', mid), bar = node('qs-bar', node('qs-track', clockEl)), secs = node('qs-secs', clockEl), status = node('qs-status', mid);
    clockEl.hidden = status.hidden = true;

    var top = node('qs-top', room), titleEl = node('qs-title', top), titleText = node('qs-title-text', titleEl), mediaEl = node('qs-media', top);
    mediaEl.hidden = true;
    var cardsEl = node('qs-cards', room), peopleEl = node('qs-people', room), standEl = node('qs-standings', room), soloEl = node('qs-solo', room), openEl = node('qs-open', room);
    var stripEl = node('qs-strip', room), stripTop = node('qs-strip-top', stripEl), stripNews = node('qs-strip-news', stripEl), stripKey = '';
    var airEl = node('qs-air', room), endEl = node('qs-end', el), bigEl = node('qs-big', el), bigText = node('qs-big-text', bigEl), bigSub = node('qs-big-sub', bigEl);
    bigEl.hidden = true;

    var dead = false, sceneName = '', timers = [], own = [], counts = new Map();
    var cards = {}, cardOrder = [], persons = {}, order = [], landed = {}, lockedIds = {}, rows = {}, soloParts = null, openParts = null;
    var mediaW = opts.kind === 'music' ? 740 : 520, titleNow = '', titleSmall = false, layoutKey = '', size = plan(0, 1), bigTimer = null, clock = { end: 0, total: 0, timer: null, last: null };

    /* ---------- Timers ---------- */
    function later(ms, fn, list) {
      list = list || timers;
      var id = setTimeout(function () { list.splice(list.indexOf(id), 1); if (!dead) fn(); }, ms);
      list.push(id);
      return id;
    }
    function drop(list) { list.splice(0).forEach(function (id) { clearTimeout(id); }); }
    function stopCount(n) { if (counts.has(n)) { clearInterval(counts.get(n)); counts.delete(n); } }
    /** A number that climbs to `to`. Only its text changes. */
    function count(n, from, to, ms) {
      stopCount(n);
      if (!(ms > 0) || from === to || still()) { text(n, number(to)); return; }
      var start = Date.now();
      text(n, number(from));
      counts.set(n, setInterval(function () {
        var t = Math.min(1, (Date.now() - start) / ms);
        text(n, number(from + (to - from) * (1 - Math.pow(1 - t, 3))));
        if (t >= 1) stopCount(n);
      }, 50));
    }

    /* ---------- Size ---------- */
    function measure() {
      var w = el.clientWidth, h = el.clientHeight;
      if (w && h) el.style.setProperty('--u', Math.min(w / W, h / H).toFixed(4) + 'px');
    }
    function layout() {
      var key = cardOrder.length + '/' + order.length;
      if (key === layoutKey) return;
      layoutKey = key;
      size = plan(cardOrder.length, order.length);
      css(top, '--media-w', u(mediaW)); css(top, 'top', u(size.title.top)); css(top, 'height', u(size.title.h));
      css(cardsEl, 'top', u(size.cardsTop));
      css(cardsEl, '--card-w', u(size.card.w)); css(cardsEl, '--card-h', u(size.card.h)); css(cardsEl, '--card-gap', u(size.card.gap)); css(cardsEl, '--face', u(size.card.face));
      css(peopleEl, 'top', u(size.footTop)); css(peopleEl, 'height', u(size.foot.zone));
      css(peopleEl, '--seat-w', u(size.foot.w)); css(peopleEl, '--seat-h', u(size.foot.h)); css(peopleEl, '--face', u(size.foot.face)); css(peopleEl, '--seat-gap', u(size.foot.gap));
      peopleEl.classList.toggle('is-small', size.foot.rows === 2);
      cardsEl.classList.toggle('is-many', size.rows > 2);
      cardOrder.forEach(sizeCard);
      sizeTitle();
    }
    /** The estimate first; the real letters decide. */
    function fit(n, box, sizes, first) {
      var i = Math.max(0, sizes.indexOf(first));
      css(n, 'font-size', u(sizes[i]));
      while (i < sizes.length - 1 && box.clientHeight && (n.scrollHeight > box.clientHeight + 1 || n.scrollWidth > box.clientWidth + 1)) css(n, 'font-size', u(sizes[++i]));
    }
    function sizeTitle() {
      if (!titleNow) return;
      var w = W - 2 * SIDE - 80 - (mediaEl.hidden ? 0 : mediaW + 24);
      fit(titleText, titleEl, TITLE, textSize(titleNow, w, size.title.h - 28, titleSmall ? TITLE.slice(3) : TITLE));
    }
    function sizeCard(key) {
      var c = cards[key], label = c.badge.hidden ? 40 : size.card.h + 24;
      fit(c.text, c.words, ANSWER, textSize(c.now, size.card.w - label - 24, size.card.h - 12, ANSWER));
    }

    /* ---------- Scenes ---------- */
    function scene(name) {
      if (dead || name === sceneName) return;
      drop(timers);
      // Straight from one question to the next: hide everything for a moment, so the new one comes in like the others.
      var next = name === 'question' && sceneName === 'reveal';
      if (next) { el.setAttribute('data-scene', ''); void el.offsetWidth; }
      sceneName = name;
      el.setAttribute('data-scene', name);
      if (name !== 'standings') { standings(null); solo(null); }
      if (name !== 'reveal') { clearLanded(); gain(null); strip(null); }
      if (next || (name !== 'reveal' && name !== 'question')) { setClock(null); setStatus(''); setLocked([]); clearBadges(); }
      if (name !== 'reveal') { drop(own); airEl.textContent = ''; }
      if (name === 'end') hideBig();
      if (name !== 'countdown' && openParts) { clearInterval(openParts.timer); openParts.timer = null; }
      measure();
      layoutKey = '';
      layout();
    }

    /* ---------- The top line and the clock ---------- */
    function setHead(d) {
      d = d || {};
      text(left, d.left); text(hot, d.hot); text(right, d.right);
      left.hidden = !d.left; hot.hidden = !d.hot; right.hidden = !d.right;
    }
    function setStatus(s) { text(status, s); status.hidden = !s; if (s) setClock(null); }
    function setClock(timeLeft, timeTotal) {
      if (timeLeft == null) {
        clearTimeout(clock.timer);
        clock.end = 0; clock.timer = null;
        clockEl.hidden = true;
        return;
      }
      var end = Date.now() + Math.max(0, timeLeft) * 1000;
      if (clock.end && clock.total === timeTotal && Math.abs(end - clock.end) < 400) return;
      clock.end = end; clock.total = timeTotal; clock.last = null;
      setStatus('');
      clockEl.hidden = false;
      // One transition to the end: the compositor draws it, no script runs in between.
      bar.style.transition = 'none';
      bar.style.transform = 'scaleX(' + Math.min(1, timeTotal ? timeLeft / timeTotal : 1).toFixed(4) + ')';
      void bar.offsetWidth;
      bar.style.transition = 'transform ' + Math.round(Math.max(0, timeLeft) * 1000) + 'ms linear';
      bar.style.transform = 'scaleX(0)';
      tick();
    }
    function tick() {
      clearTimeout(clock.timer);
      if (dead || !clock.end) return;
      var leftMs = clock.end - Date.now(), n = Math.max(0, Math.ceil(leftMs / 1000));
      if (n !== clock.last) {
        text(secs, n);
        clockEl.classList.toggle('is-last', n <= 5);
        if (n <= 5 && n > 0 && clock.last !== null) { play(secs, 'is-beat'); if (SH.quizSound) SH.quizSound('tick'); }
        clock.last = n;
      }
      if (leftMs > 0) clock.timer = setTimeout(tick, Math.max(20, leftMs - (n - 1) * 1000 + 5));
    }

    /* ---------- Title and picture ---------- */
    function title(s, o) {
      s = s == null ? '' : String(s);
      var small = !!(o && o.small);
      if (s === titleNow && small === titleSmall) return;
      titleNow = s; titleSmall = small;
      text(titleText, s);
      titleEl.hidden = !s;
      sizeTitle();
    }
    function media(n) {
      if ((mediaEl.firstChild || null) === (n || null)) return;
      while (mediaEl.firstChild) mediaEl.removeChild(mediaEl.firstChild);
      mediaEl.hidden = !n;
      if (n) mediaEl.appendChild(n);
      sizeTitle();
    }

    /* ---------- Answer cards ---------- */
    function makeCard(key) {
      var c = { el: node('qs-card', cardsEl), state: 'normal', now: '' };
      c.glow = node('qs-card-glow', c.el);
      c.face = node('qs-card-face', c.el);
      c.badge = node('qs-badge', c.face, 'span');
      c.words = node('qs-card-words', c.face);
      c.text = node('qs-card-text', c.words, 'span');
      c.strip = node('qs-land', c.el);
      c.note = node('qs-note', c.strip, 'span');
      c.note.hidden = true;
      c.el.setAttribute('data-key', key);
      return c;
    }
    function setCards(list) {
      list = list || [];
      var keys = list.map(function (d) { return String(d.key); });
      cardOrder.filter(function (k) { return keys.indexOf(k) < 0; }).forEach(function (k) { cards[k].el.remove(); delete cards[k]; delete landed[k]; });
      var moved = keys.join('\n') !== cardOrder.join('\n'), changed = [];
      cardOrder = keys;
      list.forEach(function (d, i) {
        var c = cards[keys[i]] || (cards[keys[i]] = makeCard(keys[i]));
        css(c.el, '--i', String(i));
        if (moved) cardsEl.appendChild(c.el);
        css(c.el, '--k', d.colour || '#25428a');
        c.el.classList.toggle('is-plain', !d.colour);
        var sign = (d.shape || '') + '|' + (d.label || '');
        if (c.sign !== sign) {
          c.sign = sign;
          c.badge.hidden = !d.shape && !d.label;
          c.badge.innerHTML = SHAPES[d.shape] ? '<svg viewBox="0 0 100 100" aria-hidden="true"><path d="' + SHAPES[d.shape] + '"/></svg>' : '';
          c.badge.classList.toggle('is-triangle', d.shape === 'triangle');
          c.badge.classList.toggle('is-bare', !d.shape);
          text(node('', c.badge, 'b'), d.label);
          c.now = null;
        }
        var words = d.text == null ? '' : String(d.text);
        if (c.now !== words) { c.now = words; text(c.text, words); changed.push(keys[i]); }
      });
      if (cardOrder.length + '/' + order.length !== layoutKey) layout(); else changed.forEach(sizeCard);
    }
    function cardState(key, state) {
      var c = cards[key];
      if (!c || c.state === state) return;
      c.state = state;
      ['wrong', 'right', 'hidden'].forEach(function (k) { c.el.classList.toggle('is-' + k, k === state); });
    }
    function rectOf(n) { return n && n.getBoundingClientRect ? n.getBoundingClientRect() : null; }
    function fly(n, from, to, delay) {
      if (!from || !to || !n.animate || !to.width || !from.width) return;
      n.animate([
        { transform: 'translate(' + (from.left - to.left) + 'px,' + (from.top - to.top) + 'px) scale(' + (from.width / to.width).toFixed(3) + ')' },
        { transform: 'translate(0,' + (-to.height * 0.35).toFixed(1) + 'px) scale(1.12)', offset: 0.78 },
        { transform: 'none' },
      ], { duration: 520, delay: delay, easing: 'cubic-bezier(0.3,0.1,0.3,1)', fill: 'backwards' });
    }
    function land(key, ids, o) {
      var c = cards[key];
      o = o || {};
      if (!c) return;
      var here = landed[key] || (landed[key] = {}), fresh = [];
      text(c.note, o.note); c.note.hidden = !o.note;
      (ids || []).forEach(function (id) {
        var chip = here[id];
        if (!chip) {
          chip = here[id] = { el: node('qs-chip', c.strip, 'span') };
          chip.face = node('qs-chip-face', chip.el, 'span');
          chip.points = node('qs-chip-points', chip.el, 'span');
          fresh.push(id);
        }
        face(chip.face, persons[id] && persons[id].html);
        var pts = o.points && o.points[id];
        text(chip.points, pts == null ? '' : signed(pts));
        chip.points.hidden = pts == null;
        chip.el.classList.toggle('has-points', pts != null);
        chip.el.classList.toggle('is-fastest', o.fastest != null && o.fastest === id);
      });
      // Points only where they fit; the podiums show everybody's.
      var n = Object.keys(here).length, wide = size.card.w / size.card.face;
      c.strip.classList.toggle('is-tight', n * 2.7 > wide);
      css(c.strip, '--over', n > 1 && n * 1.12 > wide * 0.86 ? Math.max(-0.7, (wide * 0.86 - n) / (n - 1)).toFixed(3) : '0.12');
      if (o.quiet || !fresh.length || still()) return;
      // All the measuring first, then all the moving.
      var ways = fresh.map(function (id) { return [rectOf(persons[id] && persons[id].face), rectOf(here[id].face)]; });
      fresh.forEach(function (id, i) { fly(here[id].face, ways[i][0], ways[i][1], Math.min(i * 60, 420)); });
    }
    function clearLanded() {
      Object.keys(landed).forEach(function (k) {
        Object.keys(landed[k]).forEach(function (id) { landed[k][id].el.remove(); });
      });
      Object.keys(cards).forEach(function (k) { text(cards[k].note, ''); cards[k].note.hidden = true; });
      landed = {};
    }

    /* ---------- People on their podiums ---------- */
    function makePerson(id) {
      var p = { el: node('qs-seat', peopleEl), score: null, badges: {} };
      p.el.setAttribute('data-player-id', id);
      p.block = node('qs-block', p.el);
      p.lit = node('qs-lit', p.block);
      p.name = node('qs-name', p.block, 'b');
      p.line = node('qs-line', p.block);
      p.value = node('qs-score', p.line, 'span');
      p.fire = node('qs-fire', p.line, 'span');
      p.hop = node('qs-hop', p.el);
      p.face = node('qs-face', p.hop, 'span');
      p.tick = node('qs-tick', p.hop, 'span'); text(p.tick, '✓');
      p.tags = node('qs-tags', p.hop);
      p.gain = node('qs-gain', p.el, 'span');
      p.fire.hidden = p.gain.hidden = true;
      return p;
    }
    function fire(n, streak) { n.hidden = !(streak >= 2); text(n, streak >= 2 ? streak : ''); n.classList.toggle('is-hot', streak >= 3); }
    function people(list, o) {
      list = list || [];
      var given = list.map(function (d) { return d.id; });
      order.filter(function (id) { return given.indexOf(id) < 0; }).forEach(function (id) { stopCount(persons[id].value); persons[id].el.remove(); delete persons[id]; delete lockedIds[id]; });
      // Everybody keeps the podium they have; who comes later stands last.
      order = order.filter(function (id) { return given.indexOf(id) >= 0; });
      list.forEach(function (d) {
        var p = persons[d.id];
        if (!p) { p = persons[d.id] = makePerson(d.id); order.push(d.id); }
        p.html = d.avatarHtml || '';
        face(p.face, p.html);
        // A portrait that loads late also reaches the cards it has landed on.
        Object.keys(landed).forEach(function (key) { if (landed[key][d.id]) face(landed[key][d.id].face, p.html); });
        text(p.name, d.name);
        fire(p.fire, d.out ? 0 : d.streak || 0);
        p.el.classList.toggle('is-out', !!d.out);
        p.el.classList.toggle('is-first', d.place === 1 && !d.out && d.score > 0 && list.length > 1);
        var score = Number(d.score) || 0;
        if (score !== p.score) { count(p.value, p.score || 0, score, p.score != null && score > p.score && !(o && o.quiet) ? 900 : 0); p.score = score; }
      });
      layout();
    }
    function setLocked(ids, o) {
      var now = {};
      (ids || []).forEach(function (id) {
        if (!persons[id]) return;
        now[id] = true;
        if (lockedIds[id]) return;
        persons[id].el.classList.add('is-locked');
        if (!(o && o.quiet)) play(persons[id].hop, 'is-hopping');
      });
      Object.keys(lockedIds).forEach(function (id) { if (!now[id] && persons[id]) { persons[id].el.classList.remove('is-locked'); persons[id].hop.classList.remove('is-hopping'); } });
      lockedIds = now;
    }
    function badge(id, kind) {
      var p = persons[id];
      if (!p) return;
      if (!kind) { p.tags.textContent = ''; p.badges = {}; return; }
      if (p.badges[kind] || !BADGES[kind]) return;
      p.badges[kind] = node('qs-tag is-' + kind, p.tags, 'span');
      text(p.badges[kind], BADGES[kind]);
    }
    function clearBadges() { Object.keys(persons).forEach(function (id) { if (Object.keys(persons[id].badges).length) badge(id, null); }); }
    function gain(points, o) {
      Object.keys(persons).forEach(function (id) {
        var p = persons[id], n = points && points[id];
        text(p.gain, n ? signed(n) : '');
        p.gain.hidden = !n;
        if (n && !(o && o.quiet)) play(p.gain, 'is-new');
      });
    }
    function react(id, emoji) {
      if (!persons[id] || airEl.children.length >= 24) return;
      var n = node('qs-react', airEl, 'span'), i = order.indexOf(id), f = size.foot;
      text(n, emoji);
      var row = Math.floor(i / f.per), inRow = Math.min(f.per, order.length - row * f.per);
      var x = W / 2 + ((i % f.per) - (inRow - 1) / 2) * (f.w + f.gap);
      css(n, 'left', u(x - 36 + (airEl.children.length % 3 - 1) * 18));
      css(n, 'top', u(size.footTop + row * 84 - 30));
      later(1700, function () { n.remove(); }, own);
    }

    /* ---------- The strip ---------- */
    /** Slides in from above; null slides it out. */
    function strip(d, o) {
      stripEl.classList.toggle('is-quiet', !!(o && o.quiet));
      stripEl.classList.toggle('is-in', !!d);
      if (!d) return;
      var key = JSON.stringify(d);
      if (key === stripKey) return;
      stripKey = key;
      stripTop.textContent = '';
      d.top.forEach(function (p) {
        var one = node('qs-strip-one' + (p.place === 1 ? ' is-first' : ''), stripTop);
        text(node('qs-strip-place', one, 'b'), p.place || ''); node('qs-strip-face', one, 'span').innerHTML = p.avatarHtml || '';
        text(node('qs-strip-name', one, 'span'), p.name); text(node('qs-strip-score', one, 'span'), number(p.score));
      });
      text(stripNews, d.news);
    }

    /* ---------- Standings ---------- */
    function put(n, at) { n.style.transform = 'translate(' + u(at.x) + ',' + u(at.y) + ')'; }
    function dropRow(id) { stopCount(rows[id].value); rows[id].el.remove(); delete rows[id]; }
    function standings(list, o) {
      if (!list || !list.length) { Object.keys(rows).forEach(dropRow); return; }
      var t = table(list.length), was = slots(list, 'was'), now = slots(list, 'place'), quiet = !!(o && o.quiet) || still();
      standEl.classList.toggle('is-two', t.cols === 2);
      css(standEl, '--row-w', u(t.w)); css(standEl, '--row-h', u(t.h - 8));
      Object.keys(rows).forEach(function (id) { if (!(id in now)) dropRow(id); });
      list.forEach(function (d) {
        var r = rows[d.id], made = !r;
        if (made) {
          r = rows[d.id] = { el: node('qs-row', standEl) };
          r.place = node('qs-row-place', r.el, 'span'); r.face = node('qs-row-face', r.el, 'span'); r.name = node('qs-row-name', r.el, 'b');
          r.fire = node('qs-fire', r.el, 'span'); r.up = node('qs-row-up', r.el, 'span'); r.points = node('qs-row-points', r.el, 'span');
          r.value = node('qs-row-score', r.el, 'span'); r.gap = node('qs-row-gap', r.el, 'span');
        }
        var key = [d.score, d.points, d.place, d.was, d.gap, now[d.id], list.length].join('|'), up = (d.was || d.place) - d.place;
        face(r.face, d.avatarHtml);
        text(r.name, d.name);
        fire(r.fire, d.out ? 0 : d.streak || 0);
        r.el.classList.toggle('is-out', !!d.out);
        if (r.key === key) return;
        r.key = key;
        text(r.points, d.points ? signed(d.points) : '');
        var before = d.score - (d.points || 0);
        function arrive() {
          text(r.place, d.place);
          text(r.up, up > 0 ? '▲ ' + up : '');
          text(r.gap, d.gap == null ? '' : d.gap > 0 ? '−' + number(d.gap) : d.score > 0 ? tr('In the lead') : '');
          r.el.classList.toggle('is-first', d.place === 1 && d.score > 0);   // nobody leads at 0
          r.el.classList.toggle('is-up', up > 0);
          put(r.el, slotAt(t, now[d.id]));
        }
        if (!made || quiet) { arrive(); count(r.value, 0, d.score, 0); return; }
        text(r.place, d.was || d.place);
        text(r.value, number(before));
        css(r.el, '--i', String(was[d.id]));
        put(r.el, slotAt(t, was[d.id]));
        later(CLIMB_MS, function () {
          if (rows[d.id] !== r || r.key !== key) return;
          arrive();
          count(r.value, before, d.score, 900);
        });
      });
    }
    function solo(d, o) {
      if (!d) { if (soloParts) { stopCount(soloParts.value); soloEl.textContent = ''; soloParts = null; } return; }
      var fresh = !soloParts;
      if (fresh) {
        soloParts = { face: node('qs-solo-face', soloEl, 'span'), name: node('qs-solo-name', soloEl, 'b'), value: node('qs-solo-score', soloEl, 'span'), points: node('qs-solo-points', soloEl, 'span'), facts: node('qs-solo-facts', soloEl), key: '' };
      }
      face(soloParts.face, d.avatarHtml);
      text(soloParts.name, d.name);
      text(soloParts.points, d.points ? signed(d.points) : '');
      var key = d.score + JSON.stringify(d.facts || []);
      if (key === soloParts.key) return;
      soloParts.key = key;
      count(soloParts.value, d.score - (d.points || 0), d.score, fresh && !(o && o.quiet) ? 1100 : 0);
      soloParts.facts.textContent = '';
      (d.facts || []).forEach(function (f) { var n = node('qs-fact', soloParts.facts); text(node('', n, 'b'), f.value); text(node('', n, 'span'), f.label); });
    }

    /* ---------- Opening and large words ---------- */
    function countdown(timeLeft, d) {
      d = d || {};
      scene('countdown');
      if (!openParts) {
        openParts = { title: node('qs-open-title', openEl), lines: node('qs-open-lines', openEl), number: node('qs-open-number', openEl), key: null, end: 0, last: null, timer: null };
        openParts.number.setAttribute('role', 'timer');
      }
      text(openParts.title, d.title);
      var key = JSON.stringify(d.lines || []);
      if (openParts.key !== key) {
        openParts.key = key;
        openParts.lines.textContent = '';
        (d.lines || []).forEach(function (line, i) {
          var n = node('qs-open-line', openParts.lines);
          css(n, '--i', String(i));
          text(node('qs-open-n', n, 'span'), i + 1); text(node('', n, 'span'), line);
        });
      }
      var end = Date.now() + Math.max(0, timeLeft == null ? 5 : timeLeft) * 1000;
      if (openParts.timer && Math.abs(end - openParts.end) < 400) return;
      openParts.end = end;
      openParts.last = null;
      clearInterval(openParts.timer);
      openParts.timer = setInterval(beat, 100);
      beat();
    }
    function beat() {
      var n = Math.max(0, Math.ceil((openParts.end - Date.now()) / 1000));
      if (n !== openParts.last) { openParts.last = n; text(openParts.number, n || tr('Go')); openParts.number.classList.toggle('is-word', !n); play(openParts.number, 'is-beat'); }
      if (!n) { clearInterval(openParts.timer); openParts.timer = null; }
    }
    function hideBig() { clearTimeout(bigTimer); bigTimer = null; bigEl.hidden = true; }
    function big(s, sub) {
      hideBig();
      text(bigText, s); text(bigSub, sub); bigSub.hidden = !sub;
      bigEl.hidden = false;
      bigTimer = setTimeout(hideBig, BIG_MS);
    }

    function resized() { measure(); sizeTitle(); cardOrder.forEach(sizeCard); }
    function destroy() {
      if (dead) return;
      dead = true;
      drop(timers); drop(own);
      counts.forEach(function (id) { clearInterval(id); }); counts.clear();
      clearTimeout(clock.timer); clearTimeout(bigTimer);
      if (openParts) clearInterval(openParts.timer);
      if (typeof removeEventListener === 'function') removeEventListener('resize', resized);
      while (mediaEl.firstChild) mediaEl.removeChild(mediaEl.firstChild);
      el.remove();
      if (root._quizStage === api) root._quizStage = null;
    }

    var api = {
      el: el, stageEl: endEl, scene: scene, head: setHead, status: setStatus, clock: setClock, title: title, media: media,
      cards: setCards, cardState: cardState, land: land, clearLanded: clearLanded, people: people, locked: setLocked, badge: badge, gain: gain,
      react: react, strip: strip, standings: standings, solo: solo, countdown: countdown, big: big, later: function (ms, fn) { return later(ms, fn); }, destroy: destroy,
    };
    root._quizStage = api;
    if (typeof addEventListener === 'function') addEventListener('resize', resized);
    measure();
    // Letters that arrive late have another width.
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { if (!dead) resized(); });
    return api;
  }

  quizStage.ANSWERS = ANSWERS;
  quizStage.SHAPES = SHAPES;
  quizStage.CLIMB_MS = CLIMB_MS;
  quizStage.pure = { linesOf: linesOf, textSize: textSize, podiums: podiums, plan: plan, table: table, slotAt: slotAt, slots: slots, TITLE: TITLE, ANSWER: ANSWER, W: W, H: H };
  SH.quizStage = quizStage;
})();
