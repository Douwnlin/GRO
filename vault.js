// GRO vault: keeps the saved data encrypted on this device (AES-256-GCM, key from a passphrase via PBKDF2-SHA256).
// The passphrase and key live only in this page's memory. Nothing readable is written to the browser's storage.
(function () {
  'use strict';
  if (window.top !== window.self) { document.body.textContent = 'GRO cannot run inside another page.'; return; }
  const KEY = 'myhub-v2', LEGACY = 'myhub-v1', VKEY = 'gro-vault', CFG = 'gro-vault-cfg';
  const ITER = 600000;
  const SCRIPTS = ['chat', 'parse', 'calc', 'planner', 'store', 'tasks', 'today', 'notes', 'money', 'track', 'mail', 'anna', 'look', 'lang', 'settings', 'app', 'pwa'];
  const LS = window.localStorage, gi = Storage.prototype.getItem, si = Storage.prototype.setItem, ri = Storage.prototype.removeItem;
  const raw = { get: k => gi.call(LS, k), set: (k, v) => si.call(LS, k, v), del: k => ri.call(LS, k) };
  const HASHES = /*INTEGRITY*/{"chat": "8cb36d6703093039a13a2f4accfa58999615801927688be04b6f672d6cab11d6", "parse": "647fd6f262b148df7c87ec3d0f9c94460d102aa5f84beaf107c54f7a1a0dba7d", "calc": "a10e92f4f8bb85a30d53ea6071ec8bc8cab931b34dde28cb06d89db3a869f8d7", "planner": "738b13a6443b8eda5dc000c958e6e0749fb853c62e23c1c2ac1d5c6e07ee4181", "store": "6c9d67a3e4e30829a268f79d2469639fb362e5ab784d278ebb1c707c910e81e6", "tasks": "f757bb6642a1a1a3263dcb25548a3f8daca0e5f46a446cc7997f080b3924ae56", "today": "98fae6619d606ff5c53e2d6056cce97710ca3b4f4139b71ff1f2e06298f44d36", "notes": "89977437876b83ceb1056f3c66cc0f4757a255ee861fbb72add72fa76b35e5fb", "money": "7580085b49cefb7e0225ae1daeb3942faa6eb8b16a4b9c6dc987c3c53e721b8d", "track": "ce6370325718f14b148ae1311385b8f685e357dd827156c84b4925ad12486385", "mail": "9d28724c345d944a3ac70a409161dffefa8fde2cdca43899098b049ad254731b", "anna": "3e18c6bdf4e7e21d99e30d0ab92077f6dda7a198dc7e51e1e5cbfd6610ab3b46", "look": "3798c3cb1b4c06a8851b6676a1ff26f073fa2c13c2d5f4cdd02d302c1db4e96d", "lang": "f15125cd2f58b75c199ceb464d1cee88a792cb1972f2ea0d1b20e0c59acd6ca6", "settings": "ba8fbd074caa4d0c6b2437524ed12e2bb253dfc053c5fcdac31faee82e1d6d7d", "app": "3b89d724c2953f151dbbab9858f057dffb25f39123a04dc908504c3734eacf61", "pwa": "54419e7eea74ba5b3cd9e7c771bbaf1e7efa707f08eff4498365ea7e985b792b"}/*END*/; // SHA-256 of every app file, filled in when the package is built
  let integrity = { ok: null, bad: [], count: 0 };
  const LOGK = 'gro-vault-log', FAILK = 'gro-vault-fail';
  const logRead = () => { try { return JSON.parse(raw.get(LOGK)) || []; } catch (e) { return []; } };
  const logAdd = (e) => { try { const l = logRead(); l.push({ t: Date.now(), e }); raw.set(LOGK, JSON.stringify(l.slice(-60))); } catch (x) {} };
  const failRead = () => { try { return Object.assign({ n: 0, until: 0, since: 0 }, JSON.parse(raw.get(FAILK))); } catch (e) { return { n: 0, until: 0, since: 0 }; } };
  const failWrite = f => { try { raw.set(FAILK, JSON.stringify(f)); } catch (e) {} };
  const hex = buf => Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
  async function verifyFiles() {
    const names = Object.keys(HASHES); integrity = { ok: true, bad: [], count: names.length };
    if (!names.length) { integrity.ok = null; return; }
    await Promise.all(names.map(async n => {
      try { const r = await fetch(n + '.js', { cache: 'no-cache' }); const h = hex(await crypto.subtle.digest('SHA-256', await r.arrayBuffer())); if (h !== HASHES[n]) throw 0; }
      catch (e) { integrity.ok = false; integrity.bad.push(n + '.js'); }
    }));
  }
  const enc = new TextEncoder(), dec = new TextDecoder();
  const b64 = u => { let s = ''; new Uint8Array(u).forEach(c => s += String.fromCharCode(c)); return btoa(s); };
  const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  let cryptoKey = null, salt = null, mem = null, timer = null, writing = Promise.resolve(), ver = 0, locking = false;

  async function derive(pass, saltBytes, iter) {
    const base = await crypto.subtle.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: saltBytes, iterations: iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  async function seal(text) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode('gro1') }, cryptoKey, enc.encode(text));
    return JSON.stringify({ v: 1, it: ITER, s: b64(salt), iv: b64(iv), ct: b64(ct) });
  }
  async function open(blob, key) {
    const o = JSON.parse(blob);
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(o.iv), additionalData: enc.encode('gro1') }, key, unb64(o.ct));
    return dec.decode(pt);
  }
  function persist(now) {
    clearTimeout(timer);
    const run = () => { const my = ++ver, text = mem; writing = writing.then(async () => { if (my !== ver || !cryptoKey || text == null) return; try { raw.set(VKEY, await seal(text)); } catch (e) {} }); return writing; };
    if (now) return run();
    timer = setTimeout(run, 200);
  }
  // From here on the rest of GRO saves through this shim, so the plain copy never reaches the disk.
  function installShim() {
    Storage.prototype.getItem = function (k) { return this === LS && k === KEY ? mem : gi.call(this, k); };
    Storage.prototype.setItem = function (k, v) { if (this === LS && k === KEY) { mem = String(v); persist(); } else si.call(this, k, v); };
    Storage.prototype.removeItem = function (k) { if (this === LS && k === KEY) { mem = null; } else ri.call(this, k); };
  }
  const cfg = () => { try { return Object.assign({ lock: 15, blur: false }, JSON.parse(raw.get(CFG))); } catch (e) { return { lock: 15, blur: false }; } };
  function lockNow(why) {
    if (locking) return; locking = true; logAdd(typeof why === 'string' ? why : 'lock');
    persist(true).finally(() => location.reload());
  }
  let idle = null, hiddenAt = 0;
  function armIdle() {
    clearTimeout(idle); const m = cfg().lock; if (!m) return;
    idle = setTimeout(() => lockNow('idle'), m * 60000);
  }
  function watchIdle() {
    ['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach(ev => addEventListener(ev, armIdle, { passive: true }));
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { hiddenAt = Date.now(); persist(true); if (cfg().blur) lockNow('blur'); }
      else { const m = cfg().lock; if (m && hiddenAt && Date.now() - hiddenAt > m * 60000) lockNow('idle'); else armIdle(); }
    });
    addEventListener('pagehide', () => persist(true));
    addEventListener('keydown', e => { if (e.ctrlKey && e.shiftKey && (e.key === 'L' || e.key === 'l')) { e.preventDefault(); lockNow('panic'); } });
    armIdle();
  }
  // Another tab saved: take its copy, or lock if the passphrase was changed there.
  addEventListener('storage', async e => {
    if (e.key !== VKEY || !cryptoKey || !e.newValue) return;
    try {
      const o = JSON.parse(e.newValue);
      if (o.s !== b64(salt)) { locking = true; location.reload(); return; }
      const plain = await open(e.newValue, cryptoKey);
      if (plain === mem) return;
      mem = plain;
      dispatchEvent(new StorageEvent('storage', { key: KEY, newValue: plain }));
    } catch (err) {}
  });

  function boot() {
    let i = 0;
    const next = () => {
      if (i >= SCRIPTS.length) return;
      const n = SCRIPTS[i++], s = document.createElement('script'); s.src = n + '.js'; if (HASHES[n]) { s.integrity = 'sha256-' + b64(Uint8Array.from(HASHES[n].match(/../g).map(h => parseInt(h, 16)))); s.crossOrigin = 'anonymous'; } s.onload = next; s.onerror = next; document.body.appendChild(s);
    };
    next();
  }
  function done(plain, key, saltBytes) {
    cryptoKey = key; salt = saltBytes; mem = plain; installShim(); persist(true);
    const ui = document.getElementById('vault'); if (ui) ui.remove();
    const f = failRead(); logAdd('unlock'); failWrite({ n: 0, until: 0, since: f.since });
    window.GROVault.missed = f.n;
    watchIdle(); boot();
  }

  // ---- lock screen ----
  function screen(title, lines, fields, button, extra, onSubmit) {
    const root = document.createElement('div'); root.id = 'vault';
    const f = document.createElement('form'); f.className = 'vbox'; f.autocomplete = 'off';
    const h = document.createElement('h1'); h.textContent = title; f.appendChild(h);
    lines.forEach(t => { const p = document.createElement('p'); p.textContent = t; f.appendChild(p); });
    const inputs = fields.map(([ph, ac]) => { const i = document.createElement('input'); i.type = 'password'; i.placeholder = ph; i.autocomplete = ac; i.setAttribute('data-user', ''); f.appendChild(i); return i; });
    const msg = document.createElement('p'); msg.className = 'vmsg'; f.appendChild(msg);
    const b = document.createElement('button'); b.type = 'submit'; b.className = 'vbtn'; b.textContent = button; f.appendChild(b);
    if (extra) f.appendChild(extra);
    f.onsubmit = async ev => {
      ev.preventDefault(); b.disabled = true; msg.textContent = 'Working…';
      try { await onSubmit(inputs.map(i => i.value), s => { msg.textContent = s; }); } catch (e) { msg.textContent = 'Something went wrong.'; }
      b.disabled = false;
    };
    root.appendChild(f); document.body.appendChild(root); if (inputs[0]) inputs[0].focus();
  }
  function weak(p) {
    const l = p.toLowerCase();
    if (/^(.)\1+$/.test(p) || /^(0123456789|1234567890|abcdefghij|qwertyuiop)/.test(l)) return 'That passphrase is too easy to guess.';
    if (['password', 'passphrase', 'letmein', 'iloveyou', 'qwerty', 'welcome', 'admin', 'gro'].some(w => l.replace(/[^a-z]/g, '') === w || l === w)) return 'That passphrase is too common.';
    if (new Set(p).size < 5) return 'Use more different characters.';
    return '';
  }
  async function setup(legacyText) {
    screen('Protect your GRO data',
      ['Choose a passphrase. Your data is encrypted on this device with it, so nobody who gets hold of the device or the browser files can read it.',
       'There is no recovery: if you forget the passphrase, the data cannot be opened. Use at least 10 characters, ideally a few words.'],
      [['New passphrase', 'new-password'], ['Repeat passphrase', 'new-password']], 'Encrypt and start', null,
      async ([a, b], say) => {
        if (a.length < 10) return say('Use at least 10 characters.');
        const w = weak(a); if (w) return say(w);
        if (a !== b) return say('The two passphrases are different.');
        const sl = crypto.getRandomValues(new Uint8Array(16)), key = await derive(a, sl, ITER);
        cryptoKey = key; salt = sl;
        const plain = legacyText || '{}';
        raw.set(VKEY, await seal(plain));
        raw.del(KEY); raw.del(LEGACY); // the unencrypted copies are removed
        done(plain, key, sl);
      });
  }
  function unlock(blob) {
    const erase = document.createElement('button'); erase.type = 'button'; erase.className = 'vlink'; erase.textContent = 'Forgot the passphrase? Erase everything';
    erase.onclick = () => { if (prompt('This permanently deletes all GRO data on this device. Type ERASE to confirm.') === 'ERASE') { logAdd('erase'); raw.del(VKEY); raw.del(KEY); raw.del(LEGACY); location.reload(); } };
    screen('GRO is locked', ['Enter your passphrase to open your data.'], [['Passphrase', 'current-password']], 'Unlock', erase, async ([p], say) => {
      const fl = failRead(), wait = fl.until - Date.now(); if (wait > 0) return say('Wait ' + Math.ceil(wait / 1000) + ' s before trying again.');
      const o = JSON.parse(blob), sl = unb64(o.s);
      try {
        const key = await derive(p, sl, o.it || ITER); const plain = await open(blob, key); done(plain, key, sl);
      } catch (e) { const n = fl.n + 1; failWrite({ n, since: fl.since || Date.now(), until: n >= 3 ? Date.now() + Math.min(900000, 2000 * 2 ** (n - 3)) : 0 }); logAdd('fail'); say('Wrong passphrase.' + (n >= 3 ? ' Locked out for a while.' : '')); }
    });
  }

  // ---- used by Settings > Security ----
  window.GROVault = {
    enabled: true,
    lock: lockNow,
    missed: 0,
    getLog: logRead,
    clearLog: () => raw.del(LOGK),
    integrity: () => integrity,
    getBlur: () => !!cfg().blur,
    setBlur: v => { raw.set(CFG, JSON.stringify(Object.assign(cfg(), { blur: !!v }))); },
    getLock: () => cfg().lock,
    setLock: m => { raw.set(CFG, JSON.stringify(Object.assign(cfg(), { lock: +m }))); armIdle(); },
    async change(oldP, newP) {
      if (newP.length < 10) throw new Error('Use at least 10 characters.');
      try { await open(raw.get(VKEY), await derive(oldP, salt, ITER)); } catch (e) { throw new Error('The current passphrase is wrong.'); }
      const sl = crypto.getRandomValues(new Uint8Array(16)); cryptoKey = await derive(newP, sl, ITER); salt = sl;
      await persist(true); logAdd('change');
    },
    backup() { logAdd('backup'); const blob = new Blob([raw.get(VKEY) || ''], { type: 'application/json' }), a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'GRO-encrypted-backup-' + new Date().toISOString().slice(0, 10) + '.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
  };

  if (!window.crypto || !crypto.subtle) { document.body.textContent = 'This browser cannot encrypt data here. Open GRO from its https link.'; return; }
  const blob = raw.get(VKEY);
  verifyFiles().then(() => {
    if (integrity.ok === false) {
      screen('GRO files do not match', ['One or more app files were changed or damaged: ' + integrity.bad.join(', ') + '.', 'Do not enter your passphrase. Reload the page. If this stays, the place the app is hosted may have been tampered with, or an update is half uploaded.'], [], 'Reload', null, () => location.reload());
      return;
    }
    if (blob) unlock(blob); else setup(raw.get(KEY));
  });
})();
