'use strict';
// The one way from Anna's core to a model. It picks the model, covers what must not leave this computer, adds up the cost
// and stops a handed-over job at its limits. Models are only settings here, so another provider or an own server fits in.
const Link = (() => {
  const HOME = ['localhost', '127.0.0.1', '[::1]'];
  // EUR per million tokens: new input, repeated input, output. Peak prices, so the shown cost is rather too high than too low.
  const START = {
    scaleway: { name: 'DeepSeek through Scaleway', url: 'https://api.scaleway.ai/v1', model: 'deepseek-v4.1-flash-1214', price: [0.6, 0.12, 1.8] },
    deepseek: { name: 'DeepSeek', url: 'https://api.deepseek.com', model: 'deepseek-flash', price: [0.3, 0.006, 1.2] },
    local: { name: 'Qwen on this PC', url: 'http://localhost:11434/v1', model: '', price: [0, 0, 0] }
  };
  // every provider keeps its own model name, address and key, also when another one is chosen
  function state(box) {
    const l = box.link = box.link || {};
    l.main = l.main || 'scaleway'; l.with = l.with || {};
    for (const k in START) l.with[k] = Object.assign({}, START[k], l.with[k]);
    return l;
  }
  const isHome = url => { try { return HOME.includes(new URL(url).hostname); } catch (e) { return false; } };
  // online models only over https, the local one only on this computer
  function usable(p, id) {
    if (!p || !p.url || !p.model) return false;
    try { const u = new URL(p.url); if (u.username || u.password) return false; return id === 'local' ? isHome(p.url) : u.protocol === 'https:' && !!p.key; } catch (e) { return false; }
  }
  // Only the chosen model is used. A second one stands in only if the person asked for that (l.standIn), so nobody gets a weaker answer unnoticed.
  function order(l, o = {}) {
    const all = o.private || o.offline ? ['local'] : [l.main].concat(l.standIn || []);
    return [...new Set(all)].filter(id => usable(l.with[id], id));
  }

  const luhn = d => [...d].reverse().reduce((s, c, i) => s + (i % 2 ? (c * 2 > 9 ? c * 2 - 9 : c * 2) : +c), 0) % 10 === 0;
  const iban = v => { const x = v.replace(/ /g, ''); let r = 0; for (const c of x.slice(4) + x.slice(0, 4)) for (const d of String(parseInt(c, 36))) r = (r * 10 + +d) % 97; return x.length >= 15 && x.length <= 34 && r === 1; };
  // Covers a talk for an online model. Secrets are gone for good; addresses and numbers get a stand-in that is put back in the answer.
  function cover(messages, names = []) {
    const there = new Map(), back = new Map(), count = {};
    const stand = (kind, v) => { if (!there.has(v)) { const s = '[' + kind + ' ' + (count[kind] = (count[kind] || 0) + 1) + ']'; there.set(v, s); back.set(s, v); } return there.get(v); };
    const people = [...new Set(names.map(n => String(n).trim()).filter(n => n.length > 2))].sort((a, b) => b.length - a.length);
    const one = t => {
      let s = String(t)
        .replace(/\b(sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|AIza[0-9A-Za-z_-]{30,}|xox[bap]-[A-Za-z0-9-]{10,})/g, '[hidden key]')
        .replace(/\b((?:password|passwort|kennwort|passphrase|passcode|pin|tan|otp|(?:verification|security|login|sign-in|one-time|bestätigungs) ?-?code)(?:\s*(?::|=)\s*|\s+(?:is|ist|lautet)\s*:?\s*))([^\s,;"'\\]{3,})/gi, '$1[hidden]')
        .replace(/\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){2,7}(?: ?[A-Z0-9]{1,3})?\b/g, v => iban(v) ? stand('account', v) : v)
        .replace(/\b\d(?:[ -]?\d){12,18}\b/g, v => luhn(v.replace(/\D/g, '')) ? '[hidden card number]' : v)
        .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, v => stand('address', v))
        .replace(/(?<![\w.])(?:\+|00)\d(?:[ /()-]?\d){7,13}(?!\w)|(?<![\w.:-])0\d{2,4}[ /-]\d(?:[ -]?\d){4,9}(?!\w)/g, v => stand('phone', v));
      for (const n of people) s = s.replace(new RegExp('(?<![\\p{L}\\d])' + n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![\\p{L}\\d])', 'gu'), v => stand('person', v));
      return s;
    };
    const put = t => typeof t === 'string' ? t.replace(/\[(?:account|address|phone|person) \d+\]/g, s => back.has(s) ? back.get(s) : s)
      : Array.isArray(t) ? t.map(put) : t && typeof t === 'object' ? Object.fromEntries(Object.entries(t).map(([k, v]) => [k, put(v)])) : t;
    return { messages: messages.map(m => ({ role: m.role, content: one(m.content) })), put, covered: back.size };
  }

  const cost = (p, u = {}) => { const hit = u.prompt_cache_hit_tokens || (u.prompt_tokens_details || {}).cached_tokens || 0, all = u.prompt_tokens || 0; return (Math.max(0, all - hit) * p.price[0] + hit * p.price[1] + (u.completion_tokens || 0) * p.price[2]) / 1e6; };
  // the most a call can cost, before it is made
  const worst = (p, messages, max) => (messages.reduce((n, m) => n + String(m.content).length, 0) / 2.5 * p.price[0] + max * p.price[2]) / 1e6;

  // The limits of one handover. Only a handover has them; normal talk just adds up what it cost.
  function handover({ eur, steps, minutes }, clock = Date.now) {
    const num = (v, name) => { if (!(Number.isFinite(v) && v >= 0)) throw new Error('A handover needs a limit for ' + name + '.'); return v; };
    const cap = { eur: num(eur, 'cost'), steps: num(steps, 'steps'), minutes: num(minutes, 'time') }, began = clock(); let spent = 0, done = 0, stopped = '';
    return {
      check(next = 0) {
        if (!stopped && done >= cap.steps) stopped = 'steps'; if (!stopped && clock() - began >= cap.minutes * 6e4) stopped = 'time'; if (!stopped && spent + next > cap.eur) stopped = 'cost';
        return stopped;
      },
      add(e) { spent += e; done++; }, stop() { stopped = stopped || 'you'; },
      get now() { return { spent, steps: done, minutes: (clock() - began) / 6e4, stopped, cap: Object.assign({}, cap) }; }
    };
  }

  // What is left on the online account, in dollars. DeepSeek can tell; for others it stays unknown until they refuse.
  const CNY = 7.3, LOW = 1;
  async function credit(l, o = {}) {
    const p = l.with[l.main], go = o.web || ((...a) => fetch(...a)); if (l.main !== 'deepseek' || !usable(p, l.main)) return { left: null, text: '' };
    try {
      const r = await go(new URL('/user/balance', p.url).href, { method: 'GET', headers: { authorization: 'Bearer ' + p.key }, credentials: 'omit', cache: 'no-store', redirect: 'error', referrerPolicy: 'no-referrer' });
      if (r.status !== 200) return { left: null, text: '' };
      const j = await r.json(), left = (j.balance_infos || []).reduce((n, b) => n + (parseFloat(b.total_balance) || 0) / (b.currency === 'CNY' ? CNY : 1), 0);
      return { left, text: j.is_available === false || left <= 0 ? 'No credits' : left <= LOW ? 'Only $' + (Math.floor(left * 100) / 100).toFixed(2) + ' credit left' : '' };
    } catch (e) { return { left: null, text: '' }; }
  }

  class Stop extends Error { constructor(why) { super(why); this.why = why; } }
  // One question to a model. o: private, offline, names, job (a handover), max, signal, web (the fetch to use)
  async function ask(l, messages, o = {}) {
    const go = o.web || ((...a) => fetch(...a)), max = o.max || 1500, tried = [];
    const ids = order(l, o); if (!ids.length) throw new Stop(o.private ? 'no model on this PC for private talk' : 'no model is set up');
    for (const id of ids) {
      const p = l.with[id], home = id === 'local', c = home ? { messages, put: x => x, covered: 0 } : cover(messages, o.names);
      if (o.job) { const why = o.job.check(worst(p, c.messages, max)); if (why) throw new Stop(why); }
      try {
        const body = { model: p.model, stream: false, temperature: 0, max_tokens: max, response_format: { type: 'json_object' }, messages: c.messages };
        if (id === 'deepseek') body.thinking = { type: 'disabled' }; else body.reasoning_effort = 'none';
        const r = await go(p.url.replace(/\/+$/, '') + '/chat/completions', { method: 'POST', headers: Object.assign({ 'content-type': 'application/json' }, home ? {} : { authorization: 'Bearer ' + p.key }), body: JSON.stringify(body), signal: o.signal, credentials: 'omit', cache: 'no-store', redirect: 'error', referrerPolicy: 'no-referrer' });
        if (r.status === 402 && !home) throw new Stop('No credits');   // said plainly, not hidden behind a weaker answer
        if (r.status !== 200) throw new Error('answer ' + r.status);
        const j = await r.json(), eur = cost(p, j.usage); if (o.job) o.job.add(eur); l.spent = (l.spent || 0) + eur;
        return { data: c.put(JSON.parse(j.choices[0].message.content)), by: p.name, eur, covered: c.covered, tried };
      } catch (e) { if (o.signal && o.signal.aborted) throw new Stop('you'); if (e instanceof Stop) throw e; tried.push(p.name + ': ' + e.message); }
    }
    throw new Stop('no model could answer (' + tried.join('; ') + ')');
  }
  return { state, order, cover, cost, handover, credit, ask, usable, Stop };
})();
if (typeof module !== 'undefined') module.exports = Link;
