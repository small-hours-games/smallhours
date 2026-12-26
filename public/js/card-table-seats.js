// Where everybody sits at the shared card table on the TV (public/js/card-table.js), and how big
// the seats and the middle can be. Pure functions, no page. All numbers are design units (u):
// one pixel of a 1600x900 screen; the table fills the screen, so 4:3 is 1600x1200 of them.
(function (root) {
  'use strict';

  var EDGE = 54;      // screen edge to a seat: the rail, and a little cloth
  var GAP = 14;       // the least air between two things
  var AIR = 22;       // between two seats, so it is clear whose cards they are
  var CORNER = 34;    // seats in a corner step in, because the table's corners are round

  /**
   * The seats, clockwise from the upper left (as cards are dealt): centre { x, y }, whether the
   * name lies above or below the cards (up: at the upper rail), and mirror for the right half.
   * dealer: true keeps the top for the house, and the seats run clockwise from its left hand
   * (the right of the picture).
   */
  function places(n, o) {
    var w = o.w, h = o.h, sw = o.seatW, sh = o.seatH;
    n = Math.max(0, Math.min(8, n | 0));
    var L = EDGE + sw / 2, R = w - L, T = EDGE + sh / 2, B = h - T, C = w / 2, M = h / 2;
    // k seats down one side, between two heights.
    function side(x, k, top, bottom) {
      var out = [], free = (bottom - top - k * sh) / (k + 1);
      for (var i = 0; i < k; i++) out.push([x, top + free * (i + 1) + sh * (i + 0.5)]);
      return out;
    }
    // k seats along the bottom, right to left.
    function foot(k, inset) {
      if (k === 1) return [[C, B]];
      var out = [], x0 = R - inset, x1 = L + inset;
      for (var i = 0; i < k; i++) out.push([x0 + (x1 - x0) * i / (k - 1), B]);
      return out;
    }
    var list;
    var low = h - EDGE - sh - GAP;   // where the bottom row starts, for the seats at the sides
    if (o.dealer) {
      var perSide = n < 2 ? 0 : n < 6 ? 1 : 2;
      var under = n - 2 * perSide;
      var end = under ? low : h - EDGE;
      var begin = perSide === 1 ? Math.max(EDGE, end - sh * 1.9) : EDGE;
      var right = side(R, perSide, begin, end);
      var left = side(L, perSide, begin, end).reverse();
      list = right.concat(under ? foot(under, under > 3 ? 0 : Math.max(CORNER, sw * 0.42)) : [], left);
    } else {
      var c = CORNER, x6 = 78;
      if (n === 1) list = [[C, B]];
      else if (n === 2) list = [[L, M], [R, M]];
      else if (n === 3) list = [[L, M - sh * 0.2], [R, M - sh * 0.2], [C, B]];
      else if (n === 4) list = [[L + c, T], [R - c, T], [R - c, B], [L + c, B]];
      else if (n === 5) list = [[L + c, T], [R - c, T], [R, M + sh * 0.62], [C, B], [L, M + sh * 0.62]];
      else if (n === 6) list = [[L + x6, T], [R - x6, T], [R, M], [R - x6, B], [L + x6, B], [L, M]];
      else if (n === 7) list = [[L + x6, T], [R - x6, T], [R, M]].concat(foot(3, c), [[L, M]]);
      else {
        var high = EDGE + sh + GAP, in8 = Math.max(x6, sw * 0.62);
        list = n ? [[L + in8, T], [R - in8, T]].concat(side(R, 2, high, low), foot(2, in8), side(L, 2, high, low).reverse()) : [];
      }
    }
    return list.map(function (p) {
      return { x: p[0], y: p[1], up: p[1] < h * 0.6, mirror: p[0] > C + 1, centre: Math.abs(p[0] - C) < 1 };
    });
  }

  function hits(ax, ay, aw, ah, bx, by, bw, bh, gap) {
    return Math.abs(ax - bx) < (aw + bw) / 2 + gap - 0.01 && Math.abs(ay - by) < (ah + bh) / 2 + gap - 0.01;
  }

  /** Do two seats touch? */
  function crowded(list, sw, sh) {
    for (var i = 0; i < list.length; i++) {
      for (var j = i + 1; j < list.length; j++) {
        if (hits(list[i].x, list[i].y, sw, sh, list[j].x, list[j].y, sw, sh, AIR)) return true;
      }
    }
    return false;
  }

  /**
   * The largest seats, and then the largest middle, that fit without touching.
   * o: { w, h, dealer, seat: { w, h, min, max }, mid: { w, h, min, max, head, foot, core } }
   *   mid.w x mid.h is the row of piles at scale 1; head and foot are the words above and
   *   below it (fixed height), core their width.
   * Returns { s, m, seats, mid: { x, y, w, h, top, bottom } }: y is the middle of the row.
   */
  function fit(n, o) {
    var seat = o.seat, mid = o.mid, w = o.w, h = o.h;
    var head = mid.head || 0, foot = mid.foot || 0, core = mid.core || mid.w;
    var smax = seat.max || 1.3, smin = seat.min || 0.6, best = null;
    for (var s = smax; s >= smin - 1e-6; s -= 0.02) {
      var sw = seat.w * s, sh = seat.h * s;
      var list = places(n, { w: w, h: h, seatW: sw, seatH: sh, dealer: o.dealer });
      var last = s - 0.02 < smin - 1e-6;
      if (crowded(list, sw, sh) && !last) continue;
      for (var m = mid.max || 1.5; m >= (last ? 0.4 : mid.min || 0.8) - 1e-6; m -= 0.02) {
        var y = middleY(list, sw, sh, m);
        if (y == null) continue;
        best = { s: s, m: m, seats: list, mid: { x: w / 2, y: y, w: mid.w * m, h: mid.h * m, top: y - mid.h * m / 2 - head, bottom: y + mid.h * m / 2 + foot } };
        return best;
      }
    }
    return { s: smin, m: 0.4, seats: places(n, { w: w, h: h, seatW: seat.w * smin, seatH: seat.h * smin, dealer: o.dealer }),
      mid: { x: w / 2, y: h / 2, w: mid.w * 0.4, h: mid.h * 0.4, top: h / 2 - mid.h * 0.2 - head, bottom: h / 2 + mid.h * 0.2 + foot } };

    // The height of the row nearest to the centre of the table where words and piles are free.
    function middleY(list, sw, sh, m) {
      var rh = mid.h * m, from = EDGE + head + rh / 2, to = h - EDGE - foot - rh / 2;
      if (from > to) return null;
      var aim = Math.max(from, Math.min(to, h * (mid.at || 0.5)));
      for (var d = 0; d <= h / 2; d += 4) {
        for (var k = 0; k < 2; k++) {
          var y = k ? aim - d : aim + d;
          if (y < from - 0.01 || y > to + 0.01) continue;
          var ok = list.every(function (p) {
            return !hits(w / 2, y, mid.w * m, rh, p.x, p.y, sw, sh, GAP) &&
              !hits(w / 2, y + (foot - head) / 2, core, rh + head + foot, p.x, p.y, sw, sh, GAP);
          });
          if (ok) return y;
        }
      }
      return null;
    }
  }

  var api = { places: places, fit: fit, crowded: crowded, EDGE: EDGE };
  root.SH = root.SH || {};
  root.SH.cardTableSeats = api;
})(typeof window !== 'undefined' ? window : globalThis);
