// GRO bank connector: read-only account access through Enable Banking, for your own accounts only.
// It needs three secrets on this Worker: EB_APP_ID, EB_KEY (the private key .pem) and BANK_TOKEN (your connector password).
// It stores which accounts you approved (name, currency, last 4 digits) and nothing else: no balances, no payments.
import { reply } from './core.js';

const API = 'https://api.enablebanking.com';
const enc = new TextEncoder();
const b64u = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const sha = async s => b64u(await crypto.subtle.digest('SHA-256', enc.encode(s)));
export const configured = env => !!(env.EB_APP_ID && env.EB_KEY && String(env.BANK_TOKEN || '').length >= 20);

async function jwt(env) {
  if (!/BEGIN PRIVATE KEY/.test(env.EB_KEY)) throw new Error('EB_KEY must be the whole .pem file, starting with BEGIN PRIVATE KEY.');
  const der = Uint8Array.from(atob(env.EB_KEY.replace(/-----[^-]+-----|\s+/g, '')), c => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const now = Math.floor(Date.now() / 1000), part = o => b64u(enc.encode(JSON.stringify(o)));
  const head = part({ typ: 'JWT', alg: 'RS256', kid: env.EB_APP_ID.trim() }) + '.' + part({ iss: 'enablebanking.com', aud: 'api.enablebanking.com', iat: now, exp: now + 600 });
  return head + '.' + b64u(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, enc.encode(head)));
}
async function eb(env, path, request, body, method) {
  // Telling the bank that the person is there themselves avoids its limit for unattended reads.
  const psu = {}; const ip = request.headers.get('cf-connecting-ip'), ua = request.headers.get('user-agent');
  if (ip && ua) { psu['psu-ip-address'] = ip; psu['psu-user-agent'] = ua; }
  const r = await fetch(API + path, { method: method || (body ? 'POST' : 'GET'), headers: { authorization: 'Bearer ' + await jwt(env), ...psu, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  let j = {}; try { j = await r.json(); } catch (e) {}
  if (!r.ok) { const err = new Error(j.error === 'EXPIRED_SESSION' || j.error === 'CLOSED_SESSION' ? 'Access has ended. Connect the bank again.' : 'Bank service: ' + String(j.message || j.error || r.status).slice(0, 200)); err.status = 502; throw err; }
  return j;
}
const page = text => new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>GRO</title><body style="font:18px system-ui;text-align:center;padding:60px 20px">${text}`, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'" } });

const isDay = d => /^\d{4}-\d\d-\d\d$/.test(d);
function payment(t) {
  const out = t.credit_debit_indicator === 'DBIT', who = out ? t.creditor : t.debtor;
  const note = (t.remittance_information || []).join(' ').replace(/\s+/g, ' ').trim();
  const amount = Math.abs(parseFloat((t.transaction_amount || {}).amount));
  return { ref: t.entry_reference || t.transaction_id || '', date: t.booking_date || t.value_date || t.transaction_date || '', amount: out ? -amount : amount, currency: (t.transaction_amount || {}).currency || '', name: ((who && who.name) || note || 'Payment').slice(0, 80), note: note.slice(0, 140) };
}
// Banks report several kinds of balance: take the most current booked or available one.
const BAL_ORDER = ['ITAV', 'CLAV', 'ITBD', 'CLBD', 'XPCD', 'OPBD', 'PRCD'];
const pickBalance = list => [...(list || [])].sort((a, b) => ((BAL_ORDER.indexOf(a.balance_type) + 1) || 99) - ((BAL_ORDER.indexOf(b.balance_type) + 1) || 99))[0];

// storage: the Durable Object's get/put/delete.
export async function bank(request, storage, env) {
  const url = new URL(request.url), path = url.pathname.replace(/^\/bank/, '');
  if (!configured(env)) return path === '/callback' ? page('The connector is not set up yet.') : reply({ error: 'The connector is not set up yet.' }, 503);
  const data = (await storage.get('bank')) || { pending: {}, sessions: [] };
  const save = () => storage.put('bank', data);

  // The bank sends the person back here. Only a sign-in that this connector started, in the last 15 minutes, is accepted.
  if (path === '/callback' && request.method === 'GET') {
    const state = url.searchParams.get('state') || '', code = url.searchParams.get('code') || '', wait = data.pending[state];
    if (!wait || Date.now() - wait.at > 15 * 60000) return page('This link has expired. Start again in GRO.');
    delete data.pending[state]; await save();
    if (!code) return page('The bank did not give access. You can close this page.');
    try {
      const s = await eb(env, '/sessions', request, { code });
      const accounts = (s.accounts || []).filter(a => a.uid).map(a => ({ uid: a.uid, name: String(a.name || a.product || '').slice(0, 40), currency: a.currency || '', tail: String((a.account_id || {}).iban || '').slice(-4) }));
      data.sessions = data.sessions.filter(x => x.bank !== wait.bank).concat({ id: s.session_id, bank: wait.bank, until: (s.access || {}).valid_until || '', accounts });
      await save();
      return page('Done. Go back to GRO and press <b>Show accounts</b>.');
    } catch (e) { return page('That did not work. Start again in GRO.'); }
  }

  const given = (request.headers.get('authorization') || '').replace(/^Bearer /, '');
  if (await sha(given) !== await sha(env.BANK_TOKEN)) return reply({ error: 'unauthorized' }, 401);
  try {
    if (path === '/accounts') return reply({ accounts: data.sessions.flatMap(s => s.accounts.map(a => ({ ...a, bank: s.bank, until: s.until }))) });
    if (path === '/banks') {
      const country = /^[A-Z]{2}$/.test(url.searchParams.get('country')) ? url.searchParams.get('country') : 'DE', q = String(url.searchParams.get('q') || '').toLowerCase();
      const found = ((await eb(env, '/aspsps?country=' + country + '&psu_type=personal', request)).aspsps || []).filter(a => a.name.toLowerCase().includes(q));
      return reply({ banks: found.slice(0, 500).map(a => ({ name: a.name })) });
    }
    if (path === '/auth' && request.method === 'POST') {
      let b = {}; try { b = await request.json(); } catch (e) {}
      const name = String(b.name || ''), country = /^[A-Z]{2}$/.test(b.country) ? b.country : 'DE';
      const aspsp = ((await eb(env, '/aspsps?country=' + country + '&psu_type=personal', request)).aspsps || []).find(a => a.name === name);
      if (!aspsp) return reply({ error: 'Unknown bank.' }, 400);
      const state = crypto.randomUUID(), now = Date.now();
      for (const k in data.pending) if (now - data.pending[k].at > 15 * 60000) delete data.pending[k];
      data.pending[state] = { at: now, bank: name }; await save();
      const seconds = Math.min(aspsp.maximum_consent_validity || 90 * 86400, 180 * 86400) - 3600;
      const got = await eb(env, '/auth', request, { access: { valid_until: new Date(now + seconds * 1000).toISOString() }, aspsp: { name, country }, state, redirect_url: url.origin + '/bank/callback', psu_type: 'personal' });
      return reply({ url: got.url });
    }
    if (path === '/data') {
      const uid = url.searchParams.get('uid'), from = url.searchParams.get('from') || '';
      if (!data.sessions.some(s => s.accounts.some(a => a.uid === uid))) return reply({ error: 'Access has ended. Connect the bank again.' }, 404);
      const acc = '/accounts/' + encodeURIComponent(uid);
      const bal = pickBalance((await eb(env, acc + '/balances', request)).balances);
      const list = []; let next = '';
      for (let i = 0; i < 20; i++) {
        const q = new URLSearchParams(); if (isDay(from)) q.set('date_from', from); if (next) q.set('continuation_key', next);
        const got = await eb(env, acc + '/transactions?' + q, request);
        for (const t of got.transactions || []) { if (t.status && t.status !== 'BOOK') continue; const p = payment(t); if (p.amount && isDay(p.date)) list.push(p); }
        next = got.continuation_key; if (!next) break;
      }
      return reply({ balance: bal ? parseFloat((bal.balance_amount || {}).amount) : null, transactions: list });
    }
    // Forget every bank: end the access at the bank service too.
    if (path === '' && request.method === 'DELETE') {
      for (const s of data.sessions) { try { await eb(env, '/sessions/' + encodeURIComponent(s.id), request, null, 'DELETE'); } catch (e) {} }
      await storage.delete('bank'); return reply({ ok: true });
    }
    return reply({ error: 'not found' }, 404);
  } catch (e) { return reply({ error: e.message || 'failed' }, e.status || 500); }
}
