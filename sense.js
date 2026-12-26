// Checks what the model wants to change against what the person really said, before any button is shown:
// nothing nobody asked for, the right one of two things that look alike, and a short question when it cannot be known.
const Sense = (() => {
  const kindOf = op => String(op).split('.')[0];
  const POOLS = {
    task: () => S.tasks, note: () => S.notes.filter(n => !n.trashed), routine: () => TK().routines, timer: () => TK().timers, measure: () => TK().metrics,
    payment: () => MD().tx, money: () => MD().items, asset: () => MD().assets, goal: () => MD().goals, mail: () => S.mail || [],
    food: () => Object.values(TK().diary || {}).flatMap(d => d.food || []), exercise: () => Object.values(TK().diary || {}).flatMap(d => d.ex || []), dish: () => TK().dishes || [], section: () => []
  };
  const pool = op => { const p = POOLS[kindOf(op)]; return p ? p() : []; };
  const nameOf = x => (x ? x.title || x.name || [x.from, x.subject].filter(Boolean).join(' ') || Facts.bodyOf(x).slice(0, 80) : '');
  const itemOf = c => (c.id === undefined ? null : pool(c.op).find(x => x.id === c.id) || null);
  const ALL = /\b(?:all|every|everything|both|each|any|overdue|the rest|these|those|them|others?|remaining|alle[ns]?|beide|jede[nrs]?|überfällig\w*)\b/i;
  const CHANGE = /\b(?:move|change|reschedule|postpone|push|shift|make|rename|update|instead|earlier|later|delete|remove|cancel|forget|done|finished|completed?|tick\w*|mark|is now|moved|set|put|edit|rewrite|add|clear|undo|drop|verschieb\w*|änder\w*|lösch\w*|erledigt|setz\w*|hak\w*|doch|lieber)\b/i;
  const label = (op, x) => (kindOf(op) === 'task' ? Facts.lineOf(x) + (x.project ? ' · ' + x.project : '') : kindOf(op) === 'payment' ? x.date + ' ' + x.name + ' ' + moneyFmt(x.amount, x.currency) : kindOf(op) === 'mail' ? x.from + ': ' + x.subject + ' · ' + Facts.nice(Parse.ymd(new Date(x.date))) : kindOf(op) === 'note' ? '"' + (x.title || Facts.bodyOf(x).slice(0, 50)) + '" · ' + Facts.nice(Parse.ymd(new Date(x.created))) : nameOf(x)).slice(0, 140);

  // Things of the same kind that the person's words fit just as well as the one the model took.
  function twins(c, text, o) {
    const x = itemOf(c); if (!x || !['task', 'note', 'payment', 'mail', 'routine', 'timer', 'food'].includes(kindOf(c.op)) || ALL.test(text)) return null;
    if ((o.recent || []).includes(c.id)) return null;   // what they were just talking about
    // the words that name this thing, without those that say where it goes
    const goal = Facts.terms(Object.entries(c).filter(([k]) => !/^(?:op|id|title|name|item)$/.test(k)).map(([, v]) => v).join(' ')), hits = Facts.terms(text).filter(w => Facts.score([w], nameOf(x))), own = hits.filter(w => !goal.some(g => Facts.score([w], g))), words = own.length ? own : hits, mine = words.length; if (!mine) return null;
    const taken = new Set((o.list || []).filter(k => k !== c && k.id !== c.id).map(k => k.id));
    const live = pool(c.op).filter(y => kindOf(c.op) !== 'task' || !!y.done === !!x.done || c.op === 'task.update'), same = live.filter(y => (kindOf(c.op) !== 'task' || !y.done || x.done) && !taken.has(y.id) && Facts.score(words, nameOf(y)) >= mine);
    if (same.length < 2) return null;
    const low = text.toLowerCase(), full = same.filter(y => low.includes(nameOf(y).toLowerCase())).sort((a, b) => nameOf(b).length - nameOf(a).length);
    // one of them is called exactly what they said
    if (full.length && nameOf(full[0]).length > 2 && !same.some(y => y !== full[0] && nameOf(y).toLowerCase() === nameOf(full[0]).toLowerCase())) return same.length > 1 && full[0] !== x ? [full[0]] : null;
    // or a day or time they named tells them apart; the day it goes TO does not count
    const days = [...(o.days || [])].filter(d => d !== c.due), dated = same.filter(y => (y.due && days.includes(y.due)) || (y.date && days.includes(String(y.date).slice(0, 10))) || (y.time && y.time !== c.time && Job.timeIn(text) === y.time)); if (dated.length === 1) return dated[0] === x ? null : dated;
    if (/\b(?:last|latest|newest|recent)\b/i.test(text)) return null;
    return same;
  }

  // Is this change about something they mentioned? Only used to throw out extras, never the one thing they asked for.
  function meant(c, text, o) {
    const x = itemOf(c), words = Facts.terms(text + ' ' + (o.before || '')), kind = kindOf(c.op);
    if (x) {
      if (ALL.test(text) || (o.recent || []).includes(c.id) || Facts.score(words, nameOf(x) + ' ' + (x.project || '') + ' ' + (x.cat || '') + ' ' + (x.addr || ''))) return true;
      if (kind === 'note' && Facts.score(words, Facts.bodyOf(x))) return true;
      if (kind === 'task' && x.due && ((o.days || []).includes(x.due) || (x.due < today() && /\b(?:late|old|past)\b/i.test(text)) || x.labels.some(l => words.includes(l.toLowerCase())))) return true;
      if (kind === 'mail' && ((x.subject + ' ' + x.body).length && Facts.score(words, x.subject + ' ' + x.body))) return true;
      return kind !== 'task' && kind !== 'note' && kind !== 'mail' && kind !== 'payment';   // a routine or measure is often said with another word
    }
    if (c.op === 'task.add' || c.op === 'note.add') { const t = String(c.title || c.text || ''); return !Facts.terms(t).length || Facts.score(Facts.terms(t), text + ' ' + (o.before || '') + ' ' + (o.source || '')) > 0; }
    return true;
  }

  // "actually make that 5": five o'clock, or five hours?
  function vague(text, last) {
    const m = /^\W*(?:(?:no|nah|actually|sorry|wait|hm+|please|and|oh|better|rather)[\s,]+)*(?:(?:make|change|set) (?:it|that|this)(?: to)?|(?:it'?s|its)|to)?\s*(\d{1,2})(?:\s*(?:instead|then|please|actually|rather))*\W*$/i.exec(text);
    const acts = ((last && last.acts) || []).filter(a => /^task\.(?:add|update)$/.test(a.op) && (a.state === 'wait' || a.state === 'done')); if (!m || acts.length !== 1) return null;
    const a = acts[0], n = +m[1], long = +a.args.mins || (+a.args.hours || 0) * 60, time = a.args.time; if (!n || !time || !long || n > 24) return null;
    const item = a.state === 'done' ? S.tasks.find(t => t.title === (a.args.title || '') || t.id === a.args.id) : null; if (a.state === 'done' && !item) return null;
    const clock = pad2(n < 12 && +time.slice(0, 2) >= 12 ? n + 12 : n % 24) + ':00', mins = long < 60 ? n : n * 60; if (clock === time || mins === long) return null;
    const make = patch => (a.state === 'wait' ? [Object.assign({ op: a.op }, a.args, patch, patch.mins ? { hours: undefined } : {})] : [Object.assign({ op: 'task.update', id: item.id }, patch)]);
    return { ask: 'Do you mean the time or how long it takes?', replaces: a.state === 'wait' ? a.id : '', options: [{ label: 'Start at ' + clock, changes: make({ time: clock }) }, { label: long < 60 ? 'Takes ' + n + ' minutes' : 'Takes ' + n + ' hours', changes: make({ mins }) }] };
  }

  // "delete the old test task and mark buy brushes as done": when both landed on one thing, the forgotten one gets its own back
  const VERBS = { delete: /\b(?:delete|remove|get rid|cancel|drop|throw)\b/, trash: /\b(?:delete|remove|trash)\b/, done: /\b(?:done|tick\w*|mark|finish\w*|complete\w*|check(?:ed)? off)\b/, update: /\b(?:move|change|push|make|set|rename|reschedule|postpone|put)\b/, archive: /\barchive\b/, move: /\b(?:move|put|file)\b/ };
  function swapped(list, text) {
    const twice = list.filter(c => c.id !== undefined && list.some(k => k !== c && k.id === c.id && k.op !== c.op && kindOf(k.op) === kindOf(c.op))); if (twice.length !== 2) return list;
    const low = text.toLowerCase(), free = pool(twice[0].op).filter(x => !list.some(c => c.id === x.id) && !x.done && nameOf(x).length > 2 && low.includes(nameOf(x).toLowerCase())); if (free.length !== 1) return list;
    const bits = low.split(/\b(?:and|then|also)\b|[,;.]/), bit = bits.find(b => b.includes(nameOf(free[0]).toLowerCase())) || '', fit = twice.filter(c => (VERBS[c.op.split('.')[1]] || /$^/).test(bit)); if (fit.length !== 1) return list;
    return list.map(c => (c === fit[0] ? Object.assign({}, c, { id: free[0].id }) : c));
  }

  // The whole check. Gives the list to offer, a question with buttons when two things fit, and what to tell the model when it mixed something up.
  function check(list, text, o) {
    const wrong = [], out = []; let choice = null;
    let kept = list.length > 1 ? list.filter(c => meant(c, text, o)) : list.slice(); if (!kept.length) kept = list.slice();
    kept = swapped(kept, text); o = Object.assign({}, o, { list: kept });
    for (const c of kept) {
      const x = itemOf(c);
      // while she waits for a time or length, only the thing being prepared and what they name now
      if (o.pending && x && !Facts.score(Facts.terms(text), nameOf(x))) continue;
      // "read the newest mail" means tell me, not tick it as read
      if (c.op === 'mail.read' && !/\b(?:mark|set|flag|as read|all read)\b/i.test(text)) continue;
      // "dentist check on friday" is something new, although there is a "Dentist"
      if (x && c.op === 'task.update' && (c.due || c.time) && !Object.keys(c).some(k => !/^(?:op|id|title|due|time|hours|mins)$/.test(k)) && !CHANGE.test(text) && !(o.recent || []).includes(c.id) && !o.pending) {
        const extra = Facts.terms(text).filter(w => !Facts.score([w], nameOf(x)) && !/^\d/.test(w)); if (extra.length) { wrong.push(JSON.stringify(c) + ' is not right: they speak of something new, not of the existing "' + nameOf(x).slice(0, 60) + '". Use task.add with the name they say.'); continue; }
      }
      // "brushes can wait till the weekend" moves what is there
      if (c.op === 'task.add' && !o.pending && /\b(?:can wait|wait (?:till|until)|not before|put off|hold off)\b/i.test(text) && (o.days || []).length === 1) { const old = Facts.best(S.tasks.filter(t => !t.done), Facts.terms(text), t => t.title); if (old.length === 1) { out.push({ op: 'task.update', id: old[0].id, due: o.days[0] }); continue; } }
      // "note to self: ..." is a note of its own
      if (/^note\.(?:append|item|update)$/.test(c.op) && x && /\bnote to (?:self|me|myself)\b|\b(?:make|write|take) (?:me )?a note\b/i.test(text) && !Facts.score(Facts.terms(text), x.title || '')) { out.push({ op: 'note.add', text: String(text).replace(/^\W*(?:(?:hey|anna|please|can you)[\s,]+)*(?:note to (?:self|me|myself)|(?:make|write|take) (?:me )?a note(?: (?:that|for me))?)[\s,:-]*/i, '').trim() }); continue; }
      // groceries belong on the shopping list they keep
      if (c.op === 'task.add' && !o.pending && !c.due && !c.time && /\bfrom the (?:shop|store|supermarket|grocer\w*)\b|\bgrocer(?:y|ies)\b|\bshopping list\b/i.test(text)) { const n = S.notes.find(y => !y.trashed && y.items && /shop|grocer/i.test(y.title)); if (n) { out.push({ op: 'note.append', id: n.id, text: String(c.title).replace(/^\s*(?:buy|get|pick up)\s+/i, '').split(/\s*(?:,|\band\b|&)\s*/i).filter(Boolean).join('\n') }); continue; } }
      if (c.op === 'task.add' && !o.pending && /\b\d+(?:[.,]\d+)?\s*(?:€|euros?|eur|pounds?|£)?\s*(?:a|per|every|each) (?:year|month)\b/i.test(text)) {
        const m = /\b(\d+(?:[.,]\d+)?)\s*(?:€|euros?|eur|pounds?|£)?\s*(?:a|per|every|each) (year|month)\b/i.exec(text), d = c.due || (o.days || [])[0] || ''; out.push(Object.assign({ op: 'money.add', kind: /\b(?:earn|salary|wage|get paid|income|i get)\b/i.test(text) ? 'in' : 'out', name: String(c.title).replace(/^\s*(?:pay|renew)\s+/i, ''), amount: +m[1].replace(',', '.'), every: m[2].toLowerCase() }, d ? { day: +d.slice(8) } : {}, d && /year/i.test(m[2]) ? { month: +d.slice(5, 7) } : {})); continue; }
      if (c.op === 'task.add' && !o.pending && /\b(?:\w+) times (?:a|per|every) (?:day|week|month)\b/i.test(text)) { wrong.push(JSON.stringify(c) + ' is not right: something done a number of times a day, week or month is a routine. Use routine.add{name,target,period}.'); continue; }
      if (c.op === 'task.add' && !o.pending && /\b(?:quit|gave up|stopped)\b.*\b(?:count|track|since|timer|streak)\b|\b(?:count|track)\b.*\b(?:since|days)\b/i.test(text)) { wrong.push(JSON.stringify(c) + ' is not right: this counts the time since something. Use timer.add{name,date}.'); continue; }
      // "the invoice to Weber has a deadline": that one is already there
      if (c.op === 'task.add' && !o.pending && !/\b(?:add|new|another|create|also need|remind|every|again)\b/i.test(text)) {
        const mine = Facts.terms(c.title), old = mine.length ? S.tasks.filter(t => !t.done && mine.length && Facts.score(mine, t.title) === mine.length) : []; if (old.length === 1 && (/\bthe\b/i.test(text) || old[0].title.toLowerCase() === String(c.title || '').trim().toLowerCase())) { if (c.due || c.time) { const { title, project, ...rest } = c; out.push(Object.assign(rest, { op: 'task.update', id: old[0].id })); continue; } wrong.push(JSON.stringify(c) + ' is not right: "' + old[0].title.slice(0, 60) + '" already exists. Change that one, with its id and the operation that fits (task.deadline, task.update, ...).'); continue; }
      }
      // a note of that name is there already: it goes into that one
      if (c.op === 'note.add' && c.title && c.text && !/\bnew (?:note|list|checklist)\b/i.test(text)) { const n = S.notes.find(y => !y.trashed && y.title && y.title.trim().toLowerCase() === String(c.title).trim().toLowerCase().replace(/ (?:list|note)$/, '') || (!y.trashed && y.title && y.title.trim().toLowerCase() === String(c.title).trim().toLowerCase())); if (n) { out.push({ op: 'note.append', id: n.id, text: n.items ? String(c.text).replace(/\s*\[ ?\]\s*/g, '\n').trim() : c.text }); continue; } }
      // "take milk off the list" is never an addition
      if (/^note\.(?:item|append)$/.test(c.op) && x && x.items && /\b(?:take|remove|delete|cross|strike|drop|get rid)\b/i.test(text) && !/\badd\b/i.test(text)) { const want = String(c.item || c.text || '').replace(/^\s*\[.?\]\s*/, '').trim().toLowerCase(), hit = x.items.find(i => i.t.trim().toLowerCase() === want); if (hit) { out.push({ op: 'note.unitem', id: c.id, items: [hit.t] }); continue; } }
      if (c.op === 'look.set') { const m = /\b(calendar|mail|notes|tasks|track|money|anna|settings)\s+page\b|\b(?:only|just) (?:on|for|in) (?:the |my )?(calendar|mail|notes|tasks|track|money|settings)\b|\b(?:on|for|in) (?:the |my )?(calendar|mail|notes|tasks|track|money|settings)(?: page)? only\b/i.exec(text), page = m && (m[1] || m[2] || m[3]); if (page) { out.push(Object.assign({}, c, { op: 'page.look', page: page.toLowerCase() })); continue; } }
      const t = twins(c, text, o);
      if (t && t.length === 1) { out.push(Object.assign({}, c, { id: t[0].id })); continue; }
      // the model took all of them, or a question is already open
      if (t && !choice && !t.every(y => kept.some(k => k.op === c.op && k.id === y.id))) { choice = { ask: 'Which one do you mean?', options: t.slice(0, 8).map(y => ({ label: label(c.op, y), id: y.id, changes: [Object.assign({}, c, { id: y.id })] })) }; continue; }
      out.push(c);
    }
    return { list: out, choice, wrong };
  }

  // Their answer to such a question: "the second", "the one on friday", "both"
  function answer(choice, text) {
    const o = choice.options, s = String(text).toLowerCase().trim(); if (!o || /\?/.test(s) || s.split(/\s+/).length > 9) return null;
    if (/^\W*(?:none|neither|no|cancel|forget it|never ?mind|leave it)\b/.test(s)) return [];
    if (/\b(?:both|all|all of them|every one)\b/.test(s) && o[0].id) return o.flatMap(x => x.changes);
    if (o[0].id === undefined) { const i = /\b(?:time|start|o'?clock|at|clock|when)\b|:\d\d|\b[ap]m\b/.test(s) ? 0 : /\b(?:long|takes?|length|duration|hours?|minutes?|mins?|h)\b/.test(s) ? 1 : -1; if (i >= 0) return o[i].changes; }
    const nth = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth'].findIndex(w => new RegExp('\\b' + w + '\\b').test(s)), last = /\blast one\b|^\W*(?:the )?last\W*$/.test(s) ? o.length - 1 : -1, bare = /^\W*(?:number |no\.? ?|option )?(\d)\W*$/.exec(s);
    const i = nth >= 0 ? nth : last >= 0 ? last : bare ? +bare[1] - 1 : -1; if (o[i]) return o[i].changes;
    const day = Job.dateIn(s, '', true), time = Job.timeIn(s), items = o.map(x => (x.id ? pool(x.changes[0].op).find(y => y.id === x.id) : null));
    const hit = o.filter((x, k) => items[k] && ((day && (items[k].due === day || String(items[k].date || '').slice(0, 10) === day)) || (time && items[k].time === time))); if (hit.length === 1) return hit[0].changes;
    const words = Facts.terms(s), sc = o.map(x => Facts.score(words, x.label)), top = Math.max(...sc); return top > 0 && sc.filter(x => x === top).length === 1 ? o[sc.indexOf(top)].changes : null;
  }
  return { check, vague, answer, nameOf, itemOf, pool, label };
})();
