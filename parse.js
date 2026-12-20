// Turns "Call bank tomorrow p1 #Admin 20m" into task fields (Todoist-style quick add).
(function (root) {
  const pad = n => String(n).padStart(2, '0');
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const WD = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };
  const nextWeekday = (now, wd) => addDays(now, (wd - now.getDay() + 7) % 7 || 7);

  function parseQuick(text, now = new Date()) {
    const out = { title: '', due: '', time: '', repeat: null, priority: 4, project: '', labels: [], mins: null };
    let t = ' ' + text.replace(/\s+/g, ' ').trim() + ' ';
    const take = (re, fn) => { t = t.replace(re, (...a) => { fn(...a); return ' '; }); };
    const base = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const setDue = d => { if (!out.due) out.due = ymd(d); };

    take(/\s[pP]([1-4])(?=\s)/, (m, p) => { out.priority = +p; });
    take(/\s#([^\s#@]+)(?=\s)/, (m, p) => { out.project = p.replace(/_/g, ' '); });
    take(/\s@([^\s#@]+)(?=\s)/g, (m, l) => { out.labels.push(l); });
    take(/\s(?:for\s)?(\d+)h(\d+)m?(?=\s)/i, (m, h, mi) => { out.mins = +h * 60 + +mi; });
    take(/\s(?:for\s)?(\d+(?:[.,]\d+)?)\s?(h|hr|hrs|hours?|m|mins?|minutes?)(?=\s)/i, (m, n, u) => {
      const v = parseFloat(n.replace(',', '.'));
      out.mins = Math.round(/^h/i.test(u) ? v * 60 : v);
    });
    const setTime = (h, mi, ap) => {
      h = +h; mi = +mi;
      if (ap) { ap = ap.toLowerCase(); if (ap === 'pm' && h < 12) h += 12; if (ap === 'am' && h === 12) h = 0; }
      if (h < 24 && mi < 60 && !out.time) out.time = pad(h) + ':' + pad(mi);
    };
    take(/\s(?:at\s)?(\d{1,2}):(\d{2})\s?(am|pm)?(?=\s)/i, (m, h, mi, ap) => setTime(h, mi, ap));
    take(/\s(?:at\s)?(\d{1,2})\s?(am|pm)(?=\s)/i, (m, h, ap) => setTime(h, 0, ap));
    take(/\sat (\d{1,2})(?=\s)/i, (m, h) => setTime(h, 0));
    const UNIT = { day: 'day', days: 'day', week: 'week', weeks: 'week', month: 'month', months: 'month', year: 'year', years: 'year' };
    take(/\severy (\d+) ?(days?|weeks?|months?|years?)(?=\s)/i, (m, n, u) => { out.repeat = { unit: UNIT[u.toLowerCase()], n: +n }; });
    take(/\severy (?:weekdays?|workdays?)(?=\s)/i, () => { out.repeat = { unit: 'weekday', n: 1 }; });
    take(/\severy (day|week|month|year)(?=\s)/i, (m, u) => { out.repeat = { unit: u.toLowerCase(), n: 1 }; });
    take(/\severy (monday|mon|tuesday|tues|tue|wednesday|wed|thursday|thurs|thur|thu|friday|fri|saturday|sat|sunday|sun)(?=\s)/i,
      (m, w) => { out.repeat = { unit: 'week', n: 1, wd: [WD[w.slice(0, 3).toLowerCase()]] }; });
    take(/\s(daily|weekly|monthly|yearly)(?=\s)/i, (m, w) => { out.repeat = { unit: { daily: 'day', weekly: 'week', monthly: 'month', yearly: 'year' }[w.toLowerCase()], n: 1 }; });
    take(/\s(\d{4})-(\d{2})-(\d{2})(?=\s)/, (m, y, mo, d) => setDue(new Date(+y, +mo - 1, +d)));
    take(/\s(\d{1,2})\.(\d{1,2})\.?(?=\s)/, (m, d, mo) => {
      let dt = new Date(base.getFullYear(), +mo - 1, +d);
      if (dt < base) dt = new Date(base.getFullYear() + 1, +mo - 1, +d);
      setDue(dt);
    });
    take(/\stoday(?=\s)/i, () => setDue(base));
    take(/\s(tomorrow|tmrw)(?=\s)/i, () => setDue(addDays(base, 1)));
    take(/\snext week(?=\s)/i, () => setDue(nextWeekday(base, 1)));
    take(/\sin (\d+) ?(days?|d|weeks?|w)(?=\s)/i, (m, n, u) => setDue(addDays(base, +n * (/^w/i.test(u) ? 7 : 1))));
    take(/\s(monday|mon|tuesday|tues|tue|wednesday|wed|thursday|thurs|thur|thu|friday|fri|saturday|sat|sunday|sun)(?=\s)/i,
      (m, w) => setDue(nextWeekday(base, WD[w.slice(0, 3).toLowerCase()])));

    if (out.repeat && !out.due) { // a repeating task starts at its first occurrence
      const r = out.repeat;
      if (r.wd) setDue(addDays(base, (r.wd[0] - base.getDay() + 7) % 7));
      else if (r.unit === 'weekday') { let x = base; while ([0, 6].includes(x.getDay())) x = addDays(x, 1); setDue(x); }
      else setDue(base);
    }
    out.title = t.replace(/\s+/g, ' ').trim();
    return out;
  }

  // The next date a repeating task lands on after `due`.
  function nextDue(due, r) {
    const d = new Date(due + 'T00:00'), n = r.n || 1;
    const clamp = (y, m) => { const x = new Date(y, m, 1); x.setDate(Math.min(d.getDate(), new Date(y, m + 1, 0).getDate())); return ymd(x); };
    if (r.unit === 'day') return ymd(addDays(d, n));
    if (r.unit === 'weekday') { let x = addDays(d, 1); while ([0, 6].includes(x.getDay())) x = addDays(x, 1); return ymd(x); }
    if (r.unit === 'week') {
      if (r.wd && r.wd.length) for (let i = 1; i <= 7; i++) { const x = addDays(d, i); if (r.wd.includes(x.getDay())) return ymd(x); }
      return ymd(addDays(d, 7 * n));
    }
    if (r.unit === 'month') return clamp(d.getFullYear(), d.getMonth() + n);
    if (r.unit === 'year') return clamp(d.getFullYear() + n, d.getMonth());
    return due;
  }

  const api = { parseQuick, nextDue, ymd, addDays };
  if (typeof module !== 'undefined') module.exports = api; else root.Parse = api;
})(this);
