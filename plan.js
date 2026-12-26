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

  // Turns what the model asked for into a draft, or says what is missing so it asks instead of guessing.
  function draft(a) {
    const list = Array.isArray(a.tasks) ? a.tasks.slice(0, 25) : [];
    const project = text(a.project, 40);
    if (!project || !list.length) return { error: 'A plan needs a project name and at least one task.' };
    const tasks = list.map(t => ({ id: uid(), title: text(t.title, 120), hours: num(t.hours), people: Math.round(num(t.people)), due: day(t.due), time: clock(t.time), notes: text(t.notes, 300), basis: text(t.basis, 160) }));
    const bad = tasks.filter(t => !t.title || !(t.hours > 0 && t.hours <= 2000) || !(t.people >= 1 && t.people <= 50));
    if (bad.length) return { error: 'Hours and people are missing for: ' + bad.map(t => t.title || '?').join(', ') + '. Ask the person for the sizes, work rates or team size. Do not guess.' };
    if (typeof a.weekends !== 'boolean') return { error: 'Ask the person whether work may be planned on weekends, then call again with weekends true or false. Do not decide it for them.' };
    const plan = { id: uid(), weekends: a.weekends, project, summary: text(a.summary, 400), start: day(a.start), questions: (Array.isArray(a.questions) ? a.questions : []).map(q => text(q, 200)).filter(Boolean).slice(0, 5), tasks, state: 'wait' };
    schedule(plan);
    return { plan };
  }

  // Calendar slots: working hours from the calendar settings, weekends only if the person wants them, around what is already timed, in the order given.
  // Work longer than a day is split into parts.
  function schedule(plan) {
    const open = S.dayStart || 540, close = Math.max(open + 60, S.dayEnd || 1080), length = close - open;
    const busy = {}, on = d => busy[d] || (busy[d] = [...timedFor(d).filter(x => !x.done)].map(x => [x.start, x.end]));
    let d = plan.start && plan.start >= today() ? plan.start : addDay(today(), 1), at = open;
    plan.parts = [];
    for (const t of plan.tasks) {
      let left = minutes(t); const n = t.due ? 1 : Math.ceil(left / length);
      if (t.due) { plan.parts.push({ of: t.id, due: t.due, time: t.time, mins: Math.min(left, 1440) }); if (t.time) on(t.due).push([toMin(t.time), toMin(t.time) + left]); continue; }
      for (let k = 1; k <= n; k++) {
        const size = Math.min(left, length);
        for (let tries = 0; tries < 400; tries++) {
          if (plan.weekends || !weekend(d)) {
            const clash = on(d).filter(([s, e]) => s < at + size && e > at).sort((x, y) => y[1] - x[1])[0];
            if (!clash && at + size <= close) break;
            if (clash && clash[1] + size <= close) { at = clash[1]; continue; }
          }
          d = addDay(d, 1); at = open;
        }
        plan.parts.push({ of: t.id, due: d, time: hhm(at), mins: size, part: n > 1 ? `${k}/${n}` : '' });
        on(d).push([at, at + size]); at += size; left -= size;
      }
    }
  }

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
      wait ? el('label', { class: 'check' }, el('input', { type: 'checkbox', checked: plan.weekends, onchange: e => { plan.weekends = e.target.checked; redo(); } }), 'Include weekends') : null,
      plan.questions.length ? el('div', { class: 'aplan-q' }, el('small', {}, 'Still unclear'), plan.questions.map(q => el('p', { 'data-user': '' }, q))) : null,
      el('div', { class: 'act' },
        wait ? [el('button', { class: 'primary small', onclick: () => { create(plan); App.render(); } }, 'Create tasks'), el('button', { class: 'ghost small', onclick: () => { plan.state = 'skip'; save(); App.render(); } }, 'Discard')]
          : plan.state === 'done' ? [el('i', {}, '✓'), el('span', {}, 'Added to Tasks and Calendar'), el('button', { class: 'ghost small', onclick: () => { undo(plan); App.render(); } }, 'Undo')]
          : el('i', {}, plan.state === 'undone' ? 'Undone' : 'Skipped')));
  }

  const TOOL = { type: 'function', function: { name: 'propose_plan', description: 'Show the person a draft project plan that they edit and confirm. Use it to turn a job (from an email or message) into tasks. Only when every size, work rate and team size is known from them, the email or memory; otherwise ask first.', parameters: { type: 'object', properties: {
    project: { type: 'string' }, summary: { type: 'string', description: 'client, place, deadline' }, start: { type: 'string', description: 'first possible day YYYY-MM-DD' },
    weekends: { type: 'boolean', description: 'may work be planned on Saturday and Sunday; only as the person said, otherwise ask first' },
    tasks: { type: 'array', items: { type: 'object', properties: { title: { type: 'string' }, hours: { type: 'number', description: 'total work hours for this task' }, people: { type: 'integer' }, due: { type: 'string', description: 'only if a fixed day was given' }, time: { type: 'string' }, notes: { type: 'string' }, basis: { type: 'string', description: 'how the hours were worked out, e.g. 80 m2 / 10 m2 per hour' } }, required: ['title', 'hours', 'people'] } },
    questions: { type: 'array', items: { type: 'string' }, description: 'things still unclear that do not change the hours' } }, required: ['project', 'tasks', 'weekends'] } } };
  return { draft, schedule, create, undo, card, TOOL };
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
