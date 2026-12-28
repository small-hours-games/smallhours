// Bluff Quiz on the phone: write a lie, find the truth, see who fooled whom. Every part stays in the
// page the whole game, so an update from the server never wipes what someone is typing or
// takes a button away under a thumb.

(function () {
  const AUTO_SEND_MS = 1200;
  const BUZZ = { tap: 15, sent: 30, fooled: [40, 40, 40], caught: 120, truth: [30, 40, 90] };
  const FRESH = { msg: null, endsAt: null, timer: null, auto: false, editing: false, felt: null, lists: {} };
  const bq = { ...FRESH, lists: {} };
  const $ = id => document.getElementById(id);
  const act = action => send({ type: 'GAME_ACTION', action });
  const me = () => state.playerId;
  const tidy = text => String(text || '').replace(/\s+/g, ' ').trim();
  const names = ids => SH.bluff.names(state.playerNames, ids);

  function buzz(pattern) {
    if (navigator.vibrate) { try { navigator.vibrate(pattern); } catch { /* not allowed */ } }
  }
  function say(id, text) {
    const el = $(id);
    if (el.textContent !== text) el.textContent = text;
  }
  function make(tag, cls, text) {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text != null) el.textContent = text;
    return el;
  }

  /** Milliseconds into this phase. */
  const elapsed = () => (bq.endsAt == null ? Infinity : bq.msg.timeTotal * 1000 - (bq.endsAt - performance.now()));
  /** The TV uncovers the lies one by one: the phone must not tell the end before it. */
  const truthIsOut = () => bq.msg.phase === 'finished' || (bq.msg.phase === 'reveal' && elapsed() >= (bq.msg.show?.truthAt ?? 0));

  /** A list whose elements stay: `fill` builds or updates the one for each item. */
  function list(id, items, build, update) {
    const box = $(id);
    const key = items.map(i => i.key).join('|');
    if (bq.lists[id] !== key) {
      bq.lists[id] = key;
      box.replaceChildren(...items.map(build));
    }
    items.forEach((item, i) => update(box.children[i], item));
  }

  // ---- what happened to me, in the order the TV shows it ----
  function myLines(msg) {
    const lines = [];
    const show = msg.show || { order: [], told: [], truthAt: 0 };
    const when = i => show.told[show.order.indexOf(i)] ?? 0;
    const mine = msg.options?.[msg.myOption];
    if (mine) {
      const n = mine.pickedBy.length;
      lines.push(n
        ? { at: when(msg.myOption), kind: 'good', buzz: BUZZ.fooled, text: tr('Your lie fooled {names}', { names: names(mine.pickedBy) }), points: n }
        : { at: when(msg.myOption), kind: 'flat', text: tr('Nobody fell for your lie') });
    }
    const pick = msg.options?.[msg.myPick];
    if (pick && !pick.truth) {
      lines.push({ at: when(msg.myPick), kind: 'bad', buzz: BUZZ.caught,
        text: pick.authors.length ? tr('You fell for the lie by {names}', { names: names(pick.authors) }) : tr('You fell for a lie the game made up') });
    }
    lines.sort((a, b) => a.at - b.at);
    if (pick?.truth) lines.push({ at: show.truthAt, kind: 'good', buzz: BUZZ.truth, text: tr('You found the truth'), points: 2 });
    if (!pick && msg.myPart !== 'watcher') lines.push({ at: show.truthAt, kind: 'flat', text: tr('You did not pick an answer') });
    return lines;
  }

  // ---- the parts of the screen ----
  function paintTop(msg) {
    const known = truthIsOut() || msg.phase !== 'reveal';
    const score = (msg.scores?.[me()] ?? 0) - (known ? 0 : msg.gained?.[me()] ?? 0);
    const place = (known ? msg.places : msg.previousPlaces)?.[me()];
    say('bqRound', msg.round ? tr('Round {n}', { n: `${msg.round}/${msg.rounds}` }) : tr('Bluff Quiz'));
    say('bqScore', tr('{n} pts', { n: score }));
    say('bqPlace', place && msg.round ? tr('Place {n} of {total}', { n: place, total: msg.players.length }) : '');
  }

  function paintFact(msg) {
    const known = truthIsOut();
    const box = $('bqFact');
    if (!msg.text) {
      say('bqBefore', msg.phase === 'finished' ? tr('Game Over') : tr('Get ready to lie'));
      say('bqGap', '');
      say('bqAfter', '');
      box.dataset.gap = 'none';
      return;
    }
    const [before, after] = SH.bluff.halves(msg.text);
    say('bqBefore', before);
    say('bqAfter', after);
    // The gap shows what would stand there: the words you type, your pick, and at last the truth.
    const words = known ? msg.options?.find(o => o.truth)?.text
      : msg.phase === 'write' && msg.myPart !== 'watcher' ? (formOpen(msg) ? tidy($('bqInput').value) : msg.myLie)
        : msg.options?.[msg.myPick]?.text;
    say('bqGap', words ? SH.bluff.upper(words) : '');
    box.dataset.gap = !words ? 'empty' : known ? 'truth' : 'mine';
  }

  const formOpen = msg => msg.phase === 'write' && msg.myPart !== 'watcher' && (!msg.myLie || bq.editing);

  function subText(msg) {
    if (msg.phase === 'ready') return tr('You get an odd but true fact with a gap. Make up an answer that fools the others.');
    if (msg.myPart === 'watcher') return tr('You join in the next game.');
    const waiting = SH.bluff.waiting(msg);
    const alone = waiting.length === 1 && waiting[0] === me() && msg.players.length > 1;
    if (msg.phase === 'write') {
      if (alone) return tr('Everyone is waiting for you.');
      return formOpen(msg) ? tr('Fill the gap with a lie the others will believe.') : tr('Your lie is in.');
    }
    if (msg.phase === 'pick') {
      if (alone) return tr('Everyone is waiting for you.');
      return msg.myPick != null ? tr('You can still change your mind.') : tr('Which one is true?');
    }
    if (msg.phase === 'reveal' && !truthIsOut()) return tr('Look at the TV');
    return '';
  }

  function paintForm(msg) {
    const open = formOpen(msg);
    $('bqForm').hidden = !open;
    $('bqChange').hidden = open || msg.phase !== 'write' || msg.myPart === 'watcher';
    say('bqChange', tr('Change my lie'));
    if (!open) return;
    const left = $('bqInput').maxLength - $('bqInput').value.length;
    say('bqLeft', tr('{n} characters left', { n: left }));
    $('bqLeft').dataset.few = String(left <= 8);
    say('bqSend', msg.myLie ? tr('Send the new lie') : tr('Send my lie'));
    $('bqSend').disabled = !tidy($('bqInput').value);
  }

  function paintPick(msg) {
    const box = $('bqOptions');
    box.hidden = msg.phase !== 'pick';
    if (box.hidden) return;
    box.setAttribute('aria-label', tr('Answers'));
    box.dataset.many = String(msg.options.length > 7);
    list('bqOptions', msg.options.map((o, i) => ({ ...o, i, key: `${msg.round}:${i}:${o.text}` })), o => {
      const b = make('button', 'bq-option');
      b.type = 'button';
      b.dataset.pick = o.i;
      b.append(make('b', '', SH.bluff.upper(o.text)), make('small'));
      return b;
    }, (b, o) => {
      const own = o.i === msg.myOption;
      const chosen = o.i === msg.myPick;
      b.disabled = own || msg.myPart === 'watcher';
      b.dataset.state = own ? 'own' : chosen ? 'chosen' : '';
      b.setAttribute('aria-pressed', String(chosen));
      const note = own ? tr('Your lie') : chosen ? tr('Your pick') : '';
      if (b.lastChild.textContent !== note) b.lastChild.textContent = note;
    });
  }

  /** The faces of those who are still busy, and a tick on those who are done. Only once you are done yourself. */
  function paintPeople(msg) {
    const box = $('bqPeople');
    const busy = msg.phase === 'write' || msg.phase === 'pick';
    box.hidden = !busy || !(msg.myPart === 'watcher' || msg.done.includes(me())) || formOpen(msg);
    if (box.hidden) return;
    const still = msg.phase === 'write' ? tr('writing') : tr('picking');
    const people = msg.players.filter(id => !msg.out?.includes(id) && id !== me())
      .map(id => ({ id, name: names([id]), key: `${id}:${names([id])}` }));
    list('bqPeople', people, p => {
      const el = make('div', 'bq-person');
      const face = make('i');
      const avatar = (state.players || []).find(x => x.playerId === p.id)?.avatar;
      if (avatar && SH.avatarSvg) face.innerHTML = SH.avatarSvg(avatar);
      else face.textContent = '🙂';
      el.append(face, make('span', '', p.name), make('em'));
      return el;
    }, (el, p) => {
      const done = msg.done.includes(p.id);
      el.dataset.done = String(done);
      const text = done ? '✓' : still;
      if (el.lastChild.textContent !== text) el.lastChild.textContent = text;
    });
  }

  function paintResult(msg) {
    const on = msg.phase === 'reveal' && msg.myPart !== 'watcher';
    $('bqResult').hidden = !on;
    if (!on) return;
    const now = elapsed();
    const lines = myLines(msg).filter(l => l.at <= now);
    const known = truthIsOut();
    $('bqGain').hidden = !known;
    const gained = msg.gained?.[me()] ?? 0;
    say('bqGain', gained ? tr('+{n} pts', { n: gained }) : tr('No points this round'));
    $('bqGain').dataset.none = String(!gained);
    list('bqLines', lines.map(l => ({ ...l, key: `${msg.round}:${l.text}` })), l => {
      const li = make('li');
      li.dataset.kind = l.kind;
      li.append(make('span', '', l.text));
      if (l.points) li.append(make('b', '', '+' + l.points));
      return li;
    }, () => {});
    // Feel each one once, and not those from before the page was opened.
    if (bq.felt?.round !== msg.round) bq.felt = { round: msg.round, count: lines.filter(l => l.at < now - 1500).length };
    if (lines.length > bq.felt.count) {
      const last = lines[lines.length - 1];
      if (last.buzz) buzz(last.buzz);
      bq.felt.count = lines.length;
    }
  }

  /** The vote for the funniest lie opens when the truth is out. */
  function paintVote(msg) {
    const lies = msg.phase === 'reveal' && msg.myPart !== 'watcher' && truthIsOut()
      ? msg.options.map((o, i) => ({ ...o, i })).filter(o => o.authors.length && o.i !== msg.myOption) : [];
    $('bqVote').hidden = !lies.length;
    if (!lies.length) return;
    say('bqVoteTitle', tr('Funniest lie'));
    say('bqVoteText', tr('Tap the one you like best. It gives no points.'));
    list('bqVotes', lies.map(o => ({ ...o, key: `${msg.round}:${o.i}` })), o => {
      const b = make('button', 'bq-option bq-lie');
      b.type = 'button';
      b.dataset.laugh = o.i;
      const words = make('span');
      words.append(make('b', '', SH.bluff.upper(o.text)), make('small', '', tr('by {names}', { names: names(o.authors) })));
      b.append(words, make('em'));
      return b;
    }, (b, o) => {
      const chosen = msg.myLaugh === o.i;
      b.dataset.state = chosen ? 'chosen' : '';
      b.setAttribute('aria-pressed', String(chosen));
      const count = o.laughs ? `😂 ${o.laughs}` : '😂';
      if (b.lastChild.textContent !== count) b.lastChild.textContent = count;
    });
  }

  function paint() {
    const msg = bq.msg;
    if (!msg || !$('bluffQuizSection')) return;
    $('bluffQuizSection').dataset.phase = msg.phase;
    paintTop(msg);
    paintFact(msg);
    say('bqSub', subText(msg));
    $('bqSub').hidden = !$('bqSub').textContent;
    paintForm(msg);
    paintPick(msg);
    paintPeople(msg);
    paintResult(msg);
    paintVote(msg);
    paintClock(msg);
  }

  function paintClock(msg) {
    const busy = msg.phase === 'write' || msg.phase === 'pick';
    const left = bq.endsAt == null ? null : Math.max(0, bq.endsAt - performance.now());
    $('bqClock').hidden = !busy || left == null;
    if ($('bqClock').hidden) return left;
    say('bqTime', String(Math.ceil(left / 1000)));
    $('bqBar').style.transform = `scaleX(${Math.min(1, left / (msg.timeTotal * 1000 || 1)).toFixed(3)})`;
    $('bqClock').dataset.short = String(left <= 10000);
    return left;
  }

  function sendLie() {
    const text = tidy($('bqInput').value);
    if (text && text === tidy(bq.msg?.myLie)) bq.editing = false;   // nothing new: back to waiting
    else if (text) act({ type: 'lie', text });
    return text;
  }

  function tick() {
    const msg = bq.msg;
    if (!msg || !$('bqClock')) return;
    const left = paintClock(msg);
    if (msg.phase === 'reveal') paint();   // the next step of the show
    // Someone still typing when the time runs out gets their lie in.
    if (left != null && left < AUTO_SEND_MS && msg.phase === 'write' && msg.myPart !== 'watcher' && !bq.auto) {
      bq.auto = true;
      if (!msg.myLie) sendLie();
    }
  }

  function bind() {
    const form = $('bqForm');
    if (form.dataset.bound) return;
    form.dataset.bound = '1';
    form.addEventListener('submit', e => {
      e.preventDefault();
      if (!sendLie()) return;
      buzz(BUZZ.sent);
      $('bqInput').blur();
      paint();
    });
    $('bqInput').addEventListener('input', () => {
      if (!bq.msg) return;
      paintForm(bq.msg);
      paintFact(bq.msg);
    });
    $('bqChange').addEventListener('click', () => {
      bq.editing = true;
      paint();
      $('bqInput').focus();
    });
    $('bqOptions').addEventListener('click', e => {
      const b = e.target.closest('[data-pick]');
      if (!b || b.disabled) return;
      buzz(BUZZ.tap);
      act({ type: 'pick', option: Number(b.dataset.pick) });
    });
    $('bqVotes').addEventListener('click', e => {
      const b = e.target.closest('[data-laugh]');
      if (!b) return;
      buzz(BUZZ.tap);
      act({ type: 'laugh', option: Number(b.dataset.laugh) });
    });
  }

  function render(msg) {
    const old = bq.msg;
    const newRound = msg.phase === 'write' && (old?.phase !== 'write' || old.round !== msg.round);
    if (!newRound && msg.myLie && msg.myLie !== old?.myLie) bq.editing = false;   // the new lie has arrived
    bq.msg = msg;
    bq.endsAt = msg.timeLeft != null ? performance.now() + msg.timeLeft * 1000 : null;
    bind();
    if (newRound) {
      bq.auto = false;
      bq.editing = false;
      $('bqInput').value = msg.myLie || '';
    }
    if (msg.phase !== 'write') $('bqInput').blur();
    if (!bq.timer) bq.timer = setInterval(tick, 200);
    if (msg.phase === 'finished') { clearInterval(bq.timer); bq.timer = null; }
    paint();
  }

  SH.registerGame('quiz-bluff', {
    section: 'bluffQuizSection',
    render,
    redraw: paint,
    reset() {
      clearInterval(bq.timer);
      Object.assign(bq, FRESH, { lists: {} });
      const input = $('bqInput');
      if (input) input.value = '';
    },
    lobbyOptions(config) {
      return '<div class="grid grid-cols-3 gap-2">' + [3, 5, 8].map(n =>
        `<button onclick="setGameOption({ rounds: ${n} })" aria-pressed="${(config.rounds || 5) === n}" class="p-2.5 rounded-xl border-2 text-xs font-extrabold transition ${
          (config.rounds || 5) === n ? 'bg-sky-50 border-sky-500 text-sky-900 shadow-sm' : 'bg-white/90 border-sky-200 text-slate-700'}">${tr('{n} rounds', { n })}</button>`).join('') + '</div>';
    },
  });
})();
