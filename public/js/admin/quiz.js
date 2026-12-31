// Small Hours - Admin: the voice that reads the quiz.
(() => {
  const { api, esc, time, redraw } = SHAdmin;
  const VOICES = {
    elevenlabs: ['good', 'ElevenLabs reads the questions. This is the best voice.'],
    google: ['good', 'Google\u2019s voice reads the questions.'],
    basic: ['warn', 'The simple backup voice reads the questions.'],
    none: ['bad', 'The server has no voice. A TV reads with its own voice, if it has one.'],
  };

  function draw(box, st) {
    const [tone, text] = VOICES[st.voice] || ['', 'Not used since the server started, so it is not known if it works.'];
    redraw(box.querySelector('[data-part=voice]'), `<p><b class="${tone}">${esc(text)}</b><br><small>${esc([st.problem, st.at && `Last tried ${time(st.at)}.`].filter(Boolean).join(' '))}</small></p>`);
  }

  SHAdmin.page({
    id: 'quiz',
    title: 'Quiz',
    order: 50,
    async show(box) {
      box.innerHTML = `<div class="head"><h1>Quiz</h1></div>
        <section class="panel"><h2>The voice that reads</h2>
          <dl class="set"><dt>Now</dt><dd><div data-part="voice"><p class="mute">Loading…</p></div><button type="button" data-test>Test the voice</button></dd></dl>
          <small>The test asks for one short line. No TV plays it, and it costs next to nothing.</small>
          <p class="bad" data-part="error" role="alert" hidden></p></section>
        <section class="panel"><h2>The questions</h2>
          <p>Which questions are too hard, too slow or never answered is under <a href="/admin/statistics/questions">Statistics</a>.</p></section>`;
      box.querySelector('[data-test]').onclick = async e => {
        const btn = e.currentTarget;
        const error = box.querySelector('[data-part=error]');
        btn.disabled = true;
        btn.textContent = 'Asking…';
        error.hidden = true;
        try {
          draw(box, await api('/admin/api/voice/test', { method: 'POST', body: {} }));
        } catch (err) {
          error.hidden = false;
          error.textContent = err.message;
        }
        btn.disabled = false;
        btn.textContent = 'Test the voice';
      };
      draw(box, await api('/admin/api/voice'));
    },
  });
})();
