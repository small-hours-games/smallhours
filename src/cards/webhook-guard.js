// Small Hours - outbound webhook guard for card-remote games.
// A developer chooses the webhook URL, and the server calls it. Without a guard that would let
// any API-key holder make the server reach its own network (10.x, the Docker host, cloud
// metadata at 169.254.169.254). The address is checked when the connection is made (DNS
// rebinding can't slip past a check done earlier), and redirects are never followed.
// CARD_WEBHOOK_ALLOW_PRIVATE=1 turns the guard off for local development only.
import http from 'node:http';
import https from 'node:https';
import dns from 'node:dns';
import net from 'node:net';

const blocked = new net.BlockList();
for (const [addr, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
  ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15],
  ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
]) blocked.addSubnet(addr, prefix, 'ipv4');
for (const [addr, prefix] of [
  ['::', 128], ['::1', 128], ['64:ff9b::', 96], ['100::', 64], ['2001:db8::', 32],
  ['fc00::', 7], ['fe80::', 10], ['ff00::', 8],
]) blocked.addSubnet(addr, prefix, 'ipv6');

export function allowPrivateWebhooks(env = process.env) {
  return env.CARD_WEBHOOK_ALLOW_PRIVATE === '1';
}

/** True for loopback, private, link-local, CGNAT, documentation, multicast and reserved addresses. */
export function isPrivateAddress(ip) {
  const family = net.isIP(ip);
  if (!family) return true; // not an IP at all: refuse rather than guess
  if (family === 6) {
    const mapped = ip.toLowerCase().match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return blocked.check(mapped[1], 'ipv4');
    return blocked.check(ip, 'ipv6');
  }
  return blocked.check(ip, 'ipv4');
}

/** Checks a webhook URL when a game is saved. Hostnames are checked again at connect time. */
export function checkWebhookUrl(raw, { allowPrivate = allowPrivateWebhooks() } = {}) {
  let u;
  try {
    u = new URL(String(raw));
  } catch {
    return { ok: false, error: 'webhookUrl must be a valid http(s) URL' };
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') {
    return { ok: false, error: 'webhookUrl must be a valid http(s) URL' };
  }
  if (u.username || u.password) return { ok: false, error: 'webhookUrl must not contain credentials' };
  if (!allowPrivate) {
    const host = u.hostname.replace(/^\[|\]$/g, '').toLowerCase();
    if (host === 'localhost' || host.endsWith('.localhost') || (net.isIP(host) && isPrivateAddress(host))) {
      return { ok: false, error: 'webhookUrl must point to a public address' };
    }
  }
  return { ok: true, url: u.toString() };
}

/** dns.lookup replacement that refuses private addresses. */
export function guardedLookup(hostname, options, callback) {
  if (typeof options === 'function') { callback = options; options = {}; }
  dns.lookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return callback(err);
    const bad = addresses.find(a => isPrivateAddress(a.address));
    if (bad || !addresses.length) {
      const e = new Error(`webhook host ${hostname} resolves to a non-public address`);
      e.code = 'EWEBHOOKPRIVATE';
      return callback(e);
    }
    if (options.all) return callback(null, addresses);
    return callback(null, addresses[0].address, addresses[0].family);
  });
}

/**
 * POST a JSON body and parse a JSON reply. Resolves null on any failure: a refused address,
 * a non-2xx status (redirects included), a timeout, an oversized or non-JSON reply.
 */
export function postJson(url, body, headers = {}, { timeoutMs = 4000, maxBytes = 1024 * 1024, allowPrivate = allowPrivateWebhooks() } = {}) {
  const checked = checkWebhookUrl(url, { allowPrivate });
  if (!checked.ok) return Promise.resolve(null);
  const u = new URL(checked.url);
  const lib = u.protocol === 'https:' ? https : http;
  const data = Buffer.from(body);
  return new Promise(resolve => {
    let done = false;
    const finish = v => { if (!done) { done = true; resolve(v); } };
    const req = lib.request(u, {
      method: 'POST',
      headers: { ...headers, 'Content-Length': data.length },
      ...(allowPrivate ? {} : { lookup: guardedLookup }),
      timeout: timeoutMs,
    }, res => {
      if (res.statusCode < 200 || res.statusCode >= 300) { res.resume(); return finish(null); }
      const chunks = [];
      let size = 0;
      res.on('data', c => {
        size += c.length;
        if (size > maxBytes) { req.destroy(); return finish(null); }
        chunks.push(c);
      });
      res.on('end', () => {
        try { finish(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch { finish(null); }
      });
      res.on('error', () => finish(null));
    });
    const timer = setTimeout(() => { req.destroy(); finish(null); }, timeoutMs);
    req.on('close', () => clearTimeout(timer));
    req.on('timeout', () => { req.destroy(); finish(null); });
    req.on('error', () => finish(null));
    req.end(data);
  });
}
