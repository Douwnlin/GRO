// Real Gmail. Google's own sign-in page (no Google script runs inside GRO). The access key lasts about an hour and is kept only
// for this tab. With the client secret entered on this device, Google also gives a lasting key that fetches new access keys by itself;
// secret and lasting key are encrypted with the other data (S.gmailKeep), stay on this device, and are in no sync or backup. S.mail keeps sender, subject and a short preview; full texts stay in memory.
const Gmail = (function () {
  'use strict';
  const AUTH = 'https://accounts.google.com/o/oauth2/v2/auth', API = 'https://gmail.googleapis.com/gmail/v1/users/me/';
  const SCOPE = 'https://www.googleapis.com/auth/gmail.modify';
  const TK = 'gro-gmail-token', ST = 'gro-gmail-state', DRAFT = 'gro-gmail-draft';
  const bodies = {};
  const st = { busy: false, err: '', address: '', last: 0 };
  const ss = window.sessionStorage;
  // the Windows app signs in through the normal browser (from shell 1.5.3); the web app is sent to Google and back
  const desk = () => !!(window.groDesktop && window.groDesktop.google);
  const supported = () => desk() || (!window.groDesktop && (location.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(location.hostname)));
  const redirectUri = () => desk() ? 'http://localhost:42813/' : location.origin + location.pathname.replace(/index\.html$/, '');
  const who = () => (window.GROVault && GROVault.user ? GROVault.user() : '');
  const token = () => { try { const t = JSON.parse(ss.getItem(TK)); return t && t.u === who() && Date.now() < t.exp ? t.t : ''; } catch (e) { return ''; } };
  const linked = () => !!S.gmailOn;
  // ---- staying signed in ----
  const TOKENS = 'https://oauth2.googleapis.com/token', PK = 'gro-gmail-pk', QT = 'gro-gmail-quiet';
  const clientId = () => String(S.gmailClient || '').trim(), keeper = () => { const k = S.gmailKeep; return k && k.id === clientId() ? k : null; };
  const stays = () => { const k = keeper(); return !!(k && k.secret && k.refresh); };
  // the Windows app needs the shell that can hand over a code
  const canStay = () => { const k = keeper(); return !!(k && k.secret) && (!desk() || !!window.groDesktop.googleCode); };
  function setSecret(v) { S.gmailKeep = v ? { id: clientId(), secret: v } : null; save(); }
  const url64 = u8 => btoa(String.fromCharCode(...u8)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  async function proof() { const v = url64(crypto.getRandomValues(new Uint8Array(32))); return { v, c: url64(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(v)))) }; }
  async function ask(fields) {
    const k = keeper(), r = await fetch(TOKENS, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer', body: new URLSearchParams(Object.assign({ client_id: k.id, client_secret: k.secret }, fields)) });
    const j = await r.json().catch(() => ({})); return r.ok ? j : { error: String(j.error || r.status) };
  }
  async function trade(code, verifier) {
    const user = who(); let j; try { j = await ask({ grant_type: 'authorization_code', code, code_verifier: verifier, redirect_uri: redirectUri() }); } catch (e) { j = { error: 'offline' }; }
    if (user !== who()) return false;
    if (!j.access_token) { st.err = j.error === 'invalid_client' ? 'Google did not accept the client secret. Check it in Settings, Connectors.' : 'Google did not allow access.'; return false; }
    if (!String(j.scope || SCOPE).includes(SCOPE)) { st.err = 'Google did not allow access.'; return false; }
    if (j.refresh_token) S.gmailKeep = Object.assign({}, keeper(), { refresh: j.refresh_token });
    st.err = ''; keepToken(j.access_token, +j.expires_in); return true;
  }
  let renewing = null;
  // a new access key without asking anyone; resolves to the key, or to '' when a sign-in is needed
  function ready() {
    if (token()) return Promise.resolve(token());
    if (!linked() || !stays()) return Promise.resolve('');
    return renewing || (renewing = (async () => {
      const user = who(); try {
        const j = await ask({ grant_type: 'refresh_token', refresh_token: keeper().refresh }); if (user !== who()) return '';
        if (j.access_token) { st.err = ''; keepToken(j.access_token, +j.expires_in); return token(); }
        if (/invalid_grant|unauthorized_client|invalid_client/.test(j.error)) { const k = Object.assign({}, S.gmailKeep); delete k.refresh; S.gmailKeep = k; save(); st.err = j.error === 'invalid_client' ? 'Google did not accept the client secret. Check it in Settings, Connectors.' : 'Google ended the sign-in. Press Reconnect.'; redraw(); }
      } catch (e) {}   // offline: tried again next time
      return '';
    })().finally(() => { renewing = null; }));
  }
  const live = () => !!token() || (linked() && stays());
  const redraw = () => { if (typeof App === 'undefined') return; if (App.view === 'mail' && $('.mail')) drawMail(); else App.renderNav(); };

  function connect() {
    const id = String(S.gmailClient || '').trim();
    if (!/^[\w-]+\.apps\.googleusercontent\.com$/.test(id)) return toast('Add your Google client ID first.');
    if (canStay()) return void connectStay(id);
    if (desk()) return void connectDesktop(id);
    leave(id);
  }
  // the web app goes to Google and back; quietly: without any question, which works while the browser is still signed in to Google
  function leave(id, quiet) {
    const state = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
    ss.setItem(ST, state + '|' + who());
    save();
    const q = new URLSearchParams({ client_id: id, redirect_uri: redirectUri(), response_type: 'token', scope: SCOPE, state }); if (S.gmailAddress) q.set('login_hint', S.gmailAddress); if (quiet) q.set('prompt', 'none');
    setTimeout(() => location.assign(AUTH + '?' + q), 300);   // gives the saved data a moment to reach the disk
  }
  async function connectStay(id) {
    const user = who(), p = await proof(); save(); st.err = '';
    const q = { client_id: id, redirect_uri: redirectUri(), response_type: 'code', scope: SCOPE, access_type: 'offline', prompt: 'consent', code_challenge: p.c, code_challenge_method: 'S256' }; if (S.gmailAddress) q.login_hint = S.gmailAddress;
    if (!desk()) { const state = url64(crypto.getRandomValues(new Uint8Array(16))); ss.setItem(ST, state + '|' + user); ss.setItem(PK, p.v); setTimeout(() => location.assign(AUTH + '?' + new URLSearchParams(Object.assign(q, { state }))), 300); return; }
    toast('Sign in to Google in your browser, then come back to GRO.');
    const a = await window.groDesktop.googleCode(id, p.c, S.gmailAddress || ''); if (a.error === 'replaced' || user !== who()) return;
    const ok = a.code ? await trade(a.code, p.v) : false; if (!a.code) st.err = whyNot(a.error);
    if (!ok) toast(st.err); App.render(); if (ok) { await refresh(); const d = takeDraft(); if (d) composeMail(d); }
  }
  const whyNot = e => e === 'port busy' ? 'Sign-in could not start on this computer. Close other copies of GRO and try again.' : e === 'timeout' ? 'Sign-in took too long. Try again.' : 'Google did not allow access.';
  const keepToken = (token, seconds) => { ss.setItem(TK, JSON.stringify({ u: who(), t: token, exp: Date.now() + (Math.max(60, seconds || 3600) - 30) * 1000 })); S.gmailOn = true; save(); };
  async function connectDesktop(id) {
    const user = who(); save(); st.err = '';
    toast('Sign in to Google in your browser, then come back to GRO.');
    const a = await window.groDesktop.google(id);
    if (a.error === 'replaced' || user !== who()) return;
    if (a.token) keepToken(a.token, a.expiresIn);
    else st.err = whyNot(a.error);
    if (st.err) toast(st.err);
    App.render();
    if (a.token) { await refresh(); const d = takeDraft(); if (d) composeMail(d); }
  }
  // Which folder (or snooze) each message of an account is in. It outlasts a disconnect, travels with sync, and holds only Gmail's message numbers.
  function remember() {
    const current = st.address || S.gmailAddress || '';
    (S.mail || []).filter(m => m.gmail).forEach(m => {
      const who = (m.acct || current).toLowerCase(); if (!who) return;
      const all = (S.mailPlaces = S.mailPlaces || {}), map = (all[who] = all[who] || {});
      if (m.folder === 'filed') map[m.gid] = m.dir ? { folder: 'filed', dir: m.dir } : { folder: 'filed' };
      else if (m.folder === 'snoozed') map[m.gid] = { folder: 'snoozed', snoozeUntil: m.snoozeUntil };
      else delete map[m.gid];
    });
  }
  // The remembered place of a message, if it still makes sense: not trashed in Gmail, and the folder still exists.
  const recall = (p, place) => !p || place === 'trash' ? null : p.folder === 'filed' && p.dir && !(S.mailDirs || []).some(d => d.id === p.dir) ? null : p;
  function disconnect() {
    remember();
    ss.removeItem(TK); ss.removeItem(DRAFT);
    if (S.gmailKeep) { const k = Object.assign({}, S.gmailKeep); delete k.refresh; S.gmailKeep = k; }
    S.gmailOn = false; st.address = ''; st.err = ''; st.last = 0;
    S.mail = (S.mail || []).filter(m => !m.gmail || m.rec);   // messages with a private record stay
    Object.keys(bodies).forEach(k => delete bodies[k]);
    commit(); toast('Gmail disconnected.');
  }

  // Coming back from Google: the answer is in the address after "#". Take it and remove it at once.
  function takeAnswer() {
    const c = new URLSearchParams(location.search);
    if (c.get('state') && (c.get('code') || c.get('error'))) {
      const [want, user] = String(ss.getItem(ST) || '').split('|'), v = ss.getItem(PK); history.replaceState(null, '', location.pathname + '#mail'); ss.removeItem(ST); ss.removeItem(PK);
      if (!want || c.get('state') !== want || user !== who()) return;
      if (c.get('error')) { st.err = 'Google did not allow access.'; return; }
      return void trade(c.get('code'), v || '').then(ok => { const go = () => { if (typeof App === 'undefined' || !App.view) return setTimeout(go, 150); App.render(); if (ok) refresh(); }; go(); });   // the answer can be here before the pages are
    }
    const h = location.hash.slice(1);
    if (!/(^|&)(access_token|error)=/.test(h)) return;
    const p = new URLSearchParams(h), [expected, user] = String(ss.getItem(ST) || '').split('|');
    history.replaceState(null, '', location.pathname + location.search + '#mail');
    ss.removeItem(ST);
    if (!expected || p.get('state') !== expected || user !== who()) return;
    const quiet = ss.getItem(QT) === '1'; ss.removeItem(QT);
    if (p.get('error')) { if (!quiet) st.err = 'Google did not allow access.'; return; }   // a quiet try that failed just leaves the Reconnect button
    if (!String(p.get('scope') || SCOPE).includes(SCOPE)) { st.err = 'Google did not allow access.'; return; }
    keepToken(p.get('access_token'), +p.get('expires_in'));
  }

  async function api(path, opt = {}) {
    const t = await ready(); if (!t) throw new Error('expired');
    const r = await fetch(API + path, { method: opt.method || 'GET', headers: Object.assign({ authorization: 'Bearer ' + t }, opt.body ? { 'content-type': 'application/json' } : {}), body: opt.body ? JSON.stringify(opt.body) : undefined, cache: 'no-store', credentials: 'omit' });
    if (r.status === 401) { ss.removeItem(TK); if (!opt.again && await ready()) return api(path, Object.assign({}, opt, { again: true })); throw new Error('expired'); }
    if (!r.ok) { let m = ''; try { m = (await r.json()).error.message; } catch (e) {} throw Object.assign(new Error(m || 'Gmail answered ' + r.status + '.'), { status: r.status }); }
    return r.status === 204 ? {} : r.json();
  }

  const bytes = s => Uint8Array.from(atob(String(s).replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  const decode = (u8, charset) => { try { return new TextDecoder(charset || 'utf-8').decode(u8); } catch (e) { return new TextDecoder().decode(u8); } };
  const words = s => String(s || '').replace(/(=\?[^?]+\?[bq]\?[^?]*\?=)\s+(?==\?)/gi, '$1').replace(/=\?([^?]+)\?([bq])\?([^?]*)\?=/gi, (all, cs, kind, data) => {
    try { return decode(kind.toLowerCase() === 'b' ? bytes(data) : Uint8Array.from(data.replace(/_/g, ' ').replace(/=([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))), c => c.charCodeAt(0)), cs); } catch (e) { return all; }
  });
  const entity = s => new DOMParser().parseFromString(String(s || ''), 'text/html').documentElement.textContent;
  const header = (msg, name) => words((((msg.payload || {}).headers || []).find(h => h.name.toLowerCase() === name) || {}).value || '');
  const person = v => { const m = /^\s*"?([^"<]*?)"?\s*<([^>]+)>/.exec(v); return m ? { name: m[1].trim() || m[2], addr: m[2] } : { name: v.trim(), addr: v.trim() }; };
  // Plain text of a message: the text part if there is one, otherwise the web part with the markup removed.
  function textOf(payload) {
    const found = {};
    (function walk(p) {
      if (!p) return;
      const type = p.mimeType || '';
      if ((type === 'text/plain' || type === 'text/html') && !p.filename && p.body && p.body.data && !found[type]) {
        const ct = ((p.headers || []).find(h => h.name.toLowerCase() === 'content-type') || {}).value || '';
        found[type] = decode(bytes(p.body.data), (/charset="?([^";]+)/i.exec(ct) || [])[1]);
      }
      (p.parts || []).forEach(walk);
    })(payload);
    if (found['text/plain']) return found['text/plain'];
    if (!found['text/html']) return '';
    const doc = new DOMParser().parseFromString(found['text/html'], 'text/html');   // inert: nothing in it loads or runs
    doc.querySelectorAll('script,style,title').forEach(n => n.remove());
    doc.querySelectorAll('br').forEach(n => n.replaceWith('\n'));
    doc.querySelectorAll('p,div,tr,li,h1,h2,h3,h4,table').forEach(n => n.append('\n'));
    return doc.body.textContent.replace(/[ \t ]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  const placeOf = labels => labels.includes('TRASH') ? 'trash' : labels.includes('INBOX') ? 'inbox' : labels.includes('SENT') ? 'sent' : 'archive';
  const localPlace = m => m.folder === 'trash' ? 'trash' : m.folder === 'inbox' ? 'inbox' : m.folder === 'archive' ? 'archive' : m.folder === 'sent' ? 'sent' : m.srv.place;   // filed and snoozed stay as they are in Gmail

  // Send what was changed in GRO (read, star, archive, trash) to Gmail.
  let pushing = null;
  function push() {
    if (pushing || !live()) return pushing || Promise.resolve();
    pushing = (async () => {
      for (const m of (S.mail || []).filter(x => x.gmail && x.srv)) {
        const s = m.srv, want = { read: !!m.read, starred: !!m.starred, place: localPlace(m) };
        if (want.read === s.read && want.starred === s.starred && want.place === s.place) continue;
        const add = [], rem = [];
        if (want.read !== s.read) (want.read ? rem : add).push('UNREAD');
        if (want.starred !== s.starred) (want.starred ? add : rem).push('STARRED');
        if (want.place !== s.place) {
          if (s.place === 'trash') await api('messages/' + m.gid + '/untrash', { method: 'POST' });
          if (want.place === 'inbox') add.push('INBOX');
          if (want.place === 'archive') rem.push('INBOX');
        }
        if (add.length || rem.length) await api('messages/' + m.gid + '/modify', { method: 'POST', body: { addLabelIds: add, removeLabelIds: rem } });
        if (want.place === 'trash' && s.place !== 'trash') await api('messages/' + m.gid + '/trash', { method: 'POST' });
        m.srv = want; save();
      }
    })().catch(e => { if (e.message !== 'expired') st.err = e.message; }).finally(() => { pushing = null; });
    return pushing;
  }
  let pushT = 0;
  const changed = () => { remember(); if (!live()) return; clearTimeout(pushT); pushT = setTimeout(push, 500); };

  async function refresh() {
    if (st.busy || !live()) return;
    st.busy = true; st.err = ''; redraw();
    try {
      await push();
      st.address = (await api('profile')).emailAddress || '';
      const ids = new Map();
      for (const [q, n] of [['labelIds=INBOX', 40], ['labelIds=SENT', 15], ['labelIds=TRASH&includeSpamTrash=true', 10], ['labelIds=STARRED', 15]]) {
        ((await api('messages?maxResults=' + n + '&' + q)).messages || []).forEach(x => ids.set(x.id, true));
      }
      remember();
      const acct = st.address.toLowerCase(); S.gmailAddress = st.address;
      const places = ((S.mailPlaces = S.mailPlaces || {})[acct] = S.mailPlaces[acct] || {});
      const old = new Map((S.mail || []).filter(m => m.gmail && (!m.acct || m.acct === acct)).map(m => [m.gid, m]));
      // filed or snoozed mail that is too old to be in the lists above is fetched one by one, so it comes back too
      const lost = new Set(Object.keys(places).filter(id => !ids.has(id) && !old.has(id)).slice(0, 300));
      const got = [], list = [...ids.keys(), ...lost];
      const one = id => api('messages/' + id + '?format=metadata&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Subject&metadataHeaders=Message-ID')
        .catch(e => { if (e.status !== 404) throw e; delete places[id]; return null; });   // deleted for good in Gmail
      for (let i = 0; i < list.length; i += 8) got.push(...(await Promise.all(list.slice(i, i + 8).map(one))).filter(Boolean));
      const fresh = got.map(g => {
        const labels = g.labelIds || [], place = placeOf(labels), from = person(header(g, 'from'));
        const srv = { read: !labels.includes('UNREAD'), starred: labels.includes('STARRED'), place };
        const back = !old.has(g.id) && recall(places[g.id], place);
        const m = old.get(g.id) || Object.assign({ id: 'g-' + g.id, gid: g.id, gmail: true, folder: place }, back);
        m.acct = acct;
        const local = m.folder === 'filed' || m.folder === 'snoozed';
        // A change made here that has not reached Gmail yet (for example while this list was loading) wins.
        const dirty = !!m.srv && (!!m.read !== m.srv.read || !!m.starred !== m.srv.starred || localPlace(m) !== m.srv.place);
        const state = dirty ? { read: m.read, starred: m.starred, folder: m.folder } : { read: srv.read, starred: srv.starred, folder: local ? m.folder : place };
        return Object.assign(m, state, { tid: g.threadId, mid: header(g, 'message-id'), from: from.name, addr: from.addr, to: header(g, 'to'), subject: header(g, 'subject') || '(no subject)', body: entity(g.snippet), date: new Date(+g.internalDate).toISOString(), srv });
      });
      // Older ones that were not fetched: keep what you archived, filed, snoozed or gave a record.
      const rest = [...old.values()].filter(m => !ids.has(m.gid) && !lost.has(m.gid));
      const keep = [...rest.filter(m => m.rec || m.folder === 'filed' || m.folder === 'snoozed'), ...rest.filter(m => !m.rec && m.folder === 'archive').slice(0, 150)];
      // records of another account stay where they are
      const other = (S.mail || []).filter(m => m.gmail && m.acct && m.acct !== acct && m.rec);
      S.mail = [...(S.mail || []).filter(m => !m.gmail && !m.sample), ...other, ...fresh, ...keep];
      st.last = Date.now(); save();
    } catch (e) { if (e.message !== 'expired') st.err = e.message === 'Failed to fetch' ? 'Cannot reach Gmail. Are you online?' : e.message; }
    st.busy = false; redraw(); changed();
  }

  const fresh = () => !live() || Date.now() - st.last < 2 * 60000;
  // Searches all of Gmail (not trash or spam). What is found and not here yet is added; returns Gmail's message numbers.
  async function search(terms, rest) {
    if (!live() || !(terms.length || rest)) return [];
    const clean1 = w => String(w).replace(/[^\p{L}\p{N}@.-]/gu, ''), forms = w => { const x = clean1(w), base = x.replace(/(?:ing|ed|er|es|s)$/, ''); return x.length > 5 && base.length > 3 && base !== x ? [x, base, base + 'ing', base + 'ed'] : [x]; };
    const list = [...new Set(terms.flatMap(forms))].filter(Boolean).slice(0, 24), q = (list.length ? '{' + list.join(' ') + '} ' : '') + (rest || '');
    const ids = ((await api('messages?maxResults=' + (list.length ? 12 : 40) + '&q=' + encodeURIComponent(q.trim()))).messages || []).map(x => x.id), have = new Set((S.mail || []).map(m => m.gid));
    const acct = (st.address || S.gmailAddress || '').toLowerCase(), places = ((S.mailPlaces = S.mailPlaces || {})[acct] = S.mailPlaces[acct] || {});
    const got = (await Promise.all(ids.filter(id => !have.has(id)).map(id => api('messages/' + id + '?format=metadata&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Subject&metadataHeaders=Message-ID').catch(() => null)))).filter(Boolean);
    got.forEach(g => {
      if ((S.mail || []).some(m => m.gid === g.id)) return;
      const labels = g.labelIds || [], place = placeOf(labels), from = person(header(g, 'from')), srv = { read: !labels.includes('UNREAD'), starred: labels.includes('STARRED'), place };
      S.mail.push(Object.assign({ id: 'g-' + g.id, gid: g.id, gmail: true, folder: place, acct, read: srv.read, starred: srv.starred, tid: g.threadId, mid: header(g, 'message-id'), from: from.name, addr: from.addr, to: header(g, 'to'), subject: header(g, 'subject') || '(no subject)', body: entity(g.snippet), date: new Date(+g.internalDate).toISOString(), srv }, recall(places[g.id], place)));
    });
    if (got.length) { save(); redraw(); }
    return ids;
  }

  const loading = {};
  async function load(m) {
    if (!m || !m.gmail || bodies[m.id] !== undefined || loading[m.id] || !live()) return;
    loading[m.id] = true;
    try { const g = await api('messages/' + m.gid + '?format=full'); bodies[m.id] = textOf(g.payload) || m.body; redraw(); }
    catch (e) { if (e.message !== 'expired') st.err = e.message; }
    delete loading[m.id];
  }
  const bodyOf = m => bodies[m.id] !== undefined ? bodies[m.id] : m.body;
  // The whole text of one message, for Anna. The list itself only holds the preview line.
  async function fullText(m) {
    if (m && m.gmail && bodies[m.id] === undefined && live()) { try { const g = await api('messages/' + m.gid + '?format=full'); bodies[m.id] = textOf(g.payload) || m.body; } catch (e) {} }
    return m.gmail && bodies[m.id] === undefined ? { text: m.body, preview: true } : { text: bodyOf(m) };
  }

  const b64 = u8 => { let s = ''; u8.forEach(c => { s += String.fromCharCode(c); }); return btoa(s); };
  const clean = s => String(s || '').replace(/[\r\n]+/g, ' ').trim();
  const head = s => /^[\x20-\x7e]*$/.test(s) ? s : (s.match(/.{1,12}/gu) || []).map(p => '=?UTF-8?B?' + b64(new TextEncoder().encode(p)) + '?=').join('\r\n ');
  async function send({ to, subject, body, replyTo }) {
    const lines = ['To: ' + clean(to), 'Subject: ' + head(clean(subject)), 'MIME-Version: 1.0', 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64'];
    if (replyTo && replyTo.mid) lines.push('In-Reply-To: ' + clean(replyTo.mid), 'References: ' + clean(replyTo.mid));
    const raw = lines.join('\r\n') + '\r\n\r\n' + b64(new TextEncoder().encode(body)).replace(/.{76}/g, '$&\r\n');
    await api('messages/send', { method: 'POST', body: Object.assign({ raw: b64(new TextEncoder().encode(raw)).replace(/\+/g, '-').replace(/\//g, '_') }, replyTo && replyTo.tid ? { threadId: replyTo.tid } : {}) });
    setTimeout(refresh, 800);
  }
  // A message being written survives the trip to Google when the hour is up.
  const keepDraft = d => ss.setItem(DRAFT, JSON.stringify({ u: who(), d }));
  const takeDraft = () => { try { const x = JSON.parse(ss.getItem(DRAFT)); ss.removeItem(DRAFT); return x && x.u === who() ? x.d : null; } catch (e) { return null; } };

  // Called when the Mail page opens.
  function opened() {
    if (!supported() || !linked()) return;
    if (!live()) {
      // web without a client secret: one quiet trip to Google, not while something is being written, and not again for ten minutes
      const last = +ss.getItem('gro-gmail-tried') || 0; if (desk() || !clientId() || !navigator.onLine || Date.now() - last < 6e5 || document.querySelector('dialog[open]') || AnnaUI.listening || Brain.isBusy() || /^#win=/.test(location.hash)) return;
      ss.setItem('gro-gmail-tried', String(Date.now())); ss.setItem(QT, '1'); return leave(clientId(), true);
    }
    if (Date.now() - st.last > 60000) refresh();
    const d = takeDraft(); if (d) setTimeout(() => composeMail(d), 50);
  }

  if (supported() && !desk()) takeAnswer();
  return { live, ready, stays, canStay, setSecret, secret: () => (keeper() || {}).secret || '', supported, redirectUri, linked, token, connect, disconnect, refresh, fresh, search, changed, load, bodyOf, fullText, send, keepDraft, opened, status: () => st };
})();
