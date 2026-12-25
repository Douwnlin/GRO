// Money maths: when does each income/outgoing land, and what is the balance month by month.
// item = { kind:'in'|'out', name, amount, day, every:'month'|'year', month(1-12, yearly only), cat }
(function (root) {
  const dim = (y, m) => new Date(y, m + 1, 0).getDate();
  const dateOnly = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());

  function occurrences(items, from, to) {
    const f = dateOnly(from), t = dateOnly(to), out = [];
    let cur = new Date(f.getFullYear(), f.getMonth(), 1);
    while (cur <= t) {
      const y = cur.getFullYear(), m = cur.getMonth();
      for (const it of items) {
        if (it.every === 'year' && it.month - 1 !== m) continue;
        const date = new Date(y, m, Math.min(it.day, dim(y, m)));
        if (date >= f && date <= t) out.push({ item: it, date, amount: it.kind === 'in' ? it.amount : -it.amount });
      }
      cur = new Date(y, m + 1, 1);
    }
    return out.sort((a, b) => a.date - b.date);
  }

  function forecast(money, now, months = 6) {
    const base = dateOnly(now), rows = [];
    let balance = money.balance;
    for (let i = 0; i < months; i++) {
      const ms = new Date(base.getFullYear(), base.getMonth() + i, 1);
      const me = new Date(ms.getFullYear(), ms.getMonth() + 1, 0);
      const occ = occurrences(money.items, i === 0 ? base : ms, me);
      const income = occ.filter(o => o.amount > 0).reduce((s, o) => s + o.amount, 0);
      const out = occ.filter(o => o.amount < 0).reduce((s, o) => s - o.amount, 0);
      balance += income - out;
      rows.push({ month: ms, partial: i === 0, income, out, net: income - out, balance });
    }
    return rows;
  }

  const monthly = it => (it.every === 'year' ? it.amount / 12 : it.amount);

  const api = { occurrences, forecast, monthly };
  if (typeof module !== 'undefined') module.exports = api; else root.Calc = api;
})(this);
