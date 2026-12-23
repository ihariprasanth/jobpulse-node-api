import http from 'node:http';
import { JobQueue } from './queue.js';

export function createServer(queue = new JobQueue()) {
  const send = (res, status, data) => {
    const body = JSON.stringify(data);
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(body);
  };

  const readJson = async (req) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    if (chunks.length === 0) return {};
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  };

  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      if (req.method === 'GET' && url.pathname === '/health') return send(res, 200, { status: 'ok', service: 'jobpulse-node-api' });
      if (req.method === 'GET' && url.pathname === '/stats') return send(res, 200, queue.stats());
      if (req.method === 'GET' && url.pathname === '/dlq') return send(res, 200, { items: queue.dlq });
      if (req.method === 'POST' && url.pathname === '/jobs') {
        const body = await readJson(req);
        return send(res, 201, queue.enqueue(body));
      }
      if (req.method === 'POST' && url.pathname === '/jobs/claim') {
        const job = queue.claim();
        return job ? send(res, 200, job) : send(res, 204, {});
      }
      const ackMatch = url.pathname.match(/^\/jobs\/([^/]+)\/ack$/);
      if (req.method === 'POST' && ackMatch) {
        return queue.ack(ackMatch[1]) ? send(res, 200, { ok: true }) : send(res, 404, { error: 'not_found_or_not_leased' });
      }
      const nackMatch = url.pathname.match(/^\/jobs\/([^/]+)\/nack$/);
      if (req.method === 'POST' && nackMatch) {
        const body = await readJson(req);
        const updated = queue.nack(nackMatch[1], body.error);
        return updated ? send(res, 200, updated) : send(res, 404, { error: 'not_found_or_not_leased' });
      }
      return send(res, 404, { error: 'route_not_found' });
    } catch (err) {
      return send(res, 400, { error: err.message });
    }
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const port = Number(process.env.PORT || 3001);
  createServer().listen(port, () => console.log(`jobpulse-node-api listening on :${port}`));
}
