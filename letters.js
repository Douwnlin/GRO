// Finds the email somebody means, for a local model: by topic, by sender (also when speech recognition got the name wrong),
// or "the latest client email". Looks in GRO first and, while the Gmail sign-in lasts, in all of Gmail.
const Letters = (() => {
  // words that ask for an email but do not say which one
  const NOISE = new Set(('email emails mail mails message messages their theirs his her hers its our ours your yours them those these some grab fetch take load now first quickly inbox folder latest newest recent last new other another client clients customer customers one ones called named name subject titled should think thought believe right correct sure maybe probably mean meant mark um uh hmm well yes yeah okay check checked look looks looking search pull bring organise organize organised organized plan plans planning project break breakdown down into work works task tasks answer reply respond need needs unread read important urgent waiting open show find again that this please anna hey received got sent send wrote write written summarise summarize summary tell what who whom whose just still today yesterday week '
    + 'kunde kunden nachricht neueste letzte von über').split(' '));
  const WORK = /\b(?:job|jobs|quote|quotation|offer|estimate|paint\w*|decorat\w*|wall\w*|rooms?|flat|apartment|house|kitchen|bathroom|hallway|garage|roof|floor\w*|tiles?|tiling|plaster\w*|renovat\w*|repair\w*|install\w*|sqm|m2|m²|square met\w*|come (?:by|over|round)|have a look|site visit|appointment|how much would|when could you|could you (?:start|do|come)|auftrag|angebot|kostenvoranschlag|streich\w*|wohnung|haus|zimmer|wände?|küche|bad|renovier\w*|termin)\b/gi;
  const ROBOT = /no-?_?reply|do-?not-?reply|notifications?@|newsletter|mailer|bounce|marketing@|news@|updates?@|noreply|alerts?@|security@|billing@|account(?:s)?@/i;
  const words = t => Facts.terms(t).filter(w => !NOISE.has(w));
  // speech recognition gets names wrong: how alike two of them are, 0 to 1
  function alike(a, b) {
    const flat = x => x.toLowerCase().normalize('NFD').replace(/[^\p{L}]/gu, '').replace(/ph/g, 'f').replace(/[ck]+/g, 'k').replace(/w/g, 'v').replace(/z/g, 's'), x = flat(a), y = flat(b);
    if (x.length < 4 || y.length < 4 || x[0] !== y[0]) return 0;
    let row = Array.from({ length: y.length + 1 }, (_, n) => n);
    for (let n = 1; n <= x.length; n++) { const next = [n]; for (let k = 1; k <= y.length; k++) next.push(Math.min(row[k] + 1, next[k - 1] + 1, row[k - 1] + (x[n - 1] === y[k - 1] ? 0 : 1))); row = next; }
    return 1 - row[y.length] / Math.max(x.length, y.length);
  }
  const all = () => (S.mail || []).filter(m => m.folder !== 'sent' || (S.gmailAddress && m.addr.toLowerCase() === S.gmailAddress.toLowerCase() && String(m.to).toLowerCase().includes(S.gmailAddress.toLowerCase()))).sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const text = m => [m.subject, m.from, m.addr, Gmail.bodyOf(m)].join(' ');
  const work = m => new Set(((m.subject + ' ' + m.subject + ' ' + Gmail.bodyOf(m)).match(WORK) || []).map(x => x.toLowerCase())).size;
  // how much an email looks like it comes from a person who wants work done
  function client(m) { const brand = Facts.score(Facts.terms(m.from), String(m.addr).split('@')[1] ? m.addr.split('@')[1].split('.').join(' ') : '') > 0; return Math.min(3, work(m)) - (ROBOT.test(m.addr) ? 4 : 0) - (brand && !work(m) ? 1 : 0); }
  function rank(list, terms) {
    const common = terms.map(t => list.filter(m => Facts.score([t], text(m))).length);   // a word that stands in every email says little
    return list.map(m => {
      let s = 0, hit = 0, head = 0;
      terms.forEach((t, i) => { const w = 1 / (1 + Math.log2(1 + common[i])) + 0.4, h = Facts.score([t], m.subject + ' ' + m.from + ' ' + String(m.addr).split('@')[0]); if (h) { s += 3 * w; hit++; head++; } else if (Facts.score([t], Gmail.bodyOf(m))) { s += w; hit++; }
        else if (t.length > 4) { const best = Math.max(0, ...String(m.from).split(/\s+/).map(n => alike(t, n))); if (best >= 0.6) { s += 2 * best; hit++; head++; } } });
      return { m, s: s - (m.folder === 'trash' ? 0.5 : 0) - (ROBOT.test(m.addr) ? 0.3 : 0), hit, head };
    }).filter(x => x.hit && (x.head || x.hit >= Math.ceil(terms.length / 2))).sort((a, b) => b.s - a.s || String(b.m.date).localeCompare(String(a.m.date)));
  }
  const soon = (p, ms) => Promise.race([p, new Promise(r => setTimeout(r, ms))]).catch(() => null);
  // {hits, terms, mode, online}: the best first
  async function find(said, more) {
    if (Gmail.fresh && !Gmail.fresh()) await soon(Gmail.refresh(), 9000);
    let terms = words(said), online = !!(await soon(Gmail.ready(), 8000)); const asksClient = /\b(?:client|customer|kunde\w*)\b/i.test(said);
    // no answer from Gmail is not the same as no such email
    const ask = async (t, rest) => { const got = await soon(Gmail.search(t, rest), 9000); if (!got) { online = false; } return got || []; };
    const go = async t => {
      let r = rank(all(), t);
      if (online && !(r[0] && r[0].head)) { const got = await ask(t); if (got.length) { const again = rank(all(), t); r = again.length ? again : all().filter(m => got.includes(m.gid)).map(m => ({ m, s: 1, hit: 1, head: 0 })); } }   // Gmail also searches the whole text
      if (!r.length && online && t.some(w => w.length > 4)) { await ask([], 'newer_than:120d -category:promotions -category:social'); r = rank(all(), t); }   // a name that was heard wrong
      return r;
    };
    if (terms.length) {
      let r = await go(terms); if (!r.length && more && more.length) { const both = [...new Set(more.concat(terms))]; r = await go(both); if (r.length) terms = both; }
      if (r.length || !asksClient) return { hits: r.map(x => x.m), sure: r.length > 0 && (r.length === 1 || r[0].s > r[1].s * 1.25), terms, mode: 'topic', online };
    } else if (more && more.length) { const r = await go(more); return { hits: r.map(x => x.m), sure: r.length === 1, terms: more, mode: 'topic', online }; }
    if (asksClient) {
      const pick = () => all().filter(m => m.folder !== 'trash').map(m => [client(m), m]).filter(x => x[0] > 0).map(x => x[1]);   // newest first
      let r = pick(); if (!r.length && online) { await ask(['job', 'quote', 'offer', 'estimate', 'paint', 'renovation', 'angebot', 'auftrag'], 'newer_than:90d -category:promotions -category:social'); r = pick(); }
      return { hits: r, sure: r.length > 0, terms, mode: 'client', online };
    }
    return { hits: all().filter(m => m.folder === 'inbox'), sure: false, terms, mode: 'newest', online };
  }
  // the honest answer when there is no such email, and what would help
  function nothing(r) {
    const list = all().filter(m => m.folder !== 'trash'), people = list.filter(m => !ROBOT.test(m.addr)).slice(0, 3), linked = Gmail.linked(), out = [];
    out.push(r.mode === 'client' ? trString('I found no email that looks like it is from a client.') : trString('I found no email about') + ' “' + r.terms.join(' ') + '”.');
    out.push(trString(r.online ? 'I looked in GRO and in all of Gmail.' : 'I looked in the emails that are loaded in GRO') + (r.online ? '' : ' (' + list.length + (list.length ? ', ' + trString('newest from') + ' ' + new Date(list[0].date).toLocaleDateString(LC(), { day: 'numeric', month: 'long' }) : '') + ').'));
    out.push(trString(linked && !Gmail.live() ? 'Your Gmail sign-in has run out, so I cannot see newer or older ones. Open Mail and press Reconnect, then ask me again.' : linked && !r.online ? 'Gmail did not answer just now, so there may be more. Please try again.' : 'Who is it from, or which word is in the subject?'));
    if (people.length && (r.online || !linked)) out.push(trString('The newest are:') + ' ' + people.map(m => m.from + ' (' + m.subject.slice(0, 60) + ')').join(', ') + '.');
    return out.join(' ');
  }
  return { find, nothing, words, client, alike, rank };
})();
