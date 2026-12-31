// Shows a page of this computer's server on a screen that only opens SITE: the browser's debugger answers
// every request for SITE with the local server's files, and the page's WebSockets run through the debugger
// too. Nothing on the real site is used or changed.
export const SITE = 'https://dev.smallhours.se';

/** One page of a browser, over the Chrome DevTools Protocol. `base`: http://127.0.0.1:<port> */
export async function openPage(base, Socket = globalThis.WebSocket) {
  let tab;
  for (let i = 0; i < 40 && !tab; i++) {
    tab = (await (await fetch(`${base}/json`)).json()).find(t => t.type === 'page' && t.webSocketDebuggerUrl);
    if (!tab) await new Promise(ok => setTimeout(ok, 250));
  }
  if (!tab) throw new Error('the browser shows no page');
  const ws = new Socket(tab.webSocketDebuggerUrl);
  await new Promise((ok, no) => { ws.addEventListener('open', ok); ws.addEventListener('error', () => no(new Error('the debugger refused the connection'))); });
  const waiting = new Map(), handlers = new Map();
  let id = 0, closed = false;
  ws.addEventListener('close', () => { closed = true; for (const w of waiting.values()) w.no(new Error('the page went away')); waiting.clear(); });
  ws.addEventListener('message', e => {
    const m = JSON.parse(e.data);
    if (m.id) { const w = waiting.get(m.id); waiting.delete(m.id); if (m.error) w?.no(new Error(m.error.message)); else w?.ok(m.result); } else for (const fn of handlers.get(m.method) || []) fn(m.params);
  });
  const call = (method, params = {}) => new Promise((ok, no) => {
    if (closed) return no(new Error('the page went away'));
    waiting.set(++id, { ok, no });
    ws.send(JSON.stringify({ id, method, params }));
  });
  return {
    call,
    on: (method, fn) => handlers.set(method, [...(handlers.get(method) || []), fn]),
    async run(expression) {
      const r = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result.value;
    },
    close: () => ws.close(),
  };
}

/** Runs in the page before its own scripts: WebSockets to our own server go through the debugger. */
function tunnel() {
  if (window.top !== window || window.__shTunnel) return;
  const Real = window.WebSocket, sockets = new Map(), run = Math.random().toString(36).slice(2, 8);
  let count = 0;
  class Tunnel extends EventTarget {
    constructor(url, protocols) {
      const to = new URL(url, location.href);
      if (to.host !== location.host) return new Real(url, protocols);
      super();
      Object.assign(this, { url: to.href, readyState: 0, bufferedAmount: 0, protocol: '', extensions: '', binaryType: 'blob', onopen: null, onmessage: null, onclose: null, onerror: null });
      this.key = `${run}-${++count}`;
      sockets.set(this.key, this);
      window.shTunnel(JSON.stringify({ key: this.key, open: to.pathname + to.search }));
    }
    send(data) {
      if (this.readyState === 0) throw new DOMException('Still in CONNECTING state', 'InvalidStateError');
      if (this.readyState === 1) window.shTunnel(JSON.stringify({ key: this.key, data: String(data) }));
    }
    close(code, reason) {
      if (this.readyState > 1) return;
      this.readyState = 2;
      window.shTunnel(JSON.stringify({ key: this.key, close: code || 1000, reason }));
    }
  }
  for (const [name, value] of Object.entries({ CONNECTING: 0, OPEN: 1, CLOSING: 2, CLOSED: 3 })) { Tunnel[name] = value; Tunnel.prototype[name] = value; }
  window.WebSocket = Tunnel;
  window.__shTunnel = (key, type, detail) => {
    const s = sockets.get(key);
    if (!s) return;
    if (type === 'open') s.readyState = 1;
    if (type === 'close') { s.readyState = 3; sockets.delete(key); }
    const e = type === 'message' ? new MessageEvent('message', { data: detail }) : type === 'close' ? new CloseEvent('close', detail) : new Event(type);
    s.dispatchEvent(e);
    s[`on${type}`]?.(e);
    if (type === 'message') window.__shBench?.heard(detail);
  };
}

/** `edit(path, text)` may change a script on its way to the page. */
export async function bridge(page, local, { Socket = globalThis.WebSocket, edit = (_p, text) => text, scripts = [], onError = () => {} } = {}) {
  const sockets = new Map(), quietly = p => p.catch(() => {});
  const tell = (key, type, detail) => quietly(page.call('Runtime.evaluate', { expression: `window.__shTunnel?.(${JSON.stringify(key)},${JSON.stringify(type)},${JSON.stringify(detail ?? null)})` }));
  const dropAll = () => { for (const s of sockets.values()) s.close(); sockets.clear(); };

  page.on('Runtime.bindingCalled', ({ name, payload }) => {
    if (name !== 'shTunnel') return;
    const m = JSON.parse(payload);
    if (m.open) {
      const s = new Socket(local.replace(/^http/, 'ws') + m.open);
      sockets.set(m.key, s);
      const mine = fn => e => { if (sockets.get(m.key) === s) fn(e); };
      s.addEventListener('open', mine(() => tell(m.key, 'open')));
      s.addEventListener('message', mine(e => tell(m.key, 'message', e.data)));
      s.addEventListener('close', mine(e => { sockets.delete(m.key); tell(m.key, 'close', { code: e.code, reason: e.reason, wasClean: e.wasClean }); }));
      s.addEventListener('error', () => {});               // a close follows
      return;
    }
    const s = sockets.get(m.key);
    if (m.data !== undefined && s?.readyState === 1) s.send(m.data);
    if (m.close) s?.close(m.close >= 3000 && m.close < 5000 ? m.close : 1000);
  });
  page.on('Fetch.requestPaused', async ({ requestId, request }) => {
    try {
      const to = new URL(request.url), headers = {};
      for (const [k, v] of Object.entries(request.headers)) if (/^(accept|content-type|range|x-.*)$/i.test(k)) headers[k] = v;
      const r = await fetch(local + to.pathname + to.search, { method: request.method, headers, body: request.postData, redirect: 'manual' });
      let body = Buffer.from(await r.arrayBuffer());
      if (/javascript/.test(r.headers.get('content-type') || '')) body = Buffer.from(edit(to.pathname, body.toString('utf8')));
      const out = [...r.headers].filter(([k]) => !/^(content-(length|encoding)|transfer-encoding|connection|keep-alive|cache-control|etag|last-modified)$/i.test(k)).map(([name, value]) => ({ name, value }));
      await page.call('Fetch.fulfillRequest', { requestId, responseCode: r.status, responseHeaders: [...out, { name: 'cache-control', value: 'no-store' }], body: body.toString('base64') });
    } catch { quietly(page.call('Fetch.failRequest', { requestId, errorReason: 'Failed' })); }   // it left the page meanwhile, or the server is down
  });
  page.on('Runtime.executionContextsCleared', dropAll);
  page.on('Runtime.exceptionThrown', ({ exceptionDetails: d }) => onError(d.exception?.description || d.text));

  await page.call('Runtime.enable');
  await page.call('Page.enable');
  await page.call('Network.enable');
  await page.call('Network.setCacheDisabled', { cacheDisabled: true });   // the real site's files have the same addresses
  await page.call('Network.setBypassServiceWorker', { bypass: true });
  await page.call('Runtime.addBinding', { name: 'shTunnel' });
  for (const fn of [tunnel, ...scripts]) await page.call('Page.addScriptToEvaluateOnNewDocument', { source: `(${fn})()` });
  await page.call('Fetch.enable', { patterns: [{ urlPattern: `${SITE}/*` }] });
  return {
    async goto(path) {
      const went = await page.call('Page.navigate', { url: SITE + path });
      if (went.errorText) throw new Error(`the page did not open: ${went.errorText}`);
    },
    close() { dropAll(); page.close(); },
  };
}
