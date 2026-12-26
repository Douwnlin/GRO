// Money: reading bank statement files, sorting payments into categories, and the bank connector.
// The connector runs on your own Cloudflare account (sync-server/bank.js) and can only read.
const SHOPS = [
  ['Rent', /miete|\brent\b|hausverwaltung|wohnbau|landlord/],
  ['Utilities', /stadtwerke|n-ergie|e\.on|vattenfall|enbw|strom|abschlag|telekom|vodafone|o2\b|telefonica|1&1|rundfunk|wasser/],
  ['Food', /rewe|edeka|aldi|lidl|netto|kaufland|penny|norma|tesco|sainsbury|asda|morrisons|b[aä]ckerei|metzgerei|supermarkt/],
  ['Eating out', /restaurant|mcdonald|burger king|kfc|subway|starbucks|caf[eé]|pizza|d[oö]ner|lieferando|uber ?eats|deliveroo|nordsee|bistro|imbiss|\bbar\b/],
  ['Transport', /tankstelle|aral|shell|esso|\bjet\b|total ?energies|\bdb vertrieb|deutsche bahn|vgn|uber(?! ?eats)|bolt\b|\btfl\b|parking|parken|werkstatt|kfz/],
  ['Subscriptions', /netflix|spotify|disney|youtube|prime video|amazon prime|apple\.com|google (one|play|storage)|icloud|patreon|openai|anthropic|claude|deepseek|adobe|microsoft|playstation|xbox|steam/],
  ['Insurance', /versicherung|insurance|allianz|huk|\baok\b|barmer|debeka|ergo\b|axa\b/],
  ['Health', /apotheke|pharmacy|arzt|zahn|dental|klinik|optik|fitness|mcfit|gym\b|dm[- ]drogerie|\bdm\b|rossmann|m[uü]ller drog/],
  ['Travel', /ryanair|easyjet|lufthansa|booking\.com|airbnb|hotel|flixbus|flixtrain|airport/],
  ['Shopping', /amazon|amzn|ebay|zalando|ikea|media ?markt|saturn|decathlon|h&m|primark|otto\b|temu|shein|paypal/],
  ['Leisure', /kino|cinema|concert|eventim|ticket|museum|schwimmbad/],
  ['Debt', /darlehen|kredit|\bloan\b|klarna|tilgung|inkasso/],
  ['Savings', /sparplan|savings|trade republic|scalable|depot/],
  ['Cash', /bargeld|geldautomat|\batm\b|cash withdrawal|auszahlung/]];
const shopKey = name => String(name || '').toLowerCase().replace(/[^\p{L} &.]+/gu, ' ').split(/\s+/).filter(w => w.length > 1).slice(0, 3).join(' ');
function guessCategory(t) {
  const M = MD(), key = shopKey(t.name);
  if (M.rules[key]) return M.rules[key];
  const text = (t.name + ' ' + (t.note || '')).toLowerCase();
  if (/umbuchung|[uü]bertrag|top[- ]?up|exchanged? to|\bto (gbp|eur)\b|to pocket|\brevolut\b|\bbarclays\b/.test(text)) return 'Transfer';
  if (t.amount > 0) return 'Income';
  const hit = SHOPS.find(([, re]) => re.test(text));
  return hit ? hit[0] : 'Other';
}
function setCategory(t, cat, remember) {
  t.cat = cat;
  const key = shopKey(t.name); if (!remember || !key) return;
  MD().rules[key] = cat;
  MD().tx.forEach(x => { if (shopKey(x.name) === key && (x.amount > 0) === (t.amount > 0)) x.cat = cat; });
}
// Money that leaves one of your accounts and lands in another within 3 days is not spending.
function pairTransfers() {
  const tx = MD().tx, near = (a, b) => Math.abs(new Date(a) - new Date(b)) <= 3 * 864e5;
  const ins = tx.filter(t => t.amount > 0), taken = new Set();
  for (const o of tx.filter(t => t.amount < 0)) {
    const i = ins.find(i => !taken.has(i.id) && i.acc !== o.acc && i.currency === o.currency && Math.abs(i.amount + o.amount) < 0.005 && near(i.date, o.date));
    if (i) { taken.add(i.id); for (const t of [i, o]) if (!MD().rules[shopKey(t.name)]) t.cat = 'Transfer'; }
  }
}
// Adds only what is not there yet. The same payment may come from a file and from the bank with a different name.
function addPayments(acc, list, src) {
  const M = MD(), mine = M.tx.filter(t => t.acc === acc.id), used = new Set(); let added = 0;
  const same = (t, n) => (n.ref && t.ref === n.ref) || (t.date === n.date && Math.abs(t.amount - n.amount) < 0.005 && (t.src !== src || shopKey(t.name) === shopKey(n.name)));
  for (const n of list) {
    const old = mine.find(t => !used.has(t.id) && same(t, n));
    if (old) { used.add(old.id); continue; }
    const t = { id: uid(), acc: acc.id, date: n.date, amount: n.amount, currency: n.currency || acc.currency, name: n.name.slice(0, 80), note: (n.note || '').slice(0, 140), src };
    if (n.ref) t.ref = n.ref;
    t.cat = guessCategory(t); M.tx.push(t); added++;
  }
  pairTransfers();
  return added;
}

// ---- statement files (CSV from Sparkasse, Revolut and most banks) ----
function csvRows(text) {
  const first = text.slice(0, 2000).split(/\r?\n/)[0] || '';
  const sep = [';', '\t', ','].sort((a, b) => first.split(b).length - first.split(a).length)[0];
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true;
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}
function csvDate(v) {
  v = String(v || '').trim(); let m;
  if ((m = v.match(/^(\d{4})-(\d\d)-(\d\d)/))) return `${m[1]}-${m[2]}-${m[3]}`;
  if ((m = v.match(/^(\d{1,2})[./](\d{1,2})[./](\d{2}|\d{4})$/))) return `${m[3].length === 2 ? '20' + m[3] : m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return '';
}
function csvNumber(v) {
  let s = String(v || '').replace(/[^\d,.+-]/g, ''); if (!/\d/.test(s)) return NaN;
  s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  return s.endsWith('-') ? -parseFloat(s) : parseFloat(s);
}
function readStatement(text) {
  const rows = csvRows(text.replace(/^\uFEFF/, ''));
  const at = (head, ...tries) => { for (const re of tries) { const i = head.findIndex(h => re.test(h)); if (i >= 0) return i; } return -1; };
  for (let h = 0; h < Math.min(rows.length, 15); h++) {
    const head = rows[h].map(x => x.trim().toLowerCase());
    const date = at(head, /^buchungstag$/, /^buchungsdatum$|^buchung$/, /^completed date$/, /^date$|^datum$|^transaction date$/, /^started date$|^valutadatum$|^wertstellung$/);
    const amount = at(head, /^betrag/, /^amount/, /^umsatz$/);
    if (date < 0 || amount < 0) continue;
    const name = at(head, /beg[uü]nstigter|zahlungspflichtige|zahlungsbeteiligter|auftraggeber/, /^description$|^payee$|^merchant$|^name$|^counter ?party/, /empf[aä]nger/, /^memo$|^buchungstext$/);
    const note = at(head, /verwendungszweck/, /^reference$|^subcategory$/, /^buchungstext$/);
    const fee = at(head, /^fee$/), cur = at(head, /^waehrung$|^währung$|^currency$/), state = at(head, /^state$|^status$|^info$/), bal = at(head, /^balance$/);
    const out = [], balances = {};
    for (const r of rows.slice(h + 1)) {
      const d = csvDate(r[date]), v = csvNumber(r[amount]);
      if (!d || !isFinite(v)) continue;
      if (state >= 0 && /pending|reverted|declined|failed|vorgemerkt/i.test(r[state] || '')) continue;
      const amt = Math.round((v - (fee >= 0 ? Math.abs(csvNumber(r[fee]) || 0) : 0)) * 100) / 100;
      if (!amt) continue;
      const n = (name >= 0 && r[name].trim()) || (note >= 0 && r[note].trim()) || 'Payment';
      const currency = cur >= 0 ? (r[cur] || '').trim().toUpperCase() : '';
      out.push({ date: d, amount: amt, currency, name: n, note: note >= 0 ? r[note].trim() : '' });
      if (bal >= 0 && isFinite(csvNumber(r[bal]))) { const k = currency || '*'; if (!balances[k] || d >= balances[k].date) balances[k] = { date: d, value: csvNumber(r[bal]) }; }
    }
    return { list: out, balances };
  }
  return null;
}
function importDialog(acc) {
  const input = el('input', { type: 'file', accept: '.csv,text/csv,text/plain' });
  input.onchange = async () => {
    const f = input.files[0]; if (!f) return;
    if (f.size > 4e6) return toast('That file is too large. Export a shorter period.');
    const bytes = await f.arrayBuffer(); let text;
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch (e) { text = new TextDecoder('windows-1252').decode(bytes); }
    const found = readStatement(text);
    if (!found || !found.list.length) return toast('No payments found in this file. Export it as CSV from your bank.');
    // Revolut files can hold several currencies: each account takes its own.
    const list = found.list.filter(x => !x.currency || x.currency === acc.currency), other = found.list.length - list.length;
    const added = addPayments(acc, list, 'file');
    const b = found.balances[acc.currency] || found.balances['*']; if (b) acc.balance = b.value;
    mdone(); fxLoad();
    toast(`${added} new payments.` + (other ? ` ${other} in another currency were left out.` : ''));
  };
  input.click();
}

// ---- Anna sorts what the shop list did not know ----
async function annaSort() {
  if (!Brain.ready()) return toast('Connect a model in Anna settings first.');
  const names = [...new Set(MD().tx.filter(t => t.amount < 0 && (t.cat || 'Other') === 'Other').map(t => t.name))].slice(0, 80);
  if (!names.length) return;
  toast('Anna is sorting…');
  try {
    const got = await Brain.categorise(names, CATS); let n = 0;
    for (const [i, cat] of Object.entries(got)) {
      const name = names[+i - 1]; if (!name || !CATS.includes(cat) || cat === 'Other') continue;
      const t = MD().tx.find(t => t.name === name && t.amount < 0); if (t) { setCategory(t, cat, true); n++; }
    }
    mdone(); toast(`Anna sorted ${n} shops.`);
  } catch (e) { toast('Anna could not sort them: ' + e.message); }
}

// ---- the connector. Its address and password are kept on this device only. ----
const BANK_URL = 'https://gro-sync.douwnlin2004.workers.dev';
async function bankCall(path, body, method) {
  const c = S.money.bank; if (!c) throw new Error('Set up the bank connection first.');
  let r;
  try { r = await fetch(c.url.replace(/\/+$/, '') + '/bank' + path, { method: method || (body ? 'POST' : 'GET'), headers: { authorization: 'Bearer ' + c.pass, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined, credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer' }); }
  catch (e) { throw new Error('Cannot reach the connector.'); }
  let j = {}; try { j = await r.json(); } catch (e) {}
  if (!r.ok) throw new Error(r.status === 401 ? 'The connector password is wrong.' : j.error || 'The connector answered ' + r.status + '.');
  return j;
}
function bankDialog(acc) {
  modal(close => {
    const c = S.money.bank || { url: BANK_URL, pass: '' };
    const url = el('input', { value: c.url, spellcheck: false }), pass = el('input', { type: 'password', value: c.pass, autocomplete: 'new-password' });
    const list = el('div', { class: 'mbanks' }), msg = el('p', { class: 'hint', 'data-user': '' });
    const fail = e => { msg.textContent = e.message; };
    const keep = () => { S.money.bank = { url: url.value.trim(), pass: pass.value.trim() }; save(); };
    const link = x => { acc.link = x.uid; acc.until = x.until; close(); mdone(); bankRefresh(acc); };
    const show = async () => {
      keep(); msg.textContent = '…';
      try {
        const mine = (await bankCall('/accounts')).accounts.filter(x => !x.currency || x.currency === acc.currency);
        const banks = (await bankCall('/banks?country=DE&q=' + encodeURIComponent(acc.name.split(' ')[0]))).banks;
        msg.textContent = '';
        fill(list, mine.map(x => el('button', { class: 'primary', 'data-user': '', onclick: () => link(x) }, `${x.bank} ${x.name || ''} ${x.tail ? '··' + x.tail : ''}`)),
          banks.length ? el('p', { class: 'hint' }, 'Approve access on your bank’s own page:') : el('p', { class: 'hint' }, 'No bank with this account name. Rename the account to Sparkasse or Revolut.'),
          banks.map(b => el('button', { 'data-user': '', onclick: async () => {
            const tab = window.open('', '_blank');
            try { const to = (await bankCall('/auth', { name: b.name, country: 'DE' })).url; if (!/^https:\/\//.test(to)) throw new Error('Unexpected address from the connector.'); if (tab) { tab.opener = null; tab.location = to; } else window.open(to, '_blank', 'noopener'); msg.textContent = 'When your bank says it is done, come back and press Show accounts.'; }
            catch (e) { if (tab) tab.close(); fail(e); }
          } }, b.name)));
      } catch (e) { fill(list); fail(e); }
    };
    return el('div', { class: 'dlg-body' }, el('h2', {}, 'Connect bank'), el('p', { class: 'hint' }, 'Read-only. GRO can see balances and payments, never move money.'),
      el('label', {}, 'Connector address', url), el('label', {}, 'Connector password', pass), msg, list,
      el('div', { class: 'dlg-actions' }, el('span', { class: 'grow' }), el('button', { onclick: close }, 'Cancel'), el('button', { class: 'primary', onclick: show }, 'Show accounts')));
  });
}
async function bankRefresh(acc) {
  if (!S.money.bank) return bankDialog(acc);
  toast('Fetching from your bank…');
  try {
    const last = MD().tx.filter(t => t.acc === acc.id && t.src === 'bank').reduce((d, t) => (t.date > d ? t.date : d), '');
    const j = await bankCall('/data?uid=' + encodeURIComponent(acc.link) + '&from=' + (last ? plus_(last, -7) : plus_(today(), -89)));
    const added = addPayments(acc, j.transactions, 'bank');
    if (typeof j.balance === 'number') acc.balance = j.balance;
    mdone(); fxLoad(); toast(`${added} new payments.`);
  } catch (e) { toast(e.message); }
}
