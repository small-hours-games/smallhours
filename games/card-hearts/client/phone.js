// Hearts on the phone: the shared card phone (tcPhone* in public/js/table-cards-phone.js).

    Object.assign(state, { htPicked: [], htSortMode: 'suit', htOrder: null, htPrev: null, htLastMsg: null, htThrown: false });

    const htEl = id => document.getElementById(id);
    const HT_TAP_FLICK = { vx: 0, vy: -2.4 };   // the button throws like a gentle flick
    const HT_TEAM = [trKey('Yellow##team'), trKey('Blue##team')];   // tr() where it is shown
    const htLock = tcMoveLock(() => htRedraw());

    function htSend(action) {
      state.htPicked = [];
      send({ type: 'GAME_ACTION', action });
      htLock.sent();
    }
    function htMe(msg) { return (msg.players || []).find(p => p.playerId === state.playerId); }
    function htWho(id, msg) { return id === state.playerId ? tr('You') : tcName(id, msg); }
    function htBad(n) { return tr(n === 1 ? '{n} bad point' : '{n} bad points', { n }); }
    function htPassing(msg) { return msg.phase === 'pass' && !(msg.myPassed || []).length; }

    /** Status band: what I have to do, in words. Pure, for tests. */
    function htStatusText(msg) {
      const me = htMe(msg);
      if (msg.phase === 'finished') {
        const won = me && me.team === msg.winningTeam;
        return { text: !me ? tr('Game over') : won ? '\u{1F3C6} ' + tr('Your team won') : tr('Your team lost'), mode: won ? 'act' : '' };
      }
      if (msg.phase === 'scoring') return { text: tr('Deal {n} is over', { n: tcNum(msg.dealNumber) }), meta: tr('Playing to {n}', { n: tcNum(msg.target) }) };
      if (msg.phase === 'pass') {
        return htPassing(msg) && me ? { text: tr('Pass 3 cards'), meta: tr('to {name}', { name: tcName(msg.myPassTarget, msg) }), mode: 'turn' } : { text: tr('Waiting for the others') };
      }
      if (!msg.isMyTurn) return { text: tr("{name}'s turn", { name: tcName(msg.currentPlayer, msg) }) };
      return { text: tr('Your turn'), meta: (msg.trick || []).length ? '' : tr('You lead'), mode: 'turn' };
    }

    /** The main button. picked: ids of the picked cards. Pure, for tests. */
    function htCtaState(msg, picked) {
      if (msg.phase === 'finished') return { label: tr('Back to lobby'), action: 'toLobby' };
      if (msg.phase === 'scoring') return { label: tr('Next deal'), action: 'nextDeal' };
      if (msg.phase === 'pass') {
        if (!htPassing(msg)) return { label: tr('Waiting for the others…'), disabled: true };
        const left = 3 - picked.length;
        if (left > 0) return { label: tr(left < 3 ? 'Pick {n} more for {name}' : 'Pick {n} cards for {name}', { n: left, name: tcName(msg.myPassTarget, msg) }), disabled: true };
        return { label: tr('Pass 3 cards to {name}', { name: tcName(msg.myPassTarget, msg) }), action: 'pass' };
      }
      if (!msg.isMyTurn) return { label: tr('Waiting for {name}…', { name: tcName(msg.currentPlayer, msg) }), disabled: true };
      const legal = msg.myPlayable || [];
      const id = legal.includes(picked[0]) ? picked[0] : legal.length === 1 ? legal[0] : null;
      const card = id && (msg.myHand || []).find(c => c.id === id);
      return card ? { label: tr('Play {card}', { card: tcCardShort(card) }), verb: tr('Play##card'), card, action: 'play' } : { label: tr('Pick a card to play'), disabled: true };
    }

    /** Why a card cannot be played now. Pure, for tests. */
    function htRefusal(msg) {
      const led = (msg.trick || [])[0];
      if (!led) return msg.trickNumber === 1 ? tr('The 2♣ starts') : tr('Hearts are not broken yet: lead another suit');
      if ((msg.myHand || []).some(c => c.suit === led.card.suit)) return { h: tr('Follow suit: play a heart'), d: tr('Follow suit: play a diamond'), c: tr('Follow suit: play a club'), s: tr('Follow suit: play a spade') }[led.card.suit];
      return tr('No bad points in the first trick');
    }

    function htRuleText(msg) {
      if (msg.phase === 'pass') return tr('High spades and high hearts are good to lose');
      if (msg.phase === 'scoring') {
        const r = msg.result || { points: [0, 0] };
        return r.moon ? tr('{name} shot the moon!', { name: htWho(r.moon, msg) }) : tr('Yellow +{a} · Blue +{b}', { a: r.points[0], b: r.points[1] });
      }
      if (msg.phase !== 'play') return '';
      const last = msg.lastTrick;
      if (!(msg.trick || []).length && last) return (last.points ? tr('{name} took {points}', { name: htWho(last.winner, msg), points: htBad(last.points) }) : tr('{name} took the trick', { name: htWho(last.winner, msg) })) + (msg.isMyTurn ? tr(': lead a card') : '');
      if (msg.isMyTurn && (msg.myPlayable || []).length === 1) return tr('Only one card can be played');
      return msg.heartsBroken ? tr('Hearts are broken') : tr('Hearts cannot be led yet');
    }

    /** Both teams, the winners first. Pure, for tests. */
    function htEndState(msg) {
      const me = htMe(msg), won = msg.winningTeam;
      const points = id => tcNum((msg.sessionPoints || {})[id]);
      const rows = [...(msg.players || [])].sort((a, b) => (b.team === won) - (a.team === won)).map(p => ({
        place: p.team === won ? 1 : 2, left: p.playerId === msg.leftBy, me: p.playerId === state.playerId,
        name: tcAvatar(p.playerId) + htWho(p.playerId, msg),
        note: htBad(tcNum(msg.totals[p.team])) + (points(p.playerId) ? ' · +' + points(p.playerId) : ''),
      }));
      return { title: me && me.team === won ? tr('Your team wins!') : won ? tr('Blue team wins!') : tr('Yellow team wins!'), rows };
    }

    function htRenderTable(msg) {
      const over = msg.phase === 'finished', me = htMe(msg);
      const board = htEl('htTrick'), trick = msg.trick || [];
      htEl('htEnd').hidden = !over;
      board.hidden = over;
      if (over) { tcPhoneEnd(htEl('htEnd'), htEndState(msg)); return; }
      const at = me ? msg.players.indexOf(me) : 0;
      // The others in the order they play after me, so my partner is in the middle.
      const others = me ? [1, 2, 3].map(i => msg.players[(at + i) % 4]) : msg.players;
      tcPhoneSeats(htEl('htSeats'), others.map(p => {
        const play = trick.find(x => x.playerId === p.playerId);
        return {
          name: tcName(p.playerId, msg), avatar: tcAvatar(p.playerId), value: msg.phase === 'pass' ? (p.passed ? '✓' : '…') : tcNum(p.taken),
          turn: msg.currentPlayer === p.playerId, chips: play ? [play.card] : [],
          tag: play ? '' : msg.queenTakenBy === p.playerId ? tr('Took Q♠') : me && p.team === me.team ? tr('Partner') : tr(HT_TEAM[p.team]),
        };
      }));
      // Between two tricks the last one stays, darker once a new card is asked for.
      const shown = trick.length || !msg.lastTrick ? trick : msg.lastTrick.cards;
      tcPhoneBoard(board, shown.map(p => p.card), { slots: 4 });
      board.classList.toggle('ht-old', !trick.length && !!msg.lastTrick && !!msg.isMyTurn);
      const rule = htRuleText(msg);
      if (htEl('htRule').textContent !== rule) { htEl('htRule').textContent = rule; htEl('htRule').classList.remove('cp-nudge'); }
      htEl('htScore').innerHTML = me ? tr('We · They') + '<b>' + tcNum(msg.totals[me.team]) + ' · ' + tcNum(msg.totals[1 - me.team]) + '</b>' : '';
    }

    function renderHeartsState(msg) {
      state.htLastMsg = msg;
      const section = htEl('heartsSection');
      tcFitScreen('heartsSection');
      const hand = msg.myHand || [], over = msg.phase === 'finished';
      const passing = htPassing(msg), myTurn = msg.phase === 'play' && !!msg.isMyTurn;
      const legal = msg.myPlayable || [];
      state.htPicked = over ? [] : state.htPicked.filter(id => hand.some(c => c.id === id) && (!myTurn || legal.includes(id)));
      if (!passing) state.htPicked = state.htPicked.slice(0, 1);

      section.classList.toggle('cp-over', over);
      const watching = tcWatching(section, (msg.players || []).map(p => p.playerId)) && !over;
      tcMoment(section, [msg.phase, msg.dealNumber, msg.trickNumber, msg.currentPlayer, passing].join(), passing || myTurn || over || msg.phase === 'scoring');
      if (over) section.querySelector('.cp-call')?.remove();
      tcPhoneStatus(section, htEl('htStatus'), htStatusText(msg));
      tcBuzz('htWasTurn', !watching && (myTurn || passing));
      htRenderTable(msg);
      tcPhoneTools({ sort: 'htSortBtn', layout: 'htLayoutBtn', colours: 'htColoursBtn' }, state.htSortMode === 'custom' ? tr('Mine') : state.htSortMode === 'rank' ? tr('Rank') : tr('Suit'));
      tcSetCta('htCta', watching ? { label: tr(TC_WATCHING), disabled: true } : htCtaState(msg, state.htPicked));
      tcPhoneFit(section);

      const ordered = orderHand(hand, state.htSortMode, state.htOrder);
      const arrivals = tcTrackArrivals('ht', hand, over ? null : msg.dealNumber);
      const handEl = htEl('htHand'), given = msg.myPassed || [];
      tcPhoneHand(handEl, ordered, {
        cardOpts: c => ({
          selected: state.htPicked.includes(c.id) || given.includes(c.id),
          dim: myTurn ? !legal.includes(c.id) : given.length > 0 && !given.includes(c.id),
          ...tcArrivalOpts(arrivals, c),
        }),
        emptyText: ' ',
        gestures: {
          onTap: htTap,
          onPlay: htSwipe,
          onReorder: (id, targetId) => {
            state.htOrder = tcMoveId(ordered.map(c => c.id), id, targetId);
            state.htSortMode = 'custom';
            htRedraw();
          },
        },
      });
      tcLaunchArrivals(arrivals, hand, htEl('htTrick'), handEl, { delay: tcThrowsLandIn() });
    }

    /** What the new state changed: told once, on top of the picture that is now drawn. */
    function htTell(prev, msg) {
      const table = htEl('htTable'), ev = msg.lastEvent || {};
      if (msg.phase === 'finished') { if (prev && prev.phase !== 'finished' && navigator.vibrate) navigator.vibrate([40, 50, 80]); return; }
      if (!prev || prev.dealNumber !== msg.dealNumber) {
        if (msg.phase === 'pass' || msg.trickNumber === 1) tcPhoneDeal(htEl('heartsSection'), htEl('htTrick'));
        return;
      }
      if (prev.lastEvent && prev.lastEvent.seq === ev.seq) return;
      if (msg.result && msg.result.moon) tcPhoneCall(table, tr('{name} shot the moon!', { name: htWho(msg.result.moon, msg) }), 'good');
      else if (ev.kind === 'trick' && ev.points > 12) tcPhoneCall(table, tr('{name} took the queen!', { name: htWho(ev.winner, msg) }), ev.winner === state.playerId ? 'bad' : '');
    }

    function htNudge(msg, id) {
      tcShake(htEl('htHand'), id);
      htEl('htRule').textContent = htRefusal(msg);
      tcPhoneNudge(htEl('htRule'));
    }

    function htTap(id) {
      const msg = state.htLastMsg;
      if (!msg || htLock.pending() || !(msg.myHand || []).some(c => c.id === id)) return;
      const on = state.htPicked.includes(id);
      if (htPassing(msg)) {
        if (!on && state.htPicked.length >= 3) { tcShake(htEl('htHand'), id); return; }
        state.htPicked = on ? state.htPicked.filter(x => x !== id) : [...state.htPicked, id];
      } else if (msg.phase === 'play') {
        if (msg.isMyTurn && !msg.myPlayable.includes(id)) { htNudge(msg, id); return; }
        // A second tap only puts it back: a double tap must never play a card by accident.
        state.htPicked = on ? [] : [id];
      } else return;
      renderHeartsState(msg);
    }

    function htPlay(id, flick) {
      const msg = state.htLastMsg, card = (msg.myHand || []).find(c => c.id === id);
      if (!card || htLock.pending()) return;
      const el = tcHandCard(htEl('htHand'), id);
      if (el) {
        const spot = htEl('htTrick').children[(msg.trick || []).length];
        tcThrowToPile(card, (flick && flick.rect) || el.getBoundingClientRect(), spot, flick || HT_TAP_FLICK, 0);
        el.style.visibility = 'hidden';
      }
      state.htThrown = true;
      htSend({ type: 'playCard', cardId: id });
    }

    function htSwipe(id, flick) {
      const msg = state.htLastMsg;
      if (!msg || htLock.pending()) return;
      if (msg.phase !== 'play' || !msg.isMyTurn) { htTap(id); return; }
      if (!msg.myPlayable.includes(id)) { htNudge(msg, id); return; }
      htPlay(id, flick);
    }

    function htCtaAction() {
      const msg = state.htLastMsg, cta = msg && htCtaState(msg, state.htPicked);
      if (!cta || cta.disabled) return;
      if (cta.action === 'toLobby') { returnToLobby(); return; }
      if (htLock.pending()) return;
      if (cta.action === 'play') htPlay(cta.card.id);
      else if (cta.action === 'pass') htSend({ type: 'passCards', cardIds: [...state.htPicked] });
      else htSend({ type: 'nextDeal' });
    }

    function htCycleSort() {
      state.htSortMode = state.htSortMode === 'suit' ? 'rank' : 'suit';   // from my own order: back to suits
      state.htOrder = null;
      htRedraw();
    }
    function htToggleLayout() {
      tcSetLayout(tcLayout() === 'fan' ? 'rack' : 'fan');
      htRedraw();
    }
    function htRedraw() {
      if (state.htLastMsg) renderHeartsState(state.htLastMsg);
    }

    /** How long a game is, and who plays with whom. */
    function htLobbyOptions(config) {
      const target = config.target === 100 ? 100 : 50;
      const button = (n, word) => '<button onclick="setGameOption({ target: ' + n + ' })" aria-pressed="' + (target === n) + '" class="p-2.5 min-h-[44px] rounded-xl border-2 text-xs font-extrabold transition ' +
        (target === n ? 'bg-sky-50 border-sky-500 text-sky-900 shadow-sm' : 'bg-white/90 border-sky-200 text-slate-700') + '">' + word + '</button>';
      return '<div class="grid grid-cols-2 gap-2">' + button(50, tr('Short: to 50')) + button(100, tr('Full: to 100')) + '</div>' +
        '<p class="mt-2 text-xs font-semibold">' + tr('Teams: the 1st and 3rd to join against the 2nd and 4th.') + '</p>';
    }

    SH.registerGame('hearts', {
      section: 'heartsSection',
      ownEnding: true,
      lobbyOptions: htLobbyOptions,
      render(msg) {
        htLock.answered();
        const prev = state.htPrev;
        renderHeartsState(msg);
        if (state.htThrown) {
          const mine = (msg.trick || []).length ? msg.trick : (msg.lastTrick || { cards: [] }).cards;
          tcReleaseThrows(htEl('htTrick').children[mine.findIndex(p => p.playerId === state.playerId)] || null);
          state.htThrown = false;
        }
        htTell(prev, msg);
        state.htPrev = msg;
      },
      redraw: htRedraw,
      reset() {
        htLock.answered();
        delete tcArrivals.ht;   // a new game deals: nothing in it is a card I just took
        Object.assign(state, { htPicked: [], htSortMode: 'suit', htOrder: null, htPrev: null, htLastMsg: null, htThrown: false });
      },
    });
    if (SH.aliasGame) SH.aliasGame('card-hearts', 'hearts');
