// Money page (custom): income and outgoings with schedules, a balance forecast, and what lands in the next 30 days.
const monthsShort = () => [...Array(12)].map((_, i) => new Date(2000, i, 1).toLocaleDateString(LC(), { month: 'short' }));
const CATS = ['Rent', 'Subscriptions', 'Insurance', 'Food', 'Transport', 'Savings', 'Other'];
const moneyFmt = n => new Intl.NumberFormat(LC() === 'en' ? 'en-IE' : LC(), { style: 'currency', currency: S.money.currency || 'EUR' }).format(n);
const ord = d => { const l = LC().slice(0, 2); return l === 'en' ? d + (d % 100 >= 11 && d % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[d % 10] || 'th')) : l === 'de' ? d + '.' : String(d); };

const MoneyUI = { cats: false };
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

Views.money = {
  render(root) {
    const M = S.money, now = new Date();
    const inc = M.items.filter(i => i.kind === 'in'), out = M.items.filter(i => i.kind === 'out');
    const mIn = inc.reduce((s, i) => s + Calc.monthly(i), 0), mOut = out.reduce((s, i) => s + Calc.monthly(i), 0);
    const rows = Calc.forecast(M, now, 6);
    const neg = rows.find(r => r.balance < 0);
    const maxAbs = Math.max(1, ...rows.map(r => Math.abs(r.balance)));
    const upcoming = Calc.occurrences(M.items, now, Parse.addDays(now, 30));
    const cats = {};
    out.forEach(i => { const c = i.cat || 'Other'; cats[c] = (cats[c] || 0) + Calc.monthly(i); });
    const catRows = Object.entries(cats).sort((a, b) => b[1] - a[1]);

    const stat = (label, value, cls) => el('div', { class: 'mstat ' + (cls || '') }, el('small', {}, label), el('b', {}, value));
    const list = (title, items, kind, total) => el('section', { class: 'card' },
      el('div', { class: 'mhead' }, el('h2', {}, title), items.length ? el('span', { class: 'mtotal' }, moneyFmt(total)) : null, el('span', { class: 'grow' }),
        el('button', { class: 'madd', title: kind === 'in' ? 'Add income' : 'Add outgoing', 'aria-label': kind === 'in' ? 'Add income' : 'Add outgoing', onclick: () => itemDialog(null, kind) }, plus())),
      items.length ? [...items].sort((a, b) => a.day - b.day).map(it => el('button', { class: 'mrow', onclick: () => itemDialog(it) },
        el('span', { class: 'mname' }, el('span', { 'data-user': '' }, it.name), el('small', {}, (it.every === 'year' ? `yearly · ${ord(it.day)} ${monthsShort()[it.month - 1]}` : `monthly · ${ord(it.day)}`) + (it.cat ? ' · ' + it.cat : ''))),
        el('span', { class: 'mamt ' + it.kind }, moneyFmt(it.amount)))) : el('p', { class: 'empty' }, 'Nothing yet.'));

    const hero = el('section', { class: 'card mhero full' },
      el('button', { class: 'mbal', title: 'Edit balance', onclick: balanceDialog }, el('small', {}, 'Balance today'), el('b', {}, moneyFmt(M.balance))),
      X('money', 'tiles', true) && el('div', { class: 'mstats' },
        stat('Income / month', moneyFmt(mIn)), stat('Outgoings / month', moneyFmt(mOut)),
        stat('Left each month', moneyFmt(mIn - mOut), mIn - mOut < 0 ? 'bad' : 'good')));

    const forecast = el('section', { class: 'card' }, el('div', { class: 'mhead' }, el('h2', {}, 'Forecast')),
      neg ? el('div', { class: 'warn' }, `Balance drops below zero in ${neg.month.toLocaleDateString(LC(), { month: 'long', year: 'numeric' })}.`) : null,
      el('div', { class: 'fbars' }, rows.map(r => el('div', { class: 'fbar' + (r.balance < 0 ? ' neg' : ''), title: `+${moneyFmt(r.income)} / −${moneyFmt(r.out)}` },
        el('span', {}, r.month.toLocaleDateString(LC(), { month: 'short' })),
        el('div', { class: 'bar' }, el('i', { style: `width:${(Math.abs(r.balance) / maxAbs) * 100}%` })),
        el('b', {}, moneyFmt(r.balance))))));

    const soon = upcoming.length ? el('section', { class: 'card' }, el('div', { class: 'mhead' }, el('h2', {}, 'Next 30 days')),
      upcoming.map(o => el('div', { class: 'mrow flat' }, el('span', { class: 'mname' }, el('span', { 'data-user': '' }, o.item.name), el('small', {}, dueInfo(Parse.ymd(o.date)).label)),
        el('span', { class: 'mamt ' + o.item.kind }, (o.amount > 0 ? '+' : '−') + moneyFmt(Math.abs(o.amount)))))) : null;

    const where = catRows.length && X('money', 'categories', true) ? el('section', { class: 'card' }, el('details', { class: 'fold', open: MoneyUI.cats, ontoggle: e => { MoneyUI.cats = e.target.open; } },
      el('summary', {}, 'Where it goes (per month)'),
      catRows.map(([c, v]) => el('div', { class: 'catrow' }, el('span', {}, c), el('div', { class: 'bar' }, el('i', { style: `width:${(v / mOut) * 100}%` })), el('b', {}, moneyFmt(v)))))) : null;

    root.replaceChildren(el('div', { class: 'page money' },
      el('div', { class: 'ph full' }, el('h1', {}, 'Money')), hero,
      el('div', { class: 'col' }, list('Money in', inc, 'in', mIn), list('Money out', out, 'out', mOut), where),
      el('div', { class: 'col' }, forecast, soon)));
  }
};
