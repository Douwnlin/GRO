// What Anna can read and change in GRO. Reading follows the "may read" ticks. Changes follow the permission
// setting: ask first (default), make them and ask only before deleting, or only suggest. She can never send mail.
const Hands = (() => {
  const cut = (s, n) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, n);
  const need = (v, what) => { if (v === undefined || v === null || v === '') throw new Error(what + ' is missing'); return v; };
  const num = (v, what) => { const n = typeof v === 'boolean' || v === '' || v === null ? NaN : Number(String(v).replace(/^\s*[€$£]?\s*(-?\d+(?:\.\d+)?)\s*(?:[€$£%]|kcal|kg|ml|g|eur|euros?)?\s*$/i, '$1')); if (!isFinite(n)) throw new Error(what + ' must be a number'); return n; };
  const ymd = v => { if (v && !/^\d{4}-\d\d-\d\d$/.test(v)) throw new Error('date must be YYYY-MM-DD'); return v || ''; };
  const hm = v => { if (v && !/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) throw new Error('time must be HH:MM'); return v || ''; };
  const by = (list, id) => { const x = (list || []).find(i => i.id === id); if (!x) throw new Error('no item with that id'); return x; };
  const oneOf = (v, list, what) => { if (!list.includes(v)) throw new Error(what + ' must be one of ' + list.join(', ')); return v; };
  // every word of the search, in any order: models search with phrases that never appear word for word
  const has = (q, ...parts) => { const all = parts.join(' ').toLowerCase(); return String(q || '').toLowerCase().split(/\s+/).every(w => all.includes(w)); };
  // words that say where to look or what kind of thing is wanted, not what is in the email
  const FILLER = /^(the|a|an|at|of|on|in|to|for|from|about|and|or|my|me|is|email|e-mail|mail|mails|emails|message|inbox|folder|latest|newest|recent|new|last|unread|client|der|die|das|von|über|nachricht|posteingang)$/;
  // the emails that match most of the search come first; when nothing matches, the newest ones are offered instead
  function findMail(q) {
    const all = (S.mail || []).filter(m => m.folder !== 'trash').sort((a, b) => String(b.date).localeCompare(String(a.date)));
    if (!all.length) return { found: 0, note: 'There is no email on this device. Ask the person to open Mail and press Refresh, or Reconnect.' };
    const words = [...new Set(q.toLowerCase().split(/[^\p{L}\p{N}@.-]+/u).filter(w => w.length > 1 && !FILLER.test(w)))];
    const score = m => { const text = [m.subject, m.from, m.addr, m.body].join(' ').toLowerCase(); return words.filter(w => text.includes(w)).length; };
    const hits = all.map(m => [score(m), m]).filter(x => x[0]).sort((a, b) => b[0] - a[0]).map(x => x[1]);
    const list = (hits.length ? hits : all.filter(m => m.folder !== 'sent')).slice(0, 40);
    return list.map(m => ({ id: m.id, from: cut(m.from, 60), subject: cut(m.subject, 160), date: m.date, folder: m.folder, unread: m.read ? undefined : true, text: Brain.veil(cut(m.body, q ? 2000 : 300)),
      match: words.length && !hits.length ? 'nothing matched the search: these are the newest emails' : undefined }));
  }
  const see = () => Brain.options().see;

  // tasks by what the person calls them: "old", "done" or words from them; when nothing fits, all of them
  function findTasks(q) {
    const s = q.toLowerCase(), words = s.split(/[^\p{L}\p{N}]+/u).filter(w => w.length > 1 && !/^(the|all|my|me|of|on|in|to|for|and|or|tasks?|todos?|to-do|old|older|past|previous|overdue|done|completed|finished|open|delete|remove|change|rewrite|edit|update|calendar|aufgaben?|termine?|alte[nr]?|erledigt[en]*)$/.test(w));
    let list = S.tasks;
    if (/\b(old|older|past|previous|overdue|alte[nr]?)\b/.test(s)) list = list.filter(t => t.due && t.due < today());
    else if (/\b(done|completed|finished|erledigt[en]*)\b/.test(s)) list = list.filter(t => t.done);
    const hits = words.length ? list.filter(t => { const text = [t.title, t.desc, t.project, t.labels.join(' ')].join(' ').toLowerCase(); return words.some(w => text.includes(w)); }) : list;
    return hits.length || /\b(old|older|past|previous|overdue|done|completed|finished|alte[nr]?|erledigt[en]*)\b/.test(s) ? hits : S.tasks;
  }
  // ---- reading ----
  const AREA_OF = { tasks: 'plan', notes: 'notes', track: 'track', mail: 'mail', money: 'money' };
  function read(area, search) {
    if (area === 'settings') return { language: S.lang, look: S.look.global, pages: Object.keys(Views) };
    if (area === 'lists') return {
      projects: see().plan ? S.projects.map(p => ({ name: p.name, sections: p.sections })) : undefined, labels: see().plan ? S.labels.map(l => l.name) : undefined,
      mailFolders: see().mail ? (S.mailDirs || []).map(d => d.name) : undefined, deletedNotes: see().notes ? S.notes.filter(n => n.trashed).slice(0, 30).map(n => ({ id: n.id, title: cut(n.title || n.body, 80) })) : undefined,
      drinks: DRINKS.flatMap(c => c[2].map(d => d[0])), languages: LANGS.filter(l => l.pack).map(l => l.name), colours: PALETTE, noteColours: NCOLORS.filter(Boolean), paymentCategories: CATS };
    if (!AREA_OF[area]) throw new Error('unknown area');
    if (!see()[AREA_OF[area]]) return { blocked: 'The person has not allowed Anna to read this. It can be ticked in Anna settings.' };
    const q = cut(search, 100);
    if (area === 'tasks') return findTasks(q).slice().sort((a, b) => a.done - b.done || (a.due || '9999').localeCompare(b.due || '9999')).slice(0, 150)
      .map(t => ({ id: t.id, title: cut(t.title, 120), due: t.due || undefined, time: t.time || undefined, priority: t.priority, project: t.project || undefined, section: t.section || undefined, labels: t.labels.length ? t.labels : undefined, notes: cut(t.desc, 200) || undefined, repeats: t.repeat ? repeatText(t.repeat) : undefined, done: t.done || undefined }));
    if (area === 'notes') return S.notes.filter(n => !n.trashed && has(q, noteText(n))).sort((a, b) => b.created - a.created).slice(0, 60).map(n => ({ id: n.id, title: cut(n.title, 120), text: cut(n.items ? n.items.map(i => (i.done ? '[x] ' : '[ ] ') + i.t).join('; ') : n.body, q ? 3000 : 600) }));
    if (area === 'mail') return findMail(q);
    if (area === 'money') return { currency: S.money.currency, balance: S.money.balance, net_worth: wealthTotals().net,
      accounts: (S.money.accounts || []).map(a => ({ id: a.id, name: a.name, balance: a.balance, currency: a.currency })),
      assets: (S.money.assets || []).map(a => ({ id: a.id, name: a.name, group: a.group, value: a.value, currency: a.currency })),
      goals: (S.money.goals || []).map(g => ({ id: g.id, name: g.name, target: g.target })),
      payments: (S.money.tx || []).filter(t => has(q, t.name, t.cat, t.date)).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 80).map(t => ({ id: t.id, date: t.date, name: t.name, amount: t.amount, currency: t.currency, category: t.cat })), items: (S.money.items || []).filter(i => has(q, i.name, i.cat)).slice(0, 150).map(i => ({ id: i.id, kind: i.kind, name: i.name, amount: i.amount, day: i.day, every: i.every, month: i.every === 'year' ? i.month : undefined, category: i.cat || undefined })) };
    const T = TK(), days = Object.keys(T.diary || {}).sort().slice(-7);
    return {
      routines: T.routines.map(r => { const a = periodStart(Date.now(), r.period); return { id: r.id, name: r.name, done: countIn(r, a, periodNext(a, r.period)), target: r.target, period: r.period }; }),
      timers: T.timers.map(x => ({ id: x.id, name: x.name, days: Math.floor((Date.now() - x.start) / 86400000) })),
      measurements: T.metrics.map(m => ({ id: m.id, name: m.name, unit: m.unit, last: daily(m).slice(-10).map(p => ({ date: Parse.ymd(new Date(p.t)), value: p.v })) })),
      goals: goals(),
      diary: days.map(d => { const x = dayOf(d); return { date: d, water: x.water, food: x.food.map(f => ({ id: f.id, name: f.name, kcal: f.kcal, meal: f.meal })), exercise: x.ex.map(e => ({ id: e.id, name: e.name, kcal: e.kcal })) }; })
    };
  }

  // Emails with their whole text: one by id, or the newest matches of a search.
  async function readMail(search, id) {
    if (!see().mail) return { blocked: 'The person has not allowed Anna to read this. It can be ticked in Anna settings.' };
    const whole = async (m, max) => { const t = await Gmail.fullText(m); return { id: m.id, from: cut(m.from, 60), address: m.addr, subject: cut(m.subject, 160), date: m.date, folder: m.folder, text: Brain.veil(String(t.text || '')).slice(0, max), only_preview: t.preview ? 'Gmail is not connected right now, so this is only the preview.' : undefined }; };
    if (id) return whole(by(S.mail, id), 9000);
    const found = read('mail', search), out = [];
    if (!Array.isArray(found)) return found;
    for (let i = 0; i < found.length; i++) out.push(i < 3 ? Object.assign(await whole(by(S.mail, found[i].id), 2500), { match: found[i].match }) : found[i]);
    return out;
  }

  // ---- changes: each one checks its values, and returns how to undo it ----
  const restore = (list, item, at) => () => { if (!list().includes(item)) list().splice(at, 0, item); };
  const edit = (obj, patch) => { const old = {}; for (const k in patch) old[k] = obj[k]; Object.assign(obj, patch); return () => Object.assign(obj, old); };
  const pick = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
  const added = (list, item) => { list().push(item); return () => { const i = list().indexOf(item); if (i >= 0) list().splice(i, 1); }; };
  const removed = (list, id) => { const item = by(list(), id), i = list().indexOf(item); list().splice(i, 1); return restore(list, item, i); };
  let testing = false;   // while a change is only tried on a copy
  const tasks = () => S.tasks, notes = () => S.notes, money = () => (S.money.items = S.money.items || []);
  const mail = (id, patch) => { const m = by(S.mail, id), undo = edit(m, patch); if (testing) return undo; if (m.gmail) Gmail.changed(); return () => { undo(); if (m.gmail) Gmail.changed(); }; };
  const taskFields = a => pick({ title: a.title === undefined ? undefined : need(cut(a.title, 200), 'title'), due: a.due === undefined ? undefined : ymd(a.due), time: a.time === undefined ? undefined : hm(a.time),
    priority: a.priority === undefined ? undefined : Math.min(4, Math.max(1, num(a.priority, 'priority'))), desc: a.notes === undefined ? undefined : String(a.notes).slice(0, 8000), repeat: a.repeat === undefined ? undefined : repeatOf(a.repeat), mins: lengthOf(a),
    remind: a.remind === undefined ? undefined : remindOf(a.remind), deadline: a.deadline === undefined ? undefined : ymd(a.deadline),
    labels: a.labels === undefined ? undefined : [].concat(a.labels).join(',').split(',').map(x => cut(x, 30).replace(/^@/, '')).filter(Boolean).slice(0, 10) });
  // how long it takes, given as hours or minutes
  const lengthOf = a => { const m = a.mins !== undefined ? Number(a.mins) : a.hours !== undefined ? Number(a.hours) * 60 : NaN; return m > 0 ? Math.round(Math.min(720, Math.max(5, m))) : undefined; };
  // "every monday", "every 2 weeks", "daily"; an empty value stops the repeat
  function repeatOf(v) { const s = cut(v, 60).toLowerCase(); if (!s || s === 'none') return null; const r = Parse.parseQuick('x ' + s).repeat; if (!r) throw new Error('repeat must be like "every day", "every monday" or "every 2 weeks"'); return r; }
  const sectionIn = (project, name) => { const s = cut(name, 40), p = projOf(project); if (s && !p) throw new Error('a section needs a project'); if (s && !p.sections.includes(s)) p.sections.push(s); return s; };
  // a day in the food diary that holds this entry
  const inDiary = (key, id) => { const T = TK(); for (const d of Object.keys(T.diary || {})) { const list = dayEdit(d)[key]; if (list.some(x => x.id === id)) return { day: d, list, item: list.find(x => x.id === id) }; } throw new Error('no item with that id'); };
  const moneyFields = a => pick({ name: a.name === undefined ? undefined : need(cut(a.name, 80), 'name'), amount: a.amount === undefined ? undefined : Math.abs(num(a.amount, 'amount')), day: a.day === undefined ? undefined : Math.min(31, Math.max(1, num(a.day, 'day'))),
    every: a.every === undefined ? undefined : oneOf(a.every, ['month', 'year'], 'every'), month: a.month === undefined ? undefined : Math.min(12, Math.max(1, num(a.month, 'month'))), cat: a.category === undefined ? undefined : cut(a.category, 40) });
  // op: [label shown to the person, area, do it, needs a yes even in "make changes" mode]
  const OPS = {
    'task.add': ['Add task', 'plan', a => { const f = taskFields(a); need(f.title, 'title'); if (f.repeat && !f.due) f.due = today(); const t = createTask({ ...f, project: cut(a.project, 40) }); if (f.deadline) t.deadline = f.deadline; if (a.section) t.section = sectionIn(t.project, a.section); return () => { S.tasks = S.tasks.filter(x => x !== t); }; }],
    'task.update': ['Change task', 'plan', a => { const t = by(tasks(), a.id), f = taskFields(a); if (a.project !== undefined) f.project = cut(a.project, 40) ? ensureProject(cut(a.project, 40)) : ''; if (a.section !== undefined) f.section = sectionIn(f.project === undefined ? t.project : f.project, a.section); if (!Object.keys(f).length) throw new Error('nothing to change was given'); if (f.repeat && !(f.due || t.due)) f.due = today(); (f.labels || []).forEach(n => ensureLabel(n)); return edit(t, f); }],
    'task.done': ['Complete task', 'plan', a => { const t = by(tasks(), a.id), done = a.done !== false; if (done && t.repeat && t.due) return edit(t, { due: Parse.nextDue(t.due, t.repeat) }); return edit(t, { done, doneAt: done ? Date.now() : 0 }); }],
    'task.delete': ['Delete task', 'plan', a => removed(tasks, a.id), true],
    'note.add': ['Add note', 'notes', a => { need(a.text || a.title, 'text'); return added(notes, { id: uid(), title: cut(a.title, 200), body: a.checklist ? '' : String(a.text || '').slice(0, 10000), items: a.checklist ? listItems(a.text, []) : null, color: '', pinned: false, trashed: false, created: Date.now() }); }],
    'note.update': ['Change note', 'notes', a => { const n = by(notes(), a.id); const patch = pick({ title: a.title === undefined ? undefined : cut(a.title, 200), color: a.color === undefined ? undefined : colourOf(a.color === 'none' ? '' : a.color, NCOLORS), pinned: typeof a.pinned === 'boolean' ? a.pinned : undefined });
      if (a.text !== undefined && n.items) patch.items = listItems(a.text, n.items); else if (a.text !== undefined) patch.body = String(a.text).slice(0, 10000);
      return edit(n, patch); }, true],
    'note.delete': ['Delete note', 'notes', a => edit(by(notes(), a.id), { trashed: true, trashedAt: Date.now() }), true],
    'money.add': ['Add money item', 'money', a => { const f = moneyFields(a); need(f.name, 'name'); need(f.amount, 'amount'); return added(money, { id: uid(), kind: oneOf(a.kind, ['in', 'out'], 'kind'), day: 1, every: 'month', month: new Date().getMonth() + 1, cat: '', ...f }); }],
    'money.update': ['Change money item', 'money', a => edit(by(money(), a.id), moneyFields(a)), true],
    'money.delete': ['Delete money item', 'money', a => removed(money, a.id), true],
    'money.balance': ['Set balance', 'money', a => { if ((S.money.accounts || []).length) throw new Error('The balance comes from the accounts. Change it under Money, Accounts.'); return edit(S.money, { balance: num(a.amount, 'amount') }); }, true],
    'routine.add': ['Add routine', 'track', a => added(() => TK().routines, { id: uid(), name: need(cut(a.name, 80), 'name'), target: Math.max(1, num(a.target || 1, 'target')), period: oneOf(a.period || 'week', ['day', 'week', 'month'], 'period'), logs: [] })],
    'routine.log': ['Count routine', 'track', a => { const r = by(TK().routines, a.id), at = Date.now(); r.logs.push(at); return () => { const i = r.logs.indexOf(at); if (i >= 0) r.logs.splice(i, 1); }; }],
    'routine.delete': ['Delete routine', 'track', a => removed(() => TK().routines, a.id), true],
    'timer.add': ['Add timer', 'track', a => added(() => TK().timers, { id: uid(), name: need(cut(a.name, 80), 'name'), start: Date.now(), history: [] })],
    'timer.reset': ['Reset timer', 'track', a => { const t = by(TK().timers, a.id); return edit(t, { start: Date.now(), history: [...(t.history || []), { start: t.start, end: Date.now() }] }); }, true],
    'timer.delete': ['Delete timer', 'track', a => removed(() => TK().timers, a.id), true],
    'measure.log': ['Log measurement', 'track', a => { const m = by(TK().metrics, a.id); return added(() => m.entries, { t: Date.now(), v: num(a.value, 'value') }); }],
    'food.add': ['Add food', 'track', a => { const D = dayEdit(today()), k = Math.max(0, num(a.kcal, 'kcal')); return added(() => D.food, { id: uid(), meal: oneOf(a.meal || 's', ['b', 'l', 'd', 's'], 'meal'), name: need(cut(a.name, 80), 'name'), src: 'ai', g: 100, qty: 1, kcal: k, p: null, c: null, f: null, n: { kcal: k } }); }],
    'water.add': ['Add water', 'track', a => { const D = dayEdit(today()), n = Math.max(-10, Math.min(10, num(a.glasses || 1, 'glasses'))); const old = D.water; D.water = Math.max(0, old + n); return () => { D.water = old; }; }],
    'mail.read': ['Mark as read', 'mail', a => mail(a.id, { read: true })],
    'mail.star': ['Star email', 'mail', a => mail(a.id, { starred: true })],
    'mail.archive': ['Archive email', 'mail', a => mail(a.id, { folder: 'archive' }), true],
    'mail.trash': ['Delete email', 'mail', a => mail(a.id, { folder: 'trash' }), true],
    'mail.move': ['Move email', 'mail', a => { const want = cut(a.folder, 60).toLowerCase(), dirs = S.mailDirs || []; if (want === 'inbox' || want === 'archive') return mail(a.id, { folder: want, dir: '' }); const d = dirs.find(x => x.name.toLowerCase() === want); if (!d) throw new Error('no folder with that name. Folders: ' + (dirs.map(x => x.name).join(', ') || 'none yet')); return mail(a.id, { folder: 'filed', dir: d.id }); }, true],
    'food.update': ['Change food', 'track', a => edit(inDiary('food', a.id).item, pick({ name: a.name === undefined ? undefined : need(cut(a.name, 80), 'name'), kcal: a.kcal === undefined ? undefined : Math.max(0, num(a.kcal, 'kcal')), meal: a.meal === undefined ? undefined : oneOf(a.meal, ['b', 'l', 'd', 's'], 'meal') })), true, a => [inDiary('food', a.id).item.name, a.name && cut(a.name, 80), a.meal && mealWord(a.meal), a.kcal === undefined ? '' : a.kcal + ' kcal'].filter(Boolean).join(' · ')],
    'food.delete': ['Delete food', 'track', a => { const f = inDiary('food', a.id); return removed(() => f.list, a.id); }, true],
    'exercise.add': ['Add exercise', 'track', a => { const D = dayEdit(today()); return added(() => D.ex, { id: uid(), name: need(cut(a.name, 80), 'name'), kcal: Math.max(0, num(a.kcal, 'kcal')) }); }],
    'exercise.delete': ['Delete exercise', 'track', a => { const f = inDiary('ex', a.id); return removed(() => f.list, a.id); }, true],
    'bob.start': ['Give BOB a job', '', a => Bob.begin(a)],
    'bob.stop': ['Stop BOB', '', () => { Bob.halt(); return () => toast('Only you can start BOB again, on his planet'); }],
    'look.set': ['Change appearance', '', a => { const key = oneOf(a.key, [...Object.keys(LOOK_OPTIONS), 'accent'], 'key');
      const value = key === 'accent' ? oneOf(a.value, ACCENTS.map(x => x[0]), 'accent') : oneOf(a.value, LOOK_OPTIONS[key][1].map(x => x[0]), key);
      const old = S.look.global[key]; S.look.global[key] = value; return () => { if (old === undefined) delete S.look.global[key]; else S.look.global[key] = old; }; }]
  };

  // ---- the rest of the app: lists, projects, folders, note details, money, tracking, safe settings ----
  // a checklist stays a checklist: one line per item, and an item keeps its tick unless the line says otherwise
  function listItems(text, old) {
    const left = old.slice();
    return String(text || '').slice(0, 10000).split('\n').map(line => {
      const m = /^\s*(?:[-*]\s*)?(?:\[( |x|X)?\])?\s*(.*)$/.exec(line), t = m[2].trim(); if (!t) return null;
      const i = left.findIndex(x => x.t.trim().toLowerCase() === t.toLowerCase()), was = i < 0 ? null : left.splice(i, 1)[0];
      return { t, done: m[1] !== undefined ? m[1].toLowerCase() === 'x' : !!(was && was.done) };
    }).filter(Boolean);
  }
  function remindOf(v) {
    if (v === null || v === '' || v === 'none') return null;
    const n = Number(v), ok = REMINDS.filter(r => r[0] !== '').map(r => +r[0]); if (!ok.includes(n)) throw new Error('remind is minutes before, one of ' + ok.join(', ') + '. To be reminded days before, add a task of its own on that earlier day');
    if (!testing) Remind.ask(); return n;
  }
  const named = (list, name, what) => { const want = cut(name, 60).toLowerCase(), x = list.find(i => i.name.toLowerCase() === want || i.id === name); if (!x) throw new Error('no ' + what + ' with that name. There are: ' + (list.map(i => i.name).join(', ') || 'none yet')); return x; };
  const fresh = (list, name) => { const n = need(cut(name, 40), 'name'); if (list.some(x => x.name.toLowerCase() === n.toLowerCase())) throw new Error('that name is already used'); return n; };
  const colourOf = (v, list) => { if (v === undefined) return undefined; const c = String(v || '').toLowerCase(); if (c && !list.includes(c)) throw new Error('colour must be one of ' + list.filter(Boolean).join(', ')); return c; };
  // several edits made as one change, undone together and in reverse
  const many = undos => () => undos.slice().reverse().forEach(u => u());
  const gone = (get, set, item) => { const i = get().indexOf(item); set(get().filter(x => x !== item)); return () => { if (!get().includes(item)) { const l = get().slice(); l.splice(i, 0, item); set(l); } }; };
  const projects = () => S.projects, labels = () => S.labels;
  const money2 = v => Math.round(v * 100) / 100;
  const cur = v => { const c = String(v || S.money.currency || 'EUR').toUpperCase(); return oneOf(c, ['EUR', 'GBP', 'USD', 'CHF'], 'currency'); };
  // money changes also move the total at the top of the page, both ways
  const settled = undo => { syncBalance(); return () => { undo(); syncBalance(); }; };
  const account = a => named(MD().accounts, a.account !== undefined ? a.account : a.id !== undefined ? a.id : a.name, 'account');
  const asset = a => named(MD().assets, a.id !== undefined ? a.id : a.name, 'asset');
  const goal = a => named(MD().goals, a.id !== undefined ? a.id : a.name, 'goal');
  const payment = a => by(MD().tx, a.id);
  const assetFields = a => pick({ name: a.newName !== undefined ? need(cut(a.newName, 80), 'name') : undefined, group: a.group === undefined ? undefined : oneOf(a.group, ['material', 'static', 'liquid', 'debt'], 'group'), value: a.value === undefined ? undefined : Math.abs(num(a.value, 'value')),
    currency: a.currency === undefined ? undefined : cur(a.currency), rate: a.rate === undefined ? undefined : num(a.rate, 'rate'), pay: a.pay === undefined ? undefined : Math.abs(num(a.pay, 'pay')) });
  const clock = v => { const t = hm(v); need(t, 'time'); return toMin(t); };

  Object.assign(OPS, {
    'note.pin': ['Pin note', 'notes', a => edit(by(notes(), a.id), { pinned: a.pinned !== false })],
    'note.color': ['Colour note', 'notes', a => edit(by(notes(), a.id), { color: colourOf(need(a.color, 'color') === 'none' ? '' : a.color, NCOLORS) })],
    'note.check': ['Tick item', 'notes', a => { const n = by(notes(), a.id), want = need(cut(a.item, 200), 'item').toLowerCase(), list = n.items || [];
      const x = list.find(i => i.t.trim().toLowerCase() === want) || (list.filter(i => i.t.toLowerCase().includes(want)).length === 1 ? list.find(i => i.t.toLowerCase().includes(want)) : null);
      if (!x) throw new Error('no single item like that in the checklist'); return edit(x, { done: a.done !== false }); }],
    'note.item': ['Add to list', 'notes', a => { const n = by(notes(), a.id); if (!n.items) throw new Error('that note is not a checklist'); const more = listItems([].concat(a.item).join('\n'), []); need(more.length, 'item'); return edit(n, { items: n.items.concat(more) }); }],
    'note.restore': ['Restore note', 'notes', a => edit(by(notes(), a.id), { trashed: false, trashedAt: 0 })],
    'project.add': ['Add project', 'plan', a => { const name = fresh(projects(), a.name); ensureProject(name); const p = projOf(name); return () => { S.projects = S.projects.filter(x => x !== p); }; }],
    'project.update': ['Change project', 'plan', a => { const p = named(projects(), a.name, 'project'), undos = [];
      const colour = colourOf(a.color, PALETTE);
      if (a.newName !== undefined && cut(a.newName, 40) !== p.name) { const next = cut(a.newName, 40).toLowerCase() === p.name.toLowerCase() ? cut(a.newName, 40) : fresh(projects(), a.newName); S.tasks.filter(t => t.project === p.name).forEach(t => undos.push(edit(t, { project: next }))); undos.push(edit(p, { name: next })); }
      if (colour) undos.push(edit(p, { color: colour })); return many(undos); }, true],
    'project.delete': ['Delete project', 'plan', a => { const p = named(projects(), a.name, 'project'), undos = S.tasks.filter(t => t.project === p.name).map(t => edit(t, { project: '', section: '' }));
      undos.push(gone(projects, l => { S.projects = l; }, p)); return many(undos); }, true],
    'label.add': ['Add label', 'plan', a => { const name = fresh(labels(), cut(a.name, 30).replace(/^@/, '').replace(/\s+/g, '_')); const l = ensureLabel(name, colourOf(a.color, PALETTE)); return () => { S.labels = S.labels.filter(x => x !== l); }; }],
    'label.update': ['Change label', 'plan', a => { const l = named(labels(), a.name, 'label'), undos = [], colour = colourOf(a.color, PALETTE);
      if (a.newName !== undefined) { const next = need(cut(a.newName, 30).replace(/^@/, '').replace(/\s+/g, '_'), 'newName'); if (next !== l.name) { if (labels().some(x => x !== l && x.name.toLowerCase() === next.toLowerCase())) throw new Error('that name is already used');
        S.tasks.filter(t => t.labels.includes(l.name)).forEach(t => undos.push(edit(t, { labels: t.labels.map(n => (n === l.name ? next : n)) }))); undos.push(edit(l, { name: next })); } }
      if (colour) undos.push(edit(l, { color: colour })); return many(undos); }, true],
    'label.delete': ['Delete label', 'plan', a => { const l = named(labels(), a.name, 'label'), undos = S.tasks.filter(t => t.labels.includes(l.name)).map(t => edit(t, { labels: t.labels.filter(n => n !== l.name) }));
      undos.push(gone(labels, x => { S.labels = x; }, l)); return many(undos); }, true],
    'mail.unread': ['Mark as unread', 'mail', a => mail(a.id, { read: false })],
    'mail.unstar': ['Remove star', 'mail', a => mail(a.id, { starred: false })],
    'folder.add': ['Add mail folder', 'mail', a => added(mailDirs, { id: uid(), name: fresh(mailDirs(), a.name), color: colourOf(a.color, PALETTE) || '', parent: a.parent ? named(mailDirs(), a.parent, 'folder').id : '' })],
    'folder.update': ['Change mail folder', 'mail', a => { const d = named(mailDirs(), a.name, 'folder'); return edit(d, pick({ name: a.newName === undefined || cut(a.newName, 40) === d.name ? undefined : fresh(mailDirs(), a.newName), color: colourOf(a.color, PALETTE) })); }, true],
    'folder.delete': ['Delete mail folder', 'mail', a => { const d = named(mailDirs(), a.name, 'folder'), undos = mailDirs().filter(x => x.parent === d.id).map(x => edit(x, { parent: d.parent }));
      S.mail.filter(m => m.dir === d.id).forEach(m => undos.push(edit(m, m.folder === 'filed' ? { dir: '', folder: 'archive' } : { dir: '' }))); undos.push(gone(mailDirs, l => { S.mailDirs = l; }, d)); return many(undos); }, true],
    'account.add': ['Add account', 'money', a => settled(added(() => MD().accounts, { id: uid(), name: fresh(MD().accounts, a.name), currency: cur(a.currency), balance: money2(num(a.balance || 0, 'balance')), kind: 'bank' })), true],
    'account.update': ['Change account', 'money', a => settled(edit(account(a), pick({ name: a.newName === undefined ? undefined : need(cut(a.newName, 40), 'name'), balance: a.balance === undefined ? undefined : money2(num(a.balance, 'balance')) }))), true],
    'account.delete': ['Delete account and its payments', 'money', a => { const x = account(a), tx = MD().tx.filter(t => t.acc === x.id), undo = gone(() => MD().accounts, l => { MD().accounts = l; }, x); MD().tx = MD().tx.filter(t => t.acc !== x.id);
      return settled(() => { undo(); MD().tx.push(...tx); }); }, true],
    'payment.add': ['Add payment', 'money', a => { const x = account(a), v = money2(num(a.amount, 'amount')); need(v, 'amount');
      const t = { id: uid(), acc: x.id, date: ymd(a.date) || today(), amount: v, currency: x.currency, name: need(cut(a.name, 80), 'name'), cat: a.category ? oneOf(a.category, [...CATS, 'Income', 'Transfer'], 'category') : v > 0 ? 'Income' : 'Other', src: 'manual' };
      const was = x.balance; x.balance = money2(x.balance + v); MD().tx.push(t); return settled(() => { x.balance = was; MD().tx = MD().tx.filter(y => y !== t); }); }, true],
    'payment.category': ['Sort payment', 'money', a => { const t = payment(a), cat = oneOf(a.category, [...CATS, 'Income', 'Transfer'], 'category'), key = shopKey(t.name);
      const old = MD().tx.map(x => [x, x.cat]), rule = MD().rules[key]; setCategory(t, cat, !!a.remember);
      return () => { old.forEach(([x, c]) => { x.cat = c; }); if (rule === undefined) delete MD().rules[key]; else MD().rules[key] = rule; }; }],
    'payment.delete': ['Delete payment', 'money', a => { const t = payment(a), x = MD().accounts.find(y => y.id === t.acc), d = t.debt && MD().assets.find(y => y.id === t.debt), was = x && x.balance, owed = d && d.value, list = MD().tx.slice();
      removeTx(t); return settled(() => { if (x) x.balance = was; if (d) d.value = owed; MD().tx = list; }); }, true],
    'asset.add': ['Add asset or debt', 'money', a => { const f = assetFields(a); need(f.group, 'group'); need(f.value, 'value');
      return added(() => MD().assets, { id: uid(), currency: cur(a.currency), rate: f.group === 'material' ? -10 : 0, pay: 0, ...f, name: need(cut(a.name, 80), 'name') }); }, true],
    'asset.update': ['Change asset or debt', 'money', a => edit(asset(a), assetFields(a)), true],
    'asset.delete': ['Delete asset or debt', 'money', a => gone(() => MD().assets, l => { MD().assets = l; }, asset(a)), true],
    'goal.add': ['Add money goal', 'money', a => added(() => MD().goals, { id: uid(), name: fresh(MD().goals, a.name), target: Math.max(1, num(a.target, 'target')) })],
    'goal.update': ['Change money goal', 'money', a => edit(goal(a), pick({ name: a.newName === undefined ? undefined : need(cut(a.newName, 40), 'name'), target: a.target === undefined ? undefined : Math.max(1, num(a.target, 'target')) })), true],
    'goal.delete': ['Delete money goal', 'money', a => gone(() => MD().goals, l => { MD().goals = l; }, goal(a)), true],
    'routine.update': ['Change routine', 'track', a => edit(by(TK().routines, a.id), pick({ name: a.name === undefined ? undefined : need(cut(a.name, 80), 'name'), target: a.target === undefined ? undefined : Math.max(1, num(a.target, 'target')), period: a.period === undefined ? undefined : oneOf(a.period, ['day', 'week', 'month'], 'period') })), true],
    'timer.update': ['Rename timer', 'track', a => edit(by(TK().timers, a.id), { name: need(cut(a.name, 80), 'name') }), true],
    'measure.add': ['Add measurement', 'track', a => added(() => TK().metrics, { id: uid(), name: need(cut(a.name, 80), 'name'), unit: cut(a.unit, 12), agg: 'last', goal: a.goal === undefined ? null : num(a.goal, 'goal'), entries: [] })],
    'measure.delete': ['Delete measurement', 'track', a => removed(() => TK().metrics, a.id), true],
    'drink.add': ['Add drink', 'track', a => { const want = need(cut(a.name, 60), 'name').toLowerCase(); if (/^(?:(?:a |some )?(?:glass(?:es)? of )?(?:tap |still |mineral |sparkling )?water|(?:leitungs|mineral)?wasser)$/.test(want)) return OPS['water.add'][2]({ glasses: Math.max(1, Math.round(+a.glasses || (+a.ml || 250) / 250)) });
      const all = DRINKS.flatMap(([, sizes, ds]) => ds.map(d => drinkFood(d, sizes)));
      const near = all.filter(d => d.name.toLowerCase().includes(want)), d = all.find(x => x.name.toLowerCase() === want) || near.filter(x => x.name.toLowerCase().split(/[^\p{L}]+/u).includes(want.split(' ').pop())).sort((x, y) => x.name.length - y.name.length)[0] || (near.length === 1 ? near[0] : null);
      if (!d) throw new Error('not one drink in the library. ' + (near.length ? 'Did you mean: ' + near.map(x => x.name).join(', ') : 'Read area lists for the names, or use food.add'));
      const ml = a.ml === undefined ? d.portions[0][1] : Math.max(1, Math.min(5000, num(a.ml, 'ml'))), D = dayEdit(ymd(a.date) || today());
      return added(() => D.food, Object.assign(makeRecord(d, ml, oneOf(a.meal || mealNow(), ['b', 'l', 'd', 's'], 'meal')), { ml: true })); }],
    'targets.set': ['Change daily targets', 'track', a => { const next = Object.assign({}, TK().goals); let any = false;
      for (const k of ['kcal', 'p', 'c', 'f', 'water']) if (a[k] !== undefined) { next[k] = a[k] === null || a[k] === '' ? null : Math.max(0, num(a[k], k)); any = true; }
      if (!any) throw new Error('give kcal, p, c, f or water'); return edit(TK(), { goals: next }); }, true],
    'language.set': ['Change language', '', a => { const l = LANGS.find(x => x.pack && [x.code, x.name.toLowerCase(), x.native.toLowerCase()].includes(String(a.language || a.code || '').toLowerCase()));
      if (!l) throw new Error('language must be one of ' + LANGS.filter(x => x.pack).map(x => x.name).join(', ')); const old = S.lang; setLanguage(l.code); return () => setLanguage(old); }, true]
  });

  // A short line saying exactly what would change, using the item's current name.
  function detail(op, a) {
    if (op === 'bob.start') return Bob.describe(a);   // the whole job, so nothing is allowed unseen
    const own = OPS[op] && OPS[op][4]; if (own) { try { return own(a); } catch (e) { return cut(e.message, 200); } }
    const lists = { task: S.tasks, note: S.notes, money: S.money.items, routine: TK().routines, timer: TK().timers, measure: TK().metrics, mail: S.mail, account: S.money.accounts, asset: S.money.assets, goal: S.money.goals, payment: S.money.tx, debt: S.money.assets, food: Object.values(TK().diary || {}).flatMap(d => d.food || []), exercise: Object.values(TK().diary || {}).flatMap(d => d.ex || []) };
    const item = a.id && (lists[op.split('.')[0]] || []).find(x => x.id === a.id);
    const name = item ? item.title || item.name || item.subject || cut(item.body, 60) : '';
    const rest = Object.entries(a).filter(([k]) => !['op', 'id'].includes(k)).map(([k, v]) => k + ': ' + cut(Array.isArray(v) ? v.join(', ') : v, 200)).join(', ');
    return [cut(name, 80), rest].filter(Boolean).join(' · ');
  }
  // ---- the activity log: everything Anna did, kept on this device ----
  const log = () => (anna().actlog = Array.isArray(anna().actlog) ? anna().actlog : []);
  function note(label, detail, more) { const l = log(); l.push(Object.assign({ at: Date.now(), label, detail: cut(detail, 400) }, more)); if (l.length > 500) l.splice(0, l.length - 500); }
  const mark = act => { const e = log().find(x => x.id === act.id); if (e) e.state = act.state; };
  const refused = op => { if (FORBIDDEN.test(op)) note('Blocked', String(op).slice(0, 80), { state: 'fail' }); };
  const off = () => !!Brain.options().off;
  function skip(act) { act.state = 'skip'; mark(act); save(); }
  const undos = new Map();   // for changes made since the app was opened
  // ---- undo that also works after a restart: what each change replaced is kept with it ----
  const PLACES = { tasks: () => S.tasks, projects: () => S.projects, labels: () => S.labels, notes: () => S.notes, mail: () => S.mail, mailDirs: () => (S.mailDirs = S.mailDirs || []), items: () => MD().items, accounts: () => MD().accounts, tx: () => MD().tx, assets: () => MD().assets, goals: () => MD().goals,
    timers: () => TK().timers, routines: () => TK().routines, metrics: () => TK().metrics, dishes: () => (TK().dishes = TK().dishes || []) };
  const VALUES = { balance: [() => S.money, 'balance'], rules: [() => S.money, 'rules'], plan: [() => S.money, 'plan'], diary: [() => TK(), 'diary'], targets: [() => TK(), 'goals'], global: [() => S.look, 'global'], pages: [() => S.look, 'pages'], blocks: [() => S, 'blocks'], planDate: [() => S, 'planDate'], lang: [() => S, 'lang'] };
  const keyOf = x => x.id || x.name, j = v => (v === undefined ? '' : JSON.stringify(v));
  const picture = () => ({ lists: Object.fromEntries(Object.entries(PLACES).map(([k, f]) => [k, new Map((f() || []).map((x, i) => [keyOf(x), [i, k === 'mail' ? j({ folder: x.folder, dir: x.dir, starred: x.starred, read: x.read, snoozeUntil: x.snoozeUntil }) : j(x)]]))])), values: Object.fromEntries(Object.entries(VALUES).map(([k, [o, f]]) => [k, j(o()[f])])) });
  function whatChanged(was) {
    const now = picture(), out = [];
    for (const k in PLACES) { const a = was.lists[k], b = now.lists[k];
      a.forEach(([i, v], id) => { const n = b.get(id); if (!n) out.push({ k, id, at: i, whole: JSON.parse(v) }); else if (n[1] !== v) { const x = JSON.parse(v), y = JSON.parse(n[1]), f = {}; new Set(Object.keys(x).concat(Object.keys(y))).forEach(q => { if (j(x[q]) !== j(y[q])) f[q] = [x[q], j(y[q]), q in x ? 1 : 0]; }); out.push({ k, id, f }); } });
      b.forEach((_, id) => { if (!a.has(id)) out.push({ k, id, added: 1 }); }); }
    for (const k in VALUES) if (was.values[k] !== now.values[k]) { if (k === 'diary') { const x = JSON.parse(was.values[k] || '{}'), y = JSON.parse(now.values[k] || '{}'); Object.keys(y).concat(Object.keys(x)).filter((d, i, l) => l.indexOf(d) === i && j(x[d]) !== j(y[d])).forEach(d => out.push({ day: d, old: x[d], now: j(y[d]) })); } else out.push({ v: k, old: was.values[k] ? JSON.parse(was.values[k]) : undefined, now: now.values[k] }); }
    return out;
  }
  // Puts it back. Things you changed yourself since then are left alone.
  function putBack(back) {
    let left = 0;
    back.slice().reverse().forEach(b => {
      if (b.day) { const T = TK(); T.diary = T.diary || {}; if (j(T.diary[b.day]) !== b.now) { left++; return; } if (b.old === undefined) delete T.diary[b.day]; else T.diary[b.day] = b.old; return; }
      if (b.v) { const [o, f] = VALUES[b.v]; if (j(o()[f]) !== b.now) { left++; return; } if (b.v === 'lang') setLanguage(b.old); else if (b.old === undefined) delete o()[f]; else o()[f] = b.old; return; }
      const list = PLACES[b.k](), i = list.findIndex(x => keyOf(x) === b.id || (b.f && b.f.name && x.name === JSON.parse(b.f.name[1] || '""')));
      if (b.added) { if (i >= 0) list.splice(i, 1); return; }
      if (b.whole) { if (i < 0) list.splice(b.at, 0, b.whole); return; }
      if (i < 0) { left++; return; } const x = list[i];
      for (const f in b.f) { if (j(x[f]) !== b.f[f][1]) { left++; continue; } if (!b.f[f][2]) delete x[f]; else x[f] = b.f[f][0]; }
      if (b.k === 'mail' && x.gmail) Gmail.changed();
    });
    syncBalance(); return left;
  }
  // ---- what no change may ever touch, checked in code after every single one ----
  const lockedNow = () => j([S.connectors, S.mailLock, S.photoAI, S.sync, S.gmailOn, S.gmail, S.gmailKeep, S.gmailClient, S.money.bank, (S.mail || []).filter(m => m.rec).map(m => [m.id, m.rec]), Object.assign({}, S.anna.llm, { model: '' }), S.anna.autonomy, S.anna.brain && [S.anna.brain.see, S.anna.brain.may, S.anna.brain.off, S.anna.brain.scrub, S.anna.brain.webLocal], S.anna.bob]);
  function run(act) {
    if (off()) { toast('Anna is switched off.'); return false; }
    if (BIG.test(act.op) && window.GROBackup && Date.now() - copied > 60000) { copied = Date.now(); window.GROBackup.make('anna').catch(() => {}); }
    const was = picture(), locked = lockedNow(), bob = /^bob\./.test(act.op);
    try {
      const undo = OPS[act.op][2](act.args);
      if (!bob && lockedNow() !== locked) { undo(); note('Blocked', 'A change tried to touch protected settings: ' + act.op, { state: 'fail' }); throw new Error('that part of GRO is locked'); }
      undos.set(act.id, undo); act.state = 'done'; act.back = whatChanged(was); if (j(act.back).length > 60000) delete act.back;
    } catch (e) { act.state = 'fail'; act.why = e.message; }
    if (act.op === 'visual.make' && act.state === 'done') { delete act.back; act.job = { state: 'starting', at: Date.now() }; Studio.start(act); }
    mark(act); save(); return act.state === 'done';
  }
  const BIG = /\.delete$|^plan\.day$|^project\.update$/; let copied = 0;
  // several at once: a copy of everything is kept first
  function runAll(acts) { if (acts.length >= 10 && window.GROBackup && Date.now() - copied > 60000) { copied = Date.now(); window.GROBackup.make('anna').catch(() => {}); } acts.forEach(run); return acts.every(a => a.state === 'done'); }
  const FINAL = /^(?:visual\.make|mail\.draft)$/;   // nothing to take back
  function undo(act) { if (FINAL.test(act.op)) return false; const f = undos.get(act.id); if (f) f(); else if (act.back) { if (putBack(act.back)) toast('Some of it was changed since then and stays as it is.'); } else return false; undos.delete(act.id); delete act.back; act.state = 'undone'; mark(act); save(); return true; }
  // Turns what the model asked for into changes; some run at once, the rest wait for the person.
  // changes that always wait for the button itself, such as deleting
  // the parts of a change that can be edited by hand before allowing it
  const fields = act => Object.entries(act.args).filter(([k, v]) => !/^(?:id|ids|op|src|kind|credits|seconds|aspect|mode|remember|p|c|f)$/.test(k) && (typeof v === 'string' || typeof v === 'number')).map(([k, v]) => [k, v, /^(?:due|date|deadline)$/.test(k) ? 'date' : /^(?:time|from|until)$/.test(k) ? 'time' : typeof v === 'number' ? 'number' : /^(?:notes|text|body)$/.test(k) ? 'long' : 'text']);
  function change(act, values) {
    const args = Object.assign({}, act.args); for (const k in values) { if (values[k] === '') delete args[k]; else args[k] = values[k]; }
    if (act.op === 'food.add' && args.src && (args.kcal !== act.args.kcal || args.grams !== act.args.grams)) delete args.src;
    const bad = trial({ op: act.op, args }); if (bad) return bad; act.args = args; act.detail = detail(act.op, Object.assign({ op: act.op }, args)); return '';
  }
  // Would it work? Tried on a copy of the data, so the person never gets a button that fails. Gives the reason if not.
  const CANT_TRY = /^(?:mail\.draft|visual|bob|language|look|page|reminders)\b/;
  function trial(act) {
    if (CANT_TRY.test(act.op)) { if (act.op === 'mail.draft' && !act.args.id) return act.args.body ? '' : 'the text is missing'; if (act.op === 'mail.draft') return !act.args.body ? 'the text is missing' : S.mail.some(m => m.id === act.args.id) ? '' : 'no email with that id'; return ''; }
    const real = S; testing = true;
    try { S = JSON.parse(JSON.stringify(real)); OPS[act.op][2](act.args); return ''; } catch (e) { return e.message; } finally { S = real; testing = false; }
  }
  // a whole list, one after the other on the same copy: "make a folder and move the mail into it"
  function trialAll(acts) {
    const real = S, out = []; testing = true;
    try { S = JSON.parse(JSON.stringify(real)); for (const a of acts) { if (CANT_TRY.test(a.op)) { testing = false; const c = S; S = real; out.push(trial(a)); S = c; testing = true; continue; } try { OPS[a.op][2](a.args); out.push(''); } catch (e) { out.push(e.message); } } } finally { S = real; testing = false; }
    return out;
  }
  const FORBIDDEN = /send|password|passphrase|\bpin\b|\bkey|token|sync|permission|autonomy|connector|record|lock|security|backup|export|share|upload/i;
  const careful = op => !OPS[op] || !!OPS[op][3];
  function propose(changes, outside, core) {   // core: Anna's new core may use every operation, with any model
    const acts = [], results = [];
    if (typeof changes === 'string') { try { changes = JSON.parse(changes); } catch (e) { changes = []; } }
    (Array.isArray(changes) ? changes : changes && changes.op ? [changes] : []).flatMap(c => (c && Array.isArray(c.ids) ? c.ids.map(id => { const { ids, ...rest } = c; return Object.assign(rest, { id }); }) : [c])).slice(0, 200).forEach(c => {
      if (c && FORBIDDEN.test(c.op)) note('Blocked', String(c.op).slice(0, 80), { state: 'fail' });
      if (c && typeof c.op === 'string' && !OPS[c.op]) c = Object.assign({}, c, { op: c.op.replace(/\.(remove|erase)$/, '.delete').replace(/\.(edit|change|rewrite|rename)$/, '.update').replace(/\.(complete|finish)$/, '.done') });
      if (c && c.op === 'task.update' && c.done !== undefined) { const { op, done, ...rest } = c; if (Object.keys(rest).every(k => k === 'id' || k === 'title' || k === 'match')) c = { op: 'task.done', id: c.id, match: c.match, done: done !== false }; }
      const def = c && OPS[c.op];
      if (off()) return results.push({ op: c && c.op, result: 'not made: Anna is switched off' });
      const mode = def ? { auto: 'auto', read: 'suggest' }[Brain.may(def[1] || 'app')] || 'ask' : 'ask';
      if (!def || (LOCAL.has(c.op) && !core && !Brain.isLocal())) return results.push({ op: c && c.op, result: 'unknown operation' });
      if (def[1] && !see()[def[1]]) return results.push({ op: c.op, result: 'not allowed: the person has not let Anna read this area' });
      if (mode === 'suggest') return results.push({ op: c.op, result: 'not made: Anna may only suggest' });
      const args = Object.assign({}, c); delete args.op;
      const kind = c.op.split('.')[0];
      if ((kind === 'task' || kind === 'note') && !c.op.endsWith('.add')) {
        const list = kind === 'task' ? S.tasks : S.notes.filter(n => !n.trashed === (c.op !== 'note.restore'));
        if (!list.some(x => x.id === args.id)) {
          const want = String(args.id || args.match || (c.op.endsWith('.update') ? '' : args.title) || '').trim().toLowerCase();
          const same = want ? list.filter(x => String(x.title || '').toLowerCase() === want) : [];
          const near = same.length || !want ? same : list.filter(x => String(x.title || '').toLowerCase().includes(want));
          if (near.length !== 1) return results.push({ op: c.op, result: 'not made: no single ' + kind + ' matches. Call read_app area ' + kind + 's and use the exact id' });
          args.id = near[0].id;
        }
        delete args.match;
      }
      if (/\[hidden[ \]]/.test(JSON.stringify(args))) return results.push({ op: c.op, result: 'not made: it contains a value that was hidden from you, so writing it would damage the data' });
      const act = { id: uid(), op: c.op, args, label: def[0], detail: detail(c.op, Object.assign({ op: c.op }, args)), state: 'wait' };
      acts.push(act); note(act.label, act.detail, { id: act.id, state: 'wait' });
      // Mail and web pages are written by other people, so nothing runs by itself in an answer that read them.
      if (mode === 'auto' && !def[3] && !outside && c.op !== 'mail.draft') results.push({ op: c.op, result: run(act) ? 'done' : 'failed: ' + act.why });
      else results.push({ op: c.op, result: 'shown to the person, waiting for them to allow it' });
    });
    return { acts, results };
  }

  // what can be changed on each page, as the model is told
  const HELP = {
    plan: 'task.add{title,due?YYYY-MM-DD,time?HH:MM,hours?,priority?1-4,project?,section?,labels?,repeat?,notes?,remind?}; task.update{id,title?,due?,time?,hours?,priority?,project?,section?,labels?,repeat?,notes?,remind?} (repeat is words like "every monday", remind is minutes before: 0|5|10|30|60|1440; to be reminded days before something, add a task on that earlier day); task.done{id,done?}; task.delete{id}. A calendar entry is a task with due and time.\n' +
      'project.add{name}; project.update{name,newName?,color?}; project.delete{name}; label.add{name,color?}; label.update{name,newName?,color?}; label.delete{name}',
    notes: 'note.add{title?,text,checklist?}; note.update{id,title?,text?,color?} (for a checklist give every line, "[x] " marks a ticked one); note.item{id,item} (adds one line to a checklist); note.check{id,item,done}; note.pin{id,pinned}; note.color{id,color}; note.delete{id}; note.restore{id}',
    mail: 'mail.read{id}; mail.unread{id}; mail.star{id}; mail.unstar{id}; mail.archive{id}; mail.trash{id}; mail.move{id,folder}; folder.add{name,parent?}; folder.update{name,newName?,color?}; folder.delete{name} (mail folders)',
    money: 'account.add{name,currency,balance}; account.update{name,newName?,balance?}; account.delete{name}; payment.add{account,amount (negative is spending),name,date?,category?}; payment.category{id,category,remember?} (sorts one payment; remember true sorts all from that shop); payment.delete{id}\n' +
      'asset.add{group:material|static|liquid|debt,name,value,currency?,rate?,pay?}; asset.update{id,newName?,value?,rate?,pay?}; asset.delete{id}; goal.add{name,target} (saving goal); goal.update{id,newName?,target?}; goal.delete{id}\n' +
      'money.add{kind:in|out,name,amount,day?,every?month|year,month?,category?} (regular income or bill); money.update{id,...}; money.delete{id}; money.balance{amount}',
    track: 'routine.add{name,target,period:day|week|month}; routine.log{id} (did it once); routine.update{id,name?,target?,period?}; routine.delete{id}; timer.add{name}; timer.reset{id}; timer.update{id,name}; timer.delete{id}\n' +
      'measure.log{id,value}; measure.add{name,unit?,goal?}; measure.delete{id}; food.add{name,kcal,meal:b|l|d|s}; food.update{id,name?,kcal?,meal?}; food.delete{id}; drink.add{name,ml?,meal?,date?} (not water); water.add{glasses}; exercise.add{name,kcal}; exercise.delete{id}; targets.set{kcal?,p?,c?,f?,water?}',
    app: 'language.set{language}; look.set{key:theme|size|density|radius|font|accent,value}: theme auto|light|dark; size small|default|large; density compact|default|roomy; radius sharp|default|round; font default|serif|mono; accent "" or #1a9a9a|#2fa866|#e07b1a|#e0457b|#8b5cf6|#64748b\n' +
      'Project, label, folder and drink names and the allowed colours and categories come from read_app area lists.'
  };
  const TOOLS = [
    { type: 'function', function: { name: 'read_app', description: 'Read items from GRO with their ids. Use before changing or deleting an existing item.', parameters: { type: 'object', properties: { area: { type: 'string', enum: ['tasks', 'notes', 'mail', 'money', 'track', 'settings', 'lists'] }, search: { type: 'string', description: 'optional words to filter by' } }, required: ['area'] } } },
    { type: 'function', function: { name: 'change_app', description: ['Make changes in GRO. Operations and their fields:', ...Object.values(HELP)].join('\n'),
      parameters: { type: 'object', properties: { changes: { type: 'array', items: { type: 'object', properties: { op: { type: 'string' } }, required: ['op'], additionalProperties: true } } }, required: ['changes'] } } }
  ];
  TOOLS.push({ type: 'function', function: { name: 'read_email', description: 'The whole text of one email. Get the id from read_app mail.', parameters: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] } } });
  // no arguments on purpose: the model decides whether to search, never what is sent
  const WEB = { type: 'function', function: { name: 'web_search', description: 'Search the internet for what the person asked, using their own words.', parameters: { type: 'object', properties: {} } } };
  // more operations for local models, see more.js; an existing one is replaced by its fuller form
  const LOCAL = new Set();
  const extend = more => Object.entries(more).forEach(([k, v]) => { if (!OPS[k]) LOCAL.add(k); OPS[k] = v; });
  const kit = { cut, need, num, ymd, hm, by, oneOf, edit, pick, added, removed, named, many, settled, money2, account, asset, mail, inDiary, listItems, mealNow, clock, fresh };
  return { trialAll, fields, change, refused, kit, extend, runAll, careful, trial, known: op => !!OPS[op], HELP, TOOLS, WEB, readMail, read, propose, run, undo, skip, note, log, canUndo: act => !FINAL.test(act.op) && (undos.has(act.id) || !!act.back) };
})();
