// Today: fixed appointments + planned time blocks. Re-planning is only applied after you accept it.
const TodayUI = { proposal: null, date: '' };
const vd = () => TodayUI.date || today();
// Tasks with a date AND a time sit on the calendar at that time, for as long as their duration.
// Does task t land on date d? Repeating tasks recur forward from their date.
function occursOn(t, d) {
  if (!t.due) return false;
  if (t.due === d) return true;
  if (!t.repeat || t.due > d) return false;
  let x = t.due;
  for (let i = 0; i < 800 && x < d; i++) x = Parse.nextDue(x, t.repeat);
  return x === d;
}
const timedFor = d => S.tasks.filter(t => t.time && occursOn(t, d)).map(t => ({ taskId: t.id, start: toMin(t.time), end: Math.min(1440, toMin(t.time) + (t.mins || 30)), done: t.done }));
const plannable = () => S.tasks.filter(t => ((t.due && t.due <= today()) || (S.includeUndated && !t.due)) && !(t.time && occursOn(t, today())));
const evFor = d => S.events.filter(e => e.date === d);
const todaysEvents = () => evFor(today());
const todaysBlocks = () => (S.planDate === today() ? S.blocks : []);
const taskTitle = id => (S.tasks.find(t => t.id === id) || {}).title || 'Deleted task';
// The time to plan for is asked each time (planDialog); there are no set working hours.
const makeProposal = () => Planner.plan({ tasks: plannable(), events: [...todaysEvents(), ...timedFor(today()).filter(x => !x.done)], blocks: todaysBlocks(), now: nowMin(), dayStart: TodayUI.from || 0, dayEnd: TodayUI.until || 1440 });
// the calendar shows the whole day; the last line is its end
const hourText = m => (m >= 1440 ? '23:59' : hhmm(m));
// where to open it: a little before now, or before the first thing of the day. After that it stays where you scrolled to.
function keepScroll(box, key, start) {
  if (TodayUI.at && TodayUI.at.key === key) box.scrollTop = TodayUI.at.top; else { TodayUI.at = { key, top: 0 }; box.scrollTop = Math.max(0, start); TodayUI.at.top = box.scrollTop; }
  box.onscroll = () => { if (TodayUI.at && TodayUI.at.key === key) TodayUI.at.top = box.scrollTop; };
}
const pxMin = () => ({ small: 0.9, default: 1.2, tall: 1.8 }[X('today', 'zoom', 'default')]);

// ---- Day / Week / Month / Year ----
const CAL_MODES = [['day', 'Day'], ['week', 'Week'], ['month', 'Month'], ['year', 'Year']];
const calMode = () => TodayUI.mode || 'week'; // Week on every launch; the Day/Month choice lasts until the app is closed.
const mondayOf = d => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
const DAYN_EN = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
// date -> tasks that land on it (repeating tasks recur forward), for a visible range
function occMap(from, to) {
  const f = Parse.ymd(from), tt = Parse.ymd(to), map = {};
  S.tasks.forEach(t => {
    if (!t.due) return; let x = t.due;
    for (let i = 0; i < 1500 && x <= tt; i++) { if (x >= f) (map[x] = map[x] || []).push(t); if (!t.repeat) break; const n = Parse.nextDue(x, t.repeat); if (n === x) break; x = n; }
  });
  Object.values(map).forEach(l => l.sort((a, b) => (a.time || '99').localeCompare(b.time || '99') || a.priority - b.priority));
  return map;
}
function billsMap(from, to) { const m = {}; Calc.occurrences(S.money.items, from, to).forEach(o => { const k = Parse.ymd(o.date); (m[k] = m[k] || []).push(o); }); return m; }
function calStep(n) {
  const d = new Date(vd() + 'T00:00'), m = calMode();
  if (m === 'day') d.setDate(d.getDate() + n); else if (m === 'week') d.setDate(d.getDate() + 7 * n);
  else if (m === 'month') { d.setDate(1); d.setMonth(d.getMonth() + n); } else { d.setDate(1); d.setFullYear(d.getFullYear() + n); }
  const y = Parse.ymd(d); TodayUI.date = y === today() ? '' : y; TodayUI.proposal = null; commit();
}
const calSetMode = m => { TodayUI.mode = m; TodayUI.proposal = null; commit(); };
const calOpenDay = ymd => { TodayUI.mode = 'day'; TodayUI.date = ymd === today() ? '' : ymd; TodayUI.proposal = null; commit(); };
const calOpenMonth = ymd => { TodayUI.mode = 'month'; TodayUI.date = ymd === today() ? '' : ymd; commit(); };
function calTitle(mode, d) {
  const f = (x, o) => x.toLocaleDateString(LC(), o);
  if (mode === 'day') return f(d, { weekday: 'long', day: 'numeric', month: 'long' });
  if (mode === 'week') { const m = mondayOf(d), e = Parse.addDays(m, 6); return f(m, { day: 'numeric', month: 'short' }) + ' – ' + f(e, { day: 'numeric', month: 'short', year: 'numeric' }); }
  if (mode === 'month') return f(d, { month: 'long', year: 'numeric' });
  return String(d.getFullYear());
}
function layoutLanes(items) { // side-by-side columns for overlapping blocks
  items.sort((a, b) => a.start - b.start || b.end - a.end); let cluster = [], end = -1;
  const flush = () => { const n = Math.max(1, ...cluster.map(i => i.lane + 1)); cluster.forEach(i => { i.lanes = n; }); cluster = []; };
  items.forEach(it => { if (it.start >= end) { flush(); end = -1; } const used = cluster.filter(c => c.end > it.start).map(c => c.lane); let l = 0; while (used.includes(l)) l++; it.lane = l; cluster.push(it); end = Math.max(end, it.end); });
  flush(); return items;
}
const chipEl = (t, o = {}) => el('button', { class: 'mchip' + (t.done ? ' done' : '') + (t.time ? ' timed' : '') + (o.cls ? ' ' + o.cls : ''), title: t.title, onclick: e => { e.stopPropagation(); openTask(t.id); } }, (t.time ? t.time + ' ' : '') + t.title);
const billChip = o => el('span', { class: 'mchip bill', title: o.item.name }, (o.amount > 0 ? '+' : '−') + moneyFmt(Math.abs(o.amount)) + ' ' + o.item.name);

function drawCalBody() {
  const body = $('#calbody'); if (!body) return;
  const mode = calMode(), d = new Date(vd() + 'T00:00'), t0 = today();
  if (mode === 'week') {
    const mon = mondayOf(d), days = [...Array(7)].map((_, i) => Parse.addDays(mon, i)), map = occMap(days[0], days[6]), bm = billsMap(days[0], days[6]);
    let lo = 1440;
    days.forEach(x => (map[Parse.ymd(x)] || []).forEach(t => { if (t.time) lo = Math.min(lo, toMin(t.time)); }));
    const first = 0, last = 1440, span = last;
    const head = el('div', { class: 'wkrow wkhead' }, el('span', {}), days.map(x => { const k = Parse.ymd(x); return el('button', { class: 'wkday' + (k === t0 ? ' today' : '') + (k === vd() ? ' sel' : ''), onclick: () => calOpenDay(k) }, dayNames()[(x.getDay() + 6) % 7], el('b', {}, String(x.getDate()))); }));
    const all = el('div', { class: 'wkrow wkall' }, el('span', { class: 'wklbl' }, 'all day'), days.map(x => { const k = Parse.ymd(x); return el('div', { class: 'wkallc' },
      (map[k] || []).filter(t => !t.time).map(t => chipEl(t)), (bm[k] || []).map(billChip)); }));
    const scroll = el('div', { class: 'wkscroll' }), grid = el('div', { class: 'wkgrid' });
    scroll.append(grid); fill(body, el('div', { class: 'wk' }, head, all, scroll));
    const PX = Math.max(pxMin() * 0.5, (scroll.clientHeight - 2) / span); grid.style.height = span * PX + 'px';
    const hours = el('div', { class: 'wkhours' }, [...Array(span / 60 + 1)].map((_, i) => el('i', { style: `top:${i * 60 * PX}px` }, hourText(i * 60))));
    const cols = days.map(x => {
      const k = Parse.ymd(x), isT = k === t0, items = (map[k] || []).filter(t => t.time).map(t => ({ taskId: t.id, start: toMin(t.time), end: Math.min(1440, toMin(t.time) + (t.mins || 30)), cls: 'timed' + (t.done ? ' done' : '') }));
      if (isT) todaysBlocks().forEach(b => items.push({ taskId: b.taskId, start: b.start, end: b.end, cls: 'task' }));
      layoutLanes(items);
      return el('div', { class: 'wkcol' + (isT ? ' today' : ''), onclick: () => calOpenDay(k) },
        [...Array(span / 60)].map((_, i) => el('div', { class: 'wkline', style: `top:${i * 60 * PX}px` })),
        items.map(it => el('div', { class: 'block wkb ' + it.cls, title: taskTitle(it.taskId), onclick: e => { e.stopPropagation(); openTask(it.taskId); },
          style: `top:${(it.start - first) * PX}px;height:${Math.max(14, (it.end - it.start) * PX - 1)}px;left:${(it.lane / it.lanes) * 100}%;width:calc(${100 / it.lanes}% - 3px)` }, hhmm(it.start) + ' ' + taskTitle(it.taskId))),
        isT && nowMin() >= first && nowMin() <= last ? el('div', { class: 'wknow', style: `top:${(nowMin() - first) * PX}px` }) : null);
    });
    grid.replaceChildren(hours, ...cols);
    keepScroll(scroll, 'week ' + Parse.ymd(mon), (Math.min(days.some(x => Parse.ymd(x) === t0) ? nowMin() : 1440, lo === 1440 ? 480 : lo) - 60) * PX);
  } else if (mode === 'month') {
    const f1 = new Date(d.getFullYear(), d.getMonth(), 1), start = mondayOf(f1), weeks = Math.ceil((((f1.getDay() + 6) % 7) + new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()) / 7);
    const end = Parse.addDays(start, weeks * 7 - 1), map = occMap(start, end), bm = billsMap(start, end);
    const grid = el('div', { class: 'mogrid', style: `grid-template-rows:repeat(${weeks},1fr)` });
    fill(body, el('div', { class: 'mo' }, el('div', { class: 'mohead' }, dayNames().map(n => el('span', {}, n))), grid));
    const maxChips = Math.max(1, Math.floor((grid.clientHeight / weeks - 30) / 20));
    for (let i = 0; i < weeks * 7; i++) {
      const x = Parse.addDays(start, i), k = Parse.ymd(x), list = [...(map[k] || []).map(t => ({ t })), ...(bm[k] || []).map(o => ({ o }))];
      grid.append(el('div', { class: 'mcell' + (x.getMonth() !== d.getMonth() ? ' dim' : '') + (k === t0 ? ' today' : '') + (k === vd() ? ' sel' : ''), onclick: () => calOpenDay(k) },
        el('span', { class: 'mnum' }, String(x.getDate())),
        list.slice(0, list.length > maxChips ? maxChips - 1 : maxChips).map(it => it.t ? chipEl(it.t) : billChip(it.o)),
        list.length > maxChips ? el('span', { class: 'mmore' }, `+${list.length - (maxChips - 1)} more`) : null));
    }
  } else if (mode === 'year') {
    const y = d.getFullYear(), map = occMap(new Date(y, 0, 1), new Date(y, 11, 31)), bm = billsMap(new Date(y, 0, 1), new Date(y, 11, 31));
    fill(body, el('div', { class: 'yr' }, [...Array(12)].map((_, m) => {
      const f1 = new Date(y, m, 1), off = (f1.getDay() + 6) % 7, n = new Date(y, m + 1, 0).getDate();
      return el('section', { class: 'ymo' }, el('button', { class: 'ymt', onclick: () => calOpenMonth(Parse.ymd(f1)) }, f1.toLocaleDateString(LC(), { month: 'long' })),
        el('div', { class: 'ygrid' }, dayNames().map(w => el('small', {}, w.startsWith('周') ? w.slice(1) : w[0])), [...Array(off)].map(() => el('span', {})),
          [...Array(n)].map((_, i) => { const k = Parse.ymd(new Date(y, m, i + 1)), c = (map[k] || []).length + (bm[k] || []).length;
            return el('button', { class: 'yd' + (k === t0 ? ' today' : '') + (c ? ' lv' + Math.min(3, c > 3 ? 3 : c > 1 ? 2 : 1) : ''), title: c ? `${c} item${c === 1 ? '' : 's'}` : '', onclick: () => calOpenDay(k) }, String(i + 1)); })));
    })));
  }
}

Views.today = {
  render(root) {
    TodayUI.proposal = null;
    const mode = calMode(), t0 = vd(), isToday = t0 === today(), vdt = new Date(t0 + 'T00:00'), day = mode === 'day';
    const unit = { day: 'day', week: 'week', month: 'month', year: 'year' }[mode];
    const planBtn = day && isToday ? el('button', { class: 'primary', id: 'replan', onclick: planDialog },
      todaysBlocks().length ? 'Re-plan from now' : 'Plan my day') : null;
    const nav = el('div', { class: 'daynav calnav' },
      el('button', { class: 'calicon', title: 'Previous ' + unit, onclick: () => calStep(-1) }, '‹'),
      el('h2', {}, calTitle(mode, vdt)),
      el('button', { class: 'calicon', title: 'Next ' + unit, onclick: () => calStep(1) }, '›'),
      TodayUI.date ? el('button', { class: 'ghost', onclick: () => { TodayUI.date = ''; commit(); } }, 'Today') : null,
      el('span', { class: 'grow' }), planBtn,
      el('div', { class: 'seg', role: 'group', 'aria-label': 'Calendar view' }, CAL_MODES.map(([m, label]) => el('button', { class: mode === m ? 'on' : '', 'aria-pressed': String(mode === m), onclick: () => calSetMode(m) }, label))));
    let allDay = null;
    if (day) {
      const tasks = (occMap(vdt, vdt)[t0] || []).filter(t => !t.time), bills = billsMap(vdt, vdt)[t0] || [];
      if (tasks.length || bills.length) allDay = el('div', { class: 'dayall' }, tasks.map(t => chipEl(t)), bills.map(billChip));
    }
    const right = el('section', { class: 'card calcard' }, nav,
      day ? [allDay, el('div', { id: 'banner', hidden: true }), el('div', { id: 'tlwrap' }, el('div', { id: 'timeline' }))]
        : el('div', { id: 'calbody' }));
    root.replaceChildren(el('div', { class: 'page today solo m-' + mode }, right));
    if (day) { drawBanner(); drawTimeline(); } else drawCalBody();
    // Everything stretches with the window: redraw whenever the box changes size.
    if (TodayUI.ro) TodayUI.ro.disconnect();
    const box = day ? $('#tlwrap') : $('#calbody');
    if (window.ResizeObserver && box) { let w = 0, h = 0; TodayUI.ro = new ResizeObserver(() => { if (box.clientWidth === w && box.clientHeight === h) return; w = box.clientWidth; h = box.clientHeight; day ? drawTimeline() : drawCalBody(); }); TodayUI.ro.observe(box); }
  },
  tick() { if (!dialogOpen() && $('#timeline')) { drawBanner(); drawTimeline(); } else if (!dialogOpen() && calMode() === 'week') drawCalBody(); }
};

// "Plan my day" asks from when until when, every time
function planDialog() {
  modal(close => {
    const from = el('input', { type: 'time', value: hhmm(Math.min(1435, Math.ceil(nowMin() / 5) * 5)) }), until = el('input', { type: 'time', value: TodayUI.until ? hhmm(Math.min(1439, TodayUI.until)) : '' }), msg = el('p', { class: 'hint' });
    const go = () => {
      const a = from.value && toMin(from.value), b = until.value && toMin(until.value);
      if (!from.value || !until.value || b <= a) { msg.textContent = trString('Enter from when until when.'); (until.value ? from : until).focus(); return; }
      TodayUI.from = a; TodayUI.until = b; close(); TodayUI.proposal = makeProposal(); drawBanner(); drawTimeline();
    };
    return el('div', { class: 'dlg-body' }, el('h2', {}, 'Plan my day'),
      el('div', { class: 'grid2' }, el('label', {}, 'From', from), el('label', {}, 'Until', until)), msg,
      el('label', { class: 'check' }, el('input', { type: 'checkbox', checked: S.includeUndated, onchange: e => { S.includeUndated = e.target.checked; save(); } }), 'Also plan tasks with no date'),
      el('div', { class: 'dlg-actions' }, el('span', { class: 'grow' }), el('button', { class: 'ghost', onclick: close }, 'Cancel'), el('button', { class: 'primary', onclick: go }, 'Plan')));
  });
}

function drawBanner() {
  const b = $('#banner'); if (!b) return;
  b.replaceChildren();
  const p = TodayUI.proposal;
  if (p) {
    const lines = Planner.diff(todaysBlocks(), p.blocks).map(c => {
      if (c.type === 'added') return `Add "${taskTitle(c.taskId)}" at ${hhmm(c.to.start)}`;
      if (c.type === 'removed') return (S.tasks.find(t => t.id === c.taskId) || {}).done ? `"${taskTitle(c.taskId)}" is done, so its time is freed` : `Take "${taskTitle(c.taskId)}" off today`;
      return `Move "${taskTitle(c.taskId)}": ${hhmm(c.from.start)}–${hhmm(c.from.end)} → ${hhmm(c.to.start)}–${hhmm(c.to.end)}`;
    });
    p.unplaced.forEach(id => lines.push(`No room today for "${taskTitle(id)}"`));
    b.append(el('b', {}, 'Proposed plan (nothing has changed yet)'),
      ...(lines.length ? lines : ['No changes needed']).map(l => el('div', {}, l)),
      el('button', { class: 'primary', onclick: acceptPlan }, 'Accept'), ' ',
      el('button', { onclick: () => { TodayUI.proposal = null; drawBanner(); drawTimeline(); } }, 'Keep current plan'));
  } else {
    const late = todaysBlocks().filter(x => x.end <= nowMin() && S.tasks.some(t => t.id === x.taskId && !t.done));
    if (late.length) b.append(`Time is up but not ticked off: ${late.map(x => taskTitle(x.taskId)).join(', ')}. Tick it if done, or re-plan.`);
  }
  b.hidden = !b.childNodes.length;
}

function acceptPlan() {
  const fresh = makeProposal(); // the clock may have moved since the preview
  if (JSON.stringify(fresh) !== JSON.stringify(TodayUI.proposal)) { TodayUI.proposal = fresh; drawBanner(); drawTimeline(); return; }
  S.blocks = fresh.blocks; S.planDate = today();
  commit();
}

function drawTimeline() {
  const tl = $('#timeline'); if (!tl) return;
  // At least a readable hour height (Style > Timeline height), but fill the whole box when there is room.
  const wrap = $('#tlwrap'), minPx = pxMin() * 0.6;
  const p = TodayUI.proposal, blocks = p ? p.blocks : todaysBlocks();
  const d = vd(), isToday = d === today();
  const items = [
    ...evFor(d).map(e => ({ ...e, kind: 'event', label: e.title })),
    ...timedFor(d).map(b => ({ ...b, kind: 'task timed' + (b.done ? ' done' : ''), label: taskTitle(b.taskId) })),
    ...(isToday ? blocks : []).map(b => ({ ...b, kind: p ? 'task preview' : 'task', label: taskTitle(b.taskId), taskId: b.taskId }))
  ];
  const first = 0, last = 1440;
  const PX = Math.max(minPx, wrap ? (wrap.clientHeight - 26) / (last - first) : minPx);
  const at = (n, top, h) => { n.style.top = (top - first) * PX + 'px'; if (h) n.style.height = h * PX + 'px'; return n; };
  const nodes = [];
  for (let m = first; m <= last; m += 60) nodes.push(at(el('div', { class: 'hour' }, el('i', {}, hourText(m))), m));
  items.forEach(i => nodes.push(at(el('div', { class: 'block ' + i.kind, onclick: i.taskId && !p ? () => openTask(i.taskId) : null }, `${hhmm(i.start)} ${i.label}`), i.start, i.end - i.start)));
  if (isToday && nowMin() >= first && nowMin() <= last) nodes.push(at(el('div', { id: 'now' }), nowMin()));
  tl.style.height = (last - first) * PX + 'px';
  fill(tl, nodes);
  if (wrap) keepScroll(wrap, 'day ' + d, (Math.min(isToday ? nowMin() : 1440, items.length ? Math.min(...items.map(i => i.start)) : 480) - 60) * PX);
}
