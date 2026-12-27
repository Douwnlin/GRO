// Settings page: Appearance (the old Style panel), Language, Connectors.
const SetUI = { sub: 'appearance', lookPage: 'all', editId: null, showKey: {}, folds: {}, upd: { info: null, msg: '', busy: false, ready: false } };
const SUBPAGES = [['appearance', 'Appearance'], ['notifications', 'Notifications'], ['connectors', 'Connectors'], ['language', 'Language'], ['updates', 'Updates'], ['anna', 'Anna']];

// A card, and a fold-away section (stays open across redraws).
const card = (title, ...kids) => el('section', { class: 'scard' }, title ? el('h3', {}, title) : null, ...kids.flat(Infinity).filter(Boolean));
const fold = (id, title, ...kids) => el('details', { class: 'scard fold', open: !!SetUI.folds[id], ontoggle: e => { SetUI.folds[id] = e.target.open; } }, el('summary', {}, title), ...kids.flat(Infinity).filter(Boolean));

// ---- Appearance ----
function lookPanel() {
  const page = SetUI.lookPage, all = page === 'all';
  const own = () => S.look.pages[page] || {};
  const redraw = () => { save(); applyLook(App.view); App.render(); };
  const setLook = (key, value) => {
    if (all) S.look.global[key] = value; else S.look.pages[page] = { ...own(), [key]: value };
    redraw();
  };
  const setExtra = (key, value) => { S.look.extras[page] = { ...(S.look.extras[page] || {}), [key]: value }; redraw(); };
  const seg = (options, current, onPick) => el('div', { class: 'seg' }, options.map(([v, label]) => el('button', { class: current === v ? 'on' : '', onclick: () => onPick(v) }, label)));
  const shown = all ? { ...LOOK_DEFAULTS, ...S.look.global } : lookFor(page);
  const hasOwn = !all && Object.keys(own()).length > 0;
  return el('div', { class: 'look sblock' },
    el('div', { class: 'chips' }, [['all', 'All pages'], ...Object.entries(PAGE_NAMES).filter(([id]) => id !== 'settings')].map(([id, name]) =>
      el('button', { class: 'chipb' + (page === id ? ' on' : ''), onclick: () => { SetUI.lookPage = id; App.render(); } }, name))),
    card('', Object.entries(LOOK_OPTIONS).map(([key, [label, options]]) => el('div', { class: 'lrow' }, el('span', {}, label), seg(options, shown[key], v => setLook(key, v)))),
      el('div', { class: 'lrow' }, el('span', {}, 'Accent colour'), el('div', { class: 'swatches' },
        ACCENTS.map(([c, name]) => el('button', { class: 'sw' + (shown.accent === c ? ' on' : ''), title: name, style: `background:${c || 'var(--accent-default, #4a5bd8)'}`, onclick: () => setLook('accent', c) })),
        el('input', { type: 'color', title: 'Custom colour', value: shown.accent || '#4a5bd8', onchange: e => setLook('accent', e.target.value) })))),
    !all && PAGE_EXTRAS[page] ? card('Page options', PAGE_EXTRAS[page].map(([key, label, type, a, b]) => {
      if (type === 'bool') return el('label', { class: 'lrow check' }, el('span', {}, label), el('input', { type: 'checkbox', checked: X(page, key, a), onchange: e => setExtra(key, e.target.checked) }));
      return el('div', { class: 'lrow' }, el('span', {}, label), seg(a, X(page, key, b), v => setExtra(key, v)));
    })) : null,
    el('div', { class: 'srow' },
      hasOwn ? el('button', { onclick: () => { delete S.look.pages[page]; redraw(); } }, 'Match all pages') : null,
      el('button', { class: 'ghost', onclick: () => { S.look = { global: {}, pages: {}, extras: S.look.extras }; redraw(); } }, 'Reset all looks')));
}

// ---- Language ----
function languagePanel() {
  const cur = curLang().code;
  return el('div', { class: 'sblock' },
    el('div', { class: 'langs' }, LANGS.map(l => {
      const on = l.code === cur;
      const row = el(l.pack ? 'button' : 'div', { class: 'lang' + (on ? ' on' : '') + (l.pack ? '' : ' off'), lang: l.code,
        ...(l.pack ? { onclick: () => setLanguage(l.code) } : { 'aria-disabled': 'true', title: l.native + ': not downloaded' }) },
        el('span', { class: 'ln', 'data-user': '1' }, l.native), el('small', { 'data-user': '1' }, l.name),
        el('em', { class: 'lb' }, on ? '✓' : ''));
      return row;
    })));
}

// ---- Connectors ----
const CONN_TYPES = [['agent', 'Agent'], ['mcp', 'MCP server']];
const connList = () => (S.connectors = Array.isArray(S.connectors) ? S.connectors : []);
function cleanUrl(u) {
  let x; try { x = new URL(String(u).trim()); } catch (e) { return ''; }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(x.hostname);
  if (x.protocol !== 'https:' && !(x.protocol === 'http:' && local)) return '';
  return x.href;
}
const maskKey = k => k ? '••••' + k.slice(-4) : '—';
function connectorForm(c) {
  const name = el('input', { type: 'text', placeholder: 'Name', maxlength: 60, value: c ? c.name : '', autocomplete: 'off' });
  const type = el('select', {}, CONN_TYPES.map(([v, l]) => el('option', { value: v, selected: c ? c.type === v : v === 'agent' }, l)));
  const url = el('input', { type: 'url', placeholder: 'https://…', value: c ? c.url : '', autocomplete: 'off', spellcheck: false });
  const key = el('input', { type: 'password', placeholder: 'API key (optional)', value: c ? c.key || '' : '', autocomplete: 'new-password', spellcheck: false, maxlength: 600 });
  const agent = el('select', {}, el('option', { value: '' }, 'None'), (S.anna && S.anna.agents || []).map(a => el('option', { value: a.id, selected: c && c.agent === a.id }, a.name)));
  const err = el('p', { class: 'hint err', hidden: true });
  const submit = () => {
    const n = name.value.trim().slice(0, 60), u = url.value.trim();
    if (!n || !u) { err.textContent = 'Enter a name and a web address.'; err.hidden = false; return; }
    const clean = cleanUrl(u);
    if (!clean) { err.textContent = 'The address must start with https:// (or http://localhost for something on this computer).'; err.hidden = false; return; }
    const rec = { id: c ? c.id : uid(), name: n, type: type.value, url: clean, key: key.value.trim(), agent: agent.value, enabled: c ? c.enabled : true, added: c ? c.added : Date.now() };
    if (c) Object.assign(c, rec); else connList().push(rec);
    SetUI.editId = null; commit(); toast('Connector saved.');
  };
  return el('form', { class: 'cform', onsubmit: e => { e.preventDefault(); submit(); } },
    el('label', {}, el('span', {}, 'Name'), name), el('label', {}, el('span', {}, 'Type'), type),
    el('label', { class: 'wide' }, el('span', {}, 'Web address (URL)'), url),
    el('label', { class: 'wide' }, el('span', {}, 'API key (optional)'), key),
    el('label', {}, el('span', {}, 'Use for agent'), agent), err,
    el('div', { class: 'srow wide' }, el('button', { class: 'primary', type: 'submit' }, c ? 'Save' : 'Add connector'),
      el('button', { type: 'button', onclick: () => { SetUI.editId = null; App.render(); } }, 'Cancel')));
}
const gmailKeyProblem = v => !v ? '' : /^AIza/.test(v) ? 'That is a Google API key. Google does not let an API key read email. Paste the client ID instead.'
  : /^GOCSPX-/.test(v) ? 'That is the client secret. It belongs in the box below.'
  : !/^[\w-]+\.apps\.googleusercontent\.com$/.test(v) ? 'A client ID ends in .apps.googleusercontent.com' : '';
function gmailCard() {
  const live = Gmail.supported(), g = live ? Gmail.status() : {};
  const id = el('input', { value: S.gmailClient || '', placeholder: '…apps.googleusercontent.com', autocomplete: 'off', spellcheck: false, 'data-user': '' });
  const secret = el('input', { type: 'password', value: Gmail.secret(), placeholder: 'GOCSPX-…', autocomplete: 'off', spellcheck: false, 'data-user': '' });
  const msg = el('p', { class: 'hint' });
  const keep = () => {
    const v = id.value.trim(), bad = gmailKeyProblem(v);
    msg.textContent = bad || (v ? 'Saved.' : ''); msg.className = 'hint' + (bad ? ' err' : '');
    if (bad) return false;
    if (v !== (S.gmailClient || '')) { S.gmailClient = v; save(); }
    const k = secret.value.trim(); if (/apps\.googleusercontent/.test(k)) { msg.textContent = 'That is the client ID. The secret usually starts with GOCSPX-.'; msg.className = 'hint err'; return false; }
    if (k !== Gmail.secret()) Gmail.setSecret(k);
    return true;
  };
  id.onchange = secret.onchange = keep;
  return card('Gmail',
    el('div', { class: 'gmail-form' },
      el('label', {}, el('span', {}, 'Gmail key (Google client ID)'), id),
      el('label', {}, el('span', {}, 'Client secret (keeps you signed in)'), secret),
      msg,
      live ? el('label', {}, el('span', {}, 'Address to enter at Google'), el('input', { value: Gmail.redirectUri(), readonly: true, 'data-user': '', onclick: e => e.target.select() })) : null,
      g.err ? el('p', { class: 'hint err' }, g.err) : null,
      el('div', { class: 'srow' },
        el('button', { class: live ? '' : 'primary', type: 'button', onclick: keep }, 'Save key'),
        live ? el('button', { class: 'primary', type: 'button', onclick: () => { if (keep() && id.value.trim()) Gmail.connect(); } }, Gmail.live() ? 'Sign in again' : 'Connect Gmail') : null,
        live && Gmail.linked() ? el('button', { class: 'ghost danger', type: 'button', onclick: () => Gmail.disconnect() }, 'Disconnect') : null),
      el('p', { class: 'hint' }, live ? Gmail.stays() ? 'You stay signed in on this device. If Google still asks again after 7 days, set the app to “In production” in Google Cloud under Audience.' : Gmail.secret() && !Gmail.canStay() ? 'Staying signed in needs the newest Windows app. Install it once with the setup file.' : 'Without the client secret the sign-in ends after about an hour. With it, GRO renews it by itself. The secret is encrypted, stays on this device and is never synced.' : 'To open Gmail here, install the newest Windows app.')));
}
function connectorsPanel() {
  const list = connList();
  return el('div', { class: 'sblock' },
    gmailCard(), Studio.settingsCard(card),
    list.length ? el('div', { class: 'conns' }, list.map(c => SetUI.editId === c.id ? el('div', { class: 'conn editing' }, connectorForm(c)) :
      el('div', { class: 'conn' + (c.enabled ? '' : ' offc') },
        el('div', { class: 'cmain' }, el('b', { 'data-user': '1' }, c.name), el('span', { class: 'ctag' }, (CONN_TYPES.find(t => t[0] === c.type) || CONN_TYPES[0])[1]), el('span', { class: 'ctag' }, 'Not connected'),
          c.agent ? el('span', { class: 'ctag', 'data-user': '1' }, ((S.anna.agents || []).find(a => a.id === c.agent) || {}).name || '') : null),
        el('div', { class: 'curl', 'data-user': '1' }, c.url),
        el('div', { class: 'ckey' }, el('span', { 'data-user': '1' }, SetUI.showKey[c.id] ? (c.key || '—') : maskKey(c.key)),
          c.key ? el('button', { class: 'ghost', onclick: () => { SetUI.showKey[c.id] = !SetUI.showKey[c.id]; App.render(); } }, SetUI.showKey[c.id] ? 'Hide' : 'Show') : null),
        el('div', { class: 'srow' },
          el('label', { class: 'check' }, el('input', { type: 'checkbox', checked: c.enabled, onchange: e => { c.enabled = e.target.checked; commit(); } }), 'Enabled'),
          el('span', { class: 'grow' }),
          el('button', { class: 'ghost', onclick: () => { SetUI.editId = c.id; App.render(); } }, 'Edit'),
          el('button', { class: 'ghost', onclick: () => { S.connectors = list.filter(x => x !== c); delete SetUI.showKey[c.id]; commit(); toast('Connector removed.'); } }, 'Remove'))))) : SetUI.editId === 'new' ? null : el('p', { class: 'sempty' }, 'No connectors yet.'),
    SetUI.editId === 'new' ? el('div', { class: 'conn editing' }, connectorForm(null))
      : el('button', { class: 'primary withplus sadd', onclick: () => { SetUI.editId = 'new'; App.render(); } }, el('i', {}, plus()), 'Add connector'),
    el('p', { class: 'hint' }, 'API keys stay on this device.'));
}

// ---- Updates (Windows app only) ----
// GitHub Pages and the raw file links are cached for a few minutes. So a click asks GitHub for the newest commit and
// reads the update list from exactly that commit, which is never stale.
const UPD_REPO = 'Douwnlin/GRO';
const updList = ref => `https://raw.githubusercontent.com/${UPD_REPO}/${ref}/desktop/update.json`;
const ownRepo = u => !u || /^https:\/\/(douwnlin\.github\.io\/GRO\/|raw\.githubusercontent\.com\/Douwnlin\/GRO\/)/i.test(u);
async function checkRepo(D, saved) {
  if (!ownRepo(saved)) return D.update.check();   // a different update address that you chose
  let ref = 'main', note = '';
  const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 8000);
  try {
    const r = await fetch(`https://api.github.com/repos/${UPD_REPO}/commits/main`, { cache: 'no-store', credentials: 'omit', signal: ctl.signal });
    if (r.ok) { const j = await r.json(); if (/^[0-9a-f]{40}$/.test(j.sha)) { ref = j.sha; note = String((j.commit || {}).message || '').split('\n')[0].slice(0, 120); } }
  } catch (e) {} finally { clearTimeout(to); }
  try {
    await D.update.setUrl(updList(ref));
    const res = await D.update.check();
    if (note && res.status === 'installed') res.message += ' (' + note + ')';
    return res;
  } catch (e) { return { status: 'error', message: 'Could not check for updates.' }; }
  finally { await D.update.setUrl(updList('main')); }   // the automatic checks keep following the newest version
}
// Auto update: kept per device (not synced). In auto mode GRO saves and restarts by itself once you have been idle for a moment.
const newer = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };
const AutoUpd = {
  pending: '', lastInput: Date.now(), timer: null, going: false, running: '', seen: '', etag: '', checkedAt: 0, checking: false, lastRaw: 0,
  on: () => { try { return localStorage.getItem('gro-update-mode') === 'auto'; } catch (e) { return false; } },
  set(v) { try { localStorage.setItem('gro-update-mode', v ? 'auto' : 'manual'); } catch (e) {} if (v) { this.seen = ''; this.etag = ''; this.check(); this.plan(); } },
  // The signal: the newest commit on the repo. Returns its id, '' if nothing changed, or 'main' when GitHub's API will not answer.
  async signal() {
    try {
      const r = await fetch(`https://api.github.com/repos/${UPD_REPO}/commits/main`, { cache: 'no-store', credentials: 'omit', headers: this.etag ? { 'If-None-Match': this.etag } : {} });
      if (r.status === 304) return '';
      if (r.ok) { const j = await r.json(); this.etag = (r.headers && r.headers.get('etag')) || ''; if (/^[0-9a-f]{40}$/.test(j.sha)) return j.sha === this.seen ? '' : j.sha; }
    } catch (e) {}
    // Too many requests or unreachable: look at the plain file instead, every 5 minutes.
    if (Date.now() - this.lastRaw < 5 * 60000) return '';
    this.lastRaw = Date.now(); return 'main';
  },
  async check() {
    const D = window.groDesktop; if (!this.on() || this.pending || this.going || this.checking) return;
    this.checking = true;
    try {
      const i = (await D.update.info()) || {};
      // Already downloaded, only waiting for a restart.
      if (this.running && newer(i.version, this.running)) { this.ready(i.version); return; }
      if (!ownRepo(i.url)) {   // your own update address has no repo to watch
        const r = await D.update.check(); this.checkedAt = Date.now(); if (r.status === 'installed') this.ready(r.version); return;
      }
      const ref = await this.signal(); this.checkedAt = Date.now(); if (!ref) return;
      const r = await fetch(`https://raw.githubusercontent.com/${UPD_REPO}/${ref}/desktop/version.json`, { cache: 'no-store', credentials: 'omit' });
      if (!r.ok) return;
      const v = (await r.json()).version;
      if (!newer(v, this.running || i.version)) { this.seen = ref; return; }
      save();
      const res = await checkRepo(D, i.url || '');
      if (res.status === 'installed') this.ready(res.version); else { this.etag = ''; this.lastRaw = 0; }   // try again at the next look
    } catch (e) { this.etag = ''; } finally { this.checking = false; }
  },
  ready(version) { this.pending = version || 'new'; this.plan(); },
  busy() {
    const a = document.activeElement;
    return Date.now() - this.lastInput < 8000 || dialogOpen() || (a && (a.isContentEditable || ((a.tagName === 'INPUT' || a.tagName === 'TEXTAREA') && !!a.value && a.value !== a.defaultValue)));
  },
  plan() {
    if (!this.on() || !this.pending || this.timer) return;
    toast('Update ready. GRO restarts when you pause.');
    this.timer = setInterval(() => this.go(), 3000);
  },
  async go() {
    if (!this.on()) { clearInterval(this.timer); this.timer = null; return; }
    if (this.going || this.busy()) return;
    this.going = true; save();
    try { if (window.GROSync) await window.GROSync.syncNow(); } catch (e) {}
    // Give the app time to write the saved data to disk before it closes.
    setTimeout(() => { if (this.busy()) { this.going = false; return; } save(); Promise.resolve(window.GROVault && GROVault.flush()).finally(() => window.groDesktop.update.relaunch()); }, 6000);
  },
  start() {
    const D = window.groDesktop; if (!D || !D.update || /^#win=/.test(location.hash)) return;
    ['pointerdown', 'keydown', 'wheel'].forEach(ev => addEventListener(ev, () => { this.lastInput = Date.now(); }, { capture: true, passive: true }));
    D.update.onUpdated(v => this.ready(v));
    D.update.info().then(i => { this.running = (i || {}).version || ''; this.check(); });
    // GitHub allows 60 looks an hour without signing in, so: every 90 seconds, and when you come back to the window.
    setInterval(() => this.check(), 90000);
    addEventListener('focus', () => { if (Date.now() - this.checkedAt > 45000) this.check(); });
  }
};
setTimeout(() => AutoUpd.start(), 0);
function updatesPanel() {
  const D = window.groDesktop, U = SetUI.upd;
  if (!D || !D.update) return el('div', { class: 'sblock' }, card('', el('p', {}, 'The web app is always up to date.')));
  if (!U.info) { D.update.info().then(async i => { U.info = i || {}; if (/githubusercontent\.com\/Douwnlin\/GRO\/[0-9a-f]{40}\//i.test(U.info.url || '')) { U.info.url = updList('main'); await D.update.setUrl(U.info.url); } if (SetUI.sub === 'updates') App.render(); }); return el('p', { class: 'hint' }, '…'); }
  const run = p => { U.busy = true; U.msg = ''; App.render(); p.then(r => { U.busy = false; U.msg = r.message || ''; if (r.status === 'installed') { U.ready = true; U.info = null; AutoUpd.ready(r.version); } App.render(); }); };
  const url = el('input', { type: 'url', placeholder: 'https://…/gro-update.json', value: U.info.url || '', spellcheck: false });
  return el('div', { class: 'sblock' },
    card('',
      el('div', { class: 'supd' }, el('div', { class: 'grow' }, el('b', {}, 'GRO ' + U.info.version)),
        U.ready ? el('button', { class: 'primary', onclick: () => { save(); Promise.resolve(window.GROVault && GROVault.flush()).finally(() => D.update.relaunch()); } }, 'Restart GRO now')
          : el('button', { class: 'primary', disabled: U.busy, onclick: () => { const saved = U.info.url; run(checkRepo(D, saved).then(r => { U.info = null; return r; })); } }, 'Check for updates')),
      U.msg ? el('p', { class: 'hint' }, U.msg) : null),
    card('',
      el('div', { class: 'supd' },
        el('div', { class: 'grow' }, el('b', {}, 'Automatic updates'),
          el('div', { class: 'hint' }, AutoUpd.on() ? 'GRO saves your data and restarts by itself when a new version arrives.' : 'You choose when to restart into a new version.'),
          AutoUpd.on() && AutoUpd.checkedAt ? el('div', { class: 'hint' }, el('span', {}, 'Last checked'), ' ', el('span', { 'data-user': '1' }, new Date(AutoUpd.checkedAt).toLocaleTimeString(LC(), { hour: '2-digit', minute: '2-digit' }))) : null),
        el('div', { class: 'seg', role: 'group', 'aria-label': 'Update mode' }, [[false, 'Manual'], [true, 'Auto']].map(([v, label]) => el('button', { class: AutoUpd.on() === v ? 'on' : '', 'aria-pressed': String(AutoUpd.on() === v), onclick: () => { AutoUpd.set(v); App.render(); } }, label))))),
    fold('upd', 'Advanced',
      el('div', { class: 'srow' }, el('button', { disabled: U.busy, onclick: () => run(D.update.installFile()) }, 'Install update from file…')),
      el('label', { class: 'cform' }, el('span', { class: 'hint wide' }, 'Update address'), url,
        el('div', { class: 'srow' }, el('button', { type: 'button', onclick: () => D.update.setUrl(url.value).then(ok => { U.msg = ok ? 'Saved.' : 'The address must start with https://'; U.info = null; App.render(); }) }, 'Save address')))));
}

// ---- Security (only where the vault is active) ----
const EV = { unlock: 'Unlocked', lock: 'Locked', idle: 'Locked (idle)', expired: 'Sign-in expired', blur: 'Locked (left the page)', panic: 'Locked (Ctrl+Shift+L)', fail: 'Wrong passphrase', change: 'Passphrase changed', backup: 'Backup downloaded', erase: 'All data erased' };
function securityPanel() {
  const V = window.GROVault, st = SetUI.sec = SetUI.sec || { msg: '' };
  const say = (m) => { st.msg = m; App.render(); };
  const pw = (ph, ac) => el('input', { type: 'password', placeholder: ph, autocomplete: ac, 'data-user': '' });
  const o = pw('Current passphrase', 'current-password'), n = pw('New passphrase (10+ characters)', 'new-password'), r = pw('Repeat new passphrase', 'new-password');
  const mins = el('select', { onchange: e => { V.setLock(e.target.value); say('Saved.'); } },
    [[5, '5 minutes'], [15, '15 minutes'], [60, '1 hour'], [0, 'Never']].map(([v, l]) => el('option', { value: v, selected: V.getLock() === v }, l)));
  const stay = sel([[1, '1 day'], [7, '7 days'], [30, '30 days']], V.getStay(), { onchange: e => { V.setStay(e.target.value); say('Saved.'); } });
  const pinPass = pw('Current passphrase', 'current-password'), pin = pw('New PIN (4 to 8 digits)', 'off'); pin.inputMode = 'numeric'; pin.maxLength = 8;
  const setPin = v => V.setPin(pinPass.value, v).then(() => say(v ? 'PIN saved.' : 'PIN removed.'), e => say(e.message));
  const lastBackup = V.getLog().filter(x => x.e === 'backup').pop();
  const a = S.anna || {}, cloud = !!(a.llm && ['deepseek', 'scaleway'].includes(a.llm.provider) && a.llm.key);
  const sync = window.GROSync ? GROSync.status() : {};
  const bad = (S.connectors || []).filter(c => !/^https:/i.test(c.url) && !/^http:\/\/(localhost|127\.0\.0\.1)/i.test(c.url)).length;
  const it = V.integrity(), signed = V.signedUntil ? V.signedUntil() : 0;
  const checks = [
    [true, 'Data is encrypted on this device (AES-256-GCM)'],
    [window.isSecureContext, location.protocol === 'file:' ? 'Runs from files on this computer' : 'Page is served over a secure connection (https)'],
    [!!document.querySelector('meta[http-equiv="Content-Security-Policy"]'), 'Content security policy blocks scripts from other sites'],
    [window.top === window.self, 'Page is not embedded in another site (clickjacking guard)'],
    [it.ok === true ? true : it.ok === false ? false : null, it.ok === null ? 'App file integrity not checked in this build' : 'All ' + it.count + ' app files match their fingerprints at start'],
    [V.getLock() > 0 && (!signed || V.hasPin()), 'Locks automatically when idle'],
    [V.hasPin(), 'Quick PIN is set'],
    [V.getStay() <= 7, 'Sign-in on this device lasts 7 days or less'],
    [!!lastBackup && Date.now() - lastBackup.t < 30 * 864e5, 'Encrypted backup downloaded in the last 30 days'],
    [sync.on ? !sync.err : null, sync.on ? 'Encrypted sync is working' : 'Sync is off'],
    [cloud ? Brain.filtering() : null, cloud ? 'Anna hides secrets from the online model' : 'No online model is connected'],
    [bad === 0, bad ? bad + ' connector(s) do not use https' : 'All connectors use https']
  ];
  const log = V.getLog().slice(-12).reverse();
  const allOk = checks.every(c => c[0] !== false);
  return el('div', { class: 'sblock' },
    card('',
      el('div', { class: 'supd' }, el('div', { class: 'grow' }, el('b', {}, 'Encrypted on this device')),
        el('button', { class: 'primary', title: 'Ctrl+Shift+L', onclick: () => V.lock('lock') }, 'Lock now')),
      V.userName && V.userName() ? el('p', { class: 'hint' }, el('span', {}, 'Signed in as'), ' ', el('b', { 'data-user': '' }, V.userName())) : null,
      signed ? el('p', { class: 'hint' }, el('span', {}, 'Signed in on this device until'), ' ', el('span', { 'data-user': '' }, new Date(signed).toLocaleDateString(LC())), '. ', el('span', {}, V.hasPin() ? 'Lock now signs you out.' : 'Auto-lock is paused until you set a quick PIN. Lock now signs you out.')) : null,
      el('div', { class: 'lrow' }, el('span', {}, 'Stay signed in for'), stay),
      el('div', { class: 'lrow' }, el('span', {}, 'Auto-lock'), mins),
      el('label', { class: 'lrow check' }, el('span', {}, 'Lock when I switch away'), el('input', { type: 'checkbox', checked: V.getBlur(), onchange: e => { V.setBlur(e.target.checked); say('Saved.'); } })),
      el('div', { class: 'srow' }, el('button', { onclick: () => V.backup() }, 'Download encrypted backup'))),
    fold('checks', allOk ? 'Security checks ✓' : 'Security checks !',   // the security check
      el('div', { class: 'sec-list' }, checks.map(([ok, t]) => el('div', { class: 'sec-row ' + (ok === true ? 'ok' : ok === false ? 'bad' : 'na') }, el('span', { class: 'sec-dot' }, ok === true ? '✓' : ok === false ? '!' : '–'), el('span', {}, t))))),
    fold('pin', 'Quick PIN',
      el('p', { class: 'hint' }, 'Asked when GRO opens and after it has been idle. Five wrong tries sign you out.'),
      el('div', { class: 'cform' }, pinPass, pin,
        el('div', { class: 'srow wide' }, el('button', { type: 'button', onclick: () => (pin.value ? setPin(pin.value) : say('The PIN is 4 to 8 digits.')) }, 'Save PIN'),
          V.hasPin() ? el('button', { type: 'button', class: 'ghost danger', onclick: () => setPin('') }, 'Remove PIN') : null))),
    fold('pass', 'Change passphrase',
      el('p', { class: 'hint' }, 'A forgotten passphrase cannot be recovered.'),
      el('div', { class: 'cform' }, o, n, r,
        el('div', { class: 'srow wide' }, el('button', { type: 'button', onclick: () => {
          if (n.value !== r.value) return say('The new passphrases are different.');
          V.change(o.value, n.value).then(() => say('Passphrase changed.'), e => say(e.message));
        } }, 'Change passphrase')))),
    fold('log', 'Recent activity',
      log.length ? el('div', { class: 'sec-log' }, log.map(x => el('div', { class: x.e === 'fail' ? 'bad' : '' }, el('span', {}, new Date(x.t).toLocaleString(LC())), ' ', EV[x.e] || x.e))) : el('p', { class: 'hint' }, 'Nothing yet.'),
      el('div', { class: 'srow' }, el('button', { type: 'button', onclick: () => { V.clearLog(); say('Cleared.'); } }, 'Clear activity'))),
    st.msg ? el('p', { class: 'hint' }, st.msg) : null);
}
if (window.GROVault && !SUBPAGES.some(s => s[0] === 'security')) SUBPAGES.push(['security', 'Security']);

// ---- Sync (encrypted, via your own server) ----
function devicesList(G, u, say) {
  if (!u.list) { if (!u.loading) { u.loading = true; G.devices().then(l => { u.list = l; }, e => { u.list = []; u.msg = e.message; }).finally(() => { u.loading = false; if (SetUI.sub === 'sync') App.render(); }); } return el('p', { class: 'hint' }, '…'); }
  return el('div', { class: 'sblock' },
    u.list.length ? u.list.map(d => el('div', { class: 'lrow' }, el('div', { class: 'grow' }, el('b', {}, d.name), el('small', { 'data-user': '1' }, new Date(d.at).toLocaleString(LC()))),
      d.me ? el('small', {}, 'This device') : el('button', { class: 'ghost danger', onclick: () => G.removeDevice(d.id).then(() => { u.list = null; say('Device removed.'); }, e => say(e.message)) }, 'Remove'))) : el('p', { class: 'hint' }, 'Devices appear here after they update and sync.'),
    el('p', { class: 'hint' }, 'Removing stops a device from syncing. It keeps what it already has.'),
    el('div', { class: 'srow' }, el('button', { onclick: () => { u.list = null; App.render(); } }, 'Refresh')));
}
function lostForm(G, u, say) {
  const a = el('input', { type: 'password', placeholder: 'New sync passphrase (12+ characters)', autocomplete: 'new-password', 'data-user': '1' }), b = el('input', { type: 'password', placeholder: 'Repeat sync passphrase', autocomplete: 'new-password', 'data-user': '1' });
  return el('div', { class: 'sblock' },
    el('p', { class: 'hint' }, 'Moves your sync to a new passphrase and shuts the old one. Then enter the new passphrase on your other devices.'),
    el('div', { class: 'cform' }, a, b, el('div', { class: 'srow wide' }, el('button', { type: 'button', class: 'danger', disabled: u.busy, onclick: () => {
      if (a.value !== b.value) return say('The two passphrases are different.');
      if (!confirm('The old sync account is closed for every device. Continue?')) return;
      u.busy = true; G.lostDevice(a.value).then(() => { u.list = null; say('Done. Sync runs on the new passphrase.'); }, e => say(e.message));
    } }, 'Shut out lost device'))));
}
function syncPanel() {
  const G = window.GROSync, u = SetUI.sy = SetUI.sy || { msg: '', busy: false }, c = G.status();
  const say = m => { u.msg = m; u.busy = false; App.render(); };
  if (!SetUI.syHook) { SetUI.syHook = true; G.onChange(() => { const a = document.activeElement; if (SetUI.sub === 'sync' && !dialogOpen() && !(a && /^(INPUT|TEXTAREA)$/.test(a.tagName))) App.render(); }); }
  if (c.on) {
    const when = c.at ? new Date(c.at).toLocaleString(LC()) : '–';
    return el('div', { class: 'sblock' },
      card('',
        el('div', { class: 'supd' },
          el('div', { class: 'grow sec-row ' + (c.err ? 'bad' : 'ok') }, el('span', { class: 'sec-dot' }, c.err ? '!' : '✓'),
            el('div', {}, el('b', {}, c.err ? c.err : c.busy ? 'Syncing…' : c.live ? 'Live' : 'Up to date'), el('small', { 'data-user': '1' }, when))),
          el('button', { class: 'primary', disabled: c.busy, onclick: () => { G.syncNow(); } }, 'Sync now')),
        c.conflict ? el('div', { class: 'srow' }, el('button', { onclick: () => G.resolve() }, 'Choose which version to keep')) : null),
      fold('devices', 'Devices', devicesList(G, u, say)),
      fold('lost', 'Lost device', lostForm(G, u, say)),
      fold('sync', 'Server and options',
        el('p', { class: 'hint', 'data-user': '1' }, c.url),
        el('div', { class: 'srow' },
          el('button', { onclick: () => G.disable(false).then(() => say('Sync is off on this device.')) }, 'Turn off sync'),
          el('button', { class: 'danger', onclick: () => { if (confirm('This also deletes the encrypted copy on the server, so your other devices stop syncing. Continue?')) G.disable(true).then(() => say('Sync is off and the server copy was deleted.'), e => say(e.message)); } }, 'Turn off and delete server copy'))),
      u.msg ? el('p', { class: 'hint' }, u.msg) : null);
  }
  const url = el('input', { type: 'url', placeholder: 'https://gro-sync.your-name.workers.dev', value: G.lastUrl(), spellcheck: false, autocomplete: 'off', 'data-user': '1' });
  const pw = el('input', { type: 'password', placeholder: 'Sync passphrase (12+ characters)', autocomplete: 'new-password', 'data-user': '1' });
  const pw2 = el('input', { type: 'password', placeholder: 'Repeat sync passphrase', autocomplete: 'new-password', 'data-user': '1' });
  return el('div', { class: 'sblock' },
    card('', el('p', { class: 'hint' }, 'Use the same address and passphrase on every device. A forgotten passphrase cannot be recovered.'),
      el('div', { class: 'cform' }, el('span', { class: 'hint wide' }, 'Server address'), url, pw, pw2,
      el('div', { class: 'srow' }, el('button', { class: 'primary', type: 'button', disabled: u.busy, onclick: () => {
        if (pw.value !== pw2.value) return say('The two passphrases are different.');
        u.busy = true; u.msg = 'Connecting… (this takes a few seconds)'; App.render();
        G.enable(url.value, pw.value).then(k => say(k === 'joined' ? 'Sync is on. Your data from the server is here.' : 'Sync is on. A new, empty account was created. If this is your second device, check the passphrase for a typo.'), e => say(e.message));
      } }, 'Turn on sync')))),
    u.msg ? el('p', { class: 'hint' }, u.msg) : null);
}

Views.settings = {
  render(root) {
    const panels = { notifications: () => Remind.panel(), anna: () => Brain.page(), appearance: lookPanel, language: languagePanel, connectors: connectorsPanel, security: securityPanel, sync: typeof syncPanel === 'function' ? syncPanel : null, updates: updatesPanel, backups: typeof backupPanel === 'function' ? backupPanel : null };
    if (!panels[SetUI.sub]) SetUI.sub = 'appearance';
    root.replaceChildren(el('div', { class: 'settings' },
      el('aside', { class: 'side' }, el('h2', { class: 'sh' }, 'Settings'),
        SUBPAGES.map(([id, label]) => el('button', { class: 'snav' + (SetUI.sub === id ? ' on' : ''), onclick: () => { SetUI.sub = id; SetUI.editId = null; App.render(); } }, label))),
      el('div', { class: 'sbody' }, el('h1', {}, (SUBPAGES.find(s => s[0] === SetUI.sub) || SUBPAGES[0])[1]), panels[SetUI.sub]())));
  }
};
