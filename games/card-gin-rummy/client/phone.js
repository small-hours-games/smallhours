// Gin Rummy on the phone.

    state.grSelectedCard = null;

    const grEl = id => document.getElementById(id);

    // A move is on its way: no second one until the server has answered. A slow answer often means
    // a dead line, so we check it, and a reconnect sends the move again (player.html).
    // After a knock the TV lays both hands open first: a tap too soon would sweep them away unseen.
    const GR_COUNT_MS = 3400;

    const grLock = tcMoveLock(() => grRedraw());
    function grSend(action) {
      if (grLock.pending()) return false;
      state.grSelectedCard = null;
      send({ type: 'GAME_ACTION', action });
      grLock.sent();
      return true;
    }

    function grOpponentId(msg) {
      return Object.keys(msg.cumulative || {}).find(id => id !== state.playerId) || null;
    }

    function grTarget(msg) { return tcNum(msg.targetScore) || 100; }
    function grPoints(cards) { return (cards || []).reduce((s, c) => s + Math.min(10, tcNum(c.rank)), 0); }
    function grPointWord(n) { return n + (n === 1 ? ' point' : ' points'); }
    function grIsDiscard(msg) { return !!msg.isMyTurn && msg.phase === 'drawing' && msg.turnPhase === 'discard'; }
    function grIsDraw(msg) { return !!msg.isMyTurn && (msg.phase === 'drawing' || msg.phase === 'first_turn_draw') && msg.turnPhase === 'draw'; }
    function grTargetReached(msg) { return Object.values(msg.cumulative || {}).some(n => tcNum(n) >= grTarget(msg)); }

    /** The main button: what the next move is. Pure, for tests. left: seconds until the next hand. */
    function grCtaState(msg, selectedId, left) {
      if (msg.phase === 'scoring') return { label: (grTargetReached(msg) ? tr('See who won') : tr('Next hand')) + (left != null ? ' (' + Math.ceil(left) + ' s)' : ''), action: 'nextHand' };
      if (msg.phase === 'finished') return { label: tr('Back to lobby'), action: 'toLobby' };
      if (!msg.isMyTurn) return { label: tr('Waiting for {name}…', { name: tcName(grOpponentId(msg), msg) }), disabled: true };
      if (msg.phase === 'first_turn') return { label: tr('Take {card}', { card: tcCardShort(msg.discardTop) }), action: 'takeUpcard', verb: tr('Take'), card: msg.discardTop };
      if (msg.turnPhase === 'draw') return { label: tr('Take from the deck'), action: 'drawStock' };
      const card = (msg.myHand || []).find(c => c.id === selectedId);
      if (card && selectedId === msg.lastDrawnCardId) return { label: tr('You just took this one'), disabled: true };
      if (card) return { label: tr('Throw away {card}', { card: tcCardShort(card) }), action: 'discard', verb: tr('Throw away'), card };
      if (msg.canKnock && msg.myDeadwoodValue === 0) return { label: tr('Gin!'), action: 'knock-gin' };
      return { label: tr('Pick a card to throw away'), disabled: true };
    }

    /** The quieter button beside it: pass, or knock. Pure, for tests. */
    function grSecondState(msg, selectedId) {
      if (msg.phase === 'first_turn' && msg.isMyTurn) return { label: tr('Pass##turn'), action: 'declineUpcard' };
      if (!grIsDiscard(msg) || !msg.canKnock) return null;
      if (msg.myDeadwoodValue === 0) return selectedId ? { label: tr('Gin!'), action: 'knock' } : null;
      return { label: tr('Knock ({n})', { n: tcNum(msg.myDeadwoodValue) }), action: 'knock' };
    }

    /** Status band: whose turn, in words. Pure, for tests. */
    function grStatusText(msg) {
      const n = tcNum(msg.handNumber || 1), hand = tr('Hand {n}', { n });
      if (msg.phase === 'finished') return tcPhoneEndStatus(grEndRows(msg));
      if (msg.phase === 'scoring') return { text: tr('Hand {n} is over', { n }), meta: tr('First to {n}', { n: grTarget(msg) }) };
      if (!msg.isMyTurn) return { text: tr("{name}'s turn", { name: tcName(msg.currentPlayer || grOpponentId(msg), msg) }), meta: hand };
      const meta = msg.phase === 'first_turn' ? tr('Take it or pass') : msg.turnPhase === 'draw' ? tr('Take a card') : tr('Throw one away');
      return { text: tr('Your turn'), meta, mode: 'turn' };
    }

    /** One move in plain words. Pure, for tests. */
    function grMoveText(ev, msg) {
      const who = ev.by === state.playerId ? tr('You') : tcName(ev.by, msg);
      const card = tcCardShort((ev.cards || [])[0]);
      switch (ev.kind) {
        case 'gr-draw-stock': return tr('{name} took a card from the deck', { name: who });
        case 'gr-draw-discard': case 'gr-take-upcard': return tr('{name} took {card} from the pile', { name: who, card });
        case 'gr-discard': return tr('{name} threw away {card}', { name: who, card });
        case 'gr-decline-upcard': return tr('{name} passed', { name: who });
        default: return '';
      }
    }

    /** The one line on the table: what I can do, or what the other one just did. Pure, for tests. */
    function grRuleText(msg) {
      const ev = msg.lastEvent;
      const last = ev && ev.by !== state.playerId ? grMoveText(ev, msg) : '';
      if (!msg.isMyTurn) return last || (msg.phase === 'first_turn' ? tr('{name} may take the open card', { name: tcName(msg.currentPlayer || grOpponentId(msg), msg) }) : tr('Knock with 10 points or less left over'));
      if (msg.phase === 'first_turn') return (last ? last + '. ' : '') + tr('Do you want the open card?');
      if (msg.phase === 'first_turn_draw') return tr('Both passed: take one from the deck or the pile');
      if (msg.turnPhase === 'draw') return last || tr('Take one from the deck or the pile');
      if (msg.canKnock) return msg.myDeadwoodValue === 0 ? tr('Every card fits: you have gin!') : tr('You can knock, or throw a card away');
      return tr('Tap a card, or swipe it up');
    }

    /** The other one, or both for somebody who only watches. */
    function grRenderSeats(msg, playing) {
      const counts = msg.playerCardCounts || {};
      tcPhoneSeats(grEl('grSeats'), Object.keys(msg.cumulative || {}).filter(id => id !== state.playerId).map(id => {
        const won = tcNum((msg.boxes || {})[id]);
        return {
          name: tcName(id, msg), avatar: tcAvatar(id), value: tcNum(counts[id] != null ? counts[id] : msg.opponentCardCount), cards: true,
          turn: playing && (msg.currentPlayer ? msg.currentPlayer === id : !msg.isMyTurn),
          tag: tr('{n} of {total}', { n: tcNum(msg.cumulative[id]), total: grTarget(msg) }) + (won ? ' · ' + tr('{n} won', { n: won }) : ''),
        };
      }));
    }

    function grRenderTable(msg, playing) {
      const stock = tcNum(msg.stockCount);
      const count = msg.discardCount != null ? tcNum(msg.discardCount) : (msg.discardTop ? 1 : 0);
      const preview = msg.discardPreview && msg.discardPreview.length ? msg.discardPreview : (msg.discardTop ? [msg.discardTop] : []);
      const canStock = grIsDraw(msg) && stock > 0;
      const canDiscard = !!msg.discardTop && (grIsDraw(msg) || (!!msg.isMyTurn && msg.phase === 'first_turn'));
      const canDrop = grIsDiscard(msg) && !!state.grSelectedCard && state.grSelectedCard !== msg.lastDrawnCardId;
      grEl('grMiddle').hidden = !playing;
      grEl('grStockStack').innerHTML = renderTableStack(null, stock, { size: 'md', facedown: true, emptyLabel: tr('Empty') });
      grEl('grStockCount').textContent = tr('{n} left', { n: stock });
      grEl('grDiscardStack').innerHTML = renderMessyPile(preview, count, { size: 'md', emptyLabel: tr('Empty') });
      grEl('grDiscardCount').textContent = tcCardWord(count);
      grEl('grDiscardWell').classList.toggle('cp-hot', canDrop);
      // Off turn a button is out of sight but keeps its room, so the piles stand still.
      grEl('grTakeStockBtn').disabled = !canStock;
      grEl('grTakeDiscardBtn').disabled = !canDiscard;
      if (canDiscard) grEl('grTakeDiscardBtn').textContent = tr('Take {card}', { card: tcCardShort(msg.discardTop) });
      const rule = playing ? grRuleText(msg) : '';
      if (grEl('grRule').textContent !== rule) { grEl('grRule').textContent = rule; grEl('grRule').classList.remove('cp-nudge'); }
    }

    /** Buzz when the other one does something big. */
    function grTellEvent(ev) {
      if (ev.by === state.playerId || !navigator.vibrate) return;
      if (/^gr-(knock|gin|big-gin|undercut)$/.test(ev.kind)) navigator.vibrate([40, 50, 80]);
      else if (ev.kind === 'gr-draw-discard' || ev.kind === 'gr-take-upcard') navigator.vibrate(25);
    }

    function grSecondsLeft() {
      return state.grNextAt == null ? null : Math.max(0, (state.grNextAt - performance.now()) / 1000);
    }

    /** The two buttons. Between hands they count down, so this also runs by itself. */
    function grButtons() {
      const msg = state.grLastMsg;
      clearTimeout(state.grTick);
      if (!msg) return;
      const wait = msg.phase === 'scoring' && state.grCountUntil ? state.grCountUntil - performance.now() : 0;
      const watching = msg.phase !== 'finished' && !(state.playerId in (msg.cumulative || {}));
      tcMoment(grEl('ginRummySection'), [msg.handNumber, msg.phase, msg.turnPhase, !!msg.isMyTurn].join(), !!msg.isMyTurn || msg.phase === 'scoring' || msg.phase === 'finished');
      tcSetCta('grCta', watching ? { label: tr(TC_WATCHING), disabled: true } : wait > 0 ? { label: tr('Counting the cards…'), disabled: true } : grCtaState(msg, state.grSelectedCard, grSecondsLeft()));
      tcPhoneSecond('grSecond', grSecondState(msg, state.grSelectedCard));
      if (msg.phase === 'scoring' && (wait > 0 || state.grNextAt != null)) state.grTick = setTimeout(grButtons, wait > 0 ? Math.min(wait + 20, 500) : 500);
    }

    function renderGinRummyState(msg) {
      state.grLastMsg = msg;
      tcFitScreen('ginRummySection');
      const section = grEl('ginRummySection');
      const playing = msg.phase !== 'scoring' && msg.phase !== 'finished';
      const myTurn = playing && !!msg.isMyTurn;
      const hand = msg.myHand || [];
      if (!grIsDiscard(msg) || !hand.some(c => c.id === state.grSelectedCard)) state.grSelectedCard = null;

      section.classList.toggle('cp-over', !playing);
      tcWatching(section, Object.keys(msg.cumulative || {}));
      tcPhoneStatus(section, grEl('grStatus'), grStatusText(msg));
      tcBuzz('grWasTurn', myTurn);
      const ev = msg.lastEvent;
      const freshEvent = !!ev && ev.seq !== state.grSeenSeq;
      state.grLog = tcLogPush(state.grLog, ev, 3);
      state.grSeenSeq = ev ? ev.seq : null;
      if (freshEvent && state.grPrevPhase) grTellEvent(ev);

      grRenderSeats(msg, playing);
      grRenderTable(msg, playing);
      grEl('grSheet').hidden = msg.phase !== 'scoring';
      grEl('grEnd').hidden = msg.phase !== 'finished';
      if (msg.phase === 'scoring') grEl('grSheet').innerHTML = grSheetHtml(msg);
      if (msg.phase === 'finished') grRenderEnd(msg);

      // Tools, what is left over, my points
      const melds = msg.myMelds || [];
      const sortMode = state.grSortMode || 'melds';
      tcPhoneTools({ sort: 'grSortBtn', layout: 'grLayoutBtn', colours: 'grColoursBtn' }, { custom: tr('Mine'), suit: tr('Suit'), rank: tr('Rank') }[sortMode] || tr('Sets'));
      const loose = tcNum(msg.myDeadwoodValue);
      grEl('grLoose').innerHTML = tr('Left over') + '<b' + (loose <= 10 ? ' class="gin-low"' : '') + '>' + loose + '</b>';
      const won = tcNum((msg.boxes || {})[state.playerId]);
      grEl('grScore').innerHTML = (tr('You') + (won ? ' · ' + tr('{n} won', { n: won }) : '')) + '<b>' + tcNum((msg.cumulative || {})[state.playerId]) + '<small> ' + tr('of {total}', { total: grTarget(msg) }) + '</small></b>';
      tcPhoneSecond('grSecond', grSecondState(msg, state.grSelectedCard));
      if (playing) grRenderHand(msg, section, hand, melds, sortMode);
      else state.grPrevStock = null;

      // Between hands: the time left, and a moment to look before the button works
      if (msg.phase === 'scoring') {
        if (state.grPrevPhase && state.grPrevPhase !== 'scoring') state.grCountUntil = performance.now() + (msg.knocker ? GR_COUNT_MS : 1200);
        if (msg.timeLeft != null) state.grNextAt = performance.now() + msg.timeLeft * 1000;
        delete msg.timeLeft;   // a redraw must not start the clock again
      } else { state.grCountUntil = 0; state.grNextAt = null; }
      grButtons();
      state.grPrevPhase = msg.phase;
    }

    function grRenderHand(msg, section, hand, melds, sortMode) {
      tcPhoneFit(section);
      const ordered = orderHand(hand, sortMode, state.grOrder, melds);
      const meldOpts = tcPhoneMelds(ordered, melds);
      const handEl = grEl('grHand');
      const newHand = state.grHandNo !== msg.handNumber;
      state.grHandNo = msg.handNumber;
      const arrivals = tcTrackArrivals('gr', hand, msg.handNumber || 1);
      const fromStock = state.grPrevStock != null && msg.stockCount < state.grPrevStock;
      state.grPrevStock = msg.stockCount;
      tcPhoneHand(handEl, ordered, {
        cardOpts: c => {
          const meld = meldOpts(c), arrival = tcArrivalOpts(arrivals, c);
          return {
            ...meld, selected: state.grSelectedCard === c.id,
            isNew: arrival.isNew || msg.lastDrawnCardId === c.id,
            className: [meld.className, arrival.className].filter(Boolean).join(' '),
          };
        },
        gestures: {
          onTap: id => grSelectCard(id),
          onPlay: (id, flick) => grSwipeDiscard(id, flick),
          onReorder: (id, targetId) => {
            state.grOrder = tcMoveId(ordered.map(c => c.id), id, targetId);
            state.grSortMode = 'custom';
            renderGinRummyState(state.grLastMsg);
          },
        },
      });
      const ev = msg.lastEvent;
      if (ev && ev.kind === 'gr-discard' && ev.by !== state.playerId && ev.seq !== state.grLandedSeq) {
        const top = grEl('grDiscardStack').querySelector('.tc-pile-top');
        if (top) top.classList.add('tc-land');
      }
      state.grLandedSeq = ev ? ev.seq : null;
      if (newHand && !ev) tcPhoneDeal(section, grEl('grStockStack'));
      tcLaunchArrivals(arrivals, hand, grEl(fromStock ? 'grStockStack' : 'grDiscardStack'), handEl);
    }

    function grSelectCard(id) {
      const msg = state.grLastMsg;
      if (!msg) return;
      state.grSelectedCard = state.grSelectedCard === id ? null : id;
      renderGinRummyState(msg);
    }

    function grRefuse(id) {
      tcShake(grEl('grHand'), id);
      grEl('grRule').textContent = tr('You just took that card: throw away another');
      tcPhoneNudge(grEl('grRule'));
    }

    function grSwipeDiscard(id, flick) {
      const msg = state.grLastMsg;
      if (!msg || !grIsDiscard(msg)) { grSelectCard(id); return; }
      if (id === msg.lastDrawnCardId) { grRefuse(id); return; }
      if (grLock.pending()) return;
      state.grSelectedCard = id;
      grDiscard(flick);
    }

    function grTapStack(source) {
      const msg = state.grLastMsg;
      if (!msg || !msg.isMyTurn) return;
      if (msg.phase === 'first_turn' && source === 'discard') { grAction('takeUpcard'); return; }
      if (grIsDraw(msg)) {
        if (source === 'stock' && tcNum(msg.stockCount) > 0) grDraw('stock');
        else if (source === 'discard' && msg.discardTop) grDraw('discard');
        return;
      }
      if (source === 'discard' && grIsDiscard(msg) && state.grSelectedCard) {
        if (state.grSelectedCard === msg.lastDrawnCardId) { grRefuse(state.grSelectedCard); return; }
        grDiscard();
      }
    }

    function grCtaAction() {
      const action = grEl('grCta').dataset.action;
      if (action === 'takeUpcard' || action === 'nextHand') grAction(action);
      else if (action === 'knock-gin') grAction('knock');
      else if (action === 'drawStock') grDraw('stock');
      else if (action === 'discard') grDiscard();
      else if (action === 'toLobby') returnToLobby();
    }

    function grSetSortMode(mode) {
      state.grSortMode = mode;
      state.grOrder = null;
      grRedraw();
    }

    function grCycleSort() {
      const order = ['melds', 'rank', 'suit'];
      grSetSortMode(order[(order.indexOf(state.grSortMode || 'melds') + 1) % order.length]);
    }

    function grToggleLayout() {
      tcSetLayout(tcLayout() === 'fan' ? 'rack' : 'fan');
      grRedraw();
    }

    function grDraw(source) {
      grSend({ type: 'draw', source });
    }

    /** The card flies to the phone's own pile now; the server's answer follows. */
    function grDiscard(flick) {
      const cardId = state.grSelectedCard;
      if (!cardId || grLock.pending()) return;
      const el = tcHandCard(grEl('grHand'), cardId);
      const card = ((state.grLastMsg || {}).myHand || []).find(c => c.id === cardId);
      if (el && card) {
        tcThrowToPile(card, (flick && flick.rect) || el.getBoundingClientRect(), grEl('grDiscardStack'), flick || { vx: 0, vy: -2.4 }, 0);
        el.style.visibility = 'hidden';
      }
      grSend({ type: 'discard', cardId });
    }

    function grAction(actionType) {
      if (actionType) grSend({ type: actionType });
    }

    /** One player's open hand: sets, runs, cards given to the other, and what is left over. */
    function grOpenHtml(title, melds, left, extra, extraWords) {
      const group = (cards, words, cls) => '<div class="gin-group' + (cls ? ' ' + cls : '') + '"><div>' + cards.map(c => renderTableCard(c, { size: 'sm', dataId: '' })).join('') + '</div><small>' + escapeHtml(words) + '</small></div>';
      const rest = (left || []).slice().sort((a, b) => a.rank - b.rank);
      return '<section><h4>' + escapeHtml(title) + '</h4><div class="gin-groups">' +
        (melds || []).map(m => group(m.cards || [], m.type === 'run' ? tr('Run##cards') : tr('Set##cards'), m.type === 'run' ? 'gin-run' : 'gin-set')).join('') +
        ((extra || []).length ? group(extra, extraWords, 'gin-extra') : '') +
        (rest.length ? group(rest, tr('Left over: {points}', { points: grPointWord(grPoints(rest)) }), 'gin-left') : '<small>' + tr('Nothing left over') + '</small>') + '</div></section>';
    }

    /** Between two hands: who got how many points, and why. Pure, for tests. */
    function grSheetHtml(msg) {
      const hr = msg.handResult || {}, me = state.playerId;
      const name = id => (id === me ? tr('You') : tcName(id, msg));
      const oppId = Object.keys(msg.cumulative || {}).find(id => id !== msg.knocker);
      const kind = hr.type === 'cancelled' ? tr('The deck ran out')
        : hr.type === 'gin' || hr.type === 'bigGin' ? (msg.knocker === me ? tr('You have gin!') : tr('{name} has gin!', { name: name(msg.knocker) }))
        : hr.type === 'undercut' ? tr('{name} knocked too early: {other} had as little or less', { name: name(msg.knocker), other: oppId === me ? tr('you') : name(oppId) })
        : tr('{name} knocked', { name: name(msg.knocker) });
      const title = hr.winner ? tr(hr.winner === me ? '{name} get {points}' : '{name} gets {points}', { name: name(hr.winner), points: grPointWord(tcNum(hr.points)) }) : tr('No points this hand');
      let html = '<p class="gin-kind">' + escapeHtml(kind) + '</p><p class="gin-title' + (hr.winner === me ? ' gin-good' : '') + '">' + escapeHtml(title) + '</p>';
      if (msg.knocker) {
        const to = msg.knocker === me ? tr('Added to yours') : tr("Added to {name}'s", { name: name(msg.knocker) });
        const mine = grOpenHtml(name(msg.knocker), msg.knockerMelds, msg.knockerDeadwood);
        const other = grOpenHtml(name(oppId), msg.opponentMelds, msg.opponentDeadwood, msg.opponentLayoffs, to);
        html += '<div class="gin-hands">' + (msg.knocker === me ? mine + other : other + mine) + '</div>';
      }
      return html + '<div class="gin-totals">' + Object.keys(msg.cumulative || {}).sort((a, b) => (b === me) - (a === me)).map(id =>
        '<span>' + escapeHtml(name(id)) + ' <b>' + tcNum(msg.cumulative[id]) + '</b></span>').join('') + '<span>' + tr('First to {n}', { n: grTarget(msg) }) + '</span></div>';
    }

    function grEndRows(msg) {
      const me = state.playerId;
      const totals = msg.finalScores || msg.scores || msg.cumulative || {};
      return Object.keys(totals).sort((a, b) => (b === msg.winner) - (a === msg.winner) || totals[b] - totals[a])
        .map((id, i) => ({ place: i + 1, left: id === msg.surrenderedBy, name: tcAvatar(id) + (id === me ? tr('You') : tcName(id, msg)), me: id === me, note: grPointWord(tcNum(totals[id])) }));
    }
    function grRenderEnd(msg) {
      const me = state.playerId;
      const award = tcNum((msg.sessionPoints || {})[me]);
      tcPhoneEnd(grEl('grEnd'), {
        title: msg.winner === me ? tr('You win!') : tr('{name} wins!', { name: tcName(msg.winner, msg) }),
        avatar: tcAvatar(msg.winner) || '🙂',
        rows: grEndRows(msg),
        foot: [msg.finalScores ? tr('With 20 for each hand won and {n} for the win', { n: Object.values(msg.cumulative || {}).some(n => !tcNum(n)) ? 200 : 100 }) : '',
          award ? tr('+{n} for you in the lobby', { n: award }) : ''].filter(Boolean).join(' · '),
      });
    }

    function setGrHandTimer(sec) {
      setGameOption({ handTimeLimitSec: sec });
    }

    function grRedraw() {
      if (state.grLastMsg) renderGinRummyState(state.grLastMsg);
    }

    SH.registerGame('gin-rummy', {
      section: 'ginRummySection',
      ownEnding: true,
      render(msg) {
        grLock.answered();
        renderGinRummyState(msg);
        tcReleaseThrows(grEl('grDiscardStack'));
      },
      redraw: grRedraw,
      reset() {
        grLock.answered();
        clearTimeout(state.grTick);
        delete tcArrivals.gr;   // a new game deals: nothing in it is a card I just took
        Object.assign(state, { grSelectedCard: null, grLog: [], grSeenSeq: null, grLastMsg: null, grPrevPhase: null, grHandNo: null, grPrevStock: null, grNextAt: null, grCountUntil: 0 });
      },
      lobbyOptions(config) {
        const cur = config.handTimeLimitSec || 0;
        const opts = [
          { sec: 0, label: tr('No limit'), sub: tr('Tap for next hand') },
          { sec: 20, label: tr('{n} sec', { n: 20 }), sub: tr('Between hands') },
          { sec: 10, label: tr('{n} sec', { n: 10 }), sub: tr('Between hands') },
        ];
        return '<div class="text-[11px] font-bold text-slate-600 mb-1">' + tr('Time limit between hands') + '</div><div class="grid grid-cols-3 gap-2">' + opts.map(o =>
          '<button onclick="setGrHandTimer(' + o.sec + ')" class="p-2 rounded-xl border-2 text-xs font-extrabold transition ' +
          (cur === o.sec ? 'bg-sky-50 border-sky-500 text-sky-900 shadow-sm' : 'bg-white/90 border-sky-200 text-slate-700') + '">' +
          o.label + '<br><span class="font-normal text-[10px] opacity-75">' + o.sub + '</span></button>'
        ).join('') + '</div>';
      },
    });
    if (SH.aliasGame) SH.aliasGame('card-gin-rummy', 'gin-rummy');
