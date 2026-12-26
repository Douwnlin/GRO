// The rest of what Anna can change, for local models: details of tasks, sections, notes and mail, past days, saved dishes,
// moving money, and looks for one page. Also opens pages on request. Added to the list in hands.js.
const More = (() => {
  const { cut, need, num, ymd, hm, by, oneOf, edit, pick, added, removed, named, many, settled, money2, account, asset, mail, inDiary, listItems, mealNow, clock, fresh } = Hands.kit;
  const LV = 'plan notes mail track money'.split(' ');
  const task = a => by(S.tasks, a.id), note = a => by(S.notes, a.id), proj = a => named(S.projects, a.project !== undefined ? a.project : a.name, 'project');
  const list = n => { if (!n.items) throw new Error('that note is not a checklist'); return n.items; };
  const line = (n, item) => { const want = need(cut(item, 200), 'item').toLowerCase(), l = list(n), same = l.filter(i => i.t.trim().toLowerCase() === want), near = same.length ? same : l.filter(i => i.t.toLowerCase().includes(want)); if (near.length !== 1) throw new Error('no single item like that in the checklist'); return near[0]; };
  // a day that is over or today; food and training cannot be logged ahead
  const past = v => { const d = ymd(v) || today(); if (d > today()) throw new Error('that day is still to come'); return d; };
  const moment = d => (d === today() ? Date.now() : new Date(d + 'T12:00').getTime());
  const metric = a => by(TK().metrics, a.id), routine = a => by(TK().routines, a.id);
  const dish = a => (a.id !== undefined ? by(TK().dishes, a.id) : named(TK().dishes || [], a.name, 'saved dish'));
  const grams = v => (v === undefined ? undefined : Math.min(5000, Math.max(1, num(v, 'grams'))));
  const macro = v => (v === undefined || v === null || v === '' ? null : Math.max(0, num(v, 'value')));
  const lines = t => String(t || '').split('\n').map(x => x.trim()).filter(Boolean);
  const EMPTY = { due: '', time: '', project: '', section: '', deadline: '', repeat: null, remind: null, notes: '', labels: [], priority: 4 };

  const OPS = {
    'task.sub': ['Add subtask', 'plan', a => { const t = task(a), names = [].concat(a.titles || a.title || []).map(x => cut(x, 200)).filter(Boolean); need(names.length, 'title'); const made = names.map(title => createTask({ title, parent: t.id, project: t.project, section: t.section })); return () => { S.tasks = S.tasks.filter(x => !made.includes(x)); }; }],
    'task.deadline': ['Set deadline', 'plan', a => edit(task(a), { deadline: ymd(a.date === undefined ? a.deadline : a.date) })],
    'task.comment': ['Add comment', 'plan', a => { const t = task(a); return edit(t, { comments: [...(t.comments || []), { text: need(String(a.text || '').trim().slice(0, 2000), 'text'), at: Date.now() }] }); }],
    'task.describe': ['Change description', 'plan', a => { const t = task(a), text = String(a.text || '').trim(); return edit(t, { desc: (a.mode === 'replace' || !t.desc ? text : t.desc + '\n' + text).slice(0, 8000) }); }],
    'task.clear': ['Remove from task', 'plan', a => { const t = task(a), fields = [].concat(a.fields || a.field || []); need(fields.length, 'field'); const patch = {}; fields.forEach(f => { oneOf(f, Object.keys(EMPTY), 'field'); patch[f === 'notes' ? 'desc' : f] = EMPTY[f]; }); if (patch.due === '') Object.assign(patch, { time: '', repeat: null }); if (patch.project === '') patch.section = ''; return edit(t, patch); }],
    'task.copy': ['Copy task', 'plan', a => { const t = task(a), c = Object.assign(JSON.parse(JSON.stringify(t)), { id: uid(), created: Date.now(), done: false, doneAt: 0, comments: [] }, pick({ title: a.title ? cut(a.title, 200) : undefined, due: a.due === undefined ? undefined : ymd(a.due), time: a.time === undefined ? undefined : hm(a.time) })); return added(() => S.tasks, c); }],
    'section.add': ['Add section', 'plan', a => { const p = proj({ project: a.project }), names = [].concat(a.names || a.name || []).map(x => cut(x, 40)).filter(n => n && !p.sections.some(s => s.toLowerCase() === n.toLowerCase())); need(names.length, 'a new name'); return edit(p, { sections: p.sections.concat(names) }); }],
    'section.rename': ['Rename section', 'plan', a => { const p = proj({ project: a.project }), was = p.sections.find(s => s.toLowerCase() === cut(a.name, 40).toLowerCase()), next = need(cut(a.newName, 40), 'newName'); if (!was) throw new Error('no section with that name. There are: ' + (p.sections.join(', ') || 'none yet'));
      const undo = S.tasks.filter(t => t.project === p.name && t.section === was).map(t => edit(t, { section: next })); undo.push(edit(p, { sections: p.sections.map(s => (s === was ? next : s)) })); return many(undo); }],
    'section.delete': ['Delete section', 'plan', a => { const p = proj({ project: a.project }), was = p.sections.find(s => s.toLowerCase() === cut(a.name, 40).toLowerCase()); if (!was) throw new Error('no section with that name. There are: ' + (p.sections.join(', ') || 'none yet'));
      const undo = S.tasks.filter(t => t.project === p.name && t.section === was).map(t => edit(t, { section: '' })); undo.push(edit(p, { sections: p.sections.filter(s => s !== was) })); return many(undo); }, true],
    'project.describe': ['Change project description', 'plan', a => { const p = proj({ project: a.name }), text = String(a.text || '').trim(); return edit(p, { desc: (a.mode === 'replace' || !p.desc ? text : p.desc + '\n' + text).slice(0, 8000) }); }],
    'plan.day': ['Plan today', 'plan', a => { const b = dayPlan(a); return many([edit(S, { blocks: b.blocks, planDate: today() })]); }, false, a => { const b = dayPlan(a); return b.blocks.map(x => hhmm(x.start) + '–' + hhmm(x.end) + ' ' + taskTitle(x.taskId)).join('\n') + (b.unplaced.length ? '\n' + trString('No room today for') + ': ' + b.unplaced.map(taskTitle).join(', ') : ''); }],
    'mail.snooze': ['Snooze email', 'mail', a => { const d = need(ymd(a.date), 'date'), t = new Date(d + 'T' + (hm(a.time) || '08:00')); if (t <= new Date()) throw new Error('that time is already over'); return mail(a.id, { folder: 'snoozed', snoozeUntil: t.toISOString() }); }],
    'mail.restore': ['Move email to inbox', 'mail', a => mail(a.id, { folder: 'inbox', dir: '' })],
    'mail.draft': ['Open email draft', 'mail', a => { const m = a.id ? by(S.mail, a.id) : null, to = m ? m.addr : cut(a.to, 200), body = need(String(a.body || '').trim().slice(0, 20000), 'body'); setTimeout(() => { if (App.view !== 'mail') location.hash = '#mail'; setTimeout(() => composeMail({ to, subject: cut(a.subject, 300) || (m ? 'Re: ' + m.subject.replace(/^Re: /i, '') : ''), body, replyTo: m || undefined }), 250); }, 0); return () => {}; }, true,
      a => { const m = a.id ? (S.mail || []).find(x => x.id === a.id) : null; return trString('To') + ': ' + (m ? m.addr : a.to || '?') + '\n' + (a.subject || (m ? 'Re: ' + m.subject : '')) + '\n\n' + String(a.body || '').slice(0, 3000); }],
    'folder.nest': ['Move mail folder', 'mail', a => { const d = named(mailDirs(), a.name, 'folder'), p = a.parent ? named(mailDirs(), a.parent, 'folder') : null; for (let x = p; x; x = dirById(x.parent)) if (x === d) throw new Error('a folder cannot go inside itself'); return edit(d, { parent: p ? p.id : '' }); }],
    'note.append': ['Add to note', 'notes', a => { const n = note(a), text = need(String([].concat(a.text || a.items || a.item || a.lines || '').join('\n')).trim().slice(0, 10000), 'text'); const more = n.items ? listItems(text, []).filter(i => !n.items.some(x => x.t.trim().toLowerCase() === i.t.toLowerCase())) : []; if (n.items) need(more.length, 'something that is not on the list yet'); return n.items ? edit(n, { items: n.items.concat(more) }) : edit(n, { body: (n.body ? n.body + '\n' : '') + text }); }],
    'note.unitem': ['Remove from list', 'notes', a => { const n = note(a), gone = [].concat(a.items || a.item || []).map(i => line(n, i)); need(gone.length, 'item'); return edit(n, { items: n.items.filter(i => !gone.includes(i)) }); }],
    'note.reword': ['Reword list item', 'notes', a => { const n = note(a), x = line(n, a.item); return edit(x, { t: need(cut(a.to, 300), 'to') }); }],
    'note.untick': ['Untick the whole list', 'notes', a => { const n = note(a); return edit(n, { items: list(n).map(i => Object.assign({}, i, { done: false })) }); }],
    'note.convert': ['Change note type', 'notes', a => { const n = note(a); return oneOf(a.to, ['checklist', 'text'], 'to') === 'checklist' ? (n.items ? () => {} : edit(n, { items: listItems(n.body, []), body: '' })) : n.items ? edit(n, { body: n.items.map(i => i.t).join('\n'), items: null }) : () => {}; }],
    'food.add': ['Add food', 'track', a => { const D = dayEdit(past(a.date)), k = Math.max(0, num(a.kcal, 'kcal')), g = grams(a.grams) || 100; return added(() => D.food, { id: uid(), meal: oneOf(a.meal || mealNow(), ['b', 'l', 'd', 's'], 'meal'), name: need(cut(a.name, 80), 'name'), src: a.src === 'usda' ? 'usda' : 'ai', g, qty: 1, kcal: k, p: macro(a.p), c: macro(a.c), f: macro(a.f), n: { kcal: k } }); }, false,
      a => cut(a.name, 80) + (a.grams ? ' · ' + a.grams + ' g' : '') + ' · ' + Math.round(a.kcal) + ' kcal' + (a.src === 'usda' ? ' · ' + trString('from the food library') : ' · ' + trString('estimate')) + (a.date && a.date !== today() ? ' · ' + a.date : '')],
    'food.move': ['Move food', 'track', a => { const f = inDiary('food', a.id), to = dayEdit(past(a.date)); f.list.splice(f.list.indexOf(f.item), 1); to.food.push(f.item); return () => { to.food.splice(to.food.indexOf(f.item), 1); f.list.push(f.item); }; }],
    'dish.eat': ['Add saved dish', 'track', a => { const d = dish(a), n = Math.max(0.1, Math.min(20, num(a.servings || 1, 'servings'))); if (!d.per) throw new Error('that dish has no values yet. Open it and calculate it first'); const D = dayEdit(past(a.date)); return added(() => D.food, makeRecord(dishFood(d), d.g * n, oneOf(a.meal || mealNow(), ['b', 'l', 'd', 's'], 'meal'))); }],
    'dish.add': ['Save dish', 'track', a => { const T = TK(); T.dishes = T.dishes || []; return added(() => T.dishes, { id: uid(), name: fresh(T.dishes, a.name), ingredients: need(lines([].concat(a.ingredients || '').join('\n')).join('\n').slice(0, 3000), 'ingredients'), method: String(a.method || '').slice(0, 1500), servings: Math.max(1, Math.round(num(a.servings || 1, 'servings'))) }); }],
    'dish.delete': ['Delete dish', 'track', a => removed(() => TK().dishes, dish(a).id), true],
    'water.add': ['Add water', 'track', a => { const D = dayEdit(past(a.date)), n = Math.max(-30, Math.min(30, num(a.glasses || 1, 'glasses'))); return edit(D, { water: Math.max(0, D.water + n) }); }],
    'water.set': ['Set water', 'track', a => edit(dayEdit(past(a.date)), { water: Math.max(0, Math.min(40, num(a.glasses, 'glasses'))) })],
    'exercise.add': ['Add exercise', 'track', a => { const D = dayEdit(past(a.date)); return added(() => D.ex, { id: uid(), name: need(cut(a.name, 80), 'name'), kcal: Math.max(0, num(a.kcal || 0, 'kcal')) }); }],
    'exercise.update': ['Change exercise', 'track', a => edit(inDiary('ex', a.id).item, pick({ name: a.name === undefined ? undefined : need(cut(a.name, 80), 'name'), kcal: a.kcal === undefined ? undefined : Math.max(0, num(a.kcal, 'kcal')) }))],
    'routine.log': ['Count routine', 'track', a => { const r = routine(a), t = moment(past(a.date)), n = Math.max(1, Math.min(20, Math.round(num(a.times || 1, 'times')))); return edit(r, { logs: r.logs.concat(Array.from({ length: n }, (_, i) => t + i)) }); }],
    'routine.unlog': ['Take back a count', 'track', a => { const r = routine(a), day = a.date ? past(a.date) : '', l = r.logs.filter(t => !day || Parse.ymd(new Date(t)) === day); if (!l.length) throw new Error('nothing was counted then'); const t = Math.max(...l), i = r.logs.lastIndexOf(t); return edit(r, { logs: r.logs.filter((_, k) => k !== i) }); }],
    'timer.add': ['Add timer', 'track', a => { const s = a.date ? new Date(past(a.date) + 'T' + (hm(a.time) || '00:00')).getTime() : Date.now(); return added(() => TK().timers, { id: uid(), name: need(cut(a.name, 80), 'name'), start: Math.min(s, Date.now()), history: [] }); }],
    'timer.start': ['Change start', 'track', a => { const t = by(TK().timers, a.id), s = new Date(past(need(a.date, 'date')) + 'T' + (hm(a.time) || '00:00')).getTime(); if (s > Date.now()) throw new Error('that time is still to come'); return edit(t, { start: s }); }],
    'measure.log': ['Log measurement', 'track', a => { const m = metric(a); return edit(m, { entries: m.entries.concat({ t: moment(past(a.date)), v: num(a.value, 'value') }) }); }],
    'measure.fix': ['Correct measurement', 'track', a => { const m = metric(a), d = past(a.date), l = m.entries.filter(e => Parse.ymd(new Date(e.t)) === d); if (!l.length) throw new Error('nothing was measured on ' + d); const x = l.sort((p, q) => q.t - p.t)[0]; return edit(m, { entries: m.entries.map(e => (e === x ? { t: e.t, v: num(a.value, 'value') } : e)) }); }],
    'measure.unlog': ['Delete measurement entry', 'track', a => { const m = metric(a), d = past(a.date), l = m.entries.filter(e => Parse.ymd(new Date(e.t)) !== d); if (l.length === m.entries.length) throw new Error('nothing was measured on ' + d); return edit(m, { entries: l }); }, true],
    'measure.update': ['Change measurement', 'track', a => edit(metric(a), pick({ name: a.newName === undefined ? undefined : need(cut(a.newName, 80), 'name'), unit: a.unit === undefined ? undefined : cut(a.unit, 12), goal: a.goal === undefined ? undefined : a.goal === '' || a.goal === 'none' ? null : num(a.goal, 'goal') }))],
    'payment.update': ['Change payment', 'money', a => { const t = by(MD().tx, a.id), x = MD().accounts.find(y => y.id === t.acc), was = x && x.balance, amount = a.amount === undefined ? undefined : money2(num(a.amount, 'amount'));
      if (t.debt && amount !== undefined) throw new Error('that payment is linked to a debt. Delete it and add it again');
      const undo = edit(t, pick({ amount, name: a.name === undefined ? undefined : need(cut(a.name, 80), 'name'), date: a.date === undefined ? undefined : ymd(a.date), cat: a.category === undefined ? undefined : oneOf(a.category, [...CATS, 'Income', 'Transfer'], 'category') })); const old = amount === undefined ? 0 : amount;
      // the balance of an account kept by hand moves with it
      if (amount !== undefined && t.src === 'manual' && x) { undo(); const diff = old - t.amount; x.balance = money2(x.balance + diff); const redo = edit(t, pick({ amount, name: a.name === undefined ? undefined : cut(a.name, 80), date: a.date === undefined ? undefined : ymd(a.date) })); return settled(() => { redo(); x.balance = was; }); }
      return settled(undo); }, true],
    'account.move': ['Move money', 'money', a => { const two = MD().accounts.length === 2, other = n => (two ? (MD().accounts.find(x => x.name.toLowerCase() !== cut(n, 60).toLowerCase()) || {}).name : undefined), from = named(MD().accounts, a.from || other(a.to), 'account'), to = named(MD().accounts, a.to || other(a.from), 'account'), v = Math.abs(num(a.amount, 'amount')); if (from === to) throw new Error('two different accounts are needed'); need(v, 'amount');
      const date = ymd(a.date) || today(), got = money2(toBase(v, from.currency, date) / (rateOn(to.currency, date) || 1)), b = [from.balance, to.balance], tx = [{ id: uid(), acc: from.id, date, amount: -v, currency: from.currency, name: 'To ' + to.name, cat: 'Transfer', src: 'manual' }, { id: uid(), acc: to.id, date, amount: got, currency: to.currency, name: 'From ' + from.name, cat: 'Transfer', src: 'manual' }];
      from.balance = money2(from.balance - v); to.balance = money2(to.balance + got); MD().tx.push(...tx); return settled(() => { from.balance = b[0]; to.balance = b[1]; MD().tx = MD().tx.filter(t => !tx.includes(t)); }); }, true],
    'debt.pay': ['Pay off debt', 'money', a => { const x = named(MD().accounts, a.account, 'account'), d = named(MD().assets.filter(y => y.group === 'debt'), a.debt, 'debt'), v = Math.abs(num(a.amount, 'amount')); need(v, 'amount'); const was = [x.balance, d.value], paid = money2(Math.min(d.value, v * ((rateOn(x.currency) || 0) / (rateOn(d.currency) || 1))));
      const t = { id: uid(), acc: x.id, date: ymd(a.date) || today(), amount: -v, currency: x.currency, name: cut(a.name, 80) || d.name, cat: 'Debt', src: 'manual', debt: d.id, paid }; x.balance = money2(x.balance - v); d.value = money2(d.value - paid); MD().tx.push(t); return settled(() => { x.balance = was[0]; d.value = was[1]; MD().tx = MD().tx.filter(y => y !== t); }); }, true],
    'forecast.set': ['Change forecast', 'money', a => { const P = planOf(), f = pick({ years: a.years === undefined ? undefined : Math.max(1, Math.min(50, Math.round(num(a.years, 'years')))), save: a.save === undefined ? undefined : num(a.save, 'save'), invest: a.invest === undefined ? undefined : Math.max(0, num(a.invest, 'invest')), lump: a.lump === undefined ? undefined : Math.max(0, num(a.lump, 'lump')), rate: a.rate === undefined ? undefined : Math.max(-20, Math.min(30, num(a.rate, 'rate'))) }); need(Object.keys(f).length, 'years, save, invest, lump or rate'); return edit(P, f); }],
    'page.look': ['Change the look of one page', '', a => { const page = oneOf(pageId(a.page), PAGES.concat('settings'), 'page'), key = oneOf(a.key, [...Object.keys(LOOK_OPTIONS), 'accent'], 'key'), value = key === 'accent' ? oneOf(a.value, ACCENTS.map(x => x[0]), 'accent') : oneOf(a.value, LOOK_OPTIONS[key][1].map(x => x[0]), key); const was = S.look.pages[page]; S.look.pages[page] = Object.assign({}, was, { [key]: value }); return () => { if (was) S.look.pages[page] = was; else delete S.look.pages[page]; }; }],
    'reminders.set': ['Change reminders', '', a => { const was = Remind.options(); if (a.on === undefined && a.sound === undefined) throw new Error('give on or sound, true or false'); Remind.set(pick({ on: typeof a.on === 'boolean' ? a.on : undefined, sound: typeof a.sound === 'boolean' ? a.sound : undefined })); return () => Remind.set({ on: was.on, sound: was.sound }); }]
  };
  function dayPlan(a) {
    const from = clock(a.from), until = a.until === '24:00' ? 1440 : clock(a.until); if (until <= from) throw new Error('until must be later than from');
    const r = Planner.plan({ tasks: plannable(), events: [...todaysEvents(), ...timedFor(today()).filter(x => !x.done)], blocks: todaysBlocks(), now: Math.max(nowMin(), from), dayStart: from, dayEnd: until });
    if (!r.blocks.length && !r.unplaced.length) throw new Error('there are no tasks for today to plan'); return r;
  }

  const HELP = {
    plan: '"tag" and "label" mean labels (task.update{id,labels:[..]}), "under" or "section" means section. priority 1 is the highest, 4 is none. task.add also takes deadline; task.sub{id,titles:[..]} (smaller steps inside a task); task.deadline{id,date}; task.comment{id,text}; task.describe{id,text,mode:add|replace} (the description of a task); task.clear{id,fields:[due|time|project|section|deadline|repeat|remind|notes|labels|priority]} (takes something off a task); task.copy{id,due?,title?}\n'
      + 'section.add{project,names:[..]}; section.rename{project,name,newName}; section.delete{project,name}; project.describe{name,text,mode:add|replace}; plan.day{from:HH:MM,until:HH:MM} (puts today\'s tasks into free time today)',
    notes: 'note.append{id,text} (adds lines to the end; use this, not note.update, to add something); note.unitem{id,items:[..]} (takes lines off a checklist); note.reword{id,item,to}; note.untick{id} (unticks everything); note.convert{id,to:checklist|text}',
    mail: 'mail.snooze{id,date,time?} (comes back into the inbox then); mail.restore{id} (back to the inbox); mail.draft{id?,to?,subject?,body} (opens a finished reply or new email for the person to check and send themselves; id is the email that is answered; write as the person, never as Anna, and end without a name unless you know theirs); folder.nest{name,parent}',
    track: 'food.add{name,grams,kcal,meal:b|l|d|s,date?} (grams and kcal for the whole amount eaten); food.move{id,date}; dish.eat{name,servings?,meal?,date?} (a saved dish); dish.add{name,ingredients:[..],servings?}; dish.delete{name}; water.add{glasses,date?}; water.set{glasses,date?}; exercise.add{name,kcal,date?}; exercise.update{id,name?,kcal?}\n'
      + 'routine.log{id,times?,date?}; routine.unlog{id,date?}; timer.add{name,date?} (counts the time since something began or was given up, such as quitting smoking); timer.start{id,date,time?} (corrects when it began); routine.add is for something done a number of times a day, week or month; measure.log{id,value,date?}; measure.fix{id,date,value} (corrects an entry); measure.unlog{id,date}; measure.update{id,newName?,unit?,goal?}. date is a past day, only when they name one',
    money: 'payment.update{id,amount?,name?,date?,category?}; account.move{from,to,amount,date?} (between their own accounts); debt.pay{account,debt,amount,date?}; forecast.set{years?,save?,invest?,lump?,rate?} (the long-term plan, all numbers: invest is the amount invested each month, save the amount saved each month, lump invested once now, rate the return in %; like {"op":"forecast.set","invest":150,"rate":4}; only what they name)',
    app: 'page.look{page,key,value} (one page only, same keys as look.set); reminders.set{on?,sound?}'
  };

  // Food gets real values from the library, or from a dish they saved, instead of the model's guess.
  async function prepare(list, text) {
    // money paid towards a debt they keep in GRO also lowers that debt
    list = list.map(c => { const v = +c.amount, debts = c.op === 'payment.add' && v < 0 ? Facts.best((S.money.assets || []).filter(a => a.group === 'debt'), Facts.terms(text || ''), a => a.name) : []; if (debts.length === 1) return pick({ op: 'debt.pay', account: c.account, debt: debts[0].name, amount: -v, date: c.date });
      // money that came or went once is a payment, not a monthly item
      if (c.op === 'money.add' && (S.money.accounts || []).length === 1 && !/\b(?:every|each|monthly|months?|yearly|years?|regular\w*|salary|wage|contract|rent|subscription|weekly)\b/i.test(text || '')) return pick({ op: 'payment.add', account: S.money.accounts[0].name, name: c.name, amount: (c.kind === 'in' ? 1 : -1) * Math.abs(+c.amount) });
      return c; });
    if (!list.some(c => c.op === 'food.add')) return list;
    let lib = false; try { await Promise.race([loadLib('fooddata'), new Promise((_, no) => setTimeout(() => no(new Error('late')), 6000))]); lib = !!window.FOODDB; } catch (e) { /* the estimate stays */ }
    return list.map(c => {
      if (c.op !== 'food.add' || !c.name) return c;
      const d = (TK().dishes || []).find(x => x.per && x.name.toLowerCase() === String(c.name).toLowerCase()); if (d) return pick({ op: 'dish.eat', name: d.name, meal: c.meal, date: c.date });
      const g = +c.grams; if (!lib || !(g > 0)) return c;
      const plain = String(c.name).toLowerCase().replace(/\b(?:\d+|a|an|some|small|large|big|medium|fresh|cooked|slices?|pieces?|cups?|bowls?|plates?|glass(?:es)?|of|with|and|two|three|four)\b/g, ' ').trim(), hit = searchLibrary(plain, 1)[0]; if (!hit || !hit.per.kcal) return c;
      const at = k => (hit.per[k] == null ? undefined : Math.round(hit.per[k] * g) / 100), kcal = at('kcal'), guess = +c.kcal;
      if (guess > 0 && (kcal > guess * 2.2 || kcal < guess / 2.2)) return c;   // another food that only shares the word
      return Object.assign({}, c, { kcal, p: at('p'), c: at('c'), f: at('f'), src: 'usda' });
    });
  }

  // ---- opening pages ----
  const NAMES = { calendar: 'today', diary: 'track', food: 'track', mail: 'mail', mails: 'mail', email: 'mail', emails: 'mail', inbox: 'mail', notes: 'notes', note: 'notes', tasks: 'tasks', task: 'tasks', 'to-do': 'tasks', todos: 'tasks', track: 'track', tracker: 'track', health: 'track', fitness: 'track', money: 'money', finances: 'money', settings: 'settings', anna: 'anna', today: 'today' };
  const pageId = v => NAMES[String(v || '').toLowerCase()] || String(v || '').toLowerCase();
  const OPEN = /^\W*(?:(?:hey|hi|ok(?:ay)?|please|now|and|can you|could you|will you|anna)[\s,]+)*(?:open|go to|take me to|bring up|jump to|show(?: me)?|let me see|let'?s see)\s+(?:up\s+)?(.{2,80}?)(?:\s+please)?\W*$/i;
  // what they want to see: {name, go}; null when it is no request to open something
  function find(text) {
    const m = OPEN.exec(String(text)); if (!m || text.split(/\s+/).length > 14 || /\b(?:how|why|what|when|which|and then|add|if)\b/i.test(m[1])) return null;
    const show = /^(?:show|let)/i.test(text.replace(/^\W*(?:(?:hey|hi|ok(?:ay)?|please|now|and|can you|could you|will you|anna)[\s,]+)*/i, ''));
    const q = m[1].toLowerCase().replace(/\b(?:my|the|a|an|page|view|on|in|for|of|please)\b/g, ' ').replace(/\s+/g, ' ').trim(), to = (hash, fn) => () => { if (fn) fn(); if (location.hash === hash) App.render(); else location.hash = hash; }, see = Brain.options().see;
    const day = Job.dateIn(q, '', true) || (/^(?:today|calendar today)$/.test(q) ? today() : '') || (/\byesterday\b/.test(q) ? shiftDay(today(), -1) : ''), mode = (/\b(day|week|month|year)\b/.exec(q) || [])[1], words = Facts.terms(q);
    if ((day && !/\b(?:emails?|mails?|notes?|spend\w*|payments?)\b/.test(q) && (!show || q.split(' ').length < 4)) || (mode && /\bcalendar\b|^(?:this |next |last )?(?:week|month|year)$/.test(q))) {
      if (!see.plan) return null; const d = day || (/next/.test(q) ? Facts.span('next ' + mode) : /last/.test(q) ? Facts.span('last ' + mode) : {}).from || today();
      return { name: trString('Calendar') + ' · ' + new Date(d + 'T00:00').toLocaleDateString(LC(), { weekday: 'long', day: 'numeric', month: 'long' }), go: to('#today', () => { TodayUI.mode = mode || 'day'; TodayUI.date = d === today() ? '' : d; TodayUI.proposal = null; }) };
    }
    const TABS = { overview: 'overview', 'cash flow': 'flow', spending: 'flow', accounts: 'accounts', wealth: 'wealth', 'net worth': 'wealth', forecast: 'plan' }, tab = Object.keys(TABS).find(k => q === k || q === 'money ' + k || q === k + ' money'); if (tab && see.money) return { name: trString('Money'), go: to('#money', () => { MoneyUI.tab = TABS[tab]; }) };
    const T3 = { routines: 'routines', streaks: 'mastery', fitness: 'fitness', 'food diary': 'fitness' }; if (T3[q] && see.track) return { name: trString('Track'), go: to('#track', () => { TrackUI.tab = T3[q]; }) };
    const sub = SUBPAGES.find(s => q === s[1].toLowerCase() + ' settings' || q === 'settings ' + s[1].toLowerCase() || (q === s[1].toLowerCase() && !NAMES[q])); if (sub) return { name: trString('Settings') + ' · ' + trString(sub[1]), go: to('#settings', () => { SetUI.sub = sub[0]; }) };
    if (NAMES[q] && (!show || q.split(' ').length < 2)) return { name: trString(PAGE_NAMES[NAMES[q]] || 'Settings'), go: to('#' + NAMES[q]) };
    if (!words.length) return null;
    const p = S.projects.find(x => x.name.toLowerCase() === q.replace(/\bproject\b/, '').trim()); if (p && see.plan) return { name: p.name, go: to('#tasks', () => { TaskUI.view = 'project:' + p.name; }) };
    // one thing by its name; when several fit she tells about them instead
    const kinds = [[/\b(?:emails?|mails?|message)\b/, 'mail', S.mail || [], x => x.from + ' ' + x.subject], [/\bnotes?\b|\blist\b/, 'notes', S.notes.filter(n => !n.trashed), x => x.title], [/\btasks?\b/, 'plan', S.tasks.filter(t => !t.done), x => x.title]], said = kinds.filter(k => k[0].test(q)), look = said.length ? said : show ? [] : kinds;
    const own = words.filter(w => !/^(?:message|task|item)$/.test(w)), hits = own.length ? look.filter(k => see[k[1]]).flatMap(k => Facts.best(k[2], own, k[3]).filter(x => Facts.score(own, k[3](x)) === own.length).map(x => [k[1], x])) : []; if (!hits.length) return null;
    const [area, x] = hits.length > 1 && hits[0][0] === 'mail' ? hits.sort((a, b) => String(b[1].date).localeCompare(String(a[1].date)))[0] : hits[0]; if (hits.length > 1 && area !== 'mail') return null;
    if (area === 'mail') return { name: x.subject, go: () => { to('#mail')(); setTimeout(() => { showMail(x.folder, x.folder === 'filed' ? x.dir : ''); MailUI.sel = x.id; drawMail(); }, 200); } };
    if (area === 'notes') return { name: x.title, go: () => { to('#notes')(); setTimeout(() => openNote(x), 200); } };
    return { name: x.title, go: () => { to('#tasks')(); setTimeout(() => openTask(x.id), 200); } };
  }
  Hands.extend(OPS);
  return { HELP, pageId, prepare, find, pages: LV };
})();
