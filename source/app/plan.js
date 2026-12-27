// Anna's draft plans: a job broken into tasks that the person edits and confirms. Nothing is created until they press Create.
// Also the optional "Hey Anna" trigger.
// What the person has told Anna about a job, read out of ordinary conversation. People answer in fragments, several answers
// at once, out of order, with corrections later. The app keeps the result itself, so a small model does not have to.
const Job = (() => {
  const EN = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
  const DE = ['eins', 'zwei', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun', 'zehn', 'elf', 'zwölf'];
  const N = '(\\d{1,3}(?:[.,]\\d+)?|' + EN.concat(DE).join('|') + ')', RANGE = N + '(?:\\s*(?:-|–|to|or|bis|oder)\\s*' + N + ')?';
  const H = '(?:hours?|hrs?|h|std\\.?|stunden?)';
  const rx = (s, f = 'i') => new RegExp(s, f);
  const number = w => { const s = String(w || '').toLowerCase(), i = Math.max(EN.indexOf(s), DE.indexOf(s)); return i >= 0 ? i + 1 : Number(s.replace(',', '.')) || 0; };
  const dayLength = n => (n >= 1 && n <= 16 ? n : 0);

  // ---- hours in a work day ----
  const DAY = [rx('\\b' + RANGE + '[\\s-]*' + H + '[\\s-]*(?:(?:clean|full|net|solid|of)[\\s-]+)*(?:(?:work(?:ing)?|arbeits)[\\s-]*)?(?:days?|tage?)\\b'),
    rx('\\b' + RANGE + '\\s*(?:clean |net |solid )?' + H + '\\s*(?:of work\\s*)?(?:max\\.?\\s*)?(?:a|per|each|every|pro|am|je|/)\\s*(?:work(?:ing)?\\s*)?(?:day|tag)\\b'),
    rx('\\b(?:day|tag)s?\\b[^.,;\\n\\d]{0,20}\\b(?:is|are|of|ist|hat|sind)\\s+(?:about |around |etwa )?' + RANGE + '\\s*' + H + '\\b')];
  // "seven hours of work"; a few hours of work are a task, not a day
  const WORKED = rx('\\b' + N + '[\\s-]*' + H + '\\s*(?:of |clean |net )*(?:work(?:ing)?|arbeit)\\b(?!\\s*(?:on|for|left|an|für))');
  // "from 8 to 4", "8am - 4pm", "8:00 bis 16:30"
  const CLOCKS = /\b(?:(from|between|von|work|working|arbeite)\s+)?(\d{1,2})(?::([0-5]\d))?\s*(am|pm|uhr)?\s*(?:-|–|to|until|till|and|bis|und)\s*(\d{1,2})(?::([0-5]\d))?\s*(am|pm|uhr)?\b(?!\s*(?:m2|m²|sqm|qm|square|quadrat|h\b|hours?|hrs?|stunden?|people|days?|tage?|coats?|\d|\.|%))/gi;
  // spoken times: "between eight and five", "eight in the morning till five in the afternoon"
  const digits = s => String(s).replace(rx('\\b(' + EN.concat(DE).join('|') + ')\\b(?!\\s+(?:of|by) )', 'gi'), w => String(number(w))).replace(/\b(half|quarter) (past|to) (\d{1,2})\b/gi, (m, q, d, h) => (/to/i.test(d) ? (h - 1 || 12) + ':' + (/half/i.test(q) ? '30' : '45') : h + ':' + (/half/i.test(q) ? '30' : '15'))).replace(/\b(\d{1,2})(:[0-5]\d)?\s*o'?\s?clock\b/gi, '$1$2').replace(/\b(\d{1,2})(:[0-5]\d)?\s+(?:in the|this) morning\b/gi, '$1$2 am').replace(/\b(\d{1,2})(:[0-5]\d)?\s+(?:in the (?:afternoon|evening)|at night)\b/gi, '$1$2 pm');
  function clockSpan(s) {
    s = digits(s); let m; CLOCKS.lastIndex = 0;
    while ((m = CLOCKS.exec(s))) {
      // "8 to 4" can only be a time of day; "8 to 10" needs a sign that it is one
      if (!m[1] && !m[3] && !m[4] && !m[6] && !m[7] && !(+m[2] >= 5 && +m[2] <= 11 && +m[5] >= 1 && +m[5] <= 6 && +m[5] < +m[2] - 1)) continue;
      let a = +m[2] + (+m[3] || 0) / 60, b = +m[5] + (+m[6] || 0) / 60;
      if (/pm/i.test(m[7]) && b < 12) b += 12; if (/pm/i.test(m[4]) && a < 12) a += 12;
      if (b <= a) b += 12;
      if (a < 24 && b <= 24 && b - a >= 2 && b - a <= 16) return Math.round((b - a) * 4) / 4;
    }
    return 0;
  }
  // the way there and back is not work: { each: minutes one way }
  const GOING = '(?:driv\\w*|drive|travel\\w*|commut\\w*|fahr\\w*|anfahrt)';
  const DRIVE = rx('(half an hour|(?:an |one )?hour and a half|an hour|eine halbe stunde|' + N + '\\s*(minutes?|mins?|minuten|' + H + '))(?:\'s)?\\s*(?:of |for |zum )?' + GOING + '|' + GOING + '[^.,;\\n\\d]{0,20}(?:is|takes|of|dauert|ist)\\s+(half an hour|an hour|' + N + '\\s*(minutes?|mins?|minuten|' + H + '))');
  function findDrive(s) {
    const m = DRIVE.exec(s); if (!m) return 0; const w = (m[1] || m[4]).toLowerCase(), n = number(m[2] || m[5]), unit = m[3] || m[6] || '';
    const mins = /half an|halbe/.test(w) ? 30 : /and a half/.test(w) ? 90 : /^an hour/.test(w) ? 60 : /^m/i.test(unit) ? n : n * 60, near = s.slice(m.index, m.index + m[0].length + 45);
    const one = /there and back|both ways|round trip|in total|altogether|hin und zurück|insgesamt/i.test(near) && !/each way|before and after|before at and after/i.test(near) ? mins / 2 : mins;
    return one >= 5 && one <= 240 ? Math.round(one / 5) * 5 : 0;
  }
  const findHours = s => { s = s.replace(DRIVE, ' '); const work = WORKED.exec(s); if (work && number(work[1]) >= 4 && dayLength(number(work[1]))) return number(work[1]); for (const r of DAY) { const m = r.exec(s); if (m && dayLength(number(m[1]))) return number(m[1]); } return clockSpan(s); };

  // ---- when the work day starts: "start at 8", "8 to 4", "ab 7:30" ----
  const clockOf = (h, m, ap) => { h = +h; if (/pm/i.test(ap || '') && h < 12) h += 12; else if (!ap && h >= 1 && h <= 4) h += 12; return h < 24 ? String(h).padStart(2, '0') + ':' + (m || '00') : ''; };
  function findFrom(s) {
    s = digits(s); let m; CLOCKS.lastIndex = 0;
    for (m of [...s.matchAll(CLOCKS)]) if (clockSpan(m[0])) return clockOf(m[2], m[3], m[4] || (/^am$/i.test(m[7] || '') ? 'am' : ''));
    m = /\b(?:(?:start\w*|begin\w*|beginn\w*|anfang\w*|fang\w*)(?: work\w*| the day| jeden tag| each day| every day)?(?: usually| normally| always)?\s+(?:at |from |um |ab |around |about |gegen )?|\b(?:from|ab)\s+)(\d{1,2})(?::([0-5]\d))?\s*(am|pm|uhr|o'?clock)?(?![\d.:]*\d|(?:st|nd|rd|th)\b|\.?\s*(?:of\s+)?(?:jan|feb|mar|mär|apr|may|mai|jun|jul|aug|sep|oct|okt|nov|dec|dez|hours?|h\b|stunden|days?|tage|m2|m²|sqm))/i.exec(s);
    return m ? clockOf(m[1], m[2], /uhr|clock/i.test(m[3] || '') ? '' : m[3]) : '';
  }

  // the hours a client gives for the work: "work is possible Monday to Friday between 08:00 and 17:00"; not when to ring them
  function mailTimes(s) {
    for (const l of String(s || '').split(/\n+|(?<=[.!?])\s+(?=\p{Lu})/u)) {
      if (!/\b(?:work\w*|access|possible|on site|paint\w*|come|available|at home|arbeit\w*|zugang|möglich|vor ort)\b/i.test(l) || /\b(?:call|phone|ring|reach me|tel|anruf\w*|erreich\w*|telefon\w*)\b/i.test(l)) continue;
      const h = clockSpan(l); if (h) { const w = findWeekends(l); return Object.assign({ from: findFrom(l), hours: h }, w === false ? { weekends: false } : {}); }
    }
    return {};
  }
  // "filling cracks will be included in prep work": [what, into what]
  const FOLD = /((?:[\p{L}'-]+\s+){1,6}?)(?:(?:will|should|can|could|is|are|to|would)\s+)?(?:also\s+)?(?:be\s+)?(?:included|include it|part|combined|done together|counted)\s+(?:in|into|of|with|under|as)\s+(?:the\s+|that\s+|my\s+)?((?:[\p{L}-]+\s?){1,3})/giu;
  const folds = s => [...String(s).matchAll(FOLD)].map(m => [m[1].split(/\b(?:and|then|also|but|that|so|per|und|dann)\b/i).filter(x => /\p{L}{3}/u.test(x)).pop() || '', m[2]].map(x => Facts.terms(x).filter(w => !/^(?:work|works|task|tasks|stage|day|then|not|no|job|time|thing)$/.test(w)))).filter((p, i, a) => p[0].length && p[1].length);

  // ---- weekends ----
  const W = '(?:weekends?|saturdays?|sundays?|wochenenden?|samstags?|sonntags?)', SAME = '[^.,;!?\\n]';
  const FINE = '(?:too|also|ok(?:ay)?|fine|included|yes|possible|good|as well|no problem|not a problem|auch|ja|gut|möglich)\\b';
  const YES1 = rx("\\b(?:don'?t mind|no problem|not a problem|happy to|kein problem)\\b" + SAME + '{0,30}\\b' + W + '\\b|\\b' + W + '\\s+(?:are|is|would be|sind|ist|gehen)\\s+' + FINE + '|\\bweek ?days and weekends\\b|\\b(?:7|seven|sieben) (?:days|tage)\\b');
  const NO = rx("\\b(?:no|not|without|never|except|exclud\\w+|skip|avoid|don'?t|dont|won'?t|can'?t|kein\\w*|ohne|nicht|nie)\\b" + SAME + '{0,30}\\b' + W + '\\b|\\b' + W + "\\s+(?:(?:are|is|sind|ist)\\s+)?(?:off|free|excluded|out|no|nope|nein|frei|not\\b|nicht\\b)|\\b(?:only|just|nur)\\s+(?:on\\s+)?(?:week ?days|werktags?)\\b|\\bweek ?days only\\b|\\bmon(?:day|tag)?s?\\s*(?:-|–|to|till|until|through|bis)\\s*fr|\\b(?:5|five|fünf) (?:days|tage) (?:a|per|die|pro)\\b");
  const YES2 = rx('\\b' + W + '\\s+' + FINE + '|\\b(?:with|includ\\w+|also|even|plus|on|do|work(?:ing)?|mit|inklusive|auch|am)\\s+(?:the |on |my |some )?' + W + '\\b');
  const findWeekends = s => (YES1.test(s) ? true : NO.test(s) ? false : YES2.test(s) ? true : null);

  // ---- people ----
  const ALONE = /\b(?:just|only) (?:me|myself|i)\b|\bme only\b|\bby myself\b|\bon my own\b|\balone\b|\bsolo\b|\bone[- ]man\b|\bnur ich\b|\ballein(?:e)?\b|\bich selbst\b/i;
  const MATE = 'colleagues?|friends?|mates?|helpers?|brothers?|partners?|workers?|others?|guys?|kollegen?|kollegin|helfer|freunde?|bruder';
  function findPeople(s) {
    let m = rx('\\bme (?:and|plus|\\+|with) (?:' + N + '|an?|my|another)\\b|\\bich und (?:' + N + '|eine?n?|mein\\w*)\\b').exec(s); if (m) return 1 + (number(m[1] || m[2]) || 1);
    m = rx('\\bwith (?:' + N + '|an?|my|another)\\s+(?:' + MATE + ')\\b').exec(s); if (m) return 1 + (number(m[1]) || 1);
    m = rx('\\b' + N + '\\s*(helpers?|helfer)\\b').exec(s); if (m) return 1 + Math.round(number(m[1]));
    if (ALONE.test(s)) return 1;
    m = rx('\\b' + N + '\\s*(?:people|persons?|workers?|guys|painters?|men|man|of us|leute|personen?|mann|maler)\\b').exec(s) || rx("\\bwe(?:'re| are)\\s+" + N + '\\b|\\bwir sind (?:zu )?' + N + '\\b').exec(s);
    const n = m ? Math.round(number(m[1] || m[2])) : 0; return n >= 1 && n <= 50 ? n : 0;
  }

  // ---- how fast the work goes, and sizes ----
  const AREA = '(?:m2|m²|m\\^2|sqm|qm|sq\\.? ?m(?:et(?:er|re)s?)?|square ?met(?:er|re)s?|quadratmetern?)';
  const findRate = s => { const m = rx('\\b' + RANGE.replace('|oder', '|oder|and|und') + '\\s*' + AREA + '\\s*(?:/|per|an?|each|every|pro|in der|die)\\s*(?:hour|hr|h\\b|std|stunde)').exec(s); return m ? number(m[1]) + (m[2] ? '–' + number(m[2]) : '') + ' m²/h' : ''; };
  const findSizes = s => [...new Set([...String(s).matchAll(rx('\\b\\d+(?:[.,]\\d+)?\\s*' + AREA + '(?!\\s*(?:/|per|an?|pro)\\s*h)', 'gi'))].map(m => m[0].replace(/\s+/g, ' ')))].slice(0, 6);

  // kinds of work that were counted ("four doors") but got no task of their own
  const PARTS = ['wall', 'ceiling', 'door', 'window', 'floor', 'skirting', 'radiator', 'fence', 'roof', 'stair', 'cabinet', 'shelf', 'lamp'];
  function apart(tasks, source) {
    const has = (t, p) => new RegExp('\\b' + p, 'i').test(String((t && t.title) || ''));
    return PARTS.filter(p => rx('\\b' + N + '\\s+(?:[a-z-]+\\s+){0,2}' + p + '(?:s|ings?)?\\b').test(source)).filter(p => !(tasks || []).some(t => has(t, p) && !PARTS.some(q => q !== p && has(t, q)))).map(p => p + 's');
  }

  // ---- dates ----
  const MONTH = [/^jan/, /^feb/, /^(mar|mär|mrz)/, /^apr/, /^(may|mai)$/, /^jun/, /^jul/, /^aug/, /^sep/, /^(oct|okt)/, /^nov/, /^(dec|dez)/];
  const month = w => MONTH.findIndex(r => r.test(String(w).toLowerCase()));
  const WD = [/^(sun|sonn)/, /^(mon)/, /^(tue|dien)/, /^(wed|mitt)/, /^(thu|donn)/, /^(fri|frei)/, /^(sat|sams)/];
  // the first date in a piece of text, counted from "base"; bare allows a day on its own ("the 15th", "15.")
  function dateIn(s, base, bare) {
    const from = new Date((base || today()) + 'T00:00'), hits = [], last = (y, m) => new Date(y, m + 1, 0).getDate();
    const put = (i, y, m, d) => { let year = y ? (y < 100 ? 2000 + y : y) : from.getFullYear(); if (!y && new Date(year, m, d) < from) year++; const x = new Date(year, m, d); if (x.getMonth() === m && x.getDate() === d) hits.push([i, Parse.ymd(x)]); };
    const near = (i, n) => hits.push([i, Parse.ymd(Parse.addDays(from, n))]);
    let m;
    if ((m = /\b(\d{4})-(\d\d)-(\d\d)\b/.exec(s))) put(m.index, +m[1], m[2] - 1, +m[3]);
    if ((m = /\b(\d{1,2})\.\s?(\d{1,2})\.(?:\s?(\d{4}|\d\d)\b)?/.exec(s))) put(m.index, +m[3] || 0, m[2] - 1, +m[1]);
    if ((m = /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d\d))?\b/.exec(s))) +m[2] > 12 ? put(m.index, +m[3] || 0, m[1] - 1, +m[2]) : put(m.index, +m[3] || 0, m[2] - 1, +m[1]);
    for (const x of s.matchAll(/\b(\d{1,2})(?:st|nd|rd|th|\.)?\s*(?:of\s+|day of\s+)?(\p{L}{3,9})\b\.?,?\s*(\d{4})?/giu)) if (month(x[2]) >= 0) { put(x.index, +x[3] || 0, month(x[2]), +x[1]); break; }
    for (const x of s.matchAll(/(?<!\p{L})(\p{L}{3,9})\s+(?:the\s+)?(\d{1,2})(?:st|nd|rd|th)?\b(?!\s*(?:m2|m²|sqm|hours?|h\b))(?:,?\s*(\d{4}))?/giu)) if (month(x[1]) >= 0) { put(x.index, +x[3] || 0, month(x[1]), +x[2]); break; }
    if ((m = /\b(end|middle|mid|start|beginning|ende|mitte|anfang)[\s-]+(?:of |von )?(?:the |des |this |next )?(\p{L}+)/iu.exec(s))) {
      const mo = month(m[2]), own = /^month|^monats?/i.test(m[2]), k = mo >= 0 ? mo : from.getMonth(), y = from.getFullYear() + (mo >= 0 && mo < from.getMonth() ? 1 : 0);
      if (mo >= 0 || own) put(m.index, y, k, /^e/i.test(m[1]) ? last(y, k) : /^m/i.test(m[1]) ? 15 : 1);
    }
    if ((m = rx('\\bin (?:about |etwa )?(?:' + N + '|an?|einer?) (days?|weeks?|tagen?|wochen?)\\b').exec(s))) near(m.index, (number(m[1]) || 1) * (/^w/i.test(m[2]) ? 7 : 1));
    if ((m = /\b(?:tomorrow|morgen)\b/i.exec(s))) near(m.index, 1);
    if ((m = /\b(next |nächste[nr]? |kommende[nr]? )?(sunday|monday|tuesday|wednesday|thursday|friday|saturday|sonntag|montag|dienstag|mittwoch|donnerstag|freitag|samstag)\b/i.exec(s))) near(m.index, (WD.findIndex(r => r.test(m[2].toLowerCase())) - from.getDay() + 7) % 7 || 7);
    if (!hits.length && bare && (m = /\b(?:the |am |zum )?(\d{1,2})(?:st|nd|rd|th|ten|\.(?!\d))(?![\p{L}\d])/iu.exec(s)) && +m[1] >= 1 && +m[1] <= 31) { const y = from.getFullYear(), k = from.getMonth(); +m[1] >= from.getDate() ? put(m.index, y, k, +m[1]) : put(m.index, k === 11 ? y + 1 : y, (k + 1) % 12, +m[1]); }
    const h = hits.sort((a, b) => a[0] - b[0])[0]; return h ? h[1] : '';
  }
  const CUE = /\b(?:by|before|until|till|deadline|due|finish(?:ed)?|complete[d]?|done|no later than|latest|ready|bis(?: zum| spätestens)?|spätestens|fertig|frist)\b/gi;
  const START = /\b(?:start(?:ing|ed|en|s)?|begin(?:ning|nen)?|beginn|anfangen|ab)\b[^.,;!?\n]{0,30}/i;
  function findDeadline(source, base) {
    const s = String(source || '').replace(START, ' '); let c; CUE.lastIndex = 0;
    while ((c = CUE.exec(s))) { const d = dateIn(s.slice(c.index + c[0].length).split(/[!?\n;]/)[0].slice(0, 60), base, true); if (d) return d >= today() ? d : ''; }
    return '';
  }
  const findStart = s => { s = s.replace(/\b(?:at|um|from|ab|around)\s+\d{1,2}(?::\d\d)?\s*(?:am|pm|uhr)?(?!\.\d|(?:st|nd|rd|th)\b|\.?\s*(?:of\s+)?(?:jan|feb|mar|mär|apr|may|mai|jun|jul|aug|sep|oct|okt|nov|dec|dez))\.?/gi, ' '); const m = START.exec(s); const d = m ? dateIn(m[0], '', true) : ''; return d >= today() ? d : ''; };
  const NODATE = /\bno (?:real |fixed |set |hard )?(?:deadline|due date|end date|rush|hurry)\b|\bwhenever\b|\bflexible\b|\bopen[- ]ended\b|\bkeine? (?:frist|deadline|eile)\b|\begal wann\b/i;
  const FREE = /\byou (?:can )?(?:decide|choose|pick)\b|\bup to you\b|\byour (?:call|choice)\b|\bwhatever\b(?! the)|\bdoes(?:n'?t| not) matter\b|\bdon'?t care\b|\bentscheide du\b|\bist (?:mir )?egal\b/i;

  // ---- what was asked, so that a bare "7", "no" or "the 15th" can be understood ----
  const ABOUT = {
    from: /what time|which time|start(?:ing)? time|when (?:do|does|would|will|should|can|could) (?:you|the day|your day|the work ?day)[^.?\n]{0,25}\b(?:start|begin)|(?:day|work) (?:starts?|begins?)|wann (?:fängst|beginn|startest)|wie viel uhr|uhrzeit/i,
    hours: /\bhours?\b[^.?\n]{0,50}\b(?:day|daily)\b|\bwork(?:ing)?[ -]?(?:day|hours)\b|\bday(?:'s)? length\b|stunden[^.?\n]{0,40}\btag|arbeits(?:tag|zeit)/i,
    weekends: /weekend|saturday|sunday|wochenende|samstag/i,
    deadline: /deadline|\bfinish(?:ed)?\b[^.?\n]{0,25}\b(?:by|date)|\b(?:finish|end|due|completion) date|by when|\bwhen\b[^.?\n]{0,40}\b(?:done|finished|ready|complete|due|end)|\bdate\b[^.?\n]{0,30}\b(?:finish|done|complete|end)|bis wann|\bfertig\b|frist/i,
    people: /how many (?:people|persons?|workers?|helpers?|painters?|of you)|\bteam\b|who (?:will|is|else)|\balone\b|anyone (?:else|help)|wie viele (?:leute|personen)|\ballein/i,
    rate: /work rate|per hour|an hour|how (?:fast|quick)|pro stunde|\brate\b/i,
    size: /\bsizes?\b|how (?:big|large)|\bareas? (?:in|size)|square met(?:er|re)s?(?! (?:per|an))|room dimensions|wie groß|fläche/i
  };
  function asked(text) {
    const out = [], open = /\?|\b(?:need|know|tell|confirm|brauche|sag)\b/i.test(text || '');   // a list only asks when the text does
    String(text || '').split(/\n|(?<=[?!])\s+(?=[\p{Lu}\d"“(])|(?<=[a-zäöüß)])\.\s+/u).filter(l => /\?|\b(?:need (?:to know|a few|some|more|the following|these|your|one more)|let me know|please (?:confirm|tell)|tell me)\b/i.test(l) || (open && /^\s*(?:\d+[.)]|[-•*])\s/.test(l) && !/\d\s*(?:h\b|hours?|stunden|m2|m²)/i.test(l))).forEach(l => Object.keys(ABOUT).filter(k => ABOUT[k].test(l) && !(k === 'hours' && ABOUT.from.test(l) && !/\bhours|stunden/i.test(l))).map(k => [l.search(ABOUT[k]), k]).sort((a, b) => a[0] - b[0]).forEach(([, k]) => { if (!out.includes(k)) out.push(k); }));
    return out;
  }
  const FILL = "(?:(?:let'?s (?:say|do|make it)|so|well|um+|uh+|ehm|okay|ok|yeah|about|around|roughly|maybe|usually|normally|probably|say|like|just|only|max(?:imum)?|ca\\.?|etwa|ungefähr|normalerweise|it'?s|i'?d say|i (?:usually |normally |can )?(?:work|do)|we (?:usually )?(?:work|do)|ich arbeite|meistens)[\\s,]*)*";
  const ALLHOURS = rx('^\\W*' + FILL + RANGE + '\\s*' + H + '?\\s*(?:max|each|daily|net|clean|tops|or so|is (?:fine|good|ok)|täglich)?\\W*$');
  const HOURS_IN = rx('\\b' + RANGE + '\\s*' + H + '\\b(?!\\s*(?:of |for |prep|paint|sand|clean|on the|für))', 'gi');
  const YES = /^\W*(?:yes|yeah|yep|yup|sure|ok(?:ay)?|of course|definitely|please do|ja|klar|gerne)\b/i, NOPE = /^\W*(?:no|nope|nah|not?|never|nein|nö|ne)\b/i;

  // the details in one message, given what Anna had just asked
  function understand(text, question) {
    const all = String(text || '').replace(/[’`]/g, "'"), s = all.split(/(?<=[?\n])/).filter(x => !/\?\s*$/.test(x)).join('').replace(/\b(\w+)(?: \1\b)+/gi, '$1'), ask = asked(question), f = {};
    if (!s.trim()) return f;
    const h = findHours(s), w = findWeekends(s), p = findPeople(s), r = findRate(s), d = findDeadline(s), st = findStart(s);
    if (h) f.hours = h; const fr = findFrom(s); if (fr) f.from = fr; if (w !== null) f.weekends = w; if (p) f.people = p; if (r) f.rate = r; if (d) f.finishBy = d; else if (NODATE.test(s)) f.finishBy = 'none'; if (st) f.start = st;
    const v = findDrive(s); if (v) f.drive = v; if (!SIDE.test(s) && /\b(?:remind\w*|erinner\w*)\b/i.test(s) && !/\b(?:no|without|kein\w*|ohne|don'?t)\b[^.,;\n]{0,15}(?:remind|erinner)/i.test(s)) { const n = rx('\\b' + N + '\\s*(?:days?|tage?)\\s*(?:before|vorher|earlier|vor)').exec(s); f.remind = n ? number(n[1]) : 2; }
    if (!f.rate) { const m = rx('\\b(?:paint|cover|streich\\w*)\\b[^.,;\\n\\d]{0,12}?\\b' + N + '\\s*(?:-|–|to|or|bis)\\s*' + N + '\\b(?!\\s*(?:hours?|h\\b|days?|doors?|rooms?|walls?|coats?|min|people|stunden|tage))').exec(s); if (m && number(m[1]) < number(m[2])) f.rate = number(m[1]) + '–' + number(m[2]) + ' m²/h'; }
    const coats = rx('\\b' + N + '\\s*(?:coats?|layers?|anstriche?|mal streichen)\\b').exec(s); if (coats && number(coats[1]) <= 6) f.coats = number(coats[1]);
    // "just me, 7 hours, start 8, no weekends": in a list of such details the hours are the working day
    if (f.hours === undefined && ['from', 'weekends', 'people', 'rate'].filter(k => f[k] !== undefined).length > 1) { const b = s.split(/[,;\n]+/).map(x => [ALLHOURS.exec(x), x]).filter(x => x[0] && rx(H + '\\W*', 'i').test(x[1].replace(/^\W*(?:\d|\p{L})+/u, '')) && dayLength(number(x[0][1])) && number(x[0][1]) >= 3); if (b.length === 1) f.hours = number(b[0][0][1]); }
    if (!ask.length) { if (FREE.test(s) && s.trim().split(/\s+/).length < 12) f.free = true; return f; }
    // numbered answers belong to the numbered questions; the same count of fragments is taken in order
    const marks = [...s.matchAll(/(?:^|[\s,;])(\d)[.):]\s*(?=\S)/g)].filter((m, i) => +m[1] === i + 1);
    // "one person can paint eight to nine" after being asked for the rate
    if (!f.rate && ask.includes('rate')) { const m = rx('\\b(?:paint|do|manage|get|cover|schaff\\w*|streich\\w*)\\b[^.,;\\n\\d]{0,12}?\\b' + N + '\\s*(?:-|–|to|or|bis)\\s*' + N + '\\s*(?:' + AREA + ')?(?!\\s*(?:hours?|h\\b|days?|doors?|coats?|min|people|stunden|tage))').exec(s); if (m && number(m[1]) < number(m[2])) f.rate = number(m[1]) + '–' + number(m[2]) + ' m²/h'; }
    let bits = marks.length > 1 ? marks.map((m, i) => s.slice(m.index + m[0].length, i + 1 < marks.length ? marks[i + 1].index : undefined)) : s.split(/[,;\n]+|(?<!\d)\.\s+|\s+(?:and|und|but|aber)\s+/i).filter(x => /[\p{L}\d]/u.test(x));
    const inOrder = marks.length > 1 || bits.length === ask.length;
    const short = b => b.trim().split(/\s+/).length < 3;
    bits.forEach((bit, i) => {
      const only = ask.length === 1 ? ask[0] : inOrder ? ask[i] : '', has = k => f[k] !== undefined;
      const m = ALLHOURS.exec(bit), unit = m && rx(H + '\\W*', 'i').test(bit.replace(/^\W*(?:\d|\p{L})+/u, ''));
      if (!has('hours') && ask.includes('hours') && m && (unit || only === 'hours') && dayLength(number(m[1]))) f.hours = number(m[1]);
      if (!has('from') && ask.includes('from')) { const c = rx('^\\W*' + FILL + '(?:at |from |um |ab |around |gegen )?(\\d{1,2})(?::([0-5]\\d))?\\s*(am|pm|uhr|o\'?clock)?(?: (?:in the morning|morgens|sharp))?\\W*$').exec(bit); if (c && (only === 'from' || c[2] || c[3] || /\b(?:at|um|ab|from)\s+\d/i.test(bit))) f.from = clockOf(c[1], c[2], /uhr|clock/i.test(c[3] || '') ? '' : c[3]); }
      if (!has('weekends') && only === 'weekends') { if (YES.test(bit)) f.weekends = true; else if (NOPE.test(bit)) f.weekends = false; }
      // a lone yes or no among other answers can only be about the weekends
      if (!has('weekends') && bits.length > 1 && !inOrder && ask.includes('weekends') && short(bit)) { if (YES.test(bit)) f.weekends = true; else if (NOPE.test(bit)) f.weekends = false; }
      if (!has('people') && only === 'people') { const n = rx('^\\W*' + FILL + N + '\\W*$').exec(bit); if (n) f.people = Math.round(number(n[1])); else if (/^\W*(?:me|myself|ich)\W*$/i.test(bit)) f.people = 1; }
      if (!has('finishBy') && only === 'deadline') { const x = dateIn(bit.replace(START, ' '), '', true); if (x && x >= today()) f.finishBy = x; else if (NOPE.test(bit) && short(bit) && !rx(W).test(bit)) f.finishBy = 'none'; }
      if (!has('rate') && only === 'rate') { const n = rx('^\\W*' + FILL + RANGE + '\\W*(?:' + AREA + ')?\\W*$').exec(bit); if (n) f.rate = number(n[1]) + (n[2] ? '–' + number(n[2]) : '') + ' m²/h'; }
    });
    if (f.hours === undefined && ask.includes('hours')) { const hits = [...s.matchAll(HOURS_IN)]; if (hits.length === 1 && dayLength(number(hits[0][1]))) f.hours = number(hits[0][1]); }
    if (f.finishBy === undefined && ask.includes('deadline')) { const x = dateIn(s.replace(START, ' '), '', false); if (x && x >= today()) f.finishBy = x; }
    if (FREE.test(s)) f.free = true;
    return f;
  }
  // details the model read out of a message count only if the message really holds them
  function checked(x, text) {
    const f = {}, s = String(text || ''), has = n => (s.match(rx('\\b' + N + '\\b', 'gi')) || []).some(w => number(w) === n); if (!x || typeof x !== 'object') return f;
    const h = Number(x.hours_per_day), p = Math.round(Number(x.people)); if (dayLength(h) && has(h)) f.hours = h;
    if (typeof x.weekends === 'boolean' && (rx(W).test(s) || YES.test(s) || NOPE.test(s) || /week|every day|jeden tag|woche/i.test(s))) f.weekends = x.weekends;
    if (p >= 1 && p <= 50 && (has(p) || (p < 3 && /\b(?:me|i|my|we|myself|ich|wir|mein\w*)\b/i.test(s)))) f.people = p;
    if (/^\d{4}-\d\d-\d\d$/.test(x.finish_by || '') && x.finish_by >= today() && (has(+x.finish_by.slice(8)) || dateIn(s, '', true))) f.finishBy = x.finish_by;
    return f;
  }

  // something else in the middle of a job: "wait, first remind me to call mum"
  const SIDE = /\bremind me (?:to|about|of|at|on|tomorrow)\b|\berinner\w* mich\b|\b(?:add|put|write|tick|log|delete|setz\w*|schreib\w*)\b[^.!?\n]{0,60}\b(?:to|on|from|in|auf) (?:my|the|meine[nr]?|die) (?:tasks?|to-?dos?|(?:\w+ )?list|notes?|calendar|\w*liste|notizen|kalender)\b/i;
  // ---- the job as it stands in this chat ----
  const DO = /\b(?:plan|planning|organi[sz]e|break\s?down|breakdown|schedule|arrange|sort out|planen?|plane|organisier\w*|aufteilen|einplanen)\b|\binto tasks\b|\bin aufgaben\b/i;
  const WHAT = /\b(?:e-?mails?|mails?|jobs?|projects?|clients?|customers?|auftrag|aufträge|projekte?|kunden?|baustelle)\b/i;
  // another job, not "create a new project" for this one
  const NEW = /\b(?:another|next|other|different|second|andere[nrs]?|nächste[nrs]?)\s+(?:\w+\s+)?(?:job|project|client|customer|auftrag|projekt|kunde)\b|\b(?:new|neue[nrs]?)\s+(?:job|client|customer|auftrag|kunde)\b/i;
  // "yes, that looks good, create it"
  const GO = /^\W*(?:yes|yeah|yep|ok(?:ay)?|sure|perfect|great|allow\w*|confirm\w*|approved?|do it|ja|passt|genau|erlaubt?)\b|\b(?:looks? (?:good|great|fine|right)|go ahead|sounds good|that'?s (?:right|correct|fine)|(?:create|make|add|set up|allocate|erstell\w*|leg\w*)\b[^.?!\n]{0,30}\b(?:project|tasks?|calendar|plan|it|them|projekt|aufgaben|kalender))\b/i;
  const about = t => DO.test(t) && WHAT.test(t);
  function look(log, text, memory, base) {
    const list = log.filter(m => !m.error && !m.bob), done = list.map(m => !!(m.plans || []).some(p => p.state === 'done')).lastIndexOf(true);
    let turns = list.slice(done + 1).concat({ role: 'user', text, now: true });
    const fresh = turns.map((m, i) => i > 0 && m.role === 'user' && NEW.test(m.text || '')).lastIndexOf(true); if (fresh > 0) turns = turns.slice(fresh);
    const f = {}, mine = {}; let question = '', prev = null, proposal = '', heard = '';
    // what is remembered counts least, then what was said, the latest last
    (memory || []).forEach(t => { const k = understand(t, ''); ['hours', 'from', 'weekends', 'people', 'rate'].forEach(x => { if (k[x] !== undefined) f[x] = k[x]; }); });
    turns.forEach(m => {
      if (m.role !== 'user') { if ((m.plans || []).length) question = '';   // a plan on the screen answers what was open
        if ((m.plans || []).length && !m.text) prev = Object.assign({}, m, { text: '' });
        if (m.text) { if (asked(m.text).length || /\?/.test(m.text)) question = m.text; prev = m;
        if ((m.text.match(/^\s*(?:[-•*]|\d+[.)])\s/gm) || []).length > 1 && /\d\s*(?:h\b|hours?|stunden|m²|m2)/i.test(m.text)) proposal = m.text;
        // what she repeats back and they do not correct is settled too, if they had said that figure
        const back = m.text.split(/\n|(?<=[.!?])\s+/).filter(x => !/\?/.test(x)).join('\n'), h = findHours(back), w = findWeekends(back), p = findPeople(back), r = findRate(back), said = n => (heard.match(rx('\\b' + N + '\\b', 'gi')) || []).some(x => number(x) === n);
        if (f.hours === undefined && h && said(h)) f.hours = h; if (f.weekends === undefined && w !== null && rx(W).test(heard)) f.weekends = w; if (f.people === undefined && p && (said(p) || ALONE.test(heard))) f.people = p; if (!f.rate && r && said(number(r.split(/[–\s]/)[0]))) f.rate = r;
      } return; }   // a remark in between does not close her question
      if (SIDE.test(m.text || '')) return;
      heard += '\n' + (m.text || ''); const got = Object.assign({}, m.facts, understand(m.text, question)); if (m.notDay) delete got.hours; if (f.weekends !== undefined && got.weekends !== undefined && !rx(W).test(m.text) && findWeekends(m.text) === null) delete got.weekends; Object.assign(f, got); if (m.now) Object.assign(mine, got);
    });
    f.fold = folds(heard); if (/\b(?:prep\w*|preparation)[\s-]+day\b|\b(?:one|an?|1|full|whole) (?:\w+ )?day (?:of|for) prep/i.test(heard)) f.prepDay = true;
    const waiting = turns.flatMap(m => m.plans || []).filter(p => p.state === 'wait').pop();
    const active = turns.some(m => m.role === 'user' && (m.about || about(m.text || ''))) || !!waiting, ask = asked(question);
    const answering = !!prev && !!prev.text && turns[turns.length - 2] === prev && (/\?/.test(prev.text) || ask.length > 0) && !/\?\s*$/.test(text.trim());
    const side = SIDE.test(text), go = active && !side && !!prev && GO.test(text) && !/\?\s*$/.test(text.trim());
    // she asked for the start of the day and they went on without saying it: the plan is shown with that box empty, so she does not ask in circles
    if (f.from === undefined && f.hours !== undefined && f.weekends !== undefined && f.people !== undefined && turns.some((m, i) => m.role !== 'user' && m.text && asked(m.text).includes('from') && i < turns.length - 1) && !/\?\s*$/.test(text.trim())) f.fromOpen = true;
    return { active, facts: f, mine, waiting, asked: ask, answering, prev, turns, go, proposal, here: active && !side && (go || about(text) || (answering && ask.length > 0) || Object.keys(mine).length > 0) };
  }
  const missing = f => (f.free ? [] : [f.hours === undefined && 'hours', f.from === undefined && !f.fromOpen && 'from', f.weekends === undefined && 'weekends', f.people === undefined && 'people'].filter(Boolean));
  const NAMES = { hours: 'how many hours a work day is', from: 'what time the work day starts', weekends: 'whether to work on weekends', people: 'how many people will do the work', deadline: 'the finish date', rate: 'the work rate', size: 'the size' };
  const known = f => ['hours', 'from', 'weekends', 'people', 'rate'].filter(k => f[k] !== undefined).concat(f.finishBy ? ['deadline'] : [], f.free ? ['hours', 'from', 'weekends', 'people', 'deadline'] : []);
  function brief(f, sizes) {
    const gap = missing(f);
    return ['Settled, from what the person wrote (never ask about these again):',
      f.hours !== undefined ? '- A work day is ' + f.hours + ' hours' : '', f.from ? '- The work day starts at ' + f.from : '', f.weekends !== undefined ? '- Weekends: ' + (f.weekends ? 'yes' : 'no') : '', f.people !== undefined ? '- People: ' + f.people : '',
      f.rate ? '- Work rate: ' + f.rate + (/–/.test(f.rate) ? ' (use the middle)' : '') : '', f.finishBy === 'none' ? '- No finish date' : f.finishBy ? '- Finish by: ' + f.finishBy : '', f.coats ? '- Coats of paint: ' + f.coats + ' on everything that is painted' : '', f.start ? '- Start: ' + f.start : '', f.drive ? '- Drive: ' + f.drive + ' minutes there and again back each day; GRO adds it, make no task for it' : '', f.remind ? '- A reminder before the finish date; GRO adds it, make no task for it' : '', f.free ? '- They leave the rest to you' : '',
      sizes && sizes.length ? 'Sizes seen in the email: ' + sizes.join(', ') : '',
      gap.length ? 'Still needed: ' + gap.map(k => NAMES[k]).join('; ') + '. Ask only for this' + (f.rate ? '' : ', and for a work rate if the work needs one') + ', in one short message.'
        : 'Nothing more is needed about how they work. If the sizes' + (f.rate ? '' : ' and a work rate') + ' are known, call propose_plan now. Otherwise ask only for that.'].filter(Boolean).join('\n');
  }
  // the same in one short line for the screen
  const line = f => [f.from && '⏰ ' + f.from, f.hours && f.hours + ' h', f.weekends !== undefined && wdShort(1) + '–' + wdShort(f.weekends ? 0 : 5), f.people && f.people + ' 👤', f.rate, f.finishBy && f.start && '▶ ' + new Date(f.start + 'T00:00').toLocaleDateString(LC(), { day: 'numeric', month: 'short' }), f.drive && '🚗 2 × ' + f.drive + ' min', f.finishBy && f.finishBy !== 'none' && '→ ' + new Date(f.finishBy + 'T00:00').toLocaleDateString(LC(), { day: 'numeric', month: 'short' })].filter(Boolean).join(' · ');
  // takes questions that are already answered out of a reply
  function tidy(text, f) {
    const ok = known(f), dull = l => { const a = asked(l); return a.length > 0 && a.every(k => ok.includes(k)); };
    let n = 0; const lines = String(text).split('\n').map(l => l.split(/(?<=\?)\s+/).filter(x => !dull(x)).join(' ')).filter((l, i, a) => l.trim() || (i && a[i - 1].trim()));
    return lines.map(l => /^\s*\d+[.)]\s/.test(l) ? l.replace(/^\s*\d+/, () => String(++n)) : l).join('\n').trim();
  }
  // two replies that say the same thing in nearly the same words
  function same(a, b) {
    const set = t => new Set(String(t || '').toLowerCase().match(/[\p{L}\d]{3,}/gu) || []), x = set(a), y = set(b); if (x.size < 6 || y.size < 6) return false;
    let n = 0; x.forEach(w => { if (y.has(w)) n++; }); return n / Math.min(x.size, y.size) > 0.8 && Math.min(x.size, y.size) / Math.max(x.size, y.size) > 0.6;
  }
  const mentions = (s, n) => (String(s).match(rx('\\b' + N + '\\b', 'gi')) || []).some(w => number(w) === n) || (n === 1 && /\b(?:an?|eine?n?) (?:hour|stunde)/i.test(s)) || (n === 0.5 && /half an hour|halbe stunde/i.test(s));
  // was this figure really given as a speed: "10 m2 an hour", "8 to 10 per hour"?
  const rateSaid = (s, mid, v) => [...String(s).matchAll(rx('\\b' + RANGE.replace('|oder', '|oder|and|und') + '[^.,;\\n\\d]{0,25}(?:/|\\bper|\\ban?|\\beach|\\bpro|\\bin der)\\s*(?:h\\b|hour|std|stunde)', 'gi'))].some(m => { const a = number(m[1]), b = m[2] ? number(m[2]) : a; return (mid >= a && mid <= b) || String(v).includes(String(a)); });
  // the thing a size belongs to: "80 m2 of walls" gives "walls"
  const sizeOf = (s, size) => { const i = String(s).indexOf(size), m = i < 0 ? null : /^[^\p{L}]*(?:of |von |an )?((?:\p{L}+ ){0,1}\p{L}+)/u.exec(String(s).slice(i + size.length)); return m ? m[1] : ''; };
  // a single time of day, or a length, in an answer
  // "quarter past four", "half past two", "ten to six", "at seven in the evening"
  const HOURW = EN.slice(0, 12).join('|');
  function worded(s) {
    const t = String(s).toLowerCase(); let m = new RegExp('\\b(?:(quarter|half|ten|twenty|five|\\d{1,2})(?: minutes?)? (past|to|after|before)) (' + HOURW + '|\\d{1,2})\\b').exec(t), h, min = 0;
    if (m) { const n = m[1] === 'quarter' ? 15 : m[1] === 'half' ? 30 : number(m[1]); h = number(m[3]); if (/past|after/.test(m[2])) min = n; else { h -= 1; min = 60 - n; } }
    else if ((m = new RegExp('\\bhalf (' + HOURW + ')\\b').exec(t)) && !/half (?:an?|the)/.test(m[0])) { h = number(m[1]); min = 30; }
    else if ((m = new RegExp("\\b(?:at|around|from|by) (" + HOURW + ")\\b(?! (?:o'?clock )?(?:hours?|minutes?|days?|people|m2|sqm))").exec(t))) h = number(m[1]); else return '';
    const late = /\b(?:evening|night|tonight|pm|afternoon)\b/.test(t), early = /\b(?:in the morning|this morning|am)\b/.test(t); if (!early && h < 12 && (late || h < 7)) h += 12;
    return h >= 0 && h < 24 && min >= 0 && min < 60 ? String(h).padStart(2, '0') + ':' + String(min).padStart(2, '0') : '';
  }
  // "from twelve to one", "9 to 10:30": when it starts and how long it is
  function rangeIn(s) {
    const C = '(\\d{1,2}(?::[0-5]\\d)?|' + HOURW + ')\\s*(am|pm)?', m = new RegExp('(?:\\b(?:from |between )|(?:day|tomorrow|today|tonight),? )' + C + '\\s*(?:to|until|till|and|-|–)\\s*' + C + '\\b(?!\\s*(?:m2|sqm|square|hours?|days?|people))', 'i').exec(String(s)); if (!m) return null;
    const at = (v, half) => { const [h, x] = /\d/.test(v) ? v.split(':') : [number(v), 0]; let n = +h; if (/pm/i.test(half || '') && n < 12) n += 12; return n * 60 + (+x || 0); };
    let a = at(m[1], m[2] || (m[4] && +number(m[1]) < +number(m[3]) ? m[4] : '')), b = at(m[3], m[4]); if (!m[2] && !m[4] && a < 420) { a += 720; b += 720; } while (b <= a) b += 720;
    return a < 1440 && b - a <= 720 ? { time: String(Math.floor(a / 60)).padStart(2, '0') + ':' + String(a % 60).padStart(2, '0'), mins: b - a } : null;
  }
  const timeIn = s => { const w = worded(s); if (w) return w; const m = /\b(?:at |um |ab |from |around |gegen )?(\d{1,2})(?::([0-5]\d))\s*(am|pm)?|\b(\d{1,2})\s*(am|pm|uhr|o'?clock)\b|\b(?:at|um|ab|from|around|gegen)\s+(\d{1,2})\b/i.exec(s); if (m) return clockOf(m[1] || m[4] || m[6], m[2], m[3] || (/^[ap]m$/i.test(m[5] || '') ? m[5] : '')); const c = /\bmake (?:it|that) (\d{1,2})\b(?!\s*(?:h|m|%|€))/i.exec(s); return c ? clockOf(+c[1] < 7 ? +c[1] + 12 : c[1]) : /\b(?:noon|mittags?)\b/i.test(s) ? '12:00' : ''; };
  const minsIn = s => { const m = rx('(half an hour|halbe stunde|an hour and a half|anderthalb stunden)|\\b(?:' + N + '|(an?|eine?))\\s*(' + H + '|minutes?|mins?|minuten)\\b').exec(s); if (!m) return 0; if (m[1]) return /and a half|andert/i.test(m[1]) ? 90 : 30; const n = m[2] ? number(m[2]) : 1; return Math.round(/^m/i.test(m[4]) ? n : n * 60); };
  return { NAMES, mailTimes, digits, rangeIn, worded, apart, timeIn, minsIn, number, rateSaid, sizeOf, mentions, look, SIDE, understand, checked, asked, missing, known, brief, line, tidy, same, findHours, findDeadline, findSizes, findWeekends, dateIn, about };
})();

const Plan = (() => {
  const num = v => { const n = Number(String(v == null ? '' : v).replace(',', '.')); return isFinite(n) ? n : 0; };
  const text = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);
  const day = v => (/^\d{4}-\d\d-\d\d$/.test(v || '') ? v : '');
  const clock = v => (/^([01]\d|2[0-3]):[0-5]\d$/.test(v || '') ? v : '');
  const addDay = (d, n) => Parse.ymd(Parse.addDays(new Date(d + 'T00:00'), n));
  const weekend = d => [0, 6].includes(new Date(d + 'T00:00').getDay());
  const minutes = t => Math.max(15, Math.ceil(t.hours / t.people * 4) * 15);
  const hhm = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');

  // There is no preset work day: it is what the person said, otherwise Anna asks. (8 hours only when they left it to her.)
  const workDay = v => (num(v) > 0 ? Math.max(1, Math.min(16, num(v))) : 8);

  // Hours nobody gave are estimated for one person and marked as an estimate. Rough trade figures, meant to be corrected.
  const KIND = [[/\bprep|mask|\btap(?:e|ing)|cover|protect|\bfilm\b|abkleb|abdeck|vorbereit/i, a => Math.max(1, a / 25)], [/crack|\bholes?\b|\bfill|spachtel|riss|löcher/i, a => Math.max(1, a / 50)],
    [/clean|tidy|clear (?:up|out)|remove (?:the )?(?:film|tape|cover)|aufräum|reinig|putz/i, a => Math.max(1, a / 40)], [/\b(?:sand|schleif)\w*[^,]*(?:wall|wänd|ceiling|decke)/i, a => Math.max(1, a / 20)],
    [/prim(?:e|ing|er)\b|grundier/i, a => Math.max(1, a / 15)], [/shop|buy|material|einkauf/i, () => 1.5], [/inspect|walk ?through|visit|besichtig|handover|übergabe/i, () => 1]];
  function estimate(t, source, f) {
    const area = Math.max(0, ...Job.findSizes(source || '').map(x => num(x.match(/[\d.,]+/)[0])));
    if (f.prepDay && KIND[0][0].test(t.title)) return { hours: workDay(f.hours), sure: true };
    const hit = KIND.filter(k => k[0].test(t.title)); if (!hit.length) return { hours: 1, sure: false };
    return { hours: Math.ceil(hit.reduce((n, k) => n + k[1](area || 25), 0) * 2) / 2, sure: true };
  }
  const guessed = (t, source, f) => { const e = estimate(t, source, f); t.hours = e.hours; t.guess = e.sure ? 1 : 2; t.basis = ''; };
  // work they want counted under another task goes into it
  function fold(tasks, f) {
    (f.fold || []).forEach(([what, into]) => {
      const fits = (t, w) => Facts.score(w, t.title) > 0, home = tasks.find(t => fits(t, into) && !what.every(w => fits(t, [w]))), gone = home ? tasks.filter(t => t !== home && what.every(w => fits(t, [w]))) : [];
      gone.forEach(t => { const name = t.title.replace(/\s*\(.*$/, ''), low = name[0].toLowerCase() + name.slice(1); if (!t.guess && !home.guess) home.hours += t.hours; home.title = (/\)$/.test(home.title) ? home.title.slice(0, -1) + ', ' + low + ')' : home.title + ' (' + low + ')').slice(0, 120); });
      tasks = tasks.filter(t => !gone.includes(t));
    });
    return tasks;
  }
  // "prep takes four hours", "cracks two hours and prep a day": lengths given for tasks of the plan on the screen
  function lengths(plan, text) {
    const out = new Map(), day = Job.digits(text).toLowerCase(); let odd = false;
    if (/\b(?:per|each|every|a day|an? hour|pro|je)\b/i.test(text.replace(/\b(?:takes?|is|needs?|for|about|only|like|just|make|be|half) (?:about |only |like |just )?an? (?:\w+ )?(?:day|hour)\b/gi, ' '))) return null;
    for (const c of day.split(/[,;.]\s+|\s+(?:and|but|then|und)\s+/)) {
      const d = /\b(?:(half)(?: an?)?|(an?|one|full|whole|\d+(?:[.,]\d+)?)) (?:full |whole |working |work )*days?\b/.exec(c), n = d ? (d[1] ? 0.5 : num(d[2]) || 1) * workDay(plan.hoursPerDay) : Job.minsIn(c) / 60; if (!n) continue;
      const w = Facts.terms(c).filter(x => !/^(?:hour|hours|day|days|half|takes?|take|make|need|needs|minutes?|work|task|\d.*)$/.test(x)), main = plan.tasks.filter(t => Facts.score(w, t.title.replace(/\(.*$/, '')) > 0), any = main.length ? main : plan.tasks.filter(t => Facts.score(w, t.title) > 0);
      const top = Math.max(0, ...any.map(t => Facts.score(w, t.title))), hit = any.filter(t => Facts.score(w, t.title) === top); if (hit.length === 1) out.set(hit[0].id, Math.round(n * 4) / 4); else odd = true;
    }
    return out.size && !odd ? out : null;
  }
  const sameAs = (a, b) => { const k = p => JSON.stringify([p.hoursPerDay, p.from, p.weekends, p.finishBy, p.start, p.drive, p.remindDays, p.tasks.map(t => [t.title.toLowerCase(), t.hours, t.people, t.due, t.time])]); return !!a && !!b && k(a) === k(b); };
  const guesses = plan => plan.tasks.filter(t => t.guess);
  const said = t => t.title.replace(/\s*\(.*$/, '') + ' ' + t.hours + ' h';

  // Turns what the model asked for into a draft, or says what is missing so it asks instead of guessing. "f" holds what the
  // person said (see Job); it counts more than the model's figures. "mails" are the emails read for the job.
  const first = v => { const m = String(v == null ? '' : v).match(/\d+(?:[.,]\d+)?/); return typeof v === 'number' ? v : m ? num(m[0]) : 0; };
  const middle = v => { const m = String(v == null ? '' : v).match(/\d+(?:[.,]\d+)?/g); return !m ? 0 : m[1] && /\d\s*(?:-|–|to|bis)\s*\d/.test(String(v)) ? (num(m[0]) + num(m[1])) / 2 : num(m[0]); };
  // With `agreed` the person has said yes already: hours that are still unknown are marked on the card instead of asked for.
  // `source` is all that was said and read: a work rate or time per piece that nobody mentioned does not count.
  // `before` is the plan being changed: a task whose figures were lost on the way keeps the hours it had.
  function draft(a, f = {}, mails = [], agreed, source, before) {
    let list = a.tasks; if (typeof list === 'string') { try { list = JSON.parse(list); } catch (e) { list = []; } }
    list = (Array.isArray(list) ? list : []).slice(0, 25).filter(t => t && typeof t === 'object');
    if (!list.length) return { error: 'A plan needs at least one task, each with a title and hours.' };
    const project = text(a.project || a.name || (mails[0] && mails[0].subject) || 'Job', 40);
    const told = v => !source || (String(v).match(/\d+(?:[.,]\d+)?/g) || []).every(n => Job.mentions(source, num(n)));
    let tasks = list.map(t => {
      // a speed in m² counts for a size in m², and says nothing about four doors
      if (first(t.amount) && f.rate) t = Object.assign({}, t, { rate: !source || Job.findSizes(source).some(x => parseFloat(x.replace(',', '.')) === first(t.amount)) ? f.rate : '' });
      else if (t.rate && source && !Job.rateSaid(source, middle(t.rate), t.rate)) t = Object.assign({}, t, { rate: '' });
      if (t.hours_each && !/\b(?:per|each|every|pro|je) (?:coat|layer|anstrich)/i.test(source || '')) t = Object.assign({}, t, { times: 1 });   // "2 hours per door" is the whole door
      if (t.hours_each && !told(t.hours_each)) t = Object.assign({}, t, { hours_each: 0 });
      // hours from a size and a work rate are worked out here: models get the sum wrong
      if (f.coats && first(t.amount) && (first(t.times) || 1) === 1 && /paint|streich|anstrich/i.test(t.title || '') && !/coat|sand|schleif|\banstrich \d/i.test(t.title || '')) t = Object.assign({}, t, { times: f.coats });
      const amount = first(t.amount), rate = middle(t.rate), times = Math.max(1, Math.round(first(t.times)) || 1), count = first(t.count), each = first(t.hours_each), sum = count > 0 && each > 0 ? Math.ceil(count * each * times * 2) / 2 : amount > 0 && rate > 0 ? Math.ceil(amount * times / rate * 2) / 2 : 0;
      const people = Math.round(first(t.people)) || f.people || 0;
      return { id: uid(), title: text(t.title || t.name || t.task, 120), hours: sum || first(t.hours), people: f.people ? Math.min(people, f.people) : people, due: day(t.due), time: clock(t.time), notes: text(t.notes, 300),
        basis: sum && count > 0 && each > 0 ? `${count}${times > 1 ? ' × ' + times : ''} × ${each} h` : sum ? `${amount}${times > 1 ? ' × ' + times : ''} ÷ ${Math.round(rate * 10) / 10}/h` : text(t.basis, 160) };
    });
    // one task per kind of work: coats that were listed one by one are put together
    const plainTitle = t => t.title.replace(/[\s,–-]*\(?\b(?:(?:first|second|third|1st|2nd|3rd|final|erster|zweiter) coat|coat \d|(?:erster|zweiter|\d\.) anstrich|anstrich \d)\b\)?/i, '').trim();
    const joined = []; tasks.forEach(t => { const name = plainTitle(t), was = name !== t.title && joined.find(x => x.coat && x.title === name); if (was) { was.hours += t.hours; was.basis = [was.basis, t.basis].filter(Boolean).join(' + '); } else joined.push(Object.assign(t, { coat: name !== t.title, title: name || t.title })); });
    tasks = joined.filter(t => joined.length < 2 || !/^(?:plan|planung|create|organi[sz]e)\b/i.test(t.title)); tasks.forEach(t => delete t.coat);
    // the same work listed twice is one task
    tasks = tasks.filter((t, i) => tasks.findIndex(x => x.title.toLowerCase() === t.title.toLowerCase() && x.hours === t.hours) === i);
    if (before) tasks.forEach(t => { const was = before.tasks.find(x => x.title.toLowerCase() === t.title.toLowerCase()); if (!was) return; if (!(t.hours > 0) || (was.guess && t.hours === was.hours)) { t.hours = was.hours; t.basis = was.basis; t.guess = was.guess; } });
    // a length nobody mentioned is the model's own guess, so it is treated as one
    if (agreed) tasks.forEach(t => { if (t.title && !(t.hours > 0)) t.guess = 1; });
    tasks = fold(tasks, f); if (agreed) tasks.forEach(t => { if (t.guess && !(before && before.tasks.some(x => x.title === t.title && x.guess && x.hours === t.hours))) guessed(t, source, f); });
    const bad = tasks.filter(t => !t.title || !(t.hours > 0 && t.hours <= 2000)), gap = [];
    if (bad.length) gap.push('the size or work rate for: ' + bad.map(t => t.title || '?').join(', '));
    if (tasks.some(t => !(t.people >= 1 && t.people <= 50))) { if (f.free) tasks.forEach(t => { t.people = t.people || 1; }); else gap.push('how many people will do the work'); }
    const hoursPerDay = f.hours || (f.free ? workDay(a.hoursPerDay) : 0); if (!hoursPerDay) gap.push('how many hours a work day is for this job');
    const from = f.from || (f.free ? '09:00' : ''); if (!from && !f.fromOpen) gap.push('what time the work day starts');
    const weekends = f.weekends !== undefined ? f.weekends : f.free ? a.weekends === true : null; if (weekends === null) gap.push('whether to work on weekends');
    if (gap.length) return { error: 'Not shown yet. Ask the person for exactly this, all in one short message, and nothing else: ' + gap.join('; ') + '. Do not guess.' };
    const inMail = mails.map(m => Job.findDeadline(m.text, String(m.date || '').slice(0, 10))).find(Boolean) || '';
    const finishBy = f.finishBy === 'none' ? '' : f.finishBy || inMail || (day(a.finishBy) >= today() ? a.finishBy : '');
    const plan = { id: uid(), weekends, hoursPerDay, from, finishBy, drive: f.drive || 0, remindDays: f.remind || 0, project, summary: text(a.summary, 400), start: f.start || day(a.start), questions: (Array.isArray(a.questions) ? a.questions : []).map(q => text(q, 200)).filter(Boolean).filter(q => !Job.asked(q + '?').some(k => Job.known(f).includes(k))).slice(0, 5), tasks, state: 'wait' };
    schedule(plan);
    return { plan };
  }
  // the plan on screen with something changed ("make it 6 hours a day")
  function adjust(plan, f, redo, source, set) {
    const next = Object.assign(JSON.parse(JSON.stringify(plan)), { id: uid(), state: 'wait' });
    if (f.hours) next.hoursPerDay = f.hours; if (f.from) next.from = f.from; if (f.weekends !== undefined) next.weekends = f.weekends; if (f.finishBy) next.finishBy = f.finishBy === 'none' ? '' : f.finishBy; if (f.start) next.start = f.start; if (f.drive) next.drive = f.drive; if (f.remind) next.remindDays = f.remind;
    if (f.people) next.tasks.forEach(t => { t.people = f.people; });
    if (set) next.tasks.forEach(t => { if (set.has(t.id)) { t.hours = set.get(t.id); t.basis = ''; delete t.guess; } });
    if (redo) { next.tasks.forEach(t => { if (redo(t)) t.guess = 1; }); next.tasks = fold(next.tasks, f); next.tasks.forEach(t => { if (t.guess) guessed(t, source, f); }); next.questions = next.questions.filter(q => !/: \? h$/.test(q)); }
    schedule(next); return next;
  }

  // Calendar slots: each day is filled up to the work day's length, starting when the person starts work, around what is
  // already timed, in the order given, weekends only if the person wants them. So a short job and the start of the next share a day.
  function schedule(plan) {
    const cap = Math.round(workDay(plan.hoursPerDay) * 60), way = plan.drive || 0, open = plan.from ? toMin(plan.from) : 540, close = 1440 - way;
    const busy = {}, on = d => busy[d] || (busy[d] = [...timedFor(d).filter(x => !x.done)].map(x => [x.start, x.end]));
    const used = {};
    let d = plan.start && plan.start >= today() ? plan.start : addDay(today(), 1), at = open;
    plan.parts = [];
    for (const t of plan.tasks) {
      let left = minutes(t);
      if (t.due) { plan.parts.push({ of: t.id, due: t.due, time: t.time, mins: Math.min(left, 1440) }); used[t.due] = (used[t.due] || 0) + left; if (t.time) on(t.due).push([toMin(t.time), toMin(t.time) + left]); continue; }
      const mine = [];
      for (let tries = 0; left > 0 && tries < 2000; tries++) {
        const room = cap - (used[d] || 0);
        if ((!plan.weekends && weekend(d)) || room < 15 || at >= close) { d = addDay(d, 1); at = open; continue; }
        const times = on(d).slice().sort((x, y) => x[0] - y[0]);
        times.forEach(([s, e]) => { if (s <= at && e > at) at = e; });
        const next = times.find(([s]) => s > at), size = Math.min(left, room, (next ? Math.min(next[0], close) : close) - at);
        if (size < Math.min(30, left, room)) { at = next ? next[1] : close; continue; }   // too small a gap to start in
        mine.push({ of: t.id, due: d, time: hhm(at), mins: size });
        on(d).push([at, at + size]); used[d] = (used[d] || 0) + size; at += size; left -= size;
      }
      mine.forEach((p, k) => { p.part = mine.length > 1 ? `${k + 1}/${mine.length}` : ''; plan.parts.push(p); });
    }
    // the way there and back, around each day's work
    if (way) [...new Set(plan.parts.filter(p => p.time).map(p => p.due))].forEach(d => {
      const that = plan.parts.filter(p => p.due === d && p.time && !p.drive), from = Math.min(...that.map(p => toMin(p.time))), to = Math.max(...that.map(p => toMin(p.time) + p.mins));
      if (from >= way) plan.parts.push({ drive: 'Drive there', due: d, time: hhm(from - way), mins: way }); if (to + way <= 1440) plan.parts.push({ drive: 'Drive back', due: d, time: hhm(to), mins: way });
    });
  }
  const lastDay = plan => plan.parts.reduce((m, p) => (p.due > m ? p.due : m), '');

  const remindOn = plan => { const d = plan.finishBy && plan.remindDays ? addDay(plan.finishBy, -plan.remindDays) : ''; return d >= today() ? d : ''; };
  const needsStart = plan => !plan.from && plan.tasks.some(t => !t.time);
  function create(plan) {
    if (Brain.options().off) return toast('Anna is switched off.');
    if (needsStart(plan)) return toast('Enter what time the day starts.');
    const had = !!projOf(plan.project), made = [];
    for (const p of plan.parts) {
      if (p.drive) { const x = createTask({ title: trString(p.drive), due: p.due, time: p.time, project: plan.project, priority: 4 }); x.mins = p.mins; made.push(x.id); continue; }
      const t = plan.tasks.find(x => x.id === p.of);
      const desc = [`${t.people} × ${Math.round(p.mins / 6) / 10} h`, t.notes, t.basis].filter(Boolean).join(' · ');
      const x = createTask({ title: t.title + (p.part ? ` (${p.part})` : ''), desc, due: p.due, time: p.time, project: plan.project, priority: t.priority || 3 });
      x.mins = p.mins; made.push(x.id);
    }
    if (remindOn(plan)) { const x = createTask({ title: trString('Finish by') + ' ' + new Date(plan.finishBy + 'T00:00').toLocaleDateString(LC(), { day: 'numeric', month: 'short' }) + ': ' + plan.project, due: remindOn(plan), time: '09:00', remind: 0, project: plan.project, priority: 2 }); x.mins = 15; made.push(x.id); Remind.ask(); }
    plan.state = 'done'; plan.made = made; plan.newProject = !had;
    Hands.note('Plan created', plan.project + ' · ' + made.length + ' tasks'); commit();
  }
  function undo(plan) {
    S.tasks = S.tasks.filter(t => !(plan.made || []).includes(t.id));
    if (plan.newProject && !S.tasks.some(t => t.project === plan.project)) S.projects = S.projects.filter(p => p.name !== plan.project);
    plan.state = 'undone'; Hands.note('Plan undone', plan.project); commit();
  }

  function card(plan) {
    const wait = plan.state === 'wait';
    const redo = () => { schedule(plan); save(); App.render(); };
    const input = (t, key, props) => el('input', Object.assign({ value: t[key], 'data-user': '', onchange: e => {
      const v = e.target.value;
      if (key === 'hours') { t.hours = Math.max(0.25, num(v)); if (t.guess) delete t.guess; else if (t.basis) t.basis = ''; } else if (key === 'people') t.people = Math.max(1, Math.round(num(v))); else if (key === 'title') t.title = text(v, 120) || t.title; else t[key] = v;
      redo();
    } }, props));
    const when = t => plan.parts.filter(p => p.of === t.id).map(p => new Date(p.due + 'T00:00').toLocaleDateString(LC(), { weekday: 'short', day: 'numeric', month: 'short' }) + (p.time && (plan.from || t.time) ? ' ' + p.time : '')).filter((x, i, a) => a.indexOf(x) === i).join(', ');   // no times before the start of the day is known
    const hours = plan.tasks.reduce((s, t) => s + t.hours, 0), people = Math.max(...plan.tasks.map(t => t.people));
    return el('div', { class: 'aplan ' + plan.state },
      el('div', { class: 'aplan-head' }, el('b', { 'data-user': '' }, plan.project), el('small', { 'data-user': '' }, `${Math.round(hours * 10) / 10} h · max ${people} 👤`)),
      plan.summary ? el('p', { 'data-user': '' }, plan.summary) : null,
      plan.tasks.map(t => el('div', { class: 'aplan-task' },
        wait ? [el('div', { class: 'aplan-line' }, input(t, 'title', { class: 'grow' }), el('button', { class: 'ghost small', title: 'Remove', 'aria-label': 'Remove', onclick: () => { plan.tasks = plan.tasks.filter(x => x !== t); if (!plan.tasks.length) plan.state = 'skip'; redo(); } }, '✕')),
          el('div', { class: 'aplan-line' }, el('label', {}, 'Hours', input(t, 'hours', { type: 'number', step: '0.5', min: 0.25 })), el('label', {}, 'People', input(t, 'people', { type: 'number', min: 1 })), el('label', {}, 'Date', input(t, 'due', { type: 'date' })), el('label', {}, 'Time', input(t, 'time', { type: 'time' })))]
          : el('b', { 'data-user': '' }, t.title),
        el('small', { 'data-user': '' }, [when(t), t.basis].filter(Boolean).join(' · ')), t.guess && wait ? el('small', { class: 'guess' }, 'Estimated hours, please check') : null)),
      wait ? el('div', { class: 'aplan-line' }, el('label', {}, 'Hours a day', el('input', { type: 'number', step: '0.5', min: 1, max: 16, value: workDay(plan.hoursPerDay), onchange: e => { plan.hoursPerDay = workDay(e.target.value); redo(); } })),
        el('label', {}, 'Day starts', el('input', { type: 'time', value: plan.from || '', class: needsStart(plan) ? 'need' : '', onchange: e => { if (clock(e.target.value)) { plan.from = e.target.value; redo(); } } })),
        el('label', {}, 'Finish by', el('input', { type: 'date', value: plan.finishBy || '', onchange: e => { plan.finishBy = day(e.target.value); redo(); } })),
        el('label', {}, 'Drive one way (min)', el('input', { type: 'number', step: '5', min: 0, max: 240, value: plan.drive || 0, onchange: e => { plan.drive = Math.max(0, Math.min(240, Math.round(num(e.target.value)))); redo(); } }))) : null,
      wait && needsStart(plan) ? el('p', { class: 'hint err' }, 'Enter what time the day starts.') : null,
      plan.finishBy && lastDay(plan) > plan.finishBy ? el('p', { class: 'hint err' }, 'This runs past the finish date. Add hours, people or weekends.') : null,
      wait ? el('label', { class: 'check' }, el('input', { type: 'checkbox', checked: plan.weekends, onchange: e => { plan.weekends = e.target.checked; redo(); } }), 'Include weekends') : null,
      wait && plan.finishBy ? el('label', { class: 'check' }, el('input', { type: 'checkbox', checked: !!remindOn(plan), onchange: e => { plan.remindDays = e.target.checked ? 2 : 0; redo(); } }), 'Remind me before the finish date', remindOn(plan) ? el('small', { 'data-user': '' }, ' 🔔 ' + new Date(remindOn(plan) + 'T00:00').toLocaleDateString(LC(), { day: 'numeric', month: 'short' })) : null) : null,
      plan.questions.length ? el('div', { class: 'aplan-q' }, el('small', {}, 'Still unclear'), plan.questions.map(q => el('p', { 'data-user': '' }, q))) : null,
      el('div', { class: 'act' },
        wait ? [el('button', { class: 'primary small', onclick: () => { create(plan); App.render(); } }, 'Create tasks'), el('button', { class: 'ghost small', onclick: () => { plan.state = 'skip'; save(); App.render(); } }, 'Discard')]
          : plan.state === 'done' ? [el('i', {}, '✓'), el('span', {}, 'Added to Tasks and Calendar'), el('button', { class: 'ghost small', onclick: () => { undo(plan); App.render(); } }, 'Undo')]
          : el('i', {}, plan.state === 'undone' ? 'Undone' : 'Skipped')));
  }

  const TOOL = { type: 'function', function: { name: 'propose_plan', description: 'Show the person a draft project plan that they edit and confirm. Use it to turn a job (from an email or message) into tasks. Only when every size, work rate and team size is known from them, the email or memory; otherwise ask first.', parameters: { type: 'object', properties: {
    project: { type: 'string' }, summary: { type: 'string', description: 'client, place, deadline' },
    finishBy: { type: 'string', description: 'the date the job must be finished YYYY-MM-DD, taken from the email or the person' }, hoursPerDay: { type: 'number', description: 'length of a work day in hours, only as the person said; otherwise ask first' }, start: { type: 'string', description: 'first possible day YYYY-MM-DD' },
    weekends: { type: 'boolean', description: 'may work be planned on Saturday and Sunday; only as the person said, otherwise ask first' },
    tasks: { type: 'array', items: { type: 'object', properties: { title: { type: 'string' }, amount: { type: 'number', description: 'size of the work, e.g. 80 for 80 m2' }, rate: { type: 'string', description: 'work rate per hour for that size, e.g. 8-10' }, times: { type: 'integer', description: 'how often, e.g. 2 for two coats' }, hours: { type: 'number', description: 'total work hours, only for work without a size and rate' }, people: { type: 'integer' }, due: { type: 'string', description: 'only if a fixed day was given' }, time: { type: 'string' }, notes: { type: 'string' }, basis: { type: 'string', description: 'how the hours were worked out, e.g. 80 m2 / 10 m2 per hour' } }, required: ['title'] } },
    questions: { type: 'array', items: { type: 'string' }, description: 'things still unclear that do not change the hours' } }, required: ['project', 'tasks'] } } };
  return { lengths, sameAs, guesses, said, needsStart, draft, adjust, schedule, create, undo, card, TOOL };
})();

// ---- "Hey Anna": off unless switched on. With Speaches it is heard on this computer; without it the browser's own speech service is used. ----
const Wake = (() => {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let rec = null, stop = null, opening = false, armed = 0, failed = false;
  // in the Windows app she also listens while the window is behind others
  const wanted = () => !!(anna().voice.wake && !failed && (window.groDesktop || !document.hidden) && !AnnaUI.listening && !AnnaUI.speaking && !Brain.options().off && !(window.GROVault && window.GROVault.locked && window.GROVault.locked()));
  // "Hey Anna" as speech recognition writes it, at the start of what is said
  const HEY = /^\W*(?:(?:oh|um|uh|so|and)\W+)?(?:hey|hi|hay|hei|hallo|hello|okay|ok)\W+(?:h?ann?ah?|anne|enna|ana)\b[\s,.!?:-]*(.*)$/i;
  function heard(said) {
    const hit = String(said).match(HEY); let command = hit ? hit[1].trim() : (Date.now() < armed ? said.trim() : null);
    if (command === null) return false;
    if (/^\W*$/.test(command)) command = '';
    armed = 0; release(); if (location.hash !== '#anna') location.hash = '#anna'; AnnaUI.chat = true;
    if (window.groDesktop && window.groDesktop.front) window.groDesktop.front();
    setTimeout(() => Talk.begin(command), 120); return true;
  }
  function release() { if (rec) { const r = rec; rec = null; r.abort(); } if (stop) { stop(); stop = null; } }
  async function check() {
    if (!wanted()) return release();
    if (rec || stop || opening) return;
    opening = true; const local = await Speech.available(); opening = false; if (!wanted()) return;
    if (local) { opening = true; const off = await Speech.watch(heard); opening = false; if (!off) { failed = true; toast('Microphone permission was refused.'); return; } if (!wanted()) return off(); stop = off; return; }
    if (!SR || window.groDesktop) return;
    const r = new SR(); r.lang = anna().voice.lang || 'en-US'; r.continuous = true; r.interimResults = false;
    r.onresult = e => { for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) heard(e.results[i][0].transcript); };
    r.onerror = e => { if (['not-allowed', 'service-not-allowed', 'audio-capture'].includes(e.error)) { failed = true; toast('Microphone permission was refused.'); } };
    r.onend = () => { if (rec === r) rec = null; };
    try { r.start(); rec = r; } catch (e) {}
  }
  setInterval(() => { check().catch(() => { opening = false; }); }, 1500);
  return { heard, on: () => !!(rec || stop), retry: () => { failed = false; }, release };
})();
