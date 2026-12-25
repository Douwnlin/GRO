// Windows app test: update from 1.40.0 to the current build in real Electron.
// Needs Playwright and Electron:  ELECTRON=/path/to/electron xvfb-run -a node source/tests/test_windows.js
const { _electron } = require('playwright');
const os=require('os'), fs=require('fs'), path=require('path'), cp=require('child_process');
const REPO=path.resolve(__dirname,'../..'), ELECTRON=process.env.ELECTRON || require('electron');
const work=fs.mkdtempSync(path.join(os.tmpdir(),'gro-test-')), app=path.join(work,'app'), newZip=path.join(REPO,'desktop',fs.readdirSync(path.join(REPO,'desktop')).find(f=>/^gro-web-.*\.zip$/.test(f)));
fs.mkdirSync(app); cp.execSync(`git -C "${REPO}" show c787b5f:desktop/gro-web-1.40.0.zip > "${work}/old.zip" && unzip -q "${work}/old.zip" -d "${app}"`);
for (const f of ['main.js','preload.js','package.json','icon.ico']) fs.copyFileSync(path.join(REPO,'source/desktop',f), path.join(app,f));
cp.execSync('npm install --omit=dev --ignore-scripts --no-audit --no-fund --no-package-lock', {cwd:app});
const ud=fs.mkdtempSync(path.join(os.tmpdir(),'gro-')), PW='orange river lantern seven', errs=[];
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let a,g;
async function start(){ a=await _electron.launch({executablePath:ELECTRON,args:['--no-sandbox','--user-data-dir='+ud,app]}); g=await a.firstWindow();
  g.on('pageerror',e=>errs.push(String(e))); g.on('console',m=>m.type()==='error'&&errs.push(m.text())); await sleep(2500); }
const close=async()=>{ await a.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().forEach(w=>w.close())).catch(()=>{}); await a.close().catch(()=>{}); await sleep(800); };
const title=async(w=g)=>await w.$('#vault') ? w.innerText('.vbox h1') : '(open)';
const fill=async(...v)=>{ const ins=await g.$$('#vault input:not([type=checkbox])'); for(let i=0;i<ins.length&&i<v.length;i++) await ins[i].fill(v[i]); await g.click('.vbtn'); await sleep(2500); };
const link=t=>g.locator('.vlink').filter({hasText:t}).click();
const others=()=>a.windows().filter(x=>x!==g);
(async()=>{
  await start(); console.log('0 old app:', await title());
  await g.evaluate(()=>{ S.marker='win-data'; S.notes.push({id:'n',title:'secret windows note',body:''}); save(); localStorage.setItem('gro-backups', JSON.stringify([{id:'b1',kind:'daily',day:'2026-12-24',at:1,counts:{},enc:false,data:JSON.stringify({m:'plain-backup'})}])); }); await sleep(800); await close();
  fs.mkdirSync(ud+'/web',{recursive:true}); cp.execSync(`unzip -oq "${newZip}" -d "${ud}/web"`);
  await start(); console.log('1 updated:', await title()); 
  await fill('Marek',PW,PW); console.log('2 after setup:', await title(), await g.evaluate(()=>[S.marker, GROVault.userName()]));
  const d=await g.evaluate(()=>JSON.stringify(Object.entries(localStorage)));
  console.log('  readable:', ['win-data','secret windows','plain-backup','Marek',PW].filter(w=>d.includes(w)), 'backup encrypted', await g.evaluate(()=>JSON.parse(localStorage.getItem('gro-backups'))[0].enc));
  await g.evaluate(()=>{ location.hash='#settings'; }); await sleep(500); await g.evaluate(()=>{ SetUI.sub='security'; App.view='settings'; App.render(); }); await sleep(500);
  console.log('  security:', await g.evaluate(()=>[...document.querySelectorAll('.sec-row')].map(r=>r.className.split(' ')[1]+':'+r.textContent.slice(1,45))));
  await g.evaluate(()=>{ SetUI.sub='connectors'; App.render(); }); await sleep(500);
  const key=g.locator('.gmail-form input').first();
  for (const v of ['AIzaSyExample123','GOCSPX-abc','1234-abc.apps.googleusercontent.com']) { await key.fill(v); await g.locator('button').filter({hasText:'Save key'}).click(); await sleep(200); console.log('  key',v.slice(0,6),'-> saved:',JSON.stringify(await g.evaluate(()=>S.gmailClient||'')), await g.locator('.gmail-form p').first().innerText()); }
  
  await g.evaluate(()=>window.groDesktop.popOut('track')); await sleep(3000);
  console.log('3 pop-out:', await Promise.all(others().map(async w=>[await title(w), !!(await w.$('.track'))])));
  await g.evaluate(()=>GROVault.lock('lock')); await sleep(3500); console.log('4 lock now: main', await title(), '| popup', await Promise.all(others().map(w=>title(w))));
  for (const w of others()) await w.close();
  await fill('marek',PW); console.log('5 sign in:', await title());
  await g.evaluate(()=>{ S.marker='last-second'; save(); }); await sleep(150); await close();
  await start(); console.log('6 restart stays signed in:', await title(), await g.evaluate(()=>S.marker));
  await g.evaluate(()=>GROVault.lock('lock')); await sleep(2500); await close();
  await start(); console.log('7 restart after lock:', await title());
  await link('Erase this user'); await sleep(500); console.log('  no name:', await g.innerText('.vmsg'));
  await g.fill('#vault input[type=text]','Marek'); await link('Erase this user'); await sleep(800); console.log('8 confirm:', await title());
  await fill('nope'); console.log('  ', await g.innerText('.vmsg')); await fill('ERASE'); await sleep(2000); console.log('9 erased:', await title());
  console.log('errors', errs.slice(0,5)); await close();
})().catch(async e=>{ console.log('FAIL', e.message, errs.slice(0,5)); process.exit(1); });
