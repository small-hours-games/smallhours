// Blackjack on the TV: the shared card table (SH.cardTable, public/js/card-table.js) with the
// dealer at the top, everybody round the lower half and their bets as chips in front of them.

    var BJ_TABLE = {
      color: '#34d399',
      dealer: true,
      // Few people get bigger seats; from six on there are two at each side.
      seat: n => ({ w: 316, h: 204, max: n < 3 ? 1.35 : 1.2, min: 0.7 }),
      mid: n => ({ w: 700, h: 292, head: 150, foot: 92, core: 470, at: n < 6 ? 0.36 : 0.4, min: 0.8, max: 1.4 }),
      centre: 'dealer',
      places: {
        deck: { size: 92, lay: 'deck', bed: false },
        dealer: { size: 176, lay: 'row', max: 2.3 },
      },
    };
    const BJ_GAP = 110;        // ms between two dealt cards
    const BJ_DRAW_MS = 460;    // ms for each card the dealer takes

    var bjLast = null;         // the last view we drew
    var bjOver = false;        // the ending is on its way or shown
    var bjRush = false;        // a new message came: finish the last one without moving anything
    var bjDealer = [];         // the dealer's card elements

    const bjTvName = SH.cardTableName, bjTvMoney = SH.cardTableMoney;
    function bjTvOver(msg) { return msg.phase === 'settled' || msg.phase === 'finished'; }
    function bjTvLeft(msg, id) { return (msg.left || []).includes(id); }
    function bjTvBet(seat) { return seat.hands.length ? seat.hands.reduce((s, h) => s + tcNum(h.bet), 0) : tcNum(seat.pendingBet); }
    function bjTvPaid(seat) { return seat.hands.reduce((s, h) => s + tcNum(h.payout), 0); }

    /** What cards are worth, with an ace as 11 when it fits. The TV counts along while the dealer draws. */
    function bjTvSum(cards) {
      let sum = 0, aces = 0;
      cards.forEach(c => { if (c.rank === 1) aces++; sum += c.rank === 1 ? 11 : Math.min(10, tcNum(c.rank)); });
      while (sum > 21 && aces) { sum -= 10; aces--; }
      return sum;
    }

    /** The words on a hand: its value, and how it went once the dealer is done. */
    function bjTvTag(hand, done) {
      const natural = hand.status === 'blackjack';
      const total = natural ? 'Blackjack' : hand.soft && hand.total < 21 && hand.status === 'active' ? tr('{a} or {b}', { a: hand.total - 10, b: tcNum(hand.total) }) : String(tcNum(hand.total));
      if (hand.status === 'busted') return { text: tr('{n} Bust', { n: total }), kind: 'bad' };
      if (!done) return { text: total, kind: natural ? 'good' : '' };
      if (hand.outcome === 'blackjack') return { text: 'Blackjack', kind: 'good' };
      if (hand.outcome === 'win') return { text: tr('{n} Wins', { n: total }), kind: 'good' };
      if (hand.outcome === 'push') return { text: natural ? tr('Tie') : tr('{n} Tie', { n: total }), kind: 'tie' };
      return { text: tr('{n} Loses', { n: total }), kind: 'bad' };
    }

    /** stage: 'betting', 'playing', 'dealer' (hands are done, the dealer plays) or 'done' (results). dealt: these cards are about to fly in. */
    function bjTvSeat(msg, id, stage, turn, dealt) {
      const seat = msg.seats[id];
      const out = { id, turn: id === turn, value: bjTvMoney(seat.chips), marks: [], groups: [] };
      if (bjTvLeft(msg, id)) {
        out.gone = out.out = true;
        out.value = tr('left the table');
        out.note = { text: tr('Gone'), kind: 'calm' };
        return out;
      }
      if (stage === 'betting' && !seat.betPlaced) { out.note = { text: tr('Choosing a bet'), kind: 'calm' }; return out; }
      if (stage === 'betting') out.marks.push({ text: tr('Bet ✓'), kind: 'good' });
      // The money of this round is paid out in front of everybody, not before the dealer has played.
      if (stage === 'dealer') out.value = bjTvMoney(tcNum(seat.chips) - bjTvPaid(seat));
      const two = seat.hands.length > 1;
      // Room for two cards while people bet, so the chips already lie where they stay.
      if (!seat.hands.length) out.groups.push({ id: 'h0', where: 'table', lay: 'row', size: 84, step: 0.62, slots: 2, cards: [] });
      seat.hands.forEach((h, i) => {
        const lost = h.status === 'busted' || (stage === 'done' && h.outcome === 'lose');
        const live = two && stage === 'playing' && id === msg.turn && i === msg.activeHandIndex;
        out.groups.push({ id: 'h' + i, where: 'table', lay: 'row', size: two ? 72 : 84, step: 0.62, max: two ? 1.72 : 2.7, lazy: dealt,
          cards: h.cards.map(c => ({ key: String(c.id), card: c, low: lost, lit: live })) });
      });
      const amount = stage === 'done' ? bjTvPaid(seat) : bjTvBet(seat);
      out.groups.push({ id: 'bet', where: 'table', lay: 'chips', size: two ? 24 : (seat.hands[0] || { cards: [] }).cards.length > 3 ? 30 : 38, amount });
      if (msg.phase === 'settled' && stage === 'done' && (msg.nextReady || {})[id]) out.marks.push({ text: tr('Ready ✓'), kind: 'good' });
      return out;
    }

    /** A word that belongs to a group of cards or chips lives in its box, and is kept between updates. */
    function bjTvLabel(box, cls, text, kind) {
      if (!box) return null;
      let el = box._bjLabel;
      if (!el) { el = box._bjLabel = document.createElement('b'); box.appendChild(el); }
      const name = cls + (kind ? ' is-' + kind : '');
      if (el.className !== name) el.className = name;
      if (el.textContent !== text) el.textContent = text;
      el.hidden = !text;
      return el;
    }

    function bjTvSeats(t, msg, stage, turn, dealt) {
      const made = t.seats(msg.players.map(id => bjTvSeat(msg, id, stage, turn, dealt)));
      msg.players.forEach(id => {
        const s = t.seat(id), seat = msg.seats[id];
        if (!s || bjTvLeft(msg, id)) return;
        seat.hands.forEach((h, i) => {
          const tag = bjTvTag(h, stage === 'done');
          bjTvLabel(s.groups['h' + i], 'bj-tag', tag.text, tag.kind);
        });
        if (!seat.hands.length && s.groups.h0 && s.groups.h0._bjLabel) bjTvLabel(s.groups.h0, 'bj-tag', '');
        const net = bjTvPaid(seat) - bjTvBet(seat), size = bjTvMoney(Math.abs(stage === 'done' ? net : bjTvBet(seat)));
        const cls = 'bj-bet' + (size.length > 5 ? ' is-long' : '');   // long numbers grow away from the cards
        if (stage === 'done') bjTvLabel(s.groups.bet, cls, net > 0 ? '+' + size : net < 0 ? '\u2212' + size : tr('Back##bet'), net > 0 ? 'good' : net < 0 ? 'bad' : '');
        else bjTvLabel(s.groups.bet, cls, size);
      });
      return made;
    }

    function bjTvDealer(t, cards, move, counted, dealt) {
      const was = bjDealer.map(el => [el, move && el.isConnected ? el.getBoundingClientRect() : null]);
      const open = (counted || cards).filter(Boolean), sum = bjTvSum(open);   // counted: without the card in the air
      const natural = open.length === 2 && sum === 21;
      const made = t.place('dealer', {
        cards, slots: cards.length < 3 ? 2 : 0, lazy: dealt,
        count: open.length ? sum : null,
        label: natural ? tr('Dealer: Blackjack') : tr('Dealer'),
      });
      bjDealer = made ? made.all : [];
      // A third card makes the others move closer together: they slide, they do not jump.
      if (move) was.forEach(([el, r]) => { if (r && bjDealer.includes(el)) t.fly(el, r, { ms: 240, arc: 1 }); });
      return made || { all: [], fresh: [] };
    }

    function bjTvWords(t, msg, stage) {
      const n = msg.players.filter(id => !bjTvLeft(msg, id));
      if (stage === 'betting') {
        const wait = n.filter(id => !msg.seats[id].betPlaced);
        t.say(tr('Place your bets'));
        t.rule(wait.length < n.length && wait.length < 3 && wait.length ? tr('Waiting for {name}', { name: wait.map(bjTvName).join(' ' + tr('and') + ' ') }) : tr('{n} of {total} have bet', { n: n.length - wait.length, total: n.length }));
      } else if (stage === 'playing') {
        const seat = msg.seats[msg.turn], hand = seat && seat.hands[msg.activeHandIndex];
        t.say(tr('{name}’s turn', { name: bjTvName(msg.turn) }));
        t.rule(!hand ? '' : tr(seat.hands.length < 2 ? 'Has {n}. One more card, or stop?' : msg.activeHandIndex ? 'Has {n}, second hand. One more card, or stop?' : 'Has {n}, first hand. One more card, or stop?', { n: bjTvTag(hand).text }));
      } else if (stage === 'dealer') {
        t.say(tr('Dealer’s turn'));
        t.rule('');
      } else {
        const d = msg.dealer || {};
        t.say(d.isBusted ? tr('Dealer is over 21!') : tr('Dealer has {n}', { n: d.isBlackjack ? 'Blackjack' : tcNum(d.total) }));
        t.rule(msg.phase === 'settled' ? tr('{n} of {total} ready for the next round', { n: tcNum(msg.nextReadyCount), total: tcNum(msg.nextReadyTotal) }) : '');
      }
    }

    function bjTvFinish(t, msg) {
      const chips = id => tcNum(((msg.seats || {})[id] || {}).chips ?? (msg.scores || {})[id]);
      const order = (msg.players || []).filter(id => id !== msg.winner && !bjTvLeft(msg, id) && id !== msg.surrenderedBy).sort((a, b) => chips(b) - chips(a));
      const gone = (msg.players || []).filter(id => id !== msg.winner && !order.includes(id));
      const alone = (msg.players || []).length === 1;
      const place = SH.cardTableRanks(order, chips), same = order.some(id => chips(id) === chips(msg.winner));
      t.timer(null);
      t.finish({
        id: msg.winner,
        title: !msg.winner ? tr('Game over') : tr(alone ? '{name} ends with {n}' : '{name} wins!', { name: bjTvName(msg.winner), n: bjTvMoney(chips(msg.winner)) }),
        note: msg.winner && same ? tr('With the same chips the first seat wins') : '',
        places: (alone || !msg.winner ? [] : [{ id: msg.winner, label: tr('{n} chips', { n: bjTvMoney(chips(msg.winner)) }) }])
          .concat(order.map(id => ({ id, label: SH.cardTableNth(place[id]) + ' \u00b7 ' + bjTvMoney(chips(id)) })), gone.map(id => ({ id, label: tr('left') }))),
      });
    }

    /** Where every card at a seat lies now, before the seats are drawn again. */
    function bjTvRects(t, id) {
      const s = t.seat(id), out = {};
      Object.values((s && s.groups) || {}).forEach(g => Object.entries(g._ct || {}).forEach(([k, el]) => { out[k] = el.getBoundingClientRect(); }));
      if (s && s.groups.bet && s.groups.bet.getBoundingClientRect) out.bet = s.groups.bet.getBoundingClientRect();
      return out;
    }

    /** Cards that came with this message fly in. Returns the ms until the last one lies. */
    function bjTvCards(t, msg, prev, made, was, dealt, dealerMade) {
      let land = 0, k = 0;
      const gap = msg.phase === 'finished' ? Math.min(BJ_GAP, 700 / (2 * msg.players.length + 2)) : BJ_GAP;   // the last round can end here
      const come = (el, from, delay, back) => {
        land = Math.max(land, t.fly(el, from, { ms: 380, delay, spin: 40, arc: 1.05, flip: !back }));
        t.later(delay, () => audio.play('deal'));
      };
      if (dealt) {
        // As at a real table: one card to each, one to the dealer, and once more.
        for (let r = 0; r < 2; r++) {
          msg.players.forEach(id => { const el = made[id].h0 && made[id].h0.all[r]; if (el) come(el, 'deck', 1 + gap * k++); });
          if (dealerMade.all[r]) come(dealerMade.all[r], 'deck', 1 + gap * k++, r === 1);
        }
      } else {
        msg.players.forEach(id => msg.seats[id].hands.forEach((h, i) => {
          const g = made[id]['h' + i];
          if (!g || !g.fresh.length && h.cards.length === (((prev.seats[id] || {}).hands || [])[i] || { cards: [] }).cards.length) return;
          g.all.forEach((el, c) => {
            const old = was[id][h.cards[c].id];
            if (old) t.fly(el, old, { ms: 240, arc: 1 }); else come(el, 'deck', 1 + 160 * k++);
          });
          const bet = t.seat(id).groups.bet;   // the chips make room for the card at the same pace
          if (i === 0 && was[id].bet && bet) t.fly(bet, was[id].bet, { ms: 240, arc: 1, fromW: bet.offsetWidth });
        }));
      }
      if (!land) return 0;
      const tags = [];
      msg.players.forEach(id => Object.entries((t.seat(id) || { groups: {} }).groups).forEach(([gid, box]) => {
        if (/^h/.test(gid) && box._bjLabel && made[id][gid] && made[id][gid].fresh.length) tags.push(box._bjLabel);
      }));
      t.appear(tags, land);
      if (dealt) t.appear([].concat(document.querySelector('.ct-place-dealer .ct-count') || []), land);
      return land;
    }

    /** Bets go out, and double when a player doubles or splits. */
    function bjTvBets(t, msg, prev) {
      if (bjTvOver(prev) && msg.phase !== 'betting') return;
      const flights = [];
      msg.players.forEach(id => {
        const more = bjTvBet(msg.seats[id]) - (prev.phase === 'settled' ? 0 : bjTvBet(prev.seats[id]));
        if (more <= 0 || bjTvLeft(msg, id)) return;
        audio.play('chip');
        const s = t.seat(id);
        flights.push({ from: s.av, to: 'seat:' + id + ':bet', amount: more, box: prev.seats[id].betPlaced ? null : s.groups.bet });
      });
      const ms = t.chips(flights), boxes = flights.map(f => f.box).filter(Boolean);
      if (ms && boxes.length) t.appear(boxes, ms - 100);
    }

    /** Lost chips go to the dealer, won ones come from there. */
    function bjTvPay(t, msg) {
      const flights = [];
      msg.players.forEach(id => {
        if (bjTvLeft(msg, id)) return;
        const net = bjTvPaid(msg.seats[id]) - bjTvBet(msg.seats[id]), at = 'seat:' + id + ':bet';
        if (net > 0) flights.push({ from: 'dealer', to: at, amount: net });
        if (net < 0) flights.push({ from: at, to: 'dealer', amount: -net });
      });
      t.chips(flights);
      if (flights.length) audio.play('chips');
    }

    function renderBlackjackTv(msg) {
      const t = SH.cardTable(document.getElementById('gameContent'), BJ_TABLE);
      if (t.game !== 'blackjack') { t.game = 'blackjack'; t.el.classList.add('bj'); bjLast = null; bjOver = false; bjDealer = []; }
      // The end is sent twice, the second time without the table. After a surrender that is all we get.
      if (!msg.players) {
        if (msg.phase === 'finished' && !bjOver) { bjOver = true; bjTvFinish(t, Object.assign({}, bjLast, msg)); }
        return;
      }
      if (bjOver) return;
      const prev = bjLast;
      bjLast = msg;
      bjRush = true;
      t.hurry();
      bjRush = false;

      const over = bjTvOver(msg), dealer = (msg.dealer && msg.dealer.cards) || [];
      const dealt = !!prev && prev.phase === 'betting' && msg.phase !== 'betting' && dealer.length > 0;
      const settling = !!prev && over && !bjTvOver(prev) && dealer.length > 1;
      const stage = msg.phase === 'betting' ? 'betting' : settling ? 'dealer' : over ? 'done' : 'playing';
      // The welcome card gives way to the first bet.
      if (typeof closeStory === 'function' && msg.players.some(id => msg.seats[id].betPlaced)) closeStory();

      const next = !!prev && prev.phase === 'settled' && msg.phase === 'betting';
      if (next) {
        t.chips(msg.players.filter(id => bjTvPaid(prev.seats[id]) && t.seat(id) && t.seat(id).groups.bet).map(id => ({ from: 'seat:' + id + ':bet', to: t.seat(id).av, amount: bjTvPaid(prev.seats[id]) })));
        t.collect(['seats', 'dealer'], 'deck');
        audio.play(tcNum(msg.shoeCount) > tcNum(prev.shoeCount) ? 'shuffle' : 'deck_redraw');
      }

      const was = {};
      if (prev && !dealt) msg.players.forEach(id => { was[id] = bjTvRects(t, id); });
      const moving = dealt || settling || (!!prev && msg.phase === 'playing');
      t.place('deck', { cards: 6, label: tr('Round {n} of {total}', { n: tcNum(msg.round), total: tcNum(msg.maxRounds) }) });
      // The dealer first: a new table draws its cards one at a time, in this order.
      const hidden = settling || (msg.dealer && msg.dealer.hiddenHole);
      const dealerMade = bjTvDealer(t, hidden ? [dealer[0], null] : dealer, false, null, dealt);
      const made = bjTvSeats(t, msg, stage, moving && prev.phase === 'playing' ? prev.turn : moving ? null : msg.turn, dealt);
      if (prev) bjTvBets(t, msg, prev);
      let at = prev && (msg.phase === 'playing' || dealt || settling) ? bjTvCards(t, msg, prev, made, was, dealt, dealerMade) : 0;

      // Something big at a seat: when its last card lies there.
      let calls = 0;
      if (moving) msg.players.forEach(id => msg.seats[id].hands.forEach((h, i) => {
        const old = !dealt && ((prev.seats[id] || {}).hands || [])[i];
        const kind = h.status === (old || {}).status || bjTvLeft(msg, id) ? '' : h.status === 'blackjack' ? 'blackjack' : h.status === 'busted' ? 'bust' : '';
        if (kind) t.due(at + 700 * calls++, () => { if (!bjRush) t.moment(kind, '', 'seat:' + id + ':h' + i); });
      }));

      const words = () => {
        bjTvWords(t, msg, stage);
        if (stage === 'playing') {
          t.turn(msg.turn);
        } else t.turn(null);
      };
      if (dealt && at) { t.say(tr('Good luck!')); t.rule(''); }
      if (at) t.due(at, words); else words();

      if (!settling) {
        t.timer(msg.timeLeft != null && !(msg.phase === 'finished') ? msg.timeLeft : null, msg.timeTotal);
        if (msg.phase === 'finished') { bjOver = true; t.due(prev ? 600 : 0, () => bjTvFinish(t, msg)); }
        return;
      }
      // The dealer: turn the hidden card, take cards one at a time, then pay. At the very end the
      // page gives the whole thing four seconds, so there it goes faster.
      const pace = msg.phase === 'finished' ? Math.min(0.75, 1500 / (900 + BJ_DRAW_MS * (dealer.length - 2))) : 1;
      t.timer(null);
      at += (at ? 260 : 120) * pace;
      t.due(at, () => {
        const m = bjTvDealer(t, dealer.slice(0, 2), false, bjRush ? null : dealer.slice(0, 1));
        if (!bjRush) { t.flip(m.all.slice(1), { ms: 460 * pace }); audio.play('flip'); }
      });
      t.due(at + 380 * pace, () => bjTvDealer(t, dealer.slice(0, 2)));
      at += 640 * pace;
      for (let i = 3; i <= dealer.length; i++) {
        t.due(at, () => {
          const m = bjTvDealer(t, dealer.slice(0, i), !bjRush, bjRush ? null : dealer.slice(0, i - 1));
          if (!bjRush) { t.fly(m.all[i - 1], 'deck', { ms: 380 * pace, flip: true, spin: 30 }); audio.play('deal'); }
        });
        t.due(at + 370 * pace, () => bjTvDealer(t, dealer.slice(0, i)));
        at += BJ_DRAW_MS * pace;
      }
      at += 160 * pace;
      t.due(at, () => {
        bjTvSeats(t, msg, 'done', null);
        bjTvWords(t, msg, 'done');
        if (!bjRush) bjTvPay(t, msg);
        if (msg.timeLeft != null && msg.phase === 'settled') t.timer(Math.max(0, msg.timeLeft - at / 1000), msg.timeTotal);
      });
      if (msg.phase === 'finished') { bjOver = true; t.due(Math.max(at + 450, Math.min(at + 850, 2200)), () => bjTvFinish(t, msg)); }
    }

    function bjTvLeave() {
      SH.cardTableLeave();
      bjLast = null;
      bjDealer = [];
    }

    SH.registerGame('blackjack', {
      immersive: true,
      render: renderBlackjackTv,
      onLeave: bjTvLeave,
      endMs: 6500,   // the last hand is played out before the winner is shown (host.html gives 4 s without this)
      alwaysScoreboard: true,
      scoreboard(msg, { names }) {
        const seats = msg.seats || {};
        return {
          roundLabel: tr('Round {n}', { n: (msg.round || 1) + '/' + (msg.maxRounds || 5) }),
          entries: Object.keys(seats).sort((a, b) => seats[b].chips - seats[a].chips).map((id, i) => ({
            id,
            name: names[id] || id,
            valueText: bjTvMoney(seats[id].chips),
            rank: i + 1,
          })),
        };
      },
    });
    if (SH.aliasGame) SH.aliasGame('card-blackjack', 'blackjack');
