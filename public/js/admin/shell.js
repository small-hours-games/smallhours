// Small Hours - The admin area: menu, addresses, dialogs and talking to the server. Each page is a file beside this one.
//
//   SHAdmin.page({ id, title, order, show(box, params), hide() })
//     Address /admin/<id>/<rest>?<query>. params is { rest: 'a/b', parts: ['a', 'b'], query: URLSearchParams }.
//     `box` is empty when the page opens. When only the rest or the query changes, show runs again with the same
//     box. An error thrown by show is shown with a "Try again". hide runs when another page opens: stop timers and
//     sound there. The box is then out of the document, so an answer that comes late changes nothing people see.
//   SHAdmin.go('/admin/games/quiz', { replace })   open an address without loading the page anew. Plain links work too.
//   SHAdmin.api(path, { method, body })            JSON in and out. Errors are an Error with a readable text.
//   SHAdmin.esc(text)                              text for innerHTML. Everything from people, games and the database.
//   SHAdmin.ask({ title, text, yes, danger })      a question; a promise of true or false.
//   SHAdmin.toast(text, bad)                       a short message at the bottom.
//   SHAdmin.every(ms, work)                        work now and again and again, not in a hidden tab. Returns stop().
//   SHAdmin.redraw(el, html)                       innerHTML, but only when it changed, and the keyboard stays where it was.
//   SHAdmin.focusKey(el, key)                      the keyboard back to the element with that data-key.
//   SHAdmin.badge(id, number)                      the red number in the menu.
//   SHAdmin.count(2, 'room', 'rooms')  SHAdmin.time(date)  SHAdmin.days(7)  small helpers.
(() => {
  const $ = id => document.getElementById(id);
  const pages = new Map();
  const badges = {};
  const devTitle = document.title.startsWith('DEV') ? 'DEV · ' : '';
  let current = null;
  let box = null;
  let started = false;
  let shown = '';   // the address of what is on the screen

  const esc = text => String(text ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const count = (n, one, many) => `${n} ${Number(n) === 1 ? one : many}`;
  const time = date => (date ? new Date(date).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');

  /** The last `n` days, today included, as the statistics want them: Swedish days. */
  function days(n) {
    const day = at => new Date(at).toLocaleDateString('sv-SE', { timeZone: 'Europe/Stockholm' });
    const to = day(Date.now());
    return { from: new Date(Date.parse(to) - (n - 1) * 86400000).toISOString().slice(0, 10), to };
  }

  // --- The server ---

  function signIn() {
    location.href = `/admin/login?next=${encodeURIComponent(location.pathname + location.search)}`;
  }

  async function api(path, { method = 'GET', body, headers } = {}) {
    const raw = body === undefined || typeof body === 'string' || body instanceof ArrayBuffer;
    let res;
    try {
      res = await fetch(path, {
        method,
        headers: { ...(body instanceof ArrayBuffer ? {} : { 'Content-Type': 'application/json' }), ...headers },
        body: raw ? body : JSON.stringify(body),
      });
    } catch {
      throw new Error('The server does not answer. It may be restarting.');
    }
    if (res.status === 401) {
      signIn();
      throw new Error('You are signed out.');
    }
    const data = await res.json().catch(() => null);
    if (!res.ok) throw Object.assign(new Error(data?.error || `The server answered with an error (${res.status}).`), { status: res.status });
    return data ?? {};
  }

  // --- Dialog, messages ---

  function ask({ title, text = '', yes = 'Yes', danger = false }) {
    return new Promise(done => {
      const dialog = document.createElement('dialog');
      dialog.className = 'ask';
      dialog.setAttribute('aria-labelledby', 'askTitle');
      dialog.innerHTML = '<h2 id="askTitle"></h2><p></p><div class="acts"><button type="button">Cancel</button><button type="button"></button></div>';
      const [no, ok] = dialog.querySelectorAll('button');
      dialog.querySelector('h2').textContent = title;
      dialog.querySelector('p').textContent = text;
      ok.textContent = yes;
      ok.className = danger ? 'danger' : 'go';
      no.onclick = () => dialog.close();
      ok.onclick = () => dialog.close('yes');
      dialog.onclick = e => { if (e.target === dialog) dialog.close(); };
      const from = document.activeElement;
      dialog.onclose = () => {
        dialog.remove();
        if (!from?.isConnected) focusKey(document, from?.dataset?.key);   // its list was drawn again meanwhile
        done(dialog.returnValue === 'yes');
      };
      document.body.append(dialog);
      dialog.showModal();   // the first button gets the focus: Cancel
    });
  }

  function toast(text, bad = false) {
    const el = document.createElement('div');
    el.className = bad ? 'toast bad' : 'toast';
    el.textContent = text;
    $('toasts').append(el);
    setTimeout(() => el.remove(), bad ? 9000 : 5000);
  }

  function redraw(el, html) {
    if (el.shHtml === html) return;
    const key = el.contains(document.activeElement) ? document.activeElement.dataset.key : null;
    el.innerHTML = el.shHtml = html;
    focusKey(el, key);
  }

  /** The keyboard goes back to the button it was on, when that was drawn again. */
  function focusKey(el, key) {
    if (key) [...el.querySelectorAll('[data-key]')].find(x => x.dataset.key === key)?.focus({ preventScroll: true });
  }

  function every(ms, work) {
    let timer = null;
    let stopped = false;
    let busy = false;
    async function run() {
      clearTimeout(timer);
      if (stopped || busy || document.hidden) return;
      busy = true;
      try { await work(); } catch (err) { console.warn('[admin]', err); }
      busy = false;
      if (!stopped) timer = setTimeout(run, ms);
    }
    document.addEventListener('visibilitychange', run);
    run();
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', run);
    };
  }

  // --- Pages and addresses ---

  function where() {
    const parts = location.pathname.split('/').slice(2).filter(Boolean).map(part => {
      try { return decodeURIComponent(part); } catch { return part; }
    });
    const id = parts.shift() || 'overview';
    return { id, params: { rest: parts.join('/'), parts, query: new URLSearchParams(location.search) } };
  }

  function drawMenu() {
    const list = [...pages.values()].sort((a, b) => a.order - b.order);
    redraw($('menu'), list.map(p => `<a href="/admin${p.id === 'overview' ? '' : `/${esc(p.id)}`}" data-key="${esc(p.id)}" ${p.id === current ? 'class="on" aria-current="page"' : ''}>${esc(p.title)}${badges[p.id] ? `<i aria-label="${badges[p.id]} waiting for you">${badges[p.id]}</i>` : ''}</a>`).join(''));
  }

  /** On a phone the menu is a row: keep the open page in sight. */
  function showMenuItem() {
    const menu = $('menu');
    const on = menu.querySelector('.on');
    if (on && menu.scrollWidth > menu.clientWidth) menu.scrollLeft = on.offsetLeft - (menu.clientWidth - on.offsetWidth) / 2;
  }

  function badge(id, number) {
    badges[id] = number;
    drawMenu();
  }

  function fail(el, err, again) {
    el.innerHTML = `<div class="empty"><h2>This page could not be shown</h2><p>${esc(err.message)}</p><button type="button">Try again</button></div>`;
    el.shHtml = null;
    el.querySelector('button').onclick = again;
  }

  async function show() {
    shown = location.pathname + location.search;
    const at = where();
    const page = pages.get(at.id) || pages.get('overview');
    const opened = current !== page.id;
    if (opened) {
      for (const dialog of document.querySelectorAll?.('dialog.ask') || []) dialog.close();   // it asked about the page before
      if (current) pages.get(current).hide?.();
      current = page.id;
      box = document.createElement('div');
      box.className = `page page-${page.id}`;
      $('view').replaceChildren(box);
      scrollTo(0, 0);
      document.title = `${devTitle}${page.title} · Smallhours admin`;
      drawMenu();
      showMenuItem();
    }
    const mine = box;
    try {
      await page.show(mine, at.params);
    } catch (err) {
      console.warn('[admin]', err);
      fail(mine, err, () => { if (mine === box) reopen(); });
    }
  }

  /** Open the page anew, with an empty box. */
  function reopen() {
    pages.get(current)?.hide?.();
    current = null;
    show();
  }

  /** Registering a page again replaces it and keeps its place in the menu. */
  function page(def) {
    pages.set(def.id, { ...def, order: pages.get(def.id)?.order ?? def.order ?? 100 });
    if (!started) return;
    drawMenu();
    if (current === def.id) reopen();
  }

  function go(address, { replace = false } = {}) {
    const from = current;
    const same = new URL(address, location.href).href === location.href;
    history[replace || same ? 'replaceState' : 'pushState'](null, '', address);
    const done = show();
    if (from !== current) $('view').focus({ preventScroll: true });
    return done;
  }

  // --- The Statistics pages come from the stats service, which may be away ---

  const statsPage = text => ({
    id: 'statistics', title: 'Statistics', order: 60,
    show(el) {
      el.innerHTML = `<div class="head"><h1>Statistics</h1></div><div class="empty">${text}</div>`;
      el.querySelector('button')?.addEventListener('click', loadStatistics);
    },
  });

  function loadStatistics() {
    page(statsPage('<p>Loading…</p>'));
    const css = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: '/admin/stats-ui/stats.css' });
    document.head.append(css);
    const script = document.createElement('script');
    script.src = '/admin/stats-ui/stats.js';
    script.onerror = async () => {
      script.remove();
      css.remove();
      // Switched off on this server, away, or are we signed out? The answer says which.
      const off = await api('/admin/api/stats/status').then(() => false, err => /are off/.test(err.message));
      page(statsPage(off ? '<h2>Statistics are switched off on this server</h2><p>No games are recorded here. They start with the settings STATS_URL and STATS_TOKEN.</p>'
        : '<h2>Statistics cannot be reached right now</h2><p>Games and rooms are not affected, and everything else here works.</p><button type="button">Try again</button>'));
    };
    document.body.append(script);
  }

  // --- Start ---

  function followLink(e) {
    const a = e.target.closest?.('a[href^="/admin"]');
    if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (a.target || a.hasAttribute('download') || a.pathname.startsWith('/admin/api/')) return;
    e.preventDefault();
    if (a.href !== location.href.split('#')[0]) go(a.getAttribute('href'));   // the open page keeps what is typed in it
  }

  function start() {
    loadStatistics();
    started = true;
    document.addEventListener('click', followLink);
    // "Skip the menu" only changes the #part of the address.
    addEventListener('popstate', () => (location.pathname + location.search === shown ? undefined : show()));
    $('signOut').onclick = async () => {
      try {
        await api('/admin/logout', { method: 'POST' });
        location.href = '/';
      } catch (err) { toast(err.message, true); }
    };
    api('/admin/api/me').then(({ user }) => { $('who').textContent = user.email || user.name || user.sub; }).catch(() => {});
    show();
    document.fonts?.ready.then(showMenuItem);   // the letters change its width
  }

  window.SHAdmin = { page, go, api, esc, ask, toast, every, redraw, focusKey, badge, count, time, days, start };
})();
