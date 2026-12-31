// SH.sense.together: what several phones do together. Bump two phones, tap or shake in the same beat, pour something
// from one phone into another, swipe from one screen to the one beside it, and everybody still at once.
//
//   await SH.sense.load('together');
//   var us = SH.sense.together({
//     me: 'player id',                 // left out: only listens, for a TV that is the judge
//     post: function (note) {},        // send this to all the others: a flat object of short texts, at most 10 a second
//     ask: function (n) {},            // ask the server for its time (ms); give the answer to us.answer(n, serverMs)
//     onBump: function (b) {},         // { a, b, t, apart, strength }     two phones felt a knock, `apart` ms from each other
//     onPour: function (p) {},         // { from, to, t, edge, ms }        `to` held its phone flat in time; to is null: spilled
//     onSwipe: function (s) {},        // { from, to, t, edge, ms, shift, facing } `to` lies on that edge of `from`: 'left'
//                                  // 'right' 'up' 'down'. facing: the phones lie head to foot, as between two people at a table
//     over: ['up'],                    // the edges one can pour over. A phone held on edge pours over 'left' or 'right' all the time
//     listen: true });                 // false: the game gives it the events itself: feed(devicemotion), angle(deviceorientation)
//   us.hear(id, note)       another phone's note        us.forget(id)     somebody left
//   us.touch(e)             pointer events, for swipes from phone to phone. Leave it out if the game has none
//   us.beat(stamp)          a tap on the beat (event.timeStamp). Shakes count as beats by themselves with shakes: true
//   us.alike(a, b, from)    { score, off, share }: two phones' beats since a common time. 1 the same, 0 as by chance
//   us.stillFor()           for how many ms everybody has been still, 0 when somebody moves; stillFor(id): that phone alone
//   us.rows(id, kind)       the last of one phone's 'knocks' 'beats' 'pours' 'levels' 'outs' 'intos', first the common time
//   us.now(), us.at(stamp)  the common time in ms: the server's own clock, the same on all phones
//   us.clock.result()       { ready, limit, drift, trip, answers }: at most `limit` ms off, see below
//   us.stop()
// A finger on the glass shakes the phone too, so a knock waits 60 ms and is dropped when a touch comes with it. Give
// the kit every tap in the game (us.beat or us.touch), or two people who tap at once look like a bump. Do not count bumps
// while people shake together: a jerk both begin at once can pass for one.
// A knock is one or two readings that stick out. With fewer than about 40 readings a second the push of a fast shake is as
// short, so the kit waits 0.25 s to see that it was no shake, and a knock over two readings is then missed.
//
// The common clock. An answer the server stamped at time s, asked at a and back at b, proves that the server's clock is
// between s - b and s + 1 - a ahead of the phone's. All answers together leave a small gap; the middle of it is the
// clock and half of it is the most it can be wrong, however slow or one-sided the connection is, as long as the phone's
// clock runs less than 0.1 ms a second (100 parts in a million) faster or slower than the server's. Two phones can
// differ by the sum of their limits. 20 questions in the first 2 seconds, then one a second.
//
// In every room the notes of all phones reach everybody, so all come to the same answer. With more than two phones a
// bump waits 0.25 s, for the closest pair. Who holds the thing that is poured is for the game to know.
//
// The simpler control to fall back to: a button on both phones (bump, beat), a list of players to tap (pour, swipe).
//
// PROVEN with recordings of real Android phones (sense-together.test.js), and only this: 14 minutes with nearly 300 racket
//   strokes give 9 single knocks and no bump when any two of the recordings play side by side. Two moments looked like
//   pouring over the top, about 210 over a side, so only the top counts by itself. A calm hand counts as still.
//   In 33 seconds of tennis one lob, thrown back over the shoulder, looked like pouring twice: no pouring in a racket game.
// NOT PROVEN: that two bumped phones feel the knock at all (at 60 readings a second it may fall between two), that
//   their sensors' time stamps agree, and everything about pouring, shared beats and swipes. Android may take a swipe
//   that starts at the side of the screen as Back. The clock's limit is proven by the maths, its size on Wi-Fi is not.
//   Not tested on iPhone.
(function () {
  'use strict';

  var RAD = Math.PI / 180;
  var DRIFT = 1e-4;                           // how much faster or slower a phone's clock may run than the server's
  var KNOCK = { spike: 4, over: 3.5, turning: 200, rest: 250, gap: 60, slow: 24, wait: 250, goes: 0.3 };   // m/s2, times the roughness before, degrees/s, ms (four times), share
  var BUMP = 70, BUMP_MOST = 130;             // ms between two phones: one reading each way, the stamps, and the clocks on top
  var STILL = { turning: 20, push: 1.2, ms: 400 };                        // a calm hand trembles up to 15 degrees/s and 1.1 m/s2
  var POUR = { edge: 0.64, again: 0.34, hold: 200, turning: 250 };        // the sine of 40 and 20 degrees under level
  var LEVEL = 0.94, CATCH = { before: 300, after: 1500, hold: 250 };      // the cosine of 20 degrees
  var SWIPE = { into: 0.25, out: 0.18, far: 30, long: 60, most: 700 };    // shares of the screen, px, px, ms from glass to glass
  var SHAKE = { push: 8, soonest: 80, latest: 700 };
  var TOUCH = { wait: 60, near: 130 };         // ms
  var CROWD = 250, POST = 100, KEEP = 400, REMEMBER = 15000;
  var OTHER = { left: 'right', right: 'left', up: 'down', down: 'up' };
  var EDGES = ['left', 'right', 'up', 'down'];

  function size(a) { return Math.hypot(a[0], a[1], a[2]); }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function middle(list) { return list.length ? list.slice().sort(function (a, b) { return a - b; })[Math.floor(list.length / 2)] : 0; }
  function vector(o, names) { return o && o[names[0]] != null ? names.map(function (k) { return o[k] || 0; }) : null; }

  // ---- The common clock ----
  function clock() {
    var all = [], first = null, latest = 0, me;
    /** What a number of answers prove together: the smallest and the largest the difference can be. An old one proves less. */
    function gap(list) {
      return list.reduce(function (g, s) { var old = DRIFT * (latest - s.at); return { low: Math.max(g.low, s.low - old), high: Math.min(g.high, s.high + old) }; }, { low: -Infinity, high: Infinity });
    }
    return me = {
      offset: null, limit: null,
      /** Asked at `a`, answer read at `b` (ms on this phone), stamped `server` in between. */
      add: function (a, b, server) {
        latest = b;
        all.push({ at: a, low: server - b, high: server + 1 - a, trip: b - a });
        if (all.length > 60) all.shift();
        var g = gap(all);
        while (g.low > g.high && all.length > 1) { all.splice(0, Math.ceil(all.length / 2)); g = gap(all); }   // a clock was set: believe the newest
        me.offset = (g.low + g.high) / 2; me.limit = (g.high - g.low) / 2;
        if (all.length === 12 && !first) first = me.offset;
      },
      result: function () {
        return { ready: all.length >= 8, limit: me.limit, drift: first == null ? 0 : me.offset - first, trip: middle(all.map(function (s) { return s.trip; })), answers: all.length };
      },
    };
  }

  // ---- What one phone feels. move(ms, acceleration, turning speed or null) ----
  /** A knock: one reading, or two alike, that stick out between their neighbours, while the phone was not being swung. */
  function knocks(tell) {
    var past = [], last = -1e9, held = null;
    /** How far the `wide` readings from i on stick out, and how unlike what comes before and after them is. */
    function spike(i, wide) {
      var p = past[i - 1].a, q = past[i + wide].a, m = past[i].a, n = past[i + wide - 1].a;
      return {
        out: size([0, 1, 2].map(function (k) { return (m[k] + n[k] - p[k] - q[k]) / 2; })),
        step: size([0, 1, 2].map(function (k) { return q[k] - p[k]; })), apart: size([0, 1, 2].map(function (k) { return m[k] - n[k]; })),
      };
    }
    /** A knock is over at once: before and after it are alike. When a shake begins, they are not. */
    function sharp(i, wide) {
      var s = spike(i, wide), before = Math.max(spike(i - 5, wide).out, spike(i - 4, wide).out, spike(i - 3, wide).out, 0.5);
      return s.out >= KNOCK.spike && s.step <= (wide === 1 ? 1.4 : 0.5) * s.out && s.apart <= 0.5 * s.out && s.out >= KNOCK.over * before ? s.out : 0;
    }
    return function (t, a, w) {
      var newest = past[past.length - 1];
      if (newest && t - newest.t < 4 && size([0, 1, 2].map(function (k) { return a[k] - newest.a[k]; })) < 0.01) return;    // the same reading again
      past.push({ t: t, a: a, w: w ? size(w) : 0 });
      if (past.length > 9) past.shift();
      if (past.length < 9 || past[8].t - past[6].t > 2 * KNOCK.gap || t - past[0].t > 9 * KNOCK.gap) { held = null; return; }
      // With few readings the push of a fast shake is one reading long as well. A shake goes on, a knock does not: wait for that.
      if (held && past[7].t - held.t > KNOCK.gap && spike(7, 1).out > KNOCK.goes * held.strength) held = null;
      if (held && t - held.t >= KNOCK.wait) { tell(held); held = null; }
      var one = sharp(7, 1), two = one ? 0 : sharp(6, 2), i = one ? 7 : 6;
      if (!(one || two) || past[i].t - last < KNOCK.rest) return;
      if (Math.max(past[i - 4].w, past[i - 3].w, past[i - 2].w) > KNOCK.turning) return;
      last = past[i].t;
      var knock = { t: last, strength: Math.round((one || two) * 10) / 10 };
      if ((t - past[0].t) / 8 > KNOCK.slow) held = knock; else tell(knock);
    };
  }
  /** Since when it is still, or null. */
  function stillness() {
    var past = [], since = null;
    return function (t, a, w) {
      past.push({ t: t, a: a });
      while (past.length > 1 && t - past[0].t > STILL.ms) past.shift();
      var mid = [0, 1, 2].map(function (k) { return past.reduce(function (n, r) { return n + r.a[k]; }, 0) / past.length; });
      if ((w && size(w) > STILL.turning) || size([a[0] - mid[0], a[1] - mid[1], a[2] - mid[2]]) > STILL.push) since = null;
      else if (since == null) since = t;
      return since != null && t - since >= STILL.ms ? since : null;
    };
  }
  /** Shakes: the time of the hardest push each way, told when the next push comes. a without gravity. */
  function shakes(tell) {
    var push = null;
    return function (t, a) {
      var s = size(a);
      if (push && t - push.t > SHAKE.latest) push = null;
      if (s < SHAKE.push) return;
      if (push && dot(a, push.a) > -0.3 * s * push.s) { if (s > push.s && dot(a, push.a) > 0) push = { t: t, a: a, s: s }; return; }
      if (push && t - push.t < SHAKE.soonest) return;
      if (push) tell(push.t);
      push = { t: t, a: a, s: s };
    };
  }
  /** Which way is up, in the phone's own axes, from the angles of a deviceorientation event. */
  function up(beta, gamma) {
    var b = beta * RAD, g = gamma * RAD;
    return [-Math.cos(b) * Math.sin(g), Math.sin(b), Math.cos(b) * Math.cos(g)];
  }
  /** Pouring over an edge ('up' is the top), and lying flat to catch it. pour(t, edge); level(from, to or null). */
  function pouring(pour, level, over) {
    var ways = over || ['up'];
    var from = null, edge = '', armed = true, flat = null, last = null;
    return function (t, beta, gamma) {
      var u = up(beta, gamma), down = { up: -u[1], left: u[0], right: -u[0] };
      var most = ways.reduce(function (a, b) { return down[b] > down[a] ? b : a; });
      var speed = last ? Math.acos(Math.max(-1, Math.min(1, dot(u, last.u)))) / RAD / Math.max(0.008, (t - last.t) / 1000) : 0;
      last = { t: t, u: u };
      if (down[most] < POUR.again) armed = true;
      if (down[most] < POUR.edge || u[2] < -0.5 || most !== edge || speed > POUR.turning) from = null;   // a swing passes, a pour stays
      edge = most;
      if (down[most] >= POUR.edge && from == null) from = t;
      if (from != null && armed && t - from >= POUR.hold) { armed = false; pour(from, most); }
      if (u[2] > LEVEL && flat == null) level(flat = t, null);
      else if (u[2] <= LEVEL && flat != null) { level(flat, t); flat = null; }
    };
  }
  /** Fingers that leave over an edge of the screen or come in over one. at(kind, ms, x, y, width, height) */
  function edges(out, into) {
    var fingers = {};
    /** The edge a movement goes to, and how far along that edge (0..1) it is. */
    function way(dx, dy) { return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up'; }
    function from(edge, x, y, w, h) { return edge === 'left' ? x / w : edge === 'right' ? 1 - x / w : edge === 'up' ? y / h : 1 - y / h; }
    function along(edge, x, y, w, h) { return edge === 'left' || edge === 'right' ? y / h : x / w; }
    return function (kind, id, t, x, y, w, h) {
      var f = fingers[id];
      if (kind === 'down') { fingers[id] = { t: t, x: x, y: y, path: [[t, x, y]], in: false }; return; }
      if (!f) return;
      if (kind === 'move') f.path = f.path.filter(function (p) { return t - p[0] < 120; }).concat([[t, x, y]]);
      if (!f.in && Math.hypot(x - f.x, y - f.y) >= SWIPE.far) {
        f.in = true;
        var side = OTHER[way(x - f.x, y - f.y)];
        if (from(side, f.x, f.y, w, h) <= SWIPE.into) into(f.t, side, along(side, f.x, f.y, w, h));
      }
      if (kind === 'move') return;
      delete fingers[id];
      var end = f.path[f.path.length - 1], begin = f.path[0], to = way(end[1] - begin[1], end[2] - begin[2]);
      if (Math.hypot(end[1] - f.x, end[2] - f.y) < SWIPE.long || Math.hypot(end[1] - begin[1], end[2] - begin[2]) < SWIPE.far / 2) return;
      if (from(to, end[1], end[2], w, h) <= SWIPE.out) out(end[0], to, along(to, end[1], end[2], w, h));
    };
  }

  // ---- What several phones felt, in common time ----
  /** knocksOf: { id: [{ t, strength }] }. Each knock is used once, the closest two first. extra(a, b): ms their clocks may differ. */
  function bumps(knocksOf, extra) {
    var ids = Object.keys(knocksOf).sort(), near = [], used = [];
    ids.forEach(function (a, i) {
      ids.slice(i + 1).forEach(function (b) {
        var most = Math.min(BUMP_MOST, BUMP + (extra ? extra(a, b) : 0));
        knocksOf[a].forEach(function (k) {
          knocksOf[b].forEach(function (l) { if (Math.abs(k.t - l.t) <= most) near.push({ a: a, b: b, k: k, l: l, apart: Math.abs(k.t - l.t) }); });
        });
      });
    });
    return near.sort(function (p, q) { return p.apart - q.apart; }).filter(function (p) {
      if (used.indexOf(p.k) >= 0 || used.indexOf(p.l) >= 0) return false;
      used.push(p.k, p.l);
      return true;
    }).map(function (p) { return { a: p.a, b: p.b, t: (p.k.t + p.l.t) / 2, apart: p.apart, strength: Math.min(p.k.strength, p.l.strength) }; })
      .sort(function (p, q) { return p.t - q.t; });
  }
  /** How alike two rows of beats are. By chance the nearest beat is a quarter of the time between two beats away: score 0. */
  function alike(a, b) {
    var none = { score: 0, off: 0, share: 0, beats: Math.min(a.length, b.length) };
    if (a.length < 4 || b.length < 4) return none;
    var few = a.length <= b.length ? a : b, many = few === a ? b : a, gaps = [];
    for (var i = 1; i < many.length; i++) gaps.push(many[i] - many[i - 1]);
    var gap = middle(gaps), offs = few.map(function (t) { return many.reduce(function (best, u) { return Math.abs(u - t) < Math.abs(best) ? u - t : best; }, 1e9); });
    var off = middle(offs), away = middle(offs.map(Math.abs)), share = few.length / many.length;
    // One of them twice as fast hits every beat of the other: that is not the same beat, so the share counts too.
    return { score: Math.max(0, 1 - away / (gap / 4)) * Math.min(1, share / 0.75), off: few === a ? off : -off, share: share, beats: few.length };
  }
  /** Who caught it? levels: { id: [[from, to or null]] }, now: common time. { to, ms }, to null: spilled; or null: not known yet. */
  function caught(pour, levels, now) {
    var best = null;
    Object.keys(levels).forEach(function (id) {
      if (id === pour.id) return;
      levels[id].forEach(function (l) {
        var from = Math.max(l[0], pour.t - CATCH.before), to = Math.min(l[1] == null ? now : l[1], pour.t + CATCH.after);
        if (to - from >= CATCH.hold && (!best || from < best.from)) best = { to: id, from: from, ms: Math.max(0, from - pour.t) };
      });
    });
    return best ? { to: best.to, ms: best.ms } : now > pour.t + CATCH.after + KEEP ? { to: null, ms: 0 } : null;
  }
  /**
   * The finger that came in where another left, soon after: over the opposite edge, or over the same one when the phones lie
   * head to foot. outs and intos: { id, t, edge, pos }.
   */
  function across(out, intos) {
    var fits = intos.filter(function (i) { return i.id !== out.id && (i.edge === OTHER[out.edge] || i.edge === out.edge) && i.t - out.t > -60 && i.t - out.t < SWIPE.most; });
    var i = fits.sort(function (a, b) { return a.t - b.t; })[0];
    var facing = !!i && i.edge === out.edge;
    return i ? { from: out.id, to: i.id, t: out.t, edge: out.edge, ms: Math.max(0, i.t - out.t), shift: (facing ? 1 - i.pos : i.pos) - out.pos, facing: facing } : null;
  }

  // ---- Notes: what a phone tells the others. Texts, because a game's rules may cut large numbers ----
  function pack(rows) { return rows.map(function (r) { return r.map(function (v) { return v == null ? '' : Math.round(v * 100) / 100; }).join(':'); }).join(','); }
  function unpack(text) {
    return typeof text !== 'string' || !text ? [] : text.split(',').slice(0, 20).map(function (r) { return r.split(':').slice(0, 4).map(function (v) { return v === '' || !isFinite(v) ? null : Number(v); }); })
      .filter(function (r) { return r[0] != null; });
  }
  var KINDS = { knocks: 8, beats: 12, pours: 3, levels: 4, outs: 4, intos: 4 };

  function together(opts) {
    var o = opts || {}, me = o.me, time = clock(), asked = {}, n = Math.floor(Math.random() * 1e6) * 1000, asks = 0, askedAt = -1e9;
    var mine = { knocks: [], beats: [], pours: [], levels: [], outs: [], intos: [] }, still = null;   // on this phone's own clock
    var others = {}, told = [], changed = false, postedAt = -1e9, timer = null;

    function put(kind, row) { mine[kind].push(row); if (mine[kind].length > 40) mine[kind].shift(); changed = true; judge(); }
    var felt = [], touches = [];
    function touched(t) { touches.push(t); if (touches.length > 20) touches.shift(); }
    /** Knocks that have waited long enough, without a finger on the glass at the same moment. */
    function release(t) {
      while (felt.length && t - felt[0].t >= TOUCH.wait) {
        var k = felt.shift();
        if (!touches.some(function (x) { return Math.abs(x - k.t) < TOUCH.near; })) put('knocks', [k.t, k.strength]);
      }
    }
    var knock = knocks(function (k) { felt.push(k); });
    var calm = stillness(), shaken = shakes(function (t) { put('beats', [t]); });
    var tilt = pouring(function (t, edge) { put('pours', [t, EDGES.indexOf(edge)]); }, function (from, to) {
      if (to == null) { put('levels', [from, null]); return; }
      mine.levels[mine.levels.length - 1][1] = to; changed = true; judge();
    }, o.over);
    var finger = edges(function (t, edge, pos) { put('outs', [t, EDGES.indexOf(edge), pos]); }, function (t, edge, pos) { put('intos', [t, EDGES.indexOf(edge), pos]); });

    function at(stamp) { return stamp + (time.offset || 0); }
    /** My own rows in common time. Reckoned anew each time, so an early row gains from a better clock. */
    function own(kind) { return mine[kind].map(function (r) { return [at(r[0])].concat(kind === 'levels' ? [r[1] == null ? null : at(r[1])] : r.slice(1)); }); }
    function rowsOf(id, kind) { return id === me ? own(kind) : (others[id] || {})[kind] || []; }
    function ids() { return Object.keys(others).concat(me == null || time.offset == null ? [] : [me]); }
    function now() { return time.offset == null ? Math.max.apply(null, [0].concat(Object.keys(others).map(function (id) { return others[id].now; }))) : at(performance.now()); }
    function each(kind, make) { return ids().reduce(function (all, id) { return all.concat(rowsOf(id, kind).map(function (r) { return make(id, r); })); }, []); }
    function by(kind, make) { var out = {}; ids().forEach(function (id) { out[id] = rowsOf(id, kind).map(make); }); return out; }
    /** Once for each thing that happened, however often the notes repeat it. */
    function once(kind, who, t) {
      if (told.some(function (x) { return x.kind === kind && x.who === who && Math.abs(x.t - t) < KNOCK.rest; })) return false;
      told.push({ kind: kind, who: who, t: t });
      if (told.length > 60) told.shift();
      return true;
    }
    function limitOf(id) { return id === me ? time.limit || 0 : (others[id] || {}).limit || 0; }

    function judge() {
      var t = now(), all = ids();
      if (all.length < 2) return;
      if (o.onBump) bumps(by('knocks', function (r) { return { t: r[0], strength: r[1] }; }), function (a, b) { return limitOf(a) + limitOf(b); }).forEach(function (b) {
        if (t - b.t < REMEMBER && (all.length === 2 || t - b.t > CROWD) && once('bump', b.a + ' ' + b.b, b.t)) o.onBump(b);
      });
      if (o.onPour) each('pours', function (id, r) { return { id: id, t: r[0], edge: EDGES[r[1]] }; }).forEach(function (p) {
        var c = t - p.t < REMEMBER && caught(p, by('levels', function (r) { return r; }), t);
        if (c && once('pour', p.id, p.t)) o.onPour({ from: p.id, to: c.to, t: p.t, edge: p.edge, ms: c.ms });
      });
      if (o.onSwipe) {
        var row = function (id, r) { return { id: id, t: r[0], edge: EDGES[r[1]], pos: r[2] || 0 }; }, intos = each('intos', row);
        each('outs', row).forEach(function (out) {
          var s = t - out.t < REMEMBER && across(out, intos);
          if (s && once('swipe', s.from, s.t)) o.onSwipe(s);
        });
      }
    }

    function note() {
      var out = { limit: Math.round(time.limit * 10) / 10, now: pack([[now()]]), still: still == null ? '' : pack([[at(still)]]) };
      Object.keys(KINDS).forEach(function (k) { out[k] = pack(own(k).slice(-KINDS[k])); });
      return out;
    }
    function tick() {
      var t = performance.now();
      release(t);
      if (o.ask && t - askedAt > (asks < 20 ? 95 : 1000)) {
        askedAt = t; asks += 1; n += 1;
        asked[n] = t; delete asked[n - 30];
        o.ask(n);
      }
      if (o.post && time.result().ready && (t - postedAt >= KEEP || (changed && t - postedAt >= POST))) { postedAt = t; changed = false; o.post(note()); }
      judge();
    }

    function feed(e) {
      var a = vector(e.acceleration, ['x', 'y', 'z']), g = vector(e.accelerationIncludingGravity, ['x', 'y', 'z']), w = vector(e.rotationRate, ['alpha', 'beta', 'gamma']), was = still;
      if (!a && !g) return;
      knock(e.timeStamp, a || g, w);
      still = calm(e.timeStamp, a || g, w);
      if ((was == null) !== (still == null)) changed = true;
      if (o.shakes && a) shaken(e.timeStamp, a);
    }
    function angle(e) { if (e.beta != null && e.gamma != null) tilt(e.timeStamp, e.beta, e.gamma); }

    var us = {
      clock: time, now: now, at: at, feed: feed, angle: angle,
      answer: function (k, server) {
        if (asked[k] == null || !isFinite(server)) return;
        time.add(asked[k], performance.now(), Number(server));
        delete asked[k];
      },
      touch: function (e) {
        var kind = { pointerdown: 'down', pointermove: 'move', pointerup: 'up', pointercancel: 'up' }[e.type];
        if (kind && kind !== 'move') touched(e.timeStamp);
        if (kind) finger(kind, e.pointerId, e.timeStamp, e.clientX, e.clientY, window.innerWidth, window.innerHeight);
      },
      beat: function (stamp) { touched(stamp); put('beats', [stamp]); },
      hear: function (id, note) {
        if (id === me || !note || typeof note.now !== 'string') return;       // not a note: a game may send other things too
        var them = others[id] = others[id] || {};
        them.now = (unpack(note.now)[0] || [0])[0]; them.limit = Number(note.limit) || 0;
        them.still = (unpack(note.still)[0] || [null])[0];
        Object.keys(KINDS).forEach(function (k) {                              // a note has only the newest: keep those before it
          var fresh = unpack(note[k]);
          them[k] = (them[k] || []).filter(function (r) { return !fresh.length || r[0] < fresh[0][0] - 60; }).concat(fresh).slice(-40);
        });
        judge();
      },
      rows: rowsOf,
      forget: function (id) { delete others[id]; },
      beats: function (id, from) { return rowsOf(id, 'beats').map(function (r) { return r[0]; }).filter(function (t) { return t >= (from || 0); }); },
      alike: function (a, b, from) { return alike(us.beats(a, from), us.beats(b, from)); },
      stillFor: function (one) {
        var since = (one == null ? ids() : [one]).map(function (id) { return id === me ? (still == null ? null : at(still)) : (others[id] || { still: null }).still; });
        return (one == null && since.length < 2) || since.indexOf(null) >= 0 ? 0 : Math.max(0, now() - Math.max.apply(null, since));
      },
      stop: function () {
        clearInterval(timer);
        window.removeEventListener('devicemotion', feed);
        window.removeEventListener('deviceorientation', angle);
      },
    };
    if (me != null) {
      timer = setInterval(tick, 25);
      if (o.listen !== false) { window.addEventListener('devicemotion', feed); window.addEventListener('deviceorientation', angle); }
    }
    return us;
  }

  if (typeof SH !== 'undefined' && SH.sense) SH.sense.add('together', together);
  if (typeof module !== 'undefined' && module.exports) module.exports = { together: together, clock: clock, knocks: knocks, stillness: stillness, shakes: shakes, up: up, pouring: pouring, edges: edges, bumps: bumps, alike: alike, caught: caught, across: across, pack: pack, unpack: unpack };
})();
