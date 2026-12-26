// What Anna can read and change in GRO. Reading follows the "may read" ticks. Changes follow the permission
// setting: ask first (default), make them and ask only before deleting, or only suggest. She can never send mail.
const Hands = (() => {
  const cut = (s, n) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, n);
  const need = (v, what) => { if (v === undefined || v === null || v === '') throw new Error(what + ' is missing'); return v; };
  const num = (v, what) => { const n = Number(v); if (!isFinite(n)) throw new Error(what + ' must be a number'); return n; };
  const ymd = v => { if (v && !/^\d{4}-\d\d-\d\d$/.test(v)) throw new Error('date must be YYYY-MM-DD'); return v || ''; };
  const hm = v => { if (v && !/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) throw new Error('time must be HH:MM'); return v || ''; };
  const by = (list, id) => { const x = (list || []).find(i => i.id === id); if (!x) throw new Error('no item with that id'); return x; };
  const oneOf = (v, list, what) => { if (!list.includes(v)) throw new Error(what + ' must be one of ' + list.join(', ')); return v; };
  const has = (q, ...parts) => !q || parts.join(' ').toLowerCase().includes(q.toLowerCase());
  const see = () => Brain.options().see;

  // ---- reading ----
  const AREA_OF = { tasks: 'plan', notes: 'notes', track: 'track', mail: 'mail', money: 'money' };
  function read(area, search) {
    if (area === 'settings') return { language: S.lang, look: S.look.global, pages: Object.keys(Views), dayStart: hhmm(S.dayStart), dayEnd: hhmm(S.dayEnd) };
    if (!AREA_OF[area]) throw new Error('unknown area');
    if (!see()[AREA_OF[area]]) return { blocked: 'The person has not allowed Anna to read this. It can be ticked in Anna settings.' };
    const q = cut(search, 100);
    if (area === 'tasks') return S.tasks.filter(t => has(q, t.title, t.desc, t.project, t.labels.join(' '))).sort((a, b) => a.done - b.done || (a.due || '9999').localeCompare(b.due || '9999')).slice(0, 150)
      .map(t => ({ id: t.id, title: cut(t.title, 120), due: t.due || undefined, time: t.time || undefined, priority: t.priority, project: t.project || undefined, notes: cut(t.desc, 200) || undefined, repeats: t.repeat ? true : undefined, done: t.done || undefined }));
    if (area === 'notes') return S.notes.filter(n => !n.trashed && has(q, noteText(n))).sort((a, b) => b.created - a.created).slice(0, 60).map(n => ({ id: n.id, title: cut(n.title, 120), text: cut(n.items ? n.items.map(i => (i.done ? '[x] ' : '[ ] ') + i.t).join('; ') : n.body, q ? 3000 : 600) }));
    if (area === 'mail') return (S.mail || []).filter(m => m.folder !== 'trash' && has(q, m.subject, m.from, m.addr, m.body)).sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 40)
      .map(m => ({ id: m.id, from: cut(m.from, 60), subject: cut(m.subject, 160), date: m.date, folder: m.folder, unread: m.read ? undefined : true, text: cut(m.body, q ? 2000 : 300) }));
    if (area === 'money') return { currency: S.money.currency, balance: S.money.balance, items: (S.money.items || []).filter(i => has(q, i.name, i.cat)).slice(0, 150).map(i => ({ id: i.id, kind: i.kind, name: i.name, amount: i.amount, day: i.day, every: i.every, month: i.every === 'year' ? i.month : undefined, category: i.cat || undefined })) };
    const T = TK(), days = Object.keys(T.diary || {}).sort().slice(-7);
    return {
      routines: T.routines.map(r => { const a = periodStart(Date.now(), r.period); return { id: r.id, name: r.name, done: countIn(r, a, periodNext(a, r.period)), target: r.target, period: r.period }; }),
      timers: T.timers.map(x => ({ id: x.id, name: x.name, days: Math.floor((Date.now() - x.start) / 86400000) })),
      measurements: T.metrics.map(m => ({ id: m.id, name: m.name, unit: m.unit, last: daily(m).slice(-10).map(p => ({ date: Parse.ymd(new Date(p.t)), value: p.v })) })),
      goals: goals(),
      diary: days.map(d => { const x = dayOf(d); return { date: d, water: x.water, food: x.food.map(f => ({ name: f.name, kcal: f.kcal, meal: f.meal })), exercise: x.ex.map(e => ({ name: e.name, kcal: e.kcal })) }; })
    };
  }

  // ---- changes: each one checks its values, and returns how to undo it ----
  const restore = (list, item) => () => { if (!list().includes(item)) list().push(item); };
  const edit = (obj, patch) => { const old = {}; for (const k in patch) old[k] = obj[k]; Object.assign(obj, patch); return () => Object.assign(obj, old); };
  const pick = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
  const added = (list, item) => { list().push(item); return () => { const i = list().indexOf(item); if (i >= 0) list().splice(i, 1); }; };
  const removed = (list, id) => { const item = by(list(), id), i = list().indexOf(item); list().splice(i, 1); return restore(list, item); };
  const tasks = () => S.tasks, notes = () => S.notes, money = () => (S.money.items = S.money.items || []);
  const mail = (id, patch) => { const m = by(S.mail, id), undo = edit(m, patch); if (m.gmail) Gmail.changed(); return () => { undo(); if (m.gmail) Gmail.changed(); }; };
  const taskFields = a => pick({ title: a.title === undefined ? undefined : need(cut(a.title, 200), 'title'), due: a.due === undefined ? undefined : ymd(a.due), time: a.time === undefined ? undefined : hm(a.time),
    priority: a.priority === undefined ? undefined : Math.min(4, Math.max(1, num(a.priority, 'priority'))), desc: a.notes === undefined ? undefined : String(a.notes).slice(0, 2000) });
  const moneyFields = a => pick({ name: a.name === undefined ? undefined : need(cut(a.name, 80), 'name'), amount: a.amount === undefined ? undefined : Math.abs(num(a.amount, 'amount')), day: a.day === undefined ? undefined : Math.min(31, Math.max(1, num(a.day, 'day'))),
    every: a.every === undefined ? undefined : oneOf(a.every, ['month', 'year'], 'every'), month: a.month === undefined ? undefined : Math.min(12, Math.max(1, num(a.month, 'month'))), cat: a.category === undefined ? undefined : cut(a.category, 40) });
  // op: [label shown to the person, area, do it, needs a yes even in "make changes" mode]
  const OPS = {
    'task.add': ['Add task', 'plan', a => { const f = taskFields(a); need(f.title, 'title'); const t = createTask({ ...f, project: cut(a.project, 40) }); return () => { S.tasks = S.tasks.filter(x => x !== t); }; }],
    'task.update': ['Change task', 'plan', a => edit(by(tasks(), a.id), { ...taskFields(a), ...(a.project === undefined ? {} : { project: cut(a.project, 40) ? ensureProject(cut(a.project, 40)) : '' }) })],
    'task.done': ['Complete task', 'plan', a => { const t = by(tasks(), a.id), done = a.done !== false; if (done && t.repeat && t.due) return edit(t, { due: Parse.nextDue(t.due, t.repeat) }); return edit(t, { done, doneAt: done ? Date.now() : 0 }); }],
    'task.delete': ['Delete task', 'plan', a => removed(tasks, a.id), true],
    'note.add': ['Add note', 'notes', a => { need(a.text || a.title, 'text'); return added(notes, { id: uid(), title: cut(a.title, 200), body: String(a.text || '').slice(0, 10000), items: null, color: '', pinned: false, trashed: false, created: Date.now() }); }],
    'note.update': ['Change note', 'notes', a => { const n = by(notes(), a.id); return edit(n, pick({ title: a.title === undefined ? undefined : cut(a.title, 200), body: a.text === undefined ? undefined : String(a.text).slice(0, 10000), items: a.text === undefined ? undefined : null })); }, true],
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
    'look.set': ['Change appearance', '', a => { const key = oneOf(a.key, [...Object.keys(LOOK_OPTIONS), 'accent'], 'key');
      const value = key === 'accent' ? oneOf(a.value, ACCENTS.map(x => x[0]), 'accent') : oneOf(a.value, LOOK_OPTIONS[key][1].map(x => x[0]), key);
      const old = S.look.global[key]; S.look.global[key] = value; return () => { if (old === undefined) delete S.look.global[key]; else S.look.global[key] = old; }; }]
  };

  // A short line saying exactly what would change, using the item's current name.
  function detail(op, a) {
    const lists = { task: S.tasks, note: S.notes, money: S.money.items, routine: TK().routines, timer: TK().timers, measure: TK().metrics, mail: S.mail };
    const item = a.id && (lists[op.split('.')[0]] || []).find(x => x.id === a.id);
    const name = item ? item.title || item.name || item.subject || cut(item.body, 60) : '';
    const rest = Object.entries(a).filter(([k]) => !['op', 'id'].includes(k)).map(([k, v]) => k + ': ' + cut(v, 80)).join(', ');
    return [cut(name, 80), rest].filter(Boolean).join(' · ');
  }
  // ---- the activity log: everything Anna did, kept on this device ----
  const log = () => (anna().actlog = Array.isArray(anna().actlog) ? anna().actlog : []);
  function note(label, detail, more) { const l = log(); l.push(Object.assign({ at: Date.now(), label, detail: cut(detail, 400) }, more)); if (l.length > 500) l.splice(0, l.length - 500); }
  const mark = act => { const e = log().find(x => x.id === act.id); if (e) e.state = act.state; };
  const off = () => !!Brain.options().off;
  function skip(act) { act.state = 'skip'; mark(act); save(); }
  const undos = new Map();   // for changes made since the app was opened
  function run(act) {
    if (off()) { toast('Anna is switched off.'); return false; }
    try { undos.set(act.id, OPS[act.op][2](act.args)); act.state = 'done'; } catch (e) { act.state = 'fail'; act.why = e.message; }
    mark(act); save(); return act.state === 'done';
  }
  function undo(act) { const f = undos.get(act.id); if (!f) return; f(); undos.delete(act.id); act.state = 'undone'; mark(act); save(); }
  // Turns what the model asked for into changes; some run at once, the rest wait for the person.
  function propose(changes, outside) {
    const acts = [], results = [], mode = anna().autonomy;
    (Array.isArray(changes) ? changes : []).slice(0, 20).forEach(c => {
      const def = c && OPS[c.op];
      if (off()) return results.push({ op: c && c.op, result: 'not made: Anna is switched off' });
      if (!def) return results.push({ op: c && c.op, result: 'unknown operation' });
      if (def[1] && !see()[def[1]]) return results.push({ op: c.op, result: 'not allowed: the person has not let Anna read this area' });
      if (mode === 'suggest') return results.push({ op: c.op, result: 'not made: Anna may only suggest' });
      const args = Object.assign({}, c); delete args.op;
      if (/\[hidden[ \]]/.test(JSON.stringify(args))) return results.push({ op: c.op, result: 'not made: it contains a value that was hidden from you, so writing it would damage the data' });
      const act = { id: uid(), op: c.op, args, label: def[0], detail: detail(c.op, c), state: 'wait' };
      acts.push(act); note(act.label, act.detail, { id: act.id, state: 'wait' });
      // Mail and web pages are written by other people, so nothing runs by itself in an answer that read them.
      if (mode === 'auto' && !def[3] && !outside) results.push({ op: c.op, result: run(act) ? 'done' : 'failed: ' + act.why });
      else results.push({ op: c.op, result: 'shown to the person, waiting for them to allow it' });
    });
    return { acts, results };
  }

  const TOOLS = [
    { type: 'function', function: { name: 'read_app', description: 'Read items from GRO with their ids. Use before changing or deleting an existing item.', parameters: { type: 'object', properties: { area: { type: 'string', enum: ['tasks', 'notes', 'mail', 'money', 'track', 'settings'] }, search: { type: 'string', description: 'optional words to filter by' } }, required: ['area'] } } },
    { type: 'function', function: { name: 'change_app', description: ['Make changes in GRO. Operations and their fields:',
      'task.add{title,due?YYYY-MM-DD,time?HH:MM,priority?1-4,project?,notes?}; task.update{id,title?,due?,time?,priority?,project?,notes?}; task.done{id,done?}; task.delete{id}. A calendar entry is a task with due and time.',
      'note.add{title?,text}; note.update{id,title?,text?}; note.delete{id}',
      'money.add{kind:in|out,name,amount,day?,every?month|year,month?,category?}; money.update{id,...}; money.delete{id}; money.balance{amount}',
      'routine.add{name,target,period:day|week|month}; routine.log{id}; routine.delete{id}; timer.add{name}; timer.reset{id}; timer.delete{id}; measure.log{id,value}',
      'food.add{name,kcal,meal:b|l|d|s}; water.add{glasses}; mail.read{id}; mail.star{id}; mail.archive{id}; mail.trash{id}',
      'look.set{key:theme|size|density|radius|font|accent,value}: theme auto|light|dark; size small|default|large; density compact|default|roomy; radius sharp|default|round; font default|serif|mono; accent "" or #1a9a9a|#2fa866|#e07b1a|#e0457b|#8b5cf6|#64748b'].join('\n'),
      parameters: { type: 'object', properties: { changes: { type: 'array', items: { type: 'object', properties: { op: { type: 'string' } }, required: ['op'], additionalProperties: true } } }, required: ['changes'] } } }
  ];
  // no arguments on purpose: the model decides whether to search, never what is sent
  const WEB = { type: 'function', function: { name: 'web_search', description: 'Search the internet for what the person asked, using their own words.', parameters: { type: 'object', properties: {} } } };
  return { TOOLS, WEB, read, propose, run, undo, skip, note, log, canUndo: act => undos.has(act.id) };
})();
