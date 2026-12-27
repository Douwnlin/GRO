// GRO desktop app: the main window, pages dragged out into their own windows, and updates of the page files.
const { app, BrowserWindow, ipcMain, screen, dialog, net, shell, session, safeStorage } = require('electron');
const path = require('path'), fs = require('fs');
const AdmZip = require('adm-zip');

const PAGES = ['anna', 'today', 'mail', 'notes', 'tasks', 'track', 'money'];
const NATIVE = 1;                       // what this app's shell can do; an update package may ask for more
const ICON = path.join(__dirname, 'icon.ico');   // GRO's own icon on every window and the taskbar
const prefs = { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false };
const pops = {};                        // page id -> its window
let main = null;
// Windows names notifications after this id; the installer registers "GRO" and its icon for it
if (process.platform === 'win32') app.setAppUserModelId('app.gro.desktop');

// GRO runs on Electron's own program file, so a pin on the taskbar would take Electron's name and icon
// unless each window and each shortcut says who it is.
const APP_ID = 'app.gro.desktop';
const packaged = () => process.platform === 'win32' && path.basename(process.execPath).toLowerCase() === 'gro.exe';
const pinIcon = () => { const own = path.join(path.dirname(process.execPath), 'gro.ico'); return fs.existsSync(own) ? own : ICON; };
app.on('browser-window-created', (e, win) => {
  if (packaged()) win.setAppDetails({ appId: APP_ID, appIconPath: pinIcon(), appIconIndex: 0, relaunchCommand: `"${process.execPath}"`, relaunchDisplayName: 'GRO' });
});
function markShortcuts() {
  if (!packaged()) return;
  const places = [path.join(app.getPath('desktop'), 'GRO.lnk'), path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'GRO', 'GRO.lnk')];
  places.filter(f => fs.existsSync(f)).forEach(f => { try { shell.writeShortcutLink(f, 'update', { target: process.execPath, appUserModelId: APP_ID, icon: pinIcon(), iconIndex: 0 }); } catch (e) { /* the shortcut stays as it was */ } });
}

// ---- which copy of the page files to run: the bundled one, or a newer one installed by an update ----
const userDir = () => app.getPath('userData');
const readJson = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return null; } };
const cmp = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d < 0 ? -1 : 1; } return 0; };
const bundled = () => (readJson(path.join(__dirname, 'version.json')) || { version: '1.0.0' }).version;
function webRoot() {
  const dir = path.join(userDir(), 'web'), v = readJson(path.join(dir, 'version.json'));
  if (v && cmp(v.version, bundled()) > 0 && (v.native || 1) <= NATIVE && fs.existsSync(path.join(dir, 'index.html'))) return { dir, version: v.version, source: 'update' };
  return { dir: __dirname, version: bundled(), source: 'bundled' };
}
const settingsFile = () => path.join(userDir(), 'update-settings.json');
const getUrl = () => (readJson(settingsFile()) || {}).url || '';

// ---- updates: a zip of the page files, from a file or from a web address you set ----
const ALLOWED = /\.(js|html|css|json|txt|png|svg|ico)$/i;
function installZip(zipPath) {
  const zip = new AdmZip(zipPath), entries = zip.getEntries().filter(e => !e.isDirectory), names = entries.map(e => e.entryName);
  if (!names.includes('index.html') || !names.includes('version.json')) throw new Error('This is not a GRO update package.');
  const meta = JSON.parse(zip.readAsText('version.json'));
  if (!/^\d+\.\d+\.\d+$/.test(meta.version || '')) throw new Error('The update has no valid version number.');
  if ((meta.native || 1) > NATIVE) throw new Error('This update needs a newer GRO installer.');
  if (cmp(meta.version, webRoot().version) <= 0) return { status: 'none', message: 'You already have version ' + webRoot().version + '.' };
  const next = path.join(userDir(), 'web-next'), live = path.join(userDir(), 'web');
  fs.rmSync(next, { recursive: true, force: true }); fs.mkdirSync(next, { recursive: true });
  for (const e of entries) {
    const target = path.resolve(next, e.entryName);
    if (!target.startsWith(path.resolve(next) + path.sep) || !ALLOWED.test(e.entryName)) { fs.rmSync(next, { recursive: true, force: true }); throw new Error('The update contains a file that is not allowed: ' + e.entryName); }
    fs.mkdirSync(path.dirname(target), { recursive: true }); fs.writeFileSync(target, e.getData());
  }
  fs.rmSync(live, { recursive: true, force: true }); fs.renameSync(next, live);
  return { status: 'installed', version: meta.version, message: 'Version ' + meta.version + ' is installed. Restart GRO to use it.' };
}
const urlOk = u => /^https:\/\//i.test(u) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//i.test(u);   // plain http only for testing on this computer
async function download(url, maxMB) {
  const res = await net.fetch(url); if (!res.ok) throw new Error('The download answered ' + res.status + '.');
  const buf = Buffer.from(await res.arrayBuffer()); if (buf.length > maxMB * 1024 * 1024) throw new Error('The download is too large.');
  return buf;
}
let checking = false;
async function checkOnline() {
  const url = getUrl(); if (!url) return { status: 'error', message: 'Set an update address first.' };
  if (!urlOk(url)) return { status: 'error', message: 'The update address must start with https://' };
  if (checking) return { status: 'none', message: 'Already checking.' };
  checking = true;
  try {
    const m = JSON.parse((await download(url, 1)).toString('utf8'));
    const rel = u => { try { return new URL(u, url).href; } catch (e) { return ''; } };   // addresses in the list may be relative to the list itself
    if (m && m.url) m.url = rel(m.url);
    if (m && m.installer && m.installer.url) m.installer.url = rel(m.installer.url);
    const ok = v => /^\d+\.\d+\.\d+$/.test(v || '');
    if (!m || !ok(m.version)) throw new Error('The update address does not hold a valid update list.');
    // A new program (installer) for things the page files cannot change: Electron itself, windows, the updater.
    const inst = m.installer;
    if (inst && ok(inst.version) && cmp(inst.version, app.getVersion()) > 0 && /^[a-f0-9]{64}$/i.test(inst.sha256 || '') && urlOk(inst.url || '') && process.platform === 'win32') {
      const buf = await download(inst.url, 300);
      if (require('crypto').createHash('sha256').update(buf).digest('hex').toLowerCase() !== inst.sha256.toLowerCase()) throw new Error('The installer download is damaged.');
      const exe = path.join(app.getPath('temp'), 'GRO-Update-' + inst.version + '.exe'); fs.writeFileSync(exe, buf);
      require('child_process').spawn(exe, ['/S'], { detached: true, stdio: 'ignore' }).unref();
      setTimeout(() => app.quit(), 500);
      return { status: 'installer', version: inst.version, message: 'Installing GRO ' + inst.version + '. GRO will restart.' };
    }
    if (cmp(m.version, webRoot().version) <= 0) return { status: 'none', message: 'You are up to date (version ' + webRoot().version + ').' };
    if (!urlOk(m.url || '')) throw new Error('The update list has no valid download address.');
    const buf = await download(m.url, 200);
    if (/^[a-f0-9]{64}$/i.test(m.sha256 || '') && require('crypto').createHash('sha256').update(buf).digest('hex').toLowerCase() !== m.sha256.toLowerCase()) throw new Error('The update download is damaged.');
    const tmp = path.join(app.getPath('temp'), 'gro-update.zip'); fs.writeFileSync(tmp, buf);
    try { return installZip(tmp); } finally { fs.rmSync(tmp, { force: true }); }
  } finally { checking = false; }
}
const wrap = fn => async () => { try { return await fn(); } catch (e) { return { status: 'error', message: String(e && e.message || e) }; } };

// ---- windows ----
// Size, position and maximised state are remembered between starts, for the main window and each dragged-out page.
const stateFile = () => path.join(userDir(), 'window-state.json');
const onScreen = b => screen.getAllDisplays().some(({ workArea: a }) =>
  Math.min(b.x + b.width, a.x + a.width) - Math.max(b.x, a.x) >= 100 && b.y >= a.y - 20 && b.y <= a.y + a.height - 40);
function savedState(key) {
  const s = (readJson(stateFile()) || {})[key];
  return s && [s.x, s.y, s.width, s.height].every(Number.isFinite) && s.width >= 300 && s.height >= 200 ? s : null;
}
function keepState(win, key) {
  let timer = null;
  const store = () => {
    clearTimeout(timer);
    if (win.isDestroyed() || win.isMinimized() || win.isFullScreen()) return;
    const all = readJson(stateFile()) || {};
    all[key] = { ...win.getNormalBounds(), max: win.isMaximized() };
    try { fs.writeFileSync(stateFile(), JSON.stringify(all)); } catch (e) {}
  };
  const later = () => { clearTimeout(timer); timer = setTimeout(store, 400); };
  ['resize', 'move', 'maximize', 'unmaximize'].forEach(ev => win.on(ev, later));
  win.on('close', store);
  win.store = store;
}
function openPage(id) {
  if (!PAGES.includes(id)) return false;
  if (pops[id] && !pops[id].isDestroyed()) { pops[id].show(); pops[id].focus(); return true; }
  const p = screen.getCursorScreenPoint(), d = screen.getDisplayNearestPoint(p).workArea;
  const last = savedState('page:' + id);                 // same size as last time, opened where it was dropped
  const w = Math.min(last ? last.width : 980, d.width), h = Math.min(last ? last.height : 700, d.height);
  const x = Math.max(d.x, Math.min(p.x - 300, d.x + d.width - w)), y = Math.max(d.y, Math.min(p.y - 16, d.y + d.height - h));
  const win = new BrowserWindow({ width: w, height: h, x, y, autoHideMenuBar: true, backgroundColor: '#1f2430', icon: ICON, webPreferences: prefs });
  win.loadFile(path.join(webRoot().dir, 'index.html'), { hash: 'win=' + id });
  pops[id] = win;
  keepState(win, 'page:' + id);
  win.on('closed', () => { delete pops[id]; if (main && !main.isDestroyed()) main.webContents.send('gro:closed', id); });
  return true;
}

// GRO's own windows never leave GRO: web and mail links open in your normal browser. (The empty window the bank sign-in
// opens is left alone, without GRO's bridge.)
const outside = url => { if (/^(https:|mailto:)/i.test(url)) shell.openExternal(url); };
const ours = wc => wc.getURL().startsWith('file:');
app.on('web-contents-created', (e, wc) => {
  wc.setWindowOpenHandler(({ url }) => {
    if (url === '' || url === 'about:blank') return { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true, webPreferences: { preload: undefined, contextIsolation: true, nodeIntegration: false, sandbox: true } } };
    outside(url); return { action: 'deny' };
  });
  wc.on('will-navigate', (ev, url) => {
    if (!ours(wc)) return;
    const same = url.startsWith('file:') && new URL(url).pathname === new URL(wc.getURL()).pathname;
    if (!same) { ev.preventDefault(); outside(url); }
  });
});

// ---- Google sign-in for Gmail. Google does not allow it inside an app window, so it happens in the normal browser. Google
// sends the answer to an address on this computer, which only listens while a sign-in is under way. The access key lasts
// about an hour and is handed to the page; to stay signed in, a one-time code is handed over instead. Nothing is written to disk here. ----
const G_PORT = 42813, G_HOME = `http://localhost:${G_PORT}`;
const G_SCOPE = 'https://www.googleapis.com/auth/gmail.modify';
const G_PAGE = `<!doctype html><meta charset="utf-8"><title>GRO</title><body style="font:16px system-ui;padding:40px"><p id="m">Finishing sign-in…</p><script>
const a = location.hash.slice(1) || location.search.slice(1); history.replaceState(null, '', '/');
fetch('/done', { method: 'POST', body: a }).then(r => { m.textContent = r.ok ? 'Done. You can close this tab and go back to GRO.' : 'That did not work. Try again from GRO.'; }, () => { m.textContent = 'GRO is no longer waiting. Try again from GRO.'; });
</script>`;
let signing = null;
function googleSignIn(clientId, stay) {
  if (signing) signing.stop({ error: 'replaced' });
  if (!/^[\w-]+\.apps\.googleusercontent\.com$/.test(String(clientId))) return { error: 'bad client id' };
  if (stay && !/^[\w-]{43}$/.test(stay.proof || '')) return { error: 'bad request' };
  const state = require('crypto').randomBytes(24).toString('hex'), servers = [];
  return new Promise(resolve => {
    const me = signing = { stop: answer => { if (signing !== me) return; signing = null; clearTimeout(timer); servers.forEach(x => x.close()); resolve(answer); } };
    const timer = setTimeout(() => me.stop({ error: 'timeout' }), 5 * 60 * 1000);
    const serve = (req, res) => {
      const done = (code, body, type) => { res.writeHead(code, { 'content-type': type || 'text/plain', 'cache-control': 'no-store', connection: 'close' }); res.end(body || ''); };
      if (req.headers.host !== `localhost:${G_PORT}`) return done(403);
      if (req.method === 'GET' && req.url.split('?')[0] === '/') return done(200, G_PAGE, 'text/html; charset=utf-8');
      if (req.method !== 'POST' || req.url !== '/done' || req.headers.origin !== G_HOME) return done(404);
      let body = '';
      req.on('data', d => { body += d; if (body.length > 8000) req.destroy(); });
      req.on('end', () => {
        const q = new URLSearchParams(body);
        if (q.get('state') !== state) return done(400);   // not the sign-in GRO started
        const token = q.get('access_token'), code = stay && q.get('code');
        done(200);
        if (stay) me.stop(code ? { code } : { error: 'denied' }); else me.stop(token && String(q.get('scope') || G_SCOPE).includes(G_SCOPE) ? { token, expiresIn: +q.get('expires_in') || 3600 } : { error: 'denied' });
        if (main && !main.isDestroyed()) { if (main.isMinimized()) main.restore(); main.focus(); }
      });
    };
    // "localhost" can mean either address; only this computer can reach them
    let up = 0, failed = 0;
    ['127.0.0.1', '::1'].forEach(host => {
      const x = require('http').createServer(serve);
      x.on('error', () => { if (++failed === 2) me.stop({ error: 'port busy' }); else if (up) open(); });
      x.listen(G_PORT, host, () => { up++; if (up + failed === 2) open(); });
      servers.push(x);
    });
    let opened = false;
    function open() {
      if (opened || signing !== me) return; opened = true;
      shell.openExternal('https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams(Object.assign({ client_id: clientId, redirect_uri: G_HOME + '/', response_type: stay ? 'code' : 'token', scope: G_SCOPE, state }, stay ? { access_type: 'offline', prompt: 'consent', code_challenge: stay.proof, code_challenge_method: 'S256' } : {}, stay && /^\S+@\S+$/.test(stay.hint || '') ? { login_hint: stay.hint } : {})));
    }
  });
}

app.whenReady().then(() => {
  markShortcuts();
  // only what GRO uses: the microphone and camera, notifications, copying and full screen
  const MAY = ['media', 'notifications', 'clipboard-sanitized-write', 'fullscreen'];
  session.defaultSession.setPermissionRequestHandler((wc, what, give) => give(ours(wc) && MAY.includes(what)));
  const st = savedState('main');
  const place = st && onScreen(st) ? { x: st.x, y: st.y, width: st.width, height: st.height } : st ? { width: st.width, height: st.height } : { width: 1100, height: 800 };
  main = new BrowserWindow({ ...place, autoHideMenuBar: true, icon: ICON, webPreferences: prefs });
  if (st && st.max) main.maximize();
  keepState(main, 'main');
  main.loadFile(path.join(webRoot().dir, 'index.html'));
  main.on('closed', () => { Object.values(pops).forEach(w => { if (!w.isDestroyed()) w.destroy(); }); main = null; });
  const fromMain = e => main && e.sender === main.webContents;
  ipcMain.handle('gro:pop', (e, id) => fromMain(e) && openPage(id));
  ipcMain.on('gro:focus', (e, id) => { const w = pops[id]; if (w && !w.isDestroyed()) { if (w.isMinimized()) w.restore(); w.focus(); } });
  // "Hey Anna" was said while GRO is behind other windows
  ipcMain.on('gro:front', e => { if (!fromMain(e) || !main || main.isDestroyed()) return; if (main.isMinimized()) main.restore(); main.show(); main.focus(); });
  // a part of GRO's own main window as a picture, for "show Anna"; nothing outside that window can be taken
  ipcMain.handle('gro:shot', async (e, b) => {
    if (!fromMain(e)) return '';
    const z = e.sender.getZoomFactor(), [w, h] = main.getContentSize(), n = (v, max) => Math.max(0, Math.min(max, Math.round(Number(v) * z) || 0));
    const x = n(b.x, w - 1), y = n(b.y, h - 1), width = Math.min(w - x, n(b.width, w)), height = Math.min(h - y, n(b.height, h)); if (width < 4 || height < 4) return '';
    let img = await e.sender.capturePage({ x, y, width, height }); if (img.isEmpty()) return '';
    const s = img.getSize(), big = Math.max(s.width, s.height), k = Math.min(1024 / big, Math.max(1, Math.min(4, 128 / Math.min(s.width, s.height)))); if (k !== 1)   // small enough to be quick, large enough to be read
      img = img.resize({ width: Math.max(1, Math.round(s.width * k)), quality: 'best' });
    return 'data:image/jpeg;base64,' + img.toJPEG(85).toString('base64');
  });
  // Higgsfield for the Visualist, see higgsfield.js; only GRO's own main window may use it
  const studio = require('./higgsfield.js')({ dir: userDir, fetch: (u, o) => net.fetch(u, o), open: u => shell.openExternal(u),
    seal: t => (safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(t) : null), unseal: b => safeStorage.decryptString(b),
    front: () => { if (main && !main.isDestroyed()) { if (main.isMinimized()) main.restore(); main.focus(); } } });
  ipcMain.handle('gro:studio', async (e, what, a) => {
    if (!fromMain(e)) return { error: 'not allowed' };
    try {
      if (what === 'status') return studio.status(); if (what === 'connect') return await studio.connect(); if (what === 'disconnect') return studio.disconnect();
      if (what === 'call') return await studio.call(String(a.tool), a.args); if (what === 'keep') return await studio.keep(String(a.url));
      if (what === 'read') return studio.read(a.id); if (what === 'remove') return studio.remove(a.id);
      if (what === 'save') { const from = studio.path(a.id); if (!from || !fs.existsSync(from)) return { error: 'the file is gone' }; const r = await dialog.showSaveDialog(main, { defaultPath: path.join(app.getPath('downloads'), String(a.name || 'GRO').replace(/[^\p{L}\d _.-]/gu, '').slice(0, 80) + path.extname(from)) }); if (r.canceled) return { canceled: true }; fs.copyFileSync(from, r.filePath); return { ok: true }; }
      return { error: 'unknown' };
    } catch (x) { return { error: String((x && x.message) || x).slice(0, 300) }; }
  });
  ipcMain.handle('gro:list', () => Object.keys(pops));
  ipcMain.handle('gro:google', (e, id, stay) => (fromMain(e) ? googleSignIn(id, stay) : { error: 'not allowed' }));
  ipcMain.handle('gro:update:info', e => fromMain(e) ? { version: webRoot().version, source: webRoot().source, shell: app.getVersion(), url: getUrl() } : null);
  ipcMain.handle('gro:update:setUrl', (e, url) => { if (!fromMain(e)) return false; url = url.trim(); if (url && !urlOk(url)) return false; fs.writeFileSync(settingsFile(), JSON.stringify({ url })); return true; });
  ipcMain.handle('gro:update:check', (e) => fromMain(e) ? wrap(checkOnline)() : { status: 'error', message: 'Not allowed.' });
  ipcMain.handle('gro:update:file', async e => {
    if (!fromMain(e)) return { status: 'error', message: 'Not allowed.' };
    const r = await dialog.showOpenDialog(main, { title: 'Choose a GRO update (zip)', filters: [{ name: 'GRO update', extensions: ['zip'] }], properties: ['openFile'] });
    if (r.canceled || !r.filePaths[0]) return { status: 'none', message: '' };
    return wrap(() => installZip(r.filePaths[0]))();
  });
  ipcMain.on('gro:relaunch', e => { if (fromMain(e)) { BrowserWindow.getAllWindows().forEach(w => w.store && w.store()); app.relaunch(); app.exit(0); } });
  // Quiet check at start-up when an update address is set; the page is told if one was installed.
  const auto = () => { if (getUrl()) wrap(checkOnline)().then(r => { if (r.status === 'installed' && main && !main.isDestroyed()) main.webContents.send('gro:updated', r.version); }); };
  setTimeout(auto, 4000); setInterval(auto, 3 * 3600 * 1000);   // at start, then every 3 hours while GRO is open
});
app.on('window-all-closed', () => app.quit());
