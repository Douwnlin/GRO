// Tasks page, modelled on Todoist: sidebar (Today, Upcoming, Labels, Favorites, Projects),
// inline "Add task" forms, natural-language quick add, sub-tasks, sections, board layout, recurring dates,
// task detail with comments, Quick Add on the Q key. Same layout and behaviour; GRO keeps its own look.
const TaskUI = { view: 'upcoming', adding: null, collapsed: {}, addingLabel: false, addingProject: false, addingSection: false, fl: true, upDays: 30, q: '', focus: false };
const PCOL = { 1: 'var(--p1)', 2: 'var(--p2)', 3: 'var(--p3)', 4: 'var(--p4)' };
const PALETTE = ['#d1453b', '#eb8909', '#2a9d5c', '#246fe0', '#884dff', '#e05194', '#14aaf5'];
const REPEATS = [['', 'Does not repeat'], ['day', 'Every day'], ['weekday', 'Every weekday'], ['week', 'Every week'], ['month', 'Every month'], ['year', 'Every year']];
// reminders are set per task, in minutes before it starts; a task with a date but no time counts from 09:00
const REMINDS = [['', 'No reminder'], ['0', 'At the time'], ['5', '5 minutes before'], ['10', '10 minutes before'], ['30', '30 minutes before'], ['60', '1 hour before'], ['1440', '1 day before']];
const hasRemind = v => typeof v === 'number';
const remindText = v => (REMINDS.find(r => r[0] === String(v)) || ['', 'Reminder'])[1];
const remindSel = (v, cb) => sel(REMINDS, hasRemind(v) ? String(v) : '', { onchange: e => { const n = e.target.value === '' ? null : +e.target.value; if (n !== null) Remind.ask(); cb(n); } });

const kids = t => S.tasks.filter(x => x.parent === t.id);
const projOf = name => S.projects.find(p => p.name === name);
const wdShort = d => new Date(2024, 0, 7 + d).toLocaleDateString(LC(), { weekday: 'short' });   // 0 = Sunday
const wdLong = d => new Date(2024, 0, 7 + d).toLocaleDateString(LC(), { weekday: 'long' });
const wdInitial = d => [...wdShort(d).replace(/^周/, '')][0].toUpperCase();
const repeatText = r => !r ? '' : r.unit === 'weekday' ? 'every weekday' : r.wd ? 'every ' + r.wd.map(wdShort).join(', ') : r.n > 1 ? `every ${r.n} ${r.unit}s` : 'every ' + r.unit;
const dueText = t => { const di = dueInfo(t.due); return di ? di.label + (t.time ? ' ' + t.time : '') : ''; };
const byOrder = (a, b) => a.priority - b.priority || (a.time || '99').localeCompare(b.time || '99') || a.created - b.created;
const dayHead = d => { const dt = new Date(d + 'T00:00'), di = dueInfo(d);
  return dt.toLocaleDateString(LC(), { day: 'numeric', month: 'short' }) + ' · ' + (di.label === 'Today' || di.label === 'Tomorrow' || di.label === 'Yesterday' ? di.label + ' · ' : '') + dt.toLocaleDateString(LC(), { weekday: 'long' }); };

function ensureProject(name) {
  if (!name) return '';
  let p = projOf(name) || S.projects.find(x => x.name.toLowerCase() === name.toLowerCase());
  if (!p) { p = { id: uid(), name, color: PALETTE[S.projects.length % PALETTE.length], sections: [] }; S.projects.push(p); }
  return p.name;
}
// Labels have a colour and live in S.labels; any label used on a task is added automatically.
function ensureLabel(name, color) {
  let l = S.labels.find(x => x.name === name);
  if (!l) { l = { name, color: color || PALETTE[S.labels.length % PALETTE.length] }; S.labels.push(l); }
  return l;
}
const allLabels = () => { S.tasks.forEach(t => t.labels.forEach(n => ensureLabel(n))); return S.labels; };
const labelColor = n => (S.labels.find(l => l.name === n) || {}).color || 'var(--accent)';
function createTask(f) {
  (f.labels || []).forEach(n => ensureLabel(n));
  const t = { id: uid(), title: f.title, desc: f.desc || '', due: f.due || '', time: f.time || '', repeat: f.repeat || null, remind: hasRemind(f.remind) ? f.remind : null, deadline: '', priority: f.priority || 4,
    project: ensureProject(f.project) || '', section: f.section || '', parent: f.parent || '', labels: f.labels || [], comments: [], mins: f.mins || 30, done: false, created: Date.now() };
  S.tasks.push(t); return t;
}
function addTaskFromText(text, defaults = {}) {
  const p = Parse.parseQuick(text); if (!p.title) return null;
  return createTask({ ...defaults, title: p.title, due: p.due || defaults.due, time: p.time, repeat: p.repeat, priority: p.priority < 4 ? p.priority : defaults.priority,
    project: p.project || defaults.project, labels: p.labels, mins: p.mins });
}
function toggleTask(t) {
  if (!t.done && t.repeat && t.due) {
    const old = t.due; t.due = Parse.nextDue(t.due, t.repeat); commit();
    toast('Next: ' + dueText(t), 'Undo', () => { t.due = old; commit(); }); return;
  }
  t.done = !t.done; t.doneAt = t.done ? Date.now() : 0;
  const ch = t.done ? kids(t).filter(k => !k.done) : [];
  ch.forEach(k => { k.done = true; k.doneAt = t.doneAt; });
  commit();
  if (t.done) toast('1 task completed', 'Undo', () => { t.done = false; ch.forEach(k => { k.done = false; }); commit(); });
}

// ---- popovers ----
function closePop() { if (closePop.cur) closePop.cur(); }
function popover(anchor, build) {
  closePop();
  const p = el('div', { class: 'pop' });
  const off = e => { if (!p.contains(e.target) && !anchor.contains(e.target)) close(); };
  const close = () => { p.remove(); document.removeEventListener('mousedown', off, true); closePop.cur = null; };
  p.append(build(close)); document.body.append(p);
  const r = anchor.getBoundingClientRect(), w = p.offsetWidth, h = p.offsetHeight;
  p.style.left = Math.max(8, Math.min(r.left, innerWidth - w - 8)) + 'px';
  p.style.top = (r.bottom + h + 8 > innerHeight ? Math.max(8, r.top - h - 4) : r.bottom + 4) + 'px';
  document.addEventListener('mousedown', off, true); closePop.cur = close;
}
function datePop(anchor, cur, cb) {
  popover(anchor, close => {
    const add = n => Parse.ymd(Parse.addDays(new Date(), n)), dow = new Date().getDay();
    const quick = (label, sub, v) => el('button', { class: 'pi', onclick: () => { cb({ due: v }); close(); } }, el('span', { class: 'grow' }, label), el('small', {}, sub));
    const wk = d => new Date(d + 'T00:00').toLocaleDateString(LC(), { weekday: 'short' });
    const nextMon = add(((8 - dow) % 7) || 7), sat = add((6 - dow + 7) % 7 || 7);
    const date = el('input', { type: 'date', value: cur.due || '', onchange: e => { cb({ due: e.target.value }); } });
    const time = el('input', { type: 'time', value: cur.time || '', onchange: e => cb({ time: e.target.value }) });
    const rep = sel(REPEATS, cur.repeat ? (cur.repeat.wd || cur.repeat.n > 1 ? '' : cur.repeat.unit) : '', { onchange: e => cb({ repeat: e.target.value ? { unit: e.target.value, n: 1 } : null }) });
    return el('div', { class: 'popin' },
      quick('Today', wk(add(0)), add(0)), quick('Tomorrow', wk(add(1)), add(1)), quick('This weekend', wk(sat), sat), quick('Next week', wk(nextMon), nextMon),
      quick('No date', '', ''), el('hr'), date, el('div', { class: 'row2' }, el('label', {}, 'Time', time), el('label', {}, 'Repeat', rep)));
  });
}
function priPop(anchor, cur, cb) {
  popover(anchor, close => el('div', { class: 'popin' }, [1, 2, 3, 4].map(n =>
    el('button', { class: 'pi' + (cur === n ? ' on' : ''), onclick: () => { cb(n); close(); } }, el('b', { style: `color:${PCOL[n]}` }, '⚑'), el('span', { class: 'grow' }, 'Priority ' + n)))));
}
function labelPop(anchor, cur, cb) {
  popover(anchor, close => {
    const all = allLabels().map(l => l.name).sort();
    const inp = el('input', { placeholder: 'Type a label, press Enter', onkeydown: e => { if (e.key === 'Enter' && inp.value.trim()) { const n = inp.value.trim().replace(/^@/, '').replace(/\s+/g, '_'); ensureLabel(n); cb([...new Set([...cur, n])]); close(); } } });
    return el('div', { class: 'popin' }, inp, all.map(l => el('button', { class: 'pi' + (cur.includes(l) ? ' on' : ''), onclick: () => { cb(cur.includes(l) ? cur.filter(x => x !== l) : [...cur, l]); close(); } }, el('i', { class: 'dot', style: `background:${labelColor(l)}` }), '@' + l)));
  });
  setTimeout(() => { const i = document.querySelector('.pop input'); if (i) i.focus(); });
}

// ---- add form (inline, board column, Quick Add and sub-task all use this) ----
function addForm(def, opts = {}) {
  const f = { due: def.due || '', time: '', repeat: null, remind: null, priority: def.priority || 4, labels: [], project: def.project || '' };
  const title = el('input', { class: 'af-title', placeholder: 'Task name', autocomplete: 'off' });
  const desc = el('textarea', { class: 'af-desc', rows: 1, placeholder: 'Description' });
  const chips = el('div', { class: 'af-chips' });
  const m = () => { const p = Parse.parseQuick(title.value); return { p, due: p.due || f.due, time: p.time || f.time, repeat: p.repeat || f.repeat,
    priority: p.priority < 4 ? p.priority : f.priority, labels: [...new Set([...f.labels, ...p.labels])], project: p.project || f.project }; };
  const submit = () => {
    const v = m(); if (!v.p.title) return;
    const t = createTask({ title: v.p.title, desc: desc.value.trim(), due: v.due, time: v.time, repeat: v.repeat, priority: v.priority, labels: v.labels, project: v.project,
      section: def.section, parent: def.parent, mins: v.p.mins, remind: f.remind });
    if (opts.after) opts.after(t);
  };
  const draw = () => {
    const v = m();
    const btn = (cls, txt, fn) => el('button', { class: 'chip ' + cls, type: 'button', onclick: e => fn(e.currentTarget) }, txt);
    const di = dueInfo(v.due);
    fill(chips,
      btn(di ? 'set ' + di.cls : '', '📅 ' + (di ? dueText(v) + (v.repeat ? ' ↻' : '') : 'Date'), b => datePop(b, v, patch => { Object.assign(f, patch); draw(); })),
      btn(hasRemind(f.remind) ? 'set' : '', hasRemind(f.remind) ? '🔔 ' + remindText(f.remind) : '🔔 Reminder', b => popover(b, close => el('div', { class: 'popin' }, REMINDS.map(([val, label]) =>
        el('button', { class: 'pi' + (String(f.remind ?? '') === val ? ' on' : ''), type: 'button', onclick: () => { f.remind = val === '' ? null : +val; if (val !== '') { Remind.ask(); if (!v.due) f.due = today(); } close(); draw(); } }, label))))),
      btn(v.priority < 4 ? 'set' : '', el('b', { style: `color:${PCOL[v.priority]}` }, '⚑'), b => priPop(b, v.priority, n => { f.priority = n; draw(); })),
      btn(v.labels.length ? 'set' : '', v.labels.length ? v.labels.map(l => '@' + l).join(' ') : '🏷 Labels', b => labelPop(b, v.labels, l => { f.labels = l; draw(); })));
    go.disabled = !v.p.title;
  };
  const projSel = sel([['', 'Inbox'], ...S.projects.map(p => [p.name, p.name])], def.project || '', { onchange: e => { f.project = e.target.value; } });
  if (def.parent || def.project !== undefined && opts.lockProject) projSel.disabled = true;
  const go = el('button', { class: 'primary', type: 'button', onclick: submit }, def.parent ? 'Add sub-task' : 'Add task');
  title.oninput = draw;
  title.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); submit(); } if (e.key === 'Escape' && opts.cancel) { e.stopPropagation(); opts.cancel(); } };
  const form = el('div', { class: 'af' + (opts.card ? ' card' : '') }, el('div', { class: 'af-box' }, title, desc, chips),
    el('div', { class: 'af-foot' }, def.parent ? el('span', { class: 'grow' }) : [projSel, el('span', { class: 'grow' })],
      opts.cancel ? el('button', { type: 'button', onclick: opts.cancel }, 'Cancel') : null, go));
  draw();
  setTimeout(() => { if (form.isConnected) title.focus(); });
  return form;
}
function addSlot(key, def, label = 'Add task') {
  if (TaskUI.adding === key) return addForm(def, { cancel: () => { TaskUI.adding = null; commit(); }, after: () => { TaskUI.focus = true; commit(); } });
  return el('button', { class: 'addlink', onclick: () => { TaskUI.adding = key; commit(); } }, el('i', {}, plus()), label);
}
function quickAddDialog(def = {}) {
  modal(close => el('div', { class: 'dlg-body qa' }, addForm(def, { cancel: close, after: t => { close(); commit(); toast('Added "' + t.title + '"'); } })));
}
document.addEventListener('keydown', e => {
  if (e.key !== 'q' || e.ctrlKey || e.metaKey || e.altKey || dialogOpen()) return;
  const a = document.activeElement; if (a && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable)) return;
  e.preventDefault(); quickAddDialog(TaskUI.view === 'today' ? { due: today() } : TaskUI.view.startsWith('project:') ? { project: TaskUI.view.slice(8) } : {});
});

// ---- rows ----
function taskRow(t, opts = {}) {
  const di = dueInfo(t.due), proj = projOf(t.project), ks = S.tasks.filter(k => k.parent === t.id), openKs = ks.filter(k => !k.done), col = TaskUI.collapsed[t.id];
  const hasKids = ks.length > 0;
  const row = el('div', { class: 'trow' + (t.done ? ' is-done' : '') + (opts.sub ? ' sub' : ''), draggable: !!opts.drag, ondragstart: e => { e.dataTransfer.setData('text/plain', t.id); } },
    hasKids && !opts.flat ? el('button', { class: 'twist' + (col ? ' shut' : ''), title: col ? 'Expand' : 'Collapse', onclick: e => { e.stopPropagation(); TaskUI.collapsed[t.id] = !col; commit(); } }, '›') : el('span', { class: 'twist ph0' }),
    el('button', { class: 'chk', style: `--c:${PCOL[t.priority]}`, title: t.done ? 'Mark as not done' : 'Complete', onclick: e => { e.stopPropagation(); toggleTask(t); } }, t.done ? '✓' : ''),
    el('div', { class: 'tmain', onclick: () => openTask(t.id) },
      el('div', { class: 'ttitle' }, t.title),
      t.desc && X('tasks', 'showDesc', true) ? el('div', { class: 'tdesc' }, t.desc.split('\n')[0]) : null,
      el('div', { class: 'tmeta' },
        di && !opts.hideDue ? el('span', { class: 'due ' + di.cls }, '📅 ' + dueText(t) + (t.repeat ? ' ↻' : '')) : null,
        hasRemind(t.remind) ? el('span', { title: remindText(t.remind) }, '🔔') : null,
        t.deadline ? el('span', { class: 'due ' + (t.deadline < today() ? 'overdue' : '') }, '⚑ ' + dueInfo(t.deadline).label) : null,
        X('tasks', 'showDuration', false) ? el('span', {}, '⏱ ' + fmtMins(t.mins || 30)) : null,
        hasKids ? el('span', {}, `☰ ${ks.length - openKs.length}/${ks.length}`) : null,
        t.comments && t.comments.length ? el('span', {}, '💬 ' + t.comments.length) : null,
        t.labels.map(l => el('span', { class: 'label', style: `color:${labelColor(l)}` }, '@' + l)))),
    !opts.hideProject ? el('span', { class: 'tproj' }, t.project || 'Inbox') : null);
  return el('div', { class: 'tgroup' }, row, hasKids && !col && !opts.flat ? ks.filter(k => !k.done || t.done).sort(byOrder).map(k => taskRow(k, { ...opts, sub: true, hideProject: true })) : null);
}
const topLevel = list => list.filter(t => !t.parent || !list.some(x => x.id === t.parent));

const UP_MAX = 3650; // Upcoming keeps loading days as you scroll, up to ten years ahead
// ---- view definitions ----
function viewData(view) {
  const t0 = today(), open = S.tasks.filter(t => !t.done);
  const loose = open.filter(t => !t.project);   // a project's tasks are listed in the project only
  const overdue = { title: 'Overdue', cls: 'overdue', tasks: topLevel(loose.filter(t => t.due && t.due < t0)), reschedule: true };
  if (view === 'inbox') return { title: 'Inbox', sections: [{ key: 'top', tasks: topLevel(open.filter(t => !t.project)), def: {} }] };
  if (view === 'today') return { title: 'Today', sub: true, sections: [overdue, { key: 'top', title: dayHead(t0), tasks: topLevel(loose.filter(t => t.due === t0)), def: { due: t0 } }], hideDue: true };
  if (view === 'upcoming') {
    const N = Math.min(TaskUI.upDays, UP_MAX), days = [...Array(N)].map((_, i) => Parse.ymd(Parse.addDays(new Date(), i)));
    const later = [...new Set(loose.filter(t => t.due > days[N - 1]).map(t => t.due))].sort();
    return { title: 'Upcoming', sections: [overdue, ...[...days, ...later].map(d => ({ key: 'day:' + d, title: dayHead(d), tasks: topLevel(loose.filter(t => t.due === d)), def: { due: d }, hideEmpty: false }))], hideDue: true };
  }
  if (view === 'done') {
    const done = S.tasks.filter(t => t.done && t.doneAt && t.doneAt >= Date.now() - 7 * 864e5).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0)), g = {};
    done.forEach(t => { const k = t.doneAt ? new Date(t.doneAt).toLocaleDateString(LC(), { weekday: 'long', day: 'numeric', month: 'short' }) : 'Earlier'; (g[k] = g[k] || []).push(t); });
    return { title: 'Completed', noAdd: true, flatDone: true, sections: Object.entries(g).map(([title, tasks]) => ({ title, tasks })) };
  }
  if (view === 'search') {
    const q = TaskUI.q.toLowerCase();
    return { title: 'Search', search: true, noAdd: true, sections: [{ tasks: S.tasks.filter(t => !q || (t.title + ' ' + t.desc + ' ' + t.project + ' ' + t.labels.join(' ')).toLowerCase().includes(q)).sort((a, b) => b.created - a.created) }] };
  }
  if (view.startsWith('label:')) { const l = view.slice(6); return { title: '@' + l, sections: [{ tasks: open.filter(t => t.labels.includes(l)) }], noAdd: true }; }
  if (view.startsWith('filter:')) {
    const f = { p1: ['Priority 1', t => t.priority === 1], nodate: ['No date', t => !t.due], week: ['Next 7 days', t => t.due && t.due >= t0 && t.due <= Parse.ymd(Parse.addDays(new Date(), 7))] }[view.slice(7)];
    return { title: f[0], sections: [{ tasks: open.filter(f[1]) }], noAdd: true };
  }
  const name = view.slice(8), p = projOf(name), mine = open.filter(t => t.project === name);
  const secs = [{ key: 'top', tasks: topLevel(mine.filter(t => !t.section || !p.sections.includes(t.section))), def: { project: name } },
    ...p.sections.map(s => ({ key: 'sec:' + s, title: s, section: s, tasks: topLevel(mine.filter(t => t.section === s)), def: { project: name, section: s } }))];
  return { title: name, project: p, sections: secs, hideProject: true };
}

Views.tasks = {
  render(root) {
    const V = TaskUI.view;
    if (V.startsWith('project:') && !projOf(V.slice(8))) TaskUI.view = 'upcoming';
    const t0 = today(), open = S.tasks.filter(t => !t.done);
    const go = id => { TaskUI.view = id; TaskUI.adding = null; commit(); };
    // Projects and labels can be dragged into a new order; the order is saved.
    const dragProps = (kind, name) => ({
      draggable: true,
      ondragstart: e => { e.dataTransfer.setData('text/gro-order', kind + ':' + name); e.dataTransfer.effectAllowed = 'move'; e.currentTarget.classList.add('dragging'); },
      ondragend: e => e.currentTarget.classList.remove('dragging'),
      ondragover: e => { if (![...e.dataTransfer.types].includes('text/gro-order')) return; e.preventDefault(); const r = e.currentTarget.getBoundingClientRect(); const after = e.clientY > r.top + r.height / 2;
        e.currentTarget.classList.toggle('drop-after', after); e.currentTarget.classList.toggle('drop-before', !after); },
      ondragleave: e => e.currentTarget.classList.remove('drop-after', 'drop-before'),
      ondrop: e => {
        const [k, from] = (e.dataTransfer.getData('text/gro-order') || '').split(/:(.*)/s); if (k !== kind || from === name) return;
        e.preventDefault(); const r = e.currentTarget.getBoundingClientRect(), after = e.clientY > r.top + r.height / 2;
        const list = kind === 'project' ? S.projects : S.labels, moving = list.find(x => x.name === from); if (!moving) return;
        list.splice(list.indexOf(moving), 1); const at = list.findIndex(x => x.name === name); list.splice(after ? at + 1 : at, 0, moving); commit();
      } });
    const nav = (id, label, count, ic, dot, drag) => el('button', { class: 'snav' + (TaskUI.view === id ? ' on' : ''), onclick: () => go(id), ...(/^(project|label):/.test(id) ? { 'data-user': '1' } : {}), ...(drag ? dragProps(drag, label) : {}), ...(/^(project|label):/.test(id) ? { ondblclick: () => editList(id.split(':')[0], label) } : {}) },
      dot ? el('i', { class: 'dot', style: `background:${dot}` }) : (ic ? el('span', { class: 'sic' }, ic) : null), el('span', { class: 'grow' }, label), count ? el('small', {}, String(count)) : null);
    const labels = allLabels();
    const favs = S.projects.filter(p => p.fav);
    const side = el('aside', { class: 'side' },
      el('button', { class: 'snav addtask', onclick: () => quickAddDialog(TaskUI.view === 'today' ? { due: t0 } : TaskUI.view.startsWith('project:') ? { project: TaskUI.view.slice(8) } : {}) }, el('span', { class: 'plusc' }, plus()), 'Add task'),
      nav('search', 'Search', '', '🔍'),
      nav('today', 'Today', open.filter(t => t.due && t.due <= t0 && !t.parent && !t.project).length, '📅'),
      nav('upcoming', 'Upcoming', '', '🗓'),
      nav('done', 'Completed', '', '✔'),
      el('div', { class: 'sh' }, 'Labels', el('button', { class: 'ghost', title: 'Add label', onclick: () => { TaskUI.addingLabel = true; commit(); } }, plus())),
      labels.map(l => nav('label:' + l.name, l.name, open.filter(t => t.labels.includes(l.name)).length, '', l.color, 'label')),
      TaskUI.addingLabel ? labelForm() : null,
      favs.length ? [el('div', { class: 'sh' }, 'Favorites'), favs.map(p => nav('project:' + p.name, p.name, open.filter(t => t.project === p.name && !t.parent).length, ''))] : null,
      el('div', { class: 'sh' }, 'My Projects', el('button', { class: 'ghost', title: 'Add project', onclick: () => { TaskUI.addingProject = true; commit(); } }, plus())),
      S.projects.map(p => nav('project:' + p.name, p.name, open.filter(t => t.project === p.name && !t.parent).length, '', '', 'project')),
      TaskUI.addingProject ? el('input', { class: 'newproj', placeholder: 'Project name', onkeydown: e => {
        if (e.key === 'Enter' && e.target.value.trim()) { const n = ensureProject(e.target.value.trim()); TaskUI.view = 'project:' + n; TaskUI.addingProject = false; commit(); }
        if (e.key === 'Escape') { TaskUI.addingProject = false; commit(); }
      } }) : null);

    const v = viewData(TaskUI.view), p = v.project, board = p && p.layout === 'board';
    const total = v.sections.reduce((n, s) => n + s.tasks.filter(t => !t.done || v.flatDone || v.search).length, 0);
    const rowOpts = { hideProject: v.hideProject, hideDue: v.hideDue };
    const list = (tasks, o = {}) => v.search ? tasks.map(t => taskRow(t, { ...rowOpts, flat: true })) : tasks.sort(byOrder).map(t => taskRow(t, { ...rowOpts, ...o }));
    const search = v.search ? el('input', { class: 'quick', placeholder: 'Search all tasks', value: TaskUI.q, oninput: e => { TaskUI.q = e.target.value; App.render(); const i = $('.quick'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } } }) : null;

    const head = el('div', { class: 'ph' }, el('h1', {}, v.title),
      v.sub ? el('span', { class: 'count' }, '✓ ' + total + (total === 1 ? ' task' : ' tasks')) : null,
      el('span', { class: 'grow' }),
      TaskUI.view.startsWith('label:') ? (() => { const n = TaskUI.view.slice(6), l = ensureLabel(n); return [
        el('input', { type: 'color', title: 'Label colour', value: /^#/.test(l.color) ? l.color : '#4a5bd8', onchange: e => { l.color = e.target.value; commit(); } }),
        el('button', { class: 'ghost', title: 'Delete label', onclick: () => { S.labels = S.labels.filter(x => x.name !== n); S.tasks.forEach(t => { t.labels = t.labels.filter(x => x !== n); }); TaskUI.view = 'upcoming'; commit(); } }, '🗑')]; })() : null,
      p ? [el('button', { class: 'ghost star' + (p.fav ? ' on' : ''), title: p.fav ? 'Remove from favorites' : 'Add to favorites', onclick: () => { p.fav = !p.fav; commit(); } }, p.fav ? '★' : '☆'),
        el('div', { class: 'seg' }, ['list', 'board'].map(l => el('button', { class: (p.layout || 'list') === l ? 'on' : '', onclick: () => { p.layout = l; commit(); } }, l === 'list' ? '☰ List' : '▥ Board'))),
        el('button', { class: 'ghost', title: 'Delete project', onclick: () => {
          S.projects = S.projects.filter(x => x !== p); S.tasks.forEach(t => { if (t.project === p.name) { t.project = ''; t.section = ''; } });
          toast('Project removed. Its tasks are kept, without a project.'); TaskUI.view = 'upcoming'; commit();
        } }, '🗑')] : null,
      TaskUI.view === 'done' && total ? el('button', { onclick: () => { S.tasks = S.tasks.filter(t => !t.done); commit(); } }, 'Clear completed') : null);

    let body;
    if (board) {
      const cols = [{ title: 'No section', section: '' }, ...p.sections.map(s => ({ title: s, section: s }))];
      body = el('div', { class: 'board' }, cols.map(c => {
        const ts = topLevel(open.filter(t => t.project === p.name && (c.section ? t.section === c.section : !t.section || !p.sections.includes(t.section))));
        return el('div', { class: 'bcol', ondragover: e => { e.preventDefault(); e.currentTarget.classList.add('over'); }, ondragleave: e => e.currentTarget.classList.remove('over'),
          ondrop: e => { e.preventDefault(); const t = S.tasks.find(x => x.id === e.dataTransfer.getData('text/plain')); if (t) { t.section = c.section; commit(); } } },
          el('h3', {}, c.title, el('small', {}, String(ts.length))),
          list(ts, { drag: true, hideProject: true, card: true }),
          addSlot('sec:' + c.section, { project: p.name, section: c.section }));
      }), el('div', { class: 'bcol ghostcol' }, TaskUI.addingSection ? sectionInput(p) : el('button', { class: 'addlink', onclick: () => { TaskUI.addingSection = true; commit(); } }, el('i', {}, plus()), 'Add section')));
    } else {
      body = el('div', { class: 'tlist' }, search,
        v.sections.map((s, i) => {
          const shown = s.tasks.filter(t => v.flatDone || v.search || !t.done);
          if (!shown.length && s.cls) return null;
          const isSec = !!s.section;
          return el('section', { class: 'tsec' },
            s.title ? el('h3', { class: s.cls || '' }, isSec ? el('button', { class: 'twist' + (TaskUI.collapsed['s:' + s.title] ? ' shut' : ''), onclick: () => { TaskUI.collapsed['s:' + s.title] = !TaskUI.collapsed['s:' + s.title]; commit(); } }, '›') : null,
              s.title, el('small', {}, String(shown.length)), el('span', { class: 'grow' }),
              s.reschedule ? el('button', { class: 'ghost', onclick: () => { shown.forEach(t => { t.due = t0; }); toast('Rescheduled to today'); commit(); } }, 'Reschedule') : null,
              isSec ? el('button', { class: 'ghost x', title: 'Delete section', onclick: () => { p.sections = p.sections.filter(x => x !== s.section); S.tasks.forEach(t => { if (t.project === p.name && t.section === s.section) t.section = ''; }); commit(); } }, '✕') : null) : null,
            isSec && TaskUI.collapsed['s:' + s.title] ? null : [list(shown, { hideDue: v.hideDue && !s.cls }), v.noAdd || s.reschedule ? null : addSlot(s.key, s.def || {})]);
        }),
        p ? (TaskUI.addingSection ? sectionInput(p) : el('button', { class: 'addsec', onclick: () => { TaskUI.addingSection = true; commit(); } }, el('span', {}, 'Add section'))) : null,
        !total && !v.noAdd && !p ? el('p', { class: 'empty big' }, TaskUI.view === 'today' ? '🎉 You are all done for today.' : 'Nothing here yet.') : null,
        !total && (v.noAdd) ? el('p', { class: 'empty' }, TaskUI.view === 'done' ? 'Nothing completed yet.' : v.search ? (TaskUI.q ? 'No matches.' : 'No tasks yet.') : 'No tasks.') : null);
    }
    root.replaceChildren(el('div', { class: 'tasks' }, side, el('div', { class: 'tmain-col' + (board ? ' wide' : '') }, head, p && p.desc ? el('p', { class: 'projdesc', 'data-user': '' }, p.desc) : null, body)));
    if (TaskUI.view === 'upcoming' && TaskUI.upDays < UP_MAX && window.IntersectionObserver) {
      const end = el('div', { class: 'upend' }); $('.tlist').append(end);
      const io = new IntersectionObserver(es => { if (es.some(x => x.isIntersecting)) { io.disconnect(); TaskUI.upDays = Math.min(UP_MAX, TaskUI.upDays + 30); App.render(); } }, { rootMargin: '600px' });
      io.observe(end);
    }
    if (TaskUI.focus) { TaskUI.focus = false; const i = $('.af-title'); if (i) i.focus(); }
    
  }
};
function labelForm() {
  const color = el('input', { type: 'color', value: PALETTE[S.labels.length % PALETTE.length] });
  const i = el('input', { type: 'text', class: 'nm', placeholder: 'Label name', onkeydown: e => {
    if (e.key === 'Enter' && i.value.trim()) { const n = i.value.trim().replace(/^@/, '').replace(/\s+/g, '_'); ensureLabel(n, color.value).color = color.value; TaskUI.addingLabel = false; TaskUI.view = 'label:' + n; commit(); }
    if (e.key === 'Escape') { TaskUI.addingLabel = false; commit(); }
  } });
  setTimeout(() => i.focus());
  return el('div', { class: 'lbl-new' }, color, i);
}
function sectionInput(p) {
  const i = el('input', { class: 'newsec', placeholder: 'Name this section', onkeydown: e => {
    if (e.key === 'Enter' && i.value.trim()) { const n = i.value.trim(); if (!p.sections.includes(n)) p.sections.push(n); TaskUI.addingSection = false; commit(); }
    if (e.key === 'Escape') { TaskUI.addingSection = false; commit(); }
  } });
  setTimeout(() => i.focus());
  return i;
}

// ---- task detail ----
function openTask(id) {
  const t = S.tasks.find(x => x.id === id); if (!t) return;
  const d = $('#dlg'); d.classList.add('task-open');
  modal(close => {
    const box = el('div', { class: 'td' });
    let addingSub = false;
    // Duration and time drive the block on the Calendar: planned blocks are resized to match straight away.
    const patch = (o, redraw = true) => {
      Object.assign(t, o);
      if ('mins' in o) S.blocks.forEach(b => { if (b.taskId === t.id) b.end = Math.min(1440, b.start + t.mins); });
      commit(); if (redraw) draw();
    };
    const draw = () => {
      const ks = kids(t), parent = S.tasks.find(x => x.id === t.parent);
      const title = el('input', { class: 'dlg-title', value: t.title, onchange: e => { if (e.target.value.trim()) patch({ title: e.target.value.trim() }, false); } });
      const desc = el('textarea', { rows: 3, placeholder: 'Description', value: t.desc, onchange: e => patch({ desc: e.target.value }, false) });
      const cmt = el('textarea', { rows: 2, placeholder: 'Comment' });
      const field = (label, ctl) => el('div', { class: 'fld' }, el('small', {}, label), ctl);
      const dateBtn = el('button', { class: 'fbtn', onclick: e => datePop(e.currentTarget, t, o => patch(o)) }, t.due ? '📅 ' + dueText(t) + (t.repeat ? ' · ' + repeatText(t.repeat) : '') : '📅 No date');
      const priBtn = el('button', { class: 'fbtn', onclick: e => priPop(e.currentTarget, t.priority, n => patch({ priority: n })) }, el('b', { style: `color:${PCOL[t.priority]}` }, '⚑'), ' Priority ' + t.priority);
      const labBtn = el('button', { class: 'fbtn', onclick: e => labelPop(e.currentTarget, t.labels, l => patch({ labels: l })) }, t.labels.length ? t.labels.map(l => '@' + l).join(' ') : '🏷 Labels');
      const proj = sel([['', 'Inbox'], ...S.projects.map(p => [p.name, p.name])], t.project, { onchange: e => { patch({ project: e.target.value, section: '' }); kids(t).forEach(k => { k.project = t.project; k.section = ''; }); save(); } });
      fill(box,
        el('div', { class: 'td-main' },
          parent ? el('div', { class: 'crumb' }, el('a', { onclick: () => { close(); openTask(parent.id); } }, '← ' + parent.title)) : null,
          el('div', { class: 'td-head' }, el('button', { class: 'chk', style: `--c:${PCOL[t.priority]}`, onclick: () => { toggleTask(t); draw(); } }, t.done ? '✓' : ''), title),
          desc,
          el('h4', {}, 'Sub-tasks ', el('small', {}, ks.length ? `${ks.filter(k => k.done).length}/${ks.length}` : '')),
          ks.sort(byOrder).map(k => el('div', { class: 'trow sub' + (k.done ? ' is-done' : '') },
            el('button', { class: 'chk', style: `--c:${PCOL[k.priority]}`, onclick: () => { toggleTask(k); draw(); } }, k.done ? '✓' : ''),
            el('div', { class: 'tmain', onclick: () => { close(); openTask(k.id); } }, el('div', { class: 'ttitle' }, k.title), k.due ? el('div', { class: 'tmeta' }, el('span', { class: 'due ' + dueInfo(k.due).cls }, '📅 ' + dueText(k)))  : null))),
          addingSub ? addForm({ parent: t.id, project: t.project, section: t.section }, { cancel: () => { addingSub = false; draw(); }, after: () => { draw(); } })
            : el('button', { class: 'addlink', onclick: () => { addingSub = true; draw(); } }, el('i', {}, plus()), 'Add sub-task'),
          el('h4', {}, 'Comments ', el('small', {}, t.comments.length ? String(t.comments.length) : '')),
          (t.comments || []).map(c => el('div', { class: 'cmt' }, el('small', {}, new Date(c.at).toLocaleString(LC(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })), el('div', {}, c.text))),
          cmt, el('div', { class: 'dlg-actions' }, el('button', { class: 'primary', onclick: () => { if (cmt.value.trim()) patch({ comments: [...t.comments, { text: cmt.value.trim(), at: Date.now() }] }); } }, 'Comment'))),
        el('aside', { class: 'td-side' },
          field('Project', proj), field('Date', dateBtn), field('Deadline', el('input', { type: 'date', value: t.deadline || '', onchange: e => patch({ deadline: e.target.value }, false) })),
          field('Duration (minutes)', el('input', { type: 'number', min: 5, step: 5, value: t.mins || 30, onchange: e => patch({ mins: Math.max(5, +e.target.value || 30) }) })),
          field('Repeat', el('div', {},
            sel(REPEATS, t.repeat ? t.repeat.unit : '', { onchange: e => patch(e.target.value ? { repeat: { unit: e.target.value, n: 1 }, due: t.due || today() } : { repeat: null }) }),
            t.repeat && t.repeat.unit === 'week' ? el('div', { class: 'rep-days' }, [1, 2, 3, 4, 5, 6, 0].map(wd => el('button', { type: 'button', title: wdLong(wd),
              class: (t.repeat.wd || []).includes(wd) ? 'on' : '', onclick: () => { const cur = t.repeat.wd || [], nx = cur.includes(wd) ? cur.filter(x => x !== wd) : [...cur, wd].sort(); patch({ repeat: nx.length ? { unit: 'week', n: 1, wd: nx } : { unit: 'week', n: 1 } }); } }, wdInitial(wd)))) : null,
            t.repeat ? el('small', { class: 'hint' }, 'Repeats ' + repeatText(t.repeat) + '. Shows on the Calendar on each of those days.') : null)),
          field('Time', el('input', { type: 'time', value: t.time || '', onchange: e => patch({ time: e.target.value, due: t.due || (e.target.value ? today() : '') }) })),
          t.time ? el('small', { class: 'hint' }, 'On the Calendar: ' + t.time + '–' + hhmm(Math.min(1440, toMin(t.time) + (t.mins || 30)))) : el('small', { class: 'hint' }, 'No time set: the Calendar plans this task into a free slot, using this duration.'),
          field('Reminder', remindSel(t.remind, n => patch({ remind: n, due: t.due || (n === null ? '' : today()) }))),
          hasRemind(t.remind) && !t.time ? el('small', { class: 'hint' }, 'No time set: reminds from 09:00.') : null,
          field('Priority', priBtn), field('Labels', labBtn),
          el('div', { class: 'grow' }),
          el('button', { class: 'danger', onclick: () => { const gone = new Set([t.id, ...kids(t).map(k => k.id)]); S.tasks = S.tasks.filter(x => !gone.has(x.id)); S.blocks = S.blocks.filter(b => !gone.has(b.taskId)); close(); commit(); toast('Task deleted'); } }, 'Delete task'),
          el('button', { onclick: close }, 'Close')));
    };
    draw();
    return box;
  }, () => { d.classList.remove('task-open'); closePop(); });
}
// A click anywhere outside the new project, label or section box cancels it.
document.addEventListener('click', e => {
  const open = [['addingProject', '.newproj'], ['addingLabel', '.lbl-new'], ['addingSection', '.newsec']].filter(([flag]) => TaskUI[flag]);
  if (!open.length) return;
  const t = e.target;
  // checked after the click has done its own work, so whatever was clicked still happens
  setTimeout(() => {
    const gone = open.filter(([flag, box]) => TaskUI[flag] && !t.closest(box));
    gone.forEach(([flag]) => { TaskUI[flag] = false; });
    if (gone.length) commit();
  });
}, true);
// Double-click a project or label in the sidebar to rename it, recolour it or delete it.
function editList(kind, name) {
  const project = kind === 'project', item = project ? projOf(name) : ensureLabel(name);
  if (!item) return;
  modal(close => {
    const input = el('input', { value: item.name, maxlength: 60, 'data-user': '' });
    let color = item.color;
    const swatches = el('div', { class: 'swatches', role: 'group', 'aria-label': 'Colour' }, [...new Set([item.color, ...PALETTE])].filter(c => /^#/.test(c)).map(c => el('button', {
      type: 'button', class: 'swatch' + (c === color ? ' on' : ''), title: c, 'aria-label': 'Colour ' + c, style: `--sw:${c}`,
      onclick: e => { color = c; [...swatches.children].forEach(x => x.classList.toggle('on', x === e.currentTarget)); } })));
    const err = el('p', { class: 'hint err' }), about = el('textarea', { rows: 4, maxlength: 8000, placeholder: 'Description', value: item.desc || '', 'data-user': '' });
    const done = view => { close(); TaskUI.view = view; commit(); };
    const submit = e => {
      e.preventDefault();
      let next = input.value.trim(); if (!project) next = next.replace(/^@/, '').replace(/\s+/g, '_');
      if (!next) return input.focus();
      const list = project ? S.projects : S.labels;
      if (list.some(x => x !== item && x.name.toLowerCase() === next.toLowerCase())) return (err.textContent = 'That name is already used.');
      const was = item.name, shown = TaskUI.view === kind + ':' + was;
      item.color = color; item.name = next; if (project) item.desc = about.value.trim();
      if (next !== was) S.tasks.forEach(t => { if (project) { if (t.project === was) t.project = next; } else t.labels = t.labels.map(l => l === was ? next : l); });
      done(shown ? kind + ':' + next : TaskUI.view);
    };
    const remove = () => {
      if (project) { S.projects = S.projects.filter(x => x !== item); S.tasks.forEach(t => { if (t.project === item.name) { t.project = ''; t.section = ''; } }); toast('Project removed. Its tasks are kept, without a project.'); }
      else { S.labels = S.labels.filter(x => x !== item); S.tasks.forEach(t => { t.labels = t.labels.filter(l => l !== item.name); }); }
      done(TaskUI.view === kind + ':' + item.name ? 'upcoming' : TaskUI.view);
    };
    setTimeout(() => { input.focus(); input.select(); }, 30);
    return el('form', { class: 'dlg-body', onsubmit: submit }, el('h2', {}, project ? 'Edit project' : 'Edit label'), input,
      project ? about : null,
      el('div', { class: 'mfield' }, el('span', {}, 'Colour'), swatches), err,
      el('div', { class: 'dlg-actions' },
        el('button', { type: 'button', class: 'ghost danger', onclick: remove }, project ? 'Delete project' : 'Delete label'),
        el('span', { class: 'grow' }), el('button', { type: 'button', onclick: close }, 'Cancel'), el('button', { class: 'primary', type: 'submit' }, 'Save')));
  });
}
