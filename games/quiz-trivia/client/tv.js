// Quiz on the TV. Music Quiz and the custom quizzes use it too. It decides what happens when;
// SH.quizStage (public/js/quiz-stage.js) draws it. Every message holds the whole state and the same
// phase comes many times, so one-time things are tied to the phase and its question (`moment`).
(function () {
  const REACTIONS = ['😂', '😱', '👏', '🔥', '😭', '🤯'];
  const REVEAL_SEC = 7.5, BETWEEN_SEC = 5;
  // Milliseconds into the reveal. The record of Music Quiz opens with the right answer (quiz-record.js).
  const RESULT_WAIT_MS = 1500;
  const AT = { wrong: 600, wrongGap: 250, right: 1400, land: 1900, points: 2900, picture: 3500, streak: 3800 };
  const STRIP_MS = 2500, STRIP_OUT_MS = 250;   // the strip with the news has the end of the reveal (STRIP_SEC in quiz-narrator.js)
  const CLOSE = 150;                           // points between the first two that are news
  const FINAL_AT = 2800;   // ms into the standings: "Last question"

  const narrator = createQuizNarrator(speaking => SH.duckMusic(speaking));
  narrator.prepareIntro('quiz', SH.lastSettings().language);
  document.addEventListener('pointerdown', () => narrator.retry());
  document.addEventListener('keydown', () => narrator.retry());

  /* ---------- The song of Music Quiz: it plays on the TV only ---------- */
  const song = { audio: null, id: null, fade: null };

  function syncSong(msg) {
    const asking = msg.phase === 'question' || msg.phase === 'locked';
    if (!asking && msg.phase !== 'reveal') { stopSong(); return; }
    const q = msg.question, preview = q?.media?.preview;
    if (!preview) return;
    // More messages about the same question keep the clip running. "Locked" is its last second.
    if (q.id === song.id) { song.fade.sync(msg); return; }
    if (msg.phase !== 'question') return;
    stopSong();
    song.id = q.id;
    song.audio = new Audio(preview);
    song.audio.muted = isMuted;
    song.fade = createMusicFade(song.audio);
    song.fade.start(msg.timeLeft);
    song.audio.play().catch(showUnlock);
  }
  function stopSong() {
    song.fade?.stop();
    song.audio?.pause();
    song.fade = song.audio = song.id = null;
    hideUnlock();
  }
  // Browsers play no sound until the page has been touched once.
  function showUnlock() {
    if (!song.audio || document.getElementById('soundUnlock')) return;
    const button = document.createElement('button');
    button.id = 'soundUnlock';
    button.className = 'qs-unlock';
    button.textContent = tr('Tap to turn on the sound');
    button.onclick = () => { song.audio?.play().catch(() => {}); hideUnlock(); };
    document.body.appendChild(button);
  }
  function hideUnlock() { document.getElementById('soundUnlock')?.remove(); }

  /* ---------- What is remembered between two messages ---------- */
  const fresh = () => ({
    stage: null, moment: null, answered: new Set(), badges: new Set(), reaction: 0, pointsShown: true,
    streaks: null, record: null, picture: null, last: null, ended: false, ending: null,
  });
  let now = fresh();

  const sound = name => { SH.quizSound?.(name); };
  const nameOf = (msg, id) => state.playerNames?.[id] || msg.playerNames?.[id] || tr('Player');
  /** For the one line at the top. */
  const shortName = (msg, id) => { const n = nameOf(msg, id); return n.length > 14 ? n.slice(0, 13).trim() + '…' : n; };
  const face = id => SH.avatarSvg(state.playerAvatars?.[id] || '👤', { size: 96 });
  const seconds = n => {
    const s = Number(n || 0).toFixed(1);
    return SH.settings().language === 'sv' ? s.replace('.', ',') : s;
  };

  /** The stage, made when it is first needed: the page may have emptied the game area since. */
  function stageFor() {
    const music = state.gameType === 'music-quiz';
    const had = now.stage;
    now.stage = SH.quizStage(document.getElementById('gameContent'), {
      colour: shGame(state.gameType)?.theme?.color || (music ? '#a78bfa' : '#38bdf8'), kind: music ? 'music' : 'quiz',
    });
    if (now.stage !== had) SH.quizSound?.load?.();   // before the first of them is needed
    return now.stage;
  }

  /** Everybody's place among those still in the game; who gave up comes last. */
  function placesFrom(scores, out) {
    const ids = Object.keys(scores), playing = ids.filter(id => !out.includes(id));
    return Object.fromEntries(ids.map(id => [id, out.includes(id)
      ? playing.length + 1
      : 1 + playing.filter(o => scores[o] > scores[id]).length]));
  }
  const scoresBefore = msg => Object.fromEntries(Object.entries(msg.scores || {}).map(([id, n]) => [id, n - (msg.lastPoints?.[id] || 0)]));

  /** The podiums. Until the points have been handed out, the reveal shows the old totals. */
  function drawPeople(s, msg, quiet) {
    const held = msg.phase === 'reveal' && !now.pointsShown, out = msg.out || [];
    const scores = held ? scoresBefore(msg) : msg.scores || {};
    const places = placesFrom(scores, out);
    const streaks = held ? now.streaks || {} : msg.streaks || {};
    s.people(Object.keys(scores).map(id => ({
      id, name: nameOf(msg, id), avatarHtml: face(id), score: scores[id], place: places[id],
      streak: msg.classic ? 0 : streaks[id] || 0, out: out.includes(id),
    })), { quiet });
    if (!held) now.streaks = { ...msg.streaks };
  }

  function drawQuestion(s, msg) {
    const q = msg.question || {};
    s.title(q.text || '');
    s.cards((q.answers || []).map((text, i) => ({ key: i, ...SH.quizStage.ANSWERS[i], text })));
    if (q.media && SH.quizRecord) {
      now.record ||= SH.quizRecord();
      s.media(now.record.el);
    } else if (!now.picture) s.media(null);
  }

  function drawBadges(s, msg, quiet) {
    for (const [id, kinds] of Object.entries(msg.powerupsUsed || {})) for (const kind of kinds) {
      const key = id + ':' + kind;
      if (now.badges.has(key)) continue;
      now.badges.add(key);
      s.badge(id, kind);
      if (!quiet) sound(kind === 'freeze' ? 'freeze' : 'pop');
    }
  }

  /* ---------- The phases ---------- */
  function countdown(s, msg) {
    const info = shGame(state.gameType) || {};
    const lines = [tr('The faster you answer, the more points you get')];
    if (!msg.classic) {
      lines.push(tr('Three right in a row gives extra points'));
      if (!(msg.totalQuestions < 3)) lines.push(tr('The last question counts double'));
    }
    s.countdown(msg.timeLeft ?? 5, { title: tr(info.title || info.label || 'Quiz'), lines });
    s.head({});
    drawPeople(s, msg, true);
  }

  function question(s, msg, isNew) {
    if (isNew) {
      now.answered = new Set();
      now.badges = new Set();
      now.picture = null;
      s.clearLanded();
      s.locked([]);
      s.gain(null);
      (msg.question?.answers || []).forEach((_, i) => s.cardState(i, 'normal'));
    }
    s.scene('question');
    drawPeople(s, msg, isNew);
    drawQuestion(s, msg);
    if (msg.phase === 'locked') { s.clock(null); s.status(tr('Everyone has answered')); }
    else if (msg.timeLeft != null && msg.timeTotal) s.clock(msg.timeLeft, msg.timeTotal);
    // Answers that were there when the page loaded are no news.
    const quiet = isNew && (msg.answered || []).length > 0;
    const news = (msg.answered || []).filter(id => !now.answered.has(id));
    s.locked(msg.answered || [], { quiet });
    now.answered = new Set(msg.answered || []);
    if (news.length && !quiet) sound('lock');
    drawBadges(s, msg, quiet);
  }

  function pictureOf(q) {
    if (!q.image || q.media) return null;
    const box = document.createElement('div'), img = document.createElement('img');
    box.className = 'qs-picture';
    img.alt = '';
    img.onerror = () => { if (now.picture === box) { now.picture = null; now.stage?.media(null); } };
    img.src = q.image;
    box.appendChild(img);
    if (q.imageCaption) {
      const caption = document.createElement('span');
      caption.className = 'qs-caption';
      caption.textContent = q.imageCaption;
      box.appendChild(caption);
    }
    return box;
  }

  function reveal(s, msg, isNew) {
    if (!isNew) {
      drawPeople(s, msg, false);
      drawReactions(s, msg);
      return;
    }
    const q = msg.question || {}, results = msg.roundResults || {}, picks = msg.playerAnswers || {};
    const past = Math.max(0, ((msg.timeTotal || REVEAL_SEC) - (msg.timeLeft ?? REVEAL_SEC)) * 1000);
    now.pointsShown = false;
    now.picture = null;
    s.scene('reveal');
    s.clock(null);
    drawPeople(s, msg, true);
    drawQuestion(s, msg);
    s.locked(msg.answered || Object.keys(picks), { quiet: true });
    drawBadges(s, msg, true);
    now.reaction = past > 500 ? Math.max(0, ...(msg.reactions || []).map(r => r.n)) : now.reaction;

    // What is already over is drawn at once and without a sound.
    const step = (at, fn) => {
      if (past - at > 300) fn(true);
      else s.later(Math.max(0, at - past), () => fn(false));
    };
    const texts = q.answers || [], wrong = texts.map((_, i) => i).filter(i => i !== msg.correctIndex);
    const right = Object.keys(picks).filter(id => results[id]);
    // Answers come in the order they were given, so the first of the best is the fastest.
    const fastest = right.length > 1 ? right.reduce((best, id) => (results[id].speed > results[best].speed ? id : best)) : null;
    const picture = pictureOf(q);

    s.status(past < AT.right ? tr('The right answer is') : '');
    if (past < 300) sound('drum');
    wrong.forEach((i, k) => step(AT.wrong + k * AT.wrongGap, quiet => { s.cardState(i, 'wrong'); if (!quiet) sound('wrong'); }));
    step(AT.right, quiet => {
      s.cardState(msg.correctIndex, 'right');
      s.status(!Object.keys(msg.scores || {}).length ? '' : right.length ? '' : tr('Nobody got this one'));
      if (!quiet) sound('right');
    });
    const land = extra => texts.forEach((text, i) => {
      const ids = Object.keys(picks).filter(id => picks[id] === text);
      if (ids.length) s.land(i, ids, i === msg.correctIndex ? extra : { quiet: extra.quiet });
    });
    step(AT.land, quiet => { land({ quiet }); if (!quiet && Object.keys(picks).length) sound('pop'); });
    step(AT.points, quiet => {
      now.pointsShown = true;
      const points = Object.fromEntries(right.map(id => [id, results[id].points]));
      drawPeople(s, { ...msg, ...latest(msg) }, quiet);
      if (!right.length) return;
      land({ quiet: true, points, fastest });
      s.gain(points, { quiet });
      s.status(fastest
        ? tr('{name} was fastest: {n} s', { name: shortName(msg, fastest), n: seconds(results[fastest].seconds) })
        : tr('{name} answered in {n} s', { name: shortName(msg, right[0]), n: seconds(results[right[0]].seconds) }));
      if (!quiet) sound('points');
    });
    if (picture) {
      now.picture = picture;
      step(AT.picture, () => { if (now.picture === picture) s.media(picture); });
    }
    const hot = right.filter(id => results[id].bonus).sort((a, b) => results[b].streak - results[a].streak);
    if (hot.length) step(AT.streak, quiet => {
      const best = results[hot[0]];
      s.status(tr('{name}: {n} in a row gives {p} extra', { name: shortName(msg, hot[0]), n: best.streak, p: best.bonus }));
      if (!quiet) sound('streak');
    });
    // The strip needs the points handed out first; a custom quiz may have a reveal too short for it.
    const total = (msg.timeTotal || REVEAL_SEC) * 1000, at = Math.max(AT.points + 600, total - STRIP_MS);
    if (msg.straightOn && total - at >= 1400) {
      step(at, quiet => {
        const news = newsOf({ ...msg, ...latest(msg) });
        if (!news) return;
        s.strip(news, { quiet });
        if (!quiet) sound('climb');
      });
      s.later(Math.max(0, total - STRIP_OUT_MS - past), () => s.strip(null));
    }
    drawReactions(s, msg);
  }

  /** The top three and the one thing worth telling, or null while nobody has points. */
  function newsOf(msg) {
    const scores = msg.scores || {}, out = msg.out || [];
    const places = placesFrom(scores, out), was = placesFrom(scoresBefore(msg), out);
    const ids = Object.keys(scores).filter(id => !out.includes(id)).sort((a, b) => scores[b] - scores[a]);
    if (!ids.length || !scores[ids[0]]) return null;
    const name = id => shortName(msg, id), [a, b] = ids;
    const climb = id => was[id] - places[id];
    const climber = ids.reduce((best, id) => (climb(id) > climb(best) ? id : best));
    const gap = b ? scores[a] - scores[b] : 0;
    const news = !b ? (msg.rightSoFar ? (msg.rightSoFar[a] || 0) + '/' + (msg.currentQuestion + 1) + ' ' + tr('right so far') : '')
      : gap && was[a] > 1 ? tr('{name} takes the lead', { name: name(a) })
      : climb(climber) > 1 ? tr('{name} climbs {n} places', { name: name(climber), n: climb(climber) })
      : !gap ? tr('{a} and {b} share the lead', { a: name(a), b: name(b) })
      : gap <= CLOSE ? tr('Only {n} points between {a} and {b}', { n: gap, a: name(a), b: name(b) })
      : tr('{name} leads by {n} points', { name: name(a), n: gap });
    return { top: ids.filter(id => scores[id] > 0).slice(0, 3).map(id => ({ name: name(id), avatarHtml: face(id), score: scores[id], place: places[id] })), news };
  }
  /** Who has left since the reveal began, from the newest message. */
  const latest = msg => (now.last?.phase === 'reveal' && now.last.currentQuestion === msg.currentQuestion ? { out: now.last.out, scores: now.last.scores } : {});

  function drawReactions(s, msg) {
    const news = (msg.reactions || []).filter(r => r.n > now.reaction);
    for (const r of news) {
      now.reaction = Math.max(now.reaction, r.n);
      if (REACTIONS[r.e]) s.react(r.playerId, REACTIONS[r.e]);
    }
    if (news.length) sound('pop');
  }

  function between(s, msg, isNew) {
    const past = Math.max(0, ((msg.timeTotal || BETWEEN_SEC) - (msg.timeLeft ?? BETWEEN_SEC)) * 1000);
    const scores = msg.scores || {}, ids = Object.keys(scores), out = msg.out || [];
    now.pointsShown = true;
    s.scene('standings');
    drawPeople(s, msg, true);
    const quiet = isNew && past > 1200;
    if (ids.length === 1) {
      const id = ids[0], facts = [];
      if (msg.rightSoFar) facts.push({ value: (msg.rightSoFar[id] || 0) + '/' + msg.currentQuestion, label: tr('right so far') });
      if (!msg.classic) facts.push({ value: msg.streaks?.[id] || 0, label: tr('right in a row') });
      s.solo({ name: nameOf(msg, id), avatarHtml: face(id), score: scores[id], points: msg.lastPoints?.[id] || 0, facts }, { quiet });
    } else {
      const places = placesFrom(scores, out), was = placesFrom(scoresBefore(msg), out);
      const top = Math.max(...ids.filter(id => !out.includes(id)).map(id => scores[id]), 0);
      s.standings(ids.map(id => ({
        id, name: nameOf(msg, id), avatarHtml: face(id), score: scores[id], points: msg.lastPoints?.[id] || 0,
        place: places[id], was: was[id], streak: msg.classic ? 0 : msg.streaks?.[id] || 0,
        gap: out.includes(id) ? null : top - scores[id], out: out.includes(id),
      })), { quiet });
    }
    if (!isNew) return;
    if (!quiet && Object.values(msg.lastPoints || {}).some(Boolean)) s.later(SH.quizStage.CLIMB_MS, () => sound('climb'));
    if (msg.finalQuestion && past < FINAL_AT + 300) s.later(Math.max(0, FINAL_AT - past), () => {
      s.big(tr('Last question'), tr('Counts double'));
      sound('final');
    });
  }

  /** The end is sent twice, and only the second message has the awards and results: wait for that one. */
  function finished(s, msg) {
    clearTimeout(now.endTimer);
    if (now.ended) return;
    if (!msg.awards && !msg.surrenderedBy && !msg.late) { now.endTimer = setTimeout(() => finished(s, { ...msg, late: true }), RESULT_WAIT_MS); return; }
    now.ended = true;
    // After a surrender the message holds little more than the winner.
    const all = { ...msg, scores: msg.scores || now.last?.scores || {}, out: msg.out || now.last?.out || [] };
    if (all.surrenderedBy && !all.out.includes(all.surrenderedBy)) all.out = [...all.out, all.surrenderedBy];
    const ids = Object.keys(all.scores), names = Object.fromEntries(ids.map(id => [id, nameOf(msg, id)]));
    s.scene('end');
    s.head({});
    try {
      now.ending = SH.quizEnding(s.stageEl, { colour: shGame(state.gameType)?.theme?.color, ...SH.quizEnding.data(all, names, face) });
    } catch {
      const line = document.createElement('div');
      line.className = 'qs-plain-end';
      line.textContent = msg.winner ? tr('{name} wins', { name: nameOf(msg, msg.winner) }) : tr('The quiz is over');
      s.stageEl.appendChild(line);
    }
  }

  function render(msg) {
    syncSong(msg);
    narrator.sync({ ...msg, gameType: state.gameType });
    const s = stageFor();
    // `between` already counts the next question.
    const moment = (msg.phase === 'locked' ? 'question' : msg.phase) + ':' + (msg.question?.id ?? '') + ':' + msg.currentQuestion;
    const isNew = moment !== now.moment;
    now.moment = moment;
    if (msg.phase !== 'finished') {
      now.last = msg;
      if (msg.phase !== 'countdown') s.head({
        left: msg.totalQuestions ? tr(msg.phase === 'between' ? 'Next: question {n} of {total}' : 'Question {n} of {total}', { n: (msg.currentQuestion || 0) + 1, total: msg.totalQuestions }) : '',
        right: msg.question?.category && !msg.question.media ? tr(shCategoryLabel(msg.question.category)) : '',
        hot: msg.phase === 'between' ? (msg.currentQuestion < msg.totalQuestions - 1 ? tr('Halftime') : '') : msg.finalQuestion ? tr('Counts double') : '',
      });
    }
    if (msg.phase === 'countdown') { countdown(s, msg); }
    else if (msg.phase === 'question' || msg.phase === 'locked') question(s, msg, isNew);
    else if (msg.phase === 'reveal') reveal(s, msg, isNew);
    else if (msg.phase === 'between') between(s, msg, isNew);
    else if (msg.phase === 'finished') finished(s, msg);
    now.record?.sync(msg);
  }

  function leave() {
    clearTimeout(now.endTimer);
    narrator.stop();
    stopSong();
    now.ending?.destroy?.();
    now.record?.destroy();
    now.stage?.destroy();
    now = fresh();
  }

  SH.registerGame('quiz', {
    immersive: true,
    endMs: 10000,
    figures: 'portraits',
    render,
    onEnter() {
      narrator.stop();
      narrator.prepareIntro(state.gameType, SH.settings().language);
    },
    onLeave: leave,
    onMute(muted) {
      narrator.setMuted(muted);
      if (song.audio) song.audio.muted = muted;
    },
  });
})();
