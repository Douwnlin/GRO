// Money page: Overview, Cash flow, Accounts, Wealth and Plan. This file holds the shared parts and the first three;
// bank.js has statement import and the bank connector, wealth.js has Wealth and Plan.
const monthsShort = () => [...Array(12)].map((_, i) => new Date(2000, i, 1).toLocaleDateString(LC(), { month: 'short' }));
const CATS = ['Rent', 'Utilities', 'Food', 'Eating out', 'Transport', 'Shopping', 'Subscriptions', 'Insurance', 'Health', 'Leisure', 'Travel', 'Debt', 'Savings', 'Cash', 'Other'];
const CAT_COLOR = { Rent: '#4a5bd8', Utilities: '#2a9dba', Food: '#2a9d5c', 'Eating out': '#e8772e', Transport: '#8b5cf6', Shopping: '#d9468f', Subscriptions: '#d1453b', Insurance: '#6b7a99', Health: '#14a38b', Leisure: '#e0a800', Travel: '#3b9ae1', Debt: '#a0522d', Savings: '#5a9e2f', Cash: '#9c8a5b', Other: '#8a8f98' };
const moneyFmt = (n, cur) => new Intl.NumberFormat(LC() === 'en' ? 'en-IE' : LC(), { style: 'currency', currency: cur || S.money.currency || 'EUR' }).format(n);
const MD = () => { const M = S.money; for (const k of ['items', 'accounts', 'tx', 'assets', 'goals', 'history']) M[k] = M[k] || []; M.rules = M.rules || {}; M.fx = M.fx || {}; return M; };

// ---- currencies: ECB daily rates, each payment converted at the rate of its own day ----
function rateOn(cur, date) {
  const base = S.money.currency || 'EUR'; if (!cur || cur === base) return 1;
  const t = (S.money.fx || {})[cur + '>' + base]; if (!t) return null;
  const days = Object.keys(t).sort(); let hit = null;
  for (const d of days) { if (date && d > date) break; hit = d; }
  return t[hit || days[0]] || null;
}
const toBase = (n, cur, date) => { const r = rateOn(cur, date); return r === null ? 0 : n * r; };
const usedCurrencies = () => { const M = MD(), base = M.currency || 'EUR'; return [...new Set([...M.accounts, ...M.assets].map(a => a.currency).concat(M.tx.map(t => t.currency)))].filter(c => c && c !== base); };
let fxBusy = false, fxTried = '';
async function fxLoad() {
  const M = MD(), base = M.currency || 'EUR', curs = usedCurrencies(), key = base + curs.join() + today();
  if (fxBusy || !curs.length || fxTried === key) return;
  if (M.fxAt === key) return;
  fxBusy = true; fxTried = key;
  try {
    const first = M.tx.reduce((d, t) => (t.date < d ? t.date : d), plus_(today(), -10));
    for (const c of curs) {
      const r = await fetch(`https://api.frankfurter.dev/v1/${first}..?base=${c}&symbols=${base}`, { credentials: 'omit', referrerPolicy: 'no-referrer' });
      if (!r.ok) throw new Error('rates');
      const rates = (await r.json()).rates || {};
      M.fx[c + '>' + base] = Object.assign({}, M.fx[c + '>' + base], Object.fromEntries(Object.entries(rates).map(([d, v]) => [d, v[base]])));
    }
    M.fxAt = key; mdone(true);
  } catch (e) {}
  fxBusy = false;
}
const plus_ = (ymd, days) => Parse.ymd(Parse.addDays(new Date(ymd + 'T00:00'), days));

// With accounts, "balance today" is the sum of what is in them.
function syncBalance() { const M = MD(); if (M.accounts.length) M.balance = Math.round(M.accounts.reduce((s, a) => s + toBase(a.balance, a.currency), 0) * 100) / 100; }
function mdone(quiet) {
  syncBalance(); if (typeof snapshotWealth === 'function') snapshotWealth();
  if (!quiet) return commit();
  save(); if (App.view === 'money' && !dialogOpen()) App.render();
}
const ord = d => { const l = LC().slice(0, 2); return l === 'en' ? d + (d % 100 >= 11 && d % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[d % 10] || 'th')) : l === 'de' ? d + '.' : String(d); };

const MoneyUI = { tab: 'overview', span: 1, back: 0, cat: '', all: false };
const MTABS = [['overview', 'Overview'], ['flow', 'Cash flow'], ['accounts', 'Accounts'], ['wealth', 'Wealth'], ['plan', 'Plan']];
function itemDialog(item, kind) {
  const it = item || { id: uid(), kind, name: '', amount: 0, day: 1, every: 'month', month: new Date().getMonth() + 1, cat: '' };
  modal(close => {
    const name = el('input', { class: 'dlg-title', placeholder: it.kind === 'in' ? 'e.g. Salary' : 'e.g. Rent, Streaming', value: it.name });
    const amount = el('input', { type: 'number', min: 0, step: '0.01', value: it.amount });
    const day = el('input', { type: 'number', min: 1, max: 31, value: it.day, style: 'width:80px' });
    const every = sel([['month', 'Every month'], ['year', 'Every year']], it.every);
    const month = sel(monthsShort().map((m, i) => [i + 1, m]), it.month);
    const cat = el('input', { value: it.cat, list: 'catlist', placeholder: 'Category' });
    const sync = () => { month.hidden = every.value !== 'year'; }; every.onchange = sync; sync();
    return el('div', { class: 'dlg-body' }, el('h2', {}, (item ? 'Edit ' : 'Add ') + (it.kind === 'in' ? 'income' : 'outgoing')), name,
      el('div', { class: 'grid2' }, el('label', {}, 'Amount', amount), el('label', {}, 'Day of month', day), el('label', {}, 'Repeats', every), el('label', {}, 'Month', month),
        it.kind === 'out' ? el('label', {}, 'Category', cat) : null),
      el('datalist', { id: 'catlist' }, CATS.map(c => el('option', { value: c }))),
      el('div', { class: 'dlg-actions' },
        item ? el('button', { class: 'danger', onclick: () => { S.money.items = S.money.items.filter(x => x !== item); close(); commit(); } }, 'Delete') : null,
        el('span', { class: 'grow' }), el('button', { onclick: close }, 'Cancel'),
        el('button', { class: 'primary', onclick: () => {
          if (!name.value.trim()) return;
          Object.assign(it, { name: name.value.trim(), amount: Math.abs(+amount.value) || 0, day: Math.min(31, Math.max(1, +day.value || 1)), every: every.value, month: +month.value, cat: it.kind === 'out' ? cat.value.trim() : '' });
          if (!item) S.money.items.push(it);
          close(); commit();
        } }, 'Save')));
  });
}

function balanceDialog() {
  const M = S.money;
  modal(close => {
    const balance = el('input', { type: 'number', step: '0.01', value: M.balance, class: 'bal' });
    const cur = sel([['EUR', 'EUR €'], ['USD', 'USD $'], ['GBP', 'GBP £'], ['CHF', 'CHF']], M.currency);
    return el('div', { class: 'dlg-body' }, el('h2', {}, 'Balance today'),
      el('div', { class: 'grid2' }, el('label', {}, 'Amount', balance), el('label', {}, 'Currency', cur)),
      el('div', { class: 'dlg-actions' }, el('span', { class: 'grow' }), el('button', { onclick: close }, 'Cancel'),
        el('button', { class: 'primary', onclick: () => { M.balance = +balance.value || 0; M.currency = cur.value; close(); commit(); } }, 'Save')));
  });
}


// ---- shared pieces ----
const mstat = (label, value, cls) => el('div', { class: 'mstat ' + (cls || '') }, el('small', {}, label), el('b', { 'data-user': '' }, value));
const mcard = (title, right, ...body) => el('section', { class: 'card' }, title ? el('div', { class: 'mhead' }, el('h2', {}, title), el('span', { class: 'grow' }), right) : null, body);
const addBtn = (label, on) => el('button', { class: 'madd', title: label, 'aria-label': label, onclick: on }, plus());
const emptyBox = (...kids) => el('div', { class: 'mny-empty' }, kids);
const svgEl = (tag, attrs, ...kids) => { const n = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const k in attrs) n.setAttribute(k, attrs[k]); n.append(...kids); return n; };
const niceDay = d => new Date(d + 'T00:00').toLocaleDateString(LC(), { day: 'numeric', month: 'short' });

// What was really spent or planned in the chosen months, per category, in the main currency.
function spendIn(from, to) {
  const out = {};
  for (const t of MD().tx) {
    if (t.date < from || t.date > to || t.amount >= 0 || t.cat === 'Transfer' || t.cat === 'Income') continue;
    const c = t.cat || 'Other'; (out[c] = out[c] || { total: 0, list: [] }); out[c].total += -toBase(t.amount, t.currency, t.date); out[c].list.push(t);
  }
  return out;
}
const earnedIn = (from, to) => MD().tx.filter(t => t.date >= from && t.date <= to && t.amount > 0 && t.cat !== 'Transfer').reduce((s, t) => s + toBase(t.amount, t.currency, t.date), 0);
function period(span, back) {
  const n = new Date(), end = new Date(n.getFullYear(), n.getMonth() - back * span + 1, 0), start = new Date(end.getFullYear(), end.getMonth() - span + 1, 1);
  const m = d => d.toLocaleDateString(LC(), { month: 'short', year: 'numeric' });
  return { from: Parse.ymd(start), to: Parse.ymd(end), label: span === 1 ? start.toLocaleDateString(LC(), { month: 'long', year: 'numeric' }) : m(start) + ' – ' + m(end) };
}
function donut(rows, total, picked) {
  const R = 70, C = 2 * Math.PI * R; let at = 0;
  const svg = svgEl('svg', { viewBox: '0 0 180 180', class: 'donut' });
  for (const [c, v] of rows) {
    const len = v / total * C;
    const arc = svgEl('circle', { cx: 90, cy: 90, r: R, fill: 'none', stroke: CAT_COLOR[c] || CAT_COLOR.Other, 'stroke-width': picked === c ? 34 : 26, 'stroke-dasharray': `${Math.max(0, len - (rows.length > 1 ? 1.5 : 0))} ${C}`, 'stroke-dashoffset': -at, transform: 'rotate(-90 90 90)' }, svgEl('title', {}, document.createTextNode(`${c} ${moneyFmt(v)}`)));
    arc.onclick = () => { MoneyUI.cat = picked === c ? '' : c; App.render(); };
    svg.append(arc); at += len;
  }
  const mid = svgEl('text', { x: 90, y: 95, 'text-anchor': 'middle', class: 'donut-sum', 'data-user': '' });
  mid.textContent = moneyFmt(picked ? (rows.find(r => r[0] === picked) || [0, 0])[1] : total);
  svg.append(mid);
  return svg;
}

// ---- Overview ----
function moneyOverview() {
  const M = MD(), now = new Date();
  const inc = M.items.filter(i => i.kind === 'in').reduce((s, i) => s + Calc.monthly(i), 0), out = M.items.filter(i => i.kind === 'out').reduce((s, i) => s + Calc.monthly(i), 0);
  const p = period(1, 0), spent = spendIn(p.from, p.to), spentSum = Object.values(spent).reduce((s, c) => s + c.total, 0);
  const worth = wealthTotals();
  const soon = Calc.occurrences(M.items, now, Parse.addDays(now, 30));
  const rows = Calc.forecast(M, now, 6), neg = rows.find(r => r.balance < 0), maxAbs = Math.max(1, ...rows.map(r => Math.abs(r.balance)));
  const top = Object.entries(spent).sort((a, b) => b[1].total - a[1].total).slice(0, 4);
  const go = tab => () => { MoneyUI.tab = tab; App.render(); };
  return [
    el('section', { class: 'card mhero full' },
      el('button', { class: 'mbal', title: M.accounts.length ? 'Accounts' : 'Edit balance', onclick: M.accounts.length ? go('accounts') : balanceDialog }, el('small', {}, 'Available now'), el('b', { 'data-user': '' }, moneyFmt(M.balance))),
      X('money', 'tiles', true) && el('div', { class: 'mstats' }, mstat('Net worth', moneyFmt(worth.net)), mstat('Income / month', moneyFmt(inc)), mstat('Outgoings / month', moneyFmt(out)), mstat('Left each month', moneyFmt(inc - out), inc - out < 0 ? 'bad' : 'good'))),
    el('div', { class: 'col' },
      mcard('Spent this month', el('button', { class: 'ghost', onclick: go('flow') }, 'Details'),
        spentSum ? [el('div', { class: 'mbig', 'data-user': '' }, moneyFmt(spentSum)), top.map(([c, v]) => el('div', { class: 'catrow' }, el('span', {}, c), el('div', { class: 'bar' }, el('i', { style: `width:${v.total / spentSum * 100}%;background:${CAT_COLOR[c] || CAT_COLOR.Other}` })), el('b', { 'data-user': '' }, moneyFmt(v.total))))]
          : emptyBox(el('p', {}, 'No payments yet. Import a statement or connect a bank.'), el('button', { class: 'primary', onclick: go('accounts') }, 'Set up accounts'))),
      soon.length ? mcard('Next 30 days', null, soon.map(o => el('div', { class: 'mrow flat' }, el('span', { class: 'mname' }, el('span', { 'data-user': '' }, o.item.name), el('small', {}, dueInfo(Parse.ymd(o.date)).label)),
        el('span', { class: 'mamt ' + o.item.kind, 'data-user': '' }, (o.amount > 0 ? '+' : '−') + moneyFmt(Math.abs(o.amount)))))) : null),
    el('div', { class: 'col' },
      mcard('Next 6 months', null,
        neg ? el('div', { class: 'warn' }, `Balance drops below zero in ${neg.month.toLocaleDateString(LC(), { month: 'long', year: 'numeric' })}.`) : null,
        el('div', { class: 'fbars' }, rows.map(r => el('div', { class: 'fbar' + (r.balance < 0 ? ' neg' : ''), title: `+${moneyFmt(r.income)} / −${moneyFmt(r.out)}` },
          el('span', {}, r.month.toLocaleDateString(LC(), { month: 'short' })), el('div', { class: 'bar' }, el('i', { style: `width:${Math.abs(r.balance) / maxAbs * 100}%` })), el('b', { 'data-user': '' }, moneyFmt(r.balance)))))))
  ];
}

// ---- Cash flow ----
function txDialog(t) {
  modal(close => {
    const cat = sel([...CATS, 'Income', 'Transfer'].map(c => [c, c]), t.cat || 'Other');
    const all = el('input', { type: 'checkbox', checked: true });
    return el('div', { class: 'dlg-body' }, el('h2', {}, 'Payment'), el('p', { 'data-user': '' }, t.name), t.note ? el('p', { class: 'hint', 'data-user': '' }, t.note) : null,
      el('p', { 'data-user': '' }, niceDay(t.date) + ' · ' + moneyFmt(t.amount, t.currency)),
      el('label', {}, 'Category', cat), el('label', { class: 'mcheck' }, all, el('span', {}, 'Use for this shop from now on')),
      el('div', { class: 'dlg-actions' }, el('button', { class: 'danger', onclick: () => { removeTx(t); close(); mdone(); } }, 'Delete'),
        el('span', { class: 'grow' }), el('button', { onclick: close }, 'Cancel'),
        el('button', { class: 'primary', onclick: () => { setCategory(t, cat.value, all.checked); close(); mdone(); } }, 'Save')));
  });
}
function moneyFlow() {
  const M = MD(), p = period(MoneyUI.span, MoneyUI.back), prev = period(MoneyUI.span, MoneyUI.back + 1);
  const spent = spendIn(p.from, p.to), rows = Object.entries(spent).map(([c, v]) => [c, v.total]).sort((a, b) => b[1] - a[1]);
  const total = rows.reduce((s, r) => s + r[1], 0), before = Object.values(spendIn(prev.from, prev.to)).reduce((s, c) => s + c.total, 0);
  if (MoneyUI.cat && !spent[MoneyUI.cat]) MoneyUI.cat = '';
  const inRange = M.tx.filter(t => t.date >= p.from && t.date <= p.to && (!MoneyUI.cat || (t.amount < 0 && (t.cat || 'Other') === MoneyUI.cat))).sort((a, b) => b.date.localeCompare(a.date));
  const shown = MoneyUI.all ? inRange : inRange.slice(0, 30);
  const step = d => () => { MoneyUI.back = Math.max(0, MoneyUI.back + d); MoneyUI.cat = ''; App.render(); };
  const unsorted = [...new Set(M.tx.filter(t => t.amount < 0 && (t.cat || 'Other') === 'Other').map(t => t.name))];
  const list = (title, kind) => { const items = M.items.filter(i => i.kind === kind), sum = items.reduce((s, i) => s + Calc.monthly(i), 0);
    return mcard(title, [items.length ? el('span', { class: 'mtotal', 'data-user': '' }, moneyFmt(sum)) : null, addBtn(kind === 'in' ? 'Add income' : 'Add outgoing', () => itemDialog(null, kind))],
      items.length ? [...items].sort((a, b) => a.day - b.day).map(it => el('button', { class: 'mrow', onclick: () => itemDialog(it) },
        el('span', { class: 'mname' }, el('span', { 'data-user': '' }, it.name), el('small', {}, (it.every === 'year' ? `yearly · ${ord(it.day)} ${monthsShort()[it.month - 1]}` : `monthly · ${ord(it.day)}`) + (it.cat ? ' · ' + it.cat : ''))),
        el('span', { class: 'mamt ' + it.kind, 'data-user': '' }, moneyFmt(it.amount)))) : el('p', { class: 'empty' }, 'Nothing yet.')); };
  const pie = X('money', 'categories', true) ? el('section', { class: 'card full' },
    el('div', { class: 'mhead' }, el('button', { class: 'ghost', 'aria-label': 'Earlier', onclick: step(1) }, '‹'), el('h2', { 'data-user': '' }, p.label), el('button', { class: 'ghost', 'aria-label': 'Later', disabled: !MoneyUI.back, onclick: step(-1) }, '›'),
      el('span', { class: 'grow' }), el('div', { class: 'seg' }, [[1, 'Month'], [3, '3 months'], [12, 'Year']].map(([n, l]) => el('button', { class: MoneyUI.span === n ? 'on' : '', onclick: () => { MoneyUI.span = n; MoneyUI.back = 0; MoneyUI.cat = ''; App.render(); } }, l)))),
    total ? el('div', { class: 'mpie' }, donut(rows, total, MoneyUI.cat),
      el('div', { class: 'mlegend' }, rows.map(([c, v]) => el('button', { class: MoneyUI.cat === c ? 'on' : '', onclick: () => { MoneyUI.cat = MoneyUI.cat === c ? '' : c; App.render(); } },
        el('i', { style: `background:${CAT_COLOR[c] || CAT_COLOR.Other}` }), el('span', {}, c), el('b', { 'data-user': '' }, moneyFmt(v)), el('small', { 'data-user': '' }, Math.round(v / total * 100) + '%')))))
      : emptyBox(el('p', {}, 'No outgoings in this period.')),
    total ? el('div', { class: 'mfoot' }, mstat('Spent', moneyFmt(total)), mstat('Came in', moneyFmt(earnedIn(p.from, p.to))), before ? mstat('Against the period before', (total > before ? '+' : '−') + moneyFmt(Math.abs(total - before)), total > before ? 'bad' : 'good') : null) : null) : null;
  return [pie,
    inRange.length || unsorted.length ? el('section', { class: 'card full' }, el('div', { class: 'mhead' }, el('h2', {}, 'Payments'), MoneyUI.cat ? el('button', { class: 'mchip on', onclick: () => { MoneyUI.cat = ''; App.render(); } }, el('span', {}, MoneyUI.cat), ' ×') : null, el('span', { class: 'grow' }),
      unsorted.length ? el('button', { onclick: annaSort, title: 'Only shop names are sent to the model' }, 'Sort with Anna') : null),
      shown.map(t => el('button', { class: 'mrow', onclick: () => txDialog(t) },
        el('i', { class: 'mdot', style: `background:${t.cat === 'Income' ? 'var(--ok)' : t.cat === 'Transfer' ? 'var(--line)' : CAT_COLOR[t.cat] || CAT_COLOR.Other}` }),
        el('span', { class: 'mname grow' }, el('span', { 'data-user': '' }, t.name), el('small', {}, niceDay(t.date) + ' · ' + (t.cat || 'Other') + ' · ' + ((M.accounts.find(a => a.id === t.acc) || {}).name || ''))),
        el('span', { class: 'mamt ' + (t.amount > 0 ? 'in' : 'out'), 'data-user': '' }, moneyFmt(t.amount, t.currency)))),
      inRange.length > shown.length ? el('button', { class: 'ghost', onclick: () => { MoneyUI.all = true; App.render(); } }, `Show all ${inRange.length}`) : null) : null,
    el('div', { class: 'col' }, list('Money in', 'in')), el('div', { class: 'col' }, list('Money out', 'out'))];
}

// ---- Accounts ----
function accountDialog(acc) {
  const a = acc || { id: uid(), name: '', currency: 'EUR', balance: 0, kind: 'bank' };
  modal(close => {
    const name = el('input', { class: 'dlg-title', placeholder: 'Account name', value: a.name });
    const bal = el('input', { type: 'number', step: '0.01', value: a.balance });
    const cur = sel([['EUR', 'EUR €'], ['GBP', 'GBP £'], ['USD', 'USD $'], ['CHF', 'CHF']], a.currency);
    const kind = sel([['bank', 'Bank account (statements or connection)'], ['manual', 'Manual (you keep the balance)']], a.kind);
    return el('div', { class: 'dlg-body' }, el('h2', {}, acc ? 'Edit account' : 'Add account'), name,
      el('div', { class: 'grid2' }, el('label', {}, 'Balance', bal), el('label', {}, 'Currency', cur)), el('label', {}, 'Type', kind),
      el('div', { class: 'dlg-actions' }, acc ? el('button', { class: 'danger', onclick: () => { if (!confirm(`Delete ${a.name} and its payments?`)) return; const M = MD(); M.accounts = M.accounts.filter(x => x !== a); M.tx = M.tx.filter(t => t.acc !== a.id); if (!M.accounts.length) M.balance = 0; close(); mdone(); } }, 'Delete') : null,
        el('span', { class: 'grow' }), el('button', { onclick: close }, 'Cancel'),
        el('button', { class: 'primary', onclick: () => { if (!name.value.trim()) return; Object.assign(a, { name: name.value.trim(), balance: +bal.value || 0, currency: cur.value, kind: kind.value }); if (!acc) MD().accounts.push(a); close(); mdone(); fxLoad(); } }, 'Save')));
  });
}
// Manual accounts: take out (a debt payment, say) or add money.
function moveDialog(a, sign) {
  modal(close => {
    const amount = el('input', { type: 'number', min: 0, step: '0.01', class: 'bal' }), date = el('input', { type: 'date', value: today() });
    const note = el('input', { placeholder: sign < 0 ? 'e.g. Loan payment' : 'e.g. Top-up' });
    const debts = MD().assets.filter(x => x.group === 'debt');
    const pays = sign < 0 && debts.length ? sel([['', 'Nothing'], ...debts.map(d => [d.id, d.name])], '') : null;
    return el('div', { class: 'dlg-body' }, el('h2', {}, sign < 0 ? 'Deduct' : 'Add money'), el('p', { class: 'hint', 'data-user': '' }, a.name + ' · ' + moneyFmt(a.balance, a.currency)),
      el('div', { class: 'grid2' }, el('label', {}, 'Amount', amount), el('label', {}, 'Date', date)), el('label', {}, 'Note', note), pays ? el('label', {}, 'Pays off', pays) : null,
      el('div', { class: 'dlg-actions' }, el('span', { class: 'grow' }), el('button', { onclick: close }, 'Cancel'),
        el('button', { class: 'primary', onclick: () => {
          const v = Math.abs(+amount.value); if (!v) return;
          const t = { id: uid(), acc: a.id, date: date.value || today(), amount: sign * v, currency: a.currency, name: note.value.trim() || (sign < 0 ? 'Payment' : 'Top-up'), cat: sign < 0 ? 'Debt' : 'Transfer', src: 'manual' };
          a.balance = Math.round((a.balance + sign * v) * 100) / 100;
          const d = pays && debts.find(x => x.id === pays.value);
          if (d) { const paid = Math.min(d.value, v * ((rateOn(a.currency) || 0) / (rateOn(d.currency) || 1))); d.value = Math.round((d.value - paid) * 100) / 100; t.debt = d.id; t.paid = paid; }
          MD().tx.push(t); close(); mdone();
        } }, 'Save')));
  });
}
function removeTx(t) {
  const M = MD(), a = M.accounts.find(x => x.id === t.acc);
  if (t.src === 'manual' && a) a.balance = Math.round((a.balance - t.amount) * 100) / 100;
  if (t.debt) { const d = M.assets.find(x => x.id === t.debt); if (d) d.value = Math.round((d.value + t.paid) * 100) / 100; }
  M.tx = M.tx.filter(x => x !== t);
}
function moneyAccounts() {
  const M = MD(), base = M.currency || 'EUR';
  const preset = (name, currency, kind) => () => { M.accounts.push({ id: uid(), name, currency, balance: 0, kind }); mdone(); fxLoad(); };
  const missing = usedCurrencies().filter(c => rateOn(c) === null);
  return [
    missing.length ? el('div', { class: 'warn full' }, `Exchange rate not loaded yet: ${missing.join(', ')} is left out of the totals.`) : null,
    el('section', { class: 'card full' }, el('div', { class: 'mhead' }, el('h2', {}, 'Accounts'), M.accounts.length ? el('span', { class: 'mtotal', 'data-user': '' }, moneyFmt(M.balance)) : null, el('span', { class: 'grow' }), addBtn('Add account', () => accountDialog())),
      M.accounts.length ? M.accounts.map(a => {
        const count = M.tx.filter(t => t.acc === a.id).length, last = M.tx.filter(t => t.acc === a.id && t.src === 'manual').slice(-3).reverse();
        return el('div', { class: 'macc' },
          el('button', { class: 'macc-top', onclick: () => accountDialog(a), title: 'Edit account' },
            el('span', { class: 'mlab' }, el('b', { 'data-user': '' }, a.name), el('small', {}, a.kind === 'manual' ? 'Manual' : a.link ? 'Connected' : count + ' payments')),
            el('span', { class: 'macc-bal' }, el('b', { 'data-user': '' }, moneyFmt(a.balance, a.currency)), a.currency !== base && rateOn(a.currency) !== null ? el('small', { 'data-user': '' }, '≈ ' + moneyFmt(toBase(a.balance, a.currency))) : null)),
          el('div', { class: 'macc-act' }, a.kind === 'manual'
            ? [el('button', { class: 'primary', onclick: () => moveDialog(a, -1) }, 'Deduct'), el('button', { onclick: () => moveDialog(a, 1) }, 'Add money')]
            : [el('button', { onclick: () => importDialog(a) }, 'Import statement'), a.link ? el('button', { class: 'primary', onclick: () => bankRefresh(a) }, 'Refresh') : el('button', { onclick: () => bankDialog(a) }, 'Connect bank')]),
          a.kind === 'manual' && last.length ? el('div', { class: 'macc-log' }, last.map(t => el('button', { class: 'mrow', onclick: () => txDialog(t) }, el('span', { class: 'mname' }, el('span', { 'data-user': '' }, t.name), el('small', { 'data-user': '' }, niceDay(t.date))), el('span', { class: 'mamt ' + (t.amount > 0 ? 'in' : 'out'), 'data-user': '' }, moneyFmt(t.amount, t.currency))))) : null);
      }) : emptyBox(el('p', {}, 'Add your accounts to see one total.'), el('div', { class: 'macc-act' },
        el('button', { class: 'primary', onclick: preset('Sparkasse', 'EUR', 'bank') }, 'Sparkasse'), el('button', { class: 'primary', onclick: preset('Revolut', 'EUR', 'bank') }, 'Revolut'), el('button', { class: 'primary', onclick: preset('Barclays', 'GBP', 'manual') }, 'Barclays (pounds)'))))
  ];
}

Views.money = {
  render(root) {
    MD(); syncBalance();
    const body = { overview: moneyOverview, flow: moneyFlow, accounts: moneyAccounts, wealth: moneyWealth, plan: moneyPlan }[MoneyUI.tab] || moneyOverview;
    fill(root, el('div', { class: 'mny' },
      el('div', { class: 'tk-top' }, el('h1', {}, 'Money'), el('span', { class: 'grow' }), el('div', { class: 'seg tk-tabs' }, MTABS.map(([id, l]) => el('button', { class: MoneyUI.tab === id ? 'on' : '', onclick: () => { MoneyUI.tab = id; App.render(); } }, l)))),
      el('div', { class: 'page money' }, body())));
    fxLoad();
  }
};
