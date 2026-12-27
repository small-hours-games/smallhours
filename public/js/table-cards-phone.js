// Card games on the phone: what every card game shares on top of table-cards.js.

    // Card sizes depend on the screen, so redraw the open card table on rotate/resize.
    let tcResizeTimer = null;
    window.addEventListener('resize', () => {
      clearTimeout(tcResizeTimer);
      tcResizeTimer = setTimeout(() => {
        SH.game(state.gameType)?.redraw?.();
      }, 150);
    });

    // The card screen fills the rest of the viewport so the hand zone ends at the bottom.
    function tcFitScreen(sectionId) {
      const el = document.getElementById(sectionId);
      if (!el || !el.classList.contains('active')) return;
      const pad = parseFloat(getComputedStyle(el.parentElement).paddingBottom) || 0;
      // Not the rect: the screen slides in, and measured on its way everything below would sit too high.
      let top = 0;
      for (let e = el; e; e = e.offsetParent) top += e.offsetTop;
      document.documentElement.style.setProperty('--tc-screen-top', Math.round(top + pad) + 'px');
    }

    // The hand zone is pinned to the bottom of the screen. On a short phone (or with many
    // opponents) it would slide over the piles, so tighten the layout one step at a time
    // until the table ends above it. Call after the screen has been drawn.
    const TC_SQUEEZE_LEVELS = 3;
    function tcSqueezeLevel(tableBottom, zoneHeight, viewportHeight) {
      return tableBottom + zoneHeight <= viewportHeight + 1;
    }
    function tcSqueeze(sectionId) {
      const el = document.getElementById(sectionId);
      if (!el || !el.classList.contains('active')) return 0;
      const table = el.querySelector('.tc-table:not([hidden])');
      const zone = el.querySelector('.tc-hand-zone');
      let level = 0;
      for (; level <= TC_SQUEEZE_LEVELS; level++) {
        for (let i = 1; i <= TC_SQUEEZE_LEVELS; i++) el.classList.toggle('tc-sq' + i, i <= level);
        if (!table || !zone) break;
        // The move log trims itself to the room that is left, so only its newest line counts.
        const log = table.querySelector('.tc-log-phone');
        const first = log && log.querySelector('.tc-log-item');
        const spare = log ? Math.max(0, log.offsetHeight - (first ? first.offsetHeight + 8 : 0)) : 0;
        const bottom = table.getBoundingClientRect().bottom + window.scrollY - spare;
        if (tcSqueezeLevel(bottom, zone.offsetHeight, window.innerHeight)) break;
      }
      return Math.min(level, TC_SQUEEZE_LEVELS);
    }

    // Cards that reach the hand fly in from the table and glow until a card leaves the hand.
    const tcArrivals = {};
    const TC_MAX_ARRIVAL_FLIGHTS = 4;

    /** Compare with the last update of this round; round null means no hand is in play. */
    function tcTrackArrivals(key, hand, round) {
      const t = tcArrivals[key] || (tcArrivals[key] = { ids: null, round: null, fresh: new Set(), flying: new Set() });
      const ids = hand.map(c => c.id);
      const sameRound = round != null && t.round === round && !!t.ids;
      const arrived = sameRound ? tcNewCardIds(t.ids, hand) : [];
      if (arrived.length) t.fresh = new Set(arrived);
      else if (!sameRound || t.ids.some(id => !ids.includes(id))) t.fresh.clear();
      t.ids = ids;
      t.round = round;
      arrived.slice(0, TC_MAX_ARRIVAL_FLIGHTS).forEach(id => t.flying.add(id));
      return { t, arrived };
    }

    function tcArrivalOpts(track, c, group) {
      const cards = group || [c];
      return {
        isNew: cards.some(g => track.t.fresh.has(g.id)),
        className: track.t.flying.has(c.id) ? 'tc-in-flight' : '',
      };
    }

    function tcLaunchArrivals(track, hand, fromEl, handEl, opts) {
      const wait = (opts && opts.delay) || 0;
      track.arrived.slice(0, TC_MAX_ARRIVAL_FLIGHTS).forEach((id, i) => {
        tcFlyToHand(hand.find(c => c.id === id), fromEl, handEl, {
          delay: wait + i * 90,
          onDone: () => {
            track.t.flying.delete(id);
            const el = tcHandCard(handEl, id);
            if (el) el.classList.remove('tc-in-flight');
          },
        });
      });
    }

    function tcLayout() {
      if (!state.tcLayout) {
        try { state.tcLayout = localStorage.getItem('sh_card_layout') || 'fan'; } catch { state.tcLayout = 'fan'; }
      }
      return state.tcLayout;
    }
    function tcSetLayout(layout) {
      state.tcLayout = layout;
      try { localStorage.setItem('sh_card_layout', layout); } catch { /* ignore */ }
    }
    function tcHandWidth(id) {
      const el = document.getElementById(id);
      const w = el && el.clientWidth ? el.clientWidth : window.innerWidth - 24;
      return Math.max(240, Math.min(w, 560) - 6);
    }
    // Hand cards grow with the phone: taller screens get bigger cards, and a row
    // always shows at least ~4 cards side by side.
    function tcHandCardW(id) {
      const byHeight = Math.round(window.innerHeight * 0.1);
      const byWidth = Math.floor(tcHandWidth(id) / 4.2);
      return Math.max(62, Math.min(92, byHeight, byWidth));
    }
    function tcName(id, msg) {
      const names = (msg && msg.playerNames) || state.playerNames || {};
      return names[id] || tr('Player');
    }
    function tcAvatar(id) {
      if (String(id).startsWith('bot_')) return ((SH.aiPersona(id) || {}).avatar || '\u{1F916}') + ' ';
      const p = (state.players || []).find(x => x.playerId === id);
      return p && p.avatar ? p.avatar + ' ' : '';
    }
    /**
     * One move at a time: from sent() until the server answers (answered(), in render and reset, never
     * in redraw: that also runs for a tool, a rotation or somebody joining) pending() is true and the game takes no other. After 0.8 s it looks at the connection,
     * after 8 s it gives the hand back.
     */
    function tcMoveLock(redraw) {
      let slow = null, late = null;
      const answered = () => { clearTimeout(slow); clearTimeout(late); late = null; };
      return {
        pending: () => late != null,
        answered,
        sent() {
          answered();
          slow = setTimeout(() => { if (typeof checkConnection === 'function') checkConnection(); }, 800);
          late = setTimeout(() => {
            late = null;
            showToast(tr("That move didn't go through. Try again."), 'error');
            redraw();
          }, 8000);
        },
      };
    }

    /**
     * A double tap must not also make the next move. key: what the buttons are about now (hand, street,
     * whose turn, my ready). live: they can be tapped. When live buttons get a new meaning under the
     * thumb, taps on them count for nothing for a moment. Call it in every render.
     */
    const TC_TAP_SETTLE_MS = 450;
    function tcMoment(section, key, live) {
      if (section._moment === key) return;
      if (section._momentLive) section._tapsFrom = Date.now() + TC_TAP_SETTLE_MS;
      section._moment = key;
      section._momentLive = !!live;
    }
    /** Was this tap meant for what the button said before? */
    function tcTapTooSoon(target) {
      const btn = target && target.closest && target.closest('.cp-cta, .cp-cta2, .cp-take, .cp-more .tc-btn, .cp-side .tc-btn-warn');
      const section = btn && btn.closest('.cp-screen');
      return !!section && Date.now() < (section._tapsFrom || 0);
    }
    window.addEventListener('click', e => {
      if (tcTapTooSoon(e.target)) { e.preventDefault(); e.stopPropagation(); }
    }, true);

    /** Somebody who came in the middle of a game only watches: no hand, a larger table. ids: who plays. */
    const TC_WATCHING = trKey('You are watching this game');   // tr() where it is shown
    function tcWatching(section, ids) {
      const watching = !ids.includes(state.playerId);
      section.classList.toggle('cp-watch', watching);
      return watching;
    }

    function tcSetStatus(prefix, text, myTurn) {
      document.getElementById(prefix + 'StatusText').textContent = text;
      document.getElementById(prefix + 'Status').classList.toggle('tc-my-turn', !!myTurn);
      document.getElementById(prefix + 'StatusDot').classList.toggle('tc-dot-live', !!myTurn);
    }
    function tcBuzz(key, isTurn) {
      if (isTurn && !state[key] && navigator.vibrate) navigator.vibrate([50, 30, 50]);
      state[key] = !!isTurn;
    }
    // Four-colour suits on the phone: an option, remembered per phone.
    function tcFourColourPref() {
      try { return localStorage.getItem('sh_four_colour') === '1'; } catch { return false; }
    }
    tcSetFourColour(tcFourColourPref());
    function tcToggleFourColour() {
      tcSetFourColour(!tcFourColourOn);
      try { localStorage.setItem('sh_four_colour', tcFourColourOn ? '1' : '0'); } catch { /* ignore */ }
      SH.game(state.gameType)?.redraw?.();
    }
    function tcSyncColoursBtn(id) {
      const btn = document.getElementById(id);
      if (!btn) return;
      btn.classList.toggle('tc-active', tcFourColourOn);
      btn.setAttribute('aria-pressed', tcFourColourOn ? 'true' : 'false');
    }
    /** The big thumb button: a verb plus the card it plays ("Play [6♥]", "Play 3 × [6♣]"). */
    function tcSetCta(id, cta) {
      const btn = document.getElementById(id);
      if (cta.verb && cta.card) {
        btn.innerHTML = '<span class="tc-cta-label">' + escapeHtml(cta.verb + (cta.count > 1 ? ' ' + tcNum(cta.count) + ' ×' : '')) + '</span>' + renderCardChip(cta.card);
        btn.setAttribute('aria-label', cta.label);
      } else {
        btn.textContent = cta.label;
        btn.removeAttribute('aria-label');
      }
      btn.disabled = !!cta.disabled;
      btn.dataset.action = cta.action || '';
      btn.classList.toggle('tc-cta-gin', cta.action === 'knock-gin');
      btn.classList.toggle('cp-cta-quiet', !!cta.quiet);
    }

    // ===== The card phone: one layout for every card game (public/css/card-phone.css) =====
    // Status, a small table, your own table cards, the hand, tools and one main button.

    /** Status band. s: { text, meta, mode: 'turn' (lights the whole screen) | 'act' | '' } */
    function tcPhoneStatus(section, el, s) {
      el.innerHTML = '<b>' + escapeHtml(s.text) + '</b>' + (s.meta ? '<span>' + escapeHtml(s.meta) + '</span>' : '');
      section.classList.toggle('cp-turn', s.mode === 'turn');
      section.classList.toggle('cp-act', s.mode === 'act');
    }

    /**
     * The others round the table. seats: [{ name, avatar, value, cards (true: value counts cards),
     * turn, out, tag, mark ('D' on the dealer), chips: [card, or null for a back], ranksOnly }]
     */
    function tcPhoneSeats(el, seats) {
      el.className = 'cp-seats cp-seats-' + Math.min(8, seats.length) + (seats.length > 4 && seats.some(s => !s.cards) ? ' cp-seats-long' : '');
      el.innerHTML = seats.map(s =>
        '<div class="cp-seat' + (s.turn ? ' cp-seat-turn' : '') + (s.out ? ' cp-seat-out' : '') + '">' +
          '<div class="cp-seat-head"><span class="cp-seat-av">' + escapeHtml(String(s.avatar || '').trim() || '🙂') + '</span>' +
            (s.mark ? '<i class="cp-mark">' + escapeHtml(s.mark) + '</i>' : '') +
            (s.value != null && s.value !== '' ? '<b class="cp-seat-val">' + (s.cards ? renderCardChip(null) : '') + escapeHtml(String(s.value)) + '</b>' : '') + '</div>' +
          '<div class="cp-seat-name">' + escapeHtml(s.name) + '</div>' +
          (s.tag ? '<div class="cp-seat-tag">' + escapeHtml(s.tag) + '</div>'
            : s.chips && s.chips.length ? '<div class="cp-seat-chips' + (s.ranksOnly ? ' cp-ranks' : '') + '">' + s.chips.map(renderCardChip).join('') + '</div>' : '') +
        '</div>').join('');
    }

    /** Cards that lie in front of me: open ones on top of hidden ones, as on a real table. */
    function tcPhoneOwn(el, up, downCount, cardOpts) {
      const down = tcNum(downCount);
      el.innerHTML = Array.from({ length: Math.max(up.length, down) }, (_, i) =>
        '<div class="cp-pair">' + (i < down ? renderTableCard(null, { size: 'md', facedown: true, dataId: '' }) : '') +
          (up[i] ? renderTableCard(up[i], Object.assign({ size: 'md' }, cardOpts ? cardOpts(up[i]) : {})) : '') + '</div>').join('');
    }

    const TC_TOOL_ICONS = {
      sort: '<path d="M4 6h7M4 12h5M4 18h3M17 5v14m0 0l-4-4m4 4l4-4"/>',
      fan: '<path d="M8 20L3.5 9l4.5-1.8L12 18M12 18V5h5v13M17 18l2-9.5 3 .7L19 20"/>',
      rack: '<path d="M4 4h6v7H4zM14 4h6v7h-6zM4 14h6v7H4zM14 14h6v7h-6z"/>',
      stack: '<path d="M4 8l8-4 8 4-8 4zM4 12.5l8 4 8-4M4 17l8 4 8-4"/>',
    };
    /** One small tool: icon plus a short word; label is what a screen reader says. */
    function tcPhoneTool(id, icon, word, label) {
      const btn = document.getElementById(id);
      btn.innerHTML = (icon === 'colours' ? '<i class="cp-suits"><em>♣</em><em>♦</em></i>'
        : '<svg viewBox="0 0 24 24" aria-hidden="true">' + TC_TOOL_ICONS[icon] + '</svg>') + '<span>' + escapeHtml(word) + '</span>';
      btn.setAttribute('aria-label', label || word);
      btn.title = label || word;
    }
    /** The tools every hand has: sorting (sortWord), fan or rows, four colours. */
    function tcPhoneTools(ids, sortWord) {
      const fan = tcLayout() === 'fan';
      tcPhoneTool(ids.sort, 'sort', sortWord, tr('Sort: {what}', { what: sortWord }));
      tcPhoneTool(ids.layout, fan ? 'fan' : 'rack', fan ? tr('Fan') : tr('Rows'), fan ? tr('Hand as a fan') : tr('Hand in rows'));
      tcPhoneTool(ids.colours, 'colours', tr('Suits'), tr('Four-colour suits'));
      tcSyncColoursBtn(ids.colours);
    }

    /** The cards in the middle take the room that is left on the table. Call after seats and words are drawn. */
    function tcPhoneFit(section) {
      const mid = section.querySelector('.cp-middle');
      if (!mid || !mid.offsetParent) return;
      const shown = e => e.offsetWidth > 0 && getComputedStyle(e).position !== 'absolute';
      let across, words = 14;
      if (mid.classList.contains('cp-board')) {
        const n = Math.max(4, mid.children.length);
        across = (mid.clientWidth - 5 * (n - 1)) / n;
        words = 6;
      } else if (mid.classList.contains('cp-four')) {
        across = (mid.clientWidth - 30) / 4;
        const chip = mid.querySelector('.cp-fit');   // one above and one below each card
        words = chip ? 2 * chip.offsetHeight + 14 : 58;
      } else {
        // What stands under a pile (count, take button) or, on short phones, beside it.
        across = mid.clientWidth / 3.4;
        mid.querySelectorAll('.cp-spot').forEach(spot => {
          const beside = getComputedStyle(spot).flexDirection.startsWith('row');
          const rest = Array.from(spot.children).filter(e => !e.classList.contains('cp-stack') && shown(e));
          const size = rest.reduce((sum, e) => sum + 9 + (beside ? e.offsetWidth : e.offsetHeight), 0);
          if (beside && size) across = Math.min(across, (mid.clientWidth - 14) / 2 - size - 8);
          else if (size) words = Math.max(words, size + 16);
        });
      }
      const w = Math.max(30, Math.min(112, Math.floor((mid.clientHeight - words) / 1.42), Math.floor(across)));
      section.style.setProperty('--cp-pile-w', w + 'px');
    }

    /**
     * The hand as large as its box allows, with every gesture.
     * opts: cardOpts(card, group), stack, emptyText, gestures (see attachHandGestures)
     */
    function tcPhoneHand(el, cards, opts) {
      const cs = getComputedStyle(el);
      const width = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      const n = opts.stack ? tcStackHand(cards).length : cards.length;
      const plan = tcHandPlan(n, width, el.clientHeight, { fan: tcLayout() === 'fan', maxRows: n < 4 ? 1 : 4 });
      tcFlipHand(el, () => {
        el.innerHTML = renderHandRack(cards, { plan, stack: opts.stack, cardOpts: opts.cardOpts, emptyText: opts.emptyText });
      });
      attachHandGestures(el, Object.assign({ peek: true }, opts.gestures));
      return plan;
    }

    /**
     * Deal: the cards come from the deck one after the other. Once per game, only for the eye.
     * The "Get ready" count covers the start, so the deal waits for it to go.
     */
    function tcPhoneDeal(section, deckEl) {
      const count = document.getElementById('roundCountdownOverlay');
      if (count && !count.hidden && !section._dealWatch) {
        section.classList.add('cp-undealt');
        section._dealWatch = new MutationObserver(() => {
          if (!count.hidden) return;
          section._dealWatch.disconnect();
          section._dealWatch = null;
          tcPhoneDeal(section, deckEl);
        });
        section._dealWatch.observe(count, { attributes: true, attributeFilter: ['hidden'] });
        return;
      }
      if (section._dealWatch) return;
      section.classList.remove('cp-undealt');
      const els = section.querySelectorAll('.cp-pair, .cp-hand .tc-slot > [data-card-id]');
      const from = deckEl && deckEl.getBoundingClientRect();
      if (!from || !from.width || tcReducedMotion() || !Element.prototype.animate) return;
      Array.from(els).forEach((el, i) => {
        const to = el.getBoundingClientRect();
        const dx = from.left + from.width / 2 - to.left - to.width / 2;
        const dy = from.top + from.height / 2 - to.top - to.height / 2;
        el.animate([
          { translate: dx.toFixed(0) + 'px ' + dy.toFixed(0) + 'px', scale: 0.5, opacity: 0 },
          { opacity: 1, offset: 0.2 },
          { translate: '0px 0px', scale: 1, opacity: 1 },
        ], { duration: TC_DRAW_MS, delay: i * 70, easing: 'cubic-bezier(0, 0, 0.2, 1)', fill: 'backwards' });
      });
    }

    /** A big moment in the middle of the table: "Bo picked up 7". kind: 'burn' | 'bad' | 'good' | '' */
    function tcPhoneCall(tableEl, text, kind) {
      const old = tableEl.querySelector('.cp-call');
      if (old) old.remove();
      const call = document.createElement('div');
      call.className = 'cp-call' + (kind ? ' cp-call-' + kind : '');
      call.textContent = text;
      tableEl.appendChild(call);
      setTimeout(() => call.remove(), 1900);
    }

    /** A refused card: the rule that stopped it blinks on the table, where the answer is. */
    function tcPhoneNudge(el) {
      if (!el) return;
      el.classList.remove('cp-nudge');
      void el.offsetWidth;
      el.classList.add('cp-nudge');
    }

    // ----- Parts for one kind of game (how to use them: top of public/css/card-phone.css) -----

    /**
     * Cards shared by all (Hold'em) or the dealer's (Blackjack). null in cards is a face-down card.
     * opts: slots (empty places up to this many). Only a card that is new comes in; the rest stand still.
     */
    function tcPhoneBoard(el, cards, opts) {
      const want = cards.map(c => (c ? c.suit + c.rank : 'back'));
      while (want.length < tcNum(opts && opts.slots)) want.push('');
      const old = Array.from(el.children);
      want.forEach((key, i) => {
        const was = old[i];
        // The colours are part of the picture, so switching them draws the card again.
        const look = key + (tcFourColourOn ? '4' : '');
        if (was && was.dataset.look === look) return;
        const box = document.createElement('div');
        box.innerHTML = key ? renderTableCard(cards[i], { facedown: !cards[i], dataId: '' }) : '<div class="tc-card tc-md tc-empty"></div>';
        const card = box.firstChild;
        card.dataset.look = look;
        card.dataset.card = key;
        if (key && !(was && was.dataset.card === key)) {
          card.classList.add(was && was.dataset.card === 'back' ? 'cp-turned' : 'cp-came');
          card.style.animationDelay = Math.max(0, i - old.filter(o => o.dataset.card).length) * 110 + 'ms';
        }
        if (was) was.replaceWith(card); else el.appendChild(card);
      });
      old.slice(want.length).forEach(e => e.remove());
    }

    /**
     * Sjuan: the four suits. stacks: { h: 7, ... } the card on top of each.
     * opts: mine(suit, rank) true lights the card that fits, gone(suit, rank) true when that card is on
     * the table already (its room stays), onTap(suit), last (suit just played on)
     */
    function tcPhoneSuits(el, stacks, opts) {
      opts = opts || {};
      const fits = (suit, rank) => {
        if (rank < 1 || rank > 13) return '<span class="cp-fit cp-fit-end">✓</span>';
        const mine = opts.mine && opts.mine(suit, rank);
        return '<span class="cp-fit' + (mine ? ' cp-fit-mine' : '') + (opts.gone && opts.gone(suit, rank) ? ' cp-fit-gone' : '') + '">' + renderCardChip({ suit, rank }) + '</span>';
      };
      el.innerHTML = ['h', 'd', 'c', 's'].map(suit => {
        const rank = tcNum(stacks[suit]);
        const hot = opts.mine && (opts.mine(suit, rank + 1) || opts.mine(suit, rank - 1));
        return '<div class="cp-lane' + (hot ? ' cp-hot' : '') + (opts.last === suit ? ' cp-lane-last' : '') + '" data-suit="' + suit + '">' +
          fits(suit, rank + 1) + '<div class="cp-stack">' + (opts.start && opts.start(suit) ? '<div class="tc-card tc-pile-top tc-suit-' + suit + ' cp-start"><b>' + tcRankLabel(rank) + '</b>' + tcSuitSvg(suit) + '</div>'
            : renderTableCard({ id: 'stack-' + suit, suit, rank }, { dataId: '', className: 'tc-pile-top' })) + '</div>' + fits(suit, rank - 1) + '</div>';
      }).join('');
      el.onclick = e => {
        const lane = e.target.closest('.cp-lane');
        if (lane && opts.onTap) opts.onTap(lane.dataset.suit);
      };
    }

    /**
     * The bet panel. b: { value, min, max, step (of + and -), notch (of the slider, else step), label,
     * chips: [{ label, to }], slider (true while raising), onChange(value) }. Its parts stay in place, so a slider under the thumb is never cut off.
     */
    function tcPhoneBet(el, b) {
      el._bet = b;
      if (!el.querySelector('.cp-bet')) {
        el.innerHTML = '<div class="cp-bet"><button type="button" class="cp-step" data-dir="-1" aria-label="' + tr('Less') + '">−</button>' +
          '<div class="cp-amount" role="status"><small></small><b></b></div>' +
          '<button type="button" class="cp-step" data-dir="1" aria-label="' + tr('More') + '">+</button></div>' +
          '<input type="range" class="cp-slider" aria-label="' + tr('Amount') + '"><div class="cp-chips"></div>';
        const set = v => {
          const now = el._bet;
          const to = Math.max(now.min, Math.min(now.max, v));
          if (to === now.value) return;
          tcPhoneBet(el, Object.assign({}, now, { value: to }));
          if (now.onChange) now.onChange(to);
        };
        el.addEventListener('click', e => {
          const step = e.target.closest('.cp-step'), chip = e.target.closest('.cp-chip');
          if (step) set(el._bet.value + step.dataset.dir * (el._bet.step || 10));
          else if (chip) set(Number(chip.dataset.to));
        });
        el.querySelector('.cp-slider').addEventListener('input', e => {
          // The last notch is always everything, also when the chips are no even number of steps.
          const v = Number(e.target.value), now = el._bet, step = now.notch || now.step || 10;
          set(v > now.max - step / 2 ? now.max : Math.round(v / step) * step);
        });
      }
      const slider = el.querySelector('.cp-slider');
      slider.hidden = !b.slider;
      slider.min = b.min; slider.max = b.max; slider.step = 1;
      if (Number(slider.value) !== b.value) slider.value = b.value;
      slider.style.setProperty('--cp-fill', (b.max > b.min ? (b.value - b.min) / (b.max - b.min) * 100 : 100) + '%');
      el.querySelector('.cp-amount small').textContent = b.label || tr('Your bet');
      el.querySelector('.cp-amount b').textContent = tcNum(b.value);
      const steps = el.querySelectorAll('.cp-step');
      steps[0].disabled = b.value <= b.min;
      steps[1].disabled = b.value >= b.max;
      const row = el.querySelector('.cp-chips');
      const key = JSON.stringify(b.chips || []);
      if (row.dataset.key !== key) {
        row.dataset.key = key;
        row.innerHTML = (b.chips || []).map((c, i) => '<button type="button" class="cp-chip cp-chip-' + (i % 6) + '" data-to="' + tcNum(c.to) + '">' + escapeHtml(String(c.label)) + '</button>').join('');
      }
      row.querySelectorAll('.cp-chip').forEach(c => c.classList.toggle('cp-chip-on', Number(c.dataset.to) === b.value));
    }

    /**
     * My own hands side by side (Blackjack after a split; one hand takes the whole width).
     * hands: [{ cards, value, note, live, kind: 'good' | 'bad' | '' }]
     */
    function tcPhoneHands(el, hands) {
      el.classList.add('cp-hands');
      const key = JSON.stringify(hands.map(h => h.cards.map(c => c && c.id)));
      const same = el.dataset.key === key;   // only the words changed: no new arrivals
      const known = new Set((el._ids || []));
      el.dataset.key = key;
      el.innerHTML = hands.map(h => '<div class="cp-one' + (h.live ? ' cp-hand-live' : '') + (h.kind ? ' cp-one-' + h.kind : '') + '"><div class="cp-one-cards"></div>' +
        '<div class="cp-one-words"><b>' + escapeHtml(String(h.value == null ? '' : h.value)) + '</b><span>' + escapeHtml(h.note || '') + '</span></div></div>').join('');
      el.querySelectorAll('.cp-one-cards').forEach((box, i) => {
        const cards = hands[i].cards;
        const plan = tcHandPlan(cards.length, box.clientWidth, box.clientHeight, { minStep: 18, maxRows: cards.length < 4 ? 1 : 3 });
        box.innerHTML = renderHandRack(cards, { plan, emptyText: ' ', cardOpts: c => ({ className: !same && !known.has(c.id) ? 'cp-came' : '' }) });
      });
      el._ids = hands.flatMap(h => h.cards.map(c => c && c.id));
    }

    /** Melds marked in a hand: returns cardOpts for tcPhoneHand. ordered: as drawn; melds: [{ type, cards }] */
    function tcPhoneMelds(ordered, melds) {
      const of = {};
      (melds || []).forEach((m, i) => (m.cards || []).forEach(c => { of[c.id] = { i, kind: m.type === 'run' ? 'run' : 'set' }; }));
      return card => {
        const m = of[card.id];
        if (!m) return {};
        const at = ordered.findIndex(c => c.id === card.id);
        const before = at > 0 ? of[ordered[at - 1].id] : null;
        return { meld: m.kind, className: before && before.i === m.i ? '' : 'cp-meld-first' };
      };
    }

    /** The quieter button beside the main one. b: null (gone) or { label, action, kind: 'warn' | '', disabled } */
    function tcPhoneSecond(id, b) {
      const btn = document.getElementById(id);
      btn.hidden = !b;
      if (!b) return;
      btn.textContent = b.label;
      btn.dataset.action = b.action || '';
      btn.disabled = !!b.disabled;
      btn.classList.toggle('cp-warn', b.kind === 'warn');
    }

    /**
     * The end, filling the table (the section also needs cp-over).
     * e: { title, avatar (of the winner), rows: [{ place: 1, 2 ... or mark: any word, left: true (gave up, no
     * place), name, note, me }] best first, foot (a small line under them) }
     */
    function tcPhoneEnd(el, e) {
      const rows = e.rows || [];
      el.classList.toggle('cp-end-few', rows.length < 4);
      el.classList.toggle('cp-end-many', rows.length > 6);
      const html = (e.avatar ? '<i class="cp-end-face">' + TC_CROWN + escapeHtml(String(e.avatar).trim()) + '</i>' : '') + '<p>' + escapeHtml(e.title) + '</p>' +
        rows.map(r => '<div class="' + (r.place === 1 ? 'cp-first' : '') + (r.me ? ' cp-me' : '') + '"><span>' + escapeHtml(r.left ? '\u2013' : r.mark || (r.place ? tcNth(r.place) : '')) + '</span><span>' + escapeHtml(r.name) + '</span>' +
          (r.left || r.note ? '<em>' + escapeHtml(r.left ? tr('left') : r.note) + '</em>' : '') + '</div>').join('') + (e.foot ? '<small>' + escapeHtml(e.foot) + '</small>' : '');
      if (el._html !== html) { el._html = html; el.innerHTML = html; }   // a redraw must not drop the crown again
    }
    /** The status line at the end says my own place; who won stands under it. */
    function tcPhoneEndStatus(rows) {
      const mine = rows.find(r => r.me);
      if (!mine || !mine.place || rows.length < 2) return { text: tr('Game over') };
      return { text: (mine.place === 1 ? '\u{1F3C6} ' : '') + tr('You came {place}', { place: tcNth(mine.place) }), meta: tr('{n} players', { n: rows.length }), mode: mine.place === 1 ? 'act' : '' };
    }
