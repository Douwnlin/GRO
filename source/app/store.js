'use strict';
// Shared data + helpers. Every page reads and writes the same S object, which is how the pages talk to each other.
const KEY = 'myhub-v2';
const Views = {};
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

function el(tag, props, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k === 'style') n.style.cssText = v;
    else if (k.startsWith('on')) n[k] = v;
    else if (k in n && k !== 'list' && k !== 'form') n[k] = v;
    else n.setAttribute(k, v);
  }
  n.append(...kids.flat(Infinity).filter(x => x !== null && x !== undefined && x !== false));
  return n;
}
// replaceChildren that flattens arrays and skips null/false (the built-in one would print "null").
function fill(node, ...kids) {
  node.replaceChildren(...kids.flat(Infinity).filter(x => x !== null && x !== undefined && x !== false));
  return node;
}
// A drawn plus (two strokes around the exact middle of a square), so every + button is centred, unlike the text character.
function plus() {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'pl'); s.setAttribute('aria-hidden', 'true');
  s.innerHTML = '<path d="M12 5v14M5 12h14"/>';
  return s;
}
function sel(options, value, props) {
  const s = el('select', props, options.map(o => el('option', { value: o[0] }, o[1])));
  s.value = value;
  return s;
}

const pad2 = n => String(n).padStart(2, '0');
const today = () => Parse.ymd(new Date());
const nowMin = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
const hhmm = m => pad2(Math.floor(m / 60)) + ':' + pad2(m % 60);
const toMin = s => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };
const fmtMins = m => (m < 60 ? `${m}${du(2)}` : `${Math.floor(m / 60)}${du(1)}${m % 60 ? ' ' + (m % 60) + du(2) : ''}`);

function dueInfo(due) {
  if (!due) return null;
  const d = new Date(due + 'T00:00'), t0 = new Date(today() + 'T00:00');
  const diff = Math.round((d - t0) / 864e5);
  let label;
  if (diff === 0) label = 'Today';
  else if (diff === 1) label = 'Tomorrow';
  else if (diff === -1) label = 'Yesterday';
  else if (diff > 1 && diff < 7) label = d.toLocaleDateString(LC(), { weekday: 'long' });
  else label = d.toLocaleDateString(LC(), { day: 'numeric', month: 'short' });
  return { label, cls: diff < 0 ? 'overdue' : diff === 0 ? 'today' : diff === 1 ? 'soon' : '' };
}

// ---- data ----
const DEFAULTS = () => ({
  tasks: [], projects: [], events: [], blocks: [], planDate: '', dayStart: 540, dayEnd: 1080, includeUndated: false,
  notes: [], labels: [], anna: {}, calMode: 'day', wins: {}, lang: 'en', connectors: [], mail: null, money: { balance: 0, currency: 'EUR', items: [] }, track: { timers: [], routines: [], metrics: [] },
  look: { global: {}, pages: {}, extras: {} }
});
let S = DEFAULTS();
(function load() {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) {}
  if (!saved.tasks) { // bring over the first version's data
    try {
      const o = JSON.parse(localStorage.getItem('myhub-v1'));
      if (o) saved = { ...o, tasks: (o.tasks || []).map(t => ({ priority: t.priority === 1 ? 1 : 4, ...t, due: t.due || '' })) };
    } catch (e) {}
  }
  S = Object.assign(DEFAULTS(), saved);
  delete S.chat;
  // Fixed appointments were replaced by repeating timed tasks: bring old ones over as tasks.
  (S.events || []).forEach(e => S.tasks.push({ id: e.id || uid(), title: e.title, desc: '', due: e.date, time: hhmm(e.start), repeat: null, priority: 4, project: '', labels: [], mins: Math.max(5, e.end - e.start), done: e.date < Parse.ymd(new Date()), doneAt: 0, created: Date.now() }));
  S.events = [];
  // Notes: no archive any more; the trash keeps notes for 30 days only.
  S.notes.forEach(n => { n.archived = false; if (n.trashed && !n.trashedAt) n.trashedAt = Date.now(); });
  S.notes = S.notes.filter(n => !n.trashed || n.trashedAt > Date.now() - 30 * 864e5);
  S.labels = S.labels || [];
  S.track = Object.assign({ timers: [], routines: [], metrics: [] }, S.track);
  S.look = Object.assign({ global: {}, pages: {}, extras: {} }, S.look);
  S.tasks.forEach(t => { t.desc = t.desc || ''; t.project = t.project || ''; t.labels = t.labels || []; t.comments = t.comments || []; t.section = t.section || ''; t.parent = t.parent || ''; t.time = t.time || ''; t.deadline = t.deadline || ''; });
  S.projects.forEach(p => { p.sections = p.sections || []; });
})();
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} };
const commit = () => { save(); App.render(); };

// ---- small UI helpers ----
function toast(msg, label, fn) {
  const t = $('#toast');
  t.replaceChildren(msg, label ? el('button', { onclick: () => { fn(); t.hidden = true; } }, label) : '');
  t.hidden = false;
  // on Anna's page it sits just above her chat button, centred with it
  const bar = document.querySelector('.space .sbar'), r = bar && bar.getBoundingClientRect();
  Object.assign(t.style, r && r.width ? { left: r.left + r.width / 2 + 'px', bottom: innerHeight - r.top + 10 + 'px', width: 'max-content', maxWidth: Math.min(520, 2 * Math.min(r.left + r.width / 2, innerWidth - r.left - r.width / 2) - 16) + 'px' }
    : { left: '', bottom: '', width: '', maxWidth: '' });
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { t.hidden = true; }, 5000);
}
// Non-modal dialog plus our own backdrop, so the chat box and the highlighter stay usable on top of it.
function modal(build, onClose) {
  const d = $('#dlg'), scrim = $('#scrim');
  const close = () => { if (d.open) d.close(); };
  d.replaceChildren(build(close));
  if (d.cleanup) d.cleanup();   // a dialog opened from another one
  d.cleanup = onClose || null;
  // The close event of an earlier dialog can arrive after this one is already open: ignore it then.
  d.onclose = () => { if (d.open) return; scrim.hidden = true; d.replaceChildren(); const c = d.cleanup; d.cleanup = null; if (c) c(); };
  scrim.onclick = close; scrim.hidden = false;
  d.show();
}
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('#dlg').open) $('#dlg').close(); });
const dialogOpen = () => $('#dlg').open;
