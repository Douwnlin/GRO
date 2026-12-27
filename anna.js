// Anna (AN.A.I): with a DeepSeek key she chats through brain.js. Without one, requests are routed to an agent by
// simple keywords and questions are answered on this device. Changes are only made after you confirm.
const BOB_AGENT = () => ({ id: 'bob', name: 'BOB', enabled: true, role: 'Builds and repairs software projects, and works through whole jobs by himself.', instructions: '' });
const TRACK_AGENT = () => ({ id: 'track', name: 'Tracking', enabled: true, role: 'Logs food, water, exercise, weight and routines.', instructions: '' });
const DEFAULT_AGENTS = () => [
  { id: 'tasks', name: 'Tasks', enabled: true, role: 'Creates and tidies tasks, sets dates, durations and repeats.', instructions: '' },
  { id: 'calendar', name: 'Calendar', enabled: true, role: 'Places timed tasks on the day and proposes re-plans.', instructions: '' },
  { id: 'mail', name: 'Mail', enabled: true, role: 'Reads and drafts email, turns messages into tasks.', instructions: '' },
  { id: 'notes', name: 'Notes', enabled: true, role: 'Captures ideas and keeps notes tidy.', instructions: '' },
  { id: 'money', name: 'Money', enabled: true, role: 'Tracks income, bills and the forecast.', instructions: '' },
  TRACK_AGENT(),
  { id: 'mediator', name: 'Language mediator', enabled: false, role: 'Rewrites and translates messages so they land the way you mean them.', instructions: '' },
  BOB_AGENT()
];
const AnnaUI = { ask: '', sel: '', open: false, draft: '', lit: '', litAt: 0, listening: false, rec: null };

// fills in missing settings without swapping the object out
function keepObj(o, defaults) { o = o || {}; for (const k in defaults) if (o[k] === undefined) o[k] = defaults[k]; return o; }
function anna() {
  S.anna = S.anna || {};
  const a = S.anna;
  a.name = a.name || 'Anna'; a.autonomy = a.autonomy || 'ask';
  a.agents = a.agents && a.agents.length ? a.agents : DEFAULT_AGENTS();
  if (!a.metBob) { a.metBob = true; if (!a.agents.some(g => g.id === 'bob')) a.agents.push(BOB_AGENT()); }   // once: BOB joins agents saved before he existed
  if (!a.metTrack) { a.metTrack = true; if (!a.agents.some(g => g.id === 'track')) { const i = a.agents.findIndex(g => g.id === 'money'); a.agents.splice(i < 0 ? a.agents.length : i + 1, 0, TRACK_AGENT()); } }   // once: the Tracking planet joins
  a.llm = keepObj(a.llm, { provider: 'none', model: '' });
  a.voice = keepObj(a.voice, { link: '', lang: 'en-US', autoSend: false, server: 'http://localhost:8000' });
  a.log = a.log || [];
  a.agents.forEach((g, i) => { const d = AGENT_DEFAULTS[g.id] || {}; if (!g.priority) g.priority = d.priority || 3; if (!g.color) g.color = d.color || ['#e2d04a', '#4ae2e2', '#e24ab5', '#9ae24a'][i % 4]; if (!g.pace) g.pace = 1; });
  return a;
}
const KEYWORDS = {
  mail: /\b(e-?mail|mail|reply|inbox|send (a )?message)\b/i, notes: /\b(note|write down|remember|idea|jot)\b/i,
  money: /\b(pay|bill|rent|budget|subscription|invoice|salary|income|€|\$|money)\b/i,
  calendar: /\b(schedule|meeting|appointment|calendar|at \d{1,2}(:\d{2})?\s?(am|pm)?|\d{1,2}:\d{2})\b/i,
  tasks: /\b(task|todo|to-do|remind|call|buy|finish|submit|do)\b/i
};
function routeRequest(text) {
  const a = anna(), on = a.agents.filter(x => x.enabled).map(x => x.id);
  const hit = Object.keys(KEYWORDS).find(k => on.includes(k) && KEYWORDS[k].test(text));
  return hit || (on.includes('tasks') ? 'tasks' : on[0] || '');
}
// ---- questions: Anna reads every page and answers on this device; nothing is sent anywhere ----
const isQuestion = t => /\?\s*$/.test(t) || /^(what|whats|what's|when|where|who|which|how|do i|did i|am i|have i|is there|are there|any|show|list|find|search|look for|tell me|brief|summary|summar|overview)\b/i.test(t);
const ASK_TOPICS = {
  tasks: /\b(tasks?|to-?dos?|over ?due|due|finish)\b/i, calendar: /\b(calendar|schedule|meetings?|appointments?|events?|planned)\b/i,
  mail: /\b(e-?mails?|mails?|inbox|unread|messages?)\b/i, notes: /\b(notes?|ideas?)\b/i,
  money: /\b(money|bills?|pay(ments?)?|balance|spend(ing)?|owe|income|budget|rent|subscriptions?|afford)\b/i,
  food: /\b(calories?|kcal|eat|ate|eaten|food|water|work ?outs?|exercise)\b/i,
  routines: /\b(routines?|habits?)\b/i, streaks: /\b(streaks?|since|quit|sober)\b/i, weight: /\b(weigh|weight|waist|measurements?)\b/i
};
const FILLER = new Set('a an the is are am was were do did does have has had i my me we you your of on in at to for from about with any anything some there what whats when where who which how much many show list find search look tell give please brief summary overview today tomorrow yesterday week this next all everything and or it its going up'.split(' '));
const shortDay = d => new Date(d + 'T00:00').toLocaleDateString(LC(), { weekday: 'short', day: 'numeric', month: 'short' });

// Returns [{ page, label, rows: [[text, detail parts…]] }]. Parts are kept apart so fixed words translate.
function askAnna(q) {
  const t0 = today(), low = q.toLowerCase().replace(/['’]s\b/g, '').replace(/['’]/g, '');
  const week = /\b(this week|next week|7 days|coming days|upcoming)\b/i.test(q);
  const from = /\btomorrow\b/i.test(q) ? shiftDay(t0, 1) : /\byesterday\b/i.test(q) ? shiftDay(t0, -1) : t0;
  const days = [...Array(week ? 7 : 1)].map((_, i) => shiftDay(from, i)), to = days[days.length - 1];
  const T = TK(), diary = T.diary || {};
  // named in full, or by a word that starts the same way ("meditate" finds "Meditation")
  const stems = low.split(/[^\p{L}\p{N}]+/u).filter(w => w.length >= 5 && !FILLER.has(w)).map(w => w.slice(0, 6));
  const named = [...T.routines, ...T.timers, ...T.metrics].filter(x => x.name && (low.includes(x.name.toLowerCase()) || x.name.toLowerCase().split(/\s+/).some(n => n.length >= 5 && stems.some(w => n.startsWith(w) || w.startsWith(n.slice(0, 6))))));
  let topics = Object.keys(ASK_TOPICS).filter(k => ASK_TOPICS[k].test(q));
  if (named.some(x => T.routines.includes(x))) topics.push('routines');
  if (named.some(x => T.timers.includes(x))) topics.push('streaks');
  if (named.some(x => T.metrics.includes(x))) topics.push('weight');
  topics = [...new Set(topics)];
  const words = low.replace(/[^\p{L}\p{N}\s-]/gu, ' ').split(/\s+/).filter(w => w && !FILLER.has(w));
  const searching = /^(find|search|look for)\b|\babout\b/i.test(q) && words.length;
  const overview = !searching && (!topics.length && (!words.length || /\b(brief|summary|overview|my day|everything|what'?s up)\b/i.test(q)));
  if (!searching && !topics.length && !overview) return { term: words, groups: searchAll(words) };
  if (searching) { const about = low.split(/\babout\b/)[1], w = about ? about.split(/\s+/).map(x => x.replace(/[^\p{L}\p{N}-]/gu, '')).filter(x => x && !FILLER.has(x)) : words.filter(x => !Object.values(ASK_TOPICS).some(r => r.test(x))); return { term: w, groups: searchAll(w.length ? w : words) }; }
  const want = k => overview || topics.includes(k), groups = [], overdueOnly = /over ?due/i.test(q);
  const add = (page, label, rows, keep) => {   // a daily overview stays short: a few lines per page, then how many are left
    if (overview && rows.length > 4) rows = [...rows.slice(0, 3), ['', '+' + (rows.length - 3), 'more']];
    if (rows.length || keep) groups.push({ page, label, rows }); };
  const asked = k => topics.includes(k);   // asked for by name: say so even when there is nothing

  if (!overdueOnly && (want('calendar') || want('tasks'))) {
    const timed = new Set(days.flatMap(d => S.tasks.filter(t => t.time && occursOn(t, d)).map(t => t.id)));
    const rows = [];
    days.forEach(d => S.tasks.filter(t => !t.done && t.time && occursOn(t, d)).sort((a, b) => a.time.localeCompare(b.time))
      .forEach(t => rows.push([t.title, week ? shortDay(d) + ' ' + t.time : t.time])));
    add('today', 'Calendar', rows, asked('calendar'));
    const open = S.tasks.filter(t => !t.done && !timed.has(t.id) && t.due && t.due <= to && (t.due >= from || t.due < t0));
    add('tasks', 'Tasks', open.sort((a, b) => a.due.localeCompare(b.due)).map(t => [t.title, t.due < t0 ? 'Overdue' : shortDay(t.due)]), asked('tasks'));
  }
  if (overdueOnly) add('tasks', 'Tasks', S.tasks.filter(t => !t.done && t.due && t.due < t0).sort((a, b) => a.due.localeCompare(b.due)).map(t => [t.title, shortDay(t.due)]), true);
  if (want('mail')) {
    const unread = (S.mail || []).filter(m => m.folder === 'inbox' && !m.read);
    add('mail', 'Mail', unread.map(m => [m.subject, m.from]), asked('mail'));
  }
  if (asked('notes')) add('notes', 'Notes', S.notes.filter(n => !n.trashed).sort((a, b) => b.created - a.created).slice(0, 5).map(n => [n.title || n.body.slice(0, 60) || (n.items || []).map(i => i.t).join(', '), '']), true);
  if (want('money')) {
    const end = asked('money') && !week ? shiftDay(t0, 30) : shiftDay(from, 6);
    const due = Calc.occurrences(S.money.items || [], new Date(from + 'T00:00'), new Date(end + 'T00:00'));
    const rows = due.filter(o => asked('money') || o.amount < 0).map(o => [o.item.name, shortDay(Parse.ymd(o.date)) + ' · ' + moneyFmt(o.amount)]);
    if (asked('money')) rows.unshift(['', 'Balance', moneyFmt(S.money.balance)]);
    add('money', 'Money', rows, asked('money'));
  }
  if (want('food')) {
    const d = from > t0 ? t0 : from, day = dayOf(d), g = goals(), rows = [];
    if (day.food.length || day.ex.length || day.water || asked('food')) {
      rows.push(['', 'Calories', show(total(day.food, 'kcal')) + (g.kcal ? ' / ' + show(g.kcal) : '') + ' kcal']);
      rows.push(['', 'Water', day.water + ' / ' + g.water]);
      day.food.slice(-6).forEach(f => rows.push([f.name, show(total([f], 'kcal')) + ' kcal']));
      day.ex.forEach(x => rows.push([x.name || '', x.kcal ? show(x.kcal) + ' kcal' : '']));
    }
    add('track', 'Food', rows);
  }
  if (want('routines')) {
    const list = named.filter(x => T.routines.includes(x));
    add('track', 'Routines', (list.length ? list : T.routines).map(r => { const a = periodStart(Date.now(), r.period); return [r.name, countIn(r, a, periodNext(a, r.period)) + ' / ' + r.target, PERIOD_LABEL[r.period]]; }), asked('routines'));
  }
  if (want('streaks')) {
    const list = named.filter(x => T.timers.includes(x));
    add('track', 'Streaks', (list.length ? list : T.timers).map(x => [x.name, fmtElapsed(Date.now() - x.start)]), asked('streaks'));
  }
  if (asked('weight')) {
    const list = named.filter(x => T.metrics.includes(x));
    add('track', 'Measurements', (list.length ? list : T.metrics).map(m => { const p = daily(m).pop(); return [m.name, p ? p.v + ' ' + m.unit : '', p ? tkShort(p.t) : '']; }), true);
  }
  return { term: [], groups };
}
// every word has to appear somewhere in the item
function searchAll(words) {
  if (!words.length) return [];
  const has = s => { const l = String(s || '').toLowerCase(); return words.every(w => l.includes(w)); };
  const T = TK(), groups = [], add = (page, label, rows) => { if (rows.length) groups.push({ page, label, rows: rows.slice(0, 8) }); };
  add('tasks', 'Tasks', S.tasks.filter(t => has(t.title + ' ' + t.desc + ' ' + t.project + ' ' + t.labels.join(' '))).sort((a, b) => a.done - b.done).map(t => [t.title, t.done ? 'Completed' : t.due ? shortDay(t.due) + (t.time ? ' ' + t.time : '') : '']));
  add('notes', 'Notes', S.notes.filter(n => !n.trashed && has(noteText(n))).map(n => [n.title || n.body.slice(0, 60) || (n.items || []).map(i => i.t).join(', '), '']));
  add('mail', 'Mail', (S.mail || []).filter(m => m.folder !== 'trash' && has(m.subject + ' ' + m.from + ' ' + m.addr + ' ' + m.body)).map(m => [m.subject, m.from]));
  add('money', 'Money', (S.money.items || []).filter(i => has(i.name + ' ' + i.cat)).map(i => [i.name, moneyFmt(i.kind === 'in' ? i.amount : -i.amount)]));
  add('track', 'Track', [...T.routines, ...T.timers, ...T.metrics].filter(x => has(x.name)).map(x => [x.name, '']));
  const food = []; Object.keys(T.diary || {}).sort().reverse().forEach(d => (T.diary[d].food || []).forEach(f => { if (has(f.name)) food.push([f.name, shortDay(d)]); }));
  add('track', 'Food', food);
  return groups;
}
function answerCard(q, onClose) {
  const { term, groups } = askAnna(q);
  const row = ([text, ...parts]) => el('li', { class: parts[1] === 'more' ? 'more' : null }, text ? el('span', { class: 'at', 'data-user': '1' }, text) : null,
    el('small', {}, parts.filter(Boolean).map(p => el('span', {}, p))));
  return [el('div', { class: 'ahead' }, el('b', { 'data-user': '1' }, q), el('button', { class: 'ghost', title: 'Close', 'aria-label': 'Close', onclick: onClose }, '✕')),
    el('div', { class: 'abody' }, groups.length ? groups.map(g => el('section', {},
      el('button', { class: 'ago', title: 'Open', onclick: () => { location.hash = '#' + g.page; } }, el('span', {}, g.label), el('i', {}, '›')),
      g.rows.length ? el('ul', {}, g.rows.map(row)) : el('p', { class: 'hint' }, 'Nothing here.'))) : el('p', { class: 'hint' }, term.length ? 'I found nothing for that on any page.' : 'Nothing here.'))];
}
function submitRequest(text) {
  text = text.trim(); if (!text) return;
  if (Brain.options().off) return toast('Anna is switched off. Turn her on in Settings.');
  const voiced = AnnaUI.spoken; AnnaUI.spoken = false; Speech.hush();
  if (Brain.ready()) {
    AnnaUI.ask = ''; AnnaUI.chat = true;
    const before = (anna().chat || []).at(-1);
    // asked by voice, answered by voice
    // resolves to true once she has answered (and, if asked by voice, finished speaking)
    return Brain.send(text, voiced).then(async () => {
      const m = (anna().chat || []).at(-1); if (!m || m === before || m.role !== 'assistant' || m.error) return false;
      if (voiced) {
        const r = AnnaUI.reveal, follow = setInterval(() => { if (r) { r.part = Math.max(r.part, Speech.progress()); Brain.reveal(); } }, 80);
        Talk.watch();
        await Speech.say(m.text || trString(m.note || ''));
        clearInterval(follow); if (r) { r.part = 1; if (AnnaUI.reveal === r) { Brain.reveal(); AnnaUI.reveal = null; } }
      }
      return true;
    });
  }
  if (isQuestion(text)) { AnnaUI.ask = text; const hit = Object.keys(ASK_TOPICS).find(k => ASK_TOPICS[k].test(text)); if (anna().agents.some(x => x.id === hit)) { AnnaUI.lit = hit; AnnaUI.litAt = Date.now(); } App.render(); return; }
  AnnaUI.ask = '';
  const agent = routeRequest(text), a = anna();
  a.log.unshift({ id: uid(), text, agent, at: Date.now(), status: agent ? 'proposed' : 'unrouted' });
  a.log = a.log.slice(0, 40); AnnaUI.lit = agent; AnnaUI.litAt = Date.now(); commit();
}
function confirmRequest(r) {
  if (r.agent === 'tasks' || r.agent === 'calendar') { const t = addTaskFromText(r.text); if (t) toast('Task added: ' + t.title); }
  else if (r.agent === 'notes') { S.notes.push({ id: uid(), title: '', body: r.text, items: null, color: '', pinned: false, trashed: false, created: Date.now() }); toast('Note added'); }
  else toast('The ' + agentName(r.agent) + ' agent is not connected yet, so nothing was done.');
  r.status = r.agent === 'tasks' || r.agent === 'calendar' || r.agent === 'notes' ? 'done' : 'noted'; commit();
}
const agentName = id => (anna().agents.find(x => x.id === id) || { name: 'Anna' }).name;

// ---- voice ----
// Voice mode: the mic starts a spoken conversation. You talk, a pause sends it, Anna answers aloud, then she listens again.
const Talk = (() => {
  let on = false, run = 0, guard = null, local = false, cut = null, sendNow = null, sentAt = 0;
  // while she answers, the microphone listens for you speaking over her
  function watch() {
    if (!on || !local || guard) return;
    const g = { over: true, onCut: () => { const r = AnnaUI.reveal; if (r) { r.part = 1; Brain.reveal(); AnnaUI.reveal = null; } if (cut) cut('cut'); } };
    guard = g; g.said = Speech.record(g);
  }
  // the mic while voice mode is off; while it is on a square: it sends what was said, or stops when nothing was said
  const label = () => (!on ? 'Voice mode' : AnnaUI.speaking || Brain.isBusy() ? 'Stop voice mode' : 'Stop and send');
  function face(b) { const now = on ? 'stop' : 'mic', t = trString(label()); if (b.dataset.face !== now) { b.dataset.face = now; b.replaceChildren(icon(now)); } if (b.title !== t) { b.title = t; b.setAttribute('aria-label', t); } }
  const show = () => { AnnaUI.listening = on; const b = document.getElementById('annamic'); if (b) { b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); face(b); if (on) { AnnaUI.open = true; b.parentElement.classList.add('open'); } } if (on && !ticking) ticking = setInterval(bar, 250); bar(); };
  const quiet = () => { guard = null; Speech.cancel(); Speech.hush(); if (AnnaUI.rec) { AnnaUI.rec.abort(); AnnaUI.rec = null; } };
  // What voice mode is doing stands in the message box as grey text. Only a problem you have to solve is still a pop-up.
  let after = '', gone = 0;
  const doing = () => (!on ? after : AnnaUI.speaking ? 'Anna is speaking' : Brain.isBusy() || AnnaUI.reveal || (guard && guard.over) ? 'Anna is thinking…' : Speech.working() ? 'Turning speech into text…' : 'Listening…');
  function tell() { const i = document.querySelector('.annain'), t = trString(doing()); if (i && i.placeholder !== t) i.placeholder = t; }
  function end(note, problem) { if (!on) return; on = false; run++; quiet(); clearTimeout(gone); after = !problem && note || ''; if (after) gone = setTimeout(() => { after = ''; tell(); }, 5000); show(); if (note && problem) toast(note); }
  // without Speaches: the browser's own speech recognition
  function browserHear() {
    return new Promise(done => {
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition, rec = new SR(), box = () => document.querySelector('.annain');
      let said = '', kept = '', failed = false, over = false, pause = 0;
      AnnaUI.rec = rec; rec.lang = anna().voice.lang || 'en-US'; rec.interimResults = true; rec.continuous = true;
      // it ends by a pause of yours, never by the browser's own time limit: then it is started again and goes on
      const wait = () => { clearTimeout(pause); pause = setTimeout(() => { over = true; rec.stop(); }, Math.min(3000, 1800 + said.length * 8)); };
      rec.onresult = e => { said = (kept + ' ' + [...e.results].map(r => r[0].transcript).join(' ')).replace(/\s+/g, ' ').trim(); wait(); if (box()) box().value = said; };
      sendNow = () => { if (over || !said.trim()) return false; over = true; clearTimeout(pause); rec.stop(); return true; };
      rec.onerror = e => {
        if (e.error === 'aborted' || e.error === 'no-speech') { over = true; return; }
        failed = over = true;
        toast(e.error === 'not-allowed' ? 'Microphone permission was refused.' : e.error === 'network' || e.error === 'service-not-allowed' ? 'This browser has no speech service. Use Chrome or Edge, or run Speaches.' : 'Voice input stopped: ' + e.error);
      };
      rec.onend = () => {
        if (!over && said && said !== kept && AnnaUI.rec === rec) { kept = said; try { rec.start(); wait(); return; } catch (e) { /* it ends here then */ } }
        clearTimeout(pause); sendNow = null; if (AnnaUI.rec === rec) AnnaUI.rec = null; if (box()) box().value = ''; done(failed ? null : said.trim()); };
      try { rec.start(); tell(); } catch (e) { done(null); }
    });
  }
  async function listen(mine) {
    const held = guard; guard = null;   // already listening since she began to answer
    if (held) held.over = false;
    const up = held ? true : await Speech.available(); if (mine !== run) return;
    local = up;
    if (!up && (window.groDesktop || !(window.SpeechRecognition || window.webkitSpeechRecognition))) return end(window.groDesktop ? 'Voice mode needs Speaches running on this PC.' : 'Voice mode is not available in this browser.', true);
    const said = await (held ? held.said : up ? Speech.record() : browserHear()); if (mine !== run) return;
    if (!said) return end(said === '' ? 'Voice mode off: nothing was heard.' : '');
    AnnaUI.spoken = true;
    const interrupted = new Promise(done => { cut = done; });
    const answered = await Promise.race([submitRequest(said), interrupted]); if (mine !== run) return;
    if (answered) listen(mine); else end();
  }
  function toggle() {
    if (on) {
      if (Speech.finish() || (sendNow && sendNow())) { sentAt = Date.now(); return; }   // stop and send; she answers, then listens again
      if (Speech.working() || Date.now() - sentAt < 1000) return;   // a second click must not throw away what was just sent
      return end();
    }
    on = true; run++; Speech.hush(); Speech.unlock(); Wake.release(); show(); listen(run);
  }
  // On the other pages a small bar shows that the microphone is on, with a button to stop it; a tap goes back to Anna.
  let pill = null, ticking = 0;
  function bar() {
    const b = document.getElementById('annamic'); if (b) face(b); tell();
    const away = on && App.view !== 'anna' && !isOut('anna');
    if (!away) { if (pill) { pill.remove(); pill = null; } if (!on && ticking) { clearInterval(ticking); ticking = 0; } return; }
    if (!pill) {
      pill = el('div', { class: 'voicebar', role: 'status' }, el('button', { class: 'vgo', type: 'button', title: 'Back to Anna', onclick: () => { location.hash = '#anna'; } }, el('i', {}), el('span', {})),
        el('button', { class: 'vstop', type: 'button', title: 'Stop voice mode', 'aria-label': 'Stop voice mode', onclick: () => end() }, '✕'));
      document.body.append(pill);
    }
    const m = (anna().chat || []).at(-1) || {}, open = !Brain.isBusy() && ((m.acts || []).some(a => a.state === 'wait') || (m.plans || []).some(p => p.state === 'wait'));
    const say = trString(doing()) + (open ? ' · ' + trString('Changes are ready') : ''), t = pill.querySelector('span');
    if (t.textContent !== say) t.textContent = say; pill.classList.toggle('talk', AnnaUI.speaking);
  }
  window.addEventListener('hashchange', bar);
  // a browser tab in the background never keeps the microphone; the Windows app may stand behind other windows
  document.addEventListener('visibilitychange', () => { if (document.hidden && !window.groDesktop) end(); });
  // called by name: with the request in the same sentence, or without one, then she listens
  async function begin(command) {
    if (on) return; on = true; const mine = ++run; Speech.hush(); Speech.unlock(); Wake.release(); show();
    if (!command) return listen(mine);
    local = await Speech.available(); if (mine !== run) return; AnnaUI.spoken = true; const interrupted = new Promise(done => { cut = done; });
    const answered = await Promise.race([submitRequest(command), interrupted]); if (mine !== run) return; if (answered) listen(mine); else end();
  }
  return { toggle, begin, end, watch, face, tell, doing };
})();

// ---- the orrery: Anna is the sun, agents are planets. Planet textures are made once on canvas, then moved. ----
// Orbit sizes follow the solar system: the orbits of Mercury, Earth, Jupiter, Saturn and Uranus, with the belt as far out as the
// Kuiper belt. Distances are the real ones (in AU) raised to the power 0.4 and then spread well apart; to true scale the inner orbits would sit inside the sun.
const RINGS = [0, 300, 438, 844, 1076, 1426];
// each orbit is its own ellipse (sun off centre): stretch e, direction w, and a slight tilt inc about the line n
const ORBITS = [null, { e: 0.04, w: 0.6, inc: 0.03, n: 1.2 }, { e: 0.05, w: 2.4, inc: -0.035, n: 0.2 }, { e: 0.05, w: 4.1, inc: 0.04, n: 2.3 }, { e: 0.08, w: 5.3, inc: -0.03, n: 4.0 }, { e: 0.06, w: 1.7, inc: 0.035, n: 5.2 }];
function ringPoint(i, th) {
  const o = ORBITS[i], a = RINGS[i], px = a * (Math.cos(th) - o.e), pz = a * Math.sqrt(1 - o.e * o.e) * Math.sin(th);
  const x = px * Math.cos(o.w) - pz * Math.sin(o.w), z = px * Math.sin(o.w) + pz * Math.cos(o.w);
  return [x, (x * Math.sin(o.n) + z * Math.cos(o.n)) * Math.tan(o.inc), z];
}
// any distance, also between two orbits (while a planet moves or is dragged from one to another)
function orbitPoint(d, th) {
  let i = 1; while (i < 4 && d > RINGS[i + 1]) i++;
  const f = (d - RINGS[i]) / (RINGS[i + 1] - RINGS[i]), t = Math.max(0, Math.min(1, f)), a = ringPoint(i, th), b = ringPoint(i + 1, th);
  const k = f < 0 ? d / RINGS[1] : f > 1 ? d / RINGS[5] : 1;
  return a.map((v, n) => (v + (b[n] - v) * t) * k);
}
const AGENT_DEFAULTS = { tasks: { priority: 1, color: '#4a90e2' }, calendar: { priority: 2, color: '#e2a04a' }, mail: { priority: 3, color: '#e24a6f' },
  notes: { priority: 4, color: '#8ae24a' }, money: { priority: 4, color: '#4ae2b5' }, track: { priority: 3, color: '#e2d04a' }, mediator: { priority: 5, color: '#a04ae2' }, bob: { priority: 2, color: '#d9813b' } };
const Galaxy = { vel: [0, 0], sunTex: null, clock: [0, 0.4, 2.8, 5.0, 1.5, 3.7], yaw: 0.6, pitch: 0.55, roll: -0.2, zoom: 0.47, planets: {}, tex: {}, art: null, sky: null, raf: 0, drag: null, hits: [], gt: 0, last: 0, hover: '', focus: '' };

function seedRand(seed) { let s = (seed % 2147483646) + 1; return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }
const hashOf = t => [...String(t)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 2147483647, 7);
function shade(hex, amt) { const n = parseInt(hex.slice(1), 16), f = c => Math.round(amt >= 0 ? c + (255 - c) * amt : c * (1 + amt)); return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`; }
const paper = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
// one brush stroke: a few overlapping, slightly ragged ellipses
function stroke(c, r, x, y, len, wid, ang, colour, alpha) {
  c.fillStyle = colour;
  for (let i = 0; i < 3; i++) { c.globalAlpha = alpha * (1 - i * 0.22); c.beginPath(); c.ellipse(x + (r() - 0.5) * wid, y + (r() - 0.5) * wid * 0.7, len * (0.75 + r() * 0.35), wid * (0.6 + r() * 0.5), ang + (r() - 0.5) * 0.18, 0, 7); c.fill(); }
  c.globalAlpha = 1;
}
// a surface that repeats left-to-right, so a planet can turn for ever without a seam
function planetTexture(id, colour, kind) {
  const W = 512, H = 256, cv = paper(W, H), c = cv.getContext('2d'), r = seedRand(hashOf(id));
  const wrap = (x, y, len, wid, ang, col, al) => { const s = r() * 1e6 | 0; [-W, 0, W].forEach(dx => stroke(c, seedRand(s), x + dx, y, len, wid, ang, col, al)); };
  const tones = [shade(colour, -0.55), shade(colour, -0.25), colour, shade(colour, 0.25), shade(colour, 0.55), '#c9824a', '#2f8f86'];
  const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, shade(colour, -0.35)); g.addColorStop(0.5, colour); g.addColorStop(1, shade(colour, -0.45)); c.fillStyle = g; c.fillRect(0, 0, W, H);
  if (kind === 0 || kind === 3) {          // gas giant: flowing bands and storms
    for (let b = 0; b < 16; b++) { const y = (b + 0.5) * H / 16, col = tones[(r() * tones.length) | 0]; for (let i = 0; i < 7; i++) wrap(r() * W, y + Math.sin(i + b) * 3, 34 + r() * 46, 3 + r() * 6, Math.sin(i * 0.9 + b) * 0.04, col, 0.42); }
    for (let i = 0; i < 4; i++) { const x = r() * W, y = H * (0.25 + r() * 0.5); [14, 9, 4].forEach((s, k) => wrap(x, y, s * 1.6, s * 0.7, 0, tones[k * 2], 0.8)); }
  } else if (kind === 1 || kind === 4) {   // rocky world: land, sea and cloud
    for (let i = 0; i < 26; i++) { const x = r() * W, y = H * (0.12 + r() * 0.76), col = r() < 0.5 ? '#3f7d5c' : r() < 0.6 ? '#b98a52' : shade(colour, -0.5); for (let k = 0; k < 14; k++) wrap(x + (r() - 0.5) * 52, y + (r() - 0.5) * 30, 4 + r() * 13, 2 + r() * 7, r() * 3, k % 4 ? col : shade(colour, 0.3), 0.6); }
    for (let i = 0; i < 46; i++) wrap(r() * W, r() * H, 10 + r() * 30, 1 + r() * 3, -0.12 + r() * 0.24, '#e9f2ee', 0.28);
  } else if (kind === 'bob') {             // the builder's world: riveted plates, seams and lit windows
    for (let y = 0; y < 8; y++) for (let x = 0; x < 16; x++) { const cx = (x + (y % 2) / 2 + 0.5) * W / 16, cy = (y + 0.5) * H / 8, col = r() < 0.22 ? '#58616e' : tones[1 + (r() * 3 | 0)];
      for (let k = 0; k < 6; k++) wrap(cx + (r() - 0.5) * 10, cy + (r() - 0.5) * 12, 11, 5, 0, col, 0.45);
      wrap(cx, cy + 15, 16, 1.1, 0, shade(colour, -0.72), 0.7); wrap(cx + 15.5, cy, 1.1, 14, 0, shade(colour, -0.72), 0.55);
      if (r() < 0.3) for (let k = 0; k < 3; k++) wrap(cx - 7 + k * 6, cy, 1.7, 2.4, 0, '#ffe9a8', 0.95); }
  } else {                                 // old moon: patches, craters with lit lips
    for (let i = 0; i < 160; i++) wrap(r() * W, r() * H, 5 + r() * 20, 3 + r() * 10, r() * 3, tones[(r() * 5) | 0], 0.35);
    for (let i = 0; i < 26; i++) { const x = r() * W, y = r() * H, s = 3 + r() * r() * 15; wrap(x + s * 0.18, y + s * 0.18, s, s * 0.8, 0, shade(colour, 0.55), 0.55); wrap(x, y, s * 0.9, s * 0.72, 0, shade(colour, -0.6), 0.75); }
  }
  for (let i = 0; i < 70; i++) wrap(r() * W, r() * H, 2 + r() * 9, 0.6 + r() * 1.8, r() * 0.5 - 0.25, tones[(r() * tones.length) | 0], 0.3);   // loose flecks of paint
  return cv;
}
const BALLS = {};
function ballMap(N) {
  if (BALLS[N]) return BALLS[N];
  const n = [], cv = paper(N, N), c = cv.getContext('2d');
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const nx = (x + 0.5) / N * 2 - 1, ny = 1 - (y + 0.5) / N * 2, d = nx * nx + ny * ny; if (d >= 1) continue;
    const nz = Math.sqrt(1 - d), tx = nx * 0.96 - ny * 0.28, ty = nx * 0.28 + ny * 0.96;   // tilted axis
    n.push((y * N + x) * 4, nx, ny, nz, Math.atan2(tx, nz) / (Math.PI * 2) + 0.5, 0.5 - Math.asin(Math.max(-1, Math.min(1, ty))) / Math.PI, Math.min(1, (1 - Math.sqrt(d)) * N / 2));
  }
  return (BALLS[N] = { n, cv, c, img: c.createImageData(N, N) });
}
const texData = cv => cv.data || (cv.data = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data);
// a direction seen by the camera (x right, y up, z towards the viewer) as a direction in the solar system
function toWorld(x, y, z) {
  const cy = Math.cos(Galaxy.yaw), sy = Math.sin(Galaxy.yaw), cp = Math.cos(Galaxy.pitch), sp = Math.sin(Galaxy.pitch);
  const y0 = y * cp + z * sp, z1 = -y * sp + z * cp;
  return [x * cy + z1 * sy, y0, -x * sy + z1 * cy];
}
// and the other way round, to screen axes (x right, y down) plus depth
function toScreen(x, y, z) {
  const cy = Math.cos(Galaxy.yaw), sy = Math.sin(Galaxy.yaw), cp = Math.cos(Galaxy.pitch), sp = Math.sin(Galaxy.pitch), cr = Math.cos(Galaxy.roll), sr = Math.sin(Galaxy.roll);
  const x1 = x * cy - z * sy, z1 = x * sy + z * cy, y1 = y * cp - z1 * sp;
  return [x1 * cr + y1 * sr, x1 * sr - y1 * cr, y * sp + z1 * cp];
}
// screen-facing sphere normals -> solar system directions
function ballMatrix() {
  const cr = Math.cos(Galaxy.roll), sr = Math.sin(Galaxy.roll);
  return [toWorld(cr, sr, 0), toWorld(-sr, cr, 0), toWorld(0, 0, 1)];
}
// light = [x, y, z] towards the sun, in screen space
function drawBall(ctx, tex, x, y, r, spin, light, dpr) {
  const N = Math.max(24, Math.min(176, Math.ceil(r * 2 * dpr / 16) * 16)), B = ballMap(N), m = B.n, out = B.img.data, t = texData(tex), W = tex.width, H = tex.height;
  const [lx, ly, lz] = light, [a, b, c] = ballMatrix(), turn = spin + 4;
  for (let i = 0; i < m.length; i += 7) {
    const o = m[i], nx = m[i + 1], ny = m[i + 2], nz = m[i + 3];
    const wx = a[0] * nx + b[0] * ny + c[0] * nz, wy = a[1] * nx + b[1] * ny + c[1] * nz, wz = a[2] * nx + b[2] * ny + c[2] * nz;
    const tx = wx * 0.96 - wy * 0.28, ty = Math.max(-1, Math.min(1, wx * 0.28 + wy * 0.96));   // tilted axis
    const u = (Math.atan2(tx, wz) / (Math.PI * 2) + turn) % 1, v = 0.5 - Math.asin(ty) / Math.PI, k = (((v * (H - 1)) | 0) * W + ((u * W) | 0)) * 4;
    const d = nx * lx + ny * ly + nz * lz, lit = d <= -0.12 ? 0 : d >= 0.55 ? (d - 0.55) * 0.35 + 0.93 : (d + 0.12) / 0.67 * 0.93;
    const rim = (1 - nz) * (1 - nz), warm = rim * Math.max(0, d + 0.25), limb = 0.45 + 0.55 * nz;
    out[o] = t[k] * (0.09 + 1.12 * lit) * limb + 255 * warm * 0.85 + 30 * rim;
    out[o + 1] = t[k + 1] * (0.09 + 1.05 * lit) * limb + 176 * warm * 0.85 + 62 * rim;
    out[o + 2] = t[k + 2] * (0.13 + 0.96 * lit) * limb + 96 * warm * 0.85 + 108 * rim;
    out[o + 3] = 255 * m[i + 6];
  }
  B.c.putImageData(B.img, 0, 0); ctx.drawImage(B.cv, x - r, y - r, r * 2, r * 2);
}
// the painted sky, gas layer and sun loop come from anna-art.js
function loadArt() {
  const art = { sky: null, gas: null, sun: [] };
  if (typeof ANNA_ART === 'undefined') return art;
  const img = src => { const i = new Image(); i.src = src; return i; };
  art.sun = ANNA_ART.sun.map(img);
  const gas = img(ANNA_ART.gas); gas.decode().then(() => { const c = paper(2048, 1024); c.getContext('2d').drawImage(gas, 0, 0, 2048, 1024); art.gas = c; }).catch(() => {});
  const tiles = ANNA_ART.bg.map(img);
  Promise.all(tiles.map(t => t.decode())).then(() => {
    const sky = paper(4096, 2048), c = sky.getContext('2d'); tiles.forEach((t, i) => c.drawImage(t, (i % 4) * 1024, Math.floor(i / 4) * 1024, 1025, 1024)); art.sky = sky;
  }).catch(() => {});
  return art;
}
// wraps the painting all around the camera; above and below, where a flat painting would pinch, a second mapping takes over
function makeSky() {
  const cv = document.createElement('canvas'), gl = cv.getContext('webgl', { antialias: false, alpha: false });
  if (!gl) return { cv: null };
  const sh = (type, src) => { const o = gl.createShader(type); gl.shaderSource(o, src); gl.compileShader(o); return o; };
  const prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, 'attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }'));
  gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, `precision highp float;
    uniform vec2 size; uniform float focal, roll, time; uniform mat3 cam; uniform sampler2D sky, gas;
    uniform float px;
    float hash(vec3 p) { p = fract(p * vec3(0.1031, 0.1137, 0.1379)); p += dot(p, p.yzx + 19.19); return fract((p.x + p.y) * p.z); }
    // pin-sharp stars made on the spot: the sky is cut into cells on the six sides of a cube, some cells hold a star
    vec3 stars(vec3 d, float cells, float share, float size, float halo) {
      vec3 a = abs(d); float face; vec2 uv; float m;
      if (a.x >= a.y && a.x >= a.z) { face = d.x > 0.0 ? 0.0 : 1.0; uv = d.zy / a.x; m = a.x; }
      else if (a.y >= a.z) { face = d.y > 0.0 ? 2.0 : 3.0; uv = d.xz / a.y; m = a.y; }
      else { face = d.z > 0.0 ? 4.0 : 5.0; uv = d.xy / a.z; m = a.z; }
      vec2 g = uv * cells, id = floor(g); vec3 k = vec3(id, face * 17.0 + cells);
      if (hash(k) > share) return vec3(0.0);
      vec2 at = vec2(hash(k + 3.1), hash(k + 7.7)) * 0.7 + 0.15;
      float dist = length(g - id - at) / cells * focal * m;          // in screen pixels
      float big = hash(k + 1.3), r = size * px * (0.45 + big * big);
      float core = 1.0 - smoothstep(r - 0.6, r + 0.6, dist);
      float tw = 0.78 + 0.22 * sin(time * (2.0 + 5.0 * hash(k + 9.0)) + 40.0 * big);
      float glow = halo * exp(-dist / (r * 2.6)) * big;
      float hue = hash(k + 5.5);
      vec3 tint = hue > 0.82 ? vec3(1.0, 0.82, 0.6) : hue > 0.62 ? vec3(0.7, 0.84, 1.0) : vec3(1.0);
      return tint * (core * (0.45 + 0.55 * big) + glow) * tw;
    }
    void main() {
      vec2 q = gl_FragCoord.xy - size * 0.5;               // x right, y up
      float c = cos(roll), s = sin(roll);
      vec3 d = normalize(cam * vec3(q.x * c - q.y * s, q.x * s + q.y * c, -focal));
      float lon = atan(d.x, -d.z) / 6.2831853, lat = asin(clamp(d.y, -1.0, 1.0));
      vec3 col = texture2D(sky, vec2(lon + time * 0.0006, 0.5 - lat / 3.14159265)).rgb;
      vec3 cap = texture2D(sky, d.xz / (abs(d.y) + 0.35) * vec2(0.2, 0.4) + vec2(0.13, 0.5)).rgb;
      col = mix(col, cap, smoothstep(0.62, 0.88, abs(d.y)));
      float band = 1.0 - smoothstep(0.55, 0.75, abs(lat));
      vec3 g = texture2D(gas, vec2(fract(lon * 2.0 + time * 0.004), 0.5 - lat / 1.5)).rgb * 0.65 * band;
      vec2 e = vec2(1.0 / 4096.0, 1.0 / 2048.0), at = vec2(lon + time * 0.0006, 0.5 - lat / 3.14159265);
      vec3 soft = (texture2D(sky, at + e).rgb + texture2D(sky, at - e).rgb + texture2D(sky, at + e * vec2(1.0, -1.0)).rgb + texture2D(sky, at - e * vec2(1.0, -1.0)).rgb) * 0.25;
      col = clamp(col + (texture2D(sky, at).rgb - soft) * 0.55 * (1.0 - smoothstep(0.62, 0.88, abs(d.y))), 0.0, 1.0);   // crisper brushwork
      col = 1.0 - (1.0 - col) * (1.0 - g);
      col += stars(d, 150.0, 0.11, 0.55, 0.0) * 0.7 + stars(d, 55.0, 0.14, 0.95, 0.12) + stars(d, 14.0, 0.12, 1.5, 0.55);
      gl_FragColor = vec4(col, 1.0);
    }`));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return { cv: null };
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const at = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
  const u = n => gl.getUniformLocation(prog, n), loc = { size: u('size'), focal: u('focal'), roll: u('roll'), time: u('time'), cam: u('cam'), px: u('px') };
  gl.uniform1i(u('sky'), 0); gl.uniform1i(u('gas'), 1);
  const upload = (unit, image) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, image);
    [[gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]].forEach(([k, v]) => gl.texParameteri(gl.TEXTURE_2D, k, v)); };
  return { cv, gl, loc, upload, ready: false };
}
function paintSpace() {
  const r = seedRand(17);
  const glow = paper(64, 64), c = glow.getContext('2d'), g = c.createRadialGradient(32, 32, 0, 32, 32, 14);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.3, 'rgba(215,228,255,.5)'); g.addColorStop(1, 'rgba(180,200,255,0)'); c.fillStyle = g; c.fillRect(0, 0, 64, 64);
  c.fillStyle = 'rgba(235,242,255,.85)'; [[32, 3], [61, 32], [32, 61], [3, 32]].forEach(([x, y], i) => { c.beginPath(); c.moveTo(x, y); c.lineTo(32 + (i % 2 ? 0 : 2.2), 32 + (i % 2 ? 2.2 : 0)); c.lineTo(32 - (i % 2 ? 0 : 2.2), 32 - (i % 2 ? 2.2 : 0)); c.fill(); });
  // stars scattered through the space around the system, so turning the camera shows real depth
  return { glow, stars: Array.from({ length: 900 }, () => { const u = r() * 2 - 1, a = r() * Math.PI * 2, q = Math.sqrt(1 - u * u), R = 750 + r() * r() * 2600;
    return { x: q * Math.cos(a) * R, y: u * R, z: q * Math.sin(a) * R, s: r(), tw: r() * 7, c: r() > 0.85 ? '#ffd9a0' : r() > 0.7 ? '#a9d8ff' : '#ffffff' }; }) };
}
// things that happen in the sky now and then. [name, shortest wait, extra random wait, how long it lasts, first one after]
const SKY_EVENTS = [['shoot', 2, 3.5, 0.9, 1], ['glint', 2, 4, 1.6, 2], ['comet', 35, 45, 9, 12], ['nova', 80, 110, 6, 25]];
function skyEvents(ctx, W, H, now, focal, glow) {
  const ev = Galaxy.events || (Galaxy.events = { list: [], next: {} });
  // a spot in the current view, remembered as a direction so it stays put in the sky while you turn
  const spot = (x, y) => { const c = Math.cos(Galaxy.roll), s = Math.sin(Galaxy.roll), qx = x - W / 2, qy = H / 2 - y, v = [qx * c - qy * s, qx * s + qy * c, -focal], l = Math.hypot(...v); return toWorld(v[0] / l, v[1] / l, v[2] / l); };
  const see = d => { const [x, y, z] = toScreen(...d); return z > -0.15 ? null : [W / 2 - x * focal / z, H / 2 - y * focal / z]; };
  SKY_EVENTS.forEach(([type, min, extra, dur, first]) => {
    if (ev.next[type] === undefined) ev.next[type] = now + first + Math.random() * extra * 0.4;
    if (now < ev.next[type]) return;
    ev.next[type] = now + min + Math.random() * extra;
    const x = W * (0.08 + Math.random() * 0.84), y = H * (0.06 + Math.random() * 0.62), turn = Math.PI * (0.1 + Math.random() * 0.8);
    const len = type === 'comet' ? 260 : 230 + Math.random() * 220;
    ev.list.push({ type, t0: now, dur: dur * (0.8 + Math.random() * 0.4), a: spot(x, y), b: spot(x + Math.cos(turn) * len, y + Math.sin(turn) * len), size: 0.7 + Math.random() * 0.6 });
  });
  ev.list = ev.list.filter(e => now - e.t0 < e.dur);
  const orb = (x, y, r, rgb, al) => { const g = ctx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, `rgba(${rgb},${al})`); g.addColorStop(1, `rgba(${rgb},0)`); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); };
  ev.list.forEach(e => {
    const f = (now - e.t0) / e.dur, fade = Math.sin(Math.PI * f);
    ctx.globalAlpha = 1;
    if (e.type === 'shoot' || e.type === 'comet') {
      const at = k => { const d = e.a.map((v, i) => v + (e.b[i] - v) * k), l = Math.hypot(...d); return see(d.map(v => v / l)); };
      const comet = e.type === 'comet', head = at(f), tail = at(Math.max(0, f - (comet ? 0.45 : 0.3))); if (!head || !tail) return;
      const g = ctx.createLinearGradient(head[0], head[1], tail[0], tail[1]); g.addColorStop(0, `rgba(${comet ? '190,235,255' : '255,255,255'},${0.95 * fade})`); g.addColorStop(1, 'rgba(150,180,255,0)');
      ctx.strokeStyle = g; ctx.lineCap = 'round'; ctx.lineWidth = (comet ? 3.2 : 1.6) * e.size; ctx.beginPath(); ctx.moveTo(head[0], head[1]); ctx.lineTo(tail[0], tail[1]); ctx.stroke();
      if (comet) { ctx.lineWidth = 11 * e.size; ctx.globalAlpha = 0.22; ctx.stroke(); ctx.globalAlpha = 1; }
      orb(head[0], head[1], (comet ? 14 : 5) * e.size, comet ? '200,240,255' : '255,255,255', 0.9 * fade);
      return;
    }
    const p = see(e.a); if (!p) return;
    const [x, y] = p;
    if (e.type === 'glint') { ctx.globalAlpha = fade; const d = 26 * e.size * (0.5 + fade * 0.5); ctx.drawImage(glow, x - d / 2, y - d / 2, d, d); return; }
    // a star exploding: it swells, flashes, throws out a ring and leaves a fading cloud
    const flash = f < 0.18 ? f / 0.18 : Math.pow(1 - (f - 0.18) / 0.82, 2.2), grow = 1 - Math.pow(1 - f, 3), s = e.size;
    orb(x, y, (20 + 70 * grow) * s, '255,150,90', 0.42 * (1 - f) * Math.min(1, f * 6));
    orb(x, y, (10 + 34 * flash) * s, '255,235,200', flash);
    ctx.strokeStyle = `rgba(150,215,255,${0.45 * (1 - f) * Math.min(1, f * 5)})`; ctx.lineWidth = 0.6 + 2.4 * (1 - f); ctx.beginPath(); ctx.arc(x, y, 90 * grow * s, 0, 7); ctx.stroke();
    ctx.globalAlpha = flash; const d = 110 * s * flash; ctx.drawImage(glow, x - d / 2, y - d / 2, d, d);
    for (let i = 0; i < 14; i++) { const an = i * 2.4 + e.t0, rr = (30 + (i * 37 % 60)) * grow * s; ctx.globalAlpha = (1 - f) * 0.9; ctx.fillStyle = i % 2 ? '#ffd9a0' : '#bfe4ff'; ctx.beginPath(); ctx.arc(x + Math.cos(an) * rr, y + Math.sin(an) * rr, 1.3 * (1 - f) + 0.4, 0, 7); ctx.fill(); }
  });
}
function drawSpace(ctx, W, H, time) {
  const sp = Galaxy.space || (Galaxy.space = paintSpace()), art = Galaxy.art, sky = Galaxy.sky || (Galaxy.sky = makeSky());
  const focal = Math.max(W, H) * 0.62 * Math.pow(Galaxy.zoom, 0.12);
  ctx.fillStyle = '#0b0f22'; ctx.fillRect(0, 0, W, H);
  if (sky.cv && art.sky && art.gas && !sky.gl.isContextLost()) {
    const gl = sky.gl, k = Math.min(2, window.devicePixelRatio || 1, 2560 / W), w = Math.round(W * k), h = Math.round(H * k);
    if (!sky.ready) { sky.upload(0, art.sky); sky.upload(1, art.gas); sky.ready = true; }
    if (sky.cv.width !== w || sky.cv.height !== h) { sky.cv.width = w; sky.cv.height = h; }
    gl.viewport(0, 0, w, h); gl.uniform2f(sky.loc.size, w, h); gl.uniform1f(sky.loc.focal, focal * k); gl.uniform1f(sky.loc.roll, Galaxy.roll); gl.uniform1f(sky.loc.time, time); gl.uniform1f(sky.loc.px, k);
    gl.uniformMatrix3fv(sky.loc.cam, false, [...toWorld(1, 0, 0), ...toWorld(0, 1, 0), ...toWorld(0, 0, 1)]);
    gl.drawArrays(gl.TRIANGLES, 0, 3); ctx.drawImage(sky.cv, 0, 0, W, H);
  }
  ctx.globalCompositeOperation = 'lighter';
  const eye = 620;
  sp.stars.forEach(st => {
    const [sx, sy, sz] = toScreen(st.x, st.y, st.z), depth = eye - sz; if (depth < 160) return;
    const x = W / 2 + sx * focal / depth, y = H / 2 + sy * focal / depth; if (x < -10 || y < -10 || x > W + 10 || y > H + 10) return;
    const near = Math.min(1.6, 900 / depth);
    ctx.globalAlpha = Math.min(1, 0.2 + near * 0.45) * (0.7 + 0.3 * Math.sin(time * 1.8 + st.tw));
    if (st.s > 0.96) { const d = 6 + 9 * near; ctx.drawImage(sp.glow, x - d / 2, y - d / 2, d, d); }
    else { ctx.fillStyle = st.c; ctx.beginPath(); ctx.arc(x, y, 0.35 + st.s * 0.5 + near * 0.5, 0, 7); ctx.fill(); }
  });
  skyEvents(ctx, W, H, time / 0.4, focal, sp.glow);   // real seconds; they stop while paused
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
}
// the sun loop: 40 frames at 8 a second, blended from one to the next; in each 384px frame the disc is 98px in radius
function drawSun(ctx, x, y, R, time, dpr) {
  const f = (time * 8) % 40, a = Math.floor(f), t = f - a, size = R * 384 / 98;
  const frame = (i, alpha) => { const img = Galaxy.art.sun[Math.floor(i / 8)]; if (!img || !img.complete || !img.naturalWidth) return false; ctx.globalAlpha = alpha; ctx.drawImage(img, (i % 4) * 384, Math.floor(i % 8 / 4) * 384, 384, 384, x - size / 2, y - size / 2, size, size); return true; };
  ctx.save();
  ctx.globalCompositeOperation = 'screen';   // black around the sun disappears, flames stay
  frame(a, 1 - t); frame((a + 1) % 40, t);
  ctx.restore();
  // the surface: the current frame of the loop wrapped round a sphere from three sides
  const S2 = 256, st = Galaxy.sunTex || (Galaxy.sunTex = (() => { const cv = paper(S2, S2); return { cv, c: cv.getContext('2d', { willReadFrequently: true }) }; })());
  const put = (i, alpha) => { const img = Galaxy.art.sun[Math.floor(i / 8)]; if (!img || !img.complete || !img.naturalWidth) return false; st.c.globalAlpha = alpha; st.c.drawImage(img, (i % 4) * 384 + 97, Math.floor(i % 8 / 4) * 384 + 97, 190, 190, 0, 0, S2, S2); return true; };
  if (!put(a, 1)) { ctx.fillStyle = '#ff9a2b'; ctx.beginPath(); ctx.arc(x, y, R, 0, 7); ctx.fill(); return; }
  put((a + 1) % 40, t);
  const tex = st.c.getImageData(0, 0, S2, S2).data, N = Math.max(48, Math.min(208, Math.ceil(R * 2 * dpr / 16) * 16)), B = ballMap(N), m = B.n, out = B.img.data, [mx, my, mz] = ballMatrix();
  const at = (u, v) => ((((128 - v * 122) | 0) * S2 + ((128 + u * 122) | 0)) * 4);
  for (let i = 0; i < m.length; i += 7) {
    const o = m[i], nx = m[i + 1], ny = m[i + 2], nz = m[i + 3];
    const wx = mx[0] * nx + my[0] * ny + mz[0] * nz, wy = mx[1] * nx + my[1] * ny + mz[1] * nz, wz = mx[2] * nx + my[2] * ny + mz[2] * nz;
    let ax = wx * wx, ay = wy * wy, az = wz * wz; ax *= ax; ay *= ay; az *= az; const sum = ax + ay + az; ax /= sum; ay /= sum; az /= sum;
    const i1 = at(wz, wy), i2 = at(wx, wz), i3 = at(wx, wy);
    // blended towards a warm gold, so the dark swirls stay soft and the whole face glows
    for (let c = 0; c < 3; c++) out[o + c] = ((tex[i1 + c] * ax + tex[i2 + c] * ay + tex[i3 + c] * az) * 0.62 + (c === 0 ? 255 : c === 1 ? 188 : 72) * 0.38) * (0.97 + 0.07 * nz) + (1 - nz) * (c === 0 ? 40 : c === 1 ? 34 : 14);
    out[o + 3] = 255 * m[i + 6];
  }
  B.c.putImageData(B.img, 0, 0); ctx.drawImage(B.cv, x - R, y - R, R * 2, R * 2);
}
const agentCount = id => ({ tasks: S.tasks.filter(t => !t.done).length, calendar: S.tasks.filter(t => t.time && t.due === today()).length,
  mail: (S.mail || []).filter(m => m.folder === 'inbox' && !m.read).length, notes: S.notes.filter(n => !n.trashed).length, money: S.money.items.length }[id] || 0);
const agentStat = id => ({ tasks: agentCount(id) + ' open tasks', calendar: agentCount(id) + ' timed today', mail: agentCount(id) + ' unread', notes: agentCount(id) + ' notes', money: agentCount(id) + ' items' }[id] || 'No data yet');

function project(x, y, z, W, H) {
  const cy = Math.cos(Galaxy.yaw), sy = Math.sin(Galaxy.yaw), cp = Math.cos(Galaxy.pitch), sp = Math.sin(Galaxy.pitch), cr = Math.cos(Galaxy.roll), sr = Math.sin(Galaxy.roll);
  const x1 = x * cy - z * sy, z1 = x * sy + z * cy, y1 = y * cp - z1 * sp, z2 = y * sp + z1 * cp;
  const fit = Math.max(0.28, Math.min(1.6, Math.min(W / 1300, H / 740))), D = 20000;   // a long lens: the near side of the belt stays on screen
  const far = (D / (D - z2)) * Galaxy.zoom, k = far * Math.max(0.55, fit * 1.05), sx = x1 * far * fit, sy2 = -y1 * far * fit;
  return { x: (Galaxy.cx || W / 2) + sx * cr - sy2 * sr, y: H / 2 + sx * sr + sy2 * cr, k, z: z2, v: [x1, y1, z2] };
}

// ---- the asteroid belt: an ellipse round the sun, wholly outside the outermost orbit and in its tilt, so it keeps clear of every planet ----
const ROCK_TINTS = [['#5d5248', '#b3a28a'], ['#4b4a52', '#9d9ba6'], ['#6a4f3c', '#c29a74'], ['#55504a', '#d0c4ac']];
const BELT = (() => {
  const rand = seedRand(404), bell = () => (rand() + rand() + rand()) / 3;   // thickest in the middle, thinning to both sides
  const make = (kind, i) => ({ kind, th: rand() * Math.PI * 2, out: (bell() - 0.5) * (kind < 0 ? 1.45 : 1.15) * (rand() < 0.3 ? 2 : 1) + 0.5,   /* some stray well off, so it has no edge */ lift: (bell() - 0.5) * (kind < 0 ? 60 : 44), speed: 0.011 + rand() * 0.007,
    size: kind === 2 ? 6 + rand() * 6 : kind === 1 ? 2.2 + rand() * 2.6 : kind === 0 ? 0.6 + rand() * 1.3 : kind === -1 ? 0.5 + rand() * 0.9 : 110 + rand() * 130,
    shade: kind === -2 ? 0.016 + rand() * 0.018 : kind === -1 ? 0.07 + rand() * 0.1 : 0.45 + rand() * 0.45,
    tint: (rand() * 4) | 0, spin: (rand() - 0.5) * 0.7, shape: kind > 0 ? Array.from({ length: 8 }, () => 0.62 + rand() * 0.6) : null });
  const many = (n, kind) => Array.from({ length: n }, (_, i) => make(kind, i));
  // patches of haze, fine dust, gravel, stones and a few boulders
  return [...many(5200, -1), ...many(3000, 0), ...many(150, 1), ...many(10, 2)];
})();
let hazeArt = null;
const haze = () => {
  if (hazeArt) return hazeArt;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(214,190,156,1)'); g.addColorStop(0.45, 'rgba(190,170,160,.45)'); g.addColorStop(1, 'rgba(170,160,175,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  return (hazeArt = c);
};
function beltRocks(time, W, H, sun) {
  // the gap covers the largest planet, its moon and rings; on small screens bodies are drawn relatively larger, so it grows
  const fit = Math.max(0.28, Math.min(1.6, Math.min(W / 1300, H / 740)));
  const inner = Math.max(RINGS[5] * 4.8, RINGS[5] + 100 * Math.max(0.55, fit * 1.05) / fit + 20);   // the short half-axis, and never less than this
  // the long axis runs across a wide screen and into the depth of a tall one, as the view starts out
  const across = W >= H ? 1.15 : 1, deep = W >= H ? 1 : 1.35, c = Math.cos(0.6), s = Math.sin(0.6), o = ORBITS[5];
  return BELT.map(a => {
    const R = inner + a.out * 1100, th = a.th + time * a.speed, u = Math.cos(th) * R * across, v = Math.sin(th) * R * deep;
    const x = u * c + v * s, z = v * c - u * s, y = (x * Math.sin(o.n) + z * Math.cos(o.n)) * Math.tan(o.inc);
    const p = project(x, y + a.lift * 4, z, W, H);
    return { a, p, time, sun, grow: W >= H ? 1.38 : 1 };
  }).filter(r => r.p.x > -20 && r.p.x < W + 20 && r.p.y > -20 && r.p.y < H + 20).sort((x, y) => x.p.z - y.p.z);
}
function drawRock(ctx, { a, p, time, sun, grow }) {
  const r = Math.max(a.size * Math.max(p.k, 0.55) * grow, a.shape ? 0 : 1), [dark, light] = ROCK_TINTS[a.tint];
  ctx.globalAlpha = a.shade;
  if (a.kind === -2) { ctx.drawImage(haze(), p.x - r, p.y - r * 0.7, r * 2, r * 1.4); ctx.globalAlpha = 1; return; }
  if (r < 1.7 || !a.shape) { ctx.fillStyle = light; ctx.fillRect(p.x - r / 2, p.y - r / 2, r, r); ctx.globalAlpha = 1; return; }
  ctx.globalAlpha = Math.min(1, a.shade + 0.15);
  const lump = (x, y, R) => { ctx.beginPath(); a.shape.forEach((f, i) => { const an = i / 8 * Math.PI * 2 + time * a.spin; ctx[i ? 'lineTo' : 'moveTo'](x + Math.cos(an) * R * f, y + Math.sin(an) * R * f); }); ctx.closePath(); ctx.fill(); };
  const dx = sun.x - p.x, dy = sun.y - p.y, d = Math.hypot(dx, dy) || 1;
  ctx.fillStyle = dark; lump(p.x, p.y, r);
  ctx.fillStyle = light; lump(p.x + dx / d * r * 0.25, p.y + dy / d * r * 0.25, r * 0.62);   // the side facing the sun
  ctx.globalAlpha = 1;
}

function startGalaxy(cv, getW, tip) {
  cancelAnimationFrame(Galaxy.raf); Galaxy.art = Galaxy.art || loadArt();
  const ctx = cv.getContext('2d');
  const frame = now => {
    if (!cv.isConnected) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1), W = cv.clientWidth, H = cv.clientHeight;
    if (!W || !H) { Galaxy.raf = requestAnimationFrame(frame); return; }
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const a = anna(), real = Math.min(0.05, (now - (Galaxy.last || now)) / 1000); Galaxy.last = now;
    const dt = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : real * 0.4; Galaxy.gt += dt;   // everything moves on this clock, stretched to 40% speed
    const time = Galaxy.gt, tcx = AnnaUI.sel && W > 900 ? (W - 320) / 2 : W / 2; // keep the system clear of the open panel
    Galaxy.cx = (Galaxy.cx || tcx) + (tcx - (Galaxy.cx || tcx)) * Math.min(1, real * 6);
    if (!Galaxy.drag) { Galaxy.yaw += Galaxy.vel[0] * real; Galaxy.pitch += Galaxy.vel[1] * real; const slow = Math.exp(-real * 2.6); Galaxy.vel = [Galaxy.vel[0] * slow, Galaxy.vel[1] * slow]; }
    drawSpace(ctx, W, H, time);
    const sun = project(0, 0, 0, W, H), act = Galaxy.focus || Galaxy.hover;
    // orbits: brass lines with invented tick marks, and belts of dust
    const path = i => { ctx.beginPath(); for (let s = 0; s <= 96; s++) { const p = project(...ringPoint(i, (s / 96) * Math.PI * 2), W, H); s ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y); } };
    const held = Galaxy.drag && Galaxy.drag.moved && Galaxy.planets[Galaxy.drag.id];   // a planet in hand: show where it can go
    // orbit lines stay out of sight: pointing at (or pressing) a planet fades its ring in, carrying one shows them all
    const touched = (Galaxy.drag && Galaxy.drag.id) || act, ringFade = Galaxy.ringFade || (Galaxy.ringFade = [0, 0, 0, 0, 0, 0]);
    for (let i = 1; i <= 5; i++) {
      const lit = a.agents.some(g => Math.max(1, Math.min(5, g.priority || 3)) === i && g.id === touched);
      ringFade[i] += ((held || lit ? 1 : 0) - ringFade[i]) * Math.min(1, real * 9);
      if (ringFade[i] < 0.02) continue;
      path(i); ctx.globalAlpha = ringFade[i];
      if (held && held.ring === i) {
        ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(255,205,110,.22)'; ctx.lineWidth = 16; ctx.stroke();
        ctx.strokeStyle = 'rgba(255,205,110,.4)'; ctx.lineWidth = 7; ctx.stroke(); ctx.strokeStyle = '#ffe2a3'; ctx.lineWidth = 2.5; ctx.stroke();
      } else { ctx.strokeStyle = held ? 'rgba(190,205,255,.5)' : 'rgba(255,214,140,.7)'; ctx.lineWidth = 1.5; ctx.stroke(); }
      ctx.globalAlpha = 1;
    }
    const rocks = beltRocks(time, W, H, sun);
    // bodies, drawn from back to front
    const bodies = [{ sun: true, z: sun.z }];
    const orbitOf = g => Math.max(1, Math.min(5, g.priority || 3));
    for (let n = 1; n <= 5; n++) {   // one clock per orbit
      const on = a.agents.filter(g => orbitOf(g) === n), speed = on.length ? on.reduce((t, g) => t + (g.pace || 1) * (g.enabled ? 1 : 0.3), 0) / on.length : 1;
      Galaxy.clock[n] += dt * 0.11 * speed * Math.pow(RINGS[1] / RINGS[n], 0.9);
    }
    a.agents.forEach((g, i) => {
      const n = orbitOf(g), mates = a.agents.filter(x => orbitOf(x) === n), mean = Galaxy.clock[n] + mates.indexOf(g) / mates.length * Math.PI * 2;
      const want = mean + 2 * ORBITS[n].e * Math.sin(mean);   // a little quicker when closer to the sun
      const pl = Galaxy.planets[g.id] || (Galaxy.planets[g.id] = { angle: want, dist: RINGS[n], spin: i * 61 });
      if (!pl.dragging) { pl.dist += (RINGS[n] - pl.dist) * Math.min(1, real * 3); pl.angle += Math.atan2(Math.sin(want - pl.angle), Math.cos(want - pl.angle)) * Math.min(1, real * 3); }
      pl.spin += dt * (7 + (i % 3) * 3);
      const p = project(...orbitPoint(pl.dist, pl.angle), W, H);
      bodies.push({ g, i, pl, p, z: p.z, r: (g.id === 'bob' ? 24 : [15, 20, 35, 12, 9, 26][i % 6]) + Math.min(4, Math.sqrt(agentCount(g.id))) });
    });
    bodies.sort((x, y) => x.z - y.z); Galaxy.hits = [];
    const lit = AnnaUI.litAt && Date.now() - AnnaUI.litAt < 1800 ? AnnaUI.lit : '', labels = [];
    let next = 0;
    const rocksUpTo = z => { while (next < rocks.length && rocks[next].p.z < z) drawRock(ctx, rocks[next++]); };   // depth order with the planets
    bodies.forEach(b => {
      rocksUpTo(b.z);
      if (b.sun) {
        const k = sun.k * (1 + 0.012 * Math.sin(time * 1.1)), R = 54 * k * (W >= H ? 1.38 : 1);   // wide screens: bodies a little larger, as the view is further out
        ctx.globalCompositeOperation = 'lighter';
        [[2.4, 'rgba(255,150,60,.28)'], [6.5, 'rgba(190,85,55,.11)']].forEach(([m, col]) => { const gr = ctx.createRadialGradient(sun.x, sun.y, R * 0.9, sun.x, sun.y, R * m); gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(255,100,40,0)'); ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(sun.x, sun.y, R * m, 0, 7); ctx.fill(); });
        const voice = Speech.level(), halo = (m, a) => { const gr = ctx.createRadialGradient(sun.x, sun.y, R * 0.8, sun.x, sun.y, R * m); gr.addColorStop(0, `rgba(255,196,110,${a})`); gr.addColorStop(1, 'rgba(255,120,40,0)'); ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(sun.x, sun.y, R * m, 0, 7); ctx.fill(); };
        if (voice) halo(2 + voice * 2.6, voice * 0.75);   // Anna's voice: the louder, the brighter and wider
        ctx.globalCompositeOperation = 'source-over';
        drawSun(ctx, sun.x, sun.y, R, time, dpr);
        if (voice) { ctx.globalCompositeOperation = 'lighter'; halo(1.35, voice * 0.4); ctx.globalCompositeOperation = 'source-over'; }   // the face lights up too
        Galaxy.hits.push({ id: 'sun', x: sun.x, y: sun.y, r: R });
        if (act === 'sun') labels.push({ g: { id: 'sun', name: a.name }, x: sun.x, y: sun.y + R + 10, on: true });
        return;
      }
      const { g, p, pl } = b, bob = g.id === 'bob', i = bob ? 0 : b.i, r = b.r * p.k * (W >= H ? 1.38 : 1), off = !g.enabled, col = off ? '#6b7088' : (g.color || '#4a90e2'), on = AnnaUI.sel === g.id || act === g.id;
      const key = g.id + col; const tex = Galaxy.tex[key] || (Galaxy.tex[key] = planetTexture(g.id, col, g.id === 'bob' ? 'bob' : i % 6));
      // direction to the sun in camera space, with a little light from the front so near planets are not black
      const lv = p.v.map(n => -n), ll = Math.hypot(...lv) || 1, cr = Math.cos(Galaxy.roll), sr = Math.sin(Galaxy.roll);
      const lx = lv[0] / ll, ly = lv[1] / ll, L = [lx * cr + ly * sr, ly * cr - lx * sr, lv[2] / ll + 0.45], Ln = Math.hypot(...L);
      const around = (R, an) => toScreen(Math.cos(an) * R, Math.sin(an) * R * 0.34, Math.sin(an) * R * 0.94);   // a tilted circle round the planet
      // the whole ring is one unbroken loop behind the planet; only the part crossing in front of it is drawn again on top
      const ring = front => { if (i % 6 !== 1) return; ctx.save(); if (front) { ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 7); ctx.clip(); }
        [[1.55, 3.2, 'rgba(214,176,112,.75)'], [1.82, 1.4, 'rgba(120,205,195,.55)'], [1.98, 0.8, 'rgba(240,220,180,.4)']].forEach(([m, w, c2]) => {
          ctx.strokeStyle = c2; ctx.lineWidth = w * p.k; ctx.beginPath(); let pen = false; const step = Math.PI * 2 / 96;
          for (let n = 0; n < 96; n++) {
            if (front && around(r * m, (n + 0.5) * step)[2] < 0) { pen = false; continue; }
            if (!pen) { const q = around(r * m, n * step); ctx.moveTo(p.x + q[0], p.y + q[1]); pen = true; }
            const q = around(r * m, (n + 1) * step); ctx.lineTo(p.x + q[0], p.y + q[1]); }
          if (!front) ctx.closePath();
          ctx.stroke(); });
        ctx.restore(); };
      const moon = front => { if (i % 6 !== 2 && !(bob && Bob.busy())) return; const q = around(r * 1.8, time * (bob ? 1.6 : 0.5) + i);   // a shuttle circles BOB while he works
        if ((q[2] >= 0) !== front) return; const mx = p.x + q[0], my = p.y + q[1];
        ctx.fillStyle = '#cdbfa6'; ctx.beginPath(); ctx.arc(mx, my, r * 0.16, 0, 7); ctx.fill(); ctx.fillStyle = 'rgba(12,10,44,.55)'; ctx.beginPath(); ctx.arc(mx + r * 0.04, my, r * 0.13, -1.4, 1.4); ctx.fill(); };
      ctx.globalAlpha = off ? 0.65 : 1;
      if (!off) { const gl = ctx.createRadialGradient(p.x, p.y, r * 0.9, p.x, p.y, r * 1.6); gl.addColorStop(0, col + '40'); gl.addColorStop(1, col + '00'); ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(p.x, p.y, r * 1.6, 0, 7); ctx.fill(); }
      ring(false); moon(false);
      drawBall(ctx, tex, p.x, p.y, r, pl.spin / 384, L.map(n => n / Ln), dpr);
      ring(true); moon(true);
      ctx.globalAlpha = 1;
      const calls = lit === g.id || (bob && Bob.waiting());   // BOB's ring keeps pulsing while he needs you
      if (on || calls) {
        const R = r * (i % 6 === 1 ? 2.15 : 1.4) + (lit === g.id ? 3 * Math.sin(time * 8) : calls ? 2 * Math.sin(time * 3) : 0);
        ctx.strokeStyle = '#ffdf9e'; ctx.lineWidth = Galaxy.focus === g.id ? 2.5 : 1.4; ctx.setLineDash([9, 5]); ctx.lineDashOffset = -time * 6; ctx.beginPath(); ctx.arc(p.x, p.y, R, 0, 7); ctx.stroke(); ctx.setLineDash([]);
      }
      labels.push({ g, i, x: p.x, y: p.y + r * (i % 6 === 1 ? 1.25 : 1) + 8, off, on });
      Galaxy.hits.push({ id: g.id, x: p.x, y: p.y, r: Math.max(26, r + 14) });
    });
    rocksUpTo(Infinity);
    // a request travelling from the sun to the agent it was given to
    if (lit) { const b = bodies.find(x => x.g && x.g.id === lit), f = (Date.now() - AnnaUI.litAt) / 1200; if (b && f < 1) { const x = sun.x + (b.p.x - sun.x) * f, y = sun.y + (b.p.y - sun.y) * f;
      ctx.strokeStyle = 'rgba(255,230,160,.6)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(sun.x, sun.y); ctx.lineTo(x, y); ctx.stroke(); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x, y, 4, 0, 7); ctx.fill(); } }
    // one framed name plate under the planet (or sun) being pointed at, with its description inside
    if (tip) {
      const l = labels.find(x => x.g.id === act);
      tip.hidden = !l;
      if (l) {
        const about = Galaxy.drag && Galaxy.drag.moved ? '' : (l.g.id === 'bob' && Bob.status()) || l.g.role || '';   // just the name while carrying a planet
        const key = l.g.id + l.g.name + about;
        if (tip.dataset.id !== key) { tip.dataset.id = key; fill(tip, el('b', { 'data-user': '1' }, l.g.name), about ? el('span', {}, about) : null); }
        tip.classList.toggle('off', !!l.off);
        const tw = tip.offsetWidth, th = tip.offsetHeight, above = l.y + th > H - 8 && l.i !== undefined;
        tip.style.left = Math.max(4, Math.min(W - tw - 4, l.x - tw / 2)) + 'px';
        tip.style.top = (above ? Galaxy.hits.find(h => h.id === l.g.id).y - Galaxy.hits.find(h => h.id === l.g.id).r - th : l.y) + 'px';
      }
    }
    Galaxy.raf = requestAnimationFrame(frame);
  };
  Galaxy.raf = requestAnimationFrame(frame);
}
function galaxyPointer(cv, onSelect, onSun, onMoved, onBlank) {
  const pos = e => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) * (cv.clientWidth / r.width), y: (e.clientY - r.top) * (cv.clientHeight / r.height) }; };
  // the roomy grab areas can overlap, so the one whose centre is closest (for its size) wins
  const hit = p => Galaxy.hits.map(h => ({ h, q: Math.hypot(h.x - p.x, h.y - p.y) / h.r })).filter(x => x.q <= 1).sort((x, y) => x.q - y.q).map(x => x.h)[0];
  cv.onpointerdown = e => { cv.setPointerCapture(e.pointerId); const p = pos(e), h = hit(p);
    Galaxy.drag = { id: h ? h.id : '', sx: p.x, sy: p.y, moved: false, yaw: Galaxy.yaw, pitch: Galaxy.pitch, side: Math.cos(Galaxy.pitch) >= 0 ? 1 : -1, at: e.timeStamp }; Galaxy.vel = [0, 0]; cv.classList.add('grab'); };
  cv.onpointermove = e => { const p = pos(e), d = Galaxy.drag;
    if (!d) { const h = hit(p); Galaxy.hover = h ? h.id : ''; cv.style.cursor = h ? 'pointer' : 'grab'; return; }
    if (!d.moved && Math.hypot(p.x - d.sx, p.y - d.sy) > 4) d.moved = true; if (!d.moved) return;
    if (d.id && d.id !== 'sun') { // drag a planet in or out to change its orbit (priority)
      const pl = Galaxy.planets[d.id], W = cv.clientWidth, H = cv.clientHeight;
      const near = [1, 2, 3, 4, 5].map(i => { let best = 1e9, th = 0; for (let k = 0; k < 180; k++) { const t = k / 180 * Math.PI * 2, q = project(...ringPoint(i, t), W, H), dd = Math.hypot(q.x - p.x, q.y - p.y); if (dd < best) { best = dd; th = t; } } return { i, best, th }; });
      let to = near.reduce((x, y) => (y.best < x.best ? y : x));
      if (pl.dragging && to.i !== pl.ring && near[pl.ring - 1].best - to.best < 6) to = near[pl.ring - 1];   // no flickering between two close rings
      pl.dragging = true; pl.ring = to.i; pl.dist = RINGS[to.i]; pl.angle = to.th;
    } else if (!d.id || d.id === 'sun') { const yaw = d.yaw + d.side * (p.x - d.sx) * 0.006, pitch = d.pitch + (p.y - d.sy) * 0.006, now = e.timeStamp, step = Math.max(0.016, (now - d.at) / 1000); d.at = now;
      Galaxy.vel = [(yaw - Galaxy.yaw) / step, (pitch - Galaxy.pitch) / step].map(v => Math.max(-3, Math.min(3, v))); Galaxy.yaw = yaw; Galaxy.pitch = pitch; } };
  cv.onpointerleave = () => { Galaxy.hover = ''; };
  cv.onpointercancel = () => { const d = Galaxy.drag; Galaxy.drag = null; cv.classList.remove('grab'); if (d && Galaxy.planets[d.id]) Galaxy.planets[d.id].dragging = false; };
  cv.onpointerup = e => { const d = Galaxy.drag; Galaxy.drag = null; cv.classList.remove('grab'); if (!d) return; if (e.timeStamp - d.at > 90 || !d.moved) Galaxy.vel = [0, 0];
    if (d.id && d.id !== 'sun') { const pl = Galaxy.planets[d.id]; pl.dragging = false;
      if (d.moved && pl.ring) { const g = anna().agents.find(x => x.id === d.id), n = pl.ring; g.priority = n;
        const mates = anna().agents.filter(x => Math.max(1, Math.min(5, x.priority || 3)) === n);   // set that orbit's clock so the planet stays where it was dropped
        Galaxy.clock[n] = pl.angle - 2 * ORBITS[n].e * Math.sin(pl.angle) - mates.indexOf(g) / mates.length * Math.PI * 2;
        save(); onMoved(d.id); } else onSelect(d.id); }
    else if (!d.moved && d.id === 'sun') onSun(); else if (!d.moved && !d.id) onBlank(); };
  cv.ondblclick = e => { if (!hit(pos(e))) Object.assign(Galaxy, { yaw: 0.6, pitch: 0.55, zoom: 0.47, vel: [0, 0] }); };
  cv.onwheel = e => { e.preventDefault(); Galaxy.zoom = Math.max(0.06, Math.min(2.6, Galaxy.zoom * Math.exp(-e.deltaY * 0.0012))); };
  cv.onkeydown = e => { const k = { ArrowLeft: () => Galaxy.yaw -= 0.1, ArrowRight: () => Galaxy.yaw += 0.1, ArrowUp: () => Galaxy.pitch = Galaxy.pitch - 0.1, ArrowDown: () => Galaxy.pitch = Galaxy.pitch + 0.1,
    '+': () => Galaxy.zoom = Math.min(2.6, Galaxy.zoom * 1.1), '=': () => Galaxy.zoom = Math.min(2.6, Galaxy.zoom * 1.1), '-': () => Galaxy.zoom = Math.max(0.06, Galaxy.zoom / 1.1) }[e.key]; if (k) { e.preventDefault(); k(); } };
}
Views.anna = {
  render(root) {
    Brain.warm();
    const a = anna();
    Brain.adopt();
    const send = () => { const v = input.value || (Show.has() ? trString('What is this?') : ''); AnnaUI.draft = ''; if (v.trim()) submitRequest(v); else setOpen(false); };
    const input = el('input', { class: 'annain', autocomplete: 'off', 'aria-label': 'Type a message', placeholder: Talk.doing(), value: AnnaUI.draft,
      oninput: e => { AnnaUI.draft = e.target.value; if (!e.target.value) AnnaUI.spoken = false; }, onkeydown: e => { if (e.key === 'Enter') send(); else if (e.key === 'Escape') setOpen(false); },
      onblur: () => setTimeout(() => { if (input.isConnected && !input.value.trim() && !AnnaUI.listening && !bar.contains(document.activeElement)) setOpen(false); }, 150) });
    const bubble = el('button', { class: 'sbubble', title: 'Type a message', 'aria-label': 'Type a message', onclick: () => { if (Brain.ready() && Brain.hasChat() && !AnnaUI.chat) { AnnaUI.chat = AnnaUI.open = true; return App.render(); } setOpen(true); input.focus(); } }, icon('chat'));
    const mic = el('button', { class: 'round smic' + (AnnaUI.listening ? ' on' : ''), id: 'annamic', title: 'Voice mode', 'aria-label': 'Voice mode', 'aria-pressed': String(AnnaUI.listening), onpointerdown: e => e.preventDefault(), onclick: () => Talk.toggle() }, icon('mic')); mic.dataset.face = 'mic'; Talk.face(mic);
    const bar = el('div', { class: 'sbar' + (AnnaUI.open || AnnaUI.listening ? ' open' : '') }, bubble, input, mic, el('button', { class: 'ssend', title: 'Send', 'aria-label': 'Send', onclick: send }, '➤'));
    function setOpen(on) { AnnaUI.open = on; bar.classList.toggle('open', on); if (!on) input.blur(); }
    const head = el('div', { class: 'annahead' }, el('span', {}), el('h1', { class: 'annatitle' }, a.name));
    const cv = el('canvas', { class: 'galaxy', tabindex: 0, role: 'img', 'aria-label': 'A painted solar system: Anna is the sun and each planet is one of your agents. Arrow keys rotate, plus and minus zoom.' });
    const tip = el('div', { class: 'gtip', hidden: true, role: 'tooltip' });
    const close = () => { AnnaUI.sel = ''; panel.hidden = true; };
    const toggle = id => { if (AnnaUI.sel === id) return close(); AnnaUI.sel = id; drawPanel(); };
    const keys = el('ul', { class: 'gkeys', 'aria-label': 'Agents' }, a.agents.map(g => el('li', {}, el('button', {
      'data-user': '1', onfocus: () => { Galaxy.focus = g.id; }, onblur: () => { Galaxy.focus = ''; }, onclick: () => toggle(g.id) }, g.name + ': ' + g.role + (g.enabled ? '' : ' (off)')))), el('li', {}, el('button', { onclick: annaSettings }, 'Anna settings')));
    const panel = el('aside', { class: 'spanel', hidden: true }), prop = el('div', { class: 'sprop', hidden: true }), ans = el('div', { class: 'sans', hidden: true, role: 'status' });
    const space = el('div', { class: 'space' }, cv,
      tip, keys, panel, prop, ans,
      bar, Show.chip());
    function drawPanel() {
      const g = a.agents.find(x => x.id === AnnaUI.sel); if (!g) { panel.hidden = true; return; }
      const row = (label, ctl, hint) => el('label', { class: 'frow' }, el('span', {}, label), ctl, hint ? el('small', {}, hint) : null);
      const prio = el('input', { type: 'range', min: 1, max: 5, step: 1, value: g.priority, oninput: e => { g.priority = +e.target.value; save(); prioOut.textContent = g.priority; } }), prioOut = el('b', {}, String(g.priority));
      const pace = el('input', { type: 'range', min: 0.3, max: 2, step: 0.1, value: g.pace || 1, oninput: e => { g.pace = +e.target.value; save(); } });
      fill(panel, el('div', { class: 'sph' }, el('i', { style: `background:${g.color}` }), el('h3', {}, g.name), el('span', { class: 'grow' }),
          el('label', { class: 'switch', title: g.enabled ? 'Switch off' : 'Switch on' }, el('input', { type: 'checkbox', checked: g.enabled, onchange: e => { g.enabled = e.target.checked; save(); if (g.id === 'bob') drawPanel(); } }), el('span', {}, g.enabled ? 'On' : 'Off')),
          el('button', { class: 'ghost', title: 'Close', onclick: () => { AnnaUI.sel = ''; panel.hidden = true; } }, '✕')),
        g.id === 'bob' ? Bob.panel(g, drawPanel) : el('p', { class: 'hint' }, agentStat(g.id) + ' · ' + a.log.filter(r => r.agent === g.id).length + ' requests routed'),
        g.id === 'bob' ? null : row('Name', el('input', { value: g.name, onchange: e => { g.name = e.target.value.trim() || g.name; commit(); } })),
        g.id === 'bob' ? null : row('Priority ', el('div', { class: 'inline' }, prio, prioOut), '1 = closest to the sun: asked first and given work first.'),
        g.id === 'bob' ? null : row('Pace', pace, 'Slow = thorough, fast = quick answers. Shown as orbit speed.'),
        g.id === 'bob' ? null : row('Colour', el('input', { type: 'color', value: g.color, oninput: e => { g.color = e.target.value; save(); } })),
        g.id === 'bob' ? null : row('Role', el('input', { value: g.role, onchange: e => { g.role = e.target.value; save(); } })),
        g.id === 'bob' ? null : row('Instructions', el('textarea', { rows: 4, placeholder: 'How this agent should behave (used when an LLM is connected)', value: g.instructions, onchange: e => { g.instructions = e.target.value; save(); } })),
        g.id === 'bob' ? null : el('button', { class: 'ghost small', onclick: () => { if (!confirm('Remove this agent?')) return; a.agents.splice(a.agents.indexOf(g), 1); AnnaUI.sel = ''; commit(); } }, 'Remove agent'));
      panel.hidden = false;
    }
    function drawProp() {
      const r = a.log.find(x => x.status === 'proposed'); if (!r) { prop.hidden = true; return; }
      fill(prop, el('div', { class: 'rtext' }, r.text), el('div', { class: 'rmeta' }, r.agent ? ['→ ', el('b', {}, agentName(r.agent)), ' agent '] : 'No agent is switched on for this. ',
        el('button', { class: 'primary small', onclick: () => confirmRequest(r) }, 'Confirm'), ' ', el('button', { class: 'small', onclick: () => { r.status = 'dismissed'; commit(); } }, 'Dismiss')));
      prop.hidden = false;
    }
    space.prepend(head);
    root.replaceChildren(el('div', { class: 'page anna' }, space));
    drawPanel(); drawProp();
    const closeAns = () => { AnnaUI.ask = ''; AnnaUI.chat = false; ans.hidden = true; ans.classList.remove('chat'); };
    if (AnnaUI.chat && Brain.ready()) { fill(ans, Brain.card(closeAns)); ans.hidden = false; ans.classList.add('chat'); if (AnnaUI.open) setTimeout(() => { if (input.isConnected && !dialogOpen()) input.focus(); }, 0); }
    else if (AnnaUI.ask) { fill(ans, answerCard(AnnaUI.ask, closeAns)); ans.hidden = false; }
    galaxyPointer(cv, toggle, annaSettings, () => { if (AnnaUI.sel) drawPanel(); }, close);   // moving a planet doesn't open its panel
    space.onkeydown = e => { if (e.key === 'Escape') { if (!panel.hidden) close(); closeAns(); } };
    // clicking off the chat box closes it, and the text bar with it (not while voice mode is listening)
    space.onpointerdown = e => { if (bar.contains(e.target) || ans.contains(e.target)) return; if (!ans.hidden) closeAns(); if (AnnaUI.open && !AnnaUI.listening) setOpen(false); };
    Galaxy.focus = Galaxy.hover = '';
    startGalaxy(cv, null, tip);
  }
};

function annaSettings() {
  const a = anna();
  modal(close => {
    const box = el('div', { class: 'dlg-body annaset' });
    const draw = () => {
      fill(box, el('h2', {}, 'Anna settings'),
        el('h4', {}, 'General'),
        el('label', {}, 'Name', el('input', { value: a.name, onchange: e => { a.name = e.target.value.trim() || 'Anna'; commit(); draw(); } })),
        el('h4', {}, 'Language model'),
        el('div', { class: a.llm.provider === 'local' ? 'grid2' : '' },
          el('label', {}, 'Provider', sel([['none', 'Not connected'], ['local', 'Local model'], ['scaleway', 'Scaleway'], ['deepseek', 'DeepSeek'], ...(['none', 'local', 'scaleway', 'deepseek'].includes(a.llm.provider) ? [] : [[a.llm.provider, 'Other']])], a.llm.provider, { onchange: e => { const kept = a.llm.saved = a.llm.saved || {}, names = a.llm.names = a.llm.names || {}; if (a.llm.key) kept[a.llm.provider] = a.llm.key; names[a.llm.provider] = a.llm.model || ''; a.llm.provider = e.target.value; if (kept[a.llm.provider]) a.llm.key = kept[a.llm.provider]; else delete a.llm.key; a.llm.model = names[a.llm.provider] || ''; save(); draw(); } })),
          a.llm.provider === 'local' ? el('label', {}, 'Model', el('input', { value: a.llm.model, placeholder: 'model name', onchange: e => { a.llm.model = e.target.value.trim(); save(); } })) : null),
        a.llm.provider === 'local' ? el('label', {}, 'Server address', el('input', { type: 'url', value: a.llm.url || '', placeholder: 'http://localhost:11434/v1', onchange: e => { a.llm.url = e.target.value.trim(); save(); } })) : null,
        ['deepseek', 'local', 'scaleway'].includes(a.llm.provider) ? Brain.settings(draw) : el('p', { class: 'hint' }, 'Chat works with DeepSeek or a local model. The key stays on this device and is never synced.'),
        el('h4', {}, 'Memory'), Brain.memoryPart(draw),
        el('h4', {}, 'Voice'),
        el('label', {}, 'Dictation language', sel([['en-US', 'English (US)'], ['en-GB', 'English (UK)'], ['de-DE', 'Deutsch'], ['fr-FR', 'Français'], ['es-ES', 'Español']], a.voice.lang, { onchange: e => { a.voice.lang = e.target.value; save(); } })),
        el('label', {}, 'English voice', sel(Speech.voices(), Speech.englishVoice(), { onchange: e => { a.voice.en = e.target.value; save(); draw(); } })),
        (() => {
          const shown = el('b', {}, Speech.speed().toFixed(2) + '×');
          return el('label', {}, 'Speaking speed', el('div', { class: 'inline' }, el('input', { type: 'range', min: 0.8, max: 1.2, step: 0.05, value: Speech.speed(), class: 'grow', 'aria-label': 'Speaking speed', oninput: e => { a.voice.speed = +e.target.value; shown.textContent = Speech.speed().toFixed(2) + '×'; save(); } }), shown));
        })(),
        el('button', { class: 'small', onclick: () => { Speech.unlock(); Speech.say('Hello, I am Anna. You have three tasks today, and the first one starts at nine. Shall we look at it together?'); } }, 'Hear it'),
        (() => {
          const now = a.voice.volume === undefined ? 100 : Math.round(a.voice.volume * 100), shown = el('b', {}, now + ' %');
          return el('label', {}, 'Voice volume', el('div', { class: 'inline' }, el('input', { type: 'range', min: 0, max: 100, step: 5, value: now, class: 'grow', 'aria-label': 'Voice volume', oninput: e => { a.voice.volume = e.target.value / 100; shown.textContent = e.target.value + ' %'; Speech.setVolume(); save(); } }), shown));
        })(),
        [el('label', { class: 'check' }, el('input', { type: 'checkbox', checked: !!a.voice.wake, onchange: e => { a.voice.wake = e.target.checked; Wake.retry(); save(); } }), 'Listen for “Hey Anna”'),
          el('p', { class: 'hint' }, window.groDesktop ? 'Works while GRO is open, also behind other windows. Needs Speaches running on this PC; the sound never leaves it.' : 'Works while GRO is open and on screen. With Speaches the sound stays on this computer; without it your browser may send it to its maker, such as Google or Microsoft.')],
        window.groDesktop ? [el('label', { class: 'check' }, el('input', { type: 'checkbox', disabled: !Show.can(), checked: Show.can() && Brain.options().show !== false, onchange: e => { Brain.options().show = e.target.checked; save(); } }), 'Show Anna something with the scroll wheel'),
          el('p', { class: 'hint' }, Show.can() ? 'Hold the scroll wheel anywhere in GRO and drag a box. The picture is attached to your next message. It goes only to a model on this computer and is never saved.' : 'Needs the newest Windows app. Install it once with the setup file.')] : null,
        el('p', { class: 'hint' }, 'To edit an agent, click its planet.'),
        el('div', { class: 'dlg-actions' },
          el('button', { onclick: () => { const g = { id: uid(), name: 'New agent', enabled: true, role: 'Describe what this agent does.', instructions: '' }; a.agents.push(g); anna(); AnnaUI.sel = g.id; commit(); close(); } }, 'Add agent'),
          el('button', { class: 'ghost', onclick: () => { a.agents = DEFAULT_AGENTS(); AnnaUI.sel = ''; commit(); draw(); } }, 'Reset agents'),
          el('span', { class: 'grow' }), el('button', { class: 'primary', onclick: close }, 'Done')));
    };
    draw(); return box;
  });
}
