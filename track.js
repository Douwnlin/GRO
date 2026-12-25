// Track page: "time since" timers (no graphs), routine counters (e.g. meditation 3/7 per week) and measurements (weight, calories) that open into graphs.
const TrackUI = { open: {}, range: {} };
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
  const W = 640, H = 240, P = { l: 44, r: 14, t: 12, b: 26 };
  if (!pts.length) return el('p', { class: 'hint' }, 'No entries in this range yet.');
  const vals = pts.map(p => p.v).concat(goal != null ? [goal] : []);
  const ticks = niceTicks(Math.min(...vals), Math.max(...vals)), lo = ticks[0], hi = ticks[ticks.length - 1];
  const t0 = pts[0].t, t1 = pts[pts.length - 1].t, span = Math.max(1, t1 - t0);
  const x = t => P.l + (pts.length === 1 ? (W - P.l - P.r) / 2 : (t - t0) / span * (W - P.l - P.r));
  const y = v => P.t + (1 - (v - lo) / (hi - lo || 1)) * (H - P.t - P.b);
  const svg = sv('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img', 'aria-label': 'Graph over time' });
  svg.append(frame(W, H, P, ticks, y));
  [0, 1, 2, 3].forEach(i => { const t = t0 + span * i / 3; const tx = sv('text', { x: x(t), y: H - 6, class: 'ch-txt', 'text-anchor': i === 0 ? 'start' : i === 3 ? 'end' : 'middle' }); tx.textContent = tkShort(t); svg.append(tx); });
  if (goal != null) { svg.append(sv('line', { x1: P.l, x2: W - P.r, y1: y(goal), y2: y(goal), class: 'ch-goal' })); const t = sv('text', { x: W - P.r, y: y(goal) - 4, class: 'ch-txt', 'text-anchor': 'end' }); t.textContent = 'Goal ' + goal; svg.append(t); }
  if (pts.length > 1) svg.append(sv('path', { d: pts.map((p, i) => (i ? 'L' : 'M') + x(p.t).toFixed(1) + ' ' + y(p.v).toFixed(1)).join(' '), class: 'ch-line' }));
  pts.forEach(p => { const c = sv('circle', { cx: x(p.t), cy: y(p.v), r: pts.length > 60 ? 2 : 3.5, class: 'ch-dot' }); const ti = sv('title', {}); ti.textContent = `${tkShort(p.t)}: ${p.v}${unit ? ' ' + unit : ''}`; c.append(ti); svg.append(c); });
  return svg;
}
function barChart(bars, target, labelOf) {
  const W = 640, H = 200, P = { l: 30, r: 10, t: 12, b: 26 };
  const top = Math.max(target, ...bars.map(b => b.n), 1), ticks = niceTicks(0, top, 4), hi = ticks[ticks.length - 1];
  const y = v => P.t + (1 - v / hi) * (H - P.t - P.b), bw = (W - P.l - P.r) / bars.length;
  const svg = sv('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img', 'aria-label': 'Routine history' });
  svg.append(frame(W, H, P, ticks, y));
  bars.forEach((b, i) => {
    const r = sv('rect', { x: P.l + i * bw + bw * .15, width: bw * .7, y: y(b.n), height: Math.max(0, y(0) - y(b.n)), rx: 3, class: 'ch-bar' + (b.n >= target ? ' hit' : '') });
    const ti = sv('title', {}); ti.textContent = `${labelOf(b.t)}: ${b.n} of ${target}`; r.append(ti); svg.append(r);
    if (i % Math.ceil(bars.length / 6) === 0 || i === bars.length - 1) { const t = sv('text', { x: P.l + i * bw + bw / 2, y: H - 6, class: 'ch-txt', 'text-anchor': 'middle' }); t.textContent = tkShort(b.t); svg.append(t); }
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
function addDialog() {
  modal(close => el('div', { class: 'dlg-body' }, el('h2', {}, 'What do you want to track?'),
    el('div', { class: 'tk-choices' },
      el('button', { onclick: () => { close(); setTimeout(() => timerDialog(), 30); } }, el('b', {}, 'Time since'), el('span', { class: 'hint' }, 'How long since something, e.g. quitting smoking')),
      el('button', { onclick: () => { close(); setTimeout(() => routineDialog(), 30); } }, el('b', {}, 'Routine'), el('span', { class: 'hint' }, 'Count habits, e.g. meditation 0/7 per week')),
      el('button', { onclick: () => { close(); setTimeout(() => metricDialog(), 30); } }, el('b', {}, 'Measurement'), el('span', { class: 'hint' }, 'Log numbers over time, e.g. weight or calories'))),
    el('div', { class: 'dlg-actions' }, el('span', { class: 'grow' }), el('button', { onclick: close }, 'Cancel'))));
}

// ---- cards ----
function timerCard(t) {
  const best = bestOf(t), resets = (t.history || []).length;
  return el('div', { class: 'card tk-card' },
    el('div', { class: 'tk-head' }, el('b', { 'data-user': '' }, t.name), el('span', { class: 'grow' }), el('button', { class: 'ghost', onclick: () => timerDialog(t) }, 'Edit')),
    el('div', { class: 'tk-big', 'data-start': t.start, 'data-user': '' }, fmtElapsed(Date.now() - t.start)),
    el('div', { class: 'hint' }, 'Since ', el('span', { 'data-user': '' }, tkDate(t.start))),
    el('div', { class: 'hint' }, 'Best ', el('span', { 'data-user': '' }, fmtElapsed(best)), ' · Resets ', String(resets)),
    el('div', { class: 'srow' }, el('button', { onclick: () => {
      const prev = { start: t.start, hist: t.history.slice() };
      t.history.push({ start: t.start, end: Date.now() }); t.start = Date.now(); commit();
      toast('Timer reset.', 'Undo', () => { t.start = prev.start; t.history = prev.hist; commit(); });
    } }, 'Reset now')));
}
function routineCard(r) {
  const now = Date.now(), from = periodStart(now, r.period), to = periodNext(from, r.period), n = countIn(r, from, to), open = TrackUI.open[r.id];
  const dots = r.target <= 14 ? el('div', { class: 'tk-dots' }, Array.from({ length: r.target }, (_, i) => el('span', { class: i < n ? 'on' : '' }))) : el('div', { class: 'tk-bar' }, el('span', { style: `width:${Math.min(100, n / r.target * 100)}%` }));
  const card = el('div', { class: 'card tk-card' + (open ? ' wide' : '') },
    el('div', { class: 'tk-head' }, el('b', { 'data-user': '' }, r.name), el('span', { class: 'grow' }), el('button', { class: 'ghost', onclick: () => routineDialog(r) }, 'Edit')),
    el('div', { class: 'tk-row' },
      el('div', {}, el('div', { class: 'tk-big' + (n >= r.target ? ' done' : ''), 'data-user': '' }, `${n} / ${r.target}`), el('div', { class: 'hint' }, PERIOD_LABEL[r.period])),
      el('span', { class: 'grow' }),
      el('button', { class: 'ghost', title: 'Remove the last tick', 'aria-label': 'Remove the last tick', disabled: !n, onclick: () => { const last = Math.max(...r.logs.filter(t => t >= from && t < to)); r.logs.splice(r.logs.indexOf(last), 1); commit(); } }, '−'),
      el('button', { class: 'primary tk-plus', title: 'Add one', 'aria-label': 'Add one to ' + r.name, onclick: () => { r.logs.push(Date.now()); commit(); } }, plus())),
    dots,
    el('div', { class: 'srow' }, el('button', { class: 'ghost', onclick: () => { TrackUI.open[r.id] = !open; App.render(); } }, open ? 'Hide graph' : 'Show graph')));
  if (open) {
    const bars = []; let s = from;
    for (let i = 0; i < 12; i++) { bars.unshift({ t: s, n: countIn(r, s, periodNext(s, r.period)) }); s = periodBack(s, r.period); }
    card.append(barChart(bars, r.target, ts => tkShort(ts)), el('p', { class: 'hint' }, `Last 12 ${r.period === 'day' ? 'days' : r.period === 'week' ? 'weeks' : 'months'}. A green bar means the goal was reached.`));
  }
  return card;
}
const RANGES = [['7', '7 days'], ['30', '30 days'], ['90', '90 days'], ['365', '1 year'], ['all', 'All']];
function metricCard(m) {
  const open = TrackUI.open[m.id], days = daily(m), last = days[days.length - 1], prev = days[days.length - 2];
  const delta = last && prev ? num(last.v - prev.v) : null;
  const v = el('input', { type: 'number', step: 'any', placeholder: m.agg === 'sum' ? 'Add amount' : 'Value', 'aria-label': 'Value for ' + m.name, style: 'width:110px', class: 'tk-val' });
  const when = el('input', { type: 'datetime-local', value: toLocalInput(Date.now()), hidden: !open });
  const add = () => { if (v.value === '' || isNaN(+v.value)) return; const ts = new Date(when.value).getTime(); m.entries.push({ t: open && !isNaN(ts) ? Math.min(ts, Date.now()) : Date.now(), v: +v.value }); commit(); };
  v.onkeydown = e => { if (e.key === 'Enter') add(); };
  const todayTotal = m.agg === 'sum' && last && last.t === periodStart(Date.now(), 'day') ? last.v : null;
  const card = el('div', { class: 'card tk-card' + (open ? ' wide' : '') },
    el('div', { class: 'tk-head' }, el('b', { 'data-user': '' }, m.name), el('span', { class: 'grow' }), el('button', { class: 'ghost', onclick: () => metricDialog(m) }, 'Edit')),
    el('div', { class: 'tk-row' },
      el('div', {}, el('div', { class: 'tk-big', 'data-user': '' }, last ? `${last.v} ${m.unit}`.trim() : '—'),
        el('div', { class: 'hint' }, last ? [m.agg === 'sum' ? (todayTotal != null ? 'Today' : 'Last logged ' + tkShort(last.t)) : 'Latest ' + tkShort(last.t), delta != null && delta !== 0 ? ` · ${delta > 0 ? '+' : ''}${delta} vs ${tkShort(prev.t)}` : '', m.goal != null ? ` · Goal ${m.goal}` : ''] : 'No entries yet')),
      el('span', { class: 'grow' }), v, el('button', { class: 'primary', onclick: add }, 'Log')),
    el('div', { class: 'srow' }, el('button', { class: 'ghost', onclick: () => { TrackUI.open[m.id] = !open; App.render(); } }, open ? 'Hide graph' : 'Show graph'), open ? el('label', { class: 'hint' }, 'Date ', when) : null));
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
  return card;
}

Views.track = {
  render(root) {
    const T = TK();
    const section = (title, list, build, empty) => el('section', { class: 'tk-sec' }, el('h4', {}, title), list.length ? el('div', { class: 'tk-grid' }, list.map(build)) : el('p', { class: 'hint' }, empty));
    root.replaceChildren(el('div', { class: 'track' },
      el('div', { class: 'tk-top' }, el('h1', {}, 'Track'), el('span', { class: 'grow' }), el('button', { class: 'primary', onclick: addDialog }, plus(), ' Add')),
      section('Time since', T.timers, timerCard, 'Nothing yet. Add one to count the time since something, like quitting smoking.'),
      section('Routines', T.routines, routineCard, 'Nothing yet. Add a routine, like meditation 7 times a week, and tap + each time.'),
      section('Measurements', T.metrics, metricCard, 'Nothing yet. Log things like weight or calories and open them as a graph.')));
  }
};
// The running timers tick every second without redrawing the page.
setInterval(() => { $$('.tk-big[data-start]').forEach(n => { n.firstChild.nodeValue = fmtElapsed(Date.now() - +n.dataset.start); }); }, 1000);
