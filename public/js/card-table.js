// SH.cardTable: the one table every card game uses on the TV. It fills the screen, keeps its
// elements between updates (cards in the air and robots are never cut off), and knows seats by
// player id and named places in the middle. Look in public/css/card-table.css, seat places in
// card-table-seats.js, cards in card-table-cards.js, movement in card-table-motion.js, the turn
// light in card-table-light.js, robots in card-table-robots.js, the ending in card-table-end.js.
//
//   const t = SH.cardTable(document.getElementById('gameContent'), {
//     color: '#facc15',                                       // the game's own colour
//     seat: n => ({ w: 370, h: 232, max: 1.3 }),              // size of a seat at scale 1 (u)
//     mid: { w: 600, h: 250, min: 0.9, max: 1.4 },            // size of the row of places
//     places: { deck: { size: 150, lay: 'deck' }, pile: { size: 230, lay: 'pile' } },
//     centre: 'pile',                                         // this place never leaves the middle line
//     dealer: false,                                          // true: the top is the house's
//   });
//   t.seats([{ id, value, turn, out, marks, groups, note }]); // everybody, in playing order
//   t.place('pile', { cards, count });  t.say('Bo\'s turn');  t.rule('Play 4 or higher');
//
// Movement. Every one returns the ms it takes; go on with t.due(ms, fn), which also runs when the
// next message hurries this one (t.later does not). Silent, except t.moment, which has its sound.
//   t.flip(els, { gap, from, each })   cards already shown with their face turn from back to face, one by
//                                      one; from: 'deck' brings them in face down first
//   t.start('deck', { then, again, after })   the opening of a game: covered cards, shuffle, deal, robots;
//                                      then() runs when all cards lie there. A new hand: again: true, and
//                                      after: the ms t.collect takes
//   t.collect('seats', 'deck')         sweep cards away: a place, 'seats', 'seat:<id>' or a list. Call it
//                                      BEFORE showing the new state, then t.deal('deck', { delay: ms })
// t.finish({ id, title, note, places, last }) is the ending, with its sound; note: one line that says why. The same
// for every game: SH.cardTableName(id), cardTableFace(id), cardTableNth(2) ('2nd'), cardTableRanks(ids, value) (the
// same value is the same place), cardTableMoney(25000) ('25 000'), cardTableWords(text, names), cardTableLeave().
//   t.moment(kind, text, where)        'burn' | 'gin' | 'knock' | 'blackjack' | 'allin' | 'bust' | 'win'
//   t.chips(from, to, n, { amount })   chips slide: 'seat:<id>:bet' -> 'pot' -> 'seat:<id>'. Many at once: a list of
//                                      { from, to, amount }, so all places are read before anything moves
// Chips by amount: a place { size: 44, lay: 'chips', at: 'foot' } shown with t.place('pot', { amount: 420 }),
// and a seat's group { id: 'bet', where: 'table', lay: 'chips', size: 34, amount: 40 }.
(function (root) {
  'use strict';

  function esc(s) { return tcEscape(s); }
  var GAP = 30;   // between places in the middle, at scale 1 (.ct-row in card-table.css)
  function isBot(id) { return /^bot_/.test(String(id)); }
  function persona(id) { return SH.aiPersona ? SH.aiPersona(id) : null; }

  function pageName(id) {
    var names = (typeof state !== 'undefined' && state.playerNames) || {};
    return names[id] || (persona(id) || {}).name || 'Player';
  }
  function pageFace(id) {
    if (isBot(id)) return (persona(id) || {}).avatar || '\u{1F916}';
    var s = typeof state !== 'undefined' ? state : {};
    var p = (s.players || []).find(function (x) { return x.playerId === id; });
    return (s.playerAvatars || {})[id] || (p && p.avatar) || '\u{1F464}';
  }

  /** 1 -> '1st', 2 -> '2nd' ... for places at the table. */
  function nth(n) { return n + (['', 'st', 'nd', 'rd'][n] || 'th'); }
  /** { id: 2, ... }: places after the winner, for ids in order (best first). The same value is the same place. */
  function ranks(ids, value) {
    var out = {};
    ids.forEach(function (id) { out[id] = ids.findIndex(function (x) { return value(x) === value(id); }) + 2; });
    return out;
  }
  /** 980, 9800, 25 000, 1 000 020: spaces from five digits on, never broken over two lines. */
  function money(n) {
    var s = String(Math.round(tcNum(n)));
    return s.replace('-', '').length < 5 ? s : s.replace(/\B(?=(\d{3})+$)/g, '\u00a0');
  }
  /** Words that begin with a name, as HTML: when there is no room the name gets the dots, never the rest. */
  function wordsHtml(s, names) {
    s = s == null ? '' : String(s);
    var who = (names || []).filter(function (x) { return x && s.indexOf(x) === 0 && s.length > x.length; }).sort(function (a, b) { return b.length - a.length; })[0];
    return who ? '<span class="ct-words-named"><b>' + esc(who) + '</b><i>' + esc(s.slice(who.length)) + '</i></span>' : '<span>' + esc(s) + '</span>';
  }
  function sound(name) { if (typeof audio !== 'undefined' && audio.play) audio.play(name); }

  /** The game is left: the table goes, and the robots arrive anew in the next game. */
  function leave() {
    var content = document.getElementById('gameContent');
    if (content && content._cardTable) content._cardTable.destroy();
    if (SH.aiStage) SH.aiStage.reset();
  }

  function node(cls, parent, tag) {
    var el = document.createElement(tag || 'div');
    el.className = cls;
    if (parent) parent.appendChild(el);
    return el;
  }
  function text(el, s) { s = s == null ? '' : String(s); if (el._text !== s) { el._text = s; el.textContent = s; } }
  function html(el, s) { if (el._html !== s) { el._html = s; el.innerHTML = s; } }

  function cardTable(content, opts) {
    if (content._cardTable && content._cardTable.el.isConnected) return content._cardTable;
    if (content._cardTable) content._cardTable.destroy();   // the page emptied the game area
    var cards = SH.cardTableCards, name = opts.name || pageName, face = opts.face || pageFace;
    content.innerHTML = '';
    // Building a whole table in one go stops a TV for half a second. While it is new (its first
    // frame), what is slow to draw is put off and done in small pieces, one a frame.
    var pieces = [], spare = [], working = 0, rest = false, young = true, dealing = 0, drawn = 0, born = performance.now();
    function soon(fn) { pieces.push(fn); if (!working) working = requestAnimationFrame(work); }
    /** The same for what nobody waits for (the pictures of cards still in the deck): after all pieces. */
    function later(fn) { spare.push(fn); if (!working) working = requestAnimationFrame(work); }
    function work() {
      young = false;
      // One piece, then a frame with nothing: the pieces are drawn there. Cards that already lie
      // open to everybody (the TV came back in the middle of a game) come several at a time.
      if ((rest = !rest)) {
        var n = el.classList.contains('is-undealt') ? 1 : 6;
        if (!pieces.length && performance.now() > dealing) spare.shift()();   // nothing extra while cards fly
        while (n-- && pieces.length) pieces.shift()();
      }
      working = pieces.length || spare.length ? requestAnimationFrame(work) : 0;
    }
    var el = node('ct' + (opts.dealer ? ' has-dealer' : ''), content);
    el.style.setProperty('--c', opts.color || '#facc15');
    var ground = node('ct-ground', el);
    node('ct-rail', ground);
    node('ct-cloth', ground);
    var logo = node('ct-logo', el);
    var aim = SH.cardTableLight(node('ct-beam', el, 'canvas'), opts.color || '#facc15', soon);
    var room = node('ct-seats', el);
    var mid = node('ct-mid', el);
    var words = node('ct-words', mid), line = node('ct-line', words), clock = node('ct-clock', words);
    var row = node('ct-row', mid);
    var rule = node('ct-rule', mid);
    var air = node('ct-air', el);
    var over = false;
    var go = SH.cardTableMotion(air);
    var moment = SH.cardTableMoments({ air: air, go: go, unit: function () { return plan ? plan.u : 1; } });
    var seats = {}, order = [], places = {}, plan = null, turnId = null, flash = 0, base = '', holds = [];
    var cast = SH.cardTableRobots({ air: air, face: face, seat: function (id) { return seats[id]; }, order: function () { return order; }, over: function () { return over; } });

    // With opts.centre that place keeps the middle line, whatever the ones beside it grow to.
    var sides = opts.centre ? [node('ct-beside', row), row, node('ct-beside', row)] : [row, row, row], part = 0;
    if (opts.centre) row.classList.add('is-centred');

    Object.keys(opts.places || {}).forEach(function (id) {
      var o = opts.places[id], main = id === opts.centre, p = node('ct-place ct-place-' + id + (o.cls ? ' ' + o.cls : '') + (o.lay === 'chips' ? ' is-pot' : ''), main ? null : o.at === 'foot' ? mid : sides[part]);
      if (o.at === 'foot') mid.insertBefore(p, rule);   // under the row, above the rule: make mid.foot higher for it
      if (main) { row.insertBefore(p, sides[2]); part = 2; }
      p.setAttribute('data-place', id);
      if (o.size) p.style.setProperty('--tc-w', 'calc(var(--m) * ' + o.size + ')');
      var bed = o.size ? node('ct-bed' + (o.bed === false || o.lay === 'chips' ? ' is-bare' : ''), p) : null;
      if (bed) places[id] = { el: p, o: o, bed: bed, cards: node('ct-cards', bed), count: node('ct-count', bed), label: node('ct-label', p) };
      else places[id] = { el: p, o: o };
      if (bed) { places[id].label.hidden = places[id].count.hidden = true; if (o.label) { text(places[id].label, o.label); places[id].label.hidden = false; } }
    });

    /* ---------- Size and places ---------- */
    function layout() {
      var W = el.clientWidth, H = el.clientHeight;
      if (!W || !H) return;
      var u = Math.min(W / 1600, H / 900), n = order.length;
      var seat = typeof opts.seat === 'function' ? opts.seat(n) : opts.seat;
      var m = Object.assign({ head: 150, foot: 62, core: 470 }, typeof opts.mid === 'function' ? opts.mid(n) : opts.mid);
      plan = SH.cardTableSeats.fit(n, { w: W / u, h: H / u, dealer: opts.dealer, seat: seat, mid: m });
      plan.u = u;
      var st = el.style;
      st.setProperty('--u', u.toFixed(4) + 'px');
      st.setProperty('--s', (u * plan.s).toFixed(4) + 'px');
      st.setProperty('--m', (u * plan.m).toFixed(4) + 'px');
      plan.seats.forEach(function (p, i) {
        var s = seats[order[i]];
        if (!s) return;
        s.el.style.width = (seat.w * plan.s * u).toFixed(1) + 'px';
        s.el.style.height = (seat.h * plan.s * u).toFixed(1) + 'px';
        s.el.style.left = ((p.x - seat.w * plan.s / 2) * u).toFixed(1) + 'px';
        s.el.style.top = ((p.y - seat.h * plan.s / 2) * u).toFixed(1) + 'px';
        s.el.classList.toggle('is-up', p.up);
        s.el.classList.toggle('is-low', !p.up);
        s.el.classList.toggle('is-mirror', p.mirror);
        s.el.classList.toggle('is-centre', p.centre);
        s.el.classList.toggle('is-tall', seat.rows === 2);
        s.at = p;
      });
      mid.style.top = (plan.mid.top * u).toFixed(1) + 'px';
      mid.style.height = ((plan.mid.bottom - plan.mid.top) * u).toFixed(1) + 'px';
      words.style.height = (m.head * u).toFixed(1) + 'px';
      row.style.height = (plan.mid.h * u).toFixed(1) + 'px';
      row.style[opts.centre ? 'width' : 'minWidth'] = (plan.mid.w * u).toFixed(1) + 'px';
      // A place without a card size (the last moves) says how wide it can get (w, in u): --h is its
      // own unit, smaller when there is less room beside the centre.
      Object.keys(places).forEach(function (id) {
        var o = places[id].o, main = opts.centre && opts.places[opts.centre].size;
        if (o.w) places[id].el.style.setProperty('--h', (u * (main ? Math.min(1, (m.w - main - 2 * GAP) / 2 * plan.m / o.w) : 1)).toFixed(4) + 'px');
      });
      rule.style.height = (m.foot * u).toFixed(1) + 'px';
      // The logo is woven into the cloth just above the words.
      logo.style.top = ((plan.mid.top + m.head - 114) * u).toFixed(1) + 'px';
      el.classList.toggle('is-many', n > 6);
      light(true);
    }

    function light(quiet) {
      var s = seats[turnId];
      if (plan) aim(plan.mid, s && s.at, plan.u, quiet);
    }
    /** Whose turn it is: the light and the coloured name. null: nobody's. */
    function turn(id) {
      if (id === turnId) return;
      Object.keys(seats).forEach(function (k) { seats[k].el.classList.toggle('is-turn', k === id); });
      turnId = id;
      if (cast.turn) cast.turn(id);
      light();
    }

    /* ---------- Seats ---------- */
    function makeSeat(id) {
      var s = { id: id, el: node('ct-seat', room), groups: {}, spots: {} };
      s.el.setAttribute('data-seat', id);
      node('ct-glow', s.el);
      s.plate = node('ct-plate', s.el);
      s.av = node('ct-av', s.plate);
      s.face = node('ct-face', s.av, 'span');
      s.who = node('ct-who', s.plate);
      s.name = node('ct-name', s.who, 'b');
      s.value = node('ct-value', s.who, 'span');
      s.marks = node('ct-marks', s.plate);
      s.side = node('ct-hold', s.plate);
      s.table = node('ct-lay', s.el);
      s.table.setAttribute('data-player-id', id);   // the robots (SH.aiStage) arrive here
      s.note = node('ct-note', s.table);
      return s;
    }

    /**
     * Everybody at the table, in playing order. Each: { id, value ('9 cards'), turn, out, gone,
     * marks: [{ text, kind }], note: { text, sub, kind } (big, in place of the cards), pose (a robot's),
     * groups: [{ id, where: 'plate' | 'table', lay, size (u), cards: [card] or a number, ... }] }. lazy: true in a
     * group (or a place): new cards get their picture just before they fly, so fly them right away.
     * Returns { seatId: { groupId: { fresh, all } } }: the card elements, for SH's flights.
     */
    function setSeats(list) {
      var ids = list.map(function (x) { return x.id; }), moved = ids.join('|') !== order.join('|'), made = {};
      if (moved) {
        order.filter(function (id) { return ids.indexOf(id) < 0; }).forEach(function (id) { seats[id].el.remove(); delete seats[id]; });
        order = ids;
      }
      var next = null;
      list.forEach(function (d) {
        var s = seats[d.id] || (seats[d.id] = makeSeat(d.id));
        s.data = d;
        s.pose = d.pose;
        text(s.name, name(d.id));
        text(s.value, d.value);
        cast.sit(s);
        if (d.turn) next = d.id;
        s.el.classList.toggle('is-out', !!d.out);
        s.el.classList.toggle('is-gone', !!d.gone);
        html(s.marks, (d.marks || []).map(function (m) { return '<span class="ct-mark' + (m.kind ? ' is-' + esc(m.kind) : '') + '">' + esc(m.text) + '</span>'; }).join(''));
        html(s.note, d.note ? '<b>' + esc(d.note.text) + '</b>' + (d.note.sub ? '<span>' + esc(d.note.sub) + '</span>' : '') : '');
        s.note.className = 'ct-note' + (d.note && d.note.kind ? ' is-' + d.note.kind : '');
        made[d.id] = {};
        var seen = {};
        (d.groups || []).forEach(function (g) {
          var box = s.groups[g.id];
          if (!box) {
            box = s.groups[g.id] = node('ct-cards is-' + g.id, g.where === 'plate' ? s.side : s.table);
            box.style.setProperty('--tc-w', 'calc(var(--s) * ' + g.size + ')');
            box._size = g.size;
          }
          if (box._size !== g.size) { box._size = g.size; box.style.setProperty('--tc-w', 'calc(var(--s) * ' + g.size + ')'); }
          seen[g.id] = true;
          if (g.lay === 'chips') { cards.chips(box, g.amount); box.classList.add('is-chips'); }
          else made[d.id][g.id] = cards.show(box, g.cards, young && !g.lazy ? Object.assign({ soon: soon }, g) : g);
        });
        Object.keys(s.groups).forEach(function (k) { if (!seen[k]) { s.groups[k].remove(); delete s.groups[k]; } });
      });
      if (moved || !plan) layout();
      turn(next);
      if (young) cards.warm(later);
      return made;
    }

    /* ---------- The middle ---------- */
    function setPlace(id, d) {
      var p = places[id];
      if (!p) return null;
      if (p.held) { p.wait = d; return null; }
      if (d.html != null) { html(p.el, d.html); return null; }
      if (p.o.lay === 'chips') {   // the pot: { amount, text }
        p.el.classList.toggle('is-none', !tcNum(d.amount) && !d.text);
        cards.chips(p.cards, d.amount);
        p.cards.hidden = !tcNum(d.amount);   // only words: they stand in the middle
        p.cards.classList.add('is-chips');
        p.count.hidden = false;
        text(p.count, d.text != null ? d.text : money(d.amount));
        p.shown = d;
        return null;
      }
      var made = cards.show(p.cards, d.cards, Object.assign(young ? { soon: soon } : {}, p.o, d));
      p.bed.classList.toggle('is-empty', !made.all.length);
      p.bed.classList.toggle('is-hot', !!d.hot);
      p.count.hidden = d.count == null;
      if (d.count != null) text(p.count, d.count);
      if (d.label != null) { p.label.hidden = !d.label; text(p.label, d.label); }
      p.shown = d;
      return made;
    }
    /** Keep a place as it is (a burn, a pick-up) while updates wait. Call the answer to let go. */
    function hold(id) {
      var p = places[id];
      p.held = true;
      function free() {
        if (!p.held) return;
        p.held = false;
        holds.splice(holds.indexOf(free), 1);
        if (p.wait) { var d = p.wait; p.wait = null; setPlace(id, d); }
      }
      holds.push(free);
      return free;
    }
    /** Do something when a move of ms has landed, or at once when the next move hurries this one. */
    function due(ms, fn) {
      if (!(ms > 0)) { fn(); return; }
      function run() {
        var at = holds.indexOf(run);
        if (at < 0) return;
        holds.splice(at, 1);
        fn();
      }
      holds.push(run);
      go.later(ms, run);
    }
    /** Finish everything that still moves, before a new move is shown. */
    function hurry() { el.classList.remove('is-undealt'); go.hurry(); holds.slice().forEach(function (f) { f(); }); }

    /** Long names make the words smaller instead of cutting them off. */
    function fitWords(box, s, most) { box.style.setProperty('--fit', Math.max(0.55, Math.min(1, most / Math.max(1, String(s).length))).toFixed(2)); }
    function named(s) { return wordsHtml(s, order.map(name)); }
    function putLine() { html(line, named(base)); fitWords(line, base, 24); line.classList.remove('is-flash'); }
    /** The line that says what is going on. */
    function say(s) { base = s == null ? '' : String(s); if (!flash) putLine(); }
    /** Something that just happened, for a moment, in place of that line. */
    function tell(s, ms) {
      clearTimeout(flash);
      html(line, named(s));
      fitWords(line, s, 24);
      line.classList.add('is-flash');
      flash = setTimeout(function () { flash = 0; putLine(); }, ms || 1900);
    }

    /** The last few moves, newest first: [{ key, id, cards, note }]. Needs a place 'history'. */
    function history(list) {
      html(places.history.el, (list || []).slice(0, 3).map(function (h) {
        var c = h.cards || [], most = h.note ? 1 : 2;   // more would not fit beside the pile
        return '<div class="ct-move"><i>' + esc(face(h.id)) + '</i>' + c.slice(0, c.length > most ? 1 : most).map(renderCardChip).join('') +
          (c.length > most ? '<b>\u00d7' + c.length + '</b>' : '') +
          (h.note ? '<b>' + esc(h.note) + '</b>' : '') + '</div>';
      }).join(''));
    }

    /** Time left for the player or the round: seconds left and in all, or null to hide it. */
    var tick = 0;
    function timer(left, total) {
      clearInterval(tick);
      el.classList.toggle('is-timed', left != null);
      if (left == null) return;
      html(clock, '<i></i><b></b>');
      var bar = clock.firstChild, num = clock.lastChild, until = performance.now() + left * 1000;
      var show = function () { var s = Math.max(0, Math.ceil((until - performance.now()) / 1000)); text(num, s); clock.classList.toggle('is-late', s <= 5); if (!s) clearInterval(tick); };
      show();
      tick = setInterval(show, 250);
      if (bar.animate) bar.animate([{ transform: 'scaleX(' + Math.min(1, left / (total || left)) + ')' }, { transform: 'scaleX(0)' }], { duration: left * 1000, fill: 'forwards' });
    }

    /* ---------- Movement between places ---------- */
    /** The rect of a place ('deck'), a seat's cards ('seat:<id>'), one group ('seat:<id>:bet') or an element.
     *  'seat:<id>:hand' is one card, the last in the hand: a card that flies from there leaves in that size. */
    function rect(where) {
      if (!where) return null;
      if (where.getBoundingClientRect) return where.getBoundingClientRect();
      if (where.width != null) return where;
      var m = String(where).split(':'), s = m[0] === 'seat' ? seats[m[1]] : null, box;
      if (s && m[2] === 'hand') { var c = lastCard(s.groups.hand); if (c) return c; }
      if (s) box = (m[2] && m[2] !== 'hand' && s.groups[m[2]]) || (s.groups.hand && s.groups.hand.children.length ? s.groups.hand : null) || s.av;
      else box = places[where] && (places[where].cards && places[where].cards.children.length ? places[where].cards : places[where].bed || places[where].el);
      return box ? box.getBoundingClientRect() : null;
    }
    function lastCard(box) {
      var els = box && box._ct ? Object.keys(box._ct).map(function (k) { return box._ct[k]; }) : [];
      if (!els.length) return null;
      var el = els.reduce(function (a, b) { return b._z > a._z ? b : a; }), r = el.getBoundingClientRect(), w = el.offsetWidth;   // r also counts its tilt
      return { left: r.left + (r.width - w) / 2, top: r.top + (r.height - w * 1.42) / 2, width: w, height: w * 1.42 };
    }
    /** Throw cards on a place: they join it and fly there. Returns ms until the last one lies. */
    function toss(id, list, from, o) {
      o = o || {};
      var p = places[id], old = p.shown ? cards.items(p.shown.cards).filter(function (x) { return x.card; }) : [];
      var now = cards.items(list), keys = now.map(function (x) { return x.key; });
      var all = old.filter(function (x) { return keys.indexOf(x.key) < 0; }).concat(now);
      if (!o.keep) all = all.slice(-(o.max || 7));
      setPlace(id, Object.assign({}, p.shown, { cards: all }, o.count != null ? { count: o.count } : {}));
      var speed = o.flick ? Math.hypot(o.flick.vx || 0, o.flick.vy || 0) || 2.4 : 2.4, land = 0;
      now.forEach(function (x, i) {
        var r = Array.isArray(from) ? from[i] : from, c = p.cards._ct[x.key];
        land = Math.max(land, go.fly(c, rect(r), { ms: tcFlightMs(speed), delay: i * 70, spin: (tcHash(x.key) % 80) - 40, flip: o.flip }));
      });
      return land;
    }
    /** Every card on the table comes from the deck, one round at a time. Returns the ms it takes. */
    function deal(from, o) {
      o = o || {};
      var piles = order.map(function (id) {
        return cardsOf('seat:' + id);
      });
      var start = rect(from), i = 0, land = 0, most = Math.max.apply(null, piles.map(function (p) { return p.length; }).concat(0));
      var gap = Math.min(70, 2600 / Math.max(1, most * piles.length));
      el.classList.remove('is-undealt');
      var flat = [].concat.apply([], piles), is = go.measure(flat);
      for (var r = 0; r < most; r++) for (var k = 0; k < piles.length; k++) {
        var c = piles[k][r];
        if (!c) continue;
        land = Math.max(land, go.fly(c, start, { is: is[flat.indexOf(c)], delay: (o.delay || 0) + 1 + i * gap, ms: 380, spin: 50, arc: 1, flip: c._look !== 'down' }));
        if (i % 4 === 0) go.later((o.delay || 0) + i * gap + 60, function () { sound('deal'); });
        i++;
      }
      dealing = performance.now() + land;
      return land;
    }
    /**
     * The opening of a game: the cards wait unseen until no story covers the table, then they are
     * shuffled and dealt, and the robots sit down (not again: true). A move that comes first shows them at once.
     */
    function start(from, o) {
      o = o || {};
      cover();
      whenClear(function () {
        if (pieces.length && !flash) tell('Shuffling the cards', 1500);
        whenDrawn(function () {
          if (!el.classList.contains('is-undealt')) return;
          sound('shuffle');
          var ms = deal(from, { delay: go.still() ? 0 : Math.max(500, o.after || 0) });
          due(ms, function () { if (!o.again) cast.intro(); if (o.then) o.then(); });
        });
      });
    }
    /** Run fn when the new table is drawn and a frame came in time, or after 1.5 seconds anyway. */
    function whenDrawn(fn) {
      cancelAnimationFrame(drawn);
      if (!pieces.length && !young) { fn(); return; }
      var end = performance.now() + 1500, last = 0;
      drawn = requestAnimationFrame(function look(now) {
        if ((!pieces.length && last && now - last < 34) || performance.now() > end) { fn(); return; }
        last = pieces.length ? 0 : now;
        drawn = requestAnimationFrame(look);
      });
    }
    function cover() { el.classList.add('is-undealt'); }   // cards wait unseen until deal()
    /** The card elements of a place, 'seats' (everybody), 'seat:<id>', 'seat:<id>:<group>' or a list of these. */
    function cardsOf(where) {
      if (Array.isArray(where)) return where.reduce(function (a, w) { return a.concat(cardsOf(w)); }, []);
      if (where && where.classList) return [where];
      var m = String(where).split(':'), boxes = [];
      if (where === 'seats') return cardsOf(order.map(function (id) { return 'seat:' + id; }));
      if (m[0] === 'seat') { var s = seats[m[1]]; if (s) boxes = m[2] ? [s.groups[m[2]]] : Object.keys(s.groups).map(function (k) { return s.groups[k]; }); }
      else if (places[where]) boxes = [places[where].cards];
      return boxes.reduce(function (a, b) { return a.concat(b && b._ct ? Object.keys(b._ct).map(function (k) { return b._ct[k]; }) : []); }, []);
    }
    /** These cards go back to the deck (or another place or seat) and are gone from where they lay. Then show what comes next. */
    function collect(where, to, o) {
      var els = cardsOf(where);
      var ms = go.collect(els, rect(to || 'deck') || row.getBoundingClientRect(), o);
      Object.keys(places).forEach(function (id) { forget(places[id].cards); });
      order.forEach(function (id) { Object.keys(seats[id].groups).forEach(function (k) { forget(seats[id].groups[k]); }); });
      return ms;
      function forget(box) { if (box && box._ct) Object.keys(box._ct).forEach(function (k) { if (els.indexOf(box._ct[k]) >= 0) delete box._ct[k]; }); }
    }
    /** Run fn once no story card or countdown covers the table (or after ten seconds anyway). */
    var waiting = 0;
    function whenClear(fn) {
      clearInterval(waiting);
      var tries = 0;
      var covered = function () {
        var s = document.getElementById('storyOverlay'), c = document.getElementById('roundCountdownOverlay');
        return (s && getComputedStyle(s).display !== 'none') || (c && !c.hidden);
      };
      if (!covered()) { fn(); return; }
      waiting = setInterval(function () { if (!covered() || ++tries > 60) { clearInterval(waiting); fn(); } }, 160);
    }

    /** The winner in the middle: { id, title, places: [{ id, label }], last: { id, label } }. */
    function finish(d) {
      if (over) return;
      over = true;
      hurry();
      turn(null);
      cast.stop();
      el.classList.add('is-over');
      // A table that is made for a game already over (the TV was loaded again) stays silent.
      if (performance.now() - born > 1500) sound('win');
      SH.cardTableEnd({ el: el, go: go, name: name, face: face, fit: fitWords, rig: d.id && seats[d.id] && seats[d.id].rig }, d);
    }

    var onSize = function () { layout(); };
    window.addEventListener('resize', onSize);
    function destroy() {
      window.removeEventListener('resize', onSize);
      cancelAnimationFrame(working); cancelAnimationFrame(drawn); pieces.length = spare.length = 0;
      clearInterval(waiting); clearInterval(tick); clearTimeout(flash);
      cast.stop();
      holds.length = 0;
      go.hurry();
      el.remove();
      if (content._cardTable === api) content._cardTable = null;
    }

    var api = {
      el: el, seats: setSeats, turn: turn, robots: cast.intro, speak: cast.speak, quip: cast.quip, robotsReact: cast.react, place: setPlace, hold: hold, due: due, hurry: hurry, say: say, tell: tell, history: history, timer: timer,
      rule: function (s) { text(rule, s); rule.classList.toggle('is-on', !!s); },
      rect: rect, toss: toss, deal: deal, finish: finish, destroy: destroy, layout: layout, later: go.later,
      start: start,
      fly: function (card, from, o) { return go.fly(card, rect(from), o); },
      appear: function (els, ms) { els.forEach(function (e) { go.run(e, [{ opacity: 0 }, { opacity: 0, offset: 0.9 }, { opacity: 1 }], { duration: ms, fill: 'backwards' }); }); },
      sweep: function (id, to) { return go.leave(Array.prototype.slice.call(places[id].cards.children), rect(to)); },
      burn: function (id) { return go.burn(places[id].bed, Array.prototype.slice.call(places[id].cards.children)); },
      chips: function (from, to, n, o) {
        var list = Array.isArray(from) ? from : [{ from: from, to: to, n: n, amount: o && o.amount }], most = list.length < 6 ? 8 : 2;   // many at once: fewer each
        return go.chips(list.map(function (x) { return { from: rect(x.from), to: rect(x.to), n: x.n, amount: x.amount, most: most }; }));
      },
      flip: function (els, o) { return go.flip([].concat(els), o && o.from ? Object.assign({}, o, { from: rect(o.from) }) : o); },
      collect: collect,
      moment: function (kind, s, at) { return moment(kind, s, rect(at) || row.getBoundingClientRect(), /^seat:/.test(at) || !!(at && at.closest && at.closest('.ct-seat'))); },
      seat: function (id) { return seats[id]; }, plan: function () { return plan; },
    };
    content._cardTable = api;
    return api;
  }

  root.SH = root.SH || {};
  root.SH.cardTable = cardTable;
  root.SH.cardTableName = pageName;
  root.SH.cardTableFace = pageFace;
  root.SH.cardTableNth = nth;
  root.SH.cardTableRanks = ranks;
  root.SH.cardTableMoney = money;
  root.SH.cardTableWords = wordsHtml;
  root.SH.cardTableLeave = leave;
})(typeof window !== 'undefined' ? window : globalThis);
