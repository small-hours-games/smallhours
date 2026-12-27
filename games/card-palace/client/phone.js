// Palace on the phone.

    Object.assign(state, {
      shSelectedCards: [],
      shSwapSelected: { hand: null, faceUp: null },
      shWasTurn: false,
      shBurnTimer: null,
    });

    // A move is on its way: the card has left the hand but the server has not answered.
    // No second move until it has. A slow answer usually means a phone whose connection died
    // without noticing (screen lock, Wi-Fi to 4G): after a moment we check the line, and a
    // reconnect resends the move (player.html). Only if nothing comes does the card go back.

    const shLock = tcMoveLock(() => shRedraw());

    const shEl = id => document.getElementById(id);

    // A 10 or four of a kind empties the pile at once, so show why the card is gone.
    function shShowBurn(ev, actor) {
      const well = shEl('shPileWell');
      well.classList.remove('sh-burned');
      void well.offsetWidth; // restart the flare if the last one is still running
      well.classList.add('sh-burned');
      clearTimeout(state.shBurnTimer);
      state.shBurnTimer = setTimeout(() => well.classList.remove('sh-burned'), 900);
      tcPhoneCall(shEl('shTable'), '🔥 ' + tr('{name} burned the pile!', { name: actor }), 'burn');
    }

    // --- Palace (shithead engine) ---
    function canPlayCard(rank, pileTopRank, pileCount) {
      // Coerce to numbers defensively; mirrors canPlayOnPile in the engine
      const r = Number(rank);
      const top = pileTopRank == null ? null : Number(pileTopRank);
      if (!pileCount) return true;
      if (r === 2 || r === 10) return true; // 2 resets, 10 burns
      if (top === null || isNaN(top)) return true;
      if (top === 7) return r <= 7;
      return r >= top;
    }

    function shRuleBannerText(pileTopRank, pileCount) {
      if (!pileCount) return tr('Empty pile: play anything');
      const top = pileTopRank == null ? null : Number(pileTopRank);
      if (top == null || isNaN(top)) return tr('A 2 reset the pile: play anything');
      const lbl = tcRankLabel(top);
      if (top === 7) return tr('7 on top: play 7 or lower, or a 2 or 10');
      if (top === 14) return tr('Play an ace, or a 2 or 10');
      return tr('Play {rank} or higher, or a 2 or 10', { rank: lbl });
    }

    /** Which of my zones is in play: hand, then face-up, then face-down. */
    function shZone(msg) {
      if ((msg.myHand || []).length) return 'hand';
      if ((msg.myFaceUp || []).length) return 'faceUp';
      if ((msg.myFaceDownIds || []).length) return 'faceDown';
      return 'none';
    }

    function shActiveZoneCards(msg) {
      const zone = shZone(msg);
      if (zone === 'hand') return msg.myHand;
      if (zone === 'faceUp') return msg.myFaceUp;
      return [];
    }

    /** The thumb button: what the next move is. Pure, for tests. */
    function shCtaState(msg, selectedIds) {
      if (msg.phase === 'finished') return { label: tr('Back to lobby'), action: 'toLobby' };
      if (msg.phase === 'swap') {
        const ready = msg.swapConfirmed && msg.swapConfirmed[state.playerId];
        return ready ? { label: tr('Ready ✓ Tap to change'), action: 'unconfirmSwap', quiet: true } : { label: tr('Done swapping'), action: 'confirmSwap' };
      }
      if (!msg.isMyTurn) return { label: tr('Waiting for {name}…', { name: tcName(msg.currentPlayer, msg) }), disabled: true };
      const zone = shZone(msg);
      if (zone === 'faceDown') {
        return selectedIds.length ? { label: tr('Flip the blind card'), action: 'playFaceDown' } : { label: tr('Pick a face-down card'), disabled: true };
      }
      const cards = shActiveZoneCards(msg);
      const sel = cards.filter(c => selectedIds.includes(c.id));
      if (sel.length) {
        return { label: tr('Play {card}', { card: sel.length > 1 ? sel.length + '× ' + tcRankLabel(sel[0].rank) : tcCardShort(sel[0]) }), action: 'playCards',
          verb: tr('Play##card'), card: sel[0], count: sel.length };
      }
      const pileCount = msg.pileCount || 0;
      if (pileCount > 0 && !cards.some(c => canPlayCard(c.rank, msg.pileTopRank, pileCount))) {
        return { label: tr('Pick up the pile ({n})', { n: pileCount }), action: 'pickUpPile' };
      }
      return { label: tr('Tap cards to play'), disabled: true };
    }

    /** Status band: whose turn, in words. Pure, for tests. */
    function shStatusText(msg, zone, myTurn) {
      const order = msg.finishOrder || [];
      const place = order.indexOf(state.playerId);
      if (msg.phase === 'swap') {
        return (msg.swapConfirmed || {})[state.playerId] ? { text: tr('Ready! Waiting for the others') }
          : { text: tr('Swap cards'), meta: tr('2, 10 and A are strong'), mode: 'act' };
      }
      if (msg.phase === 'finished') {
        const rows = shEndState(msg).rows;
        return rows.some(r => r.me && r.mark) ? { text: '💩 ' + tr('You keep the palace') } : tcPhoneEndStatus(rows);
      }
      if (myTurn) return { text: tr('Your turn'), meta: zone === 'faceUp' ? tr('From your open cards') : zone === 'faceDown' ? tr('Flip a blind card') : '', mode: 'turn' };
      return { text: tr("{name}'s turn", { name: tcName(msg.currentPlayer, msg) }), meta: place >= 0 ? tr('You came {place}', { place: tcNth(place + 1) }) : '' };
    }

    /** The one line of rules on the table. Pure, for tests. */
    function shRuleText(msg) {
      if (msg.phase === 'finished') return '';
      if (msg.phase !== 'swap') return shRuleBannerText(msg.pileTopRank, msg.pileCount || 0);
      if (!(msg.players || []).some(p => p.playerId === state.playerId)) return tr('Soon the first card is played');
      if ((msg.swapConfirmed || {})[state.playerId]) return tr('Tap the button to change your mind');
      if (state.shSwapSelected.hand) return tr('Now tap the open card it replaces');
      if (state.shSwapSelected.faceUp) return tr('Now tap the hand card to put there');
      return tr('Tap a hand card, then the open card to swap');
    }

    /** What the last move did, told once: words on the table, a buzz for the big ones. */
    function shTellEvent(ev, msg) {
      const mine = ev.by === state.playerId;
      const actor = mine ? tr('You') : tcName(ev.by, msg);
      const n = tcNum(ev.count);
      if (ev.kind === 'burn') shShowBurn(ev, actor);
      else if (ev.kind === 'pickup') tcPhoneCall(shEl('shTable'), tr(n === 1 ? '{name} picked up {n} card' : '{name} picked up {n} cards', { name: actor, n }), mine ? '' : 'bad');
      else if (ev.kind === 'blind-miss') tcPhoneCall(shEl('shTable'), tr('{name} flipped {card} and picked up {n}', { name: actor, card: tcCardsShort(ev.cards), n }), 'bad');
      if (!mine && navigator.vibrate) {
        if (ev.kind === 'burn' || ev.kind === 'blind-miss') navigator.vibrate([40, 50, 80]);
        else if (ev.kind === 'pickup') navigator.vibrate(30);
      }
    }

    function shTellFinishes(ids, order, msg) {
      for (const id of ids) {
        const place = order.indexOf(id) + 1;
        const mine = id === state.playerId;
        tcPhoneCall(shEl('shTable'), mine ? '🏆 ' + tr('Out of cards: you came {place}!', { place: tcNth(place) }) : tr('{name} is out: {place}', { name: tcName(id, msg), place: tcNth(place) }), 'good');
        if (mine && navigator.vibrate) navigator.vibrate([40, 50, 80]);
      }
    }

    function renderShTable(msg, myTurn) {
      const pileCount = msg.pileCount || 0;
      const drawCount = msg.drawPileCount || 0;
      const hot = myTurn && state.shSelectedCards.length > 0;
      const over = msg.phase === 'finished';
      shEl('shMiddle').hidden = over;
      shEl('shEnd').hidden = !over;
      if (over) tcPhoneEnd(shEl('shEnd'), shEndState(msg));
      const preview = (msg.pilePreview && msg.pilePreview.length) ? msg.pilePreview : (msg.pileTop ? [msg.pileTop] : []);
      shEl('shDrawStack').innerHTML = renderTableStack(null, drawCount, { size: 'md', facedown: true, emptyLabel: tr('Empty') });
      shEl('shDrawCount').textContent = drawCount ? tr('{n} left', { n: drawCount }) : tr('No deck');
      shEl('shPileStack').innerHTML = renderMessyPile(preview, pileCount || preview.length, { size: 'md', emptyLabel: tr('Play here'), highlight: hot });
      shEl('shPileCount').textContent = pileCount ? tcCardWord(pileCount) : tr('Pile');
      shEl('shPileWell').classList.toggle('cp-hot', hot);
      const rule = shRuleText(msg);
      if (shEl('shRule').textContent !== rule) { shEl('shRule').textContent = rule; shEl('shRule').classList.remove('cp-nudge'); }
      shEl('shLog').innerHTML = msg.phase === 'play'
        ? renderMoveLog(state.shLog, { name: id => (id === state.playerId ? tr('You') : tcName(id, msg)), max: 1 }) : '';
    }

    /** The places, best first, who left, and who keeps the palace. Pure, for tests. */
    function shEndState(msg) {
      const order = msg.finishOrder || [];
      const players = msg.players || [], all = players.map(p => p.playerId);
      const winner = msg.winner || order[0];
      // Gone from the table without ever getting rid of the cards; whoever left last comes first.
      const left = all.filter(id => id !== winner && !order.includes(id) && (id === msg.surrenderedBy || (players.find(p => p.playerId === id) || {}).isOut))
        .sort((a, b) => (b === msg.surrenderedBy) - (a === msg.surrenderedBy));
      const places = [winner, ...order.filter(id => id !== winner)].filter(Boolean);
      // When the others left there is a winner, but nobody who lost.
      const loser = msg.surrenderedBy ? null : [msg.loser || all.find(id => !places.includes(id) && !left.includes(id))].find(id => id && id !== winner);
      const points = id => tcNum((msg.sessionPoints || {})[id]);
      const row = (id, o) => ({ name: tcAvatar(id) + (id === state.playerId ? tr('You') : tcName(id, msg)), me: id === state.playerId,
        note: points(id) ? '+' + tcPointWord(points(id)) : '', ...o });
      return {
        title: !winner ? tr('Game over') : winner === state.playerId ? tr('You win!') : tr('{name} wins!', { name: tcName(winner, msg) }),
        avatar: winner ? tcAvatar(winner) || '🙂' : '',
        rows: [...places.map((id, i) => row(id, { place: i + 1 })), ...(loser ? [row(loser, { mark: '💩' })] : []), ...left.map(id => row(id, { left: true }))],
      };
    }

    function renderShitheadState(msg) {
      state.shLastMsg = msg;
      tcFitScreen('shitheadSection');
      const section = shEl('shitheadSection');
      const zone = shZone(msg);
      const pileCount = msg.pileCount || 0;
      const myTurn = msg.phase === 'play' && !!msg.isMyTurn;

      // Keep only selections that are still in my active zone
      const validIds = new Set(zone === 'faceDown' ? (msg.myFaceDownIds || []) : shActiveZoneCards(msg).map(c => c.id));
      state.shSelectedCards = msg.phase === 'play' ? state.shSelectedCards.filter(id => validIds.has(id)) : [];

      const watching = tcWatching(section, (msg.players || []).map(p => p.playerId)) && msg.phase !== 'finished';
      const swapping = msg.phase === 'swap' && !watching && !(msg.swapConfirmed || {})[state.playerId];
      section.classList.toggle('cp-swap', msg.phase === 'swap');
      section.classList.toggle('cp-over', msg.phase === 'finished');
      if (msg.phase === 'finished') section.querySelector('.cp-call')?.remove();
      tcPhoneStatus(section, shEl('shStatus'), watching && msg.phase === 'swap' ? { text: tr('Everybody swaps cards') } : shStatusText(msg, zone, myTurn));
      tcBuzz('shWasTurn', myTurn);

      const ev = msg.lastEvent;
      const freshEvent = ev && ev.seq !== state.shSeenSeq;
      state.shLog = tcLogPush(state.shLog, ev, 6);
      state.shSeenSeq = ev ? ev.seq : null;
      renderShOtherPlayers(msg);
      renderShTable(msg, myTurn);

      // My table cards: open ones on the hidden ones. The zone I play from moves down to the hand.
      const faceUp = msg.myFaceUp || [];
      const fdIds = msg.myFaceDownIds || [];
      const inHand = msg.phase === 'play' && zone !== 'hand';
      const tableEl = shEl('shTableCards');
      tcPhoneOwn(tableEl, inHand ? [] : faceUp, inHand && zone === 'faceDown' ? 0 : fdIds.length, c => ({
        selected: swapping && state.shSwapSelected.faceUp === c.id,
        className: swapping && state.shSwapSelected.hand ? 'tc-swap-target' : '',
      }));
      attachHandGestures(tableEl, {
        onTap: id => { if (state.shLastMsg && state.shLastMsg.phase === 'swap') shSwapSelect('faceUp', id); },
      });
      const stacked = renderShTools(msg, zone, myTurn);
      tcPhoneFit(section);

      // The hand: whatever zone I play from
      const rackCards = msg.phase === 'swap' || zone === 'hand' ? (msg.myHand || []) : zone === 'faceUp' ? faceUp : [];
      const sortMode = state.shSortMode || 'rank';
      // "rank" in Palace: low to high, with the 2s and 10s (they play on anything) kept last.
      let ordered = orderHand(rackCards, sortMode === 'rank' ? 'palace' : sortMode, state.shOrder);
      const myHand = msg.myHand || [];
      const arrivals = tcTrackArrivals('sh', myHand, msg.phase === 'play' ? 'play' : null);
      let cardOpts = (c, group) => ({
        selected: (group || [c]).some(g => state.shSelectedCards.includes(g.id)),
        dim: myTurn && !canPlayCard(c.rank, msg.pileTopRank, pileCount),
        ...tcArrivalOpts(arrivals, c, group),
        // After a big pick-up nearly every card is new: marking them all says nothing.
        ...(arrivals.t.fresh.size > 6 ? { isNew: false } : {}),
      });
      if (msg.phase === 'swap') cardOpts = c => ({ selected: state.shSwapSelected.hand === c.id });
      if (msg.phase === 'play' && zone === 'faceDown') {
        ordered = fdIds.map(id => ({ id }));
        cardOpts = c => ({ facedown: true, selected: state.shSelectedCards.includes(c.id) });
      }
      const handEl = shEl('shHand');
      const place = (msg.finishOrder || []).indexOf(state.playerId);
      tcPhoneHand(handEl, ordered, {
        cardOpts, stack: stacked,
        emptyText: msg.phase === 'finished' ? tr('Game over') : place >= 0 ? '🏆 ' + tr('You came {place}. Enjoy the show!', { place: tcNth(place + 1) }) : tr('No cards left'),
        gestures: {
          onTap: id => shTapCard(id),
          onPlay: (id, flick) => shSwipePlay(id, flick),
          onReorder: (id, targetId) => {
            state.shOrder = tcMoveId(ordered.map(c => c.id), id, targetId);
            state.shSortMode = 'custom';
            renderShitheadState(state.shLastMsg);
          },
        },
      });
      tcMoment(section, [msg.phase, msg.currentPlayer, !!(msg.swapConfirmed || {})[state.playerId], myTurn && ev ? ev.seq : ''].join(), msg.phase !== 'play' || myTurn);
      tcSetCta('shCta', watching ? { label: tr(TC_WATCHING), disabled: true } : shCtaState(msg, state.shSelectedCards));

      // What just happened, on top of the picture that is now drawn
      const pileStack = shEl('shPileStack');
      if (freshEvent && ev.kind === 'play' && ev.by !== state.playerId) {
        const top = pileStack.querySelector('.tc-pile-top');
        if (top) top.classList.add('tc-land');
      }
      const finishOrder = msg.finishOrder || [];
      if (freshEvent && msg.phase === 'play' && state.shPrevPhase) shTellEvent(ev, msg);
      if (msg.phase === 'play' && state.shPrevPhase) shTellFinishes(finishOrder.slice(state.shPrevFinishCount || 0), finishOrder, msg);
      if (msg.phase === 'finished' && state.shPrevPhase !== 'finished' && navigator.vibrate) navigator.vibrate([40, 50, 80]);
      if (msg.phase === 'swap' && state.shPrevPhase !== 'swap') {
        tcPhoneDeal(section, shEl('shDrawStack'));
      }
      state.shPrevFinishCount = msg.phase === 'swap' ? 0 : finishOrder.length;
      state.shPrevPhase = msg.phase;

      const fromPile = ev && (ev.kind === 'pickup' || ev.kind === 'blind-miss');
      // A card drawn to replace the one I threw waits until that one has landed on the pile.
      tcLaunchArrivals(arrivals, myHand, fromPile ? pileStack : shEl('shDrawStack'), handEl, { delay: tcThrowsLandIn() });
    }

    /** Tools and extra moves beside my table cards. Returns whether same ranks are stacked. */
    function renderShTools(msg, zone, myTurn) {
      const sortMode = state.shSortMode || 'rank';
      tcPhoneTools({ sort: 'shSortBtn', layout: 'shLayoutBtn', colours: 'shColoursBtn' }, sortMode === 'custom' ? tr('Mine') : sortMode === 'suit' ? tr('Suit') : tr('Rank'));
      // A big hand (after a pickup) stacks same ranks: Palace plays them together anyway.
      const stackable = msg.phase === 'play' && zone === 'hand' && shHasStacks(msg.myHand);
      state.shStacked = stackable && !state.shSplitStacks;
      tcPhoneTool('shStackBtn', 'stack', state.shSplitStacks ? tr('Stack') : tr('Split##stack'), state.shSplitStacks ? tr('Stack same ranks') : tr('Show every card'));
      shEl('shStackBtn').hidden = !stackable;
      const pileCount = msg.pileCount || 0;
      const pickUp = shEl('shPickUpBtn');
      // When picking up is the only move, the main button says so already.
      pickUp.hidden = !myTurn || !pileCount || shCtaState(msg, state.shSelectedCards).action === 'pickUpPile';
      pickUp.textContent = tr('Pick up {n}', { n: pileCount });
      updateShSelectionAssistUI();
      return state.shStacked;
    }

    function shTapCard(id) {
      const msg = state.shLastMsg;
      if (!msg) return;
      if (msg.phase === 'swap') { shSwapSelect('hand', id); return; }
      if (msg.phase !== 'play') return;
      const handEl = document.getElementById('shHand');
      if (shZone(msg) === 'faceDown') {
        state.shSelectedCards = state.shSelectedCards.includes(id) ? [] : [id];
        renderShitheadState(msg);
        return;
      }
      const card = shActiveZoneCards(msg).find(c => c.id === id);
      if (!card) return;
      if (msg.isMyTurn && !canPlayCard(card.rank, msg.pileTopRank, msg.pileCount || 0)) {
        tcShake(handEl, id);
        tcPhoneNudge(shEl('shRule'));
        return;
      }
      if (state.shStacked) {
        // One tap takes the whole stack; a second tap puts it back.
        const group = shActiveZoneCards(msg).filter(c => c.rank === card.rank).map(c => c.id);
        const all = group.every(g => state.shSelectedCards.includes(g));
        state.shSelectedCards = all ? [] : group;
        renderShitheadState(msg);
        return;
      }
      if (state.shSelectedCards.includes(id)) {
        // A second tap only deselects: a quick double tap must never play a card by accident.
        state.shSelectedCards = state.shSelectedCards.filter(x => x !== id);
      } else {
        const first = shActiveZoneCards(msg).find(c => c.id === state.shSelectedCards[0]);
        state.shSelectedCards = first && first.rank === card.rank ? [...state.shSelectedCards, id] : [id];
      }
      renderShitheadState(msg);
    }

    function shSwipePlay(id, flick) {
      if (shLock.pending()) return;
      const msg = state.shLastMsg;
      if (!msg || msg.phase !== 'play' || !msg.isMyTurn) { shTapCard(id); return; }
      if (shZone(msg) === 'faceDown') { shPlayFaceDown(id, flick); return; }
      const cards = shActiveZoneCards(msg);
      const card = cards.find(c => c.id === id);
      if (!card) return;
      if (!canPlayCard(card.rank, msg.pileTopRank, msg.pileCount || 0)) {
        tcShake(shEl('shHand'), id);
        tcPhoneNudge(shEl('shRule'));
        return;
      }
      const sameRank = state.shStacked
        ? cards.filter(c => c.rank === card.rank).map(c => c.id)
        : cards.filter(c => state.shSelectedCards.includes(c.id) && c.rank === card.rank).map(c => c.id);
      state.shSelectedCards = sameRank.includes(id) ? sameRank : [...sameRank, id];
      playSelectedCards(flick);
    }

    function shTapPile() {
      const msg = state.shLastMsg;
      if (!msg || !msg.isMyTurn || !state.shSelectedCards.length) return;
      if (shZone(msg) === 'faceDown') shPlayFaceDown(state.shSelectedCards[0]);
      else playSelectedCards();
    }

    function shCtaAction() {
      const action = document.getElementById('shCta').dataset.action;
      if (action === 'confirmSwap') confirmShSwap();
      else if (action === 'unconfirmSwap') unconfirmShSwap();
      else if (action === 'playCards') playSelectedCards();
      else if (action === 'playFaceDown') shPlayFaceDown(state.shSelectedCards[0]);
      else if (action === 'pickUpPile') pickUpPile();
      else if (action === 'toLobby') returnToLobby();
    }

    function shToggleLayout() {
      tcSetLayout(tcLayout() === 'fan' ? 'rack' : 'fan');
      if (state.shLastMsg) renderShitheadState(state.shLastMsg);
    }

    function shSetSort(mode) {
      state.shSortMode = mode;
      state.shOrder = null;
      if (state.shLastMsg) renderShitheadState(state.shLastMsg);
    }

    function shCycleSort() {
      if (state.shSortMode === 'custom') { shSetSort('rank'); return; }
      shSetSort(state.shSortMode === 'rank' || !state.shSortMode ? 'suit' : 'rank');
    }

    /** Stack same ranks once the hand no longer fits two rows of six. Pure, for tests. */
    function shHasStacks(cards) {
      if (!cards || cards.length <= 12) return false;
      return new Set(cards.map(c => c.rank)).size < cards.length;
    }

    function shToggleStacks() {
      state.shSplitStacks = !state.shSplitStacks;
      if (state.shLastMsg) renderShitheadState(state.shLastMsg);
    }

    function shSwapSelect(source, cardId) {
      if (state.shLastMsg && state.shLastMsg.swapConfirmed && state.shLastMsg.swapConfirmed[state.playerId]) return;
      if (source === 'hand') {
        state.shSwapSelected.hand = state.shSwapSelected.hand === cardId ? null : cardId;
      } else {
        state.shSwapSelected.faceUp = state.shSwapSelected.faceUp === cardId ? null : cardId;
      }
      if (state.shSwapSelected.hand && state.shSwapSelected.faceUp) {
        send({ type: 'GAME_ACTION', action: { type: 'swapCard', handCardId: state.shSwapSelected.hand, faceUpCardId: state.shSwapSelected.faceUp } });
        state.shSwapSelected = { hand: null, faceUp: null };
      }
      if (state.shLastMsg) renderShitheadState(state.shLastMsg);
    }

    function confirmShSwap() {
      if (shLock.pending()) return;
      state.shSwapSelected = { hand: null, faceUp: null };
      send({ type: 'GAME_ACTION', action: { type: 'confirmSwap' } });
      shLock.sent();
    }

    function unconfirmShSwap() {
      if (shLock.pending()) return;
      send({ type: 'GAME_ACTION', action: { type: 'unconfirmSwap' } });
      shLock.sent();
    }

    function updateShSelectionAssistUI() {
      const msg = state.shLastMsg;
      const assist = document.getElementById('shAssist');
      if (!msg || !assist) return;
      assist.innerHTML = '';
      if (msg.phase !== 'play' || !msg.isMyTurn || !state.shSelectedCards.length) return;
      const cards = shActiveZoneCards(msg);
      const first = cards.find(c => c.id === state.shSelectedCards[0]);
      if (!first) return;
      const same = cards.filter(c => c.rank === first.rank);
      if (same.length > 1 && state.shSelectedCards.length < same.length) {
        assist.innerHTML = '<button type="button" class="tc-btn tc-active" onclick="shSelectAllRank(' + tcNum(first.rank) + ')">' +
          tr('All {cards}', { cards: same.length + ' × ' + escapeHtml(tcRankLabel(first.rank)) }) + '</button>';
      }
    }

    function shSelectAllRank(rank) {
      const msg = state.shLastMsg;
      if (!msg) return;
      state.shSelectedCards = shActiveZoneCards(msg).filter(c => c.rank === Number(rank)).map(c => c.id);
      renderShitheadState(msg);
    }

    // A tap-to-play throws like a gentle flick, so the TV animation always runs.
    const SH_TAP_FLICK = { vx: 0, vy: -2.4 };

    /** Send the cards flying off the top of the phone now; the server's answer follows. */
    function shThrowCards(ids, flick) {
      const msg = state.shLastMsg;
      const handEl = document.getElementById('shHand');
      const known = msg ? shActiveZoneCards(msg) : [];
      ids.forEach((cid, i) => {
        const el = handEl.querySelector('[data-card-id="' + (window.CSS && CSS.escape ? CSS.escape(cid) : cid) + '"]');
        if (!el) return;
        const rect = (i === 0 && flick && flick.rect) ? flick.rect : el.getBoundingClientRect();
        const card = known.find(c => c.id === cid) || null;
        if (card) tcThrowToPile(card, rect, document.getElementById('shPileStack'), flick || SH_TAP_FLICK, i, i < ids.length - 1);
        el.style.visibility = 'hidden';
      });
    }

    function shFlickPayload(flick) {
      const f = flick || SH_TAP_FLICK;
      return { vx: f.vx || 0, vy: f.vy || 0 };
    }

    function playSelectedCards(flick) {
      if (state.shSelectedCards.length === 0 || shLock.pending()) return;
      const ids = [...state.shSelectedCards];
      shThrowCards(ids, flick);
      send({ type: 'GAME_ACTION', action: { type: 'playCards', cardIds: ids, flick: shFlickPayload(flick) } });
      shLock.sent();
      state.shSelectedCards = [];
    }

    function shPlayFaceDown(cardId, flick) {
      if (!cardId || shLock.pending()) return;
      state.shSelectedCards = [];
      const el = document.querySelector('#shHand [data-card-id="' + (window.CSS && CSS.escape ? CSS.escape(cardId) : cardId) + '"]');
      if (el) {
        // The blind card flies to the pile face down; the server's answer turns it over there.
        tcThrowToPile({ id: cardId }, el.getBoundingClientRect(), document.getElementById('shPileStack'), flick || SH_TAP_FLICK, 0);
        el.style.visibility = 'hidden';
      }
      send({ type: 'GAME_ACTION', action: { type: 'playFaceDown', cardId: cardId, flick: shFlickPayload(flick) } });
      shLock.sent();
    }

    function pickUpPile() {
      if (shLock.pending()) return;
      state.shSelectedCards = [];
      send({ type: 'GAME_ACTION', action: { type: 'pickUpPile' } });
      shLock.sent();
    }

    function renderShOtherPlayers(msg) {
      const finish = msg.finishOrder || [];
      tcPhoneSeats(shEl('shOpps'), (msg.players || []).filter(p => p.playerId !== state.playerId).map(p => {
        const place = finish.indexOf(p.playerId);
        const out = p.isOut || place >= 0;
        const up = p.faceUp || [];
        return {
          name: tcName(p.playerId, msg), avatar: tcAvatar(p.playerId), out,
          value: out ? '' : tcNum(p.handCount), cards: true,
          turn: msg.phase === 'play' && p.playerId === msg.currentPlayer,
          tag: msg.phase === 'swap' ? ((msg.swapConfirmed || {})[p.playerId] ? tr('✓ ready') : '') : out ? (place >= 0 ? tr('Out: {place}', { place: tcNth(place + 1) }) : tr('Left##table')) : '',
          // Hidden cards only come into play when the open ones are gone, so one row says it all.
          chips: up.length ? up : Array(Math.min(3, tcNum(p.faceDownCount))).fill(null), ranksOnly: true,
        };
      }));
    }

    function setShDecks(n) {
      setGameOption({ decks: n });
    }

    function shRedraw() {
      if (state.shLastMsg) renderShitheadState(state.shLastMsg);
    }

    SH.registerGame('shithead', {
      section: 'shitheadSection',
      ownEnding: true,
      render(msg) {
        shLock.answered();
        renderShitheadState(msg);
        tcReleaseThrows(document.getElementById('shPileStack'));
      },
      redraw: shRedraw,
      reset() {
        shLock.answered();
        delete tcArrivals.sh;   // a new game deals: nothing in it is a card I just took
        Object.assign(state, { shPrevPhase: null, shLog: [], shSelectedCards: [], shSwapSelected: { hand: null, faceUp: null } });
      },
      lobbyOptions(config) {
        return '<div class="grid grid-cols-3 gap-2">' + [1, 2, 4].map(n =>
          '<button onclick="setShDecks(' + n + ')" class="p-2.5 rounded-xl border-2 text-xs font-extrabold transition ' +
          ((config.decks || 1) === n ? 'bg-sky-50 border-sky-500 text-sky-900 shadow-sm' : 'bg-white/90 border-sky-200 text-slate-700') + '">' +
          tr(n > 1 ? '{n} decks' : '{n} deck', { n }) + '<br><span class="font-normal text-[10px] opacity-75">' + tcCardWord(52 * n) + '</span></button>'
        ).join('') + '</div>';
      },
    });
    if (SH.aliasGame) SH.aliasGame('card-palace', 'shithead');
