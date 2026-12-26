// Cards lying on the shared TV table (public/js/card-table.js): how a group of cards lies, and
// groups that keep their card elements between updates, so a card in the air is never cut off.
(function (root) {
  'use strict';

  /* ---------- How cards lie. All numbers are card widths; a card is 1 x 1.42. ----------
     Each function returns { w, h, at: [{ x, y, r }] } for the items it gets. */
  var LAY = {
    /** Side by side; closer when they would be wider than max (in card widths). */
    row: function (items, o) {
      var n = items.length, step = n > 1 ? Math.min(o.step || 1.07, ((o.max || 99) - 1) / (n - 1)) : 0;
      var slots = Math.max(n, o.slots || 0), w = slots ? 1 + (slots - 1) * (o.slots ? (o.step || 1.07) : step) : 1;
      return { w: w, h: 1.42, at: items.map(function (_, i) { return { x: i * step, y: 0, r: 0 }; }) };
    },
    /** A hand held in a fan. */
    fan: function (items, o) {
      var n = items.length, step = n > 1 ? Math.min(o.step || 0.42, ((o.max || 3) - 1) / (n - 1)) : 0;
      var turn = Math.min(o.arc || 26, n * 5), w = 1 + step * Math.max(0, n - 1);
      return { w: w, h: 1.5, at: items.map(function (_, i) {
        var t = n > 1 ? i / (n - 1) - 0.5 : 0;
        return { x: i * step, y: 0.03 + t * t * Math.min(0.5, n * 0.045), r: t * turn };
      }) };
    },
    /** A loose heap, every card at its own tilt (the same as on the phones). The top one is straighter. */
    pile: function (items) {
      return { w: 1, h: 1.42, at: items.map(function (it, i) {
        var t = tcPileTilt(it.key), top = i === items.length - 1;
        return { x: t.dx / 92, y: t.dy / 92, r: top ? t.rot * 0.4 : t.rot };
      }) };
    },
    /** A squared deck: a few cards show as its thickness. */
    deck: function (items) {
      return { w: 1, h: 1.42, at: items.map(function (_, i) { return { x: -i * 0.014, y: -i * 0.022, r: 0 }; }) };
    },
    /** Places on the cloth (item.spot 0, 1, 2 …), a card that is "over" lies on the one under it. */
    spots: function (items, o) {
      var step = o.step || 1.1, spots = o.slots || 3;
      return { w: 1 + (spots - 1) * step, h: 1.62, at: items.map(function (it) {
        var t = tcPileTilt(it.key).rot / 14;
        return it.over ? { x: it.spot * step, y: 0.2, r: t * 1.6 } : { x: it.spot * step + 0.03, y: 0, r: -t * 2.2 };
      }) };
    },
    /** A column where each card covers the one above it and leaves its corner to read. */
    column: function (items, o) {
      var n = items.length, step = o.step || 0.34;
      return { w: 1, h: 1.42 + step * (Math.max(n, o.slots || 0) - 1), at: items.map(function (it, i) {
        return { x: 0, y: (it.spot == null ? i : it.spot) * step, r: 0 };
      }) };
    },
  };

  /** [card | null] or a number of face-down cards -> items with stable keys. */
  function toItems(cards) {
    if (typeof cards === 'number') cards = Array.from({ length: Math.max(0, cards) }, function () { return null; });
    return (cards || []).map(function (c, i) {
      if (!c) return { key: 'back' + i, card: null };
      return c.key != null ? c : { key: String(c.id), card: c };
    });
  }

  /** soon(fn): while a table is being built its cards get their pictures a few at a time. o.lazy in
   *  show(): not before they fly (card-table-motion.js), or when that flight is hurried. */
  function make(item, soon) {
    var el = document.createElement('div');
    el.className = 'ct-card';
    el._fill = function () {
      el._fill = null;
      el.innerHTML = renderTableCard(item.card || null, { facedown: !item.card, dataId: '', meld: item.meld });
    };
    if (soon) soon(function () { if (el._fill) el._fill(); }); else el._fill();
    return el;
  }

  /**
   * Show these cards in a group element. A card that is still there keeps its element and
   * slides to its new place; new ones are made, and the ones that left are taken away.
   * Returns { fresh: [el], all: [el] } in the order of the items.
   */
  function show(el, cards, o) {
    o = o || {};
    var items = toItems(cards), have = el._ct || (el._ct = {}), next = {}, fresh = [];
    var lay = (LAY[o.lay] || LAY.row)(items, o);
    el.style.width = 'calc(var(--tc-w) * ' + lay.w.toFixed(3) + ')';
    el.style.height = 'calc(var(--tc-w) * ' + lay.h.toFixed(3) + ')';
    var all = items.map(function (it, i) {
      var c = have[it.key], look = (it.card ? 'up' : 'down') + (it.meld || '');
      if (c && (c._look !== look || c._gone)) {   // turned over, or swept away and now back
        c.remove(); c = null; }
      if (!c) { c = make(it, o.lazy ? function () {} : o.soon); c._look = look; fresh.push(c); }
      var p = lay.at[i];
      var tf = 'translate(calc(var(--tc-w) * ' + p.x.toFixed(3) + '), calc(var(--tc-w) * ' + p.y.toFixed(3) + ')) rotate(' + p.r.toFixed(1) + 'deg)';
      if (c._tf !== tf) { c.style.transform = tf; c._tf = tf; }
      if (c._z !== i) { c.style.zIndex = i + 1; c._z = i; }
      c.classList.toggle('is-lit', !!it.lit);
      c.classList.toggle('is-low', !!it.low);
      next[it.key] = c;
      if (c.parentNode !== el) el.appendChild(c);
      return c;
    });
    Object.keys(have).forEach(function (k) { if (next[k] !== have[k]) have[k].remove(); });
    el._ct = next;
    return { fresh: fresh, all: all };
  }

  /** Load the pictures of the whole deck ahead, one per call of soon, so no card is ever blank when it turns. */
  var warm = {};
  function warmFaces(soon) {
    if (typeof Image === 'undefined') return;
    'hsdc'.split('').forEach(function (suit) {
      for (var rank = 1; rank <= 13; rank++) (function (url) {
        if (warm[url]) return;
        soon(function () { if (!warm[url]) { warm[url] = new Image(); warm[url].src = url; } });
      })(tcFaceUrl({ suit: suit, rank: rank }));
    });
  }

  /**
   * The page's Tailwind script builds its whole style sheet again each time a class name it has
   * never seen turns up, and the browser then works out every element anew: on a TV that was most
   * of the stutter when a table was built and dealt. It remembers names, so all of ours are shown
   * to it once, in the lobby, on an element nobody sees.
   */
  function announce() {
    var names = { ct: 1 };
    Array.prototype.forEach.call(document.styleSheets, function (sheet) {
      if (!/card-table|table-cards|ai-|\/games\/card-/.test(sheet.href || '')) return;
      try { JSON.stringify(Array.prototype.map.call(sheet.cssRules, function (r) { return r.cssText; })).replace(/\.([a-z][\w-]*)(?=[\s.,:>{)[+~])/gi, function (_, n) { names[n] = 1; }); } catch (e) { /* another site's sheet */ }
    });
    // Names without a rule of their own, and those the page adds when a game starts.
    ('is-up is-out is-tall is-late is-hot is-good is-dealer is-calm is-win has-dealer ct-bubble is-side ct-chip is-fly tc-chip tc-chip-h tc-chip-d tc-chip-c tc-chip-s tc-chip-suit tc-md tc-red tc-suit-h tc-suit-d tc-suit-c tc-suit-s tc-idx-suit tc-cidx tc-cidx-tall tc-cidx-ten is-hand is-table is-bet ct-place-deck ct-place-pile ct-place-history ct-place-board ct-place-pot ct-place-dealer ' +
      'in-game game-immersive rc-go toast-exit score-panel-title score-panel-meta score-entry score-rank score-name score-value rank-gold rank-silver rank-bronze inline-player-avatar ai-bubble ai-bubble-out ai-intro ai-intro-face ai-intro-lost ai-intro-name ai-intro-rig ai-robot ai-seat-rig ai-seat-slot ai-stage').split(' ').forEach(function (n) { names[n] = 1; });
    (typeof SH_AI === 'undefined' ? [] : SH_AI).forEach(function (p) { names['ai-robot-' + p.entrance] = names['ai-intro-' + p.entrance] = 1; });
    var el = document.createElement('i');
    el.hidden = true;
    el.style.display = 'none';
    el.className = Object.keys(names).join(' ');
    document.body.appendChild(el);
    setTimeout(function () { el.remove(); }, 0);
  }
  if (typeof document !== 'undefined' && root.addEventListener) root.addEventListener('load', function () { setTimeout(announce, 300); });

  /* ---------- Chips lying in stacks ---------- */
  var KINDS = [[500, '#8b5cf6'], [100, '#1f2f5c'], [25, '#17915a'], [10, '#2c6be0'], [5, '#e8364f'], [1, '#7c8db0']];
  var SPLIT = { 500: [100, 100, 100, 100, 100], 100: [25, 25, 25, 25], 25: [10, 10, 5], 10: [5, 5], 5: [1, 1, 1, 1, 1] };
  var TALL = 5, MOST = 15;

  /** The chips for an amount, largest first. More money always looks like at least as much. */
  function chipsFor(amount) {
    var left = Math.max(0, Math.round(tcNum(amount))), out = [];
    if (!left) return out;
    var want = Math.min(MOST, Math.round(1 + 2.4 * Math.log(left) / Math.LN10));
    KINDS.forEach(function (k) { while (left >= k[0] && out.length < want) { out.push(k[0]); left -= k[0]; } });
    while (out.length < want) {
      var at = out.findIndex(function (v) { return SPLIT[v]; });
      if (at < 0) break;
      out.splice.apply(out, [at, 1].concat(SPLIT[out[at]]));
      out.sort(function (a, b) { return b - a; });
    }
    return out.slice(0, want);
  }
  function chipColor(v) { return (KINDS.find(function (k) { return k[0] === v; }) || KINDS[4])[1]; }

  /** Show an amount as stacks of chips in an element (--tc-w is one chip). Its chips are reused. */
  function chips(el, amount) {
    var list = chipsFor(amount), have = el._chips || (el._chips = []), stacks = Math.ceil(list.length / TALL);
    el.style.width = 'calc(var(--tc-w) * ' + Math.max(1, 1 + (stacks - 1) * 0.94).toFixed(2) + ')';
    el.style.height = 'calc(var(--tc-w) * 1.6)';
    list.forEach(function (v, i) {
      var c = have[i];
      if (!c) { c = have[i] = document.createElement('i'); c.className = 'ct-chip'; el.appendChild(c); }
      var x = Math.floor(i / TALL) * 0.94, y = 0.6 - (i % TALL) * 0.15;
      c.hidden = false;
      if (c._v !== v) { c._v = v; c.style.setProperty('--chip', chipColor(v)); }
      c.style.transform = 'translate(calc(var(--tc-w) * ' + x.toFixed(2) + '), calc(var(--tc-w) * ' + y.toFixed(2) + '))';
    });
    for (var i = list.length; i < have.length; i++) have[i].hidden = true;
    return list.length;
  }

  root.SH = root.SH || {};
  root.SH.cardTableCards = { show: show, lay: LAY, items: toItems, warm: warmFaces, chips: chips, chipsFor: chipsFor, chipColor: chipColor };
})(typeof window !== 'undefined' ? window : globalThis);
