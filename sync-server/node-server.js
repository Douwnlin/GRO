// Self-hosted GRO sync server (Docker or plain Node 18+). Stores one encrypted file per sync id in DATA_DIR.
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { handle, gatekeeper, liveAuth, limiter, route, hello, notFound, cors, reply } from './core.js';

const PORT = +process.env.PORT || 8787, DIR = process.env.DATA_DIR || './data', LIMIT = 9 * 1024 * 1024;
await fs.mkdir(DIR, { recursive: true });
const locks = new Map();
const lock = (id, fn) => { const run = (locks.get(id) || Promise.resolve()).then(fn, fn); locks.set(id, run.catch(() => {})); return run; };
const storeFor = id => {
  const file = path.join(DIR, id + '.json');
  const side = path.join(DIR, id + '.meta.json');
  return {
    meta: { get: async () => { try { return JSON.parse(await fs.readFile(side, 'utf8')); } catch (e) { return null; } }, put: m => fs.writeFile(side, JSON.stringify(m)) },
    get: async () => { try { return JSON.parse(await fs.readFile(file, 'utf8')); } catch (e) { return null; } },
    put: async rec => { await fs.writeFile(file + '.tmp', JSON.stringify(rec)); await fs.rename(file + '.tmp', file); },
    del: async () => { await fs.rm(file, { force: true }); await fs.rm(side, { force: true }); }
  };
};
const ACCOUNTS = path.join(DIR, 'accounts.json');
const gate = gatekeeper({ get: async () => { try { return JSON.parse(await fs.readFile(ACCOUNTS, 'utf8')); } catch (e) { return []; } }, put: ids => fs.writeFile(ACCOUNTS, JSON.stringify(ids)) }, () => process.env.ALLOW_NEW === 'yes');
const body = req => new Promise((ok, no) => { const a = []; let n = 0; req.on('data', c => { n += c.length; if (n > LIMIT) { no(new Error('large')); req.destroy(); } else a.push(c); }); req.on('end', () => ok(Buffer.concat(a))); req.on('error', no); });
const brakes = new Map();
const allow = id => { if (!brakes.has(id)) { if (brakes.size > 1000) brakes.clear(); brakes.set(id, limiter()); } return brakes.get(id)(); };
const send = async (res, r) => { res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(Buffer.from(await r.arrayBuffer())); };

// Live channel: a very small WebSocket server. It only ever sends {"ver":n} and answers "ping".
const rooms = new Map();
const frame = (text, op = 1) => { const b = Buffer.from(text); return Buffer.concat([Buffer.from([0x80 | op, b.length]), b]); };   // short messages only
const announce = (id, ver) => (rooms.get(id) || []).forEach(s => s.write(frame(JSON.stringify({ ver }))));

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
    if (url.pathname === '/') return send(res, hello());
    const id = route(url.pathname);
    if (!id) return send(res, notFound());
    if (!allow(id)) return send(res, reply({ error: 'slow down' }, 429));
    if (url.pathname.endsWith('/vision')) return send(res, reply({ error: 'no ai' }, 501));
    const buf = ['GET', 'HEAD'].includes(req.method) ? null : await body(req);
    const r = new Request('http://x' + req.url, { method: req.method, headers: req.headers, body: buf && buf.length ? buf : undefined });
    const out = await lock(id, () => handle(r, storeFor(id), gate));
    if (out.ok && (req.method === 'PUT' || req.method === 'DELETE')) announce(id, (await out.clone().json()).ver || 0);
    await send(res, out);
  } catch (e) { res.writeHead(400, cors); res.end('{"error":"bad request"}'); }
});

server.on('upgrade', async (req, sock) => {
  sock.on('error', () => sock.destroy());
  try {
    const { pathname } = new URL(req.url, 'http://x'), id = route(pathname), key = req.headers['sec-websocket-key'];
    if (!id || !pathname.endsWith('/live') || !key || !(await lock(id, () => liveAuth(req.headers['sec-websocket-protocol'], storeFor(id))))) return sock.end('HTTP/1.1 401 Unauthorized\r\n\r\n');
    const accept = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
    sock.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + accept + '\r\nSec-WebSocket-Protocol: gro\r\n\r\n');
    if (!rooms.has(id)) rooms.set(id, new Set());
    rooms.get(id).add(sock);
    sock.on('close', () => { const set = rooms.get(id); if (set) { set.delete(sock); if (!set.size) rooms.delete(id); } });
    sock.on('end', () => sock.end());
    sock.on('data', d => {   // client frames are masked; only "ping" and close matter
      const op = d[0] & 15, len = d[1] & 127;
      if (op === 8) return sock.end(frame('', 8));
      if (op === 1 && len === 4 && d.length >= 10) { const t = Buffer.from(d.subarray(6, 10).map((c, i) => c ^ d[2 + i % 4])).toString(); if (t === 'ping') sock.write(frame('pong')); }
    });
  } catch (e) { sock.destroy(); }
});

server.listen(PORT, () => console.log('GRO sync server listening on port ' + PORT));
