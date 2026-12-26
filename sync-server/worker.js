// Cloudflare Worker: one Durable Object (with its own small SQLite database) per sync id.
import { handle, gatekeeper, liveAuth, limiter, route, hello, notFound, cors, reply } from './core.js';
import { vision, PER_DAY } from './vision.js';
import { bank } from './bank.js';

const CHUNK = 900000;   // a stored value may not be larger than 2 MB, so long blobs are split

export class SyncBox {
  constructor(ctx, env) {
    this.env = env; this.ctx = ctx; this.queue = Promise.resolve(); this.allow = limiter();
    // Keep-alive pings are answered without waking the object.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }
  store() {
    const st = this.ctx.storage;
    return {
      meta: { get: () => st.get('meta'), put: m => st.put('meta', m) },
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
  // One request at a time, so two devices cannot both pass the same version check.
  one(fn) { const run = this.queue.then(fn, fn); this.queue = run.catch(() => {}); return run; }
  // The list of accounts lives in one shared box; each account asks it, and remembers once it is on it.
  gate() {
    const box = this.env.BOX.get(this.env.BOX.idFromName('accounts'));
    const ask = async (what, id) => { const r = await box.fetch('https://box/gate?' + what + '=' + id); return r.status === 204; };
    return {
      may: id => ask('may', id),
      keep: async id => { const k = 'listed-' + id; if (!(await this.ctx.storage.get(k)) && await ask('keep', id)) await this.ctx.storage.put(k, true); }
    };
  }
  async answerGate(url) {
    const st = this.ctx.storage, g = gatekeeper({ get: async () => (await st.get('ids')) || [], put: ids => st.put('ids', ids) }, () => this.env.ALLOW_NEW === 'yes');
    if (url.searchParams.has('keep')) { await g.keep(url.searchParams.get('keep')); return new Response(null, { status: 204 }); }
    return new Response(null, { status: (await g.may(url.searchParams.get('may'))) ? 204 : 403 });
  }
  // Counts photos per day, in one shared box.
  async spend() {
    const day = new Date().toISOString().slice(0, 10), used = (await this.ctx.storage.get('ai')) || {};
    const n = used.day === day ? used.n : 0;
    if (n >= PER_DAY) return false;
    await this.ctx.storage.put('ai', { day, n: n + 1 });
    return true;
  }
  async fetch(request) {
    const path = new URL(request.url).pathname;
    if (path === '/spend') return new Response(null, { status: (await this.one(() => this.spend())) ? 204 : 429 });
    if (!this.allow()) return reply({ error: 'slow down' }, 429);
    if (path === '/gate') return this.one(() => this.answerGate(new URL(request.url)));
    if (path === '/bank' || path.startsWith('/bank/')) return this.one(() => bank(request, this.ctx.storage, this.env));
    if (path.endsWith('/vision')) {
      const budget = this.env.BOX.get(this.env.BOX.idFromName('ai-budget'));
      return vision(request, this.store(), this.env.AI, async () => (await budget.fetch('https://box/spend')).status === 204);
    }
    if (path.endsWith('/live')) {
      if (request.headers.get('upgrade') !== 'websocket') return new Response('expected websocket', { status: 426 });
      if (!(await this.one(() => liveAuth(request.headers.get('sec-websocket-protocol'), this.store())))) return new Response('unauthorized', { status: 401 });
      const pair = new WebSocketPair();
      this.ctx.acceptWebSocket(pair[1]);
      return new Response(null, { status: 101, webSocket: pair[0], headers: { 'sec-websocket-protocol': 'gro' } });
    }
    const res = await this.one(() => handle(request, this.store(), this.gate()));
    if (res.ok && (request.method === 'PUT' || request.method === 'DELETE')) {
      const { ver = 0 } = await res.clone().json();
      for (const ws of this.ctx.getWebSockets()) { try { ws.send(JSON.stringify({ ver })); } catch (e) {} }
    }
    return res;
  }
  webSocketMessage() {}
  webSocketClose(ws) { try { ws.close(); } catch (e) {} }
  webSocketError() {}
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (url.pathname === '/') return hello();
    if (url.pathname === '/bank' || url.pathname.startsWith('/bank/')) return env.BOX.get(env.BOX.idFromName('bank-connector')).fetch(request);
    const id = route(url.pathname);
    if (!id) return notFound();
    return env.BOX.get(env.BOX.idFromName(id)).fetch(request);
  }
};
