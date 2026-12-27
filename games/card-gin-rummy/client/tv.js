// Gin Rummy on the TV: the shared card table (SH.cardTable, public/js/card-table.js). Two hands
// facing each other with the deck and the pile between them. When a hand is over both lie open
// beside their names, and the points are counted in the middle.

    var grOpen = false;      // the hands lie open and the points stand in the middle
    var grFit = { size: 112, rows: 3 };   // how large the open cards can be, and in how many rows
    var grLast = null;       // the last view we drew
    var grSeenSeq = null;
    var grLog = [];
    var grOver = false;
    var grResumed = false;   // the TV came back in the middle of a game: nothing is dealt again
    var grStep = 0;          // goes up with every message, so what an older one planned is dropped

    const GR_OPEN_W = 540;   // an open hand: room for two sets side by side
    const GR_ROOM = GR_OPEN_W - 28;   // the cards step in, because the table's corners are round (style.css)

    /** Height of an open hand: the name, the rows, and the words above what is left over. */
    function grOpenH(size, rows) { return 116 + rows * (size * 1.42 + 16); }

    var GR_TABLE = {
      color: '#fb7185',
      seat: () => (grOpen ? { w: GR_OPEN_W, h: grOpenH(grFit.size, grFit.rows), max: 1, min: 0.7 }
        : { w: 408, h: 296, max: 1.3, min: 0.7 }),
      mid: () => (grOpen ? { w: 380, h: 300, max: 1, min: 0.7, head: 130, foot: 86, core: 380 }
        : { w: 446, h: 290, max: 1.4, min: 0.9, head: 150, foot: 132, core: 470 }),
      places: {
        deck: { size: 194, lay: 'deck' },
        pile: { size: 194, lay: 'pile' },
        sum: {},
        history: { at: 'foot' },
      },
    };

    const grName = SH.cardTableName;
    var grKnockTold = false;   // what a knock means is said the first time
    function grPoints(cards) {
      return (cards || []).reduce((s, c) => s + Math.min(10, tcNum(c.rank)), 0);
    }
    function grTarget(msg) { return tcNum(msg.targetScore) || 100; }
    function grPointWord(n) { return tcPointWord(n); }

    /** The cards the other player could add to the knocker's sets and runs, each with the one it joins. */
    function grJoin(melds, extra) {
      const out = (melds || []).map(m => ({ type: m.type, cards: m.cards.slice() }));
      let left = (extra || []).slice();
      for (let more = true; more && left.length;) {
        more = false;
        left = left.filter(c => {
          const m = out.find(x => (x.type === 'set' ? x.cards.length < 4 && x.cards[0].rank === c.rank
            : x.cards[0].suit === c.suit && x.cards.some(y => Math.abs(y.rank - c.rank) === 1)));
          if (!m) return true;
          m.cards.push(c);
          more = true;
          return false;
        });
      }
      return out;
    }

    /** An open hand as groups on the cloth: sets and runs first, what is left over last. */
    function grOpenGroups(melds, dead, lit) {
      const size = grFit.size;
      const groups = (melds || []).map((m, i) => ({
        id: 'm' + i, where: 'table', lay: 'row', size, step: 0.42, max: GR_ROOM / size,
        cards: m.cards.slice().sort((a, b) => a.rank - b.rank)
          .map(c => ({ key: String(c.id), card: c, meld: m.type === 'run' ? 'run' : 'set', lit: lit.includes(c.id) })),
      }));
      if ((dead || []).length) {
        groups.push({ id: 'dead', where: 'table', lay: 'row', size, step: 0.42, max: GR_ROOM / size,
          cards: dead.slice().sort((a, b) => a.rank - b.rank).map(c => ({ key: String(c.id), card: c, low: true })) });
      }
      return groups;
    }

    /** The largest cards that let both hands lie open; sets go side by side where they fit (as style.css lays them). */
    function grFitOpen(hands) {
      const wide = n => 1 + 0.42 * (n - 1);
      for (let size = 136; ; size -= 4) {
        const room = GR_ROOM / size;
        const rows = Math.max(...hands.map(h => {
          let n = h.dead.length ? 1 : 0, used = 99;
          h.melds.forEach(m => {
            const w = wide(m.cards.length);
            if (used + 0.15 + w > room) { n++; used = w; } else used += 0.15 + w;
          });
          return n;
        }), 2);
        const widest = Math.max(...hands.map(h => Math.max(wide(Math.min(9, h.dead.length)), ...h.melds.map(m => wide(m.cards.length)))));
        if (size <= 72 || (widest <= room && grOpenH(size, rows) <= 712)) return { size, rows };
      }
    }

    /** Both hands at the end. joined: the extra cards lie with the knocker's (first they are still at home). */
    function grHands(msg, joined) {
      const extra = msg.opponentLayoffs || [];
      const mine = joined ? grJoin(msg.knockerMelds, extra) : msg.knockerMelds || [];
      const ids = extra.map(c => c.id);
      return {
        knocker: grOpenGroups(mine, msg.knockerDeadwood, joined ? ids : []),
        other: grOpenGroups(msg.opponentMelds, (msg.opponentDeadwood || []).concat(joined ? [] : extra), []),
      };
    }

    /** before: the points of this hand are not counted yet. */
    function grSeats(msg, turn, hands, before) {
      const cum = msg.cumulative, hr = msg.handResult || {}, over = msg.phase === 'scoring' || msg.phase === 'finished';
      return Object.keys(cum).map(id => {
        const won = tcNum((msg.boxes || {})[id]);
        const marks = [];
        if (hands && id === msg.knocker) marks.push(hr.type === 'gin' || hr.type === 'bigGin' ? { text: tr('Gin!'), kind: 'good' } : { text: tr('Knocked') });
        else if (won && !hands) marks.push({ text: tr(won === 1 ? '{n} hand won' : '{n} hands won', { n: won }) });
        return {
          id, marks, turn: id === turn, value: tr('{n} of {total}', { n: tcNum(cum[id]) - (before && hr.winner === id ? tcNum(hr.points) : 0), total: grTarget(msg) }),
          pose: over && hr.winner ? (hr.winner === id ? { mood: 'calm', arm: 1, boost: 0.7 } : { mood: 'worried', arm: 0 }) : { mood: 'calm', arm: id === turn ? 0.35 : 0 },
          groups: hands ? (id === msg.knocker ? hands.knocker : hands.other)
            : [{ id: 'hand', where: 'table', lay: 'fan', size: 124, max: 3.05, cards: Math.min(11, tcNum((msg.playerCardCounts || {})[id])) }],
        };
      });
    }

    /** What is left over stands in words at its cards. */
    function grLabels(t, msg, joined) {
      Object.keys(msg.cumulative).forEach(id => {
        const box = t.seat(id)?.groups.dead;
        const cards = id === msg.knocker ? msg.knockerDeadwood : (msg.opponentDeadwood || []).concat(joined ? [] : msg.opponentLayoffs || []);
        if (box && box.dataset) box.dataset.words = tr('Left over: {points}', { points: grPointWord(grPoints(cards)) });
      });
    }

    /** The count, line by line, so everybody can follow it. */
    function grSumHtml(msg) {
      const hr = msg.handResult || {};
      const knocker = msg.knocker, other = Object.keys(msg.cumulative).find(id => id !== knocker);
      const a = grPoints(msg.knockerDeadwood), b = grPoints(msg.opponentDeadwood), pts = tcNum(hr.points);
      const row = (words, n, id) => '<li><span>' + (id ? '<i>' + tcEscape(SH.cardTableFace(id)) + '</i> ' : '') + tcEscape(words) + '</span><b>' + tcEscape(n) + '</b></li>';
      const left = (id, n) => row(tr('left over'), n, id);   // the faces stand at both hands
      const lines = hr.type === 'undercut' ? left(knocker, a) + left(other, '\u2212' + b) + row(tr('Knocked too early'), '+' + (pts - a + b))
        : hr.type === 'knock' ? left(other, b) + left(knocker, '\u2212' + a)
        : left(other, b) + row(tr('For gin'), '+' + (pts - b));
      return '<div class="gin-sum"><p>' + SH.cardTableWords(tr('{name} gets', { name: grName(hr.winner) }), [grName(hr.winner)]) + '</p><strong>' + pts + '</strong><p>' + tr(pts === 1 ? 'point' : 'points') + '</p><ul>' + lines + '</ul></div>';
    }

    function grOverWords(msg) {
      const hr = msg.handResult || {};
      if (hr.type === 'cancelled') return tr('The deck ran out');
      if (hr.type === 'gin' || hr.type === 'bigGin') return tr('{name} has gin!', { name: grName(msg.knocker) });
      return tr('{name} knocked', { name: grName(msg.knocker) });
    }

    /** What a knock means, the first time somebody does it. */
    function grKnockWords(msg) {
      return !grKnockTold && /^(knock|undercut)$/.test((msg.handResult || {}).type) ? tr('A knock ends the hand') : '';
    }

    function grNextWords(msg) {
      const won = Object.values(msg.cumulative).some(n => tcNum(n) >= grTarget(msg));
      if (won) return tr('Tap your phone to see who won');
      const none = (msg.handResult || {}).type === 'cancelled' ? tr('No points.') + ' ' : '';
      return none + (msg.timeLeft != null ? tr('Next hand soon') : tr('Tap Next hand on a phone'));
    }

    /** What the player whose turn it is just did, or can do now. */
    function grRule(msg) {
      const ev = msg.lastEvent;
      if (msg.phase === 'first_turn') return tr('Take the open card, or pass');
      if (msg.turnPhase === 'draw') return msg.phase === 'first_turn_draw' ? tr('Both passed: take one from the deck or the pile') : tr('Take one from the deck or the pile');
      if (ev && ev.cards && ev.cards[0] && ev.by === msg.currentPlayer) return tr('Took {card}, now throws one away', { card: tcCardShort(ev.cards[0]) });
      return tr('Took one from the deck, now throws one away');
    }

    function grPile(msg) {
      const count = tcNum(msg.discardCount);
      const cards = msg.discardPreview && msg.discardPreview.length ? msg.discardPreview : msg.discardTop ? [msg.discardTop] : [];
      return { cards, count: count > 1 ? count : null, hot: msg.phase === 'first_turn' || (msg.phase === 'drawing' && msg.turnPhase === 'draw' && !!cards.length) };
    }

    function grShowDeck(t, msg) {
      const n = tcNum(msg.stockCount);
      t.place('deck', { cards: Math.min(6, Math.ceil(n / 5)), count: n || null, hot: msg.turnPhase === 'draw' && /^(drawing|first_turn_draw)$/.test(msg.phase) });
    }

    function grWords(t, msg) {
      t.turn(msg.currentPlayer);
      t.say(tr('{name}’s turn', { name: grName(msg.currentPlayer) }));
      t.rule(grRule(msg));
    }

    /** Only moves people want to look back at; a pass says all in its words. */
    function grMoveLine(ev) {
      const took = ev.kind === 'gr-draw-discard' || ev.kind === 'gr-take-upcard';
      return { key: ev.seq, id: ev.by, cards: ev.kind === 'gr-draw-stock' ? [null] : ev.cards,
        note: took ? tr('took##note') : ev.kind === 'gr-draw-stock' ? tr('deck##note') : ev.kind === 'gr-decline-upcard' ? tr('passed##note') : tr('threw##note') };
    }

    /** One move on its way; the seats are already drawn as they are after it. */
    function grShowMove(t, ev, msg, from, made) {
      const hand = (made[ev.by] || {}).hand;
      const pile = grPile(msg);
      if (ev.kind === 'gr-draw-stock') {
        audio.play('draw');
        if (hand) hand.fresh.forEach(el => t.fly(el, 'deck'));
        t.place('pile', pile);
      } else if (ev.kind === 'gr-draw-discard' || ev.kind === 'gr-take-upcard') {
        // Everybody saw this card, so it goes to the hand with its face up.
        const top = from.pile && ev.cards && from.pile[ev.cards[0].id];
        audio.play('draw');
        const ms = top ? t.collect(top, 'seat:' + ev.by + ':hand', { ms: 620 }) : 0;
        if (hand && ms) t.appear(hand.fresh, ms);
        t.place('pile', pile);
      } else if (ev.kind === 'gr-discard') {
        const land = t.toss('pile', ev.cards || [], from.hand, { flip: true, max: 3, count: null });
        t.due(land, () => { t.place('pile', pile); });
        t.due(land, () => audio.play('place'));
      } else {
        t.place('pile', pile);
        if (ev.kind === 'gr-decline-upcard') t.tell(tr('{name} passed', { name: grName(ev.by) }), 1300);
      }
    }

    /** New cards: from the middle to both hands, then the first one is turned up. */
    function grDeal(t, msg, wait, first) {
      const step = grStep;
      t.place('pile', { cards: [], count: null });
      t.say(tr('Hand {n}', { n: tcNum(msg.handNumber) }));
      t.rule(tr('First to {n} points wins', { n: grTarget(msg) }));
      t.start('deck', { after: wait, again: !first, then: () => t.due(220, () => {
        if (step !== grStep) return;
        const up = t.place('pile', grPile(msg));
        if (up) t.flip(up.fresh, { from: 'deck', each: () => audio.play('flip') });
        grWords(t, msg);
      }) });
    }

    /** Lay both hands open. quiet: at once (the TV was loaded again). */
    function grLayOpen(t, msg, quiet) {
      grFit = grFitOpen([
        { melds: grJoin(msg.knockerMelds, msg.opponentLayoffs), dead: msg.knockerDeadwood || [] },
        { melds: msg.opponentMelds || [], dead: (msg.opponentDeadwood || []).concat(msg.opponentLayoffs || []) },
      ]);
      grOpen = true;
      t.el?.classList.add('gin-open');
      t.place('sum', { html: '' });
      const extra = (msg.opponentLayoffs || []).length > 0;
      const made = t.seats(grSeats(msg, null, grHands(msg, quiet || !extra), !quiet));
      grLabels(t, msg, quiet || !extra);
      t.layout();
      t.say(grOverWords(msg));
      t.rule(quiet ? '' : grKnockWords(msg));
      if (quiet) return;
      audio.play('flip');
      Object.keys(made).forEach(id => {
        const els = Object.keys(made[id]).reduce((all, g) => all.concat(made[id][g].all), []);
        t.flip(els, { gap: 45 });
      });
    }

    /** The cards that fit the knocker's sets and runs go over there. */
    function grMoveExtra(t, msg) {
      const from = {}, other = Object.keys(msg.cumulative).find(id => id !== msg.knocker);
      const dead = t.seat(other)?.groups.dead;
      (msg.opponentLayoffs || []).forEach(c => { const el = dead && dead._ct && dead._ct[c.id]; if (el) from[c.id] = el.getBoundingClientRect(); });
      t.seats(grSeats(msg, null, grHands(msg, true), true));
      grLabels(t, msg, true);
      audio.play('draw');
      const groups = t.seat(msg.knocker)?.groups || {};
      Object.keys(groups).forEach(g => Object.keys(groups[g]._ct || {}).forEach(id => { if (from[id]) t.fly(groups[g]._ct[id], from[id]); }));
      t.tell(grName(other) + ' adds ' + grCardWords(msg.opponentLayoffs), 1500);
    }
    function grCardWords(cards) { return cards.length > 2 ? cards.length + ' cards' : cards.map(tcCardShort).join(' and '); }

    function grShowSum(t, msg) {
      t.place('sum', { html: grSumHtml(msg) });
      t.seats(grSeats(msg, null, grHands(msg, true)));   // now the points are theirs
      t.rule(grNextWords(msg));
    }

    /** The hand is over: a big word, both hands open, extra cards move, then the count. */
    function grShowEnd(t, msg) {
      const hr = msg.handResult || {}, step = grStep;
      const mine = fn => () => { if (step === grStep) fn(); };
      const gin = hr.type === 'gin' || hr.type === 'bigGin';
      const word = gin ? tr('Gin!') : tr('Knock!');
      t.turn(null);
      t.say(grOverWords(msg));
      t.rule(grKnockWords(msg));
      t.moment(gin ? 'gin' : 'knock', word);
      const extra = (msg.opponentLayoffs || []).length > 0;
      t.due(950, mine(() => grLayOpen(t, msg, false)));
      if (extra) t.due(2500, mine(() => grMoveExtra(t, msg)));
      t.due(extra ? 3400 : 2200, mine(() => {
        grShowSum(t, msg);
        if (grKnockWords(msg)) grKnockTold = true;
        if (hr.type === 'undercut') t.moment('win', tr('Undercut!'), 'seat:' + hr.winner); else audio.play('win');
      }));
    }

    function grReact(t, ev, msg) {
      const kinds = { 'gr-draw-discard': 'drawDiscard', 'gr-take-upcard': 'drawDiscard', 'gr-draw-stock': 'draw', 'gr-knock': 'knock', 'gr-gin': 'gin', 'gr-big-gin': 'gin', 'gr-undercut': 'undercut' };
      const kind = kinds[ev.kind];
      if (!kind) return;
      const id = kind === 'undercut' ? (msg.handResult || {}).winner : ev.by;
      t.robotsReact(kind, id, 'gin');
    }

    function grFinish(t, msg) {
      if (grOver) return;
      grOver = true;
      const totals = msg.finalScores || msg.scores || {};
      const winner = msg.winner;
      const order = Object.keys(totals).sort((a, b) => (b === winner) - (a === winner) || totals[b] - totals[a]);
      // The last points come on top of the ones everybody followed: say where they come from.
      const had = msg.cumulative || (grLast || {}).cumulative || {}, hands = tcNum((msg.boxes || (grLast || {}).boxes || {})[winner]);
      const extra = tcNum(totals[winner]) - tcNum(had[winner]) - 20 * hands;
      const plain = msg.finalScores && tcNum(had[winner]) > 0 && extra > 0;
      t.finish({
        id: winner,
        note: plain ? grPointWord(tcNum(had[winner])) + ' + ' + (hands ? tr(hands === 1 ? '{points} for {n} hand won' : '{points} for {n} hands won', { points: 20 * hands, n: hands }) + ' + ' : '') + tr('{n} for the win', { n: extra }) : '',
        title: winner ? tr('{name} wins!', { name: grName(winner) }) : tr('Game over'),
        places: order.map((id, i) => ({ id, label: id === msg.surrenderedBy ? tr('left') : (i ? SH.cardTableNth(i + 1) + ' \u00b7 ' : '') + grPointWord(tcNum(totals[id])) })),
      });
    }

    function renderGinRummy(msg) {
      const t = SH.cardTable(document.getElementById('gameContent'), GR_TABLE);
      const first = t.game !== 'gin';
      if (first) { t.game = 'gin'; t.el?.classList.add('gin-table'); grLast = null; grSeenSeq = null; grLog = []; grOver = false; grKnockTold = false; }
      if (msg.phase === 'finished') { t.timer(null); grFinish(t, msg); return; }   // sent twice, the second time without the table
      if (!msg.cumulative) return;
      const ev = msg.lastEvent || null;
      const fresh = !first && !!ev && ev.seq !== grSeenSeq;
      const newHand = !first && !!grLast && tcNum(msg.handNumber) !== tcNum(grLast.handNumber);
      const scoring = msg.phase === 'scoring', shown = !!msg.knocker;
      // Sent again without anything new (a refused move): leave what is moving alone.
      if (!first && !fresh && !newHand && grLast && grLast.phase === msg.phase) { grLast = msg; return; }
      grStep++;
      if (!first) t.hurry();
      grSeenSeq = ev ? ev.seq : null;
      grLog = newHand ? [] : ev && /^gr-(draw|take|decline|discard)/.test(ev.kind) ? tcLogPush(grLog, ev, 3) : grLog;
      t.timer(scoring && msg.timeLeft != null ? msg.timeLeft : null, msg.timeTotal);

      if (scoring && shown) {
        if (fresh) { grShowEnd(t, msg); grReact(t, ev, msg); }
        else { grShowDeck(t, msg); grLayOpen(t, msg, true); grShowSum(t, msg); }
        grLast = msg;
        return;
      }

      let wait = 0;
      if (newHand) wait = t.collect(['seats', 'pile'], grOpen ? 'sum' : 'deck');
      const hands = !newHand && ev && t.seat(ev.by)?.groups.hand;
      const back = hands && hands.lastElementChild;
      const from = { hand: back ? back.getBoundingClientRect() : 'seat:' + (ev || {}).by, pile: t.el?.querySelector('.ct-place-pile .ct-cards')?._ct };
      const wasOpen = grOpen;
      grOpen = false;
      t.el?.classList.remove('gin-open');
      grShowDeck(t, msg);   // before the hands: a new table draws its cards one by one, in this order
      const dealing = newHand || (first && msg.phase === 'first_turn' && !ev && !grResumed);
      const made = t.seats(grSeats(msg, dealing || scoring ? null : msg.currentPlayer, null));
      if (wasOpen) t.layout();
      t.history(grLog.slice().reverse().map(grMoveLine));
      if (dealing) grDeal(t, msg, wait, first);
      else {
        if (fresh) { grShowMove(t, ev, msg, from, made); grReact(t, ev, msg); }
        else t.place('pile', grPile(msg));
        if (scoring) { t.say(grOverWords(msg)); t.rule(grNextWords(msg)); }
        else grWords(t, msg);
      }
      grLast = msg;
    }

    function grLeave() {
      SH.cardTableLeave();
      grLast = null;
      grOpen = false;
      grStep++;
    }

    SH.registerGame('gin-rummy', {
      immersive: true,
      onEnter(msg) { grResumed = !!(msg && msg.resume); grOpen = false; },
      render: renderGinRummy,
      onLeave() { grLeave(); },
      scoreboard(msg) {
        return msg.handNumber != null ? { roundLabel: tr('Hand {n}', { n: msg.handNumber }) } : {};
      },
    });
    if (SH.aliasGame) SH.aliasGame('card-gin-rummy', 'gin-rummy');
