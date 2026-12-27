// Daily backup at 23:00, kept on this device (14 days). If GRO is closed at 23:00, it is made the next time GRO opens.
// In the web app the copies are encrypted with the same key as the data.
(function () {
  'use strict';
  const BK = 'gro-backups', HOUR = 23, KEEP = 14;
  const popup = /^#win=/.test(location.hash);
  let busy = false;
  const read = () => { try { const l = JSON.parse(localStorage.getItem(BK)); return Array.isArray(l) ? l : []; } catch (e) { return []; } };
  const write = l => { while (l.length) { try { localStorage.setItem(BK, JSON.stringify(l)); return true; } catch (e) { l.pop(); } } return false; };
  // The most recent 23:00 that has passed.
  const due = () => { const d = new Date(); if (d.getHours() < HOUR) d.setDate(d.getDate() - 1); return Parse.ymd(d); };
  const len = k => (S[k] || []).length;
  const track = () => S.track || {};
  const hasData = () => ['tasks', 'notes', 'projects', 'labels', 'mailDirs', 'connectors'].some(len) || ['items', 'accounts', 'assets', 'goals'].some(k => ((S.money || {})[k] || []).length) ||
    ['timers', 'routines', 'metrics', 'dishes'].some(k => (track()[k] || []).length) || !!Object.keys(track().diary || {}).length;
  // Everything except this device's sync setup, window layout and API keys.
  function snapshot() {
    const c = JSON.parse(JSON.stringify(S)); delete c.sync; delete c.wins; delete c.calMode; delete c.gmailKeep; if (c.money) delete c.money.bank;
    (c.connectors || []).forEach(x => { x.key = ''; });
    if (c.anna && c.anna.llm) { delete c.anna.llm.key; delete c.anna.llm.saved; }
    if (c.anna) delete c.anna.bob;   // the key to BOB stays on this device
    if (c.photoAI) delete c.photoAI.key;
    return JSON.stringify(c);
  }
  async function make(kind) {
    if (!hasData()) return false;
    const text = snapshot(), counts = { tasks: len('tasks'), projects: len('projects'), labels: len('labels'), notes: len('notes') };
    const enc = !!window.GROVault, day = due();
    const rec = { id: uid(), kind: kind || 'daily', day, at: Date.now(), counts, enc, data: enc ? await window.GROVault.seal(text) : text };
    let list = read();
    // One daily copy per day, one manual copy per day, one copy from before the last restore.
    list = list.filter(x => !(x.kind === rec.kind && (rec.kind === 'before' || x.day === day)));
    list.unshift(rec);
    const daily = list.filter(x => x.kind === 'daily').slice(0, KEEP);
    return write(list.filter(x => x.kind !== 'daily' || daily.includes(x)));
  }
  async function check() {
    if (busy || popup || read().some(x => x.kind === 'daily' && x.day === due())) return;
    busy = true; try { await make('daily'); } catch (e) {} busy = false;
    if (typeof SetUI !== 'undefined' && SetUI.sub === 'backups' && App.view === 'settings' && !dialogOpen()) App.render();
  }
  async function load(rec) { return JSON.parse(rec.enc ? await window.GROVault.open(rec.data) : rec.data); }

  // Add back what is in the copy but missing now. Nothing that exists now is removed or overwritten.
  function addMissing(old) {
    const add = (mine, theirs, key) => { const have = new Set(mine.map(x => x[key])); (theirs || []).forEach(x => { if (!have.has(x[key])) mine.push(x); }); return mine; };
    const before = new Map((old.tasks || []).map(t => [t.id, t]));
    S.tasks.forEach(t => {
      const o = before.get(t.id); if (!o) return;
      if (!t.project && o.project) { t.project = o.project; t.section = o.section || ''; }
      if (!(t.labels || []).length && (o.labels || []).length) t.labels = [...o.labels];
    });
    add(S.tasks, old.tasks, 'id'); add(S.projects, old.projects, 'name'); add(S.labels, old.labels, 'name'); add(S.notes, old.notes, 'id');
    S.projects.forEach(p => { const o = (old.projects || []).find(x => x.name === p.name); p.sections = [...new Set([...(p.sections || []), ...((o && o.sections) || [])])]; });
    S.mailDirs = add(S.mailDirs || [], old.mailDirs, 'id');
    for (const who in old.mailPlaces || {}) S.mailPlaces = Object.assign(S.mailPlaces || {}, { [who]: Object.assign({}, old.mailPlaces[who], (S.mailPlaces || {})[who]) });
    S.connectors = add(S.connectors || [], old.connectors, 'id');
    ['items', 'accounts', 'tx', 'assets', 'goals'].forEach(k => { S.money[k] = add(S.money[k] || [], (old.money || {})[k], 'id'); });
    const t = old.track || {};
    ['timers', 'routines', 'metrics', 'dishes'].forEach(k => { if (t[k]) S.track[k] = add(S.track[k] || [], t[k], 'id'); });
    if (t.diary) S.track.diary = Object.assign({}, t.diary, S.track.diary);
  }
  // Make everything exactly as it was in the copy. API keys and the sync setup stay as they are here.
  function replace(old) {
    const keys = {}; (S.connectors || []).forEach(x => { keys[x.id] = x.key || ''; });
    const annaKey = S.anna && S.anna.llm && S.anna.llm.key, photoKey = S.photoAI && S.photoAI.key, bank = S.money && S.money.bank, bob = S.anna && S.anna.bob;
    S = Object.assign(DEFAULTS(), old, { sync: S.sync, wins: S.wins, calMode: S.calMode, gmailKeep: S.gmailKeep });
    (S.connectors || []).forEach(x => { x.key = keys[x.id] || ''; });
    if (annaKey) { S.anna = S.anna || {}; S.anna.llm = Object.assign({}, S.anna.llm, { key: annaKey }); }
    if (bob) { S.anna = S.anna || {}; S.anna.bob = bob; }
    if (photoKey) S.photoAI = Object.assign({}, S.photoAI, { key: photoKey });
    if (bank) S.money = Object.assign({}, S.money, { bank });
  }
  async function restore(rec, how) {
    let old; try { old = await load(rec); } catch (e) { toast('This backup cannot be opened.'); return; }
    await make('before');
    const lang = S.lang;
    if (how === 'replace') replace(old); else addMissing(old);
    save(); if (S.lang !== lang && typeof setLanguage === 'function') setLanguage(S.lang);
    applyLook(App.view); App.render(); toast('Backup restored.');
  }

  window.GROBackup = { list: read, make, restore, check, load };
  if (popup) return;
  check();
  setInterval(check, 30000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
})();

// ---- Settings > Backups ----
function backupPanel() {
  const B = window.GROBackup, list = B.list();
  const when = x => new Date(x.at).toLocaleString(LC(), { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const ask = rec => modal(close => el('div', { class: 'dlg-body' }, el('h2', {}, 'Restore backup'), el('p', { 'data-user': '1' }, when(rec)),
    el('p', { class: 'hint' }, 'Add missing brings back what was removed and keeps your newer changes. Replace all goes back to exactly this copy.'),
    el('div', { class: 'dlg-actions' }, el('button', { class: 'danger', onclick: () => { close(); B.restore(rec, 'replace'); } }, 'Replace all'),
      el('span', { class: 'grow' }), el('button', { onclick: close }, 'Cancel'),
      el('button', { class: 'primary', onclick: () => { close(); B.restore(rec, 'add'); } }, 'Add missing'))));
  const row = x => el('div', { class: 'bkrow' },
    el('div', { class: 'grow' }, el('b', { 'data-user': '1' }, when(x)), x.kind === 'before' ? el('small', {}, 'Before last restore') : x.kind === 'anna' ? el('small', {}, 'Before a big change by Anna') : x.kind === 'manual' ? el('small', {}, 'Made by you') : null,
      el('div', { class: 'bkcounts' }, [['Tasks', 'tasks'], ['Projects', 'projects'], ['Labels', 'labels'], ['Notes', 'notes']].map(([label, k]) => el('span', {}, el('span', {}, label), ' ', el('span', { 'data-user': '1' }, String(x.counts[k])))))),
    el('button', { onclick: () => ask(x) }, 'Restore'));
  return el('div', { class: 'sblock' },
    card('', el('div', { class: 'supd' }, el('div', { class: 'grow' }, el('b', {}, 'Every day at 23:00'), el('div', { class: 'hint' }, 'Kept on this device for 14 days. If GRO is closed then, the backup is made when you next open it.')),
      el('button', { class: 'primary', onclick: async () => { toast(await B.make('manual') ? 'Backup saved.' : 'There is nothing to back up yet.'); App.render(); } }, 'Back up now'))),
    card('', list.length ? list.map(row) : el('p', { class: 'hint' }, 'No backups yet.')));
}
if (!SUBPAGES.some(s => s[0] === 'backups')) SUBPAGES.splice(SUBPAGES.findIndex(s => s[0] === 'language') + 1, 0, ['backups', 'Backups']);
// Security sits directly under Backups.
{ const i = SUBPAGES.findIndex(s => s[0] === 'security'); if (i >= 0) { const [sec] = SUBPAGES.splice(i, 1); SUBPAGES.splice(SUBPAGES.findIndex(s => s[0] === 'backups') + 1, 0, sec); } }
