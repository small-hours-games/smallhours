// Texas Hold'em on the phone: the shared card phone with my two cards, and Fold, Raise and
// Check or Call always in the same places.

    Object.assign(state, {
      thHideCards: false,
      thPeekingHold: false,
      thConfirmAction: null,   // 'fold' or 'allin': tapped once, waits for the second tap
      thConfirmTimer: null,
      thRaiseTo: null,
      thRaising: false,        // the amount panel is open
      thRaisingAt: 0,          // since when
      thTurnKey: null,
      thWaitUntil: 0,          // the TV is still turning the last cards: do not tell who won before it does
    });

    const thEl = id => document.getElementById(id);

    // A move is on its way: nothing more can be tapped until the server has answered. A slow answer
    // usually means a line that died unnoticed, so look at it (a reconnect sends the move again).
    const thLock = tcMoveLock(() => thRedraw());
    function thRedraw() { if (state.thLastMsg) renderHoldemState(state.thLastMsg); }

    function thSend(type, payload) {
      if (thLock.pending()) return;
      thClearConfirm();
      state.thRaising = false;
      send({ type: 'GAME_ACTION', action: { type, ...(payload || {}) } });
      thLock.sent();
      thRedraw();
    }

    function thClearConfirm() {
      clearTimeout(state.thConfirmTimer);
      state.thConfirmTimer = null;
      state.thConfirmAction = null;
    }

    /** Folding and betting everything take two taps. */
    function thArmOrSend(kind, sendType, payload) {
      if (state.thConfirmAction === kind) {
        thSend(sendType, payload);
        return;
      }
      thClearConfirm();
      state.thConfirmAction = kind;
      state.thConfirmTimer = setTimeout(() => {
        state.thConfirmAction = null;
        thRedraw();
      }, 2500);
      if (state.thLastMsg) thRenderControls(state.thLastMsg);
    }

    /* ---------- My cards, hidden from the neighbours when I want ---------- */
    function thTogglePin() {
      state.thHideCards = !state.thHideCards;
      state.thPeekingHold = false;
      if (state.thLastMsg) thRenderHole(state.thLastMsg);
    }

    function thPeekStart(e) {
      if (!state.thHideCards) return;
      e.preventDefault();
      // The cards are drawn again under the finger, so the box itself follows it until it lifts.
      if (e.currentTarget && e.currentTarget.setPointerCapture) e.currentTarget.setPointerCapture(e.pointerId);
      state.thPeekingHold = true;
      if (state.thLastMsg) thRenderHole(state.thLastMsg);
    }

    function thPeekEnd() {
      if (!state.thPeekingHold) return;
      state.thPeekingHold = false;
      if (state.thLastMsg) thRenderHole(state.thLastMsg);
    }

    function thRenderHole(msg) {
      const hole = msg.myHand || [];
      const el = thEl('thHoleCards');
      const hidden = state.thHideCards && !state.thPeekingHold;
      const show = thShown(msg);
      const best = show && show.bestCards && show.bestCards[state.playerId];
      const mine = show && (show.winners || []).some(w => w.playerId === state.playerId);
      const cs = getComputedStyle(el);
      const plan = tcHandPlan(2, el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight), el.clientHeight, { fan: false, max: 175, maxRows: 1 });
      const html = renderHandRack(hole, {
        plan,
        emptyText: (msg.surrendered || {})[state.playerId] ? 'You left the table' : 'You are out of chips. Enjoy the show!',
        cardOpts: c => ({
          facedown: hidden,
          dim: !!(msg.folded || {})[state.playerId] || (!hidden && !!best && mine && !best.includes(c.id)),
          className: !hidden && mine && best && best.includes(c.id) ? 'th-lit' : '',
          dataId: '',
        }),
      });
      if (el._thHtml !== html) { el._thHtml = html; el.innerHTML = html; }
      el.classList.toggle('th-hidden', state.thHideCards);
      thEl('thPeekBtn').hidden = !hole.length;
      thEl('thPeekBtn').textContent = state.thHideCards ? 'Show' : 'Hide';
      thEl('thPeekBtn').setAttribute('aria-label', state.thHideCards ? 'Show my cards' : 'Hide my cards');
    }

    /* ---------- Raising ---------- */
    function thClampRaise(to, msg) {
      const minTo = msg.myMinRaiseTo || 0;
      const allInTo = msg.myMaxBetTo || minTo;
      if (to > allInTo - 5) return allInTo;
      return Math.max(minTo, Math.min(allInTo, Math.round(to / 10) * 10));
    }

    function thCanRaise(msg) { return !!msg.isMyTurn && tcNum(msg.myMaxBetTo) > tcNum(msg.currentBet); }

    /** The quick amounts: smallest, half the pot, the pot, everything. */
    function thPresets(msg) {
      const min = msg.myMinRaiseTo;
      const all = msg.myMaxBetTo;
      const list = [{ label: 'Min', to: min }];
      const half = thClampRaise((msg.pot || 0) * 0.5 + msg.currentBet, msg);
      const pot = thClampRaise((msg.pot || 0) + msg.currentBet, msg);
      if (half > min && half < all) list.push({ label: '\u00bd pot', to: half });
      if (pot > half && pot < all) list.push({ label: 'Pot', to: pot });
      if (all > min) list.push({ label: 'All in', to: all });
      return list;
    }

    function thOpenRaise(open) {
      thClearConfirm();
      state.thRaising = open;
      state.thRaisingAt = Date.now();
      thRedraw();
    }

    function thRaiseTap() {
      const msg = state.thLastMsg;
      if (!msg || !thCanRaise(msg) || thLock.pending()) return;
      if (!state.thRaising) { thOpenRaise(true); return; }
      if (Date.now() - state.thRaisingAt < TC_TAP_SETTLE_MS) return;   // a double tap opens the panel, it does not bet
      const to = thClampRaise(state.thRaiseTo != null ? state.thRaiseTo : msg.myMinRaiseTo, msg);
      if (to >= msg.myMaxBetTo) thArmOrSend('allin', 'raise', { to: msg.myMaxBetTo });
      else thSend('raise', { to });
    }

    /* ---------- What the buttons say. Pure, for tests ---------- */
    function thRaiseLabel(msg) {
      const verb = tcNum(msg.currentBet) ? 'Raise' : 'Bet';
      if (!state.thRaising) return verb;
      const to = tcNum(state.thRaiseTo);
      if (to >= tcNum(msg.myMaxBetTo)) return state.thConfirmAction === 'allin' ? 'Tap again: all in ' + to : 'All in ' + to;
      return verb + (tcNum(msg.currentBet) ? ' to ' : ' ') + to;
    }

    /** Nobody left to play against, or the last hand: the next tap shows the ending. */
    function thLastHand(msg) {
      const chips = msg.chips || {};
      return tcNum(msg.handNumber) >= tcNum(msg.maxHands || Infinity) || Object.keys(chips).filter(id => tcNum(chips[id]) > 0 && !(msg.surrendered || {})[id]).length < 2;
    }

    function thCtaState(msg) {
      if (msg.phase === 'finished') return { label: 'Back to lobby', action: 'toLobby' };
      if (msg.phase === 'showdown') {
        if (thWaiting()) return { label: 'Look at the TV', disabled: true };
        const total = tcNum(msg.nextReadyTotal);
        const count = tcNum(msg.nextReadyCount) + ' of ' + total;
        const plays = (msg.activePlayers || []).includes(state.playerId) && !(msg.surrendered || {})[state.playerId];
        const next = thLastHand(msg) ? 'See who won' : 'Next hand';
        if (total && !plays) return { label: next === 'Next hand' ? 'Next hand soon' : 'The end comes soon', disabled: true };
        if ((msg.nextReady || {})[state.playerId]) return { label: 'Ready \u2713 ' + count + ' \u00b7 Tap to undo', action: 'readyNextHand', quiet: true };
        return { label: total > 1 ? next + ' (' + count + ' ready)' : next, action: 'readyNextHand' };
      }
      if (!msg.isMyTurn) return { label: msg.turn ? 'Waiting for ' + tcName(msg.turn, msg) + '\u2026' : 'Wait\u2026', disabled: true };
      if (msg.myCanCheck) return { label: 'Check', action: 'check' };
      const chips = tcNum((msg.chips || {})[state.playerId]);
      const call = Math.min(tcNum(msg.myToCall), chips);
      return { label: 'Call ' + call + (call === chips ? ' \u00b7 all in' : ''), action: 'call' };
    }

    function thCtaAction() {
      const action = thEl('thCta').dataset.action;
      if (action === 'toLobby') returnToLobby();
      else if (action) thSend(action);
    }

    function thRenderControls(msg) {
      const betting = msg.phase !== 'showdown' && msg.phase !== 'finished';
      const locked = thLock.pending();
      const canRaise = thCanRaise(msg) && !locked;
      if (!canRaise) state.thRaising = false;
      if (canRaise && (state.thRaiseTo == null || state.thRaiseTo < msg.myMinRaiseTo || state.thRaiseTo > msg.myMaxBetTo)) state.thRaiseTo = msg.myMinRaiseTo;
      const watching = tcWatching(thEl('holdemSection'), msg.players || Object.keys(msg.chips || {}));
      thEl('thMore').hidden = !betting || watching;
      thEl('thBet').hidden = !state.thRaising;
      thEl('thCancelBtn').hidden = !state.thRaising;
      thEl('holdemSection').classList.toggle('th-raising', state.thRaising);
      const slider = thEl('thBet').querySelector('.cp-slider');
      if (slider) slider.hidden = !state.thRaising;   // card-phone.css gives the panel room while it is there
      if (state.thRaising) {
        tcPhoneBet(thEl('thBet'), {
          value: state.thRaiseTo, min: msg.myMinRaiseTo, max: msg.myMaxBetTo, step: 20, notch: 10, slider: true,
          label: tcNum(msg.currentBet) ? 'Raise to' : 'Your bet', chips: thPresets(msg),
          onChange(v) {
            thClearConfirm();
            state.thRaiseTo = thClampRaise(v, state.thLastMsg);
            thEl('thRaiseBtn').textContent = thRaiseLabel(state.thLastMsg);
            thEl('thRaiseBtn').classList.remove('th-sure');
          },
        });
      }
      const raise = thEl('thRaiseBtn');
      raise.textContent = thRaiseLabel(msg);
      raise.disabled = !canRaise;
      raise.classList.toggle('th-open', state.thRaising);
      raise.classList.toggle('th-sure', state.thConfirmAction === 'allin');
      const sure = state.thConfirmAction === 'fold';
      tcPhoneSecond('thFoldBtn', betting && !watching ? { label: sure ? 'Tap again to fold' : 'Fold', kind: 'warn', disabled: !msg.isMyTurn || locked } : null);
      thEl('thFoldBtn').classList.toggle('th-sure', sure);
      const cta = watching && msg.phase !== 'finished' ? { label: TC_WATCHING, disabled: true } : thCtaState(msg);
      tcMoment(thEl('holdemSection'), [msg.handNumber, msg.phase, msg.turn, msg.currentBet, !!(msg.nextReady || {})[state.playerId]].join(), !!msg.isMyTurn || !betting);
      tcSetCta('thCta', locked ? { label: cta.label, disabled: true } : cta);
    }

    /* ---------- The table ---------- */
    function thWaiting() { return Date.now() < state.thWaitUntil; }
    /** The end of a hand, once it may be told. */
    function thShown(msg) { return msg.phase === 'showdown' && !thWaiting() ? msg.showdown : null; }

    /** How long the TV needs to turn the cards (the same steps as in tv.js). */
    function thTvMs(had) {
      let ms = 1260 + 900 + (had < 5 ? 150 : 250);
      for (let n = had; n < 5; n = n < 3 ? 3 : n + 1) ms += n < 3 ? 1350 : 1000;
      return ms;
    }

    /** What each one really won: chips nobody could match only go back. */
    function thWonBy(show) {
      const won = {};
      ((show && show.winners) || []).forEach(w => {
        const back = (show.pots || []).filter(p => p.back && p.winners.includes(w.playerId)).reduce((sum, p) => sum + tcNum(p.amount), 0);
        if (tcNum(w.amount) > back) won[w.playerId] = tcNum(w.amount) - back;
      });
      return won;
    }

    function thWho(id, msg) { return id === state.playerId ? 'You' : tcName(id, msg); }

    function thStatusOf(msg) {
      const meta = 'Hand ' + tcNum(msg.handNumber) + ' of ' + tcNum(msg.maxHands);
      const me = state.playerId;
      if (msg.phase === 'finished') return tcPhoneEndStatus(thEndRows(msg));
      if (msg.phase === 'showdown') {
        if (thWaiting()) return { text: 'Cards on the table', meta };
        const won = thWonBy(msg.showdown);
        if (won[me]) return { text: '\u{1F3C6} You win ' + won[me], meta, mode: 'act' };
        const ids = Object.keys(won).sort((a, b) => won[b] - won[a]);
        return { text: ids.length === 1 ? tcName(ids[0], msg) + ' wins' + (tcName(ids[0], msg).length < 13 ? ' ' + won[ids[0]] : '') : ids.length ? ids.length + ' winners' : 'The chips go back', meta };
      }
      if (msg.isMyTurn) return { text: 'Your turn', meta, mode: 'turn' };
      if ((msg.folded || {})[me]) return { text: 'You folded', meta };
      if ((msg.allIn || {})[me]) return { text: 'You are all in', meta };
      return { text: tcName(msg.turn, msg) + "'s turn", meta };
    }

    /** One line on the table: what the last one did, or how the hand was won. What it costs me stands on the button. */
    function thRuleOf(msg) {
      const show = msg.showdown || {};
      const me = state.playerId;
      if (msg.phase === 'finished') return '';
      if (msg.phase === 'showdown') {
        if (thWaiting()) return 'Who has the best five cards?';
        if (show.reason === 'fold') return 'Everybody else folded';
        const won = thWonBy(show);
        const words = show.handWords || {};
        const lines = Object.keys(won).map(id => (Object.keys(won).length > 1 ? thWho(id, msg) + ' +' + won[id] + ': ' : '') + (words[id] || ''));
        if (words[me] && !won[me]) lines.push('You: ' + words[me] + (Object.keys(won).some(id => words[id] === words[me]) ? ', but lower cards' : ''));
        return lines.join('\n');
      }
      // Never empty: the shared cards would change size with it.
      const last = msg.lastAction || {};
      const did = { fold: 'folded', check: 'checked', call: 'called ' + tcNum(last.amount), raise: 'raised to ' + tcNum(last.amount), 'all-in': 'went all in' }[last.type];
      return did ? thWho(last.playerId, msg) + ' ' + did : msg.phase === 'preflop' ? 'The first bets are in' : 'No bet yet';
    }

    /** What stands under a name: the last word of this round, or the hand at the end. */
    function thTagOf(id, msg, won) {
      if ((msg.surrendered || {})[id]) return 'Left';
      if (!(msg.activePlayers || []).includes(id)) return 'Out';
      if ((msg.folded || {})[id]) return 'Folded';
      if (won[id]) return '+' + won[id];
      if (msg.phase === 'showdown') return '';
      if ((msg.allIn || {})[id]) return 'All in';
      const bet = tcNum((msg.streetBets || {})[id]);
      const last = msg.lastAction && msg.lastAction.playerId === id ? msg.lastAction.type : '';
      if (last === 'check') return 'Check';
      if (!bet) return '';
      if (last) return (last === 'raise' ? 'Raise ' : 'Call ') + bet;
      return (msg.phase === 'preflop' && bet <= 20 && id === msg.sbId ? 'Small ' : msg.phase === 'preflop' && bet <= 20 && id === msg.bbId ? 'Big ' : '') + bet;
    }

    /** Chips as they were before the pot was paid out, while the TV has not told it. */
    function thChipsOf(id, msg) {
      const paid = msg.phase === 'showdown' && thWaiting() ? ((msg.showdown.winners || []).find(w => w.playerId === id) || {}).amount : 0;
      return tcNum((msg.chips || {})[id]) - tcNum(paid);
    }

    function thRenderTable(msg) {
      const show = thShown(msg);
      const won = thWonBy(show);
      const open = msg.phase === 'showdown' && !(thWaiting() && state.thHad < 5 && Date.now() < state.thOpenAt) ? (msg.showdown || {}).revealedHands || {} : {};
      tcPhoneSeats(thEl('thSeats'), (msg.players || []).filter(id => id !== state.playerId).map(id => ({
        name: tcName(id, msg), avatar: tcAvatar(id), value: thChipsOf(id, msg),
        mark: msg.dealerId === id ? 'D' : '',
        turn: msg.turn === id || !!won[id],
        out: !!(msg.folded || {})[id] || !!(msg.surrendered || {})[id] || !(msg.activePlayers || []).includes(id),
        tag: thTagOf(id, msg, won), chips: open[id] || [], ranksOnly: msg.players.length > 5,   // no room for the suits
      })));
      const pots = msg.phase === 'showdown' ? [msg.pot] : msg.pots || [msg.pot];
      thEl('thPot').innerHTML = (pots.length > 1 ? 'Main pot' : 'Pot') + ' <b>' + tcNum(pots[0]) + '</b>' +
        (pots.length > 1 ? ' Side <b>' + pots.slice(1).reduce((sum, p) => sum + tcNum(p), 0) + '</b>' : '');
      const board = thEl('thBoard');
      const cards = (msg.board || []).slice(0, thWaiting() && !show ? state.thHad : 5);
      tcPhoneBoard(board, cards, { slots: 5 });
      const main = show && show.reason === 'showdown' ? (((show.pots || [])[0] || {}).winners || []) : [];
      const best = main.flatMap(id => (show.bestCards || {})[id] || []);
      cards.forEach((c, i) => {
        board.children[i].classList.toggle('th-lit', best.includes(c.id));
        board.children[i].classList.toggle('tc-dim', best.length > 0 && !best.includes(c.id));
      });
      thEl('thRule').textContent = thRuleOf(msg);
    }

    /** The last table: most chips first, whoever left last. */
    function thEndRows(msg) {
      const chips = msg.chips || msg.scores || {};
      const left = id => id !== msg.winner && (!!(msg.surrendered || {})[id] || id === msg.surrenderedBy);
      const order = Object.keys(chips).sort((a, b) => (b === msg.winner) - (a === msg.winner) || left(a) - left(b) || (b === msg.surrenderedBy) - (a === msg.surrenderedBy) || chips[b] - chips[a]);
      // The same number of chips is the same place.
      const place = id => (id === msg.winner ? 1 : 1 + order.findIndex((o, at) => at > 0 && chips[o] === chips[id]));
      return order.map(id => ({ place: place(id), left: left(id), name: tcAvatar(id) + thWho(id, msg), note: tcNum(chips[id]) + ' chips', me: id === state.playerId }));
    }
    function thRenderEnd(msg) {
      tcPhoneEnd(thEl('thEnd'), {
        title: msg.winner === state.playerId ? 'You win!' : msg.winner ? tcName(msg.winner, msg) + ' wins!' : 'Game over',
        avatar: tcAvatar(msg.winner),
        rows: thEndRows(msg),
      });
    }

    function renderHoldemState(msg) {
      const prev = state.thLastMsg;
      const over = msg.phase === 'finished';
      const me = state.playerId;
      const section = thEl('holdemSection');
      const turnKey = msg.handNumber + ':' + msg.phase + ':' + msg.turn + ':' + (msg.currentBet || 0);
      if (state.thTurnKey !== turnKey) {
        state.thTurnKey = turnKey;
        thClearConfirm();
        state.thRaiseTo = null;
        state.thRaising = false;
      }
      const newHand = !over && (!prev || prev.handNumber !== msg.handNumber);
      if (prev && prev !== msg && msg.phase === 'showdown' && (newHand || prev.phase !== 'showdown') && (msg.showdown || {}).reason === 'showdown') {
        state.thHad = newHand ? 0 : (prev.board || []).length;
        const ms = thTvMs(state.thHad) + (newHand ? 1500 : 0);
        state.thWaitUntil = Date.now() + ms;
        state.thOpenAt = Date.now() + 1300;
        clearTimeout(state.thWaitTimer);
        clearTimeout(state.thOpenTimer);
        state.thOpenTimer = setTimeout(thRedraw, 1350);
        state.thWaitTimer = setTimeout(() => {
          thRedraw();
          if (navigator.vibrate && thWonBy((state.thLastMsg || {}).showdown)[me]) navigator.vibrate([40, 50, 80]);
        }, ms + 30);
      } else if (msg.phase !== 'showdown') state.thWaitUntil = 0;
      state.thLastMsg = msg;

      tcFitScreen('holdemSection');
      section.classList.toggle('cp-over', over);
      tcPhoneStatus(section, thEl('thStatus'), thStatusOf(msg));
      tcBuzz('thWasTurn', !!msg.isMyTurn);
      ['thPot', 'thBoard'].forEach(id => { thEl(id).hidden = over; });
      thEl('thEnd').hidden = !over;
      if (over) thRenderEnd(msg); else thRenderTable(msg);
      const role = msg.dealerId === me ? 'you deal' : msg.sbId === me ? 'small blind' : msg.bbId === me ? 'big blind' : '';
      const mine = tcNum((msg.streetBets || {})[me]);
      thEl('thChips').innerHTML = 'Your chips' + (role && !over ? ' \u00b7 ' + role : '') + '<b>' + thChipsOf(me, msg) +
        (mine && msg.phase !== 'showdown' ? '<small>' + mine + ' in front of you</small>' : '') + '</b>';
      tcPhoneTool('thColoursBtn', 'colours', 'Suits', 'Four-colour suits');
      tcSyncColoursBtn('thColoursBtn');
      thRenderControls(msg);
      if (over) return;
      tcPhoneFit(section);
      thRenderHole(msg);
      if (newHand && prev && msg.phase !== 'showdown') tcPhoneDeal(section, thEl('thBoard'));
    }

    SH.registerGame('texas-holdem', {
      section: 'holdemSection',
      ownEnding: true,
      render(msg) {
        thLock.answered();
        // The end is sent twice, the second time without the table.
        renderHoldemState(msg.phase === 'finished' ? Object.assign({}, state.thLastMsg, msg) : msg);
      },
      redraw: thRedraw,
      reset() {
        thClearConfirm();
        thLock.answered();
        clearTimeout(state.thWaitTimer);
        clearTimeout(state.thOpenTimer);
        Object.assign(state, { thHideCards: false, thPeekingHold: false, thRaiseTo: null, thRaising: false, thTurnKey: null, thLastMsg: null, thWaitUntil: 0 });
      },
    });
    if (SH.aliasGame) SH.aliasGame('card-texas-holdem', 'texas-holdem');
