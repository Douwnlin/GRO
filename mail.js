// Mail page: folders, and private records (date, time, place, note) behind a 6-digit code. Real mail comes from gmail.js; without it the page shows sample messages.
const MailUI = { folder: 'inbox', dir: '', sel: null, q: '', picked: new Set() };
const FOLDERS = [['inbox', 'Inbox', '📥'], ['starred', 'Starred', '★'], ['snoozed', 'Snoozed', '⏰'], ['sent', 'Sent', '➤'], ['archive', 'Archive', '🗄'], ['trash', 'Trash', '🗑']];

// ---- folders (a small file system; a filed message has folder 'filed' and dir = folder id) ----
const mailDirs = () => (S.mailDirs = S.mailDirs || []);
const dirById = id => mailDirs().find(d => d.id === id);
function dirTree(parent = '', depth = 0) {
  return mailDirs().filter(d => (dirById(d.parent) ? d.parent : '') === parent).sort((a, b) => a.name.localeCompare(b.name))
    .flatMap(d => [[d, depth], ...(depth < 6 ? dirTree(d.id, depth + 1) : [])]);
}
function showMail(folder, dir = '') { MailUI.picked.clear(); Object.assign(MailUI, { folder, dir, q: '', sel: null }); Views.mail.render($('.mail').parentNode); }
function fileMail(m, id) { mailDo(m, x => { x.folder = 'filed'; x.dir = id; }, 'Moved to folder'); }
// A drawn folder, so it can take the folder's colour.
function folderIcon(d) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'ficon'); s.setAttribute('aria-hidden', 'true');
  s.innerHTML = '<path d="M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2 2h8.5A1.5 1.5 0 0 1 21 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z"/>';
  if (d && d.color) s.style.color = d.color;
  return s;
}
function folderDialog(d) {
  modal(close => {
    const name = el('input', { placeholder: 'Folder name', maxlength: 40, value: d ? d.name : '' });
    let color = (d && d.color) || '';
    const swatches = el('div', { class: 'swatches', role: 'group', 'aria-label': 'Colour' }, ['', ...PALETTE].map(c => el('button', {
      type: 'button', class: 'swatch' + (c ? '' : ' none') + (c === color ? ' on' : ''), title: c ? c : 'No colour', 'aria-label': c ? 'Colour ' + c : 'No colour', 'aria-pressed': String(c === color),
      style: c ? `--sw:${c}` : '', onclick: e => { color = c; [...swatches.children].forEach(x => { const now = x === e.currentTarget; x.classList.toggle('on', now); x.setAttribute('aria-pressed', String(now)); }); } })));
    const ok = e => {
      e.preventDefault();
      const v = name.value.trim(); if (!v) return name.focus();
      if (d) Object.assign(d, { name: v, color }); else { d = { id: uid(), name: v, color, parent: '' }; mailDirs().push(d); }
      save(); close(); showMail('filed', d.id);
    };
    setTimeout(() => name.focus(), 30);
    return el('form', { class: 'dlg-body', onsubmit: ok }, el('h2', {}, d ? 'Edit folder' : 'New folder'), name,
      el('div', { class: 'mfield' }, el('span', {}, 'Colour'), swatches),
      el('div', { class: 'dlg-actions' },
        d ? el('button', { type: 'button', class: 'ghost danger', onclick: () => {
          mailDirs().filter(x => x.parent === d.id).forEach(x => { x.parent = d.parent; });
          S.mail.filter(m => m.dir === d.id).forEach(m => { m.dir = ''; if (m.folder === 'filed') m.folder = 'archive'; });
          S.mailDirs = mailDirs().filter(x => x !== d); save(); close(); showMail('inbox'); toast('Folder removed. Its mail is in Archive.');
        } }, 'Remove folder') : null,
        el('span', { class: 'grow' }), el('button', { type: 'button', onclick: close }, 'Cancel'), el('button', { class: 'primary', type: 'submit' }, 'Save')));
  });
}

// ---- private records: encrypted with a key made from the 6-digit code; the key is only kept in memory ----
const Vlt = { key: null, data: {}, timer: 0, fails: 0, wait: 0 };
const b64 = a => btoa(String.fromCharCode(...new Uint8Array(a)));
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
async function pinKey(pin, salt) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 600000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function sealRec(obj, key = Vlt.key) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return { iv: b64(iv), ct: b64(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(obj)))) };
}
const openRec = async (box, key = Vlt.key) => JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(box.iv) }, key, unb64(box.ct))));
function lockRecords(redraw = true) { if (!Vlt.key) return; Vlt.key = null; Vlt.data = {}; clearTimeout(Vlt.timer); if (redraw && App.view === 'mail') drawMail(); }
function touchLock() { clearTimeout(Vlt.timer); Vlt.timer = setTimeout(lockRecords, 5 * 60e3); }
async function readRecords() {
  const data = {};
  for (const m of S.mail) if (m.rec) { try { data[m.id] = await openRec(m.rec); } catch (e) {} }
  Vlt.data = data;
}
function pinDialog(mode) {   // 'new' sets the code, 'open' unlocks, 'change' re-encrypts with a new one
  modal(close => {
    const input = ph => el('input', { type: 'password', inputMode: 'numeric', maxLength: 6, autocomplete: 'off', class: 'pin', placeholder: ph });
    const a = input(mode === 'change' ? 'New 6-digit code' : '6-digit code'), b = mode === 'open' ? null : input('Repeat the code');
    const err = el('p', { class: 'hint err' });
    const go = async e => {
      e.preventDefault(); err.textContent = '';
      if (!/^\d{6}$/.test(a.value)) return (err.textContent = 'The code is 6 digits.');
      if (b && a.value !== b.value) return (err.textContent = 'The two codes are different.');
      if (Date.now() < Vlt.wait) return (err.textContent = 'Too many tries. Wait a moment.');
      if (mode === 'open') {
        const key = await pinKey(a.value, unb64(S.mailLock.salt));
        try { await openRec(S.mailLock, key); } catch (x) { if (++Vlt.fails >= 5) { Vlt.wait = Date.now() + 30e3 * (Vlt.fails - 4); } a.value = ''; return (err.textContent = 'Wrong code.'); }
        Vlt.fails = 0; Vlt.key = key; await readRecords();
      } else {
        const salt = crypto.getRandomValues(new Uint8Array(16)), key = await pinKey(a.value, salt);
        for (const m of S.mail) if (m.rec) { if (Vlt.data[m.id]) m.rec = await sealRec(Vlt.data[m.id], key); else delete m.rec; }
        S.mailLock = { salt: b64(salt), ...(await sealRec('gro', key)) }; Vlt.key = key; save();
      }
      touchLock(); close(); drawMail();
    };
    setTimeout(() => a.focus(), 30);
    return el('form', { class: 'dlg-body pin-form', onsubmit: go },
      el('h2', {}, mode === 'new' ? 'Set a code' : mode === 'change' ? 'Change code' : 'Unlock records'),
      mode === 'new' ? el('p', { class: 'hint' }, 'Records are encrypted with this code. A forgotten code cannot be recovered.') : null,
      a, b, err,
      el('div', { class: 'dlg-actions' },
        mode === 'open' ? el('button', { type: 'button', class: 'ghost danger', onclick: e => {
          if (e.target.dataset.sure !== '1') { e.target.dataset.sure = '1'; e.target.textContent = 'Press again to delete all records'; return; }
          S.mail.forEach(m => delete m.rec); delete S.mailLock; save(); close(); drawMail();
        } }, 'Forgot code') : null,
        el('span', { class: 'grow' }), el('button', { type: 'button', onclick: close }, 'Cancel'), el('button', { class: 'primary', type: 'submit' }, mode === 'open' ? 'Unlock' : 'Save')));
  });
}
const askPin = () => pinDialog(S.mailLock ? 'open' : 'new');
function recordCard(m) {
  if (!Vlt.key) return el('section', { class: 'mrec locked' }, el('span', {}, '🔒'), el('div', { class: 'grow' }, el('b', {}, 'Record'), el('small', {}, m.rec ? 'Saved and locked' : 'Date, time, place and note')),
    el('button', { onclick: askPin }, 'Unlock'));
  touchLock();
  const d = new Date(m.date), r = Vlt.data[m.id] || { date: Parse.ymd(d), time: hhmm(d.getHours() * 60 + d.getMinutes()), place: '', note: '' };
  const date = el('input', { type: 'date', value: r.date }), time = el('input', { type: 'time', value: r.time });
  const place = el('input', { placeholder: 'Place or address', value: r.place, maxLength: 200 }), note = el('textarea', { rows: 2, placeholder: 'Note', value: r.note });
  const here = !window.groDesktop && navigator.geolocation ? el('button', { type: 'button', onclick: () => navigator.geolocation.getCurrentPosition(
    p => { place.value = p.coords.latitude.toFixed(5) + ', ' + p.coords.longitude.toFixed(5); }, () => toast('Location is not available.'), { timeout: 10000 }) }, '📍 Here') : null;
  return el('form', { class: 'mrec', onsubmit: async e => {
    e.preventDefault();
    const rec = { date: date.value, time: time.value, place: place.value.trim(), note: note.value.trim() };
    m.rec = await sealRec(rec); Vlt.data[m.id] = rec; save(); drawMail(); toast('Record saved');
  } },
    el('div', { class: 'mrec-head' }, el('b', { class: 'grow' }, 'Record'), el('button', { type: 'button', class: 'ghost', onclick: () => lockRecords() }, 'Lock')),
    el('div', { class: 'mrec-grid' }, el('label', {}, el('span', {}, 'Date'), date), el('label', {}, el('span', {}, 'Time'), time),
      el('label', { class: 'wide' }, el('span', {}, 'Location'), el('div', { class: 'mrec-place' }, place, here)), el('label', { class: 'wide' }, el('span', {}, 'Note'), note)),
    el('div', { class: 'dlg-actions' }, m.rec ? el('button', { type: 'button', class: 'ghost danger', onclick: () => { delete m.rec; delete Vlt.data[m.id]; save(); drawMail(); } }, 'Delete record') : null,
      el('span', { class: 'grow' }), el('button', { class: 'primary', type: 'submit' }, 'Save record')));
}
function recordsView() {
  if (!Vlt.key) return el('div', { class: 'recs empty-lock' }, el('div', { class: 'big' }, '🔒'), el('p', {}, 'Your records are locked.'), el('button', { class: 'primary', onclick: askPin }, S.mailLock ? 'Unlock' : 'Set a code'));
  touchLock();
  const rows = S.mail.filter(m => Vlt.data[m.id]).map(m => [m, Vlt.data[m.id]]).sort((a, b) => (b[1].date + b[1].time).localeCompare(a[1].date + a[1].time));
  return el('div', { class: 'recs' },
    el('div', { class: 'recs-head' }, el('h2', { class: 'grow' }, 'Records'), el('button', { class: 'ghost', onclick: () => pinDialog('change') }, 'Change code'), el('button', { onclick: () => lockRecords() }, 'Lock')),
    rows.length ? rows.map(([m, r]) => el('button', { class: 'rec-row', onclick: () => { showMail(m.folder, m.folder === 'filed' ? m.dir : ''); MailUI.sel = m.id; drawMail(); } },
      el('div', { class: 'rec-when', 'data-user': '1' }, el('b', {}, r.date ? new Date(r.date + 'T00:00').toLocaleDateString(LC(), { day: 'numeric', month: 'short', year: 'numeric' }) : '—'), el('small', {}, r.time || '—')),
      el('div', { class: 'grow', 'data-user': '1' }, el('b', {}, m.subject), el('small', {}, [r.place && '📍 ' + r.place, r.note].filter(Boolean).join(' · ')))))
      : el('p', { class: 'empty' }, 'No records yet. Open a message and add one below it.'));
}
window.addEventListener('hashchange', () => { if (location.hash !== '#mail') lockRecords(false); });

function seedMail() {
  const h = 3600e3, now = Date.now();
  const mk = (from, addr, subject, body, ago) => ({ id: uid(), from, addr, to: 'me@example.com', subject, body, date: new Date(now - ago * h).toISOString(), folder: 'inbox', starred: false, read: false, sample: true });
  return [
    mk('Lena Fischer', 'lena@example.com', 'Dinner on Friday?', 'Hi!\n\nAre you free on Friday evening? We were thinking 19:30 at the new Italian place near the park.\n\nLena', 1.5),
    mk('Anna Weber', 'anna@example.com', 'Quick sync moved to tomorrow 10:00', 'Hi,\n\nCould we move our sync to tomorrow at 10:00? Please send me the draft before then.\n\nThanks,\nAnna', 4),
    mk('Pixel Gym', 'billing@example.com', 'Your membership renews on the 15th', 'Hello,\n\nYour monthly membership (€29.90) will renew on the 15th. No action needed.\n\nPixel Gym', 20),
    mk('Mr. Becker', 'becker@example.com', 'Heating maintenance next week', 'Dear tenant,\n\nThe heating will be serviced next Wednesday between 9:00 and 12:00. Please make sure someone is home.\n\nBest regards,\nBecker', 30),
    mk('StreamBox', 'receipts@example.com', 'Receipt for December', 'Thanks for your payment of €12.99 for December.\n\nStreamBox', 52),
    mk('City Library', 'library@example.com', 'Book due in 3 days', 'Reminder: "The Pragmatic Programmer" is due on Friday. You can renew it online.\n\nCity Library', 70),
    mk('Dev Weekly', 'news@example.com', 'This week: 5 small tools worth knowing', 'Hello developers,\n\nThis week we look at five small command line tools that save time every day.\n\n1. fd\n2. ripgrep\n3. jq\n4. fzf\n5. bat\n\nSee you next week!', 96)
  ];
}
if (S.mail === null) { S.mail = seedMail(); save(); }
if (S.gmailOn && S.mail.some(m => m.sample)) { S.mail = S.mail.filter(m => !m.sample || m.rec); save(); }

const unreadCount = () => S.mail.filter(m => m.folder === 'inbox' && !m.read).length;
function wakeSnoozed() { S.mail.forEach(m => { if (m.folder === 'snoozed' && new Date(m.snoozeUntil) <= new Date()) { m.folder = 'inbox'; m.read = false; } }); }
function mailTime(iso) {
  const d = new Date(iso), n = new Date();
  if (d.toDateString() === n.toDateString()) return d.toLocaleTimeString(LC(), { hour: '2-digit', minute: '2-digit', hour12: false });
  return d.toLocaleDateString(LC(), { day: 'numeric', month: 'short' });
}
function mailList() {
  wakeSnoozed();
  let list;
  const q = MailUI.q.trim();
  if (q) {
    const words = []; let unread = false, starred = false, from = '';
    q.split(/\s+/).forEach(w => { if (w === 'is:unread') unread = true; else if (w === 'is:starred') starred = true; else if (w.startsWith('from:')) from = w.slice(5).toLowerCase(); else words.push(w.toLowerCase()); });
    list = S.mail.filter(m => m.folder !== 'trash' && (!unread || !m.read) && (!starred || m.starred) && (!from || (m.from + ' ' + m.addr).toLowerCase().includes(from))
      && words.every(w => (m.subject + ' ' + m.body + ' ' + m.from).toLowerCase().includes(w)));
  } else if (MailUI.folder === 'filed') list = S.mail.filter(m => m.folder === 'filed' && m.dir === MailUI.dir);
  else if (MailUI.folder === 'starred') list = S.mail.filter(m => m.starred && m.folder !== 'trash');
  else list = S.mail.filter(m => m.folder === MailUI.folder);
  return list.sort((a, b) => new Date(b.date) - new Date(a.date));
}

function mailDo(m, fn, msg) {
  const list = mailList(), idx = list.indexOf(m), before = { folder: m.folder, dir: m.dir, starred: m.starred, read: m.read, snoozeUntil: m.snoozeUntil };
  fn(m);
  save();
  const after = mailList();
  if (after.indexOf(m) < 0) MailUI.sel = (after[Math.min(idx, after.length - 1)] || {}).id || null;
  drawMail();
  if (msg) toast(msg, 'Undo', () => { Object.assign(m, before); save(); drawMail(); });
}
// ---- several messages at once ----
function pickedMail() { return mailList().filter(x => MailUI.picked.has(x.id)); }
function bulkDo(fn, msg) {
  const chosen = pickedMail(), before = chosen.map(m => ({ folder: m.folder, dir: m.dir, read: m.read }));
  chosen.forEach(fn); MailUI.picked.clear();
  if (!mailList().some(x => x.id === MailUI.sel)) MailUI.sel = null;
  save(); drawMail();
  if (msg) toast(msg, 'Undo', () => { chosen.forEach((m, i) => Object.assign(m, before[i])); save(); drawMail(); });
}
function pickAll(on) { MailUI.picked = new Set(on ? mailList().map(x => x.id) : []); drawMail(); }
function pickBar(list) {
  if (!list.length) return null;
  const shown = list.filter(x => MailUI.picked.has(x.id)).length, all = shown === list.length;
  const btn = (label, fn) => el('button', { onclick: fn }, label), to = (folder, msg) => () => bulkDo(x => { x.folder = folder; }, msg);
  return el('div', { class: 'mpick' },
    el('label', {}, el('input', { type: 'checkbox', checked: all, indeterminate: !!shown && !all, onchange: () => pickAll(!all) }), el('span', {}, 'Select all')),
    shown ? [el('small', {}, String(shown)), el('span', { class: 'grow' }),
      MailUI.folder !== 'archive' ? btn('Archive', to('archive', 'Archived')) : null,
      MailUI.folder !== 'trash' ? btn('Delete', to('trash', 'Moved to trash')) : null,
      MailUI.folder === 'trash' || MailUI.folder === 'archive' || MailUI.folder === 'filed' ? btn('Inbox', to('inbox', 'Moved to folder')) : null,
      btn('Read', () => bulkDo(x => { x.read = true; })), btn('Unread', () => bulkDo(x => { x.read = false; })),
      dirTree().length ? menu('📁 Move', dirTree().map(([d, n]) => ['— '.repeat(n) + d.name, () => bulkDo(x => { x.folder = 'filed'; x.dir = d.id; }, 'Moved to folder')])) : null] : null);
}
function menu(label, items) {
  const d = el('details', { class: 'menu' }, el('summary', {}, label),
    el('div', { class: 'menu-list' }, items.map(([t, fn]) => el('button', { onclick: () => { d.open = false; fn(); } }, t))));
  return d;
}
function mailToTask(m, due) {
  S.tasks.push({ id: uid(), title: m.subject, desc: `From ${m.from} <${m.addr}>`, due, priority: 4, project: '', labels: [], mins: 30, done: false, created: Date.now() });
  save(); App.renderNav(); toast('Task added' + (due ? ' for ' + dueInfo(due).label.toLowerCase() : ' to Inbox'));
}
function mailToNote(m) {
  S.notes.push({ id: uid(), title: m.subject, body: Gmail.bodyOf(m), items: null, color: '', pinned: false, archived: false, trashed: false, created: Date.now() });
  save(); toast('Saved as a note');
}
function composeMail(prefill = {}) {
  const live = Gmail.linked() && Gmail.supported(), replyTo = prefill.replyTo;
  modal(close => {
    const to = el('input', { placeholder: 'To', value: prefill.to || '' });
    const subject = el('input', { placeholder: 'Subject', value: prefill.subject || '' });
    const body = el('textarea', { rows: 10, placeholder: 'Write your message…', value: prefill.body || '' });
    return el('div', { class: 'dlg-body' }, el('h2', {}, 'New message'), to, subject, body,
      el('p', { class: 'hint' }, live ? 'Sends from your Gmail account.' : Gmail.linked() ? 'Send from the web or phone app.' : 'Sample mode: sending only saves the message in Sent inside this app.'),
      el('div', { class: 'dlg-actions' }, el('span', { class: 'grow' }), el('button', { onclick: close }, 'Discard'),
        el('button', { class: 'primary', onclick: e => {
          if (!to.value.trim()) return toast('Add a recipient first.');
          if (!live && Gmail.linked()) return toast('Send from the web or phone app.');
          if (live) {
            const msg = { to: to.value.trim(), subject: subject.value.trim() || '(no subject)', body: body.value, replyTo: replyTo && { mid: replyTo.mid, tid: replyTo.tid } };
            if (!Gmail.token()) { Gmail.keepDraft(msg); toast('Reconnecting to Gmail. Your message is kept.'); return Gmail.connect(); }
            const b = e.target; b.disabled = true;
            return void Gmail.send(msg).then(() => { close(); toast('Sent'); }, x => { b.disabled = false; if (x.message === 'expired') Gmail.keepDraft(msg); toast(x.message === 'expired' ? 'Reconnect Gmail, then send again.' : 'Not sent: ' + x.message); });
          }
          S.mail.push({ id: uid(), from: 'Me', addr: 'me@example.com', to: to.value.trim(), subject: subject.value.trim() || '(no subject)', body: body.value, date: new Date().toISOString(), folder: 'sent', starred: false, read: true });
          save(); close(); MailUI.folder = 'sent'; MailUI.q = ''; commit(); toast('Saved to Sent (sample mode)');
        } }, 'Send')));
  });
}

function dayLabel(iso) {
  const n = Math.round((new Date(today() + 'T00:00') - new Date(Parse.ymd(new Date(iso)) + 'T00:00')) / 864e5);
  return n <= 0 ? 'Today' : n === 1 ? 'Yesterday' : n < 7 ? 'This week' : 'Earlier';
}
// Google does not allow a sign-in from the Windows app, so mail arrives there through sync from the web or phone app.
function syncBar() {
  const fetch_ = async b => {
    const G = window.GROSync;
    if (!G || !G.status().on) return toast('Turn on sync to get mail in the Windows app.');
    b.disabled = true; await G.syncNow(); b.disabled = false;
    if (G.status().err) return toast(G.status().err);
    drawMail(); toast('Mail updated from sync.');
  };
  return el('div', { class: 'gbar' }, el('span', { class: 'grow' }, 'Mail comes from your web or phone app.'),
    el('button', { class: 'ghost', onclick: e => fetch_(e.currentTarget) }, 'Refresh'));
}
function gmailBar() {
  if (!Gmail.supported()) return window.groDesktop ? syncBar() : null;
  const g = Gmail.status();
  if (!Gmail.linked()) return el('div', { class: 'gbar' }, el('span', { class: 'grow' }, 'Show your real mail here.'), el('button', { class: 'primary', onclick: () => { if (S.gmailClient) Gmail.connect(); else { SetUI.sub = 'connectors'; location.hash = '#settings'; } } }, 'Connect Gmail'));
  const live = !!Gmail.token();
  return el('div', { class: 'gbar' },
    el('span', { class: 'grow' }, g.err ? el('span', { class: 'err' }, g.err) : !live ? el('span', {}, 'Gmail needs a new sign-in.') : g.busy ? el('span', {}, 'Loading mail…') : el('span', { 'data-user': '1' }, g.address || 'Gmail')),
    el('button', { class: live ? 'ghost' : 'primary', onclick: () => live ? Gmail.refresh() : Gmail.connect() }, live ? 'Refresh' : 'Reconnect'));
}
function drawMail() {
  const root = $('.mail'); if (!root) return;
  Gmail.changed();
  App.renderNav();
  const list = mailList(), m = S.mail.find(x => x.id === MailUI.sel), records = MailUI.folder === 'records' && !MailUI.q;
  root.classList.toggle('records', records);
  const on = (f, d = '') => !MailUI.q && MailUI.folder === f && MailUI.dir === d;
  const drop = (node, fn) => Object.assign(node, {
    ondragover: e => { e.preventDefault(); node.classList.add('over'); }, ondragleave: () => node.classList.remove('over'),
    ondrop: e => { e.preventDefault(); node.classList.remove('over'); const x = S.mail.find(y => y.id === e.dataTransfer.getData('text/plain')); if (x) fn(x); } });
  const box = ([id, label, icon]) => {
    const b = el('button', { class: 'snav' + (on(id) ? ' on' : ''), onclick: () => showMail(id) }, el('span', { class: 'sic' }, icon), el('span', { class: 'grow' }, label), id === 'inbox' && unreadCount() ? el('small', {}, String(unreadCount())) : null);
    return ['inbox', 'archive', 'trash'].includes(id) ? drop(b, x => mailDo(x, y => { y.folder = id; }, 'Moved to folder')) : b;
  };
  fill($('#msides'), el('button', { class: 'primary wide', onclick: () => composeMail() }, '✎ Compose'),
    FOLDERS.map(box),
    el('div', { class: 'mside-head' }, el('span', { class: 'grow' }, 'Folders'), el('button', { class: 'ghost', title: 'New folder', onclick: () => folderDialog() }, plus())),
    dirTree().map(([d, depth]) => drop(el('button', { class: 'snav mdir' + (on('filed', d.id) ? ' on' : ''), style: `padding-left:${10 + depth * 16}px`, onclick: () => showMail('filed', d.id) },
      el('span', { class: 'sic' }, folderIcon(d)), el('span', { class: 'grow', 'data-user': '1' }, d.name), el('small', {}, String(S.mail.filter(x => x.folder === 'filed' && x.dir === d.id).length || ''))), x => fileMail(x, d.id))),
    !mailDirs().length ? el('p', { class: 'hint mside-hint' }, 'No folders yet.') : null,
    el('button', { class: 'snav mrecs' + (on('records') ? ' on' : ''), onclick: () => showMail('records') }, el('span', { class: 'sic' }, Vlt.key ? '🔓' : '🔒'), el('span', { class: 'grow' }, 'Records')));
  if (records) return fill($('#mpane'), recordsView());
  let group = '';
  const dir = MailUI.folder === 'filed' && !MailUI.q ? dirById(MailUI.dir) : null;
  fill($('#mlist'),
    dir ? el('div', { class: 'mdir-title' }, folderIcon(dir), el('b', { class: 'grow', 'data-user': '1' }, dir.name), el('button', { class: 'ghost', onclick: () => folderDialog(dir) }, 'Edit')) : null,
    gmailBar(),
    pickBar(list),
    S.mail.some(x => x.sample) && !Gmail.linked() ? el('div', { class: 'sample' }, el('span', { class: 'grow' }, 'Sample mail. No account connected.'),
      el('button', { class: 'ghost', onclick: () => { S.mail = S.mail.filter(x => !x.sample); MailUI.sel = null; save(); drawMail(); } }, 'Clear samples')) : null,
    ...list.flatMap(x => {
      const label = dayLabel(x.date), head = label !== group ? el('div', { class: 'mday' }, group = label) : null;
      return [head, el('div', { class: 'mrow2' + (x.read ? '' : ' unread') + (x.id === MailUI.sel ? ' on' : ''), draggable: true, ondragstart: e => e.dataTransfer.setData('text/plain', x.id), onclick: () => { MailUI.sel = x.id; x.read = true; save(); drawMail(); Gmail.load(x); } },
        el('input', { type: 'checkbox', class: 'mcheck', 'aria-label': 'Select', checked: MailUI.picked.has(x.id), onclick: e => e.stopPropagation(), onchange: e => { if (e.target.checked) MailUI.picked.add(x.id); else MailUI.picked.delete(x.id); drawMail(); } }),
        el('div', { class: 'mbody' }, el('div', { class: 'mtop' }, el('span', { class: 'from', 'data-user': '1' }, x.folder === 'sent' ? x.to : x.from), el('small', {}, x.rec ? '🔒 ' : '', mailTime(x.date))),
          el('div', { class: 'msub', 'data-user': '1' }, x.subject), X('mail', 'snippets', true) ? el('div', { class: 'msnip', 'data-user': '1' }, x.body.replace(/\s+/g, ' ').slice(0, 90)) : null),
        el('button', { class: 'star' + (x.starred ? ' on' : ''), title: 'Star', onclick: e => { e.stopPropagation(); x.starred = !x.starred; save(); drawMail(); } }, x.starred ? '★' : '☆'))];
    }),
    !list.length ? el('p', { class: 'empty' }, MailUI.q ? 'No results.' : 'Nothing here.') : null);
  const move = m && menu('📁 Move', [...dirTree().map(([d, n]) => ['— '.repeat(n) + d.name, () => fileMail(m, d.id)]),
    ...(m.folder === 'filed' || m.folder === 'archive' ? [['Inbox', () => mailDo(m, x => { x.folder = 'inbox'; }, 'Moved to folder')]] : []), ['New folder…', () => folderDialog()]]);
  fill($('#mpane'), ...(m ? [
    el('div', { class: 'mtools' },
      el('button', { class: 'primary', onclick: () => composeMail({ to: m.addr, subject: 'Re: ' + m.subject.replace(/^Re: /, ''), body: '\n\n> ' + Gmail.bodyOf(m).split('\n').join('\n> '), replyTo: m }) }, 'Reply'),
      move,
      el('button', { title: 'Archive (e)', onclick: () => mailDo(m, x => { x.folder = 'archive'; }, 'Archived') }, 'Archive'),
      el('button', { title: 'Delete (#)', onclick: () => mailDo(m, x => { x.folder = 'trash'; }, 'Moved to trash') }, 'Delete'),
      el('button', { title: 'Mark unread (u)', onclick: () => mailDo(m, x => { x.read = false; }) }, 'Unread'),
      menu('Snooze', [['Tomorrow 08:00', () => mailDo(m, x => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(8, 0, 0, 0); x.folder = 'snoozed'; x.snoozeUntil = d.toISOString(); }, 'Snoozed until tomorrow')],
        ['Next Monday 08:00', () => mailDo(m, x => { const d = new Date(); d.setDate(d.getDate() + ((8 - d.getDay()) % 7 || 7)); d.setHours(8, 0, 0, 0); x.folder = 'snoozed'; x.snoozeUntil = d.toISOString(); }, 'Snoozed until Monday')]]),
      el('span', { class: 'sep' }),
      menu('→ Task', [['For today', () => mailToTask(m, today())], ['For tomorrow', () => mailToTask(m, Parse.ymd(Parse.addDays(new Date(), 1)))], ['No date', () => mailToTask(m, '')]]),
      el('button', { onclick: () => mailToNote(m) }, '→ Note')),
    el('h2', { class: 'msubject', 'data-user': '1' }, m.subject),
    el('div', { class: 'mhead' }, el('b', {}, m.from), ` <${m.addr}> to ${m.to}`, el('small', {}, new Date(m.date).toLocaleString(LC(), { dateStyle: 'medium', timeStyle: 'short' }))),
    el('div', { class: 'mtext', 'data-user': '1' }, Gmail.bodyOf(m)),
    recordCard(m)
  ] : [el('p', { class: 'empty' }, 'Select a message to read it.')]));
}

Views.mail = {
  render(root) {
    root.replaceChildren(el('div', { class: 'mail' }, el('aside', { class: 'side', id: 'msides' }),
      el('div', { class: 'mlist-col' }, el('input', { class: 'search', id: 'msearch', placeholder: 'Search', value: MailUI.q, oninput: e => { MailUI.q = e.target.value; MailUI.picked.clear(); drawMail(); } }), el('div', { id: 'mlist' })),
      el('div', { id: 'mpane' })));
    drawMail();
    Gmail.opened();
  }
};

document.addEventListener('keydown', e => {
  if (App.view === 'mail' && !dialogOpen() && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a' && !(/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName) && document.activeElement.type !== 'checkbox')) { e.preventDefault(); return pickAll(true); }
  if (App.view !== 'mail' || dialogOpen() || e.ctrlKey || e.metaKey || e.altKey) return;
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) return;
  const list = mailList(), i = list.findIndex(x => x.id === MailUI.sel), m = list[i];
  const go = j => { const x = list[Math.max(0, Math.min(list.length - 1, j))]; if (x) { MailUI.sel = x.id; x.read = true; save(); drawMail(); Gmail.load(x); } };
  if (e.key === 'j') go(i + 1); else if (e.key === 'k') go(i < 0 ? 0 : i - 1);
  else if (e.key === 'c') { e.preventDefault(); composeMail(); }
  else if (e.key === '/') { e.preventDefault(); $('#msearch').focus(); }
  else if (m && e.key === 'e') mailDo(m, x => { x.folder = 'archive'; }, 'Archived');
  else if (m && (e.key === '#' || e.key === 'Delete')) mailDo(m, x => { x.folder = 'trash'; }, 'Moved to trash');
  else if (m && e.key === 's') mailDo(m, x => { x.starred = !x.starred; });
  else if (m && e.key === 'u') mailDo(m, x => { x.read = false; });
});
