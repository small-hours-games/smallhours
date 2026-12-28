// Quiz on the phone. Music Quiz and the custom quizzes reuse it. Styles: public/css/quiz-phone.css.
//
// The markup in phone.html stays the whole game: every answer, reaction and vote in the room sends
// a full state, so draw() only writes what differs. What is new in a phase runs once per `quiz.key`.

(function () {
  const $ = id => document.getElementById(id);
  const POWERS = [['double', 'quizPwDouble', trKey('Twice the points')], ['fifty', 'quizPwFifty', trKey('Removes two')], ['freeze', 'quizPwFreeze', trKey('Points stand still')]];
  const REACTIONS = 3;           // per question, as in the engine
  const TV_SHOWS_MS = 1400;      // into the reveal the TV lights the right answer (AT.right in tv.js); not a word before that
  const RESEND_MS = 8000;        // the page resends an unanswered move for this long
  const fresh = () => ({
    msg: null, at: 0,            // the last state from the server, and when it came
    key: null,                   // phase and question on the screen
    question: null,              // which question the choices below belong to
    picked: null, pickedAt: 0, pickedMove: null,
    armed: false,                // Double goes with the answer
    asked: {},                   // power-up -> when it was asked for, until the server confirms
    frozen: null,                // seconds into the question where my points stopped
    sent: 0,                     // reactions to this question
    tapsFrom: 0,                 // taps before this were meant for the phase before
    buzzAt: null,                // the reveal that still has to buzz
    record: null,
  });
  let quiz = fresh();
  let ticker = null, deadline = 0, total = 0, truthTimer = null;

  // ---- Small helpers -----------------------------------------------------------------------

  function text(id, value) {
    const el = $(id), next = String(value ?? '');
    if (el._text === next) return;
    el._text = next;
    // Changing the text node itself adds no elements: Tailwind's compiler looks at every new one.
    if (next && el.childNodes?.length === 1 && el.firstChild.nodeType === 3) el.firstChild.data = next;
    else el.textContent = next;
  }
  function html(id, value) {
    const el = $(id);
    if (el._html === value) return;
    el._html = value;
    el.innerHTML = value;
  }
  function show(id, on) { const el = $(id); if (el.hidden === !!on) el.hidden = !on; }
  function toggle(el, name, on) { if (el.classList.contains(name) !== !!on) el.classList.toggle(name, !!on); }
  function data(id, name, value) { const el = $(id); if (el.dataset[name] !== String(value)) el.dataset[name] = String(value); }
  function buzz(pattern) { try { navigator.vibrate?.(pattern); } catch { /* not allowed here */ } }
  const act = action => send({ type: 'GAME_ACTION', action });
  const nameOf = id => state.playerNames?.[id] || tr('Player');
  const plays = msg => !!msg.scores && state.playerId in msg.scores;
  const tooEarly = () => Date.now() < quiz.tapsFrom;

  // ---- Points: the same sum as answerPoints() in the engine, whose own clock decides ------

  const streakBonus = n => (n < 3 ? 0 : [100, 200, 300][Math.min(n, 5) - 3]);

  function worthNow(msg, left) {
    const elapsed = Math.min(total - left, quiz.frozen ?? Infinity);
    const share = total ? Math.min(1, Math.max(0, 1 - elapsed / total)) : 0;
    return Math.round(500 + 500 * share) * (quiz.armed ? 2 : 1) * (msg.finalQuestion ? 2 : 1) + nextBonus(msg);
  }
  const nextBonus = msg => (msg.classic ? 0 : streakBonus((msg.myStreak || 0) + 1));

  /** My place, and the nearest ones around me. */
  function standing(msg, { without = [] } = {}) {
    const scores = msg.scores || {}, me = state.playerId, mine = scores[me] || 0;
    const others = Object.keys(scores).filter(id => id !== me && !without.includes(id));
    const above = others.filter(id => scores[id] > mine).sort((a, b) => scores[a] - scores[b]);
    const below = others.filter(id => scores[id] < mine).sort((a, b) => scores[b] - scores[a]);
    const same = others.filter(id => scores[id] === mine);
    return { mine, place: above.length + 1, total: others.length + 1, above, below, same, scores };
  }
  function gapText(s) {
    if (s.above.length) return tr('{name} is {n} points ahead', { name: nameOf(s.above[0]), n: s.scores[s.above[0]] - s.mine });
    if (!s.mine && !s.below.length) return tr('Nobody has points yet');
    if (s.same.length) return tr('Level with {name}', { name: nameOf(s.same[0]) });
    return s.below.length ? tr('{name} is {n} points behind', { name: nameOf(s.below[0]), n: s.mine - s.scores[s.below[0]] }) : '';
  }
  function placeText(s) {
    if (s.place > 1) return tr('Place {n} of {total}', { n: s.place, total: s.total });
    return s.same.length ? tr('You share the lead') : tr('You lead##quiz');
  }

  // ---- The clock ---------------------------------------------------------------------------

  function startClock(timeLeft, timeTotal) {
    deadline = Date.now() + timeLeft * 1000;
    total = timeTotal;
    if (!ticker) ticker = setInterval(tick, 200);
    tick();
  }
  function stopClock() { clearInterval(ticker); ticker = null; }
  const secondsLeft = () => Math.max(0, (deadline - Date.now()) / 1000);

  function tick() {
    const left = secondsLeft();
    $('quizBarFill').style.transform = 'scaleX(' + (total ? Math.min(1, left / total) : 0).toFixed(3) + ')';
    text('quizClock', Math.ceil(left));
    toggle($('quizSection'), 'is-late', left <= 5);
    if (quiz.msg && $('quizWorthN')) text('quizWorthN', worthNow(quiz.msg, left));
    if (left <= 0) stopClock();
  }

  // ---- Drawing -----------------------------------------------------------------------------

  function draw(msg) {
    const q = msg.question || null;
    const asking = msg.phase === 'question' || msg.phase === 'locked';
    const key = msg.phase + ':' + (q ? q.id : msg.currentQuestion);
    const isNew = key !== quiz.key;
    // A reload lands in the middle of a phase: no buzz for something already over.
    const cameFromBefore = isNew && quiz.key !== null;
    const wasReveal = !!quiz.key?.startsWith('reveal:');   // no standings in between: a reaction must not become an answer
    quiz.key = key;

    const question = q && msg.currentQuestion + ':' + q.id;
    if (question && question !== quiz.question) {
      Object.assign(quiz, { question, picked: null, pickedMove: null, armed: false, asked: {}, frozen: null, sent: 0 });
    }
    if (q && msg.selectedAnswer != null) {
      const i = q.answers.indexOf(msg.selectedAnswer);
      if (i !== -1) quiz.picked = i;
    } else if (msg.phase === 'question' && quiz.picked !== null && msg.hasAnswered === false &&
        ((msg.ack && msg.ack === quiz.pickedMove) || Date.now() - quiz.pickedAt > RESEND_MS)) {
      quiz.picked = null;        // refused, or lost on the way: the player may try again
    }
    if (msg.myFrozenAt != null) quiz.frozen = msg.myFrozenAt;
    if (msg.myPowerups?.double === false) quiz.armed = false;
    // Between two phases a finger may still be on its way to a button that is gone.
    if (msg.phase === 'question' && wasReveal) quiz.tapsFrom = Date.now() + 400;
    if (isNew && msg.phase === 'reveal') quiz.tapsFrom = Date.now() + 500;
    if (isNew && msg.phase === 'finished') quiz.tapsFrom = Date.now() + 700;

    show('quizTop', msg.phase !== 'finished' && msg.phase !== 'countdown');
    show('quizBar', asking);
    show('quizPlay', asking);
    show('quizResult', msg.phase === 'reveal');
    show('quizWait', msg.phase === 'countdown' || msg.phase === 'between');
    show('quizEnd', msg.phase === 'finished');
    toggle($('quizSection'), 'is-final', !!msg.finalQuestion && msg.phase !== 'finished');

    const inQuestion = asking || msg.phase === 'reveal';
    text('quizRound', !inQuestion ? '' : msg.finalQuestion ? tr('Last question ×2')
      : msg.totalQuestions ? tr('Question {n} of {total}', { n: msg.currentQuestion + 1, total: msg.totalQuestions }) : '');
    const secret = isSecret(msg);
    clearTimeout(truthTimer);
    if (secret) truthTimer = setTimeout(redraw, TV_SHOWS_MS - sinceStart(msg));
    text('quizScore', plays(msg) ? tr('{n} points', { n: msg.scores[state.playerId] - (secret && msg.roundResults?.[state.playerId]?.points || 0) }) : '');
    if (msg.phase !== 'countdown') stopQuizReadyCountdown();
    if (msg.phase !== 'question') stopClock();
    if (!asking) text('quizClock', '');

    if (asking) drawQuestion(msg, q);
    else if (msg.phase === 'reveal') drawReveal(msg, q, cameFromBefore);
    else if (msg.phase === 'countdown') drawCountdown(msg);
    else if (msg.phase === 'between') drawBetween(msg);
    else if (msg.phase === 'finished') drawEnd(msg);
    drawMedia(msg);
  }

  function drawQuestion(msg, q) {
    const answers = q?.answers || [];
    const words = q?.text || '';
    text('quizQuestion', words);
    data('quizQuestion', 'size', words.length > 170 ? 'xs' : words.length > 110 ? 's' : words.length > 60 ? 'm' : 'l');
    // Long answers get the whole width each, short ones the 2 by 2 of the TV.
    const wide = answers.some(a => String(a).length > 44 || String(a).split(/[\s-]+/).some(w => w.length > 14));
    toggle($('quizAnswers'), 'is-rows', wide);
    toggle($('quizAnswers'), 'is-two', answers.length === 2);

    const watching = !!state.pot && !plays(msg);      // paid players only
    const done = quiz.picked !== null || msg.phase === 'locked' || watching;
    const gone = msg.eliminatedAnswers || [];
    for (let i = 0; i < 4; i++) {
      const btn = $('quizAnswer' + i);
      show('quizAnswer' + i, i < answers.length);
      if (i >= answers.length) continue;
      const words = String(answers[i]);
      text('quizAnswerText' + i, words);
      data('quizAnswerText' + i, 'size', words.length > 60 ? 'xs' : words.length > 26 ? 's' : 'l');
      toggle(btn, 'is-gone', gone.includes(i));
      toggle(btn, 'is-picked', quiz.picked === i);
      toggle(btn, 'is-dim', done && !watching && quiz.picked !== i);
      btn.disabled = done || gone.includes(i);
      btn.setAttribute('aria-pressed', String(quiz.picked === i));
    }

    if (msg.phase === 'question' && msg.timeLeft != null && msg.timeTotal) startClock(msg.timeLeft, msg.timeTotal);
    drawTray(msg, answers.length, done, watching);
  }

  function drawTray(msg, count, done, watching) {
    toggle($('quizPlay'), 'is-locked', done);
    // Worth right now. The number itself is written by tick().
    const n = '<b id="quizWorthN"></b>';
    const before = $('quizWorth')._html;
    html('quizWorth', !total ? '' : quiz.frozen !== null ? tr('Your points stand still at {n}', { n }) : tr('Answer now for {n} points', { n }));
    if ($('quizWorth')._html && $('quizWorth')._html !== before) text('quizWorthN', worthNow(msg, secondsLeft()));
    const bonus = nextBonus(msg);
    text('quizWorthNote', [bonus ? tr('{n} of them for {streak} in a row', { n: bonus, streak: (msg.myStreak || 0) + 1 }) : '',
      msg.finalQuestion ? tr('the last question counts double') : ''].filter(Boolean).join(', '));

    const have = msg.myPowerups || {};
    show('quizPowers', POWERS.some(([type]) => type in have));     // a late joiner has none
    for (const [type, id, what] of POWERS) {
      const btn = $(id);
      const used = have[type] === false || Date.now() - (quiz.asked[type] || 0) < 1500;
      const on = type === 'double' ? quiz.armed : type === 'freeze' && quiz.frozen !== null;
      show(id, type in have && !(type === 'freeze' && msg.classic));
      toggle(btn, 'is-on', on);
      toggle(btn, 'is-used', used && !on);
      btn.disabled = done || used || (type === 'fifty' && count < 3);
      if (type === 'double') btn.setAttribute('aria-pressed', String(on));
      text(id + 'Note', on ? tr('On##power-up') : used ? tr('Used##power-up') : tr(what));
    }

    const answered = msg.answered || [];
    const everyone = Object.keys(msg.scores || {}).filter(id => !(msg.out || []).includes(id));
    text('quizLockedTitle', !done ? '' : watching ? tr('You are watching this round')
      : msg.phase === 'locked' ? tr('Everyone has answered') : tr('Locked in'));
    text('quizLockedWorth', done && quiz.picked !== null && msg.myPossiblePoints ? tr('{n} points if it is right', { n: msg.myPossiblePoints.points }) : '');
    text('quizLockedCount', done && msg.phase === 'question' && everyone.length > 1
      ? tr('{n} of {total} have answered', { n: everyone.filter(id => answered.includes(id)).length, total: everyone.length }) : '');
  }

  const sinceStart = msg => (msg.timeLeft == null || !msg.timeTotal ? Infinity : (msg.timeTotal - msg.timeLeft) * 1000);
  /** The reveal has begun, but the TV has not shown the answer yet: the phone must not tell first. */
  const isSecret = msg => msg.phase === 'reveal' && sinceStart(msg) < TV_SHOWS_MS;

  function drawReveal(msg, q, justNow) {
    const me = state.playerId;
    const mine = msg.roundResults?.[me];
    // Only what the server got counts. A tap that came too late is no answer.
    const answer = msg.playerAnswers?.[me] ?? msg.selectedAnswer ?? null;
    const late = answer == null && quiz.picked !== null;
    if (justNow) quiz.buzzAt = quiz.key;
    if (isSecret(msg)) { drawSecret(msg, q, answer); return; }
    const tone = mine ? 'right' : answer != null ? 'wrong' : 'none';
    const rightOnes = msg.correctPlayers || [];
    if (quiz.buzzAt === quiz.key && plays(msg)) buzz(mine ? [30, 50, 60] : 90);
    quiz.buzzAt = null;
    show('quizFact', true);

    const watching = !plays(msg) && answer == null;
    show('quizVerdict', !watching);
    data('quizVerdict', 'tone', tone);
    text('quizVerdictMark', tone === 'right' ? '✓' : tone === 'wrong' ? '✕' : '–');
    text('quizVerdictTitle', tone === 'right' ? tr('Right') : tone === 'wrong' ? tr('Wrong') : tr('No answer'));
    text('quizVerdictPoints', mine ? '+' + mine.points : '');
    let why = '';
    if (mine) {
      const quick = Object.values(msg.roundResults).every(r => r === mine || r.seconds > mine.seconds);
      why = [
        tr('{n} for right', { n: mine.base }),
        tr('{n} for speed', { n: mine.speed }),
        mine.double ? tr('×2 Double') : '',
        mine.final ? tr('×2 last question') : '',
        mine.bonus ? tr('{n} for {streak} in a row', { n: mine.bonus, streak: mine.streak }) : '',
      ].filter(Boolean).map(part => '<span>' + escapeHtml(part) + '</span>').join('');
      if (Object.keys(msg.scores).length > 1) {
        if (rightOnes.length === 1) why += '<span class="is-star">' + tr('Only you knew it') + '</span>';
        else if (quick) why += '<span class="is-star">' + tr('You were fastest') + '</span>';
      }
    } else if (tone === 'wrong') why = '<span>' + tr('No points this time') + '</span>';
    else if (!watching) why = '<span>' + (late ? tr('Your answer came too late') : tr('Time ran out')) + '</span>';
    html('quizVerdictWhy', why);

    const song = q?.media;
    text('quizAsked', q?.text || '');
    data('quizFact', 'k', msg.correctIndex);
    text('quizFactLabel', tone === 'right' ? tr('Your answer') : tr('Right answer'));
    text('quizFactText', msg.correctAnswer ?? q?.answers[msg.correctIndex] ?? '');
    show('quizMine', tone === 'wrong');
    if (tone === 'wrong') {
      data('quizMine', 'k', q ? q.answers.indexOf(answer) : -1);
      text('quizMineLabel', tr('Your answer'));
      text('quizMineText', answer);
    }
    picture('quizFactImage', !song && q?.image);

    const s = standing(msg);
    show('quizPlace', plays(msg) && s.total > 1);
    text('quizPlaceNow', placeText(s));
    text('quizPlaceGap', gapText(s));
    drawReactions(msg);
  }

  /** Everything but the answer, for the moment before the TV shows it. */
  function drawSecret(msg, q, answer) {
    show('quizVerdict', true);
    data('quizVerdict', 'tone', 'wait');
    text('quizVerdictMark', '');
    text('quizVerdictTitle', tr('Look at the TV'));
    text('quizVerdictPoints', '');
    html('quizVerdictWhy', '');
    text('quizAsked', q?.text || '');
    show('quizFact', false);
    show('quizMine', answer != null);
    text('quizMineLabel', tr('Your answer'));
    text('quizMineText', answer ?? '');
    data('quizMine', 'k', q && answer != null ? q.answers.indexOf(answer) : -1);
    show('quizPlace', false);
    drawReactions(msg);
  }

  function drawReactions(msg) {
    show('quizReacts', plays(msg));
    const mine = (msg.reactions || []).filter(r => r.playerId === state.playerId).length;
    quiz.sent = Math.max(quiz.sent, mine);
    const left = Math.max(0, REACTIONS - quiz.sent);
    text('quizReactsLeft', left ? tr('Send a reaction to the TV, {n} left', { n: left }) : tr('All reactions sent'));
    for (let i = 0; i < 6; i++) $('quizReact' + i).disabled = !left;
  }

  function drawCountdown(msg) {
    text('quizWaitTop', tr('Get ready'));
    startQuizReadyCountdown('quizWaitBig', msg.timeLeft);
    $('quizWaitBig')._text = null;                    // the countdown writes there itself
    toggle($('quizWait'), 'is-ready', true);
    text('quizWaitChange', '');
    text('quizWaitLine', tr('Right answers give points, and fast ones give more.'));
    text('quizWaitStreak', msg.classic ? '' : tr('Three right in a row starts a bonus.'));
    text('quizWaitNext', msg.totalQuestions ? tr('{n} questions', { n: msg.totalQuestions }) : '');
  }

  function drawBetween(msg) {
    const s = standing(msg), alone = s.total === 1, playing = plays(msg);
    toggle($('quizWait'), 'is-ready', false);
    if (playing && alone) {
      const right = msg.rightSoFar?.[state.playerId] ?? null;
      text('quizWaitTop', right === null ? tr('Your points') : tr('Right so far'));
      text('quizWaitBig', right === null ? s.mine : right + '/' + msg.currentQuestion);
      text('quizWaitLine', right === null ? '' : tr('{n} points', { n: s.mine }));
    } else {
      text('quizWaitTop', playing ? (s.place > 1 ? tr('Your place') : placeText(s)) : tr('You are watching this round'));
      text('quizWaitBig', playing ? s.place : '👀');
      text('quizWaitLine', playing ? gapText(s) : '');
    }
    const before = msg.previousPlaces?.[state.playerId], now = msg.places?.[state.playerId];
    const moved = playing && !alone && before && now ? before - now : 0;
    data('quizWaitChange', 'way', Math.sign(moved));
    text('quizWaitChange', !playing || alone || msg.currentQuestion < 2 ? '' : moved > 0 ? '▲ ' + tr('Up {n}', { n: moved })
      : moved < 0 ? '▼ ' + tr('Down {n}', { n: -moved }) : tr('Same place as before'));
    const streak = msg.myStreak || 0, bonus = nextBonus(msg);
    text('quizWaitStreak', msg.classic || !playing || streak < 2 ? ''
      : '🔥 ' + tr('{n} right in a row. The next one gives {bonus} extra.', { n: streak, bonus }));
    text('quizWaitNext', msg.finalQuestion ? tr('The last question is next. It counts double.')
      : tr('Next: question {n} of {total}', { n: msg.currentQuestion + 1, total: msg.totalQuestions }));
  }

  // ---- The ending --------------------------------------------------------------------------

  /** This phone's best score in this game. Counted once: the last state can come twice. */
  function record(msg) {
    const mine = msg.scores?.[state.playerId];
    // A game cut short does not count, and a pot game has other points.
    if (msg.surrenderedBy || msg.classic || !mine) return null;
    if (quiz.record) return quiz.record;
    const key = 'sh_quiz_best_' + state.gameType;
    let old = null;
    try {
      old = Number(localStorage.getItem(key)) || null;
      if (!old || mine > old) localStorage.setItem(key, String(mine));
    } catch { return null; }
    return (quiz.record = { old, mine });
  }

  function awardText(a) {
    switch (a.id) {
      case 'fastest': return '⚡ ' + tr('Fastest right answer: {n} s', { n: Number(a.value).toFixed(1) });
      case 'streak': return '🔥 ' + tr('Longest streak: {n} in a row', { n: a.value });
      case 'comeback': return '🚀 ' + tr('Biggest comeback: up {n} places', { n: a.value });
      case 'alone': return '💡 ' + tr('Knew what nobody else knew: {n}', { n: a.value });
      default: return '';
    }
  }

  function drawEnd(msg) {
    const me = state.playerId, playing = plays(msg);
    const out = [...(msg.out || []), ...(msg.surrenderedBy ? [msg.surrenderedBy] : [])];
    const s = standing(msg, { without: out });
    const alone = Object.keys(msg.scores || {}).length < 2;
    const won = !!msg.winner && msg.winner === me;
    let title, sub = '', mark = '🏁';
    if (msg.surrenderedBy) {
      title = won ? tr('You won') : tr('The game is over');
      sub = tr('{name} gave up', { name: nameOf(msg.surrenderedBy) });
      if (won) mark = '🥇';
    } else if (!playing) {
      title = tr('The game is over');
      sub = msg.winner ? tr('{name} won', { name: nameOf(msg.winner) }) : '';
    } else if (alone) {
      title = tr('Well played');
    } else {
      mark = ['🥇', '🥈', '🥉'][s.place - 1] || '🏁';
      title = s.place > 1 ? tr('Place {n} of {total}', { n: s.place, total: s.total }) : s.same.length ? tr('You share first place') : tr('You won');
      sub = gapText(s);
    }
    text('quizEndMark', mark);
    text('quizEndTitle', title);
    text('quizEndSub', sub);

    const own = msg.results?.[me];
    const bonus = msg.sessionPoints?.[me];
    const stat = (value, label) => '<div><b>' + escapeHtml(value) + '</b><span>' + escapeHtml(label) + '</span></div>';
    html('quizEndStats', !playing ? '' : stat(s.mine, tr('points##quiz')) +
      (own && !msg.surrenderedBy ? stat(own.right + '/' + msg.totalQuestions, tr('right##quiz')) : '') +
      (own && !msg.surrenderedBy && !msg.classic ? stat(own.bestStreak, tr('best streak')) : '') +
      (bonus ? stat('+' + bonus, tr('in the lobby##quiz')) : ''));

    const best = record(msg);
    toggle($('quizEndRecord'), 'is-new', !!best && !!best.old && best.mine > best.old);
    text('quizEndRecord', !best ? '' : !best.old ? tr('{n} is your record to beat next time', { n: best.mine })
      : best.mine > best.old ? tr('New record. Your old one was {n}.', { n: best.old })
      : best.mine === best.old ? tr('Level with your record')
      : tr('{n} points short of your record of {best}', { n: best.old - best.mine, best: best.old }));
    html('quizEndAwards', (msg.awards || []).filter(a => a.playerId === me).map(awardText).filter(Boolean)
      .map(t => '<li>' + escapeHtml(t) + '</li>').join(''));

    // A pot has its own way in to the next round: the pay step in the lobby.
    const again = !state.pot;
    show('quizAgain', again);
    toggle($('quizBack'), 'is-main', !again);
    const wants = Object.entries(state.gameSuggestions || {}).filter(([id, game]) => id !== me && game === state.gameType).map(([id]) => id);
    text('quizEndVotes', !again ? '' : state.votingActive ? tr('The topic vote is open')
      : wants.length === 1 ? tr('{name} wants to play again', { name: nameOf(wants[0]) })
      : wants.length ? tr('{n} want to play again', { n: wants.length }) : '');
  }

  /** The second half of a double tap would land on a game tile in the lobby. */
  function leave() {
    returnToLobby();
    const stop = e => { e.preventDefault(); e.stopPropagation(); };
    document.addEventListener('click', stop, true);
    setTimeout(() => document.removeEventListener('click', stop, true), 350);
  }

  /** An ordinary vote for the same game. It never takes a vote back: SUGGEST_GAME only says yes. */
  function playAgain() {
    if (tooEarly() || state.pot) return;
    const game = state.gameType, mine = (state.gameSuggestions || {})[state.playerId];
    leave();
    if (game && mine !== game) send({ type: 'SUGGEST_GAME', gameType: game });
    if (state.votingActive) showSection('categorySection');   // the others are already choosing a topic
  }

  // ---- Music Quiz: the clip plays on every phone (and the TV); one mute button per phone ---

  const SILENT_CLIP = 'data:audio/wav;base64,UklGRogAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YWQAAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICA';
  const phoneAudio = new Audio();
  const phoneMusicFade = createMusicFade(phoneAudio);
  let phoneAudioQuestion = null;
  let blocked = false;
  let muted = (() => { try { return localStorage.getItem('sh_music_muted') === '1'; } catch { return false; } })();
  phoneAudio.muted = muted;

  // Phones only allow sound after a tap: unlock this one reusable element on the first tap
  document.addEventListener('pointerdown', () => {
    if (phoneAudioQuestion) {
      phoneAudio.play().then(() => { blocked = false; drawSound(); }).catch(() => {});
      return;
    }
    phoneAudio.src = SILENT_CLIP;
    phoneAudio.play().catch(() => {});
  }, { once: true });

  function syncPhoneMusic(msg) {
    const q = msg.question;
    const preview = q && q.media && q.media.preview;
    const audible = msg.phase === 'question' || msg.phase === 'locked' || msg.phase === 'reveal';
    if (!preview || !audible) {
      if (!audible) stopPhoneMusic();
      return;
    }
    // Every state of the same question keeps the clip running
    if (q.id === phoneAudioQuestion) { phoneMusicFade.sync(msg); return; }
    if (msg.phase !== 'question') return;
    phoneAudioQuestion = q.id;
    blocked = false;
    phoneAudio.src = preview;
    phoneMusicFade.start(msg.timeLeft);
    phoneAudio.play().catch(() => { blocked = true; drawSound(); });
  }

  function stopPhoneMusic() {
    phoneMusicFade.stop();
    if (phoneAudioQuestion) phoneAudio.pause();
    phoneAudioQuestion = null;
    blocked = false;
  }

  function toggleMusicMute() {
    if (blocked) {
      phoneAudio.play().then(() => { blocked = false; drawSound(); }).catch(() => {});
      return;
    }
    muted = !muted;
    phoneAudio.muted = muted;
    try { localStorage.setItem('sh_music_muted', muted ? '1' : '0'); } catch { /* ignore */ }
    drawSound();
  }

  function drawSound() {
    const [icon, label, tone] = blocked ? ['fa-play', tr('Tap to hear'), 'blocked']
      : muted ? ['fa-volume-xmark', tr('Muted'), 'muted'] : ['fa-volume-high', tr('Sound on'), 'on'];
    data('musicBtn', 'tone', tone);
    text('musicBtnLabel', label);
    if ($('musicBtnIcon').className !== 'fa-solid ' + icon) $('musicBtnIcon').className = 'fa-solid ' + icon;
    if (quiz.msg?.phase !== 'reveal') {
      text('quizSongNote', blocked ? tr('Tap button to hear on phone · TV playing') : muted ? tr('Phone muted · Playing on TV') : tr('Playing on TV & Phone'));
    }
  }

  function picture(id, url) {
    const img = $(id);
    if (url && img._url !== url) { img._url = url; img.src = url; }
    show(id, !!url && img._failed !== url);
  }

  // The strip: sound during the question, the song at the reveal. The button never moves.
  function drawMedia(msg) {
    syncPhoneMusic(msg);
    const media = msg.question?.media;
    const on = !!media && (msg.phase === 'question' || msg.phase === 'locked' || msg.phase === 'reveal');
    show('quizMedia', on);
    if (!on) return;
    const known = msg.phase === 'reveal' && !isSecret(msg) && media.artist;
    picture('quizCover', known && media.cover);
    text('quizSongTitle', known ? media.title : tr('Listen & Guess') + (msg.question.category ? ' · ' + tr(msg.question.category) : ''));
    if (msg.phase === 'reveal') text('quizSongNote', known ? media.artist : '');
    drawSound();
  }

  // ---- Taps --------------------------------------------------------------------------------

  function answer(i) {
    const msg = quiz.msg, q = msg?.question;
    if (msg?.phase !== 'question' || tooEarly() || quiz.picked !== null || !q || i >= q.answers.length) return;
    if ((msg.eliminatedAnswers || []).includes(i) || (state.pot && !plays(msg))) return;
    buzz(35);
    quiz.picked = i;
    quiz.pickedAt = Date.now();
    quiz.pickedMove = 'qz-' + quiz.pickedAt.toString(36) + '-' + Math.random().toString(36).slice(2, 8);
    // The answer's text, not its number: the engine compares it with the right one.
    act({ type: 'answer', answerId: q.answers[i], ...(quiz.armed ? { powerupType: 'double' } : {}), moveId: quiz.pickedMove });
    redraw();
  }

  function usePower(type) {
    const msg = quiz.msg;
    if (msg?.phase !== 'question' || tooEarly() || quiz.picked !== null || !msg.myPowerups?.[type]) return;
    if (Date.now() - (quiz.asked[type] || 0) < 1500) return;
    buzz(15);
    if (type === 'double') quiz.armed = !quiz.armed;
    else {
      quiz.asked[type] = Date.now();
      act({ type: type === 'fifty' ? 'useFifty' : 'useFreeze' });
    }
    redraw();
  }

  function react(i) {
    const msg = quiz.msg;
    if (msg?.phase !== 'reveal' || tooEarly() || !plays(msg) || quiz.sent >= REACTIONS) return;
    buzz(15);
    quiz.sent += 1;
    act({ type: 'react', reaction: i });
    const btn = $('quizReact' + i);
    btn.classList.remove('is-sent');
    void btn.offsetWidth;                             // plays the little jump again
    btn.classList.add('is-sent');
    drawReactions(msg);
  }

  for (let i = 0; i < 4; i++) $('quizAnswer' + i).addEventListener('click', () => answer(i));
  for (let i = 0; i < 6; i++) $('quizReact' + i).addEventListener('click', () => react(i));
  for (const [type, id] of POWERS) $(id).addEventListener('click', () => usePower(type));
  $('musicBtn').addEventListener('click', toggleMusicMute);
  $('quizAgain').addEventListener('click', playAgain);
  $('quizBack').addEventListener('click', () => { if (!tooEarly()) leave(); });
  for (const id of ['quizCover', 'quizFactImage']) $(id).addEventListener('error', () => { $(id)._failed = $(id)._url; show(id, false); });

  // ---- The plugin --------------------------------------------------------------------------

  function render(msg) {
    quiz.msg = msg;
    quiz.at = Date.now();
    draw(msg);
  }

  /** The same state again (a tap, a vote in the lobby, another language), with the clock where it is now. */
  function redraw() {
    const msg = quiz.msg;
    if (!msg) return;
    draw(msg.timeLeft == null ? msg : { ...msg, timeLeft: Math.max(0, msg.timeLeft - (Date.now() - quiz.at) / 1000) });
  }

  function clear() {
    clearTimeout(truthTimer);
    stopClock();
    stopQuizReadyCountdown();
    stopPhoneMusic();
    total = 0;
    quiz = fresh();
  }

  SH.registerGame('quiz', { section: 'quizSection', ownEnding: true, render, redraw, onEnter: clear, reset: clear });
})();
