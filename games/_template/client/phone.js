// The phone screen, on the shared card phone: layout in public/css/card-phone.css, helpers
// (tcPhone*) in public/js/table-cards-phone.js, cards and gestures in public/js/table-cards.js.

    state.exSelected = null;
    const exEl = id => document.getElementById(id);
    const exLock = tcMoveLock(() => exRedraw());   // one move at a time, until the server answers

    function exRedraw() { if (state.exLastMsg) renderExampleState(state.exLastMsg); }

    function renderExampleState(msg) {
      if (!msg.myHand) return;                     // the end is sent twice, the second time without the table
      state.exLastMsg = msg;
      const section = exEl('exampleSection');
      tcFitScreen('exampleSection');
      const over = msg.phase === 'finished', myTurn = !over && !!msg.isMyTurn;
      const hand = orderHand(msg.myHand, 'suit');
      if (!hand.some(c => c.id === state.exSelected)) state.exSelected = null;
      tcPhoneStatus(section, exEl('exStatus'), {
        text: over ? (msg.winner === state.playerId ? '🏆 You won!' : tcName(msg.winner, msg) + ' won') : myTurn ? 'Your turn' : tcName(msg.turn, msg) + "'s turn",
        mode: myTurn ? 'turn' : '',
      });
      tcPhoneSeats(exEl('exSeats'), Object.keys(msg.handCounts).filter(id => id !== state.playerId).map(id => ({
        name: tcName(id, msg), avatar: tcAvatar(id), value: msg.handCounts[id], cards: true, turn: !over && id === msg.turn,
      })));
      exEl('exDeck').innerHTML = renderTableStack(null, tcNum(msg.deckCount), { facedown: true, emptyLabel: 'Empty' });
      exEl('exDeckCount').textContent = tcNum(msg.deckCount) ? tcNum(msg.deckCount) + ' left' : 'No deck';
      exEl('exTop').innerHTML = renderTableCard(msg.top, { dataId: '', className: 'tc-pile-top' });
      exEl('exCount').innerHTML = 'Your cards<b>' + hand.length + '</b>';

      // Measured last: the hand and the pile get the room that is left.
      tcPhoneFit(section);
      tcPhoneHand(exEl('exHand'), hand, {
        cardOpts: c => ({ selected: state.exSelected === c.id }),
        emptyText: ' ',
        gestures: { onTap: id => { state.exSelected = state.exSelected === id ? null : id; exRedraw(); }, onPlay: id => exSend('play', { cardId: id }) },
      });
      const picked = hand.find(c => c.id === state.exSelected);
      tcSetCta('exCta', over ? { label: 'Game over', disabled: true }
        : !myTurn ? { label: 'Waiting for ' + tcName(msg.turn, msg) + '…', disabled: true }
        : picked ? { label: 'Play ' + tcCardShort(picked), verb: 'Play', card: picked }
        : { label: 'Draw a card' });
    }

    function exSend(type, payload) {
      if (exLock.pending()) return;
      state.exSelected = null;
      send({ type: 'GAME_ACTION', action: { type, ...payload } });
      exLock.sent();
    }

    function exCtaAction() {
      if (state.exSelected) exSend('play', { cardId: state.exSelected });
      else exSend('draw');
    }

    SH.registerGame('_template', {
      section: 'exampleSection',
      render(msg) { exLock.answered(); renderExampleState(msg); },
      redraw() { exRedraw(); },   // local repaint (rotation, resize): must not release the move lock
      reset() { exLock.answered(); state.exSelected = null; state.exLastMsg = null; },
    });
