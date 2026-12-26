// Task reminders, set on each task. They work while GRO is open and unlocked, also when minimised: a locked GRO cannot
// read your data. Anything missed while it was closed or locked today is shown when you come back.
const Remind = (() => {
  const read = (k, other) => { try { return JSON.parse(localStorage.getItem(k)) ?? other; } catch (e) { return other; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  // kept on each device, not synced
  const options = () => Object.assign({ on: true, sound: true }, read('gro-remind', {}));
  const set = v => write('gro-remind', Object.assign(options(), v));
  const can = () => 'Notification' in window;
  const at = (day, time) => new Date(day + 'T' + time + ':00').getTime();
  let audio = null;
  // a soft two-note chime
  function chime() {
    try {
      audio = audio || new AudioContext(); audio.resume();
      [[880, 0], [1175, 0.18]].forEach(([hz, when]) => {
        const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + when;
        o.frequency.value = hz; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.18, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
        o.connect(g); g.connect(audio.destination); o.start(t); o.stop(t + 0.55);
      });
    } catch (e) {}
  }
  const open = () => { window.focus(); location.hash = '#today'; };
  async function system(title, body, tag) {
    if (!can() || Notification.permission !== 'granted') return false;
    const extra = { body, tag, icon: 'icon-192.png', silent: true };
    try {
      // phones only allow notifications through the app's background helper
      const worker = !window.groDesktop && navigator.serviceWorker && await navigator.serviceWorker.getRegistration();
      if (worker && worker.active) await worker.showNotification(title, extra);
      else { const n = new Notification(title, extra); n.onclick = () => { open(); n.close(); }; }
      return true;
    } catch (e) { return false; }
  }
  // one message and one chime inside GRO, however many are due; outside it each gets its own notification
  function show(list) {
    toast(list.length === 1 ? list[0].title + ' · ' + list[0].body : list.map(x => x.title).join(' · '), 'Open', open);
    if (options().sound) chime();
    return Promise.all(list.map(x => system(x.title, x.body, [x.key].flat()[0]))).then(sent => sent.every(Boolean));
  }
  // what is due now: a list of { key, title, body }
  function due(now, done) {
    const out = [], missed = [], day = today();
    for (const t of S.tasks) {
      if (t.done || !t.due || !hasRemind(t.remind)) continue;
      const time = t.time || '09:00', start = at(t.due, time), from = start - t.remind * 60000, key = [t.id, t.due, time, t.remind].join('|');
      if (!(now >= from) || done.includes(key)) continue;
      if (now < start + 5 * 60000) {
        const mins = Math.ceil((start - now) / 60000);
        out.push({ key, title: t.title, body: mins <= 0 ? `Starts now, ${time}` : mins <= 90 ? `In ${mins} min, at ${time}` : `Coming up: ${dueText(t)}` });
      } else if (t.due === day) missed.push({ key, title: t.title });
    }
    if (missed.length) out.push({ key: missed.map(x => x.key), title: missed.length === 1 ? 'Missed reminder' : `${missed.length} missed reminders`, body: missed.slice(0, 3).map(x => x.title).join(', ') });
    return out;
  }
  function check(now = Date.now()) {
    if (!options().on || typeof S === 'undefined' || !S.tasks) return;
    const done = read('gro-reminded', []), list = due(now, done);
    if (!list.length) return;
    write('gro-reminded', done.concat(list.flatMap(x => x.key)).slice(-400));
    show(list);
  }
  // asked when you first set a reminder
  async function ask() {
    if (can() && Notification.permission === 'default') await Notification.requestPermission();
  }
  const allow = () => ask().then(() => App.render());
  async function test() {
    if (can() && Notification.permission === 'default') await Notification.requestPermission();
    const sent = await show([{ key: 'test', title: 'Test reminder', body: 'This is how GRO reminds you.' }]);
    if (!sent) toast('Only the message inside GRO can be shown. Allow notifications for GRO to see them outside it.');
    else App.render();
  }
  function panel() {
    const o = options(), state = !can() ? 'This device cannot show notifications.' : Notification.permission === 'granted' ? 'Notifications are allowed.' : Notification.permission === 'denied' ? 'Notifications are blocked. Allow them for GRO in your browser or Windows settings.' : 'Notifications are not allowed yet.';
    const tick = (key, label) => el('label', { class: 'check' }, el('input', { type: 'checkbox', checked: o[key], onchange: e => { set({ [key]: e.target.checked }); App.render(); } }), label);
    return el('div', { class: 'sblock' }, el('section', { class: 'scard' },
      tick('on', 'Show task reminders on this device'),
      tick('sound', 'Play a sound'),
      el('p', { class: 'hint' }, state),
      el('div', { class: 'srow' },
        can() && Notification.permission === 'default' ? el('button', { class: 'primary', type: 'button', onclick: allow }, 'Allow notifications') : null,
        el('button', { type: 'button', onclick: test }, 'Send a test reminder')),
      el('p', { class: 'hint' }, 'Set a reminder on a task in Tasks. Reminders work while GRO is open, also minimised. When GRO is closed or locked, you see what you missed today once you are back.')));
  }
  setTimeout(() => { try { check(); } catch (e) {} }, 4000);
  setInterval(() => { try { check(); } catch (e) {} }, 20000);
  return { check, due, ask, panel, options, set, test };
})();
