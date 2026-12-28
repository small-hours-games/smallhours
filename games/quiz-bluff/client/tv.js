// Bluff Quiz on the TV, in the shared studio (SH.quizStage): the fact with its gap, then all answers,
// then the lies are uncovered one by one and the truth last. The server sends the times of that show
// (msg.show, see showPlan in rules.js); every phone follows the same ones.

(function () {
  const COLOUR = '#a78bfa';
  const GAP = '________';
  const LATE_MS = 700;        // what should have happened longer ago than this is drawn without moving
  const RESULT_WAIT_MS = 600; // the end comes twice, the second time with the awards
  let bq = null;

  const sound = name => SH.quizSound?.(name);
  const namesOf = msg => msg.playerNames || state.playerNames || {};
  const name = (msg, id) => SH.bluff.names(namesOf(msg), [id]);

  function face(id) {
    const avatar = (state.playerAvatars || {})[id];
    return SH.avatarSvg && avatar ? SH.avatarSvg(avatar) : escapeHtml(avatar || '🙂');
  }

  function start() {
    return { stage: null, msg: null, step: 0, playing: '', done: null, bigFor: '', ending: null, endTimer: null };
  }
  function clear() {
    if (!bq) return;
    clearTimeout(bq.endTimer);
    bq.ending?.destroy();
    bq.stage?.destroy();
    bq = null;
  }

  // ---- the parts that every phase has ----

  /** Scores and places as they were before this round until the truth is out. */
  function people(msg, known, quiet) {
    const places = (known ? msg.places : msg.previousPlaces || msg.places) || {};
    bq.stage.people((msg.players || []).map(id => ({
      id, name: name(msg, id), avatarHtml: face(id), place: places[id], out: !!msg.out?.includes(id),
      score: (msg.scores?.[id] ?? 0) - (known ? 0 : msg.gained?.[id] ?? 0),
    })), { quiet });
  }

  /** The sentence with its gap, or with the truth in it. The words in the gap get their own colour. */
  function fact(msg, truth) {
    const [before, after] = SH.bluff.halves(msg.text);
    const words = truth ? SH.bluff.upper(truth) : GAP;
    bq.stage.title(before + words + after);
    const el = bq.stage.el?.querySelector?.('.qs-title-text');
    const key = before + words + after;
    if (!el || (el.dataset.gap === key && el.children.length)) return;
    el.dataset.gap = key;
    const gap = document.createElement('span');
    gap.className = truth ? 'bq-gap is-truth' : 'bq-gap';
    gap.textContent = words;
    el.replaceChildren(document.createTextNode(before), gap, document.createTextNode(after));
  }

  const key = (msg, i) => `${msg.round}:${i}`;
  const cards = msg => bq.stage.cards(msg.options.map((o, i) => ({ key: key(msg, i), text: SH.bluff.upper(o.text) })));

  function head(msg, right) {
    bq.stage.head({ left: tr('Round {n} of {total}', { n: msg.round, total: msg.rounds }), right });
  }

  /** Large words once per round and phase, and not when the page comes in the middle. */
  function big(msg, text, sub) {
    const id = `${msg.round}:${msg.phase}`;
    if (bq.bigFor === id) return;
    bq.bigFor = id;
    if (SH.bluff.elapsed(msg) < 1500) bq.stage.big(text, sub);
  }

  /** Who is done, with a small sound for each new one. */
  function locked(msg) {
    const id = `${msg.round}:${msg.phase}`;
    const fresh = bq.done?.id !== id;
    const before = fresh ? 0 : bq.done.count;
    if (!fresh && msg.done.length > before) sound('lock');
    bq.stage.locked(msg.done, { quiet: fresh });
    bq.done = { id, count: msg.done.length };
  }

  // ---- the show ----

  function note(msg, o) {
    const by = o.authors.length ? tr('Lie by {names}', { names: SH.bluff.names(namesOf(msg), o.authors) }) : tr('Made up by the game');
    return o.laughs ? `😂 ${o.laughs}  ${by}` : by;
  }

  /** Everything that happens in the reveal: [when, what]. Each `what` draws from the newest message. */
  function events(msg) {
    const show = msg.show;
    const list = [];
    show.order.forEach((i, k) => {
      const fell = msg.options[i].pickedBy.length > 0;
      if (fell) list.push([show.at[k], (m, quiet) => {
        people(m, false, true);   // the stage copies their faces: a portrait may have loaded since
        bq.stage.land(key(m, i), m.options[i].pickedBy, { quiet });
        if (!quiet) sound('pop');
      }]);
      list.push([show.told[k], (m, quiet) => {
        const o = m.options[i];
        people(m, false, true);
        bq.stage.cardState(key(m, i), 'wrong');
        bq.stage.land(key(m, i), o.pickedBy, { quiet, note: note(m, o) });
        bq.told.add(i);
        if (!quiet) sound(fell ? 'wrong' : 'tick');
      }]);
    });
    list.push([show.drumAt, (m, quiet) => { if (!quiet) sound('drum'); }]);
    list.push([show.truthAt, (m, quiet) => {
      const i = m.options.findIndex(o => o.truth);
      const o = m.options[i];
      bq.known = true;
      people(m, true, quiet);
      bq.stage.cardState(key(m, i), 'right');
      bq.stage.land(key(m, i), o.pickedBy, { quiet, note: o.pickedBy.length ? tr('The truth') : tr('The truth, and nobody found it') });
      fact(m, o.text);
      bq.stage.gain(m.gained, { quiet });
      head(m, tr('Vote for the funniest lie'));
      if (!quiet) sound('right');
    }]);
    if (show.boardAt != null) list.push([show.boardAt, (m, quiet) => {
      bq.stage.scene('standings');
      bq.stage.title('');
      head(m, '');
      const best = Math.max(...m.players.map(id => m.scores[id]));
      bq.stage.standings(m.players.map(id => ({
        id, name: name(m, id), avatarHtml: face(id), score: m.scores[id], points: m.gained[id], out: !!m.out?.includes(id),
        place: m.places[id], was: m.previousPlaces[id], gap: best - m.scores[id],
      })), { quiet });
      if (!quiet) bq.stage.later(SH.quizStage.CLIMB_MS || 900, () => sound('climb'));
    }]);
    return list;
  }

  /** Plays what is due, then waits for the next. */
  function play() {
    const now = performance.now() - bq.startedAt;
    while (bq.step < bq.events.length && bq.events[bq.step][0] <= now + 20) {
      const [when, what] = bq.events[bq.step++];
      what(bq.msg, now - when > LATE_MS);
    }
    if (bq.step < bq.events.length) bq.stage.later(bq.events[bq.step][0] - now, play);
  }

  function reveal(msg) {
    const s = bq.stage;
    if (bq.playing !== `reveal:${msg.round}`) {
      bq.playing = `reveal:${msg.round}`;
      Object.assign(bq, { step: 0, known: false, told: new Set(), events: events(msg), startedAt: performance.now() - SH.bluff.elapsed(msg) });
      s.scene('reveal');
      s.clock(null);
      s.locked([]);
      head(msg, tr('Who fell for what'));
      fact(msg, null);
      cards(msg);
      people(msg, false, true);
      play();
      return;
    }
    // The same phase again: somebody voted for the funniest lie.
    for (const i of bq.told) s.land(key(msg, i), msg.options[i].pickedBy, { quiet: true, note: note(msg, msg.options[i]) });
  }

  // ---- the ending ----

  function awards(msg) {
    const say = {
      liar: (n, name) => ({ title: tr('Best liar'), text: n === 1 ? tr('{name} was believed once', { name }) : tr('{name} was believed {n} times', { name, n }) }),
      nose: (n, name) => ({ title: tr('Best nose for the truth'), text: n === 1 ? tr('{name} found the truth once', { name }) : tr('{name} found the truth {n} times', { name, n }) }),
      funny: (n, name) => ({ title: tr('Funniest lies'), text: n === 1 ? tr('{name} got one vote', { name }) : tr('{name} got {n} votes', { name, n }) }),
    };
    return (msg.awards || []).filter(a => say[a.id]).map(a => ({ ...say[a.id](a.value, name(msg, a.playerId)), playerId: a.playerId }));
  }

  function finish(msg) {
    if (bq.ending) return;
    clearTimeout(bq.endTimer);
    const s = bq.stage;
    s.scene('end');
    // After a surrender the message holds little more than the winner.
    const last = bq.msg || {};
    const all = { ...msg, scores: msg.scores || last.scores || {}, out: msg.out || last.out, playerNames: msg.playerNames || last.playerNames };
    if (SH.quizEnding?.data) {
      const { players } = SH.quizEnding.data(all, namesOf(all), face);
      bq.ending = SH.quizEnding(s.stageEl, { players, awards: awards(all), colour: COLOUR });
      return;
    }
    const plain = document.createElement('p');
    plain.className = 'bq-winner';
    plain.textContent = all.winner ? tr('{name} wins', { name: name(all, all.winner) }) : tr('A shared win');
    s.stageEl.replaceChildren(plain);
    bq.ending = { destroy: () => plain.remove() };
  }

  // ---- one message ----

  function render(msg) {
    const root = document.getElementById('gameContent');
    if (!root) return;
    bq ||= start();
    const s = bq.stage = SH.quizStage(root, { colour: COLOUR, kind: 'bluff' });

    if (msg.phase === 'finished') {
      if (msg.awards || msg.surrenderedBy) finish(msg);
      else {
        clearTimeout(bq.endTimer);
        bq.endTimer = setTimeout(() => bq && finish(msg), RESULT_WAIT_MS);
      }
      return;
    }
    bq.msg = msg;
    if (msg.phase === 'reveal') { reveal(msg); return; }
    bq.playing = '';

    if (msg.phase === 'ready') {
      s.countdown(msg.timeLeft, {
        title: tr('Bluff Quiz'),
        lines: [tr('Fill the gap in an odd but true fact with a lie'), tr('Find the truth among all the lies: 2 points'), tr('1 point for each player your lie fools')],
      });
      people(msg, true, true);
      return;
    }
    s.scene('question');
    const picking = msg.phase === 'pick';
    head(msg, picking ? tr('Which one is true?') : tr('Write a lie on your phone'));
    if (picking) cards(msg); else s.cards(null);
    fact(msg, null);
    people(msg, true, true);
    locked(msg);
    s.clock(msg.timeLeft, msg.timeTotal);
    if (!picking && msg.round === msg.rounds && msg.rounds > 1) big(msg, tr('Last round'));
  }

  SH.registerGame('quiz-bluff', {
    figures: 'portraits',
    immersive: true,
    endMs: 10000,
    render,
    onEnter(msg) {
      // A new game, not the way back into a running one.
      if (!msg?.resume) clear();
      SH.quizSound?.load?.();
    },
    onLeave: clear,
  });
})();
