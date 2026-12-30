// Blackjack on the phone: the shared card phone. A bet step, then Hit and Stand under the thumb.

    Object.assign(state, { bjBetAmount: 50, bjLastMsg: null, bjRevealAt: 0, bjRevealTimer: null, bjTick: null });

    const bjEl = id => document.getElementById(id);

    // One move at a time: the buttons are locked from the tap until the server has answered.
    const bjLock = tcMoveLock(() => bjRedraw());
    function bjSend(type, payload) {
      if (bjLock.pending()) return;
      send({ type: 'GAME_ACTION', action: { type, ...(payload || {}) } });
      bjLock.sent();
      if (state.bjLastMsg) bjButtons(bjShown(state.bjLastMsg));
    }
    function bjAct(type) { bjSend(type); }

    function bjIsOver(msg) { return msg.phase === 'settled' || msg.phase === 'finished'; }
    function bjGone(msg, id) { return (msg.left || []).includes(id); }
    function bjBetOf(seat) { return seat.hands.length ? seat.hands.reduce((s, h) => s + tcNum(h.bet), 0) : tcNum(seat.pendingBet); }
    function bjPaid(seat) { return seat.hands.reduce((s, h) => s + tcNum(h.payout), 0); }

    /**
     * While the TV turns the dealer's cards the phone must not give the result away: until then it
     * shows the table as it was, with the hands done.
     */
    function bjShown(msg) {
      if (!bjIsOver(msg) || Date.now() >= state.bjRevealAt) return msg;
      const before = seat => seat && ({ ...seat, chips: seat.chips - bjPaid(seat), hands: seat.hands.map(h => ({ ...h, outcome: null, payout: 0 })) });
      return { ...msg, phase: 'dealer', turn: null, isMyTurn: false, mySeat: before(msg.mySeat),
        seats: Object.fromEntries(Object.entries(msg.seats || {}).map(([id, s]) => [id, before(s)])),
        dealer: { cards: msg.dealer.cards.slice(0, 1), hiddenHole: true, total: bjUpValue(msg.dealer.cards[0]) } };
    }
    function bjUpValue(card) { return card.rank === 1 ? 11 : Math.min(10, tcNum(card.rank)); }
    /** How long the TV needs for the dealer (the same steps as in tv.js). */
    function bjDealerMs(msg, dealt) {
      const n = msg.dealer.cards.length;
      const pace = msg.phase === 'finished' ? Math.min(0.75, 1500 / (900 + 460 * (n - 2))) : 1;
      return (dealt ? 380 + 220 * (msg.players.length + 1) : 380) + (1060 + 460 * (n - 2)) * pace;
    }

    /** The value of a hand in words: an ace that can still be 1 or 11 gives two. */
    function bjValue(hand) {
      if (hand.status === 'blackjack') return 'Blackjack';
      if (hand.soft && hand.total < 21 && hand.status === 'active') return tr('{a} or {b}', { a: hand.total - 10, b: tcNum(hand.total) });
      return String(tcNum(hand.total));
    }
    /** How one hand went: { text, kind }. */
    function bjResult(hand) {
      if (hand.outcome === 'blackjack' || hand.outcome === 'win') return { text: tr('Won +{n}', { n: tcNum(hand.payout - hand.bet) }), kind: 'good' };
      if (hand.outcome === 'push') return { text: tr('Tie, bet back'), kind: '' };
      if (hand.outcome === 'bust' || hand.status === 'busted') return { text: tr(hand.total > 21 ? 'Bust −{n}' : 'Lost −{n}', { n: tcNum(hand.bet) }), kind: 'bad' };
      if (hand.outcome === 'lose') return { text: tr('Lost −{n}', { n: tcNum(hand.bet) }), kind: 'bad' };
      return { text: tr('Bet {n}##stake', { n: tcNum(hand.bet) }), kind: '' };
    }

    function bjStatus(msg) {
      const round = tr('Round {n} of {total}', { n: tcNum(msg.round), total: tcNum(msg.maxRounds) }), seat = msg.mySeat;
      if (msg.phase === 'finished') return tcPhoneEndStatus(bjEndRows(msg));
      // Only watching: the button says that, so the status tells how the round goes.
      if (!seat || bjGone(msg, state.playerId)) return { text: msg.phase === 'betting' ? tr('The others bet') : msg.phase === 'playing' ? tr('{name}’s turn', { name: tcName(msg.turn, msg) }) : msg.phase === 'dealer' ? tr('Dealer’s turn') : tr('The round is over'), meta: round };
      if (msg.phase === 'betting') return seat.betPlaced ? { text: tr('Your bet is in'), meta: round } : { text: tr('Place your bet'), meta: round, mode: 'act' };
      if (msg.phase === 'dealer') return { text: tr('Dealer’s turn'), meta: round };
      if (msg.phase === 'settled') {
        const net = bjPaid(seat) - bjBetOf(seat), natural = seat.hands.some(h => h.outcome === 'blackjack');
        return { text: net > 0 ? (natural ? 'Blackjack! ' : '') + tr('You won {n}', { n: net }) : net < 0 ? tr('You lost {n}', { n: -net }) : tr('Tie: you get your bet back'), meta: round, mode: net > 0 ? 'act' : '' };
      }
      if (msg.isMyTurn) return { text: tr('Your turn'), meta: seat.hands.length > 1 ? (msg.activeHandIndex ? tr('Second hand') : tr('First hand')) : round, mode: 'turn' };
      return { text: tr('{name}’s turn', { name: tcName(msg.turn, msg) }), meta: round };
    }

    function bjSeats(msg) {
      const others = (msg.players || []).filter(id => id !== state.playerId);
      const tight = others.length > 4;   // seven narrow seats: only the number
      const say = (long, short) => (tight ? short : long);
      tcPhoneSeats(bjEl('bjSeats'), others.map(id => {
        const s = msg.seats[id], gone = bjGone(msg, id), net = bjPaid(s) - bjBetOf(s);
        let tag = gone ? tr('Left##table') : '';
        if (!gone && msg.phase === 'betting') tag = s.betPlaced ? say(tr('Bet {n}##stake', { n: tcNum(s.pendingBet) }), tcNum(s.pendingBet)) : say(tr('Betting…'), '\u2026');
        else if (!gone && msg.phase === 'settled') tag = (msg.nextReady || {})[id] ? say(tr('✓ Ready'), '\u2713') : net > 0 ? say(tr('Won {n}', { n: net }), '+' + net) : net < 0 ? say(tr('Lost {n}', { n: -net }), '\u2212' + -net) : tr('Tie');
        else if (!gone) tag = s.hands.map(h => (h.status === 'busted' ? tr('Bust') : h.status === 'blackjack' ? say('Blackjack', '21!') : bjValue(h))).join(' \u00b7 ');
        return { name: tcName(id, msg), avatar: tcAvatar(id), value: tcNum(s.chips), turn: msg.phase === 'playing' && msg.turn === id, out: gone, tag };
      }));
    }

    function bjRuleText(msg) {
      if (msg.phase === 'betting') {
        const all = (msg.players || []).filter(id => !bjGone(msg, id)), wait = all.filter(id => !msg.seats[id].betPlaced);
        const others = wait.filter(id => id !== state.playerId);
        // Never "waiting for" somebody else while the table waits for my own bet.
        if (!wait.includes(state.playerId) && others.length && others.length < 3 && all.length > 1) return tr('Waiting for {name}', { name: others.map(id => tcName(id, msg)).join(' ' + tr('and') + ' ') });
        return all.length > 1 ? tr('{n} of {total} have bet', { n: all.length - wait.length, total: all.length }) : tr('Get closer to 21 than the dealer');
      }
      if (msg.phase === 'settled') {
        const left = msg.timeLeft == null ? null : Math.max(0, Math.ceil((state.bjEndsAt - Date.now()) / 1000));
        return tr('{n} of {total} ready', { n: tcNum(msg.nextReadyCount), total: tcNum(msg.nextReadyTotal) }) + (left == null ? '' : ' \u00b7 ' + tr('goes on in {n}', { n: left }));
      }
      // On a short phone the dealer's cards need the room more than the hint does. On my turn or not: the cards keep their size.
      if (msg.phase === 'playing' && window.innerHeight > 740) return tr('Get close to 21, but not over');
      return '';
    }

    function bjTable(msg) {
      const d = msg.dealer || { cards: [] }, cards = d.cards || [], betting = msg.phase === 'betting';
      bjEl('bjDealer').innerHTML = cards.length ? (d.isBlackjack ? tr('Dealer has {n}', { n: '<b>Blackjack</b>' }) : tr(d.isBusted ? 'Dealer is over 21 {n}' : d.hiddenHole ? 'Dealer shows {n}' : 'Dealer has {n}', { n: '<b>' + tcNum(d.total) + '</b>' })) : '';
      bjEl('bjBoard').hidden = betting || !cards.length;
      bjEl('bjSpot').hidden = !betting;
      if (betting) bjDrawSpot(msg);
      if (cards.length) tcPhoneBoard(bjEl('bjBoard'), d.hiddenHole ? cards.concat([null]) : cards);
      else bjEl('bjBoard').innerHTML = '';
      const rule = bjRuleText(msg);
      if (bjEl('bjRule').textContent !== rule) bjEl('bjRule').textContent = rule;
      bjEl('bjChips').textContent = msg.mySeat ? tcNum(msg.mySeat.chips) : '';
      bjEl('bjChips').parentElement.hidden = !msg.mySeat;
    }

    /** My bet as chips on the cloth: it grows as I choose. */
    function bjDrawSpot(msg) {
      const seat = msg.mySeat;
      const amount = !seat ? 0 : seat.betPlaced ? tcNum(seat.pendingBet) : state.bjBetAmount;
      const chips = [];
      let left = amount;
      // Coins of a fifth or less, so that every bet is a pile and not one chip.
      [[250, 4], [100, 3], [50, 2], [25, 1], [10, 0], [5, 5], [1, 5]].forEach(([v, look]) => { while ((v <= amount / 4 || v === 1) && left >= v && chips.length < 12) { chips.push(look); left -= v; } });
      bjEl('bjSpot').innerHTML = chips.map((look, i) => '<i class="cp-chip cp-chip-' + look + '" style="--x:' + (Math.floor(i / 6) - (chips.length > 6 ? 0.5 : 0)) + ';--y:' + (i % 6) + '"></i>').join('');
    }

    function bjButtons(msg) {
      const seat = msg.mySeat, playing = !!seat && !bjGone(msg, state.playerId), busy = bjLock.pending();
      const betting = playing && msg.phase === 'betting' && !seat.betPlaced;
      const alive = playing && msg.phase === 'playing' && seat.hands.some(h => h.status === 'active');
      const ready = !!(msg.nextReady || {})[state.playerId];
      // Every new card is a new question: a double tap on Hit must not take two unseen.
      const cards = alive ? seat.hands.reduce((n, h) => n + h.cards.length, 0) : 0;
      tcMoment(bjEl('blackjackSection'), [msg.phase, msg.round, betting, alive && msg.isMyTurn, msg.activeHandIndex, cards, ready].join(),
        betting || msg.phase === 'settled' || msg.phase === 'finished' || (alive && msg.isMyTurn));

      bjEl('bjBet').hidden = !betting;
      const slider = bjEl('bjBet').querySelector('.cp-slider');
      if (slider) slider.hidden = !betting;   // the kit makes room for a slider in use
      bjEl('bjExtra').hidden = bjEl('bjPlay').hidden = !alive;
      bjEl('bjCta').hidden = alive;
      if (alive) {
        const off = !msg.isMyTurn || busy;
        bjEl('bjHit').disabled = bjEl('bjStand').disabled = off;
        bjEl('bjDouble').disabled = off || !msg.myCanDouble;
        bjEl('bjSplit').disabled = off || !msg.myCanSplit;
        return;
      }
      if (betting) bjDrawBet(seat);
      const cta = msg.phase === 'finished' ? { label: tr('Back to lobby'), action: 'toLobby' }
        : !playing ? { label: tr(TC_WATCHING), disabled: true }
        : betting ? { label: tr('Bet {n}##do', { n: tcNum(state.bjBetAmount) }), action: 'placeBet', disabled: busy }
        : msg.phase === 'betting' ? { label: tr('Waiting for the others…'), disabled: true }
        : msg.phase === 'dealer' ? { label: tr('The dealer plays…'), disabled: true }
        : msg.phase === 'settled' ? (ready ? { label: tr('Ready ✓ Tap to change'), action: 'readyNextRound', quiet: true, disabled: busy } : { label: tr('Next round'), action: 'readyNextRound', disabled: busy })
        : { label: tr('Waiting for {name}…', { name: tcName(msg.turn, msg) }), disabled: true };
      tcSetCta('bjCta', cta);
    }
    function bjCtaAction() {
      const action = bjEl('bjCta').dataset.action;
      if (action === 'placeBet') bjPlaceBet();
      else if (action === 'readyNextRound') bjSend('readyNextRound');
      else if (action === 'toLobby') returnToLobby();
    }

    function bjDrawBet(seat) {
      const max = tcNum(seat.chips), min = Math.min(10, max);
      state.bjBetAmount = Math.max(min, Math.min(max, state.bjBetAmount));
      const chips = [10, 25, 50, 100, 250].filter(v => v < max).map(v => ({ label: String(v), to: v })).concat([{ label: tr('All##chips'), to: max }]);
      tcPhoneBet(bjEl('bjBet'), { value: state.bjBetAmount, min, max, step: 10, label: tr('Your bet, of {n}', { n: max }), chips, slider: true, onChange: v => {
        // The slider stops at fives: nobody wants to bet 137.
        state.bjBetAmount = v === max || v === min ? v : Math.round(v / 5) * 5;
        if (!state.bjLastMsg) return;
        bjButtons(state.bjLastMsg);
        bjDrawSpot(state.bjLastMsg);
      } });
    }
    function bjPlaceBet() {
      const amount = state.bjBetAmount;
      bjSend('placeBet', { amount });
    }

    function bjHands(msg) {
      const seat = msg.mySeat, el = bjEl('bjHands');
      const hands = (seat && !bjGone(msg, state.playerId) && seat.hands) || [];
      if (!hands.length) {
        el.classList.remove('cp-hands');
        el.innerHTML = '<div class="tc-rack-empty">' + tr(!seat || bjGone(msg, state.playerId) ? TC_WATCHING : 'You get your cards when everybody has bet') + '</div>';
        el.dataset.key = '';
        el._ids = [];
        return;
      }
      tcPhoneHands(el, hands.map((h, i) => {
        const r = bjResult(h);
        return { cards: h.cards, value: bjValue(h), note: r.text, kind: r.kind, live: hands.length > 1 && msg.isMyTurn && i === msg.activeHandIndex };
      }));
    }

    function bjEndRows(msg) {
      const chips = id => tcNum(((msg.seats || {})[id] || {}).chips), pts = msg.sessionPoints || {};
      const gone = id => bjGone(msg, id) || id === msg.surrenderedBy;
      const order = (msg.players || []).slice().sort((a, b) => (b === msg.winner) - (a === msg.winner) || gone(a) - gone(b) || chips(b) - chips(a));
      // The same number of chips is the same place; the winner stands alone.
      return order.map((id, i) => ({ me: id === state.playerId, place: i ? 1 + order.findIndex((o, at) => at > 0 && chips(o) === chips(id)) : 1, left: gone(id), name: tcAvatar(id) + (id === state.playerId ? tr('You') : tcName(id, msg)),
        note: tcNum(pts[id]) ? chips(id) + ' \u00b7 +' + tcNum(pts[id]) : tr('{n} chips', { n: chips(id) }) }));
    }
    function bjEnding(msg) {
      const rows = bjEndRows(msg);
      tcPhoneEnd(bjEl('bjEnd'), {
        title: rows.length === 1 ? tr('You end with {n} chips', { n: tcNum(((msg.seats || {})[state.playerId] || {}).chips) }) : msg.winner === state.playerId ? tr('You win!') : tr('{name} wins!', { name: tcName(msg.winner, msg) }),
        avatar: tcAvatar(msg.winner) || '\u{1F642}',
        rows,
      });
    }

    function bjDraw(real) {
      const msg = bjShown(real), section = bjEl('blackjackSection'), over = msg.phase === 'finished';
      tcFitScreen('blackjackSection');
      section.classList.toggle('cp-over', over);
      tcWatching(section, msg.players || []);
      section.classList.toggle('bj-betting', msg.phase === 'betting' && !!msg.mySeat && !msg.mySeat.betPlaced);
      bjEl('bjEnd').hidden = !over;
      tcPhoneStatus(section, bjEl('bjStatus'), bjStatus(msg));
      tcBuzz('bjWasTurn', !!msg.isMyTurn);
      bjSeats(msg);
      bjTable(msg);
      if (over) { bjEl('bjBoard').hidden = true; bjEl('bjDealer').innerHTML = ''; bjEnding(msg); }
      tcPhoneTool('bjColoursBtn', 'colours', tr('Suits'), tr('Four-colour suits'));
      tcSyncColoursBtn('bjColoursBtn');
      bjButtons(msg);
      if (over) return;
      bjHands(msg);
      tcPhoneFit(section);
    }

    function renderBlackjackState(msg) {
      const prev = state.bjLastMsg;
      bjLock.answered();
      clearTimeout(state.bjRevealTimer);
      clearInterval(state.bjTick);
      if (msg.timeLeft != null) state.bjEndsAt = Date.now() + msg.timeLeft * 1000;
      const settles = !!prev && bjIsOver(msg) && !bjIsOver(prev) && !msg.surrenderedBy && ((msg.dealer || {}).cards || []).length > 1;
      if (settles) state.bjRevealAt = Date.now() + bjDealerMs(msg, prev.phase === 'betting');
      else if (!bjIsOver(msg) || !prev) state.bjRevealAt = 0;
      state.bjLastMsg = msg;
      bjDraw(msg);
      const wait = state.bjRevealAt - Date.now();
      if (bjIsOver(msg) && wait > 0) state.bjRevealTimer = setTimeout(() => { bjRedraw(); bjCall(msg); }, wait);
      else if (prev && msg.phase === 'playing') bjCall(msg, prev);
      if (msg.phase === 'settled' && msg.timeLeft != null) state.bjTick = setInterval(() => { bjEl('bjRule').textContent = bjRuleText(bjShown(msg)); }, 500);
    }

    /** My own big moments, once each. */
    function bjCall(msg, prev) {
      const hands = (msg.mySeat || {}).hands || [];
      if (msg.phase === 'finished') { if (navigator.vibrate) navigator.vibrate([40, 50, 80]); return; }
      const was = (((prev || {}).mySeat || {}).hands || []).map(h => h.status);
      const fresh = s => hands.some((h, i) => h.status === s && was[i] !== s);
      if (msg.phase === 'settled') {
        if (hands.some(h => h.outcome === 'blackjack')) tcPhoneCall(bjEl('bjTable'), 'Blackjack!', 'good');
      } else if (fresh('blackjack')) tcPhoneCall(bjEl('bjTable'), 'Blackjack!', 'good');
      else if (fresh('busted')) tcPhoneCall(bjEl('bjTable'), tr('Bust: over 21'), 'bad');
    }

    function bjRedraw() { if (state.bjLastMsg) bjDraw(state.bjLastMsg); }

    SH.registerGame('blackjack', {
      section: 'blackjackSection',
      ownEnding: true,
      render: renderBlackjackState,
      redraw: bjRedraw,
      reset() {
        bjLock.answered();
        clearTimeout(state.bjRevealTimer);
        clearInterval(state.bjTick);
        Object.assign(state, { bjBetAmount: 50, bjLastMsg: null, bjRevealAt: 0, bjWasTurn: false });
      },
    });
    if (SH.aliasGame) SH.aliasGame('card-blackjack', 'blackjack');
