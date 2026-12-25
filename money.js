// Money page (custom): income and outgoings with schedules, a balance forecast, and what lands in the next 30 days.
const monthsShort = () => [...Array(12)].map((_, i) => new Date(2000, i, 1).toLocaleDateString(LC(), { month: 'short' }));
const CATS = ['Rent', 'Subscriptions', 'Insurance', 'Food', 'Transport', 'Savings', 'Other'];
const moneyFmt = n => new Intl.NumberFormat(LC() === 'en' ? 'en-IE' : LC(), { style: 'currency', currency: S.money.currency || 'EUR' }).format(n);
const ord = d => { const l = LC().slice(0, 2); return l === 'en' ? d + (d % 100 >= 11 && d % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[d % 10] || 'th')) : l === 'de' ? d + '.' : String(d); };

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

    const tile = (label, value, cls) => el('div', { class: 'tile ' + (cls || '') }, el('small', {}, label), el('b', {}, value));
    const list = (title, items, kind) => el('section', { class: 'card' },
      el('h2', {}, title, el('button', { class: 'ghost withplus', onclick: () => itemDialog(null, kind) }, plus(), 'Add')),
      items.length ? items.sort((a, b) => a.day - b.day).map(it => el('div', { class: 'mrow', onclick: () => itemDialog(it) },
        el('div', { class: 'mname' }, it.name, el('small', {}, (it.every === 'year' ? `yearly · ${ord(it.day)} ${monthsShort()[it.month - 1]}` : `monthly · ${ord(it.day)}`) + (it.cat ? ' · ' + it.cat : ''))),
        el('div', { class: 'mamt ' + it.kind }, moneyFmt(it.amount)))) : el('p', { class: 'empty' }, kind === 'in' ? 'Add your salary or other income.' : 'Add rent, subscriptions, insurance…'));

    const balance = el('input', { type: 'number', step: '0.01', value: M.balance, class: 'bal', onchange: e => { M.balance = +e.target.value || 0; commit(); } });
    const cur = sel([['EUR', 'EUR €'], ['USD', 'USD $'], ['GBP', 'GBP £'], ['CHF', 'CHF']], M.currency, { onchange: e => { M.currency = e.target.value; commit(); } });
    root.replaceChildren(el('div', { class: 'page money' },
      el('div', { class: 'ph full' }, el('h1', {}, 'Money'), el('span', { class: 'grow' }), el('label', { class: 'inline' }, 'Balance today', balance), cur),
      X('money', 'tiles', true) && el('div', { class: 'tiles full' },
        tile('Income / month', moneyFmt(mIn)), tile('Outgoings / month', moneyFmt(mOut)),
        tile('Left each month', moneyFmt(mIn - mOut), mIn - mOut < 0 ? 'bad' : 'good'),
        tile('Balance in 6 months', moneyFmt(rows[rows.length - 1].balance), rows[rows.length - 1].balance < 0 ? 'bad' : '')),
      el('div', { class: 'col' }, list('Money in', inc, 'in'), list('Money out', out, 'out'),
        catRows.length && X('money', 'categories', true) ? el('section', { class: 'card' }, el('h2', {}, 'Where it goes (per month)'),
          catRows.map(([c, v]) => el('div', { class: 'catrow' }, el('span', {}, c), el('div', { class: 'bar' }, el('i', { style: `width:${(v / mOut) * 100}%` })), el('b', {}, moneyFmt(v))))) : null),
      el('div', { class: 'col' },
        el('section', { class: 'card' }, el('h2', {}, 'Forecast'),
          neg ? el('div', { class: 'warn' }, `Balance drops below zero in ${neg.month.toLocaleDateString(LC(), { month: 'long', year: 'numeric' })}.`) : null,
          el('table', { class: 'ftable' }, el('thead', {}, el('tr', {}, ['Month', 'In', 'Out', 'End balance'].map(h => el('th', {}, h)))),
            el('tbody', {}, rows.map(r => el('tr', {},
              el('td', {}, r.month.toLocaleDateString(LC(), { month: 'short', year: '2-digit' }), r.partial ? el('small', {}, ' rest of month') : null),
              el('td', {}, moneyFmt(r.income)), el('td', {}, moneyFmt(r.out)),
              el('td', {}, el('div', { class: 'bal-cell' + (r.balance < 0 ? ' neg' : '') }, moneyFmt(r.balance), el('div', { class: 'bar' }, el('i', { style: `width:${(Math.abs(r.balance) / maxAbs) * 100}%` }))))))))),
        el('section', { class: 'card' }, el('h2', {}, 'Next 30 days'),
          upcoming.length ? upcoming.map(o => el('div', { class: 'mrow' }, el('div', { class: 'mname' }, o.item.name, el('small', {}, dueInfo(Parse.ymd(o.date)).label)),
            el('div', { class: 'mamt ' + o.item.kind }, (o.amount > 0 ? '+' : '−') + moneyFmt(Math.abs(o.amount))))) : el('p', { class: 'empty' }, 'Nothing scheduled.')))));
  }
};
