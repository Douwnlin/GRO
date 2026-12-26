// GRO sync server core. It only ever sees ciphertext: the app encrypts everything with a key that is derived from
// the sync passphrase on your devices and never leaves them. Shared by the Cloudflare Worker and the Docker server.
const MAX = 8 * 1024 * 1024;   // largest stored blob, in characters
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type, x-gro-device, x-gro-name', 'access-control-allow-methods': 'GET, PUT, POST, DELETE, OPTIONS', 'access-control-max-age': '86400' };
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, 'content-type': 'application/json', 'cache-control': 'no-store' } });

async function sha256(s) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return Array.from(new Uint8Array(d)).map(b => b.toString(16).padStart(2, '0')).join('');
}
function same(a, b) {   // constant-time compare of two equal-length hex strings
  if (a.length !== b.length) return false;
  let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

// A simple brake against floods: at most `max` requests a minute for one sync id.
export function limiter(max = 600) { let n = 0, from = 0; return () => { const now = Date.now(); if (now - from > 60000) { from = now; n = 0; } return ++n <= max; }; }

const TOKEN = /^[A-Za-z0-9_-]{40,64}$/;
// For the live channel. Browsers cannot set headers on a WebSocket, so the app sends the token as a subprotocol: "gro, <token>".
export async function liveAuth(protocols, store) {
  const token = String(protocols || '').split(',').map(x => x.trim()).find(x => TOKEN.test(x));
  if (!token) return false;
  const rec = await store.get();
  return !!rec && same(await sha256(token), rec.tok);
}

// Who may open a new account. The first account claims the server; after that it takes no strangers. list: { get(), put(ids) }.
// open() is true while the owner has set ALLOW_NEW=yes, to add an account.
export function gatekeeper(list, open) {
  return {
    may: async id => open() || (await list.get()).length === 0 || (await list.get()).includes(id),
    keep: async id => { const ids = await list.get(); if (!ids.includes(id) && ids.length < 50) await list.put(ids.concat(id)); }
  };
}

// store: { get() -> {tok, ver, blob, at} | null, put(rec), del() }, one store per sync id.
// Callers run one request at a time per id (see worker.js / node-server.js), so a version check and its write stay together.
export async function handle(request, store, gate) {
  const url = new URL(request.url);
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  const auth = (request.headers.get('authorization') || '').replace(/^Bearer /, '');
  if (!TOKEN.test(auth)) return json({ error: 'unauthorized' }, 401);
  const text = request.method === 'PUT' ? await request.text() : '';
  const rec = await store.get();
  const tok = await sha256(auth);
  if (rec && !same(tok, rec.tok)) return json({ error: 'unauthorized' }, 401);
  const id = route(url.pathname);
  if (rec && gate) await gate.keep(id);   // accounts that exist are always let in
  // meta: the devices seen, and whether this account was closed because a device was lost.
  const meta = (await store.meta.get()) || { devices: {} };
  if (meta.retired) return same(tok, meta.tok) ? json({ error: 'retired' }, 410) : json({ error: 'unauthorized' }, 401);
  const dev = request.headers.get('x-gro-device') || '';
  if (/^[A-Za-z0-9_-]{8,40}$/.test(dev) && rec) {
    const d = meta.devices[dev], now = Date.now();
    if (d && d.removed) return json({ error: 'removed' }, 403);
    if ((!d || now - d.at > 60000) && Object.keys(meta.devices).length < 50) { meta.devices[dev] = { name: String(request.headers.get('x-gro-name') || 'Device').slice(0, 40), at: now }; await store.meta.put(meta); }
  }
  if (request.method === 'GET' && url.searchParams.has('devices')) return json({ devices: Object.entries(meta.devices).filter(([, d]) => !d.removed).map(([id, d]) => ({ id, name: d.name, at: d.at })) });
  if (request.method === 'DELETE' && url.searchParams.has('device')) {
    const d = meta.devices[url.searchParams.get('device')]; if (!rec || !d) return json({ error: 'unknown device' }, 404);
    d.removed = true; await store.meta.put(meta); return json({ ok: true, ver: rec.ver });
  }
  if (request.method === 'DELETE' && url.searchParams.has('retire')) {
    if (!rec) return json({ error: 'empty' }, 404);
    const next = url.searchParams.get('next') || '';   // the account that takes over after a lost device
    if (gate && /^[0-9a-f]{32}$/.test(next)) await gate.keep(next);
    await store.del(); await store.meta.put({ devices: {}, retired: true, tok }); return json({ ok: true, retired: true });
  }

  if (request.method === 'GET') {
    if (!rec) return gate && !(await gate.may(id)) ? json({ error: 'closed' }, 403) : json({ error: 'empty' }, 404);
    if (url.searchParams.get('since') === String(rec.ver)) return json({ ver: rec.ver, same: true });
    return json({ ver: rec.ver, blob: rec.blob, at: rec.at });
  }
  if (request.method === 'PUT') {
    if (text.length > MAX + 1024) return json({ error: 'too large' }, 413);
    let b; try { b = JSON.parse(text); } catch (e) { return json({ error: 'bad request' }, 400); }
    if (!b || typeof b.blob !== 'string' || !Number.isInteger(b.ifVer) || b.blob.length > MAX) return json({ error: 'bad request' }, 400);
    const cur = rec ? rec.ver : 0;
    if (b.ifVer !== cur) return json({ error: 'conflict', ver: cur }, 409);
    if (!rec && gate && !(await gate.may(id))) return json({ error: 'closed' }, 403);
    const next = { tok, ver: cur + 1, blob: b.blob, at: Date.now() };
    await store.put(next);
    if (!rec && gate) await gate.keep(id);
    return json({ ver: next.ver, at: next.at });
  }
  if (request.method === 'DELETE') {
    if (rec) await store.del();
    return json({ ok: true });
  }
  return json({ error: 'method' }, 405);
}

export const reply = json;
export const route = pathname => { const m = pathname.match(/^\/v1\/([0-9a-f]{32})(?:\/(?:live|vision))?$/); return m ? m[1] : null; };
export const hello = () => json({ gro: 'sync', ok: true });
export const notFound = () => json({ error: 'not found' }, 404);
export const cors = CORS;
