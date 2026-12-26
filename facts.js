// The sums, counts and look-ups behind Anna's answers. GRO works them out over ALL the data, so a small model only has to
// put them into words. Used with a local model; nothing here ever changes anything or leaves the device.
const Facts = (() => {
  const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
  const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  const cut = (s, n) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, n);
  const at = d => new Date(d + 'T00:00'), days = (a, b) => Math.round((at(b) - at(a)) / 864e5) + 1;
  const nice = d => at(d).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  const month = (y, m) => ({ from: Parse.ymd(new Date(y, m, 1)), to: Parse.ymd(new Date(y, m + 1, 0)) });
  const cash = v => (Math.round(v * 100) / 100).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ' + (S.money.currency || 'EUR');
  const r1 = v => Math.round(v * 10) / 10;

  // "last month", "in November", "the past 10 days", "since March", "yesterday": the days that are meant; null when none are named
  function span(text) {
    const s = ' ' + String(text).toLowerCase() + ' ', now = today(), n = at(now), y = n.getFullYear(), out = (from, to, label) => ({ from, to, label, days: days(from, to) });
    const monday = shiftDay(now, -((n.getDay() + 6) % 7)); let m;
    if ((m = /\b(?:last|past|previous) (\w+) (days?|weeks?|months?|years?)\b/.exec(s))) {
      const k = Job.number(m[1]); if (k > 0) { const u = m[2][0]; const from = u === 'd' ? shiftDay(now, 1 - k) : u === 'w' ? shiftDay(now, 1 - 7 * k) : Parse.ymd(new Date(y, n.getMonth() - k * (u === 'y' ? 12 : 1), n.getDate() + 1)); return out(from, now, 'the last ' + m[1] + ' ' + m[2]); }
    }
    if (/\bday before yesterday\b/.test(s)) return out(shiftDay(now, -2), shiftDay(now, -2), 'the day before yesterday');
    if (/\byesterday\b/.test(s)) return out(shiftDay(now, -1), shiftDay(now, -1), 'yesterday');
    if (/\b(?:last|previous) week\b/.test(s)) return out(shiftDay(monday, -7), shiftDay(monday, -1), 'last week');
    if (/\b(?:last|previous) month\b/.test(s)) { const x = month(y, n.getMonth() - 1); return out(x.from, x.to, 'last month'); }
    if (/\b(?:last|previous) year\b/.test(s)) return out((y - 1) + '-01-01', (y - 1) + '-12-31', 'last year');
    if (/\bnext week\b/.test(s)) return out(shiftDay(monday, 7), shiftDay(monday, 13), 'next week');
    if (/\bnext month\b/.test(s)) { const x = month(y, n.getMonth() + 1); return out(x.from, x.to, 'next month'); }
    if (/\bthis week\b/.test(s)) return out(monday, shiftDay(monday, 6), 'this week');
    if (/\bthis month\b/.test(s)) { const x = month(y, n.getMonth()); return out(x.from, x.to, 'this month'); }
    if (/\b(?:this|the) year\b|\byear so far\b/.test(s)) return out(y + '-01-01', y + '-12-31', 'this year');
    if (/\b(?:all time|ever|in total|altogether|overall|so far)\b/.test(s)) return out('2000-01-01', '2100-12-31', 'all time');
    // a named month: the one just gone, or this one; "may" only counts with a word that makes it a month
    const MON = '(january|february|april|june|july|august|september|october|november|december|jan|feb|apr|jun|jul|aug|sept?|oct|nov|dec)';
    m = new RegExp('\\b(since |from )?(?:in |of |during |for |last )?' + MON + '\\b(?: (20\\d\\d))?').exec(s) || /\b(?:(since |from )|in |of |during |for |last )(march|mar|may)\b(?: (20\d\d))?/.exec(s);
    if (m && !/^\s*\d/.test(s.slice(m.index + m[0].length)) && !/\d(?:st|nd|rd|th)?(?: of)? *$/.test(s.slice(0, m.index))) {
      const i = MONTHS.findIndex(x => x.startsWith(m[2].slice(0, 3))), yy = m[3] ? +m[3] : i > n.getMonth() ? (/\b(?:will|due|coming|plan\w*|have i|do i have)\b/.test(s) ? y : y - 1) : y, x = month(yy, i), name = MONTHS[i][0].toUpperCase() + MONTHS[i].slice(1) + ' ' + yy;
      return m[1] ? out(x.from, now, 'since ' + name) : out(x.from, x.to, name);
    }
    if ((m = /\b(20\d\d)\b/.exec(s))) return out(m[1] + '-01-01', m[1] + '-12-31', m[1]);
    if ((m = /\b(?:since|on|last) (sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/.exec(s))) { const back = (n.getDay() - WEEKDAYS.indexOf(m[1]) + 7) % 7 || 7, d = shiftDay(now, -back); return /since/.test(m[0]) ? out(d, now, 'since ' + m[1]) : out(d, d, 'last ' + m[1]); }
    if (/\b(?:today|tonight)\b/.test(s)) return out(now, now, 'today');
    // one certain day: "the 6th of january", "on wednesday", "tomorrow"
    const d = Job.dateIn(String(text), '', true); if (d) return Object.assign(out(d, d, d === shiftDay(now, 1) ? 'tomorrow' : 'on ' + nice(d)), { exact: true });
    return null;
  }

  // the words that say WHAT is asked about, without those that only build the sentence
  const PLAIN = new Set(('the and for are was were has have had with that this what when where which who how much many long often does did you your mine can could would should will about from into onto over under than then them they there here just like please tell show give find get got let make made know see look want need any all some more most last next past week month year today yesterday tomorrow day days weeks months monday tuesday wednesday thursday friday saturday sunday '
    + 'spend spent spending money cost costs paid pay payment payments total average task tasks note notes email emails mail mails calendar list lists open read write wrote say says said time times thing things still left done ago since between each every per much been being our out not now too also really actually maybe hey anna okay').split(' '));
  const terms = text => [...new Set((String(text).toLowerCase().match(/[\p{L}\d][\p{L}\d&.-]*/gu) || []).map(w => w.replace(/[.-]+$/, '')).filter(w => w.length > 2 && !PLAIN.has(w) && !MONTHS.includes(w)))];
  const stem = w => (w.length > 6 ? w.replace(/(?:ing|ed|ies|es|s)$/, '') : w.length > 4 ? w.replace(/(?:ies|es|s)$/, '') : w);
  // one letter wrong, missing, extra or swapped in a longer word: "shoping" is "shopping"
  function near(a, b) {
    if (a.length < 5 || b.length < 5 || Math.abs(a.length - b.length) > 1 || a[0] !== b[0]) return false;
    let i = 0; while (i < a.length && a[i] === b[i]) i++; const x = a.slice(i), y = b.slice(i);
    return x.slice(1) === y.slice(1) || x.slice(1) === y || x === y.slice(1) || (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2));
  }
  // how many of the words stand in the text; whole words count, and so does the start of a long word ("dentist" and "dentists")
  function score(words, body) {
    const have = String(body).toLowerCase().match(/[\p{L}\d][\p{L}\d&.-]*/gu) || [];
    return words.filter(w => { const x = stem(w); return have.some(h => h === w || stem(h) === x || (x.length > 3 && h.startsWith(x)) || near(w, h)); }).length;
  }
  // the best matches first; only those that fit about as well as the best one
  function best(list, words, bodyOf, max) {
    if (!words.length) return [];
    const hits = list.map(x => [score(words, bodyOf(x)), x]).filter(h => h[0]).sort((a, b) => b[0] - a[0]);
    return hits.filter(h => h[0] === hits[0][0]).slice(0, max || 20).map(h => h[1]);
  }

  // ---- money ----
  function money(text, when) {
    const M = MD(), out = [], w = when || Object.assign(month(at(today()).getFullYear(), at(today()).getMonth()), { label: 'this month' }), words = terms(text);
    const real = t => t.cat !== 'Transfer', base = t => Math.abs(toBase(t.amount, t.currency, t.date)), within = t => t.date >= w.from && t.date <= w.to;
    if (M.tx.length) {
      const spent = spendIn(w.from, w.to), rows = Object.entries(spent).sort((a, b) => b[1].total - a[1].total), sum = rows.reduce((s, r) => s + r[1].total, 0);
      out.push('Spent ' + w.label + ' (' + w.from + ' to ' + w.to + '): ' + cash(sum) + ' in ' + rows.reduce((s, r) => s + r[1].list.length, 0) + ' payments' + (rows.length ? '. By category: ' + rows.map(([c, v]) => c + ' ' + cash(v.total)).join(', ') : '') + '. Came in: ' + cash(earnedIn(w.from, w.to)) + '.');
      if (w.days < 400 || !w.days) { const len = days(w.from, w.to), whole = w.from.endsWith('-01') && at(shiftDay(w.to, 1)).getDate() === 1, a = at(w.from), months = whole ? (at(w.to).getFullYear() - a.getFullYear()) * 12 + at(w.to).getMonth() - a.getMonth() + 1 : 0;
        const from = whole ? Parse.ymd(new Date(a.getFullYear(), a.getMonth() - months, 1)) : shiftDay(w.from, -len), to = shiftDay(w.from, -1), was = Object.values(spendIn(from, to)).reduce((s, c) => s + c.total, 0);
        if (was) out.push('The period before (' + from + ' to ' + to + '): spent ' + cash(was) + '.'); }
      const shops = {}; M.tx.filter(t => within(t) && t.amount < 0 && real(t)).forEach(t => { const x = shops[t.name] = shops[t.name] || [0, 0]; x[0] += base(t); x[1]++; }); const top = Object.entries(shops).sort((a, b) => b[1][0] - a[1][0]).slice(0, 6); if (top.length) out.push('Most spent ' + w.label + ', by shop: ' + top.map(([n, x]) => n + ' ' + cash(x[0]) + (x[1] > 1 ? ' (' + x[1] + ' times)' : '')).join(', ') + '.');
      // a shop, person or category they name: that exact total, in the period and over all time
      const cats = CATS.concat('Income').filter(c => words.some(x => stem(c.toLowerCase()) === stem(x) || (/^(?:groceries|supermarket|groceri?)/.test(x) && c === 'Food') || (/^restaurants?|takeaway/.test(x) && c === 'Eating out') || (/^(?:fuel|petrol|car|train)$/.test(x) && c === 'Transport')));
      const named = best(M.tx.filter(real), words.filter(x => !cats.some(c => stem(c.toLowerCase()) === stem(x))), t => t.name + ' ' + (t.note || ''), 4000);
      if (named.length) {
        const part = named.filter(within), tell = l => { const o = l.filter(t => t.amount < 0), i = l.filter(t => t.amount > 0); return [o.length ? 'spent ' + cash(o.reduce((s, t) => s + base(t), 0)) + ' in ' + o.length + ' payments' : '', i.length ? 'received ' + cash(i.reduce((s, t) => s + base(t), 0)) + ' in ' + i.length : ''].filter(Boolean).join(', ') || 'nothing'; };
        const who = [...new Set(named.map(t => t.name))].slice(0, 6).join(', ');
        out.push('Payments that match "' + words.join(' ') + '" (' + who + '): ' + (when ? w.label + ' ' + tell(part) + '; ' : '') + 'over all time ' + tell(named) + ', first ' + named.map(t => t.date).sort()[0] + ', latest ' + named.map(t => t.date).sort().pop() + '.');
        out.push('Newest of them: ' + (when && part.length ? part : named).slice().sort((a, b) => b.date.localeCompare(a.date)).slice(0, 12).map(t => t.date + ' ' + t.name + ' ' + t.amount + ' ' + t.currency).join('; '));
      }
      cats.forEach(c => { const l = M.tx.filter(t => (t.cat || 'Other') === c && within(t)); out.push('Category ' + c + ' ' + w.label + ': ' + cash(l.reduce((s, t) => s + base(t), 0)) + ' in ' + l.length + ' payments' + (l.length ? ': ' + l.slice().sort((a, b) => b.date.localeCompare(a.date)).slice(0, 12).map(t => t.date + ' ' + t.name + ' ' + t.amount).join('; ') : '') + '.'); });
      const inside = M.tx.filter(t => within(t) && t.amount < 0 && real(t)); if (/\b(?:biggest|largest|highest|most expensive|top)\b/i.test(text) && inside.length) out.push('Biggest payments ' + w.label + ': ' + inside.slice().sort((a, b) => base(b) - base(a)).slice(0, 5).map(t => t.date + ' ' + t.name + ' ' + cash(base(t))).join('; ') + '.');
      if (/\b(?:month(?:ly)?|average|compare|trend|year|history|usually|normally)\b/i.test(text)) { const n = at(today()), l = []; for (let i = 11; i >= 0; i--) { const x = month(n.getFullYear(), n.getMonth() - i), s = Object.values(spendIn(x.from, x.to)).reduce((a, c) => a + c.total, 0), e = earnedIn(x.from, x.to); if (s || e) l.push([x.from.slice(0, 7), s, e]); }
        if (l.length) { const full = l.slice(0, -1); out.push('Month by month, spent / came in: ' + l.map(x => x[0] + ' ' + cash(x[1]) + ' / ' + cash(x[2])).join('; ') + '.' + (full.length ? ' Average spent in the ' + full.length + ' finished months: ' + cash(full.reduce((s, x) => s + x[1], 0) / full.length) + '.' : '')); } }
    } else out.push('No payments are recorded yet.');
    const acc = M.accounts.filter(a => score(words, a.name) || new RegExp('\\b' + a.name.toLowerCase().replace(/[^\p{L}\d ]/gu, '.') + '\\b').test(text.toLowerCase())); acc.forEach(a => out.push('Balance of ' + a.name + ' right now: ' + a.balance + ' ' + a.currency + ' (every change made in this talk is already in it; add nothing).'));
    if (M.accounts.length) out.push('Accounts: ' + M.accounts.map(a => a.name + ' ' + a.balance + ' ' + a.currency).join(', ') + '. Together ' + cash(M.accounts.reduce((s, a) => s + toBase(a.balance, a.currency), 0)) + '.'); else out.push('Available now: ' + cash(M.balance || 0) + '.');
    if (M.items.length) {
      const inc = M.items.filter(i => i.kind === 'in').reduce((s, i) => s + Calc.monthly(i), 0), o = M.items.filter(i => i.kind === 'out').reduce((s, i) => s + Calc.monthly(i), 0);
      out.push('Regular income a month: ' + cash(inc) + '. Regular bills a month: ' + cash(o) + '. Left each month: ' + cash(inc - o) + '.');
      out.push('Regular items: ' + M.items.slice(0, 60).map(i => (i.kind === 'in' ? '+' : '-') + i.amount + ' ' + i.name + ' (' + (i.every === 'year' ? 'yearly on ' + i.day + ' ' + MONTHS[(i.month || 1) - 1] : 'monthly on day ' + i.day) + ')').join('; ') + '.');
      const soon = Calc.occurrences(M.items, new Date(), Parse.addDays(new Date(), 30)); if (soon.length) out.push('Due in the next 30 days: ' + soon.slice(0, 20).map(x => Parse.ymd(x.date) + ' ' + x.item.name + ' ' + x.amount).join('; ') + '.');
      if (/\b(?:forecast|will|end of|run out|afford|next|future|months?|ahead|enough|zero)\b/i.test(text)) out.push('Expected balance at the end of: ' + Calc.forecast(M, new Date(), 6).map(r => MONTHS[r.month.getMonth()] + ' ' + cash(r.balance)).join(', ') + '.');
    }
    const W = wealthTotals(); if (M.assets.length || M.goals.length) out.push('Net worth: ' + cash(W.net) + ' (liquid ' + cash(W.liquid) + ', static ' + cash(W.static) + ', material ' + cash(W.material) + ', debts ' + cash(W.debt) + ').');
    if (M.assets.length) out.push('Owned and owed: ' + M.assets.map(a => a.name + ' ' + (a.group === 'debt' ? '-' : '') + a.value + ' ' + a.currency + (a.group === 'debt' && a.pay ? ' (pays ' + a.pay + ' a month' + owing(a) + ')' : '')).join('; ') + '.');
    M.goals.forEach(g => out.push('Goal ' + g.name + ': net worth of ' + cash(g.target) + ', ' + (W.net >= g.target ? 'reached' : cash(g.target - W.net) + ' to go') + '.'));
    const seen = M.history || []; if (seen.length > 1 && /\b(?:net worth|wealth|grown|history|change)\b/i.test(text)) { const f = seen.filter(h => h.date >= w.from)[0] || seen[0], net = h => h.liquid + h.static + h.material - h.debt; out.push('Net worth on ' + f.date + ' was ' + cash(net(f)) + '; the change since then is ' + cash(W.net - net(f)) + '.'); }
    return out;
  }
  // months until a debt is paid off at the present rate
  function owing(a) { let v = a.value, n = 0; const r = (a.rate || 0) / 100; while (v > 0 && n < 1200) { v = v * Math.pow(1 + r, 1 / 12) - a.pay; n++; } return n < 1200 ? ', paid off in ' + n + ' months' : ', never paid off at this rate'; }

  // ---- health ----
  function track(text, when) {
    const T = TK(), out = [], now = today(), w = when || { from: shiftDay(now, -6), to: now, label: 'the last 7 days' }, g = goals(), end = w.to > now ? now : w.to, words = terms(text);
    const logged = Object.keys(T.diary || {}).filter(d => d >= w.from && d <= end).sort().map(d => { const x = dayOf(d); return { d, x, kcal: total(x.food, 'kcal'), p: total(x.food, 'p'), c: total(x.food, 'c'), f: total(x.food, 'f'), ex: num(x.ex.reduce((s, e) => s + (+e.kcal || 0), 0)) }; });
    const ate = logged.filter(d => d.x.food.length), avg = k => (ate.length ? Math.round(ate.reduce((s, d) => s + d[k], 0) / ate.length) : 0);
    if (logged.length) {
      out.push('Food ' + w.label + ' (' + w.from + ' to ' + end + '): ' + ate.length + ' days with food logged, ' + Math.round(ate.reduce((s, d) => s + d.kcal, 0)) + ' kcal in total, ' + avg('kcal') + ' kcal a day on average; protein ' + avg('p') + ' g, carbs ' + avg('c') + ' g, fat ' + avg('f') + ' g a day.');
      const wet = logged.filter(d => d.x.water); out.push('Water ' + w.label + ': ' + num(logged.reduce((s, d) => s + d.x.water, 0)) + ' glasses in total' + (wet.length ? ', ' + r1(wet.reduce((s, d) => s + d.x.water, 0) / wet.length) + ' on days with water logged' : '') + '.');
      const ex = logged.flatMap(d => d.x.ex.map(e => d.d + ' ' + e.name + ' ' + e.kcal + ' kcal')); out.push('Exercise ' + w.label + ': ' + ex.length + ' times, ' + num(logged.reduce((s, d) => s + d.ex, 0)) + ' kcal' + (ex.length ? ': ' + ex.slice(-15).join('; ') : '') + '.');
      out.push('Day by day: ' + logged.slice(-14).map(d => nice(d.d) + ': ' + (d.x.food.length ? Math.round(d.kcal) + ' kcal (' + d.x.food.slice(0, 12).map(f => cut(f.name, 30) + ' ' + Math.round(f.kcal * (f.qty || 1))).join(', ') + ')' : 'no food logged') + ', water ' + d.x.water + (d.ex ? ', exercise ' + d.ex + ' kcal' : '')).join('; ') + '.');
    } else out.push('Nothing was logged in the food diary for ' + w.label + '.');
    const had = words.length ? Object.keys(T.diary || {}).sort().reverse().flatMap(d => (T.diary[d].food || []).filter(f => score(words, f.name)).map(f => d + ' ' + f.name + ' ' + Math.round(f.kcal) + ' kcal')) : []; if (had.length) out.push('Logged foods that match: ' + had.length + ' times, newest first: ' + had.slice(0, 10).join('; ') + '.');
    out.push('Daily targets: ' + (g.kcal ? g.kcal + ' kcal, ' : 'no calorie target, ') + [['p', 'protein'], ['c', 'carbs'], ['f', 'fat']].filter(k => g[k[0]]).map(k => k[1] + ' ' + g[k[0]] + ' g, ').join('') + 'water ' + g.water + ' glasses.');
    const t = dayOf(now), eaten = Math.round(total(t.food, 'kcal')), burnt = t.ex.reduce((s, e) => s + (+e.kcal || 0), 0); out.push('Today so far: ' + eaten + ' kcal eaten, ' + burnt + ' kcal exercise, ' + t.water + ' glasses of water' + (g.kcal ? '; ' + Math.round(g.kcal - eaten + burnt) + ' kcal left' : '') + '.');
    T.metrics.forEach(m => { const all = daily(m), part = all.filter(p => { const d = Parse.ymd(new Date(p.t)); return d >= w.from && d <= w.to; }), l = when && part.length ? part : all; if (!l.length) return out.push(m.name + ': nothing logged yet.');
      const v = l.map(p => p.v), day = p => Parse.ymd(new Date(p.t)); out.push(m.name + (when && part.length ? ' ' + w.label : '') + ': latest ' + v[v.length - 1] + ' ' + m.unit + ' on ' + day(l[l.length - 1]) + ', first ' + v[0] + ' on ' + day(l[0]) + ', change ' + num(v[v.length - 1] - v[0]) + ', lowest ' + Math.min(...v) + ', highest ' + Math.max(...v) + ', average ' + r1(v.reduce((a, b) => a + b, 0) / v.length) + (m.goal != null ? ', goal ' + m.goal + ' (' + num(Math.abs(v[v.length - 1] - m.goal)) + ' away)' : '') + '.'); });
    const a = at(w.from).getTime(), b = at(shiftDay(w.to, 1)).getTime();
    T.routines.forEach(r => { const s = periodStart(Date.now(), r.period), last = r.logs.length ? Parse.ymd(new Date(Math.max(...r.logs))) : ''; out.push('Routine ' + r.name + ': ' + countIn(r, s, periodNext(s, r.period)) + ' of ' + r.target + ' ' + PERIOD_LABEL[r.period] + '; ' + countIn(r, a, b) + ' times in ' + w.label + '; ' + r.logs.length + ' times ever' + (last ? ', last on ' + last : '') + '.'); });
    T.timers.forEach(x => out.push('Time since "' + x.name + '": ' + Math.floor((Date.now() - x.start) / 864e5) + ' days (since ' + Parse.ymd(new Date(x.start)) + '), best ' + Math.floor(bestOf(x) / 864e5) + ' days.'));
    if ((T.dishes || []).length) out.push('Saved dishes: ' + T.dishes.slice(0, 40).map(d => d.name + (d.per ? ' ' + Math.round(d.per.kcal) + ' kcal a serving' : '')).join('; ') + '.');
    return out;
  }

  // ---- tasks ----
  const lineOf = t => (t.due ? nice(t.due) + ' ' : '') + (t.time ? t.time + ' ' : '') + '"' + cut(t.title, 100) + '"' + (t.done ? ' (done' + (t.doneAt ? ' on ' + Parse.ymd(new Date(t.doneAt)) : '') + ')' : '');
  function more(t) {
    const kids = S.tasks.filter(k => k.parent === t.id), up = t.parent && S.tasks.find(k => k.id === t.parent);
    return lineOf(t) + [t.mins && t.time ? 'takes ' + (t.mins >= 60 ? r1(t.mins / 60) + ' hours' : t.mins + ' minutes') : '', t.project ? 'project ' + t.project + (t.section ? ', section ' + t.section : '') : '', t.deadline ? 'deadline ' + nice(t.deadline) : '', t.priority < 4 ? 'priority ' + t.priority : '', t.labels.length ? 'labels ' + t.labels.join(', ') : '', t.repeat ? 'repeats ' + repeatText(t.repeat) : '',
      hasRemind(t.remind) ? 'reminder ' + (+t.remind ? t.remind + ' minutes before' : 'at the time') : '', up ? 'part of "' + cut(up.title, 60) + '"' : '', kids.length ? 'subtasks: ' + kids.slice(0, 20).map(k => cut(k.title, 60) + (k.done ? ' (done)' : '')).join(', ') : '', t.desc ? 'description: ' + cut(t.desc, 1500) : '', (t.comments || []).length ? 'comments: ' + t.comments.slice(-8).map(c => cut(c.text || c.t || c, 200)).join(' | ') : ''].filter(Boolean).map(x => '; ' + x).join('');
  }
  function plan(text, when) {
    const out = [], open = S.tasks.filter(t => !t.done), done = S.tasks.filter(t => t.done), words = terms(text), now = today();
    out.push('Open tasks: ' + open.length + ', overdue ' + open.filter(t => t.due && t.due < now).length + ', without a date ' + open.filter(t => !t.due).length + '. Done today: ' + done.filter(t => t.doneAt >= at(now).getTime()).length + '.');
    if (when && (when.exact || when.from > shiftDay(now, 9) || when.to < now || when.to > shiftDay(now, 9) || /\b(?:done|did|finish\w*|complet\w*|how many|achieve\w*)\b/i.test(text))) {
      const a = at(when.from).getTime(), b = at(shiftDay(when.to, 1)).getTime(), fin = done.filter(t => t.doneAt >= a && t.doneAt < b);
      if (fin.length || when.from <= now) out.push('Finished ' + when.label + ': ' + fin.length + (fin.length ? ': ' + fin.slice(-30).map(t => '"' + cut(t.title, 70) + '"').join(', ') : '') + '.');
      const l = open.filter(t => t.due && !t.repeat && t.due >= when.from && t.due <= when.to).sort((x, y) => (x.due + (x.time || '99')).localeCompare(y.due + (y.time || '99'))); out.push('Open and planned ' + when.label + ' (' + when.from + ' to ' + when.to + '): ' + l.length + (l.length ? ': ' + l.slice(0, 40).map(lineOf).join('; ') : '') + '.');
      const rep = open.filter(t => t.repeat && t.due); if (rep.length && when.to >= now) out.push('Repeating: ' + rep.slice(0, 15).map(t => '"' + cut(t.title, 60) + '" ' + repeatText(t.repeat) + (t.time ? ' at ' + t.time : '')).join('; ') + '.');
    }
    const hits = best(S.tasks, words, t => [t.title, t.desc, t.project, t.section, t.labels.join(' '), (t.comments || []).map(c => c.text || c.t || '').join(' ')].join(' '), 25).sort((a, b) => a.done - b.done || (b.due || '').localeCompare(a.due || ''));
    if (hits.length) out.push('Tasks that match "' + words.join(' ') + '": ' + hits.slice(0, hits.length > 8 ? 25 : 8).map(hits.length > 8 ? lineOf : more).join('\n  ') + '.');
    if (S.projects.length && /\bprojects?|sections?\b/i.test(text) || words.length && S.projects.some(p => score(words, p.name))) S.projects.filter(p => !words.length || !S.projects.some(q => score(words, q.name)) || score(words, p.name)).slice(0, 25).forEach(p => { const l = S.tasks.filter(t => t.project === p.name), o = l.filter(t => !t.done); out.push('Project ' + p.name + ': ' + o.length + ' open, ' + (l.length - o.length) + ' done, ' + r1(o.reduce((s, t) => s + (t.mins || 0), 0) / 60) + ' hours of open work' + (p.desc ? '; description: ' + cut(p.desc, 800) : '') + (p.sections.length ? '; sections: ' + p.sections.join(', ') : '') + (o.length ? '; open: ' + o.slice(0, 15).map(lineOf).join('; ') : '') + '.'); });
    // free time on a day they ask about
    if (/\b(?:free|busy|available|gap|room|space|fit|clash|overlap)\b/i.test(text)) { const ds = Array.from({ length: when ? Math.min(14, Math.max(1, days(when.from < now ? now : when.from, when.to))) : 7 }, (_, i) => shiftDay(when && when.from > now ? when.from : now, i)); out.push('Times already taken: ' + ds.map(d => nice(d) + ': ' + (timedFor(d).filter(x => !x.done).sort((a, b) => a.start - b.start).map(x => hhmm(x.start) + '-' + (x.end >= 1440 ? '24:00' : hhmm(x.end)) + ' ' + cut((S.tasks.find(t => t.id === x.taskId) || {}).title, 40)).join(', ') || 'nothing, the whole day is free')).join('; ') + '.'); }
    return out;
  }

  // ---- notes and mail ----
  const bodyOf = n => (n.items ? n.items.map(i => (i.done ? '[x] ' : '[ ] ') + i.t).join('\n') : n.body || '');
  function notes(text) {
    const all = S.notes.filter(n => !n.trashed), out = ['Notes: ' + all.length + '. Titles: ' + all.slice().sort((a, b) => b.created - a.created).slice(0, 80).map(n => '"' + (cut(n.title, 50) || cut(bodyOf(n), 40)) + '"').join(', ') + '.'], words = terms(text);
    if (/\bshop\w*|\bstore\b|\bsupermarket\b|\bgrocer\w*/i.test(text)) all.filter(n => n.items && /shop|grocer/i.test(n.title)).forEach(n => out.push('Still to buy on the list "' + n.title + '": ' + (n.items.filter(i => !i.done).map(i => i.t).join(', ') || 'nothing') + '.'));
    const hits = best(all, words, n => n.title + ' ' + bodyOf(n), 6), newest = /\b(?:last|latest|newest|recent)\b/i.test(text) ? all.slice().sort((a, b) => b.created - a.created).slice(0, 2) : [];
    const veil = Brain.veil; let room = 9000; (hits.length ? hits : newest.length ? newest : all.length < 4 ? all : []).forEach(n => { const b = veil(bodyOf(n)).slice(0, Math.min(room, hits.length > 2 ? 3000 : 8000)); room -= b.length; if (b) out.push('Note "' + cut(n.title, 100) + '" from ' + Parse.ymd(new Date(n.created)) + (n.items ? ' (checklist, ' + n.items.filter(i => i.done).length + ' of ' + n.items.length + ' ticked)' : '') + ', whole text:\n' + b); });
    return out;
  }
  function mail(text, when) {
    const all = (S.mail || []).filter(m => m.folder !== 'trash'), inbox = all.filter(m => m.folder === 'inbox'), day = m => Parse.ymd(new Date(m.date)); if (!all.length) return ['There is no email on this device.'];
    const out = ['Inbox: ' + inbox.length + ' emails, ' + inbox.filter(m => !m.read).length + ' unread, ' + all.filter(m => m.starred).length + ' starred.']; const words = terms(text);
    if (when) { const l = all.filter(m => m.folder !== 'sent' && day(m) >= when.from && day(m) <= when.to); out.push('Received ' + when.label + ': ' + l.length + '.'); }
    const from = all.filter(m => m.folder !== 'sent' && words.length && score(words, m.from + ' ' + m.addr)); if (from.length) out.push('Emails from ' + [...new Set(from.map(m => m.from))].slice(0, 5).join(', ') + ': ' + from.length + ', newest ' + from.map(day).sort().pop() + '.');
    return out;
  }

  // which pages hold the words of a question that names no page
  function where(text) {
    const words = terms(text), T = TK(); if (!words.length) return [];
    const all = {
      plan: S.tasks.map(t => [t.title, t.desc, t.project, (t.comments || []).map(c => c.text || '').join(' ')].join(' ')).concat(S.projects.map(p => p.name + ' ' + (p.desc || ''))),
      notes: S.notes.filter(n => !n.trashed).map(n => n.title + ' ' + bodyOf(n)), mail: (S.mail || []).filter(m => m.folder !== 'trash').map(m => [m.from, m.subject, m.body].join(' ')),
      money: MD().tx.map(t => t.name + ' ' + (t.note || '')).concat(MD().items.map(i => i.name), MD().assets.map(a => a.name), MD().goals.map(g => g.name)),
      track: Object.values(T.diary || {}).flatMap(d => (d.food || []).concat(d.ex || []).map(f => f.name)).concat(T.routines.concat(T.timers, T.metrics, T.dishes || []).map(x => x.name)) };
    const sc = Object.entries(all).map(([k, l]) => [k, Math.max(0, ...l.map(b => score(words, b)))]), top = Math.max(...sc.map(x => x[1]));
    return top && top >= words.length / (/\?\s*$/.test(text) ? 2 : 4) ? sc.filter(x => x[1] === top).map(x => x[0]) : [];
  }

  // plain sums in a question ("17 percent of 340", "12 x 35 + 8"), because small models get them wrong
  function sums(text) {
    const s = String(text).toLowerCase().replace(/(\d),(\d{3})(?!\d)/g, '$1$2').replace(/(\d),(\d)/g, '$1.$2'), out = [], n = v => String(Math.round(v * 1e6) / 1e6); let m;
    if ((m = /(\d+(?:\.\d+)?)\s*(?:%|percent|per cent)\s*(?:of|from)\s*(?:€|\$|£)?\s*(\d+(?:\.\d+)?)/.exec(s))) out.push(m[1] + '% of ' + m[2] + ' = ' + n(m[1] * m[2] / 100));
    const t = s.replace(/\bplus\b/g, '+').replace(/\bminus\b/g, '-').replace(/\b(?:times|multiplied by)\b|×|(?<=\d)\s*x\s*(?=\d)/g, '*').replace(/\b(?:divided by|over)\b|÷/g, '/'), e = /\(?\d+(?:\.\d+)?\)?(?:\s*[-+*/]\s*\(?\d+(?:\.\d+)?\)?)+/.exec(t);
    if (e && !/\d{4}-\d\d-\d\d|^\d{1,2}\s*-\s*\d{1,2}$|^\d{1,2}\/\d{1,2}/.test(e[0])) {
      const k = e[0].match(/\d+(?:\.\d+)?|[-+*/()]/g); let i = 0;
      const atom = () => { if (k[i] === '(') { i++; const v = add(); i++; return v; } return +k[i++]; }, mul = () => { let v = atom(); while (k[i] === '*' || k[i] === '/') v = k[i++] === '*' ? v * atom() : v / atom(); return v; }, add = () => { let v = mul(); while (k[i] === '+' || k[i] === '-') v = k[i++] === '+' ? v + mul() : v - mul(); return v; };
      const v = add(); if (isFinite(v) && i >= k.length) out.push(e[0].trim() + ' = ' + n(v));
    }
    return out.length ? 'Worked out by the app: ' + out.join('; ') + '.' : '';
  }

  const MAKERS = { plan, notes, track, money, mail };
  // everything worked out for one question; the areas are already limited to what she may read
  function about(text, areas, before) {
    const when = span(text) || (before ? span(before) : null), words = terms(text), ask = words.length || !before ? text : before + ' ' + text;
    return areas.filter(a => MAKERS[a]).map(a => { try { const past = when && when.exact && when.from > today() && (a === 'money' || a === 'track') ? /\b(?:mon|tues|wednes|thurs|fri|satur|sun)day\b/i.test(ask) ? Object.assign({}, when, { from: shiftDay(when.from, -7), to: shiftDay(when.to, -7) }) : null : when; return MAKERS[a](ask, past).join('\n'); } catch (e) { return ''; } }).filter(Boolean).join('\n').slice(0, 20000);
  }
  return { sums, near, about, where, span, terms, score, best, more, bodyOf, nice, lineOf };
})();
