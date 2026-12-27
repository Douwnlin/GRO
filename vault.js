// GRO vault: keeps the saved data encrypted on this device (AES-256-GCM, key from a passphrase via PBKDF2-SHA256).
// The passphrase is never stored. With "keep me signed in" the browser keeps a non-extractable copy of the key on this device for 30 days.
// Nothing readable is written to the browser's storage.
(function () {
  'use strict';
  if (window.top !== window.self) { document.body.textContent = 'GRO cannot run inside another page.'; return; }
  const KEY = 'myhub-v2', LEGACY = 'myhub-v1', USERS = 'gro-users';
  // Every user has their own encrypted data, backups, lock settings and activity log. The first user keeps the original names.
  let sfx = '', userName = '';
  const k = base => base + sfx;
  const ITER = 600000;
  const SCRIPTS = ['parse', 'calc', 'planner', 'store', 'tasks', 'today', 'notes', 'money', 'bank', 'wealth', 'food', 'track', 'gmail', 'mail', 'anna-art', 'facts', 'letters', 'show', 'sense', 'brain', 'hands', 'more', 'studio', 'plan', 'link', 'skills', 'core', 'bob', 'speech', 'remind', 'anna', 'look', 'lang', 'settings', 'app', 'backup', 'sync', 'pwa'];
  const LS = window.localStorage, gi = Storage.prototype.getItem, si = Storage.prototype.setItem, ri = Storage.prototype.removeItem;
  const raw = { get: k => gi.call(LS, k), set: (k, v) => si.call(LS, k, v), del: k => ri.call(LS, k) };
  const HASHES = /*INTEGRITY*/{"parse": "647fd6f262b148df7c87ec3d0f9c94460d102aa5f84beaf107c54f7a1a0dba7d", "calc": "a10e92f4f8bb85a30d53ea6071ec8bc8cab931b34dde28cb06d89db3a869f8d7", "planner": "738b13a6443b8eda5dc000c958e6e0749fb853c62e23c1c2ac1d5c6e07ee4181", "store": "e1ee09aa8195601cf76084be11757e80e8ed4c489821bab93b6b2192988c8744", "tasks": "3faba485a785b7399def288461084946e564fddc91ada8890081cb2b0fc264be", "today": "9606c03627f8b6792fb0348e49a20df759ad5dc4448d3114639cd60abfa2e704", "notes": "674f230a52e136d01fa3eba49238416103937791d66ab3c498e8061574b6eb28", "money": "1a39a171a0b70d8689cd25318b684583d6241514229ed66bd631ad0d48b05ac5", "bank": "8d9a89900084fe91a27660c62cc1fb1c09a48bc513944d5d5c2301baafe6867c", "wealth": "5a567288a84c6359e509689b65edf84ed65e2ca3480a61d8b321ca67e3d89f07", "food": "53613e29a344464d22d3f7a26e51214df869599af8256d103a34aed77bbd7072", "track": "9931708890c102299dce336e97623951c7562eb452d365a5a1c7df8141e170b4", "gmail": "7c93b22a69c1e6427980566bbee68049f5d75e0731eb6549540066bd172a1652", "mail": "7b8419bb12225a1014e61e38432237c9e7f1d23ae4a4ac496e9e7d73af9c2ad5", "anna-art": "493f7a84e7df3fdfb7653c23ba49d85a43b0a98900b798343bffa7d068da1035", "facts": "31f6c23b02861f44dc71117128309b06c5340d7e2a6dea53fe23360c1e960347", "letters": "a9e823a1f04dd1abe791c26e7ac625af59503a5657f75f6c56753e918f1c3b92", "show": "5d5ab530e013ddf4f7b0a2a577e702a6ca41d73689b9a40206607e3e4f6744a4", "sense": "18eecd32fcbe150a56f35d21a9bcd2e629f93f3ebfe10e3f8c733e155017ec75", "brain": "3f58abb9ed88ed56ecb555756d1bcd5354ec3550b5f8b6a8dcb5830cf857f071", "hands": "9c6bb7f02b62a8c3327092d0941b47685166c219318e11ee5433071e3871ef64", "more": "b4996a0fa4b8f5fc1191741e7a48c88b7e6b22eec9821343f1ad0178b3e85837", "studio": "6c3ae53dac9c2794f9ccf6c0a2af696753cb336fc69ea8f3eb6045cec892d89b", "plan": "986158d84452ed02ed9b10b920d5fae351bf247e497ebe7e0c33d881b402f5e8", "link": "5575293a2b122b72c924ee5df845ea3d3302163e980e9fdf9ba4cd194bc4d376", "skills": "e1edc4cfd33aa49aebbb8ecb84af201ea5e7649e0baac722cc5e018d66a805ff", "core": "a6e6ab3239c8d0350a051ef45de147a0534bfc8995ca00566b4c68375036d71c", "bob": "fdc51dd0b3f73c257ec2cf13b0464270a492c2b4c375d84f6a4206273c0ddc0d", "speech": "5f32daf3523cb257f2c722b1a44153367db77f8b48cc1bf02292cc93625d4cd1", "remind": "f1aa433c8650a70e34d32e204693a1ce71f6cef4fc4ba0354fa2cccc512840c1", "anna": "38b4115712e3124f83c22989fe104e1b5cbab95cf5ef601dde37ccce431cb17a", "look": "3798c3cb1b4c06a8851b6676a1ff26f073fa2c13c2d5f4cdd02d302c1db4e96d", "lang": "0314f2648dff4de8dc5127049d3b19c9be883fca62b035951d0d10ffb954ecfa", "settings": "f3d0027d1f296bc4736ec2654560d8ed484d649f85873172cfbab1acd6b4ce7b", "app": "8c8982877b02c149bed1c2df8004e149b4c7ef88ae545dad7ee465e08c0924cd", "backup": "06075d36ee7c2870b032f3d86ec07ac7c41e88740b48164e800952b085542a23", "sync": "a6676a35b41686024d581a14c43fa40084868a980c0712b3fcf47ab720a65788", "pwa": "54419e7eea74ba5b3cd9e7c771bbaf1e7efa707f08eff4498365ea7e985b792b"}/*END*/; // SHA-256 of every app file, filled in when the package is built
  let integrity = { ok: null, bad: [], count: 0 };
  const logRead = () => { try { return JSON.parse(raw.get(k('gro-vault-log'))) || []; } catch (e) { return []; } };
  const logAdd = (e) => { try { const l = logRead(); l.push({ t: Date.now(), e }); raw.set(k('gro-vault-log'), JSON.stringify(l.slice(-60))); } catch (x) {} };
  const failRead = () => { try { return Object.assign({ n: 0, until: 0, since: 0 }, JSON.parse(raw.get(k('gro-vault-fail')))); } catch (e) { return { n: 0, until: 0, since: 0 }; } };
  const failWrite = f => { try { raw.set(k('gro-vault-fail'), JSON.stringify(f)); } catch (e) {} };
  const hex = buf => Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
  async function verifyFiles() {
    const names = location.protocol === 'file:' ? [] : Object.keys(HASHES); // the Windows app checks each update's fingerprint when it installs it
    integrity = { ok: true, bad: [], count: names.length };
    if (!names.length) { integrity.ok = null; return; }
    await Promise.all(names.map(async n => {
      try { const r = await fetch(n + '.js', { cache: 'no-cache' }); const h = hex(await crypto.subtle.digest('SHA-256', await r.arrayBuffer())); if (h !== HASHES[n]) throw 0; }
      catch (e) { integrity.ok = false; integrity.bad.push(n + '.js'); }
    }));
  }
  // The lock screen appears before the app loads, so it carries its own small translation table. The language is read from a plain, non-secret copy.
  const VT = {"Protect your GRO data": ["Schütze deine GRO-Daten", "Protege tus datos de GRO", "Protégez vos données GRO", "Proteggi i tuoi dati GRO", "Proteja os seus dados do GRO", "Защитите свои данные GRO", "保护你的 GRO 数据"], "Choose a passphrase. Your data is encrypted on this device with it, so nobody who gets hold of the device or the browser files can read it.": ["Wähle eine Passphrase. Damit werden deine Daten auf diesem Gerät verschlüsselt, sodass niemand sie lesen kann, der an das Gerät oder die Browserdateien gelangt.", "Elige una frase de contraseña. Con ella tus datos se cifran en este dispositivo, así que nadie que consiga el dispositivo o los archivos del navegador podrá leerlos.", "Choisissez une phrase secrète. Vos données sont chiffrées avec elle sur cet appareil : personne ne pourra les lire, même en accédant à l’appareil ou aux fichiers du navigateur.", "Scegli una passphrase. Con essa i tuoi dati vengono cifrati su questo dispositivo, quindi nessuno che ottenga il dispositivo o i file del browser potrà leggerli.", "Escolha uma frase-passe. Com ela os seus dados são cifrados neste dispositivo, por isso ninguém que aceda ao dispositivo ou aos ficheiros do navegador os consegue ler.", "Придумайте парольную фразу. Ею данные шифруются на этом устройстве, поэтому никто, получивший доступ к устройству или файлам браузера, не сможет их прочитать.", "请设置一个口令。你的数据会在此设备上用它加密，即使有人拿到设备或浏览器文件也无法读取。"], "There is no recovery: if you forget the passphrase, the data cannot be opened. Use at least 10 characters, ideally a few words.": ["Es gibt keine Wiederherstellung: Wenn du die Passphrase vergisst, lassen sich die Daten nicht mehr öffnen. Nimm mindestens 10 Zeichen, am besten ein paar Wörter.", "No hay recuperación: si olvidas la frase, los datos no se podrán abrir. Usa al menos 10 caracteres, mejor varias palabras.", "Il n’y a pas de récupération : si vous oubliez la phrase, les données ne pourront plus être ouvertes. Utilisez au moins 10 caractères, idéalement quelques mots.", "Non esiste recupero: se dimentichi la passphrase, i dati non si potranno aprire. Usa almeno 10 caratteri, meglio qualche parola.", "Não há recuperação: se esquecer a frase-passe, os dados não podem ser abertos. Use pelo menos 10 carateres, de preferência algumas palavras.", "Восстановления нет: если вы забудете фразу, данные открыть не удастся. Используйте не менее 10 символов, лучше несколько слов.", "无法找回：忘记口令后数据将无法打开。请至少使用 10 个字符，最好是几个单词。"], "New passphrase": ["Neue Passphrase", "Nueva frase de contraseña", "Nouvelle phrase secrète", "Nuova passphrase", "Nova frase-passe", "Новая парольная фраза", "新口令"], "Repeat passphrase": ["Passphrase wiederholen", "Repite la frase de contraseña", "Répétez la phrase secrète", "Ripeti la passphrase", "Repita a frase-passe", "Повторите парольную фразу", "再次输入口令"], "Encrypt and start": ["Verschlüsseln und starten", "Cifrar y empezar", "Chiffrer et démarrer", "Cifra e inizia", "Cifrar e começar", "Зашифровать и начать", "加密并开始"], "Use at least 10 characters.": ["Verwende mindestens 10 Zeichen.", "Usa al menos 10 caracteres.", "Utilisez au moins 10 caractères.", "Usa almeno 10 caratteri.", "Use pelo menos 10 carateres.", "Используйте не менее 10 символов.", "请至少使用 10 个字符。"], "The two passphrases are different.": ["Die beiden Passphrasen stimmen nicht überein.", "Las dos frases de contraseña son distintas.", "Les deux phrases secrètes sont différentes.", "Le due passphrase sono diverse.", "As duas frases-passe são diferentes.", "Парольные фразы не совпадают.", "两次输入的口令不一致。"], "That passphrase is too easy to guess.": ["Diese Passphrase ist zu leicht zu erraten.", "Esa frase de contraseña es demasiado fácil de adivinar.", "Cette phrase secrète est trop facile à deviner.", "Questa passphrase è troppo facile da indovinare.", "Esta frase-passe é demasiado fácil de adivinhar.", "Эту парольную фразу слишком легко угадать.", "这个口令太容易被猜到。"], "That passphrase is too common.": ["Diese Passphrase ist zu verbreitet.", "Esa frase de contraseña es demasiado común.", "Cette phrase secrète est trop courante.", "Questa passphrase è troppo comune.", "Esta frase-passe é demasiado comum.", "Эта парольная фраза слишком распространена.", "这个口令太常见了。"], "Use more different characters.": ["Verwende mehr verschiedene Zeichen.", "Usa más caracteres distintos.", "Utilisez plus de caractères différents.", "Usa più caratteri diversi.", "Use mais carateres diferentes.", "Используйте больше разных символов.", "请使用更多不同的字符。"], "Working…": ["Einen Moment …", "Un momento…", "Un instant…", "Un momento…", "Um momento…", "Подождите…", "请稍候…"], "Something went wrong.": ["Etwas ist schiefgelaufen.", "Algo salió mal.", "Une erreur s’est produite.", "Qualcosa è andato storto.", "Algo correu mal.", "Что-то пошло не так.", "出错了。"], "GRO is locked": ["GRO ist gesperrt", "GRO está bloqueado", "GRO est verrouillé", "GRO è bloccato", "O GRO está bloqueado", "GRO заблокирован", "GRO 已锁定"], "Enter your passphrase to open your data.": ["Gib deine Passphrase ein, um deine Daten zu öffnen.", "Introduce tu frase de contraseña para abrir tus datos.", "Saisissez votre phrase secrète pour ouvrir vos données.", "Inserisci la passphrase per aprire i tuoi dati.", "Introduza a sua frase-passe para abrir os seus dados.", "Введите парольную фразу, чтобы открыть данные.", "输入口令以打开你的数据。"], "Passphrase": ["Passphrase", "Frase de contraseña", "Phrase secrète", "Passphrase", "Frase-passe", "Парольная фраза", "口令"], "Unlock": ["Entsperren", "Desbloquear", "Déverrouiller", "Sblocca", "Desbloquear", "Разблокировать", "解锁"], "Wrong passphrase.": ["Falsche Passphrase.", "Frase de contraseña incorrecta.", "Phrase secrète incorrecte.", "Passphrase errata.", "Frase-passe errada.", "Неверная парольная фраза.", "口令错误。"], " Locked out for a while.": [" Vorübergehend gesperrt.", " Bloqueado durante un rato.", " Verrouillé pour un moment.", " Bloccato per un po’.", " Bloqueado durante algum tempo.", " Временная блокировка.", " 已暂时锁定。"], "Wait {0} s before trying again.": ["Warte {0} s, bevor du es erneut versuchst.", "Espera {0} s antes de volver a intentarlo.", "Patientez {0} s avant de réessayer.", "Attendi {0} s prima di riprovare.", "Aguarde {0} s antes de tentar novamente.", "Подождите {0} с перед следующей попыткой.", "请等待 {0} 秒后再试。"], "Forgot the passphrase? Erase everything": ["Passphrase vergessen? Alles löschen", "¿Olvidaste la frase? Borrar todo", "Phrase oubliée ? Tout effacer", "Passphrase dimenticata? Cancella tutto", "Esqueceu a frase-passe? Apagar tudo", "Забыли фразу? Стереть всё", "忘记口令？清除所有数据"], "This permanently deletes all GRO data on this device. Type ERASE to confirm.": ["Dadurch werden alle GRO-Daten auf diesem Gerät endgültig gelöscht. Tippe ERASE zur Bestätigung.", "Esto borra de forma permanente todos los datos de GRO en este dispositivo. Escribe ERASE para confirmar.", "Cela supprime définitivement toutes les données GRO de cet appareil. Tapez ERASE pour confirmer.", "Questo elimina definitivamente tutti i dati di GRO su questo dispositivo. Scrivi ERASE per confermare.", "Isto apaga permanentemente todos os dados do GRO neste dispositivo. Escreva ERASE para confirmar.", "Это безвозвратно удалит все данные GRO на этом устройстве. Введите ERASE для подтверждения.", "这将永久删除此设备上的所有 GRO 数据。输入 ERASE 确认。"], "GRO files do not match": ["GRO-Dateien stimmen nicht überein", "Los archivos de GRO no coinciden", "Les fichiers GRO ne correspondent pas", "I file di GRO non corrispondono", "Os ficheiros do GRO não coincidem", "Файлы GRO не совпадают", "GRO 文件不匹配"], "One or more app files were changed or damaged: {0}.": ["Eine oder mehrere App-Dateien wurden verändert oder sind beschädigt: {0}.", "Uno o más archivos de la app se modificaron o dañaron: {0}.", "Un ou plusieurs fichiers de l’appli ont été modifiés ou endommagés : {0}.", "Uno o più file dell’app sono stati modificati o danneggiati: {0}.", "Um ou mais ficheiros da app foram alterados ou danificados: {0}.", "Один или несколько файлов приложения изменены или повреждены: {0}.", "一个或多个应用文件被更改或损坏：{0}。"], "Do not enter your passphrase. Reload the page. If this stays, the place the app is hosted may have been tampered with, or an update is half uploaded.": ["Gib deine Passphrase nicht ein. Lade die Seite neu. Bleibt es so, wurde der Speicherort der App womöglich manipuliert oder ein Update ist nur halb hochgeladen.", "No introduzcas tu frase de contraseña. Recarga la página. Si sigue así, el lugar donde está alojada la app pudo haber sido manipulado o una actualización está a medio subir.", "Ne saisissez pas votre phrase secrète. Rechargez la page. Si cela persiste, l’hébergement de l’appli a pu être altéré, ou une mise à jour est à moitié téléversée.", "Non inserire la passphrase. Ricarica la pagina. Se persiste, l’hosting dell’app potrebbe essere stato manomesso, oppure un aggiornamento è caricato a metà.", "Não introduza a frase-passe. Recarregue a página. Se continuar, o alojamento da app pode ter sido adulterado ou uma atualização está a meio de ser enviada.", "Не вводите парольную фразу. Перезагрузите страницу. Если это повторяется, хостинг приложения мог быть подменён или обновление загружено наполовину.", "请勿输入口令。请重新加载页面。若问题持续，可能是应用托管位置被篡改，或更新只上传了一半。"], "Reload": ["Neu laden", "Recargar", "Recharger", "Ricarica", "Recarregar", "Перезагрузить", "重新加载"], "This browser cannot encrypt data here. Open GRO from its https link.": ["Dieser Browser kann hier keine Daten verschlüsseln. Öffne GRO über seinen https-Link.", "Este navegador no puede cifrar datos aquí. Abre GRO desde su enlace https.", "Ce navigateur ne peut pas chiffrer les données ici. Ouvrez GRO via son lien https.", "Questo browser non può cifrare i dati qui. Apri GRO dal suo link https.", "Este navegador não pode cifrar dados aqui. Abra o GRO a partir da sua ligação https.", "Этот браузер не может здесь шифровать данные. Откройте GRO по ссылке https.", "此浏览器无法在此加密数据。请通过 https 链接打开 GRO。"], "Keep me signed in on this device for 30 days": ["Auf diesem Gerät 30 Tage angemeldet bleiben", "Mantener la sesión en este dispositivo durante 30 días", "Rester connecté sur cet appareil pendant 30 jours", "Resta connesso su questo dispositivo per 30 giorni", "Manter sessão neste dispositivo durante 30 dias", "Не выходить на этом устройстве 30 дней", "在此设备上保持登录 30 天"], "30 days have passed. Please sign in again.": ["30 Tage sind vergangen. Bitte melde dich erneut an.", "Han pasado 30 días. Vuelve a iniciar sesión.", "30 jours se sont écoulés. Veuillez vous reconnecter.", "Sono passati 30 giorni. Accedi di nuovo.", "Passaram 30 dias. Inicie sessão novamente.", "Прошло 30 дней. Пожалуйста, войдите снова.", "已过 30 天，请重新登录。"], "Username": ["Benutzername", "Nombre de usuario", "Nom d’utilisateur", "Nome utente", "Nome de utilizador", "Имя пользователя", "用户名"], "Choose a username": ["Benutzernamen wählen", "Elige un nombre de usuario", "Choisissez un nom d’utilisateur", "Scegli un nome utente", "Escolha um nome de utilizador", "Выберите имя пользователя", "设置用户名"], "Your data stays as it is. Choose a username and enter your current passphrase.": ["Deine Daten bleiben, wie sie sind. Wähle einen Benutzernamen und gib deine jetzige Passphrase ein.", "Tus datos no cambian. Elige un nombre de usuario e introduce tu frase actual.", "Vos données ne changent pas. Choisissez un nom d’utilisateur et saisissez votre phrase actuelle.", "I tuoi dati restano come sono. Scegli un nome utente e inserisci la passphrase attuale.", "Os seus dados mantêm-se. Escolha um nome de utilizador e introduza a frase-passe atual.", "Данные останутся как есть. Выберите имя и введите текущую фразу.", "你的数据保持不变。请设置用户名并输入当前口令。"], "Continue": ["Weiter", "Continuar", "Continuer", "Continua", "Continuar", "Продолжить", "继续"], "Add a user": ["Benutzer hinzufügen", "Añadir un usuario", "Ajouter un utilisateur", "Aggiungi un utente", "Adicionar um utilizador", "Добавить пользователя", "添加用户"], "Add user": ["Benutzer hinzufügen", "Añadir usuario", "Ajouter un utilisateur", "Aggiungi utente", "Adicionar utilizador", "Добавить пользователя", "添加用户"], "Create user": ["Benutzer anlegen", "Crear usuario", "Créer l’utilisateur", "Crea utente", "Criar utilizador", "Создать пользователя", "创建用户"], "Back to sign in": ["Zurück zur Anmeldung", "Volver al inicio de sesión", "Retour à la connexion", "Torna all’accesso", "Voltar ao início de sessão", "Назад ко входу", "返回登录"], "Enter your username and passphrase.": ["Gib Benutzername und Passphrase ein.", "Introduce tu usuario y tu frase de contraseña.", "Saisissez votre nom d’utilisateur et votre phrase secrète.", "Inserisci nome utente e passphrase.", "Introduza o utilizador e a frase-passe.", "Введите имя пользователя и парольную фразу.", "请输入用户名和口令。"], "Wrong username or passphrase.": ["Benutzername oder Passphrase falsch.", "Usuario o frase incorrectos.", "Nom d’utilisateur ou phrase incorrects.", "Nome utente o passphrase errati.", "Utilizador ou frase-passe errados.", "Неверное имя или парольная фраза.", "用户名或口令错误。"], "That username is taken.": ["Dieser Benutzername ist vergeben.", "Ese nombre de usuario ya existe.", "Ce nom d’utilisateur est déjà pris.", "Questo nome utente è già in uso.", "Esse nome de utilizador já existe.", "Это имя уже занято.", "该用户名已被使用。"], "Use 2 to 32 characters for the username.": ["Der Benutzername braucht 2 bis 32 Zeichen.", "El nombre debe tener entre 2 y 32 caracteres.", "Le nom doit compter de 2 à 32 caractères.", "Il nome deve avere da 2 a 32 caratteri.", "O nome deve ter entre 2 e 32 carateres.", "Имя должно содержать от 2 до 32 символов.", "用户名需为 2 到 32 个字符。"], "Forgot the passphrase? Erase this user": ["Passphrase vergessen? Diesen Benutzer löschen", "¿Olvidaste la frase? Borrar este usuario", "Phrase oubliée ? Effacer cet utilisateur", "Passphrase dimenticata? Cancella questo utente", "Esqueceu a frase-passe? Apagar este utilizador", "Забыли фразу? Удалить пользователя", "忘记口令？删除此用户"], "Type your username first.": ["Gib zuerst deinen Benutzernamen ein.", "Escribe primero tu nombre de usuario.", "Saisissez d’abord votre nom d’utilisateur.", "Scrivi prima il nome utente.", "Escreva primeiro o nome de utilizador.", "Сначала введите имя пользователя.", "请先输入用户名。"], "This permanently deletes this user’s data on this device. Type ERASE to confirm.": ["Dadurch werden die Daten dieses Benutzers auf diesem Gerät endgültig gelöscht. Tippe ERASE zur Bestätigung.", "Esto borra de forma permanente los datos de este usuario en este dispositivo. Escribe ERASE para confirmar.", "Cela supprime définitivement les données de cet utilisateur sur cet appareil. Tapez ERASE pour confirmer.", "Questo elimina definitivamente i dati di questo utente su questo dispositivo. Scrivi ERASE per confermare.", "Isto apaga permanentemente os dados deste utilizador neste dispositivo. Escreva ERASE para confirmar.", "Это безвозвратно удалит данные этого пользователя на устройстве. Введите ERASE для подтверждения.", "这将永久删除此用户在本设备上的数据。输入 ERASE 确认。"], "Erase data": ["Daten löschen", "Borrar datos", "Effacer les données", "Cancella dati", "Apagar dados", "Удаление данных", "删除数据"], "Erase": ["Löschen", "Borrar", "Effacer", "Cancella", "Apagar", "Удалить", "删除"], "Type ERASE to confirm.": ["Tippe ERASE zur Bestätigung.", "Escribe ERASE para confirmar.", "Tapez ERASE pour confirmer.", "Scrivi ERASE per confermare.", "Escreva ERASE para confirmar.", "Введите ERASE для подтверждения.", "输入 ERASE 确认。"], "GRO cannot run inside another page.": ["GRO kann nicht innerhalb einer anderen Seite laufen.", "GRO no puede ejecutarse dentro de otra página.", "GRO ne peut pas s’exécuter dans une autre page.", "GRO non può funzionare dentro un’altra pagina.", "O GRO não pode ser executado dentro de outra página.", "GRO не может работать внутри другой страницы.", "GRO 无法在其他页面内运行。"]};
  const VC = ['de', 'es', 'fr', 'it', 'pt', 'ru', 'zh'];
  Object.assign(VT, {
    'Keep me signed in on this device': ['Auf diesem Gerät angemeldet bleiben', 'Mantener la sesión en este dispositivo', 'Rester connecté sur cet appareil', 'Resta connesso su questo dispositivo', 'Manter sessão neste dispositivo', 'Не выходить на этом устройстве', '在此设备上保持登录'],
    'Please sign in again.': ['Bitte melde dich erneut an.', 'Vuelve a iniciar sesión.', 'Veuillez vous reconnecter.', 'Accedi di nuovo.', 'Inicie sessão novamente.', 'Войдите снова.', '请重新登录。'],
    'Enter your PIN': ['PIN eingeben', 'Introduce tu PIN', 'Saisissez votre code PIN', 'Inserisci il PIN', 'Introduza o seu PIN', 'Введите PIN-код', '输入 PIN 码'],
    'Wrong PIN.': ['Falsche PIN.', 'PIN incorrecto.', 'Code PIN incorrect.', 'PIN errato.', 'PIN errado.', 'Неверный PIN-код.', 'PIN 码错误。'],
    'Use passphrase instead': ['Stattdessen Passphrase verwenden', 'Usar la frase de contraseña', 'Utiliser la phrase secrète', 'Usa la passphrase', 'Usar a frase-passe', 'Войти по парольной фразе', '改用口令']
  });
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
  // Saving must not fail quietly: when the device's storage is full, the oldest backups make room for the data itself.
  let warned = 0;
  function keep(sealed) {
    for (;;) {
      try { raw.set(k('gro-vault'), sealed); return; } catch (e) {
        let copies = []; try { copies = JSON.parse(raw.get(k('gro-backups'))) || []; } catch (x) {}
        if (!copies.length) break;
        copies.pop();
        try { if (copies.length) raw.set(k('gro-backups'), JSON.stringify(copies)); else raw.del(k('gro-backups')); } catch (x) { raw.del(k('gro-backups')); }
      }
    }
    if (Date.now() - warned > 30000 && typeof toast === 'function') { warned = Date.now(); toast('This device is out of storage, so the last change was not saved.'); }
  }
  function persist(now) {
    clearTimeout(timer);
    const run = () => { const my = ++ver, text = mem; writing = writing.then(async () => { if (my !== ver || !cryptoKey || text == null) return; try { keep(await seal(text)); } catch (e) {} }); return writing; };
    if (now) return run();
    timer = setTimeout(run, window.groDesktop ? 30 : 200);
  }
  // From here on the rest of GRO saves through this shim, so the plain copy never reaches the disk.
  function installShim() {
    const own = (store, name) => store === LS && name === 'gro-backups' ? name + sfx : name;
    Storage.prototype.getItem = function (n) { return this === LS && n === KEY ? mem : gi.call(this, own(this, n)); };
    Storage.prototype.setItem = function (n, v) { if (this === LS && n === KEY) { mem = String(v); persist(); } else si.call(this, own(this, n), v); };
    Storage.prototype.removeItem = function (n) { if (this === LS && n === KEY) { mem = null; } else ri.call(this, own(this, n)); };
  }
  const cfg = () => { try { return Object.assign({ lock: 15, blur: false, stay: 30 }, JSON.parse(raw.get(k('gro-vault-cfg')))); } catch (e) { return { lock: 15, blur: false, stay: 30 }; } };
  // ---- saved sign-in (this device only) ----
  const stayMs = () => ([1, 7, 30].includes(cfg().stay) ? cfg().stay : 30) * 86400000;
  let until = 0, since = 0;
  // ---- quick PIN: asked in front of the saved sign-in, on opening GRO and after an idle lock ----
  const hasPin = () => !!raw.get(k('gro-vault-pin'));
  const markOk = () => { try { sessionStorage.setItem('gro-pin-ok', String(Date.now())); } catch (e) {} };
  const unmark = () => { try { sessionStorage.removeItem('gro-pin-ok'); } catch (e) {} };
  const recent = () => { const at = +sessionStorage.getItem('gro-pin-ok'), m = cfg().lock; return !!at && (!m || Date.now() - at < m * 60000); };
  const pinHash = async (pin, s) => hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: unb64(s), iterations: 200000, hash: 'SHA-256' }, await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveBits']), 256));
  const signOut = () => forget().finally(() => { unmark(); location.reload(); });
  // Resolves only with the right PIN. Five wrong tries, or "use passphrase", sign this device out.
  function pinGate() {
    return new Promise(res => {
      screen(t('Enter your PIN'), [], [['PIN', 'pin']], t('Unlock'), [[t('Use passphrase instead'), signOut]], async ([pin], say) => {
        let p; try { p = JSON.parse(raw.get(k('gro-vault-pin'))); } catch (e) { return signOut(); }
        p.n = (p.n || 0) + 1; raw.set(k('gro-vault-pin'), JSON.stringify(p));   // counted before checking
        if ((await pinHash(pin, p.s)) === p.h) { p.n = 0; raw.set(k('gro-vault-pin'), JSON.stringify(p)); markOk(); return res(); }
        if (p.n >= 5) { p.n = 0; raw.set(k('gro-vault-pin'), JSON.stringify(p)); logAdd('fail'); return signOut(); }
        say(t('Wrong PIN.'));
      });
    });
  }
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
  const remember = async () => { const at = Date.now(), n = await seal(userName); since = at; until = at + stayMs(); return session('readwrite', o => o.put({ key: cryptoKey, s: b64(salt), at, u: sfx, n }, 'k')); };
  const forget = () => { until = 0; return session('readwrite', o => o.delete('k')); };
  // Opens with the saved key. Returns 'open', 'expired' (30 days are up) or ''.
  async function resume() {
    const r = await session('readonly', o => o.get('k'));
    if (!r) return '';
    const list = users().list, suffix = r.u || '';
    if (!list.some(x => x.s === suffix)) { await forget(); return ''; }
    sfx = suffix;
    const blob = raw.get(k('gro-vault'));
    const age = Date.now() - r.at;
    if (!(age >= 0 && age < stayMs())) { await forget(); return 'expired'; }
    try {
      if (JSON.parse(blob).s !== r.s) throw 0;
      const plain = await open(blob, r.key);
      userName = r.n ? await open(r.n, r.key) : '';
      if (hasPin() && !recent()) await pinGate();
      since = r.at; until = r.at + stayMs(); done(plain, r.key, unb64(r.s)); return 'open';
    } catch (e) { await forget(); sfx = ''; return ''; }
  }
  function lockNow(why) {
    if (locking) return; locking = true; logAdd(typeof why === 'string' ? why : 'lock');
    try { sessionStorage.removeItem('gro-gmail-token'); sessionStorage.removeItem('gro-gmail-draft'); } catch (e) {}
    // Locking by hand signs this device out. After 30 days the lock screen itself removes the saved key.
    const soft = !!until && hasPin() && (why === 'idle' || why === 'blur');   // with a PIN, an idle lock keeps the sign-in and asks for the PIN
    if (why !== 'expired') unmark();
    persist(true).then(() => why === 'expired' || soft ? null : forget()).finally(() => {
      if (why === 'lock' || why === 'panic') raw.set('gro-lock', String(Date.now())); // other open windows and tabs lock too
      location.reload();
    });
  }
  const expire = () => { if (until && Date.now() >= until) lockNow('expired'); };
  let idle = null, hiddenAt = 0;
  function armIdle() {
    clearTimeout(idle); if (cryptoKey) markOk();
    const m = cfg().lock; if (!m || (until && !hasPin())) return;
    idle = setTimeout(() => lockNow('idle'), m * 60000);
  }
  function watchIdle() {
    ['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach(ev => addEventListener(ev, armIdle, { passive: true }));
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { hiddenAt = Date.now(); persist(true); if (cfg().blur && (!until || hasPin())) lockNow('blur'); }
      else { expire(); const m = cfg().lock; if (m && (!until || hasPin()) && hiddenAt && Date.now() - hiddenAt > m * 60000) lockNow('idle'); else armIdle(); }
    });
    addEventListener('pagehide', () => persist(true));
    addEventListener('keydown', e => { if (e.ctrlKey && e.shiftKey && (e.key === 'L' || e.key === 'l')) { e.preventDefault(); lockNow('panic'); } });
    armIdle();
    setInterval(expire, 60000);
  }
  // Another tab saved: take its copy, or lock if the passphrase was changed there.
  addEventListener('storage', async e => {
    if (e.key === 'gro-lock' && cryptoKey) { locking = true; location.reload(); return; }
    if (e.key !== k('gro-vault') || !cryptoKey || !e.newValue) return;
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
    const list = window.groDesktop ? SCRIPTS.filter(n => n !== 'pwa') : SCRIPTS;
    let i = 0;
    const next = () => {
      if (i >= list.length) return;
      const n = list[i++], s = document.createElement('script'); s.src = n + '.js'; if (HASHES[n]) { s.integrity = 'sha256-' + b64(Uint8Array.from(HASHES[n].match(/../g).map(h => parseInt(h, 16)))); s.crossOrigin = 'anonymous'; } s.onload = next; s.onerror = next; document.body.appendChild(s);
    };
    next();
  }
  function done(plain, key, saltBytes) {
    cryptoKey = key; salt = saltBytes; mem = plain; installShim(); persist(true);
    const ui = document.getElementById('vault'); if (ui) ui.remove();
    const f = failRead(); logAdd('unlock'); failWrite({ n: 0, until: 0, since: f.since });
    window.GROVault.missed = f.n;
    markOk(); watchIdle(); boot();
  }

  // ---- lock screen ----
  // Users are kept only on this device. Usernames are stored as salted hashes, passphrases not at all.
  function users() { try { const u = JSON.parse(raw.get(USERS)); return u && Array.isArray(u.list) ? u : { salt: '', list: [] }; } catch (e) { return { salt: '', list: [] }; } }
  const cleanName = n => String(n).normalize('NFKC').trim().toLowerCase();
  async function nameHash(name) {
    let u = users();
    if (!u.salt) { u.salt = b64(crypto.getRandomValues(new Uint8Array(16))); raw.set(USERS, JSON.stringify(u)); }
    const base = await crypto.subtle.importKey('raw', enc.encode(cleanName(name)), 'PBKDF2', false, ['deriveBits']);
    return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: unb64(u.salt), iterations: 100000, hash: 'SHA-256' }, base, 256));
  }
  const findUser = async name => { const h = await nameHash(name); return users().list.find(x => x.h === h); };
  async function addUser(name, suffix) { const h = await nameHash(name), u = users(); u.list = u.list.filter(x => x.s !== suffix); u.list.push({ h, s: suffix }); raw.set(USERS, JSON.stringify(u)); }
  const badName = n => { const c = cleanName(n); return c.length < 2 || c.length > 32 ? t('Use 2 to 32 characters for the username.') : ''; };

  function screen(title, lines, fields, button, extra, onSubmit) {
    const old = document.getElementById('vault'); if (old) old.remove();
    const root = document.createElement('div'); root.id = 'vault';
    const f = document.createElement('form'); f.className = 'vbox'; f.autocomplete = 'off';
    const logo = document.createElement('img'); logo.src = 'icon-192.png'; logo.alt = ''; logo.className = 'vlogo'; f.appendChild(logo);
    const h = document.createElement('h1'); h.textContent = title; f.appendChild(h);
    lines.forEach(t => { const p = document.createElement('p'); p.textContent = t; f.appendChild(p); });
    const inputs = fields.map(([ph, ac]) => {
      const i = document.createElement('input'); i.type = ac === 'username' || ac === 'off' ? 'text' : 'password'; i.placeholder = ph; i.autocomplete = ac === 'pin' ? 'off' : ac; if (ac === 'pin') { i.inputMode = 'numeric'; i.maxLength = 8; } i.setAttribute('data-user', '');
      if (i.type === 'text') { i.spellcheck = false; i.autocapitalize = 'none'; i.maxLength = 32; }
      f.appendChild(i); return i;
    });
    let keep = null;
    if (fields.some(([, ac]) => ac !== 'username' && ac !== 'off' && ac !== 'pin')) {
      const l = document.createElement('label'); l.className = 'vkeep'; keep = document.createElement('input'); keep.type = 'checkbox'; keep.checked = true;
      const txt = document.createElement('span'); txt.textContent = t('Keep me signed in on this device'); l.append(keep, txt); f.appendChild(l);
    }
    const msg = document.createElement('p'); msg.className = 'vmsg'; f.appendChild(msg);
    const b = document.createElement('button'); b.type = 'submit'; b.className = 'vbtn'; b.textContent = button; f.appendChild(b);
    (extra || []).forEach(([label, fn]) => { const x = document.createElement('button'); x.type = 'button'; x.className = 'vlink'; x.textContent = label; x.onclick = () => fn(inputs.map(i => i.value), s => { msg.textContent = s; }); f.appendChild(x); });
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
  // Opens one user's data with their passphrase. Throws if the passphrase is wrong.
  async function signIn(blob, name, pass, keep) {
    const o = JSON.parse(blob), sl = unb64(o.s);
    const key = await derive(pass, sl, o.it || ITER); const plain = await open(blob, key);
    cryptoKey = key; salt = sl; userName = name.trim();
    await (keep ? remember() : forget()); done(plain, key, sl);
  }
  // A new user: the first one on the device, or one added later.
  function create(first, legacyText) {
    screen(t(first ? 'Protect your GRO data' : 'Add a user'),
      [t('Choose a passphrase. Your data is encrypted on this device with it, so nobody who gets hold of the device or the browser files can read it.'),
       t('There is no recovery: if you forget the passphrase, the data cannot be opened. Use at least 10 characters, ideally a few words.')],
      [[t('Username'), 'username'], [t('New passphrase'), 'new-password'], [t('Repeat passphrase'), 'new-password']], t(first ? 'Encrypt and start' : 'Create user'),
      first ? null : [[t('Back to sign in'), () => unlock()]],
      async ([name, a, b], say, keep) => {
        const bad = badName(name); if (bad) return say(bad);
        if (a.length < 10) return say(t('Use at least 10 characters.'));
        const w = weak(a); if (w) return say(w);
        if (a !== b) return say(t('The two passphrases are different.'));
        if (await findUser(name)) return say(t('That username is taken.'));
        const sl = crypto.getRandomValues(new Uint8Array(16)), key = await derive(a, sl, ITER);
        // The first user takes the original storage names; later users get their own.
        sfx = users().list.some(x => x.s === '') || raw.get('gro-vault') ? '.' + hex(crypto.getRandomValues(new Uint8Array(8))) : '';
        cryptoKey = key; salt = sl; userName = name.trim();
        const plain = legacyText || '{}';
        raw.set(k('gro-vault'), await seal(plain));
        await addUser(name, sfx);
        if (first) {
          raw.del(KEY); raw.del(LEGACY); // the unencrypted copies are removed
          try { const copies = JSON.parse(raw.get('gro-backups')) || []; for (const c of copies) if (!c.enc) { c.data = await seal(c.data); c.enc = true; } if (copies.length) raw.set(k('gro-backups'), JSON.stringify(copies)); } catch (e) {}
        }
        await (keep ? remember() : forget());
        done(plain, key, sl);
      });
  }
  // Data from before usernames existed: keep it where it is and give it a name.
  function claim(expired) {
    screen(t('Choose a username'), [t('Your data stays as it is. Choose a username and enter your current passphrase.')],
      [[t('Username'), 'username'], [t('Passphrase'), 'current-password']], t('Continue'),
      [[t('Forgot the passphrase? Erase everything'), () => confirmErase('', 'This permanently deletes all GRO data on this device. Type ERASE to confirm.', () => claim())]],
      async ([name, p], say, keep) => {
        const bad = badName(name); if (bad) return say(bad);
        sfx = '';
        const fl = failRead(), wait = fl.until - Date.now(); if (wait > 0) return say(t('Wait {0} s before trying again.', Math.ceil(wait / 1000)));
        const blob = raw.get('gro-vault'), o = JSON.parse(blob);
        try { await open(blob, await derive(p, unb64(o.s), o.it || ITER)); } catch (e) { return wrong(fl, say, 'Wrong passphrase.'); }
        await addUser(name, '');
        await signIn(blob, name, p, keep);
      });
  }
  function wrong(fl, say, text) {
    const n = fl.n + 1; failWrite({ n, since: fl.since || Date.now(), until: n >= 3 ? Date.now() + Math.min(900000, 2000 * 2 ** (n - 3)) : 0 }); logAdd('fail');
    say(t(text) + (n >= 3 ? t(' Locked out for a while.') : ''));
  }
  function erase(suffix) {
    ['gro-vault', 'gro-backups', 'gro-vault-cfg', 'gro-vault-log', 'gro-vault-fail', 'gro-vault-pin'].forEach(n => raw.del(n + suffix));
    const u = users(); u.list = u.list.filter(x => x.s !== suffix); raw.set(USERS, JSON.stringify(u));
    if (!suffix) { raw.del(KEY); raw.del(LEGACY); }
    forget().finally(() => location.reload());
  }
  function confirmErase(suffix, text, back) {
    screen(t('Erase data'), [t(text)], [['ERASE', 'off']], t('Erase'), [[t('Back to sign in'), back]],
      async ([word], say) => { if (word.trim() === 'ERASE') erase(suffix); else say(t('Type ERASE to confirm.')); });
  }
  function unlock(expired) {
    sfx = '';
    screen(t('GRO is locked'), [t(expired ? 'Please sign in again.' : 'Enter your username and passphrase.')],
      [[t('Username'), 'username'], [t('Passphrase'), 'current-password']], t('Unlock'),
      [[t('Add user'), () => create(false)],
       [t('Forgot the passphrase? Erase this user'), async ([name], say) => {
         const u = cleanName(name) && await findUser(name);
         if (!u) return say(t('Type your username first.'));
         confirmErase(u.s, 'This permanently deletes this user’s data on this device. Type ERASE to confirm.', () => unlock());
       }]],
      async ([name, p], say, keep) => {
        const u = await findUser(name);
        sfx = u ? u.s : '.unknown';   // wrong names are slowed down too
        const fl = failRead(), wait = fl.until - Date.now(); if (wait > 0) return say(t('Wait {0} s before trying again.', Math.ceil(wait / 1000)));
        const blob = u && raw.get(k('gro-vault'));
        if (!blob) { await derive(p || 'x', new Uint8Array(16), ITER); return wrong(fl, say, 'Wrong username or passphrase.'); }
        try { await signIn(blob, name, p, keep); } catch (e) { wrong(fl, say, 'Wrong username or passphrase.'); }
      });
  }

  // ---- used by Settings > Security ----
  window.GROVault = {
    enabled: true,
    lock: lockNow,
    missed: 0,
    flush: () => persist(true),
    signedUntil: () => until,
    hasPin,
    getStay: () => stayMs() / 86400000,
    setStay: d => { raw.set(k('gro-vault-cfg'), JSON.stringify(Object.assign(cfg(), { stay: +d }))); if (until) until = since + stayMs(); expire(); },
    // Setting or removing the PIN needs the passphrase, so someone at an open app cannot do it.
    async setPin(pass, pin) {
      try { await open(raw.get(k('gro-vault')), await derive(pass, salt, ITER)); } catch (e) { throw new Error('The current passphrase is wrong.'); }
      if (!pin) raw.del(k('gro-vault-pin'));
      else { if (!/^\d{4,8}$/.test(pin)) throw new Error('The PIN is 4 to 8 digits.'); const s = b64(crypto.getRandomValues(new Uint8Array(16))); raw.set(k('gro-vault-pin'), JSON.stringify({ s, h: await pinHash(pin, s), n: 0 })); }
      markOk(); armIdle();
    },
    user: () => sfx,
    userName: () => userName,
    getLog: logRead,
    clearLog: () => raw.del(k('gro-vault-log')),
    integrity: () => integrity,
    getBlur: () => !!cfg().blur,
    seal, open: b => open(b, cryptoKey),
    setBlur: v => { raw.set(k('gro-vault-cfg'), JSON.stringify(Object.assign(cfg(), { blur: !!v }))); },
    getLock: () => cfg().lock,
    setLock: m => { raw.set(k('gro-vault-cfg'), JSON.stringify(Object.assign(cfg(), { lock: +m }))); armIdle(); },
    async change(oldP, newP) {
      if (newP.length < 10) throw new Error(t('Use at least 10 characters.'));
      try { await open(raw.get(k('gro-vault')), await derive(oldP, salt, ITER)); } catch (e) { throw new Error('The current passphrase is wrong.'); }
      // Backups are re-encrypted with the new passphrase too.
      let copies = []; try { copies = JSON.parse(raw.get(k('gro-backups'))) || []; } catch (e) {}
      for (const c of copies) { if (c.enc) { try { c.plain = await open(c.data, cryptoKey); } catch (e) {} } }
      const sl = crypto.getRandomValues(new Uint8Array(16)); cryptoKey = await derive(newP, sl, ITER); salt = sl;
      for (const c of copies) { if (c.plain !== undefined) { c.data = await seal(c.plain); delete c.plain; } }
      if (copies.length) raw.set(k('gro-backups'), JSON.stringify(copies));
      await persist(true); if (until) await remember(); logAdd('change');
    },
    backup() { logAdd('backup'); const blob = new Blob([raw.get(k('gro-vault')) || ''], { type: 'application/json' }), a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'GRO-encrypted-backup-' + new Date().toISOString().slice(0, 10) + '.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
  };

  if (!window.crypto || !crypto.subtle) { document.body.textContent = t('This browser cannot encrypt data here. Open GRO from its https link.'); return; }
  verifyFiles().then(() => {
    if (integrity.ok === false) {
      screen(t('GRO files do not match'), [t('One or more app files were changed or damaged: {0}.', integrity.bad.join(', ')), t('Do not enter your passphrase. Reload the page. If this stays, the place the app is hosted may have been tampered with, or an update is half uploaded.')], [], t('Reload'), null, () => location.reload());
      return;
    }
    const known = users().list.length, old = raw.get('gro-vault');
    if (old && !users().list.some(x => x.s === '')) forget().then(() => claim());
    else if (known) resume().then(r => { if (r !== 'open') unlock(r === 'expired'); });
    else forget().then(() => create(true, raw.get(KEY)));
  });
})();
