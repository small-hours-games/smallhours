// Sjuan on the TV: the shared card table (SH.cardTable, public/js/card-table.js) with the four
// suits side by side in the middle, the deck on one side of them and the last moves on the other.
//
// The rule behind the picture: each suit has one card to build on (stacks[suit]), and the next
// card is one up or one down from it. That card lies bright on top; the seven and the other end
// of the suit are shaded. Small cards above and below say what can come next. The seven a suit starts
// from is only a mark in the cloth: the real seven is still in the deck or a hand, and can be played.

    var SJ_SUITS = ['h', 'd', 'c', 's'];
    var SJ_CARD = 150;                                       // width of a middle card at scale 1 (u)
    var SJ_LANE = { x: 1.2, y: 0.42, top: 0.36 };            // in card widths: suit to suit, card to card, room for the small card
    var SJ_WIDE = (1 + 3 * SJ_LANE.x) * SJ_CARD, SJ_HIGH = (1.42 + 2 * SJ_LANE.y + 2 * SJ_LANE.top) * SJ_CARD;
    var SJ_SEATS = { 2: 0.86, 3: 0.9, 4: 1, 5: 0.8, 6: 0.86, 7: 0.8, 8: 0.84 };

    var SJ_TABLE = {
      color: '#fb923c',
      seat: n => (n === 2 ? { w: 320, h: 330, max: SJ_SEATS[2], min: 0.7 } : { w: 330, h: 200, max: SJ_SEATS[n] || 1, min: 0.7 }),
      // With four players nobody sits beside the middle, so the suits alone decide its size there.
      mid: n => ({ w: SJ_WIDE + (n === 4 ? 0 : 290), h: SJ_HIGH, min: 0.7, max: 1.25, head: 146, foot: 46, core: 540 }),
      centre: 'suits',
      places: {
        deck: { size: 112, lay: 'deck' },
        suits: { size: SJ_CARD, lay: 'sjSuits', bed: false },
        history: { w: 116 },
      },
    };

    var sjLast = null;       // the last view we drew, to see what the new one changed
    var sjLog = [];
    var sjOver = false;
    var sjResumed = false;   // the TV came back in the middle of a game: nothing is dealt again

    const sjTvName = SH.cardTableName;
    function sjCards(n) { return !n ? tr('no cards left') : tcCardWord(n); }

    /** What a suit looks like. up / down: the rank that can come next there, or null. Pure, for tests. */
    function sjLane(msg, suit) {
      const top = tcNum(msg.stacks[suit]);
      const laid = (msg.laid || {})[suit] || [];
      const free = r => (r >= 1 && r <= 13 && !laid.includes(r) ? r : null);
      return { top, high: Math.max(7, top, ...laid), low: Math.min(7, top, ...laid), seven: laid.includes(7), up: free(top + 1), down: free(top - 1) };
    }

    /** The cards of one suit: highest, seven, lowest. The one to build on is last and lies on top, the nearest under it. */
    function sjLaneCards(msg, suit) {
      const l = sjLane(msg, suit), lane = SJ_SUITS.indexOf(suit);
      const card = (rank, spot) => ({ key: rank + suit, card: { id: rank + suit, suit, rank }, lane, spot, low: rank !== l.top });
      const list = l.seven ? [card(7, 1)] : [];
      if (l.high > 7) list.push(card(l.high, 0));
      if (l.low < 7) list.push(card(l.low, 2));
      const top = (list.find(c => !c.low) || { spot: 1 }).spot;
      return list.sort((a, b) => Math.abs(b.spot - top) - Math.abs(a.spot - top));
    }

    /** What happened between two views: { kind: 'play' | 'draw' | 'pass' | tr('left'), id, card }. Pure, for tests. */
    function sjMove(prev, msg) {
      if (!prev) return null;
      const play = msg.lastPlay, was = prev.lastPlay;
      if (play && play.card && !(was && was.card && was.card.id === play.card.id)) return { kind: 'play', id: play.playerId, card: play.card };
      const left = Object.keys(msg.handCounts).find(id => prev.handCounts[id] > 0 && !msg.handCounts[id]);
      if (left) return { kind: tr('left'), id: left };
      if (tcNum(msg.deckCount) < tcNum(prev.deckCount)) return { kind: 'draw', id: (msg.lastResult || {}).playerId || prev.turn };
      if (msg.phase === 'play' && msg.round > prev.round) return { kind: 'pass', id: prev.turn };
      return null;
    }

    function sjSeat(msg, id, n, move) {
      const left = tcNum(msg.handCounts[id]), turn = msg.phase === 'play' && id === msg.turn;
      const seat = { id, turn, value: sjCards(left), marks: [], groups: [] };
      if (!left && id !== msg.winner) {
        return { ...seat, out: true, gone: true, value: tr('left the table'), note: { text: tr('Gone'), kind: 'calm' } };
      }
      if (!left) seat.value = tr('no cards left');
      if (move && move.id === id && move.kind === 'pass') seat.marks.push({ text: tr('Passed') });
      if (move && move.id === id && move.kind === 'draw') seat.marks.push({ text: '+1' });
      if (left === 1) seat.marks.push({ text: tr('Last card!'), kind: 'hot' });
      seat.pose = { mood: left > 10 ? 'worried' : 'calm', arm: turn ? 0.35 : 0 };
      seat.groups.push({ id: 'hand', where: 'table', lay: 'fan', size: n === 2 ? 108 : 84, cards: Math.min(14, left), max: n === 2 ? 2.6 : 3.5, step: 0.5 });
      return seat;
    }

    /** The four places on the cloth and the small cards that say what comes next. Made once. */
    function sjCloth(t) {
      if (t.sjLanes || !t.el) return;
      const bed = t.el.querySelector('.ct-place-suits .ct-bed');
      t.sjLanes = SJ_SUITS.map((suit, i) => {
        const lane = document.createElement('div');
        lane.className = 'sj-lane';
        lane.style.left = 'calc(var(--tc-w) * ' + (i * SJ_LANE.x).toFixed(2) + ')';
        lane.innerHTML = '<span class="sj-next"></span><span class="sj-next"></span><b class="sj-rank"></b><b class="sj-rank"></b>' +
          '<div class="sj-start is-' + suit + '"><b>7</b>' + tcSuitSvg(suit) + '<b>7</b></div>';
        bed.insertBefore(lane, bed.firstChild);
        return lane;
      });
    }
    function sjShowNext(t, msg) {
      (t.sjLanes || []).forEach((lane, i) => {
        const suit = SJ_SUITS[i], l = sjLane(msg, suit);
        const done = l.up == null && l.down == null;
        // Right above the highest card and right below the lowest one, wherever they are now.
        const above = SJ_LANE.top + (l.high > 7 ? 0 : SJ_LANE.y), below = SJ_LANE.top + 1.42 + (l.low < 7 ? 2 : 1) * SJ_LANE.y;
        [[l.up, above, '-104%'], [l.down, below, '4%']].forEach(([rank, y, own], k) => {
          const el = lane.children[k], html = rank != null ? renderCardChip({ suit, rank }) : done && !k ? '<b>' + tr('Closed') + '</b>' : '';
          if (el._html !== html) { el._html = html; el.innerHTML = html; }
          el.style.transform = 'translate(-50%, calc(var(--tc-w) * ' + y.toFixed(2) + ')) translateY(' + own + ')';
        });
        // Under the bright card only the foot of the others shows, so their number stands there.
        const cards = sjLaneCards(msg, suit), top = cards.length ? cards[cards.length - 1].spot : 1;
        lane.lastChild.hidden = l.seven;
        lane.lastChild.classList.toggle('is-next', l.top === 7);
        [1, 2].forEach(spot => {
          const el = lane.children[spot + 1], c = cards.find(x => x.spot === spot && top < spot);
          el.hidden = !c;
          if (!c) return;
          el.className = 'sj-rank tc-suit-' + suit;
          el.textContent = tcRankLabel(c.card.rank);
          el.style.top = 'calc(var(--tc-w) * ' + (SJ_LANE.top + 1.42 + (spot - 1) * SJ_LANE.y).toFixed(2) + ')';
        });
      });
    }

    function sjBoard(msg) { return [].concat(...SJ_SUITS.map(s => sjLaneCards(msg, s))); }

    function sjMoveLine(m, key) {
      if (m.kind === 'play') return { key, id: m.id, cards: [m.card] };
      if (m.kind === 'draw') return { key, id: m.id, cards: [null], note: '+1' };
      return { key, id: m.id, note: m.kind === 'pass' ? tr('pass') : m.kind === 'left' ? tr('left') : m.kind };
    }

    function sjRuleText(msg) {
      if (msg.phase !== 'play') return '';
      if (!SJ_SUITS.some(s => ((msg.laid || {})[s] || []).length)) return tr('Start with a 6 or an 8');
      return tcNum(msg.deckCount) ? tr('One up or one down from a bright card') : tr('No deck left: play a card or pass');
    }

    function sjFinish(t, msg, counts) {
      const winner = msg.winner, count = id => (id === msg.surrenderedBy ? 0 : tcNum(counts[id]));
      // Nobody but the winner can be out of cards, so the others with none have left.
      const rest = Object.keys(counts).filter(id => id !== winner).sort((a, b) => (count(a) || 99) - (count(b) || 99));
      const place = SH.cardTableRanks(rest, count);
      const stuck = !!((msg.lastResult || {}).stuck);
      t.finish({
        id: winner,
        title: winner ? tr('{name} wins!', { name: sjTvName(winner) }) : tr('Game over'),
        note: stuck ? tr('No card fits.') + ' ' + (rest.some(id => count(id) === count(winner)) ? tr('Fewest cards win; with the same number, the first seat.') : tr('Fewest cards win.')) : '',
        places: (winner && winner in counts ? [{ id: winner, label: sjCards(count(winner)) }] : [])
          .concat(rest.map(id => ({ id, label: !count(id) ? tr('left') : SH.cardTableNth(place[id]) + ' · ' + sjCards(count(id)) }))),
      });
    }

    function renderSjuan(msg) {
      if (SH.cardTableCards && !SH.cardTableCards.lay.sjSuits) {
        SH.cardTableCards.lay.sjSuits = items => ({ w: 1 + 3 * SJ_LANE.x, h: SJ_HIGH / SJ_CARD,
          at: items.map(it => ({ x: it.lane * SJ_LANE.x, y: SJ_LANE.top + it.spot * SJ_LANE.y, r: 0 })) });
      }
      const t = SH.cardTable(document.getElementById('gameContent'), SJ_TABLE);
      const first = t.game !== 'sjuan';
      if (first) { t.game = 'sjuan'; sjLast = null; sjLog = []; sjOver = false; }
      // The end is sent twice, the second time without the table (and only that way after a surrender).
      if (!msg.handCounts) {
        if (msg.phase === 'finished' && !sjOver) { sjOver = true; sjFinish(t, msg, (sjLast || {}).handCounts || {}); }
        return;
      }
      const prev = sjLast, move = sjMove(prev, msg);
      const ids = Object.keys(msg.handCounts), over = msg.phase === 'finished';
      if (move || over) t.hurry();
      // Where a played card comes from, read before the hand is drawn without it.
      const from = move && move.kind === 'play' ? t.rect('seat:' + move.id + ':hand') || t.rect('seat:' + move.id) : null;
      const deck = tcNum(msg.deckCount), deckNow = { cards: Math.min(6, Math.ceil(deck / 5)), count: deck || null };
      // A new table draws its cards a few at a time, in this order: the middle first.
      if (first) { t.place('suits', { cards: sjBoard(msg) }); t.place('deck', deckNow); }
      const made = t.seats(ids.map(id => sjSeat(msg, id, ids.length, move)));
      t.place('deck', deckNow);
      if (move) sjLog = [sjMoveLine(move, msg.round)].concat(sjLog).slice(0, 3);
      else if (first && msg.lastPlay && msg.lastPlay.card) sjLog = [sjMoveLine({ kind: 'play', id: msg.lastPlay.playerId, card: msg.lastPlay.card }, msg.round)];
      t.history(sjLog);
      sjCloth(t);

      const settle = () => { t.place('suits', { cards: sjBoard(msg) }); sjShowNext(t, msg); t.rule(sjRuleText(msg)); };
      const say = () => t.say(over ? '' : tr('{name}’s turn', { name: sjTvName(msg.turn) }));
      let ms = 0;
      const flying = from && sjLaneCards(msg, move.card.suit).find(c => c.card.rank === move.card.rank);
      if (flying) {
        // The card flies onto the old picture; what it covers goes when it lies there.
        const now = t.place('suits', { cards: sjBoard(prev).filter(c => c.key !== flying.key).concat(flying) });
        const el = now && now.all[now.all.length - 1];
        if (el && el.style) { el.style.zIndex = 40; el._z = null; }   // over the numbers too, until settle()
        ms = t.fly(el, from, { ms: tcFlightMs(2.4), flip: true, spin: (tcHash(flying.key) % 60) - 30 });
        t.due(ms, () => { if (!ms || sjLast === msg) settle(); audio.play('place'); });   // a newer view has drawn it already
      } else settle();
      if (move && move.kind === 'draw') {
        const hand = (made[move.id] || {}).hand;
        if (hand) t.fly(hand.all[hand.all.length - 1], 'deck');
        audio.play('draw');
      }
      say();

      if (move) {
        if (over && msg.winner) t.robotsReact('out', msg.winner, 'sjuan');
        else if (move.kind !== tr('left')) t.robotsReact(move.kind, move.id, 'sjuan');
      }
      if (move && move.kind === 'play' && !over && msg.handCounts[move.id] === 1) t.tell(tr('{name} has one card left!', { name: sjTvName(move.id) }));
      if (move && move.kind === 'left') t.tell(tr('{name} left the table', { name: sjTvName(move.id) }));

      if (first && !sjResumed && !msg.lastPlay && msg.round === 1) {
        t.start('deck');
      }
      sjLast = msg;
      if (over && !sjOver) {
        sjOver = true;
        const stuck = !!(msg.lastResult && msg.lastResult.stuck);
        if (stuck) { t.say(tr('No card fits')); t.rule(tr('The deck is empty, so the fewest cards win')); }
        t.later(stuck ? 1400 : ms + 350, () => sjFinish(t, msg, msg.handCounts));
      }
    }

    function sjLeave() {
      SH.cardTableLeave();
      sjLast = null;
    }

    let sjLastCounts = null;
    SH.registerGame('sjuan', {
      immersive: true,
      onEnter(msg) { sjResumed = !!(msg && msg.resume); },
      render: renderSjuan,
      onLeave: sjLeave,
      endMs: 6000,   // a stuck game first says why it is over
      alwaysScoreboard: true,
      scoreboard(msg, { names }) {
        // The last message of a game carries the result only: keep the cards we saw.
        if (msg.handCounts) sjLastCounts = msg.handCounts;
        const counts = msg.handCounts || sjLastCounts || {};
        return {
          entries: Object.keys(counts).sort((a, b) => (b === msg.winner) - (a === msg.winner) || counts[a] - counts[b]).map((id, i) => ({
            id, name: names[id] || id, valueText: sjCards(tcNum(counts[id])), rank: i + 1, isOut: counts[id] === 0,
          })),
        };
      },
    });
    if (SH.aliasGame) SH.aliasGame('card-sjuan', 'sjuan');
