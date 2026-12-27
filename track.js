// Track page: "time since" timers (no graphs), routine counters (e.g. meditation 3/7 per week) and measurements (weight, calories) that open into graphs.
const TrackUI = { open: {}, range: {}, tab: 'fitness', fit: 'diary', date: '' };
const TK = () => { const t = S.track = S.track || {}; t.timers = t.timers || []; t.routines = t.routines || []; t.metrics = t.metrics || []; return t; };
const DAYMS = 864e5;
const tkDate = ts => new Date(ts).toLocaleString(LC(), { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const tkShort = ts => new Date(ts).toLocaleDateString(LC(), { day: 'numeric', month: 'short' });
const toLocalInput = ts => { const d = new Date(ts); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`; };
const num = v => Math.round(v * 100) / 100;

function fmtElapsed(ms) {
  ms = Math.max(0, ms);
  const d = Math.floor(ms / DAYMS), h = Math.floor(ms / 36e5) % 24, m = Math.floor(ms / 6e4) % 60, s = Math.floor(ms / 1000) % 60;
  if (d) return `${d}${du(0)} ${h}${du(1)} ${pad2(m)}${du(2)}`;
  if (h) return `${h}${du(1)} ${pad2(m)}${du(2)} ${pad2(s)}${du(3)}`;
  return `${m}${du(2)} ${pad2(s)}${du(3)}`;
}
const bestOf = t => Math.max(Date.now() - t.start, ...(t.history || []).map(h => h.end - h.start));

// ---- periods for routines ----
function periodStart(ts, period) {
  const d = new Date(ts); d.setHours(0, 0, 0, 0);
  if (period === 'week') d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  if (period === 'month') d.setDate(1);
  return d.getTime();
}
function periodNext(ts, period) {
  const d = new Date(ts);
  if (period === 'day') d.setDate(d.getDate() + 1); else if (period === 'week') d.setDate(d.getDate() + 7); else d.setMonth(d.getMonth() + 1);
  return d.getTime();
}
const periodBack = (ts, period) => { const d = new Date(ts); if (period === 'day') d.setDate(d.getDate() - 1); else if (period === 'week') d.setDate(d.getDate() - 7); else d.setMonth(d.getMonth() - 1); return d.getTime(); };
const countIn = (r, from, to) => r.logs.filter(t => t >= from && t < to).length;
const PERIOD_LABEL = { day: 'today', week: 'this week', month: 'this month' };

// ---- metrics: one point per day ----
function daily(m) {
  const by = {};
  m.entries.slice().sort((a, b) => a.t - b.t).forEach(e => {
    const k = periodStart(e.t, 'day');
    by[k] = m.agg === 'sum' ? (by[k] || 0) + e.v : e.v;
  });
  return Object.keys(by).map(k => ({ t: +k, v: num(by[k]) })).sort((a, b) => a.t - b.t);
}

// ---- tiny SVG charts ----
const SVGNS = 'http://www.w3.org/2000/svg';
const sv = (tag, attrs, ...kids) => { const n = document.createElementNS(SVGNS, tag); for (const [k, v] of Object.entries(attrs || {})) n.setAttribute(k, v); kids.forEach(k => k && n.append(k)); return n; };
function niceTicks(min, max, n = 4) {
  if (min === max) { min -= 1; max += 1; }
  const step0 = (max - min) / n, mag = 10 ** Math.floor(Math.log10(step0)), step = [1, 2, 2.5, 5, 10].map(f => f * mag).find(s => s >= step0);
  const lo = Math.floor(min / step) * step, hi = Math.ceil(max / step) * step, out = [];
  for (let v = lo; v <= hi + step / 2; v += step) out.push(num(v));
  return out;
}
function frame(W, H, P, ticks, yOf, label) {
  const g = sv('g', {});
  ticks.forEach(v => { g.append(sv('line', { x1: P.l, x2: W - P.r, y1: yOf(v), y2: yOf(v), class: 'ch-grid' })); const t = sv('text', { x: P.l - 6, y: yOf(v) + 4, class: 'ch-txt', 'text-anchor': 'end' }); t.textContent = v; g.append(t); });
  return g;
}
function lineChart(pts, goal, unit) {
  const W = innerWidth < 700 ? 340 : 660, H = innerWidth < 700 ? 200 : 240, P = { l: 40, r: 14, t: 14, b: 26 };
  if (!pts.length) return el('p', { class: 'hint' }, 'No entries in this range yet.');
  const vals = pts.map(p => p.v).concat(goal != null ? [goal] : []);
  const ticks = niceTicks(Math.min(...vals), Math.max(...vals)), lo = ticks[0], hi = ticks[ticks.length - 1];
  const t0 = pts[0].t, t1 = pts[pts.length - 1].t, span = Math.max(1, t1 - t0);
  const x = t => P.l + (pts.length === 1 ? (W - P.l - P.r) / 2 : (t - t0) / span * (W - P.l - P.r));
  const y = v => P.t + (1 - (v - lo) / (hi - lo || 1)) * (H - P.t - P.b);
  const svg = sv('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img', 'aria-label': 'Graph over time' });
  svg.append(frame(W, H, P, ticks, y));
  (pts.length < 2 ? [1.5] : [0, 1, 2, 3]).forEach(i => { const t = t0 + span * i / 3; const tx = sv('text', { x: x(t), y: H - 6, class: 'ch-txt', 'text-anchor': i === 0 ? 'start' : i === 3 ? 'end' : 'middle' }); tx.textContent = tkShort(t); svg.append(tx); });
  if (goal != null) { svg.append(sv('line', { x1: P.l, x2: W - P.r, y1: y(goal), y2: y(goal), class: 'ch-goal' })); const t = sv('text', { x: W - P.r, y: y(goal) - 4, class: 'ch-txt', 'text-anchor': 'end' }); t.textContent = 'Goal ' + goal; svg.append(t); }
  if (pts.length > 1) svg.append(sv('path', { d: pts.map((p, i) => (i ? 'L' : 'M') + x(p.t).toFixed(1) + ' ' + y(p.v).toFixed(1)).join(' '), class: 'ch-line' }));
  pts.forEach(p => { const c = sv('circle', { cx: x(p.t), cy: y(p.v), r: pts.length > 60 ? 2 : 3.5, class: 'ch-dot' }); const ti = sv('title', {}); ti.textContent = `${tkShort(p.t)}: ${p.v}${unit ? ' ' + unit : ''}`; c.append(ti); svg.append(c); });
  return svg;
}
function barChart(bars, target, labelOf) {
  const W = innerWidth < 700 ? 340 : 660, H = 200, P = { l: 30, r: 10, t: 12, b: 26 };
  const top = Math.max(target, ...bars.map(b => b.n), 1), ticks = niceTicks(0, top, 4), hi = ticks[ticks.length - 1];
  const y = v => P.t + (1 - v / hi) * (H - P.t - P.b), bw = (W - P.l - P.r) / bars.length;
  const svg = sv('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img', 'aria-label': 'Routine history' });
  svg.append(frame(W, H, P, ticks, y));
  bars.forEach((b, i) => {
    const r = sv('rect', { x: P.l + i * bw + bw * .15, width: bw * .7, y: y(b.n), height: Math.max(0, y(0) - y(b.n)), rx: 3, class: 'ch-bar' + (b.n >= target ? ' hit' : '') });
    const ti = sv('title', {}); ti.textContent = `${labelOf(b.t)}: ${b.n} of ${target}`; r.append(ti); svg.append(r);
    if ((bars.length - 1 - i) % Math.ceil(bars.length / (W < 400 ? 4 : 6)) === 0) { const t = sv('text', { x: P.l + i * bw + bw / 2, y: H - 6, class: 'ch-txt', 'text-anchor': 'middle' }); t.textContent = tkShort(b.t); svg.append(t); }
  });
  svg.append(sv('line', { x1: P.l, x2: W - P.r, y1: y(target), y2: y(target), class: 'ch-goal' }));
  return svg;
}

// ---- dialogs ----
function timerDialog(item) {
  const t = item || { id: uid(), name: '', start: Date.now(), history: [] };
  modal(close => {
    const name = el('input', { class: 'dlg-title', placeholder: 'e.g. Quit smoking', value: t.name, 'data-user': '' });
    const start = el('input', { type: 'datetime-local', value: toLocalInput(t.start) });
    return el('div', { class: 'dlg-body' }, el('h2', {}, item ? 'Edit timer' : 'New timer'), name,
      el('label', {}, 'Start date and time', start),
      el('div', { class: 'dlg-actions' },
        item ? el('button', { class: 'danger', onclick: () => { TK().timers = TK().timers.filter(x => x !== item); close(); commit(); } }, 'Delete') : null,
        el('span', { class: 'grow' }), el('button', { onclick: close }, 'Cancel'),
        el('button', { class: 'primary', onclick: () => {
          if (!name.value.trim()) return;
          const ts = new Date(start.value).getTime(); t.name = name.value.trim(); t.start = isNaN(ts) ? t.start : Math.min(ts, Date.now());
          if (!item) TK().timers.push(t); close(); commit();
        } }, 'Save')));
  });
}
function routineDialog(item) {
  const r = item || { id: uid(), name: '', target: 7, period: 'week', logs: [] };
  modal(close => {
    const name = el('input', { class: 'dlg-title', placeholder: 'e.g. Meditation', value: r.name, 'data-user': '' });
    const target = el('input', { type: 'number', min: 1, max: 99, value: r.target, style: 'width:90px' });
    const period = sel([['day', 'per day'], ['week', 'per week'], ['month', 'per month']], r.period);
    return el('div', { class: 'dlg-body' }, el('h2', {}, item ? 'Edit routine' : 'New routine'), name,
      el('div', { class: 'grid2' }, el('label', {}, 'Goal', target), el('label', {}, 'How often', period)),
      el('div', { class: 'dlg-actions' },
        item ? el('button', { class: 'danger', onclick: () => { TK().routines = TK().routines.filter(x => x !== item); close(); commit(); } }, 'Delete') : null,
        el('span', { class: 'grow' }), el('button', { onclick: close }, 'Cancel'),
        el('button', { class: 'primary', onclick: () => {
          if (!name.value.trim()) return;
          Object.assign(r, { name: name.value.trim(), target: Math.min(99, Math.max(1, Math.round(+target.value) || 1)), period: period.value });
          if (!item) TK().routines.push(r); close(); commit();
        } }, 'Save')));
  });
}
const PRESETS = [['Weight', 'kg', 'last'], ['Calories', 'kcal', 'sum'], ['Steps', 'steps', 'sum'], ['Water', 'ml', 'sum'], ['Sleep', 'h', 'last'], ['Body fat', '%', 'last']];
function metricDialog(item) {
  const m = item || { id: uid(), name: '', unit: '', agg: 'last', goal: null, entries: [] };
  modal(close => {
    const name = el('input', { class: 'dlg-title', placeholder: 'e.g. Weight', value: m.name, 'data-user': '' });
    const unit = el('input', { placeholder: 'kg, kcal…', value: m.unit, style: 'width:100px', 'data-user': '' });
    const agg = sel([['last', 'Latest value of the day (weight)'], ['sum', 'Add up during the day (calories)']], m.agg);
    const goal = el('input', { type: 'number', step: 'any', placeholder: 'optional', value: m.goal == null ? '' : m.goal, style: 'width:110px' });
    return el('div', { class: 'dlg-body' }, el('h2', {}, item ? 'Edit measurement' : 'New measurement'),
      item ? null : el('div', { class: 'chips' }, PRESETS.map(([n, u, a]) => el('button', { type: 'button', class: 'chip', onclick: () => { name.value = n; unit.value = u; agg.value = a; } }, n))),
      name, el('div', { class: 'grid2' }, el('label', {}, 'Unit', unit), el('label', {}, 'Goal line', goal)), el('label', {}, 'Several entries in one day', agg),
      el('div', { class: 'dlg-actions' },
        item ? el('button', { class: 'danger', onclick: () => { TK().metrics = TK().metrics.filter(x => x !== item); close(); commit(); } }, 'Delete') : null,
        el('span', { class: 'grow' }), el('button', { onclick: close }, 'Cancel'),
        el('button', { class: 'primary', onclick: () => {
          if (!name.value.trim()) return;
          Object.assign(m, { name: name.value.trim(), unit: unit.value.trim(), agg: agg.value, goal: goal.value === '' ? null : +goal.value });
          if (!item) TK().metrics.push(m); close(); commit();
        } }, 'Save')));
  });
}
// ---- cards ----
const editBtn = fn => el('button', { class: 'ghost tk-edit', onclick: fn }, 'Edit');
const stat = (label, value) => el('div', {}, el('span', {}, label), el('b', { 'data-user': '' }, value));
function timerCard(t) {
  return el('div', { class: 'card tk-card' },
    el('div', { class: 'tk-head' }, el('b', { 'data-user': '' }, t.name), el('span', { class: 'grow' }), editBtn(() => timerDialog(t))),
    el('div', { class: 'tk-big tk-clock', 'data-start': t.start, 'data-user': '' }, fmtElapsed(Date.now() - t.start)),
    el('div', { class: 'hint' }, 'Since ', el('span', { 'data-user': '' }, tkDate(t.start))),
    el('div', { class: 'tk-stats' }, stat('Best', fmtElapsed(bestOf(t))), stat('Resets', String((t.history || []).length))),
    el('button', { class: 'tk-reset', onclick: () => {
      const prev = { start: t.start, hist: t.history.slice() };
      t.history.push({ start: t.start, end: Date.now() }); t.start = Date.now(); commit();
      toast('Timer reset.', 'Undo', () => { t.start = prev.start; t.history = prev.hist; commit(); });
    } }, 'Reset now'));
}
function routineCard(r) {
  const now = Date.now(), from = periodStart(now, r.period), to = periodNext(from, r.period), n = countIn(r, from, to), open = TrackUI.open[r.id];
  const dots = r.target <= 14 ? el('div', { class: 'tk-dots' }, Array.from({ length: r.target }, (_, i) => el('span', { class: i < n ? 'on' : '' }))) : el('div', { class: 'tk-bar' }, el('span', { style: `width:${Math.min(100, n / r.target * 100)}%` }));
  const card = el('div', { class: 'card tk-card tk-routine' + (open ? ' open' : ''), onclick: e => { if (e.target.closest('button, .chart')) return; TrackUI.open[r.id] = !open; App.render(); } },
    el('div', { class: 'tk-row tk-rline' },
      el('div', { class: 'tk-rname' }, el('b', { 'data-user': '' }, r.name), el('span', { class: 'hint' }, el('b', { class: 'tk-count' + (n >= r.target ? ' done' : ''), 'data-user': '' }, `${n} / ${r.target}`), ' ', el('span', {}, PERIOD_LABEL[r.period]))),
      el('button', { class: 'tk-minus', title: 'Remove the last tick', 'aria-label': 'Remove the last tick', disabled: !n, onclick: () => { const last = Math.max(...r.logs.filter(t => t >= from && t < to)); r.logs.splice(r.logs.indexOf(last), 1); commit(); } }, '−'),
      el('button', { class: 'primary tk-plus', title: 'Add one', 'aria-label': 'Add one to ' + r.name, onclick: () => { r.logs.push(Date.now()); commit(); } }, plus())),
    dots,
    el('div', { class: 'tk-foot' }, el('button', { class: 'ghost tk-more', 'aria-expanded': String(!!open), onclick: () => { TrackUI.open[r.id] = !open; App.render(); } }, open ? 'Hide graph' : 'Show graph'), el('span', { class: 'grow' }), editBtn(() => routineDialog(r))));
  if (open) {
    const bars = []; let s = from;
    for (let i = 0; i < 12; i++) { bars.unshift({ t: s, n: countIn(r, s, periodNext(s, r.period)) }); s = periodBack(s, r.period); }
    card.append(barChart(bars, r.target, ts => tkShort(ts)), el('p', { class: 'hint' }, `Last 12 ${r.period === 'day' ? 'days' : r.period === 'week' ? 'weeks' : 'months'}. A green bar means the goal was reached.`));
  }
  return card;
}
const RANGES = [['7', '7 days'], ['30', '30 days'], ['90', '90 days'], ['365', '1 year'], ['all', 'All']];
function metricCard(m) {
  const open = TrackUI.open[m.id] !== false, days = daily(m), last = days[days.length - 1], prev = days[days.length - 2];
  const delta = last && prev ? num(last.v - prev.v) : null;
  const v = el('input', { type: 'number', step: 'any', placeholder: m.agg === 'sum' ? 'Add amount' : 'Value', 'aria-label': 'Value for ' + m.name, style: 'width:110px', class: 'tk-val' });
  const when = el('input', { type: 'datetime-local', value: toLocalInput(Date.now()), 'aria-label': 'Date' });
  const add = () => { if (v.value === '' || isNaN(+v.value)) return; const ts = new Date(when.value).getTime(); m.entries.push({ t: !isNaN(ts) ? Math.min(ts, Date.now()) : Date.now(), v: +v.value }); commit(); };
  v.onkeydown = e => { if (e.key === 'Enter') add(); };
  const todayTotal = m.agg === 'sum' && last && last.t === periodStart(Date.now(), 'day') ? last.v : null;
  const card = el('div', { class: 'card tk-card' },
    el('div', { class: 'tk-head' }, el('b', { 'data-user': '' }, m.name), el('span', { class: 'grow' }), editBtn(() => metricDialog(m))),
    el('div', {}, el('div', { class: 'tk-big', 'data-user': '' }, last ? `${last.v} ${m.unit}`.trim() : '—'),
      el('div', { class: 'hint' }, last ? [m.agg === 'sum' ? (todayTotal != null ? 'Today' : 'Last logged ' + tkShort(last.t)) : 'Latest ' + tkShort(last.t), delta != null && delta !== 0 ? ` · ${delta > 0 ? '+' : ''}${delta} vs ${tkShort(prev.t)}` : '', m.goal != null ? ` · Goal ${m.goal}` : ''] : 'No entries yet')),
    el('div', { class: 'tk-logrow' }, v, when, el('button', { class: 'primary', onclick: add }, 'Log')));
  if (open) {
    const rg = TrackUI.range[m.id] || '30', since = rg === 'all' ? 0 : Date.now() - (+rg) * DAYMS, pts = days.filter(p => p.t >= since - DAYMS);
    const vals = pts.map(p => p.v), avg = vals.length ? num(vals.reduce((a, b) => a + b, 0) / vals.length) : null;
    card.append(
      el('div', { class: 'seg tk-range' }, RANGES.map(([id, l]) => el('button', { class: rg === id ? 'on' : '', onclick: () => { TrackUI.range[m.id] = id; App.render(); } }, l))),
      lineChart(pts, m.goal, m.unit),
      vals.length ? el('p', { class: 'hint' }, `Lowest ${Math.min(...vals)} · Highest ${Math.max(...vals)} · Average ${avg}${m.unit ? ' ' + m.unit : ''} · ${vals.length} day${vals.length > 1 ? 's' : ''}`) : null,
      m.entries.length ? el('details', {}, el('summary', { class: 'hint' }, 'Entries'), el('div', { class: 'tk-entries' }, m.entries.slice().sort((a, b) => b.t - a.t).slice(0, 30).map(e =>
        el('div', {}, el('span', { class: 'hint' }, tkDate(e.t)), el('b', { 'data-user': '' }, ` ${e.v} ${m.unit}`.trimEnd()), el('span', { class: 'grow' }),
          el('button', { class: 'ghost', 'aria-label': 'Delete entry', onclick: () => { m.entries.splice(m.entries.indexOf(e), 1); commit(); } }, '✕'))))) : null);
  }
  card.append(el('div', { class: 'tk-foot' }, el('button', { class: 'ghost tk-more', onclick: () => { TrackUI.open[m.id] = !open; App.render(); } }, open ? 'Hide graph' : 'Show graph')));
  return card;
}

// ---- food diary ----
const MEALS = [['b', 'Breakfast'], ['l', 'Lunch'], ['d', 'Dinner'], ['s', 'Snacks']];
const mealWord = m => trString((MEALS.find(x => x[0] === m) || ['', ''])[1]);
const MACROS = [['p', 'Protein'], ['c', 'Carbs'], ['f', 'Fat']];
// Read without creating anything, so an untouched day or goal never overwrites one from another device.
const goals = () => Object.assign({ kcal: null, p: null, c: null, f: null, water: 8 }, TK().goals);
const dayOf = d => Object.assign({ food: [], ex: [], water: 0 }, (TK().diary || {})[d]);
const dayEdit = d => { const t = TK(); t.diary = t.diary || {}; const x = t.diary[d] = t.diary[d] || {}; x.food = x.food || []; x.ex = x.ex || []; x.water = x.water || 0; return x; };
const shiftDay = (ymd, n) => { const d = new Date(ymd + 'T00:00'); d.setDate(d.getDate() + n); return Parse.ymd(d); };
const total = (list, k) => num(list.reduce((a, x) => a + (+x[k] || 0) * (x.qty || 1), 0));
const show = v => Math.round(v).toLocaleString(LC());
const viewDay = () => (TrackUI.date && TrackUI.date < today() ? TrackUI.date : today());
function streak() {
  let d = today(), n = 0;
  if (!dayOf(d).food.length) d = shiftDay(d, -1);   // today is not over yet
  while (dayOf(d).food.length) { n++; d = shiftDay(d, -1); }
  return n;
}
// Foods logged before, newest first, one per name.
function recentFoods() {
  const seen = new Map(), diary = TK().diary || {};
  Object.keys(diary).sort().reverse().forEach(d => (diary[d].food || []).slice().reverse().forEach(f => { const k = f.name.toLowerCase(); if (!seen.has(k)) seen.set(k, f); }));
  return [...seen.values()];
}

const field = (label, props) => { const i = el('input', props); return [el('label', {}, label, i), i]; };
const numIn = (label, value) => field(label, { type: 'number', min: 0, step: 'any', inputMode: 'decimal', value: value == null ? '' : value });
const readNum = i => (i.value === '' || !(+i.value >= 0) ? null : +i.value);

function foodDialog(date, meal, item) {
  modal(close => {
    const name = el('input', { class: 'dlg-title', placeholder: 'Food or drink', value: item ? item.name : '', autocomplete: 'off', 'data-user': '' });
    const [kl, kcal] = numIn('Calories per serving', item && item.kcal);
    const [ql, qty] = numIn('Servings', item ? item.qty || 1 : 1);
    const macros = MACROS.map(([k, label]) => [k, ...numIn(label + ' (g)', item && item[k])]);
    const where = sel(MEALS, meal);
    const list = el('div', { class: 'fd-recent' });
    const all = recentFoods();
    const fillList = () => {
      const q = name.value.trim().toLowerCase(), hits = all.filter(f => !q || f.name.toLowerCase().includes(q)).slice(0, 6);
      fill(list, !item && hits.length ? [el('span', { class: 'hint' }, 'Recent'), hits.map(f => el('button', { type: 'button', class: 'fd-row', onclick: () => {
        name.value = f.name; kcal.value = f.kcal; macros.forEach(([k, , i]) => { i.value = f[k] == null ? '' : f[k]; }); qty.focus();
      } }, el('span', { 'data-user': '' }, f.name), el('b', { 'data-user': '' }, show(f.kcal))))] : null);
    };
    name.oninput = fillList; fillList();
    const save_ = () => {
      if (!name.value.trim()) return name.focus();
      if (readNum(kcal) == null) return kcal.focus();
      const rec = { id: item ? item.id : uid(), meal: where.value, name: name.value.trim(), kcal: readNum(kcal), qty: readNum(qty) || 1 };
      macros.forEach(([k, , i]) => { rec[k] = readNum(i); });
      const D = dayEdit(date), at = D.food.findIndex(x => x.id === rec.id);
      if (at < 0) D.food.push(rec); else D.food[at] = rec;
      close(); commit();
    };
    return el('form', { class: 'dlg-body', onsubmit: e => { e.preventDefault(); save_(); } }, el('h2', {}, item ? 'Edit food' : 'Add food'), name,
      list, el('div', { class: 'grid2' }, kl, ql), el('div', { class: 'fd-macros' }, macros.map(m => m[1])), el('label', {}, 'Meal', where),
      el('div', { class: 'dlg-actions' },
        item ? el('button', { type: 'button', class: 'danger', onclick: () => { const D = dayEdit(date); D.food = D.food.filter(x => x.id !== item.id); close(); commit(); } }, 'Delete') : null,
        el('span', { class: 'grow' }), el('button', { type: 'button', onclick: close }, 'Cancel'), el('button', { class: 'primary', type: 'submit' }, item ? 'Save' : 'Add')));
  });
}
function exerciseDialog(date, item) {
  modal(close => {
    const name = el('input', { class: 'dlg-title', placeholder: 'e.g. Running', value: item ? item.name : '', 'data-user': '' });
    const [kl, kcal] = numIn('Calories burned', item && item.kcal);
    return el('form', { class: 'dlg-body', onsubmit: e => {
      e.preventDefault();
      if (!name.value.trim()) return name.focus();
      if (readNum(kcal) == null) return kcal.focus();
      const rec = { id: item ? item.id : uid(), name: name.value.trim(), kcal: readNum(kcal) };
      const D = dayEdit(date), at = D.ex.findIndex(x => x.id === rec.id);
      if (at < 0) D.ex.push(rec); else D.ex[at] = rec;
      close(); commit();
    } }, el('h2', {}, item ? 'Edit exercise' : 'Add exercise'), name, kl,
      el('div', { class: 'dlg-actions' },
        item ? el('button', { type: 'button', class: 'danger', onclick: () => { const D = dayEdit(date); D.ex = D.ex.filter(x => x.id !== item.id); close(); commit(); } }, 'Delete') : null,
        el('span', { class: 'grow' }), el('button', { type: 'button', onclick: close }, 'Cancel'), el('button', { class: 'primary', type: 'submit' }, item ? 'Save' : 'Add')));
  });
}
function goalsDialog() {
  modal(close => {
    const g = goals();
    const inputs = [['kcal', 'Calories a day'], ...MACROS.map(([k, l]) => [k, l + ' (g)']), ['water', 'Glasses of water']].map(([k, l]) => [k, ...numIn(l, g[k])]);
    return el('form', { class: 'dlg-body', onsubmit: e => {
      e.preventDefault();
      const next = {}; inputs.forEach(([k, , i]) => { next[k] = readNum(i); });
      next.water = Math.min(30, Math.round(next.water || 8));
      TK().goals = next; close(); commit();
    } }, el('h2', {}, 'Daily goals'), el('p', { class: 'hint' }, 'Leave a box empty for no goal.'), el('div', { class: 'grid2' }, inputs.map(x => x[1])),
      el('div', { class: 'dlg-actions' }, el('span', { class: 'grow' }), el('button', { type: 'button', onclick: close }, 'Cancel'), el('button', { class: 'primary', type: 'submit' }, 'Save')));
  });
}

function ring(fraction, over) {
  const R = 68, C = 2 * Math.PI * R;
  return sv('svg', { viewBox: '0 0 160 160', class: 'fd-ring' + (over ? ' over' : ''), 'aria-hidden': 'true' },
    sv('circle', { cx: 80, cy: 80, r: R, class: 'fd-track' }),
    fraction > 0 ? sv('circle', { cx: 80, cy: 80, r: R, class: 'fd-arc', 'stroke-dasharray': `${Math.min(1, fraction) * C} ${C}`, transform: 'rotate(-90 80 80)' }) : null);
}
function diaryView() {
  const date = viewDay(), D = dayOf(date), g = goals(), food = total(D.food, 'kcal'), burned = total(D.ex, 'kcal');
  const left = g.kcal == null ? null : g.kcal - food + burned, n = streak();
  const dayName = date === today() ? 'Today' : date === shiftDay(today(), -1) ? 'Yesterday' : null;
  const go = d => { TrackUI.date = d >= today() ? '' : d; App.render(); };
  const line = (label, value) => el('div', { class: 'fd-line' }, el('span', {}, label), el('b', { 'data-user': '' }, value));
  const summary = el('section', { class: 'card fd-summary' },
    el('div', { class: 'tk-head' }, el('b', {}, 'Calories'), el('span', { class: 'grow' }), el('button', { class: 'ghost', onclick: goalsDialog }, 'Goals')),
    el('div', { class: 'fd-top' },
      el('div', { class: 'fd-ringbox' }, ring(g.kcal ? (food - burned) / g.kcal : 0, left != null && left < 0),
        el('div', { class: 'fd-center' }, el('b', { 'data-user': '' }, show(left == null ? food : Math.abs(left))), el('small', {}, left == null ? 'Eaten' : left < 0 ? 'Over' : 'Remaining'))),
      el('div', { class: 'fd-lines' }, line('Goal', g.kcal == null ? '–' : show(g.kcal)), line('Food', show(food)), line('Exercise', show(burned)))),
    el('div', { class: 'fd-bars' }, MACROS.map(([k, label]) => {
      const v = total(D.food, k);
      return el('div', { class: 'fd-macro m-' + k }, el('span', {}, label), el('b', { 'data-user': '' }, `${show(v)}${g[k] ? ' / ' + show(g[k]) : ''} g`),
        el('div', { class: 'tk-bar' }, el('span', { style: `width:${g[k] ? Math.min(100, v / g[k] * 100) : 0}%` })));
    })),
    n > 1 ? el('p', { class: 'hint' }, el('span', {}, 'Logging streak'), ': ', el('b', { 'data-user': '' }, String(n))) : null);

  const block = (title, sum, rows, addLabel, onAdd) => el('section', { class: 'card fd-meal' },
    el('div', { class: 'tk-head' }, el('b', {}, title), el('span', { class: 'grow' }), el('b', { class: 'fd-sum', 'data-user': '' }, sum ? show(sum) : '')),
    rows, el('button', { class: 'fd-add', onclick: onAdd }, plus(), el('span', {}, addLabel)));
  const meals = MEALS.map(([m, title]) => {
    const items = D.food.filter(x => x.meal === m);
    return block(title, total(items, 'kcal'), items.map(x => el('button', { class: 'fd-row', onclick: () => (x.g ? portionDialog(date, x) : foodDialog(date, m, x)) },
      el('span', {}, el('span', { 'data-user': '' }, x.name), (x.qty || 1) !== 1 ? el('small', { 'data-user': '' }, ` × ${x.qty}`) : null, x.g ? el('small', { 'data-user': '' }, ` · ${show(x.g)} ${x.ml ? 'ml' : 'g'}`) : null), el('b', { 'data-user': '' }, show(x.kcal * (x.qty || 1))))),
      'Add food', () => addFood(date, m));
  });
  const exercise = block('Exercise', burned, D.ex.map(x => el('button', { class: 'fd-row', onclick: () => exerciseDialog(date, x) }, el('span', { 'data-user': '' }, x.name), el('b', { 'data-user': '' }, show(x.kcal)))),
    'Add exercise', () => exerciseDialog(date));
  const setWater = v => { dayEdit(date).water = Math.max(0, v); commit(); };
  const water = el('section', { class: 'card fd-water' },
    el('div', { class: 'tk-head' }, el('b', {}, 'Water'), el('span', { class: 'grow' }), el('b', { 'data-user': '' }, `${D.water} / ${g.water}`)),
    el('div', { class: 'fd-glasses' }, Array.from({ length: Math.max(g.water, D.water) }, (_, i) => el('button', { class: i < D.water ? 'on' : '', title: 'Glasses of water', 'aria-label': 'Glasses of water', onclick: () => setWater(i + 1 === D.water ? i : i + 1) }))));

  const sums = dayNutrients(D.food);
  const details = Object.keys(sums).length ? el('details', { class: 'card fd-details', open: !!TrackUI.open.facts, ontoggle: e => { TrackUI.open.facts = e.target.open; } },
    el('summary', {}, 'All nutrients today'), factsTable(sums), el('p', { class: 'hint' }, 'Foods you typed in yourself only count towards protein, carbs and fat.')) : null;

  return [
    el('div', { class: 'fd-date' },
      el('button', { class: 'ghost', title: 'Previous day', 'aria-label': 'Previous day', onclick: () => go(shiftDay(date, -1)) }, '‹'),
      el('button', { class: 'ghost fd-day', title: 'Back to today', onclick: () => go(today()) }, dayName ? el('b', {}, dayName) : el('b', { 'data-user': '' }, new Date(date + 'T00:00').toLocaleDateString(LC(), { weekday: 'short', day: 'numeric', month: 'short' }))),
      el('button', { class: 'ghost', title: 'Next day', 'aria-label': 'Next day', disabled: date >= today(), onclick: () => go(shiftDay(date, 1)) }, '›')),
    el('div', { class: 'fd-layout' }, el('div', { class: 'fd-side' }, summary, water), el('div', { class: 'fd-main' }, meals, exercise, details))];
}
function caloriesCard() {
  const diary = TK().diary || {}, rg = TrackUI.range.kcal || '30', since = rg === 'all' ? 0 : Date.now() - (+rg) * DAYMS;
  const pts = Object.keys(diary).filter(d => (diary[d].food || []).length).sort().map(d => ({ t: new Date(d + 'T00:00').getTime(), v: Math.round(total(diary[d].food, 'kcal')) })).filter(p => p.t >= since - DAYMS);
  const avg = pts.length ? show(pts.reduce((a, p) => a + p.v, 0) / pts.length) : null;
  return el('div', { class: 'card tk-card' },
    el('div', { class: 'tk-head' }, el('b', {}, 'Calories eaten'), el('span', { class: 'grow' }), avg ? el('span', { class: 'hint' }, el('span', {}, 'Average'), ' ', el('b', { 'data-user': '' }, avg)) : null),
    el('div', { class: 'seg tk-range' }, RANGES.map(([id, l]) => el('button', { class: rg === id ? 'on' : '', onclick: () => { TrackUI.range.kcal = id; App.render(); } }, l))),
    lineChart(pts, goals().kcal, 'kcal'));
}

// Three subpages: Fitness (diary and progress), Streaks (time-since stopwatches), Routines (counters with graphs).
const TABS = [['fitness', 'Fitness'], ['mastery', 'Streaks'], ['routines', 'Routines']];
const FIT = [['diary', 'Diary'], ['drinks', 'Drinks'], ['dishes', 'Dishes'], ['progress', 'Progress']];

// ---- drinks library (no water). Typical values per 100 ml: name, kcal, protein, carbs, fat, sugars, caffeine mg, alcohol g ----
const DRINKS = [
  ['Coffee', [['Cup', 200], ['Small cup', 60], ['Large', 350]], [['Black coffee', 1, .1, 0, 0, 0, 40], ['Espresso', 9, .1, 1.7, .2, 0, 212], ['Cappuccino', 40, 2.1, 3.2, 2.1, 3.2, 32], ['Latte macchiato', 47, 2.6, 3.8, 2.4, 3.8, 25], ['Flat white', 50, 2.8, 4, 2.6, 4, 50], ['Iced coffee, sweetened', 65, 1.6, 11, 1.6, 10, 35]]],
  ['Tea', [['Cup', 250], ['Glass', 200], ['Large', 400]], [['Black tea', 1, 0, .3, 0, 0, 20], ['Green tea', 1, 0, 0, 0, 0, 12], ['Herbal tea', 1, 0, .2, 0, 0], ['Iced tea', 30, 0, 7.3, 0, 7, 4], ['Chai latte', 55, 1.8, 9, 1.5, 8, 10]]],
  ['Soft drinks', [['Glass', 250], ['Can', 330], ['Bottle', 500]], [['Cola', 42, 0, 10.6, 0, 10.6, 10], ['Cola zero', 0, 0, 0, 0, 0, 10], ['Lemonade', 40, 0, 10, 0, 9.5], ['Orange soda', 46, 0, 11.5, 0, 11], ['Cola and orange mix', 42, 0, 10.3, 0, 10, 8], ['Apple spritzer', 24, 0, 5.6, 0, 5.4], ['Tonic', 34, 0, 8.8, 0, 8.8], ['Malt drink', 45, .4, 10, 0, 8]]],
  ['Juices', [['Glass', 200], ['Large glass', 300], ['Bottle', 500]], [['Orange juice', 45, .7, 10.4, .2, 8.4], ['Apple juice', 46, .1, 11.3, .1, 9.6], ['Multivitamin juice', 46, .4, 10.5, .1, 10], ['Grape juice', 60, .4, 14.8, .1, 14], ['Tomato juice', 17, .8, 3.5, .1, 2.6], ['Fruit smoothie', 55, .7, 12.5, .2, 11]]],
  ['Milk and shakes', [['Glass', 250], ['Shaker', 300], ['Large', 500]], [['Whole milk', 64, 3.3, 4.7, 3.6, 4.7], ['Semi-skimmed milk', 47, 3.4, 4.8, 1.5, 4.8], ['Oat drink', 45, 1, 6.7, 1.5, 4], ['Soy drink', 39, 3.3, 1.8, 1.9, 1], ['Almond drink', 15, .5, .3, 1.2, .1], ['Chocolate milk', 80, 3.3, 11, 2.4, 10, 2], ['Hot chocolate', 77, 3.5, 11, 2.3, 10, 2], ['Kefir', 50, 3.4, 4, 1.5, 4], ['Whey protein shake', 40, 8, 1.5, .5, 1]]],
  ['Energy and sport', [['Can', 250], ['Large can', 500], ['Bottle', 500]], [['Energy drink', 46, 0, 11, 0, 11, 32], ['Energy drink, sugar-free', 3, 0, 0, 0, 0, 32], ['Sports drink', 26, 0, 6.4, 0, 4], ['Kombucha', 17, 0, 4, 0, 3, 3]]],
  ['Beer and cider', [['Small glass', 300], ['Bottle', 330], ['Large', 500]], [['Lager or Pils', 42, .5, 3, 0, 0, 0, 3.9], ['Wheat beer', 45, .5, 3.5, 0, 0, 0, 4.2], ['Alcohol-free beer', 25, .4, 5.4, 0, 2, 0, .3], ['Radler', 38, .3, 5.5, 0, 4, 0, 2], ['Cider', 45, 0, 4.5, 0, 4, 0, 3.7]]],
  ['Wine and spirits', [['Shot', 40], ['Wine glass', 150], ['Large glass', 250]], [['Red wine', 85, .1, 2.6, 0, .6, 0, 10.6], ['White wine', 82, .1, 2.6, 0, 1, 0, 10.3], ['Sparkling wine', 80, .1, 2, 0, 1.5, 0, 10], ['Spritz cocktail', 75, 0, 7, 0, 7, 0, 8], ['Vodka, gin, whisky or rum', 231, 0, 0, 0, 0, 0, 33.4], ['Liqueur', 300, 0, 30, 0, 30, 0, 20]]]
];
const drinkFood = (d, sizes) => ({ name: d[0], src: 'drink', portions: sizes, per: Object.fromEntries(['kcal', 'p', 'c', 'f', 'sugar', 'caf', 'alc'].map((k, i) => [k, d[i + 1] || 0])) });
const mealNow = () => { const h = new Date().getHours(); return h < 11 ? 'b' : h < 15 ? 'l' : h < 21 ? 'd' : 's'; };
function drinkDialog(food, date, start) {
  modal(close => {
    const ml = el('input', { type: 'number', min: 1, step: 'any', inputMode: 'decimal', value: start || food.portions[0][1] }), where = sel(MEALS, mealNow()), facts = el('div');
    const amount = () => Math.max(0, +ml.value || 0);
    const chips = el('div', { class: 'seg fd-sizes' }, food.portions.map(([label, v]) => el('button', { type: 'button', onclick: () => { ml.value = v; draw(); } }, el('span', {}, label), el('small', { 'data-user': '' }, ` ${v} ml`))));
    const draw = () => { const r = makeRecord(food, amount(), 'b'); [...chips.children].forEach((c, i) => c.classList.toggle('on', food.portions[i][1] === amount())); fill(facts, nutritionView(Object.assign({ kcal: r.kcal, p: r.p, c: r.c, f: r.f }, r.n))); };
    ml.oninput = draw; draw();
    return el('form', { class: 'dlg-body', onsubmit: e => { e.preventDefault(); if (!amount()) return ml.focus(); close(); addRecords(date, [Object.assign(makeRecord(food, amount(), where.value), { ml: true })]); toast('Added to your diary.'); } },
      dialogHead(food.name, close, null, true), chips,
      el('div', { class: 'grid2' }, el('label', {}, 'Millilitres', ml), el('label', {}, 'Meal', where)), facts,
      el('div', { class: 'dlg-actions' }, el('span', { class: 'grow' }), el('button', { type: 'button', onclick: close }, 'Cancel'), el('button', { class: 'primary', type: 'submit' }, 'Add')));
  });
}
function drinksView() {
  const date = viewDay(), had = dayOf(date).food.filter(x => x.ml), sum = dayNutrients(had);
  const list = el('div', { class: 'tk-list' });
  const draw = () => {
    const q = (TrackUI.drinkQ || '').trim().toLowerCase(), cat = TrackUI.drinkCat || DRINKS[0][0];
    const rows = DRINKS.flatMap(([c, sizes, ds]) => ds.filter(d => (q ? d[0].toLowerCase().includes(q) : c === cat)).map(d => drinkFood(d, sizes)));
    fill(list, rows.map(f => el('button', { type: 'button', class: 'fd-row', onclick: () => drinkDialog(f, date) }, el('span', { 'data-user': '' }, f.name), el('span', { class: 'fd-per' }, el('b', { 'data-user': '' }, show(f.per.kcal)), el('small', {}, 'kcal / 100 ml')))),
      rows.length ? null : emptyNote('No results.'));
  };
  const chips = el('div', { class: 'fd-cats' }, DRINKS.map(([c]) => el('button', { type: 'button', class: (TrackUI.drinkCat || DRINKS[0][0]) === c ? 'on' : '', onclick: e => { TrackUI.drinkCat = c; TrackUI.drinkQ = ''; search.value = ''; [...chips.children].forEach(x => x.classList.toggle('on', x === e.currentTarget)); draw(); } }, c)));
  const search = el('input', { type: 'search', class: 'search', placeholder: 'Search', value: TrackUI.drinkQ || '', oninput: e => { TrackUI.drinkQ = e.target.value; draw(); } });
  draw();
  return el('div', { class: 'tk-narrow fd-drinks' },
    had.length ? el('section', { class: 'card fd-meal' },
      el('div', { class: 'tk-head' }, el('b', {}, date === today() ? 'Today' : 'This day'), el('span', { class: 'grow' }), el('small', { 'data-user': '1' }, [show(total(had, 'kcal')) + ' kcal', sum.caf ? show(sum.caf) + ' mg caffeine' : '', sum.alc ? fmtN(sum.alc) + ' g alcohol' : ''].filter(Boolean).join(' · '))),
      had.map(x => el('button', { class: 'fd-row', onclick: () => portionDialog(date, x) }, el('span', {}, el('span', { 'data-user': '' }, x.name), el('small', { 'data-user': '' }, ` · ${show(x.g)} ml`)), el('b', { 'data-user': '' }, show(x.kcal * (x.qty || 1)))))) : null,
    search, chips, el('section', { class: 'card fd-meal' }, list));
}
const sectionHead = (title, label, onAdd) => el('div', { class: 'tk-head tk-sechead' }, el('h4', {}, title), el('span', { class: 'grow' }), el('button', { class: 'withplus', onclick: onAdd }, plus(), el('span', {}, label)));
const emptyNote = text => el('p', { class: 'tk-empty' }, text);
Views.track = {
  render(root) {
    const T = TK(), tab = TrackUI.tab, fit = TrackUI.fit;
    const tabs = (list, on, pick, cls) => el('div', { class: 'seg ' + cls }, list.map(([id, label]) => el('button', { class: on === id ? 'on' : '', onclick: () => { pick(id); App.render(); } }, label)));
    const section = (title, list, build, empty, label, onAdd, cls) => el('section', { class: 'tk-sec ' + (cls || '') },
      sectionHead(title, label, onAdd), list.length ? el('div', { class: cls ? 'tk-list' : 'tk-grid' }, list.map(build)) : emptyNote(empty));
    const body = tab === 'mastery' ? section('Time since', T.timers, timerCard, 'Nothing yet. Add one to count the time since something, like quitting smoking.', 'New timer', () => timerDialog())
      : tab === 'routines' ? section('Routines', T.routines, routineCard, 'Nothing yet. Add a routine, like meditation 7 times a week, and tap + each time.', 'New routine', () => routineDialog(), 'tk-narrow')
        : [el('div', { class: 'tk-fitbar' }, tabs(FIT, fit, id => { TrackUI.fit = id; }, 'tk-fit')),
          fit === 'diary' ? diaryView() : fit === 'drinks' ? drinksView() : fit === 'dishes' ? dishesView()
            : el('div', { class: 'tk-narrow' }, caloriesCard(), section('Measurements', T.metrics, metricCard, 'Nothing yet. Log things like weight or waist and watch the graph.', 'New measurement', () => metricDialog(), 'tk-narrow'))];
    fill(root, el('div', { class: 'track' },
      el('div', { class: 'tk-top' }, el('h1', {}, 'Track'), el('span', { class: 'grow' }), tabs(TABS, tab, id => { TrackUI.tab = id; }, 'tk-tabs')),
      body));
  }
};
// The running timers tick every second without redrawing the page.
setInterval(() => { $$('.tk-big[data-start]').forEach(n => { n.firstChild.nodeValue = fmtElapsed(Date.now() - +n.dataset.start); }); }, 1000);
