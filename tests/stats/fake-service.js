// A small stats service for tests: real HTTP, keeps what it gets in memory.
import http from 'node:http';
import { once } from 'node:events';
import { checkRecord } from '../../src/stats/record.js';

export async function fakeService({ port = 0, token = 'secret-token' } = {}) {
  const service = { records: new Map(), posts: [], catalogs: [], asked: [], delay: 0, answer: null };
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = Buffer.concat(chunks).toString();
    service.asked.push({ method: req.method, url: req.url, auth: req.headers.authorization });
    if (service.delay) await new Promise(resolve => setTimeout(resolve, service.delay));
    const reply = (status, data, headers = {}) => { res.writeHead(status, { 'content-type': 'application/json', ...headers }); res.end(typeof data === 'string' ? data : JSON.stringify(data)); };
    const special = service.answer?.(req, body, reply, res);
    if (special) return;
    if (!req.url.startsWith('/ui/') && req.headers.authorization !== `Bearer ${token}`) return reply(401, { error: 'no' });
    if (req.method === 'PUT' && req.url === '/v1/catalog') { service.catalogs.push(JSON.parse(body).games); return reply(200, {}); }
    if (req.method === 'POST' && req.url === '/v1/records') {
      const { records } = JSON.parse(body);
      service.posts.push(records.length);
      const refused = records.filter(r => checkRecord(r)).map(r => ({ id: r.id, why: checkRecord(r) }));
      const good = records.filter(r => !checkRecord(r));
      const known = good.filter(r => service.records.has(r.id)).length;
      for (const r of good) service.records.set(r.id, r);
      return reply(200, { saved: good.length - known, known, refused });
    }
    reply(200, { url: req.url });
  });
  server.listen(port, '127.0.0.1');
  await once(server, 'listening');
  service.port = server.address().port;
  service.url = `http://127.0.0.1:${service.port}`;
  service.stop = async () => { server.closeAllConnections(); if (server.listening) await new Promise(resolve => server.close(resolve)); };
  return service;
}
