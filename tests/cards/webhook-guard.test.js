import { describe, it, expect, afterEach } from 'vitest';
import http from 'node:http';
import { isPrivateAddress, checkWebhookUrl, postJson, guardedLookup } from '../../src/cards/webhook-guard.js';
import { validateRemoteSpec, dispatchRemoteWebhook } from '../../src/cards/remote-runtime.js';

function server(handler) {
  return new Promise(resolve => {
    const hits = [];
    const s = http.createServer((req, res) => {
      let body = '';
      req.on('data', c => { body += c; });
      req.on('end', () => { hits.push({ url: req.url, body, headers: req.headers }); handler(req, res); });
    });
    s.listen(0, '127.0.0.1', () => resolve({ s, hits, url: `http://127.0.0.1:${s.address().port}` }));
  });
}

let open = [];
afterEach(async () => {
  await Promise.all(open.map(x => new Promise(r => x.s.close(r))));
  open = [];
});

describe('webhook guard', () => {
  it('classifies private, reserved and public addresses', () => {
    for (const ip of ['10.10.0.21', '127.0.0.1', '169.254.169.254', '172.17.0.1', '192.168.1.5', '100.64.0.1',
      '0.0.0.0', '224.0.0.1', '::1', '::', 'fe80::1', 'fd00::1', '::ffff:10.0.0.1', '::ffff:127.0.0.1']) {
      expect(isPrivateAddress(ip), ip).toBe(true);
    }
    for (const ip of ['1.1.1.1', '93.184.216.34', '2606:4700:4700::1111', '::ffff:1.1.1.1']) {
      expect(isPrivateAddress(ip), ip).toBe(false);
    }
    expect(isPrivateAddress('not-an-ip')).toBe(true);
  });

  it('refuses private, loopback and credentialed webhook URLs when a game is saved', () => {
    for (const url of ['http://10.10.0.21:3001/', 'http://127.0.0.1/', 'http://localhost:8080/', 'http://api.localhost/',
      'http://[::1]/', 'http://169.254.169.254/latest/meta-data', 'http://[::ffff:10.0.0.1]/']) {
      expect(checkWebhookUrl(url, { allowPrivate: false }).ok, url).toBe(false);
    }
    expect(checkWebhookUrl('https://user:pw@example.com/', { allowPrivate: false }).ok).toBe(false);
    expect(checkWebhookUrl('ftp://example.com/', { allowPrivate: false }).ok).toBe(false);
    expect(checkWebhookUrl('https://rules.example.com/hook', { allowPrivate: false })).toEqual({ ok: true, url: 'https://rules.example.com/hook' });
    expect(checkWebhookUrl('http://127.0.0.1:9000/', { allowPrivate: true }).ok).toBe(true);
  });

  it('rejects a private webhook in a card-remote spec', () => {
    const base = { id: 'remote-test', label: 'Remote test', kind: 'card-remote' };
    expect(validateRemoteSpec({ ...base, webhookUrl: 'http://10.10.0.21:3001/admin' })).toMatchObject({ ok: false });
    expect(validateRemoteSpec({ ...base, webhookUrl: 'https://rules.example.com/hook' }).ok).toBe(true);
  });

  it('refuses a hostname that resolves to a private address at connect time', async () => {
    const err = await new Promise(r => guardedLookup('localhost', {}, e => r(e)));
    expect(err?.code).toBe('EWEBHOOKPRIVATE');
  });

  it('never reaches a private server, even for a spec saved before the guard', async () => {
    const srv = await server((req, res) => res.end('{"state":{"x":1}}'));
    open.push(srv);
    const reply = await dispatchRemoteWebhook({ webhookUrl: srv.url + '/hook' }, { event: 'setup' });
    expect(reply).toBe(null);
    expect(srv.hits).toHaveLength(0);
  });

  it('posts signed JSON and reads the reply when private targets are allowed (local dev)', async () => {
    const srv = await server((req, res) => res.end('{"ok":true}'));
    open.push(srv);
    const reply = await postJson(srv.url + '/hook', '{"a":1}', { 'Content-Type': 'application/json', 'X-Test': 'y' }, { allowPrivate: true });
    expect(reply).toEqual({ ok: true });
    expect(srv.hits[0]).toMatchObject({ url: '/hook', body: '{"a":1}' });
    expect(srv.hits[0].headers['x-test']).toBe('y');
  });

  it('does not follow redirects, and gives up on bad replies', async () => {
    const redirect = await server((req, res) => { res.writeHead(302, { Location: 'http://127.0.0.1:1/' }); res.end(); });
    const notJson = await server((req, res) => res.end('hello'));
    const huge = await server((req, res) => res.end('"' + 'x'.repeat(2048) + '"'));
    const slow = await server(() => {});
    open.push(redirect, notJson, huge, slow);
    const opt = { allowPrivate: true };
    expect(await postJson(redirect.url, '{}', {}, opt)).toBe(null);
    expect(redirect.hits).toHaveLength(1);
    expect(await postJson(notJson.url, '{}', {}, opt)).toBe(null);
    expect(await postJson(huge.url, '{}', {}, { ...opt, maxBytes: 1024 })).toBe(null);
    const t0 = Date.now();
    expect(await postJson(slow.url, '{}', {}, { ...opt, timeoutMs: 200 })).toBe(null);
    expect(Date.now() - t0).toBeLessThan(2000);
  });
});
