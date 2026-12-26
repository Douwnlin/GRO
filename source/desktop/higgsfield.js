// Higgsfield for the Visualist: the sign-in happens in the normal browser, the access key stays in this file's hands, encrypted by
// Windows, and is never given to the page. Only the few operations listed in TOOLS can be used, and only the prompt is sent.
const crypto = require('crypto'), fs = require('fs'), path = require('path'), http = require('http');
const HOME = process.env.GRO_HF_TEST || 'https://mcp.higgsfield.ai/mcp', PORT = 42814, BACK = `http://localhost:${PORT}/`;
const TOOLS = ['balance', 'estimate_image_cost', 'estimate_video_cost', 'generate_image', 'generate_video', 'jobs_wait'];
const KINDS = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov' };
module.exports = ({ dir, fetch, open, seal, unseal, front }) => {
  const file = () => path.join(dir(), 'higgsfield.bin'), media = () => path.join(dir(), 'media');
  const secure = u => { const x = new URL(u); if (x.protocol !== 'https:' && !process.env.GRO_HF_TEST) throw new Error('unsafe address'); return x.href; };
  let keys = null, session = '', ids = 0, signing = null, renewing = null;
  const load = () => { if (keys) return keys; try { keys = JSON.parse(unseal(fs.readFileSync(file()))); } catch (e) { keys = null; } return keys; };
  const store = k => { keys = k; session = ''; try { const b = k && seal(JSON.stringify(k)); if (b) fs.writeFileSync(file(), b); else fs.rmSync(file(), { force: true }); } catch (e) { /* kept until GRO is closed */ } };
  const json = async (u, o) => { const r = await fetch(secure(u), o); if (!r.ok) throw new Error('Higgsfield answered ' + r.status); return r.json(); };
  const form = o => ({ method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' }, body: new URLSearchParams(o).toString() });

  // where to sign in is told by Higgsfield itself
  async function discover() {
    const u = new URL(HOME); let info = null;
    for (const p of ['/.well-known/oauth-protected-resource' + u.pathname, '/.well-known/oauth-protected-resource']) { try { info = await json(u.origin + p); break; } catch (e) { /* the next one */ } }
    const issuer = new URL((info && info.authorization_servers && info.authorization_servers[0]) || u.origin), tail = issuer.pathname.replace(/\/$/, '');
    for (const p of ['/.well-known/oauth-authorization-server' + tail, tail + '/.well-known/openid-configuration', '/.well-known/openid-configuration' + tail]) { try { const m = await json(issuer.origin + p); if (m.authorization_endpoint && m.token_endpoint) return { auth: secure(m.authorization_endpoint), token: secure(m.token_endpoint), register: m.registration_endpoint && secure(m.registration_endpoint), scopes: (info && info.scopes_supported) || m.scopes_supported || [], resource: (info && info.resource) || HOME }; } catch (e) { /* the next one */ } }
    throw new Error('Higgsfield did not say where to sign in');
  }
  async function connect() {
    if (signing) signing({ error: 'replaced' });
    const at = await discover(); if (!at.register) throw new Error('Higgsfield does not accept GRO as an app');
    const app = await json(at.register, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ client_name: 'GRO', redirect_uris: [BACK], grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none' }) });
    const state = crypto.randomBytes(24).toString('hex'), proof = crypto.randomBytes(48).toString('base64url'), servers = [];
    const answer = await new Promise(resolve => {
      const stop = v => { if (signing !== stop) return; signing = null; clearTimeout(timer); servers.forEach(s => s.close()); resolve(v); }; signing = stop;
      const timer = setTimeout(() => stop({ error: 'timeout' }), 5 * 60 * 1000);
      const serve = (req, res) => {
        const q = new URL(req.url, BACK), end = (code, t) => { res.writeHead(code, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', connection: 'close' }); res.end('<!doctype html><meta charset="utf-8"><title>GRO</title><body style="font:16px system-ui;padding:40px">' + t); };
        if (req.headers.host !== `localhost:${PORT}` || req.method !== 'GET' || q.pathname !== '/') return end(404, '');
        if (q.searchParams.get('state') !== state) return end(400, 'This is not the sign-in GRO started.');
        const code = q.searchParams.get('code'); end(200, code ? 'Done. You can close this tab and go back to GRO.' : 'That did not work. Try again from GRO.'); front(); stop(code ? { code } : { error: 'denied' });
      };
      let up = 0, failed = 0, opened = false;
      const go = () => { if (opened || signing !== stop) return; opened = true; open(at.auth + (at.auth.includes('?') ? '&' : '?') + new URLSearchParams({ response_type: 'code', client_id: app.client_id, redirect_uri: BACK, state, code_challenge: crypto.createHash('sha256').update(proof).digest('base64url'), code_challenge_method: 'S256', resource: at.resource, ...(at.scopes.length ? { scope: at.scopes.join(' ') } : {}) })); };
      ['127.0.0.1', '::1'].forEach(host => { const s = http.createServer(serve); s.on('error', () => { if (++failed === 2) stop({ error: 'port busy' }); else if (up) go(); }); s.listen(PORT, host, () => { up++; if (up + failed === 2) go(); }); servers.push(s); });
    });
    if (answer.error) return answer;
    const t = await json(at.token, form({ grant_type: 'authorization_code', code: answer.code, redirect_uri: BACK, client_id: app.client_id, code_verifier: proof, resource: at.resource }));
    store({ access: t.access_token, refresh: t.refresh_token || '', until: Date.now() + (t.expires_in || 3600) * 1000, client: app.client_id, token: at.token, resource: at.resource });
    return { ok: true };
  }
  async function access() {
    const k = load(); if (!k) throw new Error('not connected');
    if (Date.now() < k.until - 60000) return k.access;
    if (!k.refresh) { store(null); throw new Error('not connected'); }
    renewing = renewing || (async () => { try { const t = await json(k.token, form({ grant_type: 'refresh_token', refresh_token: k.refresh, client_id: k.client, resource: k.resource })); store(Object.assign({}, k, { access: t.access_token, refresh: t.refresh_token || k.refresh, until: Date.now() + (t.expires_in || 3600) * 1000 })); } catch (e) { if (/answered 4/.test(e.message)) { store(null); throw new Error('not connected'); } throw e; } finally { renewing = null; } })();
    await renewing; return keys.access;
  }
  async function rpc(method, params, note) {
    const id = ++ids, r = await fetch(HOME, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: 'Bearer ' + await access(), 'mcp-protocol-version': '2025-06-18', ...(session ? { 'mcp-session-id': session } : {}) }, body: JSON.stringify({ jsonrpc: '2.0', method, params, ...(note ? {} : { id }) }) });
    if (r.status === 401) { if (keys) keys.until = 0; const e = new Error('expired'); e.again = true; throw e; }
    if (r.status === 404 && session) { session = ''; const e = new Error('session'); e.again = true; throw e; }
    if (!r.ok) throw new Error('Higgsfield answered ' + r.status);
    session = r.headers.get('mcp-session-id') || session; if (note) return null;
    const text = await r.text(), all = /event-stream/.test(r.headers.get('content-type') || '') ? text.split(/\r?\n\r?\n/).map(b => b.split(/\r?\n/).filter(l => l.startsWith('data:')).map(l => l.slice(5)).join('\n')).filter(Boolean) : [text];
    const m = all.map(x => { try { return JSON.parse(x); } catch (e) { return {}; } }).find(x => x.id === id); if (!m) throw new Error('Higgsfield gave no answer'); if (m.error) throw new Error(String(m.error.message || 'error').slice(0, 300)); return m.result;
  }
  let ready = false;
  async function call(tool, args, tries = 0) {
    if (!TOOLS.includes(tool)) throw new Error('not allowed');
    try {
      if (!ready || !session) { await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'GRO', version: '1' } }); await rpc('notifications/initialized', {}, true); ready = true; }
      const r = await rpc('tools/call', { name: tool, arguments: args || {} }), text = ((r && r.content) || []).filter(c => c.type === 'text').map(c => c.text).join('\n');
      if (!r || r.isError) throw new Error(text.slice(0, 300) || 'Higgsfield refused'); return { text, data: r.structuredContent || null };
    } catch (e) { if (e.again && tries < 1) { ready = false; return call(tool, args, tries + 1); } throw e; }   // never repeated for any other reason: a generation costs credits
  }
  const safe = id => /^[0-9a-f-]{36}\.[a-z0-9]{3,4}$/.test(String(id)) && path.join(media(), id);
  async function keep(url) {
    const u = secure(url), r = await fetch(u); if (!r.ok) throw new Error('the file could not be loaded: ' + r.status);
    const type = (r.headers.get('content-type') || '').split(';')[0].trim(), ext = KINDS[type]; if (!ext) throw new Error('not a picture or video');
    const b = Buffer.from(await r.arrayBuffer()); if (b.length > 300e6) throw new Error('the file is too big');
    fs.mkdirSync(media(), { recursive: true }); const id = crypto.randomUUID() + '.' + ext; fs.writeFileSync(path.join(media(), id), b); return { id, type, size: b.length };
  }
  return { connect, call, keep, status: () => ({ connected: !!load() }), disconnect: () => { store(null); ready = false; return { ok: true }; }, path: safe,
    read: id => { const f = safe(id); return f && fs.existsSync(f) ? fs.readFileSync(f) : null; }, remove: id => { const f = safe(id); if (f) fs.rmSync(f, { force: true }); return true; } };
};
