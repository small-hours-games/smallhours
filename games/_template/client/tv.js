// The TV screen, on the shared card table: SH.cardTable (guide at the top of public/js/card-table.js).
// It only ever gets the shared view: no hands. The table keeps its elements between messages, so
// change it through its functions and never with innerHTML.

    var EX_TABLE = {
      color: '#38bdf8',
      seat: n => ({ w: 330, h: 200, max: n === 2 ? 1.3 : 1.1, min: 0.7 }),
      mid: { w: 460, h: 330, min: 0.8, max: 1.4 },
      centre: 'pile',
      places: { deck: { size: 150, lay: 'deck' }, pile: { size: 230, lay: 'pile' } },
    };
    var exLast = null, exResumed = false, exOver = false;

    function renderExample(msg) {
      const t = SH.cardTable(document.getElementById('gameContent'), EX_TABLE);
      const first = t.game !== '_template';
      if (first) { t.game = '_template'; exLast = null; exOver = false; }
      const cards = id => tcNum((msg.handCounts || {})[id]);
      if (msg.handCounts) {                               // the end is sent twice, the second time without the table
        const thrown = exLast && msg.top.id !== exLast.top.id ? exLast.turn : null;
        const drew = exLast && msg.deckCount < exLast.deckCount ? exLast.turn : null;
        if (thrown || drew) t.hurry();
        const from = thrown && t.rect('seat:' + thrown + ':hand');   // read before the hand is drawn without the card
        const made = t.seats(Object.keys(msg.handCounts).map(id => ({
          id, turn: msg.phase === 'play' && id === msg.turn, value: cards(id) + (cards(id) === 1 ? ' card' : ' cards'),
          marks: cards(id) === 1 ? [{ text: 'Last card!', kind: 'hot' }] : [],
          groups: [{ id: 'hand', where: 'table', lay: 'fan', size: 84, cards: Math.min(14, cards(id)), max: 3.5, step: 0.5 }],
        })));
        t.place('deck', { cards: Math.min(6, Math.ceil(tcNum(msg.deckCount) / 5)), count: tcNum(msg.deckCount) || null });
        const pile = t.place('pile', { cards: [{ key: msg.top.id, card: msg.top }] });
        if (from && pile && pile.fresh.length) t.due(t.fly(pile.fresh[0], from, { flip: true }), () => audio.play('place'));
        if (drew) { const h = made[drew].hand; t.fly(h.all[h.all.length - 1], 'deck'); audio.play('draw'); }
        t.say(msg.phase === 'play' ? SH.cardTableName(msg.turn) + '’s turn' : '');
        t.rule(msg.phase === 'play' ? 'Same suit or same number' : '');
        if (first && !exResumed) t.start('deck');
        exLast = msg;
      }
      if (msg.phase === 'finished' && !exOver) {
        exOver = true;
        const last = (exLast || {}).handCounts || {};
        const rest = Object.keys(last).filter(id => id !== msg.winner).sort((a, b) => last[a] - last[b]);
        t.later(700, () => t.finish({ id: msg.winner, title: SH.cardTableName(msg.winner) + ' wins!',
          places: rest.map((id, i) => ({ id, label: SH.cardTableNth(i + 2) })) }));
      }
    }

    SH.registerGame('_template', {
      immersive: true,
      onEnter(msg) { exResumed = !!(msg && msg.resume); },   // the TV came back in the middle: nothing is dealt again
      render: renderExample,
      onLeave: SH.cardTableLeave,
    });
