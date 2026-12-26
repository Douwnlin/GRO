// Money: Wealth (everything you own and owe) and Plan (where it could go).
const GROUPS = [['liquid', 'Liquid', 'Cash, savings, shares, crypto'], ['static', 'Static', 'Property, land, pension, fixed deposits'], ['material', 'Material', 'Car, electronics, jewellery, collectibles'], ['debt', 'Debts', 'Loans, credit cards, money you owe']];
const assetBase = a => toBase(a.value, a.currency);
function wealthTotals() {
  const M = MD(), sum = g => M.assets.filter(a => a.group === g).reduce((s, a) => s + assetBase(a), 0);
  const cash = M.balance || 0;
  const t = { cash, liquid: sum('liquid') + cash, static: sum('static'), material: sum('material'), debt: sum('debt') };
  t.net = t.liquid + t.static + t.material - t.debt;
  return t;
}
// One point a day, for the history line.
function snapshotWealth() {
  const M = MD(), t = wealthTotals(), now = { date: today(), liquid: Math.round(t.liquid), static: Math.round(t.static), material: Math.round(t.material), debt: Math.round(t.debt) };
  if (!M.accounts.length && !M.assets.length) return;
  const last = M.history[M.history.length - 1];
  if (last && last.date === now.date) M.history[M.history.length - 1] = now; else M.history.push(now);
  if (M.history.length > 1500) M.history.shift();
}
function moneyChart(series, labels) {
  const W = 640, H = 200, pad = 8, all = series.flatMap(s => s.values);
  const lo = Math.min(0, ...all), hi = Math.max(1, ...all), n = Math.max(2, series[0].values.length);
  const x = i => pad + i * (W - 2 * pad) / (n - 1), y = v => H - pad - (v - lo) / (hi - lo) * (H - 2 * pad);
  const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, class: 'mchart', preserveAspectRatio: 'none' });
  svg.append(svgEl('line', { x1: pad, x2: W - pad, y1: y(0), y2: y(0), class: 'axis' }));
  for (const s of series) svg.append(svgEl('polyline', { points: s.values.map((v, i) => x(i) + ',' + y(v)).join(' '), fill: 'none', stroke: s.color, 'stroke-width': 2.5, 'vector-effect': 'non-scaling-stroke', ...(s.dash ? { 'stroke-dasharray': '6 5' } : {}) }));
  return el('div', {}, el('div', { class: 'mscale' }, el('small', { 'data-user': '' }, moneyFmt(hi)), series.length > 1 ? el('span', { class: 'mkey' }, series.map(s => el('span', {}, el('i', { style: 'background:' + s.color }), el('small', {}, s.name)))) : null), svg,
    el('div', { class: 'mscale' }, labels.map(l => el('small', { 'data-user': '' }, l))));
}
function assetDialog(asset, group) {
  const a = asset || { id: uid(), group, name: '', value: 0, currency: MD().currency || 'EUR', rate: group === 'material' ? -10 : 0, pay: 0 };
  modal(close => {
    const name = el('input', { class: 'dlg-title', placeholder: a.group === 'debt' ? 'e.g. Car loan' : a.group === 'material' ? 'e.g. Car' : a.group === 'static' ? 'e.g. Pension' : 'e.g. Savings account', value: a.name });
    const value = el('input', { type: 'number', min: 0, step: '0.01', value: a.value });
    const cur = sel([['EUR', 'EUR €'], ['GBP', 'GBP £'], ['USD', 'USD $'], ['CHF', 'CHF']], a.currency);
    const rate = el('input', { type: 'number', step: '0.1', value: a.rate || 0 });
    const pay = el('input', { type: 'number', min: 0, step: '0.01', value: a.pay || 0 });
    return el('div', { class: 'dlg-body' }, el('h2', {}, asset ? 'Edit' : 'Add'), name,
      el('div', { class: 'grid2' }, el('label', {}, a.group === 'debt' ? 'Still owed' : 'Value now', value), el('label', {}, 'Currency', cur),
        el('label', {}, a.group === 'debt' ? 'Interest % a year' : 'Change % a year', rate), a.group === 'debt' ? el('label', {}, 'Payment each month', pay) : null),
      el('p', { class: 'hint' }, a.group === 'debt' ? 'Used by Plan to work out when it is paid off.' : 'Use a minus for things that lose value, like a car.'),
      el('div', { class: 'dlg-actions' }, asset ? el('button', { class: 'danger', onclick: () => { MD().assets = MD().assets.filter(x => x !== a); close(); mdone(); } }, 'Delete') : null,
        el('span', { class: 'grow' }), el('button', { onclick: close }, 'Cancel'),
        el('button', { class: 'primary', onclick: () => { if (!name.value.trim()) return; Object.assign(a, { name: name.value.trim(), value: Math.abs(+value.value) || 0, currency: cur.value, rate: +rate.value || 0, pay: Math.abs(+pay.value) || 0 }); if (!asset) MD().assets.push(a); close(); mdone(); fxLoad(); } }, 'Save')));
  });
}
function moneyWealth() {
  const M = MD(), t = wealthTotals(), hist = M.history.slice(-365);
  return [
    el('section', { class: 'card mhero full' }, el('div', { class: 'mbal' }, el('small', {}, 'Net worth'), el('b', { 'data-user': '' }, moneyFmt(t.net))),
      el('div', { class: 'mstats' }, mstat('Liquid', moneyFmt(t.liquid)), mstat('Static', moneyFmt(t.static)), mstat('Material', moneyFmt(t.material)), mstat('Debts', moneyFmt(t.debt), t.debt ? 'bad' : ''))),
    hist.length > 1 ? el('section', { class: 'card full' }, el('div', { class: 'mhead' }, el('h2', {}, 'Net worth over time')),
      moneyChart([{ name: 'Net worth', color: 'var(--accent)', values: hist.map(h => h.liquid + h.static + h.material - h.debt) }], [niceDay(hist[0].date), niceDay(hist[hist.length - 1].date)])) : null,
    ['col', 'col'].map((c, k) => el('div', { class: c }, GROUPS.filter((g, i) => i % 2 === k).map(([id, title, hint]) => {
      const list = M.assets.filter(a => a.group === id), total = t[id];
      return mcard(title, [total ? el('span', { class: 'mtotal', 'data-user': '' }, moneyFmt(total)) : null, addBtn('Add to ' + title, () => assetDialog(null, id))],
        id === 'liquid' && t.cash ? el('button', { class: 'mrow', onclick: () => { MoneyUI.tab = 'accounts'; App.render(); } }, el('span', { class: 'mlab' }, el('span', {}, 'In your accounts')), el('span', { class: 'mamt', 'data-user': '' }, moneyFmt(t.cash))) : null,
        list.map(a => el('button', { class: 'mrow', onclick: () => assetDialog(a) }, el('span', { class: 'mname' }, el('span', { 'data-user': '' }, a.name), a.rate ? el('small', { 'data-user': '' }, (a.rate > 0 ? '+' : '') + a.rate + '% / ' + 'yr') : null),
          el('span', { class: 'mamt' + (id === 'debt' ? ' out' : ''), 'data-user': '' }, moneyFmt(a.value, a.currency)))),
        !list.length && !(id === 'liquid' && t.cash) ? el('p', { class: 'empty' }, hint) : null);
    })))
  ];
}

// ---- Plan ----
const planOf = () => { const M = MD(); return (M.plan = M.plan || { years: 10, save: null, invest: 0, lump: 0, rate: 5 }); };
const monthlyLeft = () => MD().items.reduce((s, i) => s + (i.kind === 'in' ? 1 : -1) * Calc.monthly(i), 0);
// Net worth at the end of each year. Savings stay cash; invested money grows at the chosen return.
function moneyProject(P, withPlan) {
  const M = MD(), t = wealthTotals(), save_ = P.save === null || P.save === '' ? Math.max(0, monthlyLeft()) : +P.save;
  let cash = t.liquid, invested = 0;
  const assets = M.assets.filter(a => a.group !== 'debt').map(a => ({ v: assetBase(a), r: (a.rate || 0) / 100, liquid: a.group === 'liquid' }));
  // liquid assets are tracked on their own, so they are not counted twice as cash
  cash -= assets.filter(a => a.liquid).reduce((s, a) => s + a.v, 0);
  const debts = M.assets.filter(a => a.group === 'debt').map(a => ({ v: assetBase(a), r: (a.rate || 0) / 100, pay: toBase(a.pay || 0, a.currency) }));
  if (withPlan) { const l = Math.max(0, +P.lump || 0); cash -= l; invested += l; }
  const total = () => cash + invested + assets.reduce((s, a) => s + a.v, 0) - debts.reduce((s, d) => s + d.v, 0);
  const out = [total()];
  for (let m = 1; m <= P.years * 12; m++) {
    const x = withPlan ? Math.max(0, +P.invest || 0) : 0;
    cash += save_ - x;
    invested = invested * Math.pow(1 + (+P.rate || 0) / 100, 1 / 12) + x;
    assets.forEach(a => { a.v *= Math.pow(Math.max(0, 1 + a.r), 1 / 12); });
    debts.forEach(d => { d.v = Math.max(0, d.v * Math.pow(1 + d.r, 1 / 12) - d.pay); });
    if (m % 12 === 0) out.push(total());
  }
  return out;
}
function goalDialog(goal) {
  const g = goal || { id: uid(), name: '', target: 0 };
  modal(close => {
    const name = el('input', { class: 'dlg-title', placeholder: 'e.g. House deposit', value: g.name }), target = el('input', { type: 'number', min: 0, step: '100', value: g.target });
    return el('div', { class: 'dlg-body' }, el('h2', {}, goal ? 'Edit goal' : 'Add goal'), name, el('label', {}, 'Net worth to reach', target),
      el('div', { class: 'dlg-actions' }, goal ? el('button', { class: 'danger', onclick: () => { MD().goals = MD().goals.filter(x => x !== g); close(); mdone(); } }, 'Delete') : null,
        el('span', { class: 'grow' }), el('button', { onclick: close }, 'Cancel'),
        el('button', { class: 'primary', onclick: () => { if (!name.value.trim() || !(+target.value > 0)) return; Object.assign(g, { name: name.value.trim(), target: +target.value }); if (!goal) MD().goals.push(g); close(); mdone(); } }, 'Save')));
  });
}
function moneyPlan() {
  const M = MD(), P = planOf(), left = Math.round(Math.max(0, monthlyLeft()));
  const now = moneyProject(P, false), plan = moneyProject(P, true), year = new Date().getFullYear();
  const saving = P.save === null || P.save === '' ? left : +P.save, has = +P.invest > 0 || +P.lump > 0;
  const field = (label, key, props) => el('label', {}, label, el('input', Object.assign({ type: 'number', value: P[key] === null ? '' : P[key], onchange: e => { const v = e.target.value; P[key] = key === 'save' && v === '' ? null : Math.max(key === 'rate' ? -50 : 0, +v || 0); if (key === 'years') P.years = Math.min(30, Math.max(1, P.years)); mdone(); } }, props)));
  return [
    el('section', { class: 'card full' }, el('div', { class: 'mplan' },
      field('Years ahead', 'years', { min: 1, max: 30 }), field('Saved each month', 'save', { min: 0, step: '10', placeholder: String(left) }),
      field('Invest each month', 'invest', { min: 0, step: '10' }), field('Invest once now', 'lump', { min: 0, step: '100' }), field('Yearly return %', 'rate', { step: '0.5' })),
      +P.invest > saving ? el('div', { class: 'warn' }, 'You would invest more each month than you save.') : null),
    el('section', { class: 'card full' }, el('div', { class: 'mhead' }, el('h2', {}, 'Net worth ahead')),
      el('div', { class: 'mstats' }, mstat('As now, in ' + (year + P.years), moneyFmt(now[now.length - 1])), has ? mstat('With your plan', moneyFmt(plan[plan.length - 1]), plan[plan.length - 1] >= now[now.length - 1] ? 'good' : 'bad') : null),
      moneyChart([{ name: 'As now', color: 'var(--muted)', values: now, dash: has }, ...(has ? [{ name: 'With your plan', color: 'var(--accent)', values: plan }] : [])], [String(year), String(year + P.years)]),
      el('p', { class: 'hint' }, 'An estimate, not investment advice. Real returns change and can be negative. Keep debt payments under Cash flow too.')),
    el('section', { class: 'card full' }, el('div', { class: 'mhead' }, el('h2', {}, 'Goals'), el('span', { class: 'grow' }), addBtn('Add goal', () => goalDialog())),
      M.goals.length ? M.goals.map(g => { const i = (has ? plan : now).findIndex(v => v >= g.target), have = Math.max(0, Math.min(1, now[0] / g.target));
        return el('button', { class: 'mrow mgoal', onclick: () => goalDialog(g) }, el('span', { class: 'mname grow' }, el('span', { 'data-user': '' }, g.name), el('div', { class: 'bar' }, el('i', { style: `width:${have * 100}%` })),
          el('small', {}, i === 0 ? 'Reached' : i > 0 ? `Reached around ${year + i}` : `Not within ${P.years} years`)), el('span', { class: 'mamt', 'data-user': '' }, moneyFmt(g.target))); })
        : el('p', { class: 'empty' }, 'Nothing yet.'))
  ];
}
