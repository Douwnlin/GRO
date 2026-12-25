// GRO encrypted sync. The sync passphrase is turned into three things on this device: an id, a sign-in token and an
// encryption key. The server gets the id and the token (it stores only a hash of the token) and sees only ciphertext.
(function () {
  'use strict';
  const enc = new TextEncoder(), dec = new TextDecoder();
  const b64 = u8 => btoa(String.fromCharCode(...new Uint8Array(u8)));
  const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const b64u = u8 => b64(u8).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const hex = u8 => Array.from(new Uint8Array(u8)).map(b => b.toString(16).padStart(2, '0')).join('');
  const sha = async s => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
  const listeners = [];
  const st = { busy: false, err: '', conflict: null };
  let aesKey = null, pushT = null, applying = false, tick = null, inflight = Promise.resolve();
  const notify = () => listeners.forEach(f => { try { f(); } catch (e) {} });
  const cfg = () => S.sync && S.sync.on ? S.sync : null;

  const cleanUrl = u => { try { const x = new URL(String(u).trim()); const local = ['localhost', '127.0.0.1'].includes(x.hostname); if (x.protocol !== 'https:' && !(x.protocol === 'http:' && local)) return ''; return x.origin; } catch (e) { return ''; } };

  async function derive(pass) {
    const base = await crypto.subtle.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveBits']);
    const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: enc.encode('gro-sync-v1'), iterations: 600000, hash: 'SHA-256' }, base, 768));
    return { id: hex(bits.slice(0, 16)), tok: b64u(bits.slice(16, 48)), key: b64(bits.slice(48, 80)) };
  }
  const getKey = async () => aesKey || (aesKey = await crypto.subtle.importKey('raw', unb64(S.sync.key), 'AES-GCM', false, ['encrypt', 'decrypt']));
  async function seal(text) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode('gro-sync1') }, await getKey(), enc.encode(text));
    return JSON.stringify({ v: 1, iv: b64(iv), ct: b64(ct) });
  }
  async function open(blob) {
    const o = JSON.parse(blob);
    return dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(o.iv), additionalData: enc.encode('gro-sync1') }, await getKey(), unb64(o.ct)));
  }
  // What gets uploaded: everything except this sync setup, window layout and the connector API keys (those stay on each device).
  const payload = () => {
    const c = Object.assign({}, S); delete c.sync; delete c.wins;
    c.connectors = (S.connectors || []).map(x => Object.assign({}, x, { key: '' }));
    return JSON.stringify(c);
  };
  async function call(method, body) {
    const c = S.sync, ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 20000);
    try {
      const r = await fetch(c.url + '/v1/' + c.id, { method, headers: { authorization: 'Bearer ' + c.tok, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: ctl.signal, cache: 'no-store', credentials: 'omit' });
      let j = {}; try { j = await r.json(); } catch (e) {}
      return { status: r.status, j };
    } finally { clearTimeout(to); }
  }
  const fail = e => { st.err = e && e.name === 'AbortError' ? 'The server did not answer.' : (e && e.message === 'Failed to fetch' ? 'Cannot reach the server. Are you online?' : (e && e.message) || 'Sync failed.'); };
  const isEmpty = () => !['tasks', 'notes', 'projects', 'blocks', 'labels', 'connectors'].some(k => (S[k] || []).length) && !((S.money || {}).items || []).length && !['timers', 'routines', 'metrics'].some(k => ((S.track || {})[k] || []).length);
  const quiet = () => (dialogOpen() || (document.activeElement && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)));

  async function applyRemote(r) {
    const plain = await open(r.blob), n = JSON.parse(plain), keys = {};
    (S.connectors || []).forEach(x => { keys[x.id] = x.key || ''; });
    applying = true;
    try {
      const keep = { sync: S.sync, wins: S.wins };
      S = Object.assign(DEFAULTS(), n, keep);
      S.track = Object.assign({ timers: [], routines: [], metrics: [] }, S.track);
      S.look = Object.assign({ global: {}, pages: {}, extras: {} }, S.look);
      S.connectors = (S.connectors || []).map(x => Object.assign({}, x, { key: keys[x.id] || '' }));
      S.sync.ver = r.ver; S.sync.at = Date.now(); S.sync.h = await sha(payload());
      save(); App.render();
    } finally { applying = false; }
  }
  async function push(force) {
    const c = cfg(); if (!c) return;
    const text = payload(), h = await sha(text);
    if (!force && h === c.h) return;
    const r = await call('PUT', { ifVer: c.ver || 0, blob: await seal(text) });
    if (r.status === 200) { c.ver = r.j.ver; c.h = h; c.at = Date.now(); st.err = ''; save(); return; }
    if (r.status === 409) return pull(true);
    if (r.status === 401) throw new Error('The sync passphrase does not match this server account.');
    throw new Error('The server refused the upload (' + r.status + ').');
  }
  async function pull(afterConflict) {
    const c = cfg(); if (!c) return;
    const r = await call('GET');
    if (r.status === 401) throw new Error('The sync passphrase does not match this server account.');
    if (r.status === 404) { c.ver = 0; return push(true); }
    if (r.status !== 200) throw new Error('The server answered ' + r.status + '.');
    if (r.j.ver === c.ver) { c.at = Date.now(); if (!afterConflict) return push(); return; }
    const dirty = (await sha(payload())) !== c.h;
    if (r.j.ver < c.ver) { c.ver = r.j.ver; return push(true); }          // the server was restored from an older copy
    if (!dirty) { if (quiet()) return; return applyRemote(r.j); }
    st.conflict = r.j; notify(); showConflict();
  }
  function showConflict() {
    if (!st.conflict || dialogOpen()) return;
    modal(close => el('div', { class: 'dlg-body' }, el('h2', {}, 'Two versions of your data'),
      el('p', {}, 'This device and your sync server both have changes the other does not have. Choose which to keep. The other one is replaced.'),
      el('p', { class: 'hint' }, 'Tip: download an encrypted backup first (Settings > Security) if you are unsure.'),
      el('div', { class: 'dlg-actions' },
        el('button', { onclick: close }, 'Decide later'), el('span', { class: 'grow' }),
        el('button', { onclick: () => { st.conflict = null; close(); run(async () => { const f = await call('GET'); S.sync.ver = f.status === 200 ? f.j.ver : 0; await push(true); }); } }, 'Keep this device'),
        el('button', { class: 'primary', onclick: () => { st.conflict = null; close(); run(async () => { const f = await call('GET'); if (f.status !== 200) throw new Error('The server has no copy to use.'); await applyRemote(f.j); }); } }, 'Use the server version'))));
  }
  function run(fn) {
    inflight = inflight.then(async () => { st.busy = true; notify(); try { await fn(); if (!st.conflict) st.err = ''; } catch (e) { fail(e); } st.busy = false; notify(); });
    return inflight;
  }
  const schedule = () => { clearTimeout(pushT); pushT = setTimeout(() => run(push), 3000); };
  const syncNow = () => run(() => pull());

  // Every save of the app data goes through localStorage.setItem, which the vault already wraps. Wrap it once more.
  const prev = Storage.prototype.setItem;
  Storage.prototype.setItem = function (k, v) { const r = prev.apply(this, arguments); if (k === KEY && !applying && cfg()) schedule(); return r; };

  function start() {
    clearInterval(tick);
    if (!cfg()) return;
    tick = setInterval(() => { if (!document.hidden) syncNow(); }, 60000);
    syncNow();
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && cfg()) syncNow(); });
  addEventListener('online', () => { if (cfg()) syncNow(); });

  window.GROSync = {
    status: () => { const c = S.sync || {}; return { on: !!c.on, url: c.url || '', at: c.at || 0, ver: c.ver || 0, busy: st.busy, err: st.err, conflict: !!st.conflict }; },
    onChange: f => { listeners.push(f); },
    cleanUrl,
    async enable(url, pass) {
      const u = cleanUrl(url); if (!u) throw new Error('The address must start with https:// (or http://localhost).');
      if (String(pass).length < 12) throw new Error('Use at least 12 characters for the sync passphrase.');
      const d = await derive(pass); aesKey = null;
      S.sync = { on: true, url: u, id: d.id, tok: d.tok, key: d.key, ver: 0, h: '', at: 0 };
      save();
      const r = await call('GET');
      if (r.status === 401) { S.sync = null; save(); throw new Error('That passphrase does not match the account on this server.'); }
      let joined = false;
      if (r.status === 200) {   // this account exists: another device already uploaded
        const empty = isEmpty();
        joined = true;
        if (empty) await applyRemote(r.j); else { st.conflict = r.j; notify(); showConflict(); }
      } else if (r.status === 404) await run(() => push(true));
      else { S.sync = null; save(); throw new Error('The server answered ' + r.status + '. Is the address right?'); }
      start(); notify();
      return joined ? 'joined' : 'new';
    },
    async disable(wipe) {
      const c = S.sync; if (!c) return;
      if (wipe) { try { await call('DELETE'); } catch (e) {} }
      S.sync = null; aesKey = null; clearInterval(tick); clearTimeout(pushT); st.err = ''; st.conflict = null; save(); notify();
    },
    syncNow,
    resolve: showConflict
  };
  if (typeof SUBPAGES !== 'undefined' && !SUBPAGES.some(x => x[0] === 'sync')) { const i = SUBPAGES.findIndex(x => x[0] === 'security'); SUBPAGES.splice(i >= 0 ? i + 1 : SUBPAGES.length - 1, 0, ['sync', 'Sync']); }
  if (cfg()) start();
})();
