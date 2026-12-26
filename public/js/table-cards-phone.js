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
      return names[id] || 'Player';
    }
    function tcAvatar(id) {
      if (String(id).startsWith('bot_')) return ((SH.aiPersona(id) || {}).avatar || '\u{1F916}') + ' ';
      const p = (state.players || []).find(x => x.playerId === id);
      return p && p.avatar ? p.avatar + ' ' : '';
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
     * turn, out, tag, chips: [card, or null for a back], ranksOnly }]
     */
    function tcPhoneSeats(el, seats) {
      el.className = 'cp-seats cp-seats-' + Math.min(8, seats.length);
      el.innerHTML = seats.map(s =>
        '<div class="cp-seat' + (s.turn ? ' cp-seat-turn' : '') + (s.out ? ' cp-seat-out' : '') + '">' +
          '<div class="cp-seat-head"><span class="cp-seat-av">' + escapeHtml(String(s.avatar || '').trim() || '🙂') + '</span>' +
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
      tcPhoneTool(ids.sort, 'sort', sortWord, 'Sort: ' + sortWord);
      tcPhoneTool(ids.layout, fan ? 'fan' : 'rack', fan ? 'Fan' : 'Rows', fan ? 'Hand as a fan' : 'Hand in rows');
      tcPhoneTool(ids.colours, 'colours', 'Suits', 'Four-colour suits');
      tcSyncColoursBtn(ids.colours);
    }

    /** The piles (or .cp-board: up to five shared cards) take the height that is left on the table. Call after seats and words are drawn. */
    function tcPhoneFit(section) {
      const mid = section.querySelector('.cp-middle');
      if (!mid || !mid.offsetParent) return;
      // On short screens the count sits on the pile's corner instead of under it.
      const count = mid.querySelector('.cp-count');
      const words = count && getComputedStyle(count).position !== 'absolute' ? 38 : 14;
      const w = Math.max(30, Math.min(112, Math.floor((mid.clientHeight - words) / 1.42), Math.floor(mid.classList.contains('cp-board') ? (mid.clientWidth - 20) / 5 : mid.clientWidth / 3.4)));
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
      const plan = tcHandPlan(n, width, el.clientHeight, { fan: tcLayout() === 'fan' });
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
