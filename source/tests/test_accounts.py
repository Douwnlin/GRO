# Accounts test: upgrade from the version before usernames, two users kept apart, erase. Needs Python Playwright.
import http.server, threading, functools, os, subprocess, tempfile
REPO=os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OLD=tempfile.mkdtemp(); subprocess.run(f'git -C "{REPO}" archive c787b5f | tar x -C "{OLD}"',shell=True,check=True)
from playwright.sync_api import sync_playwright
ROOT=[OLD]
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a): pass
    def translate_path(self,p): self.directory=ROOT[0]; return super().translate_path(p)
    def end_headers(self): self.send_header('Cache-Control','no-store'); super().end_headers()
s=http.server.ThreadingHTTPServer(('127.0.0.1',8798),Q); threading.Thread(target=s.serve_forever,daemon=True).start()
PA='orange river lantern seven'; PB='purple harbor window nine'
with sync_playwright() as p:
    b=p.chromium.launch(); c=b.new_context(service_workers='block',viewport={'width':390,'height':760}); g=c.new_page(); errs=[]; dlg=[]
    g.on('pageerror',lambda e:errs.append(str(e))); g.on('console',lambda m: errs.append(m.text) if m.type=='error' else None)
    g.on('dialog',lambda d:(dlg.append(d.message), d.accept('ERASE')))
    W=lambda t=2800: g.wait_for_timeout(t)
    locked=lambda: g.evaluate("!!document.querySelector('#vault')")
    title=lambda: g.inner_text('.vbox h1') if locked() else '(open)'
    def fill(*vals):
        ins=g.query_selector_all('#vault input:not([type=checkbox])'); [i.fill(v) for i,v in zip(ins,vals)]; g.click('.vbtn'); W()
    link=lambda t: (g.locator('.vlink').filter(has_text=t).click(), W(900))
    def lock(): g.evaluate("GROVault.lock('lock')"); W()
    mark=lambda: g.evaluate("S.marker||''")
    # previous version: one user, no names, stays signed in
    g.goto('http://127.0.0.1:8798/'); W(2000); fill(PA,PA); g.evaluate("S.marker='alice-data'; S.notes.push({id:'n1',title:'secret alice note',body:''}); save()"); W(800)
    g.evaluate("localStorage.setItem('gro-backups', JSON.stringify([{id:'b1',kind:'daily',day:'2026-12-24',at:1,counts:{},enc:true,data:'x'}]))")
    old_vault=g.evaluate("localStorage.getItem('gro-vault')")
    ROOT[0]=REPO; g.reload(); W(); print('1 upgrade asks for name:', title()); None
    fill('Marek','wrong passphrase xx'); print('  wrong pass:', g.inner_text('.vmsg'))
    fill('Marek',PA); print('2 named; data kept:', title(), mark(), g.evaluate("GROVault.userName()"), 'backup kept', g.evaluate("JSON.parse(localStorage.getItem('gro-backups')).length"))
    g.reload(); W(); print('3 reload stays signed in:', title(), g.evaluate("GROVault.userName()"))
    lock(); print('4 lock ->', title())
    link('Add user')
    fill('marek ',PB,PB); print('  duplicate:', g.inner_text('.vmsg'))
    fill('Lena',PB,PB); print('5 second user:', title(), 'sees alice:', 'alice' in g.evaluate("JSON.stringify(S)"), 'backups', g.evaluate("(JSON.parse(localStorage.getItem('gro-backups'))||[]).filter(x=>x.id==='b1').length"))
    g.evaluate("S.marker='lena-data'; save(); localStorage.setItem('gro-backups', JSON.stringify([{id:'L'}]))"); W(800)
    g.evaluate("sessionStorage.setItem('gro-gmail-token', JSON.stringify({u:'',t:'MAREKTOKEN',exp:Date.now()+999999}))"); print('  other user\'s Gmail key usable:', bool(g.evaluate("Gmail.token()")))
    g.reload(); W(); print('6 reload keeps second user:', mark(), g.evaluate("GROVault.userName()"))
    lock(); fill('MAREK',PA); print('7 first user again (any capitals):', mark(), 'backup', g.evaluate("JSON.parse(localStorage.getItem('gro-backups'))[0].id"))
    lock(); fill('Lena',PA); print('8 Lena + Marek passphrase:', g.inner_text('.vmsg'))
    fill('Nobody',PA); print('  unknown name:', g.inner_text('.vmsg'))
    dump=g.evaluate("JSON.stringify(Object.entries(localStorage))")
    print('9 readable on disk:', [w for w in ['Marek','marek','Lena','lena',PA,PB,'alice','secret'] if w in dump])
    g.reload(); W(); fill('Lena',PB); g.evaluate(f"GROVault.change('{PB}','silver meadow kettle five')"); W(3500); lock(); fill('Lena','silver meadow kettle five'); print('10 changed passphrase:', title(), mark())
    lock(); link('Erase this user'); print('11 erase without name:', g.inner_text('.vmsg'))
    g.fill('#vault input[type=text]','Lena'); g.locator('.vlink').filter(has_text='Erase this user').click(); W(900); print('  confirm screen:', title()); fill('ERASE'); W(2500); print('  erased; keys', g.evaluate("Object.keys(localStorage).filter(k=>/\\.[0-9a-f]{16}$/.test(k))"))
    fill('Marek',PA); print('12 first user untouched:', mark())
    lock(); link('Erase this user'); g.fill('#vault input[type=text]','Marek'); g.locator('.vlink').filter(has_text='Erase this user').click(); W(900); fill('ERASE'); W(2500); print('13 last user erased ->', title())
    fill('Neu',PA,PA); print('14 fresh start:', title(), repr(mark()), g.evaluate("GROVault.user()===''"))
    print('errors', errs[:4]); b.close()
s.shutdown()
