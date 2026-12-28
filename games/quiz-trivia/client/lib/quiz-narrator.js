// One TV host voice per countdown/question/reveal. Stale requests never play over a new phase.
const QUIZ_INTRO_TEXT = 'Welcome to the Small Hours Quiz Challenge! Here we go... 3, 2, 1!';
const MUSIC_QUIZ_INTRO_TEXT = 'Welcome to the Small Hours Music Quiz! Listen closely... 3, 2, 1!';
// The server prepares exactly these lines (LINES in src/fetcher/cached-narration.js): keep them in step.
const QUIZ_HOST_LINES = {
  en: { quiz: QUIZ_INTRO_TEXT, music: MUSIC_QUIZ_INTRO_TEXT, reveal: answer => 'The answer is... ' + answer + '!' },
  sv: {
    quiz: 'Välkommen till frågesporten i Small Hours! Då kör vi... 3, 2, 1!',
    music: 'Välkommen till musikquizet i Small Hours! Lyssna noga... 3, 2, 1!',
    reveal: answer => 'Rätt svar är... ' + answer + '!',
  },
};
const quizHostLines = language => QUIZ_HOST_LINES[language] || QUIZ_HOST_LINES.en;
// How long a slow clip may take before the browser voice reads instead.
const QUIZ_VOICE_WAIT_MS = { countdown: 2000, question: 3000, reveal: 2400 };

// What the host says now and then, after the answer or between two questions. Fixed texts that the
// server makes once per language (COMMENTS in src/fetcher/cached-narration.js): keep them in step.
const QUIZ_COMMENTS = {
  en: {
    streak: 'Three in a row.', everyone: 'Everyone got that one.', nobody: 'Nobody got that one.',
    alone: 'Only one of you knew that.', fast: 'That was fast.', leader: 'New leader.',
    close: 'Close at the top.', halfway: 'Halfway there.', last: 'Last question.',
    lastDouble: 'Last question. It counts double.', winner: 'And the winner is...',
  },
  sv: {
    streak: 'Tre rätt i rad.', everyone: 'Alla hade rätt.', nobody: 'Ingen hade rätt.',
    alone: 'Bara en av er kunde det.', fast: 'Det gick fort.', leader: 'Ny ledare.',
    close: 'Jämnt i toppen.', halfway: 'Halvvägs.', last: 'Sista frågan.',
    lastDouble: 'Sista frågan. Den räknas dubbelt.', winner: 'Och vinnaren är...',
  },
};
const quizComments = language => QUIZ_COMMENTS[language] || QUIZ_COMMENTS.en;
const COMMENT_REST = 2;          // questions from one comment to the next: at most every second question
const COMMENT_AGAIN = 5;         // questions before the same line may come again
const COMMENT_FAST_SEC = 2.5;    // a right answer within this is "fast"
const COMMENT_CLOSE = 150;       // points between the first two that are "close"
const COMMENT_AIR_MS = 400;      // quiet left between a comment and the next phase
// When a comment starts, counted from the phase. The standings need a moment to climb before
// the voice gives the new leader away.
const COMMENT_DELAY_MS = { leader: 1700, close: 1700 };
const COMMENT_DELAY_DEFAULT_MS = 350;
const STRIP_SEC = 2.5;           // a reveal that leads straight to a question ends with the strip of news (STRIP_MS in tv.js)
const STRIP_COMMENT_MS = 350;    // the strip is in the picture before the voice tells
const COMMENT_BREATH_MS = 250;   // between the answer and its comment
const COMMENT_LATE_MS = 900;     // a clip that is not there this long after its moment is left out

/**
 * The one line that fits this moment (a key of QUIZ_COMMENTS), or null for the many moments without.
 * said: { line: number of the question it was last said after }. Pure, and safe with any message.
 */
function pickQuizComment(msg, said = {}) {
  const scores = msg.scores || {};
  const players = Object.keys(scores).filter(id => !(msg.out || []).includes(id));
  const many = players.length > 1;
  const top = players.map(id => scores[id]).sort((a, b) => b - a);
  if (msg.phase === 'finished') {
    return many && msg.winner && !msg.surrenderedBy && top[0] > top[1] ? 'winner' : null;
  }
  const isBetween = msg.phase === 'between';
  if ((!isBetween && msg.phase !== 'reveal') || !(msg.currentQuestion >= 0)) return null;
  // `between` already counts the next question; both belong to the one just answered.
  const now = isBetween ? msg.currentQuestion - 1 : msg.currentQuestion;
  if (isBetween && msg.finalQuestion && !msg.classic) return 'lastDouble';
  if (isBetween && msg.totalQuestions > 1 && msg.currentQuestion === msg.totalQuestions - 1) return 'last';
  if (now - Math.max(...Object.values(said), -COMMENT_REST) < COMMENT_REST) return null;
  const fits = [], race = [];
  const before = msg.previousPlaces || {}, places = msg.places || {};
  const first = players.filter(id => places[id] === 1);
  if (many && first.length === 1 && before[first[0]] > 1) race.push('leader');
  if (many && now >= 2 && top[1] > 0 && top[0] - top[1] <= COMMENT_CLOSE) race.push('close');
  if (isBetween) {
    fits.push(...race.filter(line => line === 'leader'));
    if (msg.totalQuestions >= 6 && msg.currentQuestion === Math.ceil(msg.totalQuestions / 2)) fits.push('halfway');
    fits.push(...race.filter(line => line === 'close'));
  } else if (Array.isArray(msg.correctPlayers)) {
    const right = msg.correctPlayers.filter(id => players.includes(id));
    // Freeze stops the clock that the points use, so those seconds do not tell how fast it was.
    const isFast = id => msg.roundResults?.[id]?.seconds <= COMMENT_FAST_SEC && !msg.powerupsUsed?.[id]?.includes('freeze');
    if (!msg.classic && right.some(id => msg.streaks?.[id] === 3)) fits.push('streak');
    if (players.length > 2 && right.length === 1) fits.push('alone');
    if (many && !right.length && msg.answered?.length) fits.push('nobody');
    if (right.some(isFast)) fits.push('fast');
    if (many && right.length === players.length) fits.push('everyone');
    if (msg.straightOn) fits.push(...race);   // no standings after this one: the strip tells it
  }
  return fits.find(line => !(now - said[line] < COMMENT_AGAIN)) || null;
}

function createQuizNarrator(onSpeaking = () => {}) {
  let currentKey = null;
  let revision = 0;
  let clip = null;
  let waitTimer = null;
  let muted = false;
  let blocked = false;
  let expiresAt = 0;
  let spokenFallback = null;
  let answering = false;       // everybody has answered: nothing new starts until the reveal
  let byBrowser = false;       // the last line came from the browser voice
  let said = {};
  let comment = null;          // the line for this phase, until it is said or left out
  let commentTimer = null;
  let lastPhase = null;
  const commentClips = {};
  const commentLoading = {};
  const introClips = {};
  const introLoading = {};
  function introKeyFor(gameType) {
    return gameType === 'music-quiz' ? 'music-quiz' : 'quiz';
  }
  function introTextFor(introKey, language) {
    return quizHostLines(language)[introKey === 'music-quiz' ? 'music' : 'quiz'];
  }
  // One ready clip per game and language.
  const clipKey = (introKey, language) => introKey + (language === 'sv' ? ':sv' : '');
  function browserVoice(text, requestRevision, isCountdown, language) {
    if (requestRevision !== revision || answering || muted || Date.now() >= expiresAt ||
        typeof speechSynthesis === 'undefined' || typeof SpeechSynthesisUtterance === 'undefined') return;
    const utterance = new SpeechSynthesisUtterance(text);
    const voices = speechSynthesis.getVoices();
    const swedish = language === 'sv';
    const fitting = voices.filter(voice => (swedish ? /^sv\b|^sv[-_]/i : /^en[-_]/i).test(voice.lang));
    utterance.voice = fitting.find(voice => /Google UK English Male|Microsoft Ryan|Microsoft Guy|Daniel|Ryan|Alex/i.test(voice.name)) || fitting[0] || null;
    utterance.lang = utterance.voice?.lang || (swedish ? 'sv-SE' : 'en-GB');
    utterance.rate = isCountdown ? 1.15 : 1.02;
    utterance.pitch = 0.94;
    utterance.onstart = () => { if (requestRevision === revision) onSpeaking(true); };
    utterance.onend = utterance.onerror = () => { if (requestRevision === revision) afterLine(); };
    byBrowser = true;
    spokenFallback = utterance;
    speechSynthesis.speak(utterance);
  }
  function clearWait() {
    if (waitTimer) { clearTimeout(waitTimer); waitTimer = null; }
  }
  // Without voices (some TV WebViews) a late clip beats no voice at all, so nothing replaces it.
  function canUseBrowserVoice() {
    return typeof setTimeout !== 'undefined' && typeof speechSynthesis !== 'undefined' &&
      typeof SpeechSynthesisUtterance !== 'undefined' && speechSynthesis.getVoices().length > 0;
  }
  // The answer has been read: the comment follows it, or the voice rests.
  function afterLine() {
    if (!comment?.afterAnswer) { onSpeaking(false); return; }
    const wait = comment.notBefore - Date.now();
    if (wait > 1000) onSpeaking(false);
    commentTimer = setTimeout(sayComment, Math.max(COMMENT_BREATH_MS, wait));   // the music stays low over a short breath
  }
  function leaveOutComment() {
    comment = null;
    onSpeaking(false);
  }
  const commentKey = (line, language) => (language === 'sv' ? 'sv:' : 'en:') + line;
  function loadComment(line, language) {
    const key = commentKey(line, language);
    if (!line || typeof fetch === 'undefined' || commentClips[key] || commentLoading[key]) return;
    commentLoading[key] = true;
    fetch('/api/tts', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: quizComments(language)[line], style: 'game-show', language }),
    }).then(response => (response.ok ? response.json() : null)).then(data => {
      if (!data?.url) return;
      const audio = new Audio(data.url);
      audio.preload = 'auto';
      commentClips[key] = audio;
    }).catch(() => {}).finally(() => { commentLoading[key] = false; });
  }
  const fitsBefore = seconds => Date.now() + seconds * 1000 + COMMENT_AIR_MS <= expiresAt;
  /** Say it now, or not at all: a comment never waits, is never cut off and never changes the voice. */
  function sayComment() {
    commentTimer = null;
    const { line, language, round } = comment;
    const text = quizComments(language)[line];
    const audio = commentClips[commentKey(line, language)];
    if (byBrowser && fitsBefore(0.6 + text.length * 0.08)) {
      comment = null;
      said[line] = round;
      browserVoice(text, revision, false, language);
      return;
    }
    if (byBrowser || !audio || !(audio.duration > 0) || !fitsBefore(audio.duration)) { leaveOutComment(); return; }
    comment = null;
    said[line] = round;
    audio.currentTime = 0;
    startClip(audio, revision, false, true);
  }
  /** Between the questions and at the end nothing else is said, so a late clip gets a little time. */
  function sayCommentIn(ms, lateBy = 0) {
    commentTimer = setTimeout(() => {
      const audio = commentClips[commentKey(comment.line, comment.language)];
      if (!byBrowser && !(audio?.duration > 0) && lateBy < COMMENT_LATE_MS) sayCommentIn(100, lateBy + 100);
      else sayComment();
    }, ms);
  }
  function chooseComment(msg) {
    const isReveal = msg.phase === 'reveal';
    const language = msg.language || msg.question?.language;
    const round = msg.phase === 'finished' ? Infinity : isReveal ? msg.currentQuestion : msg.currentQuestion - 1;
    if (Object.values(said).some(at => at > round)) said = {};   // a new game whose countdown was missed
    // A page that opens at the ending has missed the moment.
    const line = msg.phase === 'finished' && !lastPhase ? null : pickQuizComment(msg, said);
    if (line) {
      const withStrip = isReveal && (line === 'leader' || line === 'close');
      comment = { line, language, afterAnswer: isReveal, round, notBefore: withStrip ? expiresAt - STRIP_SEC * 1000 + STRIP_COMMENT_MS : 0 };
      loadComment(line, language);
    }
    if (isReveal && !msg.straightOn) {   // fetch what comes after this phase too: the scores and places are known now
      const next = msg.currentQuestion + 1;
      const isOver = next >= msg.totalQuestions;
      loadComment(pickQuizComment(isOver ? { ...msg, phase: 'finished', winner: true } : {
        ...msg, phase: 'between', currentQuestion: next,
        finalQuestion: !msg.classic && msg.totalQuestions >= 3 && next === msg.totalQuestions - 1,
      }, said), language);
    }
    return line;
  }
  function silence() {
    clearWait();
    if (commentTimer) { clearTimeout(commentTimer); commentTimer = null; }
    comment = null;
    answering = false;
    if (clip) clip.pause();
    if (spokenFallback && typeof speechSynthesis !== 'undefined') speechSynthesis.cancel();
    spokenFallback = null;
    clip = null;
    blocked = false;
    onSpeaking(false);
  }
  function stop() {
    revision++;
    currentKey = null;
    silence();
  }
  function startClip(audio, requestRevision, isCountdown, isComment) {
    byBrowser = false;
    clip = audio;
    clip.playbackRate = 1;
    if (isCountdown) {
      // Fit the clip's real length to the countdown; the phase change stops it at the end.
      const fitIntro = () => {
        if (requestRevision !== revision || !(clip.duration > 0)) return;
        // A little early, so the last word is not caught by the phase change.
        const remainingSec = Math.max(0.5, (expiresAt - Date.now()) / 1000 - 0.25);
        clip.playbackRate = Math.min(1.6, Math.max(1, Number((clip.duration / remainingSec).toFixed(2))));
      };
      if (clip.duration > 0) fitIntro();
      else clip.onloadedmetadata = fitIntro;
    }
    clip.onended = () => { if (requestRevision === revision) afterLine(); };
    onSpeaking(true);
    clip.play().catch(() => {
      if (requestRevision !== revision) return;
      blocked = !isComment;   // a comment is not worth saying later
      onSpeaking(false);
    });
  }
  async function retry() {
    if (!blocked || answering || muted || !clip || Date.now() >= expiresAt) return;
    const requestRevision = revision;
    try {
      await clip.play();
      blocked = false;
      if (requestRevision === revision) onSpeaking(true);
    } catch { /* next gesture */ }
  }
  return {
    sync(msg) {
      // Everyone has answered: the question may finish its sentence, and nothing starts any more.
      if (msg.phase === 'locked') { answering = true; clearWait(); return; }
      // The end comes twice, and only the second message knows the winner.
      if (msg.phase === 'finished' && !msg.winner && !msg.awards && !msg.surrenderedBy) { if (currentKey !== 'finished') stop(); return; }
      if (msg.phase === 'countdown' && lastPhase !== 'countdown') said = {};
      const isComment = msg.phase === 'between' || msg.phase === 'finished';
      const q = msg.question;
      const isCountdown = msg.phase === 'countdown';
      const introKey = introKeyFor(msg.gameType);
      // Let the song itself ask the Music Quiz question.
      const language = isCountdown ? msg.language : q?.language;
      const text = isCountdown ? introTextFor(introKey, language)
        : msg.phase === 'question' && !q?.media ? q?.text
        : msg.phase === 'reveal' && msg.correctAnswer != null ? quizHostLines(language).reveal(msg.correctAnswer) : null;
      if (!text && !isComment) { stop(); lastPhase = msg.phase; return; }
      const key = isCountdown ? 'countdown:' + introKey
        : msg.phase === 'finished' ? 'finished'   // comes twice
        : isComment ? 'between:' + msg.currentQuestion : (q?.id || q?.text || '') + ':' + msg.phase;
      if (key === currentKey) return;
      stop();
      currentKey = key;
      const phaseDurationSec = msg.timeLeft ?? (isCountdown || isComment ? 5 : msg.phase === 'reveal' ? 6 : 15);
      expiresAt = Date.now() + phaseDurationSec * 1000;
      if (!muted && !isCountdown && msg.phase !== 'question') {
        const line = chooseComment(msg);
        if (isComment && line) sayCommentIn(COMMENT_DELAY_MS[line] ?? COMMENT_DELAY_DEFAULT_MS);
      }
      lastPhase = msg.phase;
      if (muted || isComment) return;
      const requestRevision = revision;
      const preparedIntro = isCountdown ? introClips[clipKey(introKey, language)] : null;
      if (preparedIntro) {
        // Already loaded, so the voice starts with the countdown instead of after a download.
        preparedIntro.currentTime = 0;
        startClip(preparedIntro, requestRevision, true);
        return;
      }
      let replaced = false;
      if (canUseBrowserVoice()) {
        waitTimer = setTimeout(() => {
          waitTimer = null;
          replaced = true;
          browserVoice(text, requestRevision, isCountdown, language);
        }, QUIZ_VOICE_WAIT_MS[msg.phase] || QUIZ_VOICE_WAIT_MS.question);
      }
      const useBrowserVoice = () => {
        if (replaced || requestRevision !== revision) return;
        clearWait();
        browserVoice(text, requestRevision, isCountdown, language);
      };
      const style = msg.phase === 'reveal' ? 'game-show-reveal' : 'game-show';
      fetch('/api/tts', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, style, language }),
      }).then(async response => {
        if (!response.ok) { useBrowserVoice(); return; }
        const data = await response.json();
        if (replaced || requestRevision !== revision || answering || muted || Date.now() >= expiresAt || !data.url) return;
        clearWait();
        startClip(new Audio(data.url), requestRevision, isCountdown);
      }).catch(useBrowserVoice); // Keep the game moving if the provider is unavailable.
    },
    prepareIntro(gameType = 'quiz', language) {
      const introKey = clipKey(introKeyFor(gameType), language);
      if (introClips[introKey] || introLoading[introKey]) return;
      introLoading[introKey] = true;
      fetch('/api/tts', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: introTextFor(introKeyFor(gameType), language), style: 'game-show', language }),
      }).then(response => (response.ok ? response.json() : null)).then(data => {
        if (!data?.url) return;
        const audio = new Audio(data.url);
        audio.preload = 'auto';
        introClips[introKey] = audio;
      }).catch(() => {}).finally(() => { introLoading[introKey] = false; });
    },
    setMuted(value) {
      muted = value;
      if (muted) { revision++; silence(); }
    },
    stop,
    retry,
  };
}
