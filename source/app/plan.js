// Anna's draft plans: a job broken into tasks that the person edits and confirms. Nothing is created until they press Create.
// Also the optional "Hey Anna" trigger.
const Plan = (() => {
  const num = v => { const n = Number(String(v == null ? '' : v).replace(',', '.')); return isFinite(n) ? n : 0; };
  const text = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);
  const day = v => (/^\d{4}-\d\d-\d\d$/.test(v || '') ? v : '');
  const clock = v => (/^([01]\d|2[0-3]):[0-5]\d$/.test(v || '') ? v : '');
  const addDay = (d, n) => Parse.ymd(Parse.addDays(new Date(d + 'T00:00'), n));
  const weekend = d => [0, 6].includes(new Date(d + 'T00:00').getDay());
  const minutes = t => Math.max(15, Math.ceil(t.hours / t.people * 4) * 15);
  const hhm = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');

  // There is no preset work day: it is what the person said for this job or what is in memory, otherwise Anna asks.
  // (A plan made before this, without one, fills the calendar's day.)
  const workDay = v => (num(v) > 0 ? Math.max(1, Math.min(16, num(v))) : Math.max(1, ((S.dayEnd || 1080) - (S.dayStart || 540)) / 60));
  const WORDS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
  const NUMBER = '(\\d{1,2}(?:[.,]\\d)?|' + WORDS.join('|') + ')';
  const asNumber = w => (WORDS.includes(w.toLowerCase()) ? WORDS.indexOf(w.toLowerCase()) + 1 : num(w));
  // "seven-hour clean work days", "7 hours a day", "7-Stunden-Tage", "6,5 Stunden pro Tag"
  const DAY_LENGTH = [new RegExp('\\b' + NUMBER + '[\\s-]*(?:hours?|hrs?|h|stunden?)[\\s-]*(?:(?:clean|full|net|of)[\\s-]+)?(?:(?:work(?:ing)?|arbeits)[\\s-]*)?(?:days?\\b|tage?\\b)', 'i'),
    new RegExp('\\b' + NUMBER + '\\s*(?:clean\\s+)?(?:hours?|hrs?|h|stunden?)\\s*(?:of work\\s*)?(?:a|per|each|every|pro|am|je)\\s*(?:work(?:ing)?\\s*)?(?:day|tag)\\b', 'i')];
  function findHours(source) {
    for (const r of DAY_LENGTH) { const m = r.exec(String(source || '')); if (m) { const n = asNumber(m[1]); if (n >= 1 && n <= 16) return n; } }
    return 0;
  }
  // the model's figure counts only if the person gave that number while talking about the day, or as a short answer on its own
  function wasSaid(v, said) {
    const n = num(v); if (!(n >= 1 && n <= 16)) return false;
    const has = t => (t.match(new RegExp('\\b' + NUMBER + '\\b', 'gi')) || []).some(w => asNumber(w) === n);
    return said.some(t => has(t) && (t.trim().split(/\s+/).length <= 4 || /\b(days?|daily|tage?|täglich|shift|schicht)\b/i.test(t)));
  }

  // A finish date written in a message or email: "by 15th of January", "deadline 15.01.", "bis zum 15. Januar".
  const MONTHS = [/^jan/, /^(feb)/, /^(mar|mär|mae)/, /^apr/, /^(may|mai)$/, /^(jun|june|juni)/, /^(jul)/, /^aug/, /^sep/, /^(oct|okt)/, /^nov/, /^(dec|dez)/];
  const CUE = /\b(?:by|before|until|till|deadline|due|finish(?:ed)?|complete[d]?|done|no later than|ready|bis(?: zum| spätestens)?|spätestens|fertig)\b/gi;
  function findDeadline(source) {
    const s = String(source || ''), now = today();
    const at = (y, m, d) => {
      let year = y ? (y < 100 ? 2000 + y : y) : +now.slice(0, 4);
      const make = () => { const x = new Date(year, m, d); return x.getMonth() === m && x.getDate() === d ? Parse.ymd(x) : ''; };
      let out = make(); if (out && !y && out < now) { year++; out = make(); }
      return out >= now ? out : '';
    };
    const month = w => MONTHS.findIndex(r => r.test(w.toLowerCase()));
    let cue; CUE.lastIndex = 0;
    while ((cue = CUE.exec(s))) {
      const near = s.slice(cue.index, cue.index + 70);
      const found = [];
      let m = /\b(\d{4})-(\d\d)-(\d\d)\b/.exec(near); if (m) found.push([m.index, at(+m[1], m[2] - 1, +m[3])]);
      m = /\b(\d{1,2})\.(\d{1,2})\.(\d{4}|\d\d)?/.exec(near); if (m) found.push([m.index, at(+m[3] || 0, m[2] - 1, +m[1])]);
      for (const r of [/\b(\d{1,2})(?:st|nd|rd|th|\.)?\s*(?:of\s+)?([A-Za-zä]{3,9})\b,?\s*(\d{4})?/g, /\b([A-Za-z]{3,9})\s+(\d{1,2})(?:st|nd|rd|th)?\b,?\s*(\d{4})?/g]) {
        let x; while ((x = r.exec(near))) { const dayFirst = /\d/.test(x[1]), mo = month(dayFirst ? x[2] : x[1]); if (mo >= 0) { found.push([x.index, at(+x[3] || 0, mo, +(dayFirst ? x[1] : x[2]))]); break; } }
      }
      const hit = found.filter(f => f[1]).sort((x, y) => x[0] - y[0])[0];
      if (hit) return hit[1];
    }
    return '';
  }

  // Turns what the model asked for into a draft, or says what is missing so it asks instead of guessing.
  // "said" is what the person wrote and "mails" the emails read for this job, newest first.
  function draft(a, said = [], mails = [], known = []) {
    const list = Array.isArray(a.tasks) ? a.tasks.slice(0, 25) : [];
    const project = text(a.project, 40);
    if (!project || !list.length) return { error: 'A plan needs a project name and at least one task.' };
    const tasks = list.map(t => ({ id: uid(), title: text(t.title, 120), hours: num(t.hours), people: Math.round(num(t.people)), due: day(t.due), time: clock(t.time), notes: text(t.notes, 300), basis: text(t.basis, 160) }));
    const bad = tasks.filter(t => !t.title || !(t.hours > 0 && t.hours <= 2000) || !(t.people >= 1 && t.people <= 50));
    if (bad.length) return { error: 'Hours and people are missing for: ' + bad.map(t => t.title || '?').join(', ') + '. Ask the person for the sizes, work rates or team size. Do not guess.' };
    if (typeof a.weekends !== 'boolean') return { error: 'Ask the person whether work may be planned on weekends, then call again with weekends true or false. Do not decide it for them.' };
    const hoursPerDay = said.map(findHours).find(Boolean) || (wasSaid(a.hoursPerDay, said) ? num(a.hoursPerDay) : 0) || known.map(findHours).find(Boolean) || 0;
    if (!hoursPerDay) return { error: 'Ask the person how many hours a work day is for this job, then call again with hoursPerDay. Do not decide it for them.' };
    const finishBy = said.map(findDeadline).find(Boolean) || (day(a.finishBy) >= today() ? a.finishBy : '') || mails.map(findDeadline).find(Boolean) || '';
    const plan = { id: uid(), weekends: a.weekends, hoursPerDay, finishBy, project, summary: text(a.summary, 400), start: day(a.start), questions: (Array.isArray(a.questions) ? a.questions : []).map(q => text(q, 200)).filter(Boolean).slice(0, 5), tasks, state: 'wait' };
    schedule(plan);
    return { plan };
  }

  // Calendar slots: each day is filled up to the work day's length, starting when the calendar day starts, around what is
  // already timed, in the order given, weekends only if the person wants them. So a short job and the start of the next share a day.
  function schedule(plan) {
    const cap = Math.round(workDay(plan.hoursPerDay) * 60), open = S.dayStart || 540, close = Math.min(1440, Math.max(S.dayEnd || 1080, open + cap));
    const busy = {}, on = d => busy[d] || (busy[d] = [...timedFor(d).filter(x => !x.done)].map(x => [x.start, x.end]));
    const used = {};
    let d = plan.start && plan.start >= today() ? plan.start : addDay(today(), 1), at = open;
    plan.parts = [];
    for (const t of plan.tasks) {
      let left = minutes(t);
      if (t.due) { plan.parts.push({ of: t.id, due: t.due, time: t.time, mins: Math.min(left, 1440) }); used[t.due] = (used[t.due] || 0) + left; if (t.time) on(t.due).push([toMin(t.time), toMin(t.time) + left]); continue; }
      const mine = [];
      for (let tries = 0; left > 0 && tries < 2000; tries++) {
        const room = cap - (used[d] || 0);
        if ((!plan.weekends && weekend(d)) || room < 15 || at >= close) { d = addDay(d, 1); at = open; continue; }
        const times = on(d).slice().sort((x, y) => x[0] - y[0]);
        times.forEach(([s, e]) => { if (s <= at && e > at) at = e; });
        const next = times.find(([s]) => s > at), size = Math.min(left, room, (next ? Math.min(next[0], close) : close) - at);
        if (size < Math.min(30, left, room)) { at = next ? next[1] : close; continue; }   // too small a gap to start in
        mine.push({ of: t.id, due: d, time: hhm(at), mins: size });
        on(d).push([at, at + size]); used[d] = (used[d] || 0) + size; at += size; left -= size;
      }
      mine.forEach((p, k) => { p.part = mine.length > 1 ? `${k + 1}/${mine.length}` : ''; plan.parts.push(p); });
    }
  }
  const lastDay = plan => plan.parts.reduce((m, p) => (p.due > m ? p.due : m), '');

  function create(plan) {
    if (Brain.options().off) return toast('Anna is switched off.');
    const had = !!projOf(plan.project), made = [];
    for (const p of plan.parts) {
      const t = plan.tasks.find(x => x.id === p.of);
      const desc = [`${t.people} × ${Math.round(p.mins / 6) / 10} h`, t.notes, t.basis].filter(Boolean).join(' · ');
      const x = createTask({ title: t.title + (p.part ? ` (${p.part})` : ''), desc, due: p.due, time: p.time, project: plan.project, priority: 3 });
      x.mins = p.mins; made.push(x.id);
    }
    plan.state = 'done'; plan.made = made; plan.newProject = !had;
    Hands.note('Plan created', plan.project + ' · ' + made.length + ' tasks'); commit();
  }
  function undo(plan) {
    S.tasks = S.tasks.filter(t => !(plan.made || []).includes(t.id));
    if (plan.newProject && !S.tasks.some(t => t.project === plan.project)) S.projects = S.projects.filter(p => p.name !== plan.project);
    plan.state = 'undone'; Hands.note('Plan undone', plan.project); commit();
  }

  function card(plan) {
    const wait = plan.state === 'wait';
    const redo = () => { schedule(plan); save(); App.render(); };
    const input = (t, key, props) => el('input', Object.assign({ value: t[key], 'data-user': '', onchange: e => {
      const v = e.target.value;
      if (key === 'hours') t.hours = Math.max(0.25, num(v)); else if (key === 'people') t.people = Math.max(1, Math.round(num(v))); else if (key === 'title') t.title = text(v, 120) || t.title; else t[key] = v;
      redo();
    } }, props));
    const when = t => plan.parts.filter(p => p.of === t.id).map(p => new Date(p.due + 'T00:00').toLocaleDateString(LC(), { weekday: 'short', day: 'numeric', month: 'short' }) + (p.time ? ' ' + p.time : '')).join(', ');
    const hours = plan.tasks.reduce((s, t) => s + t.hours, 0), people = Math.max(...plan.tasks.map(t => t.people));
    return el('div', { class: 'aplan ' + plan.state },
      el('div', { class: 'aplan-head' }, el('b', { 'data-user': '' }, plan.project), el('small', { 'data-user': '' }, `${Math.round(hours * 10) / 10} h · max ${people} 👤`)),
      plan.summary ? el('p', { 'data-user': '' }, plan.summary) : null,
      plan.tasks.map(t => el('div', { class: 'aplan-task' },
        wait ? [el('div', { class: 'aplan-line' }, input(t, 'title', { class: 'grow' }), el('button', { class: 'ghost small', title: 'Remove', 'aria-label': 'Remove', onclick: () => { plan.tasks = plan.tasks.filter(x => x !== t); if (!plan.tasks.length) plan.state = 'skip'; redo(); } }, '✕')),
          el('div', { class: 'aplan-line' }, el('label', {}, 'Hours', input(t, 'hours', { type: 'number', step: '0.5', min: 0.25 })), el('label', {}, 'People', input(t, 'people', { type: 'number', min: 1 })), el('label', {}, 'Date', input(t, 'due', { type: 'date' })), el('label', {}, 'Time', input(t, 'time', { type: 'time' })))]
          : el('b', { 'data-user': '' }, t.title),
        el('small', { 'data-user': '' }, [when(t), t.basis].filter(Boolean).join(' · ')))),
      wait ? el('div', { class: 'aplan-line' }, el('label', {}, 'Hours a day', el('input', { type: 'number', step: '0.5', min: 1, max: 16, value: workDay(plan.hoursPerDay), onchange: e => { plan.hoursPerDay = workDay(e.target.value); redo(); } })),
        el('label', {}, 'Finish by', el('input', { type: 'date', value: plan.finishBy || '', onchange: e => { plan.finishBy = day(e.target.value); redo(); } }))) : null,
      plan.finishBy && lastDay(plan) > plan.finishBy ? el('p', { class: 'hint err' }, 'This runs past the finish date. Add hours, people or weekends.') : null,
      wait ? el('label', { class: 'check' }, el('input', { type: 'checkbox', checked: plan.weekends, onchange: e => { plan.weekends = e.target.checked; redo(); } }), 'Include weekends') : null,
      plan.questions.length ? el('div', { class: 'aplan-q' }, el('small', {}, 'Still unclear'), plan.questions.map(q => el('p', { 'data-user': '' }, q))) : null,
      el('div', { class: 'act' },
        wait ? [el('button', { class: 'primary small', onclick: () => { create(plan); App.render(); } }, 'Create tasks'), el('button', { class: 'ghost small', onclick: () => { plan.state = 'skip'; save(); App.render(); } }, 'Discard')]
          : plan.state === 'done' ? [el('i', {}, '✓'), el('span', {}, 'Added to Tasks and Calendar'), el('button', { class: 'ghost small', onclick: () => { undo(plan); App.render(); } }, 'Undo')]
          : el('i', {}, plan.state === 'undone' ? 'Undone' : 'Skipped')));
  }

  const TOOL = { type: 'function', function: { name: 'propose_plan', description: 'Show the person a draft project plan that they edit and confirm. Use it to turn a job (from an email or message) into tasks. Only when every size, work rate and team size is known from them, the email or memory; otherwise ask first.', parameters: { type: 'object', properties: {
    project: { type: 'string' }, summary: { type: 'string', description: 'client, place, deadline' },
    finishBy: { type: 'string', description: 'the date the job must be finished YYYY-MM-DD, taken from the email or the person' }, hoursPerDay: { type: 'number', description: 'length of a work day in hours, only as the person said; otherwise ask first' }, start: { type: 'string', description: 'first possible day YYYY-MM-DD' },
    weekends: { type: 'boolean', description: 'may work be planned on Saturday and Sunday; only as the person said, otherwise ask first' },
    tasks: { type: 'array', items: { type: 'object', properties: { title: { type: 'string' }, hours: { type: 'number', description: 'total work hours for this task' }, people: { type: 'integer' }, due: { type: 'string', description: 'only if a fixed day was given' }, time: { type: 'string' }, notes: { type: 'string' }, basis: { type: 'string', description: 'how the hours were worked out, e.g. 80 m2 / 10 m2 per hour' } }, required: ['title', 'hours', 'people'] } },
    questions: { type: 'array', items: { type: 'string' }, description: 'things still unclear that do not change the hours' } }, required: ['project', 'tasks', 'weekends', 'hoursPerDay'] } } };
  return { findDeadline, findHours, draft, schedule, create, undo, card, TOOL };
})();

// ---- "Hey Anna": off unless switched on. It listens only while GRO is open and on screen. ----
const Wake = (() => {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let rec = null, armed = 0, failed = false;
  const wanted = () => !!(SR && !window.groDesktop && anna().voice.wake && !failed && !document.hidden && !AnnaUI.listening && !AnnaUI.speaking && !Brain.options().off);
  const HEY = /\b(?:hey|hi|hallo|okay|ok)[,.!]?\s+an+a\b[,.!?]?\s*(.*)$/i;
  function heard(said) {
    const hit = said.match(HEY);
    let command = hit ? hit[1].trim() : (Date.now() < armed ? said.trim() : null);
    if (command === null) return;
    if (!command) { armed = Date.now() + 8000; toast('Listening…'); return; }
    armed = 0; if (App.view !== 'anna') location.hash = '#anna';
    AnnaUI.chat = true; AnnaUI.spoken = true; submitRequest(command);
  }
  function check() {
    if (!wanted()) { if (rec) { const r = rec; rec = null; r.abort(); } return; }
    if (rec) return;
    const r = new SR(); r.lang = anna().voice.lang || 'en-US'; r.continuous = true; r.interimResults = false;
    r.onresult = e => { for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) heard(e.results[i][0].transcript); };
    r.onerror = e => { if (['not-allowed', 'service-not-allowed', 'audio-capture'].includes(e.error)) { failed = true; toast('Microphone permission was refused.'); } };
    r.onend = () => { if (rec === r) rec = null; };
    try { r.start(); rec = r; } catch (e) {}
  }
  setInterval(() => { try { check(); } catch (e) {} }, 1500);
  return { heard, supported: !!SR, retry: () => { failed = false; }, release: () => { if (rec) { const r = rec; rec = null; r.abort(); } } };
})();
