// The ending of the quiz games on the TV: a podium for about 10 seconds. The third, the second and,
// after a pause, the winner step up while their points count. Then the podium makes room for the awards.
//   var e = SH.quizEnding(el, { players: [{ id, name, avatarHtml, score, place }], awards: [{ title, text, playerId }], colour });
//   e.destroy();
// Optional on a player: right (answers), bestStreak, out (gave up). Optional in the options: totalQuestions,
// still (draw the end state at once, for a page that loads in the middle).
// SH.quizEnding.data(msg, names, face) makes all of that from the finished message; face(id) returns the portrait's HTML.
// The same call again (the finished message can come twice) keeps the running ending. Styles: quiz-ending.css.
(function (root) {
  'use strict';
  var SH = root.SH = root.SH || {};
  var MAX_ON_PODIUM = 5, CONFETTI = 24;
  var COLOURS = ['#fb7185', '#38bdf8', '#34d399', '#facc15'];
  var CROWN = '<svg viewBox="0 0 120 80" aria-hidden="true"><path d="M12 66 4 20l28 20L60 4l28 36 28-20-8 46z" fill="#facc15"/><path d="M14 68h92v9H14z" fill="#eab308"/><circle cx="60" cy="46" r="7" fill="#fb7185"/><circle cx="32" cy="52" r="5" fill="#38bdf8"/><circle cx="88" cy="52" r="5" fill="#34d399"/></svg>';

  /* ---------- Pure pieces ---------- */
  function decimal(n) {
    var s = Number(n).toFixed(1);
    return SH.settings && SH.settings().language === 'sv' ? s.replace('.', ',') : s;
  }

  /** The engine's awards in words. Awards of an unknown kind or player are left out. */
  function awardTexts(msg, names) {
    return ((msg && msg.awards) || []).map(function (a) {
      var name = names && names[a.playerId], n = a.value, title, text;
      if (!name || !(n >= 0)) return null;
      if (a.id === 'fastest') {
        title = tr('Quickest right answer');
        text = tr('{name} needed {n} seconds', { name: name, n: decimal(n) });
      } else if (a.id === 'streak') {
        title = tr('Longest streak');
        text = tr('{name} had {n} right in a row', { name: name, n: n });
      } else if (a.id === 'comeback') {
        title = tr('Best comeback');
        text = n === 1 ? tr('{name} climbed one place', { name: name }) : tr('{name} climbed {n} places', { name: name, n: n });
      } else if (a.id === 'alone') {
        title = tr('The only one who knew');
        text = n === 1 ? tr('{name} was alone with the right answer once', { name: name }) : tr('{name} was alone with the right answer {n} times', { name: name, n: n });
      } else return null;
      return { title: title, text: text, playerId: a.playerId };
    }).filter(Boolean).slice(0, 4);
  }

  /** Best first, with a place each (ties share). Who gave up comes last and has no place. */
  function ranked(players) {
    var list = (players || []).map(function (p) { return Object.assign({}, p, { score: Number(p.score) || 0 }); });
    var inGame = list.filter(function (p) { return !p.out; });
    inGame.forEach(function (p) { p.place = 1 + inGame.filter(function (o) { return o.score > p.score; }).length; });
    var byScore = function (a, b) { return b.score - a.score; };
    return inGame.sort(byScore).concat(list.filter(function (p) { return p.out; }).sort(byScore));
  }

  /**
   * Who stands where: kind 'solo', 'podium' or 'crowd' (nobody has points, or too many share the first place).
   * podium: from left to right, the winners in the middle. rest: the smaller list. Players who tie are never split up.
   */
  function layout(players) {
    var all = ranked(players), inGame = all.filter(function (p) { return !p.out; });
    if (all.length < 2) return { kind: 'solo', podium: all, rest: [] };
    var top = inGame.filter(function (p) { return p.place === 1; });
    if (!inGame.length) return { kind: 'crowd', podium: all, rest: [] };
    if (top.length > MAX_ON_PODIUM || (inGame.length > 1 && !inGame[0].score)) {
      return { kind: 'crowd', podium: top, rest: all.filter(function (p) { return top.indexOf(p) < 0; }) };
    }
    var up = top.slice();
    [2, 3].forEach(function (place) {
      var group = inGame.filter(function (p) { return p.place === place; });
      if (up.length + group.length <= MAX_ON_PODIUM && up.length < 3) up = up.concat(group);
    });
    var row = top.slice();
    up.slice(top.length).forEach(function (p, i) { if (i % 2) row.push(p); else row.unshift(p); });
    return { kind: 'podium', podium: row, rest: all.filter(function (p) { return up.indexOf(p) < 0; }) };
  }

  /** When everything happens, in ms. `places`: the places on the podium. */
  function plan(kind, places, awards) {
    var lower = places.filter(function (p, i) { return p > 1 && places.indexOf(p) === i; }).sort(function (a, b) { return b - a; });
    var t = { step: {}, awards: [], endMs: 10000 };
    lower.forEach(function (p, i) { t.step[p] = 500 + i * 900; });
    // The pause before the winner.
    t.winner = t.step[1] = kind !== 'podium' ? 700 : lower.length ? 500 + lower.length * 900 + 900 : 900;
    t.move = t.winner + 1500;
    for (var i = 0; i < awards; i++) t.awards.push(t.move + 350 + i * 850);
    return t;
  }

  /** The options for SH.quizEnding from the finished message. */
  function data(msg, names, face) {
    msg = msg || {};
    names = names || {};
    var out = (msg.out || []).concat(msg.surrenderedBy || []);
    var scores = msg.scores || msg.finalScores || {};
    return {
      players: ranked(Object.keys(scores).map(function (id) {
        var r = (msg.results && msg.results[id]) || {};
        return { id: id, name: names[id] || tr('Player'), avatarHtml: face ? face(id) : '', score: scores[id], right: r.right, bestStreak: r.bestStreak, out: out.indexOf(id) >= 0 };
      })),
      awards: awardTexts(msg, names),
      totalQuestions: msg.totalQuestions,
    };
  }

  function titleOf(kind, players, top) {
    if (kind === 'solo') return tr('Your result');
    if (!top.some(function (p) { return p.score > 0; }) && kind === 'crowd') return tr('Nobody scored this time');
    if (top.length === 1) return tr('{name} wins', { name: top[0].name });
    if (top.length === 2) return tr('{a} and {b} share first place', { a: top[0].name, b: top[1].name });
    return tr('{n} players share first place', { n: top.length });
  }

  /* ---------- The picture ---------- */
  function make(tag, cls, parent, text) {
    var e = document.createElement(tag);
    e.className = cls;
    if (text != null) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  }
  function portrait(parent, player) {
    var f = make('span', 'qe-face', parent);
    f.innerHTML = (player && player.avatarHtml) || '';   // our own markup (SH.avatarSvg), never a typed text
    return f;
  }

  function quizEnding(el, options) {
    options = options || {};
    var awards = (options.awards || []).slice(0, 4);
    var key = JSON.stringify([(options.players || []).map(function (p) { return [p.id, p.name, p.score, !!p.out]; }), awards]);
    if (el._quizEnding) {
      if (el._quizEnding.key === key) return el._quizEnding.handle;
      el._quizEnding.handle.destroy();
    }

    var timers = [], moving = [], dead = false;
    var quiet = !!options.still || !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches);
    var sound = function (name) { if (SH.quizSound) SH.quizSound(name); };
    function later(ms, fn) { timers.push(setTimeout(function () { if (!dead) fn(); }, ms)); }
    /** Everything stands where it ends up; the movement plays up to there. */
    function run(node, frames, ms, delay, easing, done) {
      if (quiet || !node.animate) return;
      var a = node.animate(frames, { duration: ms, delay: delay || 0, easing: easing || 'cubic-bezier(.2, .9, .3, 1)', fill: 'backwards' });
      moving.push(a);
      if (done) a.onfinish = done;
    }
    function count(node, to, at, ms) {
      if (quiet || !to) { node.textContent = String(to); return; }
      node.textContent = '0';
      var steps = 14;
      for (var i = 1; i <= steps; i++) (function (part) {
        later(at + ms * part, function () { node.textContent = String(Math.round(to * (1 - Math.pow(1 - part, 2)))); });
      })(i / steps);
    }

    var seats = layout(options.players), kind = seats.kind;
    var top = kind === 'podium' ? seats.podium.filter(function (p) { return p.place === 1; }) : seats.podium;
    var scored = top.some(function (p) { return p.score > 0; });
    var when = plan(kind, seats.podium.map(function (p) { return p.place; }), awards.length);

    var box = make('div', 'qe is-' + kind + (awards.length ? ' has-awards' : '') + (seats.rest.length ? ' has-rest' : ''));
    if (options.colour) box.style.setProperty('--c', options.colour);

    /* The title: first what this is, then who won. */
    var title = titleOf(kind, seats.podium, top);
    var head = make('div', 'qe-head', box);
    var first = make('h1', 'qe-title', head, tr('Final result'));
    var last = make('h1', 'qe-title' + (title.length > 44 ? ' is-tiny' : title.length > 26 ? ' is-small' : ''), head, title);
    if (kind !== 'podium' || quiet) first.remove();
    else {
      first.style.opacity = '0';
      run(first, [{ opacity: 0 }, { opacity: 1, offset: 0.12 }, { opacity: 1, offset: 0.94 }, { opacity: 0 }], when.winner + 100, 0, 'linear');
      run(last, [{ opacity: 0, transform: 'scale(.8)' }, { opacity: 1, transform: 'none' }], 380, when.winner + 120, 'cubic-bezier(.2, 1.3, .4, 1)');
    }

    var main = make('div', 'qe-main', box);
    if (kind === 'podium') podium(); else if (kind === 'solo') solo(); else crowd();
    if (awards.length) run(main, [{ transform: 'translateX(38.3%)' }, { transform: 'none' }], 600, when.move, 'cubic-bezier(.5, 0, .2, 1)');

    function podium() {
      var floor = make('div', 'qe-floor', main);
      floor.style.setProperty('--n', Math.max(3, seats.podium.length));
      seats.podium.forEach(function (p) {
        var win = p.place === 1, at = when.step[p.place];
        var spot = make('div', 'qe-spot is-' + p.place, floor);
        if (win) run(make('div', 'qe-light', spot), [{ opacity: 0 }, { opacity: 1 }], 500, at + 150, 'ease-out');
        // The mask hides who is still under the floor.
        var step = make('div', 'qe-step', make('div', 'qe-mask', spot));
        if (win) {
          var crown = make('div', 'qe-crown', step);
          crown.innerHTML = CROWN;
          run(crown, [{ opacity: 0, transform: 'translateY(-160%) rotate(-20deg)' }, { opacity: 1, transform: 'none' }], 460, at + 520, 'cubic-bezier(.2, 1.3, .4, 1)');
        }
        portrait(step, p);
        make('div', 'qe-name' + (p.name.length > 14 ? ' is-long' : ''), step, p.name);
        var block = make('div', 'qe-block', step);
        make('b', 'qe-place', block, String(p.place));
        count(make('span', 'qe-score', block), p.score, at + 250, 750);
        run(step, [{ transform: 'translateY(102%)' }, { transform: 'none' }], win ? 620 : 520, at, 'cubic-bezier(.2, .9, .25, 1.06)');
        if (win) confetti(spot, at + 420, top.length);
      });
      if (!quiet) seats.podium.map(function (p) { return p.place; }).filter(function (p, i, a) { return p > 1 && a.indexOf(p) === i; })
        .forEach(function (p) { later(when.step[p] + 120, function () { sound('podium'); }); });
      later(quiet ? 0 : when.winner + 200, function () { if (!options.still) sound('winner'); });
    }

    function solo() {
      var p = seats.podium[0];
      if (!p) return;
      var spot = make('div', 'qe-solo', main);
      var face = portrait(spot, p);
      run(face, [{ opacity: 0, transform: 'scale(.6)' }, { opacity: 1, transform: 'none' }], 420, 200, 'cubic-bezier(.2, 1.3, .4, 1)');
      make('div', 'qe-name', spot, p.name);
      count(make('div', 'qe-total', spot), p.score, when.winner, 1200);
      make('div', 'qe-unit', spot, tr('points##total'));
      var facts = [];
      if (p.right >= 0 && options.totalQuestions) facts.push(tr('{n} of {total} right', { n: p.right, total: options.totalQuestions }));
      if (p.bestStreak >= 2) facts.push(tr('Best streak: {n} in a row', { n: p.bestStreak }));
      var row = facts.length ? make('div', 'qe-facts', spot) : null;
      facts.forEach(function (f, i) {
        run(make('span', '', row, f), [{ opacity: 0, transform: 'translateY(40%)' }, { opacity: 1, transform: 'none' }], 320, when.winner + 1300 + i * 250);
      });
      if (scored) confetti(spot, when.winner + 1250, 1);
      later(quiet ? 0 : when.winner + (scored ? 1200 : 0), function () { if (!options.still) sound(scored ? 'winner' : 'podium'); });
    }

    function crowd() {
      var grid = make('div', 'qe-crowd' + (seats.podium.length > 12 ? ' is-many' : ''), main);
      var many = seats.podium.length, most = awards.length ? 6 : many > 12 ? 9 : 7;
      grid.style.setProperty('--per', Math.ceil(many / Math.ceil(many / most)));
      seats.podium.forEach(function (p, i) {
        var one = make('div', 'qe-one', grid);
        portrait(one, p);
        make('div', 'qe-name', one, p.name);
        run(one, [{ opacity: 0, transform: 'scale(.6)' }, { opacity: 1, transform: 'none' }], 320, 200 + i * 40, 'cubic-bezier(.2, 1.3, .4, 1)');
      });
      make('p', 'qe-note', main, scored ? (top[0].score === 1 ? tr('1 point each') : tr('{n} points each', { n: top[0].score })) : tr('Everyone starts level in the next game'));
      if (scored) confetti(main, when.winner, 1);
      later(quiet ? 0 : when.winner, function () { if (!options.still) sound(scored ? 'winner' : 'podium'); });
    }

    /** One short burst; the bits are gone when it is over. */
    function confetti(parent, at, share) {
      if (quiet || !parent.animate) return;
      var pool = make('div', 'qe-confetti', parent), n = Math.floor(CONFETTI / share), left = n;
      for (var i = 0; i < n; i++) (function (i) {
        var bit = make('i', i % 3 ? '' : 'is-round', pool);
        bit.style.background = COLOURS[i % 4];
        var angle = -Math.PI / 2 + (i / (n - 1) - 0.5) * 2.5, far = 9 + (i * 7 % 5) * 2.4;
        var x = Math.cos(angle) * far, y = Math.sin(angle) * far, turn = (i % 2 ? 1 : -1) * (200 + i * 23);
        // In shares of the bit's own size, so it fits every screen.
        var to = function (a, b, r) { return 'translate(' + (a * 100).toFixed(0) + '%, ' + (b * 100).toFixed(0) + '%) rotate(' + r + 'deg)'; };
        run(bit, [
          { opacity: 0, transform: to(0, 0, 0), easing: 'cubic-bezier(.1, .7, .4, 1)' },
          { opacity: 1, transform: to(x * 0.3, y * 0.4, turn * 0.15), offset: 0.08, easing: 'cubic-bezier(.1, .7, .4, 1)' },
          { opacity: 1, transform: to(x, y, turn * 0.6), offset: 0.45, easing: 'cubic-bezier(.5, 0, .8, .6)' },
          { opacity: 0, transform: to(x * 1.25, y + 17, turn) },
        ], 1500 + (i * 13 % 5) * 90, at, 'linear', function () { if (--left === 0) pool.remove(); });
      })(i);
    }

    /* Everybody from place 4 down. */
    if (seats.rest.length) {
      var rest = make('ol', 'qe-rest', box);
      seats.rest.forEach(function (p, i) {
        var li = make('li', p.out ? 'is-out' : '', rest);
        make('b', '', li, p.out ? '–' : String(p.place));
        portrait(li, p);
        make('span', 'qe-name', li, p.name);
        make('em', '', li, String(p.score));
        run(li, [{ opacity: 0 }, { opacity: 1 }], 300, 100 + i * 25, 'ease-out');
      });
    }

    if (awards.length) {
      var list = make('div', 'qe-awards', box);
      awards.forEach(function (a, i) {
        var card = make('div', 'qe-award', list);
        card.style.setProperty('--a', COLOURS[i % 4]);
        portrait(card, (options.players || []).find(function (p) { return p.id === a.playerId; }));
        var words = make('div', 'qe-words', card);
        make('h2', '', words, a.title);
        make('p', '', words, a.text);
        run(card, [{ opacity: 0, transform: 'translateX(12%)' }, { opacity: 1, transform: 'none' }], 420, when.awards[i]);
        if (!quiet) later(when.awards[i], function () { sound('pop'); });
      });
    }

    el.appendChild(box);
    var handle = {
      destroy: function () {
        if (dead) return;
        dead = true;
        timers.forEach(clearTimeout);
        moving.forEach(function (a) { a.onfinish = null; a.cancel(); });
        timers = []; moving = [];
        box.remove();
        if (el._quizEnding && el._quizEnding.handle === handle) el._quizEnding = null;
      },
    };
    el._quizEnding = { key: key, handle: handle };
    return handle;
  }

  Object.assign(quizEnding, { awardTexts: awardTexts, layout: layout, plan: plan, data: data, endMs: 10000 });
  SH.quizEnding = quizEnding;
})(typeof window !== 'undefined' ? window : globalThis);
