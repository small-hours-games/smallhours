// Palace on the TV: the shared card table (SH.cardTable, public/js/card-table.js) with a deck,
// the pile and the last moves in the middle, and at every seat a hand and three face-up cards
// lying on three face-down ones.

    var SH_TABLE = {
      color: '#facc15',
      // Two players get bigger cards, with the hand in a row of its own.
      seat: n => (n === 2 ? { w: 312, h: 372, rows: 2, max: 1.5, min: 0.7 } : { w: 372, h: 238, max: 1.24, min: 0.7 }),
      mid: n => ({ w: n === 2 ? 572 : n === 3 ? 660 : 610, h: 328, min: n === 2 ? 1 : n === 4 ? 0.92 : 0.84, max: 1.3, core: 480, at: n === 2 ? 0.54 : 0.5 }),
      centre: 'pile',
      places: {
        deck: { size: 124, lay: 'deck' },
        pile: { size: 224, lay: 'pile' },
        history: { w: 166 },
      },
    };

    var shLast = null;       // the last view we drew, to know where a played card came from
    var shSeenSeq = null;
    var shLog = [];
    var shSpots = {};        // player -> { card id: place 0-2 }, so a card never changes place
    var shOver = false;
    var shResumed = false;   // the TV came back in the middle of a game: nothing is dealt again
    var shOut = [];

    function shitheadRuleHintText(pileTopRank, pileCount) {
      if (!pileCount) return 'Empty pile: play anything';
      const top = pileTopRank == null ? null : Number(pileTopRank);
      if (top == null || isNaN(top)) return 'A 2 is on top: play anything';
      if (top === 7) return 'Play 7 or lower, or a 10';
      if (top === 14) return 'Play an ace, or a 2 or 10';
      return 'Play ' + tcRankLabel(top) + ' or higher, or a 2 or 10';
    }

    function shName(id) {
      return (state.playerNames || {})[id] || (SH.aiPersona(id) || {}).name || 'Player';
    }

    /** Three places on the cloth: a face-down card with a face-up one on it. */
    function shTableCards(p) {
      const was = shSpots[p.playerId] || {};
      const now = {};
      const up = p.faceUp || [];
      up.forEach(c => { if (was[c.id] != null) now[c.id] = was[c.id]; });
      up.forEach(c => {
        if (now[c.id] == null) now[c.id] = [0, 1, 2].find(i => !Object.values(now).includes(i)) ?? 0;
      });
      shSpots[p.playerId] = now;
      const down = Array.from({ length: Math.min(3, tcNum(p.faceDownCount)) }, (_, i) => ({ key: 'down' + i, card: null, spot: i }));
      return down.concat(up.map(c => ({ key: String(c.id), card: c, spot: now[c.id], over: true })));
    }

    function shSeat(msg, p, n, who) {
      const id = p.playerId;
      const finish = msg.finishOrder || [];
      const place = finish.indexOf(id);
      const out = p.isOut || place >= 0;
      const left = tcNum(p.handCount) + (p.faceUp || []).length + tcNum(p.faceDownCount);
      const turn = id === who;
      const ready = msg.phase === 'swap' && (msg.swapConfirmed || {})[id];
      const seat = { id, turn, value: left + (left === 1 ? ' card' : ' cards'), marks: [], groups: [] };
      if (out) {
        seat.out = true;
        seat.gone = place < 0;
        seat.value = place < 0 ? 'left the table' : 'safe';
        seat.note = place < 0 ? { text: 'Gone', kind: 'calm' } : { text: ['1st', '2nd', '3rd'][place] || (place + 1) + 'th', sub: 'out of cards' };
        seat.pose = { mood: 'calm', arm: 1, boost: 0.8 };
        return seat;
      }
      if (ready) seat.value = 'Ready \u2713';
      if (msg.phase === 'play' && left === 1) seat.marks.push({ text: 'Last card!', kind: 'hot' });
      seat.pose = { mood: tcNum(p.handCount) > 9 ? 'worried' : 'calm', arm: turn ? 0.35 : 0 };
      const hand = Math.min(12, tcNum(p.handCount));
      if (n === 2) seat.groups.push({ id: 'hand', where: 'table', lay: 'fan', size: 88, cards: hand, max: 3.2, step: 0.5 });
      else seat.groups.push({ id: 'hand', where: 'plate', lay: 'fan', size: 62, cards: hand, max: 1.95, step: 0.4 });
      seat.groups.push({ id: 'table', where: 'table', lay: 'spots', size: 94, cards: shTableCards(p) });
      return seat;
    }

    /** Where each played card lay before the move, and whether it was a blind one. Read before the seats are drawn again. */
    function shFrom(t, ev) {
      const seat = t.seat(ev.by);
      if (!seat) return { rects: [], blind: false };
      const table = seat.groups.table && seat.groups.table._ct || {};
      const before = ((shLast && shLast.players) || []).find(p => p.playerId === ev.by) || {};
      const downs = Object.keys(table).filter(k => k.startsWith('down'));
      const blind = !tcNum(before.handCount) && !(before.faceUp || []).length && downs.length > 0;
      const rects = (ev.cards || []).map(c => {
        const el = table[c.id] || (blind ? table[downs[downs.length - 1]] : null);
        return el ? el.getBoundingClientRect() : t.rect('seat:' + ev.by + ':hand') || t.rect('seat:' + ev.by);
      });
      return { rects, blind };
    }

    function shMoveLine(ev) {
      if (ev.kind === 'burn') return { key: ev.seq, id: ev.by, cards: ev.cards, note: '\u{1F525}' };
      if (ev.kind === 'pickup') return { key: ev.seq, id: ev.by, note: 'took ' + tcNum(ev.count) };
      if (ev.kind === 'blind-miss') return { key: ev.seq, id: ev.by, cards: ev.cards, note: '+' + tcNum(ev.count) };
      return { key: ev.seq, id: ev.by, cards: ev.cards };
    }

    /** Moves that take the pile away: words and light stay with them until the pile is gone. */
    const SH_BIG = ['burn', 'pickup', 'blind-miss'];

    /** Show one move on its way. The seats are already drawn as they are after the move. Returns the ms it takes. */
    function shShowMove(t, ev, msg, from, made, pile) {
      const mine = made[ev.by] || {};
      const hand = mine.hand;
      if (ev.kind === 'pickup' || ev.kind === 'blind-miss') {
        let wait = 0;
        if (ev.kind === 'blind-miss') {
          wait = t.toss('pile', ev.cards, from.rects, { flick: ev.flick, flip: true }) + 420;
          t.shout('Oops!', 'bad', 'pile');
        }
        const free = t.hold('pile');
        t.place('pile', pile);
        const sweep = () => {
          audio.play('draw');
          t.later(t.sweep('pile', 'seat:' + ev.by), free);
        };
        if (hand) t.appear(hand.fresh, wait + TC_DRAW_MS);
        if (wait) t.later(wait, sweep); else sweep();
        t.tell(shName(ev.by) + ' took ' + tcNum(ev.count) + (tcNum(ev.count) === 1 ? ' card' : ' cards'));
        return wait + TC_DRAW_MS;
      }
      const land = t.toss('pile', ev.cards || [], from.rects, { flick: ev.flick, flip: from.blind, max: ev.kind === 'burn' ? 7 : 5 });
      const drew = Math.max(0, tcNum(shLast && shLast.drawPileCount) - tcNum(msg.drawPileCount));
      if (drew && hand) {
        hand.all.slice(-drew).forEach((el, i) => t.fly(el, 'deck', { delay: land * 0.6 + i * 110 }));
        t.later(land + 120, () => audio.play('draw'));
      }
      // The pile gets its new count when the card lies there, not while it is in the air.
      const free = t.hold('pile');
      t.place('pile', pile);
      if (ev.kind !== 'burn') {
        t.due(land, free);
        t.later(land, () => audio.play('place'));
        return land;
      }
      t.later(land + 60, () => {
        audio.play('deck_redraw');
        t.shout('Burned!', 'burn', 'pile');
        t.later(t.burn('pile'), free);
      });
      t.tell(shName(ev.by) + ' burned the pile');
      return land + 740;
    }

    function shFinish(t, msg) {
      const order = msg.finishOrder || [];
      // When everybody else has left, the one still sitting there has won.
      const winner = order[0] || msg.winner || msg.loser;
      const nth = i => ['Winner', '2nd', '3rd'][i] || (i + 1) + 'th';
      t.finish({
        id: winner,
        title: winner ? shName(winner) + ' wins!' : 'Game over',
        places: order.slice(1).map((id, i) => ({ id, label: nth(i + 1) })),
        last: msg.loser && msg.loser !== winner ? { id: msg.loser, label: 'Palace keeper' } : null,
      });
      audio.play('win');
    }

    function shReact(t, ev, msg) {
      const finish = msg.finishOrder || [];
      const newlyOut = finish.filter(id => !shOut.includes(id));
      shOut = finish.slice();
      newlyOut.forEach(id => t.quip(id, 'out', finish.length));
      if (!ev || newlyOut.includes(ev.by)) return;
      const kind = { burn: 'burn', pickup: 'pickup', 'blind-miss': 'blind' }[ev.kind];
      if (kind) setTimeout(() => { if (shLast && !shOver) t.quip(ev.by, kind, ev.seq); }, kind === 'burn' ? 900 : 350);
    }

    function renderShithead(msg) {
      const t = SH.cardTable(document.getElementById('gameContent'), SH_TABLE);
      const first = t.game !== 'palace';
      if (first) { t.game = 'palace'; shLast = null; shSeenSeq = null; shLog = []; shSpots = {}; shOver = false; shOut = msg.finishOrder || []; }
      const ev = msg.lastEvent || null;
      // The end is sent twice, the second time without the table.
      if (!msg.players) {
        if (msg.phase === 'finished' && !shOver) { shOver = true; shFinish(t, msg); }
        return;
      }
      const fresh = !first && !!ev && ev.seq !== shSeenSeq && msg.phase !== 'swap';
      if (ev && ev.seq !== shSeenSeq) shLog = tcLogPush(shLog, ev, 3);
      shSeenSeq = ev ? ev.seq : null;
      if (fresh) t.hurry();
      const from = fresh ? shFrom(t, ev) : null;

      const n = msg.players.length;
      const now = msg.phase === 'play' ? msg.currentPlayer : null;
      const big = fresh && SH_BIG.includes(ev.kind);
      const made = t.seats(msg.players.map(p => shSeat(msg, p, n, big && shLast ? shLast.currentPlayer : now)));
      const preview = msg.pilePreview && msg.pilePreview.length ? msg.pilePreview : msg.pileTop ? [msg.pileTop] : [];
      const pileCount = tcNum(msg.pileCount);
      const pile = { cards: preview, count: pileCount > 1 ? pileCount : null };
      const deck = tcNum(msg.drawPileCount);
      t.place('deck', { cards: Math.min(6, Math.ceil(deck / 5)), count: deck || null });
      t.history(shLog.slice().reverse().map(shMoveLine));

      const say = () => t.say(msg.phase === 'swap' ? 'Build your palace' : msg.phase === 'finished' ? '' : shName(msg.currentPlayer) + '\u2019s turn');
      const rule = () => t.rule(msg.phase === 'swap' ? 'Best cards face up, then tap Done' : msg.phase === 'finished' ? '' : shitheadRuleHintText(msg.pileTopRank, pileCount));

      let ms = 0;
      if (fresh) ms = shShowMove(t, ev, msg, from, made, pile);
      else t.place('pile', pile);
      if (big) t.due(ms, () => { t.turn(now); say(); });
      else say();
      t.due(ms, rule);
      if (first && msg.phase === 'swap' && !shResumed) {
        t.cover();
        t.whenClear(() => {
          const took = t.deal('deck', { sound: () => audio.play('draw') });
          t.later(took, t.robots);
        });
      } else if (!first && msg.phase === 'swap') {
        // A card changed places with one in the hand.
        msg.players.forEach(p => made[p.playerId].table?.fresh.forEach(el => t.fly(el, 'seat:' + p.playerId + ':hand', { flip: true })));
      }
      if (fresh || (msg.finishOrder || []).length !== shOut.length) shReact(t, fresh ? ev : null, msg);
      shLast = msg;
      if (msg.phase === 'finished' && !shOver) {
        shOver = true;
        t.later(Math.min(900, ms + 150), () => shFinish(t, msg));
      }
    }

    function shLeave() {
      const content = document.getElementById('gameContent');
      if (content && content._cardTable) content._cardTable.destroy();
      if (SH.aiStage) SH.aiStage.reset();
      shLast = null;
    }

    let shLastBoard = null;
    SH.registerGame('shithead', {
      immersive: true,
      onEnter(msg) { shResumed = !!(msg && msg.resume); },
      render: renderShithead,
      onLeave: shLeave,
      alwaysScoreboard: true,
      scoreboard(msg, { names, ids }) {
        // The end-of-game message carries only the result, not the table: keep the last
        // table we saw so the final board still shows places instead of "Playing".
        if (msg.players || msg.finishOrder) shLastBoard = { players: msg.players, finishOrder: msg.finishOrder };
        else if (shLastBoard) msg = Object.assign({}, shLastBoard, msg);
        // `scores` here is players.length - placement; derive true placement from finishOrder.
        const finishOrder = msg.finishOrder || [];
        const over = msg.phase === 'finished';
        // Best-first: those who went out first rank above those still in.
        const rankedIds = [
          ...finishOrder,
          ...ids.filter(id => !finishOrder.includes(id)),
        ];
        const cardsLeft = id => {
          const p = (msg.players || []).find(x => x.playerId === id);
          if (!p) return 'Playing';
          const n = (p.handCount || 0) + (p.faceUp || []).length + (p.faceDownCount || 0);
          return n + (n === 1 ? ' card' : ' cards');
        };
        return { entries: rankedIds.map((id, i) => ({
          id,
          name: names[id] || id,
          valueText: finishOrder.includes(id) ? 'Place ' + (i + 1) : over ? '💩 Palace' : cardsLeft(id),
          rank: i + 1,
          isOut: finishOrder.includes(id) && !over,   // at the end the places say it all
        })) };
      },
    });
    if (SH.aliasGame) SH.aliasGame('card-palace', 'shithead');
