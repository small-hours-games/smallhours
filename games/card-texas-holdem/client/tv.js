// Texas Hold'em on the TV: the shared card table (SH.cardTable, public/js/card-table.js) with the
// five shared cards and the pot in the middle, and at every seat two cards, the chips left and the
// bet in front of them. Hidden cards never come here: only what is shown at the end of a hand.

    // On a square screen two or three seats would push the cards out of the middle.
    const thWide = () => innerWidth / innerHeight > 1.5;
    const TH_TABLE = {
      color: '#2dd4bf',
      // Two players get much bigger cards, with the bet under them. Three have the board beside their words.
      seat: n => (n === 2 ? { w: 292, h: 336, max: 1.02, min: 0.7 } : { w: n === 3 ? 330 : 292, h: 186, max: n < 4 && !thWide() ? 1.02 : 1.3, min: 0.7 }),
      mid: n => ({ w: 774, h: 220, min: n === 3 ? 1.02 : 1.12, max: n < 4 && !thWide() ? 1.12 : 1.3, head: 104, foot: 122, core: 470 }),
      places: {
        board: { size: 146, lay: 'row', slots: 5, cls: 'th-board' },
        pot: { size: 40, lay: 'chips', at: 'foot', cls: 'th-pot' },
      },
    };

    // What the TV shows of a move, one thing after the other (ms).
    const TH_BET_MS = 620;      // chips slide in front of the player
    const TH_GATHER_MS = 640;   // all bets go to the pot
    const TH_SHOW_MS = 900;     // hidden cards are turned over
    const TH_CARD_MS = 1000;    // each new shared card when nobody can bet any more

    var thLast = null;       // the last state that was drawn
    var thSeen = '';         // what tells one move from the next: the state has no move number
    var thWords = {};        // player -> what he did in this round of betting
    var thMoving = false;    // a move is still being shown
    var thOver = false;
    var thResumed = false;   // the TV came back in the middle of a game: nothing is dealt again

    const thBetting = msg => msg.phase !== 'showdown' && msg.phase !== 'finished';

    const thName = SH.cardTableName, thMoney = SH.cardTableMoney;

    /** What each player really won: chips that nobody could match only go back. */
    function thWon(msg) {
      const show = msg.showdown || {};
      const won = {};
      (show.winners || []).forEach(w => {
        const back = (show.pots || []).filter(p => p.back && p.winners.includes(w.playerId)).reduce((sum, p) => sum + tcNum(p.amount), 0);
        if (tcNum(w.amount) > back) won[w.playerId] = tcNum(w.amount) - back;
      });
      return won;
    }

    function thWinLine(msg) {
      const won = thWon(msg);
      const ids = Object.keys(won).sort((a, b) => won[b] - won[a]);
      if (!ids.length) return tr('The chips go back');
      const main = ((msg.showdown.pots || [])[0] || {}).winners || ids;
      if (ids.length > main.length && ids.length > 1) {   // each took a part of the pot; their seats say how much
        return ids.length > 3 ? tr('{n} players win', { n: ids.length }) : tr('{a} and {b} win', { a: ids.slice(0, -1).map(thName).join(', '), b: thName(ids[ids.length - 1]) });
      }
      if (main.length === 1) return tr('{name} wins {n}', { name: thName(main[0]), n: thMoney(won[main[0]]) });
      return main.length === 2 ? tr('{a} and {b} share the pot', { a: thName(main[0]), b: thName(main[1]) }) : tr('{n} players share the pot', { n: main.length });
    }

    function thWhy(msg) {
      const show = msg.showdown || {};
      if (show.reason === 'fold') return tr('Everybody else folded');
      const best = ((show.pots || [])[0] || {}).winners || [];
      const words = show.handWords || {};
      const same = Object.keys(words).some(id => !best.includes(id) && words[id] === words[best[0]]);
      return (words[best[0]] || '') + (same ? tr(', with the higher cards') : '');
    }

    /** The pot in words: its parts while somebody is all in, and at the end who won which part. */
    function thPotText(msg, ended, given) {
      const pots = [];
      if (ended && msg.showdown && msg.showdown.pots) {
        msg.showdown.pots.filter(p => !p.back).forEach(p => {
          const last = pots[pots.length - 1];
          if (last && last.who.join() === p.winners.join()) last.amount += tcNum(p.amount);
          else pots.push({ amount: tcNum(p.amount), who: p.winners });
        });
      } else if (!ended) (msg.pots || []).forEach(amount => pots.push({ amount: tcNum(amount), who: null }));   // won by folds: one pot
      if (pots.length < 2) return tr(given ? 'Pot was {n}' : 'Pot {n}', { n: thMoney(ended && pots.length ? pots[0].amount : msg.pot) });
      const names = p => (p.who.length > 2 ? tr('{n} players', { n: p.who.length }) : p.who.map(thName).join(' ' + tr('and') + ' '));
      if (ended && pots.length > 2) return tr(given ? 'Pot was {n} in {parts} parts' : 'Pot {n} in {parts} parts', { n: thMoney(pots.reduce((sum, p) => sum + p.amount, 0)), parts: pots.length });   // each seat says how much
      if (ended) return pots.map((p, i) => tr(i ? 'Side pot {n} to {name}' : 'Main pot {n} to {name}', { n: thMoney(p.amount), name: names(p) })).join(' \u00b7 ');
      const side = pots.slice(1), more = side.reduce((sum, p) => sum + p.amount, 0);
      // With two left in the hand, what one bet above the other's last chip only goes back.
      const still = (msg.activePlayers || []).filter(id => !(msg.folded || {})[id]);
      if (still.length === 2) return msg.turn ? tr('Pot {n}', { n: thMoney(msg.pot) }) : tr('Pot {n}', { n: thMoney(pots[0].amount) }) + ' \u00b7 ' + tr('{n} goes back', { n: thMoney(more) });
      return tr('Main pot {n}', { n: thMoney(pots[0].amount) }) + ' \u00b7 ' + tr(side.length > 1 ? 'Side pots {n}' : 'Side pot {n}', { n: thMoney(more) });
    }

    /** Is the pot told in parts (main pot and side pots)? Then the words are smaller, on two lines. */
    function thParts(msg, ended) {
      if (!tcNum(msg.pot)) return false;
      if (ended && msg.showdown && msg.showdown.pots) {
        const who = msg.showdown.pots.filter(p => !p.back).map(p => p.winners.join());
        return who.some((w, i) => i && w !== who[i - 1]);
      }
      return !ended && (msg.pots || []).length > 1 && (msg.activePlayers || []).filter(id => !(msg.folded || {})[id]).length !== 2;
    }

    function thRule(msg) {
      const hand = tr('Hand {n} of {total}', { n: tcNum(msg.handNumber), total: tcNum(msg.maxHands) });
      const owes = tcNum(msg.currentBet) - tcNum((msg.streetBets || {})[msg.turn]);
      return hand + ' \u00b7 ' + (owes > 0 ? tr('{n} to call', { n: thMoney(owes) }) : tcNum(msg.currentBet) ? tr('Check or raise') : tr('No bet yet'));
    }

    /**
     * One seat. look: { bets (in front of the players now), open (cards are shown), ended (who won is told),
     * paying (the chips are still on their way to the winner), turn }
     */
    function thSeat(msg, id, look) {
      const show = msg.showdown || {};
      const at = (msg.activePlayers || []).includes(id);
      const folded = !!(msg.folded || {})[id];
      const allIn = !!(msg.allIn || {})[id] && !folded;
      const paid = msg.phase === 'showdown' && (!look.ended || look.paying) ? tcNum(((show.winners || []).find(w => w.playerId === id) || {}).amount) : 0;
      const chips = tcNum((msg.chips || {})[id]) - paid;
      const seat = { id, turn: look.turn === id, value: thMoney(chips), marks: [], groups: [] };
      const left = !!(msg.surrendered || {})[id];
      if (left || !at) {
        seat.gone = true;
        seat.value = left ? tr('left the table') : tr('no chips');
        seat.note = { text: left ? tr('Gone') : tr('Out##chips'), kind: 'stake is-end' };
        seat.pose = { mood: 'worried' };
        return seat;
      }
      if (msg.dealerId === id) seat.marks.push({ text: tr('Dealer##button'), kind: 'dealer' });
      if (look.ended) {
        if ((msg.nextReady || {})[id]) seat.marks = [{ text: tr('Ready ✓'), kind: 'good' }];
      }

      // The small and the big blind are bets that two players must make before the cards are seen.
      const blind = msg.phase !== 'preflop' ? '' : msg.sbId === id ? tr('Small blind') : msg.bbId === id ? tr('Big blind') : '';
      const size = (msg.players || []).length === 2 ? 124 : 80;
      const cards = look.open && (show.revealedHands || {})[id];
      const best = look.ended && thWon(msg)[id] ? (show.bestCards || {})[id] || [] : null;
      if (cards) seat.groups.push({ id: 'hand', where: 'table', lay: 'fan', size, step: 0.7, max: 2, arc: 7,
        cards: cards.map(c => ({ key: String(c.id), card: c, lit: !!best && best.includes(c.id), low: look.ended && !(best && best.includes(c.id)) })) });
      else if (!folded) seat.groups.push({ id: 'hand', where: 'table', lay: 'fan', size, step: 0.7, max: 2, arc: 7, cards: 2 });

      const bet = tcNum((look.bets || {})[id]);
      if (bet) seat.groups.push({ id: 'stake', where: 'table', lay: 'chips', size: 34, amount: bet });
      const won = look.ended ? thWon(msg)[id] : 0;
      const word = folded ? tr('Folded') : allIn ? tr('All in') : (thWords[id] || (bet ? blind : ''));
      if (look.ended && !folded) {
        const hand = ((show.handWords || {})[id] || '').split(':')[0];
        const told = won && !look.paying, sum = thMoney(won);
        if (won || hand) seat.note = { text: told ? '+' + sum : hand, sub: told ? hand : '', kind: 'stake' + (told ? ' is-won' + (sum.length > 5 ? ' is-long' : '') : ' is-end') };
      } else if (word || bet) {
        seat.note = { text: (word + (bet && !folded && word !== tr('Check') ? ' ' + thMoney(bet) : '')).trim(), kind: 'stake' + (allIn ? ' is-allin' : '') + (bet ? '' : ' is-end') };
      }
      seat.gone = folded;
      seat.pose = won ? { mood: 'calm', arm: 1, boost: 0.8 } : folded ? { mood: 'worried' }
        : allIn ? { mood: 'calm', arm: 1, boost: 1 } : { mood: 'calm', arm: look.turn === id ? 0.4 : 0 };
      return seat;
    }

    function thBoard(msg, count, ended) {
      const show = msg.showdown || {};
      const won = thWon(msg);
      const main = (((show.pots || [])[0] || {}).winners || []).filter(id => won[id]);
      const best = ended ? main.flatMap(id => (show.bestCards || {})[id] || []) : [];
      const mark = best.length > 0;
      return (msg.board || []).slice(0, count).map(c => ({ key: String(c.id), card: c, lit: mark && best.includes(c.id), low: mark && !best.includes(c.id) }));
    }

    /** given: the chips lie at the winner's now, only the words are left. */
    function thPot(t, msg, ended, given) {
      const words = (tcNum(msg.pot) ? thPotText(msg, ended, given) : '').replace('Side pot', 'Side\u00a0pot');   // never broken over two lines
      t.place('pot', { amount: given ? 0 : tcNum(msg.pot), text: words });
      return words;
    }

    /** Draw everything as it is. look as in thSeat, with cards: how many shared cards lie there; before: the
     *  state whose pot still lies there, while chips are on their way to it. */
    function thDraw(t, msg, look) {
      const made = t.seats((msg.players || []).map(id => thSeat(msg, id, look)));
      t.place('board', { cards: thBoard(msg, look.cards, look.ended) });
      const pot = look.before || msg;
      const words = thPot(t, pot, look.ended, look.ended && !look.paying && Object.keys(thWon(msg)).length > 0);
      if (t.el) {
        t.el.classList.toggle('th-parts', thParts(pot, look.ended));   // several pots: smaller words on two lines
        t.el.classList.toggle('th-duel', msg.players.length === 2);
        t.el.classList.toggle('th-three', msg.players.length === 3);
      }
      return made;
    }

    /** The end of a move: whose turn it is now, or who won. */
    function thRest(t, msg, look) {
      const ended = msg.phase === 'showdown';
      const won = ended ? Object.keys(thWon(msg)) : [];
      thDraw(t, msg, { bets: ended ? {} : msg.streetBets, open: ended, ended, cards: 5, turn: ended ? (won.length === 1 ? won[0] : null) : msg.turn, ...look });
      if (!ended) {
        t.say(msg.turn ? tr('{name}’s turn', { name: thName(msg.turn) }) : '');
        t.rule(thRule(msg));
        return;
      }
      const ready = tcNum(msg.nextReadyCount), all = tcNum(msg.nextReadyTotal);
      t.say(thWinLine(msg));
      t.rule(thWhy(msg) + (thLastHand(msg) ? '  \u00b7  ' + tr('Tap your phone to see who won') : all > 1 ? '  \u00b7  ' + tr('Ready {n} of {total}', { n: ready, total: all }) : ''));
    }

    /** The cards of somebody who folds slide away to the middle. */
    function thMuck(t, id) {
      if (t.seat(id)) t.collect('seat:' + id + ':hand', 'pot', { ms: 380 });
    }

    /** The dealer shuffles and deals; then() when every card lies there. */
    function thNewHand(t, msg, first, then) {
      thWords = {};
      const dealer = 'seat:' + msg.dealerId + ':hand';
      const after = first ? 0 : t.collect(['seats', 'board'], dealer);
      const ends = msg.phase === 'showdown';   // the blinds took the last chips: nobody can bet
      thDraw(t, msg, { bets: ends ? msg.pot && msg.streetBets : msg.streetBets, cards: 0, turn: null });
      t.tell(tr('Hand {n} of {total}', { n: tcNum(msg.handNumber), total: tcNum(msg.maxHands) }), 1800);
      t.start(dealer, { again: !first, after, then() { audio.play('chip'); then(); } });
    }

    /** Hands are turned over and the missing shared cards come one by one. Returns when it is done (ms). */
    function thShowdown(t, msg, had, start) {
      const show = msg.showdown || {};
      if (show.reason === 'fold') return start;
      const step = (ms, fn) => t.due(ms, fn);
      step(start, () => {
        t.say(tr('Cards on the table'));
        const made = thDraw(t, msg, { open: true, cards: had, turn: null });
        const cards = Object.keys(show.revealedHands || {}).flatMap(id => (made[id] && made[id].hand ? made[id].hand.fresh : []));
        t.flip(cards, { gap: 110, each: i => { if (i % 2 === 0) audio.play('flip'); } });
      });
      let ms = start + TH_SHOW_MS;
      for (let n = had; n < 5;) {
        n = n < 3 ? 3 : n + 1;
        const upTo = n;
        step(ms, () => thNewCards(t, msg, upTo, { open: true, turn: null }));
        ms += TH_CARD_MS + (upTo === 3 ? 350 : 0);
      }
      return ms + (had < 5 ? 150 : 250);
    }

    /** New shared cards come from the dealer, face down, and are turned over where they lie. */
    function thNewCards(t, msg, upTo, look) {
      t.seats(msg.players.map(id => thSeat(msg, id, look)));
      const made = t.place('board', { cards: thBoard(msg, upTo) });
      if (made) t.flip(made.fresh, { from: 'seat:' + msg.dealerId + ':hand', gap: 130, each: () => audio.play('flip') });
      audio.play('deal');
    }

    /** What the last move did, told in words, chips and cards. Returns nothing: it ends in thRest. */
    function thShowMove(t, prev, msg) {
      const act = msg.lastAction || {};
      const id = act.playerId;
      const paid = Math.max(0, tcNum(msg.pot) - tcNum(prev.pot));
      const next = msg.phase !== prev.phase;
      const bets = Object.assign({}, prev.streetBets);
      if (paid) bets[id] = tcNum(bets[id]) + paid;
      const folds = (msg.players || []).filter(p => (msg.folded || {})[p] && !(prev.folded || {})[p]);
      if (act.type && act.type !== 'fold') thWords[id] = { check: tr('Check'), call: tr('Call'), raise: tcNum(prev.currentBet) ? tr('Raise') : tr('Bet##stake'), 'all-in': tr('All in') }[act.type] || '';

      folds.forEach(p => thMuck(t, p));
      const had = (prev.board || []).length;
      // The bet counts when its chips lie there: until then the old stack (or none) and the old pot.
      const first = !tcNum((prev.streetBets || {})[id]);
      const look = { bets: paid && !first ? prev.streetBets : bets, before: paid ? prev : null, cards: had, turn: next ? null : msg.turn };
      if (next) thDraw(t, msg, look); else thRest(t, msg, look);
      let land = 0;
      if (paid) {
        const el = t.seat(id) || {};
        land = t.chips(el.av, 'seat:' + id + ':stake', 0, { amount: paid });
        if (land) t.appear([first && (el.groups || {}).stake, el.note].filter(Boolean), land - 100);
        t.due(land && land - 160, () => { if (next) thDraw(t, msg, { bets, cards: had, turn: null }); else thRest(t, msg); });
      }
      if (act.type === 'all-in' && !(prev.allIn || {})[id] && paid) t.moment('allin', tr('All in!'), 'seat:' + id);
      else if (folds.length || paid) audio.play(folds.length ? 'draw' : paid >= 100 ? 'chips' : 'chip');   // a check is silent
      if (act.type) t.robotsReact(act.type === 'all-in' ? 'allin' : act.type, id, 'holdem');
      if (!next) return;

      // The round of betting is over: bets go to the pot, then new cards or the end of the hand.
      thMoving = true;
      t.say(''); t.rule('');
      let ms = paid ? Math.max(TH_BET_MS, land - 40) : 420;
      if (Object.keys(bets).some(p => bets[p])) {
        t.due(ms, () => {
          const out = Object.keys(bets).filter(p => bets[p]);
          t.chips(out.map(p => ({ from: 'seat:' + p + ':stake', to: 'pot', amount: bets[p] })));
          thWords = {};
          thDraw(t, msg, { bets: {}, cards: had, turn: null });
          audio.play('chips');
        });
        ms += TH_GATHER_MS;
      } else thWords = {};
      if (msg.phase === 'showdown') ms = thShowdown(t, msg, had, ms);
      else if (thBetting(msg)) {
        t.due(ms, () => {
          t.tell({ 3: tr('The first three cards'), 4: tr('The fourth card'), 5: tr('The last card') }[msg.board.length] || '', 1000);
          thNewCards(t, msg, 5, { bets: {}, turn: null });
        });
        ms += msg.board.length === 3 ? 1150 : 900;
      }
      t.due(ms, () => thEndMove(t));
    }

    /** The newest state may have come while the move was shown (somebody is ready): draw that one. */
    function thEndMove(t) {
      const msg = thLast;
      if (!msg || msg.phase !== 'showdown') { thMoving = false; if (msg) thRest(t, msg); return; }
      thRest(t, msg, { paying: true });
      const ms = thPay(t, msg);
      thPot(t, msg, true, ms > 0);   // they have left the middle
      t.due(ms && ms - 160, () => { thMoving = false; thRest(t, thLast || msg); });
    }

    function thPay(t, msg) {
      const won = thWon(msg);
      const ms = t.chips(Object.keys(won).map(id => ({ from: 'pot', to: (t.seat(id) || {}).av, amount: won[id] })));
      const most = Math.max(0, ...Object.values(won));
      audio.play(most >= 800 ? 'bigwin' : 'win');
      t.robotsReact('win', Object.keys(won), 'holdem');
      return ms;
    }

    /** No hand comes after this one (the same test as on the phone). */
    function thLastHand(msg) {
      const chips = msg.chips || {};
      return tcNum(msg.handNumber) >= tcNum(msg.maxHands || Infinity) || Object.keys(chips).filter(id => tcNum(chips[id]) > 0 && !(msg.surrendered || {})[id]).length < 2;
    }

    function thFinish(t, msg) {
      if (thOver) return;
      thOver = true;
      t.hurry();
      const chips = msg.chips || msg.scores || {};
      const left = Object.assign({}, msg.surrendered, msg.surrenderedBy ? { [msg.surrenderedBy]: true } : null);
      const order = Object.keys(chips).sort((a, b) => (a === msg.winner ? -1 : b === msg.winner ? 1 : 0) || (!!left[a] - !!left[b]) || chips[b] - chips[a]);
      const rest = order.filter(id => id !== msg.winner && !left[id]), place = SH.cardTableRanks(rest, id => tcNum(chips[id]));
      t.finish({
        id: msg.winner,
        note: msg.winner && rest.some(id => tcNum(chips[id]) === tcNum(chips[msg.winner])) ? tr('With the same chips the first seat wins') : '',
        title: msg.winner ? tr('{name} wins!', { name: thName(msg.winner) }) : tr('Game over'),
        places: order.map(id => ({ id, label: id === msg.winner ? tr('{n} chips', { n: thMoney(chips[id]) }) : left[id] ? tr('left') : SH.cardTableNth(place[id]) + ' \u00b7 ' + thMoney(chips[id]) })),
      });
    }

    function renderHoldemTv(msg) {
      const t = SH.cardTable(document.getElementById('gameContent'), TH_TABLE);
      const first = t.game !== 'holdem';
      if (first && t.el) t.el.classList.add('th-table');
      if (first) { t.game = 'holdem'; thLast = null; thSeen = ''; thWords = {}; thMoving = false; thOver = false; }
      if (msg.phase === 'finished') {
        // Somebody left and one is alone, or it was the last hand. The end is sent twice.
        if (msg.players) t.seats(msg.players.map(id => thSeat(msg, id, { bets: {} })));
        thFinish(t, msg);
        return;
      }
      if (!msg.players) return;
      const seen = JSON.stringify([msg.handNumber, msg.phase, msg.turn, msg.pot, msg.currentBet, msg.folded, (msg.board || []).length]);
      const fresh = seen !== thSeen;
      if (!fresh) {
        thLast = msg;
        if (!thMoving) thRest(t, msg);
        return;
      }
      t.hurry(); t.hurry(); t.hurry();   // what one starts at its end, the next one finishes
      const prev = thLast;
      thLast = msg;
      thSeen = seen;
      if (first && (thResumed || !thBetting(msg))) {
        thRest(t, msg);
      } else if (first || !prev || prev.handNumber !== msg.handNumber) {
        thMoving = true;
        thNewHand(t, msg, first, () => {
          if (thLast.handNumber !== msg.handNumber || thLast.phase !== msg.phase) return;   // a move came first
          if (msg.phase === 'showdown') { t.due(thShowdown(t, msg, 0, 300), () => thEndMove(t)); return; }
          thMoving = false;
          thRest(t, thLast);
        });
      } else thShowMove(t, prev, msg);
    }

    function thLeave() {
      SH.cardTableLeave();
      thLast = null;
    }

    SH.registerGame('texas-holdem', {
      immersive: true,
      onEnter(msg) { thResumed = !!(msg && msg.resume); },
      render: renderHoldemTv,
      onLeave: thLeave,
      alwaysScoreboard: true,
      scoreboard(msg, { names }) {
        const chips = msg.chips || {};
        return {
          roundLabel: tr('Hand {n}', { n: (msg.handNumber || 1) + '/' + (msg.maxHands || 10) }),
          entries: Object.keys(chips).sort((a, b) => chips[b] - chips[a]).map((id, i) => ({
            id,
            name: names[id] || id,
            valueText: thMoney(chips[id]),
            rank: i + 1,
            isOut: chips[id] <= 0,
          })),
        };
      },
    });
    if (SH.aliasGame) SH.aliasGame('card-texas-holdem', 'texas-holdem');
