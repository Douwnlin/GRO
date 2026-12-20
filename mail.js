// Mail page: Gmail-style, with extras. SAMPLE MODE: the messages live in this app only; no real email account is connected yet.
const MailUI = { folder: 'inbox', sel: null, q: '' };
const FOLDERS = [['inbox', 'Inbox'], ['starred', 'Starred'], ['snoozed', 'Snoozed'], ['sent', 'Sent'], ['archive', 'Archive'], ['trash', 'Trash']];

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
  } else if (MailUI.folder === 'starred') list = S.mail.filter(m => m.starred && m.folder !== 'trash');
  else list = S.mail.filter(m => m.folder === MailUI.folder);
  return list.sort((a, b) => new Date(b.date) - new Date(a.date));
}

function mailDo(m, fn, msg) {
  const list = mailList(), idx = list.indexOf(m), before = { folder: m.folder, starred: m.starred, read: m.read, snoozeUntil: m.snoozeUntil };
  fn(m);
  save();
  const after = mailList();
  if (after.indexOf(m) < 0) MailUI.sel = (after[Math.min(idx, after.length - 1)] || {}).id || null;
  drawMail();
  if (msg) toast(msg, 'Undo', () => { Object.assign(m, before); save(); drawMail(); });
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
  S.notes.push({ id: uid(), title: m.subject, body: m.body, items: null, color: '', pinned: false, archived: false, trashed: false, created: Date.now() });
  save(); toast('Saved as a note');
}
function composeMail(prefill = {}) {
  modal(close => {
    const to = el('input', { placeholder: 'To', value: prefill.to || '' });
    const subject = el('input', { placeholder: 'Subject', value: prefill.subject || '' });
    const body = el('textarea', { rows: 10, placeholder: 'Write your message…', value: prefill.body || '' });
    return el('div', { class: 'dlg-body' }, el('h2', {}, 'New message'), to, subject, body,
      el('p', { class: 'hint' }, 'Sample mode: sending only saves the message in Sent inside this app.'),
      el('div', { class: 'dlg-actions' }, el('span', { class: 'grow' }), el('button', { onclick: close }, 'Discard'),
        el('button', { class: 'primary', onclick: () => {
          if (!to.value.trim()) return toast('Add a recipient first.');
          S.mail.push({ id: uid(), from: 'Me', addr: 'me@example.com', to: to.value.trim(), subject: subject.value.trim() || '(no subject)', body: body.value, date: new Date().toISOString(), folder: 'sent', starred: false, read: true });
          save(); close(); MailUI.folder = 'sent'; MailUI.q = ''; commit(); toast('Saved to Sent (sample mode)');
        } }, 'Send')));
  });
}

function drawMail() {
  const root = $('.mail'); if (!root) return;
  App.renderNav();
  const list = mailList(), m = S.mail.find(x => x.id === MailUI.sel);
  fill($('#msides'), el('button', { class: 'primary wide', onclick: () => composeMail() }, '✎ Compose'),
    FOLDERS.map(([id, label]) => el('button', { class: 'snav' + (!MailUI.q && MailUI.folder === id ? ' on' : ''), onclick: () => { MailUI.folder = id; MailUI.q = ''; MailUI.sel = null; Views.mail.render($('.mail').parentNode); } },
      el('span', { class: 'grow' }, label), id === 'inbox' && unreadCount() ? el('small', {}, String(unreadCount())) : null)));
  fill($('#mlist'), 
    S.mail.some(x => x.sample) ? el('div', { class: 'sample' }, 'Sample inbox. No real email account is connected yet. ',
      el('button', { class: 'ghost', onclick: () => { S.mail = S.mail.filter(x => !x.sample); MailUI.sel = null; save(); drawMail(); } }, 'Clear samples')) : null,
    ...list.map(x => el('div', { class: 'mrow2' + (x.read ? '' : ' unread') + (x.id === MailUI.sel ? ' on' : ''), onclick: () => { MailUI.sel = x.id; x.read = true; save(); drawMail(); } },
      el('div', { class: 'avatar' }, (x.folder === 'sent' ? x.to : x.from)[0].toUpperCase()),
      el('div', { class: 'mbody' }, el('div', { class: 'mtop' }, el('span', { class: 'from' }, x.folder === 'sent' ? 'To: ' + x.to : x.from), el('small', {}, mailTime(x.date))),
        el('div', { class: 'msub' }, x.subject), X('mail', 'snippets', true) ? el('div', { class: 'msnip' }, x.body.replace(/\s+/g, ' ').slice(0, 90)) : null),
      el('button', { class: 'star' + (x.starred ? ' on' : ''), title: 'Star', onclick: e => { e.stopPropagation(); x.starred = !x.starred; save(); drawMail(); } }, x.starred ? '★' : '☆'))),
    !list.length ? el('p', { class: 'empty' }, MailUI.q ? 'No results.' : 'Nothing here.') : null);
  fill($('#mpane'), ...(m ? [
    el('div', { class: 'mtools' },
      el('button', { title: 'Archive (e)', onclick: () => mailDo(m, x => { x.folder = 'archive'; }, 'Archived') }, 'Archive'),
      el('button', { title: 'Delete (#)', onclick: () => mailDo(m, x => { x.folder = 'trash'; }, 'Moved to trash') }, 'Delete'),
      el('button', { title: 'Mark unread (u)', onclick: () => mailDo(m, x => { x.read = false; }) }, 'Unread'),
      menu('Snooze', [['Tomorrow 08:00', () => mailDo(m, x => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(8, 0, 0, 0); x.folder = 'snoozed'; x.snoozeUntil = d.toISOString(); }, 'Snoozed until tomorrow')],
        ['Next Monday 08:00', () => mailDo(m, x => { const d = new Date(); d.setDate(d.getDate() + ((8 - d.getDay()) % 7 || 7)); d.setHours(8, 0, 0, 0); x.folder = 'snoozed'; x.snoozeUntil = d.toISOString(); }, 'Snoozed until Monday')]]),
      el('span', { class: 'sep' }),
      menu('→ Task', [['For today', () => mailToTask(m, today())], ['For tomorrow', () => mailToTask(m, Parse.ymd(Parse.addDays(new Date(), 1)))], ['No date', () => mailToTask(m, '')]]),
      el('button', { onclick: () => mailToNote(m) }, '→ Note'),
      el('button', { onclick: () => composeMail({ to: m.addr, subject: 'Re: ' + m.subject.replace(/^Re: /, ''), body: '\n\n> ' + m.body.split('\n').join('\n> ') }) }, 'Reply')),
    el('h2', { class: 'msubject' }, m.subject),
    el('div', { class: 'mhead' }, el('b', {}, m.from), ` <${m.addr}> to ${m.to}`, el('small', {}, new Date(m.date).toLocaleString(LC(), { dateStyle: 'medium', timeStyle: 'short' }))),
    el('div', { class: 'mtext' }, m.body)
  ] : [el('p', { class: 'empty' }, 'Select a message to read it.')]));
}

Views.mail = {
  render(root) {
    root.replaceChildren(el('div', { class: 'mail' }, el('aside', { class: 'side', id: 'msides' }),
      el('div', { class: 'mlist-col' }, el('input', { class: 'search', id: 'msearch', placeholder: 'Search mail (try is:unread, from:anna)', value: MailUI.q, oninput: e => { MailUI.q = e.target.value; drawMail(); } }), el('div', { id: 'mlist' })),
      el('div', { id: 'mpane' })));
    drawMail();
  }
};

document.addEventListener('keydown', e => {
  if (App.view !== 'mail' || dialogOpen() || e.ctrlKey || e.metaKey || e.altKey) return;
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) return;
  const list = mailList(), i = list.findIndex(x => x.id === MailUI.sel), m = list[i];
  const go = j => { const x = list[Math.max(0, Math.min(list.length - 1, j))]; if (x) { MailUI.sel = x.id; x.read = true; save(); drawMail(); } };
  if (e.key === 'j') go(i + 1); else if (e.key === 'k') go(i < 0 ? 0 : i - 1);
  else if (e.key === 'c') { e.preventDefault(); composeMail(); }
  else if (e.key === '/') { e.preventDefault(); $('#msearch').focus(); }
  else if (m && e.key === 'e') mailDo(m, x => { x.folder = 'archive'; }, 'Archived');
  else if (m && (e.key === '#' || e.key === 'Delete')) mailDo(m, x => { x.folder = 'trash'; }, 'Moved to trash');
  else if (m && e.key === 's') mailDo(m, x => { x.starred = !x.starred; });
  else if (m && e.key === 'u') mailDo(m, x => { x.read = false; });
});
