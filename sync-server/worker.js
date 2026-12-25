// Cloudflare Worker: one Durable Object (with its own small SQLite database) per sync id.
import { handle, route, hello, notFound, cors } from './core.js';

const CHUNK = 900000;   // a stored value may not be larger than 2 MB, so long blobs are split

export class SyncBox {
  constructor(ctx) { this.ctx = ctx; }
  store() {
    const st = this.ctx.storage;
    return {
      get: async () => {
        const head = await st.get('head'); if (!head) return null;
        const parts = []; for (let i = 0; i < head.n; i++) parts.push(await st.get('c' + i));
        return { tok: head.tok, ver: head.ver, at: head.at, blob: parts.join('') };
      },
      put: async rec => {
        const old = await st.get('head'), n = Math.max(1, Math.ceil(rec.blob.length / CHUNK)), w = {};
        for (let i = 0; i < n; i++) w['c' + i] = rec.blob.slice(i * CHUNK, (i + 1) * CHUNK);
        w.head = { tok: rec.tok, ver: rec.ver, at: rec.at, n };
        await st.put(w);
        if (old && old.n > n) await st.delete(Array.from({ length: old.n - n }, (_, i) => 'c' + (n + i)));
      },
      del: () => st.deleteAll()
    };
  }
  fetch(request) { return handle(request, this.store()); }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (url.pathname === '/') return hello();
    const id = route(url.pathname);
    if (!id) return notFound();
    return env.BOX.get(env.BOX.idFromName(id)).fetch(request);
  }
};
