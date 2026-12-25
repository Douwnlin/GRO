// GRO vault: keeps the saved data encrypted on this device (AES-256-GCM, key from a passphrase via PBKDF2-SHA256).
// The passphrase is never stored. With "keep me signed in" the browser keeps a non-extractable copy of the key on this device for 30 days.
// Nothing readable is written to the browser's storage.
(function () {
  'use strict';
  if (window.top !== window.self) { document.body.textContent = 'GRO cannot run inside another page.'; return; }
  const KEY = 'myhub-v2', LEGACY = 'myhub-v1', VKEY = 'gro-vault', CFG = 'gro-vault-cfg';
  const ITER = 600000;
  const SCRIPTS = ['parse', 'calc', 'planner', 'store', 'tasks', 'today', 'notes', 'money', 'food', 'track', 'gmail', 'mail', 'anna-art', 'anna', 'look', 'lang', 'settings', 'app', 'backup', 'sync', 'pwa'];
  const LS = window.localStorage, gi = Storage.prototype.getItem, si = Storage.prototype.setItem, ri = Storage.prototype.removeItem;
  const raw = { get: k => gi.call(LS, k), set: (k, v) => si.call(LS, k, v), del: k => ri.call(LS, k) };
  const HASHES = /*INTEGRITY*/{"parse": "647fd6f262b148df7c87ec3d0f9c94460d102aa5f84beaf107c54f7a1a0dba7d", "calc": "a10e92f4f8bb85a30d53ea6071ec8bc8cab931b34dde28cb06d89db3a869f8d7", "planner": "738b13a6443b8eda5dc000c958e6e0749fb853c62e23c1c2ac1d5c6e07ee4181", "store": "4f885bdc8cf5f4c0a4e104b1e52d637cd66bc050f4314adf4173fd7bf0310431", "tasks": "fd57934879a65a21f1caa1ed90ced11947a3d71c7cd8e12f96aa2ab555557296", "today": "3ad2eccb2bdf67217048cb7c9f5b2f424da8e94a2d0448bcdfe2d857f946ea0b", "notes": "89977437876b83ceb1056f3c66cc0f4757a255ee861fbb72add72fa76b35e5fb", "money": "58c0fbf0f7161c5996204fe22876ca0fc29154ebcdc8464d9c3aed3df5bb2f28", "food": "57c085182be3e7c270672f22996943c15efac416c971dcc77ec786b40bf48caa", "track": "4c4139c9eaeb8f8855b8ddd15d806ac8db73faffaa17cd80e1fb82c6cbfa90f9", "gmail": "03b3462d08620b89b6f6a5d9f7d1fe24a28682304fbb41699fe33b1410e57567", "mail": "5414c54172b1a0f159e9334b9311071b31b19bac14b164ac5a04d2e4db84ec3c", "anna-art": "493f7a84e7df3fdfb7653c23ba49d85a43b0a98900b798343bffa7d068da1035", "anna": "dd3e33690a5c67e9dee9400dbfbae4805f01204d83a3d949a8d55c29be345934", "look": "3798c3cb1b4c06a8851b6676a1ff26f073fa2c13c2d5f4cdd02d302c1db4e96d", "lang": "2a4ca316641c71aedde6f8e1df38cbe74ca2ae0bd9af7dbf61207de68ce6bf0e", "settings": "0b3c06f84846fd735a38b122a05f673e746c74368d8257fa7e8c2e867594715f", "app": "13847924663b8054996707ea76e8f2c498269cece0fc0af84036af22a404b1ea", "backup": "631752e0d4925d6f0dc2145aede7d22888574b24298f32d1c869e7cf1fcd5a82", "sync": "a43bbf74cb9da68a4900fe8c66a5ce5a03101bbc45caaa1b1f265cb566cf1203", "pwa": "54419e7eea74ba5b3cd9e7c771bbaf1e7efa707f08eff4498365ea7e985b792b"}/*END*/; // SHA-256 of every app file, filled in when the package is built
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
  // The lock screen appears before the app loads, so it carries its own small translation table. The language is read from a plain, non-secret copy.
  const VT = {"Protect your GRO data": ["Schütze deine GRO-Daten", "Protege tus datos de GRO", "Protégez vos données GRO", "Proteggi i tuoi dati GRO", "Proteja os seus dados do GRO", "Защитите свои данные GRO", "保护你的 GRO 数据"], "Choose a passphrase. Your data is encrypted on this device with it, so nobody who gets hold of the device or the browser files can read it.": ["Wähle eine Passphrase. Damit werden deine Daten auf diesem Gerät verschlüsselt, sodass niemand sie lesen kann, der an das Gerät oder die Browserdateien gelangt.", "Elige una frase de contraseña. Con ella tus datos se cifran en este dispositivo, así que nadie que consiga el dispositivo o los archivos del navegador podrá leerlos.", "Choisissez une phrase secrète. Vos données sont chiffrées avec elle sur cet appareil : personne ne pourra les lire, même en accédant à l’appareil ou aux fichiers du navigateur.", "Scegli una passphrase. Con essa i tuoi dati vengono cifrati su questo dispositivo, quindi nessuno che ottenga il dispositivo o i file del browser potrà leggerli.", "Escolha uma frase-passe. Com ela os seus dados são cifrados neste dispositivo, por isso ninguém que aceda ao dispositivo ou aos ficheiros do navegador os consegue ler.", "Придумайте парольную фразу. Ею данные шифруются на этом устройстве, поэтому никто, получивший доступ к устройству или файлам браузера, не сможет их прочитать.", "请设置一个口令。你的数据会在此设备上用它加密，即使有人拿到设备或浏览器文件也无法读取。"], "There is no recovery: if you forget the passphrase, the data cannot be opened. Use at least 10 characters, ideally a few words.": ["Es gibt keine Wiederherstellung: Wenn du die Passphrase vergisst, lassen sich die Daten nicht mehr öffnen. Nimm mindestens 10 Zeichen, am besten ein paar Wörter.", "No hay recuperación: si olvidas la frase, los datos no se podrán abrir. Usa al menos 10 caracteres, mejor varias palabras.", "Il n’y a pas de récupération : si vous oubliez la phrase, les données ne pourront plus être ouvertes. Utilisez au moins 10 caractères, idéalement quelques mots.", "Non esiste recupero: se dimentichi la passphrase, i dati non si potranno aprire. Usa almeno 10 caratteri, meglio qualche parola.", "Não há recuperação: se esquecer a frase-passe, os dados não podem ser abertos. Use pelo menos 10 carateres, de preferência algumas palavras.", "Восстановления нет: если вы забудете фразу, данные открыть не удастся. Используйте не менее 10 символов, лучше несколько слов.", "无法找回：忘记口令后数据将无法打开。请至少使用 10 个字符，最好是几个单词。"], "New passphrase": ["Neue Passphrase", "Nueva frase de contraseña", "Nouvelle phrase secrète", "Nuova passphrase", "Nova frase-passe", "Новая парольная фраза", "新口令"], "Repeat passphrase": ["Passphrase wiederholen", "Repite la frase de contraseña", "Répétez la phrase secrète", "Ripeti la passphrase", "Repita a frase-passe", "Повторите парольную фразу", "再次输入口令"], "Encrypt and start": ["Verschlüsseln und starten", "Cifrar y empezar", "Chiffrer et démarrer", "Cifra e inizia", "Cifrar e começar", "Зашифровать и начать", "加密并开始"], "Use at least 10 characters.": ["Verwende mindestens 10 Zeichen.", "Usa al menos 10 caracteres.", "Utilisez au moins 10 caractères.", "Usa almeno 10 caratteri.", "Use pelo menos 10 carateres.", "Используйте не менее 10 символов.", "请至少使用 10 个字符。"], "The two passphrases are different.": ["Die beiden Passphrasen stimmen nicht überein.", "Las dos frases de contraseña son distintas.", "Les deux phrases secrètes sont différentes.", "Le due passphrase sono diverse.", "As duas frases-passe são diferentes.", "Парольные фразы не совпадают.", "两次输入的口令不一致。"], "That passphrase is too easy to guess.": ["Diese Passphrase ist zu leicht zu erraten.", "Esa frase de contraseña es demasiado fácil de adivinar.", "Cette phrase secrète est trop facile à deviner.", "Questa passphrase è troppo facile da indovinare.", "Esta frase-passe é demasiado fácil de adivinhar.", "Эту парольную фразу слишком легко угадать.", "这个口令太容易被猜到。"], "That passphrase is too common.": ["Diese Passphrase ist zu verbreitet.", "Esa frase de contraseña es demasiado común.", "Cette phrase secrète est trop courante.", "Questa passphrase è troppo comune.", "Esta frase-passe é demasiado comum.", "Эта парольная фраза слишком распространена.", "这个口令太常见了。"], "Use more different characters.": ["Verwende mehr verschiedene Zeichen.", "Usa más caracteres distintos.", "Utilisez plus de caractères différents.", "Usa più caratteri diversi.", "Use mais carateres diferentes.", "Используйте больше разных символов.", "请使用更多不同的字符。"], "Working…": ["Einen Moment …", "Un momento…", "Un instant…", "Un momento…", "Um momento…", "Подождите…", "请稍候…"], "Something went wrong.": ["Etwas ist schiefgelaufen.", "Algo salió mal.", "Une erreur s’est produite.", "Qualcosa è andato storto.", "Algo correu mal.", "Что-то пошло не так.", "出错了。"], "GRO is locked": ["GRO ist gesperrt", "GRO está bloqueado", "GRO est verrouillé", "GRO è bloccato", "O GRO está bloqueado", "GRO заблокирован", "GRO 已锁定"], "Enter your passphrase to open your data.": ["Gib deine Passphrase ein, um deine Daten zu öffnen.", "Introduce tu frase de contraseña para abrir tus datos.", "Saisissez votre phrase secrète pour ouvrir vos données.", "Inserisci la passphrase per aprire i tuoi dati.", "Introduza a sua frase-passe para abrir os seus dados.", "Введите парольную фразу, чтобы открыть данные.", "输入口令以打开你的数据。"], "Passphrase": ["Passphrase", "Frase de contraseña", "Phrase secrète", "Passphrase", "Frase-passe", "Парольная фраза", "口令"], "Unlock": ["Entsperren", "Desbloquear", "Déverrouiller", "Sblocca", "Desbloquear", "Разблокировать", "解锁"], "Wrong passphrase.": ["Falsche Passphrase.", "Frase de contraseña incorrecta.", "Phrase secrète incorrecte.", "Passphrase errata.", "Frase-passe errada.", "Неверная парольная фраза.", "口令错误。"], " Locked out for a while.": [" Vorübergehend gesperrt.", " Bloqueado durante un rato.", " Verrouillé pour un moment.", " Bloccato per un po’.", " Bloqueado durante algum tempo.", " Временная блокировка.", " 已暂时锁定。"], "Wait {0} s before trying again.": ["Warte {0} s, bevor du es erneut versuchst.", "Espera {0} s antes de volver a intentarlo.", "Patientez {0} s avant de réessayer.", "Attendi {0} s prima di riprovare.", "Aguarde {0} s antes de tentar novamente.", "Подождите {0} с перед следующей попыткой.", "请等待 {0} 秒后再试。"], "Forgot the passphrase? Erase everything": ["Passphrase vergessen? Alles löschen", "¿Olvidaste la frase? Borrar todo", "Phrase oubliée ? Tout effacer", "Passphrase dimenticata? Cancella tutto", "Esqueceu a frase-passe? Apagar tudo", "Забыли фразу? Стереть всё", "忘记口令？清除所有数据"], "This permanently deletes all GRO data on this device. Type ERASE to confirm.": ["Dadurch werden alle GRO-Daten auf diesem Gerät endgültig gelöscht. Tippe ERASE zur Bestätigung.", "Esto borra de forma permanente todos los datos de GRO en este dispositivo. Escribe ERASE para confirmar.", "Cela supprime définitivement toutes les données GRO de cet appareil. Tapez ERASE pour confirmer.", "Questo elimina definitivamente tutti i dati di GRO su questo dispositivo. Scrivi ERASE per confermare.", "Isto apaga permanentemente todos os dados do GRO neste dispositivo. Escreva ERASE para confirmar.", "Это безвозвратно удалит все данные GRO на этом устройстве. Введите ERASE для подтверждения.", "这将永久删除此设备上的所有 GRO 数据。输入 ERASE 确认。"], "GRO files do not match": ["GRO-Dateien stimmen nicht überein", "Los archivos de GRO no coinciden", "Les fichiers GRO ne correspondent pas", "I file di GRO non corrispondono", "Os ficheiros do GRO não coincidem", "Файлы GRO не совпадают", "GRO 文件不匹配"], "One or more app files were changed or damaged: {0}.": ["Eine oder mehrere App-Dateien wurden verändert oder sind beschädigt: {0}.", "Uno o más archivos de la app se modificaron o dañaron: {0}.", "Un ou plusieurs fichiers de l’appli ont été modifiés ou endommagés : {0}.", "Uno o più file dell’app sono stati modificati o danneggiati: {0}.", "Um ou mais ficheiros da app foram alterados ou danificados: {0}.", "Один или несколько файлов приложения изменены или повреждены: {0}.", "一个或多个应用文件被更改或损坏：{0}。"], "Do not enter your passphrase. Reload the page. If this stays, the place the app is hosted may have been tampered with, or an update is half uploaded.": ["Gib deine Passphrase nicht ein. Lade die Seite neu. Bleibt es so, wurde der Speicherort der App womöglich manipuliert oder ein Update ist nur halb hochgeladen.", "No introduzcas tu frase de contraseña. Recarga la página. Si sigue así, el lugar donde está alojada la app pudo haber sido manipulado o una actualización está a medio subir.", "Ne saisissez pas votre phrase secrète. Rechargez la page. Si cela persiste, l’hébergement de l’appli a pu être altéré, ou une mise à jour est à moitié téléversée.", "Non inserire la passphrase. Ricarica la pagina. Se persiste, l’hosting dell’app potrebbe essere stato manomesso, oppure un aggiornamento è caricato a metà.", "Não introduza a frase-passe. Recarregue a página. Se continuar, o alojamento da app pode ter sido adulterado ou uma atualização está a meio de ser enviada.", "Не вводите парольную фразу. Перезагрузите страницу. Если это повторяется, хостинг приложения мог быть подменён или обновление загружено наполовину.", "请勿输入口令。请重新加载页面。若问题持续，可能是应用托管位置被篡改，或更新只上传了一半。"], "Reload": ["Neu laden", "Recargar", "Recharger", "Ricarica", "Recarregar", "Перезагрузить", "重新加载"], "This browser cannot encrypt data here. Open GRO from its https link.": ["Dieser Browser kann hier keine Daten verschlüsseln. Öffne GRO über seinen https-Link.", "Este navegador no puede cifrar datos aquí. Abre GRO desde su enlace https.", "Ce navigateur ne peut pas chiffrer les données ici. Ouvrez GRO via son lien https.", "Questo browser non può cifrare i dati qui. Apri GRO dal suo link https.", "Este navegador não pode cifrar dados aqui. Abra o GRO a partir da sua ligação https.", "Этот браузер не может здесь шифровать данные. Откройте GRO по ссылке https.", "此浏览器无法在此加密数据。请通过 https 链接打开 GRO。"], "Keep me signed in on this device for 30 days": ["Auf diesem Gerät 30 Tage angemeldet bleiben", "Mantener la sesión en este dispositivo durante 30 días", "Rester connecté sur cet appareil pendant 30 jours", "Resta connesso su questo dispositivo per 30 giorni", "Manter sessão neste dispositivo durante 30 dias", "Не выходить на этом устройстве 30 дней", "在此设备上保持登录 30 天"], "30 days have passed. Please sign in again.": ["30 Tage sind vergangen. Bitte melde dich erneut an.", "Han pasado 30 días. Vuelve a iniciar sesión.", "30 jours se sont écoulés. Veuillez vous reconnecter.", "Sono passati 30 giorni. Accedi di nuovo.", "Passaram 30 dias. Inicie sessão novamente.", "Прошло 30 дней. Пожалуйста, войдите снова.", "已过 30 天，请重新登录。"], "GRO cannot run inside another page.": ["GRO kann nicht innerhalb einer anderen Seite laufen.", "GRO no puede ejecutarse dentro de otra página.", "GRO ne peut pas s’exécuter dans une autre page.", "GRO non può funzionare dentro un’altra pagina.", "O GRO não pode ser executado dentro de outra página.", "GRO не может работать внутри другой страницы.", "GRO 无法在其他页面内运行。"]};
  const VC = ['de', 'es', 'fr', 'it', 'pt', 'ru', 'zh'];
  const t = (k, ...a) => { let o = k; try { const i = VC.indexOf(LS.getItem('gro-lang')); if (i >= 0 && VT[k]) o = VT[k][i]; } catch (e) {} return a.length ? o.replace(/\{(\d)\}/g, (_, n) => a[+n]) : o; };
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
  // ---- saved sign-in (this device only) ----
  const STAY = 30 * 86400000;
  let until = 0;
  function session(mode, fn) {
    return new Promise(res => {
      try {
        const r = indexedDB.open('gro-session', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('s');
        r.onerror = () => res(null);
        r.onsuccess = () => {
          const db = r.result, tx = db.transaction('s', mode), q = fn(tx.objectStore('s'));
          tx.oncomplete = () => { db.close(); res(q.result || null); };
          tx.onabort = () => { db.close(); res(null); };
        };
      } catch (e) { res(null); }
    });
  }
  const remember = () => { const at = Date.now(); until = at + STAY; return session('readwrite', o => o.put({ key: cryptoKey, s: b64(salt), at }, 'k')); };
  const forget = () => { until = 0; return session('readwrite', o => o.delete('k')); };
  // Opens with the saved key. Returns 'open', 'expired' (30 days are up) or ''.
  async function resume(blob) {
    const r = await session('readonly', o => o.get('k'));
    if (!r) return '';
    const age = Date.now() - r.at;
    if (!(age >= 0 && age < STAY)) { await forget(); return 'expired'; }
    try {
      if (JSON.parse(blob).s !== r.s) throw 0;
      const plain = await open(blob, r.key);
      until = r.at + STAY; done(plain, r.key, unb64(r.s)); return 'open';
    } catch (e) { await forget(); return ''; }
  }
  function lockNow(why) {
    if (locking) return; locking = true; logAdd(typeof why === 'string' ? why : 'lock');
    // Locking by hand signs this device out. After 30 days the lock screen itself removes the saved key.
    persist(true).then(() => why === 'expired' ? null : forget()).finally(() => location.reload());
  }
  const expire = () => { if (until && Date.now() >= until) lockNow('expired'); };
  let idle = null, hiddenAt = 0;
  function armIdle() {
    clearTimeout(idle); const m = cfg().lock; if (!m || until) return;
    idle = setTimeout(() => lockNow('idle'), m * 60000);
  }
  function watchIdle() {
    ['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach(ev => addEventListener(ev, armIdle, { passive: true }));
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { hiddenAt = Date.now(); persist(true); if (cfg().blur && !until) lockNow('blur'); }
      else { expire(); const m = cfg().lock; if (m && !until && hiddenAt && Date.now() - hiddenAt > m * 60000) lockNow('idle'); else armIdle(); }
    });
    addEventListener('pagehide', () => persist(true));
    addEventListener('keydown', e => { if (e.ctrlKey && e.shiftKey && (e.key === 'L' || e.key === 'l')) { e.preventDefault(); lockNow('panic'); } });
    armIdle();
    setInterval(expire, 60000);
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
    const logo = document.createElement('img'); logo.src = 'icon-192.png'; logo.alt = ''; logo.className = 'vlogo'; f.appendChild(logo);
    const h = document.createElement('h1'); h.textContent = title; f.appendChild(h);
    lines.forEach(t => { const p = document.createElement('p'); p.textContent = t; f.appendChild(p); });
    const inputs = fields.map(([ph, ac]) => { const i = document.createElement('input'); i.type = 'password'; i.placeholder = ph; i.autocomplete = ac; i.setAttribute('data-user', ''); f.appendChild(i); return i; });
    let keep = null;
    if (inputs.length) {
      const l = document.createElement('label'); l.className = 'vkeep'; keep = document.createElement('input'); keep.type = 'checkbox'; keep.checked = true;
      const txt = document.createElement('span'); txt.textContent = t('Keep me signed in on this device for 30 days'); l.append(keep, txt); f.appendChild(l);
    }
    const msg = document.createElement('p'); msg.className = 'vmsg'; f.appendChild(msg);
    const b = document.createElement('button'); b.type = 'submit'; b.className = 'vbtn'; b.textContent = button; f.appendChild(b);
    if (extra) f.appendChild(extra);
    f.onsubmit = async ev => {
      ev.preventDefault(); b.disabled = true; msg.textContent = t('Working…');
      try { await onSubmit(inputs.map(i => i.value), s => { msg.textContent = s; }, !!keep && keep.checked); } catch (e) { msg.textContent = t('Something went wrong.'); }
      b.disabled = false;
    };
    root.appendChild(f); document.body.appendChild(root); if (inputs[0]) inputs[0].focus();
  }
  function weak(p) {
    const l = p.toLowerCase();
    if (/^(.)\1+$/.test(p) || /^(0123456789|1234567890|abcdefghij|qwertyuiop)/.test(l)) return t('That passphrase is too easy to guess.');
    if (['password', 'passphrase', 'letmein', 'iloveyou', 'qwerty', 'welcome', 'admin', 'gro'].some(w => l.replace(/[^a-z]/g, '') === w || l === w)) return t('That passphrase is too common.');
    if (new Set(p).size < 5) return t('Use more different characters.');
    return '';
  }
  async function setup(legacyText) {
    screen(t('Protect your GRO data'),
      [t('Choose a passphrase. Your data is encrypted on this device with it, so nobody who gets hold of the device or the browser files can read it.'),
       t('There is no recovery: if you forget the passphrase, the data cannot be opened. Use at least 10 characters, ideally a few words.')],
      [[t('New passphrase'), 'new-password'], [t('Repeat passphrase'), 'new-password']], t('Encrypt and start'), null,
      async ([a, b], say, keep) => {
        if (a.length < 10) return say(t('Use at least 10 characters.'));
        const w = weak(a); if (w) return say(w);
        if (a !== b) return say(t('The two passphrases are different.'));
        const sl = crypto.getRandomValues(new Uint8Array(16)), key = await derive(a, sl, ITER);
        cryptoKey = key; salt = sl;
        const plain = legacyText || '{}';
        raw.set(VKEY, await seal(plain));
        raw.del(KEY); raw.del(LEGACY); // the unencrypted copies are removed
        await (keep ? remember() : forget());
        done(plain, key, sl);
      });
  }
  function unlock(blob, expired) {
    const erase = document.createElement('button'); erase.type = 'button'; erase.className = 'vlink'; erase.textContent = t('Forgot the passphrase? Erase everything');
    erase.onclick = () => { if (prompt(t('This permanently deletes all GRO data on this device. Type ERASE to confirm.')) === 'ERASE') { logAdd('erase'); raw.del(VKEY); raw.del(KEY); raw.del(LEGACY); raw.del('gro-backups'); forget().finally(() => location.reload()); } };
    screen(t('GRO is locked'), [t(expired ? '30 days have passed. Please sign in again.' : 'Enter your passphrase to open your data.')], [[t('Passphrase'), 'current-password']], t('Unlock'), erase, async ([p], say, keep) => {
      const fl = failRead(), wait = fl.until - Date.now(); if (wait > 0) return say(t('Wait {0} s before trying again.', Math.ceil(wait / 1000)));
      const o = JSON.parse(blob), sl = unb64(o.s);
      try {
        const key = await derive(p, sl, o.it || ITER); const plain = await open(blob, key); cryptoKey = key; salt = sl; await (keep ? remember() : forget()); done(plain, key, sl);
      } catch (e) { const n = fl.n + 1; failWrite({ n, since: fl.since || Date.now(), until: n >= 3 ? Date.now() + Math.min(900000, 2000 * 2 ** (n - 3)) : 0 }); logAdd('fail'); say(t('Wrong passphrase.') + (n >= 3 ? t(' Locked out for a while.') : '')); }
    });
  }

  // ---- used by Settings > Security ----
  window.GROVault = {
    enabled: true,
    lock: lockNow,
    missed: 0,
    signedUntil: () => until,
    getLog: logRead,
    clearLog: () => raw.del(LOGK),
    integrity: () => integrity,
    getBlur: () => !!cfg().blur,
    seal, open: b => open(b, cryptoKey),
    setBlur: v => { raw.set(CFG, JSON.stringify(Object.assign(cfg(), { blur: !!v }))); },
    getLock: () => cfg().lock,
    setLock: m => { raw.set(CFG, JSON.stringify(Object.assign(cfg(), { lock: +m }))); armIdle(); },
    async change(oldP, newP) {
      if (newP.length < 10) throw new Error(t('Use at least 10 characters.'));
      try { await open(raw.get(VKEY), await derive(oldP, salt, ITER)); } catch (e) { throw new Error('The current passphrase is wrong.'); }
      // Backups are re-encrypted with the new passphrase too.
      let copies = []; try { copies = JSON.parse(raw.get('gro-backups')) || []; } catch (e) {}
      for (const c of copies) { if (c.enc) { try { c.plain = await open(c.data, cryptoKey); } catch (e) {} } }
      const sl = crypto.getRandomValues(new Uint8Array(16)); cryptoKey = await derive(newP, sl, ITER); salt = sl;
      for (const c of copies) { if (c.plain !== undefined) { c.data = await seal(c.plain); delete c.plain; } }
      if (copies.length) raw.set('gro-backups', JSON.stringify(copies));
      await persist(true); if (until) await remember(); logAdd('change');
    },
    backup() { logAdd('backup'); const blob = new Blob([raw.get(VKEY) || ''], { type: 'application/json' }), a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'GRO-encrypted-backup-' + new Date().toISOString().slice(0, 10) + '.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
  };

  if (!window.crypto || !crypto.subtle) { document.body.textContent = t('This browser cannot encrypt data here. Open GRO from its https link.'); return; }
  const blob = raw.get(VKEY);
  verifyFiles().then(() => {
    if (integrity.ok === false) {
      screen(t('GRO files do not match'), [t('One or more app files were changed or damaged: {0}.', integrity.bad.join(', ')), t('Do not enter your passphrase. Reload the page. If this stays, the place the app is hosted may have been tampered with, or an update is half uploaded.')], [], t('Reload'), null, () => location.reload());
      return;
    }
    if (blob) resume(blob).then(r => { if (r !== 'open') unlock(blob, r === 'expired'); });
    else forget().then(() => setup(raw.get(KEY)));
  });
})();
