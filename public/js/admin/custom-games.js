// Small Hours - Admin: games made over the API (card games by rules, quizzes with own questions). A part of Developers.
//   SHAdmin.customGames(box)
(() => {
  const { api, esc, ask, toast, redraw } = SHAdmin;
  const GAMES = '/admin/api/games';
  const PRESETS = {
    card: {
      id: 'crazy-eights-custom',
      kind: 'card-rules',
      label: 'Crazy Eights',
      icon: '🎱',
      blurb: 'Match suit or rank — 8s are wild!',
      min: 2,
      max: 6,
      aiMax: 3,
      deck: { decks: 1, aceHigh: false, opaqueIds: false },
      deal: { hand: 7, flipStarter: true },
      rules: {
        playMatch: 'suitOrRank',
        wildRanks: [8],
        allowMultiSameRank: false,
        drawOnPass: 1,
        specialEffects: { '2': 'nextDraw2', '12': 'reverse', '1': 'skip' },
        reshuffleDiscardWhenEmpty: true,
        allowPass: true,
      },
    },
    quiz: {
      id: 'custom-trivia-pack',
      kind: 'quiz',
      label: 'Custom Trivia',
      icon: '🧠',
      blurb: 'API-powered custom question pack',
      max: 20,
      questionCount: 5,
      tts: true,
      questions: [
        {
          question: 'Which card rank is wild in standard Crazy Eights?',
          correctAnswer: '8',
          incorrectAnswers: ['7', 'Ace', 'King'],
          difficulty: 'easy',
        },
        {
          question: 'How many cards are in a standard playing deck (without jokers)?',
          correctAnswer: '52',
          incorrectAnswers: ['48', '54', '60'],
          difficulty: 'easy',
        },
      ],
    },
  };

  function card(g) {
    const id = esc(g.id);
    return `<div class="payout"><p style="flex:1 1 240px"><b>${esc(g.icon || '')} ${esc(g.label)}</b> <small>${id}, ${g.kind === 'quiz' ? 'quiz' : 'card game'}${g.blurb ? `, “${esc(g.blurb)}”` : ''}</small></p>
      <span class="acts"><label class="check"><span>${g.enabled ? 'Can be played' : 'Switched off'}</span>
        <button type="button" class="sw" role="switch" aria-checked="${Boolean(g.enabled)}" aria-label="${esc(g.label)} can be played" data-toggle="${id}" data-key="toggle-${id}"></button></label>
        <button type="button" class="danger" data-delete="${id}" data-name="${esc(g.label)}" data-key="delete-${id}">Delete</button></span></div>`;
  }

  async function customGames(box) {
    box.innerHTML = `<div data-part="list"><p class="mute">Loading…</p></div>
      <details style="margin-top:12px"><summary>Make or change a game</summary>
        <p class="mute">Start from an example, or paste a game. One with the same id is replaced.</p>
        <div class="acts" style="margin:12px 0"><button type="button" data-preset="card">Example: card game</button><button type="button" data-preset="quiz">Example: quiz</button></div>
        <form><textarea rows="14" aria-label="The game as JSON" spellcheck="false"></textarea>
          <div class="top" style="margin-top:12px"><span data-part="saved" role="status"></span><button class="go">Save the game</button></div></form></details>`;
    const text = box.querySelector('textarea');
    const saved = box.querySelector('[data-part=saved]');
    const fill = kind => { text.value = JSON.stringify(PRESETS[kind], null, 2); saved.textContent = ''; };
    fill('card');

    async function load() {
      const list = box.querySelector('[data-part=list]');
      try {
        const { custom } = await api(GAMES);
        redraw(list, custom.map(card).join('') || '<p>No games have been made yet.</p>');
      } catch (err) {
        redraw(list, `<p class="bad">The games could not be loaded: ${esc(err.message)}</p>`);
      }
    }

    async function change(path, options, done) {
      try {
        await api(`${GAMES}/${encodeURIComponent(path)}`, options);
        toast(done);
      } catch (err) {
        toast(err.message, true);
      }
      await load();
    }

    box.onclick = async e => {
      const btn = e.target.closest('button');
      const d = btn?.dataset || {};
      if (d.preset) fill(d.preset);
      else if (d.toggle) {
        const on = btn.getAttribute('aria-checked') !== 'true';
        await change(d.toggle, { method: 'PATCH', body: { enabled: on } }, on ? 'The game can be played.' : 'The game is switched off.');
      } else if (d.delete && await ask({ title: `Delete ${d.name}?`, text: 'The game is gone for everybody. It cannot be undone.', yes: 'Delete it', danger: true })) {
        await change(d.delete, { method: 'DELETE' }, `${d.name} is deleted.`);
      }
    };
    box.querySelector('form').onsubmit = async e => {
      e.preventDefault();
      try {
        const { game } = await api(GAMES, { method: 'POST', body: JSON.parse(text.value) });
        saved.textContent = `${game.label} is saved and can be played.`;
        saved.className = 'good';
        await load();
      } catch (err) {
        saved.textContent = `Not saved: ${err.message}`;
        saved.className = 'bad';
      }
    };
    await load();
  }

  SHAdmin.customGames = customGames;
})();
