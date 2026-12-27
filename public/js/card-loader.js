// The loading screen of the TV: the four Smallhours cards open and close like a fan, so nobody thinks it is stuck.
//
//   const loading = SH.cardLoader(box, { title, text, bar: true });   fills box, which must be positioned
//   loading.step(text, share)     another line of text, and how far it is (0..1; the bar only moves forward)
//   loading.fail(text)            the cards stand still and the text stays
//   loading.done()                fades out and removes itself
//
//   SH.loadingCover.show({ title, text, after, limit })   the same over the whole page: after so many ms, at most `limit` ms
//   SH.loadingCover.hide()
//
// Texts are the English ones (trKey in a game); they are translated here. A game that builds something on the TV
// uses cardLoader; while the server prepares a game host.html shows the cover by itself.
// Works before i18n.js has loaded, and on /tv, which never loads it. Load it after game-api.js, which makes SH. Styles: public/css/card-loader.css.

(function (root) {
  const SH = root.SH = root.SH || {};
  const PERIOD = 2200;             // ms for once open and shut, as in card-loader.css and MainActivity.java
  const FADE = 260;
  const MOON = '<svg viewBox="0 0 19.5 33.5" aria-hidden="true"><circle cx="8.75" cy="14.75" r="7" fill="#0b1530"/><circle cx="12.05" cy="11.95" r="5.9" fill="#facc15"/></svg>';   // as in the logo

  function cardLoader(box, { title = '', text = '', bar = false, page = false } = {}) {
    const doc = box.ownerDocument || root.document;
    const say = t => root.tr?.(t) ?? t;
    const add = (parent, tag, name) => {
      const el = doc.createElement(tag);
      el.className = name;
      parent.appendChild(el);
      return el;
    };
    const el = add(box, 'div', 'card-loader' + (page ? ' is-page' : ''));
    el.setAttribute('role', 'status');
    const fan = add(el, 'div', 'cl-fan');
    for (let i = 0; i < 4; i++) {
      const card = add(fan, 'div', 'cl-card');
      // By the clock: every loading screen, also the app's own, is at the same point of the movement.
      card.style.animationDelay = -(Date.now() % PERIOD) + 'ms';
      if (i === 3) card.innerHTML = MOON;
    }
    const word = add(el, 'img', 'cl-word');
    word.alt = 'Smallhours';
    word.src = '/images/smallhours-wordmark.svg';
    let head = null, fill = null, full = 0, over = false;
    if (bar) fill = add(add(el, 'div', 'cl-track'), 'div', 'cl-bar');
    const line = add(el, 'div', 'cl-text');

    function name(t) {
      if (!t && !head) return;
      if (!head) { head = add(el, 'div', 'cl-title'); el.insertBefore(head, bar ? fill.parentNode : line); }
      head.textContent = say(t);
    }
    name(title);
    line.textContent = say(text);

    return {
      el,
      name,
      step(t, share) {
        if (over) return;
        if (t != null) line.textContent = say(t);
        if (Number.isFinite(share) && fill) {
          full = Math.max(full, Math.min(1, share));
          fill.style.transform = `scaleX(${full.toFixed(3)})`;
        }
      },
      fail(t) {
        if (over) return;
        over = true;
        el.classList.add('is-failed');
        if (fill) fill.parentNode.remove();
        line.textContent = say(t);
      },
      done() {
        over = true;
        el.classList.add('is-done');
        setTimeout(() => el.remove(), FADE);
      },
    };
  }
  cardLoader.PERIOD = PERIOD;

  /** One for the whole page: from the first moment on a TV until the lobby is drawn, and while the server prepares a game. */
  function createCover() {
    let loader = null, waits = 0, limit = 0;
    function open(o) {
      waits = 0;
      loader = cardLoader(root.document.body, { ...o, page: true });
    }
    function hide() {
      clearTimeout(waits); clearTimeout(limit);
      waits = limit = 0;
      loader?.done();
      loader = null;
    }
    return {
      show(o = {}) {
        if (loader) { loader.name(o.title || ''); loader.step(o.text || ''); }
        else if (waits) return;                        // asked again while it waits: the wait goes on
        else if (o.after) waits = setTimeout(open, o.after, o);
        else open(o);
        clearTimeout(limit);
        limit = setTimeout(hide, o.limit || 15000);     // whatever happens, the page behind it can be seen again
      },
      hide,
      get shown() { return !!loader; },
    };
  }

  SH.cardLoader = cardLoader;
  SH.loadingCover = createCover();
})(typeof window === 'undefined' ? globalThis : window);
