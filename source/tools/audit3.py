import sys, json, re
from playwright.sync_api import sync_playwright
LANG=sys.argv[1]
URL='http://localhost:8771/index.html'
NOTR='.ttitle,.tdesc,.note,.mtext,.msubject,.msub,.msnip,.from,.mname,.block,.mchip,.wkb,.avatar,[data-user],textarea,input,script,style,.cl-row'
SCAN="""(() => { const out=[];
 const bad=s=>/[A-Za-z]{3,}/.test(s);
 const w=document.createTreeWalker(document.body,NodeFilter.SHOW_ELEMENT|NodeFilter.SHOW_TEXT);
 while(w.nextNode()){const c=w.currentNode;
  if(c.nodeType===3){const p=c.parentElement;if(!p||p.closest('%s'))continue;const s=c.nodeValue.trim();if(s&&bad(s))out.push(s);}
  else{if(c.matches('input,textarea')){const v=c.getAttribute('placeholder');if(v&&bad(v))out.push('@placeholder: '+v);}if(c.closest('%s'))continue;['placeholder','title','aria-label'].forEach(a=>{const v=c.getAttribute(a);if(v&&bad(v))out.push('@'+a+': '+v);});}}
 document.querySelectorAll('input[placeholder],textarea[placeholder]').forEach(e=>{const v=e.getAttribute('placeholder');if(bad(v))out.push('@placeholder: '+v);});
 return out;})()""" % (NOTR,NOTR)
found={}
def scan(pg,where):
    for s in pg.evaluate(SCAN): found.setdefault(s,where)
SEED="""(()=>{const n=Date.now(),t=(o)=>Object.assign({id:uid(),title:'x',desc:'',due:'',time:'',repeat:null,priority:4,project:'',labels:[],mins:30,done:false,doneAt:0,created:n,comments:[],section:'',parent:'',deadline:''},o);
 S.tasks=[t({title:'Alpha',due:today(),time:'10:00',priority:1,project:'Home',labels:['l1'],repeat:{unit:'week',n:1},comments:[{id:'c',at:n,text:'hi'}]}),t({title:'Beta',due:today(),project:'Home'}),t({title:'Gamma',due:'2026-12-30',deadline:'2027-01-02'}),t({title:'Done',done:true,doneAt:n}),t({title:'Sub',parent:S.tasks[0]?S.tasks[0].id:''})];
 S.projects=[{id:'p1',name:'Home',sections:['One']}];S.labels=[{id:'l1',name:'urgent',color:'#d1453b'}];
 S.notes=[{id:'n1',title:'Hello',body:'text',color:'',pinned:true,created:n,trashed:false,archived:false},{id:'n2',title:'List',items:[{t:'a',done:false}],color:'yellow',pinned:false,created:n,trashed:true,trashedAt:n}];
 S.track={timers:[{id:'a',name:'T',start:n-9e8,history:[{start:n-2e9,end:n-1e9}]}],routines:[{id:'b',name:'R',target:3,period:'week',logs:[n]}],metrics:[{id:'c',name:'W',unit:'kg',agg:'last',goal:70,entries:[{t:n-9e8,v:80},{t:n-1e8,v:78}]}]};
 S.money.items=[{id:'m1',kind:'in',name:'Pay',amount:2000,day:1,every:'month',month:1,cat:''},{id:'m2',kind:'out',name:'Rent',amount:800,day:1,every:'month',month:1,cat:'Rent'},{id:'m3',kind:'out',name:'Ins',amount:300,day:5,every:'year',month:3,cat:'Insurance'}];
 S.money.balance=1000;S.connectors=[{id:'k',name:'Srv',type:'mcp',url:'https://a.b',key:'x',agent:'',enabled:true,added:n}];save();App.render();})()"""
HASH={'Anna':'anna','Calendar':'today','Mail':'mail','Notes':'notes','Tasks':'tasks','Track':'track','Money':'money'}
CLICK="#view button, #view .snav, #view .trow, #view .note, #view .mrow2, #view .mchip, #view .seg button, #view [role=button], .fwin button, #dlg button, #toast button"
SKIP=re.compile(r'delete|erase|empty|remove|reset all|clear|wipe|✕|trash',re.I)
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1300,'height':900})
    pg.goto(URL); pg.evaluate("localStorage.clear()"); pg.reload(); pg.wait_for_selector('#rail a')
    pg.evaluate(SEED); pg.wait_for_timeout(300)
    def visit(h):
        pg.evaluate(f"if(document.querySelector('#dlg').open)document.querySelector('#dlg').close();location.hash='#{h}'"); pg.wait_for_timeout(300)
    pages=list(HASH.values())+['settings']
    for h in pages:
        visit(h); scan(pg,h)
        for rnd in range(2):   # second round clicks things revealed by the first
            n=pg.evaluate(f"document.querySelectorAll({json.dumps(CLICK)}).length")
            for i in range(min(n,140)):
                try:
                    info=pg.evaluate(f"(()=>{{const b=[...document.querySelectorAll({json.dumps(CLICK)})][{i}];return b?(b.innerText||'')+'|'+(b.title||'')+'|'+(b.getAttribute('aria-label')||''):null}})()")
                    if info is None or SKIP.search(info): continue
                    pg.evaluate(f"[...document.querySelectorAll({json.dumps(CLICK)})][{i}]?.click()"); pg.wait_for_timeout(60)
                    scan(pg,h+' >'+info.split('|')[0][:18].replace('\n',' '))
                    if pg.evaluate("document.querySelector('#dlg').open"):
                        # dialogs: also scan their inner buttons once
                        for j in range(pg.evaluate("document.querySelectorAll('#dlg button').length")):
                            inf=pg.evaluate(f"(()=>{{const b=document.querySelectorAll('#dlg button')[{j}];return b?b.innerText+'|'+(b.title||''):null}})()")
                            if inf is None or SKIP.search(inf) or re.search(r'save|add|log|create|done|set|apply',inf,re.I): continue
                            pg.evaluate(f"document.querySelectorAll('#dlg button')[{j}]?.click()"); pg.wait_for_timeout(50); scan(pg,h+' >dlg '+inf.split('|')[0][:15])
                        pg.evaluate("if(document.querySelector('#dlg').open)document.querySelector('#dlg').close()"); pg.wait_for_timeout(60)
                    if pg.evaluate("location.hash.slice(1)")!=h: visit(h)
                except Exception as e: pass
    # fixed extra states
    visit('settings')
    for sub in ['Appearance','Language','Connectors','Updates']:
        try: pg.click(f'.snav:has-text("{sub}")',timeout=800); scan(pg,'settings '+sub)
        except Exception: pass
    
    res={}
    for lang in ['de','es','fr','it','pt','ru','zh']:
        res[lang]=pg.evaluate("([l,strs])=>{const keep=S.lang;S.lang=l;const out=strs.filter(s=>{const raw=s.replace(/^@[\\w-]+: /,'');return trString(raw)===raw});S.lang=keep;return out}",[lang,list(found)])
    json.dump({'found':found,'unchanged':res},open('audit3.json','w'),indent=0,ensure_ascii=False)
    print({k:len(v) for k,v in res.items()})
