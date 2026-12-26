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

  function make(item) {
    var el = document.createElement('div');
    el.className = 'ct-card';
    el.innerHTML = renderTableCard(item.card || null, { facedown: !item.card, dataId: '', meld: item.meld });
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
      if (c && c._look !== look) { c.remove(); c = null; }
      if (!c) { c = make(it); c._look = look; fresh.push(c); }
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

  root.SH = root.SH || {};
  root.SH.cardTableCards = { show: show, lay: LAY, items: toItems };
})(typeof window !== 'undefined' ? window : globalThis);
