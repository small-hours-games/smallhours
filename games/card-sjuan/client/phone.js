// Sjuan on the phone: the shared card phone (tcPhone* in public/js/table-cards-phone.js).

    Object.assign(state, { sjSelected: null, sjSortMode: 'suit', sjOrder: null, sjPrev: null });

    const sjEl = id => document.getElementById(id);

    // A move is on its way: no second one until the server has answered. A slow answer often means
    // a dead line, so we check it, and a reconnect sends the move again (player.html).
    const SJ_TAP_FLICK = { vx: 0, vy: -2.4 };   // the button throws like a gentle flick

    const sjLock = tcMoveLock(() => sjRedraw());
    function sjSend(action) {
      state.sjSelected = null;
      send({ type: 'GAME_ACTION', action });
      sjLock.sent();
    }

    function sjCanPlay(card, msg) {
      return Math.abs(msg.stacks[card.suit] - card.rank) === 1;
    }

    /** The cards in my hand that can be played now. Pure, for tests. */
    function sjFitting(msg) { return (msg.myHand || []).filter(c => sjCanPlay(c, msg)); }

    function sjCards(n) { return tcCardWord(n); }

    /** Status band: whose turn, in words. Pure, for tests. */
    function sjStatusText(msg) {
      if (msg.phase === 'finished') return { ...tcPhoneEndStatus(sjEndState(msg).rows), ...(msg.lastResult && msg.lastResult.stuck ? { meta: tr('No deck: fewest cards win') } : {}) };
      if (sjLeft(msg)) return { text: tr('You left this game') };
      if (!msg.isMyTurn) return { text: tr("{name}'s turn", { name: tcName(msg.turn, msg) }) };
      const n = sjFitting(msg).length;
      return { text: tr('Your turn'), meta: n ? tr(n === 1 ? '{n} card fits' : '{n} cards fit', { n }) : tr('No card fits'), mode: 'turn' };
    }
    function sjLeft(msg) { return msg.phase === 'play' && state.playerId in (msg.handCounts || {}) && !(msg.myHand || []).length; }

    /** The main button: play what is picked (or the only card that fits), else draw or pass. Pure, for tests. */
    function sjCtaState(msg, selectedId) {
      if (msg.phase === 'finished') return { label: tr('Back to lobby'), action: 'toLobby' };
      if (!msg.isMyTurn) return { label: sjLeft(msg) ? tr('Watching') : tr('Waiting for {name}…', { name: tcName(msg.turn, msg) }), disabled: true };
      const fits = sjFitting(msg);
      const card = fits.find(c => c.id === selectedId) || (fits.length === 1 ? fits[0] : null);
      if (card) return { label: tr('Play {card}', { card: tcCardShort(card) }), verb: tr('Play##card'), card, action: 'play' };
      if (fits.length) return { label: tr('Pick a card to play'), disabled: true };
      // Without a deck a pass by somebody who cannot play is the end: the rules count the cards then.
      return tcNum(msg.deckCount) > 0 ? { label: tr('Draw a card'), action: 'draw' } : { label: tr('Pass and end the game'), action: 'draw' };
    }

    /** The quieter button: keep your cards and draw (or pass) although one fits. Pure, for tests. */
    function sjSecondState(msg) {
      if (msg.phase !== 'play' || !msg.isMyTurn || !sjFitting(msg).length) return null;
      return { label: tcNum(msg.deckCount) > 0 ? tr('Draw##card') : tr('Pass##turn'), action: 'draw' };
    }

    /** "Only 6♥ or 8♥ fits there now": what a suit still takes. Pure, for tests. */
    function sjNeedText(suit, msg) {
      const top = tcNum(msg.stacks[suit]), laid = (msg.laid || {})[suit] || [];
      const next = [top - 1, top + 1].filter(r => r >= 1 && r <= 13 && !laid.includes(r)).map(r => tcCardShort({ suit, rank: r }));
      return next.length ? tr('Only {cards} fits there now', { cards: next.join(' ' + tr('or') + ' ') }) : tr('Nothing more fits there');
    }

    /** What the last move was, in words. prev: the state before it. Pure, for tests. */
    function sjMoveText(prev, msg) {
      const play = msg.lastPlay && msg.lastPlay.card ? msg.lastPlay : null;
      const who = id => (id === state.playerId ? tr('You') : tcName(id, msg));
      if (play && !(prev && prev.lastPlay && prev.lastPlay.card.id === play.card.id)) return tr('{name} played {card}', { name: who(play.playerId), card: tcCardShort(play.card) });
      if (!prev) return '';
      if (tcNum(msg.deckCount) < tcNum(prev.deckCount)) return tr('{name} drew a card', { name: who((msg.lastResult || {}).playerId) });
      return msg.round > prev.round ? tr('{name} passed', { name: who(prev.turn) }) : '';
    }

    function sjRuleText(msg) {
      if (msg.phase !== 'play') return '';
      if (!msg.isMyTurn) return state.sjMoveLine || tr('One up or one down in a suit');
      if (sjFitting(msg).length) return tr('Play one up or one down in a suit');
      return tcNum(msg.deckCount) > 0 ? tr('Nothing fits: draw a card') : tr('Nothing fits, no deck: fewest cards win');
    }

    function renderSjTable(msg) {
      const over = msg.phase === 'finished', myTurn = msg.phase === 'play' && !!msg.isMyTurn;
      const counts = msg.handCounts || {};
      sjEl('sjSuits').hidden = over;
      sjEl('sjEnd').hidden = !over;
      if (over) tcPhoneEnd(sjEl('sjEnd'), sjEndState(msg));
      tcPhoneSeats(sjEl('sjSeats'), Object.keys(counts).filter(id => id !== state.playerId).map(id => ({
        name: tcName(id, msg), avatar: tcAvatar(id), value: counts[id] || '', cards: true, out: !counts[id],
        turn: msg.phase === 'play' && id === msg.turn, tag: !counts[id] ? tr('Left##table') : counts[id] === 1 ? tr('Last card!') : '',
      })));
      const suits = sjEl('sjSuits');
      const mine = (msg.myHand || []).map(c => c.suit + c.rank);
      tcPhoneSuits(suits, msg.stacks || {}, {
        mine: myTurn ? (suit, rank) => mine.includes(suit + rank) : null,
        // A card that already lies on the table cannot come again: do not ask for it.
        gone: (suit, rank) => ((msg.laid || {})[suit] || []).includes(rank),
        // The 7 every suit starts from is a mark on the cloth: the real 7 may still be in your hand.
        start: suit => !!msg.laid && !(msg.laid[suit] || []).length,
        last: msg.lastPlay && msg.lastPlay.card ? msg.lastPlay.card.suit : null,
        onTap: sjTapSuit,
      });
      const rule = sjRuleText(msg);
      if (sjEl('sjRule').textContent !== rule) { sjEl('sjRule').textContent = rule; sjEl('sjRule').classList.remove('cp-nudge'); }
      const deck = tcNum(msg.deckCount);
      sjEl('sjDeck').innerHTML = renderTableStack(null, deck, { facedown: true, emptyLabel: tr('Empty') });
      sjEl('sjDeckCount').textContent = deck ? tr('{n} left', { n: deck }) : tr('No deck');
      sjEl('sjDeckWell').disabled = !myTurn;
      sjEl('sjDeckWell').classList.toggle('cp-hot', myTurn && !sjFitting(msg).length);
      const n = (msg.myHand || []).length;
      sjEl('sjFits').innerHTML = n ? (n === 1 ? tr('Last card') : tr('Your cards')) + '<b>' + n + '</b>' : '';
    }

    /** Places by cards left; the same number of cards is the same place. Pure, for tests. */
    function sjEndState(msg) {
      const counts = msg.handCounts || {}, win = msg.winner;
      const left = id => (id === msg.surrenderedBy ? 99 : counts[id] ? counts[id] : id === win ? 0 : 99);   // 99: left the table
      const ids = Object.keys(counts).sort((a, b) => (b === win) - (a === win) || left(a) - left(b));
      const points = id => tcNum((msg.sessionPoints || {})[id]);
      return {
        title: !win ? tr('Game over') : win === state.playerId ? tr('You win!') : tr('{name} wins!', { name: tcName(win, msg) }),
        avatar: win ? tcAvatar(win) || '🙂' : '',
        rows: ids.map(id => ({
          place: id === win ? 1 : Math.max(2, ids.findIndex(x => x !== win && left(x) === left(id)) + 1), left: id !== win && left(id) === 99,
          name: tcAvatar(id) + (id === state.playerId ? tr('You') : tcName(id, msg)), me: id === state.playerId,
          note: (left(id) ? sjCards(left(id)) : tr('out of cards')) + (points(id) ? ' · +' + points(id) : ''),
        })),
      };
    }

    function renderSjuanState(msg) {
      state.sjLastMsg = msg;
      const section = sjEl('sjuanSection');
      tcFitScreen('sjuanSection');
      const hand = msg.myHand || [], over = msg.phase === 'finished';
      const myTurn = msg.phase === 'play' && !!msg.isMyTurn;
      const picked = hand.find(c => c.id === state.sjSelected);
      if (!picked || over || (myTurn && !sjCanPlay(picked, msg))) state.sjSelected = null;

      section.classList.toggle('cp-over', over);
      const watching = tcWatching(section, Object.keys(msg.handCounts || {})) && !over;
      tcMoment(section, [msg.phase, msg.turn, msg.round].join(), myTurn || over);
      if (over) section.querySelector('.cp-call')?.remove();
      tcPhoneStatus(section, sjEl('sjStatus'), sjStatusText(msg));
      tcBuzz('sjWasTurn', myTurn);
      renderSjTable(msg);
      const sortMode = state.sjSortMode || 'suit';
      tcPhoneTools({ sort: 'sjSortBtn', layout: 'sjLayoutBtn', colours: 'sjColoursBtn' }, sortMode === 'custom' ? tr('Mine') : sortMode === 'rank' ? tr('Rank') : tr('Suit'));
      tcSetCta('sjCta', watching ? { label: tr(TC_WATCHING), disabled: true } : sjCtaState(msg, state.sjSelected));
      tcPhoneSecond('sjSecond', sjSecondState(msg));
      tcPhoneFit(section);

      const ordered = orderHand(hand, sortMode, state.sjOrder);
      const arrivals = tcTrackArrivals('sj', hand, msg.phase === 'play' ? 'play' : null);
      const handEl = sjEl('sjHand');
      tcPhoneHand(handEl, ordered, {
        cardOpts: c => ({ selected: state.sjSelected === c.id, dim: myTurn && !sjCanPlay(c, msg), ...tcArrivalOpts(arrivals, c) }),
        emptyText: sjLeft(msg) ? tr('You left this game. Watch the TV!') : ' ',
        gestures: {
          onTap: sjTap,
          onPlay: sjSwipe,
          onReorder: (id, targetId) => {
            state.sjOrder = tcMoveId(ordered.map(c => c.id), id, targetId);
            state.sjSortMode = 'custom';
            sjRedraw();
          },
        },
      });
      tcLaunchArrivals(arrivals, hand, sjEl('sjDeck'), handEl, { delay: tcThrowsLandIn() });
    }

    /** What the new state changed: told once, on top of the picture that is now drawn. */
    function sjTell(prev, msg) {
      const table = sjEl('sjTable');
      if (msg.phase === 'finished') { if (prev && prev.phase !== 'finished' && navigator.vibrate) navigator.vibrate([40, 50, 80]); return; }
      if (!prev) { if (msg.round === 1 && !msg.lastPlay) tcPhoneDeal(sjEl('sjuanSection'), sjEl('sjDeck')); return; }
      const now = msg.handCounts || {}, was = prev.handCounts || {};
      const last = Object.keys(now).find(id => now[id] === 1 && was[id] > 1);
      if (last) tcPhoneCall(table, last === state.playerId ? tr('Your last card!') : tr('{name} has one card left!', { name: tcName(last, msg) }), last === state.playerId ? 'good' : 'bad');
      const play = msg.lastPlay;
      if (play && play.card && play.playerId !== state.playerId && !(prev.lastPlay && prev.lastPlay.card.id === play.card.id)) {
        const top = table.querySelector('[data-suit="' + play.card.suit + '"] .tc-pile-top');
        if (top) top.classList.add('tc-land');
      }
    }

    function sjRefuse(card, msg) {
      tcShake(sjEl('sjHand'), card.id);
      sjEl('sjRule').textContent = sjNeedText(card.suit, msg);
      tcPhoneNudge(sjEl('sjRule'));
    }

    function sjTap(id) {
      const msg = state.sjLastMsg;
      const card = msg && msg.phase === 'play' && (msg.myHand || []).find(c => c.id === id);
      if (!card || sjLock.pending()) return;
      if (msg.isMyTurn && !sjCanPlay(card, msg)) { sjRefuse(card, msg); return; }
      // A second tap only puts it back: a double tap must never play a card by accident.
      state.sjSelected = state.sjSelected === id ? null : id;
      renderSjuanState(msg);
    }

    /** A tap on a suit plays the picked card there, or picks the one that fits. */
    function sjTapSuit(suit) {
      const msg = state.sjLastMsg;
      if (!msg || msg.phase !== 'play' || !msg.isMyTurn || sjLock.pending()) return;
      const fits = sjFitting(msg).filter(c => c.suit === suit);
      if (fits.some(c => c.id === state.sjSelected)) sjPlay(state.sjSelected);
      else if (fits.length) sjTap(fits[0].id);
      else { sjEl('sjRule').textContent = sjNeedText(suit, msg); tcPhoneNudge(sjEl('sjRule')); }
    }

    function sjSpot(suit) { return document.querySelector('#sjSuits [data-suit="' + suit + '"] .cp-stack'); }

    function sjPlay(id, flick) {
      const msg = state.sjLastMsg, card = msg && (msg.myHand || []).find(c => c.id === id);
      if (!card || sjLock.pending()) return;
      const el = tcHandCard(sjEl('sjHand'), id);
      if (el) {
        tcThrowToPile(card, (flick && flick.rect) || el.getBoundingClientRect(), sjSpot(card.suit), flick || SJ_TAP_FLICK, 0);
        el.style.visibility = 'hidden';
      }
      state.sjThrown = card.suit;
      sjSend({ type: 'playCard', cardId: id });
    }

    function sjSwipe(id, flick) {
      const msg = state.sjLastMsg;
      const card = msg && msg.phase === 'play' && (msg.myHand || []).find(c => c.id === id);
      if (!card || sjLock.pending()) return;
      if (!msg.isMyTurn) { sjTap(id); return; }
      if (!sjCanPlay(card, msg)) { sjRefuse(card, msg); return; }
      sjPlay(id, flick);
    }

    function sjDraw() {
      const msg = state.sjLastMsg;
      if (!msg || msg.phase !== 'play' || !msg.isMyTurn || sjLock.pending()) return;
      sjSend({ type: 'draw' });
    }

    function sjCtaAction() {
      const msg = state.sjLastMsg;
      const cta = msg && sjCtaState(msg, state.sjSelected);
      if (!cta || cta.disabled) return;
      if (cta.action === 'toLobby') returnToLobby();
      else if (cta.action === 'play') sjPlay(cta.card.id);
      else sjDraw();
    }

    function sjCycleSort() {
      state.sjSortMode = state.sjSortMode === 'suit' ? 'rank' : 'suit';   // from my own order: back to suits
      state.sjOrder = null;
      sjRedraw();
    }

    function sjToggleLayout() {
      tcSetLayout(tcLayout() === 'fan' ? 'rack' : 'fan');
      sjRedraw();
    }

    function sjRedraw() {
      if (state.sjLastMsg) renderSjuanState(state.sjLastMsg);
    }

    SH.registerGame('sjuan', {
      section: 'sjuanSection',
      ownEnding: true,
      render(msg) {
        sjLock.answered();
        const prev = state.sjPrev;
        state.sjMoveLine = sjMoveText(prev, msg) || state.sjMoveLine;
        renderSjuanState(msg);
        tcReleaseThrows(state.sjThrown ? sjSpot(state.sjThrown) : null);
        state.sjThrown = null;
        sjTell(prev, msg);
        state.sjPrev = msg;
      },
      redraw: sjRedraw,
      reset() {
        sjLock.answered();
        delete tcArrivals.sj;   // a new game deals: nothing in it is a card I just took
        Object.assign(state, { sjSelected: null, sjSortMode: 'suit', sjOrder: null, sjPrev: null, sjMoveLine: '', sjThrown: null });
      },
    });
    if (SH.aliasGame) SH.aliasGame('card-sjuan', 'sjuan');
