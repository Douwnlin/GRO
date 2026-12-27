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
  const st = { busy: false, err: '', conflict: null, live: false };
  let aesKey = null, pushT = null, firstPush = 0, applying = false, tick = null, inflight = Promise.resolve();
  let ws = null, wsT = null, pingT = null, wait = 1000, queued = false, retryT = null, pressed = false, lastRun = 0;
  const popup = /^#win=/.test(location.hash);   // pop-out windows leave syncing to the main window
  // ---- merging: keep what each side changed since they last agreed ("base") ----
  const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
  const stable = v => Array.isArray(v) ? '[' + v.map(x => x === undefined ? 'null' : stable(x)).join(',') + ']'
    : isObj(v) ? '{' + Object.keys(v).filter(k => v[k] !== undefined).sort().map(k => JSON.stringify(k) + ':' + stable(v[k])).join(',') + '}' : JSON.stringify(v);
  const same = (a, b) => a === b || (a !== undefined && b !== undefined && stable(a) === stable(b));
  function merge(base, mine, theirs) {
    if (same(mine, theirs)) return mine;
    if (base !== undefined && same(mine, base)) return theirs;
    if (base !== undefined && same(theirs, base)) return mine;
    if (Array.isArray(mine) && Array.isArray(theirs)) return mergeList(Array.isArray(base) ? base : [], mine, theirs);
    if (isObj(mine) && isObj(theirs)) {
      const b = isObj(base) ? base : {}, out = {};
      for (const k of new Set([...Object.keys(theirs), ...Object.keys(mine)])) {
        const m = mine[k], t = theirs[k];
        if (m !== undefined && t !== undefined) out[k] = merge(b[k], m, t);
        else { const v = m !== undefined ? m : t; if (!(k in b && same(v, b[k]))) out[k] = v; }   // missing on one side and untouched here: it was deleted
      }
      return out;
    }
    return mine;   // both changed the same value: the device that is saving last wins
  }
  // Lists: items are matched by id (or by their whole content), so additions and deletions from both sides are kept.
  function mergeList(base, mine, theirs) {
    const hasId = x => isObj(x) && x.id !== undefined;
    const keyOf = [...base, ...mine, ...theirs].every(hasId) ? x => 'i:' + x.id : x => 'v:' + stable(x);
    const map = a => new Map(a.map(x => [keyOf(x), x]));
    const B = map(base), M = map(mine), T = map(theirs);
    const keep = k => {
      const m = M.get(k), t = T.get(k), b = B.get(k);
      if (m !== undefined && t !== undefined) return merge(b, m, t);
      const v = m !== undefined ? m : t;
      return b !== undefined && same(v, b) ? undefined : v;
    };
    // Order: follow this device if it reordered, otherwise the server; slot the other side's new items where they were.
    const shared = (a, o) => [...a.keys()].filter(k => o.has(k)).join('\n');
    const mineMoved = shared(M, B) !== shared(B, M);
    const first = mineMoved ? M : T, second = mineMoved ? T : M;
    const order = [...first.keys()];
    let prev = null;
    for (const k of second.keys()) { if (!first.has(k)) order.splice(prev === null ? 0 : order.indexOf(prev) + 1, 0, k); prev = k; }
    return order.map(keep).filter(x => x !== undefined);
  }
  const notify = () => listeners.forEach(f => { try { f(); } catch (e) {} });
  const cfg = () => !popup && S.sync && S.sync.on ? S.sync : null;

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
  // What gets uploaded: everything except what belongs to one device (this sync setup, window layout, which calendar
  // view is open) and the connector API keys.
  const shared = () => {
    const c = Object.assign({}, S); delete c.sync; delete c.wins; delete c.calMode; delete c.gmailKeep;   // the Gmail secret and lasting key stay on this device
    c.connectors = (S.connectors || []).map(x => Object.assign({}, x, { key: '' }));
    if (c.anna && c.anna.llm) { const llm = Object.assign({}, c.anna.llm); delete llm.key; delete llm.saved; c.anna = Object.assign({}, c.anna, { llm }); }
    if (c.anna) { c.anna = Object.assign({}, c.anna); delete c.anna.memory; delete c.anna.chat; delete c.anna.actlog; delete c.anna.bob; }   // Anna's memory, chat, activity log and BOB key stay on this device
    if (c.photoAI) { c.photoAI = Object.assign({}, c.photoAI); delete c.photoAI.key; }
    if (c.money) { c.money = Object.assign({}, c.money); delete c.money.bank; }   // the bank connector password stays on this device
    return c;
  };
  const payload = () => stable(shared());
  const devId = () => { let v = localStorage.getItem('gro-device'); if (!v) { v = hex(crypto.getRandomValues(new Uint8Array(12))); localStorage.setItem('gro-device', v); } return v; };
  const devName = () => window.groDesktop ? 'Windows app' : /Android/.test(navigator.userAgent) ? 'Android phone' : /iPhone|iPad/.test(navigator.userAgent) ? 'iPhone or iPad' : 'Web browser';
  // The server's address is not secret: it is remembered on this device so it need not be typed again.
  const keepUrl = () => { try { if (S.sync && S.sync.url) localStorage.setItem('gro-sync-url', S.sync.url); } catch (e) {} };
  // Sync stops on this device when another one removed it or moved to a new passphrase.
  function cutOff(text) { keepUrl(); S.sync = null; aesKey = null; hangUp(); clearInterval(tick); clearTimeout(pushT); save(); notify(); toast(text); }
  async function call(method, body, query) {
    const c = S.sync, ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 20000);
    try {
      const r = await fetch(c.url + '/v1/' + c.id + (query || ''), { method, headers: { authorization: 'Bearer ' + c.tok, 'x-gro-device': devId(), 'x-gro-name': devName(), ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: ctl.signal, cache: 'no-store', credentials: 'omit' });
      let j = {}; try { j = await r.json(); } catch (e) {}
      if (r.status === 403 && j.error === 'removed') { cutOff('This device was removed from sync.'); throw new Error('This device was removed from sync.'); }
      if (r.status === 410) { cutOff('Sync moved to a new passphrase. Enter it under Settings, Sync.'); throw new Error('Sync moved to a new passphrase. Enter it under Settings, Sync.'); }
      return { status: r.status, j };
    } finally { clearTimeout(to); }
  }
  const fail = e => { st.err = e && e.name === 'AbortError' ? 'The server did not answer.' : (e && e.message === 'Failed to fetch' ? 'Cannot reach the server. Are you online?' : (e && e.message) || 'Sync failed.'); };
  const isEmpty = () => !['tasks', 'notes', 'projects', 'blocks', 'labels', 'connectors', 'mailDirs'].some(k => (S[k] || []).length) && !['items', 'accounts', 'assets', 'goals'].some(k => ((S.money || {})[k] || []).length) && !['timers', 'routines', 'metrics', 'dishes'].some(k => ((S.track || {})[k] || []).length) && !Object.keys((S.track || {}).diary || {}).length && !(S.track || {}).goals;
  // Do not redraw under the person's hands: wait while a dialog is open, a text is being typed or something is dragged.
  const busyHands = () => {
    const a = document.activeElement;
    if (pressed || dialogOpen() || document.body.classList.contains('dragging-page')) return true;
    if (!a) return false;
    if (a.isContentEditable) return true;
    if (a.tagName === 'TEXTAREA') return !!a.value;
    return a.tagName === 'INPUT' && !['checkbox', 'radio', 'button', 'submit', 'color', 'range'].includes(a.type) && !!a.value && a.value !== a.defaultValue;
  };
  addEventListener('pointerdown', () => { pressed = true; }, true);
  addEventListener('pointerup', () => { pressed = false; }, true);
  addEventListener('pointercancel', () => { pressed = false; }, true);
  const retry = () => { clearTimeout(retryT); retryT = setTimeout(syncNow, 700); };

  // Put a set of shared data on screen. Keys, window layout and calendar view stay as they are on this device.
  function put(n, before) {
    const keys = {}; (S.connectors || []).forEach(x => { keys[x.id] = x.key || ''; });
    const own = { memory: S.anna && S.anna.memory, chat: S.anna && S.anna.chat, actlog: S.anna && S.anna.actlog, bob: S.anna && S.anna.bob };
    const keptKeys = S.anna && S.anna.llm && S.anna.llm.saved;
    const annaKey = S.anna && S.anna.llm && S.anna.llm.key, photoKey = S.photoAI && S.photoAI.key, bank = S.money && S.money.bank;
    applying = true;
    try {
      S = Object.assign(DEFAULTS(), n, { sync: S.sync, wins: S.wins, calMode: S.calMode, gmailKeep: S.gmailKeep });
      S.track = Object.assign({ timers: [], routines: [], metrics: [] }, S.track);
      S.look = Object.assign({ global: {}, pages: {}, extras: {} }, S.look);
      S.money = Object.assign({ balance: 0, currency: 'EUR', items: [] }, S.money); if (bank) S.money.bank = bank;
      S.connectors = (S.connectors || []).map(x => Object.assign({}, x, { key: keys[x.id] || '' }));
      if (keptKeys) { S.anna = S.anna || {}; S.anna.llm = Object.assign({}, S.anna.llm, { saved: keptKeys }); }
      if (annaKey) { S.anna = S.anna || {}; S.anna.llm = Object.assign({}, S.anna.llm, { key: annaKey }); }
      for (const k in own) if (own[k]) { S.anna = S.anna || {}; S.anna[k] = own[k]; }
      if (photoKey) S.photoAI = Object.assign({}, S.photoAI, { key: photoKey });
      save();
      if (payload() !== before) { if (typeof applyLang === 'function' && S.lang !== JSON.parse(before).lang) setLanguage(S.lang); App.render(); }
    } finally { applying = false; }
  }
  const fetchRemote = async () => {
    const r = await call('GET', null, S.sync.ver ? '?since=' + S.sync.ver : '');
    if (r.status === 401) throw new Error('The sync passphrase does not match this server account.');
    if (r.status !== 200 && r.status !== 404) throw new Error('The server answered ' + r.status + '.');
    return r;
  };
  async function push() {
    const c = cfg(); if (!c) return true;
    const text = payload(); if (text === c.base) return true;
    const r = await call('PUT', { ifVer: c.ver || 0, blob: await seal(text) });
    if (r.status === 200) { c.ver = r.j.ver; c.base = text; c.at = Date.now(); save(); return true; }
    if (r.status === 409) return false;   // someone else saved first: read theirs, merge, try again
    if (r.status === 401) throw new Error('The sync passphrase does not match this server account.');
    throw new Error('The server refused the upload (' + r.status + ').');
  }
  // One full round: take in what is new on the server, merge it with what is new here, send the result.
  async function reconcile() {
    for (let round = 0; round < 4; round++) {
      const c = cfg(); if (!c || st.conflict) return;
      const r = await fetchRemote();
      // A copy this device had synced with is gone: another device deleted it on purpose, so it is not put back.
      if (r.status === 404 && c.ver && r.j.error === 'empty') { cutOff('The server copy was deleted. Sync is off on this device.'); return; }
      if (r.status === 404) { c.ver = 0; c.base = ''; }
      else if (r.j.ver < c.ver) { c.base = ''; c.ver = 0; continue; }   // the server holds an older copy: combine, delete nothing
      else if (r.j.ver !== c.ver && r.j.blob !== undefined) {
        const theirs = JSON.parse(await open(r.j.blob));
        if (busyHands()) return retry();
        // No await from here to put(): nothing typed in between can get lost.
        const mine = payload(), base = c.base ? JSON.parse(c.base) : undefined;
        const next = base !== undefined && mine === c.base ? theirs : merge(base, JSON.parse(mine), theirs);
        c.ver = r.j.ver;
        put(next, mine);
        const now = payload();
        // If nothing of ours is left to send, what is on screen is the agreed state.
        c.base = stable(next) === stable(theirs) ? now : stable(theirs);
        c.at = Date.now(); save();
      } else c.at = Date.now();
      if (await push()) return;
    }
  }
  function showConflict() {
    if (!st.conflict || dialogOpen()) return;
    modal(close => el('div', { class: 'dlg-body' }, el('h2', {}, 'Two versions of your data'),
      el('p', {}, 'This device already has data, and so does your sync account. What should happen?'),
      el('div', { class: 'dlg-actions' },
        el('button', { onclick: close }, 'Decide later'), el('span', { class: 'grow' }),
        el('button', { onclick: () => { close(); resolve('server'); } }, 'Use the server version'),
        el('button', { class: 'primary', onclick: () => { close(); resolve('both'); } }, 'Combine both'))));
  }
  function resolve(how) {
    st.conflict = null;
    run(async () => {
      const f = await call('GET'); if (f.status !== 200) throw new Error('The server has no copy to use.');
      const theirs = JSON.parse(await open(f.j.blob)), mine = payload();
      put(how === 'server' ? theirs : merge(undefined, theirs, JSON.parse(mine)), mine);
      S.sync.ver = f.j.ver; S.sync.base = how === 'server' ? payload() : stable(theirs); save();
      await push(); start();
    });
  }
  function run(fn) {
    inflight = inflight.then(async () => { st.busy = true; notify(); try { await fn(); st.err = ''; } catch (e) { fail(e); } st.busy = false; notify(); });
    return inflight;
  }
  // Calls that arrive while one is waiting are folded into it.
  function syncNow() {
    if (!cfg() || queued) return inflight;
    queued = true;
    return run(() => { queued = false; lastRun = Date.now(); return reconcile(); });
  }
  // Send a change a quarter of a second after it happens, and at least once a second while typing.
  const schedule = () => {
    const now = Date.now(); if (!firstPush) firstPush = now;
    clearTimeout(pushT); pushT = setTimeout(() => { firstPush = 0; syncNow(); }, Math.max(0, Math.min(250, firstPush + 1000 - now)));
  };

  // ---- live channel: the server says when another device saved ----
  function hangUp() {
    clearTimeout(wsT); clearInterval(pingT); st.live = false;
    if (ws) { const old = ws; ws = null; old.onclose = old.onmessage = old.onopen = null; try { old.close(); } catch (e) {} }
  }
  function connect() {
    const c = cfg(); if (!c || document.hidden || (ws && ws.readyState < 2)) return;
    hangUp();
    let sock; try { sock = new WebSocket(c.url.replace(/^http/, 'ws') + '/v1/' + c.id + '/live', ['gro', c.tok]); } catch (e) { return; }
    ws = sock;
    sock.onopen = () => { wait = 1000; st.live = true; notify(); clearInterval(pingT); pingT = setInterval(() => { if (sock.readyState === 1) sock.send('ping'); }, 25000); syncNow(); };
    sock.onmessage = e => { if (e.data === 'pong') return; let m; try { m = JSON.parse(e.data); } catch (x) { return; } if (cfg() && m.ver !== S.sync.ver) inflight.then(() => { if (cfg() && m.ver !== S.sync.ver) syncNow(); }); };
    sock.onclose = () => { st.live = false; clearInterval(pingT); ws = null; notify(); wsT = setTimeout(connect, wait); wait = Math.min(30000, wait * 2); };
  }
  const wake = () => { if (cfg() && !document.hidden) { wait = 1000; connect(); syncNow(); } };

  // Every save of the app data goes through localStorage.setItem, which the vault already wraps. Wrap it once more.
  const prev = Storage.prototype.setItem;
  Storage.prototype.setItem = function (k, v) { const r = prev.apply(this, arguments); if (k === KEY && !applying && cfg()) schedule(); return r; };

  function start() {
    clearInterval(tick); hangUp();
    if (!cfg()) return;
    // Without the live channel (an older server, or a blocked connection) look every 5 seconds.
    tick = setInterval(() => { if (!document.hidden && Date.now() - lastRun > (st.live ? 60000 : 4500)) syncNow(); }, 5000);
    connect(); syncNow();
  }
  document.addEventListener('visibilitychange', wake);
  addEventListener('focus', wake);
  addEventListener('online', wake);
  // Another window of this app (a popped-out page, a second tab) saved something.
  addEventListener('storage', e => { if (e.key === KEY && cfg()) schedule(); });
  // Set-ups made before live sync kept only a fingerprint of the last synced data.
  async function upgrade() {
    const c = cfg(); if (!c || c.base !== undefined) return;
    const old = Object.assign({}, S); delete old.sync; delete old.wins; old.connectors = (S.connectors || []).map(x => Object.assign({}, x, { key: '' }));
    c.base = (await sha(JSON.stringify(old))) === c.h ? payload() : ''; delete c.h; save();
  }

  window.GROSync = {
    lastUrl: () => (S.sync && S.sync.url) || localStorage.getItem('gro-sync-url') || '',
    status: () => { const c = S.sync || {}; return { on: !!c.on, url: c.url || '', at: c.at || 0, ver: c.ver || 0, busy: st.busy, err: st.err, conflict: !!st.conflict, live: st.live }; },
    onChange: f => { listeners.push(f); },
    cleanUrl,
    async enable(url, pass) {
      const u = cleanUrl(url); if (!u) throw new Error('The address must start with https:// (or http://localhost).');
      if (String(pass).length < 12) throw new Error('Use at least 12 characters for the sync passphrase.');
      const d = await derive(pass); aesKey = null; hangUp(); clearInterval(tick);
      S.sync = { on: false, url: u, id: d.id, tok: d.tok, key: d.key, ver: 0, base: '', at: 0 };
      const r = await call('GET');
      if (r.status === 401) { S.sync = null; save(); throw new Error('That passphrase does not match the account on this server.'); }
      if (r.status === 403 && r.j.error === 'closed') { S.sync = null; save(); throw new Error('This server takes no new accounts. Check the passphrase for a typo.'); }
      if (r.status !== 200 && r.status !== 404) { S.sync = null; save(); throw new Error('The server answered ' + r.status + '. Is the address right?'); }
      S.sync.on = true; save(); keepUrl();
      if (r.status === 404) { await run(push); start(); notify(); return 'new'; }
      if (isEmpty()) {   // this device has nothing yet: take what the account holds
        const theirs = JSON.parse(await open(r.j.blob)), mine = payload();
        put(theirs, mine); S.sync.ver = r.j.ver; S.sync.base = payload(); save(); start();
      } else { st.conflict = r.j; notify(); showConflict(); }
      notify(); return 'joined';
    },
    async disable(wipe) {
      const c = S.sync; if (!c) return;
      if (wipe) {
        let done = false; try { done = (await call('DELETE')).status === 200; } catch (e) {}
        if (!done) throw new Error('The server copy could not be deleted. Sync is still on.');
      }
      keepUrl(); S.sync = null; aesKey = null; hangUp(); clearInterval(tick); clearTimeout(pushT); st.err = ''; st.conflict = null; save(); notify();
    },
    async devices() {
      const r = await call('GET', null, '?devices=1'); if (r.status !== 200 || !Array.isArray(r.j.devices)) throw new Error('The server cannot list devices yet.');
      return r.j.devices.map(d => Object.assign(d, { me: d.id === devId() }));
    },
    async removeDevice(id) { const r = await call('DELETE', null, '?device=' + encodeURIComponent(id)); if (r.status !== 200) throw new Error('The server answered ' + r.status + '.'); },
    async lostDevice(pass) {
      if (String(pass).length < 12) throw new Error('Use at least 12 characters for the sync passphrase.');
      const url = S.sync.url, d = await derive(pass), old = S.sync;
      if (d.id === old.id) throw new Error('Choose a passphrase you have not used before.');
      await syncNow(); if (st.err) throw new Error(st.err);
      S.sync = Object.assign({}, old, { id: d.id, tok: d.tok }); let free; try { free = await call('GET'); } finally { S.sync = old; }
      if (free.status !== 404 && !(free.status === 403 && free.j.error === 'closed')) throw new Error('Choose a passphrase you have not used before.');
      const r = await call('DELETE', null, '?retire=1&next=' + d.id); if (r.status !== 200 || !r.j.retired) throw new Error('The server answered ' + r.status + '.');
      S.sync = null; aesKey = null; hangUp(); clearInterval(tick); clearTimeout(pushT); save();
      await this.enable(url, pass);
    },
    syncNow,
    resolve: showConflict
  };
  if (typeof SUBPAGES !== 'undefined' && !SUBPAGES.some(x => x[0] === 'sync')) { const i = SUBPAGES.findIndex(x => x[0] === 'updates'); SUBPAGES.splice(i + 1, 0, ['sync', 'Sync']); }
  if (cfg()) upgrade().then(start);
})();
