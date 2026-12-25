// Self-hosted GRO sync server (Docker or plain Node 18+). Stores one encrypted file per sync id in DATA_DIR.
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { handle, route, hello, notFound, cors } from './core.js';

const PORT = +process.env.PORT || 8787, DIR = process.env.DATA_DIR || './data', LIMIT = 9 * 1024 * 1024;
await fs.mkdir(DIR, { recursive: true });
const locks = new Map();
const lock = (id, fn) => { const run = (locks.get(id) || Promise.resolve()).then(fn, fn); locks.set(id, run.catch(() => {})); return run; };
const storeFor = id => {
  const file = path.join(DIR, id + '.json');
  return {
    get: async () => { try { return JSON.parse(await fs.readFile(file, 'utf8')); } catch (e) { return null; } },
    put: async rec => { await fs.writeFile(file + '.tmp', JSON.stringify(rec)); await fs.rename(file + '.tmp', file); },
    del: async () => { await fs.rm(file, { force: true }); }
  };
};
const body = req => new Promise((ok, no) => { const a = []; let n = 0; req.on('data', c => { n += c.length; if (n > LIMIT) { no(new Error('large')); req.destroy(); } else a.push(c); }); req.on('end', () => ok(Buffer.concat(a))); req.on('error', no); });
const send = async (res, r) => { res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(Buffer.from(await r.arrayBuffer())); };

http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
    if (url.pathname === '/') return send(res, hello());
    const id = route(url.pathname);
    if (!id) return send(res, notFound());
    const buf = ['GET', 'HEAD'].includes(req.method) ? null : await body(req);
    const r = new Request('http://x' + req.url, { method: req.method, headers: req.headers, body: buf && buf.length ? buf : undefined });
    await send(res, await lock(id, () => handle(r, storeFor(id))));
  } catch (e) { res.writeHead(400, cors); res.end('{"error":"bad request"}'); }
}).listen(PORT, () => console.log('GRO sync server listening on port ' + PORT));
