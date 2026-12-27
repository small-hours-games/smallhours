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

function createQuizNarrator(onSpeaking = () => {}) {
  let currentKey = null;
  let revision = 0;
  let clip = null;
  let waitTimer = null;
  let muted = false;
  let blocked = false;
  let expiresAt = 0;
  let spokenFallback = null;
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
    if (requestRevision !== revision || muted || Date.now() >= expiresAt ||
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
    utterance.onend = utterance.onerror = () => { if (requestRevision === revision) onSpeaking(false); };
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
  function silence() {
    clearWait();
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
  function startClip(audio, requestRevision, isCountdown) {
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
    clip.onended = () => { if (requestRevision === revision) onSpeaking(false); };
    onSpeaking(true);
    clip.play().catch(() => {
      if (requestRevision !== revision) return;
      blocked = true;
      onSpeaking(false);
    });
  }
  async function retry() {
    if (!blocked || muted || !clip || Date.now() >= expiresAt) return;
    const requestRevision = revision;
    try {
      await clip.play();
      blocked = false;
      if (requestRevision === revision) onSpeaking(true);
    } catch { /* next gesture */ }
  }
  return {
    sync(msg) {
      const q = msg.question;
      const isCountdown = msg.phase === 'countdown';
      const introKey = introKeyFor(msg.gameType);
      // Let the song itself ask the Music Quiz question.
      const language = isCountdown ? msg.language : q?.language;
      const text = isCountdown ? introTextFor(introKey, language)
        : msg.phase === 'question' && !q?.media ? q?.text
        : msg.phase === 'reveal' && msg.correctAnswer != null ? quizHostLines(language).reveal(msg.correctAnswer) : null;
      if (!text) { stop(); return; }
      const key = isCountdown ? 'countdown:' + introKey : (q?.id || q?.text || '') + ':' + msg.phase;
      if (key === currentKey) return;
      stop();
      currentKey = key;
      const phaseDurationSec = msg.timeLeft ?? (isCountdown ? 5 : msg.phase === 'reveal' ? 6 : 15);
      expiresAt = Date.now() + phaseDurationSec * 1000;
      if (muted) return;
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
        if (replaced || requestRevision !== revision || muted || Date.now() >= expiresAt || !data.url) return;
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
