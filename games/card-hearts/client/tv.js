// Hearts on the TV: the shared card table (SH.cardTable, public/js/card-table.js). Partners sit
// opposite each other. The trick lies in the middle, every card toward the seat it came from,
// with one team's total on each side of it.

    var HT_CARD = 122;
    var HT_STEP = { x: 1.14, y: 1.47 };     // in card widths: from one card of the trick to the next, so none covers another
    var HT_AIR = 0.12;                      // room beside the trick for a tilted card
    var HT_WIDE = 1 + HT_STEP.x + 2 * HT_AIR, HT_HIGH = 1.42 + HT_STEP.y;
    var HT_READ_MS = 1300;                  // a full trick stays this long before it is taken

    var HT_TABLE = {
      color: '#f43f5e',
      seat: { w: 330, h: 200, max: 1, min: 0.7 },
      mid: { w: HT_WIDE * HT_CARD + 2 * 226, h: HT_HIGH * HT_CARD, min: 0.6, max: 1.25, head: 146, foot: 46, core: 540 },
      centre: 'trick',
      places: {
        team0: { w: 196 },
        trick: { size: HT_CARD, lay: 'htTrick', bed: false },
        team1: { w: 196 },
      },
    };
    var HT_TEAMS = [trKey('Yellow team'), trKey('Blue team')];   // tr() where it is shown

    var htLast = null;
    var htOver = false;
    var htResumed = false;   // the TV came back in the middle of a game: nothing is dealt again

    const htTvName = SH.cardTableName;
    function htBad(n) { return tr(n === 1 ? '{n} bad point' : '{n} bad points', { n }); }
    function htTeamIds(msg, team) { return msg.players.filter(p => p.team === team).map(p => p.playerId); }

    function htTrickCards(msg, plays) {
      const order = msg.players.map(p => p.playerId);
      return plays.map(p => ({ key: String(p.card.id), card: p.card, spot: order.indexOf(p.playerId) }));
    }

    function htTeamHtml(msg, team) {
      const now = msg.players.filter(p => p.team === team).reduce((a, p) => a + tcNum(p.taken), 0);
      return '<div class="ht-team ht-team-' + team + '"><b>' + tr(HT_TEAMS[team]) + '</b><strong>' + tcNum(msg.totals[team]) + '</strong>' +
        '<span>' + (msg.phase === 'play' ? tr('+{n} this deal', { n: now }) : tr('of {total}', { total: tcNum(msg.target) })) + '</span></div>';
    }

    function htSeat(msg, p) {
      const id = p.playerId, turn = msg.currentPlayer === id;
      const seat = {
        id, turn, groups: [],
        value: msg.phase === 'pass' ? (p.passed ? tr('Ready ✓') : tr('Choosing…')) : tr(p.taken === 1 ? '{n} pt' : '{n} pts', { n: tcNum(p.taken) }),
        marks: [{ text: p.team ? tr('Blue##team') : tr('Yellow##team'), kind: 'ht' + p.team }],
        pose: { mood: tcNum(p.taken) > 9 ? 'worried' : 'calm', arm: turn ? 0.35 : 0 },
      };
      if (msg.queenTakenBy === id) seat.marks.push({ text: 'Q♠', kind: 'hot' });
      if (msg.leftBy === id) return { ...seat, out: true, gone: true, value: tr('left the table'), note: { text: tr('Gone'), kind: 'calm' } };
      seat.groups.push({ id: 'hand', where: 'table', lay: 'fan', size: 84, cards: tcNum(p.handCount), max: 3.5, step: 0.5 });
      return seat;
    }

    function htSayText(msg) {
      if (msg.phase === 'pass') return { left: tr('Pass three cards left'), right: tr('Pass three cards right'), across: tr('Pass three cards across') }[msg.passDirection] || '';
      if (msg.phase === 'play') return tr('{name}’s turn', { name: htTvName(msg.currentPlayer) });
      return msg.phase === 'scoring' ? tr('Deal {n} is over', { n: tcNum(msg.dealNumber) }) : '';
    }

    function htRuleText(msg) {
      if (msg.phase === 'pass') return tr('Your partner sits opposite you');
      if (msg.phase === 'scoring') {
        const r = msg.result || { points: [0, 0] };
        if (r.moon) return tr('{name} took all 26, so the other team gets them', { name: htTvName(r.moon) });
        return tr('Yellow team +{a}, blue team +{b}', { a: r.points[0], b: r.points[1] });
      }
      if (msg.phase !== 'play') return '';
      return msg.heartsBroken ? tr('A heart is 1 bad point, the queen of spades 13') : tr('Hearts cannot be led yet');
    }

    function htFinish(t, msg) {
      const last = htLast || msg;
      if (!last.players || msg.winningTeam == null) { t.finish({ id: null, title: tr('Game over'), places: [] }); return; }
      const won = msg.winningTeam, ids = htTeamIds(last, won).concat(htTeamIds(last, 1 - won));
      t.finish({
        id: null,
        title: won ? tr('Blue team wins!') : tr('Yellow team wins!'),
        note: last.leftBy ? tr('{name} left the table', { name: htTvName(last.leftBy) }) : tr('Fewest bad points: {a} against {b}', { a: Math.min(...last.totals), b: Math.max(...last.totals) }),
        places: ids.map((id, i) => ({ id, label: last.leftBy === id ? tr('left') : i < 2 ? tr('Winner') : SH.cardTableNth(2) })),
      });
    }

    function renderHearts(msg) {
      if (SH.cardTableCards && !SH.cardTableCards.lay.htTrick) {
        // Seats run clockwise from the upper left: 0 and 1 above, 2 and 3 below from the right.
        SH.cardTableCards.lay.htTrick = items => ({ w: HT_WIDE, h: HT_HIGH,
          at: items.map(it => ({ x: HT_AIR + (it.spot === 1 || it.spot === 2 ? HT_STEP.x : 0), y: it.spot > 1 ? HT_STEP.y : 0, r: tcPileTilt(it.key).rot * 0.2 })) });
      }
      const t = SH.cardTable(document.getElementById('gameContent'), HT_TABLE);
      const first = t.game !== 'hearts';
      if (first) { t.game = 'hearts'; htLast = null; htOver = false; }
      // The end is sent twice, the second time without the table.
      if (!msg.players) {
        if (msg.phase === 'finished' && !htOver) { htOver = true; htFinish(t, msg); }
        return;
      }
      const prev = htLast, ev = msg.lastEvent || {};
      const dealt = !prev || prev.dealNumber !== msg.dealNumber;
      const fresh = !!prev && !!prev.lastEvent && prev.lastEvent.seq !== ev.seq;
      const played = fresh && !dealt && (ev.kind === 'play' || ev.kind === 'trick');
      htLast = msg;
      if (fresh) t.hurry();

      // Where a played card comes from, read before the hand is drawn without it.
      const from = played ? t.rect('seat:' + ev.by + ':hand') || t.rect('seat:' + ev.by) : null;
      const full = played && ev.kind === 'trick';
      const seats = m => t.seats(m.players.map(p => htSeat(m, p)));
      // A full trick is read first: its points and the next turn are shown when it is taken.
      seats(!full ? msg : { ...msg, phase: 'play', currentPlayer: null, queenTakenBy: prev.queenTakenBy,
        players: msg.players.map((p, i) => ({ ...p, taken: prev.players[i].taken })) });
      const words = () => {
        [0, 1].forEach(team => t.place('team' + team, { html: htTeamHtml(msg, team) }));
        t.say(htSayText(msg));
        t.rule(htRuleText(msg));
      };
      const over = () => {
        if (msg.phase !== 'finished' || htOver) return;
        htOver = true;
        htFinish(t, msg);
      };

      if (!played) {
        t.place('trick', { cards: htTrickCards(msg, msg.trick) });
        words();
        if (dealt && !(first && htResumed)) t.start('trick', { again: !first });
        else if (fresh && ev.kind === 'swapped') { audio.play('deal'); t.tell(tr('The cards have been passed')); }
        over();
        return;
      }

      const plays = full ? msg.lastTrick.cards : msg.trick;
      const made = t.place('trick', { cards: htTrickCards(msg, plays) });
      const el = made && made.all[made.all.length - 1];
      const ms = t.fly(el, from, { ms: tcFlightMs(2.4), flip: true, spin: (tcHash(ev.card.id) % 60) - 30 });
      const queen = ev.card.suit === 's' && ev.card.rank === 12;
      const broke = msg.heartsBroken && !prev.heartsBroken;
      t.due(ms, () => {
        audio.play('place');
        if (queen) t.moment('bust', tr('The queen!'), 'trick');
        else if (broke) t.tell(tr('Hearts are broken'));
      });
      if (!full) { words(); return; }

      t.due(ms, () => t.say(ev.points ? tr('{name} takes {points}', { name: htTvName(ev.winner), points: htBad(ev.points) }) : tr('{name} takes the trick', { name: htTvName(ev.winner) })));
      t.due(ms + HT_READ_MS, () => {
        t.collect('trick', 'seat:' + ev.winner);
        t.place('trick', { cards: [] });
        audio.play('draw');
        seats(msg);
        words();
        if (ev.points > 12) t.robotsReact('bust', ev.winner, 'hearts');
        if (msg.result && msg.result.moon) t.moment('win', tr('Shot the moon!'), 'trick');
      });
      if (msg.phase === 'finished') t.later(ms + HT_READ_MS + 700, over);
    }

    function htLeave() {
      SH.cardTableLeave();
      htLast = null;
    }

    let htBoard = null;
    SH.registerGame('hearts', {
      immersive: true,
      onEnter(msg) { htResumed = !!(msg && msg.resume); },
      render: renderHearts,
      onLeave: htLeave,
      endMs: 7000,   // the last trick is read first
      alwaysScoreboard: true,
      scoreboard(msg, { names }) {
        if (msg.players) htBoard = { players: msg.players, totals: msg.totals };
        const b = htBoard || { players: [], totals: [0, 0] };
        const best = Math.min(...b.totals);
        return { entries: [...b.players].sort((x, y) => b.totals[x.team] - b.totals[y.team]).map(p => ({
          id: p.playerId, name: names[p.playerId] || p.playerId, valueText: htBad(b.totals[p.team]), rank: b.totals[p.team] === best ? 1 : 2,
        })) };
      },
    });
    if (SH.aliasGame) SH.aliasGame('card-hearts', 'hearts');
